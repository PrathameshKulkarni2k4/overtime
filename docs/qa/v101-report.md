# Overtime v1.0.1 — QA re-run report

**Date:** 1 January 2027
**Build under test:** `overtime-src.zip` at v1.0.0 + the v1.0.1 work that has landed: **prop collision**
(furniture now blocks its floor cell, `src/world/Collision.js`, `src/world/World.js`) and the
**redesigned touch button cluster** (five round buttons in an arc around a 96 px INTERACT button,
`index.html`, `src/styles.css`).
**Role:** QA engineer. Files written: `docs/qa/**`, `scripts/qa/**`. Nothing under `src/**`,
`tests/**` or `package.json` was touched.

**Environment:** Debian 12 sandbox, Node 20.20.2, 1.6 GB memory limit, no GPU (SwiftShader).
`npm install` → 47 packages, 0 vulnerabilities. `npm run build` → OK, 88 modules,
`dist/assets/index-D2IUeqs2.js` 750.67 kB (196.22 kB gzip), `index-B52FGOAo.css` 10.78 kB.

---

## 1. The numbers

| | v1.0 (baseline, from `docs/release-notes.md`) | v1.0.1 (this run) |
|---|---|---|
| Test files | 20 | **37** |
| Tests | 379 | **680** |
| Passed | 379 | **680** |
| Failed | 0 | **0** |

**680 tests in 37 files, 680 passed, 0 failed, 0 skipped.**

### How the suite was run, and one thing that did not work

The brief asks for `npx vitest run --no-file-parallelism`. That exact command **cannot complete in
this sandbox**: the single process dies with a V8 heap OOM after 25 of the 37 files
(`FATAL ERROR: NewSpace::EnsureCurrentCapacity Allocation failed`, heap at ~38 MB — the sandbox
caps virtual memory at 1.5 GB, `ulimit -v 1536000`). Re-running with `--max-old-space-size=1200`
and with `--pool=forks` crashed in the same place, so it is the environment, not a test.

So the suite was run with **the same runner and the same flags, split into seven batches of test
files** (`npx vitest run --no-file-parallelism <six files>`), and the totals summed. Every one of
the 37 files ran, every one passed, and the batch totals add up to 680. The per-batch output is in
[`v101-suite-output.txt`](v101-suite-output.txt).

| Batch | Files | Tests | Result |
|---|---|---|---|
| 1 | audio, bench, clock, collision, difficulty, dressing | 93 | 93 passed |
| 2 | escalation, floors, fog-config, footsteps, hiding, hold-toggle | 60 | 60 passed |
| 3 | lamps, lift, loop, m6-textures, manager, materials | 108 | 108 passed |
| 4 | mouse-look, noise-floor, noise, **prop-collision**, props, qa-bugs | 49 | 49 passed |
| 5 | rearrange-live, rearrange, render, task-origins, tasks, torch | 107 | 107 passed |
| 6 | touch, ui-a11y-contrast, ui-a11y-focus, ui-a11y-settings, ui-options, ui-strings | 227 | 227 passed |
| 7 | vfx | 36 | 36 passed |
| **Total** | **37** | **680** | **680 passed** |

The two new-work test files pass in full: `tests/prop-collision.test.js` (4 tests) and
`tests/touch.test.js` (inside batch 6).

---

## 2. `scripts/qa/playthrough.mjs` — 20 checks, 20 pass

Run: `NODE_PATH=/scratch/node_modules node scripts/qa/playthrough.mjs` (from the repo root, after
`npm run build`). Output: [`v101-playthrough-output.txt`](v101-playthrough-output.txt).
Screenshot: `docs/qa/playthrough-ending.png`. **PLAYTHROUGH OK, exit 0.**

