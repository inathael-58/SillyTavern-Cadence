/**
 * Cadence — customizable floating launcher button (#cad_launcher).
 * Tap = open HUD (when active) or overlay; long-press = open overlay.
 * Drag = move and snap to nearest screen edge (flush 0px for edge-tab/rail, 8px margin otherwise).
 * Placed in px from visualViewport — never uses CSS `transform` (ST puts 3D perspective on <html>).
 * Compatible with Quick Dock's tray (#qd_panel, #qd_arc).
 */

import { BEAT_MODES } from './lib.js';
import { floatColors } from './float-colors.js';

export const LAUNCH_POS_DEFAULT = Object.freeze({ x: 1, y: 0.48, edge: 'right' });
export const LAUNCH_SIZE = Object.freeze({ min: 28, max: 64, def: 44 });
export const LAUNCH_OPACITY = Object.freeze({ min: 20, max: 100, def: 88 });
export const LAUNCH_ICON_SCALE = Object.freeze({ min: 50, max: 150, step: 5, def: 100 });

export const LAUNCH_SHAPES = Object.freeze([
    Object.freeze({ id: 'circle', label: 'วงกลม' }),
    Object.freeze({ id: 'squircle', label: 'สี่เหลี่ยมมน' }),
    Object.freeze({ id: 'pill', label: 'แคปซูลจังหวะ' }),
    Object.freeze({ id: 'drop', label: 'หยดน้ำชี้ขอบ' }),
    Object.freeze({ id: 'edge-tab', label: 'แถบคั่นหน้า' }),
    Object.freeze({ id: 'rail', label: 'ขีดจังหวะ' }),
]);

export const LAUNCH_SURFACES = Object.freeze([
    Object.freeze({ id: 'frosted', label: 'กระจกฝ้า' }),
    Object.freeze({ id: 'matte', label: 'ด้านละมุน' }),
    Object.freeze({ id: 'ghost', label: 'เส้นโปร่ง' }),
    Object.freeze({ id: 'medallion', label: 'เหรียญขอบคู่' }),
]);

export const LAUNCH_BADGES = Object.freeze([
    Object.freeze({ id: 'dot', label: 'จุดสัญญาณ' }),
    Object.freeze({ id: 'label', label: 'ป้ายคำสั้น' }),
    Object.freeze({ id: 'none', label: 'เฉพาะสีขอบ' }),
]);

export const LAUNCH_ICONS = Object.freeze([
    Object.freeze({ id: 'beat', label: 'ตาม Beat', icon: 'fa-wave-square' }),
    Object.freeze({ id: 'wave', label: 'คลื่นจังหวะ', icon: 'fa-wave-square' }),
    Object.freeze({ id: 'feather', label: 'ปากกาขนนก', icon: 'fa-feather-pointed' }),
    Object.freeze({ id: 'bookmark', label: 'ที่คั่นหนังสือ', icon: 'fa-bookmark' }),
    Object.freeze({ id: 'compass', label: 'เข็มทิศ', icon: 'fa-compass' }),
    Object.freeze({ id: 'music', label: 'โน้ตจังหวะ', icon: 'fa-music' }),
    Object.freeze({ id: 'sliders', label: 'ตัวปรับ', icon: 'fa-sliders' }),
]);

const SHAPE_IDS = new Set(LAUNCH_SHAPES.map(x => x.id));
const SURFACE_IDS = new Set(LAUNCH_SURFACES.map(x => x.id));
const BADGE_IDS = new Set(LAUNCH_BADGES.map(x => x.id));
const ICON_BY_ID = new Map(LAUNCH_ICONS.map(x => [x.id, x]));
const FLUSH_SHAPES = new Set(['edge-tab', 'rail']);
const IDLE_DIM_MS = 4000;

const ID = 'cad_launcher';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * @type {{
 *   settings: () => any,
 *   save: () => void,
 *   open: () => void,
 *   openLongPress?: () => void,
 *   beatMode: () => string,
 *   title: () => string,
 *   getPalette?: () => any,
 *   onPaletteChange?: (fn: () => void) => void,
 *   isVisible?: () => boolean,
 * }}
 */
let host = null;
let idleTimer = null;
let lastBeatMode = null;

