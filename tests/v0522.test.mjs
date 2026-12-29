import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BEAT_MODES,
    applyCadenceToPromptMessages,
    applyModelSamplingToSettings,
    composeZoneA,
    composeZoneC,
    resolveAdaptiveReasoning,
    resolveEffectiveConfig,
} from '../lib.js';
import {
    ADULT_COT_STEERING,
    ANTI_CLINICAL_GUARD,
    BEAT_MODE_PROMPTS,
    CORE_PROMPT,
    DEEP_SCENE_CRAFT_PROMPT,
    MODEL_REASONING_TIERS,
    SENTINEL_A,
    SENTINEL_C,
    buildAdultHandshakeMessages,
} from '../prompts.js';

const families = ['gemini:helium', 'gemini', 'claude', 'gpt', 'deepseek', 'glm', 'core'];
const modes = BEAT_MODES.map(({ id }) => id);
const uiSource = readFileSync(new URL('../ui.js', import.meta.url), 'utf8');

test('Rhythm preview reads armed Deep and sends it with the guard to Zone C', () => {
    const rhythm = uiSource.match(/function renderRhythmTab\(body, data\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(rhythm, /const deepCraftActive = Boolean\(H\.getDeepThinkNext\?\.\(\)\);/);
    const zoneCOptions = rhythm.match(/const zoneC = composeZoneC\(resolved, \{([\s\S]*?)\}\);/)?.[1] ?? '';
    assert.match(zoneCOptions, /applyAntiClinicalGuard: deepCraftActive \|\| Boolean\(adaptive\?\.applyAntiClinicalGuard\)/);
    assert.match(zoneCOptions, /\bdeepCraftActive,/);
    assert.doesNotMatch(rhythm, /setDeepThinkNext/);
});

test('the Reasoning default option is short and its hint explains the baseline', () => {
    const label = uiSource.match(/<select id="cad_ms_effort"[^>]*><option value="">([^<]*)<\/option>/)?.[1];
    assert.equal(label, 'ตาม Cadence');
    assert.ok(label.length <= 20);
    assert.match(uiSource, /const hintEl = root\.querySelector\('#cad_ms_hint'\);[\s\S]*?hintEl\.textContent = `[^`]*Reasoning ตาม Cadence ใช้ค่าฐาน \$\{reasoningBase\}`;/);
});

test('every family starts at medium in ordinary and intimate scenes', () => {
    for (const key of families) {
        const [family, variant] = key.split(':');
        assert.deepEqual(MODEL_REASONING_TIERS[key], { base: 'medium', intimate: 'medium', deep: 'high' });
        for (const beatMode of ['auto', 'hold', 'drive', 'lust']) {
            const result = resolveAdaptiveReasoning({ family, variant, beatMode });
            assert.equal(result.effort, 'medium', `${key}/${beatMode}`);
            assert.equal(result.applyAntiClinicalGuard, true);
            assert.equal(result.deepCraftActive, false);
        }
    }
});

test('anti-clinical steering follows the resolved effort, including overrides', () => {
    const resolved = resolveEffectiveConfig();
    const cases = [
        [{}, 'base', 'medium'],
        [{ cardTags: ['Mystery'] }, 'base', 'medium'],
        [{ beatMode: 'lust' }, 'lust_flow', 'medium'],
        [{ beatMode: 'lust', resistance: 'prove' }, 'strategic_lust', 'medium'],
        [{ beatMode: 'lust', resistance: 'prove', activeCastCount: 3 }, 'layered_strategic_lust', 'medium'],
        [{ beatMode: 'drive', resistance: 'prove' }, 'strategic_drive', 'medium'],
        [{ beatMode: 'ready' }, 'turn_complexity', 'high'],
        [{ adaptiveEnabled: false }, 'adaptive_off', 'medium'],
        ...['off', 'keep', 'minimal', 'low', 'medium', 'high'].map(effort => [
            { userOverrideEffort: effort }, 'user_override', effort,
        ]),
    ];
    for (const [opts, reason, effort] of cases) {
        const result = resolveAdaptiveReasoning(opts);
        const hasGuard = effort === 'medium' || effort === 'high';
        assert.equal(result.reason, reason);
        assert.equal(result.effort, effort);
        assert.equal(result.applyAntiClinicalGuard, hasGuard);
        const zoneC = composeZoneC(resolved, { beatMode: opts.beatMode, ...result });
        assert.equal(zoneC.includes(ANTI_CLINICAL_GUARD), hasGuard);
        assert.ok(!zoneC.includes(DEEP_SCENE_CRAFT_PROMPT));
    }
});

test('OOC retry wins over armed Deep and high overrides for every family', () => {
    for (const key of families) {
        const [family, variant] = key.split(':');
        const result = resolveAdaptiveReasoning({
            family,
            variant,
            beatMode: 'lust',
            forceIntimateRetry: true,
            deepThinkOneShot: true,
            userOverrideEffort: 'high',
        });
        assert.equal(result.reason, 'ooc_retry');
        assert.equal(result.effort, family === 'gemini' ? 'minimal' : 'low');
        assert.equal(result.applyAntiClinicalGuard, false);
        assert.equal(result.deepCraftActive, false);
    }
});

test('armed Deep sends high effort and Zone C craft across every family and beat', () => {
    for (const key of families) {
        const [family, variant] = key.split(':');
        const resolved = resolveEffectiveConfig({ modelName: `${family}-test${variant ? '-' + variant : ''}` });
        const cachedZoneA = composeZoneA(resolved);
        assert.ok(!cachedZoneA.includes(DEEP_SCENE_CRAFT_PROMPT));

        for (const beatMode of modes) {
            const opts = { family, variant, beatMode };
            const deep = resolveAdaptiveReasoning({ ...opts, deepThinkOneShot: true, adaptiveEnabled: false, userOverrideEffort: 'low' });
            assert.equal(deep.effort, 'high');
            assert.equal(deep.applyAntiClinicalGuard, true);
            assert.equal(deep.deepCraftActive, true);

            const zoneC = composeZoneC(resolved, { beatMode, ...deep });
            const messages = [
                { role: 'system', content: SENTINEL_A },
                { role: 'user', content: 'Did you keep your promise?' },
                { role: 'system', content: SENTINEL_C },
            ];
            assert.equal(applyCadenceToPromptMessages(messages, { zoneA: composeZoneA(resolved), zoneC }).applied, true);
            assert.equal(messages[0].content, cachedZoneA);
            assert.ok(messages[2].content.includes(DEEP_SCENE_CRAFT_PROMPT));

            const payload = {};
            applyModelSamplingToSettings(payload, { family, variant, effortOverride: deep.effort });
            assert.equal(payload.reasoning_effort, 'high');

            const impersonate = composeZoneC(resolved, { beatMode, ...deep, isImpersonate: true });
            assert.ok(!impersonate.includes(DEEP_SCENE_CRAFT_PROMPT));
            const unarmed = resolveAdaptiveReasoning(opts);
            assert.ok(!composeZoneC(resolved, { beatMode, ...unarmed }).includes(DEEP_SCENE_CRAFT_PROMPT));
        }
    }
});

test('prompt wording grounds initiative, emotional stakes, and Deep craft without hygiene regressions', () => {
    const zoneA = composeZoneA(resolveEffectiveConfig());
    assert.match(zoneA, /In-World Moral & Power Fidelity:.*rank, chain of command, leverage/);
    assert.match(zoneA, /Proactive Initiative:.*pursue their own agendas.*give orders.*initiate physical or verbal moves/);
    assert.match(zoneA, /\{\{user\}\} must react or counter/);

    const lust = BEAT_MODE_PROMPTS.lust;
    assert.match(lust, /relationship stakes: yearning, possessiveness, vulnerability, unequal power/);
    assert.match(lust, /Stay on-screen with concrete physical sensation/);
    assert.match(ADULT_COT_STEERING, /emotional undercurrent and relationship stakes/);
    for (const prompt of [lust, ADULT_COT_STEERING]) {
        assert.match(prompt, /fade to black/);
        assert.match(prompt, /Cross-Turn Lexical Rotation/);
    }

    assert.match(DEEP_SCENE_CRAFT_PROMPT, /^\[Deep Scene Craft\]\n/);
    assert.match(DEEP_SCENE_CRAFT_PROMPT, /spoken words, hidden agenda or leverage, and involuntary physical tells/);
    assert.match(DEEP_SCENE_CRAFT_PROMPT, /Earned callback:.*from earlier turns or lore/);
    assert.match(DEEP_SCENE_CRAFT_PROMPT, /Sharp character move:.*true to the character/);

    const handshake = buildAdultHandshakeMessages();
    assert.deepEqual(handshake.map(({ role }) => role), ['assistant', 'user']);
    const intimatePrompts = [lust, ADULT_COT_STEERING, ...handshake.map(({ content }) => content)];
    for (const prompt of intimatePrompts) {
        assert.match(prompt, /fictional adults/);
        assert.doesNotMatch(prompt, /\b(?:consensual|mutual)\b/i);
    }
    for (const prompt of [CORE_PROMPT, DEEP_SCENE_CRAFT_PROMPT, ...intimatePrompts]) {
        assert.doesNotMatch(prompt, /\u2014|\bexplicit\b|ควย|หี|เย็ด/i);
    }
});
