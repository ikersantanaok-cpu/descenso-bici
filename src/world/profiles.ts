/**
 * Piezas de perfil 1D: altura en función de la distancia s a lo largo del camino.
 * Se suman sobre una pendiente base. En el H3 el TrailBuilder las usará a lo largo de t.
 */
export type Profile = (s: number) => number;

const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);

export function smoothstep(a: number, b: number, s: number): number {
  const u = clamp01((s - a) / (b - a));
  return u * u * (3 - 2 * u);
}

export function sum(...profiles: Profile[]): Profile {
  return (s) => profiles.reduce((h, p) => h + p(s), 0);
}

/** Pendiente constante hacia abajo: grade = 0,12 es un 12 %. */
export function grade(g: number): Profile {
  return (s) => -g * s;
}

/**
 * Cambio de pendiente a partir de `from`, repartido de forma suave en `blend` metros.
 * delta > 0 suaviza la bajada (forma un valle); delta < 0 la hace más fuerte (forma una cresta,
 * así que necesita un `blend` largo para no lanzar la bici: curvatura máxima ≈ 1,5·|delta|/blend).
 */
export function gradeChange(from: number, delta: number, blend = 10): Profile {
  return (s) => {
    if (s <= from) return 0;
    const u = (s - from) / blend;
    if (u >= 1) return delta * (blend * 0.5 + (s - from - blend));
    // integral de smoothstep: la pendiente pasa de 0 a delta sin esquinas
    return delta * blend * (u * u * u - 0.5 * u * u * u * u);
  };
}

/** Loma de coseno: altura `height`, longitud `length`, empieza en `start`. */
export function hill(start: number, length: number, height: number): Profile {
  return (s) => {
    if (s <= start || s >= start + length) return 0;
    return height * 0.5 * (1 - Math.cos((2 * Math.PI * (s - start)) / length));
  };
}

/** Varios rollers seguidos. */
export function rollers(start: number, count: number, length: number, height: number): Profile {
  const parts: Profile[] = [];
  for (let i = 0; i < count; i++) parts.push(hill(start + i * length, length, height));
  return sum(...parts);
}

export interface TableShape {
  /** m de la subida (labio). */
  rise: number;
  /** m de altura de la meseta. */
  height: number;
  /** m de meseta. */
  top: number;
  /** m de la bajada de aterrizaje. */
  landing: number;
}

/** Table: subida suave, meseta y bajada de aterrizaje. */
export function table(start: number, t: TableShape): Profile {
  const a = start;
  const b = a + t.rise;
  const c = b + t.top;
  const d = c + t.landing;
  return (s) => t.height * (smoothstep(a, b, s) - smoothstep(c, d, s));
}
