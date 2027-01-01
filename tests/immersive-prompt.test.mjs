import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    sanitizeSettings,
    composeZoneA,
    composeZoneC,
    resolveEffectiveConfig,
    resolveEffectiveHud,
    sliceChatForCurrentTurn,
    makePromptAnchor,
    applyCadenceToPromptMessages,
    inspectFxPresetCapability,
    inspectCadencePresetUpdate,
    detectOocRefusal,
    resolveAdaptiveReasoning,
} from '../lib.js';
import { SENTINEL_A, SENTINEL_C, buildProviderPreset, buildFreshSwipeDirective } from '../prompts.js';
import { evaluateAntiRut } from '../antirut.js';
import { evaluateAutoPacer } from '../pacer.js';
import { detectIntimacySignal } from '../intimacy-detector.js';
import { extractHudRaw, foldChatHudState, extractLatestSceneCues, resolveHudSchema, buildHudZoneCReminder, formatCurrentSceneState } from '../hud.js';
import {
    FX1_HIDE_DISPLAY_REGEX_ID,
    FX1_STRIP_PROMPT_REGEX_ID,
    FX1_STRIP_FIND_REGEX,
    FX1_PRESET_REGEX_SCRIPTS,
    stripFxLines,
    stripFxFromPromptMessages,
    buildFxDirective,
    parseImmersive,
    getFxTurnReason,
} from '../immersive.js';

const cases = JSON.parse(readFileSync(new URL('../docs/immersive/cases.json', import.meta.url), 'utf8'));

function createMinimalDom() {
    let activeEl = null;
    const toAttr = prop => 'data-' + String(prop).replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`);

    class FakeClassList {
        constructor(el) { this.el = el; }
        _tokens() {
            const raw = this.el._attrs.get('class') || '';
            return raw ? raw.split(/\s+/).filter(Boolean) : [];
        }
        _write(tokens) {
            if (tokens.length) this.el._attrs.set('class', tokens.join(' '));
            else this.el._attrs.delete('class');
        }
        contains(cls) { return this._tokens().includes(cls); }
        add(...list) {
            const cur = this._tokens();
            for (const cls of list) if (cls && !cur.includes(cls)) cur.push(cls);
            this._write(cur);
        }
        remove(...list) {
            const drop = new Set(list);
            this._write(this._tokens().filter(t => !drop.has(t)));
        }
        toggle(cls, force) {
            const has = this.contains(cls);
            const next = force === undefined ? !has : Boolean(force);
            if (next) this.add(cls);
            else this.remove(cls);
            return next;
        }
    }

    function matchesCompound(el, sel) {
        if (!el || el.nodeType !== 1) return false;
        const parts = sel.trim().match(/([.#]?[\w-]+|\[[^\]]+\]|\*)/g) || [];
        for (const part of parts) {
            if (part === '*') continue;
            if (part.startsWith('#')) { if (el.id !== part.slice(1)) return false; }
            else if (part.startsWith('.')) { if (!el.classList.contains(part.slice(1))) return false; }
            else if (part.startsWith('[')) {
                const m = part.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
                if (!m || !el.hasAttribute(m[1])) return false;
                if (m[2] !== undefined && el.getAttribute(m[1]) !== m[2]) return false;
            } else if (el.localName !== part.toLowerCase()) return false;
        }
        return true;
    }

    function matchesSelector(el, list) {
        if (!el || el.nodeType !== 1) return false;
        for (const raw of String(list).split(',')) {
            const tokens = raw.trim().split(/\s+/).filter(Boolean);
            if (!tokens.length) continue;
            const check = (node, tok) => {
                if (tok.includes(':not(')) {
                    const i = tok.indexOf(':not(');
                    const e = tok.indexOf(')', i);
                    return matchesCompound(node, tok.slice(0, i) + tok.slice(e + 1))
                        && !matchesCompound(node, tok.slice(i + 5, e));
                }
                return matchesCompound(node, tok);
            };
            if (!check(el, tokens[tokens.length - 1])) continue;
            let cur = el.parentElement;
            let ok = true;
            for (let i = tokens.length - 2; i >= 0; i--) {
                let hit = false;
                while (cur) {
                    if (check(cur, tokens[i])) { hit = true; cur = cur.parentElement; break; }
                    cur = cur.parentElement;
                }
                if (!hit) { ok = false; break; }
            }
            if (ok) return true;
        }
        return false;
    }

    class Node {
        constructor(nodeType) { this.nodeType = nodeType; this.parentNode = null; this.ownerDocument = null; }
        get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
        get isConnected() {
            let cur = this;
            while (cur) {
                if (cur === doc.documentElement) return true;
                cur = cur.parentNode;
            }
            return false;
        }
        get nextSibling() {
            if (!this.parentNode) return null;
            const i = this.parentNode.childNodes.indexOf(this);
            return i >= 0 && i + 1 < this.parentNode.childNodes.length ? this.parentNode.childNodes[i + 1] : null;
        }
        contains(other) {
            let cur = other;
            while (cur) {
                if (cur === this) return true;
                cur = cur.parentNode;
            }
            return false;
        }
        remove() {
            if (!this.parentNode) return;
            const i = this.parentNode.childNodes.indexOf(this);
            if (i >= 0) this.parentNode.childNodes.splice(i, 1);
            this.parentNode = null;
        }
        after(...nodes) {
            if (!this.parentNode) return;
            const i = this.parentNode.childNodes.indexOf(this);
            if (i < 0) return;
            const ins = nodes.map(n => {
                const node = typeof n === 'string' ? new Text(n) : n;
                node.remove();
                node.parentNode = this.parentNode;
                node.ownerDocument = doc;
                return node;
            });
            this.parentNode.childNodes.splice(i + 1, 0, ...ins);
        }
    }

    class Text extends Node {
        constructor(text = '') { super(3); this.data = String(text); }
        get nodeValue() { return this.data; }
        set nodeValue(v) { this.data = String(v ?? ''); }
        get textContent() { return this.data; }
        set textContent(v) { this.data = String(v ?? ''); }
    }

    class Element extends Node {
        constructor(tag) {
            super(1);
            this.localName = String(tag).toLowerCase();
            this.tagName = String(tag).toUpperCase();
            this.childNodes = [];
            this._attrs = new Map();
            this._listeners = new Map();
            this.classList = new FakeClassList(this);
            this.ownerDocument = doc;
            this.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
            this.value = '';
            this.dataset = new Proxy({}, {
                get: (_t, p) => this._attrs.get(toAttr(p)),
                set: (_t, p, v) => { this._attrs.set(toAttr(p), String(v)); return true; },
                deleteProperty: (_t, p) => { this._attrs.delete(toAttr(p)); return true; },
            });
        }
        get id() { return this._attrs.get('id') || ''; }
        set id(v) { if (v) this._attrs.set('id', String(v)); else this._attrs.delete('id'); }
        get className() { return this._attrs.get('class') || ''; }
        set className(v) { if (v) this._attrs.set('class', String(v)); else this._attrs.delete('class'); }
        get hidden() { return this._attrs.has('hidden'); }
        set hidden(v) { if (v) this._attrs.set('hidden', ''); else this._attrs.delete('hidden'); }
        get type() { return this._attrs.get('type') || ''; }
        set type(v) { this._attrs.set('type', String(v)); }
        get children() { return this.childNodes.filter(n => n.nodeType === 1); }
        get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
        set textContent(v) {
            for (const c of this.childNodes) c.parentNode = null;
            this.childNodes = [];
            if (String(v ?? '')) {
                const t = new Text(v);
                t.parentNode = this;
                t.ownerDocument = doc;
                this.childNodes.push(t);
            }
        }
        get innerHTML() { return this.textContent; }
        set innerHTML(v) { if (!v) this.textContent = ''; }
        getAttribute(n) { return this._attrs.has(n) ? this._attrs.get(n) : null; }
        setAttribute(n, v) { this._attrs.set(n, String(v)); }
        removeAttribute(n) { this._attrs.delete(n); }
        hasAttribute(n) { return this._attrs.has(n); }
        append(...nodes) {
            for (const n of nodes) {
                const node = typeof n === 'string' ? new Text(n) : n;
                node.remove();
                node.parentNode = this;
                node.ownerDocument = doc;
                this.childNodes.push(node);
            }
        }
        closest(sel) {
            let cur = this;
            while (cur) { if (matchesSelector(cur, sel)) return cur; cur = cur.parentElement; }
            return null;
        }
        querySelectorAll(sel) {
            const out = [];
            const walk = n => {
                for (const c of n.childNodes) {
                    if (c.nodeType === 1) { if (matchesSelector(c, sel)) out.push(c); walk(c); }
                }
            };
            walk(this);
            return out;
        }
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
        getClientRects() {
            if (this.hidden || this.classList.contains('cad-hud-masked') || this.classList.contains('cad-fx-masked')) return [];
            if (this.localName === 'p' && this.classList.contains('cad-imm-folded')
                && this.nextSibling?.classList?.contains('cad-imm') && !this.nextSibling.hidden) return [];
            return [{ width: 120, height: 44, top: 0, bottom: 44, left: 0, right: 120 }];
        }
        getBoundingClientRect() { return this.getClientRects()[0] || { width: 0, height: 0, top: 0, bottom: 0, left: 0, right: 0 }; }
        focus() { activeEl = this; }
        addEventListener(type, fn) {
            if (!this._listeners.has(type)) this._listeners.set(type, new Set());
            this._listeners.get(type).add(fn);
        }
        removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
        dispatchEvent(raw) {
            let stopped = false;
            const ev = {
                ...raw,
                target: this,
                currentTarget: this,
                preventDefault() { this.defaultPrevented = true; },
                stopPropagation() { stopped = true; },
            };
            let cur = this;
            while (cur && !stopped) {
                ev.currentTarget = cur;
                for (const fn of [...(cur._listeners?.get(ev.type) || [])]) fn.call(cur, ev);
                if (raw.bubbles === false) break;
                cur = cur.parentNode;
            }
        }
        click() { this.dispatchEvent({ type: 'click', bubbles: true }); }
    }

    const doc = {
        readyState: 'complete',
        visibilityState: 'visible',
        defaultView: globalThis,
        get activeElement() { return activeEl; },
        documentElement: null,
        body: null,
        head: null,
        createElement: tag => new Element(tag),
        createElementNS: (_ns, tag) => new Element(tag),
        createTextNode: text => new Text(text),
        getElementById: id => doc.documentElement.querySelector(`#${id}`),
        querySelector: sel => doc.documentElement.querySelector(sel),
        querySelectorAll: sel => doc.documentElement.querySelectorAll(sel),
        addEventListener() {},
        removeEventListener() {},
    };
    doc.documentElement = new Element('html');
    doc.head = new Element('head');
    doc.body = new Element('body');
    doc.documentElement.append(doc.head, doc.body);
    return doc;
}

