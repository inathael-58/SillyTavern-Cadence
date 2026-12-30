import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { DEFAULTS, BEAT_MODES, EXPAND_LAYOUTS, sanitizeSettings, sanitizeChatMeta, beatModeSignal, nextBeatModeAfterReply } from '../lib.js';
import { applyExpandAppearance, expandBounds, expandGeometry, expandPosition, runExpandAction, syncExpandState,
    visibleTypingBarRect } from '../launcher-expand.js';

test('legacy and fresh settings start Compact, and legacy thin rail keeps its appearance and position', () => {
    const legacy = { launcherShape: 'rail', launcherSize: 28, launcherIconScale: 150,
        launcherPos: { x: 0, y: 0.74, edge: 'left' } };
    for (const input of [undefined, legacy]) {
        const settings = sanitizeSettings(input);
        assert.equal(settings.launcherMode, 'compact');
        assert.equal(settings.expandLayout, 'bar');
        assert.equal(settings.expandScale, 100);
        assert.equal(settings.expandIconSize, 18);
        assert.equal(settings.expandShowLabels, true);
        assert.equal(settings.expandTheme, 'clean');
        assert.equal(settings.expandBlur, 12);
        assert.equal(settings.expandOpacity, 65);
        assert.deepEqual(settings.expandPositions, {});
    }
    const upgraded = sanitizeSettings(legacy);
    for (const key of Object.keys(legacy)) assert.deepEqual(upgraded[key], legacy[key]);
});

test('Expand settings round by their own step, allow 60% and zero blur, and preserve independent positions', () => {
    const expand = sanitizeSettings({
        launcherMode: 'expand', launcherShape: 'rail', expandLayout: 'pad', expandTheme: 'oriental',
        expandScale: '60', expandIconSize: 52, expandBlur: 0, expandOpacity: '74', expandShowLabels: false,
        expandPositions: { bar: { x: -1, y: 2 }, rail: { x: 0, y: 0.21 }, pad: { x: 0.8, y: 0.9 }, fake: {} },
    });
    assert.equal(expand.launcherMode, 'expand');
    assert.equal(expand.launcherShape, 'rail');
    assert.equal(expand.expandScale, 60);
    assert.equal(expand.expandIconSize, 28);
    assert.equal(expand.expandBlur, 0);
    assert.equal(expand.expandOpacity, 74);
    assert.equal(expand.expandShowLabels, false);
    assert.deepEqual(expand.expandPositions, { bar: { x: 0, y: 1 }, rail: { x: 0, y: 0.21 }, pad: { x: 0.8, y: 0.9 } });
    assert.deepEqual(sanitizeSettings(JSON.parse(JSON.stringify(expand))), expand);

    const invalid = sanitizeSettings({ launcherMode: 'bad', expandLayout: '__proto__', expandTheme: 'unknown',
        expandScale: Infinity, expandIconSize: '', expandBlur: false, expandPositions: { rail: { x: NaN, y: 1 } } });
    for (const key of ['launcherMode', 'expandLayout', 'expandTheme', 'expandScale', 'expandIconSize', 'expandBlur']) {
        assert.equal(invalid[key], DEFAULTS[key]);
    }
    assert.deepEqual(invalid.expandPositions, {});
    assert.equal(sanitizeSettings({ expandScale: 63 }).expandScale, 65);
    assert.equal(sanitizeSettings({ expandScale: -1 }).expandScale, 60);
    assert.equal(sanitizeSettings({ expandScale: 140 }).expandScale, 130);
    assert.equal(sanitizeSettings({ expandBlur: '11' }).expandBlur, 12);
});

test('Expand background opacity defaults for invalid values and clamps to 40–100%', () => {
    for (const value of [null, '', false, '65%', Infinity]) {
        assert.equal(sanitizeSettings({ expandOpacity: value }).expandOpacity, 65);
    }
    for (const [value, expected] of [[0, 40], [75.5, 76], [120, 100]]) {
        assert.equal(sanitizeSettings({ expandOpacity: value }).expandOpacity, expected);
    }
});

