# Overtime — the sound list

Every sound is synthesised at runtime with the Web Audio API from oscillators
and noise buffers. No audio file ships. No music.

Levels are set in one place: `MIX.layers` in `src/audio/mix.js`. The dB column
below is the same number, and `tests/audio.test.js` asserts they agree.

Priority 1 is the cue the player must not miss — the Manager's footsteps.
Nothing is mixed louder than it.

| Key | Sound | Recipe | Length | Level | Priority | Subtitle key | Subtitle |
|---|---|---|---|---|---|---|---|
| `footstep_manager` | Footstep, Manager | noise burst at 120 Hz + sine thud at 60 Hz | 180 ms | -6 dB | 1 | `sub.footstep_manager` | footsteps, heavy |
| `caught_sting` | Caught sting | sine drop 80 to 30 Hz over 0.6 s | 600 ms | -12 dB | 2 | `sub.caught_sting` | caught |
| `footstep_carpet` | Footstep, carpet | noise burst through a low-pass at 400 Hz | 80 ms | -14 dB | 3 | `sub.footstep_carpet` | footsteps, slow |
| `keyboard` | Keyboard | six short noise clicks, random pitch | 400 ms | -8 dB | 4 | `sub.keyboard` | keyboard clatter |
| `phone_ring` | Phone ring | alternating 440 and 480 Hz, 1 s on, 2 s off | 3000 ms loop | -8 dB | 4 | `sub.phone_ring` | a phone rings |
| `printer` | Printer | 60 Hz saw with a 12 Hz amplitude pulse + paper noise | 4000 ms | -8 dB | 4 | `sub.printer` | a printer starts |
| `server_beep` | Server beep | 1 kHz square, 60 ms | 60 ms | -8 dB | 4 | `sub.server_beep` | a server beeps |
| `stamp` | Stamp | short low thud + paper snap | 200 ms | -8 dB | 4 | `sub.stamp` | a stamp comes down |
| `email_chime` | Email chime | two notes a fourth apart, sine, short decay | 300 ms | -12 dB | 5 | `sub.email_chime` | a new email |
| `lift_ding` | Lift ding | two sine partials at 880 and 1320 Hz | 600 ms | -12 dB | 5 | `sub.lift_ding` | the lift dings |
| `hum` | Fluorescent hum | 100 Hz sawtooth + 50 Hz sine, slow tremolo | 1430 ms loop | -24 dB | 6 | `sub.hum` | fluorescent hum |
| `lamp_buzz` | Lamp buzz | 100 Hz saw, low volume | 1000 ms loop | -24 dB | 6 | `sub.lamp_buzz` | a lamp buzzes |
| `ambient_bed` | Ambient bed | brown-ish noise through a low-pass at 220 Hz, slow swell | 4000 ms loop | -30 dB | 7 | `sub.ambient_bed` | the building hums |

## The mix

| Layer | Level | Sounds |
|---|---|---|
| manager | -6 dB | the Manager's footsteps |
| player | -14 dB | the player's footsteps, scaled by the noise radius |
| task | -8 dB | keyboard, printer, stamp, phone, server beep |
| interface | -12 dB | lift ding, email chime, caught sting |
| hum | -24 dB | fluorescent hum, lamp buzz |
| ambient | -30 dB | the ambient bed |

**The duck.** While the Manager is within 12 m of the camera, every
layer except his own falls by 6 dB. `setDuck(duckAmount(distance))` every frame.

**Position.** A sound with a `position` gets a stereo pan from the angle between
the camera and the source (`panFor`) and a 1/r roll-off with a 2 m
reference (`rolloffGain`).

**The voices.** Each recipe is built from oscillators and a noise buffer in
`src/audio/voices.js`. A voice trims its own waveform where the waveform
reads louder than its level (a square wave, a full-scale thud), so no sound
renders a peak above the Manager's footstep.

**Subtitles.** Every cue has one: 13 recipes, 13 keys. The wording lives in the
one string table (`src/ui/strings.js`) under the row's `subtitleKey` — `sub.<sound key>`,
plus the three `sub.footstep_carpet.<state>` variants — and `subtitles.json` is the
same 13 lines generated from it. A positioned sound is prefixed with its direction:
`[left] footsteps, slow`, computed from the real pan.
