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
| `hvac_hum` | HVAC hum | 55 Hz sawtooth through a low-pass at 180 Hz + duct noise, 0.5 Hz swell | 2000 ms loop | -26 dB | 6 | `sub.hvac_hum` | the air conditioning hums |
| `rain_glass` | Rain on the glass | noise through a band-pass at 3000 Hz + a 900 Hz pane band, 0.4 Hz swell | 2500 ms loop | -26 dB | 6 | `sub.rain_glass` | rain on the glass |
| `printer_far` | Printer, far | 90 Hz saw through a low-pass at 420 Hz with a 6 Hz pulse + thin paper noise | 3200 ms | -26 dB | 6 | `sub.printer_far` | a printer spools, far off |
| `door_far` | Door, another floor | 95 to 48 Hz sine thud + low-passed body noise + a latch click 0.35 s in | 1100 ms | -26 dB | 6 | `sub.door_far` | a door closes, another floor |
| `lift_ding_far` | Lift ding, far | two sine partials at 880 and 1320 Hz through a low-pass at 900 Hz, long decay | 1400 ms | -26 dB | 6 | `sub.lift_ding_far` | a lift dings, far off |
| `new_mail` | New mail | one sine ping at 660 Hz with a fifth above it, short decay | 180 ms | -12 dB | 5 | `sub.new_mail` | new mail in the inbox |
| `badge_beep` | Badge reader | two 1.9 kHz square blips 90 ms apart, through a low-pass at 4 kHz | 220 ms | -26 dB | 6 | `sub.badge_beep` | a badge reader beeps |

## The building's night sounds (Q12)

The last five rows are the sound of a building that has emptied out. They are
all positional and all on the `night` bus, quiet and occasional, and each one
comes round on its own timer in `src/core/Game.js` (`NIGHT_CUE_TIMERS`, in
night seconds):

| Cue | Every | First | Where it stands |
|---|---|---|---|
| `printer_far` | 41 s | 9 s | the far desk printer's own placement |
| `rain_glass` | 47 s, for a 14 s spell | 15 s | the glazed screen nearest the camera |
| `door_far` | 53 s | 23 s | the lift on this floor - a door closing down the shaft |
| `lift_ding_far` | 67 s | 34 s | the lift on this floor - a ding from a floor you are not on |

`hvac_hum` and `rain_glass` loop. The HVAC is the building's air and runs all
night from `startNight()`; the rain is a loop that sounds for its spell and then
stops, the way the phone ring sounds for one cycle.

**The power drop.** The moment the first panel of the floor dies (Q11's
shutdown) the ambient bed and the HVAC stop for 0.9 s, come back, and the HVAC
stutters once (0.16 s out, then back for good).

**The quiet rule.** All five, and `phone_ring`, are quiet cues
(`QUIET_CUES` in `src/core/Game.js`): they caption only on a free subtitle line,
so they never take the line off the Manager. A cue that falls due on a frame he
steps waits 0.4 s for the step to pass, and a cue out of the shaft is never
played while the player is within 5 m of the lift.

## The building's paperwork (Q17)

The last row, `badge_beep`, is the reader beside the lift door: two short square
blips 90 ms apart, on the `night` bus (-26 dB, priority 6) with the building's
own sounds. It is positional - it plays from the reader's own place on the wall
- and it is the one cue on this bus that is not on a timer: `World.updateBadgeReader()`
measures the Manager's distance to the reader and `Game` plays the beep when he
walks into the radius (2.2 m, the lift lobby) and the 3 s cooldown has run out
(`src/world/BadgeReader.js`). Edge-triggered, so standing beside it does not
beep every frame. It is dressing: no noise field, no alert, nothing listens for it.

## The mix

| Layer | Level | Sounds |
|---|---|---|
| manager | -6 dB | the Manager's footsteps |
| player | -14 dB | the player's footsteps, scaled by the noise radius |
| task | -8 dB | keyboard, printer, stamp, phone, server beep |
| interface | -12 dB | lift ding, email chime, caught sting |
| hum | -24 dB | fluorescent hum, lamp buzz |
| night | -26 dB | the building's night sounds: HVAC, rain, a far printer, a door, a far lift |
| ambient | -30 dB | the ambient bed |

**The duck.** While the Manager is within 12 m of the camera, every
layer except his own falls by 6 dB. `setDuck(duckAmount(distance))` every frame.

**The pause (R6).** While the pause screen is up, the building's three loops —
`ambient_bed`, `hvac_hum` and `rain_glass`, the list in `PAUSE_LOOPS`
(`src/audio/mix.js`) — are faded to silence on their own voice gain node over
`MIX.pauseFade` (60 ms) and come back to exactly the level they had on resume.
They are ducked, not stopped, so a loop paused mid-cycle resumes mid-cycle.
Nothing else in the mix moves: the Manager's footsteps, the hum, the lamp buzz,
the phone ring and every one-shot cue sound under the pause screen exactly as
they do without one. `Game.hud.onPause` / `hud.onResume` call
`holdBuildingLoops(true/false)`, which is `sound.setPaused()`;
`tests/audio-pause.test.js` is the proof.

**Position.** A sound with a `position` gets a stereo pan from the angle between
the camera and the source (`panFor`) and a 1/r roll-off with a 2 m
reference (`rolloffGain`).

**The voices.** Each recipe is built from oscillators and a noise buffer in
`src/audio/voices.js`. A voice trims its own waveform where the waveform
reads louder than its level (a square wave, a full-scale thud), so no sound
renders a peak above the Manager's footstep.

**Subtitles.** Every cue has one: 20 recipes, 20 keys. The wording lives in the
one string table (`src/ui/strings.js`) under the row's `subtitleKey` — `sub.<sound key>`,
plus the three `sub.footstep_carpet.<state>` variants — and `subtitles.json` is the
same 20 lines generated from it. A positioned sound is prefixed with its direction:
`[left] footsteps, slow`, computed from the real pan.
