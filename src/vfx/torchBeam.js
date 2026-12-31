import * as THREE from 'three';
import { makeNoiseTexture, writeBeamFade } from './textures.js';

/**
 * The torch beam: a faint additive cone with its apex at the camera and its
 * base `cfg.length` metres in front. It is unlit and draws no shadow — the
 * torch's own SpotLight is the light; this is only the visible shaft in the
 * air.
 *
 * Cost: 1 draw call, and only while the torch is on.
 *
 * @param {object} cfg the resolved `torchBeam` block
 * @returns {{object:THREE.Mesh, setStrength:Function, follow:Function,
 *            update:Function, dispose:Function}}
 */
export function buildTorchBeam(cfg) {
  const length = cfg.length;
  const radius = Math.tan(THREE.MathUtils.degToRad(cfg.angleDegrees)) * length;

  const geometry = new THREE.ConeGeometry(radius, length, cfg.segments, 1, true);
  // Apex at the origin, body down -Z: the direction a camera looks.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -length / 2);
  writeBeamFade(geometry, length, cfg.fadePeak, 'z');

  const texture = makeNoiseTexture(cfg.textureSize, 7);
  texture.repeat.set(cfg.repeat, cfg.repeat);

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
  mesh.name = 'vfx-torch-beam';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = false;

  let target = 0;
  let value = 0;
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();

  return {
    object: mesh,
    /** 0..1: whether the beam should be showing. */
    setStrength(next) {
      target = Math.max(0, Math.min(1, next));
    },
    /** Put the apex on the camera and point it where the camera looks. */
    follow(camera) {
      if (!camera) return;
      camera.getWorldPosition(v);
      mesh.position.copy(v);
      camera.getWorldQuaternion(q);
      mesh.quaternion.copy(q);
    },
    update(dt, time) {
      const step = cfg.fadeSeconds > 0 ? dt / cfg.fadeSeconds : 1;
      value += Math.max(-step, Math.min(step, target - value));
      material.opacity = value * cfg.strength;
      mesh.visible = material.opacity > 0;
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
