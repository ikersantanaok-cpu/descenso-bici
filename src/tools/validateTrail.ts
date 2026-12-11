import { Bike, NO_INPUT, wrapAngle } from '../game/Bike';
import { params as defaultParams, type BikeParams } from '../game/params';
import { LIP_TAKEOFF_TOLERANCE } from '../world/Jumps';
import { buildTrail, type BermDef, type PlacedObstacle, type Trail, type TrailDef } from '../world/TrailBuilder';
import { buildTrailGround, type GridGround } from '../world/TrailGround';

/**
 * Validador de geometría de un trail. Claude Code no ve el 3D, así que estas comprobaciones
 * hacen de ojos: continuidad, ancho, pendientes, rollers, saltos simulados con la Bike real,
 * bermas a su velocidad de diseño y un recorrido completo de principio a fin.
 */
export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface TrailReport {
  name: string;
  checks: Check[];
  ok: boolean;
}

export const LIMITS = {
  /** m de salto máximo entre puntos vecinos a 0,25 m. */
  maxStep: 0.3,
  minWidth: 1.8,
  /** Pendiente máxima de la spline (sin obstáculos). */
  maxGrade: 0.3,
  /** Pendiente máxima del perfil con obstáculos (labios y aterrizajes), en grados. */
  maxProfileAngle: 45,
  /** Pendiente media máxima bajo los rollers. */
  rollerMaxGrade: 0.05,
  rollerLength: [14, 18] as [number, number],
};

const DT = 1 / 60;
const fmt = (v: number, d = 1) => v.toFixed(d).replace('.', ',');

/** Rumbo al punto del eje `ahead` m más adelante: entrada de dirección para seguir el camino. */
function follow(trail: Trail, bike: Bike, ahead: number): { steer: number; s: number; d: number } | null {
  const p = trail.project(bike.x, bike.z, 20);
  if (!p) return null;
  const target = trail.pose(Math.min(trail.length, p.s + ahead));
  const want = Math.atan2(target.x - bike.x, target.z - bike.z);
  const err = wrapAngle(want - bike.yaw);
  // D (steer +1) baja el rumbo: para subirlo hace falta steer negativo.
  return { steer: Math.max(-1, Math.min(1, -err * 4)), s: p.s, d: p.d };
}

/** Velocidad de diseño de una berma: la de un peralte ideal en su curva más cerrada, v² = g·R·tan θ. */
export function bermDesignSpeed(trail: Trail, o: PlacedObstacle, p: BikeParams = defaultParams): { v: number; radius: number } {
  const def = o.def as BermDef;
  let maxK = 1e-6;
  const a = o.s0 + 0.2 * def.length;
  const b = o.s1 - 0.2 * def.length;
  for (let s = a; s <= b; s += trail.step) maxK = Math.max(maxK, Math.abs(trail.sample(trail.curv, s)));
  const radius = 1 / maxK;
  const g = p.gravity * p.gravityScale;
  return { v: Math.sqrt(g * radius * Math.tan((def.angle * Math.PI) / 180)), radius };
}

function checkContinuity(ground: GridGround): Check {
  const T = ground.o.tileSize;
  const step = ground.o.fineCell;
  let worst = 0;
  let where = '';
  for (const key of ground.tiles.keys()) {
    const tx = Math.floor(key / 65536) - 32768;
    const tz = (key % 65536) - 32768;
    // La tesela y 1 m alrededor, para cubrir también la frontera con la rejilla gruesa.
    for (let x = tx * T - 1; x < (tx + 1) * T + 1; x += step) {
      for (let z = tz * T - 1; z < (tz + 1) * T + 1; z += step) {
        const h = ground.height(x, z);
        const dx = Math.abs(ground.height(x + step, z) - h);
        const dz = Math.abs(ground.height(x, z + step) - h);
        const m = Math.max(dx, dz);
        if (m > worst) {
          worst = m;
          where = `(${fmt(x)}, ${fmt(z)})`;
        }
      }
    }
  }
  return {
    name: 'altura continua',
    ok: worst <= LIMITS.maxStep,
    detail: `salto máximo entre vecinos a ${fmt(step, 2)} m: ${fmt(worst, 3)} m en ${where} (límite ${fmt(LIMITS.maxStep)} m)`,
  };
}

