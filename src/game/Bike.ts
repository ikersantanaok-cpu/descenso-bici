import { groundNormal, profileAlong, type HeightField, type Vec3 } from '../world/Ground';
import { landingZone, type LandingAxis, type LandingZone } from './Landing';
import { params as defaultParams, trickParams as defaultTrickParams, type BikeParams, type TrickParams } from './params';
import { NO_TRICKS, Tricks, completedFlips, landedFlips, landedSpins, type TrickInput } from './Tricks';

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
  /** Trucos: ← / → whip, Z tabletop, X no-hander. Solo actúan en el aire y no cambian la física. */
  tricks?: TrickInput;
}

export const NO_INPUT: BikeInput = { steer: 0, forward: false, back: false, crouch: false, jump: false };

export type TakeoffCause = 'cresta' | 'salto' | 'cresta+salto';
/** Eje del error, o 'truco' si tocas suelo con el whip o el tabletop aún pulsado. */
export type CrashReason = LandingAxis | 'truco';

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
  /** Grados de inclinación lateral de la bici respecto al suelo. */
  rollError: number;
  zone: LandingZone;
  /** 0 en limpio, hasta 1 en el borde de la caída. */
  severity: number;
  /** Fracción de velocidad perdida (sucio). */
  speedLoss: number;
  crash: CrashReason | null;
}

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

/**
 * Orientación del suelo vista desde una bici con rumbo `yaw`, a partir de su normal local `n`
 * (rad): cabeceo = pendiente del plano del suelo en la dirección del rumbo (+ = sube), lateral =
 * inclinación de lado que deja la bici perpendicular al suelo (+ = parte de arriba hacia la
 * derecha). Con rumbo, ese cabeceo y ese lateral, el "arriba" de la bici es exactamente n.
 */
export function groundAttitude(n: Vec3, yaw: number): { pitch: number; roll: number } {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const pitch = Math.atan(-(n.x * sy + n.z * cy) / Math.max(1e-6, n.y));
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  // Derecha (-cos yaw, 0, sin yaw) y arriba sin inclinación lateral, con ese cabeceo.
  const rn = -cy * n.x + sy * n.z;
  const un = -sy * sp * n.x + cp * n.y - cy * sp * n.z;
  return { pitch, roll: Math.atan2(rn, un) };
}

/**
 * Errores de cabeceo y lateral del cuerpo de la bici respecto a la normal local del suelo (rad):
 * cuerpo menos suelo. Cabeceo + = morro arriba; lateral + = la parte de arriba de la bici más a la
 * derecha que la normal (una bici vertical en un suelo que sube hacia su derecha da lateral +).
 */
