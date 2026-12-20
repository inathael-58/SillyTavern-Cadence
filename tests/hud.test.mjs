import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveHudSchema,
    extractHudRaw,
    parseHudEntries,
    foldChatHudState,
    buildHudZoneAInstruction,
    formatCurrentSceneState,
    maskHudTextForDisplay,
    extractHudMaskLines,
    normalizeForHudMatch,
    isDomTextPartOfHud,
    stripHudFromPromptMessages,
    detectBuiltinHudEngine,
} from '../hud.js';
import {
    resolveEffectiveConfig,
    resolveEffectiveHud,
    composeZoneA,
    composeZoneC,
    applyCadenceToPromptMessages,
} from '../lib.js';
import { SENTINEL_A, SENTINEL_C } from '../prompts.js';

test('resolveHudSchema maps bundles and custom 1-3 fields accurately', () => {
    assert.equal(resolveHudSchema({ bundle: 'off' }).enabled, false);
    assert.deepEqual(resolveHudSchema({ bundle: 'scene' }).modules, ['scene']);
    assert.deepEqual(resolveHudSchema({ bundle: 'romance' }).modules, ['scene', 'vibe']);
    assert.deepEqual(resolveHudSchema({ bundle: 'rpg' }).modules, ['scene', 'rpg']);

    const custom = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, rpg: false },
        customFields: [
            { key: 'trust', label: 'ความไว้ใจ', type: 'bar' },
            { key: 'clues', label: 'เบาะแส', type: 'list' },
            { key: 'heat', label: 'ความตึงเครียด', type: 'counter' },
            { key: 'overflow', label: 'เกิน3ช่อง', type: 'text' },
        ],
    });
    assert.equal(custom.enabled, true);
    assert.deepEqual(custom.modules, ['scene', 'vibe']);
    assert.equal(custom.customFields.length, 3, 'Max 3 custom fields enforced');
    assert.ok(custom.keys.includes('trust'));
    assert.ok(!custom.keys.includes('overflow'));
});

test('extractHudRaw ignores <think> blocks, strips fences, and handles unclosed EOF tags', () => {
    const withThink = `<think>maybe put <hud>\nloc: WRONG\n</hud> later</think>
เธอเปิดประตูไม้เบาๆ

\`\`\`xml
<hud>
loc: โรงเตี๊ยมชั้นสอง | time: ยามจื่อ ฝนปรอย
</hud>
\`\`\``;
    const raw = extractHudRaw(withThink);
    assert.ok(raw.includes('โรงเตี๊ยมชั้นสอง'));
    assert.ok(!raw.includes('WRONG'));

    const truncated = 'เขาเดินออกไป\n<hud>\nloc: ตรอกแคบ\nhp: 70/100';
    const rawTrunc = extractHudRaw(truncated);
    assert.ok(rawTrunc.includes('ตรอกแคบ'));
    assert.ok(rawTrunc.includes('70/100'));
});

test('parseHudEntries handles pipe, newline, Thai colons, and key aliases', () => {
    const parsed = parseHudEntries(`
location: ห้องสมุดเก่า | time：ดึกสงัด
cast: หลินเหยียน (active), พ่อบ้าน (ambient)
hp: 82/100 (-10)
inventory: +มีดสั้นสนิม, -ยาห้ามเลือด
    `);
    assert.equal(parsed.loc, 'ห้องสมุดเก่า');
    assert.equal(parsed.time, 'ดึกสงัด');
    assert.equal(parsed.hp, '82/100 (-10)');
    assert.equal(parsed.inv, '+มีดสั้นสนิม, -ยาห้ามเลือด');
});

