import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    VERSION,
    INHERIT,
    TOGGLE_DEFS,
    RHYTHM_TOGGLE_KEYS,
    applyCadenceToPromptMessages,
    buildPublicWorldContext,
    composeZoneA,
    composeZoneC,
    exportConfigBundle,
    importConfigBundle,
    resolveEffectiveConfig,
    resolveParentScopeValue,
    resolveWorldData,
    sanitizeBotEntry,
    sanitizeChatMeta,
    sanitizeSpeechMatrix,
} from '../lib.js';
import {
    COURT_REGISTER_BASE,
    COURT_REGISTER_FAMILIES,
    LENGTH_PROMPTS,
    SCENE_CUE_PROMPT,
    SENTINEL_A,
    SENTINEL_C,
    buildCourtRegisterBlock,
    buildSceneBreakDirective,
    hasSceneCueInput,
} from '../prompts.js';
import { ANTIRUT_RULES, cleanProseForRut, detectStructuralRuts, evaluateAntiRut } from '../antirut.js';
import { parseSceneCuesFromText } from '../hud.js';
import { buildPreflightPrompts, parsePreflightResponse } from '../preflight.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const questionRut = mes => detectStructuralRuts([{ mes }, { mes }]).triggered.includes('question_ending');

test('Court Register inherits on legacy records and follows the three scopes', () => {
    const legacyBot = sanitizeBotEntry({});
    const legacyChat = sanitizeChatMeta({});
    assert.equal(legacyBot.toggles.courtRegister, INHERIT);
    assert.equal(legacyChat.toggles.courtRegister, INHERIT);
    assert.equal(legacyBot.speechMatrix, '');
    assert.equal(legacyChat.speechMatrix, null);
    assert.equal(resolveEffectiveConfig({ bot: legacyBot.toggles, chat: legacyChat.toggles }).effective.courtRegister, 'off');

    const global = { courtRegister: 'auto' };
    const bot = { courtRegister: 'western' };
    const chat = { courtRegister: 'off' };
    assert.equal(resolveEffectiveConfig({ global }).effective.courtRegister, 'auto');
    assert.equal(resolveEffectiveConfig({ global, bot }).effective.courtRegister, 'western');
    assert.equal(resolveEffectiveConfig({ global, bot, chat }).effective.courtRegister, 'off');
    assert.equal(resolveEffectiveConfig({ global, bot, chat: legacyChat.toggles }).effective.courtRegister, 'western');

    const parent = { globalToggles: global, botToggles: bot };
    assert.equal(resolveParentScopeValue('courtRegister', { ...parent, scope: 'global' }), undefined);
    assert.equal(resolveParentScopeValue('courtRegister', { ...parent, scope: 'bot' }), 'auto');
    assert.equal(resolveParentScopeValue('courtRegister', { ...parent, scope: 'chat' }), 'western');
    assert.equal(resolveParentScopeValue('courtRegister', { ...parent, botToggles: legacyBot.toggles }), 'auto');
});

test('Speech Matrix sanitizes multiline input, enforces caps and survives settings export/import', () => {
    const raw = '  World — Court;  \r\n\r\n ; \r\n ผู้เล่น – THE PLAYER  ';
    const clean = 'World - Court\n{{user}} - {{user}}';
    assert.equal(sanitizeSpeechMatrix(raw), clean);
    assert.equal(sanitizeSpeechMatrix(['ignored']), '');
    assert.equal(sanitizeSpeechMatrix('x\n'.repeat(10)), 'x\n'.repeat(5) + 'x');
    assert.equal(sanitizeSpeechMatrix('x'.repeat(455)).length, 450);
    assert.equal(sanitizeSpeechMatrix('x'.repeat(449) + '🙂').length, 449);

    const bundle = exportConfigBundle({ bots: { 'court.png': { speechMatrix: raw, toggles: { courtRegister: 'western' } } } });
    assert.equal(bundle.settings.bots['court.png'].speechMatrix, clean);
    const bot = importConfigBundle(JSON.stringify(bundle)).bots['court.png'];
    assert.equal(bot.speechMatrix, clean);
    assert.equal(bot.toggles.courtRegister, 'western');

    const chat = sanitizeChatMeta({ speechMatrix: '  Captain -> the player; ' });
    assert.equal(resolveWorldData(bot, chat).speechMatrix, 'Captain -> {{user}}');
    assert.equal(resolveWorldData(bot, { speechMatrix: ' ; ' }).speechMatrix, clean);
});

