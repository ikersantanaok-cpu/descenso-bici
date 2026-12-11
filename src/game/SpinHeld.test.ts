/**
 * Pieza A del arreglo del H6: el 360 con A/D ya pulsada al despegar. Antes, una A/D pulsada al
 * despegar no hacía nada en todo el vuelo hasta soltarla y volver a pulsarla (giro 0°, sin 360).
 * Ahora empieza a contar tras airHeldYawDelay. W/S siguen bloqueadas hasta soltarlas.
 */
import { describe, expect, it } from 'vitest';
import flow from '../trails/flow.json';
import type { HeightField } from '../world/Ground';
import { buildTrail, isJump, type TrailDef } from '../world/TrailBuilder';
import { buildTrailGround } from '../world/TrailGround';
import { Bike, NO_INPUT } from './Bike';
import { params, trickParams, type BikeParams } from './params';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const flat: HeightField = { height: () => 0 };
/** Salto en llano de ~1,6 s de aire (como un table del Flow con Espacio). */
const big: BikeParams = { ...params, jumpImpulse: 8 };

/**
 * Caso de Iker en llano: rueda con A/D pulsada, salta con Espacio sin soltarla y la mantiene hasta
 * llevar `releaseDeg` grados girados. Devuelve la bici ya aterrizada.
 */
function heldSpin(dir: number, releaseDeg: number, p = big): Bike {
  const bike = new Bike(flat, p);
  bike.reset(0, 0, 0, 8);
  for (let i = 0; i < 20; i++) bike.step(DT, { ...NO_INPUT, steer: dir });
  bike.step(DT, { ...NO_INPUT, steer: dir, jump: true });
  let released = false;
  for (let t = 0; !bike.grounded && t < 4; t += DT) {
    if (Math.abs(bike.airSpin) >= releaseDeg * DEG) released = true;
    bike.step(DT, { ...NO_INPUT, steer: released ? 0 : dir });
  }
  return bike;
}

describe('360 con A/D mantenida desde el despegue (caso de Iker)', () => {
  it('la tecla empieza a girar la bici a los airHeldYawDelay s, no antes', () => {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, steer: -1 });
    bike.step(DT, { ...NO_INPUT, steer: -1, jump: true });
    let first = -1;
    for (let t = DT; t < 1; t += DT) {
      bike.step(DT, { ...NO_INPUT, steer: -1 });
      if (first < 0 && bike.airYawVel !== 0) first = t;
    }
    expect(first).toBeGreaterThan(params.airHeldYawDelay - 2 * DT);
    expect(first).toBeLessThan(params.airHeldYawDelay + 2 * DT);
  });

  it('A y D mantenidas desde el suelo: completa el 360, aterriza limpio y puntúa', () => {
    for (const dir of [-1, 1]) {
      const bike = heldSpin(dir, 290);
      const l = bike.lastLanding!;
      expect(Math.sign(bike.airSpin)).toBe(-dir);
      expect(Math.abs(bike.airSpin) / DEG).toBeGreaterThan(325);
      expect(l.zone).toBe('limpio');
      expect(Math.abs(l.yawError)).toBeLessThan(params.landCleanYaw);
      const r = bike.tricks.lastResult!;
      expect(r.names).toEqual(['spin']);
      expect(r.spins).toBe(1);
      expect(r.points).toBe(Math.round(trickParams.spinBase * r.airMult));
    }
  });

  it('con airHeldYawDelay muy alto vuelve el comportamiento de antes: sin giro', () => {
    const bike = heldSpin(-1, 290, { ...big, airHeldYawDelay: 10 });
    expect(bike.airSpin).toBe(0);
    expect(bike.tricks.lastResult!.spins).toBe(0);
  });

  it('soltar y volver a pulsar sigue funcionando al momento', () => {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, steer: 1, jump: true });
    bike.step(DT, { ...NO_INPUT, steer: 0 });
    bike.step(DT, { ...NO_INPUT, steer: 1 });
    expect(bike.airYawVel).toBeLessThan(0);
  });

  it('W/S pulsadas al despegar siguen sin cabecear hasta soltarlas', () => {
    for (const key of ['forward', 'back'] as const) {
      const a = new Bike(flat, big);
      const b = new Bike(flat, big);
      a.reset(0, 0, 0, 8);
      b.reset(0, 0, 0, 8);
      a.step(DT, { ...NO_INPUT, [key]: true, jump: true });
      b.step(DT, { ...NO_INPUT, jump: true });
      for (let i = 0; i < 40; i++) {
        a.step(DT, { ...NO_INPUT, [key]: true });
        b.step(DT, NO_INPUT);
      }
      // S frena en el paso de suelo y cambia un poco la trayectoria; sin bloqueo serían ~95°.
      expect(Math.abs(a.bodyPitch - b.bodyPitch) / DEG).toBeLessThan(1);
    }
  });
});

