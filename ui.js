/**
 * Cadence — Settings drawer (#cad_settings), full-screen mobile overlay (#cad_overlay)
 * with In-Panel Sub-Views (Pre-Flight Profiler & Opposition Generator), and Bottom Sheet (#cad_hud).
 * Follows phone-safe WebKit rules, One Visual System, and One Label per Intent.
 */

import {
    TOGGLE_DEFS,
    RHYTHM_TOGGLE_KEYS,
    BEAT_MODES,
    EXPAND_LAYOUTS,
    EXPAND_RANGES,
    sanitizeExpandNumber,
    STANDARD_TAGS,
    INHERIT,
    getToggleOptionDesc,
    resolveScopeDisplayValue,
    resolveParentScopeValue,
    resolveWorldData,
    composeZoneA,
    composeZoneC,
    exportConfigBundle,
    importConfigBundle,
    DEFAULT_WORLD_FABRIC,
    sanitizeWorldFabric,
    sanitizeSpeechMatrix,
    sanitizeBotEntry,
    sanitizeChatMeta,
    sanitizeHudCustom,
    sanitizeModelSamplingOverrides,
    resolveSamplingProfile,
} from './lib.js';
import {
    DEFAULT_HUD_ORDER,
    sanitizeHudOrder,
    bundleToModuleFlags,
    moduleFlagsToBundle,
    formatCurrentSceneState,
    CUSTOM_FIELD_TYPES,
} from './hud.js';
import {
    DEFAULT_HUD_THEME,
    HUD_THEMES,
    getHudTheme,
    getHudThemeOrnamentHtml,
    getHudMiniOrnamentHtml,
    getHudSheetCrownHtml,
    getHudHeaderDividerHtml,
    getHudHeaderEmblemHtml,
    getHudCardArtHtml,
    getHudTitleRuleHtml,
    getHudSheetFooterHtml,
} from './hud-themes.js';
import { SCAN_SCOPES, OPPOSITION_KINDS, OPPOSITION_DEPTHS } from './preflight.js';
import { analyzeGreetingSource, hasGreetingWorldContext, validateTranslatedGreeting } from './greeting-translator.js';
import {
    UNIVERSAL_PRESET_NAME,
    UNIVERSAL_PRESET_FILENAME,
    MODEL_FAMILIES,
    MODEL_REASONING_TIERS,
    REASONING_EFFORT_OPTIONS,
    PROVIDER_SAMPLING,
    buildProviderPreset,
} from './prompts.js';
import {
    LAUNCH_SIZE,
    LAUNCH_OPACITY,
    LAUNCH_ICON_SCALE,
    LAUNCH_SHAPES,
    LAUNCH_SURFACES,
    LAUNCH_BADGES,
    LAUNCH_ICONS,
    applyLauncherLook,
} from './launcher.js';

import {
    mountExpandPanel, applyExpandAppearance, sizeExpandPanel, syncExpandState, runExpandAction,
} from './launcher-expand.js';

const SETTINGS_ID = 'cad_settings';
const OVERLAY_ID = 'cad_overlay';
const HUD_SHEET_ID = 'cad_hud';

const CUSTOM_TYPE_LABELS = Object.freeze({
    bar: 'หลอดค่า (cur/max)',
    counter: 'ตัวเลข (+ / -)',
    list: 'รายการ (+ / -)',
    text: 'ข้อความสั้น',
});

const ANTIRUT_STATUS_TH = Object.freeze({
    clean: 'ปกติ',
    fired: 'เตือนแล้ว',
    cooldown: 'พักคูลดาวน์',
    disabled: 'ปิดอยู่',
    paused_lust: 'พัก (Lust)',
    bypassed_ayc: 'พัก (AYC)',
    yielded_slop: 'หลบ Slop Guard',
});

/** @type {any} */
let H = null;

let openedAt = 0;
let hudOpenedAt = 0;
let activeTab = 'rhythm';
let activeScope = 'chat'; // 'chat' | 'bot' | 'global'
let activeSubView = null; // null | 'preflight' | 'opposition' | 'launcher'
let showPromptPreview = false;
let worldClearConfirm = false;
let launcherPreviewBeat = 'auto';
let launcherPreviewDeep = false;
let launcherPreviewResize = null;

// Transient in-panel sub-view state
const DEFAULT_PREFLIGHT_STATE = {
    botKey: '',
    saved: false,
    savedTarget: null,
    saving: false,
    revision: 0,
    localScan: null,
    loadingScan: false,
    scanPacket: null,
    scanBooks: [],
    runningAi: false,
    abortCtrl: null,
    error: '',
    result: null,
    usedProfile: '',
    pickToggles: true,
    pickRegister: null,
    pickGrounding: true,
    pickTags: true,
};

const DEFAULT_OPPOSITION_STATE = {
    botKey: '',
    kind: 'person',
    depth: 'active',
    userHint: '',
    blindSealed: false,
    blindPeek: false,
    runningAi: false,
    abortCtrl: null,
    error: '',
    result: null,
    usedProfile: '',
};

let preflightState = { ...DEFAULT_PREFLIGHT_STATE };
let oppGenState = { ...DEFAULT_OPPOSITION_STATE };

function syncScanBot(botKey) {
    if (preflightState.botKey !== botKey) {
        preflightState.abortCtrl?.abort();
        preflightState = { ...DEFAULT_PREFLIGHT_STATE, botKey };
    }
    if (oppGenState.botKey !== botKey) {
        oppGenState.abortCtrl?.abort();
        oppGenState = { ...DEFAULT_OPPOSITION_STATE, botKey };
    }
}

function preflightContinueLabel(savedForTarget) {
    return savedForTarget ? 'สร้างฝ่ายตรงข้ามต่อ' : 'บันทึกแล้วสร้างฝ่ายตรงข้าม';
}

let greetingState = null;

let worldBlindPeekStep = 0; // 0 = sealed, 1 = inline confirm, 2 = revealed

const esc = s => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const shortLabel = (s, max = 18) => {
    const str = String(s ?? '').trim();
    return str.length > max ? `${str.slice(0, max - 1)}…` : str;
};

export function initUI(host) {
    H = host;
    activeTab = host.getSettings().lastTab || 'rhythm';
}

// ───────────────────────── shared helpers ─────────────────────────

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

function renderSelectOptions(def, { includeInherit = false, inheritLabel = 'ตามบอท', inheritedValueLabel = '' } = {}) {
    const items = [];
    if (includeInherit) {
        const suffix = inheritedValueLabel ? ` (${inheritedValueLabel})` : '';
        const combined = `${inheritLabel}${suffix}`;
        const label = combined.length <= 22 ? combined : inheritLabel;
        items.push(`<option value="${INHERIT}">${esc(label)}</option>`);
    }
    for (const opt of def.options) {
        items.push(`<option value="${esc(opt.value)}">${esc(opt.label)}</option>`);
    }
    return items.join('');
}

function renderProfileOptions(selectedId) {
    const profiles = H.listConnectionProfiles?.() || [];
    const opts = [`<option value="main"${selectedId === 'main' ? ' selected' : ''}>API หลักของ ST</option>`];
    for (const p of profiles) {
        opts.push(`<option value="${esc(p.id)}"${selectedId === p.id ? ' selected' : ''}>${esc(shortLabel(p.name, 18))}</option>`);
    }
    return opts.join('');
}

function optionLabel(key, value) {
    const def = TOGGLE_DEFS.find(d => d.key === key);
    if (!def) return String(value ?? '');
    return def.options.find(o => o.value === value)?.label || String(value ?? '');
}

function autoGrowTextarea(el, maxPx = 220) {
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(maxPx, Math.max(el.scrollHeight, 44));
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxPx ? 'auto' : 'hidden';
}

function bindAutoGrow(root) {
    if (!root) return;
    const areas = root.querySelectorAll('textarea.cad-autogrow');
    if (!areas.length) return;
    areas.forEach(el => {
        el.addEventListener('input', () => autoGrowTextarea(el));
    });
    const run = () => areas.forEach(el => autoGrowTextarea(el));
    if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(run);
    } else {
        run();
    }
}

// ───────────────────────── Settings Drawer (#cad_settings) ─────────────────────────

export function mountSettings() {
    const container = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!container || document.getElementById(SETTINGS_ID)) return;

    const root = document.createElement('div');
    root.id = SETTINGS_ID;
    root.className = 'cad-settings';

    const familyOptions = MODEL_FAMILIES
        .map(id => `<option value="${esc(id)}">${esc(PROVIDER_SAMPLING[id].label)}</option>`)
        .join('');

    const effortOptions = REASONING_EFFORT_OPTIONS
        .map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`)
        .join('');

    const globalRowsHtml = TOGGLE_DEFS.filter(def => RHYTHM_TOGGLE_KEYS.includes(def.key)).map(def => `
        <div class="cad-field">
            <div class="cad-row">
                <label class="cad-label" for="cad_set_${esc(def.key)}">${esc(def.label)}</label>
                <select id="cad_set_${esc(def.key)}" class="text_pole cad-select" data-cad-global="${esc(def.key)}">
                    ${renderSelectOptions(def)}
                </select>
            </div>
            <small class="cad-hint" data-cad-global-hint="${esc(def.key)}">${esc(def.hint)}</small>
        </div>
    `).join('');

    root.innerHTML = `
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b><i class="fa-solid fa-wave-square"></i> Cadence <small class="cad-version">v${esc(H.version)}</small></b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="cad-body">
                    <div class="cad-status-card" id="cad_drawer_status"></div>

                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_open_panel_btn">
                            <i class="fa-solid fa-sliders"></i> เปิดแผง Cadence
                        </button>
                        <button type="button" class="menu_button cad-btn" id="cad_open_hud_btn">
                            <i class="fa-solid fa-gauge"></i> หน้าต่าง HUD
                        </button>
                    </div>

                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_enabled">
                        <span>เปิดใช้งาน Cadence (Type A)</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_autosampling">
                        <span>จูน Sampling ตามโมเดลอัตโนมัติ</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_adaptive">
                        <span>ปรับระดับ Reasoning อัตโนมัติ</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_thinking">
                        <span>Thinking Hygiene (คิดเป็นอังกฤษย่อ)</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_freshswipe">
                        <span>Fresh Swipe (ปัดแล้วแตกทางเลือกใหม่)</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_autopacer">
                        <span>Auto-Pacer ปล่อยปมอัตโนมัติเมื่อไม่ใช้ Ouroboros</span>
                    </label>
                    <div class="cad-field">
                        <label class="cad-check-row">
                            <input type="checkbox" id="cad_set_autochoreography">
                            <span>Auto intimacy choreography</span>
                        </label>
                        <small class="cad-hint">Inject posture variety in Auto mode during intimate scenes</small>
                    </div>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_oocguard">
                        <span>OOC Refusal Guard (ตรวจจับและช่วยลบซาก OOC)</span>
                    </label>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_oocautoretry">
                        <span>ลบ OOC แล้วเจนใหม่อัตโนมัติ (สูงสุด 1 ครั้ง/เทิร์น)</span>
                    </label>

                    <div class="cad-section-title" id="cad_preset_section">พรีเซต Universal (${esc(UNIVERSAL_PRESET_NAME)})</div>
                    <small class="cad-hint">ใช้ไฟล์เดียวกับทุกค่ายโมเดล — Extension จะสลับ Adapter และค่า Sampling ให้เอง (มี Preset Regex ของ &lt;hud&gt; / &lt;cad_cue&gt; ในตัว)</small>
                    <small class="cad-hint" id="cad_preset_stale_line" hidden></small>
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_export_preset_btn">
                            <i class="fa-solid fa-file-export"></i> ส่งออก
                        </button>
                    </div>

                    <details class="cad-details" id="cad_sampling_details">
                        <summary>ปรับพารามิเตอร์รายค่าย (ไม่บังคับ)</summary>
                        <div class="cad-stack" style="margin-top:8px">
                            <div class="cad-row">
                                <label class="cad-label" for="cad_ms_family">ค่ายโมเดล</label>
                                <select id="cad_ms_family" class="text_pole cad-select">${familyOptions}</select>
                            </div>
                            <div class="cad-row">
                                <label class="cad-label" for="cad_ms_temp">Temperature</label>
                                <input id="cad_ms_temp" type="number" class="text_pole cad-input" min="0" max="2" step="0.05">
                            </div>
                            <div class="cad-row">
                                <label class="cad-label" for="cad_ms_topp">Top P</label>
                                <input id="cad_ms_topp" type="number" class="text_pole cad-input" min="0" max="1" step="0.05">
                            </div>
                            <div class="cad-row">
                                <label class="cad-label" for="cad_ms_minp">Min P</label>
                                <input id="cad_ms_minp" type="number" class="text_pole cad-input" min="0" max="1" step="0.01">
                            </div>
                            <div class="cad-row">
                                <label class="cad-label" for="cad_ms_max">Max Tokens</label>
                                <input id="cad_ms_max" type="number" class="text_pole cad-input" min="3072" max="65536" step="256">
                            </div>
                            <div class="cad-row">
                                <label class="cad-label" for="cad_ms_effort">Reasoning</label>
                                <select id="cad_ms_effort" class="text_pole cad-select"><option value="">ตาม Cadence</option>${effortOptions}</select>
                            </div>
                            <small class="cad-hint" id="cad_ms_hint"></small>
                            <div class="cad-actions-row">
                                <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_ms_save_btn">
                                    <i class="fa-solid fa-floppy-disk"></i> บันทึก
                                </button>
                                <button type="button" class="menu_button cad-btn" id="cad_ms_reset_btn">
                                    <i class="fa-solid fa-rotate-left"></i> รีเซ็ตค่ายนี้
                                </button>
                            </div>
                        </div>
                    </details>

                    <div class="cad-section-title">ค่าทั่วไปทั้งหมด (Global)</div>
                    <div class="cad-stack">${globalRowsHtml}</div>

                    <div class="cad-section-title">โปรไฟล์ AI (Pre-Flight & ฝ่ายตรงข้าม)</div>
                    <div class="cad-field">
                        <div class="cad-row">
                            <label class="cad-label" for="cad_set_pf_profile">โปรไฟล์สแกนบอท</label>
                            <select id="cad_set_pf_profile" class="text_pole cad-select"></select>
                        </div>
                        <small class="cad-hint">Input หนัก เหมาะกับ API รายครั้งหรือ Context กว้าง (เช่น AI Studio)</small>
                    </div>
                    <div class="cad-field">
                        <div class="cad-row">
                            <label class="cad-label" for="cad_set_opp_profile">โปรไฟล์ฝ่ายตรงข้าม</label>
                            <select id="cad_set_opp_profile" class="text_pole cad-select"></select>
                        </div>
                        <small class="cad-hint">Input เบา เหมาะกับโมเดลสายแต่งเรื่อง</small>
                    </div>

                    <div class="cad-section-title">ปุ่มลอยบนจอ</div>
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_set_launcher">
                        <span>แสดงปุ่มลอย Beat Mode</span>
                    </label>
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_set_open_launcher_btn">
                            <i class="fa-solid fa-swatchbook"></i> แต่งหน้าตาปุ่มลอย
                        </button>
                        <button type="button" class="menu_button cad-btn" id="cad_reset_pos_btn">
                            <i class="fa-solid fa-arrows-to-dot"></i> รีเซ็ตตำแหน่ง
                        </button>
                    </div>
                    <div class="cad-range-row">
                        <label class="cad-label" for="cad_set_lsize_range">ขนาด</label>
                        <input type="range" id="cad_set_lsize_range" class="cad-range" min="${LAUNCH_SIZE.min}" max="${LAUNCH_SIZE.max}" step="1">
                        <span class="cad-range-val" id="cad_set_lsize_val">44px</span>
                    </div>
                    <div class="cad-range-row">
                        <label class="cad-label" for="cad_set_lopacity_range">ความเข้ม</label>
                        <input type="range" id="cad_set_lopacity_range" class="cad-range" min="${LAUNCH_OPACITY.min}" max="${LAUNCH_OPACITY.max}" step="1">
                        <span class="cad-range-val" id="cad_set_lopacity_val">88%</span>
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
                        <button type="button" class="menu_button cad-btn" id="cad_check_ver_btn">
                            <i class="fa-solid fa-rotate"></i> เช็คเวอร์ชัน
                        </button>
                        <button type="button" class="menu_button cad-btn" id="cad_reload_btn">
                            <i class="fa-solid fa-cloud-arrow-down"></i> โหลดเวอร์ชันล่าสุด
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;

    container.appendChild(root);

    const diagHost = root.querySelector('#cad_diag_host');
    H.diagnostics?.mount(diagHost, diagHost);

    const syncSamplingEditor = () => {
        const fam = root.querySelector('#cad_ms_family')?.value || 'gemini';
        const s = H.getSettings();
        const ov = s.modelSampling?.[fam] || {};
        const base = PROVIDER_SAMPLING[fam] || PROVIDER_SAMPLING.core;
        const setInput = (id, v, ph) => {
            const el = root.querySelector(id);
            if (!el) return;
            el.value = v !== undefined ? String(v) : '';
            if (ph !== undefined) el.placeholder = String(ph);
        };
        setInput('#cad_ms_temp', ov.temperature, base.temperature);
        setInput('#cad_ms_topp', ov.top_p, base.omitTopP ? 'ปิด (ไม่ส่ง)' : base.top_p);
        setInput('#cad_ms_minp', ov.min_p, base.min_p ?? 0);
        setInput('#cad_ms_max', ov.max_tokens, base.openai_max_tokens);
        const effEl = root.querySelector('#cad_ms_effort');
        if (effEl) effEl.value = ov.reasoning_effort || '';
        const hintEl = root.querySelector('#cad_ms_hint');
        if (hintEl) {
            const samplingHint = base.omitTopP
                ? 'ค่าฐาน Claude: ปิด Top P / Penalties อัตโนมัติ (Temp 1.0 เมื่อเปิด Thinking · 0.9 เมื่อปิด) — เว้นว่างเพื่อใช้ค่าฐาน'
                : `ค่าฐาน ${base.label}: T=${base.temperature} · P=${base.top_p}${base.min_p ? ` · minP=${base.min_p}` : ''}${base.presence_penalty ? ` · PP=${base.presence_penalty}` : ''} · Max=${base.openai_max_tokens} (จัดเต็ม ${base.max_tokens_full || 24576}) — เว้นว่างเพื่อใช้ค่าฐาน`;
            const reasoningBase = (MODEL_REASONING_TIERS[fam] || MODEL_REASONING_TIERS.core).base;
            hintEl.textContent = `${samplingHint} · Reasoning ตาม Cadence ใช้ค่าฐาน ${reasoningBase}`;
        }
    };

    root.querySelector('#cad_open_panel_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openOverlay();
    });

    root.querySelector('#cad_open_hud_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openHudSheet();
    });

    root.querySelector('#cad_set_enabled')?.addEventListener('change', e => {
        H.getSettings().enabled = Boolean(e.target.checked);
        H.saveSettings();
        if (typeof H.syncPresetStandby === 'function') {
            H.syncPresetStandby();
        } else {
            H.renderLauncher?.();
            refreshSettingsDrawer();
        }
    });

    root.querySelector('#cad_set_autosampling')?.addEventListener('change', e => {
        H.getSettings().autoSampling = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_adaptive')?.addEventListener('change', e => {
        H.getSettings().adaptiveReasoning = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_thinking')?.addEventListener('change', e => {
        H.getSettings().thinkingHygiene = Boolean(e.target.checked);
        H.saveSettings();
        refreshUI();
    });

    root.querySelector('#cad_set_freshswipe')?.addEventListener('change', e => {
        H.getSettings().freshSwipe = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_autopacer')?.addEventListener('change', e => {
        H.getSettings().autoPacer = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_autochoreography')?.addEventListener('change', e => {
        H.getSettings().autoChoreography = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_oocguard')?.addEventListener('change', e => {
        H.getSettings().oocGuard = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_set_oocautoretry')?.addEventListener('change', e => {
        H.getSettings().autoRetryOoc = Boolean(e.target.checked);
        H.saveSettings();
        refreshSettingsDrawer();
    });

    root.querySelector('#cad_ms_family')?.addEventListener('change', syncSamplingEditor);

    root.querySelector('#cad_ms_save_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const fam = root.querySelector('#cad_ms_family')?.value || 'gemini';
        const s = H.getSettings();
        const nextAll = { ...(s.modelSampling || {}) };
        nextAll[fam] = {
            temperature: root.querySelector('#cad_ms_temp')?.value,
            top_p: root.querySelector('#cad_ms_topp')?.value,
            min_p: root.querySelector('#cad_ms_minp')?.value,
            max_tokens: root.querySelector('#cad_ms_max')?.value,
            reasoning_effort: root.querySelector('#cad_ms_effort')?.value,
        };
        s.modelSampling = sanitizeModelSamplingOverrides(nextAll);
        H.saveSettings();
        syncSamplingEditor();
        refreshSettingsDrawer();
        globalThis.toastr?.success(`บันทึกพารามิเตอร์ ${PROVIDER_SAMPLING[fam]?.label || fam} แล้ว`, 'Cadence', { timeOut: 1800 });
    });

    root.querySelector('#cad_ms_reset_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const fam = root.querySelector('#cad_ms_family')?.value || 'gemini';
        const s = H.getSettings();
        if (s.modelSampling && fam in s.modelSampling) {
            delete s.modelSampling[fam];
            H.saveSettings();
        }
        syncSamplingEditor();
        refreshSettingsDrawer();
        globalThis.toastr?.info(`รีเซ็ตค่า ${PROVIDER_SAMPLING[fam]?.label || fam} กลับเป็นค่าเริ่มต้นแล้ว`, 'Cadence', { timeOut: 1800 });
    });

    root.querySelectorAll('[data-cad-global]').forEach(sel => {
        sel.addEventListener('change', e => {
            const key = e.target.getAttribute('data-cad-global');
            H.getSettings().global[key] = e.target.value;
            H.saveSettings();
            H.syncImmersive?.();
            refreshUI();
        });
    });

    root.querySelector('#cad_set_pf_profile')?.addEventListener('change', e => {
        H.getSettings().preflightProfile = e.target.value;
        H.saveSettings();
    });

    root.querySelector('#cad_set_opp_profile')?.addEventListener('change', e => {
        H.getSettings().oppositionProfile = e.target.value;
        H.saveSettings();
    });

    root.querySelector('#cad_set_launcher')?.addEventListener('change', e => {
        H.getSettings().launcher = Boolean(e.target.checked);
        H.saveSettings();
        H.renderLauncher();
    });

    root.querySelector('#cad_set_open_launcher_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openOverlay(null, 'launcher');
    });

    const sizeSlider = root.querySelector('#cad_set_lsize_range');
    const sizeValEl = root.querySelector('#cad_set_lsize_val');
    sizeSlider?.addEventListener('input', e => {
        const v = Math.min(LAUNCH_SIZE.max, Math.max(LAUNCH_SIZE.min, Math.round(Number(e.target.value) || LAUNCH_SIZE.def)));
        H.getSettings().launcherSize = v;
        if (sizeValEl) sizeValEl.textContent = `${v}px`;
        (H.updateLauncher || H.renderLauncher)();
    });
    sizeSlider?.addEventListener('change', () => H.saveSettings());

    const opSlider = root.querySelector('#cad_set_lopacity_range');
    const opValEl = root.querySelector('#cad_set_lopacity_val');
    opSlider?.addEventListener('input', e => {
        const v = Math.min(LAUNCH_OPACITY.max, Math.max(LAUNCH_OPACITY.min, Math.round(Number(e.target.value) || LAUNCH_OPACITY.def)));
        H.getSettings().launcherOpacity = v;
        if (opValEl) opValEl.textContent = `${v}%`;
        (H.updateLauncher || H.renderLauncher)();
    });
    opSlider?.addEventListener('change', () => H.saveSettings());

    root.querySelector('#cad_reset_pos_btn')?.addEventListener('click', e => {
        e.preventDefault();
        H.resetLauncherPos();
        refreshSettingsDrawer();
        globalThis.toastr?.info('รีเซ็ตตำแหน่งปุ่มลอยแล้ว', 'Cadence', { timeOut: 1800 });
    });

    root.querySelector('#cad_export_preset_btn')?.addEventListener('click', e => {
        e.preventDefault();
        downloadJson(UNIVERSAL_PRESET_FILENAME, buildProviderPreset('core'));
        globalThis.toastr?.success(`ส่งออก ${UNIVERSAL_PRESET_FILENAME} แล้ว`, 'Cadence', { timeOut: 2200 });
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
            H.syncImmersive?.();
            syncSamplingEditor();
            refreshUI();
            globalThis.toastr?.success('นำเข้าการตั้งค่า Cadence แล้ว', 'Cadence', { timeOut: 2200 });
        } catch (err) {
            globalThis.toastr?.error(`นำเข้าไม่สำเร็จ: ${err?.message || err}`, 'Cadence', { timeOut: 5000 });
        }
    });

    root.querySelector('#cad_check_ver_btn')?.addEventListener('click', e => {
        e.preventDefault();
        H.checkVersion?.(true);
    });

    root.querySelector('#cad_reload_btn')?.addEventListener('click', e => {
        e.preventDefault();
        H.reloadWithFreshFiles();
    });

    syncSamplingEditor();
    refreshSettingsDrawer();
}

