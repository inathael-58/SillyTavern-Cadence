import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    VERSION,
    applyCadenceToPromptMessages,
    composeZoneA,
    composeZoneC,
    resolveAdaptiveReasoning,
    resolveEffectiveConfig,
} from '../lib.js';
import {
    ANTI_CLINICAL_GUARD,
    CORE_PROMPT,
    DEEP_SCENE_CRAFT_PROMPT,
    MODEL_ADAPTERS,
    MODEL_VARIANT_ADAPTERS,
    SENTINEL_A,
    SENTINEL_C,
    THINKING_HYGIENE_PROMPT,
    UNIVERSAL_PRESET_FILENAME,
    UNIVERSAL_PRESET_NAME,
} from '../prompts.js';

const gemini = MODEL_ADAPTERS.gemini;
const helium = MODEL_VARIANT_ADAPTERS['gemini:helium'];
const baseGeminiModels = ['gemini-4-carbon', 'gemini-4-neon', 'gemini-3.6-pro'];
const hygienePattern = /\u2014|\bexplicit\b/iu;
const resolve = modelName => resolveEffectiveConfig({ modelName });

test('base Gemini calibrates quiet moments and commits to emotional stakes in both zones', () => {
    assert.match(gemini.zoneA, /Match emotional intensity to the scene's true stakes: stay natural in quiet moments, but commit fully with raw conviction, blunt honesty, or sharp pushback/);
    assert.match(gemini.zoneA, /instead of smoothing reactions into polite restraint/);
    assert.equal(gemini.zoneCGate, "Commit fully to the scene's emotional stakes without polite softening; one concrete outcome; steady persona separation.");

    for (const modelName of baseGeminiModels) {
        const resolved = resolve(modelName);
        assert.ok(composeZoneA(resolved).includes(gemini.zoneA), modelName);
        assert.ok(composeZoneC(resolved).includes(gemini.zoneCGate), modelName);
    }
});

test('Helium keeps its own adapter in both zones while receiving the shared reasoning compass', () => {
    const resolved = resolve('google/gemini-4-helium');
    const zoneA = composeZoneA(resolved);
    const zoneC = composeZoneC(resolved);
    assert.match(helium.zoneA, /Give every scene full narrative weight vertically.*strictly stopping at \{\{user\}\}'s handoff/);
    assert.equal(helium.zoneCGate, 'Let character emotion, voice, and sensory texture breathe fully before handoff; one concrete outcome; steady persona separation.');
    assert.ok(zoneA.includes(helium.zoneA));
    assert.ok(zoneC.includes(helium.zoneCGate));
    assert.ok(zoneA.includes(THINKING_HYGIENE_PROMPT));
    assert.ok(!zoneA.includes(gemini.zoneA.split('\n')[1]));
    assert.ok(!zoneC.includes(gemini.zoneCGate));
});

test('Thinking Hygiene appends the motive compass and preserves the one-pass checks', () => {
    assert.match(THINKING_HYGIENE_PROMPT, /100% in terse English fragments \(bullet notes only, one pass, first decision stands\)/);
    assert.match(THINKING_HYGIENE_PROMPT, /Verify epistemic boundary \(saw\/heard vs\. unvoiced thought\) and hand\/body state before drafting\./);
    assert.equal(THINKING_HYGIENE_PROMPT.split('\n').at(-1),
        "- Reason from each active character's ego, devotion, bias, and blind spots rather than what is fair, polite, or helpful; reject the safest cooperative impulse if their true motive pushes harder.");

    for (const modelName of ['claude-sonnet-4', 'gpt-5', 'glm-5']) {
        const resolved = resolve(modelName);
        assert.ok(composeZoneA(resolved).includes(THINKING_HYGIENE_PROMPT), modelName);
        assert.ok(!composeZoneA(resolved, { thinkingHygiene: false }).includes(THINKING_HYGIENE_PROMPT), modelName);
    }
});

test('Trope Radar preserves the cue weight and allows pushback within character and player boundaries', () => {
    assert.match(CORE_PROMPT, /Trope Radar \(CRAFT \/ EARN \/ SUBVERT\):.*commit to its emotional weight.*CRAFT always beats SUBVERT/);
    assert.match(CORE_PROMPT, /never deflate a setup \{\{user\}\} pitched, though a character may fiercely reject \{\{user\}\}'s premise or sacrifice in-character when their own conviction collides with it/);
    assert.match(CORE_PROMPT, /SUBVERT only when the narration itself drifts into unprompted cliche/);
    assert.match(CORE_PROMPT, /Tone Lock:.*lock onto the story's active tone/);
    assert.match(CORE_PROMPT, /Card Truth:.*character's actual temperament, priorities, blind spots, and relationship standing/);
    assert.match(CORE_PROMPT, /Hard handoff boundary: I never write dialogue, decisions, actions, or internal thoughts for \{\{user\}\}/);
});

test('Deep craft stays concise and English-only while the Zone C guard counters hedging', () => {
    assert.match(DEEP_SCENE_CRAFT_PROMPT, /shift leverage \(test, withhold, bargain, press\) or cut through with raw conviction \(refuse, defy, challenge \{\{user\}\}'s premise, or voice an unguarded truth\)/);
    assert.match(DEEP_SCENE_CRAFT_PROMPT, /Hand off when the response or counter belongs to \{\{user\}\}\.$/);
    assert.match(DEEP_SCENE_CRAFT_PROMPT, /^[\x20-\x7e\n]+$/u);
    assert.ok(DEEP_SCENE_CRAFT_PROMPT.trim().split(/\s+/).length <= 95);
    assert.match(ANTI_CLINICAL_GUARD, /raw human emotion, bold in-character conviction, Thai literary craft, and live physical action, never clinical analysis, polite hedging, or neat explanations/);
});

test('composed turns preserve the Zone A cache and keep Deep craft gated in Zone C', () => {
    const turns = [
        { beatMode: 'auto', lastUserMessage: 'Did you keep your promise?' },
        { beatMode: 'hold', lastUserMessage: 'I set the letter on the table.', deepThinkOneShot: true },
        { beatMode: 'hold', lastUserMessage: 'I set the letter on the table.', deepThinkOneShot: true, forceIntimateRetry: true },
        { beatMode: 'hold', lastUserMessage: 'I turn toward the door.', deepThinkOneShot: true, isImpersonate: true },
    ];

    for (const [modelName, variant] of [['gemini-4-carbon', null], ['gemini-4-helium', 'helium']]) {
        const resolved = resolve(modelName);
        const cachedZoneA = composeZoneA(resolved);
        const zoneCTurns = new Set();
        for (const turn of turns) {
            const { lastUserMessage, isImpersonate = false, beatMode } = turn;
            const reasoning = resolveAdaptiveReasoning({ family: 'gemini', variant, ...turn });
            const zoneC = composeZoneC(resolved, { beatMode, isImpersonate, thinkingHygiene: true, ...reasoning });
            const messages = [
                { role: 'system', content: SENTINEL_A },
                { role: 'user', content: lastUserMessage },
                { role: 'system', content: SENTINEL_C },
            ];
            assert.ok(applyCadenceToPromptMessages(messages, { zoneA: composeZoneA(resolved), zoneC }).applied);
            assert.equal(messages[0].content, cachedZoneA);
            assert.equal(messages[1].content, lastUserMessage);
            assert.equal(messages[2].content, zoneC);
            assert.ok(!cachedZoneA.includes(DEEP_SCENE_CRAFT_PROMPT));
            const normalReply = !isImpersonate && !turn.forceIntimateRetry;
            assert.equal(zoneC.includes(DEEP_SCENE_CRAFT_PROMPT), normalReply && Boolean(turn.deepThinkOneShot));
            assert.equal(zoneC.includes(ANTI_CLINICAL_GUARD), normalReply);
            assert.doesNotMatch(cachedZoneA, hygienePattern, modelName);
            assert.doesNotMatch(zoneC, hygienePattern, modelName);
            zoneCTurns.add(zoneC);
        }
        assert.equal(zoneCTurns.size, turns.length, modelName);
    }
});

test('modified templates obey prompt hygiene', () => {
    const prompts = {
        CORE_PROMPT, THINKING_HYGIENE_PROMPT, DEEP_SCENE_CRAFT_PROMPT, ANTI_CLINICAL_GUARD,
        geminiZoneA: gemini.zoneA, geminiZoneCGate: gemini.zoneCGate,
    };
    for (const [name, prompt] of Object.entries(prompts)) {
        assert.doesNotMatch(prompt, hygienePattern, name);
    }
});

test('v0.5.29 release metadata agrees and the Universal preset stays at v0.4', () => {
    const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.equal(VERSION, '0.5.29');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, VERSION);
    assert.equal(read('README.md').split('\n', 1)[0], `# Cadence v${VERSION}`);
    const handoff = read('AGENTS.md');
    assert.ok(handoff.includes(`version **${VERSION}**`));
    assert.ok(handoff.includes(`version: "${VERSION}"`));
    assert.match(handoff, /## Latest changes \(newest first\)\n\n- [^\n]*\(#80\) \(0\.5\.29\)\./);
    assert.equal(UNIVERSAL_PRESET_NAME, 'Cadence v0.4');
    assert.equal(UNIVERSAL_PRESET_FILENAME, 'Cadence v0.4.json');
});
