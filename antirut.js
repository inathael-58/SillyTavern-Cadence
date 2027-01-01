/**
 * Cadence — Phase 3 Thai-Tuned Anti-Rut Detector (0 API calls, pure JS).
 * Scans the last 2–3 bot replies for structural ruts and emits at most 1 Zone C nudge line
 * per turn, respecting per-rule cooldowns, Slop Guard Nudge Budget, As you command bypass,
 * and Intimacy · Lust pause.
 */

import { stripThinkingBlocks, HUD_FINAL_HIDE_RE } from './hud.js';
import { stripFxLines } from './immersive.js';

export const ANTIRUT_RULES = Object.freeze([
    {
        id: 'question_ending',
        label: 'จบด้วยคำถาม',
        cooldown: 1,
        nudge: '[Anti-Rut] Land the ending on a concrete gesture, spoken statement, or unforced silence. Do not close with a question or interrogative prompt.',
    },
    {
        id: 'stalled_opening',
        label: 'ชะงักก่อนพูด',
        cooldown: 3,
        nudge: '[Anti-Rut] Open this turn cold with dialogue, mid-action, or an environmental shift; skip pausing, sighing, or staring before speaking.',
    },
    {
        id: 'waiting_ending',
        label: 'ท่าจบยืนรอผู้ใช้',
        cooldown: 2,
        nudge: '[Anti-Rut] End on the character\'s own action or spoken line; do not close with them waiting expectantly for {{user}}\'s answer.',
    },
    {
        id: 'emotional_coda',
        label: 'ย่อหน้าปิดขยี้อารมณ์',
        cooldown: 3,
        nudge: '[Anti-Rut] Stop cleanly on dialogue or concrete action; skip a trailing short reflection paragraph summarizing the emotion.',
    },
    {
        id: 'frozen_monologue',
        label: 'นิ่งคิดเยอะจนฉากแช่แข็ง',
        cooldown: 3,
        nudge: '[Anti-Rut] Bring the exchange back into live spoken dialogue and physical interaction; trim long internal monologue this turn.',
    },
    {
        id: 'uniform_structure',
        label: 'ทรงย่อหน้าเท่ากันเป๊ะ',
        cooldown: 3,
        nudge: '[Anti-Rut] Break the repeating paragraph silhouette: vary paragraph count, line rhythm, and opening beat noticeably this turn.',
    },
]);

/** Rules allowed to fire even during Lust mode to prevent multi-turn paragraph monotonicity. */
export const LUST_ALLOWED_RUT_RULES = new Set(['uniform_structure']);

