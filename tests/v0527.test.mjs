import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

import * as hud from '../hud.js';
import {
    VERSION,
    applyCadenceToPromptMessages,
    composeZoneC,
    resolveEffectiveConfig,
    resolveEffectiveHud,
    shouldCadenceBeActive,
} from '../lib.js';
import { SENTINEL_A, SENTINEL_C } from '../prompts.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const scene = hud.resolveHudSchema({ bundle: 'scene' });
const bareHudKeys = scene.keys;
const story = 'อาชเดินมาถึงประตูห้องน้ำ\n\n<Their_Thoughts>\nAsh: ...\nMatthew: ...\n</Their_Thoughts>';
const sceneLines = [
    'loc: ห้องนอนของนาธาเอล ปีกตะวันออกของคฤหาสน์ตระกูลเอลันเดร',
    'time: 08:02 น. เช้าวันฟ้าโปร่ง แดดจัด',
    'cast: อาช, แมททิว',
    'pos: อาชอุ้มนาธาเอลไว้แนบอกด้วยสองแขนยืนอยู่ตรงธรณีประตูห้องน้ำ...',
];
const body = sceneLines.join('\n');
const reply = story + '\n\n' + body;
const cueLines = [
    'A|เปิดประตู|ซ่อนความกังวล',
    'A|เรียกแมททิว|ขอความช่วยเหลือ',
    'A|รออยู่หน้าห้อง|ให้พื้นที่',
    'W|เสียงกระจกแตก|เร่งการตัดสินใจ',
];
const cue = ['<cad_cue>', ...cueLines, '</cad_cue>'].join('\n');

test('the reported Thai reply folds all four fields, masks the HUD, and keeps raw prose and thoughts', () => {
    assert.deepEqual(hud.extractBareTrailingHud(reply), {
        body,
        lines: sceneLines,
        startIndex: story.length + 2,
        endIndex: reply.length,
    });
    assert.equal(hud.extractHudRaw(reply), body);
    const chat = [{ mes: reply }];
    const { scene: folded } = hud.foldChatHudState(chat, scene);
    assert.equal(folded.loc, sceneLines[0].slice(5));
    assert.equal(folded.time, sceneLines[1].slice(6));
    assert.deepEqual(folded.cast.active, ['อาช', 'แมททิว']);
    assert.equal(folded.pos, sceneLines[3].slice(5));
    assert.deepEqual(hud.extractHudMaskLines(reply, { bareHudKeys }), sceneLines);
    assert.deepEqual(chat, [{ mes: reply }]);
});

test('bare HUD coexists with Scene Cue and leaves the injected Zone C state intact', () => {
    const withCue = reply + '\n\n' + cue;
    assert.equal(hud.extractHudRaw(withCue), body);
    const cues = hud.parseSceneCuesFromText(withCue);
    assert.equal(cues.actions.length, 3);
    assert.equal(cues.wildcard.move, 'เสียงกระจกแตก');
    const maskLines = hud.extractHudMaskLines(withCue, { bareHudKeys });
    for (const line of [...sceneLines, ...cueLines]) assert.ok(maskLines.includes(line));
    for (const line of story.split('\n')) assert.ok(!maskLines.includes(line));

    const zoneA = hud.buildHudZoneAInstruction(scene);
    const zoneC = hud.formatCurrentSceneState(hud.foldChatHudState([{ mes: withCue }], scene), scene);
    for (const withSentinels of [true, false]) {
        const messages = [{ role: 'assistant', content: withCue }];
        if (withSentinels) {
            messages.unshift({ role: 'system', content: SENTINEL_A });
            messages.push({ role: 'system', content: SENTINEL_C });
        }
        const result = applyCadenceToPromptMessages(messages, {
            zoneA, zoneC, bareHudKeys, allowPresetFallback: true,
        });
        assert.equal(result.strippedHudCount, 1);
        assert.deepEqual(messages.map(message => message.content), [zoneA, story, zoneC]);
        assert.match(zoneC, /\[Current Scene State\]\nloc:/);
    }
});

