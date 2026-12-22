# Cadence — handoff for coding agents

Repo `inathael-58/SillyTavern-Cadence` (public) · SillyTavern & TauriTavern extension · version **0.5.12** · default branch `main` · handoff written 2026-12-22.

The README is the user guide (Thai). This file is for whoever changes the code.

## What it does

Companion preset engine (Type A: Universal `Cadence v0.2.json` sentinels + `CHAT_COMPLETION_PROMPT_READY` composer + `CHAT_COMPLETION_SETTINGS_READY` per-model Auto-Sampling) for Thai roleplay & long-form fiction. Ships all 3 phases + v0.4.0 Standalone-First upgrades: Cache-First 3-zone prompt composition, Core Prompt 80% with Earned Callbacks, lean Anti-Slop sensory & Natural NPC Naming guardrails, 5-family Model Adapter 20% + `gemini-4-helium` variant swap + Flash-tier patch + Zone C gate, Multi-Model Adaptive Reasoning (3 tiers + genre floor + turn complexity + One-Shot `Deep` + Strategic Intimacy), expanded Thai length ceilings & `max_tokens` (6144/8192/12288), Adult Fiction Frame (`adultFrame` toggle + Cooperative Handshake + CoT Literary Craft Steering), OOC Refusal Guard (strict AI-signature detector + 1-tap clean retry + Regen/Swipe corpse cleanup), Clean Swipe Timeline + Fresh Swipe Divergence (3 lenses + opening anti-clone + Claude-safe temp micro-boost), Standalone Auto-Pacer (`pacer.js` 3-stage drip clock + Calm-Streak Heartbeat + Timeline Rollback + Blind Surprise Mode + Auto-Yield to Ouroboros), Thai Prose Guard (with Pronoun & Register Lock), Raw Language 5-level toggle (`rawLanguage`), 3-tier toggle cascade (`Global -> Bot -> Chat`), customizable 5-state Beat Mode launcher (6 shapes, 4 surfaces, adaptive `float-colors.js`, 4s idle dim), Composable `<hud>` (4 modules, Extension-Folded State, 3-Layer Zero-Flash Mask, Auto-Yield, redesigned `#cad_hud` Bottom Sheet with swipe-down dismiss & 5 crafted Day/Night HUD themes), Thai-tuned 6-rule Anti-Rut Detector with Slop Guard Nudge Budget & AYC bypass, Local Coverage Meter + AI Pre-Flight Profiler (with spoiler-free `world_fabric`), 3×3 AI Opposition Generator, cache-safe Impersonate turn support, and `globalThis.Cadence` bridge.

## Where its data lives

- Global & per-bot toggles (11 toggles including `rawLanguage`, `adultFrame`, and `hudTheme`), per-family sampling overrides (`modelSampling`, `autoSampling`), v0.4.0 feature flags (`adaptiveReasoning`, `oocGuard`, `autoRetryOoc`, `freshSwipe`, `autoPacer`), manual/AI World Grounding & World Fabric (`worldFabric`), Opposition (`blindSealed`), custom HUD schema, Connection Profile choices (`preflightProfile`, `oppositionProfile`), scan scope, launcher look/position: `extensionSettings.cadence`.
- Per-chat toggle overrides, chat World Grounding/World Fabric/Opposition overrides, custom HUD overrides, `beatMode`, `deepThinkNext`, `antiRutCooldowns`, and `pacer` (`stage1Turn`, `stage2Turn`, `stage3Turn`, `lastPulseTurn`): `chat_metadata.cadence`.
- `<hud>` state is folded on-the-fly from `ctx().chat[0..N]` (sliced via `sliceChatForCurrentTurn` on swipe/regenerate) so Swipe / Edit / Delete / Branch stay timeline-exact.
- Standard ST Card Tags are mirrored to `ctx().tagMap[avatar]` + `/api/characters/merge-attributes` without touching user's other tags.

## Talks to

