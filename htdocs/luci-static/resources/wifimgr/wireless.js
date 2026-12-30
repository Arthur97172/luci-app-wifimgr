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
const WPA3_ENC  = new Set(['sae', 'owe', 'sae-mixed', 'sae-ext', 'sae-ext-mixed', 'sae-compat']);
const ENC_6G_OK = new Set(['sae', 'owe', 'sae-ext']);
const PMF_REQUIRED_ENC = new Set(['sae', 'owe', 'sae-ext']);
const PMF_MIXED_ENC = new Set(['sae-mixed', 'sae-ext-mixed', 'sae-compat']);
const PMF_ALLOWED_ENC = new Set([
    ...PMF_REQUIRED_ENC, ...PMF_MIXED_ENC, 'psk2', 'psk-mixed', 'wpa2', 'wpa-mixed'
]);
const FT_ENC = new Set([
    'psk2', 'psk-mixed', 'sae', 'sae-mixed', 'sae-ext', 'sae-ext-mixed',
    'sae-compat', 'wpa2', 'wpa-mixed'
]);
const GUEST_ENC = new Set([
    'psk2', 'psk-mixed', 'sae', 'sae-mixed', 'sae-ext', 'sae-ext-mixed', 'sae-compat'
]);
const ENC_ALLOWED = new Set([
    'none', 'owe', 'psk', 'psk2', 'psk-mixed', 'sae', 'sae-mixed', 'sae-ext',
    'sae-ext-mixed', 'sae-compat', 'wep', 'wpa', 'wpa2', 'wpa-mixed'
]);
const KEY_REQUIRED_ENC = new Set([
    'psk', 'psk2', 'psk-mixed', 'sae', 'sae-mixed', 'sae-ext', 'sae-ext-mixed',
    'sae-compat', 'wep', 'wpa', 'wpa2', 'wpa-mixed'
]);
const RADIO_FIELDS = new Set([
    'channel', 'htmode', 'disabled', 'country', 'txpower', 'sku_idx', 'noscan',
    'background_radar', 'lpi_psd', 'lpi_bcn_enhance', 'lpi_sku_idx',
    'he_twt_responder', 'legacy_rates', 'sr_enable', 'etxbfen', 'pp_mode', 'pp_bitmap',
    'beacon_int', 'rts', 'frag', 'cell_density'
]);
const FLAG_FIELDS = new Set([
    'disabled', 'noscan', 'background_radar', 'lpi_psd', 'lpi_bcn_enhance',
    'he_twt_responder', 'legacy_rates', 'sr_enable', 'etxbfen'
]);
const IFACE_NAME_RE = /^[A-Za-z0-9_]+$/;
const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

function utf8Bytes(str) {
    try { return new TextEncoder().encode(String(str)).length; }
    catch(e) { return unescape(encodeURIComponent(String(str))).length; }
}

function validateSsid(value, label) {
    label = label || 'SSID';
    if (typeof value !== 'string' || value.length === 0) return label + ' is required';
    if (value.indexOf('\0') >= 0) return label + ' contains invalid characters';
    if (utf8Bytes(value) > 32) return label + ' must be at most 32 bytes';
    return null;
}

function validateNetworkName(value) {
    if (typeof value !== 'string' || !IFACE_NAME_RE.test(value))
        return 'Network name may only contain letters, digits and underscore';
    if (value.length > 15) return 'Network name must be at most 15 characters';
    return null;
}

function validateBssid(value) {
    if (typeof value !== 'string' || !MAC_RE.test(value))
        return 'BSSID must be a MAC address like AA:BB:CC:DD:EE:FF';
    return null;
}

function validateEncryptionValue(enc) {
    if (enc === null || enc === undefined || enc === '') return null;
    if (!ENC_ALLOWED.has(String(enc))) return 'Unsupported encryption: ' + String(enc);
    return null;
}

function validateKey(enc, key) {
    if (!KEY_REQUIRED_ENC.has(enc)) return null;
    if (typeof key !== 'string' || key.length === 0) return 'Password is required for ' + enc;
    const len = utf8Bytes(key);
    if (enc === 'wep') {
        const okWep = (key.length === 5 || key.length === 13) && /^[\x20-\x7e]+$/.test(key) ||
            ((key.length === 10 || key.length === 26) && /^[0-9a-fA-F]+$/.test(key));
        return okWep ? null : 'WEP key must be 5/13 ASCII or 10/26 hex characters';
    }
    if (enc.indexOf('sae') === 0) {
        if (len < 8 || len > 63) return 'WPA3 password must be 8-63 characters';
        return null;
    }
    if ((len >= 8 && len <= 63) || /^[0-9a-fA-F]{64}$/.test(key)) return null;
    return 'WPA password must be 8-63 characters (or 64 hex digits)';
}

function normalizeUciFlag(v) {
    if (v === true || v === 1 || v === '1') return '1';
    if (v === false || v === 0 || v === '0') return '0';
    return null;
}

// Max fixed TX power requested for ath12k "eFuse max" mode. Standard mac80211
// has no SKU/eFuse bypass switch: fixed power is still clamped by regulatory
// and hardware limits, so request the highest UI/legal ceiling (30 dBm).
const ATH12K_EFUSE_MAX_DBM = '30';

function platformFromHardware(hardware) {
    const hw = Array.isArray(hardware) ? hardware : [];
    const drivers = hw.map(h => String(h.driver || '')).join(' ');
    if (/ath12k/i.test(drivers) || hw.some(h => /^17cb$/i.test(String(h.vendor || '')))) return 'ath12k';
    // MT7921/MT7922 use standard mac80211 txpower (no mt76 SKU/eFuse switch).
    if (/^mt792[12]/i.test(drivers)) return 'mt7921';
    if (/^(mt76|mt79)/i.test(drivers) || hw.some(h => /^14c3$/i.test(String(h.vendor || '')))) return 'mt76';
    return null;
}

function effectiveTxMode(sec, platform) {
    if (!sec) return 'regdb';
    if (sec.txpower_mode) return sec.txpower_mode;
    // Standard mac80211 (ath12k / mt7921): UCI txpower present → fixed dBm, absent → auto.
    if (platform === 'ath12k' || platform === 'mt7921')
        return sec.txpower !== undefined ? 'manual' : 'regdb';
    return sec.sku_idx === undefined ? 'efuse_max' : (sec.txpower !== undefined ? 'manual' : 'regdb');
}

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
    const [uciRes, ubusRes, skuRes, iwDevRes, noiseRes, hwRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status(),
        system.sysfs_sku_disable(),
        system.iw_dev(),
        system.iw_survey_noise(),
        system.sysfs_wifi_hardware()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData    = uciRes.data.wireless || {};
    const ubusData = ubusRes.ok ? ubusRes.data : {};
    const skuActive = toSkuActive(skuRes);
    const noiseByFreq = noiseRes.ok ? noiseRes.data : {};
    const platform = (hwRes.ok ? platformFromHardware(hwRes.data) : null) || (skuRes.ok ? 'mt76' : null);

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

        let ri = uciInt(sec.radio);
        if (ri === null) { const _m = String(id).match(/^(\d+)$/) || String(id).match(/radio(\d+)/); ri = _m ? parseInt(_m[1]) : null; }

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
        const phyName = system.phy_for_radio ? await system.phy_for_radio(id) : null;
        if (!legacyIf) {
            const ifIdx = (ri !== null && !isNaN(ri)) ? ri : 0;
            legacyIf = `${phyName || 'phy0'}.${ifIdx}-ap0`;
        }
        const phyRes = await system.iw_phy_info(id);
        const antCounts = phyRes.ok ? parseAntennaCountPerBand(phyRes.data.raw || '') : { '2g': null, '5g': null, '6g': null };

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
        const txMode = effectiveTxMode(sec, platform);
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
            txpower_mode:     txMode,
            lpi_psd:          sec.lpi_psd          !== undefined ? uciBool(sec.lpi_psd)          : null,
            lpi_bcn_enhance:  sec.lpi_bcn_enhance  !== undefined ? uciBool(sec.lpi_bcn_enhance)  : null,
            lpi_sku_idx:      sec.lpi_sku_idx      !== undefined ? uciInt(sec.lpi_sku_idx)        : null,
            he_twt_responder: sec.he_twt_responder !== undefined ? uciBool(sec.he_twt_responder) : null,
            legacy_rates:     sec.legacy_rates     !== undefined ? uciBool(sec.legacy_rates)     : null,
            sr_enable:        sec.sr_enable        !== undefined ? uciBool(sec.sr_enable)        : null,
            etxbfen:          sec.etxbfen          !== undefined ? uciBool(sec.etxbfen)          : null,
            pp_mode:          sec.pp_mode          !== undefined ? uciInt(sec.pp_mode)           : 0,
            pp_bitmap:        sec.pp_bitmap        !== undefined ? uciInt(sec.pp_bitmap)          : 0,
            beacon_int:       sec.beacon_int       !== undefined ? uciInt(sec.beacon_int)        : null,
            rts:              sec.rts              !== undefined ? uciInt(sec.rts)               : null,
            frag:             sec.frag             !== undefined ? uciInt(sec.frag)              : null,
            cell_density:     sec.cell_density     !== undefined ? uciInt(sec.cell_density)      : null,
            up:               ubusData[id] ? ubusData[id].up === true : false,
            primary_ifname:   legacyIf || null,
            ifnames:          radioIfnames,
            phy:              phyName || null,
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
    if (!params || typeof params !== 'object') return { ok: false, restartRequired: 'none', errors: ['Invalid parameters'], warnings };
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id))
        return { ok: false, restartRequired: 'none', errors: ['Invalid radio id'], warnings };

    const write = {};
    for (const [k, raw] of Object.entries(params)) {
        if (k === 'txantenna' || k === 'rxantenna' || k === 'txpower_mode') continue;
        if (!RADIO_FIELDS.has(k))
            return { ok: false, restartRequired: 'none', errors: ['Unsupported radio option: ' + k], warnings };
        const v = raw;
        if (FLAG_FIELDS.has(k)) {
            const n = normalizeUciFlag(v);
            if (n === null) return { ok: false, restartRequired: 'none', errors: ['Invalid boolean for ' + k], warnings };
            write[k] = n;
        } else if (k === 'channel') {
            if (v === 'auto') write[k] = 'auto';
            else if (/^[0-9]+$/.test(String(v)) && parseInt(v, 10) >= 1 && parseInt(v, 10) <= 233) write[k] = String(parseInt(v, 10));
            else return { ok: false, restartRequired: 'none', errors: ['Invalid channel'], warnings };
        } else if (k === 'htmode') {
            const h = String(v || '').toUpperCase();
            if (!/^(?:NOHT|(?:HT|VHT|HE|EHT)(?:20|40|80|160|320)(?:\+(?:40|80|160))?[+-]?)$/.test(h))
                return { ok: false, restartRequired: 'none', errors: ['Invalid channel width/mode'], warnings };
            write[k] = h;
        } else if (k === 'country') {
            if (!/^[A-Z0-9]{2}$/.test(String(v || '')))
                return { ok: false, restartRequired: 'none', errors: ['Invalid country code'], warnings };
            write[k] = String(v);
        } else if (k === 'beacon_int' || k === 'rts' || k === 'frag' || k === 'cell_density') {
            if (v === null || v === undefined || v === '') {
                write[k] = null;
            } else {
                const raw = String(v).trim();
                if (!/^[0-9]+$/.test(raw))
                    return { ok: false, restartRequired: 'none', errors: ['Invalid value for ' + k], warnings };
                const n = parseInt(raw, 10);
                const min = k === 'frag' ? 256 : k === 'beacon_int' ? 15 : 0;
                const max = k === 'beacon_int' ? 65535 : k === 'rts' ? 2347 : k === 'frag' ? 2346 : 3;
                if (n < min || n > max) {
                    const msg = k === 'beacon_int' ? 'Beacon interval must be between 15 and 65535'
                        : k === 'rts' ? 'RTS threshold must be between 0 and 2347'
                        : k === 'frag' ? 'Fragmentation threshold must be between 256 and 2346'
                        : 'Cell density must be 0, 1, 2 or 3';
                    return { ok: false, restartRequired: 'none', errors: [msg], warnings };
                }
                write[k] = String(n);
            }
        } else if (k === 'txpower' || k === 'sku_idx' || k === 'lpi_sku_idx' || k === 'pp_mode' || k === 'pp_bitmap') {
            if (v === null || v === undefined || v === '') {
                if (k === 'pp_mode' || k === 'pp_bitmap') write[k] = '0';
                else write[k] = null;
            } else if (/^[0-9]+$/.test(String(v))) {
                const n = parseInt(v, 10);
                const max = k === 'txpower' ? 63 : k === 'pp_mode' ? 2 : k === 'pp_bitmap' ? 65535 : 255;
                if (n < 0 || n > max)
                    return { ok: false, restartRequired: 'none', errors: ['Invalid value for ' + k], warnings };
                if (k === 'pp_mode' || k === 'pp_bitmap') write[k] = String(n);
                else write[k] = String(n);
            } else {
                return { ok: false, restartRequired: 'none', errors: ['Invalid value for ' + k], warnings };
            }
        }
    }
    if (!Object.keys(write).length)
        return { ok: false, restartRequired: 'none', errors: ['No changes supplied'], warnings };

    if (write.disabled === '1')
        warnings.push('Disabling radio changes MLD topology; re-enable requires power cycle');

    // Regular radio parameters (including country) apply via wifi reload;
    // re-enabling a disabled radio still needs a reboot.
    let restartRequired = 'wifi';
    if ('disabled' in write) {
        const curRes = await system.uci_read('wireless');
        const curSec = curRes.ok ? ((curRes.data.wireless || {})[id] || null) : null;
        if (curSec && uciBool(curSec.disabled) && !uciBool(write.disabled))
            restartRequired = 'reboot';
    }

    const wRes = await system.uci_write('wireless', id, write);
    if (!wRes.ok) return { ok: false, restartRequired: 'none', errors: ['uci_write failed'], warnings };

    return { ok: true, restartRequired, errors: [], warnings };
}

