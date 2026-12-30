import test from 'node:test';
import assert from 'node:assert/strict';
import {
    INHERIT,
    TOGGLE_DEFS,
    detectModelProfile,
    resolveEffectiveConfig,
    resolveWorldData,
    beatModeSignal,
    nextBeatModeAfterReply,
    composeZoneA,
    composeZoneC,
    inspectActivePresetForCadence,
    applyCadenceToPromptMessages,
    sanitizeSettings,
    exportConfigBundle,
    importConfigBundle,
    makePromptAnchor,
    resolveSamplingProfile,
    applyModelSamplingToSettings,
    STANDARD_TAGS,
    collectBotTagNames,
} from '../lib.js';
import { SENTINEL_A, SENTINEL_C, PROVIDER_SAMPLING, MODEL_ADAPTERS, buildProviderPreset } from '../prompts.js';

test('detectModelProfile handles all 5 families, provider prefixes, and Flash-tier', () => {
    const g = detectModelProfile('google/gemini-3.6-flash');
    assert.equal(g.family, 'gemini');
    assert.equal(g.isFlash, true);
    assert.equal(g.defaultThaiGuard, 'light');

    const gPro = detectModelProfile('gemini-4.0-pro');
    assert.equal(gPro.family, 'gemini');
    assert.equal(gPro.isFlash, false);

    const claude = detectModelProfile('anthropic/claude-opus-5.5');
    assert.equal(claude.family, 'claude');
    assert.equal(claude.isFlash, false);
    assert.equal(claude.defaultThaiGuard, 'light');

    const gpt = detectModelProfile('openai/gpt-5.5-mini');
    assert.equal(gpt.family, 'gpt');
    assert.equal(gpt.isFlash, true);
    assert.equal(gpt.defaultThaiGuard, 'full');

    const ds = detectModelProfile('openrouter/deepseek/deepseek-4.1-flash');
    assert.equal(ds.family, 'deepseek');
    assert.equal(ds.isFlash, true);
    assert.equal(ds.defaultThaiGuard, 'full');

    const glm = detectModelProfile('z-ai/glm-5.2');
    assert.equal(glm.family, 'glm');
    assert.equal(glm.isFlash, false);
    assert.equal(glm.defaultThaiGuard, 'full');

    const unk = detectModelProfile('custom-local-model');
    assert.equal(unk.family, null);
    assert.equal(unk.isFlash, false);
    assert.equal(unk.defaultThaiGuard, 'light');
});

test('3-tier cascade resolves Global -> Bot -> Chat with inherit fallback', () => {
    const res = resolveEffectiveConfig({
        global: { writingStyle: 'card', length: 'novel', modelAdapter: 'auto', thaiGuard: 'auto' },
        bot: { writingStyle: 'inner', resistance: 'prove', length: INHERIT },
        chat: { length: 'full', writingStyle: INHERIT },
        modelName: 'deepseek-4.1-flash',
    });

    assert.equal(res.effective.writingStyle, 'inner');
    assert.equal(res.sources.writingStyle, 'bot');

    assert.equal(res.effective.resistance, 'prove');
    assert.equal(res.sources.resistance, 'bot');

    assert.equal(res.effective.length, 'full');
    assert.equal(res.sources.length, 'chat');

    assert.equal(res.effective.pov, 'card');
    assert.equal(res.sources.pov, 'global');

    assert.equal(res.effective.activeAdapter, 'deepseek');
    assert.equal(res.effective.useFlashPatch, true);
    assert.equal(res.effective.activeThaiGuard, 'full');
});

test('Zone A stays spoiler-free when Opposition depth is hidden', () => {
    const resolved = resolveEffectiveConfig({
        global: { modelAdapter: 'claude', thaiGuard: 'auto', length: 'novel' },
        modelName: 'claude-opus-5.5',
    });

    const zoneA = composeZoneA(resolved, {
        grounding: {
            theme_tone: 'Gothic mystery',
            period_era: 'Late Victorian',
            setting: 'Foggy clocktower manor',
            logic_boundaries: 'No overt spellcasting',
        },
        opposition: {
            kind: 'person',
            depth: 'hidden',
            zone_a_text: 'An uneasy stillness lingers behind locked upstairs doors.',
            ouroboros_seed_en: 'SECRET: Lord Vance is the killer planning to poison the tea.',
        },
        thinkingHygiene: true,
    });

    assert.ok(zoneA.includes('# Narrative Core'));
    assert.ok(zoneA.includes('# Thinking Language & Hygiene'));
    assert.ok(zoneA.includes('# Model Craft Calibration (Claude)'));
    assert.ok(zoneA.includes('# Thai Prose Guard (Light)'));
    assert.ok(zoneA.includes('Foggy clocktower manor'));
    assert.ok(zoneA.includes('# Underlying Atmosphere'));
    assert.ok(!zoneA.includes('Lord Vance'), 'Hidden Ouroboros seed must NEVER leak into Zone A');
});