async function bootSession({ immersiveMode, modelName, hudBundle, cueEnabled, useFallback = false, spies = null }) {
    const doc = createMinimalDom();
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    const ta = doc.createElement('textarea');
    ta.id = 'send_textarea';
    ta.value = 'ร่างข้อความของผู้เล่น';
    const sendBtn = doc.createElement('button');
    sendBtn.id = 'send_but';
    if (spies) sendBtn.addEventListener('click', () => { spies.sendClick++; });
    doc.body.append(chatEl, ta, sendBtn);

    const a01 = cases.auto.find(c => c.id === 'A01').raw;
    const a02 = cases.auto.find(c => c.id === 'A02').raw;
    const chat = [
        { name: 'ริน', is_user: true, mes: 'ขึ้นรถไฟ' },
        { name: 'ธาม', role: 'assistant', mes: a01, swipe_id: 0 },
        { name: 'ริน', is_user: true, mes: 'เปิดดู' },
        { name: 'ธาม', role: 'assistant', mes: a02, swipe_id: 0 },
    ];

    const listeners = new Map();
    const eventTypes = {
        GENERATION_STARTED: 'GENERATION_STARTED',
        GENERATION_ENDED: 'GENERATION_ENDED',
        CHAT_COMPLETION_PROMPT_READY: 'CHAT_COMPLETION_PROMPT_READY',
        CHAT_COMPLETION_SETTINGS_READY: 'CHAT_COMPLETION_SETTINGS_READY',
        MORE_MESSAGES_LOADED: 'MORE_MESSAGES_LOADED',
        CHAT_CHANGED: 'CHAT_CHANGED',
    };
    const eventSource = {
        on(name, fn) {
            if (!listeners.has(name)) listeners.set(name, []);
            listeners.get(name).push(fn);
        },
        emit(name, ...args) {
            if (spies && spies.recordEmits) spies.events++;
            for (const fn of [...(listeners.get(name) || [])]) fn(...args);
        },
    };

    const preset = buildProviderPreset('core');
    const stContext = {
        extensionSettings: {
            cadence: sanitizeSettings({
                enabled: true,
                autoPacer: false,
                freshSwipe: false,
                global: { immersiveMode, hudBundle },
                hudCustom: {
                    modules: {
                        scene: hudBundle === 'scene' || hudBundle === 'romance',
                        vibe: hudBundle === 'romance',
                        rpg: false,
                        custom: false,
                        cad_cue: cueEnabled,
                    },
                    fields: [],
                },
            }),
        },
        chatMetadata: { cadence: { beatMode: 'auto', toggles: {} } },
        chat,
        chatCompletionSettings: preset,
        oai_settings: preset,
        characterId: 0,
        characters: [{ avatar: 'tham.png', name: 'ธาม' }],
        name1: 'ริน',
        name2: 'ธาม',
        mainApi: 'openai',
        getChatCompletionModel: () => modelName,
        getCurrentChatId: () => 'c01-chat',
        ConnectionManagerRequestService: {
            sendRequest: async () => { if (spies) spies.sendRequest++; return { content: '' }; },
        },
        generateRaw: async () => { if (spies) spies.generateRaw++; return ''; },
        generate: async () => { if (spies) spies.generate++; },
        saveChat: async () => { if (spies) spies.saveChat++; },
        saveMetadata: async () => { if (spies) spies.saveMetadata++; },
        saveSettings: async () => { if (spies) spies.saveSettings++; },
        saveSettingsDebounced: () => { if (spies) spies.saveSettingsDebounced++; },
        executeSlashCommandsWithOptions: async () => { if (spies) spies.slash++; },
        eventSource,
        eventTypes,
    };

    const rafQueue = [];
    const prev = {
        window: globalThis.window,
        document: globalThis.document,
        Node: globalThis.Node,
        jQuery: globalThis.jQuery,
        requestAnimationFrame: globalThis.requestAnimationFrame,
        cancelAnimationFrame: globalThis.cancelAnimationFrame,
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
        MutationObserver: globalThis.MutationObserver,
        getComputedStyle: globalThis.getComputedStyle,
        SillyTavern: globalThis.SillyTavern,
        fetch: globalThis.fetch,
        toastr: globalThis.toastr,
    };

    const timers = new Set();
    globalThis.setTimeout = (fn, ms, ...args) => {
        const id = prev.setTimeout(() => { timers.delete(id); fn(...args); }, ms);
        timers.add(id);
        return id;
    };
    globalThis.clearTimeout = id => {
        timers.delete(id);
        prev.clearTimeout(id);
    };
    globalThis.window = globalThis;
    globalThis.innerWidth = 390;
    globalThis.innerHeight = 844;
    globalThis.addEventListener = () => {};
    globalThis.removeEventListener = () => {};
    globalThis.visualViewport = { width: 390, height: 844, offsetLeft: 0, offsetTop: 0, addEventListener() {}, removeEventListener() {} };
    globalThis.document = doc;
    globalThis.Node = { ELEMENT_NODE: 1, TEXT_NODE: 3 };
    globalThis.requestAnimationFrame = fn => { rafQueue.push(fn); return rafQueue.length; };
    globalThis.cancelAnimationFrame = () => {};
    globalThis.MutationObserver = class { observe() {} disconnect() {} };
    globalThis.getComputedStyle = el => ({
        display: el.hidden || el.classList.contains('cad-hud-masked') || el.classList.contains('cad-fx-masked')
            || (el.localName === 'p' && el.classList.contains('cad-imm-folded')
                && el.nextSibling?.classList?.contains('cad-imm') && !el.nextSibling.hidden) ? 'none' : 'block',
        visibility: 'visible',
        opacity: '1',
        pointerEvents: 'auto',
    });
    globalThis.SillyTavern = { getContext: () => stContext };
    globalThis.fetch = async () => { if (spies) spies.fetch++; return { ok: false, json: async () => ({}) }; };
    globalThis.toastr = { info() {}, warning() {}, success() {}, error() {} };

    let initFn = null;
    globalThis.jQuery = fn => { initFn = fn; };
    await import(`../index.js?imm_pr=${Date.now()}_${Math.random()}`);
    if (initFn) initFn();

    const flushRaf = () => {
        for (let i = 0; i < 4; i++) {
            const batch = rafQueue.splice(0, rafQueue.length);
            if (!batch.length) break;
            for (const fn of batch) fn();
        }
    };

    const runPrompt = () => {
        const messages = useFallback
            ? [
                { role: 'user', content: 'ขึ้นรถไฟ' },
                { role: 'assistant', content: a01 },
                { role: 'user', content: 'เปิดดู' },
            ]
            : [
                { role: 'system', content: SENTINEL_A },
                { role: 'user', content: 'ขึ้นรถไฟ' },
                { role: 'assistant', content: a01 },
                { role: 'user', content: 'เปิดดู' },
                { role: 'system', content: SENTINEL_C },
            ];
        eventSource.emit(eventTypes.CHAT_COMPLETION_PROMPT_READY, { chat: messages, dryRun: false });
        const payload = { model: modelName, messages, verbosity: 'high' };
        eventSource.emit(eventTypes.CHAT_COMPLETION_SETTINGS_READY, payload);
        return {
            messagesJson: JSON.stringify(messages),
            samplingJson: JSON.stringify(payload),
        };
    };

    const cleanup = () => {
        for (const id of [...timers]) prev.clearTimeout(id);
        timers.clear();
        rafQueue.length = 0;
        globalThis.setTimeout = prev.setTimeout;
        globalThis.clearTimeout = prev.clearTimeout;
        if (prev.window === undefined) delete globalThis.window;
        else globalThis.window = prev.window;
        globalThis.document = prev.document;
        globalThis.Node = prev.Node;
        globalThis.jQuery = prev.jQuery;
        globalThis.requestAnimationFrame = prev.requestAnimationFrame;
        globalThis.cancelAnimationFrame = prev.cancelAnimationFrame;
        globalThis.MutationObserver = prev.MutationObserver;
        globalThis.getComputedStyle = prev.getComputedStyle;
        globalThis.SillyTavern = prev.SillyTavern;
        globalThis.fetch = prev.fetch;
        globalThis.toastr = prev.toastr;
    };

    return { doc, chatEl, ta, chat, eventSource, eventTypes, flushRaf, runPrompt, cleanup };
}

test('C01: prompt messages and sampling are byte-identical between off and auto across families and HUD/Cue states', async () => {
    const models = [
        'gemini-2.5-pro',
        'gemini-4-helium',
        'gemini-2.5-flash',
        'claude-sonnet-4',
        'gpt-5',
        'deepseek-v4',
        'glm-5',
        'unknown-model',
    ];
    const hudStates = [
        { hudBundle: 'off', cueEnabled: false },
        { hudBundle: 'scene', cueEnabled: false },
        { hudBundle: 'custom', cueEnabled: true },
        { hudBundle: 'romance', cueEnabled: true },
    ];

    for (const modelName of models) {
        for (const state of hudStates) {
            for (const useFallback of [false, true]) {
                const off = await bootSession({ immersiveMode: 'off', modelName, ...state, useFallback });
                const auto = await bootSession({ immersiveMode: 'auto', modelName, ...state, useFallback });
                try {
                    const outOff = off.runPrompt();
                    const outAuto = auto.runPrompt();
                    assert.equal(
                        outAuto.messagesJson,
                        outOff.messagesJson,
                        `messages differ for ${modelName} ${state.hudBundle}/${state.cueEnabled} fallback=${useFallback}`,
                    );
                    assert.equal(
                        outAuto.samplingJson,
                        outOff.samplingJson,
                        `sampling differs for ${modelName} ${state.hudBundle}/${state.cueEnabled} fallback=${useFallback}`,
                    );
                } finally {
                    off.cleanup();
                    auto.cleanup();
                }
            }
        }
    }
});

test('C02: 100 card/original toggles produce zero prompt, network, save, send, textarea, or chat-event calls', async t => {
    const spies = {
        sendRequest: 0,
        generateRaw: 0,
        fetch: 0,
        generate: 0,
        saveChat: 0,
        saveMetadata: 0,
        saveSettings: 0,
        saveSettingsDebounced: 0,
        slash: 0,
        sendClick: 0,
        events: 0,
        recordEmits: false,
    };
    const h = await bootSession({
        immersiveMode: 'auto',
        modelName: 'gemini-2.5-pro',
        hudBundle: 'off',
        cueEnabled: false,
        spies,
    });
    t.after(h.cleanup);

    for (const idx of [1, 3]) {
        const row = h.doc.createElement('div');
        row.className = 'mes';
        row.setAttribute('mesid', String(idx));
        const mesText = h.doc.createElement('div');
        mesText.className = 'mes_text';
        for (const para of h.chat[idx].mes.split(/\r?\n[ \t]*\r?\n/)) {
            const p = h.doc.createElement('p');
            p.textContent = para;
            mesText.append(p);
        }
        row.append(mesText);
        h.chatEl.append(row);
    }

    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.flushRaf();

    const cards = h.chatEl.querySelectorAll('.cad-imm');
    assert.equal(cards.length, 4, 'expected thought+ticket and letter+thought cards');
    const buttons = cards.map(c => c.querySelector('button'));
    const originals = h.chatEl.querySelectorAll('.cad-imm-original');
    const beforeChat = JSON.stringify(h.chat);
    const beforeTextarea = h.ta.value;

    // Reset counters after initial boot version check
    spies.fetch = 0;
    spies.recordEmits = true;

    for (let i = 0; i < 100; i++) {
        if (i % 5 === 4) {
            originals[i % originals.length].click();
        } else if (i % 3 === 0) {
            buttons[i % buttons.length].dispatchEvent({ type: 'keydown', key: 'Enter', bubbles: true });
        } else if (i % 3 === 1) {
            buttons[i % buttons.length].dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true });
        } else {
            buttons[i % buttons.length].click();
        }
    }

    assert.deepEqual({
        sendRequest: spies.sendRequest,
        generateRaw: spies.generateRaw,
        fetch: spies.fetch,
        generate: spies.generate,
        saveChat: spies.saveChat,
        saveMetadata: spies.saveMetadata,
        saveSettings: spies.saveSettings,
        saveSettingsDebounced: spies.saveSettingsDebounced,
        slash: spies.slash,
        sendClick: spies.sendClick,
        events: spies.events,
    }, {
        sendRequest: 0,
        generateRaw: 0,
        fetch: 0,
        generate: 0,
        saveChat: 0,
        saveMetadata: 0,
        saveSettings: 0,
        saveSettingsDebounced: 0,
        slash: 0,
        sendClick: 0,
        events: 0,
    });
    assert.equal(JSON.stringify(h.chat), beforeChat);
    assert.equal(h.ta.value, beforeTextarea);
});

