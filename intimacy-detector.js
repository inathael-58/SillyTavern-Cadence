/**
 * Cadence — pure intimacy signal detector for Auto-mode choreography soft-trigger.
 * Zero DOM and zero SillyTavern imports so everything runs under `node --test`.
 */

import { stripFxLines } from './immersive.js';

const METADATA_BLOCK_PATTERNS = Object.freeze([
    /<hud\b[^>]*>[\s\S]*?<\/hud>/gi,
    /<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi,
    /<thought\b[^>]*>[\s\S]*?<\/thought>/gi,
    /<details\b[\s\S]*?<\/details>/gi,
    /<[^>]+>/g,
]);

/** Tier 1 — Strong intimacy signals (a single hit triggers immediately). */
export const TIER1_STRONG_TH_RE = /ร่วมรัก(?!ษ)|ร่วมเพศ|ร่วมหอ|สอดใส่|กระแทก(?:เอว|สะโพก|เข้ามา|เข้าหา|ถี่|รัว|หนัก|ลึก)|คราง(?:กระเส่า|เสียว|เครือ)|ขย่ม|บีบเคล้น|แก่นกาย|ร่องรัก|กลีบ(?:เนื้อ|ดอกไม้|กุหลาบ)|จุดกระสัน|เสียวซ่าน|เสร็จสม|ถึงจุดสุดยอด|เย็ด|อม(?:ควย|แก่นกาย)|เลีย(?:ยอดอก|หัวนม|ร่อง)/;

export const TIER1_STRONG_EN_RE = /\b(?:penetrati(?:ng|on)|thrust(?:s|ing)?\s+(?:in|into|deep|against)|orgasm(?:s|ed|ing)?|climax(?:es|ed|ing)?|cock|pussy|cunt|clit(?:oris)?|erection|blowjob|cunnilingus|foreplay|fuck(?:s|ing|ed)?)\b/i;

/** Tier 2 — Medium intimacy categories (require >= 2 distinct categories across the 2-message window). */
export const TIER2_MEDIUM_CATEGORIES = Object.freeze([
    Object.freeze({
        id: 'undressing',
        re: /ปลด(?:กระดุม|เข็มขัด|ซิป|เสื้อผ้า|อาภรณ์|ชั้นใน|กางเกง)|เปลือย(?:เปล่า|อก|กาย)|\b(?:undress(?:es|ed|ing)?|unbutton(?:s|ed|ing)?\s+(?:his|her|their)?\s*(?:shirt|blouse|trousers|pants)|naked|bare\s+(?:chest|hips|thighs|skin))\b/i,
    }),
    Object.freeze({
        id: 'lap_straddling',
        re: /นั่งคร่อม|ขึ้นคร่อม|นั่งตัก|กด(?:ร่าง|ตัว)ลง(?:บน|กับ)|\b(?:straddl(?:e|es|ed|ing)|mount(?:s|ed|ing)\s+(?:him|her|them)|pin(?:s|ned|ning)\s+(?:him|her|them)\s+(?:down|against))\b/i,
    }),
    Object.freeze({
        id: 'intimate_zones',
        re: /ยอดอก|หัวนม|โคนขา|ต้นขาด้านใน|ซอกขา|สะโพกเปลือย|บั้นท้าย|จุดอ่อนไหว|\b(?:nipple(?:s)?|inner\s+thigh(?:s)?|bare\s+hip(?:s)?|groin|pelvis)\b/i,
    }),
    Object.freeze({
        id: 'arousal_cues',
        re: /ครางแผ่ว|หอบกระเส่า|บิดเร่า|แอ่น(?:อก|สะโพก|หลัง)|ร้อนผ่าว(?:ไปทั้งตัว|ตรงกลางลำตัว)|ขบเม้ม(?:ซอกคอ|ใบหู|ไหปลาร้า)|\b(?:arous(?:ed|al)|grind(?:s|ing)?\s+(?:hips|against)|arch(?:es|ed|ing)\s+(?:his|her|their)?\s*back|whimper(?:s|ing)?\s+(?:against|beneath))\b/i,
    }),
]);

/** Extracts raw text from either ST chat items ({ mes }) or OpenAI-style messages ({ content }). */
function extractMessageText(msg) {
    if (!msg || typeof msg !== 'object') return '';
    if (typeof msg.content === 'string') return msg.content;
    if (Array.isArray(msg.content)) {
        return msg.content
            .map(part => (typeof part === 'string' ? part : (typeof part?.text === 'string' ? part.text : '')))
            .join('\n');
    }
    if (typeof msg.mes === 'string') return msg.mes;
    return '';
}

/** Returns true for non-system user/assistant messages in either ST chat or prompt-message format. */
function isNonSystemMessage(msg) {
    if (!msg || typeof msg !== 'object') return false;
    if (typeof msg.role === 'string') {
        const role = msg.role.toLowerCase();
        return role === 'user' || role === 'assistant';
    }
    return !msg.is_system;
}

function isAssistantMessage(msg) {
    if (typeof msg?.role === 'string') return msg.role.toLowerCase() === 'assistant';
    return Boolean(msg && !msg.is_user && !msg.is_system);
}

/** Strips <hud>, <thinking>, <thought>, <details>, and residual HTML tags before matching. */
export function sanitizeForIntimacyDetection(text) {
    let clean = String(text ?? '');
    for (const pattern of METADATA_BLOCK_PATTERNS) {
        clean = clean.replace(pattern, ' ');
    }
    return clean;
}

/**
 * Pure two-tier intimacy signal detector inspecting only the 2 most recent non-system messages.
 * Returns true if any Tier 1 strong pattern hits OR at least 2 distinct Tier 2 categories match.
 *
 * @param {Array<object>} messages
 * @returns {boolean}
 */
export function detectIntimacySignal(messages) {
    if (!Array.isArray(messages) || messages.length === 0) return false;

    const recent = messages.filter(isNonSystemMessage).slice(-2);
    if (recent.length === 0) return false;

    const sanitizedTexts = recent.map(m => {
        const text = extractMessageText(m);
        return sanitizeForIntimacyDetection(isAssistantMessage(m) ? stripFxLines(text) : text);
    });
    const combined = sanitizedTexts.join('\n');
    if (!combined.trim()) return false;

    if (TIER1_STRONG_TH_RE.test(combined) || TIER1_STRONG_EN_RE.test(combined)) {
        return true;
    }

    let distinctMediumCategoriesMatched = 0;
    for (const cat of TIER2_MEDIUM_CATEGORIES) {
        if (cat.re.test(combined)) {
            distinctMediumCategoriesMatched += 1;
            if (distinctMediumCategoriesMatched >= 2) return true;
        }
    }

    return false;
}
