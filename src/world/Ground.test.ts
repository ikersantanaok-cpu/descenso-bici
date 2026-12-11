import { describe, expect, it } from 'vitest';
import { groundNormal, profileAlong, type HeightField } from './Ground';
import { table } from './profiles';

describe('Ground', () => {
  it('la normal de un plano inclinado es la correcta', () => {
    const plane: HeightField = { height: (x) => 0.5 * x };
    const n = groundNormal(plane, 3, 7);
    const len = Math.hypot(0.5, 1);
    expect(n.x).toBeCloseTo(-0.5 / len, 6);
    expect(n.y).toBeCloseTo(1 / len, 6);
    expect(n.z).toBeCloseTo(0, 6);
  });

  it('pendiente y curvatura a lo largo de una dirección', () => {
    // Parábola h = -0,05·z²: en z = 0 pendiente 0 y curvatura 0,1 (cresta)
    const crest: HeightField = { height: (_x, z) => -0.05 * z * z };
    const top = profileAlong(crest, 0, 0, 0, 1);
    expect(top.slope).toBeCloseTo(0, 6);
    expect(top.curvature).toBeCloseTo(0.1, 6);

    // Mirando hacia -Z la pendiente cambia de signo
    const side = profileAlong(crest, 0, 4, 0, 1);
    const back = profileAlong(crest, 0, 4, 0, -1);
    expect(side.slope).toBeCloseTo(-0.4, 6);
    expect(back.slope).toBeCloseTo(0.4, 6);
    expect(side.curvature).toBeCloseTo(back.curvature, 6);
  });

  it('el table es continuo: sin escalones de más de 0,3 m cada 0,25 m', () => {
    const p = table(0, { rise: 3.5, height: 1.2, top: 4, landing: 8 });
    for (let s = -2; s < 20; s += 0.25) {
      expect(Math.abs(p(s + 0.25) - p(s))).toBeLessThan(0.3);
    }
    expect(p(5)).toBeCloseTo(1.2, 6);
    expect(p(30)).toBeCloseTo(0, 6);
  });
});
