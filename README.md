# Overtime

Play it: https://prathameshkulkarni2k4.github.io/overtime/

Full game design: [DESIGN.md](DESIGN.md)

A night-shift office horror game in three.js. Floor 1 grey-box: walk a dark office,
make noise, and avoid the Manager while the clock runs to 9:00 am.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
npm test         # vitest suite
```

Controls: click to look, WASD move, Shift run, C crouch, Esc release the mouse.

## Layout

```
src/
  main.js                 bootstrap: canvas -> Game -> start
  config.js               every tunable number in one place
  core/
    Game.js               wires world, player, manager, clock, lighting, HUD
    Loop.js               fixed 60 Hz update + render, delta clamped
    Input.js              keyboard state + pointer-lock mouse deltas
    EventBus.js           tiny pub/sub
  world/
    World.js              builds floor, ceiling and instanced walls from a layout
    Collision.js          grid collision (circle vs solid cells), spawn lookup
    layouts/floor1.js     the floor as a string map + patrol waypoints
  player/
    Player.js             first-person movement, crouch/sprint, camera sync
    NoiseField.js         the sound the Manager hears, with decay
  entities/
    Manager.js            patrol -> investigate -> chase state machine
  systems/
    Clock.js              8:14 pm to 9:00 am, the night's timer
    Lighting.js           lamps that flicker and wear out as the night goes on
  ui/
    Hud.js                clock, state, noise bar, objective
tests/                    vitest: collision, clock, noise, loop, manager
```

## Adding a floor

Copy `src/world/layouts/floor1.js`, edit the string map (same row length),
then pass the new layout to `new World(scene, layout)` in `Game.js`.