- Exposes `globalThis.Cadence` (`version`, `open`, `close`, `openPreflight`, `openHud`, `closeHud`, `isHudOpen`, `getBeatMode`, `setBeatMode`, `getDeepThinkNext`, `setDeepThinkNext`, `getBeatSignal`, `getOppositionSeed`, `getWorldContext`, `stripBotCodeNoise`, `isOuroborosPresent`, `getAntiRutStatus`, `getPacerStatus`, `getAdaptiveReasoningStatus`, `getLastOocRefusal`, `cleanRetryOocRefusal`, `getHudState`, `getHudSchema`, `getEffectiveConfig`, `getPresetStatus`, `lastTrace`, `maskChatNow`, `reload`, `diag`).
- Emits `cadence:beat_mode_changed` (Ouroboros), `cadence:opposition_updated` (Ouroboros), `cadence:preflight_saved` (Persona Weaver), and `cadence:tags_updated` (Memory Hub).
- Reads `ctx().extensionPrompts['slop_guard']` for Nudge Budget, `ctx().extensionPrompts['as_you_command']` / `globalThis.AsYouCommand.lastTrace()` for Anti-Rut & Auto-Pacer bypass, and `ctx().chatMetadata?.ouroboros` / `ctx().extensionPrompts['ouroboros']` / `globalThis.Ouroboros` for Auto-Pacer yield & Adaptive UI labels.
- Floating launcher `#cad_launcher` is Quick Dock compatible (`#qd_panel, #qd_arc`).
- Slash commands: `/cad`, `/cad-hud`, `/cad-debug`.
- Uses `SillyTavern.getContext()` only — zero internal ST module imports.

## Files

