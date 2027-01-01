import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseImmersive } from '../immersive.js';
import { extractHudRaw, parseSceneCuesFromText } from '../hud.js';

const source = new URL('../docs/immersive/cases.json', import.meta.url);
const cases = JSON.parse(readFileSync(source, 'utf8'));

for (const { id, raw, context, items } of cases.auto) {
    test(id, () => {
        const plan = parseImmersive(raw, { ...cases.defaults, ...context });
        const lines = raw.split(/\r?\n/);
        const observed = plan.items.map(({ start, end, ...item }) => {
            assert.ok(start >= 0 && start < end && end <= raw.length);
            const line = raw.slice(0, start).split(/\r?\n/).length;
            assert.equal(raw.slice(start, end), lines[line - 1].trim());
            return { ...item, line };
        });
        assert.deepEqual(observed, items);
    });
}

const thought = 'ธามคิดในใจว่า “กลับเถอะ”';
const letter = 'ในจดหมายเขียนว่า "ประตูทิศเหนือ"';
const ticket = 'บนตั๋วรถไฟเขียนว่า "ที่นั่ง 17B"';

function parse(raw, overrides) {
    return parseImmersive(raw, { ...cases.defaults, ...overrides });
}

test('P01/P06 preserves exact UTF-16 spans and surrounding prose', () => {
    const before = '🌙 “อย่าเพิ่งไป”\r\n\t \r\n  ';
    const between = '  \r\n\t\r\n';
    const after = '\r\n\r\nธามมองตาม';
    const raw = before + thought + between + ticket + after;
    const [first, second] = parse(raw).items;
    assert.deepEqual([first.start, first.end, second.start, second.end], [
        before.length, before.length + thought.length,
        before.length + thought.length + between.length, raw.length - after.length,
    ]);
    assert.equal(raw.slice(0, first.start), before);
    assert.equal(raw.slice(first.end, second.start), between);
    assert.equal(raw.slice(second.end), after);
});

test('P02 compares literal speaker names using NFC and case-sensitive equality', () => {
    const speaker = '  Café (A.*)+  ';
    const raw = 'Cafe\u0301 (A.*)+คิดในใจว่า "กลับเถอะ"';
    assert.equal(parse(raw, { speaker }).items[0].speaker, 'Café (A.*)+');
    assert.deepEqual(parse(raw, { speaker: 'café (A.*)+' }).items, []);
    assert.deepEqual(parse(raw, { speaker, player: 'Cafe\u0301 (A.*)+' }).items, []);
    assert.deepEqual(parse('ผมคิดในใจว่า "กลับเถอะ"', { speaker: 'ผม' }).items, []);
    assert.deepEqual(parse('{{user}}คิดในใจว่า "กลับเถอะ"', { speaker: '{{user}}' }).items, []);
});

test('P03 treats proven trailing HUD and escaped Cue as paragraph boundaries', () => {
    const cue = '&lt;CAD_CUE&gt;\r\nA|ถาม|รอ\r\n&lt;/CAD_CUE&gt;';
    const hud = 'loc: สถานี\r\ntime: ห้าทุ่ม';
    const raw = [thought, hud, cue].join('\r\n');
    const keys = ['loc', 'time'];
    const originalHud = extractHudRaw(raw, { allowedKeys: keys });
    const originalCues = parseSceneCuesFromText(raw);
    assert.equal(originalHud, hud);
    assert.equal(originalCues.count, 1);
    assert.equal(parse(raw, { bareHudKeys: keys }).items[0].text, 'กลับเถอะ');
    assert.deepEqual(parse(raw).items, []);
    assert.deepEqual(parse(raw, { bareHudKeys: ['loc'] }).items, []);
    assert.equal(extractHudRaw(raw, { allowedKeys: keys }), originalHud);
    assert.deepEqual(parseSceneCuesFromText(raw), originalCues);
});

test('P03 keeps trailing inline HTML in the prose paragraph', () => {
    for (const suffix of ['<br>', '<em>เขาวางจดหมายลง</em>', '<span>\nเขาวางจดหมายลง\n</span>',
        '&lt;BR /&gt;', '<q>กลับบ้านนะ</q>', '<x-widget>เนื้อเรื่อง</x-widget>']) {
        assert.deepEqual(parse(letter + '\n' + suffix).items, [], suffix);
        assert.equal(parse(letter + '\n\n' + suffix).items[0].kind, 'letter', suffix);
    }
});

test('P03 accepts a candidate immediately before a trailing block', () => {
    for (const suffix of [
        '<hud>\nloc: สถานี\n</hud>',
        '<cad_cue>\nA|ถาม|รอ\n</cad_cue>',
        '<think>\nกลับบ้านนะ\n</think>',
        '::cadfx1|T|ธาม|กลับบ้านนะ::',
    ]) {
        assert.equal(parse(letter + '\n' + suffix).items[0].kind, 'letter', suffix);
    }
});

test('P03 distinguishes fenced blocks from inline and indented code', () => {
    for (const code of ['```foo``` คือตัวอย่าง', '    ```text\n    hello',
        '\t```text\n\t<details>', '  ~~~\nตัวอย่าง\n  ~~~']) {
        assert.equal(parse(code + '\n\n' + letter).items[0].kind, 'letter', code);
    }
});

