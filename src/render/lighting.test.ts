import { describe, expect, it } from 'vitest';
import { snapToShadowTexel, sunDirection } from './lighting';

describe('sol', () => {
  it('la dirección es unitaria y sigue la convención de ejes (azimut 0 = +Z, 90 = +X)', () => {
    const d = sunDirection(30, 0);
    expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
    expect(d.y).toBeCloseTo(0.5, 9);
    expect(d.x).toBeCloseTo(0, 9);
    expect(d.z).toBeGreaterThan(0);
    const e = sunDirection(0, 90);
    expect([e.x, e.y, e.z].map((v) => +v.toFixed(9))).toEqual([1, 0, 0]);
    expect(sunDirection(90, 123).y).toBeCloseTo(1, 9);
  });

  it('la caja de sombras se pega a la rejilla de texels: se mueve menos de un texel y a saltos enteros', () => {
    const dir = sunDirection(35, 230);
    const texel = 60 / 2048;
    const a = snapToShadowTexel({ x: 10.123, y: -4.2, z: 33.7 }, dir, texel);
    // Desplazamiento solo en el plano perpendicular al sol y de menos de un texel en cada eje.
    const dx = a.x - 10.123;
    const dy = a.y + 4.2;
    const dz = a.z - 33.7;
    expect(Math.abs(dx * dir.x + dy * dir.y + dz * dir.z)).toBeLessThan(1e-9);
    expect(Math.hypot(dx, dy, dz)).toBeLessThan(texel);
    // Dos puntos que solo se diferencian en un poco a lo largo del sol caen en el mismo sitio.
    const b = snapToShadowTexel({ x: 10.123 + dir.x * 3, y: -4.2 + dir.y * 3, z: 33.7 + dir.z * 3 }, dir, texel);
    expect(Math.hypot(b.x - a.x - dir.x * 3, b.y - a.y - dir.y * 3, b.z - a.z - dir.z * 3)).toBeLessThan(1e-9);
    // Pegar dos veces no cambia nada.
    const c = snapToShadowTexel(a, dir, texel);
    expect(Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z)).toBeLessThan(1e-9);
  });
});
