import { readImmersiveQuote } from './immersive.js';

const FOLDED = 'cad-imm-folded';
const OCCLUDED = '[hidden], [inert], [aria-hidden="true"], .cad-hud-masked';
const IDENTITY_KEYS = ['chatId', 'botKey', 'mesid', 'messageRef', 'raw', 'epoch', 'mode', 'allowThought'];
const LABELS = Object.freeze({
    thought: ['เสียงในใจ', 'พับเสียงในใจ'],
    letter: ['เปิดจดหมาย', 'พับจดหมาย'],
    ticket: ['พลิกตั๋ว', 'พลิกตั๋วกลับ'],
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

function createButton(doc, text) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = text;
    return button;
}

function createCard(doc, target) {
    const { item } = target;
    const root = doc.createElement('div');
    root.className = 'cad-imm';
    const [closedLabel, openLabel] = LABELS[item.kind];
    const speaker = item.kind === 'thought' ? ` · ${item.speaker}` : '';
    const closed = closedLabel + speaker;
    const button = createButton(doc, closed);
    const panel = doc.createElement('div');
    panel.className = 'cad-imm-panel';
    do {
        panel.id = `cad-imm-panel-${++nextPanel}`;
    } while (doc.getElementById(panel.id));
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', panel.id);
    root.append(button, panel);
    return { ...target, root, button, panel, closed, open: openLabel + speaker, folded: false };
}

function setExpanded(card, expanded) {
    card.panel.textContent = expanded ? card.item.text : '';
    card.panel.hidden = !expanded;
    card.button.setAttribute('aria-expanded', String(expanded));
    card.button.textContent = expanded ? card.open : card.closed;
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

function intact(view) {
    const { mesText, originalButton } = view;
    return originalButton.parentNode === mesText && originalButton.classList.contains('cad-imm-original')
        && view.cards.every(card => (
            card.original.parentNode === mesText && card.original.nextSibling === card.root
            && card.root.classList.contains('cad-imm')
            && card.button.parentNode === card.root && card.panel.parentNode === card.root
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
    if (card) setExpanded(card, card.panel.hidden);
    else toggleOriginal(view);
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
        delegate = { controls, click, keydown, count: 0 };
        delegates.set(view.chat, delegate);
        view.chat.addEventListener('click', click);
        view.chat.addEventListener('keydown', keydown);
    }
    delegate.controls.set(view.originalButton, { view });
    for (const card of view.cards) delegate.controls.set(card.button, { view, card });
    delegate.count++;
    view.delegate = delegate;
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
    delegate.controls.delete(view.originalButton);
    for (const card of view.cards) delegate.controls.delete(card.button);
    if (--delegate.count === 0) {
        view.chat.removeEventListener('click', delegate.click);
        view.chat.removeEventListener('keydown', delegate.keydown);
        delegates.delete(view.chat);
    }
}

/**
 * Install the Auto prototype after the host commits and masks the message.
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

        const items = JSON.stringify(plan.items);
        if (previous?.chat === chat && previous.items === items
            && IDENTITY_KEYS.every(key => previous.snapshot[key] === snapshot[key])
            && (previous.snapshot.swipe_id ?? 0) === (snapshot.swipe_id ?? 0)) {
            if (!intact(previous)
                || (previous.snapshot.theme !== snapshot.theme && !controlsVisible(previous))) {
                disposeImmersive(mesText);
            } else {
                previous.snapshot.theme = snapshot.theme;
                previous.snapshot.isCurrent = snapshot.isCurrent;
            }
            return;
        }
        disposeImmersive(mesText);

        const doc = mesText.ownerDocument;
        const targets = selectTargets(mesText, snapshot, plan.items);
        if (!targets.length) return;
        const view = {
            chat, mesText, items, snapshot: { ...snapshot }, showOriginal: false,
            cards: targets.map(target => createCard(doc, target)),
            originalButton: createButton(doc, 'ต้นฉบับ'),
        };
        view.originalButton.className = 'cad-imm-original';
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
