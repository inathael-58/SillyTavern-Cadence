/**
 * Cadence — Crafted HUD themes (pure module: zero DOM, zero SillyTavern imports).
 * Defines the 5 HUD visual themes, sanitizers, header emblems, sheet crowns,
 * header dividers, and 4-corner inline SVG craft ornaments (100% offline, currentColor).
 */

export const DEFAULT_HUD_THEME = 'clean';

export const HUD_THEMES = Object.freeze([
    Object.freeze({
        id: 'clean',
        label: 'ตามธีม ST',
        tagline: 'เรียบหรู กลืนกับธีมหลักของ SillyTavern',
        icon: 'fa-gauge',
        emblemClass: '',
        sealText: '',
    }),
    Object.freeze({
        id: 'fantasy',
        label: 'ตำราแฟนตาซี',
        tagline: 'พาร์ชเมนต์ กรอบทองเหลืองคู่ และหลอดอัญมณี',
        icon: 'fa-book-open',
        emblemClass: 'cad-emblem-medallion',
        sealText: '',
    }),
    Object.freeze({
        id: 'oriental',
        label: 'หมึกและชาด',
        tagline: 'กระดาษสา ลายประแจจีน และตราประทับสีชาด',
        icon: 'fa-scroll',
        emblemClass: 'cad-emblem-seal',
        sealText: '記',
    }),
    Object.freeze({
        id: 'romcom',
        label: 'สมุดรอมคอม',
        tagline: 'กระดาษจุด Dot Grid เทปวาชิ และสติกเกอร์ละมุน',
        icon: 'fa-heart',
        emblemClass: 'cad-emblem-sticker',
        sealText: '',
    }),
    Object.freeze({
        id: 'gothic',
        label: 'คฤหาสน์กอทิก',
        tagline: 'กรอบตัดเฉียง ลินินทอละเอียด และตราครั่งขรึม',
        icon: 'fa-feather-pointed',
        emblemClass: 'cad-emblem-wax',
        sealText: '',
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

function cornerSpan(posClass, size, svgInner) {
    return `<span class="cad-orn ${posClass}" aria-hidden="true"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none">${svgInner}</svg></span>`;
}

// 4-corner high-craft ornaments for .cad-hud-card (strictly outer-frame anchored)
const ORNAMENTS = Object.freeze({
    clean: '',
    fantasy: [
        // Ornate curved brass filigree corner brackets (24x24)
        cornerSpan('cad-orn-tl', 24,
            '<path d="M2 22V6C2 3.8 3.8 2 6 2H22" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M5.5 17.5C5.5 11.2 11.2 5.5 17.5 5.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M6.5 6.5L9.5 4.8L8.2 8.2L4.8 9.5Z" fill="currentColor"/>'
            + '<circle cx="19.5" cy="2" r="1.1" fill="currentColor"/><circle cx="2" cy="19.5" r="1.1" fill="currentColor"/>'),
        cornerSpan('cad-orn-tr', 24,
            '<path d="M22 22V6C22 3.8 20.2 2 18 2H2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M18.5 17.5C18.5 11.2 12.8 5.5 6.5 5.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M17.5 6.5L14.5 4.8L15.8 8.2L19.2 9.5Z" fill="currentColor"/>'
            + '<circle cx="4.5" cy="2" r="1.1" fill="currentColor"/><circle cx="22" cy="19.5" r="1.1" fill="currentColor"/>'),
        cornerSpan('cad-orn-bl', 24,
            '<path d="M2 2V18C2 20.2 3.8 22 6 22H22" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M5.5 6.5C5.5 12.8 11.2 18.5 17.5 18.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M6.5 17.5L9.5 19.2L8.2 15.8L4.8 14.5Z" fill="currentColor"/>'
            + '<circle cx="19.5" cy="22" r="1.1" fill="currentColor"/><circle cx="2" cy="4.5" r="1.1" fill="currentColor"/>'),
        cornerSpan('cad-orn-br', 24,
            '<path d="M22 2V18C22 20.2 20.2 22 18 22H2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M18.5 6.5C18.5 12.8 12.8 18.5 6.5 18.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M17.5 17.5L14.5 19.2L15.8 15.8L19.2 14.5Z" fill="currentColor"/>'
            + '<circle cx="4.5" cy="22" r="1.1" fill="currentColor"/><circle cx="22" cy="4.5" r="1.1" fill="currentColor"/>'),
    ].join(''),
    oriental: [
        // Traditional Chinese fretwork / Ruyi key-pattern L-corners (22x22)
        cornerSpan('cad-orn-tl', 22,
            '<path d="M2 20V2H20" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M6 16V6H16V10H10V13H13" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>'),
        cornerSpan('cad-orn-tr', 22,
            '<path d="M20 20V2H2" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M16 16V6H6V10H12V13H9" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>'),
        cornerSpan('cad-orn-bl', 22,
            '<path d="M2 2V20H20" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M6 6V16H16V12H10V9H13" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>'),
        cornerSpan('cad-orn-br', 22,
            '<path d="M20 2V20H2" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M16 6V16H6V12H12V9H9" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>'),
    ].join(''),
    romcom: [
        // Playful 4-point sparkle + tiny heart corner accents (16x16)
        cornerSpan('cad-orn-tl', 16,
            '<path d="M7.5 2L8.7 5.8L12.5 7L8.7 8.2L7.5 12L6.3 8.2L2.5 7L6.3 5.8Z" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/>'
            + '<circle cx="13" cy="3.2" r="1" fill="currentColor"/>'),
        cornerSpan('cad-orn-tr', 16,
            '<path d="M8 12.2C8 12.2 3.5 9.2 3.5 6.1C3.5 4.6 4.7 3.5 6.1 3.5C7 3.5 7.6 4 8 4.7C8.4 4 9 3.5 9.9 3.5C11.3 3.5 12.5 4.6 12.5 6.1C12.5 9.2 8 12.2 8 12.2Z" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/>'),
        cornerSpan('cad-orn-bl', 16,
            '<path d="M8 12.2C8 12.2 4 9.5 4 6.6C4 5.3 5 4.3 6.2 4.3C7 4.3 7.6 4.8 8 5.4C8.4 4.8 9 4.3 9.8 4.3C11 4.3 12 5.3 12 6.6C12 9.5 8 12.2 8 12.2Z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>'),
        cornerSpan('cad-orn-br', 16,
            '<path d="M8.5 3L9.6 6.4L13 7.5L9.6 8.6L8.5 12L7.4 8.6L4 7.5L7.4 6.4Z" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/>'
            + '<circle cx="3.2" cy="12.6" r="1" fill="currentColor"/>'),
    ].join(''),
    gothic: [
        // Victorian ironwork filigree corner spurs (22x22)
        cornerSpan('cad-orn-tl', 22,
            '<path d="M2 20V5L5 2H20" stroke="currentColor" stroke-width="1.35"/>'
            + '<path d="M5 14V7.5L7.5 5H14" stroke="currentColor" stroke-width="1"/>'
            + '<path d="M2 2L9 9M9 4.5L11 2M4.5 9L2 11" stroke="currentColor" stroke-width="1"/>'),
        cornerSpan('cad-orn-tr', 22,
            '<path d="M20 20V5L17 2H2" stroke="currentColor" stroke-width="1.35"/>'
            + '<path d="M17 14V7.5L14.5 5H8" stroke="currentColor" stroke-width="1"/>'
            + '<path d="M20 2L13 9M13 4.5L11 2M17.5 9L20 11" stroke="currentColor" stroke-width="1"/>'),
        cornerSpan('cad-orn-bl', 22,
            '<path d="M2 2V17L5 20H20" stroke="currentColor" stroke-width="1.35"/>'
            + '<path d="M5 8V14.5L7.5 17H14" stroke="currentColor" stroke-width="1"/>'
            + '<path d="M2 20L9 13M9 17.5L11 20M4.5 13L2 11" stroke="currentColor" stroke-width="1"/>'),
        cornerSpan('cad-orn-br', 22,
            '<path d="M20 2V17L17 20H2" stroke="currentColor" stroke-width="1.35"/>'
            + '<path d="M17 8V14.5L14.5 17H8" stroke="currentColor" stroke-width="1"/>'
            + '<path d="M20 20L13 13M13 17.5L11 20M17.5 13L20 11" stroke="currentColor" stroke-width="1"/>'),
    ].join(''),
});

// Lightweight 2-corner ornaments for compact Tab 3 .cad-theme-mini swatches
const MINI_ORNAMENTS = Object.freeze({
    clean: '',
    fantasy: [
        cornerSpan('cad-orn-tl', 14, '<path d="M1.5 12.5V4C1.5 2.6 2.6 1.5 4 1.5H12.5" stroke="currentColor" stroke-width="1.2"/><circle cx="4.5" cy="4.5" r="1.2" fill="currentColor"/>'),
        cornerSpan('cad-orn-tr', 14, '<path d="M12.5 12.5V4C12.5 2.6 11.4 1.5 10 1.5H1.5" stroke="currentColor" stroke-width="1.2"/><circle cx="9.5" cy="4.5" r="1.2" fill="currentColor"/>'),
    ].join(''),
    oriental: [
        cornerSpan('cad-orn-tl', 14, '<path d="M1.5 12.5V1.5H12.5M4.5 9.5V4.5H9.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"/>'),
        cornerSpan('cad-orn-tr', 14, '<path d="M12.5 12.5V1.5H1.5M9.5 9.5V4.5H4.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"/>'),
    ].join(''),
    romcom: [
        cornerSpan('cad-orn-tr', 12, '<path d="M6 1.5L7.1 4.9L10.5 6L7.1 7.1L6 10.5L4.9 7.1L1.5 6L4.9 4.9Z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>'),
    ].join(''),
    gothic: [
        cornerSpan('cad-orn-tl', 14, '<path d="M1.5 12.5V4L4 1.5H12.5M1.5 1.5L5.5 5.5" stroke="currentColor" stroke-width="1.15"/>'),
        cornerSpan('cad-orn-tr', 14, '<path d="M12.5 12.5V4L10 1.5H1.5M12.5 1.5L8.5 5.5" stroke="currentColor" stroke-width="1.15"/>'),
    ].join(''),
});

// Top sheet crown ornaments rendered above .cad-hud-header (drag-to-dismiss target)
const SHEET_CROWNS = Object.freeze({
    clean: '',
    fantasy: [
        '<div class="cad-hud-crown cad-hud-crown-fantasy" aria-hidden="true">',
        '<svg viewBox="0 0 280 22" width="280" height="22" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M12 13H112M168 13H268" stroke="currentColor" stroke-width="1.2"/>',
        '<path d="M36 16H118M162 16H244" stroke="currentColor" stroke-width="0.85" opacity="0.7"/>',
        '<path d="M112 13C118 13 120 6 126 6C130 6 132 10 128 11" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>',
        '<path d="M168 13C162 13 160 6 154 6C150 6 148 10 152 11" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>',
        '<path d="M140 2L144 9L151 11L144 13L140 20L136 13L129 11L136 9Z" stroke="currentColor" stroke-width="1.2" fill="currentColor" fill-opacity="0.16"/>',
        '<circle cx="140" cy="11" r="2" fill="currentColor"/>',
        '<circle cx="12" cy="13" r="1.5" fill="currentColor"/><circle cx="268" cy="13" r="1.5" fill="currentColor"/>',
        '</svg></div>',
    ].join(''),
    oriental: [
        '<div class="cad-hud-crown cad-hud-crown-oriental" aria-hidden="true">',
        '<svg viewBox="0 0 280 20" width="280" height="20" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<rect x="18" y="8" width="244" height="4" rx="1" stroke="currentColor" stroke-width="1.2" fill="currentColor" fill-opacity="0.12"/>',
        '<rect x="6" y="5" width="12" height="10" rx="1.5" stroke="currentColor" stroke-width="1.3"/>',
        '<rect x="262" y="5" width="12" height="10" rx="1.5" stroke="currentColor" stroke-width="1.3"/>',
        '<path d="M124 10H156M134 5H146V15H134Z" stroke="currentColor" stroke-width="1.1"/>',
        '<path d="M26 10C30 6 34 6 38 10M242 10C246 6 250 6 254 10" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>',
        '</svg></div>',
    ].join(''),
    romcom: [
        '<div class="cad-hud-crown cad-hud-crown-romcom" aria-hidden="true">',
        '<svg viewBox="0 0 280 18" width="280" height="18" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<g stroke="currentColor" stroke-width="1.35" stroke-linecap="round">',
        '<path d="M28 15C28 7 36 7 36 15"/><circle cx="32" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M60 15C60 7 68 7 68 15"/><circle cx="64" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M92 15C92 7 100 7 100 15"/><circle cx="96" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M124 15C124 7 132 7 132 15"/><circle cx="128" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M148 15C148 7 156 7 156 15"/><circle cx="152" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M180 15C180 7 188 7 188 15"/><circle cx="184" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M212 15C212 7 220 7 220 15"/><circle cx="216" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '<path d="M244 15C244 7 252 7 252 15"/><circle cx="248" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
        '</g>',
        '<path d="M140 12.5C140 12.5 136 9.8 136 7.4C136 6.2 137 5.3 138.2 5.3C139 5.3 139.6 5.7 140 6.3C140.4 5.7 141 5.3 141.8 5.3C143 5.3 144 6.2 144 7.4C144 9.8 140 12.5 140 12.5Z" fill="currentColor"/>',
        '</svg></div>',
    ].join(''),
    gothic: [
        '<div class="cad-hud-crown cad-hud-crown-gothic" aria-hidden="true">',
        '<svg viewBox="0 0 280 24" width="280" height="24" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M10 18H106L122 10L140 2L158 10L174 18H270" stroke="currentColor" stroke-width="1.35"/>',
        '<path d="M40 21H114L140 8L166 21H240" stroke="currentColor" stroke-width="0.9" opacity="0.75"/>',
        '<path d="M140 9L145 14L140 19L135 14Z" stroke="currentColor" stroke-width="1.2" fill="currentColor" fill-opacity="0.18"/>',
        '<path d="M140 5V22M132 14H148" stroke="currentColor" stroke-width="0.9"/>',
        '<path d="M10 18L18 14M270 18L262 14" stroke="currentColor" stroke-width="1.1"/>',
        '</svg></div>',
    ].join(''),
});

// Wide full-bleed header divider rules between header and Beat Bar (viewBox 0 0 260 12)
const HEADER_DIVIDERS = Object.freeze({
    clean: '',
    fantasy: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 260 12" width="260" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M2 5H112M148 5H258" stroke="currentColor" stroke-width="1.15"/>',
        '<path d="M26 8H116M144 8H234" stroke="currentColor" stroke-width="0.75" opacity="0.65"/>',
        '<path d="M130 1L136 6L130 11L124 6Z" stroke="currentColor" stroke-width="1.2" fill="currentColor" fill-opacity="0.18"/>',
        '<path d="M118 6L121 4L124 6L121 8Z M136 6L139 4L142 6L139 8Z" fill="currentColor"/>',
        '</svg></div>',
    ].join(''),
    oriental: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 260 12" width="260" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M4 6H114M146 6H256" stroke="currentColor" stroke-width="1.25" stroke-linecap="square"/>',
        '<rect x="124" y="2" width="12" height="8" stroke="currentColor" stroke-width="1.15"/>',
        '<path d="M127 4.5H133V7.5H127Z" fill="currentColor" fill-opacity="0.25"/>',
        '<path d="M114 3V9M146 3V9" stroke="currentColor" stroke-width="1.1"/>',
        '</svg></div>',
    ].join(''),
    romcom: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 260 12" width="260" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M6 6H114M146 6H254" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 4" stroke-linecap="round"/>',
        '<path d="M130 9.6C130 9.6 126.2 7.2 126.2 5C126.2 3.9 127.1 3 128.2 3C129 3 129.6 3.4 130 4C130.4 3.4 131 3 131.8 3C132.9 3 133.8 3.9 133.8 5C133.8 7.2 130 9.6 130 9.6Z" fill="currentColor"/>',
        '<circle cx="119" cy="6" r="1.2" fill="currentColor"/><circle cx="141" cy="6" r="1.2" fill="currentColor"/>',
        '</svg></div>',
    ].join(''),
    gothic: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 260 12" width="260" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M4 6H112M148 6H256" stroke="currentColor" stroke-width="1.15"/>',
        '<path d="M4 6L12 3.5L10 6L12 8.5Z M256 6L248 3.5L250 6L248 8.5Z" fill="currentColor"/>',
        '<path d="M130 1V11M122 6H138M126 3L134 9M134 3L126 9" stroke="currentColor" stroke-width="1.1"/>',
        '<circle cx="130" cy="6" r="2.2" stroke="currentColor" stroke-width="1" fill="none"/>',
        '</svg></div>',
    ].join(''),
});

