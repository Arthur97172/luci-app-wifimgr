// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Arthur97172 <Arthur97172@users.noreply.github.com>

'use strict';
'require baseclass';
'require wifimgr/layer3 as layer3';

// Link Policy tab — MLO link steering daemon control + status.
// Renders standalone; receives (steerdData, mainData, onRefresh) from index.js.
// All daemon actions go through layer3; no direct shell calls here.

// ── I18N HELPERS ─────────────────────────────────────────────────────────────

function tr(s) {
    if (typeof s !== 'string') return s;
    if (typeof window === 'undefined' || !window.TR || typeof window._ !== 'function') return s;
    var x = window._(s);
    return (typeof x === 'string' && x !== '' && x !== s) ? x : s;
}

function tfmt(s) {
    var args = Array.prototype.slice.call(arguments, 1);
    var out = tr(s);
    var i = 0;
    return out.replace(/%s/g, function() {
        return i < args.length ? String(args[i++]) : '%s';
    });
}

// ── DOM HELPERS (local, mirrors index.js conventions) ────────────────────────

function el(tag, attrs) {
    var a = attrs || {};
    // Translate UI strings automatically; dynamic data (SSIDs/MACs) falls through unchanged.
    if (a.title) a.title = tr(a.title);
    if (a.placeholder) a.placeholder = tr(a.placeholder);
    if (a['aria-label']) a['aria-label'] = tr(a['aria-label']);
    var e = E(tag, a);
    for (var i = 2; i < arguments.length; i++) {
        var c = arguments[i];
        if (c == null) continue;
        e.appendChild(typeof c === 'string' ? document.createTextNode(tr(c)) : c);
    }
    return e;
}

function sp(text, cls) {
    return el('span', { 'class': cls || '' }, text);
}

// ── BAND HELPERS ─────────────────────────────────────────────────────────────

var LINK_BANDS = { 0: '2.4G', 1: '5G', 2: '6G' };
var LINK_CLASS = { 0: 'wm-band-2g', 1: 'wm-band-5g', 2: 'wm-band-6g' };

function bandBadge(link_id) {
    return el('span', {
        'class': 'wm-band-pill ' + (LINK_CLASS[link_id] || 'wm-band-other')
    }, LINK_BANDS[link_id] || ('L' + link_id));
}

// Convert bitmask of link IDs to display string, e.g. 0x7 → "2.4G+5G+6G"
function bitmaskToLinks(mask) {
    var parts = [];
    for (var i = 0; i < 3; i++) {
        if (mask & (1 << i)) parts.push(LINK_BANDS[i] || ('L' + i));
    }
    return parts.length ? parts.join('+') : '—';
}

// ── RENDER ───────────────────────────────────────────────────────────────────

function render(sd, data, onRefresh) {
    var wrap = el('div', { 'class': 'wm-linkpolicy' });

    // Header
    wrap.appendChild(el('div', { 'class': 'wm-panel' },
        sp('Link Policy', 'wm-linkpolicy-title'),
        sp('— dynamic MLO link steering + Neg-TTLM', 'wm-hint wm-linkpolicy-sub')
    ));

    // ── Daemon control ────────────────────────────────────────────────────────
    wrap.appendChild(renderDaemonRow(sd, onRefresh));

    // ── Steering override ─────────────────────────────────────────────────────
    if (sd && sd.script_present) {
        wrap.appendChild(renderOverrideRow(sd, onRefresh));
    }

    // ── Noise floor table (only when data is available) ───────────────────────
    if (sd && sd.noise && Object.keys(sd.noise).length > 0) {
        wrap.appendChild(renderNoiseTable(sd.noise));
    }

    // ── MLO clients table ─────────────────────────────────────────────────────
    var mloClients = ((data && data.clients) || []).filter(function(c) { return c.is_mld; });
    wrap.appendChild(renderClientsTable(mloClients, sd ? (sd.neg_ttlm || {}) : {}));

    // ── Log ───────────────────────────────────────────────────────────────────
    wrap.appendChild(renderLog(sd));

    return wrap;
}

