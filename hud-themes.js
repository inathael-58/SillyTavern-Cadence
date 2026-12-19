/**
 * Cadence — Crafted HUD themes (pure module: zero DOM, zero SillyTavern imports).
 * Defines the 5 HUD visual themes, sanitizers, and minimal inline SVG craft ornaments.
 */

export const DEFAULT_HUD_THEME = 'clean';

export const HUD_THEMES = Object.freeze([
    Object.freeze({
        id: 'clean',
        label: 'ตามธีม ST',
        tagline: 'เรียบหรู กลืนกับธีมหลักของ SillyTavern',
    }),
    Object.freeze({
        id: 'fantasy',
        label: 'ตำราแฟนตาซี',
        tagline: 'พาร์ชเมนต์ กรอบทองเหลืองคู่ และหลอดอัญมณี',
    }),
    Object.freeze({
        id: 'oriental',
        label: 'หมึกและชาด',
        tagline: 'กระดาษสา ลายประแจจีน และตราประทับสีชาด',
    }),
    Object.freeze({
        id: 'romcom',
        label: 'สมุดรอมคอม',
        tagline: 'กระดาษจุด Dot Grid เทปวาชิ และสติกเกอร์ละมุน',
    }),
    Object.freeze({
        id: 'gothic',
        label: 'คฤหาสน์กอทิก',
        tagline: 'กรอบตัดเฉียง ลินินทอละเอียด และตราครั่งขรึม',
    }),
]);

export const HUD_THEME_IDS = Object.freeze(HUD_THEMES.map(t => t.id));

const THEME_BY_ID = new Map(HUD_THEMES.map(t => [t.id, t]));

/** Returns true when `id` is one of the 5 known HUD theme IDs. */
export function isValidHudTheme(id) {
    return typeof id === 'string' && THEME_BY_ID.has(id);
}

/** Sanitizes a HUD theme ID, optionally allowing `'inherit'` for bot/chat scopes. */
export function sanitizeHudTheme(id, { allowInherit = false } = {}) {
    if (allowInherit && id === 'inherit') return 'inherit';
    return isValidHudTheme(id) ? id : DEFAULT_HUD_THEME;
}

/** Returns the theme definition object for `id` (falling back to `clean`). */
export function getHudTheme(id) {
    return THEME_BY_ID.get(id) || HUD_THEMES[0];
}

const ORNAMENTS = Object.freeze({
    clean: '',
    fantasy: [
        '<span class="cad-orn cad-orn-tl" aria-hidden="true">',
        '<svg viewBox="0 0 14 14" width="14" height="14" fill="none">',
        '<path d="M1 7L7 1L13 7L7 13Z" stroke="currentColor" stroke-width="1"/>',
        '<path d="M7 3.5V10.5M3.5 7H10.5" stroke="currentColor" stroke-width="1"/>',
        '</svg></span>',
        '<span class="cad-orn cad-orn-tr" aria-hidden="true">',
        '<svg viewBox="0 0 14 14" width="14" height="14" fill="none">',
        '<path d="M1 7L7 1L13 7L7 13Z" stroke="currentColor" stroke-width="1"/>',
        '<path d="M7 3.5V10.5M3.5 7H10.5" stroke="currentColor" stroke-width="1"/>',
        '</svg></span>',
    ].join(''),
    oriental: [
        '<span class="cad-orn cad-orn-tl" aria-hidden="true">',
        '<svg viewBox="0 0 14 14" width="14" height="14" fill="none">',
        '<path d="M1 13V1H13M4.5 9.5V4.5H9.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"/>',
        '</svg></span>',
        '<span class="cad-orn cad-orn-tr" aria-hidden="true">',
        '<svg viewBox="0 0 14 14" width="14" height="14" fill="none">',
        '<path d="M13 13V1H1M9.5 9.5V4.5H4.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"/>',
        '</svg></span>',
    ].join(''),
    romcom: [
        '<span class="cad-orn cad-orn-tr" aria-hidden="true">',
        '<svg viewBox="0 0 12 12" width="12" height="12" fill="none">',
        '<path d="M6 1.5L7.1 4.9L10.5 6L7.1 7.1L6 10.5L4.9 7.1L1.5 6L4.9 4.9Z" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>',
        '</svg></span>',
    ].join(''),
    gothic: [
        '<span class="cad-orn cad-orn-tl" aria-hidden="true">',
        '<svg viewBox="0 0 12 12" width="12" height="12" fill="none">',
        '<path d="M1 6H11M6 1V11M2.5 2.5L4.5 4.5" stroke="currentColor" stroke-width="1"/>',
        '</svg></span>',
        '<span class="cad-orn cad-orn-tr" aria-hidden="true">',
        '<svg viewBox="0 0 12 12" width="12" height="12" fill="none">',
        '<path d="M1 6H11M6 1V11M9.5 2.5L7.5 4.5" stroke="currentColor" stroke-width="1"/>',
        '</svg></span>',
    ].join(''),
});

const HEADER_DIVIDERS = Object.freeze({
    clean: '',
    fantasy: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 120 10" width="120" height="10" fill="none">',
        '<path d="M0 5H52M68 5H120" stroke="currentColor" stroke-width="1"/>',
        '<path d="M60 1L65 5L60 9L55 5Z" stroke="currentColor" stroke-width="1"/>',
        '</svg></div>',
    ].join(''),
    oriental: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 120 8" width="120" height="8" fill="none">',
        '<path d="M0 4H54M66 4H120" stroke="currentColor" stroke-width="1"/>',
        '<rect x="57" y="1" width="6" height="6" stroke="currentColor" stroke-width="1"/>',
        '</svg></div>',
    ].join(''),
    romcom: '',
    gothic: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 120 10" width="120" height="10" fill="none">',
        '<path d="M0 5H50M70 5H120M60 1V9M55 5H65" stroke="currentColor" stroke-width="1"/>',
        '</svg></div>',
    ].join(''),
});

/**
 * Returns minimal inline SVG corner ornament markup (currentColor, aria-hidden)
 * for each crafted HUD theme, or empty string for `clean`.
 */
export function getHudThemeOrnamentHtml(themeId) {
    return ORNAMENTS[sanitizeHudTheme(themeId)] || '';
}

/**
 * Returns an optional subtle inline SVG divider under the HUD sheet header
 * for crafted themes (`''` for `clean` and `romcom`).
 */
export function getHudHeaderDividerHtml(themeId) {
    return HEADER_DIVIDERS[sanitizeHudTheme(themeId)] || '';
}
