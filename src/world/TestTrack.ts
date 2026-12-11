import type { HeightField } from './Ground';
import { grade, gradeChange, hill, rollers, sum, table, type Profile } from './profiles';

/**
 * Pista de pruebas para afinar la física (H1 y H2). No es un trail: los trails
 * de verdad irán en JSON desde el H3. El camino baja recto por +Z en x = 0.
 */
export const TEST_TRACK = {
  length: 290,
  pathHalfWidth: 2,
  start: { x: 0, z: 2, yaw: 0 },
  hill: { start: 30, length: 20, height: 0.6 },
  /**
   * Rollers como los de Flow: 0,8 m de alto y 16 m de largo, en un tramo casi llano (3 %).
   * Con la regla de despegue, uno de coseno despega a partir de v ≈ (L/2π)·√(2g/A) ≈ 12,6 m/s
   * (45 km/h): se ruedan a velocidad normal y solo saltan si llegas claramente más rápido.
   */
  rollers: { start: 65, count: 3, length: 16, height: 0.8 },
  table1: { start: 140, rise: 3.5, height: 1.2, top: 4, landing: 8 },
  table2: { start: 185, rise: 4, height: 1.6, top: 6, landing: 10 },
};

const T = TEST_TRACK;

const profile: Profile = sum(
  grade(0.12), // 12 % de bajada
  hill(T.hill.start, T.hill.length, T.hill.height), // loma suave: a velocidad normal no despega
  gradeChange(52, 0.09, 10), // se suaviza al 3 % para los rollers
  rollers(T.rollers.start, T.rollers.count, T.rollers.length, T.rollers.height),
  gradeChange(115, -0.09, 20), // vuelve al 12 % sin formar una cresta que lance la bici
  table(T.table1.start, T.table1),
  table(T.table2.start, T.table2),
  gradeChange(225, 0.09, 10), // se suaviza al 3 % para frenar al final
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
