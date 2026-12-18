/**
 * Cadence — Settings drawer (#cad_settings) and full-screen mobile overlay (#cad_overlay).
 * Follows phone-safe WebKit rules, One Visual System, and One Label per Intent.
 */

import {
    TOGGLE_DEFS,
    BEAT_MODES,
    STANDARD_TAGS,
    INHERIT,
    composeZoneA,
    composeZoneC,
    exportConfigBundle,
    importConfigBundle,
    sanitizeBotEntry,
    sanitizeChatMeta,
} from './lib.js';
import { PROVIDER_SAMPLING, buildProviderPreset } from './prompts.js';
import { LAUNCH_SIZE } from './launcher.js';

const SETTINGS_ID = 'cad_settings';
const OVERLAY_ID = 'cad_overlay';

/** @type {any} */
let H = null;

let openedAt = 0;
let activeTab = 'rhythm';
let activeScope = 'chat'; // 'chat' | 'bot' | 'global'
let showPromptPreview = false;

const esc = s => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function initUI(host) {
    H = host;
    activeTab = host.getSettings().lastTab || 'rhythm';
}

// ───────────────────────── file download helper ─────────────────────────

function downloadJson(fileName, dataObj) {
    const blob = new Blob([JSON.stringify(dataObj, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───────────────────────── Settings Drawer (#cad_settings) ─────────────────────────

function renderSelectOptions(def, { includeInherit = false, inheritedLabel = '' } = {}) {
    const items = [];
    if (includeInherit) {
        const suffix = inheritedLabel ? ` (${inheritedLabel})` : '';
        // Keep option text compact for WebKit; detailed source is shown in hint/pill
        items.push(`<option value="${INHERIT}">ตามชั้นบน${suffix.length <= 12 ? esc(suffix) : ''}</option>`);
    }
    for (const opt of def.options) {
        items.push(`<option value="${esc(opt.value)}">${esc(opt.label)}</option>`);
    }
    return items.join('');
}

function optionLabel(key, value) {
    const def = TOGGLE_DEFS.find(d => d.key === key);
    if (!def) return String(value ?? '');
    return def.options.find(o => o.value === value)?.label || String(value ?? '');
}

export function mountSettings() {
    const container = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!container || document.getElementById(SETTINGS_ID)) return;

    const root = document.createElement('div');
    root.id = SETTINGS_ID;
    root.className = 'cad-settings';

    const presetOptions = Object.entries(PROVIDER_SAMPLING)
        .map(([id, cfg]) => `<option value="${esc(id)}">${esc(cfg.label)}</option>`)
        .join('');

    const globalRowsHtml = TOGGLE_DEFS.map(def => `
        <div class="cad-field">
            <div class="cad-row">
                <label class="cad-label" for="cad_set_${esc(def.key)}">${esc(def.label)}</label>
                <select id="cad_set_${esc(def.key)}" class="text_pole cad-select" data-cad-global="${esc(def.key)}">
                    ${renderSelectOptions(def)}
                </select>
            </div>
            <small class="cad-hint">${esc(def.hint)}</small>
        </div>
    `).join('');

    root.innerHTML = `
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b><i class="fa-solid fa-wave-square"></i> Cadence</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="cad-body">
                    <div class="cad-status-card" id="cad_drawer_status"></div>

                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_open_panel_btn">
                            <i class="fa-solid fa-sliders"></i> เปิดแผง Cadence
                        </button>
                    </div>

                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_enabled">
                        <span>เปิดใช้งาน Cadence (Type A)</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_thinking">
                        <span>Thinking Hygiene (คิดเป็นอังกฤษย่อ)</span>
                    </label>

                    <div class="cad-section-title">ค่าฐานทั้งหมด (Global)</div>
                    <div class="cad-stack">${globalRowsHtml}</div>

                    <div class="cad-section-title">ปุ่มลอยบนจอ</div>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_launcher">
                        <span>แสดงปุ่มลอย Beat Mode</span>
                    </label>
                    <div class="cad-row">
                        <label class="cad-label" for="cad_set_lsize">ขนาดปุ่มลอย</label>
                        <input type="number" id="cad_set_lsize" class="text_pole cad-input" min="${LAUNCH_SIZE.min}" max="${LAUNCH_SIZE.max}" step="2">
                    </div>
                    <div class="cad-row">
                        <label class="cad-label" for="cad_set_lshape">รูปทรงปุ่มลอย</label>
                        <select id="cad_set_lshape" class="text_pole cad-select">
                            <option value="circle">วงกลม</option>
                            <option value="rounded">สี่เหลี่ยมมน</option>
                            <option value="square">สี่เหลี่ยม</option>
                            <option value="drop">หยดน้ำติดขอบ</option>
                        </select>
                    </div>
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn" id="cad_reset_pos_btn">
                            <i class="fa-solid fa-arrows-to-dot"></i> รีเซ็ตตำแหน่ง
                        </button>
                    </div>

                    <div class="cad-section-title">ไฟล์พรีเซต Thin-Core</div>
                    <div class="cad-row">
                        <label class="cad-label" for="cad_preset_pick">รุ่นสำหรับค่าย</label>
                        <select id="cad_preset_pick" class="text_pole cad-select">${presetOptions}</select>
                    </div>
                    <small class="cad-hint">ส่งออก JSON แล้วนำเข้าที่ Chat Completion Presets (ใช้คู่ Preset Formatting ได้)</small>
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn" id="cad_export_preset_btn">
                            <i class="fa-solid fa-file-export"></i> ส่งออก
                        </button>
                    </div>

                    <div class="cad-section-title">สำรองการตั้งค่า</div>
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn" id="cad_export_cfg_btn">
                            <i class="fa-solid fa-download"></i> ส่งออก
                        </button>
                        <button type="button" class="menu_button cad-btn" id="cad_import_cfg_btn">
                            <i class="fa-solid fa-upload"></i> นำเข้า
                        </button>
                        <input type="file" id="cad_import_file" accept="application/json,.json" hidden>
                    </div>

                    <div class="cad-section-title">ระบบและตรวจปัญหา</div>
                    <small class="cad-hint" id="cad_version_line">กำลังรัน v${esc(H.version)}</small>
                    <div class="cad-actions-row" id="cad_diag_host">
                        <button type="button" class="menu_button cad-btn" id="cad_reload_btn">
                            <i class="fa-solid fa-rotate"></i> อัปเดตล่าสุด
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;

    container.appendChild(root);

    // Mount shared on-screen diagnostics button right into the drawer
    const diagHost = root.querySelector('#cad_diag_host');
    H.diagnostics?.mount(diagHost, diagHost);

    // Wire drawer events
    root.querySelector('#cad_open_panel_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openOverlay();
    });

    root.querySelector('#cad_set_enabled')?.addEventListener('change', e => {
        H.getSettings().enabled = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_thinking')?.addEventListener('change', e => {
        H.getSettings().thinkingHygiene = Boolean(e.target.checked);
        H.saveSettings();
        refreshUI();
    });

    root.querySelectorAll('[data-cad-global]').forEach(sel => {
        sel.addEventListener('change', e => {
            const key = e.target.getAttribute('data-cad-global');
            H.getSettings().global[key] = e.target.value;
            H.saveSettings();
            refreshUI();
        });
    });

    root.querySelector('#cad_set_launcher')?.addEventListener('change', e => {
        H.getSettings().launcher = Boolean(e.target.checked);
        H.saveSettings();
        H.renderLauncher();
    });

    root.querySelector('#cad_set_lsize')?.addEventListener('change', e => {
        const v = Math.min(LAUNCH_SIZE.max, Math.max(LAUNCH_SIZE.min, Math.round(Number(e.target.value) || LAUNCH_SIZE.def)));
        e.target.value = String(v);
        H.getSettings().launcherSize = v;
        H.saveSettings();
        H.renderLauncher();
    });

    root.querySelector('#cad_set_lshape')?.addEventListener('change', e => {
        H.getSettings().launcherShape = e.target.value;
        H.saveSettings();
        H.renderLauncher();
    });

    root.querySelector('#cad_reset_pos_btn')?.addEventListener('click', e => {
        e.preventDefault();
        H.resetLauncherPos();
        refreshSettingsDrawer();
        globalThis.toastr?.info('รีเซ็ตตำแหน่งปุ่มลอยแล้ว', 'Cadence', { timeOut: 1800 });
    });

    root.querySelector('#cad_export_preset_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const pick = root.querySelector('#cad_preset_pick')?.value || 'core';
        const cfg = PROVIDER_SAMPLING[pick] || PROVIDER_SAMPLING.core;
        downloadJson(cfg.fileName, buildProviderPreset(pick));
        globalThis.toastr?.success(`ส่งออก ${cfg.fileName} แล้ว`, 'Cadence', { timeOut: 2200 });
    });

    root.querySelector('#cad_export_cfg_btn')?.addEventListener('click', e => {
        e.preventDefault();
        downloadJson(`cadence-settings-v${H.version}.json`, exportConfigBundle(H.getSettings()));
        globalThis.toastr?.success('ส่งออกการตั้งค่า Cadence แล้ว', 'Cadence', { timeOut: 2000 });
    });

    const fileInput = root.querySelector('#cad_import_file');
    root.querySelector('#cad_import_cfg_btn')?.addEventListener('click', e => {
        e.preventDefault();
        fileInput?.click();
    });
    fileInput?.addEventListener('change', async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = importConfigBundle(text);
            const s = H.getSettings();
            Object.assign(s, parsed);
            H.saveSettings();
            H.renderLauncher();
            refreshUI();
            globalThis.toastr?.success('นำเข้าการตั้งค่า Cadence แล้ว', 'Cadence', { timeOut: 2200 });
        } catch (err) {
            globalThis.toastr?.error(`นำเข้าไม่สำเร็จ: ${err?.message || err}`, 'Cadence', { timeOut: 5000 });
        }
    });

    root.querySelector('#cad_reload_btn')?.addEventListener('click', e => {
        e.preventDefault();
        H.reloadWithFreshFiles();
    });

    refreshSettingsDrawer();
}

export function refreshSettingsDrawer() {
    const root = document.getElementById(SETTINGS_ID);
    if (!root || !H) return;

    const { s, resolved, modelName, beatMode } = H.getCurrentResolved();
    const trace = H.getLastTrace();

    const setChecked = (id, v) => { const el = root.querySelector(id); if (el) el.checked = Boolean(v); };
    const setVal = (id, v) => { const el = root.querySelector(id); if (el) el.value = String(v ?? ''); };

    setChecked('#cad_set_enabled', s.enabled);
    setChecked('#cad_set_thinking', s.thinkingHygiene);
    setChecked('#cad_set_launcher', s.launcher);
    setVal('#cad_set_lsize', s.launcherSize);
    setVal('#cad_set_lshape', s.launcherShape);

    for (const def of TOGGLE_DEFS) {
        setVal(`#cad_set_${def.key}`, s.global[def.key]);
    }

    const statusEl = root.querySelector('#cad_drawer_status');
    if (statusEl) {
        const badgeClass = trace.status === 'applied'
            ? 'cad-pill-ok'
            : (trace.status === 'yielded' || !s.enabled ? 'cad-pill-warn' : 'cad-pill-muted');
        const statusText = !s.enabled
            ? 'ปิดใช้งาน'
            : trace.status === 'applied'
                ? 'ทำงานกับ Thin-Core'
                : trace.status === 'yielded'
                    ? 'หลบทางอัตโนมัติ'
                    : 'พร้อมทำงาน';
        const adapterText = resolved.effective.activeAdapter
            ? `${resolved.effective.activeAdapter.toUpperCase()}${resolved.effective.useFlashPatch ? ' + Flash' : ''}`
            : 'ปิด Adapter';
        const beatDef = BEAT_MODES.find(m => m.id === beatMode) || BEAT_MODES[0];

        statusEl.innerHTML = `
            <div class="cad-status-top">
                <span class="cad-pill ${badgeClass}">${esc(statusText)}</span>
                <span class="cad-pill cad-pill-muted">${esc(beatDef.label)}</span>
            </div>
            <div class="cad-status-meta">
                <span>โมเดล: <b>${esc(modelName || 'ยังไม่เชื่อมต่อ')}</b></span>
                <span>Adapter: <b>${esc(adapterText)}</b> · เกราะไทย: <b>${esc(optionLabel('thaiGuard', resolved.effective.activeThaiGuard))}</b></span>
            </div>
            <div class="cad-status-note">${esc(trace.reason)}</div>
        `;
    }
}

// ───────────────────────── Full-Screen Mobile Overlay (#cad_overlay) ─────────────────────────

function ensureOverlayElement() {
    let ov = document.getElementById(OVERLAY_ID);
    if (ov) return ov;

    ov = document.createElement('div');
    ov.id = OVERLAY_ID;
    ov.className = 'cad-overlay cad-hidden';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Cadence');
    ov.innerHTML = `
        <div class="cad-backdrop" data-cad-backdrop></div>
        <div class="cad-sheet">
            <header class="cad-header">
                <div class="cad-title-wrap">
                    <i class="fa-solid fa-wave-square cad-brand-icon" aria-hidden="true"></i>
                    <div class="cad-title-col">
                        <div class="cad-title">Cadence</div>
                        <div class="cad-subtitle" id="cad_ov_sub"></div>
                    </div>
                </div>
                <button type="button" class="cad-icon-btn" id="cad_close_btn" aria-label="ปิด">
                    <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                    <span>ปิด</span>
                </button>
            </header>

            <section class="cad-beat-bar" id="cad_beat_bar" aria-label="Beat Mode"></section>

            <section class="cad-scope-bar" id="cad_scope_bar" aria-label="ขอบเขตการตั้งค่า"></section>

            <main class="cad-content" id="cad_ov_body"></main>

            <nav class="cad-tabs" id="cad_ov_tabs" aria-label="แถบเมนู">
                <button type="button" class="cad-tab" data-cad-tab="rhythm">
                    <i class="fa-solid fa-sliders" aria-hidden="true"></i>
                    <span>จังหวะ</span>
                </button>
                <button type="button" class="cad-tab" data-cad-tab="world">
                    <i class="fa-solid fa-compass" aria-hidden="true"></i>
                    <span>โลกและปม</span>
                </button>
                <button type="button" class="cad-tab" data-cad-tab="hud">
                    <i class="fa-solid fa-gauge" aria-hidden="true"></i>
                    <span>HUD</span>
                </button>
            </nav>
        </div>
    `;

    // Passive touchstart ensures iOS Safari triggers :active press feedback
    ov.addEventListener('touchstart', () => {}, { passive: true });

    // Backdrop click ignores taps for 450ms after opening (prevents opening tap from closing panel)
    ov.querySelector('[data-cad-backdrop]')?.addEventListener('click', e => {
        e.stopPropagation();
        if (Date.now() - openedAt < 450) return;
        closeOverlay();
    });

    ov.querySelector('#cad_close_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        closeOverlay();
    });

    ov.querySelectorAll('[data-cad-tab]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const tab = btn.getAttribute('data-cad-tab');
            if (!tab) return;
            activeTab = tab;
            H.getSettings().lastTab = tab;
            H.saveSettings();
            safeRenderOverlay();
        });
    });

    document.body.appendChild(ov);
    return ov;
}

