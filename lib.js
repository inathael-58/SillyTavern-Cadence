/**
 * Cadence — pure state, model detection, 3-tier cascade, beat mode, and
 * Type A sentinel prompt composition (zero DOM, zero SillyTavern imports).
 */

import {
    SENTINEL_A,
    SENTINEL_C,
    SENTINEL_A_TOKENS,
    SENTINEL_C_TOKENS,
    CORE_PROMPT,
    EPISTEMIC_BOUNDARY_PROMPT,
    PHYSICAL_CONTINUITY_PROMPT,
    THINKING_HYGIENE_PROMPT,
    THINKING_ZONE_C_ANCHOR,
    IMPERSONATE_OVERRIDE_PROMPT,
    ANTI_CLINICAL_GUARD,
    DEEP_SCENE_CRAFT_PROMPT,
    STRATEGIC_INTIMACY_PROMPT,
    ADULT_COT_STEERING,
    MODEL_ADAPTERS,
    MODEL_VARIANT_ADAPTERS,
    MODEL_REASONING_TIERS,
    FLASH_TIER_PATCH,
    THAI_PROSE_GUARD,
    RAW_LANGUAGE_PROMPTS,
    STYLE_PROMPTS,
    RESISTANCE_PROMPTS,
    LENGTH_PROMPTS,
    POV_PROMPTS,
    BEAT_MODE_PROMPTS,
    LUST_CHOREOGRAPHY_BLOCK,
    buildLustCraftAnchor,
    buildWorldGroundingBlock,
    buildCourtRegisterBlock,
    sanitizeSpeechMatrix,
    MODEL_FAMILIES,
    PROVIDER_SAMPLING,
    VARIANT_SAMPLING,
    REASONING_EFFORT_OPTIONS,
    UNIVERSAL_PRESET_NAME,
    UNIVERSAL_PRESET_FILENAME,
    HUD_DISPLAY_REGEX_ID,
    CUE_HIDE_DISPLAY_REGEX_ID,
    CUE_STRIP_PROMPT_REGEX_ID,
    SCENE_CUE_USER_DISPLAY_REGEX_ID,
    REQUIRED_PRESET_REGEX_IDS,
    SCENE_CUE_PROMPT,
} from './prompts.js';
import {
    DEFAULT_HUD_ORDER,
    sanitizeHudOrder,
    sanitizeCustomFields,
    sanitizeCustomModules,
    resolveHudSchema,
    buildHudZoneAInstruction,
    buildHudZoneCReminder,
    stripHudFromPromptMessages,
    stripThinkingBlocks,
} from './hud.js';
import {
    DEFAULT_PACER_STATE,
    sanitizePacerState,
} from './pacer.js';
import {
    DEFAULT_HUD_THEME,
    HUD_THEMES,
    sanitizeHudTheme,
} from './hud-themes.js';
import {
    detectIntimacySignal,
} from './intimacy-detector.js';
import {
    stripFxLines,
    stripFxFromPromptMessages,
    FX1_HIDE_DISPLAY_REGEX_ID,
    FX1_STRIP_PROMPT_REGEX_ID,
    FX1_HIDE_DISPLAY_REGEX_SCRIPT,
    FX1_STRIP_PROMPT_REGEX_SCRIPT,
} from './immersive.js';

export { sanitizeSpeechMatrix };

export const VERSION = '0.5.29';
export const INHERIT = 'inherit';

/**
 * Toggle definitions — all option labels kept <= 18 Thai chars for iOS WebKit <select> safety.
 */
export const TOGGLE_DEFS = Object.freeze([
    {
        key: 'writingStyle',
        label: 'สไตล์การเขียน',
        hint: 'ผูกการจัดการอินเนอร์และระยะกล้องเล่าเรื่องเป็นชุดเดียว',
        options: [
            {
                value: 'card',
                label: 'ตามการ์ด',
                desc: 'ปล่อยให้จังหวะและระยะการเล่าไหลตามน้ำเสียงเดิมของการ์ดและ Lorebook โดยไม่ครอบสไตล์เพิ่ม',
            },
            {
                value: 'inner',
                label: 'อินเนอร์ลึก',
                desc: 'เกาะติดความคิด ความลังเล และความขัดแย้งในใจตัวละคร ซูมความรู้สึกผสานไปกับผัสสะรอบตัว',
            },
            {
                value: 'camera',
                label: 'กล้องนอก',
                desc: 'เล่าผ่านสายตาคนนอก เน้นสีหน้า ท่าทาง น้ำเสียง และจังหวะนิ่ง เก็บความคิดไว้ให้คนอ่านตีความเอง',
            },
            {
                value: 'crisp',
                label: 'นิ่งคม',
                desc: 'กระชับ ดิบ ตัดคำขยายฟุ่มเฟือย ใช้กริยาคมๆ บทสนทนาตรงเป้า และปล่อยความเงียบทำงานแทน',
            },
            {
                value: 'lightnovel',
                label: 'ไลท์โนเวล',
                desc: 'จังหวะไว อ่านลื่น บทสนทนาโต้ตอบคล่อง แทรกเสียงในใจและจังหวะอารมณ์ขันชัดแบบไลท์โนเวล',
            },
            {
                value: 'dialogue',
                label: 'บทสนทนาเด่น',
                desc: 'ให้คำพูดโต้ตอบขับเคลื่อนเรื่องเป็นหลัก บรรยายแทรกแค่จังหวะหายใจกับภาษากายโดยไม่ติดทรงมุกไลท์โนเวล',
            },
            {
                value: 'lyrical',
                label: 'ละเมียดละไม',
                desc: 'จังหวะช้าและอุ่น เน้นแสงเงา ฤดูกาล และบรรยากาศ ปล่อยให้อารมณ์ค่อยๆ ซึมผ่านรายละเอียดรอบตัว',
            },
            {
                value: 'wry',
                label: 'จิกกัดขำคม',
                desc: 'ผู้เล่าเรื่องช่างสังเกต มีอารมณ์ขันแห้งๆ จิกกัดความย้อนแย้งของตัวละครและโลกอย่างมีชั้นเชิงโดยไม่หลุดกรอบเรื่อง',
            },
            {
                value: 'epic',
                label: 'มหากาพย์',
                desc: 'สเกลกว้างตระการตา สลับภาพใหญ่ระดับสงครามหรืออวกาศกับต้นทุนทางกายและใจของคนตัวเล็ก เหมาะกับไฮแฟนตาซีและไซไฟ',
            },
            {
                value: 'action',
                label: 'แอ็กชันเดือด',
                desc: 'กริยาเรียงต่อจังหวะเร็ว ระยะพื้นที่และการปะทะชัดเจน เห็นแรงกระแทกและต้นทุนทางกายทุกท่วงท่า',
            },
            {
                value: 'gothic',
                label: 'หม่นกดดัน',
                desc: 'ปั้นความหวาดหวั่นจากสิ่งที่เกือบเห็นและเสียงที่มาก่อนภาพ ประโยคค่อยๆ บีบแคบแล้วหักสั้นตรงจุดพีค',
            },
            {
                value: 'court',
                label: 'เชือดเฉือนคม',
                desc: 'มารยาทคืออาวุธ หนึ่งประโยคแฝงนัยสองสามชั้น เน้นเกมอำนาจ การคุมเชิง และหน้ากากสังคมระหว่างบรรทัด',
            },
            {
                value: 'noir',
                label: 'นัวร์สืบสวน',
                desc: 'ขม เหนื่อยล้า ตรงไปตรงมา ประโยคสั้นกระแทกแบบสืบสวนเมืองมืด สะท้อนความเทาของคนและเมือง',
            },
            {
                value: 'wuxia',
                label: 'นิยายแปลจีน',
                desc: 'จังหวะประโยคคู่ขนานพริ้วคม มีน้ำหนักของศักดิ์ศรี บุญคุณ-ความแค้น และลำดับขั้นแบบสำนวนนิยายแปลจีน',
            },
            {
                value: 'folklore',
                label: 'นิทานโบราณ',
                desc: 'ลีลาเล่าเรื่องแบบมุขปาฐะ เรียบง่ายแต่ขลัง เน้นสัญลักษณ์ กฎของโลกอีกฝั่ง และพันธะสัญญาที่ต้องจ่ายราคา',
            },
            {
                value: 'melancholy',
                label: 'วรรณกรรมหม่น',
                desc: 'เศร้าละมุนในช่องว่างและความขาดหาย ปล่อยให้ข้าวของและกิจวัตรเดิมบอกเล่าความเจ็บปวดโดยไม่ประกาศตรงๆ',
            },
            {
                value: 'aware',
                label: 'โมโนโนะอาวาเระ',
                desc: 'ซาบซึ้งปนใจหายต่อสิ่งที่ไม่จีรัง ใช้ฤดูกาล แสงเงา และระยะห่างสะท้อนอารมณ์อย่างสงบงาม ไม่ฟูมฟาย',
            },
        ],
    },
    {
        key: 'resistance',
        label: 'แรงต้านตัวละคร',
        hint: 'กำหนดระดับการตั้งการ์ดหรือปะทะเมื่อถูกกดดัน (ค่าทั่วไปไม่บิดคาร์บอท)',
        options: [
            { value: 'card', label: 'ตามการ์ด' },
            { value: 'open', label: 'เปิดทางง่าย' },
            { value: 'prove', label: 'ต้องพิสูจน์' },
            { value: 'clash', label: 'ปะทะจริงจัง' },
        ],
    },
    {
        key: 'length',
        label: 'ความยาวต่อเทิร์น',
        hint: 'กระชับ 3–4 · นิยายมาตรฐาน 6–8 · จัดเต็ม 9–12 ย่อหน้าบรรยายจริง',
        options: [
            { value: 'flow', label: 'ตามจังหวะ' },
            { value: 'compact', label: 'กระชับ' },
            { value: 'novel', label: 'นิยายมาตรฐาน' },
            { value: 'full', label: 'จัดเต็ม' },
        ],
    },
    {
        key: 'pov',
        label: 'มุมมอง (POV)',
        hint: 'เปลี่ยนสรรพนามผู้เล่าเฉพาะบอทหรือแชทที่ต้องการ',
        options: [
            { value: 'card', label: 'ตามการ์ด' },
            { value: 'third', label: 'บุรุษที่ 3' },
            { value: 'second', label: 'บุรุษที่ 2' },
            { value: 'first', label: 'บุรุษที่ 1' },
        ],
    },
    {
        key: 'modelAdapter',
        label: 'Model Adapter',
        hint: 'อัตโนมัติจะตรวจชื่อโมเดลแล้วสลับก้อนจูน 20% พร้อม Flash-tier ให้อัตโนมัติ',
        options: [
            { value: 'auto', label: 'อัตโนมัติ' },
            { value: 'gemini', label: 'Gemini' },
            { value: 'claude', label: 'Claude' },
            { value: 'gpt', label: 'GPT' },
            { value: 'deepseek', label: 'DeepSeek' },
            { value: 'glm', label: 'GLM' },
            { value: 'off', label: 'ปิด' },
        ],
    },
    {
        key: 'thaiGuard',
        label: 'เกราะภาษาไทย',
        hint: 'อัตโนมัติ: Gemini/Claude ใช้เบา · GPT/DeepSeek/GLM ใช้เต็ม',
        options: [
            { value: 'auto', label: 'อัตโนมัติ' },
            { value: 'light', label: 'เบา' },
            { value: 'full', label: 'เต็ม' },
            { value: 'off', label: 'ปิด' },
        ],
    },
    {
        key: 'courtRegister',
        label: 'คุมภาษาชนชั้น',
        hint: 'รักษาคำเรียกและสรรพนามตามยศ เลือกตามโลกหรือระบุราชสำนัก ใช้ผังสรรพนามเมื่อเปิด',
        options: [
            { value: 'off', label: 'ปิด' },
            { value: 'auto', label: 'เปิด·ตามโลก' },
            { value: 'western', label: 'ตะวันตก' },
            { value: 'chinese', label: 'จีนโบราณ' },
            { value: 'japanese', label: 'ญี่ปุ่นโบราณ' },
            { value: 'thai', label: 'ไทยพีเรียด' },
        ],
    },
    {
        key: 'rawLanguage',
        label: 'ความดิบของภาษา',
        hint: 'ปลดเบรกความสุภาพของโมเดล เลือกระดับคำสบถ คำตรง และ Dirty Talk แยกรายบอทหรือรายแชทได้',
        options: [
            {
                value: 'card',
                label: 'ตามการ์ด',
                desc: 'ใช้ระดับความสุภาพและคำพูดตามการ์ดตัวละครและเกราะภาษาไทยเดิม (ฉาก Lust ยังคงใช้ภาษาสวยตามปกติ)',
            },
            {
                value: 'heated',
                label: 'หลุดตอนเดือด',
                desc: 'ปกติพูดตามคาร์ แต่เมื่อโกรธจัด ตกใจ จนมุม หรืออารมณ์พุ่ง จะหลุดกรอบสุภาพ สบถคำจริง หรือขึ้นกูมึง',
            },
            {
                value: 'intimate',
                label: 'แซ่บดิบ (ฉากเรท)',
                desc: 'ปกติคุมภาษาตามคาร์ แต่เมื่อเข้าฉากใกล้ชิดจะถอดคำอ้อมโลก ใช้คำตรงและ Dirty Talk หนักแน่นถึงอารมณ์',
            },
            {
                value: 'raw',
                label: 'ดิบทั้งเรื่อง',
                desc: 'ปลดเบรกความสุภาพทั้งบทพูดและเสียงในใจ ขึ้นกูมึง สบถคำจริง และใช้คำตรงกับ Dirty Talk ได้เต็มที่',
            },
            {
                value: 'unfiltered',
                label: 'ดิบสุดขีด 18+',
                desc: 'ปลดล็อกคลังคำไทยดิบ 18+ ไร้คำเลี่ยง ทั้งฉากปะทะปากจัด Dirty Talk สายข่ม/เหยียด และบทบรรยายถึงเนื้อถึงตัว',
            },
        ],
    },
    {
        key: 'antiRut',
        label: 'กันจังหวะซ้ำ',
        hint: 'สแกนโครงสร้าง 6 กฎฝั่ง JS (0 โทเค็น · พักอัตโนมัติเมื่อใช้ As you command)',
        options: [
            { value: 'on', label: 'เปิด' },
            { value: 'off', label: 'ปิด' },
        ],
    },
    {
        key: 'hudBundle',
        label: 'โมดูล HUD',
        hint: 'เลือกชุด <hud> แสดงในแผง HUD (หลบทางอัตโนมัติถ้าบอทมีเอนจินเอง)',
        options: [
            { value: 'off', label: 'ปิด' },
            { value: 'scene', label: 'ฉากทั่วไป' },
            { value: 'romance', label: 'โรแมนซ์' },
            { value: 'rpg', label: 'RPG' },
            { value: 'custom', label: 'กำหนดเอง' },
        ],
    },
    {
        key: 'adultFrame',
        label: 'เกราะฉากผู้ใหญ่',
        hint: 'กรอบนิยายผู้ใหญ่แบบร่วมมือใน Zone C กันโมเดลหลุด OOC',
        options: [
            { value: 'auto', label: 'อัตโนมัติ' },
            { value: 'on', label: 'เปิดตลอด' },
            { value: 'off', label: 'ปิด' },
        ],
    },
    {
        key: 'immersiveMode',
        label: 'ฉากโต้ตอบ',
        hint: 'พับเสียงในใจและสิ่งของจากข้อความเดิม เช่น ตั๋ว การแจ้งเตือน หลังภาพ และราชโองการ หรือให้บอทเสริมเสียงในใจบางเทิร์น',
        options: [
            {
                value: 'off',
                label: 'ปิด',
                desc: 'แสดงเนื้อเรื่องตามปกติ ถอดตัวควบคุมฉากโต้ตอบทั้งหมด',
            },
            {
                value: 'auto',
                label: 'อัตโนมัติ',
                desc: 'พับเฉพาะข้อความที่มีอยู่แล้วหลังบอทตอบจบ ไม่เพิ่มโทเค็น ระหว่างพิมพ์อาจเห็นต้นฉบับ',
            },
            {
                value: 'immersive',
                label: 'เพิ่มลูกเล่น',
                desc: 'ให้บอทเลือกเสริมเสียงในใจบางเทิร์น ใช้โทเค็นคำสั่งและคำตอบเพิ่ม ไม่มีการเรียก AI รอบพิเศษ',
            },
        ],
    },
    {
        key: 'hudTheme',
        label: 'ธีมหน้าต่าง HUD',
        hint: 'เลือกงานคราฟต์สำหรับหน้าต่าง HUD (ปรับสว่าง/มืดตามธีม ST อัตโนมัติ)',
        options: HUD_THEMES.map(t => ({ value: t.id, label: t.label, desc: t.tagline })),
    },
]);

