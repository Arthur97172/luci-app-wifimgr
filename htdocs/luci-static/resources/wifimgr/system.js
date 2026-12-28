// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Arthur97172 <Arthur97172@users.noreply.github.com>

'use strict';
'require baseclass';
'require fs';
'require rpc';

// hwBusy: prevents concurrent HW write operations (mutex)
let hwBusy = false;

// Direct ubus call for iwinfo scan — avoids fs.exec subprocess timeout issues
const callIwInfoScan = rpc.declare({
    object: 'iwinfo',
    method: 'scan',
    params: ['device'],
    expect: { results: [] }
});

// --- helpers ---

function ok(data) {
    return { ok: true, status: 'OK', verified: true, data: data, error: null };
}

function mkErr(reason) {
    return { ok: false, status: 'ERROR', verified: false, data: null, error: reason };
}

function busy() {
    return { ok: false, status: 'BUSY', verified: false, data: null, error: 'busy' };
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

// Parse "key=value" lines into a flat object (hostapd_cli, wpa_cli output)
function parseKv(text) {
    const obj = {};
    for (const line of text.trim().split('\n')) {
        const eq = line.indexOf('=');
        if (eq > 0) {
            const k = line.substring(0, eq).trim();
            const v = line.substring(eq + 1).trim();
            obj[k] = v;
        }
    }
    return obj;
}

// Parse UCI show output (-X flag gives machine-readable format)
// Lines: config.section=type  or  config.section.key='value'
// Section type is stored as '.type' to avoid collision with option named 'type'
function parseUciOutput(text) {
    const result = {};
    for (const line of text.trim().split('\n')) {
        if (!line) continue;
        const eq = line.indexOf('=');
        if (eq < 0) continue;
        const path = line.substring(0, eq);
        let val = line.substring(eq + 1);
        // Multi-value list: 'v1' 'v2' ... contains "' '" between items
        if (val.includes("' '") || val.includes("' \"") || val.includes("\" '")) {
            const items = [];
            const re = /'([^']*)'|"([^"]*)"/g;
            let rm;
            while ((rm = re.exec(val)) !== null)
                items.push(rm[1] !== undefined ? rm[1] : rm[2]);
            val = items;
        } else if (val.startsWith("'") && val.endsWith("'")) {
            val = val.slice(1, -1);
        } else if (val.startsWith('"') && val.endsWith('"')) {
            val = val.slice(1, -1);
        }
        const parts = path.split('.');
        let node = result;
        for (let i = 0; i < parts.length - 1; i++) {
            if (node[parts[i]] === undefined || typeof node[parts[i]] !== 'object')
                node[parts[i]] = {};
            node = node[parts[i]];
        }
        const key = parts[parts.length - 1];
        // config.section=type line (2 parts): store section type as '.type'
        if (parts.length === 2) {
            if (typeof node[key] !== 'object') node[key] = {};
            node[key]['.type'] = val;
        } else {
            node[key] = val;
        }
    }
    return result;
}

