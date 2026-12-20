import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    DEFAULTS,
    sanitizeSettings,
    resolveEffectiveConfig,
    composeZoneA,
    composeZoneC,
    applyCadenceToPromptMessages,
    exportConfigBundle,
    importConfigBundle,
} from '../lib.js';
import {
    EPISTEMIC_BOUNDARY_PROMPT,
    PHYSICAL_CONTINUITY_PROMPT,
    THINKING_HYGIENE_PROMPT,
    LUST_CHOREOGRAPHY_BLOCK,
    SENTINEL_A,
    SENTINEL_C,
} from '../prompts.js';

const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    return haystack.split(needle).length - 1;
}

test('v0.5.5 Zone A includes Epistemic Boundary, Physical Continuity, and Thinking Hygiene checklist with zero U+2014', () => {
    const resolved = resolveEffectiveConfig({
        global: DEFAULTS.global,
        modelName: 'claude-opus-5.5',
    });
    const zoneA = composeZoneA(resolved, { thinkingHygiene: true });

    assert.ok(zoneA.includes('[EPISTEMIC BOUNDARY - NARRATOR VS. CHARACTERS]'));
    assert.ok(zoneA.includes('Unvoiced content is Narrator-only, regardless of formatting.'));
    assert.ok(zoneA.includes('[PHYSICAL CONTINUITY & BLOCKING - BODY, HANDS & SPACE]'));
    assert.ok(zoneA.includes('One hand, one occupation.'));
    assert.ok(zoneA.includes('Verify epistemic boundary (saw/heard vs. unvoiced thought) and hand/body state before drafting.'));

    for (const block of [EPISTEMIC_BOUNDARY_PROMPT, PHYSICAL_CONTINUITY_PROMPT, THINKING_HYGIENE_PROMPT, LUST_CHOREOGRAPHY_BLOCK]) {
        assert.ok(!block.includes('—'), 'New prompt blocks must contain zero U+2014 em-dashes');
    }
    assert.ok(!zoneA.includes('—'), 'Composed Zone A must contain zero U+2014 em-dashes');
});

