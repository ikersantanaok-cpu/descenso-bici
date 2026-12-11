import * as THREE from 'three';
import type { HeightField } from './Ground';

export interface TerrainOptions {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  /** m entre vértices en X y en Z. */
  cellX: number;
  cellZ: number;
  /** Color de cada triángulo según su centro y la componente vertical de su normal (1 = llano). */
  colorAt: (x: number, y: number, z: number, out: THREE.Color, ny: number) => void;
}

/**
 * Malla low poly dibujada desde la función de altura: triángulos sin compartir vértices
 * para que cada cara tenga su color y sombreado planos. Para un trail, ver buildTerrainChunks.
 */
export function buildTerrainMesh(field: HeightField, o: TerrainOptions): THREE.Mesh {
  const nx = Math.ceil((o.xMax - o.xMin) / o.cellX);
  const nz = Math.ceil((o.zMax - o.zMin) / o.cellZ);

  const heights = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      heights[j * (nx + 1) + i] = field.height(o.xMin + i * o.cellX, o.zMin + j * o.cellZ);
    }
  }

  const triCount = nx * nz * 2;
  const positions = new Float32Array(triCount * 9);
  const colors = new Float32Array(triCount * 9);
  const color = new THREE.Color();
  let k = 0;

  const pushTri = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, ha: number, hb: number, hc: number) => {
    // Normal de la cara: (b − a) × (c − a); solo hace falta su parte vertical.
    const e1x = bx - ax, e1y = hb - ha, e1z = bz - az;
    const e2x = cx - ax, e2y = hc - ha, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    o.colorAt((ax + bx + cx) / 3, (ha + hb + hc) / 3, (az + bz + cz) / 3, color, Math.abs(ny) / Math.hypot(nx, ny, nz));
    const verts = [ax, ha, az, bx, hb, bz, cx, hc, cz];
    for (let v = 0; v < 9; v++) positions[k + v] = verts[v];
    for (let v = 0; v < 3; v++) {
      colors[k + v * 3] = color.r;
      colors[k + v * 3 + 1] = color.g;
      colors[k + v * 3 + 2] = color.b;
    }
    k += 9;
  };

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x0 = o.xMin + i * o.cellX;
      const x1 = x0 + o.cellX;
      const z0 = o.zMin + j * o.cellZ;
      const z1 = z0 + o.cellZ;
      const h00 = heights[j * (nx + 1) + i];
      const h10 = heights[j * (nx + 1) + i + 1];
      const h01 = heights[(j + 1) * (nx + 1) + i];
      const h11 = heights[(j + 1) * (nx + 1) + i + 1];
      // Orden antihorario visto desde arriba (+Y).
      pushTri(x0, z0, x0, z1, x1, z0, h00, h01, h10);
      pushTri(x1, z0, x0, z1, x1, z1, h10, h01, h11);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true; // el relieve proyecta sombra (lightParams.terrainShadows lo apaga)
  return mesh;
}

export interface ChunkOptions {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  /** m de lado de cada chunk. */
  chunkSize: number;
  /** m entre vértices del chunk que va de (x0, z0) a (x1, z1). */
  cellFor: (x0: number, z0: number, x1: number, z1: number) => number;
  colorAt: TerrainOptions['colorAt'];
}

/**
 * Terreno partido en chunks cuadrados, cada uno con su resolución: fina donde pasa el camino y
 * gruesa en el resto. Todos los vértices salen de la misma función de altura; en el borde entre
 * un chunk fino y uno grueso el terreno es el de la rejilla gruesa (lineal entre sus nodos), así que
 * no se abren grietas. Cada chunk guarda su centro en userData.center para ocultar los lejanos.
 */
export function buildTerrainChunks(field: HeightField, o: ChunkOptions): THREE.Group {
  const group = new THREE.Group();
  const S = o.chunkSize;
  for (let x0 = o.xMin; x0 < o.xMax - 1e-6; x0 += S) {
    for (let z0 = o.zMin; z0 < o.zMax - 1e-6; z0 += S) {
      const x1 = Math.min(o.xMax, x0 + S);
      const z1 = Math.min(o.zMax, z0 + S);
      const cell = o.cellFor(x0, z0, x1, z1);
      const mesh = buildTerrainMesh(field, { xMin: x0, xMax: x1, zMin: z0, zMax: z1, cellX: cell, cellZ: cell, colorAt: o.colorAt });
      mesh.userData.center = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
      group.add(mesh);
    }
  }
  return group;
}
