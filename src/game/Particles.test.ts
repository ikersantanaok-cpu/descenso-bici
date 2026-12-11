import { describe, expect, it } from 'vitest';
import { ParticlePool } from './Particles';

describe('pool de partículas', () => {
  it('se mueven con su velocidad y gravedad, y mueren al acabar su vida', () => {
    const pool = new ParticlePool(4);
    pool.emit(0, 10, 0, 1, 0, 2, 1);
    for (let i = 0; i < 30; i++) pool.step(1 / 60, 10, 0);
    expect(pool.pos[0]).toBeCloseTo(0.5, 5);
    expect(pool.pos[2]).toBeCloseTo(1, 5);
    expect(pool.pos[1]).toBeLessThan(10 - 1);
    expect(pool.fraction(0)).toBeCloseTo(0.5, 5);
    for (let i = 0; i < 40; i++) pool.step(1 / 60, 10, 0);
    expect(pool.alive).toBe(0);
    expect(pool.fraction(0)).toBe(0);
  });

  it('lleno, la nueva sustituye a la más antigua (presupuesto fijo)', () => {
    const pool = new ParticlePool(3);
    for (let i = 0; i < 5; i++) pool.emit(i, 0, 0, 0, 0, 0, 1);
    expect(pool.alive).toBe(3);
    expect([pool.pos[0], pool.pos[3], pool.pos[6]]).toEqual([3, 4, 2]);
    pool.clear();
    expect(pool.alive).toBe(0);
  });

  it('no bajan del suelo y el aire las frena', () => {
    const pool = new ParticlePool(1);
    pool.emit(0, 1, 0, 5, -3, 0, 5);
    for (let i = 0; i < 120; i++) pool.step(1 / 60, 9.8, 2, (x) => -0.1 * x);
    expect(pool.pos[1]).toBeGreaterThanOrEqual(-0.1 * pool.pos[0]);
    expect(Math.abs(pool.vel[0])).toBeLessThan(1);
  });
});
