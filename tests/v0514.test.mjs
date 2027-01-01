import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    VERSION,
    DEFAULTS,
    sanitizeSettings,
    sanitizeHudCustom,
    resolveEffectiveConfig,
    resolveEffectiveHud,
    composeZoneA,
    applyCadenceToPromptMessages,
    inspectActivePresetForCadence,
    inspectCadencePresetUpdate,
} from '../lib.js';
import {
    SCENE_CUE_PROMPT,
    UNIVERSAL_PRESET_NAME,
    UNIVERSAL_PRESET_FILENAME,
    PROVIDER_SAMPLING,
    MODEL_FAMILIES,
    FX1_HIDE_DISPLAY_REGEX_ID,
    FX1_STRIP_PROMPT_REGEX_ID,
    HUD_DISPLAY_REGEX_ID,
    CUE_HIDE_DISPLAY_REGEX_ID,
    CUE_STRIP_PROMPT_REGEX_ID,
    SCENE_CUE_USER_DISPLAY_REGEX_ID,
    PRESET_REGEX_SCRIPTS,
    REQUIRED_PRESET_REGEX_IDS,
    buildProviderPreset,
} from '../prompts.js';
import {
    DEFAULT_HUD_ORDER,
    sanitizeHudOrder,
    bundleToModuleFlags,
    moduleFlagsToBundle,
    resolveHudSchema,
    buildHudZoneAInstruction,
    formatCurrentSceneState,
    parseSceneCuesFromText,
    extractLatestSceneCues,
    formatSceneCueInputText,
    computeSmartCueTextareaValue,
    maskHudTextForDisplay,
    extractHudMaskLines,
    stripHudFromPromptMessages,
} from '../hud.js';

function parseSlashRegex(str) {
    const m = String(str).match(/^\/([\s\S]+)\/([gimsuy]*)$/);
    assert.ok(m, `Expected /pattern/flags regex string, got: ${str}`);
    return new RegExp(m[1], m[2]);
}