test('folding and masking support aliases, pipes, Markdown keys, full-width colons, fences, and custom fields', () => {
    const pipes = '**Location**：ห้องนอน | *clock*: 08:02';
    const raw = ['<think><hud>loc: draft</hud></think>', '~~~text', pipes, '~~~', ''].join('\r\n');
    const match = hud.extractBareTrailingHud(raw, { allowedKeys: bareHudKeys });
    assert.equal(raw.slice(match.startIndex, match.endIndex), pipes);
    assert.deepEqual(hud.parseHudEntries(match.body), { loc: 'ห้องนอน', time: '08:02' });
    assert.deepEqual(hud.extractHudMaskLines(raw, { bareHudKeys }), [pipes, '**Location**：ห้องนอน', '*clock*: 08:02']);

    const custom = hud.resolveHudSchema({
        bundle: 'custom',
        customModules: { custom: true },
        customFields: [{ key: 'reputation', type: 'counter' }, { key: 'quest', type: 'text' }],
    });
    const customReply = 'gold: 999\nreputation: 12\nquest: Deliver the letter';
    assert.equal(hud.extractHudRaw(customReply), null);
    const folded = hud.foldChatHudState([{ mes: customReply }], custom);
    assert.equal(folded.custom.reputation.value, 12);
    assert.equal(folded.custom.quest.text, 'Deliver the letter');
    assert.equal(folded.rpg.gold, null);
});

test('streaming masks an empty last value or a partial key after two valid lines', () => {
    const streaming = { allowedKeys: bareHudKeys, streaming: true };
    assert.equal(hud.extractBareTrailingHud('loc: Hall\ntime:'), null);
    assert.deepEqual(hud.extractBareTrailingHud('loc: Hall\ntime:', streaming).lines, ['loc: Hall', 'time:']);
    assert.equal(hud.extractBareTrailingHud('loc: Hall\nti', streaming), null);
    assert.equal(hud.extractBareTrailingHud('loc: Hall | time: noon\nca', streaming), null);
    const partial = 'loc: Hall\ntime: noon\n**ca';
    assert.equal(hud.extractBareTrailingHud(partial), null);
    assert.deepEqual(hud.extractHudMaskLines(partial, { bareHudKeys, streaming: true }), ['loc: Hall', 'time: noon', '**ca']);

    const cueDraft = reply + '\n<cad_cue>\n' + cueLines[0];
    assert.equal(hud.extractBareTrailingHud(cueDraft), null);
    assert.equal(hud.extractBareTrailingHud(cueDraft, streaming).body, body);
    assert.equal(hud.extractBareTrailingHud(reply + '\n' + cue.replaceAll('<', '&lt;').replaceAll('>', '&gt;')).body, body);
});

test('Zone B removes matching bare HUD fences and detects bare HUD above a fenced Scene Cue', () => {
    for (const [fence, language] of [['```', 'yaml'], ['~~~', 'text'], ['```', '']]) {
        const fencedHud = [story, '', fence + language, body, fence].join('\r\n');
        const bare = hud.extractBareTrailingHud(fencedHud, { allowedKeys: bareHudKeys });
        assert.deepEqual(bare.lines, sceneLines);
        assert.equal(bare.body, body);
        const messages = ['', '\n' + cue, '\n\n```xml\n' + cue + '\n```'].map(suffix => ({
            role: 'assistant',
            content: fencedHud + suffix,
        }));
        assert.equal(hud.stripHudFromPromptMessages(messages, { bareHudKeys }).strippedCount, 3);
        assert.deepEqual(messages.map(message => message.content), [story, story, story]);
    }

    const fencedCue = ['```xml', cue, '```'].join('\n');
    const withCue = reply + '\n\n' + fencedCue;
    assert.equal(hud.extractBareTrailingHud(withCue, { allowedKeys: bareHudKeys })?.body, body);
    const masked = hud.extractHudMaskLines(withCue, { bareHudKeys });
    for (const line of [...sceneLines, ...cueLines]) assert.ok(masked.includes(line));
    const messages = [{ role: 'assistant', content: withCue }];
    hud.stripHudFromPromptMessages(messages, { bareHudKeys });
    assert.equal(messages[0].content, story);
});

