/**
 * Cadence — Phase 3 Pre-Flight Profiler, Local Coverage Meter & Opposition Generator (pure logic).
 * Zero DOM and zero SillyTavern imports so everything runs under `node --test`.
 */

import { TOGGLE_DEFS, STANDARD_TAGS, DEFAULT_WORLD_FABRIC, isValidToggleValue, sanitizeSpeechMatrix } from './lib.js';
import { stripThinkingBlocks } from './hud.js';

export { DEFAULT_WORLD_FABRIC };

export const SCAN_SCOPES = Object.freeze([
    { id: 'core', label: 'แกนหลัก', hint: 'การ์ด + Greeting + Constant Lore (ประหยัดและเร็ว)' },
    { id: 'full', label: 'อ่านครบทั้งหมด', hint: 'รวม Keyword Lore ทุกเอนทรี (เหมาะกับบอท Epic)' },
    { id: 'custom', label: 'กำหนดเอง', hint: 'ตั้งเพดานจำนวนตัวอักษร หรือเลือกไม่จำกัด' },
]);

export const OPPOSITION_KINDS = Object.freeze([
    { id: 'person', label: 'บุคคล' },
    { id: 'faction', label: 'กลุ่มอำนาจ' },
    { id: 'situation', label: 'สถานการณ์' },
]);

export const OPPOSITION_DEPTHS = Object.freeze([
    { id: 'surface', label: 'ตื้น (Zone A)' },
    { id: 'active', label: 'กลาง (เปลือก+ลับ)' },
    { id: 'hidden', label: 'ลึก (ผนึก Seed)' },
]);

/**
 * Strips heavy HTML, CSS, SVG, script blocks, and base64 blobs from card/lore text
 * so Pre-Flight never wastes tokens on decorative visual templates.
 */
export function stripBotCodeNoise(raw) {
    const src = String(raw ?? '');
    if (!src) return { clean: '', strippedChars: 0 };

    const cleaned = src
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, ' ')
        .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, '[image]')
        .replace(/```(?:html|css|js|javascript)[\s\S]*?```/gi, ' ')
        .replace(/<\/?[a-z][a-z0-9-]*(?:\s+[^>]*)?>/gi, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const strippedChars = Math.max(0, src.length - cleaned.length);
    return { clean: cleaned, strippedChars };
}

/**
 * Local Pre-Scan & Coverage Meter (0 API calls).
 * Measures exact sizes, strips HTML/CSS code noise, lists EVERY skipped lore entry (no silent truncation).
 *
 * @param {{
 *   char?: any,
 *   loreEntries?: Array<{ title?: string, comment?: string, key?: string[], content?: string, constant?: boolean, disable?: boolean, enabled?: boolean }>,
 *   scope?: 'core' | 'full' | 'custom',
 *   customCharLimit?: number | null,
 * }} opts
 */
