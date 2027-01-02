import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { moveWithCollision } from '../world/Collision.js';
import { partitionCellsFor } from '../world/layouts/index.js';
import { createManagerModel } from './ManagerModel.js';
import {
  clearPath,
  newPathMemory,
  newSideMemory,
  stepAround,
  tickPathMemory,
  tickSideMemory,
} from './ManagerStep.js';

const STATE = { PATROL: 'patrol', INVESTIGATE: 'investigate', CHASE: 'chase', WAIT: 'wait' };

/**
 * How many waypoints a floor's patrol loop keeps once `filedTasks` tasks are
 * filed: one off per task, never fewer than CONFIG.manager.routeWaypointsMin.
 * @param {number} baseCount the floor's full patrol length
 * @param {number} filedTasks how many tasks have been filed
 * @returns {number}
 */
export function routeLength(baseCount, filedTasks) {
  const { routeWaypointsMin, routeWaypointsPerTask } = CONFIG.manager;
  return Math.max(routeWaypointsMin, baseCount - filedTasks * routeWaypointsPerTask);
}

/**
 * The route a floor's full patrol loop keeps once tasks are filed: the first
 * routeLength() waypoints of it, in order.
 * @param {THREE.Vector3[]} points the floor's full patrol loop
 * @param {number} filedTasks how many tasks have been filed
 * @returns {THREE.Vector3[]}
 */
export function escalatedRoute(points, filedTasks) {
  return points.slice(0, routeLength(points.length, filedTasks));
}

/**
 * S1: the filing payoff - how far past its own radius he hears a noise, in
 * metres, for a number of filed fields. CONFIG.manager.filing, clamped:
 * 1 field is 0.6 m, 5 fields or more is 2.4 m.
 * @param {number} filed how many fields are filed
 * @returns {number} 0..hearingBonusMax
 */
export function filedHearingBonus(filed) {
  const cfg = CONFIG.manager.filing;
  const n = Number.isFinite(Number(filed)) ? Math.max(0, Math.floor(Number(filed))) : 0;
  return Math.min(cfg.hearingBonusMax, cfg.hearingBonusPerField * n);
}

/**
 * S1: the filing payoff - how much faster he walks the patrol, as a multiplier
 * on CONFIG.manager.patrolSpeed, for a number of filed fields. Clamped:
 * 1 field is 1.05x, 5 fields or more is 1.25x.
 * @param {number} filed how many fields are filed
 * @returns {number} 1..1 + patrolSpeedMax
 */
export function filedPatrolScale(filed) {
  const cfg = CONFIG.manager.filing;
  const n = Number.isFinite(Number(filed)) ? Math.max(0, Math.floor(Number(filed))) : 0;
  return 1 + Math.min(cfg.patrolSpeedMax, cfg.patrolSpeedPerField * n);
}

/** Seconds between his footsteps in this state: 1.2 s on patrol, 0.7 s in a chase. */
export function stepSecondsFor(state) {
  const table = CONFIG.manager.stepSeconds;
  return typeof table[state] === 'number' ? table[state] : table.patrol;
}

/**
 * One frame of the footstep timer. Game.update holds the timer (0 while he
 * stands still, so a step plays on the first frame he walks again).
 * @returns {{timer: number, stepped: boolean}}
 */
export function advanceStepTimer(timer, dt, manager) {
  if (!manager || !manager.moving || !(dt > 0)) return { timer: 0, stepped: false };
  const left = timer - dt;
  if (left > 0) return { timer: left, stepped: false };
  return { timer: stepSecondsFor(manager.state), stepped: true };
}

/**
 * Where a noise the Manager can hear was made. Read from the floor he stands
 * on (BUG-04): the same world cell on another floor is a different place.
 * @param {object} noise the NoiseField
 * @param {number} floor the floor the Manager is on
 * @returns {{x:number,z:number}}
 */
function originFor(noise, floor) {
  if (typeof noise.originOn === 'function') return noise.originOn(floor);
  return noise.origin ?? { x: 0, z: 0 };
}

