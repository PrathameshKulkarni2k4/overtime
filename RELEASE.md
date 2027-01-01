# Overtime v1.0 — release notes

Released 1 January 2027 (milestone M5). Live at
https://prathameshkulkarni2k4.github.io/overtime/.

## What it is

Overtime is a first-person stealth horror game that runs in a browser tab, built on three.js 0.188
and Vite 8.4.6 with no framework. You are the last person in the office on a Friday night: at
8:14 pm the lights cut out floor by floor, the lifts stop answering and the glass doors lock, and
the report is due at 9:00 am. The building emails you a task per floor. Every action makes a noise
with a radius in metres, the Manager walks the corridors and hears any noise whose radius covers
him, and filing a task moves the clock 40 minutes forward, raises your keycard one level and
shortens his patrol route by one waypoint. One night runs from 8:14 pm to 9:00 am, ends at either
the `filed` or the `left` ending, and takes five tasks to complete.

## Features, by milestone

### M0 — grey-box (v0.1.0)

- Floor 1 as a 16 × 24 string map, 2 m cells, 3 m ceilings (`src/world/layouts/floor1.js`).
- First-person movement: walk 3.2 m/s, crouch 1.4 m/s, sprint 5.4 m/s, eye height 1.6 m standing
  and 1.0 m crouched (`src/player/Player.js`, `src/config.js`).
- Grid collision against wall cells (`src/world/Collision.js`), fixed 60 Hz simulation
  (`src/core/Loop.js`), pointer-lock input (`src/core/Input.js`).
- The noise field: walk 6 m, crouch 1.2 m, sprint 12 m, decaying at 14 m/s
  (`src/player/NoiseField.js`).
- The Manager: patrol 1.5 m/s, investigate 2.2 m/s, chase 2.8 m/s, catch at 1.1 m
  (`src/entities/Manager.js`).
- The clock: 8:14 pm to 9:00 am at 0.4 game-minutes per second, plus the HUD with clock, objective,
  noise bar, Manager state and build stamp (`src/systems/Clock.js`, `src/ui/Hud.js`).
- 15 tests at the time.

### M1 — the printer task (v0.2.0)

- Hold E to work: 2.2 m range, a noise pulse of 5 m every 0.5 s, a progress ring on the object
  (`src/player/Interact.js`).
- The printer: 4 s hold, 14 m noise for the whole job, one report page dropped in the tray.
- Filing: 1.5 s hold at a terminal; filing advances the clock 40 minutes and gains a keycard level.
- The email panel: hold Tab to read the current email without pausing.
- The caught reset: 2 s cut to black, one line of corporate text, then back to the floor with the
  clock 20 minutes further on. Filed tasks stay filed.

### M2 — the night (v0.3.0)

- Five floors, one file each: Reception, HR, Finance, IT, Executive
  (`src/world/layouts/floor1.js` to `floor5.js`).
- The lift: the only way between floors, 4 s per floor, arrival ding at 10 m noise, doors at 0.9 s,
  a 50 percent chance the first press on floor 4 only clicks (`src/systems/Lift.js`).
- Keycard levels 1 to 5, starting at 1, one per filed task; floors need 1, 1, 2, 3, 4
  (`src/config.js`, `keycard.requiredLevel`).
- The five tasks in order: `printer`, `file`, `stamp`, `server`, `signature`
  (`TASK_ORDER` in `src/systems/TaskSystem.js`).
- Two endings: `filed` (all five tasks) and `left` (the doors open at 9:00 am without them).
- The rearrangement rule: on floors 2 to 5 a wall cell can swap with another, at most once every
  20 s, at most 12 swaps per floor, never on a cell holding the lift, a hiding spot, the task
  object, the player, the Manager or a patrol waypoint, and never more than 1.6× the current path
  length (`src/world/Rearrange.js`, `src/world/RearrangeGuard.js`).
- Hiding spots: desks and server racks, entered with E within 2.2 m, camera at 0.65 m; a noise
  within 2 m gives the spot away (`src/player/Hiding.js`).

### M3 — the feel (v0.4.0)

- 13 sounds, all synthesised at runtime with the Web Audio API, no audio file in the build and no
  music: the Manager's footsteps, carpet footsteps, keyboard, phone, printer, server beep, stamp,
  email chime, lift ding, fluorescent hum, lamp buzz, ambient bed, caught sting
  (`src/audio/`, table in `src/audio/sounds.md`). Levels in one table (`MIX.layers`), and every
  sound has a subtitle line (13 entries in `src/audio/subtitles.json`).
- The duck: while the Manager is within 12 m, every layer except his own drops 6 dB.
- The torch: an 8 m spotlight, 60 degrees across, 100 percent battery draining 1 percent per
  second, 2 spare batteries, F to toggle, R to swap (a 4 m noise event). With the torch on, the
  Manager's sight range goes from 10 m to 13 m (`src/player/Torch.js`).
- Escalation: each filed task takes one waypoint off every floor's patrol route, from 8 down to 3.
- Pause on Esc with the control map and 9 options, saved to `localStorage` under
  `overtime.settings.v1`: mouse sensitivity, invert Y, FOV, head bob, reduce flicker, subtitles,
  HUD scale, hold-to-interact, difficulty (`src/ui/PauseScreen.js`, `src/ui/Settings.js`).
- Lamp dimming through the night: 100 percent at 8:14 pm, 80 at 10:30 pm, 60 at midnight, 45 at
  2 am, 30 from 4 am to 9 am (`src/systems/Lighting.js`).