test('foldChatHudState folds Snapshot + Delta across turns and stays timeline-exact on swipe/edit', () => {
    const schema = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, rpg: true },
        customFields: [
            { key: 'trust', label: 'ความไว้ใจ', type: 'bar' },
            { key: 'clues', label: 'เบาะแส', type: 'list' },
        ],
    });

    const chat = [
        {
            is_user: false,
            mes: `ฉากเปิดเรื่อง\n<hud>\nloc: หน้าประตูเมือง | time: ยามโฉ่ว\ncast: หลินเหยียน, ทหารยาม (ambient)\nhp: 100/100 | mp: 60/60 | gold: 200\ninv: ดาบไม้, ยาห้ามเลือด\ntrust: 30/100\nclues: +ตราประทับแตก\n</hud>`,
        },
        { is_user: true, mes: 'เดินเข้าตรอกแล้วปะทะ' },
        {
            is_user: false,
            mes: `ฉากปะทะจบลง\n<hud>\nloc: ตรอกหลังโรงเตี๊ยม\nhp: -18 | mp: 45/60 | gold: +50\ninv: +มีดสั้นสนิม, -ยาห้ามเลือด\nclues: +จดหมายลับ\ntrust: +15\n</hud>`,
        },
    ];

    const folded = foldChatHudState(chat, schema);
    assert.equal(folded.hasData, true);
    assert.equal(folded.updatesCount, 2);
    assert.equal(folded.scene.loc, 'ตรอกหลังโรงเตี๊ยม');
    assert.equal(folded.scene.time, 'ยามโฉ่ว', 'Unchanged snapshot fields carry forward');
    assert.deepEqual(folded.scene.cast.active, ['หลินเหยียน']);
    assert.deepEqual(folded.scene.cast.ambient, ['ทหารยาม']);
    assert.equal(folded.rpg.hp.current, 82);
    assert.equal(folded.rpg.hp.max, 100);
    assert.equal(folded.lastDiff.hpDelta, -18);
    assert.equal(folded.rpg.mp.current, 45);
    assert.equal(folded.rpg.gold.value, 250);
    assert.equal(folded.lastDiff.goldDelta, 50);
    assert.deepEqual(folded.rpg.inv, ['ดาบไม้', 'มีดสั้นสนิม']);
    assert.deepEqual(folded.lastDiff.invAdded, ['มีดสั้นสนิม']);
    assert.deepEqual(folded.lastDiff.invRemoved, ['ยาห้ามเลือด']);
    assert.equal(folded.custom.trust.current, 45);
    assert.deepEqual(folded.custom.clues.items, ['ตราประทับแตก', 'จดหมายลับ']);

    // Simulate swipe / delete of last message -> timeline folds cleanly back to message 0
    const rewound = foldChatHudState(chat.slice(0, 1), schema);
    assert.equal(rewound.rpg.hp.current, 100);
    assert.deepEqual(rewound.rpg.inv, ['ดาบไม้', 'ยาห้ามเลือด']);
});

test('maskHudTextForDisplay performs EOF-safe streaming masking and final hiding', () => {
    assert.equal(maskHudTextForDisplay('เธอหันกลับมามอง\n<h', { streaming: true }), 'เธอหันกลับมามอง');
    assert.equal(maskHudTextForDisplay('เธอหันกลับมามอง\n<hu', { streaming: true }), 'เธอหันกลับมามอง');
    assert.equal(maskHudTextForDisplay('เธอหันกลับมามอง\n<hud', { streaming: true }), 'เธอหันกลับมามอง');
    assert.equal(maskHudTextForDisplay('เธอหันกลับมามอง\n<hud>\nloc: ห้องโถง', { streaming: true }), 'เธอหันกลับมามอง');
    assert.equal(
        maskHudTextForDisplay('เธอหันกลับมามอง\n```xml\n<hud>\nloc: ห้องโถง\n</hud>\n```', { streaming: false }),
        'เธอหันกลับมามอง',
    );
});

