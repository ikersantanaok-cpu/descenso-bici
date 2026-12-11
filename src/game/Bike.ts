import { groundNormal, profileAlong, type HeightField, type Vec3 } from '../world/Ground';
import { params as defaultParams, type BikeParams } from './params';

/** Lo que la bici necesita del teclado en un paso de física. */
export interface BikeInput {
  /** -1 izquierda, +1 derecha (A/D). En el suelo gira; en el aire rota la bici sobre el eje vertical. */
  steer: number;
  /** W: en el aire, cabeceo hacia delante. En el suelo no hace nada (no hay pedaleo). */
  forward: boolean;
  /** S: en el suelo frena; en el aire, cabeceo hacia atrás. */
  back: boolean;
  /** Shift: agacharse, y pump en la bajada de un roller. */
  crouch: boolean;
  /** Espacio pulsado en este paso (flanco, no mantenido). */
  jump: boolean;
}

export const NO_INPUT: BikeInput = { steer: 0, forward: false, back: false, crouch: false, jump: false };

export type TakeoffCause = 'cresta' | 'salto' | 'cresta+salto';
export type CrashReason = 'cabeceo' | 'rumbo';

export interface TakeoffInfo {
  cause: TakeoffCause;
  x: number;
  z: number;
  speed: number;
}

export interface LandingInfo {
  airTime: number;
  /** m/s de la velocidad contra el suelo (componente normal). */
  impact: number;
  /** Grados entre el cabeceo de la bici y la pendiente del suelo. */
  pitchError: number;
  /** Grados entre el rumbo de la bici y la dirección de avance. */
  yawError: number;
  crash: CrashReason | null;
}

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

/** Ángulo equivalente en [-π, π). */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/**
 * Bici arcade: un punto con velocidad que se mueve sobre la función de altura.
 * Sin dependencias de render, así se prueba con Vitest.
 *
 * Convenciones: Y arriba. El rumbo `yaw` apunta en la dirección horizontal (sin yaw, cos yaw),
 * así que con yaw = 0 la bici mira hacia +Z. D gira a la derecha en pantalla (yaw baja).
 */
export class Bike {
  x = 0;
  y = 0;
  z = 0;
  /** Velocidad 3D. En el suelo se deriva de `speed`; en el aire manda ella. */
  vx = 0;
  vy = 0;
  vz = 0;
  /** Rumbo en el suelo (dirección en la que rueda). */
  yaw = 0;
  /** m/s a lo largo del suelo (solo tiene sentido en el suelo). */
  speed = 0;
  /** Dirección suavizada, de -1 a 1. */
  steer = 0;
  /** Giro en el aire suavizado, de -1 a 1. Empieza en 0 en cada despegue. */
  airSteer = 0;
  grounded = true;
  airTime = 0;
  crouching = false;
  /** true en los pasos en que el pump está empujando. */
  pumping = false;
  /** Motivo de la caída, o null si vas montado. Con caída la bici no se mueve hasta reset(). */
  crashed: CrashReason | null = null;

  /** Orientación del cuerpo de la bici: en el aire es independiente de la trayectoria. */
  bodyYaw = 0;
  bodyPitch = 0;
  /** Radianes girados sobre el eje vertical en el salto actual (para el 360 del H6). */
  airSpin = 0;

  /** Orientación para el modelo 3D: hacia dónde mira y qué es "arriba". */
  readonly forward: Vec3 = { x: 0, y: 0, z: 1 };
  readonly up: Vec3 = { x: 0, y: 1, z: 0 };

  lastTakeoff: TakeoffInfo | null = null;
  lastLanding: LandingInfo | null = null;
  /** Segundos en el aire del último salto ya aterrizado. */
  lastAirTime = 0;
  /** Cuenta de aterrizajes (para que el render detecte uno nuevo). */
  landings = 0;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private bufferedJump = false;
  private takeoffNormal: Vec3 = { x: 0, y: 1, z: 0 };
  /**
   * Teclas que ya estaban pulsadas al despegar: no actúan en el aire hasta que se sueltan.
   * Así, venir con W o girando con A/D no te pone de morro ni te hace girar sin querer.
   */
  private lockForward = false;
  private lockBack = false;
  private lockSteer = 0;

  constructor(
    readonly ground: HeightField,
    readonly p: BikeParams = defaultParams,
  ) {}

