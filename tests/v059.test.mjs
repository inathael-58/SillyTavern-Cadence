import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CORE_PROMPT } from '../prompts.js';
import { buildOppositionPrompts } from '../preflight.js';
import {
    VERSION,
    resolveEffectiveConfig,
    composeZoneA,
} from '../lib.js';

test('v0.5.9 CORE_PROMPT includes lean Natural NPC Naming and Fresh Sensory Details with zero U+2014', () => {
    assert.ok(CORE_PROMPT.includes('Natural NPC Naming:'), 'CORE_PROMPT must include Natural NPC Naming');
    assert.ok(CORE_PROMPT.includes('plain, tasteful, culturally natural names'), 'Natural NPC Naming must steer toward plain, tasteful names');
    assert.ok(CORE_PROMPT.includes('never alter names already established in the card, Lorebook, or chat'), 'Natural NPC Naming must preserve established card/Lorebook names');
    assert.ok(CORE_PROMPT.includes('Fresh Sensory Details (No Stock AI Clichés):'), 'CORE_PROMPT must include Fresh Sensory Details (No Stock AI Clichés)');
    assert.ok(CORE_PROMPT.includes('ozone scent'), 'Fresh Sensory Details must call out top LLM stock tells');
    assert.equal(CORE_PROMPT.includes('\u2014'), false, 'CORE_PROMPT must contain zero U+2014 em-dashes');
    assert.equal(/\bexplicit\b/i.test(CORE_PROMPT), false, 'CORE_PROMPT must contain zero "explicit" word');
});

test('v0.5.9 composeZoneA includes both rules and stays byte-for-byte identical across repeated calls', () => {
    const resolved = resolveEffectiveConfig({
        global: { writingStyle: 'novel', rawLanguage: 'card' },
        modelName: 'claude-opus-5.5',
    });
    const opts = {
        grounding: { theme_tone: 'Court intrigue', period_era: 'Late dynasty', setting: 'Capital', logic_boundaries: 'Low magic' },
        thinkingHygiene: true,
    };

    const first = composeZoneA(resolved, opts);
    const second = composeZoneA(resolved, opts);
    assert.equal(first, second, 'Zone A must remain byte-for-byte identical for Prompt Cache and Impersonate turns');
    assert.ok(first.includes('Natural NPC Naming:'));
    assert.ok(first.includes('Fresh Sensory Details (No Stock AI Clichés):'));
});

test('v0.5.9 buildOppositionPrompts includes natural naming rule and contains zero U+2014 em-dashes', () => {
    for (const depth of ['surface', 'active', 'hidden']) {
        const { system, user } = buildOppositionPrompts({
            kind: 'faction',
            depth,
            grounding: { theme_tone: 'Dark fantasy', period_era: 'Medieval', setting: 'Port city' },
            charName: 'Elysia',
        });
        assert.ok(system.includes('avoid overused LLM stock names'), `depth=${depth}: system prompt must include natural naming rule`);
        assert.ok(system.includes('never rename characters already established in the card or Lorebook'), `depth=${depth}: system prompt must preserve established names`);
        assert.equal(system.includes('\u2014'), false, `depth=${depth}: system prompt must contain zero U+2014 em-dashes`);
        assert.equal(user.includes('\u2014'), false, `depth=${depth}: user prompt must contain zero U+2014 em-dashes`);
    }
});

test('v0.5.9 release parity check (manifest.json, package.json, lib.js)', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.5.9');
    assert.equal(manifest.version, '0.5.9');
    assert.equal(pkg.version, '0.5.9');
});
