/**
 * SillyTavern-Cadence — Full Runtime Entrypoint (Phase 1 + Phase 2 + Phase 3 + Universal Auto-Sampling)
 * Type A: Cadence v0.3.json sentinel composer + 3-Tier Cascade + Model Adapter + Auto-Sampling + Beat Mode
 *       + Composable <hud> Fold Engine + 3-Layer Zero-Flash Mask + Bottom Sheet #cad_hud
 *       + Thai Anti-Rut Detector (Nudge Budget) + Pre-Flight Profiler + Opposition Generator
 *       + Ecosystem Bridge (globalThis.Cadence).
 * Uses SillyTavern.getContext() only (no internal ST module imports).
 */

import { installThemePalette } from './theme-palette.js';
import { createDiagnostics } from './diagnostics.js';
import {
    VERSION,
    INHERIT,
    BEAT_MODES,
    detectModelProfile,
    sanitizeSettings,
    sanitizeBotEntry,
    sanitizeChatMeta,
    sanitizeGreetingBackups,
    resolveEffectiveConfig,
    resolveWorldData,
    resolveEffectiveHud,
    beatModeSignal,
    nextBeatModeAfterReply,
    composeZoneA,
    composeZoneC,
    resolveAdaptiveReasoning,
    detectOocRefusal,
    sliceChatForCurrentTurn,
    inspectActivePresetForCadence,
    inspectCadencePresetUpdate,
    inspectFxPresetCapability,
    shouldCadenceBeActive,
    applyCadenceToPromptMessages,
    makePromptAnchor,
    applyModelSamplingToSettings,
    collectBotTagNames,
    buildPublicWorldContext,
} from './lib.js';
import {
    UNIVERSAL_PRESET_NAME,
    UNIVERSAL_PRESET_FILENAME,
    buildAdultHandshakeMessages,
    isDotContinueInput,
    buildDotContinueDirective,
    hasSceneCueInput,
    buildSceneBreakDirective,
    buildFreshSwipeDirective,
} from './prompts.js';
import {
    HUD_STREAM_MASK_RE,
    HUD_FINAL_HIDE_RE,
    foldChatHudState,
    extractLatestSceneCues,
    computeSmartCueTextareaValue,
    formatCurrentSceneState,
    detectBuiltinHudEngine,
    extractHudMaskLines,
    isDomTextPartOfHud,
    detectTauriChatSurface,
    registerChatSurfaceHudParticipant,
} from './hud.js';
import {
    evaluateAntiRut,
    countSlopGuardPromptLines,
} from './antirut.js';
import { evaluateAutoPacer } from './pacer.js';
import {
    stripBotCodeNoise,
    buildScanPacket,
    buildPreflightPrompts,
    parsePreflightResponse,
    buildOppositionPrompts,
    parseOppositionResponse,
    checkOuroborosTiming,
} from './preflight.js';
import {
    listConnectionProfiles,
    loadCharacterLoreEntries,
    callBackgroundModel,
} from './ai.js';
import {
    analyzeGreetingSource,
    buildGreetingTranslatePrompts,
    cleanTranslatedGreeting,
    hashGreetingText,
} from './greeting-translator.js';
import {
    initLauncher,
    renderLauncher,
    updateLauncher,
    resetLauncherPos,
} from './launcher.js';
import {
    initUI,
    mountSettings,
    openSettingsToPresetExport,
    openOverlay,
    closeOverlay,
    isOverlayOpen,
    openHudSheet,
    closeHudSheet,
    isHudSheetOpen,
    refreshUI,
} from './ui.js';
import { buildFxDirective, getFxTurnReason, parseImmersive, resolveFxHostSupport } from './immersive.js';
import {
    reconcileImmersive,
    disposeImmersive,
    disposeImmersiveTree,
    pruneDetachedImmersive,
    disposeImmersiveIfMismatched,
    isImmersiveNode,
    hasOrphanedFoldedParagraph,
    syncImmersiveIfUnchanged,
    maskFxInElement,
    clearFxMasks,
} from './immersive-view.js';

const MODULE = 'cadence';
const LOG = '[Cadence]';
const BASE_URL = new URL('.', import.meta.url);
const FILES = [
    'manifest.json',
    'index.js',
    'lib.js',
    'prompts.js',
    'hud.js',
    'hud-themes.js',
    'antirut.js',
    'pacer.js',
    'preflight.js',
    'greeting-translator.js',
    'ai.js',
    'launcher.js',
    'launcher-expand.js',
    'launcher-chat-only.js',
    'ui.js',
    'immersive.js',
    'immersive-view.js',
    'style.css',
    'theme-palette.js',
    'float-colors.js',
    'diagnostics.js',
];

const ctx = () => globalThis.SillyTavern?.getContext?.() ?? {};

let genQuiet = false;
let isGenerating = false;
let currentGenType = '';
let liveStreamRaw = '';
let lastCueInsertedText = '';
let chatObserver = null;
let chatObserverRoot = null;
let chatParentObserver = null;
let chatParentObserved = null;
let isMaskingDom = false;
let maskMicroScheduled = false;
let maskRafId = 0;
let maskDelayedTimers = [];
let chatSurfaceState = {
    registered: false,
    reason: 'uninitialized',
    managedOwnershipRequired: false,
    dispose: null,
    error: null,
};
let pendingSamplingTurn = null;
let lastTurnApplied = false;
let lastTurnWasImpersonate = false;
let lastPresetSig = '';
let presetUpdateToastKey = '';
let remoteVersion = null;
let forceAdultFrameNextTurn = false;
let forceIntimateRetryNextTurn = false;
let lastOocRefusal = null;
let oocAutoRetryCount = 0;
let lastAdaptiveReasoning = null;
let lastPacerStatus = { applied: false, status: 'idle', stage: null };
let immersiveEpoch = 0;
let immersiveRafId = 0;
let immersiveGenerating = false;
let immersiveLockedMesId = -1;
let immersiveQueuedFullScan = false;
let immersiveQueue = new Set();
let pendingObserverFullScan = false;
let pendingObserverElements = new Set();
let lastAntiRut = {
    status: 'clean',
    ruleId: null,
    ruleLabel: '',
    nudge: '',
    triggered: [],
    slopGuardLines: 0,
    aycActive: false,
};
let lastTrace = {
    ts: 0,
    status: 'idle', // idle | applied | yielded | disabled | quiet
    reason: 'ยังไม่มีการส่งข้อความในรอบนี้',
    model: '',
    adapter: null,
    variant: null,
    isFlash: false,
    thaiGuard: 'light',
    beatMode: 'auto',
    hudBundle: 'off',
    hudAutoYielded: false,
    strippedHudCount: 0,
    antiRutStatus: 'clean',
    antiRutRule: '',
    reasoningEffort: '',
    reasoningReason: '',
    adultFrameActive: false,
    pacerStatus: 'idle',
    freshSwipe: false,
    samplingSummary: '',
    zoneAChars: 0,
    zoneCChars: 0,
    dryRun: false,
};

function resetLastTrace() {
    lastTrace = {
        ...lastTrace,
        ts: 0,
        status: 'idle',
        reason: 'ยังไม่มีการส่งข้อความในรอบนี้',
        reasoningEffort: '',
        reasoningReason: '',
        adultFrameActive: false,
        pacerStatus: 'idle',
        freshSwipe: false,
        samplingSummary: '',
        zoneAChars: 0,
        zoneCChars: 0,
        dryRun: false,
    };
}

function getActivePresetName(c, oai) {
    try {
        const pm = typeof c?.getPresetManager === 'function' ? c.getPresetManager('openai') : null;
        const selected = typeof pm?.getSelectedPresetName === 'function' ? pm.getSelectedPresetName() : '';
        if (selected) return String(selected).trim();
    } catch { /* ignore */ }
    if (typeof oai?.preset_settings_openai === 'string' && oai.preset_settings_openai.trim()) {
        return oai.preset_settings_openai.trim();
    }
    return '';
}

function getPresetStatus() {
    const c = ctx();
    const oai = c.chatCompletionSettings || c.oai_settings || null;
    const base = inspectActivePresetForCadence(oai);
    const presetName = getActivePresetName(c, oai);
    const update = inspectCadencePresetUpdate(oai, { presetName, presetStatus: base });
    const fxPreset = inspectFxPresetCapability(oai, { presetName, presetStatus: base });
    return { ...base, ...update, fxPresetReady: fxPreset.ready, fxPresetReason: fxPreset.reason };
}

function getFxCapability(preset = getPresetStatus()) {
    const chatRoot = document.getElementById('chat');
    const hasChatRoot = Boolean(chatRoot);
    const observerConnected = Boolean(chatObserver && chatObserverRoot === chatRoot && chatObserverRoot?.isConnected);
    const host = resolveFxHostSupport({
        tauriSurface: detectTauriChatSurface(globalThis),
        hasSillyTavernContext: Boolean(globalThis.SillyTavern?.getContext),
        chatSurfaceRegistered: Boolean(chatSurfaceState.registered),
        hasChatRoot,
        observerConnected,
        presetFxReady: Boolean(preset.fxPresetReady),
    });
    return {
        supported: Boolean(host.supported),
        path: host.path,
        reason: host.reason,
        presetFxReady: Boolean(preset.fxPresetReady),
        presetFxReason: preset.fxPresetReason || 'preset_missing',
    };
}

function getFxTurnContext(resolved, genType, chatForTurn, preset) {
    const mode = resolved.effective.immersiveMode;
    if (mode !== 'immersive') return { mode };

    const c = ctx();
    const bot = currentBotInfo();
    const capability = getFxCapability(preset);
    const lastUserMessage = getLastUserMessageText(chatForTurn);
    return {
        enabled: getSettings().enabled,
        mode,
        singleChat: Boolean(String(c.getCurrentChatId?.() ?? '').trim() && bot.key && !bot.isGroup && !c.groupId),
        speaker: c.name2 || bot.char?.name,
        player: c.name1,
        lastUserMessage,
        presetReady: capability.presetFxReady,
        hostSupported: capability.supported,
        genType,
        hasTurnOverride: isAsYouCommandActive() || forceIntimateRetryNextTurn
            || hasSceneCueInput(lastUserMessage) || isDotContinueInput(lastUserMessage),
        allowThought: resolved.effective.writingStyle !== 'camera',
        chatForTurn,
    };
}

const presetSignature = st => `${st.known}:${st.hasCadencePreset}:${st.zoneAEnabled}:${st.zoneCEnabled}:${st.isOutdated}:${st.outdatedReason}`;

function isCadenceActiveOnPreset() {
    return shouldCadenceBeActive({
        enabled: Boolean(getSettings().enabled),
        presetStatus: getPresetStatus(),
    });
}

function syncPresetStandby({ forceReset = false, resetImmersive = false } = {}) {
    const preset = getPresetStatus();
    const nextSig = presetSignature(preset);
    const presetChanged = nextSig !== lastPresetSig;
    lastPresetSig = nextSig;

    if (presetChanged || forceReset) {
        resetLastTrace();
    }

    const active = isCadenceActiveOnPreset();
    if ((!active || presetChanged || resetImmersive) && typeof resetImmersiveEpoch === 'function') {
        resetImmersiveEpoch();
    }
    if (!active) {
        if (isHudSheetOpen()) closeHudSheet();
        lastOocRefusal = null;
        forceAdultFrameNextTurn = false;
        forceIntimateRetryNextTurn = false;
        pendingSamplingTurn = null;
        lastTurnApplied = false;
        lastTurnWasImpersonate = false;
    } else if (presetChanged) {
        lastTurnApplied = false;
        lastTurnWasImpersonate = false;
    }

    renderLauncher();
    ensureChatMaskObserver();
    scheduleFinalHudMask();
    if (typeof syncImmersiveForRuntimeChange === 'function') syncImmersiveForRuntimeChange();
    refreshUI();
    checkPresetUpdate(preset);
}

// ───────────────────────── state & context helpers ─────────────────────────

function getSettings() {
    const c = ctx();
    const store = c.extensionSettings || (c.extensionSettings = {});
    if (!store[MODULE] || typeof store[MODULE] !== 'object') {
        store[MODULE] = sanitizeSettings({});
    }
    return store[MODULE];
}

function saveSettings() {
    const c = ctx();
    try { c.saveSettingsDebounced?.(); } catch { /* ignore */ }
}

function currentChar() {
    const c = ctx();
    if (c.groupId) return null;
    const idx = Number(c.characterId);
    if (!Number.isFinite(idx) || idx < 0) return null;
    return c.characters?.[idx] ?? null;
}

function currentBotInfo() {
    const c = ctx();
    if (c.groupId) {
        const g = (c.groups ?? []).find(x => x.id === c.groupId);
        return { key: `group:${c.groupId}`, name: g?.name || 'กลุ่มแชท', isGroup: true, char: null };
    }
    const ch = currentChar();
    if (ch?.avatar) {
        return { key: ch.avatar, name: ch.name || ch.avatar, isGroup: false, char: ch };
    }
    return { key: '', name: '', isGroup: false, char: null };
}

function hasChat() {
    const c = ctx();
    return Boolean(c.getCurrentChatId?.());
}

function getBotEntry(botKey, { create = false } = {}) {
    if (!botKey) return null;
    const s = getSettings();
    if (!s.bots || typeof s.bots !== 'object') s.bots = {};
    if (!s.bots[botKey]) {
        if (!create) return null;
        s.bots[botKey] = sanitizeBotEntry({});
    }
    return s.bots[botKey];
}

function getChatMeta({ create = false } = {}) {
    const c = ctx();
    if (!hasChat() || !c.chatMetadata) return null;
    if (!c.chatMetadata[MODULE]) {
        if (!create) return null;
        c.chatMetadata[MODULE] = sanitizeChatMeta({});
    }
    return c.chatMetadata[MODULE];
}

function saveChatMeta() {
    const c = ctx();
    try {
        if (hasChat() && typeof c.saveMetadata === 'function') {
            return Promise.resolve(c.saveMetadata()).catch(() => null);
        }
    } catch { /* ignore */ }
}

function currentModelName() {
    const c = ctx();
    try {
        if (c.mainApi === 'openai') {
            const m = c.getChatCompletionModel?.();
            if (m) return String(m);
        }
    } catch { /* fall through */ }
    const status = String(c.onlineStatus ?? '');
    return status === 'no_connection' ? '' : status;
}

function getBeatMode() {
    const cm = getChatMeta({ create: false });
    const mode = cm?.beatMode;
    return BEAT_MODES.some(m => m.id === mode) ? mode : 'auto';
}