test('v0.5.14 Scene Cue parser handles valid 2A+1W, fenced/escaped, missing Subtext/Wildcard, extra pipes, streaming unclosed, and absent tags', () => {
    // 1. Valid 2A + 1W
    const valid = `เธอวางแก้วชาลงบนโต๊ะอย่างใจเย็น
<hud>
loc: ห้องรับแขก
</hud>
<cad_cue>
A|เลื่อนถ้วยชาที่ยังไม่แตะไปตรงหน้าเขาแทนคำตอบ|ปล่อยให้ความเงียบกดดันให้เขาเปิดปากก่อน
A|ทวนคำพูดที่ขัดแย้งกันเมื่อครู่ด้วยน้ำเสียงเรียบ|ดึงจังหวะเกมกลับมา เสี่ยงทำให้เขาตั้งการ์ด
W|น้ำแข็งในแก้วละลายจนหยดน้ำไหลล้นขอบโต๊ะ|เปิดช่องเปลี่ยนบรรยากาศโดยไม่ฝืนจังหวะ
</cad_cue>`;
    const parsed = parseSceneCuesFromText(valid);
    assert.equal(parsed.hasTag, true);
    assert.equal(parsed.closed, true);
    assert.equal(parsed.count, 3);
    assert.equal(parsed.actions.length, 2);
    assert.equal(parsed.actions[0].move, 'เลื่อนถ้วยชาที่ยังไม่แตะไปตรงหน้าเขาแทนคำตอบ');
    assert.equal(parsed.actions[0].subtext, 'ปล่อยให้ความเงียบกดดันให้เขาเปิดปากก่อน');
    assert.equal(parsed.wildcard?.type, 'W');
    assert.equal(parsed.wildcard?.move, 'น้ำแข็งในแก้วละลายจนหยดน้ำไหลล้นขอบโต๊ะ');
    assert.equal(parsed.wildcard?.subtext, 'เปิดช่องเปลี่ยนบรรยากาศโดยไม่ฝืนจังหวะ');

    // 2. Fenced and HTML-escaped block + accidental extra pipes
    const fencedEscaped = `บทสนทนายังไม่จบ\n\`\`\`xml\n&lt;cad_cue&gt;\nA|มองสบตานิ่งๆ|กดดัน | ให้เขาพูดความจริง | โดยไม่หลบสายตา\nW|เสียงรองเท้าส้นสูงดังใกล้เข้ามาจากโถงทางเดิน|แรงกดดันจากบุคคลที่สาม\n&lt;/cad_cue&gt;\n\`\`\``;
    const p2 = parseSceneCuesFromText(fencedEscaped);
    assert.equal(p2.closed, true);
    assert.equal(p2.actions.length, 1);
    assert.equal(p2.actions[0].move, 'มองสบตานิ่งๆ');
    assert.equal(p2.actions[0].subtext, 'กดดัน ให้เขาพูดความจริง โดยไม่หลบสายตา');
    assert.equal(p2.wildcard?.move, 'เสียงรองเท้าส้นสูงดังใกล้เข้ามาจากโถงทางเดิน');

    // 3. Missing Subtext (A|Move) and missing Wildcard
    const partialFields = '<cad_cue>\nA|ถอยหลังครึ่งก้าวแล้วเงียบ\nA|หยิบซองจดหมายขึ้นมาวางกลางโต๊ะ|\n</cad_cue>';
    const p3 = parseSceneCuesFromText(partialFields);
    assert.equal(p3.actions.length, 2);
    assert.equal(p3.actions[0].subtext, '');
    assert.equal(p3.actions[1].subtext, '');
    assert.equal(p3.wildcard, null);
    assert.equal(p3.count, 2);

    // 4. Unclosed during streaming (requireClosed: true -> 0 items; requireClosed: false -> parsed)
    const streamingPartial = 'เขายิ้มมุมปาก\n<cad_cue>\nA|ถามกลับสั้นๆ|ทดสอบท่าที';
    const pStreamWait = parseSceneCuesFromText(streamingPartial, { requireClosed: true });
    assert.equal(pStreamWait.hasTag, true);
    assert.equal(pStreamWait.closed, false);
    assert.equal(pStreamWait.count, 0);
    const pStreamDone = parseSceneCuesFromText(streamingPartial, { requireClosed: false });
    assert.equal(pStreamDone.count, 1);

    // 5. Absent tag or inside <think> only -> 0 items
    assert.equal(parseSceneCuesFromText('ไม่มีแท็กใดๆ ในข้อความนี้').count, 0);
    assert.equal(parseSceneCuesFromText('<think><cad_cue>\nA|draft|sub\n</cad_cue></think>เนื้อเรื่องปกติ').count, 0);

    // 6. Latest-turn-only: never folds historical cues
    const chatOldCue = [
        { is_user: false, mes: 'รอบก่อน\n<cad_cue>\nA|ของเก่า|ไม่ควรโผล่\n</cad_cue>' },
        { is_user: true, mes: 'ตอบกลับ' },
        { is_user: false, mes: 'ข้อความล่าสุดไม่มีแท็ก cue' },
    ];
    const latestNone = extractLatestSceneCues(chatOldCue);
    assert.equal(latestNone.count, 0);
    assert.equal(latestNone.messageIndex, 2);
});

