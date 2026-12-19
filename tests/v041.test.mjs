import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    resolveEffectiveConfig,
    composeZoneA,
    composeZoneC,
    inspectActivePresetForCadence,
    resolveSamplingProfile,
    applyModelSamplingToSettings,
} from '../lib.js';
import {
    CORE_PROMPT,
    THAI_PROSE_GUARD,
    STYLE_PROMPTS,
    RESISTANCE_PROMPTS,
    LENGTH_PROMPTS,
    BEAT_MODE_PROMPTS,
    ADULT_COT_STEERING,
    isDotContinueInput,
    buildDotContinueDirective,
    buildFreshSwipeDirective,
    buildProviderPreset,
} from '../prompts.js';
import { evaluateAutoPacer } from '../pacer.js';
import { ANTIRUT_RULES } from '../antirut.js';
import { resolveHudSchema, formatCurrentSceneState } from '../hud.js';

test('v0.4.1 Release Parity: manifest/package/lib match 0.4.1 and Cadence preset sets verbosity high', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const presetFile = JSON.parse(fs.readFileSync(new URL('../presets/Cadence v0.1.json', import.meta.url), 'utf8'));
    const builtPreset = buildProviderPreset('core');

    assert.equal(VERSION, '0.4.1');
    assert.equal(manifest.version, '0.4.1');
    assert.equal(pkg.version, '0.4.1');
    assert.equal(presetFile.verbosity, 'high');
    assert.equal(builtPreset.verbosity, 'high');
});

test('v0.4.1 Zero Literal Em-Dash Audit across all Zone A, Zone C, adapters, lengths, styles, beats, Anti-Rut, HUD, and Pacer outputs', () => {
    const models = [
        'gemini-3.6-pro',
        'gemini-4-helium',
        'gemini-3.6-flash',
        'claude-opus-5.5',
        'gpt-5.5',
        'deepseek-4.1-flash',
        'glm-5.2',
    ];
    const lengths = ['compact', 'flow', 'novel', 'full'];
    const styles = ['card', 'inner', 'camera', 'crisp'];
    const resistances = ['card', 'open', 'prove', 'clash'];
    const guards = ['off', 'light', 'full'];
    const beats = ['auto', 'hold', 'ready', 'drive', 'lust'];

    const hudSchema = resolveHudSchema({ bundle: 'scene' });
    const emptyHudState = formatCurrentSceneState({ scene: {}, vibe: {}, rpg: {}, custom: {}, updatesCount: 0 }, hudSchema);
    assert.ok(!emptyHudState.includes('—'), 'Empty HUD Zone C state must not contain U+2014');

    for (const rule of ANTIRUT_RULES) {
        assert.ok(!rule.nudge.includes('—'), `Anti-Rut rule ${rule.id} nudge must not contain U+2014`);
    }

    for (const modelName of models) {
        for (const length of lengths) {
            for (const writingStyle of styles) {
                const resolved = resolveEffectiveConfig({
                    global: { modelAdapter: 'auto', length, writingStyle, resistance: 'prove', thaiGuard: 'full' },
                    modelName,
                });
                const zoneA = composeZoneA(resolved, { thinkingHygiene: true, hudSchema });
                assert.ok(!zoneA.includes('—'), `Zone A for ${modelName}/${length}/${writingStyle} must not contain U+2014`);

                for (const beatMode of beats) {
                    const zoneC = composeZoneC(resolved, {
                        beatMode,
                        hudStateBlock: emptyHudState,
                        extraBlocks: [
                            buildDotContinueDirective(beatMode),
                            buildFreshSwipeDirective({ swipeIndex: 1, prevSwipeProse: 'ฝนตกพรำลงบนหน้าต่างบานเก่า', entropySeed: 'a1b2c3d4' }),
                        ],
                        thinkingHygiene: true,
                        applyAntiClinicalGuard: true,
                        adultFrameActive: true,
                        isStrategicIntimacy: true,
                    });
                    assert.ok(!zoneC.includes('—'), `Zone C for ${modelName}/${length}/${beatMode} must not contain U+2014`);
                }
            }
        }
    }

    for (const resistance of resistances) {
        assert.ok(!RESISTANCE_PROMPTS[resistance].includes('—'), `RESISTANCE_PROMPTS.${resistance} must not contain U+2014`);
    }
    for (const g of guards) {
        assert.ok(!THAI_PROSE_GUARD[g].includes('—'), `THAI_PROSE_GUARD.${g} must not contain U+2014`);
    }

    // Auto-Pacer Scene Pulse & Drip stages
    const quietChat = Array.from({ length: 7 }, (_, i) => ({
        is_user: false,
        mes: i === 0 ? 'ในห้องโถง\n<hud>loc: ห้องโถง</hud>' : 'คุยต่อ',
    }));
    const pulse = evaluateAutoPacer({ chat: quietChat, botTurnCount: 7, hudEnabled: true });
    assert.equal(pulse.applied, true);
    assert.ok(!pulse.directive.includes('—'), 'Auto-Pacer [Scene Pulse] must not contain U+2014');
});

