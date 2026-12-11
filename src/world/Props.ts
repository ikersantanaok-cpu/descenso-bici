import * as THREE from 'three';
import type { HeightField } from './Ground';
import { mulberry32, type PropLayout, type Tree } from './propLayout';

/**
 * Props low poly con InstancedMesh: cada tipo de pieza es un solo draw call, haya los que haya.
 * Dónde va cada uno lo decide propLayout.ts (lógica pura); aquí solo se dibujan. No chocan.
 */
const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** InstancedMesh con `n` huecos; `set(i, pos, yaw, escala)` coloca cada copia. */
function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadows = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  mesh.count = 0;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  return mesh;
}

function place(mesh: THREE.InstancedMesh, x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1): void {
  _p.set(x, y, z);
  _q.setFromAxisAngle(UP, yaw);
  _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s);
  mesh.setMatrixAt(mesh.count++, _m);
}

/** Pinos: copa y tronco, dos draw calls para todos. */
export function buildTreeMeshes(field: HeightField, trees: Tree[]): THREE.Group {
  const foliageGeo = new THREE.ConeGeometry(1.4, 4.2, 6);
  foliageGeo.translate(0, 3.6, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 1.6, 5);
  trunkGeo.translate(0, 0.8, 0);
  const foliage = instanced(foliageGeo, lambert(0x2f5a2a), trees.length, false);
  const trunks = instanced(trunkGeo, lambert(0x5a3d26), trees.length, false);
  // Los árboles proyectan sombra sobre el terreno (dentro de la caja de sombras del sol).
  foliage.castShadow = trunks.castShadow = true;
  const tint = new THREE.Color();
  for (const t of trees) {
    const y = field.height(t.x, t.z) - 0.1;
    const i = foliage.count;
    place(foliage, t.x, y, t.z, t.yaw, t.scale, t.scale * t.stretch, t.scale);
    place(trunks, t.x, y, t.z, t.yaw, t.scale, t.scale * t.stretch, t.scale);
    tint.setHSL(0.3 + t.shade * 0.05, 0.4, 0.22 + ((t.shade * 7.3) % 1) * 0.08);
    foliage.setColorAt(i, tint);
  }
  const group = new THREE.Group();
  group.add(foliage, trunks);
  return group;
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

/** Pinos al azar en un rectángulo (pista de pruebas). */
export function buildTrees(field: HeightField, o: TreeOptions): THREE.Group {
  const rand = mulberry32(o.seed ?? 1);
  const trees: Tree[] = [];
  for (let tries = 0; trees.length < o.count && tries < o.count * 20; tries++) {
    const x = o.xMin + rand() * (o.xMax - o.xMin);
    const z = o.zMin + rand() * (o.zMax - o.zMin);
    const t = { x, z, scale: 0.7 + rand() * 0.7, yaw: rand() * Math.PI * 2, stretch: 0.9 + rand() * 0.3, shade: rand() };
    if (!o.blocked(x, z)) trees.push(t);
  }
  return buildTreeMeshes(field, trees);
}

const POST_H = 1.1;
const SIGN_H = 1.6;
const ARCH_H = 4.2;

/** Vallas, carteles y arcos de salida y meta del trail. */
export function buildTrailProps(field: HeightField, layout: PropLayout): THREE.Group {
  const group = new THREE.Group();
  const wood = lambert(0x8a6239);

  // Vallas de madera: postes y dos travesaños entre cada par de postes.
  let nPosts = 0;
  let nRails = 0;
  for (const f of layout.fences) {
    nPosts += f.posts.length;
    nRails += 2 * (f.posts.length - 1);
  }
  const postGeo = new THREE.BoxGeometry(0.12, POST_H, 0.12);
  postGeo.translate(0, POST_H / 2, 0);
  const railGeo = new THREE.BoxGeometry(0.06, 0.1, 1); // a lo largo de Z, se estira al largo del tramo
  const posts = instanced(postGeo, wood, nPosts);
  const rails = instanced(railGeo, wood, nRails);
  for (const f of layout.fences) {
    const ys = f.posts.map((p) => field.height(p.x, p.z) - 0.05);
    f.posts.forEach((p, i) => place(posts, p.x, ys[i], p.z, 0));
    for (let i = 0; i + 1 < f.posts.length; i++) {
      const a = f.posts[i];
      const b = f.posts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const pitch = Math.atan2(ys[i + 1] - ys[i], len);
      for (const h of [0.45, 0.9]) {
        _p.set((a.x + b.x) / 2, (ys[i] + ys[i + 1]) / 2 + h, (a.z + b.z) / 2);
        _q.setFromEuler(new THREE.Euler(-pitch, yaw, 0, 'YXZ'));
        _s.set(1, 1, Math.hypot(len, ys[i + 1] - ys[i]));
        _m.compose(_p, _q, _s);
        rails.setMatrixAt(rails.count++, _m);
      }
    }
  }
  group.add(posts, rails);

  // Carteles: poste y tablero; naranja antes de un salto, azul antes de una berma.
  const signPostGeo = new THREE.BoxGeometry(0.1, SIGN_H, 0.1);
  signPostGeo.translate(0, SIGN_H / 2, 0);
  const boardGeo = new THREE.BoxGeometry(0.9, 0.6, 0.06);
  boardGeo.translate(0, SIGN_H, 0);
  const signPosts = instanced(signPostGeo, wood, layout.signs.length);
  const boards = instanced(boardGeo, lambert(0xffffff), layout.signs.length);
  const jumpColor = new THREE.Color(0xe8792b);
  const bermColor = new THREE.Color(0x2f7fc4);
  for (const s of layout.signs) {
    const y = field.height(s.x, s.z) - 0.05;
    const i = boards.count;
    place(signPosts, s.x, y, s.z, s.yaw);
    place(boards, s.x, y, s.z, s.yaw);
    boards.setColorAt(i, s.kind === 'salto' ? jumpColor : bermColor);
  }
  group.add(signPosts, boards);

  // Arcos: dos postes y una pancarta por encima del camino (verde la salida, a cuadros la meta).
  const archPostGeo = new THREE.BoxGeometry(0.3, ARCH_H, 0.3);
  archPostGeo.translate(0, ARCH_H / 2, 0);
  const bannerGeo = new THREE.BoxGeometry(1, 0.8, 0.12); // a lo ancho en X, se estira
  const archPosts = instanced(archPostGeo, lambert(0x3a3a3a), layout.arches.length * 2);
  const banners = instanced(bannerGeo, lambert(0xffffff), layout.arches.length);
  for (const a of layout.arches) {
    const yl = field.height(a.left.x, a.left.z) - 0.1;
    const yr = field.height(a.right.x, a.right.z) - 0.1;
    place(archPosts, a.left.x, yl, a.left.z, a.yaw);
    place(archPosts, a.right.x, yr, a.right.z, a.yaw);
    const width = Math.hypot(a.right.x - a.left.x, a.right.z - a.left.z) + 0.3;
    const i = banners.count;
    place(banners, (a.left.x + a.right.x) / 2, Math.max(yl, yr) + ARCH_H - 0.5, (a.left.z + a.right.z) / 2, a.yaw, width, 1, 1);
    banners.setColorAt(i, new THREE.Color(a.kind === 'salida' ? 0x3c9b4a : 0xf2f2f2));
  }
  group.add(archPosts, banners);

  // Cuadros negros de la pancarta de meta: una tira de cuadros como instancias pequeñas.
  const meta = layout.arches.filter((a) => a.kind === 'meta');
  const checkGeo = new THREE.BoxGeometry(0.4, 0.4, 0.14);
  const checks = instanced(checkGeo, lambert(0x111111), meta.length * 40, false);
  for (const a of meta) {
    const yl = field.height(a.left.x, a.left.z) - 0.1;
    const yr = field.height(a.right.x, a.right.z) - 0.1;
    const width = Math.hypot(a.right.x - a.left.x, a.right.z - a.left.z) + 0.3;
    const n = Math.floor(width / 0.4);
    const cy = Math.max(yl, yr) + ARCH_H - 0.5;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n - 0.5;
      // Derecha del arco (de left a right), a lo ancho.
      const x = (a.left.x + a.right.x) / 2 + (a.right.x - a.left.x) * u;
      const z = (a.left.z + a.right.z) / 2 + (a.right.z - a.left.z) * u;
      place(checks, x, cy + (k % 2 ? 0.2 : -0.2), z, a.yaw);
    }
  }
  group.add(checks);
  return group;
}
