import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { Player } from '../src/player/Player.js';

function makePlayer() {
  const scene = new THREE.Scene();
  return new Player(scene, { x: 0, z: 0 });
}

describe('mouse look direction', () => {
  it('turns the view right when the mouse moves right', () => {
    const player = makePlayer();
    const before = player.yaw;
    player.applyMouse(100, 0);
    // three.js: a smaller rotation.y turns the camera to the right.
    expect(player.yaw).toBeLessThan(before);
  });

  it('looks up when the mouse moves up', () => {
    const player = makePlayer();
    const before = player.pitch;
    player.applyMouse(0, -100); // movementY is negative when the mouse goes up
    expect(player.pitch).toBeGreaterThan(before);
  });

  it('Input keeps the raw sign so the turn is not inverted twice', () => {
    const src = readFileSync(new URL('../src/core/Input.js', import.meta.url), 'utf8');
    expect(src).toContain('this.yawDelta += e.movementX');
    expect(src).toContain('this.pitchDelta += e.movementY');
    expect(src).not.toContain('this.yawDelta -= e.movementX');
  });
});
