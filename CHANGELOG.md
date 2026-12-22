# CHANGELOG

See `VERSION.md` for the current active version string.

## [Unreleased] (live-verified 18080 prior passes; read-only pass 31 docs only, no version bump)

### Fixed

* `/api/play/song` crash fixed (P0, verified live): `wanted`/`picked` were
  block-scoped inside the inner try but read when building the response, so any
  hit threw after `writeHead` and the catch's second `writeHead` crashed the
  server (`ERR_HTTP_HEADERS_SENT`). Hoisted to outer scope + guarded the catch
  with `headersSent`. Live: no-`?file=` titles `pitch_bend.mid` with 7 notes,
  `?file=test.mid` echoes `requested`/`fallback:true`, server survives both,
  and the full route crawl after the fix shows zero backend exceptions.
* Watcher file-touch → graph-update roundtrip (verified live `:18080`):
  scratch `.ts` add → manual poll `scanned:38 updated:1`, `trackedFiles`
  37→38; delete → `removed:1`, back to 37; zero errors. `.tmp` files are
  correctly ignored (tracker is `*.ts`-only by design).
* `/play` Wait-mode accuracy now counts wrong presses as Miss so the HUD grade
  reads back truthfully from `POST /api/scoring/evaluate`.
* `play_song.ts` stale comment corrected; added playable-range + label +
  judgment helpers with C4–C5 clamp preserved.
* `/play` sample tone now plays the cached `samples/<midi>.wav` buffer when
  present (sustain-aware gain), warming the cache async on miss and falling
  through to synth so keys never go silent offline. UNVERIFIED live.

### Added

* `/play` parity-first controls: Labels cycle, Volume cycle, Sustain latch +
  Space hold, Judgment line. All buttons wired; offline fallback preserved.
* `/play` parity slice 2: Mode wait/play-along with timing windows, tempo
  50–150% + metronome, A-B loop, song picker + local .mid parse, Web MIDI
  stub, Tone sample probe with fallback, Octave C3/C4/C5, end stars + weakest
  retry. UNVERIFIED live; samples not vendored.
* `/play` parity slice 3: hand-green/purple highway + target tint, onboarding
  copy + shortcut help, Z/X octave keys via shared `setOctave`, canvas guard
  for missing notes, shared TS `handColors`/`handForIndex`. UNVERIFIED live.
* `/play` parity slice 4 (file-only, UNVERIFIED live): latency Calib button
  (0/50/100/150ms subtracted from play-along timing), `/samples/<midi>.wav`
  static route with honest 404 until WAVs vendored, `/api/play/song`
  `requested`/`fallback` echo with 32-note cap matching local .mid parse.
* `/play` parity slice 5 (file-only, UNVERIFIED live): `/api/play/song`
  titles the real source file; `/play` hint bar names the fallback when
  `?file=` misses. Watcher wiring verified by read only.
* Supervisor status truthfulness (file-only, UNVERIFIED live):
  `/api/supervisor/status` reports real watcher
  `live/directory/intervalMs/trackedFiles` from the live driver instead of
  omitting it; sibling engines report `unknown` instead of a static
  `running` badge until a supervisor heartbeat verifies them.
* Health report honesty (file-only, UNVERIFIED live): `/api/health` no
  longer returns fabricated per-engine latency/memory figures; siblings
  report `unreachable` with -1 sentinels, the local engine reports measured
  heap/uptime, and `overallStatus` derives from the entries.
* Supervisor/tray honesty (file-only, UNVERIFIED live):
  `/api/supervisor/status` `trayEnabled` reports `unknown` until a real
  heartbeat confirms the Go tray; `/play` tab title now matches the page
  header (Wait / Play-along).
* Dashboard badge honesty (file-only, UNVERIFIED live): supervisor, health,
  and SSE-stream badges start neutral and update from live endpoint/stream
  data instead of claiming healthy/connected on first paint.
* Watcher live sync (file-only): TS auto-driver + status fields, Go supervisor
  start/stop/status with QuitAll teardown. UNVERIFIED live.
* `/play` parity slice 4: voice proxy select, server song list + `?file=`
  choice, A-B segment loop preserving scores. UNVERIFIED live.
