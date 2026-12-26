import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    VERSION, composeZoneA, composeZoneC, resolveEffectiveConfig, resolveEffectiveHud,
} from '../lib.js';
import { buildHudZoneAInstruction, foldChatHudState, formatCurrentSceneState } from '../hud.js';
import { SCENE_CUE_PROMPT } from '../prompts.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const builtinEngine = { detected: true, reason: 'TavernHelper / MVU' };

test('status keys drive Auto-Yield while Scene Cue and custom order survive', () => {
    const order = ['cad_cue', 'custom', 'scene', 'vibe', 'rpg'];
    const off = { enabled: false, bundle: 'off', modules: [], keys: [], cueEnabled: false, customFields: [], order };
    const cueOnly = { ...off, enabled: true, bundle: 'custom', modules: ['cad_cue'], cueEnabled: true };
    const fields = [{ key: 'Favor', label: 'Favor', type: 'counter' }];
    const sceneAndCue = { ...cueOnly,
        modules: ['cad_cue', 'scene'],
        keys: ['favor', 'loc', 'time', 'cast', 'pos'],
        customFields: [{ ...fields[0], key: 'favor' }],
    };
    const cases = [
        { name: 'RPG', bundle: 'rpg', config: { modules: { cad_cue: true } }, yielded: true, expected: off },
        { name: 'scene and cue', config: { modules: { scene: true, cad_cue: true }, fields }, yielded: true, expected: cueOnly },
        { name: 'custom field and cue', config: { modules: { scene: false, cad_cue: true }, fields }, yielded: true, expected: cueOnly },
        { name: 'cue only', config: { modules: { scene: false, cad_cue: true } }, yielded: false, expected: cueOnly },
        { name: 'off', bundle: 'off', config: { modules: { cad_cue: true } }, yielded: false, expected: off },
        { name: 'force on', config: { modules: { scene: true, cad_cue: true }, fields }, forceEnable: true, yielded: false, expected: sceneAndCue },
        { name: 'undetected engine', config: { modules: { scene: true, cad_cue: true }, fields }, detected: false, yielded: false, expected: sceneAndCue },
    ];

    for (const { name, bundle = 'custom', config, forceEnable = false, detected = true, yielded, expected } of cases) {
        const resolved = resolveEffectiveConfig({ global: { hudBundle: bundle } });
        const hud = resolveEffectiveHud({
            resolved,
            settings: { hudCustom: { ...config, order } },
            chatMeta: { hudForceEnable: forceEnable },
            builtinEngine: { ...builtinEngine, detected },
        });
        assert.equal(hud.autoYielded, yielded, name);
        assert.equal(hud.configuredBundle, bundle, name);
        assert.deepEqual(hud.schema, expected, name);
    }
});

