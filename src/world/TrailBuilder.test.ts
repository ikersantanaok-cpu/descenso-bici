import { describe, expect, it } from 'vitest';
import { catmullRom } from './Spline';
import { SAMPLE_STEP, buildTrail, interpolatePairs, type TrailDef } from './TrailBuilder';

/** Recta de 100 m hacia +Z con un 10 % de bajada. */
const straight = (over: Partial<TrailDef> = {}): TrailDef => ({
  name: 'recta',
  controlPoints: [
    [0, 0, 0],
    [0, -5, 50],
    [0, -10, 100],
  ],
  width: [[0, 3]],
  obstacles: [],
  ...over,
});

/** Curva de 90° a la izquierda (de +Z hacia +X) de radio 20 m, en llano. */
const leftTurn = (over: Partial<TrailDef> = {}): TrailDef => {
  const pts: [number, number, number][] = [[0, 0, -30]];
  for (let a = 0; a <= 90; a += 15) {
    const r = (a * Math.PI) / 180;
    pts.push([20 - 20 * Math.cos(r), 0, 20 * Math.sin(r)]);
  }
  pts.push([50, 0, 20]);
  return { name: 'curva', controlPoints: pts, width: [[0, 3]], obstacles: [], ...over };
};

describe('spline', () => {
  it('pasa por los puntos de control', () => {
    const pts: [number, number, number][] = [
      [0, 0, 0],
      [10, -2, 30],
      [-5, -6, 60],
      [0, -9, 90],
    ];
    const line = catmullRom(pts);
    for (const p of pts) {
      let best = Infinity;
      for (let i = 0; i < line.x.length; i++) {
        best = Math.min(best, Math.hypot(line.x[i] - p[0], line.y[i] - p[1], line.z[i] - p[2]));
      }
      expect(best).toBeLessThan(1e-6);
    }
  });

  it('en una recta mide su longitud horizontal', () => {
    const trail = buildTrail(straight());
    expect(trail.length).toBeCloseTo(100, 0);
    expect(trail.baseY[trail.count - 1]).toBeCloseTo(-10, 1);
  });
});

describe('muestras del camino', () => {
  it('van cada 0,25 m', () => {
    const trail = buildTrail(straight());
    for (let i = 1; i < trail.count; i += 37) {
      const d = Math.hypot(trail.x[i] - trail.x[i - 1], trail.z[i] - trail.z[i - 1]);
      expect(d).toBeCloseTo(SAMPLE_STEP, 3);
    }
  });

  it('el ancho se interpola entre los pares [t, ancho]', () => {
    expect(interpolatePairs([[0, 3], [1, 2]], 0.5)).toBeCloseTo(2.5);
    const trail = buildTrail(straight({ width: [[0, 3], [1, 2]] }));
    expect(trail.sample(trail.width, trail.length / 2)).toBeCloseTo(2.5, 2);
  });

  it('la curvatura es positiva girando a la izquierda y vale 1/R', () => {
    const trail = buildTrail(leftTurn());
    const mid = trail.project(20 - 20 * Math.cos(Math.PI / 4), 20 * Math.sin(Math.PI / 4))!;
    expect(trail.sample(trail.curv, mid.s)).toBeCloseTo(1 / 20, 2);
  });

  it('proyectar da s, el lateral con signo (derecha positiva) y la distancia', () => {
    const trail = buildTrail(straight());
    // Mirando a +Z, la derecha es -X.
    const p = trail.project(-1.5, 40)!;
    expect(p.s).toBeCloseTo(40, 1);
    expect(p.d).toBeCloseTo(1.5, 3);
    expect(p.dist).toBeCloseTo(1.5, 3);
    expect(trail.project(50, 40, 10)).toBeNull();
  });

  it('la pose en s da la dirección de avance como rumbo', () => {
    const trail = buildTrail(leftTurn());
    expect(trail.pose(5).yaw).toBeCloseTo(0, 1);
    expect(trail.pose(trail.length - 5).yaw).toBeCloseTo(Math.PI / 2, 1);
  });
});

describe('obstáculos', () => {
  it('un roller suma una loma de coseno de su alto y largo', () => {
    const def = straight({ obstacles: [{ type: 'roller', t: 0.3, length: 16, height: 0.8, count: 2 }] });
    const trail = buildTrail(def);
    const s0 = trail.tToS(0.3);
    const bump = (s: number) => trail.sample(trail.h, s) - trail.sample(trail.baseY, s);
    expect(bump(s0 + 8)).toBeCloseTo(0.8, 2);
    expect(bump(s0 + 16)).toBeCloseTo(0, 2);
    expect(bump(s0 + 24)).toBeCloseTo(0.8, 2);
    expect(bump(s0 + 33)).toBeCloseTo(0, 6);
    expect(trail.obstacles[0].s1).toBeCloseTo(s0 + 32, 6);
  });

  it('una berma levanta el exterior de la curva', () => {
    const trail = buildTrail(leftTurn({ obstacles: [{ type: 'berm', t: 0.3, length: 25, angle: 20 }] }));
    const o = trail.obstacles[0];
    const s = (o.s0 + o.s1) / 2;
    // Curva a la izquierda: el exterior es la derecha (d > 0).
    expect(trail.sample(trail.bank, s)).toBeCloseTo((20 * Math.PI) / 180, 3);
    expect(trail.surfaceHeight(s, 1.5)).toBeGreaterThan(trail.surfaceHeight(s, -1.5));
    expect(trail.surfaceHeight(s, 1.5) - trail.surfaceHeight(s, 0)).toBeCloseTo(1.5 * Math.tan((20 * Math.PI) / 180), 2);
    // Fuera de la berma no hay peralte.
    expect(trail.sample(trail.bank, o.s0 - 1)).toBe(0);
    expect(trail.sample(trail.bank, o.s1 + 1)).toBe(0);
  });

  it('en una curva a la derecha el lado alto es el izquierdo', () => {
    const def = leftTurn({ obstacles: [{ type: 'berm', t: 0.3, length: 25, angle: 20 }] });
    def.controlPoints = def.controlPoints!.map(([x, y, z]) => [-x, y, z]);
    const trail = buildTrail(def);
    const o = trail.obstacles[0];
    expect(trail.sample(trail.bank, (o.s0 + o.s1) / 2)).toBeLessThan(0);
  });

  it('fuera del ancho, la superficie se queda a la altura del borde', () => {
    const trail = buildTrail(leftTurn({ obstacles: [{ type: 'berm', t: 0.3, length: 25, angle: 20 }] }));
    const o = trail.obstacles[0];
    const s = (o.s0 + o.s1) / 2;
    expect(trail.surfaceHeight(s, 5)).toBeCloseTo(trail.surfaceHeight(s, 1.5), 6);
  });
});
