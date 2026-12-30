import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
    VERSION, exportConfigBundle, importConfigBundle, sanitizeGreetingBackups, sanitizeBotEntry,
    sanitizeChatMeta, sanitizeSettings, resolveEffectiveConfig, resolveWorldData,
} from '../lib.js';
import { hashGreetingText } from '../greeting-translator.js';
import { buildScanPacket } from '../preflight.js';
import { initUI, openOverlay, closeOverlay, refreshUI } from '../ui.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const thai = 'ยินดีต้อนรับ {{user}} นี่คือ {{char}} {{roll:1d6}}';
const raw = 'Welcome {{user}}, this is {{char}} {{roll:1d6}}';
const alt = 'Come in, {{user}}';
const substitute = (text, persona) => text.replaceAll('{{user}}', persona)
    .replaceAll('{{char}}', 'Guard').replaceAll('{{roll:1d6}}', '4');

function backup(original, translated = thai) {
    return { original, translated, appliedHash: hashGreetingText(translated), profileLabel: 'Test', translatedAt: 1 };
}

test('translated backups are optional, sanitized, and excluded from settings bundles', () => {
    const current = backup(raw);
    const { translated, ...legacy } = current;
    const greetingBackups = { 0: current, 1: legacy, 2: { ...legacy, translated: true } };
    assert.deepEqual(sanitizeGreetingBackups(greetingBackups), { 0: current, 1: legacy, 2: legacy });
    const settings = { global: {}, greetingBackups, bots: { guard: { greetingBackups } } };
    for (const result of [exportConfigBundle(settings), importConfigBundle(settings)]) {
        assert.doesNotMatch(JSON.stringify(result), /greetingBackups/);
    }
});

async function greetingSession(t, { swipeId = 0, useHostSubstitution = true } = {}) {
    let persona = 'June';
    const char = { name: 'Guard', avatar: 'guard.png', data: { first_mes: raw, alternate_greetings: [alt] } };
    const texts = [substitute(raw, persona), substitute(alt, persona)];
    const message = { mes: texts[swipeId], swipes: texts, swipe_id: swipeId };
    const requests = [];
    const saves = [];
    const renders = [];
    let substitutions = 0;
    let overlayChecks = 0;
    globalThis.document = {
        getElementById(id) {
            if (id === 'cad_overlay') overlayChecks++;
            return null;
        },
    };
    globalThis.jQuery = () => {};
    const context = {
        characterId: 0, characters: [char], chat: [message],
        chatMetadata: { cadence: sanitizeChatMeta({}) },
        extensionSettings: { cadence: { translateProfile: 'test' } },
        getCurrentChatId: () => 'chat',
        get name1() { return persona; },
        name2: 'Guard',
        substituteParams: useHostSubstitution ? text => { substitutions++; return substitute(text, persona); } : undefined,
        saveChat: () => saves.push(structuredClone(context.chat)),
        updateMessageBlock: (id, msg) => renders.push([id, msg.mes]),
        ConnectionManagerRequestService: {
            getSupportedProfiles: () => [{ id: 'test', name: 'Test' }],
            sendRequest: async (_profile, messages) => { requests.push(messages[1].content); return { content: thai }; },
        },
    };
    globalThis.SillyTavern = { getContext: () => context };
    t.after(() => {
        delete globalThis.document;
        delete globalThis.jQuery;
        delete globalThis.SillyTavern;
    });
    const runtime = await import('../index.js');
    return {
        ...runtime, context, requests, saves, renders,
        substitutions: () => substitutions, overlayChecks: () => overlayChecks,
        switchPersona(next) {
            persona = next;
            const swipes = [substitute(raw, persona), substitute(alt, persona)];
            context.chat[0] = { ...context.chat[0], mes: swipes[swipeId], swipes };
            return context.chat[0];
        },
    };
}