| # | Check | Result |
|---|---|---|
| 1 | the night starts | ok |
| 2 | floor 1: the task is printer | ok (`printer`) |
| 3 | floor 1: the hold completes the task | ok |
| 4 | task 1 files at the terminal | ok |
| 5 | floor 2: the task is file | ok (`file`) |
| 6 | floor 2: the hold completes the task | ok |
| 7 | task 2 files at the terminal | ok |
| 8 | floor 3: the task is stamp | ok (`stamp`) |
| 9 | floor 3: the hold completes the task | ok |
| 10 | task 3 files at the terminal | ok |
| 11 | floor 4: the task is server | ok (`server`) |
| 12 | floor 4: the hold completes the task | ok |
| 13 | task 4 files at the terminal | ok |
| 14 | floor 5: the task is signature | ok (`signature`) |
| 15 | floor 5: the hold completes the task | ok |
| 16 | task 5 files at the terminal | ok |
| 17 | all five tasks are filed | ok (`5 filed`) |
| 18 | the night ends at 9:00 am | ok |
| 19 | Ending A is shown | ok |
| 20 | no console errors | ok (0 errors) |

**No change to this script.** It passes because it teleports the player onto each task object
(`g.player.placeAt(...)`) instead of walking — which is exactly why it does not see the bug in
section 4. That limitation is stated in the script's own header and is worth remembering: this
script proves the *task chain*, not that the player can move.

---

## 3. `scripts/qa/mobile.mjs` — 14 checks, 12 pass, 2 fail

Run: `NODE_PATH=/scratch/node_modules node scripts/qa/mobile.mjs`, emulated iPhone (390×844,
`isMobile`, `hasTouch`, DPR 3, iOS 18 UA) against the built `dist/`.
Output: [`v101-mobile-output.txt`](v101-mobile-output.txt).
Screenshot: `docs/qa/mobile-emulated.png`. **MOBILE FAILED (2), exit 1.**

| # | Check | Result |
|---|---|---|
| 1 | the touch layer is shown on a coarse pointer | ok (`body[data-touch]=on`) |
| 2 | Input knows it is a touch device | ok |
| 3 | the portrait hint has text | ok (`Turn your phone sideways`) |
| 4 | a tap starts the night | ok |
| 5 | **the stick shows and moves the player** | **FAIL** — `{"moved":false,"stickShown":true}` |
| 6 | the look drag turns the view | ok (yaw −0.264) |
| 7 | the torch button turns the torch on | ok |
| 8 | the crouch button crouches | ok |
| 9 | the email button opens the email panel | ok |
| 10 | the pause button opens the pause card | ok |
| 11 | *the interact button holds E and lets go* — **added this run** | ok (`held:true, painted:true, after:false`) |
| 12 | *all five buttons sit inside the viewport* — **added this run** | ok |
| 13 | *no two touch buttons overlap* — **added this run** | **FAIL** — `touch-email/touch-pause overlap 48x4 px` |
| 14 | no console errors | ok (0 errors) |

The script prints **14 check lines — 12 ok, 2 FAIL**. The 11 checks that shipped are rows 1–10
and 14 (10 pass, 1 fail); the three rows in italics are the ones I added (2 pass, 1 fail).

### Why check 5 fails — it is the game, not the script

**The button markup and styles did not break this check.** All five ids still exist
(`touch-torch`, `touch-crouch`, `touch-email`, `touch-pause`, `touch-interact`), the touch layer
still shows, the stick still appears on screen, and the stick still produces a real move axis —
measured `{forward: 0.8036, strafe: 0}` held for the whole 1.2 s of the drag. The player just does
not move. That is the prop-collision change, and it is a **blocking regression**: see QA-101-01.

So **no check was weakened, relaxed or removed** to make this pass. The check is right and it is
doing its job.

### What I changed in `scripts/qa/mobile.mjs`

I added three checks that cover the redesigned cluster, and changed nothing else. Every existing
line of every existing check is byte-for-byte as it shipped.

1. **the interact button holds E and lets go** — the big INTERACT button is new in this build and
   no script touched it. It presses `pointerdown` on `#touch-interact`, and asserts
   `input.down('KeyE')` is false before, true while held, that the button paints itself
   (`is-down` class and `aria-pressed="true"`), and false again after `pointerup`. **Passes.**
2. **all five buttons sit inside the viewport** — measures the five `getBoundingClientRect()`s and
   fails if any is off-screen. **Passes.**
3. **no two touch buttons overlap** — fails if any two of the five bounding boxes intersect by any
   amount. **Fails**, on a real overlap in the new arc: see QA-101-02.

