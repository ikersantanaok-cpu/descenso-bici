import { describe, expect, it } from 'vitest';
import flow from '../trails/flow.json';
import { buildTrail, type TrailDef } from '../world/TrailBuilder';
import { buildTrailGround } from '../world/TrailGround';
import { Bike, NO_INPUT } from './Bike';
import { raceParams } from './params';
import { formatTime, HoldKey, medalFor, Race, type RaceEvent, type RaceTrack } from './Race';

/** Camino recto de 100 m hacia +Z por x = 0. */
const straight: RaceTrack = {
  length: 100,
  project: (x, z, maxDist) => (Math.abs(x) > maxDist ? null : { s: Math.max(0, Math.min(100, z)), dist: Math.abs(x) }),
  pose: (s) => ({ x: 0, z: s, yaw: 0 }),
};

const TARGETS = { gold: 10, silver: 12, bronze: 15 };
const newRace = () =>
  new Race(straight, { checkpoints: [0.3, 0.6], finish: 0.9, maxDistance: 8, targetTimes: TARGETS, startS: 2 });

/** Avanza la carrera a `v` m/s por el eje durante `seconds`, desde z. Devuelve los eventos y la z final. */
function ride(race: Race, z: number, v: number, seconds: number, x = 0): { events: RaceEvent[]; z: number } {
  const events: RaceEvent[] = [];
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    z += v * dt;
    events.push(...race.step(dt, x, z));
  }
  return { events, z };
}

describe('carrera: cronómetro y checkpoints', () => {
  it('parada en la salida no cuenta tiempo; arranca al salir', () => {
    const race = newRace();
    ride(race, 2, 0, 3);
    expect(race.state).toBe('ready');
    expect(race.time).toBe(0);
    race.go();
    ride(race, 2, 5, 1);
    expect(race.state).toBe('running');
    expect(race.time).toBeCloseTo(1, 6);
  });

  it('cuenta los checkpoints por progreso, en orden, con el tiempo interpolado dentro del paso', () => {
    const race = newRace();
    race.go();
    const { events } = ride(race, 0, 10, 4); // 10 m/s desde s = 0: cp en 30 m (3 s) y 60 m (6 s)
    const cps = events.filter((e) => e.type === 'checkpoint');
    expect(cps.length).toBe(1);
    expect(cps[0]).toMatchObject({ index: 0 });
    expect((cps[0] as { time: number }).time).toBeCloseTo(3, 6);
    expect(race.checkpoint).toBe(0);
  });

  it('la meta para el cronómetro en el instante de cruzarla y da la medalla', () => {
    const race = newRace();
    race.go();
    const { events } = ride(race, 0, 10, 12);
    const fin = events.find((e) => e.type === 'finish');
    expect(fin).toBeDefined();
    expect(race.state).toBe('finished');
    expect(race.time).toBeCloseTo(9, 6); // 90 m a 10 m/s
    expect(race.result).toEqual({ time: race.time, medal: 'oro' });
    // Después de la meta no pasa nada más: ni tiempo ni fuera de límites.
    expect(ride(race, 95, 10, 1, 50).events).toEqual([]);
    expect(race.time).toBeCloseTo(9, 6);
  });

  it('sin pasar por los checkpoints no hay meta (atajo o salto de proyección)', () => {
    const race = newRace();
    race.go();
    race.respawnedAt(85); // como si apareciera cerca de la meta sin pasar por los checkpoints
    ride(race, 85, 10, 1);
    expect(race.state).toBe('running');
    // Un salto de más de 15 m en un paso tampoco cuenta el checkpoint que hay en medio.
    const r2 = newRace();
    r2.go();
    expect(r2.step(1 / 60, 0, 40)).toEqual([]);
    expect(r2.checkpoint).toBe(-1);
  });

  it('medallas según targetTimes y formato del tiempo', () => {
    expect(medalFor(9.99, TARGETS)).toBe('oro');
    expect(medalFor(10, TARGETS)).toBe('oro');
    expect(medalFor(11, TARGETS)).toBe('plata');
    expect(medalFor(15, TARGETS)).toBe('bronce');
    expect(medalFor(15.01, TARGETS)).toBeNull();
    expect(medalFor(5, undefined)).toBeNull();
    expect(formatTime(83.456)).toBe('1:23.45');
    expect(formatTime(9.999)).toBe('0:09.99');
    expect(formatTime(0)).toBe('0:00.00');
  });
});

