/**
 * Cadence — pure state, model detection, 3-tier cascade, beat mode, and
 * Type A sentinel prompt composition (zero DOM, zero SillyTavern imports).
 */

import {
    SENTINEL_A,
    SENTINEL_C,
    CORE_PROMPT,
    THINKING_HYGIENE_PROMPT,
    MODEL_ADAPTERS,
    FLASH_TIER_PATCH,
    THAI_PROSE_GUARD,
    STYLE_PROMPTS,
    RESISTANCE_PROMPTS,
    LENGTH_PROMPTS,
    POV_PROMPTS,
    BEAT_MODE_PROMPTS,
    buildWorldGroundingBlock,
} from './prompts.js';
import {
    sanitizeCustomFields,
    sanitizeCustomModules,
    resolveHudSchema,
    buildHudZoneAInstruction,
    stripHudFromPromptMessages,
} from './hud.js';

export const VERSION = '0.3.0';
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
            { value: 'card', label: 'ตามการ์ด' },
            { value: 'inner', label: 'อินเนอร์ลึก' },
            { value: 'camera', label: 'กล้องนอก' },
            { value: 'crisp', label: 'นิ่งคม' },
        ],
    },
    {
        key: 'resistance',
        label: 'แรงต้านตัวละคร',
        hint: 'กำหนดระดับการตั้งการ์ดหรือปะทะเมื่อถูกกดดัน (ค่าฐานไม่บิดคาร์บอท)',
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
        hint: 'กระชับ 3–5 ย่อหน้า · นิยายมาตรฐาน 6–9 ย่อหน้า · จัดเต็ม 10–14 ย่อหน้า',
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
]);

export const TOGGLE_KEYS = Object.freeze(TOGGLE_DEFS.map(d => d.key));

/** 5 Beat Modes shown on floating launcher and Quick Beat Bar. */
export const BEAT_MODES = Object.freeze([
    { id: 'auto', label: 'Auto', badge: '', title: 'เดินตามจังหวะเรื่องปกติ', icon: 'fa-wave-square', sticky: true },
    { id: 'hold', label: 'Hold Beat', badge: 'Hold', title: 'แช่ฉากปัจจุบัน หยุดการปาอีเวนต์หรือข้ามเวลา', icon: 'fa-anchor', sticky: true },
    { id: 'ready', label: 'Ready', badge: 'Ready', title: 'ไฟเขียวปาอีเวนต์ในเทิร์นนี้ (ดีดกลับ Auto อัตโนมัติ)', icon: 'fa-bolt', sticky: false },
    { id: 'drive', label: 'Drive', badge: 'Drive', title: 'ชงแรงดึงดูดและจังหวะใกล้ชิดโดยยังเคารพแรงต้าน', icon: 'fa-heart', sticky: true },
    { id: 'lust', label: 'Lust', badge: 'Lust', title: 'เร่งความเข้มข้นทางกายแบบนิยายผู้ใหญ่', icon: 'fa-fire-flame-curved', sticky: true },
]);

/** 8 standard ST Card Tags recommended by Cadence (aligned with Memory Hub modules). */
export const STANDARD_TAGS = Object.freeze([
    { name: 'Romance', th: 'โรแมนซ์', memHub: 'ความสัมพันธ์ / โรแมนซ์' },
    { name: 'Mystery', th: 'ปริศนา', memHub: 'ปริศนา / ความลับ' },
    { name: 'RPG', th: 'RPG', memHub: 'ระบบเกม / RPG' },
    { name: 'Politics', th: 'การเมือง', memHub: 'โลก / การเมือง / ฝ่าย' },
    { name: 'Slice of Life', th: 'ชีวิตประจำวัน', memHub: 'ชีวิตประจำวัน' },
    { name: 'Horror', th: 'สยองขวัญ', memHub: 'เอาชีวิตรอด / สยองขวัญ' },
    { name: 'Ensemble', th: 'หลายตัวละคร', memHub: 'หลายตัวละคร' },
    { name: 'Slow-Burn', th: 'ค่อยเป็นค่อยไป', memHub: '' },
]);