export function buildScanPacket({ char = null, loreEntries = [], scope = 'core', customCharLimit = null } = {}) {
    const validScope = ['core', 'full', 'custom'].includes(scope) ? scope : 'core';
    const limit = validScope === 'custom' && Number(customCharLimit) > 0 ? Math.round(Number(customCharLimit)) : null;

    let codeStrippedChars = 0;

    // 1. Card + Greeting
    const cardParts = [];
    const pushCardField = (label, raw) => {
        const { clean, strippedChars } = stripBotCodeNoise(raw);
        codeStrippedChars += strippedChars;
        if (clean) cardParts.push(`[${label}]\n${clean}`);
    };
    if (char) {
        pushCardField('Name', char.name);
        pushCardField('Description', char.description || char.data?.description);
        pushCardField('Personality', char.personality || char.data?.personality);
        pushCardField('Scenario', char.scenario || char.data?.scenario);
        pushCardField('Greeting', char.first_mes || char.data?.first_mes);
        pushCardField('System Prompt', char.data?.system_prompt);
        pushCardField('Creator Notes', char.data?.creator_notes);
    }
    const cardText = cardParts.join('\n\n');

    // 2. Partition Lore Entries (enabled only)
    const constantItems = [];
    const keywordItems = [];

    for (let i = 0; i < (loreEntries || []).length; i++) {
        const entry = loreEntries[i];
        if (!entry || entry.disable === true || entry.enabled === false) continue;
        const { clean, strippedChars } = stripBotCodeNoise(entry.content);
        codeStrippedChars += strippedChars;
        if (!clean) continue;
        const title = String(entry.comment || entry.title || (Array.isArray(entry.key) ? entry.key.slice(0, 3).join(', ') : '') || `Entry #${i + 1}`).trim();
        const item = { title, text: `[Lore: ${title}]\n${clean}`, chars: clean.length, constant: Boolean(entry.constant) };
        if (item.constant) constantItems.push(item);
        else keywordItems.push(item);
    }

    const totalCardChars = cardText.length;
    const totalConstantChars = constantItems.reduce((s, x) => s + x.text.length, 0);
    const totalKeywordChars = keywordItems.reduce((s, x) => s + x.text.length, 0);
    const totalCleanChars = totalCardChars + totalConstantChars + totalKeywordChars;

    const includedSections = [];
    const skippedEntries = [];
    let includedCardChars = 0;
    let includedConstantChars = 0;
    let includedKeywordChars = 0;
    let budgetUsed = 0;

    const tryInclude = (text, labelForSkip) => {
        if (!text) return true;
        if (limit !== null && budgetUsed + text.length > limit) {
            if (labelForSkip) skippedEntries.push(labelForSkip);
            return false;
        }
        includedSections.push(text);
        budgetUsed += text.length;
        return true;
    };

    // Card is always first
    if (cardText) {
        if (limit !== null && cardText.length > limit) {
            const slice = cardText.slice(0, limit);
            includedSections.push(slice);
            includedCardChars = slice.length;
            budgetUsed = slice.length;
            skippedEntries.push('ส่วนท้ายของการ์ด/Greeting (เกินเพดาน)');
        } else {
            includedSections.push(cardText);
            includedCardChars = cardText.length;
            budgetUsed += cardText.length;
        }
    }

    // Constant Lore
    for (const item of constantItems) {
        if (tryInclude(item.text, `Constant: ${item.title}`)) {
            includedConstantChars += item.text.length;
        }
    }

    // Keyword Lore
    if (validScope === 'core') {
        for (const item of keywordItems) {
            skippedEntries.push(`Keyword: ${item.title}`);
        }
    } else {
        for (const item of keywordItems) {
            if (tryInclude(item.text, `Keyword: ${item.title}`)) {
                includedKeywordChars += item.text.length;
            }
        }
    }

    const packetText = includedSections.join('\n\n');
    const includedChars = includedCardChars + includedConstantChars + includedKeywordChars;
    const coveragePct = totalCleanChars > 0 ? Math.min(100, Math.round((includedChars / totalCleanChars) * 100)) : 100;
    const estTokens = Math.ceil(packetText.length / 3.2);

    return {
        scope: validScope,
        limit,
        packetText,
        includedChars,
        totalCleanChars,
        codeStrippedChars,
        coveragePct,
        estTokens,
        counts: {
            constantTotal: constantItems.length,
            keywordTotal: keywordItems.length,
            skippedCount: skippedEntries.length,
        },
        breakdown: {
            card: { included: includedCardChars, total: totalCardChars },
            constantLore: { included: includedConstantChars, total: totalConstantChars },
            keywordLore: { included: includedKeywordChars, total: totalKeywordChars },
        },
        skippedEntries,
    };
}

/**
 * Extracts the first valid JSON object from an AI response (strips <think> and markdown fences).
 */
export function extractJsonObject(raw) {
    const clean = stripThinkingBlocks(raw)
        .replace(/```(?:json)?\s*/gi, '')
        .replace(/```/g, '')
        .trim();

    const start = clean.indexOf('{');
    const end = clean.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
        throw new Error('ไม่พบ JSON ในคำตอบของโมเดล');
    }
    return JSON.parse(clean.slice(start, end + 1));
}

/**
 * Defensive sanitizer for Zone A grounding and opposition fields:
 * removes em/en-dashes and replaces meta player terms with `{{user}}`.
 */
