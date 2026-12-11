import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { params, trickParams, type BikeParams } from './params';
import { NO_TRICKS, Tricks, WHIP_YAW_LIMIT, type TrickInput } from './Tricks';

const DT = 1 / 60;
const tp = trickParams;

/** Mantiene `input` en el aire `seconds` segundos. */
function hold(t: Tricks, input: Partial<TrickInput>, seconds: number, airborne = true): void {
  for (let s = 0; s < seconds - 1e-9; s += DT) t.step(DT, { ...NO_TRICKS, ...input }, airborne);
}

describe('whip', () => {
  it('sube suave con el tiempo que mantienes la flecha y llega al tope en whipRiseTime', () => {
    const t = new Tricks();
    const angles: number[] = [];
    for (let s = 0; s < tp.whipRiseTime + 0.1; s += DT) {
      t.step(DT, { ...NO_TRICKS, whip: 1 }, true);
      angles.push(t.whipYawOffset);
    }
    // Empieza despacio (suave), no salta de golpe.
    expect(angles[0]).toBeLessThan(0.01 * tp.whipMaxYaw);
    // A mitad de la subida va por la mitad.
    const mid = angles[Math.round(tp.whipRiseTime / 2 / DT) - 1];
    expect(mid).toBeGreaterThan(0.4 * tp.whipMaxYaw);
    expect(mid).toBeLessThan(0.6 * tp.whipMaxYaw);
    // Siempre sube y termina en el tope.
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeGreaterThanOrEqual(angles[i - 1]);
    expect(t.whipYawOffset).toBeCloseTo(tp.whipMaxYaw, 6);
  });

  it('por mucho que mantengas la flecha no pasa del tope ni da la vuelta', () => {
    const t = new Tricks();
    let max = 0;
    for (let s = 0; s < 10; s += DT) {
      t.step(DT, { ...NO_TRICKS, whip: -1 }, true);
      max = Math.max(max, Math.abs(t.whipYawOffset));
    }
    expect(max).toBeCloseTo(tp.whipMaxYaw, 6);
    expect(t.whipYawOffset).toBeCloseTo(-tp.whipMaxYaw, 6);
  });

  it('ni con el tope del panel exagerado llega a media vuelta', () => {
    const t = new Tricks({ ...tp, whipMaxYaw: 720 });
    hold(t, { whip: 1 }, 5);
    expect(t.whipYawOffset).toBe(WHIP_YAW_LIMIT);
    expect(WHIP_YAW_LIMIT).toBeLessThan(180);
  });

  it('no toca la física: mantener el whip no gira la bici (el 360 solo con A/D)', () => {
    const bike = new Bike({ height: () => 0 }, { ...params, jumpImpulse: 8 });
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    for (let i = 0; i < 80; i++) bike.step(DT, { ...NO_INPUT, tricks: { ...NO_TRICKS, whip: 1 } });
    expect(bike.airSpin).toBe(0);
    expect(bike.bodyYaw).toBe(0);
  });

  it('la bici se inclina hacia el lado contrario del giro y el manillar hacia el lado del whip', () => {
    const r = new Tricks();
    hold(r, { whip: 1 }, 1); // → : la trasera se abre a la derecha, el morro queda a la izquierda
    expect(r.whipYawOffset).toBeGreaterThan(0); // morro a la izquierda
    expect(r.whipRollOffset).toBeCloseTo(tp.whipRoll, 6); // inclinada a la derecha
    expect(r.barOffset).toBeCloseTo(-tp.whipBarAngle, 6); // manillar a la derecha
    const l = new Tricks();
    hold(l, { whip: -1 }, 1);
    expect(l.whipYawOffset).toBeCloseTo(-r.whipYawOffset, 9);
    expect(l.whipRollOffset).toBeCloseTo(-r.whipRollOffset, 9);
    expect(l.barOffset).toBeCloseTo(-r.barOffset, 9);
  });

  it('al soltar vuelve solo a 0 en trickOutTime (giro, inclinación y manillar)', () => {
    const t = new Tricks();
    hold(t, { whip: 1 }, 1);
    hold(t, {}, tp.trickOutTime / 2);
    expect(t.whipYawOffset).toBeGreaterThan(0);
    hold(t, {}, tp.trickOutTime / 2 + DT);
    expect(t.whipYawOffset).toBe(0);
    expect(t.whipRollOffset).toBe(0);
    expect(t.barOffset).toBe(0);
  });

  it('cambiar de lado pasa por 0, sin saltos', () => {
    const t = new Tricks();
    hold(t, { whip: 1 }, 1);
    let prev = t.whipYawOffset;
    for (let s = 0; s < 1.5; s += DT) {
      t.step(DT, { ...NO_TRICKS, whip: -1 }, true);
      expect(Math.abs(t.whipYawOffset - prev)).toBeLessThan(0.2 * tp.whipMaxYaw);
      prev = t.whipYawOffset;
    }
    expect(t.whipYawOffset).toBeCloseTo(-tp.whipMaxYaw, 6);
  });
});

