import * as THREE from 'three';
import { CONFIG, difficultyMultipliers } from '../config.js';
import { Loop } from './Loop.js';
import { Input } from './Input.js';
import { EventBus } from './EventBus.js';
import { World, FLOORS, FLOORS_NIGHT_2 } from '../world/World.js';
import { Props } from '../world/Props.js';
import { createRearrangeState } from '../world/Rearrange.js';
import {
  cellOfPoint,
  rearrangesOnFloor,
  rearrangeStep,
} from '../world/RearrangeGuard.js';
import { Player } from '../player/Player.js';
import { NoiseField } from '../player/NoiseField.js';
import { Interact } from '../player/Interact.js';
import { Torch } from '../player/Torch.js';
import { Hiding } from '../player/Hiding.js';
import { Manager, escalatedRoute, advanceStepTimer } from '../entities/Manager.js';
import { Lighting, buzzBand } from '../systems/Lighting.js';
import { Clock, NightTimer, recordBestTime } from '../systems/Clock.js';
import { Lift, LIFT_STATE } from '../systems/Lift.js';
import { createTaskSystem, TASK_ORDER, TASK_ORDER_NIGHT_2 } from '../systems/TaskSystem.js';
import { createNoteSystem, doneFloors } from '../systems/Notes.js';
import { pickEnding, inCornerOffice } from '../systems/Endings.js';
import { NightRecord, recordView } from '../systems/NightRecord.js';
import { drawerIndex, drawerLoot, drawerItemId, DRAWER_ID_PREFIX, runSeed } from '../systems/DrawerLoot.js';
import { readRemember, writeRemember, defaultStorage } from '../systems/Remember.js';
import { readSave, writeSave, clearSave } from '../systems/NightSave.js';
import { objectiveFloor } from '../systems/ObjectiveFloor.js';
import { currentGoal, guideAim, guideMarkerPlacement, guideVisible } from '../systems/Guide.js';
import { buildGuideMarker } from '../vfx/GuideMarker.js';
import { openingStart, openingPose } from '../vfx/openMove.js';
import { buildLiftLight } from '../vfx/liftLight.js';
import { nextLatch, holdingFor } from '../systems/InteractMode.js';
import { createBench, formatBench } from '../render/bench.js';
import { Hud } from '../ui/Hud.js';
import { EmailPanel } from '../ui/EmailPanel.js';
import { STRINGS, taskKeysFor, filedEmailKey } from '../ui/strings.js';
import { createSound, duckAmount, distanceBetween, panFor, directionFor, RECIPES } from '../audio/index.js';
import { createMaterialLibrary, applyMaterials } from '../art/index.js';
import { Effects } from '../vfx/index.js';
import {
  createRenderer,
  describeRenderer,
  createFog,
  createBackground,
  createPostChain,
  createFrameTimer,
  applyQuality,
  chooseBootQuality,
  createAdaptiveQuality,
  resizePipeline,
} from '../render/index.js';

/**
 * The cues that are captioned only when the subtitle line is free. The player's
 * own footsteps land every 1.4 m, so they must never caption over the Manager's
 * footsteps, a lift, a phone or a task (audit A-12).
 *
 * Q12: the building's night sounds join them - the air, the rain, a far printer,
 * a door on another floor, a lift you are not standing at, and the desk phone -
 * so a quiet cue never takes the line off the Manager.
 */
const QUIET_CUES = new Set([
  'footstep_carpet',
  // Q12: the night sounds, and the desk phone that rings on its own timer.
  'hvac_hum',
  'rain_glass',
  'printer_far',
  'door_far',
  'lift_ding_far',
  'phone_ring',
]);

/**
 * The cue each task object makes when the hold on it completes (audit A-12),
 * one entry per task in TASK_ORDER. The printer is the one exception: its cue
 * is played by the interact system when the hold on it starts (onInteract), so
 * it is not listed here and is not played twice.
 *
 * Q4: the signature was the missing row. The pad is signed in the corner
 * office and the hold on it made no sound at all, so the last task of the night
 * had no cue and no caption. The pen coming down on the sheet is the stamp
 * recipe's short low thud and paper snap (the sound list is 13 cues, so it is
 * the same recipe the stamp task uses, not a fourteenth one).
 */
const TASK_CUES = { file: 'keyboard', stamp: 'stamp', signature: 'stamp' };

/**
 * Q9: the same table for the Annexe's five. The theatre table is the server's
 * type and beeps through its hold (the 'beep' event, below), and the dispensary
 * counter is the printer's type: its cue plays when the hold starts, in
 * onInteract(). The three left make a cue when their hold completes.
 */
const TASK_CUES_NIGHT_2 = { triage: 'stamp', trolley: 'keyboard', records: 'stamp' };

/**
 * Q9: which building each night is. Night 1 is the office (FLOORS, the five
 * floors World.js keys 1-5); night 2 is the Annexe, the hospital wing Q8 laid
 * out in src/world/layouts/night2/ and World.js exports as FLOORS_NIGHT_2. Both
 * tables are keyed 1-5 and hold the same entry shape, so loadFloor() reads a
 * night's floors through floorsFor() and nothing else changes.
 */
export const NIGHT_FLOORS = { 1: FLOORS, 2: FLOORS_NIGHT_2 };

/**
 * The five floors of a night: night 2 is the Annexe, anything else is the office.
 * @param {number} [night] the night the player picked at the title
 * @returns {object} a { map, patrol, ...meta } table keyed 1-5
 */
export function floorsFor(night = 1) {
  return NIGHT_FLOORS[normaliseNight(night)];
}

/** The localStorage key the picked night is kept under (CONFIG.night.storageKey). */
export const NIGHT_STORAGE_KEY = CONFIG.night.storageKey;

/**
 * A night number as the game uses it: 2 is the Annexe, anything else is night 1.
 * @param {unknown} value what was in storage, or what a button carried
 * @returns {number} 1 or 2
 */
export function normaliseNight(value) {
  return Number(value) === CONFIG.night.annexe ? CONFIG.night.annexe : CONFIG.night.default;
}

/**
 * The night the player last picked, read once at boot. With no key, a corrupt
 * value, a night this build does not have, or a storage that throws, the night
 * is the default - night 1, the office.
 * @param {{getItem: Function}|null} [storage] localStorage, or a test double
 * @returns {number} 1 or 2
 */
export function readNight(storage) {
  if (!storage || typeof storage.getItem !== 'function') return CONFIG.night.default;
  try {
    const raw = storage.getItem(NIGHT_STORAGE_KEY);
    if (raw === null || raw === undefined) return CONFIG.night.default;
    const value = Number(raw);
    if (!Number.isFinite(value)) return CONFIG.night.default;
    if (value < CONFIG.night.min || value > CONFIG.night.max) return CONFIG.night.default;
    return normaliseNight(value);
  } catch {
    return CONFIG.night.default;
  }
}

/**
 * Write the picked night down. A blocked or full storage must never break the
 * title screen, so a throw is swallowed and the night in force is returned.
 * @param {{setItem: Function}|null} [storage]
 * @param {number} night 1 or 2
 * @returns {number} the night now in force
 */
export function writeNight(storage, night) {
  const value = normaliseNight(night);
  if (!storage || typeof storage.setItem !== 'function') return value;
  try {
    storage.setItem(NIGHT_STORAGE_KEY, String(value));
  } catch {
    // the choice still holds for this session; it just is not remembered
  }
  return value;
}

/**
 * Q5: the vfx triggers that are motion. With the reduceMotion option on, these
 * are never raised - the caught cut and the respawn fade are the two the
 * effects layer has (src/vfx/effects.js). This build has no camera shake to
 * list here; if one is added, its trigger name belongs in this set.
 */
const MOTION_VFX = new Set(['caughtCut', 'respawnFade']);

/** A desk phone rings at scripted times (DESIGN.md, noise table): one ring every
 *  this many game minutes, with an 18 m noise where it stands. S2: a drawer's
 *  phone rings with the same radius, through the same NoiseField - the test in
 *  tests/drawer-loot-s2.test.js reads this number. */
const PHONE_RING_MINUTES = 45;
export const PHONE_NOISE_RADIUS = 18;

/**
 * Q12: the building's night sounds, each on its own timer, in night seconds.
 * They are positional, quiet and occasional, the way the desk phone is, and
 * each one keeps off the two things it may never talk over (see
 * updateNightSounds): the Manager's footsteps, and the lift you are standing at.
 *
 *   every    seconds of the night between two of them
 *   first    the second of the night the first one is due
 *   hold     for a looped cue (the rain): how long one spell sounds, in seconds
 *   at       where on the floor the cue stands:
 *              'printer' the far desk printer's own placement
 *              'glass'   the glazed screens - the wall faces nearest the lift
 *              'shaft'   the lift on this floor: a door closing and a ding from
 *                        a floor you are not on, arriving down the shaft
 *   nearLift true when the cue comes out of the shaft: it is never played while
 *            the player is standing at the lift
 */
export const NIGHT_CUE_TIMERS = Object.freeze({
  printer_far: Object.freeze({ sound: 'printer_far', every: 41, first: 9, at: 'printer' }),
  rain_glass: Object.freeze({ sound: 'rain_glass', every: 47, first: 15, hold: 14, at: 'glass' }),
  door_far: Object.freeze({ sound: 'door_far', every: 53, first: 23, at: 'shaft', nearLift: true }),
  lift_ding_far: Object.freeze({ sound: 'lift_ding_far', every: 67, first: 34, at: 'shaft', nearLift: true }),
});

/** Q12: how long a night cue waits after one of his footsteps, in seconds. */
export const NIGHT_STEP_GUARD = 0.4;

/** Q12: how near the lift counts as standing at it, in metres. */
export const NIGHT_LIFT_CLEAR = 5;

/** Q12: how long the building's air stops when the power drops, in seconds. */
export const POWER_DROP_SECONDS = 0.9;

/** Q12: the HVAC's one stutter as it comes back, in seconds. */
export const POWER_DROP_STUTTER_SECONDS = 0.16;

/**
 * How near a lit lamp the player has to stand to hear its buzz, in metres.
 * Q11: the number lives in CONFIG.lighting.buzz with the distance bands the
 * loop is restarted on.
 */
