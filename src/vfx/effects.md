# The effects layer — src/vfx

M4 (VFX). Eleven effects, each started by a game event and never by a random
timer. Every effect is a no-op while disabled, and every strength can be set to
0 without an error.

The list lives in code at `src/vfx/effects.js` (`EFFECT_LIST`), so the numbers
below cannot drift from what the game runs. This file is the readable copy.

## The effect list

| # | Effect | Trigger event | Draw calls | Strength key |
|---|---|---|---|---|
| 1 | lamp flicker | `lampFlicker` | 0 | `vfx.lampFlicker.strength` |
| 2 | light shaft cones | `floor` (attachFloor) | 1 per room | `vfx.lightShaft.strength` |
| 3 | dust motes | `floor` (attachFloor) | 1 per room | `vfx.dustMotes.count` (200) |
| 4 | torch beam cone | `torch` | 1 | `vfx.torchBeam.strength` |
| 5 | fog thickening with the clock | `clock` | 0 | `vfx.fog.maxDensity` |
| 6 | the caught cut | `caught` | 0 | `vfx.caughtCut.strength` |
| 7 | the respawn fade | `respawn` | 0 | `vfx.respawnFade.strength` |
| 8 | the noise ripple | `noise` | 1 | `vfx.noiseRipple.strength` |
| 9 | the paper pickup | `pickup` | 1 | `vfx.paperPickup.strength` |
| 10 | the lift doors | `lift` | 2 | `vfx.liftDoors.strength` |
| 11 | the rearrangement (invisible) | `rearrange` | 0 | `vfx.rearrange.strength` |

Budget: 3 draw calls per room — the shafts (1), the dust (1) and the torch beam
(1). The event effects are 1 draw call each and only while their event runs.
Particles are additive, unlit, and cast no shadows.

## What the wiring must call

```js
import { Effects } from './vfx/index.js';

// once, in the Game constructor, after the scene exists
this.vfx = Effects.create(this.scene, CONFIG);

// in loadFloor(), after World is built and the lamps are applied
this.vfx.attachFloor({
  number: floorNumber,
  lamps: entry.lamps,                       // cells {cx,cz} or metres {x,z}
  bounds: { minX: 0, maxX: width, minZ: 0, maxZ: depth }, // optional
});

// once per frame, after lighting.update() and clock.tick()
this.vfx.update(dt, {
  camera: this.player.camera,
  torchOn: this.torch.on,
  clockProgress: this.clock.progress,
});

// on the events
this.vfx.trigger('lampFlicker');                              // a lamp event
this.vfx.trigger('noiseRipple', { x, z, radius: this.noise.level });
this.vfx.trigger('paperPickup', { x: CONFIG.props.printer.x + CONFIG.props.page.offsetX,
                                  y: CONFIG.props.page.y,
                                  z: CONFIG.props.printer.z });
this.vfx.trigger('liftDoors', { x: button.x, z: button.z });   // lift arrived / doors open
this.vfx.trigger('liftDoors', { open: false });                // doors closing
this.vfx.trigger('caughtCut');                                 // caught()
this.vfx.trigger('respawnFade');                               // recoverFromCaught()
this.vfx.trigger('rearrange');                                 // events.on('rearrange')
this.vfx.trigger('lightShaft');                                // optional: a shaft flare
this.vfx.trigger('dustMotes');                                 // optional: a puff

// the screen values the UI worker's overlay reads, both 0..1
this.vfx.overlay.caughtCut;      // or this.vfx.getOverlay()
this.vfx.overlay.respawnFade;

// the options checkbox
this.vfx.setEnabled(this.settings.get('effects'));

// on unload
this.vfx.dispose();
```

`update` never throws on a missing state field: `update(dt)` with no state at
all is valid.

## What this module does not do

- It draws no DOM. The caught screen and the respawn fade are a value 0..1 on
  `effects.overlay`; the overlay itself is the UI worker's.
- It does not touch the lamps' intensity. The flicker is Lighting.js's (M2);
  `effects.state.lampFlicker` is the 0..1 pulse a lamp event raises, if the
  wiring wants it.
- It does not build the page mesh, the lift's static door or the walls. The
  paper pickup and the lift doors are effects in front of them.

## Config

Every number is in `src/vfx/defaults.js` (`VFX_DEFAULTS`). `src/config.js` does
not yet carry a `vfx` block; when the config owner adds one it is merged over
the defaults, one level deep, so a partial block is enough:

```js
vfx: {
  enabled: true,
  lightShaft: { strength: 0.16 },
  dustMotes: { count: 200 },
},
```

## Q16 — the lift car's light (`src/vfx/liftLight.js`)

The lift as a set piece adds one more pulse, and it is not a row of
`EFFECT_LIST`: it draws nothing of its own. `buildLiftLight()` returns a level
0..1 that Game multiplies into the emissive of the lift's own indicator above
the door (`World.setFloorIndicatorLight`), so the car's light dips once as the
car passes each floor — no new mesh, no new draw call, and the same 3-per-room
budget.

It is raised from the lift's own floor boundary, never a timer of its own:

```js
// in Game.update(), from the step Lift.update() reports
if (liftStep.floorTick) this.liftFloorTick(liftStep.floorTick); // panel + flicker
const level = this.liftLight.update(dt);                        // 1 when idle
this.world.setFloorIndicatorLight(level);
```

The pattern is seeded per floor (`seededRandom`, as Lighting.js uses), so a
floor always flickers the same way and two floors never flicker alike. Its
numbers are `VFX_DEFAULTS.liftLight` — `strength`, `seconds`, `steps`, `low`,
`seed`.