describe('tabletop y no-hander (sin cambios)', () => {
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
    expect(t.yawOffset).toBe(0);
    expect(t.noHander).toBe(0);
    expect(t.jumpPoints).toBe(0);
  });
});

describe('trucos: puntos', () => {
  it('el whip puntúa por el ángulo máximo alcanzado, no por el tiempo', () => {
    const full = new Tricks();
    hold(full, { whip: 1 }, tp.whipRiseTime + 0.05);
    expect(full.jumpPoints).toBe(tp.whipPoints);
    // Mantenerlo más tiempo a tope no da más.
    const longer = new Tricks();
    hold(longer, { whip: 1 }, 2);
    expect(longer.jumpPoints).toBe(tp.whipPoints);
    // Medio whip: menos puntos, en proporción al ángulo.
    const half = new Tricks();
    hold(half, { whip: 1 }, tp.whipRiseTime / 2);
    const frac = half.whipYawOffset / tp.whipMaxYaw;
    expect(half.jumpPoints).toBe(Math.round(tp.whipPoints * frac));
    expect(half.jumpPoints).toBeLessThan(full.jumpPoints);
  });

  it('cuenta el máximo aunque al aterrizar ya haya vuelto a 0', () => {
    const t = new Tricks();
    hold(t, { whip: -1 }, 1);
    hold(t, {}, 0.5);
    expect(t.whipYawOffset).toBe(0);
    expect(t.land('limpio').points).toBe(tp.whipPoints);
  });

  it('tabletop y no-hander siguen puntuando por el tiempo que se mantienen', () => {
    const a = new Tricks();
    const b = new Tricks();
    hold(a, { tabletop: true }, 0.5);
    hold(b, { tabletop: true }, 1.0);
    expect(a.jumpPoints).toBeCloseTo(tp.tabletopPoints * 0.5, -1);
    expect(b.jumpPoints).toBeCloseTo(2 * a.jumpPoints, -1);
  });

  it('un toque más corto que trickMinHold no cuenta', () => {
    const t = new Tricks();
    hold(t, { tabletop: true }, tp.trickMinHold / 2);
    hold(t, { whip: 1 }, tp.trickMinHold / 2);
    expect(t.names).toEqual([]);
    expect(t.jumpPoints).toBe(0);
  });

  it('varios trucos en el mismo salto se suman', () => {
    const t = new Tricks();
    hold(t, { whip: -1, noHander: true }, 1);
    expect(t.names).toEqual(['whip', 'noHander']);
    expect(t.jumpPoints).toBeCloseTo(tp.whipPoints + tp.noHanderPoints * 1, -1);
  });

  it('limpio suma todo, sucio la mitad y caída nada (también el whip)', () => {
    const run = (zone: 'limpio' | 'sucio' | 'caida') => {
      const t = new Tricks();
      hold(t, { whip: 1 }, 1);
      hold(t, { tabletop: true }, 1);
      return t.land(zone);
    };
    const clean = run('limpio');
    expect(clean.points).toBe(clean.raw);
    expect(clean.points).toBeGreaterThan(tp.whipPoints);
    expect(run('sucio').points).toBe(Math.round(clean.raw * tp.trickDirtyFactor));
    expect(run('caida').points).toBe(0);
  });

  it('cada salto empieza de cero', () => {
    const t = new Tricks();
    hold(t, { whip: 1 }, 1);
    t.land('limpio');
    expect(t.jumpPoints).toBe(0);
    expect(t.whipPeak).toBe(0);
    t.takeoff();
    expect(t.names).toEqual([]);
  });
});

