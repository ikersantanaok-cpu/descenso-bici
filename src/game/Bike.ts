import { groundNormal, profileAlong, type HeightField, type Vec3 } from '../world/Ground';
import { params as defaultParams, type BikeParams } from './params';

/** Lo que la bici necesita del teclado en un paso de física. */
export interface BikeInput {
  /** -1 izquierda, +1 derecha. */
  steer: number;
  brake: boolean;
  /** Espacio pulsado en este paso (flanco, no mantenido). */
  jump: boolean;
}

export const NO_INPUT: BikeInput = { steer: 0, brake: false, jump: false };

export type TakeoffCause = 'cresta' | 'salto' | 'cresta+salto';

export interface TakeoffInfo {
  cause: TakeoffCause;
  x: number;
  z: number;
  speed: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

/**
 * Bici arcade: un punto con velocidad que se mueve sobre la función de altura.
 * Sin dependencias de render, así se prueba con Vitest.
 *
 * Convenciones: Y arriba. El rumbo `yaw` apunta en la dirección horizontal (sin yaw, cos yaw),
 * así que con yaw = 0 la bici mira hacia +Z.
 */
export class Bike {
  x = 0;
  y = 0;
  z = 0;
  /** Velocidad 3D. En el suelo se deriva de `speed`; en el aire manda ella. */
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  /** m/s a lo largo del suelo (solo tiene sentido en el suelo). */
  speed = 0;
  /** Dirección suavizada, de -1 a 1. */
  steer = 0;
  grounded = true;
  airTime = 0;

  /** Orientación para el modelo 3D: hacia dónde mira y qué es "arriba". */
  readonly forward: Vec3 = { x: 0, y: 0, z: 1 };
  readonly up: Vec3 = { x: 0, y: 1, z: 0 };

  lastTakeoff: TakeoffInfo | null = null;
  /** Segundos en el aire del último salto ya aterrizado. */
  lastAirTime = 0;

  constructor(
    readonly ground: HeightField,
    readonly p: BikeParams = defaultParams,
  ) {}

  get totalSpeed(): number {
    return this.grounded ? this.speed : Math.hypot(this.vx, this.vy, this.vz);
  }

  reset(x: number, z: number, yaw: number, speed = 0): void {
    this.x = x;
    this.z = z;
    this.y = this.ground.height(x, z);
    this.yaw = yaw;
    this.speed = speed;
    this.steer = 0;
    this.grounded = true;
    this.airTime = 0;
    this.lastTakeoff = null;
    this.lastAirTime = 0;
    this.updateGroundFrame(Math.sin(yaw), Math.cos(yaw));
  }

  step(dt: number, input: BikeInput): void {
    const target = clamp(input.steer, -1, 1);
    this.steer = approach(this.steer, target, dt / Math.max(this.p.steerRamp, 1e-3));
    if (this.grounded) this.stepGround(dt, input);
    else this.stepAir(dt);
  }

  private stepGround(dt: number, input: BikeInput): void {
    const p = this.p;
    const g = p.gravity * p.gravityScale;

    // Dirección: el giro máximo baja al subir la velocidad, y parado casi no se gira.
    const turn =
      (p.turnRate / (1 + this.speed * p.turnSpeedFalloff)) * Math.min(1, this.speed / p.turnMinSpeed);
    this.yaw -= this.steer * turn * dt;
    const dx = Math.sin(this.yaw);
    const dz = Math.cos(this.yaw);

    const prof = profileAlong(this.ground, this.x, this.z, dx, dz, p.curvatureSampleStep);
    const cos = 1 / Math.sqrt(1 + prof.slope * prof.slope);
    const sin = prof.slope * cos;

    // Aceleración a lo largo del suelo: gravedad proyectada en la pendiente, aire, rodadura y freno.
    let a = -g * sin - p.airDrag * this.speed * this.speed;
    if (this.speed > 0) a -= p.rollingResistance;
    if (input.brake) a -= p.brakeForce;
    this.speed = clamp(this.speed + a * dt, 0, p.maxSpeed);

    // Despegue físico: en una cresta, si v²·κ > g·cos(pendiente) el suelo cae más rápido
    // de lo que la gravedad puede curvar la trayectoria, y la bici lo deja.
    const crest = prof.curvature > 0 && this.speed * this.speed * prof.curvature > g * cos;
    if (crest || input.jump) {
      this.takeoff(dx, dz, sin, cos, crest, input.jump);
      this.stepAir(dt);
      return;
    }

    const horizontal = this.speed * cos;
    this.x += dx * horizontal * dt;
    this.z += dz * horizontal * dt;
    this.y = this.ground.height(this.x, this.z);
    this.vx = dx * horizontal;
    this.vy = this.speed * sin;
    this.vz = dz * horizontal;
    this.updateGroundFrame(dx, dz);
  }

