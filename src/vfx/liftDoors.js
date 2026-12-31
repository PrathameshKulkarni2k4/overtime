import * as THREE from 'three';

/**
 * The lift doors: two sliding boxes that stand in the doorway and part to
 * either side. The static door in World.js stays where it is; these leaves sit
 * a hair in front of it and slide apart, so the floor's own geometry is not
 * touched.
 *
 * Cost: 2 draw calls, and only while the doors are moving or open.
 *
 * @param {object} cfg the resolved `liftDoors` block
 * @returns {{object:THREE.Group, trigger:Function, update:Function,
 *            setStrength:Function, open:number, dispose:Function}}
 */
export function buildLiftDoors(cfg) {
  const group = new THREE.Group();
  group.name = 'vfx-lift-doors';
  group.visible = false;

  const geometry = new THREE.BoxGeometry(cfg.width, cfg.height, cfg.depth);
  const material = new THREE.MeshBasicMaterial({ color: cfg.color, fog: false });

  const left = new THREE.Mesh(geometry, material);
  const right = new THREE.Mesh(geometry, material);
  left.name = 'vfx-lift-door-left';
  right.name = 'vfx-lift-door-right';
  left.position.y = cfg.height / 2;
  right.position.y = cfg.height / 2;
  group.add(left, right);

  // The leaves rest half a width to either side of the doorway's centre.
  const closedX = cfg.width / 2;
  let phase = 'closed'; // closed | opening | open | closing
  let timer = 0;
  let open = 0; // 0 closed .. 1 open
  let at = { x: 0, z: 0 };

  function place() {
    left.position.x = at.x - closedX - open * cfg.slide;
    right.position.x = at.x + closedX + open * cfg.slide;
    group.position.z = at.z + cfg.gap;
  }

  place();

  return {
    object: group,
    /** 0 closed .. 1 open, for a caller that wants to read the doors. */
    get open() {
      return open;
    },
    get phase() {
      return phase;
    },
    /**
     * Start or stop the doors.
     * @param {{x?:number,z?:number,open?:boolean}} [opts] where the doorway is,
     *        and true to open (the default) or false to close
     */
    trigger(opts = {}) {
      if (typeof opts.x === 'number') at.x = opts.x;
      if (typeof opts.z === 'number') at.z = opts.z;
      place();
      if (opts.open === false) {
        if (open > 0) {
          phase = 'closing';
          timer = 0;
        }
      } else {
        phase = 'opening';
        timer = 0;
      }
      group.visible = true;
    },
    setStrength(value) {
      material.opacity = Math.max(0, value);
      material.transparent = material.opacity < 1;
    },
    update(dt) {
      if (phase === 'closed') {
        group.visible = false;
        return;
      }
      timer += dt;
      const step = cfg.openSeconds > 0 ? dt / cfg.openSeconds : 1;
      if (phase === 'opening') {
        open = Math.min(1, open + step);
        if (open >= 1) {
          phase = 'open';
          timer = 0;
        }
      } else if (phase === 'open') {
        if (timer >= cfg.holdSeconds) {
          phase = 'closing';
          timer = 0;
        }
      } else if (phase === 'closing') {
        open = Math.max(0, open - step);
        if (open <= 0) {
          phase = 'closed';
          group.visible = false;
        }
      }
      place();
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
