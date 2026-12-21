import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    resolveEffectiveConfig,
    composeZoneA,
    composeZoneC,
    resolveAdaptiveReasoning,
} from '../lib.js';
import {
    MODEL_REASONING_TIERS,
    BEAT_MODE_PROMPTS,
    ADULT_COT_STEERING,
    buildAdultHandshakeMessages,
    buildLustCraftAnchor,
    RAW_LANGUAGE_PROMPTS,
} from '../prompts.js';
import {
    LUST_ALLOWED_RUT_RULES,
    evaluateAntiRut,
} from '../antirut.js';

test('v0.5.11 MODEL_REASONING_TIERS raises Gemini & Helium intimate floor to low while forceIntimateRetry stays minimal on Gemini', () => {
    assert.equal(MODEL_REASONING_TIERS.gemini.intimate, 'low');
    assert.equal(MODEL_REASONING_TIERS['gemini:helium'].intimate, 'low');

    const retryGem = resolveAdaptiveReasoning({
        family: 'gemini',
        beatMode: 'lust',
        forceIntimateRetry: true,
    });
    assert.equal(retryGem.effort, 'minimal');
    assert.equal(retryGem.reason, 'ooc_retry');

    const retryHelium = resolveAdaptiveReasoning({
        family: 'gemini',
        variant: 'helium',
        beatMode: 'lust',
        forceIntimateRetry: true,
    });
    assert.equal(retryHelium.effort, 'minimal');
    assert.equal(retryHelium.reason, 'ooc_retry');

    const retryClaude = resolveAdaptiveReasoning({
        family: 'claude',
        beatMode: 'lust',
        forceIntimateRetry: true,
    });
    assert.equal(retryClaude.effort, 'low');
    assert.equal(retryClaude.reason, 'ooc_retry');
});

test('v0.5.11 resolveAdaptiveReasoning supports pure, strategic, and layered strategic Lust tiers', () => {
    // Pure Lust on Gemini / Helium -> low (lust_flow)
    const pureGem = resolveAdaptiveReasoning({ family: 'gemini', beatMode: 'lust' });
    assert.equal(pureGem.effort, 'low');
    assert.equal(pureGem.tierName, 'intimate');
    assert.equal(pureGem.reason, 'lust_flow');
    assert.equal(pureGem.isStrategicIntimacy, false);
    assert.equal(pureGem.applyAntiClinicalGuard, false);

    const pureHelium = resolveAdaptiveReasoning({ family: 'gemini', variant: 'helium', beatMode: 'lust' });
    assert.equal(pureHelium.effort, 'low');
    assert.equal(pureHelium.reason, 'lust_flow');

    // Strategic Lust without layered user message -> low (strategic_lust)
    const strategicPlain = resolveAdaptiveReasoning({
        family: 'gemini',
        beatMode: 'lust',
        cardTags: ['Mindgames'],
        lastUserMessage: 'ขยับเข้ามาใกล้ขึ้น',
    });
    assert.equal(strategicPlain.effort, 'low');
    assert.equal(strategicPlain.tierName, 'intimate');
    assert.equal(strategicPlain.reason, 'strategic_lust');
    assert.equal(strategicPlain.isStrategicIntimacy, true);
    assert.equal(strategicPlain.applyAntiClinicalGuard, false);

    // Layered Strategic Lust (dialogue + inner thought) -> medium (layered_strategic_lust) + anti-clinical guard
    const layeredDialogueThought = resolveAdaptiveReasoning({
        family: 'gemini',
        beatMode: 'lust',
        cardTags: ['Mindgames'],
        lastUserMessage: '"อย่าเพิ่งรีบร้อนสิ" *ปลายนิ้วแตะปกเสื้อพลางจับจังหวะลมหายใจอีกฝ่ายอย่างระแวดระวัง*',
    });
    assert.equal(layeredDialogueThought.effort, 'medium');
    assert.equal(layeredDialogueThought.tierName, 'deep');
    assert.equal(layeredDialogueThought.reason, 'layered_strategic_lust');
    assert.equal(layeredDialogueThought.isStrategicIntimacy, true);
    assert.equal(layeredDialogueThought.applyAntiClinicalGuard, true);

    // Layered Strategic Lust (resistance: 'prove' + >320 chars) -> medium
    const layeredLong = resolveAdaptiveReasoning({
        family: 'claude',
        beatMode: 'lust',
        resistance: 'prove',
        lastUserMessage: 'ก'.repeat(330),
    });
    assert.equal(layeredLong.effort, 'medium');
    assert.equal(layeredLong.reason, 'layered_strategic_lust');
    assert.equal(layeredLong.applyAntiClinicalGuard, true);

    // Layered Strategic Lust (activeCastCount >= 3) -> medium
    const layeredCast = resolveAdaptiveReasoning({
        family: 'deepseek',
        beatMode: 'lust',
        cardTags: ['Politics'],
        activeCastCount: 3,
    });
    assert.equal(layeredCast.effort, 'medium');
    assert.equal(layeredCast.reason, 'layered_strategic_lust');
    assert.equal(layeredCast.applyAntiClinicalGuard, true);
});

