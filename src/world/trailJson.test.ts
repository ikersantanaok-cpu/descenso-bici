import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import testTrail from '../trails/test.json';
import type { TrailDef } from './TrailBuilder';
import { cloneTrail, formatTrailJson, roundTable, tablesOf } from './trailJson';

describe('exportar el trail a JSON', () => {
  it('ida y vuelta: el JSON exportado vuelve a dar el mismo trail', () => {
    const def = testTrail as TrailDef;
    expect(JSON.parse(formatTrailJson(def))).toEqual(def);
  });

  it('tiene el mismo formato que src/trails/test.json', () => {
    const file = readFileSync(new URL('../trails/test.json', import.meta.url), 'utf8');
    expect(formatTrailJson(testTrail as TrailDef)).toBe(file.replace(/\r\n/g, '\n'));
  });

  it('cada obstáculo va en una línea', () => {
    const lines = formatTrailJson(testTrail as TrailDef).split('\n');
    expect(lines.filter((l) => l.includes('"type"')).length).toBe((testTrail as TrailDef).obstacles.length);
  });

  it('editar una copia no toca el original y el cambio sale en el JSON', () => {
    const copy = cloneTrail(testTrail as TrailDef);
    const [{ table }] = tablesOf(copy);
    table.gap = 7.04;
    roundTable(table);
    expect(tablesOf(testTrail as TrailDef)[0].table.gap).toBe(5);
    expect(JSON.parse(formatTrailJson(copy)).obstacles[tablesOf(copy)[0].index].gap).toBe(7);
  });
});

describe('editor de saltos con el Flow', () => {
  it('ve sus tables y su double, y un cambio regenera el trail y sale en el JSON', async () => {
    const flow = (await import('../trails/flow.json')).default as TrailDef;
    const { buildTrail } = await import('./TrailBuilder');
    const copy = cloneTrail(flow);
    const jumps = tablesOf(copy);
    expect(jumps.length).toBe(6);
    expect(jumps.some((j) => j.table.type === 'double')).toBe(true);
    jumps[0].table.gap = 7.53;
    roundTable(jumps[0].table);
    const before = buildTrail(flow).obstacles.find((o) => o.index === jumps[0].index)!.table!;
    const after = buildTrail(copy).obstacles.find((o) => o.index === jumps[0].index)!.table!;
    expect(after.landingStart).toBeLessThan(before.landingStart);
    expect(JSON.parse(formatTrailJson(copy)).obstacles[jumps[0].index].gap).toBe(7.5);
    // Las bermas salen de las curvas del camino, no de "obstacles": el editor no las ve.
    expect(copy.obstacles.some((o) => o.type === 'berm')).toBe(false);
  });
});
