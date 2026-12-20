import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../lib.js';
import {
    HUD_THEME_IDS,
    getHudThemeOrnamentHtml,
    getHudSheetCrownHtml,
    getHudHeaderDividerHtml,
    getHudCardArtHtml,
    getHudSheetFooterHtml,
    getHudHeaderEmblemHtml,
} from '../hud-themes.js';

const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('v0.5.4 hud-themes.js ships exact 1:1 Studio SVGs with preserveAspectRatio, zero defs/use, and zero external URLs', () => {
    const src = readText('hud-themes.js');
    assert.ok(!/<defs\b|<use\b/i.test(src), 'hud-themes.js must have zero <defs> or <use> references');
    assert.ok(!/https?:\/\/|url\(/i.test(src), 'hud-themes.js must have zero external URLs');

    // Oriental exact Studio SVGs
    const orCrown = getHudSheetCrownHtml('oriental');
    assert.ok(orCrown.includes('viewBox="0 0 360 36"') && orCrown.includes('preserveAspectRatio="xMidYMid meet"'));
    assert.ok(orCrown.includes('Center Hanging Bar & 5 Lanterns') && orCrown.includes('Left Cloud-Ribbon Wing'));
    assert.ok(getHudHeaderDividerHtml('oriental').includes('viewBox="0 0 330 12"'));
    const orOrn = getHudThemeOrnamentHtml('oriental');
    for (const pos of ['tl', 'tr', 'bl', 'br']) assert.ok(orOrn.includes(`cad-or-corner ${pos}`));
    assert.ok(orOrn.includes('viewBox="0 0 28 28"'));
    const orScene = getHudCardArtHtml('oriental', 'scene');
    assert.ok(orScene.includes('class="cad-or-plum" viewBox="0 0 156 96"'));
    assert.ok(orScene.includes('class="cad-or-pagoda" viewBox="0 0 140 64"'));
    assert.ok(getHudCardArtHtml('oriental', 'vibe').includes('class="cad-or-hang-tr" viewBox="0 0 120 82"'));
    assert.ok(getHudCardArtHtml('oriental', 'rpg').includes('class="cad-or-hang-tr" viewBox="0 0 120 82"'));
    assert.ok(getHudSheetFooterHtml('oriental').includes('viewBox="0 0 360 32"'));

    // Romcom exact Studio SVGs
    const rcCrown = getHudSheetCrownHtml('romcom');
    assert.ok(rcCrown.includes('viewBox="0 0 360 46"') && rcCrown.includes('preserveAspectRatio="xMidYMid meet"'));
    assert.ok(getHudHeaderDividerHtml('romcom').includes('viewBox="0 0 330 12"'));
    assert.ok(getHudThemeOrnamentHtml('romcom').includes('class="cad-rc-paw" viewBox="0 0 20 20"'));
    assert.ok(getHudCardArtHtml('romcom', 'scene').includes('viewBox="0 0 68 56"'));
    assert.ok(getHudCardArtHtml('romcom', 'vibe').includes('viewBox="0 0 46 40"'));
    assert.ok(getHudCardArtHtml('romcom', 'rpg').includes('viewBox="0 0 56 50"'));
    assert.ok(getHudSheetFooterHtml('romcom').includes('viewBox="0 0 360 28"'));

    // Fantasy exact Studio SVGs
    assert.ok(getHudSheetCrownHtml('fantasy').includes('viewBox="0 0 360 36"'));
    assert.ok(getHudHeaderDividerHtml('fantasy').includes('viewBox="0 0 330 12"'));
    const fnOrn = getHudThemeOrnamentHtml('fantasy');
    for (const pos of ['tl', 'tr', 'bl', 'br']) assert.ok(fnOrn.includes(`cad-fn-corner ${pos}`));
    assert.ok(fnOrn.includes('viewBox="0 0 24 24"'));

    // Gothic exact Studio SVGs
    const gtCrown = getHudSheetCrownHtml('gothic');
    assert.ok(gtCrown.includes('viewBox="0 0 360 44"') && gtCrown.includes('Delicate fluted vertical ribs'));
    assert.ok(getHudHeaderDividerHtml('gothic').includes('viewBox="0 0 330 14"'));
    const gtOrn = getHudThemeOrnamentHtml('gothic');
    for (const pos of ['tl', 'tr', 'bl', 'br']) assert.ok(gtOrn.includes(`cad-gt-corner ${pos}`));
    assert.ok(gtOrn.includes('cad-gt-crest-top') && gtOrn.includes('cad-gt-crest-bot'));
    const gtScene = getHudCardArtHtml('gothic', 'scene');
    assert.ok(gtScene.includes('cad-gt-rosary') && gtScene.includes('cad-gt-window'));
    assert.ok(gtScene.includes('cad-gt-roses-bl') && gtScene.includes('cad-gt-roses-br'));
    assert.ok(getHudCardArtHtml('gothic', 'vibe').includes('cad-gt-roses-br'));
    assert.ok(getHudCardArtHtml('gothic', 'rpg').includes('style="opacity:0.72;"'));

    // Studio emblem classes present
    assert.ok(getHudHeaderEmblemHtml('oriental').includes('cad-or-seal'));
    assert.ok(getHudHeaderEmblemHtml('romcom').includes('cad-rc-emblem'));
    assert.ok(getHudHeaderEmblemHtml('fantasy').includes('cad-fn-emblem'));
    assert.ok(getHudHeaderEmblemHtml('gothic').includes('cad-gt-emblem') && getHudHeaderEmblemHtml('gothic').includes('cad-gt-emblem-core'));
});

test('v0.5.4 style.css includes exact Studio theme rules and preserves iPhone WebKit fixed-root safety', () => {
    const css = readText('style.css');
    for (const cls of [
        '.cad-or-corner',
        '.cad-or-plum',
        '.cad-or-hang-tr',
        '.cad-or-pagoda',
        '.cad-rc-paw',
        '.cad-rc-mascot',
        '.cad-fn-corner',
        '.cad-gt-corner',
        '.cad-gt-crest-top',
        '.cad-gt-crest-bot',
        '.cad-gt-rosary',
        '.cad-gt-window',
        '.cad-gt-roses-bl',
        '.cad-gt-roses-br',
        '.cad-gt-emblem-core',
    ]) {
        assert.ok(css.includes(cls), `style.css must define ${cls}`);
    }

    assert.ok(!/https?:\/\/|url\(/i.test(css), 'style.css must have zero external URLs');

    const allBlocks = sel => [...css.matchAll(new RegExp(`^${sel}\\s*\\{([^}]*)\\}`, 'gm'))].map(m => m[1]);
    for (const sel of ['#cad_launcher', '#cad_hud', '#cad_overlay']) {
        const blocks = allBlocks(sel);
        assert.ok(blocks.length > 0, `${sel} rule must exist`);
        for (const b of blocks) {
            assert.ok(!/\b(transform|perspective|filter)\s*:/.test(b), `${sel} fixed root must not use transform/perspective/filter`);
            assert.ok(!/\bcontain\s*:\s*[^;]*(layout|paint)/.test(b), `${sel} fixed root must not use contain: layout|paint`);
        }
    }
    assert.ok(allBlocks('#cad_hud').some(b => b.includes('height: 100vh') && b.includes('height: 100dvh')), '#cad_hud must keep 100vh + 100dvh');
    assert.ok(allBlocks('#cad_overlay').some(b => b.includes('height: 100vh') && b.includes('height: 100dvh')), '#cad_overlay must keep 100vh + 100dvh');
});

test('v0.5.4 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(readText('manifest.json'));
    const pkg = JSON.parse(readText('package.json'));
    assert.ok(typeof VERSION === 'string' && VERSION.length > 0);
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
    assert.deepEqual(HUD_THEME_IDS, ['clean', 'fantasy', 'oriental', 'romcom', 'gothic']);
});
