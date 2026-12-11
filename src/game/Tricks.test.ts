import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { params, trickParams, type BikeParams } from './params';
import { NO_TRICKS, Tricks, type TrickInput } from './Tricks';

const DT = 1 / 60;
const tp = trickParams;

/** Mantiene `input` en el aire `seconds` segundos. */
function hold(t: Tricks, input: Partial<TrickInput>, seconds: number, airborne = true): void {
  for (let s = 0; s < seconds - 1e-9; s += DT) t.step(DT, { ...NO_TRICKS, ...input }, airborne);
}

describe('trucos: desplazamiento visual', () => {
  it('el whip llega al ángulo máximo con transición suave y vuelve a 0 en trickOutTime', () => {
    const t = new Tricks();
    t.step(DT, { ...NO_TRICKS, whip: 1 }, true);
    expect(Math.abs(t.rollOffset)).toBeGreaterThan(0);
    expect(Math.abs(t.rollOffset)).toBeLessThan(0.1 * tp.whipRoll);
    hold(t, { whip: 1 }, tp.trickInTime);
    expect(t.rollOffset).toBeCloseTo(tp.whipRoll, 6);
    expect(t.yawOffset).toBeCloseTo(-tp.whipYaw, 6);
    // Al soltar: a mitad de camino aún queda, y en trickOutTime está a 0.
    hold(t, {}, tp.trickOutTime / 2);
    expect(Math.abs(t.rollOffset)).toBeGreaterThan(0);
    hold(t, {}, tp.trickOutTime / 2 + DT);
    expect(t.rollOffset).toBe(0);
    expect(t.yawOffset).toBe(0);
  });

  it('whip a la izquierda es el espejo del de la derecha', () => {
    const l = new Tricks();
    const r = new Tricks();
    hold(l, { whip: -1 }, 0.3);
    hold(r, { whip: 1 }, 0.3);
    expect(l.rollOffset).toBeCloseTo(-r.rollOffset, 9);
    expect(l.yawOffset).toBeCloseTo(-r.yawOffset, 9);
  });

  it('el tabletop tumba la bici tabletopRoll y vuelve a 0 al soltar', () => {
    const t = new Tricks();
    hold(t, { tabletop: true }, tp.trickInTime + DT);
    expect(t.rollOffset).toBeCloseTo(tp.tabletopRoll, 6);
    expect(t.yawOffset).toBe(0);
    hold(t, {}, tp.trickOutTime + DT);
    expect(t.rollOffset).toBe(0);
  });

  it('el no-hander sube de 0 a 1 y vuelve a 0', () => {
    const t = new Tricks();
    hold(t, { noHander: true }, tp.trickInTime + DT);
    expect(t.noHander).toBe(1);
    expect(t.rollOffset).toBe(0); // no tumba la bici
    hold(t, {}, tp.trickOutTime + DT);
    expect(t.noHander).toBe(0);
  });

  it('en el suelo las flechas no hacen nada', () => {
    const t = new Tricks();
    hold(t, { whip: 1, tabletop: true, noHander: true }, 0.5, false);
    expect(t.rollOffset).toBe(0);
    expect(t.noHander).toBe(0);
    expect(t.jumpPoints).toBe(0);
  });
});