function onKeyDown(e) {
    if (e.key === 'Escape' && isOverlayOpen()) {
        e.preventDefault();
        e.stopPropagation();
        closeOverlay();
    }
}

export function isOverlayOpen() {
    const ov = document.getElementById(OVERLAY_ID);
    return Boolean(ov && !ov.classList.contains('cad-hidden'));
}

export function openOverlay(tab) {
    try {
        const ov = ensureOverlayElement();
        if (tab && ['rhythm', 'world', 'hud'].includes(tab)) {
            activeTab = tab;
            H.getSettings().lastTab = tab;
            H.saveSettings();
        }
        // Choose most useful default scope for current context
        if (activeScope === 'chat' && !H.hasChat()) {
            activeScope = H.currentBotInfo().key ? 'bot' : 'global';
        }

        // Un-hide FIRST, then render inside try/catch (prevents silent "won't open" bug)
        openedAt = Date.now();
        ov.classList.remove('cad-hidden');
        document.addEventListener('keydown', onKeyDown, true);
        H.diagnostics?.noteOpen(activeTab);

        safeRenderOverlay();
    } catch (err) {
        // Discard half-built root if construction threw so next open rebuilds cleanly
        document.getElementById(OVERLAY_ID)?.remove();
        H.diagnostics?.reportError('เปิดแผง Cadence ไม่ได้', err);
    }
}