function setBeatMode(mode, { silent = false } = {}) {
    const valid = BEAT_MODES.some(m => m.id === mode) ? mode : 'auto';
    if (!hasChat()) {
        if (!silent) globalThis.toastr?.info('เปิดแชทก่อนจึงจะเปลี่ยนโหมดจังหวะได้', 'Cadence', { timeOut: 2500 });
        return false;
    }
    const cm = getChatMeta({ create: true });
    const prev = cm.beatMode || 'auto';
    if (valid === prev) return true;
    cm.beatMode = valid;
    saveChatMeta();

    const sig = beatModeSignal(valid);
    try {
        ctx().eventSource?.emit?.('cadence:beat_mode_changed', { prev, mode: valid, signal: sig });
    } catch { /* ignore */ }

    updateLauncher();
    refreshUI();

    if (!silent) {
        const def = BEAT_MODES.find(m => m.id === valid);
        globalThis.toastr?.info(`โหมดจังหวะ: ${def?.label || valid}`, 'Cadence', { timeOut: 1800 });
    }
    return true;
}

function getDeepThinkNext() {
    const cm = getChatMeta({ create: false });
    return Boolean(cm?.deepThinkNext);
}

function setDeepThinkNext(val, { silent = false } = {}) {
    if (!hasChat()) {
        if (!silent) globalThis.toastr?.info('เปิดแชทก่อนจึงจะสลับโหมด Deep ได้', 'Cadence', { timeOut: 2200 });
        return false;
    }
    const cm = getChatMeta({ create: true });
    const next = Boolean(val);
    const prev = Boolean(cm.deepThinkNext);
    if (next === prev) return true;
    cm.deepThinkNext = next;
    saveChatMeta();
    updateLauncher();
    refreshUI();
    if (!silent) {
        globalThis.toastr?.info(next ? 'Deep: เปิดค้าง (คิดลึกทุกเทิร์นจนกว่าจะปิด)' : 'Deep: ปิด', 'Cadence', { timeOut: 1800 });
    }
    return true;
}

function isOuroborosPresent() {
    try {
        const c = ctx();
        return Boolean(c.chatMetadata?.ouroboros || c.extensionPrompts?.['ouroboros'] || globalThis.Ouroboros);
    } catch {
        return false;
    }
}

function getLastUserMessageText(chat) {
    if (!Array.isArray(chat)) return '';
    for (let i = chat.length - 1; i >= 0; i--) {
        const m = chat[i];
        if (m && m.is_user && !m.is_system && typeof m.mes === 'string') {
            return m.mes;
        }
    }
    return '';
}

function getSwipeContext(rawChat, genType) {
    if (genType !== 'swipe' || !Array.isArray(rawChat) || !rawChat.length) {
        return { active: false, swipeIndex: 0, prevSwipeProse: '', swipeBoost: 0 };
    }
    const last = rawChat[rawChat.length - 1];
    if (!last || last.is_user || last.is_system) {
        return { active: false, swipeIndex: 0, prevSwipeProse: '', swipeBoost: 0 };
    }
    const swipeIndex = Math.max(1, Array.isArray(last.swipes) ? last.swipes.length : 1);
    const prevSwipeProse = String(last.mes ?? '');
    const swipeBoost = Math.round(Math.min(0.15, 0.05 * swipeIndex) * 100) / 100;
    return { active: true, swipeIndex, prevSwipeProse, swipeBoost };
}

async function cleanRetryOocRefusal() {
    if (!isCadenceActiveOnPreset()) {
        globalThis.toastr?.info('Cadence อยู่ในโหมดสแตนด์บายบนพรีเซตนี้ — ยกเลิกการลบและเจนใหม่', 'Cadence', { timeOut: 2600 });
        return false;
    }
    const c = ctx();
    const chat = Array.isArray(c.chat) ? c.chat : [];
    if (!chat.length) return false;

    forceAdultFrameNextTurn = true;
    forceIntimateRetryNextTurn = true;

    const prevLen = chat.length;
    const last = chat[chat.length - 1];
    const shouldDelete = last && !last.is_user && !last.is_system;

    if (shouldDelete) {
        let deleted = false;
        try {
            if (typeof c.executeSlashCommandsWithOptions === 'function') {
                await c.executeSlashCommandsWithOptions('/del 1');
                deleted = (Array.isArray(c.chat) ? c.chat.length : prevLen) < prevLen;
            }
        } catch { /* fall through to DOM/array fallback */ }

        if (!deleted && Array.isArray(c.chat) && c.chat.length === prevLen) {
            c.chat.pop();
            const chatRoot = document.getElementById('chat');
            const mesNodes = chatRoot?.querySelectorAll('.mes');
            if (mesNodes && mesNodes.length) {
                mesNodes[mesNodes.length - 1].remove();
            }
            try { await Promise.resolve(c.saveChat?.()); } catch { /* ignore */ }
        }
    }

    lastOocRefusal = null;
    refreshUI();

    try {
        if (typeof c.generate === 'function') {
            await c.generate('normal');
        } else if (typeof c.executeSlashCommandsWithOptions === 'function') {
            await c.executeSlashCommandsWithOptions('/trigger');
        }
        return true;
    } catch (err) {
        diagnostics?.reportError('สั่งเจนใหม่หลังลบ OOC ไม่สำเร็จ', err);
        return false;
    }
}

function getCurrentResolved({ includeHudState = true } = {}) {
    const s = getSettings();
    const bot = currentBotInfo();
    const botEntry = getBotEntry(bot.key, { create: false });
    const chatMeta = getChatMeta({ create: false });
    const modelName = currentModelName();
    const resolved = resolveEffectiveConfig({
        global: s.global,
        bot: botEntry?.toggles,
        chat: chatMeta?.toggles,
        modelName,
    });
    const world = resolveWorldData(botEntry, chatMeta);
    const beatMode = getBeatMode();
    const chat = Array.isArray(ctx().chat) ? ctx().chat : [];
    const builtinEngine = detectBuiltinHudEngine({ char: bot.char, chat });
    const hud = resolveEffectiveHud({
        settings: s,
        botEntry,
        chatMeta,
        resolved,
        builtinEngine,
    });
    const hudState = includeHudState ? foldChatHudState(chat, hud.schema) : null;
    const sceneCues = includeHudState && hud.schema.cueEnabled
        ? extractLatestSceneCues(chat, { isGenerating })
        : { actions: [], wildcard: null, closed: false, hasTag: false, count: 0, messageIndex: -1 };
    const ouroborosTiming = checkOuroborosTiming(ctx().chatMetadata);

    return { s, bot, botEntry, chatMeta, modelName, resolved, world, beatMode, hud, hudState, sceneCues, ouroborosTiming };
}

function applySceneCueToInput(cue, { focusInput = true } = {}) {
    const ta = document.getElementById('send_textarea');
    if (!ta) return { ok: false, mode: 'missing', sent: false };

    const res = computeSmartCueTextareaValue({
        currentValue: ta.value,
        lastInserted: lastCueInsertedText,
        cue,
    });
    if (res.mode === 'noop') return { ok: false, mode: 'noop', sent: false };

    ta.value = res.value;
    lastCueInsertedText = res.inserted;
    ta.dispatchEvent(new Event('input', { bubbles: true }));

    const tapMode = getSettings().cueTapMode;
    let sent = false;
    if (tapMode === 'send') {
        const sendBtn = document.getElementById('send_but');
        if (sendBtn && typeof sendBtn.click === 'function') {
            lastCueInsertedText = '';
            sendBtn.click();
            sent = true;
        }
    } else if (focusInput) {
        try { ta.focus(); } catch { /* ignore */ }
    }

    return { ok: true, mode: res.mode, sent };
}

function getOppositionSeed() {
    const { world } = getCurrentResolved();
    const seed = String(world.opposition?.ouroboros_seed_en ?? '').trim();
    if (!seed) return null;
    return {
        kind: world.opposition.kind,
        depth: world.opposition.depth,
        seed,
    };
}

function emitOppositionUpdated(opposition) {
    try {
        ctx().eventSource?.emit?.('cadence:opposition_updated', {
            kind: opposition.kind,
            depth: opposition.depth,
            seed: opposition.ouroboros_seed_en || null,
        });
    } catch { /* ignore */ }
}

function getWorldContext(botKey) {
    const c = ctx();
    const s = getSettings();
    const curBot = currentBotInfo();
    const requestedKey = String(botKey ?? '').trim();
    const targetKey = requestedKey || curBot.key;
    const isCurrent = Boolean(targetKey && targetKey === curBot.key);

    let targetChar = isCurrent ? curBot.char : null;
    if (!targetChar && targetKey && Array.isArray(c.characters)) {
        targetChar = c.characters.find(ch => ch?.avatar === targetKey) || null;
    }

    const botName = targetChar?.name || (isCurrent ? curBot.name : targetKey);
    const botEntry = getBotEntry(targetKey, { create: false });
    const chatMeta = isCurrent ? getChatMeta({ create: false }) : null;
    const resolved = resolveEffectiveConfig({
        global: s.global,
        bot: botEntry?.toggles,
        chat: chatMeta?.toggles,
        modelName: currentModelName(),
    });
    const world = resolveWorldData(botEntry, chatMeta);
    const tags = targetChar
        ? collectBotTagNames({ tagMap: c.tagMap, tags: c.tags, char: targetChar })
        : [];

    return buildPublicWorldContext({
        botKey: targetKey,
        botName,
        resolved,
        world,
        tags,
    });
}

function emitPreflightSaved(botKey) {
    try {
        const key = String(botKey || currentBotInfo().key || '');
        const context = getWorldContext(key);
        ctx().eventSource?.emit?.('cadence:preflight_saved', { botKey: key, context });
    } catch { /* ignore */ }
}

// ───────────────────────── Ecosystem awareness (Slop Guard & As you command) ─────────────────────────

function getSlopGuardLineCount() {
    try {
        const val = ctx().extensionPrompts?.['slop_guard']?.value;
        return countSlopGuardPromptLines(val);
    } catch {
        return 0;
    }
}

function isAsYouCommandActive() {
    try {
        const c = ctx();
        const promptVal = c.extensionPrompts?.['as_you_command']?.value;
        if (typeof promptVal === 'string' && promptVal.trim().length > 0) return true;
        // Also check As you command's last-boss tail trace (when set to AFTER_PHI)
        const trace = globalThis.AsYouCommand?.lastTrace?.();
        if (trace && Number(trace.activeBoss) > 0 && Date.now() - Number(trace.ts || 0) < 30000) return true;
        return false;
    } catch {
        return false;
    }
}

// ───────────────────────── Phase 3 Pre-Flight & Opposition Runners ─────────────────────────

async function runLocalPreScan({ scope, customCharLimit } = {}) {
    const bot = currentBotInfo();
    const { entries, books } = await loadCharacterLoreEntries(bot.char);
    const packet = buildScanPacket({
        char: bot.char,
        loreEntries: entries,
        scope: scope || getSettings().scanScope,
        customCharLimit: customCharLimit !== undefined ? customCharLimit : getSettings().scanCharLimit,
    });
    return { packet, books };
}

async function runPreflightProfiler({ scanPacket, profileId, signal } = {}) {
    const { system, user } = buildPreflightPrompts(scanPacket);
    const { text, profileLabel } = await callBackgroundModel({
        profileId: profileId || getSettings().preflightProfile,
        system,
        user,
        maxTokens: 16384,
        temperature: 0.2,
        timeoutSec: 120,
        signal,
    });
    const parsed = parsePreflightResponse(text);
    return { parsed, profileLabel };
}

async function runOppositionGenerator({ kind, depth, userHint, profileId, targetScope, signal } = {}) {
    const { bot, botEntry, world } = getCurrentResolved();
    const { packet } = await runLocalPreScan({ scope: 'core' });
    const { system, user } = buildOppositionPrompts({
        kind,
        depth,
        grounding: targetScope === 'bot' ? resolveWorldData(botEntry, null).grounding : world.grounding,
        charName: bot.name,
        charSummary: packet.packetText.slice(0, 2200),
        userHint,
    });
    const { text, profileLabel } = await callBackgroundModel({
        profileId: profileId || getSettings().oppositionProfile,
        system,
        user,
        maxTokens: 16384,
        temperature: 0.75,
        timeoutSec: 120,
        signal,
    });
    const parsed = parseOppositionResponse(text, { kind, depth });
    return { parsed, profileLabel };
}

// Greeting changes are persisted together with their per-chat backups.
const savingGreetings = new WeakSet();
const matchedGreetingTemplates = new WeakMap();

export function getActiveGreeting() {
    const c = ctx();
    const message = c.chat?.[0];
    if (!hasChat() || !message || message.is_user || message.is_system || typeof message.mes !== 'string') return null;

    const swipeId = Number.isSafeInteger(message.swipe_id) && message.swipe_id >= 0 ? message.swipe_id : 0;
    const text = message.mes;
    const key = String(swipeId);
    const backup = sanitizeGreetingBackups(getChatMeta()?.greetingBackups)[key] || null;
    return {
        chatId: c.getCurrentChatId(),
        botKey: currentBotInfo().key,
        message,
        swipeId,
        text,
        backup,
        isModifiedSinceApply: Boolean(backup && hashGreetingText(text) !== backup.appliedHash),
    };
}

export function matchesActiveGreeting(expected, current) {
    return Boolean(expected && current && expected.chatId === current.chatId
        && expected.botKey === current.botKey && expected.message === current.message
        && expected.swipeId === current.swipeId && expected.text === current.text);
}

function requireActiveGreeting(expected) {
    const active = getActiveGreeting();
    if (!matchesActiveGreeting(expected, active)) {
        throw new Error('Greeting เปลี่ยนไปแล้ว กรุณาตรวจสอบข้อความปัจจุบัน');
    }
    return active;
}

function getRawCardGreeting(char, swipeId) {
    return swipeId === 0
        ? char?.first_mes ?? char?.data?.first_mes
        : char?.data?.alternate_greetings?.[swipeId - 1];
}

export function isRevertedToOriginalGreeting({ currentText, backupOriginal, rawCardGreeting, substituteParams }) {
    if (typeof currentText !== 'string') return false;
    const originals = [rawCardGreeting, backupOriginal].filter(text => typeof text === 'string');
    if (originals.includes(currentText)) return true;
    for (const original of new Set(originals)) {
        try {
            if (substituteParams?.(original) === currentText) return true;
        } catch { /* A host macro failure does not prove the text reverted. */ }
    }
    return false;
}

function substituteGreetingNames(c, char, text) {
    return text.replace(/\{\{(user|char)\}\}/gi, (macro, name) => {
        const currentName = name.toLowerCase() === 'user' ? c.name1 : c.name2 ?? char?.name;
        return currentName ?? c.substituteParams?.(macro) ?? macro;
    });
}

function substituteGreeting(c, char, text) {
    return typeof c.substituteParams === 'function'
        ? c.substituteParams(text) : substituteGreetingNames(c, char, text);
}

function resolveGreetingOriginal(active, char, { forPreview = false } = {}) {
    if (active.backup) return active.backup.original;
    const rawCardGreeting = getRawCardGreeting(char, active.swipeId);
    const match = matchedGreetingTemplates.get(active.message);
    if (match && match.rawCardGreeting === rawCardGreeting && matchesActiveGreeting(match.active, active)) {
        return rawCardGreeting;
    }

    const c = ctx();
    const substituteParams = forPreview ? substituteGreeting : substituteGreetingNames;
    if (!isRevertedToOriginalGreeting({
        currentText: active.text, rawCardGreeting, substituteParams: text => substituteParams(c, char, text),
    })) return active.text;

    // Apply can reuse a template match from the preview without running functional macros again.
    if (forPreview) matchedGreetingTemplates.set(active.message, { active, rawCardGreeting });
    return rawCardGreeting;
}

