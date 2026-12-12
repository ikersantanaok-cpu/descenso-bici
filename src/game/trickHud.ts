/**
 * Textos del HUD de trucos y total de puntos de la run (H6). Lógica pura, sin DOM: main.ts solo
 * pinta lo que sale de aquí.
 */
import type { TrickParams } from './params';
import { comboMultiplier, TRICK_LABEL, TRICK_NAMES, type JumpScore, type TrickName, type TrickResult } from './Tricks';

/** 1250 → "1.250" (separador de miles español). */
export function formatPoints(n: number): string {
  const s = String(Math.round(Math.abs(n)));
  const grouped = s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-${grouped}` : grouped;
}

/** 1.5 → "1,5"; 2 → "2". */
function formatMult(m: number): string {
  return String(Math.round(m * 100) / 100).replace('.', ',');
}

/**
 * "Backflip + Whip x1,5": los trucos en orden fijo y el combo si lo hay. Dos vueltas de giro son
 * "720" y dos de flip, "Doble backflip".
 */
export function trickLabel(names: readonly TrickName[], spins: number, combo: number, flips = 1): string {
  const ordered = TRICK_NAMES.filter((n) => names.includes(n));
  const one = (n: TrickName): string => {
    if (n === 'spin' && spins > 1) return String(360 * spins);
    if ((n === 'backflip' || n === 'frontflip') && Math.abs(flips) > 1) {
      return `${Math.abs(flips) === 2 ? 'Doble' : 'Triple'} ${TRICK_LABEL[n].toLowerCase()}`;
    }
    return TRICK_LABEL[n];
  };
  const label = ordered.map(one).join(' + ');
  return combo > 1 ? `${label} x${formatMult(combo)}` : label;
}

export type HudKind = 'air' | 'clean' | 'dirty' | 'lost';

export interface HudLine {
  text: string;
  kind: HudKind;
}

/**
 * En el aire: los trucos hechos en este salto (con el combo que llevan) y los puntos que se
 * cobrarían ahora aterrizando limpio. null si aún no hay ningún truco.
 * `done`: trucos hechos (las poses mantenidas, y el 360 y el flip si la vuelta ya está completa).
 */
export function airLine(done: readonly TrickName[], spins: number, score: JumpScore, p: TrickParams, flips = 1): HudLine | null {
  if (done.length === 0) return null;
  return { text: `${trickLabel(done, spins, comboMultiplier(done.length, p), flips)}  ${formatPoints(score.raw)}`, kind: 'air' };
}

/**
 * Al aterrizar: puntos cobrados (limpio), cobrados a medias (sucio) o perdidos (caída). null si el
 * salto no tenía trucos que contaran.
 */
export function landingLine(r: TrickResult, p: TrickParams): HudLine | null {
  if (r.names.length === 0) return null;
  const label = trickLabel(r.names, r.spins, r.comboMult, r.flips);
  if (r.zone === 'caida') return { text: `${label}  -${formatPoints(r.raw)} perdidos`, kind: 'lost' };
  if (r.zone === 'sucio') return { text: `+${formatPoints(r.points)}  ${label}  (sucio, x${formatMult(p.trickDirtyFactor)})`, kind: 'dirty' };
  return { text: `+${formatPoints(r.points)}  ${label}`, kind: 'clean' };
}

/** Puntos de trucos de la run: cada salto cobrado suma; una caída no quita lo ya cobrado. */
export class RunScore {
  total = 0;
  /** Saltos con puntos cobrados en la run. */
  jumps = 0;

  reset(): void {
    this.total = 0;
    this.jumps = 0;
  }

  add(r: TrickResult): void {
    if (r.points <= 0) return;
    this.total += r.points;
    this.jumps++;
  }

  /** Texto junto al cronómetro: "1.250 pts". */
  get text(): string {
    return `${formatPoints(this.total)} pts`;
  }
}
