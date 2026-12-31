import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Loop } from './Loop.js';
import { Input } from './Input.js';
import { EventBus } from './EventBus.js';
import { World } from '../world/World.js';
import { FLOOR_1, FLOOR_1_PATROL } from '../world/layouts/floor1.js';
import { findSpawn } from '../world/Collision.js';
import { Player } from '../player/Player.js';
import { NoiseField } from '../player/NoiseField.js';
import { Manager } from '../entities/Manager.js';
import { Lighting } from '../systems/Lighting.js';
import { Clock } from '../systems/Clock.js';
import { Hud } from '../ui/Hud.js';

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
    this.manager = new Manager(this.scene, this.world.patrolPoints(FLOOR_1_PATROL), FLOOR_1);
    this.lighting = new Lighting(this.scene);
    this.lighting.addLamp(this.spawn.x + 6, this.spawn.z + 4);
    this.lighting.addLamp(this.spawn.x + 24, this.spawn.z + 14);
    this.lighting.addLamp(this.spawn.x + 12, this.spawn.z + 24);
    this.clock = new Clock();
    this.hud = new Hud();
    this.events = new EventBus();
    this.input = new Input();
    this.loop = new Loop({ update: (dt) => this.update(dt), render: () => this.render() });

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

  update(dt) {
    const mouse = this.input.consumeMouse();
    this.player.applyMouse(mouse.yawDelta, mouse.pitchDelta);
    this.player.update(dt, this.input, FLOOR_1);

    if (this.player.noiseRadius > 0) {
      this.noise.emit(this.player.noiseRadius, this.player.position.x, this.player.position.z);
    }
    this.noise.decay(dt);

    const caught = this.manager.update(dt, this.player, this.noise);
    if (caught) {
      this.player.respawn();
      this.events.emit('caught');
    }

    this.clock.tick(dt);
    this.lighting.update(dt, this.clock.progress);

    this.hud.update({
      clock: this.clock,
      state: this.manager.state,
      noise: this.noise.level,
      maxNoise: CONFIG.noise.sprint,
    });

    if (this.clock.done) this.hud.setObjective('9:00 am — the doors unlock');
  }

  render() {
    this.renderer.render(this.scene, this.player.camera);
  }
}
