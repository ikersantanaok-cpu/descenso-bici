/**
 * Trucos y su puntuación (H6): whip (← / →), tabletop (Z) y no-hander (X), el giro 360° con A/D y
 * el frontflip (↑) y el backflip (↓).
 * Lógica pura, sin render. Los trucos de flechas son solo un desplazamiento visual del modelo: no cambian la
 * velocidad ni la trayectoria. Lo único que tocan de la física es el aterrizaje: si tocas suelo con
 * el whip o el tabletop aún pulsado y la bici torcida más de trickCrashFraction del máximo, es
 * caída; si no, lo que quede del truco cuenta como error lateral y de rumbo (como mucho, sucio).
 *
 * Puntos de un salto (se cobran al aterrizar): suma de los puntos base de los trucos que cuentan
 * (cada uno pide un tiempo mínimo de aire del salto), × multiplicador por tiempo de aire (lineal
 * desde airBonusStart, con tope airBonusMax) × combo (2 trucos distintos ×1,5; 3 o más ×2).
 * Limpio cobra todo, sucio × trickDirtyFactor y caída pierde los del salto (no los anteriores).
 */
import type { LandingErrors, LandingZone } from './Landing';
import { trickParams as defaultTrickParams, type TrickParams } from './params';

/** Trucos de pose (se mantienen con una tecla y vuelven solos al soltarla). */
export type ArrowTrick = 'whip' | 'tabletop' | 'noHander';
export type FlipName = 'backflip' | 'frontflip';
export type TrickName = ArrowTrick | 'spin' | FlipName;
export const ARROW_TRICKS: ArrowTrick[] = ['whip', 'tabletop', 'noHander'];
/** Todos, en el orden en que se nombran en el HUD. */
export const TRICK_NAMES: TrickName[] = ['backflip', 'frontflip', 'spin', 'whip', 'tabletop', 'noHander'];
export const TRICK_LABEL: Record<TrickName, string> = {
  whip: 'Whip',
  tabletop: 'Tabletop',
  noHander: 'No-hander',
  spin: '360',
  backflip: 'Backflip',
  frontflip: 'Frontflip',
};

/** Desglose de los puntos de un salto (antes de aplicar cómo se aterriza). */
export interface JumpScore {
  /** Trucos que cuentan, en orden de TRICK_NAMES. */
  names: TrickName[];
  /** Vueltas completas del giro (0 si no hay 360). */
  spins: number;
  /** Vueltas completas del flip (0 si no hay flip). */
  flips: number;
  /** Suma de puntos base. */
  base: number;
  /** Multiplicador por tiempo de aire (≥ 1). */
  airMult: number;
  /** Multiplicador de combo: 1, combo2 o combo3. */
  comboMult: number;
  /** base × airMult × comboMult, redondeado. */
  raw: number;
}

export interface TrickInput {
  /** -1 whip a la izquierda (←), +1 a la derecha (→). */
  whip: number;
  /** Z */
  tabletop: boolean;
  /** X */
  noHander: boolean;
  /** +1 frontflip (↑), -1 backflip (↓), 0 nada. Lo usa la Bike (cabeceo), no la pose. */
  flip?: number;
}

export const NO_TRICKS: TrickInput = { whip: 0, tabletop: false, noHander: false, flip: 0 };

export interface TrickResult extends JumpScore {
  zone: LandingZone;
  /** Puntos que se suman (0 en caída). */
  points: number;
  /** s de aire del salto. */
  airTime: number;
}

/** Puntos base de cada truco. */
function baseOf(n: TrickName, p: TrickParams): number {
  const base: Record<TrickName, number> = {
    whip: p.whipBase,
    tabletop: p.tabletopBase,
    noHander: p.noHanderBase,
    spin: p.spinBase,
    backflip: p.backflipBase,
    frontflip: p.frontflipBase,
  };
  return base[n];
}

