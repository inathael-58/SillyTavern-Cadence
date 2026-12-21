import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    THAI_PROSE_GUARD,
    RAW_LANGUAGE_PROMPTS,
    BEAT_MODE_PROMPTS,
} from '../prompts.js';
import {
    VERSION,
    INHERIT,
    TOGGLE_DEFS,
    DEFAULT_GLOBAL_TOGGLES,
    getToggleOptionDesc,
    resolveEffectiveConfig,
    composeZoneA,
    composeZoneC,
    exportConfigBundle,
    importConfigBundle,
} from '../lib.js';

test('v0.5.8 THAI_PROSE_GUARD light and full include Pronoun & Register Lock, clean Pro-drop, and zero U+2014', () => {
    for (const level of ['light', 'full']) {
        const text = THAI_PROSE_GUARD[level];
        assert.ok(text.includes('Pronoun & Register Lock:'), `THAI_PROSE_GUARD.${level} must include Pronoun & Register Lock`);
        assert.ok(text.includes('ท่านXเข้าใจผิด'), `THAI_PROSE_GUARD.${level} must include title-as-subject example`);
        const proDropLine = text.split('\n').find(l => l.includes('Pro-drop & Particle Erosion'));
        assert.ok(proDropLine, `THAI_PROSE_GUARD.${level} must include Pro-drop & Particle Erosion line`);
        assert.equal(proDropLine.includes('ขอรับ'), false, `THAI_PROSE_GUARD.${level} Pro-drop line must not contain ขอรับ`);
        assert.ok(proDropLine.includes('(ครับ/ค่ะ/นะ/ว่ะ)'), `THAI_PROSE_GUARD.${level} Pro-drop line must use (ครับ/ค่ะ/นะ/ว่ะ)`);
        assert.equal(text.includes('\u2014'), false, `THAI_PROSE_GUARD.${level} must contain zero U+2014 em-dashes`);
    }
});

test('v0.5.8 rawLanguage toggle definition, defaults, 3-tier cascade, and config bundle round-trip', () => {
    const def = TOGGLE_DEFS.find(d => d.key === 'rawLanguage');
    assert.ok(def, 'rawLanguage must exist in TOGGLE_DEFS');
    assert.equal(DEFAULT_GLOBAL_TOGGLES.rawLanguage, 'card');

    const values = def.options.map(o => o.value);
    assert.deepEqual(values, ['card', 'heated', 'intimate', 'raw', 'unfiltered']);

    for (const opt of def.options) {
        assert.ok(opt.label.length <= 18, `rawLanguage option "${opt.value}" label "${opt.label}" must be <= 18 chars`);
        const desc = getToggleOptionDesc('rawLanguage', opt.value);
        assert.ok(desc && desc.length > 10, `rawLanguage option "${opt.value}" must return a non-empty desc`);
    }

    // 3-tier cascade (Global -> Bot -> Chat + INHERIT)
    const fromGlobal = resolveEffectiveConfig({
        global: { rawLanguage: 'heated' },
        bot: { rawLanguage: INHERIT },
        chat: { rawLanguage: INHERIT },
    });
    assert.equal(fromGlobal.effective.rawLanguage, 'heated');
    assert.equal(fromGlobal.sources.rawLanguage, 'global');

    const fromBot = resolveEffectiveConfig({
        global: { rawLanguage: 'heated' },
        bot: { rawLanguage: 'intimate' },
        chat: { rawLanguage: INHERIT },
    });
    assert.equal(fromBot.effective.rawLanguage, 'intimate');
    assert.equal(fromBot.sources.rawLanguage, 'bot');

    const fromChat = resolveEffectiveConfig({
        global: { rawLanguage: 'heated' },
        bot: { rawLanguage: 'intimate' },
        chat: { rawLanguage: 'unfiltered' },
    });
    assert.equal(fromChat.effective.rawLanguage, 'unfiltered');
    assert.equal(fromChat.sources.rawLanguage, 'chat');

    // Bundle export/import round-trip
    const bundle = exportConfigBundle({
        global: { rawLanguage: 'raw' },
        bots: { 'char.png': { toggles: { rawLanguage: 'unfiltered' } } },
    });
    const imported = importConfigBundle(JSON.stringify(bundle));
    assert.equal(imported.global.rawLanguage, 'raw');
    assert.equal(imported.bots['char.png'].toggles.rawLanguage, 'unfiltered');
});

