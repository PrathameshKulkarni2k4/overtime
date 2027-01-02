/**
 * src/vfx — the effects layer of Overtime (M4).
 *
 * Eleven effects, each started by a game event and never by a random timer:
 *   lamp flicker, light shaft cones, dust motes, the torch beam, fog thickening
 *   with the clock, the caught cut, the respawn fade, the noise ripple, the
 *   paper pickup, the lift doors, the rearrangement (invisible).
 * The list, with each effect's event, draw-call cost and config key, is
 * EFFECT_LIST in ./effects.js.
 *
 * Usage, from the wiring (Game.js):
 *
 *   import { Effects } from './vfx/index.js';
 *   this.vfx = Effects.create(this.scene, CONFIG);
 *   // after loadFloor() built the floor:
 *   this.vfx.attachFloor({ number, lamps, bounds });
 *   // once per frame, after lighting and the clock:
 *   this.vfx.update(dt, { camera: this.player.camera, torchOn: this.torch.on,
 *                         clockProgress: this.clock.progress });
 *   // on the game events:
 *   this.vfx.trigger('noiseRipple', { x, z, radius });
 *
 * Every effect is a no-op while disabled: `setEnabled(false)` hides the meshes
 * and pins both overlay values to 0, and the game is fully playable.
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { resolveVfxConfig } from './defaults.js';
import { EFFECT_LIST, EFFECT_NAMES, effectByName } from './effects.js';
import { fogDensity } from './fog.js';
import { buildLightShafts } from './lightShaft.js';
import { buildDustMotes, dustBounds } from './dustMotes.js';
import { buildTorchBeam } from './torchBeam.js';
import { buildNoiseRipple } from './noiseRipple.js';
import { buildPaperPickup } from './paperPickup.js';
import { buildLiftDoors } from './liftDoors.js';
import { Overlays } from './overlays.js';

/**
 * A lamp given as a cell ({cx,cz}) or as world metres ({x,z}) to a world point.
 * @param {Array<object>} lamps
 * @param {number} cell metres per grid cell
 * @param {number} apexHeight the y of the cone's apex when the lamp gives none
 * @returns {Array<{x:number,y:number,z:number}>}
 */
export function normalizeLamps(lamps, cell, apexHeight) {
  const out = [];
  for (const lamp of lamps || []) {
    if (!lamp) continue;
    const x = typeof lamp.x === 'number'
      ? lamp.x
      : (typeof lamp.cx === 'number' ? (lamp.cx + 0.5) * cell : null);
    const z = typeof lamp.z === 'number'
      ? lamp.z
      : (typeof lamp.cz === 'number' ? (lamp.cz + 0.5) * cell : null);
    if (x === null || z === null) continue;
    out.push({ x, y: typeof lamp.y === 'number' ? lamp.y : apexHeight, z });
  }
  return out;
}

export class Effects {
  /**
   * @param {THREE.Scene} scene
   * @param {object} [config] the CONFIG object; its `vfx` block overrides the defaults
   */
  constructor(scene, config = CONFIG) {
    this.scene = scene;
    this.config = config;
    this.cfg = resolveVfxConfig(config);
    this.enabled = this.cfg.enabled !== false;
    this.time = 0;

    /** The caught cut and respawn fade, 0..1. Read by the UI worker's overlay. */
    this.overlay = { caughtCut: 0, respawnFade: 0 };
    /** Event pulses, 0..1, and the values the wiring may read. */
    this.state = {
      lampFlicker: 0,
      lightShaft: 0,
      dustMotes: 0,
      rearrange: 0,
      fog: 0,
      torch: 0,
      clockProgress: 0,
    };

    this.overlays = new Overlays(this.cfg);
    /** name -> { value, seconds } for the pulses a trigger raises. */
    this.pulses = new Map();

    this.group = new THREE.Group();
    this.group.name = 'vfx';
    if (scene) scene.add(this.group);

    // The event effects, built once: each is hidden until its event fires.
    this.torch = buildTorchBeam(this.cfg.torchBeam);
    this.ripple = buildNoiseRipple(this.cfg.noiseRipple);
    this.paper = buildPaperPickup(this.cfg.paperPickup);
    this.doors = buildLiftDoors(this.cfg.liftDoors);
    this.group.add(this.torch.object, this.ripple.object, this.paper.object, this.doors.object);

    // The room's two effects, built by attachFloor().
    this.room = null;
    this.roomGroup = null;

    this.silence();
    this.applyEnabled();
  }

  /**
   * The factory the wiring calls.
   * @param {THREE.Scene} scene
   * @param {object} [config]
   * @returns {Effects}
   */
  static create(scene, config = CONFIG) {
    return new Effects(scene, config);
  }