export function closeOverlay() {
    const ov = document.getElementById(OVERLAY_ID);
    if (!ov || ov.classList.contains('cad-hidden')) return;
    ov.classList.add('cad-hidden');
    document.removeEventListener('keydown', onKeyDown, true);
    H.diagnostics?.noteClose();
}

export function refreshUI() {
    refreshSettingsDrawer();
    if (isOverlayOpen()) safeRenderOverlay();
}

function safeRenderOverlay() {
    try {
        renderOverlay();
    } catch (err) {
        H.diagnostics?.reportError(`แสดงแท็บ ${activeTab} ไม่สำเร็จ`, err);
        if (activeTab !== 'rhythm') {
            activeTab = 'rhythm';
            H.getSettings().lastTab = 'rhythm';
            H.saveSettings();
            try { renderOverlay(); } catch (err2) {
                const body = document.getElementById('cad_ov_body');
                if (body) body.innerHTML = `<div class="cad-empty cad-error-box"><i class="fa-solid fa-triangle-exclamation"></i><p>แสดงผลไม่สำเร็จ: ${esc(err2?.message || err2)}</p></div>`;
            }
        }
    }
}

function renderOverlay() {
    const ov = document.getElementById(OVERLAY_ID);
    if (!ov) return;

    const { s, bot, botEntry, chatMeta, modelName, resolved, world, beatMode } = H.getCurrentResolved();
    const chatReady = H.hasChat();
    const botReady = Boolean(bot.key);

    // Subtitle: detected model + adapter
    const subEl = ov.querySelector('#cad_ov_sub');
    if (subEl) {
        const adapter = resolved.effective.activeAdapter
            ? `${resolved.effective.activeAdapter.toUpperCase()}${resolved.effective.useFlashPatch ? ' + Flash' : ''}`
            : 'ปิด Adapter';
        subEl.textContent = `${modelName || 'ยังไม่เชื่อมต่อ'} · ${adapter}`;
    }

    // Quick Beat Bar (2 taps from chat!)
    const beatBar = ov.querySelector('#cad_beat_bar');
    if (beatBar) {
        beatBar.innerHTML = BEAT_MODES.map(m => `
            <button type="button" class="cad-beat-chip ${beatMode === m.id ? 'is-active' : ''}" data-cad-beat="${esc(m.id)}" title="${esc(m.title)}">
                <i class="fa-solid ${esc(m.icon)}" aria-hidden="true"></i>
                <span>${esc(m.label)}</span>
            </button>
        `).join('');
        beatBar.querySelectorAll('[data-cad-beat]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                H.setBeatMode(btn.getAttribute('data-cad-beat'));
            });
        });
    }

    // Scope Switcher
    const scopeBar = ov.querySelector('#cad_scope_bar');
    if (scopeBar) {
        const scopes = [
            { id: 'chat', label: 'แชทนี้', disabled: !chatReady },
            { id: 'bot', label: 'บอทนี้', disabled: !botReady },
            { id: 'global', label: 'ค่าฐาน', disabled: false },
        ];
        if ((activeScope === 'chat' && !chatReady) || (activeScope === 'bot' && !botReady)) {
            activeScope = botReady ? 'bot' : 'global';
        }
        scopeBar.innerHTML = `
            <div class="cad-seg">
                ${scopes.map(sc => `
                    <button type="button" class="cad-seg-btn ${activeScope === sc.id ? 'is-active' : ''}" data-cad-scope="${esc(sc.id)}" ${sc.disabled ? 'disabled' : ''}>
                        ${esc(sc.label)}
                    </button>
                `).join('')}
            </div>
            <div class="cad-scope-meta">
                ${activeScope === 'chat'
                    ? `กำลังแก้เฉพาะแชทนี้ (${esc(bot.name || 'แชทปัจจุบัน')})`
                    : activeScope === 'bot'
                        ? `กำลังแก้ค่าประจำบอท: ${esc(bot.name)}`
                        : 'กำลังแก้ค่าฐานกลาง (ใช้กับทุกบอทที่ตั้งเป็น ตามชั้นบน)'}
            </div>
        `;
        scopeBar.querySelectorAll('[data-cad-scope]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                const sc = btn.getAttribute('data-cad-scope');
                if (!sc) return;
                activeScope = sc;
                safeRenderOverlay();
            });
        });
    }

    // Tabs active state
    ov.querySelectorAll('[data-cad-tab]').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-cad-tab') === activeTab);
    });

    const body = ov.querySelector('#cad_ov_body');
    if (!body) return;

    if (activeTab === 'rhythm') {
        renderRhythmTab(body, { s, bot, botEntry, chatMeta, resolved, world, beatMode });
    } else if (activeTab === 'world') {
        renderWorldTab(body, { s, bot, botEntry, chatMeta, world });
    } else {
        renderHudTab(body, { resolved });
    }
}