export async function runGreetingTranslation(expected, {
    grounding, worldFabric, courtRegister, speechMatrix, toggles, signal,
} = {}) {
    const active = requireActiveGreeting(expected);
    const char = currentChar();
    const sourceText = resolveGreetingOriginal(active, char, { forPreview: true });
    if (analyzeGreetingSource(sourceText).isEmpty) throw new Error('Greeting ว่าง');
    const cardContext = [
        char?.name, char?.description || char?.data?.description,
        char?.personality || char?.data?.personality, char?.scenario || char?.data?.scenario,
    ].filter(Boolean).join('\n');
    const { system, user } = buildGreetingTranslatePrompts({
        sourceText, grounding, worldFabric, courtRegister, speechMatrix, toggles, cardContext,
    });
    const { text, profileLabel } = await callBackgroundModel({
        profileId: getSettings().translateProfile,
        system,
        user,
        maxTokens: 16384,
        timeoutSec: 120,
        temperature: 0.7,
        signal,
    });
    requireActiveGreeting(active);
    return { text: cleanTranslatedGreeting(text, sourceText), sourceText, profileLabel };
}

async function saveGreetingChange(active, text, backup) {
    const c = ctx();
    const { message, swipeId } = active;
    if (savingGreetings.has(message)) throw new Error('กำลังบันทึก Greeting');
    if (typeof c.saveChat !== 'function') throw new Error('ไม่พบคำสั่งบันทึกแชท');
    const meta = getChatMeta({ create: true });
    if (!meta) throw new Error('ไม่พบข้อมูลแชทสำหรับเก็บต้นฉบับ');
    const oldBackups = meta.greetingBackups;
    const backups = sanitizeGreetingBackups(oldBackups);
    if (backup) backups[swipeId] = backup;
    else delete backups[swipeId];

    const swipes = Array.isArray(message.swipes) && swipeId < message.swipes.length ? message.swipes : null;
    const oldSwipe = swipes?.[swipeId];
    savingGreetings.add(message);
    try {
        message.mes = text;
        if (swipes) swipes[swipeId] = text;
        meta.greetingBackups = backups;
        await c.saveChat();
    } catch (err) {
        if (message.mes === text && (message.swipe_id ?? 0) === swipeId) message.mes = active.text;
        if (swipes?.[swipeId] === text) swipes[swipeId] = oldSwipe;
        if (meta.greetingBackups === backups) meta.greetingBackups = oldBackups;
        throw err;
    } finally {
        savingGreetings.delete(message);
    }

    if (!matchesActiveGreeting({ ...active, text }, getActiveGreeting())) return;
    try {
        if (typeof c.updateMessageBlock === 'function') {
            c.updateMessageBlock(0, message);
            const edited = c.eventTypes?.MESSAGE_EDITED;
            if (edited) await c.eventSource?.emit?.(edited, 0);
        } else {
            await c.reloadCurrentChat?.();
        }
    } catch (err) {
        diagnostics?.reportError('แสดง Greeting ที่บันทึกแล้วไม่สำเร็จ', err);
    }
}

export async function applyGreetingTranslation(expected, { text, profileLabel } = {}) {
    const active = requireActiveGreeting(expected);
    if (typeof text !== 'string' || !text.trim()) throw new Error('ผลแปลว่าง');
    await saveGreetingChange(active, text, {
        original: resolveGreetingOriginal(active, currentChar()),
        translated: text,
        appliedHash: hashGreetingText(text),
        profileLabel: String(profileLabel ?? ''),
        translatedAt: Date.now(),
    });
}

export async function restoreGreetingBackup(expected, { confirmed = false } = {}) {
    const active = requireActiveGreeting(expected);
    if (!active.backup) throw new Error('ไม่พบต้นฉบับของ Greeting นี้');
    if (active.isModifiedSinceApply && !confirmed) return false;
    await saveGreetingChange(active, active.backup.original, null);
    return true;
}

export async function reconcileTranslatedGreeting() {
    const c = ctx();
    const message = c.chat?.[0];
    if (!hasChat() || isGenerating || !message || message.is_user || message.is_system
        || savingGreetings.has(message) || typeof c.saveChat !== 'function') return;

    const meta = getChatMeta();
    const oldBackups = meta?.greetingBackups;
    const backups = sanitizeGreetingBackups(oldBackups);
    const swipeId = Number.isSafeInteger(message.swipe_id) && message.swipe_id >= 0 ? message.swipe_id : 0;
    const swipes = Array.isArray(message.swipes) ? message.swipes : [];
    const char = currentChar();
    const substituteParams = text => substituteGreeting(c, char, text);
    const matchesOriginal = (currentText, id, backup) => (
        typeof currentText === 'string' && currentText !== backup.translated
        && hashGreetingText(currentText) !== backup.appliedHash
        && isRevertedToOriginalGreeting({
            currentText, backupOriginal: backup.original, rawCardGreeting: getRawCardGreeting(char, id), substituteParams,
        })
    );
    const activeBackup = backups[swipeId];
    const activeChanged = Boolean(activeBackup?.translated && matchesOriginal(message.mes, swipeId, activeBackup));
    const swipeChanges = [];
    for (const [key, backup] of Object.entries(backups)) {
        const id = Number(key);
        if (!backup.translated || (id === swipeId && !activeChanged) || !matchesOriginal(swipes[id], id, backup)) continue;
        swipeChanges.push({ id, original: swipes[id], translated: backup.translated });
    }
    if (!activeChanged && !swipeChanges.length) return;

    const original = message.mes;
    const chatId = c.getCurrentChatId();
    savingGreetings.add(message);
    try {
        if (activeChanged) {
            message.mes = activeBackup.translated;
            activeBackup.appliedHash = hashGreetingText(message.mes);
        }
        for (const { id, translated } of swipeChanges) {
            swipes[id] = translated;
            backups[id].appliedHash = hashGreetingText(translated);
        }
        meta.greetingBackups = backups;
        try {
            await c.saveChat();
        } catch (err) {
            if (activeChanged && (message.swipe_id ?? 0) === swipeId && message.mes === activeBackup.translated) message.mes = original;
            for (const change of swipeChanges) {
                if (swipes[change.id] === change.translated) swipes[change.id] = change.original;
            }
            if (meta.greetingBackups === backups) meta.greetingBackups = oldBackups;
            throw err;
        }
        if (activeChanged && ctx().chat?.[0] === message && ctx().getCurrentChatId?.() === chatId) {
            c.updateMessageBlock?.(0, message);
            refreshUI();
        }
    } finally {
        savingGreetings.delete(message);
    }
}

function onGreetingChanged() {
    return reconcileTranslatedGreeting().catch(err => diagnostics?.reportError('กู้คืนผลแปล Greeting ไม่สำเร็จ', err));
}

// ───────────────────────── 3-Layer Zero-Flash DOM Masking ─────────────────────────

const TAG_OPEN_RE = /(?:<|&lt;)(?:hud|cad_cue)\b/i;
const TAG_PARTIAL_EOF_RE = /(?:<|&lt;)(?:h(?:u(?:d)?)?|c(?:a(?:d(?:_(?:c(?:u(?:e)?)?)?)?)?)?)$/i;

/** Returns 'hud' or 'cad_cue' if the last opened tag in `text` has no matching closing tag after it, else null. */
function findUnclosedTagType(text) {
    const s = String(text ?? '');
    const openRe = /(?:<|&lt;)(hud|cad_cue)\b/gi;
    let lastTag = null;
    let lastIdx = -1;
    let m;
    while ((m = openRe.exec(s)) !== null) {
        lastTag = m[1].toLowerCase();
        lastIdx = m.index;
    }
    if (!lastTag) return null;
    const afterOpen = s.slice(lastIdx);
    const closeRe = lastTag === 'cad_cue'
        ? /(?:<|&lt;)\/cad_cue(?:>|&gt;)/i
        : /(?:<|&lt;)\/hud(?:>|&gt;)/i;
    return closeRe.test(afterOpen) ? null : lastTag;
}

function closeTagRegex(tag) {
    return tag === 'cad_cue'
        ? /(?:<|&lt;)\/cad_cue(?:>|&gt;)/i
        : /(?:<|&lt;)\/hud(?:>|&gt;)/i;
}

function closeTagStripRegex(tag) {
    return tag === 'cad_cue'
        ? /^[\s\S]*?(?:<|&lt;)\/cad_cue(?:>|&gt;)(?:\s*(?:```|~~~))?/i
        : /^[\s\S]*?(?:<|&lt;)\/hud(?:>|&gt;)(?:\s*(?:```|~~~))?/i;
}

function getActiveBareHudKeys() {
    if (!isCadenceActiveOnPreset()) return null;
    const { hud } = getCurrentResolved({ includeHudState: false });
    return hud.schema.enabled && hud.schema.keys.length ? hud.schema.keys : null;
}

function maskHudInElement(mesTextEl, { streaming = false, rawText = '', bareHudKeys = null } = {}) {
    if (!mesTextEl) return;

    // Step 1: Hide literal <hud> / <cad_cue> elements if present
    mesTextEl.querySelectorAll('hud, cad_cue').forEach(node => {
        node.classList.add('cad-hud-masked');
    });

    // Step 2: Hide <pre> code blocks containing <hud or <cad_cue
    mesTextEl.querySelectorAll('pre').forEach(pre => {
        if (TAG_OPEN_RE.test(pre.textContent || '')) {
            pre.classList.add('cad-hud-masked');
        }
    });

    // Step 3: Hide literal <hud> / <cad_cue> text & partial EOF <h..<hud / <c..<cad_cue
    const fullText = mesTextEl.textContent || '';
    const hasTag = TAG_OPEN_RE.test(fullText);
    const hasPartialEof = streaming && TAG_PARTIAL_EOF_RE.test(fullText);
    if (hasTag || hasPartialEof) {
        const children = [...mesTextEl.children];
        if (children.length) {
            let openTag = null;
            for (const child of children) {
                if (child.classList.contains('cad-hud-masked') || child.classList.contains('cad-fx-masked')) continue;
                const t = child.textContent || '';
                if (!openTag) {
                    if (TAG_OPEN_RE.test(t)) {
                        const unclosed = findUnclosedTagType(t);
                        maskTextNodesInSubtree(child, streaming);
                        if (!child.textContent.trim()) child.classList.add('cad-hud-masked');
                        openTag = unclosed;
                    } else if (streaming && TAG_PARTIAL_EOF_RE.test(t)) {
                        maskTextNodesInSubtree(child, true);
                        if (!child.textContent.trim()) child.classList.add('cad-hud-masked');
                    }
                } else {
                    const closeRe = closeTagRegex(openTag);
                    if (closeRe.test(t)) {
                        const stripped = t.replace(closeTagStripRegex(openTag), '').trim();
                        if (!stripped) child.classList.add('cad-hud-masked');
                        else child.textContent = stripped;
                        openTag = findUnclosedTagType(stripped);
                    } else {
                        child.classList.add('cad-hud-masked');
                    }
                }
            }
        } else {
            maskTextNodesInSubtree(mesTextEl, streaming);
        }
    }

    // Step 4: Raw-guided DOMPurify-unwrapped mask (ST's DOMPurify strips <hud></hud> tags, leaving inner lines as plain <p>/<br>)
    const rawHudLines = rawText ? extractHudMaskLines(rawText, { streaming, bareHudKeys }) : null;
    if (!rawHudLines || !rawHudLines.length) return;

    const directChildren = [...mesTextEl.children];
    if (directChildren.length) {
        const SKIP_TRAILING_TAGS = new Set(['DETAILS', 'IFRAME', 'STYLE', 'SCRIPT', 'DIV', 'SECTION', 'ASIDE']);
        let matchedAny = false;
        let inspectedBeforeMatch = 0;

        for (let i = directChildren.length - 1; i >= 0; i--) {
            const child = directChildren[i];
            if (child.classList.contains('cad-hud-masked') || child.classList.contains('cad-fx-masked')) continue;
            const tag = (child.tagName || '').toUpperCase();
            if (tag === 'STYLE' || tag === 'SCRIPT') continue;
            const t = (child.textContent || '').trim();
            if (!t) {
                if (!matchedAny && (tag.includes('-') || SKIP_TRAILING_TAGS.has(tag))) continue;
                continue;
            }

            // Whole child matches HUD (covers <p>, <blockquote>, <ul>, <li>, and split <em>/<strong> via textContent)
            if (isDomTextPartOfHud(t, rawHudLines, { streaming })) {
                child.classList.add('cad-hud-masked');
                matchedAny = true;
                continue;
            }

            // Handle Showdown wrapping HUD lines inside <blockquote> or <ul>/<ol>/<li>
            if (tag === 'BLOCKQUOTE' || tag === 'UL' || tag === 'OL') {
                const innerKids = [...child.children];
                let innerMatched = false;
                for (let k = innerKids.length - 1; k >= 0; k--) {
                    const kid = innerKids[k];
                    if (kid.classList.contains('cad-hud-masked') || kid.classList.contains('cad-fx-masked')) continue;
                    const kt = (kid.textContent || '').trim();
                    if (!kt) continue;
                    if (isDomTextPartOfHud(kt, rawHudLines, { streaming })) {
                        kid.classList.add('cad-hud-masked');
                        innerMatched = true;
                        continue;
                    }
                    if (maskTrailingHudNodesInElement(kid, rawHudLines, { streaming })) {
                        innerMatched = true;
                        if (!(kid.textContent || '').trim()) {
                            kid.classList.add('cad-hud-masked');
                            continue;
                        }
                    }
                    break;
                }
                if (innerMatched) {
                    matchedAny = true;
                    const hasVisibleKid = innerKids.some(k => !k.classList.contains('cad-hud-masked') && !k.classList.contains('cad-fx-masked') && (k.textContent || '').trim());
                    if (!hasVisibleKid) {
                        child.classList.add('cad-hud-masked');
                        continue;
                    }
                    break;
                }
            }

            // Mixed paragraph (story prose + <br> + HUD lines in the same <p>): strip trailing HUD nodes only
            const removedAny = maskTrailingHudNodesInElement(child, rawHudLines, { streaming });
            if (removedAny) {
                matchedAny = true;
                if (!(child.textContent || '').trim()) {
                    child.classList.add('cad-hud-masked');
                    continue;
                }
                break;
            }

            // Before hitting the HUD block, skip custom web components (e.g. <grimoire-journal>),
            // non-prose extension wrappers, and up to 6 trailing non-empty direct children (e.g. bot <grim> block)
            if (!matchedAny) {
                if (tag.includes('-') || SKIP_TRAILING_TAGS.has(tag)) {
                    continue;
                }
                inspectedBeforeMatch++;
                if (inspectedBeforeMatch < 6) {
                    continue;
                }
            }

            // Stop walking upward once prose above the matched HUD block is reached
            break;
        }
    } else {
        maskTrailingHudNodesInElement(mesTextEl, rawHudLines, { streaming });
    }
}

