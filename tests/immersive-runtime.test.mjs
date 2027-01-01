import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    TOGGLE_DEFS,
    RHYTHM_TOGGLE_KEYS,
    DEFAULT_GLOBAL_TOGGLES,
    INHERIT,
    sanitizeToggleLayer,
    sanitizeSettings,
    resolveEffectiveConfig,
    resolveScopeDisplayValue,
    resolveParentScopeValue,
} from '../lib.js';
import { SENTINEL_A, SENTINEL_C, buildProviderPreset } from '../prompts.js';
import { disposeImmersive, maskFxInElement, clearFxMasks } from '../immersive-view.js';
import { parseImmersive, resolveFxHostSupport, DEFAULT_FX_HOST_CERTIFICATION } from '../immersive.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

function parseSimpleSelector(sel) {
    const s = sel.trim();
    if (!s) return null;
    if (s.includes(':not(')) {
        const idx = s.indexOf(':not(');
        const end = s.indexOf(')', idx);
        const before = s.slice(0, idx) + s.slice(end + 1);
        const inner = s.slice(idx + 5, end);
        return el => matchesCompound(el, before) && !matchesCompound(el, inner);
    }
    return el => matchesCompound(el, s);
}

function matchesCompound(el, sel) {
    if (!el || el.nodeType !== 1) return false;
    const s = sel.trim();
    if (!s) return true;
    const parts = s.match(/([.#]?[\w-]+|\[[^\]]+\]|\*)/g) || [];
    for (const part of parts) {
        if (part === '*') continue;
        if (part.startsWith('#')) {
            if (el.id !== part.slice(1)) return false;
        } else if (part.startsWith('.')) {
            if (!el.classList.contains(part.slice(1))) return false;
        } else if (part.startsWith('[')) {
            const m = part.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
            if (!m) return false;
            const [, attr, val] = m;
            if (!el.hasAttribute(attr)) return false;
            if (val !== undefined && el.getAttribute(attr) !== val) return false;
        } else if (el.localName !== part.toLowerCase()) {
            return false;
        }
    }
    return true;
}

function matchesSelector(el, selectorList) {
    if (!el || el.nodeType !== 1) return false;
    for (const rawSel of String(selectorList).split(',')) {
        const tokens = rawSel.trim().split(/\s+/).filter(Boolean);
        if (!tokens.length) continue;
        const tail = parseSimpleSelector(tokens[tokens.length - 1]);
        if (!tail || !tail(el)) continue;
        let ok = true;
        let cursor = el.parentElement;
        for (let i = tokens.length - 2; i >= 0; i--) {
            const fn = parseSimpleSelector(tokens[i]);
            let found = false;
            while (cursor) {
                if (fn && fn(cursor)) { found = true; cursor = cursor.parentElement; break; }
                cursor = cursor.parentElement;
            }
            if (!found) { ok = false; break; }
        }
        if (ok) return true;
    }
    return false;
}

function createFakeDom(docRef) {
    let activeEl = null;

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

    const toAttr = prop => 'data-' + String(prop).replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`);

    class FakeNode {
        constructor(nodeType) {
            this.nodeType = nodeType;
            this.parentNode = null;
            this.ownerDocument = docRef();
        }
        get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
        get isConnected() {
            let cur = this;
            while (cur) {
                if (cur === this.ownerDocument?.documentElement) return true;
                cur = cur.parentNode;
            }
            return false;
        }
        get nextSibling() {
            if (!this.parentNode) return null;
            const list = this.parentNode.childNodes;
            const idx = list.indexOf(this);
            return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null;
        }
        get previousSibling() {
            if (!this.parentNode) return null;
            const list = this.parentNode.childNodes;
            const idx = list.indexOf(this);
            return idx > 0 ? list[idx - 1] : null;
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
            const idx = this.parentNode.childNodes.indexOf(this);
            if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
            this.parentNode = null;
        }
        after(...nodes) {
            if (!this.parentNode) return;
            const list = this.parentNode.childNodes;
            const idx = list.indexOf(this);
            if (idx < 0) return;
            const insert = [];
            for (const n of nodes) {
                const node = typeof n === 'string' ? new FakeText(n) : n;
                node.remove();
                node.parentNode = this.parentNode;
                insert.push(node);
            }
            list.splice(idx + 1, 0, ...insert);
        }
    }

    class FakeText extends FakeNode {
        constructor(text = '') {
            super(3);
            this.data = String(text);
        }
        get nodeValue() { return this.data; }
        set nodeValue(v) { this.data = String(v ?? ''); }
        get textContent() { return this.data; }
        set textContent(v) { this.data = String(v ?? ''); }
    }

    class FakeElement extends FakeNode {
        constructor(tagName) {
            super(1);
            this.localName = String(tagName).toLowerCase();
            this.tagName = String(tagName).toUpperCase();
            this.childNodes = [];
            this._attrs = new Map();
            this._listeners = new Map();
            this.listenerCounts = new Map();
            this.classList = new FakeClassList(this);
            this.style = {
                _vars: new Map(),
                setProperty: (k, v) => { this.style._vars.set(k, String(v)); },
                getPropertyValue: k => this.style._vars.get(k) || '',
                removeProperty: k => { this.style._vars.delete(k); },
            };
            this.isContentEditable = false;
            this.scrollHeight = 100;
            this.clientHeight = 100;
            this.scrollTop = 0;
            this.value = '';
            this.checked = false;
            this.disabled = false;
            this.dataset = new Proxy({}, {
                get: (_t, prop) => this._attrs.get(toAttr(prop)),
                set: (_t, prop, val) => { this._attrs.set(toAttr(prop), String(val)); return true; },
                deleteProperty: (_t, prop) => { this._attrs.delete(toAttr(prop)); return true; },
                has: (_t, prop) => this._attrs.has(toAttr(prop)),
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
        get nextElementSibling() {
            let cur = this.nextSibling;
            while (cur && cur.nodeType !== 1) cur = cur.nextSibling;
            return cur;
        }
        get previousElementSibling() {
            let cur = this.previousSibling;
            while (cur && cur.nodeType !== 1) cur = cur.previousSibling;
            return cur;
        }
        get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
        set textContent(v) {
            for (const c of this.childNodes) c.parentNode = null;
            this.childNodes = [];
            const str = String(v ?? '');
            if (str) {
                const t = new FakeText(str);
                t.parentNode = this;
                this.childNodes.push(t);
            }
        }
        get innerHTML() { return this._innerHTML ?? this.textContent; }
        set innerHTML(v) {
            this._innerHTML = String(v ?? '');
            if (!this._innerHTML) this.textContent = '';
        }
        getAttribute(name) { return this._attrs.has(name) ? this._attrs.get(name) : null; }
        setAttribute(name, val) { this._attrs.set(name, String(val)); }
        removeAttribute(name) { this._attrs.delete(name); }
        hasAttribute(name) { return this._attrs.has(name); }
        append(...nodes) {
            for (const n of nodes) {
                const node = typeof n === 'string' ? new FakeText(n) : n;
                node.remove();
                node.parentNode = this;
                this.childNodes.push(node);
            }
        }
        prepend(...nodes) {
            const insert = nodes.map(n => {
                const node = typeof n === 'string' ? new FakeText(n) : n;
                node.remove();
                node.parentNode = this;
                return node;
            });
            this.childNodes.unshift(...insert);
        }
        replaceChildren(...nodes) {
            for (const c of this.childNodes) c.parentNode = null;
            this.childNodes = [];
            this.append(...nodes);
        }
        closest(selector) {
            let cur = this;
            while (cur) {
                if (matchesSelector(cur, selector)) return cur;
                cur = cur.parentElement;
            }
            return null;
        }
        matches(selector) { return matchesSelector(this, selector); }
        querySelectorAll(selector) {
            const out = [];
            const walk = node => {
                for (const child of node.childNodes) {
                    if (child.nodeType === 1) {
                        if (matchesSelector(child, selector)) out.push(child);
                        walk(child);
                    }
                }
            };
            walk(this);
            return out;
        }
        querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
        getClientRects() {
            if (this.hidden || this.classList.contains('cad-hud-masked') || this.classList.contains('cad-fx-masked')) return [];
            if (this.localName === 'p' && this.classList.contains('cad-imm-folded')
                && this.nextSibling?.classList?.contains('cad-imm') && !this.nextSibling.hidden) return [];
            return [{ width: 120, height: 44, top: 0, bottom: 44, left: 0, right: 120 }];
        }
        getBoundingClientRect() {
            const rects = this.getClientRects();
            return rects[0] || { width: 0, height: 0, top: 0, bottom: 0, left: 0, right: 0 };
        }
        focus() { activeEl = this; }
        blur() { if (activeEl === this) activeEl = null; }
        addEventListener(type, fn) {
            if (!this._listeners.has(type)) this._listeners.set(type, new Set());
            const set = this._listeners.get(type);
            if (!set.has(fn)) {
                set.add(fn);
                this.listenerCounts.set(type, set.size);
            }
        }
        removeEventListener(type, fn) {
            const set = this._listeners.get(type);
            if (!set) return;
            set.delete(fn);
            this.listenerCounts.set(type, set.size);
        }
        totalListenerCount(type) {
            return type ? (this._listeners.get(type)?.size || 0)
                : [...this._listeners.values()].reduce((sum, s) => sum + s.size, 0);
        }
        dispatchEvent(rawEvent) {
            let stopped = false;
            const event = {
                type: rawEvent.type,
                key: rawEvent.key,
                bubbles: rawEvent.bubbles !== false,
                defaultPrevented: false,
                target: this,
                currentTarget: this,
                isComposing: Boolean(rawEvent.isComposing),
                altKey: Boolean(rawEvent.altKey),
                ctrlKey: Boolean(rawEvent.ctrlKey),
                metaKey: Boolean(rawEvent.metaKey),
                shiftKey: Boolean(rawEvent.shiftKey),
                repeat: Boolean(rawEvent.repeat),
                preventDefault() { this.defaultPrevented = true; },
                stopPropagation() { stopped = true; },
            };
            let cur = this;
            while (cur && !stopped) {
                event.currentTarget = cur;
                const set = cur._listeners?.get(event.type);
                if (set) for (const fn of [...set]) fn.call(cur, event);
                if (!event.bubbles) break;
                cur = cur.parentNode;
            }
            return !event.defaultPrevented;
        }
        click() {
            this.dispatchEvent({ type: 'click', bubbles: true });
        }
    }

    const docEl = new FakeElement('html');
    const body = new FakeElement('body');
    const head = new FakeElement('head');
    docEl.append(head, body);

    const doc = {
        readyState: 'complete',
        documentElement: docEl,
        body,
        head,
        visibilityState: 'visible',
        defaultView: globalThis,
        get activeElement() { return activeEl; },
        createElement: tag => new FakeElement(tag),
        createElementNS: (_ns, tag) => new FakeElement(tag),
        createTextNode: text => new FakeText(text),
        getElementById: id => docEl.querySelector(`#${id}`),
        querySelector: sel => docEl.querySelector(sel),
        querySelectorAll: sel => docEl.querySelectorAll(sel),
        addEventListener() {},
        removeEventListener() {},
    };
    docEl.ownerDocument = doc;
    body.ownerDocument = doc;
    head.ownerDocument = doc;
    return { doc, FakeElement, FakeText };
}

function makeMessageRow(doc, mesid, text, { isUser = false, isSystem = false, paragraphs = null } = {}) {
    const row = doc.createElement('div');
    row.className = 'mes';
    row.setAttribute('mesid', String(mesid));
    if (isUser) row.setAttribute('is_user', 'true');
    if (isSystem) row.setAttribute('is_system', 'true');
    const mesText = doc.createElement('div');
    mesText.className = 'mes_text';
    const blocks = paragraphs || String(text ?? '').split(/\r?\n[ \t]*\r?\n/);
    for (const block of blocks) {
        const p = doc.createElement('p');
        p.textContent = block;
        mesText.append(p);
    }
    row.append(mesText);
    return { row, mesText };
}

async function createRuntimeHarness({
    immersiveMode = 'auto',
    writingStyle = 'card',
    hudBundle = 'off',
    hudTheme = 'clean',
    preset = buildProviderPreset('core'),
    chatId = 'chat-1',
    botKey = 'tham.png',
    botName = 'ธาม',
    playerName = 'ริน',
    groupId = '',
    chat = [],
    tauriSurface = null,
} = {}) {
    let docRef = null;
    const { doc, FakeElement, FakeText } = createFakeDom(() => docRef);
    docRef = doc;

    const chatHost = doc.createElement('div');
    chatHost.id = 'sheld';
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    chatHost.append(chatEl);
    doc.body.append(chatHost);

    const listeners = new Map();
    const observers = [];
    const rafQueue = [];
    let rafIdSeq = 1;
    let fakeNow = 0;
    let nowStep = 0;

    const eventTypes = {
        MESSAGE_SENT: 'MESSAGE_SENT',
        GENERATION_STARTED: 'GENERATION_STARTED',
        STREAM_TOKEN_RECEIVED: 'STREAM_TOKEN_RECEIVED',
        GENERATION_ENDED: 'GENERATION_ENDED',
        GENERATION_STOPPED: 'GENERATION_STOPPED',
        CHAT_COMPLETION_PROMPT_READY: 'CHAT_COMPLETION_PROMPT_READY',
        CHAT_COMPLETION_SETTINGS_READY: 'CHAT_COMPLETION_SETTINGS_READY',
        MESSAGE_RECEIVED: 'MESSAGE_RECEIVED',
        CHARACTER_MESSAGE_RENDERED: 'CHARACTER_MESSAGE_RENDERED',
        MESSAGE_RENDERED: 'MESSAGE_RENDERED',
        MESSAGE_UPDATED: 'MESSAGE_UPDATED',
        MESSAGE_EDITED: 'MESSAGE_EDITED',
        MESSAGE_SWIPED: 'MESSAGE_SWIPED',
        MESSAGE_DELETED: 'MESSAGE_DELETED',
        MORE_MESSAGES_LOADED: 'MORE_MESSAGES_LOADED',
        OAI_PRESET_CHANGED_AFTER: 'OAI_PRESET_CHANGED_AFTER',
        CONNECTION_PROFILE_LOADED: 'CONNECTION_PROFILE_LOADED',
        SETTINGS_UPDATED: 'SETTINGS_UPDATED',
        PERSONA_CHANGED: 'PERSONA_CHANGED',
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
        count(name) { return listeners.get(name)?.length || 0; },
    };

    const stContext = {
        extensionSettings: {
            cadence: sanitizeSettings({
                enabled: true,
                autoPacer: false,
                global: { immersiveMode, writingStyle, hudBundle, hudTheme },
            }),
        },
        chatMetadata: { cadence: { beatMode: 'auto', toggles: {} } },
        chat,
        chatCompletionSettings: preset,
        oai_settings: preset,
        groupId,
        characterId: 0,
        characters: [{ avatar: botKey, name: botName }],
        groups: groupId ? [{ id: groupId, name: 'กลุ่มทดสอบ' }] : [],
        name1: playerName,
        name2: botName,
        mainApi: 'openai',
        getChatCompletionModel: () => 'gemini-2.5-pro',
        getCurrentChatId: () => chatId,
        saveSettingsDebounced() {},
        saveMetadata() {},
        saveChat() {},
        eventSource,
        eventTypes,
    };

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
        performance: globalThis.performance,
        SillyTavern: globalThis.SillyTavern,
        __TAURITAVERN__: globalThis.__TAURITAVERN__,
        fetch: globalThis.fetch,
        toastr: globalThis.toastr,
        Cadence: globalThis.Cadence,
        consoleWarn: console.warn,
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
    globalThis.requestAnimationFrame = fn => {
        const id = rafIdSeq++;
        rafQueue.push({ id, fn });
        return id;
    };
    globalThis.cancelAnimationFrame = id => {
        const idx = rafQueue.findIndex(x => x.id === id);
        if (idx >= 0) rafQueue.splice(idx, 1);
    };
    globalThis.MutationObserver = class FakeMutationObserver {
        constructor(cb) { this.cb = cb; this.target = null; this.disconnected = false; observers.push(this); }
        observe(target) { this.target = target; this.disconnected = false; }
        disconnect() { this.disconnected = true; }
    };
    globalThis.getComputedStyle = el => {
        const hidden = el.hidden
            || el.classList.contains('cad-hud-masked')
            || el.classList.contains('cad-fx-masked')
            || (el.localName === 'p' && el.classList.contains('cad-imm-folded')
                && el.nextSibling?.classList?.contains('cad-imm') && !el.nextSibling.hidden);
        return {
            display: hidden ? 'none' : 'block',
            visibility: 'visible',
            opacity: '1',
            pointerEvents: 'auto',
        };
    };
    globalThis.performance = {
        now: () => {
            const cur = fakeNow;
            fakeNow += nowStep;
            return cur;
        },
    };
    globalThis.SillyTavern = { getContext: () => stContext };
    globalThis.__TAURITAVERN__ = tauriSurface ? { api: { chatSurface: tauriSurface } } : undefined;
    globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
    globalThis.toastr = { info() {}, warning() {}, success() {}, error() {} };

    let initFn = null;
    globalThis.jQuery = fn => { initFn = fn; };

    const mod = await import(`../index.js?imm_rt=${Date.now()}_${Math.random()}`);
    if (typeof initFn === 'function') initFn();

    const flushRaf = (steps = 1) => {
        let ran = 0;
        for (let i = 0; i < steps; i++) {
            const batch = rafQueue.splice(0, rafQueue.length);
            if (!batch.length) break;
            for (const entry of batch) { entry.fn(); ran++; }
        }
        return ran;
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
        globalThis.performance = prev.performance;
        globalThis.SillyTavern = prev.SillyTavern;
        if (prev.__TAURITAVERN__ === undefined) delete globalThis.__TAURITAVERN__;
        else globalThis.__TAURITAVERN__ = prev.__TAURITAVERN__;
        globalThis.fetch = prev.fetch;
        globalThis.toastr = prev.toastr;
        globalThis.Cadence = prev.Cadence;
        console.warn = prev.consoleWarn;
    };

    return {
        doc, chatHost, chatEl, stContext, eventSource, eventTypes,
        observers, rafQueue, flushRaf, mod, FakeElement, FakeText,
        advanceNow: ms => { fakeNow += ms; },
        setNowStep: ms => { nowStep = ms; },
        setChatId: id => { chatId = id; },
        setGroupId: id => { groupId = id; stContext.groupId = id; },
        setChatEl: el => { chatEl.remove(); chatHost.append(el); },
        cleanup,
    };
}

test('S01: 3-tier immersiveMode defaults off, accepts opt-in immersive, ignores Pre-Flight, and registers FILES', () => {
    const def = TOGGLE_DEFS.find(d => d.key === 'immersiveMode');
    assert.ok(def);
    assert.deepEqual(def.options.map(o => o.value), ['off', 'auto', 'immersive']);
    assert.equal(def.options.find(o => o.value === 'auto')?.desc, 'พับเฉพาะข้อความที่มีอยู่แล้วหลังบอทตอบจบ ไม่เพิ่มโทเค็น ระหว่างพิมพ์อาจเห็นต้นฉบับ');
    assert.ok(RHYTHM_TOGGLE_KEYS.includes('immersiveMode'));
    assert.equal(DEFAULT_GLOBAL_TOGGLES.immersiveMode, 'off');

    assert.equal(sanitizeToggleLayer({}, { isGlobal: true }).immersiveMode, 'off');
    assert.equal(sanitizeToggleLayer({ immersiveMode: 'immersive' }, { isGlobal: true }).immersiveMode, 'immersive');
    assert.equal(sanitizeToggleLayer({}, { isGlobal: false }).immersiveMode, INHERIT);
    assert.equal(sanitizeToggleLayer({ immersiveMode: 'immersive' }, { isGlobal: false }).immersiveMode, 'immersive');

    const effBotOff = resolveEffectiveConfig({
        global: { immersiveMode: 'auto' },
        bot: { immersiveMode: 'off' },
        chat: { immersiveMode: INHERIT },
    });
    assert.equal(effBotOff.effective.immersiveMode, 'off');
    assert.equal(effBotOff.sources.immersiveMode, 'bot');
    assert.equal(resolveScopeDisplayValue('immersiveMode', {
        scope: 'chat',
        globalToggles: { immersiveMode: 'auto' },
        botToggles: { immersiveMode: 'off' },
        chatToggles: { immersiveMode: INHERIT },
    }), 'off');
    assert.equal(resolveParentScopeValue('immersiveMode', {
        scope: 'chat',
        globalToggles: { immersiveMode: 'auto' },
        botToggles: { immersiveMode: 'off' },
    }), 'off');

    const effChatAuto = resolveEffectiveConfig({
        global: { immersiveMode: 'auto' },
        bot: { immersiveMode: 'off' },
        chat: { immersiveMode: 'auto' },
    });
    assert.equal(effChatAuto.effective.immersiveMode, 'auto');
    assert.equal(effChatAuto.sources.immersiveMode, 'chat');

    const indexSrc = read('index.js');
    assert.match(indexSrc, /const FILES = \[[\s\S]*?'immersive\.js'[\s\S]*?'immersive-view\.js'[\s\S]*?\];/);
    const uiSrc = read('ui.js');
    assert.match(uiSrc, /const \{ courtRegister, immersiveMode: _ignoreImmersive, \.\.\.otherToggles \} = r\.toggles;/);
});

test('D05: Swipe 0->1->0 and regenerate with identical text resets card collapsed and reads msg.mes only', async t => {
    const text0 = 'ธามคิดในใจว่า “อย่าเพิ่งไป”';
    const text1 = 'ในจดหมายเขียนว่า “เจอที่ชานชาลา 3”';
    const msg = { name: 'ธาม', role: 'assistant', mes: text0, swipe_id: 0, swipes: [text0, text1] };
    const h = await createRuntimeHarness({
        chat: [{ name: 'ริน', is_user: true, mes: 'เริ่ม' }, msg],
    });
    t.after(h.cleanup);

    const { mesText } = makeMessageRow(h.doc, 1, text0);
    h.chatEl.append(mesText.parentElement);
    h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf(3);

    const card0 = mesText.querySelector('.cad-imm');
    assert.ok(card0);
    assert.equal(card0.dataset.kind, 'thought');
    card0.querySelector('button').click();
    assert.equal(card0.querySelector('.cad-imm-panel').textContent, 'อย่าเพิ่งไป');

    // Switch to swipe 1 (reads msg.mes, not swipes.at(-1))
    msg.swipe_id = 1;
    msg.mes = text1;
    mesText.replaceChildren();
    const p1 = h.doc.createElement('p');
    p1.textContent = text1;
    mesText.append(p1);
    h.eventSource.emit(h.eventTypes.MESSAGE_SWIPED, 1);
    h.flushRaf(3);
    assert.equal(mesText.querySelector('.cad-imm').dataset.kind, 'letter');
    assert.equal(mesText.querySelector('.cad-imm-panel').textContent, '');

    // Switch back to swipe 0 — starts collapsed even though swipes.at(-1) is text1
    msg.swipe_id = 0;
    msg.mes = text0;
    mesText.replaceChildren();
    const p0 = h.doc.createElement('p');
    p0.textContent = text0;
    mesText.append(p0);
    h.eventSource.emit(h.eventTypes.MESSAGE_SWIPED, 1);
    h.flushRaf(3);
    assert.equal(mesText.querySelector('.cad-imm').dataset.kind, 'thought');
    assert.equal(mesText.querySelector('.cad-imm-panel').hidden, true);
    assert.equal(mesText.querySelector('.cad-imm-panel').textContent, '');

    // Open and regenerate with identical prose + new swipe_id -> resets collapsed
    mesText.querySelector('.cad-imm button').click();
    assert.equal(mesText.querySelector('.cad-imm-panel').textContent, 'อย่าเพิ่งไป');
    msg.swipe_id = 2;
    h.eventSource.emit(h.eventTypes.GENERATION_STARTED, 'regenerate', {}, false);
    assert.equal(mesText.querySelector('.cad-imm'), null);
    h.eventSource.emit(h.eventTypes.GENERATION_ENDED);
    h.flushRaf(3);
    assert.equal(mesText.querySelector('.cad-imm-panel').hidden, true);
});

test('D06: edit mode, delete index shift, and CHAT_CHANGED epoch cancellation', async t => {
    const t1 = 'ธามคิดในใจว่า “รอฉันด้วย”';
    const t2 = 'บนตั๋วรถไฟเขียนว่า “17B”';
    const h = await createRuntimeHarness({
        chat: [
            { name: 'ริน', is_user: true, mes: 'สวัสดี' },
            { name: 'ธาม', role: 'assistant', mes: t1, swipe_id: 0 },
            { name: 'ธาม', role: 'assistant', mes: t2, swipe_id: 0 },
        ],
    });
    t.after(h.cleanup);

    const r1 = makeMessageRow(h.doc, 1, t1);
    const r2 = makeMessageRow(h.doc, 2, t2);
    h.chatEl.append(r1.row, r2.row);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.flushRaf(3);
    assert.equal(r1.mesText.querySelector('.cad-imm').dataset.kind, 'thought');
    assert.equal(r2.mesText.querySelector('.cad-imm').dataset.kind, 'ticket');

    // Editing disposes card and skips re-fold while editing
    r1.row.classList.add('editing');
    h.eventSource.emit(h.eventTypes.MESSAGE_EDITED, 1);
    h.flushRaf(3);
    assert.equal(r1.mesText.querySelector('.cad-imm'), null);
    r1.row.classList.remove('editing');
    h.eventSource.emit(h.eventTypes.MESSAGE_EDITED, 1);
    h.flushRaf(3);
    assert.ok(r1.mesText.querySelector('.cad-imm'));

    // Delete message 1 -> index shifts so mesid 1 is now t2
    h.stContext.chat.splice(1, 1);
    r1.row.remove();
    r2.row.setAttribute('mesid', '1');
    h.eventSource.emit(h.eventTypes.MESSAGE_DELETED);
    h.flushRaf(3);
    assert.equal(r2.mesText.querySelector('.cad-imm').dataset.kind, 'ticket');

    // Queue work, then CHAT_CHANGED before rAF -> stale callback cancelled, old controls disposed
    const oldBtn = r2.mesText.querySelector('.cad-imm button');
    h.eventSource.emit(h.eventTypes.MESSAGE_UPDATED, 1);
    assert.ok(h.rafQueue.length > 0);
    h.setChatId('chat-2');
    h.stContext.chat = [
        { name: 'ริน', is_user: true, mes: 'ใหม่' },
        { name: 'ธาม', role: 'assistant', mes: t1, swipe_id: 0 },
    ];
    h.eventSource.emit(h.eventTypes.CHAT_CHANGED);
    assert.equal(r2.mesText.querySelector('.cad-imm'), null);
    assert.equal(h.chatEl.totalListenerCount('click'), 0);
    oldBtn.click(); // harmless stale click
    assert.equal(r2.mesText.querySelector('.cad-imm'), null);
});

test('D07: streaming skips parsing, stop mid-quote leaves prose, continue disposes first, duplicate finish events fold once', async t => {
    const partial = 'ธามคิดในใจว่า “อย่า';
    const full = 'ธามคิดในใจว่า “อย่าหันกลับไป”';
    const msg = { name: 'ธาม', role: 'assistant', mes: partial, swipe_id: 0 };
    const h = await createRuntimeHarness({
        chat: [{ name: 'ริน', is_user: true, mes: 'ไป' }, msg],
    });
    t.after(h.cleanup);

    const { row, mesText } = makeMessageRow(h.doc, 1, partial);
    h.chatEl.append(row);

    h.eventSource.emit(h.eventTypes.GENERATION_STARTED, 'normal', {}, false);
    h.eventSource.emit(h.eventTypes.STREAM_TOKEN_RECEIVED, partial);
    h.flushRaf(3);
    assert.equal(mesText.querySelector('.cad-imm'), null);

    // Stopped mid-quote -> prose remains visible
    h.eventSource.emit(h.eventTypes.GENERATION_STOPPED);
    h.flushRaf(3);
    assert.equal(mesText.querySelector('.cad-imm'), null);

    // Complete message, fire duplicate finish events
    msg.mes = full;
    mesText.replaceChildren();
    const p = h.doc.createElement('p');
    p.textContent = full;
    mesText.append(p);
    h.eventSource.emit(h.eventTypes.MESSAGE_RECEIVED, 1, 'normal');
    h.eventSource.emit(h.eventTypes.GENERATION_ENDED);
    h.eventSource.emit(h.eventTypes.CHARACTER_MESSAGE_RENDERED, 1);
    h.flushRaf(4);
    assert.equal(mesText.querySelectorAll('.cad-imm').length, 1);
    assert.equal(h.chatEl.totalListenerCount('click'), 1);

    // Continue disposes existing card immediately
    h.eventSource.emit(h.eventTypes.GENERATION_STARTED, 'continue', {}, false);
    assert.equal(mesText.querySelector('.cad-imm'), null);
});

test('D08: batching <= 8/frame, 4ms yield, root rebind, and single Tauri ChatSurface participant', async t => {
    let regCalls = 0;
    let participant = null;
    const surface = {
        isManagedOwnershipRequired: () => true,
        registerParticipant: p => { regCalls++; participant = p; return () => {}; },
    };

    const chat = [{ name: 'ริน', is_user: true, mes: 'เริ่ม' }];
    for (let i = 1; i <= 12; i++) {
        chat.push({ name: 'ธาม', role: 'assistant', mes: `ในจดหมายเขียนว่า “ฉบับที่ ${i}”`, swipe_id: 0 });
    }
    const h = await createRuntimeHarness({ chat, tauriSurface: surface });
    t.after(h.cleanup);

    assert.equal(regCalls, 1);
    assert.equal(participant?.id, 'cadence/hud-mask');
    h.mod.activate();
    assert.equal(regCalls, 1, 'activate never registers participant twice');

    // Flush init()'s empty-chat pass before mounting rows
    h.flushRaf(2);

    const rows = [];
    for (let i = 1; i <= 12; i++) {
        rows.push(makeMessageRow(h.doc, i, chat[i].mes));
    }

    // Detached commit waits; prepare never decorates
    const detached = makeMessageRow(h.doc, 1, chat[1].mes);
    participant.prepareContent({ mesid: 1, content: detached.mesText });
    participant.didCommitContent({ mesid: 1, content: detached.mesText });
    assert.equal(h.rafQueue.length, 0);

    // Connected commit schedules after synchronous HUD mask
    h.chatEl.append(rows[0].row);
    participant.didCommitContent({ mesid: 1, content: rows[0].mesText });
    assert.ok(h.rafQueue.length > 0);
    h.flushRaf(2);
    assert.ok(rows[0].mesText.querySelector('.cad-imm'));

    // Append remaining 11 rows; 3 rounds of MORE_MESSAGES_LOADED -> capped at 8 rows per rAF frame
    for (let i = 1; i < rows.length; i++) h.chatEl.append(rows[i].row);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.flushRaf(1);
    const afterFrame1 = rows.filter(r => r.mesText.querySelector('.cad-imm')).length;
    assert.ok(afterFrame1 <= 8, `expected <= 8 rows on frame 1, got ${afterFrame1}`);
    assert.equal(h.rafQueue.length, 1, 'remaining rows must stay queued for the next frame');
    h.flushRaf(2);
    assert.equal(rows.filter(r => r.mesText.querySelector('.cad-imm')).length, 12);

    // Removing all rows + MESSAGE_DELETED prunes detached views and releases chat listeners
    for (const r of rows) r.row.remove();
    h.eventSource.emit(h.eventTypes.MESSAGE_DELETED);
    h.flushRaf(1);
    assert.equal(h.chatEl.totalListenerCount('click'), 0);

    // Verify 4ms time-budget yield midway through a batch of 10 fresh rows
    const freshRows = [];
    for (let i = 13; i <= 22; i++) {
        const mes = `ในจดหมายเขียนว่า “ฉบับที่ ${i}”`;
        chat.push({ name: 'ธาม', role: 'assistant', mes, swipe_id: 0 });
        const pair = makeMessageRow(h.doc, i, mes);
        freshRows.push(pair);
        h.chatEl.append(pair.row);
    }
    h.setNowStep(3);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.flushRaf(1);
    const newlyDecorated = freshRows.filter(r => r.mesText.querySelector('.cad-imm')).length;
    assert.ok(newlyDecorated > 0 && newlyDecorated < 8,
        `expected 4ms budget to yield before 8 fresh rows, got ${newlyDecorated}`);
    assert.equal(h.rafQueue.length, 1, 'remaining fresh rows stay queued after budget yield');
    h.setNowStep(0);
    h.flushRaf(5);
    assert.equal(freshRows.filter(r => r.mesText.querySelector('.cad-imm')).length, 10);
    assert.equal(h.chatEl.totalListenerCount('click'), 1);

    const parentObs = h.observers.find(o => o.target === h.chatHost);
    assert.ok(parentObs);
    const newChat = h.doc.createElement('div');
    newChat.id = 'chat';
    h.setChatEl(newChat);
    parentObs.cb([]);
    h.flushRaf(2);
    assert.equal(h.chatEl.totalListenerCount('click'), 0);
    assert.equal(h.observers.filter(o => o.target === newChat && !o.disconnected).length, 1);

    // Fallback when registerParticipant throws
    const failH = await createRuntimeHarness({
        chat: [{ name: 'ริน', is_user: true, mes: 'a' }],
        tauriSurface: {
            isManagedOwnershipRequired: () => true,
            registerParticipant: () => { throw new Error('late reject'); },
        },
    });
    t.after(failH.cleanup);
    assert.equal(globalThis.Cadence.getChatSurfaceStatus().reason, 'register_failed');
});

test('D09/D10: camera mode, Standby/Off cleanup, theme preservation, and non-eligible skips', async t => {
    const rawCombo = 'ธามคิดในใจว่า “อย่าพูด”\n\nบนตั๋วรถไฟเขียนว่า “17B”\n\n<hud>\nloc: สถานี\n</hud>';
    const h = await createRuntimeHarness({
        writingStyle: 'camera',
        hudBundle: 'scene',
        hudTheme: 'fantasy',
        chat: [
            { name: 'ธาม', role: 'assistant', mes: 'ในจดหมายเขียนว่า “greeting”', swipe_id: 0 }, // idx 0 greeting
            { name: 'ริน', is_user: true, mes: 'ในจดหมายเขียนว่า “user”' },
            { name: 'ธาม', is_system: true, mes: 'ในจดหมายเขียนว่า “sys”' },
            { name: 'ธาม', role: 'narrator', mes: 'ในจดหมายเขียนว่า “narr”' },
            { role: 'assistant', mes: 'ธามคิดในใจว่า “ไม่มีชื่อผู้พูด”' }, // missing msg.name
            { role: 'assistant', name: 'ธาม', mes: 'As an AI language model, I cannot fulfill this explicit request.' }, // OOC
            { name: 'ธาม', role: 'assistant', mes: rawCombo, swipe_id: 0 },
        ],
    });
    t.after(h.cleanup);

    const rows = h.stContext.chat.map((m, i) => makeMessageRow(h.doc, i, m.mes, { isUser: m.is_user, isSystem: m.is_system }));
    for (const r of rows) h.chatEl.append(r.row);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.flushRaf(4);

    // D10: rows 0..5 produce zero cards
    for (let i = 0; i <= 5; i++) {
        assert.equal(rows[i].mesText.querySelector('.cad-imm'), null, `row ${i} must stay untouched`);
    }
    // D09: camera allows ticket but suppresses thought; HUD block still masked cleanly
    const comboCards = rows[6].mesText.querySelectorAll('.cad-imm');
    assert.equal(comboCards.length, 1);
    assert.equal(comboCards[0].dataset.kind, 'ticket');
    assert.equal(comboCards[0].dataset.hudTheme, 'fantasy');

    // Theme switch preserves open state
    comboCards[0].querySelector('button').click();
    assert.equal(comboCards[0].dataset.state, 'open');
    h.stContext.extensionSettings.cadence.global.hudTheme = 'gothic';
    h.eventSource.emit(h.eventTypes.SETTINGS_UPDATED);
    h.flushRaf(2);
    // Direct sync via globalThis.Cadence / preset event
    h.eventSource.emit(h.eventTypes.OAI_PRESET_CHANGED_AFTER);
    h.flushRaf(2);
    assert.equal(comboCards[0].dataset.hudTheme, 'gothic');
    assert.equal(comboCards[0].dataset.state, 'open');

    // Switching to non-Cadence preset disposes immediately
    h.stContext.chatCompletionSettings = { prompts: [{ identifier: 'other', content: 'hi', enabled: true }], prompt_order: [] };
    h.stContext.oai_settings = h.stContext.chatCompletionSettings;
    h.eventSource.emit(h.eventTypes.OAI_PRESET_CHANGED_AFTER);
    assert.equal(rows[6].mesText.querySelector('.cad-imm'), null);
    assert.equal(h.chatEl.totalListenerCount('click'), 0);

    // Unknown preset also stays inactive
    h.stContext.chatCompletionSettings = null;
    h.stContext.oai_settings = null;
    h.eventSource.emit(h.eventTypes.OAI_PRESET_CHANGED_AFTER);
    h.flushRaf(2);
    assert.equal(rows[6].mesText.querySelector('.cad-imm'), null);

    // Group chat & empty chatId skip cleanly
    h.stContext.chatCompletionSettings = buildProviderPreset('core');
    h.stContext.oai_settings = h.stContext.chatCompletionSettings;
    h.setGroupId('grp-1');
    h.eventSource.emit(h.eventTypes.OAI_PRESET_CHANGED_AFTER);
    h.flushRaf(2);
    assert.equal(rows[6].mesText.querySelector('.cad-imm'), null);
    h.setGroupId('');
    h.setChatId('');
    h.eventSource.emit(h.eventTypes.OAI_PRESET_CHANGED_AFTER);
    h.flushRaf(2);
    assert.equal(rows[6].mesText.querySelector('.cad-imm'), null);

    // Impersonate generation does not trigger card creation
    h.setChatId('chat-1');
    h.eventSource.emit(h.eventTypes.GENERATION_STARTED, 'impersonate', {}, false);
    h.eventSource.emit(h.eventTypes.GENERATION_ENDED);
    assert.equal(h.rafQueue.length, 0);
});

test('S02/S03: XSS/macro/URL/slash rejection, keyboard/aria hygiene, and CSS palette/reduced-motion checks', async t => {
    const warnings = [];
    const safe = 'ธามคิดในใจว่า “อย่าบอกใคร”';
    const xss = [
        'ในจดหมายเขียนว่า “<script>alert(1)</script>”',
        'ในจดหมายเขียนว่า “{{user}}”',
        'ในจดหมายเขียนว่า “https://evil.example”',
        'ในจดหมายเขียนว่า “/echo hi”',
        'ในจดหมายเขียนว่า “&lt;img src=x onerror=alert(1)&gt;”',
    ];
    const chat = [
        { name: 'ริน', is_user: true, mes: 'hi' },
        ...xss.map(mes => ({ name: 'ธาม', role: 'assistant', mes, swipe_id: 0 })),
        { name: 'ธาม', role: 'assistant', mes: safe, swipe_id: 0 },
    ];
    const h = await createRuntimeHarness({ chat });
    t.after(h.cleanup);
    console.warn = (...args) => warnings.push(args.join(' '));

    const rows = chat.map((m, i) => makeMessageRow(h.doc, i, m.mes, { isUser: m.is_user }));
    for (const r of rows) h.chatEl.append(r.row);
    h.eventSource.emit(h.eventTypes.MORE_MESSAGES_LOADED);
    h.flushRaf(4);

    for (let i = 1; i <= xss.length; i++) {
        assert.equal(rows[i].mesText.querySelector('.cad-imm'), null, `unsafe payload ${i} rejected`);
    }

    const safeRow = rows[rows.length - 1];
    const card = safeRow.mesText.querySelector('.cad-imm');
    const btn = card.querySelector('button');
    const panel = card.querySelector('.cad-imm-panel');

    // No spoilers while collapsed
    assert.equal(panel.hidden, true);
    assert.equal(panel.textContent, '');
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.ok(btn.getAttribute('aria-controls') === panel.id);
    assert.ok(!String(btn.getAttribute('aria-label') || '').includes('อย่าบอกใคร'));
    assert.ok(!String(btn.getAttribute('title') || '').includes('อย่าบอกใคร'));
    assert.ok(!JSON.stringify(card.dataset).includes('อย่าบอกใคร'));
    assert.ok(!JSON.stringify(warnings).includes('อย่าบอกใคร'));

    // Enter opens, Escape closes keeping focus, Space toggles
    btn.focus();
    const enterOk = btn.dispatchEvent({ type: 'keydown', key: 'Enter', bubbles: true });
    assert.equal(enterOk, false, 'Enter handled once');
    assert.equal(panel.hidden, false);
    assert.equal(panel.textContent, 'อย่าบอกใคร');
    btn.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true });
    assert.equal(panel.hidden, true);
    assert.equal(panel.textContent, '');
    assert.equal(h.doc.activeElement, btn);
    btn.dispatchEvent({ type: 'keydown', key: ' ', bubbles: true });
    assert.equal(panel.hidden, false);

    // Forged button ignored
    const forged = h.doc.createElement('button');
    forged.className = 'cad-imm-original';
    safeRow.mesText.prepend(forged);
    forged.click();
    assert.equal(panel.hidden, false);

    // CSS checks: valid palette vars, zero undefined vars, zero url(), 5 themes light/dark, reduced motion
    const css = read('style.css');
    const immCss = css.slice(css.indexOf('/* Immersive Auto (Phase A)'));
    assert.doesNotMatch(immCss, /--cad-p-text\b|--cad-p-border\b/);
    assert.doesNotMatch(css, /https?:\/\/|url\s*\(/i);
    for (const theme of ['oriental', 'romcom', 'fantasy', 'gothic']) {
        assert.match(immCss, new RegExp(`html\\[data-cad-scheme="light"\\][\\s\\S]*?\\[data-hud-theme="${theme}"\\]`));
        assert.match(immCss, new RegExp(`html:not\\(\\[data-cad-scheme="light"\\]\\)[\\s\\S]*?\\[data-hud-theme="${theme}"\\]`));
    }
    assert.match(immCss, /body\.reduced-motion \.mes_text > \.cad-imm/);
    assert.match(immCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.mes_text > \.cad-imm/);
});

test('Review regressions: self-owned observer mutations, PERSONA_CHANGED/speaker re-evaluation, and camera interaction guard', async t => {
    const raw = 'ธามคิดในใจว่า “อย่าบอกใคร”';
    const msg = { name: 'ธาม', role: 'assistant', mes: raw, swipe_id: 0 };
    const h = await createRuntimeHarness({
        writingStyle: 'balanced',
        chat: [{ name: 'ริน', is_user: true, mes: 'เริ่ม' }, msg],
    });
    t.after(h.cleanup);

    const { row, mesText } = makeMessageRow(h.doc, 1, raw);
    h.chatEl.append(row);
    h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf(4);

    const obs = h.observers.find(o => o.target === h.chatEl);
    assert.ok(obs);

    // 1. Self-owned mutations (including detached Text nodes in removedNodes) schedule zero extra passes
    let card = mesText.querySelector('.cad-imm');
    assert.ok(card);
    let btn = card.querySelector('button');
    let label = card.querySelector('.cad-imm-label');
    let panel = card.querySelector('.cad-imm-panel');
    let origBtn = mesText.querySelector('.cad-imm-original');

    // Open card
    btn.click();
    assert.equal(panel.textContent, 'อย่าบอกใคร');
    obs.cb([
        { type: 'childList', target: panel, addedNodes: [panel.childNodes[0]], removedNodes: [] },
        { type: 'childList', target: label, addedNodes: [label.childNodes[0]], removedNodes: [new h.FakeText('เสียงในใจ · ธาม')] },
    ]);
    assert.equal(h.rafQueue.length, 0, 'opening card must not schedule mask/reconcile pass');

    // Close card
    btn.click();
    assert.equal(panel.textContent, '');
    obs.cb([
        { type: 'childList', target: panel, addedNodes: [], removedNodes: [new h.FakeText('อย่าบอกใคร')] },
        { type: 'childList', target: label, addedNodes: [label.childNodes[0]], removedNodes: [new h.FakeText('พับเสียงในใจ · ธาม')] },
    ]);
    assert.equal(h.rafQueue.length, 0, 'closing card must not schedule mask/reconcile pass');

    // Toggle ต้นฉบับ / โต้ตอบ
    origBtn.click();
    assert.equal(origBtn.textContent, 'โต้ตอบ');
    obs.cb([
        { type: 'childList', target: origBtn, addedNodes: [origBtn.childNodes[0]], removedNodes: [new h.FakeText('ต้นฉบับ')] },
        { type: 'childList', target: panel, addedNodes: [], removedNodes: [new h.FakeText('อย่าบอกใคร')] },
    ]);
    assert.equal(h.rafQueue.length, 0, 'toggling ต้นฉบับ must not schedule mask/reconcile pass');

    origBtn.click();
    assert.equal(origBtn.textContent, 'ต้นฉบับ');
    obs.cb([
        { type: 'childList', target: origBtn, addedNodes: [origBtn.childNodes[0]], removedNodes: [new h.FakeText('โต้ตอบ')] },
    ]);
    assert.equal(h.rafQueue.length, 0, 'toggling โต้ตอบ must not schedule mask/reconcile pass');

    // Dispose open card outside isMaskingDom (card.root detached when observer fires)
    btn.click();
    assert.equal(panel.textContent, 'อย่าบอกใคร');
    disposeImmersive(mesText);
    assert.equal(mesText.querySelector('.cad-imm'), null);
    obs.cb([
        { type: 'childList', target: panel, addedNodes: [], removedNodes: [new h.FakeText('อย่าบอกใคร')] },
        { type: 'childList', target: mesText, addedNodes: [], removedNodes: [origBtn, card] },
    ]);
    assert.equal(h.rafQueue.length, 0, 'disposing an open card must not schedule fullScan or extra pass');

    // External host deletion leaving orphaned folded paragraph MUST still recover
    h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf(4);
    card = mesText.querySelector('.cad-imm');
    assert.ok(card);
    const p = [...mesText.children].find(el => el.localName === 'p');
    assert.ok(p.classList.contains('cad-imm-folded'));
    card.remove();
    obs.cb([{ type: 'childList', target: mesText, addedNodes: [], removedNodes: [card] }]);
    assert.ok(h.rafQueue.length > 0, 'external removal leaving orphan folded paragraph must schedule recovery');
    h.flushRaf(4);
    assert.equal(p.classList.contains('cad-imm-folded'), false, 'recovery clears orphaned folded class');
    assert.equal(mesText.querySelector('.cad-imm-original'), null, 'recovery removes orphaned original button');
    h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf(4);
    assert.ok(mesText.querySelector('.cad-imm'), 'later reconcile installs one new view');

    // 2. Persona (ctx.name1) and speaker (msg.name) changes re-evaluate thought cards without editing msg.mes
    h.stContext.name1 = 'ธาม';
    h.eventSource.emit(h.eventTypes.PERSONA_CHANGED);
    h.flushRaf(4);
    assert.equal(mesText.querySelector('.cad-imm'), null, 'matching Persona name disposes thought card');
    assert.equal(msg.mes, raw);

    h.stContext.name1 = 'ริน';
    h.eventSource.emit(h.eventTypes.PERSONA_CHANGED);
    h.flushRaf(4);
    assert.ok(mesText.querySelector('.cad-imm'), 'restoring Persona name re-mounts thought card');

    msg.name = 'ริน';
    h.eventSource.emit(h.eventTypes.MESSAGE_UPDATED, 1);
    h.flushRaf(4);
    assert.equal(mesText.querySelector('.cad-imm'), null, 'changing speaker to match player disposes thought card');
    assert.equal(msg.mes, raw);

    // 3. Camera mode race-window guard rejects click before queued rAF disposes thought card
    msg.name = 'ธาม';
    h.eventSource.emit(h.eventTypes.MESSAGE_UPDATED, 1);
    h.flushRaf(4);
    card = mesText.querySelector('.cad-imm');
    assert.ok(card);
    h.stContext.extensionSettings.cadence.global.writingStyle = 'camera';
    card.querySelector('button').click();
    assert.equal(mesText.querySelector('.cad-imm'), null, 'thought card click under camera mode disposes instead of expanding');
    assert.equal(card.querySelector('.cad-imm-panel').textContent, '');
});

function buildDomFromRawWithBr(doc, raw, { splitFxSpans = false } = {}) {
    const mesText = doc.createElement('div');
    mesText.className = 'mes_text';
    const blocks = String(raw).split(/\r?\n[ \t]*\r?\n/);
    for (const block of blocks) {
        const p = doc.createElement('p');
        const lines = block.split(/\r?\n/);
        lines.forEach((line, idx) => {
            if (idx > 0) p.append(doc.createElement('br'));
            if (splitFxSpans && line.startsWith('::cad')) {
                const s1 = doc.createElement('span');
                s1.textContent = line.slice(0, Math.max(1, Math.floor(line.length / 2)));
                const s2 = doc.createElement('span');
                s2.textContent = line.slice(Math.max(1, Math.floor(line.length / 2)));
                p.append(s1, s2);
            } else {
                p.append(doc.createTextNode(line));
            }
        });
        mesText.append(p);
    }
    return mesText;
}

function visibleTextIgnoringMasked(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    if (node.hidden || node.classList?.contains('cad-fx-masked') || node.classList?.contains('cad-hud-masked')) return '';
    if (node.tagName === 'BR') return '\n';
    return (node.childNodes || []).map(visibleTextIgnoringMasked).join('');
}

test('F06: masks every character prefix of B01/B02/B03/B05/B06, recovers ::cadence/::cad, handles split spans, and stays idempotent', async t => {
    const casesJson = JSON.parse(read('docs/immersive/cases.json'));
    const streamSamples = [
        ...['B01', 'B02', 'B03', 'B05', 'B06'].map(id => {
            const raw = casesJson.fx1.find(c => c.id === id).raw;
            return { id, raw, isReserved: true };
        }),
        { id: 'cadence-word', raw: 'เขาหันมอง\n::cadence', isReserved: false },
        { id: 'cad-eof', raw: 'เขาหันมอง\n::cad', isReserved: false },
    ];

    const h = await createRuntimeHarness({ chat: [{ name: 'ริน', is_user: true, mes: 'เริ่ม' }] });
    t.after(h.cleanup);

    // 1. Direct synchronous maskFxInElement test across every prefix & DOM layout
    for (const sample of streamSamples) {
        for (const splitFxSpans of [false, true]) {
            for (let len = 1; len <= sample.raw.length; len++) {
                const prefix = sample.raw.slice(0, len);
                const el = buildDomFromRawWithBr(h.doc, prefix, { splitFxSpans });
                h.chatEl.append(el);
                maskFxInElement(el, { streaming: true, rawText: prefix });
                const vis = visibleTextIgnoringMasked(el);
                assert.ok(!vis.includes('::cadfx1|'), `${sample.id} split=${splitFxSpans} len=${len} leaked ::cadfx1|`);
                const lastLine = prefix.split(/\r?\n/).at(-1);
                if (/^[ \t]{0,3}:(?::(?:c(?:a(?:d(?:f(?:x(?:1)?)?)?)?)?)?)?$/.test(lastLine)) {
                    assert.equal(vis.includes(lastLine.trim()), false, `${sample.id} split=${splitFxSpans} len=${len} leaked partial prefix`);
                }
                if (sample.id === 'cadence-word' && prefix.endsWith('::cade')) {
                    assert.ok(vis.includes('::cade'), 'non-matching ::cade prefix must reappear immediately');
                }
                el.remove();
            }
            if (!sample.isReserved) {
                const elEnd = buildDomFromRawWithBr(h.doc, sample.raw, { splitFxSpans });
                h.chatEl.append(elEnd);
                maskFxInElement(elEnd, { streaming: true, rawText: sample.raw });
                maskFxInElement(elEnd, { streaming: false, rawText: sample.raw });
                const visEnd = visibleTextIgnoringMasked(elEnd);
                assert.ok(visEnd.includes(sample.raw.split('\n')[1]), `${sample.id} must be restored when stream ends`);
                elEnd.remove();
            }
        }
    }

    // 2. Idempotent no-op check on repeated maskFxInElement call on an already-masked mixed block
    const b01 = casesJson.fx1.find(c => c.id === 'B01').raw;
    const mixedEl = buildDomFromRawWithBr(h.doc, b01, { splitFxSpans: true });
    h.chatEl.append(mixedEl);
    assert.equal(maskFxInElement(mixedEl, { streaming: false, rawText: b01 }), true);
    const snapshotHtml = visibleTextIgnoringMasked(mixedEl);
    const nodeRef = mixedEl.querySelector('p').childNodes[0];
    let writes = 0;
    const origDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nodeRef), 'nodeValue');
    Object.defineProperty(nodeRef, 'nodeValue', {
        get() { return origDesc.get.call(this); },
        set(v) { writes++; origDesc.set.call(this, v); },
        configurable: true,
    });
    assert.equal(maskFxInElement(mixedEl, { streaming: false, rawText: b01 }), true);
    assert.equal(writes, 0, 'repeated maskFxInElement call must perform zero DOM writes');
    assert.equal(visibleTextIgnoringMasked(mixedEl), snapshotHtml);
    mixedEl.remove();

    // 3. Runtime STREAM_TOKEN_RECEIVED + GENERATION_ENDED + Tauri prepareContent/didCommitContent
    let registeredParticipant = null;
    const tauriSurface = {
        isManagedOwnershipRequired: () => true,
        registerParticipant(p) { registeredParticipant = p; return () => {}; },
    };
    const ht = await createRuntimeHarness({
        chat: [{ name: 'ริน', is_user: true, mes: 'เริ่ม' }, { name: 'ธาม', role: 'assistant', mes: '', swipe_id: 0 }],
        tauriSurface,
    });
    t.after(ht.cleanup);
    assert.ok(registeredParticipant, 'Tauri participant must register');
    ht.eventSource.emit(ht.eventTypes.GENERATION_STARTED, 'normal', {}, false);
    const row = ht.doc.createElement('div');
    row.className = 'mes';
    row.setAttribute('mesid', '1');
    const mt = ht.doc.createElement('div');
    mt.className = 'mes_text';
    row.append(mt);
    ht.chatEl.append(row);

    for (let len = 1; len <= b01.length; len++) {
        const prefix = b01.slice(0, len);
        ht.stContext.chat[1].mes = prefix;
        const fresh = buildDomFromRawWithBr(ht.doc, prefix, { splitFxSpans: true });
        mt.replaceChildren(...fresh.childNodes);
        registeredParticipant.prepareContent({ content: mt, mesid: 1, isUser: false, isSystem: false });
        const visBeforeEvent = visibleTextIgnoringMasked(mt);
        assert.ok(!visBeforeEvent.includes('::cadfx1|'), `tauri prepareContent leaked ::cadfx1| at len=${len}`);
        const lastLine = prefix.split(/\r?\n/).at(-1);
        if (/^[ \t]{0,3}:(?::(?:c(?:a(?:d(?:f(?:x(?:1)?)?)?)?)?)?)?$/.test(lastLine)) {
            assert.equal(visBeforeEvent.includes(lastLine.trim()), false, `tauri prepareContent leaked partial prefix at len=${len}`);
        }
        ht.eventSource.emit(ht.eventTypes.STREAM_TOKEN_RECEIVED, prefix);
        assert.ok(!visibleTextIgnoringMasked(mt).includes('::cadfx1|'), `tauri stream leaked at len=${len}`);
    }
    ht.eventSource.emit(ht.eventTypes.GENERATION_ENDED);
    registeredParticipant.didCommitContent({ content: mt, mesid: 1, isUser: false, isSystem: false });
    ht.flushRaf(4);
    assert.ok(!visibleTextIgnoringMasked(mt).includes('::cadfx1|'));
    assert.equal(ht.stContext.chat[1].mes, b01);

    // 4. PR #87 blocking race: prepareContent fires BEFORE STREAM_TOKEN_RECEIVED with empty/stale liveStreamRaw and chat[1].mes
    ht.eventSource.emit(ht.eventTypes.GENERATION_STARTED, 'normal', {}, false);
    for (const raceCase of [
        { name: 'first token colon', staleRaw: '', domRaw: ':' },
        { name: 'first token ::cad', staleRaw: '', domRaw: '::cad' },
        { name: 'boundary into :', staleRaw: 'เขาหยุด\n', domRaw: 'เขาหยุด\n:' },
        { name: 'boundary into full fx1', staleRaw: 'เขาหยุด\n', domRaw: 'เขาหยุด\n::cadfx1|T|ธาม|ลับ::' },
    ]) {
        ht.stContext.chat[1].mes = raceCase.staleRaw;
        if (raceCase.staleRaw) ht.eventSource.emit(ht.eventTypes.STREAM_TOKEN_RECEIVED, raceCase.staleRaw);
        const freshRace = buildDomFromRawWithBr(ht.doc, raceCase.domRaw, { splitFxSpans: true });
        mt.replaceChildren(...freshRace.childNodes);
        registeredParticipant.prepareContent({ content: mt, mesid: 1, isUser: false, isSystem: false });
        const visRace = visibleTextIgnoringMasked(mt);
        assert.ok(!visRace.includes('::cadfx1|'), `race ${raceCase.name} leaked ::cadfx1|`);
        const tail = raceCase.domRaw.split(/\r?\n/).at(-1);
        assert.ok(!visRace.includes(tail), `race ${raceCase.name} leaked "${tail}" before STREAM_TOKEN_RECEIVED`);
    }
    ht.eventSource.emit(ht.eventTypes.GENERATION_ENDED);

    // 5. Empty rawText mutation inside an already-masked <p> (::cad -> ::cadence) recovers immediately
    const mutEl = h.doc.createElement('div');
    mutEl.className = 'mes_text';
    const mutP = h.doc.createElement('p');
    const mutText = h.doc.createTextNode('::cad');
    mutP.append(mutText);
    mutEl.append(mutP);
    h.chatEl.append(mutEl);
    assert.equal(maskFxInElement(mutEl, { streaming: true, rawText: '' }), true);
    assert.equal(mutP.classList.contains('cad-fx-masked'), true);
    mutText.nodeValue = '::cadence';
    assert.equal(maskFxInElement(mutEl, { streaming: true, rawText: '' }), false);
    assert.equal(mutP.classList.contains('cad-fx-masked'), false, 'non-matching ::cadence inside previously masked <p> must reappear');
    mutEl.remove();

    // 6. Two consecutive trailing ::cadfx1| lines in one <p> leave no dangling <br> or \n
    const brConsec = buildDomFromRawWithBr(h.doc, 'เขาหันมอง\n::cadfx1|T|ธาม|หนึ่ง::\n::cadfx1|T|ธาม|สอง::');
    h.chatEl.append(brConsec);
    assert.equal(maskFxInElement(brConsec, { streaming: false }), true);
    assert.equal(visibleTextIgnoringMasked(brConsec), 'เขาหันมอง');
    brConsec.remove();

    const nlConsec = h.doc.createElement('div');
    nlConsec.className = 'mes_text';
    const nlP = h.doc.createElement('p');
    nlP.append(h.doc.createTextNode('เขาหันมอง\n::cadfx1|T|ธาม|หนึ่ง::\n::cadfx1|T|ธาม|สอง::'));
    nlConsec.append(nlP);
    h.chatEl.append(nlConsec);
    assert.equal(maskFxInElement(nlConsec, { streaming: false }), true);
    assert.equal(visibleTextIgnoringMasked(nlConsec), 'เขาหันมอง');
    nlConsec.remove();

    // 7. Recycled .mes_text node reused for a user/system row clears stale cad-fx-masked state
    const recycleRow = ht.doc.createElement('div');
    recycleRow.className = 'mes';
    recycleRow.setAttribute('mesid', '2');
    const recycleMt = buildDomFromRawWithBr(ht.doc, '::cadfx1|T|ธาม|ลับ::');
    recycleMt.className = 'mes_text';
    recycleRow.append(recycleMt);
    ht.chatEl.append(recycleRow);
    ht.stContext.chat[2] = { name: 'ธาม', role: 'assistant', mes: '::cadfx1|T|ธาม|ลับ::', swipe_id: 0 };
    registeredParticipant.prepareContent({ content: recycleMt, mesid: 2, isUser: false, isSystem: false });
    assert.equal(recycleMt.querySelector('p').classList.contains('cad-fx-masked'), true);
    // Reuse DOM node for a system message (and user row via maskChatNow)
    ht.stContext.chat[2] = { name: 'System', is_system: true, mes: '::cadfx1|T|ธาม|ตัวอย่าง::' };
    registeredParticipant.prepareContent({ content: recycleMt, mesid: 2, isUser: false, isSystem: true });
    assert.equal(recycleMt.querySelector('p').classList.contains('cad-fx-masked'), false, 'recycled system row must clear stale cad-fx-masked');
    ht.stContext.chat[2] = { name: 'ธาม', role: 'assistant', mes: '::cadfx1|T|ธาม|ลับ::', swipe_id: 0 };
    registeredParticipant.prepareContent({ content: recycleMt, mesid: 2, isUser: false, isSystem: false });
    assert.equal(recycleMt.querySelector('p').classList.contains('cad-fx-masked'), true);
    ht.stContext.chat[2] = { name: 'ริน', is_user: true, mes: '::cadfx1|T|ธาม|ผู้ใช้::' };
    recycleRow.setAttribute('is_system', 'true');
    globalThis.Cadence.maskChatNow();
    assert.equal(recycleMt.querySelector('p').classList.contains('cad-fx-masked'), false, 'recycled user/system row via maskChatNow must clear stale cad-fx-masked');
});