export const DEFAULT_GLOBAL_TOGGLES = Object.freeze({
    writingStyle: 'card',
    resistance: 'card',
    length: 'novel',
    pov: 'card',
    modelAdapter: 'auto',
    thaiGuard: 'auto',
    antiRut: 'on',
    hudBundle: 'off',
});

export const DEFAULT_GROUNDING = Object.freeze({
    theme_tone: '',
    period_era: '',
    setting: '',
    logic_boundaries: '',
});

export const DEFAULT_OPPOSITION = Object.freeze({
    kind: 'person',     // person | faction | situation
    depth: 'surface',   // surface | active | hidden
    zone_a_text: '',    // public shell (or faint atmosphere in hidden mode)
    ouroboros_seed_en: '', // hidden agenda/arc for Ouroboros
});

export const DEFAULT_HUD_CUSTOM = Object.freeze({
    modules: { scene: true, vibe: false, rpg: false },
    fields: [],
});

export const DEFAULTS = Object.freeze({
    enabled: true,
    thinkingHygiene: true,
    launcher: true,
    launcherSize: 46,
    launcherShape: 'circle',
    launcherPos: { x: 1, y: 0.48, edge: 'right' },
    lastTab: 'rhythm',
    preflightProfile: 'main',
    oppositionProfile: 'main',
    scanScope: 'core',
    scanCharLimit: 24000,
    global: { ...DEFAULT_GLOBAL_TOGGLES },
    hudCustom: { modules: { scene: true, vibe: false, rpg: false }, fields: [] },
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
        return { raw: '', family: null, isFlash: false, defaultThaiGuard: 'light' };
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

    // Require non-letter boundaries so "gemini" never false-matches "mini".
    const isFlash = /(?:^|[^a-z])(flash|mini|lite)(?:$|[^a-z])/i.test(target);
    const defaultThaiGuard = family ? MODEL_ADAPTERS[family].defaultThaiGuard : 'light';

    return { raw, family, isFlash, defaultThaiGuard };
}

/** Validates a toggle option value for a given key (optionally allowing 'inherit'). */
export function isValidToggleValue(key, value, { allowInherit = false } = {}) {
    if (allowInherit && value === INHERIT) return true;
    const def = TOGGLE_DEFS.find(d => d.key === key);
    if (!def) return false;
    return def.options.some(o => o.value === value);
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

export function sanitizeOpposition(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const kind = ['person', 'faction', 'situation'].includes(src.kind) ? src.kind : 'person';
    const depth = ['surface', 'active', 'hidden'].includes(src.depth) ? src.depth : 'surface';
    return {
        kind,
        depth,
        zone_a_text: String(src.zone_a_text ?? ''),
        ouroboros_seed_en: String(src.ouroboros_seed_en ?? ''),
    };
}

export function sanitizeHudCustom(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        modules: sanitizeCustomModules(src.modules),
        fields: sanitizeCustomFields(src.fields),
    };
}

export function sanitizeBotEntry(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        toggles: sanitizeToggleLayer(src.toggles, { isGlobal: false }),
        grounding: sanitizeGrounding(src.grounding),
        opposition: sanitizeOpposition(src.opposition),
        hudCustom: src.hudCustom ? sanitizeHudCustom(src.hudCustom) : null,
        hudForceEnable: Boolean(src.hudForceEnable),
    };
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
        beatMode: validBeat,
        toggles: sanitizeToggleLayer(src.toggles, { isGlobal: false }),
        grounding: src.grounding ? sanitizeGrounding(src.grounding) : null,
        opposition: src.opposition ? sanitizeOpposition(src.opposition) : null,
        hudCustom: src.hudCustom ? sanitizeHudCustom(src.hudCustom) : null,
        hudForceEnable: typeof src.hudForceEnable === 'boolean' ? src.hudForceEnable : null,
        antiRutCooldowns: cooldowns,
    };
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

    const scanLimitNum = Number(src.scanCharLimit);
    return {
        enabled: src.enabled !== false,
        thinkingHygiene: src.thinkingHygiene !== false,
        launcher: src.launcher !== false,
        launcherSize: Number.isFinite(Number(src.launcherSize)) ? Math.min(72, Math.max(32, Math.round(Number(src.launcherSize)))) : DEFAULTS.launcherSize,
        launcherShape: ['circle', 'rounded', 'square', 'drop'].includes(src.launcherShape) ? src.launcherShape : 'circle',
        launcherPos: pos,
        lastTab: ['rhythm', 'world', 'hud'].includes(src.lastTab) ? src.lastTab : 'rhythm',
        preflightProfile: String(src.preflightProfile || 'main'),
        oppositionProfile: String(src.oppositionProfile || 'main'),
        scanScope: ['core', 'full', 'custom'].includes(src.scanScope) ? src.scanScope : 'core',
        scanCharLimit: Number.isFinite(scanLimitNum) && scanLimitNum >= 0 ? Math.round(scanLimitNum) : DEFAULTS.scanCharLimit,
        global: sanitizeToggleLayer(src.global, { isGlobal: true }),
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
            useFlashPatch,
            activeThaiGuard,
        },
    };
}

