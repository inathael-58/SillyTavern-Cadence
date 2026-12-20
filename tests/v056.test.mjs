import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    DEFAULT_WORLD_FABRIC,
    sanitizeWorldFabric,
    buildPreflightPrompts,
    parsePreflightResponse,
} from '../preflight.js';
import {
    sanitizeBotEntry,
    sanitizeChatMeta,
    resolveWorldData,
    buildPublicWorldContext,
    exportConfigBundle,
    importConfigBundle,
} from '../lib.js';

test('v0.5.6 buildPreflightPrompts includes world_fabric schema and contains zero U+2014 em-dashes', () => {
    const { system, user } = buildPreflightPrompts({ coveragePct: 100, packetText: '[Name]\nTest World' });
    assert.ok(system.includes('"world_fabric"'));
    assert.ok(system.includes('"card_kind": "character" | "world"'));
    assert.ok(system.includes('"social_strata"'));
    assert.ok(system.includes('"culture_naming"'));
    assert.ok(system.includes('"protagonist_hooks"'));
    assert.equal(system.includes('\u2014'), false, 'Pre-Flight system prompt must not contain U+2014 em-dashes');
    assert.equal(user.includes('\u2014'), false);
});

test('v0.5.6 sanitizeWorldFabric validates card_kind and cleans em-dashes and player terms', () => {
    const clean = sanitizeWorldFabric({
        card_kind: 'world',
        social_strata: 'Imperial Court — Eunuchs and Nine Clans',
        culture_naming: 'Chinese palace titles – courtesy names',
        protagonist_hooks: 'ผู้เล่น enters as a junior scribe or the player acts as an envoy',
    });
    assert.equal(clean.card_kind, 'world');
    assert.equal(clean.social_strata.includes('\u2014'), false);
    assert.equal(clean.culture_naming.includes('\u2013'), false);
    assert.ok(clean.protagonist_hooks.includes('{{user}}'));
    assert.equal(clean.protagonist_hooks.includes('ผู้เล่น'), false);
    assert.equal(/\bthe\s+player\b/i.test(clean.protagonist_hooks), false);

    const fallback = sanitizeWorldFabric({ card_kind: 'invalid_kind' });
    assert.deepEqual(fallback, DEFAULT_WORLD_FABRIC);
});

test('v0.5.6 parsePreflightResponse parses world_fabric and stays backward-compatible when omitted', () => {
    const full = parsePreflightResponse(JSON.stringify({
        toggles: { writingStyle: 'wuxia', hudTheme: 'oriental' },
        reason_th: 'เหมาะกับกำลังภายใน',
        grounding: {
            theme_tone: 'Wuxia intrigue',
            period_era: 'Fictional late Song dynasty',
            setting: 'Jianghu river port',
            logic_boundaries: 'Internal qi only, no resurrection',
        },
        world_fabric: {
            card_kind: 'world',
            social_strata: 'Five orthodox sects, Salt Guild, Imperial Censorate',
            culture_naming: 'Surname-first Chinese names, shixiong/shidi forms of address',
            protagonist_hooks: '{{user}} can start as an unaligned escort or disgraced disciple',
        },
        tags: ['Story', 'Cultivation'],
        opposition_status: 'found',
        opposition_note_th: 'มีพรรคมาร',
    }));
    assert.equal(full.world_fabric.card_kind, 'world');
    assert.ok(full.world_fabric.social_strata.includes('Salt Guild'));
    assert.ok(full.world_fabric.culture_naming.includes('shixiong'));
    assert.ok(full.world_fabric.protagonist_hooks.includes('{{user}}'));

    const legacy = parsePreflightResponse(JSON.stringify({
        toggles: { writingStyle: 'card' },
        grounding: { theme_tone: 'Modern slice of life' },
        tags: ['Slice of Life'],
        opposition_status: 'none',
    }));
    assert.deepEqual(legacy.world_fabric, DEFAULT_WORLD_FABRIC);
});

test('v0.5.6 resolveWorldData merges chat worldFabric overrides over bot entry', () => {
    const bot = sanitizeBotEntry({
        grounding: { theme_tone: 'Gothic mystery', period_era: '1890s London' },
        worldFabric: {
            card_kind: 'world',
            social_strata: 'Aristocracy, Scotland Yard, dockworkers',
            culture_naming: 'Victorian English titles',
            protagonist_hooks: 'Private investigator or estate archivist',
        },
    });
    const chat = sanitizeChatMeta({
        worldFabric: {
            card_kind: 'world',
            social_strata: '',
            culture_naming: 'French-English border nobility',
            protagonist_hooks: '',
        },
    });
    const merged = resolveWorldData(bot, chat);
    assert.equal(merged.worldFabric.card_kind, 'world');
    assert.equal(merged.worldFabric.social_strata, 'Aristocracy, Scotland Yard, dockworkers');
    assert.equal(merged.worldFabric.culture_naming, 'French-English border nobility');
    assert.equal(merged.worldFabric.protagonist_hooks, 'Private investigator or estate archivist');
});

