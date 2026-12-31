export function solidAt(grid, cx, cz) {
  if (cz < 0 || cz >= grid.length) return true;
  const row = grid[cz];
  if (cx < 0 || cx >= row.length) return true;
  return row[cx] === '#';
}

export function collides(grid, cell, x, z, radius) {
  const minX = Math.floor((x - radius) / cell);
  const maxX = Math.floor((x + radius) / cell);
  const minZ = Math.floor((z - radius) / cell);
  const maxZ = Math.floor((z + radius) / cell);
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (solidAt(grid, cx, cz)) return true;
    }
  }
  return false;
}

export function moveWithCollision(grid, cell, pos, dx, dz, radius) {
  let x = pos.x;
  let z = pos.z;
  if (!collides(grid, cell, x + dx, z, radius)) x += dx;
  if (!collides(grid, cell, x, z + dz, radius)) z += dz;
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
