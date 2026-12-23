import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    DEFAULT_HUD_ORDER,
    sanitizeHudOrder,
    bundleToModuleFlags,
    moduleFlagsToBundle,
    resolveHudSchema,
    buildHudZoneAInstruction,
    formatCurrentSceneState,
} from '../hud.js';
import {
    VERSION,
    resolveEffectiveHud,
} from '../lib.js';

test('v0.4.7 multi-toggle bundle mapping converts between 4 flags and hudBundle accurately', () => {
    assert.equal(moduleFlagsToBundle({ scene: false, vibe: false, rpg: false, custom: false }), 'off');
    assert.equal(moduleFlagsToBundle({ scene: true, vibe: false, rpg: false, custom: false }), 'scene');
    assert.equal(moduleFlagsToBundle({ scene: true, vibe: true, rpg: false, custom: false }), 'romance');
    assert.equal(moduleFlagsToBundle({ scene: true, vibe: false, rpg: true, custom: false }), 'rpg');
    // Romance + RPG together or custom enabled -> 'custom'
    assert.equal(moduleFlagsToBundle({ scene: true, vibe: true, rpg: true, custom: false }), 'custom');
    assert.equal(moduleFlagsToBundle({ scene: false, vibe: true, rpg: false, custom: false }), 'custom');
    assert.equal(moduleFlagsToBundle({ scene: true, vibe: false, rpg: false, custom: true }), 'custom');

    assert.deepEqual(bundleToModuleFlags('off'), { scene: false, vibe: false, rpg: false, custom: false, cad_cue: false });
    assert.deepEqual(bundleToModuleFlags('scene'), { scene: true, vibe: false, rpg: false, custom: false, cad_cue: false });
    assert.deepEqual(bundleToModuleFlags('romance'), { scene: true, vibe: true, rpg: false, custom: false, cad_cue: false });
    assert.deepEqual(bundleToModuleFlags('rpg'), { scene: true, vibe: false, rpg: true, custom: false, cad_cue: false });

    // Legacy custom config without explicit `custom` boolean enables custom when fields exist
    assert.deepEqual(
        bundleToModuleFlags('custom', {
            modules: { scene: true, vibe: true, rpg: false },
            fields: [{ key: 'trust', label: 'ความไว้ใจ', type: 'bar' }],
        }),
        { scene: true, vibe: true, rpg: false, custom: true, cad_cue: false },
    );
    // Explicit `custom: false` disables custom even when saved fields exist
    assert.deepEqual(
        bundleToModuleFlags('custom', {
            modules: { scene: true, vibe: false, rpg: true, custom: false },
            fields: [{ key: 'trust', label: 'ความไว้ใจ', type: 'bar' }],
        }),
        { scene: true, vibe: false, rpg: true, custom: false, cad_cue: false },
    );
});

test('v0.4.7 HUD module ordering flows through schema, Zone A, and Zone C with zero U+2014', () => {
    assert.deepEqual(sanitizeHudOrder(['rpg', 'vibe']), ['rpg', 'vibe', 'scene', 'custom', 'cad_cue']);
    assert.deepEqual(sanitizeHudOrder(['rpg', 'rpg', 'invalid', 'custom']), ['rpg', 'custom', 'scene', 'vibe', 'cad_cue']);
    assert.deepEqual(sanitizeHudOrder(null), [...DEFAULT_HUD_ORDER]);

    const schema = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: true, vibe: true, rpg: true, custom: true },
        customFields: [{ key: 'affection', label: 'ความผูกพัน', type: 'bar' }],
        customOrder: ['rpg', 'custom', 'vibe', 'scene'],
    });
    assert.equal(schema.enabled, true);
    assert.deepEqual(schema.modules, ['rpg', 'vibe', 'scene']);
    assert.deepEqual(schema.order, ['rpg', 'custom', 'vibe', 'scene', 'cad_cue']);
    assert.ok(schema.keys.indexOf('hp') < schema.keys.indexOf('affection'));
    assert.ok(schema.keys.indexOf('affection') < schema.keys.indexOf('outfit'));
    assert.ok(schema.keys.indexOf('outfit') < schema.keys.indexOf('loc'));

    const zoneA = buildHudZoneAInstruction(schema);
    assert.ok(!zoneA.includes('—'), 'buildHudZoneAInstruction must not contain U+2014');
    assert.ok(zoneA.indexOf('RPG keys') < zoneA.indexOf('Custom keys'));
    assert.ok(zoneA.indexOf('Custom keys') < zoneA.indexOf('Vibe keys'));
    assert.ok(zoneA.indexOf('Vibe keys') < zoneA.indexOf('Scene keys'));

    const folded = {
        hasData: true,
        scene: { loc: 'ห้องสมุด', time: 'ค่ำ', cast: { active: ['เอล'], ambient: [] }, pos: 'ยืน' },
        vibe: { outfit: 'สูทดำ', mood: 'เงียบ', dist: 'ใกล้', note: 'ฝนตก' },
        rpg: { hp: { current: 90, max: 100 }, mp: null, st: [], hand: '', inv: [], gold: null },
        custom: { affection: { current: 70, max: 100 } },
    };
    const zoneC = formatCurrentSceneState(folded, schema);
    assert.ok(!zoneC.includes('—'), 'formatCurrentSceneState must not contain U+2014');
    assert.ok(zoneC.indexOf('hp: 90/100') < zoneC.indexOf('affection: 70/100'));
    assert.ok(zoneC.indexOf('affection: 70/100') < zoneC.indexOf('outfit: สูทดำ'));
    assert.ok(zoneC.indexOf('outfit: สูทดำ') < zoneC.indexOf('loc: ห้องสมุด'));
});

