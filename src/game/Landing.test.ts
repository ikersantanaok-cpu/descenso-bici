import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { landingZone } from './Landing';
import { params, type BikeParams } from './params';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const err = (pitch: number, roll: number, yaw: number) => ({ pitch, roll, yaw });

describe('landingZone (umbrales)', () => {
  it('por debajo de los umbrales limpios es limpio y no pierde velocidad', () => {
    const r = landingZone(err(params.landCleanPitch, -params.landCleanRoll, params.landCleanYaw), params);
    expect(r.zone).toBe('limpio');
    expect(r.speedLoss).toBe(0);
  });

  it('90° de rumbo es sucio, nunca caída', () => {
    const r = landingZone(err(0, 0, 90), params);
    expect(r.zone).toBe('sucio');
    expect(r.axis).toBe('rumbo');
    expect(r.speedLoss).toBeGreaterThan(0);
    expect(r.speedLoss).toBeLessThan(params.landDirtySpeedLoss);
  });

  it('solo es caída por encima de los umbrales de caída', () => {
    expect(landingZone(err(0, 0, params.landCrashYaw - 1), params).zone).toBe('sucio');
    expect(landingZone(err(0, 0, params.landCrashYaw + 1), params).zone).toBe('caida');
    expect(landingZone(err(0, 0, -params.landCrashYaw - 1), params).axis).toBe('rumbo');
    expect(landingZone(err(params.landCrashPitch - 1, 0, 0), params).zone).toBe('sucio');
    expect(landingZone(err(params.landCrashPitch + 1, 0, 0), params).axis).toBe('cabeceo');
    expect(landingZone(err(0, params.landCrashRoll - 1, 0), params).zone).toBe('sucio');
    expect(landingZone(err(0, -params.landCrashRoll - 1, 0), params).axis).toBe('lateral');
  });

  it('la pérdida de velocidad crece con el error, hasta landDirtySpeedLoss', () => {
    const loss = (yaw: number) => landingZone(err(0, 0, yaw), params).speedLoss;
    expect(loss(50)).toBeLessThan(loss(80));
    expect(loss(80)).toBeLessThan(loss(105));
    expect(loss(params.landCrashYaw)).toBeCloseTo(params.landDirtySpeedLoss, 6);
  });

  it('los umbrales son parámetros', () => {
    const strict: BikeParams = { ...params, landCrashYaw: 60 };
    expect(landingZone(err(0, 0, 90), strict).zone).toBe('caida');
    const lax: BikeParams = { ...params, landCleanYaw: 95 };
    expect(landingZone(err(0, 0, 90), lax).zone).toBe('limpio');
  });

  it('los restos de un truco ensucian, pero no llevan a caída', () => {
    expect(landingZone(err(0, 0, 0), params, err(0, 50, 0)).zone).toBe('sucio');
    const r = landingZone(err(0, 0, 0), params, err(0, 120, 120));
    expect(r.zone).toBe('sucio');
    expect(r.severity).toBe(1);
    // Una caída de la bici sigue siendo caída, haya truco o no.
    expect(landingZone(err(0, 0, 150), params, err(0, 10, 0)).zone).toBe('caida');
  });
});

