import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Loop } from './Loop.js';
import { Input } from './Input.js';
import { EventBus } from './EventBus.js';
import { World } from '../world/World.js';
import { Props } from '../world/Props.js';
import { FLOOR_1, FLOOR_1_PATROL } from '../world/layouts/floor1.js';
import { findSpawn } from '../world/Collision.js';
import { Player } from '../player/Player.js';
import { NoiseField } from '../player/NoiseField.js';
import { Interact } from '../player/Interact.js';
import { Manager } from '../entities/Manager.js';
import { Lighting } from '../systems/Lighting.js';
import { Clock } from '../systems/Clock.js';
import { createTaskSystem } from '../systems/TaskSystem.js';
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

    this.world = new World(this.scene, FLOOR_1);
    this.spawn = findSpawn(FLOOR_1, CONFIG.cell);
    this.player = new Player(this.scene, this.spawn);
    this.noise = new NoiseField(CONFIG.noise.decayPerSecond);
    this.props = new Props(this.scene);
    this.interact = new Interact(this.scene, this.props.interactables, this.noise);
    this.manager = new Manager(this.scene, this.world.patrolPoints(FLOOR_1_PATROL), FLOOR_1);
    this.lighting = new Lighting(this.scene);
    this.lighting.addLamp(this.spawn.x + 6, this.spawn.z + 4);
    this.lighting.addLamp(this.spawn.x + 24, this.spawn.z + 14);
    this.lighting.addLamp(this.spawn.x + 12, this.spawn.z + 24);
    this.clock = new Clock();
    this.tasks = createTaskSystem(CONFIG);
    this.hud = new Hud();
    this.email = new EmailPanel();
    this.events = new EventBus();
    this.input = new Input();
    this.loop = new Loop({ update: (dt) => this.update(dt), render: () => this.render() });

    this.keycardLevel = 0;
    this.caughtTimer = 0;
    this.caughtLine = 0;
    this.caughtEl = document.getElementById('caught');
    this.caughtLineEl = document.getElementById('caught-line');

    this.interact.onComplete = (item) => {
      if (item.id === CONFIG.task.printer.id) this.props.dropPage();
    };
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

  update(dt) {
    if (this.caughtTimer > 0) {
      this.caughtTimer -= dt;
      if (this.caughtTimer <= 0) this.recoverFromCaught();
      return;
    }

    const mouse = this.input.consumeMouse();
    this.player.applyMouse(mouse.yawDelta, mouse.pitchDelta);
    this.player.update(dt, this.input, FLOOR_1);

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

    const caught = this.manager.update(dt, this.player, this.noise);
    if (caught) this.caught();

    this.clock.tick(dt);
    this.lighting.update(dt, this.clock.progress);
    this.email.setVisible(this.input.down('Tab'));

    this.hud.update({
      clock: this.clock,
      state: this.manager.state,
      noise: this.noise.level,
      maxNoise: CONFIG.noise.sprint,
      objective: this.objectiveText,
    });
  }

  /** Filing a task jumps the clock and raises the keycard level. */
  fileTask() {
    this.clock.advance(this.tasks.clockJump);
    this.keycardLevel += CONFIG.task.keycardGain;
    this.events.emit('filed');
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

  /** Fade back in: the player wakes at the entrance, the Manager waits. */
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