export function sanitizeGroundingField(raw) {
    return String(raw ?? '')
        .replace(/\s*[—–]\s*/g, ', ')
        .replace(/ผู้เล่น/g, '{{user}}')
        .replace(/\bthe\s+player\b/gi, '{{user}}')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
}

/**
 * Sanitizes spoiler-free world_fabric fields from Pre-Flight Round 1.
 */
export function sanitizeWorldFabric(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        card_kind: src.card_kind === 'world' ? 'world' : 'character',
        social_strata: sanitizeGroundingField(src.social_strata),
        culture_naming: sanitizeGroundingField(src.culture_naming),
        protagonist_hooks: sanitizeGroundingField(src.protagonist_hooks),
    };
}

/**
 * Builds API Round 1 (Pre-Flight Profiler) system + user prompts.
 */
export function buildPreflightPrompts(scanPacket) {
    const tagList = STANDARD_TAGS.map(t => t.name).join(', ');
    const system = `You are a concise literary analyst configuring a Thai roleplay narrative engine ("Cadence").
Read the character card and lore packet carefully and return ONLY one valid JSON object matching this exact schema (no prose outside JSON):
{
  "toggles": {
    "writingStyle": "card" | "inner" | "camera" | "crisp" | "lightnovel" | "dialogue" | "lyrical" | "wry" | "epic" | "action" | "gothic" | "court" | "noir" | "wuxia" | "folklore" | "melancholy" | "aware",
    "resistance": "card" | "open" | "prove" | "clash",
    "length": "flow" | "compact" | "novel" | "full",
    "pov": "card" | "third" | "second" | "first",
    "hudBundle": "off" | "scene" | "romance" | "rpg",
    "hudTheme": "clean" | "fantasy" | "oriental" | "romcom" | "gothic",
    "courtRegister": "off" | "auto" | "western" | "chinese" | "japanese" | "thai"
  },
  "speech_matrix": "Spoiler-free speech matrix or an empty string",
  "reason_th": "Short 1-2 sentence Thai explanation of why these toggles fit the bot",
  "grounding": {
    "theme_tone": "Concise English theme and tone (1 short line; keep Thai proper nouns in parentheses if present on the card, e.g. Kingdom of Eldor (ราชอาณาจักรเอลดอร์))",
    "period_era": "Concise English period/era (1 short line; keep Thai proper nouns in parentheses if present)",
    "setting": "Concise English main starting setting and social atmosphere (1-2 short lines; keep Thai proper nouns in parentheses if present)",
    "logic_boundaries": "Concise English world rules, power limits, or realism constraints (1-2 short lines; keep Thai proper nouns in parentheses if present)"
  },
  "world_fabric": {
    "card_kind": "character" | "world",
    "social_strata": "Concise English list of real factions, classes, guilds, ranks, or occupations in this world (1-2 short lines, spoiler-free)",
    "culture_naming": "Concise English cultural roots, forms of address, customs, and naming conventions (1-2 short lines)",
    "protagonist_hooks": "Concise English organic roles, social niches, or starting positions where {{user}} fits naturally in this world (1-2 short lines, spoiler-free)"
  },
  "tags": ["1 to 3 core genre/theme tags chosen STRICTLY from: ${tagList} (add \"Status\" whenever hudBundle is \"romance\" or \"rpg\" or the card uses a status/affection panel)"],
  "opposition_status": "found" | "weak" | "none",
  "opposition_note_th": "Short 1-sentence Thai note on whether a concrete antagonist/conflict exists"
}
CRITICAL RULES:
- Write all "grounding" and "world_fabric" values in concise English so they blend seamlessly with Zone A, preserving Thai proper nouns/titles in parentheses when present in the card.
- Never use em-dashes (U+2014) or semicolons (;) inside "grounding" or "world_fabric" values.
- Always refer to the protagonist as {{user}}, never write "ผู้เล่น" or "the player".
- Never leak hidden plot twists, secret identities, or spoilers from Keyword Lore into "grounding" or "world_fabric". Keep both strictly spoiler-free and surface-level.
- In "world_fabric", set "card_kind" to "world" for world/narrator/multi-character RPG cards, and "character" for single-character bot cards.
- Choose "tags" strictly from the allowed ${STANDARD_TAGS.length} names.
- Whenever "hudBundle" is "romance" or "rpg" (or the card tracks status/affection values), include "Status" in "tags" so Memory Hub tracks latest status values cleanly.
- Choose "novel" as the baseline "length" for general Thai novel/roleplay bots; pick "flow" or "compact" only for bots designed specifically for short, rapid chat banter.
- In "grounding.theme_tone", describe ONLY genre, emotional tone, mood, and chemistry. NEVER include media or prose-format labels such as "light novel", "web novel", "isekai", "manga", "anime", or "ไลท์โนเวล" (format labels inadvertently compress paragraph length).
- Pick "toggles.writingStyle" from the 17 options to match the card's true prose flavor:
  * General / Camera: "card" (default when the card already defines a strong voice), "inner" (deep interiority), "camera" (external observation), "crisp" (lean/spare), "lightnovel" (brisk banter & comedic asides), "dialogue" (conversation-led without gag rhythm), "lyrical" (slow sensory atmosphere), "wry" (dryly observant narrator wit).
  * Scale & Genre Voices: "epic" (grand war/space-opera/high-fantasy scale), "action" (kinetic combat), "gothic" (creeping dread/horror/mystery), "court" (political intrigue & polite verbal fencing), "noir" (hard-boiled urban crime/cyberpunk), "wuxia" (Chinese martial/xianxia/palace cadence), "folklore" (mythic oral-tale & fae bargains), "melancholy" (quiet grief in negative space), "aware" (mono no aware, serene poignancy of impermanence & seasons).
- Pick "toggles.hudTheme" to match the world's aesthetic craft:
  * "fantasy": high fantasy, RPG, sword & sorcery, epic adventure, mythic/folklore worlds.
  * "oriental": Chinese wuxia/xianxia, palace/harem intrigue, historical Japanese/Heian, East Asian historical or mythological settings.
  * "romcom": romantic comedy, slice of life, school/campus, lighthearted modern banter, cozy or light-novel vibe.
  * "gothic": gothic horror, Victorian/manor mystery, occult suspense, noir crime, dark psychological intrigue.
  * "clean": contemporary realism, sci-fi/cyberpunk, neutral or mixed settings where none of the 4 craft themes clearly fit.
Register Detection (conservative):
- Set toggles.courtRegister to "off" and speech_matrix to "" for modern, equal-status, office, school, or slice-of-life cards.
- Enable a register only when the card clearly relies on royalty, nobility, court etiquette, master-servant bonds, or period social rank. Use "auto" to follow World Grounding when the family is unclear.
- Check the greeting and dialogue examples. Preserve exact Thai titles, English honorifics (e.g., My Lord, Your/His Majesty, Her Highness), or transliterations as used on the card.
- For an enabled register, write speech_matrix in concise English (max 5 lines, under 450 characters, no em-dashes or semicolons). Use only public, spoiler-free information, with no hidden identities, rank reveals, or secret relationships.
  Line 1: World: <court/era tone, exact title convention, and banned cross-era Thai terms>
  Lines 2-4: <Speaker> -> <Target>: public [<pronoun/title>] | private [<register or "same">]
  Optional last line: Trap: <single likeliest register error for this card>
- Keep any internal reasoning very brief (under 150 words) and output the raw JSON immediately.
- Output raw JSON only.`;

    const user = `Analyze this character packet (coverage ${scanPacket.coveragePct}%):\n\n${scanPacket.packetText || '(empty card)'}`;
    return { system, user };
}