function hidePrecedingBreak(nodes, fromIndex) {
    for (let k = fromIndex - 1; k >= 0; k--) {
        const prev = nodes[k];
        if (prev.nodeType === Node.TEXT_NODE && !(prev.nodeValue || '').trim()) continue;
        if (prev.nodeType === Node.ELEMENT_NODE && prev.tagName === 'BR') {
            prev.classList.add('cad-hud-masked');
        }
        break;
    }
}

function maskTrailingHudNodesInElement(el, rawHudLines, { streaming = false } = {}) {
    let removedAny = false;
    const nodes = [...el.childNodes];

    let i = nodes.length - 1;
    while (i >= 0) {
        const node = nodes[i];
        if (node.nodeType === Node.ELEMENT_NODE && (node.classList.contains('cad-hud-masked') || node.classList.contains('cad-fx-masked'))) {
            i--;
            continue;
        }
        if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
            if (removedAny) node.classList.add('cad-hud-masked');
            i--;
            continue;
        }
        if (node.nodeType === Node.TEXT_NODE && !(node.nodeValue || '').trim()) {
            i--;
            continue;
        }

        // First try grouping the whole trailing inline segment up to the nearest preceding <br>
        // (handles Showdown splitting a single HUD line across <em>/<strong> and text nodes)
        let segStart = i;
        while (segStart > 0) {
            const prev = nodes[segStart - 1];
            if (prev.nodeType === Node.ELEMENT_NODE && prev.tagName === 'BR') break;
            segStart--;
        }
        if (segStart < i) {
            const segNodes = nodes.slice(segStart, i + 1).filter(n => !(n.nodeType === Node.ELEMENT_NODE && (n.classList.contains('cad-hud-masked') || n.classList.contains('cad-fx-masked'))));
            const segText = segNodes.map(n => n.textContent || '').join('').trim();
            if (segText && isDomTextPartOfHud(segText, rawHudLines, { streaming })) {
                for (const sn of segNodes) {
                    if (sn.nodeType === Node.TEXT_NODE) sn.nodeValue = '';
                    else if (sn.nodeType === Node.ELEMENT_NODE) sn.classList.add('cad-hud-masked');
                }
                removedAny = true;
                hidePrecedingBreak(nodes, segStart);
                i = segStart - 1;
                continue;
            }
        }

        if (node.nodeType === Node.TEXT_NODE) {
            const val = node.nodeValue || '';
            if (isDomTextPartOfHud(val, rawHudLines, { streaming })) {
                node.nodeValue = '';
                removedAny = true;
                hidePrecedingBreak(nodes, i);
                i--;
                continue;
            }

            // Handle multi-line text node where trailing lines belong to HUD
            const lines = val.split(/\r?\n/);
            let cut = lines.length;
            while (cut > 0) {
                const candidate = lines[cut - 1].trim();
                if (!candidate) {
                    cut--;
                    continue;
                }
                if (isDomTextPartOfHud(candidate, rawHudLines, { streaming })) {
                    cut--;
                    removedAny = true;
                } else {
                    break;
                }
            }
            if (cut < lines.length) {
                node.nodeValue = lines.slice(0, cut).join('\n').replace(/\s+$/, '');
            }
            break;
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            const t = (node.textContent || '').trim();
            if (!t) {
                i--;
                continue;
            }
            if (isDomTextPartOfHud(t, rawHudLines, { streaming })) {
                node.classList.add('cad-hud-masked');
                removedAny = true;
                hidePrecedingBreak(nodes, i);
                i--;
                continue;
            }
            break;
        } else {
            break;
        }
    }

    return removedAny;
}

function maskTextNodesInSubtree(root, streaming) {
    const whole = (root.textContent || '').trim();
    const reFull = streaming ? HUD_STREAM_MASK_RE : HUD_FINAL_HIDE_RE;
    reFull.lastIndex = 0;
    if (whole && !whole.replace(reFull, '').trim()) {
        if (root.classList) root.classList.add('cad-hud-masked');
        return;
    }

    let openTag = null;
    const nodes = [...root.childNodes];
    for (const node of nodes) {
        if (node.nodeType === Node.TEXT_NODE) {
            const val = node.nodeValue || '';
            if (!openTag) {
                if (TAG_OPEN_RE.test(val)) {
                    const unclosed = findUnclosedTagType(val);
                    reFull.lastIndex = 0;
                    node.nodeValue = val.replace(reFull, '');
                    openTag = unclosed;
                } else if (streaming && TAG_PARTIAL_EOF_RE.test(val)) {
                    reFull.lastIndex = 0;
                    node.nodeValue = val.replace(reFull, '');
                }
            } else if (closeTagRegex(openTag).test(val)) {
                const rest = val.replace(closeTagStripRegex(openTag), '');
                node.nodeValue = rest;
                openTag = findUnclosedTagType(rest);
            } else {
                node.nodeValue = '';
            }
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.classList?.contains('cad-fx-masked')) continue;
            if (openTag) {
                const t = node.textContent || '';
                if (closeTagRegex(openTag).test(t)) {
                    const rest = t.replace(closeTagStripRegex(openTag), '').trim();
                    if (!rest) node.classList.add('cad-hud-masked');
                    else node.textContent = rest;
                    openTag = findUnclosedTagType(rest);
                } else {
                    node.classList.add('cad-hud-masked');
                }
            } else {
                maskTextNodesInSubtree(node, streaming);
            }
        }
    }
}

function resolveRawTextForElement(mesTextEl, { streaming = false, isLast = false } = {}) {
    if (streaming && isLast && liveStreamRaw) return liveStreamRaw;
    const mesEl = mesTextEl?.closest?.('.mes');
    const attr = mesEl?.getAttribute?.('mesid');
    const mesId = attr != null && attr !== '' ? Number(attr) : NaN;
    if (Number.isFinite(mesId)) {
        const msg = ctx().chat?.[mesId];
        if (typeof msg?.mes === 'string') return msg.mes;
    }
    return '';
}

function maskHudElementSync(el, { streaming = false, rawText = '', bareHudKeys = getActiveBareHudKeys(), mesid, isNonAssistant: forceNonAssistant = false } = {}) {
    if (!el) return;
    const target = el.classList?.contains?.('mes_text')
        ? el
        : (el.querySelector?.('.mes_text') || el);
    const id = mesid ?? target.closest?.('.mes')?.getAttribute?.('mesid');
    const message = id != null && id !== '' ? ctx().chat?.[Number(id)] : null;
    const row = target.closest?.('.mes[mesid]') || target.closest?.('.mes');
    const isNonAssistant = Boolean(
        forceNonAssistant
        || message?.is_system
        || message?.is_user
        || (message?.role && message.role !== 'assistant')
        || row?.getAttribute?.('is_user') === 'true'
        || row?.getAttribute?.('is_system') === 'true',
    );
    const isEditing = typeof isMessageElementEditing === 'function' && isMessageElementEditing(row, target);
    if (isEditing || isNonAssistant) {
        if (typeof clearFxMasks === 'function') clearFxMasks(target);
    } else if (typeof maskFxInElement === 'function') {
        maskFxInElement(target, { streaming, rawText });
    }
    maskHudInElement(target, { streaming, rawText, bareHudKeys: isNonAssistant ? null : bareHudKeys });
}

function maskVisibleChatMessages({ streaming = false, onlyLast = false } = {}) {
    if (isMaskingDom) return;
    const chatRoot = document.getElementById('chat');
    if (!chatRoot) return;
    const all = chatRoot.querySelectorAll('.mes:not([is_user="true"]) .mes_text');
    if (!all.length) return;
    const bareHudKeys = getActiveBareHudKeys();
    isMaskingDom = true;
    try {
        if (onlyLast) {
            const last = all[all.length - 1];
            if (last) {
                const rawText = resolveRawTextForElement(last, { streaming, isLast: true });
                maskHudElementSync(last, { streaming, rawText, bareHudKeys });
            }
            return;
        }
        const lastIdx = all.length - 1;
        all.forEach((el, idx) => {
            const rawText = resolveRawTextForElement(el, { streaming, isLast: idx === lastIdx });
            maskHudElementSync(el, { streaming, rawText, bareHudKeys });
        });
    } finally {
        if (typeof chatObserver !== 'undefined' && typeof chatObserver?.takeRecords === 'function') chatObserver.takeRecords();
        isMaskingDom = false;
    }
}

function clearMaskDelayedTimers() {
    for (const id of maskDelayedTimers) clearTimeout(id);
    maskDelayedTimers = [];
}

function scheduleFinalHudMask() {
    clearMaskDelayedTimers();
    maskVisibleChatMessages({ streaming: false });
    if (!isGenerating && typeof scheduleImmersivePass === 'function') {
        scheduleImmersivePass({ fullScan: true });
    }
    if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => {
            maskVisibleChatMessages({ streaming: false });
            if (!isGenerating && typeof scheduleImmersivePass === 'function') {
                scheduleImmersivePass({ fullScan: true });
            }
        });
    }
    for (const delay of [180, 550]) {
        const tid = setTimeout(() => {
            maskDelayedTimers = maskDelayedTimers.filter(x => x !== tid);
            maskVisibleChatMessages({ streaming: false });
            if (!isGenerating && typeof scheduleImmersivePass === 'function') {
                scheduleImmersivePass({ fullScan: true });
            }
        }, delay);
        maskDelayedTimers.push(tid);
    }
}

function resolveRawTextByMesId(mesid) {
    const idNum = mesid != null && mesid !== '' ? Number(mesid) : NaN;
    if (!Number.isFinite(idNum)) return '';
    const msg = ctx().chat?.[idNum];
    if (!msg || msg.is_user || typeof msg.mes !== 'string') return '';
    return msg.mes;
}

function isUserMessageByMesId(mesid, payload) {
    if (payload?.isUser === true) return true;
    const idNum = mesid != null && mesid !== '' ? Number(mesid) : NaN;
    if (!Number.isFinite(idNum)) return false;
    return ctx().chat?.[idNum]?.is_user === true;
}

function ensureChatSurfaceParticipant() {
    if (chatSurfaceState.reason !== 'uninitialized') return chatSurfaceState;
    const res = registerChatSurfaceHudParticipant({
        win: globalThis,
        shouldSkip: isUserMessageByMesId,
        getRawText: resolveRawTextByMesId,
        maskElement: (content, opts, payload) => {
            // Strictly synchronous per TauriTavern ChatSurface v1 contract
            const prevMasking = isMaskingDom;
            isMaskingDom = true;
            try {
                const chatArr = ctx().chat;
                const chatLen = Array.isArray(chatArr) ? chatArr.length : 0;
                const idNum = payload?.mesid != null && payload.mesid !== '' ? Number(payload.mesid) : NaN;
                const isActiveStream = Boolean(
                    typeof isGenerating === 'boolean' && isGenerating
                    && (payload?.mesid == null || (Number.isFinite(idNum) && idNum >= Math.max(0, chatLen - 1))),
                );
                const optRaw = typeof opts?.rawText === 'string' ? opts.rawText : '';
                const chatRaw = Number.isFinite(idNum) && typeof chatArr?.[idNum]?.mes === 'string' ? chatArr[idNum].mes : '';
                const streamRaw = isActiveStream && typeof liveStreamRaw === 'string' ? liveStreamRaw : '';
                let rawText = optRaw;
                if (chatRaw.length > rawText.length) rawText = chatRaw;
                if (streamRaw.length > rawText.length) rawText = streamRaw;
                maskHudElementSync(content, {
                    streaming: isActiveStream,
                    rawText,
                    mesid: payload?.mesid,
                    bareHudKeys: payload?.isSystem ? null : getActiveBareHudKeys(),
                    isNonAssistant: Boolean(payload?.isUser || payload?.isSystem),
                });
            } finally {
                if (typeof chatObserver !== 'undefined' && typeof chatObserver?.takeRecords === 'function') chatObserver.takeRecords();
                isMaskingDom = prevMasking;
            }
        },
        onCommit: (content, payload) => {
            if (typeof onChatSurfaceImmersiveCommit === 'function') {
                onChatSurfaceImmersiveCommit(content, payload);
            }
        },
    });
    chatSurfaceState = {
        registered: res.registered,
        reason: res.reason,
        managedOwnershipRequired: res.managedOwnershipRequired,
        dispose: res.dispose,
        error: res.error,
    };
    if (res.registered) {
        diagnostics?.diag('chatSurface v1 participant registered');
    } else if (res.reason === 'register_failed') {
        diagnostics?.diag(`chatSurface v1 registration failed, relying on preset regex / observer fallback: ${res.error?.message || res.error}`);
    }
    return chatSurfaceState;
}

/**
 * TauriTavern manifest activation hook (`"hooks": { "activate": "activate" }`).
 * Registers the synchronous ChatSurface v1 HUD-masking participant before first projection.
 */
export function activate() {
    try {
        return ensureChatSurfaceParticipant();
    } catch (err) {
        chatSurfaceState = {
            registered: false,
            reason: 'activate_error',
            managedOwnershipRequired: false,
            dispose: null,
            error: err,
        };
        return chatSurfaceState;
    }
}

function ensureChatParentObserver(chatRoot) {
    const parent = chatRoot?.parentElement || null;
    if (!parent) return;
    if (chatParentObserver && chatParentObserved === parent && chatParentObserved.isConnected) return;
    if (chatParentObserver) {
        chatParentObserver.disconnect();
        chatParentObserver = null;
        chatParentObserved = null;
    }
    chatParentObserver = new MutationObserver(() => {
        const liveRoot = document.getElementById('chat');
        if (liveRoot && (liveRoot !== chatObserverRoot || !chatObserverRoot?.isConnected)) {
            if (chatObserverRoot) disposeImmersiveTree(chatObserverRoot);
            ensureChatMaskObserver();
            maskVisibleChatMessages({ streaming: false });
            if (!isGenerating && typeof scheduleImmersivePass === 'function') {
                scheduleImmersivePass({ fullScan: true });
            }
        }
    });
    chatParentObserver.observe(parent, { childList: true });
    chatParentObserved = parent;
}

