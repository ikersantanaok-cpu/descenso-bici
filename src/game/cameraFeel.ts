import type { cameraParams } from './params';

/**
 * Sensación de velocidad de la cámara, sin Three.js (se prueba con Vitest): FOV, retraso,
 * vibración al ir rápido y golpe al aterrizar.
 */
export type CameraFeelParams = typeof cameraParams;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (u: number) => u * u * (3 - 2 * u);

/** De 0 (parado o por debajo de `min`) a 1 (a `ref` o más), con arranque y llegada suaves. */
export function speedAmount(speed: number, min: number, ref: number): number {
  return smooth(clamp01((speed - min) / Math.max(0.01, ref - min)));
}

/** FOV objetivo a esta velocidad (grados). */
export function speedFov(speed: number, p: CameraFeelParams): number {
  return p.fovBase + (p.fovMax - p.fovBase) * speedAmount(speed, 0, p.fovRefSpeed);
}

/** Distancia de la cámara detrás de la bici a esta velocidad (se queda atrás al ir rápido). */
export function speedDistance(speed: number, p: CameraFeelParams): number {
  return p.distance + p.speedLag * speedAmount(speed, 0, p.fovRefSpeed);
}

/**
 * Vibración suave (no aleatoria) de la cámara rodando rápido por el suelo, en m: suma de senos a
 * frecuencias que no se repiten, como el traqueteo del terreno. En el aire, 0.
 */
export function speedShake(t: number, speed: number, grounded: boolean, p: CameraFeelParams): { x: number; y: number } {
  if (!grounded || p.speedShake <= 0) return { x: 0, y: 0 };
  const a = p.speedShake * speedAmount(speed, p.speedShakeMin, Math.max(p.speedShakeMin + 0.01, p.fovRefSpeed));
  const w = 2 * Math.PI * t;
  return {
    x: a * (0.6 * Math.sin(w * 7.3) + 0.4 * Math.sin(w * 13.1 + 1.7)),
    y: a * (0.6 * Math.sin(w * 9.7 + 0.5) + 0.4 * Math.sin(w * 16.9 + 2.3)),
  };
}

/**
 * Golpe de cámara al aterrizar: un muelle con amortiguamiento crítico que baja y vuelve sin rebotar.
 * El hundimiento máximo es landingDip × (impacto − landingDipMin), como mucho landingDipMax.
 */
export class LandingDip {
  /** m (negativo = hacia abajo). */
  offset = 0;
  private vel = 0;

  kick(impact: number, p: CameraFeelParams): void {
    const depth = Math.min(p.landingDipMax, p.landingDip * Math.max(0, impact - p.landingDipMin));
    if (depth <= 0) return;
    // Con amortiguamiento crítico y velocidad inicial v0, el máximo es v0 / (k·e).
    this.vel = Math.min(this.vel, -depth * p.landingDipStiffness * Math.E);
  }

  step(dt: number, p: CameraFeelParams): void {
    // Solución exacta del muelle críticamente amortiguado: x(t) = (x0 + (v0 + k·x0)·t)·e^(−k·t).
    const k = p.landingDipStiffness;
    const x0 = this.offset;
    const v0 = this.vel;
    const c = v0 + k * x0;
    const e = Math.exp(-k * dt);
    this.offset = (x0 + c * dt) * e;
    this.vel = (v0 - k * c * dt) * e;
  }

  reset(): void {
    this.offset = this.vel = 0;
  }
}
