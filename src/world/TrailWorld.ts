import * as THREE from 'three';
import type { HeightField } from './Ground';
import { layoutProps, type PropLayout } from './propLayout';
import { buildTrailProps, buildTreeMeshes } from './Props';
import { buildTerrainChunks } from './TerrainMesh';
import { terrainColorParams } from '../game/params';
import { terrainColor, type RGB } from './terrainColor';
import { buildTrail, type Trail, type TrailDef } from './TrailBuilder';
import { buildTrailGround, type GridGround } from './TrailGround';

const CHUNK = 64;
/** Medio diagonal de un chunk: un chunk cuyo centro está más lejos que la niebla + esto no se ve. */
const CHUNK_HALF_DIAGONAL = (CHUNK * Math.SQRT2) / 2;
/** m del camino donde espera la bici en la línea de salida (el arco está en 1,5 m). */
export const START_S = 3;

/**
 * Un trail listo para jugar: camino, suelo en rejilla, malla por chunks, árboles, vallas, carteles,
 * salida y meta.
 * `field` es estable aunque el trail se regenere (editor de saltos): la bici y la cámara lo
 * guardan una vez y siempre leen el suelo actual.
 */
export class TrailWorld {
  readonly group = new THREE.Group();
  trail!: Trail;
  ground!: GridGround;
  layout!: PropLayout;
  /** El último JSON con el que se generó (el editor de saltos lo cambia). */
  def!: TrailDef;
  readonly field: HeightField = { height: (x, z) => this.ground.height(x, z) };
  private terrain: THREE.Group | null = null;
  private trees: THREE.Group | null = null;

  constructor(def: TrailDef) {
    this.build(def);
  }

  /** (Re)genera todo desde el JSON. */
  build(def: TrailDef): void {
    this.def = def;
    this.dispose();
    const trail = buildTrail(def);
    const ground = buildTrailGround(trail);
    this.trail = trail;
    this.ground = ground;
    this.buildTerrain();
    this.layout = layoutProps(trail, ground.bounds);
    this.trees = new THREE.Group();
    this.trees.add(buildTreeMeshes(ground, this.layout.trees), buildTrailProps(ground, this.layout));
    this.group.add(this.trees);
  }

  /** (Re)genera solo la malla del terreno con los colores de terrainColorParams. */
  buildTerrain(): void {
    if (this.terrain) {
      this.group.remove(this.terrain);
      disposeTree(this.terrain);
    }
    const trail = this.trail;
    const ground = this.ground;
    // Tramos con obstáculos de tierra (no las bermas) en un color algo más claro.
    const packed = trail.obstacles.filter((o) => o.def.type !== 'berm');
    const isPacked = (s: number) => packed.some((o) => s >= o.s0 && s <= o.s1);
    const rgb: RGB = { r: 0, g: 0, b: 0 };
    const sample = { x: 0, z: 0, ny: 1, path: 0, packed: false };

    this.terrain = buildTerrainChunks(ground, {
      ...ground.bounds,
      chunkSize: CHUNK,
      cellFor: (x0, z0, x1, z1) => (ground.hasFineIn(x0, z0, x1, z1) ? 0.5 : 2),
      colorAt: (x, _y, z, out, ny) => {
        const p = trail.project(x, z, 6);
        sample.x = x;
        sample.z = z;
        sample.ny = ny;
        sample.path = 0;
        sample.packed = false;
        if (p) {
          // Borde del camino algo irregular y transición a hierba en 1,5 m.
          const edge = trail.sample(trail.width, p.s) / 2 + 0.25 * Math.sin(p.s * 0.9);
          sample.path = Math.max(0, Math.min(1, 1 - (p.dist - edge) / 1.5));
          sample.packed = isPacked(p.s);
        }
        terrainColor(sample, terrainColorParams, rgb);
        out.setRGB(rgb.r, rgb.g, rgb.b, THREE.SRGBColorSpace);
      },
    });
    this.group.add(this.terrain);
  }

  /** Salida: START_S m después del principio, mirando hacia donde va el camino. */
  get start(): { x: number; z: number; yaw: number } {
    const p = this.trail.pose(START_S);
    return { x: p.x, z: p.z, yaw: p.yaw };
  }

  /**
   * Oculta los chunks que quedan enteros detrás de la niebla (`fogFar` m) y enciende o apaga su
   * sombra.
   */
  updateVisibility(x: number, z: number, fogFar: number, terrainShadows: boolean): void {
    if (!this.terrain) return;
    const view = fogFar + CHUNK_HALF_DIAGONAL;
    for (const c of this.terrain.children) {
      const center = c.userData.center as { x: number; z: number };
      c.visible = Math.hypot(center.x - x, center.z - z) < view;
      c.castShadow = terrainShadows;
    }
  }

  private dispose(): void {
    for (const g of [this.terrain, this.trees]) {
      if (!g) continue;
      this.group.remove(g);
      disposeTree(g);
    }
    this.terrain = this.trees = null;
  }
}

/** Libera geometrías y materiales de un grupo. */
function disposeTree(g: THREE.Object3D): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
    }
  });
}
