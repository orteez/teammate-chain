# 10. Synthesized audio, no audio files

- Status: Accepted
- Date: 2026-12-01

## Context
The game needs sport sounds (swish, rim clank, horn, whistle, bat crack, crowd). Recorded samples bring licensing and asset weight.

## Decision
- `js/sound.js` builds every sound with WebAudio (oscillators, filtered noise, envelopes) through a master compressor.
- Sounds are composed into named "moments"; sports and themes map game moments to sound names.
- `sounds.html` is a sound board for auditioning; `PG.sound.render()` renders into an `OfflineAudioContext` for tests.

## Consequences
- No licensing questions and no downloads.
- Realism is limited by synthesis; any moment can later be swapped for a sample without changing callers.
