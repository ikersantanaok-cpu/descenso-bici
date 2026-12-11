import * as THREE from 'three';
import type { HeightField } from './Ground';

/** Generador pseudoaleatorio con semilla: los árboles salen siempre en el mismo sitio. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TreeOptions {
  count: number;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  /** true si en (x, z) no puede ir un árbol (el camino y su margen). */
  blocked: (x: number, z: number) => boolean;
  seed?: number;
}

/**
 * Pinos low poly con InstancedMesh: dos draw calls para todos (copa y tronco).
 * En el H1 solo sirven de referencia visual para notar la velocidad; no chocan.
 */
export function buildTrees(field: HeightField, o: TreeOptions): THREE.Group {
  const rand = mulberry32(o.seed ?? 1);
  const foliageGeo = new THREE.ConeGeometry(1.4, 4.2, 6);
  foliageGeo.translate(0, 3.6, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 1.6, 5);
  trunkGeo.translate(0, 0.8, 0);

  const foliage = new THREE.InstancedMesh(
    foliageGeo,
    new THREE.MeshLambertMaterial({ color: 0x2f5a2a, flatShading: true }),
    o.count,
  );
  const trunks = new THREE.InstancedMesh(
    trunkGeo,
    new THREE.MeshLambertMaterial({ color: 0x5a3d26, flatShading: true }),
    o.count,
  );

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  let placed = 0;
  let tries = 0;
  while (placed < o.count && tries++ < o.count * 20) {
    const x = o.xMin + rand() * (o.xMax - o.xMin);
    const z = o.zMin + rand() * (o.zMax - o.zMin);
    if (o.blocked(x, z)) continue;
    const scale = 0.7 + rand() * 0.7;
    p.set(x, field.height(x, z) - 0.1, z);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rand() * Math.PI * 2);
    s.set(scale, scale * (0.9 + rand() * 0.3), scale);
    m.compose(p, q, s);
    foliage.setMatrixAt(placed, m);
    trunks.setMatrixAt(placed, m);
    tint.setHSL(0.3 + rand() * 0.05, 0.4, 0.22 + rand() * 0.08);
    foliage.setColorAt(placed, tint);
    placed++;
  }

  foliage.count = placed;
  trunks.count = placed;
  const group = new THREE.Group();
  group.add(foliage, trunks);
  return group;
}