test('Expand Chat Only defaults on and preserves an explicit opt-out after saving', () => {
    assert.equal(DEFAULTS.expandChatOnly, true);
    for (const expandChatOnly of [undefined, null, '', 'false', 0, {}, true]) {
        assert.equal(sanitizeSettings({ expandChatOnly }).expandChatOnly, true);
    }
    const saved = JSON.stringify(sanitizeSettings({ launcherMode: 'expand', expandChatOnly: false }));
    assert.equal(sanitizeSettings(JSON.parse(saved)).expandChatOnly, false);
});

test('shared Expand appearance writes independent tint and blur properties', () => {
    const grip = {};
    const properties = new Map();
    const panel = {
        dataset: {},
        style: { setProperty: (key, value) => properties.set(key, value) },
        firstElementChild: grip,
        querySelector: () => grip,
    };
    for (const [expandOpacity, expandBlur, filter] of [
        [65, 0, 'none'], [65, 12, 'blur(12px)'], [80, 12, 'blur(12px)'], [80, 20, 'blur(20px)'],
    ]) {
        applyExpandAppearance(panel, sanitizeSettings({ expandOpacity, expandBlur }));
        assert.equal(properties.get('--cad-expand-opacity'), `${expandOpacity}%`);
        assert.equal(properties.get('--cad-expand-filter'), filter);
    }
});

test('Expand overrides Compact idle opacity and leaves backdrop blur on the glass', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /#cad_launcher\.cad-expand\.is-idle:not\(\.cad-dragging\)\s*\{\s*opacity: 1;/);
    assert.match(css, /#cad_expand_preview\s*\{[^}]*opacity: 1;/);
    assert.match(css, /\.cad-expand::before\s*\{[^}]*-webkit-backdrop-filter: var\(--cad-expand-filter, none\);[^}]*\sbackdrop-filter: var\(--cad-expand-filter, none\);/);
});

test('60% preserves 18px icon-only glyphs, and fitting a long axis leaves requested size intact', () => {
    for (const expandLayout of EXPAND_LAYOUTS) {
        const opts = { ...DEFAULTS, expandLayout, expandScale: 60, expandShowLabels: false };
        const size = expandGeometry(opts, 304, 580);
        assert.equal(size.cell, 44 * 0.6);
        assert.equal(size.icon, 18);
        assert.equal(expandGeometry({ ...opts, expandShowLabels: true }, 304, 580).icon, 14);
        const large = { ...opts, expandScale: 130, expandIconSize: 28 };
        const fitted = expandGeometry(large, 304, 240);
        assert.ok(fitted.cell < 58);
        assert.equal(large.expandIconSize, 28);
        assert.equal(expandGeometry(large, 900, 900).icon, 28);
        assert.equal(expandGeometry({ ...large, expandIconSize: 14 }, 304, 240).cell, fitted.cell);
    }
});

test('safe areas, visual viewport offset and composer growth bound the whole panel', () => {
    const viewport = { x: 7, y: 31, w: 390, h: 510 };
    const safe = { left: 24, top: 20, right: 10, bottom: 34 };
    const composer = { top: 450, bottom: 541, left: 12, right: 392, width: 380, height: 91 };
    const area = expandBounds(viewport, safe, composer);
    assert.deepEqual(area, { x: 31, y: 51, w: 356, h: 391 });
    assert.deepEqual(expandPosition('bar', null, area, 207, 33), { left: 105.5, top: 409 });
    assert.deepEqual(expandPosition('rail', null, area, 33, 207), { left: 354, top: 143 });
    assert.deepEqual(expandPosition('pad', null, area, 112, 60), { left: 275, top: 382 });
    const saved = Object.freeze({ x: 0, y: 0.9 });
    assert.deepEqual(expandPosition('rail', saved, area, 33, 207), { left: 31, top: 216.6 });
    const shorter = expandBounds(viewport, safe, { ...composer, top: 200 });
    assert.deepEqual(expandPosition('rail', saved, shorter, 33, 207), { left: 31, top: 51 });
    assert.equal(saved.y, 0.9);
});

