import * as THREE from 'three';
import type { HeightField } from './Ground';
import { layoutProps, type PropLayout } from './propLayout';
import { buildTrailProps, buildTreeMeshes } from './Props';
import { buildTerrainChunks } from './TerrainMesh';
import { buildTrail, type Trail, type TrailDef } from './TrailBuilder';
import { buildTrailGround, type GridGround } from './TrailGround';

const DIRT = new THREE.Color(0x8b6a45);
const PACKED = new THREE.Color(0xa7825a); // tierra compactada de saltos y rollers
const GRASS = new THREE.Color(0x6a9440);
const DARK_GRASS = new THREE.Color(0x4f7a35);
const CHUNK = 64;
/** m al centro de un chunk a partir de los que no se dibuja (la niebla acaba a 170 m). */
const VIEW_DISTANCE = 215;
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
  readonly field: HeightField = { height: (x, z) => this.ground.height(x, z) };
  private terrain: THREE.Group | null = null;
  private trees: THREE.Group | null = null;

  constructor(def: TrailDef) {
    this.build(def);
  }

  /** (Re)genera todo desde el JSON. */
  build(def: TrailDef): void {
    this.dispose();
    const trail = buildTrail(def);
    const ground = buildTrailGround(trail);
    this.trail = trail;
    this.ground = ground;
    const b = ground.bounds;

    // Tramos con obstáculos de tierra (no las bermas) en un color algo más claro.
    const packed = trail.obstacles.filter((o) => o.def.type !== 'berm');
    const isPacked = (s: number) => packed.some((o) => s >= o.s0 && s <= o.s1);

    this.terrain = buildTerrainChunks(ground, {
      ...b,
      chunkSize: CHUNK,
      cellFor: (x0, z0, x1, z1) => (ground.hasFineIn(x0, z0, x1, z1) ? 0.5 : 2),
      colorAt: (x, _y, z, out) => {
        const p = trail.project(x, z, 6);
        if (p) {
          const half = trail.sample(trail.width, p.s) / 2;
          const edge = half + 0.25 * Math.sin(p.s * 0.9);
          const dirt = isPacked(p.s) ? PACKED : DIRT;
          if (p.dist < edge) out.copy(dirt);
          else out.copy(dirt).lerp(GRASS, Math.min(1, (p.dist - edge) / 1.5));
        } else {
          out.copy(GRASS).lerp(DARK_GRASS, 0.5 + 0.5 * Math.sin(x * 0.05) * Math.sin(z * 0.04));
        }
        // un poco de variación por cara para el aspecto low poly
        const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        out.offsetHSL(0, 0, (n - Math.floor(n) - 0.5) * 0.04);
      },
    });

    this.layout = layoutProps(trail, b);
    this.trees = new THREE.Group();
    this.trees.add(buildTreeMeshes(ground, this.layout.trees), buildTrailProps(ground, this.layout));
    this.group.add(this.terrain, this.trees);
  }

  /** Salida: START_S m después del principio, mirando hacia donde va el camino. */
  get start(): { x: number; z: number; yaw: number } {
    const p = this.trail.pose(START_S);
    return { x: p.x, z: p.z, yaw: p.yaw };
  }

  /** Oculta los chunks lejanos. */
  updateVisibility(x: number, z: number): void {
    if (!this.terrain) return;
    for (const c of this.terrain.children) {
      const center = c.userData.center as { x: number; z: number };
      c.visible = Math.hypot(center.x - x, center.z - z) < VIEW_DISTANCE;
    }
  }

  private dispose(): void {
    for (const g of [this.terrain, this.trees]) {
      if (!g) continue;
      this.group.remove(g);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
        }
      });
    }
    this.terrain = this.trees = null;
  }
}
