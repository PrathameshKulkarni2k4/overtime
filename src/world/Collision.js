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