/** Resolves effective World Grounding (Chat override field-by-field over Bot grounding). */
export function resolveWorldData(botEntry, chatMeta) {
    const bg = sanitizeGrounding(botEntry?.grounding);
    const cg = chatMeta?.grounding ? sanitizeGrounding(chatMeta.grounding) : null;
    const grounding = {
        theme_tone: (cg?.theme_tone || '').trim() || bg.theme_tone,
        period_era: (cg?.period_era || '').trim() || bg.period_era,
        setting: (cg?.setting || '').trim() || bg.setting,
        logic_boundaries: (cg?.logic_boundaries || '').trim() || bg.logic_boundaries,
    };

    const bo = sanitizeOpposition(botEntry?.opposition);
    const co = chatMeta?.opposition ? sanitizeOpposition(chatMeta.opposition) : null;
    const hasChatOpp = co && (co.zone_a_text.trim() || co.ouroboros_seed_en.trim());
    const opposition = hasChatOpp ? co : bo;

    return { grounding, opposition };
}

/**
 * Resolves effective HUD schema (3-tier custom modules/fields + Auto-Yield on built-in bot engines).
 */
export function resolveEffectiveHud({ settings, botEntry, chatMeta, resolved, builtinEngine } = {}) {
    const bundle = resolved?.effective?.hudBundle || 'off';
    const customCfg = chatMeta?.hudCustom || botEntry?.hudCustom || settings?.hudCustom || DEFAULT_HUD_CUSTOM;
    const forceEnable = typeof chatMeta?.hudForceEnable === 'boolean'
        ? chatMeta.hudForceEnable
        : Boolean(botEntry?.hudForceEnable);

    const autoYielded = Boolean(builtinEngine?.detected) && !forceEnable && bundle !== 'off';
    const schema = autoYielded
        ? resolveHudSchema({ bundle: 'off' })
        : resolveHudSchema({
            bundle,
            customModules: customCfg.modules,
            customFields: customCfg.fields,
        });

    return {
        schema,
        configuredBundle: bundle,
        customCfg: sanitizeHudCustom(customCfg),
        autoYielded,
        autoYieldReason: builtinEngine?.reason || '',
        forceEnable,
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

/**
 * Composes Zone A (Static Prefix — stays identical across turns for full prompt caching).
 */
export function composeZoneA(resolved, { grounding, opposition, thinkingHygiene = true, hudSchema = null } = {}) {
    const eff = resolved.effective;
    const blocks = [CORE_PROMPT];

    if (thinkingHygiene) {
        blocks.push(THINKING_HYGIENE_PROMPT);
    }

    if (eff.activeAdapter && MODEL_ADAPTERS[eff.activeAdapter]) {
        blocks.push(MODEL_ADAPTERS[eff.activeAdapter].zoneA);
    }
    if (eff.useFlashPatch) {
        blocks.push(FLASH_TIER_PATCH.zoneA);
    }

    const guardText = THAI_PROSE_GUARD[eff.activeThaiGuard] || '';
    if (guardText) blocks.push(guardText);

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

    if (hudSchema?.enabled) {
        const hudRule = buildHudZoneAInstruction(hudSchema);
        if (hudRule) blocks.push(hudRule);
    }

    return blocks.filter(Boolean).join('\n\n');
}

/**
 * Composes Zone C (Dynamic Tail — safe to change per turn without invalidating Zone A/B cache).
 * Order matches Spec Section 2: [Current Scene State] -> [Scene Director: Beat Mode] -> [Craft Reminder].
 */
export function composeZoneC(resolved, { beatMode = 'auto', hudStateBlock = '', extraBlocks = [] } = {}) {
    const eff = resolved.effective;
    const blocks = [];

    const cleanHudState = String(hudStateBlock ?? '').trim();
    if (cleanHudState) blocks.push(cleanHudState);

    const beatText = BEAT_MODE_PROMPTS[beatMode] || '';
    if (beatText) blocks.push(beatText);

    const gateParts = [];
    if (eff.activeAdapter && MODEL_ADAPTERS[eff.activeAdapter]?.zoneCGate) {
        gateParts.push(MODEL_ADAPTERS[eff.activeAdapter].zoneCGate);
    }
    if (eff.useFlashPatch && FLASH_TIER_PATCH.zoneCGate) {
        gateParts.push(FLASH_TIER_PATCH.zoneCGate);
    }
    const lenReminder = LENGTH_PROMPTS[eff.length]?.zoneCReminder;
    if (lenReminder) gateParts.push(lenReminder);

    if (gateParts.length > 0) {
        blocks.push(`[Craft Reminder]\n${gateParts.join(' ')}`);
    }

    for (const extra of extraBlocks) {
        const clean = String(extra ?? '').trim();
        if (clean) blocks.push(clean);
    }

    return blocks.filter(Boolean).join('\n\n');
}

/**
 * Type A Sentinel Injection with Safe Auto-Yield + Cache-Safe Zone B <hud> Strip.
 * Mutates `messages` in-place ONLY if at least one Cadence sentinel marker is present.
 * Strips <hud> from chat history BEFORE replacing Zone A / Zone C sentinels so Zone A/C stay intact.
 *
 * @param {Array<{role?:string, content?:string|Array}>} messages
 * @param {{ zoneA: string, zoneC: string, stripHud?: boolean }} payload
 */
export function applyCadenceToPromptMessages(messages, { zoneA = '', zoneC = '', stripHud = true } = {}) {
    if (!Array.isArray(messages)) {
        return { applied: false, yielded: true, reason: 'invalid_messages', replacedA: 0, replacedC: 0, removedEmptyC: 0, strippedHudCount: 0 };
    }

    const hasSentinel = messages.some(m => typeof m?.content === 'string' && (m.content.includes(SENTINEL_A) || m.content.includes(SENTINEL_C)));
    if (!hasSentinel) {
        return { applied: false, yielded: true, reason: 'no_sentinel', replacedA: 0, replacedC: 0, removedEmptyC: 0, strippedHudCount: 0 };
    }

    // Strip all <hud> blocks from Zone B chat history BEFORE sentinel replacement (keeps Zone A/C untouched)
    const { strippedCount: strippedHudCount } = stripHud ? stripHudFromPromptMessages(messages) : { strippedCount: 0 };

    let replacedA = 0;
    let replacedC = 0;
    let removedEmptyC = 0;

    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        if (typeof msg?.content !== 'string') continue;

        let next = msg.content;
        let touchedC = false;

        if (next.includes(SENTINEL_A)) {
            next = next.split(SENTINEL_A).join(zoneA);
            replacedA++;
        }
        if (next.includes(SENTINEL_C)) {
            next = next.split(SENTINEL_C).join(zoneC);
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
    }

    return {
        applied: true,
        yielded: false,
        reason: 'ok',
        replacedA,
        replacedC,
        removedEmptyC,
        strippedHudCount,
        zoneAChars: zoneA.length,
        zoneCChars: zoneC.length,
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
