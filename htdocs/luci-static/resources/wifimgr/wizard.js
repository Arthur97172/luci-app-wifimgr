// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Arthur97172 <Arthur97172@users.noreply.github.com>

'use strict';
'require baseclass';
'require wifimgr/wireless as wireless';

// Business logic and wizard orchestration. Calls the wireless configuration module only.
// Wizards make all UCI changes then fire system_apply.
// The view handles progress UI by polling wireless.system_apply_poll() independently.

// --- DATA LOADERS ---

// Load all tab data in parallel. Returns a flat data object for the view.
async function load_all() {
    const [radiosRes, ifacesRes, mldsRes, clientsRes, meshesRes, uplinksRes, sysinfoRes, relaydRes] =
        await Promise.all([
            wireless.radio_get_all(),
            wireless.iface_get_all(),
            wireless.mld_get_all(),
            wireless.clients_get_all(),
            wireless.mesh_get_all(),
            wireless.uplink_get_all(),
            wireless.system_get_info(),
            wireless.relayd_get()
        ]);
    return {
        radios:    radiosRes.ok    ? radiosRes.data    : [],
        ifaces:    ifacesRes.ok    ? ifacesRes.data    : [],
        mlds:      mldsRes.ok      ? mldsRes.data      : [],
        clients:   clientsRes.ok   ? clientsRes.data   : [],
        meshes:    meshesRes.ok    ? meshesRes.data    : [],
        uplinks:   uplinksRes.ok   ? uplinksRes.data   : [],
        sysinfo:   sysinfoRes.ok   ? sysinfoRes.data   : null,
        relayd:    relaydRes.ok    ? relaydRes.data    : { active: false, uplink_net: null },
        _errors: [
            !radiosRes.ok  ? 'radio_get_all: '  + radiosRes.error : null,
            !ifacesRes.ok  ? 'iface_get_all: '  + ifacesRes.error : null,
            !mldsRes.ok    ? 'mld_get_all: '    + mldsRes.error   : null,
            !clientsRes.ok ? 'clients_get_all: '+ clientsRes.error: null,
            !meshesRes.ok  ? 'mesh_get_all: '   + meshesRes.error : null,
        ].filter(Boolean)
    };
}

// Load diagnostics data (heavier, not polled at main interval).
async function load_diag(opts) {
    opts = opts || {};
    const includeChannels = opts.channels === true;
    const includeConnectivity = opts.connectivity === true;
    const [sysinfoRes, logsRes, dmesgRes, connRes, chanRes, menuVisRes] = await Promise.all([
        wireless.system_get_info(),
        wireless.system_get_logs(),
        wireless.system_get_dmesg(),
        includeConnectivity ? wireless.connectivity_check() : Promise.resolve(null),
        includeChannels ? wireless.channel_diagnostics_get() : Promise.resolve(null),
        wireless.menu_visibility_get()
    ]);
    return {
        sysinfo:        sysinfoRes.ok ? sysinfoRes.data : null,
        logs:           logsRes,
        dmesg:          dmesgRes,
        connectivity:   connRes && connRes.ok ? connRes.data : null,
        channels:       chanRes && chanRes.ok ? chanRes.data : null,
        menu_visibility: menuVisRes && menuVisRes.ok ? menuVisRes.data : null
    };
}

async function clear_logs() {
    return wireless.system_clear_logs();
}

// Load channel list (for Radios tab ACS/channel selector).
async function load_channels() {
    const ids = await wireless.radio_ids();
    const res = await wireless.radio_get_channels(ids[0] || 'radio0');
    return res.ok ? res.data : [];
}

// Scan available APs on a radio (for Uplink/STA wizard).
async function scan(radio_id) {
    const res = await wireless.uplink_scan(radio_id);
    return res.ok ? res.data : [];
}

// --- APPLY FLOW ---

// Start wifi restart (fire-and-forget for the view).
// The view polls system_apply_poll() independently for progress.
// Returns immediately so the view can start showing the progress bar.
function start_apply(type) {
    // Return the promise so callers can attach a catch handler; applyFlow polls independently.
    return wireless.system_apply(type).catch(function(e) {
        return { ok: false, timeout: false, errors: [String(e && e.message || e)] };
    });
}

// Poll current restart phase (called by view every 3s during progress).
async function poll_apply() {
    return wireless.system_apply_poll();
}

// --- WIZARDS ---