- `README.md` — User guide (Thai).
- `manifest.json` — ST extension manifest (`version: "0.5.12"`, `hooks.activate: "activate"`).
- `package.json` — `npm test` runs `node --test tests/*.test.mjs`.
- `presets/Cadence v0.2.json` — Universal Cache-First Chat Completion preset with `[[CADENCE:ZONE_A]]` and `[[CADENCE:ZONE_C]]` sentinels (both `character_id: 100000` and `100001` orders; no locked `chat_completion_source`; `openai_max_tokens: 8192`; `"verbosity": "high"`).
- `prompts.js` — Pure prompt templates (Core Prompt, Epistemic Boundary, Physical Continuity & Blocking, Thinking Hygiene, `LUST_CHOREOGRAPHY_BLOCK`, `IMPERSONATE_OVERRIDE_PROMPT`, `RAW_LANGUAGE_PROMPTS`), 5-family adapters + `MODEL_VARIANT_ADAPTERS` (`gemini:helium`) + Flash-tier patch, `MODEL_REASONING_TIERS`, Thai Prose Guard (Pro-drop, Vocative Guard, Pronoun & Register Lock, Cultural Gate), Adult Fiction Frame / Strategic Intimacy / Cross-Turn Lexical Rotation / `buildLustCraftAnchor` / DOT-CONTINUE / Fresh Swipe (`[Variance: ...]`) helpers, provider/variant sampling tables, and `buildProviderPreset()`.
- `intimacy-detector.js` — Pure two-tier Thai/English intimacy signal detector (`detectIntimacySignal`, `sanitizeForIntimacyDetection`) over the 2 most recent non-system messages for Auto-mode choreography soft-trigger.
- `hud.js` — Pure Phase 2 `<hud>` tolerant parser, fold engine, Zone A/C formatters, EOF-safe & raw-guided DOMPurify-safe masks (`extractHudMaskLines`, `normalizeForHudMatch`, `isDomTextPartOfHud`), Cache-Safe API strip, and Auto-Yield detector.
- `hud-themes.js` — Pure v0.5.0 crafted HUD theme registry (`clean`, `fantasy`, `oriental`, `romcom`, `gothic`), sanitizers, and minimal inline SVG ornaments.
- `antirut.js` — Pure Phase 3 6-rule Thai structural Anti-Rut detector, cooldowns, Slop Guard Nudge Budget, AYC bypass, and selective Lust pause (pauses 5 conversational rules while allowing `uniform_structure`).
- `pacer.js` — Pure v0.4.0 Standalone Auto-Pacer (0 API call): 3-stage deterministic Auto-Drip Clock, Calm-Streak Heartbeat, Timeline-Exact Rollback, and Auto-Yield to Ouroboros / AYC / Beat Mode.
- `preflight.js` — Pure Phase 3 HTML/CSS noise stripper, Local Coverage Meter (`core`/`full`/`custom`), Pre-Flight Profiler & Opposition Generator prompt builders, strict JSON parsers + `sanitizeGroundingField()`, Ouroboros timing check.
- `ai.js` — Connection Manager profile listing/calling (`sendRequest` / `generateRaw`) and linked Lorebook loader (`loadWorldInfo`).
- `lib.js` — Pure state sanitization, model/variant detection, 3-tier cascade (11 toggles including `rawLanguage`, `adultFrame`, and `hudTheme`, plus `resolveParentScopeValue`), Beat Mode signals, Adaptive Reasoning (`resolveAdaptiveReasoning`), OOC Refusal detector (`detectOocRefusal`), Clean Swipe slicer (`sliceChatForCurrentTurn`), Zone A/C composers (incl. `composeImpersonateZoneC`, `buildLustCraftAnchor`, and `rawLanguage` Zone A/C gates), multi-order live preset inspector (`inspectActivePresetForCadence`), Type A sentinel + fallback + tail handshake injector, and per-model/variant Auto-Sampling with provider-safe `verbosity` guard (`const VERSION` lives here).
- `index.js` — ST runtime hooks (`CHAT_COMPLETION_PROMPT_READY`, `CHAT_COMPLETION_SETTINGS_READY`, `CONNECTION_PROFILE_LOADED`), cache-safe Impersonate turn detection & zero-side-effect guards, Clean Swipe Timeline, DOT-CONTINUE, `dryRun`/`yielded` guards, Adaptive Reasoning, Standalone Auto-Pacer, OOC Refusal Guard (`cleanRetryOocRefusal`), live preset status & event refresh, persistent lightweight `#chat` DOM mask observer + raw-guided DOMPurify-safe masking, Anti-Rut integration, Pre-Flight/Opposition runners, card tag bridge, `data-cad-scheme` Day/Night sync, version check & reload, slash commands, `globalThis.Cadence`.
- `launcher.js` — Customizable floating Beat Mode launcher (`#cad_launcher`), `visualViewport` px placement, 6 shapes (including 0px flush-docked `edge-tab` and `rail`), 4 surfaces, adaptive `float-colors.js`, 4s idle dim, badge modes, icon lock, edge-snapping drag, long-press `skipClick`.
- `ui.js` — Settings drawer (`#cad_settings`) with Universal preset export, v0.4.0 feature switches & per-family sampling tuner, full-screen mobile overlay (`#cad_overlay`) with Quick Beat Bar (`Auto`/`Hold`/`Ready`/`Drive`/`Lust`/`Deep`), OOC retry card, Blind Surprise Mode & Adaptive labels, In-Panel Sub-Views (Pre-Flight, Opposition & Launcher Customizer), Visual HUD Theme Swatch Grid, and redesigned Bottom Sheet (`#cad_hud`) with swipe-down dismiss.
- `style.css` — One Visual System via `theme-palette.js` (`--cad-p-*`), `contain: inline-size` settings root, `100vh/100dvh` overlay & bottom sheet, zero `transform` on `position: fixed`, 6 launcher shapes / 4 surfaces, Quick Dock reset, and 5 Day/Night crafted HUD themes.
- `theme-palette.js` — Shared file (`PALETTE_VERSION 4`, identical across repos). Copy whole; never edit here only.
- `float-colors.js` — Shared file (`FLOAT_COLORS_VERSION 2`, identical across repos). Copy whole; never edit here only.
- `diagnostics.js` — Shared file (identical across repos). Copy whole; never edit here only.
- `tests/lib.test.mjs`, `tests/hud.test.mjs`, `tests/phase3.test.mjs`, `tests/v040.test.mjs`, `tests/v041.test.mjs`, `tests/v044.test.mjs`, `tests/v045.test.mjs`, `tests/v047.test.mjs`, `tests/v048.test.mjs`, `tests/v049.test.mjs`, `tests/v0410.test.mjs`, `tests/v050.test.mjs`, `tests/v051.test.mjs`, `tests/v052.test.mjs`, `tests/v053.test.mjs`, `tests/v054.test.mjs`, `tests/intimacy-detector.test.mjs`, `tests/v055.test.mjs`, `tests/v056.test.mjs`, `tests/v057.test.mjs`, `tests/v058.test.mjs`, `tests/v059.test.mjs`, `tests/v0510.test.mjs`, `tests/v0511.test.mjs`, `tests/version.test.mjs` — Node unit tests.

## Build, test, release