function checkWidth(trail: Trail): Check {
  let min = Infinity;
  for (let i = 0; i < trail.count; i++) min = Math.min(min, trail.width[i]);
  return { name: 'ancho mínimo', ok: min >= LIMITS.minWidth, detail: `${fmt(min, 2)} m (mínimo ${fmt(LIMITS.minWidth)} m)` };
}

function checkSlopes(trail: Trail): Check {
  let grade = 0;
  let gradeAt = 0;
  let angle = 0;
  let angleAt = 0;
  for (let i = 4; i < trail.count - 4; i++) {
    const g = Math.abs(trail.baseY[i + 4] - trail.baseY[i - 4]) / (8 * trail.step);
    if (g > grade) {
      grade = g;
      gradeAt = i;
    }
    const a = (Math.atan(Math.abs(trail.h[i + 1] - trail.h[i - 1]) / (2 * trail.step)) * 180) / Math.PI;
    if (a > angle) {
      angle = a;
      angleAt = i;
    }
  }
  const ok = grade <= LIMITS.maxGrade && angle <= LIMITS.maxProfileAngle;
  return {
    name: 'pendiente máxima',
    ok,
    detail:
      `trail ${fmt(grade * 100)} % en t ${fmt(trail.sToT(gradeAt * trail.step), 3)} (máx. ${LIMITS.maxGrade * 100} %), ` +
      `con obstáculos ${fmt(angle)}° en t ${fmt(trail.sToT(angleAt * trail.step), 3)} (máx. ${LIMITS.maxProfileAngle}°)`,
  };
}

function checkRoller(trail: Trail, o: PlacedObstacle): Check {
  const def = o.def;
  if (def.type !== 'roller') throw new Error('no es un roller');
  const L = def.length ?? 16;
  const grade = Math.abs(trail.sample(trail.baseY, o.s1) - trail.sample(trail.baseY, o.s0)) / (o.s1 - o.s0);
  const ok = grade <= LIMITS.rollerMaxGrade && L >= LIMITS.rollerLength[0] && L <= LIMITS.rollerLength[1];
  return {
    name: `rollers en t ${fmt(def.t, 3)}`,
    ok,
    detail: `${def.count ?? 1} × ${fmt(L)} m (de ${LIMITS.rollerLength[0]} a ${LIMITS.rollerLength[1]} m), pendiente media ${fmt(grade * 100)} % (máx. ${LIMITS.rollerMaxGrade * 100} %)`,
  };
}

