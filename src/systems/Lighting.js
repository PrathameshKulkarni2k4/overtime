import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * The lamp level for a clock time: the book's dim table, interpolated between
 * its rows. 100 percent at 8:14 pm, 80 at 10:30 pm, 60 at midnight, 45 at 2 am,
 * 30 at 4 am - and it stays at 30 to 9 am.
 * @param {number} minutes clock minutes since midnight
 * @returns {number} 0..1
 */
export function dimLevel(minutes) {
  const table = CONFIG.lighting.dimTable;
  if (minutes <= table[0].minutes) return table[0].level;
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1];
    const b = table[i];
    if (minutes <= b.minutes) {
      const t = (minutes - a.minutes) / (b.minutes - a.minutes);
      return a.level + (b.level - a.level) * t;
    }
  }
  return table[table.length - 1].level;
}

/* ------------------------------------------------------- Q11: the panels */

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * A deterministic 0..1 from a step number: the coin a dying panel tosses once
 * per stutter step. Pure, so a test can reproduce a night exactly.
 * @param {number} n
 * @returns {number} 0..1
 */
export function hash01(n) {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A small seeded random (mulberry32): the same seed always plays the same
 * night, so the order the panels die in is a property of the floor, not of the
 * run.
 * @param {number} seed
 * @returns {() => number} 0..1 each call
 */
export function seededRandom(seed) {
  let s = (Number.isFinite(seed) ? seed : 1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The shutdown: when each of a floor's panels dies, in clock minutes.
 *
 * The 8:14 pm cut is a sequence and not one fade - the night's span is cut into
 * one slot per panel that dies, each panel keeps its own time inside its slot
 * (a seeded jitter, so the deaths are not a metronome), and `minLit` panels are
 * left burning: the floor is never pitch black and the hum always has a source.
 *
 * @param {number} count how many panels the floor has
 * @param {{from?:number, to?:number, minLit?:number, first?:number, last?:number,
 *          seed?:number}} [opts] defaults: CONFIG.clock and CONFIG.lighting.shutdown
 * @returns {Array<number|null>} one entry per panel: the clock minute it dies,
 *          or null when it burns all night
 */
export function shutdownSchedule(count, opts = {}) {
  const cfg = CONFIG.lighting.shutdown;
  const from = opts.from ?? CONFIG.clock.startMinutes;
  const to = opts.to ?? CONFIG.clock.endMinutes;
  const minLit = opts.minLit ?? cfg.minLit;
  const first = opts.first ?? cfg.firstFraction;
  const last = opts.last ?? cfg.lastFraction;
  const rng = seededRandom(opts.seed ?? cfg.seed);

  const n = Math.max(0, Math.floor(count));
  const deathAt = new Array(n).fill(null);
  const deaths = Math.max(0, n - Math.max(0, minLit));
  if (deaths === 0) return deathAt;

  // Which panels go, in order: a seeded shuffle of the floor's own indices.
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const span = to - from;
  const gap = deaths > 1 ? (last - first) / (deaths - 1) : 0;
  for (let k = 0; k < deaths; k++) {
    const slot = deaths === 1 ? (first + last) / 2 : first + gap * k;
    const jitter = gap > 0 ? (rng() * 2 - 1) * 0.3 * gap : 0;
    deathAt[order[k]] = from + clamp01(slot + jitter) * span;
  }
  return deathAt;
}

/**
 * One panel's state at a clock minute.
 *   'lit'        burning, with the ordinary flicker
 *   'flickering' inside the dying window: it stutters, dropping out of the
 *                ceiling a frame at a time
 *   'dead'       out: no light, no glow, no hum
 * @param {number|null} deathAt the clock minute this panel dies, or null
 * @param {number} minutes clock minutes since midnight
 * @returns {'lit'|'flickering'|'dead'}
 */
export function panelStateAt(deathAt, minutes) {
  if (deathAt == null || !Number.isFinite(deathAt)) return 'lit';
  if (minutes >= deathAt) return 'dead';
  if (minutes >= deathAt - CONFIG.lighting.shutdown.dyingMinutes) return 'flickering';
  return 'lit';
}

/**
 * Which distance band a buzz is in: the loop is a positional voice and the mix
 * only measures a distance when it is started, so the buzz is restarted when
 * the player crosses a band edge rather than every frame. The edges are 1/r
 * steps of a few dB, so the volume still falls with the distance.
 * @param {number} distance metres from the camera to the panel
 * @returns {number} 0 for the closest band
 */
export function buzzBand(distance) {
  const bands = CONFIG.lighting.buzz.bands;
  if (!Number.isFinite(distance)) return 0;
  let i = 0;
  while (i < bands.length && distance > bands[i]) i++;
  return i;
}

/**
 * S1: the filing payoff's dim factor for a number of filed fields: one step
 * (CONFIG.lighting.filing.stepPerField) off the floor's lights for each field
 * filed, and it stops at CONFIG.lighting.filing.floor - the floor is dim, never
 * pitch black. 0 filed is 1 (nothing changes), 1 filed is 0.94, 5 filed or more
 * is 0.70.
 * @param {number} filed how many fields are filed
 * @returns {number} CONFIG.lighting.filing.floor .. 1
 */
export function filingDimFactor(filed) {
  const cfg = CONFIG.lighting.filing;
  const n = Number.isFinite(Number(filed)) ? Math.floor(Number(filed)) : 0;
  const steps = Math.min(cfg.maxFields, Math.max(0, n));
  return Math.max(cfg.floor, 1 - cfg.stepPerField * steps);
}

export class Lighting {
  /**
   * @param {THREE.Scene} scene
   * @param {{reduceFlicker?: boolean}} [options] reduceFlicker: the reduce
   *        flicker option (audit A-05) - the lamps hold a steady level instead
   *        of the sine-pair flicker. Game sets it from the settings store.
   */
  constructor(scene, { reduceFlicker = false } = {}) {
    const cfg = CONFIG.lighting;
    this.scene = scene;
    this.hemi = new THREE.HemisphereLight(0x8899aa, 0x0a0c10, cfg.hemiBase);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x404a56, cfg.ambientBase);
    scene.add(this.ambient);
    this.lamps = [];
    this.flickerTime = 0;
    this.level = 1;
    /** The room's light after the dead panels have stepped it down. */
    this.ambientLevel = 1;
    /** How many of this floor's panels are out. */
    this.deadCount = 0;
    /** The glowing diffuser mesh of the current floor (World.buildLightPanels). */
    this.panels = null;
    /** The one colour object updatePanels() writes; never allocated per frame. */
    this.panelColour = new THREE.Color(1, 1, 1);
    /** A-05: with this on the flicker is dropped; only the clock's dim is left. */
    this.reduceFlicker = Boolean(reduceFlicker);
    /** Q18: the panel the opening brought forward (planFirstPanel), or null. */
    this.firstPanelIndex = null;
    /**
     * S1: the filing payoff. How many fields are filed (clamped, see
     * CONFIG.lighting.filing.maxFields) and the factor they step the floor's
     * lights down by. 1 until a field is filed, so every number the Q11 tests
     * pin is the number they pinned.
     */
    this.filedFields = 0;
    this.filedFactor = 1;
  }

  /**
   * S1: a field was filed. The floor's lights step down one step (see
   * filingDimFactor), clamped at CONFIG.lighting.filing.floor.
   * @param {number} filed how many fields are filed now
   * @returns {number} the factor the floor's lights are multiplied by
   */
  setFiledFields(filed) {
    this.filedFactor = filingDimFactor(filed);
    this.filedFields = Math.min(CONFIG.lighting.filing.maxFields,
      Math.max(0, Number.isFinite(Number(filed)) ? Math.floor(Number(filed)) : 0));
    return this.filedFactor;
  }

  /**
   * The reduce flicker option (audit A-05).
   * @param {boolean} on true = steady lamps, no flicker
   */
  setReduceFlicker(on) {
    this.reduceFlicker = Boolean(on);
  }

  /**
   * Add a ceiling lamp. Every lamp carries its own phase (Q11): the flicker is
   * the same shape on all of them, a golden step out of step with the last, so
   * two panels never pulse together.
   * @returns {object} the lamp record
   */
  addLamp(x, z, intensity = 45, distance = 18, decay = 2) {
    const cfg = CONFIG.lighting;
    const lamp = new THREE.PointLight(0xffe2b0, intensity, distance, decay);
    lamp.position.set(x, 2.7, z);
    this.scene.add(lamp);
    const index = this.lamps.length;
    this.lamps.push({
      light: lamp,
      base: intensity,
      seed: (index * cfg.flickerPhaseStep) % (Math.PI * 2),
      state: 'lit',
      deathAt: null,
      factor: 1,
      glow: 1,
      panelValue: -1,
    });
    return this.lamps[index];
  }

  /**
   * Plan this floor's shutdown: one panel after another, spread over the night
   * (see shutdownSchedule). Game calls it from applyLamps, once per floor.
   * @param {number} [count] how many panels to plan for; defaults to the lamps
   * @returns {Array<number|null>} the death minute of each panel
   */
  planShutdown(count = this.lamps.length) {
    const deathAt = shutdownSchedule(count);
    this.lamps.forEach((lamp, i) => {
      lamp.deathAt = deathAt[i] ?? null;
      lamp.state = 'lit';
      lamp.panelValue = -1;
    });
    // Q18: a fresh schedule has no panel brought forward yet; Game's
    // armFirstPanel()/applyLamps() re-arms the opening's beat if it is still due.
    this.firstPanelIndex = null;
    return deathAt;
  }

  /**
   * Q18: the first panel. Bring one panel's death forward to `minutes`, so the
   * opening minute has a beat of its own without touching the night's plan.
   *
   * Which one: the panel whose scheduled death comes first, i.e. the one
   * shutdownSchedule() was going to take first anyway. It dies early and the
   * rest of the schedule is left exactly as planShutdown() wrote it - the same
   * panels die over the night, the same panels burn all night (minLit holds),
   * and every other panel keeps its own minute. Nothing here calls
   * shutdownSchedule() again and no number in CONFIG.lighting.shutdown moves,
   * so the Q11 schedule and its tests are the same schedule.
   *
   * The panel keeps its own dying window: it is `dyingMinutes` of clock before
   * `minutes` that it starts to stutter, so a minute that is closer than that
   * to the start of the night has the panel stuttering from the first frame
   * and then going out - which is what the opening wants.
   *
   * @param {number} minutes the clock minute the panel should die at
   * @returns {number|null} the panel's index, or null when no panel can be
   *          brought forward (a floor where every panel burns all night)
   */
  planFirstPanel(minutes) {
    if (!Number.isFinite(minutes)) return null;
    let pick = -1;
    let first = Infinity;
    this.lamps.forEach((lamp, i) => {
      if (lamp.deathAt == null || !Number.isFinite(lamp.deathAt)) return;
      if (lamp.deathAt < first) {
        first = lamp.deathAt;
        pick = i;
      }
    });
    if (pick < 0) return null;
    this.lamps[pick].deathAt = minutes;
    this.lamps[pick].panelValue = -1;
    this.firstPanelIndex = pick;
    return pick;
  }

  /**
   * Hand the floor's glowing panels to the lighting: from here a dead panel's
   * diffuser goes dark with its light.
   * @param {THREE.InstancedMesh|null} mesh the 'ceiling-light-panels' mesh
   */
  bindPanels(mesh) {
    this.panels = mesh || null;
    for (const lamp of this.lamps) lamp.panelValue = -1;
    this.updatePanels();
  }

  /**
   * The glow of each panel, 0..1, as the room's light is: a lit panel follows
   * its own flicker, a dead one is 0. Game pushes this to the light shafts.
   * @returns {number[]}
   */
  panelGlows() {
    return this.lamps.map((lamp) => lamp.glow);
  }

  /**
   * How far a dying panel drops out this stutter step: 1 = a normal frame, the
   * drop level = a frame where the tube has let go. The further into the dying
   * window, the more often it lets go.
   * @param {object} lamp
   * @param {number} minutes
   * @returns {number} 0..1 multiplier
   */
  stutter(lamp, minutes) {
    const shut = CONFIG.lighting.shutdown;
    const dying = Math.max(1e-6, shut.dyingMinutes);
    const progress = clamp01((minutes - (lamp.deathAt - dying)) / dying);
    const step = Math.floor(this.flickerTime * shut.stutterRate + lamp.seed * 3.1);
    return hash01(step) < progress * shut.dropoutChance ? shut.dropoutLevel : 1;
  }

  /**
   * Dim the floor for the clock's time, with the sine-pair flicker on top.
   *
   * With reduce flicker on (audit A-05) the sine pair is not applied: the lamp
   * holds cfg.flickerBase, which is the flicker's own mean, so the room keeps
   * the brightness it averages and the clock's smooth dim is the only change
   * left on screen. A dying panel does not stutter either: it holds its level
   * and then it is simply out.
   *
   * Q11: each lamp is its own panel - it has its own phase, and it dies at its
   * own clock minute. Every panel that is out steps the room's light down by
   * CONFIG.lighting.shutdown.ambientStep, and its diffuser stops glowing.
   *
   * @param {number} dt seconds
   * @param {number} minutes clock minutes since midnight (Clock.minutes)
   */
  update(dt, minutes) {
    const cfg = CONFIG.lighting;
    const shut = cfg.shutdown;
    this.flickerTime += dt;
    this.level = dimLevel(minutes);

    let dead = 0;
    for (const lamp of this.lamps) {
      const state = panelStateAt(lamp.deathAt, minutes);
      lamp.state = state;
      let factor;
      if (state === 'dead') {
        factor = 0;
        dead++;
      } else if (this.reduceFlicker) {
        factor = cfg.flickerBase;
      } else {
        const phase = this.flickerTime * cfg.flickerRate + lamp.seed;
        factor = cfg.flickerBase
          + cfg.flickerDepth * Math.sin(phase) * Math.sin(phase * 0.37);
        if (state === 'flickering') factor *= this.stutter(lamp, minutes);
      }
      lamp.factor = factor;
      // S1: the filing payoff multiplies the whole floor - the lamps and the
      // room light alike - by filedFactor (1 until a field is filed).
      lamp.light.intensity = lamp.base * factor * this.level * this.filedFactor;
      lamp.glow = state === 'dead' ? 0 : clamp01(factor * this.level * this.filedFactor);
    }

    this.deadCount = dead;
    this.ambientLevel = this.level * this.filedFactor
      * Math.max(shut.ambientFloor, 1 - shut.ambientStep * dead);
    this.hemi.intensity = cfg.hemiBase * this.ambientLevel;
    this.ambient.intensity = cfg.ambientBase * this.ambientLevel;
    this.updatePanels();
  }

  /**
   * Write each panel's glow into the diffuser mesh: the instance colour is a
   * multiplier on the lamp colour (1 = a lit tube, 0 = a dead one), so a panel
   * that has died stops glowing without a second draw call. Only the panels
   * whose glow actually moved are written.
   */
  updatePanels() {
    const mesh = this.panels;
    if (!mesh || !mesh.instanceColor) return;
    const count = Math.min(this.lamps.length, mesh.count ?? 0);
    let changed = false;
    for (let i = 0; i < count; i++) {
      const lamp = this.lamps[i];
      const glow = lamp.state === 'dead' ? 0 : lamp.glow;
      if (Math.abs(glow - lamp.panelValue) < 0.002) continue;
      lamp.panelValue = glow;
      this.panelColour.setScalar(glow);
      mesh.setColorAt(i, this.panelColour);
      changed = true;
    }
    if (changed) mesh.instanceColor.needsUpdate = true;
  }
}
