/**
 * Cadence — Phase 2 Composable <hud> Parser, Fold Engine, Auto-Yield, and Zero-Flash Mask.
 * Pure logic (zero DOM, zero SillyTavern imports) so everything runs under `node --test`.
 */

/** EOF-safe streaming mask: hides complete/unclosed <hud> & <cad_cue>, and partial <h..<hud / <c..<cad_cue at EOF. */
export const HUD_STREAM_MASK_RE = /(?:^|\n)[ \t]*(?:(?:```|~~~)[a-z0-9_-]*\s*\n?)?(?:(?:<|&lt;)hud\b[^>\&]*(?:>|&gt;)[\s\S]*?(?:(?:<|&lt;)\/hud(?:>|&gt;)(?:\s*(?:```|~~~))?|$)|(?:<|&lt;)h(?:u(?:d)?)?$|(?:<|&lt;)cad_cue\b[^>\&]*(?:>|&gt;)[\s\S]*?(?:(?:<|&lt;)\/cad_cue(?:>|&gt;)(?:\s*(?:```|~~~))?|$)|(?:<|&lt;)c(?:a(?:d(?:_(?:c(?:u(?:e)?)?)?)?)?)?$)/gi;

/** Final display & API strip mask: hides complete or truncated <hud> and <cad_cue> blocks with optional code fences. */
export const HUD_FINAL_HIDE_RE = /[ \t]*(?:\r?\n)*(?:(?:```|~~~)[a-z0-9_-]*\s*\n?)?(?:(?:<|&lt;)hud\b[^>\&]*(?:>|&gt;)[\s\S]*?(?:(?:<|&lt;)\/hud(?:>|&gt;)(?:\s*(?:```|~~~))?|$)|(?:<|&lt;)cad_cue\b[^>\&]*(?:>|&gt;)[\s\S]*?(?:(?:<|&lt;)\/cad_cue(?:>|&gt;)(?:\s*(?:```|~~~))?|$))/gi;

const THINK_BLOCK_RE = /<(?:think|thought|reasoning)\b[^>]*>[\s\S]*?(?:<\/(?:think|thought|reasoning)>|$)/gi;

export const HUD_MODULES = Object.freeze({
    scene: Object.freeze({
        id: 'scene',
        label: 'A. Scene (ฉาก)',
        keys: ['loc', 'time', 'cast', 'pos'],
    }),
    vibe: Object.freeze({
        id: 'vibe',
        label: 'B. Vibe (บรรยากาศ)',
        keys: ['outfit', 'mood', 'dist', 'note'],
    }),
    rpg: Object.freeze({
        id: 'rpg',
        label: 'C. RPG (สเตตัส/ไอเทม)',
        keys: ['hp', 'mp', 'st', 'hand', 'inv', 'gold'],
    }),
});

const BUILTIN_HUD_KEYS = Object.values(HUD_MODULES).flatMap(module => module.keys);

export const CUSTOM_FIELD_TYPES = Object.freeze(['bar', 'counter', 'list', 'text']);

const KEY_ALIASES = Object.freeze({
    location: 'loc',
    place: 'loc',
    clock: 'time',
    characters: 'cast',
    chars: 'cast',
    position: 'pos',
    posture: 'pos',
    clothes: 'outfit',
    attire: 'outfit',
    distance: 'dist',
    proximity: 'dist',
    status: 'st',
    state: 'st',
    holding: 'hand',
    weapon: 'hand',
    inventory: 'inv',
    items: 'inv',
    bag: 'inv',
    money: 'gold',
    coin: 'gold',
    coins: 'gold',
});

/** Sanitizes up to 3 user-defined custom HUD fields. */
export function sanitizeCustomFields(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const key = String(item.key ?? '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '')
            .slice(0, 16);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const type = CUSTOM_FIELD_TYPES.includes(item.type) ? item.type : 'text';
        const label = String(item.label ?? '').trim().slice(0, 24) || key;
        out.push({ key, label, type });
        if (out.length >= 3) break;
    }
    return out;
}

export const DEFAULT_HUD_ORDER = Object.freeze(['scene', 'vibe', 'rpg', 'custom', 'cad_cue']);

/** Sanitizes HUD module display order so all 5 module IDs appear once in valid order. */
export function sanitizeHudOrder(raw) {
    const out = [];
    if (Array.isArray(raw)) {
        for (const item of raw) {
            const id = String(item ?? '').trim().toLowerCase();
            if (DEFAULT_HUD_ORDER.includes(id) && !out.includes(id)) {
                out.push(id);
            }
        }
    }
    for (const id of DEFAULT_HUD_ORDER) {
        if (!out.includes(id)) out.push(id);
    }
    return out;
}

/** Sanitizes the custom module checklist used when hudBundle === 'custom'. */
export function sanitizeCustomModules(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        scene: src.scene !== false,
        vibe: Boolean(src.vibe),
        rpg: Boolean(src.rpg),
        custom: src.custom === undefined ? undefined : Boolean(src.custom),
        cad_cue: Boolean(src.cad_cue),
    };
}

/** Derives the active module booleans for a given bundle + custom config. */
export function bundleToModuleFlags(bundle = 'off', customCfg = null) {
    const cm = sanitizeCustomModules(customCfg?.modules);
    const fields = sanitizeCustomFields(customCfg?.fields);
    if (bundle === 'off') return { scene: false, vibe: false, rpg: false, custom: false, cad_cue: false };
    if (bundle === 'scene') return { scene: true, vibe: false, rpg: false, custom: false, cad_cue: false };
    if (bundle === 'romance') return { scene: true, vibe: true, rpg: false, custom: false, cad_cue: false };
    if (bundle === 'rpg') return { scene: true, vibe: false, rpg: true, custom: false, cad_cue: false };
    if (bundle === 'custom') {
        const customOn = cm.custom === undefined ? fields.length > 0 : Boolean(cm.custom);
        return {
            scene: Boolean(cm.scene),
            vibe: Boolean(cm.vibe),
            rpg: Boolean(cm.rpg),
            custom: customOn,
            cad_cue: Boolean(cm.cad_cue),
        };
    }
    return { scene: false, vibe: false, rpg: false, custom: false, cad_cue: false };
}

/** Maps 5 independent module booleans back to the cleanest hudBundle value. */
export function moduleFlagsToBundle(flags = {}) {
    const scene = Boolean(flags.scene);
    const vibe = Boolean(flags.vibe);
    const rpg = Boolean(flags.rpg);
    const custom = Boolean(flags.custom);
    const cadCue = Boolean(flags.cad_cue);
    if (!scene && !vibe && !rpg && !custom && !cadCue) return 'off';
    if (scene && !vibe && !rpg && !custom && !cadCue) return 'scene';
    if (scene && vibe && !rpg && !custom && !cadCue) return 'romance';
    if (scene && !vibe && rpg && !custom && !cadCue) return 'rpg';
    // Any multi-combo (e.g. Romance + RPG together), non-scene combo, Custom, or Scene Cue enabled -> 'custom'
    return 'custom';
}

