import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { VERSION, exportConfigBundle, importConfigBundle, sanitizeChatMeta, sanitizeSettings } from '../lib.js';
import { buildCourtRegisterBlock } from '../prompts.js';
import {
    analyzeGreetingSource, buildGreetingTranslatePrompts, cleanTranslatedGreeting,
    hasGreetingWorldContext, hashGreetingText, validateTranslatedGreeting,
} from '../greeting-translator.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('source pre-checks count visible Thai text separately from macros and opening-screen code', () => {
    assert.equal(analyzeGreetingSource(' \n\t').isEmpty, true);
    assert.equal(analyzeGreetingSource(null).thaiRatio, 0);
    const thai = analyzeGreetingSource('<details>Hello สวัสดีค่ะ ยินดีต้อนรับเข้าสู่ปราสาทของเรา คืนนี้หิมะตกหนักมาก</details>');
    assert.equal(thai.isEmpty, false);
    assert.ok(thai.thaiRatio >= 0.55);
    assert.equal(thai.looksLikeShellOnly, false);

    const shell = '<!-- ไทย '.repeat(15) + '--><STYLE media="screen">body { color: red; }</STYLE>'
        + '<script>console.log("Long opening screen script");</script><div class="screen">Go</div>'
        + '{{user}}{{char}}<details open><hud></hud><cad_cue></cad_cue>'
        + '<UpdateVariable></UpdateVariable>[STATUS]</details>\n```css\nbody { padding: 4px; }\n```';
    const { isEmpty, looksLikeShellOnly, thaiRatio, markers } = analyzeGreetingSource(shell);
    assert.equal(isEmpty, false);
    assert.equal(looksLikeShellOnly, true);
    assert.equal(thaiRatio, 0);
    assert.deepEqual(markers.macros, { user: 1, char: 1 });
    assert.deepEqual(Object.keys(markers.tags), ['style', 'script', 'details', 'hud', 'cad_cue', 'updatevariable']);
    for (const tag of Object.values(markers.tags)) {
        assert.deepEqual(tag, { open: 1, close: 1, selfClosing: 0, unbalanced: false });
    }
    assert.deepEqual(markers.codeFences, { open: 1, close: 1 });
    assert.equal(markers.status, 1);
});

test('translation prompt contains only relevant world and voice guidance', () => {
    const { system, user } = buildGreetingTranslatePrompts({
        sourceText: '<div>Hello {{user}}</div>',
        grounding: { theme_tone: 'Formal tragedy', period_era: 'Late medieval', setting: 'Glass palace', logic_boundaries: 'No magic' },
        worldFabric: {
            card_kind: 'world', social_strata: 'Merchant princes', culture_naming: 'Given name first', protagonist_hooks: 'Exiled envoy',
            opposition: { ouroboros_seed_en: 'hidden-seed' },
        },
        courtRegister: 'western',
        speechMatrix: 'Queen -> {{user}}: Your Majesty',
        toggles: { writingStyle: 'court', rawLanguage: 'heated', pov: 'third', length: 'full', hudBundle: 'rpg' },
        opposition: { zone_a_text: 'secret-atmosphere', ouroboros_seed_en: 'hidden-seed' },
        cardContext: 'Skip this fallback',
    });
    assert.equal(user, '<div>Hello {{user}}</div>');
    for (const value of [
        'Formal tragedy', 'Late medieval', 'Glass palace', 'No magic', 'Merchant princes', 'Given name first',
        'Exiled envoy', 'Court Intrigue', 'tempers', 'third-person', 'under 150 words', 'pro-drop',
        '[Localization Mode: Native Thai Fiction]', 'original paragraph and scene order',
        'Never copy English-inflected pronoun macros', 'strictly verbatim', '[STATUS]', '<UpdateVariable>',
    ]) assert.ok(system.includes(value), value);
    assert.ok(system.includes(buildCourtRegisterBlock('western', 'Queen -> {{user}}: Your Majesty')));
    assert.doesNotMatch(system + user, /\u2014|hidden-seed|secret-atmosphere|Skip this fallback|turn length|scene cue|<hud> block with|substantive narrative paragraphs/i);
    assert.doesNotMatch(read('greeting-translator.js'), /composeZoneA|\u2014/);
});