const LAMP_BUZZ_RANGE = CONFIG.lighting.buzz.range;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    // Q9: where the settings, the remember line and the picked night are kept.
    // Read first, before anything is built, because the night decides which
    // building loadFloor() loads, which task chain the night runs and which
    // emails it hands out. With no key the night is 1, the office.
    this.storage = defaultStorage();
    this.night = readNight(this.storage);
    // The renderer, the fog and the background come from the render module
    // and its numbers from CONFIG.render (src/render/renderer.js).
    this.renderer = createRenderer(canvas, CONFIG.render, window.devicePixelRatio);
    this.scene = new THREE.Scene();
    this.scene.background = createBackground(CONFIG.render);
    this.scene.fog = createFog(CONFIG.render);

    this.noise = new NoiseField(CONFIG.noise.decayPerSecond);
    // Difficulty (M5): one table, read once, applied to noise, the Manager's
    // speed, the clock rate and the noise bar (applyDifficulty()). The setting
    // lives in the options store, which exists a few lines below.
    this.difficulty = difficultyMultipliers(CONFIG.difficulty.fallback);
    // Every noise the interact system makes (the work pulses and the task
    // object's own radius) carries the same multiplier as the player's, and
    // (Q20) is written on the night's record with its cause.
    this.scaledNoise = this.makeScaledNoise();
    this.props = new Props(this.scene);
    this.interact = new Interact(this.scene, [], this.scaledNoise);
    this.manager = new Manager(this.scene, [new THREE.Vector3()], this.floors()[CONFIG.building.firstFloor].map);
    this.lighting = new Lighting(this.scene);
    this.clock = new Clock();
    // Q5: the night's real duration - wall-clock seconds, not the building's
    // clock above. Started by startNight(), stopped by endNight().
    this.nightTimer = new NightTimer();
    // Q5: reduce motion, off until the settings store says otherwise. Read by
    // triggerVfx() below; set by applySetting('reduceMotion').
    this.reduceMotion = false;
    // The second night (twists.md 5): one line of state, read once, here, at
    // boot. With no key the night is exactly night 1.
    this.remember = readRemember(this.storage);
    // S2: the run's drawer seed - the night and the night count the save holds.
    this.drawerSeed = runSeed({ night: this.night, run: this.remember.nights });
    this.tasks = createTaskSystem(CONFIG, { night: this.remember.nights, nightId: this.night });
    // The car starts on the floor the last night left it on.
    this.lift = new Lift(CONFIG, { startFloor: this.remember.floor });
    // R1: the shaft sits on the lift cells of the night the player picked, so
    // on the Annexe the ding is at the Annexe's own lift and not the office's.
    // loadFloor() hands the table in again whenever the night changes.
    this.lift.setFloorTable(this.floors());
    // Q16: the car's light, flickering once as it passes each floor. The
    // counter is the lift's own state; this is only the lamp.
    this.liftLight = buildLiftLight(CONFIG);
    // The state the lift was in last frame, so a transition (the doors
    // shutting after their hold) can be told from a steady state.
    this.lastLiftState = this.lift.state;
    // The story's three flags. seenNotice and readRecord are set by the notes
    // (floor 1's notice, floor 2's back page); replied by the terminal only.
    this.flags = { seenNotice: false, readRecord: false, replied: false };
    this.notes = createNoteSystem({ night: this.remember.nights, nightId: this.night, flags: this.flags });
    this.hud = new Hud();
    this.paused = false;
    this.hud.onPause = () => {
      this.paused = true;
      if (document.exitPointerLock) document.exitPointerLock();   // QA BUG-10
      // No finger stays down across a pause: a stick held when the pause screen
      // opens would still be pushed when the player resumes.
      if (this.input) this.input.releaseAll();
      // The email panel is a hold on Tab; a pause puts it away with the rest.
      if (this.email) this.email.setVisible(false);
      // R6: the building's loops - the ambient bed, the HVAC and the rain - go
      // quiet under the pause screen. Nothing else is stopped: the Manager's
      // footsteps and the one-shot cues sound on a pause as they do without one.
      this.holdBuildingLoops(true);
    };
    this.hud.onResume = () => {
      this.paused = false;
      // R6: ...and come back to exactly the level they had.
      this.holdBuildingLoops(false);
      this.input.requestLock(this.canvas);
    };
    this.sound = createSound({
      onSubtitle: (line, info) =>
        this.hud.subtitle(line, { quiet: Boolean(info && QUIET_CUES.has(info.name)) }),
    });
    this.hud.frameStats = () => this.frameStats();
    this.settings = this.hud.settings;
    this.settings.subscribe((key, value) => this.applySetting(key, value));
    // The Manager's footstep cadence: counts down while he walks, restarts at
    // CONFIG.manager.stepSeconds for his state.
    this.managerStepTimer = 0;
    this.applyDifficulty();
    this.email = new EmailPanel();
    // Q15: holding Tab to read the mail clears the unread counter. The panel
    // itself owns no HUD: it says the mail was read, and Game is what knows
    // where the count lives.
    this.email.onRead = () => {
      if (this.hud) this.hud.clearUnread();
    };
    this.events = new EventBus();
    this.input = new Input();
    // The pause button on the touch layer (M6) asks the same question Esc asks:
    // it opens the pause screen, and closes it again if it is already up. The
    // title, the caught sheet and the ending still block it, as they do for Esc.
    this.input.onPause = () => {
      if (this.hud.pause.visible) this.hud.pause.hide();
      else if (this.hud.pause.canPause()) this.hud.pause.show();
    };
    // The render callback takes the frame delta: the post chain's grain clock
    // and the frame-time readout both need it.
    this.loop = new Loop({ update: (dt) => this.update(dt), render: (dt) => this.render(dt) });

    this.keycardLevel = CONFIG.keycard.startLevel;
    this.world = null;
    this.floorNumber = 0;
    this.floorName = '';
    this.map = this.floors()[CONFIG.building.firstFloor].map;
    this.liftFlash = 0;
    this.pageDropped = false;
    this.caughtTimer = 0;
    this.caughtLine = 0;
    // Q20: the night's record - what the run actually did (the fields filed
    // are the task system's, read at the ending). Written to as the night runs:
    // caught() counts the catches and the minutes the clock lost, and every
    // noise the player's own action makes is noted with its cause.
    this.nightRecord = new NightRecord();
    this.filedTasks = [];
    this.ended = false;
    // Twist 1: the floor the Manager's route was last built on, so his loop is
    // rebuilt only when he arrives on the player's floor, not every frame.
    this.managerBoundFloor = null;
    // Twist 1's tell: seconds this floor has gone without a swap, and whether
    // the settling line has been said.
    this.rearrangeStill = 0;
    this.rearrangeStopShown = false;
    this.bench = null;
    this.benchResult = null;
    this.interactLatch = false;   // holdToInteract: 'toggle' mode latch
    // The night has started once the title overlay is down: the cues that
    // belong to the night (a ringing phone, a buzzing lamp) wait for it.
    this.started = false;
    // Q18: the opening move - { elapsed, seconds, from, done } while the camera
    // is easing down from above the desk, and null once it has landed. The path
    // is src/vfx/openMove.js; Game is the one that writes it onto the camera.
    this.intro = null;
    // R4: true for exactly as long as that move is running, and the one thing
    // guideVisible reads to keep the arrow out of the opening shot. A skipped
    // move (a movement key) or a reduce-motion cut lands it on the same frame,
    // and finishOpeningMove clears the flag with it, so the guide is back at
    // once. It is separate from `intro` because the guide is asked at the top
    // of update(), before the move has been stepped for that frame.
    this.opening = false;
    // Q18: the first panel's beat - the clock minute one ceiling panel is due to
    // go out at, and whether it already has. Null until the move lands.
    this.firstPanelBeat = null;
    // The scripted desk phone: which ring is due, and the loop playing now.
    this.phoneRingIndex = 0;
    this.phoneRingTimer = 0;
    this.phoneHandle = null;
    // The lamp buzz loop, while the player stands under a lit lamp.
    this.lampBuzzHandle = null;
    // Q12: the building's night sounds. The night's own clock in seconds, one
    // { next } entry per timed cue, the guard that keeps them off the Manager's
    // footsteps, the looped cue sounding now (the rain spell), and the two
    // loops the building keeps running under the night (the ambient bed and
    // the HVAC, which the power drop stops for a moment).
    this.nightSeconds = 0;
    this.nightCueState = {};
    for (const key of Object.keys(NIGHT_CUE_TIMERS)) this.nightCueState[key] = { next: NIGHT_CUE_TIMERS[key].first };
    this.nightStepGuard = 0;
    this.nightHold = null;
    this.nightHoldTimer = 0;
    this.ambientHandle = null;
    this.hvacHandle = null;
    // Q12: how many panels were dead last frame (null on a floor's first frame,
    // which is a baseline and not a power cut), and where the power drop is.
    this.deadPanelsSeen = null;
    this.powerDropPhase = 'idle';
    this.powerDropTimer = 0;
    // Q11: which panel and which distance band the running loop was started
    // for, so it is restarted only when that changes.
    this.lampBuzzKey = null;
    // The hum bus level last sent to the sound system (the room's ambient
    // level: it steps down as the panels die).
    this.humLevel = 1;
    // The building's rearrangement: game seconds, the per-floor state, and the
    // scan timer that keeps the grid walk off most frames.
    this.gameSeconds = 0;
    this.rearrangeState = null;
    this.rearrangeScan = 0;
    this.caughtEl = document.getElementById('caught');
    this.caughtLineEl = document.getElementById('caught-line');

    this.player = new Player(this.scene, { x: 0, z: 0 });
    // The torch rides on the camera; the hiding spots are the current floor's.
    this.torch = new Torch(this.player.camera);
    this.hiding = new Hiding();

    // The look (M4): the post chain over the scene, the quality preset and the
    // frame-time readout. The HUD is the DOM layer over the canvas and is
    // never in the chain. The preset comes from the settings store when it has
    // a 'quality' key, otherwise from CONFIG.render.quality.
    this.post = createPostChain({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.player.camera,
      cfg: CONFIG.render,
    });
    this.frameTimer = createFrameTimer(CONFIG.render);
    this.preset = null;
    // Which preset to boot at: ?quality= in the URL, then the settings store's
    // 'quality' key when it has one, then CONFIG.render.quality - and a
    // software renderer (SwiftShader, llvmpipe) drops to CONFIG.render.adaptive
    // .dropTo straight away, because it cannot hold the frame budget at all.
    // src/render/adaptive.js has the rule; the numbers are in CONFIG.render.
    this.rendererName = describeRenderer(this.renderer);
    const boot = chooseBootQuality({
      settings: this.settings,
      cfg: CONFIG.render,
      search: typeof window !== 'undefined' && window.location ? window.location.search : '',
      rendererName: this.rendererName,
    });
    this.quality = boot.name;
    this.qualityReason = boot.reason;
    // The measured rule only runs when nothing asked for a preset by name.
    this.adaptive = boot.forced ? null : createAdaptiveQuality({ cfg: CONFIG.render, from: boot.name });
    this.applyQuality(this.quality);
    // Each key's state last frame, so a press can be told from a hold.
    this.keyState = new Map();
    this.interact.onComplete = (item) => this.onInteract(item);
    this.materials = createMaterialLibrary({ scale: 0.5 });
    this.vfx = Effects.create(this.scene, CONFIG);
    // The guide marker: a glowing arrow that floats ahead of the player and
    // points at the objective (maths in src/systems/Guide.js). It is not a
    // prop - no collision, no noise, no shadow - and it is hidden on the
    // title, the pause screen, the caught sheet and the ending.
    this.guideMarker = buildGuideMarker(CONFIG.guide);
    this.scene.add(this.guideMarker.object);
    this.guide = null;   // { goal, turn, distance }, refreshed every frame
    this.loadFloor(CONFIG.building.firstFloor, { atLift: false });

    this.applySetting('fov', this.settings.get('fov'));
    this.applySetting('reduceFlicker', this.settings.get('reduceFlicker'));
    this.applySetting('reduceMotion', this.settings.get('reduceMotion'));
    this.applySetting('headBob', this.settings.get('headBob'));
    this.deliverEmail(this.tasks.emailKey, { chime: false });
    // Q18: the first email is in the panel from boot, but it does not arrive
    // until the opening move lands - that is the moment the chime plays and the
    // unread badge comes up (finishOpeningMove). Nothing is unread on the title.
    if (this.hud && typeof this.hud.setUnread === 'function') this.hud.setUnread(0);
    this.hud.applyStaticText();
    // Q9: the how-to-play card, the objective lines and the ending all read the
    // night that is about to be played, so the HUD is told before the title is up.
    if (typeof this.hud.setNight === 'function') this.hud.setNight(this.night);
    if (this.remember.nights > 1 && typeof this.hud.setNightLine === 'function') {
      this.hud.setNightLine(this.remember.nights);
    }
    this.hud.setObjective(this.tasks.objectiveText);

    // A-09: the title screen starts on a click or on Enter/Space. It is a
    // button (index.html), so it also takes the focus when the page loads.
    this.overlay = document.getElementById('overlay');
    if (this.overlay) {
      this.overlay.addEventListener('click', () => this.startNight());
      // A tap is the phone's click, and on a touch device the night starts on
      // the pointerdown itself: no waiting out the browser's click delay, and
      // the click that follows lands on an overlay that is already down.
      this.overlay.addEventListener('pointerdown', () => {
        if (this.input && this.input.isTouch) this.startNight();
      });
      this.overlay.addEventListener('keydown', (event) => {
        if (!event) return;
        const isStart = event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar' || event.code === 'Space';
        if (!isStart) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();
        this.startNight();
      });
      if (typeof this.overlay.focus === 'function') this.overlay.focus();
    }
    this.bindNightPicker();
    // Q19: the night that was left unfinished, if there is one. It is read
    // once, here, and shown as the continue line beside the start button.
    // Pressing it resumes the night; starting a fresh one deletes it.
    this.save = readSave(this.storage);
    // R5: true only while startNight() is starting a night that applySave()
    // has just put back, so the record restored with the save is kept.
    this.resuming = false;
    if (this.hud && typeof this.hud.setContinueLine === 'function') this.hud.setContinueLine(this.save);
    this.bindContinueLine();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** The five floors of the night being played: the office, or the Annexe. */
  floors() {
    return floorsFor(this.night);
  }

  /**
   * Q9: the night picker at the title. Two buttons, one per night. The picker is
   * its own layer over the title overlay, so a press on a night never reaches the
   * overlay's own click: the player picks a night, then clicks the title to start.
   * @returns {number} how many of the two buttons were wired
   */
  bindNightPicker() {
    if (typeof document === 'undefined') return 0;
    let wired = 0;
    for (const night of [1, 2]) {
      const el = document.getElementById(`night-choice-${night}`);
      if (!el || typeof el.addEventListener !== 'function') continue;
      el.addEventListener('click', (event) => {
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        this.setNight(night);
      });
      wired += 1;
    }
    return wired;
  }

  /* ------------------------------------------------------------ Q19: the save
   * One small JSON object in localStorage (src/systems/NightSave.js, the key
   * and the numbers in CONFIG.save). Written when the night changes - a floor,
   * a task filed, the keycard, a note, the reply - and never every frame; the
   * clock is read off the night at that moment, not written as it ticks.
   * Deleted when the night ends and when a fresh one is started.
   */

  /**
   * Q19: the night as it stands, in the save's own shape. Null when there is
   * no night to write down - before the title is down, after the ending, or on
   * a Game-shaped object in a test that has no task chain.
   * @returns {object|null}
   */
  snapshotSave() {
    if (!this.tasks || typeof this.tasks.taskId !== 'string' || !this.tasks.taskId) return null;
    return {
      v: CONFIG.save.version,
      night: this.night,
      floor: this.floorNumber,
      taskId: this.tasks.taskId,
      filed: this.tasks.filedCount,
      keycard: this.keycardLevel,
      minutes: this.clock ? this.clock.minutes : CONFIG.clock.startMinutes,
      flags: {
        seenNotice: Boolean(this.flags && this.flags.seenNotice),
        readRecord: Boolean(this.flags && this.flags.readRecord),
        replied: Boolean(this.flags && this.flags.replied),
      },
      notes: this.notes && typeof this.notes.stages === 'object'
        ? this.notes.stages
        : { stages: {}, padSigned: false },
      remember: this.remember ? this.remember.nights : 0,
      runSeconds: this.nightTimer ? this.nightTimer.elapsedSeconds : 0,
      // R5: the night's record so far, so a night left and picked up again
      // carries one record across both sittings. A Game-shaped object in a
      // test with no record on it writes the untouched zeros.
      record: {
        caught: this.nightRecord ? this.nightRecord.caught : 0,
        minutesLost: this.nightRecord ? this.nightRecord.minutesLost : 0,
        peakNoise: this.nightRecord ? this.nightRecord.peakNoise : 0,
        loudest: this.nightRecord ? this.nightRecord.loudest : null,
      },
    };
  }

  /**
   * Q19: write the night down. Called at the moments the night changes - never
   * from update() - and a no-op before the title goes down and after the
   * ending, so the title screen never saves a night that was not played.
   * @returns {object|null} what was written, or null when nothing was
   */
  saveNight() {
    if (!this.started || this.ended) return null;
    const record = this.snapshotSave();
    if (!record) return null;
    return writeSave(this.storage, record);
  }

  /** Q19: delete the save - the night is over, or a fresh one has begun. */
  clearSavedNight() {
    return clearSave(this.storage);
  }

  /**
   * Q19: wire the continue line on the title. It is its own layer over the
   * title overlay (like the night picker), so a press on it never reaches the
   * overlay's click and never starts a fresh night.
   * @returns {boolean} true when the line was wired
   */
  bindContinueLine() {
    if (typeof document === 'undefined') return false;
    const el = document.getElementById('continue-night');
    if (!el || typeof el.addEventListener !== 'function') return false;
    el.addEventListener('click', (event) => {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      this.continueNight();
    });
    return true;
  }

  /**
   * Q19: pick the saved night up: the same night, the same floor, the same
   * task, the same clock, the same keycard, and the notes and flags that go
   * with them. The save is then rewritten by startNight() with the night
   * running, so a night that is picked up is a night that can be left again.
   * @returns {boolean} true when a night was resumed
   */
  continueNight() {
    const save = readSave(this.storage) || this.save;
    if (!save) {
      if (this.hud && typeof this.hud.setContinueLine === 'function') this.hud.setContinueLine(null);
      return false;
    }
    if (!this.applySave(save)) return false;
    this.save = null;
    if (this.hud && typeof this.hud.hideContinueLine === 'function') this.hud.hideContinueLine();
    // R5: this night's record is the one applySave() just put back, so
    // startNight() must not wipe it as it does for a fresh night.
    this.resuming = true;
    const started = this.startNight();
    this.resuming = false;
    return started;
  }

  /**
   * Q19: put a save's night back on the game, without starting it: the night
   * and its building, the task chain, the keycard, the clock, the flags, the
   * notes, the floor the player was on and the run timer so far.
   * @param {object} save a save from readSave()
   * @returns {boolean} true when the night was put back
   */
  applySave(save) {
    if (!save || typeof save !== 'object') return false;
    this.night = normaliseNight(save.night);
    writeNight(this.storage, this.night);
    // The remember line the title reads (the night count), then the two
    // systems built from it and from the night being played.
    this.remember = { ...this.remember, nights: save.remember };
    // S2: the seed follows the run the save was written in, so a night picked
    // up again has the drawers it had before it was left.
    this.refreshDrawerSeed();
    this.flags = { seenNotice: false, readRecord: false, replied: false, ...save.flags };
    this.notes = createNoteSystem({ night: this.remember.nights, nightId: this.night, flags: this.flags });
    this.notes.restore(save.notes);
    this.tasks = createTaskSystem(CONFIG, { night: this.remember.nights, nightId: this.night });
    this.tasks.restore({ taskId: save.taskId, filed: save.filed, replied: this.flags.replied });
    // What is filed, and what the keycard says: both follow the chain.
    this.filedTasks = this.tasks.tasks.slice(0, this.tasks.filedCount).map((task) => task.id);
    this.keycardLevel = save.keycard;
    this.clock.minutes = save.minutes;
    this.ended = false;
    // R5: the night's record comes back with the save, so the counters and the
    // ending after a continue show the whole night, not just the second
    // sitting. A v1 save written before R5 has no record on it: restore() reads
    // that as an untouched record, every counter at zero.
    if (this.nightRecord && typeof this.nightRecord.restore === 'function') {
      this.nightRecord.restore(save.record);
    }
    // The run timer carries on from the seconds it had when the night was left.
    if (this.nightTimer) this.nightTimer.resume(save.runSeconds);
    if (this.manager && typeof this.manager.resetLiftWait === 'function') this.manager.resetLiftWait();
    // The floor, and the player at its lift: the save does not hold a position,
    // so a resumed night starts where a lift arrives.
    this.loadFloor(save.floor, { atLift: true });
    if (this.email) this.email.receive(this.tasks.emailKey);
    if (this.hud) {
      if (typeof this.hud.setNight === 'function') this.hud.setNight(this.night);
      if (typeof this.hud.setUnread === 'function') this.hud.setUnread(0);
      if (typeof this.hud.setKeycard === 'function') this.hud.setKeycard(this.keycardLevel);
      this.hud.setObjective(this.tasks.objectiveText);
      if (this.remember.nights > 1 && typeof this.hud.setNightLine === 'function') {
        this.hud.setNightLine(this.remember.nights);
      }
    }
    this.events.emit('continue', { floor: save.floor, night: this.night });
    return true;
  }

  /**
   * Q9: pick a night at the title. The choice is written down (so the next boot
   * opens on it), and the building behind the title is rebuilt for it: the task
   * chain, the floor the player stands on, the first email, the objective, the
   * how-to-play card. Safe to call with the night already in force.
   * @param {number} night 1 the office, 2 the Annexe
   * @returns {boolean} true when the night changed
   */
  setNight(night) {
    const value = writeNight(this.storage, night);
    if (value === this.night) return false;
    this.night = value;
    // S2: the other night is another run, so its drawers are its own.
    this.refreshDrawerSeed();
    this.tasks = createTaskSystem(CONFIG, { night: this.remember.nights, nightId: value });
    // R2: the notes follow the building. The Annexe reads its own five, and a
    // night starts with none of them read, as it starts with nothing filed.
    this.notes = createNoteSystem({ night: this.remember.nights, nightId: value, flags: this.flags });
    // A night starts with nothing filed and no keycard, as a fresh boot does.
    this.filedTasks = [];
    // Q20: and with an untouched record - the catches, the minutes the clock
    // lost and the loudest noise belong to the night that was just replaced.
    if (this.nightRecord && typeof this.nightRecord.reset === 'function') this.nightRecord.reset();
    this.keycardLevel = CONFIG.keycard.startLevel;
    this.pageDropped = false;
    this.ended = false;
    if (this.manager && typeof this.manager.resetLiftWait === 'function') this.manager.resetLiftWait();
    if (this.email) this.email.receive(this.tasks.emailKey);
    // Q18: the inbox holds the night's first email again, and the badge waits:
    // it comes up with the chime, at the end of the opening move.
    if (this.hud) this.hud.setUnread(0);
    this.loadFloor(CONFIG.building.firstFloor, { atLift: false });
    if (this.hud) {
      if (typeof this.hud.setNight === 'function') this.hud.setNight(value);
      this.hud.setObjective(this.tasks.objectiveText);
      this.hud.setKeycard(this.keycardLevel);
    }
    this.events.emit('night', value);
    return true;
  }

  /**
   * The canvas changed size (or the preset changed its resolution scale): the
   * renderer and the composer's targets take the capped pixel ratio times the
   * preset's scale, the canvas keeps its CSS size.
   */
  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.view = resizePipeline(
      { renderer: this.renderer, post: this.post },
      w,
      h,
      window.devicePixelRatio,
      CONFIG.render,
      this.preset,
    );
    this.player.camera.aspect = w / h;
    this.player.camera.updateProjectionMatrix();
    return this.view;
  }

  /**
   * Switch quality preset: the renderer's shadow map, the torch's shadow, the
   * lamp budget and the post chain's passes all follow it, and the resolution
   * scale is re-applied.
   * @param {'low'|'medium'|'high'} name
   * @returns {object} the preset that is now in force
   */
  applyQuality(name) {
    const preset = applyQuality(
      {
        renderer: this.renderer,
        post: this.post,
        torchLight: this.torch.light,
        lamps: this.lighting.lamps,
      },
      name,
      CONFIG.render,
    );
    this.preset = preset;
    this.quality = preset.name;
    if (this.player && this.post) this.resize();
    return preset;
  }

  /**
   * One frame of the adaptive rule: measure the first
   * CONFIG.render.adaptive.sampleFrames frames and drop to
   * CONFIG.render.adaptive.dropTo when the median is over frameBudgetMs.
   * @param {number} dt seconds since the last frame
   * @returns {string|null} the preset it switched to, or null
   */
  checkAdaptiveQuality(dt) {
    if (!this.adaptive) return null;
    const dropTo = this.adaptive.push(dt);
    if (!dropTo) return null;
    this.qualityReason = 'measured-frame-time';
    this.applyQuality(dropTo);
    return dropTo;
  }

  /**
   * The frame-time readout the pause screen shows: the average frame time in
   * ms over the last CONFIG.render.frameSamples frames, the fps, the frame
   * budget and this frame's draw calls.
   * @returns {{frameMs:number, fps:number, budgetMs:number, drawCalls:number, drawCallBudget:number, withinBudget:boolean}}
   */
  /** ?bench=10 in the URL turns on the scripted frame-time window. */
  benchSecondsFromUrl() {
    if (typeof window === 'undefined' || !window.location) return 0;
    const match = /[?&]bench=(\d+(?:\.\d+)?)/i.exec(window.location.search || '');
    if (!match) return 0;
    const seconds = Number(match[1]);
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(60, seconds) : 0;
  }

  /**
   * The benchmark window: the camera sweeps the room while the frame deltas
   * are collected, then the result is logged and shown in the pause card.
   */
  updateBench(dt) {
    if (!this.bench || this.benchResult) return;
    if (this.player) this.player.yaw += 0.6 * dt;   // sweep the view
    if (!this.bench.push(dt)) return;
    this.benchResult = this.bench.result();
    const line = formatBench(this.benchResult);
    if (line && typeof console !== 'undefined') console.log(`[overtime] ${line} (${this.quality})`);
  }

  frameStats() {
    const out = { ...this.frameTimer.readout(), quality: this.quality };
    if (this.benchResult) out.bench = formatBench(this.benchResult);
    return out;
  }

  /**
   * R6: the pause screen's hold on the mix. `true` fades the building's loops -
   * the ambient bed, the HVAC and the rain - to silence; `false` brings each one
   * back to exactly the level it had. It is the whole of the pause's effect on
   * the sound system: the Manager's footsteps and the one-shot cues sound on a
   * pause exactly as they do without one, and the pause does not stop a voice
   * (stopAll would take the Manager's footsteps with it).
   *
   * Called from hud.onPause and hud.onResume, so it holds for every way the
   * screen opens - Esc, the pad, the touch pause button - and for a pause that
   * lands during the opening move or during a caught cut.
   *
   * @param {boolean} paused is the pause screen up?
   * @returns {boolean} true when the hold was applied to a sound system
   */
  holdBuildingLoops(paused) {
    if (!this.sound || typeof this.sound.setPaused !== 'function') return false;
    this.sound.setPaused(Boolean(paused));
    return true;
  }

  start() {
    this.loop.start();
  }

  /**
   * Start the night: take the title overlay down, take the pointer lock and let
   * the sound system start. Called by a click on the overlay and by Enter or
   * Space on it, so the night can be started from the keyboard (audit A-09).
   * Safe to call twice: only the first call does anything.
   * @returns {boolean} true when this call started the night
   */
  startNight() {
    if (!this.overlay || this.overlay.classList.contains('hidden')) return false;
    const benchSeconds = this.benchSecondsFromUrl();
    if (benchSeconds) this.bench = createBench({ seconds: benchSeconds });
    this.overlay.classList.add('hidden');
    // Q9: the night picker belongs to the title and goes down with it.
    if (this.hud && typeof this.hud.hideNightPicker === 'function') this.hud.hideNightPicker();
    // Q19: and so does the continue line.
    if (this.hud && typeof this.hud.hideContinueLine === 'function') this.hud.hideContinueLine();
    this.started = true;
    // R5: a night started from the title is a fresh night, so its record starts
    // at nothing - except a night picked up by continueNight(), whose record
    // applySave() has just put back (the whole night, both sittings).
    if (!this.resuming && this.nightRecord && typeof this.nightRecord.reset === 'function') {
      this.nightRecord.reset();
    }
    // Q5: the run starts here - the moment the title goes down.
    if (this.nightTimer) this.nightTimer.start();
    this.input.requestLock(this.canvas);
    this.sound.unlock();
    // Q12: the two loops the building keeps running under the night. The
    // handles are kept so the power drop can stop them for a moment.
    this.ambientHandle = this.sound.play('ambient_bed');
    this.hvacHandle = this.sound.play('hvac_hum');
    this.sound.play('hum');
    // Q19: starting a night clears the save it was left under and writes this
    // one down in its place - a fresh start leaves no old floor behind, and a
    // continued night is written back exactly as it was picked up.
    this.clearSavedNight();
    this.saveNight();
    // Q18: and the night starts with one move, not a cut - the camera comes
    // down to the seat, the clock lands on 8:14 pm with it, the first email
    // arrives then and the first panel goes out inside the first minute.
    this.beginOpeningMove();
    return true;
  }

  /**
   * Q18: the first minute begins here. The camera starts above and behind the
   * desk and eases down to the player's eye over CONFIG.intro.seconds; the
   * clock holds at 8:14 pm until it lands, the first email arrives with the
   * landing, and one ceiling panel is brought forward to die inside the first
   * minute.
   *
   * Nothing here blocks play: the night is simulated right through the move
   * (updateOpeningMove only writes the camera), it is fully playable the frame
   * the move lands, and a movement key lands it at once.
   *
   * @returns {object} the move now running
   */
  beginOpeningMove() {
    const cfg = CONFIG.intro;
    const camera = this.player && this.player.camera;
    // No camera, no move: a Game-shaped object in a test, or a build without a
    // player, simply has no opening to play (the night runs as it always did).
    if (!camera) {
      this.intro = null;
      this.opening = false;
      return null;
    }
    // Reduce motion (Q5) is the one option that makes this a cut: the move takes
    // no time, so the first frame after the title is already the seat.
    const seconds = this.reduceMotion ? 0 : Math.max(0, Number(cfg.seconds) || 0);
    this.intro = {
      elapsed: 0,
      seconds,
      from: openingStart(
        { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        this.player.yaw,
        cfg,
      ),
      done: false,
    };
    // R4: the move is running - the guide marker stays out of it.
    this.opening = true;
    // The title's fade is the stylesheet's own (--title-fade), and the badge
    // waits for the arrival below rather than sitting on the title screen.
    if (this.hud && typeof this.hud.setUnread === 'function') this.hud.setUnread(0);
    return this.intro;
  }

  /**
   * Q18: one frame of the opening move. The camera is written after the player
   * has been stepped, so the pose the move eases towards is the eye the player
   * is at this frame: walking or looking around during the move never leaves
   * the camera behind, and the hand-over at t = 1 is not a jump (openingPose at
   * t = 1 is exactly the pose Player.syncCamera just wrote).
   * @param {number} dt seconds
   * @returns {boolean} true while the move is still running
   */
  updateOpeningMove(dt) {
    const move = this.intro;
    if (!move || move.done) return false;
    // Skippable: a movement key (or the touch stick, or the pad) lands it now.
    if (this.openingMoveSkipped()) return this.finishOpeningMove();
    move.elapsed += Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (move.seconds <= 0 || move.elapsed >= move.seconds) return this.finishOpeningMove();
    const camera = this.player.camera;
    const pose = openingPose(move.elapsed / move.seconds, move.from, this.eyePose());
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.y = pose.yaw;
    camera.rotation.x = pose.pitch;
    return true;
  }

  /**
   * Q18: the pose the move eases down to - the eye the Player stands at this
   * frame, as Player.syncCamera() writes it: the eye height for standing,
   * crouching or hiding, plus the head bob, at the player's own position and
   * look.
   *
   * It is read from the player's state and not from the camera, because the
   * camera is the thing the move is writing: reading it back would make the
   * destination chase its own last frame.
   * @returns {{x:number, y:number, z:number, yaw:number, pitch:number}}
   */
  eyePose() {
    const player = this.player;
    const eye = player.hidden
      ? CONFIG.hiding.cameraHeight
      : player.crouching
        ? CONFIG.player.crouchEyeHeight
        : CONFIG.player.eyeHeight;
    const bob = Number.isFinite(player.bobOffset) ? player.bobOffset : 0;
    return {
      x: player.position.x,
      y: eye + bob,
      z: player.position.z,
      yaw: player.yaw,
      pitch: player.pitch,
    };
  }

  /**
   * Q18: has the player asked for the move to be over? The movement axis is the
   * one thing the brief names - a player who presses a movement key during the
   * move is not stuck waiting it out - and it is the same axis the keyboard,
   * the touch stick and the gamepad all feed, so the phone and the pad skip it
   * the same way.
   * @returns {boolean}
   */
  openingMoveSkipped() {
    const axis = this.input && this.input.moveAxis;
    if (!axis) return false;
    return Math.abs(axis.forward) > 0 || Math.abs(axis.strafe) > 0;
  }

  /**
   * Q18: the move has landed (or was skipped). The night is playable from this
   * frame: the clock starts its run at 8:14 pm, the first email arrives with
   * its chime and its unread badge, and the first ceiling panel is scheduled to
   * go out inside the first minute.
   * @returns {boolean} false - the move is over
   */
  finishOpeningMove() {
    const move = this.intro;
    if (!move || move.done) return false;
    move.done = true;
    this.intro = null;
    // R4: the move is over - the guide marker is free to show again, on this
    // frame (a skipped move counts as ended here too).
    this.opening = false;
    // The first email: the panel has held it since boot; this is the arrival
    // (the new-mail chime and the unread badge, Q15).
    if (this.tasks && this.tasks.emailKey) this.deliverEmail(this.tasks.emailKey);
    // The first panel: one of this floor's, inside the first minute.
    this.armFirstPanel();
    if (this.events && typeof this.events.emit === 'function') {
      this.events.emit('opening', { seconds: move.seconds });
    }
    return false;
  }

  /**
   * Q18: the first panel. The panel whose scheduled death comes first is the
   * one the opening brings forward: it dies CONFIG.intro.firstPanelSeconds
   * after the move lands, and every other panel keeps the minute Q11's seeded
   * schedule gave it. Lighting.planFirstPanel only moves one death, so the
   * number of panels that die over the night, and the ones that burn all night,
   * are exactly the ones Q11 planned.
   * @returns {number|null} the panel's index, or null when none can die
   */
  armFirstPanel() {
    if (!this.lighting || typeof this.lighting.planFirstPanel !== 'function') return null;
    const seconds = Math.max(0, Number(CONFIG.intro.firstPanelSeconds) || 0);
    const rate = this.clock && Number.isFinite(this.clock.minutesPerSecond)
      ? this.clock.minutesPerSecond
      : CONFIG.clock.minutesPerSecond;
    // The beat is kept in clock minutes, so it lands the same number of real
    // seconds after the landing at any difficulty (applyDifficulty scales the
    // clock's rate, and this reads the rate the clock is actually running at).
    const minute = this.clock.minutes + seconds * rate;
    this.firstPanelBeat = { minute, fired: false };
    return this.lighting.planFirstPanel(minute);
  }

  /**
   * A cue from the string table with its bracketed direction word replaced by
   * the real side, measured the way the audio module measures a pan (panFor and
   * directionFor), so the word matches the sound (audit A-13).
   * @param {string} key a cue key in strings.js
   * @param {{x: number, z: number}} position where the sound came from
   * @returns {string} the cue, or '' when the key is unknown
   */
  directedCue(key, position) {
    const text = STRINGS[key];
    if (!text) return '';
    const listener = { x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw };
    const direction = directionFor(panFor(listener, position));
    if (!direction) return text;
    return text.replace(/^\[[^\]]*\]/, `[${direction}]`);
  }

  /** The objective line: the task's, or the end of the night. */
  get objectiveText() {
    return this.clock.done ? STRINGS['objective.night'] : this.tasks.objectiveText;
  }

  /**
   * Build a floor and put the player on it: unload the last one, build this
   * one from its layout, stand the player at the lift, and send the Manager
   * round this floor's patrol loop.
   * @param {number} floorNumber 1..5
   * @param {{atLift?: boolean}} [options] atLift: arrive by lift, not at the floor's spawn
   */
  loadFloor(floorNumber, { atLift = true } = {}) {
    const entry = this.floors()[floorNumber];
    if (!entry) throw new Error(`No layout for floor ${floorNumber}`);

    if (this.world) {
      this.world.dispose();
      this.materials.revive();
    }
    this.floorNumber = floorNumber;
    this.noise.setFloor(floorNumber);
    this.floorName = entry.name;
    this.map = entry.map;
    this.world = new World(this.scene, entry.map, {
      lift: entry.lift,
      task: entry.task,
      hides: entry.hides,
    });

    // Floor 1's printer, terminal and page belong to floor 1 only - and on the
    // Annexe's floor 1 only the terminal does: it is where a job is filed on
    // either night, while the printer is the office's own first job.
    this.showFloorOneProps(floorNumber === 1, floorNumber === 1 && this.night !== CONFIG.night.annexe);

    // Where the player stands on arrival: the lift cell, or the floor's spawn
    // cell. World.spawnCell() resolves that cell the same way the dressing does
    // (reservedCells()), so the cell the player is put on is a cell no prop
    // blocks - floor 1's spawn was a solid prop's cell before v1.0.1 item 6.
    const spawn = atLift
      ? this.world.center(entry.lift)
      : this.world.center(this.world.spawnCell());
    this.player.placeAt(spawn.x, spawn.z);

    this.interact.items = this.floorInteractables(entry);
    this.interact.item = null;
    this.interact.timer = 0;
    this.interact.committed = false;
    this.interact.pulseTimer = 0;
    // The floor's note, if it can be read right now.
    this.refreshNoteItem(entry);

    this.lift.setPosition(this.world.liftButton.x, this.world.liftButton.z);
    // Q16: the shaft sits on the lift cells of the night being played, so the
    // ding is heard from the floor the car left on either building.
    this.lift.setFloorTable(this.floors());

    // Twist 1: he walks the objective's floor, not the player's. His route is
    // only rebuilt when that floor is the one the player has just stepped onto.
    this.syncManager();
    this.hiding.setSpots(this.world.hideSpots);

    // A new floor starts the rearrangement over: no cooldown, no swaps spent.
    this.rearrangeState = createRearrangeState(CONFIG.rearrange);
    this.rearrangeScan = 0;
    this.rearrangeStill = 0;
    this.rearrangeStopShown = false;
    // Q12: the panel count is read again from scratch on the new floor: the
    // first frame there is a baseline, never a power drop.
    this.deadPanelsSeen = null;

    applyMaterials(this.world.group, this.materials);
    this.tileShell(entry.map);
    this.vfx.attachFloor({
      number: floorNumber,
      lamps: entry.lamps,
      bounds: { minX: 0, maxX: entry.map[0].length * CONFIG.cell, minZ: 0, maxZ: entry.map.length * CONFIG.cell },
    });

    this.applyLamps(entry.lamps);
    this.hud.setFloor(this.floorNumber, this.floorName);
    this.hud.setObjective(this.objectiveText);
    this.events.emit('floor', floorNumber);
    // Q19: a floor is a save point. Before the title is down (the boot floor, a
    // night picked at the title) saveNight() is a no-op, so the title screen
    // never writes a night that was not played.
    this.saveNight();
  }

  /**
   * The Manager's patrol loop on this floor at the current escalation: every
   * filed task takes one waypoint off the floor's route, down to the minimum.
   * @param {object} entry the floor's FLOORS entry
   * @returns {THREE.Vector3[]}
   */
  patrolRoute(entry) {
    return escalatedRoute(this.world.patrolPoints(entry.patrol), this.filedTasks.length);
  }

  /** Rebuild the Manager's loop after a task was filed, and say how long it is. */
  rebuildPatrol() {
    const entry = this.floors()[this.floorNumber];
    if (!entry) return;
    // Only the floor he stands on: a route on a floor he is not on is no route.
    if (this.manager.floor === this.floorNumber) {
      this.manager.grid = this.map;
      this.manager.setRoute(this.patrolRoute(entry));
    }
    this.events.emit('escalate', {
      filed: this.filedTasks.length,
      waypoints: this.manager.waypoints.length,
    });
  }

  /**
   * Twist 1 (twists.md 3): he walks the floor the record is at. His floor comes
   * from the objective, not from the player; his route is bound to the floor
   * he stands on and only rebuilt when he arrives on the player's floor.
   * @returns {boolean} true when he is on the player's floor this frame
   */
  syncManager() {
    if (!this.manager) return false;
    const manager = this.manager;
    const wanted = CONFIG.manager.followObjective
      ? objectiveFloor(this.tasks.index, this.tasks.state)
      : this.floorNumber;
    const arrived = wanted !== manager.floor;
    manager.floor = wanted;
    const here = wanted === this.floorNumber && Boolean(this.world);
    manager.mesh.visible = here;
    if (!here) {
      this.managerBoundFloor = null;
      manager.absent = true;
      manager.moving = false;
      return false;
    }
    manager.grid = this.map;
    manager.blocked = this.world.blocked;
    if (arrived || this.managerBoundFloor !== this.floorNumber) {
      manager.graceTimer = 0;
      manager.setRoute(this.patrolRoute(this.floors()[this.floorNumber]));
      this.managerBoundFloor = this.floorNumber;
    }
    manager.absent = false;
    return true;
  }

  /**
   * The floors whose task is done, for the note rule: everything filed, plus
   * the floor the job was just worked on.
   * @returns {Set<number>}
   */
  doneFloors() {
    return doneFloors(this.tasks.index, this.tasks.state);
  }

  /**
   * The note interactable for this floor, or null when there is nothing to
   * read: floor 1's notice on the glass doors, floors 2 to 5 on the task
   * object they are about.
   * @param {object} entry the floor's FLOORS entry
   * @returns {object|null}
   */
  noteInteractable(entry) {
    if (!this.notes || !this.notes.available(this.floorNumber, this.doneFloors())) return null;
    let at = null;
    if (this.floorNumber === 1 && normaliseNight(this.night) !== CONFIG.night.annexe) {
      const cell = CONFIG.notes.receptionCell;
      at = { x: (cell.cx + 0.5) * CONFIG.cell, z: (cell.cz + 0.5) * CONFIG.cell };
    } else if (entry && entry.task && this.world) {
      // R2: the Annexe's floor 1 is the triage floor, and the office's glass
      // doors are a wall there - its notice is the one on the triage desk, so
      // the note stands on the task object, as floors 2 to 5 do.
      at = this.world.center(entry.task);
    }
    if (!at) return null;
    return {
      id: CONFIG.notes.id,
      x: at.x,
      z: at.z,
      holdSeconds: CONFIG.notes.holdSeconds,
      noiseRadius: 0,
      warmupSeconds: 0,
      dropSeconds: CONFIG.notes.holdSeconds,
      pickupNoise: 0,
    };
  }

  /**
   * Keep the floor's note in the interact list exactly while it can be read.
   * It is added last, so it wins a tie with the task object it stands on - the
   * pad on floor 5 is read on approach, before the signature, and only once.
   * @param {object} [entry] the floor's FLOORS entry
   * @returns {boolean} true when the note is on offer
   */
  /**
   * Which floor-1 props can actually be worked right now. The printer only
   * while its task is not done; the terminal only once the task is complete
   * (to file it) or while the reply is offered. Before this the terminal took
   * a hold and grew the ring forever, because filing needs a completed task -
   * the owner held E at it for a minute and nothing happened.
   */
  refreshWorkItems() {
    const items = this.props && this.props.interactables;
    if (!Array.isArray(items) || !this.tasks) return;
    const state = this.tasks.state;
    const done = state === 'complete' || state === 'filed';
    const taskId = this.tasks.task ? this.tasks.task.id : '';
    for (const item of items) {
      if (item.id === CONFIG.task.printer.id) item.ready = taskId === CONFIG.task.printer.id && !done;
      else if (item.id === CONFIG.task.terminalId) item.ready = done || this.tasks.canReply === true;
    }
  }

  refreshNoteItem(entry = this.floors()[this.floorNumber]) {
    const items = this.interact && this.interact.items;
    if (!Array.isArray(items)) return false;
    const index = items.findIndex((item) => item && item.id === CONFIG.notes.id);
    const want = this.noteInteractable(entry);
    if (!want) {
      if (index >= 0) items.splice(index, 1);
      return false;
    }
    if (index >= 0) items[index] = want;
    else items.push(want);
    return true;
  }

  /** Hold E on the floor's note: show the card, and set the flag it carries. */
  readNote() {
    const note = this.notes.read(this.floorNumber, this.doneFloors());
    if (!note) return null;
    this.showNoteText(note.text);
    this.events.emit('note', note);
    // Q19: a note read is a save point - the notes read and the two flags the
    // endings check (seenNotice, readRecord) go down with it.
    this.saveNight();
    return note;
  }

  /** Show a note card through the HUD, if this build's HUD has one. */
  showNoteText(text) {
    if (!text || typeof text !== 'string') return false;
    if (!this.hud || typeof this.hud.showNote !== 'function') return false;
    this.hud.showNote(text);
    return true;
  }

  /**
   * A task object's hold completed. The signature is the last field: signing
   * confirms the record is complete, so the pad's own line is shown and the
   * fifth email's From line is filled.
   * @returns {object|null} the note that was shown, or null
   */
  onTaskComplete() {
    if (this.tasks.taskId !== 'signature') return null;
    const note = this.notes.signedPad();
    if (note) this.showNoteText(note.text);
    this.showSignedSender();
    // Q19: the pad's line is spent once; the save remembers that it was.
    this.saveNight();
    return note;
  }

  /**
   * Twist 3 (twists.md 3): the reply to the blank sender was sent. One loud
   * event, 20 minutes of the night, and a line on the record that was not there
   * before. Nothing else changes.
   * @returns {object} what the reply cost
   */
  sendReply() {
    if (this.flags.replied) return { alreadyReplied: true };
    this.flags.replied = true;
    this.clock.advance(CONFIG.clock.replyPenalty);
    const at = { x: CONFIG.props.terminal.x, z: CONFIG.props.terminal.z };
    this.noise.emit(CONFIG.task.replyNoiseRadius, at.x, at.z);
    this.noteNoise(CONFIG.task.replyNoiseRadius, 'reply');
    this.showSignedSender();
    this.events.emit('replied', { x: at.x, z: at.z });
    // Q19: the reply is one of the two flags an ending reads, so it is saved.
    this.saveNight();
    return { minutes: CONFIG.clock.replyPenalty, noiseRadius: CONFIG.task.replyNoiseRadius, x: at.x, z: at.z };
  }

  /**
   * The fifth email's From line is filled from email.signature.from.signed -
   * 'You'. The blank line in the string table is never edited; the panel is
   * re-rendered, and a HUD that offers a sender override gets it.
   */
  showSignedSender() {
    const panel = this.email;
    if (!panel) return false;
    const signed = STRINGS['email.signature.from.signed'];
    if (signed !== undefined && typeof panel.setFrom === 'function') panel.setFrom(signed);
    if (typeof panel.receive === 'function') panel.receive('signature');
    return true;
  }

  /**
   * Props.js is another worker's file this milestone, so floor 1's three props
   * are shown and hidden by hand instead of through a Props method.
   * @param {boolean} visible the terminal and the page: the filing desk, on both nights
   * @param {boolean} [printer] the printer: night 1's own first job. The Annexe's
   *        floor 1 has no printer, so Game hides it there and leaves the terminal
   * @returns {void}
   */
  showFloorOneProps(visible, printer = visible) {
    // Every mesh of the floor-1 props, not just the body: the terminal screen
    // and the printer top were left floating on the other floors.
    const printerParts = this.props.printerParts || this.props.floorOneMeshes || [];
    for (const mesh of printerParts) mesh.visible = printer;
    for (const mesh of this.props.terminalParts || []) mesh.visible = visible;
    this.props.page.visible = visible && this.pageDropped;
  }

  /** What the player can hold E on, on this floor: its task object and the lift button. */
  floorInteractables(entry) {
    const items = [];
    if (this.floorNumber === 1) items.push(...this.props.interactables);

    if (entry.task) {
      const at = this.world.center(entry.task);
      const task = CONFIG.floorTask;
      // TASK_ORDER is printer (floor 1), file (2), stamp (3), server (4),
      // signature (5): the object on floor N is the Nth task, so the id is
      // TASK_ORDER[N - 1]. It was [N - 2], which labelled floor 2's cabinet
      // 'printer' and left the file task unworkable. Q9: the Annexe's floor N
      // carries the Nth of its own chain (TASK_ORDER_NIGHT_2), which is what
      // the night-2 task system looks for by id.
      const taskId = this.night === CONFIG.night.annexe
        ? TASK_ORDER_NIGHT_2[this.floorNumber - 1] || task.id
        : TASK_ORDER[this.floorNumber - 1] || task.id;
      items.push({
        id: taskId,
        x: at.x,
        z: at.z,
        holdSeconds: task.holdSeconds,
        noiseRadius: task.noiseRadius,
        warmupSeconds: task.warmupSeconds,
        dropSeconds: task.dropSeconds,
        pickupNoise: task.pickupNoise,
      });
    }

    const button = this.world.liftButton;
    items.push({
      id: CONFIG.lift.buttonId,
      x: button.x,
      z: button.z,
      holdSeconds: CONFIG.lift.buttonHoldSeconds,
      noiseRadius: CONFIG.lift.callNoiseRadius,
      warmupSeconds: 0,
      dropSeconds: CONFIG.lift.buttonHoldSeconds,
      pickupNoise: 0,
    });
    // S2: and the drawers - one per desk and filing cabinet the dressing
    // placed, standing clear of every job already in the list.
    items.push(...this.drawerInteractables(entry, items));
    return items;
  }

  /**
   * S2: the run's drawer seed - the night being played and the night count the
   * save holds, hashed into one integer (src/systems/DrawerLoot.js). The same
   * run always gives the same seed, so the same drawers; a test can set
   * `drawerSeed` outright to lay out a table it knows.
   * @returns {number}
   */
  refreshDrawerSeed() {
    const nights = this.remember && Number.isFinite(Number(this.remember.nights)) ? this.remember.nights : 0;
    this.drawerSeed = runSeed({ night: this.night, run: nights });
    return this.drawerSeed;
  }

  /**
   * S2: the drawers on this floor, as interactables. A drawer is a desk or a
   * filing cabinet the dressing already placed - no new prop, so the floor's
   * cells and its draw calls are untouched. A drawer that stands within
   * CONFIG.drawer.clearance metres of something the player already holds E on
   * (the task object, the lift button, the note) is skipped, so no drawer ever
   * shadows a job.
   * @param {object} entry the floor's FLOORS entry
   * @param {Array<object>} taken the interactables already on the floor
   * @returns {Array<object>}
   */
  drawerInteractables(entry, taken = []) {
    const placements = this.world && Array.isArray(this.world.propPlacements) ? this.world.propPlacements : [];
    const cfg = CONFIG.drawer;
    const clear = Math.max(0, Number(cfg.clearance) || 0);
    const keep = [];
    for (const item of taken) if (item && Number.isFinite(item.x)) keep.push({ x: item.x, z: item.z });
    const note = typeof this.noteInteractable === 'function' ? this.noteInteractable(entry) : null;
    if (note) keep.push({ x: note.x, z: note.z });
    const out = [];
    let ordinal = 0;
    for (const placement of placements) {
      if (!placement || (placement.type !== 'desk' && placement.type !== 'filingCabinet')) continue;
      if (!Number.isFinite(placement.x) || !Number.isFinite(placement.z)) continue;
      if (keep.some((at) => Math.hypot(at.x - placement.x, at.z - placement.z) < clear)) continue;
      const index = drawerIndex(this.floorNumber, ordinal);
      ordinal += 1;
      out.push({
        id: drawerItemId(index),
        index,
        x: placement.x,
        z: placement.z,
        holdSeconds: cfg.holdSeconds,
        noiseRadius: cfg.noiseRadius,
        warmupSeconds: cfg.warmupSeconds,
        dropSeconds: cfg.holdSeconds,
        pickupNoise: cfg.pickupNoise,
      });
    }
    return out;
  }

  /**
   * S2: hold E on a drawer and take what this run put in it. The entry comes
   * off the run's seeded table by the drawer's index, so the same drawer on the
   * same run always holds the same thing. The drawer is then empty: it leaves
   * the interact list until the floor is loaded again.
   * @param {{id: string, index?: number, x: number, z: number}} item
   * @returns {{kind: string, index: number, id: string, labelKey: string}}
   */
  openDrawer(item) {
    const index = Number.isFinite(item.index) ? item.index : Number(String(item.id).slice(DRAWER_ID_PREFIX.length)) || 0;
    const seed = Number.isFinite(this.drawerSeed) ? this.drawerSeed : this.refreshDrawerSeed();
    const loot = drawerLoot(seed, index);
    const at = { x: item.x, z: item.z };
    // One hold, one drawer: what was in it is out of it.
    const items = this.interact && this.interact.items;
    if (Array.isArray(items)) {
      const slot = items.findIndex((it) => it && it.id === item.id);
      if (slot >= 0) items.splice(slot, 1);
    }
    if (loot.kind === 'battery') {
      if (this.torch) this.torch.spares = (Number(this.torch.spares) || 0) + 1;
    } else if (loot.kind === 'keycard') {
      this.keycardLevel = Math.min(CONFIG.keycard.maxLevel, (Number(this.keycardLevel) || 0) + 1);
      if (this.hud && typeof this.hud.setKeycard === 'function') this.hud.setKeycard(this.keycardLevel);
      if (typeof this.saveNight === 'function') this.saveNight();
    } else if (loot.kind === 'phone') {
      // S2: the drawer's phone rings the way the scripted one does - the same
      // positional ring and the same 18 m noise into the noise field, so the
      // Manager hears it by the ordinary rule.
      this.ringPhoneAt(at);
    }
    // The card: one line per kind, read from the one string table.
    const card = STRINGS[loot.labelKey];
    if (typeof this.showNoteText === 'function') this.showNoteText(card);
    this.events.emit('drawer', { index, kind: loot.kind, x: at.x, z: at.z });
    return loot;
  }

  /** Move the three lamps onto this floor's cells, adding or dropping lights to match. */
  applyLamps(cells) {
    const lamps = this.lighting.lamps;
    // The lamp numbers are CONFIG.render.lamps: the light's own 45 cd default
    // was the darkest thing in the M4 build.
    const { intensity, distance, decay } = CONFIG.render.lamps;
    while (lamps.length < cells.length) this.lighting.addLamp(0, 0, intensity, distance, decay);
    while (lamps.length > cells.length) {
      const lamp = lamps.pop();
      this.scene.remove(lamp.light);
      lamp.light.dispose?.();
    }
    cells.forEach((cell, i) => {
      const at = this.world.center(cell);
      lamps[i].light.position.set(at.x, lamps[i].light.position.y, at.z);
    });
    // Q11: this floor's panels die one at a time over the night (Lighting
    // planShutdown), and the glowing diffusers the World built are handed over
    // so a dead panel's mesh goes dark with its light.
    this.lighting.planShutdown(lamps.length);
    // Q18: the opening's own beat. A floor change re-plans the Q11 schedule,
    // so a beat that has not gone out yet is put back on the new floor's lamps
    // (the first minute is still the first minute, wherever the player is).
    if (this.firstPanelBeat && !this.firstPanelBeat.fired) {
      this.lighting.planFirstPanel(this.firstPanelBeat.minute);
    }
    this.lighting.bindPanels(this.world.group?.getObjectByName?.('ceiling-light-panels') ?? null);
    // S1: the filing payoff follows the filed count onto every floor - a night
    // continued from a save keeps the dimming its filed fields earned.
    this.lighting.setFiledFields(this.filedTasks?.length ?? 0);
    // The quality preset caps how many lamps stay lit (2 on low, 4 otherwise).
    this.applyLampBudget();
  }

  /** Only the preset's number of point lights is lit; the rest stay in the scene, off. */
  applyLampBudget() {
    const budget = this.preset ? this.preset.pointLights : CONFIG.render.presets[CONFIG.render.quality].pointLights;
    this.lighting.lamps.forEach((lamp, index) => {
      lamp.light.visible = index < budget;
    });
  }

  /**
   * The building's rearrangement, once a frame: floors 2 to 5 only, one wall
   * moved every CONFIG.rearrange.cooldownSeconds, never onto a cell the game
   * needs walkable. The scan itself runs once per scanIntervalSeconds.
   * @param {number} dt seconds
   */
  updateRearrange(dt) {
    this.gameSeconds += dt;
    if (!this.rearrangeState) return;

    // Twist 1's tell, counted every frame: a floor he stands on never swaps.
    this.updateRearrangeStop(dt);

    this.rearrangeScan -= dt;
    if (this.rearrangeScan > 0) return;
    this.rearrangeScan = CONFIG.rearrange.scanIntervalSeconds;

    const cell = CONFIG.cell;
    const entry = this.floors()[this.floorNumber];
    const result = rearrangeStep(
      this.map,
      this.floorNumber,
      cellOfPoint(this.player.position, cell),
      // The floor's own task cell is the place the player must keep reachable;
      // the task's origin is only a fallback for a floor with no task object.
      entry.task ? { cx: entry.task.cx, cz: entry.task.cz } : cellOfPoint(this.tasks.task.origin, cell),
      this.gameSeconds,
      this.rearrangeState,
      {
        lift: entry.lift,
        hides: entry.hides,
        taskObject: entry.task,
        player: cellOfPoint(this.player.position, cell),
        manager: cellOfPoint(this.manager.position, cell),
        // The floor he stands on: no swap is ever applied there.
        managerFloor: this.manager.floor,
        patrol: entry.patrol,
      },
      CONFIG,
    );
    if (!result.swapped) return;

    // The wall has moved: the grid the player collides against, the walls on
    // screen and the Manager's map all become the new one.
    this.rearrangeStill = 0;
    this.rearrangeStopShown = false;
    this.map = result.grid;
    this.world.setGrid(result.grid);
    this.manager.grid = result.grid;
    this.events.emit('rearrange', result);
    this.vfx.trigger('rearrange');
  }

  /**
   * Twist 1's tell (twists.md 3): when a floor stops swapping for
   * CONFIG.rearrange.stopCueSeconds because he is standing on it, the building
   * settles and stops - said once, as a subtitle.
   * @param {number} dt seconds
   */
  updateRearrangeStop(dt) {
    const blind = CONFIG.rearrange.blindFloor
      && this.manager.floor === this.floorNumber
      && rearrangesOnFloor(this.floorNumber, CONFIG);
    if (!blind) {
      this.rearrangeStill = 0;
      this.rearrangeStopShown = false;
      return;
    }
    if (this.rearrangeStopShown) return;
    this.rearrangeStill = (this.rearrangeStill ?? 0) + dt;
    if (this.rearrangeStill < CONFIG.rearrange.stopCueSeconds) return;
    this.rearrangeStopShown = true;
    if (this.hud && typeof this.hud.subtitle === 'function') this.hud.subtitle('cue.rearrange.stop');
    this.events.emit('rearrangeStop');
  }

  /**
   * The floor and ceiling are one 48 x 32 m plane each, so their UVs run 0..1
   * across the whole floor: repeat the texture once per 2 m cell or a single
   * 1024 px map is stretched over the entire room.
   */
  tileShell(map) {
    const cols = map[0].length;
    const rows = map.length;
    // The walls are 2 m x 3 m boxes with 0..1 UVs: repeat the brick work so a
    // brick reads at about 20 cm, not one giant brick per wall.
    const wall = this.materials.get('plaster');
    if (wall) {
      for (const tex of [wall.map, wall.roughnessMap, wall.normalMap, wall.userData && wall.userData.heightMap]) {
        if (!tex) continue;
        tex.repeat.set(1.25, 3.75);
        tex.needsUpdate = true;
      }
    }
    // The floor and the ceiling are tiled by their own UVs now (World.tiledPlane
    // repeats them over CONFIG.shell.tileModule), so a texture repeat here would
    // compound with it and make the tiles far finer than the 2 m steel grid.
    void cols;
    void rows;
  }

  /** A completed hold on an interactable. */
  onInteract(item) {
    if (item.id === CONFIG.task.printer.id) {
      this.sound.play('printer', { position: { x: item.x, z: item.z } });
      this.props.dropPage();
      this.vfx.trigger('paperPickup', { x: this.world.liftButton.x, z: this.world.liftButton.z });
      this.pageDropped = true;
    } else if (this.night === CONFIG.night.annexe && item.id === TASK_ORDER_NIGHT_2[3]) {
      // Q9: the dispensary counter is the printer's interaction type - a 4 s,
      // 14 m hold - so it makes the printer's cue when the hold starts. The
      // page it drops is the office's own prop, so nothing is dropped here.
      this.sound.play('printer', { position: { x: item.x, z: item.z } });
    } else if (item.id === CONFIG.lift.buttonId) {
      this.pressLift();
    } else if (item.id === CONFIG.notes.id) {
      this.readNote();
    } else if (typeof item.id === 'string' && item.id.startsWith(DRAWER_ID_PREFIX)) {
      // S2: a desk drawer. What is in it comes off this run's seeded table.
      return this.openDrawer(item);
    }
  }

  /**
   * His footsteps (M5): the loudest cue in the mix (sounds.md, priority 1).
   * One step every CONFIG.manager.stepSeconds[state] - 1.2 s on patrol, 0.7 s
   * in a chase - and only while he is actually walking.
   * @param {number} dt seconds
   * @returns {boolean} true on the frame a step is played
   */
  updateManagerFootsteps(dt) {
    const next = advanceStepTimer(this.managerStepTimer, dt, this.manager);
    this.managerStepTimer = next.timer;
    if (!next.stepped) return false;
    this.sound.play('footstep_manager', { position: this.manager.position });
    // Q12: the building's night sounds keep off the step - a cue that is due
    // waits this guard out rather than landing on top of him (updateNightSounds).
    this.nightStepGuard = NIGHT_STEP_GUARD;
    return true;
  }

  /**
   * The player's own footsteps (audit A-12): one cue per step, with the
   * variant the walk calls for. It is a quiet cue, so it is captioned only
   * when the subtitle line is free.
   * @returns {object|null} the sound handle
   */
  playPlayerFootstep() {
    if (!this.player.stepped) return null;
    const variant = this.player.crouching ? 'crouch' : this.input.sprinting ? 'sprint' : 'walk';
    return this.sound.play('footstep_carpet', {
      variant,
      position: this.player.position,
      noiseRadius: this.player.noiseRadius,
    });
  }

  /**
   * The sound a task object makes when the hold on it completes (audit A-12).
   * The printer is the interact system's own cue (onInteract); the archive's
   * keyboard, the stamp and the signature pad are played here. Every task in
   * TASK_ORDER makes a cue on completion, so every task's hold is captioned
   * (Q4: the signature had no row and completed in silence).
   * @returns {object|null} the sound handle
   */
  playTaskCue() {
    const cues = this.night === CONFIG.night.annexe ? TASK_CUES_NIGHT_2 : TASK_CUES;
    const cue = cues[this.tasks.taskId];
    if (!cue) return null;
    return this.sound.play(cue, { position: this.tasks.task.origin });
  }

  /**
   * Where the desk phones on this floor stand, in world metres. World keeps one
   * placement per dressed prop, so the phones come from there.
   * @returns {Array<{x: number, z: number}>}
   */
  phonePositions() {
    const placements = this.world && this.world.propPlacements;
    if (!Array.isArray(placements)) return [];
    return placements
      .filter((placement) => placement && placement.type === 'phone')
      .map((placement) => ({ x: placement.x, z: placement.z }));
  }

  /**
   * The nearest desk phone on this floor rings once: the sound is positional,
   * so its caption carries the real side, and the ring makes its 18 m noise.
   * @returns {{x: number, z: number}|null} where it rang, or null with no phone
   */
  ringPhone() {
    const phones = this.phonePositions();
    if (phones.length === 0) return null;
    let at = phones[0];
    for (const phone of phones) {
      if (distanceBetween(this.player.position, phone) < distanceBetween(this.player.position, at)) at = phone;
    }
    return this.ringPhoneAt(at);
  }

  /**
   * S2: one ring, where it stands. The scripted phone and the phone a drawer
   * sometimes holds both come through here, so both make the same positional
   * ring and the same 18 m noise into the noise field - the Manager hears a
   * drawer's phone by the ordinary rule, exactly as he hears the scripted one.
   * @param {{x: number, z: number}} at where the phone rings
   * @returns {{x: number, z: number}|null} where it rang, or null
   */
  ringPhoneAt(at) {
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return null;
    this.phoneHandle = this.sound.play('phone_ring', { position: at });
    // One cycle of the loop, then silence until the next ring.
    this.phoneRingTimer = RECIPES.phone_ring.length;
    this.noise.emit(PHONE_NOISE_RADIUS, at.x, at.z);
    this.noteNoise(PHONE_NOISE_RADIUS, 'phone');
    this.events.emit('phone', { x: at.x, z: at.z });
    return at;
  }

  /**
   * A desk phone rings at scripted times: one ring every PHONE_RING_MINUTES of
   * the night, and the loop stops when its cycle is over (audit A-12).
   * @param {number} dt seconds
   */
  updatePhoneRing(dt) {
    if (this.phoneRingTimer > 0) {
      this.phoneRingTimer -= dt;
      if (this.phoneRingTimer <= 0) {
        this.phoneRingTimer = 0;
        if (this.phoneHandle && typeof this.phoneHandle.stop === 'function') this.phoneHandle.stop();
        this.phoneHandle = null;
      }
    }
    if (!this.started) return;
    const elapsed = this.clock.minutes - CONFIG.clock.startMinutes;
    const index = Math.floor(elapsed / PHONE_RING_MINUTES);
    if (index <= this.phoneRingIndex) return;
    this.phoneRingIndex = index;
    this.ringPhone();
  }

  /* ------------------------------------------- Q12: the building's night */

  /**
   * Q12: where a night sound stands on this floor, in world metres.
   * @param {'printer'|'glass'|'shaft'} kind
   * @returns {{x: number, z: number}|null} null when this floor has nothing to
   *          sound from - the cue is then skipped, not played at the origin
   */
  nightSoundPosition(kind) {
    const world = this.world;
    if (!world) return null;
    if (kind === 'shaft') {
      // A door closing and a ding, from a floor you are not on: down the shaft,
      // which is the lift opening on this floor.
      const at = world.liftButton;
      return at ? { x: at.x, z: at.z } : null;
    }
    if (kind === 'printer') {
      const placements = Array.isArray(world.propPlacements) ? world.propPlacements : [];
      const printers = placements.filter((p) => p && p.type === 'printer');
      if (printers.length === 0) return null;
      // The far one: the printer you are not standing at.
      let far = printers[0];
      for (const p of printers) {
        if (distanceBetween(this.player.position, p) > distanceBetween(this.player.position, far)) far = p;
      }
      return { x: far.x, z: far.z };
    }
    if (kind === 'glass') {
      const panes = this.glassPositions();
      if (panes.length === 0) return null;
      // The pane nearest the camera: the rain you can hear on this floor.
      let near = panes[0];
      for (const p of panes) {
        if (distanceBetween(this.player.position, p) < distanceBetween(this.player.position, near)) near = p;
      }
      return near;
    }
    return null;
  }

  /**
   * Q12: the glazed screens of this floor, in world metres, read the way
   * World.buildFixtures hangs them: on the wall faces nearest the lift, at the
   * wall's own face offset, CONFIG.shell.glazing.count of them. Only the pan
   * and the distance of the rain need this - the screens themselves are the
   * World's.
   * @returns {Array<{x: number, z: number}>}
   */
  glassPositions() {
    const world = this.world;
    const count = CONFIG.shell.glazing.count;
    if (!world || typeof world.faces !== 'function' || !(count > 0)) return [];
    const faces = world.faces();
    if (!Array.isArray(faces) || faces.length === 0) return [];
    const lift = world.features && world.features.lift;
    const anchor = lift && typeof world.center === 'function' ? world.center(lift) : null;
    const cell = Number.isFinite(world.cell) ? world.cell : CONFIG.cell;
    const off = cell / 2 - 0.04;
    const ordered = faces
      .map((face, i) => ({
        face,
        i,
        d: anchor && lift ? Math.hypot(face.cx - lift.cx, face.cz - lift.cz) : i,
      }))
      .sort((a, b) => a.d - b.d || a.i - b.i)
      .slice(0, count);
    return ordered.map(({ face }) => ({
      x: (face.cx + 0.5) * cell + face.dx * off,
      z: (face.cz + 0.5) * cell + face.dz * off,
    }));
  }

  /**
   * Q12: is the player standing at the lift? A cue out of the shaft waits until
   * they are not - the lift you are at is never dinned over.
   * @returns {boolean}
   */
  atLift() {
    const at = this.world && this.world.liftButton;
    if (!at) return false;
    return distanceBetween(this.player.position, at) <= NIGHT_LIFT_CLEAR;
  }

  /**
   * Q12: the building's night sounds, once a frame. Each one is a positional
   * cue that comes round on its own timer the way the desk phone does, quiet
   * and occasional, and each keeps off the two things it may never talk over:
   * the Manager's footsteps (a cue that is due waits the guard out, so it
   * never lands on a step) and the lift the player is standing at (a cue out of
   * the shaft is dropped and comes round a full interval later).
   *
   * A floor with nothing to sound from - no printer, no glazed screen - skips
   * that cue rather than playing it at the origin.
   *
   * @param {number} dt seconds
   */
  updateNightSounds(dt) {
    this.nightSeconds += dt;
    if (this.nightStepGuard > 0) this.nightStepGuard = Math.max(0, this.nightStepGuard - dt);
    // The rain is a loop: it sounds for one spell and stops, like the phone ring.
    if (this.nightHoldTimer > 0) {
      this.nightHoldTimer -= dt;
      if (this.nightHoldTimer <= 0) {
        this.nightHoldTimer = 0;
        if (this.nightHold && typeof this.nightHold.stop === 'function') this.nightHold.stop();
        this.nightHold = null;
      }
    }
    this.updatePowerDrop(dt);
    if (!this.started) return;

    for (const key of Object.keys(NIGHT_CUE_TIMERS)) {
      const cue = NIGHT_CUE_TIMERS[key];
      const state = this.nightCueState[key];
      if (!state || state.next > this.nightSeconds) continue;
      // Never on top of his footsteps: the cue waits the guard out.
      if (this.nightStepGuard > 0) continue;
      const at = this.nightSoundPosition(cue.at);
      if (!at) {
        state.next = this.nightSeconds + cue.every;
        continue;
      }
      // ...and never over a lift you are standing at.
      if (cue.nearLift && this.atLift()) {
        state.next = this.nightSeconds + cue.every;
        continue;
      }
      state.next = this.nightSeconds + cue.every;
      this.playNightCue(key, cue, at);
    }
  }

  /**
   * Q12: play one night cue where it stands. A looped one (the rain) sounds for
   * its spell and is stopped by updateNightSounds.
   * @param {string} key the recipe key, and the row of NIGHT_CUE_TIMERS
   * @param {{hold?: number}} cue the row: hold is the seconds a loop sounds for
   * @param {{x: number, z: number}} at where it stands
   * @returns {object|null} the sound handle
   */
  playNightCue(key, cue, at) {
    const handle = this.sound.play(key, { position: { x: at.x, z: at.z } });
    if (cue && cue.hold > 0) {
      if (this.nightHold && typeof this.nightHold.stop === 'function') this.nightHold.stop();
      this.nightHold = handle;
      this.nightHoldTimer = cue.hold;
    }
    return handle;
  }

  /**
   * Q12: the power drop. The moment the first panel of this floor dies (Q11's
   * shutdown) the building's air stops: the ambient bed and the HVAC go quiet
   * for a moment, the HVAC comes back, stutters once, and settles.
   *
   * The dead count is read from Lighting, so it is the frame after the panel
   * died. A floor's first frame is a baseline and not a drop: a floor reached
   * late in the night is not a power cut.
   *
   * @param {number} dt seconds
   */
  updatePowerDrop(dt) {
    const dead = this.lighting ? this.lighting.deadCount : 0;
    if (this.deadPanelsSeen === null) {
      this.deadPanelsSeen = dead;
    } else if (dead > this.deadPanelsSeen) {
      if (this.deadPanelsSeen === 0 && this.powerDropPhase === 'idle') {
        this.deadPanelsSeen = dead;
        this.startPowerDrop();
        return; // the moment starts here; the count below runs from the next frame
      }
      this.deadPanelsSeen = dead;
    }
    if (this.powerDropPhase === 'idle' || this.powerDropPhase === 'done') return;
    this.powerDropTimer -= dt;
    if (this.powerDropTimer > 0) return;
    if (this.powerDropPhase === 'down') {
      // The air comes back on, and the HVAC stutters once as it does.
      this.startBuildingLoops();
      this.powerDropPhase = 'stutter';
      this.powerDropTimer = POWER_DROP_STUTTER_SECONDS;
      return;
    }
    if (this.powerDropPhase === 'stutter') {
      if (this.hvacHandle && typeof this.hvacHandle.stop === 'function') this.hvacHandle.stop();
      this.hvacHandle = null;
      this.powerDropPhase = 'settle';
      this.powerDropTimer = POWER_DROP_STUTTER_SECONDS;
      return;
    }
    // 'settle': the HVAC comes back for good.
    this.hvacHandle = this.sound.play('hvac_hum');
    this.powerDropPhase = 'done';
  }

  /** Q12: the power drop begins: the bed and the HVAC stop, and stay stopped for the moment. */
  startPowerDrop() {
    this.powerDropPhase = 'down';
    this.powerDropTimer = POWER_DROP_SECONDS;
    if (this.ambientHandle && typeof this.ambientHandle.stop === 'function') this.ambientHandle.stop();
    this.ambientHandle = null;
    if (this.hvacHandle && typeof this.hvacHandle.stop === 'function') this.hvacHandle.stop();
    this.hvacHandle = null;
  }

  /** Q12: the two loops the building keeps running under the night, back on. */
  startBuildingLoops() {
    this.ambientHandle = this.sound.play('ambient_bed');
    this.hvacHandle = this.sound.play('hvac_hum');
  }

  /**
   * The buzz of the nearest lit lamp, in world metres, or null when the player
   * is not standing near one. Q11: a dead panel is not lit - it has no light
   * left to hum, so its buzz stops the moment it dies.
   * @returns {{x: number, z: number, distance: number, index: number}|null}
   */
  nearestLitLamp() {
    const lamps = this.lighting && this.lighting.lamps;
    if (!Array.isArray(lamps)) return null;
    let best = null;
    let bestDistance = LAMP_BUZZ_RANGE;
    for (let i = 0; i < lamps.length; i++) {
      const lamp = lamps[i];
      if (!lamp || !lamp.light) continue;
      // A dead panel makes no hum, and the preset's budget leaves the rest off.
      if (lamp.state === 'dead' || lamp.light.visible === false) continue;
      const at = { x: lamp.light.position.x, z: lamp.light.position.z };
      const distance = distanceBetween(this.player.position, at);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = { x: at.x, z: at.z, distance, index: i };
      }
    }
    return best;
  }

  /**
   * The buzz loop, tied to the nearest lit panel.
   *
   * Q11: the loop is a positional voice, and the mix measures its distance
   * only when it starts (Sound.js has no setter for a running loop), so the
   * loop is restarted when the nearest panel changes or when the player
   * crosses one of the distance bands - the volume then falls with the
   * distance in steps of a few dB instead of being frozen where it started.
   * When the panel dies the next call finds no panel in range and stops it.
   * Only those transitions play, so the caption is not repeated every frame
   * (audit A-12).
   */
  updateLampBuzz() {
    if (!this.started) return;
    const at = this.nearestLitLamp();
    const key = at ? `${at.index}:${buzzBand(at.distance)}` : null;
    if (key === this.lampBuzzKey) return;

    if (this.lampBuzzHandle) {
      const handle = this.lampBuzzHandle;
      this.lampBuzzHandle = null;
      if (typeof handle.stop === 'function') handle.stop();
    }
    this.lampBuzzKey = null;
    if (!at) return;
    this.lampBuzzHandle = this.sound.play('lamp_buzz', {
      position: { x: at.x, z: at.z },
      distance: at.distance,
    });
    this.lampBuzzKey = key;
  }

  /**
   * Q11: one frame of the panels' consequences, after Lighting has run - the
   * light shaft under a dead panel goes out with it, and the hum layer (the
   * building hum and the lamp buzz together) follows the room's ambient level,
   * so the room is one step quieter for every panel that has died.
   */
  syncLampGlow() {
    if (this.vfx && typeof this.vfx.setLampGlows === 'function') {
      this.vfx.setLampGlows(this.lighting.panelGlows());
    }
    const level = this.lighting.ambientLevel;
    if (Number.isFinite(level) && Math.abs(level - this.humLevel) > 0.01) {
      this.humLevel = level;
      this.sound.setHum(level);
    }
  }

  /**
   * The difficulty setting in force: read the level, keep its multipliers and
   * apply them where the game uses them - the Manager's speed, the clock's
   * minutes per second, and the noise bar (hidden on Overtime; the bar is
   * #noise-bar inside its #noise track, so the track is what gets hidden).
   * Noise radii are multiplied at the moment they are emitted (update() and
   * scaledNoise).
   * @returns {object} the multipliers now in force
   */
  applyDifficulty() {
    const d = difficultyMultipliers(this.settings.get('difficulty'));
    this.difficulty = d;
    if (this.manager) this.manager.speedScale = d.managerSpeed;
    if (this.clock) this.clock.minutesPerSecond = CONFIG.clock.minutesPerSecond * d.clock;
    const track = this.hud && this.hud.noiseEl && this.hud.noiseEl.parentElement;
    if (track && track.style) track.style.display = d.hideNoiseBar ? 'none' : '';
    return d;
  }

  /**
   * Press the lift call button on the player's floor.
   * @returns {object} what the lift answered: accepted, refused or a bare click
   */
  pressLift() {
    const result = this.lift.press(this.floorNumber, this.keycardLevel);
    if (result.noise) {
      this.noise.emit(result.noise.radius, result.noise.x, result.noise.z);
      this.noteNoise(result.noise.radius, 'lift');
    }
    if (result.light) this.flashLiftPanel(result.light.color, result.light.seconds);
    // Twist 2: the call dings at the shaft on every floor at once.
    if (result.accepted) this.emitShaftNoise(result.shaft);
    // Q9: on night 2 the ding is also his cue to go and wait at the lift - once
    // a night, and after the shaft noise, so the wait wins over the look inside.
    if (result.accepted && this.night === CONFIG.night.annexe) this.managerWaitAtLift();
    this.events.emit('lift', result);
    return result;
  }

  /**
   * Q9, the night-2 variant: the lift call has dinged, and he goes to wait at the
   * lift on the floor he is standing on. Once a night (Manager.waitAtLift owns
   * that rule). Only when he is on the player's floor: a wait on a floor nobody
   * is on would be thrown away the moment the player stepped onto it, because
   * Game rebuilds his route on arrival.
   * @returns {boolean} true when he took the wait
   */
  managerWaitAtLift() {
    const manager = this.manager;
    if (!manager || this.night !== CONFIG.night.annexe) return false;
    if (manager.floor !== this.floorNumber) return false;
    const entry = this.floors()[this.floorNumber];
    if (!entry || !entry.lift) return false;
    // The lift cell in world metres: the same rule as World.center().
    const at = { x: (entry.lift.cx + 0.5) * CONFIG.cell, z: (entry.lift.cz + 0.5) * CONFIG.cell };
    const waited = manager.waitAtLift(at);
    if (waited) this.events.emit('managerWait', at);
    return waited;
  }

  /**
   * Twist 2 (twists.md 3): the shaft is one room. A ding at it is a 10 m noise
   * at the shaft on all five floors at once, one event per floor - and he hears
   * a ding made on any floor, at the shaft on his own.
   * @param {Array<{floor:number, radius:number, x:number, z:number}>} events
   * @returns {number} how many floors heard it
   */
  emitShaftNoise(events) {
    if (!Array.isArray(events)) return 0;
    let count = 0;
    for (const event of events) {
      this.noise.emit(event.radius, event.x, event.z, event.floor);
      this.noteNoise(event.radius, 'lift');
      count += 1;
      if (event.floor === this.manager.floor) this.managerHearShaft(event);
    }
    return count;
  }

  /**
   * Did the shaft ding reach him? Inside its radius he goes to the shaft and
   * looks at it for CONFIG.manager.lookInsideSeconds. Outside it, nothing.
   * @param {{floor:number, radius:number, x:number, z:number}} event
   * @returns {boolean}
   */
  managerHearShaft(event) {
    const manager = this.manager;
    if (!manager || !manager.position) return false;
    const d = Math.hypot(manager.position.x - event.x, manager.position.z - event.z);
    if (d > event.radius) return false;
    return manager.checkShaft(event);
  }

  flashLiftPanel(color, seconds) {
    this.setLiftPanel(color);
    this.liftFlash = seconds;
  }

  /**
   * Q16: the car has just passed a floor. The panel above the door reads that
   * floor and the car's own light flickers once - the flicker's pattern is
   * seeded per floor (src/vfx/liftLight.js), so it is the same every ride.
   * @param {number} floor the floor passed (1..5)
   * @returns {number} the floor now on the panel
   */
  liftFloorTick(floor) {
    if (this.world && typeof this.world.setFloorIndicator === 'function') {
      this.world.setFloorIndicator(floor);
    }
    this.liftLight.trigger(floor);
    return floor;
  }

  /**
   * Q16: the lift's floor counter on the HUD (only while the car travels) and
   * the flicker's level on the car's own light. Both read the lift's state:
   * the counter is the floor the car is passing, the flicker is the level its
   * last floor boundary left it at.
   * @param {number} dt seconds
   * @returns {number} the light's level, 0..1
   */
  updateLiftCounter(dt) {
    const riding = this.lift.state === LIFT_STATE.CALLED;
    if (this.hud && typeof this.hud.setLiftCounter === 'function') {
      this.hud.setLiftCounter(riding ? this.lift.counterFloor : 0);
    }
    const level = this.liftLight.update(dt);
    if (this.world && typeof this.world.setFloorIndicatorLight === 'function') {
      this.world.setFloorIndicatorLight(level);
    }
    return level;
  }

  setLiftPanel(color) {
    const panel = this.world.liftPanel;
    if (!panel) return;
    panel.material.color.setHex(color);
    panel.material.emissive.setHex(color);
  }

  update(dt) {
    // The pad is read once a frame, before anything can stop the frame: a press
    // of Start has to be able to close the pause screen again, and the early
    // returns below are exactly the paused frames (Q3).
    if (this.input) this.input.poll();
    // The marker goes with the screens that stop the night: the title, the
    // pause screen, the caught sheet and the ending. R4: the opening camera
    // move is one of those screens as far as the arrow is concerned -
    // guideVisible reads `this.opening`, so the marker is already fading out
    // while the camera is still coming down. It is asked before the early
    // returns below so the fade-out still runs on those frames.
    const guideOn = CONFIG.guide.enabled && guideVisible(this);
    if (!guideOn) {
      this.guideMarker.setVisible(false);
      this.guideMarker.update(dt, null, 0);
    }
    if (!this.started) return;   // QA BUG-05: the night begins on the title click
    if (this.ended) return;      // QA BUG-06: the night stops at 9:00 am
    if (this.hud.paused) return;
    if (this.caughtTimer > 0) {
      this.caughtTimer -= dt;
      if (this.caughtTimer <= 0) this.recoverFromCaught();
      return;
    }

    const mouse = this.input.consumeMouse();
    const sens = this.settings.get('mouseSensitivity') / CONFIG.player.mouseSensitivity;
    const invert = this.settings.get('invertY') ? -1 : 1;
    this.player.applyMouse(mouse.yawDelta * sens, mouse.pitchDelta * sens * invert);
    this.player.update(dt, this.input, this.map, this.world ? this.world.blocked : null);
    // Q18: the opening move writes the camera after the player has been
    // stepped, so the pose it eases to is where the player is now. The night
    // runs underneath it - nothing here returns early - and `opening` is what
    // holds the clock at 8:14 pm until the move lands.
    const opening = this.updateOpeningMove(dt);
    this.playPlayerFootstep();
    this.updateRearrange(dt);

    // The torch: F toggles it, R swaps a spare in, and it burns as it burns.
    if (this.pressed(CONFIG.torch.key)) this.toggleTorch();
    if (this.pressed(CONFIG.torch.swapKey)) this.swapBattery();
    this.torch.update(dt);

    // The lift travels, and its ding is a noise like any other.
    const liftStep = this.lift.update(dt);
    if (liftStep.noise && liftStep.noise.radius > 0) {
      this.noise.emit(liftStep.noise.radius, liftStep.noise.x, liftStep.noise.z);
      this.noteNoise(liftStep.noise.radius, 'lift');
    }
    // Q16: the car has just passed a floor - the counter ticks and the car's
    // light flickers once, on the same frame.
    if (liftStep.floorTick) this.liftFloorTick(liftStep.floorTick);
    if (liftStep.event === 'arrived') {
      // The ding is positional, so its own caption carries the real side (A-13).
      this.vfx.trigger('liftDoors', { x: this.world.liftButton.x, z: this.world.liftButton.z });
      // Q16: heard from the floor the car left, at that floor's shaft - not at
      // the ear of the player, who is already on the way to the new floor.
      this.sound.play('lift_ding', { position: liftStep.noise });
      // Twist 2: the arrival dings at the shaft on all five floors, and the far
      // ones are the ones the player is not standing in.
      this.emitShaftNoise(liftStep.shaft);
      if (this.lift.floor !== this.floorNumber) {
        if (this.hud && typeof this.hud.subtitle === 'function') this.hud.subtitle('cue.lift.ding.elsewhere');
        this.loadFloor(this.lift.floor);
      }
    }
    // Q16: the doors hold their moment and then shut; the leaves in the
    // doorway are told, so the car reads as open, hold, shut.
    if (this.lift.state === LIFT_STATE.DOORS_SHUT && this.lastLiftState !== LIFT_STATE.DOORS_SHUT) {
      this.vfx.trigger('liftDoors', { open: false });
    }
    this.lastLiftState = this.lift.state;
    this.updateLiftCounter(dt);

    if (this.player.noiseRadius > 0) {
      const radius = this.player.noiseRadius * this.difficulty.noise;
      this.noise.emit(this.player.noiseRadius * this.difficulty.noise, this.player.position.x, this.player.position.z);
      // Q20: the player's own step, and what kind of step it was - the sprint is
      // the loud one, the crouch the quiet one.
      this.noteNoise(radius, this.player.crouching ? 'crouch' : (this.input && this.input.sprinting ? 'sprint' : 'walk'));
    }
    this.noise.decay(dt);

    // Hiding: E within reach of a spot gets you in, E again gets you out.
    const eDown = this.input.down(CONFIG.interact.key);
    const togglePress = this.pressed(CONFIG.hiding.key);
    if (togglePress) {
      if (this.hiding.hidden) this.leaveHiding();
      else this.tryHide();
    }
    // A noise within 2 m of a hiding spot gives the spot away.
    const revealed = this.hiding.revealedBy(this.noise);
    if (revealed && this.manager.floor === this.floorNumber) this.manager.checkSpot(revealed);

    // holdToInteract: 'hold' keeps the key down for the whole job, 'toggle'
    // latches on one press (see src/systems/InteractMode.js).
    const toggleMode = this.settings.get('holdToInteract') === 'toggle';
    const ePress = this.pressed(CONFIG.interact.key);
    const hasTarget = Boolean(this.interact.nearest(this.player.position));
    this.interactLatch = nextLatch({
      toggleMode,
      latch: this.interactLatch,
      ePress,
      togglePress,
      hidden: this.hiding.hidden,
      hasTarget,
    });
    const holding = holdingFor({ toggleMode, latch: this.interactLatch, eDown, togglePress, hidden: this.hiding.hidden });
    this.refreshWorkItems();
    const target = this.interact.update(dt, { playerPos: this.player.position, holding });
    if (this.interactLatch && !target) this.interactLatch = false;
    const result = this.tasks.update(dt, {
      playerPos: this.player.position,
      holding,
      targetId: target ? target.id : null,
    });
    // Twist 1: his floor is the objective's floor, and the floor's note follows
    // the task that was just worked.
    const managerHere = this.syncManager();
    this.refreshNoteItem();
    this.updateLiftPrompt();
    if (result.event === 'filed') this.fileTask();
    if (result.event === 'unlocked') this.deliverEmail(this.tasks.emailKey);
    // The server's beeps and the cue a completed hold makes (audit A-12).
    if (result.event === 'beep') this.sound.play('server_beep', { position: this.tasks.task.origin });
    if (result.event === 'complete') this.playTaskCue();
    // The signature is the last field: the pad's own line and the From line.
    if (result.event === 'complete') this.onTaskComplete();
    // Twist 3: the reply to the blank sender was sent at the terminal.
    if (result.event === 'replied') this.sendReply();

    this.sound.setListener({ x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw });
    if (managerHere) this.sound.setDuck(duckAmount(distanceBetween(this.player.position, this.manager.position)));
    // Twist 1: off the player's floor he is not simulated, cannot chase and
    // cannot catch.
    let caught = false;
    if (managerHere) {
      caught = this.manager.update(dt, this.player, this.noise, {
        torchOn: this.torch.on,
        playerFloor: this.floorNumber,
      });
    }
    if (this.manager.state !== this.lastManagerState) {
      if (this.manager.state === 'chase') {
        // The direction word is the real side of him, not a fixed tag (A-13).
        this.hud.subtitle(this.directedCue('cue.footsteps.slow', this.manager.position));
      }
      this.lastManagerState = this.manager.state;
    }
    if (caught) this.caught();
    if (managerHere) this.updateManagerFootsteps(dt);
    else this.managerStepTimer = 0;
    this.updatePhoneRing(dt);
    this.updateLampBuzz();

    if (this.liftFlash > 0) {
      this.liftFlash -= dt;
      if (this.liftFlash <= 0) this.setLiftPanel(CONFIG.lift.panelColor);
    }

    // Q18: the clock holds at 8:14 pm until the opening move lands, so the
    // night's clock starts its run on the frame the move ends.
    if (!opening) this.clock.tick(dt);
    this.lighting.update(dt, this.clock.minutes);
    // Q18: the first panel's beat is spent the moment its minute is reached:
    // from here the night is Q11's own schedule again.
    if (this.firstPanelBeat && !this.firstPanelBeat.fired && this.clock.minutes >= this.firstPanelBeat.minute) {
      this.firstPanelBeat.fired = true;
    }
    // Q11: the dead panels take their light shafts and a step of the hum with them.
    this.syncLampGlow();
    // Q13: the ceiling CCTV domes turn to face the player as they walk, and
    // their LED is the tell: red while the Manager is on this floor, amber
    // while he is not. It reads manager.floor / this.floorNumber - the state
    // the HUD already shows - and nothing else.
    if (this.world) {
      this.world.updateCctv(this.player.position, this.manager.floor === this.floorNumber, dt);
      // Q17: the badge reader beside the lift door. He walks past it and it reads
      // a badge: one positional beep at the reader's own place on the wall
      // (World.updateBadgeReader debounces it - edge-triggered, 3 s cooldown).
      // Off this floor there is nothing to read: the reader is still stepped, so
      // the cooldown runs on and he has to walk into the radius again when he
      // does come back. It is dressing: it alerts nothing and changes nothing.
      const badge = this.world.updateBadgeReader(
        managerHere ? this.manager.position : null,
        dt,
      );
      if (badge?.beeped) this.sound.play('badge_beep', { position: badge.position });
    }
    // Q12: the building's night sounds, and the power drop the first dead panel
    // is - it reads the count Lighting has just written, so it lands on the
    // frame the panel goes out.
    this.updateNightSounds(dt);
    this.vfx.update(dt, {
      camera: this.player.camera,
      torchOn: this.torch.on,
      clockProgress: this.clock.progress,
    });
    this.email.setVisible(this.input.down('Tab'));
    // R4: the rule is asked again here, after the move has been stepped, rather
    // than reusing `guideOn` from the top of the frame. On the frame the opening
    // move lands, `guideOn` was still false (it was read while the move was
    // running), so the old line kept the arrow off for one frame too many: the
    // guide is on from the landing frame itself.
    if (CONFIG.guide.enabled && guideVisible(this)) this.updateGuide(dt);

    this.hud.update({
      clock: this.clock,
      // Twist 1: on a floor he is not on, the state line says so.
      state: managerHere ? this.manager.state : 'absent',
      noise: this.noise.level,
      maxNoise: CONFIG.noise.sprint * this.difficulty.noise,
      objective: this.objectiveText,
      keycard: this.keycardLevel,
    });

    if (this.clock.done && !this.ended) this.endNight();
  }

  /**
   * The guide marker, one frame: aim at the current objective and float the
   * arrow ahead of the player on that bearing. `this.guide` keeps the numbers
   * ({ goal, turn, distance }) so a test or the HUD can read them.
   * @param {number} dt seconds
   */
  updateGuide(dt) {
    const player = { x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw };
    const goal = currentGoal(this, CONFIG);
    this.guide = { goal, ...guideAim(player, goal) };
    this.guideMarker.setVisible(true);
    this.guideMarker.update(dt, guideMarkerPlacement(player, goal, CONFIG.guide), player.yaw);
  }

  /**
   * Q15: an email arrives. One place does all three things the inbox does: the
   * panel takes the mail (so the sender line and the body are on Tab), the
   * unread counter goes up by one, and the new-mail ping plays.
   *
   * `chime: false` is for the two moments the mail is there without anything
   * arriving in the player's ears: the mail the night boots with, and the one
   * a night change puts back in the panel. Everything else - the next job's
   * email, when the task chain unlocks it - chimes.
   *
   * @param {string} key the email key ('printer', 'file', 'signature', ...)
   * @param {{chime?: boolean}} [options]
   * @returns {number} the unread count now on screen
   */
  deliverEmail(key, { chime = true } = {}) {
    if (this.email && typeof this.email.receive === 'function') this.email.receive(key);
    const unread = this.hud && typeof this.hud.mailArrived === 'function'
      ? this.hud.mailArrived()
      : 0;
    if (chime && this.sound) this.sound.play('new_mail');
    return unread;
  }

  /** Filing a task jumps the clock, raises the keycard level and shortens the patrol. */
  fileTask() {
    this.filedTasks.push(this.tasks.taskId);
    this.sound.play('email_chime');
    this.clock.advance(this.tasks.clockJump);
    this.keycardLevel = Math.min(CONFIG.keycard.maxLevel, this.keycardLevel + CONFIG.task.keycardGain);
    this.rebuildPatrol();
    // S1: filing is the win state of the loop - the building answers, all three
    // within this one frame. Scaled by how many fields are filed and clamped,
    // so night 1's first field is a nudge and not a beating.
    this.applyFilingPayoff();
    this.events.emit('filed');
    // Q19: a filed task is a save point - the task, the count and the keycard
    // it just raised all go down together.
    this.saveNight();
  }

  /**
   * S1: the building's answer to a filed field. Three named changes, one place:
   *
   *  - the floor's lights step down one step (Lighting.setFiledFields -
   *    CONFIG.lighting.filing.stepPerField per filed field, clamped at .floor,
   *    so the floor is dim and never pitch black);
   *  - a new email lands in the inbox (deliverEmail, the one place an email
   *    arrives: the panel takes it, the unread badge goes up, the ping plays).
   *    Its text is the string table's email.filed.<n>.* - no UI text here;
   *  - the Manager goes into his filing shift (Manager.startFiledShift): for
   *    CONFIG.manager.filing.shiftSeconds he walks the patrol faster and hears
   *    a noise a little past its own radius, both scaled by the filed count
   *    and clamped, and both ending on their own when the shift runs out.
   *
   * Everything is scaled by the number of filed fields, so the first field of
   * night 1 is 0.94 on the lights, 1.05x on his patrol speed and 0.6 m on his
   * hearing - and the fifth is 0.70, 1.25x and 2.4 m, which is the last of it.
   * @returns {number} the filed count the payoff was applied for
   */
  applyFilingPayoff() {
    const filed = this.filedTasks.length;
    if (this.lighting && typeof this.lighting.setFiledFields === 'function') {
      this.lighting.setFiledFields(filed);
    }
    if (this.manager && typeof this.manager.startFiledShift === 'function') {
      this.manager.startFiledShift(CONFIG.manager.filing.shiftSeconds, filed);
    }
    this.deliverEmail(filedEmailKey(filed));
    return filed;
  }

  /**
   * True on the frame a key goes down and not on the frames it is held. Each
   * key must be asked about every frame for its state to stay current.
   * @param {string} code the KeyboardEvent code, e.g. 'KeyF'
   */
  pressed(code) {
    const down = this.input.down(code);
    const was = this.keyState.get(code) ?? false;
    this.keyState.set(code, down);
    return down && !was;
  }

  /** F: switch the torch on or off. An empty cell clicks instead. */
  toggleTorch() {
    const what = this.torch.toggle();
    this.events.emit('torch', { event: what, on: this.torch.on });
    return what;
  }

  /** R: put a spare battery in. The swap is a 4 m noise event at the player. */
  swapBattery() {
    const swap = this.torch.swap();
    if (!swap) return null;
    if (swap.noiseRadius > 0) {
      this.noise.emit(swap.noiseRadius, this.player.position.x, this.player.position.z);
      this.noteNoise(swap.noiseRadius, 'battery');
    }
    this.events.emit('torch', { event: 'swap', spares: this.torch.spares });
    return swap;
  }

  /**
   * E near a hiding spot: get into it. The camera drops, the player cannot
   * move and the Manager cannot see them.
   * @returns {object|null} the spot, or null if none is in reach
   */
  tryHide() {
    const spot = this.hiding.nearest(this.player.position, this.floorNumber);
    if (!spot) return null;
    this.hiding.enter(spot, this.floorNumber);
    this.player.position.set(spot.x, 0, spot.z);
    this.player.hide();
    this.events.emit('hide', spot);
    return spot;
  }

  /** E again: come out of the hiding spot. */
  leaveHiding() {
    if (!this.hiding.hidden) return null;
    const spot = this.hiding.spot;
    this.hiding.leave();
    this.player.unhide();
    this.events.emit('unhide', spot);
    return spot;
  }

  /** 9:00 am: the doors open, and the ending says which way the night went. */
  /** One option changed: apply the ones the 3D side owns. */
  /**
   * The prompt under the objective while the player stands at the lift: what
   * the button will do right now. Two presses are needed to travel - one calls
   * the car, one rides - and that was invisible (the owner held E and nothing
   * seemed to happen).
   */
  updateLiftPrompt() {
    if (!this.hud || typeof this.hud.setActionHint !== 'function') return;
    // The note and the terminal have their own prompts, and they win.
    const own = this.targetPrompt();
    if (own !== null) {
      this.hud.setActionHint(own);
      return;
    }
    // The terminal that cannot be worked yet: say why, rather than show nothing.
    const term = this.props && this.props.interactables
      ? this.props.interactables.find((i) => i.id === CONFIG.task.terminalId)
      : null;
    if (term && term.ready === false && !this.hiding.hidden) {
      const near = Math.hypot(this.player.position.x - term.x, this.player.position.z - term.z);
      if (near <= CONFIG.interact.range) {
        this.hud.setActionHint(STRINGS['hud.terminal.notYet'] ?? '');
        return;
      }
    }
    const b = this.world && this.world.liftButton;
    if (!b || this.hiding.hidden || this.paused || this.ended) {
      this.hud.setActionHint('');
      return;
    }
    const d = Math.hypot(this.player.position.x - b.x, this.player.position.z - b.z);
    if (d > CONFIG.interact.range) {
      this.hud.setActionHint('');
      return;
    }
    const state = this.lift.state;
    if (state === 'called' || state === 'arrived') {
      this.hud.setActionHint(STRINGS['hud.lift.coming']);
      return;
    }
    if (state === 'doors open' || state === 'doors shut') {
      // Q16: the doors shut again after their hold, but the car is still
      // parked here, so the prompt still offers the ride.
      if (!this.lift.isParkedAt(this.floorNumber)) {
        this.hud.setActionHint(STRINGS['hud.lift.call']);
        return;
      }
      const to = this.lift.nextFloor(this.floorNumber, this.keycardLevel);
      this.hud.setActionHint(STRINGS['hud.lift.ride'].replace('{floor}', String(to)));
      return;
    }
    this.hud.setActionHint(STRINGS['hud.lift.call']);
  }

  /**
   * The prompt for the thing the player is standing at, when it is not the
   * lift: the floor's note, or the terminal's reply to the blank sender.
   * @returns {string|null} the prompt, or null when neither is the target
   */
  targetPrompt() {
    const target = this.interact && this.interact.target;
    if (!target) return null;
    if (target.id === CONFIG.notes.id) {
      const key = this.notes.promptFor(this.floorNumber);
      return STRINGS[key] ?? '';
    }
    if (target.id === CONFIG.task.terminalId) {
      // Twist 3: the second action, under the prompt the player already reads.
      if (this.tasks.canReply) return STRINGS['hud.terminal.reply'] ?? '';
      if (this.tasks.replied) return STRINGS['hud.terminal.replied'] ?? '';
      // Nothing to file yet: say so rather than let a ring grow on the screen.
      if (this.tasks.state !== 'complete' && this.tasks.state !== 'filed') {
        return STRINGS['hud.terminal.notYet'] ?? '';
      }
      return '';
    }
    return null;
  }

  applySetting(key, value) {
    if (key === 'fov' && this.player) {
      this.player.camera.fov = value;
      this.player.camera.updateProjectionMatrix();
    }
    // Settings.js has no quality key yet; if one is added, it switches the
    // preset here with no other change.
    if (key === 'quality' && this.post) this.applyQuality(value);
    if (key === 'difficulty') this.applyDifficulty();
    // A-05: reduce flicker - the lamps hold a steady level, no sine-pair flicker.
    if (key === 'reduceFlicker' && this.lighting) this.lighting.setReduceFlicker(value);
    // Q5: reduce motion - the caught cut and the respawn fade are not raised.
    if (key === 'reduceMotion') this.setReduceMotion(value);
    // A-04: head bob - 0 % is no bob at all, 100 % is the full 3.5 cm dip.
    if (key === 'headBob' && this.player) this.player.setHeadBob(value);
  }

  /**
   * Q5: one switch for the night's motion. The caught cut and the respawn fade
   * are the two triggers in MOTION_VFX; triggerVfx() reads this.
   * @param {unknown} on
   * @returns {boolean} the value now in force
   */
  setReduceMotion(on) {
    this.reduceMotion = Boolean(on);
    return this.reduceMotion;
  }

  /**
   * Raise a vfx trigger, unless reduce motion says this one is motion.
   * @param {string} name one of EFFECT_NAMES (src/vfx/effects.js)
   * @param {object} [opts] the event's own numbers
   * @returns {boolean} true when the trigger was raised
   */
  triggerVfx(name, opts) {
    if (this.reduceMotion && MOTION_VFX.has(name)) return false;
    if (!this.vfx || typeof this.vfx.trigger !== 'function') return false;
    return this.vfx.trigger(name, opts) !== false;
  }

  /**
   * Q20: the noise object the interact system emits into. The difficulty
   * multiplier is applied here, and every noise it makes is written on the
   * night's record with its cause, so the record and the field agree on how
   * loud the work was.
   * @returns {{emit: (radius: number, x: number, z: number) => void}}
   */
  makeScaledNoise() {
    return {
      emit: (radius, x, z) => {
        const scaled = radius * this.difficulty.noise;
        this.noise.emit(scaled, x, z);
        this.noteNoise(scaled, this.workNoiseCause(radius));
      },
    };
  }

  /**
   * Q20: write a noise the player's own action made on the night's record. The
   * loudest one stands and keeps its cause; a quieter one does not replace it.
   * The radius is the one the noise field was handed, difficulty included, so
   * the record and the field agree on how loud it was.
   * @param {number} radius how far it carried, in metres
   * @param {string} cause one of LOUD_CAUSES (src/systems/NightRecord.js)
   * @returns {number} the peak so far
   */
  noteNoise(radius, cause) {
    if (!this.nightRecord || typeof this.nightRecord.noteNoise !== 'function') return 0;
    return this.nightRecord.noteNoise(radius, cause);
  }

  /**
   * Q20: the Manager caught the player, and the clock lost `minutes` to it.
   * @param {number} minutes the minutes the clock actually moved
   * @returns {number} the catches so far
   */
  noteCaught(minutes) {
    if (!this.nightRecord || typeof this.nightRecord.noteCaught !== 'function') return 0;
    return this.nightRecord.noteCaught(minutes);
  }

  /**
   * Q20: what the interact system's noise was, by the radius it asked for. The
   * hold pulses are the work (CONFIG.interact.workNoise); the task object's own
   * radius is the work too, except the printer - the loud one the night-1 chain
   * has - which the record names.
   * @param {number} radius the radius before the difficulty multiplier
   * @returns {string} one of LOUD_CAUSES
   */
  workNoiseCause(radius) {
    const base = Number(radius);
    const tasks = this.tasks;
    if (!Number.isFinite(base) || !tasks) return 'work';
    if (base === Number(tasks.noiseRadius) && tasks.taskId === 'printer') return 'printer';
    return 'work';
  }

  endNight() {
    this.ended = true;
    this.guideMarker.setVisible(false);   // the night is over: the marker goes
    if (this.hud && typeof this.hud.hideNote === 'function') this.hud.hideNote();
    // The four endings (twists.md 4), in order, first match wins.
    const kind = pickEnding({
      filed: this.filedTasks.length,
      flags: this.flags,
      floorNumber: this.floorNumber,
      corner: inCornerOffice(this.player.position),
    });
    // Q20: the night's record - what the run actually did. The fields filed are
    // the task system's own count (filedTasks, which fileTask() keeps from
    // tasks.taskId), the catches and the minutes the clock lost are the record's
    // own, and the ending is the kind just picked. Nothing is filled in here.
    const record = recordView(this.nightRecord, {
      filed: this.filedTasks.length,
      filedTotal: taskKeysFor(this.night === CONFIG.night.annexe ? 2 : 1).length,
      ending: kind,
    });
    const timeMinutes = Math.round(this.clock.minutes - CONFIG.clock.startMinutes);
    // Q5: the night's real duration, and the best on this device. A night that
    // never went through startNight() has no run time, and the ending shows no
    // timer line rather than a made-up 0:00.
    const runSeconds = this.nightTimer ? this.nightTimer.stop() : null;
    const best = recordBestTime(this.storage, runSeconds);
    // The second night (twists.md 5): the night is written down just before the
    // ending screen. nights counts up.
    this.remember = writeRemember(this.storage, {
      nights: this.remember.nights + 1,
      ending: kind,
      floor: this.floorNumber,
      filed: this.filedTasks,
    });
    // Q19: the night is over - the save goes with it. A finished night is not a
    // night to continue; the next boot opens on the title with no continue line.
    this.clearSavedNight();
    this.hud.showEnding(kind, {
      filedTasks: this.filedTasks,
      timeMinutes,
      runSeconds,
      bestSeconds: best.best,
      // Q9: the ending says which night it was.
      night: this.night,
      // Q20: and what the run actually did, one small list under the card.
      record,
    });
    this.events.emit('ended', { kind, night: this.night });
  }

  /** The Manager has the player: black screen, a line, 20 minutes gone. */
  caught() {
    this.sound.play('caught_sting');
    this.triggerVfx('caughtCut');   // Q5: skipped under reduce motion
    this.caughtTimer = CONFIG.caught.screenSeconds;
    // Q20: the minutes the clock actually loses - the caught penalty, clamped
    // by the end of the night, so the record never claims a minute the clock
    // did not take.
    const before = this.clock.minutes;
    this.clock.advance(CONFIG.clock.caughtPenalty);
    this.noteCaught(this.clock.minutes - before);
    const index = (this.caughtLine % CONFIG.caught.lineCount) + 1;
    this.caughtLineEl.textContent = STRINGS[`caught.${index}`];
    this.caughtEl.classList.remove('hidden');
    this.events.emit('caught');
  }

  /** Fade back in: the player wakes at the lift, the Manager waits. */
  recoverFromCaught() {
    this.caughtEl.classList.add('hidden');
    this.triggerVfx('respawnFade');   // Q5: skipped under reduce motion
    this.caughtLine += 1;
    this.noise.clear();
    this.player.respawn();
    this.manager.startGrace(CONFIG.manager.caughtGrace);
  }

  /**
   * One frame: the scene through the whole post chain (the HUD is DOM, outside
   * the canvas, so it is not in the chain), and the frame time and draw calls
   * the pause screen reads.
   * @param {number} [dt] seconds since the last frame
   */
  render(dt = 0) {
    this.frameTimer.push(dt);
    this.checkAdaptiveQuality(dt);
    this.renderer.info.reset();
    this.post.render(dt);
    this.frameTimer.setDrawCalls(this.renderer.info.render.calls);
    this.updateBench(dt);
  }
}
