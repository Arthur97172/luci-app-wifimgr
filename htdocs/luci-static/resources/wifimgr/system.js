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

// Parse shell-quoted UCI output values ('a' 'b', 'it'\''s', "a b").
// Handles single/double quotes and backslash escapes without executing a shell.
function parseShellWords(text) {
    const words = [];
    let cur = '', inWord = false;
    let i = 0;
    while (i < text.length) {
        const c = text[i];
        if (c === "'") {
            inWord = true; i++;
            while (i < text.length && text[i] !== "'") cur += text[i++];
            if (i < text.length) i++;
        } else if (c === '"') {
            inWord = true; i++;
            while (i < text.length && text[i] !== '"') {
                if (text[i] === '\\' && i + 1 < text.length && /["\\$`]/.test(text[i + 1])) {
                    cur += text[i + 1]; i += 2;
                } else {
                    cur += text[i++];
                }
            }
            if (i < text.length) i++;
        } else if (c === '\\' && i + 1 < text.length) {
            inWord = true; cur += text[i + 1]; i += 2;
        } else if (/\s/.test(c)) {
            if (inWord) { words.push(cur); cur = ''; inWord = false; }
            i++;
        } else {
            inWord = true; cur += c; i++;
        }
    }
    if (inWord) words.push(cur);
    return words;
}

// Parse UCI show output (-X flag gives machine-readable format)
// Lines: config.section=type  or  config.section.key='value'
// Section type is stored as '.type' to avoid collision with option named 'type'
function parseUciOutput(text) {
    const result = {};
    for (const line of String(text || '').split('\n')) {
        if (!line) continue;
        const eq = line.indexOf('=');
        if (eq < 0) continue;
        const path = line.substring(0, eq);
        const words = parseShellWords(line.substring(eq + 1));
        const val = words.length > 1 ? words : (words.length ? words[0] : '');
        const parts = path.split('.');
        if (parts.length < 2) continue;
        let node = result;
        for (let i = 0; i < parts.length - 1; i++) {
            if (node[parts[i]] === undefined || typeof node[parts[i]] !== 'object')
                node[parts[i]] = {};
            node = node[parts[i]];
        }
        const key = parts[parts.length - 1];
        // config.section=type line (2 parts): store section type as '.type'
        if (parts.length === 2) {
            if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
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

const UCI_ID_RE = /^[A-Za-z0-9_-]+$/;
const IFACE_NAME_RE = /^[A-Za-z0-9_]+$/;

function validUciId(v) {
    return typeof v === 'string' && UCI_ID_RE.test(v);
}

function uciValueMatches(actual, expected) {
    if (expected === null) return actual === undefined;
    if (Array.isArray(expected)) {
        const arr = Array.isArray(actual) ? actual : (actual === undefined ? [] : [actual]);
        return arr.length === expected.length &&
            arr.every((v, i) => String(v) === String(expected[i]));
    }
    if (Array.isArray(actual))
        return actual.length === 1 && String(actual[0]) === String(expected);
    return actual === String(expected);
}

async function uciReadSectionParsed(config, section) {
    try {
        const res = await fs.exec('/sbin/uci', ['-X', 'show', `${config}.${section}`]);
        if (res.code !== 0) return null;
        const parsed = parseUciOutput(res.stdout);
        return parsed && parsed[config] && parsed[config][section] || null;
    } catch(e) {
        return null;
    }
}

async function uciApplyValues(config, section, values) {
    for (const [k, raw] of Object.entries(values)) {
        if (k === '.type' || raw === undefined) continue;
        const path = `${config}.${section}.${k}`;
        if (raw === null) {
            const dr = await fs.exec('/sbin/uci', ['-q', 'delete', path]);
            // Deleting a missing option is harmless; other delete errors are not.
            if (dr.code !== 0 && (dr.stderr || '').trim() !== '') return false;
            continue;
        }
        if (Array.isArray(raw)) {
            await fs.exec('/sbin/uci', ['-q', 'delete', path]);
            for (const item of raw) {
                const ar = await fs.exec('/sbin/uci', ['add_list', `${path}=${String(item)}`]);
                if (ar.code !== 0) return false;
            }
            continue;
        }
        const sr = await fs.exec('/sbin/uci', ['set', `${path}=${String(raw)}`]);
        if (sr.code !== 0) return false;
    }
    const cr = await fs.exec('/sbin/uci', ['commit', config]);
    return cr.code === 0;
}

async function uciRestoreValues(config, section, touchedKeys, snapshot) {
    const restore = {};
    for (const k of touchedKeys)
        restore[k] = (snapshot && Object.prototype.hasOwnProperty.call(snapshot, k))
            ? snapshot[k] : null;
    try { await uciApplyValues(config, section, restore); } catch(e) {}
}

async function uci_read(config) {
    try {
        if (!validUciId(config)) return mkErr('invalid_args');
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
    if (!validUciId(config) || !validUciId(section) || !values || typeof values !== 'object')
        return mkErr('invalid_args');
    for (const k of Object.keys(values)) {
        if (!validUciId(k)) return mkErr('invalid_args');
        const v = values[k];
        if (v !== null && v !== undefined && typeof v !== 'string' && typeof v !== 'number' &&
            !Array.isArray(v))
            return mkErr('invalid_args');
    }
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const touched = Object.keys(values).filter(k => values[k] !== undefined);
        const snapshot = await uciReadSectionParsed(config, section);
        const applied = await uciApplyValues(config, section, values);
        if (!applied) {
            await uciRestoreValues(config, section, touched, snapshot);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        // Verify exact values by reading back (not just presence).
        const current = await uciReadSectionParsed(config, section);
        let allMatch = !!current;
        if (allMatch) {
            for (const k of touched) {
                const actual = current ? current[k] : undefined;
                if (!uciValueMatches(actual, values[k])) { allMatch = false; break; }
            }
        }
        if (!allMatch) {
            await uciRestoreValues(config, section, touched, snapshot);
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

async function uci_add(config, type) {
    if (!validUciId(config) || !validUciId(type)) return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/sbin/uci', ['add', config, type]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const sectionId = (res.stdout || '').trim();
        if (!validUciId(sectionId)) { hwBusy = false; return mkErr('exec_failed'); }
        const cr = await fs.exec('/sbin/uci', ['commit', config]);
        if (cr.code !== 0) {
            await fs.exec('/sbin/uci', ['-q', 'delete', `${config}.${sectionId}`]);
            await fs.exec('/sbin/uci', ['commit', config]);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const verify = await uciReadSectionParsed(config, sectionId);
        if (!verify) {
            await fs.exec('/sbin/uci', ['-q', 'delete', `${config}.${sectionId}`]);
            await fs.exec('/sbin/uci', ['commit', config]);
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

async function relayd_rollback_network(sid, netSnap) {
    if (netSnap) {
        await uciRestoreValues('network', sid, ['proto', 'network', 'forward_bcast', 'forward_dhcp'], netSnap);
    } else {
        await fs.exec('/sbin/uci', ['-q', 'delete', `network.${sid}`]);
        await fs.exec('/sbin/uci', ['commit', 'network']);
    }
}

async function relayd_setup(uplink_net, local_net) {
    if (!IFACE_NAME_RE.test(String(uplink_net || '')) || !IFACE_NAME_RE.test(String(local_net || '')))
        return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const sid = 'relay_bridge';
        const netSnap = await uciReadSectionParsed('network', sid);
        const dhcpSnap = await uciReadSectionParsed('dhcp', 'lan');
        const typeRes = await fs.exec('/sbin/uci', ['set', `network.${sid}=interface`]);
        if (typeRes.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const okNet = await uciApplyValues('network', sid, {
            proto: 'relay',
            network: [String(uplink_net), String(local_net)],
            forward_bcast: '1',
            forward_dhcp: '1'
        });
        if (!okNet) {
            await relayd_rollback_network(sid, netSnap);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const okDhcp = await uciApplyValues('dhcp', 'lan', { ignore: '1' });
        if (!okDhcp) {
            await relayd_rollback_network(sid, netSnap);
            await uciRestoreValues('dhcp', 'lan', ['ignore'], dhcpSnap);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const rr = await fs.exec('/bin/sh', ['-c', '/etc/init.d/dnsmasq restart >/dev/null 2>&1']);
        if (rr.code !== 0) {
            await relayd_rollback_network(sid, netSnap);
            await uciRestoreValues('dhcp', 'lan', ['ignore'], dhcpSnap);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        hwBusy = false;
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function relayd_remove() {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        for (const p of ['network.relay_bridge', 'network.relayd_up']) {
            const r = await fs.exec('/sbin/uci', ['-q', 'delete', p]);
            if (r.code !== 0 && (r.stderr || '').trim() !== '') { hwBusy = false; return mkErr('exec_failed'); }
        }
        let r = await fs.exec('/sbin/uci', ['commit', 'network']);
        if (r.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        r = await fs.exec('/sbin/uci', ['-q', 'delete', 'dhcp.lan.ignore']);
        if (r.code !== 0 && (r.stderr || '').trim() !== '') { hwBusy = false; return mkErr('exec_failed'); }
        r = await fs.exec('/sbin/uci', ['commit', 'dhcp']);
        if (r.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        await fs.exec('/bin/sh', ['-c', '/etc/init.d/dnsmasq restart >/dev/null 2>&1']);
        hwBusy = false;
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

// Ensure a named interface section exists in /etc/config/network with proto=dhcp.
// Called when adding a STA wifi-iface to guarantee netifd runs a DHCP client.
async function uci_ensure_network_iface(name) {
    if (!IFACE_NAME_RE.test(String(name || ''))) return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const existing = await uciReadSectionParsed('network', name);
        if (existing) {
            if (existing['.type'] && existing['.type'] !== 'interface') {
                hwBusy = false;
                return mkErr('Network section is not an interface');
            }
            hwBusy = false; return ok(null);
        }
        const r1 = await fs.exec('/sbin/uci', ['set', `network.${name}=interface`]);
        const r2 = r1.code === 0 ? await fs.exec('/sbin/uci', ['set', `network.${name}.proto=dhcp`]) : null;
        const r3 = (r2 && r2.code === 0) ? await fs.exec('/sbin/uci', ['commit', 'network']) : null;
        if (!r3 || r3.code !== 0) {
            await fs.exec('/sbin/uci', ['-q', 'delete', `network.${name}`]);
            await fs.exec('/sbin/uci', ['commit', 'network']);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const verify = await uciReadSectionParsed('network', name);
        if (!verify || verify.proto !== 'dhcp') {
            await fs.exec('/sbin/uci', ['-q', 'delete', `network.${name}`]);
            await fs.exec('/sbin/uci', ['commit', 'network']);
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

function isValidIPv4(v) {
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(String(v || ''))) return false;
    return String(v).split('.').every(p => { const n = parseInt(p, 10); return n >= 0 && n <= 255; });
}

function isValidNetmask(v) {
    if (!isValidIPv4(v)) return false;
    const num = String(v).split('.').reduce((a, p) => (a * 256) + parseInt(p, 10), 0) >>> 0;
    const inv = (~num) >>> 0;
    if (inv === 0xffffffff) return false; // 0.0.0.0
    return (inv & (inv + 1)) === 0;
}

// Configure an existing or newly created network interface for a STA uplink.
// opts: { mode: 'dhcp'|'static', ipaddr, netmask, gateway, dns }
async function uci_configure_network_iface(name, opts) {
    if (!IFACE_NAME_RE.test(String(name || ''))) return mkErr('Invalid network name');
    opts = opts || {};
    const mode = opts.mode || 'dhcp';
    if (mode !== 'static' && mode !== 'dhcp') return mkErr('Invalid IP mode');

    let values;
    if (mode === 'static') {
        const ipaddr  = String(opts.ipaddr || '').trim();
        const netmask = String(opts.netmask || '255.255.255.0').trim() || '255.255.255.0';
        const gateway = String(opts.gateway || '').trim();
        if (!isValidIPv4(ipaddr)) return mkErr('IP address must be a valid IPv4 address');
        if (!isValidNetmask(netmask)) return mkErr('Netmask must be a valid subnet mask');
        if (gateway && !isValidIPv4(gateway)) return mkErr('Gateway must be a valid IPv4 address');
        let dns = opts.dns;
        if (typeof dns === 'string') dns = dns.split(/[\s,]+/).filter(Boolean);
        if (dns == null) dns = [];
        if (!Array.isArray(dns)) return mkErr('Invalid DNS server');
        dns = dns.map(x => String(x).trim()).filter(Boolean);
        if (dns.length > 3) return mkErr('At most 3 DNS servers are allowed');
        for (const d of dns) if (!isValidIPv4(d)) return mkErr('Invalid DNS server: ' + d);
        values = {
            proto: 'static',
            ipaddr,
            netmask,
            gateway: gateway || null,
            dns: dns.length ? dns : null
        };
    } else {
        values = { proto: 'dhcp', ipaddr: null, netmask: null, gateway: null, dns: null };
    }

    if (hwBusy) return busy();
    hwBusy = true;
    let created = false;
    try {
        const existing = await uciReadSectionParsed('network', name);
        if (existing && existing['.type'] && existing['.type'] !== 'interface') {
            hwBusy = false;
            return mkErr('Network section is not an interface');
        }
        if (!existing) {
            const c1 = await fs.exec('/sbin/uci', ['set', `network.${name}=interface`]);
            if (c1.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
            created = true;
        }
        const applied = await uciApplyValues('network', name, values);
        if (!applied) {
            if (created) {
                await fs.exec('/sbin/uci', ['-q', 'delete', `network.${name}`]);
                await fs.exec('/sbin/uci', ['commit', 'network']);
            } else {
                await uciRestoreValues('network', name, Object.keys(values), existing);
            }
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const cur = await uciReadSectionParsed('network', name);
        let match = !!cur && cur['.type'] === 'interface';
        if (match) {
            for (const k of Object.keys(values)) {
                if (!uciValueMatches(cur[k], values[k])) { match = false; break; }
            }
        }
        if (!match) {
            if (created) {
                await fs.exec('/sbin/uci', ['-q', 'delete', `network.${name}`]);
                await fs.exec('/sbin/uci', ['commit', 'network']);
            } else {
                await uciRestoreValues('network', name, Object.keys(values), existing);
            }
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

async function fwFindWanZone() {
    try {
        const res = await fs.exec('/sbin/uci', ['-X', 'show', 'firewall']);
        if (res.code !== 0) return null;
        const fw = parseUciOutput(res.stdout).firewall || {};
        for (const [sid, sec] of Object.entries(fw)) {
            if (sec && typeof sec === 'object' && sec['.type'] === 'zone' &&
                sec.name === 'wan')
                return { section: sid, data: sec };
        }
    } catch(e) {}
    return null;
}

async function fw_wan_add_network(name) {
    if (!IFACE_NAME_RE.test(String(name || ''))) return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const zone = await fwFindWanZone();
        if (!zone) { hwBusy = false; return mkErr('fw_wan_zone_not_found'); }
        const cur = zone.data.network;
        const list = Array.isArray(cur) ? cur.slice() : (cur === undefined ? [] : [cur]);
        if (list.includes(String(name))) { hwBusy = false; return ok(null); }
        list.push(String(name));
        const ok = await uciApplyValues('firewall', zone.section, { network: list });
        if (!ok) {
            await uciApplyValues('firewall', zone.section, { network: cur === undefined ? null : cur });
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const rr = await fs.exec('/bin/sh', ['-c', '/etc/init.d/firewall reload >/dev/null 2>&1']);
        if (rr.code !== 0) {
            const prev = cur === undefined ? null : cur;
            await uciApplyValues('firewall', zone.section, { network: prev });
            hwBusy = false;
            return mkErr('exec_failed');
        }
        hwBusy = false;
        return ok(null);
    } catch(e) { hwBusy = false; return mkErr('exec_failed'); }
}

async function fw_wan_remove_network(name) {
    if (!IFACE_NAME_RE.test(String(name || ''))) return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const zone = await fwFindWanZone();
        if (!zone) { hwBusy = false; return ok(null); }
        const cur = zone.data.network;
        const list = Array.isArray(cur) ? cur.slice() : (cur === undefined ? [] : [cur]);
        const idx = list.indexOf(String(name));
        if (idx < 0) { hwBusy = false; return ok(null); }
        list.splice(idx, 1);
        const ok = await uciApplyValues('firewall', zone.section, { network: list.length ? list : null });
        if (!ok) { hwBusy = false; return mkErr('exec_failed'); }
        const rr = await fs.exec('/bin/sh', ['-c', '/etc/init.d/firewall reload >/dev/null 2>&1']);
        if (rr.code !== 0) {
            await uciApplyValues('firewall', zone.section, { network: cur === undefined ? null : cur });
            hwBusy = false;
            return mkErr('exec_failed');
        }
        hwBusy = false;
        return ok(null);
    } catch(e) { hwBusy = false; return mkErr('exec_failed'); }
}

// --- One-click guest network ---

function uciHasListToken(v, token) {
    if (v === undefined || v === null) return false;
    if (Array.isArray(v)) return v.map(String).includes(String(token));
    return String(v).split(/\s+/).includes(String(token));
}

function guestConflictExists(net, dhcp, fw, wireless) {
    const netCfg = net.network || {};
    for (const [sid, sec] of Object.entries(netCfg)) {
        if (!sec || typeof sec !== 'object') continue;
        if (sid === 'guest' || sid === 'br_guest') return true;
        if (sec['.type'] === 'device' && sec.name === 'br-guest') return true;
        if (sec['.type'] === 'interface' && uciHasListToken(sec.device, 'br-guest')) return true;
    }
    const dhcpCfg = dhcp.dhcp || {};
    for (const [sid, sec] of Object.entries(dhcpCfg)) {
        if (!sec || typeof sec !== 'object') continue;
        if (sid === 'guest' || sec.interface === 'guest') return true;
    }
    const fwCfg = fw.firewall || {};
    for (const [sid, sec] of Object.entries(fwCfg)) {
        if (!sec || typeof sec !== 'object') continue;
        if (sid === 'guest_zone' || sid === 'guest_fwd_wan') return true;
        if (sec['.type'] === 'zone' && (sec.name === 'guest' || uciHasListToken(sec.network, 'guest'))) return true;
        if (sec['.type'] === 'forwarding' && (sec.src === 'guest' || sec.dest === 'guest')) return true;
    }
    const wCfg = wireless.wireless || {};
    for (const sec of Object.values(wCfg)) {
        if (!sec || typeof sec !== 'object' || sec['.type'] !== 'wifi-iface') continue;
        if (uciHasListToken(sec.network, 'guest')) return true;
    }
    return false;
}

function pickGuestSubnet(net) {
    const netCfg = net.network || {};
    const used = new Set();
    const mark = v => {
        if (v === undefined || v === null) return;
        const arr = Array.isArray(v) ? v : [v];
        for (const item of arr) {
            const m = String(item).match(/^192\.168\.(\d+)\./);
            if (m) used.add(parseInt(m[1], 10));
        }
    };
    for (const sec of Object.values(netCfg)) {
        if (!sec || typeof sec !== 'object') continue;
        mark(sec.ipaddr);
        mark(sec.gateway);
    }
    for (let n = 20; n <= 99; n++) {
        if (!used.has(n)) return n;
    }
    return null;
}

async function guestReloadBestEffort() {
    await fs.exec('/bin/sh', ['-c',
        '/etc/init.d/network reload >/dev/null 2>&1; ' +
        '/etc/init.d/dnsmasq restart >/dev/null 2>&1; ' +
        '/etc/init.d/firewall reload >/dev/null 2>&1']);
}

async function guest_setup(radio_id, write) {
    if (!validUciId(String(radio_id || '')) || !write || typeof write !== 'object')
        return mkErr('invalid_args');
    if (typeof write.ssid !== 'string' || !write.ssid || write.ssid.indexOf('\0') >= 0)
        return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    const created = [];

    const rollback = async () => {
        const cfgs = [...new Set(created.map(c => c.config))];
        for (const c of created.slice().reverse())
            await fs.exec('/sbin/uci', ['-q', 'delete', `${c.config}.${c.section}`]);
        for (const cfg of cfgs)
            await fs.exec('/sbin/uci', ['commit', cfg]);
    };

    try {
        const [netRes, dhcpRes, fwRes, wRes] = await Promise.all([
            uci_read('network'),
            uci_read('dhcp'),
            uci_read('firewall'),
            uci_read('wireless')
        ]);
        if (!netRes.ok || !dhcpRes.ok || !fwRes.ok || !wRes.ok) {
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const net = netRes.data || {}, dhcp = dhcpRes.data || {};
        const fw = fwRes.data || {}, wireless = wRes.data || {};
        const wCfg = wireless.wireless || {};
        if (!wCfg[radio_id] || wCfg[radio_id]['.type'] !== 'wifi-device') {
            hwBusy = false;
            return mkErr('invalid_args');
        }
        if (guestConflictExists(net, dhcp, fw, wireless)) {
            hwBusy = false;
            return mkErr('guest_exists');
        }
        const fwCfg = fw.firewall || {};
        let hasWanZone = false;
        for (const sec of Object.values(fwCfg)) {
            if (sec && typeof sec === 'object' && sec['.type'] === 'zone' && sec.name === 'wan') {
                hasWanZone = true; break;
            }
        }
        if (!hasWanZone) {
            hwBusy = false;
            return mkErr('guest_no_wan');
        }
        const octet = pickGuestSubnet(net);
        if (octet === null) {
            hwBusy = false;
            return mkErr('guest_no_subnet');
        }
        const ipaddr = `192.168.${octet}.1`;

        const addSection = async (config, section, type, values) => {
            const sr = await fs.exec('/sbin/uci', ['set', `${config}.${section}=${type}`]);
            if (sr.code !== 0) return false;
            created.push({ config, section });
            if (!await uciApplyValues(config, section, values)) return false;
            const cur = await uciReadSectionParsed(config, section);
            if (!cur || cur['.type'] !== type) return false;
            for (const [k, v] of Object.entries(values)) {
                if (v === undefined) continue;
                if (!uciValueMatches(cur[k], v)) return false;
            }
            return true;
        };

        const okSection = await addSection('network', 'br_guest', 'device', {
            name: 'br-guest',
            type: 'bridge'
        });
        if (!okSection) { throw new Error('section_failed'); }

        const okNet = await addSection('network', 'guest', 'interface', {
            device: 'br-guest',
            proto: 'static',
            ipaddr,
            netmask: '255.255.255.0'
        });
        if (!okNet) { throw new Error('section_failed'); }

        const okDhcp = await addSection('dhcp', 'guest', 'dhcp', {
            interface: 'guest',
            start: '100',
            limit: '150',
            leasetime: '12h',
            ignore: '0',
            dhcpv4: 'server',
            dhcpv6: 'disabled',
            ra: 'disabled',
            ndp: 'disabled'
        });
        if (!okDhcp) { throw new Error('section_failed'); }

        const okZone = await addSection('firewall', 'guest_zone', 'zone', {
            name: 'guest',
            network: ['guest'],
            input: 'ACCEPT',
            output: 'ACCEPT',
            forward: 'REJECT'
        });
        if (!okZone) { throw new Error('section_failed'); }

        const okFwd = await addSection('firewall', 'guest_fwd_wan', 'forwarding', {
            src: 'guest',
            dest: 'wan'
        });
        if (!okFwd) { throw new Error('section_failed'); }

        const addR = await fs.exec('/sbin/uci', ['add', 'wireless', 'wifi-iface']);
        const sid = (addR.stdout || '').trim();
        if (addR.code !== 0 || !validUciId(sid)) throw new Error('section_failed');
        created.push({ config: 'wireless', section: sid });
        const wValues = {
            device: radio_id,
            mode: 'ap',
            network: 'guest',
            isolate: '1',
            ssid: write.ssid,
            encryption: String(write.encryption || 'psk2')
        };
        if (write.key !== undefined && write.key !== null && write.key !== '')
            wValues.key = String(write.key);
        for (const k of ['ieee80211w', 'sae_pwe', 'mbo', 'assocresp_elements', 'hidden', 'wmm']) {
            if (write[k] !== undefined && write[k] !== null && write[k] !== '')
                wValues[k] = String(write[k]);
        }
        if (!await uciApplyValues('wireless', sid, wValues)) throw new Error('apply_failed');
        const wCur = await uciReadSectionParsed('wireless', sid);
        let wMatch = !!wCur;
        if (wMatch) {
            for (const [k, v] of Object.entries(wValues)) {
                if (!uciValueMatches(wCur[k], v)) { wMatch = false; break; }
            }
        }
        if (!wMatch) { throw new Error('verify_failed'); }

        const rrNet = await fs.exec('/bin/sh', ['-c', '/etc/init.d/network reload >/dev/null 2>&1']);
        const rrDhcp = rrNet.code === 0 ? await fs.exec('/bin/sh', ['-c', '/etc/init.d/dnsmasq restart >/dev/null 2>&1']) : null;
        const rrFw = (rrDhcp && rrDhcp.code === 0) ? await fs.exec('/bin/sh', ['-c', '/etc/init.d/firewall reload >/dev/null 2>&1']) : null;
        if (!rrFw || rrFw.code !== 0) { throw new Error('reload_failed'); }

        hwBusy = false;
        return ok({
            section: sid,
            network: 'guest',
            device: 'br-guest',
            ipaddr,
            subnet: `192.168.${octet}.0/24`,
            dhcp_start: '100',
            dhcp_limit: '150'
        });
    } catch(e) {
        if (created.length) {
            await rollback();
            await guestReloadBestEffort();
        }
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_reorder(config, section, position) {
    if (!validUciId(config) || !validUciId(section) || !/^\d+$/.test(String(position)))
        return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/sbin/uci', ['reorder', `${config}.${section}=${position}`]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const cr = await fs.exec('/sbin/uci', ['commit', config]);
        hwBusy = false;
        if (cr.code !== 0) return mkErr('exec_failed');
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_delete(config, section) {
    if (!validUciId(config) || !validUciId(section)) return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const res = await fs.exec('/sbin/uci', ['delete', `${config}.${section}`]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const cr = await fs.exec('/sbin/uci', ['commit', config]);
        if (cr.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const verify = await uciReadSectionParsed(config, section);
        hwBusy = false;
        if (verify) return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        return ok(null);
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function uci_list_add(config, section, key, value) {
    if (!validUciId(config) || !validUciId(section) || !validUciId(key) ||
        value === null || value === undefined)
        return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const sid = String(value);
        const before = await uciReadSectionParsed(config, section);
        if (!before) { hwBusy = false; return mkErr('exec_failed'); }
        const oldVal = before[key];
        const oldList = Array.isArray(oldVal) ? oldVal.slice() : (oldVal === undefined ? [] : [oldVal]);
        if (oldList.includes(sid)) { hwBusy = false; return ok(null); }
        const res = await fs.exec('/sbin/uci', ['add_list', `${config}.${section}.${key}=${sid}`]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const cr = await fs.exec('/sbin/uci', ['commit', config]);
        if (cr.code !== 0) {
            await uciRestoreValues(config, section, [key], before);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const after = await uciReadSectionParsed(config, section);
        const afterList = after ? (Array.isArray(after[key]) ? after[key] : (after[key] === undefined ? [] : [after[key]])) : [];
        if (!afterList.includes(sid)) {
            await uciRestoreValues(config, section, [key], before);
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
    if (!validUciId(config) || !validUciId(section) || !validUciId(key) ||
        value === null || value === undefined)
        return mkErr('invalid_args');
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const sid = String(value);
        const before = await uciReadSectionParsed(config, section);
        if (!before) { hwBusy = false; return ok(null); }
        const oldVal = before[key];
        const oldList = Array.isArray(oldVal) ? oldVal.slice() : (oldVal === undefined ? [] : [oldVal]);
        if (!oldList.includes(sid)) { hwBusy = false; return ok(null); }
        const res = await fs.exec('/sbin/uci', ['del_list', `${config}.${section}.${key}=${sid}`]);
        if (res.code !== 0) { hwBusy = false; return mkErr('exec_failed'); }
        const cr = await fs.exec('/sbin/uci', ['commit', config]);
        if (cr.code !== 0) {
            await uciRestoreValues(config, section, [key], before);
            hwBusy = false;
            return mkErr('exec_failed');
        }
        const after = await uciReadSectionParsed(config, section);
        const afterList = after ? (Array.isArray(after[key]) ? after[key] : (after[key] === undefined ? [] : [after[key]])) : [];
        if (afterList.includes(sid)) {
            await uciRestoreValues(config, section, [key], before);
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
            'for p in /sys/class/ieee80211/*; do ' +
            '[ -e "$p" ] && basename "$p"; done'
        ]);
        if (res.code === 0) {
            const phys = res.stdout.trim().split('\n')
                .map(x => x.trim()).filter(Boolean)
                .sort((a, b) => {
                    const ma = /^phy(\d+)$/.exec(a), mb = /^phy(\d+)$/.exec(b);
                    if (ma && mb) return parseInt(ma[1]) - parseInt(mb[1]);
                    if (ma) return -1;
                    if (mb) return 1;
                    return a.localeCompare(b);
                });
            if (phys.length) return phys;
        }
    } catch(e) {}
    return ['phy0'];
}

// Resolve UCI wifi-device section -> Linux phy name.
// Primary match: explicit UCI `phy` option (Qualcomm/qcawifi uses names like wl0),
// then UCI device `path` (PCI/platform device path) against sysfs
// /sys/class/ieee80211/*/device. Fallback: section order among wifi-device
// sections (never parses digits out of custom section names).
async function phy_for_radio(radio_id) {
    const phys = await list_phys();
    try {
        const [uciRes, linkRes] = await Promise.all([
            fs.exec('/sbin/uci', ['-X', 'show', 'wireless']),
            fs.exec('/bin/sh', ['-c',
                'for p in /sys/class/ieee80211/*; do ' +
                '[ -e "$p" ] || continue; ' +
                'echo "$(basename "$p")|$(readlink -f "$p/device" 2>/dev/null)"; done'
            ])
        ]);
        if (uciRes.code === 0 && linkRes.code === 0) {
            const w = parseUciOutput(uciRes.stdout).wireless || {};
            const devs = Object.keys(w).filter(id => w[id] && w[id]['.type'] === 'wifi-device');
            const idx = devs.indexOf(String(radio_id || ''));
            const phyOpt = idx >= 0 ? String(w[radio_id].phy || '').trim() : '';
            if (phyOpt) return phyOpt;
            const path = idx >= 0 ? String(w[radio_id].path || '').replace(/^\/+|\/+$/g, '') : '';
            if (path) {
                for (const line of (linkRes.stdout || '').split('\n')) {
                    const bar = line.indexOf('|');
                    if (bar <= 0) continue;
                    const phy = line.slice(0, bar).trim();
                    const real = line.slice(bar + 1).trim();
                    if (real && (real === path || real.endsWith('/' + path)))
                        return phy;
                }
            }
            if (idx >= 0 && phys[idx]) return phys[idx];
        }
    } catch(e) {}
    const m = String(radio_id || '').match(/(\d+)$/);
    const n = m ? parseInt(m[1]) : 0;
    return phys[n] || phys[0] || 'phy0';
}

async function mt76_debug_phy() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'for p in /sys/kernel/debug/ieee80211/*; do' +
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

async function phy_index_names() {
    try {
        const res = await fs.exec('/bin/sh', ['-c',
            'for p in /sys/class/ieee80211/*; do ' +
            '[ -e "$p" ] || continue; ' +
            'echo "$(basename "$p")|$(cat "$p/index" 2>/dev/null)"; done'
        ]);
        if (res.code !== 0) return {};
        const byIndex = {};
        for (const line of (res.stdout || '').split('\n')) {
            const bar = line.indexOf('|');
            if (bar <= 0) continue;
            const name = line.slice(0, bar).trim();
            const idx = line.slice(bar + 1).trim();
            if (name && /^\d+$/.test(idx)) byIndex['phy' + idx] = name;
        }
        return byIndex;
    } catch(e) {
        return {};
    }
}

async function iw_dev() {
    try {
        const res = await fs.exec('/usr/sbin/iw', ['dev']);
        if (res.code !== 0) return mkErr('exec_failed');
        const parsed = parseIwDev(res.stdout);
        // `iw dev` prints phy#N (wiphy index), which for drivers like ath12k may
        // differ from the sysfs PHY name (e.g. phy#0 -> wl0). Normalize keys to
        // sysfs names so phy_for_radio() results match interface lookups.
        const byIndex = await phy_index_names();
        const interfaces = {};
        for (const key of Object.keys(parsed))
            interfaces[byIndex[key] || key] = parsed[key];
        return ok({ raw: res.stdout, interfaces: interfaces });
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
        const result = {};
        let found = false;
        for (const iface of candidates) {
            let res;
            try { res = await fs.exec('/usr/sbin/iw', ['dev', iface, 'survey', 'dump']); }
            catch(e) { continue; }
            if (res.code !== 0 || !(res.stdout || '').includes('[in use]')) continue;
            found = true;
            let curFreq = null;
            for (const line of (res.stdout || '').split('\n')) {
                const fm = line.match(/frequency:\s*(\d+)\s*MHz.*\[in use\]/);
                if (fm) { curFreq = parseInt(fm[1]); continue; }
                if (curFreq) {
                    const nm = line.match(/noise:\s*([-\d]+)\s*dBm/);
                    if (nm) { result[curFreq] = parseInt(nm[1]); curFreq = null; }
                    else if (line.trim().startsWith('frequency:')) curFreq = null;
                }
            }
        }
        if (!found) return mkErr('exec_failed');
        return ok(result);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function iw_survey_channels() {
    try {
        const ifaces = await all_wifi_ifaces();
        let candidates = ifaces.filter(x => /ap/i.test(x.ifname)).map(x => x.ifname);
        candidates = candidates.concat(ifaces.map(x => x.ifname));
        if (!candidates.length) candidates = ['phy0.0-ap0', 'phy0.1-ap0', 'phy0.2-ap0'];
        candidates = [...new Set(candidates)];
        const all = [];
        for (const iface of candidates) {
            let res;
            try { res = await fs.exec('/usr/sbin/iw', ['dev', iface, 'survey', 'dump']); }
            catch(e) { continue; }
            if (res.code !== 0) continue;
            let cur = null;
            const flush = () => {
                if (!cur) return;
                cur.busy_pct = (cur.active_ms != null && cur.active_ms > 0 && cur.busy_ms != null)
                    ? Math.round((cur.busy_ms / cur.active_ms) * 1000) / 10 : null;
                all.push(cur);
                cur = null;
            };
            for (const line of (res.stdout || '').split('\n')) {
                const fm = line.match(/frequency:\s*(\d+)\s*MHz(.*)$/);
                if (fm) {
                    flush();
                    cur = {
                        ifname: iface,
                        freq: parseInt(fm[1], 10),
                        in_use: /\[in use\]/.test(fm[2] || ''),
                        noise: null,
                        active_ms: null,
                        busy_ms: null,
                        receive_ms: null,
                        bss_receive_ms: null,
                        transmit_ms: null,
                        busy_pct: null
                    };
                    continue;
                }
                if (!cur) continue;
                let m;
                if ((m = line.match(/noise:\s*([-\d]+)\s*dBm/))) cur.noise = parseInt(m[1], 10);
                else if ((m = line.match(/channel active time:\s*(\d+)\s*ms/))) cur.active_ms = parseInt(m[1], 10);
                else if ((m = line.match(/channel busy time:\s*(\d+)\s*ms/))) cur.busy_ms = parseInt(m[1], 10);
                else if ((m = line.match(/channel receive time:\s*(\d+)\s*ms/))) cur.receive_ms = parseInt(m[1], 10);
                else if ((m = line.match(/channel BSS receive time:\s*(\d+)\s*ms/))) cur.bss_receive_ms = parseInt(m[1], 10);
                else if ((m = line.match(/channel transmit time:\s*(\d+)\s*ms/))) cur.transmit_ms = parseInt(m[1], 10);
            }
            flush();
        }
        const active = [];
        const seen = {};
        for (const s of all) {
            if (!s.in_use) continue;
            if (seen[s.freq]) continue;
            seen[s.freq] = true;
            active.push(s);
        }
        return ok(active);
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

function iwScanWidthFromText(text) {
    const t = String(text || '');
    if (/320/.test(t)) return 320;
    if (/160/.test(t)) return 160;
    if (/80/.test(t)) return 80;
    if (/40/.test(t)) return 40;
    if (/20/.test(t)) return 20;
    return null;
}

function iwScanChannelFromFreq(freq) {
    const f = Number(freq);
    if (!isFinite(f) || f <= 0) return null;
    if (f === 2484) return 14;
    if (f < 3000) return Math.round((f - 2407) / 5);
    if (f < 5925) return Math.round((f - 5000) / 5);
    if (f === 5935) return 2;
    return Math.round((f - 5950) / 5);
}

// Parse `iw dev <if> scan freq ...` text output into the subset of fields
// channel diagnostics consumes (BSS identity, signal and HT/VHT/HE widths).
function parseIwScan(raw) {
    const out = [];
    let cur = null;
    let section = '';

    function finish() {
        if (!cur) return;
        if (!cur.ssid && cur._meshid) cur.ssid = cur._meshid;
        if (cur._meshid) cur.mode = 'Mesh Point';
        delete cur._meshid;
        if (cur.mhz != null && cur.channel == null)
            cur.channel = iwScanChannelFromFreq(cur.mhz);
        if (cur.signal != null) cur.signal = Math.round(cur.signal);
        if (cur.ht_operation && cur.ht_operation.channel_width == null) {
            const off = cur.ht_operation.secondary_channel_offset;
            cur.ht_operation.channel_width = (off === 'above' || off === 'below') ? 2040 : 20;
        }
        // Some 6 GHz EHT 320 MHz beacons (e.g. MT7996 mesh peers) ship an EHT
        // Operation element whose optional Info field iw reports as invalid;
        // recover the 320 MHz width from the HE 160 MHz + EHT BW320 caps.
        if (cur.mhz != null && cur.mhz >= 5925 && cur.eht_operation &&
            cur.eht_operation.channel_width == null && cur._eht_max_bw320 &&
            cur.he_operation && Number(cur.he_operation.channel_width) === 160)
            cur.eht_operation.channel_width = 320;
        delete cur._eht_max_bw320;
        for (const k of ['ht_operation', 'vht_operation', 'he_operation', 'eht_operation']) {
            if (cur[k] && cur[k].channel_width == null) delete cur[k];
        }
        out.push(cur);
        cur = null;
        section = '';
    }

    for (const rawLine of String(raw || '').split('\n')) {
        const line = rawLine.replace(/\r$/, '');
        let m;
        if ((m = line.match(/^BSS\s+([0-9a-fA-F:]+)\(on\s+[^)]*\)/))) {
            finish();
            cur = { ssid: null, bssid: m[1], mode: null, signal: null, mhz: null, channel: null };
            continue;
        }
        if (!cur) continue;
        if (/EHT-MCS Map \(BW = 320\)/.test(line))
            cur._eht_max_bw320 = true;
        if ((m = line.match(/^\tfreq:\s*([\d.]+)/))) {
            cur.mhz = Math.round(parseFloat(m[1]));
            section = '';
            continue;
        }
        if ((m = line.match(/^\tsignal:\s*(-?[\d.]+)\s*dBm/))) {
            cur.signal = Math.round(parseFloat(m[1]));
            continue;
        }
        if ((m = line.match(/^\tcapability:\s*(.*)$/))) {
            if (/\bIBSS\b/.test(m[1])) cur.mode = 'Ad-Hoc';
            else if (/\bESS\b/.test(m[1])) cur.mode = 'Master';
            section = '';
            continue;
        }
        if ((m = line.match(/^\tSSID:\s?(.*)$/))) {
            cur.ssid = m[1].trim() || null;
            section = '';
            continue;
        }
        if ((m = line.match(/^\tMESH ID:\s?(.*)$/))) {
            cur._meshid = m[1].trim() || null;
            cur.mode = 'Mesh Point';
            section = '';
            continue;
        }
        if (/^\tHT operation:/i.test(line)) {
            cur.ht_operation = { primary_channel: null, secondary_channel_offset: null, channel_width: null };
            section = 'ht';
            continue;
        }
        if (/^\tVHT operation:/i.test(line)) {
            cur.vht_operation = { channel_width: null, center_freq_1: null, center_freq_2: null };
            section = 'vht';
            continue;
        }
        if (/^\tHE Operation:/i.test(line)) {
            cur.he_operation = {};
            section = 'he';
            continue;
        }
        if (/^\tEHT Operation:/i.test(line)) {
            cur.eht_operation = { channel_width: null, center_freq_1: null, center_freq_2: null };
            section = 'eht';
            continue;
        }
        if (/^\t[A-Za-z0-9]/.test(line)) {
            section = '';
            continue;
        }
        if (section === 'ht') {
            if ((m = line.match(/primary channel:\s*(\d+)/)))
                cur.ht_operation.primary_channel = parseInt(m[1], 10);
            else if ((m = line.match(/secondary channel offset:\s*(.+?)\s*$/)))
                cur.ht_operation.secondary_channel_offset = m[1];
            else if ((m = line.match(/STA channel width:\s*(.+?)\s*$/))) {
                if (/20/.test(m[1])) cur.ht_operation.channel_width = 20;
                else if (/any|40/.test(m[1])) cur.ht_operation.channel_width = 2040;
            }
        } else if (section === 'vht') {
            if ((m = line.match(/channel width:\s*(\d+)/))) {
                const code = parseInt(m[1], 10);
                let w = null;
                if (code === 0) {
                    const off = cur.ht_operation && cur.ht_operation.secondary_channel_offset;
                    w = (off === 'above' || off === 'below') ? 40 : 20;
                } else if (code === 1) w = 80;
                else if (code === 2) w = 160;
                else if (code === 3) w = 80;
                if (w != null) cur.vht_operation.channel_width = w;
            } else if ((m = line.match(/center freq segment 1:\s*(\d+)/)))
                cur.vht_operation.center_freq_1 = parseInt(m[1], 10);
            else if ((m = line.match(/center freq segment 2:\s*(\d+)/)))
                cur.vht_operation.center_freq_2 = parseInt(m[1], 10);
        } else if (section === 'he') {
            if ((m = line.match(/Primary Channel:\s*(\d+)/)))
                cur.he_operation.primary_channel = parseInt(m[1], 10);
            else if ((m = line.match(/Channel Width:\s*(.+?)\s*$/))) {
                const w = iwScanWidthFromText(m[1]);
                if (w != null) cur.he_operation.channel_width = w;
            } else if ((m = line.match(/Center Frequency Segment 0:\s*(\d+)/)))
                cur.he_operation.center_freq_1 = parseInt(m[1], 10);
            else if ((m = line.match(/Center Frequency Segment 1:\s*(\d+)/)))
                cur.he_operation.center_freq_2 = parseInt(m[1], 10);
        } else if (section === 'eht') {
            if ((m = line.match(/Channel Width:\s*(.+?)\s*$/))) {
                const w = iwScanWidthFromText(m[1]);
                if (w != null) cur.eht_operation.channel_width = w;
            } else if ((m = line.match(/Center Frequency Segment 0:\s*(\d+)/)))
                cur.eht_operation.center_freq_1 = parseInt(m[1], 10);
            else if ((m = line.match(/Center Frequency Segment 1:\s*(\d+)/)))
                cur.eht_operation.center_freq_2 = parseInt(m[1], 10);
        }
    }
    finish();
    return out;
}

// Fast targeted scan: mac80211 only scans the requested primary-channel
// frequencies instead of every supported channel on the PHY.
async function iw_scan_freqs(ifname, freqs) {
    try {
        const list = (freqs || []).map(f => parseInt(f, 10)).filter(f => isFinite(f) && f > 0);
        if (!ifname || !list.length) return mkErr('invalid_args');
        const args = ['dev', ifname, 'scan', 'freq'].concat(list.map(String));
        const res = await fs.exec('/usr/sbin/iw', args);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(parseIwScan(res.stdout || ''));
    } catch(e) {
        return mkErr('exec_failed');
    }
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

// Resolve client IP / hostname from dnsmasq leases and the kernel ARP table.
// Returns { <lowercase-mac>: { ip, hostname } }.
async function client_network_info() {
    async function readText(path) {
        try {
            const res = await fs.exec('/bin/cat', [path]);
            return res.code === 0 ? (res.stdout || '') : '';
        } catch(e) {
            return '';
        }
    }
    const [leaseText, arpText] = await Promise.all([
        readText('/tmp/dhcp.leases'),
        readText('/proc/net/arp')
    ]);
    const map = {};
    function cleanHost(h) {
        h = String(h || '').replace(/[\x00-\x1f\x7f]/g, '').trim();
        if (!h || h === '*' || h === '-') return null;
        return h.slice(0, 64);
    }
    function entry(mac) {
        if (!map[mac]) map[mac] = { ip: null, hostname: null };
        return map[mac];
    }
    for (const line of String(leaseText || '').split('\n')) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 4) continue;
        const mac = parts[1].toLowerCase();
        if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) continue;
        const e = entry(mac);
        if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(parts[2])) e.ip = parts[2];
        const host = cleanHost(parts[3]);
        if (host) e.hostname = host;
    }
    for (const line of String(arpText || '').split('\n')) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 4 || parts[0] === 'IP') continue;
        if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(parts[0])) continue;
        const flags = parseInt(parts[2], 16);
        if (!(flags & 0x2)) continue;
        const mac = parts[3].toLowerCase();
        if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) continue;
        const e = entry(mac);
        if (!e.ip) e.ip = parts[0];
    }
    return ok(map);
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
            'for p in /sys/class/ieee80211/*; do' +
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
            'dmesg 2>/dev/null | grep -iE "fw_version|fw_build|WM Firmware Version|QC_IMAGE_VERSION|firmware.*(version|loaded|api)" | head -n 80; ' +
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
        // Redirect outer subshell + stdin so LuCI fs.exec does not wait on the background job,
        // and touch a completion marker so apply polling does not report the stale pre-reload state.
        await fs.exec('/bin/sh', ['-c',
            'rm -f /tmp/wifi-reload.done; ' +
            '( /sbin/wifi reload; : > /tmp/wifi-reload.done ) >/tmp/wifi-reload.log 2>&1 < /dev/null &']);
        hwBusy = false;
        return { ok: true, status: 'PENDING_RELOAD', verified: false, data: null, error: null };
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function system_wifi_reload_done() {
    try {
        const res = await fs.exec('/bin/sh', ['-c', '[ -f /tmp/wifi-reload.done ] && echo 1 || echo 0']);
        return res.code === 0 && (res.stdout || '').trim() === '1';
    } catch(e) {
        return false;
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
            if (iw.code === 0 && /^\s+Interface\s+\S+/m.test(iw.stdout || '')) {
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
        // Fire and forget; attach catch so a lost rpcd connection is not unhandled.
        Promise.resolve(fs.exec('/sbin/reboot', [])).catch(() => {});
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

async function system_dmesg() {
    try {
        const res = await fs.exec('/bin/dmesg', []);
        if (res.code !== 0) return mkErr('exec_failed');
        return ok(res.stdout || '');
    } catch(e) {
        return mkErr('exec_failed');
    }
}

function parsePingLatency(out) {
    const m = String(out || '').match(/round-trip[^=]*=\s*[\d.]+\/([\d.]+)\/[\d.]+/);
    if (m) return Math.round(parseFloat(m[1]) * 10) / 10;
    const t = String(out || '').match(/time[=<]\s*([\d.]+)\s*ms/);
    return t ? Math.round(parseFloat(t[1]) * 10) / 10 : null;
}

async function pingTarget(target) {
    if (!/^[0-9a-fA-F:.]+$/.test(String(target || '')) || String(target).charAt(0) === '-')
        return { target, ok: false, latency_ms: null, error: 'invalid_target' };
    try {
        const res = await fs.exec('/bin/sh', ['-c', 'ping -c 1 -W 2 ' + target + ' 2>&1']);
        const out = (res.stdout || '') + (res.stderr || '');
        if (res.code === 0)
            return { target, ok: true, latency_ms: parsePingLatency(out), error: null };
        return { target, ok: false, latency_ms: null, error: /timeout|100% packet loss|unreachable/i.test(out) ? 'no_reply' : 'ping_failed' };
    } catch(e) {
        return { target, ok: false, latency_ms: null, error: 'exec_failed' };
    }
}

async function system_connectivity_check() {
    try {
        let gateway = null, dev = null;
        try {
            const routeRes = await fs.exec('/bin/sh', ['-c', 'ip -4 route show default 2>/dev/null | head -n 1']);
            if (routeRes.code === 0 && routeRes.stdout) {
                const parts = routeRes.stdout.trim().split(/\s+/);
                const vi = parts.indexOf('via');
                const di = parts.indexOf('dev');
                if (vi >= 0) gateway = parts[vi + 1] || null;
                if (di >= 0) dev = parts[di + 1] || null;
            }
        } catch(e) {}

        const gwPromise = gateway && /^[0-9a-fA-F:.]+$/.test(gateway)
            ? pingTarget(gateway)
            : Promise.resolve({ target: gateway, ok: false, latency_ms: null, error: gateway ? 'invalid_gateway' : 'no_gateway' });

        const dnsStart = Date.now();
        const dnsPromise = (async () => {
            try {
                const res = await fs.exec('/bin/sh', ['-c', 'timeout 4 nslookup -type=a openwrt.org 2>&1']);
                const out = (res.stdout || '') + (res.stderr || '');
                let server = null, inAnswer = false;
                const addresses = [];
                for (const raw of out.split('\n')) {
                    const line = raw.trim();
                    let m;
                    if ((m = line.match(/^Server:\s*(.+)$/i))) server = m[1].trim();
                    else if (/^Name:\s*/i.test(line)) inAnswer = true;
                    else if (inAnswer && (m = line.match(/^Address(?:es)?(?:\s*\d+)?:\s*(.+)$/i))) {
                        const tokens = m[1].split(/[\s,]+/);
                        for (const tok of tokens) {
                            const ip = tok.replace(/^#.*$/, '');
                            if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) ||
                                (/^[0-9a-fA-F:]+$/.test(ip) && ip.indexOf(':') >= 0))
                                addresses.push(ip);
                        }
                    }
                }
                const latency_ms = Date.now() - dnsStart;
                const okDns = res.code === 0 && addresses.length > 0;
                return {
                    server, host: 'openwrt.org', ok: okDns,
                    latency_ms: okDns ? latency_ms : null,
                    addresses: [...new Set(addresses)],
                    error: okDns ? null : ((res.code === 124 || res.code === 143) ? 'timeout' : 'resolve_failed')
                };
            } catch(e) {
                return { server: null, host: 'openwrt.org', ok: false, latency_ms: null, addresses: [], error: 'exec_failed' };
            }
        })();

        const [gwRes, dnsRes, in1, in2] = await Promise.all([
            gwPromise,
            dnsPromise,
            pingTarget('1.1.1.1'),
            pingTarget('8.8.8.8')
        ]);

        const attempts = [in1, in2];
        const first = in1.ok ? in1 : (in2.ok ? in2 : null);
        const internet = {
            target: first ? first.target : null,
            ok: !!first,
            latency_ms: first ? first.latency_ms : null,
            attempts,
            error: first ? null : 'no_reply'
        };

        return ok({
            checked_at: Date.now(),
            gateway: {
                ip: gateway,
                dev,
                ok: gwRes.ok,
                latency_ms: gwRes.latency_ms,
                error: gwRes.error
            },
            dns: dnsRes,
            internet
        });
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
    if (typeof content !== 'string' || !content.trim())
        return mkErr('invalid_config');
    if (content.length > 524288 || content.indexOf('\0') >= 0)
        return mkErr('invalid_config');
    if (!/^\s*config\s+\S+/m.test(content))
        return mkErr('invalid_config');
    if (hwBusy) return busy();
    hwBusy = true;
    let oldContent = null;
    try {
        const oldRes = await fs.exec('/bin/cat', ['/etc/config/wireless']);
        if (oldRes.code === 0) oldContent = oldRes.stdout;
        const wRes = await fs.write('/etc/config/wireless', content);
        if (!wRes) { hwBusy = false; return mkErr('write_failed'); }
        const checkRes = await fs.exec('/bin/cat', ['/etc/config/wireless']);
        if (checkRes.code !== 0 || checkRes.stdout !== content) {
            if (oldContent !== null) {
                try { await fs.write('/etc/config/wireless', oldContent); } catch(e) {}
            }
            hwBusy = false;
            return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
        }
        await fs.exec('/bin/sh', ['-c', '( /sbin/wifi reload ) >/tmp/wifi-reload.log 2>&1 < /dev/null &']);
        hwBusy = false;
        return { ok: true, status: 'PENDING_RELOAD', verified: false, data: null, error: null };
    } catch(e) {
        if (oldContent !== null) {
            try { await fs.write('/etc/config/wireless', oldContent); } catch(_) {}
        }
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

const CONFIG_BACKUP_NAMES = ['wireless', 'network', 'dhcp', 'firewall'];
const CONFIG_BACKUP_MAX_BYTES = 524288;
const SNAPSHOT_DIR = '/etc/wifimgr-snapshots';
const SNAPSHOT_MAX = 10;
const SNAPSHOT_ID_RE = /^snap-[0-9]{8}-[0-9]{6}-[a-f0-9]{4}$/;

function makeSnapshotId() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
        p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    const rnd = Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    return 'snap-' + stamp + '-' + rnd;
}

function validateConfigContent(name, content) {
    if (CONFIG_BACKUP_NAMES.indexOf(name) < 0) return 'invalid_config_name';
    if (typeof content !== 'string' || !content.trim())
        return 'invalid_config';
    if (content.length > CONFIG_BACKUP_MAX_BYTES || content.indexOf('\0') >= 0)
        return 'invalid_config';
    if (!/^\s*config\s+\S+/m.test(content))
        return 'invalid_config';
    return null;
}

async function readConfigContents() {
    const results = await Promise.all(CONFIG_BACKUP_NAMES.map(async function(name) {
        try {
            const res = await fs.exec('/bin/cat', ['/etc/config/' + name]);
            return [name, res.code === 0 && typeof res.stdout === 'string' ? res.stdout : null];
        } catch(e) {
            return [name, null];
        }
    }));
    const configs = {};
    results.forEach(function(r) {
        if (r[1] !== null) configs[r[0]] = r[1];
    });
    return configs;
}

async function listSnapshotFiles() {
    try {
        const res = await fs.exec('/bin/sh', ['-c', 'ls -1 ' + SNAPSHOT_DIR + '/*.json 2>/dev/null']);
        return String(res.stdout || '').split('\n')
            .map(function(s) { return s.trim(); })
            .filter(Boolean)
            .map(function(p) { return p.substring(p.lastIndexOf('/') + 1); })
            .filter(function(n) { return SNAPSHOT_ID_RE.test(n.replace(/\.json$/, '')); })
            .sort();
    } catch(e) {
        return [];
    }
}

async function readSnapshotJson(id) {
    if (!SNAPSHOT_ID_RE.test(String(id || ''))) return null;
    try {
        const res = await fs.exec('/bin/cat', [SNAPSHOT_DIR + '/' + id + '.json']);
        if (res.code !== 0 || !res.stdout) return null;
        const obj = JSON.parse(res.stdout);
        if (!obj || obj.format !== 'wifimgr-config-backup' || !obj.configs ||
            typeof obj.configs !== 'object')
            return null;
        return obj;
    } catch(e) {
        return null;
    }
}

async function pruneSnapshots(keepId) {
    const names = await listSnapshotFiles();
    if (names.length <= SNAPSHOT_MAX) return;
    const drop = names.slice(0, names.length - SNAPSHOT_MAX)
        .filter(function(n) { return n !== keepId + '.json'; });
    if (!drop.length) return;
    const paths = drop.map(function(n) {
        return "'" + (SNAPSHOT_DIR + '/' + n).replace(/'/g, "'\\''") + "'";
    });
    try { await fs.exec('/bin/sh', ['-c', 'rm -f -- ' + paths.join(' ')]); } catch(e) {}
}

async function createSnapshotLocked(reason, configsOpt) {
    const configs = configsOpt || await readConfigContents();
    if (!Object.keys(configs).length) return null;
    try {
        const mk = await fs.exec('/bin/sh', ['-c', 'mkdir -p ' + SNAPSHOT_DIR]);
        if (mk.code !== 0) return null;
        const id = makeSnapshotId();
        const bundle = {
            format: 'wifimgr-config-backup',
            version: 1,
            created: new Date().toISOString(),
            reason: reason || 'manual',
            configs: configs
        };
        const path = SNAPSHOT_DIR + '/' + id + '.json';
        const wr = await fs.write(path, JSON.stringify(bundle, null, 2));
        if (!wr) return null;
        const chk = await fs.exec('/bin/cat', [path]);
        if (chk.code !== 0 || !chk.stdout) return null;
        let parsed = null;
        try { parsed = JSON.parse(chk.stdout); } catch(e) { return null; }
        if (!parsed || !parsed.configs || !Object.keys(parsed.configs).length) return null;
        try { await pruneSnapshots(id); } catch(e) {}
        return { id: id, created: bundle.created, reason: bundle.reason, configs: Object.keys(configs) };
    } catch(e) {
        return null;
    }
}

async function rollbackConfigWrites(names, oldContents) {
    for (const name of names) {
        if (CONFIG_BACKUP_NAMES.indexOf(name) < 0) continue;
        try {
            if (typeof oldContents[name] === 'string')
                await fs.write('/etc/config/' + name, oldContents[name]);
            else
                await fs.exec('/bin/sh', ['-c', 'rm -f /etc/config/' + name]);
        } catch(e) {}
    }
}

async function reloadConfigServices(names) {
    const cmds = [];
    if (names.indexOf('wireless') >= 0)
        cmds.push('( /sbin/wifi reload ) >/tmp/wifi-reload.log 2>&1 < /dev/null &');
    if (names.indexOf('network') >= 0)
        cmds.push('( /etc/init.d/network reload ) >/tmp/network-reload.log 2>&1 < /dev/null &');
    if (names.indexOf('dhcp') >= 0 || names.indexOf('network') >= 0)
        cmds.push('( /etc/init.d/dnsmasq restart ) >/tmp/dnsmasq-reload.log 2>&1 < /dev/null &');
    if (names.indexOf('firewall') >= 0 || names.indexOf('network') >= 0)
        cmds.push('( /etc/init.d/firewall reload ) >/tmp/firewall-reload.log 2>&1 < /dev/null &');
    if (cmds.length)
        await fs.exec('/bin/sh', ['-c', cmds.join('; ')]);
}

async function applyConfigRestore(configs, opts) {
    if (!configs || typeof configs !== 'object') return mkErr('invalid_config');
    const names = [];
    for (const name of Object.keys(configs)) {
        const err = validateConfigContent(name, configs[name]);
        if (err) return mkErr(err);
        names.push(name);
    }
    if (!names.length) return mkErr('invalid_config');
    if (hwBusy) return busy();
    hwBusy = true;
    const oldContents = {};
    const written = [];
    try {
        const current = await readConfigContents();
        const snapshot = await createSnapshotLocked((opts && opts.reason) || 'pre-restore', current);
        if (!snapshot) { hwBusy = false; return mkErr('snapshot_failed'); }
        for (const name of names) {
            const path = '/etc/config/' + name;
            oldContents[name] = Object.prototype.hasOwnProperty.call(current, name)
                ? current[name] : undefined;
            const wr = await fs.write(path, configs[name]);
            if (!wr) {
                await rollbackConfigWrites(written, oldContents);
                hwBusy = false;
                return mkErr('write_failed');
            }
            written.push(name);
            const chk = await fs.exec('/bin/cat', [path]);
            if (chk.code !== 0 || chk.stdout !== configs[name]) {
                await rollbackConfigWrites(written, oldContents);
                hwBusy = false;
                return { ok: false, status: 'ERROR', verified: false, data: null, error: 'hw_mismatch' };
            }
        }
        await reloadConfigServices(names);
        hwBusy = false;
        return {
            ok: true, status: 'PENDING_RELOAD', verified: true,
            data: { restored: names, snapshot: snapshot.id }, error: null
        };
    } catch(e) {
        await rollbackConfigWrites(written, oldContents);
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function config_backup_get() {
    try {
        const configs = await readConfigContents();
        if (!Object.keys(configs).length) return mkErr('read_failed');
        return ok({
            format: 'wifimgr-config-backup',
            version: 1,
            created: new Date().toISOString(),
            configs: configs
        });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function config_backup_restore(bundle) {
    if (!bundle || typeof bundle !== 'object' || !bundle.configs ||
        typeof bundle.configs !== 'object')
        return mkErr('invalid_config');
    const configs = {};
    for (const name of Object.keys(bundle.configs)) {
        if (CONFIG_BACKUP_NAMES.indexOf(name) < 0) return mkErr('invalid_config');
        configs[name] = bundle.configs[name];
    }
    return applyConfigRestore(configs, { reason: 'pre-restore' });
}

async function config_snapshot_create(reason) {
    if (hwBusy) return busy();
    hwBusy = true;
    try {
        const info = await createSnapshotLocked(String(reason || 'manual'));
        hwBusy = false;
        return info ? ok(info) : mkErr('snapshot_failed');
    } catch(e) {
        hwBusy = false;
        return mkErr('exec_failed');
    }
}

async function config_snapshots_list() {
    try {
        const names = await listSnapshotFiles();
        const list = [];
        for (const n of names.slice().reverse()) {
            const id = n.replace(/\.json$/, '');
            const obj = await readSnapshotJson(id);
            if (!obj) continue;
            const cfg = obj.configs || {};
            const sizes = {};
            Object.keys(cfg).forEach(function(k) {
                if (typeof cfg[k] === 'string') sizes[k] = cfg[k].length;
            });
            list.push({
                id: id,
                created: obj.created || null,
                reason: obj.reason || '',
                configs: Object.keys(cfg),
                sizes: sizes
            });
        }
        return ok(list);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function config_snapshot_get(id) {
    if (!SNAPSHOT_ID_RE.test(String(id || ''))) return mkErr('invalid_args');
    const snap = await readSnapshotJson(id);
    if (!snap) return mkErr('not_found');
    const configs = {};
    for (const name of Object.keys(snap.configs || {})) {
        if (CONFIG_BACKUP_NAMES.indexOf(name) < 0) continue;
        if (typeof snap.configs[name] === 'string') configs[name] = snap.configs[name];
    }
    if (!Object.keys(configs).length) return mkErr('invalid_config');
    return ok({
        id: id,
        created: snap.created || null,
        reason: snap.reason || '',
        configs: configs
    });
}

async function config_snapshot_restore(id) {
    if (!SNAPSHOT_ID_RE.test(String(id || ''))) return mkErr('invalid_args');
    const snap = await readSnapshotJson(id);
    if (!snap) return mkErr('not_found');
    const configs = {};
    for (const name of Object.keys(snap.configs || {})) {
        if (CONFIG_BACKUP_NAMES.indexOf(name) < 0) continue;
        configs[name] = snap.configs[name];
    }
    if (!Object.keys(configs).length) return mkErr('invalid_config');
    return applyConfigRestore(configs, { reason: 'pre-rollback' });
}

async function config_snapshot_delete(id) {
    if (!SNAPSHOT_ID_RE.test(String(id || ''))) return mkErr('invalid_args');
    if (hwBusy) return busy();
    const path = SNAPSHOT_DIR + '/' + String(id) + '.json';
    const quoted = "'" + path.replace(/'/g, "'\\''") + "'";
    try {
        const chk = await fs.exec('/bin/sh', ['-c',
            '[ -f ' + quoted + ' ] && echo 1 || echo 0']);
        if (chk.code !== 0) return mkErr('exec_failed');
        if ((chk.stdout || '').trim() !== '1') return mkErr('not_found');
        const res = await fs.exec('/bin/sh', ['-c', 'rm -f -- ' + quoted]);
        if (res.code !== 0) return mkErr('delete_failed');
        const verify = await fs.exec('/bin/sh', ['-c',
            '[ -e ' + quoted + ' ] && echo 1 || echo 0']);
        if (verify.code !== 0 || (verify.stdout || '').trim() !== '0')
            return mkErr('delete_failed');
        return ok({ id: String(id) });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

// --- Native LuCI menu visibility ---
// Marker files are checked by root/usr/share/luci/menu.d/wifimgr-hide.json.
// Absent markers keep the native pages hidden (the default); creating a marker
// shows the corresponding native LuCI page on the next LuCI page load.

const MENU_VISIBILITY_ITEMS = [
    { key: 'wireless',          path: '/etc/wifimgr/menu-show-wireless' },
    { key: 'channel_analysis',  path: '/etc/wifimgr/menu-show-channel-analysis' },
    { key: 'realtime_wireless', path: '/etc/wifimgr/menu-show-realtime-wireless' }
];

async function menu_visibility_get() {
    try {
        const script = MENU_VISIBILITY_ITEMS.map(function(item) {
            return "[ -f '" + item.path + "' ] && printf '" + item.key + "=1\\n' || printf '" + item.key + "=0\\n'";
        }).join('; ');
        const res = await fs.exec('/bin/sh', ['-c', script]);
        if (res.code !== 0) return mkErr('exec_failed');
        const data = {};
        MENU_VISIBILITY_ITEMS.forEach(function(item) { data[item.key] = false; });
        String(res.stdout || '').split('\n').forEach(function(line) {
            const eq = line.indexOf('=');
            if (eq <= 0) return;
            const key = line.substring(0, eq).trim();
            if (Object.prototype.hasOwnProperty.call(data, key))
                data[key] = line.substring(eq + 1).trim() === '1';
        });
        return ok(data);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function menu_visibility_set(key, visible) {
    const item = MENU_VISIBILITY_ITEMS.find(function(x) {
        return x.key === String(key || '');
    });
    if (!item) return mkErr('invalid_key');
    const want = !!visible;
    try {
        const quoted = "'" + item.path.replace(/'/g, "'\\''") + "'";
        const action = want
            ? 'mkdir -p /etc/wifimgr && : > ' + quoted
            : 'rm -f ' + quoted;
        const res = await fs.exec('/bin/sh', ['-c', action]);
        if (res.code !== 0) return mkErr('write_failed');
        const chk = await fs.exec('/bin/sh', ['-c',
            '[ -f ' + quoted + ' ] && echo 1 || echo 0']);
        if (chk.code !== 0 || (chk.stdout || '').trim() !== (want ? '1' : '0'))
            return mkErr('write_failed');
        // Drop LuCI's menu/module caches so the next page load rebuilds the sidebar.
        await fs.exec('/bin/sh', ['-c',
            'rm -f /tmp/luci-indexcache* 2>/dev/null; rm -rf /tmp/luci-modulecache/* 2>/dev/null; true']);
        return ok({ key: item.key, visible: want });
    } catch(e) {
        return mkErr('exec_failed');
    }
}

const UPDATE_SCRIPT = '/usr/libexec/wifimgr-update';
const UPDATE_STATUS_SCRIPT = '/usr/libexec/wifimgr-update-status';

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
    if (code === 0 && okFlag && info.STATE === 'started') {
        return { ok: true, started: true };
    }
    if (code === 0 && okFlag) {
        return {
            ok: true, status: 'OK', verified: true, error: null,
            data: {
                pm: info.PM || null,
                latest: info.LATEST || null,
                version: info.VERSION || null,
                i18nInstalled: info.I18N === '1'
            }
        };
    }
    if (code === 0 && info.STATE === 'running') {
        return { ok: false, pending: true, error: 'pending', detail: '', latest: null };
    }
    return {
        ok: false, status: 'ERROR', verified: true,
        data: null,
        error: info.ERROR || 'exec_failed',
        detail: info.DETAIL || '',
        latest: info.LATEST || null
    };
}

async function system_update_run_script(script, action, extraArgs) {
    try {
        const args = [script];
        if (action) args.push(action);
        const res = await fs.exec('/bin/sh', args.concat(extraArgs || []));
        return parseUpdateResponse(res.stdout, res.code);
    } catch(e) {
        return mkErr('exec_failed');
    }
}

async function system_update_run(action, extraArgs) {
    return system_update_run_script(UPDATE_SCRIPT, action, extraArgs);
}

async function system_update_wait_result() {
    // Poll the standalone status helper so installation can take longer than
    // the LuCI RPC timeout and keeps working while the package is replaced.
    for (let attempts = 0; attempts < 900; attempts++) {
        await sleep(attempts === 0 ? 500 : 1000);
        let res;
        try {
            res = await system_update_run_script(UPDATE_STATUS_SCRIPT, '');
        } catch(e) {
            continue;
        }
        if (res && res.pending)
            continue;
        // exec_failed here is a transient RPC failure while polling, not a
        // final worker result; keep polling until the worker reports back.
        if (res && !res.ok && res.error === 'exec_failed')
            continue;
        return res || {
            ok: false, status: 'ERROR', verified: false, data: null,
            error: 'exec_failed', detail: '', latest: null
        };
    }
    return {
        ok: false, status: 'ERROR', verified: false, data: null,
        error: 'timeout', detail: '', latest: null
    };
}

async function system_update_run_background(action, extraArgs) {
    const res = await system_update_run(action, extraArgs);
    if (res && res.started)
        return system_update_wait_result();
    return res;
}

async function system_update_check() {
    return system_update_run('check', []);
}

async function system_update_version() {
    return system_update_run('version', []);
}

async function system_update_install(currentVersion) {
    const v = String(currentVersion || '');
    if (!/^[0-9]+\.[0-9]+\.[0-9]+(-r[0-9]+)?$/.test(v)) return mkErr('invalid_version');
    return system_update_run_background('install-bg', [v]);
}

async function system_update_reinstall(currentVersion, allowDowngrade) {
    const v = String(currentVersion || '');
    if (!/^[0-9]+\.[0-9]+\.[0-9]+(-r[0-9]+)?$/.test(v)) return mkErr('invalid_version');
    return system_update_run_background('reinstall-bg', [v, allowDowngrade ? '1' : '0']);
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
        const setRes = await fs.exec('/sbin/uci', ['set', `mlo-steerd.global.mode=${mode}`]);
        if (setRes.code !== 0) return mkErr('uci_failed');
        const commitRes = await fs.exec('/sbin/uci', ['commit', 'mlo-steerd']);
        if (commitRes.code !== 0) return mkErr('uci_failed');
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
    uci_configure_network_iface,
    relayd_setup,
    relayd_remove,
    fw_wan_add_network,
    fw_wan_remove_network,
    guest_setup,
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
    iw_scan_freqs,
    iw_phy_info,
    iw_channels,
    iw_reg,
    // GROUP 5: wpa_cli
    wpa_status,
    wpa_bss,
    wpa_scan_results,
    // GROUP 6: sysfs
    iface_stats,
    client_network_info,
    sysfs_read,
    iw_survey_noise,
    iw_survey_channels,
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
    system_wifi_reload_done,
    system_reboot,
    system_logs,
    system_clear_logs,
    system_dmesg,
    system_connectivity_check,
    system_exec,
    wireless_backup,
    wireless_restore,
    config_backup_get,
    config_backup_restore,
    config_snapshot_create,
    config_snapshots_list,
    config_snapshot_get,
    config_snapshot_restore,
    config_snapshot_delete,
    menu_visibility_get,
    menu_visibility_set,
    system_update_check,
    system_update_version,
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