test('v0.5.14 smart #send_textarea insert/replace/append preserves user drafts and formats Action vs Wildcard', () => {
    const actionA1 = { type: 'A', move: 'วางแก้วชาลงช้าๆ', subtext: 'ซ่อนความกังวล' };
    const actionA2 = { type: 'A', move: 'จ้องตาแล้วถามซ้ำ', subtext: 'คุมจังหวะ' };
    const wildcard = { type: 'W', move: 'เสียงนาฬิกาแขวนตีบอกเที่ยงคืน', subtext: 'ตัดจังหวะเงียบ' };

    assert.equal(formatSceneCueInputText(actionA1), 'วางแก้วชาลงช้าๆ ');
    assert.equal(formatSceneCueInputText(wildcard), '[Scene Cue: เสียงนาฬิกาแขวนตีบอกเที่ยงคืน]\n');

    // 1. Empty textarea -> insert directly (omits Subtext for Action)
    const r1 = computeSmartCueTextareaValue({ currentValue: '', lastInserted: '', cue: actionA1 });
    assert.equal(r1.mode, 'insert');
    assert.equal(r1.value, 'วางแก้วชาลงช้าๆ ');
    assert.ok(!r1.value.includes('ซ่อนความกังวล'));

    // 2. Unedited previous cue -> swap/replace cleanly without duplicating
    const r2 = computeSmartCueTextareaValue({ currentValue: r1.value, lastInserted: r1.inserted, cue: actionA2 });
    assert.equal(r2.mode, 'replace');
    assert.equal(r2.value, 'จ้องตาแล้วถามซ้ำ ');

    // Swap Action -> Wildcard cleanly
    const r3 = computeSmartCueTextareaValue({ currentValue: r2.value, lastInserted: r2.inserted, cue: wildcard });
    assert.equal(r3.mode, 'replace');
    assert.equal(r3.value, '[Scene Cue: เสียงนาฬิกาแขวนตีบอกเที่ยงคืน]\n');

    // 3. User-typed text -> append on new line without overwriting
    const r4 = computeSmartCueTextareaValue({
        currentValue: 'ฉันเอนหลังพิงพนักเก้าอี้',
        lastInserted: r1.inserted,
        cue: wildcard,
    });
    assert.equal(r4.mode, 'append');
    assert.equal(r4.value, 'ฉันเอนหลังพิงพนักเก้าอี้\n[Scene Cue: เสียงนาฬิกาแขวนตีบอกเที่ยงคืน]\n');

    // User already ended draft with newline -> no double blank line
    const r5 = computeSmartCueTextareaValue({
        currentValue: 'ร่างข้อความ\n',
        lastInserted: '',
        cue: actionA1,
    });
    assert.equal(r5.mode, 'append');
    assert.equal(r5.value, 'ร่างข้อความ\nวางแก้วชาลงช้าๆ ');
});