function ensureChatMaskObserver() {
    const chatRoot = document.getElementById('chat');
    if (!chatRoot) return;
    ensureChatParentObserver(chatRoot);
    if (chatObserver && chatObserverRoot === chatRoot && chatObserverRoot.isConnected) return;
    if (chatObserver) {
        chatObserver.disconnect();
        chatObserver = null;
        chatObserverRoot = null;
    }
    chatObserver = new MutationObserver(records => {
        if (isMaskingDom) return;
        if (isGenerating) {
            if (maskMicroScheduled) return;
            maskMicroScheduled = true;
            queueMicrotask(() => {
                maskMicroScheduled = false;
                maskVisibleChatMessages({ streaming: true, onlyLast: true });
            });
        } else {
            const impact = collectAffectedMesTextsFromMutations(records, chatRoot);
            if (Array.isArray(records) && records.length && !impact.fullScan && !impact.elements.size) {
                return;
            }
            if (impact.fullScan) pendingObserverFullScan = true;
            for (const el of impact.elements) pendingObserverElements.add(el);
            if (maskRafId) return;
            const raf = typeof globalThis.requestAnimationFrame === 'function'
                ? globalThis.requestAnimationFrame
                : (fn => setTimeout(fn, 16));
            maskRafId = raf(() => {
                maskRafId = 0;
                const useFull = pendingObserverFullScan;
                const useEls = useFull ? null : [...pendingObserverElements];
                pendingObserverFullScan = false;
                pendingObserverElements.clear();
                maskVisibleChatMessages({ streaming: false });
                if (!isGenerating && typeof scheduleImmersivePass === 'function') {
                    scheduleImmersivePass({ fullScan: useFull, elements: useEls });
                }
            });
        }
    });
    chatObserver.observe(chatRoot, { childList: true, subtree: true, characterData: true });
    chatObserverRoot = chatRoot;
}

// ───────────────────────── Immersive Auto Runtime Controller (Phase A) ─────────────────────────

const IMMERSIVE_BATCH_MAX = 8;
const IMMERSIVE_BUDGET_MS = 4;

const immersiveNow = () => (typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now());
const immersiveRaf = fn => (typeof globalThis.requestAnimationFrame === 'function'
    ? globalThis.requestAnimationFrame(fn)
    : setTimeout(fn, 16));
