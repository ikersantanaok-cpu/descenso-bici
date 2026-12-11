import { params as defaultParams, type BikeParams } from '../game/params';
import { buildTable, type TableDef, type TableInfo } from './Jumps';
import { planPath, type PathDef, type PathPlan } from './Path';
import { smoothstep } from './profiles';
import { catmullRom, resample, type Point3 } from './Spline';

/**
 * Del JSON del trail al camino: spline, muestras cada 0,25 m con ancho y peralte, y el perfil
 * de altura a lo largo del camino con los obstáculos ya sumados. Sin Three.js: se prueba con Vitest.
 *
 * Convenciones: s es la distancia horizontal a lo largo del camino (m) y t = s / longitud.
 * El lateral d es positivo a la derecha de la dirección de avance.
 */

/** Rollers: `count` lomas de coseno seguidas. Van en tramos casi llanos y miden unos 16 m. */
export interface RollerDef {
  type: 'roller';
  /** Dónde empieza el primero (0 a 1). */
  t: number;
  /** m de cada roller (por defecto 16). */
  length?: number;
  /** m de alto. */
  height: number;
  /** Cuántos seguidos (por defecto 1). */
  count?: number;
}

/** Berma: curva peraltada. El lado alto sale solo: el exterior de la curva. */
export interface BermDef {
  type: 'berm';
  /** Dónde empieza (0 a 1). */
  t: number;
  /** m de largo. El peralte entra y sale suave en el primer y el último 20 %. */
  length: number;
  /** Grados de peralte. */
  angle: number;
}

export type { TableDef, TableInfo } from './Jumps';
export type { PathDef, PathSegment } from './Path';
export type ObstacleDef = RollerDef | BermDef | TableDef;

/** ¿Es un salto calculado (table o double)? */
export function isJump(o: ObstacleDef): o is TableDef {
  return o.type === 'table' || o.type === 'double';
}

export interface TrailDef {
  name: string;
  difficulty?: number;
  theme?: string;
  /** Puntos [x, y, z] por los que pasa la spline. La Y de cada punto marca la pendiente. */
  controlPoints?: Point3[];
  /**
   * O el camino por tramos (rectas y curvas con radio, pendiente y peralte): da los puntos de
   * control y las bermas de sus curvas (ver Path.ts). Si está, `controlPoints` no hace falta.
   */
  path?: PathDef;
  /** Pares [t, ancho en m], interpolados. */
  width: [number, number][];
  obstacles: ObstacleDef[];
  checkpoints?: number[];
  /** t de la línea de meta (por defecto 1, el final del camino). */
  finish?: number;
  outOfBounds?: { maxDistance: number };
  targetTimes?: { gold: number; silver: number; bronze: number };
}

/** Obstáculo ya colocado: de s0 a s1 (m). */
export interface PlacedObstacle {
  def: ObstacleDef;
  index: number;
  s0: number;
  s1: number;
  /** Medidas calculadas del salto (solo tables). */
  table?: TableInfo;
}

export interface Projection {
  /** m a lo largo del camino. */
  s: number;
  /** Lateral con signo (m), positivo a la derecha. */
  d: number;
  /** Distancia horizontal al eje (m). */
  dist: number;
}

export const SAMPLE_STEP = 0.25;
const HASH_CELL = 2;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/** Interpola una tabla de pares [t, valor] (ordenada por t). */
export function interpolatePairs(pairs: [number, number][], t: number): number {
  if (pairs.length === 0) throw new Error('Tabla de pares vacía');
  if (t <= pairs[0][0]) return pairs[0][1];
  for (let i = 1; i < pairs.length; i++) {
    const [t1, v1] = pairs[i];
    if (t <= t1) {
      const [t0, v0] = pairs[i - 1];
      return v0 + ((v1 - v0) * (t - t0)) / Math.max(1e-9, t1 - t0);
    }
  }
  return pairs[pairs.length - 1][1];
}

export class Trail {
  readonly step = SAMPLE_STEP;
  readonly count: number;
  /** Longitud horizontal del camino (m). */
  readonly length: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Altura de la spline, sin obstáculos. */
  readonly baseY: Float64Array;
  /** Altura del eje del camino con los obstáculos sumados. */
  readonly h: Float64Array;
  /** Dirección horizontal unitaria. */
  readonly dirX: Float64Array;
  readonly dirZ: Float64Array;
  /** Curvatura horizontal con signo (1/m): positiva gira a la izquierda (el rumbo sube). */
  readonly curv: Float64Array;
  readonly width: Float64Array;
  /** Peralte (rad): positivo, el lado derecho está más alto. */
  readonly bank: Float64Array;
  readonly obstacles: PlacedObstacle[] = [];
  /** El plan del camino por tramos, si el trail usa `path`. */
  readonly plan: PathPlan | null;
  private readonly hash = new Map<number, number[]>();