* `/api/play/song` fallback shape (file-only, verified by read): error catch
  now echoes `requested`/`fallback:false` with demo source so the failure
  path matches the success contract; no version bump.
* `/api/play/song` outer-catch scope (P0, live-verified `:18080` this pass):
  the catch read `wanted` declared inside the outer `try`, so `tsc --noEmit`
  failed (`TS2304`); hoisted `let wanted` above the `try` and dropped the
  inner duplicate. `tsc` 0, `?file=test.mid` echoes `requested`/`fallback:true`,
  scoring `8/2/1/5` roundtrips `85.5% B`, malformed posts fail honestly.
* `/api/prompt/render` input validation (live-verified `:18080` this pass):
  a string `template` fell through to the engine and 400'd with an internal
  message; now rejected up front with `payload.template must be an object
  with a parameters array`, valid renders still 200. `tsc` 0.
* `/play` parity slice 6 (file-only, UNVERIFIED live): local `.mid` load now
  adds and selects a `Local: <name>` song option instead of leaving the
  picker on C-major, so the dropdown names what is actually playing.
* `/play` parity slice 7 (file-only, UNVERIFIED live): the header keeps the
  real song title across octave shifts and hand switches (stored
  `songTitle`, set only on successful `setSong`) instead of resetting to a
  generic label or the picker text.
* `/play` parity slice 8 (file-only, UNVERIFIED live): hand-section picks
  fall back by length, not truthiness, so an empty section can never leave
  an empty unplayable song behind (full section plays instead).

## [v5.98.0]

### Added
* Completed full multi-language harness verification suite (`./scripts/build_and_verify_all.sh` and `./scripts/run_all.sh`) across all 5 engines (Rust, Go, C#, Java, TypeScript).
* Executed recursive submodule verification and pin reconciliation across all module dependencies.

### Changed
* Advanced global version to `v5.98.0` in `VERSION.md` and synchronized package manifests across TypeScript, Rust, Java, and C# via `scripts/version_hook.py`.
* Updated dashboard header badge to `v5.98.0` in `typescript/src/dashboard.html`.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.97.0]

### Added
* Defined Cross-Engine Rich Text Overlay & Head-Up Display (HUD) Protocol in `schema/text_overlay_protocol.md`.
* Implemented modern Text Overlay Engine with bounding box calculation, anchor alignment, and multi-color span formatting in TypeScript (`typescript/src/text_overlay.ts`) and Go (`go/llmapi/text_overlay.go`) with tests.
* Integrated Head-Up Display & Text Overlay Studio card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/hud/layout`.

### Changed
* Updated `VERSION.md` to `v5.97.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.96.0]

### Added
* Defined Cross-Engine Song Library & File Selector Protocol in `schema/song_library_protocol.md`.
* Implemented modern Song Library Engine with directory scanning, title sanitization, and recent song tracking in TypeScript (`typescript/src/song_library.ts`) and Go (`go/llmapi/song_library.go`) with tests.
* Integrated Song Library & Files card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/songs/list` and `/api/songs/recent`.

### Changed
* Updated `VERSION.md` to `v5.96.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.95.0]

### Added
* Defined Cross-Engine MIDI Hardware Device Enumeration Protocol in `schema/midi_device_protocol.md`.
* Implemented modern MIDI Device Manager with input/output device discovery, latency profiling, and port selection in TypeScript (`typescript/src/midi_device.ts`) and Go (`go/llmapi/midi_device.go`) with tests.
* Integrated MIDI Hardware & Devices Studio card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/midi/devices`.

### Changed
* Updated `VERSION.md` to `v5.95.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.94.0]

### Added
* Defined Cross-Engine User Preferences & Audio Settings Protocol in `schema/user_settings_protocol.md`.
* Implemented modern User Settings Engine managing audio buffers, sample rates, keyboard size preferences, and visual styles in TypeScript (`typescript/src/user_settings.ts`) and Go (`go/llmapi/user_settings.go`) with tests.
* Integrated Audio & Preferences Studio card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/settings/get` and `/api/settings/update`.

### Changed
* Updated `VERSION.md` to `v5.94.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.93.0]