/**
 * Returns 4-corner inline SVG ornament markup (currentColor, aria-hidden)
 * for each crafted HUD theme card, or empty string for `clean`.
 */
export function getHudThemeOrnamentHtml(themeId) {
    return ORNAMENTS[sanitizeHudTheme(themeId)] || '';
}

/**
 * Returns lightweight 2-corner inline SVG ornament markup for compact Tab 3
 * `.cad-theme-mini` swatches (`''` for `clean`).
 */
export function getHudMiniOrnamentHtml(themeId) {
    return MINI_ORNAMENTS[sanitizeHudTheme(themeId)] || '';
}

/**
 * Returns top sheet crown SVG markup rendered above `.cad-hud-header`
 * (`''` for `clean`, which keeps the standard grab handle).
 */
export function getHudSheetCrownHtml(themeId) {
    return SHEET_CROWNS[sanitizeHudTheme(themeId)] || '';
}

/**
 * Returns a wide full-bleed inline SVG divider under the HUD sheet header
 * (`''` for `clean`).
 */
export function getHudHeaderDividerHtml(themeId) {
    return HEADER_DIVIDERS[sanitizeHudTheme(themeId)] || '';
}

/**
 * Returns the themed header emblem HTML for `#cad_hud` header.
 */
export function getHudHeaderEmblemHtml(themeId) {
    const def = getHudTheme(sanitizeHudTheme(themeId));
    if (def.id === 'oriental' && def.sealText) {
        return `<span class="cad-hud-emblem ${def.emblemClass}" aria-hidden="true"><span class="cad-hud-seal">${def.sealText}</span></span>`;
    }
    if (def.emblemClass) {
        return `<span class="cad-hud-emblem ${def.emblemClass}" aria-hidden="true"><i class="fa-solid ${def.icon}"></i></span>`;
    }
    return `<span class="cad-hud-emblem" aria-hidden="true"><i class="fa-solid ${def.icon} cad-brand-icon"></i></span>`;
}
