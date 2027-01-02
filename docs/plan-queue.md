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

## Queue 2 — the seams, the look, the next act

Queue 1 (Q1–Q21) closed on 2027-01-02: 20 items ticked, 1697 tests, live. This is the next
round. It runs the same way — chained on completion, first unchecked item first, the two-hour
watchdog as a safety net.

The order is deliberate: **first the seams Queue 1 left behind** (each one is a known gap a
worker named in a report, not a guess), **then Queue 3, the hooks** (inserted right after
Part 1 — a building that looks better is still a chore if nothing pays you for the night),
**then the look of the second building**, **then the next act** (a third night and the
rearrangement made felt), **then performance and access**. New content only after the seams
are closed.

### Part 1 — the seams Queue 1 left (small, each one a test)

- [x] **R1 The shaft ding on the second night** — DONE: the bug was narrower than the row
      said — Lift already took a floor table and `loadFloor` passed it; only the boot
      construction (`new Lift(...)` in Game) had no table, so a night-2 boot dinged night 1's
      lift cell (23, 15) instead of the Annexe's (7, 5). One line after the construction hands
      it `this.floors()`. 19 new tests (`tests/lift-night2.test.js`).
- [x] **R2 The Annexe's own notes** — DONE: five new night-2 notes, not gating. Gating would
      fail the acceptance ("night-2 note text names the Annexe"), drop the five-beat chain
      and leave `flags.readRecord` (Ending D's only way in) unset on the Annexe. Seven new
      strings under `note.night2.` — `triage` (floor 1), `trolley` / `trolley.back` /
      `trolley.again` (floor 2), `theatre` (floor 3), `dispensary` (floor 4), `records`
      (floor 5) — each names the Annexe, same voice, same card limits. `createNoteSystem`
      takes `nightId` and picks `NOTE_KEYS_NIGHT_2`; night 1's strings are untouched. The
      Annexe's floor-1 notice also had to move to the triage desk (the office's
      `receptionCell` is a wall on that map, so the note was unreachable). 15 new tests
      (`tests/night2-notes.test.js`).
- [x] **R3 A badge beep of its own** — DONE: `badge_beep` recipe (two 1.9 kHz square blips,
      90 ms apart) with its own voice, `sub.badge_beep` = "a badge reader beeps", and a pilot
      light that blinks on the beep (`src/world/BadgeReader.js`, 17 tests). Ticked after the
      chain stalled mid-item — the work was pushed, the box was not.
- [x] **R4 The arrow out of the opening move** — DONE: `guideVisible` now returns false while
      `game.opening` is true, and the update loop asks again after the move steps so the arrow
      is back on the landing frame. A skipped move and a reduce-motion cut both count as ended.
      One pinned line in tests/guide.test.js re-pinned with the reason. 17 new tests.
- [x] **R5 The record across a resume** — DONE: the save gains one field, `record` (caught,
      minutesLost, peakNoise, loudest), read defensively — a v1 save with no record still reads
      whole, and out-of-range values are clamped. Version stays 1 (a bump would throw away
      every save on a device). A continued night's ending now shows the whole night. 15 tests.
- [x] **R6 Silence on pause** — DONE: `Sound.setPaused(on)` fades the ambient bed, the HVAC and
      the rain to zero on their own gain nodes (ducked, not stopped, so a loop resumes
      mid-cycle) and restores each to exactly its prior level. One call in `hud.onPause` and one
      in `hud.onResume`, so Esc, Start and the touch button all get it. Footsteps and one-shots
      untouched. 22 new tests.
- [x] **R7 The Manager round a cluster** — DONE: when the straight step and the greedy
      side-step both fail he plans a 4-connected BFS (`src/entities/ManagerPath.js`, cap 48
      cells, one search per 0.35 s) and walks the first step. Measured: (8,6)→(12,6) was
      never caught (stuck 4.31 m away in a corner), now caught in 8.83 s after 36 expansions.
      A wall still stops him (the search only plans around furniture). `CONFIG.manager`
      gained `sideStepSeconds`, `pathBudgetCells`, `pathReplanSeconds`. 25 tests.
- [x] **R8 Walls occlude his sight** — DONE: the same grid DDA that handles the partitions now
      stops at a `#` cell (proved first: (5,4)→(9,4) on floor 1 saw through the wall at (7,4)).
      Walls take 14.3 % of his cone on night 1 and 19.3 % on night 2; the chase ends the frame a
      wall comes between (he still finds you by ear inside 6 m). The R7 desk chase now breaks at
      the wall pillar — its four catch pins rewritten with the reason. 14 new tests.

## Queue 3 — the hooks (why anyone plays a second night)

The owner's words: "what we are doing feels more like a boring work — who will do it. we have
to add some new interesting things there. why would one play the game." The research is
consistent: a game hooks people when it runs a tight loop — you act, you get feedback, you
get a reward, a new possibility opens — and when the reward is not the same every time.

This queue sits between Queue 2's seams and its look pass on purpose: a building that looks
better is still a chore if nothing pays you for the night. These are the items that make the
night worth playing twice.

