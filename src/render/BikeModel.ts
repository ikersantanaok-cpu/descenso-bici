import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { renderParams } from '../game/params';
import type { Vec3 } from '../world/Ground';
import { frontSteerAngle, groundLean } from './bikePose';
import { poseTarget, riderDrop, stepPose } from './riderPose';

/** Lo que el modelo necesita saber del piloto en cada frame. */
export interface RiderState {
  crouching: boolean;
  grounded: boolean;
  /** s hasta tocar suelo (en el aire), o null. */
  timeToLand: number | null;
  /** Dirección suavizada de -1 (izquierda) a 1 (derecha) y velocidad sobre el suelo (m/s). */
  steer: number;
  speed: number;
  /** Trucos: desplazamiento visual en grados y no-hander de 0 a 1. */
  tricks: {
    whipYawOffset: number;
    whipRollOffset: number;
    tabletopRollOffset: number;
    barOffset: number;
    noHander: number;
  };
}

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

/** Piezas de color fijo (no personalizables). */
const FIXED = {
  pants: 0x2e3238,
  black: 0x161616,
  metal: 0xb5b9be,
  skin: 0xd9a77f,
};

type Part = keyof BikeColors | keyof typeof FIXED;
type V = [number, number, number];

const v = (p: V) => new THREE.Vector3(p[0], p[1], p[2]);
/** m sobre el suelo del punto sobre el que gira la bici en el tabletop (cadera del piloto). */
const TRICK_PIVOT = 0.8;
/** Eje vertical del giro del whip: pasa por el eje de la rueda delantera (z local). */
export const WHIP_YAW_PIVOT_Z = 0.58;
/** m sobre el suelo del eje largo sobre el que se inclina la bici en el whip (entre ruedas y cadera). */
export const WHIP_ROLL_PIVOT = 0.55;
const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Junta de dos huesos de longitudes `l1` y `l2` entre `a` y `b` (rodilla, codo).
 * `hint` indica hacia dónde se dobla.
 */
function joint(a: V, b: V, l1: number, l2: number, hint: V): V {
  const A = v(a);
  const B = v(b);
  const d = B.clone().sub(A);
  const dist = Math.min(d.length(), l1 + l2 - 1e-3);
  const dir = d.normalize();
  // Distancia desde `a` hasta el pie de la junta sobre el segmento, y altura de la junta.
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = v(hint);
  side.addScaledVector(dir, -side.dot(dir)).normalize();
  const j = A.addScaledVector(dir, along).addScaledVector(side, h);
  return [j.x, j.y, j.z];
}

/**
 * Bici y piloto low poly: cajas, cilindros y poliedros con sombreado plano.
 * Las piezas se fusionan por material (unos 9 draw calls en total).
 * El origen está en el suelo, entre las dos ruedas; mira hacia +Z local.
 * La orientación se suaviza para que no tiemble en bermas y rampas.
 */
export class BikeModel {
  readonly group = new THREE.Group();
  readonly materials: Record<keyof BikeColors, THREE.MeshLambertMaterial>;
  /** El piloto va en su propio grupo para poder agacharlo. Su origen está a la altura de los pedales. */
  private readonly rider = new THREE.Group();
  /** Pivote de los trucos (whip, tabletop) y contenido que gira con él. */
  private readonly trick = new THREE.Group();
  private readonly body = new THREE.Group();
  /** Brazos, con el origen en los hombros (no-hander). */
  private readonly arms = new THREE.Group();
  /** Whip: giro alrededor de la rueda delantera y, dentro, inclinación sobre el eje largo. */
  private readonly whipYaw = new THREE.Group();
  private readonly whipRoll = new THREE.Group();
  /** Rueda delantera, horquilla y manillar, con el origen arriba de la pipa de dirección. */
  private readonly front = new THREE.Group();
  private readonly steerAxis = new THREE.Vector3(0, 1, 0);
  private readonly leanQ = new THREE.Quaternion();
  private readonly fwdAxis = new THREE.Vector3(0, 0, 1);
  private steerVisual = 0;
  private readonly basis = new THREE.Matrix4();
  private readonly target = new THREE.Quaternion();
  private readonly f = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly r = new THREE.Vector3();
  private crouch = 0;
  private pose = 0;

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
    const fixed = {
      pants: mat(FIXED.pants),
      black: mat(FIXED.black),
      metal: mat(FIXED.metal),
      skin: mat(FIXED.skin),
    };
    const allMats: Record<Part, THREE.Material> = { ...this.materials, ...fixed };