// Wizard: Add single-radio AP.
// Returns { ok, sid, restartRequired, errors, warnings }.
async function wizard_ap(radio_id, params) {
    const is6g = await wireless.radio_is_6g(radio_id);
    const enc   = params.encryption || (is6g ? 'sae' : 'psk2');
    const write = Object.assign({ encryption: enc }, params);
    delete write.radio_id;

    // If this radio is part of an MLO AP, wifi reload would crash (EDCCA).
    // Write UCI and reboot instead.
    const mldsRes = await wireless.mld_get_all();
    const mlds = (mldsRes && mldsRes.ok !== false) ? (Array.isArray(mldsRes) ? mldsRes : (mldsRes.data || [])) : [];
    const isMloRadio = mlds.some(function(m) {
        return m.mode === 'ap' && Array.isArray(m.radios) && m.radios.indexOf(radio_id) !== -1;
    });

    const res = await wireless.iface_add(radio_id, 'ap', write);
    if (!res.ok) return { ok: false, sid: null, restartRequired: 'none', errors: res.errors || [], warnings: res.warnings || [] };

    return { ok: true, sid: res.sid, restartRequired: isMloRadio ? 'reboot' : 'wifi', errors: [], warnings: res.warnings || [] };
}

// Wizard: MLO setup (multi-radio AP).
// radio_ids: array of radio IDs (min 2).
// Returns { ok, sid, restartRequired, errors }.
async function wizard_mlo(radio_ids, params) {
    const enc   = params.encryption || 'sae-mixed';
    const write = Object.assign({ encryption: enc }, params);

    const res = await wireless.mld_add(radio_ids, write);
    if (!res.ok) return { ok: false, sid: null, restartRequired: 'none', errors: res.errors || [] };

    return { ok: true, sid: res.sid, restartRequired: 'reboot', errors: [], warnings: res.warnings || [] };
}

// Wizard: Connect as STA (uplink) on a single radio or MLO.
// params: { ssid, key, encryption, network?, mlo?, mld_assoc_phy?, mld_allowed_phy_bitmap? }.
// For MLO STA: mlo='1' + mld_assoc_phy required (0=2G, 1=5G, 2=6G). mld_allowed_phy_bitmap defaults to 7.
// Returns { ok, sid, restartRequired, errors }.
async function wizard_sta(radio_id, params) {
    const isMlo = params.mlo === '1' || params.mlo === true;
    const enc  = params.encryption || (isMlo ? 'sae' : 'psk2');

    const ipMode = params.ip_mode || 'dhcp';
    const netName = params.network || 'wwan';

    async function applyStaticIp(sid, warnings) {
        if (ipMode !== 'static') return { ok: true, warnings };
        const ipRes = await wireless.uci_configure_network_iface(netName, {
            mode: 'static',
            ipaddr: params.ipaddr,
            netmask: params.netmask,
            gateway: params.gateway,
            dns: params.dns
        });
        if (!ipRes.ok) {
            await wireless.iface_remove(sid);
            return { ok: false, errors: ['Failed to configure static IP: ' + (ipRes.error || 'unknown')], warnings };
        }
        return { ok: true, warnings };
    }

    if (isMlo) {
        // MLO STA: multi-radio, mld_assoc_band mandatory
        const mloParams = Object.assign({}, params, { encryption: enc, mlo: true, network: netName });
        delete mloParams.ip_mode; delete mloParams.ipaddr; delete mloParams.netmask;
        delete mloParams.gateway; delete mloParams.dns;
        const res = await wireless.uplink_connect(radio_id, mloParams);
        if (!res.ok) return { ok: false, sid: null, restartRequired: 'none', errors: res.errors || [], warnings: res.warnings || [] };
        const ipRes = await applyStaticIp(res.sid, res.warnings || []);
        if (!ipRes.ok) return { ok: false, sid: null, restartRequired: 'none', errors: ipRes.errors, warnings: ipRes.warnings };
        return { ok: true, sid: res.sid, restartRequired: 'reboot', errors: [], warnings: ipRes.warnings };
    }

    // Legacy STA: single-radio
    const write = Object.assign({}, params, { encryption: enc, network: netName });
    delete write.ip_mode; delete write.ipaddr; delete write.netmask;
    delete write.gateway; delete write.dns;
    const res = await wireless.iface_add(radio_id, 'sta', write);
    if (!res.ok) return { ok: false, sid: null, restartRequired: 'none', errors: res.errors || [], warnings: res.warnings || [] };
    const ipRes = await applyStaticIp(res.sid, res.warnings || []);
    if (!ipRes.ok) return { ok: false, sid: null, restartRequired: 'none', errors: ipRes.errors, warnings: ipRes.warnings };
    return { ok: true, sid: res.sid, restartRequired: 'wifi', errors: [], warnings: ipRes.warnings };
}