// System-wide TX power mode — writes the mode to all 3 radios simultaneously.
// MediaTek mt76:
//   regdb:     sku_idx='0' (driver applies country SKU table), clears txpower
//   efuse_max: sku_idx=null (driver skips SKU table → eFuse limits, ignores iw txpower), clears txpower
//   manual:    sku_idx='0' (required — driver only respects iw txpower cap when SKU table active),
//              preserves per-radio txpower (set via radio cards)
// Qualcomm ath12k (standard mac80211, no SKU/eFuse option):
//   regdb:     clears txpower → netifd/mac80211 runs `iw phy <phy> set txpower auto` (regdb limits)
//   efuse_max: sets txpower to 30 dBm → `iw phy <phy> set txpower fixed 3000` (max supported; driver still clamps)
//   manual:    preserves per-radio txpower dBm → `iw phy <phy> set txpower fixed <dBm*100>`
// MediaTek mt7921/mt7922 (standard mac80211 mt76, no SKU/eFuse switch):
//   regdb:     clears txpower → `iw phy <phy> set txpower auto` (regdb limits)
//   efuse_max: sets txpower to 30 dBm → `iw phy <phy> set txpower fixed 3000` (max supported; driver still clamps)
//   manual:    preserves per-radio txpower dBm → `iw phy <phy> set txpower fixed <dBm*100>`
async function system_set_txpower_mode(mode) {
    if (!['regdb', 'efuse_max', 'manual'].includes(mode))
        return { ok: false, restartRequired: 'none', errors: ['Invalid TX power mode'] };
    const errors = [];
    const ids = await radio_ids();
    const uciRes = await system.uci_read('wireless');
    const wData = uciRes.ok ? (uciRes.data.wireless || {}) : {};
    const hwRes = await system.sysfs_wifi_hardware();
    const platform = hwRes.ok ? platformFromHardware(hwRes.data) : null;
    const isMt7921 = platform === 'mt7921';
    const isStdTx = platform === 'ath12k' || isMt7921;
    const touched = [];
    for (const rid of ids) {
        const prev = wData[rid] ? (isStdTx ? {
            txpower_mode: wData[rid].txpower_mode ?? null,
            txpower: wData[rid].txpower ?? null
        } : {
            txpower_mode: wData[rid].txpower_mode ?? null,
            sku_idx: wData[rid].sku_idx ?? null,
            txpower: wData[rid].txpower ?? null,
            lpi_sku_idx: wData[rid].lpi_sku_idx ?? null
        }) : null;
        const write = { txpower_mode: mode };
        if (isStdTx) {
            if (mode === 'regdb') {
                write.txpower = null;
            } else if (mode === 'efuse_max') {
                write.txpower = ATH12K_EFUSE_MAX_DBM;
            }
            // manual: preserve each radio's existing txpower dBm value.
        } else if (mode === 'efuse_max') {
            write.sku_idx = null;
            write.txpower = null;
            write.lpi_sku_idx = null;
        } else {
            write.sku_idx = '0';
            if (mode !== 'manual') {
                write.txpower = null;
                write.lpi_sku_idx = null;
            }
        }
        const res = await system.uci_write('wireless', rid, write);
        if (!res.ok) {
            errors.push('uci_write failed: ' + rid);
            // Roll back previously updated radios to keep all bands consistent.
            for (const t of touched.reverse()) {
                if (!t.prev) continue;
                const r = {};
                for (const [k, v] of Object.entries(t.prev)) r[k] = v;
                await system.uci_write('wireless', t.rid, r);
            }
            break;
        }
        touched.push({ rid, prev });
    }
    if (errors.length) return { ok: false, restartRequired: 'none', errors };
    return { ok: true, restartRequired: isMt7921 ? 'wifi' : 'reboot', errors: [] };
}