test('v0.4.7 resolveEffectiveHud preserves order across global, bot, and chat tiers', () => {
    const base = { resolved: { effective: { hudBundle: 'romance' } } };

    const fromGlobal = resolveEffectiveHud({
        ...base,
        settings: { hudCustom: { modules: { scene: true, vibe: true, rpg: false }, order: ['vibe', 'scene'], fields: [] } },
    });
    assert.deepEqual(fromGlobal.schema.modules, ['vibe', 'scene']);

    const fromBot = resolveEffectiveHud({
        ...base,
        settings: { hudCustom: { modules: { scene: true, vibe: true, rpg: false }, order: ['scene', 'vibe'], fields: [] } },
        botEntry: { hudCustom: { modules: { scene: true, vibe: true, rpg: false }, order: ['vibe', 'rpg', 'scene', 'custom'], fields: [] } },
    });
    assert.deepEqual(fromBot.schema.modules, ['vibe', 'scene']);

    const fromChat = resolveEffectiveHud({
        ...base,
        settings: { hudCustom: { modules: { scene: true, vibe: true, rpg: false }, order: ['scene', 'vibe'], fields: [] } },
        botEntry: { hudCustom: { modules: { scene: true, vibe: true, rpg: false }, order: ['scene', 'vibe'], fields: [] } },
        chatMeta: { hudCustom: { modules: { scene: true, vibe: true, rpg: false }, order: ['vibe', 'custom', 'scene', 'rpg'], fields: [] } },
    });
    assert.deepEqual(fromChat.schema.modules, ['vibe', 'scene']);
    assert.deepEqual(fromChat.schema.order, ['vibe', 'custom', 'scene', 'rpg', 'cad_cue']);
});

test('v0.4.7 UI static contract for multi-toggle, Pointer Events drag reorder, and World Grounding clear', () => {
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const cssSrc = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');

    assert.ok(uiSrc.includes('id="cad_hud_mod_list"'));
    assert.ok(uiSrc.includes('bindHudModuleReorder'));
    assert.ok(uiSrc.includes('cad-drag-handle'));
    assert.ok(uiSrc.includes('data-cad-mod-move'));
    assert.ok(!uiSrc.includes('draggable="true"'), 'Must not rely on HTML5 draggable (broken on iOS Safari touch)');
    assert.ok(!uiSrc.includes("resolved.effective.hudBundle === 'custom'"), 'Must use activeScope displayBundle, not resolved.effective.hudBundle');
    assert.ok(uiSrc.includes("resolveScopeDisplayValue('hudBundle'"));
    assert.ok(uiSrc.includes('id="cad_wg_clear_btn"'));
    assert.ok(uiSrc.includes('id="cad_wg_clear_confirm"'));
    assert.ok(!uiSrc.includes('window.confirm'), 'Must never use native window.confirm');
    assert.match(cssSrc, /\.cad-drag-handle\s*\{[\s\S]*?touch-action:\s*none;/);
});

test('v0.4.7 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