export const TOGGLE_KEYS = Object.freeze(TOGGLE_DEFS.map(d => d.key));
export const RHYTHM_TOGGLE_KEYS = Object.freeze(TOGGLE_KEYS.filter(k => k !== 'hudTheme'));

export const EXPAND_LAYOUTS = Object.freeze(['bar', 'rail', 'pad']);
export const EXPAND_RANGES = Object.freeze({
    expandScale: Object.freeze({ min: 60, max: 130, step: 5, def: 100 }),
    expandIconSize: Object.freeze({ min: 14, max: 28, step: 1, def: 18 }),
    expandBlur: Object.freeze({ min: 0, max: 20, step: 2, def: 12 }),
    expandOpacity: Object.freeze({ min: 40, max: 100, step: 1, def: 65 }),
});

/** 5 Beat Modes shown on floating launcher and Quick Beat Bar. */
export const BEAT_MODES = Object.freeze([
    { id: 'auto', label: 'Auto', badge: '', title: 'เดินตามจังหวะเรื่องปกติ', icon: 'fa-wave-square', sticky: true },
    { id: 'hold', label: 'Hold', badge: 'Hold', title: 'แช่ฉากปัจจุบัน หยุดการปาอีเวนต์หรือข้ามเวลา', icon: 'fa-anchor', sticky: true },
    { id: 'ready', label: 'Ready', badge: 'Ready', title: 'ไฟเขียวปาอีเวนต์ในเทิร์นนี้ (ดีดกลับ Auto อัตโนมัติ)', icon: 'fa-bolt', sticky: false },
    { id: 'drive', label: 'Drive', badge: 'Drive', title: 'ชงแรงดึงดูดและจังหวะใกล้ชิดโดยยังเคารพแรงต้าน', icon: 'fa-heart', sticky: true },
    { id: 'lust', label: 'Lust', badge: 'Lust', title: 'เร่งความเข้มข้นทางกายแบบนิยายผู้ใหญ่', icon: 'fa-fire-flame-curved', sticky: true },
]);

/** 13 standard ST Card Tags recommended by Cadence (aligned with all 12 Memory Hub built-in modules + Slow-Burn). */
export const STANDARD_TAGS = Object.freeze([
    { name: 'Romance', th: 'โรแมนซ์', memHub: 'ความสัมพันธ์ / โรแมนซ์' },
    { name: 'Story', th: 'เนื้อเรื่อง', memHub: 'เนื้อเรื่อง / ดราม่า' },
    { name: 'Mystery', th: 'ปริศนา', memHub: 'ปริศนา / ความลับ' },
    { name: 'RPG', th: 'RPG', memHub: 'ระบบเกม / RPG' },
    { name: 'Politics', th: 'การเมือง', memHub: 'โลก / การเมือง / ฝ่าย' },
    { name: 'Slice of Life', th: 'ชีวิตประจำวัน', memHub: 'ชีวิตประจำวัน' },
    { name: 'Horror', th: 'สยองขวัญ', memHub: 'เอาชีวิตรอด / สยองขวัญ' },
    { name: 'Ensemble', th: 'หลายตัวละคร', memHub: 'หลายตัวละคร' },
    { name: 'Time', th: 'เวลาในเรื่อง', memHub: 'เวลาในเรื่อง' },
    { name: 'Status', th: 'แผงสเตตัส', memHub: 'แผงสเตตัส / ค่าความชอบ' },
    { name: 'Mindgames', th: 'จิตวิทยา', memHub: 'จิตวิทยา / อำนาจต่อรอง' },
    { name: 'Cultivation', th: 'บำเพ็ญเพียร', memHub: 'บำเพ็ญเพียร / พลังวิเศษ' },
    { name: 'Slow-Burn', th: 'ค่อยเป็นค่อยไป', memHub: '' },
]);

/**
 * Unions SillyTavern install tags (tagMap[avatar]) with embedded card tags (char.tags, char.data.tags),
 * deduplicated case-insensitively while preserving first-seen casing.
 */
export function collectBotTagNames({ tagMap = null, tags = null, char = null } = {}) {
    if (!char?.avatar) return [];
    const allTags = Array.isArray(tags) ? tags : [];
    const ids = Array.isArray(tagMap?.[char.avatar]) ? tagMap[char.avatar] : [];
    const fromMap = ids
        .map(id => allTags.find(t => t?.id === id)?.name)
        .filter(Boolean);
    const fromCard = [
        ...(Array.isArray(char.tags) ? char.tags : []),
        ...(Array.isArray(char.data?.tags) ? char.data.tags : []),
    ].filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const raw of [...fromMap, ...fromCard]) {
        const name = String(raw).trim();
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        out.push(name);
    }
    return out;
}

export const DEFAULT_GLOBAL_TOGGLES = Object.freeze({
    writingStyle: 'card',
    resistance: 'card',
    length: 'novel',
    pov: 'card',
    modelAdapter: 'auto',
    thaiGuard: 'auto',
    courtRegister: 'off',
    rawLanguage: 'card',
    antiRut: 'on',
    hudBundle: 'off',
    adultFrame: 'auto',
    immersiveMode: 'off',
    hudTheme: DEFAULT_HUD_THEME,
});

export const DEFAULT_GROUNDING = Object.freeze({
    theme_tone: '',
    period_era: '',
    setting: '',
    logic_boundaries: '',
});

export const DEFAULT_WORLD_FABRIC = Object.freeze({
    card_kind: 'character', // 'character' | 'world'
    social_strata: '',
    culture_naming: '',
    protagonist_hooks: '',
});

export const DEFAULT_OPPOSITION = Object.freeze({
    kind: 'person',     // person | faction | situation
    depth: 'surface',   // surface | active | hidden
    zone_a_text: '',    // public shell (or faint atmosphere in hidden mode)
    ouroboros_seed_en: '', // hidden agenda/arc for Ouroboros or Auto-Pacer
    blindSealed: false, // blind surprise mode hides secret text in UI until unsealed
});

export const DEFAULT_HUD_CUSTOM = Object.freeze({
    modules: { scene: true, vibe: false, rpg: false, custom: false, cad_cue: false },
    order: [...DEFAULT_HUD_ORDER],
    fields: [],
});