- Tests: `npm test` (runs `node --test tests/*.test.mjs`). Run before every commit.
- Release: bump `manifest.json` `"version"`, `package.json` `"version"`, **and** `VERSION` in `lib.js` together (`tests/version.test.mjs` enforces parity).
- **Universal preset versioning:** Whenever the Universal preset JSON (`presets/Cadence vX.Y.json` / `buildProviderPreset()`) changes in any way, **bump its preset version number** (`v0.2` → `v0.3` → ...) across `presets/Cadence vX.Y.json`, `UNIVERSAL_PRESET_NAME`, `UNIVERSAL_PRESET_FILENAME`, `PROVIDER_SAMPLING.core.label` in `prompts.js`, `tests/`, `README.md`, and `AGENTS.md`, so the owner can tell which imported preset is newer in SillyTavern / TauriTavern.
- Verify `manifest.json` parses: `node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"`.

## Watch out

- **Never** register `CHAT_COMPLETION_PROMPT_READY` or `CHAT_COMPLETION_SETTINGS_READY` with `eventSource.makeLast()` — `As you command` owns the absolute bottom slot.
- Always guard `CHAT_COMPLETION_SETTINGS_READY` with `makePromptAnchor(data.messages) === pendingSamplingTurn.anchor` so unrelated background `generateRaw()` calls (Ouroboros, Memory Hub, Slop Guard, Pre-Flight) are never modified.
- Always skip `genQuiet` (`type === 'quiet'`) so background calls are untouched.
- Strip Zone B `<hud>` blocks **before** replacing Zone A/C sentinels or running fallback injection so Zone A instructions and Zone C `[Current Scene State]` stay intact.
- `buildAdultHandshakeMessages()` must ALWAYS end with `role: 'user'` (never a trailing `assistant` prefill that breaks Native Thinking).
- Never modify Claude `temperature` (keep `1.0`) when Thinking is enabled, even during `freshSwipe`.
- Never inject `verbosity` into payloads that do not already expose `'verbosity' in payload`.
- Never mutate `ctx().chat[i].mes` when hiding `<hud>` in the DOM — Edit must keep showing the raw block.
- Pre-Flight, Opposition Generator & Launcher Customizer are In-Panel Sub-Views (never nested dialogs); `Escape` returns from sub-view before closing `#cad_overlay`.
- One-shot `ready` Beat Mode and `deepThinkNext` must only bounce back on a real `MESSAGE_RECEIVED`, never during `dryRun`.
- Keep Flash-tier regex boundary-aware (`/(?:^|[^a-z])(flash|mini|lite)(?:$|[^a-z])/i`) so `"gemini"` never false-matches `"mini"`.
- Hidden Opposition (`depth: 'hidden'`) must NEVER leak `ouroboros_seed_en` into Zone A, and `surface` depth must clear `ouroboros_seed_en`.
- Keep `#cad_overlay` and `#cad_hud` z-index (`10035`) below Quick Dock.
- Never use `window.confirm()`, `window.prompt()`, or native `<dialog>`.

## Latest changes (newest first)

