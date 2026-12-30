import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as lib from '../lib.js';
import {
    ANTI_CLINICAL_GUARD, DEEP_SCENE_CRAFT_PROMPT, SENTINEL_A, SENTINEL_C,
    buildAdultHandshakeMessages, hasSceneCueInput, isDotContinueInput,
} from '../prompts.js';
import { foldChatHudState, resolveHudSchema } from '../hud.js';
import { evaluateAntiRut } from '../antirut.js';
import { evaluateAutoPacer } from '../pacer.js';
import { applyLauncherLook } from '../launcher.js';
import { applyExpandAppearance, mountExpandPanel, runExpandAction, syncExpandState } from '../launcher-expand.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const indexSource = read('index.js');
const launcherSource = read('launcher.js');
const uiSource = read('ui.js');

function functions(source, ...names) {
    return names.map(name => {
        const code = source.match(new RegExp('^function ' + name + '\\([\\s\\S]*?^\\}', 'm'))?.[0];
        assert.ok(code, 'expected runtime function ' + name);
        return code;
    }).join('\n');
}

const metadataHooks = functions(indexSource, 'hasChat', 'getChatMeta', 'saveChatMeta',
    'getBeatMode', 'setBeatMode', 'getDeepThinkNext', 'setDeepThinkNext');
const replyHooks = functions(indexSource, 'onMessageReceived', 'onChatCompletionPromptReady', 'getLastUserMessageText');

function createSession({ mode = 'hold', modelName = 'gemini-4-helium', deep = true } = {}) {
    const resolved = lib.resolveEffectiveConfig({ modelName });
    const schema = resolveHudSchema({ bundle: 'off' });
    const settings = lib.sanitizeSettings({ autoPacer: false, launcherIdleDim: false });
    const chats = {
        first: { cadence: lib.sanitizeChatMeta({ beatMode: mode, deepThinkNext: deep }) },
        second: {},
    };
    let active = 'first';
    const saves = [];
    const context = {
        ...lib, foldChatHudState, evaluateAntiRut, evaluateAutoPacer,
        buildAdultHandshakeMessages, hasSceneCueInput, isDotContinueInput,
        MODULE: 'cadence',
        ctx: () => ({
            chat: [{ is_user: true, mes: 'What are your terms?' }, { mes: 'He sets down the letter.' }],
            getCurrentChatId: () => active,
            chatMetadata: chats[active],
            saveMetadata: () => saves.push([active, { ...chats[active].cadence }]),
        }),
        getCurrentResolved: () => ({
            resolved, modelName, world: {}, hud: { schema },
            beatMode: context.getBeatMode(), chatMeta: context.getChatMeta(),
        }),
        getSettings: () => settings,
        isCadenceActiveOnPreset: () => true,
        getPresetStatus: () => ({ hasCadencePreset: true }),
        diagnostics: { diag() {}, reportError: (_, error) => { throw error; } },
        ensureChatMaskObserver() {}, scheduleFinalHudMask() {}, updateLauncher() {}, refreshUI() {}, onGreetingChanged() {},
        isAsYouCommandActive: () => false, isOuroborosPresent: () => false,
        getSlopGuardLineCount: () => 0, getBotTagNames: () => [],
        genQuiet: false, currentGenType: 'normal',
        lastTurnApplied: false, lastTurnWasImpersonate: false, pendingSamplingTurn: null,
        forceAdultFrameNextTurn: false, forceIntimateRetryNextTurn: false, lastTrace: {},
    };
    runInNewContext(metadataHooks + '\n' + replyHooks, context);
    const prompt = options => {
        context.isGenerating = true;
        const chat = [{ role: 'system', content: SENTINEL_A }, { role: 'system', content: SENTINEL_C }];
        context.onChatCompletionPromptReady({ chat, ...options });
        return chat.map(({ content }) => content);
    };
    return { context, settings, saves, chats, prompt, selectChat: id => { active = id; } };
}

