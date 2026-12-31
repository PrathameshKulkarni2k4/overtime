# Overtime — M5 QA report

| | |
|---|---|
| Build under test | v0.5.1, `overtime-src.zip` as delivered |
| Milestone | M5 (the finish) |
| Date | 1 January 2027 |
| QA engineer | QA role, `agents/quality/qa-engineer/SKILL.md` |
| Verdict | **NO-GO** — one blocker (BUG-01), two regression-list items red (BUG-03, BUG-04) |

Everything below was run on the delivered tree. Nothing in `src/**`, `tests/**` or
`package.json` was changed: the only new files are `scripts/qa/**` and `docs/qa/**`.

---

## 1. What ran, and the numbers

```
$ npm install
added 47 packages, and audited 48 packages in 3s

$ npm test
 Test Files  20 passed (20)
      Tests  379 passed (379)
   Duration  6.77s (transform 924ms, setup 0ms, import 1.52s, tests 2.25s)

$ npm run build
✓ 83 modules transformed.
dist/index.html                   6.59 kB │ gzip:   1.50 kB
dist/assets/index-paQUNitp.css    6.54 kB │ gzip:   1.76 kB
dist/assets/index-CnBJl2BH.js   706.65 kB │ gzip:  183.04 kB
✓ built in 360ms
```

- **Suite: 20 files, 379 tests, all passing, 6.77 s.** No test was skipped and none failed.
- **Build: ok.** 83 modules, 360 ms. Bundle is 186.3 kB gzipped in total (183.04 + 1.76 + 1.50),
  against the charter's 1.5 MB budget. Vite warns that the one JS chunk is over 500 kB raw;
  that is a warning, not a failure.
- The build stamp baked into the bundle is `v0.5.1 · built 2026-12-31 18:34 UTC`.

## 2. The browser smoke test

`scripts/qa/smoke.mjs` serves `dist/` at the `/overtime/` base path (the way GitHub Pages does),
opens it in headless Chromium at 1280x720 with `--enable-unsafe-swiftshader`, and drives the
steps the milestone asks for.

```
$ npm run build
$ NODE_PATH=/usr/lib/node_modules node scripts/qa/smoke.mjs
```

URL opened: `http://127.0.0.1:39303/overtime/` (a fresh port each run).
WebGL renderer in this browser: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`, WebGL 2.0.
Screenshot: `docs/qa/m5-smoke.png` — tiled ceiling, plastered walls, carpet, one wall lit hot at
the left, HUD reading `8:17 PM`, `KEYCARD 1`, `Objective: Reach the printer room`,
`V0.5.1 · BUILT 2026-12-31 18:34 UTC`, `PATROL`. Mean luminance 76.1 / 255, so the frame is not black.

**Console: 0 errors, 0 uncaught page errors, 0 failed requests, 4 messages in total (all
informational, 0 warnings).**

The full output (also in `docs/qa/m5-smoke-output.txt`):

```
serving dist at http://127.0.0.1:39303/overtime/

  ok   the page loads at the /overtime/ base path  — http://127.0.0.1:39303/overtime/
  ..   WebGL renderer in this browser  — ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) (WebGL 2.0 (OpenGL ES 3.0 Chromium))
  ok   the title overlay is up and reads OVERTIME  — "OVERTIME"
  ok   clicking the title takes the overlay down
  ok   the canvas fills the viewport  — 1280 x 720
  FAIL the HUD clock reads 8:14 pm when the night starts (the title is clicked)  — "8:15 pm" 4895 ms after navigation: the clock ran behind the title overlay
  ok   the HUD clock is running (it has moved on 3 s later)  — 8:15 pm -> 8:16 pm
  ok   the HUD keycard reads KEYCARD 1  — "KEYCARD 1"
  ok   the HUD objective line is filled  — "Objective: Reach the printer room"
  ok   the HUD build stamp names v0.5.1 and a build time  — "v0.5.1 · built 2026-12-31 18:34 UTC"
  ok   the HUD Manager state reads patrol  — "patrol"
  ..   the noise bar width  — "0%"
  ..   no subtitle on screen at the 3 s mark  — hidden=true
  ok   holding Tab opens the email panel
  ok   the email panel shows the first email (sender, subject, body)  — {"from":"From: Facilities","subject":"Subject: Re: printer access (floor 2)","body":"The printer on your floor has been decommissioned.\nPlease us"}
  ok   releasing Tab closes the email panel again
  ok   Esc opens the pause screen
  ok   the pause screen has its heading and the control map  — "Paused", 8 control rows
  ok   every option has a label and a readout  — mouseSensitivity=0.0022 invertY=Off fov=72° headBob=100% reduceFlicker=Off subtitles=On hudScale=100% holdToInteract=Hold difficulty=Standard
  ok   the clock does not run while the pause screen is up  — 8:16 pm -> 8:16 pm
  ok   changing one option moves its readout and the store  — HUD scale 100% -> 120%, --hud-scale = 1.2
  ..   the settings saved to localStorage  — {"mouseSensitivity":0.0022,"invertY":false,"fov":72,"headBob":100,"reduceFlicker":false,"subtitles":true,"hudScale":120,"holdToInteract":"hold","difficulty":"standard"}
  ..   the pointer lock was still held after Esc  — lock on #game; released by the harness so the click can land (a real browser releases it on Esc)
  ok   the resume button closes the pause screen
  ..   the clock after resuming  — 8:16 pm -> 8:17 pm
  ok   the frame loop is running  — 1.0 fps, 4 frames in 3916 ms
  ..   frame rate, in fps  — 1.0 fps in this browser — SwiftShader software rasterisation, so the 60 fps at 1080p budget cannot be judged from it
  ..   the screenshot  — docs/qa/m5-smoke.png (527 kB)
  ok   the scene is drawing something (the screenshot is not a black frame)  — mean luminance 76.1 / 255
  ok   the browser console has no errors  — 0 errors
  ok   no uncaught page error  — 0
  ok   no failed request (every asset resolved under /overtime/)  — 0
  ..   console messages in total  — 4 (0 warnings)
  ..   time from navigation to the title overlay  — 4495 ms

