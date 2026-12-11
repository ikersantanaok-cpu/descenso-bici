import { describe, expect, it } from 'vitest';
import { trickParams } from '../game/params';
import { NO_TRICKS, Tricks } from '../game/Tricks';
import { BikeModel, type RiderState } from './BikeModel';

const DT = 1 / 60;
const FRONT = { x: 0, y: 0.34, z: 0.58 }; // eje de la rueda delantera, en coordenadas del modelo
const REAR = { x: 0, y: 0.34, z: -0.58 };
const HEAD = { x: 0, y: 1.55, z: 0.2 };
const tp = trickParams;

/** Modelo en el origen mirando a +Z (la línea de vuelo es x = 0), con el whip mantenido `seconds`. */
function whipped(whip: number, seconds: number) {
  const model = new BikeModel();
  const tricks = new Tricks();
  for (let s = 0; s < seconds; s += DT) tricks.step(DT, { ...NO_TRICKS, whip }, true);
  const rider: RiderState = { crouching: false, grounded: false, timeToLand: 2, steer: 0, speed: 10, tricks };
  model.update({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }, DT, rider, true);
  return { model, tricks };
}

describe('pivote del whip en el modelo', () => {
  it('la trasera se abre en arco y la rueda delantera se queda cerca de la línea de vuelo', () => {
    const { model } = whipped(1, 2);
    const f = model.bodyPointToWorld(FRONT);
    const r = model.bodyPointToWorld(REAR);
    // La delantera apenas se aparta (solo por la inclinación); la trasera sale más de 0,8 m.
    expect(Math.abs(f.x)).toBeLessThan(0.2);
    expect(Math.abs(r.x)).toBeGreaterThan(0.8);
    // → : la trasera sale hacia la derecha en pantalla (-X mirando a +Z).
    expect(r.x).toBeLessThan(0);
  });

  it('el giro visible de la bici es el del whip, hasta el tope y no más', () => {
    for (const seconds of [tp.whipRiseTime + 0.05, 5]) {
      const { model } = whipped(1, seconds);
      const f = model.bodyPointToWorld(FRONT);
      const r = model.bodyPointToWorld(REAR);
      const heading = (Math.atan2(f.x - r.x, f.z - r.z) * 180) / Math.PI;
      expect(heading).toBeCloseTo(tp.whipMaxYaw, 0);
    }
  });

  it('la bici se inclina hacia el lado contrario al que apunta el morro', () => {
    const { model, tricks } = whipped(1, 2);
    expect(tricks.whipYawOffset).toBeGreaterThan(0); // morro a la izquierda (+X)
    const h = model.bodyPointToWorld(HEAD);
    const f = model.bodyPointToWorld(FRONT);
    // El casco queda a la derecha (-X) de la rueda delantera: inclinada a la derecha.
    expect(h.x).toBeLessThan(f.x);
  });

  it('al soltar, el modelo vuelve a su sitio', () => {
    const model = new BikeModel();
    const tricks = new Tricks();
    const rider: RiderState = { crouching: false, grounded: false, timeToLand: 2, steer: 0, speed: 10, tricks };
    const pose = () => model.update({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }, DT, rider, true);
    pose();
    const r0 = model.bodyPointToWorld(REAR);
    for (let s = 0; s < 1; s += DT) tricks.step(DT, { ...NO_TRICKS, whip: -1 }, true);
    for (let s = 0; s < tp.trickOutTime + 0.05; s += DT) tricks.step(DT, NO_TRICKS, true);
    pose();
    const r1 = model.bodyPointToWorld(REAR);
    expect(r1.x).toBeCloseTo(r0.x, 9);
    expect(r1.z).toBeCloseTo(r0.z, 9);
  });
});
