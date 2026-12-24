import test from 'node:test';
import assert from 'node:assert/strict';
import {
    detectStructuralRuts,
    evaluateAntiRut,
    countSlopGuardPromptLines,
} from '../antirut.js';
import {
    stripBotCodeNoise,
    buildScanPacket,
    parsePreflightResponse,
    parseOppositionResponse,
    checkOuroborosTiming,
} from '../preflight.js';

// ───────────────────────── Anti-Rut 6 Rules + Nudge Budget ─────────────────────────

test('Anti-Rut rule 2: stalled_opening fires on 2 consecutive stall openings and ignores dialogue openings', () => {
    const chat = [
        { is_user: false, mes: 'เขาชะงักไปครู่หนึ่งก่อนจะหันมามอง\n\n"ว่าไง"' },
        { is_user: true, mes: 'ไม่มีอะไร' },
        { is_user: false, mes: 'หลินเหยียนถอนหายใจเบาๆ พลางหลุบตาลง\n\n"จริงเหรอ"' },
    ];
    const r = detectStructuralRuts(chat);
    assert.ok(r.triggered.includes('stalled_opening'));

    const cleanChat = [
        { is_user: false, mes: '"ว่าไง" เขาหันมามอง' },
        { is_user: false, mes: '"จริงเหรอ" หลินเหยียนวางถ้วยชาลง' },
    ];
    assert.ok(!detectStructuralRuts(cleanChat).triggered.includes('stalled_opening'));
});

test('Anti-Rut rule 1 & 3: question_ending and waiting_ending fire on 2 consecutive Thai endings', () => {
    const chat = [
        { is_user: false, mes: '"เจ้าคิดจะไปคนเดียวจริงๆ เหรอ" เขาเงียบไป รอฟังคำตอบอย่างใจเย็น' },
        { is_user: false, mes: '"หรือว่าเจ้ามีแผนอื่นอยู่แล้วล่ะ?" เธอส่งสายตารออยู่เงียบๆ' },
    ];
    const r = detectStructuralRuts(chat);
    assert.ok(r.triggered.includes('question_ending'));
    assert.ok(r.triggered.includes('waiting_ending'));
});

test('Anti-Rut rule 4: emotional_coda fires on 3 consecutive short reflective closing paragraphs', () => {
    const chat = [
        { is_user: false, mes: '"ไปเถอะ"\n\nความเงียบแผ่คลุมไปทั่วห้องเหมือนหมอกเย็น' },
        { is_user: false, mes: '"ก็ได้"\n\nแววตานั้นซ่อนความรู้สึกที่พูดไม่ออกเอาไว้' },
        { is_user: false, mes: '"เข้าใจแล้ว"\n\nคืนนี้ช่างยาวนานกว่าทุกคืนที่ผ่านมา' },
    ];
    const r = detectStructuralRuts(chat);
    assert.ok(r.triggered.includes('emotional_coda'));
});

test('Anti-Rut rule 5: frozen_monologue fires when >1800 chars with <12% dialogue after user spoke', () => {
    const longThought = 'เขาคิดทบทวนเรื่องราวทั้งหมดอย่างเงียบงันในใจ '.repeat(55);
    const chat = [
        { is_user: true, mes: '"ตกลงนายจะช่วยไหม"' },
        { is_user: false, mes: `${longThought}\n\n"อืม"` },
        { is_user: true, mes: '"พูดอะไรหน่อยสิ"' },
        { is_user: false, mes: `${longThought}\n\n"เข้าใจแล้ว"` },
    ];
    const r = detectStructuralRuts(chat);
    assert.ok(r.triggered.includes('frozen_monologue'));
});

test('Anti-Rut rule 6: uniform_structure fires when 3 consecutive replies have identical paragraph count & <15% length spread', () => {
    const p = 'ก'.repeat(120);
    const chat = [
        { is_user: false, mes: `${p}\n\n${p}\n\n${p}` },
        { is_user: false, mes: `${p}\n\n${p}\n\n${p}ขข` },
        { is_user: false, mes: `${p}\n\n${p}\n\n${p}คคค` },
    ];
    const r = detectStructuralRuts(chat);
    assert.ok(r.triggered.includes('uniform_structure'));
});