describe('trucos: puntos', () => {
  it('puntúan por el tiempo que se mantienen', () => {
    const a = new Tricks();
    const b = new Tricks();
    hold(a, { whip: 1 }, 0.5);
    hold(b, { whip: 1 }, 1.0);
    expect(a.jumpPoints).toBeCloseTo(tp.whipPoints * 0.5, -1);
    expect(b.jumpPoints).toBeCloseTo(2 * a.jumpPoints, -1);
  });

  it('un toque más corto que trickMinHold no cuenta', () => {
    const t = new Tricks();
    hold(t, { tabletop: true }, tp.trickMinHold / 2);
    expect(t.names).toEqual([]);
    expect(t.jumpPoints).toBe(0);
  });

  it('varios trucos en el mismo salto se suman', () => {
    const t = new Tricks();
    hold(t, { whip: -1, noHander: true }, 0.6);
    expect(t.names).toEqual(['whip', 'noHander']);
    expect(t.jumpPoints).toBeCloseTo((tp.whipPoints + tp.noHanderPoints) * 0.6, -1);
  });

  it('limpio suma todo, sucio la mitad y caída nada', () => {
    const run = (zone: 'limpio' | 'sucio' | 'caida') => {
      const t = new Tricks();
      hold(t, { tabletop: true }, 1);
      return t.land(zone);
    };
    const clean = run('limpio');
    expect(clean.points).toBe(clean.raw);
    expect(clean.points).toBeGreaterThan(0);
    expect(run('sucio').points).toBe(Math.round(clean.raw * tp.trickDirtyFactor));
    expect(run('caida').points).toBe(0);
  });

  it('cada salto empieza de cero', () => {
    const t = new Tricks();
    hold(t, { whip: 1 }, 0.5);
    t.land('limpio');
    expect(t.jumpPoints).toBe(0);
    t.takeoff();
    expect(t.names).toEqual([]);
  });
});

describe('trucos en la Bike', () => {
  const big: BikeParams = { ...params, jumpImpulse: 8 };
  const flat: HeightField = { height: () => 0 };

  /** Salta en llano y mantiene `input` mientras `when(t)` (t = s desde el despegue). */
  function jump(input: Partial<TrickInput>, when: (t: number) => boolean): Bike {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    let t = DT;
    while (!bike.grounded && t < 4) {
      bike.step(DT, { ...NO_INPUT, tricks: when(t) ? { ...NO_TRICKS, ...input } : NO_TRICKS });
      t += DT;
    }
    return bike;
  }

  it('los trucos no cambian la trayectoria', () => {
    const plain = jump({}, () => false);
    const whip = jump({ whip: 1 }, (t) => t < 1);
    const table = jump({ tabletop: true }, (t) => t < 1);
    expect(whip.z).toBeCloseTo(plain.z, 9);
    expect(table.x).toBeCloseTo(plain.x, 9);
    expect(whip.speed).toBeCloseTo(plain.speed, 9);
  });

  it('un whip soltado a tiempo aterriza limpio y suma los puntos', () => {
    const bike = jump({ whip: 1 }, (t) => t < 0.8);
    expect(bike.lastLanding!.zone).toBe('limpio');
    expect(bike.tricks.lastResult!.names).toEqual(['whip']);
    expect(bike.tricks.lastResult!.points).toBeGreaterThan(0);
    expect(bike.tricks.lastResult!.points).toBe(bike.tricks.lastResult!.raw);
  });

  it('tocar suelo con el tabletop puesto es sucio (mitad de puntos), nunca caída', () => {
    const bike = jump({ tabletop: true }, () => true);
    expect(bike.crashed).toBeNull();
    expect(bike.lastLanding!.zone).toBe('sucio');
    const r = bike.tricks.lastResult!;
    expect(r.points).toBe(Math.round(r.raw * tp.trickDirtyFactor));
  });

  it('tocar suelo con whip y tabletop a la vez sigue sin ser caída', () => {
    const bike = jump({ whip: 1, tabletop: true }, () => true);
    expect(bike.crashed).toBeNull();
    expect(bike.lastLanding!.zone).toBe('sucio');
  });

  it('una caída de verdad pierde los puntos del salto', () => {
    const bike = new Bike(flat, { ...big, airYawAutoLevel: 0 });
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    bike.bodyYaw = Math.PI; // de espaldas
    while (!bike.grounded) bike.step(DT, { ...NO_INPUT, tricks: { ...NO_TRICKS, noHander: true } });
    expect(bike.crashed).toBe('rumbo');
    expect(bike.tricks.lastResult!.raw).toBeGreaterThan(0);
    expect(bike.tricks.lastResult!.points).toBe(0);
  });

  it('en el suelo el truco termina de volver a 0', () => {
    const bike = jump({ tabletop: true }, () => true);
    expect(bike.tricks.rollOffset).toBeGreaterThan(0);
    for (let i = 0; i < (tp.trickOutTime + 0.05) / DT; i++) bike.step(DT, NO_INPUT);
    expect(bike.tricks.rollOffset).toBe(0);
  });
});