/**
 * Resolves active HUD schema from bundle + custom settings (preserving module order).
 * @param {{ bundle?: string, customModules?: any, customFields?: any[], customOrder?: string[] }} cfg
 */
export function resolveHudSchema({ bundle = 'off', customModules, customFields, customOrder } = {}) {
    const order = sanitizeHudOrder(customOrder);
    if (!bundle || bundle === 'off') {
        return { enabled: false, bundle: 'off', modules: [], customFields: [], order, keys: [], cueEnabled: false };
    }

    const active = new Set();
    let fields = [];
    let customEnabled = false;
    let cueEnabled = false;

    if (bundle === 'scene') {
        active.add('scene');
    } else if (bundle === 'romance') {
        active.add('scene');
        active.add('vibe');
    } else if (bundle === 'rpg') {
        active.add('scene');
        active.add('rpg');
    } else if (bundle === 'custom') {
        const cm = sanitizeCustomModules(customModules);
        const allFields = sanitizeCustomFields(customFields);
        customEnabled = cm.custom === undefined ? allFields.length > 0 : Boolean(cm.custom);
        cueEnabled = Boolean(cm.cad_cue);
        if (cm.scene) active.add('scene');
        if (cm.vibe) active.add('vibe');
        if (cm.rpg) active.add('rpg');
        if (cueEnabled) active.add('cad_cue');
        fields = customEnabled ? allFields : [];
        if (!active.size && !fields.length && !customEnabled) active.add('scene');
    } else {
        return { enabled: false, bundle: 'off', modules: [], customFields: [], order, keys: [], cueEnabled: false };
    }

    const modules = order.filter(id => id !== 'custom' && active.has(id));
    const keys = [];
    for (const id of order) {
        if (id === 'custom') {
            for (const f of fields) {
                if (!keys.includes(f.key)) keys.push(f.key);
            }
        } else if (id !== 'cad_cue' && active.has(id) && HUD_MODULES[id]?.keys) {
            for (const k of HUD_MODULES[id].keys) {
                if (!keys.includes(k)) keys.push(k);
            }
        }
    }

    return { enabled: true, bundle, modules, customFields: fields, order, keys, cueEnabled };
}

/** Removes <think>/<thought>/<reasoning> blocks so HUD parsing ignores reasoning drafts. */
export function stripThinkingBlocks(text) {
    return String(text ?? '').replace(THINK_BLOCK_RE, '');
}

const HUD_TAG_RE = /(?:<|&lt;)\/?hud\b[^>&]*(?:>|&gt;)/i;
const CUE_BLOCK_RE = /(?:<|&lt;)cad_cue\b[^>&]*(?:>|&gt;)([\s\S]*?)((?:<|&lt;)\/cad_cue(?:>|&gt;)|$)/gi;
const PARTIAL_CUE_TAIL_RE = /(?:^|\n)[ \t]*(?:(?:```|~~~)[a-z0-9_-]*[ \t]*\r?\n)?[ \t]*(?:<|&lt;)c(?:a(?:d(?:_(?:c(?:u(?:e)?)?)?)?)?)?$/i;
const FENCE_LINE_RE = /^[ \t]*(```|~~~)([a-z0-9_-]*)[ \t]*\r?$/gim;
const CLOSING_FENCE_TAIL_RE = /(?:^|(?<=\n))[ \t]*(```|~~~)[ \t]*$/;
const HUD_PAIR_RE = /^(\*{1,2})?([a-zA-Z0-9_ -]{1,24})(?:\1\s*[:：]|\s*[:：]\1)\s*([\s\S]*)$/;
// Split before a new key, leaving literal pipes in values intact.
const HUD_PIPE_SPLIT_RE = /\s*\|\s*(?=\*{0,2}[a-zA-Z0-9_\u0E00-\u0E7F -]{1,24}\*{0,2}\s*[:：])/;

function findTrailingOpeningFence(text) {
    const tail = text.trimEnd();
    if (!/(?:^|\n)[ \t]*(?:```|~~~)[a-z0-9_-]*[ \t]*$/i.test(tail)) return null;

    let open = null;
    for (const fence of tail.matchAll(FENCE_LINE_RE)) {
        if (!open) open = fence;
        else if (open[1] === fence[1] && !fence[2]) open = null;
    }
    return open && open.index + open[0].length === tail.length ? open : null;
}

function canonicalHudKey(key) {
    const normalized = key.trim().toLowerCase().replace(/\s+/g, '_');
    return Object.hasOwn(KEY_ALIASES, normalized) ? KEY_ALIASES[normalized] : normalized;
}

/**
 * Finds an unwrapped HUD suffix outside reasoning. The body offsets refer to the
 * original text. Optional strip offsets also include a matching pair of fences.
 */
const FX1_RESERVED_LINE_RE = /^[ \t]{0,3}::cadfx1\|[^\r\n]*(?:\r?\n|$)/gm;

