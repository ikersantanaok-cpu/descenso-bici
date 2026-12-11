import { describe, expect, it } from 'vitest';
import flow from '../trails/flow.json';
import { GhostRecorder, poseFromBike, type Ghost } from '../game/Ghost';
import { RECORDS_FORMAT, RecordStore, trailHash, type KeyValueStore } from './Storage';

/** localStorage simulado. `quota`: caracteres máximos por valor; `blocked`: todo falla. */
class FakeStorage implements KeyValueStore {
  readonly map = new Map<string, string>();
  quota = Infinity;
  blocked = false;
  getItem(k: string): string | null {
    if (this.blocked) throw new Error('SecurityError');
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.blocked) throw Object.assign(new Error('blocked'), { name: 'SecurityError' });
    if (v.length > this.quota) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    if (this.blocked) throw new Error('SecurityError');
    this.map.delete(k);
  }
}

/** Fantasma de una run recta de `seconds` s. */
function ghostOf(seconds: number): Ghost {
  const rec = new GhostRecorder();
  const at = (t: number) => poseFromBike({ x: 0, y: -t, z: 12 * t }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 });
  rec.start(at(0));
  for (let t = 1 / 60; t < seconds; t += 1 / 60) rec.push(t, at(t));
  return rec.finish(seconds, at(seconds))!;
}

const HASH = trailHash(flow);
const run = (time: number, score = 0, ghost: Ghost | null = ghostOf(time)) => ({
  time,
  splits: [time / 3, (2 * time) / 3],
  score,
  ghost,
});

describe('récords: guardar y cargar', () => {
  it('sin nada guardado no hay récords ni aviso', () => {
    const store = new RecordStore(new FakeStorage(), 'Flow', HASH);
    expect(store.load()).toBeNull();
    expect(store.records.bestTime).toBeNull();
    expect(store.records.ghost).toBeNull();
  });

  it('la primera run es récord; se guarda con su fantasma y se vuelve a leer', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    const r = store.submit(run(80, 300));
    expect(r).toMatchObject({ newBestTime: true, newBestScore: true, prevBestTime: null, prevBestScore: null, warning: null });

    const again = new RecordStore(kv, 'Flow', HASH);
    expect(again.load()).toBeNull();
    expect(again.records.bestTime).toBe(80);
    expect(again.records.bestScore).toBe(300);
    expect(again.records.splits[0]).toBeCloseTo(80 / 3, 3);
    expect(again.records.ghost!.count).toBe(store.records.ghost!.count);
    expect(again.records.ghost!.frameAt(40).z).toBeCloseTo(480, 1);
  });

  it('nuevo récord de tiempo: solo si es mejor; el fantasma guardado es el del mejor tiempo', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    store.submit(run(80));
    const slower = store.submit(run(85));
    expect(slower.newBestTime).toBe(false);
    expect(slower.prevBestTime).toBe(80);
    expect(store.records.bestTime).toBe(80);
    expect(store.records.ghost!.duration).toBeCloseTo(80);
    const faster = store.submit(run(78.5));
    expect(faster).toMatchObject({ newBestTime: true, prevBestTime: 80 });
    const reread = new RecordStore(kv, 'Flow', HASH);
    reread.load();
    expect(reread.records.bestTime).toBe(78.5);
    expect(reread.records.ghost!.duration).toBeCloseTo(78.5);
  });

  it('la mejor puntuación va aparte: una run lenta con más puntos guarda los puntos y no toca el tiempo', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    store.submit(run(80, 200));
    const g = store.records.ghost;
    const r = store.submit(run(95, 650));
    expect(r).toMatchObject({ newBestTime: false, newBestScore: true, prevBestScore: 200 });
    expect(store.records.bestTime).toBe(80);
    expect(store.records.ghost).toBe(g);
    const reread = new RecordStore(kv, 'Flow', HASH);
    reread.load();
    expect(reread.records.bestScore).toBe(650);
    expect(reread.records.bestTime).toBe(80);
    // 0 puntos nunca es récord de puntos.
    const zero = new RecordStore(new FakeStorage(), 'Flow', HASH);
    expect(zero.submit(run(90, 0)).newBestScore).toBe(false);
  });

  it('si la pista cambia (otro hash), el récord y el fantasma se descartan con aviso', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    store.submit(run(80, 100));
    const changed = { ...flow, finish: 0.95 };
    const other = new RecordStore(kv, 'Flow', trailHash(changed));
    expect(other.load()).toMatch(/ha cambiado/);
    expect(other.records.bestTime).toBeNull();
    expect(other.records.ghost).toBeNull();
    expect(kv.map.size).toBe(0);
  });

  it('otro formato o datos dañados se descartan con aviso, sin romper', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    kv.setItem(store.key, JSON.stringify({ format: RECORDS_FORMAT + 1, trailHash: HASH, bestTime: 50 }));
    expect(store.load()).toMatch(/otra versión/);
    expect(store.records.bestTime).toBeNull();
    kv.setItem(store.key, '{esto no es JSON');
    expect(store.load()).toMatch(/dañados/);
    kv.setItem(store.key, JSON.stringify({ format: RECORDS_FORMAT, trailHash: HASH, bestTime: 50, splits: [], bestScore: null, ghost: { v: 1, n: 3, dt: 0.05, duration: 0.1, tp: [], anchors: [], data: 'AAAA' } }));
    expect(store.load()).toMatch(/dañados/);
    expect(store.records.bestTime).toBeNull();
  });

  it('reiniciar la run no borra lo guardado; el borrado de depuración sí', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    store.submit(run(80));
    // Una run nueva que no se termina no toca los récords.
    const rec = new GhostRecorder();
    rec.start(poseFromBike({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }));
    rec.start(poseFromBike({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }));
    expect(store.records.bestTime).toBe(80);
    expect(kv.map.size).toBe(1);
    expect(store.clear()).toBeNull();
    expect(store.records.bestTime).toBeNull();
    expect(kv.map.size).toBe(0);
  });

  it('cada trail tiene sus récords', () => {
    const kv = new FakeStorage();
    const a = new RecordStore(kv, 'Flow', HASH);
    a.submit(run(80));
    const b = new RecordStore(kv, 'Jumps', 'abcd1234');
    expect(b.load()).toBeNull();
    expect(b.records.bestTime).toBeNull();
  });
});