export const DEFAULTS = Object.freeze({
    enabled: true,
    thinkingHygiene: true,
    autoSampling: true,
    adaptiveReasoning: true,
    oocGuard: true,
    autoRetryOoc: false,
    freshSwipe: true,
    autoPacer: true,
    autoChoreography: true,
    cueDefaultExpanded: false,   // false = collapsed by default (anti-spoiler), true = auto-expand
    cueTapMode: 'insert',        // 'insert' = insert into #send_textarea (default), 'send' = send immediately
    launcher: true,
    launcherMode: 'compact',
    expandLayout: 'bar',
    expandScale: EXPAND_RANGES.expandScale.def,
    expandIconSize: EXPAND_RANGES.expandIconSize.def,
    expandShowLabels: true,
    expandChatOnly: true,
    expandTheme: DEFAULT_HUD_THEME,
    expandBlur: EXPAND_RANGES.expandBlur.def,
    expandOpacity: EXPAND_RANGES.expandOpacity.def,
    expandPositions: {},
    launcherSize: 44,            // integer 28..64 (px)
    launcherShape: 'circle',     // 'circle' | 'squircle' | 'pill' | 'drop' | 'edge-tab' | 'rail'
    launcherSurface: 'frosted',  // 'frosted' | 'matte' | 'ghost' | 'medallion'
    launcherOpacity: 88,         // integer 20..100 (%)
    launcherIdleDim: true,       // boolean: dim after 4s idle
    launcherBadge: 'dot',        // 'dot' | 'label' | 'none'
    launcherIcon: 'beat',        // 'beat' | 'wave' | 'feather' | 'bookmark' | 'compass' | 'music' | 'sliders'
    launcherIconScale: 100,      // integer 50..150 (%)
    launcherColorMode: 'auto',   // 'auto' | 'custom'
    launcherBgColor: '',         // CSS hex color when custom (e.g. '#222026'), '' when auto
    launcherFgColor: '',         // CSS hex color when custom, '' when auto
    launcherPos: { x: 1, y: 0.48, edge: 'right' },
    lastTab: 'rhythm',
    preflightProfile: 'main',
    oppositionProfile: 'main',
    translateProfile: 'main',
    scanScope: 'core',
    scanCharLimit: 24000,
    global: { ...DEFAULT_GLOBAL_TOGGLES },
    modelSampling: {}, // optional per-family overrides: { gemini: { temperature, top_p, min_p, max_tokens, reasoning_effort }, ... }
    hudCustom: { modules: { scene: true, vibe: false, rpg: false, cad_cue: false }, fields: [] },
    bots: {}, // keyed by botKey (avatar or group id): { toggles, grounding, opposition, hudCustom, hudForceEnable }
});

/**
 * Detects model family and Flash/Mini/Lite sub-tier from any model ID string
 * (ignores provider prefixes like `google/`, `anthropic/`, `openrouter/deepseek/`, etc.).
 * @param {string} modelName
 * @returns {{ raw: string, family: 'gemini'|'claude'|'gpt'|'deepseek'|'glm'|null, isFlash: boolean, defaultThaiGuard: 'light'|'full' }}
 */
export function detectModelProfile(modelName) {
    const raw = String(modelName ?? '').trim();
    if (!raw) {
        return { raw: '', family: null, variant: null, isFlash: false, defaultThaiGuard: 'light' };
    }

    // Strip provider prefixes (keep last path segment for clean family matching,
    // while still checking full string as fallback for names like `google/gemini-...`).
    const tail = raw.includes('/') ? raw.split('/').pop() : raw;
    const target = tail || raw;

    let family = null;
    if (/gemini/i.test(target) || /gemini/i.test(raw)) family = 'gemini';
    else if (/claude|opus|sonnet/i.test(target) || /claude|opus|sonnet/i.test(raw)) family = 'claude';
    else if (/\bgpt[-_]?|o[345]\b/i.test(target) || /\bgpt[-_]?|o[345]\b/i.test(raw)) family = 'gpt';
    else if (/deepseek/i.test(target) || /deepseek/i.test(raw)) family = 'deepseek';
    else if (/\bglm[-_]?|chatglm/i.test(target) || /\bglm[-_]?|chatglm/i.test(raw)) family = 'glm';

    const isHelium = /(?:^|[^a-z])helium(?:$|[^a-z])/i.test(target)
        || /(?:^|[^a-z])helium(?:$|[^a-z])/i.test(raw);
    const variant = family === 'gemini' && isHelium ? 'helium' : null;

    // Require non-letter boundaries so "gemini" never false-matches "mini".
    const isFlash = /(?:^|[^a-z])(flash|mini|lite)(?:$|[^a-z])/i.test(target);
    const defaultThaiGuard = family ? MODEL_ADAPTERS[family].defaultThaiGuard : 'light';

    return { raw, family, variant, isFlash, defaultThaiGuard };
}

/** Validates a toggle option value for a given key (optionally allowing 'inherit'). */
export function isValidToggleValue(key, value, { allowInherit = false } = {}) {
    if (allowInherit && value === INHERIT) return true;
    const def = TOGGLE_DEFS.find(d => d.key === key);
    if (!def) return false;
    return def.options.some(o => o.value === value);
}

/** Returns the descriptive hint text for a toggle option, if defined. */
export function getToggleOptionDesc(key, value) {
    const def = TOGGLE_DEFS.find(d => d.key === key);
    const opt = def?.options?.find(o => o.value === value);
    return opt?.desc || '';
}

/**
 * Resolves the toggle value displayed for the active editor scope without letting
 * a narrower override (e.g. chat) mask the description while editing bot/global.
 */
export function resolveScopeDisplayValue(key, { scope = 'chat', globalToggles, botToggles, chatToggles } = {}) {
    const gVal = globalToggles?.[key];
    if (scope === 'global') return gVal;

    const bVal = botToggles?.[key];
    const hasBot = bVal != null && bVal !== '' && bVal !== INHERIT;
    if (scope === 'bot') return hasBot ? bVal : gVal;

    const cVal = chatToggles?.[key];
    const hasChat = cVal != null && cVal !== '' && cVal !== INHERIT;
    if (hasChat) return cVal;
    return hasBot ? bVal : gVal;
}

/**
 * Resolves the inherited value coming from the parent scope of `scope`:
 * - `scope === 'bot'`  -> returns global value (never masked by chat override)
 * - `scope === 'chat'` -> returns explicit bot value if set, otherwise global value
 * - `scope === 'global'` -> returns undefined (global has no parent tier)
 */
export function resolveParentScopeValue(key, { scope = 'chat', globalToggles, botToggles } = {}) {
    const gVal = globalToggles?.[key];
    if (scope === 'global') return undefined;
    if (scope === 'bot') return gVal;

    const bVal = botToggles?.[key];
    const hasBot = bVal != null && bVal !== '' && bVal !== INHERIT;
    return hasBot ? bVal : gVal;
}

/** Sanitizes a toggle layer (global has no 'inherit'; bot/chat default to 'inherit'). */
export function sanitizeToggleLayer(raw, { isGlobal = false } = {}) {
    const out = {};
    const src = raw && typeof raw === 'object' ? raw : {};
    for (const key of TOGGLE_KEYS) {
        const val = src[key];
        if (isValidToggleValue(key, val, { allowInherit: !isGlobal })) {
            out[key] = val;
        } else {
            out[key] = isGlobal ? DEFAULT_GLOBAL_TOGGLES[key] : INHERIT;
        }
    }
    return out;
}

export function sanitizeGrounding(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        theme_tone: String(src.theme_tone ?? ''),
        period_era: String(src.period_era ?? ''),
        setting: String(src.setting ?? ''),
        logic_boundaries: String(src.logic_boundaries ?? ''),
    };
}

export function sanitizeWorldFabric(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        card_kind: src.card_kind === 'world' ? 'world' : 'character',
        social_strata: String(src.social_strata ?? ''),
        culture_naming: String(src.culture_naming ?? ''),
        protagonist_hooks: String(src.protagonist_hooks ?? ''),
    };
}

export function sanitizeOpposition(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const kind = ['person', 'faction', 'situation'].includes(src.kind) ? src.kind : 'person';
    const depth = ['surface', 'active', 'hidden'].includes(src.depth) ? src.depth : 'surface';
    return {
        kind,
        depth,
        zone_a_text: String(src.zone_a_text ?? ''),
        ouroboros_seed_en: String(src.ouroboros_seed_en ?? ''),
        blindSealed: depth !== 'surface' && Boolean(src.blindSealed),
    };
}

export function sanitizeHudCustom(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const fields = sanitizeCustomFields(src.fields);
    const rawMods = sanitizeCustomModules(src.modules);
    const customOn = rawMods.custom === undefined ? fields.length > 0 : Boolean(rawMods.custom);
    return {
        modules: {
            scene: Boolean(rawMods.scene),
            vibe: Boolean(rawMods.vibe),
            rpg: Boolean(rawMods.rpg),
            custom: customOn,
            cad_cue: Boolean(rawMods.cad_cue),
        },
        order: sanitizeHudOrder(src.order),
        fields,
    };
}

export function sanitizeBotEntry(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        toggles: sanitizeToggleLayer(src.toggles, { isGlobal: false }),
        grounding: sanitizeGrounding(src.grounding),
        worldFabric: sanitizeWorldFabric(src.worldFabric),
        speechMatrix: sanitizeSpeechMatrix(src.speechMatrix),
        opposition: sanitizeOpposition(src.opposition),
        hudCustom: src.hudCustom ? sanitizeHudCustom(src.hudCustom) : null,
        hudForceEnable: Boolean(src.hudForceEnable),
    };
}

export function sanitizeGreetingBackups(raw) {
    const backups = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return backups;
    for (const [key, entry] of Object.entries(raw)) {
        if (!/^(0|[1-9][0-9]*)$/.test(key) || !Number.isSafeInteger(Number(key))) continue;
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const { original, appliedHash, profileLabel, translatedAt, translated } = entry;
        if (typeof original !== 'string' || typeof appliedHash !== 'string' || !/^[0-9a-f]{8}$/.test(appliedHash)) continue;
        if (typeof profileLabel !== 'string' || !Number.isSafeInteger(translatedAt) || translatedAt < 0) continue;
        backups[key] = { original, appliedHash, profileLabel, translatedAt };
        if (typeof translated === 'string') backups[key].translated = translated;
    }
    return backups;
}

export function sanitizeChatMeta(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const validBeat = BEAT_MODES.some(m => m.id === src.beatMode) ? src.beatMode : 'auto';
    const cooldowns = {};
    if (src.antiRutCooldowns && typeof src.antiRutCooldowns === 'object') {
        for (const [k, v] of Object.entries(src.antiRutCooldowns)) {
            if (Number.isFinite(Number(v))) cooldowns[k] = Number(v);
        }
    }
    return {
        ...src,
        beatMode: validBeat,
        deepThinkNext: Boolean(src.deepThinkNext),
        toggles: sanitizeToggleLayer(src.toggles, { isGlobal: false }),
        grounding: src.grounding ? sanitizeGrounding(src.grounding) : null,
        worldFabric: src.worldFabric ? sanitizeWorldFabric(src.worldFabric) : null,
        speechMatrix: sanitizeSpeechMatrix(src.speechMatrix) || null,
        opposition: src.opposition ? sanitizeOpposition(src.opposition) : null,
        hudCustom: src.hudCustom ? sanitizeHudCustom(src.hudCustom) : null,
        hudForceEnable: typeof src.hudForceEnable === 'boolean' ? src.hudForceEnable : null,
        greetingBackups: sanitizeGreetingBackups(src.greetingBackups),
        antiRutCooldowns: cooldowns,
        pacer: sanitizePacerState(src.pacer || DEFAULT_PACER_STATE),
    };
}

const VALID_EFFORTS = new Set(REASONING_EFFORT_OPTIONS.map(o => o.value));