test('Deep stays armed through five real Cadence replies for every Beat, including the Ready bounce', () => {
    for (const { id: mode } of lib.BEAT_MODES) {
        const { context, prompt, saves } = createSession({ mode });
        let cachedZoneA;
        for (let turn = 0; turn < 5; turn++) {
            const [zoneA, zoneC] = prompt();
            cachedZoneA ??= zoneA;
            assert.equal(zoneA, cachedZoneA);
            assert.ok(!zoneA.includes(DEEP_SCENE_CRAFT_PROMPT));
            assert.ok(zoneC.includes(DEEP_SCENE_CRAFT_PROMPT));
            assert.equal(context.lastAdaptiveReasoning.effort, 'high');
            context.onMessageReceived(1, 'normal');
            assert.equal(context.getDeepThinkNext(), true);
            assert.equal(context.getBeatMode(), mode === 'ready' ? 'auto' : mode);
        }
        assert.equal(saves.length, mode === 'ready' ? 1 : 0);
    }
});

test('retry suspends Deep for one real turn and Impersonate omits its craft', () => {
    for (const [modelName, effort] of [
        ['gemini-3-pro', 'minimal'], ['gemini-4-helium', 'minimal'],
        ['claude-sonnet-4', 'low'], ['gpt-5', 'low'], ['deepseek-v4', 'low'], ['glm-5', 'low'],
    ]) {
        const { context, prompt } = createSession({ modelName });
        const [normalZoneA] = prompt();
        context.forceAdultFrameNextTurn = true;
        context.forceIntimateRetryNextTurn = true;
        const [, dryZoneC] = prompt({ dryRun: true });
        assert.ok(!dryZoneC.includes(DEEP_SCENE_CRAFT_PROMPT));
        assert.equal(context.forceIntimateRetryNextTurn, true);
        const [retryZoneA, retryZoneC] = prompt();
        assert.equal(retryZoneA, normalZoneA);
        assert.ok(!retryZoneC.includes(DEEP_SCENE_CRAFT_PROMPT));
        assert.ok(!retryZoneC.includes(ANTI_CLINICAL_GUARD));
        assert.equal(context.lastAdaptiveReasoning.effort, effort, modelName);
        assert.equal(context.lastAdaptiveReasoning.reason, 'ooc_retry');
        assert.equal(context.lastAdaptiveReasoning.deepCraftActive, false);
        assert.equal(context.lastAdaptiveReasoning.applyAntiClinicalGuard, false);
        assert.equal(context.forceIntimateRetryNextTurn, false);
        context.onMessageReceived(1, 'normal');
        assert.equal(context.getDeepThinkNext(), true);

        const [impersonateZoneA, impersonateZoneC] = prompt({ type: 'impersonate' });
        assert.equal(impersonateZoneA, normalZoneA);
        assert.ok(!impersonateZoneC.includes(DEEP_SCENE_CRAFT_PROMPT));
        context.onMessageReceived(1, 'impersonate');
        assert.ok(prompt()[1].includes(DEEP_SCENE_CRAFT_PROMPT));
        assert.equal(context.lastAdaptiveReasoning.effort, 'high');
    }
});

test('Deep craft uses conditional callbacks, character-true tactics or conviction and a clean player handoff', () => {
    const prompt = DEEP_SCENE_CRAFT_PROMPT;
    assert.match(prompt, /spoken words, hidden agenda or leverage, and involuntary physical tells.*same beat/);
    assert.match(prompt, /Earned callback:.*earlier turns or lore only when.*Skip forced recaps and flashbacks/);
    assert.match(prompt, /Sharp character move:.*true to the character.*shift leverage \(test, withhold, bargain, press\) or cut through with raw conviction/);
    assert.match(prompt, /Hand off when the response or counter belongs to \{\{user\}\}/);
    assert.doesNotMatch(prompt, /\u2014|\bexplicit\b|\p{Script=Thai}/iu);
    assert.ok(prompt.split(/\s+/).length <= 95);
});

