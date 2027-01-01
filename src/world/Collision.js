export function solidAt(grid, cx, cz, blocked = null) {
  if (cz < 0 || cz >= grid.length) return true;
  const row = grid[cz];
  if (cx < 0 || cx >= row.length) return true;
  if (row[cx] === '#') return true;
  // A prop standing in a cell blocks it (v1.0.1): the map stays a string map,
  // the furniture is a separate set of "cx,cz" keys.
  return blocked !== null && blocked.has(`${cx},${cz}`);
}

export function collides(grid, cell, x, z, radius, blocked = null) {
  const minX = Math.floor((x - radius) / cell);
  const maxX = Math.floor((x + radius) / cell);
  const minZ = Math.floor((z - radius) / cell);
  const maxZ = Math.floor((z + radius) / cell);
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (solidAt(grid, cx, cz, blocked)) return true;
    }
  }
  return false;
}

export function moveWithCollision(grid, cell, pos, dx, dz, radius, blocked = null) {
  let x = pos.x;
  let z = pos.z;
  if (!collides(grid, cell, x + dx, z, radius, blocked)) x += dx;
  if (!collides(grid, cell, x, z + dz, radius, blocked)) z += dz;
  pos.x = x;
  pos.z = z;
  return pos;
}

/**
 * Every open cell reachable from `start`, with the walls and the `blocked` cells
 * solid: a four-connected breadth-first walk over the grid. Used to check that
 * the furniture has not sealed a room off - the lift, the task object, a hiding
 * spot or the spawn itself (World.unseal, tests/prop-reachability.test.js).
 * @param {string[]} grid
 * @param {{cx:number,cz:number}} start the cell to walk out from
 * @param {Set<string>} [blocked] "cx,cz" keys of the cells a prop blocks
 * @returns {Set<string>} the "cx,cz" keys reachable, `start` included when open
 */
export function reachableCells(grid, start, blocked = null) {
  const key = (cx, cz) => `${cx},${cz}`;
  const seen = new Set();
  if (solidAt(grid, start.cx, start.cz, blocked)) return seen;
  seen.add(key(start.cx, start.cz));
  const queue = [start];
  while (queue.length) {
    const { cx, cz } = queue.shift();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const nz = cz + dz;
      const k = key(nx, nz);
      if (seen.has(k) || solidAt(grid, nx, nz, blocked)) continue;
      seen.add(k);
      queue.push({ cx: nx, cz: nz });
    }
  }
  return seen;
}

export function findSpawn(grid, cell) {
  for (let cz = 0; cz < grid.length; cz++) {
    for (let cx = 0; cx < grid[cz].length; cx++) {
      if (grid[cz][cx] === '.') {
        return { x: (cx + 0.5) * cell, z: (cz + 0.5) * cell };
      }
    }
  }
  throw new Error('Layout has no open cell to spawn in');
}
