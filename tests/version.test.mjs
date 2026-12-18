import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../lib.js';

test('manifest.json parses and matches VERSION in lib.js', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(manifest.version, VERSION, 'manifest.json version must match lib.js VERSION');
    assert.equal(pkg.version, VERSION, 'package.json version must match lib.js VERSION');
    assert.equal(manifest.js, 'index.js');
    assert.equal(manifest.css, 'style.css');
});

test('Cadence v0.1.json parses, stays Universal, and has both Cadence sentinels in Cache-First order', () => {
    const preset = JSON.parse(fs.readFileSync(new URL('../presets/Cadence v0.1.json', import.meta.url), 'utf8'));
    assert.equal(preset.chat_completion_source, undefined, 'Universal preset must not force chat_completion_source');
    assert.equal(preset.squash_system_messages, false);
    const zoneA = preset.prompts.find(p => p.identifier === 'cadence_zone_a');
    const zoneC = preset.prompts.find(p => p.identifier === 'cadence_zone_c');
    assert.ok(zoneA?.content.includes('<!-- CADENCE:ZONE_A -->'));
    assert.ok(zoneC?.content.includes('<!-- CADENCE:ZONE_C -->'));

    const order = preset.prompt_order[0].order;
    const idxA = order.findIndex(x => x.identifier === 'cadence_zone_a');
    const idxWI = order.findIndex(x => x.identifier === 'worldInfoBefore');
    const idxHist = order.findIndex(x => x.identifier === 'chatHistory');
    const idxC = order.findIndex(x => x.identifier === 'cadence_zone_c');
    const jb = order.find(x => x.identifier === 'jailbreak');

    assert.equal(idxA, 0, 'Zone A must be first for prompt caching');
    assert.ok(idxA < idxWI, 'Zone A must precede World Info');
    assert.ok(idxHist < idxC, 'Zone C must follow chatHistory');
    assert.equal(jb?.enabled, false, 'Legacy jailbreak must be disabled');
});
