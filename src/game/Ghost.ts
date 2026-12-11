/**
 * Fantasma: grabación de la run (posición y rotación de la bici a 20 Hz), reproducción con
 * interpolación y formato compacto para guardarlo. Lógica pura, sin Three.js.
 *
 * Se graba la pose, no las teclas: al reproducirlo no hace falta que la física sea determinista.
 * Las muestras van a tiempos fijos (0, 0,05, 0,10 s… del cronómetro). Cada reaparición tras una
 * caída marca su muestra como teletransporte: entre la muestra anterior y esa no se interpola, el
 * fantasma salta.
 */
import type { Vec3 } from '../world/Ground';

/** s entre muestras (20 Hz). */
export const GHOST_INTERVAL = 0.05;

/** Posición (m) y rotación (cuaternión) de la bici. */
export interface GhostPose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** Lo que devuelve la reproducción: la pose y los s desde el último teletransporte (para el parpadeo). */
export interface GhostFrame extends GhostPose {
  sinceTeleport: number;
}

/** Valores por muestra en memoria: x, y, z, qx, qy, qz, qw. */
const STRIDE = 7;

export function emptyPose(): GhostPose {
  return { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
}

/**
 * Rotación del modelo de la bici a partir de su "adelante" y su "arriba", igual que BikeModel:
 * el +Z local mira hacia `forward` y el +Y local hacia `up` (hecho perpendicular a `forward`).
 */
export function poseFromBike(pos: Vec3, forward: Vec3, up: Vec3, out: GhostPose = emptyPose()): GhostPose {
  let fl = Math.hypot(forward.x, forward.y, forward.z) || 1;
  const fx = forward.x / fl;
  const fy = forward.y / fl;
  const fz = forward.z / fl;
  const d = up.x * fx + up.y * fy + up.z * fz;
  let ux = up.x - fx * d;
  let uy = up.y - fy * d;
  let uz = up.z - fz * d;
  fl = Math.hypot(ux, uy, uz) || 1;
  ux /= fl;
  uy /= fl;
  uz /= fl;
  // derecha = arriba × adelante
  const rx = uy * fz - uz * fy;
  const ry = uz * fx - ux * fz;
  const rz = ux * fy - uy * fx;
  // Matriz de columnas (r, u, f) → cuaternión (mismo algoritmo que three.js).
  const m11 = rx, m12 = ux, m13 = fx;
  const m21 = ry, m22 = uy, m23 = fy;
  const m31 = rz, m32 = uz, m33 = fz;
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    out.qw = 0.25 / s;
    out.qx = (m32 - m23) * s;
    out.qy = (m13 - m31) * s;
    out.qz = (m21 - m12) * s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    out.qw = (m32 - m23) / s;
    out.qx = 0.25 * s;
    out.qy = (m12 + m21) / s;
    out.qz = (m13 + m31) / s;
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    out.qw = (m13 - m31) / s;
    out.qx = (m12 + m21) / s;
    out.qy = 0.25 * s;
    out.qz = (m23 + m32) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    out.qw = (m21 - m12) / s;
    out.qx = (m13 + m31) / s;
    out.qy = (m23 + m32) / s;
    out.qz = 0.25 * s;
  }
  out.x = pos.x;
  out.y = pos.y;
  out.z = pos.z;
  return out;
}

/** Interpolación esférica de cuaterniones (por el camino corto), normalizada. */
export function slerp(
  ax: number, ay: number, az: number, aw: number,
  bx: number, by: number, bz: number, bw: number,
  t: number,
  out: GhostPose,
): void {
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let ka: number;
  let kb: number;
  if (cos > 0.9995) {
    // Casi iguales: lineal (y se normaliza abajo).
    ka = 1 - t;
    kb = t;
  } else {
    const angle = Math.acos(cos);
    const sin = Math.sin(angle);
    ka = Math.sin((1 - t) * angle) / sin;
    kb = Math.sin(t * angle) / sin;
  }
  const x = ax * ka + bx * kb;
  const y = ay * ka + by * kb;
  const z = az * ka + bz * kb;
  const w = aw * ka + bw * kb;
  const len = Math.hypot(x, y, z, w) || 1;
  out.qx = x / len;
  out.qy = y / len;
  out.qz = z / len;
  out.qw = w / len;
}

/** Una run grabada, lista para reproducir. */
export class Ghost {
  constructor(
    /** x, y, z, qx, qy, qz, qw por muestra; la muestra i está en el tiempo i · interval. */
    readonly data: Float64Array,
    /** Índices de las muestras que son teletransporte (en orden). */
    readonly teleports: number[],
    /** s del cronómetro al cruzar la meta. */
    readonly duration: number,
    readonly interval = GHOST_INTERVAL,
  ) {}

  get count(): number {
    return this.data.length / STRIDE;
  }