test('Cache-Safe API strip removes <hud> from ALL Zone B history while preserving Zone A & Zone C', () => {
    const schema = resolveHudSchema({ bundle: 'rpg' });
    const resolved = resolveEffectiveConfig({
        global: { hudBundle: 'rpg', modelAdapter: 'gemini' },
        modelName: 'gemini-3.6-flash',
    });

    const chat = [
        { is_user: false, mes: 'ตอนที่หนึ่ง\n<hud>\nloc: ป่าหมอก | hp: 90/100\n</hud>' },
    ];
    const folded = foldChatHudState(chat, schema);
    const zoneA = composeZoneA(resolved, { hudSchema: schema });
    const hudStateBlock = formatCurrentSceneState(folded, schema);
    const zoneC = composeZoneC(resolved, { beatMode: 'auto', hudStateBlock });

    const payload = [
        { role: 'system', content: SENTINEL_A },
        { role: 'assistant', content: 'ตอนที่หนึ่ง\n<hud>\nloc: ป่าหมอก | hp: 90/100\n</hud>' },
        { role: 'user', content: 'เดินต่อ' },
        { role: 'assistant', content: 'ตอนที่สอง\n```xml\n<hud>\nloc: ถ้ำหิน | hp: 80/100\n</hud>\n```' },
        { role: 'system', content: SENTINEL_C },
    ];

    const res = applyCadenceToPromptMessages(payload, { zoneA, zoneC, stripHud: true });
    assert.equal(res.applied, true);
    assert.equal(res.strippedHudCount, 2);
    assert.ok(payload[0].content.includes('# Scene State Block (<hud>)'), 'Zone A HUD contract preserved');
    assert.equal(payload[1].content, 'ตอนที่หนึ่ง', 'Older history <hud> stripped');
    assert.equal(payload[3].content, 'ตอนที่สอง', 'Latest assistant history <hud> stripped for cache stability');
    assert.ok(payload[4].content.includes('[Current Scene State]'), 'Zone C folded snapshot injected');
    assert.ok(payload[4].content.includes('loc: ป่าหมอก'));
});

test('Auto-Yield detects built-in bot engines (Nine Bells, Twin Rosary, TavernHelper) and honors force override', () => {
    const nineBells = detectBuiltinHudEngine({ char: { name: 'Nine Bells to Midnight', description: 'Maison Abîme' } });
    assert.equal(nineBells.detected, true);

    const twinRosary = detectBuiltinHudEngine({ char: { name: 'ประคำทวิภพ', first_mes: '双界念珠' } });
    assert.equal(twinRosary.detected, true);

    const mvu = detectBuiltinHudEngine({ chat: [{ is_user: false, mes: 'Hello <status_card>HP:10</status_card>' }] });
    assert.equal(mvu.detected, true);

    const plain = detectBuiltinHudEngine({ char: { name: 'หลินเหยียน', description: 'จอมยุทธ์พเนจร' }, chat: [{ mes: 'สวัสดี' }] });
    assert.equal(plain.detected, false);

    const resolved = resolveEffectiveConfig({ global: { hudBundle: 'rpg' } });
    const yielded = resolveEffectiveHud({ resolved, builtinEngine: twinRosary });
    assert.equal(yielded.autoYielded, true);
    assert.equal(yielded.schema.enabled, false);

    const forced = resolveEffectiveHud({ resolved, botEntry: { hudForceEnable: true }, builtinEngine: twinRosary });
    assert.equal(forced.autoYielded, false);
    assert.equal(forced.schema.enabled, true);
});