test('v0.5.8 RAW_LANGUAGE_PROMPTS hygiene audit (zero U+2014, zero "explicit", 18+ vocab strictly in unfiltered)', () => {
    const levels = ['card', 'heated', 'intimate', 'raw', 'unfiltered'];
    const raw18Words = ['ควย', 'หี', 'เย็ด'];

    for (const level of levels) {
        const spec = RAW_LANGUAGE_PROMPTS[level];
        assert.ok(spec, `RAW_LANGUAGE_PROMPTS.${level} must exist`);
        for (const field of ['zoneA', 'zoneCGate', 'zoneCIntimateGate']) {
            const val = spec[field];
            assert.equal(typeof val, 'string', `${level}.${field} must be string`);
            assert.equal(val.includes('\u2014'), false, `${level}.${field} must contain zero U+2014 em-dashes`);
            assert.equal(/\bexplicit\b/i.test(val), false, `${level}.${field} must contain zero "explicit" word`);
            if (level !== 'unfiltered') {
                const withoutHia = val.replace(/เหี้ย/g, '');
                for (const w of raw18Words) {
                    assert.equal(withoutHia.includes(w), false, `${level}.${field} must not leak raw 18+ word "${w}"`);
                }
            }
        }
    }

    // Raw 18+ vocab bank must exist in unfiltered and never in default BEAT_MODE_PROMPTS.lust
    for (const w of raw18Words) {
        assert.ok(RAW_LANGUAGE_PROMPTS.unfiltered.zoneA.includes(w), `unfiltered.zoneA must include "${w}"`);
        assert.ok(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCIntimateGate.includes(w), `unfiltered.zoneCIntimateGate must include "${w}"`);
        assert.equal(BEAT_MODE_PROMPTS.lust.replace(/เหี้ย/g, '').includes(w), false, `BEAT_MODE_PROMPTS.lust must not leak "${w}"`);
    }
});

