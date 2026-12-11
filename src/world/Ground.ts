/**
 * El suelo es una función de altura y es la única fuente de verdad para la física:
 * no hay raycast ni colisión de malla. En el H3 la dará una rejilla fina generada desde
 * el JSON del trail; hasta entonces sirve cualquier función height(x, z).
 */
export interface HeightField {
  height(x: number, z: number): number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Normal del suelo en (x, z), por diferencias centrales. */
export function groundNormal(field: HeightField, x: number, z: number, e = 0.25): Vec3 {
  const hx = (field.height(x + e, z) - field.height(x - e, z)) / (2 * e);
  const hz = (field.height(x, z + e) - field.height(x, z - e)) / (2 * e);
  const len = Math.hypot(hx, 1, hz);
  return { x: -hx / len, y: 1 / len, z: -hz / len };
}

export interface ProfileSample {
  height: number;
  /** dh/ds a lo largo de la dirección: positiva cuesta arriba. */
  slope: number;
  /** Curvatura con signo (1/m): positiva en una cresta, negativa en un valle. */
  curvature: number;
}

/**
 * Perfil del suelo a lo largo de la dirección horizontal unitaria (dx, dz):
 * pendiente y curvatura de la curva que recorre la bici.
 */
export function profileAlong(
  field: HeightField,
  x: number,
  z: number,
  dx: number,
  dz: number,
  e = 0.25,
): ProfileSample {
  const h0 = field.height(x, z);
  const hf = field.height(x + dx * e, z + dz * e);
  const hb = field.height(x - dx * e, z - dz * e);
  const slope = (hf - hb) / (2 * e);
  const second = (hf - 2 * h0 + hb) / (e * e);
  const curvature = -second / Math.pow(1 + slope * slope, 1.5);
  return { height: h0, slope, curvature };
}
