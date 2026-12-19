/**
 * Cadence — Phase 3 Connection Manager AI runner & Linked Lorebook loader.
 * Uses SillyTavern.getContext() only (zero internal ST module imports).
 */

const ctx = () => globalThis.SillyTavern?.getContext?.() ?? {};

/** Lists supported profiles from SillyTavern's Connection Manager. */
export function listConnectionProfiles() {
    try {
        const list = ctx().ConnectionManagerRequestService?.getSupportedProfiles?.();
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

export function resolveProfileId(id) {
    if (!id || id === 'main') return 'main';
    return listConnectionProfiles().some(p => p.id === id) ? id : 'main';
}

export function profileLabel(id) {
    if (!id || id === 'main') return 'API หลักของ ST';
    const found = listConnectionProfiles().find(p => p.id === id);
    return found ? found.name : 'API หลักของ ST (โปรไฟล์เดิมหาย)';
}

/**
 * Normalizes World Info entries from either an embedded character_book or loadWorldInfo().
 */
function normalizeLoreEntries(raw) {
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : Object.values(raw);
    return list.filter(e => e && typeof e === 'object').map(e => ({
        title: e.comment || e.name || '',
        comment: e.comment || e.name || '',
        key: Array.isArray(e.key) ? e.key : (Array.isArray(e.keys) ? e.keys : []),
        content: String(e.content ?? ''),
        constant: Boolean(e.constant),
        disable: Boolean(e.disable) || e.enabled === false,
        enabled: e.enabled !== false && !e.disable,
    }));
}

/**
 * Loads embedded character_book entries + linked primary/extra World Info books for a character.
 */
export async function loadCharacterLoreEntries(char) {
    if (!char) return { entries: [], books: [] };
    const entries = [];
    const books = [];
    const seenBooks = new Set();

    // 1. Embedded character_book
    const embedded = char.data?.character_book?.entries;
    if (embedded) {
        entries.push(...normalizeLoreEntries(embedded));
        books.push('Character Book (ในตัวการ์ด)');
    }

    // 2. Linked World Info books via ctx().loadWorldInfo()
    const c = ctx();
    const bookNames = [];
    const primaryBook = char.data?.extensions?.world;
    if (primaryBook) bookNames.push(String(primaryBook));

    const extraBooks = c.worldInfoSettings?.character_extra_books?.[char.avatar]
        || char.data?.extensions?.extra_world_books;
    if (Array.isArray(extraBooks)) {
        for (const b of extraBooks) if (b) bookNames.push(String(b));
    }

    if (typeof c.loadWorldInfo === 'function') {
        for (const name of bookNames) {
            if (!name || seenBooks.has(name)) continue;
            seenBooks.add(name);
            try {
                const data = await c.loadWorldInfo(name);
                if (data?.entries) {
                    entries.push(...normalizeLoreEntries(data.entries));
                    books.push(name);
                }
            } catch { /* skip unreadable lorebook */ }
        }
    }

    return { entries, books };
}

/** Detects whether a Connection Manager profile targets Gemini (MakerSuite / Vertex / Gemini model ID). */
export function isGeminiConnectionProfile(profile) {
    if (!profile || typeof profile !== 'object') return false;
    const api = String(profile.api || '').toLowerCase();
    const model = String(profile.model || '').toLowerCase();
    const name = String(profile.name || '').toLowerCase();
    return api === 'makersuite'
        || api === 'vertexai'
        || /gemini/.test(model)
        || /gemini/.test(name);
}

/** Builds provider-safe override options for ConnectionManagerRequestService.sendRequest(). */
export function buildBackgroundRequestOverride({ profile = null, temperature } = {}) {
    const override = {};
    if (Number.isFinite(Number(temperature))) {
        override.temperature = Number(temperature);
    }
    if (isGeminiConnectionProfile(profile)) {
        override.reasoning_effort = 'low';
    }
    return Object.keys(override).length > 0 ? override : undefined;
}

/**
 * Calls the chosen Connection Manager profile (or ST's main API) in the background.
 * Supports AbortSignal cancel and timeout; never swallows errors.
 */
export async function callBackgroundModel({
    profileId = 'main',
    system = '',
    user = '',
    maxTokens = 4096,
    temperature = 0.2,
    timeoutSec = 90,
    signal,
} = {}) {
    const c = ctx();
    const resolved = resolveProfileId(profileId);
    const messages = [
        { role: 'system', content: system },
        { role: 'user', content: user },
    ];
    const timeoutMs = Math.max(15, Number(timeoutSec) || 90) * 1000;

    if (signal?.aborted) throw new Error('ยกเลิกคำขอแล้ว');

    if (resolved === 'main') {
        if (typeof c.generateRaw !== 'function') {
            throw new Error('ไม่พบ API generateRaw ใน SillyTavern');
        }
        let timer;
        const timeoutP = new Promise((_, rej) => {
            timer = setTimeout(() => rej(new Error(`โมเดลไม่ตอบภายใน ${Math.round(timeoutMs / 1000)} วินาที`)), timeoutMs);
        });
        const abortP = new Promise((_, rej) => {
            signal?.addEventListener('abort', () => rej(new Error('ยกเลิกคำขอแล้ว')), { once: true });
        });
        try {
            const text = await Promise.race([
                c.generateRaw({ prompt: structuredClone(messages), responseLength: maxTokens }),
                timeoutP,
                abortP,
            ]);
            const out = String(text ?? '').trim();
            if (!out) throw new Error('โมเดลคืนค่าว่าง — ลองเปลี่ยนโปรไฟล์หรือตรวจโควตา API');
            return { text: out, profileLabel: profileLabel(resolved) };
        } finally {
            clearTimeout(timer);
        }
    }

    const svc = c.ConnectionManagerRequestService;
    if (!svc || typeof svc.sendRequest !== 'function') {
        throw new Error('Connection Manager ไม่พร้อมใช้งาน');
    }

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const onAbort = () => ac.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
        const opts = {
            stream: false,
            signal: ac.signal,
            extractData: true,
            includePreset: false,
        };
        const selectedProfile = listConnectionProfiles().find(p => p.id === resolved) || null;
        const override = buildBackgroundRequestOverride({ profile: selectedProfile, temperature });

        const callSend = ov => (ov
            ? svc.sendRequest(resolved, structuredClone(messages), maxTokens, opts, ov)
            : svc.sendRequest(resolved, structuredClone(messages), maxTokens, opts));

        let res;
        try {
            res = await callSend(override);
        } catch (err) {
            const msg = String(err?.message || err || '');
            // Defensive fallback if an OpenAI-compatible proxy rejects reasoning_effort
            if (override?.reasoning_effort && !signal?.aborted && !ac.signal.aborted && /reasoning_effort/i.test(msg)) {
                const fallbackOverride = { ...override };
                delete fallbackOverride.reasoning_effort;
                res = await callSend(Object.keys(fallbackOverride).length > 0 ? fallbackOverride : undefined);
            } else {
                throw err;
            }
        }
        const text = typeof res === 'string' ? res : String(res?.content ?? '');
        if (!text.trim()) throw new Error('โมเดลคืนค่าว่าง — ตรวจ key หรือลองโปรไฟล์อื่น');
        return { text: text.trim(), profileLabel: profileLabel(resolved) };
    } catch (err) {
        if (signal?.aborted) throw new Error('ยกเลิกคำขอแล้ว');
        if (ac.signal.aborted) throw new Error(`โมเดลไม่ตอบภายใน ${Math.round(timeoutMs / 1000)} วินาที`);
        throw new Error(err?.message || String(err));
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
    }
}