test('register block is conditional and context fallback is stripped and capped', () => {
    const bare = {
        sourceText: 'Welcome!',
        grounding: {},
        worldFabric: { card_kind: 'character' },
        courtRegister: 'off',
        cardContext: '<!-- secret --><style>.hidden { color:red }</style><script>foo()</script><p>Merchant guild.</p>' + 'x'.repeat(1600),
    };
    const { system } = buildGreetingTranslatePrompts(bare);
    assert.equal(hasGreetingWorldContext(bare), false);
    assert.match(system, /\[Card context\]\nMerchant guild\./);
    assert.doesNotMatch(system, /<p>|\.hidden|foo\(\)|secret|Hierarchy & Register Protocol|Speech Matrix/);
    assert.equal(system.split('[Card context]\n')[1].length, 1200);
    assert.match(buildGreetingTranslatePrompts({ ...bare, courtRegister: 'thai' }).system, /Hierarchy & Register Protocol/);
    const matrix = { ...bare, speechMatrix: 'Captain -> {{char}}: ท่าน' };
    assert.equal(hasGreetingWorldContext(matrix), true);
    assert.match(buildGreetingTranslatePrompts(matrix).system, /\[Speech Matrix\]\nCaptain/);
    assert.doesNotMatch(buildGreetingTranslatePrompts(matrix).system, /\[Card context\]/);
});

test('cleaning removes thinking and preserves greeting structures without repairs', () => {
    const protectedText = '<style>.x { color: red; }</style><hud>hp: 0/10</hud>{{user}} {{char}}'
        + '\n[STATUS]<details><cad_cue></cad_cue><UpdateVariable></UpdateVariable></details>\n~~~txt\nSample code\n~~~';
    assert.equal(cleanTranslatedGreeting(`<think>discard</think> \n${protectedText} \n`), protectedText);
    const source = 'The sentry crossed the cold stone hall and turned toward the gates. '.repeat(5) + protectedText;
    assert.deepEqual(validateTranslatedGreeting(source, 'เสียงฝีเท้าดังก้องไปตามระเบียงหินในความเงียบยามค่ำคืน '.repeat(5) + protectedText), []);
    const broken = '<style>.x { color:red; }\n```\nunfinished';
    const warnings = validateTranslatedGreeting(source, broken);
    for (const value of ['สั้นกว่า', '{{user}}', '{{char}}', '<style>', '<hud>', '<details>', '<cad_cue>', '<UpdateVariable>', 'บล็อกโค้ด', '[STATUS]']) {
        assert.ok(warnings.some(warning => warning.includes(value)), value);
    }
    assert.ok(validateTranslatedGreeting(source, ' \n').includes('ผลแปลว่าง'));
    assert.ok(validateTranslatedGreeting('Hello <details>friend</details>', 'สวัสดี </details>เพื่อน<details>').some(warning => warning.includes('<details>')));
    assert.deepEqual(validateTranslatedGreeting('Hello {{user}}', 'สวัสดี {{user}} {{user}}'), []);
});

test('backup schema sanitizes independently by swipe and stays out of config bundles', () => {
    assert.equal(hashGreetingText(''), '811c9dc5');
    assert.equal(hashGreetingText('hello'), '4f9f2cab');
    assert.match(hashGreetingText('สวัสดี'), /^[0-9a-f]{8}$/);
    assert.notEqual(hashGreetingText('สวัสดี'), hashGreetingText('สวัสดี '));
    const backup = { original: '  Hello\n', appliedHash: hashGreetingText('สวัสดี'), profileLabel: 'Gemini', translatedAt: 123 };
    const greetingBackups = JSON.parse(JSON.stringify({
        0: backup, 1: { ...backup, original: 'Alternate' },
        2: { ...backup, original: 0 }, 3: { ...backup, translatedAt: '123' },
        4: { ...backup, appliedHash: 'bad' }, 5: { ...backup, profileLabel: false },
        6: { ...backup, appliedHash: Number(backup.appliedHash) }, '01': backup, '-1': backup,
    }));
    Object.defineProperty(greetingBackups, '__proto__', { enumerable: true, value: backup });
    const meta = sanitizeChatMeta({ greetingBackups, futureField: { preserved: true }, beatMode: 'hold' });
    assert.deepEqual(meta.greetingBackups, { 0: backup, 1: { ...backup, original: 'Alternate' } });
    assert.deepEqual(meta.futureField, { preserved: true });
    assert.equal(meta.beatMode, 'hold');
    assert.notEqual(meta.greetingBackups[0], greetingBackups[0]);
    assert.deepEqual(sanitizeChatMeta({}).greetingBackups, {});
    assert.equal(sanitizeSettings({}).translateProfile, 'main');

    const config = exportConfigBundle({ translateProfile: 'th-profile', preflightProfile: 'pf', oppositionProfile: 'opp', greetingBackups });
    assert.equal(Object.hasOwn(config.settings, 'greetingBackups'), false);
    const settings = importConfigBundle(JSON.stringify(config));
    assert.equal(settings.translateProfile, 'th-profile');
    assert.equal(settings.preflightProfile, 'pf');
    assert.equal(settings.oppositionProfile, 'opp');
});

