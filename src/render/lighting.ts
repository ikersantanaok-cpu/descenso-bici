/**
 * Cálculos de luz sin Three.js (se prueban con Vitest).
 * Convención de ejes del juego: Y arriba; azimut 0 = +Z, 90 = +X.
 */
export interface V3 {
  x: number;
  y: number;
  z: number;
}

const DEG = Math.PI / 180;

/** Vector unitario hacia el sol (del suelo al sol). */
export function sunDirection(elevationDeg: number, azimuthDeg: number): V3 {
  const e = elevationDeg * DEG;
  const a = azimuthDeg * DEG;
  return { x: Math.cos(e) * Math.sin(a), y: Math.sin(e), z: Math.cos(e) * Math.cos(a) };
}

/**
 * Mueve el centro de la caja de sombras a la rejilla de texels del mapa de sombras, medida en el
 * plano perpendicular al sol. Así, al avanzar la bici, las sombras no tiemblan (no hay "shimmering").
 */
export function snapToShadowTexel(focus: V3, sunDir: V3, texel: number): V3 {
  // Base del plano de la luz: right ⟂ sol y horizontal, up = sol × right.
  let rx = sunDir.z;
  let rz = -sunDir.x;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-6) {
    rx = 1;
    rz = 0;
  } else {
    rx /= rl;
    rz /= rl;
  }
  const ux = sunDir.y * rz;
  const uy = sunDir.z * rx - sunDir.x * rz;
  const uz = -sunDir.y * rx;
  const a = focus.x * rx + focus.z * rz;
  const b = focus.x * ux + focus.y * uy + focus.z * uz;
  const da = Math.round(a / texel) * texel - a;
  const db = Math.round(b / texel) * texel - b;
  return { x: focus.x + rx * da + ux * db, y: focus.y + uy * db, z: focus.z + rz * da + uz * db };
}