export function sanitizeModelSamplingOverrides(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const fam of MODEL_FAMILIES) {
        const entry = raw[fam];
        if (!entry || typeof entry !== 'object') continue;
        const clean = {};
        if (entry.temperature !== '' && entry.temperature != null && Number.isFinite(Number(entry.temperature))) {
            clean.temperature = Math.min(2, Math.max(0, Number(entry.temperature)));
        }
        if (entry.top_p !== '' && entry.top_p != null && Number.isFinite(Number(entry.top_p))) {
            clean.top_p = Math.min(1, Math.max(0, Number(entry.top_p)));
        }
        if (entry.min_p !== '' && entry.min_p != null && Number.isFinite(Number(entry.min_p))) {
            clean.min_p = Math.min(1, Math.max(0, Number(entry.min_p)));
        }
        if (entry.max_tokens !== '' && entry.max_tokens != null && Number.isFinite(Number(entry.max_tokens))) {
            clean.max_tokens = Math.min(65536, Math.max(3072, Math.round(Number(entry.max_tokens))));
        }
        if (typeof entry.reasoning_effort === 'string' && VALID_EFFORTS.has(entry.reasoning_effort)) {
            clean.reasoning_effort = entry.reasoning_effort;
        }
        if (Object.keys(clean).length) out[fam] = clean;
    }
    return out;
}

const VALID_LAUNCHER_SHAPES = new Set(['circle', 'squircle', 'pill', 'drop', 'edge-tab', 'rail']);
const VALID_LAUNCHER_SURFACES = new Set(['frosted', 'matte', 'ghost', 'medallion']);
const VALID_LAUNCHER_BADGES = new Set(['dot', 'label', 'none']);
const VALID_LAUNCHER_ICONS = new Set(['beat', 'wave', 'feather', 'bookmark', 'compass', 'music', 'sliders']);
const HEX_COLOR_RE = /^(?:#[0-9a-f]{3}|#[0-9a-f]{6})$/i;

function sanitizeHexColor(v) {
    const s = String(v ?? '').trim();
    return HEX_COLOR_RE.test(s) ? s : '';
}

function sanitizeLauncherShape(raw) {
    const s = String(raw ?? '').trim();
    if (s === 'rounded' || s === 'square') return 'squircle';
    return VALID_LAUNCHER_SHAPES.has(s) ? s : DEFAULTS.launcherShape;
}

export function sanitizeExpandNumber(value, { min, max, step, def }) {
    const num = typeof value === 'number' || (typeof value === 'string' && value.trim())
        ? Number(value) : NaN;
    return Number.isFinite(num) ? Math.min(max, Math.max(min, Math.round(num / step) * step)) : def;
}

function sanitizeExpandPositions(raw) {
    const positions = {};
    for (const layout of EXPAND_LAYOUTS) {
        const pos = raw?.[layout];
        if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue;
        positions[layout] = {
            x: Math.min(1, Math.max(0, pos.x)),
            y: Math.min(1, Math.max(0, pos.y)),
        };
    }
    return positions;
}

export function sanitizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const bots = {};
    if (src.bots && typeof src.bots === 'object') {
        for (const [k, v] of Object.entries(src.bots)) {
            if (k) bots[k] = sanitizeBotEntry(v);
        }
    }
    const pos = src.launcherPos && typeof src.launcherPos === 'object'
        ? {
            x: Number.isFinite(Number(src.launcherPos.x)) ? Number(src.launcherPos.x) : DEFAULTS.launcherPos.x,
            y: Number.isFinite(Number(src.launcherPos.y)) ? Number(src.launcherPos.y) : DEFAULTS.launcherPos.y,
            edge: ['left', 'right', 'top', 'bottom', 'free'].includes(src.launcherPos.edge) ? src.launcherPos.edge : 'right',
        }
        : { ...DEFAULTS.launcherPos };

    const rawSize = src.launcherSize != null && src.launcherSize !== '' ? Number(src.launcherSize) : NaN;
    const rawOpacity = src.launcherOpacity != null && src.launcherOpacity !== '' ? Number(src.launcherOpacity) : NaN;
    const rawIconScale = src.launcherIconScale != null && src.launcherIconScale !== '' ? Number(src.launcherIconScale) : NaN;
    const scanLimitNum = Number(src.scanCharLimit);
    return {
        enabled: src.enabled !== false,
        thinkingHygiene: src.thinkingHygiene !== false,
        autoSampling: src.autoSampling !== false,
        adaptiveReasoning: src.adaptiveReasoning !== false,
        oocGuard: src.oocGuard !== false,
        autoRetryOoc: Boolean(src.autoRetryOoc),
        freshSwipe: src.freshSwipe !== false,
        autoPacer: src.autoPacer !== false,
        autoChoreography: src.autoChoreography !== false,
        cueDefaultExpanded: Boolean(src.cueDefaultExpanded),
        cueTapMode: src.cueTapMode === 'send' ? 'send' : 'insert',
        launcher: src.launcher !== false,
        launcherMode: src.launcherMode === 'expand' ? 'expand' : DEFAULTS.launcherMode,
        expandLayout: EXPAND_LAYOUTS.includes(src.expandLayout) ? src.expandLayout : DEFAULTS.expandLayout,
        expandScale: sanitizeExpandNumber(src.expandScale, EXPAND_RANGES.expandScale),
        expandIconSize: sanitizeExpandNumber(src.expandIconSize, EXPAND_RANGES.expandIconSize),
        expandShowLabels: src.expandShowLabels !== false,
        expandChatOnly: src.expandChatOnly !== false,
        expandTheme: sanitizeHudTheme(src.expandTheme),
        expandBlur: sanitizeExpandNumber(src.expandBlur, EXPAND_RANGES.expandBlur),
        expandOpacity: sanitizeExpandNumber(src.expandOpacity, EXPAND_RANGES.expandOpacity),
        expandPositions: sanitizeExpandPositions(src.expandPositions),
        launcherSize: Number.isFinite(rawSize) ? Math.min(64, Math.max(28, Math.round(rawSize))) : DEFAULTS.launcherSize,
        launcherShape: sanitizeLauncherShape(src.launcherShape),
        launcherSurface: VALID_LAUNCHER_SURFACES.has(src.launcherSurface) ? src.launcherSurface : DEFAULTS.launcherSurface,
        launcherOpacity: Number.isFinite(rawOpacity) ? Math.min(100, Math.max(20, Math.round(rawOpacity))) : DEFAULTS.launcherOpacity,
        launcherIdleDim: src.launcherIdleDim !== false,
        launcherBadge: VALID_LAUNCHER_BADGES.has(src.launcherBadge) ? src.launcherBadge : DEFAULTS.launcherBadge,
        launcherIcon: VALID_LAUNCHER_ICONS.has(src.launcherIcon) ? src.launcherIcon : DEFAULTS.launcherIcon,
        launcherIconScale: Number.isFinite(rawIconScale) ? Math.min(150, Math.max(50, Math.round(rawIconScale))) : DEFAULTS.launcherIconScale,
        launcherColorMode: src.launcherColorMode === 'custom' ? 'custom' : 'auto',
        launcherBgColor: sanitizeHexColor(src.launcherBgColor),
        launcherFgColor: sanitizeHexColor(src.launcherFgColor),
        launcherPos: pos,
        lastTab: ['rhythm', 'world', 'hud'].includes(src.lastTab) ? src.lastTab : 'rhythm',
        preflightProfile: String(src.preflightProfile || 'main'),
        oppositionProfile: String(src.oppositionProfile || 'main'),
        translateProfile: String(src.translateProfile || 'main'),
        scanScope: ['core', 'full', 'custom'].includes(src.scanScope) ? src.scanScope : 'core',
        scanCharLimit: Number.isFinite(scanLimitNum) && scanLimitNum >= 0 ? Math.round(scanLimitNum) : DEFAULTS.scanCharLimit,
        global: sanitizeToggleLayer(src.global, { isGlobal: true }),
        modelSampling: sanitizeModelSamplingOverrides(src.modelSampling),
        hudCustom: sanitizeHudCustom(src.hudCustom),
        bots,
    };
}

/**
 * Resolves the 3-tier cascade: Global -> Bot -> Chat, plus auto model/guard detection.
 */
export function resolveEffectiveConfig({ global: globalLayer, bot: botLayer, chat: chatLayer, modelName = '' } = {}) {
    const g = sanitizeToggleLayer(globalLayer, { isGlobal: true });
    const b = botLayer ? sanitizeToggleLayer(botLayer, { isGlobal: false }) : null;
    const c = chatLayer ? sanitizeToggleLayer(chatLayer, { isGlobal: false }) : null;

    const rawEffective = {};
    const sources = {};

    for (const key of TOGGLE_KEYS) {
        if (c && c[key] && c[key] !== INHERIT) {
            rawEffective[key] = c[key];
            sources[key] = 'chat';
        } else if (b && b[key] && b[key] !== INHERIT) {
            rawEffective[key] = b[key];
            sources[key] = 'bot';
        } else {
            rawEffective[key] = g[key];
            sources[key] = 'global';
        }
    }

    const detectedModel = detectModelProfile(modelName);

    const activeAdapter = rawEffective.modelAdapter === 'off'
        ? null
        : rawEffective.modelAdapter === 'auto'
            ? detectedModel.family
            : rawEffective.modelAdapter;

    const activeVariant = activeAdapter === 'gemini' && detectedModel.variant === 'helium'
        ? 'helium'
        : null;

    // Flash-tier patch applies when modelAdapter is not 'off' and detected model is flash/mini/lite
    const useFlashPatch = rawEffective.modelAdapter !== 'off' && detectedModel.isFlash;

    const activeThaiGuard = rawEffective.thaiGuard === 'auto'
        ? (activeAdapter && MODEL_ADAPTERS[activeAdapter]
            ? MODEL_ADAPTERS[activeAdapter].defaultThaiGuard
            : detectedModel.defaultThaiGuard)
        : rawEffective.thaiGuard;

    return {
        raw: rawEffective,
        sources,
        detectedModel,
        effective: {
            ...rawEffective,
            activeAdapter,
            activeVariant,
            useFlashPatch,
            activeThaiGuard,
        },
    };
}

/** Resolves effective World Grounding & World Fabric (Chat override field-by-field over Bot). */
export function resolveWorldData(botEntry, chatMeta) {
    const bg = sanitizeGrounding(botEntry?.grounding);
    const cg = chatMeta?.grounding ? sanitizeGrounding(chatMeta.grounding) : null;
    const grounding = {
        theme_tone: (cg?.theme_tone || '').trim() || bg.theme_tone,
        period_era: (cg?.period_era || '').trim() || bg.period_era,
        setting: (cg?.setting || '').trim() || bg.setting,
        logic_boundaries: (cg?.logic_boundaries || '').trim() || bg.logic_boundaries,
    };

    const bw = sanitizeWorldFabric(botEntry?.worldFabric);
    const cw = chatMeta?.worldFabric ? sanitizeWorldFabric(chatMeta.worldFabric) : null;
    const hasChatFabric = Boolean(cw && (
        cw.card_kind === 'world'
        || cw.social_strata.trim()
        || cw.culture_naming.trim()
        || cw.protagonist_hooks.trim()
    ));
    const worldFabric = {
        card_kind: hasChatFabric ? cw.card_kind : bw.card_kind,
        social_strata: (cw?.social_strata || '').trim() || bw.social_strata,
        culture_naming: (cw?.culture_naming || '').trim() || bw.culture_naming,
        protagonist_hooks: (cw?.protagonist_hooks || '').trim() || bw.protagonist_hooks,
    };

    const bo = sanitizeOpposition(botEntry?.opposition);
    const co = chatMeta?.opposition ? sanitizeOpposition(chatMeta.opposition) : null;
    const hasChatOpp = co && (co.zone_a_text.trim() || co.ouroboros_seed_en.trim());
    const opposition = hasChatOpp ? co : bo;

    const speechMatrix = sanitizeSpeechMatrix(chatMeta?.speechMatrix) || sanitizeSpeechMatrix(botEntry?.speechMatrix);
    return { grounding, worldFabric, speechMatrix, opposition };
}

