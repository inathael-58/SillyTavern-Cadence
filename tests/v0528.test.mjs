import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    buildHudZoneAInstruction,
    buildHudZoneCReminder,
    extractHudRaw,
    foldChatHudState,
    formatCurrentSceneState,
    resolveHudSchema,
} from '../hud.js';
import {
    VERSION,
    applyCadenceToPromptMessages,
    composeImpersonateZoneC,
    composeZoneA,
    composeZoneC,
    resolveEffectiveConfig,
    resolveEffectiveHud,
} from '../lib.js';

const sceneAndVibeKeys = ['loc', 'time', 'cast', 'pos', 'outfit', 'mood', 'dist', 'note'];
const statusAndCue = resolveHudSchema({
    bundle: 'custom',
    customModules: { scene: true, vibe: true, cad_cue: true },
});
const cueLine = "Last: <cad_cue>...</cad_cue> (4 lines in the story's language: A|Move|Subtext x3, W|Event|Subtext x1).";
const resolved = resolveEffectiveConfig({ modelName: 'gemini-4-carbon', global: { hudBundle: 'custom' } });
const exampleKeys = prompt => prompt.match(/^<hud>\n([\s\S]+?)\n<\/hud>$/m)?.[1]
    .split('\n').map(line => line.replace(/: \.\.\.$/, ''));
const fold = (schema, body) => foldChatHudState([{ mes: '<hud>\n' + body + '\n</hud>' }], schema);

test('Zone C requires all Scene and Vibe keys followed by Scene Cue on every reply', () => {
    const reminder = buildHudZoneCReminder(statusAndCue);
    assert.match(reminder, /^\[Output Format\]\nRequired on EVERY reply, in exact order after any other trailing blocks \(e\.g\. character thoughts\):\n1\. Always output <hud>\.\.\.<\/hud> with all active keys/);
    assert.match(reminder, /never omit <hud>; never output bare key: value lines/);
    assert.deepEqual(exampleKeys(reminder), sceneAndVibeKeys);
    assert.ok(reminder.endsWith('</hud>\n2. ' + cueLine));
    assert.ok(composeZoneC(resolved, { hudSchema: statusAndCue }).endsWith(reminder));
});

test('both examples follow configured order across Scene, Vibe, RPG, and Custom', () => {
    const schema = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, rpg: true, custom: true },
        customFields: [{ key: 'quest', type: 'text' }],
        customOrder: ['custom', 'rpg', 'vibe', 'scene'],
    });
    const orderedKeys = [
        'quest', 'hp', 'mp', 'st', 'hand', 'inv', 'gold',
        'outfit', 'mood', 'dist', 'note', 'loc', 'time', 'cast', 'pos',
    ];
    const zoneA = buildHudZoneAInstruction(schema);
    const zoneC = buildHudZoneCReminder(schema);
    assert.deepEqual(exampleKeys(zoneA), orderedKeys);
    assert.deepEqual(exampleKeys(zoneC), orderedKeys);
    assert.match(zoneA, /every visible reply/);
    assert.match(zoneA, /after another trailing block/);
    assert.match(zoneC, /Required on EVERY reply after any other trailing blocks/);
    assert.doesNotMatch(zoneC, /<cad_cue>/);
    assert.doesNotMatch(zoneA + zoneC, /\u2014/u);
});

test('state preserves all recorded Scene rows and asks to establish the enabled Vibe keys', () => {
    const sceneRows = 'loc: Library\ntime: noon\ncast: Rin, Guard (ambient)\npos: by the door';
    const folded = fold(statusAndCue, sceneRows);
    const snapshot = formatCurrentSceneState(folded, statusAndCue);
    assert.equal(snapshot, [
        '[Current Scene State]',
        sceneRows,
        'Missing keys to establish this turn: outfit, mood, dist, note',
        '(Required every reply outside reasoning: output updated <hud>...</hud> after any other trailing blocks and before <cad_cue> using keys: ' + sceneAndVibeKeys.join(', ') + ')',
    ].join('\n'));

    for (const schema of [statusAndCue, resolveHudSchema({ bundle: 'romance' })]) {
        const empty = formatCurrentSceneState(foldChatHudState([], schema), schema);
        const state = formatCurrentSceneState(folded, schema);
        assert.match(empty, /No state recorded yet/);
        assert.doesNotMatch(empty, /Missing keys to establish this turn:/);
        const directive = schema.cueEnabled ? 'before <cad_cue>' : 'at the end after any other trailing blocks';
        assert.ok(empty.includes(directive) && state.includes(directive));
        assert.doesNotMatch(empty + state, /\u2014/u);
    }
});

test('missing keys respect ambient-only cast, bars, zero counters, and recorded empty lists', () => {
    const schema = resolveHudSchema({
        bundle: 'custom',
        customModules: { rpg: true },
        customFields: [
            { key: 'charge', type: 'bar' },
            { key: 'renown', type: 'counter' },
            { key: 'tasks', type: 'list' },
        ],
        customOrder: ['custom', 'rpg', 'scene'],
    });
    const body = 'cast: Guard (ambient)\nhp: 3/5\nmp: 0/0\nst: none\ninv: =\ngold: 0 coins\ncharge: 0/0\nrenown: 0\ntasks: =';
    const snapshot = formatCurrentSceneState(fold(schema, body), schema);
    assert.match(snapshot, /\ncharge: 0\/0\nrenown: 0\nhp: 3\/5\ngold: 0 coins\ncast: Guard \(ambient\)\n/);
    assert.match(snapshot, /\nMissing keys to establish this turn: hand, loc, time, pos\n/);
    assert.doesNotMatch(snapshot, /^mp:|^st:|^inv:|^tasks:/m);

    const partial = formatCurrentSceneState(fold(schema, 'loc: Library'), schema);
    assert.match(partial, /\nMissing keys to establish this turn: charge, renown, tasks, hp, mp, st, hand, inv, gold, time, cast, pos\n/);

    const customText = resolveHudSchema({
        bundle: 'custom',
        customFields: [{ key: 'quest', type: 'text' }],
    });
    assert.match(formatCurrentSceneState(fold(customText, 'loc: Library'), customText), /Missing keys to establish this turn: time, cast, pos, quest/);
    assert.match(formatCurrentSceneState(fold(customText, 'quest: Find Rin'), customText), /quest: Find Rin\nMissing keys to establish this turn: loc, time, cast, pos\n/);
});

