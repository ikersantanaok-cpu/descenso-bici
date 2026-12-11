/**
 * La carrera: cronómetro, checkpoints por progreso a lo largo del camino, fuera de límites y meta.
 * Lógica pura (sin Three.js): se le pasa la posición de la bici en cada paso de física.
 *
 * El progreso es la s del punto del eje más cercano a la bici. Un checkpoint (o la meta) cuenta
 * cuando esa s pasa por encima del suyo entre dos pasos seguidos, en orden. No hay planos físicos.
 */

/** Lo que la carrera necesita del camino (lo cumple Trail). */
export interface RaceTrack {
  /** m del camino. */
  readonly length: number;
  /** Punto del eje más cercano a (x, z), o null si está a más de maxDist. */
  project(x: number, z: number, maxDist: number): { s: number; dist: number } | null;
  /** Punto del eje en s y su rumbo. */
  pose(s: number): { x: number; z: number; yaw: number };
}

export interface TargetTimes {
  gold: number;
  silver: number;
  bronze: number;
}

export interface RaceConfig {
  /** t (0-1) de cada checkpoint, en orden. */
  checkpoints: number[];
  /** t de la meta. */
  finish: number;
  /** m del eje a partir de los que estás fuera de límites. */
  maxDistance: number;
  targetTimes?: TargetTimes;
  /** m del camino donde está la bici en la línea de salida. */
  startS: number;
}

/**
 * ready: parada en la salida, sin cronómetro. running: en carrera. finished: cruzó la meta.
 * free: práctica (editor de saltos): sin cronómetro, checkpoints ni meta.
 */
export type RaceState = 'ready' | 'running' | 'finished' | 'free';

export type Medal = 'oro' | 'plata' | 'bronce';

export type RaceEvent =
  | { type: 'checkpoint'; index: number; time: number }
  | { type: 'finish'; time: number; medal: Medal | null }
  | { type: 'outOfBounds' };

export interface RespawnPoint {
  x: number;
  z: number;
  yaw: number;
  s: number;
}

/** Un paso de física no avanza tanto: un salto mayor de s es un error de proyección, no progreso. */
const MAX_STEP_PROGRESS = 15;

export function medalFor(time: number, targets: TargetTimes | undefined): Medal | null {
  if (!targets) return null;
  if (time <= targets.gold) return 'oro';
  if (time <= targets.silver) return 'plata';
  if (time <= targets.bronze) return 'bronce';
  return null;
}

/** 83.456 → "1:23.45" (minutos, segundos y centésimas, sin redondear hacia arriba). */
export function formatTime(seconds: number): string {
  const cs = Math.floor(Math.max(0, seconds) * 100 + 1e-6);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

export class Race {
  state: RaceState = 'ready';
  /** s del cronómetro. */
  time = 0;
  /** Índice del último checkpoint pasado; -1 si ninguno. */
  checkpoint = -1;
  /** m del camino en el último paso (progreso). */
  s: number;
  /** Tiempo final, al cruzar la meta. */
  result: { time: number; medal: Medal | null } | null = null;

  private readonly cpS: number[];
  private readonly finishS: number;

  constructor(
    private readonly track: RaceTrack,
    readonly config: RaceConfig,
  ) {
    this.cpS = config.checkpoints.map((t) => t * track.length);
    this.finishS = config.finish * track.length;
    this.s = config.startS;
  }

  get checkpointCount(): number {
    return this.cpS.length;
  }

  /** Vuelve a la salida: parada, cronómetro a 0 y sin checkpoints. */
  restart(): void {
    this.state = 'ready';
    this.time = 0;
    this.checkpoint = -1;
    this.s = this.config.startS;
    this.result = null;
  }

  /** Sale de la línea: el cronómetro empieza a contar. */
  go(): void {
    if (this.state === 'ready') this.state = 'running';
  }

  /** Modo práctica: el cronómetro y los checkpoints se apagan hasta el próximo restart(). */
  practice(): void {
    this.state = 'free';
    this.result = null;
  }

  /** Dónde reaparece la bici: el último checkpoint, o la salida si no has pasado ninguno. */
  respawnPoint(): RespawnPoint {
    const s = this.checkpoint >= 0 ? this.cpS[this.checkpoint] : this.config.startS;
    const p = this.track.pose(s);
    return { x: p.x, z: p.z, yaw: p.yaw, s };
  }

  /** La bici reaparece en `s`: el progreso salta ahí sin contar nada por el camino. */
  respawnedAt(s: number): void {
    this.s = s;
  }

  /**
   * Un paso de física de `dt` s, con la bici ya movida a (x, z). Devuelve lo que ha pasado.
   * El tiempo de los checkpoints y de la meta se interpola dentro del paso.
   */
  step(dt: number, x: number, z: number): RaceEvent[] {
    if (this.state === 'finished') return [];
    if (this.state === 'running') this.time += dt;
    const p = this.track.project(x, z, this.config.maxDistance);
    if (!p) return this.state === 'ready' ? [] : [{ type: 'outOfBounds' }];
    const prev = this.s;
    this.s = p.s;
    if (this.state !== 'running' || p.s - prev > MAX_STEP_PROGRESS || p.s <= prev) return [];

    // Momento del paso en que la s cruzó `target` (0 = al principio del paso, 1 = al final).
    const crossTime = (target: number) => this.time - dt * (1 - (target - prev) / (p.s - prev));
    const events: RaceEvent[] = [];
    const next = this.checkpoint + 1;
    if (next < this.cpS.length && prev < this.cpS[next] && p.s >= this.cpS[next]) {
      this.checkpoint = next;
      events.push({ type: 'checkpoint', index: next, time: crossTime(this.cpS[next]) });
    }
    if (this.checkpoint === this.cpS.length - 1 && prev < this.finishS && p.s >= this.finishS) {
      this.time = crossTime(this.finishS);
      this.state = 'finished';
      this.result = { time: this.time, medal: medalFor(this.time, this.config.targetTimes) };
      events.push({ type: 'finish', ...this.result });
    }
    return events;
  }
}

/** Tecla con pulsación corta y larga: "tap" al pulsar, "hold" una vez si sigue pulsada `holdTime` s. */
export class HoldKey {
  private held = 0;
  private fired = true;

  update(dt: number, down: boolean, pressed: boolean, holdTime: number): 'tap' | 'hold' | null {
    if (pressed) {
      this.held = 0;
      this.fired = false;
      return 'tap';
    }
    if (!down) {
      this.held = 0;
      this.fired = true; // hasta la próxima pulsación no hay "hold"
      return null;
    }
    this.held += dt;
    if (!this.fired && this.held >= holdTime - 1e-9) {
      this.fired = true;
      return 'hold';
    }
    return null;
  }
}
