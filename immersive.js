import { extractBareTrailingHud } from './hud.js';

const MAX_RAW_UNITS = 65_536;
const MAX_FX_LINE_POINTS = 256;
const MAX_FX_TEXT_POINTS = 160;
const FX1_PREFIX = '::cadfx1|';
const FX1_SUFFIX = '::';
const RESERVED_LINE = /^[ \t]{0,3}::cadfx1\|/;
const FX1_STRIP_RE = /^[ \t]{0,3}::cadfx1\|[^\r\n]*(?:\r?\n|$)/gm;
const BLANK_LINE = /^[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const BLOCKQUOTE = /^ {0,3}>/;
const INDENTED_CODE = /^(?: {4}| {0,3}\t)/;
const VOID_TAGS = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const BLOCK_TAGS = new Set((
    'address article aside blockquote caption center dd details dialog dir div dl dt fieldset figcaption figure ' +
    'footer form h1 h2 h3 h4 h5 h6 header hgroup hr legend li main menu nav ol p pre script section style ' +
    'summary table tbody td th thead tr ul think thinking thought reasoning hud cad_cue'
).split(' '));
const NON_STORY_TAGS = new Set(['think', 'thinking', 'thought', 'reasoning', 'details', 'hud', 'cad_cue', '!--']);
const PRONOUNS = new Set(['ฉัน', 'ผม', 'เขา', 'เธอ', 'คุณ', 'เรา']);
const QUOTE = /["“”]/;
const QUOTED_TEXT = /^(?:"([^"“”]*)"|“([^"“”]*)”)$/u;
const UNSAFE_FIELD = /[<>\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]|::|\{\{|\}\}|\[\[CADENCE:|^\s*\/|\b[a-z][a-z\d+.-]*:\/\/|\b(?:mailto|data|javascript|vbscript|file|tel|sms|blob|urn):|&(?:lt|gt|amp|quot|apos|lbrace|rbrace|lcub|rcub|colon|sol|tab|newline|#\d+|#x[0-9a-f]+);/i;

export const FX1_HIDE_DISPLAY_REGEX_ID = 'cadence-fx1-hide-display';
export const FX1_STRIP_PROMPT_REGEX_ID = 'cadence-fx1-strip-prompt';
export const FX1_STRIP_FIND_REGEX = '/^[ \\t]{0,3}::cadfx1\\|[^\\r\\n]*(?:\\r?\\n|$)/gm';

export const FX1_HIDE_DISPLAY_REGEX_SCRIPT = Object.freeze({
    id: FX1_HIDE_DISPLAY_REGEX_ID,
    scriptName: 'Cadence: Hide ::cadfx1:: (Display Only)',
    findRegex: FX1_STRIP_FIND_REGEX,
    replaceString: '',
    trimStrings: Object.freeze([]),
    placement: Object.freeze([2]),
    disabled: false,
    markdownOnly: true,
    promptOnly: false,
    runOnEdit: false,
    substituteRegex: 0,
    minDepth: null,
    maxDepth: null,
});

export const FX1_STRIP_PROMPT_REGEX_SCRIPT = Object.freeze({
    id: FX1_STRIP_PROMPT_REGEX_ID,
    scriptName: 'Cadence: Strip ::cadfx1:: (Prompt Only)',
    findRegex: FX1_STRIP_FIND_REGEX,
    replaceString: '',
    trimStrings: Object.freeze([]),
    placement: Object.freeze([2]),
    disabled: false,
    markdownOnly: false,
    promptOnly: true,
    runOnEdit: false,
    substituteRegex: 0,
    minDepth: null,
    maxDepth: null,
});

export const FX1_PRESET_REGEX_SCRIPTS = Object.freeze([
    FX1_HIDE_DISPLAY_REGEX_SCRIPT,
    FX1_STRIP_PROMPT_REGEX_SCRIPT,
]);

/**
 * @typedef {{speaker: string, player: string, allowThought: boolean, bareHudKeys: string[] | null}} Context
 * @typedef {{source: 'auto' | 'fx1', kind: 'thought' | 'letter' | 'ticket' | 'phone' | 'photo' | 'decree', speaker: string | null,
 *   text: string, start: number, end: number}} Item
 * @typedef {{items: Item[], reasons: string[], reservedLines: [number, number][]}} Plan
 */

/**
 * Strip reserved `::cadfx1|...` lines (LF/CRLF, 0–3 leading spaces/tabs) without
 * touching surrounding prose, inline mentions, or other protocol versions.
 * Runs independently of the 65,536-unit parser ceiling and is idempotent.
 * @param {string} raw
 * @returns {string}
 */
export function stripFxLines(raw) {
    if (typeof raw !== 'string' || !raw) return '';
    return raw.replace(FX1_STRIP_RE, '');
}

/**
 * Strip reserved `::cadfx1|...` lines in-place from assistant string messages only.
 * Never mutates user, system, tool, unknown roles, or multimodal array content.
 * @param {Array<{role?: string, content?: unknown}>} messages
 * @returns {{strippedCount: number}}
 */
export function stripFxFromPromptMessages(messages) {
    if (!Array.isArray(messages)) return { strippedCount: 0 };
    let strippedCount = 0;
    for (const msg of messages) {
        if (msg?.role !== 'assistant' || typeof msg.content !== 'string') continue;
        const cleaned = stripFxLines(msg.content);
        if (cleaned !== msg.content) {
            msg.content = cleaned;
            strippedCount++;
        }
    }
    return { strippedCount };
}

function readLines(raw, reservedLines) {
    const lines = [];
    for (const match of raw.matchAll(/[^\n]*(?:\n|$)/g)) {
        if (!match[0]) break;
        const start = match.index;
        const end = start + match[0].length;
        const value = match[0].replace(/\r?\n$/, '');
        const reserved = RESERVED_LINE.test(value);
        if (reserved) reservedLines.push([start, end]);
        lines.push({
            value,
            start,
            end,
            reserved,
            kind: BLANK_LINE.test(value) ? 'blank' : 'prose',
            inProtectedZone: false,
            blockTags: [],
            closedBlockTags: [],
            bareHud: false,
            storyVisible: false,
        });
    }
    return lines;
}

// Read a tag terminator outside quoted attributes. An incomplete tag is ambiguous.
function readTagEnd(value, start, escaped) {
    let quote = '';
    for (let i = start; i < value.length; i++) {
        const char = value[i];
        if (quote) {
            if (char === quote) quote = '';
        } else if (char === '"' || char === "'") {
            quote = char;
        } else if (escaped && char === '&' && /^&gt;/i.test(value.slice(i, i + 4))) {
            return { end: i + 4, contentEnd: i };
        } else if (!escaped && char === '>') {
            return { end: i + 1, contentEnd: i };
        } else if (char === '<' || (escaped && char === '&' && /^&lt;/i.test(value.slice(i, i + 4)))) {
            break;
        }
    }
    return null;
}

function classifyHtml(value, state) {
    const marker = /(<|&lt;)(?:(!--)|(\/?)([a-z][\w:.-]*)(?=[ \t/>]|&gt;|$))/gi;
    const blockTags = [];
    const closedBlockTags = [];
    const blockEvents = [];
    const pushBlock = name => {
        if (blockTags[blockTags.length - 1] !== name) blockTags.push(name);
    };
    let touched = state.wrapper !== null;
    if (state.wrapper?.block) {
        pushBlock(state.wrapper.name);
        blockEvents.push({ type: 'continue', name: state.wrapper.name });
    }
    let inline = touched && !state.wrapper.block;
    let outsideText = false;
    let cursor = 0;

    while (cursor < value.length) {
        if (state.wrapper?.name === '!--') {
            const endComment = state.wrapper.escaped ? /--&gt;/gi : /-->/g;
            endComment.lastIndex = cursor;
            const end = endComment.exec(value);
            if (!end) break;
            closedBlockTags.push('!--');
            blockEvents.push({ type: 'close', name: '!--' });
            cursor = endComment.lastIndex;
            state.wrapper = null;
            continue;
        }

        marker.lastIndex = cursor;
        const tag = marker.exec(value);
        if (!state.wrapper && value.slice(cursor, tag?.index).trim()) outsideText = true;
        if (!tag) break;
        touched = true;
        const escaped = tag[1] !== '<';
        if (tag[2]) {
            if (state.wrapper) return null;
            state.wrapper = { name: '!--', escaped, block: true };
            pushBlock('!--');
            blockEvents.push({ type: 'open', name: '!--' });
            cursor = marker.lastIndex;
            continue;
        }

        const name = tag[4].toLowerCase();
        const block = BLOCK_TAGS.has(name);
        inline ||= !block;
        const end = readTagEnd(value, marker.lastIndex, escaped);
        if (!end) return null;
        if (tag[3]) {
            if (state.wrapper?.name !== name || state.wrapper.escaped !== escaped
                || value.slice(marker.lastIndex, end.contentEnd).trim()) return null;
            if (block) {
                pushBlock(name);
                closedBlockTags.push(name);
                blockEvents.push({ type: 'close', name });
            }
            state.wrapper = null;
        } else {
            if (state.wrapper) return null;
            if (block) {
                pushBlock(name);
                blockEvents.push({ type: 'open', name });
            }
            if (!VOID_TAGS.has(name)) {
                state.wrapper = { name, escaped, block };
            }
        }
        cursor = end.end;
    }

    const kind = !touched
        ? (BLANK_LINE.test(value) ? 'blank' : 'prose')
        : (outsideText || inline ? 'mixed' : 'excluded');
    return { kind, blockTags, closedBlockTags, blockEvents };
}

function classifyLines(lines) {
    const state = { wrapper: null };
    let fence = null;
    let listIndent = null;

    for (const line of lines) {
        const { value } = line;
        const delimiter = state.wrapper ? null : FENCE.exec(value);
        if (fence) {
            line.kind = 'excluded';
            line.inProtectedZone = true;
            line.storyVisible = !line.reserved;
            if (delimiter && delimiter[1][0] === fence[0]
                && delimiter[1].length >= fence.length
                && BLANK_LINE.test(value.slice(delimiter[0].length))) fence = null;
            continue;
        }

        if (line.reserved) {
            line.kind = 'excluded';
            line.inProtectedZone = Boolean(state.wrapper);
            line.storyVisible = false;
            listIndent = null;
            continue;
        }
        if (!state.wrapper && BLOCKQUOTE.test(value)) {
            line.kind = 'excluded';
            line.storyVisible = true;
            if (listIndent !== null && value.indexOf('>') < listIndent) listIndent = null;
            continue;
        }
        if (delimiter && (delimiter[1][0] === '~' || !value.slice(delimiter[0].length).includes('`'))) {
            fence = delimiter[1];
            line.kind = 'excluded';
            line.storyVisible = true;
            if (listIndent !== null && delimiter[0].length - fence.length < listIndent) listIndent = null;
            continue;
        }
        if (!state.wrapper && INDENTED_CODE.test(value) && !BLANK_LINE.test(value)) {
            line.kind = 'mixed';
            line.storyVisible = true;
            continue;
        }

        const html = classifyHtml(value, state);
        if (!html) return false;
        line.kind = html.kind;
        line.blockTags = html.blockTags;
        line.closedBlockTags = html.closedBlockTags;
        line.blockEvents = html.blockEvents;
        if (line.kind === 'prose' || line.kind === 'mixed') {
            line.storyVisible = true;
        } else if (line.kind === 'excluded') {
            line.storyVisible = line.blockTags.some(tag => !NON_STORY_TAGS.has(tag));
        } else {
            line.storyVisible = false;
        }

        // A blank line can occur inside a Markdown list item. Its indented
        // continuation is still inside the list and cannot be a card.
        if (line.kind === 'prose') {
            const list = /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+/.exec(value);
            if (list) {
                listIndent = Math.min(listIndent ?? Infinity, list[0].length);
                line.kind = 'mixed';
            } else if (listIndent !== null && value.match(/^ */)[0].length >= listIndent) {
                line.kind = 'mixed';
            } else {
                listIndent = null;
            }
        }
    }
    return !fence && !state.wrapper;
}

function safeField(value, maxPoints) {
    return value.length <= maxPoints * 2 && value.trim() !== ''
        && !UNSAFE_FIELD.test(value) && Array.from(value).length <= maxPoints;
}

function getSpeaker(context) {
    if (typeof context?.speaker !== 'string'
        || typeof context.player !== 'string') return null;
    const speaker = context.speaker.trim().normalize('NFC');
    const player = context.player.trim().normalize('NFC');
    return player && safeField(speaker, 48) && player !== speaker && !PRONOUNS.has(speaker)
        ? speaker : null;
}

/** Read only an explicit, complete quote pair, preserving the prefix and inner text. */
export function readImmersiveQuote(paragraph) {
    const quote = paragraph.search(QUOTE);
    if (quote < 1 || !/[ \t]/.test(paragraph[quote - 1])) return null;
    const match = QUOTED_TEXT.exec(paragraph.slice(quote));
    return match ? { before: paragraph.slice(0, quote), text: match[1] ?? match[2] } : null;
}

function parseParagraph(line, speaker, allowThought) {
    const trimmedStart = line.value.trimStart();
    const paragraph = trimmedStart.trimEnd();
    const quote = readImmersiveQuote(paragraph);
    if (!quote) return null;

    const prefix = quote.before.trimEnd().normalize('NFC');
    const { text } = quote;
    let kind;
    if (prefix === 'ในจดหมายเขียนว่า') kind = 'letter';
    else if (prefix === 'บนตั๋วรถไฟเขียนว่า') kind = 'ticket';
    else if (prefix === 'หลังภาพเขียนว่า') kind = 'photo';
    else if (prefix === 'ในราชโองการเขียนว่า') kind = 'decree';
    else if (speaker && prefix === `ข้อความจาก${speaker}ระบุว่า`) kind = 'phone';
    else if (allowThought && speaker && (prefix === `${speaker}คิดในใจว่า` || prefix === `${speaker}นึกในใจว่า`)) kind = 'thought';
    else return null;

    const maxLength = kind === 'letter' || kind === 'decree' ? 500 : 180;
    if (!safeField(text, maxLength)) return null;
    const start = line.start + line.value.length - trimmedStart.length;
    const item = { source: 'auto', kind, speaker: kind === 'thought' || kind === 'phone' ? speaker : null,
        text, start, end: start + paragraph.length };
    return { item, key: JSON.stringify([prefix, text.normalize('NFC')]) };
}

function collectCandidates(lines, speaker, allowThought) {
    const candidates = [];
    let last = lines.length - 1;
    while (last >= 0 && (lines[last].kind === 'excluded' || lines[last].kind === 'blank')) last--;

    let paragraph = null;
    let lineCount = 0;
    for (let index = 0; index <= last + 1; index++) {
        const line = lines[index];
        if (index > last || line.kind === 'blank') {
            if (lineCount === 1 && paragraph.kind === 'prose') {
                const candidate = parseParagraph(paragraph, speaker, allowThought);
                if (candidate) candidates.push(candidate);
            }
            lineCount = 0;
        } else {
            paragraph = line;
            lineCount++;
        }
    }
    return candidates;
}

function parseFxThought(raw, lines, speaker, bareHudKeys) {
    const reservedIndices = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].reserved) reservedIndices.push(i);
    }
    if (!reservedIndices.length) return { item: null, invalid: false };
    if (reservedIndices.length !== 1) return { item: null, invalid: true };

    const fxIdx = reservedIndices[0];
    const fxLine = lines[fxIdx];
    if (fxLine.inProtectedZone) return { item: null, invalid: true };

    let hasStoryBefore = false;
    for (let i = 0; i < fxIdx; i++) {
        const line = lines[i];
        if (line.bareHud || line.blockTags.includes('hud') || line.blockTags.includes('cad_cue')) {
            return { item: null, invalid: true };
        }
        if (line.storyVisible) hasStoryBefore = true;
    }
    if (!hasStoryBefore) return { item: null, invalid: true };
    if (bareHudKeys && extractBareTrailingHud(raw.slice(0, fxLine.start), { allowedKeys: bareHudKeys })) {
        return { item: null, invalid: true };
    }

    let stage = 0; // 0 = none, 1 = hud, 2 = cue
    let hudClosed = false;
    let hudIsBare = false;
    let cueClosed = false;
    for (let i = fxIdx + 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.kind === 'blank') {
            if (stage === 1) hudClosed = true;
            if (stage === 2) cueClosed = true;
            continue;
        }
        if (line.bareHud) {
            if (!(stage === 0 || (stage === 1 && !hudClosed && hudIsBare))) {
                return { item: null, invalid: true };
            }
            stage = 1;
            hudIsBare = true;
            continue;
        }
        if (line.kind === 'excluded' && line.blockEvents?.length > 0
            && line.blockEvents.every(ev => ev.name === 'hud' || ev.name === 'cad_cue')) {
            for (const ev of line.blockEvents) {
                if (ev.name === 'hud') {
                    if (ev.type === 'open') {
                        if (stage !== 0) return { item: null, invalid: true };
                        stage = 1;
                        hudIsBare = false;
                        hudClosed = false;
                    } else if (ev.type === 'continue') {
                        if (!(stage === 1 && !hudClosed && !hudIsBare)) {
                            return { item: null, invalid: true };
                        }
                    } else if (ev.type === 'close') {
                        if (!(stage === 1 && !hudClosed && !hudIsBare)) {
                            return { item: null, invalid: true };
                        }
                        hudClosed = true;
                    }
                } else if (ev.type === 'open') {
                    if (stage >= 2) return { item: null, invalid: true };
                    if (stage === 1) hudClosed = true;
                    stage = 2;
                    cueClosed = false;
                } else if (ev.type === 'continue') {
                    if (!(stage === 2 && !cueClosed)) return { item: null, invalid: true };
                } else if (ev.type === 'close') {
                    if (!(stage === 2 && !cueClosed)) return { item: null, invalid: true };
                    cueClosed = true;
                }
            }
            continue;
        }
        return { item: null, invalid: true };
    }

    const withoutLeading = fxLine.value.replace(/^[ \t]{0,3}/, '');
    const trimmed = withoutLeading.replace(/[ \t]+$/, '');
    if (trimmed.length > MAX_FX_LINE_POINTS * 2 || Array.from(trimmed).length > MAX_FX_LINE_POINTS) {
        return { item: null, invalid: true };
    }
    if (!trimmed.startsWith(FX1_PREFIX) || !trimmed.endsWith(FX1_SUFFIX)
        || trimmed.length <= FX1_PREFIX.length + FX1_SUFFIX.length) {
        return { item: null, invalid: true };
    }

    const parts = trimmed.slice(FX1_PREFIX.length, -FX1_SUFFIX.length).split('|');
    if (parts.length !== 3 || parts[0] !== 'T' || !speaker) return { item: null, invalid: true };
    if (UNSAFE_FIELD.test(parts[1]) || parts[1].trim().normalize('NFC') !== speaker) {
        return { item: null, invalid: true };
    }
    if (UNSAFE_FIELD.test(parts[2])) return { item: null, invalid: true };
    const text = parts[2].trim();
    if (!safeField(text, MAX_FX_TEXT_POINTS)) return { item: null, invalid: true };

    const visibleStoryNfc = lines
        .filter(line => line.storyVisible)
        .map(line => line.value)
        .join('\n')
        .normalize('NFC');
    if (visibleStoryNfc.includes(text.normalize('NFC'))) {
        return { item: null, invalid: false };
    }

    const start = fxLine.start + (fxLine.value.length - withoutLeading.length);
    return {
        item: {
            source: 'fx1',
            kind: 'thought',
            speaker,
            text,
            start,
            end: start + trimmed.length,
        },
        invalid: false,
    };
}

