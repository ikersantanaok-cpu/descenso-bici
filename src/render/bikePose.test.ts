import { describe, expect, it } from 'vitest';
import { renderParams } from '../game/params';
import { frontSteerAngle, groundLean } from './bikePose';

const rp = renderParams;

describe('inclinación al girar en el suelo (visual)', () => {
  it('se inclina en proporción a la entrada de dirección, no al giro ya hecho', () => {
    const v = rp.leanFullSpeed;
    expect(groundLean(1, v, true, rp)).toBeCloseTo(rp.leanFromSteer, 9);
    expect(groundLean(0.5, v, true, rp)).toBeCloseTo(rp.leanFromSteer / 2, 9);
    expect(groundLean(0, v, true, rp)).toBe(0);
  });

  it('D inclina a la derecha (+) y A a la izquierda (-)', () => {
    expect(groundLean(1, 8, true, rp)).toBeGreaterThan(0);
    expect(groundLean(-1, 8, true, rp)).toBeLessThan(0);
  });

  it('a poca velocidad ya se inclina algo, más con más velocidad, y parada nada', () => {
    const slow = groundLean(1, 1.5, true, rp);
    expect(slow).toBeGreaterThan(0.2 * rp.leanFromSteer);
    expect(slow).toBeLessThan(groundLean(1, 4, true, rp));
    expect(groundLean(1, 0, true, rp)).toBe(0);
    // Por encima de leanFullSpeed no sigue creciendo.
    expect(groundLean(1, 20, true, rp)).toBeCloseTo(rp.leanFromSteer, 9);
  });

  it('en el aire no se inclina por la dirección', () => {
    expect(groundLean(1, 10, false, rp)).toBe(0);
  });

  it('leanFromSteer es un parámetro', () => {
    expect(groundLean(1, 10, true, { ...rp, leanFromSteer: 40 })).toBeCloseTo(40, 9);
  });
});

describe('giro visual de la rueda delantera', () => {
  it('gira hasta frontWheelSteerAngle, a la derecha con D', () => {
    expect(frontSteerAngle(1, true, rp)).toBeCloseTo(-rp.frontWheelSteerAngle, 9);
    expect(frontSteerAngle(-1, true, rp)).toBeCloseTo(rp.frontWheelSteerAngle, 9);
    expect(frontSteerAngle(0.4, true, rp)).toBeCloseTo(-0.4 * rp.frontWheelSteerAngle, 9);
    expect(frontSteerAngle(0, true, rp)).toBe(0);
  });

  it('en el aire la rueda va recta', () => {
    expect(frontSteerAngle(1, false, rp)).toBe(0);
  });
});
