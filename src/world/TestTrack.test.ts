import { describe, expect, it } from 'vitest';
import { Bike, NO_INPUT } from '../game/Bike';
import { TEST_TRACK, createTestTrack } from './TestTrack';

describe('pista de pruebas', () => {
  it('bajando recto sin tocar nada se llega al final y solo se despega donde toca', () => {
    const bike = new Bike(createTestTrack());
    const s = TEST_TRACK.start;
    bike.reset(s.x, s.z, s.yaw);

    const takeoffs: { z: number; kmh: number; air: number }[] = [];
    let maxKmh = 0;
    let t = 0;
    while (bike.z < TEST_TRACK.length - 5 && t < 60) {
      const wasGrounded = bike.grounded;
      bike.step(1 / 60, NO_INPUT);
      t += 1 / 60;
      if (wasGrounded && !bike.grounded) takeoffs.push({ z: bike.z, kmh: bike.speed * 3.6, air: 0 });
      if (!wasGrounded && bike.grounded) takeoffs[takeoffs.length - 1].air = bike.lastAirTime;
      maxKmh = Math.max(maxKmh, bike.totalSpeed * 3.6);
    }

    console.log(
      `final en ${t.toFixed(1)} s, máx ${maxKmh.toFixed(0)} km/h\n` +
        takeoffs.map((k) => `  despegue z=${k.z.toFixed(1)} a ${k.kmh.toFixed(0)} km/h, ${k.air.toFixed(2)} s`).join('\n'),
    );

    expect(bike.z).toBeGreaterThan(TEST_TRACK.length - 5);
    // La loma suave (z 35–55) no despega
    expect(takeoffs.some((k) => k.z > 35 && k.z < 55)).toBe(false);
    // Los dos tables (z 115 y 160) despegan con un vuelo de verdad
    expect(takeoffs.some((k) => k.z > 115 && k.z < 119 && k.air > 0.4)).toBe(true);
    expect(takeoffs.some((k) => k.z > 160 && k.z < 164 && k.air > 0.4)).toBe(true);
  });
});