  get totalSpeed(): number {
    return this.grounded ? this.speed : Math.hypot(this.vx, this.vy, this.vz);
  }

  /** Rumbo de la trayectoria: en el suelo, el de la bici; en el aire, el de la velocidad. */
  get travelYaw(): number {
    if (this.grounded) return this.yaw;
    return Math.hypot(this.vx, this.vz) > 0.5 ? Math.atan2(this.vx, this.vz) : this.bodyYaw;
  }

  reset(x: number, z: number, yaw: number, speed = 0): void {
    this.x = x;
    this.z = z;
    this.y = this.ground.height(x, z);
    this.vx = this.vy = this.vz = 0;
    this.yaw = yaw;
    this.speed = speed;
    this.steer = 0;
    this.airSteer = 0;
    this.lockForward = this.lockBack = false;
    this.lockSteer = 0;
    this.grounded = true;
    this.airTime = 0;
    this.crouching = false;
    this.pumping = false;
    this.crashed = null;
    this.bodyYaw = yaw;
    this.bodyPitch = 0;
    this.airSpin = 0;
    this.lastTakeoff = null;
    this.lastLanding = null;
    this.lastAirTime = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.bufferedJump = false;
    this.updateGroundFrame(Math.sin(yaw), Math.cos(yaw));
  }

  step(dt: number, input: BikeInput): void {
    if (this.crashed) return;
    const target = clamp(input.steer, -1, 1);
    this.steer = approach(this.steer, target, dt / Math.max(this.p.steerRamp, 1e-3));
    this.crouching = input.crouch;
    if (this.grounded) this.stepGround(dt, input);
    else this.stepAir(dt, input);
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
    const drag = p.airDrag * (input.crouch ? p.crouchDragFactor : 1);
    let a = -g * sin - drag * this.speed * this.speed;
    if (this.speed > 0) a -= p.rollingResistance;
    if (input.back) a -= p.brakeForce;

    // Pump: agachado mientras el suelo baja más que la tendencia del trail (la bajada de un
    // roller), se suma un empuje proporcional a esa bajada extra. En pendiente uniforme no hace nada.
    this.pumping = false;
    if (input.crouch) {
      const w = p.pumpWindow;
      const ahead = this.ground.height(this.x + dx * w, this.z + dz * w);
      const behind = this.ground.height(this.x - dx * w, this.z - dz * w);
      const trend = (ahead - behind) / (2 * w);
      const drop = trend - prof.slope;
      if (drop > 0.005) {
        a += p.pumpForce * g * drop;
        this.pumping = true;
      }
    }
    this.speed = clamp(this.speed + a * dt, 0, p.maxSpeed);

    // Despegue físico: en una cresta, si v²·κ > g·cos(pendiente) el suelo cae más rápido
    // de lo que la gravedad puede curvar la trayectoria, y la bici lo deja.
    const crest = prof.curvature > 0 && this.speed * this.speed * prof.curvature > g * cos;
    const jump = input.jump || this.bufferedJump;
    this.bufferedJump = false;
    if (crest || jump) {
      this.takeoff(dx, dz, sin, cos, prof.slope, crest, jump, input);
      this.stepAir(dt, { ...input, jump: false });
      return;
    }

    const horizontal = this.speed * cos;
    this.x += dx * horizontal * dt;
    this.z += dz * horizontal * dt;
    this.y = this.ground.height(this.x, this.z);
    this.vx = dx * horizontal;
    this.vy = this.speed * sin;
    this.vz = dz * horizontal;
    this.bodyYaw = this.yaw;
    this.bodyPitch = Math.atan(prof.slope);
    this.updateGroundFrame(dx, dz);
  }

