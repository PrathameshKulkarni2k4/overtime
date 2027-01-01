# Overtime — post-1.0 roadmap

State at v1.0.0 (M5): the book's plan is finished — M0 to M5, 662 tests, live at
https://prathameshkulkarni2k4.github.io/overtime/ , plus the M6 detail and mobile pass
(height maps and parallax, 28 props, touch controls).

This file is the work that comes after. Each item is a version, a list of things to do,
and the check that says it is done. Order is the order we would do them.

---

## v1.0.1 — the honesty pass

Everything here is a known gap in 1.0, not new scope. Nothing here adds a feature.

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | Wire `holdToInteract` — **done** (671 tests) | It was the one option in the pause card that did nothing; interaction was always hold. | Setting it to Toggle latches a job on one press, a second press lets go, and the latch drops when you walk away, hide, or the press goes to hiding. `src/systems/InteractMode.js`, `tests/hold-toggle.test.js`. |
| 2 | Fix the adaptive quality drop — **done** (671 tests) | The settings store's `quality` default (`medium`) was being treated as a player choice, so the software-renderer rule and the measured rule never ran. | `forced` is now only true when the store value differs from the config default; the sample window is 12 frames; a software renderer boots at `low`; the pause readout shows `low`. |
| 3 | Measure 60 fps on a real GPU — **instrumented, waiting on a laptop** | Every frame-time number so far is software rendering. The bench mode exists (`?bench=10`), the number needs a real GPU. | Open the live link with `?bench=10`, press Enter, wait 10 s, press Esc: the pause card prints `bench N frames in 10 s: median X ms, p95 Y ms, Z fps`. Paste that line into `RELEASE.md`. |
| 4 | Play one full night — **scripted playthrough done, hand play still open** | The chain was covered by unit tests only. | `scripts/qa/playthrough.mjs` drives the real Game in a headless browser: all five tasks hold and file, the clock runs to 9:00 am, Ending A appears, no console errors (`docs/qa/playthrough-ending.png`). It teleports instead of walking and holds the Manager off; a human night is still owed. |
| 5 | Test on a real phone — **emulated check green, waiting on your device** | The touch layer is proven on an emulated iPhone only. | `scripts/qa/mobile.mjs`: 14/14 (touch layer, tap to start, stick, look drag, five buttons, no overlap, no console errors). Still owed: one iOS and one Android device. |
| 6 | Prop collision — **done** (705 tests) | Desks, racks and skirting were visual only. | Floor-standing furniture blocks its cell through a `blocked` set; a prop that seals a room is relocated (`unseal()`); the patrol corridor, spawn, lift, task and hides stay reachable. `tests/prop-collision.test.js`, `tests/prop-reachability.test.js`. |
| 7 | Lamp hotspot, second pass — **done** (705 tests) | The wall nearest a lamp was bright though no longer clipping (70 cd, decay 1.3). | Lamps 45 cd at decay 1.2, hemisphere 0.6 → 0.9, ambient 0.5 → 0.7. Measured at 640×360 from the spawn: hot pixels (≥235) 2.27% → 1.15%, clipped 0.21% → 0.11%, mean 94.9 → 84.2; brick courses read on the lit wall (`docs/qa/lamp-hotspot.png`). |
| 8 | Ceiling tile — **done** (705 tests) | The mineral tile read brown and busy under the sodium lamps. | Ceiling colour moved from `paper` to `torch` (the cool white; `wall` was tried first and came out nearly black, because the hemisphere light gives a downward-facing surface its dark ground colour), and the tile pattern is calmer: grout 0.012 → 0.008, tone 0.24 → 0.10, speckle and pinholes halved. Mean 84.2 → 85.4, hot pixels 1.15% → 1.18%, screenshot `docs/qa/ceiling-tile.png`. |

---

## v1.1 — feel and access

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | Key rebinding | One fixed control map; the book lists it under accessibility. | Every action can be bound to another key; the map saves to localStorage; a reset button exists. |
| 2 | Gamepad support | A phone with a controller and a desktop pad both work today only as keyboard. | Left stick moves, right stick looks, A interacts, B crouches, X torches, Start pauses; one browser test with a fake gamepad. |
| 3 | Difficulty tuning from playtests | The three levels exist (noise, speed, clock) but were never played. | Each level is played once; the multipliers are adjusted from what was felt, and recorded in the decision log. |
| 4 | Subtitle coverage to 13 of 13 | Seven cues are captioned; the rest are captioned only when their sound plays. | Every recipe in `src/audio/recipes.js` has a subtitle string and a call site. |
| 5 | A local speedrun timer | The night is short and learnable; a timer costs nothing without a server. | The ending screen shows the run time and the best time on this device. |
| 6 | Reduce-motion mode | Head bob and flicker are options; screen shake and the caught cut are not. | One setting turns off shake, the cut and the respawn fade together. |

---

## v1.2 — a second night

The first content milestone after 1.0. It reuses every system and adds only data and words.

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | Five new layouts | A second building: a lab, a hotel back-of-house, a hospital wing — one theme, five floors. | Five layout files with metas, patrol loops and lamps; every map validates (16 x 24, reachable, no lamp on a wall). |
| 2 | A new task chain | Five tasks that use the same five interaction types in a new order. | `TASK_ORDER` is per-night; the second night's tasks unlock and file correctly in a test. |
| 3 | A new email script | The voice is the hook; a second night needs its own eight emails. | Strings in `src/ui/strings.js` under a night prefix; no hardcoded text. |
| 4 | A night picker | Two nights, chosen at the title. | The title screen lists both; the choice persists; the ending screen says which night it was. |
| 5 | The Manager variant | One new behaviour for the second night — he waits at a lift once per night. | A state in the Manager with a test; the first night is unchanged. |

---

## v2.0 — the online layer

Everything here needs a server, which is why none of it is in 1.0. The game is a static site
today and should stay playable with no network.

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | Leaderboard | Speedrun times are comparable and short. | A Supabase table, a submit on the ending screen, a top-20 list; offline play still works and submits nothing. |
| 2 | Cloud save | The settings and the best times follow the player. | Settings sync through the same account; a local-only mode stays the default. |
| 3 | A browser level editor | The layouts are already text maps. | A page that edits a 16 x 24 map, validates it with the same tests, and exports a layout file. |
| 4 | Daily night seed | One shared night a day, same layout for everyone. | A seeded variant of a night; the seed is in the URL; the leaderboard is per seed. |

---

## Not on the roadmap

Written down so nobody proposes them again without a reason:

- **Multiplayer.** The whole design is one person alone with a sound field.
- **Combat, weapons, a jump.** The player has no way to win a fight; that is the point.
- **A mobile app build.** The browser build is the product; a wrapper adds nothing.
- **Voice acting.** Thirteen synthesised sounds and no dialogue is the design.
- **Procedural floors.** The floors are hand-drawn maps; a generator would break the level design.

---

## How a roadmap item gets taken

1. Pick the item, write its check into this file first if it is not here.
2. One owner per file, as in the company repo (`agent-company`).
3. The check is a test, a screenshot or a measured number — never "it looks fine".
4. When it lands: bump the patch version, update `RELEASE.md`, push to `main`.
