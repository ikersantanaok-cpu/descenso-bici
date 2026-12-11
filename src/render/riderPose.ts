/**
 * Pose del piloto en el aire, solo visual. Sin Three.js, así se prueba con Vitest.
 *
 * pose = +1: encogido (justo después de despegar, absorbe el labio).
 * pose = -1: estirado (poco antes de aterrizar, piernas hacia el suelo).
 * pose =  0: normal (en el suelo).
 */
export interface PoseParams {
  airTuckDepth: number;
  airExtendHeight: number;
  airExtendLead: number;
  airPoseRate: number;
  crouchDepth: number;
}

/** Pose a la que tiende el piloto ahora mismo. */
export function poseTarget(grounded: boolean, timeToLand: number | null, p: PoseParams): number {
  if (grounded) return 0;
  if (timeToLand !== null && timeToLand <= p.airExtendLead) return -1;
  return 1;
}

/** Un paso del suavizado de la pose hacia su objetivo. */
export function stepPose(pose: number, target: number, dt: number, p: PoseParams): number {
  return pose + (target - pose) * (1 - Math.exp(-p.airPoseRate * dt));
}

/**
 * Cuánto baja (positivo) o sube (negativo) la cabeza del piloto, en m, sumando el agachado
 * con Shift (crouch de 0 a 1) y la pose del aire.
 */
export function riderDrop(crouch: number, pose: number, p: PoseParams): number {
  return p.crouchDepth * crouch + p.airTuckDepth * Math.max(0, pose) - p.airExtendHeight * Math.max(0, -pose);
}