test('extractHudMaskLines extracts lines from last <hud>, ignores <think>, handles streaming unclosed <hud>, and returns null when absent', () => {
    assert.equal(extractHudMaskLines('เนื้อเรื่องธรรมดาที่ไม่มี HUD เลยสักบรรทัด'), null);

    const onlyInThink = '<think>draft\n<hud>\nloc: ไม่ควรดึง\n</hud>\n</think>\nเขายิ้มบางๆ แล้วเดินจากไป';
    assert.equal(extractHudMaskLines(onlyInThink), null, 'Must ignore <hud> inside <think>');

    const full = `<think>consider <hud>\nloc: WRONG\n</hud></think>
เซราฟินก้มหน้าลงจนหงอนเรืองแสงจางๆ

\`\`\`
<hud>
loc: ห้องนั่งเล่นชั้นสอง
time: ช่วงค่ำ ฝนโปรยบางๆ
cast: เซราฟิน, {{user}}
</hud>
\`\`\``;
    const lines = extractHudMaskLines(full);
    assert.deepEqual(lines, [
        'loc: ห้องนั่งเล่นชั้นสอง',
        'time: ช่วงค่ำ ฝนโปรยบางๆ',
        'cast: เซราฟิน, {{user}}',
    ]);

    // Unclosed <hud> at EOF is extracted in both streaming and final modes (v0.5.1)
    const streamingRaw = 'เธอยิ้มให้เบาๆ\n<hud>\nloc: ระเบียงไม้\nmood: อบอุ่น';
    assert.deepEqual(extractHudMaskLines(streamingRaw, { streaming: false }), [
        'loc: ระเบียงไม้',
        'mood: อบอุ่น',
    ]);
    assert.deepEqual(extractHudMaskLines(streamingRaw, { streaming: true }), [
        'loc: ระเบียงไม้',
        'mood: อบอุ่น',
    ]);
});

test('isDomTextPartOfHud matches single-line <p>, multi-line <p> with <br>, Markdown-stripped text, streaming prefixes, and rejects normal prose with colons', () => {
    const rawHudLines = [
        'loc: *ห้องนั่งเล่น* ชั้นสอง',
        'time: ช่วงค่ำ ฝนโปรย',
        'cast: **เซราฟิน**, พ่อบ้าน (ambient)',
        'mood: อบอุ่นปนเขิน',
    ];

    assert.equal(normalizeForHudMatch('**loc**:  *ห้องนั่งเล่น*  ชั้นสอง'), 'loc: ห้องนั่งเล่น ชั้นสอง');

    // Single-line <p> (DOMPurify stripped <hud> tags, Showdown stripped * and **)
    assert.equal(isDomTextPartOfHud('loc: ห้องนั่งเล่น ชั้นสอง', rawHudLines), true);
    assert.equal(isDomTextPartOfHud('cast: เซราฟิน, พ่อบ้าน (ambient)', rawHudLines), true);

    // Multi-line <p> joined by newline/space OR direct concatenation from <br>
    assert.equal(
        isDomTextPartOfHud('loc: ห้องนั่งเล่น ชั้นสอง\ntime: ช่วงค่ำ ฝนโปรย', rawHudLines),
        true,
    );
    assert.equal(
        isDomTextPartOfHud('loc: ห้องนั่งเล่น ชั้นสองtime: ช่วงค่ำ ฝนโปรย', rawHudLines),
        true,
    );

    // Streaming prefix (DOM slightly behind or slightly ahead of liveStreamRaw)
    assert.equal(isDomTextPartOfHud('mood: อบอุ่น', rawHudLines, { streaming: true }), true);
    assert.equal(isDomTextPartOfHud('mood: อบอุ่นปนเขินมาก', rawHudLines, { streaming: true }), true);
    assert.equal(isDomTextPartOfHud('mood: อบอุ่น', rawHudLines, { streaming: false }), false);

    // Must NEVER match normal Thai story prose even if it contains colons
    assert.equal(
        isDomTextPartOfHud('เขาเงยหน้าขึ้นเอ่ยด้วยน้ำเสียงเรียบนิ่ง: "ถ้าอย่างนั้นก็ตกลงตามนี้"', rawHudLines),
        false,
    );
    assert.equal(
        isDomTextPartOfHud('เวลา: ผ่านไปเนิ่นนานจนแทบไม่รู้ตัวว่าค่ำแล้ว', rawHudLines, { streaming: true }),
        false,
    );
    assert.equal(isDomTextPartOfHud('loc: ห้องนั่งเล่น ชั้นสอง', null), false);
});

