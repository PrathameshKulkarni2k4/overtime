import * as THREE from 'three';
import { CONFIG, difficultyMultipliers } from '../config.js';
import { Loop } from './Loop.js';
import { Input } from './Input.js';
import { EventBus } from './EventBus.js';
import { World, FLOORS } from '../world/World.js';
import { Props } from '../world/Props.js';
import { createRearrangeState } from '../world/Rearrange.js';
import {
  cellOfPoint,
  rearrangeStep,
} from '../world/RearrangeGuard.js';
import { Player } from '../player/Player.js';
import { NoiseField } from '../player/NoiseField.js';
import { Interact } from '../player/Interact.js';
import { Torch } from '../player/Torch.js';
import { Hiding } from '../player/Hiding.js';
import { Manager, escalatedRoute, advanceStepTimer } from '../entities/Manager.js';
import { Lighting } from '../systems/Lighting.js';
import { Clock } from '../systems/Clock.js';
import { Lift } from '../systems/Lift.js';
import { createTaskSystem, TASK_ORDER } from '../systems/TaskSystem.js';
import { currentGoal, guideAim, guideMarkerPlacement, guideVisible } from '../systems/Guide.js';
import { buildGuideMarker } from '../vfx/GuideMarker.js';
import { nextLatch, holdingFor } from '../systems/InteractMode.js';
import { createBench, formatBench } from '../render/bench.js';
import { Hud } from '../ui/Hud.js';
import { EmailPanel } from '../ui/EmailPanel.js';
import { STRINGS } from '../ui/strings.js';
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
 */
const QUIET_CUES = new Set(['footstep_carpet']);

/** The cue each task object makes when the hold on it completes (audit A-12). */
const TASK_CUES = { file: 'keyboard', stamp: 'stamp' };

/** A desk phone rings at scripted times (DESIGN.md, noise table): one ring every
 *  this many game minutes, with an 18 m noise where it stands. */
const PHONE_RING_MINUTES = 45;
const PHONE_NOISE_RADIUS = 18;

