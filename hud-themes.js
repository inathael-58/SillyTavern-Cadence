/**
 * Cadence — Crafted HUD themes (pure module: zero DOM, zero SillyTavern imports).
 * Defines the 5 HUD visual themes, sanitizers, header emblems, sheet crowns,
 * header dividers, 4-corner inline SVG craft ornaments, card illustrations,
 * and sheet footers (100% offline, self-contained SVG paths, currentColor + CSS pigment vars).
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
        tagline: 'กระดาษสา ลายประแจจีน ดอกเหมย และตราประทับสีชาด',
        icon: 'fa-scroll',
        emblemClass: 'cad-emblem-seal',
        sealText: '記',
    }),
    Object.freeze({
        id: 'romcom',
        label: 'สมุดรอมคอม',
        tagline: 'สมุดจุดพาสเทล แก๊งสัตว์น้อย เทปวาชิ และนกอ้วนหิมะ',
        icon: 'fa-heart',
        emblemClass: 'cad-emblem-sticker',
        sealText: '',
    }),
    Object.freeze({
        id: 'gothic',
        label: 'คฤหาสน์กอทิก',
        tagline: 'ซุ้มวิหาร กรอบเงินประดับทับทิม กุหลาบกำมะหยี่ และตราครั่ง',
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

function cornerSpan(posClass, viewBoxSize, renderSize, svgInner) {
    return `<span class="cad-orn ${posClass}" aria-hidden="true"><svg viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" width="${renderSize}" height="${renderSize}" fill="none">${svgInner}</svg></span>`;
}

// Explicit 6-unit Chinese fretwork band helper (self-contained paths, no shared IDs)
const ORIENTAL_FRET_PATHS = [8, 32, 56, 80, 104, 128]
    .map(x => `<path d="M${x} 12 H${x + 16} V26 H${x + 6} V18 H${x + 11} V22 H${x + 9} M${x + 16} 26 H${x + 24} V12" stroke="var(--cad-or-red, currentColor)" stroke-width="1.45" stroke-linecap="square"/>`)
    .join('');

// Exact verified corner paths (mirrored via CSS for tr / bl / br)
const ORIENTAL_CORNER_SVG =
    '<path d="M2 24 V13 H12 V2 H2 V10 H9 V5 H5 V7" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"/>'
    + '<path d="M6 24 V17 H15 V11 H24 M15 2 H24 M15 2 V11" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"/>';

const GOTHIC_CORNER_SVG =
    '<path d="M4 27 V9 C4 6 6 4 9 4 H27" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'
    + '<path d="M8 21 V11.5 C8 9.5 9.5 8 11.5 8 H21" stroke="currentColor" stroke-width="1" opacity="0.75"/>'
    + '<path d="M1 1 L5.5 3.5 L8.5 8.5 L3.5 5.5 Z" fill="var(--cad-gt-wine)" stroke="currentColor" stroke-width="0.9"/>'
    + '<path d="M13 4 C15 1.5 18 1.5 19.5 4 M4 13 C1.5 15 1.5 18 4 19.5" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>';

const GOTHIC_CREST_TOP =
    '<svg class="cad-gt-crest-top" viewBox="0 0 48 22" fill="none" aria-hidden="true">'
    + '<path d="M24 2 C26.5 6 27 10 24 14 C21 10 21.5 6 24 2 Z" fill="var(--cad-gt-silver-hi, currentColor)" stroke="var(--cad-gt-wine)" stroke-width="0.9"/>'
    + '<path d="M24 13 C19 10 14 10 12 14 C15 15 18 14 21 16 M24 13 C29 10 34 10 36 14 C33 15 30 14 27 16" fill="var(--cad-gt-wine)" fill-opacity="0.75" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1" stroke-linecap="round"/>'
    + '<path d="M24 14 L26 18 L24 21 L22 18 Z" fill="var(--cad-gt-wine)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.9"/>'
    + '<path d="M6 12 H15 M33 12 H42" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.1"/>'
    + '</svg>';

const GOTHIC_CREST_BOT =
    '<svg class="cad-gt-crest-bot" viewBox="0 0 46 18" fill="none" aria-hidden="true">'
    + '<path d="M23 1 L27 9 L23 17 L19 9 Z" fill="var(--cad-gt-wine)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.1"/>'
    + '<path d="M23 5 L25 9 L23 13 L21 9 Z" fill="var(--cad-gt-silver-hi, currentColor)" fill-opacity="0.35"/>'
    + '<path d="M6 9 L14 7.5 L12 9 L14 10.5 Z M40 9 L32 7.5 L34 9 L32 10.5 Z" fill="var(--cad-gt-silver-hi, currentColor)"/>'
    + '</svg>';

// 4-corner high-craft ornaments for .cad-hud-card (strictly outer-frame anchored)
const ORNAMENTS = Object.freeze({
    clean: '',
    fantasy: [
        // Ornate curved brass filigree corner brackets (24x24)
        cornerSpan('cad-orn-tl', 24, 24,
            '<path d="M2 22V6C2 3.8 3.8 2 6 2H22" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M5.5 17.5C5.5 11.2 11.2 5.5 17.5 5.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M6.5 6.5L9.5 4.8L8.2 8.2L4.8 9.5Z" fill="currentColor"/>'
            + '<circle cx="19.5" cy="2" r="1.1" fill="currentColor"/><circle cx="2" cy="19.5" r="1.1" fill="currentColor"/>'),
        cornerSpan('cad-orn-tr', 24, 24,
            '<path d="M22 22V6C22 3.8 20.2 2 18 2H2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M18.5 17.5C18.5 11.2 12.8 5.5 6.5 5.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M17.5 6.5L14.5 4.8L15.8 8.2L19.2 9.5Z" fill="currentColor"/>'
            + '<circle cx="4.5" cy="2" r="1.1" fill="currentColor"/><circle cx="22" cy="19.5" r="1.1" fill="currentColor"/>'),
        cornerSpan('cad-orn-bl', 24, 24,
            '<path d="M2 2V18C2 20.2 3.8 22 6 22H22" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M5.5 6.5C5.5 12.8 11.2 18.5 17.5 18.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M6.5 17.5L9.5 19.2L8.2 15.8L4.8 14.5Z" fill="currentColor"/>'
            + '<circle cx="19.5" cy="22" r="1.1" fill="currentColor"/><circle cx="2" cy="4.5" r="1.1" fill="currentColor"/>'),
        cornerSpan('cad-orn-br', 24, 24,
            '<path d="M22 2V18C22 20.2 20.2 22 18 22H2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>'
            + '<path d="M18.5 6.5C18.5 12.8 12.8 18.5 6.5 18.5" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
            + '<path d="M17.5 17.5L14.5 19.2L15.8 15.8L19.2 14.5Z" fill="currentColor"/>'
            + '<circle cx="4.5" cy="22" r="1.1" fill="currentColor"/><circle cx="22" cy="4.5" r="1.1" fill="currentColor"/>'),
    ].join(''),
    oriental: [
        // Exact ref interlocking corner lattice (26x26 viewBox, 24x24px, mirrored via CSS for tr/bl/br)
        cornerSpan('cad-orn-tl', 26, 24, ORIENTAL_CORNER_SVG),
        cornerSpan('cad-orn-tr', 26, 24, ORIENTAL_CORNER_SVG),
        cornerSpan('cad-orn-bl', 26, 24, ORIENTAL_CORNER_SVG),
        cornerSpan('cad-orn-br', 26, 24, ORIENTAL_CORNER_SVG),
    ].join(''),
    romcom: [
        // Kawaii sparkles + tiny paw print (肉球) outer corner accents (16x16)
        cornerSpan('cad-orn-tl', 16, 16,
            '<path d="M7.5 2.5L8.6 6L12 7L8.6 8L7.5 11.5L6.4 8L3 7L6.4 6Z" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round"/>'
            + '<circle cx="12.5" cy="3.5" r="1.1" fill="var(--cad-rc-peach, currentColor)"/>'),
        cornerSpan('cad-orn-tr', 16, 16,
            '<ellipse cx="8" cy="10.2" rx="3.1" ry="2.4" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.85"/>'
            + '<circle cx="4.5" cy="6.8" r="1.25" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'
            + '<circle cx="7" cy="5.2" r="1.25" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'
            + '<circle cx="9.8" cy="5.4" r="1.25" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'
            + '<circle cx="11.9" cy="7.2" r="1.15" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'),
        cornerSpan('cad-orn-bl', 16, 16,
            '<path d="M8 12.2C8 12.2 4 9.5 4 6.6C4 5.3 5 4.3 6.2 4.3C7 4.3 7.6 4.8 8 5.4C8.4 4.8 9 4.3 9.8 4.3C11 4.3 12 5.3 12 6.6C12 9.5 8 12.2 8 12.2Z" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round"/>'),
        cornerSpan('cad-orn-br', 16, 16,
            '<path d="M8.5 3.5L9.5 6.5L12.5 7.5L9.5 8.5L8.5 11.5L7.5 8.5L4.5 7.5L7.5 6.5Z" fill="var(--cad-rc-peach, currentColor)" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round"/>'
            + '<circle cx="3.8" cy="12" r="1" fill="currentColor"/>'),
    ].join(''),
    gothic: [
        // 4-corner filigree brackets with crimson gems (30x30 viewBox, mirrored via CSS) + top Fleur-de-lis & bottom Crimson Clasp
        cornerSpan('cad-orn-tl', 30, 26, GOTHIC_CORNER_SVG),
        cornerSpan('cad-orn-tr', 30, 26, GOTHIC_CORNER_SVG),
        cornerSpan('cad-orn-bl', 30, 26, GOTHIC_CORNER_SVG),
        cornerSpan('cad-orn-br', 30, 26, GOTHIC_CORNER_SVG),
        GOTHIC_CREST_TOP,
        GOTHIC_CREST_BOT,
    ].join(''),
});

// Lightweight 2-corner ornaments for compact Tab 3 .cad-theme-mini swatches
const MINI_ORNAMENTS = Object.freeze({
    clean: '',
    fantasy: [
        cornerSpan('cad-orn-tl', 14, 14, '<path d="M1.5 12.5V4C1.5 2.6 2.6 1.5 4 1.5H12.5" stroke="currentColor" stroke-width="1.2"/><circle cx="4.5" cy="4.5" r="1.2" fill="currentColor"/>'),
        cornerSpan('cad-orn-tr', 14, 14, '<path d="M12.5 12.5V4C12.5 2.6 11.4 1.5 10 1.5H1.5" stroke="currentColor" stroke-width="1.2"/><circle cx="9.5" cy="4.5" r="1.2" fill="currentColor"/>'),
    ].join(''),
    oriental: [
        cornerSpan('cad-orn-tl', 26, 14, ORIENTAL_CORNER_SVG),
        cornerSpan('cad-orn-tr', 26, 14, ORIENTAL_CORNER_SVG),
    ].join(''),
    romcom: [
        cornerSpan('cad-orn-tr', 14, 14,
            '<ellipse cx="7" cy="9" rx="2.6" ry="2" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.85"/>'
            + '<circle cx="4.2" cy="6" r="1" fill="var(--cad-rc-pink, currentColor)"/>'
            + '<circle cx="6.2" cy="4.8" r="1" fill="var(--cad-rc-pink, currentColor)"/>'
            + '<circle cx="8.5" cy="5" r="1" fill="var(--cad-rc-pink, currentColor)"/>'
            + '<circle cx="10.2" cy="6.4" r="0.95" fill="var(--cad-rc-pink, currentColor)"/>'),
    ].join(''),
    gothic: [
        cornerSpan('cad-orn-tl', 30, 15, GOTHIC_CORNER_SVG),
        cornerSpan('cad-orn-tr', 30, 15, GOTHIC_CORNER_SVG),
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
        // Continuous Vermilion Fretwork Band + Centered Circular Medallion (self-contained paths)
        '<div class="cad-hud-crown cad-hud-crown-oriental" aria-hidden="true">',
        '<svg viewBox="0 0 360 38" width="360" height="38" fill="none" preserveAspectRatio="xMidYMid meet">',
        `<g transform="translate(0, 2)">${ORIENTAL_FRET_PATHS}</g>`,
        `<g transform="translate(360, 2) scale(-1, 1)">${ORIENTAL_FRET_PATHS}</g>`,
        '<g transform="translate(180, 19)">',
        '<circle cx="0" cy="0" r="16" stroke="var(--cad-or-red, currentColor)" stroke-width="1.8" fill="var(--cad-surface2)"/>',
        '<circle cx="0" cy="0" r="12" stroke="var(--cad-or-red, currentColor)" stroke-width="1.2"/>',
        '<path d="M-2.2 -15 V-5.5 M2.2 -15 V-5.5 M-2.2 5.5 V15 M2.2 5.5 V15 M-15 -2.2 H-5.5 M-15 2.2 H-5.5 M5.5 -2.2 H15 M5.5 2.2 H15" stroke="var(--cad-or-red, currentColor)" stroke-width="1.5"/>',
        '<path d="M-9 -6 H-5 V-9 M9 -6 H5 V-9 M-9 6 H-5 V9 M9 6 H5 V9" stroke="var(--cad-or-red, currentColor)" stroke-width="1.35"/>',
        '<circle cx="0" cy="0" r="4.8" fill="var(--cad-or-red, currentColor)"/>',
        '</g>',
        '</svg></div>',
    ].join(''),
    romcom: [
        // 5 Japanese-kawaii peeking animals (Shiba, White Kitty, Bunny, Little Chick, Calico Kitty) with paws resting on the top rim
        '<div class="cad-hud-crown cad-hud-crown-romcom" aria-hidden="true">',
        '<svg viewBox="0 0 360 44" width="360" height="44" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M12 36H348" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.3" stroke-linecap="round" opacity="0.55"/>',
        '<path d="M22 14L23.2 17L26.2 18.2L23.2 19.4L22 22.4L20.8 19.4L17.8 18.2L20.8 17Z" fill="var(--cad-rc-pink, currentColor)"/>',
        '<path d="M338 13L339.1 16L342 17.1L339.1 18.2L338 21.2L336.9 18.2L334 17.1L336.9 16Z" fill="var(--cad-rc-pink, currentColor)"/>',
        '<circle cx="144" cy="11" r="1.5" fill="var(--cad-rc-pink, currentColor)"/><circle cx="216" cy="11" r="1.5" fill="var(--cad-rc-pink, currentColor)"/>',
        // 1. Shiba puppy (left, x=56)
        '<g class="cad-rc-animal cad-rc-shiba">',
        '<path d="M38 24L42 12L51 19Z" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M74 24L70 12L61 19Z" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M39 36C39 23 46 17 56 17C66 17 73 23 73 36Z" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M43 36C44 29 49 27 56 27C63 27 68 29 69 36Z" fill="var(--cad-rc-cream, #fffdf9)"/>',
        '<circle cx="50" cy="26" r="1.5" fill="var(--cad-rc-ink, currentColor)"/><circle cx="62" cy="26" r="1.5" fill="var(--cad-rc-ink, currentColor)"/>',
        '<ellipse cx="46" cy="29.5" rx="2.4" ry="1.3" fill="var(--cad-rc-pink, currentColor)" opacity="0.7"/>',
        '<ellipse cx="66" cy="29.5" rx="2.4" ry="1.3" fill="var(--cad-rc-pink, currentColor)" opacity="0.7"/>',
        '<ellipse cx="56" cy="29.2" rx="1.7" ry="1.2" fill="var(--cad-rc-ink, currentColor)"/>',
        '<path d="M54 31.2Q56 32.8 58 31.2" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.05" stroke-linecap="round"/>',
        '<ellipse cx="44" cy="36" rx="4.2" ry="2.8" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '<ellipse cx="68" cy="36" rx="4.2" ry="2.8" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '</g>',
        // 2. White kitty (x=116)
        '<g class="cad-rc-animal cad-rc-white-cat">',
        '<path d="M100 24L103 12L112 19Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M132 24L129 12L120 19Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M103 21L104.8 15L109.5 19Z" fill="var(--cad-rc-pink, currentColor)"/>',
        '<path d="M129 21L127.2 15L122.5 19Z" fill="var(--cad-rc-pink, currentColor)"/>',
        '<path d="M100 36C100 24 107 18 116 18C125 18 132 24 132 36Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<circle cx="110.5" cy="27" r="1.45" fill="var(--cad-rc-ink, currentColor)"/><circle cx="121.5" cy="27" r="1.45" fill="var(--cad-rc-ink, currentColor)"/>',
        '<path d="M113.5 29.8Q114.8 31.3 116 29.8Q117.2 31.3 118.5 29.8" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.05" stroke-linecap="round"/>',
        '<path d="M97 28H102M97 30.5H102M130 28H135M130 30.5H135" stroke="var(--cad-rc-ink, currentColor)" stroke-width="0.9" stroke-linecap="round"/>',
        '<ellipse cx="105" cy="36" rx="4" ry="2.7" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '<ellipse cx="127" cy="36" rx="4" ry="2.7" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '</g>',
        // 3. Bunny (center, x=180)
        '<g class="cad-rc-animal cad-rc-bunny">',
        '<ellipse cx="172.5" cy="11.5" rx="4.2" ry="9.5" transform="rotate(-7 172.5 11.5)" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25"/>',
        '<ellipse cx="187.5" cy="11.5" rx="4.2" ry="9.5" transform="rotate(7 187.5 11.5)" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25"/>',
        '<ellipse cx="172.8" cy="12" rx="2" ry="5.8" transform="rotate(-7 172.8 12)" fill="var(--cad-rc-pink, currentColor)"/>',
        '<ellipse cx="187.2" cy="12" rx="2" ry="5.8" transform="rotate(7 187.2 12)" fill="var(--cad-rc-pink, currentColor)"/>',
        '<path d="M163 36C163 23.5 170 18 180 18C190 18 197 23.5 197 36Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<circle cx="174" cy="27" r="1.5" fill="var(--cad-rc-ink, currentColor)"/><circle cx="186" cy="27" r="1.5" fill="var(--cad-rc-ink, currentColor)"/>',
        '<ellipse cx="169.5" cy="30" rx="2.5" ry="1.4" fill="var(--cad-rc-pink, currentColor)" opacity="0.8"/>',
        '<ellipse cx="190.5" cy="30" rx="2.5" ry="1.4" fill="var(--cad-rc-pink, currentColor)" opacity="0.8"/>',
        '<path d="M178.5 29.2L180 30.4L181.5 29.2" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"/>',
        '<ellipse cx="168.5" cy="36" rx="4.2" ry="2.8" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '<ellipse cx="191.5" cy="36" rx="4.2" ry="2.8" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '</g>',
        // 4. Little chick (x=244, uses --cad-rc-butter for Day/Night harmony)
        '<g class="cad-rc-animal cad-rc-chick">',
        '<path d="M242 18C241 14 244 13 244 17C245.5 14 248 15 246 18" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M230 36C230 24.5 236 18.5 244 18.5C252 18.5 258 24.5 258 36Z" fill="var(--cad-rc-butter, var(--cad-rc-peach, currentColor))" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25"/>',
        '<circle cx="239" cy="27" r="1.45" fill="var(--cad-rc-ink, currentColor)"/><circle cx="249" cy="27" r="1.45" fill="var(--cad-rc-ink, currentColor)"/>',
        '<path d="M242 29.5L244 31.8L246 29.5Z" fill="var(--cad-rc-caramel, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="0.9" stroke-linejoin="round"/>',
        '<ellipse cx="233" cy="35.5" rx="3.8" ry="2.5" fill="var(--cad-rc-butter, var(--cad-rc-peach, currentColor))" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '<ellipse cx="255" cy="35.5" rx="3.8" ry="2.5" fill="var(--cad-rc-butter, var(--cad-rc-peach, currentColor))" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '</g>',
        // 5. Calico kitty (right, x=304)
        '<g class="cad-rc-animal cad-rc-calico">',
        '<path d="M288 24L291 12L300 19Z" fill="var(--cad-rc-caramel, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M320 24L317 12L308 19Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25" stroke-linejoin="round"/>',
        '<path d="M288 36C288 24 295 18 304 18C313 18 320 24 320 36Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25"/>',
        '<path d="M289 27C291 21 296 18.5 301 18.5C300 23 296 27 289 27Z" fill="var(--cad-rc-caramel, currentColor)" opacity="0.85"/>',
        '<path d="M297 27Q299 25 301 27M307 27Q309 25 311 27" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M301.5 30Q302.8 31.3 304 30Q305.2 31.3 306.5 30" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.05" stroke-linecap="round"/>',
        '<path d="M285 28.5H290M285 31H290M318 28.5H323M318 31H323" stroke="var(--cad-rc-ink, currentColor)" stroke-width="0.9" stroke-linecap="round"/>',
        '<ellipse cx="293" cy="36" rx="4" ry="2.7" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '<ellipse cx="315" cy="36" rx="4" ry="2.7" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '</g>',
        '</svg></div>',
    ].join(''),
    gothic: [
        // Crossed Spear-Arch + Crimson Faceted Diamond Star (viewBox="0 0 360 40")
        '<div class="cad-hud-crown cad-hud-crown-gothic" aria-hidden="true">',
        '<svg viewBox="0 0 360 40" width="360" height="40" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M12 24 H136 L160 12 L180 3 L200 12 L224 24 H348" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.35"/>',
        '<path d="M142 24 L180 6 L218 24" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" opacity="0.8"/>',
        '<path d="M150 9 L167 19 M210 9 L193 19" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.15" stroke-linecap="round"/>',
        '<path d="M180 4 L183.5 15 L195 19 L183.5 23 L180 36 L176.5 23 L165 19 L176.5 15 Z" fill="var(--cad-gt-wine)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.15" stroke-linejoin="round"/>',
        '<path d="M180 11 L182 17 L188 19 L182 21 L180 27 L178 21 L172 19 L178 17 Z" fill="var(--cad-gt-silver-hi, currentColor)" fill-opacity="0.32"/>',
        '<path d="M22 19 L23.8 22.8 L27.5 24 L23.8 25.2 L22 29 L20.2 25.2 L16.5 24 L20.2 22.8 Z M338 19 L339.8 22.8 L343.5 24 L339.8 25.2 L338 29 L336.2 25.2 L332.5 24 L336.2 22.8 Z" fill="var(--cad-gt-silver-hi, currentColor)"/>',
        '</svg></div>',
    ].join(''),
});

// Wide full-bleed header divider rules between header and Beat Bar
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
        '<svg viewBox="0 0 330 12" width="330" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M6 8 V4 H14 M324 8 V4 H316 M14 6 H148 M182 6 H316" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.15" stroke-linecap="square"/>',
        '<path d="M156 6 C159 2.5 164 2.5 165 6 C166 9.5 171 9.5 174 6" stroke="var(--cad-or-red, currentColor)" stroke-width="1.4" stroke-linecap="round"/>',
        '<circle cx="165" cy="6" r="1.8" fill="var(--cad-or-red, currentColor)"/>',
        '</svg></div>',
    ].join(''),
    romcom: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 260 12" width="260" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M6 6H114M146 6H254" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 4" stroke-linecap="round"/>',
        '<path d="M130 9.6C130 9.6 126.2 7.2 126.2 5C126.2 3.9 127.1 3 128.2 3C129 3 129.6 3.4 130 4C130.4 3.4 131 3 131.8 3C132.9 3 133.8 3.9 133.8 5C133.8 7.2 130 9.6 130 9.6Z" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.7"/>',
        '<circle cx="119" cy="6" r="1.2" fill="var(--cad-rc-peach, currentColor)"/><circle cx="141" cy="6" r="1.2" fill="var(--cad-rc-peach, currentColor)"/>',
        '</svg></div>',
    ].join(''),
    gothic: [
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 260 12" width="260" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M4 6H112M148 6H256" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.15"/>',
        '<path d="M4 6L12 3.5L10 6L12 8.5Z M256 6L248 3.5L250 6L248 8.5Z" fill="var(--cad-gt-silver-hi, currentColor)"/>',
        '<path d="M130 1V11M122 6H138M126 3L134 9M134 3L126 9" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.1"/>',
        '<circle cx="130" cy="6" r="2.2" stroke="var(--cad-gt-wine, currentColor)" stroke-width="1.1" fill="var(--cad-gt-wine, currentColor)" fill-opacity="0.35"/>',
        '</svg></div>',
    ].join(''),
});

// ─── Exact Verified Oriental Card Illustrations ───
const ORIENTAL_PLUM_BRANCH = [
    '<svg class="cad-card-art cad-or-plum" viewBox="0 0 120 70" fill="none" aria-hidden="true">',
    '<path d="M118 8 C102 10 94 22 76 30 C58 38 36 48 10 58 C28 53 54 44 74 36 C92 28 104 16 118 14 Z" fill="var(--cad-or-ink, currentColor)"/>',
    '<path d="M78 28 C66 20 52 14 34 8 C50 16 62 22 72 30 Z" fill="var(--cad-or-ink, currentColor)"/>',
    '<g fill="var(--cad-or-red, currentColor)">',
    '<circle cx="80" cy="24" r="4.2"/><circle cx="85" cy="28" r="4"/><circle cx="77" cy="31" r="4"/><circle cx="73" cy="26" r="3.8"/><circle cx="79" cy="20" r="3.6"/>',
    '<circle cx="50" cy="38" r="3.6"/><circle cx="54" cy="42" r="3.4"/><circle cx="47" cy="43" r="3.4"/><circle cx="45" cy="39" r="3.2"/>',
    '<circle cx="56" cy="16" r="3.4"/><circle cx="60" cy="19" r="3.2"/><circle cx="53" cy="20" r="3.2"/>',
    '<circle cx="30" cy="50" r="3"/><circle cx="96" cy="20" r="2.6"/>',
    '</g>',
    '<g fill="var(--cad-surface2)">',
    '<circle cx="79" cy="26" r="1.4"/><circle cx="50" cy="40" r="1.2"/><circle cx="56" cy="18" r="1.1"/>',
    '</g>',
    '</svg>',
].join('');

const ORIENTAL_PAGODA_WATERMARK = [
    '<svg class="cad-card-art cad-or-pagoda" viewBox="0 0 140 64" fill="none" aria-hidden="true">',
    '<path d="M0 64 Q36 38 78 52 T140 44 V64 Z" fill="var(--cad-or-mist, currentColor)"/>',
    '<path d="M96 48 H124 L119 42 H101 Z M99 40 H121 L117 35 H103 Z M102 33 H118 L114 28 H106 Z M109 22 L111 28 H109 Z" fill="var(--cad-or-jade, currentColor)"/>',
    '<rect x="103" y="48" width="14" height="10" fill="var(--cad-or-ink, currentColor)" fill-opacity="0.7"/>',
    '</svg>',
].join('');

const ORIENTAL_CLOUD_TR = [
    '<svg class="cad-card-art cad-or-cloud-tr" viewBox="0 0 96 34" fill="none" aria-hidden="true">',
    '<path d="M6 25 C22 25 30 14 44 14 C50 14 54 18 50 22 C47 24 42 22 44 19 C45 17 48 18 47 20 M44 14 C48 6 60 4 68 9 C74 6 84 9 86 17 C91 19 90 27 82 28 C74 29 66 24 58 26 C42 30 22 30 6 25 Z" fill="var(--cad-or-ink, currentColor)" fill-opacity="0.22" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.35" stroke-linecap="round"/>',
    '<path d="M72 19 C76 16 81 18 80 22 C79 25 75 24 76 21" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.25" stroke-linecap="round"/>',
    '</svg>',
].join('');

// ─── Exact Verified Romcom Mascots (Washi Tape handled via CSS ::before) ───
const ROMCOM_SLEEPING_CAT = [
    '<span class="cad-card-art cad-rc-mascot" aria-hidden="true">',
    '<svg viewBox="0 0 52 34" width="52" height="34" fill="none">',
    '<path d="M38 9C38 9 35 7 35 5.2C35 4.2 35.8 3.5 36.7 3.5C37.3 3.5 37.8 3.9 38 4.4C38.2 3.9 38.7 3.5 39.3 3.5C40.2 3.5 41 4.2 41 5.2C41 7 38 9 38 9Z" fill="var(--cad-rc-pink, currentColor)"/>',
    '<ellipse cx="26" cy="24" rx="17" ry="8.5" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15"/>',
    '<path d="M20 16.5C25 15 32 16 36 19.5C32 21.5 24 21 20 16.5Z" fill="var(--cad-rc-caramel, currentColor)" opacity="0.8"/>',
    '<path d="M14 20L15.5 13.5L20 17.5Z" fill="var(--cad-rc-caramel, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.1" stroke-linejoin="round"/>',
    '<path d="M24 18.5L25.5 13L29 17.5Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.1" stroke-linejoin="round"/>',
    '<path d="M16 23.5Q18 25 20 23.5M23 23.5Q25 25 27 23.5" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.1" stroke-linecap="round"/>',
    '<path d="M41 26C45 25 47 22 45 19" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
    '</svg></span>',
].join('');

const ROMCOM_PEEKING_BUNNY = [
    '<span class="cad-card-art cad-rc-mascot" aria-hidden="true">',
    '<svg viewBox="0 0 48 38" width="48" height="38" fill="none">',
    '<ellipse cx="18" cy="11" rx="3.6" ry="8.2" transform="rotate(-10 18 11)" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15"/>',
    '<ellipse cx="30" cy="11" rx="3.6" ry="8.2" transform="rotate(10 30 11)" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15"/>',
    '<ellipse cx="18.3" cy="11.5" rx="1.7" ry="4.8" transform="rotate(-10 18.3 11.5)" fill="var(--cad-rc-pink, currentColor)"/>',
    '<ellipse cx="29.7" cy="11.5" rx="1.7" ry="4.8" transform="rotate(10 29.7 11.5)" fill="var(--cad-rc-pink, currentColor)"/>',
    '<path d="M10 35C10 23 16 17.5 24 17.5C32 17.5 38 23 38 35Z" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15"/>',
    '<circle cx="19" cy="26" r="1.35" fill="var(--cad-rc-ink, currentColor)"/><circle cx="29" cy="26" r="1.35" fill="var(--cad-rc-ink, currentColor)"/>',
    '<ellipse cx="15.5" cy="29" rx="2.2" ry="1.2" fill="var(--cad-rc-pink, currentColor)" opacity="0.75"/>',
    '<ellipse cx="32.5" cy="29" rx="2.2" ry="1.2" fill="var(--cad-rc-pink, currentColor)" opacity="0.75"/>',
    '<circle cx="34.5" cy="16.5" r="2.2" fill="var(--cad-rc-pink, currentColor)"/><circle cx="37.5" cy="18.5" r="2" fill="var(--cad-rc-pink, currentColor)"/><circle cx="33.5" cy="19.5" r="2" fill="var(--cad-rc-pink, currentColor)"/>',
    '<circle cx="35" cy="18.2" r="1" fill="var(--cad-rc-peach, currentColor)"/>',
    '</svg></span>',
].join('');

// Exact Shima Enaga Snow Bird (นกอ้วนหิมะ) for rpg & custom cards
const ROMCOM_SHIMA_ENAGA = [
    '<svg class="cad-card-art cad-rc-mascot cad-rc-shima-enaga" width="44" height="40" viewBox="0 0 56 50" fill="none" aria-hidden="true">',
    '<path d="M36 37 L49 43 L46 47 L33 41 Z" fill="var(--cad-rc-ink, currentColor)"/>',
    '<path d="M10 21 C5 26 5 33 10 35 C12 31 13 25 12 20 Z" fill="var(--cad-rc-ink, currentColor)"/>',
    '<path d="M44 21 C49 26 49 33 44 35 C42 31 41 25 42 20 Z" fill="var(--cad-rc-ink, currentColor)"/>',
    '<path d="M10 28 C10 12 17 5 27 5 C37 5 44 12 44 28 C44 38 36 42 27 42 C18 42 10 38 10 28 Z" fill="var(--cad-rc-cream)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="2"/>',
    '<circle cx="20.5" cy="20" r="2" fill="var(--cad-rc-ink, currentColor)"/><circle cx="33.5" cy="20" r="2" fill="var(--cad-rc-ink, currentColor)"/>',
    '<path d="M24.5 21.5 L27 18.5 L29.5 21.5 Z" fill="var(--cad-rc-ink, currentColor)"/>',
    '<circle cx="15.5" cy="24" r="3.2" fill="var(--cad-rc-pink)" opacity="0.85"/><circle cx="38.5" cy="24" r="3.2" fill="var(--cad-rc-pink)" opacity="0.85"/>',
    '<path d="M23 28 V30 M27 28.5 V30.8 M31 28 V30" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.3" stroke-linecap="round"/>',
    '<path d="M22 42 V46 M22 45 L19 47 M22 45 L25 47 M32 42 V46 M32 45 L29 47 M32 45 L35 47" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.5" stroke-linecap="round"/>',
    '</svg>',
].join('');

// ─── Exact Verified Gothic Cathedral & Layered Botanical Rose SVGs ───
const GOTHIC_ROSARY = [
    '<svg class="cad-card-art cad-gt-rosary" viewBox="0 0 60 66" fill="none" aria-hidden="true">',
    '<path d="M4 2 Q22 24 44 10" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.1" stroke-dasharray="1.8 2.2" stroke-linecap="round"/>',
    '<path d="M28 15 V38" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.1" stroke-dasharray="1.6 2"/>',
    '<path d="M28 38 V55 M23 43 H33" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.45" stroke-linecap="round"/>',
    '<circle cx="28" cy="43" r="1.4" fill="var(--cad-gt-wine)"/>',
    '<path d="M12 24 L13.8 28.2 L18 30 L13.8 31.8 L12 36 L10.2 31.8 L6 30 L10.2 28.2 Z" fill="var(--cad-gt-silver, currentColor)" opacity="0.55"/>',
    '</svg>',
].join('');

const GOTHIC_ROSARY_SOFT = GOTHIC_ROSARY.replace('cad-gt-rosary"', 'cad-gt-rosary cad-gt-rosary-soft"');

const GOTHIC_WINDOW = [
    '<svg class="cad-card-art cad-gt-window" viewBox="0 0 100 160" fill="none" aria-hidden="true">',
    '<path d="M10 158 V70 C10 34 32 14 50 4 C68 14 90 34 90 70 V158" stroke="currentColor" stroke-width="2.2"/>',
    '<path d="M18 158 V72 C18 42 36 24 50 14 C64 24 82 42 82 72 V158" stroke="currentColor" stroke-width="1.3"/>',
    '<circle cx="50" cy="54" r="18" stroke="currentColor" stroke-width="1.5"/>',
    '<circle cx="50" cy="54" r="7" stroke="currentColor" stroke-width="1.2"/>',
    '<path d="M50 36 V72 M32 54 H68 M37 41 L63 67 M63 41 L37 67" stroke="currentColor" stroke-width="1.1"/>',
    '<path d="M36 158 V84 C36 74 44 68 50 64 C56 68 64 74 64 84 V158 M50 74 V158" stroke="currentColor" stroke-width="1.4"/>',
    '</svg>',
].join('');

const GOTHIC_ROSES_BL = [
    '<svg class="cad-card-art cad-gt-roses-bl" viewBox="0 0 92 60" fill="none" aria-hidden="true">',
    '<path d="M6 52 Q24 44 50 48 M12 52 Q16 32 10 16" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1" opacity="0.72"/>',
    '<path d="M12 31 C4 26 3 19 8 14 C13 18 16 25 12 31 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.9"/>',
    '<path d="M12 30 L8 17" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.7" opacity="0.65"/>',
    '<path d="M34 48 C40 41 48 40 54 45 C48 50 40 51 34 48 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.9"/>',
    '<path d="M36 47 L51 45" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.7" opacity="0.65"/>',
    '<path d="M5 42 C1 39 1 35 6 33 C9 36 9 40 5 42 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.85"/>',
    '<g transform="translate(23, 37)">',
    '<path d="M-2 -11 C-9 -13 -14 -7 -11 -1 C-14 4 -10 11 -3 10 C1 14 9 12 10 5 C15 2 14 -6 8 -9 C6 -14 1 -14 -2 -11 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1"/>',
    '<path d="M-9 -2 C-9 -8 -2 -11 3 -7 C-1 -6 -4 -3 -5 1 Z" fill="var(--cad-surface2)" fill-opacity="0.35" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M2 -8 C8 -8 11 -2 8 3 C7 -1 4 -4 0 -4 Z" fill="var(--cad-surface2)" fill-opacity="0.28" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M8 2 C8 8 2 11 -4 8 C0 7 4 5 5 1 Z" fill="var(--cad-surface2)" fill-opacity="0.25" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M-5 8 C-10 6 -11 0 -7 -4 C-7 1 -5 4 -1 5 Z" fill="var(--cad-surface2)" fill-opacity="0.3" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M-3 1 C-4 -3 0 -5 3 -3 C5 -1 4 3 0 3.5 C-2.5 3.5 -3 1 -1 -0.5 C0.5 -1.5 2 -0.5 1 1" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linecap="round"/>',
    '</g>',
    '<g transform="translate(45, 46) scale(0.68)">',
    '<path d="M-2 -11 C-9 -13 -14 -7 -11 -1 C-14 4 -10 11 -3 10 C1 14 9 12 10 5 C15 2 14 -6 8 -9 C6 -14 1 -14 -2 -11 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1.15"/>',
    '<path d="M-8 -2 C-8 -8 -1 -10 4 -6 M3 -7 C8 -6 10 0 6 4 M6 3 C4 9 -3 10 -7 5" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.1" stroke-linecap="round"/>',
    '<path d="M-2 1 C-3 -2 0 -4 2.5 -2 C4 0 2.5 3 0 2.5" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.1" stroke-linecap="round"/>',
    '</g>',
    '<path d="M60 47 L61.5 50 L64.5 51.5 L61.5 53 L60 56 L58.5 53 L55.5 51.5 L58.5 50 Z" fill="var(--cad-gt-silver-hi, currentColor)" opacity="0.8"/>',
    '</svg>',
].join('');

const GOTHIC_ROSES_BR = [
    '<svg class="cad-card-art cad-gt-roses-br" viewBox="0 0 80 56" fill="none" aria-hidden="true">',
    '<path d="M72 48 Q56 40 34 46 M66 49 Q62 30 69 16" stroke="var(--cad-gt-silver, currentColor)" stroke-width="1" opacity="0.72"/>',
    '<path d="M62 32 C66 25 72 22 76 26 C72 31 66 34 62 32 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.9"/>',
    '<path d="M63 31 L73 26" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.7" opacity="0.65"/>',
    '<path d="M44 45 C39 39 32 39 27 44 C33 48 39 48 44 45 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.9"/>',
    '<path d="M42 45 L30 44" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.7" opacity="0.65"/>',
    '<g transform="translate(55, 39) scale(0.92)">',
    '<path d="M-2 -11 C-9 -13 -14 -7 -11 -1 C-14 4 -10 11 -3 10 C1 14 9 12 10 5 C15 2 14 -6 8 -9 C6 -14 1 -14 -2 -11 Z" fill="var(--cad-gt-wine)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.05"/>',
    '<path d="M-9 -2 C-9 -8 -2 -11 3 -7 C-1 -6 -4 -3 -5 1 Z" fill="var(--cad-surface2)" fill-opacity="0.22" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M2 -8 C8 -8 11 -2 8 3 C7 -1 4 -4 0 -4 Z" fill="var(--cad-surface2)" fill-opacity="0.18" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M8 2 C8 8 2 11 -4 8 C0 7 4 5 5 1 Z" fill="var(--cad-surface2)" fill-opacity="0.18" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M-5 8 C-10 6 -11 0 -7 -4 C-7 1 -5 4 -1 5 Z" fill="var(--cad-surface2)" fill-opacity="0.2" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M-3 1 C-4 -3 0 -5 3 -3 C5 -1 4 3 0 3.5 C-2.5 3.5 -3 1 -1 -0.5 C0.5 -1.5 2 -0.5 1 1" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linecap="round"/>',
    '</g>',
    '<path d="M12 46 C15 41 21 41 23 44 C20 48 15 49 12 46 Z" fill="var(--cad-gt-wine)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.7"/>',
    '</svg>',
].join('');

const GOTHIC_ROSE_VIBE = [
    '<svg class="cad-card-art cad-gt-roses-br" viewBox="0 0 60 48" fill="none" aria-hidden="true">',
    '<path d="M54 42 Q40 36 22 40" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.95" opacity="0.68"/>',
    '<path d="M36 39 C31 34 25 34 21 38 C26 42 31 42 36 39 Z" fill="var(--cad-gt-rose-dark)" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.85"/>',
    '<g transform="translate(42, 32) scale(0.82)">',
    '<path d="M-2 -11 C-9 -13 -14 -7 -11 -1 C-14 4 -10 11 -3 10 C1 14 9 12 10 5 C15 2 14 -6 8 -9 C6 -14 1 -14 -2 -11 Z" fill="var(--cad-gt-wine)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="1.05"/>',
    '<path d="M-9 -2 C-9 -8 -2 -11 3 -7 C-1 -6 -4 -3 -5 1 Z" fill="var(--cad-surface2)" fill-opacity="0.22" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M2 -8 C8 -8 11 -2 8 3 C7 -1 4 -4 0 -4 Z" fill="var(--cad-surface2)" fill-opacity="0.18" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M8 2 C8 8 2 11 -4 8 C0 7 4 5 5 1 Z" fill="var(--cad-surface2)" fill-opacity="0.18" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M-5 8 C-10 6 -11 0 -7 -4 C-7 1 -5 4 -1 5 Z" fill="var(--cad-surface2)" fill-opacity="0.2" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linejoin="round"/>',
    '<path d="M-3 1 C-4 -3 0 -5 3 -3 C5 -1 4 3 0 3.5 C-2.5 3.5 -3 1 -1 -0.5 C0.5 -1.5 2 -0.5 1 1" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.95" stroke-linecap="round"/>',
    '</g>',
    '</svg>',
].join('');

// Sheet footer artwork rendered softly behind .cad-hud-meta
const SHEET_FOOTERS = Object.freeze({
    clean: '',
    fantasy: '',
    oriental: [
        '<div class="cad-hud-footer-art cad-hud-footer-oriental" aria-hidden="true">',
        '<svg viewBox="0 0 360 32" width="360" height="32" fill="none" preserveAspectRatio="none">',
        '<path d="M0 32V20C32 10 66 14 102 22C142 12 184 8 230 18C268 10 314 12 360 20V32H0Z" fill="var(--cad-or-mist, currentColor)" fill-opacity="0.34"/>',
        '<path d="M0 32V24C48 16 94 20 144 26C198 18 256 16 312 24L360 21V32H0Z" fill="var(--cad-or-jade, currentColor)" fill-opacity="0.18"/>',
        '<path d="M36 22C56 18 76 19 98 22M248 20C272 16 298 17 326 21" stroke="var(--cad-or-ink, currentColor)" stroke-width="0.9" stroke-linecap="round" opacity="0.45"/>',
        '</svg></div>',
    ].join(''),
    romcom: [
        '<div class="cad-hud-footer-art cad-hud-footer-romcom" aria-hidden="true">',
        '<svg viewBox="0 0 360 26" width="360" height="26" fill="none" preserveAspectRatio="none">',
        '<path d="M0 26V14Q22.5 6 45 14T90 14T135 14T180 14T225 14T270 14T315 14T360 14V26H0Z" fill="var(--cad-rc-pink, currentColor)" fill-opacity="0.24"/>',
        '<circle cx="46" cy="18" r="1.5" fill="var(--cad-rc-pink, currentColor)" opacity="0.7"/>',
        '<circle cx="180" cy="17" r="1.8" fill="var(--cad-rc-peach, currentColor)" opacity="0.8"/>',
        '<circle cx="314" cy="18" r="1.5" fill="var(--cad-rc-pink, currentColor)" opacity="0.7"/>',
        '</svg></div>',
    ].join(''),
    gothic: '',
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
 * Returns card-specific illustrated SVG art (pointer-events: none, edge-safe)
 * for `oriental`, `romcom`, and `gothic` module cards (`''` for `clean` / `fantasy`).
 */
