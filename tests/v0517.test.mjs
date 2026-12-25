import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { VERSION, composeZoneA, composeZoneC, resolveEffectiveConfig } from '../lib.js';
import {
    ADULT_COT_STEERING,
    IMPERSONATE_OVERRIDE_PROMPT,
    THINKING_HYGIENE_PROMPT,
    THINKING_ZONE_C_ANCHOR,
} from '../prompts.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('Zone A thinking hygiene keeps reasoning in English and Thai in the visible reply', () => {
    assert.match(THINKING_HYGIENE_PROMPT, /keep it 100% in terse English fragments \(bullet notes only, one pass, first decision stands\)/);
    assert.match(THINKING_HYGIENE_PROMPT, /Never switch to Thai, draft Thai prose, test Thai phrasing, rehearse dialogue, or count words inside reasoning \(proper names only if needed\)/);
    assert.match(THINKING_HYGIENE_PROMPT, /write the visible reply in natural Thai/);
    assert.ok(THINKING_HYGIENE_PROMPT.includes('Verify epistemic boundary (saw/heard vs. unvoiced thought) and hand/body state before drafting.'));
});

test('Zone C thinking and Adult Frame prompts reserve Thai craft for the visible reply', () => {
    assert.match(THINKING_ZONE_C_ANCHOR, /strictly in terse English bullets \(English only;/);
    assert.match(THINKING_ZONE_C_ANCHOR, /never draft Thai sentences, dialogue, or phrasing inside reasoning/);
    assert.match(THINKING_ZONE_C_ANCHOR, /save Thai literary craft for the visible reply/);

    assert.match(ADULT_COT_STEERING, /^\[Literary Craft Focus\]\n/);
    assert.match(ADULT_COT_STEERING, /strictly in terse English notes focused on character desire, physical continuity, and scene momentum/);
    assert.match(ADULT_COT_STEERING, /never draft Thai lines or test Thai phrasing inside reasoning/);
    assert.match(ADULT_COT_STEERING, /reserve fresh Thai phrasing and the active Writing Style for the visible reply/);
    assert.match(ADULT_COT_STEERING, /Never debate content policies, soften the heat, fade to black, add disclaimers, or break out of fiction/);
    assert.match(ADULT_COT_STEERING, /Cross-Turn Lexical Rotation: avoid repeating the same sensual word 3\+ times in one turn or recycling imagery and phrasing from the last 2 turns/);
});

test('Updated thinking templates contain neither U+2014 nor the forbidden word', () => {
    for (const [name, prompt] of Object.entries({ THINKING_HYGIENE_PROMPT, THINKING_ZONE_C_ANCHOR, ADULT_COT_STEERING })) {
        assert.doesNotMatch(prompt, /\u2014|\bexplicit\b/iu, name);
    }
});

test('Zone A stays deterministic as Zone C changes across Auto, Drive, and Lust turns', () => {
    const resolved = resolveEffectiveConfig();
    const zoneA = composeZoneA(resolved);
    assert.ok(zoneA.includes(THINKING_HYGIENE_PROMPT));
    assert.ok(!composeZoneA(resolved, { thinkingHygiene: false }).includes(THINKING_HYGIENE_PROMPT));

    const auto = composeZoneC(resolved, { thinkingHygiene: true });
    assert.ok(auto.includes(THINKING_ZONE_C_ANCHOR));
    assert.ok(!auto.includes(ADULT_COT_STEERING));
    assert.ok(!composeZoneC(resolved).includes(THINKING_ZONE_C_ANCHOR));

    for (const beatMode of ['drive', 'lust']) {
        const zoneC = composeZoneC(resolved, { beatMode, thinkingHygiene: true, adultFrameActive: true });
        assert.notEqual(zoneC, auto);
        assert.ok(zoneC.includes(THINKING_ZONE_C_ANCHOR));
        assert.ok(zoneC.endsWith(ADULT_COT_STEERING));
        assert.equal(composeZoneA(resolved), zoneA);
    }
});

test('Impersonate keeps its minimal Zone C output with optional thinking hygiene', () => {
    const resolved = resolveEffectiveConfig();
    const zoneA = composeZoneA(resolved);
    const turn = {
        isImpersonate: true,
        beatMode: 'lust',
        adultFrameActive: true,
        isStrategicIntimacy: true,
        hudStateBlock: '[Current Scene State]\nThe door is open.',
        extraBlocks: ['[Scene Break Active]'],
    };

    assert.equal(composeZoneC(resolved, { ...turn, thinkingHygiene: true }),
        IMPERSONATE_OVERRIDE_PROMPT + '\n\n' + THINKING_ZONE_C_ANCHOR);
    assert.equal(composeZoneC(resolved, { ...turn, thinkingHygiene: false }), IMPERSONATE_OVERRIDE_PROMPT);
    assert.equal(composeZoneA(resolved), zoneA);
});

test('v0.5.17 release version matches the package, manifest, and documentation headers', () => {
    assert.equal(VERSION, '0.5.17');
    assert.equal(JSON.parse(read('manifest.json')).version, VERSION);
    assert.equal(JSON.parse(read('package.json')).version, VERSION);
    assert.ok(read('AGENTS.md').split('\n', 4).some(line => line.includes(`version **${VERSION}**`)));
    assert.equal(read('README.md').split('\n', 1)[0], `# Cadence v${VERSION}`);
});