    // Piezas pendientes de fusionar: por grupo (bici o piloto) y material.
    const bikeParts = new Map<Part, THREE.BufferGeometry[]>();
    const riderParts = new Map<Part, THREE.BufferGeometry[]>();
    const armParts = new Map<Part, THREE.BufferGeometry[]>();
    const frontParts = new Map<Part, THREE.BufferGeometry[]>();
    let parts = bikeParts;
    const put = (part: Part, geo: THREE.BufferGeometry) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      g.deleteAttribute('uv');
      if (!parts.has(part)) parts.set(part, []);
      parts.get(part)!.push(g);
    };
    /** Pieza colocada en `pos` con rotación (rx, ry, rz). */
    const at = (part: Part, geo: THREE.BufferGeometry, pos: V, rx = 0, ry = 0, rz = 0) => {
      geo.applyMatrix4(
        new THREE.Matrix4().compose(
          v(pos),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      put(part, geo);
    };
    /** Barra de sección `w`×`d` entre dos puntos (tubos, huesos). */
    const bar = (part: Part, a: V, b: V, w: number, d = w) => {
      const A = v(a);
      const dir = v(b).sub(A);
      const len = dir.length();
      const geo = new THREE.BoxGeometry(w, len, d);
      geo.applyMatrix4(
        new THREE.Matrix4().compose(
          A.addScaledVector(dir, 0.5),
          new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      put(part, geo);
    };
    /** Tubo cilíndrico low poly entre dos puntos. */
    const tube = (part: Part, a: V, b: V, r: number) => {
      const A = v(a);
      const dir = v(b).sub(A);
      const geo = new THREE.CylinderGeometry(r, r, dir.length(), 6);
      geo.applyMatrix4(
        new THREE.Matrix4().compose(
          A.addScaledVector(dir, 0.5),
          new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      put(part, geo);
    };

    // ---------------- Bici ----------------
    const wheelR = 0.34;
    const wheelBase = 0.58;
    const rearAxle: V = [0, wheelR, -wheelBase];
    const frontAxle: V = [0, wheelR, wheelBase];
    const bb: V = [0, 0.36, -0.02]; // eje del pedalier
    const headTop: V = [0, 0.98, 0.4];
    const headLow: V = [0, 0.8, 0.45];
    const seatTop: V = [0, 0.84, -0.14];

    for (const axle of [rearAxle, frontAxle]) {
      // La rueda delantera va en el grupo de la dirección.
      parts = axle === frontAxle ? frontParts : bikeParts;
      // Cubierta gorda, llanta y buje
      const tire = new THREE.TorusGeometry(wheelR - 0.045, 0.055, 5, 14);
      tire.rotateY(Math.PI / 2);
      at('wheels', tire, axle);
      const rim = new THREE.TorusGeometry(wheelR - 0.1, 0.015, 3, 14);
      rim.rotateY(Math.PI / 2);
      at('metal', rim, axle);
      const hub = new THREE.CylinderGeometry(0.035, 0.035, 0.12, 6);
      at('metal', hub, axle, 0, 0, Math.PI / 2);
      // Radios: 3 barras finas cruzadas = 6 radios
      for (let i = 0; i < 3; i++) {
        at('metal', new THREE.BoxGeometry(0.008, (wheelR - 0.1) * 2, 0.008), axle, (i * Math.PI) / 3);
      }
    }

    // Cuadro
    parts = bikeParts;
    tube('frame', headTop, seatTop, 0.035); // tubo superior
    tube('frame', [0, 0.86, 0.43], bb, 0.045); // tubo diagonal
    tube('frame', bb, seatTop, 0.035); // tubo del sillín
    tube('frame', headLow, headTop, 0.045); // pipa de dirección
    for (const x of [-0.06, 0.06]) {
      tube('frame', [x, bb[1], bb[2]], [x, rearAxle[1], rearAxle[2]], 0.022); // vainas
      tube('frame', [x, 0.7, -0.2], [x, rearAxle[1], rearAxle[2]], 0.02); // tirantes
    }
    // Amortiguador trasero
    tube('metal', [0, 0.52, 0.12], [0, 0.72, -0.16], 0.03);
    at('black', new THREE.CylinderGeometry(0.045, 0.045, 0.12, 6), [0, 0.6, 0.0], 0.96);

    // Horquilla doble pletina: botellas oscuras y barras metálicas. Horquilla, potencia y
    // manillar van con la rueda delantera en el grupo de la dirección.
    parts = frontParts;
    for (const x of [-0.07, 0.07]) {
      tube('metal', [x, 1.0, 0.4], [x, 0.7, 0.48], 0.022);
      tube('wheels', [x, 0.72, 0.475], [x, frontAxle[1], frontAxle[2]], 0.03);
    }
    at('black', new THREE.BoxGeometry(0.2, 0.03, 0.06), [0, 1.0, 0.4], -0.3);
    at('black', new THREE.BoxGeometry(0.2, 0.03, 0.06), [0, 0.84, 0.44], -0.3);

    // Potencia, manillar y puños
    const barY = 1.06;
    const barZ = 0.42;
    bar('black', [0, 1.0, 0.4], [0, barY, barZ], 0.05);
    tube('black', [-0.38, barY, barZ], [0.38, barY, barZ], 0.014);
    for (const x of [-1, 1]) tube('black', [x * 0.3, barY, barZ], [x * 0.4, barY, barZ], 0.022);

    parts = bikeParts;

    // Sillín bajo de descenso
    tube('black', seatTop, [0, 0.9, -0.16], 0.015);
    at('black', new THREE.BoxGeometry(0.1, 0.04, 0.24), [0, 0.92, -0.16], -0.1);

    // Bielas, pedales (en posición de ataque: niveladas) y plato
    const pedalFront: V = [0.12, 0.36, 0.15];
    const pedalRear: V = [-0.12, 0.36, -0.19];
    bar('black', [0.07, bb[1], bb[2]], pedalFront, 0.025, 0.012);
    bar('black', [-0.07, bb[1], bb[2]], pedalRear, 0.025, 0.012);
    for (const p of [pedalFront, pedalRear]) at('metal', new THREE.BoxGeometry(0.1, 0.015, 0.09), p);
    at('metal', new THREE.CylinderGeometry(0.085, 0.085, 0.01, 10), [0.05, bb[1], bb[2]], 0, 0, Math.PI / 2);

    // ---------------- Piloto (de pie, en posición de ataque) ----------------
    // El grupo del piloto tiene su origen a la altura de los pedales: al agacharse se encoge
    // hacia ellos y los pies no se despegan.
    parts = riderParts;
    const pivotY = pedalFront[1];
    const rel = (p: V): V => [p[0], p[1] - pivotY, p[2]];

    const thigh = 0.44;
    const shin = 0.42;
    const pelvis: V = [0, 1.0, -0.22];
    const chest: V = [0, 1.36, 0.06];
    const feet: V[] = [
      [0.12, 0.41, 0.15],
      [-0.12, 0.41, -0.19],
    ];
    for (const foot of feet) {
      const hip: V = [Math.sign(foot[0]) * 0.1, pelvis[1], pelvis[2]];
      const knee = joint(hip, foot, thigh, shin, [Math.sign(foot[0]) * 0.3, 0, 1]);
      bar('pants', rel(hip), rel(knee), 0.13);
      bar('pants', rel(knee), rel(foot), 0.1);
      at('pants', new THREE.IcosahedronGeometry(0.07, 0), rel(knee)); // rodillera
      at('black', new THREE.BoxGeometry(0.1, 0.07, 0.24), rel([foot[0], foot[1] + 0.01, foot[2] + 0.03]));
    }

    // Tronco inclinado hacia delante, con la cadera
    bar('clothes', rel(pelvis), rel(chest), 0.34, 0.2);
    at('pants', new THREE.BoxGeometry(0.3, 0.14, 0.2), rel(pelvis));

    // Brazos: codos abiertos hacia fuera y atrás, manos en los puños. Van en su propio grupo,
    // con la misma geometría, para poder levantarlos en el no-hander.
    parts = armParts;
    const upperArm = 0.3;
    const forearm = 0.3;
    for (const s of [-1, 1]) {
      const shoulder: V = [s * 0.2, chest[1] - 0.02, chest[2]];
      const hand: V = [s * 0.33, barY + 0.01, barZ];
      const elbow = joint(shoulder, hand, upperArm, forearm, [s * 1, 0.2, -0.4]);
      at('clothes', new THREE.IcosahedronGeometry(0.08, 0), rel(shoulder));
      bar('clothes', rel(shoulder), rel(elbow), 0.1);
      bar('clothes', rel(elbow), rel(hand), 0.085);
      at('black', new THREE.BoxGeometry(0.08, 0.07, 0.09), rel(hand)); // guante
    }
    parts = riderParts;
    const shoulders = rel([0, chest[1] - 0.02, chest[2]]);

    // Cuello y casco integral con visera, mentonera y gafas
    const head: V = [0, 1.55, 0.2];
    bar('skin', rel([0, chest[1], chest[2] + 0.04]), rel([head[0], head[1] - 0.08, head[2]]), 0.08);
    at('helmet', new THREE.IcosahedronGeometry(0.16, 1), rel(head));
    at('helmet', new THREE.BoxGeometry(0.18, 0.08, 0.1), rel([0, head[1] - 0.1, head[2] + 0.12]), 0.3); // mentonera
    at('helmet', new THREE.BoxGeometry(0.26, 0.025, 0.14), rel([0, head[1] + 0.1, head[2] + 0.13]), -0.25); // visera
    at('black', new THREE.BoxGeometry(0.22, 0.06, 0.06), rel([0, head[1] + 0.01, head[2] + 0.14])); // gafas

    // Mochila de hidratación
    at('black', new THREE.BoxGeometry(0.24, 0.3, 0.08), rel([0, 1.24, -0.12]), 0.8);

    // ---------------- Fusión por material ----------------
    const build = (target: THREE.Object3D, map: Map<Part, THREE.BufferGeometry[]>) => {
      for (const [part, geos] of map) {
        const merged = mergeGeometries(geos);
        for (const g of geos) g.dispose();
        merged.computeVertexNormals();
        const mesh = new THREE.Mesh(merged, allMats[part]);
        mesh.castShadow = true;
        target.add(mesh);
      }
    };
    // group (posición y orientación) → whipYaw (eje vertical por la rueda delantera) → whipRoll
    // (eje largo de la bici) → trick (tabletop, sobre la cadera) → body (bici y piloto).
    // Los brazos giran desde los hombros y el manillar sobre la pipa.
    build(this.body, bikeParts);
    // Dirección: gira sobre el eje de la pipa (de la parte baja a la alta), con pivote arriba.
    const frontInner = new THREE.Group();
    build(frontInner, frontParts);
    frontInner.position.set(-headTop[0], -headTop[1], -headTop[2]);
    this.front.position.set(headTop[0], headTop[1], headTop[2]);
    this.steerAxis.copy(v(headTop).sub(v(headLow)).normalize());
    this.front.add(frontInner);
    this.body.add(this.front);
    build(this.rider, riderParts);
    const armsInner = new THREE.Group();
    build(armsInner, armParts);
    armsInner.position.set(-shoulders[0], -shoulders[1], -shoulders[2]);
    this.arms.position.set(shoulders[0], shoulders[1], shoulders[2]);
    this.arms.add(armsInner);
    this.rider.add(this.arms);
    this.rider.position.y = pivotY;
    this.body.add(this.rider);
    this.trick.position.y = TRICK_PIVOT;
    this.body.position.y = -TRICK_PIVOT;
    this.trick.add(this.body);
    const yawInner = new THREE.Group();
    const rollInner = new THREE.Group();
    this.whipYaw.position.z = WHIP_YAW_PIVOT_Z;
    yawInner.position.z = -WHIP_YAW_PIVOT_Z;
    this.whipRoll.position.y = WHIP_ROLL_PIVOT;
    rollInner.position.y = -WHIP_ROLL_PIVOT;
    rollInner.add(this.trick);
    this.whipRoll.add(rollInner);
    yawInner.add(this.whipRoll);
    this.whipYaw.add(yawInner);
    this.group.add(this.whipYaw);
  }

  /** Posición en el mundo de un punto de la bici en coordenadas del modelo (para tests y depuración). */
  bodyPointToWorld(p: Vec3): Vec3 {
    this.group.updateMatrixWorld(true);
    const w = this.body.localToWorld(new THREE.Vector3(p.x, p.y, p.z));
    return { x: w.x, y: w.y, z: w.z };
  }

  /**
   * Coloca el modelo en `pos`, orientado hacia `forward` con `up` arriba.
   * dt > 0 suaviza la orientación; snap la aplica de golpe (al reiniciar).
   */
  update(pos: Vec3, forward: Vec3, up: Vec3, dt: number, rider: RiderState, snap = false): void {
    this.f.set(forward.x, forward.y, forward.z).normalize();
    this.u.set(up.x, up.y, up.z);
    // Gram-Schmidt: "arriba" perpendicular a "adelante"
    this.u.addScaledVector(this.f, -this.u.dot(this.f)).normalize();
    this.r.crossVectors(this.u, this.f);
    this.basis.makeBasis(this.r, this.u, this.f);
    this.target.setFromRotationMatrix(this.basis);
    // Inclinación al girar en el suelo: rota "arriba" sobre el eje de avance local (+ = derecha).
    this.leanQ.setFromAxisAngle(this.fwdAxis, groundLean(rider.steer, rider.speed, rider.grounded, this.rp) * DEG);
    this.target.multiply(this.leanQ);

    if (snap) this.group.quaternion.copy(this.target);
    else this.group.quaternion.slerp(this.target, 1 - Math.exp(-this.rp.modelAlignRate * dt));
    this.group.position.set(pos.x, pos.y, pos.z);

    // Agacharse: el piloto se encoge hacia los pedales; la cabeza baja crouchDepth.
    const c = rider.crouching ? 1 : 0;
    this.crouch = snap ? c : this.crouch + (c - this.crouch) * (1 - Math.exp(-12 * dt));
    // En el aire: se encoge al despegar y se estira poco antes de aterrizar.
    const target = poseTarget(rider.grounded, rider.timeToLand, this.rp);
    this.pose = snap ? target : stepPose(this.pose, target, dt, this.rp);
    const riderHeight = 1.32; // de los pedales a lo alto del casco
    this.rider.scale.y = 1 - riderDrop(this.crouch, this.pose, this.rp) / riderHeight;

    const t = rider.tricks;
    // Dirección visual: la rueda delantera y el manillar giran con la dirección y, en el whip,
    // hacia el lado del whip. Suavizados.
    const steerTarget = frontSteerAngle(rider.steer, rider.grounded, this.rp) + t.barOffset;
    this.steerVisual = snap
      ? steerTarget
      : this.steerVisual + (steerTarget - this.steerVisual) * (1 - Math.exp(-this.rp.frontSteerRate * dt));
    this.front.quaternion.setFromAxisAngle(this.steerAxis, this.steerVisual * DEG);

    // Trucos (solo visual, los ángulos ya vienen suavizados). Whip: la trasera se abre en arco
    // alrededor de la rueda delantera (eje vertical local, + = morro a la izquierda) y la bici se
    // inclina sobre su eje largo (+ = arriba hacia la derecha; el +X local es su izquierda).
    // Tabletop: inclinación sobre la cadera. No-hander: brazos arriba desde los hombros.
    this.whipYaw.rotation.y = t.whipYawOffset * DEG;
    this.whipRoll.rotation.z = t.whipRollOffset * DEG;
    this.trick.rotation.z = t.tabletopRollOffset * DEG;
    this.arms.rotation.x = -this.rp.noHanderArmAngle * DEG * t.noHander;
  }
}
