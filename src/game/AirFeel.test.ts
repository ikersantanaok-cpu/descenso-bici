import { describe, expect, it } from 'vitest';
import { poseTarget, riderDrop, stepPose } from '../render/riderPose';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT, type BikeInput } from './Bike';
import { params, renderParams, type BikeParams } from './params';

const DT = 1 / 60;
const flat: HeightField = { height: () => 0 };
const big: BikeParams = { ...params, jumpImpulse: 8 };

/** Salta en llano (sin teclas pulsadas al despegar) y lleva la bici `seconds` por el aire. */
function fly(seconds: number, inputAt: (t: number) => BikeInput, pp: BikeParams = big): Bike {
  const bike = new Bike(flat, pp);
  bike.reset(0, 0, 0, 8);
  bike.step(DT, { ...NO_INPUT, jump: true });
  for (let t = DT; t < seconds && !bike.grounded; t += DT) bike.step(DT, inputAt(t));
  return bike;
}

describe('giro en el aire suavizado', () => {
  const max = big.airYawRate * big.airControl;

  it('con D pulsada el giro arranca con rampa hasta airYawRate', () => {
    const early = fly(0.08, () => ({ ...NO_INPUT, steer: 1 }));
    expect(Math.abs(early.airYawVel)).toBeGreaterThan(0);
    expect(Math.abs(early.airYawVel)).toBeLessThan(0.5 * max);
    const later = fly(big.airYawRampIn + 0.1, () => ({ ...NO_INPUT, steer: 1 }));
    expect(Math.abs(later.airYawVel)).toBeCloseTo(max, 6);
    // D gira a la derecha: el rumbo baja.
    expect(later.airYawVel).toBeLessThan(0);
  });

  it('nunca pasa de airYawRate', () => {
    let peak = 0;
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    for (let i = 0; i < 60; i++) {
      bike.step(DT, { ...NO_INPUT, steer: -1 });
      peak = Math.max(peak, Math.abs(bike.airYawVel));
    }
    expect(peak).toBeLessThanOrEqual(max + 1e-9);
  });

  it('al soltar, el giro se amortigua en vez de pararse en seco', () => {
    const release = big.airYawRampIn + 0.1;
    const justAfter = fly(release + DT * 2, (t) => ({ ...NO_INPUT, steer: t < release ? 1 : 0 }));
    expect(Math.abs(justAfter.airYawVel)).toBeGreaterThan(0.5 * max);
    const settled = fly(release + 0.4, (t) => ({ ...NO_INPUT, steer: t < release ? 1 : 0 }));
    expect(Math.abs(settled.airYawVel)).toBeLessThan(0.05 * max);
  });

  it('con amortiguación alta el giro se para casi al soltar', () => {
    const stiff = { ...big, airYawDamping: 60 };
    const release = big.airYawRampIn + 0.1;
    const b = fly(release + 0.1, (t) => ({ ...NO_INPUT, steer: t < release ? 1 : 0 }), stiff);
    expect(Math.abs(b.airYawVel)).toBeLessThan(0.01 * max);
  });

  it('una A/D pulsada desde el suelo no gira hasta airHeldYawDelay, y luego sí', () => {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, steer: 1, jump: true });
    const before = Math.round(big.airHeldYawDelay / DT) - 2;
    for (let i = 0; i < before; i++) bike.step(DT, { ...NO_INPUT, steer: 1 });
    expect(bike.airYawVel).toBe(0);
    for (let i = 0; i < 10; i++) bike.step(DT, { ...NO_INPUT, steer: 1 });
    expect(bike.airYawVel).toBeLessThan(0);
  });

  it('en el aire se conoce el tiempo hasta tocar suelo, y baja hasta aterrizar', () => {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    bike.step(DT, NO_INPUT);
    const first = bike.timeToLand!;
    expect(first).toBeGreaterThan(1);
    for (let i = 0; i < 30; i++) bike.step(DT, NO_INPUT);
    expect(bike.timeToLand!).toBeCloseTo(first - 30 * DT, 1);
    while (!bike.grounded) bike.step(DT, NO_INPUT);
    expect(bike.timeToLand).toBeNull();
  });
});

describe('pose del piloto en el aire (visual)', () => {
  const rp = renderParams;

  it('en el suelo, pose normal; tras despegar, encogido; poco antes de tocar, estirado', () => {
    expect(poseTarget(true, null, rp)).toBe(0);
    expect(poseTarget(false, 1.0, rp)).toBe(1);
    expect(poseTarget(false, null, rp)).toBe(1);
    expect(poseTarget(false, rp.airExtendLead * 0.5, rp)).toBe(-1);
  });

  it('la pose cambia suave, no de golpe', () => {
    let pose = 0;
    pose = stepPose(pose, 1, DT, rp);
    expect(pose).toBeGreaterThan(0);
    expect(pose).toBeLessThan(0.3);
    for (let i = 0; i < 60; i++) pose = stepPose(pose, 1, DT, rp);
    expect(pose).toBeGreaterThan(0.99);
  });

  it('encogido baja la cabeza airTuckDepth; estirado la sube airExtendHeight', () => {
    expect(riderDrop(0, 1, rp)).toBeCloseTo(rp.airTuckDepth, 9);
    expect(riderDrop(0, -1, rp)).toBeCloseTo(-rp.airExtendHeight, 9);
    expect(riderDrop(1, 0, rp)).toBeCloseTo(rp.crouchDepth, 9);
    expect(riderDrop(0, 0, rp)).toBe(0);
  });
});