/** Salta el table a su designSpeed sobre el suelo real, en 8 fases del paso, con y sin Espacio. */
function checkTable(trail: Trail, ground: GridGround, o: PlacedObstacle, p: BikeParams): Check {
  const info = o.table!;
  const def = o.def;
  if (def.type !== 'table') throw new Error('no es un table');
  const results: string[] = [];
  let ok = info.reachesTarget;
  for (const jump of [false, true]) {
    let lo = Infinity;
    let hi = -Infinity;
    let crashes = 0;
    let dirty = 0;
    let offLip = 0;
    for (let k = 0; k < 8; k++) {
      const bike = new Bike(ground, p);
      const start = trail.pose(info.lipStart + 0.5 + k * 0.025);
      bike.reset(start.x, start.z, start.yaw, def.designSpeed);
      let air = false;
      let pressed = false;
      let landed: number | null = null;
      for (let i = 0; i < 8 / DT; i++) {
        bike.step(DT, { ...NO_INPUT, jump: jump && air && !pressed });
        if (air) pressed = true;
        if (!air && !bike.grounded) {
          air = true;
          const t = trail.project(bike.lastTakeoff!.x, bike.lastTakeoff!.z, 10);
          if (!t || Math.abs(t.s - info.lipEnd) > LIP_TAKEOFF_TOLERANCE) offLip++;
        } else if (air && bike.grounded) {
          landed = trail.project(bike.x, bike.z, 10)?.s ?? NaN;
          if (bike.crashed) crashes++;
          else if (bike.lastLanding?.zone === 'sucio') dirty++;
          break;
        }
      }
      if (landed === null || !Number.isFinite(landed)) {
        ok = false;
        lo = Math.min(lo, -1);
        continue;
      }
      lo = Math.min(lo, landed);
      hi = Math.max(hi, landed);
    }
    const inside = lo >= info.landingStart && hi <= info.landingEnd;
    ok = ok && inside && crashes === 0 && dirty === 0 && offLip === 0;
    results.push(
      `${jump ? 'con Espacio' : 'sin Espacio'} aterriza en ${fmt(lo)}–${fmt(hi)} m` +
        (crashes ? `, ${crashes} caídas` : '') +
        (dirty ? `, ${dirty} aterrizajes sucios` : '') +
        (offLip ? `, ${offLip} de 8 no despegan en el labio` : ''),
    );
  }
  return {
    name: `table en t ${fmt(def.t, 3)}`,
    ok,
    detail:
      `${fmt(def.designSpeed)} m/s, labio ${fmt(info.launchAngle)}° y ${fmt(info.lipHeight, 2)} m (fórmula ${fmt(info.formulaAngle)}°); ` +
      `zona de aterrizaje ${fmt(info.landingStart)}–${fmt(info.landingEnd)} m` +
      (info.landingLength > def.landingLength + 0.01 ? ` (alargada a ${fmt(info.landingLength)} m para el salto con Espacio)` : '') +
      `; ${results.join('; ')}` +
      (info.reachesTarget ? '' : '; ni con 40° llega al punto ideal'),
  };
}

/** Errores del último aterrizaje, para explicar un sucio. */
function dirtyAxes(bike: Bike): string {
  const l = bike.lastLanding!;
  return `cabeceo ${fmt(l.pitchError)}°, lateral ${fmt(l.rollError)}°, rumbo ${fmt(l.yawError)}°`;
}

/** Se entra en cada berma a estas fracciones de su velocidad de diseño, sin frenar. */
export const BERM_ENTRY_FACTORS = [0.8, 1, 1.5];
/**
 * En las bermas el jugador simulado no gira a fondo: como mucho este tanto de dirección. Así la
 * comprobación mide que el peralte sujete, no que la dirección sola dé para la curva.
 */
export const BERM_MAX_STEER = 0.5;
/** A la salida, la velocidad no puede quedar por debajo de esta fracción de la de rodar recto. */
export const BERM_KEEP_SPEED = 0.95;

export interface BermRun {
  vIn: number;
  vOut: number;
  /** Velocidad de la misma bici rodando recto el mismo recorrido con la misma bajada. */
  vRef: number;
  /** m que se sale por el exterior y por el interior (0 si no). */
  outer: number;
  inner: number;
  reason: string;
}