/** How near a lit lamp the player has to stand to hear its buzz, in metres. */
const LAMP_BUZZ_RANGE = 4.5;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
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
    // object's own radius) carries the same multiplier as the player's.
    this.scaledNoise = { emit: (radius, x, z) => this.noise.emit(radius * this.difficulty.noise, x, z) };
    this.props = new Props(this.scene);
    this.interact = new Interact(this.scene, [], this.scaledNoise);
    this.manager = new Manager(this.scene, [new THREE.Vector3()], FLOORS[CONFIG.building.firstFloor].map);
    this.lighting = new Lighting(this.scene);
    this.clock = new Clock();
    this.tasks = createTaskSystem(CONFIG);
    this.lift = new Lift(CONFIG);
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
    };
    this.hud.onResume = () => {
      this.paused = false;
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
    this.map = FLOORS[CONFIG.building.firstFloor].map;
    this.liftFlash = 0;
    this.pageDropped = false;
    this.caughtTimer = 0;
    this.caughtLine = 0;
    this.filedTasks = [];
    this.ended = false;
    this.bench = null;
    this.benchResult = null;
    this.interactLatch = false;   // holdToInteract: 'toggle' mode latch
    // The night has started once the title overlay is down: the cues that
    // belong to the night (a ringing phone, a buzzing lamp) wait for it.
    this.started = false;
    // The scripted desk phone: which ring is due, and the loop playing now.
    this.phoneRingIndex = 0;
    this.phoneRingTimer = 0;
    this.phoneHandle = null;
    // The lamp buzz loop, while the player stands under a lit lamp.
    this.lampBuzzHandle = null;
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
    this.applySetting('headBob', this.settings.get('headBob'));
    this.email.receive(CONFIG.task.printer.id);
    this.hud.applyStaticText();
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
    window.addEventListener('resize', () => this.resize());
    this.resize();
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
    this.started = true;
    this.input.requestLock(this.canvas);
    this.sound.unlock();
    this.sound.play('ambient_bed');
    this.sound.play('hum');
    return true;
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
    const entry = FLOORS[floorNumber];
    if (!entry) throw new Error(`No layout for floor ${floorNumber}`);

    if (this.world) {
      this.world.dispose();
      this.materials.revive();
    }
    this.floorNumber = floorNumber;
    this.noise.setFloor(floorNumber);
    this.manager.floor = floorNumber;
    this.floorName = entry.name;
    this.map = entry.map;
    this.world = new World(this.scene, entry.map, {
      lift: entry.lift,
      task: entry.task,
      hides: entry.hides,
    });

    // Floor 1's printer, terminal and page belong to floor 1 only.
    this.showFloorOneProps(floorNumber === 1);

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

    this.lift.setPosition(this.world.liftButton.x, this.world.liftButton.z);

    // The Manager's route is the floor's patrol loop, shortened by the tasks
    // already filed: see patrolRoute().
    const manager = this.manager;
    manager.grid = entry.map;
    manager.blocked = this.world.blocked;
    manager.graceTimer = 0;
    manager.setRoute(this.patrolRoute(entry));
    this.hiding.setSpots(this.world.hideSpots);

    // A new floor starts the rearrangement over: no cooldown, no swaps spent.
    this.rearrangeState = createRearrangeState(CONFIG.rearrange);
    this.rearrangeScan = 0;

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
    const entry = FLOORS[this.floorNumber];
    if (!entry) return;
    this.manager.grid = this.map;
    this.manager.setRoute(this.patrolRoute(entry));
    this.events.emit('escalate', {
      filed: this.filedTasks.length,
      waypoints: this.manager.waypoints.length,
    });
  }

  /**
   * Props.js is another worker's file this milestone, so floor 1's three props
   * are shown and hidden by hand instead of through a Props method.
   */
  showFloorOneProps(visible) {
    // Every mesh of the floor-1 props, not just the body: the terminal screen
    // and the printer top were left floating on the other floors.
    for (const mesh of this.props.floorOneMeshes) mesh.visible = visible;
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
      // 'printer' and left the file task unworkable.
      const taskId = TASK_ORDER[this.floorNumber - 1] || task.id;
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
    return items;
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

    this.rearrangeScan -= dt;
    if (this.rearrangeScan > 0) return;
    this.rearrangeScan = CONFIG.rearrange.scanIntervalSeconds;

    const cell = CONFIG.cell;
    const entry = FLOORS[this.floorNumber];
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
        patrol: entry.patrol,
      },
      CONFIG,
    );
    if (!result.swapped) return;

    // The wall has moved: the grid the player collides against, the walls on
    // screen and the Manager's map all become the new one.
    this.map = result.grid;
    this.world.setGrid(result.grid);
    this.manager.grid = result.grid;
    this.events.emit('rearrange', result);
    this.vfx.trigger('rearrange');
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
    for (const name of ['carpet', 'ceiling']) {
      const material = this.materials.get(name);
      if (!material) continue;
      for (const tex of [material.map, material.roughnessMap, material.normalMap]) {
        if (!tex) continue;
        tex.repeat.set(cols, rows);
        tex.needsUpdate = true;
      }
    }
  }

  /** A completed hold on an interactable. */
  onInteract(item) {
    if (item.id === CONFIG.task.printer.id) {
      this.sound.play('printer', { position: { x: item.x, z: item.z } });
      this.props.dropPage();
      this.vfx.trigger('paperPickup', { x: this.world.liftButton.x, z: this.world.liftButton.z });
      this.pageDropped = true;
    } else if (item.id === CONFIG.lift.buttonId) {
      this.pressLift();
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
   * keyboard and the stamp are played here.
   * @returns {object|null} the sound handle
   */
  playTaskCue() {
    const cue = TASK_CUES[this.tasks.taskId];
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
    this.phoneHandle = this.sound.play('phone_ring', { position: at });
    // One cycle of the loop, then silence until the next scripted ring.
    this.phoneRingTimer = RECIPES.phone_ring.length;
    this.noise.emit(PHONE_NOISE_RADIUS, at.x, at.z);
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

  /**
   * The buzz of the nearest lit lamp, in world metres, or null when the player
   * is not standing near one.
   * @returns {{x: number, z: number}|null}
   */
  nearestLitLamp() {
    const lamps = this.lighting && this.lighting.lamps;
    if (!Array.isArray(lamps)) return null;
    let best = null;
    let bestDistance = LAMP_BUZZ_RANGE;
    for (const lamp of lamps) {
      if (!lamp || !lamp.light || lamp.light.visible === false) continue;
      const at = { x: lamp.light.position.x, z: lamp.light.position.z };
      const distance = distanceBetween(this.player.position, at);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = at;
      }
    }
    return best;
  }

  /**
   * Start the lamp buzz when the player comes under a lit lamp and stop it when
   * they leave. Only the two transitions play, so the caption is not repeated
   * every frame (audit A-12).
   */
  updateLampBuzz() {
    if (!this.started) return;
    const at = this.nearestLitLamp();
    if (at && !this.lampBuzzHandle) {
      this.lampBuzzHandle = this.sound.play('lamp_buzz', { position: at });
    } else if (!at && this.lampBuzzHandle) {
      const handle = this.lampBuzzHandle;
      this.lampBuzzHandle = null;
      if (typeof handle.stop === 'function') handle.stop();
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
    if (result.noise) this.noise.emit(result.noise.radius, result.noise.x, result.noise.z);
    if (result.light) this.flashLiftPanel(result.light.color, result.light.seconds);
    this.events.emit('lift', result);
    return result;
  }

  flashLiftPanel(color, seconds) {
    this.setLiftPanel(color);
    this.liftFlash = seconds;
  }

  setLiftPanel(color) {
    const panel = this.world.liftPanel;
    if (!panel) return;
    panel.material.color.setHex(color);
    panel.material.emissive.setHex(color);
  }

  update(dt) {
    // The marker goes with the screens that stop the night: the title, the
    // pause screen, the caught sheet and the ending. It is asked before the
    // early returns below so the fade-out still runs on those frames.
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
    }
    if (liftStep.event === 'arrived') {
      // The ding is positional, so its own caption carries the real side (A-13).
      this.vfx.trigger('liftDoors', { x: this.world.liftButton.x, z: this.world.liftButton.z });
      this.sound.play('lift_ding', { position: this.world.liftButton });
      if (this.lift.floor !== this.floorNumber) this.loadFloor(this.lift.floor);
    }

    if (this.player.noiseRadius > 0) {
      this.noise.emit(this.player.noiseRadius * this.difficulty.noise, this.player.position.x, this.player.position.z);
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
    if (revealed) this.manager.checkSpot(revealed);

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
    const target = this.interact.update(dt, { playerPos: this.player.position, holding });
    if (this.interactLatch && !target) this.interactLatch = false;
    const result = this.tasks.update(dt, {
      playerPos: this.player.position,
      holding,
      targetId: target ? target.id : null,
    });
    this.updateLiftPrompt();
    if (result.event === 'filed') this.fileTask();
    if (result.event === 'unlocked') this.email.receive(this.tasks.taskId);
    // The server's beeps and the cue a completed hold makes (audit A-12).
    if (result.event === 'beep') this.sound.play('server_beep', { position: this.tasks.task.origin });
    if (result.event === 'complete') this.playTaskCue();

    this.sound.setListener({ x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw });
    this.sound.setDuck(duckAmount(distanceBetween(this.player.position, this.manager.position)));
    const caught = this.manager.update(dt, this.player, this.noise, { torchOn: this.torch.on });
    if (this.manager.state !== this.lastManagerState) {
      if (this.manager.state === 'chase') {
        // The direction word is the real side of him, not a fixed tag (A-13).
        this.hud.subtitle(this.directedCue('cue.footsteps.slow', this.manager.position));
      }
      this.lastManagerState = this.manager.state;
    }
    if (caught) this.caught();
    this.updateManagerFootsteps(dt);
    this.updatePhoneRing(dt);
    this.updateLampBuzz();

    if (this.liftFlash > 0) {
      this.liftFlash -= dt;
      if (this.liftFlash <= 0) this.setLiftPanel(CONFIG.lift.panelColor);
    }

    this.clock.tick(dt);
    this.lighting.update(dt, this.clock.minutes);
    this.vfx.update(dt, {
      camera: this.player.camera,
      torchOn: this.torch.on,
      clockProgress: this.clock.progress,
    });
    this.email.setVisible(this.input.down('Tab'));
    if (guideOn && guideVisible(this)) this.updateGuide(dt);

    this.hud.update({
      clock: this.clock,
      state: this.manager.state,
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

  /** Filing a task jumps the clock, raises the keycard level and shortens the patrol. */
  fileTask() {
    this.filedTasks.push(this.tasks.taskId);
    this.sound.play('email_chime');
    this.clock.advance(this.tasks.clockJump);
    this.keycardLevel = Math.min(CONFIG.keycard.maxLevel, this.keycardLevel + CONFIG.task.keycardGain);
    this.rebuildPatrol();
    this.events.emit('filed');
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
    if (state === 'doors open' && this.lift.floor === this.floorNumber) {
      const to = this.lift.nextFloor(this.floorNumber, this.keycardLevel);
      this.hud.setActionHint(STRINGS['hud.lift.ride'].replace('{floor}', String(to)));
      return;
    }
    this.hud.setActionHint(STRINGS['hud.lift.call']);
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
    // A-04: head bob - 0 % is no bob at all, 100 % is the full 3.5 cm dip.
    if (key === 'headBob' && this.player) this.player.setHeadBob(value);
  }

  endNight() {
    this.ended = true;
    this.guideMarker.setVisible(false);   // the night is over: the marker goes
    const kind = this.filedTasks.length >= TASK_ORDER.length ? 'filed' : 'left';
    const timeMinutes = Math.round(this.clock.minutes - CONFIG.clock.startMinutes);
    this.hud.showEnding(kind, { filedTasks: this.filedTasks, timeMinutes });
    this.events.emit('ended', { kind });
  }

  /** The Manager has the player: black screen, a line, 20 minutes gone. */
  caught() {
    this.sound.play('caught_sting');
    this.vfx.trigger('caughtCut');
    this.caughtTimer = CONFIG.caught.screenSeconds;
    this.clock.advance(CONFIG.clock.caughtPenalty);
    const index = (this.caughtLine % CONFIG.caught.lineCount) + 1;
    this.caughtLineEl.textContent = STRINGS[`caught.${index}`];
    this.caughtEl.classList.remove('hidden');
    this.events.emit('caught');
  }

  /** Fade back in: the player wakes at the lift, the Manager waits. */
  recoverFromCaught() {
    this.caughtEl.classList.add('hidden');
    this.vfx.trigger('respawnFade');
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
