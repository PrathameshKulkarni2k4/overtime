# Overtime — the regression list

Every bug that shipped gets a line here and a check beside it. The check is the thing that fails
while the bug is still there; it lives in `scripts/qa/` because `tests/**` is not the QA role's
file this milestone.

The list is the book's chapter 36, which is not in this repository (`docs/` here holds only
`art/`), plus the bugs this QA pass found. The book's own wording for each item is quoted where
the brief gave it.

**State at Q1 (this revision): the list runs green — `40 passed, 0 failed, 3 noted`, exit 0**
(`docs/qa/q1-regressions-output.txt`). R3 and R6 turned green at Q1 by rewriting six checks that
were written the wrong way up, not by fixing a bug: see [q1-report.md](q1-report.md).

Run all three:

```
node scripts/qa/regressions.mjs
node scripts/qa/logic.mjs
NODE_PATH=/usr/lib/node_modules node scripts/qa/smoke.mjs
```

---

## The six from the brief

| # | Item | State | The check beside it |
|---|---|---|---|
| R1 | **The diagonal wall corner** — the player must not squeeze between two walls that touch corner to corner | **green** | `scripts/qa/regressions.mjs` → *the player cannot squeeze through the diagonal gap*: 240 frames of a diagonal push at a corner fixture stop at (8.35, 5.70), never inside the far cell. |
| R2 | **The clock while the tab is hidden** — a hidden tab must not jump the night forward | **green** | `scripts/qa/regressions.mjs` → *a 300 s hidden-tab gap does not jump the clock*: the real `Loop` driven through a 300 s gap advanced the clock 0.0467 game minutes; unclamped it would be 120. |
| R3 | **Noise across floors** — a noise made on one floor must not be heard on another | **green** | `scripts/qa/regressions.mjs` → *a sprint on floor 1 is NOT heard by the Manager on floor 3* (and its partner *the same sprint made on floor 3 IS heard there*), *the Manager on floor 3 stays on patrol through the floor-1 sprint*, *loadFloor() moves the noise floor to the new floor and does not clear the field*. Fixed by BUG-04; the three R3 checks were rewritten at Q1 because they asserted the bug was still present. |
| R4 | **The rearrangement route validation** — a wall never lands on a cell the game needs, and never cuts the route | **green** | `scripts/qa/regressions.mjs` → *a swap that walls the only route to the objective is refused*, *the 1.6x ceiling*, and 12 swaps per floor over 600 s on floors 2-5 with no protected cell covered, the lift-to-task route intact and the patrol loop walkable. |
| R5 | **The lift pressed twice** — the second press while the car is travelling does nothing and makes no noise | **green** | `scripts/qa/regressions.mjs` → *only the first of five presses in a row is accepted*, *the ignored presses make no noise*, *the car arrives once and dings once*. |
| R6 | **The caught respawn clearing the noise field** — a catch must wipe the noise the player made | **green** | `scripts/qa/regressions.mjs` → *NoiseField offers a clear()*, *Game.recoverFromCaught() calls this.noise.clear()*, *the noise field is cleared by the time the player wakes at the lift* (12 m at the catch, 12 m at the respawn before the clear, 0 m after it). Fixed by BUG-03; the two R6 checks were rewritten at Q1 because they asserted the bug was still present. |

## Found by this QA pass, not in the brief

| # | Bug | Severity | The check beside it |
|---|---|---|---|
| BUG-01 | The task chain stops after the first task — floor 2's object is given the id `printer` (`src/core/Game.js:342`) | **S1** | `scripts/qa/logic.mjs` → *floor 2: the object the game offers (id 'printer') works task 'file'* and *every floor offers the task object the task system is waiting for*. |
| BUG-02 | Two of floor 1's three lamps stand inside wall cells (`src/world/World.js:23-24`) — the "lamp blows out the wall" nit | S2 | `scripts/qa/logic.mjs` → *floor 1: lift, spawn, task, hides and lamps all stand on floor cells* fails with `lamp 1, lamp 2`. |
| BUG-03 | The caught respawn does not clear the noise field (`src/core/Game.js`; `NoiseField` had no `clear()`) | S2 | **Closed** — `NoiseField.clear()` exists and `Game.recoverFromCaught()` calls it; R6, above, and `tests/noise-floor.test.js` → *NoiseField.clear (BUG-03)*. |
| BUG-04 | Noise leaks across floors (`src/player/NoiseField.js`, `src/entities/Manager.js`, `src/core/Game.js`) | S2 | **Closed** — one field per floor id, `Manager` hears his own floor only; R3, above, and `tests/noise-floor.test.js` → *NoiseField: one field per floor (BUG-04)*. |
| BUG-05 | The night runs behind the title overlay — the clock read 8:15 pm at the moment the title was clicked (`src/core/Game.js:498-499`) | S3 | `scripts/qa/smoke.mjs` → *the HUD clock reads 8:14 pm when the night starts (the title is clicked)*. |
| BUG-06 | The night does not stop at 9:00 am; a catch can draw `#caught` over `#ending` (`src/core/Game.js:588`, no `ended` guard in `update()`) | S3 | No script reaches the `Game` instance; found by reading the update loop. A test beside it belongs in `tests/`. |
| BUG-07 | The objective line at 9:00 am reads *Task filed - wait for the next email* (`src/core/Game.js:232`, `src/ui/strings.js:81`) | S4 | `scripts/qa/logic.mjs` notes the string; a string-table test in `tests/ui-strings.test.js` would be the right home. |
| BUG-08 | `headBob`, `holdToInteract` and `difficulty` are in the pause menu and read by nothing; `reduceFlicker` only sets an unread `data-` attribute (`src/ui/Settings.js:67,101,108,77`; `src/ui/OptionsPanel.js:120`) | S3 | `grep -rn "headBob\|holdToInteract\|difficulty" src` finds no reader; the smoke run shows all three with readouts. |
| BUG-09 | The quality preset cannot be changed from the menu — `SETTINGS_SPEC` has no `quality` key (`src/ui/Settings.js`, `src/render/presets.js:75`, `src/core/Game.js:665`) | S3 | The smoke run lists the nine options and none is quality. |
| BUG-10 | The pointer lock is never released when the pause screen opens (`src/ui/PauseScreen.js:142-150`, `src/core/Game.js:63`) | S4 | The smoke run records the lock still on `#game` after Esc. |

Full detail, symptoms, reproductions and the verdict are in [m5-report.md](m5-report.md).

## Closed

- **BUG-03 and BUG-04** — the respawn now clears the field and the field is one circle per
  floor. Their two regression items, R3 and R6, are green at Q1.
- **Fog density** — was 0.030 against the book's 0.035-0.070; now **0.035** (`src/config.js:288`),
  the bottom of the range. Checked by reading the number; no runtime check needed.

## Not covered

The book's chapter 36 could not be read from this repository. If it lists items beyond the six
above, they were not checked. The `tests/**` suite has no test beside BUG-01, BUG-05, BUG-06 or
BUG-08 — that gap is the reason BUG-01 reached M5.
