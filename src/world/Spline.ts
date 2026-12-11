/**
 * Spline Catmull-Rom centrípeta (alfa = 0,5) que pasa por los puntos de control.
 * La centrípeta no hace bucles ni pasadas raras cuando los puntos están a distancias distintas.
 * Sin Three.js: se prueba con Vitest.
 */
export type Point3 = [number, number, number];

const ALPHA = 0.5;

function dist(a: Point3, b: Point3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function lerp(a: Point3, b: Point3, ta: number, tb: number, t: number): Point3 {
  const d = tb - ta;
  if (Math.abs(d) < 1e-9) return [...a];
  const u = (t - ta) / d;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/** Punto del tramo P1→P2 con t de 0 a 1 (fórmula de Barry-Goldman). */
function segmentPoint(p0: Point3, p1: Point3, p2: Point3, p3: Point3, u: number): Point3 {
  const t0 = 0;
  const t1 = t0 + Math.max(1e-6, Math.pow(dist(p0, p1), ALPHA));
  const t2 = t1 + Math.max(1e-6, Math.pow(dist(p1, p2), ALPHA));
  const t3 = t2 + Math.max(1e-6, Math.pow(dist(p2, p3), ALPHA));
  const t = t1 + (t2 - t1) * u;
  const a1 = lerp(p0, p1, t0, t1, t);
  const a2 = lerp(p1, p2, t1, t2, t);
  const a3 = lerp(p2, p3, t2, t3, t);
  const b1 = lerp(a1, a2, t0, t2, t);
  const b2 = lerp(a2, a3, t1, t3, t);
  return lerp(b1, b2, t1, t2, t);
}

export interface Polyline {
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  /** Distancia horizontal acumulada (m) desde el primer punto. */
  s: Float64Array;
}

/**
 * Recorre la spline en pasos pequeños (unos `resolution` m) y devuelve una polilínea densa
 * con la distancia horizontal acumulada. Los extremos se prolongan en línea recta.
 */
export function catmullRom(points: Point3[], resolution = 0.05): Polyline {
  if (points.length < 2) throw new Error('La spline necesita al menos 2 puntos de control');
  const n = points.length;
  const ext = (a: Point3, b: Point3): Point3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];
  const P = [ext(points[0], points[1]), ...points, ext(points[n - 1], points[n - 2])];

  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (let i = 1; i < P.length - 2; i++) {
    const steps = Math.max(4, Math.ceil(dist(P[i], P[i + 1]) / resolution));
    for (let k = 0; k < steps; k++) {
      const p = segmentPoint(P[i - 1], P[i], P[i + 1], P[i + 2], k / steps);
      xs.push(p[0]);
      ys.push(p[1]);
      zs.push(p[2]);
    }
  }
  const last = points[n - 1];
  xs.push(last[0]);
  ys.push(last[1]);
  zs.push(last[2]);

  const s = new Float64Array(xs.length);
  for (let i = 1; i < xs.length; i++) s[i] = s[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  return { x: Float64Array.from(xs), y: Float64Array.from(ys), z: Float64Array.from(zs), s };
}

/** Remuestrea la polilínea cada `step` m de distancia horizontal (interpolación lineal). */
export function resample(line: Polyline, step: number): { x: Float64Array; y: Float64Array; z: Float64Array } {
  const total = line.s[line.s.length - 1];
  const count = Math.floor(total / step) + 1;
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const z = new Float64Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (j < line.s.length - 2 && line.s[j + 1] < target) j++;
    const span = line.s[j + 1] - line.s[j];
    const u = span > 1e-9 ? Math.min(1, Math.max(0, (target - line.s[j]) / span)) : 0;
    x[i] = line.x[j] + (line.x[j + 1] - line.x[j]) * u;
    y[i] = line.y[j] + (line.y[j + 1] - line.y[j]) * u;
    z[i] = line.z[j] + (line.z[j + 1] - line.z[j]) * u;
  }
  return { x, y, z };
}