// Parse iw dev output into structured object
function parseIwDev(text) {
    const result = {};
    let curPhy = null, curIface = null, curLink = null;

    for (const rawLine of text.split('\n')) {
        let m;

        // phy#N
        if ((m = rawLine.match(/^phy#(\d+)$/))) {
            curPhy = 'phy' + m[1];
            result[curPhy] = { interfaces: {} };
            curIface = null; curLink = null;
            continue;
        }

        if (!curPhy) continue;

        // \tInterface <name>
        if ((m = rawLine.match(/^\tInterface\s+(\S+)$/))) {
            curIface = m[1];
            result[curPhy].interfaces[curIface] = { mld_links: {} };
            curLink = null;
            continue;
        }

        if (!curIface) continue;
        const iface = result[curPhy].interfaces[curIface];

        // MLD link line (starts with spaces + dash)
        if ((m = rawLine.match(/^\s+- link ID\s+(\d+)\s+link addr\s+(\S+)$/))) {
            curLink = parseInt(m[1]);
            iface.mld_links[curLink] = { id: curLink, addr: m[2] };
            continue;
        }

        // Within a link block: channel or txpower (2 tabs + spaces or 3+ tabs)
        if (curLink !== null && (m = rawLine.match(/^\t\t[\t ][\t ]*channel\s+(.+)$/))) {
            iface.mld_links[curLink].channel = m[1];
            continue;
        }
        if (curLink !== null && (m = rawLine.match(/^\t\t[\t ][\t ]*txpower\s+(.+)$/))) {
            iface.mld_links[curLink].txpower = m[1];
            continue;
        }

        // Back to 2-tab interface level → end link block
        if (rawLine.startsWith('\t\t') && !rawLine.startsWith('\t\t\t') && !rawLine.startsWith('\t\t ')) {
            curLink = null;
        }

        // Interface-level attributes (2 tabs)
        if ((m = rawLine.match(/^\t\tifindex\s+(\d+)$/)))           iface.ifindex = parseInt(m[1]);
        else if ((m = rawLine.match(/^\t\twdev\s+(\S+)$/)))         iface.wdev = m[1];
        else if ((m = rawLine.match(/^\t\taddr\s+(\S+)$/)))         iface.addr = m[1];
        else if ((m = rawLine.match(/^\t\tssid\s+(.+)$/)))          iface.ssid = m[1];
        else if ((m = rawLine.match(/^\t\ttype\s+(.+)$/)))          iface.type = m[1];
        else if ((m = rawLine.match(/^\t\tchannel\s+(.+)$/)))       iface.channel = m[1];
        else if ((m = rawLine.match(/^\t\ttxpower\s+(.+)$/)))       iface.txpower = m[1];
        else if ((m = rawLine.match(/^\t\tRadios:\s+(.+)$/)))       iface.radios = m[1].trim().split(/\s+/).map(Number);
    }
    return result;
}

// --- GROUP 1: UCI functions ---

async function uci_read(config) {
    try {
        // -X: use internal section names (cfg…) matching ubus wireless status keys.
        // Without -X, anonymous sections appear as @type[N] which don't match ubus.
        const res = await fs.exec('/sbin/uci', ['-X', 'show', config]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(parseUciOutput(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function uci_write(config, section, values) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const parts = [];
        for (const [k, v] of Object.entries(values)) {
            if (v === null)
                parts.push(`{ /sbin/uci -q delete '${config}.${section}.${k}' 2>/dev/null || true; }`);
            else if (v !== undefined)
                parts.push(`/sbin/uci set '${config}.${section}.${k}=${v}'`);
        }
        parts.push(`/sbin/uci commit '${config}'`);
        const res = await fs.exec('/bin/sh', ['-c', parts.join(' && ')]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        // Verify by reading back
        const verify = await fs.exec('/sbin/uci', ['show', `${config}.${section}`]);
        let allMatch = true;
        for (const [k, v] of Object.entries(values)) {
            if (v === undefined) continue;
            const present = verify.stdout.includes(`${config}.${section}.${k}=`);
            if (v === null ? present : !present) { allMatch = false; break; }
        }
        hwBusy = false;
        if (!allMatch) return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_add(config, type) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        // Must run as shell: rpcd uci add doesn't work for wifi-iface
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci add '${config}' '${type}' && /sbin/uci commit '${config}'`
        ]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const sectionId = res.stdout.trim();
        // Verify the new section exists
        const verify = await fs.exec('/sbin/uci', ['show', `${config}.${sectionId}`]);
        if (verify.code !== 0 || !verify.stdout.includes(sectionId)) {
            hwBusy = false;
            return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        }
        hwBusy = false;
        return { ok: true, status: 'OK', verified: true, data: { section: sectionId }, error: null };
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function relayd_setup(uplink_net, local_net) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const sid = 'relay_bridge';
        const res = await fs.exec('/bin/sh', ['-c', [
            `/sbin/uci set 'network.${sid}=interface'`,
            `/sbin/uci set 'network.${sid}.proto=relay'`,
            `/sbin/uci -q delete 'network.${sid}.network' 2>/dev/null || true`,
            `/sbin/uci add_list 'network.${sid}.network=${uplink_net}'`,
            `/sbin/uci add_list 'network.${sid}.network=${local_net}'`,
            `/sbin/uci set 'network.${sid}.forward_bcast=1'`,
            `/sbin/uci set 'network.${sid}.forward_dhcp=1'`,
            `/sbin/uci commit network`,
            `/sbin/uci set 'dhcp.lan.ignore=1'`,
            `/sbin/uci commit dhcp`,
            `/etc/init.d/dnsmasq restart`
        ].join(' && ')]);
        hwBusy = false;
        return res.code === 0 ? ok(null) : mkErr('exec_failed');
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function relayd_remove() {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/bin/sh', ['-c', [
            `/sbin/uci -q delete 'network.relay_bridge'`,
            `/sbin/uci -q delete 'network.relayd_up'`,
            `/sbin/uci commit network`,
            `/sbin/uci -q delete 'dhcp.lan.ignore'`,
            `/sbin/uci commit dhcp`,
            `/etc/init.d/dnsmasq restart`
        ].join('; ')]);
        hwBusy = false;
        return res.code === 0 ? ok(null) : mkErr('exec_failed');
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

// Ensure a named interface section exists in /etc/config/network with proto=dhcp.
// Called when adding a STA wifi-iface to guarantee netifd runs a DHCP client.
async function uci_ensure_network_iface(name) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const check = await fs.exec('/sbin/uci', ['-q', 'get', `network.${name}`]);
        if (check.code === 0) { hwBusy = false; return ok(null); }
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci set 'network.${name}=interface' && ` +
            `/sbin/uci set 'network.${name}.proto=dhcp' && ` +
            `/sbin/uci commit network`
        ]);
        hwBusy = false;
        return res.code === 0 ? ok(null) : mkErr('exec_failed');
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function fw_wan_add_network(name) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const zone = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci show firewall | grep -m1 "\\.name='wan'" | sed "s/\\.name.*//"`
        ]);
        const z = zone.stdout && zone.stdout.trim();
        if (!z) { hwBusy = false; return mkErr('fw_wan_zone_not_found'); }
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci add_list '${z}.network=${name}' && /sbin/uci commit firewall && /etc/init.d/firewall reload`
        ]);
        hwBusy = false;
        return res.code === 0 ? ok(null) : mkErr('exec_failed');
    } catch(e) { hwBusy = false; return mkErr('exec_failed'); }
}

async function fw_wan_remove_network(name) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const zone = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci show firewall | grep -m1 "\\.name='wan'" | sed "s/\\.name.*//"`
        ]);
        const z = zone.stdout && zone.stdout.trim();
        if (!z) { hwBusy = false; return ok(null); }
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci -q del_list '${z}.network=${name}'; /sbin/uci commit firewall && /etc/init.d/firewall reload`
        ]);
        hwBusy = false;
        return res.code === 0 ? ok(null) : mkErr('exec_failed');
    } catch(e) { hwBusy = false; return mkErr('exec_failed'); }
}