// Apply the Global Settings card in one atomic UCI pass: country and/or TX
// power mode across all radios, plus optional per-radio manual dBm changes.
// Returns the combined restart requirement (reboot > wifi > none).
async function system_apply_global_settings(opts) {
    opts = opts || {};
    const countryChanged = !!opts.countryChanged;
    const modeChanged = !!opts.modeChanged;
    const country = opts.country;
    const mode = opts.mode;
    const changes = Array.isArray(opts.txpowerChanges) ? opts.txpowerChanges : [];
    const errors = [], warnings = [];

    if (!countryChanged && !modeChanged && !changes.length)
        return { ok: true, restartRequired: 'none', errors: [], warnings };
    if (modeChanged && !['regdb', 'efuse_max', 'manual'].includes(mode))
        return { ok: false, restartRequired: 'none', errors: ['Invalid TX power mode'], warnings };
    if (countryChanged && !/^[A-Z0-9]{2}$/.test(String(country || '')))
        return { ok: false, restartRequired: 'none', errors: ['Invalid country code'], warnings };

    const applyPowers = mode === 'manual' ? changes : [];
    const powerByRid = {};
    for (const ch of applyPowers) {
        const raw = ch && ch.value != null ? String(ch.value).trim() : '';
        if (raw !== '' && (!/^[0-9]+$/.test(raw) || parseInt(raw, 10) < 0 || parseInt(raw, 10) > 63))
            return { ok: false, restartRequired: 'none', errors: ['Invalid TX power for ' + (ch && ch.rid)], warnings };
        if (ch && ch.rid)
            powerByRid[ch.rid] = raw === '' ? null : String(parseInt(raw, 10));
    }

    const ids = await radio_ids();
    const uciRes = await system.uci_read('wireless');
    const wData = uciRes.ok ? (uciRes.data.wireless || {}) : {};
    let isMt7921 = false, isStdTx = false;
    if (modeChanged) {
        const hwRes = await system.sysfs_wifi_hardware();
        const platform = hwRes.ok ? platformFromHardware(hwRes.data) : null;
        isMt7921 = platform === 'mt7921';
        isStdTx = platform === 'ath12k' || isMt7921;
    }

    const touched = [];
    for (const rid of ids) {
        const sec = wData[rid] || {};
        const write = {};
        if (countryChanged) write.country = country;
        if (modeChanged) {
            write.txpower_mode = mode;
            if (isStdTx) {
                if (mode === 'regdb') write.txpower = null;
                else if (mode === 'efuse_max') write.txpower = ATH12K_EFUSE_MAX_DBM;
            } else if (mode === 'efuse_max') {
                write.sku_idx = null;
                write.txpower = null;
                write.lpi_sku_idx = null;
            } else {
                write.sku_idx = '0';
                if (mode !== 'manual') {
                    write.txpower = null;
                    write.lpi_sku_idx = null;
                }
            }
        }
        if (Object.prototype.hasOwnProperty.call(powerByRid, rid))
            write.txpower = powerByRid[rid];
        if (!Object.keys(write).length) continue;

        const prev = {};
        Object.keys(write).forEach(function(k) { prev[k] = sec[k] ?? null; });
        const res = await system.uci_write('wireless', rid, write);
        if (!res.ok) {
            errors.push('uci_write failed: ' + rid);
            for (const t of touched.reverse())
                await system.uci_write('wireless', t.rid, t.prev);
            break;
        }
        touched.push({ rid, prev });
    }
    if (errors.length) return { ok: false, restartRequired: 'none', errors, warnings };

    let restartRequired = 'none';
    function mergeRestart(next) {
        const rank = { none: 0, wifi: 1, reboot: 2 };
        if (rank[next] > rank[restartRequired]) restartRequired = next;
    }
    if (countryChanged) mergeRestart('wifi');
    if (modeChanged) mergeRestart(isMt7921 ? 'wifi' : 'reboot');
    // Preserve existing behavior for per-radio manual TX changes without a mode change.
    if (applyPowers.length && !modeChanged) mergeRestart('reboot');
    return { ok: true, restartRequired, errors: [], warnings };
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
        const disabled = uciBool(sec.disabled);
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
        }

        ifaces.push({
            sid,
            device,
            mode,
            mlo:        uciBool(sec.mlo),
            wds:        sec.wds === '1',
            repeater:   sec.repeater === '1',
            disabled,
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
            ieee80211w:  sec.ieee80211w !== undefined ? String(sec.ieee80211w) : null,
            ieee80211r:  uciBool(sec.ieee80211r),
            mobility_domain: sec.mobility_domain || null,
            ft_over_ds:  sec.ft_over_ds !== undefined ? uciBool(sec.ft_over_ds) : null,
            ieee80211k:  uciBool(sec.ieee80211k),
            bss_transition: uciBool(sec.bss_transition),
            dtim_period: sec.dtim_period !== undefined ? uciInt(sec.dtim_period) : null,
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

async function findDuplicateSsid(ssid, excludeSid, mode) {
    if (!ssid || mode === 'sta' || mode === 'monitor') return null;
    const res = await system.uci_read('wireless');
    if (!res.ok) return null;
    for (const [sid, sec] of Object.entries(res.data.wireless || {})) {
        if (sid === excludeSid || sec['.type'] !== 'wifi-iface') continue;
        const m = sec.mode || 'ap';
        if (m === 'sta' || m === 'monitor') continue;
        if ((sec.ssid || sec.mesh_id) === ssid) return sid;
    }
    return null;
}

function normalizeIfaceWrite(write) {
    for (const k of ['disabled', 'hidden', 'isolate', 'wds', 'mlo', 'mesh_fwding', 'repeater', 'eml_disable',
                     'ieee80211r', 'ft_over_ds', 'ieee80211k', 'bss_transition']) {
        if (k in write) {
            const n = normalizeUciFlag(write[k]);
            if (n === null) return { error: 'Invalid boolean for ' + k };
            write[k] = n;
        }
    }
    return {};
}

// Validate 802.11w PMF and 802.11r/k/v roaming fields shared by iface/mld writes.
function validateRoamingWrite(write, enc, errors) {
    if ('ieee80211w' in write) {
        const pmf = String(write.ieee80211w);
        if (!/^[012]$/.test(pmf)) {
            errors.push('PMF must be 0, 1 or 2');
        } else if (PMF_REQUIRED_ENC.has(enc) && pmf !== '2') {
            errors.push('WPA3 requires PMF (ieee80211w=2)');
        } else if (PMF_MIXED_ENC.has(enc) && pmf === '0') {
            errors.push('WPA3 mixed mode requires PMF enabled');
        } else if (!PMF_ALLOWED_ENC.has(enc) && pmf !== '0') {
            errors.push('PMF requires WPA2 or WPA3 encryption');
        } else {
            write.ieee80211w = pmf;
        }
    }
    if ('mobility_domain' in write) {
        if (write.mobility_domain === null || write.mobility_domain === '') {
            write.mobility_domain = null;
        } else {
            const md = String(write.mobility_domain).trim();
            if (!/^[0-9a-fA-F]{4}$/.test(md)) errors.push('Mobility domain must be 4 hex digits');
            else write.mobility_domain = md.toLowerCase();
        }
    }
    if ('ieee80211r' in write && uciBool(write.ieee80211r) && !FT_ENC.has(enc)) {
        errors.push('802.11r requires WPA2 or WPA3 encryption');
    }
}

// Validate per-interface DTIM period (hostapd BSS option).
function validateDtimWrite(write, errors) {
    if ('dtim_period' in write) {
        if (write.dtim_period === null || write.dtim_period === '') {
            write.dtim_period = null;
        } else {
            const raw = String(write.dtim_period).trim();
            if (!/^[0-9]+$/.test(raw) || parseInt(raw, 10) < 1 || parseInt(raw, 10) > 255)
                errors.push('DTIM period must be between 1 and 255');
            else write.dtim_period = String(parseInt(raw, 10));
        }
    }
}

async function iface_set(sid, params) {
    const errors = [], warnings = [];
    if (!params || typeof params !== 'object') return { ok: false, errors: ['Invalid parameters'], warnings };
    const write = Object.assign({}, params);
    const nerr = normalizeIfaceWrite(write).error;
    if (nerr) return { ok: false, errors: [nerr], warnings };

    const ifaceRes = await iface_get(sid);
    if (!ifaceRes.ok) return { ok: false, errors: ['Interface not found'], warnings };
    const cur = ifaceRes.data;
    const device = cur.device || [];
    const devList = Array.isArray(device) ? device : [device].filter(Boolean);
    const wCfgRes = await system.uci_read('wireless');
    const wCfg = wCfgRes.ok ? (wCfgRes.data.wireless || {}) : {};
    const curSec = wCfg[sid] || {};
    const has6G = devList.some(rid => inferRadioBand(wCfg[rid], rid) === '6g');
    const enc = write.encryption || cur.encryption;
    const mode = cur.mode || 'ap';

    if ('encryption' in write) {
        const e = validateEncryptionValue(write.encryption);
        if (e) errors.push(e);
    }
    if ('ssid' in write) {
        const e = validateSsid(write.ssid, 'SSID');
        if (e) errors.push(e);
    }
    if ('mesh_id' in write) {
        const e = validateSsid(write.mesh_id, 'Mesh ID');
        if (e) errors.push(e);
    }
    if ('network' in write) {
        if (write.network === null || write.network === '') write.network = null;
        else { const e = validateNetworkName(write.network); if (e) errors.push(e); }
    }
    if ('bssid' in write) {
        if (write.bssid === null || write.bssid === '') write.bssid = null;
        else { const e = validateBssid(write.bssid); if (e) errors.push(e); }
    }
    if ('key' in write) {
        if (write.key === null || write.key === '') {
            if (KEY_REQUIRED_ENC.has(enc)) errors.push('Password is required for ' + enc);
            else write.key = null;
        } else {
            const e = validateKey(enc, write.key);
            if (e) errors.push(e);
        }
    } else if ('encryption' in write && KEY_REQUIRED_ENC.has(enc)) {
        const e = validateKey(enc, cur.key || '');
        if (e) errors.push(e);
    }
    if ('maxassoc' in write) {
        if (write.maxassoc === null || write.maxassoc === '') write.maxassoc = null;
        else if (!/^[0-9]+$/.test(String(write.maxassoc)) || parseInt(write.maxassoc, 10) < 1 || parseInt(write.maxassoc, 10) > 1024)
            errors.push('Max stations must be a number between 1 and 1024');
        else write.maxassoc = String(parseInt(write.maxassoc, 10));
    }

    // Validation: 6G → sae/owe only
    if (has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('6 GHz interface requires sae or owe encryption');
    // Validation: MLD with 6G → sae/owe only
    if (cur.mlo && has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('MLD with 6 GHz link requires sae or owe encryption');

    const effSsid = ('mesh_id' in write) ? write.mesh_id : (('ssid' in write) ? write.ssid : (cur.ssid || null));
    if (mode !== 'sta' && effSsid) {
        const dup = await findDuplicateSsid(effSsid, sid, mode);
        if (dup) errors.push('SSID "' + effSsid + '" already exists');
    }

    if ('mlo' in write)
        warnings.push('MLD MAC will change; connected clients will be disconnected');

    validateDtimWrite(write, errors);
    validateRoamingWrite(write, enc, errors);

    if (errors.length) return { ok: false, errors, warnings };

    // Silent fix: WPA3 requires ieee80211w=2; 6 GHz SAE requires sae_pwe=2 (H2E)
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (enc && !PMF_ALLOWED_ENC.has(enc) && !('ieee80211w' in write) &&
        curSec.ieee80211w !== undefined && String(curSec.ieee80211w) !== '0')
        write.ieee80211w = '0';
    if (enc && enc.indexOf('sae') === 0 && has6G && !('sae_pwe' in write))
        write.sae_pwe = '2';

    if (!Object.keys(write).length) return { ok: true, errors: [], warnings };
    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) return { ok: false, errors: ['uci_write failed: ' + (wRes.error || 'unknown')], warnings };
    return { ok: true, errors: [], warnings };
}

// Enable/disable a single wifi-iface (including MLD sections).
async function iface_set_enabled(sid, enabled) {
    const warnings = [];
    if (typeof sid !== 'string' || !/^[A-Za-z0-9_-]+$/.test(sid) || typeof enabled !== 'boolean')
        return { ok: false, restartRequired: 'none', errors: ['Invalid parameters'], warnings };
    const cfgRes = await system.uci_read('wireless');
    if (!cfgRes.ok) return { ok: false, restartRequired: 'none', errors: ['uci_read failed'], warnings };
    const cfg = cfgRes.data.wireless || {};
    const sec = cfg[sid];
    if (!sec || sec['.type'] !== 'wifi-iface')
        return { ok: false, restartRequired: 'none', errors: ['Interface not found'], warnings };

    const isMld = uciBool(sec.mlo);
    const value = enabled ? '0' : '1';
    const wRes = await system.uci_write('wireless', sid, { disabled: value });
    if (!wRes.ok)
        return { ok: false, restartRequired: 'none', errors: ['uci_write failed: ' + (wRes.error || 'unknown')], warnings };

    // Reloading WiFi with an MLD (or an interface on a radio that belongs to an
    // MLD) is unsafe on some drivers; schedule a reboot in those cases instead.
    let restartRequired = isMld ? 'reboot' : 'wifi';
    if (restartRequired === 'wifi') {
        const devs = toArray(sec.device);
        for (const [otherSid, other] of Object.entries(cfg)) {
            if (otherSid === sid || other['.type'] !== 'wifi-iface' || !uciBool(other.mlo)) continue;
            const otherDevs = toArray(other.device);
            if (otherDevs.some(rid => devs.indexOf(rid) >= 0)) { restartRequired = 'reboot'; break; }
        }
    }
    if (!enabled) warnings.push('Connected clients will be disconnected');
    return { ok: true, restartRequired, disabled: !enabled, errors: [], warnings };
}

async function iface_add(radio_id, mode, params) {
    const errors = [], warnings = [];
    if (typeof radio_id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(radio_id))
        return { ok: false, sid: null, errors: ['Invalid radio id'] };
    if (!['ap', 'sta', 'mesh', 'adhoc', 'monitor'].includes(mode))
        return { ok: false, sid: null, errors: ['Unsupported interface mode'] };
    if (!params || typeof params !== 'object')
        return { ok: false, sid: null, errors: ['Invalid parameters'] };
    const write = Object.assign({}, params, { device: radio_id, mode });
    const nerr = normalizeIfaceWrite(write).error;
    if (nerr) return { ok: false, sid: null, errors: [nerr] };

    const cfgRes = await system.uci_read('wireless');
    if (!cfgRes.ok) return { ok: false, sid: null, errors: ['uci_read failed'] };
    const cfgData = cfgRes.data.wireless || {};
    if (!cfgData[radio_id] || cfgData[radio_id]['.type'] !== 'wifi-device')
        return { ok: false, sid: null, errors: ['Radio not found: ' + radio_id] };
    const has6G = inferRadioBand(cfgData[radio_id], radio_id) === '6g';

    if (mode !== 'monitor') {
        const idKey = mode === 'mesh' ? 'mesh_id' : 'ssid';
        if (write[idKey] === undefined && mode === 'mesh' && write.ssid !== undefined) {
            write.mesh_id = write.ssid; delete write.ssid;
        }
        const ssidVal = write[mode === 'mesh' ? 'mesh_id' : 'ssid'];
        const se = validateSsid(ssidVal || '', mode === 'mesh' ? 'Mesh ID' : 'SSID');
        if (se) errors.push(se);
        else {
            const dup = await findDuplicateSsid(ssidVal, null, mode);
            if (dup) errors.push('SSID "' + ssidVal + '" already exists');
        }
    }
    if (write.encryption !== undefined) {
        const e = validateEncryptionValue(write.encryption); if (e) errors.push(e);
    }
    if ('network' in write) {
        if (write.network === null || write.network === '') delete write.network;
        else { const e = validateNetworkName(write.network); if (e) errors.push(e); }
    }
    if ('bssid' in write) {
        if (write.bssid === null || write.bssid === '') delete write.bssid;
        else { const e = validateBssid(write.bssid); if (e) errors.push(e); }
    }
    if ('key' in write) {
        const enc = write.encryption || '';
        if (write.key === null || write.key === '') {
            if (KEY_REQUIRED_ENC.has(enc)) errors.push('Password is required for ' + enc);
            else delete write.key;
        } else {
            const e = validateKey(enc, write.key); if (e) errors.push(e);
        }
    }
    const enc = write.encryption;
    if (has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('6 GHz interface requires sae or owe encryption');
    validateDtimWrite(write, errors);
    validateRoamingWrite(write, enc || '', errors);
    if (errors.length) return { ok: false, sid: null, errors };

    // WPA3 requires ieee80211w=2; 6 GHz SAE requires sae_pwe=2 (H2E)
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (enc && enc.indexOf('sae') === 0 && has6G && !('sae_pwe' in write))
        write.sae_pwe = '2';
    if (has6G && !('mbo' in write))
        write.mbo = '1';
    if (has6G && !('assocresp_elements' in write))
        write.assocresp_elements = 'dd07000ce700000000';

    if (mode === 'sta' && !write.network) write.network = 'wwan';
    if (mode === 'sta') {
        const ne = validateNetworkName(write.network);
        if (ne) return { ok: false, sid: null, errors: [ne] };
    }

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
        const netRes = await system.uci_ensure_network_iface(write.network);
        if (!netRes.ok) {
            await system.uci_delete('wireless', sid);
            return { ok: false, sid: null, errors: ['Failed to configure network interface "' + write.network + '"'] };
        }
    }

    // On 6G, push any MLO section to end so wizard AP becomes non-tx BSS #1
    // (non-tx #2 is rejected by iOS; non-tx #1 works)
    if (has6G) {
        const cfg2Res = await system.uci_read('wireless');
        const cfg2 = cfg2Res.ok ? (cfg2Res.data.wireless || {}) : {};
        for (const [secId, sec] of Object.entries(cfg2)) {
            const secDevs = Array.isArray(sec.device) ? sec.device : [sec.device];
            if (sec['.type'] === 'wifi-iface' && uciBool(sec.mlo) &&
                secDevs.some(rid => inferRadioBand(cfg2[rid], rid) === '6g')) {
                const rres = await system.uci_reorder('wireless', secId, 99);
                if (!rres.ok) warnings.push('Could not reorder MLD section');
            }
        }
    }

    return { ok: true, sid, errors: [], warnings };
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
        const disabled = uciBool(sec.disabled);

        // MLD-level stat + IP (AP only — STA uses wpa_supplicant, not hostapd)
        let statData = {}, ip_address = null;
        if (ifname && !isSta && !disabled) {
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
        if (disabled) {
            // Disabled MLD has no active links.
        } else if (isSta && ifname) {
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
            disabled,
            mode:               sec.mode               || 'ap',
            ssid:               sec.ssid               || null,
            encryption:         sec.encryption         || 'none',
            key:                sec.key                || null,
            network:            sec.network            || null,
            ip_address,
            isolate:            uciBool(sec.isolate),
            ieee80211w:         sec.ieee80211w !== undefined ? String(sec.ieee80211w) : null,
            ieee80211r:         uciBool(sec.ieee80211r),
            mobility_domain:    sec.mobility_domain || null,
            ft_over_ds:         sec.ft_over_ds !== undefined ? uciBool(sec.ft_over_ds) : null,
            ieee80211k:         uciBool(sec.ieee80211k),
            bss_transition:     uciBool(sec.bss_transition),
            dtim_period:        sec.dtim_period !== undefined ? uciInt(sec.dtim_period) : null,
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
    const errors = [], warnings = [];
    if (!params || typeof params !== 'object') return { ok: false, errors: ['Invalid parameters'] };
    const write = Object.assign({}, params);
    const nerr = normalizeIfaceWrite(write).error;
    if (nerr) return { ok: false, errors: [nerr] };

    const cur = await mld_get(sid);
    if (!cur.ok) return { ok: false, errors: ['MLD not found'] };
    const mld = cur.data;
    const radios = mld.radios || [];
    const isSta  = mld.mode === 'sta';
    const enc = write.encryption || mld.encryption;

    if ('encryption' in write) {
        const e = validateEncryptionValue(write.encryption); if (e) errors.push(e);
    }
    if ('ssid' in write) {
        const e = validateSsid(write.ssid, 'SSID'); if (e) errors.push(e);
    }
    if ('network' in write) {
        if (write.network === null || write.network === '') write.network = null;
        else { const e = validateNetworkName(write.network); if (e) errors.push(e); }
    }
    if ('key' in write) {
        if (write.key === null || write.key === '') {
            if (KEY_REQUIRED_ENC.has(enc)) errors.push('Password is required for ' + enc);
            else write.key = null;
        } else {
            const e = validateKey(enc, write.key); if (e) errors.push(e);
        }
    } else if ('encryption' in write && KEY_REQUIRED_ENC.has(enc)) {
        const e = validateKey(enc, mld.key || ''); if (e) errors.push(e);
    }

    // 6G enc restriction applies to AP only (beacon); STA connects to whatever the AP offers
    const wCfgRes = await system.uci_read('wireless');
    const wCfg = wCfgRes.ok ? (wCfgRes.data.wireless || {}) : {};
    const curSec = wCfg[sid] || {};
    const has6G = radios.some(rid => inferRadioBand(wCfg[rid], rid) === '6g');
    if (!isSta && has6G && enc && !ENC_6G_OK.has(enc))
        errors.push('MLD with 6 GHz link requires sae or owe encryption');
    validateDtimWrite(write, errors);
    validateRoamingWrite(write, enc || '', errors);

    if (!isSta) {
        const effSsid = ('ssid' in write) ? write.ssid : mld.ssid;
        if (effSsid) {
            const dup = await findDuplicateSsid(effSsid, sid, mld.mode || 'ap');
            if (dup) errors.push('SSID "' + effSsid + '" already exists');
        }
    }
    if (errors.length) return { ok: false, errors, warnings };

    // Silent fix: WPA3 requires ieee80211w=2; 6G SAE requires sae_pwe=2 (H2E)
    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (enc && !PMF_ALLOWED_ENC.has(enc) && !('ieee80211w' in write) &&
        curSec.ieee80211w !== undefined && String(curSec.ieee80211w) !== '0')
        write.ieee80211w = '0';
    if (enc && enc.indexOf('sae') === 0 && has6G && !('sae_pwe' in write))
        write.sae_pwe = '2';

    if (!Object.keys(write).length) return { ok: true, errors: [], warnings };
    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) return { ok: false, errors: ['uci_write failed: ' + (wRes.error || 'unknown')], warnings };
    return { ok: true, errors: [], warnings };
}

async function mld_add(radio_ids, params) {
    const errors = [];
    if (!Array.isArray(radio_ids) || radio_ids.length < 2) {
        errors.push('MLD requires at least 2 radios');
        return { ok: false, sid: null, errors };
    }
    if (new Set(radio_ids).size !== radio_ids.length)
        return { ok: false, sid: null, errors: ['Duplicate radios selected'] };
    if (!params || typeof params !== 'object')
        return { ok: false, sid: null, errors: ['Invalid parameters'] };
    const write = Object.assign({}, params, { mlo: '1', mode: 'ap' });
    delete write.device;
    const nerr = normalizeIfaceWrite(write).error;
    if (nerr) return { ok: false, sid: null, errors: [nerr] };

    const mldCfgRes = await system.uci_read('wireless');
    if (!mldCfgRes.ok) return { ok: false, sid: null, errors: ['uci_read failed'] };
    const mldCfg = mldCfgRes.data.wireless || {};
    for (const rid of radio_ids) {
        if (typeof rid !== 'string' || !mldCfg[rid] || mldCfg[rid]['.type'] !== 'wifi-device')
            return { ok: false, sid: null, errors: ['Radio not found: ' + String(rid)] };
    }
    const se = validateSsid(write.ssid || '', 'SSID'); if (se) errors.push(se);
    if (write.encryption !== undefined) {
        const e = validateEncryptionValue(write.encryption); if (e) errors.push(e);
    }
    const enc = write.encryption;
    if ('key' in write) {
        if (write.key === null || write.key === '') {
            if (KEY_REQUIRED_ENC.has(enc || '')) errors.push('Password is required for ' + enc);
            else delete write.key;
        } else {
            const e = validateKey(enc || '', write.key); if (e) errors.push(e);
        }
    }
    if (write.network !== undefined) {
        if (write.network === null || write.network === '') delete write.network;
        else { const e = validateNetworkName(write.network); if (e) errors.push(e); }
    }
    if (write.ssid) {
        const dup = await findDuplicateSsid(write.ssid, null, 'ap');
        if (dup) errors.push('SSID "' + write.ssid + '" already exists');
    }
    const has6G = radio_ids.some(rid => inferRadioBand(mldCfg[rid], rid) === '6g');
    if (has6G && enc && !ENC_6G_OK.has(enc)) {
        errors.push('MLD with 6 GHz link requires sae or owe encryption');
    }
    validateDtimWrite(write, errors);
    validateRoamingWrite(write, enc || '', errors);
    if (errors.length) return { ok: false, sid: null, errors };

    if (enc && WPA3_ENC.has(enc) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (enc && enc.indexOf('sae') === 0 && has6G && !('sae_pwe' in write))
        write.sae_pwe = '2';

    const addRes = await system.uci_add('wireless', 'wifi-iface');
    if (!addRes.ok) return { ok: false, sid: null, errors: ['uci_add failed'] };
    const sid = addRes.data.section;

    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) {
        await system.uci_delete('wireless', sid);
        return { ok: false, sid: null, errors: ['uci_write failed: ' + (wRes.error || 'unknown')] };
    }

    for (const rid of radio_ids) {
        const lRes = await system.uci_list_add('wireless', sid, 'device', rid);
        if (!lRes.ok) {
            await system.uci_delete('wireless', sid);
            return { ok: false, sid: null, errors: [`uci_list_add failed for ${rid}`] };
        }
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

function parseByteCount(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = parseInt(String(v).trim(), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
}

async function clients_get_all() {
    const [devRes, netInfoRes] = await Promise.all([
        system.iw_dev(),
        system.client_network_info ? system.client_network_info().catch(() => ({ ok: false })) : Promise.resolve({ ok: false })
    ]);
    if (!devRes.ok) return l2err('iw_dev failed');
    const netInfo = (netInfoRes && netInfoRes.ok && netInfoRes.data) ? netInfoRes.data : {};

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
                    rx_bitrate: ldata['rx bitrate'] || null,
                    tx_bytes:   parseByteCount(ldata['tx bytes']),
                    rx_bytes:   parseByteCount(ldata['rx bytes'])
                }));

                // Cumulative per-station traffic. For MLD, top-level counters can
                // be absent or zero on some drivers, so fall back to per-link sums.
                let txBytes = parseByteCount(sta['tx bytes']);
                let rxBytes = parseByteCount(sta['rx bytes']);
                let linkTx = 0, linkRx = 0, linkHasBytes = false;
                for (const ldata of Object.values(sta.links || {})) {
                    const lt = parseByteCount(ldata['tx bytes']);
                    const lr = parseByteCount(ldata['rx bytes']);
                    if (lt !== null) { linkTx += lt; linkHasBytes = true; }
                    if (lr !== null) { linkRx += lr; linkHasBytes = true; }
                }
                if (linkHasBytes) {
                    if ((txBytes === null || txBytes === 0) && linkTx > 0) txBytes = linkTx;
                    if ((rxBytes === null || rxBytes === 0) && linkRx > 0) rxBytes = linkRx;
                }

                // Resolve IP / hostname via DHCP lease or ARP, including link MACs for MLO.
                let net = netInfo[mac] || null;
                if (!net && links.length) {
                    for (const lk of links) {
                        const lm = String(lk.mac || '').toLowerCase();
                        if (lm && netInfo[lm]) { net = netInfo[lm]; break; }
                    }
                }

                // Ubus rate is in bit/s (e.g. 7220000); format like iw bitrate strings.
                function rateToBitrate(v) {
                    if (!v || isNaN(parseInt(v))) return null;
                    return (parseInt(v) / 1e6).toFixed(1) + ' MBit/s';
                }
                const ubRate = sf.rate || {};
                const txBitrate = sta['tx bitrate'] || rateToBitrate(ubRate.tx);
                const rxBitrate = sta['rx bitrate'] || rateToBitrate(ubRate.rx);

                const capData = Object.assign({}, sta._ubus || {}, sf, sta);
                clients.push({
                    mac:            sta.mac,
                    ifname:         sta.iface || ifname,
                    is_mld:         links.length > 0,
                    flags:          extractClientFlags(capData),
                    roaming:        extractClientRoaming(capData),
                    signal,
                    tx_bitrate:     txBitrate,
                    rx_bitrate:     rxBitrate,
                    connected_time: sta['connected time'] ? parseInt(sta['connected time'])
                        : (sf['connected time'] ? parseInt(sf['connected time']) : null),
                    max_simul_links: sf && sf['max_simul_links'] ? parseInt(sf['max_simul_links']) : null,
                    ip_address:     net && net.ip ? net.ip : null,
                    hostname:       net && net.hostname ? net.hostname : null,
                    tx_bytes:       txBytes,
                    rx_bytes:       rxBytes,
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
        const disabled = uciBool(sec.disabled);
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

function parseCapabilityBytes(v) {
    if (Array.isArray(v))
        return v.map(x => parseInt(x, 10)).filter(x => !isNaN(x) && x >= 0 && x <= 255);
    if (typeof v === 'number' && !isNaN(v)) return [v];
    if (typeof v !== 'string') return [];
    const s = v.trim();
    if (!s) return [];
    if (/^0x[0-9a-f]+$/i.test(s) || (/^[0-9a-f]+$/i.test(s) && /[a-f]/i.test(s))) {
        const hex = s.replace(/^0x/i, '');
        const out = [];
        for (let i = 0; i + 1 < hex.length; i += 2)
            out.push(parseInt(hex.substring(i, i + 2), 16));
        return out;
    }
    return s.split(/[\s,]+/).map(x => parseInt(x, 10))
        .filter(x => !isNaN(x) && x >= 0 && x <= 255);
}

function extractClientRoaming(staData) {
    if (!staData) return null;
    const sec = staData.security && typeof staData.security === 'object' ? staData.security : {};
    const akmRaw = sec.akm;
    const akm = Array.isArray(akmRaw) ? akmRaw.join(' ') : String(akmRaw || '');
    const ext = parseCapabilityBytes(staData.extended_capabilities || staData.ext_capab);
    const rrm = parseCapabilityBytes(staData.rrm || staData.rrm_enabled_capabilities);
    const preauth = staData.preauth === true || staData.preauth === '1' ||
        String(staData.preauth || '').toLowerCase() === 'true';
    const r = /(?:^|[\s,;])FT(?:[-_\s]|$)/i.test(akm) || preauth;
    const k = rrm.some(x => x !== 0);
    const v = ext.length > 2 && (ext[2] & 0x08) !== 0;
    const known = akmRaw != null || staData.extended_capabilities != null ||
        staData.ext_capab != null || staData.rrm != null ||
        staData.rrm_enabled_capabilities != null || staData.preauth != null;
    return {
        r, k, v, known,
        akm: akm || null,
        rrm: rrm.length ? rrm : null,
        ext_cap: ext.length ? ext : null,
        preauth
    };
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
    const [uciRes, devRes, ubusRes] = await Promise.all([
        system.uci_read('wireless'),
        system.iw_dev(),
        system.ubus_wireless_status()
    ]);
    if (!uciRes.ok) return l2err('uci_read failed');

    const wData  = uciRes.data.wireless || {};
    const ubusMap = ubusRes.ok ? buildIfnameMap(ubusRes.data) : {};
    const phyToRadio = {};
    for (const [id, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-device') continue;
        if (system.phy_for_radio) {
            try {
                const phy = await system.phy_for_radio(id);
                if (phy) phyToRadio[phy] = id;
            } catch(e) {}
        }
    }
    // Build map of runtime STA interfaces from iw_dev; section->ifname from ubus wins.
    const staIfaces = buildStaIfaceMap(devRes.ok ? devRes.data : {}, phyToRadio);
    const uplinks = [];

    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface' || sec.mode !== 'sta') continue;

        const is_mlo   = uciBool(sec.mlo);
        const radioIds = toArray(sec.device);
        const mapped   = ubusMap[sid] || sec.ifname || null;

        // Runtime ifname: ubus map first; fallback to iw_dev MLO/legacy naming.
        const ifname = mapped || (is_mlo ? (staIfaces.mlo || null) : (staIfaces.legacy[radioIds[0]] || null));

        if (!ifname) {
            // Keep disconnected/not-yet-created STA visible so the UI can remove/reconfigure it.
            uplinks.push({
                sid,
                ifname: null,
                radio_ids: radioIds,
                is_mlo,
                ssid: sec.ssid || null,
                bssid: null,
                ap_mld_addr: null,
                wpa_state: 'DISCONNECTED',
                wifi_generation: null,
                signal: null,
                tx_bitrate: null,
                rx_bitrate: null,
                ip_address: null,
                channel_width: null,
                links: []
            });
            continue;
        }

        const netName = sec.network || 'wwan';
        const [wpRes, linkRes, dumpRes, netRes] = await Promise.all([
            system.wpa_status(ifname),
            system.iw_link(ifname),
            system.iw_station_dump(ifname),
            /^[A-Za-z0-9_]+$/.test(netName)
                ? system.ubus_network_interface(netName)
                : Promise.resolve({ ok: false })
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

// Build { mlo: 'sta-mld0', legacy: { radio0: 'phy0.0-sta0', ... } } from iw_dev data.
// phyToRadio maps Linux phy names to UCI radio section IDs; ifname pattern is only a fallback.
function buildStaIfaceMap(iwData, phyToRadio) {
    const map = { mlo: null, legacy: {} };
    phyToRadio = phyToRadio || {};
    for (const [phyName, phyData] of Object.entries((iwData && iwData.interfaces) || {})) {
        for (const [iname, idata] of Object.entries(phyData.interfaces || {})) {
            const t = (idata.type || '').toLowerCase();
            if (t !== 'managed') continue;
            if (Object.keys(idata.mld_links || {}).length > 0 || iname.startsWith('sta-mld')) {
                if (!map.mlo) map.mlo = iname;
            } else {
                const rid = phyToRadio[phyName];
                if (rid) map.legacy[rid] = iname;
                else {
                    const m = iname.match(/phy\d+\.(\d+)-sta/);
                    if (m) map.legacy[`radio${m[1]}`] = iname;
                }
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
    if (!params || typeof params !== 'object') return { ok: false, sid: null, errors: ['Invalid parameters'] };
    const { ssid, mlo, mld_assoc_phy, mld_allowed_phy_bitmap, bssid } = params;
    const key = params.key;
    let encryption = params.encryption || 'psk2';
    if (encryption === 'auto') encryption = key ? 'psk2' : 'none';
    const netName = params.network || params.l2_method || 'wwan';

    if (!ssid) { errors.push('SSID is required'); return { ok: false, sid: null, errors }; }
    const se = validateSsid(ssid, 'SSID'); if (se) errors.push(se);
    const ee = validateEncryptionValue(encryption); if (ee) errors.push(ee);
    const ke = validateKey(encryption, key || ''); if (ke) errors.push(ke);
    const ne = validateNetworkName(String(netName)); if (ne) errors.push(ne);
    if (bssid) { const be = validateBssid(bssid); if (be) errors.push(be); }
    if (!mlo && (typeof radio_id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(radio_id)))
        errors.push('Invalid radio id');
    if (errors.length) return { ok: false, sid: null, errors };

    const allRadioIds = await radio_ids();
    let mloRadios = mlo ? allRadioIds : [radio_id];
    if (mlo && Array.isArray(params.radio_ids) && params.radio_ids.length) {
        mloRadios = params.radio_ids.filter(r => typeof r === 'string' && /^[A-Za-z0-9_-]+$/.test(r));
        if (!mloRadios.length) return { ok: false, sid: null, errors: ['No valid radios selected'] };
    }
    if (mlo && mloRadios.length < 2)
        return { ok: false, sid: null, errors: ['MLO STA requires at least 2 radios'] };

    const wCfgRes = await system.uci_read('wireless');
    const wCfg = wCfgRes.ok ? (wCfgRes.data.wireless || {}) : {};
    if (!mlo) {
        if (!wCfg[radio_id] || wCfg[radio_id]['.type'] !== 'wifi-device')
            return { ok: false, sid: null, errors: ['Radio not found: ' + radio_id] };
    } else {
        for (const rid of mloRadios) {
            if (!wCfg[rid] || wCfg[rid]['.type'] !== 'wifi-device')
                return { ok: false, sid: null, errors: ['Radio not found: ' + rid] };
        }
    }
    const has6G = mloRadios.some(rid => inferRadioBand(wCfg[rid], rid) === '6g');

    const write = {
        mode:       'sta',
        ssid,
        encryption,
        network:    netName
    };
    if (key)   write.key   = key;
    if (bssid) write.bssid = bssid;
    if (params.wds) write.wds = '1';
    if (params.repeater) write.repeater = '1';
    if (mlo) write.mlo = '1';

    if (encryption && WPA3_ENC.has(encryption) && !('ieee80211w' in write))
        write.ieee80211w = '2';
    if (encryption.indexOf('sae') === 0 && has6G)
        write.sae_pwe = '2';

    if (mlo) {
        // MLO STA: mld_assoc_phy (0=2G,1=5G,2=6G) + mld_allowed_phy_bitmap mandatory (MP4.3+)
        if (mld_assoc_phy === undefined || mld_assoc_phy === null) {
            errors.push('mld_assoc_phy is required for MLO STA (0=2G, 1=5G, 2=6G)');
            return { ok: false, sid: null, errors };
        }
        const assocPhy = parseInt(mld_assoc_phy, 10);
        const bitmap = mld_allowed_phy_bitmap !== undefined ? parseInt(mld_allowed_phy_bitmap, 10) : 7;
        if (![0, 1, 2].includes(assocPhy) || isNaN(bitmap) || bitmap < 0 || bitmap > 7) {
            errors.push('Invalid MLO link parameters');
            return { ok: false, sid: null, errors };
        }
        if ((bitmap & (1 << assocPhy)) === 0) {
            errors.push('mld_assoc_phy must be included in mld_allowed_phy_bitmap');
            return { ok: false, sid: null, errors };
        }
        write.mld_assoc_phy         = String(assocPhy);
        write.mld_allowed_phy_bitmap = String(bitmap);
    } else {
        write.device = radio_id;
    }

    const addRes = await system.uci_add('wireless', 'wifi-iface');
    if (!addRes.ok) return { ok: false, sid: null, errors: ['uci_add failed'] };
    const sid = addRes.data.section;

    const wRes = await system.uci_write('wireless', sid, write);
    if (!wRes.ok) {
        await system.uci_delete('wireless', sid);
        return { ok: false, sid: null, errors: ['uci_write failed: ' + (wRes.error || 'unknown')] };
    }

    if (mlo) {
        for (const rid of mloRadios) {
            const lRes = await system.uci_list_add('wireless', sid, 'device', rid);
            if (!lRes.ok) {
                await system.uci_delete('wireless', sid);
                return { ok: false, sid: null, errors: [`uci_list_add failed for ${rid}`] };
            }
        }
    }

    const netRes = await system.uci_ensure_network_iface(netName);
    if (!netRes.ok) {
        await system.uci_delete('wireless', sid);
        return { ok: false, sid: null, errors: ['Failed to configure network interface "' + netName + '"'] };
    }

    return { ok: true, sid, errors: [] };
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

    const is_mlo = !!wp.ap_mld_addr || /^sta-mld/i.test(String(ifname || '')) ||
        /Link\s+\d+\s+BSSID/i.test(linkRaw);
    let ap_mld_addr = wp.ap_mld_addr || null;
    if (is_mlo && !ap_mld_addr && wp.bssid) {
        const bssRes = await system.wpa_bss(ifname, wp.bssid);
        if (bssRes.ok) ap_mld_addr = bssRes.data.ap_mld_addr || null;
    }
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
        ap_mld_addr:     is_mlo ? ap_mld_addr : null,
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
    } else if (hasId('14C3:7920')) {
        family = 'mt7921'; chipset = 'MediaTek MT7921';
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
    } else if (driver && /^mt792[12]/i.test(driver)) {
        family = 'mt7921';
        chipset = /^mt7922/i.test(driver) ? 'MediaTek MT7922' : 'MediaTek MT7921';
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
    if (!fwFromLog) {
        // Qualcomm ath11k/ath12k: "fw_version 0x... fw_build_timestamp ... fw_build_id QC_IMAGE_VERSION_STRING=..."
        const athLine = dm.split('\n').find(l => /ath(?:12k|11k)/i.test(l) &&
            /(fw_version|fw_build_id|QC_IMAGE_VERSION_STRING|firmware)/i.test(l));
        if (athLine) {
            const img = athLine.match(/QC_IMAGE_VERSION_STRING=(\S+)/i);
            const bid = athLine.match(/fw_build_id[=:\s]+(?:[A-Z0-9_]+=)?(\S+)/i);
            const hex = athLine.match(/fw_version[=:\s]+(0x[0-9a-f]+)/i);
            const ts = athLine.match(/fw_build_timestamp\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})/i);
            const v = (img && img[1]) || (bid && bid[1]) || (hex && hex[1]);
            if (v) {
                fwFromLog = v + (ts ? ' (build ' + ts[1] + ')' : '');
                if (fwFromLog.length > 180) fwFromLog = fwFromLog.substring(0, 177) + '...';
            }
        }
    }
    if (!fwFromLog) {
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
    const [fwRes, kernRes, skuRes, regRes, hwRes, dmesgRes] = await Promise.all([
        system.sysfs_fw_version(),
        system.sysfs_kernel_version(),
        system.sysfs_sku_disable(),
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
        return { ok: res.ok, timeout: false, errors: res.ok ? [] : [res.error || 'reboot_failed'] };
    }

    try {
        const startRes = await system.system_wifi_restart();
        if (!startRes || !startRes.ok) return { ok: false, timeout: false, errors: ['wifi_restart_failed'] };

        while (Date.now() < deadline) {
            const poll = await system_apply_poll();
            if (poll.ok && poll.data.ready) return { ok: true, timeout: false };
            await new Promise(r => setTimeout(r, 3000));
        }
    } catch(e) {
        return { ok: false, timeout: false, errors: ['exec_failed'] };
    }

    return { ok: false, timeout: true };
}

// Returns true when the applied WiFi topology is up and all AP/MLD AP instances
// report ENABLED via ubus. Non-AP modes (STA, MLO STA, mesh, adhoc, monitor) only
// need their kernel interface to exist; link association is not required for reload
// readiness (upstream may be unavailable).
async function system_all_up(iwRaw) {
    const [uciRes, ubusRes] = await Promise.all([
        system.uci_read('wireless'),
        system.ubus_wireless_status()
    ]);
    if (!uciRes.ok) return false;

    const wData    = uciRes.data.wireless || {};
    const ubusData = ubusRes.ok ? ubusRes.data : {};
    const ifnameMap = buildIfnameMap(ubusData);

    // No enabled wireless interfaces left (e.g. the last network was removed):
    // there is nothing to wait for and the reload is complete.
    let configuredIfaces = 0;
    for (const sec of Object.values(wData)) {
        if (sec['.type'] === 'wifi-iface' && !uciBool(sec.disabled)) configuredIfaces++;
    }
    if (configuredIfaces === 0) return true;

    // Parse all active iw interfaces and their types from raw iw dev output.
    const active = new Set();
    const types = {};
    if (iwRaw) {
        let cur = null;
        for (const line of iwRaw.split('\n')) {
            if (/^\s*phy#/.test(line)) { cur = null; continue; }
            const im = line.match(/^\s+Interface\s+(\S+)/);
            if (im) {
                cur = im[1];
                active.add(cur);
                types[cur] = null;
                continue;
            }
            if (!cur) continue;
            const tm = line.match(/^\s+type\s+(.+?)\s*$/);
            if (tm) types[cur] = tm[1];
            if (line.includes('MLD with links') && !types[cur]) types[cur] = 'AP';
        }
    }

    // All non-disabled radios must be up.
    for (const [id, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-device') continue;
        if (uciBool(sec.disabled)) continue;
        if (!ubusData[id] || ubusData[id].up !== true) return false;
    }

    const MODE_IW_TYPES = {
        sta: 'managed',
        monitor: 'monitor',
        mesh: 'mesh point',
        adhoc: 'IBSS'
    };
    const claimed = new Set();
    let nonDisabledIfaces = 0;
    let verified = 0;
    for (const [sid, sec] of Object.entries(wData)) {
        if (sec['.type'] !== 'wifi-iface') continue;
        if (uciBool(sec.disabled)) continue;
        nonDisabledIfaces++;

        const mode   = sec.mode || 'ap';
        const ifname = sec.ifname || ifnameMap[sid] || null;

        if (mode === 'ap') {
            // Anonymous sections: ifname can't be resolved from uci -X until runtime.
            if (!ifname) continue;
            // Skip AP ifaces absent from iw dev — radio conflict, they can never come up.
            if (active.size > 0 && !active.has(ifname)) continue;
            const hRes = await system.hostapd_ubus_stat(ifname);
            if (!hRes.ok || hRes.data.status !== 'ENABLED') return false;
            claimed.add(ifname);
            verified++;
        } else {
            // STA / MLO STA / mesh / adhoc / monitor: ensure kernel interface exists.
            if (ifname) {
                if (!active.has(ifname)) return false;
                claimed.add(ifname);
                verified++;
                continue;
            }
            // Monitor interfaces are absent from ubus ifname maps; match them by
            // kernel interface type instead so readiness still completes.
            const wantType = MODE_IW_TYPES[mode];
            if (!wantType) continue;
            const match = Array.from(active).find(function(n) {
                return !claimed.has(n) && types[n] === wantType;
            });
            if (!match) return false;
            claimed.add(match);
            verified++;
        }
    }

    if (nonDisabledIfaces === 0) return true;
    if (active.size === 0) return false;
    return verified > 0;
}

async function system_apply_poll() {
    const elapsed_s = _applyStartTime
        ? Math.round((Date.now() - _applyStartTime) / 1000) : 0;

    const reloadDone = await system.system_wifi_reload_done();

    const iwRes = await system.iw_dev();
    if (!iwRes.ok) return l2ok({ phase: 'resetting', elapsed_s, ready: false, all_up: false });

    const raw      = iwRes.data.raw || '';
    const hasIface = /^\s+Interface\s+\S+/m.test(raw);
    const hasAnyAP = raw.includes('type AP');
    const hasMld   = raw.includes('MLD with links');

    // Phase: UI feedback only — tracks visible progress.
    let phase = hasIface ? 'starting' : 'resetting';
    if (hasAnyAP && hasMld) phase = 'mld_setup';

    // all_up is definitive for every configured interface/radio, but only after
    // the background wifi reload has completed (otherwise we read stale state).
    const all_up = reloadDone ? await system_all_up(raw) : false;
    if (all_up) phase = 'ready';

    return l2ok({ phase, elapsed_s, ready: all_up, all_up });
}

// --- Diagnostic helpers: channel interference / co-channel APs ---

function bandKeyFromFreq(freq) {
    const f = Number(freq);
    if (!isFinite(f) || f <= 0) return null;
    if (f < 3000) return '2g';
    if (f < 5925) return '5g';
    return '6g';
}

function channelNumberToFreq(ch, bandKey) {
    const n = Number(ch);
    if (!isFinite(n) || n <= 0) return null;
    if (bandKey === '6g') return n === 2 ? 5935 : 5950 + n * 5;
    if (bandKey === '5g') return 5000 + n * 5;
    if (bandKey === '2g') return n === 14 ? 2484 : 2407 + n * 5;
    return null;
}

function parseIwChannel(raw) {
    const s = String(raw || '');
    const m = s.match(/(\d+)\s*\((\d+)\s*MHz\)/);
    if (!m) return null;
    const wm = s.match(/width:\s*(\d+)\s*MHz/);
    const cm = s.match(/center1:\s*(\d+)\s*MHz/);
    const freq = parseInt(m[2], 10);
    return {
        channel: parseInt(m[1], 10),
        freq,
        width_mhz: wm ? parseInt(wm[1], 10) : null,
        center_freq: cm ? parseInt(cm[1], 10) : freq
    };
}

function htmodeWidth(hm) {
    const m = String(hm || '').match(/(\d{2,3})/);
    return m ? parseInt(m[1], 10) : null;
}

function scanBssWidthMhz(bss) {
    const eht = bss && bss.eht_operation;
    const he  = bss && bss.he_operation;
    const vht = bss && bss.vht_operation;
    const ht  = bss && bss.ht_operation;
    if (eht && Number(eht.channel_width) > 20) return Number(eht.channel_width);
    if (he  && Number(he.channel_width)  > 20) return Number(he.channel_width);
    if (vht && Number(vht.channel_width) > 20) return Number(vht.channel_width);
    if (ht) {
        if (Number(ht.channel_width) === 2040 || Number(ht.channel_width) === 40 ||
            ht.secondary_channel_offset === 'above' || ht.secondary_channel_offset === 'below')
            return 40;
        return 20;
    }
    return 20;
}

function scanBssCenterFreq(bss, primaryFreq, bandKey, width) {
    const ht = bss && bss.ht_operation;
    if (bandKey === '2g' && width === 40 && ht) {
        if (ht.secondary_channel_offset === 'above') return primaryFreq + 10;
        if (ht.secondary_channel_offset === 'below') return primaryFreq - 10;
    }
    const ops = [bss && bss.eht_operation, bss && bss.he_operation, bss && bss.vht_operation]
        .filter(Boolean);
    for (const op of ops) {
        if (Number(op.channel_width) !== Number(width)) continue;
        const c = Number(op.center_freq_1);
        if (!isFinite(c) || c <= 0) continue;
        if (c > 2000) return c;
        const f = channelNumberToFreq(c, bandKey);
        if (f) return f;
    }
    if (width === 40 && ht) {
        if (ht.secondary_channel_offset === 'above') return primaryFreq + 10;
        if (ht.secondary_channel_offset === 'below') return primaryFreq - 10;
    }
    return primaryFreq;
}

function isValidDfsChannel(freq, channel) {
    const f = Number(freq) || channelNumberToFreq(channel, '5g');
    if (!f) return false;
    return (f >= 5260 && f <= 5320) || (f >= 5500 && f <= 5720);
}

async function channel_diagnostics_get() {
    const [radiosRes, devRes, surveyRes, dfsRes, hwRes] = await Promise.all([
        radio_get_all(),
        system.iw_dev(),
        system.iw_survey_channels(),
        system.sysfs_dfs_status(),
        system.sysfs_wifi_hardware()
    ]);
    if (!radiosRes.ok) return l2err('radio_get_all failed');

    const iwIfaces = {};
    if (devRes.ok) {
        for (const phyData of Object.values(devRes.data.interfaces || {}))
            for (const [iname, idata] of Object.entries(phyData.interfaces || {}))
                iwIfaces[iname] = idata;
    }

    // Collect all local BSSIDs so scans never report our own APs as interference.
    const ownBssids = new Set();
    for (const idata of Object.values(iwIfaces)) {
        if (!idata) continue;
        if (idata.addr) ownBssids.add(String(idata.addr).toLowerCase());
        for (const lk of Object.values(idata.mld_links || {})) {
            if (lk && lk.addr) ownBssids.add(String(lk.addr).toLowerCase());
        }
    }
    const infoIfnames = Object.keys(iwIfaces).filter(n => {
        const t = iwIfaces[n] && iwIfaces[n].type;
        return /ap|mesh/i.test(n) || (t && /AP|mesh/i.test(t));
    });
    const infoResults = await Promise.all(infoIfnames.map(n =>
        system.ubus_iwinfo_info(n).catch(() => ({ ok: false }))));
    infoResults.forEach(r => {
        if (r && r.ok && r.data && r.data.bssid)
            ownBssids.add(String(r.data.bssid).toLowerCase());
    });

    const surveys = {};
    if (surveyRes.ok && Array.isArray(surveyRes.data)) {
        for (const s of surveyRes.data) {
            if (s && s.freq != null && surveys[s.freq] === undefined) surveys[s.freq] = s;
        }
    }

    const activeRadios = (radiosRes.data || []).filter(r => r && r.up);
    const radioCtx = activeRadios.map(r => {
        let iwIf = null;
        const candidates = [r.primary_ifname].concat(r.ifnames || []);
        for (const n of candidates) {
            if (n && iwIfaces[n]) { iwIf = iwIfaces[n]; break; }
        }
        if (!iwIf) {
            for (const [iname, idata] of Object.entries(iwIfaces)) {
                if (r.phy && iname.indexOf(r.phy) === 0) { iwIf = idata; break; }
            }
        }
        const parsed = iwIf && parseIwChannel(iwIf.channel);
        let ownFreq = parsed ? parsed.freq : (r.freq || null);
        let ownChannel = parsed ? parsed.channel : (typeof r.channel === 'number' ? r.channel : null);
        let ownWidth = parsed && parsed.width_mhz ? parsed.width_mhz : htmodeWidth(r.htmode);
        let ownCenter = parsed && parsed.center_freq ? parsed.center_freq : ownFreq;
        const band = bandKeyFromFreq(ownFreq) || r.band || null;
        if (!ownFreq && ownChannel) ownFreq = channelNumberToFreq(ownChannel, band);
        if (!ownChannel && ownFreq) {
            const c = band === '6g' ? (ownFreq >= 5950 ? (ownFreq - 5950) / 5 : null)
                : band === '5g' ? (ownFreq - 5000) / 5
                : band === '2g' ? (ownFreq - 2407) / 5 : null;
            ownChannel = c != null && isFinite(c) ? Math.round(c) : null;
        }
        if (!ownWidth) ownWidth = 20;
        if (!ownCenter) ownCenter = ownFreq;

        const ownRange = (ownCenter != null && ownWidth)
            ? { start: ownCenter - ownWidth / 2, end: ownCenter + ownWidth / 2 } : null;

        return {
            r, iwIf, ownFreq, ownChannel, ownWidth, ownCenter, band, ownRange,
            scanKey: r.phy || r.id
        };
    });

    // MT7996 shares one PHY across all bands; a full all-band scan on the 5 GHz
    // interface includes slow passive DFS dwell (~17 s). Scan only the primary
    // channels that can co-channel/overlap each active radio, one band at a
    // time on that band's own interface. Other drivers (e.g. ath12k) keep the
    // existing fast iwinfo scan path.
    const drivers = (hwRes && hwRes.ok && Array.isArray(hwRes.data))
        ? hwRes.data.map(h => String(h && h.driver || '')).join(' ') : '';
    const useTargetedScan = /mt799/i.test(drivers);
    const scanGroups = {};
    if (useTargetedScan) {
        for (const ctx of radioCtx) {
            const key = ctx.scanKey;
            if (!scanGroups[key])
                scanGroups[key] = { rid: ctx.r.id, radios: [], bands: {} };
            const g = scanGroups[key];
            g.radios.push(ctx);
            const band = ctx.band || bandKeyFromFreq(ctx.ownFreq);
            if (!band) continue;
            if (!g.bands[band])
                g.bands[band] = { radios: [], ifname: null };
            const plan = g.bands[band];
            plan.radios.push(ctx);
            if (!plan.ifname) {
                const names = [ctx.r.primary_ifname].concat(ctx.r.ifnames || []);
                for (const n of names) {
                    if (n && iwIfaces[n]) { plan.ifname = n; break; }
                }
            }
        }
    }

    await Promise.all(Object.values(scanGroups).map(async g => {
        let failed = false;
        const entries = [];
        let supported = [];
        try {
            const chRes = await system.iw_channels(g.radios[0].r.id);
            supported = chRes && chRes.ok
                ? parseIwChannels(chRes.data.raw || '')
                    .filter(c => c.dfs_state !== 'disabled')
                    .map(c => c.freq)
                : [];
            if (!supported.length) failed = true;
        } catch (_) { failed = true; }
        for (const band of failed ? [] : Object.keys(g.bands)) {
            const plan = g.bands[band];
            try {
                const freqs = new Set();
                for (const ctx of plan.radios) {
                    if (ctx.ownFreq == null) continue;
                    const width = ctx.ownWidth || 20;
                    const center = ctx.ownCenter != null ? ctx.ownCenter : ctx.ownFreq;
                    const maxBw = Math.max(
                        band === '2g' ? 40 : band === '5g' ? 160 : 320, width);
                    // Include primary channels of any co/overlapping BSS, including
                    // wide BSS whose primary sub-channel sits at the band edge.
                    const margin = maxBw - 10;
                    const lo = center - width / 2 - margin;
                    const hi = center + width / 2 + margin;
                    for (const f of supported) {
                        if (f > lo && f < hi && bandKeyFromFreq(f) === band)
                            freqs.add(f);
                    }
                    if (supported.indexOf(ctx.ownFreq) >= 0) freqs.add(ctx.ownFreq);
                }
                const list = Array.from(freqs).sort((a, b) => a - b);
                if (!plan.ifname || !list.length) { failed = true; break; }
                const res = await system.iw_scan_freqs(plan.ifname, list)
                    .catch(() => ({ ok: false }));
                if (!res || !res.ok) { failed = true; break; }
                if (Array.isArray(res.data)) entries.push(...res.data);
            } catch (_) { failed = true; break; }
        }
        if (failed) {
            g.scan = await system.iwinfo_scan(g.rid)
                .catch(() => ({ ok: false, data: [] }));
        } else {
            const seen = new Set();
            const merged = [];
            for (const b of entries) {
                if (!b || !b.bssid) continue;
                const k = String(b.bssid).toLowerCase();
                if (seen.has(k)) continue;
                seen.add(k);
                merged.push(b);
            }
            g.scan = { ok: true, data: merged };
        }
    }));

    const scanCache = {};
    for (const [key, g] of Object.entries(scanGroups))
        scanCache[key] = Promise.resolve(g.scan || { ok: false, data: [] });
    function getScan(rid, phy) {
        const key = phy || rid;
        if (!scanCache[key]) scanCache[key] = system.iwinfo_scan(rid).catch(() => ({ ok: false, data: [] }));
        return scanCache[key];
    }

    const results = await Promise.all(radioCtx.map(async ctx => {
        const { r, iwIf, ownFreq, ownChannel, ownWidth, ownCenter, band, ownRange } = ctx;
        const scanRes = await getScan(r.id, r.phy);
        const scanList = (scanRes && scanRes.ok && Array.isArray(scanRes.data)) ? scanRes.data : [];
        const interfering = [];
        let coCount = 0, overlapCount = 0;
        const seenBss = new Set();
        for (const bss of scanList) {
            if (!bss || !bss.bssid) continue;
            const bssid = String(bss.bssid).toLowerCase();
            if (ownBssids.has(bssid)) continue;
            const bFreq = Number(bss.mhz);
            if (!isFinite(bFreq) || !bandKeyFromFreq(bFreq)) continue;
            if (bFreq < 3000 ? band !== '2g' : bFreq < 5925 ? band !== '5g' : band !== '6g') continue;
            const bWidth = scanBssWidthMhz(bss);
            const bCenter = scanBssCenterFreq(bss, bFreq, band, bWidth);
            const bChannel = bss.channel != null ? parseInt(bss.channel, 10) : null;
            const coChannel = (ownFreq != null && bFreq === ownFreq) ||
                (ownChannel != null && bChannel != null && bChannel === ownChannel);
            const overlap = !coChannel && ownRange && bCenter != null &&
                (bCenter - bWidth / 2) < ownRange.end && (bCenter + bWidth / 2) > ownRange.start;
            if (!coChannel && !overlap) continue;
            if (seenBss.has(bssid)) continue;
            seenBss.add(bssid);
            if (coChannel) coCount++; else overlapCount++;
            if (interfering.length >= 20) continue;
            interfering.push({
                ssid: bss.ssid || null,
                bssid: bss.bssid,
                mode: bss.mode || null,
                signal: bss.signal != null ? Number(bss.signal) : null,
                channel: bChannel,
                freq: bFreq,
                width_mhz: bWidth,
                relation: coChannel ? 'co-channel' : 'overlap'
            });
        }
        interfering.sort((a, b) => {
            if (a.relation !== b.relation) return a.relation === 'co-channel' ? -1 : 1;
            return (b.signal == null ? -999 : b.signal) - (a.signal == null ? -999 : a.signal);
        });
        const survey = ownFreq != null ? surveys[ownFreq] : null;
        return {
            id: r.id,
            band: band || r.band || null,
            phy: r.phy || null,
            ifname: r.primary_ifname || (iwIf && iwIf.ifname) || null,
            channel: ownChannel,
            freq: ownFreq,
            width_mhz: ownWidth,
            center_freq: ownCenter,
            noise: survey && survey.noise != null ? survey.noise : (r.noise != null ? r.noise : null),
            busy_pct: survey && survey.busy_pct != null ? survey.busy_pct : (r.chan_util != null ? r.chan_util : null),
            chan_util: r.chan_util != null ? r.chan_util : null,
            dfs_channel: isValidDfsChannel(ownFreq, ownChannel),
            co_channel_count: coCount,
            overlap_count: overlapCount,
            interfering,
            scan_count: scanList.length,
            scan_available: !!(scanRes && scanRes.ok)
        };
    }));

    results.sort((a, b) => radio_sort_index(a.id) - radio_sort_index(b.id));
    return l2ok({
        checked_at: Date.now(),
        radios: results,
        dfs_status: dfsRes.ok ? dfsRes.data : null
    });
}

async function system_get_dmesg() {
    const res = await system.system_dmesg();
    return res.ok ? res.data : null;
}

async function connectivity_check() {
    return system.system_connectivity_check();
}

function radio_sort_index(id) {
    const m = String(id || '').match(/(\d+)$/);
    return m ? parseInt(m[1], 10) : 999;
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

async function uci_configure_network_iface(name, opts) {
    return system.uci_configure_network_iface(name, opts);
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

async function update_version() {
    return system.system_update_version();
}

async function update_install(currentVersion) {
    return system.system_update_install(currentVersion);
}

async function update_reinstall(currentVersion, allowDowngrade) {
    return system.system_update_reinstall(currentVersion, allowDowngrade);
}

// One-click guest network: validates input and delegates UCI provisioning to system.guest_setup.
async function guest_create(radio_id, params) {
    const errors = [], warnings = [];
    if (typeof radio_id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(radio_id))
        return { ok: false, sid: null, errors: ['Invalid radio id'], warnings };
    if (!params || typeof params !== 'object')
        return { ok: false, sid: null, errors: ['Invalid parameters'], warnings };

    const ssid = typeof params.ssid === 'string' ? params.ssid : '';
    const key = typeof params.key === 'string' ? params.key : '';
    const encryption = params.encryption || 'psk2';
    const se = validateSsid(ssid, 'Guest SSID'); if (se) errors.push(se);
    const ee = validateEncryptionValue(encryption); if (ee) errors.push(ee);
    if (!GUEST_ENC.has(encryption))
        errors.push('Guest network requires WPA2 or WPA3 encryption');
    const ke = validateKey(encryption, key); if (ke) errors.push(ke);

    const wCfgRes = await system.uci_read('wireless');
    if (!wCfgRes.ok) return { ok: false, sid: null, errors: ['uci_read failed'], warnings };
    const wCfg = wCfgRes.data.wireless || {};
    if (!wCfg[radio_id] || wCfg[radio_id]['.type'] !== 'wifi-device')
        errors.push('Radio not found: ' + radio_id);
    const has6G = wCfg[radio_id] ? inferRadioBand(wCfg[radio_id], radio_id) === '6g' : false;
    if (has6G && encryption !== 'none' && !ENC_6G_OK.has(encryption))
        errors.push('6 GHz guest network requires sae or owe encryption');
    if (!errors.length) {
        const dup = await findDuplicateSsid(ssid, null, 'ap');
        if (dup) errors.push('SSID "' + ssid + '" already exists');
    }
    if (errors.length) return { ok: false, sid: null, errors, warnings };

    const write = {
        device: radio_id,
        mode: 'ap',
        network: 'guest',
        isolate: '1',
        ssid,
        encryption,
        key
    };
    if (WPA3_ENC.has(encryption)) write.ieee80211w = '2';
    if (encryption.indexOf('sae') === 0 && has6G) write.sae_pwe = '2';
    if (has6G) {
        write.mbo = '1';
        write.assocresp_elements = 'dd07000ce700000000';
    }

    const res = await system.guest_setup(radio_id, write);
    if (!res.ok) {
        const map = {
            guest_exists: 'Guest network already exists',
            guest_no_subnet: 'No free 192.168.x.0/24 subnet available',
            guest_no_wan: 'WAN firewall zone not found',
            busy: 'Another configuration change is in progress',
            exec_failed: 'Failed to create guest network'
        };
        const err = res.error && map[res.error] ? map[res.error] : (res.error || 'guest_create_failed');
        return { ok: false, sid: null, errors: [err], warnings };
    }
    return {
        ok: true,
        sid: res.section,
        ipaddr: res.ipaddr,
        subnet: res.subnet,
        errors: [],
        warnings
    };
}

// --- MODULE EXPORT ---

const Wireless = {
    // radio
    radio_ids, radio_is_6g, radio_get_all, radio_get, radio_set, radio_get_channels, system_set_txpower_mode, system_apply_global_settings,
    // iface
    iface_get_all, iface_get, iface_set, iface_set_enabled, iface_add, iface_remove, iface_get_runtime,
    // mld
    mld_get_all, mld_get, mld_set, mld_add, mld_remove,
    // clients
    clients_get_all, clients_get_by_iface, clients_deauth,
    // mesh
    mesh_get_all,
    // uplink
    uplink_get_all, uplink_scan, uplink_scan_all, uplink_connect, uplink_disconnect, uplink_get_status,
    // system
    system_get_info, system_apply, system_apply_poll, system_all_up, system_get_logs, system_get_dmesg, system_clear_logs, system_get_txpower_info,
    connectivity_check, channel_diagnostics_get,
    // relayd
    relayd_setup, relayd_remove, relayd_get, fw_wan_add_network, repeater_fw_remove,
    uci_configure_network_iface,
    // guest network
    guest_create,
    // passthrough
    uci_read:         system.uci_read,
    iface_stats:      system.iface_stats,
    wireless_backup:  system.wireless_backup,
    wireless_restore: system.wireless_restore,
    config_backup_get:       system.config_backup_get,
    config_backup_restore:   system.config_backup_restore,
    config_snapshot_create:  system.config_snapshot_create,
    config_snapshots_list:   system.config_snapshots_list,
    config_snapshot_get:     system.config_snapshot_get,
    config_snapshot_restore: system.config_snapshot_restore,
    config_snapshot_delete:  system.config_snapshot_delete,
    menu_visibility_get:     system.menu_visibility_get,
    menu_visibility_set:     system.menu_visibility_set,
    update_check, update_version, update_install, update_reinstall,
    // steerd
    steerd_get_status, steerd_start, steerd_stop,
    steerd_get_mode, steerd_set_mode,
    iw_survey_noise, hostapd_get_neg_ttlm
};

return baseclass.extend(Wireless);
