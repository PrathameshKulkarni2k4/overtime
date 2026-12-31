# Overtime — the regression list

Every bug that shipped gets a line here and a check beside it. The check is the thing that fails
while the bug is still there; it lives in `scripts/qa/` because `tests/**` is not the QA role's
file this milestone.

The list is the book's chapter 36, which is not in this repository (`docs/` here holds only
`art/`), plus the bugs this QA pass found. The book's own wording for each item is quoted where
the brief gave it.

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
| R3 | **Noise across floors** — a noise made on one floor must not be heard on another | **RED** | `scripts/qa/regressions.mjs` → *a sprint on floor 1 is NOT heard by the Manager on floor 3* fails. See BUG-04. |
| R4 | **The rearrangement route validation** — a wall never lands on a cell the game needs, and never cuts the route | **green** | `scripts/qa/regressions.mjs` → *a swap that walls the only route to the objective is refused*, *the 1.6x ceiling*, and 12 swaps per floor over 600 s on floors 2-5 with no protected cell covered, the lift-to-task route intact and the patrol loop walkable. |
| R5 | **The lift pressed twice** — the second press while the car is travelling does nothing and makes no noise | **green** | `scripts/qa/regressions.mjs` → *only the first of five presses in a row is accepted*, *the ignored presses make no noise*, *the car arrives once and dings once*. |
| R6 | **The caught respawn clearing the noise field** — a catch must wipe the noise the player made | **RED** | `scripts/qa/regressions.mjs` → *Game.recoverFromCaught() clears the noise field* and *the noise field is cleared by the time the player wakes at the lift* both fail. See BUG-03. |

## Found by this QA pass, not in the brief

| # | Bug | Severity | The check beside it |
|---|---|---|---|
| BUG-01 | The task chain stops after the first task — floor 2's object is given the id `printer` (`src/core/Game.js:342`) | **S1** | `scripts/qa/logic.mjs` → *floor 2: the object the game offers (id 'printer') works task 'file'* and *every floor offers the task object the task system is waiting for*. |
| BUG-02 | Two of floor 1's three lamps stand inside wall cells (`src/world/World.js:23-24`) — the "lamp blows out the wall" nit | S2 | `scripts/qa/logic.mjs` → *floor 1: lift, spawn, task, hides and lamps all stand on floor cells* fails with `lamp 1, lamp 2`. |
| BUG-03 | The caught respawn does not clear the noise field (`src/core/Game.js:689-695`; `NoiseField` has no `clear()`) | S2 | R6, above. |
| BUG-04 | Noise leaks across floors (`src/player/NoiseField.js`, `src/entities/Manager.js:196,204`, `src/core/Game.js:286-287`) | S2 | R3, above. |
| BUG-05 | The night runs behind the title overlay — the clock read 8:15 pm at the moment the title was clicked (`src/core/Game.js:498-499`) | S3 | `scripts/qa/smoke.mjs` → *the HUD clock reads 8:14 pm when the night starts (the title is clicked)*. |
| BUG-06 | The night does not stop at 9:00 am; a catch can draw `#caught` over `#ending` (`src/core/Game.js:588`, no `ended` guard in `update()`) | S3 | No script reaches the `Game` instance; found by reading the update loop. A test beside it belongs in `tests/`. |
| BUG-07 | The objective line at 9:00 am reads *Task filed - wait for the next email* (`src/core/Game.js:232`, `src/ui/strings.js:81`) | S4 | `scripts/qa/logic.mjs` notes the string; a string-table test in `tests/ui-strings.test.js` would be the right home. |
| BUG-08 | `headBob`, `holdToInteract` and `difficulty` are in the pause menu and read by nothing; `reduceFlicker` only sets an unread `data-` attribute (`src/ui/Settings.js:67,101,108,77`; `src/ui/OptionsPanel.js:120`) | S3 | `grep -rn "headBob\|holdToInteract\|difficulty" src` finds no reader; the smoke run shows all three with readouts. |
| BUG-09 | The quality preset cannot be changed from the menu — `SETTINGS_SPEC` has no `quality` key (`src/ui/Settings.js`, `src/render/presets.js:75`, `src/core/Game.js:665`) | S3 | The smoke run lists the nine options and none is quality. |
| BUG-10 | The pointer lock is never released when the pause screen opens (`src/ui/PauseScreen.js:142-150`, `src/core/Game.js:63`) | S4 | The smoke run records the lock still on `#game` after Esc. |

Full detail, symptoms, reproductions and the verdict are in [m5-report.md](m5-report.md).

## Closed

- **Fog density** — was 0.030 against the book's 0.035-0.070; now **0.035** (`src/config.js:288`),
  the bottom of the range. Checked by reading the number; no runtime check needed.

## Not covered

The book's chapter 36 could not be read from this repository. If it lists items beyond the six
above, they were not checked. The `tests/**` suite has no test beside BUG-01, BUG-05, BUG-06 or
BUG-08 — that gap is the reason BUG-01 reached M5.