test('Zone C includes Beat Mode directive, 1-line adapter gate, Flash gate, and length anti-hijack reminder', () => {
    const resolved = resolveEffectiveConfig({
        global: { modelAdapter: 'auto', length: 'novel' },
        modelName: 'gemini-3.6-flash',
    });

    const zoneCAuto = composeZoneC(resolved, { beatMode: 'auto' });
    assert.ok(!zoneCAuto.includes('[Scene Director:'));
    assert.ok(zoneCAuto.includes(MODEL_ADAPTERS.gemini.zoneCGate));
    assert.ok(zoneCAuto.includes('Press demands once'));
    assert.ok(zoneCAuto.includes('never writing for {{user}}'));

    const zoneCHold = composeZoneC(resolved, { beatMode: 'hold' });
    assert.ok(zoneCHold.includes('[Scene Director: Hold Beat]'));
});

test('applyCadenceToPromptMessages performs Safe Auto-Yield when no sentinel is present', () => {
    const foreignMessages = [
        { role: 'system', content: 'Some third-party preset prompt' },
        { role: 'user', content: 'สวัสดี' },
    ];
    const snapshot = JSON.stringify(foreignMessages);

    const res = applyCadenceToPromptMessages(foreignMessages, { zoneA: 'ZONE A', zoneC: 'ZONE C' });
    assert.equal(res.applied, false);
    assert.equal(res.yielded, true);
    assert.equal(res.reason, 'no_sentinel');
    assert.equal(JSON.stringify(foreignMessages), snapshot, 'Foreign preset messages must remain untouched');
});

test('applyCadenceToPromptMessages replaces sentinels and removes empty Zone C message cleanly', () => {
    const msgs = [
        { role: 'system', content: SENTINEL_A },
        { role: 'user', content: 'เดินเข้าไปในห้อง' },
        { role: 'system', content: SENTINEL_C },
    ];

    const res = applyCadenceToPromptMessages(msgs, { zoneA: 'CORE_CONTENT', zoneC: '' });
    assert.equal(res.applied, true);
    assert.equal(res.replacedA, 1);
    assert.equal(res.replacedC, 1);
    assert.equal(res.removedEmptyC, 1);
    assert.equal(msgs.length, 2, 'Empty Zone C message should be spliced out');
    assert.equal(msgs[0].content, 'CORE_CONTENT');
    assert.equal(msgs[1].content, 'เดินเข้าไปในห้อง');
});

test('Beat Mode signals and one-shot Ready bounce back to Auto after reply', () => {
    assert.deepEqual(beatModeSignal('hold'), {
        mode: 'hold',
        pauseBeats: true,
        preferFireBeat: false,
        blockDisruptiveBeats: false,
        pauseAntiRut: false,
        oneShot: false,
    });
    assert.equal(beatModeSignal('ready').preferFireBeat, true);
    assert.equal(beatModeSignal('ready').oneShot, true);
    assert.equal(beatModeSignal('drive').blockDisruptiveBeats, true);
    assert.equal(beatModeSignal('lust').blockDisruptiveBeats, true);
    assert.equal(beatModeSignal('lust').pauseAntiRut, true);

    assert.equal(nextBeatModeAfterReply('ready'), 'auto');
    assert.equal(nextBeatModeAfterReply('hold'), 'hold');
    assert.equal(nextBeatModeAfterReply('drive'), 'drive');
    assert.equal(nextBeatModeAfterReply('lust'), 'lust');
});