test('v0.5.8 composeZoneA and composeZoneC injection matrix across all 5 rawLanguage levels and modes', () => {
    const normalMessages = [
        { role: 'user', content: 'เรานั่งคุยกันเรื่องแผนเดินทางพรุ่งนี้' },
        { role: 'assistant', content: 'เขากางแผนที่ลงบนโต๊ะไม้แล้วชี้เส้นทางสายเหนือ' },
    ];
    const intimateMessages = [
        { role: 'user', content: 'เขาปลดกระดุมเสื้อเชิ้ตออกแล้วดึงเธอเข้าหา' },
        { role: 'assistant', content: 'เธอขยับขึ้นนั่งคร่อมบนตักเขาอย่างช้าๆ' },
    ];

    // 1. card adds nothing
    const cardRes = resolveEffectiveConfig({ global: { rawLanguage: 'card' }, modelName: 'claude-opus-5.5' });
    const cardZoneA = composeZoneA(cardRes);
    const cardZoneC = composeZoneC(cardRes, { beatMode: 'lust', recentMessages: intimateMessages });
    assert.equal(cardZoneA.includes('# Raw Language:'), false);
    assert.equal(cardZoneC.includes('Unfiltered 18+ register lock'), false);

    // 2. heated injects zoneA and zoneCGate on all turns
    const heatedRes = resolveEffectiveConfig({ global: { rawLanguage: 'heated' }, modelName: 'claude-opus-5.5' });
    assert.ok(composeZoneA(heatedRes).includes(RAW_LANGUAGE_PROMPTS.heated.zoneA));
    assert.ok(composeZoneC(heatedRes, { beatMode: 'auto', recentMessages: normalMessages }).includes(RAW_LANGUAGE_PROMPTS.heated.zoneCGate));

    // 3. intimate omits Zone C gate on normal auto turns, injects zoneCIntimateGate on drive, lust, and auto+intimate (even when autoChoreography=false)
    const intRes = resolveEffectiveConfig({ global: { rawLanguage: 'intimate' }, modelName: 'deepseek-v4' });
    assert.ok(composeZoneA(intRes).includes(RAW_LANGUAGE_PROMPTS.intimate.zoneA));
    assert.equal(
        composeZoneC(intRes, { beatMode: 'auto', recentMessages: normalMessages }).includes(RAW_LANGUAGE_PROMPTS.intimate.zoneCIntimateGate),
        false,
        'intimate must omit Zone C gate on normal auto turns',
    );
    assert.ok(
        composeZoneC(intRes, { beatMode: 'drive', recentMessages: normalMessages }).includes(RAW_LANGUAGE_PROMPTS.intimate.zoneCIntimateGate),
        'intimate must inject zoneCIntimateGate on drive',
    );
    assert.ok(
        composeZoneC(intRes, { beatMode: 'lust', recentMessages: normalMessages }).includes(RAW_LANGUAGE_PROMPTS.intimate.zoneCIntimateGate),
        'intimate must inject zoneCIntimateGate on lust',
    );
    assert.ok(
        composeZoneC(intRes, { beatMode: 'auto', autoChoreography: false, recentMessages: intimateMessages }).includes(RAW_LANGUAGE_PROMPTS.intimate.zoneCIntimateGate),
        'intimate must inject zoneCIntimateGate on auto + intimate messages even when autoChoreography is false',
    );

    // 4. raw injects zoneA and zoneCGate on all turns
    const rawRes = resolveEffectiveConfig({ global: { rawLanguage: 'raw' }, modelName: 'gemini-3.6-pro' });
    assert.ok(composeZoneA(rawRes).includes(RAW_LANGUAGE_PROMPTS.raw.zoneA));
    assert.ok(composeZoneC(rawRes, { beatMode: 'auto', recentMessages: normalMessages }).includes(RAW_LANGUAGE_PROMPTS.raw.zoneCGate));

    // 5. unfiltered injects zoneCGate on normal turns and switches to zoneCIntimateGate on drive, lust, and auto+intimate
    const unfRes = resolveEffectiveConfig({ global: { rawLanguage: 'unfiltered' }, modelName: 'gemini-4-helium' });
    const unfZoneA = composeZoneA(unfRes);
    assert.ok(unfZoneA.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneA));

    const unfNormalC = composeZoneC(unfRes, { beatMode: 'auto', recentMessages: normalMessages });
    assert.ok(unfNormalC.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCGate));
    assert.equal(unfNormalC.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCIntimateGate), false);

    for (const opts of [
        { beatMode: 'drive', recentMessages: normalMessages },
        { beatMode: 'lust', recentMessages: normalMessages },
        { beatMode: 'auto', autoChoreography: false, recentMessages: intimateMessages },
    ]) {
        const c = composeZoneC(unfRes, opts);
        assert.ok(c.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCIntimateGate), `unfiltered must switch to zoneCIntimateGate for ${opts.beatMode}`);
        assert.equal(c.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCGate), false, `unfiltered must not duplicate zoneCGate when zoneCIntimateGate is active`);
    }

    // 6. isImpersonate preserves Zone A byte-for-byte identical and omits all RAW_LANGUAGE_PROMPTS Zone C gates
    const unfZoneAImpersonate = composeZoneA(unfRes);
    assert.equal(unfZoneAImpersonate, unfZoneA);
    const impZoneC = composeZoneC(unfRes, {
        isImpersonate: true,
        beatMode: 'lust',
        recentMessages: intimateMessages,
        thinkingHygiene: true,
    });
    assert.equal(impZoneC.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCGate), false);
    assert.equal(impZoneC.includes(RAW_LANGUAGE_PROMPTS.unfiltered.zoneCIntimateGate), false);
});

test('v0.5.8 release parity check (manifest.json, package.json, lib.js)', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.5.8');
    assert.equal(manifest.version, '0.5.8');
    assert.equal(pkg.version, '0.5.8');
});