  constructor(readonly def: TrailDef) {
    this.plan = def.path ? planPath(def.path) : null;
    const control = this.plan ? this.plan.points : def.controlPoints;
    if (!control) throw new Error('El trail necesita "controlPoints" o "path"');
    const pts = resample(catmullRom(control), SAMPLE_STEP);
    this.count = pts.x.length;
    this.length = (this.count - 1) * SAMPLE_STEP;
    this.x = pts.x;
    this.z = pts.z;
    this.baseY = pts.y;
    this.h = Float64Array.from(pts.y);
    const n = this.count;
    this.dirX = new Float64Array(n);
    this.dirZ = new Float64Array(n);
    this.curv = new Float64Array(n);
    this.width = new Float64Array(n);
    this.bank = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      const dx = this.x[b] - this.x[a];
      const dz = this.z[b] - this.z[a];
      const len = Math.hypot(dx, dz) || 1;
      this.dirX[i] = dx / len;
      this.dirZ[i] = dz / len;
      this.width[i] = interpolatePairs(def.width, i / Math.max(1, n - 1));
    }
    // Curvatura: cambio de rumbo en ±1 m.
    const k = 4;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - k);
      const b = Math.min(n - 1, i + k);
      if (b === a) continue;
      const ya = Math.atan2(this.dirX[a], this.dirZ[a]);
      const yb = Math.atan2(this.dirX[b], this.dirZ[b]);
      this.curv[i] = wrapAngle(yb - ya) / ((b - a) * SAMPLE_STEP);
    }

    for (let i = 0; i < n; i++) {
      const key = this.key(Math.floor(this.x[i] / HASH_CELL), Math.floor(this.z[i] / HASH_CELL));
      const list = this.hash.get(key);
      if (list) list.push(i);
      else this.hash.set(key, [i]);
    }
  }

  private key(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  tToS(t: number): number {
    return t * this.length;
  }

  sToT(s: number): number {
    return s / this.length;
  }

  /** Índice de muestra más cercano a s. */
  indexAt(s: number): number {
    return clamp(Math.round(s / SAMPLE_STEP), 0, this.count - 1);
  }

  /** Valor de una de las tablas de muestras en s, interpolado. */
  sample(arr: Float64Array, s: number): number {
    const f = clamp(s / SAMPLE_STEP, 0, this.count - 1);
    const i = Math.min(this.count - 2, Math.floor(f));
    const u = f - i;
    return arr[i] + (arr[i + 1] - arr[i]) * u;
  }

  /** Altura del camino en (s, d): perfil del eje más el peralte. Fuera del ancho, la del borde. */
  surfaceHeight(s: number, d: number): number {
    const half = this.sample(this.width, s) / 2;
    return this.sample(this.h, s) + Math.tan(this.sample(this.bank, s)) * clamp(d, -half, half);
  }

  /** Punto del eje en s y su rumbo (yaw = 0 mira a +Z). */
  pose(s: number): { x: number; y: number; z: number; yaw: number } {
    const i = this.indexAt(s);
    return {
      x: this.sample(this.x, s),
      y: this.sample(this.h, s),
      z: this.sample(this.z, s),
      yaw: Math.atan2(this.dirX[i], this.dirZ[i]),
    };
  }

  /**
   * Proyecta (x, z) sobre el eje del camino. null si el eje está a más de `maxDist` m.
   * Usa una rejilla hash de las muestras, así que es rápido.
   */
  project(x: number, z: number, maxDist = 30): Projection | null {
    const cx = Math.floor(x / HASH_CELL);
    const cz = Math.floor(z / HASH_CELL);
    const r = Math.ceil(maxDist / HASH_CELL);
    let best = -1;
    let bestD2 = maxDist * maxDist;
    for (let i = cx - r; i <= cx + r; i++) {
      for (let j = cz - r; j <= cz + r; j++) {
        const list = this.hash.get(this.key(i, j));
        if (!list) continue;
        for (const k of list) {
          const d2 = (this.x[k] - x) ** 2 + (this.z[k] - z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = k;
          }
        }
      }
    }
    if (best < 0) return null;

    // Afinar sobre los dos segmentos vecinos.
    let s = best * SAMPLE_STEP;
    let px = this.x[best];
    let pz = this.z[best];
    for (const a of [best - 1, best]) {
      const b = a + 1;
      if (a < 0 || b >= this.count) continue;
      const ex = this.x[b] - this.x[a];
      const ez = this.z[b] - this.z[a];
      const len2 = ex * ex + ez * ez;
      if (len2 < 1e-12) continue;
      const u = clamp(((x - this.x[a]) * ex + (z - this.z[a]) * ez) / len2, 0, 1);
      const qx = this.x[a] + ex * u;
      const qz = this.z[a] + ez * u;
      const d2 = (qx - x) ** 2 + (qz - z) ** 2;
      if (d2 <= bestD2) {
        bestD2 = d2;
        s = (a + u) * SAMPLE_STEP;
        px = qx;
        pz = qz;
      }
    }
    const i = this.indexAt(s);
    // Derecha de la dirección (dx, dz) = (-dz, dx): con yaw = 0 (mirando a +Z) es -X.
    const d = (x - px) * -this.dirZ[i] + (z - pz) * this.dirX[i];
    return { s, d, dist: Math.sqrt(bestD2) };
  }
}