test('F10: Auto -> ต้นฉบับ -> Off -> Standby -> Edit keeps reserved fx1 line hidden and raw chat[i].mes exact', async t => {
    const casesJson = JSON.parse(read('docs/immersive/cases.json'));
    const b25 = casesJson.fx1.find(c => c.id === 'B25').raw;
    const chat = [
        { name: 'ริน', is_user: true, mes: 'เริ่ม' },
        { name: 'ธาม', role: 'assistant', mes: b25, swipe_id: 0 },
    ];
    const h = await createRuntimeHarness({ chat });
    t.after(h.cleanup);

    const row = h.doc.createElement('div');
    row.className = 'mes';
    row.setAttribute('mesid', '1');
    const mesText = buildDomFromRawWithBr(h.doc, b25);
    mesText.className = 'mes_text';
    row.append(mesText);
    h.chatEl.append(row);

    h.eventSource.emit(h.eventTypes.MESSAGE_RENDERED, 1);
    h.flushRaf(4);
    assert.ok(mesText.querySelectorAll('.cad-imm').length >= 1, 'Auto mode should mount B25 cards');
    assert.ok(!visibleTextIgnoringMasked(mesText).includes('::cadfx1|'), 'reserved line must be hidden in Auto');

    // ต้นฉบับ hides cards while keeping reserved line hidden
    const origBtn = mesText.querySelector('.cad-imm-original');
    origBtn.click();
    assert.equal(origBtn.textContent, 'โต้ตอบ');
    assert.ok(mesText.querySelectorAll('.cad-imm').every(c => c.hidden));
    assert.ok(!visibleTextIgnoringMasked(mesText).includes('::cadfx1|'), 'reserved line must stay hidden under ต้นฉบับ');

    // Off disposes buttons while keeping reserved line hidden
    h.stContext.extensionSettings.cadence.global.immersiveMode = 'off';
    h.eventSource.emit(h.eventTypes.SETTINGS_UPDATED);
    await new Promise(r => setTimeout(r, 220));
    h.flushRaf(4);
    assert.equal(mesText.querySelector('.cad-imm'), null);
    assert.equal(mesText.querySelector('.cad-imm-original'), null);
    assert.ok(!visibleTextIgnoringMasked(mesText).includes('::cadfx1|'), 'reserved line must stay hidden under Off');

    // Standby (non-Cadence preset) keeps buttons gone, reserved line hidden, and yields prompt
    const nonCadence = {
        preset_settings_openai: 'Other Preset',
        prompts: [{ identifier: 'main', content: 'Normal RP' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    };
    h.stContext.chatCompletionSettings = nonCadence;
    h.stContext.oai_settings = nonCadence;
    h.eventSource.emit(h.eventTypes.OAI_PRESET_CHANGED_AFTER);
    h.flushRaf(4);
    assert.equal(mesText.querySelector('.cad-imm'), null);
    assert.ok(!visibleTextIgnoringMasked(mesText).includes('::cadfx1|'), 'reserved line must stay hidden in Standby');
    const msgs = [{ role: 'user', content: 'ต่อ' }, { role: 'assistant', content: b25 }];
    const beforeStandby = JSON.stringify(msgs);
    h.eventSource.emit(h.eventTypes.CHAT_COMPLETION_PROMPT_READY, { chat: msgs });
    assert.equal(JSON.stringify(msgs), beforeStandby, 'Standby must not mutate prompt messages');

    // Edit preserves raw chat[1].mes verbatim and unmasks inline editor target
    const editArea = h.doc.createElement('textarea');
    editArea.className = 'edit_textarea';
    row.append(editArea);
    globalThis.Cadence.maskChatNow();
    assert.equal(chat[1].mes, b25, 'raw chat[1].mes must remain verbatim');
    assert.ok(mesText.textContent.includes('::cadfx1|'), 'Edit mode must unmask raw DOM text');
});

test('F11: resolveFxHostSupport enforces default uncertified false, refuses tauri-dom fallback, remounts stream, and blocks cross-Swipe B leaks', async t => {
    // 1. DEFAULT_FX_HOST_CERTIFICATION is all false
    assert.deepEqual(DEFAULT_FX_HOST_CERTIFICATION, { 'st-dom': false, 'tauri-managed': false, 'tauri-dom': false });
    assert.equal(
        resolveFxHostSupport({
            tauriSurface: { isTauriTavern: false, managedOwnershipRequired: false },
            hasSillyTavernContext: true,
            hasChatRoot: true,
            observerConnected: true,
            presetFxReady: true,
        }).reason,
        'host_unverified',
    );
    assert.equal(
        resolveFxHostSupport({
            tauriSurface: { isTauriTavern: true, managedOwnershipRequired: true },
            chatSurfaceRegistered: true,
            hasChatRoot: true,
            observerConnected: true,
            presetFxReady: true,
            certification: { ...DEFAULT_FX_HOST_CERTIFICATION, 'tauri-managed': true },
        }).supported,
        true,
    );
    assert.equal(
        resolveFxHostSupport({
            tauriSurface: { isTauriTavern: true, managedOwnershipRequired: false },
            hasChatRoot: true,
            observerConnected: true,
            presetFxReady: true,
            certification: { ...DEFAULT_FX_HOST_CERTIFICATION, 'tauri-dom': true },
        }).path,
        'tauri-dom',
    );
    // tauri-managed failure MUST NOT fall back to tauri-dom
    const failedManaged = resolveFxHostSupport({
        tauriSurface: { isTauriTavern: true, managedOwnershipRequired: true },
        chatSurfaceRegistered: false,
        hasChatRoot: true,
        observerConnected: true,
        presetFxReady: true,
        certification: { 'st-dom': true, 'tauri-managed': true, 'tauri-dom': true },
    });
    assert.equal(failedManaged.supported, false);
    assert.equal(failedManaged.path, 'tauri-managed');
    assert.equal(failedManaged.reason, 'chat_surface_unregistered');

    // 2. Single participant registration across activate() + init(), remount during stream, and zero cross-Swipe B leakage
    let registerCalls = 0;
    let participant = null;
    const tauriSurface = {
        isManagedOwnershipRequired: () => true,
        registerParticipant(p) { registerCalls++; participant = p; return () => {}; },
    };
    const casesJson = JSON.parse(read('docs/immersive/cases.json'));
    const b01 = casesJson.fx1.find(c => c.id === 'B01').raw;
    const nonB = 'ธามเพียงยิ้มบางๆ แล้วหันกลับไปมองชานชาลา';
    const chat = [
        { name: 'ริน', is_user: true, mes: 'เริ่ม' },
        { name: 'ธาม', role: 'assistant', mes: b01, swipe_id: 0, swipes: [b01, nonB] },
    ];
    const h = await createRuntimeHarness({ chat, tauriSurface });
    t.after(h.cleanup);
    h.mod.activate();
    assert.equal(registerCalls, 1, 'cadence/hud-mask participant must register only once');
    assert.equal(globalThis.Cadence.getFxCapability().supported, false, 'default host remains uncertified');

    const row = h.doc.createElement('div');
    row.className = 'mes';
    row.setAttribute('mesid', '1');
    const mt = buildDomFromRawWithBr(h.doc, b01);
    mt.className = 'mes_text';
    row.append(mt);
    h.chatEl.append(row);

    // Mount B01 card
    participant.prepareContent({ content: mt, mesid: 1, isUser: false, isSystem: false });
    participant.didCommitContent({ content: mt, mesid: 1, isUser: false, isSystem: false });
    h.flushRaf(4);
    assert.equal(mt.querySelectorAll('.cad-imm').length, 1);

    // Swipe to non-B -> no cross-Swipe B thought card leaks
    chat[1].swipe_id = 1;
    chat[1].mes = nonB;
    const freshNonB = buildDomFromRawWithBr(h.doc, nonB);
    mt.replaceChildren(...freshNonB.childNodes);
    h.eventSource.emit(h.eventTypes.MESSAGE_SWIPED, 1);
    h.flushRaf(4);
    assert.equal(mt.querySelector('.cad-imm'), null, 'B thought card must not leak into non-B swipe');

    // Remount during stream masks partial prefix synchronously
    const partial = 'เขาหันมอง\n::cadfx1|T|ธาม|';
    h.eventSource.emit(h.eventTypes.GENERATION_STARTED, 'normal', {}, false);
    chat[1].mes = partial;
    const remount = buildDomFromRawWithBr(h.doc, partial);
    mt.replaceChildren(...remount.childNodes);
    h.eventSource.emit(h.eventTypes.STREAM_TOKEN_RECEIVED, partial);
    participant.prepareContent({ content: mt, mesid: 1, isUser: false, isSystem: false });
    assert.ok(!visibleTextIgnoringMasked(mt).includes('::cadfx1|'));
    h.eventSource.emit(h.eventTypes.GENERATION_ENDED);
    clearFxMasks(mt);
});