test('Public world context includes the sanitized matrix and excludes hidden opposition', () => {
    const context = buildPublicWorldContext({
        resolved: resolveEffectiveConfig({ global: { courtRegister: 'auto' } }),
        world: {
            speechMatrix: 'Duke — ผู้เล่น;',
            opposition: { depth: 'hidden', zone_a_text: 'hidden surface', ouroboros_seed_en: 'hidden seed' },
        },
    });
    assert.equal(context.speechMatrix, 'Duke - {{user}}');
    assert.equal(context.toggles.courtRegister, 'auto');
    assert.equal(context.hasPreflight, true);
    assert.equal(context.oppositionSurface, '');
    assert.doesNotMatch(JSON.stringify(context), /hidden surface|hidden seed|ouroboros_seed_en/);
});

test('Zone A inserts exactly one court family after World Grounding and has a zero-byte off gate', () => {
    const legacy = resolveEffectiveConfig();
    const { courtRegister, ...oldEffective } = legacy.effective;
    const grounding = { setting: 'Palace' };
    const baseline = composeZoneA({ effective: oldEffective }, { grounding });
    const speechMatrix = 'My Lord — the player;';
    assert.equal(courtRegister, 'off');
    assert.equal(composeZoneA(legacy, { grounding, speechMatrix }), baseline);
    for (const invalid of [undefined, null, '', 'off', 'inherit', 'constructor']) {
        assert.equal(buildCourtRegisterBlock(invalid, speechMatrix), '');
    }

    for (const [family, rule] of Object.entries(COURT_REGISTER_FAMILIES)) {
        const resolved = resolveEffectiveConfig({ global: { courtRegister: family } });
        const zoneA = composeZoneA(resolved, { grounding, speechMatrix });
        const groundingIndex = zoneA.indexOf('# World Grounding');
        assert.ok(groundingIndex >= 0 && groundingIndex < zoneA.indexOf(COURT_REGISTER_BASE));
        assert.ok(zoneA.includes(rule));
        assert.ok(zoneA.includes('[Speech Matrix]\nMy Lord - {{user}}'));
        for (const [other, otherRule] of Object.entries(COURT_REGISTER_FAMILIES)) {
            if (other !== family) assert.ok(!zoneA.includes(otherRule), other);
        }
        assert.ok(!buildCourtRegisterBlock(family, ' ; ').includes('[Speech Matrix]'));
    }

    const western = buildCourtRegisterBlock('western');
    assert.match(western, /Thai titles OR English honorifics/);
    assert.match(western, /Your Majesty\/Highness\/Grace when addressing directly; His\/Her when referring in 3rd person; My Lord\/Lady for nobles/);
    assert.match(western, /พ่ะย่ะค่ะ\/เพคะ\/หม่อมฉัน.*ทรง.*non-royals or oneself/);

    const messages = [{ role: 'system', content: 'A different preset' }];
    const result = applyCadenceToPromptMessages(messages, { zoneA: baseline + western });
    assert.equal(result.yielded, true);
    assert.equal(messages[0].content, 'A different preset');
});