test('runtime uses selected profile, edits only active swipe, and guards restore and stale drafts', async t => {
    const original = 'My Lord, the watch has reported a fire at the city gate.';
    const first = { mes: original, swipes: [original, 'Alternate greeting'] };
    const chat = [first, { is_user: true, mes: 'Keep this message' }];
    const char = { avatar: 'npc.png', name: 'Guard', first_mes: original, description: '<style>ignored</style>Palace watchman' };
    const saves = [];
    const renders = [];
    const requests = [];
    let chatId = 'alpha';
    let failSave = false;
    const context = {
        getCurrentChatId: () => chatId,
        characterId: 0,
        characters: [char],
        chat,
        chatMetadata: { cadence: { unrelated: 'preserved' } },
        extensionSettings: { cadence: { translateProfile: 'gemini' } },
        saveChat() {
            if (failSave) throw new Error('Save failed');
            saves.push(structuredClone({ chat, metadata: context.chatMetadata }));
        },
        updateMessageBlock: (index, msg) => renders.push([index, msg.mes]),
        ConnectionManagerRequestService: {
            getSupportedProfiles: () => [{ id: 'gemini', name: 'Gemini' }],
            sendRequest: async (...args) => {
                requests.push(args);
                return { content: '<think>draft</think>นายท่าน ยามพบไฟไหม้ประตูเมืองขอรับ' };
            },
        },
    };
    globalThis.jQuery = () => {};
    globalThis.SillyTavern = { getContext: () => context };
    t.after(() => {
        delete globalThis.jQuery;
        delete globalThis.SillyTavern;
    });
    const runtime = await import('../index.js');
    const { getActiveGreeting, runGreetingTranslation, applyGreetingTranslation, restoreGreetingBackup } = runtime;
    const greeting = getActiveGreeting();
    const preview = await runGreetingTranslation(greeting);
    assert.equal(saves.length, 0);
    assert.equal(first.mes, original);
    assert.equal(greeting.swipeId, 0);
    assert.equal(preview.sourceText, original);
    assert.doesNotMatch(preview.text, /think/);
    assert.equal(requests[0][0], 'gemini');
    assert.equal(requests[0][2], 16384);
    assert.deepEqual(requests[0][4], { temperature: 0.7, reasoning_effort: 'low' });
    assert.match(requests[0][1][0].content, /Palace watchman/);

    const edited = { ...preview, text: 'นายท่าน เกิดไฟไหม้ที่ประตูเมือง!' };
    await applyGreetingTranslation(greeting, edited);
    assert.equal(first.mes, edited.text);
    assert.deepEqual(first.swipes, [edited.text, 'Alternate greeting']);
    assert.equal(first.swipe_id, undefined);
    assert.equal(char.first_mes, original);
    assert.equal(chat[1].mes, 'Keep this message');
    assert.equal(saves[0].metadata.cadence.greetingBackups[0].original, original);
    assert.equal(saves[0].metadata.cadence.unrelated, 'preserved');
    assert.deepEqual(renders[0], [0, edited.text]);
    assert.equal(getActiveGreeting().isModifiedSinceApply, false);

    const retranslation = await runGreetingTranslation(getActiveGreeting());
    assert.equal(requests[1][1][1].content, original);
    await applyGreetingTranslation(getActiveGreeting(), retranslation);
    assert.equal(getActiveGreeting().backup.original, original);
    const savedFirst = first.mes;

    first.swipe_id = 1;
    first.mes = first.swipes[1];
    const alt = getActiveGreeting();
    assert.equal(alt.backup, null);
    chatId = 'beta';
    await assert.rejects(applyGreetingTranslation(alt, preview), /Greeting เปลี่ยนไปแล้ว/);
    chatId = 'alpha';
    failSave = true;
    await assert.rejects(applyGreetingTranslation(alt, preview), /Save failed/);
    assert.equal(first.mes, 'Alternate greeting');
    assert.equal(first.swipes[1], 'Alternate greeting');
    assert.equal(getActiveGreeting().backup, null);
    failSave = false;
    await applyGreetingTranslation(alt, { ...preview, text: 'คำทักทายสำรอง' });
    assert.equal(first.swipe_id, 1);
    assert.equal(first.swipes[0], savedFirst);
    assert.equal(getActiveGreeting().backup.original, 'Alternate greeting');
    first.mes = 'แก้ด้วยมือ';
    const manual = getActiveGreeting();
    assert.equal(manual.isModifiedSinceApply, true);
    assert.equal(await restoreGreetingBackup(manual), false);
    assert.equal(first.mes, 'แก้ด้วยมือ');
    assert.equal(await restoreGreetingBackup(manual, { confirmed: true }), true);
    assert.deepEqual(first.swipes, [savedFirst, 'Alternate greeting']);
    assert.equal(first.mes, 'Alternate greeting');
    assert.equal(getActiveGreeting().backup, null);
    assert.equal(context.chatMetadata.cadence.greetingBackups[0].original, original);
    assert.equal(first.swipe_id, 1);
    chatId = '';
    assert.equal(getActiveGreeting(), null);
});

