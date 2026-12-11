import { reliefParams } from '../game/params';
import type { HeightField } from './Ground';
import { fbm, valueNoise } from './noise';
import { smoothstep } from './profiles';
import type { Trail } from './TrailBuilder';

/**
 * El suelo de un trail: una rejilla de alturas, única fuente de verdad para la física y la cámara.
 *
 * - Rejilla gruesa de 2 m para todo el terreno.
 * - Teselas finas de 16 × 16 m con celdas de 0,25 m allí donde pasa el camino (y su transición).
 * height(x, z) usa la tesela fina si la hay y, si no, la gruesa; siempre interpolación bilineal.
 *
 * Los bordes de las teselas quedan fuera de la zona del camino, donde el terreno es el natural, y
 * ahí la fina toma la altura interpolando la gruesa: en la frontera las dos coinciden exactamente.
 * Sin Three.js: se prueba con Vitest.
 */
export interface GroundOptions {
  fineCell: number;
  coarseCell: number;
  tileSize: number;
  /** m de transición del borde del camino al terreno natural. */
  blend: number;
  /** m de terreno alrededor del camino. */
  margin: number;
}

export const DEFAULT_GROUND: GroundOptions = {
  fineCell: 0.25,
  coarseCell: 2,
  tileSize: 16,
  blend: 6,
  margin: 80,
};

interface Grid {
  x0: number;
  z0: number;
  cell: number;
  nx: number; // nodos en X
  nz: number;
  data: Float32Array;
}

