# pianogame — PRD (vertical slice + full vision)

## 1. Fantasy / identity
You own a concert grand on a lit stage. Every accurate phrase earns light, sound, crowd.

## 2. Audience
First-time players (play a song in 60s), learners (transfer to real piano), hobbyists (free play + record).

## 3. Core loop
See keys lit → press in time → hear grand + see hit juice → phrase score → unlock next song / encore.

## 4. Systems
- Input: computer-key map, touch, MIDI; octave shift; sustain pedal (Space).
- Audio: WebAudio, vendored SFZ samples, transpose/metronome, <30ms target latency.
- Falling notes: MIDI-driven blocks, wait-for-note + rhythm modes, speed 0.5–1.5x.
- Scoring: per-note right/wrong/early/late, phrase combo, 3-star ramp.
- Venue: grand PBR, stage, hall HDRI, dynamic lights, confetti on encore.

## 5. UI (parity-first, one surface)
Single page: piano center, song strip top, controls (play, tempo, mode, transpose, metronome, record) in one toolbar, lessons drawer in secondary section. Zero dead buttons; every icon has tooltip; disabled states explain why.

## 6. Art bible
Gloss-black PBR grand, warm hall HDRI, wood stage, gold trim, soft shadows, ACES tone map. No primitives.

## 7. Audio
Salamander/VCSL/Splendid piano SFZ vendored; UI ticks; crowd swell on encore. All offline.

## 8. Onboarding
First-run hint names the key (“Press F for C”); failure hints name cause (“Too early — watch the hit line”).

## 9. Acceptance (ship gate)
Fresh critic plays clean copy offline, scores fidelity/env/motion ≥8, presentation/UI ≥7, no blocker/major, real input only.
