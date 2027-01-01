import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    extractCadencePresetVersion,
    inspectActivePresetForCadence,
    inspectCadencePresetUpdate,
} from '../lib.js';
import {
    UNIVERSAL_PRESET_NAME,
    UNIVERSAL_PRESET_FILENAME,
    PROVIDER_SAMPLING,
    MODEL_FAMILIES,
    HUD_DISPLAY_REGEX_ID,
    HUD_DISPLAY_REGEX_SCRIPT,
    buildProviderPreset,
} from '../prompts.js';

function parseSlashRegex(str) {
    const m = String(str).match(/^\/([\s\S]+)\/([gimsuy]*)$/);
    assert.ok(m, `Expected /pattern/flags regex string, got: ${str}`);
    return new RegExp(m[1], m[2]);
}

test('v0.5.13 preset parity across JSON file and buildProviderPreset() for all model families', () => {
    assert.equal(UNIVERSAL_PRESET_NAME, 'Cadence v0.5');
    assert.equal(UNIVERSAL_PRESET_FILENAME, 'Cadence v0.5.json');
    assert.equal(PROVIDER_SAMPLING.core.label, 'Cadence v0.5 (Universal)');
    assert.equal(fs.existsSync(new URL('../presets/Cadence v0.2.json', import.meta.url)), false, 'Old Cadence v0.2.json must be removed');
    assert.equal(fs.existsSync(new URL('../presets/Cadence v0.3.json', import.meta.url)), false, 'Old Cadence v0.3.json must be removed');
    assert.equal(fs.existsSync(new URL('../presets/Cadence v0.4.json', import.meta.url)), false, 'Old Cadence v0.4.json must be removed');

    const presetFile = JSON.parse(fs.readFileSync(new URL('../presets/Cadence v0.5.json', import.meta.url), 'utf8'));
    const fileScripts = presetFile?.extensions?.regex_scripts;
    assert.ok(Array.isArray(fileScripts) && fileScripts.length === 6, 'Cadence v0.5.json must embed 6 regex scripts');

    const expected = {
        id: 'cadence-hide-hud-display',
        scriptName: 'Cadence: Hide <hud> (Display Only)',
        findRegex: HUD_DISPLAY_REGEX_SCRIPT.findRegex,
        replaceString: '',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
        minDepth: null,
        maxDepth: null,
    };
    const fileHud = fileScripts.find(s => s.id === HUD_DISPLAY_REGEX_ID);
    assert.deepEqual(fileHud, expected);

    for (const family of ['core', ...MODEL_FAMILIES]) {
        const built = buildProviderPreset(family);
        const builtScripts = built?.extensions?.regex_scripts;
        assert.ok(Array.isArray(builtScripts) && builtScripts.length === 6, `${family} preset must embed regex_scripts`);
        const builtHud = builtScripts.find(s => s.id === HUD_DISPLAY_REGEX_ID);
        assert.deepEqual(builtHud, expected, `${family} preset HUD regex must match Cadence v0.5.json exactly`);
        // Ensure cloned mutable arrays (cannot mutate frozen template)
        builtHud.placement.push(9);
        assert.deepEqual(HUD_DISPLAY_REGEX_SCRIPT.placement, [2]);
    }
});

