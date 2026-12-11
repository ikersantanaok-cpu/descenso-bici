import { describe, expect, it } from 'vitest';
import { reliefParams } from '../game/params';
import flow from '../trails/flow.json';
import { buildTrail, type TrailDef } from './TrailBuilder';
import { buildTrailGround } from './TrailGround';

const trail = buildTrail(flow as TrailDef);
const withRelief = buildTrailGround(trail);
const flat = buildTrailGround(trail, {}, { ...reliefParams, relief: 0 });

/** Punto a `d` m del eje (+ = derecha) en s. */
function at(s: number, d: number): [number, number] {
  const i = trail.indexAt(s);
  return [trail.x[i] - trail.dirZ[i] * d, trail.z[i] + trail.dirX[i] * d];
}

describe('relieve del entorno', () => {
  it('no cambia el camino: misma altura en todo su ancho, obstáculos incluidos', () => {
    let worst = 0;
    for (let s = 0; s < trail.length; s += 0.5) {
      const half = trail.sample(trail.width, s) / 2;
      for (const d of [-half + 0.3, 0, half - 0.3]) {
        const [x, z] = at(s, d);
        worst = Math.max(worst, Math.abs(withRelief.height(x, z) - flat.height(x, z)));
      }
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('a lo lejos hay cambios de nivel visibles (crestas y colinas de más de 10 m)', () => {
    const b = withRelief.bounds;
    let maxRise = 0;
    for (let x = b.xMin; x <= b.xMax; x += 8) {
      for (let z = b.zMin; z <= b.zMax; z += 8) maxRise = Math.max(maxRise, withRelief.height(x, z) - flat.height(x, z));
    }
    expect(maxRise).toBeGreaterThan(10);
  });

  it('el camino queda tallado en la ladera: a los lados un lado sube y el otro baja', () => {
    let asym = 0;
    let n = 0;
    for (let s = 20; s < trail.length - 20; s += 10) {
      const half = trail.sample(trail.width, s) / 2;
      const [lx, lz] = at(s, -(half + 10));
      const [rx, rz] = at(s, half + 10);
      const left = withRelief.height(lx, lz) - flat.height(lx, lz);
      const right = withRelief.height(rx, rz) - flat.height(rx, rz);
      if (left * right < 0 && Math.abs(left - right) > 1) asym++;
      n++;
    }
    expect(asym / n).toBeGreaterThan(0.3);
  });

  it('las bermas muy peraltadas llevan una pared baja por fuera (y solo por fuera); las suaves no', () => {
    const noWall = buildTrailGround(trail, {}, { ...reliefParams, wallHeight: 0 });
    const berms = trail.obstacles.filter((o) => o.def.type === 'berm');
    let walls = 0;
    for (const b of berms) {
      const mid = (b.s0 + b.s1) / 2;
      const side = Math.sign(trail.sample(trail.bank, mid));
      const angle = (b.def as { angle: number }).angle;
      const off = trail.sample(trail.width, mid) / 2 + 6 + 5;
      const [x, z] = at(mid, side * off);
      const [ix, iz] = at(mid, -side * off);
      const outside = withRelief.height(x, z) - noWall.height(x, z);
      const inside = withRelief.height(ix, iz) - noWall.height(ix, iz);
      // En la S, el lado de dentro de una berma es el de fuera de la siguiente: ahí sí hay pared.
      const neighbour = berms.some(
        (o) => o !== b && (o.def as { angle: number }).angle >= reliefParams.wallMinBerm && o.s0 < b.s1 + 15 && o.s1 > b.s0 - 15,
      );
      if (!neighbour) expect(Math.abs(inside), `dentro de la berma de ${angle}°`).toBeLessThan(0.15);
      if (angle >= reliefParams.wallMinBerm) {
        expect(outside, `berma de ${angle}°`).toBeGreaterThan(0.6 * reliefParams.wallHeight);
        walls++;
      } else expect(outside, `berma de ${angle}°`).toBeLessThan(0.15);
    }
    expect(walls).toBeGreaterThanOrEqual(3);
  });

  it('con relief 0 no hay nada nuevo, y el relieve no pone pendientes de más de 50° junto al camino', () => {
    const off = buildTrailGround(trail, {}, { ...reliefParams, relief: 0, hillAmp: 99, cutAmp: 99 });
    const [x, z] = at(300, 30);
    expect(off.height(x, z)).toBe(flat.height(x, z));
    let worst = 0;
    for (let s = 0; s < trail.length; s += 2) {
      const half = trail.sample(trail.width, s) / 2;
      for (let d = half + 0.5; d < half + 14; d += 0.25) {
        for (const sign of [-1, 1]) {
          const [px, pz] = at(s, sign * d);
          const h = withRelief.height(px, pz);
          worst = Math.max(worst, Math.abs(withRelief.height(px + 0.25, pz) - h), Math.abs(withRelief.height(px, pz + 0.25) - h));
        }
      }
    }
    expect(worst).toBeLessThan(0.3);
  });
});
