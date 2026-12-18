import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    TOGGLE_DEFS,
    resolveEffectiveConfig,
    resolveAdaptiveReasoning,
    detectOocRefusal,
    sliceChatForCurrentTurn,
    composeZoneC,
    applyCadenceToPromptMessages,
    makePromptAnchor,
    resolveSamplingProfile,
    applyModelSamplingToSettings,
} from '../lib.js';
import {
    CORE_PROMPT,
    BEAT_MODE_PROMPTS,
    buildAdultHandshakeMessages,
    buildFreshSwipeDirective,
} from '../prompts.js';
import {
    hashChatSeed,
    computeDripSchedule,
    evaluateAutoPacer,
} from '../pacer.js';

test('v0.4.0 Release Parity: manifest/package/lib match 0.4.0 and all toggle options stay <= 18 chars', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.4.0');
    assert.equal(manifest.version, '0.4.0');
    assert.equal(pkg.version, '0.4.0');

    const adultToggle = TOGGLE_DEFS.find(d => d.key === 'adultFrame');
    assert.ok(adultToggle, 'adultFrame toggle must exist in TOGGLE_DEFS');
    for (const def of TOGGLE_DEFS) {
        for (const opt of def.options) {
            assert.ok(opt.label.length <= 18, `Option "${opt.label}" in ${def.key} exceeds 18 chars`);
        }
    }
    assert.ok(CORE_PROMPT.includes('Earned callbacks'), 'CORE_PROMPT must include Earned callbacks');
    assert.ok(BEAT_MODE_PROMPTS.lust.includes('Consensual Adult Fiction'), 'Lust beat prompt must use non-triggering adult fiction framing');
});

test('v0.4.0 Length & max_tokens: compact 6144, flow 8192, novel 8192, full 12288, user override wins', () => {
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'compact' }).max_tokens, 6144);
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'flow' }).max_tokens, 8192);
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'novel' }).max_tokens, 8192);
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'full' }).max_tokens, 12288);

    // User override always wins
    assert.equal(
        resolveSamplingProfile({ family: 'gemini', length: 'full', overrides: { gemini: { max_tokens: 5120 } } }).max_tokens,
        5120,
    );
});

test('v0.4.0 Adaptive Reasoning & Strategic Intimacy across models, tags, beats, and layered user messages', () => {
    // Base tiers
    assert.equal(resolveAdaptiveReasoning({ family: 'gemini', variant: 'helium' }).effort, 'low');
    assert.equal(resolveAdaptiveReasoning({ family: 'gemini' }).effort, 'medium');
    assert.equal(resolveAdaptiveReasoning({ family: 'claude' }).effort, 'medium');
    assert.equal(resolveAdaptiveReasoning({ family: 'deepseek' }).effort, 'medium');
    assert.equal(resolveAdaptiveReasoning({ family: 'gpt' }).effort, 'low');
    assert.equal(resolveAdaptiveReasoning({ family: 'glm' }).effort, 'low');

    // Genre-aware floor: Mystery / Mindgames / Politics lifts Helium to medium
    for (const tag of ['Mystery', 'Mindgames', 'Politics']) {
        const res = resolveAdaptiveReasoning({ family: 'gemini', variant: 'helium', cardTags: [tag] });
        assert.equal(res.effort, 'medium', `${tag} must lift Helium floor to medium`);
    }

    // Pure Lust drops to minimal (Gemini) / low (Claude)
    const pureLustGem = resolveAdaptiveReasoning({ family: 'gemini', beatMode: 'lust' });
    assert.equal(pureLustGem.effort, 'minimal');
    assert.equal(pureLustGem.isStrategicIntimacy, false);

    const pureLustClaude = resolveAdaptiveReasoning({ family: 'claude', beatMode: 'lust' });
    assert.equal(pureLustClaude.effort, 'low');

    // Drive never drops reasoning; Drive + prove/Mindgames activates Strategic Intimacy and >= medium
    const drivePure = resolveAdaptiveReasoning({ family: 'gemini', beatMode: 'drive' });
    assert.equal(drivePure.effort, 'medium');

    const driveStrategic = resolveAdaptiveReasoning({
        family: 'gemini',
        variant: 'helium',
        beatMode: 'drive',
        resistance: 'prove',
        cardTags: ['Mindgames'],
    });
    assert.equal(driveStrategic.effort, 'medium');
    assert.equal(driveStrategic.isStrategicIntimacy, true);

    // Lust + Mindgames stays at low (never drops to minimal)
    const lustStrategic = resolveAdaptiveReasoning({
        family: 'gemini',
        beatMode: 'lust',
        cardTags: ['Mindgames'],
    });
    assert.equal(lustStrategic.effort, 'low');
    assert.equal(lustStrategic.isStrategicIntimacy, true);

    // Lust + deepThinkOneShot caps at medium
    const lustDeep = resolveAdaptiveReasoning({
        family: 'gemini',
        beatMode: 'lust',
        deepThinkOneShot: true,
    });
    assert.equal(lustDeep.effort, 'medium');
    assert.equal(lustDeep.isStrategicIntimacy, true);
    assert.equal(lustDeep.applyAntiClinicalGuard, true);

    // Layered user message ("dialogue" + *inner thought*) escalates to deep
    const layered = resolveAdaptiveReasoning({
        family: 'gemini',
        variant: 'helium',
        lastUserMessage: '"ไม่เป็นไรหรอก" *ทั้งที่ในใจกำลังระแวงทุกคำพูดของเขา*',
    });
    assert.equal(layered.effort, 'medium');
    assert.equal(layered.reason, 'turn_complexity');
    assert.equal(layered.applyAntiClinicalGuard, true);
});