export function extractBareTrailingHud(text, { allowedKeys = BUILTIN_HUD_KEYS, streaming = false } = {}) {
    if (!Array.isArray(allowedKeys) || !allowedKeys.length) return null;
    const raw = String(text ?? '');
    // Blank reasoning and reserved fx1 lines at the same offsets so consumers can slice the original message.
    const visible = raw
        .replace(THINK_BLOCK_RE, block => block.replace(/[^\r\n]/g, ' '))
        .replace(FX1_RESERVED_LINE_RE, line => line.replace(/[^\r\n]/g, ' '));
    if (HUD_TAG_RE.test(visible)) return null;

    const allowed = new Set(allowedKeys.map(canonicalHudKey));
    const keyNames = [...allowed, ...Object.keys(KEY_ALIASES).filter(alias => allowed.has(KEY_ALIASES[alias]))];
    let tail = visible.trimEnd();
    if (streaming) tail = tail.replace(PARTIAL_CUE_TAIL_RE, '').trimEnd();

    const cueTail = tail.replace(CLOSING_FENCE_TAIL_RE, '').trimEnd();
    const lastCue = [...cueTail.matchAll(CUE_BLOCK_RE)].at(-1);
    if (lastCue && lastCue.index + lastCue[0].length === cueTail.length) {
        if (!lastCue[2] && !streaming) return null;
        tail = tail.slice(0, lastCue.index).trimEnd();
        const cueFence = findTrailingOpeningFence(tail);
        if (cueFence) tail = tail.slice(0, cueFence.index).trimEnd();
    }

    const fenceEnd = tail.length;
    const closingFence = tail.match(CLOSING_FENCE_TAIL_RE);
    if (closingFence) tail = tail.slice(0, closingFence.index).trimEnd();
    if (!tail) return null;

    const endIndex = tail.length;
    let startIndex = endIndex;
    const distinctKeys = new Set();
    const lines = [];
    let hasPartialKey = false;
    let lineEnd = endIndex;

    while (lineEnd > 0) {
        const lineStart = tail.lastIndexOf('\n', lineEnd - 1) + 1;
        const line = tail.slice(lineStart, lineEnd).trim();
        if (!line || line !== raw.slice(lineStart, lineEnd).trim() || /(?:<|&lt;)\//i.test(line)) break;

        const isStreamingTail = streaming && !lines.length;
        const parts = line.split(HUD_PIPE_SPLIT_RE);
        const keys = parts.map((part, index) => {
            const match = part.trim().match(HUD_PAIR_RE);
            if (!match || (!match[3].trim() && !(isStreamingTail && index === parts.length - 1))) return null;
            const key = canonicalHudKey(match[2]);
            return allowed.has(key) ? key : null;
        });
        if (keys.every(key => key !== null)) {
            keys.forEach(key => distinctKeys.add(key));
        } else {
            const prefix = line.replace(/^\*{1,2}|\*{1,2}$/g, '').toLowerCase();
            if (!isStreamingTail || !prefix || !keyNames.some(key => key.startsWith(prefix))) break;
            hasPartialKey = true;
        }

        lines.push(line);
        startIndex = lineStart;
        lineEnd = lineStart - 1;
    }

    if (distinctKeys.size < 2 || (hasPartialKey && lines.length < 3)) return null;
    const result = { body: raw.slice(startIndex, endIndex).trim(), lines: lines.reverse(), startIndex, endIndex };
    if (closingFence && !raw.slice(endIndex, closingFence.index).trim()) {
        const openingFence = findTrailingOpeningFence(raw.slice(0, startIndex));
        if (openingFence?.[1] === closingFence[1]) {
            result.stripStartIndex = openingFence.index;
            result.stripEndIndex = fenceEnd;
        }
    }
    return result;
}

/**
 * Extracts the inner body of the LAST <hud>...</hud> block outside thinking tags.
 * Tolerates unclosed tags and uses a validated bare suffix when the wrapper is absent.
 */
export function extractHudRaw(text, { allowedKeys } = {}) {
    const visible = stripThinkingBlocks(text).replace(FX1_RESERVED_LINE_RE, '');
    const re = /(?:<|&lt;)hud\b[^>&]*(?:>|&gt;)([\s\S]*?)(?:(?:<|&lt;)\/hud(?:>|&gt;)|$)/gi;
    let lastMatch = null;
    for (const match of visible.matchAll(re)) lastMatch = match;
    if (!lastMatch) return extractBareTrailingHud(text, { allowedKeys })?.body ?? null;

    const body = /^&lt;hud/i.test(lastMatch[0]) ? decodeBasicHtmlEntities(lastMatch[1]) : lastMatch[1];
    return body
        .replace(/^\s*(?:```|~~~)[a-z0-9_-]*\s*\n?/i, '')
        .replace(/\n?\s*(?:```|~~~)\s*$/i, '')
        .trim();
}

/**
 * Tolerant Key-Value parser supporting newline or `|` delimiters and Thai/ASCII colons.
 * @returns {Record<string, string>}
 */
export function parseHudEntries(raw) {
    const out = {};
    if (!raw) return out;

    const lines = String(raw).split(/\r?\n/);
    const chunks = [];

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parts = trimmed.split(HUD_PIPE_SPLIT_RE);
        for (const p of parts) {
            const s = p.trim();
            if (s) chunks.push(s);
        }
    }

    let lastKey = null;
    for (const chunk of chunks) {
        const m = chunk.match(HUD_PAIR_RE);
        if (m) {
            const key = canonicalHudKey(m[2]);
            const val = m[3].trim();
            out[key] = val;
            lastKey = key;
        } else if (lastKey) {
            // Continuation line for the previous key
            out[lastKey] = `${out[lastKey]} ${chunk}`.trim();
        }
    }

    return out;
}

/** Parses cast into Active and Ambient lists when tagged, else puts entries in Active. */
export function parseCastValue(raw) {
    const str = String(raw ?? '').trim();
    if (!str) return { active: [], ambient: [], raw: '' };

    const active = [];
    const ambient = [];

    // Support "Active: A, B; Ambient: C" style
    const splitLabeled = str.match(/active\s*[:：]\s*([^;]+)(?:[;]\s*ambient\s*[:：]\s*(.+))?/i);
    if (splitLabeled) {
        for (const n of splitLabeled[1].split(/[,،、]/).map(s => s.trim()).filter(Boolean)) active.push(n);
        if (splitLabeled[2]) {
            for (const n of splitLabeled[2].split(/[,،、]/).map(s => s.trim()).filter(Boolean)) ambient.push(n);
        }
        return { active, ambient, raw: str };
    }

    const parts = str.split(/[,،、]/).map(s => s.trim()).filter(Boolean);
    for (const p of parts) {
        if (/[\[(]\s*(?:ambient|bg|background|ฉากหลัง)\s*[\])]/i.test(p)) {
            ambient.push(p.replace(/\s*[\[(]\s*(?:ambient|bg|background|ฉากหลัง)\s*[\])]\s*/gi, '').trim());
        } else {
            active.push(p.replace(/\s*[\[(]\s*(?:active|หลัก|โฟกัส)\s*[\])]\s*/gi, '').trim());
        }
    }
    return { active: active.filter(Boolean), ambient: ambient.filter(Boolean), raw: str };
}

/** Folds a bar metric (`82/100`, `82/100 (-10)`, `-10`, `+15`). */
export function foldBarMetric(prev, raw) {
    const s = String(raw ?? '').trim();
    if (!s) return prev || null;

    // Pattern 1: "82/100 (-10)" or "82/100" (allow 0/0 so absent pools stay 0/0)
    const snap = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)(?:\s*\(\s*([+-]\d+(?:\.\d+)?)\s*\))?/);
    if (snap) {
        const current = Number(snap[1]);
        const max = Math.max(0, Number(snap[2]));
        const explicitDelta = snap[3] !== undefined ? Number(snap[3]) : null;
        const delta = explicitDelta !== null
            ? explicitDelta
            : (prev && Number.isFinite(prev.current) ? current - prev.current : 0);
        return { current, max, delta, raw: s };
    }

    // Pattern 2: pure delta "+15" or "-10"
    const deltaOnly = s.match(/^([+-]\d+(?:\.\d+)?)$/);
    if (deltaOnly) {
        const delta = Number(deltaOnly[1]);
        const baseMax = prev && Number.isFinite(prev.max) ? prev.max : 100;
        const baseCur = prev && Number.isFinite(prev.current) ? prev.current : baseMax;
        const current = baseMax > 0
            ? Math.max(0, Math.min(baseMax, baseCur + delta))
            : Math.max(0, baseCur + delta);
        return { current, max: baseMax, delta, raw: `${current}/${baseMax}` };
    }

    // Pattern 3: bare number "82"
    const num = s.match(/^(\d+(?:\.\d+)?)$/);
    if (num) {
        const current = Number(num[1]);
        const max = prev?.max || Math.max(100, current);
        const delta = prev && Number.isFinite(prev.current) ? current - prev.current : 0;
        return { current, max, delta, raw: s };
    }

    return { current: prev?.current ?? 0, max: prev?.max ?? 100, delta: 0, raw: s };
}