function getLayerToggleValue(key, { s, botEntry, chatMeta }) {
    if (activeScope === 'global') return s.global[key];
    if (activeScope === 'bot') return botEntry?.toggles?.[key] ?? INHERIT;
    return chatMeta?.toggles?.[key] ?? INHERIT;
}

function setLayerToggleValue(key, value) {
    if (activeScope === 'global') {
        H.getSettings().global[key] = value;
        H.saveSettings();
    } else if (activeScope === 'bot') {
        const bot = H.currentBotInfo();
        if (!bot.key) return;
        const entry = H.getBotEntry(bot.key, { create: true });
        entry.toggles[key] = value;
        H.saveSettings();
    } else if (activeScope === 'chat') {
        const cm = H.getChatMeta({ create: true });
        if (!cm) return;
        cm.toggles[key] = value;
        H.saveChatMeta();
    }
    refreshUI();
}

function sourceBadge(src) {
    if (src === 'chat') return 'แชทนี้';
    if (src === 'bot') return 'บอทนี้';
    return 'ค่าฐาน';
}

function renderRhythmTab(body, data) {
    const { s, resolved, world, beatMode } = data;
    const trace = H.getLastTrace();

    const traceBanner = trace.status === 'yielded'
        ? `<div class="cad-card cad-card-warn"><i class="fa-solid fa-circle-info"></i> <span>พรีเซตปัจจุบันไม่มีหมุด Cadence — ระบบหลบทางอัตโนมัติอยู่ นำเข้า <b>Thin-Core.json</b> เพื่อเปิดใช้</span></div>`
        : !s.enabled
            ? `<div class="cad-card cad-card-warn"><i class="fa-solid fa-pause"></i> <span>Cadence ถูกปิดใช้งานอยู่ในหน้าตั้งค่า</span></div>`
            : '';

    const rows = TOGGLE_DEFS.map(def => {
        const currentVal = getLayerToggleValue(def.key, data);
        const effRaw = resolved.raw[def.key];
        const effLabel = optionLabel(def.key, effRaw);
        const src = resolved.sources[def.key];

        return `
            <div class="cad-card cad-toggle-card">
                <div class="cad-row">
                    <label class="cad-label" for="cad_ov_${esc(def.key)}">${esc(def.label)}</label>
                    <select id="cad_ov_${esc(def.key)}" class="text_pole cad-select" data-cad-ov-toggle="${esc(def.key)}">
                        ${renderSelectOptions(def, { includeInherit: activeScope !== 'global', inheritedLabel: effLabel })}
                    </select>
                </div>
                <div class="cad-toggle-foot">
                    <small class="cad-hint">${esc(def.hint)}</small>
                    <span class="cad-pill cad-pill-muted">ใช้จริง: ${esc(effLabel)} (${esc(sourceBadge(src))})</span>
                </div>
            </div>
        `;
    }).join('');

    let previewHtml = '';
    if (showPromptPreview) {
        const zoneA = composeZoneA(resolved, {
            grounding: world.grounding,
            opposition: world.opposition,
            thinkingHygiene: s.thinkingHygiene,
        });
        const zoneC = composeZoneC(resolved, { beatMode });
        previewHtml = `
            <div class="cad-card cad-preview-card">
                <div class="cad-preview-head">Zone A — Static Prefix (${zoneA.length} อักษร)</div>
                <pre class="cad-pre">${esc(zoneA)}</pre>
                <div class="cad-preview-head">Zone C — Dynamic Tail (${zoneC.length} อักษร)</div>
                <pre class="cad-pre">${esc(zoneC || '(ว่าง — ลบหมุดออกอัตโนมัติ)')}</pre>
            </div>
        `;
    }

    body.innerHTML = `
        <div class="cad-stack">
            ${traceBanner}
            ${rows}
            <div class="cad-actions-row">
                <button type="button" class="menu_button cad-btn" id="cad_toggle_preview_btn">
                    <i class="fa-solid fa-eye"></i> ${showPromptPreview ? 'ซ่อนพรีวิวพรอมต์' : 'ดูพรีวิวพรอมต์'}
                </button>
            </div>
            ${previewHtml}
        </div>
    `;

    for (const def of TOGGLE_DEFS) {
        const sel = body.querySelector(`[data-cad-ov-toggle="${def.key}"]`);
        if (!sel) continue;
        sel.value = getLayerToggleValue(def.key, data);
        sel.addEventListener('change', e => setLayerToggleValue(def.key, e.target.value));
    }

    body.querySelector('#cad_toggle_preview_btn')?.addEventListener('click', e => {
        e.preventDefault();
        showPromptPreview = !showPromptPreview;
        safeRenderOverlay();
    });
}

