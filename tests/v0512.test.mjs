import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../lib.js';
import {
    CHAT_SURFACE_PARTICIPANT_ID,
    detectTauriChatSurface,
    createChatSurfaceHudParticipant,
    registerChatSurfaceHudParticipant,
    shouldAttachVirtualizedScrollFallback,
} from '../hud.js';

test('v0.5.12 detectTauriChatSurface feature-detects safely across upstream ST and TauriTavern modes', () => {
    // Upstream SillyTavern (no __TAURITAVERN__)
    const st = detectTauriChatSurface({});
    assert.deepEqual(st, {
        isTauriTavern: false,
        available: false,
        managedOwnershipRequired: false,
        surface: null,
    });

    // TauriTavern without chatSurface API
    const tauriLegacy = detectTauriChatSurface({ __TAURITAVERN__: { abiVersion: 2 } });
    assert.equal(tauriLegacy.isTauriTavern, true);
    assert.equal(tauriLegacy.available, false);
    assert.equal(tauriLegacy.managedOwnershipRequired, false);

    // TauriTavern with chatSurface API present, but virtualization OFF
    const surfaceOff = {
        isManagedOwnershipRequired: () => false,
        registerParticipant: () => {},
    };
    const tauriStatic = detectTauriChatSurface({
        __TAURITAVERN__: { api: { chatSurface: surfaceOff } },
    });
    assert.equal(tauriStatic.isTauriTavern, true);
    assert.equal(tauriStatic.available, true);
    assert.equal(tauriStatic.managedOwnershipRequired, false);
    assert.equal(tauriStatic.surface, surfaceOff);

    // TauriTavern with isManagedOwnershipRequired throwing -> safe false
    const surfaceBroken = {
        isManagedOwnershipRequired: () => { throw new Error('boom'); },
    };
    const tauriBroken = detectTauriChatSurface({
        __TAURITAVERN__: { api: { chatSurface: surfaceBroken } },
    });
    assert.equal(tauriBroken.available, true);
    assert.equal(tauriBroken.managedOwnershipRequired, false);

    // TauriTavern with Chat DOM Virtualization ON
    const surfaceOn = {
        isManagedOwnershipRequired: () => true,
        registerParticipant: () => {},
    };
    const tauriVirt = detectTauriChatSurface({
        __TAURITAVERN__: { api: { chatSurface: surfaceOn } },
    });
    assert.equal(tauriVirt.isTauriTavern, true);
    assert.equal(tauriVirt.available, true);
    assert.equal(tauriVirt.managedOwnershipRequired, true);
    assert.equal(tauriVirt.surface, surfaceOn);
});

test('v0.5.12 createChatSurfaceHudParticipant runs strictly synchronously without mutating chat[].mes', () => {
    const rawMsg = 'เสียงฝีเท้าหยุดลงหน้าประตู\n<hud>\nloc: โถงทางเดิน\ntime: ดึก\n</hud>';
    const chat = [
        { is_user: true, mes: 'เดินไปเปิดประตู' },
        { is_user: false, mes: rawMsg },
    ];
    const calls = [];

    const participant = createChatSurfaceHudParticipant({
        shouldSkip: (mesid, payload) => payload?.isUser === true || chat[Number(mesid)]?.is_user === true,
        getRawText: mesid => chat[Number(mesid)]?.mes || '',
        maskElement: (el, opts) => {
            calls.push({ el, opts });
        },
    });

    assert.equal(participant.id, CHAT_SURFACE_PARTICIPANT_ID);
    assert.equal(participant.protocolVersion, 1);

    const el1 = { tagName: 'DIV', id: 'msg-1' };
    const retPrepare = participant.prepareContent({ mesid: 1, content: el1 });
    assert.equal(retPrepare, undefined, 'prepareContent must be strictly synchronous (no Promise)');

    const retCommit = participant.didCommitContent({ mesid: '1', content: el1 });
    assert.equal(retCommit, undefined, 'didCommitContent must be strictly synchronous (no Promise)');

    assert.equal(calls.length, 2);
    assert.equal(calls[0].el, el1);
    assert.deepEqual(calls[0].opts, { streaming: false, rawText: rawMsg });
    assert.equal(calls[1].el, el1);
    assert.deepEqual(calls[1].opts, { streaming: false, rawText: rawMsg });

    // User messages are skipped
    participant.prepareContent({ mesid: 0, content: { id: 'msg-0' } });
    participant.didCommitContent({ mesid: 1, isUser: true, content: el1 });
    assert.equal(calls.length, 2);

    // Null/empty payloads never throw
    participant.prepareContent(null);
    participant.didCommitContent({ mesid: 1, content: null });
    assert.equal(calls.length, 2);

    // Invariant: chat[i].mes is never mutated
    assert.equal(chat[1].mes, rawMsg);
});