export function initLauncher(h) {
    host = h;
    window.visualViewport?.addEventListener('resize', placeSoon);
    window.visualViewport?.addEventListener('scroll', placeSoon);
    window.addEventListener('resize', placeSoon);
    if (typeof h?.onPaletteChange === 'function') {
        h.onPaletteChange(() => updateLauncher());
    }
}

function visibleArea() {
    const vv = window.visualViewport;
    return vv
        ? { x: vv.offsetLeft, y: vv.offsetTop, w: vv.width, h: vv.height }
        : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
}

export function launcherLook(s) {
    const rawSize = s?.launcherSize != null && s?.launcherSize !== '' ? Number(s.launcherSize) : NaN;
    const size = Number.isFinite(rawSize) ? clamp(Math.round(rawSize), LAUNCH_SIZE.min, LAUNCH_SIZE.max) : LAUNCH_SIZE.def;

    const rawShape = s?.launcherShape === 'rounded' || s?.launcherShape === 'square' ? 'squircle' : s?.launcherShape;
    const shape = SHAPE_IDS.has(rawShape) ? rawShape : 'circle';

    const surface = SURFACE_IDS.has(s?.launcherSurface) ? s.launcherSurface : 'frosted';

    const rawOpacity = s?.launcherOpacity != null && s?.launcherOpacity !== '' ? Number(s.launcherOpacity) : NaN;
    const opacity = Number.isFinite(rawOpacity) ? clamp(Math.round(rawOpacity), LAUNCH_OPACITY.min, LAUNCH_OPACITY.max) : LAUNCH_OPACITY.def;

    const idleDim = s?.launcherIdleDim !== false;
    const badge = BADGE_IDS.has(s?.launcherBadge) ? s.launcherBadge : 'dot';
    const icon = ICON_BY_ID.has(s?.launcherIcon) ? s.launcherIcon : 'beat';
    const rawIconScale = s?.launcherIconScale != null && s?.launcherIconScale !== '' ? Number(s.launcherIconScale) : NaN;
    const iconScale = Number.isFinite(rawIconScale) ? clamp(Math.round(rawIconScale), LAUNCH_ICON_SCALE.min, LAUNCH_ICON_SCALE.max) : LAUNCH_ICON_SCALE.def;
    const colorMode = s?.launcherColorMode === 'custom' ? 'custom' : 'auto';
    const bgColor = colorMode === 'custom' && s?.launcherBgColor ? String(s.launcherBgColor) : '';
    const fgColor = colorMode === 'custom' && s?.launcherFgColor ? String(s.launcherFgColor) : '';

    return { size, shape, surface, opacity, idleDim, badge, icon, iconScale, colorMode, bgColor, fgColor };
}

export function launcherEdge(s) {
    const e = s?.launcherPos?.edge;
    if (['left', 'right', 'top', 'bottom'].includes(e)) return e;
    const { shape } = launcherLook(s);
    return FLUSH_SHAPES.has(shape) ? 'right' : 'free';
}

function beatDef(modeId) {
    return BEAT_MODES.find(m => m.id === modeId) || BEAT_MODES[0];
}

/**
 * Applies adaptive floatColors(), shape/surface/badge/icon attributes, and opacity vars
 * to either the live #cad_launcher or a preview launcher element.
 */