test('Anti-Rut honors cooldowns, max 1 nudge/turn, Slop Guard Nudge Budget, AYC bypass, and Lust pause', () => {
    const chat = [
        { is_user: false, mes: 'เขาชะงักไปครู่หนึ่ง "ว่าไงเหรอ"' },
        { is_user: false, mes: 'เธอถอนหายใจ "จริงไหม"' },
    ];

    // Normal fire picks the question rule first and sets a one-turn cooldown.
    const r1 = evaluateAntiRut({ chat, enabled: true, turnNumber: 10 });
    assert.equal(r1.status, 'fired');
    assert.equal(r1.ruleId, 'question_ending');
    assert.ok(r1.nudge.startsWith('[Anti-Rut]'));
    assert.equal(r1.nextCooldowns.question_ending, 11);

    // A reevaluation on the same turn can pick the lower-priority stalled_opening rule.
    const r2 = evaluateAntiRut({ chat, enabled: true, cooldowns: r1.nextCooldowns, turnNumber: 10 });
    assert.equal(r2.status, 'fired');
    assert.equal(r2.ruleId, 'stalled_opening');
    assert.equal(r2.nextCooldowns.stalled_opening, 13);

    // Both on cooldown -> status === 'cooldown'
    const r3 = evaluateAntiRut({ chat, enabled: true, cooldowns: r2.nextCooldowns, turnNumber: 10 });
    assert.equal(r3.status, 'cooldown');
    assert.equal(r3.nudge, '');

    // Bypassed when As you command is active
    const rAyc = evaluateAntiRut({ chat, enabled: true, aycActive: true, turnNumber: 20 });
    assert.equal(rAyc.status, 'bypassed_ayc');

    // Yields when Slop Guard has >= 2 active lines
    assert.equal(countSlopGuardPromptLines('Avoid:\n- อย่าใช้ อย่างถือสิทธิ์\n- อย่าใช้ หัวเราะแห้งแล้ง'), 2);
    const rSlop = evaluateAntiRut({ chat, enabled: true, slopGuardLines: 2, turnNumber: 20 });
    assert.equal(rSlop.status, 'yielded_slop');

    // Paused during Intimacy · Lust
    const rLust = evaluateAntiRut({ chat, enabled: true, beatSignal: { pauseAntiRut: true }, turnNumber: 20 });
    assert.equal(rLust.status, 'paused_lust');
});

// ───────────────────────── Pre-Flight Local Coverage Meter & Parsers ─────────────────────────

test('stripBotCodeNoise strips HTML/CSS/scripts/base64 and tracks stripped char count', () => {
    const dirty = '<style>.box { color: red; }</style><div class="hero">หอคอยนาฬิกาเก่า</div><script>alert(1)</script>';
    const { clean, strippedChars } = stripBotCodeNoise(dirty);
    assert.equal(clean, 'หอคอยนาฬิกาเก่า');
    assert.ok(strippedChars > 50);
});

test('buildScanPacket computes Coverage Meter across core, full, and custom scopes with zero silent truncation', () => {
    const char = {
        name: 'หลินเหยียน',
        description: '<style>body{}</style>จอมยุทธ์พเนจรแห่งหุบเขาหมอก',
        first_mes: 'ฝนตกลงมาไม่ขาดสายหน้าโรงเตี๊ยม',
    };
    const loreEntries = [
        { comment: 'กฎยุทธภพ', content: 'ห้ามใช้ปราณต้องห้ามในเมืองหลวง', constant: true },
        { comment: 'ความลับตระกูลหลิน', content: 'แท้จริงแล้วตระกูลหลินถูกใส่ร้ายเมื่อสิบปีก่อน', constant: false },
        { comment: 'แผนที่ลับ', content: 'เส้นทางใต้ดินเชื่อมไปยังวังหลัง', constant: false },
    ];

    const core = buildScanPacket({ char, loreEntries, scope: 'core' });
    assert.equal(core.counts.constantTotal, 1);
    assert.equal(core.counts.keywordTotal, 2);
    assert.equal(core.skippedEntries.length, 2, 'Core scope must list skipped Keyword Lore explicitly');
    assert.ok(core.codeStrippedChars > 0);
    assert.ok(core.coveragePct < 100);

    const full = buildScanPacket({ char, loreEntries, scope: 'full' });
    assert.equal(full.coveragePct, 100);
    assert.equal(full.skippedEntries.length, 0);
    assert.ok(full.packetText.includes('ความลับตระกูลหลิน'));

    const custom = buildScanPacket({ char, loreEntries, scope: 'custom', customCharLimit: 120 });
    assert.ok(custom.includedChars <= 120);
    assert.ok(custom.skippedEntries.length > 0, 'Custom ceiling must disclose skipped entries');
});