  /** Pose en el tiempo `t` del cronómetro (antes de 0, la primera; después del final, la última). */
  frameAt(t: number, out: GhostFrame = { ...emptyPose(), sinceTeleport: Infinity }): GhostFrame {
    const n = this.count;
    if (n === 0) return out;
    const u = Math.max(0, t) / this.interval;
    let i = Math.floor(u);
    let f = u - i;
    if (i >= n - 1) {
      i = n - 1;
      f = 0;
    }
    const d = this.data;
    const a = i * STRIDE;
    // Hacia una muestra marcada como teletransporte no se interpola: se espera en la anterior y se salta.
    if (f > 0 && this.isTeleport(i + 1)) f = 0;
    if (f === 0) {
      out.x = d[a];
      out.y = d[a + 1];
      out.z = d[a + 2];
      out.qx = d[a + 3];
      out.qy = d[a + 4];
      out.qz = d[a + 5];
      out.qw = d[a + 6];
    } else {
      const b = a + STRIDE;
      out.x = d[a] + (d[b] - d[a]) * f;
      out.y = d[a + 1] + (d[b + 1] - d[a + 1]) * f;
      out.z = d[a + 2] + (d[b + 2] - d[a + 2]) * f;
      slerp(d[a + 3], d[a + 4], d[a + 5], d[a + 6], d[b + 3], d[b + 4], d[b + 5], d[b + 6], f, out);
    }
    out.sinceTeleport = this.sinceTeleport(Math.max(0, t));
    return out;
  }

  isTeleport(i: number): boolean {
    return this.lastTeleportAtOrBefore(i) === i;
  }

  /** s desde el último teletransporte que el fantasma ya ha hecho en `t` (Infinity si ninguno). */
  sinceTeleport(t: number): number {
    const i = Math.floor(t / this.interval + 1e-9);
    const k = this.lastTeleportAtOrBefore(i);
    return k < 0 ? Infinity : t - k * this.interval;
  }

  /** El índice de teletransporte más alto que no pasa de i, o -1 (búsqueda binaria). */
  private lastTeleportAtOrBefore(i: number): number {
    const tp = this.teleports;
    let lo = 0;
    let hi = tp.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tp[mid] <= i) {
        best = tp[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return best;
  }
}

/**
 * Graba una run. start() al salir de la línea, push() en cada paso de física con el tiempo del
 * cronómetro, teleport() al reaparecer y finish() en la meta. Fuera de una grabación (modo
 * práctica, en la salida) push() no hace nada.
 */
export class GhostRecorder {
  private data: number[] = [];
  private teleports: number[] = [];
  private lastT = 0;
  private readonly last = emptyPose();
  private readonly tmp = emptyPose();
  private pendingTeleport = false;
  private recording = false;

  constructor(readonly interval = GHOST_INTERVAL) {}

  get active(): boolean {
    return this.recording;
  }

  /** Muestras grabadas hasta ahora. */
  get count(): number {
    return this.data.length / STRIDE;
  }

  /** Empieza una grabación nueva (la anterior, si había, se tira) con la pose de salida en t = 0. */
  start(pose: GhostPose): void {
    this.data = [];
    this.teleports = [];
    this.pendingTeleport = false;
    this.recording = true;
    this.lastT = 0;
    Object.assign(this.last, pose);
    this.emit(pose, false);
  }

  /** Deja de grabar sin guardar nada (modo práctica). */
  cancel(): void {
    this.recording = false;
    this.data = [];
    this.teleports = [];
  }

  /** La próxima pose es una reaparición: el fantasma saltará ahí sin interpolar. */
  teleport(): void {
    if (this.recording) this.pendingTeleport = true;
  }

  /**
   * Pose de la bici en el tiempo `t` del cronómetro. Se guardan las muestras de la rejilla de
   * 20 Hz que caen entre la pose anterior y esta, interpoladas entre las dos.
   */
  push(t: number, pose: GhostPose): void {
    if (!this.recording || t < this.lastT) return;
    if (this.pendingTeleport) {
      // Lo que haya entre la caída y la reaparición no se interpola: desde aquí, la pose nueva.
      Object.assign(this.last, pose);
    }
    const span = t - this.lastT;
    for (let k = this.count; k * this.interval <= t + 1e-9; k++) {
      const f = span > 1e-12 ? Math.min(1, Math.max(0, (k * this.interval - this.lastT) / span)) : 1;
      const p = this.tmp;
      p.x = this.last.x + (pose.x - this.last.x) * f;
      p.y = this.last.y + (pose.y - this.last.y) * f;
      p.z = this.last.z + (pose.z - this.last.z) * f;
      slerp(this.last.qx, this.last.qy, this.last.qz, this.last.qw, pose.qx, pose.qy, pose.qz, pose.qw, f, p);
      this.emit(p, this.pendingTeleport);
      this.pendingTeleport = false;
    }
    this.lastT = t;
    Object.assign(this.last, pose);
  }

  /** Meta en el tiempo `time`: se para la grabación y devuelve el fantasma. */
  finish(time: number, pose: GhostPose): Ghost | null {
    if (!this.recording) return null;
    this.push(time, pose);
    this.recording = false;
    return new Ghost(Float64Array.from(this.data), [...this.teleports], time, this.interval);
  }