test('Pre-Flight asks for conservative register detection and discards inactive or invalid matrices', () => {
    const { system } = buildPreflightPrompts({ coveragePct: 100, packetText: 'A modern office comedy.' });
    assert.match(system, /"courtRegister": "off" \| "auto" \| "western" \| "chinese" \| "japanese" \| "thai"/);
    assert.match(system, /speech_matrix to "" for modern, equal-status, office, school, or slice-of-life/);
    assert.match(system, /greeting and dialogue examples/);
    assert.match(system, /spoiler-free information/);
    assert.match(system, /under 150 words/);
    const analyze = (courtRegister, speech_matrix) =>
        parsePreflightResponse(JSON.stringify({ toggles: { courtRegister }, speech_matrix }));
    for (const invalid of [undefined, 'inherit', 'WESTERN', ['western'], ' western ']) {
        const parsed = analyze(invalid, 'stale matrix');
        assert.equal(parsed.toggles.courtRegister, undefined);
        assert.equal(parsed.speech_matrix, '');
    }
    assert.equal(analyze('off', 'stale matrix').speech_matrix, '');
    assert.equal(analyze('off').toggles.courtRegister, 'off');
    const parsed = analyze('western', 'World — My Lord;\n\n Duke -> ผู้เล่น – the player\n' + 'x'.repeat(450));
    assert.equal(parsed.toggles.courtRegister, 'western');
    assert.ok(parsed.speech_matrix.startsWith('World - My Lord\nDuke -> {{user}} - {{user}}\n'));
    assert.equal(parsed.speech_matrix.length, 450);
    assert.equal(analyze('thai', 'x\n'.repeat(9)).speech_matrix.split('\n').length, 6);
});

test('Anti-Rut recognizes formal Thai endings, particles and late dialogue, excluding HUD and cue blocks', () => {
    for (const ending of [
        '?', '？', 'ไหม', 'มั้ย', 'เหรอ', 'หรือเปล่า', 'ใช่ไหม', 'งั้นเหรอ', 'รึเปล่า', 'ล่ะ',
        'เช่นไร', 'อย่างไร', 'ยังไง', 'สิ่งใด', 'อะไร', 'ผู้ใด', 'ใคร', 'เหตุใด', 'ทำไม', 'เมื่อใด',
        'เมื่อไหร่', 'ที่ไหน', 'ไหน', 'เล่า', 'หรือไม่', 'หรือยัง', 'หรือไร', 'หรือกระไร', 'หรือ',
    ]) {
        assert.ok(questionRut('เขาเอ่ย ' + ending), ending);
    }
    for (const particle of ['ครับ', 'ค่ะ', 'คะ', 'นะ', 'น่ะ', 'สิ', 'ขอรับ', 'เจ้าค่ะ', 'เพคะ', 'พ่ะย่ะค่ะ', 'พระเจ้าค่ะ']) {
        assert.ok(questionRut('「จะให้ข้าทำเช่นไร' + particle + '…」'), particle);
    }
    const action = 'เขาเก็บจดหมายใส่ลิ้นชักและหมุนกุญแจเสียบลงไป'.repeat(6);
    assert.ok(action.length >= 200 && action.length <= 300);
    assert.ok(questionRut('“พระองค์จะเสด็จหรือไม่พ่ะย่ะค่ะ”\n\n' + action));
    assert.ok(!questionRut('“พระองค์จะเสด็จหรือไม่พ่ะย่ะค่ะ”\n\n' + action.repeat(2)));
    assert.ok(!questionRut('เขาจะอยู่หรือจากไปก็เป็นเรื่องของเขา'));
    assert.ok(!questionRut('“ท่านจะอยู่หรือจะไปก็ตามสบายขอรับ”'));
    const hidden = '\n<hud>loc: ที่ไหน?</hud>\n<cad_cue>\nA|อยู่ต่อหรือไม่|ลองถามดู?\n</cad_cue>';
    assert.equal(cleanProseForRut('เขาปิดประตู' + hidden), 'เขาปิดประตู');
    assert.ok(!questionRut('เขาปิดประตู' + hidden));
    assert.ok(questionRut('เขาจะกลับเมื่อใดขอรับ' + hidden));
});

