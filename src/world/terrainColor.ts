import type { terrainColorParams } from '../game/params';
import { smoothstep } from './profiles';

/**
 * Color del terreno, cara a cara, sin texturas: hierba con manchas claras y oscuras, hierba seca,
 * parches de tierra oscura y de piedra, y las caras empinadas en piedra o tierra desnuda.
 * Devuelve sRGB de 0 a 1 (quien lo usa lo pasa al espacio de color de Three). Sin Three.js.
 */
export type TerrainColorParams = typeof terrainColorParams;

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface TerrainSample {
  x: number;
  z: number;
  /** Componente vertical de la normal de la cara (1 = llano). */
  ny: number;
  /** 1 = en el camino, 0 = fuera, intermedio en el borde. */
  path: number;
  /** El camino aquí es un obstáculo de tierra compactada (salto, roller). */
  packed: boolean;
}

const hex = (h: number): RGB => ({ r: ((h >> 16) & 255) / 255, g: ((h >> 8) & 255) / 255, b: (h & 255) / 255 });
export const PALETTE = {
  dirt: hex(0x8b6a45),
  packed: hex(0xa7825a),
  grass: hex(0x6a9440),
  darkGrass: hex(0x4f7a35),
  dryGrass: hex(0x9d9a4e),
  darkDirt: hex(0x5f4830),
  stone: hex(0x8d877c),
};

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

function mix(out: RGB, c: RGB, t: number): void {
  if (t <= 0) return;
  out.r += (c.r - out.r) * t;
  out.g += (c.g - out.g) * t;
  out.b += (c.b - out.b) * t;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function terrainColor(s: TerrainSample, p: TerrainColorParams, out: RGB): RGB {
  const v = p.colorVariation;
  const k = 1 / Math.max(1, p.patchScale);
  const { x, z } = s;

  // Hierba: manchas claras y oscuras grandes.
  const n1 = fbm(x * k, z * k, 1);
  out.r = PALETTE.grass.r;
  out.g = PALETTE.grass.g;
  out.b = PALETTE.grass.b;
  mix(out, PALETTE.darkGrass, clamp01(0.5 + (n1 - 0.5) * (1 + 2.5 * v)));
  // Hierba seca.
  const n2 = fbm(x * k * 1.4 + 31.7, z * k * 1.4 - 17.3, 2);
  mix(out, PALETTE.dryGrass, v * 0.8 * smoothstep(1 - p.dryGrass, 1 - p.dryGrass + 0.18, n2));
  // Tierra oscura y piedra en parches.
  const n3 = fbm(x * k * 2 - 9.1, z * k * 2 + 4.4, 3);
  mix(out, PALETTE.darkDirt, v * 0.85 * smoothstep(1 - p.dirtPatches, 1 - p.dirtPatches + 0.08, n3));
  const n4 = fbm(x * k * 2.6 + 50.3, z * k * 2.6 + 11.9, 4);
  let stone = smoothstep(1 - p.stonePatches, 1 - p.stonePatches + 0.06, n4);
  // Caras empinadas: piedra, con algo de tierra desnuda.
  const slope = Math.acos(clamp01(s.ny)) / (Math.PI / 180);
  const steep = smoothstep(p.stoneSlope - 6, p.stoneSlope + 6, slope);
  mix(out, PALETTE.darkDirt, v * steep * 0.5);
  stone = Math.max(stone, steep);
  mix(out, PALETTE.stone, v * 0.9 * stone);

  // Camino: tierra (más clara en los obstáculos) con una variación suave.
  if (s.path > 0) {
    const dirt = s.packed ? PALETTE.packed : PALETTE.dirt;
    const shade = 1 + (n3 - 0.5) * 0.25 * v;
    mix(out, { r: dirt.r * shade, g: dirt.g * shade, b: dirt.b * shade }, clamp01(s.path));
  }

  // Variación de luz por cara (low poly).
  const j = 1 + (hash2(Math.floor(x * 7.3), Math.floor(z * 7.3), 9) - 0.5) * 2 * p.faceJitter;
  out.r = clamp01(out.r * j);
  out.g = clamp01(out.g * j);
  out.b = clamp01(out.b * j);
  return out;
}
