import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { params, trickParams, type BikeParams } from './params';
import { NO_TRICKS, completedSpins, landedSpins, type TrickInput } from './Tricks';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const flat: HeightField = { height: () => 0 };
/** Salto en llano de ~1,6 s de aire (como un table del Flow con Espacio, ~1,7-1,8 s). */
const big: BikeParams = { ...params, jumpImpulse: 8 };

/**
 * Salta y gira con `dir` (-1 = A, izquierda; +1 = D, derecha) nada más despegar hasta llevar
 * `releaseDeg` grados girados; luego suelta (el giro se frena con airYawDamping). `tricks` se
 * mantiene mientras `trickWhen(t)`.
 */
function spinJump(dir: number, releaseDeg: number, tricks: Partial<TrickInput> = {}, trickWhen = (_t: number) => false, p = big): Bike {
  const bike = new Bike(flat, p);
  bike.reset(0, 0, 0, 8);
  bike.step(DT, { ...NO_INPUT, jump: true });
  let released = false;
  let t = DT;
  while (!bike.grounded && t < 4) {
    if (Math.abs(bike.airSpin) >= releaseDeg * DEG) released = true;
    bike.step(DT, {
      ...NO_INPUT,
      steer: released ? 0 : dir,
      tricks: trickWhen(t) ? { ...NO_TRICKS, ...tricks } : NO_TRICKS,
    });
    t += DT;
  }
  return bike;
}

describe('giro 360: cuentas', () => {
  it('una vuelta cuenta desde 360° − landCleanYaw; dos vueltas, desde 720° − landCleanYaw', () => {
    const c = params.landCleanYaw;
    expect(completedSpins((360 - c - 1) * DEG, c)).toBe(0);
    expect(completedSpins((360 - c) * DEG, c)).toBe(1);
    expect(completedSpins(400 * DEG, c)).toBe(1);
    expect(completedSpins(-(360 - c) * DEG, c)).toBe(1); // a la derecha igual
    expect(completedSpins(720 * DEG, c)).toBe(2);
    expect(completedSpins(180 * DEG, c)).toBe(0);
  });

  it('al aterrizar solo cuenta con el rumbo dentro del limpio', () => {
    const c = params.landCleanYaw;
    expect(landedSpins(340 * DEG, -20, c)).toBe(1);
    expect(landedSpins(340 * DEG, 40, c)).toBe(0);
    expect(landedSpins(300 * DEG, 60, c)).toBe(0);
  });
});

describe('giro 360 en la Bike', () => {
  it('A/D mantenida en el aire acumula el giro: A a la izquierda (+), D a la derecha (−)', () => {
    for (const dir of [-1, 1]) {
      const bike = new Bike(flat, big);
      bike.reset(0, 0, 0, 8);
      bike.step(DT, { ...NO_INPUT, jump: true });
      for (let i = 0; i < 60; i++) bike.step(DT, { ...NO_INPUT, steer: dir });
      expect(bike.grounded).toBe(false);
      expect(Math.sign(bike.airSpin)).toBe(-dir);
      // Rampa de airYawRampIn y luego airYawRate: en 1 s, 5 · (1 − 0,125) ≈ 4,4 rad (250°).
      const expected = params.airYawRate * (1 - params.airYawRampIn / 2);
      expect(Math.abs(bike.airSpin)).toBeCloseTo(expected, 1);
    }
  });

  it('vuelta completa a la izquierda y a la derecha: limpio, cuenta el 360 y suma spinBase × aire', () => {
    for (const dir of [-1, 1]) {
      const bike = spinJump(dir, 290);
      const l = bike.lastLanding!;
      expect(Math.abs(bike.airSpin) / DEG).toBeGreaterThan(325);
      expect(l.zone).toBe('limpio');
      expect(Math.abs(l.yawError)).toBeLessThan(params.landCleanYaw);
      const r = bike.tricks.lastResult!;
      expect(r.names).toEqual(['spin']);
      expect(r.spins).toBe(1);
      expect(r.points).toBe(Math.round(trickParams.spinBase * r.airMult));
      expect(r.points).toBeGreaterThan(trickParams.spinBase);
    }
  });

  it('media vuelta: caída por rumbo, sin 360 y sin puntos', () => {
    const bike = spinJump(-1, 150);
    expect(Math.abs(bike.airSpin) / DEG).toBeGreaterThan(150);
    expect(Math.abs(bike.airSpin) / DEG).toBeLessThan(250);
    expect(bike.crashed).toBe('rumbo');
    expect(bike.tricks.lastResult!.spins).toBe(0);
    expect(bike.tricks.lastResult!.points).toBe(0);
  });

  it('vuelta incompleta (rumbo fuera del limpio): sucio y no cuenta como 360', () => {
    const bike = spinJump(1, 240);
    const l = bike.lastLanding!;
    expect(Math.abs(l.yawError)).toBeGreaterThan(params.landCleanYaw);
    expect(bike.crashed).toBeNull();
    expect(bike.tricks.lastResult!.spins).toBe(0);
    expect(bike.tricks.lastResult!.names).toEqual([]);
  });

  it('se combina con otro truco: 360 + no-hander es combo ×1,5', () => {
    const bike = spinJump(-1, 290, { noHander: true }, (t) => t < 1);
    const r = bike.tricks.lastResult!;
    expect(bike.lastLanding!.zone).toBe('limpio');
    expect(r.names).toEqual(['spin', 'noHander']);
    expect(r.comboMult).toBe(trickParams.combo2);
    expect(r.points).toBe(Math.round((trickParams.spinBase + trickParams.noHanderBase) * r.airMult * trickParams.combo2));
  });

  it('360 + whip soltado a tiempo: combo; el whip no gira la bici (el giro solo sale de A/D)', () => {
    const bike = spinJump(1, 290, { whip: 1 }, (t) => t > 0.2 && t < 0.7);
    const r = bike.tricks.lastResult!;
    expect(r.names).toEqual(['spin', 'whip']);
    expect(r.comboMult).toBe(trickParams.combo2);
    expect(bike.crashed).toBeNull();
  });

  it('con el aire de un table del Flow sin Espacio (~1,1 s) no da tiempo a la vuelta', () => {
    // Impulso pequeño: ~1,1 s de vuelo. Ni girando todo el rato se llega a una vuelta limpia.
    const p = { ...params, jumpImpulse: 5.2 };
    let best = 0;
    for (let rel = 200; rel <= 400; rel += 10) {
      const bike = spinJump(-1, rel, {}, () => false, p);
      expect(bike.lastLanding!.airTime).toBeLessThan(1.2);
      best = Math.max(best, bike.tricks.lastResult!.spins);
    }
    expect(best).toBe(0);
  });
});