/**
 * Plan Auto and Phase B (`fx1` thought-only) cards for a raw assistant message
 * that the caller has already checked for eligibility. Offsets refer to the
 * original UTF-16 string.
 * @param {string} raw
 * @param {Context} context
 * @returns {Plan}
 */
export function parseImmersive(raw, context) {
    const plan = { items: [], reasons: [], reservedLines: [] };
    if (typeof raw !== 'string' || !raw) return plan;
    if (raw.length > MAX_RAW_UNITS) {
        plan.reasons.push('over_limit');
        return plan;
    }

    const lines = readLines(raw, plan.reservedLines);
    if (!classifyLines(lines)) {
        plan.reasons.push('ambiguous_wrapper');
        return plan;
    }
    const bareHudKeys = context?.bareHudKeys;
    const validBareHudKeys = Array.isArray(bareHudKeys) && bareHudKeys.length
        && bareHudKeys.every(key => typeof key === 'string')
        ? bareHudKeys
        : null;
    if (validBareHudKeys) {
        const hud = extractBareTrailingHud(raw, { allowedKeys: validBareHudKeys });
        if (hud) {
            const start = hud.stripStartIndex ?? hud.startIndex;
            const end = hud.stripEndIndex ?? hud.endIndex;
            for (const line of lines) {
                if (line.start < end && line.end > start) {
                    line.kind = 'excluded';
                    line.bareHud = true;
                    line.storyVisible = false;
                }
            }
        }
    }

    const speaker = getSpeaker(context);
    const allowThought = context?.allowThought === true;
    const fxResult = parseFxThought(raw, lines, allowThought ? speaker : null, validBareHudKeys);
    const used = new Set();
    if (fxResult.item) {
        used.add('thought');
        plan.items.push(fxResult.item);
    } else if (fxResult.invalid) {
        plan.reasons.push('invalid_fx');
    }

    const candidates = collectCandidates(lines, speaker, allowThought);
    const counts = new Map();
    for (const { key } of candidates) counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const { item, key } of candidates) {
        const slot = item.kind === 'thought' ? 'thought' : 'object';
        if (counts.get(key) !== 1 || used.has(slot)) continue;
        used.add(slot);
        plan.items.push(item);
        if (used.size === 2) break;
    }
    plan.items.sort((a, b) => a.start - b.start);
    return plan;
}