test('parsePreflightResponse strictly validates toggle enums, 13 standard tags, and pairs Status with romance/rpg HUD', () => {
    const raw = `<think>analyzing card</think>
\`\`\`json
{
  "toggles": {
    "writingStyle": "inner",
    "resistance": "prove",
    "length": "novel",
    "pov": "third",
    "hudBundle": "rpg",
    "invalidKey": "foo"
  },
  "reason_th": "บอทนี้เน้นการเอาตัวรอดและชิงไหวชิงพริบ",
  "grounding": {
    "theme_tone": "ดาร์กแฟนตาซีชิงไหวชิงพริบ",
    "period_era": "จีนโบราณสมมติ",
    "setting": "เมืองหลวงท่ามกลางฝน",
    "logic_boundaries": "กำลังภายในมีขีดจำกัดและมีราคาต้องจ่าย"
  },
  "tags": ["mystery", "Mindgames", "NotAllowedTag", "Cultivation", "Horror"],
  "opposition_status": "weak",
  "opposition_note_th": "มีคู่แข่งเกริ่นไว้แต่ยังไม่มีแผนการชัดเจน"
}
\`\`\``;
    const parsed = parsePreflightResponse(raw);
    assert.equal(parsed.toggles.writingStyle, 'inner');
    assert.equal(parsed.toggles.hudBundle, 'rpg');
    assert.equal(parsed.toggles.invalidKey, undefined);
    assert.deepEqual(
        parsed.tags,
        ['Mystery', 'Mindgames', 'Cultivation', 'Status'],
        'Maps up to 3 core genre tags and pairs Status automatically when hudBundle is rpg',
    );
    assert.equal(parsed.opposition_status, 'weak');

    // romance HUD also pairs Status without duplicating if already returned
    const rom = parsePreflightResponse(JSON.stringify({
        toggles: { hudBundle: 'romance' },
        tags: ['Romance', 'Status', 'Slow-Burn'],
    }));
    assert.deepEqual(rom.tags, ['Romance', 'Slow-Burn', 'Status']);

    // scene/off HUD does NOT auto-add Status unless explicitly recommended
    const sceneOnly = parsePreflightResponse(JSON.stringify({
        toggles: { hudBundle: 'scene' },
        tags: ['Story', 'Time', 'Politics', 'Horror'],
    }));
    assert.deepEqual(sceneOnly.tags, ['Story', 'Time', 'Politics']);
});

test('parseOppositionResponse enforces surface depth invariant (no Ouroboros seed) and preserves hidden seed', () => {
    const surf = parseOppositionResponse(
        JSON.stringify({
            title_th: 'หัวหน้ากองปราบ',
            summary_th: 'ตามล่าตัวละครอย่างเปิดเผย',
            zone_a_text: 'หัวหน้ากองปราบจ้าวเฝ้าตรวจทุกประตูเมือง',
            ouroboros_seed_en: 'SHOULD BE CLEARED FOR SURFACE',
        }),
        { kind: 'person', depth: 'surface' },
    );
    assert.equal(surf.ouroboros_seed_en, '', 'Surface depth must have empty Ouroboros seed');
    assert.ok(surf.zone_a_text.includes('กองปราบ'));

    const hidden = parseOppositionResponse(
        JSON.stringify({
            title_th: 'เงาหลังม่าน',
            summary_th: 'ภัยเงียบที่ยังไม่เปิดเผยตัว',
            zone_a_text: 'บรรยากาศในเมืองตึงเครียดผิดปกติ',
            ouroboros_seed_en: 'Secret mastermind behind the merchant guild.',
        }),
        { kind: 'faction', depth: 'hidden' },
    );
    assert.equal(hidden.depth, 'hidden');
    assert.equal(hidden.ouroboros_seed_en, 'Secret mastermind behind the merchant guild.');
});

