# Cadence — handoff for coding agents

Repo `inathael-58/SillyTavern-Cadence` (public) · SillyTavern & TauriTavern extension · version **0.2.0** · default branch `main` · handoff written 2026-12-18.

The README is the user guide (Thai). This file is for whoever changes the code.

## What it does

Companion preset engine (Type A: `Thin-Core.json` sentinels + `CHAT_COMPLETION_PROMPT_READY` composer) for Thai roleplay & long-form fiction. Provides Cache-First 3-zone prompt composition, Core Prompt 80%, auto-detected Model Adapter 20% (5 families + Flash-tier sub-patch + Zone C gate), Thai Prose Guard, 3-tier toggle cascade (`Global -> Bot -> Chat`), manual World Grounding / ST Card Tags / Opposition Seeds, 5-state Beat Mode on a mobile floating launcher, and a Composable `<hud>` system (4 modules, Extension-Folded State, 3-Layer Zero-Flash Mask, Auto-Yield for built-in bot engines, and `#cad_hud` Bottom Sheet).

## Where its data lives

- Global & per-bot toggles, manual World Grounding, manual Opposition, custom HUD schema, launcher look/position: `extensionSettings.cadence`.
- Per-chat toggle overrides, chat World Grounding/Opposition overrides, custom HUD overrides, and `beatMode`: `chat_metadata.cadence`.
- `<hud>` state is folded on-the-fly from `ctx().chat[0..N]` so Swipe / Edit / Delete / Branch stay timeline-exact.
- Standard ST Card Tags are mirrored to `ctx().tagMap[avatar]` + `/api/characters/merge-attributes` without touching user's other tags.

## Talks to

- Exposes `globalThis.Cadence` (`version`, `open`, `close`, `openHud`, `closeHud`, `isHudOpen`, `getBeatMode`, `setBeatMode`, `getBeatSignal`, `getOppositionSeed`, `getHudState`, `getHudSchema`, `getEffectiveConfig`, `lastTrace`, `maskChatNow`, `reload`, `diag`).
- Emits `cadence:beat_mode_changed` (for Ouroboros) and `cadence:tags_updated` (for Memory Hub).
- Floating launcher `#cad_launcher` is Quick Dock compatible (`#qd_panel, #qd_arc`).
- Slash commands: `/cad`, `/cad-hud`, `/cad-debug`.
- Uses `SillyTavern.getContext()` only — zero internal ST module imports.

## Files

- `README.md` — User guide (Thai).
- `manifest.json` — ST extension manifest (`version: "0.2.0"`).
- `package.json` — `npm test` runs `node --test tests/*.test.mjs`.
- `presets/Thin-Core.json` — Cache-First Chat Completion preset with `<!-- CADENCE:ZONE_A -->` and `<!-- CADENCE:ZONE_C -->` sentinels.
- `prompts.js` — Pure prompt templates, 5-family adapters + Flash-tier patch, Thai Prose Guard, provider sampling table, and `buildProviderPreset()`.
- `hud.js` — Pure Phase 2 `<hud>` tolerant parser, fold engine, Zone A/C formatters, EOF-safe masks, Cache-Safe API strip, and Auto-Yield detector.
- `lib.js` — Pure state sanitization, model detection, 3-tier cascade, Beat Mode signals, Zone A/C composers, and Type A Safe Auto-Yield sentinel injector (`const VERSION` lives here).
- `index.js` — ST runtime hooks, Zero-Flash DOM masking, storage helpers, card tag bridge, version check & reload, slash commands, `globalThis.Cadence`.
- `launcher.js` — Floating Beat Mode launcher (`#cad_launcher`), `visualViewport` px placement, edge-snapping drag, long-press `skipClick`.
- `ui.js` — Settings drawer (`#cad_settings`), full-screen mobile overlay (`#cad_overlay`), and Bottom Sheet (`#cad_hud`).
- `style.css` — One Visual System via `theme-palette.js` (`--cad-p-*`), `contain: inline-size` settings root, `100vh/100dvh` overlay & bottom sheet, zero `transform` on `position: fixed`.
- `theme-palette.js` — Shared file (`PALETTE_VERSION 4`, identical across repos). Copy whole; never edit here only.
- `float-colors.js` — Shared file (`FLOAT_COLORS_VERSION 2`, identical across repos). Copy whole; never edit here only.
- `diagnostics.js` — Shared file (identical across repos). Copy whole; never edit here only.
- `tests/lib.test.mjs`, `tests/hud.test.mjs`, `tests/version.test.mjs` — Node unit tests.

## Build, test, release

- Tests: `npm test` (runs `node --test tests/*.test.mjs`). Run before every commit.
- Release: bump `manifest.json` `"version"`, `package.json` `"version"`, **and** `VERSION` in `lib.js` together (`tests/version.test.mjs` enforces parity).
- Verify `manifest.json` parses: `node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"`.

## Watch out

- **Never** register `CHAT_COMPLETION_PROMPT_READY` with `eventSource.makeLast()` — `As you command` owns the absolute bottom slot.
- Always skip `genQuiet` (`type === 'quiet'`) so background calls from Ouroboros / Memory Hub / Slop Guard are untouched.
- Strip Zone B `<hud>` blocks **before** replacing Zone A/C sentinels so Zone A instructions and Zone C `[Current Scene State]` stay intact.
- Never mutate `ctx().chat[i].mes` when hiding `<hud>` in the DOM — Edit must keep showing the raw block.
- One-shot `ready` Beat Mode must only bounce back to `auto` on a real `MESSAGE_RECEIVED`, never during `dryRun`.
- Keep Flash-tier regex boundary-aware (`/(?:^|[^a-z])(flash|mini|lite)(?:$|[^a-z])/i`) so `"gemini"` never false-matches `"mini"`.
- Hidden Opposition (`depth: 'hidden'`) must NEVER leak `ouroboros_seed_en` into Zone A.
- Keep `#cad_overlay` and `#cad_hud` z-index (`10035`) below Quick Dock.
- Never use `window.confirm()`, `window.prompt()`, or native `<dialog>`.

## Latest changes (newest first)

- 2026-12-18 Cadence 0.2.0 (Phase 2): Composable `<hud>` 4 modules, Extension-Folded State, 3-Layer Zero-Flash Mask, Auto-Yield, and `#cad_hud` Bottom Sheet
- 2026-12-18 Cadence 0.1.0 (Phase 1): Thin-Core Type A engine, 5-family adapters + Flash patch, 3-tier toggles, Beat Mode launcher, manual World Grounding & tags
