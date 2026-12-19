import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../lib.js';

test('v0.4.8 renderRhythmTab destructures botEntry and chatMeta before resolveScopeDisplayValue', () => {
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const fnMatch = uiSrc.match(/function renderRhythmTab\(body, data\)\s*\{([\s\S]*?)const rows = TOGGLE_DEFS\.map/);
    assert.ok(fnMatch, 'renderRhythmTab function must exist');
    const header = fnMatch[1];
    assert.match(header, /const\s*\{[^}]*\bbotEntry\b[^}]*\}\s*=\s*data\s*;/, 'renderRhythmTab must destructure botEntry from data');
    assert.match(header, /const\s*\{[^}]*\bchatMeta\b[^}]*\}\s*=\s*data\s*;/, 'renderRhythmTab must destructure chatMeta from data');

    const bodyMatch = uiSrc.match(/function renderRhythmTab\(body, data\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(bodyMatch && bodyMatch[1].includes('resolveScopeDisplayValue'));
});

test('v0.4.8 safeRenderOverlay renders .cad-error-box even when rhythm tab itself fails', () => {
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const fnMatch = uiSrc.match(/function safeRenderOverlay\(\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(fnMatch, 'safeRenderOverlay function must exist');
    const body = fnMatch[1];
    // The error-box write must sit outside the `if (activeTab !== 'rhythm')` branch so rhythm failures also clear stale DOM
    const ifIdx = body.indexOf("if (activeTab !== 'rhythm')");
    const errBoxIdx = body.lastIndexOf('cad-error-box');
    assert.ok(ifIdx >= 0 && errBoxIdx > ifIdx, 'safeRenderOverlay must render .cad-error-box after the non-rhythm fallback branch');
    assert.ok(body.includes("document.getElementById('cad_ov_body')"));
    assert.ok(body.includes('return;'));
});

test('v0.4.8 tagChips avoid <small> hijack and enforce --cad-on-accent contrast on active pills', () => {
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const cssSrc = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');

    const chipMatch = uiSrc.match(/const tagChips = STANDARD_TAGS\.map\([\s\S]*?\)\.join\(''\);/);
    assert.ok(chipMatch, 'tagChips definition must exist in ui.js');
    assert.ok(chipMatch[0].includes('<span class="cad-tag-th">'), 'tagChips must use <span class="cad-tag-th">');
    assert.ok(!chipMatch[0].includes('<small>'), 'tagChips must not use <small> which themes override');

    assert.match(
        cssSrc,
        /#cad_overlay\s+\.cad-tag-chip\.is-active\s+\.cad-tag-th[\s\S]*?color:\s*var\(--cad-on-accent\);/,
        'style.css must set --cad-on-accent on #cad_overlay .cad-tag-chip.is-active .cad-tag-th',
    );
});

test('v0.4.8 release parity across manifest.json, package.json, and lib.js', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, '0.4.8');
    assert.equal(manifest.version, '0.4.8');
    assert.equal(pkg.version, '0.4.8');
});
