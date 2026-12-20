import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    shouldCadenceBeActive,
} from '../lib.js';
import {
    extractHudMaskLines,
    normalizeForHudMatch,
    isDomTextPartOfHud,
} from '../hud.js';
import {
    HUD_THEME_IDS,
    getHudTheme,
    getHudThemeOrnamentHtml,
    getHudMiniOrnamentHtml,
    getHudSheetCrownHtml,
    getHudHeaderDividerHtml,
    getHudHeaderEmblemHtml,
} from '../hud-themes.js';

const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('v0.5.1 shouldCadenceBeActive() covers enabled/disabled x known/unknown x cadence/other preset matrix', () => {
    // Disabled always enters Full Standby Mode
    assert.equal(shouldCadenceBeActive({ enabled: false, presetStatus: null }), false);
    assert.equal(shouldCadenceBeActive({ enabled: false, presetStatus: { known: false, hasCadencePreset: false } }), false);
    assert.equal(shouldCadenceBeActive({ enabled: false, presetStatus: { known: true, hasCadencePreset: true } }), false);
    assert.equal(shouldCadenceBeActive({ enabled: false, presetStatus: { known: true, hasCadencePreset: false } }), false);

    // Enabled + known non-Cadence preset -> Full Standby Mode
    assert.equal(shouldCadenceBeActive({ enabled: true, presetStatus: { known: true, hasCadencePreset: false } }), false);

    // Enabled + unknown preset (cold boot before ST exposes chatCompletionSettings) -> active
    assert.equal(shouldCadenceBeActive({ enabled: true, presetStatus: null }), true);
    assert.equal(shouldCadenceBeActive({ enabled: true, presetStatus: { known: false, hasCadencePreset: false } }), true);

    // Enabled + known Cadence preset -> active
    assert.equal(shouldCadenceBeActive({ enabled: true, presetStatus: { known: true, hasCadencePreset: true } }), true);

    // Default arguments -> active
    assert.equal(shouldCadenceBeActive(), true);
});

test('v0.5.1 extractHudMaskLines() supports unclosed EOF <hud> with streaming: false and pipe-split candidates + typographic normalization', () => {
    const unclosedPipeRaw = [
        'เธอหันมายิ้มบางๆ',
        '<hud>',
        'loc: “ห้องสมุด” — ชั้นสอง… | time: ค่ำคืน\u00a0ฝนโปรย',
        'cast: ‘เซราฟิน’, {{user}}',
    ].join('\n');

    const lines = extractHudMaskLines(unclosedPipeRaw, { streaming: false });
    assert.ok(Array.isArray(lines) && lines.length >= 4, 'Must extract unclosed EOF <hud> lines and pipe-split candidates');
    assert.ok(lines.includes('loc: “ห้องสมุด” — ชั้นสอง… | time: ค่ำคืน\u00a0ฝนโปรย'));
    assert.ok(lines.includes('loc: “ห้องสมุด” — ชั้นสอง…'));
    assert.ok(lines.includes('time: ค่ำคืน\u00a0ฝนโปรย'));
    assert.ok(lines.includes('cast: ‘เซราฟิน’, {{user}}'));

    // Typographic normalization (smart quotes, ellipsis, en/em dashes, NBSP, markdown, colon/pipe spacing)
    assert.equal(
        normalizeForHudMatch('**loc** :  “ห้องสมุด”  —  ชั้นสอง… |  *time* : ค่ำคืน\u00a0ฝนโปรย'),
        'loc: "ห้องสมุด" - ชั้นสอง... | time: ค่ำคืน ฝนโปรย',
    );
    assert.equal(
        normalizeForHudMatch("cast : ‘เซราฟิน’ – {{user}}"),
        "cast: 'เซราฟิน' - {{user}}",
    );

    // DOM text with standard ASCII punctuation matches raw typographic HUD lines and vice versa
    assert.equal(isDomTextPartOfHud('loc: "ห้องสมุด" - ชั้นสอง...', lines), true);
    assert.equal(isDomTextPartOfHud('time: ค่ำคืน ฝนโปรย', lines), true);
    assert.equal(isDomTextPartOfHud("cast: 'เซราฟิน', {{user}}", lines), true);
});