test('All toggle option labels stay <= 18 chars for iOS WebKit <select> safety', () => {
    for (const def of TOGGLE_DEFS) {
        for (const opt of def.options) {
            assert.ok(opt.label.length <= 18, `Option "${opt.label}" in ${def.key} exceeds 18 chars`);
        }
    }
});

test('resolveWorldData merges chat overrides cleanly over bot grounding', () => {
    const bot = {
        grounding: { theme_tone: 'Dark fantasy', period_era: 'Medieval', setting: 'Castle', logic_boundaries: 'Low magic' },
        opposition: { kind: 'faction', depth: 'active', zone_a_text: 'Guild tax collectors', ouroboros_seed_en: 'Hidden cult' },
    };
    const chat = {
        grounding: { theme_tone: '', period_era: '', setting: 'Border tavern', logic_boundaries: '' },
        opposition: null,
    };
    const merged = resolveWorldData(bot, chat);
    assert.equal(merged.grounding.theme_tone, 'Dark fantasy');
    assert.equal(merged.grounding.setting, 'Border tavern');
    assert.equal(merged.opposition.zone_a_text, 'Guild tax collectors');
});

test('Export/import bundle round-trips and sanitizes settings', () => {
    const orig = sanitizeSettings({ enabled: true, launcherSize: 52, global: { length: 'full' } });
    const bundle = exportConfigBundle(orig);
    const restored = importConfigBundle(JSON.stringify(bundle));
    assert.equal(restored.launcherSize, 52);
    assert.equal(restored.global.length, 'full');
});

test('buildProviderPreset generates valid sampling presets for all 6 profiles', () => {
    for (const id of Object.keys(PROVIDER_SAMPLING)) {
        const p = buildProviderPreset(id);
        assert.equal(p.squash_system_messages, false);
        assert.ok(p.openai_max_tokens >= 4096, `${id} max_tokens must stay >= 4096`);
        assert.ok(p.prompts.some(x => x.content === SENTINEL_A));
        assert.ok(p.prompts.some(x => x.content === SENTINEL_C));
    }
});

test('applyModelSamplingToSettings auto-tunes Claude (omit top_p/penalties), DeepSeek (min_p 0.05), and full length (24576)', () => {
    // Claude with thinking ON -> temp 1.0, deletes top_p and penalties, full length -> 24576
    const claudePayload = { model: 'claude-opus-5.5', temperature: 0.5, top_p: 0.9, frequency_penalty: 0.2, presence_penalty: 0.2, min_p: 0.05 };
    const rClaude = applyModelSamplingToSettings(claudePayload, { family: 'claude', length: 'full', hudEnabled: true });
    assert.equal(rClaude.applied, true);
    assert.equal(claudePayload.temperature, 1.0);
    assert.equal('top_p' in claudePayload, false, 'Claude must omit top_p when temperature is set');
    assert.equal('frequency_penalty' in claudePayload, false, 'Claude must omit frequency_penalty');
    assert.equal('min_p' in claudePayload, false, 'Claude must omit min_p');
    assert.equal(claudePayload.max_tokens, 24576);
    assert.equal(claudePayload.reasoning_effort, 'low');

    // Claude with reasoning_effort override 'off' -> temp falls back to 0.9 and include_reasoning=false
    const claudeNoThink = { model: 'claude-opus-5.5', reasoning_effort: 'medium' };
    applyModelSamplingToSettings(claudeNoThink, { family: 'claude', length: 'novel', overrides: { claude: { reasoning_effort: 'off' } } });
    assert.equal(claudeNoThink.temperature, 0.9);
    assert.equal(claudeNoThink.include_reasoning, false);
    assert.equal('reasoning_effort' in claudeNoThink, false);

    // DeepSeek -> temp 1.2, top_p 0.95, min_p 0.05, presence_penalty 0.1, compact -> 12288
    const dsPayload = { model: 'deepseek-4.1-flash' };
    const rDs = applyModelSamplingToSettings(dsPayload, { family: 'deepseek', length: 'compact' });
    assert.equal(dsPayload.temperature, 1.2);
    assert.equal(dsPayload.top_p, 0.95);
    assert.equal(dsPayload.min_p, 0.05);
    assert.equal(dsPayload.presence_penalty, 0.1);
    assert.equal(dsPayload.max_tokens, 12288);
    assert.ok(rDs.summary.includes('PP=0.1'), 'DeepSeek summary should include PP=0.1');

    // User override on Gemini wins cleanly
    const gemPayload = { model: 'gemini-3.6-flash' };
    applyModelSamplingToSettings(gemPayload, { family: 'gemini', length: 'novel', overrides: { gemini: { temperature: 0.85, max_tokens: 7168 } } });
    assert.equal(gemPayload.temperature, 0.85);
    assert.equal(gemPayload.max_tokens, 7168);
});