function renderDaemonRow(sd, onRefresh) {
    var d = el('div', { 'class': 'wm-panel wm-linkpolicy-row' });

    if (!sd) {
        d.appendChild(sp('Loading…', 'wm-faint'));
        return d;
    }

    if (!sd.script_present) {
        d.appendChild(el('span', { 'class': 'wm-status-dot wm-status-dot-off' }));
        d.appendChild(sp('mlo-steerd:', 'wm-muted wm-linkpolicy-name'));
        d.appendChild(sp('not installed on this device', 'wm-faint'));
        d.appendChild(sp('— deploy /root/mlo-steerd.sh on the AP router', 'wm-faint wm-linkpolicy-deploy'));
        return d;
    }

    var running = sd.running;

    // Status dot
    d.appendChild(el('span', {
        'class': 'wm-status-dot ' + (running ? 'wm-status-dot-on' : 'wm-status-dot-off')
    }));

    d.appendChild(sp('mlo-steerd:', 'wm-muted wm-linkpolicy-name'));
    d.appendChild(sp(
        running ? tfmt('running — PID %s', sd.pid) : 'stopped',
        running ? 'wm-success' : 'wm-faint'
    ));

    // Start / Stop button
    var btn = el('button', {
        'class': 'wm-btn wm-btn-secondary wm-linkpolicy-btn-end'
    }, running ? 'Stop' : 'Start');
    btn.onclick = function() {
        btn.disabled = true;
        btn.textContent = running ? tr('Stopping…') : tr('Starting…');
        (running ? layer3.steerd_stop() : layer3.steerd_start()).then(function() {
            if (onRefresh) onRefresh();
        });
    };
    d.appendChild(btn);

    return d;
}

// ── STEERING OVERRIDE ─────────────────────────────────────────────────────────

function renderOverrideRow(sd, onRefresh) {
    var mode = (sd && sd.mode) || 'auto';

    var wrap = el('div', { 'class': 'wm-panel wm-linkpolicy-row wm-linkpolicy-wrap' });

    wrap.appendChild(sp('Steering mode:', 'wm-muted wm-linkpolicy-label'));

    var MODES = [
        { key: 'auto',    label: 'Auto',         desc: 'SNR-weighted algorithm' },
        { key: 'all_on',  label: 'All links ON',  desc: 'All bands always active' },
        { key: '5g_only', label: '5G only',       desc: 'Force 5 GHz link' }
    ];

    var btnWrap = el('div', { 'class': 'wm-linkpolicy-modes' });

    MODES.forEach(function(m) {
        var active = mode === m.key;
        var btn = el('button', {
            title: m.desc,
            'class': 'wm-btn wm-btn-small ' + (active ? 'wm-btn-primary wm-linkpolicy-mode-active' : 'wm-btn-secondary')
        }, m.label);

        if (!active) {
            btn.onclick = function() {
                btn.disabled = true;
                layer3.steerd_set_mode(m.key).then(function() {
                    if (onRefresh) onRefresh();
                });
            };
        }

        btnWrap.appendChild(btn);
    });

    wrap.appendChild(btnWrap);
    return wrap;
}

// ── NOISE FLOOR TABLE ─────────────────────────────────────────────────────────

