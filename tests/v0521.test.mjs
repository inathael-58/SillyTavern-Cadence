import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { callBackgroundModel } from '../ai.js';
import {
    VERSION, applyModelSamplingToSettings, resolveSamplingProfile, sanitizeModelSamplingOverrides,
} from '../lib.js';
import { PROVIDER_SAMPLING, UNIVERSAL_PRESET_FILENAME } from '../prompts.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const families = ['core', 'gemini', 'claude', 'gpt', 'deepseek', 'glm'];

test('all six provider profiles use the doubled normal and full defaults', () => {
    for (const family of families) {
        const profile = PROVIDER_SAMPLING[family];
        assert.equal(profile.openai_max_tokens, 16384, family);
        assert.equal(profile.max_tokens_full, 24576, family);
    }
});

test('Auto-Sampling applies the new length tiers across providers and respects overrides', () => {
    for (const family of families) {
        for (const [length, expected] of Object.entries({ compact: 12288, flow: 16384, novel: 16384, full: 24576 })) {
            const payload = { max_tokens: 8192, max_completion_tokens: 8192 };
            applyModelSamplingToSettings(payload, { family, length });
            assert.equal(payload.max_tokens, expected, family + ' ' + length);
            assert.equal(payload.max_completion_tokens, expected, family + ' ' + length);
        }
        const overrides = { [family]: { max_tokens: 65536 } };
        assert.equal(resolveSamplingProfile({ family, length: 'compact', overrides }).max_tokens, 65536, family);
    }

    const overrides = sanitizeModelSamplingOverrides({ gemini: { max_tokens: 3072 } });
    assert.equal(resolveSamplingProfile({ family: 'gemini', overrides }).max_tokens, 3072);
    assert.equal(resolveSamplingProfile({ family: 'gemini', overrides, hudEnabled: true }).max_tokens, 4096);
    assert.equal(resolveSamplingProfile().max_tokens, 16384);
});

test('stored overrides and the Max Tokens input allow the same range', () => {
    for (const [input, expected] of [[100, 3072], ['50000.7', 50001], [65536, 65536], [70000, 65536]]) {
        const overrides = sanitizeModelSamplingOverrides({ deepseek: { max_tokens: input } });
        assert.equal(overrides.deepseek.max_tokens, expected);
        assert.equal(resolveSamplingProfile({ family: 'deepseek', overrides }).max_tokens, expected);
    }
    const ui = read('ui.js');
    assert.match(ui, /<input id="cad_ms_max"[^>]*min="3072" max="65536"/);
    assert.match(ui, /base\.max_tokens_full \|\| 24576/);
});

test('each background task requests 16384 tokens', () => {
    const source = read('index.js');
    for (const task of ['runPreflightProfiler', 'runOppositionGenerator', 'runGreetingTranslation']) {
        const definition = source.split('async function ' + task + '(')[1];
        assert.ok(definition, task);
        const body = definition.split('\n}\n')[0];
        const call = body.split('await callBackgroundModel({')[1]?.split('\n    });')[0];
        assert.ok(call, task);
        assert.match(call, /^\s*maxTokens: 16384,$/m, task);
    }
});

test('the background model default is 8192 on the main API and a Connection Manager profile', async t => {
    const budgets = [];
    const context = {
        generateRaw: async ({ responseLength }) => {
            budgets.push(responseLength);
            return 'Result from main';
        },
        ConnectionManagerRequestService: {
            getSupportedProfiles: () => [{ id: 'gemini', name: 'Gemini' }],
            sendRequest: async (profile, messages, maxTokens) => {
                budgets.push(maxTokens);
                return { content: 'Result from profile' };
            },
        },
    };
    globalThis.SillyTavern = { getContext: () => context };
    t.after(() => { delete globalThis.SillyTavern; });

    assert.equal((await callBackgroundModel()).text, 'Result from main');
    assert.equal((await callBackgroundModel({ profileId: 'gemini' })).text, 'Result from profile');
    assert.deepEqual(budgets, [8192, 8192]);
});

test('the bundled Cadence v0.4 preset keeps its existing identity and token budget', () => {
    assert.equal(UNIVERSAL_PRESET_FILENAME, 'Cadence v0.4.json');
    const preset = JSON.parse(read('presets/' + UNIVERSAL_PRESET_FILENAME));
    assert.equal(preset.openai_max_tokens, 8192);
});

test('version is 0.5.21 across the runtime, manifests and docs', () => {
    assert.equal(VERSION, '0.5.21');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, VERSION);
    const handoff = read('AGENTS.md');
    assert.match(handoff.split('\n')[2], /version \*\*0\.5\.21\*\*/);
    assert.match(handoff.split('## Latest changes (newest first)')[1].trimStart().split('\n')[0], /\(0\.5\.21\)\.$/);
    assert.equal(read('README.md').split('\n')[0], '# Cadence v0.5.21');
});
