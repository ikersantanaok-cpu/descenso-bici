import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateTrail } from '../tools/validateTrail';
import flow from '../trails/flow.json';
import { landingZones, layoutProps, TREE_CLEARANCE } from './propLayout';
import { buildTrail, isJump, type TrailDef } from './TrailBuilder';
import { buildTrailGround } from './TrailGround';
import { formatTrailJson } from './trailJson';

const def = flow as TrailDef;
const DEG = Math.PI / 180;
const trail = buildTrail(def);
const ground = buildTrailGround(trail);

describe('trail 1: Flow', () => {
  it('pasa todas las comprobaciones del validador', () => {
    const r = validateTrail(def);
    for (const c of r.checks) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);
  });

  it('mide 800-900 m hasta la meta', () => {
    const toFinish = trail.tToS(def.finish ?? 1);
    expect(toFinish).toBeGreaterThan(800);
    expect(toFinish).toBeLessThan(900);
  });

  it('tiene bermas variadas: suaves, marcadas, una S y una de 180° hacia el final', () => {
    const curves = def.path!.segments.filter((s) => s.turn);
    const soft = curves.filter((c) => c.berm! >= 20 && c.berm! <= 25);
    const high = curves.filter((c) => c.berm! >= 35 && c.berm! <= 45);
    expect(soft.length).toBeGreaterThanOrEqual(3);
    expect(high.length).toBeGreaterThanOrEqual(3);
    // Arco de las suaves entre 25 y 35 m.
    for (const c of soft) expect(Math.abs(c.turn!) * DEG * c.radius!).toBeGreaterThan(25);
    for (const c of soft) expect(Math.abs(c.turn!) * DEG * c.radius!).toBeLessThan(35);
    // S: dos curvas con berma seguidas (solo una recta corta en medio) en sentidos contrarios.
    const segs = def.path!.segments;
    const s = segs.findIndex((a, i) => a.berm && segs[i + 2]?.berm && (segs[i + 1].len ?? 99) <= 6 && a.turn! * segs[i + 2].turn! < 0);
    expect(s).toBeGreaterThanOrEqual(0);
    // 180° en el último tercio.
    const big = segs.findIndex((a) => Math.abs(a.turn ?? 0) >= 170 && a.berm);
    expect(big).toBeGreaterThan(segs.length * 0.6);
    // Radio coherente con el peralte: a su velocidad de diseño la berma sale casi sola (10-14 m/s).
    for (const c of curves) {
      const v = Math.sqrt(9.81 * c.radius! * Math.tan(c.berm! * DEG));
      expect(v).toBeGreaterThan(10);
      expect(v).toBeLessThan(14);
      expect(c.radius!).toBeGreaterThanOrEqual(8);
    }
  });

  it('alguna berma acaba directamente en un salto o un roller', () => {
    const berms = trail.obstacles.filter((o) => o.def.type === 'berm');
    const others = trail.obstacles.filter((o) => o.def.type !== 'berm');
    const fed = berms.filter((b) => others.some((o) => o.s0 >= b.s1 && o.s0 - b.s1 < 8));
    expect(fed.length).toBeGreaterThanOrEqual(2);
  });

  it('rollers de 0,8 m × 16 m en tramo casi llano y saltos de 1,2 a 1,6 m', () => {
    const rollers = def.obstacles.filter((o) => o.type === 'roller');
    expect(rollers.length).toBeGreaterThan(0);
    for (const r of rollers) if (r.type === 'roller') expect([r.height, r.length]).toEqual([0.8, 16]);
    const jumps = trail.obstacles.filter((o) => isJump(o.def));
    expect(jumps.some((o) => o.def.type === 'double')).toBe(true);
    for (const j of jumps) {
      expect(j.table!.lipHeight).toBeGreaterThan(1.1);
      expect(j.table!.lipHeight).toBeLessThan(1.7);
    }
  });

  it('props: árboles lejos del camino, vallas fuera, nada en los aterrizajes, salida y meta', () => {
    const layout = layoutProps(trail, ground.bounds);
    for (const t of layout.trees.slice(0, 300)) expect(trail.project(t.x, t.z, TREE_CLEARANCE)).toBeNull();
    const zones = landingZones(trail);
    for (const f of layout.fences)
      for (const p of f.posts) {
        const pr = trail.project(p.x, p.z, 10)!;
        expect(pr.dist).toBeGreaterThan(trail.sample(trail.width, pr.s) / 2);
        expect(zones.some(([a, b]) => pr.s >= a && pr.s <= b)).toBe(false);
      }
    expect(layout.fences.length).toBeGreaterThan(5);
    expect(layout.signs.length).toBeGreaterThan(5);
    expect(layout.arches.map((a) => a.kind)).toEqual(['salida', 'meta']);
  });

  it('el JSON está en el formato del editor (un tramo y un obstáculo por línea)', () => {
    const file = readFileSync(new URL('../trails/flow.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    expect(formatTrailJson(def)).toBe(file);
    expect(JSON.parse(formatTrailJson(def))).toEqual(def);
  });
});
