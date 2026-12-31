import * as THREE from 'three';

/**
 * The paper pickup: a small scale-up. The page itself is Props.js's mesh; this
 * is the flash of light that marks the pick-up, a quad the size of the page
 * that scales from `startScale` to full and fades over `seconds`.
 *
 * Cost: 1 draw call, and only while a pick-up is running.
 *
 * @param {object} cfg the resolved `paperPickup` block
 * @returns {{object:THREE.Mesh, trigger:Function, update:Function,
 *            setStrength:Function, active:boolean, dispose:Function}}
 */
export function buildPaperPickup(cfg) {
  const geometry = new THREE.PlaneGeometry(cfg.width, cfg.height);
  const material = new THREE.MeshBasicMaterial({
    color: cfg.color,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'vfx-paper-pickup';
  mesh.visible = false;
  mesh.renderOrder = 1;

  let life = 0;
  let duration = 0;

  return {
    object: mesh,
    get active() {
      return life > 0;
    },
    /**
     * Start the scale-up where the page was picked up.
     * @param {{x?:number,y?:number,z?:number}} [opts] the page's position, world metres
     */
    trigger(opts = {}) {
      mesh.position.set(
        typeof opts.x === 'number' ? opts.x : 0,
        typeof opts.y === 'number' ? opts.y : 0,
        typeof opts.z === 'number' ? opts.z : 0,
      );
      duration = cfg.seconds;
      life = duration;
      mesh.visible = true;
    },
    setStrength(value) {
      material.opacity = Math.max(0, value);
    },
    update(dt) {
      if (life <= 0) {
        mesh.visible = false;
        return;
      }
      life = Math.max(0, life - dt);
      const t = duration > 0 ? 1 - life / duration : 1;
      const eased = 1 - Math.pow(1 - t, 3); // ease-out: fast up, settles
      const scale = cfg.startScale + (1 - cfg.startScale) * eased;
      mesh.scale.set(scale, scale, 1);
      mesh.position.y += cfg.rise * dt;
      material.opacity = (1 - t) * cfg.strength;
      mesh.visible = material.opacity > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