/** Folds a numeric counter (`350`, `350 (+50)`, `+50`, `-20`, `=100`). */
export function foldCounterMetric(prev, raw) {
    const s = String(raw ?? '').trim();
    if (!s) return prev || null;

    // Pattern: "350 (+50)" or "=350"
    const snap = s.match(/^=?\s*(-?\d+(?:\.\d+)?)(?:\s*\(\s*([+-]\d+(?:\.\d+)?)\s*\))?(?:\s*(.*))?$/);
    const pureDelta = s.match(/^([+-]\d+(?:\.\d+)?)(?:\s*(.*))?$/);

    if (pureDelta && !s.startsWith('=')) {
        const delta = Number(pureDelta[1]);
        const unit = (pureDelta[2] || prev?.unit || '').trim();
        const base = prev && Number.isFinite(prev.value) ? prev.value : 0;
        const value = base + delta;
        return { value, delta, unit, raw: unit ? `${value} ${unit}` : String(value) };
    }

    if (snap) {
        const value = Number(snap[1]);
        const explicitDelta = snap[2] !== undefined ? Number(snap[2]) : null;
        const unit = (snap[3] || prev?.unit || '').trim();
        const delta = explicitDelta !== null
            ? explicitDelta
            : (prev && Number.isFinite(prev.value) ? value - prev.value : 0);
        return { value, delta, unit, raw: s };
    }

    return { value: prev?.value ?? 0, delta: 0, unit: prev?.unit ?? '', raw: s };
}

const EMPTY_LIST_TOKENS = new Set(['-', 'none', 'empty', 'ไม่มี', 'ว่าง', 'ไม่มีเปลี่ยนแปลง', 'unchanged']);

/**
 * Folds a list metric (`+มีดสั้น, -ยาห้ามเลือด` delta OR `=มีดสั้น, โคมไฟ` replace OR plain snapshot).
 * @param {string[]} prevList
 * @param {string} raw
 * @returns {{ items: string[], added: string[], removed: string[] }}
 */
export function foldListMetric(prevList, raw) {
    const items = Array.isArray(prevList) ? [...prevList] : [];
    const added = [];
    const removed = [];
    const s = String(raw ?? '').trim();

    if (!s || EMPTY_LIST_TOKENS.has(s.toLowerCase())) {
        return { items, added, removed };
    }

    // Explicit full replacement with `=` prefix
    if (s.startsWith('=')) {
        const body = s.slice(1).trim();
        if (!body || EMPTY_LIST_TOKENS.has(body.toLowerCase())) {
            return { items: [], added: [], removed: items };
        }
        const next = body.split(/[,،、]/).map(x => x.trim()).filter(Boolean);
        return { items: next, added: next, removed: [] };
    }

    const tokens = s.split(/[,،、]/).map(x => x.trim()).filter(Boolean);
    const hasDeltaPrefix = tokens.some(t => t.startsWith('+') || t.startsWith('-'));

    if (!hasDeltaPrefix) {
        // Snapshot replacement (e.g. "st: ปกติ" or initial "inv: มีดสั้น, โคมไฟ")
        return { items: tokens, added: [], removed: [] };
    }

    const lc = x => x.trim().toLowerCase();
    for (const tok of tokens) {
        if (tok.startsWith('+')) {
            const name = tok.slice(1).trim();
            if (!name) continue;
            if (!items.some(x => lc(x) === lc(name))) {
                items.push(name);
            }
            added.push(name);
        } else if (tok.startsWith('-')) {
            const name = tok.slice(1).trim();
            if (!name) continue;
            const idx = items.findIndex(x => lc(x) === lc(name));
            if (idx !== -1) {
                items.splice(idx, 1);
            }
            removed.push(name);
        } else if (tok && !EMPTY_LIST_TOKENS.has(lc(tok))) {
            if (!items.some(x => lc(x) === lc(tok))) {
                items.push(tok);
                added.push(tok);
            }
        }
    }

    return { items, added, removed };
}

/**
 * Extension-Folded State: folds <hud> blocks from message 0..N in chat order.
 * Because chat[] is the source of truth, Swipe / Edit / Delete / Branch stay 100% synced.
 *
 * @param {Array<{ is_user?: boolean, is_system?: boolean, mes?: string }>} chat
 * @param {ReturnType<typeof resolveHudSchema>} schema
 */
export function foldChatHudState(chat, schema) {
    const state = {
        hasData: false,
        lastMessageIndex: -1,
        updatesCount: 0,
        scene: { loc: '', time: '', cast: { active: [], ambient: [], raw: '' }, pos: '' },
        vibe: { outfit: '', mood: '', dist: '', note: '' },
        rpg: { hp: null, mp: null, st: [], hand: '', inv: [], gold: null },
        recordedRpgLists: { st: false, inv: false },
        custom: {},
        lastDiff: {
            hpDelta: 0,
            mpDelta: 0,
            goldDelta: 0,
            invAdded: [],
            invRemoved: [],
            customDeltas: {},
        },
    };

    if (!Array.isArray(chat) || !chat.length) return state;

    const customByKey = new Map((schema?.customFields || []).map(f => [f.key, f]));

    for (let i = 0; i < chat.length; i++) {
        const msg = chat[i];
        if (!msg || msg.is_user || msg.is_system || (msg.role && msg.role !== 'assistant')) continue;
        const raw = extractHudRaw(msg.mes, { allowedKeys: schema?.keys });
        if (!raw) continue;

        const entries = parseHudEntries(raw);
        if (!Object.keys(entries).length) continue;

        state.hasData = true;
        state.lastMessageIndex = i;
        state.updatesCount++;

        // Reset per-turn delta highlights to reflect only the latest update
        const turnDiff = {
            hpDelta: 0,
            mpDelta: 0,
            goldDelta: 0,
            invAdded: [],
            invRemoved: [],
            customDeltas: {},
        };

        // Module A: Scene (Snapshot)
        if (entries.loc) state.scene.loc = entries.loc;
        if (entries.time) state.scene.time = entries.time;
        if (entries.cast) state.scene.cast = parseCastValue(entries.cast);
        if (entries.pos) state.scene.pos = entries.pos;

        // Module B: Vibe (Snapshot)
        if (entries.outfit) state.vibe.outfit = entries.outfit;
        if (entries.mood) state.vibe.mood = entries.mood;
        if (entries.dist) state.vibe.dist = entries.dist;
        if (entries.note) state.vibe.note = entries.note;

        // Module C: RPG (Mixed Snapshot + Delta)
        if (entries.hp) {
            state.rpg.hp = foldBarMetric(state.rpg.hp, entries.hp);
            turnDiff.hpDelta = state.rpg.hp?.delta || 0;
        }
        if (entries.mp) {
            state.rpg.mp = foldBarMetric(state.rpg.mp, entries.mp);
            turnDiff.mpDelta = state.rpg.mp?.delta || 0;
        }
        if (entries.st) {
            const foldedSt = foldListMetric(state.rpg.st, entries.st);
            state.rpg.st = foldedSt.items;
            state.recordedRpgLists.st = true;
        }
        if (entries.hand) state.rpg.hand = entries.hand;
        if (entries.inv) {
            const foldedInv = foldListMetric(state.rpg.inv, entries.inv);
            state.rpg.inv = foldedInv.items;
            state.recordedRpgLists.inv = true;
            turnDiff.invAdded = foldedInv.added;
            turnDiff.invRemoved = foldedInv.removed;
        }
        if (entries.gold) {
            state.rpg.gold = foldCounterMetric(state.rpg.gold, entries.gold);
            turnDiff.goldDelta = state.rpg.gold?.delta || 0;
        }

        // Module D: Custom fields
        for (const [key, field] of customByKey.entries()) {
            if (!entries[key]) continue;
            const prev = state.custom[key];
            if (field.type === 'bar') {
                const next = foldBarMetric(prev, entries[key]);
                state.custom[key] = next;
                if (next?.delta) turnDiff.customDeltas[key] = next.delta;
            } else if (field.type === 'counter') {
                const next = foldCounterMetric(prev, entries[key]);
                state.custom[key] = next;
                if (next?.delta) turnDiff.customDeltas[key] = next.delta;
            } else if (field.type === 'list') {
                const next = foldListMetric(prev?.items || [], entries[key]);
                state.custom[key] = next;
            } else {
                state.custom[key] = { text: entries[key] };
            }
        }

        state.lastDiff = turnDiff;
    }

    return state;
}