test('partial Scene Cue tags keep the bare HUD masked throughout streaming', () => {
    for (const tag of ['<c', '<ca', '<cad', '<cad_', '<cad_c', '<cad_cu', '<cad_cue', '&lt;cad_cue']) {
        for (const fence of ['', '```xml\n', '~~~text\r\n']) {
            const partial = reply + '\n\n' + fence + tag;
            assert.equal(hud.extractBareTrailingHud(partial), null);
            assert.equal(hud.extractBareTrailingHud(partial, { streaming: true })?.body, body);
            assert.deepEqual(hud.extractHudMaskLines(partial, { streaming: true, bareHudKeys }), sceneLines);
        }
    }
});

test('literal value pipes survive folding and stay together in the DOM mask', () => {
    const schema = hud.resolveHudSchema({ bundle: 'romance' });
    const mood = 'ตึงเครียด | ระแวดระวัง';
    const moodLine = 'mood: ' + mood;
    const pipes = 'loc: Hall | ' + moodLine;
    const options = { bareHudKeys: schema.keys };
    for (const [status, mask] of [
        ['loc: Hall\n' + moodLine, ['loc: Hall', moodLine]],
        [pipes, [pipes, 'loc: Hall', moodLine]],
    ]) {
        const raw = story + '\n\n' + status;
        assert.equal(hud.extractBareTrailingHud(raw, { allowedKeys: schema.keys })?.body, status);
        const folded = hud.foldChatHudState([{ mes: raw }], schema);
        assert.equal(folded.scene.loc, 'Hall');
        assert.equal(folded.vibe.mood, mood);
        assert.deepEqual(hud.extractHudMaskLines(raw, options), mask);
        const messages = [{ role: 'assistant', content: raw }];
        assert.equal(hud.stripHudFromPromptMessages(messages, options).strippedCount, 1);
        assert.equal(messages[0].content, story);
    }

    const disallowed = 'loc: Hall | note: hidden | time: noon';
    assert.equal(hud.extractBareTrailingHud(disallowed, { allowedKeys: bareHudKeys }), null);
    assert.equal(hud.extractHudMaskLines(disallowed, { bareHudKeys }), null);
    const messages = [{ role: 'assistant', content: disallowed }];
    assert.equal(hud.stripHudFromPromptMessages(messages, { bareHudKeys }).strippedCount, 0);
    assert.equal(messages[0].content, disallowed);
});

test('Markdown keys with colons inside the markers fold, mask, and strip', () => {
    const lines = ['**loc:** ห้องนอน', '*time:* 08:02'];
    for (const status of [lines.join('\n'), lines.join(' | ')]) {
        const raw = story + '\n\n' + status;
        assert.equal(hud.extractBareTrailingHud(raw)?.body, status);
        const { scene: folded } = hud.foldChatHudState([{ mes: raw }], scene);
        assert.equal(folded.loc, 'ห้องนอน');
        assert.equal(folded.time, '08:02');
        const mask = hud.extractHudMaskLines(raw, { bareHudKeys });
        for (const line of lines) assert.ok(mask.includes(line));
        const messages = [{ role: 'assistant', content: raw }];
        assert.equal(hud.stripHudFromPromptMessages(messages, { bareHudKeys }).strippedCount, 1);
        assert.equal(messages[0].content, story);
    }
});

