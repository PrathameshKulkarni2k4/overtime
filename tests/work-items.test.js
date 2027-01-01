import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Interact } from '../src/player/Interact.js';

const item = (id, x, z) => ({ id, x, z, holdSeconds: 1, noiseRadius: 0, warmupSeconds: 0, dropSeconds: 1, pickupNoise: 0 });

describe('an interactable that cannot be worked yet takes no target', () => {
  it('nearest() skips an item marked ready: false', () => {
    const items = [item('terminal', 10, 10), item('printer', 10.5, 10)];
    items[0].ready = false;
    const interact = new Interact(new THREE.Scene(), items, { emit() {} });
    expect(interact.nearest({ x: 10, z: 10 }).id).toBe('printer');
    items[0].ready = true;
    expect(interact.nearest({ x: 10, z: 10 }).id).toBe('terminal');
  });

  it('a skipped item grows no ring and no timer', () => {
    const items = [item('terminal', 10, 10)];
    items[0].ready = false;
    const interact = new Interact(new THREE.Scene(), items, { emit() {} });
    interact.update(0.1, { playerPos: { x: 10, z: 10 }, holding: true });
    expect(interact.item).toBeNull();
    expect(interact.ring.visible).toBe(false);
  });
});

describe('Game.refreshWorkItems', () => {
  const src = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');

  it('gates the terminal until the task is complete and the printer until it is done', () => {
    expect(src).toContain('this.refreshWorkItems();');
    expect(src).toContain("item.ready = taskId === CONFIG.task.printer.id && !done");
    expect(src).toContain("item.ready = done || this.tasks.canReply === true");
  });

  it('tells the player why the terminal will not take a hold', () => {
    expect(src).toContain("STRINGS['hud.terminal.notYet']");
  });
});