/**
 * Strictly validates and sanitizes API Round 1 (Pre-Flight Profiler) JSON output.
 */
export function parsePreflightResponse(raw) {
    const obj = extractJsonObject(raw);
    const allowedTags = new Map(STANDARD_TAGS.map(t => [t.name.toLowerCase(), t.name]));

    const rawToggles = obj.toggles && typeof obj.toggles === 'object' ? obj.toggles : {};
    const toggles = {};
    for (const key of ['writingStyle', 'resistance', 'length', 'pov', 'hudBundle', 'hudTheme']) {
        const v = String(rawToggles[key] ?? '').trim();
        if (isValidToggleValue(key, v, { allowInherit: false })) {
            toggles[key] = v;
        }
    }

    if (isValidToggleValue('courtRegister', rawToggles.courtRegister, { allowInherit: false })) {
        toggles.courtRegister = rawToggles.courtRegister;
    }
    const speech_matrix = toggles.courtRegister && toggles.courtRegister !== 'off'
        ? sanitizeSpeechMatrix(obj.speech_matrix)
        : '';

    const g = obj.grounding && typeof obj.grounding === 'object' ? obj.grounding : {};
    const grounding = {
        theme_tone: sanitizeGroundingField(g.theme_tone),
        period_era: sanitizeGroundingField(g.period_era),
        setting: sanitizeGroundingField(g.setting),
        logic_boundaries: sanitizeGroundingField(g.logic_boundaries),
    };

    const world_fabric = obj.world_fabric && typeof obj.world_fabric === 'object'
        ? sanitizeWorldFabric(obj.world_fabric)
        : { ...DEFAULT_WORLD_FABRIC };

    const tags = [];
    let hasStatus = false;
    if (Array.isArray(obj.tags)) {
        for (const t of obj.tags) {
            const matched = allowedTags.get(String(t ?? '').trim().toLowerCase());
            if (!matched || tags.includes(matched)) continue;
            if (matched === 'Status') {
                hasStatus = true;
                continue;
            }
            if (tags.length < 3) tags.push(matched);
        }
    }
    const hudNeedsStatus = toggles.hudBundle === 'romance' || toggles.hudBundle === 'rpg';
    if ((hasStatus || hudNeedsStatus) && !tags.includes('Status')) {
        tags.push('Status');
    }

    const oppStatus = ['found', 'weak', 'none'].includes(obj.opposition_status)
        ? obj.opposition_status
        : 'none';

    return {
        toggles,
        reason_th: String(obj.reason_th ?? '').trim(),
        grounding,
        world_fabric,
        speech_matrix,
        tags,
        opposition_status: oppStatus,
        opposition_note_th: String(obj.opposition_note_th ?? '').trim(),
    };
}