/**
 * Zone A instruction for <hud> output contract (includes ONLY active modules/keys).
 */
export function buildHudZoneAInstruction(schema) {
    if (!schema?.enabled || !schema.keys.length) return '';

    const lines = [
        '# Scene State Block (<hud>)',
        '- On every visible reply (always OUTSIDE any thinking/reasoning tags, never inside story prose, and without markdown code fences), append one compact `<hud>...</hud>` block using plain `key: value` lines.',
        '- Never mention raw numbers or `<hud>` keys inside the narrative prose.',
    ];

    const order = Array.isArray(schema.order) && schema.order.length ? schema.order : DEFAULT_HUD_ORDER;
    for (const id of order) {
        if (id === 'scene' && schema.modules.includes('scene')) {
            lines.push('- Scene keys (snapshot): `loc` (location), `time` (short phrase for in-story time & weather), `cast` (present characters, tag background ones as `(ambient)`), `pos` (physical staging/posture).');
        } else if (id === 'vibe' && schema.modules.includes('vibe')) {
            lines.push('- Vibe keys (snapshot): `outfit` (current attire & condition), `mood` (scene/character emotional weather), `dist` (physical proximity), `note` (one concrete detail to keep steady).');
        } else if (id === 'rpg' && schema.modules.includes('rpg')) {
            lines.push('- RPG keys (track {{user}} ONLY; never mix {{char}}\'s or NPCs\' stats, carried items, or uncollected ground objects into {{user}}\'s inventory): `hp` & `mp` (`cur/max` or `cur/max (±delta)`; omit `mp` or set `0/0` when {{user}} or the setting has no magic/energy pool), `st` ({{user}}\'s active status effects or `+`/`-`), `hand` (what {{user}} holds right now), `inv` (items {{user}} actually carries; use `+item` / `-item` deltas only when changed), `gold` ({{user}}\'s currency or `±delta`).');
        } else if (id === 'custom' && schema.customFields.length) {
            const desc = schema.customFields.map(f => `\`${f.key}\` (${f.label}: ${f.type})`).join(', ');
            lines.push(`- Custom keys: ${desc}.`);
        }
    }

    const cueOrder = schema.cueEnabled ? ' and before `<cad_cue>`' : '';
    lines.push(`- Wrap the state in its own tags even after another trailing block (such as character thoughts)${cueOrder}. Example:`, buildHudExample(schema.keys));
    return lines.join('\n');
}

function buildHudExample(keys) {
    return ['<hud>', ...keys.map(key => key + ': ...'), '</hud>'].join('\n');
}

/**
 * Formats the single folded [Current Scene State] snapshot for Zone C,
 * plus a 1-line syntax anchor so models never forget <hud> when Zone B tags are stripped.
 */
export function formatCurrentSceneState(folded, schema, { fxDirective = '' } = {}) {
    if (!schema?.enabled || !schema.keys.length) return '';

    const rows = [];
    const recordedKeys = new Set();
    const addRow = (key, value) => {
        rows.push(`${key}: ${value}`);
        recordedKeys.add(key);
    };
    const order = Array.isArray(schema.order) && schema.order.length ? schema.order : DEFAULT_HUD_ORDER;

    if (folded?.hasData) {
        for (const id of order) {
            if (id === 'scene' && schema.modules.includes('scene')) {
                const sc = folded.scene;
                const castStr = [
                    ...sc.cast.active,
                    ...sc.cast.ambient.map(n => `${n} (ambient)`),
                ].join(', ');
                if (sc.loc) addRow('loc', sc.loc);
                if (sc.time) addRow('time', sc.time);
                if (castStr) addRow('cast', castStr);
                if (sc.pos) addRow('pos', sc.pos);
            } else if (id === 'vibe' && schema.modules.includes('vibe')) {
                const vb = folded.vibe;
                if (vb.outfit) addRow('outfit', vb.outfit);
                if (vb.mood) addRow('mood', vb.mood);
                if (vb.dist) addRow('dist', vb.dist);
                if (vb.note) addRow('note', vb.note);
            } else if (id === 'rpg' && schema.modules.includes('rpg')) {
                const rp = folded.rpg;
                if (rp.hp) addRow('hp', `${rp.hp.current}/${rp.hp.max}`);
                if (rp.mp && (rp.mp.max > 0 || rp.mp.current > 0)) addRow('mp', `${rp.mp.current}/${rp.mp.max}`);
                else if (rp.mp) recordedKeys.add('mp');
                if (rp.st.length) addRow('st', rp.st.join(', '));
                else if (folded.recordedRpgLists?.st) recordedKeys.add('st');
                if (rp.hand) addRow('hand', rp.hand);
                if (rp.inv.length) addRow('inv', rp.inv.join(', '));
                else if (folded.recordedRpgLists?.inv) recordedKeys.add('inv');
                if (rp.gold) addRow('gold', `${rp.gold.value}${rp.gold.unit ? ' ' + rp.gold.unit : ''}`);
            } else if (id === 'custom') {
                for (const f of schema.customFields) {
                    const val = folded.custom?.[f.key];
                    if (!val) continue;
                    if (f.type === 'bar') addRow(f.key, `${val.current}/${val.max}`);
                    else if (f.type === 'counter') addRow(f.key, `${val.value}${val.unit ? ' ' + val.unit : ''}`);
                    else if (f.type === 'list' && val.items?.length) addRow(f.key, val.items.join(', '));
                    else if (f.type === 'list') recordedKeys.add(f.key);
                    else if (f.type === 'text' && val.text) addRow(f.key, val.text);
                }
            }
        }
    }

    const directive = schema.cueEnabled
        ? 'output updated <hud>...</hud> after any other trailing blocks and before <cad_cue>'
        : 'append updated <hud>...</hud> at the end after any other trailing blocks';
    const requirement = fxDirective
        ? `(Required every reply outside reasoning: follow the final output instructions using keys: ${schema.keys.join(', ')})`
        : `(Required every reply outside reasoning: ${directive} using keys: ${schema.keys.join(', ')})`;
    if (!rows.length) return `[Current Scene State]\n(No state recorded yet: establish the initial state.)\n${requirement}`;

    const missingKeys = schema.keys.filter(key => !recordedKeys.has(key));
    if (missingKeys.length) {
        rows.push(`Missing keys to establish this turn: ${missingKeys.join(', ')}`);
    }
    return ['[Current Scene State]', ...rows, requirement].join('\n');
}