test('v0.5.13 embedded Display-Only findRegex strips normal, fenced, HTML-escaped, and unclosed EOF <hud> without touching Thai prose', () => {
    const presetFile = JSON.parse(fs.readFileSync(new URL('../presets/Cadence v0.5.json', import.meta.url), 'utf8'));
    const builtPreset = buildProviderPreset('core');

    const fileRaw = presetFile.extensions.regex_scripts.find(s => s.id === HUD_DISPLAY_REGEX_ID).findRegex;
    const jsRaw = builtPreset.extensions.regex_scripts.find(s => s.id === HUD_DISPLAY_REGEX_ID).findRegex;
    assert.equal(fileRaw, jsRaw, 'JSON and JS findRegex strings must be identical after escaping');

    const cases = [
        {
            name: 'normal <hud> surrounded by Thai narration',
            input: 'เธอยิ้มบางๆ กลางสายฝน\n<hud>\nloc: ลานศิลา\ntime: ค่ำ\n</hud>\nลมหนาวพัดผ่านชายเสื้อ',
            expected: 'เธอยิ้มบางๆ กลางสายฝน\n\nลมหนาวพัดผ่านชายเสื้อ',
        },
        {
            name: 'fenced ```xml code block',
            input: 'เขาเปิดประตูไม้เก่าอย่างช้าๆ\n```xml\n<hud>\nloc: ห้องสมุด\nhp: 80/100\n</hud>\n```\nกลิ่นกระดาษเก่าลอยแตะจมูก',
            expected: 'เขาเปิดประตูไม้เก่าอย่างช้าๆ\n\nกลิ่นกระดาษเก่าลอยแตะจมูก',
        },
        {
            name: 'plain fenced ``` code block',
            input: 'เสียงนาฬิกาดังก้อง\n```\n<hud>\nloc: โถงใหญ่\n</hud>\n```',
            expected: 'เสียงนาฬิกาดังก้อง\n',
        },
        {
            name: 'HTML-escaped &lt;hud&gt; block',
            input: 'บทสนทนายังไม่จบ&lt;hud&gt;\nloc: ระเบียง\n&lt;/hud&gt;แต่สายตาเปลี่ยนไป',
            expected: 'บทสนทนายังไม่จบแต่สายตาเปลี่ยนไป',
        },
        {
            name: 'unclosed trailing <hud> at EOF',
            input: 'มือของเขาสั่นเล็กน้อยเมื่อวางจดหมายลงบนโต๊ะ\n<hud>\nloc: ห้องทำงาน\nmood: ตึงเครียด',
            expected: 'มือของเขาสั่นเล็กน้อยเมื่อวางจดหมายลงบนโต๊ะ\n',
        },
        {
            name: 'multiple <hud> blocks in one message',
            input: 'ช่วงแรก\n<hud>\nloc: A\n</hud>\nช่วงกลาง\n<hud attr="v1">\nloc: B\n</hud>\nช่วงท้าย',
            expected: 'ช่วงแรก\n\nช่วงกลาง\n\nช่วงท้าย',
        },
        {
            name: 'non-HUD text (<hudson>, plain hud:) remains completely untouched',
            input: 'แม่น้ำ <hudson> ไหลผ่านเมือง และเขาเอ่ยคำว่า hud: อย่างสงสัย',
            expected: 'แม่น้ำ <hudson> ไหลผ่านเมือง และเขาเอ่ยคำว่า hud: อย่างสงสัย',
        },
    ];

    for (const [label, regexStr] of [['JSON', fileRaw], ['JS', jsRaw]]) {
        for (const tc of cases) {
            const re = parseSlashRegex(regexStr);
            const out = tc.input.replace(re, '');
            assert.equal(out, tc.expected, `[${label}] failed case: ${tc.name}`);
        }
    }
});

