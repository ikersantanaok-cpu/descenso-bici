/**
 * Pool fijo de partículas (sin Three.js): posición, velocidad y vida en arrays planos. Al llenarse,
 * la partícula nueva sustituye a la más antigua. Se prueba con Vitest; SpeedFx las dibuja.
 */
export class ParticlePool {
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  /** s de vida que le quedan (≤ 0 = muerta). */
  readonly life: Float32Array;
  /** s de vida con la que nació (para el fundido). */
  readonly maxLife: Float32Array;
  private next = 0;

  constructor(readonly capacity: number) {
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number): number {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.maxLife[i] = life;
    return i;
  }

  /**
   * Mueve las vivas `dt` s: gravedad hacia abajo, freno del aire (`drag`, 1/s) y, si se da `floor`,
   * no bajan del suelo (se quedan apoyadas y frenan).
   */
  step(dt: number, gravity: number, drag: number, floor?: (x: number, z: number) => number): void {
    const f = Math.exp(-drag * dt);
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] -= gravity * dt;
      this.vel[k] *= f;
      this.vel[k + 1] *= f;
      this.vel[k + 2] *= f;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      if (floor) {
        const g = floor(this.pos[k], this.pos[k + 2]) + 0.03;
        if (this.pos[k + 1] < g) {
          this.pos[k + 1] = g;
          if (this.vel[k + 1] < 0) this.vel[k + 1] = 0;
          this.vel[k] *= 0.5;
          this.vel[k + 2] *= 0.5;
        }
      }
    }
  }

  /** De 1 (recién nacida) a 0 (muerta). */
  fraction(i: number): number {
    return this.life[i] > 0 ? this.life[i] / this.maxLife[i] : 0;
  }

  get alive(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) if (this.life[i] > 0) n++;
    return n;
  }

  clear(): void {
    this.life.fill(0);
  }
}
