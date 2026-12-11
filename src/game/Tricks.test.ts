import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { params, trickParams, type BikeParams } from './params';
import { NO_TRICKS, Tricks, WHIP_ANGLE_LIMIT, airMultiplier, type TrickInput } from './Tricks';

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

describe('trucos: puntos (sistema del plan)', () => {
  /** Mantiene `input` `held` s y sigue en el aire hasta `air` s en total. */
  function jumpWith(input: Partial<TrickInput>, held: number, air: number, p = tp): Tricks {
    const t = new Tricks(p);
    t.takeoff();
    hold(t, input, held);
    hold(t, {}, air - held);
    return t;
  }
  /** Sin multiplicador de aire, para ver los puntos base. */
  const noAir = { ...tp, airBonusRate: 0 };

  it('cada truco da sus puntos base (no depende de cuánto se mantenga)', () => {
    expect(jumpWith({ whip: 1 }, 0.3, 1, noAir).land('limpio').points).toBe(noAir.whipBase);
    expect(jumpWith({ whip: 1 }, 0.8, 1, noAir).land('limpio').points).toBe(noAir.whipBase);
    expect(jumpWith({ tabletop: true }, 0.3, 1, noAir).land('limpio').points).toBe(noAir.tabletopBase);
    expect(jumpWith({ noHander: true }, 0.3, 1, noAir).land('limpio').points).toBe(noAir.noHanderBase);
    expect([tp.whipBase, tp.tabletopBase, tp.noHanderBase, tp.spinBase]).toEqual([100, 150, 120, 300]);
  });

  it('un toque más corto que trickMinHold no cuenta', () => {
    const t = jumpWith({ tabletop: true }, tp.trickMinHold / 2, 1);
    expect(t.names).toEqual([]);
    expect(t.jumpPoints).toBe(0);
  });

  it('cada truco pide un tiempo mínimo de aire del salto (whip 0,4 s por defecto)', () => {
    expect(tp.whipMinAir).toBe(0.4);
    const short = jumpWith({ whip: 1 }, 0.2, 0.35);
    expect(short.names).toEqual(['whip']); // hecho...
    const r = short.land('limpio');
    expect(r.names).toEqual([]); // ...pero en un salto de 0,35 s no cuenta
    expect(r.points).toBe(0);
    expect(jumpWith({ whip: 1 }, 0.2, 0.45).land('limpio').names).toEqual(['whip']);
    // Es por truco: con tabletopMinAir 0,5 s, en 0,45 s el whip cuenta y el tabletop no.
    const mixed = jumpWith({ whip: 1, tabletop: true }, 0.2, 0.45).land('limpio');
    expect(mixed.names).toEqual(['whip']);
  });

  it('más aire multiplica: lineal desde airBonusStart y con tope airBonusMax', () => {
    expect(airMultiplier(tp.airBonusStart, tp)).toBe(1);
    expect(airMultiplier(0.2, tp)).toBe(1);
    expect(airMultiplier(tp.airBonusStart + 0.4, tp)).toBeCloseTo(1 + 0.4 * tp.airBonusRate, 9);
    expect(airMultiplier(10, tp)).toBe(tp.airBonusMax);
    const short = jumpWith({ whip: 1 }, 0.3, 0.6).land('limpio');
    const long = jumpWith({ whip: 1 }, 0.3, 1.4).land('limpio');
    expect(short.points).toBe(tp.whipBase);
    expect(long.airMult).toBeCloseTo(airMultiplier(1.4, tp), 2);
    expect(long.points).toBe(Math.round(tp.whipBase * long.airMult));
    expect(long.points).toBeGreaterThan(short.points);
  });

  it('combo de 2 trucos distintos ×1,5 y de 3 ×2, cobrado al aterrizar', () => {
    const two = jumpWith({ whip: -1, noHander: true }, 0.3, 1, noAir).land('limpio');
    expect(two.names).toEqual(['whip', 'noHander']);
    expect(two.comboMult).toBe(1.5);
    expect(two.points).toBe(Math.round((noAir.whipBase + noAir.noHanderBase) * 1.5));
    const t = new Tricks(noAir);
    t.takeoff();
    hold(t, { whip: 1 }, 0.25);
    hold(t, { tabletop: true }, 0.25);
    hold(t, { noHander: true }, 0.25);
    hold(t, {}, 0.3);
    expect(t.score().comboMult).toBe(2);
    expect(t.total).toBe(0); // aún en el aire: nada cobrado
    const three = t.land('limpio');
    expect(three.points).toBe(Math.round((noAir.whipBase + noAir.tabletopBase + noAir.noHanderBase) * 2));
    expect(t.total).toBe(three.points);
    // Repetir el mismo truco no es combo.
    const same = new Tricks(noAir);
    same.takeoff();
    hold(same, { whip: 1 }, 0.3);
    hold(same, {}, 0.3);
    hold(same, { whip: -1 }, 0.3);
    expect(same.land('limpio').comboMult).toBe(1);
  });

  it('limpio suma todo, sucio trickDirtyFactor y caída nada', () => {
    const land = (zone: 'limpio' | 'sucio' | 'caida') => jumpWith({ tabletop: true }, 0.4, 1).land(zone);
    const clean = land('limpio');
    expect(clean.points).toBe(clean.raw);
    expect(clean.points).toBeGreaterThan(0);
    expect(land('sucio').points).toBe(Math.round(clean.raw * tp.trickDirtyFactor));
    expect(land('caida').points).toBe(0);
  });

  it('una caída pierde solo el salto actual: lo cobrado antes se queda', () => {
    const t = new Tricks();
    t.takeoff();
    hold(t, { whip: 1 }, 0.3);
    hold(t, {}, 0.7);
    const first = t.land('limpio').points;
    t.step(DT, NO_TRICKS, false);
    t.takeoff();
    hold(t, { tabletop: true }, 0.3);
    hold(t, {}, 0.7);
    const lost = t.land('caida');
    expect(lost.raw).toBeGreaterThan(0);
    expect(lost.points).toBe(0);
    expect(t.total).toBe(first);
  });

  it('cada salto empieza de cero (trucos y tiempo de aire)', () => {
    const t = jumpWith({ whip: 1 }, 0.5, 1);
    t.land('limpio');
    expect(t.jumpPoints).toBe(0);
    t.takeoff();
    expect(t.names).toEqual([]);
    expect(t.airTime).toBe(0);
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
      // Pulsado los últimos 0,15 s: más de la mitad, menos del total.
      while (!bike.grounded) {
        const on = bike.timeToLand !== null && bike.timeToLand < 0.15;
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

describe('tope duro del whip', () => {
  it('mantener la flecha mucho rato no pasa de whipYaw ni de whipRoll', () => {
    const t = new Tricks();
    let maxYaw = 0;
    let maxRoll = 0;
    for (let s = 0; s < 10; s += DT) {
      t.step(DT, { ...NO_TRICKS, whip: 1 }, true);
      maxYaw = Math.max(maxYaw, Math.abs(t.yawOffset));
      maxRoll = Math.max(maxRoll, Math.abs(t.rollOffset));
    }
    expect(maxYaw).toBeCloseTo(tp.whipYaw, 9);
    expect(maxRoll).toBeCloseTo(tp.whipRoll, 9);
    expect(Math.abs(t.whip)).toBeLessThanOrEqual(1);
  });

  it('no hay vueltas: el ángulo sube sin saltos y se queda en el tope, a los dos lados', () => {
    for (const side of [1, -1]) {
      const t = new Tricks();
      let prev = 0;
      for (let s = 0; s < 5; s += DT) {
        t.step(DT, { ...NO_TRICKS, whip: side }, true);
        // Siempre del mismo signo y sin retroceder ni saltar.
        expect(Math.sign(t.yawOffset) === -side || t.yawOffset === 0).toBe(true);
        expect(Math.abs(t.yawOffset)).toBeGreaterThanOrEqual(Math.abs(prev));
        expect(Math.abs(t.yawOffset - prev)).toBeLessThan(0.2 * tp.whipYaw);
        prev = t.yawOffset;
      }
      expect(Math.abs(t.yawOffset)).toBeCloseTo(tp.whipYaw, 9);
    }
  });

  it('ni con whipYaw y whipRoll exagerados en el panel pasa de 90°', () => {
    const t = new Tricks({ ...tp, whipYaw: 400, whipRoll: 400 });
    for (let s = 0; s < 5; s += DT) t.step(DT, { ...NO_TRICKS, whip: -1 }, true);
    expect(Math.abs(t.yawOffset)).toBe(WHIP_ANGLE_LIMIT);
    expect(Math.abs(t.rollOffset)).toBe(WHIP_ANGLE_LIMIT);
    expect(WHIP_ANGLE_LIMIT).toBeLessThan(180);
  });

  it('vuelve a 0 al soltar, también tras mantenerlo mucho rato', () => {
    const t = new Tricks();
    for (let s = 0; s < 10; s += DT) t.step(DT, { ...NO_TRICKS, whip: 1 }, true);
    for (let s = 0; s < tp.trickOutTime + DT; s += DT) t.step(DT, NO_TRICKS, true);
    expect(t.yawOffset).toBe(0);
    expect(t.rollOffset).toBe(0);
  });

  it('no toca la física: mantener el whip no gira la bici (el 360 solo con A/D)', () => {
    const bike = new Bike({ height: () => 0 }, { ...params, jumpImpulse: 8 });
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    for (let i = 0; i < 80; i++) bike.step(DT, { ...NO_INPUT, tricks: { ...NO_TRICKS, whip: 1 } });
    expect(bike.airSpin).toBe(0);
    expect(bike.bodyYaw).toBe(0);
  });
});