  private takeoff(
    dx: number,
    dz: number,
    sin: number,
    cos: number,
    slope: number,
    crest: boolean,
    jump: boolean,
    input: BikeInput,
  ): void {
    const p = this.p;
    this.lockForward = input.forward;
    this.lockBack = input.back;
    this.lockSteer = Math.sign(input.steer);
    this.airSteer = 0;
    this.vx = dx * this.speed * cos;
    this.vy = this.speed * sin;
    this.vz = dz * this.speed * cos;
    const n = groundNormal(this.ground, this.x, this.z, p.curvatureSampleStep);
    this.takeoffNormal = n;
    if (jump) {
      // Espacio suma un impulso extra en la dirección de la normal del suelo.
      this.vx += n.x * p.jumpImpulse;
      this.vy += n.y * p.jumpImpulse;
      this.vz += n.z * p.jumpImpulse;
    }
    this.grounded = false;
    this.pumping = false;
    this.airTime = 0;
    this.airSpin = 0;
    this.bodyYaw = this.yaw;
    this.bodyPitch = Math.atan(slope);
    // Coyote time: si despegas de una cresta sin pulsar, aún tienes un margen para saltar.
    this.coyoteTimer = crest && !jump ? p.coyoteTime : 0;
    this.jumpBufferTimer = 0;
    this.lastTakeoff = {
      cause: crest ? (jump ? 'cresta+salto' : 'cresta') : 'salto',
      x: this.x,
      z: this.z,
      speed: this.speed,
    };
  }

