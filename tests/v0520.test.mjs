import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { VERSION } from '../lib.js';
import { RAW_LANGUAGE_PROMPTS, THAI_PROSE_GUARD } from '../prompts.js';
import { buildGreetingTranslatePrompts, validateTranslatedGreeting } from '../greeting-translator.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const dash = '\u2014';
const thai = 'ยามเฝ้าประตูหันกลับมามองเมื่อได้ยินเสียงฝีเท้าจากอีกฟากของระเบียง';
const pronounMacros = [
    'obj', 'subj', 'poss', 'possessive', 'ref', 'reflexive',
    'he', 'she', 'him', 'his', 'her', 'hers', 'they', 'them', 'their',
    'himself', 'herself', 'themselves', 'itself',
];

test('greeting localization combines the Thai Prose Guard with fiction and macro rules', () => {
    const { system, user } = buildGreetingTranslatePrompts({
        sourceText: 'The watchman turned ' + dash + ' the footsteps had stopped.',
        grounding: { setting: 'Palace' + dash + 'West Wing', opposition: 'private-grounding' },
        worldFabric: { opposition: { zone_a_text: 'private-fabric' } },
        opposition: { ouroboros_seed_en: 'private-seed' },
        courtRegister: 'western',
        speechMatrix: 'Guard ' + dash + ' Your Majesty',
        toggles: {
            writingStyle: 'court', rawLanguage: 'raw', pov: 'third', length: 'full', hudBundle: 'rpg', sceneCue: true,
        },
    });
    for (const value of [
        '[Localization Mode: Native Thai Fiction]', 'original paragraph and scene order', 'character action, subtext, spatial detail',
        THAI_PROSE_GUARD.full, 'pro-drop', 'ของเขา/ของเธอ', 'เรียบร้อยแล้ว', 'อยู่ก่อนแล้ว', 'ไว้แล้ว',
        'ความเงียบเข้าปกคลุม', 'อันเป็นเอกลักษณ์', 'โอ้ ขอบคุณพระเจ้า', 'อย่างหนักแน่น', 'อย่างเป็นระบบ',
        'ด้วย...ที่...', 'แล้วแต่จะว่าเลย ที่รัก', 'clause breaks, spaces, or connective verbs',
        '*italics*', '*ทำอยู่*โว้ย', '*เดี๋ยวฉัน*เช็ก', 'โคตรจะ*บัดซบ*', 'relationship register', 'ผม/ดิฉัน',
        'ดัน{{obj}}', 'หลังของ{{poss}}', 'บนตัว{{obj}}', '{{user}} or อีกฝ่าย',
        '<details>', 'HTML comments', '<style>', '<script>', '<hud>', '<cad_cue>', '[STATUS]', '<UpdateVariable>',
        '{{roll:...}}', '{{random:...}}', '{{getvar:...}}', '{{setvar:...}}', 'strictly verbatim',
        '[World context]', 'Palace-West Wing', '[Speech Matrix]', 'Guard - Your Majesty', 'Court Intrigue', 'third-person',
        RAW_LANGUAGE_PROMPTS.raw.zoneCGate, RAW_LANGUAGE_PROMPTS.raw.zoneCIntimateGate,
        'Keep any internal reasoning very brief (under 150 words)',
        ...pronounMacros.map(name => '{{' + name + '}}'),
    ]) assert.ok(system.includes(value), value);

    assert.doesNotMatch(system + user, /\u2014|private-|opposition|turn length|length target|substantive narrative paragraphs|scene cue options|append .*<(?:hud|cad_cue)>|- SOUND:/i);
    assert.doesNotMatch(read('greeting-translator.js'), /composeZoneA|\u2014/);
    const fallback = buildGreetingTranslatePrompts({ cardContext: '<div>River' + dash + 'town</div><!-- secret -->' });
    assert.match(fallback.system, /\[Card context\]\nRiver-town/);
    assert.doesNotMatch(fallback.system, /\u2014|secret|<div>/);
});

test('every English pronoun macro is warned on case-insensitively in visible Thai prose', () => {
    const translated = '<details>' + thai + pronounMacros.map(name => '{{' + name.toUpperCase() + '}}').join('') + '</details>';
    const warnings = validateTranslatedGreeting('<details>' + thai + '</details>', translated);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /มาโครสรรพนามภาษาอังกฤษ/);
    for (const name of pronounMacros) assert.ok(warnings[0].includes('{{' + name + '}}'), name);
});

test('pronoun warnings ignore hidden blocks, tag attributes, and functional macros', () => {
    const protectedText = [
        '<style media="width > 0">{{obj}}</style>',
        '<script>{{poss}}</script><hud>{{him}}</hud><cad_cue>{{his}}</cad_cue>',
        '<UpdateVariable>{{hers}}</UpdateVariable><!-- {{them}} -->',
        '<span title="{{he}}">' + thai + '</span>',
        '~~~text\n{{she}}\n~~~~',
        '{{user}}{{char}}{{getvar:foo}}{{obj:foo}}{{their_name}}',
    ].join('\n');
    assert.deepEqual(validateTranslatedGreeting(protectedText, protectedText), []);
    assert.deepEqual(validateTranslatedGreeting(thai, thai + '{{user}}{{char}}{{getvar:foo}}{{obj:foo}}'), []);

    const scriptWithFence = '<SCRIPT>\n~~~js\n{{subj}}\n</SCRIPT>\n' + thai + '{{her}}';
    assert.ok(validateTranslatedGreeting(scriptWithFence, scriptWithFence).some(warning => warning.includes('{{her}}')));
});