async function uci_reorder(config, section, position) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci reorder '${config}.${section}=${position}' && /sbin/uci commit '${config}'`
        ]);
        hwBusy = false;
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_delete(config, section) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci delete '${config}.${section}' && /sbin/uci commit '${config}'`
        ]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        // Verify deleted: uci show should return nothing / error
        const verify = await fs.exec('/sbin/uci', ['show', `${config}.${section}`]);
        if (verify.stdout && verify.stdout.trim() !== '') {
            hwBusy = false;
            return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        }
        hwBusy = false;
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_list_add(config, section, key, value) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci add_list '${config}.${section}.${key}=${value}' && /sbin/uci commit '${config}'`
        ]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const verify = await fs.exec('/sbin/uci', ['show', `${config}.${section}.${key}`]);
        if (!verify.stdout.includes(value)) {
            hwBusy = false;
            return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        }
        hwBusy = false;
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_list_del(config, section, key, value) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci del_list '${config}.${section}.${key}=${value}' && /sbin/uci commit '${config}'`
        ]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const verify = await fs.exec('/sbin/uci', ['get', `${config}.${section}.${key}`]);
        if (verify.stdout.includes(value)) {
            hwBusy = false;
            return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        }
        hwBusy = false;
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

// --- GROUP 2: ubus functions (read-only, no mutex) ---