export function attitudeErrors(n: Vec3, yaw: number, pitch: number, roll: number): { pitch: number; roll: number } {
  const g = groundAttitude(n, yaw);
  return { pitch: wrapAngle(pitch - g.pitch), roll: wrapAngle(roll - g.roll) };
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
  /** Velocidad de giro en el aire (rad/s, + = izquierda). Empieza en 0 en cada despegue. */
  airYawVel = 0;
  /** En el aire: segundos que faltan para tocar suelo según la parábola (null si no se sabe). */
  timeToLand: number | null = null;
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
  /**
   * Inclinación lateral del cuerpo en el aire (rad, + = parte de arriba hacia la derecha). Sale con
   * la del suelo al despegar y se va a la del punto donde va a caer (airRollAutoLevel). En el suelo
   * la bici va perpendicular al suelo y esto vale 0.
   */
  bodyRoll = 0;
  /** Radianes girados sobre el eje vertical en el salto actual (para el 360 del H6). */
  airSpin = 0;
  /**
   * Cabeceo dado con ↑ / ↓ en el salto actual, más lo que la bici se endereza sola con el flip en
   * curso (rad, + = morro arriba = backflip). W/S no suman aquí.
   */
  airFlip = 0;
  /**
   * Cabeceo de la bici menos la pendiente donde va a caer (rad, sin envolver): con una vuelta de
   * flip limpia vale ±360°. Lo usa el HUD para saber si el flip ya está completo.
   */
  flipProgress = 0;
  /**
   * Tras un aterrizaje sucio: rumbo del cuerpo menos rumbo de avance (rad). Vuelve a 0 en
   * landRealignTime mientras la velocidad lateral se amortigua (derrape corto).
   */
  slideYaw = 0;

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
  private takeoffRoll = 0;
  /**
   * W/S que ya estaban pulsadas al despegar: no actúan en el aire hasta que se sueltan (venir con W
   * no te pone de morro). A/D pulsada al despegar sí actúa, pero tras airHeldYawDelay s: así un
   * toque de dirección al salir de una curva apenas gira la bici, y mantenerla sirve para el 360.
   */
  private lockForward = false;
  private lockBack = false;
  private lockSteer = 0;
  private lockSteerTimer = 0;
  /** Derrape tras un sucio: tiempo que queda, duración total, pérdida total y rapidez del giro. */
  private recoverTimer = 0;
  private recoverTime = 0;
  private recoverLoss = 0;
  private slideRate = 0;

  constructor(
    readonly ground: HeightField,
    readonly p: BikeParams = defaultParams,
    tp: TrickParams = defaultTrickParams,
  ) {
    this.tricks = new Tricks(tp);
  }

  /** Trucos del salto actual (whip, tabletop, no-hander). */
  readonly tricks: Tricks;

  get totalSpeed(): number {
    return this.grounded ? this.speed : Math.hypot(this.vx, this.vy, this.vz);
  }

  /** Rumbo de la trayectoria: en el suelo, el de la bici; en el aire, el de la velocidad. */
  get travelYaw(): number {
    if (this.grounded) return this.yaw;
    return Math.hypot(this.vx, this.vz) > 0.5 ? Math.atan2(this.vx, this.vz) : this.bodyYaw;
  }

  /** Vueltas de flip ya completas en el aire (+ backflip, − frontflip), para el HUD. */
  get airFlips(): number {
    return this.grounded ? 0 : completedFlips(this.flipProgress, this.airFlip, this.p.landCleanPitch);
  }

  reset(x: number, z: number, yaw: number, speed = 0): void {
    this.x = x;
    this.z = z;
    this.y = this.ground.height(x, z);
    this.vx = this.vy = this.vz = 0;
    this.yaw = yaw;
    this.speed = speed;
    this.steer = 0;
    this.airYawVel = 0;
    this.timeToLand = null;
    this.lockForward = this.lockBack = false;
    this.lockSteer = 0;
    this.lockSteerTimer = 0;
    this.grounded = true;
    this.airTime = 0;
    this.crouching = false;
    this.pumping = false;
    this.crashed = null;
    this.bodyYaw = yaw;
    this.bodyPitch = 0;
    this.bodyRoll = this.takeoffRoll = 0;
    this.airSpin = 0;
    this.airFlip = this.flipProgress = 0;
    this.slideYaw = 0;
    this.recoverTimer = this.recoverTime = this.recoverLoss = this.slideRate = 0;
    this.tricks.reset();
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
    // Los trucos van antes de la física: si este paso aterriza, cuenta lo que quede de ellos.
    this.tricks.step(dt, input.tricks ?? NO_TRICKS, !this.grounded);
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
    this.yaw += this.bermTurn(g) * dt;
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
    this.stepRecover(dt);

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
    this.bodyYaw = this.yaw + this.slideYaw;
    this.bodyPitch = Math.atan(prof.slope);
    this.updateGroundFrame(Math.sin(this.bodyYaw), Math.cos(this.bodyYaw));
  }

  /**
   * Bermas que sujetan: la inclinación lateral del suelo tuerce el rumbo hacia el lado bajo, que en
   * una berma es el interior de la curva. Es el giro de una curva peraltada ideal, ω = g·tan(θ)/v,
   * por `grip`: a la velocidad de diseño de la berma (v² = g·R·tan θ) y con grip 1, la berma te lleva
   * sola. Más rápido, empuja menos de lo que pide la curva y hay que girar; más despacio, cierra la
   * curva. Por debajo de bermMinSpeed se apaga hacia 0 (parado no gira). Devuelve rad/s (+ = izquierda).
   */
  bermTurn(g = this.p.gravity * this.p.gravityScale): number {
    const p = this.p;
    if (p.grip <= 0 || this.speed <= 0) return 0;
    // Derecha del rumbo: (-cos yaw, sin yaw). Pendiente + = el suelo sube hacia la derecha.
    const side = profileAlong(this.ground, this.x, this.z, -Math.cos(this.yaw), Math.sin(this.yaw), p.curvatureSampleStep);
    const dead = Math.tan(p.bermMinBank * DEG);
    const tan = Math.sign(side.slope) * Math.max(0, Math.abs(side.slope) - dead);
    if (tan === 0) return 0;
    const v = this.speed;
    const vMin = Math.max(p.bermMinSpeed, 0.1);
    // Sube a la derecha → gira a la izquierda (rumbo sube).
    return (p.grip * g * tan * v) / Math.max(v * v, vMin * vMin);
  }

  /** Derrape tras un sucio: la pérdida de velocidad se reparte en el tiempo y el cuerpo se alinea. */
  private stepRecover(dt: number): void {
    if (this.recoverTimer <= 0) return;
    const h = Math.min(dt, this.recoverTimer);
    this.speed *= Math.pow(1 - this.recoverLoss, h / this.recoverTime);
    this.slideYaw = approach(this.slideYaw, 0, this.slideRate * h);
    this.recoverTimer -= h;
    if (this.recoverTimer <= 1e-9) {
      this.recoverTimer = 0;
      this.slideYaw = 0;
    }
  }

  /** Lo que queda del derrape se aplica de golpe (al despegar otra vez). */
  private finishRecover(): void {
    if (this.recoverTimer > 0) this.stepRecover(this.recoverTimer);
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
    this.finishRecover();
    this.tricks.takeoff();
    this.lockForward = input.forward;
    this.lockBack = input.back;
    this.lockSteer = Math.sign(input.steer);
    this.lockSteerTimer = this.lockSteer !== 0 ? p.airHeldYawDelay : 0;
    this.airYawVel = 0;
    this.timeToLand = null;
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
    this.airFlip = this.flipProgress = 0;
    this.bodyYaw = this.yaw;
    this.bodyPitch = Math.atan(slope);
    // Sale inclinada como el suelo (en una berma, tumbada hacia dentro).
    this.bodyRoll = this.takeoffRoll = groundAttitude(n, this.yaw).roll;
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

    // W/S mantenidas desde el suelo no cuentan hasta soltarlas. A/D mantenida desde el suelo cuenta
    // tras airHeldYawDelay (soltarla o cambiar de lado la desbloquea al momento).
    if (!input.forward) this.lockForward = false;
    if (!input.back) this.lockBack = false;
    if (Math.sign(input.steer) !== this.lockSteer) this.lockSteer = 0;
    if (this.lockSteer !== 0) {
      this.lockSteerTimer -= dt;
      if (this.lockSteerTimer <= 1e-9) this.lockSteer = 0;
    }
    const forward = input.forward && !this.lockForward;
    const back = input.back && !this.lockBack;
    const steerIn = this.lockSteer !== 0 ? 0 : clamp(input.steer, -1, 1);

    // Giro con A/D como velocidad angular: acelera hasta airYawRate en airYawRampIn y, al soltar,
    // se frena con airYawDamping (sin cortes secos ni arranques de golpe).
    const maxRate = p.airYawRate * p.airControl;
    if (steerIn !== 0) {
      const accel = maxRate / Math.max(p.airYawRampIn, 1e-3);
      this.airYawVel = approach(this.airYawVel, -steerIn * maxRate, accel * dt);
    } else {
      this.airYawVel *= Math.exp(-p.airYawDamping * dt);
      if (Math.abs(this.airYawVel) < 0.01) this.airYawVel = 0;
    }

    // Dónde y cuándo se va a tocar suelo (auto-nivelado y pose del piloto).
    const landing = this.predictLanding();
    this.timeToLand = landing ? landing.t : null;

    // Cuerpo de la bici: ↑ / ↓ flip, W/S cabeceo, A/D giro. No cambian la trayectoria.
    // Hacia dónde se coloca sola para aterrizar: al principio del vuelo sigue la trayectoria y,
    // según se acerca al suelo, pasa a la pendiente del punto donde va a tocar. (Alinearla solo con
    // la velocidad la dejaba de morro: al caer, la trayectoria apunta mucho más abajo que el suelo.)
    const velPitch = Math.atan2(this.vy, Math.hypot(this.vx, this.vz));
    let target = velPitch;
    if (landing) {
      const w = this.airTime / Math.max(1e-3, this.airTime + landing.t);
      target = velPitch + wrapAngle(landing.pitch - velPitch) * w;
    }
    const flipIn = Math.sign(input.tricks?.flip ?? 0);
    const flipping = Math.abs(this.airFlip) > p.flipLevelOff * DEG;
    const pitchInput = (forward ? 1 : 0) - (back ? 1 : 0);
    if (flipIn !== 0) {
      // Flip: ↑ morro abajo (frontflip), ↓ morro arriba (backflip), a flipRate. Sin auto-nivelado.
      const d = -flipIn * p.flipRate * p.airControl * dt;
      this.bodyPitch += d;
      this.airFlip += d;
    } else if (pitchInput !== 0) {
      this.bodyPitch -= pitchInput * p.airPitchRate * p.airControl * dt;
    } else if (flipping) {
      // Flip en curso y ↑ / ↓ suelta: el auto-nivelado normal sigue apagado y la bici se endereza
      // hacia el aterrizaje a flipLevelRate (como mucho a flipRate), solo si le falta menos de
      // flipAssistAngle. Media vuelta no se arregla sola.
      const err = wrapAngle(target - this.bodyPitch);
      if (Math.abs(err) < p.flipAssistAngle * DEG) {
        const max = p.flipRate * p.airControl * dt;
        const fix = clamp(err * (1 - Math.exp(-p.flipLevelRate * dt)), -max, max);
        this.bodyPitch += fix;
        this.airFlip += fix;
      }
    } else {
      this.bodyPitch += wrapAngle(target - this.bodyPitch) * (1 - Math.exp(-p.airAutoLevel * dt));
    }
    this.flipProgress = this.bodyPitch - (landing ? landing.pitch : velPitch);
    // Inclinación lateral: pasa de la del despegue a la del suelo donde va a caer, igual que el
    // cabeceo. Así aterrizar en una berma peraltada no es sucio solo por el peralte.
    if (landing) {
      const w = this.airTime / Math.max(1e-3, this.airTime + landing.t);
      const target = this.takeoffRoll + wrapAngle(landing.roll - this.takeoffRoll) * w;
      this.bodyRoll += wrapAngle(target - this.bodyRoll) * (1 - Math.exp(-p.airRollAutoLevel * dt));
    }
    const dyaw = this.airYawVel * dt;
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
   * Predice dónde toca el suelo la parábola actual: segundos hasta tocar, pendiente del suelo ahí
   * (cabeceo en rad, a lo largo del rumbo de la bici) y la inclinación lateral que casa con ese
   * suelo (rad, ver groundAttitude). null si no toca en 4 s.
   */
  predictLanding(): { t: number; x: number; z: number; pitch: number; roll: number } | null {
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
        const n = groundNormal(this.ground, lx, lz, this.p.curvatureSampleStep);
        return { t: tl, x: lx, z: lz, pitch: Math.atan(prof.slope), roll: groundAttitude(n, this.bodyYaw).roll };
      }
      prevT = t;
      prevGap = gap;
    }
    return null;
  }

  /**
   * Fin del vuelo. Se miden tres errores (cabeceo, lateral y rumbo) y se clasifica el aterrizaje
   * en limpio, sucio o caída (ver Landing.ts). En limpio y sucio la bici sigue hacia donde va su
   * velocidad; en sucio pierde velocidad y el cuerpo se alinea en landRealignTime (derrape corto).
   */
  private land(h: number): void {
    const p = this.p;
    this.y = h;

    const travelYaw = Math.hypot(this.vx, this.vz) > 0.5 ? Math.atan2(this.vx, this.vz) : this.bodyYaw;
    const yawError = wrapAngle(this.bodyYaw - travelYaw);
    // Cabeceo y lateral se miden contra la normal local del suelo, no contra el plano horizontal:
    // en una berma, una bici inclinada como el peralte tiene 0 de error lateral.
    const n = groundNormal(this.ground, this.x, this.z, p.curvatureSampleStep);
    const att = attitudeErrors(n, this.bodyYaw, this.bodyPitch, this.bodyRoll);
    const pitchError = att.pitch;
    const rollError = att.roll;
    const impact = -(this.vx * n.x + this.vy * n.y + this.vz * n.z);

    // Lo que quede de un whip o tabletop ya soltado cuenta como error lateral y de rumbo, sin
    // llegar a caída. Con la tecla aún pulsada y el truco a medio hacer o más, es caída.
    let res = landingZone(
      { pitch: pitchError / DEG, roll: rollError / DEG, yaw: yawError / DEG },
      p,
      this.tricks.residue(),
    );
    let crash: CrashReason | null = res.zone === 'caida' ? res.axis : null;
    if (!crash && this.tricks.crashesOnLanding()) {
      crash = 'truco';
      res = { zone: 'caida', severity: 1, axis: res.axis, speedLoss: 0 };
    }
    // Se cobra el salto; el giro 360 cuenta si se completó la vuelta y el rumbo queda dentro del
    // limpio, y el flip si se completó la vuelta de cabeceo y el cabeceo queda dentro del limpio.
    this.flipProgress = this.bodyPitch - groundAttitude(n, this.bodyYaw).pitch;
    this.tricks.land(
      res.zone,
      landedSpins(this.airSpin, yawError / DEG, p.landCleanYaw),
      landedFlips(this.flipProgress, pitchError / DEG, this.airFlip, p.landCleanPitch),
    );

    this.lastAirTime = this.airTime;
    this.lastLanding = {
      airTime: this.airTime,
      impact,
      pitchError: pitchError / DEG,
      yawError: yawError / DEG,
      rollError: rollError / DEG,
      zone: res.zone,
      severity: res.severity,
      speedLoss: res.speedLoss,
      crash,
    };
    this.landings++;
    this.airTime = 0;
    this.grounded = true;
    this.timeToLand = null;
    this.airYawVel = 0;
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
    this.bodyPitch = Math.atan(prof.slope);
    this.bodyRoll = 0;

    // Sucio: la bici sigue con el cuerpo torcido y se alinea con la velocidad en landRealignTime,
    // perdiendo speedLoss repartido en ese tiempo. Limpio: se alinea al momento, como antes.
    this.slideYaw = 0;
    this.recoverTimer = 0;
    if (res.zone === 'sucio') {
      if (p.landRealignTime > 0) {
        this.slideYaw = yawError;
        this.recoverTime = this.recoverTimer = p.landRealignTime;
        this.recoverLoss = res.speedLoss;
        this.slideRate = Math.abs(yawError) / p.landRealignTime;
      } else {
        this.speed *= 1 - res.speedLoss;
      }
    }
    this.bodyYaw = travelYaw + this.slideYaw;

    // Buffer: si pulsaste Espacio justo antes de tocar, sale el salto en el siguiente paso.
    this.bufferedJump = this.jumpBufferTimer > 0;
    this.jumpBufferTimer = 0;
    this.updateGroundFrame(Math.sin(this.bodyYaw), Math.cos(this.bodyYaw));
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
    const cr = Math.cos(this.bodyRoll);
    const sr = Math.sin(this.bodyRoll);
    this.forward.x = sy * cp;
    this.forward.y = sp;
    this.forward.z = cy * cp;
    // Arriba sin inclinación lateral, girado bodyRoll hacia la derecha (-cos yaw, 0, sin yaw).
    this.up.x = -sy * sp * cr - cy * sr;
    this.up.y = cp * cr;
    this.up.z = -cy * sp * cr + sy * sr;
  }
}