test('yielding contributes zero status prompt text to Zone A and Zone C', () => {
    const resolved = resolveEffectiveConfig({ global: { hudBundle: 'custom' } });
    const baseZoneA = composeZoneA(resolved);
    const baseZoneC = composeZoneC(resolved);
    const cueOnlyPrompt = SCENE_CUE_PROMPT.replace(' (after any <hud> block)', '');
    const chat = [{ mes: '<hud>\nloc: ห้องโถง\n</hud>' }];

    for (const cad_cue of [false, true]) {
        const options = { resolved, settings: { hudCustom: { modules: { scene: true, cad_cue } } } };
        const activeSchema = resolveEffectiveHud(options).schema;
        const folded = foldChatHudState(chat, activeSchema);
        assert.match(buildHudZoneAInstruction(activeSchema), /# Scene State Block \(<hud>\)/);
        assert.match(formatCurrentSceneState(folded, activeSchema), /\[Current Scene State\][\s\S]*loc: ห้องโถง/);
        if (cad_cue) assert.ok(composeZoneA(resolved, { hudSchema: activeSchema }).endsWith(SCENE_CUE_PROMPT));

        const { autoYielded, schema } = resolveEffectiveHud({ ...options, builtinEngine });
        assert.equal(autoYielded, true);
        assert.equal(buildHudZoneAInstruction(schema), '');
        const hudStateBlock = formatCurrentSceneState(folded, schema);
        assert.equal(hudStateBlock, '');

        const zoneA = composeZoneA(resolved, { hudSchema: schema });
        const zoneC = composeZoneC(resolved, { hudStateBlock });
        assert.equal(zoneA, cad_cue ? baseZoneA + '\n\n' + cueOnlyPrompt : baseZoneA);
        assert.equal(zoneC, baseZoneC);
        for (const zone of [zoneA, zoneC]) {
            assert.doesNotMatch(zone, /<\/?hud>|\[Current Scene State\]|\u2014/u);
        }
    }
});

test('launcher tap always opens the HUD sheet and long-press opens the main panel', () => {
    const launcher = read('index.js').match(/initLauncher\(\{([\s\S]*?)^    \}\);/m)?.[1];
    assert.ok(launcher);
    assert.match(launcher, /^\s*open: \(\) => openHudSheet\(\),$/m);
    assert.match(launcher, /openLongPress: \(\) => openOverlay\(\)/);
    assert.match(launcher, /isVisible: \(\) => Boolean\(getSettings\(\)\.launcher\) && isCadenceActiveOnPreset\(\)/);
    assert.match(launcher, /hud\.schema\.keys\.length \|\| hud\.schema\.cueEnabled/);
    assert.match(launcher, /แตะเปิด HUD · กดค้างเปิดแผงหลัก/);
    assert.match(launcher, /แตะเปิดคุมจังหวะ · กดค้างเปิดแผงหลัก/);
});

test('themed HUD sheet keeps its controls and renders Scene Cue after the yield strip', () => {
    const ui = read('ui.js');
    const sheetRender = ui.match(/function safeRenderHudSheet\(\) \{([\s\S]*?)^\}/m)?.[1];
    assert.ok(sheetRender);
    assert.match(ui, /class="cad-title" id="cad_hud_title"/);
    assert.match(sheetRender, /title\.textContent = hasStatusHud \? 'HUD หน้าฉาก' : 'คุมจังหวะ'/);
    assert.match(sheetRender, /classList\.toggle\('is-compact', !hasStatusHud && !cueEnabled\)/);
    assert.match(sheetRender, /sheet\.dataset\.hudTheme = themeId/);
    for (const id of ['crown_slot', 'emblem_slot', 'divider_slot', 'beat_bar']) {
        assert.ok(sheetRender.includes(`#cad_hud_${id}`), id);
    }
    assert.match(sheetRender, /renderHudCardsHtml\(hud, hudState, sceneCues, s, \{ compactSheet: true \}\)/);
    assert.match(ui, /renderHudTab\(body, \{[^}]*sceneCues \}\)/);

    const cardsRender = ui.match(/function renderHudCardsHtml\([^\n]*\) \{([\s\S]*?)^\}/m)?.[1];
    assert.ok(cardsRender);
    const yieldBranch = cardsRender.match(/if \(hud\.autoYielded\) \{([\s\S]*?)^    \}/m)?.[1];
    assert.match(yieldBranch, /cards\.push\(renderHudCompactNote\('fa-shield-halved', note\)\)/);
    assert.doesNotMatch(yieldBranch, /\breturn\b/);
    assert.match(cardsRender, /cad_cue: \(\) => \{[\s\S]*รอทางเลือกฉากจากข้อความถัดไป[\s\S]*return renderSceneCueCardHtml/);
    assert.match(cardsRender, /if \(compactSheet\) \{\s*return renderHudCompactNote\('fa-wave-square'/);
    assert.match(ui, /class="cad-hud-compact-note"/);
    assert.match(ui, /หลบสถานะ \+ ทางเลือกฉาก.*หลบให้บอท/);
    assert.doesNotMatch(ui, /window\.(?:confirm|prompt)\s*\(/);
});

test('compact styles use theme variables and keep fixed roots safe', () => {
    const css = read('style.css');
    assert.match(css, /\.cad-hud-sheet\.is-compact \.cad-content\s*\{/);
    const noteRules = [...css.matchAll(/^(\.cad-hud-compact-note[^\{]*)\{([^}]*)\}/gm)];
    assert.ok(noteRules.length);
    const note = noteRules.map(rule => rule[2]).join('\n');
    for (const token of ['--cad-surface2', '--cad-line', '--cad-muted', '--cad-accent-text']) {
        assert.ok(note.includes(`var(${token})`), token);
    }
    assert.match(note, /min-width:\s*0/);
    assert.match(note, /overflow-wrap:\s*anywhere/);
    assert.doesNotMatch(note, /gradient\(|(?:box|text)-shadow\s*:/);
    assert.doesNotMatch(css, /https?:\/\/|url\(/i);

    for (const root of ['#cad_hud', '#cad_launcher', '#cad_overlay']) {
        const rootRules = [...css.matchAll(new RegExp(`^${root}\\s*\\{([^}]*)\\}`, 'gm'))];
        assert.ok(rootRules.length, root);
        for (const [, declarations] of rootRules) {
            assert.doesNotMatch(declarations, /\btransform\s*:/, root);
        }
    }
});

test('0.5.18 version matches both manifests and the documentation', () => {
    assert.equal(VERSION, '0.5.18');
    assert.equal(JSON.parse(read('manifest.json')).version, VERSION);
    assert.equal(JSON.parse(read('package.json')).version, VERSION);
    assert.ok(read('AGENTS.md').split('\n', 4).some(line => line.includes(`version **${VERSION}**`)));
    assert.equal(read('README.md').split('\n', 1)[0], `# Cadence v${VERSION}`);
});
