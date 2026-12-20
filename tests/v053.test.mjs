import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    sanitizeSettings,
    exportConfigBundle,
    importConfigBundle,
} from '../lib.js';
import {
    HUD_THEME_IDS,
    getHudThemeOrnamentHtml,
    getHudSheetCrownHtml,
    getHudHeaderDividerHtml,
    getHudCardArtHtml,
    getHudTitleRuleHtml,
} from '../hud-themes.js';
import {
    LAUNCH_ICON_SCALE,
    launcherLook,
} from '../launcher.js';

const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('v0.5.3 sanitizeSettings() defaults launcherIconScale to 100, clamps 50..150, and round-trips through bundle export/import', () => {
    const def = sanitizeSettings({});
    assert.equal(def.launcherIconScale, 100);
    assert.equal(sanitizeSettings({ launcherIconScale: null }).launcherIconScale, 100);
    assert.equal(sanitizeSettings({ launcherIconScale: '' }).launcherIconScale, 100);
    assert.equal(sanitizeSettings({ launcherIconScale: 20 }).launcherIconScale, 50);
    assert.equal(sanitizeSettings({ launcherIconScale: 240 }).launcherIconScale, 150);
    assert.equal(sanitizeSettings({ launcherIconScale: 124.6 }).launcherIconScale, 125);

    const bundle = exportConfigBundle(sanitizeSettings({ launcherIconScale: 135 }));
    const restored = importConfigBundle(JSON.stringify(bundle));
    assert.equal(restored.launcherIconScale, 135);
});

