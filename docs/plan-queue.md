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

- [ ] **Q1 Fix the five `regressions.mjs` failures** — QA found 5 failures in R6
      (`NoiseField.clear`) that are identical on the untouched tree. Either the script runs
      green or the five checks are deleted with the reason written in the file.
      `scripts/qa/regressions.mjs`.
- [ ] **Q2 Key rebinding** — every action bindable to another key, the map saved to
      localStorage, a reset button. `src/core/Input.js`, `src/ui/Settings.js` (the option
      table is pinned at ten by a test — this item decides how a binding screen fits).
- [ ] **Q3 Gamepad support** — left stick moves, right stick looks, A interacts, B crouches,
      X torches, Start pauses; one browser test with a fake gamepad.
- [ ] **Q4 Subtitles to 13 of 13** — every recipe in `src/audio/recipes.js` has a subtitle
      string and a call site.
- [ ] **Q5 A local speedrun timer and a reduce-motion mode** — the ending screen shows the
      run time and the best time on this device; one setting turns off shake, the caught cut
      and the respawn fade together.
- [ ] **Q6 The Manager off his patrol** — in chase and investigate he walks a straight line
      and can be stopped by furniture (as he can by a wall). Give him a short path step
      around a blocked cell, or prove the straight line always reaches the player's floor.
- [ ] **Q7 The note card on a phone** — the card is centred at 44 % and may overlap the
      Interact button in landscape; measure it at 360 × 640 and 740 × 360 and move it clear.
- [ ] **Q8 A second night — the five layouts** — a second building (a lab, a hotel
      back-of-house, a hospital wing), one theme, five floors; every map validates (16 × 24,
      reachable, no lamp on a wall). `src/world/layouts/`.
- [ ] **Q9 A second night — the task chain and the email script** — `TASK_ORDER` per night,
      eight new emails in the same dry voice, a night picker at the title, the Manager
      variant (he waits at a lift once a night), its own guide card.
- [ ] **Q10 The leaderboard and the daily seed** — a Supabase table, a submit on the ending
      screen, a top-20 list; offline play still works and submits nothing. Needs the owner's
      Supabase project: ask before building.

## Blocked on the owner

- [ ] **B1 Measure 60 fps on a real GPU** — open the live link with `?bench=10`, press Enter,
      wait 10 s, press Esc, paste the line into `RELEASE.md`.
- [ ] **B2 A real phone playtest** — one iOS and one Android device, the checklist in
      `docs/qa/v101-report.md`.
- [ ] **B3 One full night, played by hand** — a written log of the night, every blocker fixed.
