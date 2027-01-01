import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeSettings, applyCadenceToPromptMessages } from '../lib.js';
import { SENTINEL_A, SENTINEL_C, buildProviderPreset } from '../prompts.js';
import {
    FX1_HIDE_DISPLAY_REGEX_ID,
    FX1_STRIP_PROMPT_REGEX_ID,
    FX1_STRIP_FIND_REGEX,
    FX1_PRESET_REGEX_SCRIPTS,
    stripFxLines,
    stripFxFromPromptMessages,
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
            if (this.hidden || this.classList.contains('cad-hud-masked')) return [];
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
        display: el.hidden || (el.localName === 'p' && el.classList.contains('cad-imm-folded')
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
