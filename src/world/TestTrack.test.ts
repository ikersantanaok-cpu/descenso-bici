import { describe, expect, it } from 'vitest';
import { Bike, NO_INPUT, type BikeInput } from '../game/Bike';
import { TEST_TRACK, createTestTrack } from './TestTrack';

const T = TEST_TRACK;
const ROLLERS_FROM = T.rollers.start;
const ROLLERS_TO = T.rollers.start + T.rollers.count * T.rollers.length;

interface Run {
  time: number;
  maxKmh: number;
  rollerEntryKmh: number;
  takeoffs: { z: number; kmh: number; air: number }[];
  crashed: string | null;
  endZ: number;
}

/** Baja la pista recta con la entrada dada y apunta cada despegue. */
function run(input: BikeInput, log: string): Run {
  const bike = new Bike(createTestTrack());
  bike.reset(T.start.x, T.start.z, T.start.yaw);
  const r: Run = { time: 0, maxKmh: 0, rollerEntryKmh: 0, takeoffs: [], crashed: null, endZ: 0 };
  while (bike.z < T.length - 5 && r.time < 60 && !bike.crashed) {
    const wasGrounded = bike.grounded;
    const prevZ = bike.z;
    bike.step(1 / 60, input);
    r.time += 1 / 60;
    if (prevZ < ROLLERS_FROM && bike.z >= ROLLERS_FROM) r.rollerEntryKmh = bike.totalSpeed * 3.6;
    if (wasGrounded && !bike.grounded) r.takeoffs.push({ z: bike.z, kmh: bike.speed * 3.6, air: 0 });
    if (!wasGrounded && bike.grounded) r.takeoffs[r.takeoffs.length - 1].air = bike.lastAirTime;
    r.maxKmh = Math.max(r.maxKmh, bike.totalSpeed * 3.6);
  }
  r.crashed = bike.crashed;
  r.endZ = bike.z;
  console.log(
    `${log}: final en ${r.time.toFixed(1)} s, máx ${r.maxKmh.toFixed(0)} km/h, ` +
      `entrada a rollers ${r.rollerEntryKmh.toFixed(0)} km/h, caída: ${r.crashed ?? 'no'}\n` +
      r.takeoffs.map((k) => `  despegue z=${k.z.toFixed(1)} a ${k.kmh.toFixed(0)} km/h, ${k.air.toFixed(2)} s`).join('\n'),
  );
  return r;
}

const inZone = (z: number, from: number, to: number) => z > from && z < to;

describe('pista de pruebas', () => {
  it('bajando recto sin tocar nada se llega al final y solo se despega en los tables', () => {
    const r = run(NO_INPUT, 'sin tocar nada');
    expect(r.crashed).toBeNull();
    expect(r.endZ).toBeGreaterThan(T.length - 5);
    // La loma suave y los rollers no despegan
    expect(r.takeoffs.some((k) => inZone(k.z, T.hill.start, T.hill.start + T.hill.length))).toBe(false);
    expect(r.takeoffs.some((k) => inZone(k.z, ROLLERS_FROM, ROLLERS_TO))).toBe(false);
    // Los dos tables despegan con un vuelo de verdad
    const t1 = T.table1.start;
    const t2 = T.table2.start;
    expect(r.takeoffs.some((k) => inZone(k.z, t1, t1 + T.table1.rise) && k.air > 0.4)).toBe(true);
    expect(r.takeoffs.some((k) => inZone(k.z, t2, t2 + T.table2.rise) && k.air > 0.4)).toBe(true);
  });

  describe('saltar un table a ~40 km/h sin tocar W/S aterriza limpio', () => {
    // Antes, sin W/S la bici se alineaba con la velocidad, que al caer apunta muy abajo,
    // y llegaba de morro (hasta -20° de error con Espacio en el labio).
    const jumpTable = (t: typeof T.table1, jumpAtLip: boolean) => {
      const bike = new Bike(createTestTrack());
      bike.reset(0, t.start - 6, 0, 40 / 3.6);
      let pressed = false;
      // Hasta el aterrizaje del vuelo de verdad (en el labio puede haber antes un roce de un fotograma).
      for (let i = 0; i < 600 && !(bike.lastLanding && bike.lastLanding.airTime > 0.3); i++) {
        const jump = jumpAtLip && !pressed && bike.grounded && bike.z > t.start + t.rise * 0.5;
        if (jump) pressed = true;
        bike.step(1 / 60, { ...NO_INPUT, jump });
      }
      return bike;
    };

    for (const [name, t] of [
      ['table 1', T.table1],
      ['table 2', T.table2],
    ] as const) {
      it(`${name}, rodando`, () => {
        const bike = jumpTable(t, false);
        expect(bike.lastLanding!.airTime).toBeGreaterThan(0.8);
        expect(bike.crashed).toBeNull();
        expect(Math.abs(bike.lastLanding!.pitchError)).toBeLessThan(15);
      });

      it(`${name}, con Espacio en el labio (vuelo largo)`, () => {
        const bike = jumpTable(t, true);
        expect(bike.lastLanding!.airTime).toBeGreaterThan(1.5);
        expect(bike.crashed).toBeNull();
        expect(Math.abs(bike.lastLanding!.pitchError)).toBeLessThan(10);
      });
    }
  });

  it('con Shift mantenido todo el rato (pump en los rollers) tampoco despegan los rollers', () => {
    const r = run({ ...NO_INPUT, crouch: true }, 'con Shift mantenido');
    expect(r.crashed).toBeNull();
    expect(r.takeoffs.some((k) => inZone(k.z, ROLLERS_FROM, ROLLERS_TO))).toBe(false);
  });
});