function formatAdapterLabel(eff) {
    if (!eff?.activeAdapter) return 'ปิด Adapter';
    const parts = [eff.activeAdapter.toUpperCase()];
    if (eff.activeVariant === 'helium') parts.push('Helium');
    if (eff.useFlashPatch) parts.push('Flash');
    return parts.join(' + ');
}

export function openSettingsToPresetExport() {
    try {
        const root = document.getElementById(SETTINGS_ID);
        if (!root) return false;
        const extBtn = document.getElementById('extensions-settings-button');
        const extIcon = extBtn?.querySelector?.('.drawer-icon');
        if (extIcon && extIcon.classList.contains('closedIcon')) {
            extBtn.click();
        }
        const content = root.querySelector('.inline-drawer-content');
        const toggle = root.querySelector('.inline-drawer-toggle');
        const computedDisplay = (content && typeof globalThis.getComputedStyle === 'function')
            ? globalThis.getComputedStyle(content).display
            : '';
        const isClosed = content && (
            content.style.display === 'none'
            || computedDisplay === 'none'
        );
        if (isClosed && toggle) {
            toggle.click();
        }
        const target = root.querySelector('#cad_preset_section') || root.querySelector('#cad_export_preset_btn') || root;
        setTimeout(() => {
            try { target?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); } catch { /* ignore */ }
        }, 120);
        return true;
    } catch {
        return false;
    }
}

export function refreshSettingsDrawer() {
    const root = document.getElementById(SETTINGS_ID);
    if (!root || !H) return;

    const { s, resolved, modelName, beatMode, hud } = H.getCurrentResolved();
    const trace = H.getLastTrace();
    const presetStatus = H.getPresetStatus?.() || { known: false, hasCadencePreset: false };
    const antiRut = H.getAntiRutStatus?.() || { status: 'clean', ruleLabel: '' };
    const adaptive = H.getAdaptiveReasoningStatus?.() || null;

    const presetStaleLine = root.querySelector('#cad_preset_stale_line');
    if (presetStaleLine) {
        if (presetStatus.known && presetStatus.hasCadencePreset && presetStatus.isOutdated) {
            const targetName = presetStatus.requiredPresetName || UNIVERSAL_PRESET_NAME;
            const verLabel = presetStatus.currentPresetVersion ? ` (v${presetStatus.currentPresetVersion})` : '';
            presetStaleLine.textContent = presetStatus.hasAllRequiredRegexes
                ? `พรีเซตปัจจุบัน${verLabel} เก่ากว่า ${targetName} — กด "ส่งออก" แล้ว Import ใหม่`
                : (presetStatus.hasHudDisplayRegex
                    ? `พรีเซตปัจจุบัน${verLabel} เก่ากว่า ${targetName} (ยังไม่มี Preset Regex ของ <cad_cue>) — กด "ส่งออก" แล้ว Import ใหม่`
                    : `พรีเซตปัจจุบันเก่ากว่า ${targetName} (ยังไม่มี Preset Regex ซ่อน <hud> / <cad_cue>) — กด "ส่งออก" แล้ว Import ใหม่`);
            presetStaleLine.classList.add('cad-version-stale');
            presetStaleLine.hidden = false;
        } else {
            presetStaleLine.textContent = '';
            presetStaleLine.classList.remove('cad-version-stale');
            presetStaleLine.hidden = true;
        }
    }

    const setChecked = (id, v) => { const el = root.querySelector(id); if (el) el.checked = Boolean(v); };
    const setVal = (id, v) => { const el = root.querySelector(id); if (el) el.value = String(v ?? ''); };
    const setText = (id, v) => { const el = root.querySelector(id); if (el) el.textContent = String(v ?? ''); };

    setChecked('#cad_set_enabled', s.enabled);
    setChecked('#cad_set_autosampling', s.autoSampling);
    setChecked('#cad_set_adaptive', s.adaptiveReasoning);
    setChecked('#cad_set_thinking', s.thinkingHygiene);
    setChecked('#cad_set_freshswipe', s.freshSwipe);
    setChecked('#cad_set_autopacer', s.autoPacer);
    setChecked('#cad_set_autochoreography', s.autoChoreography);
    setChecked('#cad_set_oocguard', s.oocGuard);
    setChecked('#cad_set_oocautoretry', s.autoRetryOoc);
    setChecked('#cad_set_launcher', s.launcher);
    setVal('#cad_set_lsize_range', s.launcherSize);
    setText('#cad_set_lsize_val', `${s.launcherSize}px`);
    setVal('#cad_set_lopacity_range', s.launcherOpacity);
    setText('#cad_set_lopacity_val', `${s.launcherOpacity}%`);

    for (const def of TOGGLE_DEFS) {
        setVal(`#cad_set_${def.key}`, s.global[def.key]);
        const hintEl = root.querySelector(`[data-cad-global-hint="${def.key}"]`);
        if (hintEl) {
            const activeDesc = getToggleOptionDesc(def.key, s.global[def.key]);
            hintEl.textContent = activeDesc || def.hint;
        }
    }

    const pfSel = root.querySelector('#cad_set_pf_profile');
    if (pfSel) pfSel.innerHTML = renderProfileOptions(s.preflightProfile);
    const oppSel = root.querySelector('#cad_set_opp_profile');
    if (oppSel) oppSel.innerHTML = renderProfileOptions(s.oppositionProfile);

    const statusEl = root.querySelector('#cad_drawer_status');
    if (statusEl) {
        const isPresetYielded = presetStatus.known ? !presetStatus.hasCadencePreset : trace.status === 'yielded';
        const badgeClass = !s.enabled || isPresetYielded
            ? 'cad-pill-warn'
            : (trace.status === 'applied' ? 'cad-pill-ok' : 'cad-pill-muted');
        const statusText = !s.enabled
            ? 'ปิดใช้งาน'
            : isPresetYielded
                ? 'หลบทางอัตโนมัติ'
                : trace.status === 'applied'
                    ? `ทำงานกับ ${UNIVERSAL_PRESET_NAME}`
                    : 'พร้อมทำงาน';
        const statusNote = isPresetYielded && trace.status !== 'yielded'
            ? 'พรีเซตปัจจุบันไม่มีหมุด Cadence — ระบบจะหลบทางอัตโนมัติ'
            : !isPresetYielded && trace.status === 'yielded'
                ? 'พรีเซตปัจจุบันมีหมุด Cadence แล้ว — พร้อมทำงานในรอบถัดไป'
                : trace.reason;
        const adapterText = formatAdapterLabel(resolved.effective);
        const beatDef = BEAT_MODES.find(m => m.id === beatMode) || BEAT_MODES[0];
        const hudText = hud.autoYielded
            ? formatHudYieldLabel(hud)
            : optionLabel('hudBundle', hud.schema.bundle);
        const rutText = antiRut.status === 'fired'
            ? `Anti-Rut: ${antiRut.ruleLabel}`
            : `Anti-Rut: ${ANTIRUT_STATUS_TH[antiRut.status] || antiRut.status}`;
        const effortVal = trace.reasoningEffort || adaptive?.effort || '';
        const effortPill = effortVal ? `<span class="cad-pill cad-pill-muted">Reasoning: ${esc(effortVal)}</span>` : '';

        const family = resolved.effective.activeAdapter;
        const defaultEffort = (MODEL_REASONING_TIERS[family] || MODEL_REASONING_TIERS.core).base;
        const sp = resolveSamplingProfile({
            family,
            variant: resolved.effective.activeVariant,
            length: resolved.effective.length,
            overrides: s.modelSampling,
            hudEnabled: hud.schema.enabled,
            effortOverride: effortVal || s.modelSampling?.[family]?.reasoning_effort || defaultEffort,
        });
        const spFamTag = sp.variant ? `${sp.family}(${sp.variant})` : sp.family;
        const spEffort = sp.reasoning_effort !== 'keep' ? ` · Effort=${sp.reasoning_effort}` : '';
        const samplingText = s.autoSampling
            ? (trace.samplingSummary || `${spFamTag}: T=${sp.temperature} · ${sp.omitTopP ? 'P=off' : `P=${sp.top_p}`}${sp.min_p > 0 ? ` · minP=${sp.min_p}` : ''} · Max=${sp.max_tokens}${spEffort}`)
            : 'ปิด (ใช้ค่าจาก ST)';

        statusEl.innerHTML = `
            <div class="cad-status-top">
                <span class="cad-pill ${badgeClass}">${esc(statusText)}</span>
                <span class="cad-pill cad-pill-muted">${esc(beatDef.label)}</span>
                ${effortPill}
                <span class="cad-pill cad-pill-muted">HUD: ${esc(hudText)}</span>
                <span class="cad-pill cad-pill-muted">${esc(rutText)}</span>
            </div>
            <div class="cad-status-meta">
                <span>โมเดล: <b>${esc(modelName || 'ยังไม่เชื่อมต่อ')}</b></span>
                <span>Adapter: <b>${esc(adapterText)}</b> · เกราะไทย: <b>${esc(optionLabel('thaiGuard', resolved.effective.activeThaiGuard))}</b></span>
                <span>Sampling: <b>${esc(samplingText)}</b></span>
            </div>
            <div class="cad-status-note">${esc(statusNote)}</div>
        `;
    }
}

// ───────────────────────── Shared Quick Beat Bar & HUD Cards ─────────────────────────

function renderBeatBarInto(el, beatMode) {
    if (!el) return;
    const deepThinkOn = Boolean(H.getDeepThinkNext?.());
    const beatHtml = BEAT_MODES.map(m => `
        <button type="button" class="cad-beat-chip ${beatMode === m.id ? 'is-active' : ''}" data-cad-beat="${esc(m.id)}" title="${esc(m.title)}">
            <i class="fa-solid ${esc(m.icon)}" aria-hidden="true"></i>
            <span>${esc(m.label)}</span>
        </button>
    `).join('');
    const deepThinkHtml = `
        <button type="button" class="cad-beat-chip ${deepThinkOn ? 'is-active' : ''}" data-cad-deep-think="1" aria-pressed="${deepThinkOn}" title="เปิด/ปิด Deep ค้างไว้ทุกเทิร์น: ใช้ Reasoning ระดับ high พร้อม [Deep Scene Craft]">
            <i class="fa-solid fa-brain" aria-hidden="true"></i>
            <span>Deep</span>
        </button>
    `;
    el.innerHTML = beatHtml + deepThinkHtml;
    el.querySelectorAll('[data-cad-beat]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            H.setBeatMode(btn.getAttribute('data-cad-beat'));
        });
    });
    el.querySelector('[data-cad-deep-think]')?.addEventListener('click', e => {
        e.preventDefault();
        H.setDeepThinkNext?.(!H.getDeepThinkNext?.());
    });
}

function formatDeltaBadge(delta) {
    if (!delta) return '';
    const cls = delta > 0 ? 'cad-delta-pos' : 'cad-delta-neg';
    const sign = delta > 0 ? `+${delta}` : String(delta);
    return `<span class="cad-delta ${cls}">${esc(sign)}</span>`;
}

function renderBarRow(label, metric, deltaOverride) {
    if (!metric) return '';
    const pct = metric.max > 0
        ? Math.max(0, Math.min(100, Math.round((metric.current / metric.max) * 100)))
        : 0;
    const delta = deltaOverride ?? metric.delta ?? 0;
    const fillClasses = ['cad-bar-fill'];
    if (label === 'HP') {
        fillClasses.push('cad-bar-hp');
        if (pct < 25) fillClasses.push('is-danger');
        else if (pct < 50) fillClasses.push('is-warn');
    } else if (label === 'MP') {
        fillClasses.push('cad-bar-mp');
    }
    return `
        <div class="cad-bar-row">
            <div class="cad-bar-head">
                <span class="cad-bar-label">${esc(label)}</span>
                <span class="cad-bar-val">${esc(metric.current)} / ${esc(metric.max)} ${formatDeltaBadge(delta)}</span>
            </div>
            <div class="cad-bar-track"><div class="${fillClasses.join(' ')}" style="width:${pct}%"></div></div>
        </div>
    `;
}

let cueFoldState = { msgKey: '', expanded: false };

function buildCueMsgKey(sceneCues) {
    const firstAction = sceneCues?.actions?.[0]?.move || '';
    const wcMove = sceneCues?.wildcard?.move || '';
    return `${sceneCues?.messageIndex ?? -1}:${sceneCues?.count ?? 0}:${firstAction}:${wcMove}`;
}

function resolveCueExpanded(sceneCues, settings) {
    const msgKey = buildCueMsgKey(sceneCues);
    if (cueFoldState.msgKey !== msgKey) {
        cueFoldState = { msgKey, expanded: Boolean(settings?.cueDefaultExpanded) };
    }
    return cueFoldState.expanded;
}

function renderSceneCueCardHtml(sceneCues, settings, { themeId, ornHtml } = {}) {
    try {
        if (!sceneCues || !sceneCues.count) return '';
        const actions = Array.isArray(sceneCues.actions) ? sceneCues.actions : [];
        const wc = sceneCues.wildcard || null;
        if (!actions.length && !wc) return '';

        const expanded = resolveCueExpanded(sceneCues, settings);
        const countLabel = wc ? `${actions.length}+1` : `${actions.length}`;

        const actionsHtml = actions.map((item, idx) => `
            <button type="button" class="cad-cue-card cad-cue-action" data-cad-cue-type="A" data-cad-cue-idx="${idx}">
                <span class="cad-cue-text">
                    <span class="cad-cue-move">${esc(item.move)}</span>
                    ${item.subtext ? `<span class="cad-cue-sub"><span class="cad-cue-arrow" aria-hidden="true">↳</span> ${esc(item.subtext)}</span>` : ''}
                </span>
                <i class="fa-solid fa-pen-to-square cad-cue-icon" aria-hidden="true"></i>
            </button>
        `).join('');

        const dividerHtml = (actions.length && wc)
            ? '<div class="cad-cue-divider" aria-hidden="true"><span>พลิกฉาก</span></div>'
            : '';

        const wildcardHtml = wc ? `
            <button type="button" class="cad-cue-card cad-cue-wildcard" data-cad-cue-type="W">
                <span class="cad-cue-wc-badge"><i class="fa-solid fa-shuffle" aria-hidden="true"></i><span>พลิกฉาก</span></span>
                <span class="cad-cue-move">${esc(wc.move)}</span>
                ${wc.subtext ? `<span class="cad-cue-sub"><span class="cad-cue-arrow" aria-hidden="true">↳</span> ${esc(wc.subtext)}</span>` : ''}
            </button>
        ` : '';

        return `
            <div class="cad-card cad-hud-card cad-hud-cue ${expanded ? 'is-expanded' : ''}" data-cad-cue-root>
                ${ornHtml || ''}
                <button type="button" class="cad-cue-toggle" data-cad-cue-toggle aria-expanded="${expanded ? 'true' : 'false'}">
                    <span class="cad-cue-toggle-left">
                        <i class="fa-solid fa-compass" aria-hidden="true"></i>
                        <span class="cad-cue-title">ทางเลือกฉาก</span>
                        <span class="cad-cue-count">${esc(countLabel)}</span>
                    </span>
                    <i class="fa-solid fa-chevron-down cad-cue-chevron" aria-hidden="true"></i>
                </button>
                <div class="cad-cue-body" ${expanded ? '' : 'hidden'}>
                    ${actionsHtml}
                    ${dividerHtml}
                    ${wildcardHtml}
                </div>
            </div>
        `;
    } catch {
        return '';
    }
}

function bindHudCueInteractions(container, sceneCues, { closeSheet = false } = {}) {
    if (!container) return;
    const root = container.querySelector('[data-cad-cue-root]');
    if (!root) return;

    // Passive touchstart enables iOS WebKit :active press feedback without interfering with scroll
    root.addEventListener('touchstart', () => {}, { passive: true });

    const toggleBtn = root.querySelector('[data-cad-cue-toggle]');
    const cueBody = root.querySelector('.cad-cue-body');
    toggleBtn?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        const next = !root.classList.contains('is-expanded');
        root.classList.toggle('is-expanded', next);
        toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
        if (cueBody) cueBody.hidden = !next;
        cueFoldState = {
            msgKey: buildCueMsgKey(sceneCues),
            expanded: next,
        };
    });

    root.querySelectorAll('.cad-cue-card').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            const type = btn.getAttribute('data-cad-cue-type');
            let cue = null;
            if (type === 'W') {
                cue = sceneCues?.wildcard || null;
            } else {
                const idx = Number(btn.getAttribute('data-cad-cue-idx'));
                cue = Number.isInteger(idx) ? (sceneCues?.actions?.[idx] || null) : null;
            }
            if (!cue) return;

            root.querySelectorAll('.cad-cue-card.is-selected').forEach(el => el.classList.remove('is-selected'));
            btn.classList.add('is-selected');

            // Close #cad_hud BEFORE focusing #send_textarea so iOS keyboard doesn't resize an open 100dvh sheet;
            // when staying inside #cad_overlay preview, skip focusing so keyboard doesn't pop over the overlay.
            if (closeSheet) {
                closeHudSheet();
            }
            const result = H?.applySceneCue?.(cue, { focusInput: closeSheet });
            if (!result?.ok) return;

            globalThis.toastr?.info(
                result.sent ? 'ส่งข้อความแล้ว' : 'ใส่ลงช่องพิมพ์แล้ว',
                'Cadence',
                { timeOut: 1600 },
            );
        });
    });
}

function renderHudCompactNote(icon, text) {
    return `
        <div class="cad-hud-compact-note">
            <i class="fa-solid ${icon}" aria-hidden="true"></i>
            <span>${esc(text)}</span>
        </div>
    `;
}

function renderHudCardsHtml(hud, hudState, sceneCues, settings, { compactSheet = false } = {}) {
    const cards = [];
    const { keys, cueEnabled } = hud.schema;
    const hasStatusHud = keys.length > 0;

    if (hud.autoYielded) {
        const reason = hud.autoYieldReason;
        const note = cueEnabled
            ? `หลบสถานะให้ HUD ของบอท (${reason}) · เปิดเฉพาะทางเลือกฉาก`
            : `หลบให้ HUD ของบอท (${reason})`;
        cards.push(renderHudCompactNote('fa-shield-halved', note));
    } else if (!hasStatusHud && !cueEnabled) {
        if (compactSheet) {
            return renderHudCompactNote('fa-wave-square', 'โหมดคุมจังหวะ · ปิดโมดูล HUD ไว้');
        }
        return `
            <div class="cad-empty">
                <i class="fa-solid fa-gauge"></i>
                <p><b>ยังไม่ได้เปิดโมดูล HUD สำหรับแชทนี้</b></p>
                <p class="cad-hint">แตะ <b>แก้ไข</b> เพื่อเลือกชุด HUD (ฉากทั่วไป / โรแมนซ์ / RPG / กำหนดเอง)</p>
            </div>
        `;
    }

    const hasCueData = cueEnabled && sceneCues?.count > 0;
    const hasStatusData = hasStatusHud && hudState.hasData;
    if (hasStatusHud && !hasStatusData && !hasCueData) {
        const keyHint = ` (คีย์ที่เปิด: ${esc(keys.join(', '))})`;
        return `
            <div class="cad-empty">
                <i class="fa-solid fa-hourglass-half"></i>
                <p><b>พร้อมรับข้อมูล HUD (${esc(optionLabel('hudBundle', hud.schema.bundle))})</b></p>
                <p class="cad-hint">ยังไม่มีข้อมูลในแชทนี้ — ส่งข้อความถัดไปแล้ว Cadence จะดึงสถานะมาแสดงตรงนี้อัตโนมัติ${keyHint}</p>
            </div>
        `;
    }

    const themeId = hud.theme || DEFAULT_HUD_THEME;
    const ornHtml = getHudThemeOrnamentHtml(themeId);
    const titleRuleHtml = getHudTitleRuleHtml(themeId);
    const { scene, vibe, rpg, custom, lastDiff } = hudState;

    const renderers = {
        scene: () => {
            if (!hudState.hasData || !hud.schema.modules.includes('scene')) return '';
            const castActive = scene.cast.active
                .map(n => `<span class="cad-chip cad-chip-cast-active"><span class="cad-cast-dot" aria-hidden="true"></span>${esc(n)}</span>`)
                .join('');
            const castAmbient = scene.cast.ambient
                .map(n => `<span class="cad-chip cad-chip-dim">${esc(n)}</span>`)
                .join('');
            return `
                <div class="cad-card cad-hud-card cad-hud-scene">
                    ${ornHtml}
                    ${getHudCardArtHtml(themeId, 'scene')}
                    <div class="cad-card-title"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ฉากปัจจุบัน (Scene)</div>
                    ${titleRuleHtml}
                    ${(scene.loc || scene.time) ? `
                        <div class="cad-scene-banner">
                            <div class="cad-scene-loc">${esc(scene.loc || 'ไม่ระบุสถานที่')}</div>
                            ${scene.time ? `<span class="cad-scene-time">${esc(scene.time)}</span>` : ''}
                        </div>
                    ` : ''}
                    <div class="cad-kv-list">
                        ${scene.pos ? `<div class="cad-kv"><span class="cad-k">ท่าทาง</span><span class="cad-v">${esc(scene.pos)}</span></div>` : ''}
                        ${(castActive || castAmbient) ? `<div class="cad-kv"><span class="cad-k">ตัวละคร</span><span class="cad-v cad-chip-wrap">${castActive}${castAmbient}</span></div>` : ''}
                    </div>
                </div>
            `;
        },
        vibe: () => {
            if (!hudState.hasData || !hud.schema.modules.includes('vibe')) return '';
            const hasVibe = vibe.outfit || vibe.mood || vibe.dist || vibe.note;
            if (!hasVibe) return '';
            const hasPair = Boolean(vibe.mood || vibe.dist);
            return `
                <div class="cad-card cad-hud-card cad-hud-vibe">
                    ${ornHtml}
                    ${getHudCardArtHtml(themeId, 'vibe')}
                    <div class="cad-card-title"><i class="fa-solid fa-heart" aria-hidden="true"></i> บรรยากาศ (Vibe)</div>
                    ${titleRuleHtml}
                    ${hasPair ? `
                        <div class="cad-vibe-pair">
                            ${vibe.mood ? `<div class="cad-pair-cell"><span class="cad-pair-k">อารมณ์</span><span class="cad-pair-v">${esc(vibe.mood)}</span></div>` : ''}
                            ${vibe.dist ? `<div class="cad-pair-cell"><span class="cad-pair-k">ระยะห่าง</span><span class="cad-pair-v">${esc(vibe.dist)}</span></div>` : ''}
                        </div>
                    ` : ''}
                    <div class="cad-kv-list">
                        ${vibe.outfit ? `<div class="cad-kv"><span class="cad-k">การแต่งกาย</span><span class="cad-v">${esc(vibe.outfit)}</span></div>` : ''}
                    </div>
                    ${vibe.note ? `<div class="cad-vibe-note"><span class="cad-vibe-note-k">จุดจำ</span><span class="cad-vibe-note-v">${esc(vibe.note)}</span></div>` : ''}
                </div>
            `;
        },
        rpg: () => {
            if (!hudState.hasData || !hud.schema.modules.includes('rpg')) return '';
            const showMp = Boolean(rpg.mp && (rpg.mp.max > 0 || rpg.mp.current > 0));
            const hasRpg = rpg.hp || showMp || rpg.st.length || rpg.hand || rpg.inv.length || rpg.gold;
            if (!hasRpg) return '';
            const addedSet = new Set((lastDiff.invAdded || []).map(x => x.toLowerCase()));
            const invHtml = rpg.inv.map(item => {
                const isNew = addedSet.has(item.toLowerCase());
                return `<span class="cad-chip ${isNew ? 'cad-chip-accent' : ''}">${esc(item)}</span>`;
            }).join('');
            const removedHtml = (lastDiff.invRemoved || [])
                .map(item => `<span class="cad-chip cad-chip-removed">-${esc(item)}</span>`)
                .join('');
            const stHtml = rpg.st.map(s => `<span class="cad-chip">${esc(s)}</span>`).join('');
            const hasPair = Boolean(rpg.gold || rpg.hand);

            return `
                <div class="cad-card cad-hud-card cad-hud-rpg">
                    ${ornHtml}
                    ${getHudCardArtHtml(themeId, 'rpg')}
                    <div class="cad-card-title"><i class="fa-solid fa-shield" aria-hidden="true"></i> สถานะและไอเทมตัวเอก (RPG)</div>
                    ${titleRuleHtml}
                    ${renderBarRow('HP', rpg.hp, lastDiff.hpDelta)}
                    ${showMp ? renderBarRow('MP', rpg.mp, lastDiff.mpDelta) : ''}
                    ${hasPair ? `
                        <div class="cad-rpg-pair">
                            ${rpg.gold ? `<div class="cad-pair-cell"><span class="cad-pair-k">เงิน</span><span class="cad-pair-v">${esc(rpg.gold.value)}${rpg.gold.unit ? ' ' + esc(rpg.gold.unit) : ''} ${formatDeltaBadge(lastDiff.goldDelta)}</span></div>` : ''}
                            ${rpg.hand ? `<div class="cad-pair-cell"><span class="cad-pair-k">ในมือ</span><span class="cad-pair-v">${esc(rpg.hand)}</span></div>` : ''}
                        </div>
                    ` : ''}
                    <div class="cad-kv-list">
                        ${stHtml ? `<div class="cad-kv"><span class="cad-k">สถานะ</span><span class="cad-v cad-chip-wrap">${stHtml}</span></div>` : ''}
                        ${(invHtml || removedHtml) ? `<div class="cad-kv"><span class="cad-k">กระเป๋า</span><span class="cad-v cad-chip-wrap">${invHtml}${removedHtml}</span></div>` : ''}
                    </div>
                </div>
            `;
        },
        custom: () => {
            if (!hudState.hasData || !hud.schema.customFields.length) return '';
            const customRows = [];
            for (const f of hud.schema.customFields) {
                const val = custom[f.key];
                if (!val) continue;
                if (f.type === 'bar') {
                    customRows.push(renderBarRow(f.label, val, lastDiff.customDeltas?.[f.key]));
                } else if (f.type === 'counter') {
                    customRows.push(`<div class="cad-kv"><span class="cad-k">${esc(f.label)}</span><span class="cad-v">${esc(val.value)}${val.unit ? ' ' + esc(val.unit) : ''} ${formatDeltaBadge(lastDiff.customDeltas?.[f.key])}</span></div>`);
                } else if (f.type === 'list' && val.items?.length) {
                    const chips = val.items.map(i => `<span class="cad-chip">${esc(i)}</span>`).join('');
                    customRows.push(`<div class="cad-kv"><span class="cad-k">${esc(f.label)}</span><span class="cad-v cad-chip-wrap">${chips}</span></div>`);
                } else if (f.type === 'text' && val.text) {
                    customRows.push(`<div class="cad-kv"><span class="cad-k">${esc(f.label)}</span><span class="cad-v">${esc(val.text)}</span></div>`);
                }
            }
            if (!customRows.length) return '';
            return `
                <div class="cad-card cad-hud-card cad-hud-custom">
                    ${ornHtml}
                    ${getHudCardArtHtml(themeId, 'custom')}
                    <div class="cad-card-title"><i class="fa-solid fa-sliders" aria-hidden="true"></i> ค่ากำหนดเอง</div>
                    ${titleRuleHtml}
                    <div class="cad-kv-list">${customRows.join('')}</div>
                </div>
            `;
        },
        cad_cue: () => {
            if (!cueEnabled) return '';
            if (!hasStatusHud && !hasCueData) {
                return renderHudCompactNote('fa-hourglass-half', 'รอทางเลือกฉากจากข้อความถัดไป');
            }
            return renderSceneCueCardHtml(sceneCues, settings, { themeId, ornHtml });
        },
    };

    const order = Array.isArray(hud.schema.order) && hud.schema.order.length ? hud.schema.order : DEFAULT_HUD_ORDER;
    for (const id of order) {
        const html = renderers[id]?.();
        if (html) cards.push(html);
    }

    if (hasStatusData || hasCueData) {
        const metaLeft = hasStatusData
            ? `ข้อความ #${hudState.lastMessageIndex + 1} · อัปเดต ${hudState.updatesCount} รอบ`
            : `ทางเลือกจากข้อความ #${sceneCues.messageIndex + 1}`;
        cards.push(`
            <div class="cad-hud-footer-wrap">
                ${getHudSheetFooterHtml(themeId)}
                <div class="cad-hud-meta">
                    <span>${esc(metaLeft)}</span>
                    <span>ตรงไทม์ไลน์</span>
                </div>
            </div>
        `);
    }
    return `<div class="cad-stack">${cards.join('')}</div>`;
}