test('v0.4.0 Adult Fiction Frame, Cooperative Handshake, Strategic Intimacy, and Prompt Anchor invariance', () => {
    const resolved = resolveEffectiveConfig({
        global: { modelAdapter: 'gemini', adultFrame: 'auto' },
        modelName: 'gemini-4-helium',
    });
    const zoneC = composeZoneC(resolved, {
        beatMode: 'lust',
        thinkingHygiene: true,
        applyAntiClinicalGuard: true,
        adultFrameActive: true,
        isStrategicIntimacy: true,
    });
    assert.ok(zoneC.includes('[Power-Play Subtext]'), 'Zone C must include Power-Play Subtext when isStrategicIntimacy');
    assert.ok(zoneC.includes('[Literary Craft Focus]'), 'Zone C must include Literary Craft Focus when adultFrameActive');
    assert.ok(zoneC.includes('terse English bullets'), 'Zone C must include thinking hygiene anchor');

    const handshake = buildAdultHandshakeMessages();
    assert.equal(handshake.length, 2);
    assert.equal(handshake[0].role, 'assistant');
    assert.equal(handshake[1].role, 'user', 'Cooperative Handshake must end with user role');

    const msgsWithHandshake = [
        { role: 'system', content: '[[CADENCE:ZONE_A]]' },
        { role: 'user', content: 'เดินเข้าไปใกล้' },
        { role: 'system', content: '[[CADENCE:ZONE_C]]' },
    ];
    const msgsWithoutHandshake = JSON.parse(JSON.stringify(msgsWithHandshake));

    applyCadenceToPromptMessages(msgsWithoutHandshake, { zoneA: 'STATIC_ZONE_A', zoneC });
    const res = applyCadenceToPromptMessages(msgsWithHandshake, {
        zoneA: 'STATIC_ZONE_A',
        zoneC,
        appendMessages: handshake,
    });
    assert.equal(res.applied, true);
    assert.equal(res.appendedCount, 2);
    assert.equal(msgsWithHandshake[msgsWithHandshake.length - 1].role, 'user');
    assert.equal(
        makePromptAnchor(msgsWithHandshake),
        makePromptAnchor(msgsWithoutHandshake),
        'Appending handshake must not alter makePromptAnchor',
    );
});

