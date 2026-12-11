import { isJump, type Trail } from './TrailBuilder';

/**
 * Dónde van los props de un trail (árboles, vallas, carteles, salida y meta). Lógica pura, sin
 * Three.js: el render (Props.ts) los dibuja con InstancedMesh y el validador comprueba que ninguno
 * pisa el camino ni la zona tras un aterrizaje. Todo sale del trail, sin coordenadas a mano.
 */
export interface Tree {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** Alto relativo (0,9 a 1,2). */
  stretch: number;
  /** Tono de la copa (0 a 1). */
  shade: number;
}

export interface Post {
  x: number;
  z: number;
}

/** Valla: postes seguidos; los travesaños van de cada poste al siguiente. */
export interface Fence {
  posts: Post[];
}

export interface Sign {
  x: number;
  z: number;
  /** Mira hacia el que llega. */
  yaw: number;
  kind: 'salto' | 'berma';
}

/** Arco sobre el camino: dos postes a los lados y una pancarta. */
export interface Arch {
  kind: 'salida' | 'meta';
  s: number;
  left: Post;
  right: Post;
  yaw: number;
}

export interface PropLayout {
  trees: Tree[];
  fences: Fence[];
  signs: Sign[];
  arches: Arch[];
}

export interface Bounds {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

/** m libres alrededor del eje en los que no hay árboles. */
export const TREE_CLEARANCE = 7;
/** m más allá del borde del camino a los que van los postes de las vallas y los carteles. */
export const FENCE_OFFSET = 0.9;
export const SIGN_OFFSET = 1.8;
/** m entre postes de valla. */
const POST_SPACING = 2.5;

/** Generador pseudoaleatorio con semilla: los props salen siempre en el mismo sitio. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Punto a `d` m a la derecha del eje en s (d < 0, a la izquierda). */
export function sidePoint(trail: Trail, s: number, d: number): Post {
  const p = trail.pose(s);
  // Derecha de (sin yaw, cos yaw) = (-cos yaw, sin yaw).
  return { x: p.x - Math.cos(p.yaw) * d, z: p.z + Math.sin(p.yaw) * d };
}

/** Tramos [s0, s1] en los que no puede ir nada cerca del camino: aterrizajes y 5 m después. */
export function landingZones(trail: Trail): [number, number][] {
  return trail.obstacles.filter((o) => o.table).map((o) => [o.table!.landingStart, o.table!.landingEnd + 5]);
}

export function layoutProps(trail: Trail, bounds: Bounds, seed = 1): PropLayout {
  const rand = mulberry32(seed);
  const half = (s: number) => trail.sample(trail.width, s) / 2;
  const zones = landingZones(trail);
  const inLanding = (s: number) => zones.some(([a, b]) => s >= a && s <= b);

  // Árboles: repartidos al azar, lejos del camino.
  const trees: Tree[] = [];
  const area = (bounds.xMax - bounds.xMin) * (bounds.zMax - bounds.zMin);
  const count = Math.round(area / 220);
  for (let tries = 0; trees.length < count && tries < count * 20; tries++) {
    const x = bounds.xMin + 2 + rand() * (bounds.xMax - bounds.xMin - 4);
    const z = bounds.zMin + 2 + rand() * (bounds.zMax - bounds.zMin - 4);
    const yaw = rand() * Math.PI * 2;
    const scale = 0.7 + rand() * 0.7;
    const stretch = 0.9 + rand() * 0.3;
    const shade = rand();
    if (trail.project(x, z, TREE_CLEARANCE) !== null) continue;
    trees.push({ x, z, yaw, scale, stretch, shade });
  }

  // Vallas por el exterior de las bermas, donde el peralte pasa de la mitad, y a los dos lados de
  // la recta de salida. Se cortan en las zonas de aterrizaje.
  const fences: Fence[] = [];
  const addFence = (s0: number, s1: number, side: number) => {
    let posts: Post[] = [];
    for (let s = s0; s <= s1; s += POST_SPACING) {
      if (inLanding(s)) {
        if (posts.length > 1) fences.push({ posts });
        posts = [];
        continue;
      }
      posts.push(sidePoint(trail, s, side * (half(s) + FENCE_OFFSET)));
    }
    if (posts.length > 1) fences.push({ posts });
  };
  for (const o of trail.obstacles) {
    if (o.def.type !== 'berm') continue;
    const mid = trail.sample(trail.bank, (o.s0 + o.s1) / 2);
    const side = Math.sign(mid) || 1; // peralte + = el lado derecho es el alto, el exterior
    const peak = Math.abs(mid);
    let a = -1;
    let b = -1;
    for (let s = o.s0; s <= o.s1; s += 0.5) {
      if (Math.abs(trail.sample(trail.bank, s)) >= 0.5 * peak) {
        if (a < 0) a = s;
        b = s;
      }
    }
    if (a >= 0) addFence(a, b, side);
  }
  const startRun = Math.min(25, trail.length / 4);
  addFence(4, startRun, 1);
  addFence(4, startRun, -1);

  // Carteles: uno antes de cada salto y uno antes de cada berma, en el lado de dentro.
  const signs: Sign[] = [];
  for (const o of trail.obstacles) {
    const s = o.s0 - 12;
    if (s < 5 || inLanding(s)) continue;
    const jump = isJump(o.def);
    let side = 1;
    if (!jump) side = -(Math.sign(trail.sample(trail.bank, (o.s0 + o.s1) / 2)) || 1);
    const p = sidePoint(trail, s, side * (half(s) + SIGN_OFFSET));
    signs.push({ ...p, yaw: trail.pose(s).yaw + Math.PI, kind: jump ? 'salto' : 'berma' });
  }

  // Salida y meta.
  const arches: Arch[] = [];
  const arch = (kind: Arch['kind'], s: number) => {
    const w = half(s) + FENCE_OFFSET;
    arches.push({ kind, s, left: sidePoint(trail, s, -w), right: sidePoint(trail, s, w), yaw: trail.pose(s).yaw });
  };
  arch('salida', 1.5);
  arch('meta', trail.tToS(trail.def.finish ?? 1));

  return { trees, fences, signs, arches };
}
