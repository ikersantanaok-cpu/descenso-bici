import { describe, expect, it } from 'vitest';
import def from '../trails/test.json';
import { Bike, NO_INPUT } from '../game/Bike';
import { buildTrail, type TrailDef } from './TrailBuilder';
import { buildTrailGround } from './TrailGround';

const t0 = performance.now();
const trail = buildTrail(def as TrailDef);
const ground = buildTrailGround(trail);
const buildMs = performance.now() - t0;

/** Punto a (s, d) del camino: d positivo a la derecha. */
function at(s: number, d: number): [number, number] {
  const i = trail.indexAt(s);
  const x = trail.sample(trail.x, s) - trail.dirZ[i] * d;
  const z = trail.sample(trail.z, s) + trail.dirX[i] * d;
  return [x, z];
}

describe('suelo en rejilla del trail', () => {
  // En la integración continua (GitHub Actions) la máquina es más lenta y va cargada: más margen.
  const limitMs = process.env.CI ? 15000 : 3000;
  it(`se construye rápido (menos de ${limitMs / 1000} s)`, () => {
    console.log(`rejilla: ${buildMs.toFixed(0)} ms, ${ground.tiles.size} teselas finas`);
    expect(buildMs).toBeLessThan(limitMs);
  });

  it('en el eje del camino la altura es la del perfil del trail', () => {
    let worst = 0;
    for (let s = 1; s < trail.length - 1; s += 0.37) {
      const [x, z] = at(s, 0);
      worst = Math.max(worst, Math.abs(ground.height(x, z) - trail.sample(trail.h, s)));
    }
    expect(worst).toBeLessThan(0.02);
  });

  it('todo el camino está en teselas finas', () => {
    for (let s = 0; s < trail.length; s += 2) {
      for (const d of [-4, 0, 4]) {
        const [x, z] = at(s, d);
        expect(ground.tile(Math.floor(x / 16), Math.floor(z / 16))).toBeDefined();
      }
    }
  });

  it('es continua en las fronteras entre teselas finas y la rejilla gruesa', () => {
    const T = ground.o.tileSize;
    const e = 1e-4;
    let worst = 0;
    for (const key of ground.tiles.keys()) {
      const tx = Math.floor(key / 65536) - 32768;
      const tz = (key % 65536) - 32768;
      for (let u = 0; u <= T; u += 0.1) {
        // bordes izquierdo/derecho (x constante) y de abajo/arriba (z constante)
        for (const x of [tx * T, (tx + 1) * T]) {
          const z = tz * T + u;
          worst = Math.max(worst, Math.abs(ground.height(x - e, z) - ground.height(x + e, z)));
        }
        for (const z of [tz * T, (tz + 1) * T]) {
          const x = tx * T + u;
          worst = Math.max(worst, Math.abs(ground.height(x, z - e) - ground.height(x, z + e)));
        }
      }
    }
    expect(worst).toBeLessThan(0.005);
  });

  it('en las bermas el exterior de la curva está más alto', () => {
    for (const o of trail.obstacles.filter((o) => o.def.type === 'berm')) {
      const s = (o.s0 + o.s1) / 2;
      const outer = Math.sign(trail.sample(trail.bank, s));
      const [xo, zo] = at(s, 1.4 * outer);
      const [xi, zi] = at(s, -1.4 * outer);
      expect(ground.height(xo, zo) - ground.height(xi, zi)).toBeGreaterThan(0.8);
    }
  });

  it('el terreno sube a los lados, lejos del camino', () => {
    for (const s of [30, 200, 340]) {
      const [x, z] = at(s, 30);
      expect(ground.height(x, z)).toBeGreaterThan(trail.sample(trail.h, s) + 2);
    }
  });

  it('la bici baja la primera recta sobre la rejilla sin despegar', () => {
    const bike = new Bike(ground);
    const p = trail.pose(3);
    bike.reset(p.x, p.z, p.yaw);
    for (let i = 0; i < 6 * 60; i++) {
      bike.step(1 / 60, NO_INPUT);
      expect(bike.grounded).toBe(true);
    }
    expect(trail.project(bike.x, bike.z)!.s).toBeGreaterThan(15);
  });
});