test('v0.5.6 buildPublicWorldContext contract and strict spoiler-safety across opposition depths', () => {
    const baseArgs = {
        botKey: 'elysia.png',
        botName: 'Elysia World',
        resolved: {
            effective: {
                writingStyle: 'court',
                resistance: 'prove',
                pov: 'third',
                hudTheme: 'fantasy',
            },
        },
        tags: ['Politics', 'Story'],
    };

    const hiddenCtx = buildPublicWorldContext({
        ...baseArgs,
        world: {
            grounding: {
                theme_tone: 'Court intrigue',
                period_era: 'Renaissance-inspired',
                setting: 'Grand Duchy of Valen',
                logic_boundaries: 'Low magic, strict noble law',
            },
            worldFabric: {
                card_kind: 'world',
                social_strata: 'Ducal houses, merchant syndicates, cathedral clerks',
                culture_naming: 'Italianate noble houses',
                protagonist_hooks: 'Envoy, junior auditor, or disinherited cousin',
            },
            opposition: {
                kind: 'faction',
                depth: 'hidden',
                zone_a_text: 'Whispers in the candlelit hall',
                ouroboros_seed_en: 'SECRET MASTERMIND: The Chancellor poisoned the Duke',
                blindSealed: true,
            },
        },
    });

    assert.equal(hiddenCtx.schemaVersion, 1);
    assert.equal(hiddenCtx.botKey, 'elysia.png');
    assert.equal(hiddenCtx.botName, 'Elysia World');
    assert.equal(hiddenCtx.hasPreflight, true);
    assert.equal(hiddenCtx.cardKind, 'world');
    assert.equal(hiddenCtx.worldFabric.card_kind, 'world');
    assert.equal(hiddenCtx.toggles.writingStyle, 'court');
    assert.deepEqual(hiddenCtx.tags, ['Politics', 'Story']);
    assert.equal(hiddenCtx.oppositionSurface, '', 'hidden opposition must clear oppositionSurface');
    assert.equal('ouroboros_seed_en' in hiddenCtx, false);
    assert.equal(JSON.stringify(hiddenCtx).includes('SECRET MASTERMIND'), false);

    const activeCtx = buildPublicWorldContext({
        ...baseArgs,
        world: {
            grounding: { theme_tone: 'Court intrigue' },
            worldFabric: DEFAULT_WORLD_FABRIC,
            opposition: {
                kind: 'person',
                depth: 'active',
                zone_a_text: 'Rival trade minister blocking port permits',
                ouroboros_seed_en: 'SECRET: Funded by foreign spies',
            },
        },
    });
    assert.equal(activeCtx.oppositionSurface, 'Rival trade minister blocking port permits');
    assert.equal(JSON.stringify(activeCtx).includes('foreign spies'), false);

    const surfaceCtx = buildPublicWorldContext({
        ...baseArgs,
        world: {
            grounding: {},
            worldFabric: DEFAULT_WORLD_FABRIC,
            opposition: {
                kind: 'situation',
                depth: 'surface',
                zone_a_text: 'Winter blockade starving the harbor',
                ouroboros_seed_en: '',
            },
        },
    });
    assert.equal(surfaceCtx.hasPreflight, false);
    assert.equal(surfaceCtx.cardKind, 'character');
    assert.equal(surfaceCtx.oppositionSurface, 'Winter blockade starving the harbor');
});

test('v0.5.6 exportConfigBundle and importConfigBundle preserve worldFabric round-trip', () => {
    const bundle = exportConfigBundle({
        bots: {
            'world.png': {
                grounding: { theme_tone: 'Dark fantasy', period_era: 'Medieval', setting: 'Iron Keep', logic_boundaries: 'Blood magic costs years' },
                worldFabric: {
                    card_kind: 'world',
                    social_strata: 'Knights, alchemists, debt-serfs',
                    culture_naming: 'Old Germanic surnames',
                    protagonist_hooks: 'Traveling apothecary',
                },
            },
        },
    });
    const imported = importConfigBundle(JSON.stringify(bundle));
    assert.equal(imported.bots['world.png'].worldFabric.card_kind, 'world');
    assert.equal(imported.bots['world.png'].worldFabric.social_strata, 'Knights, alchemists, debt-serfs');
    assert.equal(imported.bots['world.png'].worldFabric.culture_naming, 'Old Germanic surnames');
    assert.equal(imported.bots['world.png'].worldFabric.protagonist_hooks, 'Traveling apothecary');
});

test('v0.5.6 static wiring checks in index.js for public bridge and preflight_saved event', () => {
    const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    assert.ok(src.includes('getWorldContext'), 'index.js must expose getWorldContext');
    assert.ok(src.includes("openPreflight: () => openOverlay('world', 'preflight')"), 'index.js must expose openPreflight');
    assert.ok(src.includes('stripBotCodeNoise'), 'index.js must re-export stripBotCodeNoise');
    assert.ok(src.includes("'cadence:preflight_saved'"), 'index.js must emit cadence:preflight_saved');
});
