/**
 * Postura visual de la bici en el suelo: inclinación al girar y giro de la rueda delantera.
 * Solo visual, sin tocar la física. Sin Three.js, así se prueba con Vitest.
 */
export interface BikePoseParams {
  leanFromSteer: number;
  leanFullSpeed: number;
  frontWheelSteerAngle: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Inclinación lateral en grados (+ = hacia la derecha) a partir de la entrada de dirección, no del
 * giro que ya lleva la bici: así se inclina en cuanto pulsas A/D. Crece con la velocidad hasta
 * leanFullSpeed; parada no se inclina. En el aire, 0.
 */
export function groundLean(steer: number, speed: number, grounded: boolean, p: BikePoseParams): number {
  if (!grounded) return 0;
  const k = clamp(speed / Math.max(p.leanFullSpeed, 1e-3), 0, 1);
  return clamp(steer, -1, 1) * k * p.leanFromSteer + 0;
}

/**
 * Giro visual de la rueda delantera y el manillar, en grados, sobre el eje de la dirección
 * (+ = hacia la izquierda, como el rumbo). D (steer > 0) gira a la derecha. En el aire, 0.
 */
export function frontSteerAngle(steer: number, grounded: boolean, p: BikePoseParams): number {
  if (!grounded) return 0;
  return -clamp(steer, -1, 1) * p.frontWheelSteerAngle + 0;
}
