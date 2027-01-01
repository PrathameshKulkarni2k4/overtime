# Overtime

A first-person night-shift horror game in three.js: you are the last person in the office at
8:14 pm, the report is due at 9:00 am, and the building will not let you leave until it is filed.
Five floors, five tasks, one clock, and a Manager who hears every noise you make.

Play it: https://prathameshkulkarni2k4.github.io/overtime/ — GitHub Pages, rebuilt by
`.github/workflows/deploy.yml` on every push to `main` (`npm ci`, `npm test`, `npm run build`).

Current build: v1.0, milestone M5. 379 tests in 20 files pass (`npm test`, run 2027-01-01).

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest: 379 tests in 20 files
npm run build    # dist/, rooted at /overtime/ for GitHub Pages
```

Node 20, three.js 0.188, Vite 8.4.6, Vitest 4.1.12. The production build is 706.65 kB of JS,
183.04 kB of it gzipped, against the 1.5 MB gzipped budget.

## Controls

| Input | Action |
|---|---|
| Mouse | look (click the canvas to lock the pointer) |
| W A S D | move |
| Shift | run — 12 m noise |
| C or Ctrl | crouch — 1.2 m noise |
| E | interact; hold to work; enter or leave a hiding spot |
| F | torch on and off |
| R | swap in a spare battery — 4 m noise |
| Tab | hold for the objective and the current email |
| Esc | pause: control map, 9 options, restart night |

Hold E at the printer for 4 s (14 m noise), then hold E at a terminal for 1.5 s to file the page.
Filing moves the clock 40 minutes forward and raises the keycard level by one.

## Source layout

| Path | What it holds |
|---|---|
| `src/main.js` | bootstrap: canvas, Game, start |
| `src/config.js` | every tunable number: speeds, noise radii, clock, render presets |
| `src/core/` | `Game.js` wiring, fixed 60 Hz `Loop.js`, `Input.js` keys and pointer lock, `EventBus.js` |
| `src/world/` | `World.js`, `Collision.js` (wall cells only), `Kit.js` (14 props), `Rearrange.js`, `RearrangeGuard.js` |
| `src/world/layouts/` | `floor1.js` to `floor5.js`: one string map and patrol waypoints per floor |
| `src/player/` | `Player.js`, `NoiseField.js`, `Interact.js`, `Torch.js`, `Hiding.js` |
| `src/entities/` | `Manager.js`: patrol, investigate, chase |
| `src/systems/` | `Clock.js`, `Lighting.js`, `TaskSystem.js` (5 tasks in `TASK_ORDER`), `Lift.js` |
| `src/ui/` | `Hud.js`, `EmailPanel.js`, `PauseScreen.js`, `OptionsPanel.js`, `Settings.js`, `strings.js` |
| `src/audio/` | 13 synthesised sounds: `Sound.js`, `recipes.js`, `mix.js`, `subtitles.js`, `voices.js` |
| `src/art/` | `palette.js` (8 colours), `materials.js` (8 materials), `noise.js`, `textures.js` |
| `src/render/` | `renderer.js`, `post.js`, `aoPass.js`, `shaders.js`, `presets.js`, `adaptive.js`, `frameStats.js` |
| `src/vfx/` | 11 event-driven effects, listed in `src/vfx/effects.md` |
| `tests/` | vitest: 20 files, 379 tests |
| `docs/` | `art/look.md`, `art/quality-bar.md`, `art/palette.json`, `play.md`, `release-notes.md`, `ROADMAP.md` |
| `art/` | `props.md`, `placement/floor-1.json` to `floor-5.json`, `screenshots/` |
| `.github/workflows/` | `deploy.yml`: install, test, build, deploy to Pages |

## Milestones

| Milestone | Version | What it added |
|---|---|---|
| M0 — grey-box | v0.1.0 | floor 1, movement, grid collision, the noise field, the Manager, the 8:14 pm clock, the HUD, 15 tests |
| M1 — the printer task | v0.2.0 | hold-E interact, the 4 s printer job at 14 m, filing at the terminal, the email panel, the caught reset |
| M2 — the night | v0.3.0 | floors 1 to 5, the lift, keycard levels 1 to 5, the five tasks in order, two endings, the rearrangement rule |
| M3 — the feel | v0.4.0 | 13 synthesised sounds, the torch and 2 spare batteries, hiding spots, escalation from 8 waypoints to 3, pause and 9 options |
| M4 — the look | v0.5.0 | the render pipeline and post chain, 8 materials and generated textures, 14 props, 11 effects |
| M4 fix | v0.5.1 | exposure 1 to 1.5, lamp intensity 45 to 160 cd, adaptive boot quality, texture tiling |
| M5 — the finish | v1.0 | the documentation set for the shipped build: `README.md`, `RELEASE.md`, `docs/release-notes.md`, `docs/play.md` |

M5's own check, from the project org chart: the night runs from 8:14 pm to 9:00 am and ends at
either the morning or the caught screen. The two endings are `filed` and `left`
(`src/core/Game.js`, `TASK_ORDER.length` tasks filed or not).

## Where the design book is

The project charter places the 100-page design book at `docs/overtime-game-design-bible.pdf` with
its source in `docs/book/`. Neither is in this repository tree, so no claim here can be checked
against it. What the tree does carry:

- `DESIGN.md` — the design document. It is still headed "Version 0.1" and its milestone table
  stops at M0, so the milestone table above is the current state, not that one.
- `docs/art/look.md` — the M4 look spec, which quotes the book's chapters 24, 26, 27, 28, 29 and 31,
  with the numbers themselves in `src/config.js`.

## Known limitations

Props have no collision, the difficulty setting is stored but not read by the game, quality is set
by a URL parameter only, and the 4 percent film grain is heavy in dark corners. All four are
described in [RELEASE.md](RELEASE.md).

## Adding a floor

Copy a file in `src/world/layouts/`, keep the 16 rows of 24 characters, and add the entry to the
floor table in `src/world/World.js`.