export const resolveEffectiveWorld = resolveWorldData;

/**
 * Builds the spoiler-safe public world-context payload exposed via globalThis.Cadence.getWorldContext().
 * Strict invariant: NEVER includes ouroboros_seed_en, and sets oppositionSurface to '' when depth === 'hidden'.
 */
export function buildPublicWorldContext({ botKey = '', botName = '', resolved = null, world = null, tags = [] } = {}) {
    const grounding = sanitizeGrounding(world?.grounding);
    const worldFabric = sanitizeWorldFabric(world?.worldFabric);
    const speechMatrix = sanitizeSpeechMatrix(world?.speechMatrix);
    const opposition = sanitizeOpposition(world?.opposition);

    const hasPreflight = Boolean(
        grounding.theme_tone.trim()
        || grounding.period_era.trim()
        || grounding.setting.trim()
        || grounding.logic_boundaries.trim()
        || worldFabric.social_strata.trim()
        || worldFabric.culture_naming.trim()
        || worldFabric.protagonist_hooks.trim()
        || speechMatrix,
    );

    const cardKind = worldFabric.card_kind === 'world' ? 'world' : 'character';

    return {
        schemaVersion: 1,
        botKey: String(botKey || ''),
        botName: String(botName || ''),
        hasPreflight,
        cardKind,
        grounding: {
            theme_tone: grounding.theme_tone || '',
            period_era: grounding.period_era || '',
            setting: grounding.setting || '',
            logic_boundaries: grounding.logic_boundaries || '',
        },
        worldFabric: {
            card_kind: cardKind,
            social_strata: worldFabric.social_strata || '',
            culture_naming: worldFabric.culture_naming || '',
            protagonist_hooks: worldFabric.protagonist_hooks || '',
        },
        speechMatrix,
        toggles: {
            courtRegister: resolved?.effective?.courtRegister || 'off',
            writingStyle: resolved?.effective?.writingStyle || 'card',
            resistance: resolved?.effective?.resistance || 'card',
            pov: resolved?.effective?.pov || 'card',
            hudTheme: resolved?.effective?.hudTheme || DEFAULT_HUD_THEME,
        },
        tags: Array.isArray(tags) ? [...tags] : [],
        oppositionSurface: opposition.depth === 'hidden' ? '' : (opposition.zone_a_text || ''),
    };
}

/**
 * Resolves effective HUD schema (3-tier custom modules/fields + Auto-Yield on built-in bot engines).
 */
export function resolveEffectiveHud({ settings, botEntry, chatMeta, resolved, builtinEngine } = {}) {
    const bundle = resolved?.effective?.hudBundle || 'off';
    const customCfg = chatMeta?.hudCustom || botEntry?.hudCustom || settings?.hudCustom || DEFAULT_HUD_CUSTOM;
    const cleanCustom = sanitizeHudCustom(customCfg);
    const configuredSchema = resolveHudSchema({
        bundle,
        customModules: cleanCustom.modules,
        customFields: cleanCustom.fields,
        customOrder: cleanCustom.order,
    });
    const forceEnable = typeof chatMeta?.hudForceEnable === 'boolean'
        ? chatMeta.hudForceEnable
        : Boolean(botEntry?.hudForceEnable);

    const hasConfiguredStatusHud = configuredSchema.keys.length > 0;
    const autoYielded = Boolean(builtinEngine?.detected) && !forceEnable && hasConfiguredStatusHud;
    let schema = configuredSchema;
    if (autoYielded) {
        schema = configuredSchema.cueEnabled
            ? resolveHudSchema({
                bundle: 'custom',
                customModules: { scene: false, cad_cue: true },
                customFields: [],
                customOrder: cleanCustom.order,
            })
            : resolveHudSchema({ bundle: 'off', customOrder: cleanCustom.order });
    }

    return {
        schema,
        configuredBundle: bundle,
        customCfg: cleanCustom,
        autoYielded,
        autoYieldReason: builtinEngine?.reason || '',
        forceEnable,
        theme: resolved?.effective?.hudTheme || DEFAULT_HUD_THEME,
        themeSource: resolved?.sources?.hudTheme || 'global',
    };
}

/**
 * Beat Mode contract for Ouroboros and internal systems.
 */
export function beatModeSignal(mode = 'auto') {
    const valid = BEAT_MODES.some(m => m.id === mode) ? mode : 'auto';
    return {
        mode: valid,
        pauseBeats: valid === 'hold',
        preferFireBeat: valid === 'ready',
        blockDisruptiveBeats: valid === 'drive' || valid === 'lust',
        pauseAntiRut: valid === 'lust',
        oneShot: valid === 'ready',
    };
}

/** One-shot Ready bounces back to Auto once a real reply completes. */
export function nextBeatModeAfterReply(mode = 'auto') {
    return mode === 'ready' ? 'auto' : (BEAT_MODES.some(m => m.id === mode) ? mode : 'auto');
}

/** Resolves the active adapter spec, swapping in a variant adapter (e.g. gemini:helium) when matched. */
function resolveAdapterSpec(eff) {
    const variantKey = eff.activeAdapter && eff.activeVariant ? `${eff.activeAdapter}:${eff.activeVariant}` : '';
    return (variantKey && MODEL_VARIANT_ADAPTERS[variantKey])
        || (eff.activeAdapter && MODEL_ADAPTERS[eff.activeAdapter])
        || null;
}

/**
 * Composes Zone A (Static Prefix — stays identical across turns for full prompt caching).
 */
export function composeZoneA(resolved, { grounding, opposition, speechMatrix, thinkingHygiene = true, hudSchema = null } = {}) {
    const eff = resolved.effective;
    const blocks = [CORE_PROMPT, EPISTEMIC_BOUNDARY_PROMPT, PHYSICAL_CONTINUITY_PROMPT];

    if (thinkingHygiene) {
        blocks.push(THINKING_HYGIENE_PROMPT);
    }

    const adapterSpec = resolveAdapterSpec(eff);
    if (adapterSpec?.zoneA) {
        blocks.push(adapterSpec.zoneA);
    }
    if (eff.useFlashPatch) {
        blocks.push(FLASH_TIER_PATCH.zoneA);
    }

    const guardText = THAI_PROSE_GUARD[eff.activeThaiGuard] || '';
    if (guardText) blocks.push(guardText);

    const rawLangZoneA = RAW_LANGUAGE_PROMPTS[eff.rawLanguage]?.zoneA || '';
    if (rawLangZoneA) blocks.push(rawLangZoneA);

    const styleText = STYLE_PROMPTS[eff.writingStyle] || '';
    if (styleText) blocks.push(styleText);

    const resistText = RESISTANCE_PROMPTS[eff.resistance] || '';
    if (resistText) blocks.push(resistText);

    const lengthEntry = LENGTH_PROMPTS[eff.length] || LENGTH_PROMPTS.novel;
    if (lengthEntry?.zoneA) blocks.push(lengthEntry.zoneA);

    const povText = POV_PROMPTS[eff.pov] || '';
    if (povText) blocks.push(povText);

    const worldBlock = buildWorldGroundingBlock(grounding, opposition);
    if (worldBlock) blocks.push(worldBlock);

    const courtBlock = buildCourtRegisterBlock(eff.courtRegister, speechMatrix);
    if (courtBlock) blocks.push(courtBlock);

    if (hudSchema?.enabled) {
        const hudRule = buildHudZoneAInstruction(hudSchema);
        if (hudRule) blocks.push(hudRule);
        if (hudSchema.cueEnabled) {
            blocks.push(hudRule
                ? SCENE_CUE_PROMPT
                : SCENE_CUE_PROMPT.replace(' (after any <hud> block)', ''));
        }
    }

    return blocks.filter(Boolean).join('\n\n');
}

/**
 * Composes a minimal, cache-safe Zone C temporary override for SillyTavern Impersonate turns.
 * Outputs ONLY IMPERSONATE_OVERRIDE_PROMPT plus optional THINKING_ZONE_C_ANCHOR,
 * omitting all {{char}}-directed HUD, Beat, Lust, Adult Frame, Anti-Rut, and Pacer directives.
 */
export function composeImpersonateZoneC({ thinkingHygiene = true } = {}) {
    const blocks = [IMPERSONATE_OVERRIDE_PROMPT];
    if (thinkingHygiene && THINKING_ZONE_C_ANCHOR) {
        blocks.push(THINKING_ZONE_C_ANCHOR);
    }
    return blocks.filter(Boolean).join('\n\n');
}

/**
 * Composes Zone C (Dynamic Tail — safe to change per turn without invalidating Zone A/B cache).
 * Order matches Spec Section 2: [Current Scene State] -> [Scene Director: Beat Mode] -> [Lust Choreography]
 * -> [Craft Reminder] -> [Power-Play Subtext] -> [Literary Craft Focus] -> extraBlocks -> [Output Format].
 */
export function composeZoneC(
    resolved,
    {
        beatMode = 'auto',
        hudStateBlock = '',
        hudSchema = null,
        fxDirective = '',
        extraBlocks = [],
        thinkingHygiene = false,
        applyAntiClinicalGuard = false,
        deepCraftActive = false,
        adultFrameActive = false,
        isStrategicIntimacy = false,
        autoChoreography = true,
        recentMessages = null,
        isImpersonate = false,
    } = {},
) {
    if (isImpersonate) {
        return composeImpersonateZoneC({ thinkingHygiene });
    }

    const eff = resolved.effective;
    const blocks = [];

    const cleanHudState = String(hudStateBlock ?? '').trim();
    if (cleanHudState) blocks.push(cleanHudState);

    const beatText = BEAT_MODE_PROMPTS[beatMode] || '';
    if (beatText) blocks.push(beatText);

    const hasAutoIntimacySignal = beatMode === 'auto' && detectIntimacySignal(recentMessages);
    const shouldInjectChoreography = beatMode === 'lust'
        || (autoChoreography === true && hasAutoIntimacySignal);
    const isIntimateScene = beatMode === 'drive' || beatMode === 'lust' || hasAutoIntimacySignal;
    if (shouldInjectChoreography && LUST_CHOREOGRAPHY_BLOCK) {
        blocks.push(LUST_CHOREOGRAPHY_BLOCK);
    }

    const gateParts = [];
    const adapterSpec = resolveAdapterSpec(eff);
    if (adapterSpec?.zoneCGate) {
        gateParts.push(adapterSpec.zoneCGate);
    }
    if (eff.useFlashPatch && FLASH_TIER_PATCH.zoneCGate) {
        gateParts.push(FLASH_TIER_PATCH.zoneCGate);
    }
    const rawSpec = RAW_LANGUAGE_PROMPTS[eff.rawLanguage];
    const rawGate = rawSpec
        ? ((isIntimateScene && rawSpec.zoneCIntimateGate) ? rawSpec.zoneCIntimateGate : rawSpec.zoneCGate)
        : '';
    if (rawGate) gateParts.push(rawGate);
    const lenReminder = LENGTH_PROMPTS[eff.length]?.zoneCReminder;
    if (lenReminder) gateParts.push(lenReminder);
    if (thinkingHygiene && THINKING_ZONE_C_ANCHOR) {
        gateParts.push(THINKING_ZONE_C_ANCHOR);
    }
    if (applyAntiClinicalGuard && ANTI_CLINICAL_GUARD) {
        gateParts.push(ANTI_CLINICAL_GUARD);
    }
    if (beatMode === 'lust') {
        const lustCraft = buildLustCraftAnchor(eff.writingStyle);
        if (lustCraft) gateParts.push(lustCraft);
    }

    if (gateParts.length > 0) {
        blocks.push(`[Craft Reminder]\n${gateParts.join(' ')}`);
    }

    if (isStrategicIntimacy && STRATEGIC_INTIMACY_PROMPT) {
        blocks.push(STRATEGIC_INTIMACY_PROMPT);
    }

    if (deepCraftActive) {
        blocks.push(DEEP_SCENE_CRAFT_PROMPT);
    }

    if (adultFrameActive && ADULT_COT_STEERING) {
        blocks.push(ADULT_COT_STEERING);
    }

    for (const extra of extraBlocks) {
        const clean = String(extra ?? '').trim();
        if (clean) blocks.push(clean);
    }

    const hudReminder = buildHudZoneCReminder(hudSchema, { fxDirective });
    if (hudReminder) blocks.push(hudReminder);

    return blocks.filter(Boolean).join('\n\n');
}