test('v0.5.14 Cadence v0.5.json and buildProviderPreset() embed all 6 Preset Regex scripts with exact parity and safe behavior', () => {
    assert.equal(UNIVERSAL_PRESET_NAME, 'Cadence v0.5');
    assert.equal(UNIVERSAL_PRESET_FILENAME, 'Cadence v0.5.json');
    assert.equal(PROVIDER_SAMPLING.core.label, 'Cadence v0.5 (Universal)');
    assert.equal(fs.existsSync(new URL('../presets/Cadence v0.3.json', import.meta.url)), false);
    assert.equal(fs.existsSync(new URL('../presets/Cadence v0.4.json', import.meta.url)), false);

    const presetFile = JSON.parse(fs.readFileSync(new URL('../presets/Cadence v0.5.json', import.meta.url), 'utf8'));
    const fileScripts = presetFile?.extensions?.regex_scripts;
    assert.ok(Array.isArray(fileScripts) && fileScripts.length === 6);
    assert.deepEqual(
        fileScripts.map(s => s.id),
        [
            FX1_HIDE_DISPLAY_REGEX_ID,
            FX1_STRIP_PROMPT_REGEX_ID,
            HUD_DISPLAY_REGEX_ID,
            CUE_HIDE_DISPLAY_REGEX_ID,
            CUE_STRIP_PROMPT_REGEX_ID,
            SCENE_CUE_USER_DISPLAY_REGEX_ID,
        ],
    );
    assert.deepEqual(REQUIRED_PRESET_REGEX_IDS, fileScripts.map(s => s.id));

    for (const s of fileScripts) {
        assert.equal(s.runOnEdit, false, `${s.id} must keep runOnEdit: false`);
    }

    for (const family of ['core', ...MODEL_FAMILIES]) {
        const built = buildProviderPreset(family);
        assert.deepEqual(built.extensions.regex_scripts, fileScripts, `${family} preset regex_scripts must match Cadence v0.5.json`);
    }

    // Verify Display-Only <cad_cue> hide regex
    const hideCueScript = fileScripts.find(s => s.id === CUE_HIDE_DISPLAY_REGEX_ID);
    const hideCueRe = parseSlashRegex(hideCueScript.findRegex);
    assert.equal(
        'เธอยิ้มบางๆ\n<cad_cue>\nA|ก้าวถอย|ดูเชิง\nW|ไฟดับ|พลิกฉาก\n</cad_cue>'.replace(hideCueRe, ''),
        'เธอยิ้มบางๆ',
    );
    assert.equal(
        'เสียงฝนตก\n```xml\n<cad_cue>\nA|เงียบ|รอฟัง\n</cad_cue>\n```'.replace(hideCueRe, ''),
        'เสียงฝนตก',
    );
    assert.equal(
        'ข้อความ&lt;cad_cue&gt;\nA|เดินออก|ตัดบท\n&lt;/cad_cue&gt;ต่อ'.replace(hideCueRe, ''),
        'ข้อความต่อ',
    );
    assert.equal(
        'ประโยคไทยปกติ\n<cad_cue>\nA|ยังไม่ปิดแท็ก|สตรีมค้าง'.replace(hideCueRe, ''),
        'ประโยคไทยปกติ',
    );

    // Verify Prompt-Only <cad_cue> strip regex removes <cad_cue> and preserves [Scene Cue: ...]
    const stripCueScript = fileScripts.find(s => s.id === CUE_STRIP_PROMPT_REGEX_ID);
    const stripCueRe = parseSlashRegex(stripCueScript.findRegex);
    const histSample = '[Scene Cue: น้ำแข็งละลายจนล้นแก้ว]\nเธอมองแก้วน้ำ\n<cad_cue>\nA|เงียบ|คุมเกม\n</cad_cue>';
    assert.equal(histSample.replace(stripCueRe, ''), '[Scene Cue: น้ำแข็งละลายจนล้นแก้ว]\nเธอมองแก้วน้ำ');

    // Verify User Display [Scene Cue: ...] regex preserves trailing newline so Markdown on the next line renders cleanly
    const userCueScript = fileScripts.find(s => s.id === SCENE_CUE_USER_DISPLAY_REGEX_ID);
    const userCueRe = parseSlashRegex(userCueScript.findRegex);
    const userMsg = '[Scene Cue: น้ำแข็งละลายจนล้นแก้ว]\n*ฉันเหลือบมองโต๊ะ*';
    const userRendered = userMsg.replace(userCueRe, userCueScript.replaceString);
    assert.equal(
        userRendered,
        '<div class="cad-scene-cue"><i class="fa-solid fa-shuffle" aria-hidden="true"></i><span>น้ำแข็งละลายจนล้นแก้ว</span></div>\n*ฉันเหลือบมองโต๊ะ*',
    );
});

test('v0.5.14 Cache-Safe Zone B strip and live streaming zero-flash mask handle <cad_cue> while preserving [Scene Cue: ...]', () => {
    // Cache-Safe Zone B Strip
    const messages = [
        { role: 'user', content: '[Scene Cue: เสียงเคาะประตู]\nฉันหันไปมอง' },
        { role: 'assistant', content: 'เขายิ้ม\n<hud>\nloc: ห้องโถง\n</hud>\n<cad_cue>\nA|ถามตรงๆ|กดดัน\nW|ไฟกระพริบ|เปลี่ยนฉาก\n</cad_cue>' },
    ];
    const res = stripHudFromPromptMessages(messages);
    assert.equal(res.strippedCount, 1);
    assert.equal(messages[0].content, '[Scene Cue: เสียงเคาะประตู]\nฉันหันไปมอง', 'User [Scene Cue: ...] must remain intact');
    assert.equal(messages[1].content, 'เขายิ้ม');

    // Live streaming partial <cad_cue tags at EOF
    for (const partial of ['<c', '<ca', '<cad', '<cad_', '<cad_c', '<cad_cu', '<cad_cue', '<cad_cue>\nA|ก้าวไปข้างหน้า']) {
        assert.equal(
            maskHudTextForDisplay(`เธอมองออกไปนอกหน้าต่าง\n${partial}`, { streaming: true }),
            'เธอมองออกไปนอกหน้าต่าง',
            `streaming mask failed for partial: ${partial}`,
        );
    }

    // Raw-guided DOMPurify line extractor covers <cad_cue> lines without leaking single-char A / W
    const lines = extractHudMaskLines('เนื้อเรื่อง\n<cad_cue>\nA|ถอยหลัง|ตั้งหลัก\nW|ลมแรง|พลิกฉาก\n</cad_cue>');
    assert.ok(Array.isArray(lines) && lines.includes('A|ถอยหลัง|ตั้งหลัก') && lines.includes('W|ลมแรง|พลิกฉาก'));
    assert.ok(!lines.includes('A') && !lines.includes('W'), 'Must never leak single-char A/W into rawHudLines');
});

