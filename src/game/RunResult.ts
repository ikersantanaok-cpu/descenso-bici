/**
 * Textos de la carrera contra el récord: la diferencia en cada checkpoint y la pantalla de
 * resultados. Lógica pura (sin DOM): main.ts solo pinta lo que sale de aquí.
 */
import { formatTime, type Medal, type TargetTimes } from './Race';
import { formatPoints } from './trickHud';

export const MEDAL_LABEL: Record<Medal, string> = { oro: 'Oro', plata: 'Plata', bronce: 'Bronce' };

/** faster: mejor que el récord (verde); slower: peor (rojo); even: igual a la centésima. */
export type DiffKind = 'faster' | 'slower' | 'even';

export interface Diff {
  /** s de diferencia: negativo = más rápido que el récord. */
  seconds: number;
  /** "-0,32 s", "+0,40 s" o "±0,00 s". */
  text: string;
  kind: DiffKind;
}

/** Diferencia de `time` contra `best` (null si no hay con qué comparar). */
export function diffAgainst(time: number, best: number | null | undefined): Diff | null {
  if (best === null || best === undefined || !Number.isFinite(best)) return null;
  const seconds = time - best;
  const cs = Math.round(Math.abs(seconds) * 100);
  const abs = `${Math.floor(cs / 100)},${String(cs % 100).padStart(2, '0')}`;
  if (cs === 0) return { seconds, text: `±${abs} s`, kind: 'even' };
  return seconds < 0 ? { seconds, text: `-${abs} s`, kind: 'faster' } : { seconds, text: `+${abs} s`, kind: 'slower' };
}

/** Texto al pasar un checkpoint y su diferencia con el paso por ese checkpoint en la run del récord. */
export function checkpointText(
  index: number,
  count: number,
  time: number,
  bestSplits: readonly number[] | null,
): { text: string; diff: Diff | null } {
  return {
    text: `Checkpoint ${index + 1}/${count}  ${formatTime(time)}`,
    diff: diffAgainst(time, bestSplits?.[index]),
  };
}

export interface ResultInput {
  time: number;
  medal: Medal | null;
  targets?: TargetTimes;
  /** Puntos de trucos de esta run. */
  score: number;
  /** Récords antes de esta run. */
  prevBestTime: number | null;
  prevBestScore: number | null;
  /** ¿Bate el récord? (false si la run no se guarda, por ejemplo con el trail editado). */
  newBestTime: boolean;
  newBestScore: boolean;
  /** ¿Había fantasma contra el que correr? */
  hadGhost: boolean;
  /** Aviso del guardado (lleno, bloqueado, trail editado) o null. */
  warning: string | null;
}

export interface ResultView {
  time: string;
  medal: string;
  /** Clase CSS de la medalla ('oro', 'plata', 'bronce' o ''). */
  medalClass: string;
  timeRecord: boolean;
  /** Comparación con el fantasma (o con el mejor tiempo si no hay fantasma); null en la primera run. */
  ghost: { text: string; kind: DiffKind } | null;
  /** "Trucos: 450 puntos". */
  score: string;
  scoreRecord: boolean;
  /** Récords tras esta run: "Récord 1:18.20 · Mejor puntuación 650". */
  bests: string;
  targets: string;
  /** Mensaje debajo (primera run, aviso de guardado), o ''. */
  note: string;
}

const pts = (n: number) => `${formatPoints(n)} ${n === 1 ? 'punto' : 'puntos'}`;

export function buildResultView(r: ResultInput): ResultView {
  const diff = diffAgainst(r.time, r.prevBestTime);
  const against = r.hadGhost ? 'al fantasma' : 'a tu récord';
  const bestTime = r.newBestTime ? r.time : r.prevBestTime;
  const bestScore = r.newBestScore ? r.score : r.prevBestScore;
  const bests = [
    bestTime !== null ? `Récord ${formatTime(bestTime)}` : '',
    bestScore !== null ? `Mejor puntuación ${formatPoints(bestScore)}` : '',
  ].filter(Boolean);
  const notes: string[] = [];
  if (r.prevBestTime === null && r.newBestTime) notes.push('Primera run: ya tienes fantasma para la próxima');
  if (r.warning) notes.push(r.warning);
  const t = r.targets;
  return {
    time: formatTime(r.time),
    medal: r.medal ? `Medalla de ${MEDAL_LABEL[r.medal].toLowerCase()}` : 'Sin medalla',
    medalClass: r.medal ?? '',
    timeRecord: r.newBestTime,
    ghost: diff ? { text: `${diff.text} respecto ${against}`, kind: diff.kind } : null,
    score: `Trucos: ${pts(r.score)}`,
    scoreRecord: r.newBestScore,
    bests: bests.join(' · '),
    targets: t ? `Oro ${t.gold} s · Plata ${t.silver} s · Bronce ${t.bronze} s` : '',
    note: notes.join('\n'),
  };
}