/**
 * Is a cell of the floor's map a wall? Off the map counts as one, the way
 * World.gridAt and Collision.solidAt read a grid.
 * @param {string[]} grid
 * @param {number} cx
 * @param {number} cz
 * @returns {boolean}
 */
function wallAt(grid, cx, cz) {
  return (grid[cz]?.[cx] ?? '#') === '#';
}

/**
 * Q14: does a solid cell stand between two points?
 *
 * The Manager has no eyes and no renderer — his sight has always been a cone
 * and a range (canSee). This is the third term: a walk of the straight line
 * between his eye and the player's, cell by cell (a grid DDA, not a sample, so
 * a thin corner is never stepped over), against the two things that stop it:
 * the cells a cubicle partition stands in (Manager.sightBlockers), and — R8 —
 * the `#` cells of the floor's own map.
 *
 * The wall is read off the grid and needs no blocked set: a wall is a wall
 * whether or not the World handed him its furniture. The partition still needs
 * both halves (a listed cell that is actually standing), so `blocked` stays the
 * set that decides that. Furniture in `blocked` that is not a partition is
 * still see-through (Q14's rule, kept).
 *
 * The cell each end stands in is never tested: the player cannot be in a
 * blocked or walled cell (collision) and the Manager's own cell is where he is
 * standing.
 *
 * @param {Set<string>|null} blocked "cx,cz" keys of the cells that block sight
 * @param {number} cell the cell size in metres
 * @param {{x:number,z:number}} from
 * @param {{x:number,z:number}} to
 * @param {string[]|null} [grid] the floor's map; its `#` cells block too
 * @returns {boolean} true when the line of sight is broken
 */
export function sightBlocked(blocked, cell, from, to, grid = null) {
  const solids = blocked && blocked.size > 0 ? blocked : null;
  if (!solids && !grid) return false;
  // In grid units: cell (cx,cz) covers [cx, cx+1) x [cz, cz+1).
  const x0 = from.x / cell;
  const z0 = from.z / cell;
  const x1 = to.x / cell;
  const z1 = to.z / cell;
  const dx = x1 - x0;
  const dz = z1 - z0;
  if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return false;

  let cx = Math.floor(x0);
  let cz = Math.floor(z0);
  const endX = Math.floor(x1);
  const endZ = Math.floor(z1);
  if (cx === endX && cz === endZ) return false;

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  // How far along the line (as a fraction of it) one cell is crossed.
  const nextX = stepX > 0 ? (cx + 1 - x0) / dx : stepX < 0 ? (cx - x0) / dx : Infinity;
  const nextZ = stepZ > 0 ? (cz + 1 - z0) / dz : stepZ < 0 ? (cz - z0) / dz : Infinity;
  const stepCellX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const stepCellZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let tX = nextX;
  let tZ = nextZ;
  // One step per cell the line crosses; the guard is the number of cells it can
  // possibly cross, so the walk always ends.
  const guard = Math.abs(endX - cx) + Math.abs(endZ - cz) + 2;
  for (let i = 0; i < guard; i++) {
    if (tX < tZ) {
      cx += stepX;
      tX += stepCellX;
    } else {
      cz += stepZ;
      tZ += stepCellZ;
    }
    if (cx === endX && cz === endZ) return false; // the player's own cell
    // R8: the wall of the map, before the furniture set.
    if (grid && wallAt(grid, cx, cz)) return true;
    if (solids && solids.has(`${cx},${cz}`)) return true;
  }
  return false;
}

