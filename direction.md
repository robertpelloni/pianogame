# pianogame — Direction

## Clock
- Start: 2026-12-21 (UTC). Wall-clock budget: 3h estimate for vertical slice to 8/10 gate. Active time logged in playtest.md.
- Status: direction wave partial — 2/7 children succeeded (reference-research, asset-scout); 5 failed with `windows_elevated setup_required: sandbox users are not ready`. Powershell sandbox also down, so no git/build/CDP verification this pass. Continuing solo per gamedev solo-pass rule.

## Technique index
- `bundled gamedev references/gamedev-skills/INDEX.md` FOUND and read (117 skills).
- Picks for this web piano game:
  - `agds-threejs-scene-setup`, `agds-threejs-gltf-loading`, `agds-threejs-materials-lighting`
  - `gds-threejs-core-loop`, `gds-scaffold-game-loop`, `gds-scene-3d`
  - `agds-audio-design`, `agds-game-feel`, `agds-game-ui-ux`, `agds-input-systems`, `gds-core-game-feel`
- Godot/Phaser/Pixi tracks not loaded (wrong engine).

## Repo state (corrected after deeper history read — this draft is NOT canonical)
- Early probe wrongly called the repo greenfield. Full history shows a
  v5.98.0 "Ultimate Agentic Coding Harness" + `legacy/` C++ piano game tree
  (see restored `VISION.md`/`TODO.md`/`HANDOFF.md`). This gamedev draft
  remains a SEPARATE proposal (playable loop on top of the harness piano
  modules) and changes nothing canonical until Robert rules.
- Git log/status: UNKNOWN — shell broken, could not run `git log`. No commit activity verified.

## Identity
A beautiful, instantly playable browser grand-piano sim + trainer. You sit at a gloss-black grand on a concert stage, play real songs in under a minute with computer keys / touch / MIDI, then grow via falling-note lessons into scored performances.

## Pillars
1. Zero-friction first song — highlighted keys + letter sheets, autoplay guide, sound pro in 60s.
2. Real transfer — correct 88-key layout, notation + fingering beside falling notes, timing/velocity grading.
3. Stage fantasy — AAA grand, hall, lights, crowd juice on every accurate phrase.

## Modes (stage order)
1. Free Play (vertical slice first): full keyboard, sustain/transpose/metronome, quality samples.
2. Guided Song: wait-for-note + rhythm-tap, speed control, accuracy score.
3. Songbook + Lessons: graded pieces Twinkle→Chopin, hands-alone, sheet+falling.

## Parity baseline (from reference-research child, reported)
- Keyboard: clickable/touch/computer-key map + MIDI, octave shift.
- Falling notes: MIDI-driven blocks, wait vs rhythm, tempo control.
- Lessons: graded list, sheet + fingering, timing scoring.
- Free play: grand samples, sustain/transpose/metronome, record MIDI/WAV, multiplayer room (later).
- Refs: VirtualPiano.net, RecursiveArts Virtual Piano, Chrome Music Lab Shared Piano, Synthesia, OpenKeys (MIT), Magic Tiles 3, Ultimate Pianist.

## Engine pick
- three.js r187 vendored (import map → local `vendor/`), WebAudio SFZ/SF2 piano, no runtime CDN. Single self-contained web build, offline-capable.
- Rejected: Godot (heavier export, weaker instant web-audio MIDI story for this brief); plain Canvas-2D only (fails AAA venue bar).

## Asset picks (from asset-scout child, reported — verify licenses on download)
- Mint Grand Piano CC0 + Mint Digital Piano CC0 + Mint Auditorium CC0 + Grab3D Concert Stage CC0 + Poly Haven CC0 + ambientCG CC0 + imme01 rigged hands CC-BY + Salamander Grand V3 CC-BY / VCSL Keys CC0 / Splendid Public Domain.
- Excluded: Sonatina (noncommercial), Sketchfab NoAI hands, paid unclear-license pianos, Quaternius/KayKit low-poly.

## Stages
- Stage 1: vertical slice — free play + one guided song, vendored three.js + piano, WebAudio, scoring.
- Stage 2: songbook + lessons + grading polish.
- Stage 3: venue/lights/crowd, record/share, trailer + offline clean-copy ship gate.

## Evidence quotas
- 8 concept sheets in `concept/`, 10+ distinct models shipped, hero shots per scene/hero, 2+ improvement rounds, fresh-critic 8/10 overall, ship gate fidelity/env/motion ≥8, presentation/UI ≥7, zero blockers.