  private takeoff(dx: number, dz: number, sin: number, cos: number, crest: boolean, jump: boolean): void {
    this.vx = dx * this.speed * cos;
    this.vy = this.speed * sin;
    this.vz = dz * this.speed * cos;
    if (jump) {
      // Espacio suma un impulso extra en la dirección de la normal del suelo.
      const n = groundNormal(this.ground, this.x, this.z, this.p.curvatureSampleStep);
      this.vx += n.x * this.p.jumpImpulse;
      this.vy += n.y * this.p.jumpImpulse;
      this.vz += n.z * this.p.jumpImpulse;
    }
    this.grounded = false;
    this.airTime = 0;
    this.lastTakeoff = {
      cause: crest ? (jump ? 'cresta+salto' : 'cresta') : 'salto',
      x: this.x,
      z: this.z,
      speed: this.speed,
    };
  }

  private stepAir(dt: number): void {
    const g = this.p.gravity * this.p.gravityScale;
    // Integración exacta de la parábola (con Euler la bici caería el doble en el primer
    // paso y, justo en el umbral de despegue, volvería a tocar suelo en el mismo frame).
    this.x += this.vx * dt;
    this.y += this.vy * dt - 0.5 * g * dt * dt;
    this.z += this.vz * dt;
    this.vy -= g * dt;
    this.airTime += dt;

    const h = this.ground.height(this.x, this.z);
    if (this.y <= h) {
      this.land(h);
      return;
    }
    this.updateAirFrame();
  }

  /** Trayectoria balística termina: la velocidad se proyecta sobre el suelo en la dirección del rumbo. */
  private land(h: number): void {
    this.y = h;
    const dx = Math.sin(this.yaw);
    const dz = Math.cos(this.yaw);
    const prof = profileAlong(this.ground, this.x, this.z, dx, dz, this.p.curvatureSampleStep);
    const cos = 1 / Math.sqrt(1 + prof.slope * prof.slope);
    const sin = prof.slope * cos;
    const along = (this.vx * dx + this.vz * dz) * cos + this.vy * sin;
    this.speed = clamp(along, 0, this.p.maxSpeed);
    this.grounded = true;
    this.lastAirTime = this.airTime;
    this.airTime = 0;
    this.updateGroundFrame(dx, dz);
  }

  private updateGroundFrame(dx: number, dz: number): void {
    const prof = profileAlong(this.ground, this.x, this.z, dx, dz, this.p.curvatureSampleStep);
    const cos = 1 / Math.sqrt(1 + prof.slope * prof.slope);
    this.forward.x = dx * cos;
    this.forward.y = prof.slope * cos;
    this.forward.z = dz * cos;
    const n = groundNormal(this.ground, this.x, this.z, this.p.curvatureSampleStep);
    this.up.x = n.x;
    this.up.y = n.y;
    this.up.z = n.z;
  }

  private updateAirFrame(): void {
    const len = Math.hypot(this.vx, this.vy, this.vz);
    if (len > 0.5) {
      this.forward.x = this.vx / len;
      this.forward.y = this.vy / len;
      this.forward.z = this.vz / len;
    }
    this.up.x = 0;
    this.up.y = 1;
    this.up.z = 0;
  }
}