/**
 * Builds API Round 2 (Opposition Generator) system + user prompts for the 3x3 matrix.
 */
export function buildOppositionPrompts({ kind = 'person', depth = 'surface', grounding = {}, charName = '', charSummary = '', userHint = '' } = {}) {
    const validKind = ['person', 'faction', 'situation'].includes(kind) ? kind : 'person';
    const validDepth = ['surface', 'active', 'hidden'].includes(depth) ? depth : 'surface';

    const depthRules = validDepth === 'surface'
        ? `- depth is "surface": Put the complete visible opposition profile in "zone_a_text" (concise English, 2-4 lines) and set "ouroboros_seed_en" to null.`
        : validDepth === 'active'
            ? `- depth is "active": Put ONLY the publicly visible shell/friction in "zone_a_text" (concise English, 2-3 lines, no secret agenda) and seal the hidden agenda, real leverage, and escalation beats in "ouroboros_seed_en" (terse English, 3-5 lines).`
            : `- depth is "hidden": Keep "zone_a_text" 100% spoiler-free and nameless (either empty string "" or 1 subtle line of faint atmosphere in concise English only; NEVER mention any name, mastermind, or secret!). Seal the true identity, motive, clues, and reveal arc in "ouroboros_seed_en" (terse English, 4-6 lines).`;

    const system = `You are a story architect crafting an organic opposition force for a Thai roleplay story.
Return ONLY one valid JSON object (no prose outside JSON):
{
  "title_th": "Short Thai label for this opposition",
  "summary_th": "1-2 sentence Thai summary for the player preview (spoiler-safe if hidden)",
  "zone_a_text": "Concise English text injected into Zone A according to depth rules (preserve Thai proper nouns in parentheses if present)",
  "ouroboros_seed_en": "Terse English hidden seed for Ouroboros, or null when depth is surface"
}
Rules:
- Kind: "${validKind}" (person = individual rival/antagonist, faction = institution/guild/house, situation = systemic threat/countdown/scarcity).
${depthRules}
- Write "zone_a_text" in concise English (keeping Thai proper nouns in parentheses if present), never use em-dashes (U+2014), and always use {{user}} instead of "ผู้เล่น" or "the player".
- When naming a newly invented antagonist, noble house, or faction, avoid overused LLM stock names (e.g., Vance, Thorne, Blackwood, Sterling, Mercer, Elara, Lyra, Kaelen, Silas) and choose plain, tasteful names fitting the setting's culture and era (never rename characters already established in the card or Lorebook).
- Fit the World Grounding and logic boundaries strictly. Do not break genre or era.
- Keep any internal reasoning very brief (under 150 words) and output the raw JSON immediately.`;

    const groundingLines = [
        grounding.theme_tone && `Theme/Tone: ${grounding.theme_tone}`,
        grounding.period_era && `Era: ${grounding.period_era}`,
        grounding.setting && `Setting: ${grounding.setting}`,
        grounding.logic_boundaries && `Logic Boundaries: ${grounding.logic_boundaries}`,
    ].filter(Boolean).join('\n');

    const user = [
        charName && `Character / Story: ${charName}`,
        groundingLines && `World Grounding:\n${groundingLines}`,
        charSummary && `Brief Context:\n${String(charSummary).slice(0, 2000)}`,
        userHint && `Player preference / hint: ${userHint}`,
    ].filter(Boolean).join('\n\n');

    return { system, user };
}