test('makePromptAnchor fingerprints first non-empty message cleanly', () => {
    const a = makePromptAnchor([{ role: 'system', content: '  # Narrative Core\nHello  ' }]);
    assert.ok(a.startsWith('# Narrative Core'));
    assert.notEqual(a, makePromptAnchor([{ role: 'system', content: 'Other background prompt' }]));
});

test('STANDARD_TAGS covers all 12 Memory Hub modules plus Slow-Burn', () => {
    const names = STANDARD_TAGS.map(t => t.name);
    for (const req of ['Romance', 'Story', 'Mystery', 'RPG', 'Politics', 'Slice of Life', 'Horror', 'Ensemble', 'Time', 'Status', 'Mindgames', 'Cultivation', 'Slow-Burn']) {
        assert.ok(names.includes(req), `Missing standard tag: ${req}`);
    }
    assert.equal(STANDARD_TAGS.length, 13);
    assert.equal(STANDARD_TAGS.filter(t => t.memHub).length, 12);
});

test('collectBotTagNames unions ST tagMap and embedded card tags without case duplicates', () => {
    const res = collectBotTagNames({
        tagMap: { 'hero.png': ['t1', 't2'] },
        tags: [
            { id: 't1', name: 'Romance' },
            { id: 't2', name: 'Slow-Burn' },
        ],
        char: {
            avatar: 'hero.png',
            tags: ['romance', 'Cultivation'],
            data: { tags: ['Mindgames', 'cultivation', 'Status'] },
        },
    });
    assert.deepEqual(res, ['Romance', 'Slow-Burn', 'Cultivation', 'Mindgames', 'Status']);
    assert.deepEqual(collectBotTagNames({ char: null }), []);
});