// Wizard: create a single wireless interface in any supported radio mode.
// Supports ap, sta, mesh, adhoc and monitor; ap/sta reuse the specialized wizards.
async function wizard_iface(radio_id, mode, params) {
    const p = Object.assign({}, params || {});
    delete p.radio_id;
    mode = mode || 'ap';

    if (mode === 'ap') return wizard_ap(radio_id, p);
    if (mode === 'sta') return wizard_sta(radio_id, p);

    const write = {};
    if (mode === 'mesh') {
        const meshId = p.mesh_id || p.ssid || '';
        if (!meshId) return { ok: false, sid: null, restartRequired: 'none', errors: ['Mesh ID is required'] };
        write.mesh_id = meshId;
        write.mesh_fwding = p.mesh_fwding != null ? p.mesh_fwding : '1';
        if (p.network)    write.network = p.network;
        if (p.encryption) write.encryption = p.encryption;
        if (p.key)        write.key = p.key;
        if (p.bssid)      write.bssid = p.bssid;
    } else if (mode === 'adhoc') {
        if (!p.ssid) return { ok: false, sid: null, restartRequired: 'none', errors: ['SSID is required'] };
        write.ssid = p.ssid;
        if (p.network)    write.network = p.network;
        if (p.encryption) write.encryption = p.encryption;
        if (p.key)        write.key = p.key;
        if (p.bssid)      write.bssid = p.bssid;
    } else if (mode === 'monitor') {
        // Monitor interfaces do not use SSID, encryption or network binding.
    } else {
        return { ok: false, sid: null, restartRequired: 'none', errors: ['Unsupported mode: ' + mode] };
    }

    const res = await wireless.iface_add(radio_id, mode, write);
    if (!res.ok) return { ok: false, sid: null, restartRequired: 'none', errors: res.errors || [], warnings: res.warnings || [] };

    // Reloading WiFi with an existing MLD on this radio is unsafe on some drivers.
    const mldsRes = await wireless.mld_get_all();
    const mlds = (mldsRes && mldsRes.ok !== false) ? (Array.isArray(mldsRes) ? mldsRes : (mldsRes.data || [])) : [];
    const isMloRadio = mlds.some(function(m) {
        return Array.isArray(m.radios) && m.radios.indexOf(radio_id) !== -1;
    });

    return { ok: true, sid: res.sid, restartRequired: isMloRadio ? 'reboot' : 'wifi', errors: [], warnings: res.warnings || [] };
}

// Wizard: relayd bridge (STA uplink on wwan, relay_bridge bridges wwan↔lan).
async function wizard_relayd(radio_id, params) {
    const enc   = params.encryption || 'none';
    const uplinkNet = params.network || 'relayd_up';
    const localNet  = params.local_network || 'lan';
    const write = Object.assign({}, params, { encryption: enc, network: uplinkNet });
    delete write.wds;
    delete write.local_network;

    const staRes = await wireless.iface_add(radio_id, 'sta', write);
    if (!staRes.ok) return { ok: false, sid: null, restartRequired: 'none', errors: staRes.errors || [], warnings: staRes.warnings || [] };

    const relRes = await wireless.relayd_setup(uplinkNet, localNet);
    if (!relRes.ok) {
        await wireless.iface_remove(staRes.sid);
        return { ok: false, sid: null, restartRequired: 'none', errors: ['relayd_setup failed: ' + (relRes.error || 'unknown')] };
    }

    return { ok: true, sid: staRes.sid, restartRequired: 'wifi', errors: [], warnings: staRes.warnings || [] };
}

// Wizard: Repeater (STA uplink + local AP on separate radio).
// Returns { ok, sta_sid, ap_sid, restartRequired, errors }.
async function wizard_repeater(uplink_radio_id, ap_radio_id, uplink_params, ap_params) {
    // STA on uplink radio
    const staEnc   = uplink_params.encryption || 'psk2';
    const staWrite = Object.assign({ encryption: staEnc, network: 'wwan', repeater: '1' }, uplink_params);

    const staRes = await wireless.iface_add(uplink_radio_id, 'sta', staWrite);
    if (!staRes.ok) return { ok: false, sta_sid: null, ap_sid: null,
        restartRequired: 'none', errors: staRes.errors || [] };

    // AP on local radio
    const apIs6g = await wireless.radio_is_6g(ap_radio_id);
    const apEnc   = ap_params.encryption || (apIs6g ? 'sae' : 'psk2');
    const apWrite = Object.assign({ encryption: apEnc, network: 'lan', repeater: '1' }, ap_params);

    const apRes = await wireless.iface_add(ap_radio_id, 'ap', apWrite);
    if (!apRes.ok) {
        await wireless.iface_remove(staRes.sid);
        return { ok: false, sta_sid: null, ap_sid: null,
            restartRequired: 'none', errors: apRes.errors || [] };
    }

    // Add wwan to firewall wan zone so masquerade applies (L3 NAT for repeater clients)
    const fwRes = await wireless.fw_wan_add_network('wwan');
    if (!fwRes || !fwRes.ok) {
        await wireless.iface_remove(apRes.sid);
        await wireless.iface_remove(staRes.sid);
        return { ok: false, sta_sid: null, ap_sid: null, restartRequired: 'none',
            errors: ['Failed to add wwan to firewall WAN zone: ' + ((fwRes && fwRes.error) || 'unknown')] };
    }

    return { ok: true, sta_sid: staRes.sid, ap_sid: apRes.sid,
        restartRequired: 'wifi', errors: [], warnings: (staRes.warnings || []).concat(apRes.warnings || []) };
}

