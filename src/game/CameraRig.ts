import * as THREE from 'three';
import type { HeightField, Vec3 } from '../world/Ground';
import { LandingDip, speedDistance, speedFov, speedShake } from './cameraFeel';
import { cameraParams } from './params';

/**
 * Cámara en tercera persona detrás del piloto, mirando a un punto por delante de la bici.
 * - Sigue la dirección de avance, no la rotación de la bici: en el aire los giros no marean.
 * - Seguimiento suavizado, más lento en altura que en lateral.
 * - Sensación de velocidad: el FOV sube, la cámara se queda algo más atrás y vibra un poco rodando
 *   rápido (cameraFeel.ts).
 * - Al aterrizar, sacudida y un golpe hacia abajo proporcionales al impacto.
 * Para no atravesar el suelo consulta la misma función de altura que la física (sin raycast).
 */
export class CameraRig {
  private readonly pos = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private shakeAmp = 0;
  private clock = 0;
  private readonly dip = new LandingDip();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly ground: HeightField,
    private readonly p = cameraParams,
  ) {}

  /** Sacude la cámara según la velocidad de impacto (m/s) de un aterrizaje. */
  landingImpact(impact: number): void {
    const extra = impact - this.p.shakeImpactMin;
    if (extra > 0) this.shakeAmp = Math.max(this.shakeAmp, extra * this.p.shakePerImpact);
    this.dip.kick(impact, this.p);
  }

  /**
   * dirX, dirZ: dirección horizontal unitaria de avance. speed en m/s. grounded: rodando por el
   * suelo (solo entonces vibra). snap: colocar sin suavizado (al empezar o reiniciar).
   */
  update(dt: number, target: Vec3, dirX: number, dirZ: number, speed: number, grounded = true, snap = false): void {
    const p = this.p;
    const dist = speedDistance(speed, p);
    this.desired.set(target.x - dirX * dist, target.y + p.height, target.z - dirZ * dist);
    this.lookTarget.set(target.x + dirX * p.lookAhead, target.y + p.lookHeight, target.z + dirZ * p.lookAhead);

    const fovTarget = speedFov(speed, p);

    if (snap) {
      this.pos.copy(this.desired);
      this.look.copy(this.lookTarget);
      this.camera.fov = fovTarget;
      this.shakeAmp = 0;
      this.dip.reset();
    } else {
      const kH = 1 - Math.exp(-p.followLateral * dt);
      const kV = 1 - Math.exp(-p.followVertical * dt);
      this.pos.x += (this.desired.x - this.pos.x) * kH;
      this.pos.z += (this.desired.z - this.pos.z) * kH;
      this.pos.y += (this.desired.y - this.pos.y) * kV;
      this.look.lerp(this.lookTarget, kH);
      this.camera.fov += (fovTarget - this.camera.fov) * (1 - Math.exp(-p.fovRate * dt));
    }
    this.camera.updateProjectionMatrix();

    const minY = this.ground.height(this.pos.x, this.pos.z) + p.groundClearance;
    if (this.pos.y < minY) this.pos.y = minY;

    // Sacudida, vibración y golpe: desplazamientos que no tocan la posición suavizada.
    const cam = this.camera.position.copy(this.pos);
    this.clock += dt;
    this.dip.step(dt, p);
    const sh = speedShake(this.clock, speed, grounded, p);
    // La vibración va en el plano de la pantalla: lateral (perpendicular al avance) y vertical.
    cam.x += -dirZ * sh.x;
    cam.z += dirX * sh.x;
    cam.y += sh.y + this.dip.offset;
    cam.y = Math.max(cam.y, minY - p.groundClearance * 0.5);
    if (this.shakeAmp > 0.001) {
      cam.x += (Math.random() * 2 - 1) * this.shakeAmp;
      cam.y += (Math.random() * 2 - 1) * this.shakeAmp;
      cam.z += (Math.random() * 2 - 1) * this.shakeAmp;
      this.shakeAmp *= Math.exp(-p.shakeDecay * dt);
    }

    this.camera.lookAt(this.look);
  }
}
