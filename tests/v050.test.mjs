import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    INHERIT,
    TOGGLE_DEFS,
    sanitizeSettings,
    exportConfigBundle,
    importConfigBundle,
    resolveEffectiveConfig,
    resolveEffectiveHud,
} from '../lib.js';
import {
    DEFAULT_HUD_THEME,
    HUD_THEMES,
    HUD_THEME_IDS,
    isValidHudTheme,
    sanitizeHudTheme,
    getHudTheme,
    getHudThemeOrnamentHtml,
} from '../hud-themes.js';
import {
    buildPreflightPrompts,
    parsePreflightResponse,
} from '../preflight.js';

const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('v0.5.0 hud-themes.js defines all 5 themes, sanitizers, and clean inline SVG ornaments with zero external URLs', () => {
    assert.equal(DEFAULT_HUD_THEME, 'clean');
    assert.deepEqual(HUD_THEME_IDS, ['clean', 'fantasy', 'oriental', 'romcom', 'gothic']);
    assert.equal(HUD_THEMES.length, 5);

    for (const id of HUD_THEME_IDS) {
        assert.equal(isValidHudTheme(id), true);
        assert.equal(sanitizeHudTheme(id), id);
        const def = getHudTheme(id);
        assert.equal(def.id, id);
        assert.ok(def.label.length > 0 && def.label.length <= 18, `HUD theme label <= 18 chars: ${def.label}`);
        assert.ok(def.tagline.length > 0);

        const orn = getHudThemeOrnamentHtml(id);
        assert.ok(!/https?:\/\/|url\(/i.test(orn), `ornament for ${id} must have zero external URLs`);
        if (id === 'clean') {
            assert.equal(orn, '');
        } else {
            assert.ok(orn.includes('<svg') && orn.includes('</svg>'), `craft theme ${id} must return valid inline SVG`);
            assert.ok(orn.includes('currentColor'), `craft theme ${id} SVG must use currentColor`);
            assert.ok(orn.includes('aria-hidden="true"'), `craft theme ${id} SVG must be aria-hidden`);
        }
    }

    assert.equal(isValidHudTheme('cyberpunk'), false);
    assert.equal(sanitizeHudTheme('cyberpunk'), 'clean');
    assert.equal(sanitizeHudTheme('inherit', { allowInherit: false }), 'clean');
    assert.equal(sanitizeHudTheme('inherit', { allowInherit: true }), 'inherit');
});

test('v0.5.0 sanitizeSettings validates/clamps launcher fields, migrates rounded/square -> squircle, and round-trips bundle', () => {
    const def = sanitizeSettings({});
    assert.equal(def.launcherSize, 44);
    assert.equal(def.launcherShape, 'circle');
    assert.equal(def.launcherSurface, 'frosted');
    assert.equal(def.launcherOpacity, 88);
    assert.equal(def.launcherIdleDim, true);
    assert.equal(def.launcherBadge, 'dot');
    assert.equal(def.launcherIcon, 'beat');
    assert.equal(def.launcherColorMode, 'auto');
    assert.equal(def.launcherBgColor, '');
    assert.equal(def.launcherFgColor, '');

    // Legacy shape migration
    assert.equal(sanitizeSettings({ launcherShape: 'rounded' }).launcherShape, 'squircle');
    assert.equal(sanitizeSettings({ launcherShape: 'square' }).launcherShape, 'squircle');

    // Clamping & validation
    const clamped = sanitizeSettings({
        launcherSize: 10,
        launcherOpacity: 5,
        launcherShape: 'edge-tab',
        launcherSurface: 'medallion',
        launcherIdleDim: false,
        launcherBadge: 'label',
        launcherIcon: 'feather',
        launcherColorMode: 'custom',
        launcherBgColor: '#222026',
        launcherFgColor: 'not-a-hex',
    });
    assert.equal(clamped.launcherSize, 28);
    assert.equal(clamped.launcherOpacity, 20);
    assert.equal(clamped.launcherShape, 'edge-tab');
    assert.equal(clamped.launcherSurface, 'medallion');
    assert.equal(clamped.launcherIdleDim, false);
    assert.equal(clamped.launcherBadge, 'label');
    assert.equal(clamped.launcherIcon, 'feather');
    assert.equal(clamped.launcherColorMode, 'custom');
    assert.equal(clamped.launcherBgColor, '#222026');
    assert.equal(clamped.launcherFgColor, '');

    const clampedHigh = sanitizeSettings({ launcherSize: 120, launcherOpacity: 150, launcherShape: 'rail', launcherFgColor: '#abc' });
    assert.equal(clampedHigh.launcherSize, 64);
    assert.equal(clampedHigh.launcherOpacity, 100);
    assert.equal(clampedHigh.launcherShape, 'rail');
    assert.equal(clampedHigh.launcherFgColor, '#abc');

    // Round-trip export/import
    const bundle = exportConfigBundle(clamped);
    const restored = importConfigBundle(JSON.stringify(bundle));
    assert.equal(restored.launcherShape, 'edge-tab');
    assert.equal(restored.launcherSurface, 'medallion');
    assert.equal(restored.launcherOpacity, 20);
    assert.equal(restored.launcherIdleDim, false);
    assert.equal(restored.launcherBadge, 'label');
    assert.equal(restored.launcherIcon, 'feather');
    assert.equal(restored.launcherColorMode, 'custom');
    assert.equal(restored.launcherBgColor, '#222026');
});

test('v0.5.0 hudTheme participates in 3-tier cascade, resolveEffectiveHud(), and keeps option labels <= 18 chars', () => {
    const def = TOGGLE_DEFS.find(d => d.key === 'hudTheme');
    assert.ok(def, 'hudTheme must exist in TOGGLE_DEFS');
    assert.equal(def.options.length, 5);
    for (const opt of def.options) {
        assert.ok(opt.label.length <= 18, `hudTheme option label <= 18 chars: "${opt.label}" (${opt.label.length})`);
    }

    const rGlobal = resolveEffectiveConfig({ global: { hudTheme: 'fantasy', hudBundle: 'rpg' } });
    const hGlobal = resolveEffectiveHud({ resolved: rGlobal });
    assert.equal(hGlobal.theme, 'fantasy');
    assert.equal(hGlobal.themeSource, 'global');

    const rBot = resolveEffectiveConfig({
        global: { hudTheme: 'clean', hudBundle: 'rpg' },
        bot: { hudTheme: 'oriental' },
        chat: { hudTheme: INHERIT },
    });
    const hBot = resolveEffectiveHud({ resolved: rBot });
    assert.equal(hBot.theme, 'oriental');
    assert.equal(hBot.themeSource, 'bot');

    const rChat = resolveEffectiveConfig({
        global: { hudTheme: 'clean', hudBundle: 'rpg' },
        bot: { hudTheme: 'oriental' },
        chat: { hudTheme: 'gothic' },
    });
    const hChat = resolveEffectiveHud({ resolved: rChat });
    assert.equal(hChat.theme, 'gothic');
    assert.equal(hChat.themeSource, 'chat');
});

test('v0.5.0 preflight.js supports all 5 hudTheme IDs with zero U+2014 em-dashes', () => {
    const { system } = buildPreflightPrompts({ coveragePct: 100, packetText: 'Sample medieval RPG world' });
    for (const id of HUD_THEME_IDS) {
        assert.ok(system.includes(`"${id}"`), `Pre-Flight prompt must mention hudTheme "${id}"`);
    }
    assert.ok(!system.includes('\u2014'), 'Pre-Flight system prompt must have zero U+2014 em-dashes');

    const validParsed = parsePreflightResponse(JSON.stringify({
        toggles: { writingStyle: 'epic', resistance: 'prove', length: 'novel', pov: 'third', hudBundle: 'rpg', hudTheme: 'fantasy' },
        reason_th: 'เหมาะกับแฟนตาซี',
        grounding: { theme_tone: 'High fantasy', period_era: 'Medieval', setting: 'Citadel', logic_boundaries: 'Mana costs stamina' },
        tags: ['RPG', 'Status'],
        opposition_status: 'found',
        opposition_note_th: 'มีศัตรูชัด',
    }));
    assert.equal(validParsed.toggles.hudTheme, 'fantasy');

    const invalidParsed = parsePreflightResponse(JSON.stringify({
        toggles: { hudTheme: 'neon-cyber' },
        grounding: {},
        tags: [],
    }));
    assert.equal(invalidParsed.toggles.hudTheme, undefined, 'Invalid hudTheme must be dropped');
});

test('v0.5.0 static UI/CSS/runtime contracts for launcher, Quick Dock, WebKit safety, and 5 HUD themes', () => {
    const indexSrc = readText('index.js');
    const launcherSrc = readText('launcher.js');
    const uiSrc = readText('ui.js');
    const cssSrc = readText('style.css');

    // index.js cache-buster & scheme sync
    assert.ok(indexSrc.includes("'hud-themes.js'"), 'index.js FILES must include hud-themes.js');
    assert.ok(indexSrc.includes('dataset.cadScheme'), 'index.js must sync data-cad-scheme on <html>');

    // launcher.js uses shared float-colors.js
    assert.ok(launcherSrc.includes("from './float-colors.js'"), 'launcher.js must import floatColors from ./float-colors.js');

    // ui.js contracts
    assert.ok(!/window\.confirm\s*\(|window\.prompt\s*\(/.test(uiSrc), 'ui.js must never call window.confirm/prompt');
    assert.ok(uiSrc.includes('cad_open_launcher_sub_btn'), 'ui.js must include #cad_open_launcher_sub_btn');
    assert.ok(uiSrc.includes("activeSubView === 'launcher'"), "ui.js must handle activeSubView === 'launcher'");
    assert.ok(uiSrc.includes('bindHudSwipeDismiss'), 'ui.js must wire swipe-down dismiss on #cad_hud');

    // style.css: 6 shapes, 4 surfaces, 5 HUD themes with light & dark rules, Quick Dock reset, 100dvh, zero transform on fixed roots
    for (const shape of ['circle', 'squircle', 'pill', 'drop', 'edge-tab', 'rail']) {
        assert.ok(cssSrc.includes(`[data-shape="${shape}"]`), `style.css must define shape ${shape}`);
    }
    for (const surface of ['frosted', 'matte', 'ghost', 'medallion']) {
        assert.ok(cssSrc.includes(`[data-surface="${surface}"]`), `style.css must define surface ${surface}`);
    }
    for (const theme of HUD_THEME_IDS) {
        assert.ok(cssSrc.includes(`[data-hud-theme="${theme}"]`), `style.css must define HUD theme ${theme}`);
        if (theme !== 'clean') {
            assert.ok(cssSrc.includes(`html[data-cad-scheme="light"] :is(.cad-hud-sheet, .cad-hud-preview-stage, .cad-theme-mini)[data-hud-theme="${theme}"]`), `style.css must define Day palette for ${theme}`);
            assert.ok(cssSrc.includes(`html:not([data-cad-scheme="light"]) :is(.cad-hud-sheet, .cad-hud-preview-stage, .cad-theme-mini)[data-hud-theme="${theme}"]`), `style.css must define Night palette for ${theme}`);
        }
    }
    assert.ok(cssSrc.includes('#qd_panel #cad_launcher') && cssSrc.includes('#qd_arc #cad_launcher'), 'style.css must include Quick Dock reset');

    const allBlocks = sel => [...cssSrc.matchAll(new RegExp(`^${sel}\\s*\\{([^}]*)\\}`, 'gm'))].map(m => m[1]);
    const hudBlocks = allBlocks('#cad_hud');
    assert.ok(hudBlocks.some(b => b.includes('100dvh')), '#cad_hud must size height in 100dvh');
    for (const b of hudBlocks) assert.ok(!/\btransform\s*:/.test(b), '#cad_hud fixed root must not use transform');

    const launcherBlocks = allBlocks('#cad_launcher');
    assert.ok(launcherBlocks.length > 0);
    for (const b of launcherBlocks) assert.ok(!/\btransform\s*:/.test(b), '#cad_launcher fixed root must not use transform');

    const overlayBlocks = allBlocks('#cad_overlay');
    assert.ok(overlayBlocks.length > 0);
    for (const b of overlayBlocks) assert.ok(!/\btransform\s*:/.test(b), '#cad_overlay fixed root must not use transform');
});

test('v0.5.0 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(readText('manifest.json'));
    const pkg = JSON.parse(readText('package.json'));
    assert.ok(typeof VERSION === 'string' && VERSION.length > 0);
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
