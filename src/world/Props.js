import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * The grey-box props on floor 1: the printer, the terminal you file at and
 * the report page that drops when the print job finishes.
 */
export class Props {
  constructor(scene) {
    this.scene = scene;
    this.printer = this.buildPrinter();
    this.terminal = this.buildTerminal();
    this.page = this.buildPage();
    // Every mesh of the floor-1 props, so hiding the props hides all of them:
    // the terminal screen and the printer top are separate boxes on the scene
    // and were left floating on floors 2-5 (the cyan slab the owner saw).
    this.floorOneMeshes = [...this.printerParts, ...this.terminalParts, this.page];
    this.interactables = [
      {
        id: CONFIG.task.printer.id,
        x: CONFIG.props.printer.x,
        z: CONFIG.props.printer.z,
        holdSeconds: CONFIG.task.printer.holdSeconds,
        noiseRadius: CONFIG.task.printer.noiseRadius,
        warmupSeconds: CONFIG.task.printer.warmupSeconds,
        dropSeconds: CONFIG.task.printer.dropSeconds,
        pickupNoise: CONFIG.task.printer.pickupNoise,
      },
      {
        id: CONFIG.task.terminalId,
        x: CONFIG.props.terminal.x,
        z: CONFIG.props.terminal.z,
        holdSeconds: CONFIG.task.fileHoldSeconds,
        noiseRadius: CONFIG.interact.workNoise,
        warmupSeconds: CONFIG.task.terminalWarmupSeconds,
        dropSeconds: CONFIG.task.fileHoldSeconds,
        pickupNoise: CONFIG.task.terminalPickupNoise,
      },
    ];
  }

  box(width, height, depth, color, x, y, z) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.85 }),
    );
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    return mesh;
  }

  buildPrinter() {
    const p = CONFIG.props.printer;
    const body = this.box(p.width, p.height * 0.8, p.depth, p.body, p.x, p.height * 0.4, p.z);
    const top = this.box(p.width, p.height * 0.2, p.depth, p.top, p.x, p.height * 0.9, p.z);
    this.printerParts = [body, top];
    return body;
  }

  buildTerminal() {
    const t = CONFIG.props.terminal;
    const body = this.box(t.width, t.height, t.depth, t.body, t.x, t.height / 2, t.z);
    const screen = this.box(
      t.width * 0.8,
      t.height * 0.3,
      t.depth * 0.1,
      t.screen,
      t.x,
      t.height * 0.85,
      t.z + t.depth / 2,
    );
    screen.material.emissive = new THREE.Color(t.screen);
    this.terminalParts = [body, screen];
    return body;
  }

  buildPage() {
    const p = CONFIG.props.page;
    const page = new THREE.Mesh(
      new THREE.BoxGeometry(p.width, p.height * 0.02, p.height),
      new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9 }),
    );
    page.position.set(CONFIG.props.printer.x + p.offsetX, p.y, CONFIG.props.printer.z);
    page.visible = false;
    this.scene.add(page);
    return page;
  }

  /** Drop the printed report page where the player can pick it up. */
  dropPage() {
    this.page.visible = true;
  }
}
