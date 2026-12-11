import { describe, expect, it } from 'vitest';
import { terrainColorParams } from '../game/params';
import { fbm, PALETTE, terrainColor, valueNoise, type RGB } from './terrainColor';

const color = (x: number, z: number, ny = 1, path = 0, p = terrainColorParams): RGB =>
  terrainColor({ x, z, ny, path, packed: false }, p, { r: 0, g: 0, b: 0 });
const dist = (a: RGB, b: RGB) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

describe('color del terreno', () => {
  it('el ruido es determinista, continuo y de 0 a 1', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.73 - 40;
      const z = i * 1.31 - 70;
      const n = fbm(x, z, 1);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      expect(fbm(x, z, 1)).toBe(n);
      expect(Math.abs(valueNoise(x + 0.01, z, 3) - valueNoise(x, z, 3))).toBeLessThan(0.05);
    }
  });

  it('siempre da un color válido y el mismo para la misma cara', () => {
    for (let i = 0; i < 300; i++) {
      const c = color(i * 3.7, i * -2.9, 0.4 + (i % 7) / 10, (i % 3) / 2);
      for (const v of [c.r, c.g, c.b]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(color(i * 3.7, i * -2.9, 0.4 + (i % 7) / 10, (i % 3) / 2)).toEqual(c);
    }
  });

  it('el camino es de tierra y fuera hay hierba con variación (manchas)', () => {
    const onPath = color(12.3, 45.6, 1, 1);
    expect(dist(onPath, PALETTE.dirt)).toBeLessThan(0.08);
    const grass: RGB[] = [];
    for (let i = 0; i < 400; i++) grass.push(color((i % 20) * 9.1, Math.floor(i / 20) * 8.7));
    // Mayoría verde (g por encima de r y b), pero con manchas de otros colores.
    expect(grass.filter((c) => c.g > c.r && c.g > c.b).length).toBeGreaterThan(200);
    const spread = Math.max(...grass.map((c) => dist(c, grass[0])));
    expect(spread).toBeGreaterThan(0.15);
  });

  it('las caras empinadas se ven de piedra; sin variación el color es casi liso', () => {
    let stoneHits = 0;
    for (let i = 0; i < 50; i++) {
      const steep = color(i * 5.3, i * 2.1, Math.cos((55 * Math.PI) / 180));
      if (dist(steep, PALETTE.stone) < dist(steep, PALETTE.grass)) stoneHits++;
    }
    expect(stoneHits).toBe(50);
    const flat = { ...terrainColorParams, colorVariation: 0, faceJitter: 0 };
    const a = color(3, 4, 1, 0, flat);
    const b = color(300, -170, 0.5, 0, flat);
    expect(dist(a, b)).toBeLessThan(0.12);
  });
});