test('an unmodified main or alternate greeting uses the raw template and saves preview macros verbatim', async t => {
    for (const swipeId of [0, 1]) {
        await t.test('swipe ' + swipeId, async sub => {
            const session = await greetingSession(sub, { swipeId, useHostSubstitution: swipeId === 0 });
            const active = session.getActiveGreeting();
            const preview = await session.runGreetingTranslation(active);
            const source = swipeId === 0 ? raw : alt;
            assert.equal(preview.sourceText, source);
            assert.deepEqual(session.requests, [source]);
            const substitutions = session.substitutions();
            await session.applyGreetingTranslation(active, { ...preview, text: thai });
            assert.equal(session.getActiveGreeting().backup.original, source);
            assert.equal(session.getActiveGreeting().backup.translated, thai);
            assert.equal(session.getActiveGreeting().text, thai);
            assert.equal(session.substitutions(), substitutions, 'saving never invokes the macro engine');

            const message = session.switchPersona('Sam');
            if (swipeId === 0) delete message.swipes;
            await session.reconcileTranslatedGreeting();
            assert.equal(message.mes, thai);
            if (swipeId) assert.equal(message.swipes[swipeId], thai);
            assert.deepEqual(session.renders.at(-1), [0, thai]);

            const retranslation = await session.runGreetingTranslation(session.getActiveGreeting());
            assert.equal(retranslation.sourceText, source);
            assert.deepEqual(session.requests, [source, source]);
            assert.equal(await session.restoreGreetingBackup(session.getActiveGreeting()), true);
            assert.equal(message.mes, source);
            assert.equal(session.getActiveGreeting().backup, null);
        });
    }
});

test('reconciliation saves all reverted swipes once, preserves manual edits, and respects restore and legacy backups', async t => {
    const session = await greetingSession(t, { swipeId: 1 });
    const { context, reconcileTranslatedGreeting, getActiveGreeting, restoreGreetingBackup } = session;
    const meta = context.chatMetadata.cadence;
    meta.greetingBackups = {
        0: { ...backup(raw), appliedHash: '00000000' },
        1: backup(alt, 'เชิญเข้ามา {{user}}'),
        2: backup('Legacy'),
        3: backup('Before edits'),
    };
    delete meta.greetingBackups[2].translated;
    const message = session.switchPersona('Sam');
    message.swipes.push('Legacy', 'Manually edited inactive swipe');
    let saves = 0;
    context.saveChat = async () => {
        saves++;
        await reconcileTranslatedGreeting();
    };
    await reconcileTranslatedGreeting();
    assert.equal(saves, 1);
    assert.deepEqual(message.swipes, [thai, 'เชิญเข้ามา {{user}}', 'Legacy', 'Manually edited inactive swipe']);
    assert.equal(meta.greetingBackups[0].appliedHash, hashGreetingText(thai));
    assert.equal(message.mes, message.swipes[1]);
    assert.equal(message.swipe_id, 1);
    assert.deepEqual(session.renders, [[0, message.mes]]);
    await reconcileTranslatedGreeting();
    assert.equal(saves, 1);

    message.mes = 'Manually edited active greeting';
    message.swipes[0] = raw;
    await reconcileTranslatedGreeting();
    assert.equal(saves, 2);
    assert.equal(message.swipes[0], thai);
    assert.equal(message.mes, 'Manually edited active greeting');
    assert.equal(session.renders.length, 1, 'inactive-only corrections do not refresh message 0');
    assert.equal(await restoreGreetingBackup(getActiveGreeting(), { confirmed: true }), true);
    assert.equal(meta.greetingBackups[1], undefined);
    await reconcileTranslatedGreeting();
    assert.equal(saves, 3);
    assert.equal(message.mes, alt);

    message.swipe_id = 2;
    message.mes = 'Legacy';
    await reconcileTranslatedGreeting();
    assert.equal(saves, 3);
    assert.equal(message.mes, 'Legacy');

    message.swipe_id = 1;
    message.mes = 'A fresh manual greeting';
    const manuallyEdited = await session.runGreetingTranslation(getActiveGreeting());
    assert.equal(manuallyEdited.sourceText, message.mes);
    await session.applyGreetingTranslation(getActiveGreeting(), { text: thai });
    assert.equal(getActiveGreeting().backup.original, 'A fresh manual greeting');
});

