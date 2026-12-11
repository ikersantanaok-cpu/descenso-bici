import { describe, expect, it } from 'vitest';
import { buildResultView, checkpointText, diffAgainst, type ResultInput } from './RunResult';

describe('diferencia con el récord', () => {
  it('más lento en rojo con +, más rápido en verde con -, en centésimas y con coma', () => {
    expect(diffAgainst(30.4, 30)).toMatchObject({ text: '+0,40 s', kind: 'slower' });
    expect(diffAgainst(29.68, 30)).toMatchObject({ text: '-0,32 s', kind: 'faster' });
    expect(diffAgainst(75.5, 62.25)).toMatchObject({ text: '+13,25 s', kind: 'slower' });
    expect(diffAgainst(30.001, 30)).toMatchObject({ text: '±0,00 s', kind: 'even' });
  });

  it('sin récord no hay diferencia', () => {
    expect(diffAgainst(30, null)).toBeNull();
    expect(diffAgainst(30, undefined)).toBeNull();
  });

  it('en cada checkpoint compara con el paso por ese mismo checkpoint en la run del récord', () => {
    const best = [27.5, 55.1];
    const a = checkpointText(0, 2, 27.1, best);
    expect(a.text).toBe('Checkpoint 1/2  0:27.10');
    expect(a.diff).toMatchObject({ text: '-0,40 s', kind: 'faster' });
    expect(checkpointText(1, 2, 55.4, best).diff).toMatchObject({ text: '+0,30 s', kind: 'slower' });
    // Sin récord (o récord de antes sin ese checkpoint): solo el tiempo.
    expect(checkpointText(0, 2, 27.1, null).diff).toBeNull();
    expect(checkpointText(2, 3, 80, best).diff).toBeNull();
  });
});

describe('pantalla de resultados', () => {
  const base: ResultInput = {
    time: 76.43,
    medal: 'plata',
    targets: { gold: 70, silver: 78, bronze: 88 },
    score: 0,
    prevBestTime: null,
    prevBestScore: null,
    newBestTime: true,
    newBestScore: false,
    hadGhost: false,
    warning: null,
  };

  it('primera run: tiempo, medalla, nuevo récord y aviso de que ya hay fantasma', () => {
    const v = buildResultView(base);
    expect(v.time).toBe('1:16.43');
    expect(v.medal).toBe('Medalla de plata');
    expect(v.medalClass).toBe('plata');
    expect(v.timeRecord).toBe(true);
    expect(v.ghost).toBeNull();
    expect(v.score).toBe('Trucos: 0 puntos');
    expect(v.scoreRecord).toBe(false);
    expect(v.bests).toBe('Récord 1:16.43');
    expect(v.targets).toBe('Oro 70 s · Plata 78 s · Bronce 88 s');
    expect(v.note).toMatch(/Primera run/);
  });

  it('más rápido que el fantasma: nuevo récord y diferencia en verde', () => {
    const v = buildResultView({ ...base, time: 74.1, prevBestTime: 76.43, hadGhost: true, score: 450, prevBestScore: 300, newBestScore: true });
    expect(v.timeRecord).toBe(true);
    expect(v.ghost).toEqual({ text: '-2,33 s respecto al fantasma', kind: 'faster' });
    expect(v.scoreRecord).toBe(true);
    expect(v.score).toBe('Trucos: 450 puntos');
    expect(v.bests).toBe('Récord 1:14.10 · Mejor puntuación 450');
    expect(v.note).toBe('');
  });

  it('más lento: sin récord de tiempo, diferencia en rojo y récords de antes', () => {
    const v = buildResultView({ ...base, time: 80.5, medal: 'bronce', prevBestTime: 76.43, newBestTime: false, hadGhost: true, score: 1, prevBestScore: 600 });
    expect(v.timeRecord).toBe(false);
    expect(v.ghost).toEqual({ text: '+4,07 s respecto al fantasma', kind: 'slower' });
    expect(v.score).toBe('Trucos: 1 punto');
    expect(v.bests).toBe('Récord 1:16.43 · Mejor puntuación 600');
    expect(v.medal).toBe('Medalla de bronce');
  });

  it('sin medalla, sin fantasma guardado (lleno) y con aviso', () => {
    const v = buildResultView({ ...base, time: 95, medal: null, prevBestTime: 90, newBestTime: false, hadGhost: false, warning: 'Almacenamiento lleno: el récord se guarda sin fantasma' });
    expect(v.medal).toBe('Sin medalla');
    expect(v.medalClass).toBe('');
    expect(v.ghost!.text).toBe('+5,00 s respecto a tu récord');
    expect(v.note).toMatch(/lleno/);
  });
});

describe('pantalla de resultados con los puntos del H6', () => {
  it('muestra el total de trucos de la run con separador de miles y marca el récord de puntos', () => {
    const v = buildResultView({
      time: 80,
      medal: null,
      score: 1250,
      prevBestTime: 78,
      prevBestScore: 900,
      newBestTime: false,
      newBestScore: true,
      hadGhost: true,
      warning: null,
    });
    expect(v.score).toBe('Trucos: 1.250 puntos');
    expect(v.scoreRecord).toBe(true);
    expect(v.bests).toBe('Récord 1:18.00 · Mejor puntuación 1.250');
  });
});
