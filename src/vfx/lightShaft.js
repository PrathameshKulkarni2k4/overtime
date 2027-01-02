import * as THREE from 'three';
import { makeNoiseTexture, writeBeamFade } from './textures.js';
import { mergeTranslated } from './merge.js';

/**
 * The light shaft cones: one cone of additive light hanging under each lamp of
 * the floor, textured with a noise map that scrolls down the beam.
 *
 * Cost: 1 draw call for the whole room (every cone is merged into one mesh),
 * unlit, additive, no shadows, no depth write.
 *
 * @param {Array<{x:number,y:number,z:number}>} lamps apex of each cone, world metres
 * @param {object} cfg the resolved `lightShaft` block
 * @returns {{object:THREE.Mesh, texture:THREE.DataTexture, setStrength:Function,
 *            update:Function, dispose:Function}}
 */
export function buildLightShafts(lamps, cfg) {
  const texture = makeNoiseTexture(cfg.textureSize, cfg.textureSeed);
  texture.repeat.set(cfg.repeat, cfg.repeat);

  // One cone, apex at the lamp and base on the floor, then copied per lamp.
  const template = new THREE.ConeGeometry(cfg.baseRadius, cfg.height, cfg.segments, 1, true);
  template.translate(0, -cfg.height / 2, 0); // apex at y=0, base at y=-height
  writeBeamFade(template, cfg.height, cfg.fadePeak);

  const perCone = template.attributes.position.count;
  const geometry = mergeTranslated(template, lamps);
  template.dispose();

  const material = new THREE.MeshBasicMaterial({
    color: cfg.color,
    map: texture,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexColors: true,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'vfx-light-shaft';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  let strength = 0;

  // Q11: one glow per cone, so the shaft under a panel that has died goes out
  // with it. The merge keeps the cones in lamp order, so cone k is the k-th
  // vertex block of `perCone` vertices, and the beam's own fade is the alpha
  // channel (writeBeamFade) - the glow scales the colour and leaves the fade.
  const lampCount = Math.max(1, lamps.length);
  const glow = new Float32Array(lampCount).fill(1);
  const colorAttr = geometry.attributes.color;

  return {
    object: mesh,
    texture,
    /** Set the beam's opacity: the strength, times any flare on top of it. */
    setStrength(value) {
      strength = Math.max(0, value);
      material.opacity = strength;
      mesh.visible = strength > 0;
    },
    /**
     * One panel's glow, 0..1: its cone is dimmed to it (0 = the cone is gone).
     * @param {number} index the lamp's index in the floor's lamp list
     * @param {number} value 0..1
     */
    setLampGlow(index, value) {
      if (!colorAttr || index < 0 || index >= lampCount) return;
      const g = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
      if (Math.abs(g - glow[index]) < 0.002) return;
      glow[index] = g;
      const array = colorAttr.array;
      const from = index * perCone;
      const to = Math.min(array.length / 4, from + perCone);
      for (let i = from; i < to; i++) {
        array[i * 4] = g;
        array[i * 4 + 1] = g;
        array[i * 4 + 2] = g;
      }
      colorAttr.needsUpdate = true;
    },
    /** The glow of every cone, in lamp order. */
    lampGlows() {
      return Array.from(glow);
    },
    /** Scroll the noise down the beam. `time` is the effects layer's clock. */
    update(dt, time) {
      if (!mesh.visible) return;
      texture.offset.y = (time * cfg.scrollSpeed) % 1;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