test('Expand reserves one gap above the visible Typing Buddy bar and ignores out-of-view or empty bars', () => {
    const viewport = { x: 7, y: 31, w: 390, h: 510 };
    const safe = { left: 24, top: 20, right: 10, bottom: 34 };
    const composer = { top: 450, bottom: 541, left: 12, right: 392, width: 380, height: 91 };
    const bar = { top: 414, bottom: 446, left: 12, right: 392, width: 380, height: 32 };
    const area = expandBounds(viewport, safe, composer);
    const usable = expandBounds(viewport, safe, composer, bar);
    assert.deepEqual(usable, { ...area, h: bar.top - area.y - 8 });
    for (const absent of [undefined, { ...bar, height: 0 }, { ...bar, width: 0 },
        { ...bar, top: 541, bottom: 573 }, { ...bar, top: -1, bottom: 31 },
        { ...bar, left: 397, right: 777 }, { ...bar, left: -373, right: 7 }]) {
        assert.deepEqual(expandBounds(viewport, safe, composer, absent), area);
    }
    const lowBar = { ...bar, top: 460, bottom: 492 };
    assert.deepEqual(expandBounds(viewport, safe, composer, lowBar), area);
});

test('Expand reads the Typing Buddy rect only while the bar is connected and shown', () => {
    const rect = { top: 414, bottom: 446, left: 12, right: 392, width: 380, height: 32 };
    const style = { visibility: 'visible', opacity: '1' };
    let reads = 0;
    const bar = {
        isConnected: true,
        hidden: false,
        ownerDocument: { defaultView: { getComputedStyle: () => style } },
        getBoundingClientRect: () => { reads++; return rect; },
    };
    assert.equal(visibleTypingBarRect(bar), rect);
    assert.equal(visibleTypingBarRect(undefined), undefined);
    assert.equal(visibleTypingBarRect({ ...bar, isConnected: false }), undefined);
    assert.equal(visibleTypingBarRect({ ...bar, hidden: true }), undefined);
    style.visibility = 'hidden';
    assert.equal(visibleTypingBarRect(bar), undefined);
    Object.assign(style, { visibility: 'visible', opacity: '0' });
    assert.equal(visibleTypingBarRect(bar), undefined);
    assert.equal(reads, 1);
});

test('the Typing Buddy limit clamps low positions while preserving higher saved and default positions', () => {
    const area = { x: 8, y: 8, w: 374, h: 480 };
    const usable = { ...area, h: 444 };
    for (const [layout, width, height] of [['bar', 338, 54], ['rail', 54, 338], ['pad', 186, 98]]) {
        const low = Object.freeze({ x: 0.5, y: 1 });
        const high = Object.freeze({ x: 0.5, y: 0.3 });
        const normal = expandPosition(layout, low, area, width, height);
        const avoiding = expandPosition(layout, low, area, width, height, usable);
        assert.deepEqual(avoiding, { ...normal, top: usable.y + usable.h - height });
        assert.deepEqual(expandPosition(layout, high, area, width, height, usable),
            expandPosition(layout, high, area, width, height));
        assert.equal(low.y, 1);
    }
    assert.deepEqual(expandPosition('rail', null, area, 54, 338, usable),
        expandPosition('rail', null, area, 54, 338));
});

test('Expand routes only one action and syncs independent Beat/Deep pressed state per chat', () => {
    const chats = [sanitizeChatMeta({}), sanitizeChatMeta({ beatMode: 'lust' })];
    let active = chats[0];
    const calls = [];
    const controls = {
        setBeatMode: mode => { calls.push(mode); active.beatMode = mode; },
        getDeepThinkNext: () => active.deepThinkNext,
        setDeepThinkNext: deep => { calls.push(deep); active.deepThinkNext = deep; },
        open: () => calls.push('hud'),
        reset: () => calls.push('grip'),
    };
    const pressed = new Map();
    const el = {
        querySelectorAll: () => [...BEAT_MODES.map(m => m.id), 'deep'].map(id => ({
            dataset: { cadAction: id },
            setAttribute: (key, value) => pressed.set(id, value),
        })),
    };
    const selected = () => {
        syncExpandState(el, active.beatMode, active.deepThinkNext);
        return [...pressed].filter(([, value]) => value === 'true').map(([id]) => id);
    };

    for (const action of ['hold', 'deep', 'hud', 'grip', 'unknown']) runExpandAction(action, controls);
    assert.deepEqual(calls, ['hold', true, 'hud', 'grip']);
    assert.deepEqual(selected(), ['hold', 'deep']);
    active.beatMode = nextBeatModeAfterReply(active.beatMode);
    assert.deepEqual(selected(), ['hold', 'deep']);
    active = chats[1];
    assert.deepEqual(selected(), ['lust']);
    runExpandAction('deep', controls);
    runExpandAction('ready', controls);
    assert.deepEqual(selected(), ['ready', 'deep']);
    active.beatMode = nextBeatModeAfterReply(active.beatMode);
    assert.deepEqual(selected(), ['auto', 'deep']);
    runExpandAction('deep', controls);
    assert.deepEqual(selected(), ['auto']);
    assert.equal(chats[0].beatMode, 'hold');
    assert.equal(chats[0].deepThinkNext, true);
});

