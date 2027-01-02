# Overtime — plan queue (the end-to-end loop)

This file drives the work, the same way `portfolio-3d/docs/plan-queue.md` drives that repo.
A scheduled run reads it, takes the **first unchecked item**, does it with sub-agents, ticks
the box, commits and pushes.

## The loop runs on completion

The queue is chained, not ticked on a clock: **when a sub-agent's result arrives, the same
turn verifies it, merges it, ticks the box and starts the next item immediately** — no
waiting for the next schedule.

The scheduled task is a watchdog, not the driver. It fires every two hours and only does
something when the chain has stalled (a result never arrived, an agent failed, a run was
cut short): it takes the first unchecked item and restarts the chain from there. If the
chain is healthy it says so in one line and stops.

## How an item is done

1. The repo is `PrathameshKulkarni2k4/overtime`, branch `main`. Every item lands on `main`
   (the Pages deploy runs on push: `.github/workflows/deploy.yml` runs `npm test` then
   `npm run build`).
2. Hand the item to one to three background sub-agents, one owner per file. Every brief says:
   unzip the repo, **commit and push early**, commit after every passing step, never end
   with uncommitted work.
3. Verify: `npm run build`, then the suite. **The suite is run in batches** — the sandbox
   has a 1.6 GB limit and one process over ~16 files aborts with a V8 heap error:
   `NODE_OPTIONS="--disable-wasm-trap-handler --max-old-space-size=1400" npx vitest run --no-file-parallelism <files>`
4. Tick the box here, commit, push, report one line: what was done, what is next.

Acceptance for every item: it builds, the suite passes, and the change can be seen in the
game (a screenshot or a measured number — never "it looks fine").

## The rules every item keeps

- The story bible (`docs/story/twists.md`) and the roadmap (`docs/ROADMAP.md`) are the plan;
  an item may not contradict them.
- Nothing moves the numbers the game depends on: the lift panel stays where E is held, the
  printer and terminal stay on their cells, the task object stays inside one cell, the patrol
  corridor, spawn, lift, task and hides stay reachable.
- Budget: under 120 draw calls and about 20k triangles a floor; the frame budget is 16.6 ms.
- One string table (`src/ui/strings.js`); no hardcoded text in the UI.

---

## Code work — the queue

- [x] **Q1 Fix the five `regressions.mjs` failures** — DONE: 40 passed, 0 failed, 3 noted.
      There were six, not five, and none was a live bug: BUG-03 and BUG-04 were already
      fixed, and the checks had been written the wrong way up (they asserted the bug was
      still present). All six rewritten to assert the rule, each mutation-proved.
      `scripts/qa/regressions.mjs`, `tests/qa-regressions.test.js`.
- [x] **Q2 Key rebinding** — DONE: `src/ui/Bindings.js` (the table, defaults from CONFIG,
      storage, swap on conflict), `src/ui/ControlsPanel.js` (the screen, off the pause card
      — the ten-option table is untouched), `Input.js` reads the bound codes, `Tab` and the
      interact/hide pair follow the rebind. 110 new tests.
- [x] **Q3 Gamepad support** — DONE: `src/core/Gamepad.js`, a pure reader of the Gamepad API
      (standard layout, radial dead zone 0.2), merged into `Input` as a third device beside
      the keyboard and the touch layer. Left stick moves, right stick looks, A interact,
      B crouch, X torch, Start pause; no pad = unchanged. 31 new tests.
- [x] **Q4 Subtitles to 13 of 13** — DONE: all 13 recipes carry a `subtitleKey` into
      `src/ui/strings.js` (13 `sub.*` keys + 3 footstep variants), `subtitleText()` resolves
      through the string table, the quiet-cue rule still holds, and the call sites were
      already all present. 19 new tests (`tests/audio-subtitles.test.js`).
- [x] **Q5 A local speedrun timer and a reduce-motion mode** — DONE: `NightTimer` in
      `src/systems/Clock.js` (wall-clock from startNight to endNight), the ending shows
      "Night time 12:34 · Best 11:02" (best in localStorage, corrupt reads as no best); a new
      `reduceMotion` checkbox turns off the caught cut and the respawn fade together. The
      option table is now eleven — the ten-option pin was updated with the reason. 53 tests.