function renderNoiseTable(noise) {
    var wrap = el('div', { 'class': 'wm-linkpolicy-section' });
    wrap.appendChild(sp('Link Status', 'wm-section-label'));

    // Band frequency ranges: link_id → { min, max } MHz
    var BAND_FREQS = [
        { id: 0, min: 2400, max: 2500 },
        { id: 1, min: 5000, max: 6000 },
        { id: 2, min: 6000, max: 7300 }
    ];

    var tbl = el('table', { 'class': 'wm-linkpolicy-table' });
    tbl.appendChild(el('tr', {},
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Band'),
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Freq'),
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Noise floor')
    ));

    var anyRow = false;
    BAND_FREQS.forEach(function(band) {
        var freqs = Object.keys(noise).map(Number).filter(function(f) {
            return f >= band.min && f < band.max;
        });
        if (!freqs.length) return;
        anyRow = true;
        var freq = freqs[0];
        var noiseVal = noise[freq];
        tbl.appendChild(el('tr', {},
            el('td', { 'class': 'wm-linkpolicy-td' }, bandBadge(band.id)),
            el('td', { 'class': 'wm-linkpolicy-td wm-linkpolicy-mono' }, freq + ' MHz'),
            el('td', { 'class': 'wm-linkpolicy-td' }, noiseVal + ' dBm')
        ));
    });

    if (!anyRow) return el('div', {});

    wrap.appendChild(el('div', { 'class': 'wm-table-wrap' }, tbl));
    return wrap;
}

// ── MLO CLIENTS TABLE ─────────────────────────────────────────────────────────

function renderClientsTable(clients, neg_ttlm) {
    var wrap = el('div', { 'class': 'wm-linkpolicy-section' });

    wrap.appendChild(sp('MLO Clients', 'wm-section-label'));

    if (!clients.length) {
        wrap.appendChild(sp('No MLO clients connected.', 'wm-faint'));
        return wrap;
    }

    var tbl = el('table', { 'class': 'wm-linkpolicy-table wm-linkpolicy-table-full' });

    // Header
    tbl.appendChild(el('tr', {},
        el('td', { 'class': 'wm-linkpolicy-th' }, 'MAC'),
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Type'),
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Sim. links'),
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Active / Total links'),
        el('td', { 'class': 'wm-linkpolicy-th' }, 'Signal')
    ));

    clients.forEach(function(c) {
        var msl = c.max_simul_links;
        var isMLMR = msl != null && msl > 1;
        var type  = msl == null ? '?' : (isMLMR ? 'MLMR' : 'EMLSR');
        var typeCls = isMLMR ? 'wm-success' : 'wm-muted';
        var activeLinks = (c.links || []).filter(function(l) {
            return l.signal != null && l.signal !== 0;
        }).length;
        var totalLinks = (c.links || []).length;
        var sig = (c.signal != null && c.signal !== 0) ? (String(c.signal) + ' dBm') : '—';

        tbl.appendChild(el('tr', { 'class': 'wm-linkpolicy-tr' },
            el('td', { 'class': 'wm-linkpolicy-td wm-linkpolicy-mono' }, c.mac),
            el('td', { 'class': 'wm-linkpolicy-td ' + typeCls + ' wm-linkpolicy-strong' }, type),
            el('td', { 'class': 'wm-linkpolicy-td wm-muted' }, msl != null ? String(msl) : '—'),
            el('td', { 'class': 'wm-linkpolicy-td wm-muted' }, activeLinks + ' / ' + totalLinks),
            el('td', { 'class': 'wm-linkpolicy-td wm-muted' }, sig)
        ));

        // Per-link detail row
        if (totalLinks > 0) {
            tbl.appendChild(el('tr', { 'class': 'wm-linkpolicy-tr' },
                el('td', { colspan: '5', 'class': 'wm-linkpolicy-detail' },
                    renderLinkDetail(c.links)
                )
            ));
        }

        // Neg-TTLM row for MLMR clients
        var ttlm = isMLMR && neg_ttlm ? neg_ttlm[c.mac] : null;
        if (ttlm) {
            var ttlmEl = renderNegTtlm(ttlm);
            if (ttlmEl) {
                tbl.appendChild(el('tr', { 'class': 'wm-linkpolicy-tr' },
                    el('td', { colspan: '5', 'class': 'wm-linkpolicy-detail' }, ttlmEl)
                ));
            }
        }
    });

    wrap.appendChild(el('div', { 'class': 'wm-table-wrap' }, tbl));
    return wrap;
}

