import type { Point3 } from './Spline';

/**
 * Camino descrito por tramos, en el JSON del trail: rectas y curvas con radio, cada una con su
 * pendiente y, las curvas, con su peralte. Se convierte en puntos de control para la spline y en
 * bermas colocadas justo sobre cada curva. Así los radios quedan escritos tal cual y se puede
 * aplicar la regla de las bermas: sale "casi sola" cuando radio ≈ v² / (g · tan(peralte)).
 * Sin Three.js: se prueba con Vitest.
 *
 * - Una curva entra y sale con una transición de curvatura (clotoide) de `ease` m, así que no hay
 *   cambio brusco de giro ni escalón en el peralte. El radio indicado es el mínimo, en el centro.
 * - El cambio de pendiente entre tramos se reparte en los primeros `gradeEase` m del tramo, para que
 *   pasar a una bajada más fuerte no forme una cresta que lance la bici.
 */
export interface PathSegment {
  /** m horizontales de una recta. En una curva, sale de turn y radius. */
  len?: number;
  /** Grados que gira la curva: + a la izquierda, - a la derecha. */
  turn?: number;
  /** m de radio de la curva (el mínimo, en su centro). */
  radius?: number;
  /** Bajada por metro horizontal: 0,08 es un 8 % de bajada. */
  grade: number;
  /** Grados de peralte de la berma sobre esta curva (sin berma si no se pone). */
  berm?: number;
}

export interface PathDef {
  /** Punto de salida [x, y, z]. */
  start: Point3;
  /** Rumbo inicial en grados (0 mira a +Z, + gira a la izquierda). */
  heading: number;
  segments: PathSegment[];
}

export interface PathBerm {
  /** m (a lo largo del camino) donde empieza la berma y su largo. */
  s: number;
  length: number;
  angle: number;
}

export interface PathPlan {
  points: Point3[];
  /** Longitud horizontal total (m). */
  length: number;
  /** Dónde empieza cada tramo (m) y dónde acaba el último. */
  segmentStart: number[];
  berms: PathBerm[];
}

/** m máximos de transición de curvatura a la entrada y a la salida de cada curva. */
export const CURVE_EASE = 10;
/** m en los que se reparte el cambio de pendiente al empezar un tramo. */
export const GRADE_EASE = 15;
const DS = 0.25;
const POINT_EVERY = 4;
const DEG = Math.PI / 180;

/** Largo de un tramo y transición de su curva. */
export function segmentShape(seg: PathSegment): { length: number; ease: number; k: number } {
  if (seg.turn === undefined || seg.turn === 0) {
    if (!(seg.len && seg.len > 0)) throw new Error('Una recta necesita "len" > 0');
    return { length: seg.len, ease: 0, k: 0 };
  }
  if (!(seg.radius && seg.radius > 0)) throw new Error('Una curva necesita "radius" > 0');
  const arc = Math.abs(seg.turn) * DEG * seg.radius;
  const ease = Math.min(CURVE_EASE, 0.4 * arc);
  // Con la curvatura en rampa durante `ease` a cada lado, el giro total es k·(L - ease).
  return { length: arc + ease, ease, k: Math.sign(seg.turn) / seg.radius };
}

/**
 * Integra los tramos: rumbo por curvatura y altura por pendiente, cada 0,25 m, y devuelve un punto
 * de control cada 4 m (y en cada cambio de tramo).
 */
export function planPath(path: PathDef): PathPlan {
  if (path.segments.length === 0) throw new Error('El camino necesita al menos un tramo');
  let [x, y, z] = path.start;
  let yaw = path.heading * DEG;
  let s = 0;
  let prevGrade = path.segments[0].grade;
  const points: Point3[] = [[x, y, z]];
  const segmentStart: number[] = [];
  const berms: PathBerm[] = [];
  let sinceLast = 0;

  for (const seg of path.segments) {
    const { length, ease, k } = segmentShape(seg);
    segmentStart.push(s);
    const gEase = Math.min(GRADE_EASE, length / 2);
    const g0 = prevGrade;
    const steps = Math.max(1, Math.round(length / DS));
    const ds = length / steps;
    for (let i = 0; i < steps; i++) {
      const u = (i + 0.5) * ds;
      const kk = ease > 0 ? k * Math.min(1, u / ease, (length - u) / ease) : k;
      const gg = u < gEase ? g0 + (seg.grade - g0) * (u / gEase) : seg.grade;
      // Punto medio: rumbo a mitad del paso.
      const mid = yaw + (kk * ds) / 2;
      x += Math.sin(mid) * ds;
      z += Math.cos(mid) * ds;
      y -= gg * ds;
      yaw += kk * ds;
      sinceLast += ds;
      if (sinceLast >= POINT_EVERY - 1e-9) {
        points.push([x, y, z]);
        sinceLast = 0;
      }
    }
    if (sinceLast > 0.5) {
      points.push([x, y, z]);
      sinceLast = 0;
    } else if (sinceLast > 0) {
      points[points.length - 1] = [x, y, z];
      sinceLast = 0;
    }
    if (seg.berm && k !== 0) {
      // La berma cubre la curva y se alarga un poco antes y después, para que el peralte (que
      // entra y sale en el 20 % de cada extremo) esté entero cuando la curva ya gira del todo.
      const pad = Math.max(0, (0.2 * length - ease / 2) / 0.6);
      const start = Math.max(0, s - pad);
      berms.push({ s: start, length: s + length + pad - start, angle: seg.berm });
    }
    prevGrade = seg.grade;
    s += length;
  }
  segmentStart.push(s);
  return { points, length: s, segmentStart, berms };
}
