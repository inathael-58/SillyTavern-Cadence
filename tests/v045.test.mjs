import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../lib.js';
import { isGeminiConnectionProfile, buildBackgroundRequestOverride } from '../ai.js';
import { buildPreflightPrompts, buildOppositionPrompts } from '../preflight.js';

test('v0.4.5 Gemini profile detection and safe background request overrides', () => {
    assert.equal(isGeminiConnectionProfile({ api: 'makersuite' }), true);
    assert.equal(isGeminiConnectionProfile({ api: 'vertexai' }), true);
    assert.equal(isGeminiConnectionProfile({ api: 'openrouter', model: 'google/gemini-4-helium' }), true);
    assert.equal(isGeminiConnectionProfile({ name: '[次]gemini-4-hydrogen' }), true);

    assert.equal(isGeminiConnectionProfile({ api: 'deepseek', model: 'deepseek-chat' }), false);
    assert.equal(isGeminiConnectionProfile({ api: 'claude', model: 'claude-opus-5.5' }), false);
    assert.equal(isGeminiConnectionProfile(null), false);
    assert.equal(isGeminiConnectionProfile({}), false);

    assert.deepEqual(
        buildBackgroundRequestOverride({ profile: { api: 'makersuite' }, temperature: 0.2 }),
        { temperature: 0.2, reasoning_effort: 'low' },
    );
    assert.deepEqual(
        buildBackgroundRequestOverride({ profile: { api: 'deepseek' }, temperature: 0.2 }),
        { temperature: 0.2 },
    );
});

test('v0.4.5 background token budget and timeout in index.js', () => {
    const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const preflightMatch = src.match(/async function runPreflightProfiler[\s\S]*?timeoutSec:\s*(\d+)/);
    const preflightTokens = src.match(/async function runPreflightProfiler[\s\S]*?maxTokens:\s*(\d+)/);
    const oppMatch = src.match(/async function runOppositionGenerator[\s\S]*?timeoutSec:\s*(\d+)/);
    const oppTokens = src.match(/async function runOppositionGenerator[\s\S]*?maxTokens:\s*(\d+)/);

    assert.ok(preflightTokens && Number(preflightTokens[1]) >= 8192, 'runPreflightProfiler must use maxTokens >= 8192');
    assert.ok(oppTokens && Number(oppTokens[1]) >= 8192, 'runOppositionGenerator must use maxTokens >= 8192');
    assert.ok(preflightMatch && Number(preflightMatch[1]) >= 120, 'runPreflightProfiler must use timeoutSec >= 120');
    assert.ok(oppMatch && Number(oppMatch[1]) >= 120, 'runOppositionGenerator must use timeoutSec >= 120');
});

test('v0.4.5 brief reasoning directive and zero U+2014 in added rules', () => {
    const pf = buildPreflightPrompts({ coveragePct: 100, packetText: 'sample card' });
    const opp = buildOppositionPrompts({ kind: 'person', depth: 'active', charName: 'Test' });

    const directive = 'Keep any internal reasoning very brief (under 150 words) and output the raw JSON immediately.';
    assert.ok(pf.system.includes('under 150 words'), 'buildPreflightPrompts must request brief reasoning under 150 words');
    assert.ok(opp.system.includes('under 150 words'), 'buildOppositionPrompts must request brief reasoning under 150 words');
    assert.ok(pf.system.includes(directive));
    assert.ok(opp.system.includes(directive));
    assert.ok(!directive.includes('—'), 'New directive must not contain U+2014');
});

test('v0.4.5 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.4.5');
    assert.equal(manifest.version, '0.4.5');
    assert.equal(pkg.version, '0.4.5');
});
