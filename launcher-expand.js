// Shared rendering and geometry for the floating Expand panel and its customizer preview.
import { BEAT_MODES } from './lib.js';

const ACTIONS = [
    ...BEAT_MODES,
    { id: 'deep', label: 'Deep', title: 'เปิด/ปิด Deep ค้างไว้ทุกเทิร์น (คิดลึก + [Deep Scene Craft])', icon: 'fa-brain' },
    { id: 'hud', label: 'HUD', title: 'เปิดแผ่นคุมจังหวะและ HUD', icon: 'fa-window-maximize' },
];

const GRIP = `<button type="button" class="cad-expand-grip" data-cad-action="grip"
    aria-label="คืนตำแหน่งแผง" title="ลากเพื่อย้าย · แตะคืนตำแหน่ง · กดค้างเปิดแผงหลัก">
    <svg viewBox="0 0 10 14" width="10" height="14" fill="currentColor" aria-hidden="true">
        <circle cx="3" cy="3" r="1.15"/><circle cx="7" cy="3" r="1.15"/>
        <circle cx="3" cy="7" r="1.15"/><circle cx="7" cy="7" r="1.15"/>
        <circle cx="3" cy="11" r="1.15"/><circle cx="7" cy="11" r="1.15"/>
    </svg>
</button>`;

export function mountExpandPanel(el, { preview = false } = {}) {
    el.classList.add('cad-expand');
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', preview ? 'พรีวิวแผง Cadence' : 'แผงคุมจังหวะ Cadence');
    el.innerHTML = ACTIONS.map(({ id, label, title, icon }) => `
        <button type="button" class="cad-expand-action" data-cad-action="${id}"
            aria-label="${label}" title="${title}" ${id === 'hud' ? (preview ? 'disabled' : 'aria-haspopup="dialog"') : 'aria-pressed="false"'}>
            <i class="fa-solid ${icon}" aria-hidden="true"></i>
            <span aria-hidden="true">${label}</span>
        </button>`).join('') + GRIP;
    if (preview) el.querySelector('.cad-expand-grip').disabled = true;
}

export function applyExpandAppearance(el, s) {
    el.dataset.layout = s.expandLayout;
    el.dataset.theme = s.expandTheme;
    el.dataset.labels = String(s.expandShowLabels);
    el.style.setProperty('--cad-expand-filter', s.expandBlur ? `blur(${s.expandBlur}px)` : 'none');
    el.style.setProperty('--cad-expand-opacity', `${s.expandOpacity}%`);

    // Match keyboard order to visual order, preserving the focused action across layouts.
    const grip = el.querySelector('.cad-expand-grip');
    const first = s.expandLayout !== 'pad';
    if (first && el.firstElementChild !== grip) el.prepend(grip);
    if (!first && el.lastElementChild !== grip) el.append(grip);
}

export function syncExpandState(el, beat, deep) {
    for (const button of el.querySelectorAll('[aria-pressed]')) {
        const action = button.dataset.cadAction;
        button.setAttribute('aria-pressed', String(action === 'deep' ? Boolean(deep) : action === beat));
    }
}

export function runExpandAction(action, controls) {
    if (action === 'grip') controls.reset?.();
    else if (action === 'hud') controls.open?.();
    else if (action === 'deep') controls.setDeepThinkNext(!controls.getDeepThinkNext());
    else if (BEAT_MODES.some(beat => beat.id === action)) controls.setBeatMode(action);
}

export function expandGeometry({ expandLayout, expandScale, expandIconSize, expandShowLabels }, width, height) {
    const scale = expandScale / 100;
    const rail = expandLayout === 'rail';
    const pad = expandLayout === 'pad';
    const cell = 44 * scale;
    const grip = Math.max(16, 20 * scale);
    const inset = 4 * scale;
    const long = 7 * cell + grip;
    const horizontal = rail ? cell : pad ? 4 * cell : long;
    const vertical = rail ? long : pad ? 2 * cell : cell;
    // Two fixed 1px borders. Shrink the cells and insets together when space is tight.
    const fit = Math.max(0, Math.min(1, (width - 2) / (horizontal + 2 * inset),
        (height - 2) / (vertical + 2 * inset)));
    const actualCell = cell * fit;
    const label = Math.max(0, Math.min(10, actualCell * 0.3));
    const gap = Math.min(2, Math.max(0, (actualCell - 22) / 5));
    const iconSpace = actualCell - 3 - (expandShowLabels ? label + gap : 0);
    const icon = Math.max(0, Math.min(expandIconSize, Math.floor(iconSpace)));
    return { cell: actualCell, grip: grip * fit, inset: inset * fit, label, gap, icon };
}

export function sizeExpandPanel(el, s, width, height) {
    const size = expandGeometry(s, width, height);
    for (const [key, value] of Object.entries(size)) {
        el.style.setProperty(`--cad-expand-${key}`, `${value}px`);
    }
    return size.icon;
}

function visibleRect(rect, left, top, right, bottom) {
    return rect?.width > 0 && rect.height > 0 && rect.bottom > top
        && rect.top < bottom && rect.right > left && rect.left < right;
}

export function visibleTypingBarRect(bar) {
    if (!bar?.isConnected || bar.hidden) return;
    const { visibility, opacity } = bar.ownerDocument.defaultView.getComputedStyle(bar);
    if (visibility === 'visible' && opacity !== '0') return bar.getBoundingClientRect();
}

export function expandBounds(viewport, safe, composer, typingBar) {
    const left = viewport.x + Math.max(8, safe.left);
    const right = viewport.x + viewport.w - Math.max(8, safe.right);
    const top = viewport.y + Math.max(8, safe.top);
    const bottom = viewport.y + viewport.h - Math.max(8, safe.bottom);
    const composerTop = visibleRect(composer, left, top, right, bottom) ? composer.top - 8 : bottom;
    const barTop = visibleRect(typingBar, viewport.x, viewport.y, viewport.x + viewport.w, viewport.y + viewport.h)
        ? typingBar.top - 8 : bottom;
    const usableBottom = Math.min(bottom, composerTop, barTop);
    return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, usableBottom - top) };
}

export function expandPosition(layout, saved, area, width, height, usableArea = area) {
    const defaults = {
        bar: { x: 0.5, y: 1 },
        rail: { x: 1, y: 0.5 },
        pad: { x: 1, y: 1 },
    };
    const { x, y } = saved || defaults[layout];
    return {
        left: area.x + x * Math.max(0, area.w - width),
        top: Math.min(area.y + y * Math.max(0, area.h - height),
            usableArea.y + Math.max(0, usableArea.h - height)),
    };
}
