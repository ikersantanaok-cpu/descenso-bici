import * as THREE from 'three';
import { lightParams } from '../game/params';
import type { Vec3 } from '../world/Ground';
import { snapToShadowTexel, sunDirection } from './lighting';

const SHADOW_MAP = 2048;
const SKY_RADIUS = 300;

/**
 * Cielo, sol, luz ambiente y niebla. Lee lightParams cada frame, así que todo se ajusta en vivo
 * desde F1.
 * - Sol direccional con sombras PCF suaves en una caja alrededor de la bici, pegada a la rejilla de
 *   texels para que no tiemblen.
 * - Luz de cielo y suelo (hemisférica): las caras que miran arriba reciben azul, las que miran
 *   abajo marrón, así no quedan todas iguales.
 * - Cielo: una esfera con degradado (un draw call) que sigue a la cámara.
 * - Niebla del color del horizonte: el terreno lejano se funde con el cielo.
 */
export class Environment {
  readonly sun = new THREE.DirectionalLight(0xffd6a0, 1);
  readonly hemi = new THREE.HemisphereLight(0xc4d6f2, 0x5a4a32, 1);
  readonly fog = new THREE.Fog(0xffffff, 40, 200);
  private readonly sky: THREE.Mesh;
  private readonly uniforms = {
    top: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    bottom: { value: new THREE.Color() },
    curve: { value: 0.5 },
  };

  constructor(
    scene: THREE.Scene,
    private readonly p = lightParams,
  ) {
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.04;
    s.shadow.camera.near = 1;
    s.shadow.camera.far = 220;

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top;
        uniform vec3 horizon;
        uniform vec3 bottom;
        uniform float curve;
        varying vec3 vDir;
        void main() {
          float h = normalize(vDir).y;
          vec3 c = h > 0.0 ? mix(horizon, top, pow(h, curve)) : mix(horizon, bottom, min(1.0, -h * 3.0));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), material);
    this.sky.renderOrder = -1000; // se dibuja el primero, todo lo demás encima
    this.sky.frustumCulled = false;

    scene.fog = this.fog;
    scene.background = null;
    scene.add(this.sky, this.hemi, s, s.target);
    this.update({ x: 0, y: 0, z: 0 }, new THREE.Vector3());
  }

  /** Color del horizonte (el de la niebla). */
  get horizonColor(): THREE.Color {
    return this.uniforms.horizon.value;
  }

  /** Aplica los parámetros y centra sol y cielo en la bici y la cámara. */
  update(focus: Vec3, cameraPos: THREE.Vector3): void {
    const p = this.p;
    const u = this.uniforms;
    u.top.value.setHSL(p.skyTopHue / 360, p.skyTopSat, p.skyTopLight, THREE.SRGBColorSpace);
    u.horizon.value.setHSL(p.horizonHue / 360, p.horizonSat, p.horizonLight, THREE.SRGBColorSpace);
    // Por debajo del horizonte, un poco más oscuro (solo se ve si el terreno no llega).
    u.bottom.value.copy(u.horizon.value).multiplyScalar(0.75);
    u.curve.value = Math.max(0.05, p.skyCurve);
    this.sky.position.copy(cameraPos);

    this.fog.color.copy(u.horizon.value);
    this.fog.near = p.fogNear;
    this.fog.far = Math.max(p.fogNear + 1, p.fogFar);

    this.hemi.intensity = p.hemiIntensity;
    const s = this.sun;
    s.intensity = p.sunIntensity;
    s.shadow.radius = p.shadowSoftness;
    const cam = s.shadow.camera;
    const half = p.shadowSize / 2;
    if (cam.right !== half) {
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.updateProjectionMatrix();
    }
    const dir = sunDirection(p.sunElevation, p.sunAzimuth);
    const c = snapToShadowTexel(focus, dir, p.shadowSize / SHADOW_MAP);
    s.target.position.set(c.x, c.y, c.z);
    s.position.set(c.x + dir.x * 100, c.y + dir.y * 100, c.z + dir.z * 100);
  }
}