export function applyLauncherLook(el, s, modeId, palette = null) {
    if (!el) return;
    const look = launcherLook(s);
    const def = beatDef(modeId);
    const baseOpacity = look.opacity / 100;
    const idleOpacity = Math.max(0.22, baseOpacity * 0.45);

    el.style.setProperty('--cad-launch-size', `${look.size}px`);
    el.style.setProperty('--cad-launch-opacity', baseOpacity.toFixed(2));
    el.style.setProperty('--cad-launch-idle-opacity', idleOpacity.toFixed(2));
    el.style.setProperty('--cad-launch-icon-scale', (look.iconScale / 100).toFixed(2));

    el.dataset.shape = look.shape;
    el.dataset.surface = look.surface;
    el.dataset.badge = look.badge;
    el.dataset.beat = def.id;
    el.dataset.state = def.id === 'ready' ? 'attention' : (def.id === 'auto' ? 'idle' : 'active');

    // Adaptive colors via shared float-colors.js
    try {
        const pick = look.colorMode === 'custom'
            ? { bg: look.bgColor || null, fg: look.fgColor || null }
            : {};
        const c = floatColors(palette?.current ?? null, pick);
        if (c) {
            el.style.setProperty('--cad-fl-bg', c.bg);
            el.style.setProperty('--cad-fl-fg', c.fg);
            el.style.setProperty('--cad-fl-border', c.border);
            el.style.setProperty('--cad-fl-accent', c.accent);
            el.style.setProperty('--cad-fl-on-accent', c.onAccent);
            el.style.setProperty('--cad-fl-ring', c.ring);
        }
    } catch { /* ignore color resolution failure in headless environments */ }

    const iconClass = look.icon === 'beat' ? def.icon : (ICON_BY_ID.get(look.icon)?.icon || def.icon);
    const iconEl = el.querySelector('.cad-launch-icon');
    const pillLabelEl = el.querySelector('.cad-launch-pill-label');
    const dotEl = el.querySelector('.cad-launch-dot');
    const badgeEl = el.querySelector('.cad-launch-badge');

    if (iconEl) iconEl.className = `fa-solid ${iconClass} cad-launch-icon`;

    const hasBeatBadge = Boolean(def.badge);
    if (pillLabelEl) {
        pillLabelEl.textContent = def.badge;
        pillLabelEl.hidden = !(look.shape === 'pill' && hasBeatBadge);
    }
    if (dotEl) {
        dotEl.hidden = !(hasBeatBadge && (look.badge === 'dot' || look.shape === 'rail'));
    }
    if (badgeEl) {
        badgeEl.textContent = def.badge;
        badgeEl.hidden = !(hasBeatBadge && look.badge === 'label' && look.shape !== 'pill' && look.shape !== 'rail');
    }
}

export function placeLauncher(el = document.getElementById(ID)) {
    if (!host || !el || el.classList.contains('cad-dragging')) return;
    if (el.closest('#qd_panel, #qd_arc')) return; // hosted inside Quick Dock
    const s = host.settings();
    const look = launcherLook(s);
    const edge = launcherEdge(s);
    const flush = FLUSH_SHAPES.has(look.shape);
    const m = flush ? 0 : 8;

    const { x: ox, y: oy, w: vw, h: vh } = visibleArea();
    const p = s.launcherPos || LAUNCH_POS_DEFAULT;
    el.dataset.edge = edge;

    const w = el.offsetWidth || look.size;
    const h = el.offsetHeight || look.size;
    let left = m + clamp(Number(p.x) || 0, 0, 1) * Math.max(0, vw - w - 2 * m);
    let top = m + clamp(Number(p.y) || 0, 0, 1) * Math.max(0, vh - h - 2 * m);
    if (edge === 'left') left = m;
    if (edge === 'right') left = vw - w - m;
    if (edge === 'top') top = m;
    if (edge === 'bottom') top = vh - h - m;
    el.style.left = `${Math.round(ox + left)}px`;
    el.style.top = `${Math.round(oy + top)}px`;
}

let placeTimer = null;
function placeSoon() {
    requestAnimationFrame(() => placeLauncher());
    clearTimeout(placeTimer);
    placeTimer = setTimeout(() => placeLauncher(), 350);
}

function clearIdleTimer() {
    if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
    }
}

export function wakeLauncher(el = document.getElementById(ID)) {
    clearIdleTimer();
    if (!el || !host) return;
    el.classList.remove('is-idle');
    const look = launcherLook(host.settings());
    if (!look.idleDim || el.classList.contains('cad-dragging')) return;
    idleTimer = setTimeout(() => {
        if (!el.isConnected || el.classList.contains('cad-dragging')) return;
        if (launcherLook(host?.settings()).idleDim) {
            el.classList.add('is-idle');
        }
    }, IDLE_DIM_MS);
}

function applyContent(el) {
    const s = host.settings();
    const mode = host.beatMode();
    applyLauncherLook(el, s, mode, host.getPalette?.() ?? null);
    const title = host.title();
    el.title = title;
    el.setAttribute('aria-label', title);

    const look = launcherLook(s);
    if (!look.idleDim) {
        clearIdleTimer();
        el.classList.remove('is-idle');
    } else if (lastBeatMode !== null && lastBeatMode !== mode) {
        wakeLauncher(el);
    }
    lastBeatMode = mode;
}