### Added
* Defined Cross-Engine Keyboard Geometry & Layout Protocol in `schema/keyboard_geometry_protocol.md`.
* Implemented modern Keyboard Geometry Engine supporting 37, 49, 61, 76, and 88-key piano layouts in TypeScript (`typescript/src/keyboard_geometry.ts`) and Go (`go/llmapi/keyboard_geometry.go`) with tests.
* Integrated Virtual Keyboard Geometry Studio card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/keyboard/layout`.

### Changed
* Updated `VERSION.md` to `v5.93.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.92.0]

### Added
* Defined Cross-Engine Track Properties & Performance Scoring Protocol in `schema/track_scoring_protocol.md`.
* Implemented modern Track Scoring Engine with accuracy weighting, combo bonus, and grading in TypeScript (`typescript/src/track_scoring.ts`) and Go (`go/llmapi/track_scoring.go`) with tests.
* Integrated Performance & Scoring Studio card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/scoring/evaluate`.

### Changed
* Updated `VERSION.md` to `v5.92.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.91.0]

### Added
* Defined Cross-Engine MIDI Event & Pitch Analysis Protocol in `schema/midi_analysis_protocol.md`.
* Implemented modern binary MIDI analyzer in TypeScript (`typescript/src/midi_analyzer.ts`) and Go (`go/llmapi/midi_analyzer.go`) with tests verifying against `legacy/testing/pitch_bend.mid`.
* Integrated MIDI & Audio Event Studio card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) wired to `/api/midi/analyze`.

### Changed
* Updated `VERSION.md` to `v5.91.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.90.0]

### Added
* Expanded Umbrella v6 architecture roadmap (`ROADMAP.md`) covering the consolidated single-page dashboard UI, system tray process supervision, and MCP tool discovery.
* Comprehensive deployment guide updates (`DEPLOY.md`) detailing unified dashboard launching, background tray supervision, and dynamic manifest synchronization.

### Changed
* Updated `VERSION.md` to `v5.90.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`VISION.md`, `ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.89.0]

### Added
* Defined Cross-Engine Prompt Template Engine Protocol in `schema/prompt_template_protocol.md`.
* Implemented Prompt Template Engine with parameter extraction, validation, and multi-turn message formatting in TypeScript (`typescript/src/prompt_template.ts`) and Go (`go/llmapi/prompt_template.go`).
* Added Prompt Template Studio interactive card to the Unified Mission Control Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) and wired `/api/prompt/render`.

### Changed
* Updated `VERSION.md` to `v5.89.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.88.0]

### Added
* Implemented Self-Balancing Adaptive LLM Router in TypeScript (`typescript/src/adaptive_router.ts`) and Go (`go/llmapi/adaptive_router.go`) evaluating provider latency, token costs, and error rates to balance requests across models.
* Integrated Adaptive LLM Router card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`) with interactive strategy selection (`balanced`, `fastest`, `cheapest`).

### Changed
* Updated `VERSION.md` to `v5.88.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.87.0]

### Added
* Defined Desktop Webview Container & Native IPC Protocol in `schema/desktop_container.md`.
* Implemented Desktop Container configuration and IPC launcher in Rust (`rust/src/desktop_container.rs`) and Go (`go/supervisor/desktop_container.go`).
* Integrated Desktop Webview Container card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`).

### Changed
* Updated `VERSION.md` to `v5.87.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).

## [v5.86.0]

### Added
* Defined SQLite Vector & Persistent Storage Protocol in `schema/sqlite_store_protocol.md`.
* Implemented cross-language SQLite/Storage Provider in TypeScript (`typescript/src/sqlite_store.ts`) and Go (`go/llmapi/sqlite_store.go`) providing structured tables for agent key-value pairs, vector embeddings, and telemetry logs.
* Integrated SQLite Storage Provider card into the Unified Single-Page Web Dashboard (`typescript/src/dashboard.html`, `dashboard.ts`).

### Changed
* Updated `VERSION.md` to `v5.86.0` and synchronized package manifests across TypeScript, Rust, Java, and C#.
* Synchronized documentation files (`ROADMAP.md`, `TODO.md`, `HANDOFF.md`, `MEMORY.md`).
