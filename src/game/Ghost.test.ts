import { describe, expect, it } from 'vitest';
import {
  GHOST_INTERVAL,
  GhostRecorder,
  deserializeGhost,
  emptyPose,
  poseFromBike,
  serializeGhost,
  type Ghost,
  type GhostPose,
} from './Ghost';

const STEP = 1 / 60;

/** Pose mirando con rumbo `yaw` (yaw = 0 mira a +Z), en (x, y, z). */
function poseAt(x: number, y: number, z: number, yaw = 0): GhostPose {
  return poseFromBike({ x, y, z }, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, { x: 0, y: 1, z: 0 });
}

/** Ángulo (rad) entre dos rotaciones. */
function angleBetween(a: GhostPose, b: GhostPose): number {
  const d = Math.abs(a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw);
  return 2 * Math.acos(Math.min(1, d));
}

/**
 * Simula una run a 60 Hz de `seconds` s: la bici avanza a `speed` m/s por +Z bajando un 10 % y
 * girando despacio. `teleportAt`: s en los que reaparece 30 m más atrás.
 */
function recordRun(seconds: number, speed = 12, teleportAt: number[] = []): { ghost: Ghost; truth: (t: number) => GhostPose } {
  const rec = new GhostRecorder();
  let offset = 0;
  const jumps = [...teleportAt];
  const truthOffset = (t: number) => -30 * teleportAt.filter((tt) => tt <= t + 1e-9).length;
  const at = (t: number, off: number) => poseAt(Math.sin(t * 0.3) * 5, -0.1 * speed * t, speed * t + off, t * 0.3);
  rec.start(at(0, 0));
  let t = 0;
  while (t < seconds - 1e-9) {
    t += STEP;
    if (jumps.length && t >= jumps[0] - 1e-9) {
      jumps.shift();
      offset -= 30;
      rec.teleport();
    }
    rec.push(t, at(t, offset));
  }
  const ghost = rec.finish(seconds, at(seconds, offset))!;
  return { ghost, truth: (tt) => at(tt, truthOffset(tt)) };
}

