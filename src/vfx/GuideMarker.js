import * as THREE from 'three';

/**
 * The guide marker: a small glowing ring with an arrow inside it, floating a
 * few metres ahead of the player at chest height and bobbing gently.
 *
 * It is a piece of HUD in the world, not a prop:
 *   - unlit and additive (MeshBasicMaterial, no light, no shading) so it can
 *     never be mistaken for a wall or an object in the room;
 *   - drawn over the scene (depthTest off, high renderOrder), so a wall in the
 *     way never hides the direction the player asked for;
 *   - it casts and receives no shadow;
 *   - it is not in the collision grid, the interact list or the noise field:
 *     it cannot be walked into, held, or heard;
 *   - 2 draw calls, and 0 while it is hidden.
 *
 * The ring turns with the camera (it always faces the player); the arrow turns
 * with the goal (its nose points at the objective).
 *
 * @param {object} cfg the CONFIG.guide block (src/config.js)
 * @returns {{object:THREE.Group, setVisible:Function, update:Function,
 *            visible:boolean, strength:number, dispose:Function}}
 */
export function buildGuideMarker(cfg) {
  const group = new THREE.Group();
  group.name = 'guide-marker';
  group.visible = false;

  const shared = {
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    fog: false,
    // Tone mapped since v1.1: an unmapped additive white is a bloom bomb.
    toneMapped: true,
    side: THREE.DoubleSide,
  };
  const arrowMaterial = new THREE.MeshBasicMaterial({ ...shared, color: cfg.color });
  const ringMaterial = new THREE.MeshBasicMaterial({ ...shared, color: cfg.ringColor });

  // The arrow: a small cone on its side, nose along -Z (the group's heading).
  const arrowGeometry = new THREE.ConeGeometry(cfg.arrowRadius, cfg.arrowLength, cfg.arrowSegments);
  const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
  arrow.name = 'guide-marker-arrow';
  arrow.rotation.x = -Math.PI / 2;
  arrow.renderOrder = cfg.renderOrder;

  // The ring: a hoop that always faces the player, so the marker reads at any
  // angle - even when the goal is behind them.
  const ringGeometry = new THREE.TorusGeometry(cfg.ringRadius, cfg.ringTube, cfg.ringSegments, cfg.ringRadialSegments);
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.name = 'guide-marker-ring';
  ring.renderOrder = cfg.renderOrder;

  for (const mesh of [arrow, ring]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = true;
  }
  group.add(ring, arrow);

  let shown = false;
  let strength = 0; // 0 hidden .. 1 fully in, faded so it never pops
  let time = 0;

  return {
    object: group,
    /** True while any part of the marker is on screen. */
    get visible() {
      return group.visible;
    },
    /** The current fade, 0..1. */
    get strength() {
      return strength;
    },
    /**
     * Ask for the marker or ask for it gone. The fade in `update` does the rest.
     * @param {boolean} on
     */
    setVisible(on) {
      shown = Boolean(on);
    },
    /**
     * One frame: fade, bob, and follow the player.
     * @param {number} dt seconds
     * @param {{x:number,y:number,z:number,yaw:number}|null} placement
     *        where to float (src/systems/Guide.js), or null to only fade out
     * @param {number} [cameraYaw] the player's yaw, so the ring faces them
     */
    update(dt, placement = null, cameraYaw = 0) {
      const step = Math.max(0, dt);
      time += step;
      const target = shown ? 1 : 0;
      const k = cfg.fadeSeconds > 0 ? 1 - Math.exp(-step / cfg.fadeSeconds) : 1;
      strength += (target - strength) * k;
      if (target === 0 && strength < cfg.minStrength) strength = 0;

      if (placement) {
        const bob = Math.sin(time * cfg.bobSpeed) * cfg.bobAmplitude;
        group.position.set(placement.x, placement.y + bob, placement.z);
        group.rotation.y = placement.yaw;
        // The ring's world yaw is the camera's: it faces the player.
        ring.rotation.y = cameraYaw - placement.yaw;
      }

      arrowMaterial.opacity = strength * cfg.opacity;
      ringMaterial.opacity = strength * cfg.ringOpacity;
      group.visible = strength > 0;
    },
    dispose() {
      group.removeFromParent();
      arrowGeometry.dispose();
      ringGeometry.dispose();
      arrowMaterial.dispose();
      ringMaterial.dispose();
    },
  };
}
