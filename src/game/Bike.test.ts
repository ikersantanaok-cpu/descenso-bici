import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { grade, hill, rollers, sum, table, type Profile } from '../world/profiles';
import { extrude } from '../world/TestTrack';
import { Bike, NO_INPUT, wrapAngle, type BikeInput } from './Bike';
import { params, type BikeParams } from './params';

const DT = 1 / 60;

interface Trace {
  takeoffZ: number | null;
  takeoffs: number;
  maxAirTime: number;
  everAirborne: boolean;
  maxY: number;
}

/** Simula `seconds` segundos; `inputAt` decide la entrada en cada paso. */
function simulate(bike: Bike, seconds: number, inputAt: (b: Bike) => BikeInput = () => NO_INPUT): Trace {
  const trace: Trace = { takeoffZ: null, takeoffs: 0, maxAirTime: 0, everAirborne: false, maxY: -Infinity };
  for (let i = 0; i < seconds / DT; i++) {
    const wasGrounded = bike.grounded;
    bike.step(DT, inputAt(bike));
    if (wasGrounded && !bike.grounded) {
      trace.takeoffs++;
      if (trace.takeoffZ === null) trace.takeoffZ = bike.lastTakeoff!.z;
    }
    if (!bike.grounded) trace.everAirborne = true;
    trace.maxAirTime = Math.max(trace.maxAirTime, bike.airTime, bike.lastAirTime);
    trace.maxY = Math.max(trace.maxY, bike.y);
  }
  return trace;
}

const field = (p: Profile): HeightField => extrude(p);
const flat: Profile = () => 0;
const withParams = (over: Partial<BikeParams>): BikeParams => ({ ...params, ...over });

// Table como el primero del trail Flow: 1,2 m de alto, subida de 3,5 m.
const TABLE_START = 10;
const TABLE = { rise: 3.5, height: 1.2, top: 4, landing: 8 };