export function getHudCardArtHtml(themeId, moduleId = 'scene') {
    const theme = sanitizeHudTheme(themeId);
    if (theme === 'oriental') {
        if (moduleId === 'scene') return ORIENTAL_PLUM_BRANCH + ORIENTAL_PAGODA_WATERMARK;
        return ORIENTAL_CLOUD_TR;
    }
    if (theme === 'romcom') {
        if (moduleId === 'scene') return ROMCOM_SLEEPING_CAT;
        if (moduleId === 'vibe') return ROMCOM_PEEKING_BUNNY;
        return ROMCOM_SHIMA_ENAGA;
    }
    if (theme === 'gothic') {
        if (moduleId === 'scene') return GOTHIC_ROSARY + GOTHIC_WINDOW + GOTHIC_ROSES_BL + GOTHIC_ROSES_BR;
        if (moduleId === 'vibe') return GOTHIC_ROSE_VIBE;
        return GOTHIC_ROSARY_SOFT;
    }
    return '';
}

/**
 * Returns a subtle diamond title divider rule for `gothic` cards (`''` for other themes).
 */
export function getHudTitleRuleHtml(themeId) {
    if (sanitizeHudTheme(themeId) !== 'gothic') return '';
    return '<div class="cad-gt-title-rule" aria-hidden="true"><svg viewBox="0 0 180 8" width="180" height="8" fill="none" preserveAspectRatio="xMidYMid meet"><path d="M4 4 H78 M102 4 H176" stroke="var(--cad-gt-silver, currentColor)" stroke-width="0.9" opacity="0.65"/><path d="M90 1 L94 4 L90 7 L86 4 Z" fill="var(--cad-gt-wine, currentColor)" stroke="var(--cad-gt-silver-hi, currentColor)" stroke-width="0.8"/></svg></div>';
}

/**
 * Returns subtle bottom sheet footer artwork rendered behind `.cad-hud-meta`
 * for `oriental` and `romcom` (`''` for other themes).
 */
export function getHudSheetFooterHtml(themeId) {
    return SHEET_FOOTERS[sanitizeHudTheme(themeId)] || '';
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
