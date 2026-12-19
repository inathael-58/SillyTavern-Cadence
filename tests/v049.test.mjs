import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    TOGGLE_DEFS,
    getToggleOptionDesc,
    resolveEffectiveConfig,
    composeZoneA,
} from '../lib.js';
import { STYLE_PROMPTS } from '../prompts.js';
import { buildPreflightPrompts, parsePreflightResponse } from '../preflight.js';
import {
    resolveHudSchema,
    buildHudZoneAInstruction,
    foldBarMetric,
    foldChatHudState,
    formatCurrentSceneState,
} from '../hud.js';

const EXPECTED_17_STYLES = [
    'card', 'inner', 'camera', 'crisp', 'lightnovel',
    'dialogue', 'lyrical', 'wry', 'epic', 'action',
    'gothic', 'court', 'noir', 'wuxia', 'folklore',
    'melancholy', 'aware',
];

test('v0.4.9 writingStyle defines all 17 styles with short labels, descriptions, SOUND exemplars, and zero U+2014', () => {
    const def = TOGGLE_DEFS.find(d => d.key === 'writingStyle');
    assert.ok(def, 'writingStyle toggle definition must exist');
    assert.deepEqual(def.options.map(o => o.value), EXPECTED_17_STYLES);

    for (const opt of def.options) {
        assert.ok(opt.label.length <= 18, `Label "${opt.label}" must be <= 18 chars for iOS WebKit <select>`);
        assert.ok(typeof opt.desc === 'string' && opt.desc.trim().length > 0, `Option "${opt.value}" must have a non-empty desc`);
        assert.equal(getToggleOptionDesc('writingStyle', opt.value), opt.desc);
    }

    assert.deepEqual(Object.keys(STYLE_PROMPTS), EXPECTED_17_STYLES);
    for (const key of EXPECTED_17_STYLES) {
        assert.ok(!STYLE_PROMPTS[key].includes('—'), `STYLE_PROMPTS.${key} must not contain U+2014`);
        if (key !== 'card') {
            assert.ok(STYLE_PROMPTS[key].includes('SOUND:'), `STYLE_PROMPTS.${key} must include SOUND:`);
        }
    }

    for (const style of ['epic', 'wry', 'aware', 'wuxia']) {
        const resolved = resolveEffectiveConfig({
            global: { writingStyle: style, modelAdapter: 'gemini' },
            modelName: 'gemini-4-helium',
        });
        const zoneA = composeZoneA(resolved);
        assert.ok(zoneA.includes(STYLE_PROMPTS[style]), `composeZoneA must inject STYLE_PROMPTS.${style}`);
    }
});

test('v0.4.9 Pre-Flight schema & parser support all 17 writing styles without introducing U+2014', () => {
    const { system } = buildPreflightPrompts({ coveragePct: 100, packetText: 'sample card' });
    for (const style of EXPECTED_17_STYLES) {
        assert.ok(system.includes(`"${style}"`), `buildPreflightPrompts must mention "${style}"`);
    }
    const routingSlice = system.slice(system.indexOf('Pick "toggles.writingStyle"'));
    assert.ok(!routingSlice.includes('—'), 'New Pre-Flight routing guide must not contain U+2014');

    for (const style of ['epic', 'wry', 'aware', 'wuxia', 'gothic']) {
        const parsed = parsePreflightResponse(JSON.stringify({
            toggles: {
                writingStyle: style,
                resistance: 'card',
                length: 'novel',
                pov: 'third',
                hudBundle: 'scene',
            },
            reason_th: 'เข้ากับแนวเรื่อง',
            grounding: {
                theme_tone: 'Evocative drama',
                period_era: 'Historical',
                setting: 'Courtyard',
                logic_boundaries: 'Grounded rules',
            },
            tags: ['Story'],
            opposition_status: 'weak',
            opposition_note_th: 'ยังไม่ชัด',
        }));
        assert.equal(parsed.toggles.writingStyle, style);
    }
});

test('v0.4.9 RPG HUD Zone A instruction enforces {{user}}-only ownership with zero U+2014', () => {
    const schema = resolveHudSchema({ bundle: 'rpg' });
    const inst = buildHudZoneAInstruction(schema);
    assert.ok(inst.includes('{{user}} ONLY'), 'RPG HUD instruction must enforce {{user}} ONLY');
    assert.ok(inst.includes('NPCs'), 'RPG HUD instruction must prohibit mixing NPC stats/items');
    assert.ok(inst.includes('ground objects'), 'RPG HUD instruction must prohibit uncollected ground objects');
    assert.ok(!inst.includes('—'), 'RPG HUD instruction must not contain U+2014');
});

test('v0.4.9 foldBarMetric preserves 0/0, Zone C omits empty MP 0/0, and UI hides 0/0 MP bar safely', () => {
    assert.deepEqual(foldBarMetric(null, '0/0'), { current: 0, max: 0, delta: 0, raw: '0/0' });
    assert.deepEqual(foldBarMetric({ current: 0, max: 0, delta: 0 }, '+5'), { current: 5, max: 0, delta: 5, raw: '5/0' });

    const schema = resolveHudSchema({ bundle: 'rpg' });
    const foldedEmptyMp = foldChatHudState([
        { is_user: false, mes: 'ฉาก\n<hud>\nhp: 100/100\nmp: 0/0\n</hud>' },
    ], schema);
    assert.equal(foldedEmptyMp.rpg.mp.current, 0);
    assert.equal(foldedEmptyMp.rpg.mp.max, 0);
    const zoneCEmptyMp = formatCurrentSceneState(foldedEmptyMp, schema);
    assert.ok(zoneCEmptyMp.includes('hp: 100/100'));
    assert.ok(!zoneCEmptyMp.includes('mp: 0/0'), 'Zone C must omit empty mp: 0/0 line');

    const foldedActiveMp = foldChatHudState([
        { is_user: false, mes: 'ฉาก\n<hud>\nhp: 100/100\nmp: 40/60\n</hud>' },
    ], schema);
    assert.equal(foldedActiveMp.rpg.mp.current, 40);
    assert.equal(foldedActiveMp.rpg.mp.max, 60);
    const zoneCActiveMp = formatCurrentSceneState(foldedActiveMp, schema);
    assert.ok(zoneCActiveMp.includes('mp: 40/60'), 'Zone C must keep active mp: 40/60');

    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    assert.match(uiSrc, /function renderBarRow[\s\S]*?metric\.max > 0/, 'renderBarRow must guard divide-by-zero');
    assert.ok(uiSrc.includes('const showMp = Boolean(rpg.mp && (rpg.mp.max > 0 || rpg.mp.current > 0));'));
    assert.ok(uiSrc.includes("showMp ? renderBarRow('MP', rpg.mp, lastDiff.mpDelta) : ''"));
});

test('v0.4.9 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.4.9');
    assert.equal(manifest.version, '0.4.9');
    assert.equal(pkg.version, '0.4.9');
});