test('Anti-Rut measures from the end of long dialogue and filters Thai declarative endings', () => {
    const leadIn = 'ข้าตรวจตราบัญชีที่ส่งมาจากชายแดนตลอดทั้งคืน '.repeat(5);
    const speech = '“' + leadIn + 'แล้วท่านจะให้ข้าทำเช่นไรขอรับ”';
    const action = 'เขาพับเอกสารใส่ลิ้นชักก่อนเดินกลับมาที่โต๊ะ'.repeat(6);
    assert.ok(speech.length > 180 && action.length >= 220 && action.length <= 300);
    assert.ok(speech.length + action.length > 380);
    assert.ok(questionRut(speech + '\n\n' + action));
    assert.ok(!questionRut(speech + '\n\n' + action.repeat(2)));

    for (const statement of [
        'เขาไม่ได้พูดอะไร', 'นางไม่เอ่ยสิ่งใด', 'ในห้องนี้ไม่มีใคร',
        'เขาไม่เคยก้มหัวให้ผู้ใด', 'เขานั่งลงแล้วเริ่มเล่า',
    ]) {
        assert.equal(questionRut(statement), false, statement);
        assert.equal(questionRut('“' + statement + 'ค่ะ”\n\n' + action), false, statement);
    }
    for (const question of [
        'เจ้าต้องการสิ่งใด', 'นั่นผู้ใด', 'แล้วท่านเล่า', 'จะทำเช่นไรเล่า',
        'เหตุใดเจ้าจึงไม่พูดอะไร', 'เจ้าไม่เอ่ยสิ่งใดหรือ', 'เขาไม่ได้พูดอะไร？',
    ]) {
        assert.ok(questionRut(question), question);
        assert.ok(questionRut('“' + question + '”\n\n' + action), question);
    }
});