// Wizard: One-click guest network.
// Creates isolated AP, bridge/interface, DHCP server, firewall zone and WAN forwarding.
// Returns { ok, sid, ipaddr, subnet, restartRequired, errors, warnings }.
async function wizard_guest(radio_id, params) {
    const p = Object.assign({}, params || {});
    delete p.radio_id;

    const mldsRes = await wireless.mld_get_all();
    const mlds = (mldsRes && mldsRes.ok !== false) ? (Array.isArray(mldsRes) ? mldsRes : (mldsRes.data || [])) : [];
    const isMloRadio = mlds.some(function(m) {
        return m.mode === 'ap' && Array.isArray(m.radios) && m.radios.indexOf(radio_id) !== -1;
    });

    const res = await wireless.guest_create(radio_id, p);
    if (!res.ok)
        return { ok: false, sid: null, restartRequired: 'none', errors: res.errors || [], warnings: res.warnings || [] };

    return {
        ok: true,
        sid: res.sid,
        ipaddr: res.ipaddr,
        subnet: res.subnet,
        restartRequired: isMloRadio ? 'reboot' : 'wifi',
        errors: [],
        warnings: res.warnings || []
    };
}

// Wizard: Country / Regulatory change.
// Sets country on all 3 radios then reloads wifi. Does NOT touch sku_idx —
// that is managed exclusively by system_set_txpower_mode.
// Returns { ok, restartRequired, errors }.
async function wizard_country(country) {
    const errors = [], warnings = [];
    if (!/^[A-Z0-9]{2}$/.test(String(country || '')))
        return { ok: false, restartRequired: 'none', errors: ['Invalid country code'], warnings };

    const ids = await wireless.radio_ids();
    const prevRes = await wireless.uci_read('wireless');
    const wData = prevRes.ok ? (prevRes.data.wireless || {}) : {};
    const changed = [];
    for (const rid of ids) {
        const oldCountry = wData[rid] && wData[rid].country ? wData[rid].country : null;
        const res = await wireless.radio_set(rid, { country });
        if (!res.ok) {
            errors.push(...(res.errors || ['radio_set failed: ' + rid]));
            for (const c of changed.reverse()) {
                if (c.old) await wireless.radio_set(c.rid, { country: c.old });
            }
            break;
        }
        warnings.push(...(res.warnings || []));
        changed.push({ rid, old: oldCountry });
    }
    if (errors.length) return { ok: false, restartRequired: 'none', errors, warnings };

    return { ok: true, restartRequired: 'wifi', errors: [], warnings };
}

// --- STEERD ---

async function load_steerd() {
    const [statusRes, modeRes] = await Promise.all([
        wireless.steerd_get_status(),
        wireless.steerd_get_mode()
    ]);
    const sd = statusRes.ok
        ? statusRes.data
        : { running: false, pid: null, log: [], script_present: false, config_present: false };
    const mode = modeRes.ok ? modeRes.data : 'auto';
    return Object.assign({}, sd, { mode });
}

async function steerd_start() {
    return wireless.steerd_start();
}

async function steerd_stop() {
    return wireless.steerd_stop();
}

async function steerd_set_mode(mode) {
    return wireless.steerd_set_mode(mode);
}

// --- MODULE EXPORT ---

const Wizard = {
    load_all, load_diag, load_channels, scan,
    clear_logs,
    start_apply, poll_apply,
    wizard_ap, wizard_mlo, wizard_guest, wizard_sta, wizard_iface, wizard_relayd, wizard_repeater, wizard_country,
    load_steerd, steerd_start, steerd_stop, steerd_set_mode
};

return baseclass.extend(Wizard);