export const FX1_PARTIAL_PREFIX_RE = /^[ \t]{0,3}:(?::(?:c(?:a(?:d(?:f(?:x(?:1)?)?)?)?)?)?)?$/;

/**
 * Pure streaming/DOM mask analyzer for reserved `::cadfx1|...` lines.
 * Runs independently of the 65,536-unit parser ceiling.
 * @param {string} rawText
 * @param {{streaming?: boolean}} [opts]
 * @returns {{hasAny: boolean, reservedLines: string[], streamingPrefix: string}}
 */
export function analyzeFxMaskTargets(rawText, { streaming = false } = {}) {
    if (typeof rawText !== 'string' || !rawText) {
        return { hasAny: false, reservedLines: [], streamingPrefix: '' };
    }
    const lines = rawText.split(/\r?\n/);
    const reservedLines = [];
    for (const line of lines) {
        if (RESERVED_LINE.test(line)) reservedLines.push(line.trim());
    }
    let streamingPrefix = '';
    if (streaming && lines.length > 0) {
        const last = lines[lines.length - 1];
        if (!RESERVED_LINE.test(last) && FX1_PARTIAL_PREFIX_RE.test(last)) {
            streamingPrefix = last.trim();
        }
    }
    return {
        hasAny: reservedLines.length > 0 || Boolean(streamingPrefix),
        reservedLines,
        streamingPrefix,
    };
}

