import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    INHERIT,
    BEAT_MODES,
    resolveParentScopeValue,
} from '../lib.js';

test('v0.5.10 BEAT_MODES hold entry uses short Hold label and badge', () => {
    const hold = BEAT_MODES.find(m => m.id === 'hold');
    assert.ok(hold, 'hold mode must exist in BEAT_MODES');
    assert.equal(hold.label, 'Hold');
    assert.equal(hold.badge, 'Hold');
    assert.equal(hold.sticky, true);
});

test('v0.5.10 resolveParentScopeValue resolves true parent tier without chat override leakage', () => {
    const globalToggles = { writingStyle: 'card', rawLanguage: 'heated' };
    const botToggles = { writingStyle: INHERIT, rawLanguage: 'intimate' };

    // Editing 'bot' scope -> always resolves global value, never masked by chat
    assert.equal(
        resolveParentScopeValue('writingStyle', { scope: 'bot', globalToggles, botToggles }),
        'card',
    );
    assert.equal(
        resolveParentScopeValue('rawLanguage', { scope: 'bot', globalToggles, botToggles }),
        'heated',
    );

    // Editing 'chat' scope -> explicit bot value if set, otherwise global fallback
    assert.equal(
        resolveParentScopeValue('rawLanguage', { scope: 'chat', globalToggles, botToggles }),
        'intimate',
    );
    assert.equal(
        resolveParentScopeValue('writingStyle', { scope: 'chat', globalToggles, botToggles }),
        'card',
    );
    assert.equal(
        resolveParentScopeValue('rawLanguage', { scope: 'chat', globalToggles, botToggles: {} }),
        'heated',
    );

    // Editing 'global' scope -> no parent tier
    assert.equal(
        resolveParentScopeValue('writingStyle', { scope: 'global', globalToggles, botToggles }),
        undefined,
    );
});

test('v0.5.10 static UI and runtime contract checks in ui.js, lib.js, and index.js', () => {
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const libSrc = fs.readFileSync(new URL('../lib.js', import.meta.url), 'utf8');
    const indexSrc = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');

    // Zero remaining ตามชั้นบน or Hold Beat in ui.js and lib.js
    assert.equal(uiSrc.includes('ตามชั้นบน'), false, 'ui.js must not contain ตามชั้นบน');
    assert.equal(libSrc.includes('ตามชั้นบน'), false, 'lib.js must not contain ตามชั้นบน');
    assert.equal(uiSrc.includes('Hold Beat'), false, 'ui.js must not contain Hold Beat');
    assert.equal(libSrc.includes('Hold Beat'), false, 'lib.js must not contain Hold Beat');

    // Scope switcher, sourceBadge, and parent-tier inherit labels in ui.js
    assert.ok(uiSrc.includes('resolveParentScopeValue'), 'ui.js must use resolveParentScopeValue');
    assert.ok(uiSrc.includes("{ id: 'global', label: 'ทั่วไป', disabled: false }"), 'Scope Switcher must label global as ทั่วไป');
    assert.ok(/function sourceBadge\(src\)[\s\S]{0,120}return 'ทั่วไป';/.test(uiSrc), 'sourceBadge must return ทั่วไป for global');
    assert.ok(uiSrc.includes('ค่าทั่วไปทั้งหมด (Global)'), 'Settings drawer must use ค่าทั่วไปทั้งหมด (Global)');
    assert.ok(uiSrc.includes("'ตามบอท' : 'ตามค่าทั่วไป'"), 'ui.js must map parent labels to ตามบอท / ตามค่าทั่วไป');
    assert.ok(uiSrc.includes('id="cad_hud_inherit_btn"') && uiSrc.includes('ใช้${esc(parentScopeText)}'), 'HUD Modules inherit button must use parentScopeText');
    assert.ok(uiSrc.includes('id="cad_hud_theme_inherit_btn"'), 'HUD Theme inherit button must exist');
    assert.ok(uiSrc.includes('<span>Deep</span>'), 'Beat Bar must render <span>Deep</span> chip');

    // index.js Deep toasts
    assert.ok(indexSrc.includes('เปิดแชทก่อนจึงจะสลับโหมด Deep ได้'), 'index.js must use Deep in no-chat toast');
    assert.ok(indexSrc.includes("next ? 'Deep: คิดลึกเฉพาะเทิร์นถัดไป (One-Shot)' : 'Deep: ปิด'"), 'index.js must use Deep in toggle toast');
});

test('v0.5.10 release parity check (manifest.json, package.json, lib.js)', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.5.10');
    assert.equal(manifest.version, '0.5.10');
    assert.equal(pkg.version, '0.5.10');
});
