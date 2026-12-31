/**
 * The effect list: eleven effects, one row each.
 *
 * name        the effect's name, and the name `trigger()` takes
 * event       the game event that starts it. An effect is never on a timer:
 *             the caller raises it from the event, and the timer only runs
 *             the effect down once it has been started.
 * kind        'mesh' | 'points' | 'overlay' | 'state' — what it draws
 * drawCalls   its cost in draw calls while it is showing
 * configKey   where its strength lives in src/config.js (a `vfx` block)
 *
 * Draw-call budget: 3 per room. The room's two — the shafts (1, every cone
 * merged into one mesh) and the dust (1, every mote in one Points) — plus the
 * torch beam (1, one cone that follows the camera). The event effects are
 * one draw call each and only while their event is running.
 */
export const EFFECT_LIST = [
  {
    name: 'lampFlicker',
    event: 'lampFlicker',
    kind: 'state',
    drawCalls: 0,
    configKey: 'vfx.lampFlicker.strength',
    note: 'The visual is Lighting.js (M2). This is the event pulse it can read: state.lampFlicker, 0..1.',
  },
  {
    name: 'lightShaft',
    event: 'floor',
    kind: 'mesh',
    drawCalls: 1,
    configKey: 'vfx.lightShaft.strength',
    note: 'One additive cone under each lamp of the floor, merged into one mesh, noise scrolling down.',
  },
  {
    name: 'dustMotes',
    event: 'floor',
    kind: 'points',
    drawCalls: 1,
    configKey: 'vfx.dustMotes.count',
    note: '200 additive points per room, drifting on a sine.',
  },
  {
    name: 'torchBeam',
    event: 'torch',
    kind: 'mesh',
    drawCalls: 1,
    configKey: 'vfx.torchBeam.strength',
    note: 'A faint additive cone whose apex follows the camera, length and angle from CONFIG.torch.',
  },
  {
    name: 'fog',
    event: 'clock',
    kind: 'state',
    drawCalls: 0,
    configKey: 'vfx.fog.maxDensity',
    note: 'Density is a function of clock progress: fogDensity(progress, cfg).',
  },
  {
    name: 'caughtCut',
    event: 'caught',
    kind: 'overlay',
    drawCalls: 0,
    configKey: 'vfx.caughtCut.strength',
    note: 'Value 0..1 on effects.overlay.caughtCut. The DOM overlay is the UI worker\'s.',
  },
  {
    name: 'respawnFade',
    event: 'respawn',
    kind: 'overlay',
    drawCalls: 0,
    configKey: 'vfx.respawnFade.strength',
    note: 'Value 0..1 on effects.overlay.respawnFade, falling from 1 to 0.',
  },
  {
    name: 'noiseRipple',
    event: 'noise',
    kind: 'mesh',
    drawCalls: 1,
    configKey: 'vfx.noiseRipple.strength',
    note: 'A thin ring on the floor at the noise origin, growing to the noise radius and fading.',
  },
  {
    name: 'paperPickup',
    event: 'pickup',
    kind: 'mesh',
    drawCalls: 1,
    configKey: 'vfx.paperPickup.strength',
    note: 'A small scale-up where the page was picked up.',
  },
  {
    name: 'liftDoors',
    event: 'lift',
    kind: 'mesh',
    drawCalls: 2,
    configKey: 'vfx.liftDoors.strength',
    note: 'Two sliding boxes that part in the lift doorway.',
  },
  {
    name: 'rearrange',
    event: 'rearrange',
    kind: 'state',
    drawCalls: 0,
    configKey: 'vfx.rearrange.strength',
    note: 'Invisible: it marks the moment a wall moved, on state.rearrange.',
  },
];

/** The eleven names, in list order. */
export const EFFECT_NAMES = EFFECT_LIST.map((effect) => effect.name);

/**
 * One row by name.
 * @param {string} name
 * @returns {object|undefined}
 */
export function effectByName(name) {
  return EFFECT_LIST.find((effect) => effect.name === name);
}
