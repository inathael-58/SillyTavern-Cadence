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
    assert.equal(manifest.hooks?.activate, 'activate');
});

test('Cadence v0.5.json parses, stays Universal, embeds 6 regex scripts, and has both Cadence sentinels in Cache-First order', () => {
    const preset = JSON.parse(fs.readFileSync(new URL('../presets/Cadence v0.5.json', import.meta.url), 'utf8'));
    assert.equal(preset.chat_completion_source, undefined, 'Universal preset must not force chat_completion_source');
    assert.equal(preset.squash_system_messages, false);
    assert.equal(preset.extensions?.regex_scripts?.length, 6, 'Cadence v0.5.json must embed 6 regex scripts');
    const zoneA = preset.prompts.find(p => p.identifier === 'cadence_zone_a');
    const zoneC = preset.prompts.find(p => p.identifier === 'cadence_zone_c');
    assert.ok(zoneA?.content.includes('[[CADENCE:ZONE_A]]'));
    assert.ok(zoneC?.content.includes('[[CADENCE:ZONE_C]]'));

    const order100000 = preset.prompt_order.find(o => o.character_id === 100000);
    const order100001 = preset.prompt_order.find(o => o.character_id === 100001);
    assert.ok(order100000, 'prompt_order must include character_id 100000');
    assert.ok(order100001, 'prompt_order must include character_id 100001');
    assert.deepEqual(order100000.order, order100001.order, '100000 and 100001 prompt orders must match');

    const order = order100001.order;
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