### M4 — the look (v0.5.0)

- Renderer and post chain: ACES filmic tone mapping, sRGB output, pixel ratio capped at 2, MSAA 4x,
  then ambient occlusion at half resolution, bloom 0.35, film grain and vignette, colour grade
  (`src/render/renderer.js`, `src/render/post.js`, `src/render/aoPass.js`, `src/render/shaders.js`).
- 8 palette colours, defined once in `src/art/palette.js` and nowhere else in `src/`, and 8
  materials with generated textures (`docs/art/palette.json`, `src/art/`).
- 14 props built from boxes and cylinders in `src/world/Kit.js`, each merged to one geometry and one
  material, the largest 88 triangles (the office chair), each with a contact shadow; 31, 31, 34, 29
  and 30 props placed on floors 1 to 5 from the layout data (`art/props.md`,
  `art/placement/floor-1.json` to `floor-5.json`).
- 11 effects, each started by a game event and never by a timer: lamp flicker, light shafts, dust
  motes, torch beam, clock-driven fog, the caught cut, the respawn fade, the noise ripple, the
  paper pickup, the lift doors, the rearrangement (`src/vfx/effects.md`).
- Three quality presets, low, medium and high (`src/render/presets.js`).

### M4 fix (v0.5.1)

- Tone mapping exposure raised from 1 to 1.5; the dark materials and the fog were coming out of
  ACES about 2.6× darker than they went in and the office read as black.
- Lamp intensity raised from 45 cd to 160 cd, at the 18 m reach and 2.7 m height of the look spec.
- Ambient occlusion intensity lowered from 0.9 to 0.55 and vignette from 15 to 10 percent, so the
  corners keep some light.
- Adaptive boot quality: the game takes the median of its first 30 frame times and drops to low
  above the 16.6 ms budget; a software renderer boots at low straight away
  (`src/render/adaptive.js`).
- Textures generated to tile, so a wall or floor no longer shows a seam.

### M5 — the finish (v1.0)

- The documentation set for the shipped build: this file, `README.md`, `docs/release-notes.md` and
  `docs/play.md`. No gameplay, art, audio or test code changed in M5.
- Suite at 379 tests in 20 files, all passing. Production build 706.65 kB of JS, 183.04 kB gzipped.

## Known limitations

- **Props have no collision.** `collides()` in `src/world/Collision.js` tests the wall grid only, so
  you can walk through desks, chairs, filing cabinets and the 14-prop kit. The layouts are the
  collider.
- **The difficulty setting is stored but not consumed.** `difficulty` offers `assisted`, `standard`
  and `overtime`, defaults to `standard`, persists, and is covered by the options tests; no
  gameplay module reads it. Every run uses the numbers in `src/config.js`.
- **Quality is set by a URL parameter only.** `?quality=low`, `?quality=medium` or `?quality=high`
  on the URL wins over everything and switches the adaptive step off. There is no quality control
  in the pause screen: `SETTINGS_SPEC` in `src/ui/Settings.js` has no `quality` key, so the boot
  default is `medium` (`CONFIG.render.quality`) or whatever the 30-frame sample decides.
- **The grain is heavy in dark corners.** Grain is 4 percent added to the pixel in linear light
  before the tone map (`src/render/shaders.js`), and a dark corner has almost no signal for it to
  sit on, so the speck reads much stronger there than on a lit wall. Low quality turns the film
  pass off; medium and high do not.
- Not a limitation but worth stating: the HUD build stamp reads the version from `package.json`,
  which still says `0.5.1`. The v1.0 number in these notes is the milestone release number, not a
  value in the file tree.

## Credits

- Owner: Prathamesh Kulkarni (project charter, 31 December 2026).
- The org chart for Overtime lists one deliverable per role and names roles, not people. Read
  against that chart, the roles behind this build are: game-designer and level-designer, the five tasks' numbers and the five
  floor layout files; gameplay-engineer, the lift, keycards, tasks and the rearrangement rule;
  ui-engineer, the HUD, email panel, pause screen and options; audio-designer, the 13 synthesised
  sounds and their subtitles; art director, environment artist, technical artist and vfx artist, the
  palette, materials, prop kit and 11 effects; narrative-designer, the email text; QA-engineer, the
  suite and the browser checks; DevOps-engineer, the Pages workflow; tech-lead, the reviews;
  producer, the step list; technical writer, the README, these release notes and `docs/play.md`.
- The design book the numbers come from is the 100-page design bible the project charter places at
  `docs/overtime-game-design-bible.pdf` with its source in `docs/book/`. Neither file is in this
  repository tree, so this release cannot quote it directly; `docs/art/look.md` is the in-tree
  summary of its chapters 24 and 26 to 31.
- Built with three.js (MIT), Vite and Vitest.

## Measuring 60 fps

Every frame-time number recorded during development was taken on a software rasteriser
(SwiftShader), which is not a GPU measurement. The game carries its own benchmark so the
real number is one run away:

1. Open https://prathameshkulkarni2k4.github.io/overtime/?bench=10
2. Press Enter (the night starts and the camera sweeps the room for 10 seconds)
3. Press Esc: the pause card prints `bench N frames in 10 s: median X ms, p95 Y ms, Z fps`
   next to the live readout, and the same line is logged to the console.

The check for v1.0.1 is a median of 16.6 ms or under at 1080p on a laptop with integrated
graphics, at the preset the game chose for itself.

**Measured on a real GPU: pending** — no GPU was available in the build environment.