test('extractHudRaw and folding accept attributed, spaced, escaped, fenced, and unclosed tags', () => {
    const body = 'loc: The Bell & Book\ntime: noon';
    for (const [open, close, input] of [
        ['<hud type="scene">', '</hud>', body],
        ['<hud >', '</hud>', body],
        ['&lt;hud&gt;', '&lt;/hud&gt;', body.replace('&', '&amp;')],
        ['&LT;HUD type="scene"&GT;', '&LT;/HUD&GT;', body.replace('&', '&amp;')],
    ]) {
        for (const closing of ['', close]) {
            for (const block of [
                open + '\n' + input + '\n' + closing,
                open + '\n```hud-state_2\n' + input + '\n```\n' + closing,
                '~~~text\n' + open + '\n' + input + '\n' + closing + '\n~~~',
            ]) {
                const mes = 'Story.\n' + block;
                assert.equal(extractHudRaw(mes), body);
                assert.equal(foldChatHudState([{ mes }], statusAndCue).scene.loc, 'The Bell & Book');
            }
        }
    }
    assert.equal(extractHudRaw('<hud>note: A &amp; B</hud>'), 'note: A &amp; B');
});

test('extractHudRaw keeps the last visible block and preserves schema-aware bare fallback', () => {
    const thoughts = [
        '<think><hud type="draft">loc: draft</hud></think>',
        '<thought>&lt;hud&gt;loc: draft&lt;/hud&gt;</thought>',
        '<reasoning><hud >loc: draft</hud></reasoning>',
    ].join('\n');
    assert.equal(extractHudRaw(thoughts), null);
    assert.equal(extractHudRaw('<hud>loc: old</hud>\n<hud >loc: new</hud>\n' + thoughts), 'loc: new');
    const bare = 'loc: Library\ntime: noon';
    assert.equal(extractHudRaw(thoughts + '\nStory.\n' + bare, { allowedKeys: statusAndCue.keys }), bare);
    assert.equal(extractHudRaw(bare, { allowedKeys: ['loc'] }), null);
});

test('Off, cue-only, Auto-Yield, Impersonate, and Full Standby retain their gates', () => {
    const folded = fold(statusAndCue, 'loc: Library');
    const cueOnly = resolveHudSchema({ bundle: 'custom', customModules: { scene: false, cad_cue: true } });
    const yielded = cad_cue => resolveEffectiveHud({
        resolved,
        settings: { hudCustom: { modules: { scene: true, vibe: true, cad_cue } } },
        builtinEngine: { detected: true },
    });
    for (const cad_cue of [false, true]) assert.equal(yielded(cad_cue).autoYielded, true);

    for (const schema of [resolveHudSchema({ bundle: 'off' }), cueOnly, yielded(false).schema, yielded(true).schema]) {
        const reminder = buildHudZoneCReminder(schema);
        const state = formatCurrentSceneState(folded, schema);
        assert.equal(state, '');
        assert.equal(buildHudZoneAInstruction(schema), '');
        const zoneA = composeZoneA(resolved, { hudSchema: schema });
        const zoneC = composeZoneC(resolved, { hudSchema: schema, hudStateBlock: state });
        assert.doesNotMatch(zoneA + zoneC, /<\/?hud>|\[Current Scene State\]|\u2014/iu);
        if (schema.cueEnabled) {
            assert.match(reminder, /^\[Output Format\]\nRequired on EVERY reply/);
            assert.ok(zoneC.endsWith(cueLine));
        } else {
            assert.equal(reminder, '');
            assert.doesNotMatch(zoneA + zoneC, /<cad_cue>|\[Output Format\]/);
        }
    }

    const hudStateBlock = formatCurrentSceneState(folded, statusAndCue);
    const impersonate = composeZoneC(resolved, {
        hudSchema: statusAndCue, hudStateBlock, isImpersonate: true, thinkingHygiene: true,
    });
    assert.equal(impersonate, composeImpersonateZoneC({ thinkingHygiene: true }));
    assert.doesNotMatch(impersonate, /<\/hud>|<cad_cue>|\[Current Scene State\]|\[Output Format\]|\u2014/u);

    const zoneA = composeZoneA(resolved, { hudSchema: statusAndCue });
    const zoneC = composeZoneC(resolved, { hudSchema: statusAndCue, hudStateBlock });
    assert.doesNotMatch(zoneA + zoneC, /\u2014/u);
    const messages = [{ role: 'system', content: 'Other preset' }, { role: 'assistant', content: 'Story.\nloc: Library\ntime: noon' }];
    const original = structuredClone(messages);
    assert.equal(applyCadenceToPromptMessages(messages, { zoneA, zoneC }).yielded, true);
    assert.deepEqual(messages, original);
});

test('v0.5.28 release metadata agrees across the extension and docs', () => {
    const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    assert.equal(VERSION, '0.5.28');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, VERSION);
    assert.ok(read('AGENTS.md').includes(`version **${VERSION}**`));
    assert.ok(read('AGENTS.md').includes(`version: "${VERSION}"`));
    assert.equal(read('README.md').split('\n', 1)[0], `# Cadence v${VERSION}`);
});
