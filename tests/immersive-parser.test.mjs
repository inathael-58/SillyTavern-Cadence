import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseImmersive, stripFxLines } from '../immersive.js';
import { extractHudRaw, parseSceneCuesFromText } from '../hud.js';

const source = new URL('../docs/immersive/cases.json', import.meta.url);
const cases = JSON.parse(readFileSync(source, 'utf8'));

for (const { id, raw, context, items, stripped } of [...cases.auto, ...cases.fx1]) {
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
        if (stripped !== undefined) {
            assert.equal(stripFxLines(raw), stripped);
            assert.equal(stripFxLines(stripped), stripped);
        }
    });
}

const thought = 'ธามคิดในใจว่า “กลับเถอะ”';
const letter = 'ในจดหมายเขียนว่า "ประตูทิศเหนือ"';
const ticket = 'บนตั๋วรถไฟเขียนว่า "ที่นั่ง 17B"';

function parse(raw, overrides) {
    return parseImmersive(raw, { ...cases.defaults, ...overrides });
}

test('IS-08a: recognizes 15 precise phone paragraphs and preserves 15 ambiguous or unsafe passages', () => {
    const notifications = [
        ['ถึงสะพานแล้ว', 'curly'], ['ฝากเก็บร่มให้ด้วย', 'straight'],
        ['รถออก 06:10', 'curly'], ['รอที่แผงหนังสือ 3', 'straight'],
        ['เจอกันวันจันทร์นะ', 'curly'], ['ฝนเริ่มเบาลงแล้ว', 'straight'],
        ['กุญแจอยู่ในลิ้นชัก', 'curly'], ['คนขับเปลี่ยนจุดรับ', 'straight'],
        ['ชั้น 4 | ห้องริมหน้าต่าง', 'curly'], ['เอาชาอุ่นไหม 🍵', 'straight'],
        ['ป้ายถัดไปคือสวนสาธารณะ', 'curly'], ['ขอบคุณสำหรับหนังสือ', 'straight'],
        ['  ถึงตอนเย็น  ', 'curly'], ['ห้องซ้อมเปิดแล้ว', 'straight'],
        ['ก'.repeat(180), 'curly'],
    ];
    for (const [text, quoteStyle] of notifications) {
        const quote = quoteStyle === 'curly' ? `“${text}”` : `"${text}"`;
        const paragraph = 'ข้อความจากธามระบุว่า ' + quote;
        const raw = '🌧️ รินวางโทรศัพท์ลง\r\n\r\n  ' + paragraph + '\r\n\r\nหน้าจอดับลง';
        const [item, ...others] = parse(raw).items;
        assert.deepEqual(others, []);
        assert.equal(item.kind, 'phone', paragraph);
        assert.equal(item.source, 'auto');
        assert.equal(item.speaker, 'ธาม');
        assert.equal(item.text, text);
        assert.equal(raw.slice(item.start, item.end), paragraph);
    }

    const rejected = [
        'ธามอ่านข้อความว่า “มาถึงแล้ว”',
        'ข้อความจากมาลีระบุว่า “มาถึงแล้ว”',
        'ข้อความจากรินระบุว่า “มาถึงแล้ว”',
        'ข้อความจากเขาระบุว่า “มาถึงแล้ว”',
        'ข้อความจาก{{user}}ระบุว่า “มาถึงแล้ว”',
        'ข้อความจากธามระบุว่า “ฝนหยุดแล้ว"',
        'ข้อความจากธามระบุว่า “เขาบอกว่า “รอก่อน””',
        'ข้อความจากธามระบุว่า“ฝนหยุดแล้ว”',
        'ข้อความจากธามระบุว่า “มาแล้ว” แล้วรินหยิบกระเป๋า',
        'ข้อความจากธามระบุว่า “   ”',
        'ข้อความจากธามระบุว่า “https://example.invalid”',
        'ข้อความจากธามระบุว่า “{{user}}”',
        '> ข้อความจากธามระบุว่า “ยืมร่มหน่อย”',
        'ข้อความจากธามระบุว่า “รอที่\nประตูเหนือ”',
        `ข้อความจากธามระบุว่า “${'ก'.repeat(181)}”`,
    ];
    for (const raw of rejected) assert.deepEqual(parse(raw).items, [], raw);
});

