/**
 * The building's rearrangement rule: when nobody is looking, a wall moves.
 * Pure and deterministic — no three.js, no DOM, no clock of its own.
 * The grid is the layout format: an array of equal-length strings,
 * '#' solid and '.' open. Cells are {cx, cz} (or {x, z} or [cx, cz]).
 */

/** The four neighbours, in a fixed order so a scan is deterministic. */
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Module defaults. `config.building` (or these keys) override them. */
export const REARRANGE_DEFAULTS = {
  cooldownSeconds: 20,
  minPlayerDistance: 8,
  maxPathRatio: 1.6,
  maxSwapsPerFloor: 12,
  cellSize: 2,
};

function cellXY(cell) {
  if (Array.isArray(cell)) return [cell[0], cell[1]];
  return [cell.cx ?? cell.x, cell.cz ?? cell.z];
}

function at(grid, cx, cz) {
  if (cz < 0 || cz >= grid.length) return '#';
  const row = grid[cz];
  if (cx < 0 || cx >= row.length) return '#';
  return row[cx];
}

function options(config) {
  return { ...REARRANGE_DEFAULTS, ...(config || {}) };
}

/**
 * Flood fill: the number of cell steps on the shortest open route.
 * @returns {number} steps, or Infinity when there is no route
 */
export function pathLength(grid, from, to) {
  const [fx, fz] = cellXY(from);
  const [tx, tz] = cellXY(to);
  if (at(grid, fx, fz) === '#' || at(grid, tx, tz) === '#') return Infinity;
  if (fx === tx && fz === tz) return 0;

  const width = grid[0].length;
  const dist = new Int32Array(grid.length * width).fill(-1);
  const queue = [fx + fz * width];
  dist[queue[0]] = 0;

  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    const cx = cell % width;
    const cz = (cell - cx) / width;
    const d = dist[cell];
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (at(grid, nx, nz) === '#') continue;
      const next = nx + nz * width;
      if (dist[next] !== -1) continue;
      dist[next] = d + 1;
      if (nx === tx && nz === tz) return d + 1;
      queue.push(next);
    }
  }
  return Infinity;
}

/**
 * Swap two cells. Returns a new grid; the input is never mutated.
 * @returns {string[]} the new grid
 */
export function applySwap(grid, a, b) {
  const [ax, az] = cellXY(a);
  const [bx, bz] = cellXY(b);
  const rows = grid.map((row) => row.split(''));
  if (!rows[az] || !rows[bz] || rows[az][ax] === undefined || rows[bz][bx] === undefined) {
    return grid.map((row) => row); // out of bounds: a copy, unchanged
  }
  const held = rows[az][ax];
  rows[az][ax] = rows[bz][bx];
  rows[bz][bx] = held;
  return rows.map((row) => row.join(''));
}

/**
 * The small state object the caller keeps per floor: the cooldown and the cap.
 * @param {object} [config] overrides for REARRANGE_DEFAULTS
 */
export function createRearrangeState(config) {
  const opts = options(config);
  let lastSwapAt = -Infinity;
  let swaps = 0;

  return {
    get lastSwapAt() { return lastSwapAt; },
    get swaps() { return swaps; },
    get maxSwaps() { return opts.maxSwapsPerFloor; },
    get cooldownSeconds() { return opts.cooldownSeconds; },
    /** Seconds until the next swap is allowed; Infinity once the cap is hit. */
    cooldownRemaining(now) {
      if (swaps >= opts.maxSwapsPerFloor) return Infinity;
      return Math.max(0, opts.cooldownSeconds - (now - lastSwapAt));
    },
    canSwap(now) { return this.cooldownRemaining(now) === 0; },
    record(now) {
      lastSwapAt = now;
      swaps += 1;
    },
  };
}

/**
 * May a swap happen at all right now? Cooldown, cap and a live route.
 * @param {string[]} grid
 * @param {{cx:number,cz:number}} playerCell
 * @param {{cx:number,cz:number}} objectiveCell
 * @param {number} now seconds
 * @param {object} [state] from createRearrangeState (omit to ignore cooldown/cap)
 * @param {object} [config]
 * @returns {boolean}
 */
export function canRearrange(grid, playerCell, objectiveCell, now, state = null, config) {
  if (state && !state.canSwap(now)) return false;
  return Number.isFinite(pathLength(grid, playerCell, objectiveCell));
}

/**
 * Validate one candidate swap: the player is far from both cells, and the
 * route to the objective stays open and no more than 1.6 times longer.
 * @returns {{ok: boolean, reason: string|null, oldLength?: number, newLength?: number, grid?: string[]}}
 */
export function validateSwap(grid, playerCell, objectiveCell, a, b, config) {
  const opts = options(config);
  const [ax, az] = cellXY(a);
  const [bx, bz] = cellXY(b);
  if (at(grid, ax, az) === at(grid, bx, bz)) return { ok: false, reason: 'noop' };

  const [px, pz] = cellXY(playerCell);
  const reach = opts.minPlayerDistance / opts.cellSize; // in cells
  if (Math.hypot(ax - px, az - pz) < reach || Math.hypot(bx - px, bz - pz) < reach) {
    return { ok: false, reason: 'too close to the player' };
  }

  const oldLength = pathLength(grid, playerCell, objectiveCell);
  if (!Number.isFinite(oldLength)) return { ok: false, reason: 'no route to the objective' };

  const next = applySwap(grid, a, b);
  const newLength = pathLength(next, playerCell, objectiveCell);
  if (!Number.isFinite(newLength)) return { ok: false, reason: 'swap blocks the route' };
  if (newLength > oldLength * opts.maxPathRatio) return { ok: false, reason: 'route too long' };

  return { ok: true, reason: null, oldLength, newLength, grid: next };
}

/**
 * Find and apply one legal swap: the first wall cell, in scan order, that can
 * trade places with an open neighbour without breaking the route.
 * @returns {{swapped: boolean, reason?: string, a?: object, b?: object, grid?: string[], oldLength?: number, newLength?: number}}
 */
export function trySwap(grid, playerCell, objectiveCell, now, state, config) {
  const opts = options(config);
  if (!canRearrange(grid, playerCell, objectiveCell, now, state, opts)) {
    return { swapped: false, reason: 'not now' };
  }
  for (let cz = 1; cz < grid.length - 1; cz++) {
    for (let cx = 1; cx < grid[cz].length - 1; cx++) {
      if (grid[cz][cx] !== '#') continue;
      for (const [dx, dz] of DIRS) {
        const b = { cx: cx + dx, cz: cz + dz };
        if (at(grid, b.cx, b.cz) !== '.') continue;
        const result = validateSwap(grid, playerCell, objectiveCell, { cx, cz }, b, opts);
        if (!result.ok) continue;
        if (state) state.record(now);
        return {
          swapped: true,
          a: { cx, cz },
          b,
          grid: result.grid,
          oldLength: result.oldLength,
          newLength: result.newLength,
        };
      }
    }
  }
  return { swapped: false, reason: 'no safe swap' };
}
