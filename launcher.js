/**
 * Cadence — customizable floating launcher button (#cad_launcher).
 * Tap = open HUD (when active) or overlay; long-press = open overlay.
 * Drag = move and snap to nearest screen edge (flush 0px for edge-tab/rail, 8px margin otherwise).
 * Placed in px from visualViewport — never uses CSS `transform` (ST puts 3D perspective on <html>).
 * Compatible with Quick Dock's tray (#qd_panel, #qd_arc).
 */

import { BEAT_MODES } from './lib.js';
import { floatColors } from './float-colors.js';
import { watchExpandBlockers } from './launcher-chat-only.js';
import {
    mountExpandPanel, applyExpandAppearance, syncExpandState, runExpandAction, sizeExpandPanel,
    expandBounds, expandPosition, visibleTypingBarRect,
} from './launcher-expand.js';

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
const isDockHosted = el => Boolean(el.closest('#qd_panel, #qd_arc') || el.dataset.qdProxy === '1');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

let host = null;
let idleTimer = null;
let mounted = null;
let placeFrame = null;

export function initLauncher(h) {
    mounted?.unmount();
    host = h;
    h.onPaletteChange?.(() => updateLauncher());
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

function expandAreas(el) {
    const style = getComputedStyle(el);
    const safe = {
        left: parseFloat(style.scrollPaddingLeft) || 0,
        right: parseFloat(style.scrollPaddingRight) || 0,
        top: parseFloat(style.scrollPaddingTop) || 0,
        bottom: parseFloat(style.scrollPaddingBottom) || 0,
    };
    const viewport = visibleArea();
    const composer = mounted?.composer?.getBoundingClientRect();
    const barRect = visibleTypingBarRect(mounted?.typingBar);
    const area = expandBounds(viewport, safe, composer);
    const usable = barRect ? expandBounds(viewport, safe, composer, barRect) : area;
    return { area, usable };
}

export function placeLauncher(el = document.getElementById(ID)) {
    if (!host || !el || mounted?.chatHidden || el.classList.contains('cad-dragging') || el.closest('#qd_panel, #qd_arc')) return;
    const s = host.settings();
    if (el.classList.contains('cad-expand')) {
        const { area, usable } = expandAreas(el);
        sizeExpandPanel(el, s, usable.w, usable.h);
        const { width, height } = el.getBoundingClientRect();
        const { left, top } = expandPosition(s.expandLayout, s.expandPositions[s.expandLayout], area, width, height, usable);
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
        return;
    }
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

function placeSoon() {
    if (placeFrame !== null) return;
    placeFrame = requestAnimationFrame(() => {
        placeFrame = null;
        placeLauncher();
    });
}

function clearIdleTimer() {
    if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
    }
}

function armIdleTimer(el) {
    clearIdleTimer();
    const look = launcherLook(host.settings());
    if (!look.idleDim || el.classList.contains('cad-dragging')) return;
    idleTimer = setTimeout(() => {
        idleTimer = null;
        if (!el.isConnected || el.classList.contains('cad-dragging')) return;
        if (launcherLook(host?.settings()).idleDim) {
            el.classList.add('is-idle');
        }
    }, IDLE_DIM_MS);
}

export function wakeLauncher(el = document.getElementById(ID)) {
    if (!el || !host || mounted?.chatHidden) return;
    el.classList.remove('is-idle');
    armIdleTimer(el);
}

function applyContent(el) {
    const s = host.settings();
    const mode = host.beatMode();
    const deep = Boolean(host.getDeepThinkNext?.());
    const expanded = s.launcherMode === 'expand' && !isDockHosted(el);
    const modeChanged = expanded !== mounted.expanded;
    const restoreFocus = modeChanged && el.contains(document.activeElement);
    if (modeChanged) {
        mounted.cancelGesture();
        mounted.expanded = expanded;
        el.classList.remove('cad-launch', 'cad-expand');

        if (expanded) {
            for (const attribute of ['tabindex', 'title', 'data-shape', 'data-surface', 'data-badge', 'data-beat', 'data-deep', 'data-state', 'data-edge']) {
                el.removeAttribute(attribute);
            }
            mountExpandPanel(el);
        } else {
            for (const attribute of ['data-layout', 'data-theme', 'data-labels']) el.removeAttribute(attribute);
            el.classList.add('cad-launch');
            el.setAttribute('role', 'button');
            el.tabIndex = 0;
            el.innerHTML = [
                '<span class="cad-launch-glass" aria-hidden="true"></span>',
                '<i class="fa-solid fa-wave-square cad-launch-icon" aria-hidden="true"></i>',
                '<span class="cad-launch-pill-label" hidden></span>',
                '<span class="cad-launch-dot" aria-hidden="true" hidden></span>',
                '<span class="cad-launch-badge" hidden></span>',
            ].join('');
        }
        mounted.watchComposer();
    }

    mounted.syncChatVisibility(modeChanged);
    if (restoreFocus && !mounted.chatHidden) {
        (expanded ? el.querySelector('[data-cad-action="auto"]') : el).focus({ preventScroll: true });
    }

    if (expanded) {
        if (el.dataset.layout !== s.expandLayout) mounted.cancelGesture();
        const grip = el.querySelector('.cad-expand-grip');
        const restoreGrip = grip === document.activeElement;
        applyExpandAppearance(el, s);
        if (restoreGrip && document.activeElement !== grip) grip.focus({ preventScroll: true });
        syncExpandState(el, mode, deep);
    } else {
        applyLauncherLook(el, s, mode, host.getPalette?.() ?? null);
        el.dataset.deep = String(deep);
        const title = host.title(deep);
        el.title = title;
        el.setAttribute('aria-label', title);
    }

    if (!s.launcherIdleDim) {
        clearIdleTimer();
        el.classList.remove('is-idle');
    } else if (modeChanged || mounted.beat !== mode || mounted.deep !== deep || !mounted.idleDim) {
        if (mounted.chatHidden) {
            if (!el.classList.contains('is-idle') && idleTimer === null) armIdleTimer(el);
        } else wakeLauncher(el);
    }
    Object.assign(mounted, { beat: mode, deep, idleDim: s.launcherIdleDim });
}

export function updateLauncher() {
    if (!host || !mounted?.el.isConnected) return;
    applyContent(mounted.el);
    placeLauncher(mounted.el);
}

function saveDrag(el, expanded) {
    const s = host.settings();
    // Save against the composer bounds so a drag with the toolbar open keeps its position.
    const area = expanded ? expandAreas(el).area : visibleArea();
    const { left, top, width, height } = el.getBoundingClientRect();
    const dist = {
        left: left - area.x,
        right: area.x + area.w - left - width,
        top: top - area.y,
        bottom: area.y + area.h - top - height,
    };

    if (expanded) {
        const layout = s.expandLayout;
        s.expandPositions[layout] = {
            x: layout === 'rail' ? Number(dist.right <= dist.left)
                : clamp(dist.left / Math.max(1, area.w - width), 0, 1),
            y: clamp(dist.top / Math.max(1, area.h - height), 0, 1),
        };
    } else {
        const edge = Object.keys(dist).reduce((a, k) => (dist[k] < dist[a] ? k : a));
        const margin = FLUSH_SHAPES.has(launcherLook(s).shape) ? 0 : 8;
        s.launcherPos = {
            x: clamp((dist.left - margin) / Math.max(1, area.w - width - 2 * margin), 0, 1),
            y: clamp((dist.top - margin) / Math.max(1, area.h - height - 2 * margin), 0, 1),
            edge,
        };
    }
    host.save();
}

function bindLauncher(el) {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let start = null;
    let clickTarget = null;
    let longPressTimer = null;
    let viewportTimer = null;
    let blockerWatch = null;
    let hosted = isDockHosted(el);
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(placeSoon) : null;
    const composerMutation = new MutationObserver(records => {
        const form = mounted.composer;
        const bar = findTypingBar(form);
        if (bar !== mounted.typingBar) {
            if (mounted.typingBar) resize?.unobserve(mounted.typingBar);
            watchTypingBar(form, bar);
            placeSoon();
        } else if (records.some(record => record.type === 'attributes')) {
            placeSoon();
        }
    });
    const mutation = new MutationObserver(() => {
        if (!el.isConnected) {
            mounted.unmount();
            return;
        }
        const nextHosted = isDockHosted(el);
        if (hosted !== nextHosted) {
            hosted = nextHosted;
            mounted.cancelGesture();
            updateLauncher();
        }
        if (mounted.expanded && (!mounted.composer?.isConnected || mounted.composer.id !== 'send_form')
            && watchComposer()) placeSoon();
    });

    function onViewportChange() {
        placeSoon();
        // WebKit can settle the visual viewport after the first keyboard/rotation resize.
        clearTimeout(viewportTimer);
        viewportTimer = setTimeout(placeSoon, 350);
    }

    function findTypingBar(composer) {
        return composer?.id === 'send_form' ? composer.querySelector('#aq_bar') : null;
    }

    function watchTypingBar(composer, bar) {
        composerMutation.disconnect();
        mounted.typingBar = bar;
        if (composer?.id === 'send_form') composerMutation.observe(composer, { childList: true, subtree: true });
        if (bar) {
            composerMutation.observe(bar, { attributes: true, attributeFilter: ['hidden', 'style'] });
            resize?.observe(bar);
        }
    }

    function watchComposer() {
        const composer = mounted.expanded
            ? document.getElementById('send_form') || document.getElementById('send_textarea')
            : null;
        if (mounted.composer === composer) return false;
        resize?.disconnect();
        mounted.composer = composer;
        if (composer) resize?.observe(composer);
        watchTypingBar(composer, findTypingBar(composer));
        return true;
    }

    function cancelGesture() {
        const capture = start?.drag;
        const pointerId = start?.id;
        start = null;
        clickTarget = null;
        clearTimeout(longPressTimer);
        el.classList.remove('cad-dragging');
        if (capture?.hasPointerCapture(pointerId)) capture.releasePointerCapture(pointerId);
    }

    function syncChatVisibility(modeChanged = false) {
        const chatOnly = mounted.expanded && host.settings().expandChatOnly !== false;
        if (chatOnly) {
            blockerWatch ??= watchExpandBlockers(() => {
                if (syncChatVisibility() && !mounted.chatHidden) placeLauncher(el);
            });
        } else if (blockerWatch) {
            blockerWatch.disconnect();
            blockerWatch = null;
        }
        const hidden = Boolean(blockerWatch && (!host.hasChat() || blockerWatch.hasBlocker()));
        if (hidden === mounted.chatHidden) return false;
        mounted.chatHidden = hidden;
        if (hidden) {
            const wasDragging = el.classList.contains('cad-dragging');
            cancelGesture();
            if (wasDragging) armIdleTimer(el);
        }
        el.inert = hidden;
        if (hidden) {
            // Entering Expand while blocked must not fade out the previous Compact button's opacity.
            el.setAttribute('data-cad-chat-hidden', modeChanged ? 'initial' : '');
            if (el.contains(document.activeElement)) document.activeElement.blur();
            el.setAttribute('aria-hidden', 'true');
        } else {
            el.removeAttribute('data-cad-chat-hidden');
            el.removeAttribute('aria-hidden');
        }
        return true;
    }

    mounted = {
        el,
        composer: null,
        typingBar: null,
        expanded: null,
        chatHidden: false,
        cancelGesture,
        syncChatVisibility,
        watchComposer,
        unmount() {
            controller.abort();
            mutation.disconnect();
            composerMutation.disconnect();
            blockerWatch?.disconnect();
            resize?.disconnect();
            cancelGesture();
            clearIdleTimer();
            clearTimeout(viewportTimer);
            if (placeFrame !== null) cancelAnimationFrame(placeFrame);
            placeFrame = null;
            el.remove();
            mounted = null;
        },
    };

    mutation.observe(document.body, { childList: true, subtree: true });
    mutation.observe(el, { attributes: true, attributeFilter: ['data-qd-proxy'] });
    window.visualViewport?.addEventListener('resize', onViewportChange, options);
    window.visualViewport?.addEventListener('scroll', onViewportChange, options);
    window.addEventListener('resize', onViewportChange, options);
    el.addEventListener('pointerenter', () => {
        if (!mounted.expanded) wakeLauncher(el);
    }, options);
    el.addEventListener('pointermove', () => {
        // Showing Expand under a stationary pointer should not wake it.
        if (mounted.expanded && el.classList.contains('is-idle')) wakeLauncher(el);
    }, options);
    el.addEventListener('focusin', () => wakeLauncher(el), options);
    el.addEventListener('contextmenu', e => e.preventDefault(), options);

    el.addEventListener('keydown', e => {
        if (mounted.expanded || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        if (!e.repeat) host.open();
    }, options);

    // Run actions on click so a newly opened sheet cannot receive the pointer release.
    el.addEventListener('click', e => {
        if (mounted.chatHidden) return;
        const expanded = mounted.expanded;
        const target = expanded ? e.target.closest('[data-cad-action]') : el;
        e.stopPropagation();
        if (!target || (e.detail !== 0 && target !== clickTarget)) return;
        clickTarget = null;
        wakeLauncher(el);
        if (!expanded) {
            host.open();
            return;
        }
        runExpandAction(target.dataset.cadAction, {
            ...host,
            reset: () => resetLauncherPos(),
        });
    }, options);

    el.addEventListener('pointerdown', e => {
        if (mounted.chatHidden || e.button !== 0 || e.isPrimary === false || start) return;
        const expanded = mounted.expanded;
        const target = expanded ? e.target.closest('[data-cad-action]') : el;
        if (!target) return;
        wakeLauncher(el);
        clickTarget = null;
        // Keep the composer focused on direct Beat/Deep taps. Native keyboard clicks still work.
        if (expanded) e.preventDefault();
        const drag = !hosted && (!expanded || target.dataset.cadAction === 'grip') ? target : null;
        const { left, top } = el.getBoundingClientRect();
        start = { x: e.clientX, y: e.clientY, left, top, id: e.pointerId, target, drag, moved: false, held: false };
        if (!drag) return;
        try { drag.setPointerCapture(e.pointerId); } catch { /* pointer is no longer active */ }
        if (host.openLongPress) {
            longPressTimer = setTimeout(() => {
                if (!start || start.moved) return;
                start.held = true;
                host.openLongPress();
            }, 480);
        }
    }, options);

    window.addEventListener('pointermove', e => {
        if (!start || start.id !== e.pointerId || start.held) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < 6) return;
        start.moved = true;
        clearTimeout(longPressTimer);
        if (!start.drag) return;
        clearIdleTimer();
        el.classList.remove('is-idle');
        el.classList.add('cad-dragging');
        let area, width, height;
        if (mounted.expanded) {
            area = expandAreas(el).usable;
            sizeExpandPanel(el, host.settings(), area.w, area.h);
            ({ width, height } = el.getBoundingClientRect());
        } else {
            area = visibleArea();
            width = el.offsetWidth;
            height = el.offsetHeight;
        }
        el.style.left = `${clamp(start.left + dx, area.x, area.x + Math.max(0, area.w - width))}px`;
        el.style.top = `${clamp(start.top + dy, area.y, area.y + Math.max(0, area.h - height))}px`;
    }, options);

    window.addEventListener('pointerup', e => {
        if (!start || start.id !== e.pointerId) return;
        const { target, moved, held, drag, x: startX, y: startY } = start;
        if (moved && drag) saveDrag(el, mounted.expanded);
        cancelGesture();
        const withinTap = Math.hypot(e.clientX - startX, e.clientY - startY) < 6;
        const releaseTarget = hosted && !e.isTrusted ? e.target : document.elementFromPoint(e.clientX, e.clientY);
        if (!moved && withinTap && !held && target.contains(releaseTarget)) {
            clickTarget = target;
        }
        placeLauncher(el);
        wakeLauncher(el);
    }, options);

    const cancelPointer = e => {
        if (!start || start.id !== e.pointerId) return;
        cancelGesture();
        placeLauncher(el);
        wakeLauncher(el);
    };
    window.addEventListener('pointercancel', cancelPointer, options);
    el.addEventListener('lostpointercapture', cancelPointer, options);
}

export function renderLauncher() {
    if (!host) return;
    const visible = typeof host.isVisible === 'function' ? host.isVisible() : Boolean(host.settings().launcher);
    if (!visible) {
        mounted?.unmount();
        return;
    }
    if (!mounted?.el.isConnected) {
        mounted?.unmount();
        const el = document.createElement('div');
        el.id = ID;
        document.body.append(el);
        bindLauncher(el);
    }
    updateLauncher();
}

export function resetLauncherPos() {
    if (!host) return;
    const s = host.settings();
    if (s.launcherMode === 'expand') delete s.expandPositions[s.expandLayout];
    else {
        s.launcherPos = { ...LAUNCH_POS_DEFAULT };
        s.launcher = true;
    }
    host.save();
    renderLauncher();
    placeLauncher();
    wakeLauncher();
}
