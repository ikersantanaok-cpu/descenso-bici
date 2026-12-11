/** Ruido de valor determinista (sin Three.js), para el color y el relieve del terreno. */

/** Número pseudoaleatorio de 0 a 1 fijo para cada punto de la rejilla entera (ix, iz). */
export function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Ruido de valor suave de 0 a 1, con celdas de 1 unidad. */
export function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** Tres octavas de ruido de valor, de 0 a 1. */
export function fbm(x: number, z: number, seed: number): number {
  return (valueNoise(x, z, seed) * 4 + valueNoise(x * 2.03, z * 2.03, seed + 7) * 2 + valueNoise(x * 4.1, z * 4.1, seed + 13)) / 7;
}
