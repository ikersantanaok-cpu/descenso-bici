import { describe, expect, it } from 'vitest';
import { params } from '../game/params';
import { DOUBLE_PIT_DEPTH, simulateJump } from './Jumps';
import { buildTrail, type TrailDef } from './TrailBuilder';

/** Recta de 200 m hacia +Z con pendiente `grade` y un table al 25 %. */
function tableTrail(grade: number, designSpeed: number, gap: number, landingLength: number) {
  const def: TrailDef = {
    name: 'salto',
    controlPoints: [
      [0, 0, 0],
      [0, -grade * 100, 100],
      [0, -grade * 200, 200],
    ],
    width: [[0, 3]],
    obstacles: [{ type: 'table', t: 0.25, designSpeed, gap, landingLength }],
  };
  const trail = buildTrail(def);
  const info = trail.obstacles[0].table!;
  const profile = trail.h.slice(trail.indexAt(info.lipStart));
  return { trail, info, profile };
}

const CASES: [string, number, number, number, number][] = [
  ['llano, 11 m/s, hueco de 4 m', 0, 11, 4, 9],
  ['bajada del 10 %, 12 m/s', 0.1, 12, 4, 10],
  ['bajada del 6 %, lento (9 m/s)', 0.06, 9, 3, 8],
  ['bajada del 12 %, rápido (14 m/s)', 0.12, 14, 6, 12],
  ['bajada del 10 %, hueco largo (8 m)', 0.1, 12, 8, 10],
];

describe('table calculado desde designSpeed', () => {
  for (const [name, grade, v, gap, L] of CASES) {
    it(`${name}: la bici aterriza en la zona en cualquier fase del paso, con y sin Espacio`, () => {
      const { info, profile } = tableTrail(grade, v, gap, L);
      expect(info.reachesTarget).toBe(true);
      expect(info.launchAngle).toBeGreaterThan(3);
      expect(info.launchAngle).toBeLessThan(40);
      expect(info.lipHeight).toBeGreaterThan(0.2);
      expect(info.landingLength).toBeGreaterThanOrEqual(L);
      for (const jump of [false, true]) {
        for (let k = 0; k < 8; k++) {
          const r = simulateJump(profile, 0.25, v, jump, params, k * 0.025)!;
          const s = info.lipStart + r.landing;
          expect(r.crashed).toBe(false);
          expect(s).toBeGreaterThanOrEqual(info.landingStart);
          expect(s).toBeLessThanOrEqual(info.landingEnd);
        }
      }
    });
  }

  it('la fórmula del tiro parabólico da casi el mismo ángulo que la bici simulada', () => {
    for (const [, grade, v, gap, L] of CASES) {
      const { info } = tableTrail(grade, v, gap, L);
      expect(Math.abs(info.launchAngle - info.formulaAngle)).toBeLessThan(4);
    }
  });

  it('a más velocidad de diseño, menos ángulo para el mismo hueco', () => {
    const slow = tableTrail(0.08, 10, 5, 10).info;
    const fast = tableTrail(0.08, 13, 5, 10).info;
    expect(fast.launchAngle).toBeLessThan(slow.launchAngle);
  });

  it('a más hueco, labio más alto', () => {
    const short = tableTrail(0.08, 12, 4, 10).info;
    const long = tableTrail(0.08, 12, 8, 10).info;
    expect(long.lipHeight).toBeGreaterThan(short.lipHeight);
  });

  it('el table se puede rodar despacio sin despegar', () => {
    const { profile } = tableTrail(0.08, 12, 5, 10);
    expect(simulateJump(profile, 0.25, 5, false, params)).toBeNull();
  });

  it('el perfil vuelve al trail después de la zona de aterrizaje', () => {
    const { trail, info } = tableTrail(0.1, 12, 4, 10);
    const after = info.landingEnd + 1;
    expect(trail.sample(trail.h, after)).toBeCloseTo(trail.sample(trail.baseY, after), 6);
    expect(trail.sample(trail.h, info.lipStart - 1)).toBeCloseTo(trail.sample(trail.baseY, info.lipStart - 1), 6);
  });
});

describe('double: table sin meseta', () => {
  function jumpTrail(type: 'table' | 'double') {
    const def: TrailDef = {
      name: 'salto',
      controlPoints: [
        [0, 0, 0],
        [0, -10, 100],
        [0, -20, 200],
      ],
      width: [[0, 3]],
      obstacles: [{ type, t: 0.25, designSpeed: 13, gap: 8.5, landingLength: 11 }],
    };
    const trail = buildTrail(def);
    return { trail, info: trail.obstacles[0].table! };
  }

  it('entre el labio y el aterrizaje hay un foso (DOUBLE_PIT_DEPTH); el labio sale igual que el table', () => {
    const t = jumpTrail('table');
    const d = jumpTrail('double');
    expect(d.info.launchAngle).toBeCloseTo(t.info.launchAngle, 1);
    expect(d.info.landingStart).toBeCloseTo(t.info.landingStart, 1);
    const mid = (d.info.lipEnd + d.info.landingStart) / 2;
    const deck = t.trail.sample(t.trail.h, mid) - t.trail.sample(t.trail.baseY, mid);
    expect(deck).toBeGreaterThan(0.8);
    const pit = d.trail.sample(d.trail.h, mid) - d.trail.sample(d.trail.baseY, mid);
    expect(pit).toBeCloseTo(deck * (1 - DOUBLE_PIT_DEPTH), 1);
  });

  it('si te quedas corto en el double, caes al foso y subes la cara rodando sin caerte', () => {
    const { trail, info } = jumpTrail('double');
    const profile = trail.h.slice(trail.indexAt(info.lipStart));
    for (const v of [6, 8, 9, 10, 11]) {
      const r = simulateJump(profile, trail.step, v, false, params);
      if (r) expect(r.crashed, `${v} m/s`).toBe(false);
    }
  });

  it('la trasera del labio y la cara del aterrizaje no pasan de 45°', () => {
    const { trail, info } = jumpTrail('double');
    let max = 0;
    for (let s = info.lipEnd; s < info.landingEnd; s += trail.step) {
      const a = Math.atan(Math.abs(trail.sample(trail.h, s + trail.step) - trail.sample(trail.h, s - trail.step)) / (2 * trail.step));
      max = Math.max(max, (a * 180) / Math.PI);
    }
    expect(max).toBeLessThan(45);
  });
});