test('v0.5.11 buildLustCraftAnchor references active Writing Style and keeps prompt hygiene clean', () => {
    const lyrical = buildLustCraftAnchor('lyrical');
    assert.ok(lyrical.startsWith('Lust Prose Craft: honor the active Writing Style ('));
    assert.ok(lyrical.includes('from Zone A'));

    const inner = buildLustCraftAnchor('inner');
    assert.ok(inner.startsWith('Lust Prose Craft: honor the active Writing Style ('));

    const wuxia = buildLustCraftAnchor('wuxia');
    assert.ok(wuxia.startsWith('Lust Prose Craft: honor the active Writing Style ('));

    const card = buildLustCraftAnchor('card');
    assert.ok(card.includes('preserve the story prose voice from Zone A'));

    for (const s of [lyrical, inner, wuxia, card]) {
        assert.equal(s.includes('—'), false, 'buildLustCraftAnchor must contain zero U+2014');
        assert.equal(/\bexplicit\b/i.test(s), false, 'buildLustCraftAnchor must contain zero explicit');
    }
});

test('v0.5.11 composeZoneC injects Lust Prose Craft only in lust mode, skips impersonate, coexists with unfiltered, and leaves Zone A unchanged', () => {
    const resolved = resolveEffectiveConfig({
        global: { writingStyle: 'lyrical', rawLanguage: 'unfiltered', modelAdapter: 'gemini' },
        modelName: 'gemini-4-helium',
    });

    const zoneABefore = composeZoneA(resolved);
    const zoneAAfter = composeZoneA(resolved);
    assert.equal(zoneABefore, zoneAAfter, 'composeZoneA must remain byte-for-byte deterministic and unchanged');
    assert.equal(zoneABefore.includes('Lust Prose Craft:'), false, 'Zone A must never contain Lust Prose Craft');

    const lustZoneC = composeZoneC(resolved, { beatMode: 'lust' });
    assert.ok(lustZoneC.includes('Lust Prose Craft:'), 'lust mode must include Lust Prose Craft');
    assert.ok(lustZoneC.includes('honor the active Writing Style ('), 'lust mode must name active Writing Style');
    assert.ok(
        lustZoneC.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCIntimateGate),
        'Lust Prose Craft must coexist cleanly with rawLanguage: unfiltered',
    );

    for (const beatMode of ['auto', 'hold', 'ready', 'drive']) {
        const zc = composeZoneC(resolved, { beatMode });
        assert.equal(zc.includes('Lust Prose Craft:'), false, `${beatMode} must omit Lust Prose Craft`);
    }

    const impZoneC = composeZoneC(resolved, { beatMode: 'lust', isImpersonate: true });
    assert.equal(impZoneC.includes('Lust Prose Craft:'), false, 'isImpersonate must omit Lust Prose Craft');
});

test('v0.5.11 prompt hygiene audit across Lust, Adult CoT, Handshake, and Craft Anchor', () => {
    const handshake = buildAdultHandshakeMessages();
    assert.equal(handshake.length, 2);
    assert.equal(handshake[0].role, 'assistant');
    assert.equal(handshake[1].role, 'user');

    // Preserve all v0.4.10 on-screen / anti-fade contracts
    const lust = BEAT_MODE_PROMPTS.lust;
    assert.ok(lust.includes('(Consensual Adult Fiction)'));
    assert.ok(lust.includes('Stay on-screen'));
    assert.ok(lust.includes('overrides generic slow-burn pacing brakes'));
    assert.ok(lust.includes('never fade to black'));
    assert.ok(lust.includes('Cross-Turn Lexical Rotation'));

    assert.ok(ADULT_COT_STEERING.includes('Cross-Turn Lexical Rotation'));
    assert.ok(ADULT_COT_STEERING.includes('fade to black'));
    assert.ok(handshake[0].content.includes('on-screen'));
    assert.ok(handshake[1].content.includes('on-screen'));

    const allStrings = [
        lust,
        ADULT_COT_STEERING,
        handshake[0].content,
        handshake[1].content,
        buildLustCraftAnchor('lyrical'),
        buildLustCraftAnchor('card'),
    ];
    for (const text of allStrings) {
        assert.equal(text.includes('—'), false, 'Must contain zero U+2014 em-dashes');
        assert.equal(/\bexplicit\b/i.test(text), false, 'Must contain zero literal "explicit"');
        for (const rawWord of ['ควย', 'หี', 'เย็ด']) {
            assert.equal(text.includes(rawWord), false, `Must not contain raw 18+ term "${rawWord}"`);
        }
    }
});