test('v0.5.5 Zone C injection matrix across Opus 5.5, DeepSeek v4, and Gemini adapters', () => {
    const intimateMessages = [
        { role: 'user', content: 'เขาปลดกระดุมเสื้อเชิ้ตออกแล้วดึงเธอเข้าหา' },
        { role: 'assistant', content: 'เธอขยับขึ้นนั่งคร่อมบนตักเขาอย่างช้าๆ' },
    ];
    const normalMessages = [
        { role: 'user', content: 'เรานั่งคุยกันเรื่องแผนเดินทางพรุ่งนี้' },
        { role: 'assistant', content: 'เขากางแผนที่ลงบนโต๊ะไม้แล้วชี้เส้นทางสายเหนือ' },
    ];

    for (const modelName of ['claude-opus-5.5', 'deepseek-v4', 'gemini-3.6-pro', 'gemini-4-helium']) {
        const resolved = resolveEffectiveConfig({ global: DEFAULTS.global, modelName });
        const zoneABaseline = composeZoneA(resolved, { thinkingHygiene: true });

        // 1. mode === 'lust' -> LUST_CHOREOGRAPHY_BLOCK appears exactly once (even if autoChoreography: false)
        const lustZoneC = composeZoneC(resolved, {
            beatMode: 'lust',
            autoChoreography: false,
            recentMessages: intimateMessages,
            adultFrameActive: true,
        });
        assert.equal(countOccurrences(lustZoneC, LUST_CHOREOGRAPHY_BLOCK), 1, `${modelName}: lust must include choreography once`);
        assert.ok(
            lustZoneC.indexOf('[Scene Direction: Unfiltered Adult Intimacy') < lustZoneC.indexOf(LUST_CHOREOGRAPHY_BLOCK),
            `${modelName}: choreography must follow Lust mode frame`,
        );
        assert.ok(!lustZoneC.includes('—'), `${modelName}: Zone C must contain zero U+2014`);

        // 2. mode === 'auto' + autoChoreography: true + signal matched -> appears once, no Lust handshake, Zone A unchanged
        const autoMatchedZoneC = composeZoneC(resolved, {
            beatMode: 'auto',
            autoChoreography: true,
            recentMessages: intimateMessages,
            adultFrameActive: false,
        });
        assert.equal(countOccurrences(autoMatchedZoneC, LUST_CHOREOGRAPHY_BLOCK), 1, `${modelName}: auto soft-trigger must inject choreography once`);
        assert.ok(!autoMatchedZoneC.includes('[Scene Direction: Unfiltered Adult Intimacy'), `${modelName}: auto soft-trigger must not switch to Lust frame`);
        assert.ok(!autoMatchedZoneC.includes('[Literary Craft Focus]'), `${modelName}: auto soft-trigger must not activate Adult CoT steering`);

        const promptMsgs = [
            { role: 'system', content: SENTINEL_A },
            ...intimateMessages,
            { role: 'system', content: SENTINEL_C },
        ];
        const injected = applyCadenceToPromptMessages(promptMsgs, {
            zoneA: zoneABaseline,
            zoneC: autoMatchedZoneC,
            appendMessages: [],
        });
        assert.equal(injected.applied, true);
        assert.equal(promptMsgs[0].content, zoneABaseline, `${modelName}: Zone A must remain unchanged on Auto soft-trigger`);
        assert.equal(promptMsgs.length, 4, `${modelName}: Auto soft-trigger must not append Lust handshake messages`);

        // 3. mode === 'auto' + autoChoreography: false + signal matched -> absent
        const autoDisabledZoneC = composeZoneC(resolved, {
            beatMode: 'auto',
            autoChoreography: false,
            recentMessages: intimateMessages,
        });
        assert.equal(countOccurrences(autoDisabledZoneC, LUST_CHOREOGRAPHY_BLOCK), 0, `${modelName}: disabled autoChoreography must not inject`);

        // 4. mode === 'auto' + autoChoreography: true + normal scene -> absent
        const autoNormalZoneC = composeZoneC(resolved, {
            beatMode: 'auto',
            autoChoreography: true,
            recentMessages: normalMessages,
        });
        assert.equal(countOccurrences(autoNormalZoneC, LUST_CHOREOGRAPHY_BLOCK), 0, `${modelName}: normal auto scene must not inject`);

        // 5. mode === 'hold' / 'ready' / 'drive' + signal matched -> absent
        for (const mode of ['hold', 'ready', 'drive']) {
            const otherZoneC = composeZoneC(resolved, {
                beatMode: mode,
                autoChoreography: true,
                recentMessages: intimateMessages,
            });
            assert.equal(countOccurrences(otherZoneC, LUST_CHOREOGRAPHY_BLOCK), 0, `${modelName}: ${mode} mode must not inject choreography`);
        }
    }
});

test('v0.5.5 sanitizeSettings defaults autoChoreography to true and round-trips through bundle export/import', () => {
    const def = sanitizeSettings({});
    assert.equal(def.autoChoreography, true);

    const disabled = sanitizeSettings({ autoChoreography: false });
    assert.equal(disabled.autoChoreography, false);

    const bundle = exportConfigBundle(disabled);
    const parsed = importConfigBundle(JSON.stringify(bundle));
    assert.equal(parsed.autoChoreography, false);
});

test('v0.5.5 UI and runtime wiring contracts for autoChoreography', () => {
    const uiSrc = readText('ui.js');
    const idxSrc = readText('index.js');

    assert.ok(uiSrc.includes('id="cad_set_autochoreography"'));
    assert.ok(uiSrc.includes('Auto intimacy choreography'));
    assert.ok(uiSrc.includes('Inject posture variety in Auto mode during intimate scenes'));
    assert.ok(idxSrc.includes('autoChoreography: s.autoChoreography'));
    assert.ok(idxSrc.includes('recentMessages: chatForTurn'));
});

test('v0.5.5 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(readText('manifest.json'));
    const pkg = JSON.parse(readText('package.json'));
    assert.ok(typeof VERSION === 'string' && VERSION.length > 0);
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