const indexSource = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const replyHandlers = ['setBeatMode', 'onMessageReceived'].map(name =>
    indexSource.match(new RegExp(`^function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^\\}`, 'm'))?.[0],
);

function receiveReply({ mode = 'hold', applied = true, impersonate = false, type = 'normal', message = { mes: 'ประตูเปิดออก' } } = {}) {
    assert.ok(replyHandlers.every(Boolean), 'expected the runtime Beat and reply handlers');
    const chat = sanitizeChatMeta({ beatMode: mode, deepThinkNext: true });
    const observations = { saved: [], launcher: [], ui: [] };
    const observe = key => () => observations[key].push({ beatMode: chat.beatMode, deepThinkNext: chat.deepThinkNext });
    const context = {
        BEAT_MODES, beatModeSignal, nextBeatModeAfterReply,
        genQuiet: false, lastTurnApplied: applied, lastTurnWasImpersonate: impersonate,
        isGenerating: true, liveStreamRaw: 'stream', diagnostics: null,
        isCadenceActiveOnPreset: () => true,
        ensureChatMaskObserver() {}, scheduleFinalHudMask() {},
        ctx: () => ({ chat: [message] }),
        getChatMeta: () => chat, getBeatMode: () => chat.beatMode, hasChat: () => true,
        getSettings: () => ({ enabled: true, oocGuard: false }),
        saveChatMeta: observe('saved'), updateLauncher: observe('launcher'), refreshUI: observe('ui'),
        type,
    };
    runInNewContext(replyHandlers.join('\n') + '\nonMessageReceived(0, type);', context);
    return { chat, observations };
}

test('a qualifying reply preserves Deep and only saves metadata when Ready returns to Auto', () => {
    for (const mode of ['auto', 'hold', 'drive', 'lust', 'ready']) {
        const { chat, observations } = receiveReply({ mode });
        const wasReady = mode === 'ready';
        const state = { beatMode: wasReady ? 'auto' : mode, deepThinkNext: true };
        assert.equal(chat.deepThinkNext, true, mode);
        assert.equal(chat.beatMode, state.beatMode, mode);
        assert.deepEqual(observations.saved, wasReady ? [state] : [], mode);
        assert.deepEqual(observations.launcher, wasReady ? [state] : [], mode);
        assert.deepEqual(observations.ui.at(-1), state, mode);
        if (!wasReady) assert.equal(observations.ui.length, 1, mode);
    }
});

test('unapplied turns, quiet or impersonate replies, and empty or non-bot messages leave Deep armed', () => {
    const cases = [
        { applied: false }, { type: 'quiet' }, { type: 'impersonate' }, { impersonate: true },
        { message: { mes: ' ' } }, { message: { mes: 'ผู้เล่น', is_user: true } },
        { message: { mes: 'ระบบ', is_system: true } },
    ];
    for (const options of cases) {
        const { chat, observations } = receiveReply(options);
        assert.equal(chat.deepThinkNext, true, JSON.stringify(options));
        assert.equal(chat.beatMode, 'hold');
        assert.deepEqual(observations.saved, []);
        assert.deepEqual(observations.launcher, []);
    }
});