/**
 * Zone C tail contract requiring active blocks on every reply in output order.
 * Emits zero <hud> text when status keys are inactive or Auto-Yielded.
 */
export function buildHudZoneCReminder(schema, { fxDirective = '' } = {}) {
    const hasStatusHud = schema?.enabled && Array.isArray(schema.keys) && schema.keys.length > 0;
    const hasCue = schema?.enabled && Boolean(schema.cueEnabled);
    const heading = fxDirective ? `[Output Format]\n${fxDirective}` : '[Output Format]';
    if (!hasStatusHud && !hasCue) return fxDirective ? heading : '';

    const fxPlacement = 'after prose and optional T';
    const cue = "Last: <cad_cue>...</cad_cue> (4 lines in the story's language: A|Move|Subtext x3, W|Event|Subtext x1).";
    if (!hasStatusHud) {
        const placement = fxDirective ? fxPlacement : 'after any other trailing blocks';
        return `${heading}\nRequired on EVERY reply ${placement}. ${cue}`;
    }

    const hud = 'Always output <hud>...</hud> with all active keys (never omit <hud>; never output bare key: value lines):';
    const example = buildHudExample(schema.keys);
    const placement = fxDirective ? fxPlacement : 'after any other trailing blocks (e.g. character thoughts)';
    if (!hasCue) return `${heading}\nRequired on EVERY reply ${placement}. ${hud}\n${example}`;

    return `${heading}\nRequired on EVERY reply, in exact order ${placement}:\n1. ${hud}\n${example}\n2. ${cue}`;
}

/**
 * Strips <hud>...</hud> from display text without mutating stored messages.
 */
export function maskHudTextForDisplay(text, { streaming = false } = {}) {
    const str = String(text ?? '');
    const re = streaming ? HUD_STREAM_MASK_RE : HUD_FINAL_HIDE_RE;
    return str.replace(re, '').replace(/\s+$/, '');
}

/**
 * Extracts non-empty lines from the LAST <hud> and/or <cad_cue> block in raw message text (outside thinking tags).
 * Supports both closed and unclosed blocks at EOF (normal or HTML-escaped) so DOMPurify-unwrapped lines are masked.
 * Also accepts a validated bare HUD suffix when bareHudKeys is configured.
 */
export function extractHudMaskLines(rawText, { streaming = false, bareHudKeys = null } = {}) {
    const visible = stripThinkingBlocks(rawText).replace(FX1_RESERVED_LINE_RE, '');
    const hudRe = /(?:<|&lt;)hud\b[^>\&]*(?:>|&gt;)([\s\S]*?)(?:(?:<|&lt;)\/hud(?:>|&gt;)|$)/gi;

    let lastHud = null;
    let match;
    while ((match = hudRe.exec(visible)) !== null) {
        lastHud = match[1];
    }
    let lastCue = null;
    for (const cue of visible.matchAll(CUE_BLOCK_RE)) {
        lastCue = cue[1];
    }
    const bare = lastHud === null && Array.isArray(bareHudKeys) && bareHudKeys.length
        ? extractBareTrailingHud(rawText, { allowedKeys: bareHudKeys, streaming })
        : null;
    if (lastHud === null && lastCue === null && !bare) return null;

    const out = [];
    const seen = new Set();
    const pushUnique = s => {
        const trimmed = s.trim();
        if (!trimmed || seen.has(trimmed)) return;
        seen.add(trimmed);
        out.push(trimmed);
    };

    const collectBlock = (rawBlock, { isCue = false } = {}) => {
        if (rawBlock === null) return;
        const cleaned = rawBlock
            .replace(/^\s*(?:```|~~~)[a-z0-9_-]*\s*\n?/i, '')
            .replace(/\n?\s*(?:```|~~~)\s*$/i, '');

        const baseLines = cleaned
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(line => line.length > 0 && !/^(?:```|~~~)[a-z0-9_-]*$/i.test(line));

        for (const line of baseLines) {
            pushUnique(line);
            if (line.includes('|')) {
                const parts = line.split('|');
                for (let idx = 0; idx < parts.length; idx++) {
                    const part = parts[idx].trim();
                    if (isCue && (idx === 0 || part.length <= 1)) continue;
                    pushUnique(part);
                }
            }
        }
    };

    if (bare) bare.lines.forEach(pushUnique);
    collectBlock(lastHud, { isCue: false });
    collectBlock(lastCue, { isCue: true });
    for (const line of bare?.lines ?? []) {
        if (line.includes('|')) line.split(HUD_PIPE_SPLIT_RE).forEach(pushUnique);
    }

    return out;
}

/**
 * Normalizes text for DOMPurify-safe HUD line comparison (strips Markdown markers
 * and normalizes typographic transforms performed by Showdown / ST renderers).
 */
export function normalizeForHudMatch(text) {
    return String(text ?? '')
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/\u2026/g, '...')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/\u00a0/g, ' ')
        .replace(/[*_~`]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s*:\s*/g, ': ')
        .replace(/\s*\|\s*/g, ' | ')
        .trim()
        .toLowerCase();
}

/**
 * Returns true if `domText` matches a line (or contiguous lines) from `rawHudLines`.
 * Supports single-line <p>, multi-line <p> joined by whitespace or <br>, and streaming prefixes.
 */
export function isDomTextPartOfHud(domText, rawHudLines, { streaming = false } = {}) {
    if (!Array.isArray(rawHudLines) || !rawHudLines.length) return false;
    const normDom = normalizeForHudMatch(domText);
    if (!normDom) return false;

    const normLines = rawHudLines.map(normalizeForHudMatch).filter(Boolean);
    if (!normLines.length) return false;

    // 1. Exact single-line match
    if (normLines.includes(normDom)) return true;

    // 2. Contiguous multi-line match (covers <p> with <br> with or without newlines)
    for (let i = 0; i < normLines.length; i++) {
        let joinedSpace = normLines[i];
        let joinedCompact = normLines[i];
        for (let j = i + 1; j < normLines.length; j++) {
            joinedSpace += ' ' + normLines[j];
            joinedCompact += normLines[j];
            if (normDom === joinedSpace || normDom === joinedCompact) return true;
        }
        // 3. Streaming prefix check against any suffix ending at the last HUD line
        if (streaming) {
            const matchesPrefix = target =>
                (normDom.length >= 2 && target.startsWith(normDom))
                || (target.length >= 3 && normDom.startsWith(target) && normDom.length <= target.length + 32);
            if (matchesPrefix(joinedSpace) || matchesPrefix(joinedCompact)) return true;
        }
    }

    return false;
}

/**
 * Cache-Safe API Strip: strips <hud>...</hud> and <cad_cue>...</cad_cue> from ALL chat history
 * messages in the API payload (keeping [Scene Cue: ...] intact for the model) so Zone B prefix
 * stays byte-identical across turns and avoids Choice Bleed.
 * Optionally strips bare HUD from assistant history. Run before Zone A / Zone C sentinel replacement.
 */
export function stripHudFromPromptMessages(messages, { bareHudKeys = null } = {}) {
    if (!Array.isArray(messages)) return { strippedCount: 0 };
    let strippedCount = 0;

    for (const msg of messages) {
        if (typeof msg?.content !== 'string') continue;
        const stripBare = msg.role === 'assistant' && Array.isArray(bareHudKeys) && bareHudKeys.length > 0;
        let cleaned = msg.content;
        if (/(?:<|&lt;)(?:hud|cad_cue)\b/i.test(cleaned)) {
            // A cue match can consume the closing fence of the bare HUD just above it.
            // Keep that fence until the bare strip can remove the whole pair.
            const fenceEnd = stripBare ? extractBareTrailingHud(cleaned, { allowedKeys: bareHudKeys })?.stripEndIndex : null;
            cleaned = cleaned.replace(HUD_FINAL_HIDE_RE, (block, offset) => {
                if (fenceEnd && offset < fenceEnd && offset + block.length > fenceEnd) {
                    return block.slice(0, fenceEnd - offset);
                }
                return '';
            }).trimEnd();
        }
        if (stripBare) {
            const bare = extractBareTrailingHud(cleaned, { allowedKeys: bareHudKeys });
            if (bare) {
                const { startIndex, endIndex, stripStartIndex = startIndex, stripEndIndex = endIndex } = bare;
                cleaned = (cleaned.slice(0, stripStartIndex).trimEnd() + cleaned.slice(stripEndIndex)).trimEnd();
            }
        }
        if (cleaned !== msg.content) {
            msg.content = cleaned;
            strippedCount++;
        }
    }

    return { strippedCount };
}

function decodeBasicHtmlEntities(str) {
    return String(str ?? '')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, '&');
}