test('IS-08a: trusts the replying name and shares the existing object slot', () => {
    const phone = 'ข้อความจากธามระบุว่า “ออกไปก่อนเลย”';
    const secondPhone = 'ข้อความจากธามระบุว่า “รออยู่ที่บ้าน”';
    assert.equal(parse(phone, { allowThought: false }).items[0].kind, 'phone');
    assert.deepEqual(parse(phone, { speaker: '' }).items, []);
    assert.deepEqual(parse(phone, { player: 'ธาม' }).items, []);
    assert.deepEqual(parse('<think>\n' + phone + '\n</think>').items, []);
    assert.deepEqual(parse(phone + '\n\n' + phone.replace(/[“”]/g, '"')).items, []);
    assert.deepEqual(parse([thought, phone, secondPhone, letter].join('\n\n')).items.map(item => item.kind), ['thought', 'phone']);
    assert.deepEqual(parse([ticket, phone].join('\n\n')).items.map(item => item.kind), ['ticket']);
    assert.equal(parse('ข้อความจากCafe\u0301 (A.*)ระบุว่า “มาถึงแล้ว”', { speaker: 'Café (A.*)' }).items[0].speaker, 'Café (A.*)');
});

test('IS-08b: 15 precise inscriptions fold and 15 ambiguous or unsafe passages stay in prose', () => {
    const samples = [
        {
            kind: 'photo',
            prefix: 'หลังภาพเขียนว่า',
            captions: ['ฤดูฝนปีนั้น', 'บ้านหลังสุดท้ายริมคลอง', 'พบกันที่ท่าน้ำ 06:20', 'ครบรอบ 3 ปี 📷',
                'ใกล้ทางรถไฟ | ภาพที่ 2', '  เก็บไว้ให้พี่  ', 'ด้านเหนือของสวน', 'ก'.repeat(180)],
            rejected: [
                'หน้าภาพเขียนว่า “บ้านเก่า”',
                'หลังภาพเขียนไว้ว่า “บ้านเก่า”',
                'หลังภาพเขียนว่า “บ้านเก่า" ',
                'หลังภาพเขียนว่า “เขาบอกว่า “บ้านเก่า””',
                'หลังภาพเขียนว่า “บ้านเก่า” และวางลง',
                'หลังภาพเขียนว่า “https://example.invalid/photo.png”',
                '> หลังภาพเขียนว่า “บ้านเก่า”',
                `หลังภาพเขียนว่า “${'ก'.repeat(181)}”`,
            ],
        },
        {
            kind: 'decree',
            prefix: 'ในราชโองการเขียนว่า',
            captions: ['ให้เปิดประตูเมืองยามรุ่งสาง', 'ส่งสารถึงเจ้าเมืองทางเหนือ', 'ให้พักราชการหนึ่งวัน',
                'ให้รับคณะทูตที่ท้องพระโรง', 'ประทับตรา ณ วันเพ็ญ', 'ชะลอการเดินทางจนกว่าน้ำจะลด', 'ก'.repeat(500)],
            rejected: [
                'ในประกาศเขียนว่า “ให้รอ”',
                'ในราชโองการเขียนว่า“ให้รอ”',
                'ในราชโองการเขียนว่า “ให้รอ\nหน้าประตู”',
                'ในราชโองการเขียนว่า “{{user}}”',
                'ในราชโองการเขียนว่า “   ”',
                '```text\nในราชโองการเขียนว่า “ให้รอ”\n```',
                `ในราชโองการเขียนว่า “${'ก'.repeat(501)}”`,
            ],
        },
    ];

    for (const { kind, prefix, captions, rejected } of samples) {
        for (const [index, text] of captions.entries()) {
            const quote = index % 2 === 0 ? `“${text}”` : `"${text}"`;
            const paragraph = `${prefix} ${quote}`;
            const before = '🕯️ กระดาษวางอยู่บนโต๊ะ\r\n\r\n  ';
            const raw = before + paragraph + '\r\n\r\nธามถอยออกมาหนึ่งก้าว';
            assert.deepEqual(parse(raw).items, [{
                source: 'auto', kind, speaker: null, text,
                start: before.length, end: before.length + paragraph.length,
            }], paragraph);
        }
        for (const raw of rejected) assert.deepEqual(parse(raw).items, [], raw);
    }
});