describe('giro accidental al salir de una curva con A/D aún pulsada', () => {
  /** Mantiene D `holdAfter` s tras despegar (sin Espacio, ~1 s de aire) y la suelta. */
  function accidental(holdAfter: number): { spin: number; zone: string; yawError: number } {
    const bike = new Bike(flat, { ...params, jumpImpulse: 5 });
    bike.reset(0, 0, 0, 10);
    bike.step(DT, { ...NO_INPUT, steer: 1, jump: true });
    for (let t = 0; !bike.grounded && t < 4; t += DT) bike.step(DT, { ...NO_INPUT, steer: t < holdAfter ? 1 : 0 });
    const l = bike.lastLanding!;
    return { spin: bike.airSpin / DEG, zone: l.zone, yawError: l.yawError };
  }

  it('soltar D hasta 0,35 s después de despegar: aterrizaje limpio (el auto-enderezado lo arregla)', () => {
    for (const hold of [0.1, 0.2, 0.3, 0.35]) {
      const r = accidental(hold);
      expect(r.zone, `${hold} s: ${JSON.stringify(r)}`).toBe('limpio');
    }
  });

  it('mantenerla 0,4 s ya tuerce la bici más de airYawAssistAngle: sucio; 0,6 s, caída', () => {
    expect(accidental(0.4).zone).toBe('sucio');
    expect(accidental(0.6).zone).toBe('caida');
  });
});

describe('360 con A/D mantenida en los saltos del Flow (Espacio en el labio)', () => {
  const def = flow as TrailDef;
  const trail = buildTrail(def);
  const ground = buildTrailGround(trail);
  const jumps = trail.obstacles.filter((o) => isJump(o.def));

  it('en todos los saltos sale el 360 limpio con A mantenida desde antes del labio', () => {
    expect(jumps.length).toBeGreaterThan(0);
    for (const o of jumps) {
      const info = o.table!;
      if (!isJump(o.def)) continue;
      // Mejor punto de soltar para este salto (lo que haría alguien con práctica).
      let best = 0;
      for (let rel = 250; rel <= 330 && best === 0; rel += 10) {
        const bike = new Bike(ground, params);
        const start = trail.pose(info.lipStart + 0.5);
        bike.reset(start.x, start.z, start.yaw, o.def.designSpeed);
        let air = false;
        let pressed = false;
        let released = false;
        for (let i = 0; i < 8 / DT; i++) {
          if (Math.abs(bike.airSpin) >= rel * DEG) released = true;
          // A pulsada en el labio (rodando) y Espacio en cuanto despega (coyote), sin soltar A.
          const steer = !air && bike.grounded ? (i > 10 ? -1 : 0) : released ? 0 : -1;
          bike.step(DT, { ...NO_INPUT, steer, jump: air && !pressed });
          if (air) pressed = true;
          if (!air && !bike.grounded) air = true;
          else if (air && bike.grounded) break;
        }
        if (bike.lastLanding?.zone === 'limpio') best = bike.tricks.lastResult!.spins;
      }
      expect(best, `salto en t ${o.def.t}`).toBe(1);
    }
  });
});

describe('Z / X (tabletop y no-hander) frente a A/D', () => {
  it('en el suelo no hacen nada: misma trayectoria y ninguna pose', () => {
    const a = new Bike(flat, params);
    const b = new Bike(flat, params);
    a.reset(0, 0, 0, 8);
    b.reset(0, 0, 0, 8);
    for (let i = 0; i < 60; i++) {
      a.step(DT, { ...NO_INPUT, steer: 1, tricks: { whip: 0, tabletop: true, noHander: true } });
      b.step(DT, { ...NO_INPUT, steer: 1 });
    }
    expect(a.x).toBe(b.x);
    expect(a.yaw).toBe(b.yaw);
    expect(a.tricks.tabletop).toBe(0);
    expect(a.tricks.noHander).toBe(0);
  });

  it('en el aire no cambian el giro con A/D', () => {
    const run = (poses: boolean) => {
      const bike = new Bike(flat, big);
      bike.reset(0, 0, 0, 8);
      bike.step(DT, { ...NO_INPUT, jump: true });
      for (let i = 0; i < 40; i++) bike.step(DT, { ...NO_INPUT, steer: -1, tricks: { whip: 0, tabletop: poses, noHander: poses } });
      return bike.airSpin;
    };
    expect(run(true)).toBe(run(false));
  });
});
