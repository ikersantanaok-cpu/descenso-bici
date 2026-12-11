/**
 * Récords por trail en localStorage: mejor tiempo (con sus tiempos de checkpoint y su fantasma) y
 * mejor puntuación de trucos (solo el número). Lógica pura: el almacenamiento se pasa desde fuera,
 * así se prueba con uno simulado.
 *
 * Cada trail guarda un hash de su JSON. Si la pista cambia, sus récords y su fantasma ya no valen:
 * se descartan y se avisa. Si localStorage está bloqueado o lleno, el juego sigue: los récords
 * duran la sesión (en memoria) y se avisa.
 */
import { deserializeGhost, serializeGhost, type Ghost, type SerializedGhost } from '../game/Ghost';

/** Lo que se usa de localStorage. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Versión del formato guardado: si cambia, lo guardado con otra versión se descarta. */
export const RECORDS_FORMAT = 1;
const KEY_PREFIX = 'descenso.records.';

export interface TrailRecords {
  /** Mejor tiempo (s), o null si aún no hay. */
  bestTime: number | null;
  /** Tiempos de paso por cada checkpoint en la run del mejor tiempo. */
  splits: number[];
  /** Fantasma de la run del mejor tiempo. */
  ghost: Ghost | null;
  /** Mejor puntuación de trucos en una run terminada, o null. */
  bestScore: number | null;
}

interface StoredRecords {
  format: number;
  trailHash: string;
  bestTime: number | null;
  splits: number[];
  ghost: SerializedGhost | null;
  bestScore: number | null;
}

/** Una run terminada. */
export interface FinishedRun {
  time: number;
  splits: number[];
  score: number;
  ghost: Ghost | null;
}

export interface SubmitResult {
  newBestTime: boolean;
  newBestScore: boolean;
  /** Récords de antes de esta run. */
  prevBestTime: number | null;
  prevBestScore: number | null;
  /** Aviso si no se pudo guardar del todo (lleno o bloqueado), o null. */
  warning: string | null;
}

const emptyRecords = (): TrailRecords => ({ bestTime: null, splits: [], ghost: null, bestScore: null });

/** Hash corto (FNV-1a de 32 bits, en hexadecimal) de cualquier valor JSON: cambia si cambia la pista. */
export function trailHash(def: unknown): string {
  const text = JSON.stringify(def);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** localStorage, o null si el navegador lo bloquea (modo privado estricto, cookies desactivadas). */
export function browserStorage(): KeyValueStore | null {
  try {
    const s = window.localStorage;
    s.getItem('descenso.test');
    return s;
  } catch {
    return null;
  }
}

function isQuotaError(e: unknown): boolean {
  const err = e as { name?: string; code?: number } | null;
  return (
    !!err &&
    (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014)
  );
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export class RecordStore {
  /** Récords en memoria (lo guardado, más lo de esta sesión si no se pudo guardar). */
  records: TrailRecords = emptyRecords();
  readonly key: string;

  constructor(
    private readonly kv: KeyValueStore | null,
    readonly trailId: string,
    readonly hash: string,
  ) {
    this.key = KEY_PREFIX + trailId;
  }

  /** Lee los récords del trail. Devuelve un aviso para el jugador, o null si todo va bien. */
  load(): string | null {
    this.records = emptyRecords();
    if (!this.kv) return 'No se pueden guardar récords (almacenamiento bloqueado): solo duran esta sesión';
    let text: string | null;
    try {
      text = this.kv.getItem(this.key);
    } catch {
      return 'No se pueden leer los récords (almacenamiento bloqueado)';
    }
    if (text === null) return null;
    let stored: StoredRecords;
    try {
      stored = JSON.parse(text) as StoredRecords;
    } catch {
      this.discard();
      return `Los récords de ${this.trailId} estaban dañados: se descartan`;
    }
    if (!stored || stored.format !== RECORDS_FORMAT || stored.trailHash !== this.hash) {
      this.discard();
      return stored?.format === RECORDS_FORMAT
        ? `La pista ${this.trailId} ha cambiado: se descartan su récord y su fantasma`
        : `Récords de ${this.trailId} de otra versión del juego: se descartan`;
    }
    try {
      const ghost = stored.ghost ? deserializeGhost(stored.ghost) : null;
      this.records = {
        bestTime: isNum(stored.bestTime) ? stored.bestTime : null,
        splits: Array.isArray(stored.splits) ? stored.splits.filter(isNum) : [],
        ghost,
        bestScore: isNum(stored.bestScore) ? stored.bestScore : null,
      };
    } catch {
      this.records = emptyRecords();
      this.discard();
      return `Los récords de ${this.trailId} estaban dañados: se descartan`;
    }
    return null;
  }

  /**
   * Una run terminada: si es el mejor tiempo se guarda con su fantasma; si es la mejor puntuación
   * (más de 0), se guarda el número. El resto no se toca.
   */
  submit(run: FinishedRun): SubmitResult {
    const prev = this.records;
    const newBestTime = prev.bestTime === null || run.time < prev.bestTime;
    const newBestScore = run.score > 0 && (prev.bestScore === null || run.score > prev.bestScore);
    const result: SubmitResult = {
      newBestTime,
      newBestScore,
      prevBestTime: prev.bestTime,
      prevBestScore: prev.bestScore,
      warning: null,
    };
    if (!newBestTime && !newBestScore) return result;
    this.records = {
      bestTime: newBestTime ? run.time : prev.bestTime,
      splits: newBestTime ? [...run.splits] : prev.splits,
      ghost: newBestTime ? run.ghost : prev.ghost,
      bestScore: newBestScore ? run.score : prev.bestScore,
    };
    result.warning = this.save();
    return result;
  }

  /** Borra los récords y el fantasma de este trail (depuración, F1). */
  clear(): string | null {
    this.records = emptyRecords();
    return this.discard();
  }

  /** Escribe los récords en memoria. Devuelve un aviso si no se pudo del todo. */
  private save(): string | null {
    if (!this.kv) return 'Almacenamiento bloqueado: el récord solo dura esta sesión';
    const r = this.records;
    const stored = (withGhost: boolean): string =>
      JSON.stringify({
        format: RECORDS_FORMAT,
        trailHash: this.hash,
        bestTime: r.bestTime,
        splits: r.splits.map((s) => Math.round(s * 1000) / 1000),
        ghost: withGhost && r.ghost ? serializeGhost(r.ghost) : null,
        bestScore: r.bestScore,
      } satisfies StoredRecords);
    try {
      this.kv.setItem(this.key, stored(true));
      return null;
    } catch (e) {
      if (!isQuotaError(e)) return 'Almacenamiento bloqueado: el récord solo dura esta sesión';
    }
    // Lleno: se intenta sin el fantasma, que es lo que ocupa.
    try {
      this.kv.setItem(this.key, stored(false));
      return 'Almacenamiento lleno: el récord se guarda sin fantasma';
    } catch {
      return 'Almacenamiento lleno: el récord solo dura esta sesión';
    }
  }

  private discard(): string | null {
    try {
      this.kv?.removeItem(this.key);
      return null;
    } catch {
      return 'No se pudieron borrar los récords guardados (almacenamiento bloqueado)';
    }
  }
}