describe('fantasma: grabación', () => {
  it('graba 20 muestras por segundo, de la salida a la meta', () => {
    const { ghost } = recordRun(10);
    expect(ghost.count).toBe(Math.round(10 / GHOST_INTERVAL) + 1);
    expect(ghost.duration).toBe(10);
  });

  it('la rotación sale igual que la del modelo: yaw = 0 mira a +Z, yaw = 90° a +X', () => {
    const id = poseAt(0, 0, 0, 0);
    expect(id.qw).toBeCloseTo(1, 6);
    const q = poseAt(0, 0, 0, Math.PI / 2);
    // Rotación de 90° sobre Y: (0, sin 45°, 0, cos 45°)
    expect(q.qy).toBeCloseTo(Math.SQRT1_2, 6);
    expect(q.qw).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('sin grabación activa (salida, modo práctica) push no graba nada', () => {
    const rec = new GhostRecorder();
    rec.push(1, poseAt(0, 0, 1));
    expect(rec.count).toBe(0);
    rec.start(poseAt(0, 0, 0));
    rec.push(0.5, poseAt(0, 0, 5));
    rec.cancel();
    expect(rec.active).toBe(false);
    rec.push(1, poseAt(0, 0, 10));
    expect(rec.count).toBe(0);
    expect(rec.finish(1, poseAt(0, 0, 10))).toBeNull();
  });

  it('reiniciar desde la puerta empieza una grabación nueva (la anterior se tira)', () => {
    const rec = new GhostRecorder();
    rec.start(poseAt(0, 0, 0));
    for (let t = STEP; t < 3; t += STEP) rec.push(t, poseAt(0, 0, t * 10));
    rec.teleport();
    rec.push(3.01, poseAt(0, 0, 0));
    rec.start(poseAt(0, 0, 0));
    expect(rec.count).toBe(1);
    for (let t = STEP; t < 1; t += STEP) rec.push(t, poseAt(0, 0, t * 10));
    const g = rec.finish(1, poseAt(0, 0, 10))!;
    expect(g.teleports).toEqual([]);
    expect(g.count).toBe(21);
  });
});

describe('fantasma: reproducción', () => {
  it('interpola entre muestras: lerp de posición y slerp de rotación', () => {
    const { ghost, truth } = recordRun(20);
    let worstPos = 0;
    let worstRot = 0;
    for (let t = 0.013; t < 20; t += 0.0371) {
      const f = ghost.frameAt(t);
      const g = truth(t);
      worstPos = Math.max(worstPos, Math.hypot(f.x - g.x, f.y - g.y, f.z - g.z));
      worstRot = Math.max(worstRot, angleBetween(f, g));
      expect(Math.hypot(f.qx, f.qy, f.qz, f.qw)).toBeCloseTo(1, 6);
    }
    // A 12 m/s hay una muestra cada 0,6 m: sin interpolar el error llegaría a 0,6 m.
    expect(worstPos).toBeLessThan(0.02);
    expect(worstRot).toBeLessThan(0.002);
  });

  it('a mitad de camino entre dos muestras la rotación es la intermedia', () => {
    const rec = new GhostRecorder();
    rec.start(poseAt(0, 0, 0, 0));
    rec.push(GHOST_INTERVAL, poseAt(0, 0, 1, Math.PI / 2));
    const g = rec.finish(GHOST_INTERVAL, poseAt(0, 0, 1, Math.PI / 2))!;
    const mid = g.frameAt(GHOST_INTERVAL / 2);
    expect(angleBetween(mid, poseAt(0, 0, 0, Math.PI / 4))).toBeLessThan(1e-6);
    expect(mid.z).toBeCloseTo(0.5, 6);
  });

  it('antes de salir está en la salida y tras la meta se queda en la última pose', () => {
    const { ghost, truth } = recordRun(5);
    expect(ghost.frameAt(-1).z).toBeCloseTo(truth(0).z, 6);
    expect(ghost.frameAt(99).z).toBeCloseTo(truth(5).z, 6);
  });

  it('teletransporte: salta sin interpolar y marca el tiempo para el parpadeo', () => {
    const { ghost } = recordRun(10, 12, [4]);
    expect(ghost.teleports.length).toBe(1);
    const k = ghost.teleports[0];
    const tTp = k * GHOST_INTERVAL;
    expect(tTp).toBeGreaterThanOrEqual(4 - 1e-9);
    expect(tTp).toBeLessThan(4 + GHOST_INTERVAL + 1e-9);
    // Justo antes sigue donde iba (no se arrastra hacia atrás); en la muestra marcada ya está 30 m atrás.
    const before = ghost.frameAt(tTp - 0.001);
    const prevSample = ghost.frameAt(tTp - GHOST_INTERVAL);
    expect(before.z).toBeCloseTo(prevSample.z, 6);
    const after = ghost.frameAt(tTp);
    expect(prevSample.z - after.z).toBeGreaterThan(25);
    // Parpadeo: el tiempo desde el teletransporte cuenta desde ahí.
    expect(ghost.frameAt(tTp - 0.01).sinceTeleport).toBe(Infinity);
    expect(ghost.frameAt(tTp + 0.2).sinceTeleport).toBeCloseTo(0.2, 6);
  });
});

describe('fantasma: formato guardado', () => {
  it('ida y vuelta: misma pose (cm y décimas de grado), teletransportes y duración', () => {
    const { ghost } = recordRun(30, 14, [8, 19.5]);
    const text = JSON.stringify(serializeGhost(ghost));
    const back = deserializeGhost(JSON.parse(text));
    expect(back.count).toBe(ghost.count);
    expect(back.teleports).toEqual(ghost.teleports);
    expect(back.duration).toBeCloseTo(ghost.duration, 3);
    let worstPos = 0;
    let worstRot = 0;
    for (let t = 0; t <= 30; t += 0.0137) {
      const a = ghost.frameAt(t, { ...emptyPose(), sinceTeleport: 0 });
      const b = back.frameAt(t, { ...emptyPose(), sinceTeleport: 0 });
      worstPos = Math.max(worstPos, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
      worstRot = Math.max(worstRot, angleBetween(a, b));
    }
    // cm redondeados (sin acumular error) y cuaternión en Int16.
    expect(worstPos).toBeLessThan(0.01);
    expect(worstRot).toBeLessThan(0.001);
  });

  it('una run de 110 s ocupa menos de 100 KB (incluso contada en UTF-16)', () => {
    const { ghost } = recordRun(110, 20, [40, 75]);
    const text = JSON.stringify(serializeGhost(ghost));
    expect(text.length * 2).toBeLessThan(100 * 1024);
    console.log(`fantasma de 110 s: ${ghost.count} muestras, ${(text.length / 1024).toFixed(1)} K caracteres`);
  });

  it('un salto de más de 327 m entre muestras se guarda con ancla absoluta', () => {
    const rec = new GhostRecorder();
    rec.start(poseAt(0, 0, 0));
    rec.teleport();
    rec.push(GHOST_INTERVAL, poseAt(0, 0, 500));
    rec.push(2 * GHOST_INTERVAL, poseAt(400, 0, 500)); // no marcado, pero no cabe en Int16
    const g = rec.finish(2 * GHOST_INTERVAL, poseAt(400, 0, 500))!;
    const back = deserializeGhost(serializeGhost(g));
    expect(back.frameAt(GHOST_INTERVAL).z).toBeCloseTo(500, 2);
    expect(back.frameAt(2 * GHOST_INTERVAL).x).toBeCloseTo(400, 2);
  });

  it('un fantasma dañado o de otra versión da error al leerlo', () => {
    const { ghost } = recordRun(2);
    const s = serializeGhost(ghost);
    expect(() => deserializeGhost({ ...s, v: 99 })).toThrow();
    expect(() => deserializeGhost({ ...s, n: s.n + 1 })).toThrow();
    expect(() => deserializeGhost({ ...s, anchors: [] })).toThrow();
    expect(() => deserializeGhost(null as never)).toThrow();
  });
});
