import { describe, expect, it } from 'vitest';
import testTrail from '../trails/test.json';
import type { TrailDef } from '../world/TrailBuilder';
import { validateTrail } from './validateTrail';

/** Recta de 160 m hacia +Z con pendiente `grade`. */
const straight = (grade: number, over: Partial<TrailDef> = {}): TrailDef => ({
  name: 'recta',
  controlPoints: [
    [0, 0, 0],
    [0, -grade * 80, 80],
    [0, -grade * 160, 160],
  ],
  width: [[0, 3]],
  obstacles: [],
  ...over,
});

/** Curva de 90° a la izquierda de radio `r` en una bajada suave, con rectas antes y después. */
const turn = (r: number, angle: number): TrailDef => {
  const pts: [number, number, number][] = [
    [0, 0, 0],
    [0, -2, 30],
  ];
  let s = 30;
  for (let a = 0; a <= 90; a += 15) {
    const t = (a * Math.PI) / 180;
    pts.push([r - r * Math.cos(t), -0.06 * (s + r * t), 30 + r * Math.sin(t)]);
  }
  s += (r * Math.PI) / 2;
  pts.push([r + 30, -0.06 * (s + 30), 30 + r]);
  return {
    name: 'curva',
    controlPoints: pts,
    width: [[0, 3]],
    obstacles: [{ type: 'berm', t: 30 / (s + 30) - 0.02, length: (r * Math.PI) / 2 + 4, angle }],
  };
};

const failing = (def: TrailDef) =>
  validateTrail(def)
    .checks.filter((c) => !c.ok)
    .map((c) => c.name);

describe('validador de trails', () => {
  it('el trail de prueba pasa todas las comprobaciones', () => {
    const r = validateTrail(testTrail as TrailDef);
    for (const c of r.checks) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);
    // Comprueba los tres tipos de obstáculo y el recorrido completo.
    const names = r.checks.map((c) => c.name).join(' | ');
    expect(names).toMatch(/table/);
    expect(names).toMatch(/berma/);
    expect(names).toMatch(/rollers/);
    expect(names).toMatch(/recorrido completo/);
  });

  it('detecta un camino demasiado estrecho', () => {
    expect(failing(straight(0.08, { width: [[0, 3], [0.5, 1.5], [1, 3]] }))).toContain('ancho mínimo');
  });

  it('detecta una pendiente excesiva', () => {
    expect(failing(straight(0.4))).toContain('pendiente máxima');
  });

  it('detecta rollers en un tramo empinado o con un largo raro', () => {
    const steep = failing(straight(0.1, { obstacles: [{ type: 'roller', t: 0.3, length: 16, height: 0.8, count: 2 }] }));
    expect(steep.some((n) => n.startsWith('rollers'))).toBe(true);
    const short = failing(straight(0.03, { obstacles: [{ type: 'roller', t: 0.3, length: 6, height: 0.8 }] }));
    expect(short.some((n) => n.startsWith('rollers'))).toBe(true);
  });

  it('un table bien planteado pasa y uno imposible (30 m de hueco a 6 m/s) no', () => {
    const good = failing(straight(0.1, { obstacles: [{ type: 'table', t: 0.3, designSpeed: 12, gap: 5, landingLength: 10 }] }));
    expect(good.some((n) => n.startsWith('table'))).toBe(false);
    const bad = failing(straight(0.1, { obstacles: [{ type: 'table', t: 0.3, designSpeed: 6, gap: 30, landingLength: 8 }] }));
    expect(bad.some((n) => n.startsWith('table'))).toBe(true);
  });

  it('una berma amplia pasa y una con un peralte que pide más velocidad de la que la bici puede girar no', () => {
    const wide = failing(turn(20, 22));
    expect(wide).toEqual([]);
    // 60° en radio 10 m: velocidad de diseño ~12 m/s, y a esa velocidad la bici gira en ~13 m.
    const fast = failing(turn(10, 60));
    expect(fast.some((n) => n.startsWith('berma'))).toBe(true);
  });

  it('detecta escalones en una curva muy cerrada con un peralte que entra de golpe', () => {
    expect(failing(turn(3, 45))).toContain('altura continua');
  });

  it('detecta checkpoints fuera de orden', () => {
    expect(failing(straight(0.08, { checkpoints: [0.6, 0.3] }))).toContain('checkpoints');
  });
});