test('Repeated questions get the first nudge on consecutive turns and length reminders keep their contracts', () => {
    assert.equal(ANTIRUT_RULES[0].id, 'question_ending');
    assert.equal(ANTIRUT_RULES[0].cooldown, 1);
    assert.equal(ANTIRUT_RULES[1].id, 'stalled_opening');

    const chat = [{ mes: 'เขาชะงัก “จริงหรือขอรับ”' }, { mes: 'เธอนิ่ง “จะทำเช่นไรเพคะ”' }];
    const first = evaluateAntiRut({ chat, turnNumber: 2 });
    assert.equal(first.ruleId, 'question_ending');
    assert.deepEqual(first.triggered, ['question_ending', 'stalled_opening']);
    assert.equal(evaluateAntiRut({ chat, turnNumber: 3, cooldowns: first.nextCooldowns }).ruleId, 'question_ending');

    for (const length of ['flow', 'novel', 'full']) {
        const reminder = LENGTH_PROMPTS[length].zoneCReminder;
        assert.match(reminder, /do not default to a closing question/);
        assert.match(reminder, /never writing for {{user}}/);
        assert.ok(reminder.includes(length === 'flow' ? 'do not shrink' : 'Do NOT shrink'));
    }
    assert.match(LENGTH_PROMPTS.novel.zoneCReminder, /6-8 substantive narrative paragraphs \(3-5 sentences each/);
    assert.match(LENGTH_PROMPTS.full.zoneCReminder, /9-12 substantive narrative paragraphs \(4-6 sentences each/);
});

test('Scene Cue requests four lines and its example parses as three actions and one consequential wildcard', () => {
    assert.match(SCENE_CUE_PROMPT, /exactly 4 lines.*3 Action lines \(A\) and 1 Wildcard line \(W\)/);
    assert.match(SCENE_CUE_PROMPT, /press\/escalate\/probe, hold\/deflect\/conceal, and pivot/);
    assert.match(SCENE_CUE_PROMPT, /agree-vs-refuse binary/);
    assert.match(SCENE_CUE_PROMPT, /max 15 words per move.*never scripted dialogue/);
    assert.match(SCENE_CUE_PROMPT, /consequential diegetic disruption/);
    assert.match(SCENE_CUE_PROMPT, /intrusion or summons, exposed evidence or sudden discovery, and a hard deadline/);
    assert.match(SCENE_CUE_PROMPT, /No ignorable micro-flavor/);
    assert.match(SCENE_CUE_PROMPT, /mandatory scene-shifting beat/);
    assert.doesNotMatch(SCENE_CUE_PROMPT, /Ice melts/i);
    const example = SCENE_CUE_PROMPT.match(/<cad_cue>\n[^]*<\/cad_cue>/)?.[0];
    const parsed = parseSceneCuesFromText(example);
    assert.equal(parsed.count, 4);
    assert.equal(parsed.actions.length, 3);
    assert.equal(parsed.wildcard.type, 'W');
    assert.match(parsed.wildcard.move, /emergency summons/);
});

test('Scene Break is a cue-triggered Zone C directive and Impersonate ignores it', () => {
    for (const input of [null, 'ordinary input', 'Scene Cue: bells', '[Scene Cue:]', '[Scene Cue: incomplete']) {
        assert.equal(hasSceneCueInput(input), false);
        assert.equal(buildSceneBreakDirective(input), '');
    }
    const cue = 'Continue. [sCeNe CuE: The bailiff seals the room]';
    assert.equal(hasSceneCueInput(cue), true);
    const directive = buildSceneBreakDirective(cue);
    assert.match(directive, /^\[Scene Break Active\]\n/);
    assert.match(directive, /interrupt the prior conversation loop.*immediate concrete reactions/);
    assert.match(directive, /Never attribute this external event to {{user}}/);

    const resolved = resolveEffectiveConfig();
    const zoneA = composeZoneA(resolved);
    const normalZoneC = composeZoneC(resolved);
    assert.equal(composeZoneC(resolved, { extraBlocks: [buildSceneBreakDirective('Continue.')] }), normalZoneC);
    assert.equal(composeZoneC(resolved, { isImpersonate: true, extraBlocks: [directive] }),
        composeZoneC(resolved, { isImpersonate: true }));
    const zoneC = composeZoneC(resolved, { extraBlocks: [directive] });
    const messages = [
        { role: 'system', content: SENTINEL_A },
        { role: 'user', content: cue },
        { role: 'system', content: SENTINEL_C },
    ];
    applyCadenceToPromptMessages(messages, { zoneA, zoneC });
    assert.equal(messages[0].content, zoneA);
    assert.doesNotMatch(messages[0].content, /\[Scene Break Active\]/);
    assert.equal(messages[1].content, cue);
    assert.ok(messages[2].content.endsWith(directive));

    const runtime = read('index.js');
    assert.match(runtime, /const lastUserMessage = getLastUserMessageText\(chatForTurn\);/);
    assert.match(runtime, /if \(!isImpersonate && hasSceneCueInput\(lastUserMessage\)\) \{\s*extraBlocks\.push\(buildSceneBreakDirective\(lastUserMessage\)\);/);
});

test('Blank Scene Cues never trigger a Scene Break, even with stray closing brackets', () => {
    for (const blank of ['[Scene Cue:   ]', '[Scene Cue:\t ]', '[Scene Cue:\r\n ]', '[Scene Cue: ] pending]']) {
        assert.equal(hasSceneCueInput(blank), false, blank);
        assert.equal(buildSceneBreakDirective(blank), '', blank);
    }
    assert.ok(hasSceneCueInput('[Scene Cue: ] Continue [Scene Cue:\tA guard enters ]'));
});

test('World and Pre-Flight UI use scoped settings, short options and WebKit-safe layout', () => {
    const def = TOGGLE_DEFS.find(item => item.key === 'courtRegister');
    assert.deepEqual(def.options.map(o => [o.value, o.label]), [
        ['off', 'ปิด'], ['auto', 'เปิด·ตามโลก'], ['western', 'ตะวันตก'],
        ['chinese', 'จีนโบราณ'], ['japanese', 'ญี่ปุ่นโบราณ'], ['thai', 'ไทยพีเรียด'],
    ]);
    assert.ok(def.hint);
    assert.ok(RHYTHM_TOGGLE_KEYS.includes(def.key));

    const ui = read('ui.js');
    assert.match(ui, /<small class="cad-hint" data-cad-global-hint/);
    assert.match(ui, /<textarea id="cad_speech_matrix" class="text_pole cad-textarea cad-autogrow" rows="4"/);
    assert.match(ui, /editSpeechMatrix \|\| world\.speechMatrix \|\| resolved\.effective\.courtRegister !== 'off'/);
    assert.match(ui, /id="cad_clear_speech_matrix"/);
    assert.match(ui, /cm\.speechMatrix = speechMatrix \|\| null;[\s\S]+?emitPreflightSaved/);
    assert.match(ui, /\(targetScope === 'chat' \? chatMeta : botEntry\)\?\.speechMatrix/);
    assert.match(ui, /id="cad_pf_speech_matrix"/);
    assert.match(ui, /if \(pickRegister\) \{\s*entry\.toggles\.courtRegister = courtRegister;\s*entry\.speechMatrix = speechMatrix;/);
    assert.match(ui, /if \(pickRegister\) \{\s*cm\.toggles\.courtRegister = courtRegister;\s*cm\.speechMatrix = speechMatrix \|\| null;/);
    assert.match(ui, /3 Action \+ 1 Wildcard \(<cad_cue>\)/);
    assert.match(ui, /const actionsHtml = actions\.map\(/);

    const css = read('style.css');
    assert.match(css, /#cad_settings \{\s*contain: inline-size;\s*max-width: 100%;\s*overflow-wrap: anywhere;/);
    assert.match(css, /\.cad-select,\s*\.cad-input \{\s*flex: 1\.5 1 0;\s*width: 0;\s*min-width: 0;/);
    assert.match(css, /\.cad-textarea\.cad-autogrow \{[^}]*box-sizing: border-box;[^}]*overflow-wrap: anywhere;/);
    for (const selector of ['move', 'sub']) {
        const style = css.match(new RegExp('\\.cad-cue-' + selector + ' \\{([^}]*)\\}'))?.[1];
        assert.match(style, /min-width: 0;[^]*overflow-wrap: anywhere;/);
        assert.doesNotMatch(style, /line-clamp|overflow: hidden/);
    }
});

test('Pre-Flight preserves explicit overwrite choices across render and resets for a new result', () => {
    const ui = read('ui.js');
    assert.match(ui, /let preflightState = \{[^}]*pickRegister: null,/);
    assert.match(ui, /id="cad_pf_pick_register" \$\{\(preflightState\.pickRegister \?\? !hasManualMatrix\) \? 'checked' : ''\}/);
    assert.match(ui, /querySelector\('#cad_pf_pick_register'\)\?\.addEventListener\('change', e => \{ preflightState\.pickRegister = e\.target\.checked;/);
    assert.match(ui, /const pickRegister = courtRegister && \(preflightState\.pickRegister \?\? !hasManualMatrix\);/);
    assert.match(ui, /preflightState\.result = parsed;[^{}]*preflightState\.pickRegister = null;/);
    assert.match(ui, /function openPreflightSubView\(\) \{[^}]*preflightState\.pickRegister = null;/);
    assert.match(ui, /<summary>ผังสรรพนาม \(Speech Matrix · \$\{activeScope === 'chat' \? 'แชทนี้' : 'บอทนี้'\}\)<\/summary>/);
});

test('v0.5.16 prompt strings are free of U+2014 and release versions agree', () => {
    const prompts = [
        COURT_REGISTER_BASE,
        ...Object.values(COURT_REGISTER_FAMILIES),
        buildCourtRegisterBlock('western', 'World — the player'),
        ...Object.values(LENGTH_PROMPTS).map(entry => entry.zoneCReminder),
        ANTIRUT_RULES[0].nudge,
        SCENE_CUE_PROMPT,
        buildSceneBreakDirective('[Scene Cue: Bell rings]'),
        buildPreflightPrompts({ coveragePct: 100 }).system,
        sanitizeSpeechMatrix('King — Duke – the player;'),
    ];
    for (const prompt of prompts) assert.doesNotMatch(prompt, /\u2014/u);
    assert.equal(VERSION, '0.5.16');
    assert.equal(JSON.parse(read('manifest.json')).version, VERSION);
    assert.equal(JSON.parse(read('package.json')).version, VERSION);
    assert.ok(read('AGENTS.md').includes('version **' + VERSION + '**'));
    assert.ok(read('README.md').startsWith('# Cadence v' + VERSION));
});
