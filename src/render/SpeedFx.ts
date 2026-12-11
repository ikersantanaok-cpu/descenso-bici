import * as THREE from 'three';
import { speedAmount } from '../game/cameraFeel';
import { cameraParams, fxParams } from '../game/params';
import { ParticlePool } from '../game/Particles';
import type { HeightField, Vec3 } from '../world/Ground';

const DUST_MAX = 256;
const WIND_MAX = 64;
const DUST_COLOR = new THREE.Color(0xc4a57c);

/** Lo que SpeedFx necesita de la bici. */
export interface FxBike {
  readonly grounded: boolean;
  readonly crashed: unknown;
  readonly totalSpeed: number;
  readonly forward: Vec3;
}

/**
 * Sensación de velocidad con partículas ligeras, dos draw calls en total:
 * - Polvo: puntos que levanta la rueda trasera rodando rápido y al aterrizar (THREE.Points).
 * - Viento: rayas finas quietas en el aire por delante de la bici; al pasar a su lado parecen correr
 *   hacia atrás, más largas y opacas cuanto más rápido vas (THREE.LineSegments).
 * Las partículas se mueven con ParticlePool (lógica sin Three.js).
 */
export class SpeedFx {
  readonly group = new THREE.Group();
  private readonly dust = new ParticlePool(DUST_MAX);
  private readonly wind = new ParticlePool(WIND_MAX);
  private readonly dustGeo = new THREE.BufferGeometry();
  private readonly windGeo = new THREE.BufferGeometry();
  private readonly dustColor = new Float32Array(DUST_MAX * 4);
  private readonly windPos = new Float32Array(WIND_MAX * 6);
  private readonly windColor = new Float32Array(WIND_MAX * 8);
  private readonly windDir = new Float32Array(WIND_MAX * 3);
  private dustDebt = 0;
  private windDebt = 0;

  constructor(private readonly ground: HeightField) {
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dust.pos, 3));
    this.dustGeo.setAttribute('color', new THREE.BufferAttribute(this.dustColor, 4));
    const dustMat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(this.dustGeo, dustMat);
    dustPoints.frustumCulled = false;

    this.windGeo.setAttribute('position', new THREE.BufferAttribute(this.windPos, 3));
    this.windGeo.setAttribute('color', new THREE.BufferAttribute(this.windColor, 4));
    const windMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    const windLines = new THREE.LineSegments(this.windGeo, windMat);
    windLines.frustumCulled = false;

    this.group.add(dustPoints, windLines);
  }

  /** Borra todo (al reaparecer). */
  clear(): void {
    this.dust.clear();
    this.wind.clear();
    this.dustDebt = this.windDebt = 0;
    this.refresh();
  }

  /** Nube de polvo al aterrizar, proporcional al impacto (m/s). */
  landing(impact: number, x: number, y: number, z: number): void {
    if (fxParams.particles < 0.5) return;
    const n = Math.min(60, Math.round(fxParams.landingDust * impact));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1 + Math.random() * 2.5;
      this.dust.emit(x, y + 0.05, z, Math.cos(a) * v, 0.6 + Math.random() * 1.2, Math.sin(a) * v, fxParams.dustLife * (0.7 + Math.random() * 0.6));
    }
  }

  /** dirX, dirZ: dirección de avance. */
  update(dt: number, at: Vec3, bike: FxBike, dirX: number, dirZ: number): void {
    const f = fxParams;
    const on = f.particles >= 0.5 && dt > 0;
    this.group.visible = f.particles >= 0.5;
    if (!on) return;
    const speed = bike.totalSpeed;
    const ref = cameraParams.fovRefSpeed;

    // Polvo: detrás de la rueda trasera, con algo de la velocidad de la bici y hacia arriba.
    if (bike.grounded && !bike.crashed) {
      this.dustDebt += f.dustRate * speedAmount(speed, f.dustMinSpeed, Math.max(f.dustMinSpeed + 0.1, ref)) * dt;
      while (this.dustDebt >= 1) {
        this.dustDebt -= 1;
        const side = (Math.random() - 0.5) * 0.3;
        this.dust.emit(
          at.x - dirX * 0.55 - dirZ * side,
          at.y + 0.05,
          at.z - dirZ * 0.55 + dirX * side,
          dirX * speed * 0.25 + (Math.random() - 0.5) * 1.2,
          0.5 + Math.random() * 1.3,
          dirZ * speed * 0.25 + (Math.random() - 0.5) * 1.2,
          f.dustLife * (0.6 + Math.random() * 0.8),
        );
      }
    } else this.dustDebt = 0;
    this.dust.step(dt, 1.5, 2.5, (x, z) => this.ground.height(x, z));

    // Viento: rayas quietas entre 6 y 30 m por delante, a los lados y por encima del camino.
    const windAmount = speedAmount(speed, f.windMinSpeed, Math.max(f.windMinSpeed + 0.1, ref));
    this.windDebt += f.windRate * windAmount * dt;
    while (this.windDebt >= 1) {
      this.windDebt -= 1;
      const ahead = 6 + Math.random() * 24;
      const side = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 5);
      const x = at.x + dirX * ahead - dirZ * side;
      const z = at.z + dirZ * ahead + dirX * side;
      const y = Math.max(at.y, this.ground.height(x, z)) + 0.4 + Math.random() * 2.8;
      const i = this.wind.emit(x, y, z, 0, 0, 0, 0.5 + Math.random() * 0.4);
      this.windDir.set([dirX, bike.forward.y, dirZ], i * 3);
    }
    this.wind.step(dt, 0, 0);
    this.refresh(speed * f.windLength, f.windOpacity * windAmount);
  }

  private refresh(windLen = 0, windAlpha = 0): void {
    for (let i = 0; i < DUST_MAX; i++) {
      const k = i * 4;
      const u = this.dust.fraction(i);
      this.dustColor[k] = DUST_COLOR.r;
      this.dustColor[k + 1] = DUST_COLOR.g;
      this.dustColor[k + 2] = DUST_COLOR.b;
      this.dustColor[k + 3] = 0.75 * u;
    }
    for (let i = 0; i < WIND_MAX; i++) {
      const u = this.wind.fraction(i);
      // Aparece y se va con un fundido (sin, máximo a mitad de vida).
      const a = u > 0 ? windAlpha * Math.sin(Math.PI * u) : 0;
      const p = i * 3;
      const k = i * 6;
      for (let e = 0; e < 3; e++) {
        this.windPos[k + e] = this.wind.pos[p + e];
        this.windPos[k + 3 + e] = this.wind.pos[p + e] - this.windDir[p + e] * windLen;
      }
      const c = i * 8;
      this.windColor.set([1, 1, 1, a, 1, 1, 1, 0], c); // la cola se desvanece
    }
    this.dustGeo.attributes.position.needsUpdate = true;
    this.dustGeo.attributes.color.needsUpdate = true;
    this.windGeo.attributes.position.needsUpdate = true;
    this.windGeo.attributes.color.needsUpdate = true;
  }
}
