import { describe, expect, it } from 'vitest';
import { LandingDip, speedAmount, speedDistance, speedFov, speedShake } from './cameraFeel';
import { cameraParams } from './params';

const p = cameraParams;

describe('cámara: sensación de velocidad', () => {
  it('el FOV sube de fovBase a fovMax entre parado y fovRefSpeed, suave y sin pasarse', () => {
    expect(speedFov(0, p)).toBe(p.fovBase);
    expect(speedFov(p.fovRefSpeed, p)).toBe(p.fovMax);
    expect(speedFov(p.fovRefSpeed * 3, p)).toBe(p.fovMax);
    let prev = speedFov(0, p);
    for (let v = 0.5; v <= p.fovRefSpeed; v += 0.5) {
      const f = speedFov(v, p);
      expect(f).toBeGreaterThanOrEqual(prev);
      expect(f - prev).toBeLessThan(1.5); // sin saltos
      prev = f;
    }
    expect(speedAmount(5, 8, 18)).toBe(0);
  });

  it('la cámara se queda speedLag más atrás a fovRefSpeed', () => {
    expect(speedDistance(0, p)).toBe(p.distance);
    expect(speedDistance(p.fovRefSpeed, p)).toBeCloseTo(p.distance + p.speedLag, 9);
  });

  it('la vibración solo rodando por el suelo y por encima de speedShakeMin, como mucho speedShake', () => {
    const amp = (speed: number, grounded: boolean) => {
      let m = 0;
      for (let t = 0; t < 2; t += 0.003) {
        const s = speedShake(t, speed, grounded, p);
        m = Math.max(m, Math.abs(s.x), Math.abs(s.y));
      }
      return m;
    };
    expect(amp(p.speedShakeMin - 1, true)).toBe(0);
    expect(amp(p.fovRefSpeed, false)).toBe(0);
    const full = amp(p.fovRefSpeed, true);
    expect(full).toBeGreaterThan(p.speedShake * 0.7);
    expect(full).toBeLessThanOrEqual(p.speedShake + 1e-12);
    expect(amp((p.speedShakeMin + p.fovRefSpeed) / 2, true)).toBeLessThan(full);
  });

  it('al aterrizar la cámara baja en proporción al impacto y vuelve sin rebotar', () => {
    const run = (impact: number) => {
      const d = new LandingDip();
      d.kick(impact, p);
      let min = 0;
      let max = 0;
      for (let i = 0; i < 120; i++) {
        d.step(1 / 60, p);
        min = Math.min(min, d.offset);
        max = Math.max(max, d.offset);
      }
      return { min, max, end: d.offset };
    };
    const small = run(p.landingDipMin + 2);
    const big = run(p.landingDipMin + 4);
    expect(-small.min).toBeCloseTo(p.landingDip * 2, 2);
    expect(-big.min).toBeCloseTo(p.landingDip * 4, 2);
    expect(big.max).toBeLessThan(1e-6); // no sube por encima (sin rebote)
    expect(Math.abs(big.end)).toBeLessThan(0.01); // a los 2 s ha vuelto
    expect(run(p.landingDipMin - 1).min).toBe(0);
    expect(-run(1000).min).toBeLessThanOrEqual(p.landingDipMax + 1e-3);
  });
});
