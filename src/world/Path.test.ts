import { describe, expect, it } from 'vitest';
import { CURVE_EASE, planPath, segmentShape, type PathDef } from './Path';
import { buildTrail, pathBerms } from './TrailBuilder';

const DEG = Math.PI / 180;

const def = (segments: PathDef['segments']): PathDef => ({ start: [0, 0, 0], heading: 0, segments });

describe('camino por tramos (path)', () => {
  it('una recta va hacia el rumbo inicial y baja su pendiente', () => {
    const plan = planPath(def([{ len: 100, grade: 0.1 }]));
    const end = plan.points[plan.points.length - 1];
    expect(plan.length).toBeCloseTo(100, 6);
    expect(end[0]).toBeCloseTo(0, 6);
    expect(end[2]).toBeCloseTo(100, 6);
    expect(end[1]).toBeCloseTo(-10, 6);
  });

  it('una curva gira justo lo indicado, con transición de curvatura a la entrada y a la salida', () => {
    const plan = planPath(def([{ len: 20, grade: 0.05 }, { turn: 90, radius: 30, grade: 0.05 }, { len: 20, grade: 0.05 }]));
    const p = plan.points;
    const a = p[p.length - 2];
    const b = p[p.length - 1];
    // Sale mirando a +X (90° a la izquierda desde +Z).
    expect(Math.atan2(b[0] - a[0], b[2] - a[2]) / DEG).toBeCloseTo(90, 1);
    const shape = segmentShape({ turn: 90, radius: 30, grade: 0 });
    expect(shape.ease).toBe(CURVE_EASE);
    expect(shape.length).toBeCloseTo(90 * DEG * 30 + CURVE_EASE, 6);
    expect(plan.segmentStart).toEqual([0, 20, 20 + shape.length, 40 + shape.length]);
  });

  it('el radio mínimo de la spline es el indicado y la curva a la derecha gira al otro lado', () => {
    const trail = buildTrail({
      name: 'p',
      path: def([{ len: 30, grade: 0.05 }, { turn: -60, radius: 25, grade: 0.05 }, { len: 30, grade: 0.05 }]),
      width: [[0, 3]],
      obstacles: [],
    });
    let maxK = 0;
    let sign = 0;
    for (let i = 8; i < trail.count - 8; i++) {
      if (Math.abs(trail.curv[i]) > maxK) {
        maxK = Math.abs(trail.curv[i]);
        sign = Math.sign(trail.curv[i]);
      }
    }
    expect(1 / maxK).toBeGreaterThan(22.5); // la spline por puntos cada 4 m la cierra un poco
    expect(1 / maxK).toBeLessThan(27);
    expect(sign).toBe(-1); // curvatura + es a la izquierda
  });

  it('el cambio de pendiente se reparte al principio del tramo (sin cresta brusca)', () => {
    const plan = planPath(def([{ len: 40, grade: 0.03 }, { len: 40, grade: 0.15 }]));
    const y = (s: number) => {
      const i = plan.points.findIndex((q) => q[2] >= s - 1e-6);
      return plan.points[i][1];
    };
    // 4 m dentro del segundo tramo todavía no baja al 15 %.
    expect(-(y(44) - y(40)) / 4).toBeLessThan(0.08);
    expect(-(y(80) - y(76)) / 4).toBeCloseTo(0.15, 3);
  });

  it('cada curva con "berm" pone una berma que la cubre, con el lado alto por fuera', () => {
    const trail = buildTrail({
      name: 'p',
      path: def([{ len: 40, grade: 0.08 }, { turn: 70, radius: 25, grade: 0.08, berm: 30 }, { len: 40, grade: 0.08 }]),
      width: [[0, 3.5]],
      obstacles: [],
    });
    expect(trail.plan!.berms.length).toBe(1);
    const [b] = pathBerms(trail);
    expect(b.angle).toBe(30);
    const berm = trail.obstacles.find((o) => o.def.type === 'berm')!;
    const arc0 = trail.plan!.segmentStart[1];
    const arc1 = trail.plan!.segmentStart[2];
    expect(berm.s0).toBeLessThanOrEqual(arc0 + 0.5);
    expect(berm.s1).toBeGreaterThanOrEqual(arc1 - 0.5);
    // Curva a la izquierda: el exterior (derecha) sube, peralte positivo y entero en el centro.
    expect(trail.sample(trail.bank, (arc0 + arc1) / 2) / DEG).toBeCloseTo(30, 0);
  });

  it('una curva sin "berm" no pone berma, y los tramos mal definidos dan error', () => {
    expect(planPath(def([{ len: 10, grade: 0 }, { turn: 30, radius: 20, grade: 0 }])).berms).toEqual([]);
    expect(() => planPath(def([{ grade: 0.1 }]))).toThrow();
    expect(() => planPath(def([{ turn: 30, grade: 0.1 }]))).toThrow();
  });
});