function fakeLauncher() {
    const classes = new Set();
    const pressed = {};
    const grip = {};
    return {
        dataset: {}, attrs: {}, pressed, style: { setProperty() {} }, firstElementChild: grip,
        classList: {
            add: value => classes.add(value),
            remove: (...values) => values.forEach(value => classes.delete(value)),
        },
        contains: () => false,
        closest(selector) { return this.dock && selector.includes('#' + this.dock) ? {} : null; },
        querySelector: selector => selector === '.cad-expand-grip' ? grip : null,
        querySelectorAll: () => [...lib.BEAT_MODES.map(({ id }) => id), 'deep'].map(action => ({
            dataset: { cadAction: action },
            setAttribute: (name, value) => { pressed[action] = value; },
        })),
        setAttribute(name, value) { this.attrs[name] = value; },
        removeAttribute(name) {
            if (name.startsWith('data-')) delete this.dataset[name.slice(5)];
            else delete this.attrs[name];
        },
    };
}

test('Deep toggles once across Expand and both beat bars, and Compact follows the active chat and Dock', () => {
    const { context, settings, saves, chats, selectChat, prompt } = createSession();
    const el = fakeLauncher();
    const titleHook = indexSource.match(/title: (deep => \{[\s\S]*?)\n        \},/)?.[1];
    const dockHook = launcherSource.match(/^const isDockHosted = .*$/m)?.[0];
    const chatChanged = indexSource.match(/eventSource\.on\(E\.CHAT_CHANGED, (\(\) => \{[\s\S]*?\n            \})\);/)?.[1];
    assert.ok(titleHook && dockHook && chatChanged);
    const controls = { getDeepThinkNext: context.getDeepThinkNext, setDeepThinkNext: context.setDeepThinkNext };
    const surfaces = Array.from({ length: 2 }, () => ({
        querySelectorAll: () => [],
        querySelector() {
            return { addEventListener: (_, click) => { this.clickDeep = () => click({ preventDefault() {} }); } };
        },
    }));
    Object.assign(context, {
        document: { activeElement: {} },
        applyLauncherLook, applyExpandAppearance, mountExpandPanel, syncExpandState,
        mounted: { cancelGesture() {}, watchComposer() {}, syncChatVisibility() {} },
        clearIdleTimer() {}, wakeLauncher() {},
        H: controls, esc: String,
        lastPresetSig: 'cadence',
        presetSignature: () => 'cadence',
        resetLastTrace() {}, checkPresetUpdate() {}, checkVersion() {},
        renderLauncher: () => context.updateLauncher(),
        greetingState: null,
        refreshSettingsDrawer() {},
        isOverlayOpen: () => true, isHudSheetOpen: () => true,
        safeRenderOverlay: () => context.renderBeatBarInto(surfaces[0], context.getBeatMode()),
        safeRenderHudSheet: () => context.renderBeatBarInto(surfaces[1], context.getBeatMode()),
    });
    runInNewContext([
        dockHook, functions(launcherSource, 'applyContent'), functions(indexSource, 'syncPresetStandby'),
        functions(uiSource.replace('export function refreshUI', 'function refreshUI'), 'renderBeatBarInto', 'refreshUI'),
        'const host = { ...H, settings: getSettings, beatMode: getBeatMode, title: ' + titleHook + '\n} };',
        'onChatChanged = ' + chatChanged,
    ].join('\n'), context);
    context.updateLauncher = () => context.applyContent(el);

    function assertBars(deep) {
        for (const bar of surfaces) {
            assert.match(bar.innerHTML, new RegExp('data-cad-deep-think="1" aria-pressed="' + deep + '"[^>]*ทุกเทิร์น'));
        }
    }

    for (const shape of ['circle', 'squircle', 'pill', 'drop', 'edge-tab', 'rail']) {
        for (const surface of ['frosted', 'matte', 'ghost', 'medallion']) {
            Object.assign(settings, { launcherShape: shape, launcherSurface: surface });
            context.updateLauncher();
            assert.equal(el.dataset.shape, shape);
            assert.equal(el.dataset.surface, surface);
            assert.equal(el.dataset.deep, 'true');
        }
    }
    context.refreshUI();
    assert.match(el.title, /Deep เปิดอยู่/);
    assert.equal(el.attrs['aria-label'], el.title);
    assertBars(true);

    settings.launcherMode = 'expand';
    context.updateLauncher();
    assert.equal('deep' in el.dataset, false);
    assert.equal(el.pressed.hold, 'true');
    assert.equal(el.pressed.deep, 'true');
    assert.match(el.innerHTML, /data-cad-action="deep"[\s\S]*?title="[^"]*ทุกเทิร์น/);
    runExpandAction('deep', controls);
    assert.equal(el.pressed.deep, 'false');
    assertBars(false);
    assert.deepEqual(saves.map(([, meta]) => meta.deepThinkNext), [false]);

    surfaces[0].clickDeep();
    assert.equal(el.pressed.deep, 'true');
    assertBars(true);
    assert.deepEqual(saves.map(([, meta]) => meta.deepThinkNext), [false, true]);

    for (const dock of ['qd_panel', 'qd_arc']) {
        el.dock = dock;
        context.updateLauncher();
        assert.equal(el.dataset.deep, 'true');
        selectChat('second');
        context.onChatChanged();
        assert.equal(el.dataset.deep, 'false');
        assert.doesNotMatch(el.attrs['aria-label'], /Deep เปิดอยู่/);
        assertBars(false);
        assert.ok(!prompt()[1].includes(DEEP_SCENE_CRAFT_PROMPT));
        assert.equal(chats.second.cadence, undefined);
        selectChat('first');
        context.onChatChanged();
        assert.equal(el.dataset.deep, 'true');
        assertBars(true);
    }

    surfaces[1].clickDeep();
    assert.equal(el.dataset.deep, 'false');
    assertBars(false);
    assert.deepEqual(saves.map(([id, meta]) => [id, meta.deepThinkNext]), [
        ['first', false], ['first', true], ['first', false],
    ]);
    el.dock = null;
    context.updateLauncher();
    assert.equal('deep' in el.dataset, false);
    assert.equal(el.pressed.deep, 'false');
});