describe('trucos en la Bike', () => {
  const big: BikeParams = { ...params, jumpImpulse: 8 };
  const flat: HeightField = { height: () => 0 };

  /** Salta en llano (~1,6 s de vuelo) y mantiene `input` mientras `when(t, bike)` (t = s desde el despegue). */
  function jump(input: Partial<TrickInput>, when: (t: number, b: Bike) => boolean): Bike {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    let t = DT;
    while (!bike.grounded && t < 4) {
      bike.step(DT, { ...NO_INPUT, tricks: when(t, bike) ? { ...NO_TRICKS, ...input } : NO_TRICKS });
      t += DT;
    }
    return bike;
  }

  /** Pulsado hasta que falten `lead` s para tocar suelo. */
  const untilBefore = (lead: number) => (_t: number, b: Bike) => b.timeToLand === null || b.timeToLand > lead;

  it('los trucos no cambian la trayectoria', () => {
    const plain = jump({}, () => false);
    const whip = jump({ whip: 1 }, (t) => t < 1);
    const table = jump({ tabletop: true }, (t) => t < 1);
    expect(whip.z).toBeCloseTo(plain.z, 9);
    expect(table.x).toBeCloseTo(plain.x, 9);
    expect(whip.speed).toBeCloseTo(plain.speed, 9);
  });

  describe('aterrizar con whip', () => {
    it('soltado a tiempo: limpio y suma los puntos', () => {
      const bike = jump({ whip: 1 }, (t) => t < 0.8);
      expect(bike.lastLanding!.zone).toBe('limpio');
      expect(bike.tricks.lastResult!.names).toEqual(['whip']);
      expect(bike.tricks.lastResult!.points).toBeGreaterThan(0);
      expect(bike.tricks.lastResult!.points).toBe(bike.tricks.lastResult!.raw);
    });

    it('soltado justo antes, con un resto pequeño: sucio y mitad de puntos', () => {
      // Soltado 0,06 s antes de tocar: le queda algo más de la mitad del camino de vuelta.
      const bike = jump({ whip: 1 }, untilBefore(0.06));
      expect(bike.crashed).toBeNull();
      expect(bike.tricks.whipFraction).toBeGreaterThan(0);
      expect(bike.lastLanding!.zone).toBe('sucio');
      const r = bike.tricks.lastResult!;
      expect(r.points).toBe(Math.round(r.raw * tp.trickDirtyFactor));
    });

    it('pulsado tan tarde que la bici casi no se ha torcido: sucio, no caída', () => {
      // Pulsado solo los últimos 0,07 s: menos de la mitad del whip.
      const bike = jump({ whip: 1 }, (_t, b) => b.timeToLand !== null && b.timeToLand < 0.07);
      expect(bike.tricks.whipFraction).toBeLessThan(tp.trickCrashFraction);
      expect(bike.crashed).toBeNull();
    });

    it('pulsado hasta el suelo: caída por truco y se pierden los puntos', () => {
      const bike = jump({ whip: 1 }, () => true);
      expect(bike.crashed).toBe('truco');
      expect(bike.lastLanding!.zone).toBe('caida');
      expect(bike.tricks.lastResult!.raw).toBeGreaterThan(0);
      expect(bike.tricks.lastResult!.points).toBe(0);
    });

    it('trickCrashFraction es un parámetro: a 1, solo un whip completo tira', () => {
      const bike = new Bike(flat, big, { ...tp, trickCrashFraction: 1 });
      bike.reset(0, 0, 0, 8);
      bike.step(DT, { ...NO_INPUT, jump: true });
      // Pulsado los últimos 0,4 s: más de la mitad, menos del total.
      while (!bike.grounded) {
        const on = bike.timeToLand !== null && bike.timeToLand < 0.4;
        bike.step(DT, { ...NO_INPUT, tricks: on ? { ...NO_TRICKS, whip: 1 } : NO_TRICKS });
      }
      expect(bike.tricks.whipFraction).toBeGreaterThan(0.5);
      expect(bike.tricks.whipFraction).toBeLessThan(1);
      expect(bike.crashed).toBeNull();
    });
  });

  it('tabletop pulsado hasta el suelo: caída por truco', () => {
    const bike = jump({ tabletop: true }, () => true);
    expect(bike.crashed).toBe('truco');
    expect(bike.tricks.lastResult!.points).toBe(0);
  });

  it('tabletop soltado justo antes: sucio, no caída', () => {
    const bike = jump({ tabletop: true }, untilBefore(0.06));
    expect(bike.crashed).toBeNull();
    expect(bike.lastLanding!.zone).toBe('sucio');
  });

  it('el no-hander pulsado hasta el suelo no cambia nada: limpio', () => {
    const bike = jump({ noHander: true }, () => true);
    expect(bike.crashed).toBeNull();
    expect(bike.lastLanding!.zone).toBe('limpio');
    expect(bike.tricks.lastResult!.points).toBeGreaterThan(0);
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

  it('en el suelo, lo que queda de un truco soltado termina de volver a 0', () => {
    const bike = jump({ whip: 1 }, untilBefore(0.06));
    expect(bike.tricks.rollOffset).toBeGreaterThan(0);
    for (let i = 0; i < (tp.trickOutTime + 0.05) / DT; i++) bike.step(DT, NO_INPUT);
    expect(bike.tricks.rollOffset).toBe(0);
  });
});
