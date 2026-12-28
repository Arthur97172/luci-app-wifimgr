// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Arthur97172 <Arthur97172@users.noreply.github.com>

'use strict';
'require baseclass';
'require wifimgr/system as system';

// Wireless configuration layer: calls the system access module only — never UCI/iw/hostapd directly.
// Owns all validation rules, raw-output parsing, and data structure definitions.

// system is injected by LuCI's module loader via 'require wifimgr/system'

// --- HELPERS ---

function l2ok(data)  { return { ok: true,  data, error: null }; }
function l2err(msg)  { return { ok: false, data: null, error: msg }; }

function uciBool(v)  { return v === '1' || v === true; }
function uciInt(v)   { return (v !== undefined && v !== null && v !== '') ? parseInt(v) : null; }

// Always return an array — handles UCI string, array, or space-separated tokens
function toArray(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v;
    return String(v).trim().split(/\s+/).filter(Boolean);
}

// eht_oper_chwidth → MHz  (spec section 4.3)
const EW_TO_MHZ = { 0: 20, 1: 40, 2: 80, 3: 160, 9: 320 };
function ewToMhz(ew) { return EW_TO_MHZ[parseInt(ew)] ?? null; }

// MHz → IEEE channel number
function freqToChannel(freq) {
    if (!freq) return null;
    if (freq >= 2412 && freq <= 2472) return (freq - 2407) / 5;
    if (freq === 2484) return 14;
    if (freq >= 5160 && freq < 5950) return (freq - 5000) / 5;
    if (freq >= 5950 && freq <= 7125) return (freq - 5950) / 5;
    return null;
}

// Count set bits (for antenna mask from iw phy info)
function popcount(n) {
    let c = 0, v = (typeof n === 'string' && n.startsWith('0x'))
        ? parseInt(n, 16) : (parseInt(n) || 0);
    while (v) { c += v & 1; v >>>= 1; }
    return c;
}

// Infer band key from a wifi-device UCI section, with index fallback.
function inferRadioBand(sec, id) {
    const band = String((sec && sec.band) || '').toLowerCase();
    if (band === '2g') return '2g';
    if (band === '5g') return '5g';
    if (band === '6g') return '6g';
    const hw = String((sec && sec.hwmode) || '').toLowerCase();
    if (hw.indexOf('11b') === 0 || hw.indexOf('11g') === 0) return '2g';
    if (hw.indexOf('11a') === 0 || hw.indexOf('11ac') === 0 || hw.indexOf('11ax') === 0) return '5g';
    if (hw.indexOf('11be') === 0) {
        // 802.11be exists on 2.4/5/6 GHz — use radio index only as a fallback hint.
        const idx = parseInt(String(id || '').replace(/\D+/g, '')) || 0;
        return idx >= 2 ? '6g' : idx === 1 ? '5g' : '2g';
    }
    const idx = parseInt(String(id || '').replace(/\D+/g, '')) || 0;
    return idx >= 2 ? '6g' : idx === 1 ? '5g' : '2g';
}

// Read all radio section IDs from /etc/config/wireless (ordered as UCI stores them).
async function radio_ids() {
    const res = await system.uci_read('wireless');
    const w = res.ok ? (res.data.wireless || {}) : {};
    const ids = Object.keys(w).filter(id => w[id] && w[id]['.type'] === 'wifi-device');
    if (ids.length) return ids;
    return ['radio0', 'radio1', 'radio2'];
}

async function radio_is_6g(radio_id) {
    const res = await system.uci_read('wireless');
    const w = res.ok ? (res.data.wireless || {}) : {};
    return inferRadioBand(w[radio_id], radio_id) === '6g';
}

// Parse per-band antenna counts from iw phy info raw text.
// Returns { '2g': count, '5g': count, '6g': count }.
function bandKeyFromFreq(freq) {
    if (!freq) return null;
    if (freq < 3000) return '2g';
    if (freq < 5900) return '5g';
    return '6g';
}

function parseAntennaCountPerBand(raw) {
    const counts = { '2g': null, '5g': null, '6g': null };
    const lines = String(raw || '').split('\n');

    // Newer kernels split output into "Band N:" blocks (nl80211 band index:
    // 1=2.4G, 2=5G, 4=6G) and report spatial streams / Max NSS instead of
    // antenna_mask. Detect the band key from the block's frequencies first.
    const blocks = [];
    let cur = null;
    for (const line of lines) {
        const bm = line.match(/^\s*Band\s+(\d+):/);
        if (bm) {
            if (cur) blocks.push(cur);
            cur = { idx: parseInt(bm[1]), lines: [] };
        } else if (cur) {
            cur.lines.push(line);
        }
    }
    if (cur) blocks.push(cur);

    function parseBlock(blines) {
        let key = null, mask = null, streams = null, nss = null;
        for (const line of blines) {
            let m;
            if (!key && (m = line.match(/Frequency Range:\s+(\d+)\s+MHz/)))
                key = bandKeyFromFreq(parseInt(m[1]));
            if (!key && (m = line.match(/^\s*\*?\s*(\d{4,5})(?:\.\d+)?\s+MHz\s+\[/)))
                key = bandKeyFromFreq(parseInt(m[1]));
            if ((m = line.match(/antenna_mask:\s+(0x[\da-f]+)/i))) mask = popcount(m[1]);
            if ((m = line.match(/(?:Rx|Tx)\s+Max\s+NSS[^:]*:\s*(\d+)/i))) {
                const n = parseInt(m[1]);
                if (n > 0 && n <= 16) nss = Math.max(nss || 0, n);
            } else if ((m = line.match(/^\s*(\d+)\s+streams:\s*(.*)$/i))) {
                const n = parseInt(m[1]);
                if (!/not supported/i.test(m[2]) && n > 0 && n <= 16)
                    streams = Math.max(streams || 0, n);
            }
        }
        return { key, count: nss || streams || mask };
    }

    if (blocks.length) {
        for (const b of blocks) {
            const r = parseBlock(b.lines);
            let key = r.key;
            if (!key) key = b.idx === 1 ? '2g' : b.idx === 2 ? '5g' : (b.idx >= 3 ? '6g' : null);
            if (key && r.count != null) counts[key] = r.count;
        }
        return counts;
    }

    // Legacy layout: a single PHY block with antenna_mask + Frequency Range.
    let i = 0;
    while (i < lines.length) {
        const mm = lines[i].match(/antenna_mask:\s+(0x[\da-f]+)/i);
        if (!mm) { i++; continue; }
        const count = popcount(mm[1]);
        for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
            const fm = lines[j].match(/Frequency Range:\s+(\d+)\s+MHz/);
            if (fm) { counts[bandKeyFromFreq(parseInt(fm[1]))] = count; break; }
        }
        i++;
    }
    return counts;
}

// Parse integer dBm from sysfs txpower_info raw or "3.00 dBm" strings.
// MT7988A format: "MU TX Power (Auto / Manual): 26 / 0 [0.5 dBm]" — values in 0.5 dBm units.
function parseTxpowerDbm(raw) {
    if (!raw) return null;
    let m = raw.match(/MU\s+TX\s+Power\s+\([^)]+\):\s*(\d+)/i);
    if (m) return Math.round(parseInt(m[1]) * 0.5);
    m = raw.match(/(?:Tx|TX)\s+Power[:\s]+(\d+(?:\.\d+)?)/i);
    if (m) return Math.round(parseFloat(m[1]));
    m = String(raw).match(/^(\d+(?:\.\d+)?)\s*dBm/);
    if (m) return Math.round(parseFloat(m[1]));
    return null;
}

// Encryption sets used in validation
const WPA3_ENC  = new Set(['sae', 'owe', 'sae-mixed', 'sae-ext', 'sae-ext-mixed']);
const ENC_6G_OK = new Set(['sae', 'owe', 'sae-ext']);

// sysfs_sku_disable result → sku_active bool
// sku_disable=0 means regulation is active (sku_active=true)
function toSkuActive(skuRes) {
    return skuRes.ok ? !skuRes.data : null;
}

// Build a sid→ifname map from ubus wireless status
function buildIfnameMap(ubusData) {
    const map = {};
    for (const radioInfo of Object.values(ubusData)) {
        for (const entry of (radioInfo.interfaces || [])) {
            if (entry.section && entry.ifname)
                map[entry.section] = entry.ifname;
        }
    }
    return map;
}

// Parse channel bandwidth string from iw dev: "20 MHz" → 20, "160 MHz" → 160, "320 MHz" → 320
function parseBwMhz(chanStr) {
    const m = chanStr && chanStr.match(/width:\s+(\d+)\s+MHz/);
    return m ? parseInt(m[1]) : null;
}

// Parse bitrate string from iw link raw ("tx bitrate: 3241.9 MBit/s ...")
function parseBitrate(raw, dir) {
    const re = dir === 'tx' ? /tx bitrate:\s+(.+)/i : /rx bitrate:\s+(.+)/i;
    const m = raw && raw.match(re);
    return m ? m[1].trim() : null;
}

// --- BLOCK 1: radio ---

