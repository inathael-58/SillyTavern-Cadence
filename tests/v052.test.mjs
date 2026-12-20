import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../lib.js';
import {
    HUD_THEME_IDS,
    getHudThemeOrnamentHtml,
    getHudSheetCrownHtml,
    getHudCardArtHtml,
    getHudSheetFooterHtml,
} from '../hud-themes.js';

const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('v0.5.2 hud-themes.js exports illustrated card/footer SVG art for oriental & romcom and preserves 4-corner currentColor ornaments', () => {
    assert.equal(getHudCardArtHtml('clean', 'scene'), '');
    assert.equal(getHudSheetFooterHtml('clean'), '');
    assert.equal(getHudCardArtHtml('fantasy', 'scene'), '');

    for (const themeId of ['oriental', 'romcom']) {
        for (const mod of ['scene', 'vibe', 'rpg', 'custom']) {
            const art = getHudCardArtHtml(themeId, mod);
            assert.ok(art.includes('<svg') && art.includes('</svg>'), `${themeId}/${mod} card art must return inline SVG`);
            assert.ok(art.includes('aria-hidden="true"'), `${themeId}/${mod} card art must be aria-hidden`);
            assert.ok(!/https?:\/\/|url\(/i.test(art), `${themeId}/${mod} card art must have zero external URLs`);
        }

        const footer = getHudSheetFooterHtml(themeId);
        assert.ok(footer.includes('<svg') && footer.includes('</svg>'), `${themeId} footer must return inline SVG`);
        assert.ok(footer.includes('aria-hidden="true"'), `${themeId} footer must be aria-hidden`);
        assert.ok(!/https?:\/\/|url\(/i.test(footer), `${themeId} footer must have zero external URLs`);
    }

    // Romcom crown must include the 5 peeking kawaii animals
    const rcCrown = getHudSheetCrownHtml('romcom');
    for (const marker of ['1. Shiba Puppy', '2. White Kitty', '3. Bunny', '4. Little Chick', '5. Calico Kitty']) {
        assert.ok(rcCrown.includes(marker), `romcom crown must include ${marker}`);
    }
    assert.ok(!/https?:\/\/|url\(/i.test(rcCrown), 'romcom crown must have zero external URLs');

    // Romcom cards include kawaii mascot
    assert.ok(getHudCardArtHtml('romcom', 'scene').includes('cad-rc-mascot'));

    // All 4 craft themes retain currentColor + aria-hidden + verbatim corner classes
    for (const id of HUD_THEME_IDS.filter(x => x !== 'clean')) {
        const orn = getHudThemeOrnamentHtml(id);
        assert.ok(orn.includes('currentColor'), `${id} ornament must include currentColor`);
        assert.ok(orn.includes('aria-hidden="true"'), `${id} ornament must include aria-hidden="true"`);
        if (id === 'romcom') {
            assert.ok(orn.includes('cad-rc-paw'), 'romcom ornament must include cad-rc-paw');
        } else {
            const cls = id === 'fantasy' ? 'cad-fn-corner' : id === 'oriental' ? 'cad-or-corner' : 'cad-gt-corner';
            for (const corner of [`${cls} tl`, `${cls} tr`, `${cls} bl`, `${cls} br`]) {
                assert.ok(orn.includes(corner), `${id} ornament must include ${corner}`);
            }
        }
    }
});

test('v0.5.2 style.css defines Day/Night multi-pigment variables, sticky Launcher Studio dock, mock chat stage, and zero transform on fixed roots', () => {
    const cssSrc = readText('style.css');

    // Multi-pigment variables present in both light and dark blocks
    for (const v of ['--cad-or-jade:', '--cad-or-red:', '--cad-rc-peach:', '--cad-rc-pink:']) {
        const matches = cssSrc.match(new RegExp(v, 'g')) || [];
        assert.ok(matches.length >= 2, `style.css must define ${v} for both Day and Night schemes`);
    }

    assert.ok(cssSrc.includes('.cad-launch-sticky-dock'), 'style.css must define .cad-launch-sticky-dock');
    assert.ok(cssSrc.includes('.cad-launch-mock-chat'), 'style.css must define .cad-launch-mock-chat');
    assert.ok(cssSrc.includes('.cad-launch-stage.is-edge-docked'), 'style.css must define edge-docked preview alignment');
    assert.ok(!/https?:\/\/|url\(/i.test(cssSrc), 'style.css must remain 100% offline with zero external URLs');

    const allBlocks = sel => [...cssSrc.matchAll(new RegExp(`^${sel}\\s*\\{([^}]*)\\}`, 'gm'))].map(m => m[1]);
    for (const sel of ['#cad_launcher', '#cad_hud', '#cad_overlay']) {
        const blocks = allBlocks(sel);
        assert.ok(blocks.length > 0, `${sel} rule must exist`);
        for (const b of blocks) {
            assert.ok(!/\btransform\s*:/.test(b), `${sel} fixed root must never use transform`);
        }
    }
});

test('v0.5.2 ui.js Launcher Studio has sticky preview, mock chat, idle test, Auto->Drive auto-switch, and zero-jump in-place updates', () => {
    const uiSrc = readText('ui.js');
    const fnStart = uiSrc.indexOf('function renderLauncherCustomizer(');
    assert.ok(fnStart > 0, 'renderLauncherCustomizer must exist in ui.js');
    const nextFn = uiSrc.indexOf('\nfunction ', fnStart + 30);
    const body = uiSrc.slice(fnStart, nextFn > fnStart ? nextFn : undefined);

    assert.ok(body.includes('cad-launch-sticky-dock'), 'renderLauncherCustomizer must wrap preview in .cad-launch-sticky-dock');
    assert.ok(body.includes('cad-launch-mock-chat'), 'renderLauncherCustomizer must include mock chat backdrop');
    assert.ok(body.includes('ลองดูตอนหรี่'), 'renderLauncherCustomizer must include idle-dim test toggle');
    assert.ok(body.includes("launcherPreviewBeat = 'drive'"), 'renderLauncherCustomizer must auto-switch Auto -> Drive on badge/pill click');

    // Must NEVER recursively call renderLauncherCustomizer inside its own body (zero-jump in-place updates)
    const selfCalls = body.slice(body.indexOf('{')).match(/\brenderLauncherCustomizer\s*\(/g) || [];
    assert.equal(selfCalls.length, 0, 'renderLauncherCustomizer must update controls in-place without recursive re-renders');
});

test('v0.5.2 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(readText('manifest.json'));
    const pkg = JSON.parse(readText('package.json'));
    assert.ok(typeof VERSION === 'string' && VERSION.length > 0);
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
