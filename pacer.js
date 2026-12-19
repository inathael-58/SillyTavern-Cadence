/**
 * Cadence — Standalone Auto-Pacer (0 API Call)
 * - Auto-Drip Clock: 3-stage deterministic progression (foreshadow -> pressure -> reveal) for hidden threads.
 * - Calm-Streak Heartbeat: organic scene pulse when a beat lingers quietly >= 7 bot turns.
 * - Timeline-Exact Rollback on Delete / Branch / Swipe, and Auto-Yield to Ouroboros / AYC / Beat Mode.
 * Pure logic (zero DOM, zero SillyTavern imports) so everything runs under `node --test`.
 */

import { extractHudRaw, parseHudEntries } from './hud.js';

export const DEFAULT_PACER_STATE = Object.freeze({
    stage1Turn: null,
    stage2Turn: null,
    stage3Turn: null,
    lastPulseTurn: 0,
});

function toNullableTurn(val) {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

export function sanitizePacerState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const pulse = Number(src.lastPulseTurn);
    return {
        stage1Turn: toNullableTurn(src.stage1Turn),
        stage2Turn: toNullableTurn(src.stage2Turn),
        stage3Turn: toNullableTurn(src.stage3Turn),
        lastPulseTurn: Number.isFinite(pulse) && pulse >= 0 ? Math.floor(pulse) : 0,
    };
}

/**
 * Deterministic 32-bit unsigned FNV-1a hash for per-chat drip timing.
 * @param {string} chatId
 * @returns {number}
 */