23 passed, 1 failed, 10 noted
console errors: 0
```

The one failure is BUG-05 (the clock is already running behind the title overlay).
**Frame rate during the smoke run: 1.0 fps** — a software rasteriser at 1280x720 with the post
chain and 4x MSAA, so it says nothing about the 60 fps target; see NOT CHECKED.

## 3. The game logic walk

`scripts/qa/logic.mjs` imports the game's own modules and drives them the way `Game.js` does.
Full output in `docs/qa/m5-logic-output.txt`. **73 passed, 3 failed, 4 noted.**

Passed, with evidence:

- **The floor registry** — `FLOORS` holds floors 1..5 (`Reception, HR, Finance, IT, Executive`),
  each a 16 x 24 map; every lift, spawn, task object, hiding spot and lamp cell is a floor cell;
  every patrol waypoint is a floor cell; a walkable route exists from the lift to the task object
  on every floor (floor 2: 3 cell steps, floor 3: 14, floor 4: 14, floor 5: 13); every patrol loop
  is connected. Floor 1 has no task object of its own (its task is the printer prop) and never
  rearranges.
- **The lift state machine** — 4 s per floor (measured 4.00 s for one floor, 16.00 s for four),
  doors open 0.90 s after the ding, one 10 m ding on arrival, a 2 m click for a failed button,
  keycard level 1 opens floors 1-2 and refuses 3-5, a refused press moves nothing and gives the
  red light plus a 2 m low tone, floor 4's first press clicks and the second always works,
  floor 3's button never fails, floor 5 rides to floor 1 (16 s), a second press while travelling
  is ignored with no noise.
- **The task system's own numbers** — five tasks in order
  `printer > file > stamp > server > signature`; the night starts on the printer; the clock runs
  1214 -> 1980 game minutes (8:14 pm to 9:00 am) in 1915 s of real time at 0.4 min/s, reads
  `8:14 pm`, `12:00 am` at midnight and `9:00 am` at the end; a filed task adds 40 game minutes
  (5 x 40 = 200 of the 766 minutes, so the night cannot be short-cut by filing); being caught
  costs 20 minutes.
- **The two ending screens** — driven through `Hud.showEnding()` in a Node harness with the real
  `index.html` ids: `filed` sets `data-ending="filed"`, title `Ending A - the night is over`, line
  `The report is filed. Nobody is in yet.`, five task rows all marked filed, `Time taken: 12 h 46 m`,
  `Start a new night`; `left` sets `data-ending="left"`, title `Ending B - the night is over`,
  line `You can leave. It will still be due on Monday.`, one filed row and four `- not filed`
  rows, `Time taken: 55 m`; `hideEnding()` takes the screen down. `Game.endNight()` picks
  `filed` only when all five tasks are filed (`Game.js:670`, read from the shipped source).

Failed (the bugs, below): the task chain (BUG-01), and two of the ending-screen notes that follow
from it.

## 4. The regression list

The book's chapter 36 is not in this repository (`docs/` here holds only `art/`), so the six
items were taken from the QA brief and checked one by one. `scripts/qa/regressions.mjs`, full
output in `docs/qa/m5-regressions-output.txt`. **34 passed, 3 failed, 3 noted.**

| # | Item | Result | Evidence |
|---|---|---|---|
| R1 | The diagonal wall corner | **green** | With walls at (3,2) and (4,3) and the other diagonal open, 240 frames of a diagonal push leave the player at (8.35, 5.70) — never inside the far cell, never inside a wall. `collides()` tests the whole AABB, so a corner cannot be cut. A 10 s diagonal walk on floor 1 also never ends inside a wall. |
| R2 | The clock while the tab is hidden | **green** | `accumulate(0, 300, 1/60, 0.1)` gives 6 fixed steps (0.1 s) for a 300 s delta. Driving the real `Loop` through a 300 s gap with a stub `requestAnimationFrame`/`performance.now`: the clock advanced 0.0467 game minutes over three frames; unclamped it would have been 120. The label stayed `8:14 pm`. |
| R3 | Noise across floors | **RED — BUG-04** | `NoiseField` has no floor tag and no `clear()`; `loadFloor()` never touches it. A 12 m sprint raised at floor 1's lift (world 23, 15) is heard by a Manager standing on floor 3's lift — the same world cell, a different floor. |
| R4 | The rearrangement route validation | **green** | A swap that walls the only route to the objective is refused (`swap blocks the route`); a swap closer than `minPlayerDistance` is refused; the 1.6x ratio ceiling refuses a detour at 1.2x and allows it at the shipped 1.6x (7 -> 11 steps). Over 600 s on each of floors 2-5 the guard made 12 swaps and never landed a wall on a protected cell, never broke the lift-to-task route, and never cut a patrol waypoint off from the loop. Floor 1 made 0 swaps. |
| R5 | The lift pressed twice | **green** | Five presses in a row: the first is accepted, the other four come back `travelling` with `noise: null`. One arrival, one ding in 20 s, the car stays on floor 2. A press after arrival is refused by the keycard, not by the state. |
| R6 | The caught respawn clearing the noise field | **RED — BUG-03** | `Game.recoverFromCaught()` (`Game.js:689-695`) touches the overlay, the vfx, the respawn and the Manager's grace — not the noise. A 12 m noise is still 12 m when the player wakes at the lift; the caught screen's 2 s are spent in the early-return branch at `Game.js:500-504` where `noise.decay()` never runs, so nothing has decayed by the time the player is back. |

## 5. Bugs

Severity: **S1** blocks the milestone, **S2** major, **S3** minor, **S4** nit.
Every line number is in the delivered tree.

### BUG-01 — S1 — the task chain stops after the first task (off-by-one)

- **Where:** `src/core/Game.js:342` — `const taskId = TASK_ORDER[this.floorNumber - 2] || task.id;`
- **Symptom:** floor 2's task object is given the id `printer`, floor 3's `file`, floor 4's
  `stamp`, floor 5's `server`. The task system is waiting for `file`, `stamp`, `server`,
  `signature` respectively (`src/systems/TaskSystem.js:24-27`, `object` field), and only counts a
  hold when `targetId === task.object` (`TaskSystem.js:122`). So **only the printer can ever be
  filed**; the email for task 2 arrives, the objective says *Pull your record from the archive*,
  and holding E on the archive cabinet does nothing.
- **Second symptom, same line:** because floor 2's object carries the id `printer`,
  `Game.onInteract()` (`Game.js:464`) takes the printer branch: holding E on floor 2's cabinet
  plays the printer sound and sets `pageDropped` / shows the page prop that belongs to floor 1.
- **How to reproduce:** `node scripts/qa/logic.mjs` — *"floor 2: the object the game offers
  (id 'printer') works task 'file'"* fails, and *"every floor offers the task object the task
  system is waiting for"* lists all four mismatches. By hand: file the printer on floor 1, take
  the lift to floor 2, hold E on the archive cabinet for 5 s — the objective never advances.
- **Knock-on:** filing a task is what raises the keycard (`Game.js:596`), so the player is capped
  at level 2, floors 4 and 5 are unreachable, and `endNight()` (`Game.js:670`) can only ever pick
  `left`. **Ending A ("filed") cannot be reached in play**, which is half of the M5 criterion.
- **Fix direction:** the id should be `TASK_ORDER[this.floorNumber - 1]` for floors 2-5, or the
  floor's own task key should be carried in the layout meta. Not fixed here — `src/**` is not mine.

### BUG-02 — S2 — two of floor 1's three lamps stand inside wall cells

- **Where:** `src/world/World.js:23-24` — `FLOOR_1_META.lamps` lists `{ cx: 13, cz: 8 }` and
  `{ cx: 7, cz: 13 }`. On `FLOOR_1` (`src/world/layouts/floor1.js:9` and `:14`) both are `#`.
- **Symptom:** `Game.applyLamps()` (`Game.js:381-384`) puts a `PointLight` at the centre of that
  cell, 2.7 m up (`Lighting.addLamp`, `src/systems/Lighting.js:40`) — inside the wall box. Only the
  torch casts shadows (`CONFIG.render.shadows`), so the lamp lights the wall face from a metre
  away through the geometry: **this is the owner's "the lamp blows out the wall beside it" nit**,
  and it is visible in `docs/qa/m5-smoke.png` on the left.
- **How to reproduce:** `node scripts/qa/logic.mjs` — *"floor 1: lift, spawn, task, hides and
  lamps all stand on floor cells"* fails with `lamp 1, lamp 2`. Floors 2-5 pass.
- **Fix direction:** move the two lamp cells to floor cells (World.js's own comment says the
  cells are "the three positions M1 placed relative to the spawn").

### BUG-03 — S2 — the caught respawn does not clear the noise field (regression R6)

- **Where:** `src/core/Game.js:689-695` (`recoverFromCaught`), and `src/player/NoiseField.js`
  (no `clear()`/`reset()` method exists at all: `constructor, emit, decay, heardAt`).
- **Symptom:** after a catch the player wakes at the lift with the old noise still live at the
  old origin (measured: 12 m at catch, 12 m at respawn). The Manager's 6 s grace hides most of it,
  because the field decays to zero in 0.86 s on its own — but the regression item is red and the
  2 s of the caught screen do no decaying at all (`Game.js:500-504` returns before `noise.decay`).
- **How to reproduce:** `node scripts/qa/regressions.mjs` → R6, two failures.

### BUG-04 — S2 — noise leaks across floors (regression R3)

- **Where:** `src/player/NoiseField.js:1-24` (one field, world metres, no floor);
  `src/entities/Manager.js:196` and `:204` (`noise.heardAt(...)` with no floor check);
  `src/core/Game.js:286-287` (`loadFloor` builds a new rearrange state but leaves the noise).
- **Symptom:** floors 1, 3, 4 and 5 put their lift on the same cell (11, 7), so they share world
  coordinates. A 12 m sprint on floor 1 is heard by the Manager on floor 3 standing on his own
  lift, and by floor 4 and 5. In the live game the same leak happens the other way: the noise a
  player made on the floor they just left is still in the field when the lift arrives.
- **How to reproduce:** `node scripts/qa/regressions.mjs` → R3, *"a sprint on floor 1 is NOT
  heard by the Manager on floor 3"* fails with `heard: level 12 m at (23, 15), manager at (23, 15)`.
- **Fix direction:** tag the field (or the emit) with a floor, or clear it in `loadFloor()`.
  BUG-03 and BUG-04 share the root: the noise field has no lifetime tied to anything.

### BUG-05 — S3 — the night runs behind the title overlay

- **Where:** `src/core/Game.js:498-499` — `update()` guards on `hud.paused` and the caught timer
  only; nothing stops it while `#overlay` is up. `src/main.js:6` starts the loop immediately.
- **Symptom:** the clock, the Manager, the noise and the rearrangement all advance while the title
  screen waits for a click. In the smoke run the HUD read **8:15 pm** at the moment the title was
  clicked, 4.9 s after navigation, and the player never sees the 8:14 pm start. On a slow load the
  night is minutes in before it starts.
- **How to reproduce:** `node scripts/qa/smoke.mjs` — *"the HUD clock reads 8:14 pm when the night
  starts (the title is clicked)"* fails with `"8:15 pm"`.

### BUG-06 — S3 — the night does not stop at 9:00 am

- **Where:** `src/core/Game.js:588` calls `endNight()` and `Game.js:669` sets `this.ended = true`,
  but `update()` (`Game.js:498-589`) never returns on `ended`.
- **Symptom:** after the ending screen appears the player can still walk, the Manager still hunts,
  and a catch calls `caught()` (`Game.js:677-686`), which draws `#caught` at `z-index: 20` over
  `#ending` at `z-index: 16` (`src/styles.css:76,81`). The clock is pinned at 9:00 am so the night
  cannot end twice, but the ending is not a terminal state.
- **Not reproducible by script** without reaching the `Game` instance; found by reading the update
  loop. See NOT CHECKED.

### BUG-07 — S4 — the objective line at 9:00 am is the wrong string

- **Where:** `src/core/Game.js:232` — `this.clock.done ? STRINGS['objective.done'] : ...`, and
  `src/ui/strings.js:81` — `'objective.done': 'Task filed - wait for the next email'`.
- **Symptom:** at the end of the night the HUD objective reads *Task filed - wait for the next
  email* instead of something about the morning. The same string is also what the task system
  returns after the fifth task is filed (`TaskSystem.js:173`), where there is no next email either.

### BUG-08 — S3 — three options in the pause menu do nothing

- **Where:** `src/ui/Settings.js:67` (`headBob`), `:101` (`holdToInteract`), `:108` (`difficulty`),
  and `:77` (`reduceFlicker`). No consumer: `grep` for each key across `src/` finds only
  `Settings.js`, `strings.js` and the markup in `index.html`. `OptionsPanel.apply()`
  (`src/ui/OptionsPanel.js:120`) writes `data-reduce-flicker` onto `<body>`, and no rule in
  `src/styles.css` reads it.
- **Symptom:** the sliders and dropdowns move, the readout changes, the value is stored in
  localStorage — and the game behaves exactly the same. A player who lowers Head bob to 0% or sets
  Hold-to-interact to Toggle is being told something happened that did not.
- **How to reproduce:** in the smoke run the panel shows `headBob=100% holdToInteract=Hold
  difficulty=Standard` with a readout for each; `grep -rn "headBob\|holdToInteract\|difficulty" src`
  finds no reader.

### BUG-09 — S3 — the quality preset cannot be changed from the menu (known nit, confirmed)

- **Where:** `src/ui/Settings.js` `SETTINGS_SPEC` has no `quality` entry, while
  `src/render/presets.js:75` and `src/render/adaptive.js:147` read `settings.get('quality')` and
  `src/core/Game.js:665` already handles the change. The comment at `src/config.js:265-268` says
  so outright.
- **Symptom:** the only ways to pick a preset are `?quality=low|medium|high` and the adaptive
  drop on a software renderer. Confirmed in the smoke run: the options list has nine entries and
  none of them is quality.

### BUG-10 — S4 — the pointer lock is never released when the pause screen opens

- **Where:** `src/ui/PauseScreen.js:142-150` (`show()`), `src/core/Game.js:63` (`hud.onPause`).
  There is no `document.exitPointerLock()` anywhere in `src/` (`grep` finds only
  `Input.js:21` reading `pointerLockElement`).
- **Symptom:** while the pointer is locked, mouse events go to the locked element (`#game`), so
  the pause screen's buttons cannot be clicked. In a real browser Esc releases the lock as the
  browser's own action, so a player is unlikely to see this; in headless Chromium the lock stayed
  on `#game` after Esc and the harness had to call `exitPointerLock()` before the Resume click
  would land. Worth one line of defence in `onPause`.

### Notes that are not bugs

- **E is bound to both interact and hide** (`src/config.js:49` and `:147` both `'KeyE'`;
  `src/core/Game.js:536-546`). Checked against every layout: no interactable is within
  `hiding.reach` (2.2 m) of a hiding spot on any floor, so the collision never bites today. The
  only cost is that the frame E goes down is not counted as a hold (`Game.js:546`), 16 ms — a tap
  still does nothing, as it should. Worth separating the keys before a layout puts a desk next to
  a hiding spot; not a defect in this build.
- **The objective/noise-bar spacing** looked overlapped in the screenshot; measured in the
  browser at 100% and at 120% HUD scale, `#objective` ends at 63 px and `#noise` starts at 71 px —
  no overlap, it is the screenshot's text rendering.
- **`Hud.showCaught()` and `Hud.hideCaught()`** (`src/ui/Hud.js:209-218`) are unused: `Game.caught()`
  writes `#caught` itself (`Game.js:682-685`). Dead code, not a defect.

## 6. The cut list

M5's check asks which cut-list items shipped and which were cut. From the code:

| # | Item | State in the tree |
|---|---|---|
| 1 | The optional noise ripple in the tutorial | present — `src/vfx/noiseRipple.js` |
| 2 | The dust motes and the light shafts | present — `src/vfx/dustMotes.js`, `src/vfx/lightShaft.js` |
| 3 | The three quality presets, leaving only Medium | all three present — `src/render/presets.js`, `CONFIG.render.quality: 'medium'` |
| 4 | The rearrangement rule, leaving the building static | present — `src/world/Rearrange.js`, `RearrangeGuard.js`, wired at `Game.js:403-441` |
| 5 | The second phone on floor 3 | present — Finance dresses `{ type: 'phone', count: 2 }`, `src/world/World.js:120` |
| 6 | The spare key and the locked door it opens | **not found** — no spare-key item and no locked door in `src/`; the lift is gated by the keycard only |
| 7 | The torch, leaving the lamps as the only light | present — `src/player/Torch.js` |

So nothing was cut and item 6 is either cut or never built; only the owner can say which (OPEN).

## 7. What was not checked

- **The live URL on `main`** (`https://prathameshkulkarni2k4.github.io/overtime/`) — not reachable
  from this sandbox, so the "the live URL shows M5" half of the milestone check is unverified. The
  owner can check by loading it and reading the HUD stamp: it must say `v0.5.1` and a build time.
- **60 fps at 1080p on integrated graphics** — this browser is SwiftShader software rasterisation
  and measured **1.0 fps** at 1280x720. The number is quoted because the checklist asks for it, not
  because it measures the target. Needs a real GPU.
- **A hand-played night** — nothing here walks the Manager's chase, the hiding loop, a catch in a
  browser, the ending screen on screen, or a full 8:14 pm to 9:00 am run. The ending screens were
  driven through `Hud.showEnding()` in a Node harness, not rendered; the caught screen and the
  Manager were read, not played. The owner can check by playing one night through.
- **The caught screen in a browser** — `#caught` is drawn by `Game.caught()`; the smoke run cannot
  provoke a catch without playing.
- **Audio** — headless Chromium has no audio device; no cue, mix or subtitle from a real sound
  event was heard. The subtitle line was checked as "no subtitle at the 3 s mark".
- **The look against the book's plates** — the book (`docs/book/`, `docs/overtime-game-design-bible.pdf`)
  is not in this repository, so palette, materials, the ceiling tile's busyness and the grain in
  dark corners were not compared to anything. Two of the owner's known nits were checked as code:
  fog density is now **0.035** (`src/config.js:288`), the bottom of the book's 0.035-0.070 range, so
  that nit is resolved; the quality-preset nit is BUG-09.
- **The book's chapter 36 itself** — not in the repository; the six regression items were taken
  from the QA brief. If the book lists more, they were not checked.
- **The rearrangement and the Manager in a live session** — checked as pure logic (R4), not while
  the player walks.
- **Floors 3, 4 and 5 in play** — unreachable because of BUG-01; only their layouts, registry
  entries and rearrange behaviour were checked.

## 8. Verdict

**NO-GO for the M5 release.**

M5's check is: *the night runs from 8:14 pm to 9:00 am and ends at either the morning or the
caught screen; the regression list is green; every cut-list item is shipped or cut; the live URL
on `main` shows M5.*

- The suite is green (379/379) and the build is clean and well inside budget.
- The browser smoke run is clean: 0 console errors, HUD correct, Tab/Esc/options/resume work, the
  scene draws, the screenshot is attached.
- **The night cannot end at the morning** (BUG-01: one task of five can be filed, so `endNight()`
  can only pick `left`), and floors 4 and 5 cannot be reached.
- **The regression list is not green** — 2 of the 6 items are red (BUG-03, BUG-04).
- BUG-02 also explains the owner's outstanding "lamp blows out the wall" nit.

Fix BUG-01 first (one line, `Game.js:342`), then the noise field's lifetime (BUG-03/BUG-04), then
re-run `npm test`, `node scripts/qa/logic.mjs`, `node scripts/qa/regressions.mjs` and
`node scripts/qa/smoke.mjs`. The suite does not catch BUG-01 — it is a wiring bug between
`Game.floorInteractables()` and `TaskSystem`, and no test drives the two together. A test beside
each of these bugs belongs in `tests/`, which is not mine to edit.

---

## Report block

```
DONE
  The suite, run on the delivered tree — 20 files, 379 tests, all passing, 6.77 s. Check: `npm test`.
  The production build — 83 modules, 360 ms, 186.3 kB gzipped in total, under the 1.5 MB budget. Check: `npm run build`.
  The browser smoke test — scripts/qa/smoke.mjs: loads /overtime/, clicks the title, reads the HUD, Tab, Esc, one option, resume, fps, screenshot. Check: 23 passed, 1 failed, console 0 errors; docs/qa/m5-smoke.png.
  The logic walk — scripts/qa/logic.mjs: the five floors, the lift state machine, the task chain, the two ending screens. Check: 73 passed, 3 failed.
  The regression list — scripts/qa/regressions.mjs: R1 and R2 and R4 and R5 green, R3 and R6 red. Check: 34 passed, 3 failed.
  This report — docs/qa/m5-report.md, with docs/qa/regressions.md and the three output files.

CHANGED
  scripts/qa/ (new) — serve.mjs (static server at the /overtime/ base), smoke.mjs (headless Chromium smoke), logic.mjs (floors, lift, tasks, endings), regressions.mjs (the six items), dom-stub.mjs (the DOM the HUD layer needs in node).
  docs/qa/ (new) — m5-report.md, regressions.md, m5-smoke.png, m5-smoke-output.txt, m5-logic-output.txt, m5-regressions-output.txt.
  No file in src/**, tests/** or package.json was touched.

CHECKED
  npm test — 379/379 passing, 20 files, 6.77 s
  npm run build — ok, 83 modules, 360 ms, 186.3 kB gzipped
  Browser, headless Chromium 158 (SwiftShader), 1280x720, http://127.0.0.1:39303/overtime/ — title click, HUD (8:15 pm, KEYCARD 1, Objective: Reach the printer room, v0.5.1 · built 2026-12-31 18:34 UTC, patrol), Tab email panel, Esc pause screen, 8 control rows, 9 options with readouts, HUD scale 100% -> 120%, resume, console 0 errors
  Screenshot docs/qa/m5-smoke.png — mean luminance 76.1/255, tiled ceiling, plastered walls, carpet
  Frame rate during the smoke run — 1.0 fps (software rasteriser, not a measure of the 60 fps target)
  Logic walk — 73 passed, 3 failed (the task chain)
  Regression list — 34 passed, 3 failed (R3 noise across floors, R6 the caught respawn)
  Fog density — 0.035 (src/config.js:288), inside the book's 0.035-0.070: the owner's nit is resolved

NOT CHECKED
  The live URL on main — not reachable from this sandbox; the owner can load it and read the HUD stamp for v0.5.1.
  60 fps at 1080p on integrated graphics — SwiftShader here gives 1.0 fps; needs a real GPU.
  A hand-played night: the Manager's chase, a catch on screen, the ending on screen, a full 8:14 pm to 9:00 am run.
  Audio — headless Chromium has no audio device; no cue or subtitle from a real sound event.
  The look against the book's plates — the book is not in this repository.
  The book's chapter 36 itself — not in this repository; the six items came from the brief.
  Floors 3, 4 and 5 in play — unreachable until BUG-01 is fixed.

OPEN
  Cut-list item 6 (the spare key and the locked door) is not in the code: was it cut, or never built? Default: record it as cut in the charter.
  Should the night stop dead at 9:00 am (BUG-06), or is walking around behind the ending intended? Default: stop the update loop on `ended`.
  Should the night start when the title is clicked rather than at page load (BUG-05)? Default: start it on the click.
  Head bob, hold-to-interact and difficulty are in the menu with no effect (BUG-08): wire them, or take them out of the menu for M5? Default: take them out and note them for M6.

NEXT
  Fix BUG-01 (Game.js:342), then the noise field's lifetime (BUG-03/BUG-04), and re-run the four commands above before the M5 deploy.
```