test('the Compact ring is shape and surface independent, and idle opacity keeps it visible', () => {
    const css = read('style.css');
    assert.match(css, /\.cad-launch\[data-deep="true"\]\s*\{[^}]*outline:\s*2px solid[^}]*outline-offset:\s*-\d+px/);
    assert.match(css, /#cad_launcher\.is-idle:not\(\.cad-dragging\)\s*\{[^}]*opacity:\s*max\(var\(--cad-launch-deep-opacity-floor/);
    assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{[^]*--cad-launch-deep-opacity-floor:\s*1/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^]*#cad_launcher[^]*transition: none/);
    for (const [, selector, declarations] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/(#cad_launcher|\.cad-launch)(?=[.\s[:#,)]|$)/.test(selector)
                && !/::(?:before|after)|\s>\s|\s\.cad-launch-|\)\s\*/.test(selector)) {
            assert.doesNotMatch(declarations, /(?:^|;)\s*(?:-(?:webkit|moz)-)?(?:transform|perspective|(?:backdrop-)?filter|animation(?:-[\w-]+)?)\s*:\s*(?!none\b)\S/i);
        }
    }
});

test('release version references agree and the Deep change stays in the handoff', () => {
    const version = lib.VERSION.replaceAll('.', '\\.');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, lib.VERSION);
    assert.match(read('README.md'), new RegExp(`^# Cadence v${version}$`, 'm'));
    assert.ok(read('AGENTS.md').includes(`version **${lib.VERSION}**`));
    assert.match(read('AGENTS.md'), /sticky per-chat toggle \(#65\)/);
});