- [x] **Q6 The Manager off his patrol** — DONE: a greedy side-step in `src/entities/ManagerStep.js`
      for CHASE and INVESTIGATE only (PATROL is unchanged): when a furniture cell blocks the
      straight step he takes the free perpendicular side and holds it for 0.75 s, so he no
      longer sticks dead on a desk. Walls still stop him as before; multi-cell clusters (the
      floor-1 reception desk) still need a real path — a separate item if it matters. 15 tests.
- [x] **Q7 The note card on a phone** — DONE: the overlap was landscape-only (#note met
      #touch-torch by 4 × 49 px at 740 × 360). A new landscape rule anchors the card left and
      caps its width to clear the 172 px button cluster; measured clear at 740 × 360,
      667 × 375, 844 × 390 and 568 × 320, portrait unchanged. 10 tests + a mobile.mjs check.
- [x] **Q8 A second night — the five layouts** — DONE: a hospital wing, "The Annexe" —
      Triage, Ward, Theatre, Pharmacy, Records. Five 16 × 24 maps in
      `src/world/layouts/night2/` with their own dressing, a NIGHT_2 export, and 28 validator
      tests (reachability with prop collision, lamps off walls, patrol corridor clear,
      6–8 waypoints, 3–5 hides, 62–66 draw calls a floor). `World.js` now resolves a night-2
      map through FLOORS_NIGHT_2; night 1's FLOORS stays keys 1–5.
- [x] **Q9 A second night — the task chain and the email script** — DONE: the Annexe's five
      tasks (triage desk, drug trolley, theatre table, dispensary counter, records shelf) in
      a new order reusing the same five interaction types; eight new emails in the same dry
      voice; a night picker at the title (own localStorage key, default night 1); the
      Manager waits at a lift once per night on night 2; the guide card is per night.
      99 new tests. `Lift.shaftPosition` is still night-1's floors — a small follow-up.
- [x] **Q21 The browser smoke script is stale** — DONE: green against v1.0.0 — 27 passed,
      0 failed, 10 noted. It closes the how-to-play card, starts the night with Enter, waits
      on the clock, and reads the build stamp from package.json. `scripts/qa/smoke.mjs`.
- [ ] **Q10 The leaderboard and the daily seed** — BLOCKED ON THE OWNER: it needs the
      owner's Supabase project (a table, a submit on the ending screen, a top-20 list;
      offline play still works and submits nothing). The queue skips it and asks before
      building.

## The office tension — make it feel like a corporate building after hours

The owner's words: "i want to feel like i am in corporate office when playing. i want to
have that type of tension also there." These items are the difference between a level that
looks like an office and a night that feels like one: the hum, the lights, the small sounds
of a building that has emptied out, and the things in it that should not be doing anything
at this hour.

- [x] **Q11 The fluorescent lights** — DONE: every ceiling panel has its own state (lit →
      flickering → dead) and its own flicker phase; a seeded shutdown schedule kills them one
      at a time (floor 1: two deaths ≈ 23:18 and ≈ 07:07) and the room's ambient level steps
      down 0.9 → 0.53 → 0.19 with them. A dead panel's light is 0, its diffuser instance
      colour is black and its light shaft goes dark. The buzz is a positional loop keyed on the
      nearest lit panel in bands (2 / 2.8 / 4 m) and stops when it dies. 30 tests.
      `src/systems/Lighting.js`, `src/vfx/lightShaft.js`, `src/config.js` (`shutdown`, `buzz`).
