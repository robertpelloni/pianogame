# TODO.md — pianogame (v5.98.0)

> RESTORED Dec 21, 2026: this file was accidentally overwritten with a stub
> earlier this session and is reconstructed here from verified workspace
> history (cycle entries 12-14 → 12-16-l, `report.md`, `fleet-report.mirror.md`,
> `CHANGELOG.md` v5.91.0–v5.98.0). Semantics verified; exact original wording
> pending `git checkout -- TODO.md` once the shell is back. Do not treat line
> numbers below as stable.

## Completed (all boxes checked, per 12-16 history)

- [x] Cross-engine MIDI analyzer (v5.91.0, Go+TS, verified vs `legacy/testing/pitch_bend.mid`)
- [x] Track scoring engine (v5.92.0, accuracy + combo + grading)
- [x] Keyboard geometry engine (v5.93.0: 37/49/61/76/88 layouts)
- [x] User settings engine (v5.94.0: buffers, sample rates, keyboard size, styles)
- [x] MIDI device manager (v5.95.0: discovery, latency profiling, port selection)
- [x] Song library engine (v5.96.0: scanning, sanitization, recent tracking)
- [x] Text overlay / HUD engine (v5.97.0: layout, anchors, spans)
- [x] Full 5-engine verification suite + submodule pin reconciliation (v5.98.0)
- [x] Version-sync discipline (VERSION.md → hook → manifests → badge → docs)

## Open

- [x] Live AST watcher sync (verified live :18080 this pass): TS dashboard
  auto-driver (`WATCHER_LIVE`, 5s, change-only SSE, stops on close) + status
  `live/directory/intervalMs`; Go supervisor `Start/StopWatcherLiveSync` +
  `WatcherStatus`, QuitAll stops it. Live: file-touch → graph-update →
  prune roundtrip (`scanned:38 updated:1`, 37→38, delete → `removed:1`,
  37, zero errors); `test_ast_watcher.ts`, `test_track_scoring.ts`,
  `test_midi_analyzer.ts` all pass; Go tests pass. Default manual POST
  path untouched.
- [ ] Play parity slice (file-only, UNVERIFIED live): Wait accuracy counts Miss;
  Play-along timing, tempo 50-150% + metronome, A-B segment loop (loops within
  A-B when Loop on), song picker (3 built-ins + server list via
  `/api/songs/list` + `?file=` choice) + local .mid parse, Web MIDI stub,
  voice proxy (Synth/Soft/Bright/Mellow) + sampled-tone buffer playback when
  cached (miss warms cache, synth covers this press), octave C3/C4/C5 + Z/X,
  hand-green/purple highway + target tint, onboarding copy, end stars +
  weakest retry, latency Calib 0/50/100/150ms on play-along timing,
  `/samples/<midi>.wav` static route (honest 404 until WAVs vendored),
  `/api/play/song` echoes `requested`/`fallback`, serves up to 32 notes,
  and titles the real source file instead of the demo label; `/play`
  surfaces the fallback in the hint bar when `?file=` misses.
  Watcher wiring verified by read (`ast_watcher.ts` poll/auto-sync/graph/events
  + `tray_supervisor.go` start/stop/status + `test_ast_watcher.ts`);
  `/api/supervisor/status` now reports real watcher `live/directory/intervalMs/
  trackedFiles`; sibling engines honestly report `unknown` (this server only
  knows its own process) until a supervisor heartbeat verifies them.
  `/api/health` no longer fabricates per-engine latency/memory: siblings are
  `unreachable` (-1 sentinels), typescript is measured, overall derives.
  `/api/supervisor/status` `trayEnabled` is `unknown` until a heartbeat
  confirms the Go tray; `/play` tab title matches the header (Wait /
  Play-along); dashboard badges no longer claim health pre-measurement
  (supervisor/health/stream badges start neutral, update from live data).
  Live file-touch probe verified this loop (37→38→37, zero errors).
  Gaps: `typescript/samples/` does not exist — WAVs not vendored (needs
  Robert's license pick: Salamander/VCSL/Splendid per PRD); until then the
  honest 404 + synth fallback + hint-bar notice is the correct degraded
  state (code path verified by read, no silent keys). Timing calibration
  code path verified by read (`dt` minus 0/50/100/150ms); human-perceived
  correctness stays unknown-live (needs ears on real output).
  Browser console-log capture stays unknown (no WS harness here); static
  evidence is clean (correct tab title, zero external URLs, no 5xx).
  `play_song.ts` has transpose/fit/hand-color helpers. Local `.mid` now
  selects a `Local: <name>` picker option (file-only, UNVERIFIED live) so the
  dropdown stays truthful. Header keeps the real title across octave/hand
  switches via stored `songTitle` (slice 7, file-only, UNVERIFIED live).
  Hand-section picks fall back by length so no empty unplayable song
  (slice 8, file-only, UNVERIFIED live).
- [x] Shell restored (escalated) this pass: git/submodule sanitization done
  (origin+upstream in sync, AI branches carry no unique commits, no submodules);
  `tsc --noEmit` 0, Go tests pass, version_hook in sync, dashboard live
  :18080 with route matrix (`/`, `/play`, songs, supervisor, play/song,
  health, keyboard) probed live; P0 `/api/play/song` crash fixed + re-verified.
  Still held per ladder: Muse.ai sweep (external send needs multi-model
  unanimous pass — tab presence verified, nothing posted), commit/push (queued
  below), deploys (need unanimous pass + Robert).
- [ ] Read-only pass 31 (Dec 22, shell + workflow down): gap audit by read —
  `/play` one-octave clamp (`60-72`) vs geometry 37-88 layouts (multi-octave
  scroll open); `typescript/samples/` absent so honest 404 + synth fallback
  holds until Robert's license pick; `direction.md` stays non-canonical
  proposal; parity-first single UI holds (all toolbar controls wired, no
  dead buttons, honest offline fallbacks).