/**
 * Tolerant, isolated parser for the LAST <cad_cue>...</cad_cue> block in a single message.
 * Handles normal, fenced, and HTML-escaped blocks; splits on first two `|` and strips extra pipes
 * gracefully; tolerates missing Subtext (`A|Move`) or missing Wildcard (`W`).
 * When `requireClosed: true` (during streaming), returns empty items until closing `</cad_cue>` arrives.
 */
export function parseSceneCuesFromText(rawText, { requireClosed = false } = {}) {
    const empty = { actions: [], wildcard: null, closed: false, hasTag: false, count: 0 };
    try {
        if (typeof rawText !== 'string' || !rawText) return empty;
        const visible = stripThinkingBlocks(rawText).replace(FX1_RESERVED_LINE_RE, '');
        const re = /(?:<|&lt;)cad_cue\b[^>\&]*(?:>|&gt;)([\s\S]*?)((?:<|&lt;)\/cad_cue(?:>|&gt;)|$)/gi;

        let lastBody = null;
        let lastClose = '';
        let match;
        while ((match = re.exec(visible)) !== null) {
            lastBody = match[1];
            lastClose = match[2] || '';
        }
        if (lastBody === null) return empty;

        const closed = Boolean(lastClose);
        if (requireClosed && !closed) {
            return { actions: [], wildcard: null, closed: false, hasTag: true, count: 0 };
        }

        const decoded = decodeBasicHtmlEntities(lastBody)
            .replace(/^\s*(?:```|~~~)[a-z0-9_-]*\s*\n?/i, '')
            .replace(/\n?\s*(?:```|~~~)\s*$/i, '')
            .trim();

        const actions = [];
        let wildcard = null;

        for (const rawLine of decoded.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || /^(?:```|~~~)[a-z0-9_-]*$/i.test(line)) continue;
            const firstPipe = line.indexOf('|');
            if (firstPipe === -1) continue;

            const type = line.slice(0, firstPipe).trim().toUpperCase();
            if (type !== 'A' && type !== 'W') continue;

            const rest = line.slice(firstPipe + 1);
            const secondPipe = rest.indexOf('|');
            const move = (secondPipe === -1 ? rest : rest.slice(0, secondPipe)).trim();
            if (!move) continue;

            const subtext = secondPipe === -1
                ? ''
                : rest.slice(secondPipe + 1).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();

            if (type === 'A') {
                actions.push({ type: 'A', move, subtext });
            } else if (type === 'W' && !wildcard) {
                wildcard = { type: 'W', move, subtext };
            }
        }

        const count = actions.length + (wildcard ? 1 : 0);
        return { actions, wildcard, closed, hasTag: true, count };
    } catch {
        return empty;
    }
}

/**
 * Extracts Scene Cues from the LATEST assistant message in `chat` only (never folds historical cues).
 */
export function extractLatestSceneCues(chat, { isGenerating = false } = {}) {
    const empty = { actions: [], wildcard: null, closed: false, hasTag: false, count: 0, messageIndex: -1 };
    if (!Array.isArray(chat) || !chat.length) return empty;

    for (let i = chat.length - 1; i >= 0; i--) {
        const msg = chat[i];
        if (!msg || msg.is_user || msg.is_system) continue;
        const parsed = parseSceneCuesFromText(msg.mes, { requireClosed: isGenerating });
        return { ...parsed, messageIndex: i };
    }
    return empty;
}

/**
 * Formats a Scene Cue item for `#send_textarea`:
 * - Action (`A`): `Move + " "` (omits Subtext so player writes in their own voice).
 * - Wildcard (`W`): `[Scene Cue: Event]\n` so player can send immediately or add reaction underneath.
 */
export function formatSceneCueInputText(cue) {
    if (!cue || typeof cue !== 'object') return '';
    const move = String(cue.move ?? '').trim();
    if (!move) return '';
    if (String(cue.type ?? '').toUpperCase() === 'W') {
        return `[Scene Cue: ${move}]\n`;
    }
    return `${move} `;
}

/**
 * Smart non-destructive `#send_textarea` insert/replace/append helper:
 * 1. Empty textarea -> insert directly.
 * 2. Matches exact unedited previous cue insertion -> swap/replace cleanly without duplicates.
 * 3. Contains user-typed draft -> append on a new line (`\n`) without overwriting.
 */
export function computeSmartCueTextareaValue({ currentValue = '', lastInserted = '', cue } = {}) {
    const cur = String(currentValue ?? '');
    const prev = String(lastInserted ?? '');
    const insertion = formatSceneCueInputText(cue);
    if (!insertion) {
        return { value: cur, inserted: '', mode: 'noop' };
    }
    if (!cur.trim()) {
        return { value: insertion, inserted: insertion, mode: 'insert' };
    }
    if (prev && cur === prev) {
        return { value: insertion, inserted: insertion, mode: 'replace' };
    }
    const sep = cur.endsWith('\n') ? '' : '\n';
    return { value: `${cur}${sep}${insertion}`, inserted: insertion, mode: 'append' };
}

/**
 * Auto-Yield detector for character cards that already ship their own HUD / variable engine
 * (e.g. Nine Bells, Twin Rosary, TavernHelper MVU, status_card iframes).
 */
const BUILTIN_ENGINE_PATTERNS = [
    { re: /nine\s*bells|maison\s*ab[iî]me/i, label: 'Nine Bells Engine' },
    { re: /ประคำทวิภพ|双界念珠|twin\s*rosary/i, label: 'Twin Rosary Engine' },
    { re: /\bTH_VARIABLES\b|\bTavernHelper\b|\bstat_data\b|\bMVU\b/i, label: 'TavernHelper / MVU' },
    { re: /<(?:status_card|status_panel|game_hud|mvu_status)\b/i, label: 'Built-in Status Card' },
];

export function detectBuiltinHudEngine({ char, chat } = {}) {
    const samples = [];
    if (char) {
        samples.push(char.name, char.description, char.first_mes, char.data?.description, char.data?.first_mes, char.data?.system_prompt);
        const scripts = char.data?.extensions?.regex_scripts;
        if (Array.isArray(scripts)) {
            for (const sc of scripts) samples.push(sc?.scriptName, sc?.findRegex);
        }
    }
    if (Array.isArray(chat) && chat.length) {
        // Check greeting and last 2 messages (strip reserved fx1 lines on assistant messages)
        const sanitizeMsg = msg => {
            const mes = typeof msg?.mes === 'string' ? msg.mes : '';
            if (!mes) return '';
            return (!msg.is_user && !msg.is_system) ? mes.replace(FX1_RESERVED_LINE_RE, '') : mes;
        };
        samples.push(sanitizeMsg(chat[0]));
        if (chat.length > 1) samples.push(sanitizeMsg(chat[chat.length - 1]));
        if (chat.length > 2) samples.push(sanitizeMsg(chat[chat.length - 2]));
    }

    const joined = samples.filter(Boolean).join('\n');
    if (!joined) return { detected: false, reason: '' };

    for (const pat of BUILTIN_ENGINE_PATTERNS) {
        if (pat.re.test(joined)) {
            return { detected: true, reason: pat.label };
        }
    }

    return { detected: false, reason: '' };
}

/**
 * TauriTavern ChatSurface v1 integration helpers (pure logic, zero DOM/ST imports).
 * Enables zero-flash synchronous HUD masking under TauriTavern's virtualized ChatSurface
 * while falling back cleanly on upstream SillyTavern or late registration failures.
 */
export const CHAT_SURFACE_PARTICIPANT_ID = 'cadence/hud-mask';

export function detectTauriChatSurface(win = globalThis) {
    const tauri = win?.__TAURITAVERN__ ?? null;
    const isTauriTavern = Boolean(tauri && typeof tauri === 'object');
    const surface = tauri?.api?.chatSurface ?? null;
    if (!surface || typeof surface !== 'object') {
        return {
            isTauriTavern,
            available: false,
            managedOwnershipRequired: false,
            surface: null,
        };
    }

    let managedOwnershipRequired = false;
    if (typeof surface.isManagedOwnershipRequired === 'function') {
        try {
            managedOwnershipRequired = surface.isManagedOwnershipRequired() === true;
        } catch {
            managedOwnershipRequired = false;
        }
    }

    return {
        isTauriTavern,
        available: true,
        managedOwnershipRequired,
        surface,
    };
}

export function createChatSurfaceHudParticipant({
    getRawText,
    shouldSkip,
    maskElement,
    onCommit,
    id = CHAT_SURFACE_PARTICIPANT_ID,
} = {}) {
    const runSyncMask = payload => {
        if (!payload || typeof payload !== 'object') return;
        const content = payload.content;
        if (!content) return;
        const mesid = payload.mesid;
        if (typeof shouldSkip === 'function' && shouldSkip(mesid, payload)) return;
        const rawText = typeof getRawText === 'function' ? String(getRawText(mesid, payload) ?? '') : '';
        if (typeof maskElement === 'function') {
            maskElement(content, { streaming: false, rawText }, payload);
        }
    };

    return {
        id,
        protocolVersion: 1,
        prepareContent(payload) {
            runSyncMask(payload);
        },
        didCommitContent(payload) {
            runSyncMask(payload);
            if (typeof onCommit === 'function' && payload && typeof payload === 'object' && payload.content) {
                onCommit(payload.content, payload);
            }
        },
    };
}

export function registerChatSurfaceHudParticipant({
    win = globalThis,
    getRawText,
    shouldSkip,
    maskElement,
    onCommit,
    id = CHAT_SURFACE_PARTICIPANT_ID,
} = {}) {
    const detected = detectTauriChatSurface(win);
    if (!detected.available) {
        return {
            registered: false,
            reason: 'unavailable',
            isTauriTavern: detected.isTauriTavern,
            managedOwnershipRequired: false,
            participant: null,
            dispose: null,
            error: null,
        };
    }
    if (!detected.managedOwnershipRequired) {
        return {
            registered: false,
            reason: 'not_required',
            isTauriTavern: detected.isTauriTavern,
            managedOwnershipRequired: false,
            participant: null,
            dispose: null,
            error: null,
        };
    }
    if (typeof detected.surface.registerParticipant !== 'function') {
        return {
            registered: false,
            reason: 'no_register_fn',
            isTauriTavern: detected.isTauriTavern,
            managedOwnershipRequired: true,
            participant: null,
            dispose: null,
            error: null,
        };
    }

    const participant = createChatSurfaceHudParticipant({
        getRawText,
        shouldSkip,
        maskElement,
        onCommit,
        id,
    });

    try {
        const handle = detected.surface.registerParticipant(participant);
        const dispose = typeof handle === 'function'
            ? handle
            : (typeof handle?.dispose === 'function' ? () => handle.dispose() : null);
        return {
            registered: true,
            reason: 'registered',
            isTauriTavern: detected.isTauriTavern,
            managedOwnershipRequired: true,
            participant,
            dispose,
            error: null,
        };
    } catch (err) {
        return {
            registered: false,
            reason: 'register_failed',
            isTauriTavern: detected.isTauriTavern,
            managedOwnershipRequired: true,
            participant,
            dispose: null,
            error: err,
        };
    }
}