test('the detector requires two distinct active keys in a contiguous suffix outside thinking', () => {
    for (const text of [
        'เวลา: เช้า\nเขาพูดว่า: รอก่อน',
        'He paused: did she hear?\nThen he spoke: "Wait."',
        'loc: Hall',
        'loc: Hall\nlocation: Bedroom',
        'loc: Hall\n\ntime: noon',
        'loc: Hall\ntime: noon\nThen she left.',
        'loc: Hall | note: hidden | time: noon',
        '<think><hud>\nloc: Hall\ntime: noon\n</hud></think>',
        '<think>Draft:\nloc: Hall\ntime: noon',
        '<think>loc: Hall</think>\ntime: noon',
        '<hud>loc: Hall</hud>\n' + body,
        '&lt;hud&gt;loc: Hall&lt;/hud&gt;\n' + body,
        '<Their_Thoughts>\nloc: Hall\ntime: noon</Their_Thoughts>',
    ]) assert.equal(hud.extractBareTrailingHud(text, { allowedKeys: bareHudKeys }), null, text);
    assert.equal(hud.extractHudRaw(reply, { allowedKeys: [] }), null);
    assert.equal(hud.extractHudMaskLines(reply), null);
    assert.equal(hud.extractHudMaskLines(reply, { bareHudKeys: [] }), null);
    assert.equal(hud.foldChatHudState([{ mes: reply }], hud.resolveHudSchema({ bundle: 'off' })).hasData, false);
    for (const flags of [{ is_user: true }, { is_system: true }, { role: 'user' }, { role: 'system' }]) {
        assert.equal(hud.foldChatHudState([{ mes: reply, ...flags }], scene).hasData, false);
    }
});

test('Zone B strips bare state only from assistant strings and still strips explicit tags for all roles', () => {
    const messages = ['assistant', 'user', 'system', undefined].map(role => ({
        role,
        content: reply + '\n' + cue,
    }));
    messages.push({ role: 'assistant', content: [{ type: 'text', text: reply }] });
    assert.deepEqual(hud.stripHudFromPromptMessages(messages, { bareHudKeys }), { strippedCount: 4 });
    assert.deepEqual(messages.slice(0, 4).map(message => message.content), [story, reply, reply, reply]);
    assert.deepEqual(messages[4].content, [{ type: 'text', text: reply }]);

    const gated = [{ role: 'assistant', content: reply }];
    assert.deepEqual(hud.stripHudFromPromptMessages(gated, { bareHudKeys: null }), { strippedCount: 0 });
    assert.equal(gated[0].content, reply);
    assert.deepEqual(hud.extractHudMaskLines('<hud>\nloc: Hall\n</hud>', { bareHudKeys: null }), ['loc: Hall']);
});

test('Zone A and Zone C illustrate active keys with literal tags and preserve gating', () => {
    const rpg = hud.resolveHudSchema({ bundle: 'custom', customModules: { scene: false, rpg: true } });
    for (const [schema, example] of [[scene, 'loc: ...\ntime: ...'], [rpg, 'hp: ...\nmp: ...']]) {
        const zoneA = hud.buildHudZoneAInstruction(schema);
        const zoneC = hud.buildHudZoneCReminder(schema);
        for (const prompt of [zoneA, zoneC]) {
            assert.ok(prompt.includes('\n<hud>\n' + example + '\n</hud>'));
            assert.doesNotMatch(prompt, /\u2014/u);
        }
        assert.match(zoneA, /after another trailing block/);
        assert.match(zoneC, /^\[Output Format\]\n.*after other trailing blocks/);
    }
    const resolved = resolveEffectiveConfig({ global: { hudBundle: 'custom' } });
    const yielded = resolveEffectiveHud({
        resolved,
        settings: { hudCustom: { modules: { scene: true, cad_cue: true } } },
        builtinEngine: { detected: true },
    });
    assert.equal(yielded.autoYielded, true);
    assert.equal(hud.buildHudZoneAInstruction(yielded.schema), '');
    const reminder = hud.buildHudZoneCReminder(yielded.schema);
    assert.match(reminder, /Last: <cad_cue>.*A\|Move\|Subtext x3, W\|Event\|Subtext x1/);
    assert.doesNotMatch(reminder, /<\/?hud>|\u2014/u);
    const impersonate = composeZoneC(resolved, { isImpersonate: true, hudSchema: scene });
    assert.doesNotMatch(impersonate, /<hud>\n|<cad_cue>|\[Output Format\]/);
});

const indexSource = read('index.js');
function indexFunction(name) {
    const start = indexSource.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name);
    return indexSource.slice(start, indexSource.indexOf('\n}', start) + 2);
}