test('v0.5.13 outdated-preset detector flags older/missing-regex Cadence presets and ignores non-Cadence presets', () => {
    assert.equal(extractCadencePresetVersion('Cadence v0.2'), '0.2');
    assert.equal(extractCadencePresetVersion('Cadence v0.3 (Universal)'), '0.3');
    assert.equal(extractCadencePresetVersion('Cadence v0.4 (Universal)'), '0.4');
    assert.equal(extractCadencePresetVersion('Cadence v0.5 (Universal)'), '0.5');
    assert.equal(extractCadencePresetVersion('My Custom Preset'), '');

    const makeCadencePreset = ({ name = '', withRegex = true, disabled = false } = {}) => {
        const p = buildProviderPreset('core');
        if (name) p.preset_settings_openai = name;
        if (!withRegex) {
            delete p.extensions;
        } else if (disabled) {
            const hud = p.extensions.regex_scripts.find(s => s.id === HUD_DISPLAY_REGEX_ID);
            if (hud) hud.disabled = true;
        }
        return p;
    };

    // Unknown / null
    const rNull = inspectCadencePresetUpdate(null);
    assert.equal(rNull.isOutdated, false);

    // Non-Cadence preset (Full Standby Mode) — even if named "Cadence v0.2" and lacking regex!
    const thirdParty = {
        preset_settings_openai: 'Cadence v0.2',
        prompts: [{ identifier: 'main', content: 'Normal RP preset' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    };
    assert.equal(inspectActivePresetForCadence(thirdParty).hasCadencePreset, false);
    const rThird = inspectCadencePresetUpdate(thirdParty);
    assert.equal(rThird.isOutdated, false, 'Must NEVER fire in Full Standby Mode on non-Cadence presets');

    // Cadence v0.2 without regex -> outdated (both)
    const v02NoRegex = makeCadencePreset({ name: 'Cadence v0.2', withRegex: false });
    const rV02 = inspectCadencePresetUpdate(v02NoRegex);
    assert.equal(rV02.isOutdated, true);
    assert.equal(rV02.outdatedReason, 'both');
    assert.equal(rV02.hasHudDisplayRegex, false);
    assert.equal(rV02.currentPresetVersion, '0.2');
    assert.ok(rV02.outdatedKey.includes('Cadence v0.5'));

    // Cadence v0.2 WITH all v0.5 regexes manually copied -> still outdated (older_version)
    const v02WithRegex = makeCadencePreset({ name: 'Cadence v0.2', withRegex: true });
    const rV02Re = inspectCadencePresetUpdate(v02WithRegex);
    assert.equal(rV02Re.isOutdated, true);
    assert.equal(rV02Re.outdatedReason, 'older_version');
    assert.equal(rV02Re.hasHudDisplayRegex, true);

    // Renamed Cadence preset (no version in name) missing regex -> outdated (missing_hud_regex)
    const renamedOld = makeCadencePreset({ name: 'My Thai RP Setup', withRegex: false });
    const rRenamed = inspectCadencePresetUpdate(renamedOld);
    assert.equal(rRenamed.isOutdated, true);
    assert.equal(rRenamed.outdatedReason, 'missing_hud_regex');
    assert.equal(rRenamed.hasHudDisplayRegex, false);

    // Cadence v0.5 with all regexes -> up to date
    const v05 = makeCadencePreset({ name: 'Cadence v0.5', withRegex: true });
    const rV05 = inspectCadencePresetUpdate(v05);
    assert.equal(rV05.isOutdated, false);
    assert.equal(rV05.hasHudDisplayRegex, true);
    assert.equal(rV05.hasAllRequiredRegexes, true);
    assert.equal(rV05.outdatedReason, '');
    assert.equal(rV05.outdatedKey, '');

    // Cadence v0.5 with regex present but manually disabled -> do NOT nag to re-import
    const v05Disabled = makeCadencePreset({ name: 'Cadence v0.5', withRegex: true, disabled: true });
    assert.equal(inspectCadencePresetUpdate(v05Disabled).isOutdated, false);

    // Future Cadence v0.6 with regex -> up to date
    const v06 = makeCadencePreset({ name: 'Cadence v0.6', withRegex: true });
    assert.equal(inspectCadencePresetUpdate(v06).isOutdated, false);

    // Dedupe stability: same outdated preset yields identical outdatedKey
    assert.equal(
        inspectCadencePresetUpdate(makeCadencePreset({ name: 'Cadence v0.2', withRegex: false })).outdatedKey,
        rV02.outdatedKey,
    );
});

test('v0.5.13 ensureChatSurfaceParticipant runs at most once even when activate() and init() both execute', () => {
    const indexSrc = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const readmeSrc = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const agentsSrc = fs.readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');

    // Guard check in source
    const fnMatch = indexSrc.match(/function ensureChatSurfaceParticipant\(\)\s*\{[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'ensureChatSurfaceParticipant must exist in index.js');
    assert.match(fnMatch[0], /if\s*\(\s*chatSurfaceState\.reason\s*!==\s*'uninitialized'\s*\)\s*return\s+chatSurfaceState;/);

    // Simulate activate() followed by init() calling the exact guarded function body
    let registerCalls = 0;
    let diagCalls = 0;
    let chatSurfaceState = {
        registered: false,
        reason: 'uninitialized',
        managedOwnershipRequired: false,
        dispose: null,
        error: null,
    };
    const simulateEnsure = () => {
        if (chatSurfaceState.reason !== 'uninitialized') return chatSurfaceState;
        registerCalls++;
        diagCalls++;
        chatSurfaceState = {
            registered: false,
            reason: 'register_failed',
            managedOwnershipRequired: true,
            dispose: null,
            error: new Error('late registration rejected'),
        };
        return chatSurfaceState;
    };
    simulateEnsure(); // activate()
    simulateEnsure(); // init()
    assert.equal(registerCalls, 1, 'registerParticipant must be attempted at most once');
    assert.equal(diagCalls, 1, 'failure diagnostic must be logged at most once');

    // Streaming zero-flash mask preserved in index.js (non-destructive)
    assert.match(indexSrc, /HUD_STREAM_MASK_RE/);
    assert.match(indexSrc, /STREAM_TOKEN_RECEIVED/);
    assert.match(indexSrc, /maskVisibleChatMessages\(\{\s*streaming:\s*true,\s*onlyLast:\s*true\s*\}\)/);
    assert.doesNotMatch(indexSrc, /addEventListener\('scroll',/);
    assert.doesNotMatch(indexSrc, /maskedElementSigs/);
    assert.doesNotMatch(indexSrc, /shouldAttachVirtualizedScrollFallback/);

    // Outdated preset toast dedupe & standby guard
    assert.match(indexSrc, /function checkPresetUpdate\(/);
    assert.match(indexSrc, /if\s*\(!status\s*\|\|\s*!status\.known\s*\|\|\s*!status\.hasCadencePreset\s*\|\|\s*!status\.isOutdated\)/);
    assert.match(indexSrc, /presetUpdateToastKey === key/);
    assert.match(indexSrc, /openSettingsToPresetExport/);

    // UI stale line & jump-to-export helper
    assert.match(uiSrc, /id="cad_preset_stale_line"/);
    assert.match(uiSrc, /cad-version-stale/);
    assert.match(uiSrc, /export function openSettingsToPresetExport\(\)/);

    // Docs updated to v0.5 + strengthened preset versioning rule
    assert.ok(readmeSrc.includes('Cadence v0.5.json'));
    assert.ok(readmeSrc.includes(HUD_DISPLAY_REGEX_ID));
    assert.doesNotMatch(readmeSrc, /Cadence v0\.2/);
    assert.match(agentsSrc, /re-import the preset/);
    assert.match(agentsSrc, /outdated-preset detector\/reminder toast/);

    // Version parity
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});