test('v0.4.1 Substantive Length rules & provider-safe verbosity guard', () => {
    assert.ok(LENGTH_PROMPTS.compact.zoneA.includes('3-4 substantive narrative paragraphs'));
    assert.ok(LENGTH_PROMPTS.flow.zoneA.includes('5-7 substantive narrative paragraphs'));
    assert.ok(LENGTH_PROMPTS.flow.zoneCReminder.includes('do not shrink'));
    assert.ok(LENGTH_PROMPTS.novel.zoneA.includes('6-8 substantive narrative paragraphs'));
    assert.ok(LENGTH_PROMPTS.novel.zoneCReminder.includes('6-8 substantive narrative paragraphs'));
    assert.ok(LENGTH_PROMPTS.novel.zoneCReminder.includes('Do NOT shrink'));
    assert.ok(LENGTH_PROMPTS.full.zoneA.includes('9-12 substantive narrative paragraphs'));
    assert.ok(LENGTH_PROMPTS.full.zoneCReminder.includes('9-12 substantive narrative paragraphs'));
    assert.ok(LENGTH_PROMPTS.full.zoneCReminder.includes('Do NOT shrink'));

    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'novel' }).verbosity, 'high');
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'full' }).verbosity, 'high');
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'flow' }).verbosity, 'auto');
    assert.equal(resolveSamplingProfile({ family: 'gemini', length: 'compact' }).verbosity, 'auto');

    // Updates verbosity when key exists in payload
    const gemPayload = { model: 'gemini-4-helium', verbosity: 'auto' };
    applyModelSamplingToSettings(gemPayload, { family: 'gemini', variant: 'helium', length: 'novel' });
    assert.equal(gemPayload.verbosity, 'high');

    applyModelSamplingToSettings(gemPayload, { family: 'gemini', variant: 'helium', length: 'compact' });
    assert.equal(gemPayload.verbosity, 'auto');

    // Provider-Safe Guard: never injects verbosity when payload lacks the key (e.g. Claude/DeepSeek)
    const claudePayload = { model: 'claude-opus-5.5' };
    applyModelSamplingToSettings(claudePayload, { family: 'claude', length: 'full' });
    assert.equal('verbosity' in claudePayload, false, 'Must not add verbosity key to payload that does not support it');
});

test('v0.4.1 Craft, Thai Prose Guard, SOUND Exemplars & Adult Lexical Rotation upgrades', () => {
    // CORE_PROMPT craft upgrades
    for (const token of ['CRAFT', 'EARN', 'SUBVERT', 'SAID', 'MEANT', 'HIDDEN', 'Card Truth', 'Tone Lock', 'Micro-Beat Unfolding']) {
        assert.ok(CORE_PROMPT.includes(token), `CORE_PROMPT must include "${token}"`);
    }
    assert.ok(!CORE_PROMPT.includes('Agency always overrides paragraph length'), 'Old hard brake phrase should be softened');

    // THAI_PROSE_GUARD light & full
    for (const level of ['light', 'full']) {
        const text = THAI_PROSE_GUARD[level];
        assert.ok(text.includes('Pro-drop'), `THAI_PROSE_GUARD.${level} must include Pro-drop`);
        assert.ok(text.includes('Vocative Guard') && text.includes('ลูก') && text.includes('หนู') && text.includes('เด็กดี'), `THAI_PROSE_GUARD.${level} must include Thai Vocative Guard`);
        assert.ok(text.includes('Cultural Gate'), `THAI_PROSE_GUARD.${level} must include Cultural Gate`);
        assert.ok(text.includes('U+2014'), `THAI_PROSE_GUARD.${level} must describe em-dash without literal em-dash`);
    }

    // 1-line SOUND exemplars
    assert.equal(STYLE_PROMPTS.card, '');
    assert.ok(STYLE_PROMPTS.inner.includes('SOUND:'));
    assert.ok(STYLE_PROMPTS.camera.includes('SOUND:'));
    assert.ok(STYLE_PROMPTS.crisp.includes('SOUND:'));

    // Lexical Rotation in Adult Fiction prompts
    assert.ok(BEAT_MODE_PROMPTS.lust.includes('Lexical Rotation'));
    assert.ok(ADULT_COT_STEERING.includes('Lexical Rotation'));
});

