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

  return {
    object: mesh,
    texture,
    /** Set the beam's opacity: the strength, times any flare on top of it. */
    setStrength(value) {
      strength = Math.max(0, value);
      material.opacity = strength;
      mesh.visible = strength > 0;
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
