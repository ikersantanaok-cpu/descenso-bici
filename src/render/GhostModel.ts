import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GhostFrame } from '../game/Ghost';
import type { GhostParams } from '../game/params';
import { BikeModel } from './BikeModel';

/**
 * El fantasma en pantalla: la bici y el piloto en su pose de reposo, fusionados en una sola malla
 * semitransparente de un color (1 draw call), sin sombras ni colisión.
 */
export class GhostModel {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshLambertMaterial;

  constructor(color: THREE.ColorRepresentation = 0x8fe3ff) {
    const source = new BikeModel();
    source.group.updateMatrixWorld(true);
    const geos: THREE.BufferGeometry[] = [];
    source.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', m.geometry.getAttribute('position').clone());
      g.applyMatrix4(m.matrixWorld);
      geos.push(g);
    });
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    merged.computeVertexNormals();
    source.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const mat of Object.values(source.materials)) mat.dispose();

    this.material = new THREE.MeshLambertMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.25,
      flatShading: true,
      transparent: true,
      opacity: 0.35,
      // Escribe profundidad: se ve como una silueta translúcida, sin las piezas de dentro.
      depthWrite: true,
    });
    this.mesh = new THREE.Mesh(merged, this.material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
    this.mesh.frustumCulled = true;
  }

  /** Coloca el fantasma en su pose, o lo oculta (frame null). Parpadea tras un teletransporte. */
  update(frame: GhostFrame | null, p: GhostParams): void {
    if (!frame || p.showGhost < 0.5 || p.ghostOpacity <= 0) {
      this.mesh.visible = false;
      return;
    }
    const blinking = frame.sinceTeleport < p.ghostBlinkTime;
    this.mesh.visible = !blinking || Math.floor(frame.sinceTeleport * 14) % 2 === 1;
    this.material.opacity = Math.min(1, p.ghostOpacity);
    this.mesh.position.set(frame.x, frame.y, frame.z);
    this.mesh.quaternion.set(frame.qx, frame.qy, frame.qz, frame.qw);
  }
}