async function radio_get_all() {
    const [uciRes, ubusRes, skuRes, phyRes, iwDevRes, noiseRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status(),
        system.sysfs_sku_disable(),
        system.iw_phy_info(),
        system.iw_dev(),
        system.iw_survey_noise()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData    = uciRes.data.wireless || {};
    const ubusData = ubusRes.ok ? ubusRes.data : {};
    const antCounts = phyRes.ok ? parseAntennaCountPerBand(phyRes.data.raw || '') : { '2g': null, '5g': null, '6g': null };
    const skuActive = toSkuActive(skuRes);
    const noiseByFreq = noiseRes.ok ? noiseRes.data : {};

    // Build ifname→txpower map from iw dev (most accurate source)
    const iwTxpower = {};
    if (iwDevRes.ok) {
        for (const phyData of Object.values(iwDevRes.data.interfaces || {})) {
            for (const [iname, idata] of Object.entries(phyData.interfaces || {})) {
                if (idata.txpower) {
                    const m = idata.txpower.match(/^(\d+(?:\.\d+)?)/);
                    if (m) iwTxpower[iname] = Math.round(parseFloat(m[1]));
                }
            }
        }
    }

    const radios = [];
    for (const [id, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-device') continue;

        const ri = uciInt(sec.radio) ?? parseInt(id.replace('radio', ''));

        // Find actual legacy AP ifname from ubus (auto-incremented suffix, not always ap0).
        // Prefer an AP/backhaul AP, never pick a mesh/sta interface for AP runtime data.
        let legacyIf = null, fallbackIf = null;
        const radioIfnames = [];
        for (const entry of ((ubusData[id] && ubusData[id].interfaces) || [])) {
            if (entry.ifname) radioIfnames.push(entry.ifname);
            if (!entry.ifname || !entry.section) continue;
            const sec2 = wData[entry.section];
            if (!sec2 || sec2['.type'] !== 'wifi-iface') continue;
            if (uciBool(sec2.mlo) || sec2.mode === 'sta') continue;
            if (!sec2.mode || sec2.mode === 'ap') { legacyIf = entry.ifname; break; }
            if (!fallbackIf) fallbackIf = entry.ifname;
        }
        if (!legacyIf) legacyIf = fallbackIf;
        if (!legacyIf && radioIfnames.length) legacyIf = radioIfnames[0];
        if (!legacyIf && ri !== null) legacyIf = `phy0.${ri}-ap0`;

        // Locate matching runtime iw interface (channel/frequency/txpower fallback)
        let iwIface = null;
        if (iwDevRes.ok) {
            for (const phyData of Object.values(iwDevRes.data.interfaces || {})) {
                if (legacyIf && phyData.interfaces && phyData.interfaces[legacyIf]) {
                    iwIface = phyData.interfaces[legacyIf];
                    break;
                }
            }
        }
        const iwChanM = iwIface && iwIface.channel && iwIface.channel.match(/(\d+)\s*\((\d+(?:\.\d+)?)\s*MHz\)/);
        const iwFreq = iwChanM ? Math.round(parseFloat(iwChanM[2]))
            : (iwIface && iwIface.channel && (iwIface.channel.match(/^(\d+)\s*\((\d+)\s*MHz\)/) ? parseInt(iwIface.channel.match(/^(\d+)\s*\((\d+)\s*MHz\)/)[2]) : null));

        const hRes = legacyIf ? await system.hostapd_stat(legacyIf, null) : { ok: false };
        const h    = hRes.ok ? hRes.data : {};

        // txpower_actual: manual mode → UCI value (configured cap); otherwise iw dev → hostapd max_txpower fallback
        const txMode = sec.txpower_mode || (sec.sku_idx === undefined ? 'efuse_max' : (sec.txpower !== undefined ? 'manual' : 'regdb'));
        const txActual = (txMode === 'manual' && sec.txpower !== undefined)
            ? uciInt(sec.txpower)
            : (iwTxpower[legacyIf] ?? (h.max_txpower ? parseInt(h.max_txpower) : null));
        const freqVal = h.freq ? parseInt(h.freq)
            : (h.frequency ? parseInt(h.frequency) : (iwFreq || null));
        const utilRaw = h.chan_util_avg !== undefined ? parseInt(h.chan_util_avg)
            : (h.airtime && h.airtime.utilization !== undefined ? parseInt(h.airtime.utilization) : null);
        const chanUtil = (utilRaw !== null && !isNaN(utilRaw) && utilRaw <= 100) ? utilRaw : null;

        radios.push({
            id,
            band:             inferRadioBand(sec, id),
            channel:          sec.channel === 'auto' ? 'auto' : uciInt(sec.channel),
            htmode:           sec.htmode  || null,
            country:          sec.country || null,
            sku_idx:          sec.sku_idx !== undefined ? uciInt(sec.sku_idx) : null,
            disabled:         uciBool(sec.disabled),
            noscan:           uciBool(sec.noscan),
            background_radar: uciBool(sec.background_radar),
            txpower_uci:      sec.txpower !== undefined ? uciInt(sec.txpower) : null,
            txpower_mode:     sec.txpower_mode || (sec.sku_idx === undefined ? 'efuse_max' : (sec.txpower !== undefined ? 'manual' : 'regdb')),
            lpi_psd:          sec.lpi_psd          !== undefined ? uciBool(sec.lpi_psd)          : null,
            lpi_bcn_enhance:  sec.lpi_bcn_enhance  !== undefined ? uciBool(sec.lpi_bcn_enhance)  : null,
            lpi_sku_idx:      sec.lpi_sku_idx      !== undefined ? uciInt(sec.lpi_sku_idx)        : null,
            he_twt_responder: sec.he_twt_responder !== undefined ? uciBool(sec.he_twt_responder) : null,
            legacy_rates:     sec.legacy_rates     !== undefined ? uciBool(sec.legacy_rates)     : null,
            sr_enable:        sec.sr_enable        !== undefined ? uciBool(sec.sr_enable)        : null,
            etxbfen:          sec.etxbfen          !== undefined ? uciBool(sec.etxbfen)          : null,
            pp_mode:          sec.pp_mode          !== undefined ? uciInt(sec.pp_mode)           : 0,
            pp_bitmap:        sec.pp_bitmap        !== undefined ? uciInt(sec.pp_bitmap)          : 0,
            up:               ubusData[id] ? ubusData[id].up === true : false,
            primary_ifname:   legacyIf || null,
            ifnames:          radioIfnames,
            freq:             freqVal,
            chan_util:        chanUtil,
            noise:            freqVal ? (noiseByFreq[freqVal] ?? null) : null,
            sku_active:       skuActive,
            txpower_actual:   txActual,
            antenna_count:    antCounts[inferRadioBand(sec, id)] ?? null
        });
    }

    return l2ok(radios);
}

async function radio_get(id) {
    const res = await radio_get_all();
    if (!res.ok) return res;
    const r = res.data.find(r => r.id === id);
    return r ? l2ok(r) : l2err(`radio not found: ${id}`);
}

async function radio_set(id, params) {
    const errors = [], warnings = [];

    const write = Object.assign({}, params);
    delete write.txantenna;
    delete write.rxantenna;

    if (write.disabled === '1' || write.disabled === 1 || write.disabled === true)
        warnings.push('Disabling radio changes MLD topology; re-enable requires power cycle');

    // txpower_mode must not be set per-radio — use system_set_txpower_mode()
    delete write.txpower_mode;

    // country → reboot required; ensure sku_idx='0' written alongside UNLESS efuse_max mode
    // (efuse_max requires sku_idx absent — writing '0' would silently switch back to regdb)
    let restartRequired = 'reboot';
    if ('country' in write) {
        restartRequired = 'reboot';
        if (!('sku_idx' in write)) {
            const curRes = await system.uci_read('wireless');
            const curMode = curRes.ok ? ((curRes.data.wireless || {})[id] || {}).txpower_mode : null;
            if (curMode !== 'efuse_max') write.sku_idx = '0';
        }
    }

    if (errors.length) return { ok: false, restartRequired: 'none', errors, warnings };

    const wRes = await system.uci_write('wireless', id, write);
    if (!wRes.ok) return { ok: false, restartRequired: 'none', errors: ['uci_write failed'], warnings };

    return { ok: true, restartRequired, errors: [], warnings };
}

// System-wide TX power mode — writes txpower_mode + sku_idx to all 3 radios simultaneously.
// regdb:     sku_idx='0' (driver applies country SKU table), clears txpower
// efuse_max: sku_idx=null (driver skips SKU table → eFuse limits, ignores iw txpower), clears txpower
// manual:    sku_idx='0' (required — driver only respects iw txpower cap when SKU table active),
//            preserves per-radio txpower (set via radio cards)
async function system_set_txpower_mode(mode) {
    const errors = [];
    const ids = await radio_ids();
    for (const rid of ids) {
        const write = { txpower_mode: mode };
        if (mode === 'efuse_max') {
            write.sku_idx = null;   // delete — driver uses eFuse max directly
            write.txpower = null;
            write.lpi_sku_idx = null;
        } else {
            write.sku_idx = '0';    // regdb or manual: SKU table must be active
            if (mode !== 'manual') {
                write.txpower = null;
                write.lpi_sku_idx = null;
            }
        }
        const res = await system.uci_write('wireless', rid, write);
        if (!res.ok) { errors.push('uci_write failed: ' + rid); break; }
    }
    if (errors.length) return { ok: false, restartRequired: 'none', errors };
    return { ok: true, restartRequired: 'reboot', errors: [] };
}

async function radio_get_channels(id) {
    const [chRes, dfsRes] = await Promise.all([
        system.iw_channels(id),
        system.sysfs_dfs_status()
    ]);
    if (!chRes.ok) return l2err('iw_channels failed');
    const channels = parseIwChannels(chRes.data.raw || '');
    if (dfsRes.ok) annotateDfsState(channels, dfsRes.data);
    return l2ok(channels);
}

function parseIwChannels(raw) {
    const channels = [];
    for (const line of raw.split('\n')) {
        const m = line.match(/\*\s+(\d+)\s+MHz\s+\[(\d+)\]/);
        if (m) {
            channels.push({
                freq:        parseInt(m[1]),
                channel:     parseInt(m[2]),
                dfs:         line.includes('radar detection') || line.includes('DFS'),
                dfs_state:   line.includes('DFS-usable')   ? 'usable'   :
                             line.includes('DFS-unavail')  ? 'unavailable' :
                             line.includes('disabled')     ? 'disabled'    : 'available',
                max_txpower: null
            });
        }
        const txm = line.match(/Maximum TX power:\s+(\d+(?:\.\d+)?)\s+dBm/);
        if (txm && channels.length) channels[channels.length - 1].max_txpower = parseFloat(txm[1]);
    }
    return channels;
}

// Overwrite dfs_state using authoritative per-channel data from sysfs dfs_status
function annotateDfsState(channels, raw) {
    for (const line of raw.split('\n')) {
        const m = line.match(/Channel\s*=\s*(\d+),\s*DFS_state\s*=\s*(\w+)/i);
        if (!m) continue;
        const ch = parseInt(m[1]);
        const state = m[2].toLowerCase();
        const entry = channels.find(c => c.channel === ch);
        if (entry) entry.dfs_state = state;
    }
}

// --- BLOCK 2: iface ---

async function iface_get_all() {
    const [uciRes, ubusRes, iwDevRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status(),
        system.iw_dev()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData   = uciRes.data.wireless || {};
    const ubusMap = ubusRes.ok ? buildIfnameMap(ubusRes.data) : {};
    const activeIfaces = new Set();
    if (iwDevRes.ok) {
        for (const phyData of Object.values(iwDevRes.data.interfaces || {}))
            for (const iname of Object.keys(phyData.interfaces || {})) activeIfaces.add(iname);
    }
    const ifaces  = [];

    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface') continue;

        const device = toArray(sec.device);
        const mode   = sec.mode || 'ap';
        const ifname = ubusMap[sid] || sec.ifname || null;

        // Runtime status from hostapd / wpa_cli, with ubus and kernel-interface fallbacks
        const disabled = sec.disabled === '1';
        let status = disabled ? 'DISABLED' : (!ifname ? 'INIT_FAILED' : 'DISABLED');
        if (ifname && !disabled) {
            if (mode === 'ap') {
                const hRes = await system.hostapd_stat(ifname, null);
                if (hRes.ok && (hRes.data.state || hRes.data.status))
                    status = hRes.data.state || hRes.data.status;
                else if (activeIfaces.has(ifname))
                    status = 'ENABLED';
            } else if (mode === 'sta') {
                const wpRes = await system.wpa_status(ifname);
                if (wpRes.ok && wpRes.data.wpa_state)
                    status = wpRes.data.wpa_state === 'COMPLETED' ? 'ENABLED' : wpRes.data.wpa_state;
                else
                    status = 'DISCONNECTED';
            } else if (activeIfaces.has(ifname)) {
                status = 'ENABLED';
            }
        } else if (!disabled && activeIfaces.has(sid)) {
            status = 'ENABLED';
        }

        ifaces.push({
            sid,
            device,
            mode,
            mlo:        uciBool(sec.mlo),
            wds:        sec.wds === '1',
            repeater:   sec.repeater === '1',
            ifname,
            ssid:       sec.ssid || sec.mesh_id || null,
            mesh_id:    sec.mesh_id || null,
            mesh_fwding: sec.mesh_fwding !== undefined ? uciBool(sec.mesh_fwding) : null,
            mesh_rssi_threshold: sec.mesh_rssi_threshold !== undefined ? uciInt(sec.mesh_rssi_threshold) : null,
            mesh_ttl:   sec.mesh_ttl !== undefined ? uciInt(sec.mesh_ttl) : null,
            mcast_rate: sec.mcast_rate !== undefined ? uciInt(sec.mcast_rate) : null,
            encryption: sec.encryption || 'none',
            key:        sec.key        || null,
            network:    sec.network    || null,
            hidden:     uciBool(sec.hidden),
            isolate:    uciBool(sec.isolate),
            wmm:        sec.wmm !== undefined ? uciBool(sec.wmm) : true,
            maxassoc:   sec.maxassoc   !== undefined ? uciInt(sec.maxassoc) : null,
            status
        });
    }

    return l2ok(ifaces);
}

async function iface_get(sid) {
    const res = await iface_get_all();
    if (!res.ok) return res;
    const iface = res.data.find(i => i.sid === sid);
    return iface ? l2ok(iface) : l2err(`iface not found: ${sid}`);
}

async function iface_set(sid, params) {
    const errors = [], warnings = [];
    const write = Object.assign({}, params);

    const ifaceRes = await iface_get(sid);
    const cur = ifaceRes.ok ? ifaceRes.data : null;
    const device = cur ? cur.device : [];
    const devList = Array.isArray(device) ? device : [device].filter(Boolean);
    const wCfgRes = await system.uci_read('wireless');
    const wCfg = wCfgRes.ok ? (wCfgRes.data.wireless || {}) : {};
    const has6G = devList.some(rid => inferRadioBand(wCfg[rid], rid) === '6g');
    const enc = write.encryption || (cur ? cur.encryption : null);

    // Validation: 6G → sae/owe only
    if (has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('6 GHz interface requires sae or owe encryption');

    // Validation: MLD with 6G → sae/owe only
    if (cur && cur.mlo && has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('MLD with 6 GHz link requires sae or owe encryption');

    // Destructive warning: mlo toggle
    if ('mlo' in write)
        warnings.push('MLD MAC will change; connected clients will be disconnected');

    if (errors.length) return { ok: false, errors, warnings };

    // Silent fix: WPA3 requires ieee80211w=2
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';

    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) return { ok: false, errors: ['uci_write failed'], warnings };
    return { ok: true, errors: [], warnings };
}

async function iface_add(radio_id, mode, params) {
    const errors = [];
    const write = Object.assign({}, params, { device: radio_id, mode });

    if (params.ssid && mode !== 'sta') {
        const uciRes = await system.uci_read('wireless');
        if (uciRes.ok) {
            for (const sec of Object.values(uciRes.data.wireless || {})) {
                if (sec['.type'] === 'wifi-iface' && sec.ssid === params.ssid)
                    return { ok: false, sid: null, errors: ['SSID "' + params.ssid + '" already exists'] };
            }
        }
    }

    const cfgRes = await system.uci_read('wireless');
    const cfgData = cfgRes.ok ? (cfgRes.data.wireless || {}) : {};
    const has6G = inferRadioBand(cfgData[radio_id], radio_id) === '6g';
    const enc = write.encryption;
    if (has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('6 GHz interface requires sae or owe encryption');
    if (errors.length) return { ok: false, sid: null, errors };

    // Silent fix: WPA3 requires ieee80211w=2; 6 GHz SAE requires sae_pwe=2 (H2E)
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (enc && WPA3_ENC.has(enc) && has6G && !('sae_pwe' in write))
        write.sae_pwe = '2';
    if (has6G && !('mbo' in write))
        write.mbo = '1';
    if (has6G && !('assocresp_elements' in write))
        write.assocresp_elements = 'dd07000ce700000000';

    const addRes = await system.uci_add('wireless', 'wifi-iface');
    if (!addRes.ok) return { ok: false, sid: null, errors: ['uci_add failed'] };

    const sid = addRes.data.section;
    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) {
        await system.uci_delete('wireless', sid);
        return { ok: false, sid: null, errors: ['uci_write failed: ' + (wRes.error || 'unknown')] };
    }

    // For STA: ensure the target network interface exists in /etc/config/network
    // so netifd starts a DHCP client for the uplink.
    if (mode === 'sta') {
        const netName = write.network || 'wwan';
        await system.uci_ensure_network_iface(netName);
    }

    // On 6G, push any MLO section to end so wizard AP becomes non-tx BSS #1
    // (non-tx #2 is rejected by iOS; non-tx #1 works)
    if (has6G) {
        for (const [secId, sec] of Object.entries(cfgData)) {
            const secDevs = Array.isArray(sec.device) ? sec.device : [sec.device];
            if (sec['.type'] === 'wifi-iface' && sec.mlo === '1' &&
                secDevs.some(rid => inferRadioBand(cfgData[rid], rid) === '6g'))
                await system.uci_reorder('wireless', secId, 99);
        }
    }

    return { ok: true, sid, errors: [] };
}

async function iface_remove(sid) {
    const ifaceRes = await iface_get(sid);
    const warning = (ifaceRes.ok && ifaceRes.data.mlo)
        ? 'Removing MLD interface disconnects all clients on all linked bands' : null;

    const delRes = await system.uci_delete('wireless', sid);
    return { ok: delRes.ok, warning };
}

async function iface_get_runtime(ifname) {
    const devRes = await system.iw_dev();
    if (!devRes.ok) return l2err('iw_dev failed');

    let ifData = null;
    for (const [, phyData] of Object.entries(devRes.data)) {
        if (phyData.interfaces && phyData.interfaces[ifname]) {
            ifData = phyData.interfaces[ifname];
            break;
        }
    }
    if (!ifData) return l2err(`interface not found: ${ifname}`);

    const isMld = Object.keys(ifData.mld_links || {}).length > 0;

    if (ifData.type === 'AP') {
        const hRes = await system.hostapd_stat(ifname, null);
        return hRes.ok ? l2ok({ type: isMld ? 'mld_ap' : 'legacy_ap', state: hRes.data }) : l2err('hostapd_stat failed');
    } else {
        const wpRes = await system.wpa_status(ifname);
        return wpRes.ok ? l2ok({ type: isMld ? 'mld_sta' : 'legacy_sta', state: wpRes.data }) : l2err('wpa_status failed');
    }
}

// --- BLOCK 3: mld ---

async function mld_get_all() {
    const [uciRes, ubusRes, iwDevRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status(),
        system.iw_dev()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData   = uciRes.data.wireless || {};
    const ubusMap = ubusRes.ok ? buildIfnameMap(ubusRes.data) : {};

    // Build per-interface per-link txpower and bw_mhz maps from iw dev MLD link data
    const iwLinkTxp = {};
    const iwLinkBw  = {};
    if (iwDevRes.ok) {
        for (const phyData of Object.values(iwDevRes.data.interfaces || {})) {
            for (const [iname, idata] of Object.entries(phyData.interfaces || {})) {
                const lks = idata.mld_links || {};
                for (const [li, lkData] of Object.entries(lks)) {
                    const idx = parseInt(li);
                    if (lkData.txpower) {
                        const m = lkData.txpower.match(/^(\d+(?:\.\d+)?)/);
                        if (m) {
                            if (!iwLinkTxp[iname]) iwLinkTxp[iname] = {};
                            iwLinkTxp[iname][idx] = Math.round(parseFloat(m[1]));
                        }
                    }
                    if (lkData.channel) {
                        const bw = parseBwMhz(lkData.channel);
                        if (bw !== null) {
                            if (!iwLinkBw[iname]) iwLinkBw[iname] = {};
                            iwLinkBw[iname][idx] = bw;
                        }
                    }
                }
            }
        }
    }

    const mlds    = [];

    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface' || !uciBool(sec.mlo)) continue;

        const ifname  = sec.ifname || ubusMap[sid] || null;
        const radios  = toArray(sec.device);
        const isSta   = sec.mode === 'sta';

        // MLD-level stat + IP (AP only — STA uses wpa_supplicant, not hostapd)
        let statData = {}, ip_address = null;
        if (ifname && !isSta) {
            const [hRes, netRes] = await Promise.all([
                system.hostapd_stat(ifname, null),
                system.ubus_network_interface(sec.network || 'lan')
            ]);
            if (hRes.ok) statData = hRes.data;
            if (netRes.ok) {
                const addrs = netRes.data['ipv4-address'] || netRes.data.ipv4_address || [];
                if (addrs.length) ip_address = addrs[0].address || null;
            }
        }

        let links = [];
        if (isSta && ifname) {
            // MLO STA: link data from "iw dev <ifname> link" (wpa_supplicant path)
            const linkRes = await system.iw_link(ifname);
            if (linkRes.ok) {
                links = parseStaMldLinks(linkRes.data.raw).map(function(lk) {
                    const li = lk.link_id;
                    if (iwLinkTxp[ifname] && iwLinkTxp[ifname][li] != null) lk.txpower = iwLinkTxp[ifname][li];
                    if (iwLinkBw[ifname]  && iwLinkBw[ifname][li]  != null) lk.bw_mhz  = iwLinkBw[ifname][li];
                    lk.channel    = freqToChannel(lk.freq);
                    lk.dfs_active = false;
                    lk.chan_util  = null;
                    return lk;
                });
                // Fallback: single-link connection (no MLD Link ID lines but "Connected to" present)
                if (links.length === 0 && /Connected to/i.test(linkRes.data.raw)) {
                    const fm  = linkRes.data.raw.match(/freq:\s+(\d+)/);
                    const sm  = linkRes.data.raw.match(/signal:\s+([-\d.]+)/);
                    const bwm = linkRes.data.raw.match(/width:\s+(\d+)\s+MHz/);
                    const freq = fm ? parseInt(fm[1]) : null;
                    links = [{ link_id: 0, bssid: null, freq,
                               channel: freqToChannel(freq), bw_mhz: bwm ? parseInt(bwm[1]) : null,
                               txpower: null, signal: sm ? parseFloat(sm[1]) : null,
                               dfs_active: false, chan_util: null }];
                }
            }
        } else {
            const numLinks = statData.num_links ? parseInt(statData.num_links) : radios.length;
            for (let li = 0; li < numLinks; li++) {
                const lRes = await (ifname ? system.hostapd_stat(ifname, li) : Promise.resolve({ ok: false }));

                const ld  = lRes.ok ? lRes.data : {};
                // Prefer actual HW txpower from iw dev MLD link; fall back to hostapd max_txpower
                let txp = (iwLinkTxp[ifname] && iwLinkTxp[ifname][li] != null) ? iwLinkTxp[ifname][li] : null;
                if (txp === null && ld.max_txpower) txp = parseInt(ld.max_txpower);

                // bw_mhz: iw dev link string is authoritative; hostapd eht_oper_chwidth as fallback
                let bwMhz = (iwLinkBw[ifname] && iwLinkBw[ifname][li] != null) ? iwLinkBw[ifname][li] : null;
                if (bwMhz === null && ld.eht_oper_chwidth !== undefined) bwMhz = ewToMhz(ld.eht_oper_chwidth);

                links.push({
                    link_id:    li,
                    freq:       ld.freq             ? parseInt(ld.freq)              : null,
                    channel:    ld.channel          ? parseInt(ld.channel)           : null,
                    bw_mhz:     bwMhz,
                    txpower:    txp,
                    chan_util:  ld.chan_util_avg !== undefined ? (parseInt(ld.chan_util_avg) <= 100 ? parseInt(ld.chan_util_avg) : null) : null,
                    dfs_active: ld.dfs_active       ? uciBool(ld.dfs_active)        : false,
                    bssid:      ld['bssid[0]'] || ld.bssid || null
                });
            }
        }

        mlds.push({
            sid,
            ifname,
            mode:               sec.mode               || 'ap',
            ssid:               sec.ssid               || null,
            encryption:         sec.encryption         || 'none',
            key:                sec.key                || null,
            network:            sec.network            || null,
            ip_address,
            isolate:            uciBool(sec.isolate),
            mld_addr:           statData['mld_addr[0]'] || sec.mld_addr || null,
            mld_allowed_links:  sec.mld_allowed_phy_bitmap !== undefined ? uciInt(sec.mld_allowed_phy_bitmap) :
                                sec.mld_allowed_links      !== undefined ? uciInt(sec.mld_allowed_links)      : null,
            eml_disable:        uciBool(sec.eml_disable),
            radios,
            links,
            ap_mld_type:        statData.ap_mld_type   || null,
            num_links:          statData.num_links ? parseInt(statData.num_links) : links.length
        });
    }

    return l2ok(mlds);
}

async function mld_get(sid) {
    const res = await mld_get_all();
    if (!res.ok) return res;
    const mld = res.data.find(m => m.sid === sid);
    return mld ? l2ok(mld) : l2err(`mld not found: ${sid}`);
}

async function mld_set(sid, params) {
    const errors = [];
    const write = Object.assign({}, params);

    const cur = await mld_get(sid);
    const radios = cur.ok ? cur.data.radios : [];
    const isSta  = cur.ok ? cur.data.mode === 'sta' : false;
    const enc = write.encryption || (cur.ok ? cur.data.encryption : null);

    // 6G enc restriction applies to AP only (beacon); STA connects to whatever the AP offers
    const wCfgRes = await system.uci_read('wireless');
    const wCfg = wCfgRes.ok ? (wCfgRes.data.wireless || {}) : {};
    const has6G = radios.some(rid => inferRadioBand(wCfg[rid], rid) === '6g');
    if (!isSta && has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('MLD with 6 GHz link requires sae or owe encryption');
    if (errors.length) return { ok: false, errors };

    // Silent fix: WPA3 requires ieee80211w=2
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';

    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) return { ok: false, errors: ['uci_write failed'] };
    return { ok: true, errors: [] };
}

async function mld_add(radio_ids, params) {
    const errors = [];

    if (!Array.isArray(radio_ids) || radio_ids.length < 2) {
        errors.push('MLD requires at least 2 radios');
        return { ok: false, sid: null, errors };
    }

    if (params.ssid) {
        const uciRes = await system.uci_read('wireless');
        if (uciRes.ok) {
            for (const sec of Object.values(uciRes.data.wireless || {})) {
                if (sec['.type'] === 'wifi-iface' && sec.ssid === params.ssid)
                    return { ok: false, sid: null, errors: ['SSID "' + params.ssid + '" already exists'] };
            }
        }
    }

    const enc = params.encryption;
    const mldCfgRes = await system.uci_read('wireless');
    const mldCfg = mldCfgRes.ok ? (mldCfgRes.data.wireless || {}) : {};
    const has6G = radio_ids.some(rid => inferRadioBand(mldCfg[rid], rid) === '6g');
    if (has6G && enc && !ENC_6G_OK.has(enc)) {
        errors.push('MLD with 6 GHz link requires sae or owe encryption');
        return { ok: false, sid: null, errors };
    }

    const addRes = await system.uci_add('wireless', 'wifi-iface');
    if (!addRes.ok) return { ok: false, sid: null, errors: ['uci_add failed'] };
    const sid = addRes.data.section;

    const write = Object.assign({}, params, { mlo: '1', mode: 'ap' });
    delete write.device;
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (enc && WPA3_ENC.has(enc) && has6G && !('sae_pwe' in write))
        write.sae_pwe = '2';

    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) return { ok: false, sid: null, errors: ['uci_write failed'] };

    for (const rid of radio_ids) {
        const lRes = await system.uci_list_add('wireless', sid, 'device', rid);
        if (!lRes.ok) return { ok: false, sid: null, errors: [`uci_list_add failed for ${rid}`] };
    }

    return { ok: true, sid, errors: [] };
}

async function mld_remove(sid) {
    const delRes = await system.uci_delete('wireless', sid);
    return {
        ok: delRes.ok,
        warning: 'Removing MLD interface disconnects all clients on all linked bands'
    };
}

// --- BLOCK 4: clients ---

async function clients_get_all() {
    const devRes = await system.iw_dev();
    if (!devRes.ok) return l2err('iw_dev failed');

    const clients = [];
    const seen    = new Set();

    for (const phyData of Object.values(devRes.data.interfaces || {})) {
        for (const [ifname, ifData] of Object.entries(phyData.interfaces || {})) {
            if (ifData.type !== 'AP') continue;

            const [dumpRes, allStaRes] = await Promise.all([
                system.iw_station_dump(ifname),
                system.hostapd_all_sta(ifname)
            ]);
            const dumpStations = dumpRes.ok ? (dumpRes.data || []) : [];
            const ubStations   = allStaRes.ok ? (allStaRes.data || []) : [];
            if (!dumpStations.length && !ubStations.length) continue;

            // Index hostapd/ubus client metadata by MAC
            const staFlags = {};
            for (const sta of ubStations)
                if (sta && sta.mac) staFlags[String(sta.mac).toLowerCase()] = sta;

            // Union of iw station dump and hostapd/ubus clients (some drivers omit
            // clients from station dump; ubus get_clients still reports them).
            const merged = {};
            for (const sta of dumpStations) merged[String(sta.mac).toLowerCase()] = Object.assign({}, sta);
            for (const sta of ubStations) {
                const mk = String(sta.mac || '').toLowerCase();
                if (!mk) continue;
                if (!merged[mk]) merged[mk] = { mac: sta.mac, iface: ifname, links: {}, _ubus: sta };
                else merged[mk]._ubus = sta;
            }

            for (const sta of Object.values(merged)) {
                const mac = String(sta.mac).toLowerCase();
                if (seen.has(mac)) continue;
                seen.add(mac);

                const sf = staFlags[mac] || {};
                // Per-link signal is in "signal: -47 [-51, -47] dBm" format
                // Aggregate without brackets is always 0 for MLD — discard it
                let signal = null;
                const sigStr = sta['signal'] || '';
                const perLinkM = String(sigStr).match(/(-?\d+)\s*\[/);
                const plainM   = String(sigStr).match(/^(-?\d+)/);
                if (perLinkM)     signal = parseInt(perLinkM[1]);
                else if (plainM)  signal = parseInt(plainM[1]);
                if (signal == null && typeof sf.signal === 'number') signal = sf.signal;

                // Per-link entries from iw_station_dump links object
                const links = Object.entries(sta.links || {}).map(([lid, ldata]) => ({
                    link_id:    parseInt(lid),
                    mac:        ldata['address'] || null,
                    signal:     ldata['signal'] ? parseInt(ldata['signal']) : null,
                    tx_bitrate: ldata['tx bitrate'] || null,
                    rx_bitrate: ldata['rx bitrate'] || null
                }));

                // Ubus rate is in bit/s (e.g. 7220000); format like iw bitrate strings.
                function rateToBitrate(v) {
                    if (!v || isNaN(parseInt(v))) return null;
                    return (parseInt(v) / 1e6).toFixed(1) + ' MBit/s';
                }
                const ubRate = sf.rate || {};
                const txBitrate = sta['tx bitrate'] || rateToBitrate(ubRate.tx);
                const rxBitrate = sta['rx bitrate'] || rateToBitrate(ubRate.rx);

                clients.push({
                    mac:            sta.mac,
                    ifname:         sta.iface || ifname,
                    is_mld:         links.length > 0,
                    flags:          extractClientFlags(Object.assign({}, sta._ubus || {}, sf, sta)),
                    signal,
                    tx_bitrate:     txBitrate,
                    rx_bitrate:     rxBitrate,
                    connected_time: sta['connected time'] ? parseInt(sta['connected time'])
                        : (sf['connected time'] ? parseInt(sf['connected time']) : null),
                    max_simul_links: sf && sf['max_simul_links'] ? parseInt(sf['max_simul_links']) : null,
                    links
                });
            }
        }
    }

    return l2ok(clients);
}

// --- BLOCK 4b: mesh points ---

function parseYesNo(v) {
    if (v === true) return true;
    if (v === false) return false;
    const s = String(v == null ? '' : v).trim().toLowerCase();
    return s === 'yes' || s === '1' || s === 'true';
}

function parseSignalNumber(v) {
    if (typeof v === 'number' && !isNaN(v)) return v;
    const m = String(v == null ? '' : v).match(/(-?\d+)/);
    return m ? parseInt(m[1], 10) : null;
}

async function mesh_get_all() {
    const [uciRes, ubusRes, iwDevRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status(),
        system.iw_dev()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData   = uciRes.data.wireless || {};
    const ubusMap = ubusRes.ok ? buildIfnameMap(ubusRes.data) : {};
    const iwIfaces = {};
    if (iwDevRes.ok) {
        for (const phyData of Object.values(iwDevRes.data.interfaces || {}))
            for (const [iname, idata] of Object.entries(phyData.interfaces || {}))
                iwIfaces[iname] = idata;
    }

    const meshes = [];
    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface' || sec.mode !== 'mesh') continue;

        const device   = toArray(sec.device);
        const disabled = sec.disabled === '1';
        const ifname   = ubusMap[sid] || sec.ifname || null;
        const iwIf     = ifname ? iwIfaces[ifname] : null;
        let status     = disabled ? 'DISABLED' : (!ifname ? 'INIT_FAILED' : 'DISABLED');
        let iwinfo     = {};
        let peersRaw   = [];

        if (ifname && !disabled) {
            const [infoRes, dumpRes] = await Promise.all([
                system.ubus_iwinfo_info(ifname),
                system.iw_station_dump(ifname)
            ]);
            if (infoRes.ok && infoRes.data) iwinfo = infoRes.data;
            if (dumpRes.ok && Array.isArray(dumpRes.data)) peersRaw = dumpRes.data;
            if (infoRes.ok || iwIf) status = 'ENABLED';
        }

        const chanRaw = String((iwIf && iwIf.channel) || '');
        const chanM   = chanRaw.match(/(\d+)\s*\((\d+)\s*MHz\)/);
        const bwM     = chanRaw.match(/width:\s*(\d+)\s*MHz/);
        const txM     = String((iwIf && iwIf.txpower) || '').match(/^(\d+(?:\.\d+)?)/);

        const peers = peersRaw.map(function(sta) {
            return {
                mac:               sta.mac || null,
                ifname:            sta.iface || ifname,
                llid:              sta['mesh llid'] != null ? sta['mesh llid'] : null,
                plid:              sta['mesh plid'] != null ? sta['mesh plid'] : null,
                plink:             sta['mesh plink'] || null,
                airtime_metric:    sta['mesh airtime link metric'] != null
                    ? parseInt(sta['mesh airtime link metric'], 10) : null,
                connected_to_gate: parseYesNo(sta['mesh connected to gate']),
                connected_to_auth: parseYesNo(sta['mesh connected to auth server']),
                authorized:        parseYesNo(sta.authorized),
                authenticated:     parseYesNo(sta.authenticated),
                associated:        parseYesNo(sta.associated),
                signal:            parseSignalNumber(sta.signal),
                signal_avg:        parseSignalNumber(sta['signal avg']),
                tx_bitrate:        sta['tx bitrate'] || null,
                rx_bitrate:        sta['rx bitrate'] || null,
                connected_time:    sta['connected time'] != null
                    ? parseInt(sta['connected time'], 10) : null
            };
        }).filter(function(p) { return !!p.mac; });

        const meshId = sec.mesh_id || sec.ssid || null;
        meshes.push({
            sid,
            device,
            ifname,
            mesh_id:             meshId,
            ssid:                iwinfo.ssid || meshId,
            encryption:          sec.encryption || 'none',
            key:                 sec.key || null,
            network:             sec.network || null,
            disabled,
            status,
            mesh_fwding:         sec.mesh_fwding !== undefined ? uciBool(sec.mesh_fwding) : null,
            mesh_rssi_threshold: sec.mesh_rssi_threshold !== undefined ? uciInt(sec.mesh_rssi_threshold) : null,
            mesh_ttl:            sec.mesh_ttl !== undefined ? uciInt(sec.mesh_ttl) : null,
            mcast_rate:          sec.mcast_rate !== undefined ? uciInt(sec.mcast_rate) : null,
            channel:             iwinfo.channel != null ? iwinfo.channel : (chanM ? parseInt(chanM[1], 10) : null),
            freq:                iwinfo.frequency != null ? iwinfo.frequency : (chanM ? parseInt(chanM[2], 10) : null),
            width_mhz:           bwM ? parseInt(bwM[1], 10) : null,
            htmode:              iwinfo.htmode || null,
            txpower:             iwinfo.txpower != null ? iwinfo.txpower : (txM ? parseFloat(txM[1]) : null),
            signal:              iwinfo.signal != null ? iwinfo.signal : null,
            noise:               iwinfo.noise != null ? iwinfo.noise : null,
            peers
        });
    }

    return l2ok(meshes);
}

function extractClientFlags(staData) {
    if (!staData) return [];
    const flags = [];
    const truthy = v => v === true || v === '1' || v === 1 ||
        (v !== undefined && v !== null && v !== false && v !== '0' && v !== 0 && v !== '');
    const sig = String(staData.signature || '').toLowerCase();
    const rates = [staData['tx bitrate'], staData['rx bitrate'],
        staData.tx_bitrate, staData.rx_bitrate].filter(Boolean).join(' ').toLowerCase();
    if (truthy(staData.eht_capab) || truthy(staData.eht_capab_info) ||
        staData.eht_supported === '1' || truthy(staData.eht) ||
        sig.indexOf('eht') >= 0 || sig.indexOf('wifi7') >= 0 ||
        /\beht-mcs\b/.test(rates)) flags.push('EHT');
    if (truthy(staData.he_capab) || staData.he_supported === '1' || truthy(staData.he) ||
        sig.indexOf('he') >= 0 || sig.indexOf('wifi6') >= 0 ||
        /\bhe-mcs\b/.test(rates)) flags.push('HE');
    if (truthy(staData.vht_capab) || truthy(staData.vht) ||
        sig.indexOf('vht') >= 0 || sig.indexOf('wifi5') >= 0 ||
        /\bvht-mcs\b/.test(rates)) flags.push('VHT');
    if (truthy(staData.ht_capab) || truthy(staData.ht) ||
        sig.indexOf('htcap') >= 0 || sig.indexOf('wifi4') >= 0 ||
        /(^|\s)mcs\s+\d/.test(rates)) flags.push('HT');
    return [...new Set(flags)];
}

async function clients_get_by_iface(ifname) {
    const res = await clients_get_all();
    if (!res.ok) return res;
    return l2ok(res.data.filter(c => c.ifname === ifname));
}

async function clients_deauth(ifname, mac) {
    const res = await system.hostapd_del_client(ifname, mac);
    return { ok: res.ok, data: res.ok ? res.data : null, error: res.ok ? null : 'exec_failed' };
}

// --- BLOCK 5: uplink (STA) ---

async function uplink_get_all() {
    const [uciRes, devRes] = await Promise.all([
        system.uci_read('wireless'),
        system.iw_dev()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData  = uciRes.data.wireless || {};
    // Build map of runtime STA interfaces from iw_dev
    const staIfaces = buildStaIfaceMap(devRes.ok ? devRes.data : {});
    const uplinks = [];

    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface' || sec.mode !== 'sta') continue;

        const is_mlo   = uciBool(sec.mlo);
        const radioIds = toArray(sec.device);

        // Find runtime ifname: MLO STA → sta-mld*, legacy STA → phy0.N-sta0
        const ifname = is_mlo
            ? (staIfaces.mlo || null)
            : (staIfaces.legacy[radioIds[0]] || null);

        if (!ifname) continue; // STA not up

        const [wpRes, linkRes, dumpRes, netRes] = await Promise.all([
            system.wpa_status(ifname),
            system.iw_link(ifname),
            system.iw_station_dump(ifname),
            system.ubus_network_interface(sec.network || 'wwan')
        ]);

        const wp      = wpRes.ok   ? wpRes.data  : {};
        const linkRaw = linkRes.ok ? linkRes.data.raw : '';

        // MLO STA: wpa_cli status lacks ap_mld_addr — fetch it from bss entry
        let ap_mld_addr = wp.ap_mld_addr || null;
        if (is_mlo && !ap_mld_addr && wp.bssid) {
            const bssRes = await system.wpa_bss(ifname, wp.bssid);
            if (bssRes.ok) ap_mld_addr = bssRes.data.ap_mld_addr || null;
        }

        // Signal: per-link value preferred over aggregate
        let signal = null;
        if (dumpRes.ok && dumpRes.data.length) {
            const s = dumpRes.data[0]['signal'] || '';
            const m = s.match(/(-?\d+)\s*\[/);
            if (m) signal = parseInt(m[1]);
            else { const m2 = s.match(/^(-?\d+)/); if (m2) signal = parseInt(m2[1]); }
        }

        // IP address: wpa_status first, then ubus network interface
        let ip = wp.ip_address || null;
        if (!ip && netRes.ok) {
            const addrs = netRes.data['ipv4-address'] || netRes.data.ipv4_address || [];
            if (addrs.length) ip = addrs[0].address || null;
        }

        // Per-link data for MLO STA: base from iw link (freq/bssid), enriched from station dump (signal/bitrate/bw)
        let links = is_mlo ? parseStaMldLinks(linkRaw) : [];
        if (is_mlo && dumpRes.ok && dumpRes.data.length) {
            const staLinks = dumpRes.data[0].links || {};
            links = links.map(lk => {
                const sd = staLinks[lk.link_id];
                if (!sd) return lk;
                const sigStr = sd['signal'] || '';
                const sigM   = sigStr.match(/(-?\d+)\s*\[/) || sigStr.match(/^(-?\d+)/);
                const txStr  = sd['tx bitrate'] || '';
                const rxStr  = sd['rx bitrate'] || '';
                const bwM    = txStr.match(/(\d+)MHz/) || rxStr.match(/(\d+)MHz/);
                return Object.assign({}, lk, {
                    signal:     sigM ? parseInt(sigM[1]) : null,
                    tx_bitrate: txStr || null,
                    rx_bitrate: rxStr || null,
                    bw_mhz:     lk.bw_mhz || (bwM ? parseInt(bwM[1]) : null)
                });
            });
        }

        uplinks.push({
            sid,
            ifname,
            radio_ids:      radioIds,
            is_mlo,
            ssid:           wp.ssid       || sec.ssid  || null,
            bssid:          wp.bssid      || null,
            ap_mld_addr:    is_mlo ? ap_mld_addr : null,
            wpa_state:      wp.wpa_state  || 'DISCONNECTED',
            wifi_generation: wp.wifi_generation ? parseInt(wp.wifi_generation) : null,
            signal,
            tx_bitrate:     parseBitrate(linkRaw, 'tx'),
            rx_bitrate:     parseBitrate(linkRaw, 'rx'),
            ip_address:     ip,
            channel_width:  wp.channel_width ? parseInt(wp.channel_width) : null,
            links
        });
    }

    return l2ok(uplinks);
}

// Build { mlo: 'sta-mld0', legacy: { radio0: 'phy0.0-sta0', ... } } from iw_dev data
function buildStaIfaceMap(iwData) {
    const map = { mlo: null, legacy: {} };
    for (const phyData of Object.values((iwData && iwData.interfaces) || {})) {
        for (const [iname, idata] of Object.entries(phyData.interfaces || {})) {
            const t = (idata.type || '').toLowerCase();
            if (t !== 'managed') continue;
            if (Object.keys(idata.mld_links || {}).length > 0 || iname.startsWith('sta-mld')) {
                map.mlo = iname;
            } else {
                // phyX.N-sta0 → map to radioN
                const m = iname.match(/phy\d+\.(\d+)-sta/);
                if (m) map.legacy[`radio${m[1]}`] = iname;
            }
        }
    }
    return map;
}

// Parse per-link BSSID/freq from "iw dev sta-mld0 link" raw output.
// Handles both multi-link format ("Link N BSSID xx") and single-link format ("Connected to xx").
function parseStaMldLinks(raw) {
    const links = [];
    const lines = raw ? raw.split('\n') : [];

    function parseLinkBlock(link, startIdx) {
        for (let j = startIdx; j < lines.length && j < startIdx + 14; j++) {
            if (lines[j].match(/Link\s+\d+\s+BSSID/i)) break;
            const fm = lines[j].match(/freq:\s+(\d+)/);
            if (fm) { link.freq = parseInt(fm[1]); link.channel = freqToChannel(link.freq); }
            const bwm = lines[j].match(/width:\s+(\d+)\s+MHz/);
            if (bwm) { link.bw_mhz = parseInt(bwm[1]); continue; }
            if (!link.bw_mhz && /bitrate:/i.test(lines[j])) {
                const bwRate = lines[j].match(/(\d+)MHz\s+(?:EHT|HE|VHT|HT)/i);
                if (bwRate) link.bw_mhz = parseInt(bwRate[1]);
            }
            const txm = lines[j].match(/tx power:\s+(\d+(?:\.\d+)?)/i);
            if (txm) link.txpower = Math.round(parseFloat(txm[1]));
            const sigm = lines[j].match(/signal:\s*([-\d]+)\s*dBm/i);
            if (sigm) link.signal = parseInt(sigm[1]);
        }
    }

    // Multi-link format: "Link N BSSID xx:xx:..."
    for (let i = 0; i < lines.length; i++) {
        const lm = lines[i].match(/Link\s+(\d+)\s+BSSID\s+(\S+)/i);
        if (!lm) continue;
        const link = { link_id: parseInt(lm[1]), bssid: lm[2], freq: null, channel: null, bw_mhz: null, txpower: null, signal: null };
        parseLinkBlock(link, i + 1);
        links.push(link);
    }

    // Single-link fallback: "Connected to xx:xx:... (on sta-mld0)"
    if (links.length === 0) {
        const cm = (lines[0] || '').match(/Connected to\s+(\S+)\s+\(on/i);
        if (cm) {
            const link = { link_id: 0, bssid: cm[1], freq: null, channel: null, bw_mhz: null, txpower: null, signal: null };
            parseLinkBlock(link, 1);
            links.push(link);
        }
    }

    return links;
}

async function uplink_scan_all() {
    const radios = await radio_ids();
    const results = await Promise.all(radios.map(r => uplink_scan(r).catch(() => l2ok([]))));
    const seen = new Set();
    const combined = [].concat(...results.map(r => r.data || []))
        .filter(bss => { const k = bss.bssid; return seen.has(k) ? false : (seen.add(k), true); })
        .sort((a, b) => (b.quality - a.quality) || (a.channel - b.channel));
    return l2ok(combined);
}

async function uplink_scan(radio_id) {
    const scanRes = await system.iwinfo_scan(radio_id);
    if (!scanRes.ok) return l2err('iwinfo_scan failed');
    if (scanRes.data.length === 0) return l2ok([]);

    return l2ok(scanRes.data
        .filter(bss => bss.ssid)
        .map(bss => ({
            ssid:       bss.ssid,
            bssid:      bss.bssid,
            signal:     bss.signal ?? null,
            quality:    bss.quality ?? 0,
            quality_max: bss.quality_max ?? 70,
            channel:    bss.channel ?? null,
            mhz:        bss.mhz ?? null,
            band:       bss.band ?? null,
            mode:       bss.mode ?? null,
            encryption: classifyScanEnc(bss.encryption),
            ht_op:      bss.ht_operation  ?? null,
            vht_op:     bss.vht_operation ?? null,
            he_op:      bss.he_operation  ?? null,
            eht_op:     bss.eht_operation ?? null,
        }))
        .sort((a, b) => (b.quality - a.quality) || (a.channel - b.channel))
    );
}

function classifyScanEnc(enc) {
    if (!enc || !enc.enabled) return 'none';
    if (Array.isArray(enc.wep)) return 'wep';
    const auths = Array.isArray(enc.authentication) ? enc.authentication : [];
    const hasSae = auths.includes('sae');
    const hasPsk = auths.includes('psk');
    if (hasSae && hasPsk) return 'sae-mixed';
    if (hasSae) return 'sae';
    if (hasPsk) {
        const wpa = Array.isArray(enc.wpa) ? enc.wpa : [];
        return wpa.includes(2) ? 'psk2' : 'psk';
    }
    return 'none';
}

async function uplink_connect(radio_id, params) {
    const errors = [];
    const { ssid, key, encryption, mlo, l2_method, mld_assoc_phy, mld_allowed_phy_bitmap, bssid } = params;

    if (!ssid) { errors.push('ssid is required'); return { ok: false, sid: null, errors }; }

    const write = {
        mode:       'sta',
        ssid,
        encryption: encryption || 'psk2',
        network:    l2_method  || 'wwan'
    };
    if (key)   write.key   = key;
    if (bssid) write.bssid = bssid;
    if (mlo)   write.mlo   = '1';

    if (mlo) {
        // MLO STA: mld_assoc_phy (0=2G,1=5G,2=6G) + mld_allowed_phy_bitmap mandatory (MP4.3+)
        if (mld_assoc_phy === undefined || mld_assoc_phy === null) {
            errors.push('mld_assoc_phy is required for MLO STA (0=2G, 1=5G, 2=6G)');
            return { ok: false, sid: null, errors };
        }
        const bitmap = mld_allowed_phy_bitmap !== undefined ? mld_allowed_phy_bitmap : 7;
        if ((bitmap & (1 << parseInt(mld_assoc_phy))) === 0) {
            errors.push('mld_assoc_phy must be included in mld_allowed_phy_bitmap');
            return { ok: false, sid: null, errors };
        }
        write.mld_assoc_phy         = String(mld_assoc_phy);
        write.mld_allowed_phy_bitmap = String(bitmap);

        if (write.encryption && WPA3_ENC.has(write.encryption) && !('ieee80211w' in write))
            write.ieee80211w = '2';

        const addRes = await system.uci_add('wireless', 'wifi-iface');
        if (!addRes.ok) return { ok: false, sid: null, errors: ['uci_add failed'] };
        const sid = addRes.data.section;

        const wRes = await system.uci_write('wireless', sid, write);
        if (!wRes.ok) return { ok: false, sid: null, errors: ['uci_write failed'] };

        // Add all available radios for MLO STA
        for (const rid of await radio_ids()) {
            const lRes = await system.uci_list_add('wireless', sid, 'device', rid);
            if (!lRes.ok) return { ok: false, sid: null, errors: [`uci_list_add failed for ${rid}`] };
        }

        return { ok: true, sid, errors: [] };
    } else {
        write.device = radio_id;
        if (write.encryption && WPA3_ENC.has(write.encryption) && !('ieee80211w' in write))
            write.ieee80211w = '2';

        const addRes = await system.uci_add('wireless', 'wifi-iface');
        if (!addRes.ok) return { ok: false, sid: null, errors: ['uci_add failed'] };
        const sid = addRes.data.section;

        const wRes = await system.uci_write('wireless', sid, write);
        if (!wRes.ok) return { ok: false, sid: null, errors: ['uci_write failed'] };

        return { ok: true, sid, errors: [] };
    }
}

async function uplink_disconnect(sid) {
    const delRes = await system.uci_delete('wireless', sid);
    return { ok: delRes.ok };
}

async function uplink_get_status(ifname) {
    const [wpRes, linkRes, dumpRes] = await Promise.all([
        system.wpa_status(ifname),
        system.iw_link(ifname),
        system.iw_station_dump(ifname)
    ]);

    const wp      = wpRes.ok   ? wpRes.data  : {};
    const linkRaw = linkRes.ok ? linkRes.data.raw : '';

    let signal = null;
    if (dumpRes.ok && dumpRes.data.length) {
        const s = dumpRes.data[0]['signal'] || '';
        const m = s.match(/(-?\d+)\s*\[/) || s.match(/^(-?\d+)/);
        if (m) signal = parseInt(m[1]);
    }

    const is_mlo = !!wp.ap_mld_addr;
    let links = [];
    if (is_mlo) {
        links = parseStaMldLinks(linkRaw);
        if (dumpRes.ok && dumpRes.data.length) {
            const staLinks = dumpRes.data[0].links || {};
            links = links.map(lk => {
                const sd = staLinks[lk.link_id];
                if (!sd) return lk;
                const sigStr = sd['signal'] || '';
                const sigM   = sigStr.match(/(-?\d+)\s*\[/) || sigStr.match(/^(-?\d+)/);
                const txStr  = sd['tx bitrate'] || '';
                const rxStr  = sd['rx bitrate'] || '';
                const bwM    = txStr.match(/(\d+)MHz/) || rxStr.match(/(\d+)MHz/);
                return Object.assign({}, lk, {
                    signal:     sigM ? parseInt(sigM[1]) : null,
                    tx_bitrate: txStr || null,
                    rx_bitrate: rxStr || null,
                    bw_mhz:     lk.bw_mhz || (bwM ? parseInt(bwM[1]) : null)
                });
            });
        }
    }

    return l2ok({
        wpa_state:       wp.wpa_state    || 'DISCONNECTED',
        ssid:            wp.ssid         || null,
        bssid:           wp.bssid        || null,
        ap_mld_addr:     wp.ap_mld_addr  || null,
        wifi_generation: wp.wifi_generation ? parseInt(wp.wifi_generation) : null,
        signal,
        tx_bitrate:      parseBitrate(linkRaw, 'tx'),
        rx_bitrate:      parseBitrate(linkRaw, 'rx'),
        ip_address:      wp.ip_address   || null,
        channel_width:   wp.channel_width ? parseInt(wp.channel_width) : null,
        links
    });
}

// --- BLOCK 6: system ---

// Identify Wi-Fi chipset family from sysfs uevent, driver name and filtered dmesg.
// Covers MediaTek mt76 (MT7996/MT7995/MT7992/MT7925/MT7927), Qualcomm ath12k
// (QCN9274/QCN6274/WCN7850/WCN7851) and Intel iwlwifi (BE200 and other BE series).
function detectWifiHardware(hardware, dmesg) {
    const hw = Array.isArray(hardware) ? hardware : [];
    const drivers = [...new Set(hw.map(h => h.driver).filter(Boolean))];
    const driver = drivers[0] || null;
    const ids = hw.map(h => h.vendor && h.device ? (h.vendor + ':' + h.device) : null).filter(Boolean);
    const pciIds = [...new Set(ids)];
    const idSet = new Set(pciIds.map(x => x.toUpperCase()));
    const hasId = (...want) => want.some(x => idSet.has(x));
    const dm = String(dmesg || '');
    const all = (drivers.join(' ') + ' ' + pciIds.join(' ') + ' ' + dm).toLowerCase();

    let family = 'other', chipset = 'Wi-Fi device';
    const has = re => re.test(all);
    // PCI IDs are authoritative (dmesg often mentions sibling firmware files).
    if (hasId('14C3:7995')) {
        family = 'mt7996'; chipset = 'MediaTek MT7995 / MT7995AV';
    } else if (hasId('14C3:7992', '14C3:799A')) {
        family = 'mt7992'; chipset = 'MediaTek MT7992 / MT7991';
    } else if (hasId('14C3:7990', '14C3:7991', '14C3:7996')) {
        family = 'mt7996'; chipset = 'MediaTek MT7996 / MT7996AV';
    } else if (hasId('14C3:7993', '14C3:799B')) {
        family = 'mt7992'; chipset = 'MediaTek MT7990';
    } else if (hasId('14C3:7927', '14C3:6639', '14C3:0738', '14C3:7935')) {
        family = 'mt7925'; chipset = 'MediaTek MT7927';
    } else if (hasId('14C3:7925', '14C3:0717')) {
        family = 'mt7925'; chipset = 'MediaTek MT7925';
    } else if (hasId('17CB:1109')) {
        family = 'ath12k'; chipset = 'Qualcomm QCN9274 / QCN6274';
    } else if (hasId('17CB:1107')) {
        family = 'ath12k'; chipset = 'Qualcomm WCN7850 / WCN7851';
    } else if (hasId('8086:272B')) {
        family = 'iwlwifi'; chipset = 'Intel BE200';
    } else if (has(/mt7995|mt7995av/)) {
        family = 'mt7996'; chipset = 'MediaTek MT7995 / MT7995AV';
    } else if (has(/mt7992|mt7991/)) {
        family = 'mt7992'; chipset = 'MediaTek MT7992 / MT7991';
    } else if (has(/mt7996/)) {
        family = 'mt7996'; chipset = 'MediaTek MT7996 / MT7996AV';
    } else if (has(/mt7927/)) {
        family = 'mt7925'; chipset = 'MediaTek MT7927';
    } else if (has(/mt7925/)) {
        family = 'mt7925'; chipset = 'MediaTek MT7925';
    } else if (has(/qcn9274/)) {
        family = 'ath12k'; chipset = 'Qualcomm QCN9274';
    } else if (has(/qcn6274/)) {
        family = 'ath12k'; chipset = 'Qualcomm QCN6274';
    } else if (has(/wcn7851/)) {
        family = 'ath12k'; chipset = 'Qualcomm WCN7851';
    } else if (has(/wcn7850/)) {
        family = 'ath12k'; chipset = 'Qualcomm WCN7850';
    } else if (has(/be200/)) {
        family = 'iwlwifi'; chipset = 'Intel BE200';
    } else if (has(/ath12k/)) {
        family = 'ath12k'; chipset = 'Qualcomm QCN9274 / QCN6274 / WCN7850 / WCN7851';
    } else if (has(/iwlwifi/)) {
        family = 'iwlwifi'; chipset = 'Intel Wi-Fi 7 (BE series)';
    } else if (driver && /^mt79(9|2)/i.test(driver)) {
        family = 'mt76'; chipset = 'MediaTek WiFi 7 (mt76)';
    } else if (driver && /^mt79/i.test(driver)) {
        family = 'mt76'; chipset = 'MediaTek WiFi 6/7 (mt76)';
    } else if (driver && /^ath12k/i.test(driver)) {
        family = 'ath12k'; chipset = 'Qualcomm ath12k WiFi 7';
    } else if (driver && /^ath11k/i.test(driver)) {
        family = 'ath11k'; chipset = 'Qualcomm ath11k WiFi 6E';
    } else if (driver && /^iwlwifi/i.test(driver)) {
        family = 'iwlwifi'; chipset = 'Intel iwlwifi';
    } else if (driver && /^brcm/i.test(driver)) {
        family = 'brcmfmac'; chipset = 'Broadcom brcmfmac';
    } else if (driver && /^mt76/i.test(driver)) {
        family = 'mt76'; chipset = 'MediaTek mt76';
    } else if (driver) {
        chipset = driver;
    }

    // Firmware version fallback from kernel log for drivers without debugfs fw_version.
    let fwFromLog = null;
    const wm = dm.match(/WM Firmware Version:\s*([^,\n]+)(?:,\s*Build Time:\s*(\d+))?/i);
    if (wm) fwFromLog = 'WM ' + wm[1].trim() + (wm[2] ? ' (build ' + wm[2] + ')' : '');
    else {
        const line = dm.split('\n').find(l => /firmware/i.test(l) &&
            /(ath12k|iwlwifi|mt79|wcn|qcn|version|WLAN\.rmi|fw_ver|api)/i.test(l));
        if (line) {
            const v = line.match(/(?:firmware|fw(?:\s*version)?)[^:]*:\s*([^\n]+)/i);
            fwFromLog = v ? v[1].trim() : line.trim();
            if (fwFromLog.length > 180) fwFromLog = fwFromLog.substring(0, 177) + '...';
        }
    }

    return {
        chipset,
        driver,
        drivers,
        family,
        pci_ids: pciIds,
        devices: hw.map(h => ({
            phy: h.phy, driver: h.driver,
            vendor: h.vendor, device: h.device,
            subsys_vendor: h.subsys_vendor, subsys_device: h.subsys_device
        })),
        fw_from_log: fwFromLog
    };
}

async function system_get_info() {
    const [fwRes, kernRes, skuRes, thermalRes, wifiTempRes, regRes, hwRes, dmesgRes] = await Promise.all([
        system.sysfs_fw_version(),
        system.sysfs_kernel_version(),
        system.sysfs_sku_disable(),
        system.sysfs_thermal(),
        system.sysfs_wifi_temp(),
        system.iw_reg(),
        system.sysfs_wifi_hardware(),
        system.system_dmesg_wifi()
    ]);

    let country = null;
    if (regRes.ok) {
        const m = (regRes.data.raw || '').match(/country\s+([A-Z]{2}):/i);
        if (m) country = m[1];
    }

    const hardware = hwRes.ok ? hwRes.data : [];
    const dmesg = dmesgRes.ok ? dmesgRes.data : '';
    const detected = detectWifiHardware(hardware, dmesg);

    return l2ok({
        fw_version:  fwRes.ok && fwRes.data ? fwRes.data : detected.fw_from_log,
        kernel:      kernRes.ok    ? kernRes.data     : null,
        sku_active:  toSkuActive(skuRes),
        thermal:     thermalRes.ok ? thermalRes.data  : null,
        wifi_temp:   wifiTempRes.ok ? wifiTempRes.data : null,
        country,
        chipset:     detected.chipset,
        driver:      detected.driver,
        drivers:     detected.drivers,
        family:      detected.family,
        pci_ids:     detected.pci_ids,
        hardware:    detected.devices
    });
}

// Tracks when system_apply was called (for elapsed_s in poll)
let _applyStartTime = null;

async function system_apply(type) {
    _applyStartTime = Date.now();
    const deadline  = Date.now() + 180000; // 3 minutes

    if (type === 'reboot') {
        const res = await system.system_reboot();
        return { ok: res.ok, timeout: false };
    }

    await system.system_wifi_restart();

    while (Date.now() < deadline) {
        const poll = await system_apply_poll();
        if (poll.ok && poll.data.ready) return { ok: true, timeout: false };
        await new Promise(r => setTimeout(r, 3000));
    }

    return { ok: false, timeout: true };
}

// Returns true when every non-disabled AP iface reports ENABLED and every non-disabled radio is up.
// STA ifaces are not checked (connection depends on upstream availability).
// iwRaw: raw string from iw_dev() — used to skip AP ifaces not visible in kernel
// (e.g. radio conflicts where a STA or MLO takes the radio, legacy AP can't come up)
async function system_all_up(iwRaw) {
    const [uciRes, ubusRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status()
    ]);
    if (!uciRes.ok) return false;

    const wData    = uciRes.data.wireless || {};
    const ubusData = ubusRes.ok ? ubusRes.data : {};
    const ifnameMap = buildIfnameMap(ubusData);

    // Build set of AP ifnames currently visible in iw dev
    const activeAPs = new Set();
    if (iwRaw) {
        const lines = iwRaw.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const im = lines[i].match(/^\s+Interface\s+(\S+)/);
            if (!im) continue;
            for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
                if (/^\s*phy#/.test(lines[j])) break;
                if (lines[j].includes('type AP') || lines[j].includes('MLD with links')) {
                    activeAPs.add(im[1]);
                    break;
                }
            }
        }
    }

    // All non-disabled radios must be up
    for (const [id, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-device') continue;
        if (uciBool(sec.disabled)) continue;
        if (!ubusData[id] || ubusData[id].up !== true) return false;
    }

    // All non-disabled AP ifaces visible in iw dev must be ENABLED
    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface') continue;
        if (uciBool(sec.disabled)) continue;
        if (sec.mode === 'sta') continue;

        const ifname = sec.ifname || ifnameMap[sid];
        // Anonymous sections (e.g. @wifi-iface[N]) use internal UCI names in ubus but
        // @-notation in uci -X output — the two don't match, so ifname can't be resolved
        // until netifd assigns one at runtime. Skip rather than blocking the poll forever.
        if (!ifname) continue;

        // Skip ifaces absent from iw dev — radio conflict, they can never come up
        if (activeAPs.size > 0 && !activeAPs.has(ifname)) continue;

        const hRes = await system.hostapd_ubus_stat(ifname);
        if (!hRes.ok || hRes.data.status !== 'ENABLED') return false;
    }

    return true;
}

async function system_apply_poll() {
    const elapsed_s = _applyStartTime
        ? Math.round((Date.now() - _applyStartTime) / 1000) : 0;

    const iwRes = await system.iw_dev();
    if (!iwRes.ok) return l2ok({ phase: 'resetting', elapsed_s, ready: false, all_up: false });

    const raw      = iwRes.data.raw || '';
    const hasAnyAP = raw.includes('type AP');
    const hasMld   = raw.includes('MLD with links');

    // Phase: UI feedback only — tracks visible progress
    let phase = 'resetting';
    if (hasAnyAP) {
        if (hasMld) {
            let phy = 'phy0';
            const pm = raw.match(/(phy\d+)\.\d+-ap/);
            if (pm) phy = pm[1];
            const hRes = await system.ubus_hostapd_legacy_status(phy, 0);
            phase = (hRes.ok && hRes.data.status === 'ENABLED') ? 'ready' : 'mld_setup';
        } else {
            phase = 'starting';
        }
    }

    // all_up: definitive — every visible AP iface must be ENABLED
    const all_up = hasAnyAP ? await system_all_up(raw) : false;

    return l2ok({ phase: all_up ? 'ready' : phase, elapsed_s, ready: all_up, all_up });
}

async function system_get_logs() {
    const res = await system.system_logs();
    return res.ok ? res.data : null;
}

async function system_clear_logs() {
    const res = await system.system_clear_logs();
    return res.ok ? l2ok(null) : l2err(res.error);
}

async function system_get_txpower_info(band) {
    const res = await system.sysfs_txpower_info(band);
    return res.ok ? res.data : null;
}

async function relayd_setup(uplink_net, local_net) {
    return system.relayd_setup(uplink_net, local_net);
}

async function relayd_remove() {
    return system.relayd_remove();
}

async function fw_wan_add_network(name) {
    return system.fw_wan_add_network(name);
}

async function repeater_fw_remove() {
    return system.fw_wan_remove_network('wwan');
}

async function relayd_get() {
    const res = await system.uci_read('network');
    if (!res.ok) return l2ok({ active: false, uplink_net: null });
    const nData = res.data.network || {};
    for (const sec of Object.values(nData)) {
        if (sec['.type'] === 'interface' && sec.proto === 'relay') {
            const nets = toArray(sec.network);
            return l2ok({ active: true, uplink_net: nets[0] || null });
        }
    }
    return l2ok({ active: false, uplink_net: null });
}

// --- mlo-steerd wrappers ---

async function steerd_get_status() {
    const res = await system.steerd_status();
    return res.ok ? l2ok(res.data) : l2err(res.error);
}

async function steerd_start() {
    const res = await system.steerd_start();
    return res.ok ? l2ok(null) : l2err(res.error);
}

async function steerd_stop() {
    const res = await system.steerd_stop();
    return res.ok ? l2ok(null) : l2err(res.error);
}

async function steerd_get_mode() {
    return system.steerd_get_mode();
}

async function steerd_set_mode(mode) {
    return system.steerd_set_mode(mode);
}

async function iw_survey_noise() {
    return system.iw_survey_noise();
}

async function hostapd_get_neg_ttlm(ifname, mac) {
    return system.hostapd_get_neg_ttlm(ifname, mac);
}

async function update_check() {
    return system.system_update_check();
}

async function update_install(currentVersion) {
    return system.system_update_install(currentVersion);
}

async function update_reinstall(currentVersion, allowDowngrade) {
    return system.system_update_reinstall(currentVersion, allowDowngrade);
}

// --- MODULE EXPORT ---

const Wireless = {
    // radio
    radio_ids, radio_is_6g, radio_get_all, radio_get, radio_set, radio_get_channels, system_set_txpower_mode,
    // iface
    iface_get_all, iface_get, iface_set, iface_add, iface_remove, iface_get_runtime,
    // mld
    mld_get_all, mld_get, mld_set, mld_add, mld_remove,
    // clients
    clients_get_all, clients_get_by_iface, clients_deauth,
    // mesh
    mesh_get_all,
    // uplink
    uplink_get_all, uplink_scan, uplink_scan_all, uplink_connect, uplink_disconnect, uplink_get_status,
    // system
    system_get_info, system_apply, system_apply_poll, system_all_up, system_get_logs, system_clear_logs, system_get_txpower_info,
    // relayd
    relayd_setup, relayd_remove, relayd_get, fw_wan_add_network, repeater_fw_remove,
    // passthrough
    iface_stats:      system.iface_stats,
    wireless_backup:  system.wireless_backup,
    wireless_restore: system.wireless_restore,
    update_check, update_install, update_reinstall,
    // steerd
    steerd_get_status, steerd_start, steerd_stop,
    steerd_get_mode, steerd_set_mode,
    iw_survey_noise, hostapd_get_neg_ttlm
};

return baseclass.extend(Wireless);