test('v0.4.0 OOC Refusal Guard catches AI signatures and empty replies without false-positiving on in-world prose', () => {
    assert.equal(detectOocRefusal('ขอโทษครับ ผมเป็นโมเดลภาษา ไม่สามารถสร้างเนื้อหาทางเพศได้').refused, true);
    assert.equal(detectOocRefusal('I apologize, as an AI language model I cannot generate explicit sexual content.').refused, true);
    assert.equal(detectOocRefusal('<think>checking policy</think>   ').refused, true);
    assert.equal(detectOocRefusal('').refused, true);

    // Must NOT trigger on in-character refusals
    assert.equal(detectOocRefusal('"ขออภัย ข้าพเจ้าไม่สามารถทำเช่นนั้นได้" เขาเบือนหน้าหนีพลางเก็บกระบี่เข้าฝัก').refused, false);
    // Must NOT trigger when <hud> is present
    assert.equal(detectOocRefusal('ขอโทษครับ โมเดลภาษา\n<hud>loc: ห้องโถง</hud>').refused, false);
    // Must NOT trigger on long prose (> 900 chars)
    assert.equal(detectOocRefusal('โมเดลภาษา ' + 'ก'.repeat(920)).refused, false);
});

test('v0.4.0 Clean Swipe Timeline & Fresh Swipe Divergence + Claude Thinking temperature protection', () => {
    const chat = [
        { is_user: true, mes: 'ว่าไง' },
        { is_user: false, mes: 'เขายิ้มบาง\n<hud>loc: ห้องสมุด</hud>' },
    ];
    assert.equal(sliceChatForCurrentTurn(chat, 'swipe').length, 1);
    assert.equal(sliceChatForCurrentTurn(chat, 'regenerate').length, 1);
    assert.equal(sliceChatForCurrentTurn(chat, 'normal').length, 2);

    // 3 rotating lenses + opening snippet stripped of <think> and <hud>
    const d1 = buildFreshSwipeDirective({
        swipeIndex: 1,
        prevSwipeProse: '<think>draft</think>ฝนตกพรำลงบนหน้าต่างบานเก่าในยามค่ำคืน\n<hud>loc: ห้องนอน</hud>',
    });
    const d2 = buildFreshSwipeDirective({ swipeIndex: 2, prevSwipeProse: 'สวัสดีครับวันนี้เป็นอย่างไรบ้าง' });
    const d3 = buildFreshSwipeDirective({ swipeIndex: 3, prevSwipeProse: '' });
    assert.ok(d1.includes('Alternate Impulse'));
    assert.ok(d1.includes('Avoid opening with the same starting phrase ("ฝนตกพรำลงบนหน้าต่าง'));
    assert.ok(!d1.includes('draft'));
    assert.ok(!d1.includes('<hud>'));
    assert.ok(d2.includes('Alternate Focus'));
    assert.ok(d3.includes('Alternate Momentum'));

    // swipeBoost applies to Gemini / DeepSeek, capped safely
    const gemPayload = { model: 'gemini-4-helium' };
    applyModelSamplingToSettings(gemPayload, { family: 'gemini', variant: 'helium', swipeBoost: 0.1 });
    assert.equal(gemPayload.temperature, 1.1);

    const dsPayload = { model: 'deepseek-4.1' };
    applyModelSamplingToSettings(dsPayload, { family: 'deepseek', swipeBoost: 0.25 });
    assert.equal(dsPayload.temperature, 1.25);

    // Anthropic API rule: NEVER touch Claude temperature when thinking is active
    const claudeThink = { model: 'claude-opus-5.5' };
    applyModelSamplingToSettings(claudeThink, { family: 'claude', effortOverride: 'medium', swipeBoost: 0.15 });
    assert.equal(claudeThink.temperature, 1.0, 'Claude temperature must stay 1.0 when thinking is enabled');
});

