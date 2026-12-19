import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    INHERIT,
    TOGGLE_DEFS,
    getToggleOptionDesc,
    resolveScopeDisplayValue,
} from '../lib.js';
import { STYLE_PROMPTS, buildWorldGroundingBlock } from '../prompts.js';
import { buildPreflightPrompts, parsePreflightResponse } from '../preflight.js';

test('v0.4.4 writingStyle has 5 options with short labels and descriptions', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, manifest.version);
    const def = TOGGLE_DEFS.find(d => d.key === 'writingStyle');
    assert.ok(def, 'writingStyle toggle definition must exist');
    const vals = def.options.map(o => o.value);
    for (const k of ['card', 'inner', 'camera', 'crisp', 'lightnovel']) {
        assert.ok(vals.includes(k), `writingStyle must include base option "${k}"`);
    }
    for (const opt of def.options) {
        assert.ok(opt.label.length <= 18, `Label "${opt.label}" must be <= 18 chars for iOS WebKit <select>`);
        assert.ok(typeof opt.desc === 'string' && opt.desc.trim().length > 0, `Option "${opt.value}" must have a non-empty desc`);
        assert.equal(getToggleOptionDesc('writingStyle', opt.value), opt.desc);
    }
    assert.equal(getToggleOptionDesc('writingStyle', 'nonexistent'), '');
    assert.equal(getToggleOptionDesc('nonexistent', 'card'), '');
});

test('v0.4.4 STYLE_PROMPTS.lightnovel has SOUND exemplar and zero U+2014', () => {
    assert.ok(STYLE_PROMPTS.lightnovel.includes('SOUND:'), 'lightnovel prompt must include SOUND:');
    assert.ok(!STYLE_PROMPTS.lightnovel.includes('—'), 'lightnovel prompt must not contain U+2014');
    assert.ok(getToggleOptionDesc('writingStyle', 'lightnovel').includes('ไลท์โนเวล'));
});

test('v0.4.4 Pre-Flight supports lightnovel and forbids format labels in theme_tone', () => {
    const { system } = buildPreflightPrompts({ coveragePct: 100, packetText: 'test card' });
    assert.ok(system.includes('"lightnovel"'), 'buildPreflightPrompts must list "lightnovel"');
    assert.ok(system.includes('"light novel"'), 'buildPreflightPrompts must forbid "light novel" in theme_tone');
    assert.ok(system.includes('"web novel"'), 'buildPreflightPrompts must forbid "web novel" in theme_tone');
    assert.ok(system.includes('"isekai"'), 'buildPreflightPrompts must forbid "isekai" in theme_tone');

    const parsed = parsePreflightResponse(JSON.stringify({
        toggles: {
            writingStyle: 'lightnovel',
            resistance: 'card',
            length: 'novel',
            pov: 'third',
            hudBundle: 'scene',
        },
        reason_th: 'เข้ากับจังหวะการ์ด',
        grounding: {
            theme_tone: 'Wry romantic comedy with playful rivalry',
            period_era: 'Contemporary academy',
            setting: 'Student council room',
            logic_boundaries: 'Everyday realism',
        },
        tags: ['Comedy', 'Romance'],
        opposition_status: 'weak',
        opposition_note_th: 'ยังไม่ชัด',
    }));
    assert.equal(parsed.toggles.writingStyle, 'lightnovel');
});

test('v0.4.4 buildWorldGroundingBlock collapses newlines in theme_tone and period_era', () => {
    const block = buildWorldGroundingBlock({
        theme_tone: 'Wry romance\nwith playful rivalry',
        period_era: 'Contemporary\r\n  fantasy',
        setting: 'Line 1\nLine 2',
        logic_boundaries: 'Rule 1\nRule 2',
    });
    assert.ok(block.includes('- Theme & Tone: Wry romance with playful rivalry'));
    assert.ok(block.includes('- Period / Era: Contemporary fantasy'));
    assert.ok(block.includes('- Setting: Line 1\nLine 2'));
    assert.ok(block.includes('- Logic & Boundaries: Rule 1\nRule 2'));
});

test('v0.4.4 World Grounding UI uses auto-grow textareas in World tab and Pre-Flight sub-view', () => {
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const cssSrc = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');

    for (const id of [
        'cad_wg_tone',
        'cad_wg_era',
        'cad_wg_setting',
        'cad_wg_logic',
        'cad_pf_wg_tone',
        'cad_pf_wg_era',
        'cad_pf_wg_setting',
        'cad_pf_wg_logic',
    ]) {
        const re = new RegExp(`<textarea[^>]*id="${id}"[^>]*cad-autogrow`);
        assert.match(uiSrc, re, `#${id} must be rendered as a <textarea> with cad-autogrow`);
        assert.doesNotMatch(uiSrc, new RegExp(`<input[^>]*id="${id}"`), `#${id} must not use <input>`);
    }

    assert.match(uiSrc, /bindAutoGrow\(body\)/);
    assert.match(cssSrc, /\.cad-textarea\.cad-autogrow/);
});

test('v0.4.6 resolveScopeDisplayValue matches active editor scope without chat override masking', () => {
    const globalToggles = { writingStyle: 'card' };
    const botToggles = { writingStyle: 'inner' };
    const chatToggles = { writingStyle: 'lightnovel' };

    // Explicit bot choice stays visible while editing bot even when chat overrides
    assert.equal(
        resolveScopeDisplayValue('writingStyle', { scope: 'bot', globalToggles, botToggles, chatToggles }),
        'inner',
    );
    // Editing global always displays global even when bot/chat override
    assert.equal(
        resolveScopeDisplayValue('writingStyle', { scope: 'global', globalToggles, botToggles, chatToggles }),
        'card',
    );
    // Editing chat displays chat override
    assert.equal(
        resolveScopeDisplayValue('writingStyle', { scope: 'chat', globalToggles, botToggles, chatToggles }),
        'lightnovel',
    );

    // INHERIT falls back to parent layer
    assert.equal(
        resolveScopeDisplayValue('writingStyle', {
            scope: 'bot',
            globalToggles,
            botToggles: { writingStyle: INHERIT },
            chatToggles,
        }),
        'card',
    );
    assert.equal(
        resolveScopeDisplayValue('writingStyle', {
            scope: 'chat',
            globalToggles,
            botToggles,
            chatToggles: { writingStyle: INHERIT },
        }),
        'inner',
    );
    assert.equal(
        resolveScopeDisplayValue('writingStyle', {
            scope: 'chat',
            globalToggles,
            botToggles: { writingStyle: INHERIT },
            chatToggles: { writingStyle: INHERIT },
        }),
        'card',
    );
});