test('P03 ends list indentation at a top-level block', () => {
    for (const block of ['> คำพูด', '```text\nตัวอย่าง\n```', '::cadfx1|T|ธาม|ลับ::']) {
        assert.equal(parse('- ข้อ 1\n\n' + block + '\n\n  ' + letter).items[0].kind, 'letter', block);
    }
    assert.deepEqual(parse('- ข้อ 1\n\n  > คำพูด\n\n  ' + letter).items, []);
});

test('P03 skips fenced, quoted, wrapped and list content', () => {
    const raw = [
        '> ธามกำลังอ่าน', thought, '',
        '<section class="quoted > prose">', '', thought, '', '</section>', '',
        '<!-- บันทึก', '', thought, '', '-->', '',
        '~~~~text', '', thought, '~~~', '', thought, '~~~~', '',
        '- ฟังธาม', '', '  ' + thought, '', letter,
    ].join('\n');
    assert.deepEqual(parse(raw).items.map(({ kind }) => kind), ['letter']);
});

test('P03 fails closed for unclosed, nested or mismatched wrappers', () => {
    for (const wrapper of [
        '```text\n' + letter,
        '<thinking>\n<reasoning>\n' + letter + '\n</reasoning>\n</thinking>',
        '&lt;details&gt;\n' + letter + '\n</details>',
        '<div data-text=">">\n' + letter,
        '<!--\n' + letter,
    ]) {
        const plan = parse(thought + '\n\n' + wrapper);
        assert.deepEqual(plan.items, []);
        assert.deepEqual(plan.reasons, ['ambiguous_wrapper']);
    }
});

test('P03 records raw reserved-line ranges without interpreting their payload', () => {
    const malformed = ' \t::cadfx1|<details>\r\n';
    const unsupported = '::cadfx1|L|ธาม|กลับบ้าน::';
    const before = letter + '\r\n';
    const raw = before + malformed + unsupported;
    const plan = parse(raw);
    assert.equal(plan.items[0].kind, 'letter');
    assert.deepEqual(plan.reservedLines, [
        [before.length, before.length + malformed.length],
        [before.length + malformed.length, raw.length],
    ]);
    assert.deepEqual(plan.reservedLines.map(([start, end]) => raw.slice(start, end)), [malformed, unsupported]);
    assert.deepEqual(parse('    ::cadfx1|T|ธาม|ลับ::').reservedLines, []);
    assert.deepEqual(parse('กล่าวถึง ::cadfx1| ตรงนี้').reservedLines, []);
});

test('P04 excludes duplicates before choosing the first remaining item per slot', () => {
    const raw = [
        'ในจดหมายเขียนว่า “Cafe\u0301”',
        ticket,
        'ในจดหมายเขียนว่า "Café"',
        thought,
        'ธามคิดในใจว่า "อีกครั้ง"',
    ].join('\n\n');
    const items = parse(raw).items;
    assert.deepEqual(items.map(({ kind, text }) => [kind, text]), [
        ['ticket', 'ที่นั่ง 17B'], ['thought', 'กลับเถอะ'],
    ]);
});

test('P04 counts Unicode code points at every field limit', () => {
    for (const [prefix, limit] of [
        ['ธามคิดในใจว่า', 180], ['ในจดหมายเขียนว่า', 500], ['บนตั๋วรถไฟเขียนว่า', 180],
    ]) {
        const atLimit = '🌙'.repeat(limit - 2) + 'ก้';
        assert.equal(parse(`${prefix} "${atLimit}"`).items[0].text, atLimit);
        assert.deepEqual(parse(`${prefix} "${atLimit}🌙"`).items, []);
    }
    const speaker = 'ก'.repeat(48);
    assert.equal(parse(`${speaker}นึกในใจว่า "กลับ"`, { speaker }).items[0].speaker, speaker);
    assert.deepEqual(parse(`${speaker}กนึกในใจว่า "กลับ"`, { speaker: speaker + 'ก' }).items, []);
});

test('P04 rejects control characters, reserved syntax and risky payloads', () => {
    for (const field of [
        ' ', '\tกลับ', 'กลับ\u202E', '&lt;img&gt;', '&#60;img&#62;',
        'กลับ {{user}}', 'https://example.com', 'mailto:hello@example.com',
        '/send กลับ', '[[CADENCE:ZONE_A]]', 'คำ::สั่ง',
    ]) {
        assert.deepEqual(parse(`ในจดหมายเขียนว่า "${field}"`).items, [], field);
    }
    const text = "  d'Artagnan | รอก่อน 🌙  ";
    assert.equal(parse(`ในจดหมายเขียนว่า "${text}"`).items[0].text, text);
});

test('P05 limits raw UTF-16 length and quickly rejects incomplete wrappers', () => {
    const raw = letter + '\n\n' + '🌙'.repeat(Math.floor((65_536 - letter.length - 2) / 2));
    const atLimit = raw.padEnd(65_536, 'ก');
    assert.equal(parse(atLimit).items.length, 1);
    assert.deepEqual(parse(atLimit + 'ก'), { items: [], reasons: ['over_limit'], reservedLines: [] });
    const unclosed = '<reasoning>'.repeat(Math.floor(65_536 / '<reasoning>'.length));
    assert.deepEqual(parse(unclosed).reasons, ['ambiguous_wrapper']);
    assert.deepEqual(parse(' '.repeat(65_535) + '"').items, []);
    assert.deepEqual(parse(null).items, []);
});