Checks 1–10 and 14 (the ones that shipped) are unmodified and report 10 pass / 1 fail, exactly as
before my edit.

---

## 4. Regressions from v1.0.0

### QA-101-01 — the player starts the night standing inside a desk and cannot move at all — **S1, blocker**

**Introduced by:** v1.0.1 prop collision.
**Symptom:** on floor 1, at the moment the night starts, every direction of movement is refused.
Walk, crouch-walk, sprint and the touch stick all do nothing. The player is frozen at (3, 3).

**Root cause.** Three things line up:

- Floor 1 is the only floor with `spawn: null` (`FLOOR_1_META` in `src/world/World.js:21`) — the
  other four declare a spawn cell. So `Game.loadFloor()` falls through to
  `findSpawn(entry.map, CONFIG.cell)` (`src/core/Game.js:405`), which returns the **first `'.'`
  cell in scan order** — cell (1, 1) → world (3, 3). That is where the player stands when the
  title is tapped; `startNight()` does not move them.
- `World.reservedCells()` (`src/world/World.js:604-616`) keeps props off the lift, the task, the
  hides, the lamps, the patrol waypoints, the doorways and **`this.entry?.spawn`** — which is
  `null` on floor 1. The cell `findSpawn` picked is never reserved.
- v1.0.1 now adds every floor-standing solid prop's cell to `this.blocked`
  (`src/world/World.js:858-865`). Cell (1, 1) carries a `desk` and an `officeChair` (both
  `y: 0`, neither trim), so `blocked` contains `"1,1"`.
- `collides()` then tests the cells the player's 0.3 m radius overlaps *at the current position*,
  which is (1, 1) — blocked. `moveWithCollision()` refuses the x step and the z step every frame.

**Evidence measured on the built game:**

- `blocked` on floor 1 has 17 cells and includes `"1,1"`; `reservedCells()` does not.
- Player position at the start of the night: `{x: 3, z: 3}` — cell (1, 1).
- Hold `W` for 1.2 s on desktop: position stays `{x: 3, z: 3}` (moved 0).
- The same stick drag, after `player.placeAt(23, 15)` (the lift cell, reserved): moves 0.96 m.
  So the stick, the touch layer and the movement code are all fine — only the start cell is bad.
- The Manager is unaffected (walked 0.75 m in 1.5 s), so the night is not frozen, just the player.
- `tests/prop-collision.test.js` passes: it tests the collision function and the reserved-cell
  rule against floors that declare a spawn. It does not test the floor-1 `findSpawn` path.

**Reproduction:** build, open the game, click the title, press W. You do not move.

**Suggested fix (not mine to make — `src/**`):** pick whichever the owner prefers —
(a) give `FLOOR_1_META` a `spawn` cell (the other four floors have one), or
(b) reserve the cell `findSpawn` returns, or
(c) make `findSpawn` skip blocked cells. (a) is one line and matches floors 2–5; (c) fixes the
class of bug. A test beside it belongs in `tests/prop-collision.test.js` or `tests/collision.test.js`.

**Why the suite and the playthrough missed it:** the unit tests never place a player on floor 1
through the `findSpawn` path and then try to move; the playthrough teleports. The emulated-phone
script is the only check that walks the player from the real start position — which is why the
failure shows up there and nowhere else.

### QA-101-02 — two of the new touch buttons overlap — **S4**

**Introduced by:** the redesigned button cluster.
**Symptom:** on a 390×844 phone, `#touch-email` and `#touch-pause` intersect: bounding boxes
overlap **48 × 4 px** (`pause` 180,614–244,678; `email` 196,674–260,738). The buttons are circles
(border-radius 50%), so the painted overlap is the arc where the two circles meet — centres are
62.1 px apart with a 32 px radius each, so about 2 px of each disc is covered by the other.

**Cause:** `#touch .touch-btn` sets `width: 64px; height: 64px` (`src/styles.css:158`). That
selector is one id plus one class and out-ranks the plain-id rules that try to make the two small
buttons smaller — `#touch-email` and `#touch-pause` ask for `min-width/min-height/width/height:
48px` (`src/styles.css:165-166`) and lose. Both render at 64 px, and the 20 px / 60 px offsets that
were laid out for 48 px discs then collide. `elementFromPoint` at each button's centre still
returns the right element, so a careful tap works — a thumb aimed at the bottom edge of PAUSE can
land on EMAIL.

