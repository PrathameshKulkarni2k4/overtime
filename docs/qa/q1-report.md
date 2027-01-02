# Q1 — fix the `regressions.mjs` failures

*Queue item Q1 (`docs/plan-queue.md`). Owner: QA Engineer. Files touched: `scripts/qa/regressions.mjs`,
`tests/qa-regressions.test.js` (new), `docs/qa/*`. `src/` was not touched.*

---

## What was red

`node scripts/qa/regressions.mjs` on the untouched tree: **31 passed, 6 failed, 3 noted, exit 1**.

The brief said five failures in R6. There were **six**, and only two of them were in the R6 group:
three in R3, one in R5, two in R6. All six were red for the same reason — the checks were written
the wrong way up — and **none of them was a live bug in the shipped code**. BUG-03
(`NoiseField.clear()`) and BUG-04 (noise across floors) have since been fixed in
`src/player/NoiseField.js`, `src/entities/Manager.js` and `src/core/Game.js`; the checks were still
asserting the bug was *present*, so they passed while the bug was in and fail now the fix has
landed. `src/player/NoiseField.js` was read line by line and **not changed**: `clear()` is correct
(it empties every floor with no argument, one floor with a floor id, is safe on a fresh field, and
`level`, `origin` and `heardAt` all read 0/false afterwards).

| # | Group | The check, as it was | Why it was red | What I did |
|---|---|---|---|---|
| 1 | R3 | *NoiseField has no floor tag and no clear() (it is one field for the whole building)* — `!/floor/i.test(src) && !/\bclear\b|\breset\b/.test(src)` | Inverted: it asserted BUG-04/BUG-03 were still there. `NoiseField.js` now has `setFloor`, `levelOn`, `originOn`, `clear`. | Rewritten the right way up: *NoiseField keeps one field per floor (a floor tag and clear())*. |
| 2 | R3 | *loadFloor() does not clear the noise field* — `!/this\.noise/.test(loadFloor)` | Too broad. `loadFloor()` now calls `this.noise.setFloor(floorNumber)` — it names the floor, it does not clear anything. | Narrowed: asserts `this.noise.setFloor(floorNumber)` is there and that no `this.noise.clear/reset(` and no `this.noise.fields` touch is. |
| 3 | R3 | *a sprint on floor 1 is NOT heard by the Manager on floor 3* — heard 12 m at (23, 15) | The check's own setup was stale, not the code: it emitted without a floor (→ the default floor 0) and built the `Manager` without his floor (→ he reads floor 0 too), so the same floor heard its own noise. The real game passes both. | Setup now mirrors the game: `noise.setFloor(1)` before the emit and `new Manager(scene, waypoints, map, 3)`, and `heardAt(..., manager.floor)`. Added two partners so the check cannot pass by a deaf Manager: *the Manager on floor 3 stays on patrol through the floor-1 sprint* (30 real `update()` frames) and *the same sprint made on floor 3 IS heard there*. |
| 4 | R5 | *a press after arrival is refused by the keycard, not by the state* | Stale rule: it pinned the pre-v1.1 lift that only ever went up — the "holding E does nothing" bug. v1.1 made a press with the doors open ride to the next floor the keycard opens. `press(2, 1)` now returns `accepted: true, destination: 1`. | Replaced with *a press after arrival is accepted and rides to the next floor the keycard opens* (`destination === 1`), and kept the half that is still true as its own check: *a press on a floor the keycard does not open is refused by the keycard, not by the state* (`press(5, 1)` → `refused: true, reason: 'keycard'`). |
| 5 | R6 | *NoiseField offers no way to clear the field* — `!/clear|reset/.test(src)` | Inverted: asserted BUG-03 was still there. `clear()` exists. | Rewritten: *NoiseField offers a clear()*. |
| 6 | R6 | *the noise field is cleared by the time the player wakes at the lift* — level 12 m at catch, 12 m at respawn | The check never called `clear()` at all — it only read the level and demanded 0, which held only while nothing could silence the field. | It now drives the respawn the way `recoverFromCaught()` does: 12 m at the catch → frozen through the caught screen (12 m) → `clear()` → 0 m and `heardAt(40, 26) === false`. `Game.recoverFromCaught()`'s own check was tightened from `/noise/` to `/this\.noise\.clear\(\)/`. |

**Nothing was deleted.** Each of the six rules the old checks guarded is still guarded, now by a
check that fails while the bug is there. The reason for every rewrite is written next to it in
`scripts/qa/regressions.mjs`, and again in the header comment of that file.

The two runtime calls (`setFloor`, `clear`) are guarded with a `typeof` test so a missing method
reports a **FAIL** and the rest of the list still runs — unguarded, a missing `clear()` crashed the
script with a `TypeError` and no verdict at all.

## The numbers