test('v0.5.3 launcher.js exports LAUNCH_ICON_SCALE and sets --cad-launch-icon-scale; ui.js wires #cad_lc_icon_scale in-place', () => {
    assert.deepEqual(LAUNCH_ICON_SCALE, { min: 50, max: 150, step: 5, def: 100 });
    assert.equal(launcherLook({}).iconScale, 100);
    assert.equal(launcherLook({ launcherIconScale: 40 }).iconScale, 50);
    assert.equal(launcherLook({ launcherIconScale: 180 }).iconScale, 150);
    assert.equal(launcherLook({ launcherIconScale: 120 }).iconScale, 120);

    const launcherSrc = readText('launcher.js');
    assert.ok(launcherSrc.includes("'--cad-launch-icon-scale'"), 'launcher.js must set --cad-launch-icon-scale');

    const uiSrc = readText('ui.js');
    const fnStart = uiSrc.indexOf('function renderLauncherCustomizer(');
    const nextFn = uiSrc.indexOf('\nfunction ', fnStart + 30);
    const body = uiSrc.slice(fnStart, nextFn > fnStart ? nextFn : undefined);
    assert.ok(body.includes('cad_lc_icon_scale'), 'renderLauncherCustomizer must render #cad_lc_icon_scale');
    assert.ok(body.includes('cad_lc_icon_scale_val'), 'renderLauncherCustomizer must render #cad_lc_icon_scale_val');
    const selfCalls = body.slice(body.indexOf('{')).match(/\brenderLauncherCustomizer\s*\(/g) || [];
    assert.equal(selfCalls.length, 0, 'renderLauncherCustomizer must remain zero-jump in-place');
});

test('v0.5.3 hud-themes.js has zero <defs>/<use> IDs, verified Oriental/Romcom/Gothic SVGs, and zero external URLs', () => {
    const hudThemesSrc = readText('hud-themes.js');
    assert.ok(!/<defs\b|<use\b/i.test(hudThemesSrc), 'hud-themes.js must have zero <defs> or <use> ID references');
    assert.ok(!/https?:\/\/|url\(/i.test(hudThemesSrc), 'hud-themes.js must have zero external URLs');

    // Oriental crown has 5 hanging lanterns + cloud-ribbon wings
    const orCrown = getHudSheetCrownHtml('oriental');
    assert.ok(orCrown.includes('Center Hero Lantern') && orCrown.includes('viewBox="0 0 360 36"'), 'oriental crown must contain 5-lantern cloud-ribbon header');

    // Oriental scene art has plum branch + pagoda; vibe/rpg have hanging lattice medallion
    const orScene = getHudCardArtHtml('oriental', 'scene');
    assert.ok(orScene.includes('cad-or-plum') && orScene.includes('cad-or-pagoda'));
    assert.ok(getHudCardArtHtml('oriental', 'vibe').includes('cad-or-hang-tr'));

    // Romcom rpg/custom mascot is Shima Enaga snow bird
    const rcRpg = getHudCardArtHtml('romcom', 'rpg');
    assert.ok(rcRpg.includes('cad-rc-mascot') && rcRpg.includes('viewBox="0 0 56 50"'));
    assert.ok(getHudCardArtHtml('romcom', 'custom').includes('viewBox="0 0 56 50"'));

    // Gothic scene art has rosary, lancet window, and layered scalloped roses
    const gtScene = getHudCardArtHtml('gothic', 'scene');
    assert.ok(gtScene.includes('cad-gt-rosary'), 'gothic scene must include rosary');
    assert.ok(gtScene.includes('cad-gt-window'), 'gothic scene must include cathedral lancet window');
    assert.ok(gtScene.includes('cad-gt-roses-bl') && gtScene.includes('cad-gt-roses-br'), 'gothic scene must include layered scalloped roses');
    assert.ok(getHudCardArtHtml('gothic', 'vibe').includes('cad-gt-roses-br'));
    assert.ok(getHudCardArtHtml('gothic', 'rpg').includes('cad-gt-rosary'));
    assert.ok(getHudTitleRuleHtml('gothic').includes('cad-gt-title-rule'));
    assert.equal(getHudTitleRuleHtml('clean'), '');

    // All 4 craft themes keep currentColor + aria-hidden + verbatim corner classes
    for (const id of HUD_THEME_IDS.filter(x => x !== 'clean')) {
        const orn = getHudThemeOrnamentHtml(id);
        assert.ok(orn.includes('currentColor') && orn.includes('aria-hidden="true"'));
        if (id === 'romcom') {
            assert.ok(orn.includes('cad-rc-paw'), 'romcom ornament must include cad-rc-paw');
        } else {
            const cls = id === 'fantasy' ? 'cad-fn-corner' : id === 'oriental' ? 'cad-or-corner' : 'cad-gt-corner';
            for (const corner of [`${cls} tl`, `${cls} tr`, `${cls} bl`, `${cls} br`]) {
                assert.ok(orn.includes(corner), `${id} must include ${corner}`);
            }
        }
        assert.ok(!/<defs\b|<use\b/i.test(getHudHeaderDividerHtml(id)));
    }
});

test('v0.5.3 style.css defines --cad-launch-icon-scale, restored romcom washi tape, elevated Dark Mode palettes, and zero transform on fixed roots', () => {
    const cssSrc = readText('style.css');

    assert.ok(/\.cad-launch-icon\s*\{[^}]*--cad-launch-icon-scale/.test(cssSrc), '.cad-launch-icon must scale via --cad-launch-icon-scale');
    assert.ok(cssSrc.includes('[data-hud-theme="romcom"] .cad-hud-card::before'), 'style.css must restore romcom ::before washi tape');

    for (const v of ['--cad-fn-brass:', '--cad-gt-silver:', '--cad-or-ink:', '--cad-rc-butter:']) {
        const matches = cssSrc.match(new RegExp(v, 'g')) || [];
        assert.ok(matches.length >= 2, `style.css must define ${v} for both Day and Night schemes`);
    }

    assert.ok(!/https?:\/\/|url\(/i.test(cssSrc), 'style.css must have zero external URLs');

    const allBlocks = sel => [...cssSrc.matchAll(new RegExp(`^${sel}\\s*\\{([^}]*)\\}`, 'gm'))].map(m => m[1]);
    for (const sel of ['#cad_launcher', '#cad_hud', '#cad_overlay']) {
        const blocks = allBlocks(sel);
        assert.ok(blocks.length > 0, `${sel} rule must exist`);
        for (const b of blocks) {
            assert.ok(!/\btransform\s*:/.test(b), `${sel} fixed root must never use transform`);
        }
    }
});

test('v0.5.3 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(readText('manifest.json'));
    const pkg = JSON.parse(readText('package.json'));
    assert.ok(typeof VERSION === 'string' && VERSION.length > 0);
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