function renderWorldTab(body, { bot, botEntry, chatMeta, world }) {
    if (activeScope === 'global') {
        body.innerHTML = `
            <div class="cad-empty">
                <i class="fa-solid fa-compass"></i>
                <p>World Grounding, แท็กการ์ด และฝ่ายตรงข้าม เป็นข้อมูลเฉพาะรายบอทหรือรายแชท</p>
                <p class="cad-hint">สลับแถบด้านบนไปที่ <b>บอทนี้</b> หรือ <b>แชทนี้</b> เพื่อแก้ไข</p>
            </div>
        `;
        return;
    }

    const editGrounding = activeScope === 'chat'
        ? (chatMeta?.grounding || { theme_tone: '', period_era: '', setting: '', logic_boundaries: '' })
        : (botEntry?.grounding || { theme_tone: '', period_era: '', setting: '', logic_boundaries: '' });

    const editOpp = activeScope === 'chat'
        ? (chatMeta?.opposition || { kind: 'person', depth: 'surface', zone_a_text: '', ouroboros_seed_en: '' })
        : (botEntry?.opposition || { kind: 'person', depth: 'surface', zone_a_text: '', ouroboros_seed_en: '' });

    const currentTags = H.getBotTagNames();
    const hasTag = name => currentTags.some(t => t.toLowerCase() === name.toLowerCase());

    const tagChips = STANDARD_TAGS.map(t => `
        <button type="button" class="cad-tag-chip ${hasTag(t.name) ? 'is-active' : ''}" data-cad-tag="${esc(t.name)}" title="${esc(t.memHub ? `Memory Hub: ${t.memHub}` : 'แท็กจังหวะเรื่อง')}">
            <span>${esc(t.name)}</span>
            <small>${esc(t.th)}</small>
        </button>
    `).join('');

    const oppDepthHint = editOpp.depth === 'hidden'
        ? 'ลึก (Hidden): Zone A ปลอดชื่อและสปอยล์ 100% — ผนึกตัวตนจริงลง Ouroboros Seed'
        : editOpp.depth === 'active'
            ? 'กลาง (Active): Zone A ใส่เฉพาะเปลือกนอกที่มองเห็น — แผนลับเก็บลง Ouroboros Seed'
            : 'ตื้น (Surface): ลง Zone A เต็มชุด (ไม่ต้องใช้ Ouroboros Seed)';

    body.innerHTML = `
        <div class="cad-stack">
            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-tags"></i> แท็กการ์ดมาตรฐาน (ST & Memory Hub)</div>
                ${bot.isGroup || !bot.char
                    ? '<p class="cad-hint">แท็กการ์ดใช้ได้กับแชทบอทเดี่ยวเท่านั้น</p>'
                    : `<div class="cad-tag-grid">${tagChips}</div>
                       <small class="cad-hint">แตะเพื่อติดหรือถอดแท็กบนการ์ดของ ${esc(bot.name)} — ไม่แตะแท็กส่วนตัวอื่น</small>`}
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-earth-asia"></i> World Grounding (${activeScope === 'chat' ? 'ทับเฉพาะแชทนี้' : 'ประจำบอทนี้'})</div>
                <div class="cad-form-grid">
                    <label class="cad-form-label" for="cad_wg_tone">โทนและธีมเรื่อง (Theme / Tone)</label>
                    <input id="cad_wg_tone" class="text_pole cad-input-full" type="text" value="${esc(editGrounding.theme_tone)}" placeholder="${esc(activeScope === 'chat' && world.grounding.theme_tone ? `ตามบอท: ${world.grounding.theme_tone}` : 'เช่น กอทิกหม่น ชิงไหวชิงพริบ โรแมนซ์ค่อยเป็นค่อยไป')}">

                    <label class="cad-form-label" for="cad_wg_era">ยุคสมัย (Period / Era)</label>
                    <input id="cad_wg_era" class="text_pole cad-input-full" type="text" value="${esc(editGrounding.period_era)}" placeholder="${esc(activeScope === 'chat' && world.grounding.period_era ? `ตามบอท: ${world.grounding.period_era}` : 'เช่น ยุควิกตอเรียนตอนปลาย / จีนโบราณสมมติ / ปัจจุบัน')}">

                    <label class="cad-form-label" for="cad_wg_setting">ฉากหลังหลัก (Setting)</label>
                    <textarea id="cad_wg_setting" class="text_pole cad-textarea" rows="2" placeholder="${esc(activeScope === 'chat' && world.grounding.setting ? `ตามบอท: ${world.grounding.setting}` : 'สถานที่หลัก บรรยากาศ สภาพสังคม')}">${esc(editGrounding.setting)}</textarea>

                    <label class="cad-form-label" for="cad_wg_logic">ขอบเขตตรรกะและกฎโลก (Logic & Boundaries)</label>
                    <textarea id="cad_wg_logic" class="text_pole cad-textarea" rows="2" placeholder="${esc(activeScope === 'chat' && world.grounding.logic_boundaries ? `ตามบอท: ${world.grounding.logic_boundaries}` : 'สิ่งที่ทำได้/ห้ามหลุดกรอบ เช่น ไม่มีเวทมนตร์ หรือค่าตอบแทนของพลัง')}">${esc(editGrounding.logic_boundaries)}</textarea>
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-chess-knight"></i> ฝ่ายตรงข้าม (Opposition & Ouroboros Seed)</div>
                <div class="cad-form-grid">
                    <div class="cad-row">
                        <label class="cad-label" for="cad_opp_kind">ลักษณะ</label>
                        <select id="cad_opp_kind" class="text_pole cad-select">
                            <option value="person">บุคคล</option>
                            <option value="faction">กลุ่มอำนาจ</option>
                            <option value="situation">สถานการณ์</option>
                        </select>
                    </div>
                    <div class="cad-row">
                        <label class="cad-label" for="cad_opp_depth">ระดับความลึก</label>
                        <select id="cad_opp_depth" class="text_pole cad-select">
                            <option value="surface">ตื้น (Zone A)</option>
                            <option value="active">กลาง (เปลือก+ลับ)</option>
                            <option value="hidden">ลึก (ผนึก Seed)</option>
                        </select>
                    </div>
                    <small class="cad-hint" id="cad_opp_depth_hint">${esc(oppDepthHint)}</small>

                    <label class="cad-form-label" for="cad_opp_zonea">${editOpp.depth === 'hidden' ? 'บรรยากาศจางๆ ใน Zone A (ปลอดสปอยล์ / เว้นว่างได้)' : 'ข้อมูลที่ส่งเข้า Zone A'}</label>
                    <textarea id="cad_opp_zonea" class="text_pole cad-textarea" rows="2" placeholder="ระบุเฉพาะสิ่งที่ตัวละครมองเห็นได้">${esc(editOpp.zone_a_text)}</textarea>

                    <label class="cad-form-label" for="cad_opp_seed">Ouroboros Seed (อังกฤษ — ไม่ส่งเข้า Zone A)</label>
                    <textarea id="cad_opp_seed" class="text_pole cad-textarea" rows="3" placeholder="Hidden agenda, true identity, or secret arc for Ouroboros">${esc(editOpp.ouroboros_seed_en)}</textarea>
                </div>
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_save_world_btn">
                        <i class="fa-solid fa-floppy-disk"></i> บันทึก
                    </button>
                    <button type="button" class="menu_button cad-btn" id="cad_copy_seed_btn">
                        <i class="fa-solid fa-copy"></i> คัดลอก Seed
                    </button>
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-wand-magic-sparkles"></i> Pre-Flight Profiler & สร้างฝ่ายตรงข้ามด้วย AI</div>
                <p class="cad-hint">ตอนนี้กรอกและจัดการเองได้ฟรี 100% — ระบบสแกนการ์ดอัตโนมัติ (Local Coverage Meter + AI Pre-Flight) จะเพิ่มเข้ามาในเฟส 3</p>
            </div>
        </div>
    `;

    const kindSel = body.querySelector('#cad_opp_kind');
    const depthSel = body.querySelector('#cad_opp_depth');
    if (kindSel) kindSel.value = editOpp.kind || 'person';
    if (depthSel) depthSel.value = editOpp.depth || 'surface';

    body.querySelectorAll('[data-cad-tag]').forEach(btn => {
        btn.addEventListener('click', async e => {
            e.preventDefault();
            await H.toggleBotCardTag(btn.getAttribute('data-cad-tag'));
        });
    });

    body.querySelector('#cad_save_world_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const nextGrounding = {
            theme_tone: body.querySelector('#cad_wg_tone')?.value.trim() || '',
            period_era: body.querySelector('#cad_wg_era')?.value.trim() || '',
            setting: body.querySelector('#cad_wg_setting')?.value.trim() || '',
            logic_boundaries: body.querySelector('#cad_wg_logic')?.value.trim() || '',
        };
        const nextOpp = {
            kind: kindSel?.value || 'person',
            depth: depthSel?.value || 'surface',
            zone_a_text: body.querySelector('#cad_opp_zonea')?.value.trim() || '',
            ouroboros_seed_en: body.querySelector('#cad_opp_seed')?.value.trim() || '',
        };

        if (activeScope === 'bot') {
            const entry = H.getBotEntry(bot.key, { create: true }) || sanitizeBotEntry({});
            entry.grounding = nextGrounding;
            entry.opposition = nextOpp;
            H.saveSettings();
        } else if (activeScope === 'chat') {
            const cm = H.getChatMeta({ create: true }) || sanitizeChatMeta({});
            cm.grounding = nextGrounding;
            cm.opposition = nextOpp;
            H.saveChatMeta();
        }
        refreshUI();
        globalThis.toastr?.success('บันทึกข้อมูลโลกและฝ่ายตรงข้ามแล้ว', 'Cadence', { timeOut: 1800 });
    });

    body.querySelector('#cad_copy_seed_btn')?.addEventListener('click', async e => {
        e.preventDefault();
        const text = body.querySelector('#cad_opp_seed')?.value.trim() || '';
        if (!text) {
            globalThis.toastr?.info('ยังไม่มีข้อความ Ouroboros Seed', 'Cadence', { timeOut: 1800 });
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            globalThis.toastr?.success('คัดลอก Seed แล้ว', 'Cadence', { timeOut: 1600 });
        } catch {
            body.querySelector('#cad_opp_seed')?.select();
            globalThis.toastr?.info('เลือกข้อความไว้แล้ว กดคัดลอกได้เลย', 'Cadence', { timeOut: 2200 });
        }
    });
}

function renderHudTab(body, { resolved }) {
    const hudLabel = optionLabel('hudBundle', resolved.raw.hudBundle);
    body.innerHTML = `
        <div class="cad-empty">
            <i class="fa-solid fa-gauge"></i>
            <p><b>ระบบ HUD หน้าฉาก (เฟส 2)</b></p>
            <p class="cad-hint">ชุดที่เลือกไว้ตอนนี้: <b>${esc(hudLabel)}</b> — ในเฟส 2 จะแสดงสถานะฉาก (loc / time / cast / pos), อารมณ์/เครื่องแต่งกาย, ค่า HP/MP/ไอเทม พร้อมระบบซ่อนแท็ก Zero-Flash และพับค่าตรงไทม์ไลน์เวลา Swipe หรือ Edit</p>
            <p class="cad-hint">ตอนนี้สามารถเลือกชุด HUD ล่วงหน้ารายบอทหรือรายแชทไว้ก่อนได้ในแท็บ <b>จังหวะ</b></p>
        </div>
    `;
}