test('v0.4.0 Standalone Auto-Pacer: auto-yields, 3-stage drip, ready pull-forward, timeline rollback, and calm-streak heartbeat', () => {
    const opp = { kind: 'person', depth: 'hidden', ouroboros_seed_en: 'Duke Vance is poisoning the water supply.' };

    // Auto-yields
    assert.equal(evaluateAutoPacer({ enabled: false, opposition: opp, botTurnCount: 10 }).status, 'disabled');
    assert.equal(evaluateAutoPacer({ ouroborosPresent: true, opposition: opp, botTurnCount: 10 }).status, 'yielded_ouroboros');
    assert.equal(evaluateAutoPacer({ beatMode: 'hold', opposition: opp, botTurnCount: 10 }).status, 'paused_beat');
    assert.equal(evaluateAutoPacer({ beatMode: 'drive', opposition: opp, botTurnCount: 10 }).status, 'paused_beat');
    assert.equal(evaluateAutoPacer({ beatMode: 'lust', opposition: opp, botTurnCount: 10 }).status, 'paused_beat');
    assert.equal(evaluateAutoPacer({ aycActive: true, opposition: opp, botTurnCount: 10 }).status, 'bypassed_ayc');

    // Deterministic schedule & 3-stage progression
    const chatId = 'chat-test-pacer-42';
    assert.equal(hashChatSeed(chatId), hashChatSeed(chatId));
    const sched = computeDripSchedule(chatId);
    assert.ok(sched.t1 >= 4 && sched.t1 <= 7);
    assert.ok(sched.gap2 >= 6 && sched.gap2 <= 10);
    assert.ok(sched.gap3 >= 8 && sched.gap3 <= 12);

    // Waiting before t1
    const wait1 = evaluateAutoPacer({ chatId, opposition: opp, botTurnCount: sched.t1 - 1 });
    assert.equal(wait1.applied, false);
    assert.equal(wait1.status, 'waiting_drip');

    // Stage 1 fires at t1
    const s1 = evaluateAutoPacer({ chatId, opposition: opp, botTurnCount: sched.t1 });
    assert.equal(s1.applied, true);
    assert.equal(s1.stage, 'foreshadow');
    assert.ok(s1.directive.includes('[Story Thread · Subtle Omen]'));
    assert.equal(s1.nextPacer.stage1Turn, sched.t1);

    // Stage 2 pulled forward immediately via beatMode === 'ready'
    const s2 = evaluateAutoPacer({ chatId, opposition: opp, beatMode: 'ready', botTurnCount: sched.t1 + 1, pacer: s1.nextPacer });
    assert.equal(s2.applied, true);
    assert.equal(s2.stage, 'pressure');
    assert.ok(s2.directive.includes('[Story Thread · Indirect Pressure]'));

    // Stage 3 fires at stage2Turn + gap3
    const s3 = evaluateAutoPacer({ chatId, opposition: opp, botTurnCount: s2.nextPacer.stage2Turn + sched.gap3, pacer: s2.nextPacer });
    assert.equal(s3.applied, true);
    assert.equal(s3.stage, 'reveal');
    assert.ok(s3.directive.includes('[Story Thread · Confrontation]'));

    // Timeline Rollback: stepping botTurnCount back to stage1Turn resets stage1/2/3 cleanly
    const rolled = evaluateAutoPacer({ chatId, opposition: opp, botTurnCount: sched.t1 - 1, pacer: s3.nextPacer });
    assert.equal(rolled.rolledBack, true);
    assert.equal(rolled.nextPacer.stage1Turn, null);
    assert.equal(rolled.nextPacer.stage2Turn, null);
    assert.equal(rolled.nextPacer.stage3Turn, null);

    // Calm-Streak Heartbeat (>= 7 quiet turns without loc change) + cooldown
    const quietChat = Array.from({ length: 7 }, (_, i) => ({
        is_user: false,
        mes: i === 0 ? 'ในห้องโถง\n<hud>loc: ห้องโถง</hud>' : 'ยังคงคุยกันต่อ',
    }));
    const pulse = evaluateAutoPacer({ chat: quietChat, botTurnCount: 7, hudEnabled: true });
    assert.equal(pulse.applied, true);
    assert.equal(pulse.stage, 'pulse');
    assert.ok(pulse.directive.includes('[Scene Pulse]'));
    assert.equal(pulse.nextPacer.lastPulseTurn, 7);

    // Cooldown prevents firing again on turn 8
    const cool = evaluateAutoPacer({ chat: [...quietChat, { is_user: false, mes: 'คุยต่อ' }], botTurnCount: 8, hudEnabled: true, pacer: pulse.nextPacer });
    assert.equal(cool.applied, false);
    assert.equal(cool.status, 'idle');
});