test('the DOM mask and synchronous ChatSurface participant gate bare HUD by preset, schema, and role', () => {
    const raw = story + '\n\nloc: Hall\ntime: noon';
    const chat = [{ mes: raw }];
    const resolved = resolveEffectiveConfig({ global: { hudBundle: 'scene' } });
    let activeHud = resolveEffectiveHud({ resolved });
    let presetStatus = { known: true, hasCadencePreset: true };
    let participant;
    const context = {
        ...hud,
        TAG_OPEN_RE: /<(?:hud|cad_cue)>/i,
        TAG_PARTIAL_EOF_RE: /<(?:h|c)$/,
        chatSurfaceState: { reason: 'uninitialized' },
        isMaskingDom: false,
        diagnostics: null,
        getSettings: () => ({ enabled: true }),
        getPresetStatus: () => presetStatus,
        shouldCadenceBeActive,
        getCurrentResolved: options => {
            assert.equal(options.includeHudState, false);
            return { hud: activeHud };
        },
        ctx: () => ({ chat }),
        __TAURITAVERN__: { api: { chatSurface: {
            isManagedOwnershipRequired: () => true,
            registerParticipant: entry => { participant = entry; },
        } } },
    };
    const names = ['isCadenceActiveOnPreset', 'getActiveBareHudKeys', 'maskHudInElement', 'maskHudElementSync',
        'resolveRawTextByMesId', 'isUserMessageByMesId', 'ensureChatSurfaceParticipant'];
    runInNewContext(names.map(indexFunction).join('\n'), context);
    assert.equal(context.ensureChatSurfaceParticipant().registered, true);

    function projectsHudAsHidden() {
        const classes = new Set();
        const prose = { tagName: 'P', textContent: story, classList: { contains: () => false } };
        const status = {
            tagName: 'P',
            textContent: 'loc: Hall\ntime: noon',
            classList: { contains: value => classes.has(value), add: value => classes.add(value) },
        };
        const content = {
            classList: { contains: name => name === 'mes_text' },
            children: [prose, status],
            textContent: raw,
            querySelectorAll: () => [],
        };
        // Stop at the prose boundary after the HUD match.
        context.maskTrailingHudNodesInElement = () => false;
        participant.prepareContent({ content, mesid: 0 });
        assert.equal(chat[0].mes, raw);
        return classes.has('cad-hud-masked');
    }

    assert.deepEqual(context.getActiveBareHudKeys(), bareHudKeys);
    assert.equal(projectsHudAsHidden(), true);
    for (const role of ['user', 'system']) {
        chat[0].role = role;
        assert.equal(projectsHudAsHidden(), false);
    }
    delete chat[0].role;
    presetStatus = { known: true, hasCadencePreset: false };
    assert.equal(context.getActiveBareHudKeys(), null);
    assert.equal(projectsHudAsHidden(), false);
    presetStatus = { known: true, hasCadencePreset: true };
    for (const inactive of [
        resolveEffectiveHud({ resolved, builtinEngine: { detected: true } }),
        { schema: hud.resolveHudSchema({ bundle: 'off' }) },
        { schema: hud.resolveHudSchema({ bundle: 'custom', customModules: { scene: false, cad_cue: true } }) },
    ]) {
        activeHud = inactive;
        assert.equal(context.getActiveBareHudKeys(), null);
        assert.equal(projectsHudAsHidden(), false);
        assert.doesNotMatch(hud.buildHudZoneCReminder(inactive.schema), /<\/?hud>/);
    }
    assert.match(indexFunction('onChatCompletionPromptReady'), /const bareHudKeys = shouldCadenceBeActive[\s\S]*?hud\.schema\.keys : null/);
    assert.match(indexFunction('onChatCompletionPromptReady'), /applyCadenceToPromptMessages\(data\.chat, \{[\s\S]*?\bbareHudKeys,/);
});

test('release metadata uses version 0.5.27', () => {
    assert.equal(VERSION, '0.5.27');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, VERSION);
    assert.ok(read('AGENTS.md').includes('version **0.5.27**'));
    assert.ok(read('AGENTS.md').includes('version: "0.5.27"'));
    assert.equal(read('README.md').split('\n')[0], '# Cadence v0.5.27');
});