// ───────────────────────── Bottom Sheet (#cad_hud) ─────────────────────────

function bindHudSwipeDismiss(sheet, zones) {
    let drag = null;
    for (const zone of zones) {
        if (!zone) continue;
        zone.addEventListener('pointerdown', e => {
            if (e.button !== undefined && e.button !== 0) return;
            if (e.target?.closest?.('button, a, input, select')) return;
            drag = { id: e.pointerId, startY: e.clientY, dy: 0, startTime: Date.now() };
            sheet.style.transition = 'none';
            try { zone.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        });
        zone.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.id) return;
            const dy = Math.max(0, e.clientY - drag.startY);
            drag.dy = dy;
            sheet.style.transform = dy > 0 ? `translateY(${Math.round(dy)}px)` : '';
        });
        const endDrag = e => {
            if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
            const { dy, startTime } = drag;
            drag = null;
            try { zone.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
            const elapsed = Math.max(1, Date.now() - startTime);
            const velocity = dy / elapsed;
            sheet.style.transition = '';
            if (dy >= 64 || (velocity > 0.45 && dy > 24)) {
                sheet.style.transform = '';
                closeHudSheet();
            } else {
                sheet.style.transform = '';
            }
        };
        zone.addEventListener('pointerup', endDrag);
        zone.addEventListener('pointercancel', endDrag);
    }
}

function ensureHudSheetElement() {
    let el = document.getElementById(HUD_SHEET_ID);
    if (el) return el;

    el = document.createElement('div');
    el.id = HUD_SHEET_ID;
    el.className = 'cad-hud-layer cad-hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Cadence HUD');
    el.innerHTML = `
        <div class="cad-backdrop" data-cad-hud-backdrop></div>
        <div class="cad-hud-sheet" data-hud-theme="clean">
            <div class="cad-sheet-handle" aria-hidden="true"></div>
            <div class="cad-hud-crown-slot" id="cad_hud_crown_slot"></div>
            <header class="cad-header cad-hud-header">
                <div class="cad-title-wrap">
                    <span id="cad_hud_emblem_slot">${getHudHeaderEmblemHtml(DEFAULT_HUD_THEME)}</span>
                    <div class="cad-title-col">
                        <div class="cad-title" id="cad_hud_title">HUD หน้าฉาก</div>
                        <div class="cad-subtitle" id="cad_hud_sub"></div>
                    </div>
                </div>
                <div class="cad-header-actions">
                    <button type="button" class="cad-icon-btn" id="cad_hud_edit_btn" aria-label="แก้ไข">
                        <i class="fa-solid fa-sliders" aria-hidden="true"></i>
                        <span>แก้ไข</span>
                    </button>
                    <button type="button" class="cad-icon-btn" id="cad_hud_close_btn" aria-label="ปิด">
                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                        <span>ปิด</span>
                    </button>
                </div>
            </header>
            <div id="cad_hud_divider_slot"></div>

            <section class="cad-beat-bar" id="cad_hud_beat_bar" aria-label="Beat Mode"></section>

            <main class="cad-content" id="cad_hud_body"></main>
        </div>
    `;

    el.addEventListener('touchstart', () => {}, { passive: true });

    const sheet = el.querySelector('.cad-hud-sheet');
    bindHudSwipeDismiss(sheet, [
        el.querySelector('#cad_hud_crown_slot'),
        el.querySelector('.cad-sheet-handle'),
        el.querySelector('.cad-hud-header'),
    ]);

    el.querySelector('[data-cad-hud-backdrop]')?.addEventListener('click', e => {
        e.stopPropagation();
        if (Date.now() - hudOpenedAt < 450) return;
        closeHudSheet();
    });

    el.querySelector('#cad_hud_close_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        closeHudSheet();
    });

    el.querySelector('#cad_hud_edit_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        closeHudSheet();
        openOverlay('hud');
    });

    document.body.appendChild(el);
    return el;
}

export function isHudSheetOpen() {
    const el = document.getElementById(HUD_SHEET_ID);
    return Boolean(el && !el.classList.contains('cad-hidden'));
}

export function openHudSheet() {
    try {
        if (isOverlayOpen()) closeOverlay();
        const el = ensureHudSheetElement();
        const sheet = el.querySelector('.cad-hud-sheet');
        hudOpenedAt = Date.now();
        el.classList.remove('cad-hidden');
        if (sheet) {
            sheet.style.transform = '';
            sheet.style.transition = '';
            sheet.classList.remove('is-open');
            requestAnimationFrame(() => sheet.classList.add('is-open'));
        }
        document.addEventListener('keydown', onKeyDown, true);
        H.diagnostics?.noteOpen('hud-sheet');
        safeRenderHudSheet();
    } catch (err) {
        document.getElementById(HUD_SHEET_ID)?.remove();
        H.diagnostics?.reportError('เปิดหน้าต่าง HUD ไม่ได้', err);
    }
}

export function closeHudSheet() {
    const el = document.getElementById(HUD_SHEET_ID);
    if (!el || el.classList.contains('cad-hidden')) return;
    const sheet = el.querySelector('.cad-hud-sheet');
    if (sheet) {
        sheet.classList.remove('is-open');
        sheet.style.transform = '';
        sheet.style.transition = '';
    }
    el.classList.add('cad-hidden');
    if (!isOverlayOpen()) document.removeEventListener('keydown', onKeyDown, true);
    H.diagnostics?.noteClose();
}

function safeRenderHudSheet() {
    try {
        const el = document.getElementById(HUD_SHEET_ID);
        if (!el) return;
        const { s, bot, beatMode, resolved, hud, hudState, sceneCues } = H.getCurrentResolved();
        const hasStatusHud = hud.schema.keys.length > 0;
        const { cueEnabled } = hud.schema;
        const themeId = hud.theme || DEFAULT_HUD_THEME;
        const sheet = el.querySelector('.cad-hud-sheet');
        const crownHtml = getHudSheetCrownHtml(themeId);
        if (sheet) {
            sheet.dataset.hudTheme = themeId;
            sheet.classList.toggle('has-crown', Boolean(crownHtml));
            sheet.classList.toggle('is-compact', !hasStatusHud && !cueEnabled);
        }

        const crownSlot = el.querySelector('#cad_hud_crown_slot');
        if (crownSlot) crownSlot.innerHTML = crownHtml;

        const emblemSlot = el.querySelector('#cad_hud_emblem_slot');
        if (emblemSlot) emblemSlot.innerHTML = getHudHeaderEmblemHtml(themeId);

        const title = el.querySelector('#cad_hud_title');
        if (title) title.textContent = hasStatusHud ? 'HUD หน้าฉาก' : 'คุมจังหวะ';
        const sub = el.querySelector('#cad_hud_sub');
        if (sub) {
            const labels = [bot.name || 'ไม่มีบอท'];
            if (hasStatusHud) {
                labels.push(formatHudSummaryLabel(resolved.raw.hudBundle, hud.schema));
            } else {
                if (hud.autoYielded) labels.push('หลบ HUD บอท');
                if (cueEnabled) labels.push('ทางเลือกฉาก');
                if (!hud.autoYielded && !cueEnabled) labels.push('โหมดจังหวะ');
            }
            sub.textContent = labels.join(' · ');
        }
        const divSlot = el.querySelector('#cad_hud_divider_slot');
        if (divSlot) divSlot.innerHTML = getHudHeaderDividerHtml(themeId);

        renderBeatBarInto(el.querySelector('#cad_hud_beat_bar'), beatMode);
        const body = el.querySelector('#cad_hud_body');
        if (body) {
            body.innerHTML = renderHudCardsHtml(hud, hudState, sceneCues, s, { compactSheet: true });
            bindHudCueInteractions(body, sceneCues, { closeSheet: true });
        }
    } catch (err) {
        H.diagnostics?.reportError('แสดงผล HUD ไม่สำเร็จ', err);
        const body = document.getElementById('cad_hud_body');
        if (body) body.innerHTML = `<div class="cad-empty cad-error-box"><i class="fa-solid fa-triangle-exclamation"></i><p>แสดงผล HUD ไม่สำเร็จ: ${esc(err?.message || err)}</p></div>`;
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
                    <button type="button" class="cad-icon-btn cad-hidden" id="cad_back_btn" aria-label="กลับ">
                        <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
                        <span>กลับ</span>
                    </button>
                    <i class="fa-solid fa-wave-square cad-brand-icon" id="cad_brand_icon" aria-hidden="true"></i>
                    <div class="cad-title-col">
                        <div class="cad-title" id="cad_ov_title">Cadence</div>
                        <div class="cad-subtitle" id="cad_ov_sub"></div>
                    </div>
                </div>
                <div class="cad-header-actions">
                    <button type="button" class="cad-icon-btn" id="cad_open_launcher_sub_btn" aria-label="แต่งปุ่มลอย" title="แต่งปุ่มลอย">
                        <i class="fa-solid fa-swatchbook" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="cad-icon-btn" id="cad_close_btn" aria-label="ปิด">
                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                        <span>ปิด</span>
                    </button>
                </div>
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

    ov.addEventListener('touchstart', () => {}, { passive: true });

    ov.querySelector('[data-cad-backdrop]')?.addEventListener('click', e => {
        e.stopPropagation();
        if (Date.now() - openedAt < 450) return;
        closeOverlay();
    });

    ov.querySelector('#cad_back_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        exitSubView();
    });

    ov.querySelector('#cad_open_launcher_sub_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        activeSubView = 'launcher';
        safeRenderOverlay();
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
            activeSubView = null;
            worldClearConfirm = false;
            activeTab = tab;
            H.getSettings().lastTab = tab;
            H.saveSettings();
            safeRenderOverlay();
        });
    });

    document.body.appendChild(ov);
    return ov;
}

function exitSubView() {
    if (!activeSubView) return;
    preflightState.abortCtrl?.abort();
    oppGenState.abortCtrl?.abort();
    greetingState?.controller?.abort();
    if (greetingState) greetingState.controller = null;
    preflightState.runningAi = false;
    oppGenState.runningAi = false;
    if (activeSubView === 'preflight' || activeSubView === 'opposition') activeTab = 'world';
    activeSubView = null;
    safeRenderOverlay();
}

function onKeyDown(e) {
    if (e.key !== 'Escape') return;
    if (isHudSheetOpen()) {
        e.preventDefault();
        e.stopPropagation();
        closeHudSheet();
    } else if (isOverlayOpen()) {
        e.preventDefault();
        e.stopPropagation();
        // Escape steps back from in-panel sub-view before closing the panel
        if (activeSubView) exitSubView();
        else closeOverlay();
    }
}

export function isOverlayOpen() {
    const ov = document.getElementById(OVERLAY_ID);
    return Boolean(ov && !ov.classList.contains('cad-hidden'));
}

export function openOverlay(tab, subView = null) {
    try {
        if (isHudSheetOpen()) closeHudSheet();
        const ov = ensureOverlayElement();
        activeSubView = ['preflight', 'opposition', 'launcher'].includes(subView) ? subView : null;
        if (tab && ['rhythm', 'world', 'hud'].includes(tab)) {
            activeTab = tab;
            H.getSettings().lastTab = tab;
            H.saveSettings();
        }
        if (activeScope === 'chat' && !H.hasChat()) {
            activeScope = H.currentBotInfo().key ? 'bot' : 'global';
        }

        openedAt = Date.now();
        ov.classList.remove('cad-hidden');
        document.addEventListener('keydown', onKeyDown, true);
        H.diagnostics?.noteOpen(activeSubView || activeTab);

        // Force live preset inspection every time the panel opens (TauriTavern / profile switch safe)
        H.getPresetStatus?.();
        if (activeSubView === 'preflight') {
            openPreflightSubView();
        } else {
            safeRenderOverlay();
        }
    } catch (err) {
        document.getElementById(OVERLAY_ID)?.remove();
        H.diagnostics?.reportError('เปิดแผง Cadence ไม่ได้', err);
    }
}

export function closeOverlay() {
    launcherPreviewResize?.disconnect();
    launcherPreviewResize = null;
    const ov = document.getElementById(OVERLAY_ID);
    if (!ov || ov.classList.contains('cad-hidden')) return;
    preflightState.abortCtrl?.abort();
    oppGenState.abortCtrl?.abort();
    greetingState?.controller?.abort();
    if (greetingState) greetingState.controller = null;
    preflightState.runningAi = false;
    oppGenState.runningAi = false;
    activeSubView = null;
    worldClearConfirm = false;
    ov.classList.add('cad-hidden');
    if (!isHudSheetOpen()) document.removeEventListener('keydown', onKeyDown, true);
    H.diagnostics?.noteClose();
}

export function refreshUI() {
    if (H?.currentBotInfo) {
        const { key } = H.currentBotInfo();
        const changedBot = preflightState.botKey !== key;
        syncScanBot(key);
        if (changedBot && ['preflight', 'opposition'].includes(activeSubView)) {
            activeSubView = null;
            activeTab = 'world';
        }
    }
    if (greetingState) syncGreetingTranslator();
    refreshSettingsDrawer();
    if (isOverlayOpen()) safeRenderOverlay();
    if (isHudSheetOpen()) safeRenderHudSheet();
}

function safeRenderOverlay() {
    try {
        renderOverlay();
    } catch (err) {
        H.diagnostics?.reportError(`แสดงแท็บ ${activeTab} ไม่สำเร็จ`, err);
        activeSubView = null;
        if (activeTab !== 'rhythm') {
            activeTab = 'rhythm';
            H.getSettings().lastTab = 'rhythm';
            H.saveSettings();
            try {
                renderOverlay();
                return;
            } catch (err2) {
                err = err2;
            }
        }
        const body = document.getElementById('cad_ov_body');
        if (body) {
            body.innerHTML = `<div class="cad-empty cad-error-box"><i class="fa-solid fa-triangle-exclamation"></i><p>แสดงผลไม่สำเร็จ: ${esc(err?.message || err)}</p></div>`;
        }
    }
}