/**
 * Strictly validates API Round 2 (Opposition Generator) JSON output and enforces depth isolation.
 */
export function parseOppositionResponse(raw, { kind = 'person', depth = 'surface' } = {}) {
    const obj = extractJsonObject(raw);
    const validKind = ['person', 'faction', 'situation'].includes(kind) ? kind : 'person';
    const validDepth = ['surface', 'active', 'hidden'].includes(depth) ? depth : 'surface';

    const zoneAText = sanitizeGroundingField(obj.zone_a_text);
    const rawSeed = obj.ouroboros_seed_en == null ? '' : String(obj.ouroboros_seed_en).trim();

    return {
        kind: validKind,
        depth: validDepth,
        title_th: String(obj.title_th ?? '').trim(),
        summary_th: String(obj.summary_th ?? '').trim(),
        zone_a_text: zoneAText,
        // Enforce surface depth invariant: no Ouroboros seed when depth is 'surface'
        ouroboros_seed_en: validDepth === 'surface' ? '' : rawSeed,
    };
}

/**
 * Checks whether Ouroboros already has locked fates or threads in this chat
 * so Opposition Generator can advise the user on timing.
 */
export function checkOuroborosTiming(chatMetadata) {
    const ouro = chatMetadata?.ouroboros;
    if (!ouro || typeof ouro !== 'object') {
        return { active: false, hasLockedFate: false, seedCount: 0, note: '' };
    }
    const fates = Array.isArray(ouro.fates) ? ouro.fates : [];
    const seeds = Array.isArray(ouro.seeds) ? ouro.seeds : [];
    const hasLockedFate = fates.some(f => f && (f.locked || f.status === 'locked' || f.state === 'locked'));
    const note = hasLockedFate
        ? 'Ouroboros ล็อกชะตาในแชทนี้แล้ว — หากสร้างฝ่ายตรงข้ามระดับลึกตอนนี้ แนะนำคัดลอก Seed ไปวางหรือเริ่มในแชท/ภาคใหม่เพื่อไม่ให้ทับโครงเดิม'
        : seeds.length > 0
            ? `Ouroboros เก็บปมไว้แล้ว ${seeds.length} ปม — สร้างฝ่ายตรงข้ามตอนนี้ยังสอดแทรกเข้าชะตาได้ทัน`
            : '';
    return { active: true, hasLockedFate, seedCount: seeds.length, note };
}

/** Helper to check which standard toggle options exist (for tests / UI). */
export function toggleOptionLabel(key, value) {
    const def = TOGGLE_DEFS.find(d => d.key === key);
    return def?.options.find(o => o.value === value)?.label || String(value ?? '');
}