  private emit(p: GhostPose, teleport: boolean): void {
    if (teleport) this.teleports.push(this.count);
    this.data.push(p.x, p.y, p.z, p.qx, p.qy, p.qz, p.qw);
  }
}

// ---------------------------------------------------------------------------------------------
// Formato guardado: posiciones en cm como diferencias Int16 entre muestras (con anclas absolutas
// en la primera muestra, en cada teletransporte y si una diferencia no cabe) y el cuaternión en
// Int16 (× 32767). 14 bytes por muestra en base64: una run de 110 s son unos 41 000 caracteres.
// ---------------------------------------------------------------------------------------------

export const GHOST_FORMAT = 1;

export interface SerializedGhost {
  v: number;
  /** s entre muestras. */
  dt: number;
  /** Número de muestras. */
  n: number;
  /** s de la run. */
  duration: number;
  /** Teletransportes: índices de muestra. */
  tp: number[];
  /** Anclas: [índice, x, y, z] en cm. */
  anchors: [number, number, number, number][];
  /** Int16 little-endian en base64: dx, dy, dz (cm) y qx, qy, qz, qw (× 32767) por muestra. */
  data: string;
}

const Q = 32767;
const VALUES = 7;

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const clampQ = (v: number) => Math.max(-Q, Math.min(Q, Math.round(v * Q)));

export function serializeGhost(g: Ghost): SerializedGhost {
  const n = g.count;
  const buf = new DataView(new ArrayBuffer(n * VALUES * 2));
  const anchors: [number, number, number, number][] = [];
  const tp = new Set(g.teleports);
  let px = 0, py = 0, pz = 0;
  for (let i = 0; i < n; i++) {
    const a = i * STRIDE;
    const cx = Math.round(g.data[a] * 100);
    const cy = Math.round(g.data[a + 1] * 100);
    const cz = Math.round(g.data[a + 2] * 100);
    let dx = cx - px, dy = cy - py, dz = cz - pz;
    const fits = Math.abs(dx) <= Q && Math.abs(dy) <= Q && Math.abs(dz) <= Q;
    if (i === 0 || tp.has(i) || !fits) {
      anchors.push([i, cx, cy, cz]);
      dx = dy = dz = 0;
    }
    px = cx;
    py = cy;
    pz = cz;
    const o = i * VALUES * 2;
    buf.setInt16(o, dx, true);
    buf.setInt16(o + 2, dy, true);
    buf.setInt16(o + 4, dz, true);
    for (let k = 0; k < 4; k++) buf.setInt16(o + 6 + k * 2, clampQ(g.data[a + 3 + k]), true);
  }
  return {
    v: GHOST_FORMAT,
    dt: g.interval,
    n,
    duration: Math.round(g.duration * 1000) / 1000,
    tp: [...g.teleports],
    anchors,
    data: toBase64(new Uint8Array(buf.buffer)),
  };
}

/** Lee un fantasma guardado. Lanza un error si el formato no es el esperado. */
export function deserializeGhost(s: SerializedGhost): Ghost {
  const bad = (why: string) => new Error(`Fantasma no válido: ${why}`);
  if (!s || typeof s !== 'object') throw bad('no es un objeto');
  if (s.v !== GHOST_FORMAT) throw bad(`versión ${s.v}`);
  if (!(s.dt > 0) || !Number.isInteger(s.n) || s.n < 1 || !(s.duration >= 0)) throw bad('cabecera');
  if (!Array.isArray(s.tp) || !Array.isArray(s.anchors) || typeof s.data !== 'string') throw bad('campos');
  const bytes = fromBase64(s.data);
  if (bytes.length !== s.n * VALUES * 2) throw bad('tamaño');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const anchors = new Map<number, [number, number, number, number]>();
  for (const a of s.anchors) anchors.set(a[0], a);
  if (!anchors.has(0)) throw bad('sin ancla inicial');
  const data = new Float64Array(s.n * STRIDE);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < s.n; i++) {
    const o = i * VALUES * 2;
    const anchor = anchors.get(i);
    if (anchor) {
      [, cx, cy, cz] = anchor;
    } else {
      cx += view.getInt16(o, true);
      cy += view.getInt16(o + 2, true);
      cz += view.getInt16(o + 4, true);
    }
    const a = i * STRIDE;
    data[a] = cx / 100;
    data[a + 1] = cy / 100;
    data[a + 2] = cz / 100;
    let qx = view.getInt16(o + 6, true) / Q;
    let qy = view.getInt16(o + 8, true) / Q;
    let qz = view.getInt16(o + 10, true) / Q;
    let qw = view.getInt16(o + 12, true) / Q;
    const len = Math.hypot(qx, qy, qz, qw) || 1;
    qx /= len;
    qy /= len;
    qz /= len;
    qw /= len;
    data[a + 3] = qx;
    data[a + 4] = qy;
    data[a + 5] = qz;
    data[a + 6] = qw;
  }
  const tp = s.tp.filter((i) => Number.isInteger(i) && i > 0 && i < s.n).sort((a, b) => a - b);
  return new Ghost(data, tp, s.duration, s.dt);
}
