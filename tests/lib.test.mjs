import test from 'node:test';
import assert from 'node:assert/strict';
import {
    INHERIT,
    TOGGLE_DEFS,
    detectModelProfile,
    resolveEffectiveConfig,
    resolveWorldData,
    beatModeSignal,
    nextBeatModeAfterReply,
    composeZoneA,
    composeZoneC,
    applyCadenceToPromptMessages,
    sanitizeSettings,
    exportConfigBundle,
    importConfigBundle,
} from '../lib.js';
import { SENTINEL_A, SENTINEL_C, PROVIDER_SAMPLING, buildProviderPreset } from '../prompts.js';

test('detectModelProfile handles all 5 families, provider prefixes, and Flash-tier', () => {
    const g = detectModelProfile('google/gemini-3.6-flash');
    assert.equal(g.family, 'gemini');
    assert.equal(g.isFlash, true);
    assert.equal(g.defaultThaiGuard, 'light');

    const gPro = detectModelProfile('gemini-4.0-pro');
    assert.equal(gPro.family, 'gemini');
    assert.equal(gPro.isFlash, false);

    const claude = detectModelProfile('anthropic/claude-opus-5.5');
    assert.equal(claude.family, 'claude');
    assert.equal(claude.isFlash, false);
    assert.equal(claude.defaultThaiGuard, 'light');

    const gpt = detectModelProfile('openai/gpt-5.5-mini');
    assert.equal(gpt.family, 'gpt');
    assert.equal(gpt.isFlash, true);
    assert.equal(gpt.defaultThaiGuard, 'full');

    const ds = detectModelProfile('openrouter/deepseek/deepseek-4.1-flash');
    assert.equal(ds.family, 'deepseek');
    assert.equal(ds.isFlash, true);
    assert.equal(ds.defaultThaiGuard, 'full');

    const glm = detectModelProfile('z-ai/glm-5.2');
    assert.equal(glm.family, 'glm');
    assert.equal(glm.isFlash, false);
    assert.equal(glm.defaultThaiGuard, 'full');

    const unk = detectModelProfile('custom-local-model');
    assert.equal(unk.family, null);
    assert.equal(unk.isFlash, false);
    assert.equal(unk.defaultThaiGuard, 'light');
});

test('3-tier cascade resolves Global -> Bot -> Chat with inherit fallback', () => {
    const res = resolveEffectiveConfig({
        global: { writingStyle: 'card', length: 'novel', modelAdapter: 'auto', thaiGuard: 'auto' },
        bot: { writingStyle: 'inner', resistance: 'prove', length: INHERIT },
        chat: { length: 'full', writingStyle: INHERIT },
        modelName: 'deepseek-4.1-flash',
    });

    assert.equal(res.effective.writingStyle, 'inner');
    assert.equal(res.sources.writingStyle, 'bot');

    assert.equal(res.effective.resistance, 'prove');
    assert.equal(res.sources.resistance, 'bot');

    assert.equal(res.effective.length, 'full');
    assert.equal(res.sources.length, 'chat');

    assert.equal(res.effective.pov, 'card');
    assert.equal(res.sources.pov, 'global');

    assert.equal(res.effective.activeAdapter, 'deepseek');
    assert.equal(res.effective.useFlashPatch, true);
    assert.equal(res.effective.activeThaiGuard, 'full');
});

test('Zone A stays spoiler-free when Opposition depth is hidden', () => {
    const resolved = resolveEffectiveConfig({
        global: { modelAdapter: 'claude', thaiGuard: 'auto', length: 'novel' },
        modelName: 'claude-opus-5.5',
    });

    const zoneA = composeZoneA(resolved, {
        grounding: {
            theme_tone: 'Gothic mystery',
            period_era: 'Late Victorian',
            setting: 'Foggy clocktower manor',
            logic_boundaries: 'No overt spellcasting',
        },
        opposition: {
            kind: 'person',
            depth: 'hidden',
            zone_a_text: 'An uneasy stillness lingers behind locked upstairs doors.',
            ouroboros_seed_en: 'SECRET: Lord Vance is the killer planning to poison the tea.',
        },
        thinkingHygiene: true,
    });

    assert.ok(zoneA.includes('# Narrative Core'));
    assert.ok(zoneA.includes('# Thinking Language & Hygiene'));
    assert.ok(zoneA.includes('# Model Craft Calibration (Claude)'));
    assert.ok(zoneA.includes('# Thai Prose Guard (Light)'));
    assert.ok(zoneA.includes('Foggy clocktower manor'));
    assert.ok(zoneA.includes('# Underlying Atmosphere'));
    assert.ok(!zoneA.includes('Lord Vance'), 'Hidden Ouroboros seed must NEVER leak into Zone A');
});