test('name macros can decrease or increase but cannot all disappear when present in the source', () => {
    const source = thai + '{{user}}{{user}}{{char}}{{char}}{{obj}}{{poss}}';
    assert.deepEqual(validateTranslatedGreeting(source, thai + '{{user}}{{char}}'), []);
    assert.deepEqual(validateTranslatedGreeting(source, thai + '{{user}}{{user}}{{user}}{{char}}{{char}}{{char}}'), []);
    assert.deepEqual(validateTranslatedGreeting(thai + '{{obj}}', thai + '{{user}}'), []);
    for (const name of ['user', 'char']) {
        const warnings = validateTranslatedGreeting(thai + '{{' + name + '}}', thai);
        assert.equal(warnings.length, 1);
        assert.ok(warnings[0].includes('{{' + name + '}}'));
    }
});

test('em-dash warning counts only visible prose and starts at three', () => {
    const hidden = '<style>' + dash + '</style><script>' + dash + '</script><hud>' + dash
        + '</hud><cad_cue>' + dash + '</cad_cue><UpdateVariable>' + dash + '</UpdateVariable><!-- ' + dash + ' -->'
        + '\n~~~txt\n' + dash + '\n~~~\n';
    const source = hidden + thai + '<span title="' + dash + '">{{getvar:' + dash + '}}</span><details></details>';
    assert.deepEqual(validateTranslatedGreeting(source, source + dash.repeat(2)), []);
    const warnings = validateTranslatedGreeting(source, source.replace('</details>', dash.repeat(3) + '</details>'));
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /U\+2014/);
});

test('validation still checks empty and short outputs and all structural markers', () => {
    assert.deepEqual(validateTranslatedGreeting(thai, ' \n'), ['ผลแปลว่าง']);
    assert.match(validateTranslatedGreeting('x'.repeat(100), 'x'.repeat(34))[0], /สั้นกว่า/);
    assert.deepEqual(validateTranslatedGreeting('x'.repeat(100), 'x'.repeat(35)), []);
    for (const tag of ['style', 'script', 'details', 'hud', 'cad_cue', 'UpdateVariable']) {
        const source = thai + '<' + tag + '></' + tag + '>';
        assert.deepEqual(validateTranslatedGreeting(source, source), []);
        for (const output of [thai, thai + '<' + tag + '>', thai + '</' + tag + '><' + tag + '>']) {
            assert.ok(validateTranslatedGreeting(source, output).some(warning => warning.includes('<' + tag + '>')));
        }
        assert.ok(validateTranslatedGreeting(thai + '<' + tag + '/>', thai).some(warning => warning.includes('<' + tag + '>')));
    }
    const fenced = thai + '\n~~~txt\ncode\n~~~';
    assert.deepEqual(validateTranslatedGreeting(fenced, fenced), []);
    for (const output of [thai, thai + '\n~~~txt\ncode']) {
        assert.ok(validateTranslatedGreeting(fenced, output).some(warning => warning.includes('บล็อกโค้ด')));
    }
    assert.deepEqual(validateTranslatedGreeting(thai + '[STATUS]', thai + '[STATUS]'), []);
    assert.match(validateTranslatedGreeting(thai + '[STATUS]', thai)[0], /\[STATUS\]/);
});

test('greeting requests send 0.7 with low Gemini reasoning and restore em-dashes in protected content', async t => {
    const existingToken = '[CADENCE_EM_DASH_1]';
    const protectedText = '<script>const label = "' + existingToken + dash + '";</script>';
    const original = 'The guard turned' + dash + 'then stopped.' + protectedText;
    const requests = [];
    const context = {
        getCurrentChatId: () => 'greeting-chat',
        chat: [{ mes: original }],
        chatMetadata: {},
        characterId: 0,
        characters: [{ avatar: 'guard.png' }],
        extensionSettings: { cadence: { translateProfile: 'gemini' } },
        ConnectionManagerRequestService: {
            getSupportedProfiles: () => [{ id: 'gemini', name: 'Gemini' }],
            sendRequest: async (...args) => {
                requests.push(args);
                const user = args[1][1].content;
                return { content: thai + user.slice(user.indexOf('<script>')) };
            },
        },
    };
    globalThis.jQuery = () => {};
    globalThis.SillyTavern = { getContext: () => context };
    t.after(() => {
        delete globalThis.jQuery;
        delete globalThis.SillyTavern;
    });

    const { getActiveGreeting, runGreetingTranslation } = await import('../index.js');
    const greeting = getActiveGreeting();
    const controller = new AbortController();
    const preview = await runGreetingTranslation(greeting, { signal: controller.signal });
    const [[profile, messages, maxTokens, options, override]] = requests;
    assert.equal(profile, 'gemini');
    assert.equal(maxTokens, 8192);
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(override, { temperature: 0.7, reasoning_effort: 'low' });
    assert.ok(messages.every(message => !message.content.includes(dash)));
    assert.equal(preview.text, thai + protectedText);
    assert.equal(preview.sourceText, original);

    controller.abort();
    await assert.rejects(runGreetingTranslation(greeting, { signal: controller.signal }), /ยกเลิกคำขอ/);
    assert.equal(requests.length, 1);
});

test('runtime, manifests, handoff and README all identify v0.5.20', () => {
    assert.equal(VERSION, '0.5.20');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, VERSION);
    const handoff = read('AGENTS.md');
    assert.match(handoff.split('\n')[2], /version \*\*0\.5\.20\*\*/);
    assert.match(handoff.split('## Latest changes (newest first)')[1].trimStart().split('\n')[0], /\(0\.5\.20\)\.$/);
    assert.equal(read('README.md').split('\n')[0], '# Cadence v0.5.20');
});