/** s mínimos de aire del salto para que el truco cuente. */
function minAirOf(n: TrickName, p: TrickParams): number {
  const min: Record<TrickName, number> = {
    whip: p.whipMinAir,
    tabletop: p.tabletopMinAir,
    noHander: p.noHanderMinAir,
    spin: p.spinMinAir,
    backflip: p.flipMinAir,
    frontflip: p.flipMinAir,
  };
  return min[n];
}

/**
 * Vueltas completas de giro (360°) que se ven ya hechas con `spin` rad girados en el aire: una
 * vuelta cuenta desde 360° − cleanYaw (a partir de ahí, aterrizando, el rumbo queda dentro del limpio).
 */
export function completedSpins(spin: number, cleanYawDeg: number): number {
  const deg = (Math.abs(spin) * 180) / Math.PI;
  return Math.floor((deg + cleanYawDeg + 1e-9) / 360);
}

/**
 * Vueltas de giro que cuentan al aterrizar: las completas, solo si se aterriza con el rumbo a menos
 * de cleanYaw de la dirección de avance. Con media vuelta no hay 360 (y el aterrizaje es caída).
 */
export function landedSpins(spin: number, yawErrorDeg: number, cleanYawDeg: number): number {
  if (Math.abs(yawErrorDeg) > cleanYawDeg) return 0;
  return completedSpins(spin, cleanYawDeg);
}

/**
 * Cabeceo que hay que haber dado con ↑ / ↓ (en su sentido) para que un flip cuente: así W/S, que
 * dan el cabeceo normal, nunca cuentan como flip.
 */
export const FLIP_MIN_KEYED = Math.PI;

/**
 * Vueltas de flip completas (con signo: + backflip, − frontflip). `progress`: cabeceo de la bici
 * menos la pendiente del suelo donde cae (rad, sin envolver); una vuelta cuenta desde 360° −
 * cleanPitch. `keyed`: cabeceo dado con ↑ / ↓ (rad, + = morro arriba); tiene que ir en el mismo
 * sentido y llegar a FLIP_MIN_KEYED. Solo cuenta un sentido por salto.
 */
export function completedFlips(progress: number, keyed: number, cleanPitchDeg: number): number {
  if (Math.abs(keyed) < FLIP_MIN_KEYED - 1e-9 || Math.sign(progress) !== Math.sign(keyed)) return 0;
  const deg = (Math.abs(progress) * 180) / Math.PI;
  return Math.sign(progress) * Math.floor((deg + cleanPitchDeg + 1e-9) / 360);
}

/** Vueltas de flip que cuentan al aterrizar: solo con el cabeceo dentro del limpio. */
export function landedFlips(progress: number, pitchErrorDeg: number, keyed: number, cleanPitchDeg: number): number {
  if (Math.abs(pitchErrorDeg) > cleanPitchDeg) return 0;
  return completedFlips(progress, keyed, cleanPitchDeg);
}

/** Nombre del flip por el signo de las vueltas (+ backflip, − frontflip). */
export function flipName(flips: number): FlipName | null {
  return flips > 0 ? 'backflip' : flips < 0 ? 'frontflip' : null;
}

/** Multiplicador por tiempo de aire: 1 hasta airBonusStart y luego lineal, con tope airBonusMax. */
export function airMultiplier(airTime: number, p: TrickParams): number {
  const m = 1 + p.airBonusRate * Math.max(0, airTime - p.airBonusStart);
  return Math.max(1, Math.min(p.airBonusMax, m));
}

/** Multiplicador de combo por número de trucos distintos en el mismo salto. */
export function comboMultiplier(count: number, p: TrickParams): number {
  return count >= 3 ? p.combo3 : count === 2 ? p.combo2 : 1;
}

/**
 * Puntos de un salto con los trucos `done` (ya mantenidos lo suficiente), `airTime` s de aire y
 * `spins` vueltas completas de giro y `flips` de flip (+ backflip, − frontflip). Los que no llegan
 * a su tiempo mínimo de aire no cuentan. Solo un flip por salto: el del signo de `flips`.
 */