export function updateLauncher() {
    if (!host) return;
    const el = document.getElementById(ID);
    if (!el) return;
    applyContent(el);
    placeLauncher(el);
}

export function renderLauncher() {
    if (!host) return;
    let el = document.getElementById(ID);
    const visible = typeof host.isVisible === 'function' ? host.isVisible() : Boolean(host.settings().launcher);
    if (!visible) {
        clearIdleTimer();
        el?.remove();
        return;
    }
    if (el) {
        updateLauncher();
        return;
    }

    el = document.createElement('div');
    el.id = ID;
    el.className = 'cad-launch';
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.innerHTML = [
        '<i class="fa-solid fa-wave-square cad-launch-icon" aria-hidden="true"></i>',
        '<span class="cad-launch-pill-label" hidden></span>',
        '<span class="cad-launch-dot" aria-hidden="true" hidden></span>',
        '<span class="cad-launch-badge" hidden></span>',
    ].join('');
    document.body.append(el);

    el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            wakeLauncher(el);
            host.open();
        }
    });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerenter', () => wakeLauncher(el));
    el.addEventListener('focus', () => wakeLauncher(el));

    let start = null;
    let moved = false;
    let skipClick = false;
    let longPressTimer = null;

    // Open on click (never pointerup) so the same tap cannot fall through to the overlay backdrop.
    el.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        wakeLauncher(el);
        if (skipClick) {
            skipClick = false;
            return;
        }
        host.open();
    });

    el.addEventListener('pointerdown', e => {
        wakeLauncher(el);
        if (e.button !== 0 || el.closest('#qd_panel, #qd_arc')) return;
        const r = el.getBoundingClientRect();
        start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, id: e.pointerId };
        moved = false;
        skipClick = false;
        clearTimeout(longPressTimer);
        if (typeof host.openLongPress === 'function') {
            longPressTimer = setTimeout(() => {
                if (!start || moved) return;
                start = null;
                skipClick = true;
                host.openLongPress();
            }, 480);
        }
        try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });

    el.addEventListener('pointermove', e => {
        if (!start || e.pointerId !== start.id) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        clearTimeout(longPressTimer);
        clearIdleTimer();
        el.classList.remove('is-idle');
        el.classList.add('cad-dragging');
        const a = visibleArea();
        el.style.left = `${clamp(start.left + dx, a.x, a.x + a.w - el.offsetWidth)}px`;
        el.style.top = `${clamp(start.top + dy, a.y, a.y + a.h - el.offsetHeight)}px`;
    });

    const end = e => {
        if (!start || e.pointerId !== start.id) return;
        start = null;
        clearTimeout(longPressTimer);
        if (!moved) {
            wakeLauncher(el);
            return;
        }
        skipClick = true;
        el.classList.remove('cad-dragging');
        const { x: ox, y: oy, w: vw, h: vh } = visibleArea();
        const b = el.getBoundingClientRect();
        const r = {
            left: b.left - ox,
            top: b.top - oy,
            right: b.right - ox,
            bottom: b.bottom - oy,
            width: b.width,
            height: b.height,
        };
        const dist = { left: r.left, right: vw - r.right, top: r.top, bottom: vh - r.bottom };
        const edge = Object.keys(dist).reduce((a, k) => (dist[k] < dist[a] ? k : a));
        const flush = FLUSH_SHAPES.has(launcherLook(host.settings()).shape);
        const m = flush ? 0 : 8;
        host.settings().launcherPos = {
            x: clamp((r.left - m) / Math.max(1, vw - r.width - 2 * m), 0, 1),
            y: clamp((r.top - m) / Math.max(1, vh - r.height - 2 * m), 0, 1),
            edge,
        };
        host.save();
        placeLauncher(el);
        wakeLauncher(el);
    };

    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    applyContent(el);
    placeLauncher(el);
    wakeLauncher(el);
}

export function resetLauncherPos() {
    if (!host) return;
    const s = host.settings();
    s.launcherPos = { ...LAUNCH_POS_DEFAULT };
    s.launcher = true;
    host.save();
    renderLauncher();
    placeLauncher();
    wakeLauncher();
}