test('v0.5.11 evaluateAntiRut pauses conversational rules in Lust while allowing uniform_structure with cooldown/AYC/Slop guards', () => {
    assert.ok(LUST_ALLOWED_RUT_RULES.has('uniform_structure'));
    assert.equal(LUST_ALLOWED_RUT_RULES.size, 1);

    // 1. Non-uniform rules (stalled_opening, question_ending, emotional_coda, frozen_monologue) stay paused_lust
    const convRutChat = [
        { is_user: true, mes: '"ว่าไงนะ"' },
        { is_user: false, mes: 'เขาชะงักไปครู่หนึ่งก่อนจะถอนหายใจเบา ๆ "เจ้าแน่ใจแล้วหรือว่าอยากรู้เรื่องนี้จริง ๆ?"\n\nความเงียบแผ่คลุมไปทั่วห้องอย่างช้า ๆ' },
        { is_user: true, mes: '"แน่ใจสิ"' },
        { is_user: false, mes: 'เขานิ่งเงียบพลางสบตาอีกฝ่าย "แล้วถ้าคำตอบมันไม่เป็นอย่างที่หวังล่ะ?"\n\nแววตาของเขาวูบไหวเพียงชั่วขณะก่อนจะสงบลง' },
        { is_user: true, mes: '"บอกมาเถอะ"' },
        { is_user: false, mes: 'เขาขมวดคิ้วแล้วถอนหายใจ "เจ้าจะรับมันไหวแน่หรือ?"\n\nเสียงฝนข้างนอกยังคงตกต่อเนื่องไม่ขาดสาย' },
    ];
    const rConv = evaluateAntiRut({
        chat: convRutChat,
        enabled: true,
        beatSignal: { pauseAntiRut: true },
        turnNumber: 10,
    });
    assert.equal(rConv.status, 'paused_lust');
    assert.deepEqual(rConv.triggered, []);

    // 2. uniform_structure (3 consecutive replies, >= 3 paragraphs, < 15% length spread) fires in Lust
    const makeReply = (seed) => [
        `ปลายนิ้วอุ่นไล้ผ่านแนวไหล่ช้า ๆ ขณะที่ลมหายใจอุ่นผ่าวเป่ารดอยู่ข้างลำคอจนผิวกายสั่นสะท้านเล็กน้อย ${seed}`,
        `เสียงหัวใจเต้นถี่รัวประสานกับแรงกอดรัดที่ขยับกระชับขึ้นทีละน้อยท่ามกลางแสงไฟสลัวภายในห้องเงียบสงัด ${seed}`,
        `เรียวแขนโอบประคองแผ่นหลังไว้แน่นปล่อยให้ความใกล้ชิดค่อย ๆ ไต่ระดับขึ้นอย่างไม่เร่งรีบและเต็มไปด้วยแรงดึงดูด ${seed}`,
    ].join('\n\n');

    const uniformChat = [
        { is_user: true, mes: 'ขยับเข้ามา' },
        { is_user: false, mes: makeReply('ก') },
        { is_user: true, mes: 'ซบลงที่ไหล่' },
        { is_user: false, mes: makeReply('ข') },
        { is_user: true, mes: 'จับมือไว้แน่น' },
        { is_user: false, mes: makeReply('ค') },
    ];

    const rFired = evaluateAntiRut({
        chat: uniformChat,
        enabled: true,
        beatSignal: { pauseAntiRut: true },
        turnNumber: 10,
    });
    assert.equal(rFired.status, 'fired');
    assert.equal(rFired.ruleId, 'uniform_structure');
    assert.ok(rFired.nudge.startsWith('[Anti-Rut]'));
    assert.equal(rFired.nextCooldowns.uniform_structure, 13);

    // 3. While uniform_structure is on cooldown during Lust -> returns paused_lust
    const rCooldown = evaluateAntiRut({
        chat: uniformChat,
        enabled: true,
        beatSignal: { pauseAntiRut: true },
        cooldowns: rFired.nextCooldowns,
        turnNumber: 11,
    });
    assert.equal(rCooldown.status, 'paused_lust');
    assert.deepEqual(rCooldown.triggered, ['uniform_structure']);

    // 4. Respects aycActive and slopGuardLines >= 2 even during Lust
    const rAyc = evaluateAntiRut({
        chat: uniformChat,
        enabled: true,
        beatSignal: { pauseAntiRut: true },
        aycActive: true,
        turnNumber: 20,
    });
    assert.equal(rAyc.status, 'bypassed_ayc');

    const rSlop = evaluateAntiRut({
        chat: uniformChat,
        enabled: true,
        beatSignal: { pauseAntiRut: true },
        slopGuardLines: 2,
        turnNumber: 20,
    });
    assert.equal(rSlop.status, 'yielded_slop');
});

test('v0.5.11 release parity check (manifest.json, package.json, lib.js)', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.5.11');
    assert.equal(manifest.version, '0.5.11');
    assert.equal(pkg.version, '0.5.11');
});