**Severity S4** (cosmetic/touch-target, no lost function). Fix: raise the two small buttons'
specificity (e.g. `#touch #touch-email`) or space the arc for 64 px discs.

---

## 5. What was NOT checked

- **A real phone.** Everything touch-related is an emulated iPhone in headless Chromium: no touch
  digitiser, no iOS Safari, no notch inset, no phone GPU. ROADMAP v1.0.1 item 5 is still open.
- **A hand-played night.** The playthrough teleports between task objects and holds the Manager
  off with `manager.startGrace(1e6)`. Nobody has walked a night end to end — and given QA-101-01,
  nobody can, until it is fixed.
- **The other QA scripts** (`scripts/qa/logic.mjs`, `regressions.mjs`, `smoke.mjs`) were not re-run
  this pass; the brief named the playthrough and the phone check only. The open bugs in
  `docs/qa/regressions.md` (BUG-01 to BUG-10, R3, R6) are therefore carried forward unchanged and
  unverified against this build.
- **Frame rate.** No fps number was taken. There is no GPU here; every number is SwiftShader.
  ROADMAP v1.0.1 item 3 (`?bench=10` on a real laptop) is still open.
- **The Manager's patrol routes against the new `blocked` set** beyond the unit tests that pass —
  i.e. no long soak of floors 2–5 with the rearrangement swapping walls while props block cells.
- **Desktop mouse-look / pointer-lock** against the built game (covered by
  `tests/mouse-look.test.js`, which passes, but not by a browser check).

## 6. Verdict

**Not ready to ship.**

The suite is green and bigger than v1.0 — 680 tests in 37 files, all passing, and the prop
collision and touch-cluster tests pass with the rest. The scripted playthrough still reaches
Ending A cleanly, 20 of 20. The touch layer itself survives the redesign: the layer shows, the tap
starts the night, the stick produces a correct move axis, the look drag turns the view, all five
buttons do what they say (including the new INTERACT hold), and the console stays empty.

But the prop-collision change has made **floor 1 unplayable from the first frame**: the player
spawns inside a desk and cannot move in any direction, on desktop and on a phone alike. That is a
release blocker (QA-101-01) and it is invisible to the unit suite and to the playthrough script —
the emulated-phone check is the one check that catches it. Fix that, plus the 2 px button overlap
(QA-101-02), and this build is a pass.

---

### DONE / CHANGED / CHECKED / NOT CHECKED / OPEN / NEXT

**DONE** — built the current tree, ran the suite (680/680) and both QA scripts, wrote this report.

**CHANGED** — `scripts/qa/mobile.mjs`: added three checks for the redesigned cluster (interact
holds E; five buttons inside the viewport; no two buttons overlap). No existing check altered or
weakened. `docs/qa/v101-report.md`, `v101-suite-output.txt`, `v101-playthrough-output.txt`,
`v101-mobile-output.txt`, refreshed `playthrough-ending.png` and `mobile-emulated.png`.

**CHECKED** — 680 tests in 37 files, 0 failures (7 batches, see section 1); playthrough 20/20;
emulated phone 14 checks, 12 pass / 2 fail; console error count 0 in both browser runs.

**NOT CHECKED** — a real phone, a hand-played night, `logic.mjs` / `regressions.mjs` / `smoke.mjs`,
fps, a long soak of the rearranging floors.

**OPEN** — QA-101-01 (S1 blocker, floor 1 spawn inside a prop cell); QA-101-02 (S4, touch-email
and touch-pause overlap 48×4 px); the ten carried-forward bugs in `docs/qa/regressions.md`; the
single-command suite run, which OOMs in this sandbox.

**NEXT** — gameplay-engineer / tech-lead to fix QA-101-01 in `src/world/World.js` (give floor 1 a
`spawn`, or reserve the `findSpawn` cell, or make `findSpawn` skip blocked cells) and add a test
beside it; ui-engineer to fix the button specificity in `src/styles.css`; then re-run this exact
pass — the two failing checks are the acceptance test.