describe('aterrizajes de la Bike en 3 zonas', () => {
  // Salto largo en llano: impulso de 8 m/s → ~1,6 s en el aire. Sin ayuda de rumbo, para fijar el error.
  const big: BikeParams = { ...params, jumpImpulse: 8, airYawAutoLevel: 0 };
  const flat: HeightField = { height: () => 0 };

  /** Salta en `ground` a 8 m/s, pone el cuerpo con `yawOffset` grados y aterriza sin tocar nada. */
  function landWithYaw(yawOffset: number, ground: HeightField = flat, pp: BikeParams = big): Bike {
    const bike = new Bike(ground, pp);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    bike.bodyYaw = yawOffset * DEG;
    for (let i = 0; i < 3 / DT && !bike.grounded; i++) bike.step(DT, NO_INPUT);
    return bike;
  }

  it('un 180 que se queda en 90 es sucio: sigue rodando, sin reinicio', () => {
    const bike = landWithYaw(90);
    expect(bike.grounded).toBe(true);
    expect(bike.crashed).toBeNull();
    expect(bike.lastLanding!.zone).toBe('sucio');
    expect(bike.lastLanding!.yawError).toBeCloseTo(90, 0);
    // Sigue hacia donde iba (+Z), aunque el cuerpo esté de lado.
    expect(Math.abs(bike.yaw)).toBeLessThan(0.01);
    expect(Math.abs(bike.slideYaw)).toBeGreaterThan(80 * DEG);
  });

  it('tras un sucio, la bici se alinea con la velocidad en landRealignTime y pierde velocidad', () => {
    const clean = landWithYaw(0);
    const dirty = landWithYaw(90);
    expect(clean.lastLanding!.zone).toBe('limpio');
    const v0 = dirty.speed;
    for (let t = 0; t < big.landRealignTime - 0.05; t += DT) {
      clean.step(DT, NO_INPUT);
      dirty.step(DT, NO_INPUT);
    }
    expect(Math.abs(dirty.slideYaw)).toBeGreaterThan(0); // todavía derrapando
    for (let t = 0; t < 0.1; t += DT) {
      clean.step(DT, NO_INPUT);
      dirty.step(DT, NO_INPUT);
    }
    expect(dirty.slideYaw).toBe(0);
    expect(Math.abs(dirty.bodyYaw - dirty.yaw)).toBeLessThan(1e-9);
    // Pierde la fracción prevista respecto al limpio (la rodadura frena igual a los dos).
    const loss = dirty.lastLanding!.speedLoss;
    expect(loss).toBeGreaterThan(0.2);
    expect(dirty.speed / clean.speed).toBeCloseTo(1 - loss, 1);
    expect(dirty.speed).toBeGreaterThan(0.5 * v0);
  });

  it('aterrizar de espaldas (más de landCrashYaw) es caída por rumbo', () => {
    const bike = landWithYaw(150);
    expect(bike.crashed).toBe('rumbo');
    expect(bike.lastLanding!.zone).toBe('caida');
  });

  it('con landCrashYaw más bajo, 90° pasa a ser caída', () => {
    const bike = landWithYaw(90, flat, { ...big, landCrashYaw: 80 });
    expect(bike.crashed).toBe('rumbo');
  });

  /** Llano hasta z = 10 y, a partir de ahí, inclinado de lado `deg` grados (en x = 0 sigue a altura 0). */
  const sideSlope = (deg: number): HeightField => ({
    height: (x, z) => (z < 10 ? 0 : Math.tan(deg * DEG) * x * Math.min(1, (z - 10) / 0.5)),
  });

  // Sin nivelado lateral en el aire (airRollAutoLevel = 0) la bici cae vertical: así se fija el error.
  const upright: BikeParams = { ...big, airRollAutoLevel: 0 };

  it('vertical sobre un suelo inclinado de lado 50° es sucio por lateral', () => {
    const bike = landWithYaw(0, sideSlope(50), upright);
    expect(bike.lastLanding!.zone).toBe('sucio');
    // Con rumbo 0 la derecha es -X: este suelo sube hacia la izquierda de la bici.
    expect(bike.lastLanding!.rollError).toBeCloseTo(-50, 0);
    expect(bike.crashed).toBeNull();
  });

  it('vertical con más de landCrashRoll de inclinación lateral es caída', () => {
    const bike = landWithYaw(0, sideSlope(75), upright);
    expect(bike.crashed).toBe('lateral');
  });

  it('en el aire la bici se inclina hacia el peralte donde va a caer: un peralte de 50° es limpio', () => {
    const bike = landWithYaw(0, sideSlope(50));
    expect(bike.lastLanding!.zone).toBe('limpio');
    expect(Math.abs(bike.lastLanding!.rollError)).toBeLessThan(10);
    expect(bike.lastLanding!.pitchError).toBeCloseTo(0, 0);
  });

  it('con el nivelado lateral, 75° de peralte ya no es caída', () => {
    const bike = landWithYaw(0, sideSlope(75));
    expect(bike.crashed).toBeNull();
  });

  it('el cuerpo se inclina en el aire hacia el lado bajo del peralte', () => {
    const bike = new Bike(sideSlope(50), big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    for (let i = 0; i < 1.2 / DT && !bike.grounded; i++) bike.step(DT, NO_INPUT);
    expect(bike.grounded).toBe(false);
    // El suelo sube hacia la izquierda de la bici (+X): se tumba a la derecha (roll +).
    expect(bike.bodyRoll).toBeGreaterThan(25 * DEG);
    // El modelo lo ve: el "arriba" se va hacia la derecha de la bici (-X con rumbo 0).
    expect(bike.up.x).toBeLessThan(-0.35);
  });

  it('un peralte suave (20°) es limpio', () => {
    const bike = landWithYaw(0, sideSlope(20));
    expect(bike.lastLanding!.zone).toBe('limpio');
  });
});