| | before | after |
|---|---|---|
| `node scripts/qa/regressions.mjs` | 31 passed, **6 failed**, 3 noted, exit 1 | **40 passed, 0 failed, 3 noted, exit 0** |
| checks in the file | 37 | 40 (three added: the patrol partner, the "heard on his own floor" partner, the keycard-refusal half) |

Full output: `docs/qa/q1-regressions-output.txt`.

### A check counts only if it would fail while the bug is still there

Every rewritten check was proved by mutation — break one thing, run the list, read the FAILs,
restore:

| Mutation | Result |
|---|---|
| A — `NoiseField.clear()` removed (BUG-03 back) | 3 FAIL: *NoiseField keeps one field per floor*, *NoiseField offers a clear()*, *the noise field is cleared by the time the player wakes* |
| B — `NoiseField` ignores floors again (BUG-04 back) | 3 FAIL: *a sprint on floor 1 is NOT heard…*, *the Manager on floor 3 stays on patrol…*, plus the R6 runtime check |
| C — `loadFloor()` stops calling `setFloor()` | 1 FAIL: *loadFloor() moves the noise floor…* |
| D — `loadFloor()` calls `this.noise.clear()` on every floor change | 1 FAIL: *loadFloor() moves the noise floor…* |
| E — `recoverFromCaught()` stops calling `this.noise.clear()` | 1 FAIL: *Game.recoverFromCaught() calls this.noise.clear()* |
| F — the lift goes back to "only ever up" (pre-v1.1) | 1 FAIL: *a press after arrival is accepted and rides to the next floor the keycard opens* |

Every mutation was reverted; `src/` is byte-identical to the tree as delivered.

## Test beside the change

`tests/qa-regressions.test.js` (new, 5 tests) spawns `scripts/qa/regressions.mjs`, reads its
verdict and fails while any item is red — it is the check that fails if the list ever goes back to
red. It also pins the six group headers and the noise and lift checks by name, so a rewrite that
quietly drops one of them is caught.

`tests/noise-floor.test.js` (unchanged, already in the tree) is the unit test for BUG-03 and
BUG-04: `clear()` empties the field, `clear(floor)` clears one floor, `clear()` is safe on a fresh
field, the Manager hears his own floor only, and a Manager hears nothing after a catch respawn.

## CHECKED

- `npm run build` — **ok**, 96 modules, `dist/assets/index-Clv6366Z.js` 822.29 kB (gzip 217.56 kB).
- `node scripts/qa/regressions.mjs` — **40 passed, 0 failed, 3 noted, exit 0**.
- `tests/qa-regressions.test.js` — 5 passed.
- The whole vitest suite, in 7 batches of 8 files:
  `NODE_OPTIONS="--disable-wasm-trap-handler --max-old-space-size=1400" npx vitest run --no-file-parallelism <files>`
  — **51 files, 961 tests, 0 failed**: 119 + 109 + 140 + 118 + 119 + 276 + 80.
  (Batches of 12 aborted with a V8 heap error here, so 8 was used.)
- Mutation testing of the six rewritten checks — table above.

## NOT CHECKED

- **The browser smoke test is red, and was red before Q1.** `node scripts/qa/smoke.mjs --dir dist`
  gave 12 ok, **6 FAIL** and then aborted before the screenshot
  (`docs/qa/q1-smoke-output.txt`): *clicking the title takes the overlay down*, *the HUD clock is
  running*, *the HUD keycard reads KEYCARD 1* (read `KEYCARD 0`), *the HUD build stamp names
  v0.5.1* (read `v1.0.0 · built 2027-01-02 02:13 UTC`), *holding Tab opens the email panel*,
  *Esc opens the pause screen*. Every one of them is `smoke.mjs` holding an expectation from
  v0.5.1 / M5 that the game has since outgrown, plus a click on an element that is no longer
  clickable in this headless SwiftShader browser. **Not fixed here** — it is not Q1's scope (Q1 is
  the regression list) and it wants its own queue item. No screenshot of the built game was
  produced, so there is none to name in this report.
- **The change cannot be seen in the game.** Q1 edits a QA script and a test; no `src/` file
  changed, so the built game is byte-identical in behaviour to the tree as delivered.
- `scripts/qa/logic.mjs` was not run (not part of Q1).
- Frame rate was not measured (the smoke run aborts before its fps step).

## OPEN

- `docs/plan-queue.md` — the Q1 box is left unticked for the parent to tick on merge.
- `scripts/qa/smoke.mjs` needs its v0.5.1 expectations brought up to v1.0.0 and its two clicks
  repaired (title, Esc). That is a new queue item, not Q1.
- The `tests/floors.test.js` "builds each floor inside the 30 ms budget" test is load-sensitive:
  it failed once in a batch of 8 and passed 4 of 5 runs (and 2 of 2 alone) in this 1.6 GB sandbox.
  It is a timing flake, not a regression, but it will keep showing up in batch runs.

## NEXT

Q2 — key rebinding.