test('applyCadenceToPromptMessages supports plain-text sentinels, legacy HTML sentinels, and multimodal array content', () => {
    // Plain-text [[CADENCE:ZONE_A/C]]
    const plain = [
        { role: 'system', content: '[[CADENCE:ZONE_A]]' },
        { role: 'user', content: 'สวัสดี' },
        { role: 'system', content: '[[CADENCE:ZONE_C]]' },
    ];
    const rPlain = applyCadenceToPromptMessages(plain, { zoneA: 'A_BODY', zoneC: 'C_BODY' });
    assert.equal(rPlain.applied, true);
    assert.equal(rPlain.fallbackInjected, false);
    assert.equal(plain[0].content, 'A_BODY');
    assert.equal(plain[2].content, 'C_BODY');

    // Legacy HTML comment sentinels
    const legacy = [
        { role: 'system', content: '<!-- CADENCE:ZONE_A -->' },
        { role: 'user', content: 'สวัสดี' },
        { role: 'system', content: '<!-- CADENCE:ZONE_C -->' },
    ];
    const rLegacy = applyCadenceToPromptMessages(legacy, { zoneA: 'A_OLD', zoneC: 'C_OLD' });
    assert.equal(rLegacy.applied, true);
    assert.equal(legacy[0].content, 'A_OLD');
    assert.equal(legacy[2].content, 'C_OLD');

    // Multimodal array content
    const multi = [
        { role: 'system', content: [{ type: 'text', text: '[[CADENCE:ZONE_A]]' }] },
        { role: 'user', content: [{ type: 'text', text: 'ดูภาพนี้สิ' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] },
        { role: 'system', content: [{ type: 'text', text: '<!-- CADENCE:ZONE_C -->' }] },
    ];
    const rMulti = applyCadenceToPromptMessages(multi, { zoneA: 'A_MULTI', zoneC: '' });
    assert.equal(rMulti.applied, true);
    assert.equal(rMulti.replacedA, 1);
    assert.equal(rMulti.replacedC, 1);
    assert.equal(rMulti.removedEmptyC, 1);
    assert.equal(multi.length, 2);
    assert.equal(multi[0].content[0].text, 'A_MULTI');
});

test('inspectActivePresetForCadence distinguishes active Cadence preset, disabled switches, third-party preset, and 100000/100001 orders', () => {
    assert.deepEqual(inspectActivePresetForCadence(null), {
        known: false,
        hasCadencePreset: false,
        zoneAEnabled: false,
        zoneCEnabled: false,
        usesLegacySentinel: false,
    });

    const activePreset = buildProviderPreset('core');
    const rActive = inspectActivePresetForCadence(activePreset);
    assert.deepEqual(rActive, {
        known: true,
        hasCadencePreset: true,
        zoneAEnabled: true,
        zoneCEnabled: true,
        usesLegacySentinel: false,
    });

    // Legacy preset with character_id 100000 only
    const legacy100000 = {
        prompts: [
            { identifier: 'cadence_zone_a', content: '<!-- CADENCE:ZONE_A -->' },
            { identifier: 'cadence_zone_c', content: '<!-- CADENCE:ZONE_C -->' },
        ],
        prompt_order: [
            {
                character_id: 100000,
                order: [
                    { identifier: 'cadence_zone_a', enabled: true },
                    { identifier: 'cadence_zone_c', enabled: false },
                ],
            },
        ],
    };
    const rLegacy = inspectActivePresetForCadence(legacy100000);
    assert.deepEqual(rLegacy, {
        known: true,
        hasCadencePreset: true,
        zoneAEnabled: true,
        zoneCEnabled: false,
        usesLegacySentinel: true,
    });

    // Cadence preset with both switches disabled
    const disabledPreset = {
        prompts: [
            { identifier: 'cadence_zone_a', content: '[[CADENCE:ZONE_A]]' },
            { identifier: 'cadence_zone_c', content: '[[CADENCE:ZONE_C]]' },
        ],
        prompt_order: [
            {
                character_id: 100001,
                order: [
                    { identifier: 'cadence_zone_a', enabled: false },
                    { identifier: 'cadence_zone_c', enabled: false },
                ],
            },
        ],
    };
    const rDisabled = inspectActivePresetForCadence(disabledPreset);
    assert.equal(rDisabled.known, true);
    assert.equal(rDisabled.hasCadencePreset, false);
    assert.equal(rDisabled.zoneAEnabled, false);
    assert.equal(rDisabled.zoneCEnabled, false);

    // Third-party preset
    const thirdParty = {
        prompts: [{ identifier: 'main', content: 'You are a helpful roleplay assistant.' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    };
    const rThird = inspectActivePresetForCadence(thirdParty);
    assert.equal(rThird.known, true);
    assert.equal(rThird.hasCadencePreset, false);
});

test('applyCadenceToPromptMessages fallback injection strips Zone B <hud> first and injects Zone A/C, while Safe Auto-Yield stays intact when fallback is off', () => {
    const strippedMsgs = [
        { role: 'user', content: 'เดินเข้าห้อง' },
        { role: 'assistant', content: 'เขาหันมามอง\n<hud>loc: ห้องโถง</hud>' },
    ];

    // Fallback OFF -> Safe Auto-Yield (does not touch messages)
    const snap = JSON.stringify(strippedMsgs);
    const rYield = applyCadenceToPromptMessages(strippedMsgs, {
        zoneA: 'ZONE_A_RULE <hud>keep me</hud>',
        zoneC: '[Current Scene State]\nloc: ห้องโถง',
        allowPresetFallback: false,
    });
    assert.equal(rYield.applied, false);
    assert.equal(rYield.yielded, true);
    assert.equal(rYield.fallbackInjected, false);
    assert.equal(JSON.stringify(strippedMsgs), snap);

    // Fallback ON -> strips Zone B <hud> first, then unshifts Zone A and pushes Zone C
    const rFallback = applyCadenceToPromptMessages(strippedMsgs, {
        zoneA: 'ZONE_A_RULE <hud>keep me</hud>',
        zoneC: '[Current Scene State]\nloc: ห้องโถง',
        allowPresetFallback: true,
        fallbackZoneA: true,
        fallbackZoneC: true,
    });
    assert.equal(rFallback.applied, true);
    assert.equal(rFallback.yielded, false);
    assert.equal(rFallback.fallbackInjected, true);
    assert.equal(rFallback.reason, 'ok_fallback');
    assert.equal(rFallback.strippedHudCount, 1);
    assert.equal(strippedMsgs[0].role, 'system');
    assert.ok(strippedMsgs[0].content.includes('<hud>keep me</hud>'), 'Zone A <hud> example must remain intact');
    assert.ok(!strippedMsgs[2].content.includes('<hud>'), 'Zone B assistant <hud> must be stripped');
    assert.equal(strippedMsgs[strippedMsgs.length - 1].role, 'system');
    assert.ok(strippedMsgs[strippedMsgs.length - 1].content.includes('[Current Scene State]'));
});

test('detectModelProfile detects Gemini 4 Helium variants without colliding with Hydrogen or Flash', () => {
    for (const id of ['gemini-4-helium', 'google/gemini-4-helium', '[次]gemini-4-helium']) {
        const p = detectModelProfile(id);
        assert.equal(p.family, 'gemini', `${id} family`);
        assert.equal(p.variant, 'helium', `${id} variant`);
        assert.equal(p.isFlash, false, `${id} isFlash`);
    }

    const hydro = detectModelProfile('gemini-4-hydrogen');
    assert.equal(hydro.family, 'gemini');
    assert.equal(hydro.variant, null);
    assert.equal(hydro.isFlash, false);

    const heliumFlash = detectModelProfile('gemini-4-helium-flash');
    assert.equal(heliumFlash.family, 'gemini');
    assert.equal(heliumFlash.variant, 'helium');
    assert.equal(heliumFlash.isFlash, true);
});

test('composeZoneA and composeZoneC swap in Gemini Helium adapter and omit base Gemini adapter (respecting modelAdapter off)', () => {
    const resolvedHelium = resolveEffectiveConfig({
        global: { modelAdapter: 'auto', length: 'novel' },
        modelName: 'google/gemini-4-helium',
    });
    assert.equal(resolvedHelium.effective.activeAdapter, 'gemini');
    assert.equal(resolvedHelium.effective.activeVariant, 'helium');

    const zoneA = composeZoneA(resolvedHelium);
    const zoneC = composeZoneC(resolvedHelium);
    assert.ok(zoneA.includes('# Model Craft Calibration (Gemini · Helium)'));
    assert.ok(!zoneA.includes('# Model Craft Calibration (Gemini)\n'), 'Base Gemini adapter must not be injected alongside Helium');
    assert.ok(!zoneC.includes(MODEL_ADAPTERS.gemini.zoneCGate), 'Base Gemini Zone C gate must be replaced by Helium gate');
    assert.ok(zoneC.includes('Let character emotion, voice, and sensory texture breathe fully'));

    const resolvedOff = resolveEffectiveConfig({
        global: { modelAdapter: 'off', length: 'novel' },
        modelName: 'gemini-4-helium',
    });
    assert.equal(resolvedOff.effective.activeVariant, null);
    const zoneAOff = composeZoneA(resolvedOff);
    assert.ok(!zoneAOff.includes('Gemini · Helium'));
});

test('applyModelSamplingToSettings auto-tunes Gemini 4 Helium defaults and lets user overrides win', () => {
    const payload = { model: 'gemini-4-helium' };
    const r = applyModelSamplingToSettings(payload, { family: 'gemini', variant: 'helium', length: 'novel' });
    assert.equal(r.applied, true);
    assert.equal(r.family, 'gemini');
    assert.equal(r.variant, 'helium');
    assert.equal(payload.temperature, 1.0);
    assert.equal(payload.top_p, 0.95);
    assert.equal(payload.reasoning_effort, 'low');
    assert.equal(payload.max_tokens, 16384);

    // User override for gemini wins over VARIANT_SAMPLING
    const payloadOv = { model: 'gemini-4-helium' };
    const rOv = applyModelSamplingToSettings(payloadOv, {
        family: 'gemini',
        variant: 'helium',
        length: 'novel',
        overrides: { gemini: { temperature: 0.85 } },
    });
    assert.equal(rOv.applied, true);
    assert.equal(payloadOv.temperature, 0.85);
    assert.equal(payloadOv.top_p, 0.95);
    assert.equal(payloadOv.reasoning_effort, 'low');
});


