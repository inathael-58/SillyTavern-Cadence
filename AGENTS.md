# Cadence — handoff for coding agents

Repo `inathael-58/SillyTavern-Cadence` (public) · SillyTavern & TauriTavern extension · version **0.3.4** · default branch `main` · handoff written 2026-12-18.

The README is the user guide (Thai). This file is for whoever changes the code.

## What it does

Companion preset engine (Type A: Universal `Cadence v0.1.json` sentinels + `CHAT_COMPLETION_PROMPT_READY` composer + `CHAT_COMPLETION_SETTINGS_READY` per-model Auto-Sampling) for Thai roleplay & long-form fiction. Ships all 3 phases: Cache-First 3-zone prompt composition, Core Prompt 80%, 5-family Model Adapter 20% + `gemini-4-helium` variant swap + Flash-tier patch + Zone C gate, automatic per-model & variant sampling parameters (with per-family user overrides), Thai Prose Guard, 3-tier toggle cascade (`Global -> Bot -> Chat`), 5-state Beat Mode launcher, Composable `<hud>` (4 modules, Extension-Folded State, 3-Layer Zero-Flash Mask, Auto-Yield, `#cad_hud` Bottom Sheet), Thai-tuned 6-rule Anti-Rut Detector with Slop Guard Nudge Budget & AYC bypass, Local Coverage Meter + AI Pre-Flight Profiler, 3×3 AI Opposition Generator with Ouroboros Seed isolation, and `globalThis.Cadence` bridge.

## Where its data lives

- Global & per-bot toggles, per-family sampling overrides (`modelSampling`, `autoSampling`), manual/AI World Grounding, Opposition, custom HUD schema, Connection Profile choices (`preflightProfile`, `oppositionProfile`), scan scope, launcher look/position: `extensionSettings.cadence`.
- Per-chat toggle overrides, chat World Grounding/Opposition overrides, custom HUD overrides, `beatMode`, and `antiRutCooldowns`: `chat_metadata.cadence`.
- `<hud>` state is folded on-the-fly from `ctx().chat[0..N]` so Swipe / Edit / Delete / Branch stay timeline-exact.
- Standard ST Card Tags are mirrored to `ctx().tagMap[avatar]` + `/api/characters/merge-attributes` without touching user's other tags.

## Talks to

- Exposes `globalThis.Cadence` (`version`, `open`, `close`, `openHud`, `closeHud`, `isHudOpen`, `getBeatMode`, `setBeatMode`, `getBeatSignal`, `getOppositionSeed`, `getAntiRutStatus`, `getHudState`, `getHudSchema`, `getEffectiveConfig`, `getPresetStatus`, `lastTrace`, `maskChatNow`, `reload`, `diag`).
- Emits `cadence:beat_mode_changed` (Ouroboros), `cadence:opposition_updated` (Ouroboros), and `cadence:tags_updated` (Memory Hub).
- Reads `ctx().extensionPrompts['slop_guard']` for Nudge Budget and `ctx().extensionPrompts['as_you_command']` / `globalThis.AsYouCommand.lastTrace()` for Anti-Rut bypass.
- Floating launcher `#cad_launcher` is Quick Dock compatible (`#qd_panel, #qd_arc`).
- Slash commands: `/cad`, `/cad-hud`, `/cad-debug`.
- Uses `SillyTavern.getContext()` only — zero internal ST module imports.

## Files

- `README.md` — User guide (Thai).
- `manifest.json` — ST extension manifest (`version: "0.3.4"`).
- `package.json` — `npm test` runs `node --test tests/*.test.mjs`.
- `presets/Cadence v0.1.json` — Universal Cache-First Chat Completion preset with `[[CADENCE:ZONE_A]]` and `[[CADENCE:ZONE_C]]` sentinels (both `character_id: 100000` and `100001` orders; no locked `chat_completion_source`).
- `prompts.js` — Pure prompt templates, 5-family adapters + `MODEL_VARIANT_ADAPTERS` (`gemini:helium`) + Flash-tier patch, Thai Prose Guard, provider/variant sampling tables, and `buildProviderPreset()`.
- `hud.js` — Pure Phase 2 `<hud>` tolerant parser, fold engine, Zone A/C formatters, EOF-safe & raw-guided DOMPurify-safe masks (`extractHudMaskLines`, `normalizeForHudMatch`, `isDomTextPartOfHud`), Cache-Safe API strip, and Auto-Yield detector.
- `antirut.js` — Pure Phase 3 6-rule Thai structural Anti-Rut detector, cooldowns, Slop Guard Nudge Budget, AYC bypass, and Lust pause.
- `preflight.js` — Pure Phase 3 HTML/CSS noise stripper, Local Coverage Meter (`core`/`full`/`custom`), Pre-Flight Profiler & Opposition Generator prompt builders, strict JSON parsers + `sanitizeGroundingField()`, Ouroboros timing check.
- `ai.js` — Connection Manager profile listing/calling (`sendRequest` / `generateRaw`) and linked Lorebook loader (`loadWorldInfo`).
- `lib.js` — Pure state sanitization, model/variant detection, 3-tier cascade, Beat Mode signals, Zone A/C composers, live preset inspector (`inspectActivePresetForCadence`), Type A sentinel + fallback injector (string & multimodal array), and per-model/variant Auto-Sampling (`const VERSION` lives here).
- `index.js` — ST runtime hooks (`CHAT_COMPLETION_PROMPT_READY`, `CHAT_COMPLETION_SETTINGS_READY`), live preset status & event refresh, Zero-Flash & raw-guided DOMPurify-safe DOM masking, Anti-Rut integration, Pre-Flight/Opposition runners, card tag bridge, version check & reload, slash commands, `globalThis.Cadence`.
- `launcher.js` — Floating Beat Mode launcher (`#cad_launcher`), `visualViewport` px placement, edge-snapping drag, long-press `skipClick`.
- `ui.js` — Settings drawer (`#cad_settings`) with Universal preset export & per-family sampling tuner, full-screen mobile overlay (`#cad_overlay`) with In-Panel Sub-Views (Pre-Flight & Opposition), and Bottom Sheet (`#cad_hud`).
- `style.css` — One Visual System via `theme-palette.js` (`--cad-p-*`), `contain: inline-size` settings root, `100vh/100dvh` overlay & bottom sheet, zero `transform` on `position: fixed`.
- `theme-palette.js` — Shared file (`PALETTE_VERSION 4`, identical across repos). Copy whole; never edit here only.
- `float-colors.js` — Shared file (`FLOAT_COLORS_VERSION 2`, identical across repos). Copy whole; never edit here only.
- `diagnostics.js` — Shared file (identical across repos). Copy whole; never edit here only.
- `tests/lib.test.mjs`, `tests/hud.test.mjs`, `tests/phase3.test.mjs`, `tests/version.test.mjs` — Node unit tests.

