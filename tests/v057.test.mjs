import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    IMPERSONATE_OVERRIDE_PROMPT,
    THINKING_ZONE_C_ANCHOR,
    LUST_CHOREOGRAPHY_BLOCK,
    SENTINEL_A,
    SENTINEL_C,
} from '../prompts.js';
import {
    resolveHudSchema,
} from '../hud.js';
import {
    VERSION,
    resolveEffectiveConfig,
    composeZoneA,
    composeZoneC,
    composeImpersonateZoneC,
    applyCadenceToPromptMessages,
} from '../lib.js';

test('v0.5.7 IMPERSONATE_OVERRIDE_PROMPT includes key rules and zero U+2014 em-dashes', () => {
    assert.equal(typeof IMPERSONATE_OVERRIDE_PROMPT, 'string');
    assert.ok(IMPERSONATE_OVERRIDE_PROMPT.includes('[IMPERSONATE TURN - TEMPORARY OVERRIDE]'));
    assert.ok(IMPERSONATE_OVERRIDE_PROMPT.includes('override the "never write for {{user}}" rule'));
    assert.ok(IMPERSONATE_OVERRIDE_PROMPT.includes('Reverse Epistemic Boundary'));
    assert.ok(IMPERSONATE_OVERRIDE_PROMPT.includes('Physical Continuity'));
    assert.ok(IMPERSONATE_OVERRIDE_PROMPT.includes('Do NOT output <hud>'));
    assert.equal(IMPERSONATE_OVERRIDE_PROMPT.includes('\u2014'), false, 'IMPERSONATE_OVERRIDE_PROMPT must not contain U+2014 em-dashes');
});

test('v0.5.7 composeZoneC with isImpersonate omits all char-directed blocks across all model families', () => {
    const models = ['claude-opus-5.5', 'deepseek-v4', 'gemini-3.6-pro', 'gemini-4-helium'];
    const intimateMessages = [
        { is_user: false, mes: 'เขากดริมฝีปากลงบนซอกคออย่างแผ่วเบา มือประคองเอวแน่นขึ้น' },
        { is_user: true, mes: 'ฉันเอนตัวเข้าหา จูบตอบอย่างไม่ลังเล' },
    ];

    for (const modelName of models) {
        const resolved = resolveEffectiveConfig({
            global: { writingStyle: 'novel', adultFrame: 'on', antiRut: 'on' },
            modelName,
        });

        const zoneCWithThinking = composeZoneC(resolved, {
            isImpersonate: true,
            beatMode: 'lust',
            hudStateBlock: '[Current Scene State]\nlocation: ห้องนอน\ntime: ดึก',
            extraBlocks: [
                '[Anti-Rut Nudge] อย่าขึ้นต้นด้วยคำถาม',
                '[Auto-Pacer] ดันปมฝ่ายตรงข้าม',
                '[Continue Beat] เดินฉากต่อ',
                '[Fresh Swipe · Alternate Impulse] ลองมุมใหม่',
            ],
            thinkingHygiene: true,
            applyAntiClinicalGuard: true,
            adultFrameActive: true,
            isStrategicIntimacy: true,
            autoChoreography: true,
            recentMessages: intimateMessages,
        });

        assert.ok(zoneCWithThinking.includes(IMPERSONATE_OVERRIDE_PROMPT), `${modelName}: must include IMPERSONATE_OVERRIDE_PROMPT`);
        assert.ok(zoneCWithThinking.includes(THINKING_ZONE_C_ANCHOR), `${modelName}: must include THINKING_ZONE_C_ANCHOR when thinkingHygiene=true`);
        assert.equal(zoneCWithThinking.includes('\u2014'), false, `${modelName}: must contain zero U+2014 em-dashes`);
        assert.equal(zoneCWithThinking.includes('[Current Scene State]'), false, `${modelName}: must omit [Current Scene State]`);
        assert.equal(zoneCWithThinking.includes('[Scene Direction'), false, `${modelName}: must omit [Scene Direction]`);
        assert.equal(zoneCWithThinking.includes('[Scene Director'), false, `${modelName}: must omit [Scene Director]`);
        assert.equal(zoneCWithThinking.includes(LUST_CHOREOGRAPHY_BLOCK), false, `${modelName}: must omit LUST_CHOREOGRAPHY_BLOCK`);
        assert.equal(zoneCWithThinking.includes('[Literary Craft Focus]'), false, `${modelName}: must omit [Literary Craft Focus]`);
        assert.equal(zoneCWithThinking.includes('[Power-Play Subtext]'), false, `${modelName}: must omit [Power-Play Subtext]`);
        assert.equal(zoneCWithThinking.includes('[Anti-Rut Nudge]'), false, `${modelName}: must omit Anti-Rut`);
        assert.equal(zoneCWithThinking.includes('[Auto-Pacer]'), false, `${modelName}: must omit Auto-Pacer`);
        assert.equal(zoneCWithThinking.includes('[Continue Beat]'), false, `${modelName}: must omit Dot-Continue`);
        assert.equal(zoneCWithThinking.includes('[Fresh Swipe'), false, `${modelName}: must omit Fresh Swipe`);

        const zoneCNoThinking = composeImpersonateZoneC({ thinkingHygiene: false });
        assert.equal(zoneCNoThinking, IMPERSONATE_OVERRIDE_PROMPT);
    }
});