export function scoreJump(done: readonly TrickName[], airTime: number, spins: number, p: TrickParams, flips = 0): JumpScore {
  const all = new Set<TrickName>(done.filter((n) => n !== 'backflip' && n !== 'frontflip'));
  if (spins > 0) all.add('spin');
  const flip = flipName(flips);
  if (flip) all.add(flip);
  const names = TRICK_NAMES.filter((n) => all.has(n) && airTime >= minAirOf(n, p) - 1e-9);
  const counted = names.includes('spin') ? spins : 0;
  const flipCount = flip && names.includes(flip) ? Math.abs(flips) : 0;
  let base = 0;
  for (const n of names) base += baseOf(n, p) * (n === 'spin' ? counted : n === flip ? flipCount : 1);
  const airMult = names.length > 0 ? airMultiplier(airTime, p) : 1;
  const comboMult = comboMultiplier(names.length, p);
  return { names, spins: counted, flips: flipCount, base, airMult, comboMult, raw: Math.round(base * airMult * comboMult) };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t: number) => t * t * (3 - 2 * t);

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

/**
 * Tope duro del whip, en grados: ni con whipYaw o whipRoll más altos en el panel la bici llega a
 * ponerse de espaldas ni a darse la vuelta. El 360 solo se hace con A/D.
 */
export const WHIP_ANGLE_LIMIT = 90;

/** Lleva `cur` hacia `target`: hacia fuera en trickInTime y de vuelta a 0 en trickOutTime. */
function drive(cur: number, target: number, dt: number, p: TrickParams): number {
  const inRate = 1 / Math.max(p.trickInTime, 1e-3);
  const outRate = 1 / Math.max(p.trickOutTime, 1e-3);
  if (target === 0 || (cur !== 0 && Math.sign(cur) !== Math.sign(target))) return approach(cur, 0, outRate * dt);
  return approach(cur, target, inRate * dt);
}

export class Tricks {
  /** Cuánto está hecho cada truco: whip de -1 a 1, tabletop y no-hander de 0 a 1. */
  whip = 0;
  tabletop = 0;
  noHander = 0;
  /** Tecla del whip y del tabletop pulsada ahora mismo en el aire. */
  whipHeld = false;
  tabletopHeld = false;
  /** Segundos que se ha mantenido cada tecla en el aire en el salto actual. */
  readonly held: Record<ArrowTrick, number> = { whip: 0, tabletop: 0, noHander: 0 };
  /** s de aire del salto actual (cuenta en step() mientras se está en el aire). */
  airTime = 0;
  /** Resultado del último aterrizaje. */
  lastResult: TrickResult | null = null;
  /** Suma de puntos de la sesión (hasta la puntuación de verdad del H6). */
  total = 0;

  constructor(readonly p: TrickParams = defaultTrickParams) {}

  reset(): void {
    this.whip = this.tabletop = this.noHander = 0;
    this.whipHeld = this.tabletopHeld = false;
    this.clearHeld();
    this.airTime = 0;
    this.lastResult = null;
  }

  /** Nuevo salto: empieza la cuenta de tiempo de cada truco. */
  takeoff(): void {
    this.clearHeld();
    this.airTime = 0;
  }

  /** Las flechas solo actúan en el aire; en el suelo todo vuelve a 0. */
  step(dt: number, input: TrickInput, airborne: boolean): void {
    const whipIn = airborne ? Math.sign(input.whip) : 0;
    const tableIn = airborne && input.tabletop ? 1 : 0;
    const handsIn = airborne && input.noHander ? 1 : 0;
    this.whipHeld = whipIn !== 0;
    this.tabletopHeld = tableIn === 1;
    // Tope duro: el whip nunca pasa de ±1 (su ángulo máximo), por mucho que se mantenga la flecha.
    this.whip = clamp(drive(this.whip, whipIn, dt, this.p), -1, 1);
    this.tabletop = drive(this.tabletop, tableIn, dt, this.p);
    this.noHander = drive(this.noHander, handsIn, dt, this.p);
    if (airborne) {
      this.airTime += dt;
      if (whipIn !== 0) this.held.whip += dt;
      if (tableIn) this.held.tabletop += dt;
      if (handsIn) this.held.noHander += dt;
    }
  }