async function ubus_wireless_status() {
    try {
        const res = await fs.exec('/bin/ubus', ['call', 'network.wireless', 'status']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(JSON.parse(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function ubus_hostapd_legacy_status(phy, radio_idx) {
    try {
        const ifname = `${phy}.${radio_idx}-ap0`;
        const res = await fs.exec('/bin/ubus', ['call', `hostapd.${ifname}`, 'get_status']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(JSON.parse(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function ubus_iwinfo_info(ifname) {
    try {
        const res = await fs.exec('/bin/ubus', ['call', 'iwinfo', 'info',
            JSON.stringify({ device: ifname })
        ]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(JSON.parse(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function ubus_iwinfo_devices() {
    try {
        const res = await fs.exec('/bin/ubus', ['call', 'iwinfo', 'devices']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(JSON.parse(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function ubus_network_interface(name) {
    try {
        const res = await fs.exec('/bin/ubus', ['call', `network.interface.${name}`, 'status']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(JSON.parse(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- GROUP 3: hostapd_cli functions (read-only, no mutex) ---

async function hostapd_stat(ifname, link) {
    try {
        const args = ['-i', ifname];
        if (link !== null && link !== undefined)
            args.push('-l', String(link));
        args.push('stat');
        const res = await fs.exec('/usr/sbin/hostapd_cli', args);
        if (res.code === 0 && (res.stdout || '').trim()) {
            const d = parseKv(res.stdout);
            if (!d.state && d.status) d.state = d.status;
            if (d.freq && !d.frequency) d.frequency = d.freq;
            return ok(d);
        }
    } catch(e) {}
    // OpenWrt 25.12+ images often ship hostapd without hostapd_cli; ubus works everywhere.
    const ub = await hostapd_ubus_stat(ifname);
    if (!ub.ok) return mkErr('exec_failed');
    const d = Object.assign({}, ub.data || {});
    if (!d.state) d.state = d.status || 'ENABLED';
    if (d.freq && !d.frequency) d.frequency = d.freq;
    if (d.chan_util_avg === undefined && d.airtime && d.airtime.utilization !== undefined)
        d.chan_util_avg = d.airtime.utilization;
    if (d.channel !== undefined && d.freq === undefined) {
        const ch = parseInt(d.channel);
        if (!isNaN(ch)) d.freq = ch <= 14 ? 2407 + ch * 5 : (ch === 14 ? 2484 : 5000 + ch * 5);
    }
    return ok(d);
}

// Non-hanging alternative: ubusd returns "Not found" immediately if hostapd is down
async function hostapd_ubus_stat(ifname) {
    try {
        const res = await fs.exec('/bin/ubus', ['call', `hostapd.${ifname}`, 'get_status']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(JSON.parse(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function hostapd_ubus_clients(ifname) {
    try {
        const res = await fs.exec('/bin/ubus', ['call', `hostapd.${ifname}`, 'get_clients']);
        if (res.code !== 0) return mkErr('exec_failed');
        const j = JSON.parse(res.stdout || '{}');
        const clients = j.clients || {};
        const list = [];
        for (const [mac, info] of Object.entries(clients)) {
            const sta = Object.assign({ mac: mac.toLowerCase() }, info || {});
            // Normalise ubus capability flags so generic EHT/HE/VHT detection works
            if (sta.eht && (sta.eht === true || typeof sta.eht === 'object')) sta.eht_capab = '1';
            if (sta.he  && (sta.he  === true || typeof sta.he  === 'object')) sta.he_capab  = '1';
            if (sta.vht && (sta.vht === true || typeof sta.vht === 'object')) sta.vht_capab = '1';
            if (sta.ht  && (sta.ht  === true || typeof sta.ht  === 'object')) sta.ht_capab  = '1';
            list.push(sta);
        }
        return ok(list);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function hostapd_all_sta(ifname) {
    try {
        const res = await fs.exec('/usr/sbin/hostapd_cli', ['-i', ifname, 'all_sta']);
        if (res.code === 0 && (res.stdout || '').trim()) {
            const stations = [];
            let cur = null;
            for (const line of res.stdout.split('\n')) {
                const trimmed = line.trim();
                if (/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(trimmed)) {
                    if (cur) stations.push(cur);
                    cur = { mac: trimmed };
                } else if (cur && trimmed.includes('=')) {
                    const eq = trimmed.indexOf('=');
                    cur[trimmed.substring(0, eq)] = trimmed.substring(eq + 1);
                }
            }
            if (cur) stations.push(cur);
            if (stations.length) return ok(stations);
        }
    } catch(e) {}
    return hostapd_ubus_clients(ifname);
}

async function hostapd_sta(ifname, link, mac) {
    try {
        const args = ['-i', ifname];
        if (link !== null && link !== undefined)
            args.push('-l', String(link));
        args.push('sta', mac);
        const res = await fs.exec('/usr/sbin/hostapd_cli', args);
        if (res.code === 0 && (res.stdout || '').trim()) return ok(parseKv(res.stdout));
    } catch(e) {}
    const all = await hostapd_ubus_clients(ifname);
    if (all.ok) {
        const found = all.data.find(x => String(x.mac).toLowerCase() === String(mac).toLowerCase());
        if (found) return ok(found);
    }
    return mkErr('exec_failed');
}

async function hostapd_del_client(ifname, mac) {
    try {
        const res = await fs.exec('/usr/sbin/hostapd_cli', ['-i', ifname, 'deauthenticate', mac]);
        if (res.code === 0 && /^OK\b/m.test(res.stdout || '')) return ok({ method: 'hostapd_cli' });
    } catch(e) {}
    try {
        const payload = JSON.stringify({ addr: mac, reason: 5, deauth: true, ban_time: 0 });
        const res = await fs.exec('/bin/ubus', ['call', `hostapd.${ifname}`, 'del_client', payload]);
        if (res.code !== 0) return mkErr('exec_failed');
        const out = (res.stdout || '').trim();
        if (out && out !== '{}' && /Not found|Invalid/i.test(out)) return mkErr('exec_failed');
        return ok({ method: 'ubus' });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- Device discovery helpers (generic across phy/driver topologies) ---
async function list_phys() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'ls -1 /sys/class/ieee80211 2>/dev/null | grep -E "^phy[0-9]+$"'
        ]);
        if (res.code === 0) {
            const phys = res.stdout.trim().split('\n')
                .filter(x => /^phy\d+$/.test(x))
                .sort((a, b) => parseInt(a.slice(3)) - parseInt(b.slice(3)));
            if (phys.length) return phys;
        }
    } catch(e) {}
    return ['phy0'];
}

async function phy_for_radio(radio_id) {
    const phys = await list_phys();
    const m = String(radio_id || '').match(/(\d+)/);
    const n = m ? parseInt(m[1]) : 0;
    return phys[n] || phys[0] || 'phy0';
}

async function mt76_debug_phy() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'for p in /sys/kernel/debug/ieee80211/phy*; do' +
            '  [ -d "$p/mt76" ] && basename "$p" && break;' +
            'done'
        ]);
        if (res.code === 0 && res.stdout.trim()) return res.stdout.trim();
    } catch(e) {}
    return 'phy0';
}

async function all_wifi_ifaces() {
    try {
        const dev = await iw_dev();
        if (!dev.ok || !dev.data || !dev.data.interfaces) return [];
        const out = [];
        for (const phy of Object.keys(dev.data.interfaces)) {
            const pdata = dev.data.interfaces[phy] || {};
            for (const iname of Object.keys(pdata.interfaces || {}))
                out.push({ phy, ifname: iname, data: pdata.interfaces[iname] });
        }
        return out;
    } catch(e) {
        return [];
    }
}

// --- GROUP 4: iw functions (read-only, no mutex) ---

async function iw_dev() {
    try {
        const res = await fs.exec('/usr/sbin/iw', ['dev']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok({ raw: res.stdout, interfaces: parseIwDev(res.stdout) });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// Returns noise floor (dBm) keyed by frequency (MHz) for all active channels.
// Tries common AP interface names; one is enough — survey reports all active freqs on the shared phy.
async function iw_survey_noise() {
    try {
        const ifaces = await all_wifi_ifaces();
        let candidates = ifaces.filter(x => /ap/i.test(x.ifname)).map(x => x.ifname);
        candidates = candidates.concat(ifaces.map(x => x.ifname));
        if (!candidates.length) candidates = ['phy0.0-ap0', 'phy0.1-ap0', 'phy0.2-ap0'];
        candidates = [...new Set(candidates)];
        let stdout = null;
        for (const iface of candidates) {
            const res = await fs.exec('/usr/sbin/iw', ['dev', iface, 'survey', 'dump']);
            if (res.code === 0 && (res.stdout || '').includes('[in use]')) {
                stdout = res.stdout;
                break;
            }
        }
        if (!stdout) return mkErr('exec_failed');
        const result = {};
        let curFreq = null;
        for (const line of stdout.split('\n')) {
            const fm = line.match(/frequency:\s*(\d+)\s*MHz.*\[in use\]/);
            if (fm) { curFreq = parseInt(fm[1]); continue; }
            if (curFreq) {
                const nm = line.match(/noise:\s*([-\d]+)\s*dBm/);
                if (nm) { result[curFreq] = parseInt(nm[1]); curFreq = null; }
                else if (line.trim().startsWith('frequency:')) curFreq = null;
            }
        }
        return ok(result);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function iw_station_dump(ifname) {
    try {
        const res = await fs.exec('/usr/sbin/iw', ['dev', ifname, 'station', 'dump']);
        if (res.code !== 0) return mkErr('exec_failed');
        const stations = [];
        let cur = null, curLink = null;
        for (const line of res.stdout.split('\n')) {
            let m;
            if ((m = line.match(/^Station\s+(\S+)\s+\(on\s+(\S+)\)/))) {
                if (cur) stations.push(cur);
                cur = { mac: m[1], iface: m[2], links: {} };
                curLink = null;
            } else if (cur && (m = line.match(/^\tLink\s+(\d+):$/))) {
                curLink = parseInt(m[1]);
                cur.links[curLink] = {};
            } else if (cur && curLink !== null && (m = line.match(/^\t\t(.+?):\s+(.*)$/))) {
                cur.links[curLink][m[1].trim()] = m[2].trim();
            } else if (cur && (m = line.match(/^\t(.+?):\s+(.+)$/))) {
                curLink = null;
                cur[m[1].trim()] = m[2].trim();
            }
        }
        if (cur) stations.push(cur);
        return ok(stations);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function iw_link(ifname) {
    try {
        const res = await fs.exec('/usr/sbin/iw', ['dev', ifname, 'link']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok({ raw: res.stdout.trim() });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function iwinfo_scan(radio_id) {
    // Try radio-specific interfaces first (STA before AP — wpa_supplicant keeps cached
    // results on managed interfaces; AP interfaces return empty when wpa_supplicant
    // is active). Fall back to sta-mld0 / phy0.0-sta* which always have cached results
    // when any MLO STA is connected, regardless of the requested radio.
    const phy = await phy_for_radio(radio_id);
    const ifaces = await all_wifi_ifaces();
    const onPhy = ifaces.filter(x => x.phy === phy).map(x => x.ifname);
    const sta = onPhy.filter(n => /sta/i.test(n));
    const ap  = onPhy.filter(n => /ap/i.test(n));
    const others = ifaces.filter(x => x.phy !== phy).map(x => x.ifname);
    const candidates = [...new Set([].concat(sta, ap, others, ['sta-mld0']))];
    if (!candidates.length) candidates.push('phy0.0-sta0');
    let results = [];
    for (const iface of candidates) {
        try {
            results = await callIwInfoScan(iface);
            if (Array.isArray(results) && results.length) break;
        } catch(_) {}
    }
    return ok(Array.isArray(results) ? results : []);
}

async function iw_phy_info(radio_id) {
    try {
        const phy = await phy_for_radio(radio_id);
        const res = await fs.exec('/usr/sbin/iw', [phy, 'info']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok({ raw: res.stdout.trim() });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function iw_channels(radio_id) {
    try {
        const phy = await phy_for_radio(radio_id);
        const res = await fs.exec('/usr/sbin/iw', [phy, 'channels']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok({ raw: res.stdout.trim() });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function iw_reg() {
    try {
        const res = await fs.exec('/usr/sbin/iw', ['reg', 'get']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok({ raw: res.stdout.trim() });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- GROUP 5: wpa_cli functions (read-only, no mutex) ---

async function wpa_status(ifname) {
    try {
        const res = await fs.exec('/usr/sbin/wpa_cli', ['-i', ifname, 'status']);
        if (res.code === 0 && (res.stdout || '').trim()) return ok(parseKv(res.stdout));
    } catch(e) {}
    // Fallback: derive station state from `iw dev <if> link` (works without wpa_cli).
    try {
        const res = await fs.exec('/usr/sbin/iw', ['dev', ifname, 'link']);
        if (res.code !== 0) return mkErr('exec_failed');
        const raw = res.stdout || '';
        if (!/Connected to\s+([0-9a-f:]{17})/i.test(raw)) return ok({ wpa_state: 'DISCONNECTED' });
        const bssid = raw.match(/Connected to\s+([0-9a-f:]{17})/i)[1];
        const ssid  = (raw.match(/SSID:\s*(.*)/) || [])[1] || null;
        const sig   = raw.match(/signal:\s*(-?\d+)/);
        const freq  = raw.match(/freq:\s*(\d+)/);
        const tx    = raw.match(/tx bitrate:\s*([^\n]+)/);
        const rx    = raw.match(/rx bitrate:\s*([^\n]+)/);
        return ok({
            wpa_state: 'COMPLETED',
            ssid,
            bssid,
            signal: sig ? sig[1] : null,
            freq: freq ? freq[1] : null,
            tx_bitrate: tx ? tx[1].trim() : null,
            rx_bitrate: rx ? rx[1].trim() : null
        });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function wpa_bss(ifname, bssid) {
    try {
        const res = await fs.exec('/usr/sbin/wpa_cli', ['-i', ifname, 'bss', bssid]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(parseKv(res.stdout));
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function wpa_scan_results(ifname) {
    try {
        const res = await fs.exec('/usr/sbin/wpa_cli', ['-i', ifname, 'scan_results']);
        if (res.code !== 0) return mkErr('exec_failed');
        const results = [];
        const lines = res.stdout.trim().split('\n');
        // First line is header: bssid / frequency / signal level / flags / ssid
        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split('\t');
            if (cols.length >= 5) {
                results.push({
                    bssid:  cols[0],
                    freq:   parseInt(cols[1]),
                    signal: parseInt(cols[2]),
                    flags:  cols[3],
                    ssid:   cols[4]
                });
            }
        }
        return ok(results);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- GROUP 6: sysfs functions (read-only, no mutex) ---

async function iface_stats(ifname) {
    try {
        const base = '/sys/class/net/' + ifname + '/statistics/';
        const [rxR, txR] = await Promise.all([
            fs.exec('/bin/cat', [base + 'rx_bytes']),
            fs.exec('/bin/cat', [base + 'tx_bytes'])
        ]);
        if (rxR.code !== 0 || txR.code !== 0) return mkErr('read_failed');
        const rx = parseInt(rxR.stdout.trim());
        const tx = parseInt(txR.stdout.trim());
        if (isNaN(rx) || isNaN(tx)) return mkErr('parse_failed');
        return ok({ rx, tx, ts: Date.now() });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function sysfs_read(path) {
    try {
        const res = await fs.exec('/bin/cat', [path]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout.trim());
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function sysfs_thermal() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'for d in /sys/class/thermal/thermal_zone*; do' +
            '  name=$(cat "$d/type" 2>/dev/null);' +
            '  temp=$(cat "$d/temp" 2>/dev/null);' +
            '  [ -n "$name" ] && echo "$name:$temp";' +
            'done'
        ]);
        if (res.code !== 0) return mkErr('exec_failed');
        const zones = {};
        for (const line of res.stdout.trim().split('\n')) {
            const colon = line.indexOf(':');
            if (colon > 0) {
                const name = line.substring(0, colon);
                const temp = parseInt(line.substring(colon + 1));
                zones[name] = temp;
            }
        }
        return ok(zones);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// WiFi chip (mt7996) per-band temperatures via hwmon under phy0 PCIe device.
// Returns { band0: milliC, band1: milliC, band2: milliC } — null fields if unavailable.
async function sysfs_wifi_temp() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'for d in /sys/class/ieee80211/phy*/hwmon* /sys/class/ieee80211/phy*/hwmon/hwmon*; do' +
            '  [ -d "$d" ] || continue;' +
            '  name=$(cat "$d/name" 2>/dev/null);' +
            '  temp=$(cat "$d/temp1_input" 2>/dev/null);' +
            '  [ -n "$name" ] && [ -n "$temp" ] && echo "$name:$temp";' +
            'done'
        ]);
        if (res.code !== 0 || !res.stdout.trim()) return ok({ band0: null, band1: null, band2: null });
        const bands = [null, null, null];
        const unnumbered = [];
        for (const line of res.stdout.trim().split('\n')) {
            const colon = line.indexOf(':');
            if (colon <= 0) continue;
            const name = line.substring(0, colon);
            const val = parseInt(line.substring(colon + 1));
            if (isNaN(val)) continue;
            const m = name.match(/\.(\d+)$/);
            if (m) {
                const idx = parseInt(m[1]);
                if (idx >= 0 && idx < 3 && bands[idx] == null) bands[idx] = val;
            } else {
                unnumbered.push(val);
            }
        }
        for (let i = 0; i < unnumbered.length && i < 3; i++)
            if (bands[i] == null) bands[i] = unnumbered[i];
        return ok({ band0: bands[0], band1: bands[1], band2: bands[2] });
    } catch(e) {
        return ok({ band0: null, band1: null, band2: null });
    }
}

async function sysfs_fw_version() {
    try {
        const phy = await mt76_debug_phy();
        const res = await fs.exec('/bin/cat',
            [`/sys/kernel/debug/ieee80211/${phy}/mt76/fw_version`]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout.trim());
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function sysfs_sku_disable() {
    try {
        const phy = await mt76_debug_phy();
        const res = await fs.exec('/bin/cat',
            [`/sys/kernel/debug/ieee80211/${phy}/mt76/sku_disable`]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout.trim() === '1');
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function sysfs_txpower_info(band_idx) {
    try {
        const phy = await mt76_debug_phy();
        const path = `/sys/kernel/debug/ieee80211/${phy}/mt76/band${band_idx}/txpower_info`;
        const res = await fs.exec('/bin/cat', [path]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout.trim());
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function sysfs_dfs_status() {
    try {
        const phy = await mt76_debug_phy();
        const res = await fs.exec('/bin/cat',
            [`/sys/kernel/debug/ieee80211/${phy}/dfs_status`]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout.trim());
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// Per-link txpower: link N maps to band N on mt76 (single-phy device, ifname not used for path)
async function sysfs_link_txpower(ifname, link_idx) {
    try {
        const phy = await mt76_debug_phy();
        const path = `/sys/kernel/debug/ieee80211/${phy}/mt76/band${link_idx}/txpower_info`;
        const res = await fs.exec('/bin/cat', [path]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok({ link_idx: link_idx, ifname: ifname, raw: res.stdout.trim() });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// Read txpower_info for all bands (links 0-2)
async function sysfs_mt76_links_info(ifname) {
    try {
        const phy = await mt76_debug_phy();
        const bands = [];
        for (let i = 0; i <= 2; i++) {
            const path = `/sys/kernel/debug/ieee80211/${phy}/mt76/band${i}/txpower_info`;
            const res = await fs.exec('/bin/cat', [path]);
            bands.push({
                band: i,
                txpower_info: res.code === 0 ? res.stdout.trim() : null
            });
        }
        return ok(bands);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function sysfs_kernel_version() {
    try {
        const res = await fs.exec('/bin/cat', ['/proc/version']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout.trim());
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// Generic Wi-Fi hardware discovery: PHY, driver, PCI/USB/SDIO IDs and device model.
async function sysfs_wifi_hardware() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'for p in /sys/class/ieee80211/phy*; do' +
            '  [ -e "$p" ] || continue;' +
            '  phy=$(basename "$p");' +
            '  drv=$(basename "$(readlink -f "$p/device/driver" 2>/dev/null)" 2>/dev/null);' +
            '  uevent=$(cat "$p/device/uevent" 2>/dev/null | tr "\n" ";");' +
            '  modalias=$(cat "$p/device/modalias" 2>/dev/null);' +
            '  echo "$phy|$drv|$modalias|$uevent";' +
            'done'
        ]);
        if (res.code !== 0) return mkErr('exec_failed');
        const list = [];
        for (const line of (res.stdout || '').trim().split('\n')) {
            if (!line) continue;
            const [phy, driver, modalias, uevent] = line.split('|');
            const kv = {};
            for (const part of String(uevent || '').split(';')) {
                const eq = part.indexOf('=');
                if (eq > 0) kv[part.substring(0, eq)] = part.substring(eq + 1);
            }
            list.push({
                phy: phy || null,
                driver: driver || kv.DRIVER || null,
                modalias: modalias || null,
                vendor: kv.PCI_ID ? kv.PCI_ID.split(':')[0] : (kv.VENDOR || null),
                device: kv.PCI_ID ? kv.PCI_ID.split(':')[1] : (kv.PRODUCT || null),
                subsys_vendor: kv.PCI_SUBSYS_ID ? kv.PCI_SUBSYS_ID.split(':')[0] : null,
                subsys_device: kv.PCI_SUBSYS_ID ? kv.PCI_SUBSYS_ID.split(':')[1] : null,
                name: kv.PCI_CLASS || kv.DRIVER || null,
                uevent: kv
            });
        }
        return ok(list);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// Filtered kernel log used for generic firmware / chipset identification when
// driver debugfs interfaces are absent (ath12k, iwlwifi, newer mt76, ...).
async function system_dmesg_wifi() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'dmesg 2>/dev/null | grep -iE "firmware|mt79|mt76|ath12k|ath11k|qcn|wcn|iwlwifi|be200|ieee80211" | tail -n 160'
        ]);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout || '');
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- GROUP 7: system functions ---

async function system_wifi_restart() {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        // Run wifi reload detached — rpcd returns immediately, reload happens in background.
        // Avoids rpcd timeout and properly tears down MLD interfaces (ubus down/up did not).
        // nohup not available in OpenWrt busybox; subshell + & is sufficient (rpcd has no controlling tty)
        await fs.exec('/bin/sh', ['-c', '( /sbin/wifi reload >/tmp/wifi-reload.log 2>&1 ) &']);
        hwBusy = false;
        return { ok: true, status: 'PENDING_RELOAD', verified: false, data: null, error: null };
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function system_wifi_reload() {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        await fs.exec('/sbin/wifi', ['reload']);
        const deadline = Date.now() + 15000;
        let verified = false;
        while (Date.now() < deadline) {
            const iw = await fs.exec('/usr/sbin/iw', ['dev']);
            if (iw.code === 0 && iw.stdout.includes('type AP')) {
                verified = true; break;
            }
            await sleep(500);
        }
        hwBusy = false;
        if (!verified)
            return { ok: false, status: 'PENDING_RELOAD', verified: false, data: null, error: 'timeout' };
        return { ok: true, status: 'PENDING_RELOAD', verified: true, data: null, error: null };
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function system_reboot() {
    if (hwBusy) return busy();
    // Fire and forget — SSH session will be lost; no verification possible
    try {
        fs.exec('/sbin/reboot', []);
        return { ok: true, status: 'PENDING_REBOOT', verified: false, data: null, error: null };
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function system_logs() {
    try {
        const res = await fs.exec('/sbin/logread', []);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function system_clear_logs() {
    try {
        const res = await fs.exec('/bin/sh', ['-c', '/etc/init.d/log restart >/dev/null 2>&1']);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(null);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function system_exec(cmd, args) {
    try {
        const res = await fs.exec(cmd, Array.isArray(args) ? args : []);
        return {
            ok:       res.code === 0,
            status:   res.code === 0 ? 'OK' : 'ERROR',
            verified: true,
            data:     { code: res.code, stdout: res.stdout, stderr: res.stderr },
            error:    res.code !== 0 ? 'exec_failed' : null
        };
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function wireless_backup() {
    try {
        const res = await fs.exec('/bin/cat', ['/etc/config/wireless']);
        if (res.code !== 0) return mkErr('read_failed');
        return ok(res.stdout);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function wireless_restore(content) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const wRes = await fs.write('/etc/config/wireless', content);
        if (!wRes) { hwBusy = false; return mkErr('write_failed'); }
        await fs.exec('/bin/sh', ['-c', '( /sbin/wifi reload >/tmp/wifi-reload.log 2>&1 ) &']);
        hwBusy = false;
        return { ok: true, status: 'PENDING_RELOAD', verified: false, data: null, error: null };
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

const UPDATE_SCRIPT = '/usr/libexec/wifimgr-update';

function parseUpdateResponse(stdout, code) {
    const info = {};
    let okFlag = false;
    (stdout || '').split('\n').forEach(function(line) {
        line = line.trim();
        if (!line) return;
        if (line === 'OK') { okFlag = true; return; }
        const eq = line.indexOf('=');
        if (eq > 0) info[line.substring(0, eq)] = line.substring(eq + 1);
    });
    if (code === 0 && okFlag) {
        return {
            ok: true, status: 'OK', verified: true, error: null,
            data: {
                pm: info.PM || null,
                latest: info.LATEST || null,
                i18nInstalled: info.I18N === '1'
            }
        };
    }
    return {
        ok: false, status: 'ERROR', verified: true,
        data: null,
        error: info.ERROR || 'exec_failed',
        detail: info.DETAIL || '',
        latest: info.LATEST || null
    };
}

async function system_update_run(action, extraArgs) {
    try {
        const res = await fs.exec('/bin/sh', [UPDATE_SCRIPT, action].concat(extraArgs || []));
        return parseUpdateResponse(res.stdout, res.code);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function system_update_check() {
    return system_update_run('check', []);
}

async function system_update_install(currentVersion) {
    const v = String(currentVersion || '');
    if (!/^[0-9]+\.[0-9]+\.[0-9]+(-r[0-9]+)?$/.test(v)) return mkErr('invalid_version');
    return system_update_run('install', [v]);
}

async function system_update_reinstall(currentVersion, allowDowngrade) {
    const v = String(currentVersion || '');
    if (!/^[0-9]+\.[0-9]+\.[0-9]+(-r[0-9]+)?$/.test(v)) return mkErr('invalid_version');
    return system_update_run('reinstall', [v, allowDowngrade ? '1' : '0']);
}

// --- GROUP 8: mlo-steerd daemon control ---

const STEERD_SCRIPT = '/root/mlo-steerd.sh';
const STEERD_MODES = ['auto', 'all_on', '5g_only'];
// Match only the daemon process (command or first arg is the script path).
// Using ps fields avoids matching the `sh -c ...` wrapper that contains the
// script path/pattern, which made `pgrep -f mlo-steerd` match itself.
const STEERD_PIDS_SH = "ps w | awk '$5 == \"" + STEERD_SCRIPT + "\" || $6 == \"" + STEERD_SCRIPT + "\" {print $1}'";

// Returns Neg-TTLM TID mapping for a given client MAC from hostapd.
// { active: bool, tids: [ { tid, uplink, downlink } ] }
async function hostapd_get_neg_ttlm(ifname, mac) {
    try {
        const res = await fs.exec('/usr/sbin/hostapd_cli', ['-i', ifname, 'get_neg_ttlm', mac]);
        if (res.code !== 0) return mkErr('exec_failed');
        const text = res.stdout || '';
        if (!text.includes('TID')) return ok({ active: false, tids: [] });
        const tids = [];
        for (const line of text.split('\n')) {
            const m = line.match(/TID\s+(\d+):\s+(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+)/);
            if (m) tids.push({ tid: parseInt(m[1]), uplink: parseInt(m[2], 16), downlink: parseInt(m[3], 16) });
        }
        return ok({ active: tids.length > 0, tids });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function steerd_status() {
    try {
        const [pidRes, logRes, scriptRes, modeRes] = await Promise.all([
            fs.exec('/bin/sh', ['-c', STEERD_PIDS_SH + ' | head -1']),
            fs.exec('/bin/sh', ['-c', 'tail -25 /tmp/steerd.log 2>/dev/null || true']),
            fs.exec('/bin/sh', ['-c', 'test -f ' + STEERD_SCRIPT + ' && echo yes || echo no']),
            fs.exec('/sbin/uci', ['-q', 'get', 'mlo-steerd.global.mode'])
        ]);
        const pid = (pidRes.stdout || '').trim();
        return ok({
            running:         pid !== '',
            pid:             pid ? parseInt(pid) : null,
            log:             (logRes.stdout || '').trim().split('\n').filter(Boolean),
            script_present:  (scriptRes.stdout || '').trim() === 'yes',
            config_present:  modeRes.code === 0 && (modeRes.stdout || '').trim() !== ''
        });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function steerd_start() {
    try {
        const hasPid = 'test -n "$(' + STEERD_PIDS_SH + ')"';
        const cmd = 'sh ' + STEERD_SCRIPT + ' </dev/null >/tmp/steerd.log 2>&1 & ' +
            'i=0; while [ $i -lt 5 ]; do ' + hasPid + ' && exit 0; sleep 1; i=$((i+1)); done; exit 1';
        const res = await fs.exec('/bin/sh', ['-c', cmd]);
        return res.code === 0 ? ok(null) : mkErr('start_failed');
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function steerd_stop() {
    try {
        const cmd = 'pids=$(' + STEERD_PIDS_SH + '); [ -z "$pids" ] || kill $pids 2>/dev/null; ' +
            'i=0; while [ $i -lt 5 ]; do pids=$(' + STEERD_PIDS_SH + '); [ -z "$pids" ] && break; sleep 1; i=$((i+1)); done; true';
        await fs.exec('/bin/sh', ['-c', cmd]);
        return ok(null);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function steerd_get_mode() {
    try {
        const res = await fs.exec('/sbin/uci', ['-q', 'get', 'mlo-steerd.global.mode']);
        const raw = (res.stdout || '').trim();
        return ok(STEERD_MODES.includes(raw) ? raw : 'auto');
    } catch(e) {
        return ok('auto');
    }
}

async function steerd_set_mode(mode) {
    try {
        if (!STEERD_MODES.includes(mode)) return mkErr('invalid_mode');
        const res = await fs.exec('/bin/sh', ['-c',
            `/sbin/uci set 'mlo-steerd.global.mode=${mode}' && /sbin/uci commit mlo-steerd`
        ]);
        if (res.code !== 0) return mkErr('uci_failed');
        // Restart a running daemon so the new mode takes effect immediately.
        const pidRes = await fs.exec('/bin/sh', ['-c', STEERD_PIDS_SH + ' | head -1']);
        if ((pidRes.stdout || '').trim()) {
            await steerd_stop();
            const started = await steerd_start();
            if (!started.ok) return mkErr('restart_failed');
        }
        return ok(null);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- Module export ---

const System = {
    // GROUP 1: UCI
    uci_read,
    uci_write,
    uci_add,
    uci_ensure_network_iface,
    relayd_setup,
    relayd_remove,
    fw_wan_add_network,
    fw_wan_remove_network,
    uci_reorder,
    uci_delete,
    uci_list_add,
    uci_list_del,
    // GROUP 2: ubus
    ubus_wireless_status,
    ubus_hostapd_legacy_status,
    ubus_iwinfo_info,
    ubus_iwinfo_devices,
    ubus_network_interface,
    // GROUP 3: hostapd_cli
    hostapd_stat,
    hostapd_ubus_stat,
    hostapd_ubus_clients,
    hostapd_all_sta,
    hostapd_sta,
    hostapd_del_client,
    // GROUP 4: iw
    list_phys,
    phy_for_radio,
    mt76_debug_phy,
    all_wifi_ifaces,
    iw_dev,
    iw_station_dump,
    iw_link,
    iwinfo_scan,
    iw_phy_info,
    iw_channels,
    iw_reg,
    // GROUP 5: wpa_cli
    wpa_status,
    wpa_bss,
    wpa_scan_results,
    // GROUP 6: sysfs
    iface_stats,
    sysfs_read,
    iw_survey_noise,
    sysfs_thermal,
    sysfs_wifi_temp,
    sysfs_fw_version,
    sysfs_sku_disable,
    sysfs_txpower_info,
    sysfs_dfs_status,
    sysfs_link_txpower,
    sysfs_mt76_links_info,
    sysfs_kernel_version,
    sysfs_wifi_hardware,
    system_dmesg_wifi,
    // GROUP 7: system
    system_wifi_restart,
    system_wifi_reload,
    system_reboot,
    system_logs,
    system_clear_logs,
    system_exec,
    wireless_backup,
    wireless_restore,
    system_update_check,
    system_update_install,
    system_update_reinstall,
    // GROUP 8: mlo-steerd
    hostapd_get_neg_ttlm,
    steerd_status,
    steerd_start,
    steerd_stop,
    steerd_get_mode,
    steerd_set_mode
};

return baseclass.extend(System);