  /**
   * The same factory, reachable on an instance too, so the whole surface the
   * wiring uses is one object: create, attachFloor, update, trigger,
   * setEnabled, dispose.
   * @param {THREE.Scene} scene
   * @param {object} [config]
   * @returns {Effects} a new effects layer
   */
  create(scene, config = this.config) {
    return Effects.create(scene, config);
  }

  /**
   * Build the room's effects for a floor: the light shaft cones under its lamps
   * and the dust motes in its air. Calling it again replaces the last floor's.
   * @param {{number?:number, lamps?:Array<{cx?:number,cz?:number,x?:number,z?:number}>,
   *          bounds?:{minX:number,maxX:number,minZ:number,maxZ:number}}} [floor]
   * @returns {object|null} the room's built effects
   */
  attachFloor(floor = {}) {
    this.detachFloor();

    const cell = (this.config && this.config.cell) || 2;
    const lamps = normalizeLamps(floor.lamps, cell, this.cfg.lightShaft.height);
    const bounds = dustBounds(lamps, this.cfg.dustMotes, floor.bounds);

    const group = new THREE.Group();
    group.name = 'vfx-room';

    const shafts = lamps.length > 0 ? buildLightShafts(lamps, this.cfg.lightShaft) : null;
    if (shafts) group.add(shafts.object);

    const dust = buildDustMotes(bounds, this.cfg.dustMotes, floor.number ?? 1);
    group.add(dust.object);

    if (this.scene) this.scene.add(group);
    group.visible = this.enabled;

    this.roomGroup = group;
    this.room = { number: floor.number ?? null, lamps, bounds, shafts, dust, group };

    shafts?.setStrength(this.cfg.lightShaft.strength);
    dust.setStrength(this.cfg.dustMotes.strength);
    return this.room;
  }

  /** Take the room's effects out of the scene and free them. */
  detachFloor() {
    if (!this.room) return;
    if (this.room.shafts) this.room.shafts.dispose();
    this.room.dust.dispose();
    if (this.roomGroup) {
      this.scene?.remove(this.roomGroup);
      this.roomGroup.clear();
    }
    this.room = null;
    this.roomGroup = null;
  }

  /**
   * Q11: the glow of each panel of the floor, 0..1, in the floor's lamp order.
   * The light shaft under a panel that has died goes out with it; the room is
   * still one draw call, because the cones are one mesh and the glow is their
   * own vertex colour.
   * @param {number[]} glows one value per lamp
   * @returns {Effects} this
   */
  setLampGlows(glows) {
    if (!Array.isArray(glows) || !this.room?.shafts) return this;
    glows.forEach((value, i) => this.room.shafts.setLampGlow(i, value));
    return this;
  }

  /**
   * Raise an effect from a game event. Never called on a timer.
   * @param {string} name one of EFFECT_NAMES
   * @param {object} [opts] the event's own numbers: a position, a radius, a direction
   * @returns {boolean} true when the effect was raised
   */
  trigger(name, opts = {}) {
    if (!this.enabled) return false;
    if (!effectByName(name)) return false;

    switch (name) {
      case 'lampFlicker':
        this.pulse(name, this.cfg.lampFlicker.seconds);
        return true;
      case 'lightShaft':
        this.pulse(name, this.cfg.lightShaft.seconds);
        return true;
      case 'dustMotes':
        this.pulse(name, this.cfg.dustMotes.seconds);
        return true;
      case 'rearrange':
        this.pulse(name, this.cfg.rearrange.seconds);
        return true;
      case 'fog':
        this.pulse(name, this.cfg.fog.seconds);
        return true;
      case 'torchBeam':
        this.torch.setStrength(typeof opts.intensity === 'number' ? opts.intensity : 1);
        return true;
      case 'caughtCut':
        this.overlays.triggerCaught();
        return true;
      case 'respawnFade':
        this.overlays.triggerRespawn();
        return true;
      case 'noiseRipple':
        this.ripple.trigger(opts);
        return true;
      case 'paperPickup':
        this.paper.trigger(opts);
        return true;
      case 'liftDoors':
        this.doors.trigger(opts);
        return true;
      default:
        return false;
    }
  }

  /** Start (or restart) a decaying pulse for one of the state effects. */
  pulse(name, seconds) {
    this.pulses.set(name, { value: 1, seconds: Math.max(0, seconds) });
  }