test('v0.5.1 hud-themes.js outputs 4-corner ornaments, sheet crowns, dividers, emblems, and zero external URLs across all 4 craft themes', () => {
    const craftThemes = HUD_THEME_IDS.filter(id => id !== 'clean');
    assert.deepEqual(craftThemes, ['fantasy', 'oriental', 'romcom', 'gothic']);

    assert.equal(getHudThemeOrnamentHtml('clean'), '');
    assert.equal(getHudMiniOrnamentHtml('clean'), '');
    assert.equal(getHudSheetCrownHtml('clean'), '');
    assert.equal(getHudHeaderDividerHtml('clean'), '');
    assert.ok(getHudHeaderEmblemHtml('clean').includes('cad-hud-emblem'));

    for (const id of craftThemes) {
        const def = getHudTheme(id);
        assert.ok(def.icon, `${id} must define emblem icon`);
        assert.ok(def.emblemClass, `${id} must define emblemClass`);

        const orn = getHudThemeOrnamentHtml(id);
        const mini = getHudMiniOrnamentHtml(id);
        const crown = getHudSheetCrownHtml(id);
        const divider = getHudHeaderDividerHtml(id);
        const emblem = getHudHeaderEmblemHtml(id);

        for (const [label, html] of [
            ['ornament', orn],
            ['mini ornament', mini],
            ['sheet crown', crown],
            ['header divider', divider],
            ['header emblem', emblem],
        ]) {
            assert.ok(html.length > 0, `${id} ${label} must be non-empty`);
            assert.ok(!/https?:\/\/|url\(/i.test(html), `${id} ${label} must have zero external URLs`);
            assert.ok(html.includes('aria-hidden="true"'), `${id} ${label} must be aria-hidden`);
        }

        if (id === 'romcom') {
            assert.ok(orn.includes('cad-rc-paw'), 'romcom ornament must include cad-rc-paw');
        } else {
            const cls = id === 'fantasy' ? 'cad-fn-corner' : id === 'oriental' ? 'cad-or-corner' : 'cad-gt-corner';
            for (const corner of [`${cls} tl`, `${cls} tr`, `${cls} bl`, `${cls} br`]) {
                assert.ok(orn.includes(corner), `${id} ornament must include ${corner}`);
            }
        }
        assert.ok(crown.includes('<svg') && crown.includes('preserveAspectRatio="xMidYMid meet"'), `${id} crown must be inline SVG with preserveAspectRatio`);
        assert.ok(divider.includes('<svg') && divider.includes('preserveAspectRatio="xMidYMid meet"'), `${id} divider must be inline SVG with preserveAspectRatio`);
        assert.ok(mini.includes('<svg') && mini.includes('currentColor'), `${id} mini ornament must be currentColor inline SVG`);
    }

    assert.ok(getHudHeaderEmblemHtml('oriental').includes('cad-hud-seal'), 'oriental emblem must render square seal stamp');
});

test('v0.5.1 static runtime contracts for Full Standby Mode, launcher visibility, OOC guards, and bulletproof HUD masking', () => {
    const indexSrc = readText('index.js');
    const launcherSrc = readText('launcher.js');
    const uiSrc = readText('ui.js');

    // Full Standby Mode wiring
    assert.ok(indexSrc.includes('shouldCadenceBeActive'), 'index.js must import/use shouldCadenceBeActive');
    assert.ok(indexSrc.includes('function isCadenceActiveOnPreset()'), 'index.js must define isCadenceActiveOnPreset');
    assert.ok(indexSrc.includes('function syncPresetStandby('), 'index.js must define syncPresetStandby');
    assert.ok(indexSrc.includes('let lastTurnApplied = false;'), 'index.js must track lastTurnApplied');
    assert.ok(indexSrc.includes('isVisible: () => Boolean(getSettings().launcher) && isCadenceActiveOnPreset()'), 'index.js must wire isVisible into initLauncher');
    assert.ok(launcherSrc.includes("typeof host.isVisible === 'function'"), 'launcher.js must support host.isVisible()');

    // Preset/profile standby triggers
    assert.ok(/OAI_PRESET_CHANGED_AFTER[\s\S]{0,180}syncPresetStandby/.test(indexSrc), 'OAI_PRESET_CHANGED_AFTER must call syncPresetStandby');
    assert.ok(/CONNECTION_PROFILE_LOADED[\s\S]{0,260}syncPresetStandby/.test(indexSrc), 'CONNECTION_PROFILE_LOADED must call syncPresetStandby');
    assert.ok(/SETTINGS_UPDATED[\s\S]{0,450}syncPresetStandby/.test(indexSrc), 'SETTINGS_UPDATED must call syncPresetStandby');
    assert.ok(/CHAT_CHANGED[\s\S]{0,600}syncPresetStandby/.test(indexSrc), 'CHAT_CHANGED must call syncPresetStandby');
    assert.ok(uiSrc.includes('H.syncPresetStandby'), 'ui.js must trigger syncPresetStandby on #cad_set_enabled toggle');

    // OOC Guard & one-shot bounces guarded by isCadenceActiveOnPreset + lastTurnApplied
    assert.ok(/onMessageReceived[\s\S]{0,320}isCadenceActiveOnPreset\(\)\s*&&\s*lastTurnApplied/.test(indexSrc), 'onMessageReceived must guard bounces & OOC behind isCadenceActiveOnPreset() && lastTurnApplied');
    assert.ok(/GENERATION_STARTED[\s\S]{0,550}isCadenceActiveOnPreset\(\)/.test(indexSrc), 'GENERATION_STARTED OOC regen/swipe interceptor must check isCadenceActiveOnPreset()');
    assert.ok(/cleanRetryOocRefusal\(\)[\s\S]{0,160}!isCadenceActiveOnPreset\(\)/.test(indexSrc), 'cleanRetryOocRefusal must guard against standby mode');

    // Bulletproof HUD masking contracts
    assert.ok(indexSrc.includes("tag.includes('-')"), 'maskHudInElement must skip trailing custom elements (tag.includes("-"))');
    assert.ok(indexSrc.includes('[180, 550]'), 'scheduleFinalHudMask must run delayed 180ms and 550ms passes');

    // Crown & emblem slots + swipe-down dismiss in ui.js
    assert.ok(uiSrc.includes('cad_hud_crown_slot'), 'ui.js must include #cad_hud_crown_slot');
    assert.ok(uiSrc.includes('cad_hud_emblem_slot'), 'ui.js must include #cad_hud_emblem_slot');
    assert.ok(uiSrc.includes('getHudMiniOrnamentHtml'), 'ui.js must use getHudMiniOrnamentHtml in Tab 3 swatches');
});

test('v0.5.1 static CSS contracts for 4 craft themes, Beat chips, cards, bars, and WebKit fixed safety', () => {
    const cssSrc = readText('style.css');
    const craftThemes = ['fantasy', 'oriental', 'romcom', 'gothic'];

    for (const theme of craftThemes) {
        assert.ok(cssSrc.includes(`[data-hud-theme="${theme}"] .cad-beat-chip`), `style.css must style .cad-beat-chip for ${theme}`);
        assert.ok(cssSrc.includes(`[data-hud-theme="${theme}"] .cad-hud-card`), `style.css must style .cad-hud-card for ${theme}`);
        assert.ok(cssSrc.includes(`[data-hud-theme="${theme}"] .cad-bar-track`), `style.css must style .cad-bar-track for ${theme}`);
    }

    assert.ok(cssSrc.includes('.cad-orn-bl') && cssSrc.includes('.cad-orn-br'), 'style.css must anchor bottom-left and bottom-right corner ornaments');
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

test('v0.5.1 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(readText('manifest.json'));
    const pkg = JSON.parse(readText('package.json'));
    assert.ok(typeof VERSION === 'string' && VERSION.length > 0);
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