/** Recorre una berma como un jugador: sigue el eje con la dirección (como mucho maxSteer), sin frenar. */
export function rideBerm(trail: Trail, ground: GridGround, o: PlacedObstacle, v: number, p: BikeParams, maxSteer = 1): BermRun {
  const bike = new Bike(ground, p);
  const start = trail.pose(Math.max(1, o.s0 - 10));
  bike.reset(start.x, start.z, start.yaw, v);
  // Peralte + = lado derecho alto = exterior a la derecha, donde el lateral d es positivo.
  const outerSign = Math.sign(trail.sample(trail.bank, (o.s0 + o.s1) / 2)) || 1;
  const run: BermRun = { vIn: NaN, vOut: NaN, vRef: NaN, outer: 0, inner: 0, reason: '' };
  let hIn = 0;
  let dist = 0;
  for (let i = 0; i < 30 / DT; i++) {
    const f = follow(trail, bike, Math.max(3, bike.totalSpeed * 0.4));
    if (!f) {
      run.reason = 'se aleja del camino';
      break;
    }
    if (f.s >= o.s0 && Number.isNaN(run.vIn)) {
      run.vIn = bike.speed;
      hIn = bike.y;
    }
    if (f.s > o.s1) {
      run.vOut = bike.speed;
      break;
    }
    if (f.s >= o.s0 && bike.grounded) {
      const over = Math.abs(f.d) - trail.sample(trail.width, f.s) / 2;
      if (Math.sign(f.d) === outerSign) run.outer = Math.max(run.outer, over);
      else run.inner = Math.max(run.inner, over);
    }
    const landings = bike.landings;
    bike.step(DT, { ...NO_INPUT, steer: Math.max(-maxSteer, Math.min(maxSteer, f.steer)) });
    if (!Number.isNaN(run.vIn)) dist += bike.totalSpeed * DT;
    if (bike.crashed) {
      run.reason = 'se cae';
      break;
    }
    if (bike.landings !== landings && bike.lastLanding?.zone === 'sucio') {
      run.reason = `aterriza sucio (${dirtyAxes(bike)})`;
      break;
    }
  }
  if (!run.reason && Number.isNaN(run.vOut)) run.reason = 'no sale de la berma';
  if (run.reason) return run;

  // Referencia: rodar recto en una rampa con la misma bajada media y el mismo recorrido.
  const grade = (hIn - bike.y) / Math.max(1, dist);
  const ref = new Bike({ height: (_x, z) => -grade * z }, p);
  ref.reset(0, 0, 0, run.vIn);
  for (let d = 0; d < dist && ref.speed > 0.05; ) {
    ref.step(DT, NO_INPUT);
    d += ref.speed * DT;
  }
  run.vRef = ref.speed;
  return run;
}

/**
 * Bermas que sujetan: la Bike entra a 0,8, 1 y 1,5 veces la velocidad de diseño, sin frenar,
 * siguiendo el eje con la dirección al 50 % como mucho. Falla si se sale del ancho (sobre todo por el
 * exterior), si se cae o aterriza sucio, o si sale más lenta que rodando recto (frena como un derrape).
 * Con grip 0 (el peralte no cuenta) las bermas del trail de prueba se salen por el exterior a 1,5×.
 */
function checkBerm(trail: Trail, ground: GridGround, o: PlacedObstacle, p: BikeParams): Check {
  const def = o.def as BermDef;
  const { v, radius } = bermDesignSpeed(trail, o, p);
  const parts: string[] = [];
  let ok = true;
  for (const k of BERM_ENTRY_FACTORS) {
    const r = rideBerm(trail, ground, o, Math.max(3, k * v), p, BERM_MAX_STEER);
    if (r.reason) {
      ok = false;
      parts.push(`a ${fmt(k * v)} m/s ${r.reason}`);
      continue;
    }
    const keep = r.vOut / Math.max(0.1, r.vRef);
    let txt = `${fmt(r.vIn)}→${fmt(r.vOut)} m/s`;
    if (r.outer > 0) txt += `, se sale ${fmt(r.outer, 2)} m por el exterior`;
    if (r.inner > 0) txt += `, se sale ${fmt(r.inner, 2)} m por el interior`;
    if (keep < BERM_KEEP_SPEED) txt += ` (frena: ${fmt(keep * 100, 0)} % de rodar recto)`;
    if (r.outer > 0 || r.inner > 0 || keep < BERM_KEEP_SPEED) ok = false;
    parts.push(txt);
  }
  return {
    name: `berma en t ${fmt(def.t, 3)}`,
    ok,
    detail:
      `${def.angle}°, radio mínimo ${fmt(radius)} m, velocidad de diseño ${fmt(v)} m/s, grip ${fmt(p.grip, 2)}; ` +
      `entrando a ${BERM_ENTRY_FACTORS.map((k) => fmt(k, 1)).join(' / ')} × diseño con la dirección al ${BERM_MAX_STEER * 100} %: ${parts.join('; ')}`,
  };
}

/**
 * Recorrido completo: la Bike sigue el eje desde la salida hasta el final sin tocar nada más que
 * la dirección y el freno (frena antes de bermas y saltos hasta su velocidad de diseño).
 */
