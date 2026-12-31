// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Arthur97172 <Arthur97172@users.noreply.github.com>

'use strict';
'require view';
'require poll';
'require wifimgr/wireless as wireless';
'require wifimgr/wizard as wizard';
'require wifimgr/theme as theme';

// ── BAND METADATA ────────────────────────────────────────────────────────────

var BANDS = {
    radio0: { label: '2.4 GHz', band: '2g' },
    radio1: { label: '5 GHz',   band: '5g' },
    radio2: { label: '6 GHz',   band: '6g' }
};

var ENC_LABEL = {
    'none':       'Open',
    'psk':        'WPA',
    'psk2':       'WPA2',
    'psk-mixed':  'WPA/WPA2',
    'sae':        'WPA3',
    'sae-mixed':  'WPA2/WPA3',
    'sae-compat': 'WPA2/WPA3 compat',
    'owe':        'OWE (open secure)'
};

// ISO 3166-1 alpha-2 country/regulatory codes used by the inline country editor.
var COUNTRY_OPTIONS = [['00','World (00)'], ['AD','Andorra'], ['AE','United Arab Emirates'], ['AF','Afghanistan'],
            ['AG','Antigua and Barbuda'], ['AI','Anguilla'], ['AL','Albania'], ['AM','Armenia'], ['AO','Angola'],
            ['AQ','Antarctica'], ['AR','Argentina'], ['AS','American Samoa'], ['AT','Austria'], ['AU','Australia'],
            ['AW','Aruba'], ['AX','Åland Islands'], ['AZ','Azerbaijan'], ['BA','Bosnia and Herzegovina'],
            ['BB','Barbados'], ['BD','Bangladesh'], ['BE','Belgium'], ['BF','Burkina Faso'], ['BG','Bulgaria'],
            ['BH','Bahrain'], ['BI','Burundi'], ['BJ','Benin'], ['BL','Saint Barthélemy'], ['BM','Bermuda'],
            ['BN','Brunei'], ['BO','Bolivia'], ['BQ','Bonaire, Sint Eustatius and Saba'], ['BR','Brazil'],
            ['BS','Bahamas'], ['BT','Bhutan'], ['BV','Bouvet Island'], ['BW','Botswana'], ['BY','Belarus'],
            ['BZ','Belize'], ['CA','Canada'], ['CC','Cocos (Keeling) Islands'], ['CD','Congo, Democratic Republic'],
            ['CF','Central African Republic'], ['CG','Congo'], ['CH','Switzerland'], ['CI','Côte d\'Ivoire'],
            ['CK','Cook Islands'], ['CL','Chile'], ['CM','Cameroon'], ['CN','China'], ['CO','Colombia'],
            ['CR','Costa Rica'], ['CU','Cuba'], ['CV','Cabo Verde'], ['CW','Curaçao'], ['CX','Christmas Island'],
            ['CY','Cyprus'], ['CZ','Czech Republic'], ['DE','Germany'], ['DJ','Djibouti'], ['DK','Denmark'],
            ['DM','Dominica'], ['DO','Dominican Republic'], ['DZ','Algeria'], ['EC','Ecuador'], ['EE','Estonia'],
            ['EG','Egypt'], ['EH','Western Sahara'], ['ER','Eritrea'], ['ES','Spain'], ['ET','Ethiopia'],
            ['FI','Finland'], ['FJ','Fiji'], ['FK','Falkland Islands (Malvinas)'], ['FM','Micronesia'],
            ['FO','Faroe Islands'], ['FR','France'], ['GA','Gabon'], ['GB','United Kingdom'], ['GD','Grenada'],
            ['GE','Georgia'], ['GF','French Guiana'], ['GG','Guernsey'], ['GH','Ghana'], ['GI','Gibraltar'],
            ['GL','Greenland'], ['GM','Gambia'], ['GN','Guinea'], ['GP','Guadeloupe'], ['GQ','Equatorial Guinea'],
            ['GR','Greece'], ['GS','South Georgia and the South Sandwich Islands'], ['GT','Guatemala'], ['GU','Guam'],
            ['GW','Guinea-Bissau'], ['GY','Guyana'], ['HK','Hong Kong'], ['HM','Heard Island and McDonald Islands'],
            ['HN','Honduras'], ['HR','Croatia'], ['HT','Haiti'], ['HU','Hungary'], ['ID','Indonesia'],
            ['IE','Ireland'], ['IL','Israel'], ['IM','Isle of Man'], ['IN','India'],
            ['IO','British Indian Ocean Territory'], ['IQ','Iraq'], ['IR','Iran'], ['IS','Iceland'], ['IT','Italy'],
            ['JE','Jersey'], ['JM','Jamaica'], ['JO','Jordan'], ['JP','Japan'], ['KE','Kenya'], ['KG','Kyrgyzstan'],
            ['KH','Cambodia'], ['KI','Kiribati'], ['KM','Comoros'], ['KN','Saint Kitts and Nevis'],
            ['KP','Korea, North'], ['KR','Korea, South'], ['KW','Kuwait'], ['KY','Cayman Islands'],
            ['KZ','Kazakhstan'], ['LA','Laos'], ['LB','Lebanon'], ['LC','Saint Lucia'], ['LI','Liechtenstein'],
            ['LK','Sri Lanka'], ['LR','Liberia'], ['LS','Lesotho'], ['LT','Lithuania'], ['LU','Luxembourg'],
            ['LV','Latvia'], ['LY','Libya'], ['MA','Morocco'], ['MC','Monaco'], ['MD','Moldova'], ['ME','Montenegro'],
            ['MF','Saint Martin (French part)'], ['MG','Madagascar'], ['MH','Marshall Islands'],
            ['MK','North Macedonia'], ['ML','Mali'], ['MM','Myanmar'], ['MN','Mongolia'], ['MO','Macao'],
            ['MP','Northern Mariana Islands'], ['MQ','Martinique'], ['MR','Mauritania'], ['MS','Montserrat'],
            ['MT','Malta'], ['MU','Mauritius'], ['MV','Maldives'], ['MW','Malawi'], ['MX','Mexico'],
            ['MY','Malaysia'], ['MZ','Mozambique'], ['NA','Namibia'], ['NC','New Caledonia'], ['NE','Niger'],
            ['NF','Norfolk Island'], ['NG','Nigeria'], ['NI','Nicaragua'], ['NL','Netherlands'], ['NO','Norway'],
            ['NP','Nepal'], ['NR','Nauru'], ['NU','Niue'], ['NZ','New Zealand'], ['OM','Oman'], ['PA','Panama'],
            ['PE','Peru'], ['PF','French Polynesia'], ['PG','Papua New Guinea'], ['PH','Philippines'],
            ['PK','Pakistan'], ['PL','Poland'], ['PM','Saint Pierre and Miquelon'], ['PN','Pitcairn'],
            ['PR','Puerto Rico'], ['PS','Palestine'], ['PT','Portugal'], ['PW','Palau'], ['PY','Paraguay'],
            ['QA','Qatar'], ['RE','Réunion'], ['RO','Romania'], ['RS','Serbia'], ['RU','Russia'], ['RW','Rwanda'],
            ['SA','Saudi Arabia'], ['SB','Solomon Islands'], ['SC','Seychelles'], ['SD','Sudan'], ['SE','Sweden'],
            ['SG','Singapore'], ['SH','Saint Helena, Ascension and Tristan da Cunha'], ['SI','Slovenia'],
            ['SJ','Svalbard and Jan Mayen'], ['SK','Slovakia'], ['SL','Sierra Leone'], ['SM','San Marino'],
            ['SN','Senegal'], ['SO','Somalia'], ['SR','Suriname'], ['SS','South Sudan'],
            ['ST','Sao Tome and Principe'], ['SV','El Salvador'], ['SX','Sint Maarten (Dutch part)'], ['SY','Syria'],
            ['SZ','Eswatini'], ['TC','Turks and Caicos Islands'], ['TD','Chad'], ['TF','French Southern Territories'],
            ['TG','Togo'], ['TH','Thailand'], ['TJ','Tajikistan'], ['TK','Tokelau'], ['TL','Timor-Leste'],
            ['TM','Turkmenistan'], ['TN','Tunisia'], ['TO','Tonga'], ['TR','Turkey'], ['TT','Trinidad and Tobago'],
            ['TV','Tuvalu'], ['TW','Taiwan'], ['TZ','Tanzania'], ['UA','Ukraine'], ['UG','Uganda'],
            ['UM','United States Minor Outlying Islands'], ['US','United States'], ['UY','Uruguay'],
            ['UZ','Uzbekistan'], ['VA','Vatican City'], ['VC','Saint Vincent and the Grenadines'], ['VE','Venezuela'],
            ['VG','Virgin Islands, British'], ['VI','Virgin Islands, U.S.'], ['VN','Vietnam'], ['VU','Vanuatu'],
            ['WF','Wallis and Futuna'], ['WS','Samoa'], ['YE','Yemen'], ['YT','Mayotte'], ['ZA','South Africa'],
            ['ZM','Zambia'], ['ZW','Zimbabwe']];

// ── MODE ──────────────────────────────────────────────────────────────────────

function getMode()  { return localStorage.getItem('wifimgr_mode') || 'basic'; }
function isAdv()    { return true; }
function setMode(m) { localStorage.setItem('wifimgr_mode', m); }

// ── COLLAPSIBLE STATE ─────────────────────────────────────────────────────────

function colGet(key, def) {
    var v = localStorage.getItem('wmc_' + key);
    return v === null ? (def !== false) : v === '1';
}
function colSet(key, v) { localStorage.setItem('wmc_' + key, v ? '1' : '0'); }

// ── MODULE-LEVEL STATE ────────────────────────────────────────────────────────

var _data           = null;
var _diag           = null;
var _diagTs         = 0;
var _tab            = 'networks';
var _tabContainers  = {};
var _tabNavBtns     = {};
var _onApplied      = null;
var _netExpandState = {}; // sid → {expanded, editMode} — survives poll re-renders
var _lastFormTouch  = 0;  // timestamp of last form interaction — blocks poll re-render
var _pendingTxMode  = null; // user-selected TX mode not yet saved to UCI — survives re-renders
var _pendingCountry = null;  // selected country code not yet saved to UCI
var _globalApplying = false; // Global Settings save / WiFi reload is in progress
var _signalHistory  = {}; // ifname → Array<number|null> ring buffer (last 20 samples)
var _utilHistory    = {}; // radio_id → Array<number|null> ring buffer (last 20 samples)
var _tpBufs        = {}; // radio_id → { rx:[], tx:[], prev:null } — survives poll re-renders
var _steerdData    = null; // cached steerd status { running, pid, log[], script_present, config_present, mode }
var _negTtlmCache  = {}; // client MAC → { ts, data } — lazy Neg-TTLM cache
var _rssiMloBufs   = {}; // ifname → { link_id: Array<number|null> } — per-link RSSI history
var _updateStatus  = null; // updates collapsible status header on poll
var WIFIMGR_VERSION = '@@PKG_VERSION@@';
var LUCI_UPDATE_URL = 'https://github.com/Arthur97172/luci-app-wifimgr';
var _luciUpdate = { checked: false, latest: null, busy: false, status: '', installed: null, versionLoaded: false, versionLoading: false };
var _formTouchBound = false; // document-level change/input listeners registered once
var _clientUi = { q: '', ssid: '', radio: '', sort: 'signal-desc' }; // client filter/sort state — survives polls
var _clientRatePrev = {}; // MAC → { ts, tx, rx } previous sample
var _clientRates = {};    // MAC → { down, up, ts } bytes/second
var _logFilters = { sys: '' }; // Running Logs keyword filter — survives refreshes
var _pageEl = null; // root page element for focus checks
var _diagLoading = false; // prevents overlapping diagnostics/channel scans

// ── STATIC TAB LIST ───────────────────────────────────────────────────────────
// Networks (including connected Clients) | Radios | Network Diagnostics | Running Logs

var TAB_DEFS = [
    { id: 'networks',    label: 'Network Management' },
    { id: 'radios',      label: 'Radio Management' },
    { id: 'diagnostics', label: 'Network Diagnostics' },
    { id: 'logs',        label: 'Running Logs' }
];

// ── I18N / COLOR HELPERS ──────────────────────────────────────────────────────

function tr(s) {
    if (s == null) return s;
    try { return (typeof _ === 'function') ? _(String(s)) : String(s); }
    catch (e) { return String(s); }
}

function tfmt(s) {
    var args = Array.prototype.slice.call(arguments, 1);
    var out = tr(s);
    var i = 0;
    return String(out).replace(/%[sd]/g, function() {
        return i < args.length ? String(args[i++]) : '';
    });
}

function themeColor(token, fallback) {
    try {
        var probe = document.createElement('span');
        probe.style.cssText = 'position:absolute;left:-9999px;visibility:hidden;color:var(' + token + ')';
        document.body.appendChild(probe);
        var c = window.getComputedStyle(probe).color;
        document.body.removeChild(probe);
        if (c && c !== 'rgba(0, 0, 0, 0)') return c;
    } catch (e) {}
    return fallback;
}

function radioBandKey(radio_id) {
    var r = (_data && _data.radios) ? _data.radios.find(function(x) { return x.id === radio_id; }) : null;
    if (r) {
        var b = String(r.band || '').toLowerCase();
        if (b === '2g' || b === '5g' || b === '6g') return b;
        if (r.freq) return r.freq < 3000 ? '2g' : r.freq < 5900 ? '5g' : '6g';
    }
    if (BANDS[radio_id]) return BANDS[radio_id].band;
    return 'other';
}

function radioBandLabel(radio_id) {
    var b = radioBandKey(radio_id);
    if (b === '2g') return '2.4 GHz';
    if (b === '5g') return '5 GHz';
    if (b === '6g') return '6 GHz';
    if (BANDS[radio_id]) return BANDS[radio_id].label;
    return radio_id;
}

function radioSortIndex(radio_id) {
    var m = String(radio_id || '').match(/(\d+)$/);
    return m ? parseInt(m[1], 10) : 9999;
}

function sortedRadioIds(v) {
    var arr = Array.isArray(v) ? v.slice() : (v ? String(v).trim().split(/\s+/).filter(Boolean) : []);
    arr.sort(function(a, b) {
        var d = radioSortIndex(a) - radioSortIndex(b);
        return d || String(a).localeCompare(String(b));
    });
    return arr;
}

function radioOptions(include6g) {
    var radios = (_data && _data.radios) ? _data.radios.slice() : [];
    if (!radios.length) {
        return [['radio0', '2.4 GHz'], ['radio1', '5 GHz']].concat(include6g === false ? [] : [['radio2', '6 GHz']]);
    }
    return radios.map(function(r) {
        var band = radioBandKey(r.id);
        if (include6g === false && band === '6g') return null;
        return [r.id, radioBandLabel(r.id)];
    }).filter(Boolean);
}

function allRadioIds() {
    return radioOptions().map(function(o) { return o[0]; });
}

function radioForBandKey(key) {
    var ids = allRadioIds();
    var found = (_data && _data.radios || []).find(function(r) {
        return radioBandKey(r.id) === key;
    });
    if (found) return found.id;
    var def = key === '2g' ? 'radio0' : key === '5g' ? 'radio1' : 'radio2';
    if (ids.indexOf(def) !== -1) return def;
    if (ids.length) return ids[0];
    return def;
}

var _channelListCache = {}; // 'rid|country' → parsed iw channels

function channelCacheKey(rid, country) {
    return rid + '|' + (country || '');
}

function radioCountryFor(rid) {
    var radios = (_data && _data.radios) || [];
    var r = radios.find(function(x) { return x.id === rid; });
    if (r && r.country) return r.country;
    return (radios[0] && radios[0].country) || '';
}

function channelBandFromFreq(freq) {
    freq = Number(freq);
    if (freq >= 2400 && freq < 2500) return '2g';
    if (freq >= 5150 && freq < 5925) return '5g';
    if (freq >= 5925 && freq <= 7125) return '6g';
    return 'other';
}

function channelsForBand(rid, list) {
    var band = radioBandKey(rid);
    var out = [], seen = {};
    (list || []).forEach(function(c) {
        if (!c || c.channel == null) return;
        if (c.freq != null && channelBandFromFreq(c.freq) !== band) return;
        if (c.dfs_state === 'disabled') return;
        var n = parseInt(c.channel, 10);
        if (!isFinite(n) || seen[n]) return;
        seen[n] = true;
        // iw prints radar/DFS details on indented lines after the channel line,
        // which parseIwChannels may not capture; derive 5 GHz DFS from frequency.
        var isDfs = !!c.dfs || (band === '5g' && c.freq >= 5260 && c.freq <= 5720);
        out.push({ channel: n, dfs: isDfs });
    });
    out.sort(function(a, b) { return a.channel - b.channel; });
    return out;
}

function channelOptsFromList(rid, list, current) {
    var out = [['auto', 'auto']];
    var seen = { auto: true };
    channelsForBand(rid, list).forEach(function(c) {
        var v = String(c.channel);
        if (seen[v]) return;
        seen[v] = true;
        out.push([v, v + (c.dfs ? ' (DFS)' : '')]);
    });
    if (current && current !== 'auto' && !seen[current]) out.push([current, current]);
    return out;
}

function staticChannelOptionsFor(rid) {
    var b = radioBandKey(rid);
    var out = [['auto', 'auto']];
    if (b === '2g') {
        for (var i = 1; i <= 13; i++) out.push([String(i), String(i)]);
        return out;
    }
    if (b === '6g') {
        for (var c = 1; c <= 233; c += 4) out.push([String(c), String(c)]);
        return out;
    }
    [36,40,44,48,52,56,60,64,100,104,108,112,116,120,124,128,132,136,140,144,149,153,157,161,165].forEach(function(c) {
        out.push([String(c), String(c) + (c >= 52 && c <= 144 ? ' (DFS)' : '')]);
    });
    return out;
}

function channelOptionsFor(rid) {
    var key = channelCacheKey(rid, radioCountryFor(rid));
    var cached = _channelListCache[key];
    if (Array.isArray(cached) && cached.length) return channelOptsFromList(rid, cached, null);
    return staticChannelOptionsFor(rid);
}

function applySelectOptions(sel, opts, value) {
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    opts.forEach(function(o) {
        var op = node('option', { value: o[0] }, o[1]);
        if (o[0] === value) op.setAttribute('selected', 'selected');
        sel.appendChild(op);
    });
    if (value != null) sel.value = value;
}

function loadChannelsForRadio(rid, country, onDone) {
    var key = channelCacheKey(rid, country);
    var cached = _channelListCache[key];
    if (Array.isArray(cached)) { onDone(cached); return; }
    if (cached && typeof cached.then === 'function') { cached.then(onDone); return; }
    var p = wireless.radio_get_channels(rid).then(function(res) {
        var list = (res && res.ok && Array.isArray(res.data)) ? res.data : [];
        if (list.length) _channelListCache[key] = list;
        else delete _channelListCache[key];
        return list;
    }).catch(function() {
        delete _channelListCache[key];
        return [];
    });
    _channelListCache[key] = p;
    p.then(onDone);
}

function fallbackChannelOptions(rid, current) {
    var opts = staticChannelOptionsFor(rid);
    if (current && current !== 'auto' && !opts.some(function(o) { return o[0] === current; }))
        opts.push([current, current]);
    return opts;
}

var WIFI_MODE_OPTS = [
    ['legacy', 'Legacy'],
    ['n',      'N'],
    ['ac',     'AC'],
    ['ax',     'AX'],
    ['be',     'BE']
];

function wifiModeFromHtmode(htmode) {
    var h = String(htmode || '').toUpperCase();
    if (!h) return 'be';
    if (h.indexOf('EHT') === 0) return 'be';
    if (h.indexOf('HE') === 0) return 'ax';
    if (h.indexOf('VHT') === 0) return 'ac';
    if (h.indexOf('HT') === 0) return 'n';
    return 'legacy';
}

function wifiModeSupportsBand(mode, band) {
    if (mode === 'ac') return band === '5g';
    if (mode === 'legacy' || mode === 'n') return band === '2g' || band === '5g';
    return band === '2g' || band === '5g' || band === '6g';
}

function wifiWidthFromHtmode(htmode) {
    var m = String(htmode || '').toUpperCase().match(/(\d+)/);
    return m ? m[1] : 'auto';
}

function wifiModeHtmode(mode, width) {
    if (mode === 'legacy') return 'NOHT';
    var w = width && width !== 'auto' ? width : '20';
    var prefix = mode === 'n' ? 'HT'
        : mode === 'ac' ? 'VHT'
        : mode === 'ax' ? 'HE'
        : 'EHT';
    return prefix + w;
}

function wifiHtmodeFromSelection(mode, width, currentHtmode) {
    if (mode === 'legacy') return 'NOHT';
    var curMode = wifiModeFromHtmode(currentHtmode);
    var curWidth = wifiWidthFromHtmode(currentHtmode);
    if (currentHtmode && mode === curMode && (width === curWidth || width === 'auto'))
        return currentHtmode;
    return wifiModeHtmode(mode, width);
}

function widthOptionsFor(rid, mode) {
    var b = radioBandKey(rid);
    if (mode) {
        if (!wifiModeSupportsBand(mode, b)) return [];
        if (mode === 'legacy') return [];
        var bandMax = b === '2g' ? 40 : b === '6g' ? 320 : 160;
        var modeMax = mode === 'n' ? 40 : mode === 'be' ? 320 : 160;
        var cap = Math.min(bandMax, modeMax);
        var out = [['auto', 'auto']];
        [20, 40, 80, 160, 320].forEach(function(w) {
            if (w <= cap) out.push([String(w), w + ' MHz']);
        });
        return out;
    }
    if (b === '2g') return [['auto','auto'],['20','20 MHz'],['40','40 MHz']];
    if (b === '6g') return [['auto','auto'],['20','20 MHz'],['40','40 MHz'],['80','80 MHz'],['160','160 MHz'],['320','320 MHz']];
    return [['auto','auto'],['20','20 MHz'],['40','40 MHz'],['80','80 MHz'],['160','160 MHz']];
}

function applyWidthOptionsForMode(widthSel, widthRow, rid, mode) {
    var cur = widthSel.value;
    var opts = widthOptionsFor(rid, mode);
    var next = opts.some(function(o) { return o[0] === cur; }) ? cur : (opts.length ? 'auto' : '');
    applySelectOptions(widthSel, opts, next);
    if (widthRow) widthRow.style.display = opts.length ? '' : 'none';
}

// Mode + channel-width controls for a fixed radio (network edit and radio cards).
function createFixedRadioModeControls(rid, currentHtmode) {
    var band = radioBandKey(rid);
    var modeSel = selectEl(WIFI_MODE_OPTS, wifiModeFromHtmode(currentHtmode));
    Array.from(modeSel.options).forEach(function(opt) {
        if (!wifiModeSupportsBand(opt.value, band)) opt.disabled = true;
    });
    modeSel.classList.add('wm-radio-select');
    var widthSel = selectEl(widthOptionsFor(rid, modeSel.value), 'auto');
    var curWidth = wifiWidthFromHtmode(currentHtmode);
    if (Array.from(widthSel.options).some(function(o) { return o.value === curWidth; }))
        widthSel.value = curWidth;
    else if (widthSel.options.length)
        widthSel.value = 'auto';
    widthSel.classList.add('wm-radio-select');
    var widthRow = formRow('Channel width', widthSel);
    if (!widthSel.options.length) widthRow.style.display = 'none';
    modeSel.addEventListener('change', function() {
        applyWidthOptionsForMode(widthSel, widthRow, rid, modeSel.value);
    });
    return { modeSel: modeSel, widthSel: widthSel, widthRow: widthRow };
}

// Probe hostapd / wpa_supplicant capabilities through LuCI's system feature API.
// Unknown sub-features default to the caller's fallback (true for legacy modes,
// false for OWE) so the dropdown stays useful on older LuCI versions.
function secFeature(component, name, fallback) {
    try {
        if (typeof L !== 'undefined' && L && typeof L.hasSystemFeature === 'function') {
            var v = name ? L.hasSystemFeature(component, name)
                         : L.hasSystemFeature(component);
            if (v !== null && v !== undefined) return !!v;
        }
    } catch (e) {}
    return fallback !== false;
}

// Build security-mode options matching what the current router actually supports.
// role: 'ap' (hostapd) or 'sta' (wpa_supplicant); rid selects the radio band.
// opts.force6g restricts options for an MLO/STA profile with a 6 GHz link.
function encOptionsFor(rid, role, current, opts) {
    opts = opts || {};
    var band = opts.force6g ? '6g' : radioBandKey(rid);
    var isSta = role === 'sta';
    var comp = isSta ? 'wpasupplicant' : 'hostapd';

    var hasBase = secFeature(comp, null, true);
    var hasSae = secFeature(comp, 'sae', true);
    var hasOwe = secFeature(comp, 'owe', false);
    var hasSaeCompat = !isSta && hasSae && secFeature(comp, 'sae_compat', true);

    var entries = [];
    if (hasBase) {
        if (band !== '6g')
            entries.push({ id: 'psk2', label: 'WPA2-PSK', level: 'strong security', weight: 35 });
        if (hasSae)
            entries.push({ id: 'sae', label: 'WPA3-SAE', level: 'strong security', weight: 31 });
        if (hasSae && band !== '6g')
            entries.push({ id: 'sae-mixed', label: 'WPA2-PSK/WPA3-SAE Mixed Mode', level: 'strong security', weight: 30 });
        if (hasSaeCompat && band !== '6g')
            entries.push({ id: 'sae-compat', label: 'WPA2-PSK/WPA3-SAE Compatibility Mode', level: 'strong security', weight: 30 });
        if (band !== '6g') {
            entries.push({ id: 'psk-mixed', label: 'WPA-PSK/WPA2-PSK Mixed Mode', level: 'medium security', weight: 22 });
            entries.push({ id: 'psk', label: 'WPA-PSK', level: 'weak security', weight: 12 });
        }
    }
    if (hasOwe)
        entries.push({ id: 'owe', label: 'OWE', level: 'open network', weight: 1 });
    if (band !== '6g')
        entries.push({ id: 'none', label: 'No Encryption', level: 'open network', weight: 0 });

    entries.sort(function(a, b) { return b.weight - a.weight; });
    var out = entries.map(function(e) {
        return [e.id, tr(e.label) + ' (' + tr(e.level) + ')'];
    });
    if (current && !out.some(function(o) { return o[0] === current; }))
        out.push([current, ENC_LABEL[current] || current]);
    return out;
}

// ── ADVANCED SECURITY & ROAMING HELPERS ───────────────────────────────────────

var FE_PMF_REQUIRED = { 'sae': 1, 'owe': 1, 'sae-ext': 1 };
var FE_PMF_MIXED    = { 'sae-mixed': 1, 'sae-ext-mixed': 1, 'sae-compat': 1 };
var FE_PMF_ALLOWED  = {
    'sae': 1, 'owe': 1, 'sae-ext': 1,
    'sae-mixed': 1, 'sae-ext-mixed': 1, 'sae-compat': 1,
    'psk2': 1, 'psk-mixed': 1, 'wpa2': 1, 'wpa-mixed': 1
};
var FE_FT_ENC = {
    'psk2': 1, 'psk-mixed': 1, 'sae': 1, 'sae-mixed': 1,
    'sae-ext': 1, 'sae-ext-mixed': 1, 'sae-compat': 1,
    'wpa2': 1, 'wpa-mixed': 1
};
var FE_GUEST_ENC = {
    'psk2': 1, 'psk-mixed': 1, 'sae': 1, 'sae-mixed': 1,
    'sae-ext': 1, 'sae-ext-mixed': 1, 'sae-compat': 1
};

function fePmfDefault(enc) {
    if (FE_PMF_REQUIRED[enc] || FE_PMF_MIXED[enc]) return '2';
    return '0';
}

function fePmfInfo(enc) {
    if (FE_PMF_REQUIRED[enc])
        return { visible: true, def: '2', opts: [['2', 'Required (WPA3)']] };
    if (FE_PMF_MIXED[enc])
        return { visible: true, def: '2', opts: [['1', 'Optional'], ['2', 'Required']] };
    if (FE_PMF_ALLOWED[enc])
        return { visible: true, def: '0', opts: [['0', 'Disabled'], ['1', 'Optional'], ['2', 'Required']] };
    return { visible: false, def: '0', opts: [['0', 'Disabled']] };
}

function fePmfLabel(v, enc) {
    var val = (v !== null && v !== undefined && v !== '') ? String(v) : fePmfDefault(enc);
    return val === '2' ? 'Required' : val === '1' ? 'Optional' : 'Disabled';
}

function feHostapdRoaming() {
    return {
        r: secFeature('hostapd', '11r', true) || secFeature('hostapd', 'eap', true),
        k: secFeature('hostapd', 'eap', true),
        v: secFeature('hostapd', '11v', true)
    };
}

function feGuestEncOptionsFor(rid, current) {
    var all = encOptionsFor(rid, 'ap', null);
    var out = all.filter(function(o) { return !!FE_GUEST_ENC[o[0]]; });
    if (current && FE_GUEST_ENC[current] && !out.some(function(o) { return o[0] === current; }))
        out.push([current, ENC_LABEL[current] || current]);
    return out;
}

function feGuestEncDefault(rid) {
    return radioBandKey(rid) === '6g' ? 'sae' : 'psk2';
}

function generateGuestPassword() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var out = '';
    try {
        var arr = new Uint32Array(12);
        (window.crypto || window.msCrypto).getRandomValues(arr);
        for (var i = 0; i < 12; i++) out += chars[arr[i] % chars.length];
    } catch (e) {
        for (var j = 0; j < 12; j++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
}

function roamingDetailItems(iface, enc) {
    var items = [];
    var advanced = !!(iface.ieee80211r || iface.ieee80211k || iface.bss_transition);
    if (FE_PMF_ALLOWED[enc])
        items.push(['PMF (802.11w)', fePmfLabel(iface.ieee80211w, enc)]);
    if (advanced || iface.ieee80211r) {
        items.push(['802.11r fast roaming', iface.ieee80211r ? 'Yes' : 'No']);
        if (iface.ieee80211r) {
            items.push(['Mobility domain', iface.mobility_domain || 'Auto']);
            items.push(['FT over DS', iface.ft_over_ds === false ? 'No' : 'Yes']);
        }
        items.push(['802.11k RRM', iface.ieee80211k ? 'Yes' : 'No']);
        items.push(['802.11v BSS transition', iface.bss_transition ? 'Yes' : 'No']);
    }
    if (iface.dtim_period !== null && iface.dtim_period !== undefined)
        items.push(['DTIM period', String(iface.dtim_period)]);
    return items;
}

// ── DOM HELPERS ───────────────────────────────────────────────────────────────

function node(tag, attrs) {
    attrs = attrs || {};
    var safeAttrs = {};
    Object.keys(attrs).forEach(function(k) {
        if (k === 'title' || k === 'placeholder' || k === 'aria-label')
            safeAttrs[k] = typeof attrs[k] === 'string' ? tr(attrs[k]) : attrs[k];
        else
            safeAttrs[k] = attrs[k];
    });
    var el = E(tag, safeAttrs);
    for (var i = 2; i < arguments.length; i++) {
        var c = arguments[i];
        if (c == null) continue;
        if (Array.isArray(c)) {
            c.forEach(function(x) {
                if (x != null) el.appendChild(typeof x === 'string' ? document.createTextNode(tr(x)) : x);
            });
        } else {
            el.appendChild(typeof c === 'string' ? document.createTextNode(tr(c)) : c);
        }
    }
    return el;
}

function sp(text, style) { return node('span', style ? { style: style } : {}, text); }
function spClass(text, cls) { return node('span', { 'class': cls || '' }, text); }

var WM_ICON_PATHS = {
    chevron: 'M6 9l6 6 6-6',
    trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5',
    edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
    power: 'M12 3v9M6.4 6.4a8 8 0 1 0 11.2 0'
};

function iconSvg(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'wm-icon');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', WM_ICON_PATHS[name] || WM_ICON_PATHS.chevron);
    svg.appendChild(path);
    return svg;
}

function chevronEl(extraClass) {
    var el = node('span', { 'class': 'wm-chevron' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': 'true' });
    el.appendChild(iconSvg('chevron'));
    return el;
}

function iconBtn(iconName, label, onclick, extraClass) {
    var el = node('button', {
        type: 'button',
        'class': 'wm-icon-btn' + (extraClass ? ' ' + extraClass : ''),
        title: label,
        'aria-label': label
    });
    el.appendChild(iconSvg(iconName));
    el.onclick = onclick;
    return el;
}

function div(style) {
    var el = node('div', style ? { style: style } : {});
    for (var i = 1; i < arguments.length; i++) {
        var c = arguments[i];
        if (c == null) continue;
        if (Array.isArray(c)) {
            c.forEach(function(x) {
                if (x != null) el.appendChild(typeof x === 'string' ? document.createTextNode(tr(x)) : x);
            });
        } else {
            el.appendChild(typeof c === 'string' ? document.createTextNode(tr(c)) : c);
        }
    }
    return el;
}

function bandPill(radio_id, extraClass) {
    var band = radioBandKey(radio_id);
    return node('span', {
        'class': 'wm-band-pill wm-band-' + band + (extraClass ? ' ' + extraClass : ''),
        style: 'margin-right:4px'
    }, radioBandLabel(radio_id));
}

function statusBadge(state) {
    var s = (state || '').toUpperCase();
    var label = s === 'ENABLED'      ? 'Enabled'
              : s === 'UP'          ? 'Running'
              : s === 'DISABLED'    ? 'Disabled'
              : s === 'DOWN'        ? 'Stopped'
              : s === 'INIT_FAILED' ? 'Config error'
              : s === 'SCANNING'    ? 'Scanning…'
              : s === 'DISCONNECTED'? 'Disconnected'
              : (state || 'Unknown');
    var cls = (s === 'ENABLED' || s === 'UP')                              ? 'wm-badge-ok'
            : (s === 'DISABLED')                                            ? 'wm-badge-neutral'
            : (s === 'INIT_FAILED' || s === 'SCANNING' || s === 'DISCONNECTED') ? 'wm-badge-warn'
            : 'wm-badge-danger';
    return node('span', { 'class': 'wm-badge ' + cls }, label);
}

function encLabel(enc) { return tr(ENC_LABEL[enc] || enc || 'Open'); }

function signalBars(dbm) {
    if (dbm == null) return sp('—', 'color:var(--wm-faint)');
    var bars  = dbm >= -50 ? 4 : dbm >= -65 ? 3 : dbm >= -75 ? 2 : 1;
    var color = bars === 4 ? 'var(--wm-ok)' : bars === 3 ? 'var(--wm-accent)' : bars === 2 ? 'var(--wm-warn)' : 'var(--wm-danger)';
    var wrap  = node('span', { 'class': 'wm-sig-bars' });
    for (var i = 1; i <= 4; i++) {
        wrap.appendChild(node('span', {
            'class': 'wm-sig-bar',
            style: 'background:' + (i <= bars ? color : 'var(--wm-border-strong)') +
                   ';height:' + (i * 3 + 2) + 'px'
        }));
    }
    return node('span', {}, wrap, sp(dbm + ' dBm', 'color:' + color + ';font-size:12px'));
}

// ── SIGNAL HISTORY ────────────────────────────────────────────────────────────

var SIG_HIST_MAX = 20;

function sigColor(dbm) {
    if (dbm == null) return 'var(--wm-faint)';
    return dbm >= -50 ? 'var(--wm-ok)' : dbm >= -65 ? 'var(--wm-accent)' : dbm >= -75 ? 'var(--wm-warn)' : 'var(--wm-danger)';
}

function sigHistPush(ifname, dbm) {
    if (!_signalHistory[ifname]) _signalHistory[ifname] = [];
    var h = _signalHistory[ifname];
    h.push(dbm != null ? dbm : null);
    if (h.length > SIG_HIST_MAX) h.shift();
}

function sigHistStats(ifname) {
    var vals = (_signalHistory[ifname] || []).filter(function(v) { return v != null; });
    if (!vals.length) return null;
    var min = vals[0], max = vals[0], sum = 0;
    vals.forEach(function(v) { if (v < min) min = v; if (v > max) max = v; sum += v; });
    return { min: min, max: max, avg: Math.round(sum / vals.length) };
}

function renderSignalHistory(ifname, sparkEl, statsEl) {
    var h = _signalHistory[ifname] || [];
    var CHARS = '▁▂▃▄▅▆▇█';
    while (sparkEl.firstChild) sparkEl.removeChild(sparkEl.firstChild);
    if (!h.length) { sparkEl.appendChild(sp('·', 'color:var(--wm-faint)')); statsEl.textContent = ''; return; }
    h.forEach(function(dbm) {
        var idx = dbm == null ? 0 : Math.min(7, Math.max(0, Math.round((dbm + 90) / 45 * 7)));
        sparkEl.appendChild(node('span', { style: 'color:' + sigColor(dbm) }, CHARS[idx]));
    });
    var st = sigHistStats(ifname);
    statsEl.textContent = st ? tfmt('min %s · avg %s · max %s dBm', st.min, st.avg, st.max) : '';
}

function utilHistPush(radioId, pct) {
    if (!_utilHistory[radioId]) _utilHistory[radioId] = [];
    var h = _utilHistory[radioId];
    h.push(pct != null ? pct : null);
    if (h.length > SIG_HIST_MAX) h.shift();
}

function utilColor(pct) {
    if (pct == null) return 'var(--wm-faint)';
    if (pct < 30)   return 'var(--wm-ok)';
    if (pct < 60)   return 'var(--wm-warn)';
    return 'var(--wm-danger)';
}

function renderUtilHistory(radioId, sparkEl, statsEl) {
    var h = _utilHistory[radioId] || [];
    var CHARS = '▁▂▃▄▅▆▇█';
    while (sparkEl.firstChild) sparkEl.removeChild(sparkEl.firstChild);
    if (!h.length) { sparkEl.appendChild(sp('·', 'color:var(--wm-faint)')); statsEl.textContent = ''; return; }
    h.forEach(function(pct) {
        var idx = pct == null ? 0 : Math.min(7, Math.max(0, Math.round(pct / 100 * 7)));
        sparkEl.appendChild(node('span', { style: 'color:' + utilColor(pct) }, CHARS[idx]));
    });
    var vals = h.filter(function(v) { return v != null; });
    if (vals.length) {
        var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
        var avg = Math.round(vals.reduce(function(a, b) { return a + b; }, 0) / vals.length);
        statsEl.textContent = tfmt('min %s · avg %s · max %s%%', min, avg, max);
    } else {
        statsEl.textContent = '';
    }
}

function genBadge(htmode) {
    var h = (htmode || '').toUpperCase();
    var mode, fg, bg;
    if      (h.indexOf('EHT') >= 0) { mode = 'WiFi 7'; fg = 'var(--wm-purple)'; bg = 'var(--wm-accent-soft)'; }
    else if (h.indexOf('HE')  >= 0) { mode = 'WiFi 6'; fg = 'var(--wm-info)';   bg = 'var(--wm-accent-soft)'; }
    else if (h.indexOf('VHT') >= 0) { mode = 'WiFi 5'; fg = 'var(--wm-ok)';     bg = 'var(--wm-ok-soft)'; }
    else if (h.indexOf('HT')  >= 0) { mode = 'WiFi 4'; fg = 'var(--wm-muted)';  bg = 'var(--wm-neutral-soft)'; }
    else return null;
    return sp(mode, 'font-size:11px;padding:1px 6px;background:' + bg + ';color:' + fg + ';border-radius:3px;flex-shrink:0');
}

// WiFi generation badge auto-detected from iw bitrate string (e.g. "2401.9 MBit/s 160MHz EHT-MCS 11...")
function modeBadge(bitrateStr, isMld) {
    if (!bitrateStr) return null;
    var s = String(bitrateStr).toUpperCase();
    var mode, fg, bg;
    if      (s.indexOf('EHT') >= 0)  { mode = isMld ? 'WiFi 7' : 'EHT'; fg = 'var(--wm-purple)'; bg = 'var(--wm-accent-soft)'; }
    else if (s.indexOf(' HE')  >= 0) { mode = 'WiFi 6'; fg = 'var(--wm-info)';   bg = 'var(--wm-accent-soft)'; }
    else if (s.indexOf('VHT')  >= 0) { mode = 'WiFi 5'; fg = 'var(--wm-ok)';     bg = 'var(--wm-ok-soft)'; }
    else if (s.indexOf('MCS')  >= 0) { mode = 'WiFi 4'; fg = 'var(--wm-muted)';  bg = 'var(--wm-neutral-soft)'; }
    else                             { mode = 'Legacy'; fg = 'var(--wm-faint)';  bg = 'var(--wm-neutral-soft)'; }
    return sp(mode, 'font-size:11px;padding:1px 6px;background:' + bg + ';color:' + fg + ';border-radius:3px;flex-shrink:0');
}

// Map client link_id → radio id using AP MLD link freq data
function clientLinkBand(ifname, link_id, data) {
    var mld = (data.mlds || []).find(function(m) { return m.ifname === ifname; });
    if (!mld) return null;
    var apLink = (mld.links || []).find(function(l) { return l.link_id === link_id; });
    if (!apLink || !apLink.freq) return null;
    return radioForBandKey(apLink.freq < 3000 ? '2g' : apLink.freq < 5925 ? '5g' : '6g');
}

// ── NEG-TTLM (MLO client details) ─────────────────────────────────────────────

var NEG_TTLM_BANDS = { 0: '2.4G', 1: '5G', 2: '6G' };
var NEG_TTLM_AC_GROUPS = [
    { label: 'Background', short: 'BK', tids: [1, 2] },
    { label: 'Best Effort', short: 'BE', tids: [0, 3] },
    { label: 'Video',       short: 'VI', tids: [4, 5] },
    { label: 'Voice',       short: 'VO', tids: [6, 7] }
];

function ttlmBitmaskToLinks(mask) {
    var n = parseInt(mask, 10);
    if (!isFinite(n) || n <= 0) return '—';
    var parts = [];
    for (var i = 0; i < 16; i++) {
        if (n & (1 << i)) parts.push(NEG_TTLM_BANDS[i] || ('L' + i));
    }
    return parts.length ? parts.join('+') : '—';
}

function buildNegTtlmTable(ttlm) {
    if (!ttlm || !ttlm.active || !ttlm.tids || !ttlm.tids.length) return null;

    var tidMap = {};
    ttlm.tids.forEach(function(t) {
        if (t && t.tid != null) tidMap[t.tid] = t;
    });

    var tbl = node('table', { 'class': 'wm-ttlm-table' });
    tbl.appendChild(node('tr', {},
        node('td', { 'class': 'wm-ttlm-th' }, 'AC'),
        node('td', { 'class': 'wm-ttlm-th' }, 'Uplink'),
        node('td', { 'class': 'wm-ttlm-th' }, 'Downlink')
    ));

    var rowsAdded = 0;
    function addRow(label, uplink, downlink) {
        rowsAdded++;
        tbl.appendChild(node('tr', {},
            node('td', { 'class': 'wm-ttlm-td' },
                node('span', { 'class': 'wm-ttlm-ac' }, label)),
            node('td', { 'class': 'wm-ttlm-td wm-ttlm-val' }, ttlmBitmaskToLinks(uplink)),
            node('td', { 'class': 'wm-ttlm-td wm-ttlm-val' }, ttlmBitmaskToLinks(downlink))
        ));
    }

    NEG_TTLM_AC_GROUPS.forEach(function(ac) {
        var entries = ac.tids.map(function(tid) { return tidMap[tid]; }).filter(Boolean);
        if (!entries.length) return;
        var unique = {};
        entries.forEach(function(t) {
            unique[String(t.uplink) + '|' + String(t.downlink)] = true;
        });
        if (Object.keys(unique).length === 1) {
            addRow(ac.short, entries[0].uplink, entries[0].downlink);
        } else {
            entries.forEach(function(t) {
                addRow(ac.short + ' ' + t.tid, t.uplink, t.downlink);
            });
        }
    });

    return rowsAdded ? tbl : null;
}

// Lazy Neg-TTLM block for an MLMR client. Uses the client's own hostapd interface
// and caches results briefly so 10s polling does not call hostapd_cli continuously.
function renderNegTtlm(c, data) {
    var wrap = node('div', { 'class': 'wm-ttlm' });
    wrap.appendChild(spClass('Neg-TTLM', 'wm-ttlm-title'));
    var bodyEl = node('div', {});
    wrap.appendChild(bodyEl);

    function show(ttlm) {
        while (bodyEl.firstChild) bodyEl.removeChild(bodyEl.firstChild);
        var tbl = buildNegTtlmTable(ttlm);
        if (!tbl) {
            bodyEl.appendChild(spClass('Neg-TTLM inactive', 'wm-ttlm-hint'));
            return;
        }
        bodyEl.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
    }

    var ifname = c.ifname;
    if (!ifname) {
        var mld = ((data && data.mlds) || []).find(function(m) {
            return m.mode === 'ap' && m.ifname;
        });
        ifname = mld && mld.ifname;
    }
    if (!ifname) {
        bodyEl.appendChild(spClass('Neg-TTLM inactive', 'wm-ttlm-hint'));
        return wrap;
    }

    var cached = _negTtlmCache[c.mac];
    if (cached) show(cached.data);
    else bodyEl.appendChild(spClass('Loading…', 'wm-faint'));

    if (!cached || Date.now() - cached.ts > 30000) {
        wireless.hostapd_get_neg_ttlm(ifname, c.mac).then(function(res) {
            var d = (res && res.ok && res.data) ? res.data : { active: false, tids: [] };
            _negTtlmCache[c.mac] = { ts: Date.now(), data: d };
            show(d);
        }).catch(function() {
            var d = { active: false, tids: [] };
            _negTtlmCache[c.mac] = { ts: Date.now(), data: d };
            show(d);
        });
    }
    return wrap;
}

// Parse iw bitrate string → {speed:'2402 Mbit/s', detail:'EHT MCS11 NSS2'}
function parseBitrate(s) {
    if (!s) return null;
    var m = s.match(/^([\d.]+)\s*MBit\/s/i);
    if (!m) return { speed: s, detail: null };
    var speed = Math.round(parseFloat(m[1])) + ' Mbit/s';
    var detail = '';
    var ehtM = s.match(/EHT-MCS\s*(\d+)/i), ehtN = s.match(/EHT-NSS\s*(\d+)/i);
    var heM  = s.match(/HE-MCS\s*(\d+)/i),  heN  = s.match(/HE-NSS\s*(\d+)/i);
    var vhtM = s.match(/VHT-MCS\s*(\d+)/i), vhtN = s.match(/VHT-NSS\s*(\d+)/i);
    if      (ehtM) detail = 'EHT MCS' + ehtM[1] + (ehtN ? ' NSS' + ehtN[1] : '');
    else if (heM)  detail = 'HE MCS'  + heM[1]  + (heN  ? ' NSS' + heN[1]  : '');
    else if (vhtM) detail = 'VHT MCS' + vhtM[1] + (vhtN ? ' NSS' + vhtN[1] : '');
    else { var htM = s.match(/MCS\s*(\d+)/); if (htM) detail = 'MCS' + htM[1] + (s.indexOf('short GI') >= 0 ? ' SGI' : ''); }
    return { speed: speed, detail: detail || null };
}

// Best signal for display: per-link signals for MLO (top-level iw signal is 0 for MLO)
function bestClientSignal(c) {
    if (c.links && c.links.length) {
        var sigs = c.links.map(function(l) { return l.signal; }).filter(function(s) { return typeof s === 'number' && s < 0; });
        if (sigs.length) return Math.max.apply(null, sigs);
    }
    return (c.signal === 0) ? null : c.signal;
}

// Best RX speed for header (highest link RX rate)
function bestClientSpeed(c) {
    var best = 0, bestStr = null;
    var cands = [];
    if (c.links && c.links.length) c.links.forEach(function(lk) { if (lk.rx_bitrate) cands.push(lk.rx_bitrate); });
    if (!cands.length && c.rx_bitrate) cands.push(c.rx_bitrate);
    cands.forEach(function(s) {
        var p = parseBitrate(s);
        if (!p) return;
        var n = parseInt(p.speed);
        if (!isNaN(n) && n > best) { best = n; bestStr = p.speed; }
    });
    return bestStr;
}

function bestClientDetail(c) {
    var cands = [];
    if (c.links && c.links.length) c.links.forEach(function(lk) { if (lk.tx_bitrate) cands.push(lk.tx_bitrate); });
    if (!cands.length && c.tx_bitrate) cands.push(c.tx_bitrate);
    var best = 0, bestDetail = null;
    cands.forEach(function(s) {
        var p = parseBitrate(s);
        if (!p || !p.detail) return;
        var n = parseInt(p.speed);
        if (!isNaN(n) && n > best) { best = n; bestDetail = p.detail; }
    });
    return bestDetail;
}

function wpaLabel(state) {
    if (!state || state === 'DISCONNECTED') return tr('Disconnected');
    if (state === 'COMPLETED') return tr('Connected');
    if (state === 'SCANNING')  return tr('Scanning...');
    if (state === 'ASSOCIATING' || state === 'AUTHENTICATING') return tr('Connecting...');
    return state;
}

function decodeMldLinks(bitmap) {
    if (bitmap == null) return '—';
    var bands = [];
    if (bitmap & 1) bands.push('2.4G');
    if (bitmap & 2) bands.push('5G');
    if (bitmap & 4) bands.push('6G');
    return bands.length ? bands.join(' + ') : String(bitmap);
}

function fmtMbps(v) {
    if (v < 0.05) return '0.0';
    if (v >= 100)  return Math.round(v) + '';
    if (v >= 10)   return v.toFixed(1);
    return v.toFixed(2);
}

function fmtBytes(v) {
    v = Number(v);
    if (!isFinite(v) || v < 0) return '—';
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    if (i === 0) return Math.round(v) + ' B';
    var digits = v >= 100 ? 0 : (v >= 10 ? 1 : 2);
    return v.toFixed(digits) + ' ' + units[i];
}

function fmtRate(bps) {
    if (bps == null || !isFinite(bps) || bps < 0) return '—';
    return fmtBytes(bps) + '/s';
}

// Estimate per-client throughput from cumulative byte counters between polls.
function applyClientRates(clients) {
    var now = Date.now();
    var nextPrev = {};
    var nextRates = {};
    (clients || []).forEach(function(c) {
        if (!c || !c.mac) return;
        if (c.tx_bytes == null && c.rx_bytes == null) return;
        var key = String(c.mac).toLowerCase();
        var prev = _clientRatePrev[key];
        var cur = {
            ts: now,
            tx: c.tx_bytes != null ? Number(c.tx_bytes) : null,
            rx: c.rx_bytes != null ? Number(c.rx_bytes) : null
        };
        var down = null, up = null;
        if (prev && now > prev.ts) {
            var dt = (now - prev.ts) / 1000;
            if (cur.tx != null && prev.tx != null && cur.tx >= prev.tx)
                down = (cur.tx - prev.tx) / dt;
            if (cur.rx != null && prev.rx != null && cur.rx >= prev.rx)
                up = (cur.rx - prev.rx) / dt;
        }
        nextPrev[key] = cur;
        nextRates[key] = { down: down, up: up, ts: now };
    });
    _clientRatePrev = nextPrev;
    _clientRates = nextRates;
}

function clientRadioIds(c, data) {
    var ids = [];
    function add(rid) { if (rid && ids.indexOf(rid) < 0) ids.push(rid); }
    if (c.links && c.links.length) {
        c.links.forEach(function(lk) {
            add(clientLinkBand(c.ifname, lk.link_id, data));
        });
    }
    if (!ids.length && c.ifname) {
        var iface = (data.ifaces || []).find(function(f) { return f.ifname === c.ifname; });
        if (iface && iface.device) sortedRadioIds(iface.device).forEach(add);
        if (!ids.length) {
            var mld = (data.mlds || []).find(function(m) { return m.ifname === c.ifname; });
            if (mld && mld.radios) mld.radios.forEach(add);
        }
    }
    return ids;
}

function drawSparkline(canvas, rxBuf, txBuf) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    var n = Math.max(rxBuf.length, txBuf.length);
    if (n < 2) return;
    var maxVal = 0;
    for (var i = 0; i < rxBuf.length; i++) if (rxBuf[i] > maxVal) maxVal = rxBuf[i];
    for (var i = 0; i < txBuf.length; i++) if (txBuf[i] > maxVal) maxVal = txBuf[i];
    if (maxVal === 0) return;
    function drawLine(buf, color) {
        if (buf.length < 2) return;
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        for (var i = 0; i < buf.length; i++) {
            var x = (i / (n - 1)) * (w - 2) + 1;
            var y = h - 2 - (buf[i] / maxVal) * (h - 4);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    drawLine(txBuf, themeColor('--wm-accent', '#2f6fed'));
    drawLine(rxBuf, themeColor('--wm-ok', '#1f7a4d'));
}

function rssiMloPush(ifname, links) {
    if (!_rssiMloBufs[ifname]) _rssiMloBufs[ifname] = {};
    var buf = _rssiMloBufs[ifname];
    (links || []).forEach(function(lk) {
        var id = lk.link_id;
        if (!buf[id]) buf[id] = [];
        var sig = (typeof lk.signal === 'number' && lk.signal < 0) ? lk.signal : null;
        buf[id].push(sig);
        if (buf[id].length > 30) buf[id].shift();
    });
}

function drawRssiSparkline(canvas, ifname, links) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = themeColor('--wm-surface-2', '#eceef2');
    ctx.fillRect(0, 0, W, H);
    var buf = _rssiMloBufs[ifname] || {};
    var MIN = -85, MAX = -35;
    (links || []).forEach(function(lk) {
        var data = buf[lk.link_id] || [];
        if (data.length < 2) return;
        var freq = lk.freq || 0;
        var color = freq < 3000 ? themeColor('--wm-band-2g-fg', '#1d4ed8')
                  : freq < 5950 ? themeColor('--wm-band-5g-fg', '#157347')
                  : themeColor('--wm-band-6g-fg', '#9a5b00');
        ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
        var drawn = false;
        for (var i = 0; i < data.length; i++) {
            var v = data[i];
            if (v === null) { drawn = false; continue; }
            var x = (W - 2) * i / (data.length - 1) + 1;
            var y = H - 2 - ((v - MIN) / (MAX - MIN)) * (H - 4);
            y = Math.max(1, Math.min(H - 1, y));
            if (!drawn) { ctx.moveTo(x, y); drawn = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
    });
}

function card() {
    var el = node('div', { 'class': 'wm-card' });
    for (var i = 0; i < arguments.length; i++) {
        var c = arguments[i];
        if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(tr(c)) : c);
    }
    return el;
}

function rowEl(left, right) {
    var el = node('div', { style: 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 10px;margin-bottom:4px' });
    if (left)  el.appendChild(typeof left  === 'string' ? sp(left,  'color:var(--wm-muted);font-size:12px') : left);
    if (right) el.appendChild(typeof right === 'string' ? sp(right, 'color:var(--wm-text);font-size:13px') : right);
    return el;
}

function lbl(text) { return sp(text, 'color:var(--wm-muted);font-size:12px'); }
function val(text) { return sp(String(text == null ? '—' : text), 'color:var(--wm-text);font-size:13px'); }
function muted(text) { return sp(text, 'color:var(--wm-faint);font-size:12px'); }
function strong(text) { return node('strong', { style: 'color:var(--wm-strong)' }, text); }

function btn(text, color, onclick) {
    var variant = 'wm-btn-primary';
    if (color === '#6b1c1c' || color === 'var(--wm-danger)') variant = 'wm-btn-danger';
    else if (color === '#1e2a3a' || color === '#1a2a3a' || color === '#555' ||
             color === 'var(--wm-border)' || color === 'var(--wm-muted)' ||
             color === 'var(--wm-faint)' || color === 'var(--wm-surface-2)') variant = 'wm-btn-secondary';
    else if (color === '#f5a623' || color === 'var(--wm-warn)') variant = 'wm-btn-warning';
    var el = node('button', {
        type: 'button',
        'class': 'wm-btn ' + variant
    }, text);
    el.onclick = onclick;
    return el;
}
function btnDanger(text, onclick)    { return btn(text, '#6b1c1c', onclick); }
function btnSecondary(text, onclick) { return btn(text, '#1e2a3a', onclick); }

function inputField(value, placeholder, type) {
    return node('input', {
        type: type || 'text', value: value || '', placeholder: placeholder || '',
        'class': 'wm-input'
    });
}

function pwdWrap(input, short) {
    input.type = 'password';
    var visible = false;
    var toggle = node('button', {
        type: 'button',
        'class': 'wm-pwd-toggle'
    }, 'Show');
    toggle.onclick = function() {
        visible = !visible;
        input.type = visible ? 'text' : 'password';
        toggle.textContent = tr(visible ? 'Hide' : 'Show');
    };
    if (short) {
        input.classList.add('wm-input-short');
    } else {
        input.style.flex = '1';
    }
    input.style.minWidth = '0';
    return node('div', { 'class': 'wm-pwd-wrap' }, input, toggle);
}

function selectEl(opts, cur) {
    var el = node('select', { 'class': 'wm-select' });
    opts.forEach(function(o) {
        var op = node('option', { value: o[0] }, o[1]);
        if (o[0] === cur) op.setAttribute('selected', 'selected');
        el.appendChild(op);
    });
    return el;
}

// Network name dropdown with preset options + optional custom text entry.
// AP mode: lan/guest/iot  |  STA/uplink mode: wwan/lan
// Returns a div element with ._getValue() method for reading current value.
function networkSel(currentVal, forSTA) {
    var OPTS = forSTA
        ? [['wwan','wwan (uplink)'],['lan','lan'],['guest','guest'],['custom','custom…']]
        : [['lan','lan'],['guest','guest'],['iot','iot'],['custom','custom…']];
    var val  = currentVal || (forSTA ? 'wwan' : 'lan');
    var inList = OPTS.some(function(o) { return o[0] === val; });
    var sel     = selectEl(OPTS, inList ? val : 'custom');
    var customIn = inputField(inList ? '' : val, 'enter network name');
    customIn.classList.add('wm-input-short');
    var customField = node('div', { 'class': 'wm-network-custom' },
        node('label', { 'class': 'wm-network-custom-label' }, 'Network name'),
        customIn);
    customField.style.display = (sel.value === 'custom') ? '' : 'none';
    sel.addEventListener('change', function() {
        customField.style.display = sel.value === 'custom' ? '' : 'none';
    });
    var wrap = node('div', { 'class': 'wm-network-wrap', style: 'width:100%' }, sel, customField);
    wrap._getValue = function() { return sel.value === 'custom' ? customIn.value.trim() : sel.value; };
    return wrap;
}

function formRow(lbl_text, inp) {
    var el = node('div', { 'class': 'wm-form-row' });
    if (inp && inp.classList && inp.classList.contains('wm-network-wrap'))
        el.classList.add('wm-form-row-network');
    el.appendChild(node('label', { 'class': 'wm-form-label' }, lbl_text));
    el.appendChild(node('div', { 'class': 'wm-form-control' }, inp));
    return el;
}

function formRowWithHint(lbl_text, inp, hint_text) {
    return node('div', {},
        formRow(lbl_text, inp),
        sp(hint_text, 'display:block;color:var(--wm-muted);font-size:11px;line-height:1.5;margin:-4px 0 6px'));
}

function inlineErr(msg) { return node('div', { 'class': 'wm-error-text', style: 'margin-top:5px' }, msg); }

function successBadge(msg) {
    var el = node('span', { 'class': 'wm-success' }, msg || 'Saved');
    setTimeout(function() { el.style.opacity = '0'; el.style.transition = 'opacity 0.8s'; }, 1800);
    setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 2700);
    return el;
}

function collapsible(key, headerEl, bodyFn, defaultOpen) {
    var open = colGet(key, defaultOpen);
    var chevron = chevronEl(open ? 'is-open' : '');
    var body = node('div', { style: 'margin-top:10px' });
    if (open) body.appendChild(bodyFn());

    var hdr = node('div', {
        'class': 'wm-collapsible-hdr',
        role: 'button',
        tabindex: '0',
        'aria-expanded': open ? 'true' : 'false',
        style: 'display:flex;align-items:center;cursor:pointer;user-select:none'
    },
        typeof headerEl === 'string' ? sp(headerEl, 'color:var(--wm-text);font-weight:bold;font-size:13px') : headerEl,
        chevron);
    function toggle() {
        open = !open; colSet(key, open);
        hdr.setAttribute('aria-expanded', open ? 'true' : 'false');
        chevron.classList.toggle('is-open', open);
        while (body.firstChild) body.removeChild(body.firstChild);
        if (open) body.appendChild(bodyFn());
    }
    hdr.onclick = toggle;
    hdr.onkeydown = function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
        }
    };

    var wrap = node('div', {}, hdr, body);
    return wrap;
}

// Collapsible whose body stays in the DOM (built once) and is only toggled.
// Needed for form sections whose hidden controls must still be collected on save.
function collapsibleStatic(key, headerEl, bodyEl, defaultOpen) {
    var open = colGet(key, defaultOpen);
    var chevron = chevronEl(open ? 'is-open' : '');
    bodyEl.style.display = open ? '' : 'none';
    if (bodyEl.style.marginTop === '' || !bodyEl.style.marginTop) bodyEl.style.marginTop = '10px';
    var hdr = node('div', {
        'class': 'wm-collapsible-hdr',
        role: 'button',
        tabindex: '0',
        'aria-expanded': open ? 'true' : 'false',
        style: 'display:flex;align-items:center;cursor:pointer;user-select:none'
    },
        typeof headerEl === 'string' ? sp(headerEl, 'color:var(--wm-text);font-weight:bold;font-size:13px') : headerEl,
        chevron);
    function toggle() {
        open = !open; colSet(key, open);
        hdr.setAttribute('aria-expanded', open ? 'true' : 'false');
        chevron.classList.toggle('is-open', open);
        bodyEl.style.display = open ? '' : 'none';
    }
    hdr.onclick = toggle;
    hdr.onkeydown = function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
        }
    };
    return node('div', {}, hdr, bodyEl);
}

function checkbox(checked) {
    var el = node('input', { type: 'checkbox' });
    if (checked) el.setAttribute('checked', 'checked');
    return el;
}

function formatDuration(secs) {
    if (!secs) return '';
    var h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
    return h ? h + 'h ' + m + 'm' : m ? m + 'm ' + s + 's' : s + 's';
}

// ── APPLY FLOW ────────────────────────────────────────────────────────────────

function humanError(msg) {
    if (!msg) return 'An error occurred.';
    var m = String(msg);
    if (/password|passphrase|wep key|8-63/i.test(m)) return m;
    if (/6\s*GHz/i.test(m) && /(requires|only|WPA3|sae|owe)/i.test(m))
        return 'This network requires WPA3 (SAE/OWE) encryption on 6 GHz.';
    if (/sku_idx/i.test(m))
        return 'Country and regulatory index must be changed together.';
    if (/at least 2|2 radios|MLO/i.test(m) && /radio|band|link/i.test(m))
        return 'WiFi 7 setup requires at least 2 radios.';
    if (/ssid/i.test(m) && /required/i.test(m))
        return 'Network name is required.';
    if (/^uci_(write|read|add|list|delete) failed/i.test(m)) {
        var ci = m.indexOf(':');
        var chead = ci >= 0 ? m.slice(0, ci).trim() : m.trim();
        var cdetail = ci >= 0 ? m.slice(ci + 1).trim() : '';
        if (!cdetail) return tr(chead);
        var cdetailKey = {
            busy: 'Another operation is in progress',
            exec_failed: 'Operation failed',
            invalid_args: 'Invalid arguments',
            hw_mismatch: 'Write verification failed',
            unknown: 'Unknown error'
        }[cdetail] || cdetail;
        return tr(chead) + ': ' + tr(cdetailKey);
    }
    if (m === 'wifi_restart_failed') return tr('wifi_restart_failed');
    return m;
}

function feUtf8Len(str) {
    try { return new TextEncoder().encode(String(str)).length; }
    catch(e) { return unescape(encodeURIComponent(String(str))).length; }
}

function feValidateSsid(value, label) {
    label = label || 'SSID';
    if (typeof value !== 'string' || !value.length) return label + ' is required';
    if (value.indexOf('\0') >= 0) return label + ' contains invalid characters';
    if (feUtf8Len(value) > 32) return label + ' must be at most 32 bytes';
    return null;
}

function feValidateNetworkName(value) {
    if (!/^[A-Za-z0-9_]+$/.test(String(value || '')))
        return 'Network name may only contain letters, digits and underscore';
    if (String(value).length > 15) return 'Network name must be at most 15 characters';
    return null;
}

function feValidateBssid(value) {
    if (!/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(String(value || '')))
        return 'BSSID must be a MAC address like AA:BB:CC:DD:EE:FF';
    return null;
}

var FE_KEY_ENC = {
    'psk': 1, 'psk2': 1, 'psk-mixed': 1, 'sae': 1, 'sae-mixed': 1,
    'sae-ext': 1, 'sae-ext-mixed': 1, 'sae-compat': 1,
    'wep': 1, 'wpa': 1, 'wpa2': 1, 'wpa-mixed': 1
};

function feValidateKey(enc, key) {
    if (!FE_KEY_ENC[enc]) return null;
    if (typeof key !== 'string' || !key.length) return 'Password is required for ' + enc;
    var len = feUtf8Len(key);
    if (enc === 'wep') {
        var okWep = ((key.length === 5 || key.length === 13) && /^[\x20-\x7e]+$/.test(key)) ||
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

function feIsIpv4(v) {
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(String(v || ''))) return false;
    return String(v).split('.').every(function(p) {
        var n = parseInt(p, 10);
        return n >= 0 && n <= 255;
    });
}

function feValidateNetmask(v) {
    if (!feIsIpv4(v)) return 'Netmask must be a valid IPv4 address';
    var bits = 0;
    String(v).split('.').forEach(function(p) {
        var n = parseInt(p, 10);
        while (n) { bits += n & 1; n >>>= 1; }
    });
    if (bits === 0) return 'Netmask must be a valid subnet mask';
    var num = String(v).split('.').reduce(function(a, p) { return (a * 256) + parseInt(p, 10); }, 0) >>> 0;
    var inv = (~num) >>> 0;
    if ((inv & (inv + 1)) !== 0) return 'Netmask must be a contiguous subnet mask';
    return null;
}

function feValidateDns(v) {
    if (!v) return null;
    var parts = String(v).split(/[\s,]+/).filter(Boolean);
    if (parts.length > 3) return 'At most 3 DNS servers are allowed';
    for (var i = 0; i < parts.length; i++)
        if (!feIsIpv4(parts[i])) return 'Invalid DNS server: ' + parts[i];
    return null;
}

function feSetErr(div, msg) {
    while (div.firstChild) div.removeChild(div.firstChild);
    if (msg) div.appendChild(inlineErr(msg));
}

function applyFlow(container, fn, onDone, lockFn) {
    while (container.firstChild) container.removeChild(container.firstChild);

    var pbarOuter = node('div', { style: 'height:4px;background:var(--wm-border);border-radius:2px;margin-top:8px' });
    var pbar      = node('div', { style: 'height:4px;width:0%;background:var(--wm-accent);border-radius:2px;transition:width 0.5s' });
    var pbarLbl   = node('div', { style: 'color:var(--wm-muted);font-size:12px;margin-top:5px' }, 'Applying changes...');
    var progress  = node('div', { style: 'display:none' }, pbarOuter, pbar, pbarLbl);
    pbarOuter.appendChild(pbar);

    var spinner = node('div', { style: 'color:var(--wm-muted);font-size:12px;padding:4px 0' }, 'Please wait...');
    container.appendChild(spinner);
    container.appendChild(progress);

    var PHASE_PCT = { resetting: 20, starting: 50, mld_setup: 75, ready: 100 };
    var PHASE_LBL = { resetting: 'Stopping WiFi...', mld_setup: 'Enabling WiFi 7...', ready: 'Done' };
    function phaseLabel(phase, elapsed_s) {
        if (phase === 'starting') return elapsed_s > 15
            ? 'Starting interfaces, please wait...'
            : 'Starting interfaces...';
        return PHASE_LBL[phase] || 'Applying changes...';
    }

    var finished = false;
    var timer = null;
    var timeoutTimer = null;
    function unlock() { if (lockFn) lockFn(true); }
    function clearTimers() {
        if (timer) { clearInterval(timer); timer = null; }
        if (timeoutTimer) { clearTimeout(timeoutTimer); timeoutTimer = null; }
    }
    function showWarnings(list) {
        if (!list || !list.length) return;
        var uniq = [];
        list.forEach(function(w) {
            w = String(w || '').trim();
            if (w && uniq.indexOf(w) < 0) uniq.push(w);
        });
        if (!uniq.length) return;
        var text = '⚠ ' + uniq.join('; ');
        if (onDone) {
            var toast = node('div', {
                style: 'position:fixed;right:16px;bottom:16px;z-index:10050;max-width:380px;padding:10px 14px;' +
                       'background:var(--wm-warn-soft);color:var(--wm-warn);border:1px solid var(--wm-warn-border);' +
                       'border-radius:6px;font-size:12px;line-height:1.4;box-shadow:0 4px 14px rgba(0,0,0,.25)'
            }, text);
            document.body.appendChild(toast);
            setTimeout(function() { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 8000);
        } else {
            container.appendChild(node('div', { style: 'color:var(--wm-warn);font-size:12px;margin-top:6px;line-height:1.4' }, text));
        }
    }
    function showError(msg) {
        if (finished) return;
        finished = true;
        clearTimers();
        spinner.style.display = 'none';
        progress.style.display = 'none';
        unlock();
        container.appendChild(inlineErr(msg));
    }

    if (lockFn) lockFn(false);
    Promise.resolve().then(function() { return fn(); }).then(function(result) {
        if (finished) return;
        result = result || {};
        if (!result.ok) {
            spinner.style.display = 'none';
            progress.style.display = 'none';
            showWarnings(result.warnings);
            var errs = (result.errors && result.errors.length) ? result.errors : [result.error || 'Failed'];
            var mapped = errs.map(function(e) { return humanError(String(e)); })
                .filter(function(v, i, a) { return a.indexOf(v) === i; });
            showError(mapped.join('; '));
            return;
        }

        var rr = result.restartRequired;
        if (rr === 'none') {
            finished = true;
            spinner.style.display = 'none';
            progress.style.display = 'none';
            unlock();
            showWarnings(result.warnings);
            container.appendChild(successBadge('Saved'));
            if (onDone) onDone();
            return;
        }

        spinner.style.display = 'none';
        progress.style.display = 'block';
        pbar.style.width = '10%';

        if (rr === 'reboot') {
            pbarLbl.textContent = tr('Initiating reboot...');
            Promise.resolve().then(function() { return wizard.start_apply('reboot'); }).then(function(ar) {
                if (finished) return;
                if (ar && ar.ok === false) {
                    var em = (ar.errors && ar.errors.length) ? ar.errors.join('; ') : 'Failed to initiate reboot';
                    showError(humanError(em));
                    return;
                }
                setTimeout(function() {
                    if (finished) return;
                    pbar.style.width = '100%';
                    pbarLbl.textContent = tr('Rebooting — reconnect in ~60s');
                }, 1500);
            }).catch(function(e) {
                showError(tfmt('Error: %s', String(e)));
            });
            return;
        }

        Promise.resolve().then(function() { return wizard.start_apply('wifi'); }).then(function(ar) {
            if (finished) return;
            if (ar && ar.ok === false) {
                var em = (ar.errors && ar.errors.length) ? ar.errors.join('; ') : 'Failed to restart WiFi';
                showError(humanError(em));
                return;
            }
            timer = setInterval(function() {
                wizard.poll_apply().then(function(pr) {
                    if (finished) return;
                    if (!pr || !pr.ok || !pr.data) return;
                    var d   = pr.data;
                    var pct = PHASE_PCT[d.phase] || 10;
                    pbar.style.width = pct + '%';
                    pbarLbl.textContent = tr(phaseLabel(d.phase, d.elapsed_s));
                    if (d.ready) {
                        finished = true;
                        clearTimers();
                        pbar.style.width = '100%';
                        pbarLbl.textContent = tr('Done');
                        unlock();
                        setTimeout(function() {
                            progress.style.display = 'none';
                            showWarnings(result.warnings);
                            container.appendChild(successBadge('Done'));
                            if (onDone) onDone();
                        }, 600);
                    }
                }).catch(function() {});
            }, 3000);
            timeoutTimer = setTimeout(function() {
                if (finished) return;
                showError('WiFi restart is taking longer than expected — check Networks tab. If nothing appeared, reboot.');
            }, 240000);
        }).catch(function(e) {
            showError(tfmt('Error: %s', String(e)));
        });
    }).catch(function(e) {
        showError(tfmt('Error: %s', String(e)));
    });
}

// ── MODAL ─────────────────────────────────────────────────────────────────────

function openModal(title, build) {
    var overlay = node('div', { 'class': 'wm-modal-overlay' });
    var canClose = true;
    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() {
        if (canClose && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.removeEventListener('keydown', onKey);
    }
    function setCloseable(v) {
        canClose = v;
        xBtn.disabled = !v;
    }

    var modal = node('div', { 'class': 'wm-modal', role: 'dialog', 'aria-modal': 'true' });
    var hdr = node('div', { 'class': 'wm-modal-header' },
        node('div', { 'class': 'wm-modal-title' }, title));
    var xBtn = node('button', { type: 'button', 'class': 'wm-modal-close', 'aria-label': 'Close' }, '✕');
    xBtn.onclick = close;
    hdr.appendChild(xBtn);
    modal.appendChild(hdr);

    var body = node('div', { 'class': 'wm-modal-body' });
    build(body, close, setCloseable);
    modal.appendChild(body);

    overlay.appendChild(modal);
    overlay.addEventListener('click', function(e) {
        if (e.target === overlay) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    return close;
}

// ── WIZARDS ───────────────────────────────────────────────────────────────────

function wizardAP(onDone) {
    openModal('Add Access Point', function(body, close, setCloseable) {
        var ssidIn = inputField('', 'Network name (SSID)');
        var passIn = inputField('', 'Password', 'password');
        var radioSel = selectEl(radioOptions(), radioForBandKey('5g'));
        var applyDiv = node('div', {});
        var errDiv   = node('div', {});

        // Disable radios at MBSSID limit: MLO AP link + existing legacy AP = 2 → adding 3rd via wifi reload crashes MCU
        var _apAllBlocked = false;
        var _capBlocked = {};
        (function() {
            var mloApRadios = new Set();
            (_data.mlds || []).filter(function(m) { return m.mode === 'ap'; }).forEach(function(m) {
                (m.radios || []).forEach(function(r) { mloApRadios.add(r); });
            });
            Array.from(radioSel.options).forEach(function(opt) {
                if (!mloApRadios.has(opt.value)) return;
                var existingAps = (_data.ifaces || []).filter(function(i) {
                    return !i.mlo && i.mode === 'ap' && Array.isArray(i.device) && i.device.indexOf(opt.value) !== -1;
                }).length;
                if (existingAps >= 1) {
                    opt.disabled = true;
                    opt.text += ' — at limit';
                    _capBlocked[opt.value] = true;
                }
            });
            var firstFree = Array.from(radioSel.options).find(function(o) { return !o.disabled; });
            if (firstFree) { radioSel.value = firstFree.value; } else { _apAllBlocked = true; }
        })();

        var currentRadio = (_data.radios || []).filter(function(r) { return r.id === radioSel.value; })[0];
        var modeSel = selectEl(WIFI_MODE_OPTS, wifiModeFromHtmode(currentRadio && currentRadio.htmode));
        var encSel = selectEl(encOptionsFor(radioSel.value), 'sae-mixed');
        if (radioBandKey(radioSel.value) === '6g')
            encSel.value = 'sae';

        body.appendChild(formRow('SSID', ssidIn));
        body.appendChild(formRow('Password', pwdWrap(passIn)));
        body.appendChild(formRow('Security', encSel));
        body.appendChild(formRow('Mode', modeSel));
        body.appendChild(errDiv);

        // Advanced collapsible
        var chanSel  = selectEl(channelOptionsFor(radioSel.value), 'auto');
        var widthSel = selectEl(widthOptionsFor(radioSel.value, modeSel.value), 'auto');
        var chanRow  = formRow('Channel', chanSel);
        var widthRow = formRow('Channel width', widthSel);
        widthRow.style.display = widthSel.options.length ? '' : 'none';
        var ifaceSel = networkSel('lan');
        var isoIn    = checkbox(false);
        var hidIn    = checkbox(false);
        var wdsCbAP  = checkbox(false);
        var maxIn    = inputField('', 'unlimited');
        var dtimIn   = inputField('', '2');
        var modeTouched = false;

        var dfsNote = node('div', { style: 'color:var(--wm-warn);font-size:11px;margin-top:3px;display:none' },
            'DFS channels (52+) require ~60 s CAC scan — network appears after restart');
        dfsNote.style.display = radioBandKey(radioSel.value) === '5g' ? '' : 'none';

        function refreshApEnc() {
            var curEnc = encSel.value;
            var eOpts = encOptionsFor(radioSel.value);
            while (encSel.firstChild) encSel.removeChild(encSel.firstChild);
            eOpts.forEach(function(o) { encSel.appendChild(node('option', { value: o[0] }, o[1])); });
            if (eOpts.some(function(o) { return o[0] === curEnc; })) encSel.value = curEnc;
        }
        function syncRadioAvailability() {
            var mode = modeSel.value;
            Array.from(radioSel.options).forEach(function(opt) {
                opt.disabled = !!_capBlocked[opt.value] || !wifiModeSupportsBand(mode, radioBandKey(opt.value));
            });
            var selOpt = radioSel.options[radioSel.selectedIndex];
            if (!selOpt || selOpt.disabled) {
                var alt = Array.from(radioSel.options).find(function(o) { return !o.disabled; });
                if (alt) radioSel.value = alt.value;
            }
        }
        function refreshChannelOptions() {
            var cur = chanSel.value;
            var opts = wifiModeSupportsBand(modeSel.value, radioBandKey(radioSel.value))
                ? channelOptionsFor(radioSel.value)
                : [['auto', 'auto']];
            var next = opts.some(function(o) { return o[0] === cur; }) ? cur : 'auto';
            applySelectOptions(chanSel, opts, next);
        }
        function refreshWidthOptions() {
            applyWidthOptionsForMode(widthSel, widthRow, radioSel.value, modeSel.value);
        }
        function refreshApOptions() {
            syncRadioAvailability();
            refreshChannelOptions();
            refreshWidthOptions();
            refreshApEnc();
            dfsNote.style.display = radioBandKey(radioSel.value) === '5g' ? '' : 'none';
        }
        radioSel.onchange = refreshApOptions;
        modeSel.onchange = function() {
            modeTouched = true;
            refreshApOptions();
        };

        var advBody = node('div', { style: 'margin-top:4px' });
        advBody.appendChild(formRow('Radio', radioSel));
        advBody.appendChild(dfsNote);
        advBody.appendChild(chanRow);
        advBody.appendChild(widthRow);
        advBody.appendChild(formRow('Network', ifaceSel));
        advBody.appendChild(formRow('Isolate clients', isoIn));
        advBody.appendChild(sp('Blocks direct traffic between connected clients — useful for guest networks.', 'color:var(--wm-muted);font-size:11px;display:block;margin:-4px 0 4px'));
        advBody.appendChild(formRow('Hidden SSID', hidIn));
        advBody.appendChild(formRow('WDS bridge', wdsCbAP));
        advBody.appendChild(formRow('Max clients', maxIn));
        advBody.appendChild(formRow('DTIM period', dtimIn));
        body.appendChild(collapsible('wiz_ap_adv', 'Advanced parameters', function() { return advBody; }, false));

        var goBtn = btn('Add Network', null, function() {
            if (_apAllBlocked) return;
            feSetErr(errDiv, '');
            var ssid = ssidIn.value;
            var rid = radioSel.value;
            if (radioSel.options[radioSel.selectedIndex] && radioSel.options[radioSel.selectedIndex].disabled) {
                errDiv.appendChild(inlineErr('Selected radio is at capacity — choose a different radio or remove an existing network first.')); return;
            }
            var mode = modeSel.value;
            var enc = encSel.value;
            var errs = [];
            var e;
            if ((e = feValidateSsid(ssid, 'SSID'))) errs.push(e);
            if ((e = feValidateKey(enc, passIn.value))) errs.push(e);
            var netName = ifaceSel._getValue();
            if ((e = feValidateNetworkName(netName))) errs.push(e);
            var maxRaw = maxIn.value.trim();
            if (maxRaw && (!/^[0-9]+$/.test(maxRaw) || parseInt(maxRaw, 10) < 1 || parseInt(maxRaw, 10) > 1024))
                errs.push('Max stations must be a number between 1 and 1024');
            var dtimRaw = dtimIn.value.trim();
            if (dtimRaw && (!/^[0-9]+$/.test(dtimRaw) || parseInt(dtimRaw, 10) < 1 || parseInt(dtimRaw, 10) > 255))
                errs.push('DTIM period must be between 1 and 255');
            if (errs.length) { feSetErr(errDiv, errs.join('; ')); return; }

            var p = { ssid: ssid, encryption: enc };
            if (passIn.value)   p.key     = passIn.value;
            if (isoIn.checked)   p.isolate = '1';
            if (hidIn.checked)   p.hidden  = '1';
            if (wdsCbAP.checked) p.wds     = '1';
            if (maxRaw) p.maxassoc = maxRaw;
            if (dtimRaw) p.dtim_period = dtimRaw;
            p.network = netName;

            applyFlow(applyDiv, function() {
                var rp = {};
                if (chanSel.value !== 'auto') rp.channel = chanSel.value;
                var radioInfo = (_data.radios || []).filter(function(r) { return r.id === rid; })[0] || {};
                var currentMode = wifiModeFromHtmode(radioInfo.htmode);
                if (mode === 'legacy') {
                    rp.htmode = 'NOHT';
                } else if (widthSel.value !== 'auto') {
                    rp.htmode = wifiModeHtmode(mode, widthSel.value);
                } else if (modeTouched && mode !== currentMode) {
                    rp.htmode = wifiModeHtmode(mode, 'auto');
                }
                var radioChanged = Object.keys(rp).length > 0;
                var radioPromise = radioChanged
                    ? wireless.radio_set(rid, rp)
                    : Promise.resolve({ ok: true, errors: [], warnings: [] });
                return radioPromise.then(function(rR) {
                    if (!rR.ok) return { ok: false, errors: rR.errors || ['Radio settings failed'], restartRequired: 'none' };
                    return wizard.wizard_ap(rid, p).then(function(res) {
                        if (res && res.ok) {
                            if (rR.warnings && rR.warnings.length)
                                res.warnings = (res.warnings || []).concat(rR.warnings);
                            return res;
                        }
                        if (radioChanged) {
                            var oldRp = {};
                            if ('channel' in rp) oldRp.channel = radioInfo.channel || 'auto';
                            if ('htmode' in rp && radioInfo.htmode) oldRp.htmode = radioInfo.htmode;
                            if (Object.keys(oldRp).length)
                                return wireless.radio_set(rid, oldRp).then(function() { return res; }, function() { return res; });
                        }
                        return res;
                    });
                });
            }, function() { close(); if (onDone) onDone(); }, setCloseable);
        });

        if (_apAllBlocked) {
            goBtn.disabled = true;
            body.insertBefore(node('div', { style: 'color:var(--wm-danger);font-size:12px;margin-bottom:10px;padding:8px;background:var(--wm-danger-soft);border-radius:4px;border-left:3px solid var(--wm-danger)' },
                'All radios are at capacity — each MLO radio already has a network. Remove an existing network first.'), body.firstChild);
        }
        body.appendChild(node('div', { style: 'margin-top:12px' }, goBtn));
        body.appendChild(applyDiv);
    });
}

function wizardGuest(onDone) {
    openModal('Create Guest Network', function(body, close, setCloseable) {
        var ssidIn   = inputField('Guest', 'Guest SSID');
        var passIn   = inputField(generateGuestPassword(), 'Password', 'password');
        var radioSel = selectEl(radioOptions(), radioForBandKey('5g'));
        var applyDiv = node('div', {});
        var errDiv   = node('div', {});

        // Same MBSSID capacity guard as the AP wizard: an MLO radio with an
        // existing legacy AP cannot take another BSS via wifi reload.
        var _allBlocked = false;
        var _capBlocked = {};
        (function() {
            var mloApRadios = new Set();
            (_data.mlds || []).filter(function(m) { return m.mode === 'ap'; }).forEach(function(m) {
                (m.radios || []).forEach(function(r) { mloApRadios.add(r); });
            });
            Array.from(radioSel.options).forEach(function(opt) {
                if (!mloApRadios.has(opt.value)) return;
                var existingAps = (_data.ifaces || []).filter(function(i) {
                    return !i.mlo && i.mode === 'ap' && Array.isArray(i.device) && i.device.indexOf(opt.value) !== -1;
                }).length;
                if (existingAps >= 1) {
                    opt.disabled = true;
                    opt.text += ' — at limit';
                    _capBlocked[opt.value] = true;
                }
            });
            var firstFree = Array.from(radioSel.options).find(function(o) { return !o.disabled; });
            if (firstFree) radioSel.value = firstFree.value; else _allBlocked = true;
        })();

        var encSel = selectEl(feGuestEncOptionsFor(radioSel.value, null), feGuestEncDefault(radioSel.value));
        function refreshGuestEnc() {
            var cur = encSel.value;
            var opts = feGuestEncOptionsFor(radioSel.value, null);
            var def = feGuestEncDefault(radioSel.value);
            var next = opts.some(function(o) { return o[0] === cur; }) ? cur
                     : (opts.some(function(o) { return o[0] === def; }) ? def
                     : (opts.length ? opts[0][0] : ''));
            applySelectOptions(encSel, opts, next);
        }
        radioSel.onchange = refreshGuestEnc;

        body.appendChild(node('div', {
            style: 'color:var(--wm-text);font-size:12px;margin-bottom:12px;padding:8px;' +
                   'background:var(--wm-accent-soft);border-radius:4px;border-left:3px solid var(--wm-accent);line-height:1.45'
        }, 'Creates an isolated guest AP with its own bridge (br-guest), interface (guest), DHCP server (192.168.x.0/24 auto-selected), and firewall zone allowed to reach the Internet only. LAN access is blocked.'));
        body.appendChild(formRow('Guest SSID', ssidIn));
        body.appendChild(formRow('Password', pwdWrap(passIn)));
        body.appendChild(sp('A random 12-character password was generated. You can edit it.',
            'display:block;color:var(--wm-muted);font-size:11px;margin:-4px 0 8px'));
        body.appendChild(formRow('Security', encSel));
        body.appendChild(formRow('Radio', radioSel));
        body.appendChild(errDiv);

        var goBtn = btn('Create Guest Network', null, function() {
            if (_allBlocked) return;
            feSetErr(errDiv, '');
            var ssid = ssidIn.value;
            var rid = radioSel.value;
            if (radioSel.options[radioSel.selectedIndex] && radioSel.options[radioSel.selectedIndex].disabled) {
                errDiv.appendChild(inlineErr('Selected radio is at capacity — choose a different radio or remove an existing network first.')); return;
            }
            var enc = encSel.value;
            var errs = [];
            var e;
            if ((e = feValidateSsid(ssid, 'Guest SSID'))) errs.push(e);
            if (!FE_GUEST_ENC[enc]) errs.push('Guest network requires WPA2 or WPA3 encryption');
            if ((e = feValidateKey(enc, passIn.value))) errs.push(e);
            if (errs.length) { feSetErr(errDiv, errs.join('; ')); return; }
            applyFlow(applyDiv, function() {
                return wizard.wizard_guest(rid, { ssid: ssid, key: passIn.value, encryption: enc });
            }, function() { close(); if (onDone) onDone(); }, setCloseable);
        });

        if (_allBlocked) {
            goBtn.disabled = true;
            body.insertBefore(node('div', { style: 'color:var(--wm-danger);font-size:12px;margin-bottom:10px;padding:8px;background:var(--wm-danger-soft);border-radius:4px;border-left:3px solid var(--wm-danger)' },
                'All radios are at capacity — each MLO radio already has a network. Remove an existing network first.'), body.firstChild);
        }
        body.appendChild(node('div', { style: 'margin-top:12px' }, goBtn));
        body.appendChild(applyDiv);
    });
}

function wizardMLO(onDone) {
    openModal('Add WiFi 7 Network', function(body, close, setCloseable) {
        var ssidIn   = inputField('', 'Network name (SSID)');
        var passIn   = inputField('', 'Password (min 8 chars)', 'password');
        var applyDiv = node('div', {});

        body.appendChild(node('div', { style: 'color:var(--wm-warn);font-size:12px;margin-bottom:12px;padding:8px;background:var(--wm-warn-soft);border-radius:4px;border-left:3px solid var(--wm-warn)' },
            'WPA3 will be used automatically. Select at least 2 bands.'));
        body.appendChild(formRow('SSID', ssidIn));
        body.appendChild(formRow('Password', pwdWrap(passIn)));

        // Link toggle buttons
        var linkActive = {};
        var linkBtns = {};
        var linkRow = node('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
        radioOptions().forEach(function(pair) {
            var rid = pair[0], label = pair[1];
            var bk = radioBandKey(rid);
            linkActive[rid] = true;
            var el = node('button', {
                type: 'button',
                'class': 'wm-link-toggle wm-link-active wm-band-' + bk
            }, label);
            el.onclick = function() {
                linkActive[rid] = !linkActive[rid];
                el.classList.toggle('wm-link-active', linkActive[rid]);
            };
            linkBtns[rid] = el;
            linkRow.appendChild(el);
        });

        // Protection: disable link buttons for radios already in an MLO AP group
        var _mloBlocked = false; var _mloBlockMsg = null;
        (function() {
            var usedInMlo = new Set();
            (_data.mlds || []).forEach(function(m) {
                (m.radios || []).forEach(function(r) { usedInMlo.add(r); });
            });
            allRadioIds().forEach(function(rid) {
                if (!usedInMlo.has(rid)) return;
                linkActive[rid] = false;
                var el = linkBtns[rid];
                if (!el) return;
                el.disabled = true; el.onclick = null;
                el.classList.remove('wm-link-active');
                el.style.cursor = 'not-allowed';
                el.title = tr('Already part of an MLO group — remove existing MLO first');
            });
            var free = allRadioIds().filter(function(r) { return !usedInMlo.has(r); }).length;
            if (free < 2) {
                _mloBlocked = true;
                _mloBlockMsg = node('div', { style: 'color:var(--wm-danger);font-size:12px;margin-bottom:10px;padding:8px;background:var(--wm-danger-soft);border-radius:4px;border-left:3px solid var(--wm-danger)' },
                    free === 0 ? 'All radios are already part of an MLO group (AP or STA). Remove the existing MLO network first.'
                               : 'Only 1 free radio — MLO requires at least 2. Remove an existing MLO network first.');
            }
        })();

        body.appendChild(formRow('Links', linkRow));

        // Advanced collapsible — per-link channel/width/TX, L3, interface, isolate
        var advBody = node('div', { style: 'margin-top:4px' });

        // Per-link channel/width/TX controls
        var linkControls = {};
        radioOptions().forEach(function(pair) {
            var rid = pair[0], label = pair[1];
            var cSel = selectEl(channelOptionsFor(rid), 'auto');
            var wSel = selectEl(widthOptionsFor(rid), 'auto');
            advBody.appendChild(node('div', { style: 'color:var(--wm-text);font-size:12px;margin:8px 0 4px;font-weight:bold' }, label));
            advBody.appendChild(formRow('Channel', cSel));
            advBody.appendChild(formRow('Width', wSel));
            linkControls[rid] = { chanSel: cSel, widthSel: wSel };
        });

        var ifaceSel    = networkSel('lan');
        var isoIn       = checkbox(false);
        var emlDisableIn = checkbox(false);
        advBody.appendChild(formRow('Network', ifaceSel));
        advBody.appendChild(formRow('Isolate clients', isoIn));
        advBody.appendChild(sp('Blocks direct traffic between connected clients — useful for guest networks.', 'color:var(--wm-muted);font-size:11px;display:block;margin:-4px 0 4px'));
        advBody.appendChild(formRow('Disable EML', emlDisableIn));
        body.appendChild(collapsible('wiz_mlo_adv', 'Advanced parameters', function() { return advBody; }, false));

        var errDiv = node('div', {});
        body.appendChild(errDiv);
        var goBtn = btn('Create WiFi 7 Network', null, function() {
            feSetErr(errDiv, '');
            if (_mloBlocked) return;
            var ssid = ssidIn.value;
            var errs = [];
            var e;
            if ((e = feValidateSsid(ssid, 'SSID'))) errs.push(e);
            if ((e = feValidateKey('sae', passIn.value))) errs.push(e);
            var netName = ifaceSel._getValue();
            if ((e = feValidateNetworkName(netName))) errs.push(e);
            var rids = allRadioIds().filter(function(r) { return linkActive[r]; });
            if (rids.length < 2) errs.push('Select at least 2 bands');
            if (errs.length) { feSetErr(errDiv, errs.join('; ')); return; }

            var p = { ssid: ssid, encryption: 'sae', network: netName };
            if (passIn.value) p.key = passIn.value;
            if (isoIn.checked) p.isolate = '1';
            if (emlDisableIn.checked) p.eml_disable = '1';

            applyFlow(applyDiv, function() {
                var rollbackPlan = {};
                var applied = [];
                var radioWarnings = [];
                function rollbackRadios() {
                    var chain = Promise.resolve();
                    applied.slice().reverse().forEach(function(rid) {
                        var old = rollbackPlan[rid];
                        if (!old || !Object.keys(old).length) return;
                        chain = chain.then(function() {
                            return wireless.radio_set(rid, old).catch(function() {});
                        });
                    });
                    return chain;
                }
                return rids.reduce(function(chain, rid) {
                    return chain.then(function(prev) {
                        if (!prev.ok) return prev;
                        var lc = linkControls[rid];
                        var radioInfo = (_data.radios || []).filter(function(r) { return r.id === rid; })[0] || {};
                        var rp = {}, oldRp = {};
                        if (lc.chanSel.value !== 'auto') {
                            rp.channel = lc.chanSel.value;
                            oldRp.channel = radioInfo.channel || 'auto';
                        }
                        if (lc.widthSel.value !== 'auto') {
                            rp.htmode = 'EHT' + lc.widthSel.value;
                            if (radioInfo.htmode) oldRp.htmode = radioInfo.htmode;
                        }
                        if (!Object.keys(rp).length) return prev;
                        return wireless.radio_set(rid, rp).then(function(rr) {
                            if (!rr.ok) return { ok: false, errors: rr.errors || ['Radio set failed'], restartRequired: 'none' };
                            rollbackPlan[rid] = oldRp;
                            applied.push(rid);
                            if (rr.warnings && rr.warnings.length) radioWarnings = radioWarnings.concat(rr.warnings);
                            return { ok: true };
                        });
                    });
                }, Promise.resolve({ ok: true })).then(function(last) {
                    if (!last.ok) {
                        return rollbackRadios().then(function() { return last; });
                    }
                    return wizard.wizard_mlo(rids, p).then(function(res) {
                        if (res && res.ok) {
                            if (radioWarnings.length)
                                res.warnings = (res.warnings || []).concat(radioWarnings);
                            return res;
                        }
                        return rollbackRadios().then(function() { return res; });
                    }, function(err) {
                        return rollbackRadios().then(function() { throw err; });
                    });
                });
            }, function() { close(); if (onDone) onDone(); }, setCloseable);
        });

        if (_mloBlocked) {
            goBtn.disabled = true;
            body.insertBefore(_mloBlockMsg, body.firstChild);
        }
        body.appendChild(node('div', { style: 'margin-top:12px' }, goBtn));
        body.appendChild(applyDiv);
    });
}

function wizardStation(onDone) {
    openModal('Add Station', function(body, close, setCloseable) {
        var ssidIn   = inputField('', 'Upstream SSID');
        var passIn   = inputField('', 'Password', 'password');
        var mloCb    = checkbox(false);
        var bandSel  = selectEl(radioOptions(true), radioForBandKey('5g'));
        var assocOpts = [['1','5 GHz'],['0','2.4 GHz']];
        if (allRadioIds().some(function(r) { return radioBandKey(r) === '6g'; }))
            assocOpts.push(['2','6 GHz']);
        var assocSel = selectEl(assocOpts, '1');
        var applyDiv = node('div', {});

        var mloRow   = formRow('MLO', mloCb);
        var mloHint  = sp('WiFi 7 multi-band connection — requires an active MLO AP on the other router.', 'color:var(--wm-muted);font-size:11px;display:block;margin:-4px 0 4px');
        var mloConflictNote = node('div', { style: 'color:var(--wm-danger);font-size:11px;margin-top:3px;display:none' }, '');
        var assocRow = formRow('Assoc band', assocSel);
        assocRow.style.display = 'none';
        var bandRow  = formRow('Band', bandSel);

        var scanErrDiv = node('div', {});
        var scanBtn = btnSecondary('Scan', function() {
            var radio = mloCb.checked ? radioForBandKey('5g') : bandSel.value;
            scanBtn.disabled = true;
            scanBtn.textContent = tr('Scanning…');
            while (scanErrDiv.firstChild) scanErrDiv.removeChild(scanErrDiv.firstChild);
            wireless.uplink_scan(radio).then(function(res) {
                scanBtn.disabled = false;
                scanBtn.textContent = tr('Scan');
                if (!res.ok || !res.data.length) {
                    scanErrDiv.appendChild(inlineErr('No networks found — try again'));
                    return;
                }
                openModal('Available Networks', function(scanBody, scanClose) {
                    var refreshTimer = null;
                    var autoOn = true;
                    var tbl = node('table', { style: 'width:100%;border-collapse:collapse' });
                    var hdr = node('tr', {});
                    ['Signal','Band','SSID','Ch','Encryption'].forEach(function(h) {
                        hdr.appendChild(node('th', { style: 'text-align:left;padding:4px 8px;opacity:.6;font-size:11px' }, h));
                    });
                    tbl.appendChild(hdr);

                    function renderRows(data) {
                        while (tbl.rows.length > 1) tbl.deleteRow(1);
                        data.forEach(function(bss) {
                            var b = (bss.mhz >= 5925) ? 6 : (bss.mhz >= 5000) ? 5 : 2;
                            var bandLabel = b === 6 ? '6 GHz' : b === 5 ? '5 GHz' : '2.4 GHz';
                            var bandRadio = radioForBandKey(b === 6 ? '6g' : b === 5 ? '5g' : '2g');
                            var sigPct = bss.quality_max ? Math.round(100 * bss.quality / bss.quality_max) : 0;
                            var sigColor = sigPct >= 66 ? 'var(--wm-ok)' : sigPct >= 33 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                            var row = node('tr', { style: 'cursor:pointer;border-top:1px solid var(--wm-border)' });
                            row.appendChild(node('td', { style: 'padding:6px 8px' },
                                node('span', { style: 'color:' + sigColor }, sigPct + '%')));
                            row.appendChild(node('td', { style: 'padding:6px 8px' }, bandPill(bandRadio)));
                            row.appendChild(node('td', { style: 'padding:6px 8px;font-weight:500' }, bss.ssid || ''));
                            row.appendChild(node('td', { style: 'padding:6px 8px;opacity:.6' }, String(bss.channel || '')));
                            row.appendChild(node('td', { style: 'padding:6px 8px;opacity:.6;font-size:11px' }, bss.encryption || 'open'));
                            row.addEventListener('mouseenter', function() { row.style.background = 'var(--wm-hover)'; });
                            row.addEventListener('mouseleave', function() { row.style.background = ''; });
                            row.addEventListener('click', function() {
                                ssidIn.value = bss.ssid || '';
                                if (!mloCb.checked) {
                                    bandSel.value = bandRadio;
                                    bandSel.dispatchEvent(new Event('change'));
                                }
                                var encMap = { 'sae': 'sae', 'sae-mixed': 'sae-mixed', 'psk2': 'psk2', 'psk': 'psk2', 'none': 'none', 'owe': 'owe' };
                                var encVal = encMap[bss.encryption] || 'auto';
                                if (encSel.querySelector('option[value="' + encVal + '"]'))
                                    encSel.value = encVal;
                                passIn.focus();
                                clearInterval(refreshTimer);
                                scanClose();
                            });
                            tbl.appendChild(row);
                        });
                    }
                    renderRows(res.data);

                    var stopBtn = node('button', {}, '■ Stop');
                    stopBtn.style.cssText = 'background:none;border:none;color:var(--wm-muted);cursor:pointer;font-size:11px;padding:0;margin-left:6px';
                    stopBtn.onclick = function() {
                        autoOn = !autoOn;
                        if (autoOn) {
                            refreshTimer = setInterval(doRefresh, 8000);
                            stopBtn.textContent = tr('■ Stop');
                        } else {
                            clearInterval(refreshTimer);
                            stopBtn.textContent = tr('▶ Resume');
                        }
                    };
                    function doRefresh() {
                        if (!tbl.isConnected) { clearInterval(refreshTimer); refreshTimer = null; return; }
                        wireless.uplink_scan(radio).then(function(newRes) {
                            if (!tbl.isConnected) { clearInterval(refreshTimer); refreshTimer = null; return; }
                            if (newRes.ok && newRes.data.length) renderRows(newRes.data);
                        }).catch(function() {});
                    }
                    refreshTimer = setInterval(doRefresh, 8000);

                    scanBody.appendChild(node('div', { style: 'display:flex;align-items:center;margin-bottom:6px' },
                        muted('Auto-refresh every 8s ·'), stopBtn));
                    scanBody.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
                });
            }).catch(function() {
                scanBtn.disabled = false;
                scanBtn.textContent = tr('Scan');
                scanErrDiv.appendChild(inlineErr('Scan failed — try again'));
            });
        });

        var ssidRow = node('div', { 'class': 'wm-actions' },
            node('div', { style: 'flex:1' }, ssidIn), scanBtn);

        body.appendChild(formRow('SSID', ssidRow));
        body.appendChild(scanErrDiv);
        body.appendChild(formRow('Password', pwdWrap(passIn)));
        body.appendChild(mloRow);
        body.appendChild(mloHint);
        body.appendChild(mloConflictNote);
        body.appendChild(assocRow);
        body.appendChild(bandRow);

        mloCb.addEventListener('change', function() {
            var mlo = mloCb.checked;
            assocRow.style.display = mlo ? '' : 'none';
            bandRow.style.display  = mlo ? 'none' : '';
            var hasLocalMloAp  = mlo && (_data.mlds || []).some(function(m) { return m.mode === 'ap'; });
            var hasLocalMloSta = mlo && (_data.mlds || []).some(function(m) { return m.mode === 'sta'; });
            var blocked = hasLocalMloAp || hasLocalMloSta;
            while (mloConflictNote.firstChild) mloConflictNote.removeChild(mloConflictNote.firstChild);
            if (hasLocalMloAp)  mloConflictNote.appendChild(document.createTextNode(tr('Cannot add MLO STA — a local MLO AP is active on the same radios. Remove it first (Networks tab).')));
            if (hasLocalMloSta) mloConflictNote.appendChild(document.createTextNode(tr('Cannot add a second MLO STA — one is already active. Remove it first (Networks tab).')));
            mloConflictNote.style.display = blocked ? 'block' : 'none';
            goBtn.disabled = blocked;
        });

        var ipSel    = selectEl([['dhcp','DHCP'],['static','Static']], 'dhcp');
        var ipIn     = inputField('', '192.168.1.100');
        var maskIn   = inputField('255.255.255.0', '255.255.255.0');
        var gwIn     = inputField('', '192.168.1.1 (optional)');
        var dnsIn    = inputField('', '8.8.8.8, 1.1.1.1 (optional)');
        var staticFields = node('div', { style: 'display:none' },
            formRow('IP address', ipIn),
            formRow('Netmask', maskIn),
            formRow('Gateway', gwIn),
            formRow('DNS', dnsIn));
        ipSel.addEventListener('change', function() {
            staticFields.style.display = ipSel.value === 'static' ? '' : 'none';
        });
        var ifaceSel = networkSel('wwan', true);
        var bssidIn  = inputField('', 'AA:BB:CC:DD:EE:FF');
        var STA_ENC_OPTS = {
            normal: [['auto','auto'],['sae-mixed','WPA2/WPA3'],['sae','WPA3'],['psk2','WPA2'],['none','Open']],
            band6g: [['sae','WPA3'],['owe','OWE']],
            mlo:    [['sae','WPA3'],['sae-mixed','WPA2/WPA3']],
            mlo6g:  [['sae','WPA3']]
        };
        var encSel   = selectEl(STA_ENC_OPTS.normal, 'auto');
        var wdsCb    = checkbox(false);

        function updateStaEnc() {
            var has6G = allRadioIds().some(function(r) { return radioBandKey(r) === '6g'; });
            var key;
            if (mloCb.checked) key = has6G ? 'mlo6g' : 'mlo';
            else key = radioBandKey(bandSel.value) === '6g' ? 'band6g' : 'normal';
            var opts = STA_ENC_OPTS[key] || STA_ENC_OPTS.normal;
            var cur = encSel.value;
            while (encSel.firstChild) encSel.removeChild(encSel.firstChild);
            opts.forEach(function(o) { encSel.appendChild(node('option', { value: o[0] }, o[1])); });
            encSel.value = opts.some(function(o) { return o[0] === cur; }) ? cur : opts[0][0];
        }
        bandSel.addEventListener('change', function() { updateStaEnc(); if (typeof updateBandNote === 'function') updateBandNote(); });
        mloCb.addEventListener('change', updateStaEnc);
        updateStaEnc();

        var advBody = node('div', { style: 'margin-top:4px' });
        advBody.appendChild(formRow('IP mode', ipSel));
        advBody.appendChild(staticFields);
        advBody.appendChild(formRow('Network', ifaceSel));
        advBody.appendChild(formRow('BSSID lock', bssidIn));
        advBody.appendChild(formRow('Encryption', encSel));
        advBody.appendChild(formRow('WDS mode', wdsCb));
        body.appendChild(collapsible('wiz_sta_adv', 'Advanced parameters', function() { return advBody; }, false));
        var errDiv = node('div', {});
        body.appendChild(errDiv);

        var goBtn = btn('Add Station', null, function() {
            feSetErr(errDiv, '');
            var ssid = ssidIn.value;
            var isMlo = mloCb.checked;
            var enc = encSel.value;
            var netName = ifaceSel._getValue();
            var errs = [];
            var e;
            if ((e = feValidateSsid(ssid, 'SSID'))) errs.push(e);
            if ((e = feValidateKey(enc === 'auto' ? (passIn.value ? 'psk2' : 'none') : enc, passIn.value))) errs.push(e);
            if ((e = feValidateNetworkName(netName))) errs.push(e);
            if (bssidIn.value.trim() && (e = feValidateBssid(bssidIn.value.trim()))) errs.push(e);
            if (ipSel.value === 'static') {
                if (!feIsIpv4(ipIn.value.trim())) errs.push('IP address must be a valid IPv4 address');
                if ((e = feValidateNetmask(maskIn.value.trim() || '255.255.255.0'))) errs.push(e);
                if (gwIn.value.trim() && !feIsIpv4(gwIn.value.trim())) errs.push('Gateway must be a valid IPv4 address');
                if ((e = feValidateDns(dnsIn.value.trim()))) errs.push(e);
            }
            if (errs.length) { feSetErr(errDiv, errs.join('; ')); return; }
            var p = { ssid: ssid, network: netName };
            if (passIn.value)            p.key        = passIn.value;
            if (bssidIn.value.trim())    p.bssid      = bssidIn.value.trim();
            if (enc !== 'auto')          p.encryption = enc;
            if (wdsCb.checked)           p.wds        = '1';
            if (ipSel.value === 'static') {
                p.ip_mode = 'static';
                p.ipaddr  = ipIn.value.trim();
                p.netmask = maskIn.value.trim() || '255.255.255.0';
                if (gwIn.value.trim())  p.gateway = gwIn.value.trim();
                if (dnsIn.value.trim()) p.dns     = dnsIn.value.trim();
            }
            if (isMlo) {
                p.mlo                    = '1';
                p.mld_assoc_phy          = parseInt(assocSel.value, 10);
                p.mld_allowed_phy_bitmap = 7;
            }
            applyFlow(applyDiv, function() {
                return wizard.wizard_sta(isMlo ? radioForBandKey('5g') : bandSel.value, p);
            }, function() { close(); if (onDone) onDone(); }, setCloseable);
        });
        body.appendChild(node('div', { style: 'margin-top:12px' }, goBtn));
        body.appendChild(applyDiv);
    });
}

function wizardWDS(onDone) {
    openModal('Add WDS / Bridge', function(body, close, setCloseable) {
        var ssidIn    = inputField('', 'Upstream SSID');
        var passIn    = inputField('', 'Password', 'password');
        var remoteMac = inputField('', 'AA:BB:CC:DD:EE:FF (optional)');
        var bandSel   = selectEl(radioOptions(true), radioForBandKey('5g'));
        var typeSel   = selectEl([['wds','WDS (4-address)'],['relayd','relayd (ARP proxy)']], 'wds');
        var applyDiv  = node('div', {});

        var _wdsMloRids = new Set();
        (_data.mlds || []).forEach(function(m) { (m.radios || []).forEach(function(r) { _wdsMloRids.add(r); }); });
        var _wdsBlocked = false;
        Array.from(bandSel.options).forEach(function(opt) {
            if (!_wdsMloRids.has(opt.value)) return;
            opt.disabled = true; opt.text += ' — MLO active';
        });
        var _wdsFree = Array.from(bandSel.options).find(function(o) { return !o.disabled; });
        if (_wdsFree) { bandSel.value = _wdsFree.value; } else { _wdsBlocked = true; }

        var WDS_ENC_OPTS = [['none','Open'],['psk2','WPA2'],['sae-mixed','WPA2/WPA3'],['sae','WPA3']];
        var WDS_ENC_6G = [['sae','WPA3']];
        var encSel  = selectEl(WDS_ENC_OPTS, 'none');
        var ifaceSel = networkSel('lan', true);

        function updateEnc() {
            var opts = radioBandKey(bandSel.value) === '6g' ? WDS_ENC_6G : WDS_ENC_OPTS;
            var cur = encSel.value;
            while (encSel.firstChild) encSel.removeChild(encSel.firstChild);
            opts.forEach(function(o) { encSel.appendChild(node('option', { value: o[0] }, o[1])); });
            encSel.value = opts.some(function(o) { return o[0] === cur; }) ? cur : opts[0][0];
        }
        bandSel.addEventListener('change', updateEnc);
        updateEnc();

        var wdsErrDiv = node('div', {});
        var wdsScanBtn = btnSecondary('Scan', function() {
            var wdsScanRadio = bandSel.value;
            wdsScanBtn.disabled = true;
            wdsScanBtn.textContent = tr('Scanning…');
            while (wdsErrDiv.firstChild) wdsErrDiv.removeChild(wdsErrDiv.firstChild);
            wireless.uplink_scan(wdsScanRadio).then(function(res) {
                wdsScanBtn.disabled = false;
                wdsScanBtn.textContent = tr('Scan');
                if (!res.ok || !res.data.length) {
                    wdsErrDiv.appendChild(inlineErr('No networks found — try again'));
                    return;
                }
                openModal('Available Networks', function(scanBody, scanClose) {
                    var refreshTimer = null;
                    var autoOn = true;
                    var tbl = node('table', { style: 'width:100%;border-collapse:collapse' });
                    var hdr = node('tr', {});
                    ['Signal','Band','SSID','Ch','Encryption'].forEach(function(h) {
                        hdr.appendChild(node('th', { style: 'text-align:left;padding:4px 8px;opacity:.6;font-size:11px' }, h));
                    });
                    tbl.appendChild(hdr);

                    function renderRows(data) {
                        while (tbl.rows.length > 1) tbl.deleteRow(1);
                        data.forEach(function(bss) {
                            var b = (bss.mhz >= 5925) ? 6 : (bss.mhz >= 5000) ? 5 : 2;
                            var bandLabel = b === 6 ? '6 GHz' : b === 5 ? '5 GHz' : '2.4 GHz';
                            var bandRadio = radioForBandKey(b === 6 ? '6g' : b === 5 ? '5g' : '2g');
                            var sigPct = bss.quality_max ? Math.round(100 * bss.quality / bss.quality_max) : 0;
                            var sigColor = sigPct >= 66 ? 'var(--wm-ok)' : sigPct >= 33 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                            var row = node('tr', { style: 'cursor:pointer;border-top:1px solid var(--wm-border)' });
                            row.appendChild(node('td', { style: 'padding:6px 8px' },
                                node('span', { style: 'color:' + sigColor }, sigPct + '%')));
                            row.appendChild(node('td', { style: 'padding:6px 8px' }, bandPill(bandRadio)));
                            row.appendChild(node('td', { style: 'padding:6px 8px;font-weight:500' }, bss.ssid || ''));
                            row.appendChild(node('td', { style: 'padding:6px 8px;opacity:.6' }, String(bss.channel || '')));
                            row.appendChild(node('td', { style: 'padding:6px 8px;opacity:.6;font-size:11px' }, bss.encryption || 'open'));
                            row.addEventListener('mouseenter', function() { row.style.background = 'var(--wm-hover)'; });
                            row.addEventListener('mouseleave', function() { row.style.background = ''; });
                            row.addEventListener('click', function() {
                                ssidIn.value = bss.ssid || '';
                                bandSel.value = bandRadio;
                                bandSel.dispatchEvent(new Event('change'));
                                var encMap = { 'sae': 'sae-mixed', 'sae-mixed': 'sae-mixed', 'psk2': 'psk2', 'none': 'none' };
                                var encVal = encMap[bss.encryption] || 'auto';
                                if (encSel.querySelector('option[value="' + encVal + '"]'))
                                    encSel.value = encVal;
                                passIn.focus();
                                clearInterval(refreshTimer);
                                scanClose();
                            });
                            tbl.appendChild(row);
                        });
                    }
                    renderRows(res.data);

                    var stopBtn = node('button', {}, '■ Stop');
                    stopBtn.style.cssText = 'background:none;border:none;color:var(--wm-muted);cursor:pointer;font-size:11px;padding:0;margin-left:6px';
                    stopBtn.onclick = function() {
                        autoOn = !autoOn;
                        if (autoOn) {
                            refreshTimer = setInterval(doRefresh, 8000);
                            stopBtn.textContent = tr('■ Stop');
                        } else {
                            clearInterval(refreshTimer);
                            stopBtn.textContent = tr('▶ Resume');
                        }
                    };
                    function doRefresh() {
                        if (!tbl.isConnected) { clearInterval(refreshTimer); refreshTimer = null; return; }
                        wireless.uplink_scan(wdsScanRadio).then(function(newRes) {
                            if (!tbl.isConnected) { clearInterval(refreshTimer); refreshTimer = null; return; }
                            if (newRes.ok && newRes.data.length) renderRows(newRes.data);
                        }).catch(function() {});
                    }
                    refreshTimer = setInterval(doRefresh, 8000);

                    scanBody.appendChild(node('div', { style: 'display:flex;align-items:center;margin-bottom:6px' },
                        muted('Auto-refresh every 8s ·'), stopBtn));
                    scanBody.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
                });
            }).catch(function() {
                wdsScanBtn.disabled = false;
                wdsScanBtn.textContent = tr('Scan');
                wdsErrDiv.appendChild(inlineErr('Scan failed — try again'));
            });
        });

        var ssidRow = node('div', { 'class': 'wm-actions' },
            node('div', { style: 'flex:1' }, ssidIn), wdsScanBtn);

        body.appendChild(formRow('SSID', ssidRow));
        body.appendChild(wdsErrDiv);
        var errDiv = node('div', {});
        body.appendChild(errDiv);
        body.appendChild(formRow('Password', pwdWrap(passIn)));
        body.appendChild(formRow('Band', bandSel));
        body.appendChild(formRow('Bridge type', typeSel));
        body.appendChild(sp('WDS: L2 bridge, clients share upstream subnet — upstream AP must also have WDS/4-address mode enabled. relayd: ARP proxy, similar result, no AP-side config needed.', 'color:var(--wm-muted);font-size:11px;display:block;margin:-4px 0 4px'));

        var relaydNote = node('div', { style: 'display:none;margin:6px 0 2px;padding:8px 10px;background:var(--wm-warn-soft);border-left:3px solid var(--wm-warn);border-radius:3px;font-size:12px;color:var(--wm-warn)' },
            'Requires the', ' ', node('b', {}, 'relayd'), ' ', 'package on this router (apk add relayd).');
        body.appendChild(relaydNote);
        function updateWdsModeUi() {
            relaydNote.style.display = typeSel.value === 'relayd' ? '' : 'none';
        }
        typeSel.addEventListener('change', updateWdsModeUi);

        var advBody = node('div', { style: 'margin-top:4px' });
        advBody.appendChild(formRow('Remote AP MAC', remoteMac));
        advBody.appendChild(formRow('Encryption', encSel));
        advBody.appendChild(formRow('Network', ifaceSel));
        body.appendChild(collapsible('wiz_wds_adv', 'Advanced parameters', function() { return advBody; }, false));

        if (_wdsBlocked) {
            var _wdsBlockDiv = node('div', { style: 'color:var(--wm-danger);font-size:12px;margin-bottom:10px;padding:8px;background:var(--wm-danger-soft);border-radius:4px;border-left:3px solid var(--wm-danger)' },
                'Both radios (2.4 GHz and 5 GHz) are part of an MLO group — WDS / relayd uplink is not possible. Remove the MLO network first.');
            body.insertBefore(_wdsBlockDiv, body.firstChild);
        }

        var goBtn = btn('Add WDS / Bridge', null, function() {
            feSetErr(errDiv, '');
            if (_wdsBlocked) return;
            if (bandSel.options[bandSel.selectedIndex] && bandSel.options[bandSel.selectedIndex].disabled) {
                feSetErr(errDiv, 'Selected band is part of an MLO group — choose a different band.'); return;
            }
            var ssid = ssidIn.value;
            var enc = encSel.value;
            var useRelayd = typeSel.value === 'relayd';
            var netName = ifaceSel._getValue();
            var errs = [];
            var e;
            if ((e = feValidateSsid(ssid, 'SSID'))) errs.push(e);
            if ((e = feValidateKey(enc, passIn.value))) errs.push(e);
            if (remoteMac.value.trim() && (e = feValidateBssid(remoteMac.value.trim()))) errs.push(e);
            if (!useRelayd && (e = feValidateNetworkName(netName))) errs.push(e);
            if (errs.length) { feSetErr(errDiv, errs.join('; ')); return; }
            applyFlow(applyDiv, function() {
                if (useRelayd) {
                    var p = { ssid: ssid, encryption: enc };
                    if (passIn.value) p.key = passIn.value;
                    if (remoteMac.value.trim()) p.bssid = remoteMac.value.trim();
                    return wizard.wizard_relayd(bandSel.value, p);
                } else {
                    var p = { ssid: ssid, wds: '1', network: netName, encryption: enc };
                    if (passIn.value)           p.key   = passIn.value;
                    if (remoteMac.value.trim()) p.bssid = remoteMac.value.trim();
                    return wizard.wizard_sta(bandSel.value, p);
                }
            }, function() { close(); if (onDone) onDone(); }, setCloseable);
        });
        if (_wdsBlocked) { goBtn.disabled = true; }
        body.appendChild(node('div', { style: 'margin-top:12px' }, goBtn));
        body.appendChild(applyDiv);
    });
}

function wizardRepeater(onDone) {
    openModal('Set Up Repeater', function(body, close, setCloseable) {
        var uplinkRadioSel = selectEl(radioOptions(false), radioForBandKey('5g'));
        var scanErrDiv = node('div', {});
        var scanArea   = node('div', {});
        var step2      = node('div', { style: 'display:none' });
        var applyDiv   = node('div', {});

        // Block uplink radios that are part of any MLO group (AP or STA)
        var _repMloRids = new Set();
        (_data.mlds || []).forEach(function(m) { (m.radios || []).forEach(function(r) { _repMloRids.add(r); }); });
        var _repBlocked = false;
        Array.from(uplinkRadioSel.options).forEach(function(opt) {
            if (!_repMloRids.has(opt.value)) return;
            opt.disabled = true; opt.text += ' — MLO active';
        });
        var _repFree = Array.from(uplinkRadioSel.options).find(function(o) { return !o.disabled; });
        if (_repFree) { uplinkRadioSel.value = _repFree.value; } else { _repBlocked = true; }

        var passIn      = inputField('', 'Upstream password', 'password');
        var localSsidIn = inputField('', 'Local SSID');
        var localPassIn = inputField('', 'Local password', 'password');
        var apRadioSel  = selectEl(radioOptions(false), radioForBandKey('2g'));
        if (apRadioSel.value === uplinkRadioSel.value) {
            var altRadio = Array.from(apRadioSel.options).find(function(o) { return o.value !== uplinkRadioSel.value; });
            if (altRadio) apRadioSel.value = altRadio.value;
        }

        var _repRefreshTimer = null;

        function renderRepRows(data) {
            while (scanArea.firstChild) scanArea.removeChild(scanArea.firstChild);
            data.forEach(function(n) {
                var b = (n.mhz >= 5925) ? 6 : (n.mhz >= 5000) ? 5 : 2;
                if (b === 6) return; // 6 GHz STA not supported (driver limitation)
                var bandRadio = radioForBandKey(b === 5 ? '5g' : '2g');
                var bandOpt = Array.from(uplinkRadioSel.options).find(function(o) { return o.value === bandRadio; });
                if (!bandOpt || bandOpt.disabled) return;
                var sigPct = n.quality_max ? Math.round(100 * n.quality / n.quality_max) : 0;
                var sigColor = sigPct >= 66 ? 'var(--wm-ok)' : sigPct >= 33 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                var r = node('div', {
                    style: 'display:flex;align-items:center;justify-content:space-between;padding:8px 10px;' +
                           'margin-bottom:4px;border-radius:4px;cursor:pointer;background:var(--wm-surface-2);border:1px solid var(--wm-border-strong)'
                },
                    node('div', {},
                        sp(n.ssid || '(hidden)', 'color:var(--wm-strong);font-size:13px'),
                        muted('  ' + (n.encryption || 'open'))
                    ),
                    node('div', { style: 'display:flex;align-items:center;gap:8px' },
                        bandPill(bandRadio),
                        node('span', { style: 'color:' + sigColor }, sigPct + '%')
                    )
                );
                r.addEventListener('mouseenter', function() { r.style.background = 'var(--wm-hover)'; });
                r.addEventListener('mouseleave', function() { r.style.background = 'var(--wm-surface-2)'; });
                r.onclick = function() {
                    clearInterval(_repRefreshTimer);
                    uplinkRadioSel.value = bandRadio; // sync uplink band to selected network
                    scanArea.style.display = 'none';
                    step2.style.display = 'block';
                    while (step2.firstChild) step2.removeChild(step2.firstChild);
                    step2.appendChild(node('div', { style: 'color:var(--wm-strong);margin-bottom:10px;font-size:13px' },
                        'Upstream: ', node('strong', {}, n.ssid || '(hidden)')));
                    if (n.encryption !== 'none')
                        step2.appendChild(formRow('Upstream password', pwdWrap(passIn)));
                    if (apRadioSel.value === uplinkRadioSel.value) {
                        var altAp = Array.from(apRadioSel.options).find(function(o) { return !o.disabled && o.value !== uplinkRadioSel.value; });
                        if (altAp) apRadioSel.value = altAp.value;
                    }
                    step2.appendChild(formRow('Local AP radio', apRadioSel));
                    step2.appendChild(formRow('Local SSID', localSsidIn));
                    step2.appendChild(formRow('Local password', pwdWrap(localPassIn)));
                    var backBtn = btnSecondary('Back', function() {
                        step2.style.display = 'none';
                        scanArea.style.display = 'block';
                    });
                    step2.appendChild(node('div', { 'class': 'wm-actions', style: 'margin-top:12px' },
                        btn('Set Up Repeater', null, function() {
                            feSetErr(applyDiv, '');
                            if (uplinkRadioSel.value === apRadioSel.value) {
                                feSetErr(applyDiv, 'Uplink and local AP must use different radios');
                                return;
                            }
                            var _mloApRids = new Set();
                            (_data.mlds || []).filter(function(m) { return m.mode === 'ap'; }).forEach(function(m) {
                                (m.radios || []).forEach(function(r) { _mloApRids.add(r); });
                            });
                            var apRid = apRadioSel.value;
                            if (_mloApRids.has(apRid)) {
                                var apCount = (_data.ifaces || []).filter(function(i) {
                                    return !i.mlo && i.mode === 'ap' && Array.isArray(i.device) && i.device.indexOf(apRid) !== -1;
                                }).length;
                                if (apCount >= 1) {
                                    feSetErr(applyDiv, 'Local AP radio is at capacity — MLO radio already has a network. Choose the other radio.');
                                    return;
                                }
                            }
                            var localSsid = localSsidIn.value;
                            var errs = [];
                            var e;
                            if ((e = feValidateSsid(n.ssid || '', 'Upstream SSID'))) errs.push(e);
                            if (n.encryption && n.encryption !== 'none') {
                                var upKeyErr = feValidateKey(n.encryption, passIn.value);
                                if (upKeyErr) errs.push('Upstream: ' + upKeyErr);
                            }
                            if ((e = feValidateSsid(localSsid, 'Local SSID'))) errs.push(e);
                            var localKeyErr = feValidateKey('psk2', localPassIn.value);
                            if (localKeyErr) errs.push('Local AP: ' + localKeyErr);
                            if (errs.length) { feSetErr(applyDiv, errs.join('; ')); return; }
                            applyFlow(applyDiv, function() {
                                return wizard.wizard_repeater(
                                    uplinkRadioSel.value, apRadioSel.value,
                                    { ssid: n.ssid, encryption: n.encryption, key: passIn.value || undefined, network: 'wwan' },
                                    { ssid: localSsid, key: localPassIn.value || undefined }
                                );
                            }, function() { close(); if (onDone) onDone(); }, setCloseable);
                        }),
                        backBtn
                    ));
                };
                scanArea.appendChild(r);
            });
        }

        function doScan() {
            var repScanRadio = uplinkRadioSel.value;
            scanBtn.disabled = true;
            scanBtn.textContent = tr('Scanning…');
            while (scanErrDiv.firstChild) scanErrDiv.removeChild(scanErrDiv.firstChild);
            wireless.uplink_scan(repScanRadio).then(function(res) {
                scanBtn.disabled = false;
                scanBtn.textContent = tr('Scan');
                if (!res.ok || !res.data.length) {
                    while (scanArea.firstChild) scanArea.removeChild(scanArea.firstChild);
                    scanErrDiv.appendChild(inlineErr('No networks found — try again'));
                    return;
                }
                renderRepRows(res.data);
                clearInterval(_repRefreshTimer);
                _repRefreshTimer = setInterval(function() {
                    if (!scanArea.isConnected) { clearInterval(_repRefreshTimer); _repRefreshTimer = null; return; }
                    if (step2.style.display !== 'none') return;
                    wireless.uplink_scan(repScanRadio).then(function(newRes) {
                        if (!scanArea.isConnected) { clearInterval(_repRefreshTimer); _repRefreshTimer = null; return; }
                        if (step2.style.display !== 'none') return;
                        if (newRes.ok && newRes.data.length) renderRepRows(newRes.data);
                    }).catch(function() {});
                }, 8000);
            }).catch(function() {
                scanBtn.disabled = false;
                scanBtn.textContent = tr('Scan');
                scanErrDiv.appendChild(inlineErr('Scan failed — try again'));
            });
        }

        uplinkRadioSel.addEventListener('change', function() {
            if (apRadioSel.value === uplinkRadioSel.value) {
                var alt = Array.from(apRadioSel.options).find(function(o) { return !o.disabled && o.value !== uplinkRadioSel.value; });
                if (alt) apRadioSel.value = alt.value;
            }
        });

        var scanBtn = btnSecondary('Scan', doScan);
        if (_repBlocked) { scanBtn.disabled = true; }

        body.appendChild(node('div', { style: 'color:var(--wm-muted);font-size:12px;margin-bottom:14px;line-height:1.5' },
            'L3 / NAT — connects to upstream WiFi on one radio (STA), re-broadcasts on a different radio (AP).',
            ' ', 'Clients get this router\'s LAN IP address.'));
        if (_repBlocked) body.appendChild(node('div', { style: 'color:var(--wm-danger);font-size:12px;margin-bottom:10px;padding:8px;background:var(--wm-danger-soft);border-radius:4px;border-left:3px solid var(--wm-danger)' },
            'Both uplink radios (2.4 GHz and 5 GHz) are part of an MLO group — Repeater is not possible. Remove the MLO network first.'));
        body.appendChild(formRow('Uplink band', uplinkRadioSel));
        body.appendChild(node('div', { style: 'margin:8px 0' }, scanBtn));
        body.appendChild(scanErrDiv);
        body.appendChild(scanArea);
        body.appendChild(step2);
        body.appendChild(applyDiv);
    });
}

function wizardGeneric(mode, onDone) {
    var titles = { mesh: 'Add Mesh Point', adhoc: 'Add Ad-hoc Network', monitor: 'Add Monitor Interface' };
    openModal(titles[mode] || 'Add Interface', function(body, close, setCloseable) {
        var applyDiv = node('div', {});
        var errDiv = node('div', {});
        var allOpts = radioOptions(mode !== 'adhoc');
        var defaultRid = (mode === 'monitor' || mode === 'adhoc')
            ? radioForBandKey('2g')
            : radioForBandKey('5g');
        var radioSel = selectEl(allOpts, defaultRid || (allOpts[0] && allOpts[0][0]) || '');
        var ssidIn = inputField('', mode === 'mesh' ? 'Mesh ID' : 'SSID');
        var passIn = inputField('', 'Password', 'password');
        var netIn = inputField(mode === 'mesh' ? 'mesh_batman' : '', 'Network (optional)');
        var fwdingCb = checkbox(true);
        var encSel = null;

        function refreshEnc() {
            var rid = radioSel.value;
            var is6g = radioBandKey(rid) === '6g';
            var wanted = encSel ? encSel.value : (is6g ? 'sae' : 'psk2');
            var opts = encOptionsFor(rid, 'sta', wanted, { force6g: is6g });
            if (!opts.some(function(o) { return o[0] === wanted; }))
                wanted = is6g && opts.some(function(o) { return o[0] === 'sae'; }) ? 'sae'
                    : (opts[0] ? opts[0][0] : 'none');
            if (!encSel) encSel = selectEl(opts, wanted);
            else applySelectOptions(encSel, opts, wanted);
        }
        refreshEnc();
        radioSel.addEventListener('change', refreshEnc);

        body.appendChild(formRow('Band', radioSel));
        if (mode === 'monitor') {
            body.appendChild(node('div', { style: 'color:var(--wm-muted);font-size:12px;line-height:1.5;margin-bottom:10px' },
                'Monitor interfaces capture raw 802.11 frames and do not broadcast an SSID.'));
        } else {
            body.appendChild(formRow(mode === 'mesh' ? 'Mesh ID' : 'SSID', ssidIn));
            body.appendChild(formRow('Security', encSel));
            body.appendChild(formRow('Password', passIn));
            body.appendChild(formRow('Network', netIn));
            if (mode === 'mesh') body.appendChild(formRow('Mesh forwarding', fwdingCb));
        }

        var goBtn = btn('Create', null, function() {
            var errs = [];
            var e;
            if (mode !== 'monitor') {
                if ((e = feValidateSsid(ssidIn.value, mode === 'mesh' ? 'Mesh ID' : 'SSID'))) errs.push(e);
                var enc = encSel.value || 'none';
                if ((e = feValidateKey(enc, passIn.value))) errs.push(e);
                var nv = netIn.value.trim();
                if (nv && (e = feValidateNetworkName(nv))) errs.push(e);
            }
            if (errs.length) { feSetErr(errDiv, errs.join('; ')); return; }
            while (errDiv.firstChild) errDiv.removeChild(errDiv.firstChild);
            var params = {};
            if (mode !== 'monitor') {
                var enc = encSel.value || 'none';
                params.encryption = enc;
                if (passIn.value) params.key = passIn.value;
                if (netIn.value.trim()) params.network = netIn.value.trim();
                if (mode === 'mesh') {
                    params.mesh_id = ssidIn.value;
                    if (fwdingCb.checked) params.mesh_fwding = '1';
                } else {
                    params.ssid = ssidIn.value;
                }
            }
            applyFlow(applyDiv, function() {
                return wizard.wizard_iface(radioSel.value, mode, params);
            }, function() { close(); if (onDone) onDone(); }, setCloseable);
        });
        goBtn.disabled = !allOpts.length;
        body.appendChild(node('div', { style: 'margin-top:12px' }, goBtn));
        body.appendChild(errDiv);
        body.appendChild(applyDiv);
    });
}

function scanWidth(bss) {
    var w = '20';
    var ht = bss.ht_op, vht = bss.vht_op, he = bss.he_op, eht = bss.eht_op;
    if (ht) {
        if (ht.secondary_channel_offset === 'above' || ht.secondary_channel_offset === 'below') w = '40';
    }
    if (vht && vht.channel_width > 40) {
        var diff = (vht.center_freq_2 && vht.center_freq_1) ? Math.abs(vht.center_freq_2 - vht.center_freq_1) : 0;
        w = vht.channel_width === 160 ? '160' : diff === 8 ? '160' : diff > 8 ? '80+80' : '80';
    }
    if (he && he.channel_width > 20) w = String(he.channel_width);
    if (eht && eht.channel_width === 320) w = '320';
    return w + ' MHz';
}

function openScanNearby() {
    openModal('Nearby Networks', function(body, close) {
        var refreshTimer = null;
        var autoOn = true;

        var tbl = node('table', { style: 'width:100%;border-collapse:collapse;font-size:12px' });
        var hdr = node('tr', {});
        ['Signal','Band','SSID','Ch','Width','BSSID','Encryption'].forEach(function(h) {
            hdr.appendChild(node('th', { style: 'text-align:left;padding:3px 8px;opacity:.5;font-size:11px;white-space:nowrap' }, h));
        });
        tbl.appendChild(hdr);

        function renderRows(data) {
            while (tbl.rows.length > 1) tbl.deleteRow(1);
            data.forEach(function(bss) {
                var b = (bss.mhz >= 5925) ? 6 : (bss.mhz >= 5000) ? 5 : 2;
                var bandRadio = radioForBandKey(b === 6 ? '6g' : b === 5 ? '5g' : '2g');
                var sigPct = bss.quality_max ? Math.round(100 * bss.quality / bss.quality_max) : 0;
                var sigColor = sigPct >= 66 ? 'var(--wm-ok)' : sigPct >= 33 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                var row = node('tr', { style: 'border-top:1px solid var(--wm-hover)' });
                row.appendChild(node('td', { style: 'padding:4px 8px' }, node('span', { style: 'color:' + sigColor }, sigPct + '%')));
                row.appendChild(node('td', { style: 'padding:4px 8px' }, bandPill(bandRadio)));
                row.appendChild(node('td', { style: 'padding:4px 8px;color:var(--wm-strong);max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, bss.ssid || ''));
                row.appendChild(node('td', { style: 'padding:4px 8px;color:var(--wm-text)' }, String(bss.channel || '')));
                row.appendChild(node('td', { style: 'padding:4px 8px;color:var(--wm-text);white-space:nowrap' }, scanWidth(bss)));
                row.appendChild(node('td', { style: 'padding:4px 8px;color:var(--wm-muted);font-size:11px;white-space:nowrap' }, bss.bssid || ''));
                row.appendChild(node('td', { style: 'padding:4px 8px;color:var(--wm-muted);font-size:11px' }, bss.encryption || 'open'));
                tbl.appendChild(row);
            });
        }

        function stopRefresh() {
            if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
        }
        function startRefresh() {
            stopRefresh();
            refreshTimer = setInterval(doRefresh, 8000);
        }
        function doRefresh() {
            if (!tbl.isConnected) { stopRefresh(); return; }
            if (!autoOn) return;
            wireless.uplink_scan_all().then(function(res) {
                if (!tbl.isConnected) { stopRefresh(); return; }
                if (res && res.ok && res.data && res.data.length) renderRows(res.data);
            }).catch(function() {});
        }

        var stopBtn = node('button', {}, '■ Stop');
        stopBtn.style.cssText = 'background:none;border:none;color:var(--wm-muted);cursor:pointer;font-size:11px;padding:0;margin-left:6px';
        stopBtn.onclick = function() {
            autoOn = !autoOn;
            if (autoOn) { startRefresh(); stopBtn.textContent = tr('■ Stop'); }
            else        { stopRefresh(); stopBtn.textContent = tr('▶ Resume'); }
        };

        var statusRow = node('div', { style: 'display:flex;align-items:center;margin-bottom:8px' },
            node('span', { style: 'color:var(--wm-muted);font-size:11px' }, 'Scanning…'));

        body.appendChild(statusRow);
        body.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));

        wireless.uplink_scan_all().then(function(res) {
            while (statusRow.firstChild) statusRow.removeChild(statusRow.firstChild);
            if (!res || !res.ok || !res.data || !res.data.length) {
                statusRow.appendChild(muted(res && !res.ok && res.error ? 'Scan failed: ' + humanError(res.error) : 'No networks found'));
                return;
            }
            renderRows(res.data);
            statusRow.appendChild(muted('Auto-refresh every 8s ·'));
            statusRow.appendChild(stopBtn);
            if (autoOn) startRefresh();
        }).catch(function(e) {
            while (statusRow.firstChild) statusRow.removeChild(statusRow.firstChild);
            statusRow.appendChild(muted('Scan failed: ' + humanError(e && e.message ? e.message : String(e || ''))));
        });
    });
}

// ── NETWORKS TAB ──────────────────────────────────────────────────────────────

function renderNetworks(data) {
    var mlds    = data.mlds    || [];
    var ifaces  = data.ifaces  || [];
    var clients = data.clients || [];
    var radios  = data.radios  || [];
    var el      = node('div', {});

    // Client count per ifname
    var cliCount = {};
    clients.forEach(function(c) { if (c.ifname) cliCount[c.ifname] = (cliCount[c.ifname] || 0) + 1; });

    // Country from first radio
    var country = radios.length ? (radios[0].country || '—') : '—';

    // ── Top bar ──
    var hdr = node('div', { 'class': 'wm-section-head' });
    hdr.appendChild(node('div', { 'class': 'wm-section-title' },
        spClass('Networks', 'wm-section-title-text')
    ));

    var ddWrap = node('div', { style: 'position:relative' });
    var ddChevron = chevronEl('wm-btn-chevron');
    var ddBtn  = node('button', {
        type: 'button',
        'class': 'wm-btn wm-btn-primary wm-dropdown-toggle'
    }, 'Add network', ddChevron);
    var ddMenu = node('div', {
        'class': 'wm-dropdown',
        style: 'display:none;position:absolute;right:0;top:calc(100% + 4px)'
    });
    function setDd(open) {
        ddMenu.style.display = open ? 'block' : 'none';
        ddChevron.classList.toggle('is-open', open);
    }
    function closeDd() {
        setDd(false);
        document.removeEventListener('click', closeDd);
    }
    [
        ['Access point',       function() { wizardAP(_onApplied); }],
        ['Guest network',      function() { wizardGuest(_onApplied); }],
        ['Access point (MLO)', function() { wizardMLO(_onApplied); }],
        ['Station',            function() { wizardStation(_onApplied); }],
        ['WDS / Bridge',       function() { wizardWDS(_onApplied); }],
        ['Repeater',           function() { wizardRepeater(_onApplied); }],
        ['Mesh point',         function() { wizardGeneric('mesh', _onApplied); }],
        ['Ad-hoc',             function() { wizardGeneric('adhoc', _onApplied); }],
        ['Monitor',            function() { wizardGeneric('monitor', _onApplied); }]
    ].forEach(function(item) {
        var row = node('div', { 'class': 'wm-dropdown-item' }, item[0]);
        row.onclick = function(e) { e.stopPropagation(); closeDd(); item[1](); };
        ddMenu.appendChild(row);
    });
    ddBtn.onclick = function(e) {
        e.stopPropagation();
        var willOpen = ddMenu.style.display === 'none';
        setDd(willOpen);
        if (willOpen) document.addEventListener('click', closeDd);
        else document.removeEventListener('click', closeDd);
    };
    ddWrap.appendChild(ddBtn);
    ddWrap.appendChild(ddMenu);
    var topBtns = node('div', { 'class': 'wm-actions' },
        btnSecondary('Scan nearby', function() { openScanNearby(); }),
        ddWrap
    );
    hdr.appendChild(topBtns);
    el.appendChild(hdr);

    // ── Network list ──
    var allNets = [];
    mlds.forEach(function(m) { allNets.push({ type: m.mode === 'sta' ? 'MLO STA' : 'MLO AP', iface: m }); });
    ifaces.filter(function(i) { return !i.mlo; }).forEach(function(i) {
        var MODE_LABELS = { mesh: 'Mesh Point', ap: 'AP', sta: 'STA', adhoc: 'Ad-hoc', monitor: 'Monitor' };
        var type = MODE_LABELS[i.mode] || 'STA';
        allNets.push({ type: type, iface: i });
    });
    allNets.sort(function(a, b) {
        var ar = a.type.indexOf('MLO') === 0 ? sortedRadioIds(a.iface.radios) : sortedRadioIds(a.iface.device);
        var br = b.type.indexOf('MLO') === 0 ? sortedRadioIds(b.iface.radios) : sortedRadioIds(b.iface.device);
        var ai = ar.length ? radioSortIndex(ar[0]) : 9999;
        var bi = br.length ? radioSortIndex(br[0]) : 9999;
        return ai - bi;
    });

    var list = node('div', { 'class': 'wm-net-list' });
    if (!allNets.length) {
        list.appendChild(node('div', { style: 'color:var(--wm-muted);padding:24px;font-size:14px;text-align:center' }, 'No networks configured.'));
    }
    allNets.forEach(function(net, idx) {
        list.appendChild(netRow(net.type, net.iface, data, cliCount, country, idx === allNets.length - 1));
    });
    el.appendChild(list);

    // ── Clients section (moved from the former Clients tab) ──
    el.appendChild(renderClients(data));
    // ── Mesh Point section (auto-hidden when no mesh point exists) ──
    var meshEl = renderMeshPoints(data);
    if (meshEl) el.appendChild(meshEl);
    return el;
}

// Removing a regular interface only needs a WiFi reload. Keep the reboot
// fallback for MLD interfaces and interfaces on a radio that has an MLD,
// where WiFi reload unsafe on some drivers (EDCCA).
function removalRestartRequired(isMld, iface) {
    if (isMld) return 'reboot';
    var devs = iface && iface.device ? (Array.isArray(iface.device) ? iface.device : [iface.device]) : [];
    var onMldRadio = (_data && _data.mlds || []).some(function(m) {
        return (m.radios || []).some(function(rid) { return devs.indexOf(rid) >= 0; });
    });
    return onMldRadio ? 'reboot' : 'wifi';
}

function netRow(type, iface, data, cliCount, country, isLast) {
    var sid    = iface.sid;
    var isMesh = iface.mode === 'mesh';
    var meshData = isMesh ? (data.meshes || []).find(function(m) { return m.sid === sid; }) : null;
    var ssid   = iface.ssid || iface.mesh_id || (meshData && (meshData.mesh_id || meshData.ssid))
        || (iface.mode === 'monitor' ? (iface.ifname || 'monitor') : '(no SSID)');
    var enc    = iface.encryption || 'none';
    var is_mld = (type === 'MLO AP' || type === 'MLO STA');
    var rids   = is_mld ? sortedRadioIds(iface.radios) : sortedRadioIds(iface.device);
    var status = iface.disabled ? 'DISABLED' : (is_mld
        ? (iface.links && iface.links.length ? 'ENABLED' : 'DOWN')
        : (iface.status || 'DISABLED'));
    var isDisabled = iface.disabled !== undefined ? !!iface.disabled : status === 'DISABLED';
    var isUp   = !isDisabled && (status === 'ENABLED' || status === 'UP');
    var nCli   = (!isMesh && type !== 'STA' && iface.ifname) ? (cliCount[iface.ifname] || 0) : 0;

    var expanded = (_netExpandState[sid] && _netExpandState[sid].expanded) || false;
    var editMode = (_netExpandState[sid] && _netExpandState[sid].editMode) || false;
    var applyDiv = node('div', { 'class': 'wm-net-apply' });

    var wrapper = node('div', { style: isLast ? '' : 'border-bottom:1px solid var(--wm-border)' });

    // ── Collapsed row ──
    var row = node('div', { 'class': 'wm-net-row' });

    var isAmber = status === 'INIT_FAILED' || status === 'SCANNING' ||
                  (status === 'DISCONNECTED' && iface.mode === 'sta');
    var dotColor = isUp ? 'var(--wm-ok)' : isAmber ? 'var(--wm-warn)' : 'var(--wm-faint)';
    row.appendChild(sp('●', 'color:' + dotColor + ';font-size:10px;flex-shrink:0'));

    var nameWrap = node('div', { style: 'display:flex;align-items:center;gap:6px;flex:1;min-width:0;overflow:hidden' });
    nameWrap.appendChild(sp(ssid, 'color:var(--wm-strong);font-weight:bold;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'));
    nameWrap.appendChild(sp(type, 'font-size:11px;padding:1px 6px;background:var(--wm-border);color:var(--wm-muted);border-radius:3px;flex-shrink:0'));
    if (iface.wds) nameWrap.appendChild(sp('WDS', 'font-size:11px;padding:1px 6px;background:var(--wm-border);color:var(--wm-warn);border-radius:3px;flex-shrink:0'));
    if (iface.repeater) {
        var _repPeer = (data.ifaces || []).find(function(i) { return i.repeater && i !== iface; });
        var _repLabel = iface.mode === 'sta'
            ? (_repPeer ? '→ ' + _repPeer.ssid : 'repeater uplink')
            : (_repPeer ? '← ' + _repPeer.ssid : 'repeater AP');
        nameWrap.appendChild(sp(_repLabel, 'font-size:11px;padding:1px 6px;background:var(--wm-border);color:var(--wm-ok);border-radius:3px;flex-shrink:0'));
    }
    if (data.relayd && data.relayd.active && iface.network && iface.network === data.relayd.uplink_net)
        nameWrap.appendChild(sp('relayd', 'font-size:11px;padding:1px 6px;background:var(--wm-border);color:var(--wm-cyan);border-radius:3px;flex-shrink:0'));
    var _gbEl = (function() {
        if (is_mld) return genBadge('EHT');
        var _rid = Array.isArray(iface.device) ? iface.device[0] : iface.device;
        var _r = (_rid && data.radios) ? data.radios.find(function(r) { return r.id === _rid; }) : null;
        return (_r && _r.htmode) ? genBadge(_r.htmode) : null;
    })();
    if (_gbEl) nameWrap.appendChild(_gbEl);
    if (isDisabled) nameWrap.appendChild(statusBadge('DISABLED'));
    row.appendChild(nameWrap);

    var meta = node('div', { 'class': 'wm-net-meta' });
    rids.forEach(function(rid) { meta.appendChild(bandPill(rid)); });
    meta.appendChild(muted(encLabel(enc)));
    if (nCli > 0) meta.appendChild(muted(' · ' + nCli + (nCli === 1 ? ' client' : ' clients')));
    if (isMesh) {
        var nPeers = meshData ? (meshData.peers || []).length : 0;
        meta.appendChild(muted(' · ' + nPeers + ' ' + tr(nPeers === 1 ? 'peer' : 'peers')));
    }
    row.appendChild(meta);

    var editBtn = iconBtn('edit', 'Edit', function(e) {
        e.stopPropagation();
        expanded = true; editMode = true; refresh();
    });

    var toggleBtn = iconBtn('power', isDisabled ? 'Enable network' : 'Disable network', function(e) {
        e.stopPropagation();
        var enable = isDisabled;
        if (enable) {
            if (is_mld && !confirm(tr('Enable network') + '? ' + tr('A reboot is required for MLD changes.'))) return;
        } else {
            var msg = tfmt('Disable "%s"? Connected clients will be disconnected.', ssid);
            if (is_mld) msg += ' ' + tr('A reboot is required for MLD changes.');
            if (!confirm(msg)) return;
        }
        applyFlow(applyDiv, function() {
            return wireless.iface_set_enabled(sid, enable).then(function(r) {
                if (r && r.ok) delete _netExpandState[sid];
                return r;
            });
        }, _onApplied);
    }, 'wm-icon-btn-power' + (isDisabled ? ' is-off' : ''));
    toggleBtn.title = tr(isDisabled ? 'Enable network' : 'Disable network');
    toggleBtn.setAttribute('aria-label', tr(isDisabled ? 'Enable network' : 'Disable network'));

    var removeBtn = iconBtn('trash', 'Remove', function(e) {
        e.stopPropagation();
        var warn = is_mld
            ? tfmt('Remove "%s"? All clients on all bands will disconnect.', ssid)
            : tfmt('Remove "%s"?', ssid);
        if (!confirm(warn)) return;
        delete _netExpandState[sid];
        applyFlow(applyDiv, function() {
            var isRelaydUplink = !is_mld && data.relayd && data.relayd.active &&
                iface.network && iface.network === data.relayd.uplink_net;
            var isRepeaterSta = !is_mld && iface.repeater && iface.mode === 'sta';
            var prom = is_mld ? wireless.mld_remove(sid) : wireless.iface_remove(sid);
            if (isRelaydUplink) prom = prom.then(function() { return wireless.relayd_remove(); });
            if (isRepeaterSta) prom = prom.then(function() { return wireless.repeater_fw_remove(); });
            return prom.then(function(r) {
                return Object.assign({}, r, { restartRequired: r.ok ? removalRestartRequired(is_mld, iface) : 'none' });
            });
        }, _onApplied);
    }, 'wm-icon-btn-danger wm-net-delete');
    var rowActions = node('div', { 'class': 'wm-net-actions' }, toggleBtn, removeBtn, editBtn);
    row.appendChild(rowActions);

    var chevron = chevronEl(expanded ? 'is-open' : '');
    row.appendChild(chevron);

    row.onclick = function() { expanded = !expanded; if (!expanded) editMode = false; refresh(); };

    // ── Detail panel ──
    var panel = node('div', { 'class': 'wm-panel', style: 'display:none' });

    function refresh() {
        if (expanded) { _netExpandState[sid] = { expanded: true, editMode: editMode }; }
        else          { delete _netExpandState[sid]; }
        chevron.classList.toggle('is-open', expanded);
        panel.style.display = expanded ? 'block' : 'none';
        while (panel.firstChild) panel.removeChild(panel.firstChild);
        if (expanded) panel.appendChild(editMode ? buildEditForm() : buildDetail());
    }

    function kvGrid(items) {
        var g = node('div', { 'class': 'wm-kv-grid' });
        items.forEach(function(it) {
            if (!it) { g.appendChild(node('div', {})); return; }
            var cell = node('div', {});
            cell.appendChild(lbl(it[0]));
            if (it[1] && it[1].nodeType) {
                cell.appendChild(it[1]);
            } else {
                cell.appendChild(node('div', { style: 'color:var(--wm-strong);font-size:13px;margin-top:2px' }, String(it[1] == null ? '—' : it[1])));
            }
            g.appendChild(cell);
        });
        return g;
    }

    function buildDetail() {
        var b = node('div', {});

        function addConnStatus(container, uplink, noiseVal) {
            var _ulIfname = uplink.ifname;
            container.appendChild(sp('Connection', 'display:block;color:var(--wm-faint);font-size:11px;font-weight:bold;letter-spacing:0.5px;margin:10px 0 6px'));
            var _stateEl = node('div', { style: 'color:var(--wm-strong);font-size:13px;margin-top:2px' }, wpaLabel(uplink.wpa_state));
            var _sigEl   = node('div', { style: 'margin-top:2px' });
            _sigEl.appendChild(signalBars(uplink.signal));
            var _txRxEl  = node('div', { style: 'color:var(--wm-strong);font-size:13px;margin-top:2px' });
            (function() {
                var txP = parseBitrate(uplink.tx_bitrate), rxP = parseBitrate(uplink.rx_bitrate);
                _txRxEl.textContent = (txP ? txP.speed : (uplink.tx_bitrate || '—')) + ' / ' +
                                      (rxP ? rxP.speed : (uplink.rx_bitrate || '—'));
            })();
            var connItems = [
                ['State',      _stateEl],
                ['BSSID',      uplink.bssid      || '—'],
                ['IP address', uplink.ip_address || '—'],
                ['Signal',     _sigEl],
                ['TX / RX',    _txRxEl],
                ['WiFi gen.',  uplink.wifi_generation ? 'WiFi ' + uplink.wifi_generation : '—'],
            ];
            if (noiseVal != null) connItems.push(['Noise floor', noiseVal + ' dBm'], null, null);
            container.appendChild(kvGrid(connItems));
            container.appendChild(sp('Signal history', 'display:block;color:var(--wm-faint);font-size:11px;font-weight:bold;letter-spacing:0.5px;margin:10px 0 4px'));
            var _sparkEl = node('div', { style: 'font-family:monospace;font-size:16px;letter-spacing:2px;line-height:1.4' });
            var _statsEl = node('div', { style: 'color:var(--wm-muted);font-size:11px;margin-top:3px' });
            sigHistPush(_ulIfname, uplink.signal);
            renderSignalHistory(_ulIfname, _sparkEl, _statsEl);
            container.appendChild(_sparkEl);
            container.appendChild(_statsEl);
            var _linkCells = {}, _rssiCanvas = null;
            if (uplink.is_mlo && uplink.links && uplink.links.length) {
                container.appendChild(sp('Per-link (WiFi 7)', 'display:block;color:var(--wm-faint);font-size:11px;font-weight:bold;letter-spacing:0.5px;margin:10px 0 4px'));
                var ltbl = node('table', { style: 'width:100%;border-collapse:collapse;font-size:12px' });
                var lhead = node('tr', { style: 'color:var(--wm-muted)' });
                ['Link','Freq','BW','Signal','TX','RX'].forEach(function(h) {
                    lhead.appendChild(node('th', { style: 'text-align:left;padding:2px 6px;font-weight:normal' }, h));
                });
                ltbl.appendChild(lhead);
                uplink.links.forEach(function(lk) {
                    var tr = node('tr', { style: 'color:var(--wm-text)' });
                    var tdStyle = 'padding:3px 6px';
                    [String(lk.link_id),
                     lk.freq   ? lk.freq + ' MHz' : '—',
                     lk.bw_mhz ? lk.bw_mhz + ' MHz' : '—',
                    ].forEach(function(v) { tr.appendChild(node('td', { style: tdStyle }, v)); });
                    var sigTd = node('td', { style: tdStyle }, lk.signal != null ? lk.signal + ' dBm' : '—');
                    var txTd  = node('td', { style: tdStyle }, lk.tx_bitrate || '—');
                    var rxTd  = node('td', { style: tdStyle }, lk.rx_bitrate || '—');
                    tr.appendChild(sigTd); tr.appendChild(txTd); tr.appendChild(rxTd);
                    _linkCells[lk.link_id] = { sig: sigTd, tx: txTd, rx: rxTd };
                    ltbl.appendChild(tr);
                });
                container.appendChild(ltbl);
                container.appendChild(sp('Signal history per link', 'display:block;color:var(--wm-faint);font-size:11px;font-weight:bold;letter-spacing:0.5px;margin:10px 0 4px'));
                _rssiCanvas = node('canvas', { width: '240', height: '40', style: 'display:block;border-radius:3px' });
                var _rssiLegend = node('div', { style: 'display:flex;gap:10px;margin-top:3px' });
                uplink.links.forEach(function(lk) {
                    var freq = lk.freq || 0;
                    var bandLabel = freq < 3000 ? '2.4G' : freq < 5950 ? '5G' : '6G';
                    var color = freq < 3000 ? 'var(--wm-accent)' : freq < 5950 ? 'var(--wm-ok)' : 'var(--wm-warn)';
                    _rssiLegend.appendChild(sp('— ' + bandLabel, 'font-size:11px;color:' + color + ';font-family:monospace'));
                });
                rssiMloPush(_ulIfname, uplink.links);
                drawRssiSparkline(_rssiCanvas, _ulIfname, uplink.links);
                container.appendChild(_rssiCanvas);
                container.appendChild(_rssiLegend);
            }
            var _pollTimer = setInterval(function() {
                if (!_sparkEl.isConnected) { clearInterval(_pollTimer); return; }
                wireless.uplink_get_status(_ulIfname).then(function(res) {
                    if (!_sparkEl.isConnected) { clearInterval(_pollTimer); return; }
                    if (!res || !res.ok) return;
                    var st = res.data;
                    sigHistPush(_ulIfname, st.signal);
                    _stateEl.textContent = wpaLabel(st.wpa_state);
                    while (_sigEl.firstChild) _sigEl.removeChild(_sigEl.firstChild);
                    _sigEl.appendChild(signalBars(st.signal));
                    var txP = parseBitrate(st.tx_bitrate), rxP = parseBitrate(st.rx_bitrate);
                    _txRxEl.textContent = (txP ? txP.speed : (st.tx_bitrate || '—')) + ' / ' +
                                          (rxP ? rxP.speed : (st.rx_bitrate || '—'));
                    renderSignalHistory(_ulIfname, _sparkEl, _statsEl);
                    if (st.links && st.links.length) {
                        rssiMloPush(_ulIfname, st.links);
                        if (_rssiCanvas) drawRssiSparkline(_rssiCanvas, _ulIfname, st.links);
                        st.links.forEach(function(lk) {
                            var cells = _linkCells[lk.link_id];
                            if (!cells) return;
                            cells.sig.textContent = lk.signal != null ? lk.signal + ' dBm' : '—';
                            cells.tx.textContent  = lk.tx_bitrate || '—';
                            cells.rx.textContent  = lk.rx_bitrate || '—';
                        });
                    }
                }).catch(function() {});
            }, 5000);
        }

        if (is_mld) {
            // For STA mode: find uplink early (needed for ap_mld_addr)
            var mloUplink = iface.mode === 'sta'
                ? (data.uplinks || []).find(function(u) { return u.sid === sid; }) || null
                : null;

            var _mldAddr = iface.mld_addr
                || (mloUplink && mloUplink.ap_mld_addr)
                || null;

            // Config fields — add new fields here
            var cfgItems = [
                ['SSID',           ssid],
                ['Encryption',     encLabel(enc)],
                ['Interface',      iface.ifname  || '—'],
                ['Network (L3)',   iface.network || '—'],
                iface.mode !== 'sta' ? ['IP address', iface.ip_address || '—'] : null,
                ['MLD address',    _mldAddr || '—'],
                ['Isolate clients',iface.isolate ? 'Yes' : 'No'],
                ['Allowed links',  decodeMldLinks(iface.mld_allowed_links)],
                ['EML disabled',   iface.eml_disable ? 'Yes' : 'No'],
                ['Country',        country],
            ];
            if (iface.mode !== 'sta')
                cfgItems = cfgItems.concat(roamingDetailItems(iface, enc));
            b.appendChild(kvGrid(cfgItems));

            // Per-link table — columns differ for STA vs AP
            var links = iface.links || [];
            if (links.length) {
                b.appendChild(sp('Links', 'display:block;color:var(--wm-faint);font-size:11px;font-weight:bold;letter-spacing:0.5px;margin:10px 0 6px'));
                var tbl = node('table', { style: 'width:100%;border-collapse:collapse;font-size:12px' });
                var thead = node('tr', { style: 'color:var(--wm-muted)' });
                var isSta = iface.mode === 'sta';
                (isSta ? ['Link','Freq','CH','BW','Signal'] : ['Link','Freq','CH','BW','TX','DFS','Util']).forEach(function(h) {
                    thead.appendChild(node('th', { style: 'text-align:left;padding:2px 8px;font-weight:normal' }, h));
                });
                tbl.appendChild(thead);
                links.forEach(function(lk) {
                    var tr = node('tr', { style: 'color:var(--wm-text)' });
                    var cells;
                    if (isSta) {
                        var sigStr = lk.signal != null ? lk.signal + ' dBm' : '—';
                        var sigColor = lk.signal != null ? (lk.signal >= -65 ? 'var(--wm-ok)' : lk.signal >= -75 ? 'var(--wm-warn)' : 'var(--wm-danger)') : 'var(--wm-faint)';
                        cells = [String(lk.link_id),
                            lk.freq    ? lk.freq    + ' MHz' : '—',
                            lk.channel ? String(lk.channel) : '—',
                            lk.bw_mhz  ? lk.bw_mhz  + ' MHz' : '—',
                        ];
                        cells.forEach(function(v) { tr.appendChild(node('td', { style: 'padding:3px 8px' }, v)); });
                        tr.appendChild(node('td', { style: 'padding:3px 8px;color:' + sigColor }, sigStr));
                    } else {
                        [String(lk.link_id),
                         lk.freq    ? lk.freq    + ' MHz' : '—',
                         lk.channel ? String(lk.channel) : '—',
                         lk.bw_mhz  ? lk.bw_mhz  + ' MHz' : '—',
                         lk.txpower != null ? lk.txpower + ' dBm' : '—',
                         lk.dfs_active ? 'CAC' : '—',
                         lk.chan_util != null ? Math.min(lk.chan_util, 100) + '%' : 'n/a',
                        ].forEach(function(v) { tr.appendChild(node('td', { style: 'padding:3px 8px' }, v)); });
                    }
                    tbl.appendChild(tr);
                });
                b.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
            }

            if (iface.mode === 'sta' && mloUplink) {
                addConnStatus(b, mloUplink, null);
            }

        } else if (iface.mode === 'ap') {
            var radio = rids.length ? (data.radios || []).find(function(r) { return r.id === rids[0]; }) : null;
            // Config + runtime fields — add new fields here
            var apItems = [
                ['SSID',             ssid],
                ['Encryption',       encLabel(enc)],
                ['Interface',        iface.ifname  || '—'],
                ['Network (L3)',     iface.network || '—'],
                ['Hidden SSID',      iface.hidden  ? 'Yes' : 'No'],
                ['Isolate clients',  iface.isolate ? 'Yes' : 'No'],
                ['Max stations',     iface.maxassoc != null ? String(iface.maxassoc) : '—'],
                null, null,
                ['Channel',  radio ? (radio.channel ? String(radio.channel) : 'auto') : '—'],
                ['Width',    radio ? (radio.htmode || '—') : '—'],
                ['TX power', radio && radio.txpower_actual != null ? radio.txpower_actual + ' dBm' : '—'],
            ];
            apItems = apItems.concat(roamingDetailItems(iface, enc));
            b.appendChild(kvGrid(apItems));

        } else if (iface.mode === 'mesh') {
            var meshInfo = meshData || {};
            var meshRid  = rids.length ? rids[0] : null;
            var meshRadio = meshRid ? (data.radios || []).find(function(r) { return r.id === meshRid; }) : null;
            var meshItems = [
                ['Mesh ID',        iface.mesh_id || ssid],
                ['Encryption',     encLabel(enc)],
                ['Interface',      iface.ifname  || '—'],
                ['Network (L3)',   iface.network || '—'],
                ['Mesh forwarding',iface.mesh_fwding != null ? (iface.mesh_fwding ? 'Yes' : 'No') : '—'],
                ['TTL',            iface.mesh_ttl != null ? String(iface.mesh_ttl) : '—'],
                ['RSSI threshold', iface.mesh_rssi_threshold != null ? String(iface.mesh_rssi_threshold) + ' dBm' : '—'],
                ['Multicast rate', iface.mcast_rate != null ? String(iface.mcast_rate) + ' kbps' : '—'],
                ['Connected peers', String((meshInfo.peers || []).length)],
                null, null,
                ['Channel',  meshInfo.channel != null ? String(meshInfo.channel) : (meshRadio ? (meshRadio.channel ? String(meshRadio.channel) : 'auto') : '—')],
                ['Width',    meshInfo.htmode || (meshRadio ? (meshRadio.htmode || '—') : '—')],
                ['TX power', meshInfo.txpower != null ? meshInfo.txpower + ' dBm' : (meshRadio && meshRadio.txpower_actual != null ? meshRadio.txpower_actual + ' dBm' : '—')],
            ];
            b.appendChild(kvGrid(meshItems));

        } else {
            // STA config fields — add new fields here
            var staItems = [
                ['SSID',         ssid],
                ['Encryption',   encLabel(enc)],
                ['Interface',    iface.ifname  || '—'],
                ['Network (L3)', iface.network || '—'],
            ];
            b.appendChild(kvGrid(staItems));

            // Uplink connection status (live-updating)
            var uplink = (data.uplinks || []).find(function(u) { return u.sid === sid; });
            if (uplink) {
                var _staRid   = iface.device ? (Array.isArray(iface.device) ? iface.device[0] : iface.device) : null;
                var _staRadio = (_staRid && data.radios) ? data.radios.find(function(r) { return r.id === _staRid; }) : null;
                var _staNoise = _staRadio && _staRadio.noise != null ? _staRadio.noise : null;
                addConnStatus(b, uplink, _staNoise);
            }
        }

        var btnBar = node('div', { 'class': 'wm-actions', style: 'margin-top:10px' });
        btnBar.appendChild(btn('Edit', null, function() { editMode = true; refresh(); }));
        btnBar.appendChild(btnDanger('Remove', function() {
            var warn = is_mld
                ? 'Remove "' + ssid + '"? All clients on all bands will disconnect.'
                : 'Remove "' + ssid + '"?';
            if (!confirm(warn)) return;
            applyFlow(applyDiv, function() {
                var isRelaydUplink = !is_mld && data.relayd && data.relayd.active &&
                    iface.network && iface.network === data.relayd.uplink_net;
                var isRepeaterSta = !is_mld && iface.repeater && iface.mode === 'sta';
                var prom = is_mld ? wireless.mld_remove(sid) : wireless.iface_remove(sid);
                if (isRelaydUplink) prom = prom.then(function() { return wireless.relayd_remove(); });
                if (isRepeaterSta) prom = prom.then(function() { return wireless.repeater_fw_remove(); });
                return prom.then(function(r) {
                    return Object.assign({}, r, { restartRequired: r.ok ? removalRestartRequired(is_mld, iface) : 'none' });
                });
            }, _onApplied);
        }));
        b.appendChild(btnBar);
        return b;
    }

    function buildEditForm() {
        if (iface.mode === 'monitor') {
            return node('div', { style: 'color:var(--wm-muted);font-size:12px;padding:6px 0' },
                'Monitor interfaces have no editable wireless settings.');
        }
        // Field definitions — add new editable fields here (one line each).
        // types: text | number | password | select | checkbox
        function has6gLink(list) {
            return (list || []).some(function(rid) { return radioBandKey(rid) === '6g'; });
        }
        var defs;
        if (is_mld) {
            var mldRole   = iface.mode === 'sta' ? 'sta' : 'ap';
            var mldRadio  = rids.length ? rids[0] : radioForBandKey('5g');
            var mldOpts   = encOptionsFor(mldRadio, mldRole, enc, { force6g: has6gLink(rids) });
            defs = [
                { label: 'SSID',             key: 'ssid',       type: 'text',     val: ssid, short: true },
                { label: 'Password',         key: 'key',        type: 'password', val: iface.key || '', short: true },
                { label: 'Security',         key: 'encryption', type: 'select',   opts: mldOpts, val: enc },
                { label: 'Network',          key: 'network',    type: 'network',  val: iface.network || 'lan' },
                { label: 'Client isolation', key: 'isolate',    type: 'checkbox', val: iface.isolate,
                  hint: 'Blocks direct traffic between clients connected to this network; useful for guest networks.' },
            ];
        } else if (iface.mode === 'ap') {
            var apRadio = rids.length ? (data.radios || []).find(function(r) { return r.id === rids[0]; }) : null;
            var apBand  = apRadio ? apRadio.id : radioForBandKey('5g');
            var apBandKey = radioBandKey(apBand);
            var apChVal = apRadio ? (apRadio.channel === 'auto' || apRadio.channel == null ? 'auto' : String(apRadio.channel)) : 'auto';
            var apChOpts = channelOptionsFor(apBand);
            if (apChVal !== 'auto' && !apChOpts.some(function(o) { return o[0] === apChVal; }))
                apChOpts.push([apChVal, apChVal]);
            var apChSel = selectEl(apChOpts, apChVal);
            apChSel.classList.add('wm-radio-select');
            var apModeSel = null, apHtIn = null, apHtRow = null;
            if (apRadio) {
                var apModeCtl = createFixedRadioModeControls(apBand, apRadio.htmode);
                apModeSel = apModeCtl.modeSel;
                apHtIn = apModeCtl.widthSel;
                apHtRow = apModeCtl.widthRow;
            }
            if (apRadio) {
                (function() {
                    var rid = apBand, country = radioCountryFor(apBand);
                    loadChannelsForRadio(rid, country, function(list) {
                        var cur = apChSel.value || apChVal;
                        var opts = (list && list.length)
                            ? channelOptsFromList(rid, list, cur)
                            : fallbackChannelOptions(rid, cur);
                        applySelectOptions(apChSel, opts, cur);
                    });
                })();
            }
            defs = [
                { label: 'SSID',             key: 'ssid',      type: 'text',     val: ssid, short: true },
                { label: 'Password',         key: 'key',       type: 'password', val: iface.key || '', short: true },
                { label: 'Security',         key: 'encryption',type: 'select',   opts: encOptionsFor(apBand, 'ap', enc), val: enc },
                { label: 'Network',          key: 'network',   type: 'network',  val: iface.network || 'lan' },
                { label: 'Max stations',     key: 'maxassoc',  type: 'number',   val: iface.maxassoc != null ? String(iface.maxassoc) : '', placeholder: 'unlimited', short: true },
                { label: 'Hidden SSID',      key: 'hidden',    type: 'checkbox', val: iface.hidden,
                  hint: 'Do not broadcast the SSID in beacon frames; clients must manually specify the network name.' },
                { label: 'Client isolation', key: 'isolate',   type: 'checkbox', val: iface.isolate,
                  hint: 'Blocks direct traffic between clients connected to this network; useful for guest networks.' },
                { label: 'WDS bridge',       key: 'wds',       type: 'checkbox', val: iface.wds,
                  hint: 'Enable 4-address WDS bridging so this AP can bridge frames with another WDS-capable AP; both ends must enable WDS.' },
            ];
        } else if (iface.mode === 'mesh') {
            var meshRadioId = rids.length ? rids[0] : radioForBandKey('5g');
            var meshOpts = encOptionsFor(meshRadioId, 'sta', enc, { force6g: has6gLink(rids) });
            defs = [
                { label: 'Mesh ID',         key: 'mesh_id',      type: 'text',     val: iface.mesh_id || ssid, short: true },
                { label: 'Password',        key: 'key',          type: 'password', val: iface.key || '', short: true },
                { label: 'Security',        key: 'encryption',   type: 'select',   opts: meshOpts, val: enc },
                { label: 'Network',         key: 'network',      type: 'network',  val: iface.network || 'mesh_batman' },
                { label: 'Mesh forwarding', key: 'mesh_fwding',  type: 'checkbox', val: iface.mesh_fwding !== null ? iface.mesh_fwding : true },
            ];
        } else {
            var staRole  = 'sta';
            var staRadio = rids.length ? rids[0] : radioForBandKey('5g');
            var staOpts  = encOptionsFor(staRadio, staRole, enc, { force6g: has6gLink(rids) });
            if (iface.mode === 'adhoc') {
                defs = [
                    { label: 'SSID',     key: 'ssid',       type: 'text',     val: ssid, short: true },
                    { label: 'Password', key: 'key',        type: 'password', val: iface.key || '', short: true },
                    { label: 'Security', key: 'encryption', type: 'select',   opts: staOpts, val: enc },
                    { label: 'Network',  key: 'network',    type: 'network',  val: iface.network || '', forSTA: false },
                ];
            } else {
                defs = [
                    { label: 'SSID',     key: 'ssid',       type: 'text',     val: ssid, short: true },
                    { label: 'Password', key: 'key',        type: 'password', val: iface.key || '', short: true },
                    { label: 'Security', key: 'encryption', type: 'select',   opts: staOpts, val: enc },
                    { label: 'Network',  key: 'network',    type: 'network',  val: iface.network || 'wwan', forSTA: true },
                ];
            }
        }

        var ctrls = {};
        var b = node('div', {});
        defs.forEach(function(d) {
            var ctrl;
            if      (d.type === 'text' || d.type === 'number') ctrl = inputField(d.val || '', d.placeholder || '');
            else if (d.type === 'password') ctrl = inputField(d.val, 'password');
            else if (d.type === 'select')   ctrl = selectEl(d.opts, d.val);
            else if (d.type === 'checkbox') ctrl = checkbox(!!d.val);
            else if (d.type === 'network')  ctrl = networkSel(d.val, d.forSTA);
            ctrls[d.key] = ctrl;
            if (d.type === 'password') {
                b.appendChild(formRow(d.label, pwdWrap(ctrl, !!d.short)));
            } else {
                if (d.short && ctrl.classList) ctrl.classList.add('wm-input-short');
                if (d.hint) b.appendChild(formRowWithHint(d.label, ctrl, d.hint));
                else b.appendChild(formRow(d.label, ctrl));
            }
        });

        // Radio-level controls for AP mode
        if (iface.mode === 'ap' && apRadio) {
            b.appendChild(node('div', { style: 'border-top:1px solid var(--wm-border);margin:10px 0 6px' }));
            b.appendChild(formRow('Mode', apModeSel));
            var apChWrap = node('div', {});
            apChWrap.appendChild(apChSel);
            if (apBandKey === '5g') apChWrap.appendChild(sp('DFS (CAC ~60s): 52–144', 'display:block;color:var(--wm-muted);font-size:11px;margin-top:3px'));
            b.appendChild(formRow('Channel', apChWrap));
            b.appendChild(apHtRow);
        }

        // Advanced security & roaming (AP and MLD AP only)
        var roaming = null;
        var isApLike = (is_mld && iface.mode !== 'sta') || (!is_mld && iface.mode === 'ap');
        if (isApLike) {
            var caps = feHostapdRoaming();
            var pInfo = fePmfInfo(enc);
            var pmfSel = selectEl(pInfo.opts, (iface.ieee80211w !== null && iface.ieee80211w !== undefined)
                ? String(iface.ieee80211w) : pInfo.def);
            if (!pInfo.opts.some(function(o) { return o[0] === pmfSel.value; }))
                pmfSel.value = pInfo.def;
            var pmfRow = formRow('PMF (802.11w)', pmfSel);
            var ftCb = checkbox(!!iface.ieee80211r);
            var mdIn = inputField(iface.mobility_domain || '', '4 hex digits (optional)');
            mdIn.maxLength = 4;
            mdIn.classList.add('wm-input-short');
            var ftDsCb = checkbox(iface.ft_over_ds !== false);
            var ftRow = formRowWithHint('802.11r fast roaming', ftCb,
                'Enable 802.11r Fast BSS Transition (FT) for faster roaming between APs; requires WPA2/WPA3 and client support.');
            var mdRow = formRow('Mobility domain', mdIn);
            var ftDsRow = formRowWithHint('FT over DS', ftDsCb,
                'Fast BSS Transition over the Distribution System: exchanges 802.11r roaming frames through the network backbone instead of over the air; usually keep enabled.');
            var kCb = checkbox(!!iface.ieee80211k);
            var kRow = formRowWithHint('802.11k RRM', kCb,
                'Radio Resource Measurement: the AP provides neighbor reports to help clients find a better AP for roaming.');
            var vCb = checkbox(!!iface.bss_transition);
            var vRow = formRowWithHint('802.11v BSS transition', vCb,
                'BSS Transition Management: allows the AP to suggest or steer clients toward a better AP during roaming.');
            var dtimIn = inputField(iface.dtim_period != null ? String(iface.dtim_period) : '', '2');
            dtimIn.classList.add('wm-input-short');

            function syncRoamingUI() {
                var curEnc = ctrls.encryption ? ctrls.encryption.value : enc;
                var info = fePmfInfo(curEnc);
                pmfRow.style.display = info.visible ? '' : 'none';
                if (info.visible) {
                    var prev = pmfSel.value;
                    var next = info.opts.some(function(o) { return o[0] === prev; }) ? prev : info.def;
                    applySelectOptions(pmfSel, info.opts, next);
                }
                var ftOk = caps.r && !!FE_FT_ENC[curEnc];
                ftRow.style.display = ftOk ? '' : 'none';
                if (!ftOk) ftCb.checked = false;
                var showDeps = ftOk && ftCb.checked;
                mdRow.style.display = showDeps ? '' : 'none';
                ftDsRow.style.display = showDeps ? '' : 'none';
            }
            ftCb.onchange = syncRoamingUI;
            syncRoamingUI();

            var advBody = node('div', {});
            advBody.appendChild(pmfRow);
            if (caps.r) { advBody.appendChild(ftRow); advBody.appendChild(mdRow); advBody.appendChild(ftDsRow); }
            if (caps.k) advBody.appendChild(kRow);
            if (caps.v) advBody.appendChild(vRow);
            var advOpen = !!(iface.ieee80211r || iface.ieee80211k || iface.bss_transition ||
                (iface.ieee80211w && FE_PMF_ALLOWED[enc] && String(iface.ieee80211w) !== '0'));
            b.appendChild(collapsibleStatic('wifi_adv_' + sid, 'Advanced security & roaming', advBody, advOpen));
            var paramBody = node('div', {});
            paramBody.appendChild(formRow('DTIM period', dtimIn));
            paramBody.appendChild(sp('Delivery Traffic Indication Message interval (1–255, default 2).',
                'display:block;color:var(--wm-muted);font-size:11px;margin:-4px 0 4px'));
            b.appendChild(collapsibleStatic('wifi_param_' + sid, 'Advanced parameters', paramBody, iface.dtim_period != null));
            roaming = { pmfSel: pmfSel, pmfRow: pmfRow, ftRow: ftRow, ftCb: ftCb, mdIn: mdIn, ftDsCb: ftDsCb,
                        kCb: kCb, vCb: vCb, dtimIn: dtimIn, caps: caps, sync: syncRoamingUI };
            if (ctrls.encryption) {
                var prevEncChange = ctrls.encryption.onchange;
                ctrls.encryption.onchange = function() {
                    if (prevEncChange) prevEncChange();
                    syncRoamingUI();
                };
            }
        }

        var saveBtn = btn('Save & Apply', null, function() {
            var p = {};
            defs.forEach(function(d) {
                var ctrl = ctrls[d.key];
                if (!ctrl) return;
                if      (d.type === 'checkbox') p[d.key] = ctrl.checked ? '1' : '0';
                else if (d.type === 'select')   p[d.key] = ctrl.value;
                else if (d.type === 'network')  p[d.key] = ctrl._getValue ? ctrl._getValue() : '';
                else                            p[d.key] = ctrl.value;
            });
            if (roaming) {
                if (roaming.pmfRow.style.display !== 'none')
                    p.ieee80211w = roaming.pmfSel.value;
                if (roaming.caps.r) {
                    if (roaming.ftRow.style.display !== 'none' && roaming.ftCb.checked) {
                        p.ieee80211r = '1';
                        p.mobility_domain = roaming.mdIn.value.trim();
                        p.ft_over_ds = roaming.ftDsCb.checked ? '1' : '0';
                    } else {
                        p.ieee80211r = '0';
                        p.mobility_domain = '';
                    }
                }
                if (roaming.caps.k) p.ieee80211k = roaming.kCb.checked ? '1' : '0';
                if (roaming.caps.v) p.bss_transition = roaming.vCb.checked ? '1' : '0';
                if (roaming.dtimIn) p.dtim_period = roaming.dtimIn.value.trim();
            }
            var errs = [];
            var e;
            defs.forEach(function(d) {
                var ctrl = ctrls[d.key];
                if (!ctrl) return;
                if (d.type === 'text' && d.key === 'ssid') {
                    if ((e = feValidateSsid(ctrl.value, 'SSID'))) errs.push(e);
                } else if (d.type === 'text' && d.key === 'mesh_id') {
                    if ((e = feValidateSsid(ctrl.value, 'Mesh ID'))) errs.push(e);
                } else if (d.type === 'number' && d.key === 'maxassoc') {
                    var mv = ctrl.value.trim();
                    if (mv && (!/^[0-9]+$/.test(mv) || parseInt(mv, 10) < 1 || parseInt(mv, 10) > 1024))
                        errs.push('Max stations must be a number between 1 and 1024');
                } else if (d.type === 'password') {
                    var curEnc = p.encryption || iface.encryption;
                    if ((e = feValidateKey(curEnc, ctrl.value))) errs.push(e);
                } else if (d.type === 'network') {
                    if ((e = feValidateNetworkName(p[d.key]))) errs.push(e);
                }
            });
            if (roaming && roaming.caps.r && roaming.ftRow.style.display !== 'none' && roaming.ftCb.checked) {
                var mdv = roaming.mdIn.value.trim();
                if (mdv && !/^[0-9a-fA-F]{4}$/.test(mdv))
                    errs.push('Mobility domain must be 4 hex digits');
            }
            if (roaming && roaming.dtimIn) {
                var dtv = roaming.dtimIn.value.trim();
                if (dtv && (!/^[0-9]+$/.test(dtv) || parseInt(dtv, 10) < 1 || parseInt(dtv, 10) > 255))
                    errs.push('DTIM period must be between 1 and 255');
            }
            var effSsid = p.mesh_id !== undefined ? p.mesh_id : (p.ssid !== undefined ? p.ssid : ssid);
            if (iface.mode !== 'sta' && effSsid && !errs.length) {
                var dup = (_data.ifaces || []).some(function(i) {
                    return i.sid !== sid && i.mode !== 'sta' && i.mode !== 'monitor' && !i.mlo && (i.ssid === effSsid || i.mesh_id === effSsid);
                }) || (_data.mlds || []).some(function(m) {
                    return m.sid !== sid && m.mode !== 'sta' && m.ssid === effSsid;
                });
                if (dup) errs.push('SSID "' + effSsid + '" already exists');
            }
            if (errs.length) { feSetErr(applyDiv, errs.join('; ')); return; }
            applyFlow(applyDiv, function() {
                function applyIface() {
                    var ifaceProm = is_mld ? wireless.mld_set(sid, p) : wireless.iface_set(sid, p);
                    return ifaceProm.then(function(r) { return Object.assign({ restartRequired: r.ok ? 'wifi' : 'none' }, r); });
                }
                if (iface.mode === 'ap' && apRadio) {
                    var rp = { channel: apChSel.value || 'auto',
                               htmode: wifiHtmodeFromSelection(apModeSel.value, apHtIn.value, apRadio.htmode) };
                    var oldRp = { channel: apRadio.channel || 'auto' };
                    if (apRadio.htmode) oldRp.htmode = apRadio.htmode;
                    return wireless.radio_set(apRadio.id, rp).then(function(rr) {
                        if (!rr.ok) return Object.assign({ restartRequired: 'none' }, rr);
                        return applyIface().then(function(r) {
                            if (!r.ok) {
                                return wireless.radio_set(apRadio.id, oldRp).then(function() { return r; }, function() { return r; });
                            }
                            if (rr.warnings && rr.warnings.length)
                                r.warnings = (r.warnings || []).concat(rr.warnings);
                            return r;
                        });
                    });
                }
                return applyIface();
            }, function() { editMode = false; delete _netExpandState[sid]; if (_onApplied) _onApplied(); });
        });
        b.appendChild(node('div', { 'class': 'wm-actions', style: 'margin-top:10px' },
            saveBtn, btnSecondary('Cancel', function() { editMode = false; refresh(); })));
        return b;
    }

    wrapper.appendChild(row);

    var isStaLost = iface.mode === 'sta' && (status === 'DISCONNECTED' || status === 'SCANNING');
    if (isStaLost || status === 'INIT_FAILED') removeBtn.style.display = 'none';
    if (status === 'INIT_FAILED' || isStaLost) {
        var warnMsg = status === 'INIT_FAILED'
            ? 'Configuration lost — this network is no longer active. Remove it and set it up again using the wizard.'
            : 'Network unreachable — cannot connect to the target network. The network may be out of range or the password may have changed. Remove and reconnect via the wizard.';
        var warnBar = node('div', {
            style: 'background:var(--wm-warn-soft);border-top:1px solid var(--wm-warn-border);padding:9px 14px;' +
                   'display:flex;align-items:center;gap:10px'
        });
        warnBar.appendChild(sp('⚠', 'color:var(--wm-warn);font-size:13px;flex-shrink:0'));
        warnBar.appendChild(node('span', { style: 'color:var(--wm-warn);font-size:12px;flex:1;line-height:1.4' }, warnMsg));
        var fixBtn = btn('Remove and reconfigure', 'var(--wm-warn)', function(e) {
            e.stopPropagation();
            if (!confirm(tfmt('Remove "%s" and open wizard to reconfigure?', ssid))) return;
            delete _netExpandState[sid];
            applyFlow(applyDiv, function() {
                var prom = is_mld ? wireless.mld_remove(sid) : wireless.iface_remove(sid);
                return prom.then(function(r) {
                    return Object.assign({}, r, { restartRequired: r.ok ? removalRestartRequired(is_mld, iface) : 'none' });
                });
            }, function() {
                if (_onApplied) _onApplied();
                if (is_mld) wizardMLO(_onApplied);
                else        wizardStation(_onApplied);
            });
        });
        fixBtn.style.cssText += ';padding:3px 10px;font-size:12px;flex-shrink:0';
        warnBar.appendChild(fixBtn);
        wrapper.appendChild(warnBar);
    }

    wrapper.appendChild(panel);
    wrapper.appendChild(applyDiv);
    if (expanded) refresh();
    return wrapper;
}

// ── CLIENTS TAB ───────────────────────────────────────────────────────────────

function renderClients(data) {
    var clients = data.clients || [];
    var el      = node('div', { 'class': 'wm-clients-section' });

    var ssidMap = {};
    (data.ifaces || []).forEach(function(f) { if (f.ifname && f.ssid) ssidMap[f.ifname] = f.ssid; });
    (data.mlds   || []).forEach(function(m) { if (m.ifname && m.ssid) ssidMap[m.ifname] = m.ssid; });

    var eht  = clients.filter(function(c) { return c.is_mld; }).length;
    var sigs = clients.map(function(c) { return bestClientSignal(c); }).filter(function(s) { return s != null; });
    var avg  = sigs.length ? Math.round(sigs.reduce(function(a,b){ return a+b; }, 0) / sigs.length) : null;

    var baseSummary = tfmt('Total: %s', clients.length + (clients.length === 1 ? ' client' : ' clients'));
    if (eht) baseSummary += ' ' + tfmt('· WiFi 7: %s', eht);
    if (avg != null) baseSummary += ' ' + tfmt('· Average signal: %s dBm', avg);

    var summarySpan = spClass(baseSummary, 'wm-section-sub');
    var head = node('div', { 'class': 'wm-section-head wm-clients-head' },
        node('div', { 'class': 'wm-section-title' },
            spClass('Clients', 'wm-section-title-text'),
            summarySpan
        )
    );
    el.appendChild(head);

    if (!clients.length) {
        el.appendChild(node('div', { 'class': 'wm-empty' }, tr('No clients connected.')));
        return el;
    }

    function mkSelect(options, current, cls) {
        var sel = node('select', { 'class': 'wm-select' + (cls ? ' ' + cls : '') });
        options.forEach(function(o) {
            var op = document.createElement('option');
            op.value = o[0];
            op.textContent = o[1];
            sel.appendChild(op);
        });
        sel.value = current;
        if (sel.value !== current && options.length) sel.value = options[0][0];
        return sel;
    }

    var ssidOptions = [['', tr('All SSIDs')]];
    var seenSsid = {};
    clients.forEach(function(c) {
        var s = ssidMap[c.ifname];
        if (s && !seenSsid[s]) { seenSsid[s] = true; ssidOptions.push([s, s]); }
    });
    var radioOptions = [['', tr('All radios')]];
    var seenRadio = {};
    clients.forEach(function(c) {
        clientRadioIds(c, data).forEach(function(rid) {
            if (seenRadio[rid]) return;
            seenRadio[rid] = true;
            radioOptions.push([rid, radioBandLabel(rid) + ' (' + rid + ')']);
        });
    });
    radioOptions.slice(1).sort(function(a, b) {
        return radioSortIndex(a[0]) - radioSortIndex(b[0]);
    });
    var sortOptions = [
        ['signal-desc', tr('Signal (strongest)')],
        ['rate-desc', tr('Speed (highest)')],
        ['traffic-desc', tr('Traffic (highest)')],
        ['connected-desc', tr('Connected time')],
        ['hostname-asc', tr('Hostname (A–Z)')],
        ['ssid-asc', tr('SSID (A–Z)')],
        ['ip-asc', tr('IP address')],
        ['mac-asc', tr('MAC address')]
    ];

    var searchIn = inputField(_clientUi.q, 'Search MAC / hostname / IP / SSID');
    searchIn.classList.add('wm-client-search');
    searchIn.setAttribute('aria-label', tr('Search clients'));
    searchIn.value = _clientUi.q || '';
    var ssidSel = mkSelect(ssidOptions, _clientUi.ssid || '', 'wm-client-ssid-filter');
    var radioSel = mkSelect(radioOptions, _clientUi.radio || '', 'wm-client-radio-filter');
    var sortSel = mkSelect(sortOptions, _clientUi.sort || 'signal-desc', 'wm-client-sort');
    ssidSel.setAttribute('aria-label', tr('Filter by SSID'));
    radioSel.setAttribute('aria-label', tr('Filter by radio'));
    sortSel.setAttribute('aria-label', tr('Sort clients'));

    var filters = node('div', { 'class': 'wm-client-filters' },
        searchIn, ssidSel, radioSel, sortSel);
    el.appendChild(filters);

    var listHost = node('div', {});

    function clientSsid(c) { return ssidMap[c.ifname] || ''; }
    function clientRateSum(c) {
        var r = _clientRates[String(c.mac).toLowerCase()];
        return r ? ((r.down || 0) + (r.up || 0)) : 0;
    }
    function ipNum(ip) {
        if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(String(ip || ''))) return null;
        return String(ip).split('.').reduce(function(a, p) { return (a * 256) + parseInt(p, 10); }, 0);
    }
    var sorters = {
        'signal-desc': function(a, b) {
            var as = bestClientSignal(a), bs = bestClientSignal(b);
            if (as == null && bs == null) return 0;
            if (as == null) return 1;
            if (bs == null) return -1;
            return bs - as;
        },
        'rate-desc': function(a, b) { return clientRateSum(b) - clientRateSum(a); },
        'traffic-desc': function(a, b) {
            return ((b.tx_bytes || 0) + (b.rx_bytes || 0)) - ((a.tx_bytes || 0) + (a.rx_bytes || 0));
        },
        'connected-desc': function(a, b) { return (b.connected_time || 0) - (a.connected_time || 0); },
        'hostname-asc': function(a, b) {
            var ah = String(a.hostname || ''), bh = String(b.hostname || '');
            if (!ah && !bh) return 0;
            if (!ah) return 1;
            if (!bh) return -1;
            return ah.localeCompare(bh, undefined, { sensitivity: 'base' });
        },
        'ssid-asc': function(a, b) {
            return clientSsid(a).localeCompare(clientSsid(b), undefined, { sensitivity: 'base' });
        },
        'ip-asc': function(a, b) {
            var an = ipNum(a.ip_address), bn = ipNum(b.ip_address);
            if (an == null && bn == null) return 0;
            if (an == null) return 1;
            if (bn == null) return -1;
            return an - bn;
        },
        'mac-asc': function(a, b) { return String(a.mac).localeCompare(String(b.mac)); }
    };

    function paint() {
        var q = String(_clientUi.q || '').trim().toLowerCase();
        var visible = clients.filter(function(c) {
            if (q) {
                var hay = [c.mac, c.hostname, c.ip_address, clientSsid(c)]
                    .concat(clientRadioIds(c, data).map(function(rid) {
                        return rid + ' ' + radioBandLabel(rid);
                    })).join(' ').toLowerCase();
                if (hay.indexOf(q) < 0) return false;
            }
            if (_clientUi.ssid && clientSsid(c) !== _clientUi.ssid) return false;
            if (_clientUi.radio && clientRadioIds(c, data).indexOf(_clientUi.radio) < 0) return false;
            return true;
        });
        var sorter = sorters[_clientUi.sort] || sorters['signal-desc'];
        visible.sort(function(a, b) {
            var d = sorter(a, b);
            return d || String(a.mac).localeCompare(String(b.mac));
        });

        var filtered = !!q || !!_clientUi.ssid || !!_clientUi.radio;
        summarySpan.textContent = baseSummary +
            (filtered ? ' ' + tfmt('· Showing %s of %s', visible.length, clients.length) : '');

        while (listHost.firstChild) listHost.removeChild(listHost.firstChild);
        if (!visible.length) {
            listHost.appendChild(node('div', { 'class': 'wm-empty' }, tr('No matching clients.')));
            return;
        }
        var cliList = node('div', { 'class': 'wm-client-list' });

        visible.forEach(function(c) {
            var mac_key = c.mac.replace(/:/g, '');

            // ── HEADER (always visible) ───────────────────────────────────────
            var hdrEl = node('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' });
            hdrEl.appendChild(sp(c.mac, 'color:var(--wm-strong);font-family:monospace;font-size:13px'));
            if (c.hostname) hdrEl.appendChild(sp(c.hostname, 'color:var(--wm-strong);font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'));
            if (c.ip_address) hdrEl.appendChild(sp(c.ip_address, 'color:var(--wm-info);font-size:12px;font-family:monospace'));
            if (c.tx_bytes != null || c.rx_bytes != null) {
                var trafficEl = sp('↓ ' + fmtBytes(c.tx_bytes || 0) + ' ↑ ' + fmtBytes(c.rx_bytes || 0),
                    'color:var(--wm-muted);font-size:11px;font-family:monospace;white-space:nowrap');
                trafficEl.title = tr('Cumulative traffic since association');
                hdrEl.appendChild(trafficEl);
            }
            var live = _clientRates[String(c.mac).toLowerCase()];
            if (live && (live.down != null || live.up != null)) {
                var active = (live.down || 0) + (live.up || 0) > 0.5;
                var liveEl = sp('↓ ' + fmtRate(live.down) + ' ↑ ' + fmtRate(live.up),
                    'color:' + (active ? 'var(--wm-ok)' : 'var(--wm-muted)') +
                    ';font-size:11px;font-family:monospace;white-space:nowrap');
                liveEl.title = tr('Current throughput (sampled every 10 s)');
                hdrEl.appendChild(liveEl);
            }

            // WiFi gen badge
            var mb = modeBadge((c.tx_bitrate || '') + ' ' + (c.rx_bitrate || ''), c.is_mld);
            if (mb) hdrEl.appendChild(mb);

            // Band pills per active link (or from iface for legacy)
            if (c.links && c.links.length) {
                c.links.forEach(function(lk) {
                    var rid = clientLinkBand(c.ifname, lk.link_id, data);
                    if (rid) hdrEl.appendChild(bandPill(rid));
                });
            } else {
                var iface = (data.ifaces || []).find(function(f) { return f.ifname === c.ifname; });
                if (iface && iface.device) hdrEl.appendChild(bandPill(Array.isArray(iface.device) ? iface.device[0] : iface.device));
            }

            // Signal (best per-link for MLO — iw top-level is 0 for MLO)
            hdrEl.appendChild(signalBars(bestClientSignal(c)));

            // Best speed
            var spd = bestClientSpeed(c);
            if (spd) hdrEl.appendChild(muted(spd));
            var det = bestClientDetail(c);
            if (det) hdrEl.appendChild(sp(det, 'font-size:11px;color:var(--wm-muted);font-family:monospace'));

            // Connected time
            if (c.connected_time) hdrEl.appendChild(muted(formatDuration(c.connected_time)));

            // SSID
            if (c.ifname) {
                var cSsid = ssidMap[c.ifname];
                if (cSsid) hdrEl.appendChild(sp('"' + cSsid + '"', 'color:var(--wm-info);font-size:12px'));
            }

            // ── BODY (expanded) ───────────────────────────────────────────────
            var deauthDiv = node('div', {});
            var bodyFn = function() {
                var b = node('div', { style: 'margin-top:8px' });

                if (c.flags && c.flags.length) {
                    var flags = node('div', { style: 'margin-bottom:8px' });
                    c.flags.forEach(function(f) {
                        flags.appendChild(sp(f, 'font-size:11px;padding:1px 6px;background:var(--wm-chip-bg);color:var(--wm-info);border-radius:3px;margin-right:4px'));
                    });
                    b.appendChild(flags);
                }
                if (c.roaming) {
                    b.appendChild(rowEl(lbl('Roaming'), roamingChips(c.roaming)));
                }

                if (c.hostname || c.ip_address) {
                    b.appendChild(rowEl(lbl('Hostname'), val(c.hostname || '—')));
                    b.appendChild(rowEl(lbl('IP address'), val(c.ip_address || '—')));
                }
                if (c.tx_bytes != null || c.rx_bytes != null) {
                    b.appendChild(rowEl(lbl('Traffic (down / up)'),
                        val('↓ ' + fmtBytes(c.tx_bytes || 0) + ' / ↑ ' + fmtBytes(c.rx_bytes || 0))));
                    var lr = _clientRates[String(c.mac).toLowerCase()];
                    b.appendChild(rowEl(lbl('Live rate (down / up)'),
                        val('↓ ' + fmtRate(lr ? lr.down : null) + ' / ↑ ' + fmtRate(lr ? lr.up : null))));
                }

                // For legacy (non-MLO) show TX/RX as plain text; for MLO the per-link table has the real data
                if (!c.is_mld) {
                    b.appendChild(rowEl(lbl('TX / RX'), val((c.tx_bitrate || '?') + ' / ' + (c.rx_bitrate || '?'))));
                }

                // Per-link table
                if (c.links && c.links.length) {
                    b.appendChild(sp('Per-link', 'display:block;color:var(--wm-muted);font-size:12px;margin:8px 0 4px'));
                    var tbl = node('table', { style: 'width:100%;border-collapse:collapse;font-size:12px' });
                    var th = node('tr', { style: 'color:var(--wm-muted)' });
                    ['Band', 'Signal', '↓ Download', '↑ Upload'].forEach(function(h) {
                        th.appendChild(node('th', { style: 'text-align:left;padding:2px 6px;font-weight:normal' }, h));
                    });
                    tbl.appendChild(th);
                    c.links.forEach(function(lk) {
                        var trEl = node('tr', { style: 'color:var(--wm-text);vertical-align:top' });
                        // Band
                        var bandTd = node('td', { style: 'padding:4px 6px' });
                        var rid = clientLinkBand(c.ifname, lk.link_id, data);
                        if (rid) bandTd.appendChild(bandPill(rid)); else bandTd.appendChild(document.createTextNode(tr('—')));
                        trEl.appendChild(bandTd);
                        // Signal — 0 means unmeasured/idle
                        var sigTd = node('td', { style: 'padding:4px 6px;white-space:nowrap' });
                        var lkSig = (typeof lk.signal === 'number' && lk.signal < 0) ? lk.signal : null;
                        var _lkRadio = rid ? (data.radios || []).find(function(r) { return r.id === rid; }) : null;
                        var _lkNoise = _lkRadio && _lkRadio.noise != null ? _lkRadio.noise : null;
                        if (lkSig != null) {
                            var sc = lkSig >= -65 ? 'var(--wm-ok)' : lkSig >= -75 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                            sigTd.appendChild(sp(lkSig + (_lkNoise != null ? ' / ' + _lkNoise : '') + ' dBm', 'color:' + sc));
                        } else {
                            sigTd.appendChild(sp('—', 'color:var(--wm-faint)'));
                        }
                        trEl.appendChild(sigTd);
                        // RX (download) then TX (upload) — speed + detail on two lines
                        [lk.rx_bitrate, lk.tx_bitrate].forEach(function(bitrateStr) {
                            var td = node('td', { style: 'padding:4px 6px' });
                            var p = parseBitrate(bitrateStr);
                            if (p && p.speed) {
                                td.appendChild(node('div', {}, p.speed));
                                if (p.detail) td.appendChild(node('div', { style: 'color:var(--wm-muted);font-size:11px;margin-top:1px' }, p.detail));
                            } else {
                                td.appendChild(sp('—', 'color:var(--wm-faint)'));
                            }
                            trEl.appendChild(td);
                        });
                        tbl.appendChild(trEl);
                    });
                    b.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
                }

                // Neg-TTLM is only negotiated by multi-link multi-radio (MLMR) clients.
                if (c.is_mld && c.max_simul_links != null && c.max_simul_links > 1) {
                    b.appendChild(renderNegTtlm(c, data));
                }

                b.appendChild(node('div', { style: 'margin-top:10px' },
                    btnDanger('Disconnect client', function() {
                        if (!confirm(tfmt('Disconnect %s?', c.mac))) return;
                        wireless.clients_deauth(c.ifname, c.mac).then(function(r) {
                            while (deauthDiv.firstChild) deauthDiv.removeChild(deauthDiv.firstChild);
                            deauthDiv.appendChild(r && r.ok ? successBadge('Disconnected') : inlineErr('Failed: ' + humanError((r && r.error) || 'unknown error')));
                        }).catch(function(e) {
                            while (deauthDiv.firstChild) deauthDiv.removeChild(deauthDiv.firstChild);
                            deauthDiv.appendChild(inlineErr('Failed: ' + humanError(e && e.message ? e.message : String(e || ''))));
                        });
                    }),
                    deauthDiv
                ));
                return b;
            };

            // MLO clients open by default — per-link info is the interesting part
            cliList.appendChild(card(collapsible('cli_' + mac_key, hdrEl, bodyFn, c.is_mld)));
        });
        listHost.appendChild(cliList);
    }

    searchIn.addEventListener('input', function() { _clientUi.q = searchIn.value; paint(); });
    ssidSel.addEventListener('change', function() { _clientUi.ssid = ssidSel.value; paint(); ssidSel.blur(); });
    radioSel.addEventListener('change', function() { _clientUi.radio = radioSel.value; paint(); radioSel.blur(); });
    sortSel.addEventListener('change', function() { _clientUi.sort = sortSel.value; paint(); sortSel.blur(); });

    el.appendChild(listHost);
    paint();
    return el;
}

// ── MESH POINT SECTION ────────────────────────────────────────────────────────

function renderMeshPoints(data) {
    var meshes = (data.meshes || []).slice().sort(function(a, b) {
        var ar = sortedRadioIds(a.device), br = sortedRadioIds(b.device);
        var ai = ar.length ? radioSortIndex(ar[0]) : 9999;
        var bi = br.length ? radioSortIndex(br[0]) : 9999;
        return ai - bi;
    });
    if (!meshes.length) return null;

    var el = node('div', { 'class': 'wm-clients-section wm-mesh-section' });
    var totalPeers = 0;
    meshes.forEach(function(m) { totalPeers += (m.peers || []).length; });
    var meshWord = meshes.length === 1 ? tr('mesh point') : tr('mesh points');
    var peerWord = totalPeers === 1 ? tr('peer') : tr('peers');
    var summary = tfmt('Total: %s', meshes.length + ' ' + meshWord) + ' · ' + totalPeers + ' ' + peerWord;

    el.appendChild(node('div', { 'class': 'wm-section-head wm-clients-head' },
        node('div', { 'class': 'wm-section-title' },
            spClass('Mesh Point', 'wm-section-title-text'),
            spClass(summary, 'wm-section-sub')
        )
    ));

    var list = node('div', { 'class': 'wm-client-list' });
    meshes.forEach(function(mesh, idx) {
        var rids = sortedRadioIds(mesh.device);
        var peers = mesh.peers || [];
        var meshSsid = mesh.ssid || mesh.mesh_id || '(no SSID)';

        var hdrEl = node('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' });
        hdrEl.appendChild(sp(meshSsid, 'color:var(--wm-strong);font-weight:bold;font-size:13px'));
        hdrEl.appendChild(sp('Mesh Point', 'font-size:11px;padding:1px 6px;background:var(--wm-border);color:var(--wm-muted);border-radius:3px;flex-shrink:0'));
        rids.forEach(function(rid) { hdrEl.appendChild(bandPill(rid)); });
        var sig = mesh.signal != null ? mesh.signal : (peers.length ? peers[0].signal : null);
        if (sig != null) hdrEl.appendChild(signalBars(sig));
        if (mesh.ifname) hdrEl.appendChild(sp(mesh.ifname, 'color:var(--wm-faint);font-size:12px;font-family:monospace'));
        hdrEl.appendChild(muted(peers.length + ' ' + tr(peers.length === 1 ? 'peer' : 'peers')));
        if (mesh.disabled || mesh.status === 'DISABLED')
            hdrEl.appendChild(sp('Disabled', 'font-size:11px;color:var(--wm-faint)'));

        var bodyFn = function() {
            var b = node('div', { style: 'margin-top:8px' });
            b.appendChild(rowEl('Mesh ID', mesh.mesh_id || mesh.ssid || '—'));
            b.appendChild(rowEl('Interface', mesh.ifname || '—'));
            b.appendChild(rowEl('Network (L3)', mesh.network || '—'));
            b.appendChild(rowEl('Encryption', encLabel(mesh.encryption || 'none')));
            b.appendChild(rowEl('Mesh forwarding', mesh.mesh_fwding != null ? (mesh.mesh_fwding ? 'Yes' : 'No') : '—'));
            b.appendChild(rowEl('TTL', mesh.mesh_ttl != null ? String(mesh.mesh_ttl) : '—'));
            b.appendChild(rowEl('RSSI threshold', mesh.mesh_rssi_threshold != null ? String(mesh.mesh_rssi_threshold) + ' dBm' : '—'));
            b.appendChild(rowEl('Multicast rate', mesh.mcast_rate != null ? String(mesh.mcast_rate) + ' kbps' : '—'));
            b.appendChild(rowEl('Channel', mesh.channel != null ? String(mesh.channel) : '—'));
            b.appendChild(rowEl('Width', mesh.htmode || (mesh.width_mhz != null ? mesh.width_mhz + ' MHz' : '—')));
            b.appendChild(rowEl('TX power', mesh.txpower != null ? mesh.txpower + ' dBm' : '—'));
            b.appendChild(rowEl('Noise', mesh.noise != null ? mesh.noise + ' dBm' : '—'));

            if (!peers.length) {
                b.appendChild(sp('No mesh peers connected.', 'display:block;color:var(--wm-faint);font-size:12px;margin-top:8px'));
                return b;
            }

            b.appendChild(sp('Peers', 'display:block;color:var(--wm-faint);font-size:11px;font-weight:bold;letter-spacing:0.5px;margin:10px 0 5px'));
            var tbl = node('table', { style: 'width:100%;border-collapse:collapse;font-size:12px' });
            var trH = node('tr', { style: 'color:var(--wm-muted)' });
            ['Peer', 'Link', 'Signal', '↓ Download', '↑ Upload', 'Connected'].forEach(function(h) {
                trH.appendChild(node('th', { style: 'text-align:left;padding:2px 6px;font-weight:normal' }, h));
            });
            tbl.appendChild(trH);

            peers.forEach(function(p) {
                var row = node('tr', { style: 'color:var(--wm-text);vertical-align:top' });
                row.appendChild(node('td', { style: 'padding:4px 6px;font-family:monospace;font-size:11px' }, p.mac || '—'));
                row.appendChild(node('td', { style: 'padding:4px 6px' }, p.plink || '—'));

                var sigTd = node('td', { style: 'padding:4px 6px;white-space:nowrap' });
                if (p.signal != null) {
                    var sc = p.signal >= -65 ? 'var(--wm-ok)' : p.signal >= -75 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                    sigTd.appendChild(sp(p.signal + ' dBm', 'color:' + sc));
                } else {
                    sigTd.appendChild(sp('—', 'color:var(--wm-faint)'));
                }
                row.appendChild(sigTd);

                [p.rx_bitrate, p.tx_bitrate].forEach(function(bitrateStr) {
                    var td = node('td', { style: 'padding:4px 6px' });
                    var parsed = parseBitrate(bitrateStr);
                    if (parsed && parsed.speed) {
                        td.appendChild(node('div', {}, parsed.speed));
                        if (parsed.detail) td.appendChild(node('div', { style: 'color:var(--wm-muted);font-size:11px;margin-top:1px' }, parsed.detail));
                    } else {
                        td.appendChild(sp('—', 'color:var(--wm-faint)'));
                    }
                    row.appendChild(td);
                });
                row.appendChild(node('td', { style: 'padding:4px 6px;white-space:nowrap;color:var(--wm-muted)' },
                    p.connected_time != null ? formatDuration(p.connected_time) : '—'));
                tbl.appendChild(row);

                var meta = [];
                if (p.airtime_metric != null) meta.push(tr('Airtime metric') + ': ' + p.airtime_metric);
                if (p.connected_to_gate != null) meta.push(tr('Connected to gate') + ': ' + (p.connected_to_gate ? tr('Yes') : tr('No')));
                var authFlags = [];
                if (p.authorized) authFlags.push(tr('Authorized'));
                if (p.authenticated) authFlags.push(tr('Authenticated'));
                if (p.associated) authFlags.push(tr('Associated'));
                if (authFlags.length) meta.push(authFlags.join(' · '));
                if (meta.length) {
                    tbl.appendChild(node('tr', {},
                        node('td', { colspan: '6', style: 'padding:0 6px 6px;color:var(--wm-muted);font-size:11px' }, meta.join(' · '))));
                }
            });
            b.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
            return b;
        };

        list.appendChild(card(collapsible('mesh_' + (mesh.sid || mesh.ifname || idx), hdrEl, bodyFn, peers.length > 0)));
    });
    el.appendChild(list);
    return el;
}

// ── RADIOS TAB (Advanced only) ────────────────────────────────────────────────

function renderRadios(data) {
    var radios = data.radios || [];
    var sysinfo = data.sysinfo || {};
    var family  = String(sysinfo.family || '').toLowerCase();
    // Unknown family keeps the legacy mt76 controls; known non-mt76 drivers hide
    // mt76-only knobs and the mt76 SKU/TX-power-mode selector.
    var isMt7921 = family === 'mt7921';
    var isMt76  = !family || family === 'mt76' || family === 'mt7996' || family === 'mt7992' || family === 'mt7925' || isMt7921;
    // MT7921/MT7922 use standard mac80211 txpower (no mt76 SKU switch):
    // regulatory, eFuse max ceiling and manual are all supported.
    var showTxMode = !family || family === 'mt7996' || family === 'mt7992' || family === 'ath12k' || isMt7921;
    var isAth12k = family === 'ath12k';
    var el     = node('div', {});

    // Country + TX power mode card — both system-wide settings
    var countryCode = (radios.length ? radios[0].country : null) || '';
    var country = countryCode || '—';
    var curTxMode = ((radios.find(function(r) { return r.txpower_mode; }) || {}).txpower_mode) || 'regdb';
    var TX_MODES = [['regdb','Regulatory (country regdb)'],['efuse_max','eFuse max (hardware maximum)'],['manual','Manual (per-radio dBm)']];
    var txModeSel = selectEl(TX_MODES, _pendingTxMode || curTxMode);
    var radioTxSelects = []; // populated in radios.forEach below; used by system Apply button
    function txPowerOptions(cur) {
        var opts = [['', '—']];
        for (var dbm = 1; dbm <= 30; dbm++) opts.push([String(dbm), dbm + ' dBm']);
        var curNum = cur != null && String(cur).trim() !== '' ? parseInt(cur, 10) : NaN;
        if (!isNaN(curNum) && (curNum < 1 || curNum > 30)) opts.push([String(curNum), curNum + ' dBm']);
        return opts;
    }
    var sysApplyDiv = node('div', {});
    var modeHints = (isAth12k || isMt7921) ? {
        regdb:     'Regulatory: automatic TX power — driver and firmware enforce country regdb limits.',
        efuse_max: 'eFuse max: fixed at the maximum supported 30 dBm; actual output still respects regulatory and hardware limits.',
        manual:    'Manual: enter dBm limits in the radio cards below, then click Apply here — mode and limits are saved in one step.'
    } : {
        regdb:     'Regulatory: country SKU table enforced — stays within legal limits.',
        efuse_max: 'eFuse max: hardware maximum, ignores country limits. Use only if you know what you\'re doing.',
        manual:    'Manual: enter dBm limits in the radio cards below, then click Apply here — mode and limits are saved in one step.'
    };
    var modeHintEl = sp(tr(modeHints[txModeSel.value] || ''), 'color:var(--wm-muted);font-size:11px;margin-bottom:8px;display:block');
    function collectTxChanges() {
        return radioTxSelects.filter(function(item) {
            var cur = item.txSel.value.trim();
            var init = item.initial != null ? String(item.initial) : '';
            return cur !== init;
        }).map(function(item) {
            return { rid: item.rid, value: item.txSel.value.trim(), old: item.initial != null ? String(item.initial) : '' };
        });
    }
    var countrySel = selectEl(COUNTRY_OPTIONS, _pendingCountry || countryCode || '00');
    countrySel.onchange = function() {
        _pendingCountry = countrySel.value !== (countryCode || '00') ? countrySel.value : null;
        _lastFormTouch = Date.now();
    };
    var globalSaveBtn = btn('Save & Apply', null, function() {
        if (_globalApplying) return;
        _globalApplying = true;
        _lastFormTouch = Date.now();
        countrySel.disabled = true;
        if (showTxMode) txModeSel.disabled = true;
        globalSaveBtn.disabled = true;
        globalCancelBtn.disabled = true;
        applyFlow(sysApplyDiv, function() {
            var countryVal = countrySel.value;
            var mode = showTxMode ? txModeSel.value : null;
            var changes = (showTxMode && mode === 'manual') ? collectTxChanges() : [];
            return wireless.system_apply_global_settings({
                country: countryVal,
                countryChanged: countryVal !== (countryCode || '00'),
                mode: mode,
                modeChanged: showTxMode && mode !== curTxMode,
                txpowerChanges: changes
            });
        }, function() {
            _pendingCountry = null;
            _pendingTxMode = null;
            _globalApplying = false;
            if (_onApplied) _onApplied();
        }, function(unlocked) {
            if (!unlocked) return; // applyFlow locked the controls at start
            // Errors are appended immediately after unlock; keep controls busy
            // on success until onDone refreshes the card.
            setTimeout(function() {
                if (sysApplyDiv.querySelector('.wm-error-text')) {
                    _globalApplying = false;
                    countrySel.disabled = false;
                    if (showTxMode) txModeSel.disabled = false;
                    globalSaveBtn.disabled = false;
                    globalCancelBtn.disabled = false;
                }
            }, 0);
        });
    });
    var globalCancelBtn = btnSecondary('Cancel', function() {
        if (_globalApplying) return;
        while (sysApplyDiv.firstChild) sysApplyDiv.removeChild(sysApplyDiv.firstChild);
        _pendingCountry = null;
        _pendingTxMode = null;
        countrySel.value = countryCode || '00';
        if (showTxMode) {
            txModeSel.value = curTxMode;
            txModeSel.onchange();
        }
        radioTxSelects.forEach(function(item) {
            item.txSel.value = item.initial != null ? String(item.initial) : '';
        });
        _lastFormTouch = Date.now();
    });
    txModeSel.onchange = function() {
        var sel = txModeSel.value;
        _pendingTxMode = sel !== curTxMode ? sel : null;
        var isManual = sel === 'manual';
        el.querySelectorAll('.txpower-manual-row').forEach(function(row) { row.style.display = isManual ? '' : 'none'; });
        modeHintEl.textContent = tr(modeHints[sel] || '');
        _lastFormTouch = Date.now();
    };
    var topCard = node('div', { 'class': 'wm-radio-top' },
        formRow('Country code', countrySel),
        node('div', { 'class': 'wm-warn-note wm-radio-warn' },
            'Changing the country reloads WiFi; connected clients may briefly disconnect.')
    );
    if (showTxMode) {
        topCard.appendChild(formRow('TX power mode', txModeSel));
        topCard.appendChild(modeHintEl);
    }
    topCard.appendChild(node('div', { 'class': 'wm-actions' }, globalSaveBtn, globalCancelBtn));
    topCard.appendChild(sysApplyDiv);
    el.appendChild(card(spClass('GLOBAL SETTINGS', 'wm-card-title'), topCard));

    radios.forEach(function(r) {
        var applyDiv = node('div', {});
        var rb = radioBandKey(r.id);
        var modeCtl = createFixedRadioModeControls(r.id, r.htmode);
        var modeSel = modeCtl.modeSel;
        var htSel   = modeCtl.widthSel;
        var htRow   = modeCtl.widthRow;

        var chCur = r.channel === 'auto' || r.channel == null ? 'auto' : String(r.channel);
        var chInitial = [['auto', 'auto']];
        if (chCur !== 'auto') chInitial.push([chCur, chCur]);
        var chSel  = selectEl(chInitial, chCur);
        chSel.classList.add('wm-radio-select');
        var chChannels = [];
        var chCountry  = r.country || countryCode || '';
        var chCacheKey = channelCacheKey(r.id, chCountry);
        var chCached   = _channelListCache[chCacheKey];
        var chLoaded   = function(list) {
            if (list && list.length) {
                chChannels = list;
                var val = chSel.value || chCur;
                applySelectOptions(chSel, channelOptsFromList(r.id, list, val), val);
            } else {
                var fval = chSel.value || chCur;
                applySelectOptions(chSel, fallbackChannelOptions(r.id, fval), fval);
            }
        };
        if (Array.isArray(chCached) && chCached.length) chLoaded(chCached);
        else loadChannelsForRadio(r.id, chCountry, chLoaded);
        var txSel  = selectEl(txPowerOptions(r.txpower_uci), r.txpower_uci != null ? String(r.txpower_uci) : '');
        txSel.classList.add('wm-radio-select');
        radioTxSelects.push({ rid: r.id, txSel: txSel, initial: r.txpower_uci != null ? String(r.txpower_uci) : '' });
        var bgIn   = checkbox(r.background_radar);
        var nsIn   = checkbox(r.noscan);
        var disIn  = checkbox(r.disabled);
        // LPI — 6 GHz only
        var lpiPsdIn  = rb === '6g' ? checkbox(r.lpi_psd)         : null;
        var lpiEnhIn  = rb === '6g' ? checkbox(r.lpi_bcn_enhance) : null;
        var lpiSkuIn  = (rb === '6g' && isMt76) ? inputField(r.lpi_sku_idx != null ? String(r.lpi_sku_idx) : '', '0–255') : null;
        if (lpiSkuIn) lpiSkuIn.classList.add('wm-radio-select');
        // Advanced radio params
        var twtIn     = checkbox(r.he_twt_responder);
        var legIn     = rb === '2g' ? checkbox(r.legacy_rates) : null;
        var srIn      = isMt76 ? checkbox(r.sr_enable) : null;
        var txbfIn    = isMt76 ? checkbox(r.etxbfen) : null;
        // Advanced radio timing / threshold params
        var beaconIn  = inputField(r.beacon_int != null ? String(r.beacon_int) : '', '100');
        beaconIn.classList.add('wm-radio-select');
        var rtsIn     = inputField(r.rts != null ? String(r.rts) : '', 'off');
        rtsIn.classList.add('wm-radio-select');
        var fragIn    = inputField(r.frag != null ? String(r.frag) : '', 'off');
        fragIn.classList.add('wm-radio-select');
        var cellDensitySel = selectEl([
            ['', 'Default'], ['0', 'Disabled'], ['1', 'Normal'], ['2', 'High'], ['3', 'Very High']
        ], r.cell_density != null ? String(r.cell_density) : '');
        cellDensitySel.classList.add('wm-radio-select');
        // Preamble Puncturing — 5G/6G only (mt76)
        var ppModeIn = null, ppBitmapWrap = null, ppBitButtons = null, ppBitCount = 0;
        if (rb !== '2g' && isMt76) {
            ppModeIn = selectEl([['0','Disabled'],['1','Auto'],['2','Manual']], String(r.pp_mode || 0));
            ppBitCount = rb === '6g' ? 16 : 8;
            ppBitButtons = [];
            ppBitmapWrap = node('div', { style: 'display:none' });
            var ppGrid = node('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-top:4px' });
            for (var _bi = 0; _bi < ppBitCount; _bi++) {
                (function(bi) {
                    var active = !((r.pp_bitmap || 0) & (1 << bi));
                    var btn = node('button', {
                        'class': 'wm-pp-bit' + (active ? ' wm-pp-active' : '')
                    }, String(bi));
                    btn.title = active ? 'Active (click to puncture)' : 'Punctured (click to restore)';
                    btn._ppActive = active;
                    btn.onclick = function() {
                        btn._ppActive = !btn._ppActive;
                        btn.classList.toggle('wm-pp-active', btn._ppActive);
                        btn.title = btn._ppActive ? 'Active (click to puncture)' : 'Punctured (click to restore)';
                    };
                    ppBitButtons.push(btn);
                    ppGrid.appendChild(btn);
                })(_bi);
            }
            ppBitmapWrap.appendChild(ppGrid);
            ppBitmapWrap.appendChild(sp('Each box = one 20 MHz subchannel. Green = active, red = punctured.', 'display:block;color:var(--wm-muted);font-size:10px;margin-top:3px'));
            ppModeIn.onchange = function() {
                ppBitmapWrap.style.display = ppModeIn.value === '2' ? '' : 'none';
            };
            if (r.pp_mode === 2) ppBitmapWrap.style.display = '';
        }

        // ── Live throughput ───────────────────────────────────────────────
        var tpIfname = null;
        (data.ifaces || []).forEach(function(iface) {
            if (!tpIfname && iface.device === r.id && iface.mode === 'ap' && iface.ifname)
                tpIfname = iface.ifname;
        });
        if (!tpIfname) {
            (data.mlds || []).forEach(function(mld) {
                if (!tpIfname && mld.ifname && mld.mode === 'ap' &&
                    Array.isArray(mld.radios) && mld.radios.indexOf(r.id) >= 0)
                    tpIfname = mld.ifname;
            });
        }
        if (!_tpBufs[r.id]) _tpBufs[r.id] = { rx: [], tx: [], prev: null };
        var tpState = _tpBufs[r.id];
        tpState.canvas = null;
        var TP_MAX = 30;
        var tpEl = sp('', 'color:var(--wm-muted);font-size:11px;font-family:monospace;margin-left:4px');
        if (tpIfname) {
            var _lt = tpState.tx.length ? tpState.tx[tpState.tx.length - 1] : null;
            var _lr = tpState.rx.length ? tpState.rx[tpState.rx.length - 1] : null;
            if (_lt !== null) tpEl.textContent = '↓ ' + fmtMbps(_lt) + '  ↑ ' + fmtMbps(_lr) + ' Mbit/s';
            if (!tpState.prev) wireless.iface_stats(tpIfname).then(function(res) { if (res.ok) tpState.prev = res.data; }).catch(function() {});
            var tpTimer = setInterval(function() {
                if (!tpEl.isConnected) { clearInterval(tpTimer); return; }
                wireless.iface_stats(tpIfname).then(function(res) {
                    if (!res.ok || !tpState.prev) { if (res.ok) tpState.prev = res.data; return; }
                    var cur = res.data, prev = tpState.prev;
                    var dt = (cur.ts - prev.ts) / 1000;
                    if (dt < 0.5) return;
                    var txM = Math.max(0, (cur.tx - prev.tx) * 8 / dt / 1e6);
                    var rxM = Math.max(0, (cur.rx - prev.rx) * 8 / dt / 1e6);
                    tpState.tx.push(txM); if (tpState.tx.length > TP_MAX) tpState.tx.shift();
                    tpState.rx.push(rxM); if (tpState.rx.length > TP_MAX) tpState.rx.shift();
                    tpEl.textContent = '↓ ' + fmtMbps(txM) + '  ↑ ' + fmtMbps(rxM) + ' Mbit/s';
                    if (tpState.canvas) drawSparkline(tpState.canvas, tpState.rx, tpState.tx);
                    tpState.prev = cur;
                }).catch(function() {});
            }, 5000);
        }

        function resetRadioForm() {
            while (applyDiv.firstChild) applyDiv.removeChild(applyDiv.firstChild);
            if (!Array.from(chSel.options).some(function(o) { return o.value === chCur; }))
                chSel.appendChild(node('option', { value: chCur }, chCur));
            chSel.value = chCur;
            modeSel.value = wifiModeFromHtmode(r.htmode);
            applyWidthOptionsForMode(htSel, htRow, r.id, modeSel.value);
            var curWidth = wifiWidthFromHtmode(r.htmode);
            htSel.value = Array.from(htSel.options).some(function(o) { return o.value === curWidth; }) ? curWidth : 'auto';
            txSel.value = r.txpower_uci != null ? String(r.txpower_uci) : '';
            bgIn.checked = !!r.background_radar;
            nsIn.checked = !!r.noscan;
            disIn.checked = !!r.disabled;
            if (lpiPsdIn) lpiPsdIn.checked = !!r.lpi_psd;
            if (lpiEnhIn) lpiEnhIn.checked = !!r.lpi_bcn_enhance;
            if (lpiSkuIn) lpiSkuIn.value = r.lpi_sku_idx != null ? String(r.lpi_sku_idx) : '';
            twtIn.checked = !!r.he_twt_responder;
            if (legIn) legIn.checked = !!r.legacy_rates;
            if (srIn) srIn.checked = !!r.sr_enable;
            if (txbfIn) txbfIn.checked = !!r.etxbfen;
            beaconIn.value = r.beacon_int != null ? String(r.beacon_int) : '';
            rtsIn.value = r.rts != null ? String(r.rts) : '';
            fragIn.value = r.frag != null ? String(r.frag) : '';
            cellDensitySel.value = r.cell_density != null ? String(r.cell_density) : '';
            if (ppModeIn) {
                ppModeIn.value = String(r.pp_mode || 0);
                ppBitmapWrap.style.display = ppModeIn.value === '2' ? '' : 'none';
                if (ppBitButtons) ppBitButtons.forEach(function(pb, i) {
                    pb._ppActive = !((Number(r.pp_bitmap) || 0) & (1 << i));
                    pb.classList.toggle('wm-pp-active', pb._ppActive);
                    pb.title = tr(pb._ppActive ? 'Active (click to puncture)' : 'Punctured (click to restore)');
                });
            }
        }

        var bodyFn = function() {
            var b = node('div', { style: 'margin-top:10px' });
            if (tpIfname) {
                var cvs = document.createElement('canvas');
                cvs.width = 240; cvs.height = 28;
                cvs.style.cssText = 'display:block;margin-bottom:6px;border-radius:3px;background:var(--wm-surface-2)';
                tpState.canvas = cvs;
                if (tpState.rx.length >= 2) drawSparkline(cvs, tpState.rx, tpState.tx);
                b.appendChild(node('div', { style: 'display:flex;align-items:center;gap:8px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--wm-border)' },
                    cvs,
                    node('div', {},
                        sp('↓ to clients', 'display:block;color:var(--wm-accent);font-size:10px'),
                        sp('↑ from clients', 'display:block;color:var(--wm-ok);font-size:10px')
                    )
                ));
            }

            // ── Channel Advisor ────────────────────────────────────────────
            var advResult = node('div', { style: 'margin-top:4px;min-height:18px' });
            var advBtn = btn('Scan channels', null, function() {
                advBtn.disabled = true;
                advBtn.textContent = tr('Scanning…');
                wireless.uplink_scan(r.id).then(function(res) {
                    advBtn.disabled = false;
                    advBtn.textContent = tr('Scan channels');
                    while (advResult.firstChild) advResult.removeChild(advResult.firstChild);
                    if (!res || !res.ok) {
                        advResult.appendChild(sp('Scan failed.', 'color:var(--wm-danger);font-size:11px'));
                        return;
                    }
                    var aps = (res && res.data) || [];
                    if (!aps.length) {
                        advResult.appendChild(sp('No networks found.', 'color:var(--wm-faint);font-size:11px'));
                        return;
                    }
                    // Candidate channels per band — prefer the channels matched to
                    // the current country regulatory domain, fall back to defaults.
                    var matched = channelsForBand(r.id, chChannels).map(function(c) { return c.channel; });
                    var cands = matched.length
                        ? matched
                        : (rb === '2g'
                            ? [1,2,3,4,5,6,7,8,9,10,11,12,13]
                            : rb === '6g'
                                ? [1,5,9,13,17,21,25,29,33,37,41,45,49,53,57,61,65,69,73,77,81,85,89,93]
                                : [36,40,44,48,52,56,60,64,100,104,108,112,116,120,124,128,132,136,140,144,149,153,157,161,165]);
                    var is2g = rb === '2g';
                    // Score: lower = less interference
                    var scores = {};
                    cands.forEach(function(ch) { scores[ch] = 0; });
                    aps.forEach(function(ap) {
                        var apCh = ap.channel;
                        if (!apCh) return;
                        // linear weight from signal dBm (stronger AP = more interference)
                        var w = Math.pow(10, ((ap.signal || -90) + 100) / 20);
                        cands.forEach(function(ch) {
                            var dist = Math.abs(ch - apCh);
                            var overlap = is2g
                                ? (dist === 0 ? 1 : dist <= 2 ? 0.5 : dist <= 4 ? 0.25 : 0)
                                : (dist === 0 ? 1 : 0);
                            scores[ch] += w * overlap;
                        });
                    });
                    var sorted = cands.slice().sort(function(a, b) { return scores[a] - scores[b]; });
                    var top3 = sorted.slice(0, 3);
                    var worst = scores[sorted[sorted.length - 1]] || 1;
                    var wrap = node('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px' });
                    wrap.appendChild(sp('Best:', 'color:var(--wm-muted);font-size:11px'));
                    top3.forEach(function(ch, i) {
                        var apCount = aps.filter(function(ap) {
                            return is2g ? Math.abs((ap.channel||0) - ch) <= 2 : ap.channel === ch;
                        }).length;
                        var load = worst > 0 ? scores[ch] / worst : 0;
                        var color = load < 0.15 ? 'var(--wm-ok)' : load < 0.45 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                        var chBtn = node('button', {
                            title: apCount + ' AP' + (apCount !== 1 ? 's' : '') + ' nearby',
                            style: 'background:var(--wm-surface-2);border:1px solid ' + color + ';color:' + color +
                                   ';font-size:11px;padding:1px 8px;border-radius:3px;cursor:pointer'
                        }, 'CH ' + ch);
                        chBtn.onclick = function() {
                            var cv = String(ch);
                            if (!Array.from(chSel.options).some(function(o) { return o.value === cv; }))
                                chSel.appendChild(node('option', { value: cv }, cv));
                            chSel.value = cv;
                        };
                        wrap.appendChild(chBtn);
                        if (i < 2) wrap.appendChild(sp('·', 'color:var(--wm-border-strong);font-size:11px'));
                    });
                    wrap.appendChild(sp('(' + aps.length + ' networks)', 'color:var(--wm-faint);font-size:10px;margin-left:2px'));
                    advResult.appendChild(wrap);
                }).catch(function() {
                    advBtn.disabled = false;
                    advBtn.textContent = tr('Scan channels');
                    advResult.appendChild(sp('Scan failed.', 'color:var(--wm-danger);font-size:11px'));
                });
            });
            advBtn.style.cssText += ';padding:2px 10px;font-size:11px';

            var chWrap = node('div', {});
            chWrap.appendChild(node('div', { 'class': 'wm-channel-row' }, chSel, advBtn));
            chWrap.appendChild(advResult);
            if (rb === '5g') chWrap.appendChild(sp('DFS channels (CAC ~60s): 52–144', 'display:block;color:var(--wm-muted);font-size:11px;margin-top:3px'));
            var chRow = formRow('Channel', chWrap);
            chRow.classList.add('wm-channel-form-row');
            b.appendChild(formRow('Mode', modeSel));
            b.appendChild(chRow);
            b.appendChild(htRow);
            var txRow = formRow('TX power (dBm)', txSel);
            txRow.classList.add('txpower-manual-row');
            txRow.style.display = (!showTxMode || r.txpower_mode === 'manual' || txModeSel.value === 'manual') ? '' : 'none';
            b.appendChild(txRow);
            b.appendChild(formRowWithHint('Background radar', bgIn,
                'Enable background radar detection: hardware monitors DFS radar signals in the background; requires hardware support.'));
            b.appendChild(formRowWithHint('No scan', nsIn,
                'Skip scanning for nearby wireless networks at startup; speeds up startup but is best used with a fixed channel.'));
            if (lpiPsdIn)  b.appendChild(formRowWithHint('LPI PSD', lpiPsdIn,
                '6 GHz LPI (Low Power Indoor) mode: apply transmit power limits based on power spectral density (PSD).'));
            if (lpiEnhIn)  b.appendChild(formRowWithHint('LPI beacon enhance', lpiEnhIn,
                '6 GHz LPI mode: enhance beacon frame transmit power or coverage where supported by the hardware.'));
            if (lpiSkuIn)  b.appendChild(formRowWithHint('LPI SKU index', lpiSkuIn,
                'Hardware regulatory SKU / power table index used in 6 GHz LPI mode (0–255).'));
            b.appendChild(formRowWithHint('TWT responder', twtIn,
                'Enable HE Target Wake Time responder so the AP can schedule client wake times and reduce power consumption.'));
            if (legIn) {
                b.appendChild(formRow('Legacy rates (b/g)', legIn));
                b.appendChild(sp('Enable only if you have 802.11b/g devices — reduces 2.4GHz performance for all clients.', 'color:var(--wm-muted);font-size:11px;display:block;margin:-4px 0 4px'));
            }
            if (srIn) b.appendChild(formRowWithHint('Spatial reuse', srIn,
                'Enable 802.11ax Spatial Reuse (BSS coloring) to improve channel efficiency in dense wireless environments.'));
            if (txbfIn) b.appendChild(formRowWithHint('Explicit TxBF', txbfIn,
                'Enable explicit transmit beamforming to improve signal strength and throughput for compatible clients.'));
            if (ppModeIn) {
                b.appendChild(formRow('Preamble Puncturing', ppModeIn));
                b.appendChild(ppBitmapWrap);
            }
            var rTimingBody = node('div', {});
            rTimingBody.appendChild(formRow('Beacon interval', beaconIn));
            rTimingBody.appendChild(formRow('RTS/CTS threshold', rtsIn));
            rTimingBody.appendChild(formRow('Fragmentation threshold', fragIn));
            rTimingBody.appendChild(formRow('Cell density', cellDensitySel));
            rTimingBody.appendChild(sp('Leave blank to use defaults (Beacon 100 ms; RTS and fragmentation off).',
                'display:block;color:var(--wm-muted);font-size:11px;margin:-4px 0 4px'));
            b.appendChild(collapsible('radio_timing_' + r.id, 'Advanced parameters', function() { return rTimingBody; }, false));
            var disRow = formRow('Disable radio', disIn);
            disRow.classList.add('wm-radio-disabled-row');
            b.appendChild(disRow);
            b.appendChild(spClass('Disabling this radio stops all networks on this band; re-enabling requires a reboot.', 'wm-radio-disabled-hint'));
            b.appendChild(node('div', { 'class': 'wm-actions' },
                btn('Save & Apply', null, function() {
                    if (disIn.checked && !r.disabled) {
                        if (!confirm(tr('WARNING: Disabling this radio changes the WiFi 7 topology. Re-enabling requires a power cycle. Continue?'))) return;
                    }
                    var rErrs = [];
                    function _chkR(val, min, max, msg) {
                        var s = String(val || '').trim();
                        if (s && (!/^[0-9]+$/.test(s) || parseInt(s, 10) < min || parseInt(s, 10) > max)) rErrs.push(msg);
                    }
                    _chkR(beaconIn.value, 15, 65535, 'Beacon interval must be between 15 and 65535');
                    _chkR(rtsIn.value, 0, 2347, 'RTS threshold must be between 0 and 2347');
                    _chkR(fragIn.value, 256, 2346, 'Fragmentation threshold must be between 256 and 2346');
                    if (rErrs.length) {
                        while (applyDiv.firstChild) applyDiv.removeChild(applyDiv.firstChild);
                        applyDiv.appendChild(inlineErr(rErrs.join('; ')));
                        return;
                    }
                    var p = { channel: chSel.value || 'auto',
                              htmode: wifiHtmodeFromSelection(modeSel.value, htSel.value, r.htmode),
                              background_radar: bgIn.checked ? '1' : '0',
                              noscan: nsIn.checked ? '1' : '0',
                              disabled: disIn.checked ? '1' : '0',
                              beacon_int: beaconIn.value.trim(),
                              rts: rtsIn.value.trim(),
                              frag: fragIn.value.trim(),
                              cell_density: cellDensitySel.value };
                    p.txpower = txSel.value.trim();
                    if (lpiPsdIn  !== null) p.lpi_psd         = lpiPsdIn.checked  ? '1' : '0';
                    if (lpiEnhIn  !== null) p.lpi_bcn_enhance  = lpiEnhIn.checked  ? '1' : '0';
                    if (lpiSkuIn  !== null) p.lpi_sku_idx = lpiSkuIn.value.trim();
                    p.he_twt_responder = twtIn.checked  ? '1' : '0';
                    if (srIn !== null)   p.sr_enable = srIn.checked   ? '1' : '0';
                    if (txbfIn !== null) p.etxbfen   = txbfIn.checked ? '1' : '0';
                    if (legIn !== null) p.legacy_rates  = legIn.checked  ? '1' : '0';
                    if (ppModeIn !== null) {
                        p.pp_mode = ppModeIn.value;
                        if (ppModeIn.value === '2' && ppBitButtons) {
                            var bmap = 0;
                            ppBitButtons.forEach(function(b, i) {
                                if (!b._ppActive) bmap |= (1 << i);
                            });
                            p.pp_bitmap = String(bmap);
                        }
                    }
                    applyFlow(applyDiv, function() { return wireless.radio_set(r.id, p); }, _onApplied);
                }),
                btnSecondary('Cancel', resetRadioForm)
            ));
            b.appendChild(applyDiv);
            return b;
        };

        var hdrEl = node('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
            bandPill(r.id, 'wm-radio-title'),
            sp('CH ' + (r.channel || '?') + ' · ' + (r.htmode || '?') + ' · TX ' + (r.txpower_actual != null ? r.txpower_actual + ' dBm' : '?'), 'color:var(--wm-muted);font-size:12px'),
            statusBadge(r.disabled ? 'DOWN' : (r.up ? 'UP' : 'DOWN')),
            tpEl
        );

        el.appendChild(card(collapsible('radio_' + r.id, hdrEl, bodyFn, true)));
    });

    return el;
}

// ── DIAGNOSTICS TAB ───────────────────────────────────────────────────────────

function parseUpdateVersion(v) {
    var s = String(v || '').trim().replace(/^v/i, '');
    var m = s.match(/^(\d+)\.(\d+)\.(\d+)(?:-r(\d+))?$/);
    if (!m) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), m[4] ? parseInt(m[4], 10) : 0];
}

function compareUpdateVersion(a, b) {
    var pa = parseUpdateVersion(a);
    var pb = parseUpdateVersion(b);
    if (!pa || !pb) return 0;
    for (var i = 0; i < 4; i++) {
        if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    }
    return 0;
}

function currentWifimgrVersion() {
    return (_luciUpdate && parseUpdateVersion(_luciUpdate.installed))
        ? _luciUpdate.installed
        : WIFIMGR_VERSION;
}

function refreshInstalledVersionUI() {
    var v = currentWifimgrVersion();
    var cards = document.querySelectorAll('.wm-update-installed');
    for (var i = 0; i < cards.length; i++) cards[i].textContent = v;
    var labels = document.querySelectorAll('.wm-version-label');
    for (var j = 0; j < labels.length; j++) labels[j].textContent = 'v' + v;
}

function applyBackendInstalledVersion(v) {
    var nv = String(v || '').trim();
    if (!parseUpdateVersion(nv)) return false;
    _luciUpdate.installed = nv;
    refreshInstalledVersionUI();
    return true;
}

// Ask the backend for the actual installed WebUI version. Once per page load,
// falling back to the compile-time constant when the backend call fails.
function loadInstalledVersion(force) {
    if (_luciUpdate.versionLoading) return;
    if (!force && _luciUpdate.versionLoaded) return;
    _luciUpdate.versionLoaded = true;
    _luciUpdate.versionLoading = true;
    wireless.update_version().then(function(res) {
        _luciUpdate.versionLoading = false;
        if (res && res.ok && res.data && res.data.version)
            applyBackendInstalledVersion(res.data.version);
    }).catch(function() {
        _luciUpdate.versionLoading = false;
    });
}

function luciUpdateErrorText(err, detail) {
    var map = {
        network: 'Unable to reach GitHub',
        invalid_release: 'Invalid release information',
        asset_missing: 'No matching package found in latest release',
        unsupported_pm: 'Unsupported package manager',
        busy: 'Update already in progress',
        no_update: 'Already up to date',
        invalid_version: 'Invalid version',
        invalid_action: 'Invalid update action',
        tmp_failed: 'Unable to create temporary directory',
        download_failed: 'Download failed',
        checksum_failed: 'Checksum verification failed',
        install_failed: 'Package installation failed',
        worker_lost: 'Update process ended unexpectedly',
        timeout: 'Update timed out',
        exec_failed: 'Update command failed'
    };
    var msg = tr(map[err] || err || 'failed');
    return detail ? msg + ' — ' + detail : msg;
}

function renderLuciUpdateCard() {
    var st = _luciUpdate;
    var installedEl = spClass(currentWifimgrVersion(), 'wm-diag-meta-value wm-update-installed');
    var latestEl = spClass(st.latest || '', 'wm-diag-meta-value wm-update-latest');
    var statusEl = spClass(st.status || '', 'wm-update-status');
    var linkEl = node('a', {
        'class': 'wm-update-link',
        href: LUCI_UPDATE_URL,
        target: '_blank',
        rel: 'noopener noreferrer'
    }, LUCI_UPDATE_URL);

    var checkBtn = btn('Check update', null, null);
    var installBtn = btn('Install update', null, null);
    checkBtn.classList.add('wm-update-btn-check');
    installBtn.classList.add('wm-update-btn-install');

    function syncButtons() {
        var busy = !!st.busy;
        checkBtn.disabled = busy;
        installBtn.disabled = busy || !st.checked || !st.latest;
    }
    function setStatus(text) {
        st.status = text ? tr(text) : '';
        statusEl.textContent = st.status;
    }

    checkBtn.onclick = function() {
        if (st.busy) return;
        st.checked = false;
        st.latest = null;
        st.busy = true;
        latestEl.textContent = '';
        setStatus('Checking for update…');
        syncButtons();
        wireless.update_check().then(function(res) {
            st.busy = false;
            if (!res || !res.ok) {
                st.checked = false;
                st.latest = null;
                latestEl.textContent = '';
                setStatus(tfmt('Error: %s', luciUpdateErrorText(res && res.error, res && res.detail)));
                syncButtons();
                return;
            }
            st.checked = true;
            st.latest = (res.data && res.data.latest) || null;
            latestEl.textContent = st.latest || '';
            if (res.data && res.data.version)
                applyBackendInstalledVersion(res.data.version);
            if (st.latest && compareUpdateVersion(st.latest, currentWifimgrVersion()) > 0)
                setStatus('Update available');
            else
                setStatus('Already up to date');
            syncButtons();
        }).catch(function() {
            st.busy = false;
            st.checked = false;
            st.latest = null;
            latestEl.textContent = '';
            setStatus(tfmt('Error: %s', luciUpdateErrorText('exec_failed')));
            syncButtons();
        });
    };

    function startInstall(allowDowngrade) {
        if (st.busy) return;
        var installedVersion = currentWifimgrVersion();
        var hasNewer = st.checked && st.latest &&
            (compareUpdateVersion(st.latest, installedVersion) > 0);
        st.busy = true;
        setStatus('Updating…');
        syncButtons();
        var task = hasNewer
            ? wireless.update_install(installedVersion)
            : wireless.update_reinstall(installedVersion, !!allowDowngrade);
        task.then(function(res) {
            if (!hasNewer && res && !res.ok && res.error === 'downgrade_required') {
                st.busy = false;
                if (res.latest) {
                    st.checked = true;
                    st.latest = res.latest;
                    latestEl.textContent = res.latest;
                }
                syncButtons();
                if (confirm(tr('Current version is newer than latest release. Downgrade and reinstall?'))) {
                    startInstall(true);
                } else {
                    setStatus('');
                }
                return;
            }
            if (!res || !res.ok) {
                st.busy = false;
                setStatus(tfmt('Error: %s', luciUpdateErrorText(res && res.error, res && res.detail)));
                syncButtons();
                return;
            }
            if (!(res.data && applyBackendInstalledVersion(res.data.version)))
                loadInstalledVersion(true);
            setStatus('Update installed — reloading…');
            setTimeout(function() {
                try { window.location.reload(); } catch (e) {}
            }, 1200);
        }).catch(function() {
            st.busy = false;
            setStatus(tfmt('Error: %s', luciUpdateErrorText('exec_failed')));
            syncButtons();
        });
    }
    installBtn.onclick = function() {
        if (st.busy || installBtn.disabled) return;
        startInstall(false);
    };

    syncButtons();
    loadInstalledVersion();

    var meta = node('div', { 'class': 'wm-diag-meta wm-update-meta' },
        node('div', { 'class': 'wm-diag-meta-row' },
            spClass(tr('Installed version'), 'wm-diag-meta-label'), installedEl),
        node('div', { 'class': 'wm-diag-meta-row' },
            spClass(tr('Latest version'), 'wm-diag-meta-label'), latestEl),
        node('div', { 'class': 'wm-diag-meta-row' },
            spClass(tr('Project URL'), 'wm-diag-meta-label'), linkEl)
    );

    return card(
        spClass('LUCI UPDATE', 'wm-card-title'),
        meta,
        node('div', { 'class': 'wm-update-actions' },
            checkBtn, installBtn),
        statusEl
    );
}

// ── CONFIG BACKUP, SNAPSHOTS & MENU VISIBILITY ───────────────────────────────

var CONFIG_BACKUP_NAMES_UI = ['wireless', 'network', 'dhcp', 'firewall'];
var CONFIG_BACKUP_MAX_CHARS = 524288;
var CONFIG_BACKUP_MAX_FILE = 2621440;

function backupPad2(n) { return String(n).padStart(2, '0'); }

function backupDateText(v) {
    if (!v) return '—';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return d.getFullYear() + '-' + backupPad2(d.getMonth() + 1) + '-' + backupPad2(d.getDate()) +
        ' ' + backupPad2(d.getHours()) + ':' + backupPad2(d.getMinutes()) + ':' + backupPad2(d.getSeconds());
}

function backupReasonLabel(reason) {
    if (reason === 'manual') return tr('Manual snapshot');
    if (reason === 'pre-restore') return tr('Before restore');
    if (reason === 'pre-rollback') return tr('Before rollback');
    return reason ? String(reason) : '—';
}

function backupErrorText(err) {
    var code = err && typeof err === 'object'
        ? String(err.error || err.code || '')
        : String(err || '');
    var map = {
        invalid_config: 'Invalid or unsupported configuration',
        snapshot_failed: 'Could not create a safety snapshot; nothing was changed',
        write_failed: 'Could not write configuration; changes were rolled back',
        hw_mismatch: 'Configuration verification failed; changes were rolled back',
        read_failed: 'Could not read configuration',
        exec_failed: 'System command failed',
        invalid_args: 'Invalid request',
        not_found: 'Snapshot not found',
        delete_failed: 'Could not delete snapshot',
        busy: 'Another operation is in progress',
        hardware_busy: 'Another operation is in progress'
    };
    return tr(map[code] || code || 'unknown error');
}

function configSummaryInfo(content) {
    var lines = String(content || '').split('\n');
    var list = [];
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (!line || /^\s*(#|$)/.test(line)) continue;
        var m = line.match(/^\s*config\s+([A-Za-z0-9_-]+)(?:\s+(?:'([^']*)'|"([^"]*)"|([^\s#]+)))?/);
        if (m) list.push(m[1]);
    }
    var types = {};
    list.forEach(function(t) { types[t] = (types[t] || 0) + 1; });
    var typeStr = Object.keys(types).map(function(t) { return t + ' ×' + types[t]; }).join(', ');
    return { count: list.length, types: typeStr };
}

function configSummaryText(content) {
    var info = configSummaryInfo(content);
    return info.types
        ? tfmt('%s sections · %s', info.count, info.types)
        : tfmt('%s sections', info.count);
}

function configPreviewRows(configs, selectable) {
    var selected = {};
    var wrap = node('div', { 'class': 'wm-backup-config-list' });
    Object.keys(configs).forEach(function(name) {
        var content = configs[name];
        selected[name] = true;
        var det = node('details', { 'class': 'wm-backup-config' });
        var sum = node('summary', { 'class': 'wm-backup-config-summary' });
        if (selectable) {
            var cb = checkbox(true);
            cb.addEventListener('click', function(e) { e.stopPropagation(); });
            cb.addEventListener('change', function() { selected[name] = cb.checked; });
            sum.appendChild(node('span', { 'class': 'wm-backup-check' }, cb));
        }
        sum.appendChild(sp(name, 'color:var(--wm-strong);font-size:12px;font-family:monospace;font-weight:bold'));
        sum.appendChild(sp(tfmt('%s B', feUtf8Len(content)), 'color:var(--wm-faint);font-size:11px;font-family:monospace'));
        sum.appendChild(sp(configSummaryText(content), 'color:var(--wm-muted);font-size:11px'));
        det.appendChild(sum);
        det.appendChild(node('pre', { 'class': 'wm-backup-preview' }, document.createTextNode(content)));
        wrap.appendChild(det);
    });
    return {
        el: wrap,
        getSelected: function() {
            return Object.keys(selected).filter(function(n) { return selected[n]; });
        }
    };
}

function openConfigPreviewModal(title, metaRows, configs, opts) {
    opts = opts || {};
    openModal(title, function(body, close, setCloseable) {
        var meta = node('div', { 'class': 'wm-backup-meta' });
        (metaRows || []).forEach(function(r) {
            if (!r) return;
            meta.appendChild(node('div', { 'class': 'wm-backup-meta-row' },
                sp(r[0], 'color:var(--wm-muted);font-size:12px;min-width:76px;flex-shrink:0'),
                sp(String(r[1] == null ? '—' : r[1]), 'color:var(--wm-text);font-size:12px;word-break:break-word')));
        });
        body.appendChild(meta);

        if (opts.warning) {
            body.appendChild(node('div', {
                style: 'color:var(--wm-warn);font-size:12px;margin:8px 0;padding:8px;background:var(--wm-warn-soft);border-radius:4px;border-left:3px solid var(--wm-warn)'
            }, opts.warning));
        }
        if (opts.onRestore) {
            body.appendChild(node('div', {
                style: 'color:var(--wm-muted);font-size:11px;line-height:1.6;margin:8px 0;padding:8px;background:var(--wm-surface-2);border-radius:4px'
            }, tr('A snapshot of the current configuration is created automatically before restoring. Only the selected files are replaced, and related services are reloaded.')));
        }

        var rows = configPreviewRows(configs, !!opts.selectable);
        body.appendChild(node('div', { 'class': 'wm-backup-hint' },
            tr('Click a configuration name to preview its contents.')));
        body.appendChild(rows.el);

        var status = node('div', { 'class': 'wm-backup-status' });
        var errDiv = node('div', {});
        body.appendChild(status);
        body.appendChild(errDiv);

        var footer = node('div', {
            style: 'display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px'
        });
        var closeBtn = btnSecondary('Close', close);
        footer.appendChild(closeBtn);

        if (opts.onRestore) {
            var restoreBtn = btnDanger(opts.restoreLabel || 'Restore', function() {
                if (restoreBtn.disabled) return;
                var selected = rows.getSelected();
                if (opts.selectable && !selected.length) {
                    feSetErr(errDiv, tr('Select at least one configuration'));
                    return;
                }
                var payload = {};
                selected.forEach(function(n) { payload[n] = configs[n]; });
                restoreBtn.disabled = true;
                closeBtn.disabled = true;
                setCloseable(false);
                feSetErr(errDiv, '');
                status.textContent = tr('Restoring…');
                Promise.resolve(opts.onRestore(payload)).then(function(r) {
                    if (r && r.ok) {
                        status.textContent = tr('Restored — services are reloading…');
                        if (opts.onDone) opts.onDone(r);
                        setCloseable(true);
                        setTimeout(function() { close(); }, 900);
                    } else {
                        restoreBtn.disabled = false;
                        closeBtn.disabled = false;
                        setCloseable(true);
                        status.textContent = '';
                        feSetErr(errDiv, tfmt('Error: %s', backupErrorText(r && r.error)));
                    }
                }).catch(function(e) {
                    restoreBtn.disabled = false;
                    closeBtn.disabled = false;
                    setCloseable(true);
                    status.textContent = '';
                    feSetErr(errDiv, tfmt('Error: %s', backupErrorText(e)));
                });
            });
            footer.appendChild(restoreBtn);
        }

        body.appendChild(footer);
    });
}

function parseBackupFile(text, fileName) {
    var s = String(text || '');
    if (!s.trim()) return { ok: false, error: tr('File is empty') };
    var trimmed = s.trim();
    if (trimmed.charAt(0) === '{') {
        var obj;
        try { obj = JSON.parse(trimmed); }
        catch (e) { return { ok: false, error: tr('File is not valid JSON') }; }
        if (!obj || obj.format !== 'wifimgr-config-backup' ||
            !obj.configs || typeof obj.configs !== 'object') {
            return { ok: false, error: tr('Unsupported backup file format') };
        }
        var configs = {};
        var keys = Object.keys(obj.configs);
        if (!keys.length) return { ok: false, error: tr('Backup contains no configuration files') };
        for (var i = 0; i < keys.length; i++) {
            var name = keys[i];
            if (CONFIG_BACKUP_NAMES_UI.indexOf(name) < 0)
                return { ok: false, error: tfmt('Unsupported configuration: %s', name) };
            var content = obj.configs[name];
            if (typeof content !== 'string' || !content.trim() ||
                content.length > CONFIG_BACKUP_MAX_CHARS ||
                content.indexOf('\0') >= 0 ||
                !/^\s*config\s+\S+/m.test(content)) {
                return { ok: false, error: tfmt('Invalid configuration: %s', name) };
            }
            configs[name] = content;
        }
        return {
            ok: true,
            kind: 'bundle',
            bundle: {
                format: 'wifimgr-config-backup',
                version: 1,
                created: obj.created || null,
                reason: obj.reason || '',
                configs: configs
            }
        };
    }
    if (s.indexOf('\0') >= 0 || !/^\s*config\s+\S+/m.test(s))
        return { ok: false, error: tr('Not a valid UCI wireless configuration or backup file') };
    if (s.length > CONFIG_BACKUP_MAX_CHARS)
        return { ok: false, error: tfmt('Configuration file is too large (max %s KB)', 512) };
    return {
        ok: true,
        kind: 'legacy',
        bundle: {
            format: 'wifimgr-config-backup',
            version: 1,
            created: null,
            reason: '',
            configs: { wireless: s }
        }
    };
}

function openSnapshotPreview(snap, allowRollback, onDone) {
    wireless.config_snapshot_get(snap.id).then(function(res) {
        if (!res || !res.ok) {
            alert(tfmt('Error: %s', backupErrorText(res && res.error)));
            return;
        }
        var data = res.data || {};
        var meta = [
            [tr('Snapshot'), snap.id],
            [tr('Created'), backupDateText(data.created || snap.created)],
            [tr('Reason'), backupReasonLabel(data.reason || snap.reason)]
        ];
        openConfigPreviewModal(
            allowRollback ? tr('Rollback snapshot') : tr('Snapshot preview'),
            meta,
            data.configs || {},
            allowRollback ? {
                destructive: true,
                restoreLabel: 'Rollback snapshot',
                onRestore: function() { return wireless.config_snapshot_restore(snap.id); },
                onDone: onDone
            } : {}
        );
    }).catch(function(e) {
        alert(tfmt('Error: %s', backupErrorText(e)));
    });
}

function openSnapshotsModal() {
    openModal('Configuration Snapshots', function(body, close, setCloseable) {
        var status = node('div', { 'class': 'wm-backup-status' });
        var listWrap = node('div', { 'class': 'wm-snapshot-list' });
        var createBtn = btn('Create snapshot', null, function() {
            if (createBtn.disabled) return;
            createBtn.disabled = true;
            status.textContent = tr('Creating snapshot…');
            wireless.config_snapshot_create('manual').then(function(res) {
                createBtn.disabled = false;
                if (res && res.ok) {
                    status.textContent = tr('Snapshot created.');
                    loadList();
                } else {
                    status.textContent = tfmt('Error: %s', backupErrorText(res && res.error));
                }
            }).catch(function(e) {
                createBtn.disabled = false;
                status.textContent = tfmt('Error: %s', backupErrorText(e));
            });
        });

        body.appendChild(node('div', { 'class': 'wm-snapshot-toolbar' },
            sp('A snapshot of the current configuration is created automatically before every restore or rollback. Up to 10 snapshots are kept.',
                'color:var(--wm-muted);font-size:11px;flex:1;min-width:180px'),
            createBtn));
        body.appendChild(status);
        body.appendChild(listWrap);

        function loadList() {
            listWrap.textContent = tr('Loading…');
            wireless.config_snapshots_list().then(function(res) {
                while (listWrap.firstChild) listWrap.removeChild(listWrap.firstChild);
                if (!res || !res.ok) {
                    listWrap.appendChild(inlineErr(tfmt('Error: %s', backupErrorText(res && res.error))));
                    return;
                }
                var snaps = res.data || [];
                if (!snaps.length) {
                    listWrap.appendChild(node('div', { 'class': 'wm-empty' }, tr('No snapshots yet.')));
                    return;
                }
                snaps.forEach(function(snap) {
                    var item = node('div', { 'class': 'wm-snapshot-item' });
                    var info = node('div', { 'class': 'wm-snapshot-info' });
                    info.appendChild(node('div', { 'class': 'wm-snapshot-title' },
                        sp(backupDateText(snap.created), 'color:var(--wm-strong);font-size:12px;font-family:monospace;font-weight:bold'),
                        node('span', { 'class': 'wm-badge wm-badge-neutral' }, backupReasonLabel(snap.reason))));
                    var cfgNames = (snap.configs || []).map(function(n) {
                        return n + (snap.sizes && snap.sizes[n] != null ? ' (' + tfmt('%s B', snap.sizes[n]) + ')' : '');
                    }).join(', ');
                    info.appendChild(sp(cfgNames || '—', 'color:var(--wm-muted);font-size:11px;font-family:monospace;word-break:break-word'));
                    var prevBtn = btnSecondary('Preview', function() {
                        openSnapshotPreview(snap, false, null);
                    });
                    var rollBtn = btnDanger('Rollback', function() {
                        openSnapshotPreview(snap, true, function() {
                            close();
                            if (_onApplied) _onApplied();
                        });
                    });
                    var delBtn = btnDanger('Delete', function() {
                        if (delBtn.disabled) return;
                        if (!confirm(tfmt('Delete snapshot %s? This cannot be undone.', backupDateText(snap.created)))) return;
                        delBtn.disabled = true;
                        prevBtn.disabled = true;
                        rollBtn.disabled = true;
                        status.textContent = tr('Deleting snapshot…');
                        wireless.config_snapshot_delete(snap.id).then(function(res) {
                            if (res && res.ok) {
                                status.textContent = tr('Snapshot deleted.');
                                loadList();
                            } else {
                                delBtn.disabled = false;
                                prevBtn.disabled = false;
                                rollBtn.disabled = false;
                                status.textContent = tfmt('Error: %s', backupErrorText(res && res.error));
                            }
                        }).catch(function(e) {
                            delBtn.disabled = false;
                            prevBtn.disabled = false;
                            rollBtn.disabled = false;
                            status.textContent = tfmt('Error: %s', backupErrorText(e));
                        });
                    });
                    prevBtn.style.cssText = 'font-size:11px;padding:2px 10px';
                    rollBtn.style.cssText = 'font-size:11px;padding:2px 10px';
                    delBtn.style.cssText = 'font-size:11px;padding:2px 10px';
                    item.appendChild(info);
                    item.appendChild(node('div', { 'class': 'wm-actions' }, prevBtn, rollBtn, delBtn));
                    listWrap.appendChild(item);
                });
            }).catch(function(e) {
                while (listWrap.firstChild) listWrap.removeChild(listWrap.firstChild);
                listWrap.appendChild(inlineErr(tfmt('Error: %s', backupErrorText(e))));
            });
        }
        loadList();
    });
}

function menuVisibilityErrorText(err) {
    var code = err && typeof err === 'object'
        ? String(err.error || err.code || '')
        : String(err || '');
    var map = {
        invalid_key: 'Invalid request',
        write_failed: 'Could not save setting',
        exec_failed: 'System command failed'
    };
    return tr(map[code] || code || 'unknown error');
}

function renderBackupCard(menuVis) {
    var status = sp('', 'font-size:12px;color:var(--wm-muted);margin-left:4px');
    function setStatus(text, isErr) {
        status.textContent = text || '';
        status.style.color = isErr ? 'var(--wm-danger)' : 'var(--wm-muted)';
    }

    var fileIn = node('input', { type: 'file', accept: '.json,.txt,.uci', style: 'display:none' });

    var dlBtn = btn('Download backup', null, function() {
        if (dlBtn.disabled) return;
        dlBtn.disabled = true;
        setStatus(tr('Reading…'));
        wireless.config_backup_get().then(function(res) {
            dlBtn.disabled = false;
            if (!res || !res.ok) {
                setStatus(tfmt('Error: %s', backupErrorText(res && res.error)), true);
                return;
            }
            var data = res.data || {};
            var bundle = {
                format: 'wifimgr-config-backup',
                version: 1,
                created: data.created || new Date().toISOString(),
                reason: 'download',
                configs: data.configs || {}
            };
            var d = new Date();
            var fname = 'wifimgr-config-' + d.getFullYear() + '-' +
                backupPad2(d.getMonth() + 1) + '-' + backupPad2(d.getDate()) + '.json';
            var blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = fname;
            a.click();
            setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
            setStatus(tfmt('Downloaded — %s', fname));
        }).catch(function(e) {
            dlBtn.disabled = false;
            setStatus(tfmt('Error: %s', backupErrorText(e)), true);
        });
    });

    var prevBtn = btnSecondary('Preview current', function() {
        if (prevBtn.disabled) return;
        prevBtn.disabled = true;
        setStatus(tr('Reading…'));
        wireless.config_backup_get().then(function(res) {
            prevBtn.disabled = false;
            setStatus('');
            if (!res || !res.ok) {
                setStatus(tfmt('Error: %s', backupErrorText(res && res.error)), true);
                return;
            }
            var data = res.data || {};
            openConfigPreviewModal(
                tr('Current configuration'),
                [[tr('Source'), tr('Live system')], [tr('Created'), backupDateText(data.created)]],
                data.configs || {},
                {}
            );
        }).catch(function(e) {
            prevBtn.disabled = false;
            setStatus(tfmt('Error: %s', backupErrorText(e)), true);
        });
    });

    var uploadBtn = btn('Upload & Restore', 'var(--wm-warn)', function() { fileIn.click(); });

    var snapsBtn = btnSecondary('Snapshots', function() { openSnapshotsModal(); });

    [dlBtn, prevBtn, uploadBtn, snapsBtn].forEach(function(b) {
        b.style.cssText = 'font-size:12px;padding:3px 12px';
    });

    fileIn.addEventListener('change', function() {
        var f = fileIn.files && fileIn.files[0];
        if (!f) return;
        fileIn.value = '';
        setStatus('');
        if (f.size === 0) { setStatus(tfmt('Error: %s', tr('file is empty')), true); return; }
        if (f.size > CONFIG_BACKUP_MAX_FILE) {
            setStatus(tfmt('Error: %s', tfmt('file is too large (max %s MB)', 2.5)), true);
            return;
        }
        var reader = new FileReader();
        reader.onerror = function() {
            setStatus(tfmt('Error: %s', tr('could not read file')), true);
        };
        reader.onload = function(ev) {
            var parsed = parseBackupFile(ev.target.result, f.name);
            if (!parsed.ok) {
                setStatus(tfmt('Error: %s', parsed.error), true);
                return;
            }
            var b = parsed.bundle;
            var meta = [
                [tr('Source'), f.name],
                [tr('Created'), b.created ? backupDateText(b.created) : '—']
            ];
            if (b.reason) meta.push([tr('Reason'), backupReasonLabel(b.reason)]);
            if (parsed.kind === 'legacy')
                meta.push([tr('Format'), tr('Legacy wireless config')]);
            openConfigPreviewModal(
                tr('Restore configuration from backup'),
                meta,
                b.configs,
                {
                    selectable: true,
                    destructive: true,
                    restoreLabel: 'Restore selected',
                    warning: parsed.kind === 'legacy'
                        ? tr('Legacy wireless backup: only /etc/config/wireless will be restored.')
                        : '',
                    onRestore: function(selected) {
                        return wireless.config_backup_restore({
                            format: 'wifimgr-config-backup',
                            version: 1,
                            created: b.created || new Date().toISOString(),
                            reason: b.reason || 'restore',
                            configs: selected
                        });
                    },
                    onDone: function() {
                        setStatus(tr('Restored — services are reloading…'));
                        if (_onApplied) _onApplied();
                    }
                }
            );
        };
        reader.readAsText(f);
    });

    var vis = menuVis || {};
    var menuStatus = sp('', 'font-size:11px;color:var(--wm-muted);margin-top:6px;min-height:1em;line-height:1.4');
    function setMenuStatus(text, isErr) {
        menuStatus.textContent = text || '';
        menuStatus.style.color = isErr ? 'var(--wm-danger)' : 'var(--wm-muted)';
    }

    var menuDefs = [
        { key: 'wireless',          label: 'Network → Wireless' },
        { key: 'channel_analysis',  label: 'Status → Channel Analysis' },
        { key: 'realtime_wireless', label: 'Status → Realtime Graphs → Wireless' }
    ];
    var menuRows = node('div', { 'class': 'wm-menu-vis-list' });
    menuDefs.forEach(function(def) {
        var checked = !!vis[def.key];
        var sw = node('button', {
            type: 'button',
            role: 'switch',
            'class': 'wm-switch',
            'aria-checked': checked ? 'true' : 'false',
            'aria-label': def.label,
            title: def.label
        }, node('span', { 'class': 'wm-switch-thumb', 'aria-hidden': 'true' }));
        sw.onclick = function() {
            if (sw.disabled) return;
            var next = !checked;
            sw.disabled = true;
            setMenuStatus(tr('Saving…'), false);
            wireless.menu_visibility_set(def.key, next).then(function(res) {
                sw.disabled = false;
                if (!res || !res.ok) {
                    setMenuStatus(tfmt('Error: %s', menuVisibilityErrorText(res && res.error)), true);
                    return;
                }
                checked = next;
                sw.setAttribute('aria-checked', checked ? 'true' : 'false');
                vis[def.key] = checked;
                if (_diag && _diag.menu_visibility) _diag.menu_visibility[def.key] = checked;
                setMenuStatus(tr('Saved — reload LuCI to update the menu.'), false);
            }).catch(function(e) {
                sw.disabled = false;
                setMenuStatus(tfmt('Error: %s', menuVisibilityErrorText(e)), true);
            });
        };
        menuRows.appendChild(node('div', { 'class': 'wm-menu-vis-row' },
            node('span', { 'class': 'wm-menu-vis-label' }, def.label),
            sw));
    });
    var menuSection = node('div', { 'class': 'wm-menu-visibility' },
        spClass('LUCI MENU VISIBILITY', 'wm-menu-vis-title'),
        node('div', { 'class': 'wm-menu-vis-hint' },
            tr('Show or hide native LuCI pages. Hidden by default; reload LuCI after changing a switch to update the sidebar menu.')),
        menuRows,
        menuStatus
    );

    var body = node('div', {},
        node('div', { 'class': 'wm-backup-actions' },
            fileIn, dlBtn, prevBtn, uploadBtn, snapsBtn, status),
        node('div', {
            style: 'color:var(--wm-muted);font-size:11px;margin-top:8px;line-height:1.6'
        },
            tr('Backs up wireless, network, DHCP and firewall configurations. A snapshot of the current configuration is created automatically before every restore or rollback (up to 10 kept).')),
        menuSection
    );
    return card(spClass('CONFIG BACKUP, SNAPSHOTS & MENU VISIBILITY', 'wm-card-title'), body);
}

// ── DIAGNOSTICS HELPERS (connectivity / channels / roaming) ─────────────────

function connErrorText(code) {
    switch (code) {
        case 'no_gateway':      return tr('No default gateway');
        case 'invalid_gateway': return tr('Invalid gateway address');
        case 'no_reply':        return tr('No reply');
        case 'timeout':         return tr('Timed out');
        case 'resolve_failed':  return tr('DNS lookup failed');
        case 'ping_failed':     return tr('Ping failed');
        case 'invalid_target':  return tr('Invalid target');
        case 'exec_failed':     return tr('Command failed');
        default:                return tr('Failed');
    }
}

function latencyPart(ms) {
    return ms != null ? ' · ' + tfmt('%s ms', ms) : '';
}

function renderConnectivityCard(conn) {
    var status = sp('', 'font-size:11px;color:var(--wm-muted)');
    var testBtn = btnSecondary('Run test', function() {
        if (testBtn.disabled) return;
        testBtn.disabled = true;
        testBtn.style.opacity = '0.6';
        testBtn.textContent = tr('Testing…');
        status.textContent = '';
        wireless.connectivity_check().then(function(res) {
            if (!res || !res.ok) {
                testBtn.disabled = false;
                testBtn.style.opacity = '';
                testBtn.textContent = tr('Run test');
                status.textContent = tfmt('Error: %s', connErrorText(res && res.error));
                return;
            }
            if (_diag) _diag.connectivity = res.data;
            refreshTab('diagnostics');
        }).catch(function(e) {
            testBtn.disabled = false;
            testBtn.style.opacity = '';
            testBtn.textContent = tr('Run test');
            status.textContent = tfmt('Error: %s', humanError(e && e.message ? e.message : String(e || '')));
        });
    });
    testBtn.style.cssText = 'font-size:11px;padding:2px 10px';

    var body = node('div', {});
    body.appendChild(node('div', { 'class': 'wm-log-toolbar' }, testBtn, status));

    if (!conn) {
        body.appendChild(node('div', { 'class': 'wm-help-line' }, 'Not run yet. Click Run test to check gateway, DNS, and internet connectivity.'));
        return card(spClass('CONNECTIVITY CHECK', 'wm-card-title'), body);
    }

    var gw   = conn.gateway || {};
    var dns  = conn.dns || {};
    var inet = conn.internet || {};
    var grid = node('div', { 'class': 'wm-conn-grid' });

    function metricRow(label, ok, detail, sub) {
        var row = node('div', { 'class': 'wm-conn-row' });
        row.appendChild(node('div', { 'class': 'wm-conn-head' },
            spClass(label, 'wm-conn-label'),
            node('span', { 'class': 'wm-badge ' + (ok ? 'wm-badge-ok' : 'wm-badge-danger') }, ok ? 'Pass' : 'Failed')));
        row.appendChild(node('div', { 'class': 'wm-conn-detail' }, detail));
        if (sub) row.appendChild(node('div', { 'class': 'wm-conn-sub' }, sub));
        return row;
    }

    // Gateway
    var gwSubParts = [];
    if (gw.ip) gwSubParts.push(gw.ip);
    if (gw.dev) gwSubParts.push(tfmt('via %s', gw.dev));
    var gwDetail = gw.ok ? (gw.latency_ms != null ? tfmt('%s ms', gw.latency_ms) : tr('Reachable'))
        : connErrorText(gw.error || (gw.ip ? 'no_reply' : 'no_gateway'));
    grid.appendChild(metricRow('Gateway', !!gw.ok, gwDetail, gwSubParts.join(' · ')));

    // DNS
    var dnsAddrs = (dns.addresses || []).join(', ');
    var dnsDetail = dns.ok
        ? (dns.host || 'openwrt.org') + (dnsAddrs ? ' → ' + dnsAddrs : '')
        : connErrorText(dns.error || 'resolve_failed');
    var dnsSubParts = [];
    if (dns.server) dnsSubParts.push(tfmt('Server: %s', dns.server));
    if (dns.ok && dns.latency_ms != null) dnsSubParts.push(tfmt('%s ms', dns.latency_ms));
    grid.appendChild(metricRow('DNS', !!dns.ok, dnsDetail, dnsSubParts.join(' · ')));

    // Internet
    var inetDetail = inet.ok
        ? (inet.target || '1.1.1.1') + latencyPart(inet.latency_ms)
        : connErrorText(inet.error || 'no_reply');
    var attempts = Array.isArray(inet.attempts) ? inet.attempts : [];
    var attemptStr = attempts.map(function(a) {
        var t = a && a.target ? a.target : '?';
        return t + ' ' + (a && a.ok ? '✓' : '✗');
    }).join(' · ');
    grid.appendChild(metricRow('Internet', !!inet.ok, inetDetail,
        attemptStr ? tfmt('Tests: %s', attemptStr) : ''));

    body.appendChild(grid);
    if (conn.checked_at) {
        body.appendChild(node('div', { 'class': 'wm-diag-note' },
            tfmt('Last checked: %s', new Date(conn.checked_at).toLocaleTimeString())));
    }
    body.appendChild(node('div', { 'class': 'wm-diag-note' },
        'Checks the default gateway (ICMP), DNS resolution of openwrt.org, and Internet reachability via 1.1.1.1 / 8.8.8.8.'));

    return card(spClass('CONNECTIVITY CHECK', 'wm-card-title'), body);
}

function extractDfsEvents(diag) {
    if (!diag) return [];
    var re = /(?:^|[^a-z])(?:radar|dfs|cac)(?:[^a-z]|$)|channel switch|pre-?cac/i;
    var out = [];
    function collect(text, source) {
        if (text == null) return;
        String(text).split('\n').forEach(function(line) {
            if (line && re.test(line)) out.push({ source: source, line: line });
        });
    }
    collect(diag.dmesg, 'kernel');
    collect(diag.logs, 'syslog');
    if (out.length > 50) out = out.slice(-50);
    return out;
}

function chanStat(label, value, color) {
    return node('span', { style: 'font-size:12px;white-space:nowrap' },
        sp(label, 'color:var(--wm-muted)'),
        document.createTextNode(' '),
        sp(value, 'color:' + (color || 'var(--wm-text)')));
}

function renderChannelDiagCard(chdiag, diag) {
    var status = sp('', 'font-size:11px;color:var(--wm-muted)');
    var scanBtn = btnSecondary('Run scan', function() {
        if (scanBtn.disabled) return;
        scanBtn.disabled = true;
        scanBtn.style.opacity = '0.6';
        scanBtn.textContent = tr('Scanning…');
        status.textContent = '';
        wireless.channel_diagnostics_get().then(function(res) {
            if (!res || !res.ok) {
                scanBtn.disabled = false;
                scanBtn.style.opacity = '';
                scanBtn.textContent = tr('Run scan');
                status.textContent = tfmt('Error: %s', humanError((res && res.error) || 'failed'));
                return;
            }
            if (_diag) _diag.channels = res.data;
            refreshTab('diagnostics');
        }).catch(function(e) {
            scanBtn.disabled = false;
            scanBtn.style.opacity = '';
            scanBtn.textContent = tr('Run scan');
            status.textContent = tfmt('Error: %s', humanError(e && e.message ? e.message : String(e || '')));
        });
    });
    scanBtn.style.cssText = 'font-size:11px;padding:2px 10px';

    var body = node('div', {});
    body.appendChild(node('div', { 'class': 'wm-log-toolbar' }, scanBtn, status));

    var radios = chdiag && Array.isArray(chdiag.radios) ? chdiag.radios : [];
    if (!chdiag) {
        body.appendChild(node('div', { 'class': 'wm-help-line' },
            'No channel scan data yet. Click Run scan to analyze channel interference.'));
    } else if (!radios.length) {
        body.appendChild(node('div', { 'class': 'wm-help-line' }, 'No active radios.'));
    } else {
        radios.forEach(function(rd) {
            var wrap = node('div', { 'class': 'wm-chan-radio' });
            var head = node('div', { 'class': 'wm-chan-head' });
            head.appendChild(bandPill(rd.id));
            if (rd.ifname) head.appendChild(sp(rd.ifname, 'color:var(--wm-faint);font-size:11px;font-family:monospace'));
            if (rd.dfs_channel) head.appendChild(node('span', { 'class': 'wm-badge wm-badge-warn' }, 'DFS'));

            var busy = rd.busy_pct != null ? rd.busy_pct : rd.chan_util;
            var busyColor = busy == null ? 'var(--wm-muted)'
                : busy >= 70 ? 'var(--wm-danger)'
                : busy >= 50 ? 'var(--wm-warn)' : 'var(--wm-ok)';
            var chStr = rd.channel != null
                ? String(rd.channel) + (rd.freq ? ' (' + rd.freq + ' MHz)' : '') : '—';
            head.appendChild(chanStat('CH', chStr));
            if (rd.width_mhz) head.appendChild(chanStat('Width', rd.width_mhz + ' MHz'));
            head.appendChild(chanStat('Busy', busy != null ? Math.round(busy) + '%' : 'n/a', busyColor));
            if (rd.noise != null) head.appendChild(chanStat('Noise', rd.noise + ' dBm'));
            head.appendChild(chanStat('Co-channel', String(rd.co_channel_count || 0),
                (rd.co_channel_count || 0) > 0 ? 'var(--wm-warn)' : 'var(--wm-text)'));
            head.appendChild(chanStat('Overlap', String(rd.overlap_count || 0),
                (rd.overlap_count || 0) > 0 ? 'var(--wm-warn)' : 'var(--wm-text)'));
            wrap.appendChild(head);

            if (!rd.scan_available) {
                wrap.appendChild(node('div', { 'class': 'wm-help-line' }, 'Scan data unavailable on this radio.'));
            } else if (!rd.interfering || !rd.interfering.length) {
                wrap.appendChild(node('div', { 'class': 'wm-help-line' }, 'No co-channel or overlapping APs detected.'));
            } else {
                var tbl = node('table', { 'class': 'wm-chan-table' });
                var th = node('tr', {});
                ['SSID', 'BSSID', 'Signal', 'CH', 'Width', 'Type'].forEach(function(h) {
                    th.appendChild(node('th', {}, h));
                });
                tbl.appendChild(th);
                rd.interfering.forEach(function(ap) {
                    var trEl = node('tr', {});
                    function td(txt, style) {
                        var cell = node('td', style ? { style: style } : {});
                        cell.appendChild(document.createTextNode(txt == null ? '—' : String(txt)));
                        return cell;
                    }
                    trEl.appendChild(td(ap.ssid || tr('Hidden')));
                    trEl.appendChild(td(ap.bssid || '—', 'font-family:monospace;font-size:10.5px'));
                    var sigCell = node('td', {});
                    if (ap.signal != null) {
                        var sc = ap.signal >= -65 ? 'var(--wm-ok)'
                            : ap.signal >= -75 ? 'var(--wm-warn)' : 'var(--wm-danger)';
                        sigCell.appendChild(sp(ap.signal + ' dBm', 'color:' + sc));
                    } else {
                        sigCell.appendChild(sp('—', 'color:var(--wm-faint)'));
                    }
                    trEl.appendChild(sigCell);
                    trEl.appendChild(td(ap.channel != null ? ap.channel : (ap.freq && ap.freq < 3000 ? ap.freq : (ap.freq ? tfmt('%s MHz', ap.freq) : '—'))));
                    trEl.appendChild(td(ap.width_mhz ? ap.width_mhz + ' MHz' : '—'));
                    var relCell = node('td', {});
                    var co = ap.relation === 'co-channel';
                    relCell.appendChild(node('span', {
                        'class': 'wm-badge ' + (co ? 'wm-badge-warn' : 'wm-badge-neutral')
                    }, co ? 'Co-channel' : 'Overlap'));
                    trEl.appendChild(relCell);
                    tbl.appendChild(trEl);
                });
                wrap.appendChild(node('div', { 'class': 'wm-table-wrap' }, tbl));
            }
            body.appendChild(wrap);
        });
    }

    // DFS / radar event summary
    var dfsWrap = node('div', { 'class': 'wm-dfs-section' });
    dfsWrap.appendChild(spClass('DFS / radar events', 'wm-section-label'));
    if (chdiag && chdiag.dfs_status) {
        dfsWrap.appendChild(node('div', { 'class': 'wm-diag-meta-row' },
            spClass('DFS status', 'wm-diag-meta-label'),
            spClass(String(chdiag.dfs_status), 'wm-diag-meta-value')));
    }
    var events = extractDfsEvents(diag);
    if (!events.length) {
        dfsWrap.appendChild(node('div', { 'class': 'wm-help-line' },
            'No DFS / radar events found in the kernel or system logs.'));
    } else {
        dfsWrap.appendChild(node('div', { 'class': 'wm-dfs-count' },
            tfmt('%s DFS / radar event(s) found', events.length)));
        var evPre = node('pre', { 'class': 'wm-log-pre wm-dfs-pre' });
        evPre.textContent = events.map(function(e) { return '[' + e.source + '] ' + e.line; }).join('\n');
        dfsWrap.appendChild(evPre);
    }
    dfsWrap.appendChild(node('div', { 'class': 'wm-diag-note' },
        'DFS events are matched from kernel and system log entries containing radar, DFS, CAC or channel-switch messages.'));
    body.appendChild(dfsWrap);
    body.appendChild(node('div', { 'class': 'wm-diag-note' },
        'Interference lists other APs sharing or overlapping the active channel. Busy percentage is measured from the radio survey.'));

    return card(spClass('CHANNEL INTERFERENCE & DFS', 'wm-card-title'), body);
}

function roamingChip(label, supported, known) {
    var cls = !known ? 'wm-roam-chip wm-roam-unknown'
        : supported ? 'wm-roam-chip wm-roam-on' : 'wm-roam-chip wm-roam-off';
    var txt = label + (known ? (supported ? ' ✓' : ' ✗') : ' ?');
    var title = !known ? 'Not reported' : supported ? 'Supported' : 'Not supported';
    return node('span', { 'class': cls, title: title }, txt);
}

function roamingChips(roam) {
    var known = !!(roam && roam.known);
    return node('span', { 'class': 'wm-roam-chips' },
        roamingChip('11r', !!(roam && roam.r), known),
        roamingChip('11k', !!(roam && roam.k), known),
        roamingChip('11v', !!(roam && roam.v), known));
}

function renderRoamingCard(clients) {
    var body = node('div', {});
    var list = clients || [];
    if (!list.length) {
        body.appendChild(node('div', { 'class': 'wm-help-line' }, 'No connected clients.'));
    } else {
        var wrap = node('div', { 'class': 'wm-roam-list' });
        list.forEach(function(c) {
            var row = node('div', { 'class': 'wm-roam-row' });
            var left = node('div', { 'class': 'wm-roam-client' });
            left.appendChild(sp(c.mac, 'color:var(--wm-strong);font-family:monospace;font-size:12px'));
            if (c.hostname) left.appendChild(sp(c.hostname, 'color:var(--wm-text);font-size:12px'));
            if (c.ip_address) left.appendChild(sp(c.ip_address, 'color:var(--wm-info);font-size:11px;font-family:monospace'));
            row.appendChild(left);
            var right = node('div', { 'class': 'wm-roam-caps' });
            right.appendChild(roamingChips(c.roaming));
            if (c.roaming && c.roaming.known && c.roaming.akm)
                right.appendChild(sp(c.roaming.akm, 'color:var(--wm-muted);font-size:11px;font-family:monospace;white-space:nowrap'));
            row.appendChild(right);
            wrap.appendChild(row);
        });
        body.appendChild(wrap);
    }
    body.appendChild(node('div', { 'class': 'wm-roam-help' },
        node('div', { 'class': 'wm-help-line' }, '802.11r — Fast BSS Transition (FT): client negotiated an FT AKM or preauthentication.'),
        node('div', { 'class': 'wm-help-line' }, '802.11k — Radio Resource Measurement: client reports neighbor measurement support (RRM enabled capabilities).'),
        node('div', { 'class': 'wm-help-line' }, '802.11v — BSS Transition Management: client advertises network-assisted roaming support in Extended Capabilities.'),
        node('div', { 'class': 'wm-help-line' }, 'Data is reported by the AP after association. A feature only works when both the client and AP support it and roaming is configured.')
    ));
    return card(spClass('CLIENT ROAMING CAPABILITIES', 'wm-card-title'), body);
}

function renderDiagnostics(diag) {
    var el  = node('div', {});

    if (!diag) {
        el.appendChild(node('div', { style: 'color:var(--wm-muted);padding:20px 0' }, 'Loading diagnostics...'));
        return el;
    }

    var sysinfo = diag.sysinfo || (_data && _data.sysinfo) || {};
    var radios  = (_data && _data.radios)  || [];
    var meshes  = (_data && _data.meshes)  || [];
    var clients = (_data && _data.clients) || [];
    var family  = String(sysinfo.family || '').toLowerCase();
    var isMT7996 = family === 'mt7996' ||
        /mt7996/i.test(String(sysinfo.chipset || '') + ' ' + String(sysinfo.driver || '') + ' ' + String(sysinfo.fw_version || ''));

    function diagTitle(text) { return spClass(text, 'wm-card-title'); }

    // Device / firmware card
    var devRows = [];
    if (sysinfo.chipset) devRows.push([tr('Chipset'), sysinfo.chipset]);
    if (sysinfo.driver)  devRows.push([tr('Driver'), sysinfo.driver]);
    if (sysinfo.pci_ids && sysinfo.pci_ids.length)
        devRows.push([tr('Hardware ID'), sysinfo.pci_ids.join(', ')]);
    var devInfoEl = node('div', { 'class': 'wm-diag-meta' });
    devRows.forEach(function(r) {
        devInfoEl.appendChild(node('div', { 'class': 'wm-diag-meta-row' },
            spClass(r[0], 'wm-diag-meta-label'), spClass(r[1], 'wm-diag-meta-value')));
    });
    el.appendChild(card(
        diagTitle('DEVICE / FIRMWARE'),
        devInfoEl,
        node('div', { 'class': 'wm-diag-fw' },
            spClass(tr('Firmware'), 'wm-diag-meta-label'),
            node('pre', { 'class': 'wm-pre wm-diag-fw-value' }, sysinfo.fw_version || '—'))
    ));

    // Gateway / DNS / Internet connectivity checks
    el.appendChild(renderConnectivityCard(diag.connectivity));

    // Channel interference, co-channel APs and DFS / radar events
    el.appendChild(renderChannelDiagCard(diag.channels, diag));

    // Per-radio WiFi stats card (including configured Mesh Point interfaces)
    var activeRadios = radios.filter(function(r) { return r.up; });
    var activeMeshes = meshes.filter(function(m) { return !m.disabled && m.status !== 'DISABLED'; })
        .sort(function(a, b) {
            var ar = sortedRadioIds(a.device), br = sortedRadioIds(b.device);
            var ai = ar.length ? radioSortIndex(ar[0]) : 9999;
            var bi = br.length ? radioSortIndex(br[0]) : 9999;
            return ai - bi;
        });
    if (activeRadios.length || activeMeshes.length) {
        var statsCard = card(
            diagTitle('RADIO STATS')
        );
        var statsCount = activeRadios.length + activeMeshes.length;
        var statsIdx = 0;
        activeRadios.forEach(function(r) {
            var sep = statsIdx < statsCount - 1 ? ';margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--wm-surface-2)' : '';
            statsIdx++;
            var rIfnames = (r.ifnames || []).slice();
            if (r.primary_ifname) rIfnames.push(r.primary_ifname);
            var phyIdx = String(r.id).replace(/^radio/, '');
            var hasPhyIdx = /^\d+$/.test(phyIdx);
            var clientCount = clients.filter(function(c) {
                if (!c.ifname) return false;
                if (rIfnames.indexOf(c.ifname) >= 0) return true;
                if (r.phy && (c.ifname.indexOf(r.phy + '.') === 0 || c.ifname.indexOf(r.phy + '-') === 0)) return true;
                return hasPhyIdx && (c.ifname.indexOf('.' + phyIdx + '-') >= 0 || c.ifname.indexOf('phy' + phyIdx + '.') === 0);
            }).length;
            var row = node('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap' + sep });
            row.appendChild(bandPill(r.id));
            var fields = [];
            if (r.channel)                fields.push(['CH',      String(r.channel)]);
            fields.push(['Util', r.chan_util != null ? Math.min(r.chan_util, 100) + '%' : 'n/a']);
            if (r.noise != null)          fields.push(['Noise',   r.noise + ' dBm']);
            if (r.txpower_actual != null) {
                var txLabel = r.txpower_actual + ' dBm';
                if (r.txpower_uci != null && r.txpower_uci !== r.txpower_actual)
                    txLabel += ' (cfg ' + r.txpower_uci + ' dBm)';
                fields.push(['TX', txLabel]);
            } else if (r.txpower_uci != null) {
                fields.push(['TX', '— (cfg ' + r.txpower_uci + ' dBm)']);
            }
            fields.push(['Clients', String(clientCount)]);
            fields.forEach(function(f) {
                row.appendChild(node('span', { style: 'font-size:12px;white-space:nowrap' },
                    sp(f[0] + ' ', 'color:var(--wm-muted)'), sp(f[1], 'color:var(--wm-text)')));
            });
            statsCard.appendChild(row);
            var uSparkEl = node('div', { style: 'font-family:monospace;font-size:14px;letter-spacing:2px;padding-left:42px;margin-top:3px' });
            var uStatsEl = node('div', { style: 'color:var(--wm-muted);font-size:11px;padding-left:42px;margin-bottom:' + (statsIdx < statsCount ? '8' : '2') + 'px' });
            renderUtilHistory(r.id, uSparkEl, uStatsEl);
            statsCard.appendChild(uSparkEl);
            statsCard.appendChild(uStatsEl);
        });
        activeMeshes.forEach(function(mesh) {
            var sep = statsIdx < statsCount - 1 ? ';margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--wm-surface-2)' : '';
            statsIdx++;
            var peers = mesh.peers || [];
            var mrow = node('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap' + sep });
            mrow.appendChild(bandPill(mesh.device));
            mrow.appendChild(node('span', { 'class': 'wm-badge wm-badge-neutral' }, 'Mesh Point'));
            mrow.appendChild(sp(mesh.ssid || mesh.mesh_id || '—', 'color:var(--wm-strong);font-size:12px;font-weight:bold'));
            if (mesh.ifname) mrow.appendChild(sp(mesh.ifname, 'color:var(--wm-faint);font-size:11px;font-family:monospace'));
            var mfields = [];
            if (mesh.channel != null) mfields.push(['CH', String(mesh.channel)]);
            if (mesh.htmode)          mfields.push(['Width', mesh.htmode]);
            else if (mesh.width_mhz != null) mfields.push(['Width', mesh.width_mhz + ' MHz']);
            if (mesh.noise != null)   mfields.push(['Noise', mesh.noise + ' dBm']);
            if (mesh.txpower != null) mfields.push(['TX', mesh.txpower + ' dBm']);
            if (mesh.signal != null)  mfields.push(['Signal', mesh.signal + ' dBm']);
            mfields.push(['Peers', String(peers.length)]);
            mfields.forEach(function(f) {
                mrow.appendChild(node('span', { style: 'font-size:12px;white-space:nowrap' },
                    sp(f[0] + ' ', 'color:var(--wm-muted)'), sp(f[1], 'color:var(--wm-text)')));
            });
            statsCard.appendChild(mrow);
        });
        el.appendChild(statsCard);
    }

    // 802.11r / 802.11k / 802.11v client roaming capabilities
    el.appendChild(renderRoamingCard(clients));

    // Config backup / snapshots / native LuCI menu visibility
    el.appendChild(renderBackupCard(diag.menu_visibility));

    // LuCI self-update (GitHub Releases)
    el.appendChild(renderLuciUpdateCard());

    // MLO internals
    var mlds = (_data && _data.mlds) || [];
    if (mlds.length) {
        el.appendChild(card(collapsible('diag_mld', diagTitle('MLO / WiFi 7'), function() {
            var wrap = node('div', { style: 'margin-top:6px' });
            mlds.forEach(function(m, mi) {
                if (mi > 0) wrap.appendChild(node('div', { style: 'margin-top:10px;padding-top:10px;border-top:1px solid var(--wm-surface-2)' }));
                var hdr = node('div', { style: 'display:flex;align-items:center;gap:6px;margin-bottom:6px' });
                hdr.appendChild(sp('"' + (m.ssid || '?') + '"', 'color:var(--wm-strong);font-weight:bold;font-size:12px'));
                hdr.appendChild(sp(m.ifname || '?', 'color:var(--wm-muted);font-size:11px;font-family:monospace'));
                wrap.appendChild(hdr);
                var allowedStr = (function() {
                    var v = m.mld_allowed_links;
                    if (v == null) {
                        var bands = (m.radios || []).map(function(r) {
                            var bk = radioBandKey(r);
                            return bk === '2g' ? '2.4G' : bk === '5g' ? '5G' : bk === '6g' ? '6G' : r;
                        });
                        return bands.length ? 'all  (' + bands.join(' + ') + ')' : '—';
                    }
                    var bands = [];
                    if (v & 1) bands.push('2.4G');
                    if (v & 2) bands.push('5G');
                    if (v & 4) bands.push('6G');
                    return '0x' + v.toString(16).toUpperCase() + (bands.length ? '  (' + bands.join(' + ') + ')' : '');
                })();
                var emlsrStr = (function() {
                    var t = m.ap_mld_type || '';
                    if (t.indexOf('EMLSR') >= 0) return 'active — ' + t;
                    if (m.eml_disable) return 'disabled';
                    return 'STR (simultaneous TX/RX)';
                })();
                var rows = [
                    ['MLD address',   m.mld_addr  || '—'],
                    ['Active links',  m.num_links != null ? String(m.num_links) : '—'],
                    ['Allowed links', allowedStr],
                    ['EMLSR',         emlsrStr],
                ];
                rows.forEach(function(f) {
                    wrap.appendChild(node('div', { style: 'display:flex;gap:8px;font-size:12px;margin-bottom:3px' },
                        sp(f[0], 'color:var(--wm-muted);min-width:100px;flex-shrink:0'), sp(f[1], 'color:var(--wm-text);font-family:monospace')));
                });
                if (m.links && m.links.length) {
                    wrap.appendChild(sp('Per-link:', 'display:block;color:var(--wm-muted);font-size:12px;margin:8px 0 4px'));
                    m.links.forEach(function(lk) {
                        var band = lk.freq < 3000 ? '2.4G' : lk.freq < 5900 ? '5G' : '6G';
                        var lstr = 'link' + (lk.link_id != null ? lk.link_id : '?') +
                            '  ' + band +
                            (lk.freq   ? '  ' + lk.freq + ' MHz'   : '') +
                            (lk.channel ? '  CH' + lk.channel      : '') +
                            (lk.bw_mhz  ? '  ' + lk.bw_mhz + ' MHz BW' : '') +
                            (lk.bssid   ? '  ' + lk.bssid          : '') +
                            (lk.dfs_active ? '  [CAC]'             : '');
                        wrap.appendChild(node('div', { style: 'font-size:12px;color:var(--wm-muted);font-family:monospace;padding-left:8px;margin-bottom:2px' }, lstr));
                    });
                }

                // ── MLD Capabilities breakdown (collapsible, MT7996 reference) ──
                var _mi = mi, _m = m;
                if (isMT7996) wrap.appendChild(node('div', { style: 'margin-top:10px;padding-top:8px;border-top:1px solid var(--wm-border)' },
                    collapsible('diag_mld_caps_' + _mi, diagTitle('MLD Capabilities detail  (IEEE 802.11be)'), function() {
                        var capsDiv = node('div', { style: 'margin-top:6px' });

                        // Hex derivation note
                        capsDiv.appendChild(node('pre', { style: 'font-size:11px;color:var(--wm-accent);font-family:monospace;margin:0 0 10px;line-height:1.8;white-space:pre-wrap' },
                            '  0x0062  driver base (MT7996 · mt7996/init.c)\n' +
                            '+ 0x2000  Link Reconfiguration  (hostapd unconditional)\n' +
                            '+ 0x0020  TID-to-Link All-to-All  (hostapd unconditional)\n' +
                            '+ link_id  per-link active_links  (varies per beacon element)\n' +
                            '= 0x2062 / 0x2061  (beacon frames · tshark wlan.mle.mld_capa)'));

                        function capRow(label, value, valColor, note) {
                            var r = node('div', { style: 'display:flex;gap:0;font-size:12px;margin-bottom:4px;align-items:baseline' });
                            r.appendChild(sp(label, 'color:var(--wm-muted);min-width:200px;flex-shrink:0'));
                            r.appendChild(sp(value, 'color:' + valColor + ';min-width:130px;flex-shrink:0;font-family:monospace'));
                            r.appendChild(sp(note,  'color:var(--wm-muted);font-size:11px'));
                            return r;
                        }
                        capsDiv.appendChild(capRow('Max simultaneous links',   '2  (3-band capable)', 'var(--wm-text)',    'MT7996 · mld_capa_and_ops bits 0–3'));
                        capsDiv.appendChild(capRow('TID-to-Link negotiation',  'DIFF  (mode 3)',       'var(--wm-text)',    'MT7996 · IEEE80211_MLD_CAP_OP_TID_TO_LINK_MAP_NEG_SUPP_DIFF'));
                        capsDiv.appendChild(capRow('Link Reconfiguration',     'advertised  ⚠',       'var(--wm-warn)', 'firmware unconditional · EHT_ML_MLD_CAPA_LINK_RECONF_OP_SUPPORT · not functional'));
                        capsDiv.appendChild(capRow('TID-to-Link All-to-All',   'advertised  ⚠',       'var(--wm-warn)', 'firmware unconditional · TODO comment in hostapd source'));
                        capsDiv.appendChild(capRow('Aligned TWT',              'not supported',        'var(--wm-muted)',    'MT7996 Connac 3 · intentionally omitted from driver + hostapd'));

                        // EMLSR sub-section
                        capsDiv.appendChild(node('div', { style: 'margin-top:10px;padding-top:8px;border-top:1px solid var(--wm-border);color:var(--wm-muted);font-size:12px;letter-spacing:0.3px;font-weight:bold;margin-bottom:6px' },
                            'EMLSR  (Enhanced Multi-Link Single Radio)'));

                        var emlDis = !!_m.eml_disable;
                        capsDiv.appendChild(capRow('EMLSR support',              'advertised in beacon',   'var(--wm-text)',    'MT7996 driver · NL80211_ATTR_EML_CAPABILITY · AP iftype only'));
                        capsDiv.appendChild(capRow('EMLSR on one link',          'disabled  (default)',    'var(--wm-muted)',    'emlsr_on_one_link=0 · hostapd opt-in · not yet in netifd UCI'));
                        capsDiv.appendChild(capRow('Extended MLD Cap in beacon',
                            emlDis ? 'suppressed' : 'not present',
                            emlDis ? 'var(--wm-danger)' : 'var(--wm-muted)',
                            emlDis ? 'eml_disable=1 · ML Control bit 10 = 0 · subelement omitted'
                                   : 'emlsr_on_one_link=0 · ML Control bit 10 = 0 · no Extended MLD Cap subelement'));
                        capsDiv.appendChild(capRow('SDK patch',                  '0237-mtk-hostapd',      'var(--wm-muted)',    'add-support-for-emlsr-enablement-on-one-link · ML Control bit + subelement gated symmetrically'));

                        // tshark hint
                        capsDiv.appendChild(node('div', {
                            style: 'margin-top:10px;font-size:11px;color:var(--wm-ok);font-family:monospace;overflow-x:auto;white-space:nowrap;padding:6px 8px;background:var(--wm-ok-soft);border-radius:3px'
                        }, 'tshark -r cap.pcap -Y \'wlan.fc.type_subtype==8\' -T fields -e wlan.mle.mld_capa -e wlan_radio.frequency 2>/dev/null | sort -u'));

                        return capsDiv;
                    }, false)
                ));
            });
            return wrap;
        }, false)));
    }

    return el;
}

// ── RUNNING LOGS TAB ──────────────────────────────────────────────────────────

var STEERD_MODES = [
    { key: 'auto',    label: 'Auto',        desc: 'SNR-weighted algorithm' },
    { key: 'all_on',  label: 'All links ON', desc: 'All bands always active' },
    { key: '5g_only', label: '5G only',      desc: 'Force 5 GHz link' }
];

// Optional mlo-steerd daemon card — only rendered when the script, process or
// UCI config exists, so devices without mlo-steerd keep the log tab unchanged.
function renderSteerdCard(sd) {
    if (!sd) return null;
    if (!(sd.script_present || sd.running || sd.config_present)) return null;

    var running = !!sd.running;
    var body = node('div', { 'class': 'wm-steerd' });

    var row = node('div', { 'class': 'wm-steerd-row' });
    row.appendChild(sp('●', 'color:' + (running ? 'var(--wm-ok)' : 'var(--wm-faint)') + ';font-size:10px;flex-shrink:0'));
    row.appendChild(spClass('mlo-steerd:', 'wm-muted wm-steerd-name'));
    row.appendChild(spClass(running ? tfmt('running — PID %s', sd.pid) : 'stopped',
        running ? 'wm-success' : 'wm-faint'));

    if (sd.script_present || running) {
        var sbtn = node('button', {
            type: 'button',
            'class': 'wm-btn wm-btn-secondary wm-steerd-btn wm-steerd-btn-end'
        }, running ? 'Stop' : 'Start');
        sbtn.onclick = function() {
            var origLabel = running ? 'Stop' : 'Start';
            sbtn.disabled = true;
            sbtn.textContent = tr(running ? 'Stopping…' : 'Starting…');
            function fail(e) {
                sbtn.disabled = false;
                sbtn.textContent = tr(origLabel);
                sbtn.title = tr('Error: %s', humanError(e && e.message ? e.message : String(e || '')));
            }
            (running ? wizard.steerd_stop() : wizard.steerd_start()).then(function(res) {
                if (!res || !res.ok) {
                    sbtn.disabled = false;
                    sbtn.textContent = tr(origLabel);
                    sbtn.title = tr('Error: %s', humanError((res && res.error) || 'failed'));
                    return;
                }
                loadSteerd();
            }).catch(fail);
        };
        row.appendChild(sbtn);
    }
    if (!sd.script_present && !running) {
        row.appendChild(spClass('not installed on this device', 'wm-faint'));
        row.appendChild(spClass('— deploy /root/mlo-steerd.sh on the AP router', 'wm-faint wm-steerd-deploy'));
    }
    body.appendChild(row);

    if (sd.script_present) {
        var mode = sd.mode || 'auto';
        var mrow = node('div', { 'class': 'wm-steerd-row wm-steerd-mode-row' });
        mrow.appendChild(spClass('Steering mode:', 'wm-muted'));
        var mbtns = node('div', { 'class': 'wm-steerd-modes' });
        STEERD_MODES.forEach(function(m) {
            var active = mode === m.key;
            var mb = node('button', {
                type: 'button',
                title: m.desc,
                'class': 'wm-btn wm-steerd-btn ' + (active
                    ? 'wm-btn-primary wm-steerd-mode-active'
                    : 'wm-btn-secondary')
            }, m.label);
            if (!active) {
                mb.onclick = function() {
                    mb.disabled = true;
                    function fail(e) {
                        mb.disabled = false;
                        mb.title = tr('Error: %s', humanError(e && e.message ? e.message : String(e || '')));
                    }
                    wizard.steerd_set_mode(m.key).then(function(res) {
                        if (!res || !res.ok) {
                            mb.disabled = false;
                            mb.title = tr('Error: %s', humanError((res && res.error) || 'failed'));
                            return;
                        }
                        loadSteerd();
                    }).catch(fail);
                };
            }
            mbtns.appendChild(mb);
        });
        mrow.appendChild(mbtns);
        body.appendChild(mrow);
    }

    body.appendChild(spClass('Daemon log', 'wm-section-label'));
    if (!sd.log || !sd.log.length) {
        body.appendChild(spClass('No log — start the daemon or check /tmp/steerd.log on the router.', 'wm-faint'));
    } else {
        var box = node('div', { 'class': 'wm-log-box' });
        sd.log.forEach(function(line) { box.appendChild(node('div', {}, line)); });
        setTimeout(function() { box.scrollTop = box.scrollHeight; }, 0);
        body.appendChild(box);
    }

    return card(spClass('mlo-steerd', 'wm-card-title'), body);
}

var LOG_VIEW_MAX = 300;

function filterLogLines(lines, query) {
    var toks = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return lines;
    return lines.filter(function(line) {
        var low = line.toLowerCase();
        for (var i = 0; i < toks.length; i++) {
            if (low.indexOf(toks[i]) < 0) return false;
        }
        return true;
    });
}

function createLogViewer(text, filterKey, emptyText) {
    var input = inputField(_logFilters[filterKey] || '', 'Filter logs (space-separated keywords)');
    input.classList.add('wm-log-filter');
    var pre = node('pre', { 'class': 'wm-log-pre' });
    var status = sp('', 'font-size:11px;color:var(--wm-muted)');
    var raw = text == null ? '' : String(text);

    function renderView() {
        var lines = raw ? raw.replace(/\n+$/, '').split('\n') : [];
        var total = lines.length;
        if (!total) {
            pre.textContent = tr(emptyText || 'No log entries.');
            pre.classList.add('wm-log-empty');
            status.textContent = '';
            return;
        }
        pre.classList.remove('wm-log-empty');
        var q = input.value.trim();
        var matched = q ? filterLogLines(lines, q) : lines;
        if (!matched.length) {
            pre.textContent = tr('No matching log lines.');
            pre.classList.add('wm-log-empty');
            status.textContent = tfmt('No matches in %s lines', total);
            return;
        }
        var shown = matched.slice(-LOG_VIEW_MAX);
        pre.textContent = shown.join('\n');
        status.textContent = q
            ? tfmt('Showing %s of %s matching lines', shown.length, matched.length)
            : tfmt('Showing last %s of %s lines', shown.length, total);
    }

    input.addEventListener('input', function() {
        _logFilters[filterKey] = input.value;
        renderView();
    });
    renderView();

    return {
        input: input,
        pre: pre,
        status: status,
        setText: function(t) { raw = t == null ? '' : String(t); renderView(); },
        refresh: renderView
    };
}

function downloadTextFile(filename, text) {
    var blob = new Blob([text == null ? '' : String(text)], { type: 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
}

function renderLogs(diag) {
    var el = node('div', {});
    if (!diag) {
        el.appendChild(node('div', { style: 'color:var(--wm-muted);padding:20px 0' }, 'Loading diagnostics...'));
    } else {
        // ── System Logs ──────────────────────────────────────────────────────
        var logText = diag.logs != null ? String(diag.logs) : '';
        var sysViewer = createLogViewer(logText, 'sys', 'No log entries.');
        var dlBtn = btn('Download logs', null, function() { downloadTextFile('wifimgr-syslog.txt', logText); });
        dlBtn.style.cssText = 'font-size:11px;padding:2px 10px';
        var clearBtn = btnDanger('Clear logs', function() {
            if (clearBtn.disabled) return;
            clearBtn.disabled = true;
            clearBtn.style.opacity = '0.6';
            sysViewer.status.textContent = '';
            wizard.clear_logs().then(function(res) {
                clearBtn.disabled = false;
                clearBtn.style.opacity = '';
                if (!res || !res.ok) {
                    sysViewer.status.textContent = tfmt('Error: %s', humanError((res && res.error) || 'failed'));
                    return;
                }
                // Keep the log card and clear its contents immediately; refresh data in background.
                diag.logs = '';
                logText = '';
                sysViewer.setText('');
                sysViewer.status.textContent = tr('Logs cleared');
                loadDiag();
            }).catch(function(e) {
                clearBtn.disabled = false;
                clearBtn.style.opacity = '';
                sysViewer.status.textContent = tfmt('Error: %s', String(e));
            });
        });
        clearBtn.style.cssText = 'font-size:11px;padding:2px 10px';
        var sysToolbar = node('div', { 'class': 'wm-log-toolbar' },
            sysViewer.input, dlBtn, clearBtn, sysViewer.status);
        var sysBody = node('div', {}, sysToolbar, sysViewer.pre);
        el.appendChild(card(spClass('System Logs', 'wm-card-title'), sysBody));

    }

    var steerdCard = renderSteerdCard(_steerdData);
    if (steerdCard) el.appendChild(steerdCard);
    return el;
}

// ── TAB MANAGEMENT ────────────────────────────────────────────────────────────

// tabDefs replaced by static TAB_DEFS constant defined in module state section

function loadSteerd() {
    wizard.load_steerd().then(function(d) {
        _steerdData = d;
        if (_tab === 'logs') refreshTab('logs');
    }).catch(function() {});
}

function renderTab(id, data) {
    switch (id) {
        case 'networks':    return renderNetworks(data);
        case 'radios':      return renderRadios(data);
        case 'diagnostics': return renderDiagnostics(_diag);
        case 'logs':        return renderLogs(_diag);
    }
    return node('div', {});
}

function activateTab(id) {
    _tab = id;
    Object.keys(_tabNavBtns).forEach(function(k) {
        var active = k === id;
        _tabNavBtns[k].classList.toggle('wm-tab-active', active);
    });
    Object.keys(_tabContainers).forEach(function(k) {
        _tabContainers[k].style.display = k === id ? 'block' : 'none';
    });
    if ((id === 'diagnostics' || id === 'logs') && !_diag) loadDiag();
    if (id === 'logs') loadSteerd();
}

function refreshNav(data) {
    if (!TAB_DEFS.some(function(t) { return t.id === _tab; })) activateTab('networks');
}

function refreshTab(id) {
    var container = _tabContainers[id];
    if (!container) return;
    var newEl = renderTab(id, _data);
    while (container.firstChild) container.removeChild(container.firstChild);
    container.appendChild(newEl);
}

function refreshAll() {
    refreshNav(_data);
    Object.keys(_tabContainers).forEach(function(id) { refreshTab(id); });
}

function loadDiag() {
    if (_diagLoading) return;
    _diagLoading = true;
    var prevChannels = _diag && _diag.channels;
    var prevConnectivity = _diag && _diag.connectivity;
    // Channel interference/DFS and the connectivity test are manual-only: keep
    // previously collected data and never run them automatically when opening
    // diagnostics or polling, so the diagnostics view loads faster.
    wizard.load_diag({ channels: false, connectivity: false }).then(function(d) {
        _diagLoading = false;
        if (!d.channels)
            d.channels = prevChannels || (_diag && _diag.channels) || null;
        if (!d.connectivity)
            d.connectivity = prevConnectivity || (_diag && _diag.connectivity) || null;
        _diag  = d;
        _diagTs = Date.now();
        var ae = document.activeElement;
        var editing = !!(ae && _pageEl && _pageEl.contains(ae) &&
            /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName));
        if (!editing) {
            refreshTab('diagnostics');
            refreshTab('logs');
        }
    }).catch(function() { _diagLoading = false; });
}

// ── MAIN VIEW ─────────────────────────────────────────────────────────────────

return view.extend({
    load: function() {
        return wizard.load_all();
    },

    render: function(data) {
        _data            = data;
        _diag            = null;
        _diagTs          = 0;
        _steerdData      = null;
        _negTtlmCache    = {};
        _updateStatus    = null;
        _luciUpdate      = { checked: false, latest: null, busy: false, status: '', installed: null, versionLoaded: false, versionLoading: false };
        _netExpandState  = {};
        _lastFormTouch   = 0;
        _pendingTxMode   = null;
        _pendingCountry  = null;
        _globalApplying  = false;
        _signalHistory   = {};
        _utilHistory     = {};
        _tpBufs          = {};
        _rssiMloBufs     = {};
        _channelListCache = {};
        _tabContainers   = {};
        _tabNavBtns      = {};
        _tab             = 'networks';
        _clientUi        = { q: '', ssid: '', radio: '', sort: 'signal-desc' };
        _clientRatePrev  = {};
        _clientRates     = {};
        _logFilters      = { sys: '' };
        _pageEl          = null;
        _diagLoading     = false;
        applyClientRates(data.clients || []);
        loadInstalledVersion();

        _onApplied = function() {
            _lastFormTouch = 0;
            wizard.load_all().then(function(d) {
                _data = d;
                applyClientRates(d.clients || []);
                refreshAll();
            }).catch(function() {});
        };

        if (!_formTouchBound) {
            _formTouchBound = true;
            function isClientFilterEvent(e) {
                var t = e && e.target;
                return !!(t && t.closest && t.closest('.wm-client-filters'));
            }
            document.addEventListener('change', function(e) {
                if (isClientFilterEvent(e)) return;
                _lastFormTouch = Date.now();
            }, true);
            document.addEventListener('input', function(e) {
                if (isClientFilterEvent(e)) return;
                _lastFormTouch = Date.now();
            }, true);
        }

        theme.start();
        if (!document.getElementById('wm-ui-css')) {
            document.head.appendChild(E('link', {
                id: 'wm-ui-css',
                rel: 'stylesheet',
                type: 'text/css',
                href: L.resource('wifimgr/ui.css')
            }));
        }

        // ── Collapsible status header ──
        var statusVals = {};
        var statusCaption = node('span', { 'class': 'wm-muted' });

        function makeStatusRow(label, key) {
            var v = node('span', { 'class': 'wm-metric-value' }, '—');
            statusVals[key] = v;
            return node('div', { 'class': 'wm-metric' },
                node('span', { 'class': 'wm-metric-label' }, tr(label)), v);
        }

        var statusBody = node('div', { 'class': 'wm-status-body wm-metric-grid' },
            makeStatusRow('Networks', 'networks'),
            makeStatusRow('Clients', 'clients'),
            makeStatusRow('Radios', 'radios'),
            makeStatusRow('Country code', 'country'));

        var statusDetails = node('details', { 'class': 'wm-status-details' },
            node('summary', { 'class': 'wm-status-summary' },
                node('div', { 'class': 'wm-status-summary-main' },
                    node('span', { 'class': 'wm-status-caption' }, 'WiFi Manager'),
                    node('span', { 'class': 'wm-version-label', style: 'color:var(--wm-faint);font-size:11px' },
                        'v' + currentWifimgrVersion()),
                    statusCaption
                ),
                chevronEl('wm-status-chevron')));
        statusDetails.appendChild(statusBody);

        function updateStatus(d) {
            d = d || {};
            var ifaces  = d.ifaces  || [];
            var mlds    = d.mlds    || [];
            var clients = d.clients || [];
            var radios  = d.radios  || [];
            var nNet    = ifaces.filter(function(i) { return !i.mlo; }).length + mlds.length;
            var nCli    = clients.length;
            var nRadio  = radios.length;
            var nUp     = radios.filter(function(r) { return r.up; }).length;
            var country = radios.length ? (radios[0].country || '—') : '—';
            statusCaption.textContent = tfmt('%s networks · %s clients · %s radios up', nNet, nCli, nUp);
            if (statusVals.networks) statusVals.networks.textContent = String(nNet);
            if (statusVals.clients)  statusVals.clients.textContent  = String(nCli);
            if (statusVals.radios)   statusVals.radios.textContent   = nUp + ' / ' + nRadio;
            if (statusVals.country)  statusVals.country.textContent  = country;
        }
        _updateStatus = updateStatus;
        updateStatus(data);

        var narrowMq = window.matchMedia ? window.matchMedia('(max-width: 600px)') : null;
        function syncStatusOpen() { statusDetails.open = !(narrowMq && narrowMq.matches); }
        syncStatusOpen();
        if (narrowMq) {
            if (narrowMq.addEventListener) narrowMq.addEventListener('change', syncStatusOpen);
            else if (narrowMq.addListener) narrowMq.addListener(syncStatusOpen);
        }

        // ── Tab nav ──
        var tabNav = node('div', { 'class': 'wm-tabs' });
        TAB_DEFS.forEach(function(t) {
            var tb = node('button', { type: 'button', 'class': 'wm-tab' }, t.label);
            tb.onclick = function() { activateTab(t.id); };
            _tabNavBtns[t.id] = tb;
            tabNav.appendChild(tb);
        });

        // ── Tab content ──
        var content = node('div', {});
        TAB_DEFS.forEach(function(t) {
            var container = node('div', { style: 'display:none' });
            container.appendChild(renderTab(t.id, data));
            _tabContainers[t.id] = container;
            content.appendChild(container);
        });

        activateTab('networks');

        // ── Page ──
        var page = node('div', { 'class': 'wm-page' },
            statusDetails, tabNav, content);
        _pageEl = page;

        // ── Poll ──
        poll.add(function() {
            return wizard.load_all().then(function(d) {
                _data = d;
                applyClientRates(d.clients || []);
                if (_updateStatus) _updateStatus(d);
                (d.radios || []).forEach(function(r) {
                    if (r.up) utilHistPush(r.id, r.chan_util != null ? Math.min(r.chan_util, 100) : null);
                });
                var ae = document.activeElement;
                var focusEditing = !!(ae && page.contains(ae) &&
                    /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName));
                var editing = focusEditing || (_tab === 'networks' &&
                    Object.keys(_netExpandState).some(function(k) { return _netExpandState[k].editMode; })) ||
                    (_tab === 'radios' && _globalApplying) ||
                    (Date.now() - _lastFormTouch < 15000);
                if (!editing) refreshTab(_tab);
                if ((_tab === 'diagnostics' || _tab === 'logs') && (_diagTs === 0 || Date.now() - _diagTs > 90000)) loadDiag();
                if (_tab === 'logs') loadSteerd();
            }).catch(function() {});
        }, 10);

        return page;
    },

    handleSave:        null,
    handleSaveApply:   null,
    handleReset:       null
});
