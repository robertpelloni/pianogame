# ROADMAP.md — pianogame (v5.98.0)

> RESTORED Dec 21, 2026: reconstructed from verified workspace history
> (`CHANGELOG.md` v5.90.0–v5.98.0, `report.md` §4, `fleet-report.mirror.md`
> §4). Exact original wording pending `git checkout -- ROADMAP.md`.

## Shipped (v5.90.0 → v5.98.0)

Umbrella v6 consolidated single-page dashboard + system tray process
supervision + MCP tool discovery, then the piano-module stack (MIDI
analyzer, scoring, geometry, settings, devices, song library, HUD),
Go+TS parity, and the v5.98.0 full-verification-suite entry.

## Near-term

1. Incremental live AST filesystem watcher sync (open TODO box).
2. Tauri/Wry native desktop packaging bundle incl. tray `QuitAll`.
3. Submodule pin reconciliation + version-discipline upkeep.
4. Play parity slice (file-only done: timing + tempo/metro + A-B segment loop +
   picker/server-list/`?file=` + MIDI stub + voice proxy + tone probe +
   octave/Z/X + hand colors + onboarding + stars/retry + latency Calib +
   `/samples/` route + `requested`/`fallback` echo + real source titles;
   live verify + sample vendoring + calibration still open).
5. Live AST watcher sync (file-only code done: TS auto-driver + Go supervisor
   wiring; file-touch/graph-update + repo tests still open).
6. Read-only pass 31: one-octave `/play` clamp vs 37-88 geometry (scroll open),
   unvendored samples (license pick open), `direction.md` non-canonical.

## Long-horizon (Tier 3, keep warm)

- Playable game loop + audio output path on the harness piano modules
  (see separate gamedev drafts `direction.md` / `PRD.md` / `stages/`).
- Legacy C++ fate: modernize (SDL2/GLFW, Carbon removal, Unicode paths)
  vs freeze as protocol reference — Robert's call.