test('both UI entry points share the translator and fixed roots stay WebKit-safe', () => {
    const ui = read('ui.js');
    const world = ui.split('function renderWorldTab(')[1].split('function renderPreflightSubView(')[0];
    const preflight = ui.split('function renderPreflightSubView(')[1].split('function renderOppositionSubView(')[0];
    for (const view of [world, preflight]) {
        assert.match(view, /data-cad-greeting-translator/);
        assert.match(view, /mountGreetingTranslator\([\s\S]*?settings: s/);
    }
    assert.match(world, /activeScope === 'global'[\s\S]*?return;[\s\S]*?mountGreetingTranslator/);
    assert.match(preflight, /preflightState\.pickRegister \?\? !hasManualMatrix/);
    assert.match(preflight, /speechMatrix: pickRegister [^\n]+ : saved\.speechMatrix/);
    assert.match(ui, /renderProfileOptions\(settings\.translateProfile\)/);
    assert.match(ui, /H\.getSettings\(\)\.translateProfile = e\.target\.value;\s*H\.saveSettings\(\)/);
    assert.match(ui, /confirm-restore/);
    assert.match(ui, /<textarea id="cad_greeting_preview" class="text_pole cad-textarea cad-autogrow"/);
    assert.doesNotMatch(ui + read('index.js'), /window\s*\.\s*(confirm|prompt)\s*\(/);

    const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(read('style.css'), /https:\/\/|url\s*\(/i);
    for (const root of ['#cad_hud', '#cad_launcher', '#cad_overlay']) {
        const rootRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
            .filter(([, selectors]) => selectors.split(',').some(s => s.trim() === root));
        assert.ok(rootRules.length, root);
        for (const [, , declarations] of rootRules) assert.doesNotMatch(declarations, /\btransform\s*:/);
    }
    assert.match(css, /\.cad-greeting[^{]*\{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/);
    assert.match(css, /\.cad-greeting-actions[^{]*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
});

test('version is in sync across the runtime, manifests, handoff, and README', () => {
    for (const name of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(name)).version, VERSION);
    assert.ok(read('AGENTS.md').split('\n')[2].includes(`version **${VERSION}**`));
    assert.ok(read('AGENTS.md').split('## Latest changes (newest first)')[1].trimStart().split('\n')[0].endsWith(`(${VERSION}).`));
    assert.equal(read('README.md').split('\n')[0], `# Cadence v${VERSION}`);
});