test('IS-08b: photo and decree use the existing object slot and ignore protected spans', () => {
    const photo = 'หลังภาพเขียนว่า “พรุ่งนี้ที่ท่าน้ำ”';
    const decree = 'ในราชโองการเขียนว่า "จงปิดประตูเมือง"';
    assert.deepEqual(parse([thought, photo, decree, ticket].join('\n\n')).items.map(item => item.kind), ['thought', 'photo']);
    assert.deepEqual(parse([decree, photo, letter].join('\n\n')).items.map(item => item.kind), ['decree']);
    assert.deepEqual(parse([photo, photo.replace(/[“”]/g, '"'), decree].join('\n\n')).items.map(item => item.kind), ['decree']);
    assert.equal(parse(decree, { speaker: '', player: '', allowThought: false }).items[0].kind, 'decree');
    assert.deepEqual(parse(`<think>\n${photo}\n</think>\n\n&lt;hud&gt;\n${decree}\n&lt;/hud&gt;`).items, []);
    assert.deepEqual(parse(`${photo}\n::cadfx1|T|ธาม|อย่าทำภาพหาย::`).items.map(item => item.kind), ['photo', 'thought']);
});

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

test('F01: fx1 thought preserves CRLF, story, HUD, bare HUD, and Cue ordering', () => {
    const bareHud = 'loc: สถานี\r\ntime: 23:47';
    const cue = '<cad_cue>\r\nA|ถาม|รอ\r\n</cad_cue>';
    const think = '<think>\r\nวางแผน\r\n</think>\r\n';
    const body = 'เขาหันมองนาฬิกา\r\n';
    const fx = '  ::cadfx1|T|ธาม|รั้งผมไว้ที::  \r\n';
    const raw = think + body + fx + bareHud + '\r\n' + cue;
    const keys = ['loc', 'time'];
    const beforeHud = extractHudRaw(raw, { allowedKeys: keys });
    const beforeCues = parseSceneCuesFromText(raw);
    const plan = parse(raw, { bareHudKeys: keys });
    assert.equal(plan.items.length, 1);
    assert.equal(plan.items[0].source, 'fx1');
    assert.equal(plan.items[0].kind, 'thought');
    assert.equal(plan.items[0].text, 'รั้งผมไว้ที');
    assert.equal(raw.slice(plan.items[0].start, plan.items[0].end), '::cadfx1|T|ธาม|รั้งผมไว้ที::');
    assert.equal(stripFxLines(raw), think + body + bareHud + '\r\n' + cue);
    assert.equal(extractHudRaw(raw, { allowedKeys: keys }), beforeHud);
    assert.deepEqual(parseSceneCuesFromText(raw), beforeCues);
});

test('F02: invalid, duplicate, misplaced, and extra-pipe fx1 lines drop B while keeping Auto and surrounding prose', () => {
    const damaged = [
        letter,
        'ประโยคไทยก่อนหน้า',
        '::cadfx1|T|ธาม|ต้อง|กลับ::',
        '::cadfx1|T|ธาม|ขาดท้าย',
        'ประโยคไทยด้านหลัง',
    ].join('\r\n\r\n');
    const plan = parse(damaged);
    assert.deepEqual(plan.reasons, ['invalid_fx']);
    assert.deepEqual(plan.items.map(({ source, kind }) => [source, kind]), [['auto', 'letter']]);
    assert.equal(plan.reservedLines.length, 2);
    const stripped = stripFxLines(damaged);
    assert.ok(stripped.includes('ประโยคไทยก่อนหน้า'));
    assert.ok(stripped.includes('ประโยคไทยด้านหลัง'));
    assert.ok(stripped.includes(letter));
    assert.ok(!stripped.includes('::cadfx1|'));
    assert.equal(stripFxLines(stripped), stripped);
});