const FX_TURN_TYPES = new Set(['normal', 'swipe', 'regenerate']);
const FX_DIRECTIVE = 'Keep letters/tickets in prose. Thai paragraph forms: ในจดหมายเขียนว่า "…" or บนตั๋วรถไฟเขียนว่า "…". Only if meaningful, add one optional line just after prose (exact replying name, never player, story language, ≤120 chars, no markup, pipes in fields or essential facts): ::cadfx1|T|name|unspoken thought::';

export function getFxTurnReason({
    enabled, mode, singleChat, speaker, player, lastUserMessage, presetReady, hostSupported,
    genType, hasTurnOverride, allowThought, chatForTurn = [],
} = {}) {
    if (!enabled || mode !== 'immersive') return 'mode_inactive';
    const replyingName = getSpeaker({ speaker, player });
    if (!singleChat || !replyingName || replyingName.includes('|') || !lastUserMessage?.trim()) {
        return 'chat_ineligible';
    }
    if (!presetReady) return 'preset_unready';
    if (!hostSupported) return 'host_unready';
    if (!FX_TURN_TYPES.has(genType)) return 'generation_ineligible';
    if (hasTurnOverride) return 'turn_override';
    const history = Array.isArray(chatForTurn) ? chatForTurn : [];
    const previousReply = history.findLast(message => message && !message.is_user && !message.is_system
        && (!message.role || message.role === 'assistant'));
    if (typeof previousReply?.mes === 'string' && previousReply.mes.split(/\r?\n/).some(line => RESERVED_LINE.test(line))) {
        return 'previous_fx';
    }
    if (allowThought !== true) return 'thought_disabled';
    return 'ok';
}