describe('despegue físico', () => {
  it('un table a 11 m/s despega sin pulsar nada y aterriza limpio', () => {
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
    expect(bike.crashed).toBeNull();
  });

  it('una loma suave a 11 m/s no despega', () => {
    // 0,5 m de alto en 20 m: curvatura máxima ~0,025 1/m, v²·κ ≈ 3 < g
    const bike = new Bike(field(hill(10, 20, 0.5)));
    bike.reset(0, 0, 0, 11);
    expect(simulate(bike, 3).everAirborne).toBe(false);
  });

  it('no despega en un cambio de pendiente que forma un valle', () => {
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

describe('rollers de Flow (0,8 m × 16 m en un tramo al 3 %)', () => {
  const ROLLERS_START = 20;
  const ROLLERS_END = ROLLERS_START + 3 * 16;
  const rollerField = field(sum(grade(0.03), rollers(ROLLERS_START, 3, 16, 0.8)));
  const pump = (): BikeInput => ({ ...NO_INPUT, crouch: true });

  /** Recorre los tres rollers desde 10 m antes y devuelve despegues y velocidad a la salida. */
  function ride(entrySpeed: number, inputAt: (b: Bike) => BikeInput) {
    const bike = new Bike(rollerField);
    bike.reset(0, ROLLERS_START - 10, 0, entrySpeed);
    let takeoffs = 0;
    let maxSpeed = 0;
    for (let i = 0; i < 20 / DT && bike.z < ROLLERS_END + 2; i++) {
      const was = bike.grounded;
      bike.step(DT, inputAt(bike));
      if (was && !bike.grounded) takeoffs++;
      maxSpeed = Math.max(maxSpeed, bike.totalSpeed);
    }
    return { takeoffs, exitSpeed: bike.totalSpeed, maxSpeed, crashed: bike.crashed };
  }

  it('a velocidad normal (36 km/h) con pump mantenido se ruedan sin despegar', () => {
    const r = ride(10, pump);
    expect(r.takeoffs).toBe(0);
    expect(r.crashed).toBeNull();
  });

  it('el pump hace salir más rápido que sin pump', () => {
    const withPump = ride(10, pump);
    const without = ride(10, () => NO_INPUT);
    expect(withPump.exitSpeed).toBeGreaterThan(without.exitSpeed + 0.5);
    // Sin pump, en un tramo casi llano, los rollers frenan.
    expect(without.exitSpeed).toBeLessThan(10);
  });

  it('llegando claramente más rápido (54 km/h) sí despegan', () => {
    // El umbral en la cresta es ~45 km/h, pero subiendo el primer roller se pierden ~5 km/h.
    expect(ride(15, () => NO_INPUT).takeoffs).toBeGreaterThan(0);
    expect(ride(15, pump).takeoffs).toBeGreaterThan(0);
  });

  it('el pump no hace nada en pendiente uniforme', () => {
    const a = new Bike(field(grade(0.12)));
    a.reset(0, 0, 0, 5);
    simulate(a, 3, () => ({ ...NO_INPUT, crouch: true }));
    expect(a.pumping).toBe(false);
  });
});

describe('agacharse', () => {
  it('reduce la resistencia del aire: en bajada vas más rápido agachado', () => {
    const up = new Bike(field(grade(0.12)));
    up.reset(0, 0, 0, 0);
    simulate(up, 10);
    const down = new Bike(field(grade(0.12)));
    down.reset(0, 0, 0, 0);
    simulate(down, 10, () => ({ ...NO_INPUT, crouch: true }));
    expect(down.speed).toBeGreaterThan(up.speed + 0.3);
  });
});

describe('salto con Espacio', () => {
  it('en llano despega al pulsar y vuelve al suelo sin caerse', () => {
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
    expect(bike.crashed).toBeNull();
  });

  it('pulsado en el labio suma un impulso extra al despegue', () => {
    const plain = new Bike(field(table(TABLE_START, TABLE)));
    plain.reset(0, 0, 0, 11);
    const tPlain = simulate(plain, 3);

    const boosted = new Bike(field(table(TABLE_START, TABLE)));
    boosted.reset(0, 0, 0, 11);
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

describe('coyote time y buffer de salto', () => {
  /** Despega de la cresta de radio 10 a 10,5 m/s y devuelve la bici ya en el aire. */
  function offCrest(): Bike {
    const R = 10;
    const bike = new Bike(field((s) => (-s * s) / (2 * R)));
    bike.reset(0, 0, 0, 10.5);
    bike.step(DT, NO_INPUT);
    expect(bike.grounded).toBe(false);
    expect(bike.lastTakeoff!.cause).toBe('cresta');
    return bike;
  }

  it('Espacio justo después de salir de la cresta (dentro de 0,1 s) todavía salta', () => {
    const bike = offCrest();
    simulate(bike, 0.05);
    const vyBefore = bike.vy;
    bike.step(DT, { ...NO_INPUT, jump: true });
    expect(bike.lastTakeoff!.cause).toBe('cresta+salto');
    expect(bike.vy).toBeGreaterThan(vyBefore + params.jumpImpulse * 0.9);
  });

  it('pasado el coyote time, Espacio en el aire ya no salta', () => {
    const bike = offCrest();
    simulate(bike, 0.15);
    const vyBefore = bike.vy;
    bike.step(DT, { ...NO_INPUT, jump: true });
    expect(bike.lastTakeoff!.cause).toBe('cresta');
    expect(bike.vy).toBeLessThan(vyBefore);
  });

  /** Salto en llano; pulsa otra vez Espacio `before` segundos antes de aterrizar. */
  function rejump(before: number): Bike {
    const bike = new Bike(field(flat));
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    const flight = (2 * params.jumpImpulse) / params.gravity;
    let t = DT;
    let pressed = false;
    // vuela hasta aterrizar, y un poco más para ver si sale el segundo salto
    while (t < flight + 0.1) {
      const press = !pressed && t >= flight - before;
      if (press) pressed = true;
      bike.step(DT, { ...NO_INPUT, jump: press });
      t += DT;
    }
    return bike;
  }

  it('Espacio poco antes de aterrizar (buffer de 0,1 s) salta al tocar el suelo', () => {
    const bike = rejump(0.06);
    expect(bike.landings).toBe(1);
    expect(bike.grounded).toBe(false);
    expect(bike.lastTakeoff!.cause).toBe('salto');
  });

  it('Espacio demasiado pronto (0,3 s antes) no se guarda', () => {
    const bike = rejump(0.3);
    expect(bike.landings).toBe(1);
    expect(bike.grounded).toBe(true);
  });
});

describe('control en el aire y aterrizaje', () => {
  // Salto largo en llano para tener tiempo de girar: impulso de 8 m/s → ~1,6 s en el aire.
  const big = withParams({ jumpImpulse: 8 });

  function airJump(inputAt: (b: Bike, airT: number) => BikeInput, pp: BikeParams = big): Bike {
    const bike = new Bike(field(flat), pp);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    let airT = DT;
    for (let i = 0; i < 3 / DT && !bike.grounded; i++) {
      bike.step(DT, inputAt(bike, airT));
      airT += DT;
    }
    return bike;
  }

  it('sin tocar nada aterriza limpio', () => {
    const bike = airJump(() => NO_INPUT);
    expect(bike.grounded).toBe(true);
    expect(bike.crashed).toBeNull();
  });

  it('con S mantenida todo el salto (morro arriba) se cae por cabeceo', () => {
    const bike = airJump(() => ({ ...NO_INPUT, back: true }));
    expect(bike.crashed).toBe('cabeceo');
    expect(Math.abs(bike.lastLanding!.pitchError)).toBeGreaterThan(params.landCrashPitch);
  });

  it('con W mantenida todo el salto (morro abajo) se cae por cabeceo', () => {
    const bike = airJump(() => ({ ...NO_INPUT, forward: true }));
    expect(bike.crashed).toBe('cabeceo');
    // 1,6 s de W gira más de media vuelta, así que el ángulo puede salir "por el otro lado".
    expect(Math.abs(bike.lastLanding!.pitchError)).toBeGreaterThan(params.landCrashPitch);
  });

  it('la predicción de aterrizaje coincide con el aterrizaje real', () => {
    const bike = new Bike(field(table(TABLE_START, TABLE)));
    bike.reset(0, 0, 0, 11);
    while (bike.grounded) bike.step(DT, NO_INPUT);
    const pred = bike.predictLanding()!;
    let t = 0;
    while (!bike.grounded) {
      bike.step(DT, NO_INPUT);
      t += DT;
    }
    expect(t).toBeCloseTo(pred.t, 1);
    expect(bike.z).toBeCloseTo(pred.z, 0);
  });

  it('W y S cambian el cabeceo del cuerpo, no la trayectoria', () => {
    const a = airJump((_b, t) => (t < 0.3 ? { ...NO_INPUT, forward: true } : NO_INPUT));
    const b = airJump(() => NO_INPUT);
    expect(a.z).toBeCloseTo(b.z, 6);
  });

  it('media vuelta (180°) es caída por rumbo', () => {
    let turned = 0;
    const bike = airJump((b) => {
      turned = Math.abs(b.airSpin);
      return { ...NO_INPUT, steer: turned < Math.PI ? 1 : 0 };
    });
    expect(bike.crashed).toBe('rumbo');
  });

  it('un 360° completo aterriza limpio', () => {
    const bike = airJump((b) => ({ ...NO_INPUT, steer: Math.abs(b.airSpin) < 2 * Math.PI ? 1 : 0 }));
    expect(bike.crashed).toBeNull();
    expect(Math.abs(bike.lastLanding!.yawError)).toBeLessThan(params.landCleanYaw);
  });

  it('girada menos de 35° aterriza y se endereza hacia la dirección de avance', () => {
    // D durante 0,1 s: con la rampa y la amortiguación sigue girando un poco al soltar.
    // Sin la ayuda de rumbo, para medir el error tal cual.
    const noAssist = withParams({ jumpImpulse: 8, airYawAutoLevel: 0 });
    const bike = airJump((_b, t) => ({ ...NO_INPUT, steer: t < 0.1 ? 1 : 0 }), noAssist);
    expect(bike.crashed).toBeNull();
    expect(Math.abs(bike.lastLanding!.yawError)).toBeGreaterThan(15);
    // Iba recta hacia +Z: después de aterrizar sigue hacia +Z.
    expect(Math.abs(wrapAngle(bike.yaw))).toBeLessThan(0.01);
  });

  it('sin A/D, un rumbo un poco torcido se endereza solo antes de aterrizar', () => {
    const bike = airJump((_b, t) => ({ ...NO_INPUT, steer: t < 0.1 ? 1 : 0 }));
    expect(bike.crashed).toBeNull();
    expect(Math.abs(bike.lastLanding!.yawError)).toBeLessThan(5);
  });

  it('la ayuda de rumbo no salva una media vuelta', () => {
    const bike = airJump((b) => ({ ...NO_INPUT, steer: Math.abs(b.airSpin) < Math.PI ? 1 : 0 }));
    expect(bike.crashed).toBe('rumbo');
  });

  it('una caída deja la bici quieta hasta reset()', () => {
    const bike = airJump(() => ({ ...NO_INPUT, back: true }));
    const z = bike.z;
    simulate(bike, 1);
    expect(bike.z).toBe(z);
    bike.reset(0, 0, 0);
    expect(bike.crashed).toBeNull();
  });
});

describe('suelo', () => {
  it('cuesta abajo acelera solo y el freno lo para', () => {
    const bike = new Bike(field(grade(0.12)));
    bike.reset(0, 0, 0, 0);
    simulate(bike, 3);
    expect(bike.speed).toBeGreaterThan(2.5);

    simulate(bike, 3, () => ({ ...NO_INPUT, back: true }));
    expect(bike.speed).toBe(0);
  });

  it('en llano y sin pedaleo no acelera, ni con W', () => {
    const bike = new Bike(field(flat));
    bike.reset(0, 0, 0, 5);
    simulate(bike, 2, () => ({ ...NO_INPUT, forward: true }));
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

  it('el giro máximo baja al subir la velocidad', () => {
    const turnAfter = (v: number) => {
      const bike = new Bike(field(flat));
      bike.reset(0, 0, 0, v);
      simulate(bike, 0.5, () => ({ ...NO_INPUT, steer: 1 }));
      return Math.abs(bike.yaw);
    };
    expect(turnAfter(5)).toBeGreaterThan(turnAfter(15) * 1.3);
  });
});

describe('teclas mantenidas desde el suelo', () => {
  const big = withParams({ jumpImpulse: 8 });

  /** Salta en llano con `held` pulsado desde antes del despegue y lo mantiene todo el vuelo. */
  function jumpHolding(held: Partial<BikeInput>, after?: (b: Bike, t: number) => BikeInput): Bike {
    const bike = new Bike(field(flat), big);
    bike.reset(0, 0, 0, 10);
    simulate(bike, 0.3, () => ({ ...NO_INPUT, ...held }));
    bike.step(DT, { ...NO_INPUT, ...held, jump: true });
    let t = DT;
    for (let i = 0; i < 3 / DT && !bike.grounded; i++) {
      bike.step(DT, after ? after(bike, t) : { ...NO_INPUT, ...held });
      t += DT;
    }
    return bike;
  }

  it('saltar con W pulsada no pone la bici de morro', () => {
    const bike = jumpHolding({ forward: true });
    expect(bike.crashed).toBeNull();
    expect(Math.abs(bike.lastLanding!.pitchError)).toBeLessThan(10);
  });

  it('saltar con S pulsada (frenando) no levanta el morro', () => {
    const bike = jumpHolding({ back: true });
    expect(bike.crashed).toBeNull();
  });

  it('saltar en plena curva con D pulsada y soltarla en los primeros 0,3 s apenas gira la bici', () => {
    const bike = jumpHolding({ steer: 1 }, (_b, t) => ({ ...NO_INPUT, steer: t < 0.3 ? 1 : 0 }));
    expect(bike.crashed).toBeNull();
    expect(bike.lastLanding!.zone).toBe('limpio');
    expect(Math.abs(bike.lastLanding!.yawError)).toBeLessThan(15);
  });

  it('D mantenida desde el suelo todo el vuelo sí gira (desde airHeldYawDelay): es el 360', () => {
    const bike = jumpHolding({ steer: 1 });
    expect(Math.abs(bike.airSpin)).toBeGreaterThan(Math.PI);
  });

  it('despegar en una cresta girando un poco con A no tira la bici', () => {
    const bike = new Bike(field(table(TABLE_START, TABLE)));
    bike.reset(0, 0, 0, 11);
    const tr = simulate(bike, 3, () => ({ ...NO_INPUT, steer: -0.3 }));
    expect(tr.everAirborne).toBe(true);
    expect(bike.crashed).toBeNull();
  });

  it('soltar y volver a pulsar en el aire sí gira', () => {
    // D mantenida, suelta a los 0,1 s y vuelta a pulsar de 0,2 a 0,5 s.
    const bike = jumpHolding({ steer: 1 }, (_b, t) => ({ ...NO_INPUT, steer: t < 0.1 || (t > 0.2 && t < 0.5) ? 1 : 0 }));
    expect(Math.abs(bike.airSpin)).toBeGreaterThan(60 * (Math.PI / 180));
  });

  it('al despegar se mantiene la dirección del suelo para cuando aterrices', () => {
    const bike = jumpHolding({ steer: 1 });
    expect(bike.steer).toBe(1);
  });
});
