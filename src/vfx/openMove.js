/**
 * Q18: the opening move — the camera path from the title into the seat.
 *
 * One move, no cut: the camera starts above and behind the desk, looking down
 * at it, and eases down to the player's own eye. The path is a pure function
 * of the move's progress, so a test can walk it without a renderer, a DOM or a
 * frame clock:
 *
 *   const from = openingStart(eye, yaw, CONFIG.intro);
 *   const pose = openingPose(t, from, eye);      // t = elapsed / seconds, 0..1
 *
 * The easing is a cubic ease-in-out: it leaves the title slowly, is fastest in
 * the middle and lands with no velocity. At t = 1 the pose is exactly the eye
 * pose the Player writes every frame, so the hand-over to the player's own
 * camera is not a jolt: Game drops the pose and nothing moves.
 *
 * Nothing here draws, allocates a three.js object or reads a timer: the path is
 * numbers, and Game is the one that writes them onto the camera (the same way
 * the guide marker is driven from Game and not from the effects registry, so
 * the eleven-effect EFFECT_LIST and its count are untouched).
 */

/** A number clamped to 0..1; anything that is not a number reads as 0. */
const clamp01 = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/**
 * Cubic ease-in-out: slow out of the title, fastest in the middle, landing
 * with no velocity.
 * @param {number} t progress, 0..1 (clamped)
 * @returns {number} 0..1
 */
export function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * The shortest signed way round from one yaw to another, in radians: a turn of
 * 0.1 rad stays 0.1, and 350 degrees reads as -10 rather than 350.
 * @param {number} from radians
 * @param {number} to radians
 * @returns {number} -PI..PI
 */
export function yawDelta(from, to) {
  let d = (Number(to) || 0) - (Number(from) || 0);
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Where the move starts: above the player's eye and behind the desk they wake
 * at, looking down at it. The numbers are CONFIG.intro's (above, behind,
 * pitch).
 * @param {{x:number, y:number, z:number}} eye the eye pose at the title click
 * @param {number} [yaw] the player's yaw at the title click, radians
 * @param {{above?:number, behind?:number, pitch?:number}} [cfg] CONFIG.intro
 * @returns {{x:number, y:number, z:number, yaw:number, pitch:number}}
 */
export function openingStart(eye, yaw = Math.PI, cfg = {}) {
  const above = Number.isFinite(cfg.above) ? cfg.above : 2.6;
  const behind = Number.isFinite(cfg.behind) ? cfg.behind : 2.4;
  const pitch = Number.isFinite(cfg.pitch) ? cfg.pitch : -0.62;
  const facing = Number.isFinite(yaw) ? yaw : Math.PI;
  // Forward in the player's frame is (-sin yaw, -cos yaw) — the vector
  // Player.update walks along — so behind the desk is the opposite of it.
  const fx = -Math.sin(facing);
  const fz = -Math.cos(facing);
  return {
    x: eye.x - fx * behind,
    y: eye.y + above,
    z: eye.z - fz * behind,
    yaw: facing,
    pitch,
  };
}

/**
 * The camera pose at progress t: the position eased component by component,
 * the yaw on the short arc, the pitch in a straight line from the opening
 * shot's downward look to wherever the player is looking now.
 * @param {number} t progress, 0..1
 * @param {{x:number,y:number,z:number,yaw:number,pitch:number}} from openingStart()
 * @param {{x:number,y:number,z:number,yaw:number,pitch:number}} to the eye pose
 * @returns {{x:number, y:number, z:number, yaw:number, pitch:number}}
 */
export function openingPose(t, from, to) {
  const e = easeInOutCubic(t);
  const turn = yawDelta(from.yaw, to.yaw);
  return {
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e,
    z: from.z + (to.z - from.z) * e,
    yaw: from.yaw + turn * e,
    pitch: from.pitch + (to.pitch - from.pitch) * e,
  };
}

/**
 * The same path as a whole, for a test or a tool: the poses a move of
 * `seconds` at a fixed frame step passes through, the way Game walks it.
 * @param {object} from openingStart()
 * @param {object} to the eye pose
 * @param {{seconds?:number, step?:number}} [opts]
 * @returns {Array<{t:number, x:number, y:number, z:number, yaw:number, pitch:number}>}
 */
export function openingPath(from, to, { seconds = 1.8, step = 1 / 60 } = {}) {
  const frames = Math.max(1, Math.round(Math.max(0, seconds) / Math.max(1e-6, step)));
  const path = [];
  for (let i = 0; i <= frames; i++) {
    const t = i / frames;
    path.push({ t, ...openingPose(t, from, to) });
  }
  return path;
}