describe('carrera: fuera de límites y reaparición', () => {
  it('más lejos que maxDistance del eje es fuera de límites, con el cronómetro corriendo', () => {
    const race = newRace();
    race.go();
    expect(ride(race, 0, 10, 0.5, 7.9).events).toEqual([]);
    const { events } = ride(race, 5, 10, 0.5, 8.1);
    expect(events.length).toBe(30);
    expect(events.every((e) => e.type === 'outOfBounds')).toBe(true);
    expect(race.time).toBeCloseTo(1, 6);
  });

  it('reaparece en el último checkpoint pasado (o en la salida), orientada con el camino', () => {
    const race = newRace();
    expect(race.respawnPoint()).toEqual({ x: 0, z: 2, yaw: 0, s: 2 });
    race.go();
    ride(race, 0, 10, 4);
    const p = race.respawnPoint();
    expect(p.s).toBeCloseTo(30, 6);
    expect(p.yaw).toBe(0);
    // Reaparecer no vuelve a contar el checkpoint, y el siguiente se cuenta al pasarlo.
    race.respawnedAt(p.s);
    const { events } = ride(race, p.s, 10, 3.5);
    expect(events.filter((e) => e.type === 'checkpoint')).toMatchObject([{ index: 1 }]);
    expect(race.time).toBeCloseTo(7.5, 6);
  });

  it('restart vuelve a la salida: parada, sin checkpoints y cronómetro a 0', () => {
    const race = newRace();
    race.go();
    ride(race, 0, 10, 12);
    race.restart();
    expect(race.state).toBe('ready');
    expect([race.time, race.checkpoint, race.result]).toEqual([0, -1, null]);
    expect(race.respawnPoint().s).toBe(2);
  });

  it('modo práctica: sin cronómetro ni meta, pero sí fuera de límites', () => {
    const race = newRace();
    race.practice();
    const { events } = ride(race, 0, 10, 12);
    expect(race.time).toBe(0);
    expect(race.state).toBe('free');
    expect(events).toEqual([]);
    expect(ride(race, 50, 1, 0.1, 9).events[0]).toEqual({ type: 'outOfBounds' });
  });
});

describe('tecla R: pulsar y mantener', () => {
  it('pulsar da "tap" al momento; mantener resetHoldTime da "hold" una sola vez', () => {
    const k = new HoldKey();
    const dt = 1 / 60;
    expect(k.update(dt, true, true, 0.5)).toBe('tap');
    const out: (string | null)[] = [];
    for (let i = 0; i < 60; i++) out.push(k.update(dt, true, false, 0.5));
    expect(out.filter((o) => o === 'hold').length).toBe(1);
    expect(out.indexOf("hold")).toBe(29); // a los 0,5 s de mantenerla (30 pasos tras la pulsación)
    // Soltar antes de tiempo no da "hold".
    expect(k.update(dt, false, false, 0.5)).toBeNull();
    expect(k.update(dt, true, true, 0.5)).toBe('tap');
    for (let i = 0; i < 10; i++) expect(k.update(dt, true, false, 0.5)).toBeNull();
    expect(k.update(dt, false, false, 0.5)).toBeNull();
    for (let i = 0; i < 60; i++) expect(k.update(dt, true, false, 0.5)).toBeNull(); // sin nueva pulsación
  });
});

describe('carrera en el Flow: salida y reaparición rodando', () => {
  const def = flow as TrailDef;
  const trail = buildTrail(def);
  const ground = buildTrailGround(trail);

  it('desde la línea de salida, con startSpeed y sin tocar nada, llega a 30 km/h en menos de 3 s (drop-in)', () => {
    const bike = new Bike(ground);
    const p = trail.pose(3);
    bike.reset(p.x, p.z, p.yaw, raceParams.startSpeed);
    let t = 0;
    while (bike.speed < 30 / 3.6 && t < 10) {
      bike.step(1 / 60, NO_INPUT);
      t += 1 / 60;
    }
    expect(t).toBeLessThan(3);
    expect(bike.crashed).toBeNull();
  });

  it('al reaparecer en cada checkpoint sale ya rodando a respawnSpeed y sigue el camino sin caerse', () => {
    const race = new Race(trail, {
      checkpoints: def.checkpoints!,
      finish: def.finish!,
      maxDistance: def.outOfBounds!.maxDistance,
      targetTimes: def.targetTimes,
      startS: 3,
    });
    race.go();
    for (let cp = -1; cp < def.checkpoints!.length; cp++) {
      race.checkpoint = cp;
      const r = race.respawnPoint();
      race.respawnedAt(r.s);
      const bike = new Bike(ground);
      bike.reset(r.x, r.z, r.yaw, raceParams.respawnSpeed);
      expect(bike.speed).toBe(raceParams.respawnSpeed);
      // Orientada con el camino: el rumbo es el del eje en ese punto.
      expect(Math.abs(bike.yaw - trail.pose(r.s).yaw)).toBeLessThan(1e-9);
      for (let i = 0; i < 60 * 3; i++) {
        bike.step(1 / 60, NO_INPUT);
        const ev = race.step(1 / 60, bike.x, bike.z);
        expect(ev.some((e) => e.type === 'outOfBounds')).toBe(false);
      }
      expect(bike.crashed).toBeNull();
      expect(race.s - r.s).toBeGreaterThan(20); // avanza por el camino, no se queda parada
    }
  });

  it('una bajada sin frenar llega a meta con los dos checkpoints y medalla', () => {
    // La bici del validador: gira hacia el eje y no salta. Aquí basta con mantenerla en el eje.
    const race = new Race(trail, {
      checkpoints: def.checkpoints!,
      finish: def.finish!,
      maxDistance: def.outOfBounds!.maxDistance,
      targetTimes: def.targetTimes,
      startS: 3,
    });
    race.go();
    const seen: string[] = [];
    // Se recorre el eje a 11 m/s: la lógica de carrera no depende de la física.
    for (let s = 3; race.state === 'running' && s < trail.length; s += 11 / 60) {
      const p = trail.pose(s);
      for (const e of race.step(1 / 60, p.x, p.z)) seen.push(e.type);
    }
    expect(seen).toEqual(['checkpoint', 'checkpoint', 'finish']);
    expect(race.time).toBeCloseTo((trail.tToS(def.finish!) - 3) / 11, 1);
  });
});
