import test from 'node:test';
import assert from 'node:assert/strict';
import {
    detectIntimacySignal,
    sanitizeForIntimacyDetection,
} from '../intimacy-detector.js';

test('intimacy-detector true positives: single Thai Tier 1 terms trigger immediately', () => {
    for (const term of ['ร่วมรัก', 'สอดใส่', 'ครางกระเส่า', 'ร่วมหอ', 'เสียวซ่าน', 'แก่นกาย']) {
        assert.equal(
            detectIntimacySignal([{ role: 'assistant', content: `ทั้งสองคน${term}กันในห้องเงียบ` }]),
            true,
            `Thai Tier 1 term "${term}" must trigger`,
        );
    }
    // Also works with ST chat object shape ({ is_user, is_system, mes })
    assert.equal(
        detectIntimacySignal([{ is_user: false, is_system: false, mes: 'เสียงครางกระเส่าดังแผ่วในความมืด' }]),
        true,
    );
});

test('intimacy-detector true positives: two distinct Thai Tier 2 categories across 2 turns', () => {
    const msgs = [
        { role: 'assistant', content: 'เขาค่อยๆ ปลดกระดุมเสื้อเชิ้ตของตัวเองออกช้าๆ' },
        { role: 'user', content: 'ฉันขยับขึ้นไปนั่งคร่อมบนตักเขาอย่างใจเย็น' },
    ];
    assert.equal(detectIntimacySignal(msgs), true);
});

test('intimacy-detector true positives: English Tier 1 and two distinct Tier 2 categories', () => {
    assert.equal(
        detectIntimacySignal([{ role: 'assistant', content: 'The slow foreplay left them both breathless.' }]),
        true,
    );
    assert.equal(
        detectIntimacySignal([{ role: 'user', content: 'She climaxed against his shoulder.' }]),
        true,
    );
    assert.equal(
        detectIntimacySignal([
            { role: 'user', content: 'He began to unbutton his shirt slowly.' },
            { role: 'assistant', content: 'She straddled him on the desk, hands gripping his shoulders.' },
        ]),
        true,
    );
});

test('intimacy-detector true negatives: Thai false-friend words (ร่วมรักษา, ร่วมรักษากฎ)', () => {
    assert.equal(
        detectIntimacySignal([
            { role: 'assistant', content: 'พวกเราต้องร่วมรักษากฎของตระกูลและร่วมรักษาคนเจ็บในค่าย' },
        ]),
        false,
    );
});

test('intimacy-detector true negatives: single Tier 2 category in normal/action scenes', () => {
    assert.equal(
        detectIntimacySignal([{ role: 'user', content: 'เขาปลดกระดุมเสื้อคลุมออกก่อนเดินเข้าห้องประชุม' }]),
        false,
    );
    assert.equal(
        detectIntimacySignal([{ role: 'assistant', content: 'อัศวินพุ่งเข้าชาร์จแล้วกดร่างลงกับพื้นหินเพื่อปลดอาวุธ' }]),
        false,
    );
});

test('intimacy-detector true negatives: repeated same Tier 2 category twice without a second category', () => {
    assert.equal(
        detectIntimacySignal([
            { role: 'user', content: 'เขาปลดกระดุมเสื้อคลุมแล้วปลดเข็มขัดดาบวางไว้บนโต๊ะ' },
            { role: 'assistant', content: 'อีกฝ่ายก็ปลดซิปเสื้อแจ็กเก็ตออกเพราะอากาศร้อน' },
        ]),
        false,
    );
});

test('intimacy-detector true negatives: mild romance and unrelated acronyms (bbc)', () => {
    assert.equal(
        detectIntimacySignal([
            { role: 'user', content: 'ฉันกอดเขาเบาๆ แล้วจูบแก้มก่อนจะเปิดข่าว BBC ฟัง' },
            { role: 'assistant', content: 'He hugged her gently and kissed her forehead while the bbc broadcast played.' },
        ]),
        false,
    );
});

test('intimacy-detector true negatives: signal words only inside <hud>, <thinking>, <thought>, or <details>', () => {
    const wrapped = [
        {
            role: 'assistant',
            content: [
                '<thinking>User might escalate to foreplay or ร่วมรัก soon, stay in character.</thinking>',
                '<thought>Check if สอดใส่ or climax happens later.</thought>',
                '<details><summary>Notes</summary>ปลดกระดุม นั่งคร่อม หัวนม หอบกระเส่า</details>',
                'เขารินชาร้อนใส่ถ้วยแล้วเลื่อนมาวางตรงหน้าอย่างสุภาพ',
                '<hud>\nloc: ห้องรับแขก\nnote: ร่วมรัก สอดใส่ ปลดกระดุม นั่งคร่อม\n</hud>',
            ].join('\n'),
        },
    ];
    assert.equal(detectIntimacySignal(wrapped), false);
    const cleaned = sanitizeForIntimacyDetection(wrapped[0].content);
    assert.ok(!cleaned.includes('ร่วมรัก'));
    assert.ok(!cleaned.includes('foreplay'));
    assert.ok(cleaned.includes('เขารินชาร้อนใส่ถ้วย'));
});

test('intimacy-detector true negatives: signal words older than the 2-message window (3rd message back)', () => {
    const msgs = [
        { role: 'assistant', content: 'ทั้งคู่ร่วมรักกันอย่างเร่าร้อนเมื่อคืนก่อน' },
        { role: 'user', content: 'เช้าวันต่อมาฉันเดินลงมากินข้าวต้มที่ห้องครัว' },
        { role: 'system', content: 'System note: ร่วมรัก สอดใส่' },
        { role: 'assistant', content: 'เขานั่งอ่านหนังสือพิมพ์อยู่ข้างหน้าต่างพลางจิบกาแฟ' },
    ];
    assert.equal(detectIntimacySignal(msgs), false);
});
