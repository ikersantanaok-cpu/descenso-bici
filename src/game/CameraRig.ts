import * as THREE from 'three';
import type { HeightField, Vec3 } from '../world/Ground';
import { cameraParams } from './params';

/**
 * Cámara en tercera persona detrás del piloto, mirando a un punto por delante de la bici.
 * Para no atravesar el suelo consulta la misma función de altura que la física (sin raycast).
 * En el H2: FOV dinámico, comportamiento en el aire y sacudida al aterrizar.
 */
export class CameraRig {
  private readonly desired = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly ground: HeightField,
    private readonly p = cameraParams,
  ) {}

  /** dirX, dirZ: dirección horizontal unitaria hacia la que va la bici. */
  update(dt: number, target: Vec3, dirX: number, dirZ: number, snap = false): void {
    const p = this.p;
    this.desired.set(target.x - dirX * p.distance, target.y + p.height, target.z - dirZ * p.distance);
    this.lookTarget.set(target.x + dirX * p.lookAhead, target.y + p.lookHeight, target.z + dirZ * p.lookAhead);

    const cam = this.camera.position;
    if (snap) {
      cam.copy(this.desired);
      this.look.copy(this.lookTarget);
    } else {
      const kH = 1 - Math.exp(-p.followLateral * dt);
      const kV = 1 - Math.exp(-p.followVertical * dt);
      cam.x += (this.desired.x - cam.x) * kH;
      cam.z += (this.desired.z - cam.z) * kH;
      cam.y += (this.desired.y - cam.y) * kV;
      this.look.lerp(this.lookTarget, kH);
    }

    const minY = this.ground.height(cam.x, cam.z) + p.groundClearance;
    if (cam.y < minY) cam.y = minY;

    this.camera.lookAt(this.look);
  }
}