function compileSerializedRegex(findRegex) {
    const match = /^\/([\s\S]*)\/([a-z]*)$/.exec(findRegex);
    assert.ok(match, `expected serialized regex literal, got ${findRegex}`);
    return new RegExp(match[1], match[2]);
}

test('F05: JS stripFxLines matches JSON-deserialized display and prompt preset regex scripts across B01-B30, tabs 0-4, CRLF, and roles', () => {
    const serialized = JSON.parse(JSON.stringify(FX1_PRESET_REGEX_SCRIPTS));
    assert.equal(serialized.length, 2);
    const [displayScript, promptScript] = serialized;

    assert.deepEqual(displayScript, {
        id: FX1_HIDE_DISPLAY_REGEX_ID,
        scriptName: 'Cadence: Hide ::cadfx1:: (Display Only)',
        findRegex: FX1_STRIP_FIND_REGEX,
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
    });
    assert.deepEqual(promptScript, {
        id: FX1_STRIP_PROMPT_REGEX_ID,
        scriptName: 'Cadence: Strip ::cadfx1:: (Prompt Only)',
        findRegex: FX1_STRIP_FIND_REGEX,
        replaceString: '',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: false,
        promptOnly: true,
        runOnEdit: false,
        substituteRegex: 0,
        minDepth: null,
        maxDepth: null,
    });

    const displayRe = compileSerializedRegex(displayScript.findRegex);
    const promptRe = compileSerializedRegex(promptScript.findRegex);

    for (const { id, raw, stripped } of cases.fx1) {
        const jsOnce = stripFxLines(raw);
        const jsTwice = stripFxLines(jsOnce);
        const dispOnce = raw.replace(displayRe, displayScript.replaceString);
        const dispTwice = dispOnce.replace(displayRe, displayScript.replaceString);
        const prOnce = raw.replace(promptRe, promptScript.replaceString);
        const prTwice = prOnce.replace(promptRe, promptScript.replaceString);

        assert.equal(jsOnce, stripped, `${id} JS strip`);
        assert.equal(dispOnce, stripped, `${id} display regex`);
        assert.equal(prOnce, stripped, `${id} prompt regex`);
        assert.equal(jsTwice, stripped, `${id} JS idempotent`);
        assert.equal(dispTwice, stripped, `${id} display idempotent`);
        assert.equal(prTwice, stripped, `${id} prompt idempotent`);
    }

    // Tabs 0-4 and spaces 0-4 on both LF and CRLF
    for (const eol of ['\n', '\r\n']) {
        for (const ch of ['\t', ' ']) {
            for (let n = 0; n <= 4; n++) {
                const indent = ch.repeat(n);
                const sample = `ประโยคก่อน${eol}${indent}::cadfx1|T|ธาม|ลับ::${eol}ประโยคหลัง`;
                const expected = n <= 3 ? `ประโยคก่อน${eol}ประโยคหลัง` : sample;
                assert.equal(stripFxLines(sample), expected, `JS ${JSON.stringify(ch)}x${n} ${JSON.stringify(eol)}`);
                assert.equal(sample.replace(displayRe, ''), expected, `display ${JSON.stringify(ch)}x${n} ${JSON.stringify(eol)}`);
                assert.equal(sample.replace(promptRe, ''), expected, `prompt ${JSON.stringify(ch)}x${n} ${JSON.stringify(eol)}`);
            }
        }
    }

    // Damaged lines surrounded by Thai prose
    const broken = 'ธามชะงักกลางบันได\r\n  ::cadfx1|T|ธาม|ขาดท้าย\r\n::cadfx1|L|ของลับ\r\nเขาหันกลับมาถามว่า “ยังไหวไหม”';
    const brokenExpected = 'ธามชะงักกลางบันได\r\nเขาหันกลับมาถามว่า “ยังไหวไหม”';
    assert.equal(stripFxLines(broken), brokenExpected);
    assert.equal(broken.replace(displayRe, ''), brokenExpected);
    assert.equal(broken.replace(promptRe, ''), brokenExpected);

    // stripFxFromPromptMessages only touches assistant string content
    const userLine = 'ผู้ใช้พิมพ์ ::cadfx1|T|ธาม|ข้อความผู้ใช้::\n::cadfx1|T|ธาม|อยู่ต้นบรรทัด::';
    const systemLine = 'ระบบ\n::cadfx1|T|ธาม|ข้อความระบบ::';
    const toolLine = 'เครื่องมือ\n::cadfx1|T|ธาม|ข้อความเครื่องมือ::';
    const arrayContent = [
        { type: 'text', text: 'ข้อความมัลติโมดอล\n::cadfx1|T|ธาม|ห้ามแตะ::' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
    ];
    const msgs = [
        { role: 'system', content: systemLine },
        { role: 'user', content: userLine },
        { role: 'tool', content: toolLine },
        { role: 'assistant', content: arrayContent },
        { role: 'assistant', content: 'เขาหยุด\n::cadfx1|T|ธาม|รั้งผมไว้ที::' },
    ];
    const first = stripFxFromPromptMessages(msgs);
    assert.equal(first.strippedCount, 1);
    assert.equal(msgs[0].content, systemLine);
    assert.equal(msgs[1].content, userLine);
    assert.equal(msgs[2].content, toolLine);
    assert.deepEqual(msgs[3].content, arrayContent);
    assert.equal(msgs[4].content, 'เขาหยุด\n');
    const second = stripFxFromPromptMessages(msgs);
    assert.equal(second.strippedCount, 0);
});

test('Request fixtures (sentinel and fallback): strip assistant fx1 before Zone A/C without touching user/tool/array or surrounding prose', () => {
    const b03 = cases.fx1.find(c => c.id === 'B03').raw;
    const b25 = cases.fx1.find(c => c.id === 'B25').raw;
    const b26 = cases.fx1.find(c => c.id === 'B26').raw;
    const damaged = 'เธอรับตั๋วมาถือไว้\n::cadfx1|T|ธาม|ข้อมูลเสีย\nแล้วถามกลับเบาๆ ว่า “รถจะออกกี่โมง”';
    const userLiteral = '::cadfx1|T|ธาม|ผู้เล่นพิมพ์เอง::\nนายจองที่นั่งข้างฉันไว้เหรอ';
    const systemText = 'กติการะบบ\n::cadfx1|T|ธาม|ตัวอย่างในระบบ::';
    const toolText = 'tool output\n::cadfx1|T|ธาม|ผลเครื่องมือ::';
    const arrayParts = [{ type: 'text', text: 'ภาพประกอบ\n::cadfx1|T|ธาม|array คงเดิม::' }];

    const makeHistory = () => [
        { role: 'system', content: systemText },
        { role: 'assistant', content: b25 },
        { role: 'user', content: userLiteral },
        { role: 'assistant', content: b26 },
        { role: 'assistant', content: b03 },
        { role: 'assistant', content: damaged },
        { role: 'tool', content: toolText },
        { role: 'assistant', content: JSON.parse(JSON.stringify(arrayParts)) },
    ];

    const verifyHistory = (messages, zoneALabel, zoneCLabel) => {
        const systemMsg = messages.find(m => m.role === 'system' && m.content === systemText);
        const userMsg = messages.find(m => m.role === 'user');
        const toolMsg = messages.find(m => m.role === 'tool');
        const arrayMsg = messages.find(m => m.role === 'assistant' && Array.isArray(m.content));
        const assistantStrings = messages.filter(m => m.role === 'assistant' && typeof m.content === 'string');

        assert.ok(systemMsg);
        assert.equal(userMsg.content, userLiteral);
        assert.equal(toolMsg.content, toolText);
        assert.deepEqual(arrayMsg.content, arrayParts);

        const joined = assistantStrings.map(m => m.content).join('\n---\n');
        assert.ok(!joined.includes('::cadfx1|'), 'no reserved fx1 line left in assistant string history');
        assert.ok(!joined.includes('<hud>'), 'tagged HUD stripped');
        assert.ok(!joined.includes('<cad_cue>'), 'Cue stripped');
        assert.ok(!joined.includes('time: 23:47'), 'bare HUD stripped');
        assert.equal(joined.split('17B').length - 1, 1, 'ticket 17B stays once in assistant history');
        assert.equal(joined.split('ประตูทิศเหนือ').length - 1, 1, 'letter stays once in assistant history');
        assert.ok(joined.includes('เธอรับตั๋วมาถือไว้'), 'Thai prose before damaged line preserved');
        assert.ok(joined.includes('แล้วถามกลับเบาๆ ว่า “รถจะออกกี่โมง”'), 'Thai prose after damaged line preserved');
        assert.ok(messages.some(m => typeof m.content === 'string' && m.content.includes(zoneALabel)));
        assert.ok(messages.some(m => typeof m.content === 'string' && m.content.includes(zoneCLabel)));
    };

    // Sentinel path
    const sentinelMsgs = [
        { role: 'system', content: SENTINEL_A },
        ...makeHistory(),
        { role: 'system', content: SENTINEL_C },
    ];
    const fxSentinel = stripFxFromPromptMessages(sentinelMsgs);
    assert.equal(fxSentinel.strippedCount, 4);
    const resSentinel = applyCadenceToPromptMessages(sentinelMsgs, {
        zoneA: '[Zone A Fixture]',
        zoneC: '[Zone C Fixture]',
        bareHudKeys: ['loc', 'time'],
        allowPresetFallback: false,
    });
    assert.equal(resSentinel.applied, true);
    assert.equal(resSentinel.fallbackInjected, false);
    assert.equal(stripFxFromPromptMessages(sentinelMsgs).strippedCount, 0);
    verifyHistory(sentinelMsgs, '[Zone A Fixture]', '[Zone C Fixture]');

    // Fallback path
    const fallbackMsgs = makeHistory();
    const fxFallback = stripFxFromPromptMessages(fallbackMsgs);
    assert.equal(fxFallback.strippedCount, 4);
    const resFallback = applyCadenceToPromptMessages(fallbackMsgs, {
        zoneA: '[Zone A Fallback]',
        zoneC: '[Zone C Fallback]',
        bareHudKeys: ['loc', 'time'],
        allowPresetFallback: true,
    });
    assert.equal(resFallback.applied, true);
    assert.equal(resFallback.fallbackInjected, true);
    assert.equal(stripFxFromPromptMessages(fallbackMsgs).strippedCount, 0);
    verifyHistory(fallbackMsgs, '[Zone A Fallback]', '[Zone C Fallback]');
});

async function importCertifiedTestRuntime() {
    const indexUrl = new URL('../index.js', import.meta.url);
    const immersiveUrl = new URL('./immersive.js', indexUrl).href;
    const asModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
    // Exercise the real capability checks with only the simulated ST host certified.
    const certifiedImmersive = asModule(`
        import { resolveFxHostSupport as resolve } from ${JSON.stringify(immersiveUrl)};
        export * from ${JSON.stringify(immersiveUrl)};
        export const resolveFxHostSupport = options => resolve({
            ...options, certification: { 'st-dom': true },
        });
    `);
    const source = readFileSync(indexUrl, 'utf8')
        .replace(/from '\.\/(.+?)';/g, (_, file) => {
            const url = file === 'immersive.js' ? certifiedImmersive : new URL(file, indexUrl).href;
            return `from '${url}';`;
        })
        .replace('import.meta.url', JSON.stringify(indexUrl.href));
    return import(asModule(source) + '#session-' + Math.random());
}

async function bootCustomSession({
    chat,
    preset = buildProviderPreset('core'),
    immersiveMode = 'auto',
    writingStyle,
    hudBundle = 'off',
    cueEnabled = false,
    freshSwipe = false,
    autoPacer = false,
    useFallback = false,
    certifiedHost = false,
} = {}) {
    const doc = createMinimalDom();
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    doc.body.append(chatEl);

    const listeners = new Map();
    const eventTypes = {
        GENERATION_STARTED: 'GENERATION_STARTED',
        GENERATION_ENDED: 'GENERATION_ENDED',
        CHAT_COMPLETION_PROMPT_READY: 'CHAT_COMPLETION_PROMPT_READY',
        CHAT_COMPLETION_SETTINGS_READY: 'CHAT_COMPLETION_SETTINGS_READY',
        MESSAGE_RENDERED: 'MESSAGE_RENDERED',
        MESSAGE_SWIPED: 'MESSAGE_SWIPED',
        MESSAGE_EDITED: 'MESSAGE_EDITED',
        MESSAGE_DELETED: 'MESSAGE_DELETED',
        MORE_MESSAGES_LOADED: 'MORE_MESSAGES_LOADED',
        CHAT_CHANGED: 'CHAT_CHANGED',
    };
    const eventSource = {
        on(name, fn) {
            if (!listeners.has(name)) listeners.set(name, []);
            listeners.get(name).push(fn);
        },
        emit(name, ...args) {
            for (const fn of [...(listeners.get(name) || [])]) fn(...args);
        },
    };

    const stContext = {
        extensionSettings: {
            cadence: sanitizeSettings({
                enabled: true,
                autoPacer,
                freshSwipe,
                global: { immersiveMode, writingStyle, hudBundle },
                hudCustom: {
                    modules: {
                        scene: hudBundle === 'scene' || hudBundle === 'romance',
                        vibe: hudBundle === 'romance',
                        rpg: false,
                        custom: false,
                        cad_cue: cueEnabled,
                    },
                    fields: [],
                },
            }),
        },
        chatMetadata: { cadence: { beatMode: 'auto', toggles: {} } },
        chat,
        chatCompletionSettings: preset,
        oai_settings: preset,
        characterId: 0,
        characters: [{ avatar: 'tham.png', name: 'ธาม' }],
        name1: 'ริน',
        name2: 'ธาม',
        mainApi: 'openai',
        getChatCompletionModel: () => 'gemini-2.5-pro',
        getCurrentChatId: () => 'fx-prompt-chat',
        saveChat() {},
        saveMetadata() {},
        saveSettings() {},
        saveSettingsDebounced() {},
        eventSource,
        eventTypes,
    };

    const rafQueue = [];
    const timers = new Set();
    const prev = {
        window: globalThis.window,
        document: globalThis.document,
        Node: globalThis.Node,
        jQuery: globalThis.jQuery,
        requestAnimationFrame: globalThis.requestAnimationFrame,
        cancelAnimationFrame: globalThis.cancelAnimationFrame,
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
        MutationObserver: globalThis.MutationObserver,
        getComputedStyle: globalThis.getComputedStyle,
        SillyTavern: globalThis.SillyTavern,
        fetch: globalThis.fetch,
        toastr: globalThis.toastr,
        Cadence: globalThis.Cadence,
    };

    globalThis.setTimeout = (fn, ms, ...args) => {
        const id = prev.setTimeout(() => { timers.delete(id); fn(...args); }, ms);
        timers.add(id);
        return id;
    };
    globalThis.clearTimeout = id => { timers.delete(id); prev.clearTimeout(id); };
    globalThis.window = globalThis;
    globalThis.innerWidth = 390;
    globalThis.innerHeight = 844;
    globalThis.addEventListener = () => {};
    globalThis.removeEventListener = () => {};
    globalThis.visualViewport = { width: 390, height: 844, offsetLeft: 0, offsetTop: 0, addEventListener() {}, removeEventListener() {} };
    globalThis.document = doc;
    globalThis.Node = { ELEMENT_NODE: 1, TEXT_NODE: 3 };
    globalThis.requestAnimationFrame = fn => { rafQueue.push(fn); return rafQueue.length; };
    globalThis.cancelAnimationFrame = () => {};
    globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
    globalThis.getComputedStyle = el => ({
        display: el.hidden || el.classList.contains('cad-hud-masked') || el.classList.contains('cad-fx-masked')
            || (el.localName === 'p' && el.classList.contains('cad-imm-folded')
                && el.nextSibling?.classList?.contains('cad-imm') && !el.nextSibling.hidden) ? 'none' : 'block',
        visibility: 'visible',
        opacity: '1',
        pointerEvents: 'auto',
    });
    globalThis.SillyTavern = { getContext: () => stContext };
    globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
    globalThis.toastr = { info() {}, warning() {}, success() {}, error() {} };

    let initFn = null;
    globalThis.jQuery = fn => { initFn = fn; };
    if (certifiedHost) await importCertifiedTestRuntime();
    else await import(`../index.js?imm_fx=${Date.now()}_${Math.random()}`);
    if (initFn) initFn();

    const flushRaf = () => {
        for (let i = 0; i < 4; i++) {
            const batch = rafQueue.splice(0, rafQueue.length);
            if (!batch.length) break;
            for (const fn of batch) fn();
        }
    };

    const runPrompt = (historyMsgs, {
        dryRun = false, genType = 'normal', type, finish = true, sentinels = !useFallback,
    } = {}) => {
        const messages = !sentinels
            ? historyMsgs.map(m => ({ ...m }))
            : [
                { role: 'system', content: SENTINEL_A },
                ...historyMsgs.map(m => ({ ...m })),
                { role: 'system', content: SENTINEL_C },
            ];
        if (!dryRun) eventSource.emit(eventTypes.GENERATION_STARTED, genType, {}, false);
        eventSource.emit(eventTypes.CHAT_COMPLETION_PROMPT_READY, {
            chat: messages, dryRun, ...(type === undefined ? {} : { type }),
        });
        if (!dryRun && finish) eventSource.emit(eventTypes.GENERATION_ENDED);
        return messages;
    };

    const mountRow = (mesid, text) => {
        const row = doc.createElement('div');
        row.className = 'mes';
        row.setAttribute('mesid', String(mesid));
        const mesText = doc.createElement('div');
        mesText.className = 'mes_text';
        for (const block of String(text).split(/\r?\n[ \t]*\r?\n/)) {
            const p = doc.createElement('p');
            p.textContent = block;
            mesText.append(p);
        }
        row.append(mesText);
        chatEl.append(row);
        return { row, mesText };
    };

    const cleanup = () => {
        for (const id of [...timers]) prev.clearTimeout(id);
        timers.clear();
        globalThis.setTimeout = prev.setTimeout;
        globalThis.clearTimeout = prev.clearTimeout;
        if (prev.window === undefined) delete globalThis.window;
        else globalThis.window = prev.window;
        globalThis.document = prev.document;
        globalThis.Node = prev.Node;
        globalThis.jQuery = prev.jQuery;
        globalThis.requestAnimationFrame = prev.requestAnimationFrame;
        globalThis.cancelAnimationFrame = prev.cancelAnimationFrame;
        globalThis.MutationObserver = prev.MutationObserver;
        globalThis.getComputedStyle = prev.getComputedStyle;
        globalThis.SillyTavern = prev.SillyTavern;
        globalThis.fetch = prev.fetch;
        globalThis.toastr = prev.toastr;
        globalThis.Cadence = prev.Cadence;
    };

    return { doc, chatEl, stContext, eventSource, eventTypes, flushRaf, runPrompt, mountRow, cleanup };
}

test('F07: inspectFxPresetCapability and inspectCadencePresetUpdate strictly validate v0.5 scripts without mutating preset', () => {
    const check = (oai, opts = {}) => {
        const before = JSON.stringify(oai);
        const cap = inspectFxPresetCapability(oai, opts);
        const upd = inspectCadencePresetUpdate(oai, opts);
        assert.equal(JSON.stringify(oai), before, 'preset inspection must never mutate oaiSettings');
        return { cap, upd };
    };

    // Actual shipped JSON file
    const filePreset = JSON.parse(readFileSync(new URL('../presets/Cadence v0.5.json', import.meta.url), 'utf8'));
    const fromFile = check(filePreset, { presetName: 'Cadence v0.5' });
    assert.deepEqual([fromFile.cap.ready, fromFile.cap.reason, fromFile.upd.isOutdated], [true, 'ok', false]);

    // buildProviderPreset('core')
    const built = buildProviderPreset('core');
    const fromBuilt = check(built, { presetName: 'Cadence v0.5' });
    assert.equal(fromBuilt.cap.ready, true);
    assert.equal(fromBuilt.upd.isOutdated, false);

    // Renamed v0.5 with intact scripts
    const renamed = buildProviderPreset('core');
    const fromRenamed = check(renamed, { presetName: 'My Custom Thai Setup' });
    assert.equal(fromRenamed.cap.ready, true);
    assert.equal(fromRenamed.upd.isOutdated, false);

    // Old v0.4 (missing the 2 fx1 scripts)
    const v04 = buildProviderPreset('core');
    v04.extensions.regex_scripts = v04.extensions.regex_scripts.filter(
        s => s.id !== FX1_HIDE_DISPLAY_REGEX_ID && s.id !== FX1_STRIP_PROMPT_REGEX_ID,
    );
    const fromV04 = check(v04, { presetName: 'Cadence v0.4' });
    assert.equal(fromV04.cap.ready, false);
    assert.equal(fromV04.cap.reason, 'preset_outdated');
    assert.equal(fromV04.upd.isOutdated, true);

    const renamedMissingFx = check(v04, { presetName: 'My Renamed Cadence' });
    assert.equal(renamedMissingFx.cap.ready, false);
    assert.equal(renamedMissingFx.cap.reason, 'fx_script_missing');
    assert.equal(renamedMissingFx.upd.outdatedReason, 'missing_fx_regex');

    // Missing either FX1 script individually
    for (const id of [FX1_HIDE_DISPLAY_REGEX_ID, FX1_STRIP_PROMPT_REGEX_ID]) {
        const p = buildProviderPreset('core');
        p.extensions.regex_scripts = p.extensions.regex_scripts.filter(s => s.id !== id);
        const r = check(p, { presetName: 'Cadence v0.5' });
        assert.equal(r.cap.ready, false, id);
        assert.equal(r.cap.reason, 'fx_script_missing', id);
    }

    // Duplicate FX1 ID
    const dup = buildProviderPreset('core');
    dup.extensions.regex_scripts.push({ ...dup.extensions.regex_scripts[0] });
    assert.equal(check(dup, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_duplicate');

    // Disabled FX1 script fails strict gate while NOT nagging re-import on v0.5
    const disabled = buildProviderPreset('core');
    disabled.extensions.regex_scripts[0].disabled = true;
    const rDisabled = check(disabled, { presetName: 'Cadence v0.5' });
    assert.equal(rDisabled.cap.ready, false);
    assert.equal(rDisabled.cap.reason, 'fx_script_disabled');
    assert.equal(rDisabled.upd.isOutdated, false);

    // Wrong placement
    const badPlace = buildProviderPreset('core');
    badPlace.extensions.regex_scripts[0].placement = [1];
    assert.equal(check(badPlace, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_placement');

    // Swapped markdownOnly / promptOnly
    const badMode = buildProviderPreset('core');
    badMode.extensions.regex_scripts[0].markdownOnly = false;
    badMode.extensions.regex_scripts[0].promptOnly = true;
    assert.equal(check(badMode, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_mode');

    // Modified findRegex pattern or flags
    const badPat = buildProviderPreset('core');
    badPat.extensions.regex_scripts[0].findRegex = '/^::cadfx1\\|.*$/gm';
    assert.equal(check(badPat, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_regex_modified');

    const badFlags = buildProviderPreset('core');
    badFlags.extensions.regex_scripts[1].findRegex = FX1_STRIP_FIND_REGEX.replace('/gm', '/gmi');
    assert.equal(check(badFlags, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_regex_modified');

    const dupFlags = buildProviderPreset('core');
    dupFlags.extensions.regex_scripts[1].findRegex = FX1_STRIP_FIND_REGEX.replace('/gm', '/ggm');
    assert.equal(check(dupFlags, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_regex_modified');

    // Modified replaceString, runOnEdit, minDepth, substituteRegex, trimStrings
    const invalidMutators = [
        p => { p.extensions.regex_scripts[0].replaceString = 'x'; },
        p => { p.extensions.regex_scripts[0].runOnEdit = true; },
        p => { p.extensions.regex_scripts[0].minDepth = 1; },
        p => { p.extensions.regex_scripts[1].substituteRegex = 1; },
        p => { p.extensions.regex_scripts[1].trimStrings = ['::']; },
    ];
    for (const mutate of invalidMutators) {
        const p = buildProviderPreset('core');
        mutate(p);
        assert.equal(check(p, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_invalid');
    }

    // Wrong script order: strip before hide, and HUD before strip
    const swapOrder = buildProviderPreset('core');
    [swapOrder.extensions.regex_scripts[0], swapOrder.extensions.regex_scripts[1]] =
        [swapOrder.extensions.regex_scripts[1], swapOrder.extensions.regex_scripts[0]];
    assert.equal(check(swapOrder, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_order');

    const hudFirst = buildProviderPreset('core');
    const [fxH, fxS, hudS, ...restS] = hudFirst.extensions.regex_scripts;
    hudFirst.extensions.regex_scripts = [hudS, fxH, fxS, ...restS];
    assert.equal(check(hudFirst, { presetName: 'Cadence v0.5' }).cap.reason, 'fx_script_order');

    // Zone C disabled
    const noZoneC = buildProviderPreset('core');
    for (const ord of noZoneC.prompt_order) {
        const entry = ord.order.find(x => x.identifier === 'cadence_zone_c');
        if (entry) entry.enabled = false;
    }
    assert.equal(check(noZoneC, { presetName: 'Cadence v0.5' }).cap.reason, 'zone_c_disabled');

    // Non-Cadence preset
    const nonCadence = {
        prompts: [{ identifier: 'main', content: 'Normal RP' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    };
    const rNon = check(nonCadence, { presetName: 'Third Party' });
    assert.equal(rNon.cap.ready, false);
    assert.equal(rNon.cap.reason, 'preset_missing');
    assert.equal(rNon.upd.isOutdated, false);
});

test('F08: CANARY_FX_731 never enters composed requests across sentinel, legacy, fallback, dryRun, swipe, and leaves yielded/raw intact', async t => {
    const canary = 'CANARY_FX_731';
    const fxMsg = `ธามวางตั๋วลงบนโต๊ะ\n::cadfx1|T|ธาม|${canary}::`;
    const baseHistory = () => [
        { role: 'user', content: 'ขึ้นรถไฟ' },
        { role: 'assistant', content: fxMsg },
        { role: 'user', content: 'นายจองที่นั่งไว้เหรอ' },
    ];

    // Sentinel
    const sMsgs = [{ role: 'system', content: SENTINEL_A }, ...baseHistory(), { role: 'system', content: SENTINEL_C }];
    const sRes = applyCadenceToPromptMessages(sMsgs, { zoneA: '[ZA]', zoneC: '[ZC]' });
    assert.equal(sRes.applied, true);
    assert.equal(sRes.strippedFxCount, 1);
    assert.ok(!JSON.stringify(sMsgs).includes(canary));

    // Legacy sentinel
    const lMsgs = [{ role: 'system', content: '<!-- CADENCE:ZONE_A -->' }, ...baseHistory(), { role: 'system', content: '<!-- CADENCE:ZONE_C -->' }];
    const lRes = applyCadenceToPromptMessages(lMsgs, { zoneA: '[ZA]', zoneC: '[ZC]' });
    assert.equal(lRes.applied, true);
    assert.equal(lRes.strippedFxCount, 1);
    assert.ok(!JSON.stringify(lMsgs).includes(canary));

    // Allowed fallback
    const fMsgs = baseHistory();
    const fRes = applyCadenceToPromptMessages(fMsgs, { zoneA: '[ZA]', zoneC: '[ZC]', allowPresetFallback: true });
    assert.equal(fRes.applied, true);
    assert.equal(fRes.fallbackInjected, true);
    assert.equal(fRes.strippedFxCount, 1);
    assert.ok(!JSON.stringify(fMsgs).includes(canary));

    // Yielded non-Cadence preset (must NOT mutate)
    const yMsgs = baseHistory();
    const yBefore = JSON.stringify(yMsgs);
    const yRes = applyCadenceToPromptMessages(yMsgs, { zoneA: '[ZA]', zoneC: '[ZC]', allowPresetFallback: false });
    assert.equal(yRes.yielded, true);
    assert.equal(yRes.strippedFxCount, 0);
    assert.equal(JSON.stringify(yMsgs), yBefore);

    // Runtime dryRun and Fresh Swipe directive
    const chat = [
        { name: 'ริน', is_user: true, mes: 'ขึ้นรถไฟ' },
        { name: 'ธาม', role: 'assistant', mes: fxMsg, swipe_id: 0, swipes: [fxMsg] },
    ];
    const h = await bootCustomSession({ chat, freshSwipe: true });
    t.after(h.cleanup);

    const dryOut = h.runPrompt(baseHistory(), { dryRun: true });
    assert.ok(!JSON.stringify(dryOut).includes(canary), 'dryRun must not leak canary');
    assert.ok(chat[1].mes.includes(canary), 'raw chat[1].mes must remain untouched');

    const swipeOut = h.runPrompt(baseHistory(), { dryRun: false, genType: 'swipe' });
    assert.ok(!JSON.stringify(swipeOut).includes(canary), 'swipe + Fresh Swipe directive must not leak canary');
    assert.ok(chat[1].mes.includes(canary), 'raw chat[1].mes must remain untouched after swipe');
    assert.ok(!JSON.stringify(globalThis.Cadence.lastTrace()).includes(canary), 'lastTrace must not leak canary');
});

test('F09: internal readers and lastTrace ignore reserved fx1 trigger payloads while preserving user literal lines', async t => {
    const cleanProse = 'ธามวางแก้วกาแฟลงบนโต๊ะไม้แล้วเงียบไปครู่หนึ่ง';
    const triggerPayload = '::cadfx1|T|ธาม|As an AI language model ร่วมรัก <hud>loc: ลับ cast: เอ, บี, ซี, ดี</hud> <cad_cue>A|หลอก|ทดสอบ</cad_cue> “จะกลับไหม?”::';
    const withFx = `${cleanProse}\n${triggerPayload}`;

    // Fresh Swipe
    assert.equal(
        buildFreshSwipeDirective({ swipeIndex: 1, prevSwipeProse: withFx, entropySeed: 'deadbeef' }),
        buildFreshSwipeDirective({ swipeIndex: 1, prevSwipeProse: cleanProse, entropySeed: 'deadbeef' }),
    );

    // Anti-Rut
    const rutClean = [
        { is_user: false, mes: cleanProse },
        { is_user: true, mes: 'ว่าไง' },
        { is_user: false, mes: cleanProse },
    ];
    const rutFx = [
        { is_user: false, mes: withFx },
        { is_user: true, mes: 'ว่าไง' },
        { is_user: false, mes: withFx },
    ];
    assert.deepEqual(evaluateAntiRut({ chat: rutFx, enabled: true, turnNumber: 2 }), evaluateAntiRut({ chat: rutClean, enabled: true, turnNumber: 2 }));

    // Auto-Pacer (loc inside fx1 payload must not reset calm streak)
    const pacerClean = Array.from({ length: 7 }, (_, i) => ({ is_user: false, mes: i === 0 ? `${cleanProse}\n<hud>loc: ห้องโถง</hud>` : cleanProse }));
    const pacerFx = Array.from({ length: 7 }, (_, i) => ({
        is_user: false,
        mes: i === 0 ? `${cleanProse}\n<hud>loc: ห้องโถง</hud>` : `${cleanProse}\n::cadfx1|T|ธาม|loc: ห้องใหม่${i}::`,
    }));
    assert.deepEqual(
        evaluateAutoPacer({ chat: pacerFx, botTurnCount: 7, hudEnabled: true, chatId: 'f09-test' }),
        evaluateAutoPacer({ chat: pacerClean, botTurnCount: 7, hudEnabled: true, chatId: 'f09-test' }),
    );

    // OOC Refusal
    assert.deepEqual(detectOocRefusal(withFx), detectOocRefusal(cleanProse));

    // Intimacy Detector: assistant stripped, user untouched
    assert.equal(detectIntimacySignal([{ role: 'assistant', content: withFx }]), false);
    assert.equal(
        detectIntimacySignal([{ role: 'assistant', content: withFx }]),
        detectIntimacySignal([{ role: 'assistant', content: cleanProse }]),
    );
    const userIntimateFx = '::cadfx1|T|ธาม|ร่วมรัก::';
    assert.equal(detectIntimacySignal([{ role: 'user', content: userIntimateFx }]), true);

    // HUD / Cue / Adaptive Reasoning
    const schema = resolveHudSchema({ bundle: 'scene' });
    assert.equal(extractHudRaw(withFx, { allowedKeys: schema.keys }), extractHudRaw(cleanProse, { allowedKeys: schema.keys }));
    assert.deepEqual(extractLatestSceneCues([{ is_user: false, mes: withFx }]), extractLatestSceneCues([{ is_user: false, mes: cleanProse }]));
    const foldClean = foldChatHudState([{ is_user: false, mes: cleanProse }], schema);
    const foldFx = foldChatHudState([{ is_user: false, mes: withFx }], schema);
    assert.deepEqual(foldFx, foldClean);
    assert.deepEqual(
        resolveAdaptiveReasoning({ family: 'gemini', activeCastCount: foldFx?.scene?.cast?.active?.length || 0, lastUserMessage: 'ต่อ' }),
        resolveAdaptiveReasoning({ family: 'gemini', activeCastCount: foldClean?.scene?.cast?.active?.length || 0, lastUserMessage: 'ต่อ' }),
    );

    // Runtime lastTrace() leaks zero payload
    const h = await bootCustomSession({
        chat: [
            { name: 'ริน', is_user: true, mes: 'สวัสดี' },
            { name: 'ธาม', role: 'assistant', mes: withFx, swipe_id: 0 },
        ],
        hudBundle: 'scene',
        autoPacer: true,
        freshSwipe: true,
    });
    t.after(h.cleanup);
    h.runPrompt([{ role: 'user', content: 'สวัสดี' }, { role: 'assistant', content: withFx }, { role: 'user', content: 'ต่อ' }]);
    const traceJson = JSON.stringify(globalThis.Cadence.lastTrace());
    assert.ok(!traceJson.includes('CANARY'));
    assert.ok(!traceJson.includes('language model'));
    assert.ok(!traceJson.includes('::cadfx1|'));
});

test('F12: B25 (17B) and B26 (ประตูทิศเหนือ) stay once in assistant history across card states, sentinel/fallback, swipe, and eviction', async t => {
    const scenarios = [
        { id: 'B25', clue: '17B', swipedClue: '21C', followUp: 'นายจองที่นั่งข้างฉันไว้เหรอ' },
        { id: 'B26', clue: 'ประตูทิศเหนือ', swipedClue: 'ท่าเรือตะวันตก', followUp: 'ฉันควรไปเจอเธอตรงไหน' },
    ];

    for (const useFallback of [false, true]) {
        for (const sc of scenarios) {
            const tc = cases.fx1.find(c => c.id === sc.id);
            const fxItem = tc.items.find(it => it.source === 'fx1');
            assert.ok(tc && fxItem, `${sc.id} fixture must include an fx1 thought item`);

            const chat = [
                { name: 'ริน', is_user: true, mes: 'เริ่มฉาก' },
                { name: 'ธาม', role: 'assistant', mes: tc.raw, swipe_id: 0, swipes: [tc.raw] },
                { name: 'ริน', is_user: true, mes: sc.followUp },
            ];
            const h = await bootCustomSession({ chat, useFallback });
            t.after(h.cleanup);

            const { mesText } = h.mountRow(1, tc.raw);
            const history = () => [
                { role: 'user', content: 'เริ่มฉาก' },
                { role: 'assistant', content: chat[1].mes },
                { role: 'user', content: sc.followUp },
            ];

            // State 1: Before opening card
            const reqBefore = h.runPrompt(history());
            // Mount cards via runtime and capture after open & after re-fold
            h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
            h.flushRaf();
            const btns = mesText.querySelectorAll('.cad-imm-btn');
            assert.ok(btns.length >= 1, `${sc.id} should render interactive cards`);
            for (const btn of btns) btn.click();
            const reqOpen = h.runPrompt(history());
            for (const btn of btns) btn.click();
            const reqRefolded = h.runPrompt(history());

            const jBefore = JSON.stringify(reqBefore);
            assert.equal(JSON.stringify(reqOpen), jBefore, `${sc.id} fallback=${useFallback} open differs`);
            assert.equal(JSON.stringify(reqRefolded), jBefore, `${sc.id} fallback=${useFallback} refolded differs`);

            const assistantHist = reqBefore.filter(m => m.role === 'assistant').map(m => m.content).join('\n');
            assert.equal(assistantHist.split(sc.clue).length - 1, 1, `${sc.id} clue must appear once`);
            assert.ok(!assistantHist.includes('::cadfx1|'), `${sc.id} must not leak reserved fx1 line`);
            assert.ok(!assistantHist.includes(fxItem.text), `${sc.id} must not leak fx1 thought text`);
            assert.ok(!jBefore.includes('Persona ได้เปิดอ่าน'), `${sc.id} must not invent a Persona read event`);

            // Swipe replacement removes old clue
            const swipedRaw = tc.raw.replace(sc.clue, sc.swipedClue);
            chat[1].swipe_id = 1;
            chat[1].mes = swipedRaw;
            chat[1].swipes.push(swipedRaw);
            const reqSwiped = h.runPrompt(history());
            const swipedHist = reqSwiped.filter(m => m.role === 'assistant').map(m => m.content).join('\n');
            assert.ok(!swipedHist.includes(sc.clue), `${sc.id} old clue must not persist after swipe`);
            assert.equal(swipedHist.split(sc.swipedClue).length - 1, 1);

            // Context eviction / deleting source turn removes clue completely
            const reqEvicted = h.runPrompt([{ role: 'user', content: sc.followUp }]);
            assert.ok(!JSON.stringify(reqEvicted).includes(sc.clue));
            assert.ok(!JSON.stringify(reqEvicted).includes(sc.swipedClue));
            h.cleanup();
        }
    }
});


const eligibleFxTurn = {
    enabled: true,
    mode: 'immersive',
    singleChat: true,
    speaker: 'ธาม',
    player: 'ริน',
    lastUserMessage: 'นายจองที่นั่งข้างฉันไว้เหรอ',
    presetReady: true,
    hostSupported: true,
    genType: 'normal',
    allowThought: true,
};

test('C03/C07: optional T shares one Zone C output contract with active HUD and Cue within budget', () => {
    const fxDirective = buildFxDirective(eligibleFxTurn);
    assert.ok(fxDirective);
    const resolved = resolveEffectiveConfig({ global: { immersiveMode: 'immersive' } });
    const auto = resolveEffectiveConfig({ global: { immersiveMode: 'auto' } });
    const status = resolveHudSchema({ bundle: 'scene' });
    const disabled = { ...status, enabled: false, cueEnabled: true };
    const resolvedHud = resolveEffectiveConfig({ global: { hudBundle: 'custom', immersiveMode: 'immersive' } });
    const autoYielded = [false, true].map(cueEnabled => {
        const hud = resolveEffectiveHud({
            resolved: resolvedHud,
            settings: { hudCustom: { modules: { scene: true, cad_cue: cueEnabled } } },
            builtinEngine: { detected: true },
        });
        assert.equal(hud.autoYielded, true);
        return [hud.schema, false, cueEnabled];
    });
    assert.equal(composeZoneA(resolved), composeZoneA(auto));

    for (const [schema, hud, cue] of [
        [null, false, false],
        [disabled, false, false],
        [status, true, false],
        [{ ...status, cueEnabled: true }, true, true],
        ...autoYielded,
    ]) {
        const baseState = formatCurrentSceneState(null, schema);
        const baseline = composeZoneC(auto, { hudSchema: schema, hudStateBlock: baseState });
        const zoneC = composeZoneC(resolved, {
            hudSchema: schema,
            hudStateBlock: formatCurrentSceneState(null, schema, { fxDirective }),
            fxDirective,
        });
        assert.equal(zoneC.split('[Output Format]').length - 1, 1);
        assert.equal(zoneC.split(fxDirective).length - 1, 1);
        assert.doesNotMatch(zoneC, /::cadfx1\|[LK]\|/);
        assert.ok(Array.from(zoneC).length - Array.from(baseline).length <= 360);
        const output = zoneC.split('[Output Format]')[1];
        assert.equal(output.includes('<hud>'), hud);
        assert.equal(output.includes('<cad_cue>'), cue);
        if (hud) {
            assert.ok(output.indexOf(fxDirective) < output.indexOf('<hud>'));
            for (const key of schema.keys) assert.ok(output.includes(key + ': ...'));
        }
        if (cue) {
            assert.match(output, /Last: <cad_cue>.*A\|Move\|Subtext x3, W\|Event\|Subtext x1\)\.$/);
            assert.ok(output.indexOf(fxDirective) < output.indexOf('<cad_cue>'));
            if (hud) assert.ok(output.indexOf('</hud>\n2.') < output.indexOf('<cad_cue>'));
        }
        assert.equal(composeZoneC(resolved, {
            hudSchema: schema,
            hudStateBlock: baseState,
            fxDirective: buildFxDirective({ ...eligibleFxTurn, allowThought: false }),
        }), baseline);
        assert.equal(buildHudZoneCReminder(schema, { fxDirective: '' }), buildHudZoneCReminder(schema));
        assert.doesNotMatch(composeZoneC(resolved, { hudSchema: schema, fxDirective, isImpersonate: true }), /::cadfx1\|/);
    }
});

test('C04/C05: cooldown follows surviving assistant history and unsafe turns cannot request T', () => {
    const older = { mes: 'ร้อยแก้วเดิม' };
    const replyWithBrokenFx = { mes: 'ร้อยแก้ว\r\n  ::cadfx1|broken', is_user: false };
    const user = { mes: '::cadfx1|user', is_user: true };
    const system = { mes: '::cadfx1|system', is_system: true };
    const chat = [older, user, replyWithBrokenFx];
    const choose = (genType, history) => buildFxDirective({
        ...eligibleFxTurn, genType, chatForTurn: sliceChatForCurrentTurn(history, genType),
    });
    assert.equal(choose('normal', [...chat, user, system]), '');
    assert.ok(choose('swipe', chat));
    assert.ok(choose('regenerate', chat));
    assert.ok(choose('normal', [older, user, system]));
    assert.equal(choose('swipe', [replyWithBrokenFx, user, older]), '');
    assert.equal(getFxTurnReason({ ...eligibleFxTurn, chatForTurn: null }), 'ok');
    for (const genType of ['', 'quiet', 'impersonate', 'continue', 'greeting', 'background']) {
        assert.equal(choose(genType, [older]), '');
    }
    for (const [overrides, reason] of [
        [{ mode: 'auto' }, 'mode_inactive'],
        [{ enabled: false }, 'mode_inactive'],
        [{ singleChat: false }, 'chat_ineligible'],
        [{ speaker: 'ริน' }, 'chat_ineligible'],
        [{ speaker: 'ธาม|ริน' }, 'chat_ineligible'],
        [{ lastUserMessage: ' ' }, 'chat_ineligible'],
        [{ presetReady: false }, 'preset_unready'],
        [{ hostSupported: false }, 'host_unready'],
        [{ hasTurnOverride: true }, 'turn_override'],
        [{ allowThought: false }, 'thought_disabled'],
    ]) {
        const turn = { ...eligibleFxTurn, ...overrides };
        assert.equal(getFxTurnReason(turn), reason);
        assert.equal(buildFxDirective(turn), '');
    }
});

test('IS-07: uncertified runtime keeps Immersive on the Auto display and request path', async t => {
    const raw = cases.auto.find(entry => entry.id === 'A01').raw;
    const chat = [{ is_user: true, mes: 'ขึ้นรถกันไหม' }, { name: 'ธาม', mes: raw }];
    const session = await bootCustomSession({ chat, immersiveMode: 'immersive' });
    t.after(session.cleanup);

    assert.equal(globalThis.Cadence.getFxCapability().supported, false);
    const { mesText } = session.mountRow(1, raw);
    session.eventSource.emit(session.eventTypes.MESSAGE_RENDERED, 1);
    session.flushRaf();
    assert.equal(mesText.querySelectorAll('.cad-imm').length, 2);

    const history = [{ role: 'user', content: chat[0].mes }, { role: 'assistant', content: raw }];
    const immersive = session.runPrompt(history);
    session.stContext.extensionSettings.cadence.global.immersiveMode = 'auto';
    assert.deepEqual(immersive, session.runPrompt(history));
});

const optionalThought = /::cadfx1\|T\|name\|unspoken thought::/;
const promptText = messages => messages.map(message => message.content).join('\n');

test('C04/C05: certified test runtime gates actual prompt events and recovers after edit or delete', async t => {
    const user = { name: 'ริน', is_user: true, mes: 'ไปกันหรือยัง' };
    const reply = { name: 'ธาม', mes: 'ธามมองตั๋วรถไฟ' };
    const chat = [user, reply];
    const session = await bootCustomSession({ chat, immersiveMode: 'immersive', certifiedHost: true });
    t.after(session.cleanup);
    const { eventSource, eventTypes, stContext, runPrompt } = session;
    const history = () => chat.map(msg => ({ role: msg.is_user ? 'user' : 'assistant', content: msg.mes }));
    const send = options => promptText(runPrompt(history(), options));

    assert.equal(globalThis.Cadence.getFxCapability().supported, true);
    assert.match(send(), optionalThought, 'normal baseline on the certified test host');
    for (const genType of ['quiet', 'impersonate', 'continue']) {
        assert.doesNotMatch(send({ genType }), optionalThought, genType);
    }

    stContext.extensionPrompts = { as_you_command: { value: 'ควบคุมฉากนี้' } };
    assert.doesNotMatch(send(), optionalThought, 'active AYC');
    delete stContext.extensionPrompts;
    user.mes = '[Scene Cue: เสียงหวูดดังขึ้น]';
    const sceneBreak = send();
    assert.match(sceneBreak, /\[Scene Break Active\]/);
    assert.doesNotMatch(sceneBreak, optionalThought);
    user.mes = '.';
    const dotContinue = send();
    assert.match(dotContinue, /\[Continue Beat\]/);
    assert.doesNotMatch(dotContinue, optionalThought);
    user.mes = 'ไปกันหรือยัง';

    stContext.generate = genType => {
        assert.equal(genType, 'normal');
        assert.doesNotMatch(send({ genType }), optionalThought, 'forced OOC retry');
        assert.equal(globalThis.Cadence.lastTrace().reasoningReason, 'ooc_retry');
    };
    assert.equal(await globalThis.Cadence.cleanRetryOocRefusal(), true);
    assert.match(send(), optionalThought, 'the retry override was consumed');

    const prose = reply.mes;
    const reserved = '\n::cadfx1|T|ธาม|อยากอยู่ต่อ::';
    reply.mes = prose + reserved;
    chat.push(reply);
    assert.doesNotMatch(send(), optionalThought, 'latest assistant reply has an fx1 line');
    reply.mes = prose;
    eventSource.emit(eventTypes.MESSAGE_EDITED, 1);
    assert.match(send(), optionalThought, 'editing out the line ends the cooldown');
    reply.mes = prose + reserved;
    assert.doesNotMatch(send(), optionalThought);
    chat.pop();
    eventSource.emit(eventTypes.MESSAGE_DELETED, 1);
    assert.match(send(), optionalThought, 'deleting the reply ends the cooldown');

    stContext.chatCompletionSettings = null;
    stContext.oai_settings = null;
    assert.equal(globalThis.Cadence.getPresetStatus().known, false);
    assert.doesNotMatch(send(), optionalThought, 'unknown preset even if the hook receives sentinels');
    assert.deepEqual(runPrompt(history(), { sentinels: false }), history());
});

test('C05: typed and untyped dry runs preserve the live turn state and sampling anchor', async t => {
    const chat = [{ name: 'ริน', is_user: true, mes: 'ไปกันหรือยัง' }];
    const session = await bootCustomSession({ chat, immersiveMode: 'immersive', certifiedHost: true });
    t.after(session.cleanup);
    const { eventSource, eventTypes, stContext, runPrompt } = session;
    const history = [{ role: 'user', content: chat[0].mes }];
    const saves = [];
    for (const method of ['saveChat', 'saveMetadata', 'saveSettings', 'saveSettingsDebounced']) {
        stContext[method] = () => saves.push(method);
    }
    const snapshot = () => structuredClone({
        trace: globalThis.Cadence.lastTrace(),
        pacer: globalThis.Cadence.getPacerStatus(),
        antiRut: globalThis.Cadence.getAntiRutStatus(),
        adaptive: globalThis.Cadence.getAdaptiveReasoningStatus(),
        chat,
        metadata: stContext.chatMetadata,
        settings: stContext.extensionSettings,
        saves,
    });
    const live = runPrompt(history, { finish: false });
    assert.match(promptText(live), optionalThought);
    const baseline = snapshot();
    const sample = messages => {
        const data = { messages, model: 'gemini-2.5-pro', temperature: 0.01 };
        eventSource.emit(eventTypes.CHAT_COMPLETION_SETTINGS_READY, data);
        return data.temperature;
    };

    const typed = runPrompt(history, { dryRun: true, type: 'normal' });
    assert.deepEqual(typed, live, 'typed dry run includes the same FX prompt');
    assert.deepEqual(snapshot(), baseline);
    const otherHistory = [
        { role: 'system', content: 'Unrelated dry-run prefix' },
        { role: 'system', content: SENTINEL_A },
        ...history,
        { role: 'system', content: SENTINEL_C },
    ];
    for (const type of ['normal', undefined]) {
        const dry = runPrompt(otherHistory, { dryRun: true, type, sentinels: false });
        if (type) assert.match(promptText(dry), optionalThought);
        else assert.doesNotMatch(promptText(dry), optionalThought);
        assert.notEqual(makePromptAnchor(dry), makePromptAnchor(live));
        assert.equal(sample(dry), 0.01, 'the dry run cannot set a sampling anchor');
        assert.deepEqual(snapshot(), baseline);
    }
    assert.notEqual(sample(live), 0.01, 'the original live anchor still applies');
    eventSource.emit(eventTypes.GENERATION_ENDED);
});

function mountRhythmTab(doc) {
    // The minimal DOM does not parse HTML. Mount the overlay shell and retain
    // the rendered body so assertions inspect the actual Rhythm markup.
    const overlay = doc.createElement('div');
    overlay.id = 'cad_overlay';
    const body = doc.createElement('main');
    body.id = 'cad_ov_body';
    Object.defineProperty(body, 'innerHTML', { writable: true, value: '' });
    const preview = doc.createElement('button');
    preview.id = 'cad_toggle_preview_btn';
    body.append(preview);
    overlay.append(body);
    doc.body.append(overlay);
    return { body, preview };
}

function immersiveModeCard(body) {
    const card = body.innerHTML.split('for="cad_ov_immersiveMode"')[1];
    assert.ok(card, 'Rhythm rendered the Immersive setting');
    return card.split('<div class="cad-card cad-toggle-card">')[0];
}

test('C07: Rhythm shows Auto and preset export even when the chat is ineligible', async t => {
    const chat = [{ name: 'ธาม', mes: 'สวัสดี' }];
    const session = await bootCustomSession({ chat, immersiveMode: 'immersive' });
    t.after(session.cleanup);
    const { body } = mountRhythmTab(session.doc);
    const { stContext } = session;
    const preset = stContext.chatCompletionSettings;
    const currentScripts = preset.extensions.regex_scripts;
    for (const groupId of [undefined, 'group-1']) {
        stContext.groupId = groupId;
        preset.preset_settings_openai = 'Cadence v0.4';
        preset.extensions.regex_scripts = currentScripts.filter(script => !script.id.startsWith('cadence-fx1-'));
        globalThis.Cadence.open();
        const outdated = immersiveModeCard(body);
        assert.match(outdated, /ใช้จริง: อัตโนมัติ/);
        assert.match(outdated, /พรีเซตนี้ยังซ่อนรายละเอียดเสริมไม่ได้/);
        assert.match(outdated, /id="cad_fx_export_preset"/);

        preset.preset_settings_openai = 'Cadence v0.5';
        preset.extensions.regex_scripts = currentScripts;
        globalThis.Cadence.open();
        const unverified = immersiveModeCard(body);
        assert.match(unverified, /ใช้จริง: อัตโนมัติ/);
        assert.match(unverified, /โฮสต์นี้ยังไม่มีผลยืนยันการซ่อนระหว่างสตรีม/);
        assert.doesNotMatch(unverified, /id="cad_fx_export_preset"/);
        assert.equal(stContext.extensionSettings.cadence.global.immersiveMode, 'immersive');
    }
});

test('C07: Rhythm preview and runtime use the same cue order on actual HUD Auto-Yield', async t => {
    const chat = [{ name: 'ริน', is_user: true, mes: 'ไปกันหรือยัง' }];
    const session = await bootCustomSession({
        chat, immersiveMode: 'immersive', certifiedHost: true, hudBundle: 'custom',
    });
    t.after(session.cleanup);
    const { body, preview } = mountRhythmTab(session.doc);
    const { stContext } = session;
    stContext.characters[0].description = 'TavernHelper';
    const modules = stContext.extensionSettings.cadence.hudCustom.modules;
    modules.scene = true;
    globalThis.Cadence.open();
    assert.match(immersiveModeCard(body), /ใช้จริง: เพิ่มลูกเล่น/);
    preview.click();
    try {
        for (const cueEnabled of [false, true]) {
            modules.cad_cue = cueEnabled;
            globalThis.Cadence.open();
            const schema = globalThis.Cadence.getHudSchema();
            assert.deepEqual(schema.keys, []);
            assert.equal(schema.cueEnabled, cueEnabled);
            const messages = session.runPrompt([{ role: 'user', content: chat[0].mes }]);
            const runtime = messages.at(-1).content;
            const previewHtml = body.innerHTML.split('Zone C — Dynamic Tail')[1];
            assert.ok(previewHtml, 'Rhythm renders Zone C preview');
            for (const output of [runtime, previewHtml]) {
                assert.match(output, optionalThought);
                assert.doesNotMatch(output, /<hud>|&lt;hud&gt;|::cadfx1\|[LK]\|/);
                const cueIndex = output.indexOf(output.includes('Last: <cad_cue>') ? 'Last: <cad_cue>' : 'Last: &lt;cad_cue&gt;');
                assert.equal(cueIndex >= 0, cueEnabled);
                if (cueEnabled) assert.ok(cueIndex > output.search(optionalThought));
            }
        }
        stContext.groupId = 'group-1';
        globalThis.Cadence.open();
        assert.match(immersiveModeCard(body), /ใช้จริง: ปิด/);
        assert.doesNotMatch(body.innerHTML.split('Zone C — Dynamic Tail')[1], optionalThought);
    } finally {
        preview.click();
    }
});

test('IS-08a: reading a notification is local to the active Swipe and keeps the prose in the prompt', async t => {
    const first = 'ข้อความจากธามระบุว่า “ถึงชานชาลาแล้ว”';
    const second = 'ข้อความจากธามระบุว่า "อยู่หน้าป้อมยาม"';
    const reply = { name: 'ธาม', mes: first, swipe_id: 0, swipes: [first, second] };
    const chat = [{ is_user: true, mes: 'รออยู่ที่ไหน' }, reply];
    const h = await bootCustomSession({ chat });
    t.after(h.cleanup);
    const { doc, eventSource, eventTypes, stContext, runPrompt } = h;
    const { mesText } = h.mountRow(1, first);
    const original = mesText.querySelector('p');
    const composer = doc.createElement('textarea');
    composer.id = 'send_textarea';
    composer.value = 'ข้อความที่ยังพิมพ์อยู่';
    doc.body.append(composer);
    const history = () => [{ role: 'user', content: chat[0].mes }, { role: 'assistant', content: reply.mes }];
    const before = runPrompt(history());

    eventSource.emit(eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf();
    const card = mesText.querySelector('.cad-imm');
    assert.equal(mesText.querySelectorAll('.cad-imm').length, 1);
    assert.equal(card.dataset.kind, 'phone');
    const button = card.querySelector('button');
    const panel = card.querySelector('.cad-imm-panel');
    assert.equal(panel.hidden, true);
    assert.equal(panel.textContent, '');
    assert.equal(button.textContent, 'ดูการแจ้งเตือน');

    const sideEffects = [];
    for (const method of ['saveChat', 'saveMetadata', 'saveSettings', 'saveSettingsDebounced',
        'generate', 'generateRaw', 'sendRequest', 'executeSlashCommandsWithOptions']) {
        stContext[method] = () => sideEffects.push(method);
    }
    const emit = eventSource.emit;
    eventSource.emit = (...args) => { sideEffects.push(args[0]); return emit(...args); };
    const fetch = globalThis.fetch;
    globalThis.fetch = (...args) => { sideEffects.push('fetch'); return fetch(...args); };
    try {
        button.click();
        assert.equal(panel.textContent, 'ถึงชานชาลาแล้ว');
        assert.equal(panel.hidden, false);
        assert.match(button.textContent, /จากธาม$/);
        mesText.querySelector('.cad-imm-original').click();
        assert.equal(original.parentNode, mesText);
        assert.equal(original.textContent, first);
        assert.equal(original.classList.contains('cad-imm-folded'), false);
        mesText.querySelector('.cad-imm-original').click();
        assert.equal(panel.textContent, '');
        button.click();
        assert.equal(panel.textContent, 'ถึงชานชาลาแล้ว');
        assert.equal(reply.mes, first);
        assert.equal(composer.value, 'ข้อความที่ยังพิมพ์อยู่');
        assert.deepEqual(sideEffects, []);
    } finally {
        globalThis.fetch = fetch;
        eventSource.emit = emit;
    }
    assert.deepEqual(runPrompt(history()), before);
    assert.equal(before.find(message => message.role === 'assistant').content, first);

    reply.swipe_id = 1;
    reply.mes = second;
    original.textContent = second;
    eventSource.emit(eventTypes.MESSAGE_SWIPED, 1);
    h.flushRaf();
    const nextCard = mesText.querySelector('.cad-imm');
    assert.notEqual(nextCard, card);
    assert.equal(nextCard.querySelector('.cad-imm-panel').textContent, '');
    nextCard.querySelector('button').click();
    assert.equal(nextCard.querySelector('.cad-imm-panel').textContent, 'อยู่หน้าป้อมยาม');
    const assistant = runPrompt(history()).find(message => message.role === 'assistant');
    assert.equal(assistant.content, second);
});

test('IS-08a: camera style folds and restores a notification while leaving thought prose visible', async t => {
    const thought = 'ธามคิดในใจว่า “ยังพอมีเวลา”';
    const phone = 'ข้อความจากธามระบุว่า “รถออกหกโมง”';
    const raw = [thought, phone].join('\n\n');
    const reply = { name: 'ธาม', mes: raw };
    const chat = [{ is_user: true, mes: 'รถออกกี่โมง' }, reply];
    const h = await bootCustomSession({ chat, writingStyle: 'camera' });
    t.after(h.cleanup);
    const { mesText } = h.mountRow(1, raw);
    const [thoughtParagraph, phoneParagraph] = mesText.querySelectorAll('p');
    assert.equal(globalThis.Cadence.getEffectiveConfig().effective.writingStyle, 'camera');

    h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf();
    const cards = mesText.querySelectorAll('.cad-imm');
    assert.deepEqual(cards.map(card => card.dataset.kind), ['phone']);
    assert.equal(thoughtParagraph.classList.contains('cad-imm-folded'), false);
    assert.equal(thoughtParagraph.textContent, thought);
    assert.equal(phoneParagraph.classList.contains('cad-imm-folded'), true);

    cards[0].querySelector('button').click();
    const panel = cards[0].querySelector('.cad-imm-panel');
    assert.equal(panel.hidden, false);
    assert.equal(panel.textContent, 'รถออกหกโมง');
    mesText.querySelector('.cad-imm-original').click();
    assert.equal(phoneParagraph.classList.contains('cad-imm-folded'), false);
    assert.equal(phoneParagraph.textContent, phone);
    assert.equal(thoughtParagraph.classList.contains('cad-imm-folded'), false);
    assert.deepEqual(mesText.querySelectorAll('p'), [thoughtParagraph, phoneParagraph]);
    assert.equal(reply.mes, raw);
});

test('IS-08b: photo and decree reveal current Swipe text without altering history or calling a service', async t => {
    const photo = 'หลังภาพเขียนว่า “ท่าเรือเก่า ฤดูฝนปีนั้น”';
    const decree = 'ในราชโองการเขียนว่า "ให้เปิดประตูเมืองยามรุ่งสาง"';
    const reply = { name: 'ธาม', mes: photo, swipe_id: 0, swipes: [photo, decree] };
    const chat = [{ is_user: true, mes: 'ขออ่านข้อความหน่อย' }, reply];
    const h = await bootCustomSession({ chat, writingStyle: 'camera' });
    t.after(h.cleanup);
    const { eventSource, eventTypes, runPrompt, stContext } = h;
    const { mesText } = h.mountRow(1, photo);
    const original = mesText.querySelector('p');
    const history = () => [{ role: 'user', content: chat[0].mes }, { role: 'assistant', content: reply.mes }];
    const sideEffects = [];
    for (const method of ['saveChat', 'saveMetadata', 'generate', 'generateRaw', 'sendRequest', 'executeSlashCommandsWithOptions']) {
        stContext[method] = () => sideEffects.push(method);
    }
    const request = globalThis.fetch;
    globalThis.fetch = () => {
        sideEffects.push('fetch');
        return Promise.resolve({ ok: false });
    };
    try {
        for (const [index, kind, raw, text] of [
            [0, 'photo', photo, 'ท่าเรือเก่า ฤดูฝนปีนั้น'],
            [1, 'decree', decree, 'ให้เปิดประตูเมืองยามรุ่งสาง'],
        ]) {
            reply.swipe_id = index;
            reply.mes = raw;
            original.textContent = raw;
            eventSource.emit(index === 0 ? eventTypes.MESSAGE_RENDERED : eventTypes.MESSAGE_SWIPED, 1);
            h.flushRaf();
            const cards = mesText.querySelectorAll('.cad-imm');
            assert.deepEqual(cards.map(card => card.dataset.kind), [kind]);
            const card = cards[0];
            const panel = card.querySelector('.cad-imm-panel');
            assert.equal(panel.hidden, true);
            assert.equal(panel.textContent, '');
            assert.equal(original.classList.contains('cad-imm-folded'), true);

            const before = runPrompt(history());
            card.querySelector('button').click();
            assert.equal(panel.textContent, text);
            assert.equal(panel.hidden, false);
            assert.equal(card.querySelector('img, picture, image, iframe, canvas'), null);
            assert.deepEqual(runPrompt(history()), before);
            assert.equal(before.find(message => message.role === 'assistant').content, raw);

            mesText.querySelector('.cad-imm-original').click();
            assert.equal(original.classList.contains('cad-imm-folded'), false);
            assert.equal(original.textContent, raw);
            assert.equal(reply.mes, raw);
        }
        assert.deepEqual(sideEffects, []);
    } finally {
        globalThis.fetch = request;
    }
});

test('C06: measure optional T overhead with 24 simulated replies and no model calls', t => {
    const samples = [
        ['ธามเลื่อนตั๋วมาข้างแก้ว\n::cadfx1|T|ธาม|อยากให้รินอยู่ต่อ::', true],
        ['ฝนตกหนักขึ้น', false],
        ['ประตูกำลังจะปิด\n::cadfx1|T|ธาม|ยังไม่จบ', false],
        ['ธามก้าวขึ้นรถไฟ', false],
    ];
    const totals = { allowed: 0, produced: 0, malformed: 0, inputCodePoints: 0, outputCodePoints: 0 };
    const context = { speaker: 'ธาม', player: 'ริน', allowThought: true };
    let chatForTurn = [];
    for (let i = 0; i < 24; i++) {
        const [raw, valid] = samples[i % samples.length];
        const directive = buildFxDirective({ ...eligibleFxTurn, chatForTurn });
        const stripped = stripFxLines(raw);
        const produced = raw !== stripped;
        const accepted = parseImmersive(raw, context).items.some(item => item.source === 'fx1');
        assert.equal(accepted, valid);
        assert.ok(!produced || directive);
        if (directive) {
            totals.allowed++;
            totals.inputCodePoints += Array.from(buildHudZoneCReminder(null, { fxDirective: directive })).length;
        }
        if (produced) {
            totals.produced++;
            totals.outputCodePoints += Array.from(raw).length - Array.from(stripped).length;
            if (!accepted) totals.malformed++;
        }
        chatForTurn = [...chatForTurn, { mes: raw }];
    }
    assert.equal(totals.allowed, 12);
    assert.equal(totals.produced, 12);
    assert.equal(totals.malformed, 6);
    assert.ok(totals.inputCodePoints / totals.allowed <= 360);
    t.diagnostic(JSON.stringify(totals));
});