test('v0.5.7 applyCadenceToPromptMessages preserves Zone A byte-for-byte identical on impersonate turns and appends zero handshake', () => {
    const resolved = resolveEffectiveConfig({
        global: { writingStyle: 'novel', adultFrame: 'on' },
        modelName: 'claude-opus-5.5',
    });
    const zoneAOpts = {
        grounding: { theme_tone: 'Court intrigue', period_era: 'Late dynasty', setting: 'Capital', logic_boundaries: 'No modern tech' },
        opposition: { kind: 'faction', depth: 'surface', zone_a_text: 'Rival minister', ouroboros_seed_en: '' },
        thinkingHygiene: true,
        hudSchema: resolveHudSchema({ bundle: 'scene' }),
    };

    const zoneANormal = composeZoneA(resolved, zoneAOpts);
    const zoneAImpersonate = composeZoneA(resolved, zoneAOpts);
    assert.equal(zoneAImpersonate, zoneANormal, 'Zone A must remain byte-for-byte identical for Prompt Cache');

    const zoneCImpersonate = composeZoneC(resolved, {
        isImpersonate: true,
        thinkingHygiene: true,
        beatMode: 'lust',
        adultFrameActive: true,
    });

    const messages = [
        { role: 'system', content: SENTINEL_A },
        { role: 'assistant', content: 'เขามองกลับมาอย่างนิ่งงัน\n<hud>\nlocation: โถงตำหนัก\n</hud>' },
        { role: 'system', content: SENTINEL_C },
    ];

    const res = applyCadenceToPromptMessages(messages, {
        zoneA: zoneAImpersonate,
        zoneC: zoneCImpersonate,
        stripHud: true,
        appendMessages: [],
    });

    assert.equal(res.applied, true);
    assert.equal(res.appendedCount, 0, 'impersonate must append zero handshake messages');
    assert.equal(messages.length, 3);
    assert.equal(messages[0].content, zoneANormal, 'Zone A slot must be byte-for-byte identical');
    assert.equal(messages[1].content.includes('<hud>'), false, 'Zone B <hud> must still be stripped');
    assert.ok(messages[2].content.includes(IMPERSONATE_OVERRIDE_PROMPT));
});

test('v0.5.7 static runtime wiring checks in index.js for impersonate detection and zero-side-effect guards', () => {
    const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    assert.ok(src.includes("currentGenType === 'impersonate' || data?.type === 'impersonate'"), 'index.js must detect impersonate generation turns');
    assert.ok(src.includes('isImpersonate: true'), 'index.js must pass isImpersonate: true to composeZoneC and pendingSamplingTurn');
    assert.ok(src.includes('lastTurnWasImpersonate'), 'index.js must track lastTurnWasImpersonate');
    assert.ok(src.includes('appendMessages: []'), 'index.js must pass empty appendMessages on impersonate turns');
    assert.ok(src.includes('if (wasImpersonateTurn) return;'), 'onMessageReceived must exit early for impersonate turns to protect one-shots and OOC Guard');
});

test('v0.5.7 release parity check (manifest.json, package.json, lib.js)', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.5.7');
    assert.equal(manifest.version, '0.5.7');
    assert.equal(pkg.version, '0.5.7');
});