test('v0.5.12 registerChatSurfaceHudParticipant registers cleanly and falls back gracefully when unavailable or throwing', () => {
    // 1. Upstream SillyTavern -> unavailable, no scroll fallback needed
    const stRes = registerChatSurfaceHudParticipant({ win: {} });
    assert.equal(stRes.registered, false);
    assert.equal(stRes.reason, 'unavailable');
    assert.equal(shouldAttachVirtualizedScrollFallback({ win: {}, chatSurfaceState: stRes }), false);

    // 2. TauriTavern static chat (virtualization off) -> not_required
    const staticWin = {
        __TAURITAVERN__: {
            api: {
                chatSurface: {
                    isManagedOwnershipRequired: () => false,
                    registerParticipant: () => { throw new Error('should not be called'); },
                },
            },
        },
    };
    const staticRes = registerChatSurfaceHudParticipant({ win: staticWin });
    assert.equal(staticRes.registered, false);
    assert.equal(staticRes.reason, 'not_required');

    // 3. TauriTavern virtualized chat -> registers v1 participant & skips scroll fallback
    let registeredParticipant = null;
    let disposed = false;
    const virtWin = {
        __TAURITAVERN__: {
            api: {
                chatSurface: {
                    isManagedOwnershipRequired: () => true,
                    registerParticipant: p => {
                        registeredParticipant = p;
                        return () => { disposed = true; };
                    },
                },
            },
        },
    };
    const masked = [];
    const virtRes = registerChatSurfaceHudParticipant({
        win: virtWin,
        getRawText: () => 'prose\n<hud>\nloc: A\n</hud>',
        maskElement: (el, opts) => masked.push({ el, opts }),
    });
    assert.equal(virtRes.registered, true);
    assert.equal(virtRes.reason, 'registered');
    assert.equal(virtRes.managedOwnershipRequired, true);
    assert.equal(registeredParticipant?.protocolVersion, 1);
    assert.equal(registeredParticipant?.id, 'cadence/hud-mask');
    assert.equal(shouldAttachVirtualizedScrollFallback({ win: virtWin, chatSurfaceState: virtRes }), false);

    registeredParticipant.prepareContent({ mesid: 5, content: { id: 'node-5' } });
    assert.equal(masked.length, 1);
    assert.equal(masked[0].opts.streaming, false);

    virtRes.dispose?.();
    assert.equal(disposed, true);

    // 4. Late registration throws (non-whitelisted extension after first projection) -> graceful Layer 2 fallback
    const lateThrowWin = {
        __TAURITAVERN__: {
            api: {
                chatSurface: {
                    isManagedOwnershipRequired: () => true,
                    registerParticipant: () => {
                        throw new Error('Late participant registration rejected after first projection');
                    },
                },
            },
        },
    };
    const lateRes = registerChatSurfaceHudParticipant({ win: lateThrowWin });
    assert.equal(lateRes.registered, false);
    assert.equal(lateRes.reason, 'register_failed');
    assert.equal(lateRes.managedOwnershipRequired, true);
    assert.ok(lateRes.error instanceof Error);
    assert.equal(shouldAttachVirtualizedScrollFallback({ win: lateThrowWin, chatSurfaceState: lateRes }), true);

    // 5. Missing registerParticipant function -> graceful Layer 2 fallback
    const noFnWin = {
        __TAURITAVERN__: {
            api: {
                chatSurface: {
                    isManagedOwnershipRequired: () => true,
                },
            },
        },
    };
    const noFnRes = registerChatSurfaceHudParticipant({ win: noFnWin });
    assert.equal(noFnRes.registered, false);
    assert.equal(noFnRes.reason, 'no_register_fn');
    assert.equal(shouldAttachVirtualizedScrollFallback({ win: noFnWin, chatSurfaceState: noFnRes }), true);
});

test('v0.5.12 manifest.json and index.js wire activate hook, ChatSurface v1, and virtualized scroll fallback', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const indexSrc = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');

    assert.equal(manifest.version, VERSION);
    assert.equal(pkg.version, VERSION);
    assert.deepEqual(manifest.hooks, { activate: 'activate' });

    assert.match(indexSrc, /export function activate\(\)/);
    assert.match(indexSrc, /registerChatSurfaceHudParticipant\(/);
    assert.match(indexSrc, /shouldAttachVirtualizedScrollFallback\(/);
    assert.match(indexSrc, /const maskedElementSigs = new WeakMap\(\)/);
    assert.match(indexSrc, /chatObserverRoot\.isConnected/);
    assert.match(indexSrc, /addEventListener\('scroll',\s*chatScrollHandler,\s*\{\s*passive:\s*true\s*\}\)/);
    assert.match(indexSrc, /MORE_MESSAGES_LOADED/);
});
