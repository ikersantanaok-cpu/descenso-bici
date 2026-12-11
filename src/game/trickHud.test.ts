import { describe, expect, it } from 'vitest';
import { trickParams as tp } from './params';
import { RunScore, airLine, formatPoints, landingLine, trickLabel } from './trickHud';
import type { LandingZone } from './Landing';
import { scoreJump, type TrickName, type TrickResult } from './Tricks';

const noAir = { ...tp, airBonusRate: 0 };

function result(names: TrickName[], zone: LandingZone, spins = 0, p = noAir): TrickResult {
  const s = scoreJump(names, 1, spins, p);
  const factor = zone === 'limpio' ? 1 : zone === 'sucio' ? p.trickDirtyFactor : 0;
  return { ...s, zone, points: Math.round(s.raw * factor), airTime: 1 };
}

describe('HUD de trucos: textos', () => {
  it('puntos con separador de miles', () => {
    expect(formatPoints(0)).toBe('0');
    expect(formatPoints(950)).toBe('950');
    expect(formatPoints(1250)).toBe('1.250');
    expect(formatPoints(1234567)).toBe('1.234.567');
  });

  it('nombre del truco o del combo, en orden fijo y con el multiplicador', () => {
    expect(trickLabel(['whip'], 0, 1)).toBe('Whip');
    expect(trickLabel(['tabletop', 'whip'], 0, 1.5)).toBe('Whip + Tabletop x1,5');
    expect(trickLabel(['noHander', 'spin', 'whip'], 1, 2)).toBe('360 + Whip + No-hander x2');
    expect(trickLabel(['spin'], 2, 1)).toBe('720');
  });

  it('en el aire: trucos hechos y puntos que se cobrarían ahora', () => {
    expect(airLine([], 0, scoreJump([], 1, 0, noAir), noAir)).toBeNull();
    const done: TrickName[] = ['whip', 'tabletop'];
    const line = airLine(done, 0, scoreJump(done, 1, 0, noAir), noAir)!;
    expect(line.text).toBe(`Whip + Tabletop x1,5  ${Math.round((tp.whipBase + tp.tabletopBase) * 1.5)}`);
    expect(line.kind).toBe('air');
  });

  it('al aterrizar: cobrados en limpio, a medias en sucio y perdidos en caída', () => {
    const clean = landingLine(result(['whip', 'noHander'], 'limpio'), noAir)!;
    expect(clean).toEqual({ text: `+${Math.round((tp.whipBase + tp.noHanderBase) * 1.5)}  Whip + No-hander x1,5`, kind: 'clean' });
    const dirty = landingLine(result(['tabletop'], 'sucio'), noAir)!;
    expect(dirty).toEqual({ text: `+${Math.round(tp.tabletopBase * tp.trickDirtyFactor)}  Tabletop  (sucio, x0,5)`, kind: 'dirty' });
    const lost = landingLine(result(['spin', 'whip'], 'caida', 1), noAir)!;
    expect(lost).toEqual({ text: `360 + Whip x1,5  -${Math.round((tp.spinBase + tp.whipBase) * 1.5)} perdidos`, kind: 'lost' });
    expect(landingLine(result([], 'limpio'), noAir)).toBeNull();
  });
});

describe('total de puntos de la run', () => {
  it('suma lo cobrado; una caída no quita lo anterior; reiniciar vuelve a 0', () => {
    const run = new RunScore();
    run.add(result(['whip'], 'limpio'));
    run.add(result(['tabletop', 'noHander'], 'sucio'));
    const before = run.total;
    expect(before).toBe(tp.whipBase + Math.round((tp.tabletopBase + tp.noHanderBase) * 1.5 * tp.trickDirtyFactor));
    run.add(result(['spin'], 'caida', 1));
    expect(run.total).toBe(before);
    expect(run.jumps).toBe(2);
    expect(run.text).toBe(`${before} pts`);
    run.reset();
    expect(run.total).toBe(0);
    expect(run.text).toBe('0 pts');
  });

  it('el total usa los puntos nuevos (base × aire × combo), no los de antes por segundo', () => {
    const run = new RunScore();
    const s = scoreJump(['whip', 'tabletop'], 1.4, 0, tp);
    run.add({ ...s, zone: 'limpio', points: s.raw, airTime: 1.4 });
    expect(run.total).toBe(Math.round((tp.whipBase + tp.tabletopBase) * s.airMult * tp.combo2));
  });
});