test('Zone C includes Beat Mode directive, 1-line adapter gate, Flash gate, and length anti-hijack reminder', () => {
    const resolved = resolveEffectiveConfig({
        global: { modelAdapter: 'auto', length: 'novel' },
        modelName: 'gemini-3.6-flash',
    });

    const zoneCAuto = composeZoneC(resolved, { beatMode: 'auto' });
    assert.ok(!zoneCAuto.includes('[Scene Director:'));
    assert.ok(zoneCAuto.includes('Keep energy grounded'));
    assert.ok(zoneCAuto.includes('Press demands once'));
    assert.ok(zoneCAuto.includes('never write for {{user}}'));

    const zoneCHold = composeZoneC(resolved, { beatMode: 'hold' });
    assert.ok(zoneCHold.includes('[Scene Director: Hold Beat]'));
});

test('applyCadenceToPromptMessages performs Safe Auto-Yield when no sentinel is present', () => {
    const foreignMessages = [
        { role: 'system', content: 'Some third-party preset prompt' },
        { role: 'user', content: 'สวัสดี' },
    ];
    const snapshot = JSON.stringify(foreignMessages);

    const res = applyCadenceToPromptMessages(foreignMessages, { zoneA: 'ZONE A', zoneC: 'ZONE C' });
    assert.equal(res.applied, false);
    assert.equal(res.yielded, true);
    assert.equal(res.reason, 'no_sentinel');
    assert.equal(JSON.stringify(foreignMessages), snapshot, 'Foreign preset messages must remain untouched');
});

test('applyCadenceToPromptMessages replaces sentinels and removes empty Zone C message cleanly', () => {
    const msgs = [
        { role: 'system', content: SENTINEL_A },
        { role: 'user', content: 'เดินเข้าไปในห้อง' },
        { role: 'system', content: SENTINEL_C },
    ];

    const res = applyCadenceToPromptMessages(msgs, { zoneA: 'CORE_CONTENT', zoneC: '' });
    assert.equal(res.applied, true);
    assert.equal(res.replacedA, 1);
    assert.equal(res.replacedC, 1);
    assert.equal(res.removedEmptyC, 1);
    assert.equal(msgs.length, 2, 'Empty Zone C message should be spliced out');
    assert.equal(msgs[0].content, 'CORE_CONTENT');
    assert.equal(msgs[1].content, 'เดินเข้าไปในห้อง');
});

test('Beat Mode signals and one-shot Ready bounce back to Auto after reply', () => {
    assert.deepEqual(beatModeSignal('hold'), {
        mode: 'hold',
        pauseBeats: true,
        preferFireBeat: false,
        blockDisruptiveBeats: false,
        pauseAntiRut: false,
        oneShot: false,
    });
    assert.equal(beatModeSignal('ready').preferFireBeat, true);
    assert.equal(beatModeSignal('ready').oneShot, true);
    assert.equal(beatModeSignal('drive').blockDisruptiveBeats, true);
    assert.equal(beatModeSignal('lust').blockDisruptiveBeats, true);
    assert.equal(beatModeSignal('lust').pauseAntiRut, true);

    assert.equal(nextBeatModeAfterReply('ready'), 'auto');
    assert.equal(nextBeatModeAfterReply('hold'), 'hold');
    assert.equal(nextBeatModeAfterReply('drive'), 'drive');
    assert.equal(nextBeatModeAfterReply('lust'), 'lust');
});

test('All toggle option labels stay <= 18 chars for iOS WebKit <select> safety', () => {
    for (const def of TOGGLE_DEFS) {
        for (const opt of def.options) {
            assert.ok(opt.label.length <= 18, `Option "${opt.label}" in ${def.key} exceeds 18 chars`);
        }
    }
});

test('resolveWorldData merges chat overrides cleanly over bot grounding', () => {
    const bot = {
        grounding: { theme_tone: 'Dark fantasy', period_era: 'Medieval', setting: 'Castle', logic_boundaries: 'Low magic' },
        opposition: { kind: 'faction', depth: 'active', zone_a_text: 'Guild tax collectors', ouroboros_seed_en: 'Hidden cult' },
    };
    const chat = {
        grounding: { theme_tone: '', period_era: '', setting: 'Border tavern', logic_boundaries: '' },
        opposition: null,
    };
    const merged = resolveWorldData(bot, chat);
    assert.equal(merged.grounding.theme_tone, 'Dark fantasy');
    assert.equal(merged.grounding.setting, 'Border tavern');
    assert.equal(merged.opposition.zone_a_text, 'Guild tax collectors');
});

test('Export/import bundle round-trips and sanitizes settings', () => {
    const orig = sanitizeSettings({ enabled: true, launcherSize: 52, global: { length: 'full' } });
    const bundle = exportConfigBundle(orig);
    const restored = importConfigBundle(JSON.stringify(bundle));
    assert.equal(restored.launcherSize, 52);
    assert.equal(restored.global.length, 'full');
});

test('buildProviderPreset generates valid sampling presets for all 6 profiles', () => {
    for (const id of Object.keys(PROVIDER_SAMPLING)) {
        const p = buildProviderPreset(id);
        assert.equal(p.squash_system_messages, false);
        assert.ok(p.openai_max_tokens >= 4096, `${id} max_tokens must stay >= 4096`);
        assert.ok(p.prompts.some(x => x.content === SENTINEL_A));
        assert.ok(p.prompts.some(x => x.content === SENTINEL_C));
    }
});
