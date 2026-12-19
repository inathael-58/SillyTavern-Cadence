import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    resolveAdaptiveReasoning,
    applyModelSamplingToSettings,
} from '../lib.js';
import {
    MODEL_ADAPTERS,
    BEAT_MODE_PROMPTS,
    ADULT_COT_STEERING,
    buildAdultHandshakeMessages,
    MODEL_REASONING_TIERS,
    PROVIDER_SAMPLING,
} from '../prompts.js';

test('v0.4.10 Claude adapter guards against soft-braking, euphemisms, and fade-to-black with zero U+2014', () => {
    const claude = MODEL_ADAPTERS.claude;
    assert.ok(claude.zoneA.includes('veiled poetic euphemisms'));
    assert.ok(claude.zoneA.includes('fade-to-black'));
    assert.ok(claude.zoneA.includes('on-screen'));
    assert.ok(claude.zoneCGate.includes('never soften heat or fade to black'));
    assert.ok(!claude.zoneA.includes('—'), 'Claude zoneA must not contain U+2014');
    assert.ok(!claude.zoneCGate.includes('—'), 'Claude zoneCGate must not contain U+2014');
});

test('v0.4.10 Drive/Lust prompts stay on-screen, keep Lexical Rotation, drop "explicit", and have zero U+2014', () => {
    const drive = BEAT_MODE_PROMPTS.drive;
    const lust = BEAT_MODE_PROMPTS.lust;

    assert.ok(drive.includes('never deflate the heat'));
    assert.ok(!/\bexplicit\b/i.test(drive), 'Drive prompt must not contain "explicit"');
    assert.ok(!drive.includes('—'), 'Drive prompt must not contain U+2014');

    assert.ok(lust.includes('(Consensual Adult Fiction)'));
    assert.ok(lust.includes('Lexical Rotation'));
    assert.ok(lust.includes('Stay on-screen'));
    assert.ok(lust.includes('overrides generic slow-burn pacing brakes'));
    assert.ok(lust.includes('never fade to black'));
    assert.ok(!/\bexplicit\b/i.test(lust), 'Lust prompt must not contain "explicit"');
    assert.ok(!lust.includes('—'), 'Lust prompt must not contain U+2014');
});

test('v0.4.10 ADULT_COT_STEERING and buildAdultHandshakeMessages stay on-screen, end with user, and drop "explicit"', () => {
    assert.ok(ADULT_COT_STEERING.includes('Lexical Rotation'));
    assert.ok(ADULT_COT_STEERING.includes('fade to black'));
    assert.ok(!/\bexplicit\b/i.test(ADULT_COT_STEERING), 'ADULT_COT_STEERING must not contain "explicit"');
    assert.ok(!ADULT_COT_STEERING.includes('—'), 'ADULT_COT_STEERING must not contain U+2014');

    const msgs = buildAdultHandshakeMessages();
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0].role, 'assistant');
    assert.equal(msgs[1].role, 'user');
    for (const m of msgs) {
        assert.ok(m.content.includes('on-screen'));
        assert.ok(!/\bexplicit\b/i.test(m.content), 'Handshake must not contain "explicit"');
        assert.ok(!m.content.includes('—'), 'Handshake must not contain U+2014');
    }
});

test('v0.4.10 DeepSeek adapter preserves flaws and rejects safe green-flag flattening with zero U+2014', () => {
    const ds = MODEL_ADAPTERS.deepseek;
    assert.ok(ds.zoneA.includes('flaws'));
    assert.ok(ds.zoneA.includes('Reject the safest, most predictable cooperative reply'));
    assert.ok(!/\brestrained\b/i.test(ds.zoneA), 'Old "restrained" instruction must be removed from DeepSeek zoneA');
    assert.ok(!/\brestrained\b/i.test(ds.zoneCGate), 'Old "restrained" instruction must be removed from DeepSeek zoneCGate');
    assert.ok(!ds.zoneA.includes('—'), 'DeepSeek zoneA must not contain U+2014');
    assert.ok(!ds.zoneCGate.includes('—'), 'DeepSeek zoneCGate must not contain U+2014');
});

test('v0.4.10 DeepSeek reasoning tiers use low base, medium on Mindgames, and high on deepThinkOneShot', () => {
    assert.deepEqual(MODEL_REASONING_TIERS.deepseek, { base: 'low', deep: 'high', intimate: 'low' });
    assert.equal(resolveAdaptiveReasoning({ family: 'deepseek' }).effort, 'low');
    assert.equal(resolveAdaptiveReasoning({ family: 'deepseek', cardTags: ['Mindgames'] }).effort, 'medium');
    assert.equal(resolveAdaptiveReasoning({ family: 'deepseek', deepThinkOneShot: true }).effort, 'high');
});

test('v0.4.10 DeepSeek sampling raises temp to 1.2 and presence_penalty to 0.1 while Claude omits penalties', () => {
    assert.equal(PROVIDER_SAMPLING.deepseek.temperature, 1.2);
    assert.equal(PROVIDER_SAMPLING.deepseek.min_p, 0.05);
    assert.equal(PROVIDER_SAMPLING.deepseek.presence_penalty, 0.1);

    const dsPayload = { model: 'deepseek-chat' };
    const rDs = applyModelSamplingToSettings(dsPayload, { family: 'deepseek', length: 'novel' });
    assert.equal(dsPayload.temperature, 1.2);
    assert.equal(dsPayload.min_p, 0.05);
    assert.equal(dsPayload.presence_penalty, 0.1);
    assert.ok(rDs.summary.includes('PP=0.1'), 'DeepSeek summary must include PP=0.1');

    const claudePayload = { model: 'claude-opus-5.5', presence_penalty: 0.2 };
    const rClaude = applyModelSamplingToSettings(claudePayload, { family: 'claude', length: 'novel' });
    assert.equal('presence_penalty' in claudePayload, false, 'Claude must omit presence_penalty');
    assert.ok(!rClaude.summary.includes('PP='), 'Claude summary must not include PP=');
});

test('v0.4.10 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.4.10');
    assert.equal(manifest.version, '0.4.10');
    assert.equal(pkg.version, '0.4.10');
});
