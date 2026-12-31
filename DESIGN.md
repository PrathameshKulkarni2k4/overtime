# OVERTIME — Design Document

A first-person night-shift horror game in three.js. You are the last person in the
office, your report is due at 9:00 am, and the building will not let you leave until
it is filed.

Version 0.1 · status: floor 1 grey-box playable, everything below is the full target.

---

## 1. High concept

| | |
|---|---|
| Genre | First-person stealth horror, single player |
| Platform | Browser (desktop first, keyboard + mouse) |
| Session | 25–40 minutes for one full night |
| Engine | three.js (WebGL2), Vite, plain ES modules |
| Camera | First person, mouse-look, 72° FOV |
| Tone | Deadpan corporate satire that slowly turns hostile |
| Core verb | Make a noise, or don't |

**One sentence:** every task you finish pushes the exit further away, and every
noise you make brings the Manager closer.

## 2. Premise and story

Friday night. You stayed behind to finish the quarterly report. At 8:14 pm the
floor lights cut out floor by floor, the lifts stop answering, and the glass
doors at reception lock. Your laptop dies. The report is 60% done and the only
working printer is on the floor below.

The building emails you. Every task arrives as an email from a colleague who
left hours ago, with a subject line that knows too much about you.

Nothing supernatural is ever shown directly. The horror is bureaucratic: the
rules keep changing, the paperwork is never finished, and the thing walking the
corridors is called the Manager.

## 3. Core loop

1. **Read** — an email arrives with a task and a subject line.
2. **Walk** — travel to the room that task needs: printer, HR archive, finance
   desk, server room, corner office.
3. **Do** — hold interact for a few seconds on the terminal, printer, file or stamp.
4. **Stay quiet** — while you work you are making noise; the Manager is listening.
5. **Return** — file the result, take the keycard level, and watch the clock jump
   40 minutes forward.
6. **Escape** — at 9:00 am the doors unlock. Five tasks filed is the full night.

## 4. Controls

| Input | Action |
|---|---|
| Mouse | Look |
| W A S D | Move |
| Shift | Run (loud, 12 m noise) |
| C / Ctrl | Crouch (quiet, 1.2 m noise) |
| E | Interact / hold to work |
| F | Torch on/off |
| Tab | Objective and email log |
| Esc | Release mouse / pause |

No jump, no weapon, no combat. The only verbs are move, crouch, look, use, hide.

## 5. Player

- **Body:** 1.7 m eye height standing, 1.0 m crouched, radius 0.3 m, cannot sprint
  while crouched.
- **Speeds:** walk 3.2 m/s, crouch 1.4 m/s, sprint 5.4 m/s.
- **Stamina:** 6 s of sprint, 3 s to recover; running out forces a walk (and pants
  loudly for 2 s, a 8 m noise spike).
- **Torch:** cone light, 8 m reach, 90 s of battery, two spare batteries per night.
  Torch on raises the Manager's detection range by 30% when he is facing you.
- **Health:** none. Being caught is not damage, it is a reset (see §10).
- **Carry:** one document at a time. The report pages are physical objects.

## 6. Noise — the central mechanic

Every action emits a noise event with a radius. A noise event lives for its
radius/decay time and is centred where it was made.

| Source | Radius | Notes |
|---|---|---|
| Crouch-walk | 1.2 m | silent to the Manager beyond arm's reach |
| Walk | 6 m | the default |
| Sprint | 12 m | plus a 2 s tail after you stop |
| Keyboard / terminal work | 5 m | pulses every 0.5 s while holding E |
| Printer | 14 m | 4 s print job, cannot be cancelled |
| Lift | 10 m | arrives with a ding |
| Door | 3 m | 4 m if slammed (running through it) |
| Phone ringing | 18 m | a desk phone rings at scripted times; answer it to silence |
| Caught in a lamp cone | — | no noise, but visual detection |

Rules:
- The loudest active event wins; events decay at 14 m/s.
- Walls do not block sound; the grid is a set of rooms, not an acoustic model.
- The HUD noise bar shows the current level so the player can learn the numbers.

## 7. The Manager

A tall figure in a suit who patrols the floor. He cannot be hurt, cannot be
distracted permanently, and never speaks.