test('v0.5.14 Scene Cue prompt gate honors its toggle, HUD Auto-Yield, and Full Standby Mode', () => {
    assert.ok(!SCENE_CUE_PROMPT.includes('—'), 'SCENE_CUE_PROMPT must contain zero U+2014 em-dashes');
    assert.equal(DEFAULT_HUD_ORDER[DEFAULT_HUD_ORDER.length - 1], 'cad_cue');

    const resolved = resolveEffectiveConfig({ global: DEFAULTS.global, modelName: 'gemini-3.6-pro' });

    // Disabled by default (bundle: off, scene, romance, rpg)
    for (const bundle of ['off', 'scene', 'romance', 'rpg']) {
        const schema = resolveHudSchema({ bundle });
        assert.equal(schema.cueEnabled, false);
        const zoneA = composeZoneA(resolved, { hudSchema: schema });
        assert.ok(!zoneA.includes('[Scene Cue Options]'), `Zone A must not inject Scene Cue for bundle=${bundle}`);
    }

    // Enabled alone (cad_cue only, no <hud> keys) -> injects [Scene Cue Options] without <hud> block
    const cueOnlySchema = resolveHudSchema({
        bundle: 'custom',
        customModules: { scene: false, vibe: false, rpg: false, custom: false, cad_cue: true },
    });
    assert.equal(cueOnlySchema.enabled, true);
    assert.equal(cueOnlySchema.cueEnabled, true);
    assert.deepEqual(cueOnlySchema.keys, []);
    assert.equal(buildHudZoneAInstruction(cueOnlySchema), '');
    assert.equal(formatCurrentSceneState({ hasData: false }, cueOnlySchema), '');
    const zoneACueOnly = composeZoneA(resolved, { hudSchema: cueOnlySchema });
    assert.ok(zoneACueOnly.includes('[Scene Cue Options]'));
    assert.ok(!zoneACueOnly.includes('# Scene State Block (<hud>)'));

    // Auto-Yield on a built-in bot engine suppresses status HUD while honoring the Scene Cue toggle.
    for (const cueEnabled of [true, false]) {
        const { autoYielded, schema } = resolveEffectiveHud({
            settings: { hudCustom: { modules: { scene: true, cad_cue: cueEnabled } } },
            resolved: { effective: { hudBundle: 'custom' } },
            builtinEngine: { detected: true, reason: 'TavernHelper / MVU' },
        });
        assert.equal(autoYielded, true);
        assert.equal(schema.enabled, cueEnabled);
        assert.equal(schema.cueEnabled, cueEnabled);
        assert.deepEqual(schema.keys, []);
        assert.equal(buildHudZoneAInstruction(schema), '');
        assert.equal(formatCurrentSceneState({ hasData: true }, schema), '');
        const zoneA = composeZoneA(resolved, { hudSchema: schema });
        assert.ok(!zoneA.includes('<hud>'));
        assert.equal(zoneA.includes('[Scene Cue Options]'), cueEnabled);
    }

    // Full Standby Mode (non-Cadence preset without sentinels) -> applyCadenceToPromptMessages yields untouched
    const nonCadenceMsgs = [{ role: 'system', content: 'Third-party RP system prompt' }];
    const standbyRes = applyCadenceToPromptMessages(nonCadenceMsgs, { zoneA: zoneACueOnly, zoneC: '' });
    assert.equal(standbyRes.yielded, true);
    assert.ok(!nonCadenceMsgs[0].content.includes('[Scene Cue Options]'));

    // moduleFlagsToBundle & bundleToModuleFlags round-trip with cad_cue
    assert.equal(moduleFlagsToBundle({ scene: true, vibe: false, rpg: false, custom: false, cad_cue: true }), 'custom');
    assert.equal(
        bundleToModuleFlags('custom', { modules: { scene: true, cad_cue: true }, fields: [] }).cad_cue,
        true,
    );
});