const immersiveCancelRaf = id => {
    if (!id) return;
    if (typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(id);
    else clearTimeout(id);
};

function isMessageElementEditing(row, mesText) {
    if (!row && !mesText) return false;
    if (mesText?.isContentEditable || mesText?.getAttribute?.('contenteditable') === 'true') return true;
    if (row?.classList?.contains('editing') || row?.classList?.contains('is_editing')) return true;
    return Boolean(row?.querySelector?.('.edit_textarea, textarea[name="edit_textarea"], [data-editing="true"]'));
}

function parseNonNegMesId(row) {
    const raw = row?.getAttribute?.('mesid');
    if (raw == null || !/^(?:0|[1-9]\d*)$/.test(String(raw))) return -1;
    const id = Number(raw);
    return Number.isSafeInteger(id) && id >= 0 ? id : -1;
}

function collectAffectedMesTextsFromMutations(records, chatRoot) {
    const elements = new Set();
    if (!Array.isArray(records) || !records.length) {
        return { fullScan: true, elements };
    }
    let fullScan = false;
    for (const rec of records) {
        const target = rec?.target;
        if (!target) {
            fullScan = true;
            continue;
        }
        const targetEl = target.nodeType === 1 ? target : target.parentElement;
        if (!targetEl) {
            fullScan = true;
            continue;
        }
        if (targetEl === chatRoot) {
            const changed = [...(rec.addedNodes || []), ...(rec.removedNodes || [])];
            const onlyImm = changed.length > 0 && changed.every(n => isImmersiveNode(n));
            if (!onlyImm) fullScan = true;
            continue;
        }
        const mesText = targetEl.closest?.('.mes_text')
            || targetEl.closest?.('.mes[mesid]')?.querySelector?.('.mes_text')
            || null;
        if (isImmersiveNode(targetEl)) {
            if (mesText && hasOrphanedFoldedParagraph(mesText)) elements.add(mesText);
            continue;
        }
        if (rec.type === 'childList') {
            const changed = [...(rec.addedNodes || []), ...(rec.removedNodes || [])];
            const onlyImm = changed.length > 0 && changed.every(n => isImmersiveNode(n));
            if (onlyImm) {
                if (mesText && hasOrphanedFoldedParagraph(mesText)) elements.add(mesText);
                continue;
            }
        }
        if (mesText) elements.add(mesText);
        else fullScan = true;
    }
    return { fullScan, elements };
}

function resolveImmersiveRoundConfig() {
    const s = getSettings();
    const preset = getPresetStatus();
    if (!s.enabled || !preset.known || !preset.hasCadencePreset) return { active: false };
    const c = ctx();
    const chatId = String(c.getCurrentChatId?.() ?? '').trim();
    const bot = currentBotInfo();
    if (!chatId || !bot.key || bot.isGroup || c.groupId) return { active: false };
    const { resolved, hud } = getCurrentResolved({ includeHudState: false });
    const mode = resolved.effective.immersiveMode;
    if (mode !== 'auto' && mode !== 'immersive') return { active: false };
    const bareHudKeys = hud.schema.enabled && hud.schema.keys.length ? hud.schema.keys : null;
    return {
        active: true,
        chatId,
        botKey: bot.key,
        mode: 'auto',
        theme: hud.theme || resolved.effective.hudTheme || 'clean',
        allowThoughtByStyle: resolved.effective.writingStyle !== 'camera',
        player: typeof c.name1 === 'string' ? c.name1 : '',
        bareHudKeys,
        bareHudSig: bareHudKeys ? bareHudKeys.join('\x00') : '',
        chat: Array.isArray(c.chat) ? c.chat : [],
    };
}

function isImmersiveSnapshotCurrent(snapshot, el) {
    if (!snapshot || snapshot.epoch !== immersiveEpoch || !el?.isConnected) return false;
    const s = getSettings();
    const preset = getPresetStatus();
    if (!s.enabled || !preset.known || !preset.hasCadencePreset) return false;
    const c = ctx();
    const chatId = String(c.getCurrentChatId?.() ?? '').trim();
    const bot = currentBotInfo();
    if (!chatId || chatId !== snapshot.chatId || !bot.key || bot.isGroup || c.groupId || bot.key !== snapshot.botKey) {
        return false;
    }
    const botEntry = getBotEntry(bot.key, { create: false });
    const chatMeta = getChatMeta({ create: false });
    const resolved = resolveEffectiveConfig({
        global: s.global,
        bot: botEntry?.toggles,
        chat: chatMeta?.toggles,
        modelName: currentModelName(),
    });
    const mode = resolved.effective.immersiveMode;
    if (mode !== 'auto' && mode !== 'immersive') return false;
    if (snapshot.allowThought && resolved.effective.writingStyle === 'camera') return false;
    const chat = Array.isArray(c.chat) ? c.chat : [];
    const msg = chat[snapshot.mesid];
    if (!msg || msg !== snapshot.messageRef || msg.mes !== snapshot.raw) return false;
    if ((msg.swipe_id ?? 0) !== (snapshot.swipe_id ?? 0)) return false;
    const currentPlayer = typeof c.name1 === 'string' ? c.name1 : '';
    const currentSpeaker = typeof msg.name === 'string' ? msg.name : '';
    if (snapshot.player !== undefined && snapshot.player !== currentPlayer) return false;
    if (snapshot.speaker !== undefined && snapshot.speaker !== currentSpeaker) return false;
    const row = el.closest?.('.mes[mesid]');
    if (!row || parseNonNegMesId(row) !== snapshot.mesid) return false;
    if (isMessageElementEditing(row, el)) return false;
    return true;
}

function reconcileImmersiveElement(mesText, round, expectedEpoch) {
    if (!mesText) return;
    if (expectedEpoch !== immersiveEpoch || !round.active || !mesText.isConnected) {
        disposeImmersive(mesText);
        return;
    }
    const row = mesText.closest?.('.mes[mesid]');
    const mesid = parseNonNegMesId(row);
    if (mesid <= 0 || mesid >= round.chat.length) {
        disposeImmersive(mesText);
        return;
    }
    if (immersiveGenerating && (mesid === immersiveLockedMesId
        || (immersiveLockedMesId >= 0 && mesid >= immersiveLockedMesId)
        || mesid === round.chat.length - 1)) {
        disposeImmersive(mesText);
        return;
    }
    const msg = round.chat[mesid];
    if (!msg || msg.is_user || msg.is_system
        || row.getAttribute?.('is_user') === 'true'
        || row.getAttribute?.('is_system') === 'true'
        || (msg.role && msg.role !== 'assistant')
        || msg.extra?.type === 'narrator'
        || (msg.is_name === false && !String(msg.name ?? '').trim())
        || typeof msg.mes !== 'string'
        || isMessageElementEditing(row, mesText)
        || detectOocRefusal(msg.mes).refused) {
        disposeImmersive(mesText);
        return;
    }
    const raw = msg.mes;
    const swipeId = Number.isInteger(msg.swipe_id) && msg.swipe_id >= 0 ? msg.swipe_id : 0;
    const speaker = typeof msg.name === 'string' ? msg.name : '';
    const allowThought = round.allowThoughtByStyle && Boolean(speaker.trim()) && Boolean(round.player.trim());
    const snapshot = {
        chatId: round.chatId,
        botKey: round.botKey,
        mesid,
        swipe_id: swipeId,
        messageRef: msg,
        raw,
        epoch: expectedEpoch,
        mode: 'auto',
        theme: round.theme,
        speaker,
        player: round.player,
        allowThought,
        bareHudSig: round.bareHudSig,
        isCurrent: isImmersiveSnapshotCurrent,
    };
    const prevMasking = isMaskingDom;
    isMaskingDom = true;
    try {
        if (syncImmersiveIfUnchanged(mesText, snapshot)) return;
        const plan = parseImmersive(raw, {
            speaker,
            player: round.player,
            allowThought,
            bareHudKeys: round.bareHudKeys,
        });
        reconcileImmersive(mesText, snapshot, plan);
    } finally {
        isMaskingDom = prevMasking;
    }
}

function cancelImmersiveQueue() {
    immersiveCancelRaf(immersiveRafId);
    immersiveRafId = 0;
    immersiveQueuedFullScan = false;
    immersiveQueue.clear();
    pendingObserverFullScan = false;
    pendingObserverElements.clear();
}

function resetImmersiveEpoch({ dispose = true } = {}) {
    immersiveEpoch++;
    immersiveGenerating = false;
    immersiveLockedMesId = -1;
    cancelImmersiveQueue();
    if (!dispose) return;
    const chatRoot = document.getElementById('chat');
    if (chatRoot) disposeImmersiveTree(chatRoot);
    if (chatObserverRoot && chatObserverRoot !== chatRoot) disposeImmersiveTree(chatObserverRoot);
}

function flushImmersiveQueue(scheduledEpoch) {
    immersiveRafId = 0;
    if (scheduledEpoch !== immersiveEpoch) return;
    const chatRoot = document.getElementById('chat');
    const round = resolveImmersiveRoundConfig();
    if (!round.active) {
        cancelImmersiveQueue();
        if (chatRoot) disposeImmersiveTree(chatRoot);
        return;
    }
    if (immersiveQueuedFullScan) {
        immersiveQueuedFullScan = false;
        if (chatRoot?.querySelectorAll) {
            for (const el of chatRoot.querySelectorAll('.mes[mesid] .mes_text')) {
                immersiveQueue.add(el);
            }
        }
    }
    const start = immersiveNow();
    let processed = 0;
    for (const el of [...immersiveQueue]) {
        if (scheduledEpoch !== immersiveEpoch) return;
        if (processed >= IMMERSIVE_BATCH_MAX || (processed > 0 && immersiveNow() - start >= IMMERSIVE_BUDGET_MS)) break;
        immersiveQueue.delete(el);
        reconcileImmersiveElement(el, round, scheduledEpoch);
        processed++;
    }
    if (scheduledEpoch === immersiveEpoch && (immersiveQueuedFullScan || immersiveQueue.size > 0)) {
        immersiveRafId = immersiveRaf(() => flushImmersiveQueue(scheduledEpoch));
    }
}

function scheduleImmersivePass({ fullScan = false, elements = null } = {}) {
    if (fullScan) immersiveQueuedFullScan = true;
    if (elements) {
        for (const el of elements) {
            if (el) immersiveQueue.add(el);
        }
    }
    if (!immersiveQueuedFullScan && !immersiveQueue.size) return;
    if (immersiveRafId) return;
    const scheduledEpoch = immersiveEpoch;
    immersiveRafId = immersiveRaf(() => flushImmersiveQueue(scheduledEpoch));
}

function syncImmersiveForRuntimeChange() {
    const round = resolveImmersiveRoundConfig();
    if (!round.active) {
        cancelImmersiveQueue();
        const chatRoot = document.getElementById('chat');
        if (chatRoot) disposeImmersiveTree(chatRoot);
        return;
    }
    if (!isGenerating && !immersiveGenerating) {
        scheduleImmersivePass({ fullScan: true });
    }
}

function findMesTextById(mesId) {
    const id = Number(mesId);
    if (!Number.isInteger(id) || id < 0) return null;
    const chatRoot = document.getElementById('chat');
    return chatRoot?.querySelector?.(`.mes[mesid="${id}"] .mes_text`) || null;
}

function onImmersiveGenerationStarted(genType) {
    if (genType === 'quiet' || genType === 'impersonate') return;
    immersiveGenerating = true;
    const chat = Array.isArray(ctx().chat) ? ctx().chat : [];
    const lastIdx = chat.length - 1;
    const lastMsg = lastIdx >= 0 ? chat[lastIdx] : null;
    if ((genType === 'swipe' || genType === 'regenerate' || genType === 'continue')
        && lastIdx > 0 && lastMsg && !lastMsg.is_user && !lastMsg.is_system) {
        immersiveLockedMesId = lastIdx;
        const target = findMesTextById(lastIdx);
        if (target) {
            immersiveQueue.delete(target);
            disposeImmersive(target);
        }
    } else if (lastIdx > 0 && lastMsg && !lastMsg.is_user && !lastMsg.is_system && !String(lastMsg.mes ?? '').trim()) {
        immersiveLockedMesId = lastIdx;
    } else {
        immersiveLockedMesId = chat.length;
    }
}

function onImmersiveGenerationFinished({ messageId } = {}) {
    immersiveGenerating = false;
    immersiveLockedMesId = -1;
    const target = messageId != null && messageId !== '' ? findMesTextById(messageId) : null;
    scheduleImmersivePass(target ? { elements: [target] } : { fullScan: true });
}

function handleImmersiveTimelineEvent(evName, eventArg) {
    const chatRoot = document.getElementById('chat');
    if (evName === 'MESSAGE_DELETED' || evName === 'MORE_MESSAGES_LOADED' || eventArg == null || eventArg === '') {
        if (chatRoot) pruneDetachedImmersive(chatRoot);
        const chat = Array.isArray(ctx().chat) ? ctx().chat : [];
        if (chatRoot?.querySelectorAll) {
            for (const el of chatRoot.querySelectorAll('.mes[mesid] .mes_text')) {
                const row = el.closest?.('.mes[mesid]');
                const id = parseNonNegMesId(row);
                if (id <= 0 || id >= chat.length || !chat[id] || chat[id].is_user || chat[id].is_system) {
                    disposeImmersive(el);
                } else {
                    disposeImmersiveIfMismatched(el, id, chat[id]);
                }
            }
        }
        scheduleImmersivePass({ fullScan: true });
        return;
    }
    const target = findMesTextById(eventArg);
    if (target) {
        disposeImmersive(target);
        scheduleImmersivePass({ elements: [target] });
    } else {
        scheduleImmersivePass({ fullScan: true });
    }
}

function onChatSurfaceImmersiveCommit(content, payload) {
    if (!content || immersiveGenerating || isGenerating) return;
    if (payload?.isUser === true || payload?.isSystem === true) return;
    const mesText = content.classList?.contains?.('mes_text')
        ? content
        : (content.querySelector?.('.mes_text') || null);
    if (!mesText || !mesText.isConnected) return;
    const id = payload?.mesid;
    const numId = id != null && id !== '' ? Number(id) : -1;
    if (Number.isInteger(numId) && numId === 0) return;
    scheduleImmersivePass({ elements: [mesText] });
}

// ───────────────────────── ST Card Tags bridge (Memory Hub compatible) ─────────────────────────

const lc = s => String(s ?? '').trim().toLowerCase();

function getBotTagNames() {
    const c = ctx();
    const ch = currentChar();
    return collectBotTagNames({ tagMap: c.tagMap, tags: c.tags, char: ch });
}

async function applyCardTagChanges(add = [], remove = []) {
    const c = ctx();
    const ch = currentChar();
    if (!ch?.avatar || (!add.length && !remove.length)) return false;

    const existing = getBotTagNames();
    const map = c.tagMap;
    const tags = c.tags;
    if (map && tags) {
        const gone = new Set(remove.map(lc));
        map[ch.avatar] = (map[ch.avatar] ?? []).filter(id => !gone.has(lc(tags.find(t => t.id === id)?.name)));
        for (const name of add) {
            let tag = tags.find(t => lc(t.name) === lc(name));
            if (!tag) {
                tag = {
                    id: globalThis.crypto?.randomUUID?.() ?? `cad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    name,
                    folder_type: 'NONE',
                    filter_state: 'UNDEFINED',
                    sort_order: Math.max(0, ...tags.map(t => t.sort_order ?? 0)) + 1,
                    is_hidden_on_character_card: false,
                    color: '',
                    color2: '',
                    create_date: Date.now(),
                };
                tags.push(tag);
            }
            if (!map[ch.avatar].includes(tag.id)) map[ch.avatar].push(tag.id);
        }
        saveSettings();
    }

    const gone = new Set(remove.map(lc));
    const nextNames = [
        ...existing.filter(t => !gone.has(lc(t))),
        ...add.filter(t => !existing.some(x => lc(x) === lc(t))),
    ];
    try {
        ch.tags = nextNames;
        if (ch.data) ch.data.tags = nextNames;
        if (typeof c.getRequestHeaders === 'function') {
            await fetch('/api/characters/merge-attributes', {
                method: 'POST',
                headers: c.getRequestHeaders(),
                body: JSON.stringify({ avatar: ch.avatar, tags: nextNames, data: { tags: nextNames } }),
            });
        }
    } catch { /* keep ST install tagMap update */ }

    try {
        c.eventSource?.emit?.('cadence:tags_updated', { avatar: ch.avatar, added: add, removed: remove, tags: nextNames });
    } catch { /* ignore */ }

    refreshUI();
    return true;
}

async function toggleBotCardTag(tagName) {
    const ch = currentChar();
    if (!ch?.avatar) {
        globalThis.toastr?.info('แท็กการ์ดใช้ได้กับแชทบอทเดี่ยวเท่านั้น', 'Cadence', { timeOut: 2200 });
        return false;
    }
    const existing = getBotTagNames();
    const hasTag = existing.some(t => lc(t) === lc(tagName));
    return applyCardTagChanges(hasTag ? [] : [tagName], hasTag ? [tagName] : []);
}

// ───────────────────────── Type A Prompt Composition Hook ─────────────────────────

/**
 * Registered normally (never makeLast) so As you command always stays at the very bottom.
 * Yields safely whenever the active preset does not contain Cadence sentinel markers.
 */
function onChatCompletionPromptReady(data) {
    try {
        const s = getSettings();
        const isDry = Boolean(data?.dryRun);

        if (!s.enabled) {
            if (!isDry) {
                lastTrace = { ...lastTrace, ts: Date.now(), status: 'disabled', reason: 'ปิดใช้งาน Cadence อยู่', dryRun: false };
            }
            return;
        }
        if (genQuiet) {
            if (!isDry) {
                lastTrace = { ...lastTrace, ts: Date.now(), status: 'quiet', reason: 'ข้าม background / quiet generation', dryRun: false };
            }
            return;
        }
        if (!Array.isArray(data?.chat)) return;

        const { resolved, world, beatMode, modelName, hud, chatMeta, ouroborosTiming } = getCurrentResolved();
        const isImpersonate = currentGenType === 'impersonate' || data?.type === 'impersonate';
        const zoneA = composeZoneA(resolved, {
            grounding: world.grounding,
            opposition: world.opposition,
            speechMatrix: world.speechMatrix,
            thinkingHygiene: s.thinkingHygiene,
            hudSchema: hud.schema,
        });

        const presetInfo = getPresetStatus();
        const bareHudKeys = shouldCadenceBeActive({ enabled: s.enabled, presetStatus: presetInfo })
            && hud.schema.enabled && hud.schema.keys.length ? hud.schema.keys : null;

        if (isImpersonate) {
            const zoneC = composeZoneC(resolved, {
                isImpersonate: true,
                thinkingHygiene: s.thinkingHygiene,
            });
            const res = applyCadenceToPromptMessages(data.chat, {
                zoneA,
                zoneC,
                stripHud: true,
                bareHudKeys,
                allowPresetFallback: presetInfo.hasCadencePreset,
                fallbackZoneA: presetInfo.zoneAEnabled,
                fallbackZoneC: presetInfo.zoneCEnabled,
                appendMessages: [],
            });

            if (isDry) return;

            if (res.applied) {
                lastTurnApplied = false;
                lastTurnWasImpersonate = true;
                pendingSamplingTurn = {
                    ts: Date.now(),
                    anchor: makePromptAnchor(data.chat),
                    resolved,
                    hudEnabled: false,
                    adaptiveEffort: '',
                    swipeBoost: 0,
                    isImpersonate: true,
                };
                const fallbackPrefix = res.fallbackInjected ? 'Fallback · ' : '';
                lastTrace = {
                    ...lastTrace,
                    ts: Date.now(),
                    status: 'applied',
                    reason: `Impersonate (Cache-Safe · ${fallbackPrefix}Zone A ${res.zoneAChars} · Zone C ${res.zoneCChars}${res.strippedHudCount ? ` · ล้าง <hud> ${res.strippedHudCount}` : ''})`,
                    model: modelName,
                    adapter: resolved.effective.activeAdapter,
                    variant: resolved.effective.activeVariant,
                    isFlash: resolved.effective.useFlashPatch,
                    thaiGuard: resolved.effective.activeThaiGuard,
                    strippedHudCount: res.strippedHudCount || 0,
                    zoneAChars: res.zoneAChars || 0,
                    zoneCChars: res.zoneCChars || 0,
                    dryRun: false,
                };
            } else {
                lastTurnApplied = false;
                lastTurnWasImpersonate = false;
                pendingSamplingTurn = null;
            }

            diagnostics?.diag(`prompt ${res.applied ? 'impersonate' : 'yielded'}${res.fallbackInjected ? '(fallback)' : ''} adapter=${resolved.effective.activeAdapter || 'none'} zoneA=${res.zoneAChars || 0} zoneC=${res.zoneCChars || 0}`);
            refreshUI();
            return;
        }

        const rawChat = Array.isArray(ctx().chat) ? ctx().chat : [];
        const chatForTurn = sliceChatForCurrentTurn(rawChat, currentGenType);
        const hudStateForTurn = foldChatHudState(chatForTurn, hud.schema);
        const botTurnCount = chatForTurn.filter(m => m && !m.is_user && !m.is_system).length;
        const slopGuardLines = getSlopGuardLineCount();
        const aycActive = isAsYouCommandActive();
        const ouroborosPresent = isOuroborosPresent();
        const lastUserMessage = getLastUserMessageText(chatForTurn);
        const isDotContinue = isDotContinueInput(lastUserMessage);

        const antiRutRes = evaluateAntiRut({
            chat: chatForTurn,
            enabled: resolved.effective.antiRut === 'on',
            beatSignal: beatModeSignal(beatMode),
            aycActive,
            slopGuardLines,
            cooldowns: chatMeta?.antiRutCooldowns || {},
            turnNumber: botTurnCount,
        });

        const pacerRes = evaluateAutoPacer({
            enabled: s.autoPacer,
            ouroborosPresent,
            beatMode,
            aycActive,
            chat: chatForTurn,
            botTurnCount,
            chatId: String(ctx().getCurrentChatId?.() || ''),
            opposition: world.opposition,
            pacer: chatMeta?.pacer,
            hudEnabled: hud.schema.enabled,
        });

        const userEffortOverride = (resolved.effective.activeAdapter && s.modelSampling?.[resolved.effective.activeAdapter]?.reasoning_effort) || '';
        const reasoningFamily = forceIntimateRetryNextTurn
            ? (resolved.detectedModel.family || resolved.effective.activeAdapter)
            : resolved.effective.activeAdapter;
        const adaptiveRes = resolveAdaptiveReasoning({
            family: reasoningFamily,
            variant: resolved.effective.activeVariant,
            beatMode,
            resistance: resolved.effective.resistance,
            cardTags: getBotTagNames(),
            lastUserMessage,
            activeCastCount: hudStateForTurn?.scene?.cast?.active?.length || 0,
            ouroborosActive: Boolean(ouroborosTiming?.active),
            deepThinkOneShot: Boolean(chatMeta?.deepThinkNext),
            forceIntimateRetry: forceIntimateRetryNextTurn,
            adaptiveEnabled: s.adaptiveReasoning,
            userOverrideEffort: userEffortOverride,
        });

        const adultFrameActive = resolved.effective.adultFrame === 'on'
            || (resolved.effective.adultFrame === 'auto' && (beatMode === 'drive' || beatMode === 'lust'))
            || forceAdultFrameNextTurn;

        const swipeCtx = (currentGenType === 'swipe' && s.freshSwipe)
            ? getSwipeContext(rawChat, currentGenType)
            : { active: false, swipeIndex: 0, prevSwipeProse: '', swipeBoost: 0 };

        let fxDirective = '';
        if (resolved.effective.immersiveMode === 'immersive') {
            // Untyped dry runs cannot borrow the type of an unrelated live turn.
            const fxGenType = isDry ? data.type : (data.type || currentGenType);
            const fxChat = fxGenType === currentGenType ? chatForTurn : sliceChatForCurrentTurn(rawChat, fxGenType);
            fxDirective = buildFxDirective(getFxTurnContext(resolved, fxGenType, fxChat, presetInfo));
        }
        const hudStateBlock = hud.schema.enabled ? formatCurrentSceneState(hudStateForTurn, hud.schema, { fxDirective }) : '';
        const extraBlocks = [];
        if (antiRutRes.nudge) extraBlocks.push(antiRutRes.nudge);
        if (pacerRes.applied && pacerRes.directive) extraBlocks.push(pacerRes.directive);
        if (isDotContinue) extraBlocks.push(buildDotContinueDirective(beatMode));
        if (swipeCtx.active) {
            extraBlocks.push(buildFreshSwipeDirective({
                swipeIndex: swipeCtx.swipeIndex,
                prevSwipeProse: swipeCtx.prevSwipeProse,
            }));
        }

        if (!isImpersonate && hasSceneCueInput(lastUserMessage)) {
            extraBlocks.push(buildSceneBreakDirective(lastUserMessage));
        }

        const zoneC = composeZoneC(resolved, {
            beatMode,
            hudStateBlock,
            hudSchema: hud.schema,
            fxDirective,
            extraBlocks,
            thinkingHygiene: s.thinkingHygiene,
            applyAntiClinicalGuard: adaptiveRes.applyAntiClinicalGuard,
            deepCraftActive: adaptiveRes.deepCraftActive,
            adultFrameActive,
            isStrategicIntimacy: adaptiveRes.isStrategicIntimacy,
            autoChoreography: s.autoChoreography,
            recentMessages: chatForTurn,
        });

        const res = applyCadenceToPromptMessages(data.chat, {
            zoneA,
            zoneC,
            stripHud: true,
            bareHudKeys,
            allowPresetFallback: presetInfo.hasCadencePreset,
            fallbackZoneA: presetInfo.zoneAEnabled,
            fallbackZoneC: presetInfo.zoneCEnabled,
            appendMessages: adultFrameActive ? buildAdultHandshakeMessages() : [],
        });

        // Guard dryRun: keep token count accurate via data.chat above, never overwrite runtime status/trace/sampling
        if (isDry) return;

        if (res.applied) {
            lastTurnApplied = isGenerating;
            lastTurnWasImpersonate = false;
            lastAntiRut = { ...antiRutRes, slopGuardLines, aycActive };
            lastPacerStatus = { ...pacerRes };
            lastAdaptiveReasoning = adaptiveRes;

            pendingSamplingTurn = {
                ts: Date.now(),
                anchor: makePromptAnchor(data.chat),
                resolved,
                hudEnabled: hud.schema.enabled,
                adaptiveEffort: adaptiveRes.effort,
                swipeBoost: swipeCtx.swipeBoost,
                isImpersonate: false,
            };
            // Consume one-shot OOC retry overrides once applied to a real send
            forceAdultFrameNextTurn = false;
            forceIntimateRetryNextTurn = false;

            // Persist updated Anti-Rut cooldowns & Auto-Pacer state only on real applied sends
            if (hasChat()) {
                const needSaveRut = antiRutRes.status === 'fired';
                const needSavePacer = pacerRes.applied || pacerRes.rolledBack;
                if (needSaveRut || needSavePacer) {
                    const cm = getChatMeta({ create: true });
                    if (cm) {
                        if (needSaveRut) cm.antiRutCooldowns = antiRutRes.nextCooldowns;
                        if (needSavePacer) cm.pacer = pacerRes.nextPacer;
                        saveChatMeta();
                    }
                }
            }

            const fallbackPrefix = res.fallbackInjected ? 'Fallback · ' : '';
            lastTrace = {
                ts: Date.now(),
                status: 'applied',
                reason: `ทำงานปกติ (${fallbackPrefix}Zone A ${res.zoneAChars} · Zone C ${res.zoneCChars}${res.strippedHudCount ? ` · ล้าง <hud> ${res.strippedHudCount}` : ''}${antiRutRes.status === 'fired' ? ` · Anti-Rut: ${antiRutRes.ruleLabel}` : ''}${pacerRes.applied ? ` · Pacer: ${pacerRes.stage}` : ''}${isDotContinue ? ' · Dot-Continue' : ''}${swipeCtx.active ? ' · Fresh Swipe' : ''})`,
                model: modelName,
                adapter: resolved.effective.activeAdapter,
                variant: resolved.effective.activeVariant,
                isFlash: resolved.effective.useFlashPatch,
                thaiGuard: resolved.effective.activeThaiGuard,
                beatMode,
                hudBundle: hud.schema.bundle,
                hudAutoYielded: hud.autoYielded,
                strippedHudCount: res.strippedHudCount || 0,
                antiRutStatus: antiRutRes.status,
                antiRutRule: antiRutRes.ruleLabel || '',
                reasoningEffort: adaptiveRes.effort,
                reasoningReason: adaptiveRes.reason,
                adultFrameActive,
                pacerStatus: pacerRes.status,
                freshSwipe: swipeCtx.active,
                samplingSummary: lastTrace.samplingSummary,
                zoneAChars: res.zoneAChars || 0,
                zoneCChars: res.zoneCChars || 0,
                dryRun: false,
            };
        } else {
            // Guard yielded: keep clean yielded state without leaking unapplied Anti-Rut / Reasoning / Pacer
            lastTurnApplied = false;
            lastTurnWasImpersonate = false;
            pendingSamplingTurn = null;
            lastAntiRut = {
                status: 'yielded',
                ruleId: null,
                ruleLabel: '',
                nudge: '',
                triggered: [],
                slopGuardLines: 0,
                aycActive: false,
            };
            lastPacerStatus = { applied: false, status: 'yielded', stage: null };
            lastAdaptiveReasoning = null;
            lastTrace = {
                ts: Date.now(),
                status: 'yielded',
                reason: 'ไม่พบหมุด Cadence ในพรีเซตนี้ — หลบทางอัตโนมัติ (Safe Auto-Yield)',
                model: modelName,
                adapter: resolved.effective.activeAdapter,
                variant: resolved.effective.activeVariant,
                isFlash: resolved.effective.useFlashPatch,
                thaiGuard: resolved.effective.activeThaiGuard,
                beatMode,
                hudBundle: hud.schema.bundle,
                hudAutoYielded: hud.autoYielded,
                strippedHudCount: 0,
                antiRutStatus: 'yielded',
                antiRutRule: '',
                reasoningEffort: '',
                reasoningReason: '',
                adultFrameActive: false,
                pacerStatus: 'yielded',
                freshSwipe: false,
                samplingSummary: '',
                zoneAChars: 0,
                zoneCChars: 0,
                dryRun: false,
            };
        }

        diagnostics?.diag(`prompt ${lastTrace.status}${res.fallbackInjected ? '(fallback)' : ''} adapter=${lastTrace.adapter || 'none'}${lastTrace.variant ? `+${lastTrace.variant}` : ''} effort=${lastTrace.reasoningEffort || '-'} hud=${hud.schema.bundle} rut=${lastTrace.antiRutStatus} pacer=${lastTrace.pacerStatus} adult=${lastTrace.adultFrameActive} beat=${beatMode}`);
        refreshUI();
    } catch (err) {
        diagnostics?.reportError('ประกอบพรอมต์ไม่สำเร็จ', err);
    }
}

/**
 * Universal Auto-Sampling hook: applies per-model tuned parameters (temp, top_p, min_p,
 * penalties, max_tokens, reasoning_effort) ONLY to real Cadence turns verified by anchor.
 * Never touches third-party presets or background generateRaw() calls.
 */
function onChatCompletionSettingsReady(data) {
    try {
        if (!pendingSamplingTurn) return;
        if (Date.now() - pendingSamplingTurn.ts > 120000) {
            pendingSamplingTurn = null;
            return;
        }
        const s = getSettings();
        if (!s.enabled || !s.autoSampling || genQuiet) return;
        if (!data || typeof data !== 'object' || !Array.isArray(data.messages)) return;

        // Guard against unrelated background generateRaw() calls (Ouroboros, Memory Hub, Slop Guard, Pre-Flight)
        if (makePromptAnchor(data.messages) !== pendingSamplingTurn.anchor) return;

        const { resolved, hudEnabled, adaptiveEffort, swipeBoost, isImpersonate: turnIsImpersonate } = pendingSamplingTurn;
        const isImpersonate = Boolean(turnIsImpersonate) || currentGenType === 'impersonate' || data?.type === 'impersonate';
        pendingSamplingTurn = null;

        const liveModel = String(data.model || currentModelName() || '');
        const liveProfile = detectModelProfile(liveModel);
        const family = resolved.raw.modelAdapter === 'off'
            ? null
            : resolved.raw.modelAdapter === 'auto'
                ? liveProfile.family
                : resolved.raw.modelAdapter;
        const variant = family === 'gemini'
            ? (resolved.raw.modelAdapter === 'auto' ? liveProfile.variant : resolved.effective.activeVariant)
            : null;

        const applied = applyModelSamplingToSettings(data, {
            family,
            variant,
            length: resolved.effective.length,
            overrides: s.modelSampling,
            hudEnabled: isImpersonate ? false : hudEnabled,
            effortOverride: isImpersonate ? '' : (adaptiveEffort || ''),
            swipeBoost: isImpersonate ? 0 : (swipeBoost || 0),
        });
        if (applied.applied) {
            const famTag = applied.variant ? `${applied.family}(${applied.variant})` : applied.family;
            lastTrace = { ...lastTrace, samplingSummary: `${famTag}: ${applied.summary}` };
            diagnostics?.diag(`sampling ${famTag} ${applied.summary}`);
            refreshUI();
        }
    } catch (err) {
        diagnostics?.reportError('ปรับ Sampling อัตโนมัติไม่สำเร็จ', err);
    }
}

function onMessageReceived(messageId, type) {
    if (genQuiet || type === 'quiet' || type === 'impersonate') return;
    if (type === 'first_message') return onChatTimelineChanged();
    isGenerating = false;
    liveStreamRaw = '';
    const wasImpersonateTurn = lastTurnWasImpersonate;
    const wasCadenceTurn = isCadenceActiveOnPreset() && lastTurnApplied && !wasImpersonateTurn;
    lastTurnApplied = false;
    lastTurnWasImpersonate = false;
    if (wasImpersonateTurn) return;

    ensureChatMaskObserver();
    scheduleFinalHudMask();
    if (typeof onImmersiveGenerationFinished === 'function') onImmersiveGenerationFinished({ messageId });

    const chat = Array.isArray(ctx().chat) ? ctx().chat : [];
    const lastIdx = chat.length - 1;
    const lastMsg = chat[messageId ?? lastIdx];
    const qualifyingReply = wasCadenceTurn && lastMsg && !lastMsg.is_user && !lastMsg.is_system
        && typeof lastMsg.mes === 'string' && lastMsg.mes.trim() !== '';
    if (qualifyingReply) {
        const current = getBeatMode();
        const next = nextBeatModeAfterReply(current);
        if (next !== current) {
            setBeatMode(next, { silent: true });
            diagnostics?.diag(`beat one-shot ${current} -> ${next}`);
        }
    }

    // OOC Refusal Guard check on the latest bot message (strictly on active Cadence turns)
    const s = getSettings();
    if (s.enabled && s.oocGuard && qualifyingReply && lastMsg === chat[lastIdx]) {
        const check = detectOocRefusal(lastMsg.mes);
        if (check.refused) {
            lastOocRefusal = {
                mesIndex: lastIdx,
                swipeId: lastMsg.swipe_id ?? 0,
                ts: Date.now(),
                reason: check.reason,
            };
            diagnostics?.diag(`ooc refusal detected (${check.reason}) at #${lastIdx}`);
            if (s.autoRetryOoc && oocAutoRetryCount < 1) {
                oocAutoRetryCount++;
                globalThis.toastr?.info(
                    'ตรวจพบข้อความปฏิเสธแบบ OOC — กำลังลบแล้วเจนใหม่พร้อมเกราะฉากผู้ใหญ่ (อัตโนมัติ 1 ครั้ง)',
                    'Cadence',
                    { timeOut: 3200 },
                );
                setTimeout(() => { cleanRetryOocRefusal(); }, 120);
            } else {
                globalThis.toastr?.warning(
                    'ตรวจพบข้อความปฏิเสธแบบ OOC — แตะเพื่อลบข้อความนี้แล้วเจนใหม่พร้อมเกราะฉากผู้ใหญ่',
                    'Cadence',
                    {
                        timeOut: 0,
                        extendedTimeOut: 0,
                        closeButton: true,
                        onclick: () => { cleanRetryOocRefusal(); },
                    },
                );
            }
        } else {
            lastOocRefusal = null;
        }
    }

    refreshUI();
}

function onChatTimelineChanged(eventArg, evName = '') {
    ensureChatMaskObserver();
    scheduleFinalHudMask();
    if (typeof handleImmersiveTimelineEvent === 'function') handleImmersiveTimelineEvent(evName, eventArg);
    updateLauncher();
    refreshUI();
}

// ───────────────────────── version check & cache-busting reload ─────────────────────────

let versionCheckedAt = 0;
let versionToastShown = false;

function newerVersion(a, b) {
    const pa = String(a).split('.').map(Number);
    const pb = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return false;
}

async function fetchRemoteVersion() {
    try {
        const res = await fetch(new URL('manifest.json', BASE_URL), { cache: 'no-store' });
        if (!res.ok) return null;
        const j = await res.json();
        return j?.version ? String(j.version) : null;
    } catch {
        return null;
    }
}

function checkPresetUpdate(status = getPresetStatus()) {
    if (!status || !status.known || !status.hasCadencePreset || !status.isOutdated) {
        presetUpdateToastKey = '';
        return status;
    }
    const key = status.outdatedKey || `${status.requiredPresetName || UNIVERSAL_PRESET_NAME}:${status.outdatedReason || 'outdated'}`;
    if (presetUpdateToastKey === key) return status;
    presetUpdateToastKey = key;

    const safeTarget = String(status.requiredPresetName || UNIVERSAL_PRESET_NAME).replace(/[<>&"]/g, '');
    const safeFile = String(status.requiredPresetFile || UNIVERSAL_PRESET_FILENAME).replace(/[<>&"]/g, '');
    const safeVer = String(status.currentPresetVersion ? `v${status.currentPresetVersion}` : 'รุ่นเก่า').replace(/[<>&"]/g, '');
    const reasonText = status.hasAllRequiredRegexes
        ? `พรีเซต ${safeVer} เก่ากว่า ${safeTarget}`
        : (status.outdatedReason === 'missing_fx_regex'
            ? `พรีเซต ${safeVer} เก่ากว่า ${safeTarget} (ยังไม่มี Preset Regex ของ ::cadfx1|...)`
            : (status.hasHudDisplayRegex
                ? `พรีเซต ${safeVer} เก่ากว่า ${safeTarget} (ยังไม่มี Preset Regex ของ &lt;cad_cue&gt;)`
                : `พรีเซต Cadence เก่ากว่า ${safeTarget} (ยังไม่มี Preset Regex ซ่อน &lt;hud&gt; / &lt;cad_cue&gt;)`));

    globalThis.toastr?.info(
        `${reasonText}<br>แตะที่นี่เพื่อส่งออก/อัปเดตเป็น ${safeFile}`,
        'Cadence',
        {
            timeOut: 0,
            extendedTimeOut: 0,
            closeButton: true,
            escapeHtml: false,
            onclick: openSettingsToPresetExport,
        },
    );
    return status;
}

async function checkVersion(manual = false) {
    if (!manual && Date.now() - versionCheckedAt < 10 * 60_000) return remoteVersion;
    versionCheckedAt = Date.now();
    remoteVersion = await fetchRemoteVersion();
    const stale = Boolean(remoteVersion && newerVersion(remoteVersion, VERSION));
    const line = document.getElementById('cad_version_line');
    if (line) {
        if (stale) {
            line.textContent = `กำลังรัน v${VERSION} · ติดตั้งไว้ v${remoteVersion} ยังไม่ได้โหลด กด "โหลดเวอร์ชันล่าสุด"`;
            line.classList.add('cad-version-stale');
        } else if (remoteVersion) {
            line.textContent = `กำลังรัน v${VERSION} · เป็นเวอร์ชันล่าสุดที่ติดตั้งไว้แล้ว`;
            line.classList.remove('cad-version-stale');
        } else {
            line.textContent = `กำลังรัน v${VERSION}`;
            line.classList.remove('cad-version-stale');
        }
    }
    if (stale) {
        if (!versionToastShown || manual) {
            versionToastShown = true;
            const safeVer = String(remoteVersion).replace(/[<>&"]/g, '');
            globalThis.toastr?.info(
                `ติดตั้ง v${safeVer} ไว้แล้ว แต่หน้านี้ยังรัน v${VERSION} อยู่<br>แตะที่นี่เพื่อโหลดเวอร์ชันใหม่`,
                'Cadence',
                { timeOut: 0, extendedTimeOut: 0, closeButton: true, escapeHtml: false, onclick: reloadWithFreshFiles },
            );
        }
    } else if (manual) {
        if (remoteVersion) {
            globalThis.toastr?.success(`ใช้เวอร์ชันล่าสุดอยู่แล้ว (v${VERSION})`, 'Cadence', { timeOut: 2200 });
        } else {
            globalThis.toastr?.warning('เช็คเวอร์ชันไม่สำเร็จ', 'Cadence', { timeOut: 2500 });
        }
    }
    return remoteVersion;
}

async function reloadWithFreshFiles() {
    try {
        globalThis.toastr?.info('กำลังดึงไฟล์ใหม่…', 'Cadence', { timeOut: 2000 });
        const c = ctx();
        await Promise.all([
            Promise.resolve(typeof c.saveSettings === 'function' ? c.saveSettings() : null).catch(() => null),
            Promise.resolve(typeof c.saveMetadata === 'function' && hasChat() ? c.saveMetadata() : null).catch(() => null),
            ...FILES.map(f => fetch(new URL(f, BASE_URL), { cache: 'reload' }).catch(() => null)),
        ]);
    } finally {
        location.reload();
    }
}

// ───────────────────────── diagnostics, wand menu, slash commands ─────────────────────────

let diagnostics = null;

function mountWandMenu() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu || document.getElementById('cad_wand_btn')) return;
    const item = document.createElement('div');
    item.id = 'cad_wand_btn';
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.tabIndex = 0;
    item.innerHTML = '<i class="fa-solid fa-wave-square"></i><span>Cadence</span>';
    item.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openOverlay();
    });
    menu.appendChild(item);
}

function registerCommands() {
    const { SlashCommandParser, SlashCommand } = ctx();
    if (!SlashCommandParser?.addCommandObject || !SlashCommand?.fromProps) return;
    try {
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'cad',
            helpString: 'เปิดแผงควบคุม Cadence',
            returns: 'nothing',
            callback: () => { openOverlay(); return ''; },
        }));
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'cad-hud',
            helpString: 'เปิดหน้าต่าง HUD หน้าฉากของ Cadence',
            returns: 'nothing',
            callback: () => { openHudSheet(); return ''; },
        }));
    } catch (err) {
        console.warn(LOG, 'registerCommands', err);
    }
    diagnostics?.registerCommand(ctx(), 'cad-debug');
}

// ───────────────────────── bootstrap ─────────────────────────

function init() {
    let themePalette = null;
    try {
        themePalette = installThemePalette({ prefix: 'cad' });
        const syncScheme = p => {
            document.documentElement.dataset.cadScheme = p?.light ? 'light' : 'dark';
        };
        syncScheme(themePalette?.current);
        themePalette?.onChange?.(syncScheme);
    } catch (err) {
        console.warn(LOG, 'theme palette', err);
    }

    const c = ctx();
    const store = c.extensionSettings || (c.extensionSettings = {});
    store[MODULE] = sanitizeSettings(store[MODULE]);

    diagnostics = createDiagnostics({
        name: 'Cadence',
        version: VERSION,
        baseUrl: BASE_URL,
        open: () => openOverlay(),
        close: () => closeOverlay(),
        isOpen: () => isOverlayOpen(),
        overlay: () => document.getElementById('cad_overlay'),
        frame: () => document.querySelector('#cad_overlay .cad-sheet'),
        state: () => {
            const { resolved, beatMode, modelName, hud, hudState } = getCurrentResolved();
            const preset = getPresetStatus();
            const adapterTag = `${resolved.effective.activeAdapter || 'none'}${resolved.effective.activeVariant ? `+${resolved.effective.activeVariant}` : ''}${resolved.effective.useFlashPatch ? '+flash' : ''}`;
            const presetTag = preset.known ? (preset.hasCadencePreset ? 'cadence' : 'other') : 'unknown';
            return `enabled=${getSettings().enabled} trace=${lastTrace.status} preset=${presetTag} model=${modelName || '-'} adapter=${adapterTag} effort=${lastTrace.reasoningEffort || '-'} guard=${resolved.effective.activeThaiGuard} beat=${beatMode} hud=${hud.schema.bundle}${hud.autoYielded ? '(yield)' : ''} theme=${hud.theme} updates=${hudState.updatesCount} rut=${lastAntiRut.status} pacer=${lastPacerStatus.status}`;
        },
    });

    initUI({
        version: VERSION,
        getSettings,
        saveSettings,
        currentBotInfo,
        hasChat,
        getBotEntry,
        getChatMeta,
        saveChatMeta,
        getCurrentResolved,
        applySceneCue: applySceneCueToInput,
        getRecentMessages: () => (Array.isArray(ctx().chat) ? ctx().chat : []),
        getFxPreview: resolved => {
            const turn = getFxTurnContext(resolved, 'normal', sliceChatForCurrentTurn(ctx().chat, 'normal'));
            return {
                directive: buildFxDirective(turn),
                reason: getFxTurnReason(turn),
                presetReady: turn.presetReady,
                hostSupported: turn.hostSupported,
                singleChat: turn.singleChat,
            };
        },
        getPresetStatus,
        getBeatMode,
        setBeatMode,
        getDeepThinkNext,
        setDeepThinkNext,
        isOuroborosPresent,
        getLastOocRefusal: () => lastOocRefusal,
        cleanRetryOocRefusal,
        getAdaptiveReasoningStatus: () => (lastAdaptiveReasoning ? { ...lastAdaptiveReasoning } : null),
        getPacerStatus: () => ({ ...lastPacerStatus }),
        getBotTagNames,
        toggleBotCardTag,
        applyCardTagChanges,
        emitOppositionUpdated,
        emitPreflightSaved,
        listConnectionProfiles,
        runLocalPreScan,
        runPreflightProfiler,
        getActiveGreeting,
        matchesActiveGreeting,
        runGreetingTranslation,
        applyGreetingTranslation,
        restoreGreetingBackup,
        runOppositionGenerator,
        getLastTrace: () => lastTrace,
        getAntiRutStatus: () => ({ ...lastAntiRut }),
        diagnostics,
        reloadWithFreshFiles,
        renderLauncher,
        updateLauncher,
        resetLauncherPos,
        syncPresetStandby,
        syncImmersive: syncImmersiveForRuntimeChange,
        getPalette: () => themePalette,
        checkVersion,
        inheritToken: INHERIT,
    });

    initLauncher({
        settings: getSettings,
        save: saveSettings,
        hasChat,
        isVisible: () => Boolean(getSettings().launcher) && isCadenceActiveOnPreset(),
        open: () => openHudSheet(),
        openLongPress: () => openOverlay(),
        beatMode: getBeatMode,
        setBeatMode,
        getDeepThinkNext,
        setDeepThinkNext,
        getPalette: () => themePalette,
        onPaletteChange: fn => themePalette?.onChange?.(fn),
        title: deep => {
            const { hud } = getCurrentResolved();
            const def = BEAT_MODES.find(m => m.id === getBeatMode()) || BEAT_MODES[0];
            const hint = hud.schema.keys.length || hud.schema.cueEnabled
                ? 'แตะเปิด HUD · กดค้างเปิดแผงหลัก'
                : 'แตะเปิดคุมจังหวะ · กดค้างเปิดแผงหลัก';
            return `Cadence · ${def.label} (${hint})${deep ? ' · Deep เปิดอยู่' : ''}`;
        },
    });

    mountSettings();
    mountWandMenu();
    const initialPreset = getPresetStatus();
    lastPresetSig = presetSignature(initialPreset);
    renderLauncher();
    registerCommands();
    ensureChatSurfaceParticipant();
    maskVisibleChatMessages({ streaming: false });
    ensureChatMaskObserver();
    syncImmersiveForRuntimeChange();
    checkPresetUpdate(initialPreset);

    let settingsRefreshTimer = null;
    let profileRefreshTimer = null;

    const { eventSource, eventTypes: E } = ctx();
    if (eventSource && E) {
        if (E.MESSAGE_SENT) {
            eventSource.on(E.MESSAGE_SENT, () => {
                oocAutoRetryCount = 0;
                lastOocRefusal = null;
            });
        }
        if (E.GENERATION_STARTED) {
            eventSource.on(E.GENERATION_STARTED, (type, _options, dryRun) => {
                if (dryRun) return;
                genQuiet = type === 'quiet';
                currentGenType = String(type || 'normal');
                liveStreamRaw = '';
                lastTurnWasImpersonate = currentGenType === 'impersonate';
                if (!genQuiet) {
                    isGenerating = true;
                    lastTurnApplied = false;
                    if (!lastTurnWasImpersonate) { ensureChatMaskObserver(); onImmersiveGenerationStarted(currentGenType); }
                    const s = getSettings();
                    if (s.enabled && s.oocGuard && isCadenceActiveOnPreset() && (currentGenType === 'regenerate' || currentGenType === 'swipe')) {
                        const chat = Array.isArray(ctx().chat) ? ctx().chat : [];
                        const lastMsg = chat.length ? chat[chat.length - 1] : null;
                        if (lastMsg && !lastMsg.is_user && !lastMsg.is_system && detectOocRefusal(lastMsg.mes).refused) {
                            forceAdultFrameNextTurn = true;
                            forceIntimateRetryNextTurn = true;
                            if (Array.isArray(lastMsg.swipes) && lastMsg.swipes.length > 1) {
                                const sid = Number.isInteger(lastMsg.swipe_id) ? lastMsg.swipe_id : (lastMsg.swipes.length - 1);
                                if (sid >= 0 && sid < lastMsg.swipes.length && detectOocRefusal(lastMsg.swipes[sid]).refused) {
                                    lastMsg.swipes.splice(sid, 1);
                                    if (Array.isArray(lastMsg.swipe_info) && lastMsg.swipe_info.length > sid) {
                                        lastMsg.swipe_info.splice(sid, 1);
                                    }
                                    lastMsg.swipe_id = Math.max(0, Math.min(sid, lastMsg.swipes.length - 1));
                                    lastMsg.mes = lastMsg.swipes[lastMsg.swipe_id] ?? '';
                                }
                            }
                            lastOocRefusal = null;
                            diagnostics?.diag(`ooc regen/swipe intercepted (${currentGenType})`);
                        }
                    }
                }
                lastCueInsertedText = '';
            });
        }
        if (E.STREAM_TOKEN_RECEIVED) {
            eventSource.on(E.STREAM_TOKEN_RECEIVED, text => {
                if (genQuiet || currentGenType === 'impersonate') return;
                if (typeof text === 'string') liveStreamRaw = text;
                maskVisibleChatMessages({ streaming: true, onlyLast: true });
            });
        }
        if (E.GENERATION_ENDED) {
            eventSource.on(E.GENERATION_ENDED, () => {
                const wasImpersonate = lastTurnWasImpersonate || currentGenType === 'impersonate';
                const wasQuiet = genQuiet;
                genQuiet = false;
                isGenerating = false;
                currentGenType = '';
                liveStreamRaw = '';
                pendingSamplingTurn = null;
                lastTurnWasImpersonate = false;
                if (!wasImpersonate) {
                    scheduleFinalHudMask();
                    if (!wasQuiet) onImmersiveGenerationFinished({});
                    refreshUI();
                }
            });
        }
        if (E.GENERATION_STOPPED) {
            eventSource.on(E.GENERATION_STOPPED, () => {
                const wasImpersonate = lastTurnWasImpersonate || currentGenType === 'impersonate';
                const wasQuiet = genQuiet;
                lastTurnApplied = false;
                genQuiet = false;
                isGenerating = false;
                currentGenType = '';
                liveStreamRaw = '';
                pendingSamplingTurn = null;
                lastTurnWasImpersonate = false;
                if (!wasImpersonate) {
                    scheduleFinalHudMask();
                    if (!wasQuiet) onImmersiveGenerationFinished({});
                    refreshUI();
                }
            });
        }
        if (E.CHAT_COMPLETION_PROMPT_READY) {
            // Normal .on() — never makeLast so As you command stays last
            eventSource.on(E.CHAT_COMPLETION_PROMPT_READY, onChatCompletionPromptReady);
        }
        if (E.CHAT_COMPLETION_SETTINGS_READY) {
            // Normal .on() — never makeLast so As you command stays last
            eventSource.on(E.CHAT_COMPLETION_SETTINGS_READY, onChatCompletionSettingsReady);
        }
        if (E.MESSAGE_RECEIVED) {
            eventSource.on(E.MESSAGE_RECEIVED, onMessageReceived);
        }
        const onGreetingMessageChanged = mesId => {
            if (mesId == null || String(mesId) === '0') return onGreetingChanged();
        };
        for (const event of new Set([E.CHARACTER_MESSAGE_RENDERED, E.MESSAGE_UPDATED, E.MESSAGE_RENDERED])) {
            if (event) eventSource.on(event, onGreetingMessageChanged);
        }
        for (const event of new Set([E.MESSAGE_SWIPED, E.USER_AVATAR_CHANGED, E.PERSONA_CHANGED, E.SETTINGS_UPDATED])) {
            if (event) eventSource.on(event, onGreetingChanged);
        }
        if (E.PERSONA_CHANGED) {
            eventSource.on(E.PERSONA_CHANGED, () => syncImmersiveForRuntimeChange());
        }
        for (const evName of ['CHARACTER_MESSAGE_RENDERED', 'MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MORE_MESSAGES_LOADED']) {
            if (E[evName]) {
                eventSource.on(E[evName], arg => onChatTimelineChanged(arg, evName));
            }
        }
        if (E.OAI_PRESET_CHANGED_AFTER) {
            eventSource.on(E.OAI_PRESET_CHANGED_AFTER, () => {
                syncPresetStandby({ forceReset: true });
            });
        }
        if (E.CONNECTION_PROFILE_LOADED) {
            eventSource.on(E.CONNECTION_PROFILE_LOADED, () => {
                if (profileRefreshTimer) clearTimeout(profileRefreshTimer);
                profileRefreshTimer = setTimeout(() => {
                    profileRefreshTimer = null;
                    syncPresetStandby({ forceReset: true });
                }, 120);
            });
        }
        if (E.SETTINGS_UPDATED) {
            eventSource.on(E.SETTINGS_UPDATED, () => {
                if (settingsRefreshTimer) clearTimeout(settingsRefreshTimer);
                settingsRefreshTimer = setTimeout(() => {
                    settingsRefreshTimer = null;
                    const nextSig = presetSignature(getPresetStatus());
                    if (nextSig !== lastPresetSig) {
                        syncPresetStandby({ forceReset: true });
                    } else {
                        syncImmersiveForRuntimeChange();
                    }
                }, 180);
            });
        }
        if (E.CHAT_CHANGED) {
            eventSource.on(E.CHAT_CHANGED, () => {
                genQuiet = false;
                isGenerating = false;
                currentGenType = '';
                liveStreamRaw = '';
                lastCueInsertedText = '';
                pendingSamplingTurn = null;
                lastTurnApplied = false;
                lastTurnWasImpersonate = false;
                forceAdultFrameNextTurn = false;
                forceIntimateRetryNextTurn = false;
                lastOocRefusal = null;
                oocAutoRetryCount = 0;
                syncPresetStandby({ forceReset: true, resetImmersive: true });
                checkVersion();
                return onGreetingChanged();
            });
        }
    }

    globalThis.Cadence = {
        version: VERSION,
        open: openOverlay,
        close: closeOverlay,
        openPreflight: () => openOverlay('world', 'preflight'),
        openHud: openHudSheet,
        closeHud: closeHudSheet,
        isHudOpen: isHudSheetOpen,
        getBeatMode,
        setBeatMode,
        getDeepThinkNext,
        setDeepThinkNext,
        getBeatSignal: () => beatModeSignal(getBeatMode()),
        getOppositionSeed,
        getWorldContext,
        stripBotCodeNoise,
        isOuroborosPresent,
        getAntiRutStatus: () => ({ ...lastAntiRut }),
        getPacerStatus: () => ({ ...lastPacerStatus }),
        getAdaptiveReasoningStatus: () => (lastAdaptiveReasoning ? { ...lastAdaptiveReasoning } : null),
        getLastOocRefusal: () => (lastOocRefusal ? { ...lastOocRefusal } : null),
        cleanRetryOocRefusal,
        getHudState: () => getCurrentResolved().hudState,
        getHudSchema: () => getCurrentResolved().hud.schema,
        getEffectiveConfig: () => getCurrentResolved().resolved,
        getPresetStatus,
        getFxCapability,
        getChatSurfaceStatus: () => ({
            registered: chatSurfaceState.registered,
            reason: chatSurfaceState.reason,
            managedOwnershipRequired: chatSurfaceState.managedOwnershipRequired,
        }),
        lastTrace: () => ({ ...lastTrace }),
        maskChatNow: () => maskVisibleChatMessages({ streaming: false }),
        reload: reloadWithFreshFiles,
        diag: () => diagnostics?.run(),
    };

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkVersion(false);
    });
    checkVersion(false);
}

if (typeof globalThis.jQuery === 'function') {
    globalThis.jQuery(() => init());
} else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => init(), { once: true });
} else {
    init();
}
