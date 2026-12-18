/**
 * Cadence — floating launcher button (#cad_launcher).
 * Tap = open overlay (with Quick Beat Bar at top, so changing Beat Mode takes 2 taps).
 * Drag = move and snap to nearest screen edge.
 * Placed in px from visualViewport — never uses CSS `transform` (ST puts 3D perspective on <html>).
 * Compatible with Quick Dock's tray (#qd_panel, #qd_arc).
 */

import { BEAT_MODES } from './lib.js';

export const LAUNCH_POS_DEFAULT = Object.freeze({ x: 1, y: 0.48, edge: 'right' });
export const LAUNCH_SIZE = Object.freeze({ min: 32, max: 72, def: 46 });
export const LAUNCH_SHAPES = Object.freeze(['circle', 'rounded', 'square', 'drop']);

const ID = 'cad_launcher';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * @type {{
 *   settings: () => any,
 *   save: () => void,
 *   open: () => void,
 *   beatMode: () => string,
 *   title: () => string,
 * }}
 */
let host = null;

export function initLauncher(h) {
    host = h;
    window.visualViewport?.addEventListener('resize', placeSoon);
    window.visualViewport?.addEventListener('scroll', placeSoon);
    window.addEventListener('resize', placeSoon);
}

function visibleArea() {
    const vv = window.visualViewport;
    return vv
        ? { x: vv.offsetLeft, y: vv.offsetTop, w: vv.width, h: vv.height }
        : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
}

export function launcherLook(s) {
    const n = Math.round(Number(s?.launcherSize));
    const size = Number.isFinite(n) ? clamp(n, LAUNCH_SIZE.min, LAUNCH_SIZE.max) : LAUNCH_SIZE.def;
    const shape = LAUNCH_SHAPES.includes(s?.launcherShape) ? s.launcherShape : LAUNCH_SHAPES[0];
    return { size, shape };
}

export function launcherEdge(s) {
    const e = s?.launcherPos?.edge;
    return ['left', 'right', 'top', 'bottom'].includes(e) ? e : 'free';
}

export function placeLauncher(el = document.getElementById(ID)) {
    if (!host || !el || el.classList.contains('cad-dragging')) return;
    if (el.closest('#qd_panel, #qd_arc')) return; // hosted inside Quick Dock
    const { x: ox, y: oy, w: vw, h: vh } = visibleArea();
    const p = host.settings().launcherPos || LAUNCH_POS_DEFAULT;
    const m = 8;
    const w = el.offsetWidth || LAUNCH_SIZE.def;
    const h = el.offsetHeight || LAUNCH_SIZE.def;
    let left = m + clamp(Number(p.x) || 0, 0, 1) * Math.max(0, vw - w - 2 * m);
    let top = m + clamp(Number(p.y) || 0, 0, 1) * Math.max(0, vh - h - 2 * m);
    if (p.edge === 'left') left = m;
    if (p.edge === 'right') left = vw - w - m;
    if (p.edge === 'top') top = m;
    if (p.edge === 'bottom') top = vh - h - m;
    el.dataset.edge = launcherEdge(host.settings());
    el.style.left = `${Math.round(ox + left)}px`;
    el.style.top = `${Math.round(oy + top)}px`;
}

let placeTimer = null;
function placeSoon() {
    requestAnimationFrame(() => placeLauncher());
    clearTimeout(placeTimer);
    placeTimer = setTimeout(() => placeLauncher(), 350);
}

function beatDef(modeId) {
    return BEAT_MODES.find(m => m.id === modeId) || BEAT_MODES[0];
}

function applyContent(el) {
    const mode = host.beatMode();
    const def = beatDef(mode);
    const { size, shape } = launcherLook(host.settings());
    el.style.setProperty('--cad-launch-size', `${size}px`);
    el.dataset.shape = shape;
    el.dataset.beat = def.id;
    el.dataset.state = def.id === 'ready' ? 'attention' : (def.id === 'auto' ? 'idle' : 'active');
    const title = host.title();
    el.title = title;
    el.setAttribute('aria-label', title);

    const iconEl = el.querySelector('.cad-launch-icon');
    const badgeEl = el.querySelector('.cad-launch-badge');
    if (iconEl) iconEl.className = `fa-solid ${def.icon} cad-launch-icon`;
    if (badgeEl) {
        badgeEl.textContent = def.badge;
        badgeEl.hidden = !def.badge;
    }
}

export function updateLauncher() {
    if (!host) return;
    const el = document.getElementById(ID);
    if (!el) return;
    applyContent(el);
}

export function renderLauncher() {
    if (!host) return;
    let el = document.getElementById(ID);
    if (!host.settings().launcher) {
        el?.remove();
        return;
    }
    if (el) {
        updateLauncher();
        placeLauncher(el);
        return;
    }

    el = document.createElement('div');
    el.id = ID;
    el.className = 'cad-launch';
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.innerHTML = '<i class="fa-solid fa-wave-square cad-launch-icon" aria-hidden="true"></i><span class="cad-launch-badge" hidden></span>';
    document.body.append(el);

    el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            host.open();
        }
    });
    el.addEventListener('contextmenu', e => e.preventDefault());

    let start = null;
    let moved = false;
    let skipClick = false;
    let longPressTimer = null;

    // Open on click (never pointerup) so the same tap cannot fall through to the overlay backdrop.
    el.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (skipClick) {
            skipClick = false;
            return;
        }
        host.open();
    });

    el.addEventListener('pointerdown', e => {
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
        el.classList.add('cad-dragging');
        const a = visibleArea();
        el.style.left = `${clamp(start.left + dx, a.x, a.x + a.w - el.offsetWidth)}px`;
        el.style.top = `${clamp(start.top + dy, a.y, a.y + a.h - el.offsetHeight)}px`;
    });

    const end = e => {
        if (!start || e.pointerId !== start.id) return;
        start = null;
        clearTimeout(longPressTimer);
        if (!moved) return;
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
        host.settings().launcherPos = {
            x: clamp((r.left - 8) / Math.max(1, vw - r.width - 16), 0, 1),
            y: clamp((r.top - 8) / Math.max(1, vh - r.height - 16), 0, 1),
            edge,
        };
        host.save();
        placeLauncher(el);
    };

    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    updateLauncher();
    placeLauncher(el);
}

export function resetLauncherPos() {
    if (!host) return;
    const s = host.settings();
    s.launcherPos = { ...LAUNCH_POS_DEFAULT };
    s.launcher = true;
    host.save();
    renderLauncher();
    placeLauncher();
}