/** Suma los rollers al perfil. */
function addRoller(trail: Trail, o: RollerDef, s0: number): number {
  const L = o.length ?? 16;
  const count = o.count ?? 1;
  const s1 = s0 + L * count;
  const i0 = Math.max(0, Math.floor(s0 / SAMPLE_STEP));
  const i1 = Math.min(trail.count - 1, Math.ceil(s1 / SAMPLE_STEP));
  for (let i = i0; i <= i1; i++) {
    const u = i * SAMPLE_STEP - s0;
    if (u <= 0 || u >= L * count) continue;
    const local = u % L;
    trail.h[i] += o.height * 0.5 * (1 - Math.cos((2 * Math.PI * local) / L));
  }
  return s1;
}

/** Peralte de la berma, con el lado alto en el exterior de la curva. */
function addBerm(trail: Trail, o: BermDef, s0: number): number {
  const s1 = s0 + o.length;
  const i0 = Math.max(0, Math.floor(s0 / SAMPLE_STEP));
  const i1 = Math.min(trail.count - 1, Math.ceil(s1 / SAMPLE_STEP));
  let turn = 0;
  for (let i = i0; i <= i1; i++) turn += trail.curv[i];
  // Curva a la izquierda (turn > 0): el exterior es la derecha, que sube (peralte positivo).
  const side = turn >= 0 ? 1 : -1;
  const ramp = 0.2 * o.length;
  const angle = (o.angle * Math.PI) / 180;
  for (let i = i0; i <= i1; i++) {
    const s = i * SAMPLE_STEP;
    const w = smoothstep(s0, s0 + ramp, s) * (1 - smoothstep(s1 - ramp, s1, s));
    trail.bank[i] += side * angle * w;
  }
  return s1;
}

/**
 * Bermas de las curvas del `path`, como obstáculos normales. El s del plan se pasa a t con la
 * longitud real de la spline (casi igual). Su índice va después de los de `obstacles`.
 */
export function pathBerms(trail: Trail): BermDef[] {
  if (!trail.plan) return [];
  const k = trail.length / trail.plan.length;
  return trail.plan.berms.map((b) => {
    const s0 = Math.max(0, b.s * k);
    const s1 = Math.min(trail.length, (b.s + b.length) * k);
    return { type: 'berm', t: trail.sToT(s0), length: s1 - s0, angle: b.angle };
  });
}

/** Construye el camino completo desde el JSON. Los saltos se calculan con los parámetros de física. */
export function buildTrail(def: TrailDef, p: BikeParams = defaultParams): Trail {
  const trail = new Trail(def);
  const all: ObstacleDef[] = [...def.obstacles, ...pathBerms(trail)];
  const order = all.map((o, index) => ({ o, index })).sort((a, b) => a.o.t - b.o.t);
  for (const { o, index } of order) {
    const s0 = trail.tToS(o.t);
    let s1: number;
    let table: TableInfo | undefined;
    switch (o.type) {
      case 'table':
      case 'double':
        table = buildTable(trail.h, trail.indexAt(s0), SAMPLE_STEP, o, p);
        s1 = table.landingEnd;
        break;
      case 'roller':
        s1 = addRoller(trail, o, s0);
        break;
      case 'berm':
        s1 = addBerm(trail, o, s0);
        break;
      default:
        throw new Error(`Tipo de obstáculo desconocido: ${(o as { type: string }).type}`);
    }
    trail.obstacles.push({ def: o, index, s0, s1, table });
  }
  return trail;
}