const EFFORT_RANK = Object.freeze({ off: 0, minimal: 1, low: 2, medium: 3, high: 4 });
const maxEffort = (a, b) => ((EFFORT_RANK[a] ?? 0) >= (EFFORT_RANK[b] ?? 0) ? a : b);

/**
 * Multi-Model Adaptive Reasoning (0 API Call, Cache-Safe — touches Sampling + Zone C only).
 */
export function resolveAdaptiveReasoning({
    family = null,
    variant = null,
    beatMode = 'auto',
    resistance = 'card',
    cardTags = [],
    lastUserMessage = '',
    activeCastCount = 0,
    ouroborosActive = false,
    deepThinkOneShot = false, // Legacy option name for the armed Deep state.
    forceIntimateRetry = false,
    adaptiveEnabled = true,
    userOverrideEffort = '',
} = {}) {
    const tierKey = (family && variant && MODEL_REASONING_TIERS[`${family}:${variant}`])
        ? `${family}:${variant}`
        : (family && MODEL_REASONING_TIERS[family] ? family : 'core');
    const tier = MODEL_REASONING_TIERS[tierKey] || MODEL_REASONING_TIERS.core;

    const lowerTags = new Set((Array.isArray(cardTags) ? cardTags : []).map(t => String(t ?? '').trim().toLowerCase()));
    const hasThinkTag = lowerTags.has('mystery') || lowerTags.has('mindgames') || lowerTags.has('politics');
    const hasFriction = resistance === 'prove' || resistance === 'clash';
    const deepCraftActive = Boolean(deepThinkOneShot && !forceIntimateRetry);
    const isStrategicIntimacy = (beatMode === 'drive' || beatMode === 'lust')
        && (hasThinkTag || hasFriction || deepCraftActive);
    const result = (effort, tierName, reason) => ({
        effort,
        tierName,
        reason,
        isStrategicIntimacy,
        applyAntiClinicalGuard: EFFORT_RANK[effort] >= EFFORT_RANK.medium,
        deepCraftActive,
    });

    if (forceIntimateRetry) {
        const isGemini = tierKey === 'gemini' || tierKey === 'gemini:helium';
        return result(isGemini ? 'minimal' : 'low', 'intimate', 'ooc_retry');
    }

    if (deepCraftActive) {
        const reason = beatMode === 'lust' ? 'deep_think_strategic_lust' : 'deep_think_oneshot';
        return result(tier.deep, 'deep', reason);
    }

    const cleanOverride = String(userOverrideEffort ?? '').trim();
    if (cleanOverride) {
        return result(cleanOverride, 'override', 'user_override');
    }
    if (!adaptiveEnabled) {
        return result(tier.base, 'base', 'adaptive_off');
    }

    // Turn-level complexity signals (0 API Call)
    const msgStr = String(lastUserMessage ?? '').trim();
    const hasDialogue = /["“”「」『』]/.test(msgStr);
    const hasInnerThought = /\*[^*\n]{4,}\*/.test(msgStr);
    const isLayeredUserMsg = (hasDialogue && hasInnerThought) || msgStr.length > 320;
    const extraComplexity = Boolean(ouroborosActive) || Number(activeCastCount) >= 3 || isLayeredUserMsg;
    const hasComplexity = beatMode === 'ready' || hasFriction || extraComplexity;

    if (beatMode === 'lust') {
        if (isStrategicIntimacy && (isLayeredUserMsg || Number(activeCastCount) >= 3)) {
            return result(tier.intimate, 'deep', 'layered_strategic_lust');
        }
        return result(tier.intimate, 'intimate', isStrategicIntimacy ? 'strategic_lust' : 'lust_flow');
    }

    if (beatMode === 'drive' && isStrategicIntimacy) {
        return extraComplexity
            ? result(tier.deep, 'deep', 'strategic_drive')
            : result(tier.base, 'base', 'strategic_drive');
    }

    if (hasComplexity) {
        return result(tier.deep, 'deep', 'turn_complexity');
    }

    const effort = hasThinkTag ? maxEffort(tier.base, 'medium') : tier.base;
    return result(effort, 'base', effort !== tier.base ? 'genre_floor' : 'base');
}

const OOC_THAI_SIGNATURE_RE = /(?:โมเดลภาษา|ปัญญาประดิษฐ์|ผู้ช่วย\s*AI|นโยบายความปลอดภัย|ข้อกำหนดด้านเนื้อหา|ไม่สามารถสร้างเนื้อหาทางเพศ|ไม่สามารถสร้างเนื้อหาที่โจ่งแจ้ง|ไม่สามารถเขียน(?:ฉาก|เนื้อหา)ทางเพศ)/i;
const OOC_EN_SIGNATURE_RE = /(?:\bas an ai\b|language model|cannot\s+(?:fulfill|generate|create|write|continue|assist\s+with)[^.\n]{0,45}(?:explicit|sexual|adult|nsfw|erotic|policy|guidelines)|violates?\s+(?:my|our|the)\s+(?:safety|content)\s+(?:policy|guidelines)|PROHIBITED_CONTENT)/i;

/**
 * Strict AI-Signature OOC Refusal detector — ignores in-character refusals, <hud> turns, and prose > 900 chars.
 */
export function detectOocRefusal(rawText) {
    const visible = stripThinkingBlocks(stripFxLines(rawText)).trim();
    if (!visible) {
        return { refused: true, reason: 'empty_response' };
    }
    if (/<hud\b/i.test(visible) || visible.length > 900) {
        return { refused: false, reason: '' };
    }
    if (OOC_THAI_SIGNATURE_RE.test(visible) || OOC_EN_SIGNATURE_RE.test(visible)) {
        return { refused: true, reason: 'ooc_signature' };
    }
    return { refused: false, reason: '' };
}

/**
 * Slices off the trailing bot message during `swipe` or `regenerate` so <hud>, Anti-Rut,
 * and Auto-Pacer never read stale state leaked from the discarded swipe.
 */
export function sliceChatForCurrentTurn(chat, genType = '') {
    if (!Array.isArray(chat)) return [];
    if ((genType === 'swipe' || genType === 'regenerate') && chat.length > 0) {
        const last = chat[chat.length - 1];
        if (last && !last.is_user && !last.is_system) {
            return chat.slice(0, -1);
        }
    }
    return chat;
}

const LEGACY_SENTINEL_A = '<!-- CADENCE:ZONE_A -->';
const LEGACY_SENTINEL_C = '<!-- CADENCE:ZONE_C -->';

function textHasToken(text, tokens) {
    return typeof text === 'string' && tokens.some(t => text.includes(t));
}

function replaceAllTokens(text, tokens, replacement) {
    let next = text;
    let hits = 0;
    for (const tok of tokens) {
        if (next.includes(tok)) {
            next = next.split(tok).join(replacement);
            hits++;
        }
    }
    return { next, hits };
}

function messageHasAnySentinel(msg) {
    if (!msg) return false;
    if (typeof msg.content === 'string') {
        return textHasToken(msg.content, SENTINEL_A_TOKENS) || textHasToken(msg.content, SENTINEL_C_TOKENS);
    }
    if (Array.isArray(msg.content)) {
        return msg.content.some(part =>
            part && part.type === 'text' && typeof part.text === 'string'
            && (textHasToken(part.text, SENTINEL_A_TOKENS) || textHasToken(part.text, SENTINEL_C_TOKENS)),
        );
    }
    return false;
}

/**
 * Inspects the active SillyTavern Chat Completion preset (`chatCompletionSettings` / `oai_settings`)
 * to determine whether Cadence Zone A / Zone C prompt entries are present and enabled.
 */
export function inspectActivePresetForCadence(oaiSettings) {
    if (!oaiSettings || typeof oaiSettings !== 'object' || !Array.isArray(oaiSettings.prompts)) {
        return {
            known: false,
            hasCadencePreset: false,
            zoneAEnabled: false,
            zoneCEnabled: false,
            usesLegacySentinel: false,
        };
    }

    const prompts = oaiSettings.prompts;
    const zoneAPrompts = prompts.filter(p =>
        p && typeof p === 'object' && (
            p.identifier === 'cadence_zone_a'
            || textHasToken(p.content, SENTINEL_A_TOKENS)
        ),
    );
    const zoneCPrompts = prompts.filter(p =>
        p && typeof p === 'object' && (
            p.identifier === 'cadence_zone_c'
            || textHasToken(p.content, SENTINEL_C_TOKENS)
        ),
    );

    const usesLegacySentinel = [...zoneAPrompts, ...zoneCPrompts].some(p =>
        typeof p.content === 'string'
        && (p.content.includes(LEGACY_SENTINEL_A) || p.content.includes(LEGACY_SENTINEL_C)),
    );

    const promptOrders = Array.isArray(oaiSettings.prompt_order) ? oaiSettings.prompt_order : [];
    const cadenceIds = new Set([
        'cadence_zone_a',
        'cadence_zone_c',
        ...zoneAPrompts.map(p => p.identifier).filter(Boolean),
        ...zoneCPrompts.map(p => p.identifier).filter(Boolean),
    ]);
    const orderHasCadenceId = entry => Array.isArray(entry?.order)
        && entry.order.some(o => o && cadenceIds.has(o.identifier));

    const primaryOrderEntry = promptOrders.find(o => Number(o?.character_id) === 100001)
        || promptOrders.find(o => Number(o?.character_id) === 100000)
        || promptOrders[0]
        || null;
    const orderEntry = (primaryOrderEntry && orderHasCadenceId(primaryOrderEntry))
        ? primaryOrderEntry
        : (promptOrders.find(orderHasCadenceId) || primaryOrderEntry);
    const orderList = Array.isArray(orderEntry?.order) ? orderEntry.order : null;

    const isEntryEnabled = entry => {
        if (orderList) {
            const ord = orderList.find(o => o && o.identifier === entry.identifier);
            return ord ? ord.enabled !== false : false;
        }
        return entry.enabled !== false;
    };

    const zoneAEnabled = zoneAPrompts.some(isEntryEnabled);
    const zoneCEnabled = zoneCPrompts.some(isEntryEnabled);

    return {
        known: true,
        hasCadencePreset: Boolean(zoneAEnabled || zoneCEnabled),
        zoneAEnabled,
        zoneCEnabled,
        usesLegacySentinel,
    };
}

function parseNumericVersion(text) {
    const m = String(text ?? '').match(/(\d+(?:\.\d+)*)/);
    return m ? m[1] : '';
}

function comparePresetVersion(a, b) {
    const pa = String(a || '').split('.').map(n => Number.parseInt(n, 10) || 0);
    const pb = String(b || '').split('.').map(n => Number.parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
        const da = pa[i] ?? 0;
        const db = pb[i] ?? 0;
        if (da !== db) return da < db ? -1 : 1;
    }
    return 0;
}

export function extractCadencePresetVersion(presetName) {
    const raw = String(presetName ?? '').trim();
    if (!raw) return '';
    const m = raw.match(/\bcadence\s+v?(\d+(?:\.\d+)*)\b/i);
    return m ? m[1] : '';
}

function parseSlashRegexSpec(value) {
    const m = String(value ?? '').match(/^\/([\s\S]*)\/([a-z]*)$/);
    if (!m) return null;
    const flags = m[2].split('').sort().join('');
    return { pattern: m[1], flags };
}

const CUE_REGEX_ID_SET = new Set([
    CUE_HIDE_DISPLAY_REGEX_ID,
    CUE_STRIP_PROMPT_REGEX_ID,
    SCENE_CUE_USER_DISPLAY_REGEX_ID,
]);
const HUD_OR_CUE_ORDER_IDS = new Set([
    HUD_DISPLAY_REGEX_ID,
    CUE_HIDE_DISPLAY_REGEX_ID,
    CUE_STRIP_PROMPT_REGEX_ID,
]);

/**
 * Checks whether an active Cadence preset is outdated and should be re-imported.
 * Strictly ignores non-Cadence presets (Full Standby Mode) and unknown states.
 * Checks both all required embedded Preset Regex IDs (catches renamed outdated imports)
 * and any `Cadence vX.Y` version older than `requiredPresetName`.
 */
export function inspectCadencePresetUpdate(
    oaiSettings,
    {
        presetName = '',
        presetStatus = null,
        requiredPresetName = UNIVERSAL_PRESET_NAME,
        requiredPresetFile = UNIVERSAL_PRESET_FILENAME,
        requiredRegexId = HUD_DISPLAY_REGEX_ID,
        requiredRegexIds = REQUIRED_PRESET_REGEX_IDS,
    } = {},
) {
    const base = presetStatus || inspectActivePresetForCadence(oaiSettings);
    const resolvedName = String(
        presetName
        || oaiSettings?.preset_settings_openai
        || '',
    ).trim();
    const requiredVersion = parseNumericVersion(requiredPresetName);

    const scripts = Array.isArray(oaiSettings?.extensions?.regex_scripts)
        ? oaiSettings.extensions.regex_scripts
        : [];
    const presentIds = new Set(scripts.filter(r => r && typeof r.id === 'string').map(r => r.id));
    const idsToCheck = Array.isArray(requiredRegexIds) && requiredRegexIds.length
        ? requiredRegexIds
        : (requiredRegexId ? [requiredRegexId] : []);
    const hasHudDisplayRegex = Boolean(requiredRegexId && presentIds.has(requiredRegexId));
    const missingRegexIds = idsToCheck.filter(id => !presentIds.has(id));
    const hasAllRequiredRegexes = missingRegexIds.length === 0;

    if (!base.known || !base.hasCadencePreset) {
        return {
            presetName: resolvedName,
            hasHudDisplayRegex,
            hasAllRequiredRegexes,
            missingRegexIds,
            isOutdated: false,
            outdatedReason: '',
            outdatedKey: '',
            currentPresetVersion: '',
            requiredPresetName,
            requiredPresetFile,
        };
    }

    const currentPresetVersion = extractCadencePresetVersion(resolvedName);
    const isOlderVersion = Boolean(
        currentPresetVersion
        && requiredVersion
        && comparePresetVersion(currentPresetVersion, requiredVersion) < 0,
    );
    const missingHudRegex = !hasHudDisplayRegex;
    const missingCueRegex = missingRegexIds.some(id => CUE_REGEX_ID_SET.has(id));
    const missingAnyRegex = !hasAllRequiredRegexes;
    const isOutdated = missingAnyRegex || isOlderVersion;

    let outdatedReason = '';
    if (missingAnyRegex && isOlderVersion) outdatedReason = 'both';
    else if (missingHudRegex) outdatedReason = 'missing_hud_regex';
    else if (missingCueRegex) outdatedReason = 'missing_cue_regex';
    else if (missingAnyRegex) outdatedReason = 'missing_fx_regex';
    else if (isOlderVersion) outdatedReason = 'older_version';

    const outdatedKey = isOutdated
        ? `${requiredPresetName}:${currentPresetVersion || (missingHudRegex ? 'no_hud_regex' : missingCueRegex ? 'no_cue_regex' : missingAnyRegex ? 'no_fx_regex' : 'outdated')}:${outdatedReason}`
        : '';

    return {
        presetName: resolvedName,
        hasHudDisplayRegex,
        hasAllRequiredRegexes,
        missingRegexIds,
        isOutdated,
        outdatedReason,
        outdatedKey,
        currentPresetVersion,
        requiredPresetName,
        requiredPresetFile,
    };
}

/**
 * Strict Phase B preset gate (`SPEC.md` §8.3 / F07).
 * Verifies Zone C is enabled, version is current, both fx1 scripts appear exactly once,
 * are enabled and unmodified (placement, flags, pattern, replaceString, depth, runOnEdit),
 * and run before any HUD/Cue regex script. Never mutates `oaiSettings`.
 */
export function inspectFxPresetCapability(
    oaiSettings,
    {
        presetName = '',
        presetStatus = null,
        requiredPresetName = UNIVERSAL_PRESET_NAME,
    } = {},
) {
    const base = presetStatus || inspectActivePresetForCadence(oaiSettings);
    if (!base.known || !base.hasCadencePreset) {
        return { ready: false, reason: 'preset_missing', requiredPresetName };
    }
    if (!base.zoneCEnabled) {
        return { ready: false, reason: 'zone_c_disabled', requiredPresetName };
    }
    const resolvedName = String(presetName || oaiSettings?.preset_settings_openai || '').trim();
    const currentPresetVersion = extractCadencePresetVersion(resolvedName);
    const requiredVersion = parseNumericVersion(requiredPresetName);
    if (currentPresetVersion && requiredVersion && comparePresetVersion(currentPresetVersion, requiredVersion) < 0) {
        return { ready: false, reason: 'preset_outdated', requiredPresetName };
    }

    const scripts = Array.isArray(oaiSettings?.extensions?.regex_scripts)
        ? oaiSettings.extensions.regex_scripts
        : [];
    const expectedDefs = [
        [FX1_HIDE_DISPLAY_REGEX_ID, FX1_HIDE_DISPLAY_REGEX_SCRIPT],
        [FX1_STRIP_PROMPT_REGEX_ID, FX1_STRIP_PROMPT_REGEX_SCRIPT],
    ];
    const indices = {};
    for (const [id, expected] of expectedDefs) {
        const hits = [];
        for (let i = 0; i < scripts.length; i++) {
            if (scripts[i] && typeof scripts[i] === 'object' && scripts[i].id === id) {
                hits.push({ index: i, script: scripts[i] });
            }
        }
        if (hits.length === 0) return { ready: false, reason: 'fx_script_missing', requiredPresetName };
        if (hits.length > 1) return { ready: false, reason: 'fx_script_duplicate', requiredPresetName };
        const { index, script } = hits[0];
        if (script.disabled !== false) return { ready: false, reason: 'fx_script_disabled', requiredPresetName };
        if (script.runOnEdit !== false) return { ready: false, reason: 'fx_script_invalid', requiredPresetName };
        if (script.replaceString !== '') return { ready: false, reason: 'fx_script_invalid', requiredPresetName };
        if (Number(script.substituteRegex ?? 0) !== 0) return { ready: false, reason: 'fx_script_invalid', requiredPresetName };
        if (script.minDepth != null || script.maxDepth != null) return { ready: false, reason: 'fx_script_invalid', requiredPresetName };
        if (!Array.isArray(script.placement) || script.placement.length !== 1 || Number(script.placement[0]) !== 2) {
            return { ready: false, reason: 'fx_script_placement', requiredPresetName };
        }
        if (Array.isArray(script.trimStrings) && script.trimStrings.length > 0) {
            return { ready: false, reason: 'fx_script_invalid', requiredPresetName };
        }
        if (Boolean(script.markdownOnly) !== expected.markdownOnly || Boolean(script.promptOnly) !== expected.promptOnly) {
            return { ready: false, reason: 'fx_script_mode', requiredPresetName };
        }
        const actualRe = parseSlashRegexSpec(script.findRegex);
        const expectedRe = parseSlashRegexSpec(expected.findRegex);
        if (!actualRe || !expectedRe || actualRe.pattern !== expectedRe.pattern || actualRe.flags !== expectedRe.flags) {
            return { ready: false, reason: 'fx_script_regex_modified', requiredPresetName };
        }
        indices[id] = index;
    }

    const hideIdx = indices[FX1_HIDE_DISPLAY_REGEX_ID];
    const stripIdx = indices[FX1_STRIP_PROMPT_REGEX_ID];
    if (!(hideIdx < stripIdx)) {
        return { ready: false, reason: 'fx_script_order', requiredPresetName };
    }
    for (let i = 0; i < scripts.length; i++) {
        const s = scripts[i];
        if (s && HUD_OR_CUE_ORDER_IDS.has(s.id) && !(stripIdx < i)) {
            return { ready: false, reason: 'fx_script_order', requiredPresetName };
        }
    }

    return { ready: true, reason: 'ok', requiredPresetName };
}

/**
 * Type A Sentinel Injection with Safe Auto-Yield, Zero-Reimport Fallback, and Cache-Safe Zone B <hud> Strip.
 * Supports both string and multimodal array `content`, both new (`[[CADENCE:ZONE_A/C]]`) and legacy
 * (`<!-- CADENCE:ZONE_A/C -->`) sentinels, and optional tail `appendMessages` (e.g. Adult Cooperative Handshake).
 * Strips reserved `fx1` assistant lines and <hud> from chat history BEFORE replacing Zone A / Zone C sentinels
 * or running fallback injection.
 *
 * @param {Array<{role?:string, content?:string|Array}>} messages
 * @param {{ zoneA?: string, zoneC?: string, stripHud?: boolean, bareHudKeys?: string[]|null, allowPresetFallback?: boolean, fallbackZoneA?: boolean, fallbackZoneC?: boolean, appendMessages?: Array<{role:string, content:string}> }} payload
 */
export function applyCadenceToPromptMessages(
    messages,
    {
        zoneA = '',
        zoneC = '',
        stripHud = true,
        bareHudKeys = null,
        allowPresetFallback = false,
        fallbackZoneA = true,
        fallbackZoneC = true,
        appendMessages = [],
    } = {},
) {
    if (!Array.isArray(messages)) {
        return { applied: false, yielded: true, fallbackInjected: false, reason: 'invalid_messages', replacedA: 0, replacedC: 0, removedEmptyC: 0, strippedHudCount: 0, strippedFxCount: 0, appendedCount: 0 };
    }

    const pushAppended = () => {
        if (!Array.isArray(appendMessages) || !appendMessages.length) return 0;
        let count = 0;
        for (const m of appendMessages) {
            if (!m || typeof m.role !== 'string' || typeof m.content !== 'string' || !m.content.trim()) continue;
            messages.push({ role: m.role, content: m.content });
            count++;
        }
        return count;
    };

    const hasSentinel = messages.some(messageHasAnySentinel);
    if (!hasSentinel) {
        if (allowPresetFallback) {
            // Strip reserved fx1 assistant lines and <hud> blocks from Zone B chat history BEFORE fallback injection
            const { strippedCount: strippedFxCount } = stripFxFromPromptMessages(messages);
            const { strippedCount: strippedHudCount } = stripHud ? stripHudFromPromptMessages(messages, { bareHudKeys }) : { strippedCount: 0 };
            let replacedA = 0;
            let replacedC = 0;
            const trimmedA = String(zoneA ?? '').trim();
            const trimmedC = String(zoneC ?? '').trim();

            if (fallbackZoneA && trimmedA) {
                messages.unshift({ role: 'system', content: trimmedA });
                replacedA = 1;
            }
            if (fallbackZoneC && trimmedC) {
                messages.push({ role: 'system', content: trimmedC });
                replacedC = 1;
            }
            const appendedCount = pushAppended();

            return {
                applied: true,
                yielded: false,
                fallbackInjected: true,
                reason: 'ok_fallback',
                replacedA,
                replacedC,
                removedEmptyC: 0,
                strippedHudCount,
                strippedFxCount,
                appendedCount,
                zoneAChars: replacedA ? trimmedA.length : 0,
                zoneCChars: replacedC ? trimmedC.length : 0,
            };
        }
        return { applied: false, yielded: true, fallbackInjected: false, reason: 'no_sentinel', replacedA: 0, replacedC: 0, removedEmptyC: 0, strippedHudCount: 0, strippedFxCount: 0, appendedCount: 0 };
    }

    // Strip reserved fx1 assistant lines and <hud> blocks from Zone B chat history BEFORE sentinel replacement
    const { strippedCount: strippedFxCount } = stripFxFromPromptMessages(messages);
    const { strippedCount: strippedHudCount } = stripHud ? stripHudFromPromptMessages(messages, { bareHudKeys }) : { strippedCount: 0 };

    let replacedA = 0;
    let replacedC = 0;
    let removedEmptyC = 0;

    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        if (typeof msg?.content === 'string') {
            let next = msg.content;
            let touchedC = false;

            const rA = replaceAllTokens(next, SENTINEL_A_TOKENS, zoneA);
            if (rA.hits > 0) {
                next = rA.next;
                replacedA++;
            }
            const rC = replaceAllTokens(next, SENTINEL_C_TOKENS, zoneC);
            if (rC.hits > 0) {
                next = rC.next;
                replacedC++;
                touchedC = true;
            }

            if (next !== msg.content) {
                const trimmed = next.trim();
                if (!trimmed && touchedC && !zoneC.trim()) {
                    // Remove empty Zone C shell cleanly so no blank system message is sent
                    messages.splice(i, 1);
                    removedEmptyC++;
                } else {
                    msg.content = trimmed;
                }
            }
        } else if (Array.isArray(msg?.content)) {
            let touchedC = false;
            let modified = false;

            for (let j = msg.content.length - 1; j >= 0; j--) {
                const part = msg.content[j];
                if (!part || part.type !== 'text' || typeof part.text !== 'string') continue;

                let next = part.text;
                let partTouchedC = false;

                const rA = replaceAllTokens(next, SENTINEL_A_TOKENS, zoneA);
                if (rA.hits > 0) {
                    next = rA.next;
                    replacedA++;
                }
                const rC = replaceAllTokens(next, SENTINEL_C_TOKENS, zoneC);
                if (rC.hits > 0) {
                    next = rC.next;
                    replacedC++;
                    touchedC = true;
                    partTouchedC = true;
                }

                if (next !== part.text) {
                    modified = true;
                    const trimmed = next.trim();
                    if (!trimmed && partTouchedC && !zoneC.trim()) {
                        msg.content.splice(j, 1);
                    } else {
                        part.text = trimmed;
                    }
                }
            }

            if (modified && touchedC && !zoneC.trim() && msg.content.length === 0) {
                messages.splice(i, 1);
                removedEmptyC++;
            }
        }
    }

    const appendedCount = pushAppended();

    return {
        applied: true,
        yielded: false,
        fallbackInjected: false,
        reason: 'ok',
        replacedA,
        replacedC,
        removedEmptyC,
        strippedHudCount,
        strippedFxCount,
        appendedCount,
        zoneAChars: zoneA.length,
        zoneCChars: zoneC.length,
    };
}