function checkFullRun(trail: Trail, ground: GridGround, p: BikeParams): Check {
  const limits: { s0: number; s1: number; v: number }[] = [];
  for (const o of trail.obstacles) {
    if (o.def.type === 'berm') limits.push({ s0: o.s0, s1: o.s1, v: bermDesignSpeed(trail, o, p).v });
    if (o.def.type === 'table') limits.push({ s0: o.s0, s1: o.s0 + 1, v: o.def.designSpeed });
  }
  const bike = new Bike(ground, p);
  const start = trail.pose(3);
  bike.reset(start.x, start.z, start.yaw);
  let time = 0;
  let worst = 0;
  let worstAt = 0;
  let maxSpeed = 0;
  let s = 3;
  let reason = '';
  while (time < 300) {
    const f = follow(trail, bike, Math.max(3, bike.totalSpeed * 0.4));
    if (!f) {
      reason = 'se aleja del camino';
      break;
    }
    s = f.s;
    if (s >= trail.length - 2) break;
    if (bike.grounded) {
      const over = Math.abs(f.d) - trail.sample(trail.width, s) / 2;
      if (over > worst) {
        worst = over;
        worstAt = s;
      }
    }
    // Velocidad objetivo: la más baja de los obstáculos de los próximos 25 m o el que estás pasando.
    let target = Infinity;
    for (const l of limits) if (s < l.s1 && s > l.s0 - 25) target = Math.min(target, l.v);
    const landings = bike.landings;
    bike.step(DT, { ...NO_INPUT, steer: f.steer, back: bike.speed > target + 0.2 });
    time += DT;
    maxSpeed = Math.max(maxSpeed, bike.totalSpeed);
    if (bike.crashed) {
      reason = `se cae en t ${fmt(trail.sToT(s), 3)} (${bike.crashed})`;
      break;
    }
    if (bike.landings !== landings && bike.lastLanding?.zone === 'sucio') {
      reason = `aterriza sucio en t ${fmt(trail.sToT(s), 3)} (${dirtyAxes(bike)})`;
      break;
    }
    if (bike.grounded && bike.speed < 0.05 && time > 5) {
      reason = `se para en t ${fmt(trail.sToT(s), 3)}`;
      break;
    }
  }
  if (!reason && time >= 300) reason = 'no llega al final en 5 min';
  const ok = !reason && worst <= 0;
  return {
    name: 'recorrido completo',
    ok,
    detail: reason
      ? reason
      : `llega al final en ${fmt(time)} s, máx. ${fmt(maxSpeed * 3.6, 0)} km/h` +
        (worst > 0 ? `, pero se sale ${fmt(worst, 2)} m del borde en t ${fmt(trail.sToT(worstAt), 3)}` : ', sin salirse del camino'),
  };
}

function checkCheckpoints(def: TrailDef): Check {
  const cps = def.checkpoints ?? [];
  const sorted = cps.every((t, i) => t > 0 && t < 1 && (i === 0 || t > cps[i - 1]));
  return {
    name: 'checkpoints',
    ok: sorted,
    detail: cps.length ? `${cps.length} en t ${cps.map((t) => fmt(t, 2)).join(', ')}${sorted ? ', en orden' : ': fuera de orden o fuera de (0, 1)'}` : 'ninguno',
  };
}

export function validateTrail(def: TrailDef, p: BikeParams = defaultParams): TrailReport {
  const trail = buildTrail(def, p);
  const ground = buildTrailGround(trail);
  const checks: Check[] = [checkContinuity(ground), checkWidth(trail), checkSlopes(trail)];
  for (const o of trail.obstacles) {
    if (o.def.type === 'roller') checks.push(checkRoller(trail, o));
    if (o.def.type === 'table') checks.push(checkTable(trail, ground, o, p));
    if (o.def.type === 'berm') checks.push(checkBerm(trail, ground, o, p));
  }
  checks.push(checkFullRun(trail, ground, p), checkCheckpoints(def));
  return { name: def.name, checks, ok: checks.every((c) => c.ok) };
}