- [x] **Q12 The building's night sounds** — DONE: five new synthesised recipes — `hvac_hum`,
      `rain_glass`, `printer_far`, `door_far`, `lift_ding_far` — on their own `night` bus
      (−26 dB, under the Manager's footstep at any distance). Timers in night seconds:
      printer 41 s, rain 47 s for a 14 s spell, door 53 s, far ding 67 s; the HVAC loops from
      the start. The power drop (first panel death) stops the bed and the HVAC for 0.9 s. All
      positional, all captioned, and they wait rather than talk over a footstep or a lift you
      are standing at. 33 new tests. `src/audio/voices.js`, `src/audio/recipes.js`,
      `src/core/Game.js` (`NIGHT_CUE_TIMERS`).
- [x] **Q13 The camera that follows you** — DONE: four ceiling domes a floor (flange + skirt +
      lens ball + barrel + LED, 148 tris each, two InstancedMeshes = 2 draw calls). Every head
      eases onto the player's eye (yaw + pitch clamped to ±1.2 rad) and the LED is red while
      `manager.floor === floorNumber`, amber when it is not. No collision, no noise, no Manager
      contact. +2 draw calls and +592 triangles a floor (69 / 16.4k at most). 14 tests.
- [x] **Q14 Open-plan cubicles** — DONE: a fabric partition screen (60 tris) in `Kit.js`, one
      InstancedMesh a floor (1 draw call), 3–4 placed per floor on both buildings and refused on
      any reserved cell, the patrol corridor or an escalated loop leg. They are solid cells, and
      `Manager.canSee` now runs a grid DDA: the partition and only the partition blocks his
      sight (furniture stays see-through). 29 new tests; the dressing draw-call pin moved 70 → 71.
- [x] **Q15 The inbox is the tension** — DONE: a new `new_mail` recipe (interface bus, −12 dB,
      0.18 s, caption `sub.new_mail`) plays from `Game.deliverEmail` on every task-chain
      arrival; an `#unread` counter in the HUD top strip rises on arrival and clears when the
      panel is held open; the sender line was already on the panel and is now pinned by
      tests; `#deadline` beside the clock reads the real night clock (endMinutes − minutes,
      clamped at 0, "to 9:00 am · N min") so it stops when the night is paused. 21 new
      tests (`tests/ui-inbox.test.js`); 1505 tests. The sound count pins moved 18 → 19.
- [x] **Q16 The lift as a set piece** — DONE: the counter is derived from the ride clock
      (`Lift.counterFloor` / `floorsPassed`, a `floorTick` per boundary) and shown in the HUD
      (`#lift-counter`, `hud.lift.counter`) and on the door panel; `CONFIG.lift.doorHoldSeconds`
      = 0.8 adds a `DOORS_SHUT` state after the doors open (the car stays parked via
      `isParkedAt`); `src/vfx/liftLight.js` flickers the car's light once per floor, seeded;
      the ding plays at the departure floor's shaft (`shaftPosition` now takes the night's own
      floor table). `secondsPerFloor` is still 4. 34 new tests (`tests/lift-setpiece.test.js`).
- [x] **Q17 The building's own paperwork** — DONE: every desk monitor already in the dressing
      now shows a session line from `src/ui/strings.js` (`screen.session.*`), one canvas
      atlas and one `InstancedMesh` a floor (1 draw call, per-instance UV via `aPanel`);
      a badge reader by the lift beeps through a new `badge_beep` recipe at the reader's own
      position (`src/world/BadgeReader.js`, edge-triggered + 3 s cooldown, 2.2 m radius);
      a noticeboard with the building's five rules, one draw call. 3–7 monitors a floor on
      both nights. +3 draw calls a floor (pin 71 → 74 in node). 39 new tests
      (`tests/paperwork-q17.test.js`); sound count pins 19 → 20.
- [x] **Q18 The first minute** — DONE: the title fades while the camera eases from 2.6 m up
      and 2.4 m behind the eye down into the seat over 1.8 s (cubic ease, following the live
      eye pose). The clock is held at 8:14 pm through the move; on the landing frame it starts,
      the first email arrives (chime + badge) and the first panel is armed to die ~11 s later.
      Any movement key skips it; reduce-motion makes it a cut. 35 tests.
      `src/vfx/openMove.js`, `src/systems/Lighting.js` (`planFirstPanel`).
- [x] **Q19 Save and resume a night** — DONE: `src/systems/NightSave.js` writes one object
      under `overtime.save.v1` (night, floor, task id, filed count, keycard, clock minutes,
      flags, notes read, remember count, run seconds) from six triggers — never per frame.
      A "Continue — floor N" line on the title resumes it (task chain, keycard, clock, flags,
      notes, run timer, at the floor's lift); a fresh start clears it; the ending deletes it.
      Corrupt, missing or wrong-version reads as no save. 36 new tests.
- [x] **Q20 The night's record** — DONE: `src/systems/NightRecord.js` counts what the run did
      — fields filed, times caught, minutes lost (the caught penalty, clamped by 9:00 am), the
      loudest thing you did with its cause (sprint, phone, printer, lift, reply…) — and the
      ending screen shows five rows under the card. Untouched counters read their honest zeros.
      48 new tests.

## Blocked on the owner

- [ ] **B1 Measure 60 fps on a real GPU** — open the live link with `?bench=10`, press Enter,
      wait 10 s, press Esc, paste the line into `RELEASE.md`.
- [ ] **B2 A real phone playtest** — one iOS and one Android device, the checklist in
      `docs/qa/v101-report.md`.
- [ ] **B3 One full night, played by hand** — a written log of the night, every blocker fixed.
