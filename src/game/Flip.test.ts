import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { params, trickParams, type BikeParams } from './params';
import { NO_TRICKS, scoreJump } from './Tricks';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const flat: HeightField = { height: () => 0 };
const big: BikeParams = { ...params, jumpImpulse: 8 }; // ~1,6 s de aire

/** Salta y mantiene el flip `dir` (+1 ↑ frontflip, -1 ↓ backflip) hasta `releaseDeg` de cabeceo dado. */
function flipJump(dir: number, releaseDeg: number, extra: Partial<typeof NO_TRICKS> = {}): Bike {
  const bike = new Bike(flat, big);
  bike.reset(0, 0, 0, 8);
  bike.step(DT, { ...NO_INPUT, jump: true });
  let released = false;
  for (let t = 0; !bike.grounded && t < 4; t += DT) {
    if (Math.abs(bike.airFlip) >= releaseDeg * DEG) released = true;
    bike.step(DT, { ...NO_INPUT, tricks: { ...NO_TRICKS, ...extra, flip: released ? 0 : dir } });
  }
  return bike;
}

describe('flips', () => {
  it('↑ / ↓ acumulan cabeceo a flipRate: ↓ morro arriba (+), ↑ morro abajo (−)', () => {
    for (const dir of [-1, 1]) {
      const bike = new Bike(flat, big);
      bike.reset(0, 0, 0, 8);
      bike.step(DT, { ...NO_INPUT, jump: true });
      for (let i = 0; i < 30; i++) bike.step(DT, { ...NO_INPUT, tricks: { ...NO_TRICKS, flip: dir } });
      expect(Math.sign(bike.airFlip)).toBe(-dir);
      expect(Math.abs(bike.airFlip)).toBeCloseTo(params.flipRate * 0.5, 2);
    }
  });

  it('vuelta completa en los dos sentidos: limpio y puntúa backflip / frontflip', () => {
    for (const [dir, name, base] of [[-1, 'backflip', trickParams.backflipBase], [1, 'frontflip', trickParams.frontflipBase]] as const) {
      const bike = flipJump(dir, 320);
      expect(bike.lastLanding!.zone).toBe('limpio');
      const r = bike.tricks.lastResult!;
      expect(r.names).toEqual([name]);
      expect(r.flips).toBe(1);
      expect(r.points).toBe(Math.round(base * r.airMult));
    }
  });

  it('media vuelta: caída por cabeceo, sin puntos', () => {
    const bike = flipJump(-1, 180);
    expect(bike.crashed).toBe('cabeceo');
    expect(bike.tricks.lastResult!.points).toBe(0);
  });

  it('combo con el no-hander (x1,5); los dos flips no se suman en el mismo salto', () => {
    const bike = flipJump(-1, 320, { noHander: true });
    const r = bike.tricks.lastResult!;
    expect(r.names).toEqual(['backflip', 'noHander']);
    expect(r.comboMult).toBe(trickParams.combo2);
    const both = scoreJump(['backflip', 'frontflip'], 1.6, 0, trickParams, 1);
    expect(both.names).toEqual(['backflip']);
  });

  it('W/S siguen igual (airPitchRate) y nunca cuentan como flip', () => {
    const bike = new Bike(flat, big);
    bike.reset(0, 0, 0, 8);
    bike.step(DT, { ...NO_INPUT, jump: true });
    const p0 = bike.bodyPitch;
    for (let i = 0; i < 30; i++) bike.step(DT, { ...NO_INPUT, back: true });
    expect(bike.bodyPitch - p0).toBeCloseTo(params.airPitchRate * 0.5, 2);
    expect(bike.airFlip).toBe(0);
    for (let t = 0; !bike.grounded && t < 4; t += DT) bike.step(DT, NO_INPUT);
    expect(bike.tricks.lastResult!.flips).toBe(0);
  });
});