export class Manager {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Vector3[]} waypoints
   * @param {string[]} grid the floor's map
   * @param {number} [floor] the floor he is on; Game sets it on loadFloor()
   */
  constructor(scene, waypoints, grid, floor) {
    this.grid = grid;
    // Which floor he stands on: he hears noise made on this floor only. Undefined
    // until Game names one, which reads as the NoiseField's default floor.
    this.floor = floor;
    this.waypoints = waypoints;
    this.index = 0;
    this.position = waypoints[0].clone();
    this.state = STATE.PATROL;
    this.target = waypoints[0].clone();
    this.graceTimer = 0;
    // The difficulty multiplier on his three speeds (Game sets it from
    // difficultyMultipliers()); 1 is the config's own numbers.
    this.speedScale = 1;
    // True on a frame that actually moved him: the footstep cadence counts
    // only while he walks (Game.update reads it).
    this.moving = false;
    // Which way he faces, as an angle: atan2(x, z) of the direction he looks.
    this.facingYaw = Math.atan2(this.target.x - this.position.x, this.target.z - this.position.z);
    // A hiding spot a noise gave away, and how long he has been looking inside.
    this.checking = false;
    this.lookTimer = 0;
    // True on a frame he is not on the player's floor: he is not simulated
    // there, cannot chase and cannot catch (twist 1, twists.md 3).
    this.absent = false;
    // Q6: which side of an obstacle he is hugging in chase and investigate,
    // and for how long. ManagerStep.js owns the rule.
    this.sideStep = newSideMemory();
    // R7: the bounded path round a furniture cluster - the cells left to walk,
    // the goal cell they were planned for, the cooldown on the next plan, and
    // the cost counters (runs, expanded). ManagerPath.js owns the search.
    this.pathStep = newPathMemory();
    // Q14: the cells a solid thing stands in ("cx,cz"), from the floor's World
    // — Game sets it on every floor load (`manager.blocked = world.blocked`).
    // The sight rule reads the partition cells out of it (sightBlockers); null
    // means nothing blocks his sight.
    this.blocked = null;
    // The floor the cached partition cells were read for, and the cells.
    this.sightFloor = null;
    this.sightCells = null;
    // Q9, night 2: the lift wait. He stands at a lift once a night for
    // CONFIG.manager.liftWaitSeconds; `liftWaitUsed` is what makes it once,
    // and `liftWaitAt` is the spot he was sent to. Night 1 never sets either.
    this.liftWaitUsed = false;
    this.liftWaitTimer = 0;
    this.liftWaitAt = null;
    // S1: the filing payoff. A filed field puts him into a short shift: for
    // `filedShift` seconds he walks the patrol faster and hears a noise past
    // its own radius (startFiledShift). It runs down in update() and then he
    // is back at the config's own numbers - a state he enters and leaves.
    // 0 seconds is no shift, which is how he starts and how every test above
    // still sees him.
    this.filedShift = 0;
    // How many fields the shift was armed with: the two multipliers below are
    // read off it, clamped.
    this.filedShiftFields = 0;
    // The body: a low-poly man in a suit (ManagerModel.js). The Group is the
    // root the scene holds; its origin is the floor between his feet, so the
    // mesh sits at y = 0 and his shoes touch the ground.
    this.model = createManagerModel();
    this.mesh = this.model.group;
    this.mesh.position.set(this.position.x, 0, this.position.z);
    scene.add(this.mesh);
  }

  /**
   * S1: a field was filed - he goes into the short filing shift: faster on
   * the patrol and a wider hearing radius, scaled by how many fields are filed
   * and clamped (filedPatrolScale, filedHearingBonus). Reversible: the timer
   * runs down in update() and the shift ends on its own. Nothing else about
   * him moves - his route, his grid, his corridor, his reachability, his
   * chase and investigate speeds and his sight are untouched.
   * @param {number} [seconds] how long the shift lasts; CONFIG.manager.filing.shiftSeconds
   * @param {number} [filed] how many fields are filed now
   * @returns {number} the seconds of shift he has left
   */
  startFiledShift(seconds = CONFIG.manager.filing.shiftSeconds, filed = 1) {
    const s = Number.isFinite(Number(seconds)) ? Math.max(0, Number(seconds)) : 0;
    this.filedShift = s;
    this.filedShiftFields = Number.isFinite(Number(filed)) ? Math.max(0, Math.floor(Number(filed))) : 0;
    return this.filedShift;
  }

  /** True while the filing shift is running (S1). */
  get filedShiftActive() {
    return this.filedShift > 0;
  }

  /**
   * Put him on a floor: he hears noise made on this floor only.
   * @param {number} floor
   */
  setFloor(floor) {
    this.floor = floor;
  }

  /**
   * Stand still for a moment (after a catch), then resume the patrol.
   * @param {number} seconds
   */
  startGrace(seconds) {
    this.graceTimer = seconds;
  }

  /**
   * Put him on a new patrol loop and start it from its first waypoint. The
   * escalation rebuilds the loop with this when a task is filed.
   * @param {THREE.Vector3[]} waypoints
   */
  setRoute(waypoints) {
    this.waypoints = waypoints;
    this.index = 0;
    this.state = STATE.PATROL;
    this.checking = false;
    this.lookTimer = 0;
    this.position.copy(waypoints[0]);
    this.target.copy(waypoints[0]);
    this.sideStep = newSideMemory();
    this.pathStep = newPathMemory();
    this.mesh.position.set(this.position.x, this.mesh.position.y, this.position.z);
  }

  /** His sight range: 10 m, or 13 m while the player's torch is on. */
  sightRange(torchOn) {
    return torchOn ? CONFIG.manager.torchSightRange : CONFIG.manager.sightRange;
  }

  /**
   * Q14: the cubicle partitions standing on the floor he is on — the half of
   * the sight rule that comes from the furniture. (R8's walls are read off
   * the grid itself, in sightBlocked, and are not in this set.)
   *
   * Two lists meet here. The layout names the cells a screen may stand on
   * (`partitions` in the floor meta), read back from the map he was given
   * (partitionCellsFor); World puts the cells it actually placed into the
   * blocked set Game hands him. The intersection is the screens that are
   * standing: a cell the placement rule refused is not in `blocked` and so
   * blocks nothing.
   *
   * It is deliberately not the whole blocked set. The furniture — a desk, a
   * filing cabinet — stays see-through: the Q6 chase tests (manager-path) put a
   * furniture cell on his line and require him to keep the chase and walk round
   * it, which is the behaviour the game was tuned on. A screen is different: it
   * is a metre of fabric and the player is meant to hide behind it.
   * @returns {Set<string>|null} "cx,cz" keys, or null when nothing blocks him
   */
  sightBlockers() {
    if (!this.blocked || this.blocked.size === 0) return null;
    if (this.sightFloor !== this.grid) {
      this.sightFloor = this.grid;
      this.sightCells = partitionCellsFor(this.grid);
    }
    if (!this.sightCells || this.sightCells.size === 0) return null;
    const standing = new Set();
    for (const key of this.sightCells) {
      if (this.blocked.has(key)) standing.add(key);
    }
    return standing.size ? standing : null;
  }

  /**
   * Can he see the player: inside the sight cone, not hiding, no further than
   * the sight range the torch gives him, and — since Q14 — with no cubicle
   * partition standing between them, and — since R8 — no wall.
   *
   * A Manager with no blocked set (the unit tests build one bare) has no
   * partitions and no furniture; the walls of the map he was given still stop
   * his sight.
   * @param {{position: {x:number,z:number}, hidden?: boolean}} player
   * @param {boolean} torchOn
   * @returns {boolean}
   */
  canSee(player, torchOn = false) {
    if (player.hidden) return false;
    const range = this.sightRange(torchOn);
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range) return false;
    if (dist < 0.001) return true;
    const half = THREE.MathUtils.degToRad(CONFIG.manager.sightFovDegrees) / 2;
    const cos = (dx * Math.sin(this.facingYaw) + dz * Math.cos(this.facingYaw)) / dist;
    if (cos < Math.cos(half)) return false;
    // Q14: the cone and the range are not enough — a cubicle screen in the way
    // is the end of his sight. R8: nor is a wall of the map (this.grid).
    if (sightBlocked(this.sightBlockers(), CONFIG.cell, this.position, player.position, this.grid)) {
      return false;
    }
    return true;
  }

  /**
   * A noise gave a hiding spot away: walk to it and look inside.
   * @param {{x:number,z:number}} spot
   */
  checkSpot(spot) {
    if (this.state === STATE.CHASE || this.lookTimer > 0) return;
    this.state = STATE.INVESTIGATE;
    this.checking = true;
    this.target.set(spot.x, 0, spot.z);
  }

  /**
   * Twist 2: a ding at the shaft on his floor. He walks to the shaft and looks
   * at it for CONFIG.manager.lookInsideSeconds - the car is not there, it went
   * where the call came from.
   * @param {{x:number, z:number}} at the shaft on his floor, in world metres
   * @returns {boolean} true when he took it
   */
  checkShaft(at) {
    if (this.state === STATE.CHASE || this.lookTimer > 0) return false;
    this.state = STATE.INVESTIGATE;
    this.checking = true;
    this.target.set(at.x, 0, at.z);
    return true;
  }

  /**
   * Q9, the night-2 variant: he waits at a lift. Once a night - the second call
   * returns false and he does nothing - he walks to `at` (a lift on the floor he
   * stands on) and stands there for CONFIG.manager.liftWaitSeconds. He is not
   * checking the hiding spot and not looking inside it: he is waiting, the way a
   * person waits for a lift. Seeing or hearing the player breaks it off into a
   * chase, and the night does not get a second wait.
   * @param {{x:number, z:number}} at the lift, in world metres
   * @returns {boolean} true when he took the wait
   */
  waitAtLift(at) {
    if (this.liftWaitUsed) return false;
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return false;
    this.liftWaitUsed = true;
    this.state = STATE.WAIT;
    this.checking = false;
    this.lookTimer = 0;
    this.liftWaitTimer = CONFIG.manager.liftWaitSeconds;
    this.liftWaitAt = { x: at.x, z: at.z };
    this.target.set(at.x, 0, at.z);
    return true;
  }

  /**
   * The wait is over: back to the patrol loop he was on, from its own waypoint.
   * @returns {boolean} true when he was waiting
   */
  endLiftWait() {
    if (this.state !== STATE.WAIT) return false;
    this.state = STATE.PATROL;
    this.liftWaitAt = null;
    this.liftWaitTimer = 0;
    if (this.waypoints[this.index]) this.target.copy(this.waypoints[this.index]);
    return true;
  }

  /** A new night: the lift wait is his again. Game calls this when the player
   * picks a night at the title. */
  resetLiftWait() {
    this.liftWaitUsed = false;
    this.liftWaitTimer = 0;
    this.liftWaitAt = null;
    if (this.state === STATE.WAIT) this.endLiftWait();
    return this.liftWaitUsed;
  }

  /**
   * One frame. `floor` in the options is the floor he is on for this frame; it
   * falls back to this.floor (Game sets it on loadFloor()). `playerFloor` is
   * where the player is: off it he is absent - no chase, no catch, and no
   * simulation at all (twist 1).
   * @param {number} dt seconds
   * @param {{position:{x:number,z:number}, hidden?:boolean}} player
   * @param {object} noise the NoiseField
   * @param {{torchOn?: boolean, floor?: number, playerFloor?: number}} [options]
   * @returns {boolean} true on the frame he catches the player
   */
  update(dt, player, noise, { torchOn = false, floor = this.floor, playerFloor } = {}) {
    this.moving = false;
    // Not on the player's floor: he is not here. He cannot chase a player who
    // is somewhere else, cannot catch one, and his mesh is not on this floor.
    this.absent = playerFloor !== undefined && floor !== playerFloor;
    if (this.absent) {
      this.state = STATE.PATROL;
      this.checking = false;
      this.lookTimer = 0;
      if (this.waypoints[this.index]) this.target.copy(this.waypoints[this.index]);
      this.mesh.visible = false;
      this.model.update(dt, false, 0);
      return false;
    }
    this.mesh.visible = true;
    // S1: the filing shift runs down with the clock. When it reaches zero he
    // is out of it and back at the config's own numbers.
    if (this.filedShift > 0) this.filedShift = Math.max(0, this.filedShift - dt);
    if (this.graceTimer > 0) {
      this.graceTimer -= dt;
      this.model.update(dt, false, 0);
      return false;
    }

    // Standing at a spot, looking inside it, before going back to the patrol.
    if (this.lookTimer > 0) {
      this.lookTimer -= dt;
      this.facingYaw += dt * 1.5;
      this.mesh.rotation.y = this.facingYaw;
      this.model.update(dt, false, 0);
      if (this.lookTimer <= 0) {
        this.checking = false;
        this.state = STATE.PATROL;
        this.target.copy(this.waypoints[this.index]);
      }
      return false;
    }

    const distToPlayer = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
    // His own floor only: a noise made on another floor is not heard here.
    // S1: in the filing shift he hears a noise a little past its own radius
    // (CONFIG.manager.filing.hearingBonusPerField, clamped).
    const hearingBonus = this.filedShift > 0 ? filedHearingBonus(this.filedShiftFields) : 0;
    const heardHere = noise.heardAt(this.position.x, this.position.z, floor, hearingBonus);
    const heardClose = distToPlayer < CONFIG.manager.alertDistance && heardHere;

    if (this.canSee(player, torchOn) || heardClose) {
      this.state = STATE.CHASE;
      this.target.set(player.position.x, 0, player.position.z);
    } else if (this.state === STATE.CHASE) {
      this.state = STATE.PATROL;
      this.target.copy(this.waypoints[this.index]);
    } else if (heardHere && this.state === STATE.PATROL) {
      const origin = originFor(noise, floor);
      this.state = STATE.INVESTIGATE;
      this.target.set(origin.x, 0, origin.z);
    }

    const baseSpeed = this.state === STATE.CHASE
      ? CONFIG.manager.chaseSpeed
      : this.state === STATE.INVESTIGATE
        ? CONFIG.manager.investigateSpeed
        : CONFIG.manager.patrolSpeed;
    const speed = baseSpeed * this.speedScale
      * (this.filedShift > 0 && this.state === STATE.PATROL
        ? filedPatrolScale(this.filedShiftFields)
        : 1);

    const dx = this.target.x - this.position.x;
    const dz = this.target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    // Q6: the side he is hugging, if any, runs down with the clock.
    tickSideMemory(this.sideStep, dt);
    // R7: so does the cooldown on the next bounded path.
    tickPathMemory(this.pathStep, dt);
    if (dist > 0.1) {
      // Patrol keeps the plain straight leg: prop placement keeps those legs
      // clear (tests/prop-collision.test.js). Chase and investigate walk at a
      // player or a noise that can be behind the furniture, so there a blocked
      // straight step falls back on a greedy side-step (Q6, ManagerStep.js).
      const stepX = (dx / dist) * speed * dt;
      const stepZ = (dz / dist) * speed * dt;
      if (this.state === STATE.PATROL) {
        // R7: the patrol leg is a straight line and keeps no path.
        clearPath(this.pathStep);
        moveWithCollision(this.grid, CONFIG.cell, this.position, stepX, stepZ, 0.35, this.blocked ?? null);
      } else {
        stepAround(this.grid, CONFIG.cell, this.position, dx / dist, dz / dist,
          Math.hypot(stepX, stepZ), 0.35, this.blocked ?? null, this.sideStep,
          this.pathStep, this.target);
      }
      this.facingYaw = Math.atan2(dx, dz);
      this.moving = speed > 0 && dt > 0;
    }

    if (this.state === STATE.PATROL && dist < 0.4) {
      this.index = (this.index + 1) % this.waypoints.length;
      this.target.copy(this.waypoints[this.index]);
    } else if (this.state === STATE.WAIT) {
      // Q9: at the lift he stands and waits; the countdown is only spent once
      // he is there, and the patrol takes him back when it runs out.
      if (dist <= CONFIG.manager.liftWaitRadius) {
        this.liftWaitTimer -= dt;
        if (this.liftWaitTimer <= 0) this.endLiftWait();
      }
    } else if (this.state === STATE.INVESTIGATE && dist < 0.4) {
      // At the spot: look inside for a moment before the patrol resumes.
      if (this.checking) this.lookTimer = CONFIG.manager.lookInsideSeconds;
      else {
        this.state = STATE.PATROL;
        this.target.copy(this.waypoints[this.index]);
      }
    }

    this.mesh.position.set(this.position.x, 0, this.position.z);
    this.mesh.rotation.y = this.facingYaw;
    // The walk: the phase advances with the distance he walked this frame.
    this.model.update(dt, this.moving, speed);

    // Hidden is not seen: the catch needs him to see or to hear you up close.
    return !player.hidden && distToPlayer < CONFIG.manager.catchDistance;
  }
}