  /** Trucos de flechas hechos en este salto (mantenidos al menos trickMinHold). */
  get names(): ArrowTrick[] {
    return ARROW_TRICKS.filter((n) => this.held[n] >= this.p.trickMinHold);
  }

  /** Puntos del salto actual si aterrizara limpio ahora, con `spins` vueltas de giro y `flips` de flip. */
  score(spins = 0, flips = 0): JumpScore {
    return scoreJump(this.names, this.airTime, spins, this.p, flips);
  }

  /** Puntos del salto actual (sin giro) si aterrizara limpio ahora. */
  get jumpPoints(): number {
    return this.score().raw;
  }

  /** Giro visual de la bici sobre su eje vertical, en grados (+ = morro a la izquierda). */
  get yawOffset(): number {
    // (+ 0 evita devolver -0)
    const max = clamp(this.p.whipYaw, 0, WHIP_ANGLE_LIMIT);
    return clamp(-Math.sign(this.whip) * this.whipFraction * max, -max, max) + 0;
  }

  /** Inclinación lateral visual de la bici, en grados (+ = la parte de arriba hacia la derecha). */
  get rollOffset(): number {
    const max = clamp(this.p.whipRoll, 0, WHIP_ANGLE_LIMIT);
    const w = clamp(Math.sign(this.whip) * this.whipFraction * max, -max, max);
    const t = smooth(clamp(this.tabletop, 0, 1)) * this.p.tabletopRoll;
    return w + t + 0;
  }

  /** Fracción del máximo a la que está el whip y el tabletop (lo que se ve), de 0 a 1. */
  get whipFraction(): number {
    return smooth(clamp(Math.abs(this.whip), 0, 1));
  }
  get tabletopFraction(): number {
    return smooth(clamp(this.tabletop, 0, 1));
  }

  /**
   * ¿Caída al tocar suelo ahora? Solo con la tecla del whip o del tabletop aún pulsada y el truco
   * a trickCrashFraction del máximo o más. Soltada a tiempo (aunque quede algo), o pulsada tan
   * tarde que apenas se ha torcido, no es caída. El no-hander nunca tira.
   */
  crashesOnLanding(): boolean {
    const f = this.p.trickCrashFraction;
    return (this.whipHeld && this.whipFraction >= f) || (this.tabletopHeld && this.tabletopFraction >= f);
  }

  /** Lo que queda de truco al tocar suelo, como error de aterrizaje. */
  residue(): LandingErrors {
    return { pitch: 0, roll: this.rollOffset, yaw: this.yawOffset };
  }

  /**
   * Aterrizaje: se cobra el salto. Limpio suma todo, sucio multiplica por trickDirtyFactor y caída
   * lo pierde (los puntos de saltos anteriores no se tocan). `spins`: vueltas completas de giro;
   * `flips`: de flip (+ backflip, − frontflip).
   */
  land(zone: LandingZone, spins = 0, flips = 0): TrickResult {
    const s = this.score(spins, flips);
    const factor = zone === 'limpio' ? 1 : zone === 'sucio' ? this.p.trickDirtyFactor : 0;
    const points = Math.round(s.raw * factor);
    this.lastResult = { ...s, zone, points, airTime: this.airTime };
    this.total += points;
    this.clearHeld();
    return this.lastResult;
  }

  private clearHeld(): void {
    for (const n of ARROW_TRICKS) this.held[n] = 0;
  }
}
