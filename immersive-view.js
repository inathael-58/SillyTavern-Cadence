import { readImmersiveQuote } from './immersive.js';
import { sanitizeHudTheme } from './hud-themes.js';

const FOLDED = 'cad-imm-folded';
const OCCLUDED = '[hidden], [inert], [aria-hidden="true"], .cad-hud-masked';
const IDENTITY_KEYS = ['chatId', 'botKey', 'mesid', 'messageRef', 'raw', 'epoch', 'mode', 'allowThought'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const LABELS = Object.freeze({
    thought: ['เสียงในใจ', 'พับเสียงในใจ'],
    letter: ['เปิดจดหมาย', 'พับจดหมาย'],
    ticket: ['พลิกตั๋ว', 'พลิกตั๋วกลับ'],
});
const ICON_SHAPES = Object.freeze({
    thought: [
        ['path', { d: 'M7 15h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.2 7.5 3.2 3.2 0 0 0 7 15Z' }],
        ['circle', { cx: '6', cy: '18.5', r: '1.2' }],
        ['circle', { cx: '3.5', cy: '21', r: '0.8' }],
    ],
    letter: [
        ['rect', { x: '2.5', y: '5.5', width: '19', height: '13', rx: '2' }],
        ['path', { d: 'M3.5 6.5 12 13l8.5-6.5' }],
        ['circle', { cx: '12', cy: '13', r: '1.6', fill: 'currentColor', stroke: 'none' }],
    ],
    ticket: [
        ['path', { d: 'M4 6.5h16a1.5 1.5 0 0 1 1.5 1.5v2a2 2 0 0 0 0 4v2a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16v-2a2 2 0 0 0 0-4V8A1.5 1.5 0 0 1 4 6.5Z' }],
        ['path', { d: 'M14.5 7v10', 'stroke-dasharray': '2 2' }],
    ],
});
const CUE_SHAPES = Object.freeze({
    thought: [['path', { d: 'm6 9 6 6 6-6' }]],
    letter: [['path', { d: 'm6 9 6 6 6-6' }]],
    ticket: [
        ['path', { d: 'M7 7h10l-2.5-2.5' }],
        ['path', { d: 'M17 17H7l2.5 2.5' }],
    ],
});
const views = new WeakMap();
const delegates = new WeakMap();
let nextPanel = 0;

function readParagraph(paragraph, checkQuoteVisibility = true) {
    let before = '';
    let after = '';
    let quote = null;

    for (const node of paragraph.childNodes) {
        if (node.nodeType === 3) {
            if (quote) after += node.data;
            else before += node.data;
        } else if (!quote && node.nodeType === 1 && node.localName === 'q'
            && [...node.childNodes].every(child => child.nodeType === 3)) {
            quote = node;
        } else {
            return null;
        }
    }

    if (!quote) return readImmersiveQuote(before.trim());
    if (after.trim() || (checkQuoteVisibility && !visible(quote))) return null;
    before = before.trimStart();
    if (!/[ \t]$/.test(before)) return null;

    // Some renderers keep the literal pair within <q>. Others leave only
    // the content and let the element supply the quotation boundaries.
    const text = quote.textContent;
    if (!/["“”]/.test(text)) return { before, text };
    return readImmersiveQuote(before + text);
}

function sameQuote(actual, expected) {
    return actual && actual.before.normalize('NFC') === expected.before.normalize('NFC')
        && actual.text.normalize('NFC') === expected.text.normalize('NFC');
}

function visible(element) {
    if (element.closest(OCCLUDED) || !element.getClientRects().length) return false;
    if (element.checkVisibility) {
        return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    }
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    return style.visibility === 'visible' && style.opacity !== '0';
}

function selectTargets(mesText, snapshot, items) {
    const paragraphs = [...mesText.children].filter(child => child.localName === 'p')
        .map(original => ({ original, quote: readParagraph(original) }));
    const targets = [];
    for (const item of items) {
        if (item.source !== 'auto' || !Object.hasOwn(LABELS, item.kind)
            || !Number.isInteger(item.start) || !Number.isInteger(item.end)
            || item.start < 0 || item.end <= item.start || item.end > snapshot.raw.length) continue;
        if (item.kind === 'thought' && (typeof item.speaker !== 'string' || !item.speaker.trim())) continue;

        const expected = readImmersiveQuote(snapshot.raw.slice(item.start, item.end));
        if (!expected || expected.text !== item.text) continue;

        const matches = paragraphs.filter(({ quote }) => sameQuote(quote, expected));
        if (matches.length !== 1) continue;

        const { original } = matches[0];
        if (original.classList.contains(FOLDED) || !visible(original)) continue;
        targets.push({ original, expected, item: { ...item } });
    }
    return targets;
}

function currentChat(mesText, snapshot) {
    if (!mesText.isConnected || !mesText.classList.contains('mes_text') || !snapshot?.chatId
        || !snapshot.botKey || snapshot.mode !== 'auto' || typeof snapshot.raw !== 'string'
        || !Number.isInteger(snapshot.mesid) || snapshot.mesid < 0) return null;
    const row = mesText.closest('.mes[mesid]');
    if (!row || row.getAttribute('mesid') !== String(snapshot.mesid)
        || snapshot.messageRef?.mes !== snapshot.raw
        || (snapshot.messageRef.swipe_id ?? 0) !== (snapshot.swipe_id ?? 0)
        || snapshot.isCurrent?.(snapshot, mesText) === false) return null;
    return row.closest('#chat');
}

function sameSnapshotIdentity(prevSnapshot, nextSnapshot) {
    return IDENTITY_KEYS.every(key => prevSnapshot[key] === nextSnapshot[key])
        && (prevSnapshot.swipe_id ?? 0) === (nextSnapshot.swipe_id ?? 0)
        && (prevSnapshot.bareHudSig ?? '') === (nextSnapshot.bareHudSig ?? '')
        && (prevSnapshot.speaker ?? '') === (nextSnapshot.speaker ?? '')
        && (prevSnapshot.player ?? '') === (nextSnapshot.player ?? '');
}

function createButton(doc, text) {
    const button = doc.createElement('button');
    button.type = 'button';
    if (text !== undefined) button.textContent = text;
    return button;
}

function createIconSvg(doc, shapes) {
    if (typeof doc.createElementNS !== 'function') return null;
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const [tag, attrs] of shapes) {
        const el = doc.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        svg.append(el);
    }
    return svg;
}

function createCard(doc, target, theme) {
    const { item } = target;
    const root = doc.createElement('div');
    root.className = 'cad-imm';
    root.dataset.kind = item.kind;
    root.dataset.hudTheme = theme;
    root.dataset.state = 'closed';
    const [closedLabel, openLabel] = LABELS[item.kind];
    const speaker = item.kind === 'thought' ? ` · ${item.speaker}` : '';
    const closed = closedLabel + speaker;
    const button = createButton(doc);
    button.className = 'cad-imm-btn';
    const iconWrap = doc.createElement('span');
    iconWrap.className = 'cad-imm-icon';
    iconWrap.setAttribute('aria-hidden', 'true');
    const iconSvg = createIconSvg(doc, ICON_SHAPES[item.kind]);
    if (iconSvg) iconWrap.append(iconSvg);
    const label = doc.createElement('span');
    label.className = 'cad-imm-label';
    label.textContent = closed;
    const cueWrap = doc.createElement('span');
    cueWrap.className = 'cad-imm-cue';
    cueWrap.setAttribute('aria-hidden', 'true');
    const cueSvg = createIconSvg(doc, CUE_SHAPES[item.kind]);
    if (cueSvg) cueWrap.append(cueSvg);
    button.append(iconWrap, label, cueWrap);
    const panel = doc.createElement('div');
    panel.className = 'cad-imm-panel';
    do {
        panel.id = `cad-imm-panel-${++nextPanel}`;
    } while (doc.getElementById(panel.id));
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', panel.id);
    root.append(button, panel);
    return { ...target, root, button, label, panel, closed, open: openLabel + speaker, folded: false };
}

function nudgeScrollIntoView(chat, panel) {
    if (!chat || !(chat.scrollHeight > chat.clientHeight)) return;
    if (typeof panel.getBoundingClientRect !== 'function' || typeof chat.getBoundingClientRect !== 'function') return;
    const panelRect = panel.getBoundingClientRect();
    const chatRect = chat.getBoundingClientRect();
    const overflow = panelRect.bottom - chatRect.bottom;
    if (overflow <= 0) return;
    const maxNudge = Math.max(0, panelRect.top - chatRect.top);
    const delta = Math.min(overflow + 12, maxNudge);
    if (delta > 0) chat.scrollTop += delta;
}

function setExpanded(card, expanded, chat = null) {
    card.panel.textContent = expanded ? card.item.text : '';
    card.panel.hidden = !expanded;
    card.root.dataset.state = expanded ? 'open' : 'closed';
    card.button.setAttribute('aria-expanded', String(expanded));
    card.label.textContent = expanded ? card.open : card.closed;
    if (expanded) nudgeScrollIntoView(chat, card.panel);
}

function setFolded(card, folded) {
    const { original } = card;
    if (folded) {
        card.originalClass = original.getAttribute('class');
        original.classList.add(FOLDED);
        card.foldedClass = original.getAttribute('class');
    } else if (original.getAttribute('class') === card.foldedClass) {
        if (card.originalClass === null) original.removeAttribute('class');
        else original.setAttribute('class', card.originalClass);
    } else {
        original.classList.remove(FOLDED);
    }
    card.folded = folded;
}

function applyThemeToView(view, theme) {
    const nextTheme = sanitizeHudTheme(theme);
    view.originalButton.dataset.hudTheme = nextTheme;
    for (const card of view.cards) card.root.dataset.hudTheme = nextTheme;
    view.snapshot.theme = nextTheme;
}

function intact(view) {
    const { mesText, originalButton } = view;
    return originalButton.parentNode === mesText && originalButton.classList.contains('cad-imm-original')
        && view.cards.every(card => (
            card.original.parentNode === mesText && card.original.nextSibling === card.root
            && card.root.classList.contains('cad-imm')
            && card.button.parentNode === card.root && card.label.parentNode === card.button
            && card.panel.parentNode === card.root
            && card.original.classList.contains(FOLDED) === card.folded
            && card.root.hidden === view.showOriginal
            && sameQuote(readParagraph(card.original, false), card.expected)
        ));
}

function controlsVisible(view) {
    const style = view.mesText.ownerDocument.defaultView;
    return visible(view.originalButton)
        && style.getComputedStyle(view.originalButton).pointerEvents !== 'none'
        && view.cards.every(card => card.folded
            ? visible(card.button) && style.getComputedStyle(card.button).pointerEvents !== 'none'
                && style.getComputedStyle(card.original).display === 'none'
            : visible(card.original) && !visible(card.root));
}

function toggleOriginal(view) {
    const showOriginal = !view.showOriginal;
    for (const card of view.cards) {
        setExpanded(card, false);
        card.root.hidden = showOriginal;
        setFolded(card, !showOriginal);
    }
    view.showOriginal = showOriginal;
    view.originalButton.textContent = showOriginal ? 'โต้ตอบ' : 'ต้นฉบับ';
    if (!controlsVisible(view)) disposeImmersive(view.mesText);
}

function runControl(event, controls, run) {
    const button = event.target.closest?.('button');
    const control = controls.get(button);
    if (!control) return;

    const { view, card } = control;
    try {
        const live = currentChat(view.mesText, view.snapshot) === view.chat && intact(view)
            && (!card || !view.showOriginal);
        if (live) {
            run(control);
            return;
        }
    } catch {
        // A host update may invalidate a control in the middle of an action.
    }

    disposeImmersive(view.mesText);
}

function activate({ view, card }) {
    if (card) setExpanded(card, card.panel.hidden, view.chat);
    else toggleOriginal(view);
}

function makeWeakRef(value) {
    return typeof WeakRef === 'function' ? new WeakRef(value) : { deref: () => value };
}

function releaseDelegateIfEmpty(chat, delegate) {
    if (!delegate || delegate.refs.size > 0) return;
    chat.removeEventListener('click', delegate.click);
    chat.removeEventListener('keydown', delegate.keydown);
    delegates.delete(chat);
}

function pruneDetachedViews(chat, delegate) {
    for (const ref of [...delegate.refs]) {
        const view = ref.deref();
        if (!view) {
            delegate.refs.delete(ref);
        } else if (!view.mesText.isConnected) {
            disposeImmersive(view.mesText);
        }
    }
    releaseDelegateIfEmpty(chat, delegate);
}

function attachView(view) {
    let delegate = delegates.get(view.chat);
    if (!delegate) {
        const controls = new WeakMap();
        const click = event => runControl(event, controls, activate);
        const keydown = event => {
            const activation = event.key === 'Enter' || event.key === ' ';
            if ((!activation && event.key !== 'Escape') || event.isComposing
                || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            runControl(event, controls, control => {
                if (!activation && (!control.card || control.card.panel.hidden)) return;
                // ST also clicks keyboard-focused controls from a document listener.
                // Handle this key once within the chat and cancel the native click.
                event.preventDefault();
                event.stopPropagation();
                if (event.repeat) return;
                if (activation) activate(control);
                else setExpanded(control.card, false);
            });
        };
        delegate = { controls, refs: new Set(), click, keydown };
        delegates.set(view.chat, delegate);
        view.chat.addEventListener('click', click);
        view.chat.addEventListener('keydown', keydown);
    }
    delegate.controls.set(view.originalButton, { view });
    for (const card of view.cards) delegate.controls.set(card.button, { view, card });
    const ref = makeWeakRef(view);
    view.ref = ref;
    delegate.refs.add(ref);
    view.delegate = delegate;
    pruneDetachedViews(view.chat, delegate);
}

/** Restore the original nodes and remove the controls owned by this view. */
export function disposeImmersive(mesText) {
    const view = views.get(mesText);
    if (!view) return;
    views.delete(mesText);
    view.originalButton.remove();
    for (const card of view.cards) {
        if (card.folded) setFolded(card, false);
        if (!card.panel.hidden) setExpanded(card, false);
        card.root.remove();
    }

    const delegate = view.delegate;
    if (!delegate) return;
    if (view.ref) delegate.refs.delete(view.ref);
    delegate.controls.delete(view.originalButton);
    for (const card of view.cards) delegate.controls.delete(card.button);
    releaseDelegateIfEmpty(view.chat, delegate);
}

/** Dispose every immersive view mounted at or inside `root` (including detached rows bound to `root`). */
export function disposeImmersiveTree(root) {
    if (!root) return;
    const delegate = delegates.get(root);
    if (delegate) {
        for (const ref of [...delegate.refs]) {
            const view = ref.deref();
            if (view) disposeImmersive(view.mesText);
        }
        delegate.refs.clear();
        releaseDelegateIfEmpty(root, delegate);
    }
    if (root.classList?.contains('mes_text')) disposeImmersive(root);
    const nodes = root.querySelectorAll?.('.mes_text');
    if (!nodes) return;
    for (const node of nodes) disposeImmersive(node);
}

/** Prune dead WeakRefs and disconnected immersive views bound to `root`. */
export function pruneDetachedImmersive(root) {
    if (!root) return;
    const delegate = delegates.get(root);
    if (delegate) pruneDetachedViews(root, delegate);
}

/** Dispose a view immediately if its snapshot no longer matches the timeline row. */
export function disposeImmersiveIfMismatched(mesText, mesid, messageRef) {
    const view = views.get(mesText);
    if (!view) return;
    const speaker = typeof messageRef?.name === 'string' ? messageRef.name : '';
    if (view.snapshot.mesid !== mesid
        || view.snapshot.messageRef !== messageRef
        || view.snapshot.raw !== messageRef?.mes
        || (view.snapshot.swipe_id ?? 0) !== (messageRef?.swipe_id ?? 0)
        || (view.snapshot.speaker !== undefined && view.snapshot.speaker !== speaker)) {
        disposeImmersive(mesText);
    }
}

/** Return true when `node` belongs to an immersive control or card subtree. */
export function isImmersiveNode(node) {
    if (!node) return false;
    const el = node.nodeType === 1 ? node : node.parentElement;
    return Boolean(el?.closest?.('.cad-imm, .cad-imm-original'));
}

/** Return true when a folded prose paragraph lacks a live sibling card owned by the active view. */
export function hasOrphanedFoldedParagraph(mesText) {
    if (!mesText?.children) return false;
    const view = views.get(mesText);
    for (const child of mesText.children) {
        if (child.localName !== 'p' && child.tagName !== 'P') continue;
        if (!child.classList?.contains(FOLDED)) continue;
        const next = child.nextSibling;
        const owned = Boolean(view && next && next.classList?.contains('cad-imm')
            && view.cards.some(card => card.original === child && card.root === next));
        if (!owned) return true;
    }
    return false;
}

/**
 * Fast path for unchanged mounted rows: updates theme in place without re-parsing
 * raw text. Returns true when handled (either kept valid or disposed on theme conflict).
 */
export function syncImmersiveIfUnchanged(mesText, snapshot) {
    const previous = views.get(mesText);
    if (!previous) return false;
    const chat = currentChat(mesText, snapshot);
    if (!chat || previous.chat !== chat || !sameSnapshotIdentity(previous.snapshot, snapshot)) return false;
    if (!intact(previous)) return false;

    const nextTheme = sanitizeHudTheme(snapshot.theme);
    const prevTheme = sanitizeHudTheme(previous.snapshot.theme);
    if (nextTheme !== prevTheme) {
        applyThemeToView(previous, nextTheme);
        if (!controlsVisible(previous)) {
            disposeImmersive(mesText);
            return true;
        }
    }
    previous.snapshot.isCurrent = snapshot.isCurrent;
    return true;
}

/**
 * Install the Auto cards after the host commits and masks the message.
 * The caller provides a snapshot from the current timeline. isCurrent,
 * when supplied, rechecks chat identity and epoch at interaction time.
 */
export function reconcileImmersive(mesText, snapshot, plan) {
    try {
        const previous = views.get(mesText);
        const chat = currentChat(mesText, snapshot);
        if (!chat || !plan?.items.length) {
            disposeImmersive(mesText);
            return;
        }

        const nextTheme = sanitizeHudTheme(snapshot.theme);
        const items = JSON.stringify(plan.items);
        if (previous?.chat === chat && previous.items === items
            && sameSnapshotIdentity(previous.snapshot, snapshot)) {
            if (!intact(previous)) {
                disposeImmersive(mesText);
                return;
            }
            const prevTheme = sanitizeHudTheme(previous.snapshot.theme);
            if (prevTheme !== nextTheme) {
                applyThemeToView(previous, nextTheme);
                if (!controlsVisible(previous)) {
                    disposeImmersive(mesText);
                    return;
                }
            }
            previous.snapshot.isCurrent = snapshot.isCurrent;
            return;
        }
        disposeImmersive(mesText);

        const doc = mesText.ownerDocument;
        const targets = selectTargets(mesText, snapshot, plan.items);
        if (!targets.length) return;
        const view = {
            chat, mesText, items, snapshot: { ...snapshot, theme: nextTheme }, showOriginal: false,
            cards: targets.map(target => createCard(doc, target, nextTheme)),
            originalButton: createButton(doc, 'ต้นฉบับ'),
        };
        view.originalButton.className = 'cad-imm-original';
        view.originalButton.dataset.hudTheme = nextTheme;
        views.set(mesText, view);
        for (const card of view.cards) {
            card.original.after(card.root);
            setFolded(card, true);
        }
        mesText.append(view.originalButton);
        if (controlsVisible(view)) attachView(view);
        else disposeImmersive(mesText);
    } catch {
        disposeImmersive(mesText);
    }
}
