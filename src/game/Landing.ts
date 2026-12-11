/**
 * Zonas de aterrizaje: limpio, sucio o caída. Lógica pura, sin render (se prueba con Vitest).
 *
 * Se miden tres errores en grados:
 * - cabeceo: inclinación adelante/atrás de la bici respecto a la pendiente del suelo,
 * - lateral: inclinación de lado respecto al suelo,
 * - rumbo: ángulo entre la dirección de la bici y la de su velocidad horizontal.
 *
 * Por debajo del umbral "limpio" de cada eje no pasa nada. Entre "limpio" y "caída" el aterrizaje
 * es sucio: la gravedad (0 a 1) crece con el error y se pierde velocidad en proporción. Solo por
 * encima del umbral de caída de algún eje te caes.
 */
export type LandingZone = 'limpio' | 'sucio' | 'caida';
export type LandingAxis = 'cabeceo' | 'lateral' | 'rumbo';

export interface LandingErrors {
  pitch: number;
  roll: number;
  yaw: number;
}

export interface LandingParams {
  landCleanPitch: number;
  landCleanRoll: number;
  landCleanYaw: number;
  landCrashPitch: number;
  landCrashRoll: number;
  landCrashYaw: number;
  landDirtySpeedLoss: number;
}

export interface ZoneResult {
  zone: LandingZone;
  /** 0 en limpio, hasta 1 en el borde de la caída. */
  severity: number;
  /** Eje con más error relativo (el de la caída, si la hay), o null si es limpio. */
  axis: LandingAxis | null;
  /** Fracción de velocidad que se pierde (0 a 1). */
  speedLoss: number;
}

export const NO_ERRORS: LandingErrors = { pitch: 0, roll: 0, yaw: 0 };

const AXES: { axis: LandingAxis; key: keyof LandingErrors; clean: keyof LandingParams; crash: keyof LandingParams }[] =
  [
    { axis: 'cabeceo', key: 'pitch', clean: 'landCleanPitch', crash: 'landCrashPitch' },
    { axis: 'lateral', key: 'roll', clean: 'landCleanRoll', crash: 'landCrashRoll' },
    { axis: 'rumbo', key: 'yaw', clean: 'landCleanYaw', crash: 'landCrashYaw' },
  ];

/** Error relativo de un eje: 0 hasta el umbral limpio, 1 en el de caída, más de 1 si lo pasa. */
function ratio(err: number, clean: number, crash: number): number {
  const e = Math.abs(err);
  if (e <= clean) return 0;
  return (e - clean) / Math.max(1e-6, crash - clean);
}

function worst(errors: LandingErrors, p: LandingParams): { axis: LandingAxis | null; r: number } {
  let axis: LandingAxis | null = null;
  let r = 0;
  for (const a of AXES) {
    const ra = ratio(errors[a.key], p[a.clean], p[a.crash]);
    if (ra > r) {
      r = ra;
      axis = a.axis;
    }
  }
  return { axis, r };
}

/**
 * Clasifica un aterrizaje. `base` son los errores de la bici; `trick` los restos de un truco que
 * aún no ha vuelto a 0 (whip, tabletop) y se suman a rumbo y lateral. Los restos de truco pueden
 * ensuciar un aterrizaje, pero nunca convertirlo en caída: eso solo lo hace `base`.
 */
export function landingZone(base: LandingErrors, p: LandingParams, trick: LandingErrors = NO_ERRORS): ZoneResult {
  const b = worst(base, p);
  if (b.r > 1) return { zone: 'caida', severity: 1, axis: b.axis, speedLoss: 0 };
  const total = worst(
    { pitch: base.pitch + trick.pitch, roll: base.roll + trick.roll, yaw: base.yaw + trick.yaw },
    p,
  );
  if (total.r <= 0) return { zone: 'limpio', severity: 0, axis: null, speedLoss: 0 };
  const severity = Math.min(1, total.r);
  return { zone: 'sucio', severity, axis: total.axis, speedLoss: Math.min(1, p.landDirtySpeedLoss * severity) };
}
