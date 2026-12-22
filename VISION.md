# VISION.md — pianogame (v5.98.0)

> RESTORED Dec 21, 2026: reconstructed from verified workspace history
> (`report.md` §1, `fleet-report.mirror.md` §1). Exact original wording
> pending `git checkout -- VISION.md` once shell works.

pianogame is two projects in one tree:

- `legacy/` — the original 2007 Nicholas Piegdon Piano Game (later Synthesia
  prototype), C++ MIDI-driven piano game, version 0.6.9.
- Root harness — the "Ultimate Agentic Coding Harness": a 5-language
  agentic-coding runtime (`typescript/`, `rust/`, `go/`, `csharp/Harness/`,
  `java/`) sharing `schema/` protocols (LLM API, router, orchestrator, AST,
  MCP, RAG, worktree racing, CDP browser, email, SQLite store, desktop
  container, prompt templates), extended with piano-domain modules (MIDI
  analysis, keyboard geometry, song library, track scoring, user settings,
  MIDI devices, text overlay HUD), unified single-page dashboard
  (SSE `/api/events`, WebSocket `/ws`) plus Go tray/supervisor.

Standing gap: no game loop / audio output path yet connects the harness
piano modules to a playable game. Gamedev direction drafts live separately
in `direction.md` / `PRD.md` / `stages/` and are not canonical vision.