function renderLinkDetail(links) {
    var wrap = el('div', { 'class': 'wm-linkpolicy-links' });
    links.forEach(function(l) {
        var active = l.signal && l.signal !== 0;
        var sig = active ? (String(l.signal) + ' dBm') : 'idle';
        var row = el('span', { 'class': 'wm-linkpolicy-link' });
        row.appendChild(bandBadge(l.link_id));
        row.appendChild(sp(sig, 'wm-linkpolicy-link-sig ' + (active ? '' : 'wm-faint')));
        wrap.appendChild(row);
    });
    return wrap;
}

// ── NEG-TTLM TID TABLE ────────────────────────────────────────────────────────

function renderNegTtlm(ttlm) {
    if (!ttlm || !ttlm.active || !ttlm.tids || !ttlm.tids.length) {
        // Show "inactive" hint when we got a response but no mapping active
        if (ttlm && ttlm.active === false) {
            return sp('Neg-TTLM inactive', 'wm-faint wm-linkpolicy-italic');
        }
        return null;
    }

    // Group TIDs by Access Category
    var AC_GROUPS = [
        { label: 'Background', short: 'BK', tids: [1, 2] },
        { label: 'Best Effort', short: 'BE', tids: [0, 3] },
        { label: 'Video',       short: 'VI', tids: [4, 5] },
        { label: 'Voice',       short: 'VO', tids: [6, 7] }
    ];

    var tidMap = {};
    ttlm.tids.forEach(function(t) { tidMap[t.tid] = t; });

    var wrap = el('div', { 'class': 'wm-linkpolicy-ttlm' });
    wrap.appendChild(sp('Neg-TTLM', 'wm-linkpolicy-ttlm-title'));

    var tbl = el('table', { 'class': 'wm-linkpolicy-table wm-linkpolicy-ttlm-table' });
    tbl.appendChild(el('tr', {},
        el('td', { 'class': 'wm-linkpolicy-ttlm-th' }, 'AC'),
        el('td', { 'class': 'wm-linkpolicy-ttlm-th' }, 'Uplink'),
        el('td', { 'class': 'wm-linkpolicy-ttlm-th' }, 'Downlink')
    ));

    AC_GROUPS.forEach(function(ac) {
        var t = tidMap[ac.tids[0]];
        if (!t) return;
        var ul = bitmaskToLinks(t.uplink);
        var dl = bitmaskToLinks(t.downlink);
        // Check if all TIDs in this group agree (use first as representative)
        tbl.appendChild(el('tr', {},
            el('td', { 'class': 'wm-linkpolicy-td' },
                el('span', { 'class': 'wm-linkpolicy-ac' }, ac.short)
            ),
            el('td', { 'class': 'wm-linkpolicy-td wm-linkpolicy-mono wm-linkpolicy-ttlm-val' }, ul),
            el('td', { 'class': 'wm-linkpolicy-td wm-linkpolicy-mono wm-linkpolicy-ttlm-val' }, dl)
        ));
    });

    wrap.appendChild(tbl);
    return wrap;
}

// ── LOG ───────────────────────────────────────────────────────────────────────

function renderLog(sd) {
    var wrap = el('div', { 'class': 'wm-linkpolicy-section' });
    wrap.appendChild(sp('Daemon log', 'wm-section-label'));

    if (!sd) {
        wrap.appendChild(sp('Loading…', 'wm-faint'));
        return wrap;
    }

    if (!sd.log || !sd.log.length) {
        wrap.appendChild(sp(
            'No log — start the daemon or check /tmp/steerd.log on the router.',
            'wm-faint'
        ));
        return wrap;
    }

    var box = el('div', { 'class': 'wm-log-box' });
    sd.log.forEach(function(line) { box.appendChild(el('div', {}, line)); });

    // Auto-scroll to bottom
    setTimeout(function() { box.scrollTop = box.scrollHeight; }, 0);

    wrap.appendChild(box);
    return wrap;
}

// ── MODULE EXPORT ─────────────────────────────────────────────────────────────

return baseclass.extend({ render: render });
