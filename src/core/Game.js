import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Loop } from './Loop.js';
import { Input } from './Input.js';
import { EventBus } from './EventBus.js';
import { World, FLOORS } from '../world/World.js';
import { Props } from '../world/Props.js';
import { findSpawn } from '../world/Collision.js';
import { createRearrangeState } from '../world/Rearrange.js';
import {
  cellOfPoint,
  rearrangeStep,
} from '../world/RearrangeGuard.js';
import { Player } from '../player/Player.js';
import { NoiseField } from '../player/NoiseField.js';
import { Interact } from '../player/Interact.js';
import { Manager } from '../entities/Manager.js';
import { Lighting } from '../systems/Lighting.js';
import { Clock } from '../systems/Clock.js';
import { Lift } from '../systems/Lift.js';
import { createTaskSystem, TASK_ORDER } from '../systems/TaskSystem.js';
import { Hud } from '../ui/Hud.js';
import { EmailPanel } from '../ui/EmailPanel.js';
import { STRINGS } from '../ui/strings.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070a);
    this.scene.fog = new THREE.FogExp2(0x05070a, 0.035);

    this.noise = new NoiseField(CONFIG.noise.decayPerSecond);
    this.props = new Props(this.scene);
    this.interact = new Interact(this.scene, [], this.noise);
    this.manager = new Manager(this.scene, [new THREE.Vector3()], FLOORS[CONFIG.building.firstFloor].map);
    this.lighting = new Lighting(this.scene);
    this.clock = new Clock();
    this.tasks = createTaskSystem(CONFIG);
    this.lift = new Lift(CONFIG);
    this.hud = new Hud();
    this.email = new EmailPanel();
    this.events = new EventBus();
    this.input = new Input();
    this.loop = new Loop({ update: (dt) => this.update(dt), render: () => this.render() });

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
    // The building's rearrangement: game seconds, the per-floor state, and the
    // scan timer that keeps the grid walk off most frames.
    this.gameSeconds = 0;
    this.rearrangeState = null;
    this.rearrangeScan = 0;
    this.caughtEl = document.getElementById('caught');
    this.caughtLineEl = document.getElementById('caught-line');

    this.player = new Player(this.scene, { x: 0, z: 0 });
    this.interact.onComplete = (item) => this.onInteract(item);
    this.loadFloor(CONFIG.building.firstFloor, { atLift: false });

    this.email.receive(CONFIG.task.printer.id);
    this.hud.applyStaticText();
    this.hud.setObjective(this.tasks.objectiveText);

    this.overlay = document.getElementById('overlay');
    this.overlay.addEventListener('click', () => {
      this.overlay.classList.add('hidden');
      this.input.requestLock(this.canvas);
    });
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.player.camera.aspect = w / h;
    this.player.camera.updateProjectionMatrix();
  }

  start() {
    this.loop.start();
  }

  /** The objective line: the task's, or the end of the night. */
  get objectiveText() {
    return this.clock.done ? STRINGS['objective.done'] : this.tasks.objectiveText;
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

    if (this.world) this.world.dispose();
    this.floorNumber = floorNumber;
    this.floorName = entry.name;
    this.map = entry.map;
    this.world = new World(this.scene, entry.map, {
      lift: entry.lift,
      task: entry.task,
      hides: entry.hides,
    });

    // Floor 1's printer, terminal and page belong to floor 1 only.
    this.showFloorOneProps(floorNumber === 1);

    const spawn = atLift
      ? this.world.center(entry.lift)
      : entry.spawn
        ? this.world.center(entry.spawn)
        : findSpawn(entry.map, CONFIG.cell);
    this.player.placeAt(spawn.x, spawn.z);

    this.interact.items = this.floorInteractables(entry);
    this.interact.item = null;
    this.interact.timer = 0;
    this.interact.committed = false;
    this.interact.pulseTimer = 0;

    this.lift.setPosition(this.world.liftButton.x, this.world.liftButton.z);

    // Manager.js is another worker's file this milestone: set its route by hand.
    const manager = this.manager;
    manager.grid = entry.map;
    manager.waypoints = this.world.patrolPoints(entry.patrol);
    manager.index = 0;
    manager.state = 'patrol';
    manager.position.copy(manager.waypoints[0]);
    manager.target.copy(manager.waypoints[0]);
    manager.graceTimer = 0;
    manager.mesh.position.set(manager.position.x, manager.mesh.position.y, manager.position.z);

    // A new floor starts the rearrangement over: no cooldown, no swaps spent.
    this.rearrangeState = createRearrangeState(CONFIG.rearrange);
    this.rearrangeScan = 0;

    this.applyLamps(entry.lamps);
    this.hud.setObjective(this.objectiveText);
    this.events.emit('floor', floorNumber);
  }

  /**
   * Props.js is another worker's file this milestone, so floor 1's three props
   * are shown and hidden by hand instead of through a Props method.
   */
  showFloorOneProps(visible) {
    this.props.printer.visible = visible;
    this.props.terminal.visible = visible;
    this.props.page.visible = visible && this.pageDropped;
  }

  /** What the player can hold E on, on this floor: its task object and the lift button. */
  floorInteractables(entry) {
    const items = [];
    if (this.floorNumber === 1) items.push(...this.props.interactables);

    if (entry.task) {
      const at = this.world.center(entry.task);
      const task = CONFIG.floorTask;
      const taskId = TASK_ORDER[this.floorNumber - 2] || task.id;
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
    while (lamps.length < cells.length) this.lighting.addLamp(0, 0);
    while (lamps.length > cells.length) {
      const lamp = lamps.pop();
      this.scene.remove(lamp.light);
      lamp.light.dispose?.();
    }
    cells.forEach((cell, i) => {
      const at = this.world.center(cell);
      lamps[i].light.position.set(at.x, lamps[i].light.position.y, at.z);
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
  }

  /** A completed hold on an interactable. */
  onInteract(item) {
    if (item.id === CONFIG.task.printer.id) {
      this.props.dropPage();
      this.pageDropped = true;
    } else if (item.id === CONFIG.lift.buttonId) {
      this.pressLift();
    }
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
    if (this.caughtTimer > 0) {
      this.caughtTimer -= dt;
      if (this.caughtTimer <= 0) this.recoverFromCaught();
      return;
    }

    const mouse = this.input.consumeMouse();
    this.player.applyMouse(mouse.yawDelta, mouse.pitchDelta);
    this.player.update(dt, this.input, this.map);
    this.updateRearrange(dt);

    // The lift travels, and its ding is a noise like any other.
    const liftStep = this.lift.update(dt);
    if (liftStep.noise && liftStep.noise.radius > 0) {
      this.noise.emit(liftStep.noise.radius, liftStep.noise.x, liftStep.noise.z);
    }
    if (liftStep.event === 'arrived' && this.lift.floor !== this.floorNumber) {
      this.loadFloor(this.lift.floor);
    }

    if (this.player.noiseRadius > 0) {
      this.noise.emit(this.player.noiseRadius, this.player.position.x, this.player.position.z);
    }
    this.noise.decay(dt);

    const holding = this.input.down(CONFIG.interact.key);
    const target = this.interact.update(dt, { playerPos: this.player.position, holding });
    const result = this.tasks.update(dt, {
      playerPos: this.player.position,
      holding,
      targetId: target ? target.id : null,
    });
    if (result.event === 'filed') this.fileTask();
    if (result.event === 'unlocked') this.email.receive(this.tasks.taskId);

    const caught = this.manager.update(dt, this.player, this.noise);
    if (caught) this.caught();

    if (this.liftFlash > 0) {
      this.liftFlash -= dt;
      if (this.liftFlash <= 0) this.setLiftPanel(CONFIG.lift.panelColor);
    }

    this.clock.tick(dt);
    this.lighting.update(dt, this.clock.progress);
    this.email.setVisible(this.input.down('Tab'));

    this.hud.update({
      clock: this.clock,
      state: this.manager.state,
      noise: this.noise.level,
      maxNoise: CONFIG.noise.sprint,
      objective: this.objectiveText,
      keycard: this.keycardLevel,
    });

    if (this.clock.done && !this.ended) this.endNight();
  }

  /** Filing a task jumps the clock and raises the keycard level. */
  fileTask() {
    this.filedTasks.push(this.tasks.taskId);
    this.clock.advance(this.tasks.clockJump);
    this.keycardLevel = Math.min(CONFIG.keycard.maxLevel, this.keycardLevel + CONFIG.task.keycardGain);
    this.events.emit('filed');
  }

  /** 9:00 am: the doors open, and the ending says which way the night went. */
  endNight() {
    this.ended = true;
    const kind = this.filedTasks.length >= TASK_ORDER.length ? 'filed' : 'left';
    const timeMinutes = Math.round(this.clock.minutes - CONFIG.clock.startMinutes);
    this.hud.showEnding(kind, { filedTasks: this.filedTasks, timeMinutes });
    this.events.emit('ended', { kind });
  }

  /** The Manager has the player: black screen, a line, 20 minutes gone. */
  caught() {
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
    this.caughtLine += 1;
    this.player.respawn();
    this.manager.startGrace(CONFIG.manager.caughtGrace);
  }

  render() {
    this.renderer.render(this.scene, this.player.camera);
  }
}
