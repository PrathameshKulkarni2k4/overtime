# Overtime — the next roadmap

The work queue that drives the day-to-day loop is `docs/plan-queue.md` — one item at a
time, chained on completion, with a two-hour watchdog. This file is the shape of the
roadmap; the queue is the order it is being done in.

Queue 1 (Q1–Q21) closed on 2027-01-02. Queue 2 (R1–R17) is in the same file: the seams
Queue 1 left, the second building's look, the next act, then performance and access.
Everything in v1.1 and v1.2 below is ticked; v2.0 still waits on the owner's Supabase.

State today: v1.0.0 shipped (M0–M5), the M6 detail and mobile pass, and v1.0.1 items 1, 2, 4,
6, 7 and 8 landed — 786 tests, live at
https://prathameshkulkarni2k4.github.io/overtime/ . Two v1.0.1 items are still open and both
need the owner's hardware: the 60 fps bench on a real GPU (item 3) and a real-phone playtest
(item 5).

What the first phone playtest changed: the owner opened the game on his phone, walked around,
found only two floors and had no idea what the job was. The game shipped with no onboarding,
no floor label and no direction. That is now fixed (guide card, floor label, objective wording,
lift hint, direction arrow) — and it changes the order of this roadmap: **playtest and
onboarding come before new features.**

Each item is a version, a list of things to do, and the check that says it is done. Order is the
order we would do them.

---

## v1.1 — the playtest pass

The next release is not new content. It is one full night played by a human on a phone, with
every confusion it produces fixed before anything else is built.

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | One full night, played on a phone, by hand | Nobody has ever walked the five floors with the Manager live. Every check so far is a script or an emulated device. | A written log of the night (`docs/qa/playtest-1.md`): what was confusing, where time went, what got you caught. Every blocker it names is fixed in the same release. |
| 2 | The two open v1.0.1 checks | The bench exists but no GPU ever ran it; the touch layer is proven on an emulated iPhone only. | `?bench=10` pasted into `RELEASE.md` from a laptop, and one iOS and one Android device pass the phone checklist. |
| 3 | A prompt on the lift | The lift is a small panel in a dark wall; the arrow points at it, but nothing says what to do when you arrive. | Standing at the lift shows "Hold E to call the lift — floor 2"; the line names the floor you will arrive on and hides when the button is out of reach. |
| 4 | Fix the five `regressions.mjs` failures | QA found 5 failures in R6 (`NoiseField.clear`) that are identical on the untouched tree — pre-existing, never fixed. | `scripts/qa/regressions.mjs` runs green, or the 5 are deleted with a reason written in the file. |
| 5 | Difficulty from the playtest | The three levels exist (noise, speed, clock) and have never been played. | Each level is played once; the multipliers are adjusted from what was felt and recorded in the decision log. |
| 6 | Key rebinding | One fixed control map; the book lists it under accessibility. | Every action can be bound to another key; the map saves to localStorage; a reset button exists. |
| 7 | Gamepad support | A phone with a controller and a desktop pad both work today only as keyboard. | Left stick moves, right stick looks, A interacts, B crouches, X torches, Start pauses; one browser test with a fake gamepad. |
| 8 | Subtitles to 13 of 13 | Seven cues are captioned; the rest only when their sound plays. | Every recipe in `src/audio/recipes.js` has a subtitle string and a call site. |
| 9 | A local speedrun timer and a reduce-motion mode | The night is short and learnable; shake and the caught cut are still always on. | The ending screen shows the run time and the best time on this device; one setting turns off shake, the cut and the respawn fade together. |
| 10 | Look at the rooms the props moved into | The prop-collision fix relocated 10 props; nobody has looked at the result. | A screenshot of each relocated prop on floors 1, 2, 4 and 5, and any prop that reads wrong is moved by hand. |

---

## v1.2 — a second night

The first content milestone. It reuses every system and adds only data and words.

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | Five new layouts | A second building — a lab, a hotel back-of-house, a hospital wing — one theme, five floors. | Five layout files with metas, patrol loops and lamps; every map validates (16 × 24, reachable, no lamp on a wall). |
| 2 | A new task chain | Five tasks that use the same five interaction types in a new order. | `TASK_ORDER` is per-night; the second night's tasks unlock and file correctly in a test. |
| 3 | A new email script | The voice is the hook; a second night needs its own eight emails. | Strings in `src/ui/strings.js` under a night prefix; no hardcoded text. |
| 4 | A night picker | Two nights, chosen at the title. | The title screen lists both; the choice persists; the ending screen says which night it was. |
| 5 | The Manager variant | One new behaviour for the second night — he waits at a lift once per night. | A state in the Manager with a test; the first night is unchanged. |
| 6 | A second guide card | The second night's first minute needs the same onboarding the first one now has. | The card's five lines are per night and the second night's card names its own first job. |

---

## v2.0 — the online layer

Everything here needs a server, which is why none of it is in 1.0. The game is a static site
today and must stay playable with no network.

| # | Item | Why | Done when |
|---|---|---|---|
| 1 | Leaderboard | Speedrun times are comparable and short. | A Supabase table, a submit on the ending screen, a top-20 list; offline play still works and submits nothing. |
| 2 | Cloud save | The settings and the best times follow the player. | Settings sync through the same account; a local-only mode stays the default. |
| 3 | A browser level editor | The layouts are already text maps. | A page that edits a 16 × 24 map, validates it with the same tests, and exports a layout file. |
| 4 | Daily night seed | One shared night a day, the same layout for everyone. | A seeded variant of a night; the seed is in the URL; the leaderboard is per seed. |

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

---

## Done — v1.0.1 (kept for the record)

| # | Item | Result |
|---|---|---|
| 1 | Wire `holdToInteract` | Toggle latches a job on one press; the latch drops when you walk away, hide, or the press went to hiding. `src/systems/InteractMode.js`. |
| 2 | Fix the adaptive quality drop | The store default no longer forces the preset; a software renderer boots `low`; the sample window is 12 frames. |
| 3 | Measure 60 fps on a real GPU | **Open** — bench mode shipped (`?bench=10`), needs a laptop with a GPU. |
| 4 | Play one full night | Scripted playthrough reaches Ending A (`scripts/qa/playthrough.mjs`); a hand-played night is still owed (v1.1 item 1). |
| 5 | Test on a real phone | **Open** — emulated iPhone check is 14/14 (`scripts/qa/mobile.mjs`); needs a real device. |
| 6 | Prop collision | Furniture blocks its cell; a prop that seals a room is relocated; the patrol corridor and spawn stay reachable. |
| 7 | Lamp hotspot, second pass | 45 cd at decay 1.2, hemisphere 0.9, ambient 0.7 — hot pixels 2.27% → 1.15%. |
| 8 | Ceiling tile | Ceiling colour `paper` → `torch`, calmer tile pattern (grout 0.008, tone 0.10). |
| + | The guide (from the first phone playtest) | How-to-play card, floor label, objective wording with the floor, lift hint, direction arrow. |
