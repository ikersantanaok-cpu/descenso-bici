import { describe, expect, it } from 'vitest';
import type { HeightField } from '../world/Ground';
import { Bike, NO_INPUT } from './Bike';
import { params, type BikeParams } from './params';

const DT = 1 / 60;
const DEG = Math.PI / 180;

/**
 * Berma ideal: un cono alrededor del origen, peraltado `deg` grados, que sube hacia fuera.
 * La bici sale en (R, 0) mirando a +Z: el centro queda a su derecha (curva a la derecha) y el
 * exterior, alto, a su izquierda.
 */
const cone = (R: number, deg: number): HeightField => ({
  height: (x, z) => Math.tan(deg * DEG) * (Math.hypot(x, z) - R),
});

const designSpeed = (R: number, deg: number, p: BikeParams = params) =>
  Math.sqrt(p.gravity * p.gravityScale * R * Math.tan(deg * DEG));

interface Ride {
  minR: number;
  maxR: number;
  speed: number;
}

/**
 * Media vuelta por el cono. `player` = un jugador con teclado: D a fondo si se va hacia fuera
 * del radio R, y nada si no.
 */
function ride(R: number, deg: number, v0: number, p: BikeParams, player: boolean): Ride {
  const bike = new Bike(cone(R, deg), p);
  bike.reset(R, 0, 0, v0);
  let minR = R;
  let maxR = R;
  let travelled = 0;
  while (travelled < Math.PI * R) {
    const r = Math.hypot(bike.x, bike.z);
    bike.step(DT, { ...NO_INPUT, steer: player && r > R ? 1 : 0 });
    travelled += bike.speed * DT;
    const r2 = Math.hypot(bike.x, bike.z);
    minR = Math.min(minR, r2);
    maxR = Math.max(maxR, r2);
    if (r2 > R + 10 || bike.speed < 0.5) break;
  }
  return { minR, maxR, speed: bike.speed };
}

/** Misma bici rodando recta en llano durante el mismo recorrido (solo aire y rodadura). */
function straightSpeed(v0: number, distance: number, p: BikeParams): number {
  const bike = new Bike({ height: () => 0 }, p);
  bike.reset(0, 0, 0, v0);
  let travelled = 0;
  while (travelled < distance) {
    bike.step(DT, NO_INPUT);
    travelled += bike.speed * DT;
  }
  return bike.speed;
}

describe('bermas que sujetan', () => {
  it('a su velocidad de diseño, con grip 1, la berma lleva la bici sola por la curva', () => {
    const v = designSpeed(15, 25);
    const r = ride(15, 25, v, params, false);
    // No se sale por fuera. Al frenarla el aire va algo más lenta que el diseño y cierra un poco.
    expect(r.maxR).toBeLessThan(15 + 0.5);
    expect(r.minR).toBeGreaterThan(15 - 3);
  });

  it('con grip 0 el peralte no cuenta: sin girar, la bici se sale por el exterior', () => {
    const v = designSpeed(15, 25);
    const r = ride(15, 25, v, { ...params, grip: 0 }, false);
    expect(r.maxR).toBeGreaterThan(15 + 3);
  });

  it('entrando un 60 % más rápido, girando a fondo se mantiene; sin el peralte se saldría', () => {
    // 35° en radio 10 m: diseño ~8,3 m/s. A 13,3 m/s el giro de la dirección solo no basta.
    const v = 1.6 * designSpeed(10, 35);
    const held = ride(10, 35, v, params, true);
    expect(held.maxR).toBeLessThan(10 + 1);
    const noBank = ride(10, 35, v, { ...params, grip: 0 }, true);
    expect(noBank.maxR).toBeGreaterThan(10 + 1.5);
  });

  it('una entrada razonable conserva la velocidad: no frena más que rodar recto', () => {
    for (const k of [1, 1.25]) {
      const v = k * designSpeed(15, 25);
      const r = ride(15, 25, v, params, true);
      expect(r.speed / straightSpeed(v, Math.PI * 15, params)).toBeGreaterThan(0.97);
    }
  });

  it('el empuje es g·tan(θ)/v por grip, se apaga por debajo de bermMinSpeed y es 0 parado', () => {
    const bike = new Bike(cone(15, 25), params);
    const g = params.gravity * params.gravityScale;
    const tan = Math.tan(25 * DEG) - Math.tan(params.bermMinBank * DEG);
    bike.reset(15, 0, 0, 10);
    // El exterior (izquierda) sube: gira a la derecha, el rumbo baja.
    expect(bike.bermTurn()).toBeCloseTo((-g * tan) / 10, 2);
    const half = new Bike(cone(15, 25), { ...params, grip: 0.5 });
    half.reset(15, 0, 0, 10);
    expect(half.bermTurn()).toBeCloseTo(bike.bermTurn() / 2, 6);
    bike.reset(15, 0, 0, params.bermMinSpeed / 2);
    expect(bike.bermTurn()).toBeCloseTo((-g * tan) / params.bermMinSpeed / 2, 2);
    bike.reset(15, 0, 0, 0);
    expect(bike.bermTurn()).toBe(0);
  });

  it('una inclinación lateral menor que bermMinBank no tuerce el rumbo', () => {
    const bike = new Bike(cone(15, params.bermMinBank * 0.8), params);
    bike.reset(15, 0, 0, 10);
    expect(bike.bermTurn()).toBe(0);
    // En llano tampoco.
    const flat = new Bike({ height: () => 0 }, params);
    flat.reset(0, 0, 0, 10);
    expect(flat.bermTurn()).toBe(0);
  });
});
