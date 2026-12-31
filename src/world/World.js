import * as THREE from 'three';
import { CONFIG } from '../config.js';

const WALL_HEIGHT = 3;

export class World {
  constructor(scene, layout) {
    this.scene = scene;
    this.layout = layout;
    this.grid = layout;
    this.cell = CONFIG.cell;
    this.group = new THREE.Group();
    this.build();
    scene.add(this.group);
  }

  build() {
    const { cell, grid } = this;
    const width = grid[0].length * cell;
    const depth = grid.length * cell;

    const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.9 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(width / 2, 0, depth / 2);
    this.group.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 1 }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(width / 2, WALL_HEIGHT, depth / 2);
    this.group.add(ceiling);

    const wallCells = [];
    for (let cz = 0; cz < grid.length; cz++) {
      for (let cx = 0; cx < grid[cz].length; cx++) {
        if (grid[cz][cx] === '#') wallCells.push([cx, cz]);
      }
    }

    const wallGeo = new THREE.BoxGeometry(cell, WALL_HEIGHT, cell);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.95 });
    const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallCells.length);
    const m = new THREE.Matrix4();
    wallCells.forEach(([cx, cz], i) => {
      m.makeTranslation((cx + 0.5) * cell, WALL_HEIGHT / 2, (cz + 0.5) * cell);
      walls.setMatrixAt(i, m);
    });
    walls.instanceMatrix.needsUpdate = true;
    this.group.add(walls);
  }

  patrolPoints(points) {
    return points.map(({ cx, cz }) => new THREE.Vector3((cx + 0.5) * this.cell, 0, (cz + 0.5) * this.cell));
  }
}