## Build, test, release

- Tests: `npm test` (runs `node --test tests/*.test.mjs`). Run before every commit.
- Release: bump `manifest.json` `"version"`, `package.json` `"version"`, **and** `VERSION` in `lib.js` together (`tests/version.test.mjs` enforces parity).
- Verify `manifest.json` parses: `node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"`.

## Watch out

- **Never** register `CHAT_COMPLETION_PROMPT_READY` or `CHAT_COMPLETION_SETTINGS_READY` with `eventSource.makeLast()` — `As you command` owns the absolute bottom slot.
- Always guard `CHAT_COMPLETION_SETTINGS_READY` with `makePromptAnchor(data.messages) === pendingSamplingTurn.anchor` so unrelated background `generateRaw()` calls (Ouroboros, Memory Hub, Slop Guard, Pre-Flight) are never modified.
- Always skip `genQuiet` (`type === 'quiet'`) so background calls are untouched.
- Strip Zone B `<hud>` blocks **before** replacing Zone A/C sentinels or running fallback injection so Zone A instructions and Zone C `[Current Scene State]` stay intact.
- Never mutate `ctx().chat[i].mes` when hiding `<hud>` in the DOM — Edit must keep showing the raw block.
- Pre-Flight & Opposition Generator are In-Panel Sub-Views (never nested dialogs); `Escape` returns from sub-view before closing `#cad_overlay`.
- One-shot `ready` Beat Mode must only bounce back to `auto` on a real `MESSAGE_RECEIVED`, never during `dryRun`.
- Keep Flash-tier regex boundary-aware (`/(?:^|[^a-z])(flash|mini|lite)(?:$|[^a-z])/i`) so `"gemini"` never false-matches `"mini"`.
- Hidden Opposition (`depth: 'hidden'`) must NEVER leak `ouroboros_seed_en` into Zone A, and `surface` depth must clear `ouroboros_seed_en`.
- Keep `#cad_overlay` and `#cad_hud` z-index (`10035`) below Quick Dock.
- Never use `window.confirm()`, `window.prompt()`, or native `<dialog>`.

## Latest changes (newest first)

- 2026-12-18 Cadence 0.3.4: Raw-guided DOMPurify-safe `<hud>` masking (streaming + post-render `requestAnimationFrame`) so unwrapped `key: value` lines never leak into chat
- 2026-12-18 Cadence 0.3.3: Plain-text `[[CADENCE:ZONE_A/C]]` sentinels + preset fallback & live UI detection, `gemini-4-helium` adapter swap + Auto-Sampling, and Pre-Flight/Opposition Zone A hygiene sanitizer
- 2026-12-18 Cadence 0.3.2: Cover all 12 Memory Hub modules in `STANDARD_TAGS`, auto-pair `Status` with `romance`/`rpg` HUD in Pre-Flight, and merge embedded card tags in `getBotTagNames()`
- 2026-12-18 Cadence 0.3.1: Rename preset to Universal `Cadence v0.1.json` and auto-apply per-model sampling parameters via `CHAT_COMPLETION_SETTINGS_READY`
- 2026-12-18 Cadence 0.3.0 (Phase 3): 6-rule Thai Anti-Rut + Nudge Budget, Local Coverage Meter, AI Pre-Flight Profiler, 3×3 Opposition Generator sub-views, Ecosystem Bridge
- 2026-12-18 Cadence 0.2.0 (Phase 2): Composable `<hud>` 4 modules, Extension-Folded State, 3-Layer Zero-Flash Mask, Auto-Yield, and `#cad_hud` Bottom Sheet
- 2026-12-18 Cadence 0.1.0 (Phase 1): Thin-Core Type A engine, 5-family adapters + Flash patch, 3-tier toggles, Beat Mode launcher, manual World Grounding & tags