test('message updates and renders reconcile greeting 0 and refresh Cadence UI', async t => {
    const session = await greetingSession(t);
    session.context.chatMetadata.cadence.greetingBackups = { 0: backup(raw) };
    const source = read('index.js');
    const hooks = source.match(/const onGreetingMessageChanged = [\s\S]*?(?=        for \(const event of new Set\(\[E\.MESSAGE_SWIPED)/)?.[0];
    assert.ok(hooks);
    const handlers = new Map();
    runInNewContext(hooks, {
        E: { CHARACTER_MESSAGE_RENDERED: 'character-rendered', MESSAGE_UPDATED: 'updated', MESSAGE_RENDERED: 'rendered' },
        eventSource: { on: (event, handler) => handlers.set(event, handler) },
        onGreetingChanged: session.reconcileTranslatedGreeting,
    });

    for (const [event, mesId] of [['updated', 0], ['rendered', '0'], ['character-rendered', undefined], ['rendered', null]]) {
        const handler = handlers.get(event);
        assert.ok(handler, event);
        const message = session.switchPersona('Sam');
        const before = session.overlayChecks();
        await handler(1);
        assert.equal(message.mes, substitute(raw, 'Sam'));
        assert.equal(session.overlayChecks(), before);
        await handler(mesId);
        assert.equal(message.mes, thai);
        assert.deepEqual(session.renders.at(-1), [0, thai]);
        assert.equal(session.overlayChecks(), before + 1);
    }

    assert.match(source, /new Set\(\[E\.MESSAGE_SWIPED, E\.USER_AVATAR_CHANGED, E\.PERSONA_CHANGED, E\.SETTINGS_UPDATED\]\)[\s\S]*?if \(event\) eventSource\.on\(event, onGreetingChanged\)/);
    assert.match(source, /eventSource\.on\(E\.CHAT_CHANGED,[\s\S]*?isGenerating = false;[\s\S]*?return onGreetingChanged\(\)/);
});

const grounding = { theme_tone: 'Court drama', period_era: 'Late medieval', setting: 'Glass palace', logic_boundaries: 'No magic' };
const fabric = { card_kind: 'world', social_strata: 'Merchant princes', culture_naming: 'Given name first', protagonist_hooks: 'Exiled envoy' };
const result = {
    toggles: { hudTheme: 'gothic', courtRegister: 'western' },
    grounding, world_fabric: fabric, speech_matrix: 'Guard: My lord', tags: ['Status'], opposition_status: 'missing',
};
const opposition = { kind: 'person', depth: 'active', zone_a_text: 'A rival envoy', ouroboros_seed_en: 'Forged letter' };

// Bind the real overlay handlers against the controls emitted by each render.
function controls() {
    const elements = new Map();
    return {
        set innerHTML(value) { this.html = value; elements.clear(); },
        get innerHTML() { return this.html || ''; },
        querySelector(selector) {
            if (selector === "[data-cad-greeting-translator]" && this.innerHTML.includes("data-cad-greeting-translator")) return controls();
            const id = selector.match(/^#([\w_]+)( span)?$/)?.[1];
            if (!id || !this.innerHTML.includes('id="' + id + '"')) return null;
            if (!elements.has(selector)) {
                const opening = this.innerHTML.match(new RegExp('<(\\w+) ([^>]*id="' + id + '"[^>]*)>'));
                const listeners = {};
                elements.set(selector, {
                    tagName: opening[1].toUpperCase(),
                    value: this.innerHTML.match(new RegExp('id="' + id + '"[^>]*>([^<]*)</textarea>'))?.[1] || '',
                    getAttribute: key => opening[2].match(new RegExp(key + '="([^"]*)"'))?.[1],
                    addEventListener: (event, callback) => { listeners[event] = callback; },
                    fire(event, values) {
                        Object.assign(this, values);
                        assert.ok(listeners[event], selector + ' has ' + event + ' handler');
                        return listeners[event]({ preventDefault() {}, stopPropagation() {}, target: this });
                    },
                });
            }
            return elements.get(selector);
        },
        querySelectorAll(selector) {
            if (!selector.startsWith('[data-cad-pf-')) return [];
            const attr = selector.slice(1, -1);
            return [...this.innerHTML.matchAll(/<\w+ [^>]*id="([^"]+)"[^>]*>/g)]
                .filter(match => match[0].includes(attr)).map(match => this.querySelector('#' + match[1]));
        },
    };
}

test('Pre-Flight saves before Opposition, reopens unsaved edits, and isolates previews across bots', async t => {
    const body = controls();
    let hidden = true;
    let back;
    const scopeHandlers = new Map();
    const scopeBar = {
        classList: { toggle() {} },
        querySelectorAll() {
            return [...this.innerHTML.matchAll(/data-cad-scope="([^"]+)"/g)].map(([, scope]) => ({
                getAttribute: () => scope,
                addEventListener: (_, callback) => scopeHandlers.set(scope, callback),
            }));
        },
    };
    const overlay = {
        classList: { contains: () => hidden, add: () => { hidden = true; }, remove: () => { hidden = false; } },
        querySelector: selector => ({
            '#cad_ov_body': body,
            '#cad_back_btn': { addEventListener: (_, callback) => { back = callback; }, classList: { toggle() {} } },
            '#cad_scope_bar': scopeBar,
        })[selector] || null,
        querySelectorAll: () => [],
        addEventListener() {}, setAttribute() {}, remove() {},
    };
    let mounted = false;
    globalThis.document = {
        getElementById: id => id === 'cad_overlay' && mounted ? overlay : null,
        createElement: () => overlay,
        body: { appendChild: () => { mounted = true; } },
        addEventListener() {}, removeEventListener() {},
    };
    const toasts = [];
    globalThis.toastr = { success: message => toasts.push(message) };
    t.after(() => { closeOverlay(); delete globalThis.document; delete globalThis.toastr; });

    const settings = sanitizeSettings({ lastTab: 'world' });
    let bot = { key: 'guard', name: 'Guard', char: { name: 'Guard', first_mes: raw } };
    const botEntry = sanitizeBotEntry({});
    const chatMeta = sanitizeChatMeta({});
    let chatReady = true;
    const activity = [];
    let scans = 0;
    let tagSave;
    let pendingOpposition;
    initUI({
        currentBotInfo: () => bot,
        hasChat: () => chatReady,
        getActiveGreeting: () => null,
        getSettings: () => settings,
        getBotEntry: () => botEntry,
        getChatMeta: () => chatMeta,
        getCurrentResolved: () => ({
            s: settings, bot, botEntry, chatMeta, world: resolveWorldData(botEntry, chatReady ? chatMeta : null),
            resolved: resolveEffectiveConfig({ chat: chatMeta.toggles }), beatMode: 'auto',
        }),
        getBotTagNames: () => [],
        saveSettings() {},
        saveChatMeta: () => activity.push('save-chat'),
        applyCardTagChanges: async tags => {
            assert.deepEqual(tags, ['Status']);
            activity.push('save-tags');
            if (tagSave) await tagSave;
        },
        emitPreflightSaved: key => activity.push(key),
        runLocalPreScan: async () => {
            scans++;
            return { packet: buildScanPacket({ char: bot.char }), books: [] };
        },
        runPreflightProfiler: async () => ({ parsed: structuredClone(result), profileLabel: 'Test' }),
        runOppositionGenerator: async ({ targetScope, signal }) => {
            assert.equal(targetScope, 'chat');
            assert.deepEqual(resolveWorldData(botEntry, chatMeta).grounding, grounding);
            activity.push('generate-opposition');
            if (pendingOpposition) await pendingOpposition(signal);
            return { parsed: opposition, profileLabel: 'Test' };
        },
        diagnostics: { noteOpen() {}, noteClose() {}, reportError: (_, error) => { throw error; } },
    });
    const click = id => {
        const control = body.querySelector('#' + id);
        assert.ok(control, 'expected button ' + id);
        return control.fire('click');
    };
    const content = id => body.querySelector('#' + id)?.value;
    const goBack = () => back({ preventDefault() {}, stopPropagation() {} });
    const selectScope = scope => scopeHandlers.get(scope)({ preventDefault() {} });

    openOverlay('world', 'preflight');
    await Promise.resolve();
    await click('cad_pf_run_btn');
    assert.match(body.innerHTML, /บันทึกผลสแกน \(แชทนี้\)/);
    assert.match(body.innerHTML, /บันทึกแล้วสร้างฝ่ายตรงข้าม/);
    goBack();
    assert.match(body.innerHTML, /มีผลสแกน Pre-Flight ที่ยังไม่ได้บันทึก/);
    assert.match(body.innerHTML, /เปิดดู \/ บันทึกผลสแกน/);
    assert.match(body.innerHTML, /บันทึกโลกและฝ่ายตรงข้าม \(แชทนี้\)/);
    await click('cad_pf_reopen_btn');
    assert.equal(scans, 1);
    assert.equal(content('cad_pf_wg_setting'), grounding.setting);

    let finishTags;
    tagSave = new Promise(resolve => { finishTags = resolve; });
    const continueClick = click('cad_pf_goto_opp_btn');
    assert.equal(body.querySelector('#cad_og_run_btn'), null);
    assert.deepEqual(activity, ['save-chat', 'save-tags']);
    finishTags();
    await continueClick;
    assert.deepEqual(activity, ['save-chat', 'save-tags', 'guard']);
    assert.equal(chatMeta.toggles.hudTheme, 'gothic');
    assert.equal(chatMeta.toggles.courtRegister, 'western');
    assert.equal(chatMeta.speechMatrix, result.speech_matrix);
    assert.deepEqual(chatMeta.grounding, grounding);
    assert.deepEqual(chatMeta.worldFabric, fabric);
    assert.match(toasts.at(-1), /Pre-Flight ลงแชทนี้แล้ว/);
    await click('cad_og_run_btn');
    assert.match(body.innerHTML, /บันทึกฝ่ายตรงข้าม \(แชทนี้\)/);
    await click('cad_og_save_btn');
    assert.match(toasts.at(-1), /บันทึกฝ่ายตรงข้ามลงแชทนี้แล้ว/);
    for (const [id, value] of Object.entries({
        cad_wg_tone: grounding.theme_tone, cad_wg_era: grounding.period_era, cad_wg_setting: grounding.setting,
        cad_wg_logic: grounding.logic_boundaries, cad_wf_strata: fabric.social_strata,
        cad_wf_culture: fabric.culture_naming, cad_wf_hooks: fabric.protagonist_hooks,
        cad_speech_matrix: result.speech_matrix, cad_opp_zonea: opposition.zone_a_text,
    })) assert.equal(content(id), value, id);
    assert.match(body.innerHTML, /<option value="world" selected>/);
    assert.doesNotMatch(body.innerHTML, /มีผลสแกน Pre-Flight ที่ยังไม่ได้บันทึก/);

    await click('cad_open_preflight_btn');
    assert.match(body.innerHTML, /สร้างฝ่ายตรงข้ามต่อ/);
    body.querySelector('#cad_pf_wg_setting').fire('input', { value: 'Clock tower' });
    body.querySelector('#cad_pf_pick_toggles').fire('change', { checked: false });
    body.querySelector('#cad_pf_pick_register').fire('change', { checked: false });
    body.querySelector('#cad_pf_pick_tags').fire('change', { checked: false });
    assert.equal(body.querySelector('#cad_pf_goto_opp_btn span').textContent, 'บันทึกแล้วสร้างฝ่ายตรงข้าม');
    goBack();
    assert.ok(body.querySelector('#cad_pf_reopen_btn'));
    await click('cad_pf_reopen_btn');
    assert.equal(content('cad_pf_wg_setting'), 'Clock tower');
    chatMeta.speechMatrix = 'Manual matrix';
    chatMeta.toggles.hudTheme = 'clean';
    const tagCount = activity.filter(item => item === 'save-tags').length;
    await click('cad_pf_apply_btn');
    assert.equal(chatMeta.grounding.setting, 'Clock tower');
    assert.equal(chatMeta.speechMatrix, 'Manual matrix');
    assert.equal(chatMeta.toggles.hudTheme, 'clean');
    assert.equal(activity.filter(item => item === 'save-tags').length, tagCount);

    // Inspecting another scope leaves the revision saved and keeps the original target eligible to continue.
    selectScope('bot');
    assert.equal(body.querySelector('#cad_pf_reopen_btn'), null);
    await click('cad_open_preflight_btn');
    assert.match(body.innerHTML, /บันทึกแล้วสร้างฝ่ายตรงข้าม/);
    goBack();
    selectScope('chat');
    assert.equal(body.querySelector('#cad_pf_reopen_btn'), null);
    await click('cad_open_preflight_btn');
    assert.match(body.innerHTML, /สร้างฝ่ายตรงข้ามต่อ/);
    const beforeContinue = activity.length;
    await click('cad_pf_goto_opp_btn');
    assert.ok(body.querySelector('#cad_og_run_btn'));
    assert.equal(activity.length, beforeContinue);
    goBack();

    selectScope('bot');
    await click('cad_open_preflight_btn');
    await click('cad_pf_goto_opp_btn');
    assert.equal(botEntry.grounding.setting, 'Clock tower');
    assert.match(toasts.at(-1), /Pre-Flight ลงบอทนี้แล้ว/);
    assert.ok(body.querySelector('#cad_og_run_btn'));
    goBack();
    selectScope('chat');
    assert.equal(body.querySelector('#cad_pf_reopen_btn'), null);

    // Switch away with both previews cached. Returning to the previous bot still requires a new scan.
    bot = { key: 'envoy', name: 'Envoy', char: { name: 'Envoy', first_mes: alt } };
    refreshUI();
    await click('cad_open_oppgen_btn');
    assert.equal(body.querySelector('#cad_og_save_btn'), null);
    goBack();
    assert.equal(body.querySelector('#cad_pf_reopen_btn'), null);
    await click('cad_open_preflight_btn');
    await Promise.resolve();
    assert.equal(scans, 2);
    assert.equal(body.querySelector('#cad_pf_apply_btn'), null);

    // A late response from the previous bot must not populate the next bot's Opposition preview.
    bot = { key: 'guard', name: 'Guard', char: { name: 'Guard', first_mes: raw } };
    chatMeta.grounding = grounding;
    refreshUI();
    await click('cad_open_oppgen_btn');
    let finishOpposition;
    let signal;
    pendingOpposition = currentSignal => {
        signal = currentSignal;
        return new Promise(resolve => { finishOpposition = resolve; });
    };
    const generation = click('cad_og_run_btn');
    bot = { key: 'envoy', name: 'Envoy', char: { name: 'Envoy', first_mes: alt } };
    refreshUI();
    assert.equal(signal.aborted, true);
    finishOpposition();
    await generation;
    await click('cad_open_oppgen_btn');
    assert.equal(body.querySelector('#cad_og_save_btn'), null);

    chatReady = false;
    openOverlay('world');
    assert.match(body.innerHTML, /บันทึกโลกและฝ่ายตรงข้าม \(บอทนี้\)/);
    await click('cad_open_preflight_btn');
    await Promise.resolve();
    await click('cad_pf_run_btn');
    assert.match(body.innerHTML, /บันทึกผลสแกน \(บอทนี้\)/);
    await click('cad_pf_apply_btn');
    assert.deepEqual(botEntry.grounding, grounding);
    assert.match(toasts.at(-1), /Pre-Flight ลงบอทนี้แล้ว/);
});

test('save controls allow narrow wrapping and release metadata agrees', () => {
    const css = read('style.css');
    assert.match(css, /\.cad-save-actions > \.cad-btn \{[^}]*min-width: 0;[^}]*max-width: 100%;[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/);
    assert.match(css, /\.cad-save-actions > \.cad-btn > span \{[^}]*min-width: 0;/);
    assert.doesNotMatch(read('ui.js'), /window\s*\.\s*confirm\s*\(/);
    assert.equal(VERSION, '0.5.26');
    for (const file of ['manifest.json', 'package.json']) assert.equal(JSON.parse(read(file)).version, VERSION);
    assert.ok(read('AGENTS.md').includes(`version **${VERSION}**`));
    assert.equal(read('README.md').split('\n')[0], `# Cadence v${VERSION}`);
});
