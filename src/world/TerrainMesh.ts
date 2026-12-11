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
  /** Color de cada triángulo según su centro. */
  colorAt: (x: number, y: number, z: number, out: THREE.Color) => void;
}

/**
 * Malla low poly dibujada desde la función de altura: triángulos sin compartir vértices
 * para que cada cara tenga su color y sombreado planos. En el H3 pasará a chunks de 64 m.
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
    o.colorAt((ax + bx + cx) / 3, (ha + hb + hc) / 3, (az + bz + cz) / 3, color);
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
  return mesh;
}