export function buildFxDirective(turn) {
    return getFxTurnReason(turn) === 'ok' ? FX_DIRECTIVE : '';
}

export const DEFAULT_FX_HOST_CERTIFICATION = Object.freeze({
    'st-dom': false,
    'tauri-managed': false,
    'tauri-dom': false,
});

/**
 * Pure host capability gate for Phase B (`fx1`) streaming protection.
 * All paths default to uncertified (`false`) until proven on live hosts.
 */
export function resolveFxHostSupport({
    tauriSurface = null,
    hasSillyTavernContext = false,
    chatSurfaceRegistered = false,
    hasChatRoot = false,
    observerConnected = false,
    presetFxReady = false,
    certification = DEFAULT_FX_HOST_CERTIFICATION,
} = {}) {
    if (!presetFxReady) {
        return { supported: false, path: null, reason: 'preset_missing' };
    }
    if (!tauriSurface || typeof tauriSurface !== 'object') {
        return { supported: false, path: null, reason: 'host_unverified' };
    }
    let path = null;
    if (tauriSurface.isTauriTavern) {
        if (tauriSurface.managedOwnershipRequired) {
            if (!chatSurfaceRegistered) {
                return { supported: false, path: 'tauri-managed', reason: 'chat_surface_unregistered' };
            }
            path = 'tauri-managed';
        } else {
            if (!hasChatRoot || !observerConnected) {
                return { supported: false, path: 'tauri-dom', reason: 'observer_unready' };
            }
            path = 'tauri-dom';
        }
    } else {
        if (!hasSillyTavernContext || !hasChatRoot || !observerConnected) {
            return { supported: false, path: 'st-dom', reason: 'observer_unready' };
        }
        path = 'st-dom';
    }
    if (certification?.[path] !== true) {
        return { supported: false, path, reason: 'host_unverified' };
    }
    return { supported: true, path, reason: 'ok' };
}
