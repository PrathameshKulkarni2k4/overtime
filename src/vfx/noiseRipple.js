import * as THREE from 'three';

/**
 * The noise ripple: a thin ring laid on the floor at the origin of a noise
 * event, growing out to the noise's radius and fading. One draw call, and only
 * while a ripple is running.
 *
 * @param {object} cfg the resolved `noiseRipple` block
 * @returns {{object:THREE.Mesh, trigger:Function, update:Function,
 *            setStrength:Function, active:boolean, dispose:Function}}
 */
export function buildNoiseRipple(cfg) {
  const geometry = new THREE.RingGeometry(cfg.innerRadius, cfg.outerRadius, cfg.segments);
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
  mesh.name = 'vfx-noise-ripple';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = cfg.y;
  mesh.visible = false;
  mesh.renderOrder = 1;

  let life = 0;
  let duration = 0;
  let fromRadius = cfg.startRadius;
  let toRadius = cfg.maxRadius;

  return {
    object: mesh,
    get active() {
      return life > 0;
    },
    /**
     * Start a ripple at a point on the floor.
     * @param {{x?:number,z?:number,radius?:number}} [opts] the noise origin and reach
     */
    trigger(opts = {}) {
      const x = typeof opts.x === 'number' ? opts.x : 0;
      const z = typeof opts.z === 'number' ? opts.z : 0;
      mesh.position.set(x, cfg.y, z);
      fromRadius = cfg.startRadius;
      toRadius = typeof opts.radius === 'number' && opts.radius > 0
        ? Math.max(opts.radius, cfg.startRadius)
        : cfg.maxRadius;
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
      const radius = fromRadius + (toRadius - fromRadius) * t;
      const scale = radius / cfg.outerRadius;
      mesh.scale.set(scale, scale, 1);
      material.opacity = (1 - t) * cfg.strength;
      mesh.visible = material.opacity > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