function renderOverlay() {
    const ov = document.getElementById(OVERLAY_ID);
    if (!ov) return;

    const { s, bot, botEntry, chatMeta, modelName, resolved, world, beatMode, hud, hudState, sceneCues, ouroborosTiming } = H.getCurrentResolved();
    syncScanBot(bot.key);
    const chatReady = H.hasChat();
    const botReady = Boolean(bot.key);

    const backBtn = ov.querySelector('#cad_back_btn');
    const brandIcon = ov.querySelector('#cad_brand_icon');
    const launchSubBtn = ov.querySelector('#cad_open_launcher_sub_btn');
    const titleEl = ov.querySelector('#cad_ov_title');
    const subEl = ov.querySelector('#cad_ov_sub');
    const beatBar = ov.querySelector('#cad_beat_bar');
    const scopeBar = ov.querySelector('#cad_scope_bar');
    const tabBar = ov.querySelector('#cad_ov_tabs');

    const inSub = Boolean(activeSubView);
    backBtn?.classList.toggle('cad-hidden', !inSub);
    brandIcon?.classList.toggle('cad-hidden', inSub);
    launchSubBtn?.classList.toggle('cad-hidden', inSub);
    beatBar?.classList.toggle('cad-hidden', inSub);
    scopeBar?.classList.toggle('cad-hidden', inSub);
    tabBar?.classList.toggle('cad-hidden', inSub);

    if (titleEl) {
        titleEl.textContent = activeSubView === 'preflight'
            ? 'สแกนบอท (Pre-Flight)'
            : activeSubView === 'opposition'
                ? 'สร้างฝ่ายตรงข้าม'
                : activeSubView === 'launcher'
                    ? 'หน้าตาปุ่มลอย'
                    : 'Cadence';
    }

    if (subEl) {
        if (activeSubView === 'launcher') {
            subEl.textContent = 'เลือกระหว่างปุ่มเดียวกับแผงคุมจังหวะพร้อมพรีวิว';
        } else if (inSub) {
            subEl.textContent = `${bot.name || 'ไม่มีบอท'} · ${activeScope === 'chat' ? 'แชทนี้' : 'บอทนี้'}`;
        } else {
            subEl.textContent = `${modelName || 'ยังไม่เชื่อมต่อ'} · ${formatAdapterLabel(resolved.effective)}`;
        }
    }

    if (!inSub) {
        renderBeatBarInto(beatBar, beatMode);

        if (scopeBar) {
            const scopes = [
                { id: 'chat', label: 'แชทนี้', disabled: !chatReady },
                { id: 'bot', label: 'บอทนี้', disabled: !botReady },
                { id: 'global', label: 'ทั่วไป', disabled: false },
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
                            : 'กำลังแก้ค่าทั่วไป (ใช้กับทุกบอทที่ตั้งเป็น ตามค่าทั่วไป)'}
                </div>
            `;
            scopeBar.querySelectorAll('[data-cad-scope]').forEach(btn => {
                btn.addEventListener('click', e => {
                    e.preventDefault();
                    const sc = btn.getAttribute('data-cad-scope');
                    if (!sc) return;
                    activeScope = sc;
                    worldClearConfirm = false;
                    safeRenderOverlay();
                });
            });
        }

        ov.querySelectorAll('[data-cad-tab]').forEach(btn => {
            btn.classList.toggle('is-active', btn.getAttribute('data-cad-tab') === activeTab);
        });
    }

    const body = ov.querySelector('#cad_ov_body');
    if (!body) return;
    launcherPreviewResize?.disconnect();
    launcherPreviewResize = null;

    if (activeSubView === 'preflight') {
        renderPreflightSubView(body, { s, bot, botEntry, chatMeta });
    } else if (activeSubView === 'opposition') {
        renderOppositionSubView(body, { s, bot, botEntry, chatMeta, world, ouroborosTiming });
    } else if (activeSubView === 'launcher') {
        renderLauncherCustomizer(body, { compact: false });
    } else if (activeTab === 'rhythm') {
        renderRhythmTab(body, { s, bot, botEntry, chatMeta, resolved, world, beatMode, hud, hudState });
    } else if (activeTab === 'world') {
        renderWorldTab(body, { s, bot, botEntry, chatMeta, resolved, world, ouroborosTiming });
    } else {
        renderHudTab(body, { s, bot, botEntry, chatMeta, resolved, hud, hudState, sceneCues });
    }
}

const SURFACE_HINTS = Object.freeze({
    frosted: 'เบลอพื้นหลังโปร่งเบา',
    matte: 'พื้นทึบชัดบนภาพลายเยอะ',
    ghost: 'พื้นใสเหลือขอบกับไอคอน',
    medallion: 'กรอบสองชั้นแบบตราประทับ',
});

const BADGE_HINTS = Object.freeze({
    dot: 'แสดงจุดสีเล็กมุมปุ่มเมื่อออกจาก Auto',
    label: 'แสดงคำเช่น Hold / Drive / Lust',
    none: 'ไม่มีจุดหรือป้าย เปลี่ยนเฉพาะสีกรอบ',
});

/**
 * Reusable Sticky Live Preview Stage + Visual Tiles customizer for #cad_launcher.
 * Updates all states in-place without wiping DOM or jumping scroll position.
 */
function renderLauncherCustomizer(container, { compact = false } = {}) {
    if (!container || !H) return;
    const s = H.getSettings();
    const isCustomColor = s.launcherColorMode === 'custom';
    const bgVal = s.launcherBgColor || '#222026';
    const fgVal = s.launcherFgColor || '#f2efe9';
    let previewIdle = false;

    const expandRange = (key, label) => {
        const { min, max, step } = EXPAND_RANGES[key];
        return `<div class="cad-range-row">
            <label class="cad-label" for="cad_lc_${key}">${label}</label>
            <input type="range" id="cad_lc_${key}" class="cad-range" min="${min}" max="${max}" step="${step}">
            <output class="cad-range-val" for="cad_lc_${key}"></output>
        </div>`;
    };

    const badgeGlyphHtml = id => {
        if (id === 'dot') {
            return '<span class="cad-badge-glyph cad-badge-glyph-dot" aria-hidden="true"><span class="cad-bg-dot"></span></span>';
        }
        if (id === 'label') {
            return '<span class="cad-badge-glyph cad-badge-glyph-label" aria-hidden="true"><span class="cad-bg-pill">Drive</span></span>';
        }
        return '<span class="cad-badge-glyph cad-badge-glyph-none" aria-hidden="true"></span>';
    };

    container.innerHTML = `
        <div class="cad-stack ${compact ? 'cad-launch-compact' : ''}">
            <div class="cad-launch-sticky-dock">
                <div class="cad-card cad-launch-preview-card">
                    <div class="cad-status-top">
                        <div class="cad-card-title"><i class="fa-solid fa-eye" aria-hidden="true"></i> พรีวิวปุ่มลอย</div>
                        <span class="cad-launch-summary" id="cad_launch_summary"></span>
                    </div>
                    <div class="cad-launch-stage ${s.launcherShape === 'edge-tab' || s.launcherShape === 'rail' ? 'is-edge-docked' : ''}" id="cad_launch_stage">
                        <div class="cad-launch-mock-chat" aria-hidden="true">
                            <div class="cad-mock-msg">
                                <span class="cad-mock-name">เซราฟิน</span>
                                <span class="cad-mock-line">ฝนโปรยลงบนหลังคาไม้เบาๆ ขณะแสงตะเกียงไหววูบ</span>
                            </div>
                            <div class="cad-mock-msg cad-mock-msg-user">
                                <span class="cad-mock-line">“ถ้างั้นเราพักตรงนี้ก่อนดีไหม?”</span>
                            </div>
                        </div>
                        <div class="cad-launch-edge-rail" aria-hidden="true"></div>
                        <div class="cad-launch cad-launch-preview" id="cad_launch_preview" data-edge="right" aria-hidden="true">
                            <span class="cad-launch-glass" aria-hidden="true"></span>
                            <i class="fa-solid fa-wave-square cad-launch-icon" aria-hidden="true"></i>
                            <span class="cad-launch-pill-label" hidden></span>
                            <span class="cad-launch-dot" aria-hidden="true" hidden></span>
                            <span class="cad-launch-badge" hidden></span>
                        </div>
                        <div id="cad_expand_preview" hidden></div>
                    </div>
                    <small class="cad-hint" id="cad_expand_size_hint" hidden></small>
                    <small class="cad-hint cad-launch-autoswitch-hint" id="cad_launch_autoswitch_hint" hidden></small>
                    <div class="cad-lp-beat-row" aria-label="ทดสอบสถานะ Beat">
                        <div class="cad-lp-beat-row" id="cad_compact_preview_beats">
                        ${BEAT_MODES.map(m => `
                            <button type="button" class="cad-lp-beat-chip ${launcherPreviewBeat === m.id ? 'is-active' : ''}" data-cad-lp-beat="${esc(m.id)}">
                                ${esc(m.badge || 'Auto')}
                            </button>
                        `).join('')}
                        </div>
                        <button type="button" class="cad-lp-beat-chip cad-lp-idle-chip" id="cad_lp_idle_toggle">
                            <i class="fa-solid fa-moon" aria-hidden="true"></i> ลองดูตอนหรี่
                        </button>
                    </div>
                </div>
            </div>

            <div class="cad-card">
                <label class="cad-label" for="cad_lc_mode">โหมดปุ่มลอย</label>
                <select id="cad_lc_mode">
                    <option value="compact">Compact · ปุ่มเดียว</option>
                    <option value="expand">Expand · แผงคุมจังหวะ</option>
                </select>
            </div>

            <div class="cad-card" id="cad_expand_settings" hidden>
                <label class="cad-label" for="cad_lc_expand_layout">รูปแบบแผง</label>
                <select id="cad_lc_expand_layout">
                    ${EXPAND_LAYOUTS.map(layout => `<option value="${layout}">${layout[0].toUpperCase() + layout.slice(1)}</option>`).join('')}
                </select>
                ${expandRange('expandScale', 'ขนาดแผง')}
                ${expandRange('expandIconSize', 'ขนาดไอคอน')}
                <button type="button" class="menu_button cad-btn" id="cad_lc_expand_reset_size">คืนขนาดเดิม</button>
                <label class="cad-check-row">
                    <input type="checkbox" id="cad_lc_expand_labels">
                    <span>แสดงชื่อใต้ไอคอน</span>
                </label>
                <label class="cad-check-row">
                    <input type="checkbox" id="cad_lc_expand_chat_only" aria-describedby="cad_lc_expand_chat_only_hint">
                    <span>แสดงเฉพาะหน้าแชท (Chat Only)</span>
                </label>
                <small class="cad-hint" id="cad_lc_expand_chat_only_hint">ซ่อนแผง Expand ชั่วคราวเมื่อเปิดเมนูหรือหน้าต่างอื่น แล้วแสดงอีกครั้งเมื่อกลับมาแชท</small>
                <label class="cad-label" for="cad_lc_expand_theme">ธีมแผง</label>
                <select id="cad_lc_expand_theme">
                    ${HUD_THEMES.map(theme => `<option value="${theme.id}">${esc(theme.label)}</option>`).join('')}
                </select>
                ${expandRange('expandBlur', 'เบลอพื้นหลัง')}
                ${expandRange('expandOpacity', 'ความทึบพื้นหลัง')}
            </div>

            <div class="cad-stack" id="cad_compact_settings">
            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-shapes" aria-hidden="true"></i> รูปทรงปุ่มลอย</div>
                <div class="cad-tile-grid cad-tile-grid-3">
                    ${LAUNCH_SHAPES.map(sh => `
                        <button type="button" class="cad-tile-btn ${s.launcherShape === sh.id ? 'is-active' : ''}" data-cad-l-shape="${esc(sh.id)}">
                            <span class="cad-shape-glyph cad-glyph-${esc(sh.id)}" aria-hidden="true"></span>
                            <span class="cad-tile-label">${esc(sh.label)}</span>
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-layer-group" aria-hidden="true"></i> พื้นผิว</div>
                <div class="cad-tile-grid cad-tile-grid-2">
                    ${LAUNCH_SURFACES.map(sf => `
                        <button type="button" class="cad-tile-btn ${s.launcherSurface === sf.id ? 'is-active' : ''}" data-cad-l-surface="${esc(sf.id)}">
                            <span class="cad-surface-swatch cad-swatch-${esc(sf.id)}" aria-hidden="true"></span>
                            <span class="cad-tile-label">${esc(sf.label)}</span>
                            <span class="cad-tile-desc">${esc(SURFACE_HINTS[sf.id] || '')}</span>
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-bell" aria-hidden="true"></i> ตัวบอกสถานะ Beat</div>
                <div class="cad-tile-grid cad-tile-grid-3">
                    ${LAUNCH_BADGES.map(b => `
                        <button type="button" class="cad-tile-btn ${s.launcherBadge === b.id ? 'is-active' : ''}" data-cad-l-badge="${esc(b.id)}">
                            ${badgeGlyphHtml(b.id)}
                            <span class="cad-tile-label">${esc(b.label)}</span>
                            <span class="cad-tile-desc">${esc(BADGE_HINTS[b.id] || '')}</span>
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-icons" aria-hidden="true"></i> ไอคอนกลางปุ่ม</div>
                <small class="cad-hint">เลือก "ตาม Beat" เพื่อให้ไอคอนเปลี่ยนตามโหมด หรือเลือกสัญลักษณ์ประจำตัวไว้คงที่</small>
                <div class="cad-icon-grid">
                    ${LAUNCH_ICONS.map(ic => `
                        <button type="button" class="cad-icon-chip ${s.launcherIcon === ic.id ? 'is-active' : ''}" data-cad-l-icon="${esc(ic.id)}">
                            <i class="fa-solid ${esc(ic.icon)}" aria-hidden="true"></i>
                            <span>${esc(ic.label)}</span>
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-sliders" aria-hidden="true"></i> ขนาดและความเข้ม</div>
                <div class="cad-range-row">
                    <label class="cad-label" for="cad_lc_size">ขนาด</label>
                    <input type="range" id="cad_lc_size" class="cad-range" min="${LAUNCH_SIZE.min}" max="${LAUNCH_SIZE.max}" step="1" value="${esc(s.launcherSize)}">
                    <span class="cad-range-val" id="cad_lc_size_val">${esc(s.launcherSize)}px</span>
                </div>
                <div class="cad-range-row">
                    <label class="cad-label" for="cad_lc_icon_scale">ขนาดไอคอน</label>
                    <input type="range" id="cad_lc_icon_scale" class="cad-range" min="${LAUNCH_ICON_SCALE.min}" max="${LAUNCH_ICON_SCALE.max}" step="${LAUNCH_ICON_SCALE.step}" value="${esc(s.launcherIconScale ?? LAUNCH_ICON_SCALE.def)}">
                    <span class="cad-range-val" id="cad_lc_icon_scale_val">${esc(s.launcherIconScale ?? LAUNCH_ICON_SCALE.def)}%</span>
                </div>
                <div class="cad-range-row">
                    <label class="cad-label" for="cad_lc_opacity">ความเข้ม</label>
                    <input type="range" id="cad_lc_opacity" class="cad-range" min="${LAUNCH_OPACITY.min}" max="${LAUNCH_OPACITY.max}" step="1" value="${esc(s.launcherOpacity)}">
                    <span class="cad-range-val" id="cad_lc_opacity_val">${esc(s.launcherOpacity)}%</span>
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-palette" aria-hidden="true"></i> โหมดสีปุ่มลอย</div>
                <div class="cad-seg">
                    <button type="button" class="cad-seg-btn ${!isCustomColor ? 'is-active' : ''}" data-cad-l-cmode="auto">ปรับตามธีม</button>
                    <button type="button" class="cad-seg-btn ${isCustomColor ? 'is-active' : ''}" data-cad-l-cmode="custom">เลือกสีเอง</button>
                </div>
                <div class="cad-color-row" id="cad_lc_custom_colors" ${isCustomColor ? '' : 'hidden'}>
                    <label class="cad-color-pick">
                        <span>พื้นปุ่ม</span>
                        <input type="color" id="cad_lc_bg_color" value="${esc(bgVal)}">
                    </label>
                    <label class="cad-color-pick">
                        <span>ไอคอน</span>
                        <input type="color" id="cad_lc_fg_color" value="${esc(fgVal)}">
                    </label>
                    <button type="button" class="menu_button cad-btn" id="cad_lc_color_reset">
                        <i class="fa-solid fa-rotate-left" aria-hidden="true"></i> รีเซ็ต
                    </button>
                </div>
                <small class="cad-hint" id="cad_lc_auto_hint" ${isCustomColor ? 'hidden' : ''}>คำนวณสีตัดกับพื้นหลังอัตโนมัติตามธีม SillyTavern ที่ใช้อยู่</small>
            </div>

            </div>
            <div class="cad-card">
                <label class="cad-check-row">
                    <input type="checkbox" id="cad_lc_idle_dim" ${s.launcherIdleDim ? 'checked' : ''}>
                    <span>พักสายตาอัตโนมัติ (หรี่จางลงหลังไม่ได้แตะ 4 วินาที)</span>
                </label>
                <label class="cad-check-row">
                    <input type="checkbox" id="cad_lc_enabled" ${s.launcher ? 'checked' : ''}>
                    <span>แสดงปุ่มลอย Beat Mode</span>
                </label>
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn" id="cad_lc_reset_pos">
                        <i class="fa-solid fa-arrows-to-dot" aria-hidden="true"></i> รีเซ็ตตำแหน่ง
                    </button>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector('#cad_launch_stage');
    const previewEl = container.querySelector('#cad_launch_preview');
    const panel = container.querySelector('#cad_expand_preview');
    const expandHint = container.querySelector('#cad_expand_size_hint');
    const modeSelect = container.querySelector('#cad_lc_mode');
    const layoutSelect = container.querySelector('#cad_lc_expand_layout');
    const themeSelect = container.querySelector('#cad_lc_expand_theme');
    const labelsInput = container.querySelector('#cad_lc_expand_labels');
    const chatOnlyInput = container.querySelector('#cad_lc_expand_chat_only');
    const expandSettings = container.querySelector('#cad_expand_settings');
    const compactSettings = container.querySelector('#cad_compact_settings');
    const compactBeats = container.querySelector('#cad_compact_preview_beats');
    const expandInputs = Object.keys(EXPAND_RANGES).map(key => {
        const input = container.querySelector(`#cad_lc_${key}`);
        return { key, input, output: input.nextElementSibling, unit: ['expandScale', 'expandOpacity'].includes(key) ? '%' : ' px' };
    });
    mountExpandPanel(panel, { preview: true });
    const summaryEl = container.querySelector('#cad_launch_summary');
    const autoSwitchHintEl = container.querySelector('#cad_launch_autoswitch_hint');
    const idleToggleBtn = container.querySelector('#cad_lp_idle_toggle');
    const customColorsRow = container.querySelector('#cad_lc_custom_colors');
    const autoColorHint = container.querySelector('#cad_lc_auto_hint');
    const bgInput = container.querySelector('#cad_lc_bg_color');
    const fgInput = container.querySelector('#cad_lc_fg_color');

    const syncExpandPreview = () => {
        if (panel.hidden) return;
        const st = H.getSettings();
        applyExpandAppearance(panel, st);
        const style = getComputedStyle(stageEl);
        const width = stageEl.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const availableHeight = window.visualViewport?.height ?? window.innerHeight;
        const icon = sizeExpandPanel(panel, st, width, Math.max(120, availableHeight * 0.55));
        syncExpandState(panel, launcherPreviewBeat, launcherPreviewDeep);
        panel.classList.toggle('is-idle', previewIdle);
        const rect = panel.getBoundingClientRect();
        summaryEl.textContent = `${st.expandScale}% · ไอคอน ${st.expandIconSize} px · ${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
        expandHint.textContent = icon < st.expandIconSize ? `พื้นที่จำกัด ไอคอนแสดงที่ ${icon} px` : '';
        expandHint.hidden = !expandHint.textContent;
    };

    const syncControlsInPlace = () => {
        const st = H.getSettings();
        const expanded = st.launcherMode === 'expand';
        modeSelect.value = st.launcherMode;
        layoutSelect.value = st.expandLayout;
        themeSelect.value = st.expandTheme;
        labelsInput.checked = st.expandShowLabels;
        chatOnlyInput.checked = st.expandChatOnly;
        expandSettings.hidden = panel.hidden = !expanded;
        compactSettings.hidden = compactBeats.hidden = previewEl.hidden = expanded;
        stageEl.dataset.expandPreview = expanded ? st.expandLayout : '';
        for (const { key, input, output, unit } of expandInputs) {
            input.value = st[key];
            output.value = `${st[key]}${unit}`;
        }
        if (expanded) {
            autoSwitchHintEl.hidden = true;
            stageEl.classList.remove('is-edge-docked');
            idleToggleBtn.classList.toggle('is-active', previewIdle);
            syncExpandPreview();
            return;
        }
        expandHint.hidden = true;
        const customMode = st.launcherColorMode === 'custom';
        const isEdgeFlush = st.launcherShape === 'edge-tab' || st.launcherShape === 'rail';

        container.querySelectorAll('[data-cad-l-shape]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-cad-l-shape') === st.launcherShape);
        });
        container.querySelectorAll('[data-cad-l-surface]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-cad-l-surface') === st.launcherSurface);
        });
        container.querySelectorAll('[data-cad-l-badge]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-cad-l-badge') === st.launcherBadge);
        });
        container.querySelectorAll('[data-cad-l-icon]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-cad-l-icon') === st.launcherIcon);
        });
        container.querySelectorAll('[data-cad-lp-beat]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-cad-lp-beat') === launcherPreviewBeat);
        });
        container.querySelectorAll('[data-cad-l-cmode]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-cad-l-cmode') === (customMode ? 'custom' : 'auto'));
        });

        if (customColorsRow) customColorsRow.hidden = !customMode;
        if (autoColorHint) autoColorHint.hidden = customMode;
        if (bgInput && st.launcherBgColor) bgInput.value = st.launcherBgColor;
        if (fgInput && st.launcherFgColor) fgInput.value = st.launcherFgColor;
        if (stageEl) stageEl.classList.toggle('is-edge-docked', isEdgeFlush);
        if (idleToggleBtn) idleToggleBtn.classList.toggle('is-active', previewIdle);

        applyLauncherLook(previewEl, st, launcherPreviewBeat, H.getPalette?.() ?? null);
        if (previewEl) previewEl.classList.toggle('is-idle', previewIdle);

        if (summaryEl) {
            const shapeLabel = LAUNCH_SHAPES.find(x => x.id === st.launcherShape)?.label || st.launcherShape;
            const surfLabel = LAUNCH_SURFACES.find(x => x.id === st.launcherSurface)?.label || st.launcherSurface;
            const beatDef = BEAT_MODES.find(x => x.id === launcherPreviewBeat) || BEAT_MODES[0];
            const iconPct = st.launcherIconScale ?? LAUNCH_ICON_SCALE.def;
            summaryEl.textContent = `${shapeLabel} · ${surfLabel} · ไอคอน ${iconPct}% · เข้ม ${st.launcherOpacity}% · โหมด ${beatDef.badge || 'Auto'}`;
        }
    };

    const syncLive = (persist = true) => {
        syncControlsInPlace();
        (H.updateLauncher || H.renderLauncher)();
        if (persist) {
            H.saveSettings();
            refreshSettingsDrawer();
        }
    };

    const autoSwitchToDriveIfAuto = () => {
        if (launcherPreviewBeat !== 'auto') return;
        launcherPreviewBeat = 'drive';
        if (autoSwitchHintEl) {
            autoSwitchHintEl.textContent = 'สลับพรีวิวเป็นโหมด Drive เพื่อให้เห็นป้ายสถานะ';
            autoSwitchHintEl.hidden = false;
        }
    };

    syncControlsInPlace();
    if (typeof ResizeObserver === 'function') {
        launcherPreviewResize = new ResizeObserver(syncExpandPreview);
        launcherPreviewResize.observe(stageEl);
    }
    panel.addEventListener('click', e => {
        runExpandAction(e.target.closest('[data-cad-action]')?.dataset.cadAction, {
            setBeatMode: value => { launcherPreviewBeat = value; },
            getDeepThinkNext: () => launcherPreviewDeep,
            setDeepThinkNext: value => { launcherPreviewDeep = value; },
        });
        syncExpandPreview();
    });

    for (const [key, input] of [
        ['launcherMode', modeSelect], ['expandLayout', layoutSelect],
        ['expandTheme', themeSelect], ['expandShowLabels', labelsInput], ['expandChatOnly', chatOnlyInput],
    ]) {
        input.addEventListener('change', () => {
            H.getSettings()[key] = input.type === 'checkbox' ? input.checked : input.value;
            syncLive();
        });
    }
    for (const { key, input } of expandInputs) {
        input.addEventListener('input', () => {
            H.getSettings()[key] = sanitizeExpandNumber(input.value, EXPAND_RANGES[key]);
            syncLive(false);
        });
        input.addEventListener('change', () => H.saveSettings());
    }
    container.querySelector('#cad_lc_expand_reset_size').addEventListener('click', () => {
        const st = H.getSettings();
        st.expandScale = EXPAND_RANGES.expandScale.def;
        st.expandIconSize = EXPAND_RANGES.expandIconSize.def;
        syncLive();
    });

    container.querySelectorAll('[data-cad-lp-beat]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            launcherPreviewBeat = btn.getAttribute('data-cad-lp-beat') || 'auto';
            if (autoSwitchHintEl) autoSwitchHintEl.hidden = true;
            syncControlsInPlace();
        });
    });

    idleToggleBtn?.addEventListener('click', e => {
        e.preventDefault();
        previewIdle = !previewIdle;
        syncControlsInPlace();
    });

    container.querySelectorAll('[data-cad-l-shape]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const nextShape = btn.getAttribute('data-cad-l-shape') || 'circle';
            H.getSettings().launcherShape = nextShape;
            if (nextShape === 'pill') autoSwitchToDriveIfAuto();
            syncLive(true);
        });
    });

    container.querySelectorAll('[data-cad-l-surface]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            H.getSettings().launcherSurface = btn.getAttribute('data-cad-l-surface') || 'frosted';
            syncLive(true);
        });
    });

    container.querySelectorAll('[data-cad-l-badge]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            H.getSettings().launcherBadge = btn.getAttribute('data-cad-l-badge') || 'dot';
            autoSwitchToDriveIfAuto();
            syncLive(true);
        });
    });

    container.querySelectorAll('[data-cad-l-icon]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            H.getSettings().launcherIcon = btn.getAttribute('data-cad-l-icon') || 'beat';
            syncLive(true);
        });
    });

    const sizeInput = container.querySelector('#cad_lc_size');
    const sizeVal = container.querySelector('#cad_lc_size_val');
    sizeInput?.addEventListener('input', e => {
        const v = Math.min(LAUNCH_SIZE.max, Math.max(LAUNCH_SIZE.min, Math.round(Number(e.target.value) || LAUNCH_SIZE.def)));
        H.getSettings().launcherSize = v;
        if (sizeVal) sizeVal.textContent = `${v}px`;
        syncLive(false);
    });
    sizeInput?.addEventListener('change', () => { H.saveSettings(); refreshSettingsDrawer(); });

    const iconScaleInput = container.querySelector('#cad_lc_icon_scale');
    const iconScaleVal = container.querySelector('#cad_lc_icon_scale_val');
    iconScaleInput?.addEventListener('input', e => {
        const v = Math.min(LAUNCH_ICON_SCALE.max, Math.max(LAUNCH_ICON_SCALE.min, Math.round(Number(e.target.value) || LAUNCH_ICON_SCALE.def)));
        H.getSettings().launcherIconScale = v;
        if (iconScaleVal) iconScaleVal.textContent = `${v}%`;
        syncLive(false);
    });
    iconScaleInput?.addEventListener('change', () => { H.saveSettings(); refreshSettingsDrawer(); });

    const opInput = container.querySelector('#cad_lc_opacity');
    const opVal = container.querySelector('#cad_lc_opacity_val');
    opInput?.addEventListener('input', e => {
        const v = Math.min(LAUNCH_OPACITY.max, Math.max(LAUNCH_OPACITY.min, Math.round(Number(e.target.value) || LAUNCH_OPACITY.def)));
        H.getSettings().launcherOpacity = v;
        if (opVal) opVal.textContent = `${v}%`;
        syncLive(false);
    });
    opInput?.addEventListener('change', () => { H.saveSettings(); refreshSettingsDrawer(); });

    container.querySelector('#cad_lc_idle_dim')?.addEventListener('change', e => {
        H.getSettings().launcherIdleDim = Boolean(e.target.checked);
        syncLive(true);
    });

    container.querySelectorAll('[data-cad-l-cmode]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const mode = btn.getAttribute('data-cad-l-cmode') === 'custom' ? 'custom' : 'auto';
            const st = H.getSettings();
            st.launcherColorMode = mode;
            if (mode === 'custom' && !st.launcherBgColor) st.launcherBgColor = '#222026';
            if (mode === 'custom' && !st.launcherFgColor) st.launcherFgColor = '#f2efe9';
            syncLive(true);
        });
    });

    bgInput?.addEventListener('input', e => {
        H.getSettings().launcherBgColor = e.target.value;
        syncLive(false);
    });
    bgInput?.addEventListener('change', () => H.saveSettings());

    fgInput?.addEventListener('input', e => {
        H.getSettings().launcherFgColor = e.target.value;
        syncLive(false);
    });
    fgInput?.addEventListener('change', () => H.saveSettings());

    container.querySelector('#cad_lc_color_reset')?.addEventListener('click', e => {
        e.preventDefault();
        const st = H.getSettings();
        st.launcherColorMode = 'auto';
        st.launcherBgColor = '';
        st.launcherFgColor = '';
        syncLive(true);
    });

    container.querySelector('#cad_lc_enabled')?.addEventListener('change', e => {
        H.getSettings().launcher = Boolean(e.target.checked);
        H.saveSettings();
        H.renderLauncher();
        refreshSettingsDrawer();
    });

    container.querySelector('#cad_lc_reset_pos')?.addEventListener('click', e => {
        e.preventDefault();
        H.resetLauncherPos();
        refreshSettingsDrawer();
        globalThis.toastr?.info('รีเซ็ตตำแหน่งปุ่มลอยแล้ว', 'Cadence', { timeOut: 1800 });
    });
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
    H.syncImmersive?.();
    refreshUI();
}

function sourceBadge(src) {
    if (src === 'chat') return 'แชทนี้';
    if (src === 'bot') return 'บอทนี้';
    return 'ทั่วไป';
}

// ───────────────────────── Tab 1: Rhythm ─────────────────────────

const FX_PREVIEW_REASONS = {
    chat_ineligible: 'เสียงในใจเสริมใช้ได้ในแชทตัวต่อตัวที่ระบุผู้พูดได้และมีข้อความผู้เล่น',
    preset_unready: 'กำลังใช้อัตโนมัติ พรีเซตนี้ยังซ่อนรายละเอียดเสริมไม่ได้',
    host_unready: 'กำลังใช้อัตโนมัติ โฮสต์นี้ยังไม่มีผลยืนยันการซ่อนระหว่างสตรีม',
    turn_override: 'พักเสียงในใจเสริมเพื่อใช้คำสั่งเฉพาะของเทิร์นนี้',
    previous_fx: 'พักเสียงในใจเสริมหนึ่งเทิร์นหลังคำตอบที่มีข้อมูลเสริม',
    thought_disabled: 'สไตล์ปัจจุบันงดแสดงเสียงในใจ',
};

function renderRhythmTab(body, data) {
    const { s, botEntry, chatMeta, resolved, world, beatMode, hud, hudState } = data;
    const trace = H.getLastTrace();
    const presetStatus = H.getPresetStatus?.() || { known: false, hasCadencePreset: false };
    const antiRut = H.getAntiRutStatus?.() || { status: 'clean', ruleLabel: '', slopGuardLines: 0 };
    const adaptive = H.getAdaptiveReasoningStatus?.() || null;
    const oocRefusal = H.getLastOocRefusal?.() || null;

    const showYieldBanner = presetStatus.known
        ? !presetStatus.hasCadencePreset
        : trace.status === 'yielded';

    const traceBanner = showYieldBanner
        ? `<div class="cad-card cad-card-warn"><i class="fa-solid fa-circle-info"></i> <span>พรีเซตปัจจุบันไม่มีหมุด Cadence — ระบบหลบทางอัตโนมัติอยู่ นำเข้า <b>${esc(UNIVERSAL_PRESET_FILENAME)}</b> เพื่อเปิดใช้</span></div>`
        : !s.enabled
            ? `<div class="cad-card cad-card-warn"><i class="fa-solid fa-pause"></i> <span>Cadence ถูกปิดใช้งานอยู่ในหน้าตั้งค่า</span></div>`
            : '';

    const oocBanner = oocRefusal ? `
        <div class="cad-card cad-card-warn">
            <i class="fa-solid fa-shield-halved"></i>
            <div class="cad-stack">
                <div><b>ตรวจพบข้อความปฏิเสธแบบ OOC</b></div>
                <small class="cad-hint">แตะเพื่อลบข้อความ OOC ล่าสุดออกแล้วเจนใหม่พร้อมเกราะฉากผู้ใหญ่</small>
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_ooc_retry_btn">
                        <i class="fa-solid fa-rotate-right"></i> ลบ OOC แล้วเจนใหม่
                    </button>
                </div>
            </div>
        </div>
    ` : '';

    const effortVal = trace.reasoningEffort || adaptive?.effort || '';
    const rutCard = showYieldBanner ? '' : `
        <div class="cad-card">
            <div class="cad-status-top">
                <span class="cad-card-title"><i class="fa-solid fa-shield"></i> Anti-Rut &amp; จังหวะ</span>
                <span class="cad-pill ${antiRut.status === 'fired' ? 'cad-pill-warn' : 'cad-pill-muted'}">${esc(antiRut.status === 'fired' ? antiRut.ruleLabel : (ANTIRUT_STATUS_TH[antiRut.status] || antiRut.status))}</span>
                ${effortVal ? `<span class="cad-pill cad-pill-muted">Reasoning: ${esc(effortVal)}</span>` : ''}
            </div>
            <small class="cad-hint">
                ${antiRut.status === 'fired'
                    ? `ส่ง Nudge 1 บรรทัดแล้ว (${esc(antiRut.ruleLabel)})`
                    : antiRut.status === 'yielded_slop'
                        ? `Slop Guard เตือน ${antiRut.slopGuardLines} รายการในเทิร์นนี้ — Cadence หลบให้ 1 เทิร์นตาม Nudge Budget`
                        : antiRut.status === 'bypassed_ayc'
                            ? 'ผู้ใช้สั่งคำสั่งผ่าน As you command — Anti-Rut พักอัตโนมัติ'
                            : 'เฝ้าดู 2–3 เทิร์นล่าสุดฝั่ง JS (0 โทเค็น · ไม่รบกวน Prompt Cache)'}
            </small>
        </div>
    `;

    const inheritLabel = activeScope === 'chat' ? 'ตามบอท' : 'ตามค่าทั่วไป';
    const fxPreview = resolved.effective.immersiveMode === 'immersive' ? H.getFxPreview?.(resolved) : null;
    const fxPresetUnready = fxPreview?.presetReady === false;
    const fxHostUnready = fxPreview?.hostSupported === false;
    const fxReason = FX_PREVIEW_REASONS[fxPresetUnready ? 'preset_unready' : fxHostUnready ? 'host_unready' : fxPreview?.reason];
    const rows = TOGGLE_DEFS.map(def => {
        if (def.key === 'hudTheme') return '';
        let effRaw = resolved.raw[def.key];
        if (def.key === 'immersiveMode' && fxPreview) {
            if (fxPresetUnready || fxHostUnready) effRaw = 'auto';
            else if (!fxPreview.singleChat) effRaw = 'off';
        }
        const effLabel = optionLabel(def.key, effRaw);
        const src = resolved.sources[def.key];
        const displayVal = resolveScopeDisplayValue(def.key, {
            scope: activeScope,
            globalToggles: s.global,
            botToggles: botEntry?.toggles,
            chatToggles: chatMeta?.toggles,
        });
        const parentVal = resolveParentScopeValue(def.key, {
            scope: activeScope,
            globalToggles: s.global,
            botToggles: botEntry?.toggles,
        });
        const parentValueLabel = parentVal != null ? optionLabel(def.key, parentVal) : '';
        const activeDesc = getToggleOptionDesc(def.key, displayVal);

        return `
            <div class="cad-card cad-toggle-card">
                <div class="cad-row">
                    <label class="cad-label" for="cad_ov_${esc(def.key)}">${esc(def.label)}</label>
                    <select id="cad_ov_${esc(def.key)}" class="text_pole cad-select" data-cad-ov-toggle="${esc(def.key)}">
                        ${renderSelectOptions(def, {
                            includeInherit: activeScope !== 'global',
                            inheritLabel,
                            inheritedValueLabel: parentValueLabel,
                        })}
                    </select>
                </div>
                <div class="cad-toggle-foot">
                    <small class="cad-hint">${esc(activeDesc || def.hint)}</small>
                    <span class="cad-pill cad-pill-muted">ใช้จริง: ${esc(effLabel)} (${esc(sourceBadge(src))})</span>
                </div>
                ${def.key === 'immersiveMode' && fxReason ? `
                    <small class="cad-hint">${esc(fxReason)}</small>
                    ${fxPresetUnready ? '<button type="button" class="menu_button cad-btn" id="cad_fx_export_preset">ไปที่หน้าส่งออกพรีเซต</button>' : ''}
                ` : ''}
            </div>
        `;
    }).join('');

    let previewHtml = '';
    if (showPromptPreview) {
        const zoneA = composeZoneA(resolved, {
            grounding: world.grounding,
            opposition: world.opposition,
            speechMatrix: world.speechMatrix,
            thinkingHygiene: s.thinkingHygiene,
            hudSchema: hud.schema,
        });
        const fxDirective = fxPreview?.directive || '';
        const hudStateBlock = formatCurrentSceneState(hudState, hud.schema, { fxDirective });
        const extraBlocks = antiRut.nudge ? [antiRut.nudge] : [];
        const adultFrameActive = resolved.effective.adultFrame === 'on'
            || (resolved.effective.adultFrame === 'auto' && (beatMode === 'drive' || beatMode === 'lust'));
        const deepCraftActive = Boolean(H.getDeepThinkNext?.());
        const zoneC = composeZoneC(resolved, {
            beatMode,
            hudStateBlock,
            hudSchema: hud.schema,
            fxDirective,
            extraBlocks,
            thinkingHygiene: s.thinkingHygiene,
            applyAntiClinicalGuard: deepCraftActive || Boolean(adaptive?.applyAntiClinicalGuard),
            deepCraftActive,
            adultFrameActive,
            isStrategicIntimacy: Boolean(adaptive?.isStrategicIntimacy),
            autoChoreography: s.autoChoreography,
            recentMessages: H.getRecentMessages?.() || [],
        });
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
            ${oocBanner}
            ${rutCard}
            ${rows}
            <div class="cad-actions-row">
                <button type="button" class="menu_button cad-btn" id="cad_toggle_preview_btn">
                    <i class="fa-solid fa-eye"></i> ${showPromptPreview ? 'ซ่อนพรีวิวพรอมต์' : 'ดูพรีวิวพรอมต์'}
                </button>
            </div>
            ${previewHtml}
        </div>
    `;

    body.querySelector('#cad_ooc_retry_btn')?.addEventListener('click', async e => {
        e.preventDefault();
        closeOverlay();
        await H.cleanRetryOocRefusal?.();
    });

    for (const def of TOGGLE_DEFS) {
        const sel = body.querySelector(`[data-cad-ov-toggle="${def.key}"]`);
        if (!sel) continue;
        sel.value = getLayerToggleValue(def.key, data);
        sel.addEventListener('change', e => setLayerToggleValue(def.key, e.target.value));
    }

    body.querySelector('#cad_fx_export_preset')?.addEventListener('click', () => {
        closeOverlay();
        openSettingsToPresetExport();
    });

    body.querySelector('#cad_toggle_preview_btn')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        showPromptPreview = !showPromptPreview;
        safeRenderOverlay();
    });
}

// ───────────────────────── Tab 2: World & Opposition (+ Sub-View Launchers) ─────────────────────────

function openPreflightSubView() {
    syncScanBot(H.currentBotInfo().key);
    activeTab = 'world';
    activeSubView = 'preflight';
    if (preflightState.scanPacket || preflightState.loadingScan) safeRenderOverlay();
    else refreshLocalPreScan();
}

async function refreshLocalPreScan() {
    const state = preflightState;
    const request = Symbol();
    state.localScan = request;
    state.loadingScan = true;
    state.error = '';
    safeRenderOverlay();
    const isCurrent = () => state === preflightState && state.localScan === request
        && state.botKey === H.currentBotInfo().key;
    try {
        const s = H.getSettings();
        const { packet, books } = await H.runLocalPreScan({
            scope: s.scanScope,
            customCharLimit: s.scanCharLimit,
        });
        if (!isCurrent()) return;
        state.scanPacket = packet;
        state.scanBooks = books;
    } catch (err) {
        if (!isCurrent()) return;
        state.error = `สแกนเครื่องไม่สำเร็จ: ${err?.message || err}`;
    } finally {
        if (isCurrent()) {
            state.loadingScan = false;
            state.localScan = null;
            if (isOverlayOpen() && activeSubView === 'preflight') safeRenderOverlay();
        }
    }
}

function openOppositionSubView(initialDepth) {
    syncScanBot(H.currentBotInfo().key);
    activeTab = 'world';
    activeSubView = 'opposition';
    oppGenState.error = '';
    oppGenState.blindPeek = false;
    if (initialDepth) oppGenState.depth = initialDepth;
    safeRenderOverlay();
}

// ───────────────────────── Greeting Translator Card ─────────────────────────

function syncGreetingTranslator() {
    const active = H.hasChat() ? H.getActiveGreeting() : null;
    if (greetingState && !H.matchesActiveGreeting(greetingState.greeting, active)) {
        greetingState.controller?.abort();
        greetingState = null;
    }
    return active;
}

function mountGreetingTranslator(root, { settings, getContext, inPreflight = false, canOpenPreflight = false }) {
    function render() {
        const greeting = syncGreetingTranslator();
        if (greeting && !greetingState) greetingState = { greeting };
        const state = greetingState;
        const preview = state?.preview;
        const analysis = analyzeGreetingSource(greeting?.backup?.original ?? greeting?.text);
        const hasWorld = hasGreetingWorldContext(getContext());
        const busy = Boolean(state?.controller || state?.saving);
        const button = (action, label, icon, { primary = false, disabled = false } = {}) => `
            <button type="button" data-cad-greeting-action="${action}" class="menu_button cad-btn${primary ? ' cad-btn-primary' : ''}" ${disabled ? 'disabled' : ''}>
                <i class="fa-solid fa-${icon}"></i> ${label}
            </button>`;
        root.innerHTML = `
            <div class="cad-card cad-greeting">
                <div class="cad-card-title"><i class="fa-solid fa-language"></i> แปล Greeting เป็นไทย</div>
                <small class="cad-hint">ใช้กับ Greeting ที่เลือกอยู่ในแชทนี้</small>
                ${inPreflight ? '<small class="cad-hint">ใช้ผลวิเคราะห์และค่าที่กำลังแก้ในฟอร์ม การแปลจะไม่บันทึกค่า Pre-Flight จนกว่าจะกดบันทึกในผลวิเคราะห์</small>' : ''}
                <label class="cad-form-label" for="cad_greeting_profile">โปรไฟล์แปล Greeting</label>
                <select id="cad_greeting_profile" class="text_pole cad-select" ${busy ? 'disabled' : ''}>${renderProfileOptions(settings.translateProfile)}</select>
                ${!greeting ? '<small class="cad-hint">เปิดแชทก่อนเพื่อแปล Greeting</small>' : ''}
                ${greeting && analysis.isEmpty ? '<small class="cad-hint">ไม่มีข้อความ Greeting ให้แปล</small>' : ''}
                ${greeting && !analysis.isEmpty && analysis.thaiRatio >= 0.55
                    ? '<small class="cad-greeting-notice">Greeting นี้ดูเป็นภาษาไทยอยู่แล้ว ยังเลือกแปลได้</small>' : ''}
                ${greeting && !analysis.isEmpty && analysis.looksLikeShellOnly
                    ? '<small class="cad-greeting-notice">Greeting มีข้อความให้แปลน้อย อาจเป็นหน้าเปิดที่มีแต่โค้ด ตรวจสอบก่อนใช้โทเค็น</small>' : ''}
                ${greeting && !hasWorld ? `
                    <div class="cad-greeting-notice">
                        แปลได้ทันที ใช้ Pre-Flight ก่อนเพื่อให้โทนภาษาและสรรพนามตรงกับการ์ดมากขึ้น
                        ${canOpenPreflight ? button('preflight', 'เปิด Pre-Flight', 'magnifying-glass-chart') : ''}
                    </div>` : ''}
                ${state?.error ? `<small class="cad-greeting-notice" role="alert">${esc(state.error)}</small>` : ''}
                ${state?.controller ? `
                    <small class="cad-hint" role="status"><i class="fa-solid fa-spinner fa-spin"></i> กำลังแปล Greeting…</small>
                    <div class="cad-greeting-actions">${button('cancel', 'ยกเลิก', 'stop')}</div>
                ` : preview ? `
                    <label class="cad-form-label" for="cad_greeting_preview">พรีวิวผลแปล (${esc(preview.profileLabel)})</label>
                    <textarea id="cad_greeting_preview" class="text_pole cad-textarea cad-autogrow" rows="4" ${busy ? 'disabled' : ''}></textarea>
                    <ul class="cad-greeting-notice" id="cad_greeting_warnings" aria-live="polite"></ul>
                    <div class="cad-greeting-actions">
                        ${button('apply', 'นำไปใช้แทน Greeting', 'check', { primary: true, disabled: busy || !preview.text.trim() })}
                        ${button('discard', 'ทิ้งผลแปล', 'xmark', { disabled: busy })}
                    </div>
                ` : `
                    <div class="cad-greeting-actions">
                        ${button('translate', greeting?.backup ? 'แปลใหม่จากต้นฉบับ' : 'แปล Greeting', 'language', {
                            primary: true, disabled: !greeting || analysis.isEmpty || busy || state?.confirmRestore,
                        })}
                        ${greeting?.backup && !state.confirmRestore ? button('restore', 'คืนค่าต้นฉบับ', 'rotate-left', { disabled: busy }) : ''}
                    </div>
                    ${state?.confirmRestore ? `
                        <div class="cad-confirm-bar">
                            <small class="cad-hint">Greeting ถูกแก้ไขหลังนำผลแปลไปใช้ การคืนค่าจะเขียนทับข้อความที่แก้ไว้</small>
                            <div class="cad-greeting-actions">
                                ${button('confirm-restore', 'ยืนยันคืนค่าต้นฉบับ', 'check', { primary: true, disabled: busy })}
                                ${button('cancel-restore', 'ยกเลิก', 'xmark', { disabled: busy })}
                            </div>
                        </div>` : ''}
                `}
                ${state?.saving ? '<small class="cad-hint" role="status">กำลังบันทึก Greeting…</small>' : ''}
            </div>`;

        root.querySelector('#cad_greeting_profile').addEventListener('change', e => {
            H.getSettings().translateProfile = e.target.value;
            H.saveSettings();
        });

        const textarea = root.querySelector('#cad_greeting_preview');
        if (textarea) {
            textarea.value = preview.text;
            const warningList = root.querySelector('#cad_greeting_warnings');
            const apply = root.querySelector('[data-cad-greeting-action="apply"]');
            const updateWarnings = () => {
                const warnings = validateTranslatedGreeting(preview.sourceText, preview.text);
                warningList.innerHTML = warnings.map(warning => `<li>${esc(warning)}</li>`).join('');
                warningList.hidden = !warnings.length;
                apply.disabled = Boolean(state.saving || !preview.text.trim());
            };
            textarea.addEventListener('input', () => {
                preview.text = textarea.value;
                updateWarnings();
            });
            updateWarnings();
            bindAutoGrow(root);
        }

        root.querySelectorAll('[data-cad-greeting-action]').forEach(el => {
            el.addEventListener('click', () => handleAction(el.dataset.cadGreetingAction, state, greeting));
        });
    }

    const refreshCard = () => {
        if (root.isConnected) render();
        else if (isOverlayOpen()) safeRenderOverlay();
    };

    async function handleAction(action, state, greeting) {
        if (action === 'preflight') {
            openPreflightSubView();
            return;
        }
        if (!state || state !== greetingState) return;
        if (action === 'cancel') {
            state.controller?.abort();
            state.controller = null;
            refreshCard();
            return;
        }
        if (state.saving || state.controller) return;
        state.error = '';
        if (action === 'translate') {
            const context = getContext();
            const controller = new AbortController();
            state.controller = controller;
            refreshCard();
            try {
                const preview = await H.runGreetingTranslation(greeting, { ...context, signal: controller.signal });
                if (!controller.signal.aborted && state === greetingState) state.preview = preview;
            } catch (err) {
                if (!controller.signal.aborted) state.error = err?.message || String(err);
            } finally {
                if (state.controller === controller) {
                    state.controller = null;
                    refreshCard();
                }
            }
            return;
        }

        if (action === 'discard' || action === 'cancel-restore') {
            state.preview = null;
            state.confirmRestore = false;
            refreshCard();
            return;
        }
        if (action === 'restore' && greeting.isModifiedSinceApply) {
            state.confirmRestore = true;
            refreshCard();
            return;
        }

        state.saving = true;
        refreshCard();
        try {
            if (action === 'apply') {
                await H.applyGreetingTranslation(greeting, state.preview);
                state.preview = null;
            } else {
                const restored = await H.restoreGreetingBackup(greeting, { confirmed: action === 'confirm-restore' });
                state.confirmRestore = !restored;
            }
        } catch (err) {
            state.error = err?.message || String(err);
        } finally {
            state.saving = false;
            refreshCard();
        }
    }

    render();
}


function renderWorldTab(body, { s, bot, botEntry, chatMeta, resolved, world, ouroborosTiming }) {
    syncScanBot(bot.key);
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

    const scopeLabel = activeScope === 'chat' ? 'แชทนี้' : 'บอทนี้';
    const editGrounding = activeScope === 'chat'
        ? (chatMeta?.grounding || { theme_tone: '', period_era: '', setting: '', logic_boundaries: '' })
        : (botEntry?.grounding || { theme_tone: '', period_era: '', setting: '', logic_boundaries: '' });

    const editFabric = activeScope === 'chat'
        ? (chatMeta?.worldFabric ? sanitizeWorldFabric(chatMeta.worldFabric) : { ...DEFAULT_WORLD_FABRIC })
        : (botEntry?.worldFabric ? sanitizeWorldFabric(botEntry.worldFabric) : { ...DEFAULT_WORLD_FABRIC });

    const editSpeechMatrix = sanitizeSpeechMatrix(
        (activeScope === 'chat' ? chatMeta : botEntry)?.speechMatrix,
    );
    const showSpeechMatrix = Boolean(editSpeechMatrix || world.speechMatrix || resolved.effective.courtRegister !== 'off');

    const hasAnyFabric = Boolean(
        editFabric.card_kind === 'world'
        || editFabric.social_strata
        || editFabric.culture_naming
        || editFabric.protagonist_hooks,
    );

    const hasAnyGrounding = Boolean(
        editGrounding.theme_tone
        || editGrounding.period_era
        || editGrounding.setting
        || editGrounding.logic_boundaries
        || hasAnyFabric,
    );

    const wgClearHtml = worldClearConfirm
        ? `
            <div class="cad-confirm-bar">
                <small class="cad-hint">ล้างข้อมูล World Grounding ทั้ง 4 ช่องของ${activeScope === 'chat' ? 'แชทนี้ (กลับไปใช้ค่าของบอท)' : 'บอทนี้'}?</small>
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_wg_clear_confirm">
                        <i class="fa-solid fa-trash"></i> ยืนยันล้าง
                    </button>
                    <button type="button" class="menu_button cad-btn" id="cad_wg_clear_cancel">
                        <i class="fa-solid fa-xmark"></i> ยกเลิก
                    </button>
                </div>
            </div>
        `
        : activeScope === 'chat' && !hasAnyGrounding
            ? '<small class="cad-hint">กำลังใช้ค่า World Grounding ตามบอท — สลับไปแท็บ <b>บอทนี้</b> หากต้องการล้างข้อมูลประจำบอท</small>'
            : `
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn" id="cad_wg_clear_btn" ${!hasAnyGrounding ? 'disabled' : ''}>
                        <i class="fa-solid fa-eraser"></i> ${activeScope === 'chat' ? 'ล้างค่าทับของแชทนี้' : 'ล้างข้อมูล'}
                    </button>
                </div>
            `;

    const editOpp = activeScope === 'chat'
        ? (chatMeta?.opposition || { kind: 'person', depth: 'surface', zone_a_text: '', ouroboros_seed_en: '', blindSealed: false })
        : (botEntry?.opposition || { kind: 'person', depth: 'surface', zone_a_text: '', ouroboros_seed_en: '', blindSealed: false });

    const hasOuroboros = Boolean(H.isOuroborosPresent?.());
    const seedTerm = hasOuroboros ? 'Ouroboros Seed' : 'ปมลับรอจุดชนวน (Hidden Thread)';
    const seedShort = hasOuroboros ? 'Seed' : 'ปมลับ';
    const isBlindHidden = Boolean(editOpp.blindSealed) && editOpp.depth !== 'surface' && Boolean(editOpp.ouroboros_seed_en) && worldBlindPeekStep < 2;

    const currentTags = H.getBotTagNames();
    const hasTag = name => currentTags.some(t => t.toLowerCase() === name.toLowerCase());

    const tagChips = STANDARD_TAGS.map(t => {
        const subHtml = t.th && t.th.toLowerCase() !== t.name.toLowerCase()
            ? `<span class="cad-tag-th">${esc(t.th)}</span>`
            : '';
        return `
            <button type="button" class="cad-tag-chip ${hasTag(t.name) ? 'is-active' : ''}" data-cad-tag="${esc(t.name)}" title="${esc(t.memHub ? `Memory Hub: ${t.memHub}` : 'แท็กจังหวะเรื่อง')}">
                <span>${esc(t.name)}</span>
                ${subHtml}
            </button>
        `;
    }).join('');

    const oppDepthHint = editOpp.depth === 'hidden'
        ? `ลึก (Hidden): Zone A ปลอดชื่อและสปอยล์ 100% — ผนึกตัวตนจริงลง ${seedTerm}`
        : editOpp.depth === 'active'
            ? `กลาง (Active): Zone A ใส่เฉพาะเปลือกนอกที่มองเห็น — แผนลับเก็บลง ${seedTerm}`
            : `ตื้น (Surface): ลง Zone A เต็มชุด (ไม่ต้องใช้ ${seedTerm})`;

    const seedFieldHtml = isBlindHidden
        ? `
            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-eye-slash"></i> ผนึกปมลับพร้อมทำงานแล้ว (โหมดปิดตา)</div>
                <small class="cad-hint">ซ่อนเนื้อหา${esc(seedTerm)}ไว้เพื่อให้ลุ้นเซอร์ไพรส์ในเรื่อง</small>
                ${worldBlindPeekStep === 1 ? `
                    <small class="cad-hint"><b>ยืนยันเปิดอ่านปมลับ?</b> (อาจสปอยล์เนื้อเรื่องที่กำลังเล่นอยู่)</small>
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_world_peek_confirm">
                            <i class="fa-solid fa-eye"></i> เปิดอ่าน
                        </button>
                        <button type="button" class="menu_button cad-btn" id="cad_world_peek_cancel">
                            <i class="fa-solid fa-xmark"></i> ยกเลิก
                        </button>
                    </div>
                ` : `
                    <div class="cad-actions-row">
                        <button type="button" class="menu_button cad-btn" id="cad_world_peek_btn">
                            <i class="fa-solid fa-eye"></i> แอบดูปมลับ
                        </button>
                    </div>
                `}
            </div>
        `
        : `
            <label class="cad-form-label" for="cad_opp_seed">${esc(seedTerm)} (อังกฤษ — ไม่ส่งเข้า Zone A)</label>
            <textarea id="cad_opp_seed" class="text_pole cad-textarea" rows="3" placeholder="Hidden agenda, true identity, or secret arc">${esc(editOpp.ouroboros_seed_en)}</textarea>
        `;

    body.innerHTML = `
        <div class="cad-stack">
            ${preflightState.result && !preflightState.saved && preflightState.botKey === bot.key ? `
                <div class="cad-card">
                    <small class="cad-hint">มีผลสแกน Pre-Flight ที่ยังไม่ได้บันทึก</small>
                    <div class="cad-actions-row cad-save-actions">
                        <button type="button" class="menu_button cad-btn" id="cad_pf_reopen_btn">
                            <span>เปิดดู / บันทึกผลสแกน</span>
                        </button>
                    </div>
                </div>
            ` : ''}
            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-wand-magic-sparkles"></i> ผู้ช่วยวิเคราะห์การ์ดและสร้างฝ่ายตรงข้าม (AI)</div>
                <small class="cad-hint">กรอกมือข้างล่างได้ฟรี 100% หรือใช้ผู้ช่วย AI สแกนการ์ด (วัดความครอบคลุม 0 โทเค็นก่อนยิงจริง) และสร้างฝ่ายตรงข้าม 3×3</small>
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_open_preflight_btn" ${!bot.char ? 'disabled' : ''}>
                        <i class="fa-solid fa-magnifying-glass-chart"></i> สแกนบอท (Pre-Flight)
                    </button>
                    <button type="button" class="menu_button cad-btn" id="cad_open_oppgen_btn">
                        <i class="fa-solid fa-chess-knight"></i> สร้างฝ่ายตรงข้าม
                    </button>
                </div>
            </div>

            ${ouroborosTiming?.note ? `
                <div class="cad-card cad-card-warn">
                    <i class="fa-solid fa-circle-info"></i>
                    <span>${esc(ouroborosTiming.note)}</span>
                </div>
            ` : ''}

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
                    <textarea id="cad_wg_tone" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.grounding.theme_tone ? `ตามบอท: ${world.grounding.theme_tone}` : 'เช่น กอทิกหม่น ชิงไหวชิงพริบ โรแมนซ์ค่อยเป็นค่อยไป')}">${esc(editGrounding.theme_tone)}</textarea>

                    <label class="cad-form-label" for="cad_wg_era">ยุคสมัย (Period / Era)</label>
                    <textarea id="cad_wg_era" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.grounding.period_era ? `ตามบอท: ${world.grounding.period_era}` : 'เช่น ยุควิกตอเรียนตอนปลาย / จีนโบราณสมมติ / ปัจจุบัน')}">${esc(editGrounding.period_era)}</textarea>

                    <label class="cad-form-label" for="cad_wg_setting">ฉากหลังหลัก (Setting)</label>
                    <textarea id="cad_wg_setting" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.grounding.setting ? `ตามบอท: ${world.grounding.setting}` : 'สถานที่หลัก บรรยากาศ สภาพสังคม')}">${esc(editGrounding.setting)}</textarea>

                    <label class="cad-form-label" for="cad_wg_logic">ขอบเขตตรรกะและกฎโลก (Logic & Boundaries)</label>
                    <textarea id="cad_wg_logic" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.grounding.logic_boundaries ? `ตามบอท: ${world.grounding.logic_boundaries}` : 'สิ่งที่ทำได้/ห้ามหลุดกรอบ เช่น ไม่มีเวทมนตร์ หรือค่าตอบแทนของพลัง')}">${esc(editGrounding.logic_boundaries)}</textarea>
                </div>
                <details class="cad-details"${hasAnyFabric ? ' open' : ''}>
                    <summary>รายละเอียดโลกเสริม (World Fabric · ปลอดสปอยล์)</summary>
                    <div class="cad-form-grid">
                        <div class="cad-row">
                            <label class="cad-label" for="cad_wf_kind">ประเภทการ์ด</label>
                            <select id="cad_wf_kind" class="text_pole cad-select">
                                <option value="character"${editFabric.card_kind !== 'world' ? ' selected' : ''}>ตัวละครเดี่ยว</option>
                                <option value="world"${editFabric.card_kind === 'world' ? ' selected' : ''}>การ์ดโลก·ผู้บรรยาย</option>
                            </select>
                        </div>
                        <label class="cad-form-label" for="cad_wf_strata">ชนชั้น·ฝ่าย·อาชีพ (Social Strata)</label>
                        <textarea id="cad_wf_strata" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.worldFabric?.social_strata ? `ตามบอท: ${world.worldFabric.social_strata}` : 'ฝ่าย กิลด์ ชนชั้น ยศ หรืออาชีพหลักในโลกนี้')}">${esc(editFabric.social_strata)}</textarea>

                        <label class="cad-form-label" for="cad_wf_culture">วัฒนธรรม·การตั้งชื่อ (Culture &amp; Naming)</label>
                        <textarea id="cad_wf_culture" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.worldFabric?.culture_naming ? `ตามบอท: ${world.worldFabric.culture_naming}` : 'รากวัฒนธรรม คำเรียกขาน ขนบธรรมเนียม และแนวตั้งชื่อ')}">${esc(editFabric.culture_naming)}</textarea>

                        <label class="cad-form-label" for="cad_wf_hooks">บทบาทที่ {{user}} เข้ากับโลกนี้ได้ (Protagonist Hooks)</label>
                        <textarea id="cad_wf_hooks" class="text_pole cad-textarea cad-autogrow" rows="2" placeholder="${esc(activeScope === 'chat' && world.worldFabric?.protagonist_hooks ? `ตามบอท: ${world.worldFabric.protagonist_hooks}` : 'ตำแหน่งหรือบทบาทที่ {{user}} สอดแทรกเข้าโลกนี้ได้กลมกลืน')}">${esc(editFabric.protagonist_hooks)}</textarea>
                    </div>
                </details>
                <details class="cad-details"${showSpeechMatrix ? ' open' : ''}>
                    <summary>ผังสรรพนาม (Speech Matrix · ${activeScope === 'chat' ? 'แชทนี้' : 'บอทนี้'})</summary>
                    <div class="cad-form-grid">
                        <label class="cad-form-label" for="cad_speech_matrix">คำเรียกตามยศและระดับความสนิท</label>
                        <textarea id="cad_speech_matrix" class="text_pole cad-textarea cad-autogrow" rows="4" placeholder="${esc(activeScope === 'chat' ? botEntry?.speechMatrix || '' : '')}">${esc(editSpeechMatrix)}</textarea>
                        <small class="cad-hint">ใช้เมื่อเปิดคุมภาษาชนชั้น ผังของแชทนี้ใช้แทนผังของบอทนี้เมื่อมีข้อความ จำกัด 6 บรรทัดและ 450 อักษร เก็บเฉพาะข้อมูลปลอดสปอยล์</small>
                        <div class="cad-actions-row">
                            <button type="button" class="menu_button cad-btn" id="cad_clear_speech_matrix">ล้างช่องผังสรรพนาม</button>
                        </div>
                    </div>
                </details>
                ${wgClearHtml}
            </div>

            <div data-cad-greeting-translator></div>

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-chess-knight"></i> ฝ่ายตรงข้าม (Opposition &amp; ${esc(seedTerm)})</div>
                <div class="cad-form-grid">
                    <div class="cad-row">
                        <label class="cad-label" for="cad_opp_kind">ลักษณะ</label>
                        <select id="cad_opp_kind" class="text_pole cad-select">
                            ${OPPOSITION_KINDS.map(k => `<option value="${esc(k.id)}">${esc(k.label)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="cad-row">
                        <label class="cad-label" for="cad_opp_depth">ระดับความลึก</label>
                        <select id="cad_opp_depth" class="text_pole cad-select">
                            ${OPPOSITION_DEPTHS.map(d => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('')}
                        </select>
                    </div>
                    <small class="cad-hint" id="cad_opp_depth_hint">${esc(oppDepthHint)}</small>

                    <label class="cad-form-label" for="cad_opp_zonea">${editOpp.depth === 'hidden' ? 'บรรยากาศจางๆ ใน Zone A (ปลอดสปอยล์ / เว้นว่างได้)' : 'ข้อมูลที่ส่งเข้า Zone A'}</label>
                    <textarea id="cad_opp_zonea" class="text_pole cad-textarea" rows="2" placeholder="ระบุเฉพาะสิ่งที่ตัวละครมองเห็นได้">${esc(editOpp.zone_a_text)}</textarea>

                    ${seedFieldHtml}
                </div>
                <div class="cad-actions-row cad-save-actions">
                    <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_save_world_btn">
                        <i class="fa-solid fa-floppy-disk"></i> <span>บันทึกโลกและฝ่ายตรงข้าม (${scopeLabel})</span>
                    </button>
                    ${!isBlindHidden ? `
                        <button type="button" class="menu_button cad-btn" id="cad_copy_seed_btn">
                            <i class="fa-solid fa-copy"></i> คัดลอก${esc(seedShort)}
                        </button>
                    ` : ''}
                </div>
            </div>
        </div>
    `;

    const kindSel = body.querySelector('#cad_opp_kind');
    const depthSel = body.querySelector('#cad_opp_depth');
    if (kindSel) kindSel.value = editOpp.kind || 'person';
    if (depthSel) depthSel.value = editOpp.depth || 'surface';

    body.querySelector('#cad_world_peek_btn')?.addEventListener('click', e => {
        e.preventDefault();
        worldBlindPeekStep = 1;
        safeRenderOverlay();
    });
    body.querySelector('#cad_world_peek_cancel')?.addEventListener('click', e => {
        e.preventDefault();
        worldBlindPeekStep = 0;
        safeRenderOverlay();
    });
    body.querySelector('#cad_world_peek_confirm')?.addEventListener('click', e => {
        e.preventDefault();
        worldBlindPeekStep = 2;
        safeRenderOverlay();
    });

    body.querySelector('#cad_pf_reopen_btn')?.addEventListener('click', openPreflightSubView);

    body.querySelector('#cad_open_preflight_btn')?.addEventListener('click', e => {
        e.preventDefault();
        openPreflightSubView();
    });

    body.querySelector('#cad_open_oppgen_btn')?.addEventListener('click', e => {
        e.preventDefault();
        openOppositionSubView(editOpp.depth || 'active');
    });

    body.querySelectorAll('[data-cad-tag]').forEach(btn => {
        btn.addEventListener('click', async e => {
            e.preventDefault();
            await H.toggleBotCardTag(btn.getAttribute('data-cad-tag'));
        });
    });

    const speechMatrixInput = body.querySelector('#cad_speech_matrix');
    body.querySelector('#cad_clear_speech_matrix')?.addEventListener('click', () => {
        speechMatrixInput.value = '';
        speechMatrixInput.dispatchEvent(new Event('input'));
        speechMatrixInput.focus();
    });

    body.querySelector('#cad_save_world_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const nextGrounding = {
            theme_tone: body.querySelector('#cad_wg_tone')?.value.trim() || '',
            period_era: body.querySelector('#cad_wg_era')?.value.trim() || '',
            setting: body.querySelector('#cad_wg_setting')?.value.trim() || '',
            logic_boundaries: body.querySelector('#cad_wg_logic')?.value.trim() || '',
        };
        const nextWorldFabric = sanitizeWorldFabric({
            card_kind: body.querySelector('#cad_wf_kind')?.value || 'character',
            social_strata: body.querySelector('#cad_wf_strata')?.value.trim() || '',
            culture_naming: body.querySelector('#cad_wf_culture')?.value.trim() || '',
            protagonist_hooks: body.querySelector('#cad_wf_hooks')?.value.trim() || '',
        });
        const speechMatrix = sanitizeSpeechMatrix(speechMatrixInput?.value);
        const nextDepth = depthSel?.value || 'surface';
        const seedInput = body.querySelector('#cad_opp_seed');
        const nextOpp = {
            kind: kindSel?.value || 'person',
            depth: nextDepth,
            zone_a_text: body.querySelector('#cad_opp_zonea')?.value.trim() || '',
            ouroboros_seed_en: nextDepth === 'surface'
                ? ''
                : (seedInput ? seedInput.value.trim() : String(editOpp.ouroboros_seed_en ?? '')),
            blindSealed: nextDepth !== 'surface' && Boolean(isBlindHidden ? true : editOpp.blindSealed),
        };

        if (activeScope === 'bot') {
            const entry = H.getBotEntry(bot.key, { create: true }) || sanitizeBotEntry({});
            entry.grounding = nextGrounding;
            entry.worldFabric = nextWorldFabric;
            entry.speechMatrix = speechMatrix;
            entry.opposition = nextOpp;
            H.saveSettings();
        } else if (activeScope === 'chat') {
            const cm = H.getChatMeta({ create: true }) || sanitizeChatMeta({});
            cm.grounding = nextGrounding;
            cm.worldFabric = nextWorldFabric;
            cm.speechMatrix = speechMatrix || null;
            cm.opposition = nextOpp;
            H.saveChatMeta();
        }
        H.emitOppositionUpdated?.(nextOpp);
        H.emitPreflightSaved?.(bot.key);
        refreshUI();
        globalThis.toastr?.success(`บันทึกข้อมูลโลกและฝ่ายตรงข้ามลง${scopeLabel}แล้ว`, 'Cadence', { timeOut: 1800 });
    });

    body.querySelector('#cad_copy_seed_btn')?.addEventListener('click', async e => {
        e.preventDefault();
        const text = body.querySelector('#cad_opp_seed')?.value.trim() || '';
        if (!text) {
            globalThis.toastr?.info(`ยังไม่มีข้อความ${seedTerm}`, 'Cadence', { timeOut: 1800 });
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            globalThis.toastr?.success(`คัดลอก${seedShort}แล้ว`, 'Cadence', { timeOut: 1600 });
        } catch {
            body.querySelector('#cad_opp_seed')?.select();
            globalThis.toastr?.info('เลือกข้อความไว้แล้ว กดคัดลอกได้เลย', 'Cadence', { timeOut: 2200 });
        }
    });

    body.querySelector('#cad_wg_clear_btn')?.addEventListener('click', e => {
        e.preventDefault();
        worldClearConfirm = true;
        safeRenderOverlay();
    });
    body.querySelector('#cad_wg_clear_cancel')?.addEventListener('click', e => {
        e.preventDefault();
        worldClearConfirm = false;
        safeRenderOverlay();
    });
    body.querySelector('#cad_wg_clear_confirm')?.addEventListener('click', e => {
        e.preventDefault();
        let toastMsg = 'ล้างข้อมูล World Grounding ประจำบอทแล้ว';
        if (activeScope === 'chat' && H.hasChat()) {
            const cm = H.getChatMeta({ create: true });
            if (cm) {
                cm.grounding = null;
                cm.worldFabric = null;
                H.saveChatMeta();
            }
            toastMsg = 'ล้างค่าทับ World Grounding ของแชทนี้แล้ว (กลับไปใช้ค่าของบอท)';
        } else if (bot.key) {
            const entry = H.getBotEntry(bot.key, { create: true }) || sanitizeBotEntry({});
            entry.grounding = { theme_tone: '', period_era: '', setting: '', logic_boundaries: '' };
            entry.worldFabric = { ...DEFAULT_WORLD_FABRIC };
            H.saveSettings();
        }
        worldClearConfirm = false;
        H.emitPreflightSaved?.(bot.key);
        refreshUI();
        globalThis.toastr?.success(toastMsg, 'Cadence', { timeOut: 2200 });
    });

    bindAutoGrow(body);
    mountGreetingTranslator(body.querySelector('[data-cad-greeting-translator]'), {
        settings: s,
        canOpenPreflight: Boolean(bot.char),
        getContext: () => ({
            grounding: world.grounding,
            worldFabric: world.worldFabric,
            speechMatrix: world.speechMatrix,
            courtRegister: resolved.effective.courtRegister,
            toggles: resolved.effective,
        }),
    });
}

// ───────────────────────── In-Panel Sub-View A: Pre-Flight Profiler ─────────────────────────

async function applyPreflightResult({ bot, targetScope, hasManualMatrix }) {
    const r = preflightState.result;
    const nextGrounding = {
        theme_tone: String(r.grounding?.theme_tone ?? '').trim(),
        period_era: String(r.grounding?.period_era ?? '').trim(),
        setting: String(r.grounding?.setting ?? '').trim(),
        logic_boundaries: String(r.grounding?.logic_boundaries ?? '').trim(),
    };
    const nextWorldFabric = sanitizeWorldFabric({
        card_kind: r.world_fabric?.card_kind || 'character',
        social_strata: String(r.world_fabric?.social_strata ?? '').trim(),
        culture_naming: String(r.world_fabric?.culture_naming ?? '').trim(),
        protagonist_hooks: String(r.world_fabric?.protagonist_hooks ?? '').trim(),
    });

    const { courtRegister, immersiveMode: _ignoreImmersive, ...otherToggles } = r.toggles;
    const pickRegister = courtRegister && (preflightState.pickRegister ?? !hasManualMatrix);
    const speechMatrix = courtRegister === 'off' ? '' : sanitizeSpeechMatrix(r.speech_matrix);
    const entry = targetScope === 'chat' ? H.getChatMeta({ create: true }) : H.getBotEntry(bot.key, { create: true });
    if (!entry) throw new Error('ไม่พบขอบเขตที่จะบันทึกผลสแกน');
    if (preflightState.pickToggles) Object.assign(entry.toggles, otherToggles);
    if (pickRegister) {
        entry.toggles.courtRegister = courtRegister;
        entry.speechMatrix = targetScope === 'chat' ? speechMatrix || null : speechMatrix;
    }
    if (preflightState.pickGrounding) {
        entry.grounding = nextGrounding;
        entry.worldFabric = nextWorldFabric;
    }
    const saveWorld = targetScope === 'chat' ? H.saveChatMeta() : H.saveSettings();
    const saveTags = preflightState.pickTags && r.tags.length && bot.char
        ? H.applyCardTagChanges(r.tags, []) : undefined;
    await Promise.all([saveWorld, saveTags]);

    H.syncImmersive?.();
    H.emitPreflightSaved?.(bot.key);
    return entry;
}

function renderPreflightSubView(body, { s, bot, botEntry, chatMeta }) {
    const state = preflightState;
    const isCurrent = () => state === preflightState && bot.key === H.currentBotInfo().key;
    const targetScope = activeScope === 'chat' && H.hasChat() ? 'chat' : 'bot';
    const currentTarget = targetScope === 'chat' ? chatMeta : botEntry;
    const isSavedForTarget = () => Boolean(state.saved && state.savedTarget === currentTarget);
    const markEdited = () => {
        state.saved = false;
        state.revision++;
        const label = body.querySelector('#cad_pf_goto_opp_btn span');
        if (label) label.textContent = preflightContinueLabel(isSavedForTarget());
    };
    const p = preflightState.scanPacket;
    const res = preflightState.result;
    const scopeLabel = targetScope === 'chat' ? 'แชทนี้' : 'บอทนี้';
    const saveDisabled = state.saving || state.runningAi ? 'disabled' : '';
    const hasManualMatrix = Boolean(sanitizeSpeechMatrix(
        (targetScope === 'chat' ? chatMeta : botEntry)?.speechMatrix,
    ));
    const detectedRegister = res?.toggles.courtRegister;

    const meterHtml = preflightState.loadingScan
        ? '<div class="cad-card"><small class="cad-hint"><i class="fa-solid fa-spinner fa-spin"></i> กำลังวัดขนาดการ์ดและ Lorebook (0 โทเค็น)…</small></div>'
        : p
            ? `
                <div class="cad-card">
                    <div class="cad-card-title"><i class="fa-solid fa-chart-pie"></i> Local Coverage Meter (0 โทเค็น)</div>
                    <div class="cad-bar-row">
                        <div class="cad-bar-head">
                            <span class="cad-bar-label">ความครอบคลุม</span>
                            <span class="cad-bar-val">${p.coveragePct}% (~${p.estTokens.toLocaleString()} โทเค็น)</span>
                        </div>
                        <div class="cad-bar-track"><div class="cad-bar-fill" style="width:${p.coveragePct}%"></div></div>
                    </div>
                    <div class="cad-kv-list">
                        <div class="cad-kv"><span class="cad-k">การ์ด+ทัก</span><span class="cad-v">${p.breakdown.card.included.toLocaleString()} / ${p.breakdown.card.total.toLocaleString()} อักษร</span></div>
                        <div class="cad-kv"><span class="cad-k">Constant</span><span class="cad-v">${p.breakdown.constantLore.included.toLocaleString()} / ${p.breakdown.constantLore.total.toLocaleString()} อักษร (${p.counts.constantTotal} เอนทรี)</span></div>
                        <div class="cad-kv"><span class="cad-k">Keyword</span><span class="cad-v">${p.breakdown.keywordLore.included.toLocaleString()} / ${p.breakdown.keywordLore.total.toLocaleString()} อักษร (${p.counts.keywordTotal} เอนทรี)</span></div>
                        <div class="cad-kv"><span class="cad-k">ตัดโค้ดแล้ว</span><span class="cad-v">${p.codeStrippedChars.toLocaleString()} อักษร (HTML/CSS/Script)</span></div>
                    </div>
                    ${p.skippedEntries.length ? `
                        <details class="cad-details">
                            <summary>เอนทรีที่ถูกข้าม (${p.skippedEntries.length} รายการ — ไม่ตัดเงียบ)</summary>
                            <ul class="cad-skip-list">${p.skippedEntries.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                        </details>
                    ` : '<small class="cad-hint">รวมทุกเอนทรีครบ 100% ไม่มีรายการที่ถูกข้าม</small>'}
                </div>
            `
            : '';

    const oppBadge = res
        ? (res.opposition_status === 'found' ? 'พบฝ่ายตรงข้ามชัดเจน' : res.opposition_status === 'weak' ? 'ฝ่ายตรงข้ามยังเบา' : 'ยังไม่พบฝ่ายตรงข้าม')
        : '';

    const previewHtml = res ? `
        <div class="cad-card">
            <div class="cad-card-title"><i class="fa-solid fa-clipboard-check"></i> พรีวิวผลวิเคราะห์ (${esc(preflightState.usedProfile)})</div>
            <small class="cad-hint">ติ๊กเฉพาะหัวข้อที่ต้องการแล้วกด <b>บันทึก</b></small>

            <label class="cad-check-row">
                <input type="checkbox" id="cad_pf_pick_toggles" ${preflightState.pickToggles ? 'checked' : ''}>
                <span><b>ชุด Toggle ที่แนะนำ</b></span>
            </label>
            <div class="cad-kv-list">
                ${Object.entries(res.toggles).filter(([k]) => k !== 'hudTheme' && k !== 'courtRegister').map(([k, v]) => `<div class="cad-kv"><span class="cad-k">${esc(TOGGLE_DEFS.find(d => d.key === k)?.label || k)}</span><span class="cad-v">${esc(optionLabel(k, v))}</span></div>`).join('')}
            </div>
            <div class="cad-row">
                <label class="cad-label" for="cad_pf_hud_theme">ธีมหน้าต่าง HUD</label>
                <select id="cad_pf_hud_theme" class="text_pole cad-select">
                    ${HUD_THEMES.map(t => `<option value="${esc(t.id)}"${(res.toggles.hudTheme || DEFAULT_HUD_THEME) === t.id ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}
                </select>
            </div>
            ${res.reason_th ? `<small class="cad-hint">เหตุผล: ${esc(res.reason_th)}</small>` : ''}

            ${detectedRegister ? `
                <div class="cad-section-title"></div>
                <label class="cad-check-row">
                    <input type="checkbox" id="cad_pf_pick_register" ${(preflightState.pickRegister ?? !hasManualMatrix) ? 'checked' : ''}>
                    <span><b>คุมภาษาชนชั้น (${esc(optionLabel('courtRegister', detectedRegister))})</b></span>
                </label>
                ${hasManualMatrix ? '<small class="cad-hint">มีผังเดิมอยู่แล้ว — ติ๊กเพื่อเขียนทับ</small>' : ''}
                ${detectedRegister !== 'off' ? `
                    <div class="cad-form-grid">
                        <label class="cad-form-label" for="cad_pf_speech_matrix">ผังสรรพนาม (Speech Matrix)</label>
                        <textarea id="cad_pf_speech_matrix" class="text_pole cad-textarea cad-autogrow" rows="4">${esc(res.speech_matrix || '')}</textarea>
                    </div>
                ` : ''}
            ` : ''}

            <div class="cad-section-title"></div>
            <label class="cad-check-row">
                <input type="checkbox" id="cad_pf_pick_grounding" ${preflightState.pickGrounding ? 'checked' : ''}>
                <span><b>World Grounding &amp; World Fabric (ปลอดสปอยล์)</b></span>
            </label>
            <div class="cad-form-grid">
                <label class="cad-form-label" for="cad_pf_wg_tone">ธีม/โทน</label>
                <textarea id="cad_pf_wg_tone" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-grounding="theme_tone">${esc(res.grounding.theme_tone || '')}</textarea>
                <label class="cad-form-label" for="cad_pf_wg_era">ยุคสมัย</label>
                <textarea id="cad_pf_wg_era" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-grounding="period_era">${esc(res.grounding.period_era || '')}</textarea>
                <label class="cad-form-label" for="cad_pf_wg_setting">ฉากหลัง</label>
                <textarea id="cad_pf_wg_setting" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-grounding="setting">${esc(res.grounding.setting || '')}</textarea>
                <label class="cad-form-label" for="cad_pf_wg_logic">กฎโลก</label>
                <textarea id="cad_pf_wg_logic" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-grounding="logic_boundaries">${esc(res.grounding.logic_boundaries || '')}</textarea>
                <div class="cad-row">
                    <label class="cad-label" for="cad_pf_wf_kind">ประเภทการ์ด</label>
                    <select id="cad_pf_wf_kind" class="text_pole cad-select" data-cad-pf-fabric="card_kind">
                        <option value="character"${(res.world_fabric?.card_kind || 'character') !== 'world' ? ' selected' : ''}>ตัวละครเดี่ยว</option>
                        <option value="world"${res.world_fabric?.card_kind === 'world' ? ' selected' : ''}>การ์ดโลก·ผู้บรรยาย</option>
                    </select>
                </div>
                <label class="cad-form-label" for="cad_pf_wf_strata">ชนชั้น·ฝ่าย·อาชีพ</label>
                <textarea id="cad_pf_wf_strata" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-fabric="social_strata">${esc(res.world_fabric?.social_strata || '')}</textarea>
                <label class="cad-form-label" for="cad_pf_wf_culture">วัฒนธรรม·การตั้งชื่อ</label>
                <textarea id="cad_pf_wf_culture" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-fabric="culture_naming">${esc(res.world_fabric?.culture_naming || '')}</textarea>
                <label class="cad-form-label" for="cad_pf_wf_hooks">บทบาทที่ {{user}} เข้ากับโลกนี้ได้</label>
                <textarea id="cad_pf_wf_hooks" class="text_pole cad-textarea cad-autogrow" rows="2" data-cad-pf-fabric="protagonist_hooks">${esc(res.world_fabric?.protagonist_hooks || '')}</textarea>
            </div>

            <div class="cad-section-title"></div>
            <label class="cad-check-row">
                <input type="checkbox" id="cad_pf_pick_tags" ${preflightState.pickTags ? 'checked' : ''}>
                <span><b>แท็กการ์ด ST (${res.tags.length} คำ · เชื่อม Memory Hub)</b></span>
            </label>
            <div class="cad-chip-wrap">
                ${res.tags.length ? res.tags.map(t => `<span class="cad-chip cad-chip-accent">${esc(t)}</span>`).join('') : '<small class="cad-hint">ไม่มีแท็กที่แนะนำ</small>'}
            </div>

            <div class="cad-section-title"></div>
            <div class="cad-status-top">
                <span class="cad-pill ${res.opposition_status === 'found' ? 'cad-pill-ok' : 'cad-pill-warn'}">${esc(oppBadge)}</span>
            </div>
            ${res.opposition_note_th ? `<small class="cad-hint">${esc(res.opposition_note_th)}</small>` : ''}

            <div class="cad-actions-row cad-save-actions">
                <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_pf_apply_btn" ${saveDisabled}>
                    <i class="fa-solid fa-floppy-disk"></i> <span>บันทึกผลสแกน (${scopeLabel})</span>
                </button>
                ${res.opposition_status !== 'found' ? `
                    <button type="button" class="menu_button cad-btn" id="cad_pf_goto_opp_btn" ${saveDisabled}>
                        <i class="fa-solid fa-chess-knight"></i> <span>${preflightContinueLabel(isSavedForTarget())}</span>
                    </button>
                ` : ''}
            </div>
        </div>
    ` : '';

    body.innerHTML = `
        <div class="cad-stack">
            <div class="cad-card">
                <div class="cad-row">
                    <label class="cad-label" for="cad_pf_prof">โปรไฟล์สแกนบอท</label>
                    <select id="cad_pf_prof" class="text_pole cad-select">${renderProfileOptions(s.preflightProfile)}</select>
                </div>
                <small class="cad-hint">Input หนัก เหมาะกับ API รายครั้ง/Context กว้าง (เช่น AI Studio)</small>
                <div class="cad-row">
                    <label class="cad-label" for="cad_pf_scope">ขอบเขตการอ่าน</label>
                    <select id="cad_pf_scope" class="text_pole cad-select">
                        ${SCAN_SCOPES.map(sc => `<option value="${esc(sc.id)}"${s.scanScope === sc.id ? ' selected' : ''}>${esc(sc.label)}</option>`).join('')}
                    </select>
                </div>
                ${s.scanScope === 'custom' ? `
                    <div class="cad-row">
                        <label class="cad-label" for="cad_pf_limit">เพดานอักษร (0=ไม่จำกัด)</label>
                        <input id="cad_pf_limit" class="text_pole cad-input" type="number" min="0" step="2000" value="${esc(s.scanCharLimit)}">
                    </div>
                ` : ''}
                <div class="cad-actions-row">
                    ${preflightState.runningAi
                        ? `<button type="button" class="menu_button cad-btn" id="cad_pf_cancel_btn"><i class="fa-solid fa-stop"></i> ยกเลิก</button>
                           <small class="cad-hint"><i class="fa-solid fa-spinner fa-spin"></i> กำลังวิเคราะห์การ์ด…</small>`
                        : `<button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_pf_run_btn" ${!p || state.loadingScan || state.saving ? 'disabled' : ''}>
                               <i class="fa-solid fa-play"></i> ${res ? 'ลองใหม่' : 'เริ่ม'}
                           </button>`}
                </div>
            </div>

            ${preflightState.error ? `
                <div class="cad-card cad-error-box">
                    <div class="cad-card-title"><i class="fa-solid fa-triangle-exclamation"></i> วิเคราะห์ไม่สำเร็จ</div>
                    <small class="cad-hint">${esc(preflightState.error)}</small>
                </div>
            ` : ''}

            ${meterHtml}
            ${previewHtml}
            ${res ? '<div data-cad-greeting-translator></div>' : ''}
        </div>
    `;

    body.querySelector('#cad_pf_prof')?.addEventListener('change', e => {
        H.getSettings().preflightProfile = e.target.value;
        H.saveSettings();
    });

    body.querySelector('#cad_pf_scope')?.addEventListener('change', e => {
        H.getSettings().scanScope = e.target.value;
        H.saveSettings();
        refreshLocalPreScan();
    });

    body.querySelector('#cad_pf_limit')?.addEventListener('change', e => {
        H.getSettings().scanCharLimit = Math.max(0, Math.round(Number(e.target.value) || 0));
        H.saveSettings();
        refreshLocalPreScan();
    });

    body.querySelector('#cad_pf_run_btn')?.addEventListener('click', async e => {
        e.preventDefault();
        if (!isCurrent() || !state.scanPacket || state.loadingScan || state.saving || state.runningAi) return;
        const ac = new AbortController();
        state.abortCtrl = ac;
        state.runningAi = true;
        state.error = '';
        safeRenderOverlay();
        try {
            const { parsed, profileLabel } = await H.runPreflightProfiler({
                scanPacket: state.scanPacket,
                profileId: H.getSettings().preflightProfile,
                signal: ac.signal,
            });
            if (!isCurrent() || ac.signal.aborted || state.abortCtrl !== ac) return;
            markEdited();
            state.result = parsed;
            state.usedProfile = profileLabel;
            state.pickToggles = true;
            state.pickRegister = null;
            state.pickGrounding = true;
            state.pickTags = true;
        } catch (err) {
            if (isCurrent() && state.abortCtrl === ac && !ac.signal.aborted) state.error = err?.message || String(err);
        } finally {
            if (isCurrent() && state.abortCtrl === ac) {
                state.runningAi = false;
                state.abortCtrl = null;
                if (isOverlayOpen() && activeSubView === 'preflight') safeRenderOverlay();
            }
        }
    });

    body.querySelector('#cad_pf_cancel_btn')?.addEventListener('click', e => {
        e.preventDefault();
        preflightState.abortCtrl?.abort();
    });

    body.querySelector('#cad_pf_pick_toggles')?.addEventListener('change', e => { preflightState.pickToggles = e.target.checked; markEdited(); });
    body.querySelector('#cad_pf_pick_register')?.addEventListener('change', e => { preflightState.pickRegister = e.target.checked; markEdited(); });
    body.querySelector('#cad_pf_pick_grounding')?.addEventListener('change', e => { preflightState.pickGrounding = e.target.checked; markEdited(); });
    body.querySelector('#cad_pf_pick_tags')?.addEventListener('change', e => { preflightState.pickTags = e.target.checked; markEdited(); });
    body.querySelector('#cad_pf_hud_theme')?.addEventListener('change', e => {
        if (preflightState.result?.toggles) {
            preflightState.result.toggles.hudTheme = e.target.value;
            markEdited();
        }
    });

    body.querySelector('#cad_pf_speech_matrix')?.addEventListener('input', e => {
        preflightState.result.speech_matrix = e.target.value;
        markEdited();
    });

    body.querySelectorAll('[data-cad-pf-grounding]').forEach(el => {
        el.addEventListener('input', e => {
            const field = e.target.getAttribute('data-cad-pf-grounding');
            if (field && preflightState.result?.grounding) {
                preflightState.result.grounding[field] = e.target.value;
                markEdited();
            }
        });
    });

    body.querySelectorAll('[data-cad-pf-fabric]').forEach(el => {
        const ev = el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(ev, e => {
            const field = e.target.getAttribute('data-cad-pf-fabric');
            if (field && preflightState.result) {
                if (!preflightState.result.world_fabric) {
                    preflightState.result.world_fabric = { ...DEFAULT_WORLD_FABRIC };
                }
                preflightState.result.world_fabric[field] = e.target.value;
                markEdited();
            }
        });
    });

    const savePreflight = async (e, continueToOpposition) => {
        e.preventDefault();
        if (!isCurrent() || !state.result || state.saving || state.runningAi) return;
        if (continueToOpposition && isSavedForTarget()) {
            openOppositionSubView('active');
            return;
        }
        const revision = state.revision;
        state.saving = true;
        state.error = '';
        safeRenderOverlay();
        let applied = false;
        try {
            const entry = await applyPreflightResult({ bot, targetScope, hasManualMatrix });
            if (isCurrent() && revision === state.revision) {
                state.savedTarget = entry;
                state.saved = true;
                const activeTarget = activeScope === 'chat' && H.hasChat() ? H.getChatMeta() : H.getBotEntry(bot.key);
                applied = entry === activeTarget;
                globalThis.toastr?.success(`บันทึกผลวิเคราะห์ Pre-Flight ลง${scopeLabel}แล้ว`, 'Cadence', { timeOut: 2000 });
            }
        } catch (err) {
            if (isCurrent()) state.error = err?.message || String(err);
        } finally {
            state.saving = false;
        }
        if (applied && isOverlayOpen() && activeSubView === 'preflight') {
            if (continueToOpposition) {
                openOppositionSubView('active');
                refreshSettingsDrawer();
                return;
            }
            activeSubView = null;
        }
        refreshUI();
    };
    body.querySelector('#cad_pf_apply_btn')?.addEventListener('click', e => savePreflight(e, false));
    body.querySelector('#cad_pf_goto_opp_btn')?.addEventListener('click', e => savePreflight(e, true));

    bindAutoGrow(body);
    if (res) {
        const saved = resolveWorldData(botEntry, targetScope === 'chat' ? chatMeta : null);
        const savedToggle = key => resolveScopeDisplayValue(key, {
            scope: targetScope, globalToggles: s.global, botToggles: botEntry?.toggles, chatToggles: chatMeta?.toggles,
        });
        mountGreetingTranslator(body.querySelector('[data-cad-greeting-translator]'), {
            settings: s,
            inPreflight: true,
            getContext: () => {
                const pickRegister = detectedRegister && (preflightState.pickRegister ?? !hasManualMatrix);
                const suggestedToggle = key => (preflightState.pickToggles ? res.toggles[key] : null) ?? savedToggle(key);
                return {
                    grounding: res.grounding,
                    worldFabric: res.world_fabric,
                    courtRegister: pickRegister ? detectedRegister : savedToggle('courtRegister'),
                    speechMatrix: pickRegister ? (detectedRegister === 'off' ? '' : res.speech_matrix) : saved.speechMatrix,
                    toggles: {
                        writingStyle: suggestedToggle('writingStyle'),
                        rawLanguage: suggestedToggle('rawLanguage'),
                        pov: suggestedToggle('pov'),
                    },
                };
            },
        });
    }
}

// ───────────────────────── In-Panel Sub-View B: Opposition Generator (3x3) ─────────────────────────

function renderOppositionSubView(body, { s, bot, ouroborosTiming }) {
    const state = oppGenState;
    const isCurrent = () => state === oppGenState && bot.key === H.currentBotInfo().key;
    const targetScope = activeScope === 'chat' && H.hasChat() ? 'chat' : 'bot';
    const scopeLabel = targetScope === 'chat' ? 'แชทนี้' : 'บอทนี้';
    const res = oppGenState.result;
    const hasOuroboros = Boolean(H.isOuroborosPresent?.());
    const seedTerm = hasOuroboros ? 'Ouroboros Seed' : 'ปมลับรอจุดชนวน (Hidden Thread)';
    const seedShort = hasOuroboros ? 'Seed' : 'ปมลับ';
    const showBlindOption = oppGenState.depth === 'hidden' || oppGenState.depth === 'active';
    const isResultBlindHidden = Boolean(res && res.depth !== 'surface' && oppGenState.blindSealed && !oppGenState.blindPeek);

    const depthHint = oppGenState.depth === 'hidden'
        ? `ลึก (Hidden): Zone A ปลอดชื่อและสปอยล์ 100% · ผนึกตัวตนจริงและ Arc ลง ${seedTerm}`
        : oppGenState.depth === 'active'
            ? `กลาง (Active): Zone A ใส่เฉพาะเปลือกนอกที่มองเห็น · เก็บแผนลับใน ${seedTerm}`
            : `ตื้น (Surface): ลง Zone A เต็มชุด (ไม่สร้าง ${seedTerm})`;

    body.innerHTML = `
        <div class="cad-stack">
            ${ouroborosTiming?.note ? `
                <div class="cad-card cad-card-warn">
                    <i class="fa-solid fa-circle-info"></i>
                    <span>${esc(ouroborosTiming.note)}</span>
                </div>
            ` : ''}

            <div class="cad-card">
                <div class="cad-row">
                    <label class="cad-label" for="cad_og_prof">โปรไฟล์ฝ่ายตรงข้าม</label>
                    <select id="cad_og_prof" class="text_pole cad-select">${renderProfileOptions(s.oppositionProfile)}</select>
                </div>
                <small class="cad-hint">Input เบา เหมาะกับโมเดลสายแต่งเรื่อง</small>

                <div class="cad-row">
                    <label class="cad-label" for="cad_og_kind">ลักษณะ</label>
                    <select id="cad_og_kind" class="text_pole cad-select">
                        ${OPPOSITION_KINDS.map(k => `<option value="${esc(k.id)}"${oppGenState.kind === k.id ? ' selected' : ''}>${esc(k.label)}</option>`).join('')}
                    </select>
                </div>
                <div class="cad-row">
                    <label class="cad-label" for="cad_og_depth">ระดับความลึก</label>
                    <select id="cad_og_depth" class="text_pole cad-select">
                        ${OPPOSITION_DEPTHS.map(d => `<option value="${esc(d.id)}"${oppGenState.depth === d.id ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}
                    </select>
                </div>
                <small class="cad-hint">${esc(depthHint)}</small>

                ${showBlindOption ? `
                    <label class="cad-check-row">
                        <input type="checkbox" id="cad_og_blind" ${oppGenState.blindSealed ? 'checked' : ''}>
                        <span>ปิดตา (ซ่อนเนื้อหาปมลับ รอเซอร์ไพรส์ในเรื่อง)</span>
                    </label>
                ` : ''}

                <label class="cad-form-label" for="cad_og_hint">แนวทางเพิ่มเติม (ไม่บังคับ)</label>
                <input id="cad_og_hint" class="text_pole cad-input-full" type="text" value="${esc(oppGenState.userHint)}" placeholder="เช่น ขุนนางคู่แข่งที่แอบปล่อยข่าวลือ หรือโรคระบาดที่กำลังลาม">

                <div class="cad-actions-row">
                    ${oppGenState.runningAi
                        ? `<button type="button" class="menu_button cad-btn" id="cad_og_cancel_btn"><i class="fa-solid fa-stop"></i> ยกเลิก</button>
                           <small class="cad-hint"><i class="fa-solid fa-spinner fa-spin"></i> กำลังร่างฝ่ายตรงข้าม…</small>`
                        : `<button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_og_run_btn">
                               <i class="fa-solid fa-play"></i> ${res ? 'ลองใหม่' : 'เริ่ม'}
                           </button>`}
                </div>
            </div>

            ${oppGenState.error ? `
                <div class="cad-card cad-error-box">
                    <div class="cad-card-title"><i class="fa-solid fa-triangle-exclamation"></i> สร้างไม่สำเร็จ</div>
                    <small class="cad-hint">${esc(oppGenState.error)}</small>
                </div>
            ` : ''}

            ${res ? `
                <div class="cad-card">
                    <div class="cad-card-title"><i class="fa-solid fa-chess-knight"></i> ${esc(isResultBlindHidden ? 'ผนึกปมลับพร้อมทำงานแล้ว (โหมดปิดตา)' : (res.title_th || 'ผลลัพธ์ฝ่ายตรงข้าม'))} (${esc(oppGenState.usedProfile)})</div>
                    ${!isResultBlindHidden && res.summary_th ? `<small class="cad-hint">${esc(res.summary_th)}</small>` : ''}

                    <label class="cad-form-label" for="cad_og_out_zonea">${res.depth === 'hidden' ? 'Zone A (บรรยากาศจางๆ ปลอดสปอยล์)' : 'ข้อมูลสำหรับ Zone A'}</label>
                    <textarea id="cad_og_out_zonea" class="text_pole cad-textarea" rows="3">${esc(res.zone_a_text)}</textarea>

                    ${res.depth !== 'surface' ? (
                        isResultBlindHidden
                            ? `
                                <small class="cad-hint">เนื้อหา${esc(seedTerm)}ถูกซ่อนไว้ในโหมดปิดตา กด <b>บันทึกฝ่ายตรงข้าม</b> เพื่อเปิดใช้งานได้ทันทีโดยไม่โดนสปอยล์</small>
                                <div class="cad-actions-row">
                                    <button type="button" class="menu_button cad-btn" id="cad_og_peek_btn">
                                        <i class="fa-solid fa-eye"></i> แอบดูปมลับ
                                    </button>
                                </div>
                            `
                            : `
                                <label class="cad-form-label" for="cad_og_out_seed">${esc(seedTerm)} (อังกฤษ — ไม่ส่งเข้า Zone A)</label>
                                <textarea id="cad_og_out_seed" class="text_pole cad-textarea" rows="4">${esc(res.ouroboros_seed_en)}</textarea>
                            `
                    ) : `<small class="cad-hint">ระดับตื้น (Surface) จะไม่สร้าง ${esc(seedTerm)}</small>`}

                    <div class="cad-actions-row cad-save-actions">
                        <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_og_save_btn">
                            <i class="fa-solid fa-floppy-disk"></i> <span>บันทึกฝ่ายตรงข้าม (${scopeLabel})</span>
                        </button>
                        ${res.ouroboros_seed_en && !isResultBlindHidden ? `
                            <button type="button" class="menu_button cad-btn" id="cad_og_copy_btn">
                                <i class="fa-solid fa-copy"></i> คัดลอก${esc(seedShort)}
                            </button>
                        ` : ''}
                    </div>
                </div>
            ` : ''}
        </div>
    `;

    body.querySelector('#cad_og_prof')?.addEventListener('change', e => {
        H.getSettings().oppositionProfile = e.target.value;
        H.saveSettings();
    });

    body.querySelector('#cad_og_kind')?.addEventListener('change', e => {
        oppGenState.kind = e.target.value;
        safeRenderOverlay();
    });

    body.querySelector('#cad_og_depth')?.addEventListener('change', e => {
        oppGenState.depth = e.target.value;
        if (oppGenState.depth === 'surface') oppGenState.blindSealed = false;
        safeRenderOverlay();
    });

    body.querySelector('#cad_og_blind')?.addEventListener('change', e => {
        oppGenState.blindSealed = Boolean(e.target.checked);
        oppGenState.blindPeek = false;
        safeRenderOverlay();
    });

    body.querySelector('#cad_og_peek_btn')?.addEventListener('click', e => {
        e.preventDefault();
        oppGenState.blindPeek = true;
        safeRenderOverlay();
    });

    body.querySelector('#cad_og_hint')?.addEventListener('input', e => {
        oppGenState.userHint = e.target.value;
    });

    body.querySelector('#cad_og_run_btn')?.addEventListener('click', async e => {
        e.preventDefault();
        if (!isCurrent() || state.runningAi) return;
        const ac = new AbortController();
        state.abortCtrl = ac;
        state.runningAi = true;
        state.error = '';
        state.blindPeek = false;
        safeRenderOverlay();
        try {
            const { parsed, profileLabel } = await H.runOppositionGenerator({
                kind: state.kind,
                depth: state.depth,
                userHint: state.userHint,
                profileId: H.getSettings().oppositionProfile,
                targetScope,
                signal: ac.signal,
            });
            if (!isCurrent() || ac.signal.aborted || state.abortCtrl !== ac) return;
            state.result = parsed;
            state.usedProfile = profileLabel;
        } catch (err) {
            if (isCurrent() && state.abortCtrl === ac && !ac.signal.aborted) state.error = err?.message || String(err);
        } finally {
            if (isCurrent() && state.abortCtrl === ac) {
                state.runningAi = false;
                state.abortCtrl = null;
                if (isOverlayOpen() && activeSubView === 'opposition') safeRenderOverlay();
            }
        }
    });

    body.querySelector('#cad_og_cancel_btn')?.addEventListener('click', e => {
        e.preventDefault();
        oppGenState.abortCtrl?.abort();
    });

    body.querySelector('#cad_og_save_btn')?.addEventListener('click', e => {
        e.preventDefault();
        if (!isCurrent() || !oppGenState.result) return;
        const seedField = body.querySelector('#cad_og_out_seed');
        const nextOpp = {
            kind: oppGenState.result.kind,
            depth: oppGenState.result.depth,
            zone_a_text: body.querySelector('#cad_og_out_zonea')?.value.trim() || '',
            ouroboros_seed_en: oppGenState.result.depth === 'surface'
                ? ''
                : (seedField ? seedField.value.trim() : String(oppGenState.result.ouroboros_seed_en ?? '').trim()),
            blindSealed: oppGenState.result.depth !== 'surface' && Boolean(oppGenState.blindSealed),
        };

        if (targetScope === 'bot' && bot.key) {
            const entry = H.getBotEntry(bot.key, { create: true });
            entry.opposition = nextOpp;
            H.saveSettings();
        } else if (targetScope === 'chat') {
            const cm = H.getChatMeta({ create: true });
            cm.opposition = nextOpp;
            H.saveChatMeta();
        }
        worldBlindPeekStep = 0;
        H.emitOppositionUpdated?.(nextOpp);
        activeSubView = null;
        refreshUI();
        globalThis.toastr?.success(`บันทึกฝ่ายตรงข้ามลง${scopeLabel}แล้ว`, 'Cadence', { timeOut: 1800 });
    });

    body.querySelector('#cad_og_copy_btn')?.addEventListener('click', async e => {
        e.preventDefault();
        const text = body.querySelector('#cad_og_out_seed')?.value.trim() || '';
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            globalThis.toastr?.success(`คัดลอก${seedShort}แล้ว`, 'Cadence', { timeOut: 1600 });
        } catch {
            body.querySelector('#cad_og_out_seed')?.select();
            globalThis.toastr?.info('เลือกข้อความไว้แล้ว กดคัดลอกได้เลย', 'Cadence', { timeOut: 2200 });
        }
    });
}

// ───────────────────────── Tab 3: HUD Config & Preview ─────────────────────────

const HUD_MODULE_META = Object.freeze({
    scene: Object.freeze({ title: 'ฉาก (Scene)', sub: 'loc · time · cast · pos' }),
    vibe: Object.freeze({ title: 'โรแมนซ์ / บรรยากาศ (Vibe)', sub: 'outfit · mood · dist · note' }),
    rpg: Object.freeze({ title: 'สเตตัส / ไอเทม (RPG)', sub: 'hp · mp · st · hand · inv · gold' }),
    cad_cue: Object.freeze({ title: 'ทางเลือกฉาก (Scene Cue)', sub: '3 Action + 1 Wildcard (<cad_cue>)' }),
});

function formatHudYieldLabel(hud) {
    return hud.schema.cueEnabled ? 'หลบสถานะ + ทางเลือกฉาก' : 'หลบให้บอท';
}

function formatHudSummaryLabel(bundle, schema) {
    if (!bundle || bundle === 'off' || !schema?.enabled) return 'ปิด';
    if (bundle === 'scene') return 'ฉากทั่วไป';
    if (bundle === 'romance') return 'โรแมนซ์';
    if (bundle === 'rpg') return 'RPG';
    const order = Array.isArray(schema.order) && schema.order.length ? schema.order : DEFAULT_HUD_ORDER;
    const parts = [];
    for (const id of order) {
        if (id === 'scene' && schema.modules.includes('scene')) parts.push('ฉาก');
        else if (id === 'vibe' && schema.modules.includes('vibe')) parts.push('โรแมนซ์');
        else if (id === 'rpg' && schema.modules.includes('rpg')) parts.push('RPG');
        else if (id === 'custom' && schema.customFields.length) parts.push(`กำหนดเอง(${schema.customFields.length})`);
        else if (id === 'cad_cue' && schema.cueEnabled) parts.push('ทางเลือกฉาก');
    }
    return parts.length ? parts.join(' + ') : 'กำหนดเอง';
}

function saveScopeHudState({ bundle = undefined, custom = undefined, clearToInherit = false } = {}) {
    if (activeScope === 'global') {
        const s = H.getSettings();
        if (bundle !== undefined) s.global.hudBundle = bundle;
        if (custom !== undefined) s.hudCustom = sanitizeHudCustom(custom);
        H.saveSettings();
    } else if (activeScope === 'bot') {
        const bot = H.currentBotInfo();
        if (!bot.key) return;
        const entry = H.getBotEntry(bot.key, { create: true });
        if (clearToInherit) {
            entry.toggles.hudBundle = INHERIT;
            entry.hudCustom = null;
        } else {
            if (bundle !== undefined) entry.toggles.hudBundle = bundle;
            if (custom !== undefined) entry.hudCustom = sanitizeHudCustom(custom);
        }
        H.saveSettings();
    } else if (activeScope === 'chat') {
        const cm = H.getChatMeta({ create: true });
        if (!cm) return;
        if (clearToInherit) {
            cm.toggles.hudBundle = INHERIT;
            cm.hudCustom = null;
        } else {
            if (bundle !== undefined) cm.toggles.hudBundle = bundle;
            if (custom !== undefined) cm.hudCustom = sanitizeHudCustom(custom);
        }
        H.saveChatMeta();
    }
    H.syncImmersive?.();
    refreshUI();
}

/**
 * Touch-friendly drag & drop reordering using Pointer Events ONLY
 * (HTML5 draggable does not work on iOS Safari touch screens).
 */
function bindHudModuleReorder(listEl, onCommitOrder) {
    if (!listEl) return;
    const handles = listEl.querySelectorAll('.cad-drag-handle');
    handles.forEach(handle => {
        handle.addEventListener('pointerdown', e => {
            if (e.button !== undefined && e.button !== 0) return;
            const row = handle.closest('.cad-hud-mod-row');
            if (!row) return;
            e.preventDefault();

            const pointerId = e.pointerId;
            const readOrder = () => [...listEl.querySelectorAll('.cad-hud-mod-row')]
                .map(el => el.getAttribute('data-cad-mod-id'))
                .filter(Boolean);
            const startOrder = readOrder();

            row.classList.add('is-dragging');
            try { handle.setPointerCapture?.(pointerId); } catch { /* ignore */ }

            const onMove = ev => {
                if (ev.pointerId !== pointerId) return;
                ev.preventDefault();
                const siblings = [...listEl.querySelectorAll('.cad-hud-mod-row')]
                    .filter(el => el !== row);
                for (const sib of siblings) {
                    const rect = sib.getBoundingClientRect();
                    const midY = rect.top + rect.height / 2;
                    if (ev.clientY < midY) {
                        if (sib !== row.nextElementSibling) {
                            listEl.insertBefore(row, sib);
                        }
                        return;
                    }
                }
                if (row.nextElementSibling) {
                    listEl.appendChild(row);
                }
            };

            const finish = ev => {
                if (ev && ev.pointerId !== undefined && ev.pointerId !== pointerId) return;
                row.classList.remove('is-dragging');
                try { handle.releasePointerCapture?.(pointerId); } catch { /* ignore */ }
                handle.removeEventListener('pointermove', onMove);
                handle.removeEventListener('pointerup', finish);
                handle.removeEventListener('pointercancel', finish);
                const nextOrder = readOrder();
                if (nextOrder.join(',') !== startOrder.join(',')) {
                    onCommitOrder?.(nextOrder);
                }
            };

            handle.addEventListener('pointermove', onMove);
            handle.addEventListener('pointerup', finish);
            handle.addEventListener('pointercancel', finish);
        });
    });
}

function renderHudTab(body, data) {
    const { s, bot, botEntry, chatMeta, resolved, hud, hudState, sceneCues } = data;
    const layerBundle = getLayerToggleValue('hudBundle', data);
    const isInheriting = activeScope !== 'global' && layerBundle === INHERIT;

    const displayBundle = resolveScopeDisplayValue('hudBundle', {
        scope: activeScope,
        globalToggles: s.global,
        botToggles: botEntry?.toggles,
        chatToggles: chatMeta?.toggles,
    }) || 'off';

    const rawScopeCustom = activeScope === 'chat'
        ? (chatMeta?.hudCustom || botEntry?.hudCustom || s.hudCustom)
        : activeScope === 'bot'
            ? (botEntry?.hudCustom || s.hudCustom)
            : s.hudCustom;
    const scopeCustom = sanitizeHudCustom(rawScopeCustom);
    const scopeFlags = bundleToModuleFlags(displayBundle, scopeCustom);
    const effLabel = hud.autoYielded
        ? formatHudYieldLabel(hud)
        : `${formatHudSummaryLabel(resolved.raw.hudBundle, hud.schema)} (${sourceBadge(resolved.sources.hudBundle)})`;
    const scopeLabel = activeScope === 'chat' ? 'แชทนี้' : activeScope === 'bot' ? 'บอทนี้' : 'ทั่วไป';
    const parentScopeText = activeScope === 'chat' ? 'ตามบอท' : 'ตามค่าทั่วไป';

    const modRowsHtml = scopeCustom.order.map((id, idx) => {
        const meta = id === 'custom'
            ? { title: 'กำหนดเอง (Custom)', sub: `ช่องเพิ่มเอง (${scopeCustom.fields.length}/3)` }
            : HUD_MODULE_META[id];
        const checked = Boolean(scopeFlags[id]);
        const isFirst = idx === 0;
        const isLast = idx === scopeCustom.order.length - 1;
        return `
            <div class="cad-hud-mod-row" data-cad-mod-id="${esc(id)}">
                <span class="cad-drag-handle" role="button" tabindex="-1" aria-label="ลากเรียงลำดับ ${esc(meta.title)}">
                    <i class="fa-solid fa-grip-vertical"></i>
                </span>
                <input id="cad_mod_chk_${esc(id)}" type="checkbox" class="cad-hud-mod-check" data-cad-mod-toggle="${esc(id)}" ${checked ? 'checked' : ''}>
                <label class="cad-hud-mod-info" for="cad_mod_chk_${esc(id)}">
                    <span class="cad-hud-mod-title">${esc(meta.title)}</span>
                    <span class="cad-hud-mod-sub">${esc(meta.sub)}</span>
                </label>
                <div class="cad-hud-mod-moves">
                    <button type="button" class="menu_button cad-hud-move-btn" data-cad-mod-move="-1" data-cad-mod-target="${esc(id)}" aria-label="เลื่อนขึ้น" ${isFirst ? 'disabled' : ''}>
                        <i class="fa-solid fa-chevron-up"></i>
                    </button>
                    <button type="button" class="menu_button cad-hud-move-btn" data-cad-mod-move="1" data-cad-mod-target="${esc(id)}" aria-label="เลื่อนลง" ${isLast ? 'disabled' : ''}>
                        <i class="fa-solid fa-chevron-down"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    const customRowsHtml = scopeCustom.fields.map((f, idx) => `
        <div class="cad-custom-row" data-cad-cf-idx="${idx}">
            <div class="cad-row">
                <input type="text" class="text_pole cad-cf-key" value="${esc(f.key)}" placeholder="คีย์ (เช่น trust)" aria-label="คีย์ช่องกำหนดเอง">
                <input type="text" class="text_pole cad-cf-label" value="${esc(f.label)}" placeholder="ชื่อแสดง (เช่น ความไว้ใจ)" aria-label="ชื่อแสดงช่องกำหนดเอง">
            </div>
            <div class="cad-row">
                <select class="text_pole cad-select cad-cf-type" aria-label="ประเภทช่องกำหนดเอง">
                    ${CUSTOM_FIELD_TYPES.map(t => `<option value="${esc(t)}" ${f.type === t ? 'selected' : ''}>${esc(CUSTOM_TYPE_LABELS[t])}</option>`).join('')}
                </select>
                <button type="button" class="menu_button cad-btn" data-cad-cf-del="${idx}" aria-label="ลบ">
                    <i class="fa-solid fa-trash"></i> ลบ
                </button>
            </div>
        </div>
    `).join('');

    const showCustomBuilder = Boolean(scopeFlags.custom || displayBundle === 'custom');

    const quickPresets = [
        { id: 'off', label: 'ปิดทั้งหมด' },
        { id: 'scene', label: 'ฉาก' },
        { id: 'romance', label: 'โรแมนซ์' },
        { id: 'rpg', label: 'RPG' },
        { id: 'both', label: 'โรแมนซ์+RPG' },
    ];

    const layerTheme = getLayerToggleValue('hudTheme', data);
    const isThemeInheriting = activeScope !== 'global' && layerTheme === INHERIT;
    const displayTheme = resolveScopeDisplayValue('hudTheme', {
        scope: activeScope,
        globalToggles: s.global,
        botToggles: botEntry?.toggles,
        chatToggles: chatMeta?.toggles,
    }) || DEFAULT_HUD_THEME;
    const effectiveTheme = hud.theme || DEFAULT_HUD_THEME;
    const effectiveThemeDef = getHudTheme(effectiveTheme);

    const themeGridHtml = HUD_THEMES.map(t => {
        const isSelected = displayTheme === t.id;
        const miniBadge = t.id === 'oriental'
            ? '<span class="cad-theme-mini-seal">記</span>'
            : '<span class="cad-theme-mini-dot"></span>';
        return `
            <button type="button" class="cad-theme-swatch ${isSelected ? 'is-active' : ''}" data-cad-hud-theme="${esc(t.id)}">
                <div class="cad-theme-mini" data-hud-theme="${esc(t.id)}" aria-hidden="true">
                    ${getHudMiniOrnamentHtml(t.id)}
                    <div class="cad-theme-mini-head">
                        ${miniBadge}
                        <span class="cad-theme-mini-line"></span>
                    </div>
                    <div class="cad-theme-mini-bar"><span class="cad-theme-mini-fill"></span></div>
                </div>
                <div class="cad-theme-meta">
                    <div class="cad-theme-name">
                        <span>${esc(t.label)}</span>
                        ${isSelected ? '<i class="fa-solid fa-check cad-theme-check" aria-hidden="true"></i>' : ''}
                    </div>
                    <div class="cad-theme-tag">${esc(t.tagline)}</div>
                </div>
            </button>
        `;
    }).join('');

    body.innerHTML = `
        <div class="cad-stack">
            <div class="cad-card">
                <div class="cad-status-top">
                    <div class="cad-card-title"><i class="fa-solid fa-cubes"></i> โมดูล HUD</div>
                    ${activeScope !== 'global' && !isInheriting ? `
                        <button type="button" class="menu_button cad-btn" id="cad_hud_inherit_btn">
                            <i class="fa-solid fa-rotate-left"></i> ใช้${esc(parentScopeText)}
                        </button>
                    ` : ''}
                </div>
                <div class="cad-toggle-foot">
                    ${isInheriting
                        ? `<small class="cad-hint">กำลังใช้${esc(parentScopeText)} (${esc(optionLabel('hudBundle', displayBundle))}) — แตะสวิตช์หรือลากเรียงด้านล่างเพื่อตั้งค่าเฉพาะ${esc(scopeLabel)}</small>`
                        : `<small class="cad-hint">เปิดผสมหลายโมดูลพร้อมกันได้ และลากด้ามจับหรือกดลูกศรเพื่อเรียงลำดับบนล่าง</small>`}
                    <span class="cad-pill cad-pill-muted">ใช้จริง: ${esc(effLabel)}</span>
                </div>
                <div class="cad-hud-presets">
                    ${quickPresets.map(p => `
                        <button type="button" class="menu_button cad-btn" data-cad-hud-preset="${esc(p.id)}">${esc(p.label)}</button>
                    `).join('')}
                </div>
                <div class="cad-hud-mod-list" id="cad_hud_mod_list">
                    ${modRowsHtml}
                </div>
                <div class="cad-actions-row">
                    <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_open_sheet_from_tab">
                        <i class="fa-solid fa-up-right-from-square"></i> หน้าต่าง HUD
                    </button>
                </div>
            </div>

            <div class="cad-card">
                <div class="cad-status-top">
                    <div class="cad-card-title"><i class="fa-solid fa-palette" aria-hidden="true"></i> ธีมหน้าต่าง HUD</div>
                    ${activeScope !== 'global' && !isThemeInheriting ? `
                        <button type="button" class="menu_button cad-btn" id="cad_hud_theme_inherit_btn">
                            <i class="fa-solid fa-rotate-left" aria-hidden="true"></i> ใช้${esc(parentScopeText)}
                        </button>
                    ` : ''}
                </div>
                <div class="cad-toggle-foot">
                    ${isThemeInheriting
                        ? `<small class="cad-hint">กำลังใช้${esc(parentScopeText)} — แตะการ์ดธีมด้านล่างเพื่อตั้งค่าเฉพาะ${esc(scopeLabel)}</small>`
                        : `<small class="cad-hint">ปรับสีสว่าง/มืดตามธีมหลักของ SillyTavern อัตโนมัติ</small>`}
                    <span class="cad-pill cad-pill-muted">ใช้จริง: ${esc(effectiveThemeDef.label)} (${esc(sourceBadge(hud.themeSource || resolved.sources.hudTheme))})</span>
                </div>
                <div class="cad-theme-grid">
                    ${themeGridHtml}
                </div>
            </div>

            ${hud.autoYieldReason ? `
                <div class="cad-card cad-card-warn">
                    <i class="fa-solid fa-shield-halved"></i>
                    <div class="cad-stack">
                        <div><b>ตรวจพบเอนจินในตัวบอท:</b> ${esc(hud.autoYieldReason)}</div>
                        <small class="cad-hint">Auto-Yield พักเฉพาะโมดูลสถานะ &lt;hud&gt; ส่วนทางเลือกฉาก (Scene Cue) เปิดแยกได้</small>
                        <label class="cad-check-row">
                            <input type="checkbox" id="cad_hud_force" ${hud.forceEnable ? 'checked' : ''}>
                            <span>บังคับเปิด Cadence HUD ทับระบบ Auto-Yield</span>
                        </label>
                    </div>
                </div>
            ` : ''}

            ${showCustomBuilder ? `
                <div class="cad-card">
                    <div class="cad-card-title"><i class="fa-solid fa-sliders"></i> ช่องกำหนดเอง (${scopeCustom.fields.length}/3)</div>
                    <div class="cad-stack" id="cad_cf_list">
                        ${customRowsHtml || '<small class="cad-hint">ยังไม่มีช่องเพิ่ม — แตะ เพิ่มช่อง เพื่อสร้างหลอดค่า ตัวเลข รายการ หรือข้อความสั้น (สูงสุด 3 ช่อง)</small>'}
                    </div>
                    <div class="cad-actions-row">
                        ${scopeCustom.fields.length < 3 ? `
                            <button type="button" class="menu_button cad-btn cad-btn-primary" id="cad_cf_add_btn">
                                <i class="fa-solid fa-plus"></i> เพิ่มช่อง
                            </button>
                        ` : ''}
                        <button type="button" class="menu_button cad-btn" id="cad_cf_save_btn">
                            <i class="fa-solid fa-floppy-disk"></i> บันทึก
                        </button>
                    </div>
                </div>
            ` : ''}

            <div class="cad-card">
                <div class="cad-card-title"><i class="fa-solid fa-compass" aria-hidden="true"></i> ตั้งค่าทางเลือกฉาก (Scene Cue)</div>
                <div class="cad-stack">
                    <div class="cad-row">
                        <label class="cad-label" for="cad_cue_fold_mode">การพับการ์ด</label>
                        <select id="cad_cue_fold_mode" class="text_pole cad-select">
                            <option value="collapsed" ${!s.cueDefaultExpanded ? 'selected' : ''}>พับไว้ก่อน (Default)</option>
                            <option value="expanded" ${s.cueDefaultExpanded ? 'selected' : ''}>กางอัตโนมัติ</option>
                        </select>
                    </div>
                    <div class="cad-row">
                        <label class="cad-label" for="cad_cue_tap_mode">เมื่อแตะการ์ด</label>
                        <select id="cad_cue_tap_mode" class="text_pole cad-select">
                            <option value="insert" ${s.cueTapMode !== 'send' ? 'selected' : ''}>วางลงช่องพิมพ์ (Default)</option>
                            <option value="send" ${s.cueTapMode === 'send' ? 'selected' : ''}>ส่งทันที</option>
                        </select>
                    </div>
                </div>
            </div>

            <div class="cad-hud-preview-stage" data-hud-theme="${esc(effectiveTheme)}">
                ${renderHudCardsHtml(hud, hudState, sceneCues, s)}
            </div>
        </div>
    `;

    bindHudCueInteractions(body.querySelector('.cad-hud-preview-stage'), sceneCues, { closeSheet: false });

    body.querySelector('#cad_cue_fold_mode')?.addEventListener('change', e => {
        const settings = H.getSettings();
        settings.cueDefaultExpanded = e.target.value === 'expanded';
        cueFoldState = { msgKey: '', expanded: settings.cueDefaultExpanded };
        H.saveSettings();
        refreshUI();
    });

    body.querySelector('#cad_cue_tap_mode')?.addEventListener('change', e => {
        const settings = H.getSettings();
        settings.cueTapMode = e.target.value === 'send' ? 'send' : 'insert';
        H.saveSettings();
        refreshUI();
    });

    body.querySelector('#cad_hud_theme_inherit_btn')?.addEventListener('click', e => {
        e.preventDefault();
        setLayerToggleValue('hudTheme', INHERIT);
    });

    body.querySelectorAll('[data-cad-hud-theme]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const nextTheme = btn.getAttribute('data-cad-hud-theme');
            if (!nextTheme) return;
            setLayerToggleValue('hudTheme', nextTheme);
        });
    });

    const readCustomFields = () => {
        const rows = body.querySelectorAll('.cad-custom-row');
        if (!rows.length && !showCustomBuilder) return scopeCustom.fields;
        return [...rows].map(row => ({
            key: row.querySelector('.cad-cf-key')?.value || '',
            label: row.querySelector('.cad-cf-label')?.value || '',
            type: row.querySelector('.cad-cf-type')?.value || 'text',
        }));
    };

    const readModuleFlags = () => {
        const out = { ...scopeFlags };
        body.querySelectorAll('[data-cad-mod-toggle]').forEach(chk => {
            const id = chk.getAttribute('data-cad-mod-toggle');
            if (id) out[id] = Boolean(chk.checked);
        });
        return out;
    };

    const commitModulesAndOrder = ({ flags = readModuleFlags(), order = scopeCustom.order, fields = readCustomFields() } = {}) => {
        const cleanOrder = sanitizeHudOrder(order);
        const nextBundle = moduleFlagsToBundle(flags);
        saveScopeHudState({
            bundle: nextBundle,
            custom: {
                modules: {
                    scene: Boolean(flags.scene),
                    vibe: Boolean(flags.vibe),
                    rpg: Boolean(flags.rpg),
                    custom: Boolean(flags.custom),
                    cad_cue: Boolean(flags.cad_cue),
                },
                order: cleanOrder,
                fields,
            },
        });
    };

    body.querySelector('#cad_hud_inherit_btn')?.addEventListener('click', e => {
        e.preventDefault();
        saveScopeHudState({ clearToInherit: true });
    });

    body.querySelectorAll('[data-cad-hud-preset]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const preset = btn.getAttribute('data-cad-hud-preset');
            const keepCue = Boolean(scopeFlags.cad_cue);
            const presetFlags = preset === 'off'
                ? { scene: false, vibe: false, rpg: false, custom: false, cad_cue: false }
                : preset === 'scene'
                    ? { scene: true, vibe: false, rpg: false, custom: false, cad_cue: keepCue }
                    : preset === 'romance'
                        ? { scene: true, vibe: true, rpg: false, custom: false, cad_cue: keepCue }
                        : preset === 'rpg'
                            ? { scene: true, vibe: false, rpg: true, custom: false, cad_cue: keepCue }
                            : { scene: true, vibe: true, rpg: true, custom: scopeFlags.custom, cad_cue: keepCue };
            commitModulesAndOrder({ flags: presetFlags });
        });
    });

    body.querySelectorAll('[data-cad-mod-toggle]').forEach(chk => {
        chk.addEventListener('change', () => commitModulesAndOrder());
    });

    body.querySelectorAll('[data-cad-mod-move]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const id = btn.getAttribute('data-cad-mod-target');
            const delta = Number(btn.getAttribute('data-cad-mod-move') || 0);
            if (!id || !delta) return;
            const order = [...scopeCustom.order];
            const idx = order.indexOf(id);
            const targetIdx = idx + delta;
            if (idx < 0 || targetIdx < 0 || targetIdx >= order.length) return;
            const [moved] = order.splice(idx, 1);
            order.splice(targetIdx, 0, moved);
            commitModulesAndOrder({ order });
        });
    });

    bindHudModuleReorder(body.querySelector('#cad_hud_mod_list'), nextOrder => {
        commitModulesAndOrder({ order: nextOrder });
    });

    body.querySelector('#cad_open_sheet_from_tab')?.addEventListener('click', e => {
        e.preventDefault();
        openHudSheet();
    });

    body.querySelector('#cad_hud_force')?.addEventListener('change', e => {
        const checked = Boolean(e.target.checked);
        if (activeScope === 'chat' && H.hasChat()) {
            const cm = H.getChatMeta({ create: true });
            cm.hudForceEnable = checked;
            H.saveChatMeta();
        } else if (bot.key) {
            const entry = H.getBotEntry(bot.key, { create: true });
            entry.hudForceEnable = checked;
            H.saveSettings();
        }
        H.syncImmersive?.();
        refreshUI();
    });

    body.querySelector('#cad_cf_add_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const fields = [...readCustomFields()];
        if (fields.length >= 3) return;
        const idx = fields.length + 1;
        fields.push({ key: `stat${idx}`, label: `ค่าเสริม ${idx}`, type: 'counter' });
        const flags = { ...readModuleFlags(), custom: true };
        commitModulesAndOrder({ flags, fields });
    });

    body.querySelectorAll('[data-cad-cf-del]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            const idx = Number(btn.getAttribute('data-cad-cf-del'));
            const fields = [...readCustomFields()];
            fields.splice(idx, 1);
            commitModulesAndOrder({ fields });
        });
    });

    body.querySelector('#cad_cf_save_btn')?.addEventListener('click', e => {
        e.preventDefault();
        const flags = { ...readModuleFlags(), custom: true };
        commitModulesAndOrder({ flags, fields: readCustomFields() });
        globalThis.toastr?.success('บันทึกโครงสร้าง HUD แล้ว', 'Cadence', { timeOut: 1800 });
    });
}
