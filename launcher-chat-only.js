// SillyTavern and TauriTavern share the top-level drawers and legacy panels.
// Use stable selectors so closed surfaces can be watched before they open.
const SURFACES = [
    '#chat > .welcomePanel',
    '.drawer-content',
    'dialog',
    '[role="dialog"]',
    '[role="alertdialog"]',
    '[aria-modal="true"]',
    '#shadow_popup',
    '#character_popup',
    '#shadow_select_chat_popup',
    '#dialogue_del_mes',
    '#curEditTextarea',
    '.reasoning_edit_textarea',
    '#options',
    '#extensionsMenu',
    '.popper-modal',
].join(', ');

const INACTIVE = '[hidden], [aria-hidden="true"], .cad-hidden, .drawer-content.closedDrawer:not(.openDrawer)';
const OUTSIDE_SURFACES = '#cad_launcher, #toast-container, [role="tooltip"]';
const ATTRIBUTES = ['class', 'style', 'hidden', 'aria-hidden', 'aria-modal', 'role', 'open'];

function isBlocking(surface) {
    if (!surface.isConnected || !surface.matches(SURFACES) || surface.closest(INACTIVE)) return false;
    if (surface.tagName === 'DIALOG' && !surface.open) return false;
    // Ignore hidden ancestors and stylesheet-hidden panels, even when kept mounted.
    return surface.getClientRects().length > 0 && getComputedStyle(surface).visibility === 'visible';
}

export function watchExpandBlockers(onChange) {
    const surfaces = new Set();
    const attributes = new MutationObserver(onChange);
    const children = new MutationObserver(records => {
        let changed = false;
        for (const { target, addedNodes, removedNodes } of records) {
            if (target.closest(OUTSIDE_SURFACES)) continue;
            for (const node of addedNodes) changed = collect(node) || changed;
            for (const node of removedNodes) {
                // A moved surface may still be connected but have different ancestors.
                if (node.nodeType === 1 && [...surfaces].some(surface => node.contains(surface))) changed = true;
            }
        }
        if (!changed) return;
        watchAttributes();
        onChange();
    });

    function collect(root) {
        if (root.nodeType !== 1 || root.closest(OUTSIDE_SURFACES)) return false;
        let found = root.matches(SURFACES);
        if (found) surfaces.add(root);
        for (const surface of root.querySelectorAll(SURFACES)) {
            if (surface.closest(OUTSIDE_SURFACES)) continue;
            surfaces.add(surface);
            found = true;
        }
        return found;
    }

    function watchAttributes() {
        attributes.disconnect();
        const observed = new Set();
        for (const surface of surfaces) {
            if (!surface.isConnected || surface.closest(OUTSIDE_SURFACES)) {
                surfaces.delete(surface);
                continue;
            }
            for (let node = surface; node && !observed.has(node); node = node.parentElement) {
                observed.add(node);
                attributes.observe(node, { attributeFilter: ATTRIBUTES });
            }
        }
    }

    collect(document.body);
    watchAttributes();
    children.observe(document.body, { childList: true, subtree: true });

    return {
        hasBlocker: () => [...surfaces].some(isBlocking),
        disconnect() {
            children.disconnect();
            attributes.disconnect();
            surfaces.clear();
        },
    };
}
