/**
 * Trucos mínimos con las flechas (versión reducida adelantada del H6): whip, tabletop y no-hander.
 * Lógica pura, sin render. Los trucos son solo un desplazamiento visual del modelo: no cambian la
 * velocidad ni la trayectoria. Lo único que tocan de la física es el aterrizaje: si tocas suelo con
 * el whip o el tabletop aún pulsado y la bici torcida más de trickCrashFraction del máximo, es
 * caída; si no, lo que quede del truco cuenta como error lateral y de rumbo (como mucho, sucio).
 */
import type { LandingErrors, LandingZone } from './Landing';
import { trickParams as defaultTrickParams, type TrickParams } from './params';

export type TrickName = 'whip' | 'tabletop' | 'noHander';
export const TRICK_NAMES: TrickName[] = ['whip', 'tabletop', 'noHander'];
export const TRICK_LABEL: Record<TrickName, string> = {
  whip: 'Whip',
  tabletop: 'Tabletop',
  noHander: 'No-hander',
};

export interface TrickInput {
  /** -1 whip a la izquierda (←), +1 a la derecha (→). */
  whip: number;
  /** ↑ */
  tabletop: boolean;
  /** ↓ */
  noHander: boolean;
}

export const NO_TRICKS: TrickInput = { whip: 0, tabletop: false, noHander: false };

export interface TrickResult {
  zone: LandingZone;
  /** Puntos que se suman (0 en caída). */
  points: number;
  /** Puntos del salto antes de aplicar la zona. */
  raw: number;
  names: TrickName[];
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t: number) => t * t * (3 - 2 * t);

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

/** Tope de seguridad del giro del whip: nunca llega a dar la vuelta, ni subiendo el parámetro. */
export const WHIP_YAW_LIMIT = 120;

/** Lleva `cur` hacia `target`: hacia fuera en `inTime` y de vuelta a 0 en trickOutTime. */
function drive(cur: number, target: number, dt: number, p: TrickParams, inTime = p.trickInTime): number {
  const inRate = 1 / Math.max(inTime, 1e-3);
  const outRate = 1 / Math.max(p.trickOutTime, 1e-3);
  if (target === 0 || (cur !== 0 && Math.sign(cur) !== Math.sign(target))) return approach(cur, 0, outRate * dt);
  return approach(cur, target, inRate * dt);
}

export class Tricks {
  /** Cuánto está hecho cada truco: whip de -1 a 1, tabletop y no-hander de 0 a 1. */
  whip = 0;
  tabletop = 0;
  noHander = 0;
  /** Fracción más alta del whip en este salto (para los puntos), de 0 a 1. */
  whipPeak = 0;
  /** Tecla del whip y del tabletop pulsada ahora mismo en el aire. */
  whipHeld = false;
  tabletopHeld = false;
  /** Segundos que se ha mantenido cada tecla en el aire en el salto actual. */
  readonly held: Record<TrickName, number> = { whip: 0, tabletop: 0, noHander: 0 };
  /** Resultado del último aterrizaje. */
  lastResult: TrickResult | null = null;
  /** Suma de puntos de la sesión (hasta la puntuación de verdad del H6). */
  total = 0;

  constructor(readonly p: TrickParams = defaultTrickParams) {}

  reset(): void {
    this.whip = this.tabletop = this.noHander = 0;
    this.whipHeld = this.tabletopHeld = false;
    this.clearHeld();
    this.lastResult = null;
  }

  /** Nuevo salto: empieza la cuenta de tiempo de cada truco. */
  takeoff(): void {
    this.clearHeld();
  }

  /** Las flechas solo actúan en el aire; en el suelo todo vuelve a 0. */
  step(dt: number, input: TrickInput, airborne: boolean): void {
    const whipIn = airborne ? Math.sign(input.whip) : 0;
    const tableIn = airborne && input.tabletop ? 1 : 0;
    const handsIn = airborne && input.noHander ? 1 : 0;
    this.whipHeld = whipIn !== 0;
    this.tabletopHeld = tableIn === 1;
    // El whip sube suave con el tiempo que mantienes la flecha, en whipRiseTime, hasta el tope.
    this.whip = drive(this.whip, whipIn, dt, this.p, this.p.whipRiseTime);
    this.tabletop = drive(this.tabletop, tableIn, dt, this.p);
    this.noHander = drive(this.noHander, handsIn, dt, this.p);
    if (airborne) {
      if (whipIn !== 0) this.held.whip += dt;
      this.whipPeak = Math.max(this.whipPeak, this.whipFraction);
      if (tableIn) this.held.tabletop += dt;
      if (handsIn) this.held.noHander += dt;
    }
  }

  /** Trucos que cuentan en este salto (mantenidos al menos trickMinHold). */
  get names(): TrickName[] {
    return TRICK_NAMES.filter((n) => this.held[n] >= this.p.trickMinHold);
  }

  /**
   * Puntos del salto actual. Whip: whipPoints por un whip a tope, en proporción al ángulo máximo
   * alcanzado. Tabletop y no-hander: puntos por segundo × tiempo mantenido.
   */
  get jumpPoints(): number {
    const pts: Record<TrickName, number> = {
      whip: this.p.whipPoints * this.whipPeak,
      tabletop: this.p.tabletopPoints * this.held.tabletop,
      noHander: this.p.noHanderPoints * this.held.noHander,
    };
    let sum = 0;
    for (const n of this.names) sum += pts[n];
    return Math.round(sum);
  }

  /**
   * Whip, en grados (+ 0 evita devolver -0). Con → la trasera se abre hacia la derecha alrededor
   * de la rueda delantera, así que el morro queda a la izquierda de la línea de vuelo (+). La bici
   * se inclina hacia el lado contrario a ese giro (a la derecha, +) y el manillar gira hacia el
   * lado del whip (a la derecha, -). Con ← todo al revés.
   */
  get whipYawOffset(): number {
    return Math.sign(this.whip) * this.whipFraction * Math.min(this.p.whipMaxYaw, WHIP_YAW_LIMIT) + 0;
  }
  get whipRollOffset(): number {
    return Math.sign(this.whip) * this.whipFraction * this.p.whipRoll + 0;
  }
  get barOffset(): number {
    return -Math.sign(this.whip) * this.whipFraction * this.p.whipBarAngle + 0;
  }
  get tabletopRollOffset(): number {
    return this.tabletopFraction * this.p.tabletopRoll;
  }

  /** Giro visual total de la bici sobre su eje vertical, en grados (+ = morro a la izquierda). */
  get yawOffset(): number {
    return this.whipYawOffset;
  }

  /** Inclinación lateral visual total, en grados (+ = la parte de arriba hacia la derecha). */
  get rollOffset(): number {
    return this.whipRollOffset + this.tabletopRollOffset + 0;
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

  /** Aterrizaje: limpio suma todo, sucio multiplica por trickDirtyFactor y caída lo pierde. */
  land(zone: LandingZone): TrickResult {
    const raw = this.jumpPoints;
    const factor = zone === 'limpio' ? 1 : zone === 'sucio' ? this.p.trickDirtyFactor : 0;
    const points = Math.round(raw * factor);
    this.lastResult = { zone, points, raw, names: this.names };
    this.total += points;
    this.clearHeld();
    return this.lastResult;
  }

  private clearHeld(): void {
    for (const n of TRICK_NAMES) this.held[n] = 0;
    this.whipPeak = 0;
  }
}