**Senses**
- Hearing: he reacts to any noise whose radius covers his position.
- Sight: 10 m cone, 60°, blocked by walls; doubled range if your torch is on.
- Memory: he remembers the last noise position for 12 s.

**States**

| State | Trigger | Behaviour | Speed |
|---|---|---|---|
| Patrol | default | walks the waypoint loop of the floor | 1.5 m/s |
| Investigate | hears a noise | walks to the noise origin, looks around 3 s, returns | 2.2 m/s |
| Chase | sees you, or a noise within 6 m | runs straight at you | 2.8 m/s |
| Search | lost you for 4 s | sweeps the two nearest hiding spots | 2.2 m/s |
| Reset | caught you | fades out, respawns at the patrol start | — |

**Counters**
- Stand still in the dark: he walks past.
- Hide under a desk or in a server rack: he cannot see you, but a noise within
  2 m makes him check the spot.
- Break line of sight for 4 s: he drops to Search, then Patrol.

**Escalation:** each filed task shortens his patrol loop by one waypoint and adds
one lamp to his route. By the last task he is almost always one room away.

## 8. The building

A 24 × 16 cell grid per floor, 2 m cells, 3 m ceilings. Walls are solid cells in
a string map, so a floor is a text file.

| Floor | Name | Feature | Task |
|---|---|---|---|
| Ground | Reception | The exit. Locked until the report is filed. Only room that keeps its lights. | Start / finish |
| 2 | HR | Filing cabinets, every ex-employee's file, yours dated Monday | Find and pull your own file |
| 3 | Finance | Lights hum louder with every step; sneak-only floor | Stamp the expense sheet |
| 4 | IT | Pitch black except rack LEDs; the lift will not answer here | Copy the report to the server |
| 5 | Executive | The corner office; the Manager's home loop | Get the final signature |

**The rearrangement rule:** when you are not looking, a doorway can move one cell
and a corridor can gain a room. Implemented as a swap of two wall cells while the
camera does not see them, at most once every 20 s, never blocking the only route
to your current objective. Backtracking is never the same route twice.

**Vertical travel:** the lift is the only way between floors. It dings (10 m
noise), takes 4 s, and on floors 3 and 4 it is unreliable — call it twice.

## 9. Tasks, emails and items

**The five tasks** (one per floor, in order, 40 game-minutes each):

1. **The Printer** — 2nd floor print room. Hold E for 4 s; the printer is loud for
   the whole job. Reward: the report, page one.
2. **Your File** — HR archive. Find the cabinet whose label matches the date on
   your email. Reward: keycard level 2.
3. **The Stamp** — Finance. Stamp the expense sheet at the desk; the desk lamp
   flickers while you work. Reward: keycard level 3.
4. **The Server** — IT. Copy the report onto the server; the terminal takes 10 s
   and beeps every 2 s. Reward: keycard level 4.
5. **The Signature** — Executive. The final stamp on the boss's desk; the Manager
   starts here. Reward: the doors unlock.

**Items**

| Item | Where | Use |
|---|---|---|
| Keycard (levels 1–4) | earned per task | opens that floor's lift and doors |
| Torch + 2 batteries | your desk, ground floor | see in the dark, but you are easier to spot |
| Report pages (5) | one per task | the thing you are carrying; losing one sends you back |
| Desk phone | any floor | rings at scripted times; answering silences an 18 m noise |
| Spare key | reception drawer | opens one locked door, once |

**Interactables:** terminal, printer, filing cabinet, stamp, lift call button,
door, desk (hide), server rack (hide), desk phone, light switch (kills one room's
lamps and its hum).

## 10. Failure, restart and endings

- **Caught:** the screen cuts to black, a single line of corporate text appears
  ("Your session has expired."), and you wake at the start of the current floor
  with the clock advanced 20 minutes. Tasks already filed stay filed.
- **Out of time:** if the clock reaches 9:00 am with fewer than five tasks filed,
  the alarm goes and the night restarts at 8:14 pm — a full reset.
- **Ending A — Filed:** all five tasks and you walk out of reception at 9:00 am.
  The report is on the boss's desk. Nobody is there to read it.
- **Ending B — Left it:** you reach the doors at 9:00 am without the last task.
  The doors open. The screen holds on the empty corridor.