test('F03: fx1 enforces 160/161 text & 256/257 line code-point limits, rejects L/K/lowercase/protected zones, and strips >65536 units', () => {
    const atTextLimit = '🌙'.repeat(158) + 'ก้';
    assert.equal(parse(`เขาหยุด\n::cadfx1|T|ธาม|${atTextLimit}::`).items[0].text, atTextLimit);
    const overTextLimit = parse(`เขาหยุด\n::cadfx1|T|ธาม|${atTextLimit}🌙::`);
    assert.deepEqual(overTextLimit.items, []);
    assert.deepEqual(overTextLimit.reasons, ['invalid_fx']);

    const maxSpeaker = 'ก'.repeat(48);
    const prefix = `::cadfx1|T|${maxSpeaker}|`;
    const room = 256 - Array.from(prefix).length - 2;
    const filler = 'ข'.repeat(100);
    assert.ok(room >= 100);
    const exactLine = `::cadfx1|T|${maxSpeaker}|${'ข'.repeat(160)}::`;
    assert.equal(Array.from(exactLine).length, 222);
    // Construct a 256-point line using leading spaces inside the text field (trim preserves length check on trimmed line)
    const padCount = 256 - Array.from(`::cadfx1|T|${maxSpeaker}|${filler}::`).length;
    const atLineLimit = `::cadfx1|T|${maxSpeaker}|${' '.repeat(padCount)}${filler}::`;
    assert.equal(Array.from(atLineLimit).length, 256);
    assert.equal(parse(`เขาหยุด\n${atLineLimit}`, { speaker: maxSpeaker }).items[0].text, filler);
    const overLineLimit = `::cadfx1|T|${maxSpeaker}|${' '.repeat(padCount + 1)}${filler}::`;
    assert.equal(Array.from(overLineLimit).length, 257);
    assert.deepEqual(parse(`เขาหยุด\n${overLineLimit}`, { speaker: maxSpeaker }).reasons, ['invalid_fx']);

    const rejected = [
        'เขาหยุด\n::cadfx1|L|ธาม|อย่าลืมกลับบ้าน::',
        'เขาหยุด\n::cadfx1|K|ธาม|ที่นั่ง 17B::',
        'เขาหยุด\n::cadfx1|L|อย่าลืมกลับบ้าน::',
        'เขาหยุด\n::cadfx1|K|ที่นั่ง 17B::',
        'เขาหยุด\n::cadfx1|t|ธาม|รั้งผมไว้ที::',
        'เขาหยุด\n::cadfx1|T|ธาม|รั้งผมไว้ที:: trailing',
        'เขาหยุด\n<hud>\nloc: สถานี\n::cadfx1|T|ธาม|ลับ::\n</hud>',
        'เขาหยุด\n<cad_cue>\nA|ถาม|รอ\n::cadfx1|T|ธาม|ลับ::\n</cad_cue>',
        'เขาหยุด\n<think>\nคิด\n::cadfx1|T|ธาม|ลับ::\n</think>',
        '<think>\nคิด\n</think>\n::cadfx1|T|ธาม|ลับ::',
        'เขาหยุด\nloc: สถานี\ntime: 23:47\n::cadfx1|T|ธาม|ลับ::',
        'เขาหยุด\n::cadfx1|T|ธาม|ลับ::\n<cad_cue>\nA|ถาม|รอ\n</cad_cue>\n<hud>\nloc: สถานี\n</hud>',
        'เขาหยุด\n::cadfx1|T|ธาม|ลับ::\n<hud>\nloc: สถานี\n</hud>\n<hud>\nloc: ใหม่\n</hud>',
    ];
    for (const raw of rejected) {
        const plan = parse(raw, { bareHudKeys: ['loc', 'time'] });
        assert.deepEqual(plan.items, [], raw);
        assert.deepEqual(plan.reasons, ['invalid_fx'], raw);
    }

    // Protocol v2 untouched
    assert.deepEqual(parse('เขาหยุด\n::cadfx2|L|ไว้เจอกัน::').reservedLines, []);
    assert.equal(stripFxLines('เขาหยุด\n::cadfx2|L|ไว้เจอกัน::'), 'เขาหยุด\n::cadfx2|L|ไว้เจอกัน::');

    // stripFxLines runs even above 65,536 UTF-16 code units
    const huge = 'ก'.repeat(65_537) + '\n::cadfx1|T|ธาม|ลับ::\nจบ';
    assert.deepEqual(parse(huge).reasons, ['over_limit']);
    assert.equal(stripFxLines(huge), 'ก'.repeat(65_537) + '\nจบ');
});