export function hashChatSeed(chatId) {
    const str = String(chatId || 'cadence-default');
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

/**
 * Deterministic 3-stage drip schedule from chatId:
 * - t1: 4..7
 * - gap2: 6..10 after stage 1
 * - gap3: 8..12 after stage 2
 */
export function computeDripSchedule(chatId) {
    const h = hashChatSeed(chatId);
    const t1 = 4 + (h % 4);
    const gap2 = 6 + ((h >>> 3) % 5);
    const gap3 = 8 + ((h >>> 6) % 5);
    return { t1, gap2, gap3 };
}

/**
 * Counts consecutive quiet bot turns where `<hud>` `loc` has not changed (forward fold, delta-HUD aware).
 * When HUD is disabled, falls back to turns elapsed since `lastPulseTurn`.
 */
export function countCalmStreak(chat, { hudEnabled = false, botTurnCount = 0, lastPulseTurn = 0 } = {}) {
    if (!hudEnabled) {
        return Math.max(0, botTurnCount - lastPulseTurn);
    }
    if (!Array.isArray(chat) || !chat.length) return 0;

    let currentLoc = '';
    let streak = 0;
    for (const msg of chat) {
        if (!msg || msg.is_user || msg.is_system) continue;
        const raw = extractHudRaw(msg.mes);
        const entries = raw ? parseHudEntries(raw) : {};
        const nextLoc = String(entries.loc ?? '').trim().toLowerCase();
        if (nextLoc && currentLoc && nextLoc !== currentLoc) {
            currentLoc = nextLoc;
            streak = 1;
        } else {
            if (nextLoc) currentLoc = nextLoc;
            streak++;
        }
    }
    return streak;
}

/**
 * Evaluates Standalone Auto-Pacer for the current turn (Zone C directive only — never touches Zone A).
 *
 * @param {{
 *   enabled?: boolean,
 *   ouroborosPresent?: boolean,
 *   beatMode?: string,
 *   aycActive?: boolean,
 *   chat?: Array<any>,
 *   botTurnCount?: number,
 *   chatId?: string,
 *   opposition?: { kind?: string, depth?: string, ouroboros_seed_en?: string } | null,
 *   pacer?: { stage1Turn?: number|null, stage2Turn?: number|null, stage3Turn?: number|null, lastPulseTurn?: number } | null,
 *   hudEnabled?: boolean,
 * }} opts
 */
export function evaluateAutoPacer({
    enabled = true,
    ouroborosPresent = false,
    beatMode = 'auto',
    aycActive = false,
    chat = [],
    botTurnCount,
    chatId = '',
    opposition = null,
    pacer = null,
    hudEnabled = false,
} = {}) {
    const cleanPacer = sanitizePacerState(pacer);

    // Yield / pause gates (strict priority order)
    if (!enabled) {
        return { applied: false, status: 'disabled', stage: null, directive: '', nextPacer: cleanPacer, rolledBack: false };
    }
    if (ouroborosPresent) {
        return { applied: false, status: 'yielded_ouroboros', stage: null, directive: '', nextPacer: cleanPacer, rolledBack: false };
    }
    if (beatMode === 'hold' || beatMode === 'drive' || beatMode === 'lust') {
        return { applied: false, status: 'paused_beat', stage: null, directive: '', nextPacer: cleanPacer, rolledBack: false };
    }
    if (aycActive) {
        return { applied: false, status: 'bypassed_ayc', stage: null, directive: '', nextPacer: cleanPacer, rolledBack: false };
    }

    const turnCount = Number.isFinite(Number(botTurnCount))
        ? Math.max(0, Math.floor(Number(botTurnCount)))
        : (Array.isArray(chat) ? chat.filter(m => m && !m.is_user && !m.is_system).length : 0);

    // Timeline-Exact Rollback before evaluation (Delete / Branch / Swipe safe)
    const nextPacer = { ...cleanPacer };
    if (nextPacer.stage3Turn != null && turnCount <= nextPacer.stage3Turn) nextPacer.stage3Turn = null;
    if (nextPacer.stage2Turn != null && turnCount <= nextPacer.stage2Turn) nextPacer.stage2Turn = null;
    if (nextPacer.stage1Turn != null && turnCount <= nextPacer.stage1Turn) nextPacer.stage1Turn = null;
    if (nextPacer.lastPulseTurn > turnCount) nextPacer.lastPulseTurn = 0;

    const rolledBack =
        nextPacer.stage1Turn !== cleanPacer.stage1Turn
        || nextPacer.stage2Turn !== cleanPacer.stage2Turn
        || nextPacer.stage3Turn !== cleanPacer.stage3Turn
        || nextPacer.lastPulseTurn !== cleanPacer.lastPulseTurn;

    const seed = String(opposition?.ouroboros_seed_en ?? '').trim();
    const hasHiddenSeed = Boolean(seed) && opposition?.depth !== 'surface';
    const isReady = beatMode === 'ready';

    // Mode A: Auto-Drip 3 stages
    if (hasHiddenSeed && nextPacer.stage3Turn == null) {
        const schedule = computeDripSchedule(chatId);

        if (nextPacer.stage1Turn == null && (turnCount >= schedule.t1 || isReady)) {
            nextPacer.stage1Turn = turnCount;
            return {
                applied: true,
                status: 'fired_stage1',
                stage: 'foreshadow',
                directive: `[Story Thread · Subtle Omen]\nHidden thread (do NOT expose culprit or full secret): ${seed}\nDrop only one faint omen, rumor, or peripheral sign hinting something moves beneath the surface.`,
                nextPacer,
                schedule,
                rolledBack,
            };
        }

        if (nextPacer.stage1Turn != null && nextPacer.stage2Turn == null && (turnCount >= nextPacer.stage1Turn + schedule.gap2 || isReady)) {
            nextPacer.stage2Turn = turnCount;
            return {
                applied: true,
                status: 'fired_stage2',
                stage: 'pressure',
                directive: `[Story Thread · Indirect Pressure]\nHidden thread (keep secret identity/agenda concealed if hidden): ${seed}\nLet this force apply indirect friction, an obstacle, or a proxy move that nudges the scene.`,
                nextPacer,
                schedule,
                rolledBack,
            };
        }

        if (nextPacer.stage2Turn != null && nextPacer.stage3Turn == null && (turnCount >= nextPacer.stage2Turn + schedule.gap3 || isReady)) {
            nextPacer.stage3Turn = turnCount;
            return {
                applied: true,
                status: 'fired_stage3',
                stage: 'reveal',
                directive: `[Story Thread · Confrontation]\nActive thread: ${seed}\nBring this conflict into open view or direct confrontation organically this turn.`,
                nextPacer,
                schedule,
                rolledBack,
            };
        }

        return {
            applied: false,
            status: 'waiting_drip',
            stage: null,
            directive: '',
            nextPacer,
            schedule,
            rolledBack,
        };
    }

    // Mode B: Calm-Streak Heartbeat (no hidden seed, or all 3 drip stages already completed)
    const calmStreak = countCalmStreak(chat, {
        hudEnabled,
        botTurnCount: turnCount,
        lastPulseTurn: nextPacer.lastPulseTurn,
    });

    if (calmStreak >= 7 && (turnCount - nextPacer.lastPulseTurn) >= 7) {
        nextPacer.lastPulseTurn = turnCount;
        return {
            applied: true,
            status: 'fired_pulse',
            stage: 'pulse',
            directive: '[Scene Pulse] The current beat has lingered quietly: organically advance an established detail, promise, NPC errand, or lore thread already present in this story without inventing random outside interruptions.',
            nextPacer,
            calmStreak,
            rolledBack,
        };
    }

    return {
        applied: false,
        status: 'idle',
        stage: null,
        directive: '',
        nextPacer,
        calmStreak,
        rolledBack,
    };
}
