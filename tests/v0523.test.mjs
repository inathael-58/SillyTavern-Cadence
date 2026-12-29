import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    VERSION,
    applyCadenceToPromptMessages,
    composeImpersonateZoneC,
    composeZoneA,
    composeZoneC,
    resolveEffectiveConfig,
    resolveEffectiveHud,
} from '../lib.js';
import {
    buildHudZoneCReminder,
    foldChatHudState,
    formatCurrentSceneState,
    resolveHudSchema,
} from '../hud.js';
import { SENTINEL_A, SENTINEL_C } from '../prompts.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const builtinEngine = { detected: true, reason: 'TavernHelper / MVU' };
const CUE_PATTERN = /Append <cad_cue>\.\.\.<\/cad_cue> as the very last block .* \(4 lines in the story's language: A\|Move\|Subtext x3, W\|Event\|Subtext x1\)\./;

test('buildHudZoneCReminder enforces the full gating matrix and compact zero-em-dash formatting', () => {
    // Inactive / empty schemas emit nothing
    for (const inactive of [
        null,
        undefined,
        {},
        resolveHudSchema({ bundle: 'off' }),
        { enabled: true, keys: [], cueEnabled: false },
    ]) {
        assert.equal(buildHudZoneCReminder(inactive), '');
    }

    // Status HUD only (scene, romance, rpg, custom without cad_cue)
    for (const schema of [
        resolveHudSchema({ bundle: 'scene' }),
        resolveHudSchema({ bundle: 'romance' }),
        resolveHudSchema({ bundle: 'rpg' }),
        resolveHudSchema({ bundle: 'custom', customModules: { scene: true, vibe: true, rpg: false, cad_cue: false } }),
    ]) {
        const reminder = buildHudZoneCReminder(schema);
        assert.match(reminder, /^\[Output Format\]\n/);
        assert.match(reminder, /<hud>\.\.\.<\/hud>/);
        assert.match(reminder, /never output bare key: value lines/i);
        assert.doesNotMatch(reminder, /<cad_cue>|A\|Move\|Subtext|W\|Event\|Subtext|\u2014/u);
    }

    // Scene Cue only (zero <hud> text)
    const cueOnly = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: false, vibe: false, rpg: false, custom: false, cad_cue: true },
    });
    const cueOnlyReminder = buildHudZoneCReminder(cueOnly);
    assert.match(cueOnlyReminder, /^\[Output Format\]\n/);
    assert.match(cueOnlyReminder, /after any trailing blocks/);
    assert.match(cueOnlyReminder, CUE_PATTERN);
    assert.doesNotMatch(cueOnlyReminder, /hud|\[Current Scene State\]|\u2014/iu);

    // Status HUD + Scene Cue (both rules, explicit ordering, compact length)
    const statusAndCue = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, rpg: false, cad_cue: true },
    });
    const bothReminder = buildHudZoneCReminder(statusAndCue);
    assert.match(bothReminder, /^\[Output Format\]\n/);
    assert.match(bothReminder, /<hud>\.\.\.<\/hud>/);
    assert.match(bothReminder, /never output bare key: value lines/i);
    assert.match(bothReminder, /after <hud> and any trailing blocks/);
    assert.match(bothReminder, CUE_PATTERN);
    assert.doesNotMatch(bothReminder, /\u2014/u);
    assert.equal(bothReminder.split('\n').length, 3);
    assert.ok(bothReminder.length <= 300, `Expected compact reminder <= 300 chars, got ${bothReminder.length}`);
});

test('composeZoneC appends reminder at the tail, preserves Zone A cache, and sits after @D1 lorebooks', () => {
    const resolved = resolveEffectiveConfig({ modelName: 'gemini-4-carbon' });
    const statusAndCue = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, cad_cue: true },
    });
    const cueOnly = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: false, cad_cue: true },
    });

    // Backward compatibility: default hudSchema = null omits [Output Format]
    const defaultZoneC = composeZoneC(resolved);
    assert.doesNotMatch(defaultZoneC, /\[Output Format\]|<cad_cue>/);

    const turn1Folded = foldChatHudState([], statusAndCue);
    const turn70Folded = foldChatHudState([{ is_user: false, mes: '<hud>\nloc: ห้องสมุด\nnote: ฝนตก\n</hud>' }], statusAndCue);
    assert.equal(turn1Folded.hasData, false);
    assert.equal(turn70Folded.hasData, true);

    const extra = '[Anti-Rut]\nVary your closing beat.';
    for (const [label, schema, folded] of [
        ['turn1-status+cue', statusAndCue, turn1Folded],
        ['turn70-status+cue', statusAndCue, turn70Folded],
        ['cue-only', cueOnly, foldChatHudState([], cueOnly)],
    ]) {
        const hudStateBlock = formatCurrentSceneState(folded, schema);
        const zoneC = composeZoneC(resolved, {
            hudStateBlock,
            hudSchema: schema,
            extraBlocks: [extra],
            thinkingHygiene: true,
        });
        const reminder = buildHudZoneCReminder(schema);
        assert.ok(zoneC.endsWith(reminder), `${label}: reminder must sit at tail of Zone C`);
        assert.ok(zoneC.indexOf('[Craft Reminder]') < zoneC.indexOf('[Output Format]'), `${label}: after [Craft Reminder]`);
        assert.ok(zoneC.indexOf(extra) < zoneC.indexOf('[Output Format]'), `${label}: after extraBlocks`);
        if (hudStateBlock) {
            assert.ok(zoneC.indexOf(hudStateBlock) < zoneC.indexOf('[Output Format]'), `${label}: after hudStateBlock`);
        } else {
            assert.doesNotMatch(zoneC, /<\/?hud>|\[Current Scene State\]/i, `${label}: zero <hud> text`);
        }
    }

    // Through applyCadenceToPromptMessages with simulated @D1 lorebook
    const cachedZoneA = composeZoneA(resolved, { hudSchema: statusAndCue });
    assert.doesNotMatch(cachedZoneA, /\[Output Format\]/);
    const turn70ZoneC = composeZoneC(resolved, {
        hudStateBlock: formatCurrentSceneState(turn70Folded, statusAndCue),
        hudSchema: statusAndCue,
        thinkingHygiene: true,
    });
    const messages = [
        { role: 'system', content: SENTINEL_A },
        { role: 'user', content: 'เปิดประตูเข้ามา' },
        { role: 'system', content: '<Their_Thoughts>At the very end of every reply, append thoughts.</Their_Thoughts>' },
        { role: 'system', content: SENTINEL_C },
    ];
    const res = applyCadenceToPromptMessages(messages, { zoneA: cachedZoneA, zoneC: turn70ZoneC });
    assert.equal(res.applied, true);
    assert.equal(messages[0].content, cachedZoneA);
    assert.equal(messages[0].content, composeZoneA(resolved, { hudSchema: statusAndCue }));
    assert.ok(messages[3].content.endsWith(buildHudZoneCReminder(statusAndCue)));
    assert.ok(messages[2].content.includes('<Their_Thoughts>'));
});