  private stepAir(dt: number, input: BikeInput): void {
    const p = this.p;
    const g = p.gravity * p.gravityScale;
    this.pumping = false;

    // Espacio en el aire: dentro del coyote time salta; si no, queda guardado (buffer) para el aterrizaje.
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (input.jump) {
      if (this.coyoteTimer > 0) {
        const n = this.takeoffNormal;
        this.vx += n.x * p.jumpImpulse;
        this.vy += n.y * p.jumpImpulse;
        this.vz += n.z * p.jumpImpulse;
        this.coyoteTimer = 0;
        if (this.lastTakeoff) this.lastTakeoff.cause = 'cresta+salto';
      } else {
        this.jumpBufferTimer = p.jumpBuffer;
      }
    }

    // Las teclas mantenidas desde el suelo no cuentan hasta soltarlas.
    if (!input.forward) this.lockForward = false;
    if (!input.back) this.lockBack = false;
    if (Math.sign(input.steer) !== this.lockSteer) this.lockSteer = 0;
    const forward = input.forward && !this.lockForward;
    const back = input.back && !this.lockBack;
    const steerIn = this.lockSteer !== 0 ? 0 : clamp(input.steer, -1, 1);
    this.airSteer = approach(this.airSteer, steerIn, dt / Math.max(p.steerRamp, 1e-3));

    // Cuerpo de la bici: W/S cabeceo, A/D giro. No cambian la trayectoria.
    const pitchInput = (forward ? 1 : 0) - (back ? 1 : 0);
    if (pitchInput !== 0) {
      this.bodyPitch -= pitchInput * p.airPitchRate * p.airControl * dt;
    } else {
      // Sin W/S la bici se coloca sola para aterrizar: al principio del vuelo sigue la trayectoria
      // y, según se acerca al suelo, pasa a la pendiente del punto donde va a tocar. (Alinearla solo
      // con la velocidad la dejaba de morro: al caer, la trayectoria apunta mucho más abajo que el suelo.)
      const velPitch = Math.atan2(this.vy, Math.hypot(this.vx, this.vz));
      const landing = this.predictLanding();
      let target = velPitch;
      if (landing) {
        const w = this.airTime / Math.max(1e-3, this.airTime + landing.t);
        target = velPitch + wrapAngle(landing.pitch - velPitch) * w;
      }
      this.bodyPitch += wrapAngle(target - this.bodyPitch) * (1 - Math.exp(-p.airAutoLevel * dt));
    }
    const dyaw = -this.airSteer * p.airYawRate * p.airControl * dt;
    this.bodyYaw += dyaw;
    this.airSpin += dyaw;
    // Sin A/D, un rumbo un poco torcido se endereza solo hacia la trayectoria. Solo dentro de
    // airYawAssistAngle: una media vuelta no se arregla sola.
    if (steerIn === 0 && Math.hypot(this.vx, this.vz) > 0.5) {
      const err = wrapAngle(Math.atan2(this.vx, this.vz) - this.bodyYaw);
      if (Math.abs(err) < p.airYawAssistAngle * DEG) {
        const fix = err * (1 - Math.exp(-p.airYawAutoLevel * dt));
        this.bodyYaw += fix;
        this.airSpin += fix;
      }
    }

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

  /**
   * Predice dónde toca el suelo la parábola actual: segundos hasta tocar y pendiente del suelo
   * ahí (en grados de cabeceo, a lo largo del rumbo de la bici). null si no toca en 4 s.
   */
  predictLanding(): { t: number; x: number; z: number; pitch: number } | null {
    const g = this.p.gravity * this.p.gravityScale;
    const h = 1 / 60;
    let prevT = 0;
    let prevGap = this.y - this.ground.height(this.x, this.z);
    for (let t = h; t <= 4; t += h) {
      const x = this.x + this.vx * t;
      const z = this.z + this.vz * t;
      const y = this.y + this.vy * t - 0.5 * g * t * t;
      const gap = y - this.ground.height(x, z);
      if (gap <= 0) {
        // interpolar el instante exacto entre las dos muestras
        const tl = prevT + (t - prevT) * (prevGap / Math.max(1e-6, prevGap - gap));
        const lx = this.x + this.vx * tl;
        const lz = this.z + this.vz * tl;
        const prof = profileAlong(
          this.ground,
          lx,
          lz,
          Math.sin(this.bodyYaw),
          Math.cos(this.bodyYaw),
          this.p.curvatureSampleStep,
        );
        return { t: tl, x: lx, z: lz, pitch: Math.atan(prof.slope) };
      }
      prevT = t;
      prevGap = gap;
    }
    return null;
  }

  /**
   * Fin del vuelo. Se compara el cabeceo de la bici con la pendiente del suelo y su rumbo con la
   * dirección de avance: si alguno pasa de crashAngle, caída. Si no, la bici se endereza hacia la
   * dirección de avance y la velocidad se proyecta sobre el suelo.
   */
  private land(h: number): void {
    const p = this.p;
    this.y = h;

    const travelYaw = Math.hypot(this.vx, this.vz) > 0.5 ? Math.atan2(this.vx, this.vz) : this.bodyYaw;
    const yawError = wrapAngle(this.bodyYaw - travelYaw);
    const bodyProf = profileAlong(
      this.ground,
      this.x,
      this.z,
      Math.sin(this.bodyYaw),
      Math.cos(this.bodyYaw),
      p.curvatureSampleStep,
    );
    const pitchError = wrapAngle(this.bodyPitch - Math.atan(bodyProf.slope));
    const n = groundNormal(this.ground, this.x, this.z, p.curvatureSampleStep);
    const impact = -(this.vx * n.x + this.vy * n.y + this.vz * n.z);

    const limit = p.crashAngle * DEG;
    const crash: CrashReason | null =
      Math.abs(pitchError) > limit ? 'cabeceo' : Math.abs(yawError) > limit ? 'rumbo' : null;

    this.lastAirTime = this.airTime;
    this.lastLanding = {
      airTime: this.airTime,
      impact,
      pitchError: pitchError / DEG,
      yawError: yawError / DEG,
      crash,
    };
    this.landings++;
    this.airTime = 0;
    this.grounded = true;
    this.coyoteTimer = 0;

    if (crash) {
      this.crashed = crash;
      this.speed = 0;
      this.vx = this.vy = this.vz = 0;
      this.jumpBufferTimer = 0;
      return;
    }

    this.yaw = travelYaw;
    const dx = Math.sin(travelYaw);
    const dz = Math.cos(travelYaw);
    const prof = profileAlong(this.ground, this.x, this.z, dx, dz, p.curvatureSampleStep);
    const cos = 1 / Math.sqrt(1 + prof.slope * prof.slope);
    const sin = prof.slope * cos;
    const along = (this.vx * dx + this.vz * dz) * cos + this.vy * sin;
    this.speed = clamp(along, 0, p.maxSpeed);
    this.bodyYaw = travelYaw;
    this.bodyPitch = Math.atan(prof.slope);

    // Buffer: si pulsaste Espacio justo antes de tocar, sale el salto en el siguiente paso.
    this.bufferedJump = this.jumpBufferTimer > 0;
    this.jumpBufferTimer = 0;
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

  /** En el aire el modelo sigue al cuerpo (cabeceo y giro), no a la trayectoria. */
  private updateAirFrame(): void {
    const cp = Math.cos(this.bodyPitch);
    const sp = Math.sin(this.bodyPitch);
    const sy = Math.sin(this.bodyYaw);
    const cy = Math.cos(this.bodyYaw);
    this.forward.x = sy * cp;
    this.forward.y = sp;
    this.forward.z = cy * cp;
    this.up.x = -sy * sp;
    this.up.y = cp;
    this.up.z = -cy * sp;
  }
}