test('v0.5.14 outdated-preset detector flags Cadence v0.3 / v0.4 / missing cue or fx regexes and clears on Cadence v0.5', () => {
    const hudOnlyScript = buildProviderPreset('core').extensions.regex_scripts.find(s => s.id === HUD_DISPLAY_REGEX_ID);
    const v03Preset = buildProviderPreset('core');
    v03Preset.preset_settings_openai = 'Cadence v0.3';
    // Simulate v0.3 having only cadence-hide-hud-display
    v03Preset.extensions.regex_scripts = [hudOnlyScript];

    const rV03 = inspectCadencePresetUpdate(v03Preset);
    assert.equal(rV03.isOutdated, true);
    assert.equal(rV03.hasHudDisplayRegex, true);
    assert.equal(rV03.hasAllRequiredRegexes, false);
    assert.equal(rV03.missingRegexIds.length, 5);
    assert.equal(rV03.outdatedReason, 'both');
    assert.ok(rV03.outdatedKey.includes('Cadence v0.5'));

    // Renamed v0.3 preset missing cue + fx regexes -> outdated (missing_cue_regex)
    const renamedV03 = buildProviderPreset('core');
    renamedV03.preset_settings_openai = 'My Renamed Preset';
    renamedV03.extensions.regex_scripts = [hudOnlyScript];
    const rRenamedV03 = inspectCadencePresetUpdate(renamedV03);
    assert.equal(rRenamedV03.isOutdated, true);
    assert.equal(rRenamedV03.outdatedReason, 'missing_cue_regex');

    // Non-Cadence preset -> never flagged
    const nonCadence = {
        preset_settings_openai: 'Cadence v0.3',
        prompts: [{ identifier: 'main', content: 'Other preset' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    };
    assert.equal(inspectActivePresetForCadence(nonCadence).hasCadencePreset, false);
    assert.equal(inspectCadencePresetUpdate(nonCadence).isOutdated, false);

    // Cadence v0.4 (missing the 2 fx1 scripts) -> outdated
    const v04 = buildProviderPreset('core');
    v04.preset_settings_openai = 'Cadence v0.4';
    v04.extensions.regex_scripts = v04.extensions.regex_scripts.filter(
        s => s.id !== FX1_HIDE_DISPLAY_REGEX_ID && s.id !== FX1_STRIP_PROMPT_REGEX_ID,
    );
    const rV04 = inspectCadencePresetUpdate(v04);
    assert.equal(rV04.isOutdated, true);
    assert.equal(rV04.hasAllRequiredRegexes, false);
    assert.deepEqual(rV04.missingRegexIds, [FX1_HIDE_DISPLAY_REGEX_ID, FX1_STRIP_PROMPT_REGEX_ID]);

    // Cadence v0.5 -> clean
    const v05 = buildProviderPreset('core');
    v05.preset_settings_openai = 'Cadence v0.5';
    const rV05 = inspectCadencePresetUpdate(v05);
    assert.equal(rV05.isOutdated, false);
    assert.equal(rV05.hasAllRequiredRegexes, true);
    assert.deepEqual(rV05.missingRegexIds, []);
});

test('v0.5.14 settings defaults, UI/CSS mobile & One Visual System guardrails, and version parity', () => {
    const clean = sanitizeSettings({});
    assert.equal(clean.cueDefaultExpanded, false, 'Scene Cue must be collapsed by default (anti-spoiler)');
    assert.equal(clean.cueTapMode, 'insert', 'Scene Cue tap behavior must default to insert');
    assert.equal(sanitizeSettings({ cueDefaultExpanded: true, cueTapMode: 'send' }).cueTapMode, 'send');
    assert.equal(sanitizeSettings({ cueTapMode: 'invalid' }).cueTapMode, 'insert');

    const indexSrc = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const uiSrc = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const cssSrc = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');

    // index.js dispatches input event after modifying #send_textarea
    assert.match(indexSrc, /new Event\('input',\s*\{\s*bubbles:\s*true\s*\}\)/);
    assert.match(indexSrc, /applySceneCueToInput/);

    // ui.js uses click-only activation for cue cards & passive touchstart for iOS WebKit :active
    assert.match(uiSrc, /cad-cue-toggle/);
    assert.match(uiSrc, /cad-cue-action/);
    assert.match(uiSrc, /cad-cue-wildcard/);
    assert.match(uiSrc, /fa-solid fa-compass/);
    assert.match(uiSrc, /fa-solid fa-pen-to-square/);
    assert.match(uiSrc, /fa-solid fa-shuffle/);
    assert.match(uiSrc, /addEventListener\('touchstart',\s*\(\)\s*=>\s*\{\},\s*\{\s*passive:\s*true\s*\}\)/);

    // style.css mobile single-column, unclipped wrapping, active feedback, user message styling, and all 4 crafted themes + reduced-motion
    assert.match(cssSrc, /\.cad-scene-cue\s*\{[\s\S]*?overflow-wrap:\s*break-word;[\s\S]*?min-width:\s*0;/);
    assert.match(cssSrc, /\.cad-cue-card:active\s*\{\s*transform:\s*scale\(0\.97\);/);
    assert.match(cssSrc, /\.cad-cue-move\s*\{[^}]*overflow-wrap:\s*anywhere;/);
    assert.match(cssSrc, /\.cad-cue-sub\s*\{[^}]*overflow-wrap:\s*anywhere;/);
    for (const theme of ['oriental', 'romcom', 'fantasy', 'gothic']) {
        assert.ok(cssSrc.includes(`[data-hud-theme="${theme}"] .cad-cue-wildcard`), `style.css must adapt cad-cue for ${theme} theme`);
    }
    assert.match(cssSrc, /body\.reduced-motion/);
    assert.match(cssSrc, /prefers-reduced-motion:\s*reduce/);

    // Version parity
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
});

test('v0.5.15 sanitizeHudCustom preserves cad_cue and flows into resolveEffectiveHud and composeZoneA', () => {
    const enabled = sanitizeHudCustom({
        modules: { scene: true, vibe: true, rpg: true, custom: false, cad_cue: true },
    });
    assert.equal(enabled.modules.cad_cue, true);

    const legacy = sanitizeHudCustom({
        modules: { scene: true },
    });
    assert.equal(legacy.modules.cad_cue, false);

    const resolved = resolveEffectiveConfig({ global: DEFAULTS.global, modelName: 'gemini-3.6-pro' });
    const hud = resolveEffectiveHud({
        settings: { hudCustom: enabled },
        resolved: { effective: { hudBundle: 'custom', hudTheme: 'clean' }, sources: { hudTheme: 'global' } },
        builtinEngine: { detected: false },
    });
    assert.equal(hud.autoYielded, false);
    assert.equal(hud.schema.cueEnabled, true);
    assert.ok(hud.schema.modules.includes('cad_cue'));

    const zoneA = composeZoneA(resolved, { hudSchema: hud.schema });
    assert.ok(zoneA.includes('[Scene Cue Options]'));
});
