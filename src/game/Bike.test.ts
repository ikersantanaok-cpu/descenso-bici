import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { grade, hill, sum, table, type Profile } from '../world/profiles';
import { extrude } from '../world/TestTrack';
import { Bike, NO_INPUT, type BikeInput } from './Bike';
import { params } from './params';

const DT = 1 / 60;

interface Trace {
  takeoffZ: number | null;
  maxAirTime: number;
  everAirborne: boolean;
  maxY: number;
}

/** Simula `seconds` segundos; `inputAt` decide la entrada en cada paso. */
function simulate(bike: Bike, seconds: number, inputAt: (b: Bike) => BikeInput = () => NO_INPUT): Trace {
  const trace: Trace = { takeoffZ: null, maxAirTime: 0, everAirborne: false, maxY: -Infinity };
  for (let i = 0; i < seconds / DT; i++) {
    const wasGrounded = bike.grounded;
    bike.step(DT, inputAt(bike));
    if (wasGrounded && !bike.grounded && trace.takeoffZ === null) trace.takeoffZ = bike.lastTakeoff!.z;
    if (!bike.grounded) trace.everAirborne = true;
    trace.maxAirTime = Math.max(trace.maxAirTime, bike.airTime, bike.lastAirTime);
    trace.maxY = Math.max(trace.maxY, bike.y);
  }
  return trace;
}

const field = (p: Profile): HeightField => extrude(p);
const flat: Profile = () => 0;

// Table como el primero del trail Flow: 1,2 m de alto, subida de 3,5 m.
const TABLE_START = 10;
const TABLE = { rise: 3.5, height: 1.2, top: 4, landing: 8 };

describe('despegue físico', () => {
  it('un table a 11 m/s despega sin pulsar nada', () => {
    const bike = new Bike(field(table(TABLE_START, TABLE)));
    bike.reset(0, 0, 0, 11);
    const t = simulate(bike, 3);

    expect(t.takeoffZ).not.toBeNull();
    // Despega en la parte convexa de la subida (el labio), no antes ni en la meseta.
    expect(t.takeoffZ!).toBeGreaterThan(TABLE_START + TABLE.rise * 0.5);
    expect(t.takeoffZ!).toBeLessThan(TABLE_START + TABLE.rise);
    expect(bike.lastTakeoff!.cause).toBe('cresta');
    // Un vuelo de verdad, no un saltito de un frame.
    expect(t.maxAirTime).toBeGreaterThan(0.4);
    expect(bike.grounded).toBe(true);
  });

  it('una loma suave a 11 m/s no despega', () => {
    // 0,5 m de alto en 20 m: curvatura máxima ~0,025 1/m, v²·κ ≈ 3 < g
    const bike = new Bike(field(hill(10, 20, 0.5)));
    bike.reset(0, 0, 0, 11);
    const t = simulate(bike, 3);
    expect(t.everAirborne).toBe(false);
  });

  it('no despega en un cambio de pendiente que forma un valle', () => {
    // Llano y luego cuesta abajo es cresta; cuesta abajo y luego llano es valle.
    const valley: Profile = (s) => (s < 20 ? -0.3 * s : -6);
    const bike = new Bike(field(valley));
    bike.reset(0, 0, 0, 15);
    expect(simulate(bike, 2.5).everAirborne).toBe(false);
  });

  it('el umbral es v² / R = g en una cresta de radio R', () => {
    // Parábola h = -s²/(2R): en la cima κ = 1/R. Con R = 10, v crítica ≈ 9,9 m/s.
    const R = 10;
    const crest = field((s) => (-s * s) / (2 * R));

    const slow = new Bike(crest);
    slow.reset(0, 0, 0, 9.5);
    expect(simulate(slow, 1).everAirborne).toBe(false);

    const fast = new Bike(crest);
    fast.reset(0, 0, 0, 10.5);
    expect(simulate(fast, 1).everAirborne).toBe(true);
  });
});

describe('salto con Espacio', () => {
  it('en llano despega al pulsar y vuelve al suelo', () => {
    const bike = new Bike(field(flat));
    bike.reset(0, 0, 0, 8);
    let first = true;
    const t = simulate(bike, 2, () => {
      const jump = first;
      first = false;
      return { ...NO_INPUT, jump };
    });
    expect(bike.lastTakeoff!.cause).toBe('salto');
    // Tiempo de vuelo balístico ≈ 2·v/g
    expect(t.maxAirTime).toBeCloseTo((2 * params.jumpImpulse) / params.gravity, 1);
    expect(bike.grounded).toBe(true);
  });

  it('pulsado en el labio suma un impulso extra al despegue', () => {
    const plain = new Bike(field(table(TABLE_START, TABLE)));
    plain.reset(0, 0, 0, 11);
    const tPlain = simulate(plain, 3);

    const boosted = new Bike(field(table(TABLE_START, TABLE)));
    boosted.reset(0, 0, 0, 11);
    // Pulsa Espacio en el primer paso en que la subida ya es convexa.
    let pressed = false;
    const tBoost = simulate(boosted, 3, (b) => {
      const jump = !pressed && b.grounded && b.z > TABLE_START + TABLE.rise * 0.5;
      if (jump) pressed = true;
      return { ...NO_INPUT, jump };
    });

    expect(boosted.lastTakeoff!.cause).toMatch(/salto/);
    expect(tBoost.maxY).toBeGreaterThan(tPlain.maxY + 0.3);
    expect(tBoost.maxAirTime).toBeGreaterThan(tPlain.maxAirTime);
  });

  it('si coincide con un despegue por cresta, el impulso se suma a esa velocidad', () => {
    const R = 10;
    const crest = field((s) => (-s * s) / (2 * R));
    const bike = new Bike(crest);
    bike.reset(0, 0, 0, 10.5);
    bike.step(DT, { ...NO_INPUT, jump: true });
    expect(bike.lastTakeoff!.cause).toBe('cresta+salto');
    // En la cima la normal es vertical: vy ≈ impulso - g·dt
    expect(bike.vy).toBeCloseTo(params.jumpImpulse - params.gravity * DT, 3);
  });
});

describe('suelo', () => {
  it('cuesta abajo acelera solo y el freno lo para', () => {
    const bike = new Bike(field(grade(0.12)));
    bike.reset(0, 0, 0, 0);
    simulate(bike, 3);
    const v = bike.speed;
    expect(v).toBeGreaterThan(2.5);

    simulate(bike, 3, () => ({ ...NO_INPUT, brake: true }));
    expect(bike.speed).toBe(0);
  });

  it('en llano y sin pedaleo no acelera', () => {
    const bike = new Bike(field(flat));
    bike.reset(0, 0, 0, 5);
    simulate(bike, 2);
    expect(bike.speed).toBeLessThan(5);
  });

  it('la bici se queda pegada al suelo en una bajada combinada', () => {
    const bike = new Bike(field(sum(grade(0.12), hill(20, 25, 0.4))));
    bike.reset(0, 0, 0, 6);
    for (let i = 0; i < 300; i++) {
      bike.step(DT, NO_INPUT);
      expect(bike.y).toBeCloseTo(bike.ground.height(bike.x, bike.z), 6);
    }
  });

  it('la dirección tarda ~steerRamp en llegar al 100 %', () => {
    const bike = new Bike(field(flat));
    bike.reset(0, 0, 0, 5);
    bike.step(DT, { ...NO_INPUT, steer: 1 });
    expect(bike.steer).toBeLessThan(0.2);
    simulate(bike, params.steerRamp + 0.02, () => ({ ...NO_INPUT, steer: 1 }));
    expect(bike.steer).toBe(1);
  });
});