test('v0.4.1 DOT-CONTINUE & Cache-Safe Fresh Swipe Variance Seed', () => {
    assert.equal(isDotContinueInput('.'), true);
    assert.equal(isDotContinueInput('  .  '), true);
    assert.equal(isDotContinueInput('...'), false, 'Ellipsis "..." must NOT trigger DOT-CONTINUE');
    assert.equal(isDotContinueInput('…'), false, 'Unicode ellipsis "…" must NOT trigger DOT-CONTINUE');
    assert.equal(isDotContinueInput('เดินต่อไป.'), false);
    assert.equal(isDotContinueInput(''), false);

    const normalDot = buildDotContinueDirective('auto');
    assert.ok(normalDot.includes('[Continue Beat]'));
    assert.ok(normalDot.includes('{{user}}'));
    const lustDot = buildDotContinueDirective('lust');
    assert.ok(lustDot.includes('intimate physical rhythm'));

    const dDet = buildFreshSwipeDirective({
        swipeIndex: 1,
        prevSwipeProse: 'สายฝนโปรยปรายลงบนหลังคากระเบื้องอย่างไม่ขาดสาย',
        entropySeed: 'a1b2c3d4',
    });
    assert.ok(dDet.includes('[Variance: a1b2c3d4]'));

    const dAuto = buildFreshSwipeDirective({ swipeIndex: 2, prevSwipeProse: '' });
    assert.match(dAuto, /\[Variance: [a-zA-Z0-9]{8}\]/);

    // Zone A stays 100% invariant (cache-safe)
    const resolved = resolveEffectiveConfig({ global: { modelAdapter: 'gemini' }, modelName: 'gemini-4-helium' });
    const zA1 = composeZoneA(resolved);
    const zA2 = composeZoneA(resolved);
    assert.equal(zA1, zA2);
    assert.ok(!zA1.includes('[Variance:'));
});

test('v0.4.1 Multi-Order Preset Inspection falls back to another prompt_order block with Cadence identifiers', () => {
    const oaiSettings = {
        prompts: [
            { identifier: 'cadence_zone_a', content: '[[CADENCE:ZONE_A]]' },
            { identifier: 'cadence_zone_c', content: '[[CADENCE:ZONE_C]]' },
            { identifier: 'main', content: '' },
        ],
        prompt_order: [
            {
                character_id: 100001,
                order: [
                    { identifier: 'main', enabled: true },
                    { identifier: 'chatHistory', enabled: true },
                ],
            },
            {
                character_id: 100000,
                order: [
                    { identifier: 'cadence_zone_a', enabled: true },
                    { identifier: 'chatHistory', enabled: true },
                    { identifier: 'cadence_zone_c', enabled: true },
                ],
            },
        ],
    };

    const status = inspectActivePresetForCadence(oaiSettings);
    assert.equal(status.known, true);
    assert.equal(status.hasCadencePreset, true);
    assert.equal(status.zoneAEnabled, true);
    assert.equal(status.zoneCEnabled, true);

    // Still respects explicit disable when 100001 DOES list cadence_zone_a/c as disabled
    const disabledSettings = {
        prompts: oaiSettings.prompts,
        prompt_order: [
            {
                character_id: 100001,
                order: [
                    { identifier: 'cadence_zone_a', enabled: false },
                    { identifier: 'cadence_zone_c', enabled: false },
                ],
            },
            oaiSettings.prompt_order[1],
        ],
    };
    const disabledStatus = inspectActivePresetForCadence(disabledSettings);
    assert.equal(disabledStatus.hasCadencePreset, false);
});