test('Auto-Yield suppresses <hud> reminder while preserving <cad_cue> when enabled', () => {
    const resolved = resolveEffectiveConfig({ global: { hudBundle: 'custom' } });
    const baseZoneC = composeZoneC(resolved);
    const chat = [{ is_user: false, mes: '<hud>\nloc: ห้องโถง\n</hud>' }];

    for (const cad_cue of [false, true]) {
        const hud = resolveEffectiveHud({
            resolved,
            settings: { hudCustom: { modules: { scene: true, cad_cue } } },
            builtinEngine,
        });
        assert.equal(hud.autoYielded, true);
        const hudStateBlock = formatCurrentSceneState(foldChatHudState(chat, hud.schema), hud.schema);
        assert.equal(hudStateBlock, '');
        const zoneC = composeZoneC(resolved, { hudStateBlock, hudSchema: hud.schema });
        if (!cad_cue) {
            assert.equal(buildHudZoneCReminder(hud.schema), '');
            assert.equal(zoneC, baseZoneC);
        } else {
            assert.match(zoneC, CUE_PATTERN);
            assert.ok(zoneC.endsWith(buildHudZoneCReminder(hud.schema)));
            assert.doesNotMatch(zoneC, /<\/?hud>|\[Current Scene State\]|\u2014/iu);
        }
    }
});

test('Impersonate suppresses all HUD and Scene Cue reminders, and Full Standby leaves preset untouched', () => {
    const resolved = resolveEffectiveConfig({ global: { hudBundle: 'custom' } });
    const statusAndCue = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, cad_cue: true },
    });
    const hudStateBlock = formatCurrentSceneState(
        foldChatHudState([{ is_user: false, mes: '<hud>\nloc: ระเบียง\n</hud>' }], statusAndCue),
        statusAndCue,
    );

    const impZoneC = composeZoneC(resolved, {
        isImpersonate: true,
        hudStateBlock,
        hudSchema: statusAndCue,
        beatMode: 'lust',
        extraBlocks: ['[Anti-Rut]\nVary closing beat.'],
        thinkingHygiene: false,
    });
    assert.equal(impZoneC, composeImpersonateZoneC({ thinkingHygiene: false }));
    assert.doesNotMatch(impZoneC, /<hud>\.\.\.<\/hud>|<cad_cue>|\[Current Scene State\]|\[Output Format\]/i);

    const nonCadence = [{ role: 'system', content: 'Other preset' }];
    const standby = applyCadenceToPromptMessages(nonCadence, {
        zoneA: composeZoneA(resolved, { hudSchema: statusAndCue }),
        zoneC: composeZoneC(resolved, { hudStateBlock, hudSchema: statusAndCue }),
    });
    assert.equal(standby.yielded, true);
    assert.deepEqual(nonCadence, [{ role: 'system', content: 'Other preset' }]);
});

test('runtime and Rhythm preview wire hudSchema into composeZoneC and release versions match', () => {
    const indexSrc = read('index.js');
    const promptCall = indexSrc.match(/const zoneC = composeZoneC\(resolved, \{\s*beatMode,([\s\S]*?)\}\);/)?.[1] ?? '';
    assert.match(promptCall, /\bhudSchema:\s*hud\.schema,/);

    const uiSrc = read('ui.js');
    const previewCall = uiSrc.match(/const zoneC = composeZoneC\(resolved, \{([\s\S]*?)\}\);/)?.[1] ?? '';
    assert.match(previewCall, /\bhudSchema:\s*hud\.schema,/);

    assert.equal(VERSION, '0.5.23');
    assert.equal(JSON.parse(read('manifest.json')).version, VERSION);
    assert.equal(JSON.parse(read('package.json')).version, VERSION);
    assert.ok(read('AGENTS.md').split('\n', 4).some(line => line.includes(`version **${VERSION}**`)));
    assert.equal(read('README.md').split('\n', 1)[0], `# Cadence v${VERSION}`);
});
