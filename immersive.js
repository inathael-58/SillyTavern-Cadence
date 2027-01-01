import { extractBareTrailingHud } from './hud.js';

const MAX_RAW_UNITS = 65_536;
const RESERVED_LINE = /^[ \t]{0,3}::cadfx1\|/;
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
const PRONOUNS = new Set(['ฉัน', 'ผม', 'เขา', 'เธอ', 'คุณ', 'เรา']);
const QUOTE = /["“”]/;
const QUOTED_TEXT = /^(?:"([^"“”]*)"|“([^"“”]*)”)$/u;
const UNSAFE_FIELD = /[<>\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]|::|\{\{|\}\}|\[\[CADENCE:|^\s*\/|\b[a-z][a-z\d+.-]*:\/\/|\b(?:mailto|data|javascript|vbscript|file|tel|sms|blob|urn):|&(?:lt|gt|amp|quot|apos|lbrace|rbrace|lcub|rcub|colon|sol|tab|newline|#\d+|#x[0-9a-f]+);/i;

/**
 * @typedef {{speaker: string, player: string, allowThought: boolean, bareHudKeys: string[] | null}} Context
 * @typedef {{source: 'auto', kind: 'thought' | 'letter' | 'ticket', speaker: string | null,
 *   text: string, start: number, end: number}} Item
 * @typedef {{items: Item[], reasons: string[], reservedLines: [number, number][]}} Plan
 */

function readLines(raw, reservedLines) {
    const lines = [];
    for (const match of raw.matchAll(/[^\n]*(?:\n|$)/g)) {
        if (!match[0]) break;
        const start = match.index;
        const end = start + match[0].length;
        const value = match[0].replace(/\r?\n$/, '');
        const reserved = RESERVED_LINE.test(value);
        if (reserved) reservedLines.push([start, end]);
        lines.push({ value, start, end, reserved, kind: BLANK_LINE.test(value) ? 'blank' : 'prose' });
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
    let touched = state.wrapper !== null;
    let inline = touched && !state.wrapper.block;
    let outsideText = false;
    let cursor = 0;

    while (cursor < value.length) {
        if (state.wrapper?.name === '!--') {
            const endComment = state.wrapper.escaped ? /--&gt;/gi : /-->/g;
            endComment.lastIndex = cursor;
            const end = endComment.exec(value);
            if (!end) break;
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
            state.wrapper = null;
        } else {
            if (state.wrapper) return null;
            if (!VOID_TAGS.has(name)) {
                state.wrapper = { name, escaped, block };
            }
        }
        cursor = end.end;
    }

    if (!touched) return BLANK_LINE.test(value) ? 'blank' : 'prose';
    return outsideText || inline ? 'mixed' : 'excluded';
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
            if (delimiter && delimiter[1][0] === fence[0]
                && delimiter[1].length >= fence.length
                && BLANK_LINE.test(value.slice(delimiter[0].length))) fence = null;
            continue;
        }

        if (line.reserved) {
            line.kind = 'excluded';
            listIndent = null;
            continue;
        }
        if (!state.wrapper && BLOCKQUOTE.test(value)) {
            line.kind = 'excluded';
            if (listIndent !== null && value.indexOf('>') < listIndent) listIndent = null;
            continue;
        }
        if (delimiter && (delimiter[1][0] === '~' || !value.slice(delimiter[0].length).includes('`'))) {
            fence = delimiter[1];
            line.kind = 'excluded';
            if (listIndent !== null && delimiter[0].length - fence.length < listIndent) listIndent = null;
            continue;
        }
        if (!state.wrapper && INDENTED_CODE.test(value) && !BLANK_LINE.test(value)) {
            line.kind = 'mixed';
            continue;
        }

        line.kind = classifyHtml(value, state);
        if (line.kind === null) return false;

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
    if (context?.allowThought !== true || typeof context.speaker !== 'string'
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

function parseParagraph(line, speaker) {
    const trimmedStart = line.value.trimStart();
    const paragraph = trimmedStart.trimEnd();
    const quote = readImmersiveQuote(paragraph);
    if (!quote) return null;

    const prefix = quote.before.trimEnd().normalize('NFC');
    const { text } = quote;
    let kind;
    if (prefix === 'ในจดหมายเขียนว่า') kind = 'letter';
    else if (prefix === 'บนตั๋วรถไฟเขียนว่า') kind = 'ticket';
    else if (speaker && (prefix === `${speaker}คิดในใจว่า` || prefix === `${speaker}นึกในใจว่า`)) kind = 'thought';
    else return null;

    if (!safeField(text, kind === 'letter' ? 500 : 180)) return null;
    const start = line.start + line.value.length - trimmedStart.length;
    const item = { source: 'auto', kind, speaker: kind === 'thought' ? speaker : null,
        text, start, end: start + paragraph.length };
    return { item, key: JSON.stringify([prefix, text.normalize('NFC')]) };
}

function collectCandidates(lines, speaker) {
    const candidates = [];
    let last = lines.length - 1;
    while (last >= 0 && (lines[last].kind === 'excluded' || lines[last].kind === 'blank')) last--;

    let paragraph = null;
    let lineCount = 0;
    for (let index = 0; index <= last + 1; index++) {
        const line = lines[index];
        if (index > last || line.kind === 'blank') {
            if (lineCount === 1 && paragraph.kind === 'prose') {
                const candidate = parseParagraph(paragraph, speaker);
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

/**
 * Plan Auto cards for a raw assistant message that the caller has already
 * checked for eligibility. Offsets refer to the original UTF-16 string.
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
    if (Array.isArray(bareHudKeys) && bareHudKeys.length && bareHudKeys.every(key => typeof key === 'string')) {
        const hud = extractBareTrailingHud(raw, { allowedKeys: bareHudKeys });
        if (hud) {
            const start = hud.stripStartIndex ?? hud.startIndex;
            const end = hud.stripEndIndex ?? hud.endIndex;
            for (const line of lines) {
                if (line.start < end && line.end > start) line.kind = 'excluded';
            }
        }
    }

    const candidates = collectCandidates(lines, getSpeaker(context));
    const counts = new Map();
    for (const { key } of candidates) counts.set(key, (counts.get(key) ?? 0) + 1);
    const used = new Set();
    for (const { item, key } of candidates) {
        const slot = item.kind === 'thought' ? 'thought' : 'object';
        if (counts.get(key) !== 1 || used.has(slot)) continue;
        used.add(slot);
        plan.items.push(item);
        if (used.size === 2) break;
    }
    return plan;
}