- 2026-12-22 Support TauriTavern ChatSurface v1 (`hooks.activate`, synchronous `cadence/hud-mask` participant) and hardened virtualized scroll/observer fallback with `WeakMap` already-masked skip cache (0.5.12)
- 2026-12-21 Preserve prose diversity & Writing Style fidelity during long `Lust` scenes (Gemini/Helium `intimate: 'low'`, layered strategic Lust `medium` tier, Cross-Turn Lexical Rotation, Zone C `buildLustCraftAnchor()`, and selective `uniform_structure` Anti-Rut in `Lust`) (0.5.11)
- 2026-12-21 Clarify scope/inherit labels (`ทั่วไป`, `ตามบอท`/`ตามค่าทั่วไป`), fix dropdown parent-value display via `resolveParentScopeValue()`, and align Beat Bar labels (`Hold`, `Deep`) (0.5.10)
- 2026-12-21 Add lean Anti-Slop prose (`Fresh Sensory Details`) and `Natural NPC Naming` guardrails in `CORE_PROMPT` and `buildOppositionPrompts()` (0.5.9)
- 2026-12-21 Add 3-tier `rawLanguage` (`ความดิบของภาษา`) 5-level toggle (`card`/`heated`/`intimate`/`raw`/`unfiltered`) with Zone A/C anti-drift gates and Thai `Pronoun & Register Lock` in `THAI_PROSE_GUARD` (0.5.8)
- 2026-12-21 Add cache-safe Impersonate turn support via Zone C temporary override (`IMPERSONATE_OVERRIDE_PROMPT`, `composeImpersonateZoneC`) with zero side-effects on one-shots, Pacer, Anti-Rut, HUD, and OOC Guard (0.5.7)
- 2026-12-20 Add spoiler-free `world_fabric` to Pre-Flight Round 1 + World tab editor, and expose `globalThis.Cadence.getWorldContext` / `openPreflight` / `stripBotCodeNoise` + `cadence:preflight_saved` event for Persona Weaver (0.5.6)
- 2026-12-20 Add Zone A Epistemic Boundary & Physical Continuity guardrails, Zone C `LUST_CHOREOGRAPHY_BLOCK` (Lust mode + Auto-mode two-tier `intimacy-detector.js` soft-trigger), and `autoChoreography` settings toggle (0.5.5)
- 2026-12-20 Exact 1:1 Studio SVG & CSS Sync across all 4 crafted Day/Night HUD themes (Oriental 5-lantern cloud-ribbon crown, gnarled plum blossoms, hanging Chinese knots & circular lattice medallions; Romcom peeking animals, stretching tabby cat, bunny, Shima Enaga & washi tape; Fantasy grimoire compass star & gem vials; Gothic Victorian ribbed arch filigree, rosary, lancet window & layered velvet roses) with zero `<defs>/<use>` IDs and full WebKit fixed-root safety (0.5.4)
- 2026-12-20 Verified 4-Theme HUD Artwork (self-contained Oriental fretwork crown/plum/pagoda/Ruyi cloud, Romcom restored Washi Tape + Shima Enaga bird, Fantasy Dark-Mode brass/gem vial lift, Gothic cathedral spear-arch/filigree/rosary/lancet window/layered botanical roses with zero `<defs>/<use>` IDs), Dark-Mode contrast elevation across all 4 craft themes, and Floating Launcher center icon scale (`launcherIconScale` 50%–150% slider + `--cad-launch-icon-scale`) (0.5.3)
- 2026-12-20 Illustrated Oriental & Kawaii Romcom HUD Craft (`getHudCardArtHtml`, `getHudSheetFooterHtml`, multi-pigment Day/Night palettes, 团寿/祥云/红梅/山水 scroll art, 5 peeking kawaii animals + ribbon bows + mascots) and Crystal-Clear Floating Launcher Studio (sticky preview dock, mock chat backdrop, edge-dock rail, idle-dim test, Auto→Drive auto-switch, descriptive tiles, zero-jump in-place updates) (0.5.2)
- 2026-12-20 High-Craft HUD Overhaul (4-corner ornaments with safe padding, themed crowns/dividers/emblems, distinct Day/Night sheet/Beat/card/bar craft across 4 themes + upgraded Tab 3 swatches), Full Standby Mode (`shouldCadenceBeActive`, `syncPresetStandby`, launcher auto-hide & OOC/one-shot guards on non-Cadence presets), and Bulletproof `<hud>` Masking (unclosed EOF + pipe lines + typographic normalization + custom element/wrapper skip + multi-pass `scheduleFinalHudMask`) (0.5.1)
- 2026-12-19 Visual Craft Refresh: customizable floating launcher (6 shapes incl. 0px flush `edge-tab`/`rail`, 4 surfaces, `float-colors.js`, 4s idle dim, Live Preview Stage) + redesigned `#cad_hud` Bottom Sheet (adaptive height, swipe-down dismiss, 5 Day/Night crafted HUD themes with 3-tier cascade & Pre-Flight routing) (0.5.0)
- 2026-12-19 Tune Claude adapter + Drive/Lust/Adult Handshake against soft-braking and fade-to-black, and overhaul DeepSeek v4 adapter + low base reasoning + sampling (T=1.2, PP=0.1) to prevent green-flag flattening (0.4.10)
- 2026-12-19 Expand `STYLE_PROMPTS` and `writingStyle` toggle options to 17 styles with Thai descriptions and Pre-Flight routing guide, enforce `{{user}}`-only RPG HUD ownership, preserve `0/0` bars in `foldBarMetric()`, omit empty `mp: 0/0` from Zone C, and hide `0/0` MP bar in UI (0.4.9)
- 2026-12-19 Fix `renderRhythmTab` missing `botEntry`/`chatMeta` destructuring crash, ensure `safeRenderOverlay` writes `.cad-error-box` even when Rhythm fails, refine World Grounding clear UX for chat vs bot scopes, and fix active tag chip Thai label contrast (`span.cad-tag-th` + `#cad_overlay` scoped `--cad-on-accent`) (0.4.8)
- 2026-12-19 Multi-Toggle composable HUD (open Romance + RPG together), Pointer Events touch drag-and-drop reorder (+ move up/down buttons) synced across Zone A/C/HUD cards, scope-exact Custom Builder, and inline 2-step World Grounding clear button (0.4.7)
- 2026-12-19 Sync toggle option description to the active editor scope (`resolveScopeDisplayValue`) instead of letting a chat override mask `bot`/`global` descriptions (0.4.6)
- 2026-12-19 Fix Gemini `MAX_TOKENS` in Pre-Flight & Opposition: raise `maxTokens` to `8192` / `timeoutSec` to `120`, send `reasoning_effort: 'low'` for Gemini Connection Manager profiles with defensive fallback, and ask for brief internal reasoning (0.4.5)
- 2026-12-19 Cadence 0.4.4: Add `lightnovel` writing style + dynamic option descriptions, Pre-Flight format-label grounding rules, Zone A newline normalization for `theme_tone`/`period_era`, and auto-grow World Grounding textareas (0.4.4)
- 2026-12-19 Bump Universal preset to `Cadence v0.2.json` (`verbosity: "high"`, `openai_max_tokens: 8192`) and record preset versioning rule in `AGENTS.md` (0.4.3)
- 2026-12-19 Show version in Extensions drawer header and standardize VPS check/reload buttons (0.4.2)
- 2026-12-19 Cadence 0.4.1: Substantive narrative length calibration + Micro-Beat Unfolding + provider-safe `verbosity: "high"`, Craft upgrades (Trope Radar, 3-layer Subtext, Card Truth, Tone Lock, Thai Pro-drop/Vocative/Cultural Gate, 1-line SOUND exemplars, Adult Lexical Rotation, DOT-CONTINUE, Fresh Swipe `[Variance]` seed), full U+2014 em-dash sweep from prompts, TauriTavern `CONNECTION_PROFILE_LOADED` + multi-order preset sync, `dryRun`/`yielded` guards, and persistent `#chat` `<hud>` observer
- 2026-12-18 Cadence 0.4.0: Standalone Auto-Pacer (`pacer.js`) & Blind Surprise Mode, Multi-Model Adaptive Reasoning + One-Shot `คิดลึก` + Strategic Intimacy, Adult Fiction Frame + Cooperative Handshake + CoT Literary Craft Steering, OOC Refusal Guard, Clean Swipe Timeline + Fresh Swipe Divergence, expanded Thai length ceilings & `max_tokens` (6144/8192/12288)
- 2026-12-18 Cadence 0.3.4: Raw-guided DOMPurify-safe `<hud>` masking (streaming + post-render `requestAnimationFrame`) so unwrapped `key: value` lines never leak into chat
- 2026-12-18 Cadence 0.3.3: Plain-text `[[CADENCE:ZONE_A/C]]` sentinels + preset fallback & live UI detection, `gemini-4-helium` adapter swap + Auto-Sampling, and Pre-Flight/Opposition Zone A hygiene sanitizer
- 2026-12-18 Cadence 0.3.2: Cover all 12 Memory Hub modules in `STANDARD_TAGS`, auto-pair `Status` with `romance`/`rpg` HUD in Pre-Flight, and merge embedded card tags in `getBotTagNames()`
- 2026-12-18 Cadence 0.3.1: Rename preset to Universal `Cadence v0.1.json` and auto-apply per-model sampling parameters via `CHAT_COMPLETION_SETTINGS_READY`
- 2026-12-18 Cadence 0.3.0 (Phase 3): 6-rule Thai Anti-Rut + Nudge Budget, Local Coverage Meter, AI Pre-Flight Profiler, 3×3 Opposition Generator sub-views, Ecosystem Bridge
- 2026-12-18 Cadence 0.2.0 (Phase 2): Composable `<hud>` 4 modules, Extension-Folded State, 3-Layer Zero-Flash Mask, Auto-Yield, and `#cad_hud` Bottom Sheet
- 2026-12-18 Cadence 0.1.0 (Phase 1): Thin-Core Type A engine, 5-family adapters + Flash patch, 3-tier toggles, Beat Mode launcher, manual World Grounding & tags