function bilinear(g: Grid, x: number, z: number): number {
  let fx = (x - g.x0) / g.cell;
  let fz = (z - g.z0) / g.cell;
  fx = fx < 0 ? 0 : fx > g.nx - 1 ? g.nx - 1 : fx;
  fz = fz < 0 ? 0 : fz > g.nz - 1 ? g.nz - 1 : fz;
  const i = Math.min(g.nx - 2, Math.floor(fx));
  const j = Math.min(g.nz - 2, Math.floor(fz));
  const u = fx - i;
  const v = fz - j;
  const d = g.data;
  const a = d[j * g.nx + i];
  const b = d[j * g.nx + i + 1];
  const c = d[(j + 1) * g.nx + i];
  const e = d[(j + 1) * g.nx + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v;
}

const tileKey = (tx: number, tz: number) => (tx + 32768) * 65536 + (tz + 32768);

export class GridGround implements HeightField {
  /** Nodos por lado de cada tesela fina (incluye los dos bordes). */
  readonly tileNodes: number;
  readonly tiles = new Map<number, Float32Array>();

  constructor(
    readonly coarse: Grid,
    readonly o: GroundOptions,
  ) {
    this.tileNodes = Math.round(o.tileSize / o.fineCell) + 1;
  }

  get bounds() {
    const c = this.coarse;
    return { xMin: c.x0, zMin: c.z0, xMax: c.x0 + (c.nx - 1) * c.cell, zMax: c.z0 + (c.nz - 1) * c.cell };
  }

  tile(tx: number, tz: number): Float32Array | undefined {
    return this.tiles.get(tileKey(tx, tz));
  }

  /** ¿Hay tesela fina en el rectángulo dado? (para decidir la resolución de la malla) */
  hasFineIn(xMin: number, zMin: number, xMax: number, zMax: number): boolean {
    const T = this.o.tileSize;
    for (let tx = Math.floor(xMin / T); tx * T < xMax; tx++) {
      for (let tz = Math.floor(zMin / T); tz * T < zMax; tz++) if (this.tile(tx, tz)) return true;
    }
    return false;
  }

  height(x: number, z: number): number {
    const T = this.o.tileSize;
    const tx = Math.floor(x / T);
    const tz = Math.floor(z / T);
    const t = this.tiles.get(tileKey(tx, tz));
    if (!t) return bilinear(this.coarse, x, z);
    const n = this.tileNodes;
    const fx = (x - tx * T) / this.o.fineCell;
    const fz = (z - tz * T) / this.o.fineCell;
    const i = Math.min(n - 2, Math.floor(fx));
    const j = Math.min(n - 2, Math.floor(fz));
    const u = fx - i;
    const v = fz - j;
    const a = t[j * n + i];
    const b = t[j * n + i + 1];
    const c = t[(j + 1) * n + i];
    const e = t[(j + 1) * n + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v;
  }
}

export type ReliefParams = typeof reliefParams;

/** m de subida de la pared por fuera de las bermas (a lo ancho): ~37° como mucho. */
const WALL_RUN = 4;
/** m a lo largo del camino en los que la pared aparece y desaparece en los extremos de la berma. */
const WALL_RAMP = 8;

/** Por cada muestra del camino: hacia qué lado sube el desmonte (−1 a 1) y si hay pared y a qué lado. */
interface ReliefSamples {
  cut: Float32Array;
  wall: Float32Array;
}

function reliefSamples(trail: Trail, idx: number[], r: ReliefParams): ReliefSamples {
  const cut = new Float32Array(idx.length);
  const wall = new Float32Array(idx.length);
  const berms = trail.obstacles.filter((o) => o.def.type === 'berm' && 'angle' in o.def && o.def.angle >= r.wallMinBerm);
  idx.forEach((i, k) => {
    const s = i * trail.step;
    // Ruido lento a lo largo del camino: el lado alto cambia cada cutScale m más o menos.
    cut[k] = Math.max(-1, Math.min(1, (valueNoise(s / Math.max(10, r.cutScale), 0.5, 21) - 0.5) * 4));
    for (const b of berms) {
      const m = smoothstep(b.s0 - WALL_RAMP, b.s0, s) * (1 - smoothstep(b.s1, b.s1 + WALL_RAMP, s));
      // Por fuera de la curva: el lado alto del peralte en el centro de la berma (+ = derecha).
      if (m > 0) wall[k] = m * Math.sign(trail.sample(trail.bank, (b.s0 + b.s1) / 2));
    }
  });
  return { cut, wall };
}

/**
 * Terreno natural: la altura de la spline (sin obstáculos) promediada por distancia, para que la
 * ladera siga la bajada, más unas laderas que suben al alejarse del camino y algo de ondulación.
 * Encima, el relieve (reliefParams): talud y desmonte a los lados del camino, paredes bajas por
 * fuera de las bermas muy peraltadas, colinas y crestas en los bordes. Todo empieza en `edge`, donde
 * acaba la transición del camino: el camino y sus bordes no cambian.
 */
function naturalAt(trail: Trail, coarseIdx: number[], x: number, z: number, edge: number, r: ReliefParams, rs: ReliefSamples): number {
  let wSum = 0;
  let hSum = 0;
  let cutSum = 0;
  let wallSum = 0;
  let wallW = 0;
  let minD2 = Infinity;
  const relief = r.relief > 0;
  for (let k = 0; k < coarseIdx.length; k++) {
    const i = coarseIdx[k];
    const dx = x - trail.x[i];
    const dz = z - trail.z[i];
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) minD2 = d2;
    // Peso por distancia, suavizado en ~8 m: entre dos tramos a distinta altura (una horquilla)
    // la ladera queda continua y sin paredes.
    const w = 1 / Math.pow(d2 + 64, 1.5);
    wSum += w;
    hSum += w * trail.baseY[i];
    if (!relief) continue;
    // Lateral respecto a esta muestra (+ = derecha, que es (−dirZ, dirX)).
    const lat = -dx * trail.dirZ[i] + dz * trail.dirX[i];
    const latOut = Math.abs(lat) - edge;
    // Desmonte y talud: un lado sube y el otro baja, desde el borde de la transición.
    // Es cosa de junto al camino: se apaga a ~10 m de la transición (lejos mandan colinas y crestas, y entre
    // dos tramos cercanos de una horquilla no se suman dos desmontes).
    cutSum += w * rs.cut[k] * (lat / Math.sqrt(lat * lat + 9)) * smoothstep(-6, 8, latOut) * (1 - smoothstep(2, 10, latOut));
    // Pared: solo por el lado de fuera de la berma, con un peso más local (la curva es cerrada).
    const w2 = 1 / ((d2 + 16) * (d2 + 16));
    wallW += w2;
    if (rs.wall[k] !== 0 && lat * rs.wall[k] > 0) wallSum += w2 * Math.abs(rs.wall[k]) * smoothstep(0, WALL_RUN, latOut);
  }
  const dist = Math.sqrt(minD2);
  const out = Math.max(0, dist - edge);
  const sides = 9 * (1 - Math.exp(-((out / 22) ** 2)));
  const waves = (0.7 * Math.sin(x * 0.11 + 1.3) * Math.sin(z * 0.09 - 0.4) + 0.4 * Math.sin(x * 0.27 + z * 0.19)) *
    smoothstep(0, 10, out);
  let extra = 0;
  if (relief) {
    const hs = Math.max(10, r.hillScale);
    const hills = r.hillAmp * (fbm(x / hs, z / hs, 31) - 0.5) * 2 * smoothstep(6, 40, out);
    const ridge = r.ridgeHeight * smoothstep(30, 78, out) * (0.45 + 0.8 * fbm(x / 55, z / 55, 37));
    extra = r.relief * (r.cutAmp * (cutSum / wSum) + r.wallHeight * (wallSum / wallW) + hills + ridge);
  }
  return hSum / wSum + sides + waves + extra;
}

/** Construye la rejilla de altura del trail (con el relieve de `relief`, por defecto reliefParams). */
export function buildTrailGround(
  trail: Trail,
  opts: Partial<GroundOptions> = {},
  relief: ReliefParams = reliefParams,
): GridGround {
  const o = { ...DEFAULT_GROUND, ...opts };
  let maxHalf = 0;
  let xMin = Infinity;
  let xMax = -Infinity;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let i = 0; i < trail.count; i++) {
    maxHalf = Math.max(maxHalf, trail.width[i] / 2);
    xMin = Math.min(xMin, trail.x[i]);
    xMax = Math.max(xMax, trail.x[i]);
    zMin = Math.min(zMin, trail.z[i]);
    zMax = Math.max(zMax, trail.z[i]);
  }
  /** Hasta aquí llega la influencia del camino (borde + transición). */
  const reach = maxHalf + o.blend;
  const C = o.coarseCell;
  const x0 = Math.floor((xMin - o.margin) / o.tileSize) * o.tileSize;
  const z0 = Math.floor((zMin - o.margin) / o.tileSize) * o.tileSize;
  const nx = Math.ceil((xMax + o.margin - x0) / o.tileSize) * (o.tileSize / C) + 1;
  const nz = Math.ceil((zMax + o.margin - z0) / o.tileSize) * (o.tileSize / C) + 1;

  // Muestras del camino cada ~4 m para el terreno natural.
  const coarseIdx: number[] = [];
  const every = Math.max(1, Math.round(4 / trail.step));
  for (let i = 0; i < trail.count; i += every) coarseIdx.push(i);
  if (coarseIdx[coarseIdx.length - 1] !== trail.count - 1) coarseIdx.push(trail.count - 1);

  const rs = reliefSamples(trail, coarseIdx, relief);
  const natural: Grid = { x0, z0, cell: C, nx, nz, data: new Float32Array(nx * nz) };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      natural.data[j * nx + i] = naturalAt(trail, coarseIdx, x0 + i * C, z0 + j * C, reach, relief, rs);
    }
  }

  /** Altura final: el camino, su transición al terreno natural, o el natural. */
  const final = (x: number, z: number, nat: number): number => {
    const p = trail.project(x, z, reach + 0.5);
    if (!p || p.dist >= reach) return nat;
    const half = trail.sample(trail.width, p.s) / 2;
    const path = trail.surfaceHeight(p.s, p.d);
    if (p.dist <= half) return path;
    return path + (nat - path) * smoothstep(half, reach, p.dist);
  };

  const coarse: Grid = { ...natural, data: new Float32Array(nx * nz) };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      coarse.data[j * nx + i] = final(x0 + i * C, z0 + j * C, natural.data[j * nx + i]);
    }
  }
  const ground = new GridGround(coarse, o);

  // Teselas finas: todas las que estén a menos de reach + una celda gruesa + 1 m del camino,
  // así sus bordes quedan en terreno natural y casan con la rejilla gruesa.
  const T = o.tileSize;
  const R = reach + C + 1;
  const wanted = new Set<number>();
  const coords: [number, number][] = [];
  for (let k = 0; k < trail.count; k += 2) {
    const px = trail.x[k];
    const pz = trail.z[k];
    for (let tx = Math.floor((px - R) / T); tx <= Math.floor((px + R) / T); tx++) {
      for (let tz = Math.floor((pz - R) / T); tz <= Math.floor((pz + R) / T); tz++) {
        const dx = Math.max(tx * T - px, 0, px - (tx + 1) * T);
        const dz = Math.max(tz * T - pz, 0, pz - (tz + 1) * T);
        if (dx * dx + dz * dz > R * R) continue;
        const key = tileKey(tx, tz);
        if (!wanted.has(key)) {
          wanted.add(key);
          coords.push([tx, tz]);
        }
      }
    }
  }
  const n = ground.tileNodes;
  for (const [tx, tz] of coords) {
    const data = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = tx * T + i * o.fineCell;
        const z = tz * T + j * o.fineCell;
        data[j * n + i] = final(x, z, bilinear(natural, x, z));
      }
    }
    ground.tiles.set(tileKey(tx, tz), data);
  }
  return ground;
}