  /**
   * One frame. Safe to call with no state at all: every field is optional.
   * @param {number} dt seconds
   * @param {{camera?:THREE.Camera, torchOn?:boolean, clockProgress?:number,
   *          noise?:{level:number, origin:{x:number,z:number}},
   *          playerPos?:{x:number,z:number}}} [state]
   * @returns {Effects} this
   */
  update(dt, state = {}) {
    if (!this.enabled) {
      this.silence();
      return this;
    }

    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.time += step;

    // Run the pulses down.
    for (const [name, pulse] of this.pulses) {
      pulse.value = pulse.seconds > 0 ? Math.max(0, pulse.value - step / pulse.seconds) : 0;
      if (pulse.value <= 0) this.pulses.delete(name);
    }
    this.state.lampFlicker = this.pulseValue('lampFlicker');
    this.state.lightShaft = this.pulseValue('lightShaft');
    this.state.dustMotes = this.pulseValue('dustMotes');
    this.state.rearrange = this.pulseValue('rearrange');

    // The screen overlays.
    this.overlays.update(step);
    this.overlay.caughtCut = this.overlays.caughtCut;
    this.overlay.respawnFade = this.overlays.respawnFade;

    // Fog thickens with the clock.
    if (typeof state.clockProgress === 'number') this.state.clockProgress = state.clockProgress;
    const density = fogDensity(this.state.clockProgress, this.cfg.fog)
      + this.pulseValue('fog') * this.cfg.fog.maxDensity * 0.5;
    this.state.fog = density;
    if (this.scene && this.scene.fog && typeof this.scene.fog.density === 'number') {
      this.scene.fog.density = density;
    }

    // The torch beam follows the camera.
    const torchOn = typeof state.torchOn === 'boolean' ? state.torchOn : this.state.torch > 0;
    this.state.torch = torchOn ? 1 : 0;
    this.torch.setStrength(torchOn ? 1 : 0);
    if (torchOn) this.torch.follow(state.camera);
    this.torch.update(step, this.time);

    // The room: shafts scroll, the motes drift.
    if (this.room) {
      const shaftFlare = 1 + this.cfg.lightShaft.flareGain * this.state.lightShaft;
      this.room.shafts?.setStrength(this.cfg.lightShaft.strength * shaftFlare);
      this.room.shafts?.update(step, this.time);
      this.room.dust.puff(this.state.dustMotes);
      this.room.dust.setStrength(this.cfg.dustMotes.strength);
      this.room.dust.update(step, this.time);
    }

    // The event effects.
    this.ripple.update(step);
    this.paper.update(step);
    this.doors.update(step);

    return this;
  }

  /**
   * The two screen overlay values, as a copy the UI worker can read.
   * @returns {{caughtCut:number, respawnFade:number}} both 0..1
   */
  getOverlay() {
    return { caughtCut: this.overlay.caughtCut, respawnFade: this.overlay.respawnFade };
  }

  /** The current value of a pulse, 0..1. */
  pulseValue(name) {
    return this.pulses.get(name)?.value ?? 0;
  }

  /**
   * Turn every effect on or off. Off is a real no-op: nothing draws, no timer
   * runs, both overlay values are 0, and the game plays exactly as before.
   * @param {boolean} value
   * @returns {boolean} the new state
   */
  setEnabled(value) {
    this.enabled = Boolean(value);
    this.applyEnabled();
    if (!this.enabled) this.silence();
    return this.enabled;
  }

  /** Make the object tree match `this.enabled`. */
  applyEnabled() {
    this.group.visible = this.enabled;
    if (this.roomGroup) this.roomGroup.visible = this.enabled;
  }

  /** Pin everything to its off state, without touching the config. */
  silence() {
    this.overlays.reset();
    this.overlay.caughtCut = 0;
    this.overlay.respawnFade = 0;
    this.pulses.clear();
    this.state.lampFlicker = 0;
    this.state.lightShaft = 0;
    this.state.dustMotes = 0;
    this.state.rearrange = 0;
    this.state.fog = 0;
    this.state.torch = 0;

    this.torch.setStrength(0);
    this.torch.object.visible = false;
    this.ripple.setStrength(0);
    this.ripple.object.visible = false;
    this.paper.setStrength(0);
    this.paper.object.visible = false;
    this.doors.setStrength(0);
    this.doors.object.visible = false;

    this.room?.shafts?.setStrength(0);
    this.room?.dust?.setStrength(0);
  }

  /** Take the whole effects layer out of the scene and free its GPU memory. */
  dispose() {
    this.detachFloor();
    this.torch.dispose();
    this.ripple.dispose();
    this.paper.dispose();
    this.doors.dispose();
    this.scene?.remove(this.group);
    this.group.clear();
    this.overlays.reset();
    this.overlay.caughtCut = 0;
    this.overlay.respawnFade = 0;
    this.enabled = false;
  }
}

/** Convenience factory, the same object Effects.create() returns. */
export function createEffects(scene, config = CONFIG) {
  return Effects.create(scene, config);
}

export {
  EFFECT_LIST,
  EFFECT_NAMES,
  effectByName,
  fogDensity,
  resolveVfxConfig,
};
export { VFX_DEFAULTS } from './defaults.js';

export default Effects;