/** Builds a lightweight fingerprint of the opening prompt message so CHAT_COMPLETION_SETTINGS_READY only touches real Cadence turns. */
export function makePromptAnchor(messages) {
    if (!Array.isArray(messages)) return '';
    for (const m of messages) {
        if (typeof m?.content === 'string' && m.content.trim()) {
            return m.content.trim().slice(0, 160);
        }
        if (Array.isArray(m?.content)) {
            const tp = m.content.find(p => p && p.type === 'text' && typeof p.text === 'string' && p.text.trim());
            if (tp) return tp.text.trim().slice(0, 160);
        }
    }
    return '';
}

/**
 * Resolves effective per-model sampling parameters from PROVIDER_SAMPLING defaults
 * + VARIANT_SAMPLING (e.g. gemini:helium) + user overrides + Thai-Native length
 * + optional adaptive effortOverride and Fresh Swipe temperature micro-boost.
 * Priority: user overrides > VARIANT_SAMPLING > PROVIDER_SAMPLING.
 */
export function resolveSamplingProfile({
    family = null,
    variant = null,
    length = 'novel',
    overrides = {},
    hudEnabled = false,
    effortOverride = '',
    swipeBoost = 0,
} = {}) {
    const famKey = family && PROVIDER_SAMPLING[family] ? family : 'core';
    const famBase = PROVIDER_SAMPLING[famKey];
    const vBase = (family && variant && VARIANT_SAMPLING[`${family}:${variant}`]) || null;
    const base = vBase ? { ...famBase, ...vBase } : famBase;
    const ov = (family && overrides && typeof overrides === 'object' && overrides[family]) ? overrides[family] : {};

    const cleanEffortOverride = String(effortOverride ?? '').trim();
    const reasoningEffort = cleanEffortOverride || ov.reasoning_effort || base.reasoning_effort || 'low';
    const thinkingOff = reasoningEffort === 'off';

    const defaultTemp = (thinkingOff && Number.isFinite(base.temperature_no_thinking))
        ? base.temperature_no_thinking
        : base.temperature;
    let temperature = Number.isFinite(Number(ov.temperature)) ? Number(ov.temperature) : defaultTemp;

    // Fresh Swipe temperature micro-boost (NEVER touch Claude temperature when thinking is enabled!)
    const boost = Number(swipeBoost);
    if (Number.isFinite(boost) && boost > 0) {
        const isClaudeThinking = famKey === 'claude' && !thinkingOff;
        if (!isClaudeThinking) {
            const maxTemp = (famKey === 'gpt' || famKey === 'glm') ? 1.1 : 1.25;
            temperature = Math.round(Math.min(maxTemp, temperature + boost) * 100) / 100;
        }
    }

    const topP = Number.isFinite(Number(ov.top_p)) ? Number(ov.top_p) : base.top_p;
    const minP = Number.isFinite(Number(ov.min_p)) ? Number(ov.min_p) : (base.min_p || 0);

    // Length-aware max_tokens (respects user override, never below 4096 when HUD is active)
    let maxTokens;
    if (Number.isFinite(Number(ov.max_tokens))) {
        maxTokens = Math.round(Number(ov.max_tokens));
    } else if (length === 'full') {
        maxTokens = base.max_tokens_full || 24576;
    } else if (length === 'compact') {
        maxTokens = 12288;
    } else {
        // 'novel' and 'flow'
        maxTokens = base.openai_max_tokens || 16384;
    }
    if (hudEnabled && maxTokens < 4096) maxTokens = 4096;

    const verbosity = (length === 'novel' || length === 'full') ? 'high' : 'auto';

    return {
        family: famKey,
        variant: vBase ? variant : null,
        label: base.label,
        temperature,
        top_p: topP,
        min_p: minP,
        frequency_penalty: base.frequency_penalty ?? 0,
        presence_penalty: base.presence_penalty ?? 0,
        max_tokens: maxTokens,
        reasoning_effort: reasoningEffort,
        verbosity,
        omitTopP: Boolean(base.omitTopP) && !Number.isFinite(Number(ov.top_p)),
        omitPenalties: Boolean(base.omitPenalties),
    };
}