describe('récords: errores de localStorage', () => {
  it('bloqueado: avisa, el récord dura la sesión y el juego sigue', () => {
    const store = new RecordStore(null, 'Flow', HASH);
    expect(store.load()).toMatch(/bloqueado/);
    const r = store.submit(run(80));
    expect(r.newBestTime).toBe(true);
    expect(r.warning).toMatch(/solo dura esta sesión/);
    expect(store.records.bestTime).toBe(80);
    expect(store.records.ghost).not.toBeNull();
    expect(store.submit(run(79)).newBestTime).toBe(true);
  });

  it('bloqueado al escribir (lanza al guardar): aviso, sin excepción', () => {
    const kv = new FakeStorage();
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    kv.blocked = true;
    const r = store.submit(run(80));
    expect(r.warning).toMatch(/bloqueado/);
    expect(store.records.bestTime).toBe(80);
    expect(() => store.clear()).not.toThrow();
    expect(new RecordStore(kv, 'Flow', HASH).load()).toMatch(/bloqueado/);
  });

  it('lleno: guarda el récord sin fantasma (y lo avisa); si ni así cabe, dura la sesión', () => {
    const kv = new FakeStorage();
    kv.quota = 400;
    const store = new RecordStore(kv, 'Flow', HASH);
    store.load();
    const r = store.submit(run(80, 120));
    expect(r.warning).toMatch(/sin fantasma/);
    expect(store.records.ghost).not.toBeNull(); // en esta sesión sí se compite contra él
    const reread = new RecordStore(kv, 'Flow', HASH);
    reread.load();
    expect(reread.records.bestTime).toBe(80);
    expect(reread.records.ghost).toBeNull();

    kv.quota = 10;
    const r2 = store.submit(run(70));
    expect(r2.warning).toMatch(/solo dura esta sesión/);
    expect(store.records.bestTime).toBe(70);
  });
});

describe('hash de la pista', () => {
  it('es estable y cambia con cualquier cambio del JSON', () => {
    expect(trailHash(flow)).toBe(trailHash(JSON.parse(JSON.stringify(flow))));
    expect(trailHash(flow)).not.toBe(trailHash({ ...flow, name: 'Flow2' }));
    expect(trailHash(flow)).toMatch(/^[0-9a-f]{8}$/);
  });
});