- [x] **S1 Pay off every field filed** — DONE: filing a task now changes the building on the
      same frame. Lights step down 0.06 per filed field to a 0.70 floor (`CONFIG.lighting.filing`,
      `Lighting.setFiledFields`, applied to lamps, panel glow and room light, re-applied on
      resume); a new email lands through `deliverEmail(filedEmailKey(n))` with 15 strings in
      `src/ui/strings.js`; the Manager takes a 12 s filed shift — patrol speed ×1.05–1.25 and
      hearing +0.6–2.4 m (`CONFIG.manager.filing`, `Manager.startFiledShift`, `NoiseField.heardAt`
      bonus) — and leaves it. Chase/investigate speeds, route and corridor untouched.
      12 tests in `tests/filing-payoff-s1.test.js`.
- [ ] **S2 Something random in the desks** — a drawer loot table per run, seeded so it can be
      tested: a spare battery, a keycard upgrade, a note — and sometimes a desk phone that
      rings and gives you away. Acceptance: the table is seeded per run; two seeds differ;
      the phone's noise goes through the noise field like any other.
- [ ] **S3 A grade and a best time** — the record the ending screen already shows becomes a
      score: S / A / B / C from time, times caught and noise; the best time per night on the
      title. Acceptance: the grade is derived from the record (no invented numbers) and the
      title shows the best.
- [ ] **S4 The threat must climb** — after the third field the Manager stops patrolling your
      floor and hunts it; the building locks at 8:50. Acceptance: the escalation is a state
      the Manager enters and leaves, with a test, and night 1's first two fields are
      unchanged.
- [ ] **S5 A risk you choose to take** — the lift stops between floors for a beat; a ringing
      phone can be answered for a shortcut that costs noise. Acceptance: a choice with a
      cost, tested, never forced.
- [ ] **S6 A mystery that pulls** — the twist arrives late. Put one wrong detail in the first
      email, a note about the person before you, and "the building remembers" on the title
      once a night has been finished. Acceptance: the wrong detail is in the night-1 opening
      mail, the earlier-person note exists, the title line reads the remember count.
- [ ] **S7 Juice on every action** — the stamp thuds and the page shivers, the printer spits
      a sheet, dust kicks up at a sprint, the lift door shudders shut. Subtle — it is horror.
      Acceptance: each effect is in the vfx registry, off under reduce-motion, and the frame
      budget holds.
- [ ] **S8 The graphics pass** — a contact shadow under the Manager, dust in the torch beam,
      a little bloom on the lit panels, fabric texture on the cubicle screens. Acceptance:
      the numbers (draw calls, triangles) before and after, and a frame at each change.

### Part 2 — the second building's look

- [ ] **R9 The Annexe's prop kit** — beds, a drug trolley, a gurney, an IV stand, a ward
      curtain: five or six cheap props in `Kit.js` (one instanced mesh each), used by the
      night-2 dressing. Today the ward is dressed with office furniture.
- [ ] **R10 The office's small things** — a water cooler, a vending machine, a wall clock that
      shows the game clock, a plant, a copier. Props that make floors 1–5 read as lived-in.
- [ ] **R11 The ceiling at both ends of the night** — the grid and the light panels are the
      strongest read in the game. Look at a frame at 8:14 pm and one at 8:50 am (dead panels,
      the stepped ambient) and tune the step if the room goes flat.

### Part 3 — the next act

- [ ] **R12 The third night** — pick the third building (a lab? a warehouse?), five floors,
      its own task chain and eight emails, its own Manager variant, its own guide card.
- [ ] **R13 The building rearranges, for real** — the hook the game is named for: rooms move
      while you are away (`RearrangeGuard` exists). Make it felt: a wall that is not where it
      was, a door that is now a wall, a corridor that loops. Say what changed in the HUD.
- [ ] **R14 The run card** — a shareable summary of the night (the record + the ending) as
      text to the clipboard, with a button on the ending screen.

### Part 4 — performance and access

- [ ] **R15 Cut the draw calls again** — floors sit at 45–47 draw calls and 16–17k triangles.
      Merge the shell meshes further toward a 30-call target; measure with `world.stats()`.
- [ ] **R16 The 360 px audit of the new HUD** — the deadline, the inbox badge, the night line
      and the record rows at 360 × 640 and 740 × 360, measured with the DOM harness, with the
      numbers written down.
- [ ] **R17 The reduce-motion sweep** — every new motion obeys the switch: the opening move,
      the lift flicker, the panel flicker, the CCTV turn.

## Blocked on the owner

- [ ] **B1 Measure 60 fps on a real GPU** — open the live link with `?bench=10`, press Enter,
      wait 10 s, press Esc, paste the line into `RELEASE.md`.
- [ ] **B2 A real phone playtest** — one iOS and one Android device, the checklist in
      `docs/qa/v101-report.md`.
- [ ] **B3 One full night, played by hand** — a written log of the night, every blocker fixed.