const OPENING_STALL_RE = /(ชะงัก|นิ่ง|เงียบ|ถอนหายใจ|สบตา|จ้อง|หลุบตา|ขมวดคิ้ว)/;
const DIALOGUE_OPEN_RE = /^\s*["“「『]/;
const DIALOGUE_SPAN_RE = /["“][^"”\n]{2,}["”]|「[^」\n]{2,}」|『[^』\n]{2,}』/g;
const QUESTION_END_RE = /([?？]|ไหม|มั้ย|เหรอ|หรือเปล่า|รึเปล่า|ล่ะ|หรือไม่|หรือยัง|หรือไร|หรือกระไร|หรือ|เช่นไร|อย่างไร|ยังไง|สิ่งใด|อะไร|ผู้ใด|ใคร|เหตุใด|ทำไม|เมื่อใด|เมื่อไหร่|ที่ไหน|ไหน|เล่า)(?:\s*(?:ครับ|ค่ะ|คะ|นะ|น่ะ|สิ|ขอรับ|เจ้าค่ะ|เพคะ|พ่ะย่ะค่ะ|พระเจ้าค่ะ)){0,2}[\s"”」』’)…!.?？]*$/;
const INDEFINITE_ENDINGS = new Set(['อะไร', 'สิ่งใด', 'ใคร', 'ผู้ใด']);
const NEGATIVE_CLAUSE_RE = /ไม่(?:ได้|เคย|มี|พูด|เอ่ย|บอก|เห็น|พบ|รู้|ตอบ)[^\n"“”「」『』.!?！？…]{0,40}$/;
const WHY_CLAUSE_RE = /(?:^|[\n"“「『.!?！？…])\s*(?:แล้ว\s*)?(?:เหตุใด|ทำไม)/;
const NARRATIVE_TELL_RE = /(?:เริ่ม|กำลัง|ลงมือ|หยุด|จึง|กลับมา|ก็|เคย|จะ)\s*$/;
const WAITING_END_RE = /(รอฟัง|รอคำตอบ|รอคอย|ส่งสายตารอ|เฝ้ารอคำตอบ|รอการตอบรับ|รอให้[^\n]{0,20}(?:พูด|ตอบ))/;

/** Strips <think>, <hud>, <cad_cue>, and reserved fx1 lines to analyze only visible story prose. */
export function cleanProseForRut(raw) {
    return stripThinkingBlocks(stripFxLines(raw))
        .replace(HUD_FINAL_HIDE_RE, '')
        .trim();
}

/** Splits clean prose into non-empty paragraphs. */
export function splitParagraphs(prose) {
    return String(prose || '')
        .split(/\n\s*\n+/)
        .map(p => p.trim())
        .filter(Boolean);
}

/** Measures spoken dialogue ratio (quoted characters / total visible characters). */
export function dialogueRatio(prose) {
    const clean = String(prose || '').trim();
    if (!clean.length) return 0;
    const matches = clean.match(DIALOGUE_SPAN_RE) || [];
    const dlgChars = matches.reduce((sum, m) => sum + m.length, 0);
    return dlgChars / clean.length;
}

/** Checks if a user message contains spoken dialogue (or direct spoken address). */
export function messageHasDialogue(text) {
    const s = String(text || '');
    return DIALOGUE_SPAN_RE.test(s);
}

/** Extracts the last N non-system bot replies along with the preceding user message for each. */
export function recentBotTurns(chat, limit = 3) {
    if (!Array.isArray(chat) || !chat.length) return [];
    const turns = [];
    for (let i = chat.length - 1; i >= 0 && turns.length < limit; i--) {
        const msg = chat[i];
        if (!msg || msg.is_user || msg.is_system) continue;
        const prose = cleanProseForRut(msg.mes);
        if (!prose) continue;
        // Find nearest preceding user message
        let prevUser = '';
        for (let j = i - 1; j >= 0; j--) {
            if (chat[j]?.is_user && !chat[j]?.is_system) {
                prevUser = String(chat[j].mes || '');
                break;
            }
        }
        turns.unshift({ index: i, prose, paragraphs: splitParagraphs(prose), prevUser });
    }
    return turns;
}

function hasQuestionEnding(text) {
    const match = QUESTION_END_RE.exec(text);
    if (!match) return false;
    if (/[?？]/.test(match[0])) return true;

    const ending = match[1];
    const prefix = text.slice(0, match.index);
    if (ending === 'เล่า') return !NARRATIVE_TELL_RE.test(prefix);
    if (INDEFINITE_ENDINGS.has(ending) && NEGATIVE_CLAUSE_RE.test(prefix)) {
        return WHY_CLAUSE_RE.test(prefix);
    }
    return true;
}

function endsWithQuestion({ prose, paragraphs }) {
    if (hasQuestionEnding(paragraphs.at(-1) || '')) return true;

    // Locate complete quotes before testing the distance from the end. Slicing
    // first can turn an earlier closing mark into an opening one.
    const lastQuote = Array.from(prose.matchAll(DIALOGUE_SPAN_RE)).at(-1);
    return Boolean(lastQuote
        && lastQuote.index + lastQuote[0].length >= prose.length - 380
        && hasQuestionEnding(lastQuote[0].slice(1, -1)));
}

/** Evaluates all 6 Thai-tuned structural rut rules against recent bot turns. */
export function detectStructuralRuts(chat) {
    const turns = recentBotTurns(chat, 3);
    const triggered = [];
    if (turns.length < 2) return { triggered, turnsAnalyzed: turns.length };

    const last2 = turns.slice(-2);

    // 1. จบด้วยคำถาม (ends with ? or Thai question particle, 2 consecutive turns)
    const question2 = last2.every(endsWithQuestion);
    if (question2) triggered.push('question_ending');

    // 2. ชะงักก่อนพูด (first 80 chars not dialogue + stall verb, 2 consecutive turns)
    const stalled2 = last2.every(t => {
        const head = t.prose.slice(0, 80);
        return !DIALOGUE_OPEN_RE.test(head) && OPENING_STALL_RE.test(head);
    });
    if (stalled2) triggered.push('stalled_opening');

    // 3. ท่าจบยืนรอผู้ใช้ (last 140 chars match waiting phrases, 2 consecutive turns)
    const waiting2 = last2.every(t => WAITING_END_RE.test(t.prose.slice(-140)));
    if (waiting2) triggered.push('waiting_ending');

    // 4. ย่อหน้าปิดขยี้อารมณ์ (dialogue earlier + final paragraph non-dialogue < 280 chars, 3 consecutive turns)
    if (turns.length >= 3) {
        const coda3 = turns.every(t => {
            if (t.paragraphs.length < 2) return false;
            const earlier = t.paragraphs.slice(0, -1).join('\n');
            const lastP = t.paragraphs[t.paragraphs.length - 1];
            return messageHasDialogue(earlier) && !messageHasDialogue(lastP) && lastP.length < 280;
        });
        if (coda3) triggered.push('emotional_coda');
    }

    // 5. นิ่งคิดเยอะจนฉากแช่แข็ง (> 1,800 chars, dialogue < 12%, user spoke, 2 consecutive turns)
    const frozen2 = last2.every(t =>
        t.prose.length > 1800
        && dialogueRatio(t.prose) < 0.12
        && messageHasDialogue(t.prevUser),
    );
    if (frozen2) triggered.push('frozen_monologue');

    // 6. ทรงย่อหน้าเท่ากันเป๊ะ (same paragraph count >= 3 & char spread < 15%, 3 consecutive turns)
    if (turns.length >= 3) {
        const counts = turns.map(t => t.paragraphs.length);
        const sameCount = counts[0] >= 3 && counts.every(c => c === counts[0]);
        const lens = turns.map(t => t.prose.length);
        const maxL = Math.max(...lens);
        const minL = Math.min(...lens);
        if (sameCount && maxL > 0 && (maxL - minL) / maxL < 0.15) {
            triggered.push('uniform_structure');
        }
    }

    return { triggered, turnsAnalyzed: turns.length };
}

/** Counts active warning bullet lines injected by Slop Guard in ST's extensionPrompts. */
export function countSlopGuardPromptLines(slopGuardPromptText) {
    const s = String(slopGuardPromptText ?? '').trim();
    if (!s) return 0;
    return s.split(/\r?\n/).filter(l => l.trim().startsWith('- ')).length;
}

/**
 * Evaluates Anti-Rut with cooldowns, Slop Guard Nudge Budget, As you command bypass, and Lust pause.
 *
 * @param {{
 *   chat: any[],
 *   enabled: boolean,
 *   beatSignal?: { pauseAntiRut?: boolean },
 *   aycActive?: boolean,
 *   slopGuardLines?: number,
 *   cooldowns?: Record<string, number>,
 *   turnNumber?: number,
 * }} opts
 */
export function evaluateAntiRut({
    chat,
    enabled = true,
    beatSignal = {},
    aycActive = false,
    slopGuardLines = 0,
    cooldowns = {},
    turnNumber = 0,
} = {}) {
    const base = {
        status: 'ok', // ok | disabled | paused_lust | bypassed_ayc | yielded_slop | clean | cooldown | fired
        ruleId: null,
        ruleLabel: '',
        nudge: '',
        triggered: [],
        nextCooldowns: { ...cooldowns },
    };

    if (!enabled) return { ...base, status: 'disabled' };
    if (aycActive) return { ...base, status: 'bypassed_ayc' };
    if (Number(slopGuardLines) >= 2) return { ...base, status: 'yielded_slop' };

    if (beatSignal?.pauseAntiRut) {
        const { triggered } = detectStructuralRuts(chat);
        const allowedTriggered = triggered.filter(id => LUST_ALLOWED_RUT_RULES.has(id));
        for (const rule of ANTIRUT_RULES) {
            if (!allowedTriggered.includes(rule.id)) continue;
            const readyAt = Number(cooldowns[rule.id] ?? 0);
            if (turnNumber < readyAt) continue;

            const nextCooldowns = { ...cooldowns, [rule.id]: turnNumber + rule.cooldown };
            return {
                ...base,
                status: 'fired',
                ruleId: rule.id,
                ruleLabel: rule.label,
                nudge: rule.nudge,
                triggered: allowedTriggered,
                nextCooldowns,
            };
        }
        return { ...base, status: 'paused_lust', triggered: allowedTriggered };
    }

    const { triggered } = detectStructuralRuts(chat);
    if (!triggered.length) return { ...base, status: 'clean' };

    // Pick first triggered rule in priority order that is not on cooldown
    for (const rule of ANTIRUT_RULES) {
        if (!triggered.includes(rule.id)) continue;
        const readyAt = Number(cooldowns[rule.id] ?? 0);
        if (turnNumber < readyAt) continue;

        const nextCooldowns = { ...cooldowns, [rule.id]: turnNumber + rule.cooldown };
        return {
            ...base,
            status: 'fired',
            ruleId: rule.id,
            ruleLabel: rule.label,
            nudge: rule.nudge,
            triggered,
            nextCooldowns,
        };
    }

    return { ...base, status: 'cooldown', triggered };
}
