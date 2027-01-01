import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeSettings } from '../lib.js';
import { SENTINEL_A, SENTINEL_C, buildProviderPreset } from '../prompts.js';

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