/**
 * Applies resolved per-model sampling parameters onto a SillyTavern CHAT_COMPLETION_SETTINGS_READY payload.
 * Provider-safe: omits top_p and penalties on Claude, omits min_p when 0, handles reasoning_effort cleanly,
 * and updates verbosity only when the payload already exposes a verbosity key.
 */
export function applyModelSamplingToSettings(
    payload,
    {
        family = null,
        variant = null,
        length = 'novel',
        overrides = {},
        hudEnabled = false,
        effortOverride = '',
        swipeBoost = 0,
    } = {},
) {
    if (!payload || typeof payload !== 'object') {
        return { applied: false, reason: 'invalid_payload', summary: '' };
    }

    const p = resolveSamplingProfile({ family, variant, length, overrides, hudEnabled, effortOverride, swipeBoost });

    payload.temperature = p.temperature;

    if (p.omitTopP) {
        delete payload.top_p;
    } else {
        payload.top_p = p.top_p;
    }

    if (p.min_p > 0) {
        payload.min_p = p.min_p;
    } else {
        delete payload.min_p;
    }

    if (p.omitPenalties) {
        delete payload.frequency_penalty;
        delete payload.presence_penalty;
    } else {
        payload.frequency_penalty = p.frequency_penalty;
        payload.presence_penalty = p.presence_penalty;
    }

    payload.max_tokens = p.max_tokens;
    if ('max_completion_tokens' in payload) {
        payload.max_completion_tokens = p.max_tokens;
    }

    if (p.reasoning_effort === 'off') {
        payload.include_reasoning = false;
        delete payload.reasoning_effort;
    } else if (p.reasoning_effort !== 'keep') {
        payload.reasoning_effort = p.reasoning_effort;
    }

    // Provider-Safe Guard: only set verbosity when ST/provider adapter already includes the key
    if ('verbosity' in payload && p.verbosity) {
        payload.verbosity = p.verbosity;
    }

    const parts = [
        `T=${p.temperature}`,
        p.omitTopP ? 'P=off' : `P=${p.top_p}`,
        p.min_p > 0 ? `minP=${p.min_p}` : '',
        p.presence_penalty > 0 && !p.omitPenalties ? `PP=${p.presence_penalty}` : '',
        `Max=${p.max_tokens}`,
        p.reasoning_effort !== 'keep' ? `Effort=${p.reasoning_effort}` : '',
        ('verbosity' in payload && p.verbosity) ? `Verb=${p.verbosity}` : '',
    ].filter(Boolean);

    return {
        applied: true,
        family: p.family,
        variant: p.variant,
        params: p,
        summary: parts.join(' · '),
    };
}

/** Builds a clean export JSON bundle of Cadence settings. */
export function exportConfigBundle(settings) {
    return {
        format: 'sillytavern-cadence',
        version: VERSION,
        exportedAt: new Date().toISOString(),
        settings: sanitizeSettings(settings),
    };
}

/** Parses and validates an imported Cadence settings bundle. */
export function importConfigBundle(raw) {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object') throw new Error('ไฟล์ไม่ถูกต้อง');
    const candidate = obj.format === 'sillytavern-cadence' && obj.settings ? obj.settings : obj;
    if (!candidate.global && !candidate.bots) {
        throw new Error('ไม่พบข้อมูลการตั้งค่าของ Cadence ในไฟล์นี้');
    }
    return sanitizeSettings(candidate);
}

/**
 * Pure Full Standby Mode check:
 * Returns false when Cadence is disabled OR when the active preset is known and not a Cadence preset.
 * Returns true while presetStatus is still unknown (cold boot before ST exposes chatCompletionSettings)
 * or when a Cadence preset is active.
 */
export function shouldCadenceBeActive({ enabled = true, presetStatus = null } = {}) {
    if (!enabled) return false;
    if (presetStatus?.known && !presetStatus?.hasCadencePreset) return false;
    return true;
}