test('F04: duplicates prefer Auto over fx1 (including NFC and spoken prose); distinct fx1 claims thought slot only', () => {
    const nfcDup = 'ธามคิดในใจว่า “Cafe\u0301”\n\nเขาหันมองนาฬิกา\n::cadfx1|T|ธาม|Café::';
    const nfcPlan = parse(nfcDup);
    assert.deepEqual(nfcPlan.items.map(({ source, kind, text }) => [source, kind, text]), [
        ['auto', 'thought', 'Cafe\u0301'],
    ]);
    assert.deepEqual(nfcPlan.reasons, []);

    const proseDup = '“รั้งผมไว้ที”\n\nเขาหันมองนาฬิกา\n::cadfx1|T|ธาม|รั้งผมไว้ที::';
    const prosePlan = parse(proseDup);
    assert.deepEqual(prosePlan.items, []);
    assert.deepEqual(prosePlan.reasons, []);

    const win = `${letter}\n\n${thought}\n\nเขาหันมองนาฬิกา\n::cadfx1|T|ธาม|อย่าหันหลังกลับ::`;
    const winPlan = parse(win);
    assert.deepEqual(winPlan.items.map(({ source, kind, text }) => [source, kind, text]), [
        ['auto', 'letter', 'ประตูทิศเหนือ'],
        ['fx1', 'thought', 'อย่าหันหลังกลับ'],
    ]);
    assert.ok(stripFxLines(win).includes(letter));
    assert.ok(stripFxLines(win).includes(thought));
    assert.ok(!stripFxLines(win).includes('::cadfx1|'));
});

test('F03 (IS-06): rejects same-line duplicate <hud> or <cad_cue> blocks after fx1 while allowing one of each in order', () => {
    const dupHud = 'เขาหยุด\n::cadfx1|T|ธาม|ลับ::\n<hud>loc: A</hud><hud>loc: B</hud>';
    const dupHudPlan = parse(dupHud);
    assert.deepEqual(dupHudPlan.items, []);
    assert.deepEqual(dupHudPlan.reasons, ['invalid_fx']);

    const dupCue = 'เขาหยุด\n::cadfx1|T|ธาม|ลับ::\n<cad_cue>A|ก้าว|รอ</cad_cue><cad_cue>A|ถอย|คุม</cad_cue>';
    const dupCuePlan = parse(dupCue);
    assert.deepEqual(dupCuePlan.items, []);
    assert.deepEqual(dupCuePlan.reasons, ['invalid_fx']);

    const orderedPair = 'เขาหยุด\n::cadfx1|T|ธาม|ลับ::\n<hud>loc: สถานี</hud><cad_cue>A|ถาม|รอ</cad_cue>';
    const orderedPlan = parse(orderedPair);
    assert.equal(orderedPlan.items.length, 1);
    assert.equal(orderedPlan.items[0].source, 'fx1');
    assert.equal(orderedPlan.items[0].text, 'ลับ');
    assert.deepEqual(orderedPlan.reasons, []);
});

