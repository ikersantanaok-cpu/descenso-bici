import type { HeightField } from './Ground';
import { grade, gradeChange, hill, rollers, sum, table, type Profile } from './profiles';

/**
 * Pista de pruebas para afinar la física (H1 y H2). No es un trail: los trails
 * de verdad irán en JSON desde el H3. El camino baja recto por +Z en x = 0.
 */
export const TEST_TRACK = {
  length: 260,
  pathHalfWidth: 2,
  start: { x: 0, z: 2, yaw: 0 },
};

const profile: Profile = sum(
  grade(0.12), // 12 % de bajada
  hill(35, 20, 0.6), // loma suave: a velocidad normal no despega
  rollers(75, 3, 6, 0.7),
  table(115, { rise: 3.5, height: 1.2, top: 4, landing: 8 }),
  table(160, { rise: 4, height: 1.6, top: 6, landing: 10 }),
  gradeChange(200, 0.09), // se suaviza a un 3 % para frenar al final
);

/** Laderas a los lados del camino para que no te salgas sin querer. */
function sides(x: number): number {
  const d = Math.max(0, Math.abs(x) - 4);
  return 0.035 * d * d;
}

/** Extruye un perfil a lo largo de Z y le suma las laderas laterales. */
export function extrude(p: Profile, side: (x: number) => number = () => 0): HeightField {
  return { height: (x, z) => p(z) + side(x) };
}

export function createTestTrack(): HeightField {
  return extrude(profile, sides);
}