test('checkOuroborosTiming detects active seeds and locked fates cleanly', () => {
    assert.equal(checkOuroborosTiming({}).active, false);
    const locked = checkOuroborosTiming({ ouroboros: { fates: [{ id: 1, locked: true }], seeds: [{ id: 's1' }] } });
    assert.equal(locked.active, true);
    assert.equal(locked.hasLockedFate, true);
    assert.ok(locked.note.includes('ล็อกชะตา'));
});

test('parsePreflightResponse and parseOppositionResponse sanitize em-dashes and player meta terms without altering Thai UI notes', () => {
    const pfRaw = JSON.stringify({
        toggles: { writingStyle: 'inner', length: 'novel' },
        reason_th: 'เหมาะกับผู้เล่นที่ชอบเนื้อเรื่องเข้มข้น — เดินเรื่องช้าแต่แน่น',
        grounding: {
            theme_tone: 'Dark political drama — high stakes for the player',
            period_era: 'Fictional late-imperial China – turbulent dynasty',
            setting: 'Capital city where ผู้เล่น arrives under a false name',
            logic_boundaries: 'Low magic — the player cannot bend physics',
        },
        tags: ['Politics', 'Mindgames'],
        opposition_status: 'weak',
        opposition_note_th: 'ผู้เล่นยังไม่มีศัตรูหลัก — ควรเพิ่มฝ่ายตรงข้าม',
    });
    const pf = parsePreflightResponse(pfRaw);
    for (const val of Object.values(pf.grounding)) {
        assert.ok(!val.includes('—'), `grounding must not contain em-dash: ${val}`);
        assert.ok(!val.includes('–'), `grounding must not contain en-dash: ${val}`);
        assert.ok(!val.includes('ผู้เล่น'), `grounding must not contain ผู้เล่น: ${val}`);
        assert.ok(!/\bthe\s+player\b/i.test(val), `grounding must not contain "the player": ${val}`);
    }
    assert.ok(pf.grounding.theme_tone.includes('{{user}}'));
    assert.ok(pf.grounding.setting.includes('{{user}}'));
    assert.ok(pf.grounding.logic_boundaries.includes('{{user}}'));
    assert.ok(pf.reason_th.includes('ผู้เล่น') && pf.reason_th.includes('—'), 'reason_th must stay untouched');
    assert.ok(pf.opposition_note_th.includes('ผู้เล่น') && pf.opposition_note_th.includes('—'), 'opposition_note_th must stay untouched');

    const oppRaw = JSON.stringify({
        title_th: 'ขุนนางฝ่ายขวา — คู่ปรับผู้เล่น',
        summary_th: 'คอยจับตาผู้เล่นอย่างใกล้ชิด — ยังไม่ลงมือตรงๆ',
        zone_a_text: 'Lord Zhao — head of the northern bureau — watches ผู้เล่น and presses the player through tax audits.',
        ouroboros_seed_en: 'Plans to frame {{user}} at the autumn banquet.',
    });
    const opp = parseOppositionResponse(oppRaw, { kind: 'person', depth: 'active' });
    assert.ok(!opp.zone_a_text.includes('—'));
    assert.ok(!opp.zone_a_text.includes('ผู้เล่น'));
    assert.ok(!/\bthe\s+player\b/i.test(opp.zone_a_text));
    assert.ok(opp.zone_a_text.includes('{{user}}'));
    assert.ok(opp.summary_th.includes('ผู้เล่น') && opp.summary_th.includes('—'), 'summary_th must stay untouched');
});
