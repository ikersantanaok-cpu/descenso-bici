import * as THREE from 'three';
import { renderParams } from '../game/params';
import type { Vec3 } from '../world/Ground';

/** Las 4 zonas coloreables del plan (la pantalla de personalizar llega en el H9). */
export interface BikeColors {
  frame: THREE.ColorRepresentation;
  wheels: THREE.ColorRepresentation;
  helmet: THREE.ColorRepresentation;
  clothes: THREE.ColorRepresentation;
}

export const DEFAULT_COLORS: BikeColors = {
  frame: 0xe8452c,
  wheels: 0x222222,
  helmet: 0xf2f2f2,
  clothes: 0x2a5d9f,
};

/**
 * Bici y piloto hechos con cajas, cilindros y una esfera low poly.
 * El origen está en el suelo, entre las dos ruedas; mira hacia +Z local.
 * La orientación se suaviza para que no tiemble en bermas y rampas.
 */
export class BikeModel {
  readonly group = new THREE.Group();
  readonly materials: Record<keyof BikeColors, THREE.MeshLambertMaterial>;
  /** El piloto va en su propio grupo para poder agacharlo. */
  private readonly rider = new THREE.Group();
  private readonly basis = new THREE.Matrix4();
  private readonly target = new THREE.Quaternion();
  private readonly f = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly r = new THREE.Vector3();
  private crouch = 0;

  constructor(
    colors: BikeColors = DEFAULT_COLORS,
    private readonly rp = renderParams,
  ) {
    const mat = (c: THREE.ColorRepresentation) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    this.materials = {
      frame: mat(colors.frame),
      wheels: mat(colors.wheels),
      helmet: mat(colors.helmet),
      clothes: mat(colors.clothes),
    };
    const skin = mat(0xd9a77f);

    const add = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      m: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
    ) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const g = this.group;

    const wheelR = 0.34;
    const wheelBase = 0.58;
    const wheel = new THREE.TorusGeometry(wheelR - 0.04, 0.05, 5, 12);
    wheel.rotateY(Math.PI / 2);
    add(g, wheel, this.materials.wheels, 0, wheelR, wheelBase);
    add(g, wheel, this.materials.wheels, 0, wheelR, -wheelBase);

    // Cuadro
    add(g, new THREE.BoxGeometry(0.07, 0.07, 0.95), this.materials.frame, 0, 0.72, 0.02, -0.12);
    add(g, new THREE.BoxGeometry(0.07, 0.6, 0.07), this.materials.frame, 0, 0.62, -0.18, -0.3);
    add(g, new THREE.BoxGeometry(0.06, 0.06, 0.6), this.materials.frame, 0, 0.42, -0.3);
    // Horquilla y manillar
    add(g, new THREE.BoxGeometry(0.05, 0.75, 0.05), this.materials.wheels, 0, 0.72, 0.52, 0.35);
    add(g, new THREE.BoxGeometry(0.72, 0.04, 0.04), this.materials.wheels, 0, 1.08, 0.4);

    // Piloto de pie sobre los pedales, cuerpo adelantado
    const rd = this.rider;
    add(rd, new THREE.BoxGeometry(0.13, 0.55, 0.13), this.materials.clothes, 0.16, 0.72, -0.05, 0.25);
    add(rd, new THREE.BoxGeometry(0.13, 0.55, 0.13), this.materials.clothes, -0.16, 0.72, -0.05, 0.25);
    add(rd, new THREE.BoxGeometry(0.36, 0.55, 0.22), this.materials.clothes, 0, 1.2, 0.05, 0.75);
    add(rd, new THREE.BoxGeometry(0.09, 0.5, 0.09), this.materials.clothes, 0.24, 1.15, 0.27, -0.6);
    add(rd, new THREE.BoxGeometry(0.09, 0.5, 0.09), this.materials.clothes, -0.24, 1.15, 0.27, -0.6);
    add(rd, new THREE.IcosahedronGeometry(0.11, 0), skin, 0, 1.47, 0.24);
    add(rd, new THREE.IcosahedronGeometry(0.15, 0), this.materials.helmet, 0, 1.53, 0.22);
    g.add(rd);
  }

  /**
   * Coloca el modelo en `pos`, orientado hacia `forward` con `up` arriba.
   * dt > 0 suaviza la orientación; snap la aplica de golpe (al reiniciar).
   */
  update(pos: Vec3, forward: Vec3, up: Vec3, dt: number, crouching: boolean, snap = false): void {
    this.f.set(forward.x, forward.y, forward.z).normalize();
    this.u.set(up.x, up.y, up.z);
    // Gram-Schmidt: "arriba" perpendicular a "adelante"
    this.u.addScaledVector(this.f, -this.u.dot(this.f)).normalize();
    this.r.crossVectors(this.u, this.f);
    this.basis.makeBasis(this.r, this.u, this.f);
    this.target.setFromRotationMatrix(this.basis);

    if (snap) this.group.quaternion.copy(this.target);
    else this.group.quaternion.slerp(this.target, 1 - Math.exp(-this.rp.modelAlignRate * dt));
    this.group.position.set(pos.x, pos.y, pos.z);

    // Agacharse: el piloto baja un poco
    const c = crouching ? 1 : 0;
    this.crouch = snap ? c : this.crouch + (c - this.crouch) * (1 - Math.exp(-12 * dt));
    this.rider.position.y = -this.rp.crouchDepth * this.crouch;
    this.rider.scale.y = 1 - 0.12 * this.crouch;
  }
}