- **No ending C.** You cannot fight the Manager and there is no true escape
  mid-night.

## 11. UI and screens

| Screen | Contents |
|---|---|
| Title | OVERTIME, one line of flavour, "Click to start", controls |
| HUD | clock, objective line, noise bar, Manager state, build stamp |
| Pause (Esc) | resume, controls, accessibility, restart night |
| Caught | black screen, one line, fade back to the floor |
| End | ending text, time taken, tasks filed, restart |

**Accessibility:** mouse sensitivity, invert Y, FOV slider, subtitles for sound
cues ("a printer starts"), reduce flicker, larger HUD text, hold-to-interact
toggle.

## 12. Art direction

- Grey-box first: every surface is a flat colour, every room is a box. The loop
  has to be tense before a single texture exists.
- Palette: cold grey-blue walls, warm sodium lamps, one red accent (the Manager,
  exit signs, the alarm).
- Lighting does the horror: three point lamps per floor that flicker on a sine
  pair, dimming by 70% as the night progresses, plus exponential fog.
- Final pass: tiled floor texture, carpet in the executive office, frosted glass
  partitions, desk clutter, a single animated element per room (a blinking LED, a
  swinging lamp, a slowly closing door).

## 13. Audio

All synthesised in the browser — no licensed files.

| Sound | Source |
|---|---|
| Fluorescent hum | 100 Hz saw + slow tremolo, tied to lamp brightness |
| Footsteps | filtered noise burst, pitch by surface (carpet / tile) |
| Keyboard, printer, stamp, lift ding, phone | short FM/noise one-shots |
| The Manager | low footstep thud, audible within 12 m; a room-tone drop when he is near |
| Music | none. Silence is the score. |

## 14. Technical architecture

```
src/
  main.js                 bootstrap: canvas -> Game -> start
  config.js               every tunable number
  core/    Game.js        wiring: world, player, manager, clock, lighting, HUD
           Loop.js        fixed 60 Hz update, clamped delta
           Input.js       keys + pointer lock
           EventBus.js    pub/sub
  world/   World.js       builds floor, ceiling, instanced walls from a layout
           Collision.js   circle-vs-grid collision, spawn lookup
           layouts/       one file per floor: string map + patrol waypoints
  player/  Player.js      movement, crouch, sprint, camera
           NoiseField.js  noise events with radius and decay
  entities/Manager.js     patrol -> investigate -> chase state machine
  systems/ Clock.js       8:14 pm to 9:00 am
           Lighting.js    lamps, flicker, wear
  ui/      Hud.js         clock, state, noise bar, objective
tests/                    vitest: collision, clock, noise, loop, manager
```

Rules the code follows:
- One module per system; `Game.js` is the only file that knows about all of them.
- Every number lives in `config.js`.
- Layouts are data (string maps), never code.
- Fixed timestep for simulation, variable for render.
- Budget: under 2,000 draw calls, under 300 meshes per floor, 60 fps on a
  mid-range laptop, bundle under 1.5 MB gzipped.

## 15. Milestones

| Milestone | Contents | State |
|---|---|---|
| M0 — Grey-box | floor 1, movement, collision, noise, Manager, clock, HUD, 15 tests | **done** |
| M1 — One full task | printer task, interact system, email panel, caught reset | next |
| M2 — The night | five floors, lifts, keycards, five tasks, rearrangement rule | |
| M3 — The feel | synthesised audio, torch + battery, hiding spots, escalation | |
| M4 — The finish | art pass, menus, endings, accessibility, build on GitHub Pages | |

## 16. Out of scope

Multiplayer, mobile touch controls, gamepad, save files beyond one night, combat,
procedural floors, voice acting, a level editor.

## 17. Risks

- **Dark scenes on weak GPUs** — fog plus many point lights is the first thing to
  cut; fall back to 2 lamps per floor if the frame time goes over 16 ms.
- **The Manager reads as unfair** — the noise bar and the footstep audio are the
  fairness contract; if playtests say "I didn't hear it coming", raise the cue
  before lowering his speed.
- **The rearrangement rule can soft-lock a route** — every swap must be validated
  against a flood fill from the player to the objective before it is applied.
- **Scope** — five floors is a lot of content; each floor is one task, one gimmick
  and one map file, and no floor gets a second mechanic.
