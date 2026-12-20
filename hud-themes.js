/**
 * Cadence — Crafted HUD themes (pure module: zero DOM, zero SillyTavern imports).
 * Defines the 5 HUD visual themes, sanitizers, header emblems, sheet crowns,
 * header dividers, 4-corner inline SVG craft ornaments, card illustrations,
 * and sheet footers (100% offline, currentColor + CSS pigment vars).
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
        tagline: 'กระดาษสา เมฆมงคล ดอกเหมย และตราประทับสีชาด',
        icon: 'fa-scroll',
        emblemClass: 'cad-emblem-seal',
        sealText: '記',
    }),
    Object.freeze({
        id: 'romcom',
        label: 'สมุดรอมคอม',
        tagline: 'สมุดคาวาอี้แก๊งสัตว์น้อย โบว์ริบบิ้น และอุ้งเท้า',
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
        // Integrated traditional Chinese interlocking fretwork lattice corners (回纹, 26x26, flush to card border)
        cornerSpan('cad-orn-tl', 26,
            '<path d="M1 25V1H25" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M1 19H6V6H19V1" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M6 12H12V6" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M12 12V15H15V12" stroke="var(--cad-or-red, currentColor)" stroke-width="1" stroke-linecap="square" opacity="0.72"/>'),
        cornerSpan('cad-orn-tr', 26,
            '<path d="M25 25V1H1" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M25 19H20V6H7V1" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M20 12H14V6" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M14 12V15H11V12" stroke="var(--cad-or-red, currentColor)" stroke-width="1" stroke-linecap="square" opacity="0.72"/>'),
        cornerSpan('cad-orn-bl', 26,
            '<path d="M1 1V25H25" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M1 7H6V20H19V25" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M6 14H12V20" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M12 14V11H15V14" stroke="var(--cad-or-red, currentColor)" stroke-width="1" stroke-linecap="square" opacity="0.72"/>'),
        cornerSpan('cad-orn-br', 26,
            '<path d="M25 1V25H1" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>'
            + '<path d="M25 7H20V20H7V25" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M20 14H14V20" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>'
            + '<path d="M14 14V11H11V14" stroke="var(--cad-or-red, currentColor)" stroke-width="1" stroke-linecap="square" opacity="0.72"/>'),
    ].join(''),
    romcom: [
        // Kawaii sparkles + tiny paw print (肉球) outer corner accents (16x16)
        cornerSpan('cad-orn-tl', 16,
            '<path d="M7.5 2.5L8.6 6L12 7L8.6 8L7.5 11.5L6.4 8L3 7L6.4 6Z" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round"/>'
            + '<circle cx="12.5" cy="3.5" r="1.1" fill="var(--cad-rc-peach, currentColor)"/>'),
        cornerSpan('cad-orn-tr', 16,
            '<ellipse cx="8" cy="10.2" rx="3.1" ry="2.4" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.85"/>'
            + '<circle cx="4.5" cy="6.8" r="1.25" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'
            + '<circle cx="7" cy="5.2" r="1.25" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'
            + '<circle cx="9.8" cy="5.4" r="1.25" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'
            + '<circle cx="11.9" cy="7.2" r="1.15" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.8"/>'),
        cornerSpan('cad-orn-bl', 16,
            '<path d="M8 12.2C8 12.2 4 9.5 4 6.6C4 5.3 5 4.3 6.2 4.3C7 4.3 7.6 4.8 8 5.4C8.4 4.8 9 4.3 9.8 4.3C11 4.3 12 5.3 12 6.6C12 9.5 8 12.2 8 12.2Z" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round"/>'),
        cornerSpan('cad-orn-br', 16,
            '<path d="M8.5 3.5L9.5 6.5L12.5 7.5L9.5 8.5L8.5 11.5L7.5 8.5L4.5 7.5L7.5 6.5Z" fill="var(--cad-rc-peach, currentColor)" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round"/>'
            + '<circle cx="3.8" cy="12" r="1" fill="currentColor"/>'),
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
        cornerSpan('cad-orn-tl', 14, '<path d="M1 13V1H13M1 9H4.5V4.5H9V1" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>'),
        cornerSpan('cad-orn-tr', 14, '<path d="M13 13V1H1M13 9H9.5V4.5H5V1" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>'),
    ].join(''),
    romcom: [
        cornerSpan('cad-orn-tr', 14,
            '<ellipse cx="7" cy="9" rx="2.6" ry="2" fill="var(--cad-rc-pink, currentColor)" stroke="currentColor" stroke-width="0.85"/>'
            + '<circle cx="4.2" cy="6" r="1" fill="var(--cad-rc-pink, currentColor)"/>'
            + '<circle cx="6.2" cy="4.8" r="1" fill="var(--cad-rc-pink, currentColor)"/>'
            + '<circle cx="8.5" cy="5" r="1" fill="var(--cad-rc-pink, currentColor)"/>'
            + '<circle cx="10.2" cy="6.4" r="0.95" fill="var(--cad-rc-pink, currentColor)"/>'),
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
        // Authentic Chinese scroll crown: circular 团寿 medallion + interlocking 回 brackets + flowing 祥云 clouds + jade-bead vermilion tassels
        '<div class="cad-hud-crown cad-hud-crown-oriental" aria-hidden="true">',
        '<svg viewBox="0 0 360 36" width="360" height="36" fill="none" preserveAspectRatio="xMidYMid meet">',
        // Outer hanging jade-bead & vermilion silk tassel pendants (left & right)
        '<path d="M18 11V17" stroke="var(--cad-or-ink, currentColor)" stroke-width="1"/>',
        '<circle cx="18" cy="19" r="2.6" fill="var(--cad-or-jade, currentColor)" stroke="var(--cad-or-ink, currentColor)" stroke-width="0.9"/>',
        '<path d="M18 22V33M16.2 23L15.4 32M19.8 23L20.6 32" stroke="var(--cad-or-red, currentColor)" stroke-width="1.1" stroke-linecap="round"/>',
        '<path d="M342 11V17" stroke="var(--cad-or-ink, currentColor)" stroke-width="1"/>',
        '<circle cx="342" cy="19" r="2.6" fill="var(--cad-or-jade, currentColor)" stroke="var(--cad-or-ink, currentColor)" stroke-width="0.9"/>',
        '<path d="M342 22V33M340.2 23L339.4 32M343.8 23L344.6 32" stroke="var(--cad-or-red, currentColor)" stroke-width="1.1" stroke-linecap="round"/>',
        // Left flowing auspicious cloud scroll (祥云) with soft jade fill
        '<path d="M24 14C34 14 42 8 54 9C62 9.5 67 14 75 13C81 12 85 7 93 8C99 9 101 14 96 17C91 20 84 18 82 15C74 18 63 20 52 17C42 15 34 18 24 14Z" fill="var(--cad-or-jade, currentColor)" fill-opacity="0.22"/>',
        '<path d="M18 11H44C50 11 54 7 61 8C66 9 67 14 62 15C58 16 56 13 58 11" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M68 14C76 14 82 8 92 8C98 8 102 12 100 16C98 19 93 19 91 16C89 14 91 12 94 12.5" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M48 18C62 19 78 19 96 20" stroke="var(--cad-or-ink, currentColor)" stroke-width="0.85" stroke-linecap="round" opacity="0.65"/>',
        // Right flowing auspicious cloud scroll (mirrored 祥云)
        '<path d="M336 14C326 14 318 8 306 9C298 9.5 293 14 285 13C279 12 275 7 267 8C261 9 259 14 264 17C269 20 276 18 278 15C286 18 297 20 308 17C318 15 326 18 336 14Z" fill="var(--cad-or-jade, currentColor)" fill-opacity="0.22"/>',
        '<path d="M342 11H316C310 11 306 7 299 8C294 9 293 14 298 15C302 16 304 13 302 11" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M292 14C284 14 278 8 268 8C262 8 258 12 260 16C262 19 267 19 269 16C271 14 269 12 266 12.5" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M312 18C298 19 282 19 264 20" stroke="var(--cad-or-ink, currentColor)" stroke-width="0.85" stroke-linecap="round" opacity="0.65"/>',
        // Flanking interlocking key-scroll brackets (回)
        '<path d="M112 17H154M118 12H144V21H124V15H136" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>',
        '<path d="M248 17H206M242 12H216V21H236V15H224" stroke="currentColor" stroke-width="1.15" stroke-linecap="square"/>',
        // Center circular longevity/lattice medallion (团寿圆章)
        '<circle cx="180" cy="17" r="13.5" fill="var(--cad-surface, transparent)" stroke="currentColor" stroke-width="1.35"/>',
        '<circle cx="180" cy="17" r="10.2" stroke="currentColor" stroke-width="0.95"/>',
        '<path d="M174 11.5H186M174 22.5H186M180 8V26M171.5 17H188.5" stroke="currentColor" stroke-width="1"/>',
        '<rect x="176.2" y="13.2" width="7.6" height="7.6" stroke="var(--cad-or-red, currentColor)" stroke-width="1.1" fill="var(--cad-or-red, currentColor)" fill-opacity="0.14"/>',
        '<circle cx="180" cy="17" r="1.4" fill="var(--cad-or-red, currentColor)"/>',
        '</svg></div>',
    ].join(''),
    romcom: [
        // 5 Japanese-kawaii peeking animals (Shiba, White Kitty, Bunny, Little Chick, Calico Kitty) with paws resting on the top rim
        '<div class="cad-hud-crown cad-hud-crown-romcom" aria-hidden="true">',
        '<svg viewBox="0 0 360 44" width="360" height="44" fill="none" preserveAspectRatio="xMidYMid meet">',
        // Clean horizontal rim line
        '<path d="M12 36H348" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.3" stroke-linecap="round" opacity="0.55"/>',
        // Tiny scattered sparkles & paw accents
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
        // 4. Little chick (x=244)
        '<g class="cad-rc-animal cad-rc-chick">',
        '<path d="M242 18C241 14 244 13 244 17C245.5 14 248 15 246 18" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2" stroke-linecap="round"/>',
        '<path d="M230 36C230 24.5 236 18.5 244 18.5C252 18.5 258 24.5 258 36Z" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.25"/>',
        '<circle cx="239" cy="27" r="1.45" fill="var(--cad-rc-ink, currentColor)"/><circle cx="249" cy="27" r="1.45" fill="var(--cad-rc-ink, currentColor)"/>',
        '<path d="M242 29.5L244 31.8L246 29.5Z" fill="var(--cad-rc-caramel, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="0.9" stroke-linejoin="round"/>',
        '<ellipse cx="233" cy="35.5" rx="3.8" ry="2.5" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
        '<ellipse cx="255" cy="35.5" rx="3.8" ry="2.5" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.2"/>',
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
        // Refined double-ended brush-ink hairline with stepped Chinese bracket hooks and centered cloud-knot scroll
        '<div class="cad-hud-divider" aria-hidden="true">',
        '<svg viewBox="0 0 320 12" width="320" height="12" fill="none" preserveAspectRatio="xMidYMid meet">',
        '<path d="M6 9V6H12V3H18M314 9V6H308V3H302" stroke="currentColor" stroke-width="1.05" stroke-linecap="square"/>',
        '<path d="M18 6H140M180 6H302" stroke="currentColor" stroke-width="1.05"/>',
        '<path d="M140 6C146 6 149 2.5 154 3.5C157 4.2 158 7.8 160 6C162 4.2 163 7.8 166 8.5C171 9.5 174 6 180 6" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>',
        '<circle cx="160" cy="6" r="1.4" fill="var(--cad-or-red, currentColor)"/>',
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
        '<path d="M4 6H112M148 6H256" stroke="currentColor" stroke-width="1.15"/>',
        '<path d="M4 6L12 3.5L10 6L12 8.5Z M256 6L248 3.5L250 6L248 8.5Z" fill="currentColor"/>',
        '<path d="M130 1V11M122 6H138M126 3L134 9M134 3L126 9" stroke="currentColor" stroke-width="1.1"/>',
        '<circle cx="130" cy="6" r="2.2" stroke="currentColor" stroke-width="1" fill="none"/>',
        '</svg></div>',
    ].join(''),
});

// Card-specific illustrated art (edge-safe, pointer-events: none, 100% inline SVG)
const ORIENTAL_PLUM_BRANCH = [
    '<span class="cad-card-art cad-or-art-tr" aria-hidden="true">',
    '<svg viewBox="0 0 88 52" width="88" height="52" fill="none">',
    // Gnarled plum twig
    '<path d="M86 6C72 10 58 14 44 24C34 31 24 34 14 38M58 15C50 10 42 8 34 11M46 23C40 28 36 35 30 42" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.35" stroke-linecap="round"/>',
    // 5-petal vermilion plum blossoms & buds (红梅)
    '<g fill="var(--cad-or-red, currentColor)">',
    '<circle cx="44" cy="22" r="2.4"/><circle cx="48" cy="24" r="2.2"/><circle cx="46" cy="28" r="2.2"/><circle cx="42" cy="28" r="2.2"/><circle cx="40" cy="24" r="2.2"/>',
    '<circle cx="64" cy="11" r="2"/><circle cx="67.5" cy="12.5" r="1.9"/><circle cx="66" cy="16" r="1.9"/><circle cx="62.5" cy="16" r="1.9"/><circle cx="61" cy="12.5" r="1.9"/>',
    '<circle cx="29" cy="34" r="2"/><circle cx="32" cy="36" r="1.8"/><circle cx="30" cy="39" r="1.8"/><circle cx="27" cy="38" r="1.8"/>',
    '<circle cx="35" cy="11" r="1.8"/><circle cx="16" cy="37" r="1.6"/>',
    '</g>',
    '<circle cx="44" cy="25" r="1.2" fill="var(--cad-surface2, #f8f4ea)"/>',
    '<circle cx="64.5" cy="13.5" r="1" fill="var(--cad-surface2, #f8f4ea)"/>',
    '</svg></span>',
].join('');

const ORIENTAL_PAGODA_WATERMARK = [
    '<span class="cad-card-art cad-or-art-br" aria-hidden="true">',
    '<svg viewBox="0 0 112 54" width="112" height="54" fill="none">',
    // Misty ink-wash hills
    '<path d="M6 52C22 36 38 34 56 42C72 30 90 26 110 38V52H6Z" fill="var(--cad-or-mist, currentColor)" fill-opacity="0.45"/>',
    '<path d="M26 52C44 40 66 38 92 48L110 44V52H26Z" fill="var(--cad-or-jade, currentColor)" fill-opacity="0.28"/>',
    // Delicate Chinese pavilion / pagoda silhouette (山水楼阁)
    '<path d="M74 20L82 14L90 20H74ZM71 27L82 21L93 27H71ZM69 35L82 28L95 35H69Z" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.1" fill="var(--cad-or-ink, currentColor)" fill-opacity="0.22" stroke-linejoin="round"/>',
    '<path d="M76 20V39M88 20V39M82 10V14" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.1"/>',
    '</svg></span>',
].join('');

const ORIENTAL_CLOUD_TR = [
    '<span class="cad-card-art cad-or-art-tr" aria-hidden="true">',
    '<svg viewBox="0 0 76 32" width="76" height="32" fill="none">',
    '<path d="M10 18C18 18 24 10 34 11C42 12 46 18 56 16C62 15 66 10 72 12" stroke="var(--cad-or-ink, currentColor)" stroke-width="1.15" stroke-linecap="round"/>',
    '<path d="M24 22C34 22 42 18 54 20C60 21 65 20 70 18" stroke="var(--cad-or-jade, currentColor)" stroke-width="1.1" stroke-linecap="round" opacity="0.7"/>',
    '<path d="M28 15C31 11 36 11 38 14C39.5 16 37 18 35 16.5" stroke="var(--cad-or-ink, currentColor)" stroke-width="1" stroke-linecap="round"/>',
    '</svg></span>',
].join('');

const ORIENTAL_MIST_BR = [
    '<span class="cad-card-art cad-or-art-br" aria-hidden="true">',
    '<svg viewBox="0 0 96 36" width="96" height="36" fill="none">',
    '<path d="M8 34C26 22 44 22 64 28C76 22 86 20 94 24V34H8Z" fill="var(--cad-or-mist, currentColor)" fill-opacity="0.4"/>',
    '<path d="M28 24C38 20 50 22 60 20C68 18 76 14 86 16" stroke="var(--cad-or-jade, currentColor)" stroke-width="1" stroke-linecap="round" opacity="0.55"/>',
    '</svg></span>',
].join('');

const ROMCOM_RIBBON_BOW = [
    '<span class="cad-rc-bow" aria-hidden="true">',
    '<svg viewBox="0 0 46 20" width="46" height="20" fill="none">',
    '<path d="M20 11L12 18L16 18.5L21.5 12.5" fill="var(--cad-rc-pink, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.05" stroke-linejoin="round"/>',
    '<path d="M26 11L34 18L30 18.5L24.5 12.5" fill="var(--cad-rc-pink, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.05" stroke-linejoin="round"/>',
    '<path d="M22 9.5C16 4 6 4.5 6 9.8C6 14.5 15.5 14 22 10.5Z" fill="var(--cad-rc-pink, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15" stroke-linejoin="round"/>',
    '<path d="M24 9.5C30 4 40 4.5 40 9.8C40 14.5 30.5 14 24 10.5Z" fill="var(--cad-rc-pink, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15" stroke-linejoin="round"/>',
    '<circle cx="23" cy="10" r="3" fill="var(--cad-rc-cream, #fffdf9)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15"/>',
    '</svg></span>',
].join('');

const ROMCOM_SLEEPING_CAT = [
    '<span class="cad-card-art cad-rc-mascot" aria-hidden="true">',
    '<svg viewBox="0 0 52 34" width="52" height="34" fill="none">',
    // Tiny floating heart
    '<path d="M38 9C38 9 35 7 35 5.2C35 4.2 35.8 3.5 36.7 3.5C37.3 3.5 37.8 3.9 38 4.4C38.2 3.9 38.7 3.5 39.3 3.5C40.2 3.5 41 4.2 41 5.2C41 7 38 9 38 9Z" fill="var(--cad-rc-pink, currentColor)"/>',
    // Curled-up sleeping calico kitten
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
    // Tiny sakura blossom by ear
    '<circle cx="34.5" cy="16.5" r="2.2" fill="var(--cad-rc-pink, currentColor)"/><circle cx="37.5" cy="18.5" r="2" fill="var(--cad-rc-pink, currentColor)"/><circle cx="33.5" cy="19.5" r="2" fill="var(--cad-rc-pink, currentColor)"/>',
    '<circle cx="35" cy="18.2" r="1" fill="var(--cad-rc-peach, currentColor)"/>',
    '</svg></span>',
].join('');

const ROMCOM_HAPPY_CHICK = [
    '<span class="cad-card-art cad-rc-mascot" aria-hidden="true">',
    '<svg viewBox="0 0 46 36" width="46" height="36" fill="none">',
    '<path d="M35 6L36 9L39 10L36 11L35 14L34 11L31 10L34 9Z" fill="var(--cad-rc-pink, currentColor)"/>',
    '<path d="M21 12C20 8.5 23 8 23 11.5C24.5 9 27 10 25 12.5" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15" stroke-linecap="round"/>',
    '<ellipse cx="23" cy="23.5" rx="13" ry="10.5" fill="var(--cad-rc-peach, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15"/>',
    '<path d="M16.5 22Q18.2 20 20 22M26 22Q27.8 20 29.5 22" stroke="var(--cad-rc-ink, currentColor)" stroke-width="1.15" stroke-linecap="round"/>',
    '<path d="M21.2 24.5L23 26.8L24.8 24.5Z" fill="var(--cad-rc-caramel, currentColor)" stroke="var(--cad-rc-ink, currentColor)" stroke-width="0.9" stroke-linejoin="round"/>',
    '<ellipse cx="14.5" cy="25.5" rx="2.2" ry="1.2" fill="var(--cad-rc-pink, currentColor)" opacity="0.8"/>',
    '<ellipse cx="31.5" cy="25.5" rx="2.2" ry="1.2" fill="var(--cad-rc-pink, currentColor)" opacity="0.8"/>',
    '</svg></span>',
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
 * for `oriental` and `romcom` module cards (`''` for other themes).
 */
export function getHudCardArtHtml(themeId, moduleId = 'scene') {
    const theme = sanitizeHudTheme(themeId);
    if (theme === 'oriental') {
        if (moduleId === 'scene') return ORIENTAL_PLUM_BRANCH + ORIENTAL_PAGODA_WATERMARK;
        return ORIENTAL_CLOUD_TR + ORIENTAL_MIST_BR;
    }
    if (theme === 'romcom') {
        const mascot = moduleId === 'scene'
            ? ROMCOM_SLEEPING_CAT
            : moduleId === 'vibe'
                ? ROMCOM_PEEKING_BUNNY
                : ROMCOM_HAPPY_CHICK;
        return ROMCOM_RIBBON_BOW + mascot;
    }
    return '';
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
