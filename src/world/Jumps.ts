import { Bike, NO_INPUT } from '../game/Bike';
import type { BikeParams } from '../game/params';

/**
 * Saltos definidos por velocidad y distancias: el generador calcula el ángulo y la altura del labio.
 * Todo es 1D, a lo largo de s (el salto tiene que ir en un tramo recto). Sin Three.js.
 *
 * Forma de un table, de la base a la salida:
 *   labio     arco cóncavo de radio v²/(1,5·g) que sube de la pendiente del trail al ángulo θ,
 *             y 0,6 m rectos a θ (la bici mide la pendiente en ±0,25 m: sin tramo recto saldría
 *             con menos ángulo del calculado)
 *   canto     arco convexo de 3 m de radio: aquí despega la bici por la regla de la cresta. Un canto
 *             más vivo la haría salir con más ángulo perdido y más variable según el paso de física;
 *             con 3 m pierde de 0,6 a 2,3°, y por debajo de ~5 m/s en el canto el table se rueda sin despegar.
 *   meseta    paralela al trail, hasta `gap` m desde el canto
 *   aterrizaje bajada de coseno en el 60 % de la zona de aterrizaje; luego, el trail
 *
 * θ sale primero del tiro parabólico (R = v²·sin2θ / g), resuelto contra el perfil real para tener
 * en cuenta la diferencia de altura. Después se afina simulando la Bike de verdad desde el pie del
 * labio a designSpeed, para que caiga en el punto ideal: al 40 % de la bajada. Sin pulsar Espacio.
 * Con Espacio vuelas más lejos: si no cabe, la zona de aterrizaje se alarga hasta cubrirlo.
 *
 * Un double es lo mismo sin meseta: entre el labio y el aterrizaje hay un foso (DOUBLE_PIT_DEPTH de
 * la altura). La trasera del labio baja y la cara del aterrizaje sube con un coseno de
 * DOUBLE_SLOPE_RUN m por metro de alto. Si te quedas corto caes en el foso y subes la cara rodando.
 */
export interface TableDef {
  type: 'table' | 'double';
  /** Dónde empieza el labio (0 a 1). */
  t: number;
  /** m/s al pie del labio, sin pulsar Espacio. */
  designSpeed: number;
  /** m desde el canto del labio hasta el principio del aterrizaje. */
  gap: number;
  /** m de zona de aterrizaje (como mínimo: se alarga si con Espacio no cabe). */
  landingLength: number;
}

export interface TableInfo {
  /** Grados del labio respecto a la horizontal. */
  launchAngle: number;
  /** Grados que daba solo la fórmula del tiro parabólico (antes de afinar con la bici). */
  formulaAngle: number;
  /** m de alto del canto sobre el trail. */
  lipHeight: number;
  /** m/s previstos en el canto. */
  lipSpeed: number;
  /** s (m) donde empieza el labio, su canto, el aterrizaje y el final de la zona de aterrizaje. */
  lipStart: number;
  lipEnd: number;
  landingStart: number;
  landingEnd: number;
  /** Largo final de la zona de aterrizaje (≥ landingLength). */
  landingLength: number;
  /** s donde aterriza la bici simulada a designSpeed, sin Espacio y con Espacio. */
  predictedLanding: number;
  predictedLandingJump: number;
  /** false si ni con el ángulo máximo llega al punto ideal. */
  reachesTarget: boolean;
}

const DEG = Math.PI / 180;
const LIP_G = 1.5; // el labio curva la trayectoria con 1,5 g a la velocidad de diseño
const KNUCKLE_R = 3;
const LIP_STRAIGHT = 0.6;
const RAMP_FRACTION = 0.6;
const TARGET_FRACTION = 0.4;
const JUMP_MARGIN = 2;
const MIN_ANGLE = 3 * DEG;
const MAX_ANGLE = 40 * DEG;
const SIM_DT = 1 / 60;
/** m de largo por cada m de alto de la trasera del labio y de la cara del aterrizaje de un double. */
export const DOUBLE_SLOPE_RUN = 2;
/**
 * Hondura del foso del double, en fracción de la altura de la meseta. No llega al trail: si te
 * quedas corto, la cara del aterrizaje es baja y se sube rodando (el Flow es amable).
 */
export const DOUBLE_PIT_DEPTH = 0.6;
/** m alrededor del canto en los que tiene que despegar la bici para que cuente como salto. */
export const LIP_TAKEOFF_TOLERANCE = 1.5;

interface Shape {
  /** Altura del suelo con el salto, desde el pie del labio, cada `ds`. */
  y: Float64Array;
  xLip: number;
  yLip: number;
  xLanding: number;
  lipHeight: number;
  lipSpeed: number;
}

/**
 * Dibuja el table sobre `base` (alturas desde el pie del labio cada `ds` m) para un ángulo θ.
 */
function shape(base: Float64Array, ds: number, def: TableDef, theta: number, landingLen: number, p: BikeParams): Shape {
  const g = p.gravity * p.gravityScale;
  const v0 = def.designSpeed;
  const baseAt = (x: number) => {
    const f = Math.min(base.length - 1.001, Math.max(0, x / ds));
    const i = Math.floor(f);
    return base[i] + (base[i + 1] - base[i]) * (f - i);
  };
  const slopeAt = (x: number) => (baseAt(x + ds) - baseAt(Math.max(0, x - ds))) / (x >= ds ? 2 * ds : ds);
  const a0 = Math.atan(slopeAt(0));
  const th = Math.max(theta, a0 + 1 * DEG);

  // Labio: círculo tangente a la base, sin φ = sin a0 + x / r.
  const r = (v0 * v0) / (LIP_G * g);
  const xArc = r * (Math.sin(th) - Math.sin(a0));
  const y0 = base[0];
  const yArc = y0 + r * (Math.cos(a0) - Math.cos(th));
  const xLip = xArc + LIP_STRAIGHT;
  const yLip = yArc + LIP_STRAIGHT * Math.tan(th);
  // Canto: arco convexo hasta la pendiente del trail.
  const aDeck = Math.atan(slopeAt(xLip));
  const xKnuckle = xLip + KNUCKLE_R * (Math.sin(th) - Math.sin(aDeck));
  const yKnuckle = yLip + KNUCKLE_R * (Math.cos(aDeck) - Math.cos(th));
  const deckOffset = yKnuckle - baseAt(xKnuckle);
  const xLanding = Math.max(xKnuckle, xLip + def.gap);
  const ramp = RAMP_FRACTION * landingLen;
  // Foso del double (0 = meseta, 1 = trail): baja tras el canto y sube antes del aterrizaje.
  const run = def.type === 'double' ? Math.max(1, DOUBLE_SLOPE_RUN * DOUBLE_PIT_DEPTH * deckOffset) : 0;
  const pit = (x: number) => {
    if (!run) return 0;
    const down = Math.min(1, (x - xKnuckle) / run);
    const up = Math.min(1, (xLanding - x) / run);
    const u = Math.max(0, Math.min(down, up));
    return DOUBLE_PIT_DEPTH * 0.5 * (1 - Math.cos(Math.PI * u));
  };

  const y = new Float64Array(base.length);
  for (let i = 0; i < base.length; i++) {
    const x = i * ds;
    if (x <= xArc) {
      const sinPhi = Math.sin(a0) + x / r;
      y[i] = y0 + r * (Math.cos(a0) - Math.sqrt(1 - sinPhi * sinPhi));
    } else if (x <= xLip) {
      y[i] = yArc + (x - xArc) * Math.tan(th);
    } else if (x <= xKnuckle) {
      const sinPhi = Math.sin(th) - (x - xLip) / KNUCKLE_R;
      y[i] = yLip + KNUCKLE_R * (Math.sqrt(1 - sinPhi * sinPhi) - Math.cos(th));
    } else if (x <= xLanding) {
      y[i] = base[i] + deckOffset * (1 - pit(x));
    } else if (x <= xLanding + ramp) {
      const u = (x - xLanding) / ramp;
      y[i] = base[i] + deckOffset * 0.5 * (1 + Math.cos(Math.PI * u));
    } else {
      y[i] = base[i];
    }
  }

  // Velocidad en el canto: se integra la subida del labio con gravedad, aire y rodadura.
  let v2 = v0 * v0;
  const n = Math.ceil(xLip / 0.05);
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) * xLip) / n;
    const sinPhi = Math.min(Math.sin(th), Math.sin(a0) + x / r);
    const cosPhi = Math.sqrt(1 - sinPhi * sinPhi);
    const v = Math.sqrt(Math.max(0, v2));
    const a = -g * sinPhi - p.airDrag * v * v - p.rollingResistance;
    v2 += 2 * a * (xLip / n / cosPhi);
  }

  return {
    y,
    xLip,
    yLip,
    xLanding,
    lipHeight: yLip - baseAt(xLip),
    lipSpeed: Math.sqrt(Math.max(0, v2)),
  };
}

/** x donde la parábola que sale del canto con (vx, vy) toca el suelo `y`. */
function landingX(sh: Shape, ds: number, vx: number, vy: number, g: number): number {
  const ground = (x: number) => {
    const f = Math.min(sh.y.length - 1.001, Math.max(0, x / ds));
    const i = Math.floor(f);
    return sh.y[i] + (sh.y[i + 1] - sh.y[i]) * (f - i);
  };
  const h = 1 / 240;
  let prevX = sh.xLip;
  let prevGap = 0;
  for (let t = h; t < 6; t += h) {
    const x = sh.xLip + vx * t;
    const gap = sh.yLip + vy * t - 0.5 * g * t * t - ground(x);
    if (gap <= 0 && t > 0.05) return prevX + (x - prevX) * (prevGap / Math.max(1e-9, prevGap - gap));
    prevX = x;
    prevGap = gap;
  }
  return prevX;
}

/**
 * Simula la Bike de verdad sobre el perfil `y` (cada `ds` m, x = 0 en el pie del labio), desde
 * el pie a `v0`. Con `jump`, pulsa Espacio justo al despegar (dentro del coyote time).
 * `startOffset` mueve la salida unos cm para probar otras fases del paso de física.
 * Devuelve dónde aterriza, o null si no llega a despegar.
 */
export function simulateJump(
  y: Float64Array,
  ds: number,
  v0: number,
  jump: boolean,
  p: BikeParams,
  startOffset = 0,
): { takeoff: number; landing: number; crashed: boolean } | null {
  const field = {
    height: (_x: number, z: number) => {
      const f = Math.min(y.length - 1.001, Math.max(0, z / ds));
      const i = Math.floor(f);
      return y[i] + (y[i + 1] - y[i]) * (f - i);
    },
  };
  const bike = new Bike(field, p);
  bike.reset(0, 0.5 + startOffset, 0, v0);
  let takeoff = -1;
  let pressed = false;
  const maxZ = (y.length - 2) * ds;
  for (let i = 0; i < 10 / SIM_DT && bike.z < maxZ; i++) {
    const air = takeoff >= 0;
    bike.step(SIM_DT, { ...NO_INPUT, jump: jump && air && !pressed });
    if (air) pressed = true;
    if (takeoff < 0 && !bike.grounded) takeoff = bike.lastTakeoff!.z;
    else if (takeoff >= 0 && bike.grounded) return { takeoff, landing: bike.z, crashed: bike.crashed !== null };
  }
  return null;
}

/**
 * Calcula el table y escribe sus alturas en `h` (perfil del eje, cada `ds` m) desde el índice `i0`.
 * Devuelve las medidas del salto en s (m).
 */
export function buildTable(h: Float64Array, i0: number, ds: number, def: TableDef, p: BikeParams): TableInfo {
  const g = p.gravity * p.gravityScale;
  const span = Math.min(h.length - i0, Math.ceil(120 / ds));
  if (span < 4) throw new Error('El table no cabe al final del trail');
  const base = h.slice(i0, i0 + span);
  const minTheta = Math.max(MIN_ANGLE, Math.atan((base[1] - base[0]) / ds) + DEG);

  const solve = (landingLen: number) => {
    const target = (sh: Shape) => sh.xLanding + TARGET_FRACTION * RAMP_FRACTION * landingLen;
    /**
     * El θ más bajo que llega al punto ideal. `dist` da cuánto se pasa (+) o se queda corto (-).
     * Se barre de grado en grado porque no es monótono: con un labio muy alto la bici pierde tanta
     * velocidad que llega menos lejos. Luego, bisección entre el último corto y el primero que llega.
     */
    const lowestAngle = (dist: (theta: number) => number) => {
      let prev = minTheta;
      let best = { theta: minTheta, d: dist(minTheta) };
      if (best.d >= 0) return { theta: minTheta, reaches: true };
      for (let th = minTheta + DEG; th <= MAX_ANGLE + 1e-9; th += DEG) {
        const d = dist(th);
        if (d >= 0) {
          let lo = prev;
          let hi = th;
          for (let k = 0; k < 20; k++) {
            const mid = (lo + hi) / 2;
            if (dist(mid) < 0) lo = mid;
            else hi = mid;
          }
          return { theta: hi, reaches: true };
        }
        if (d > best.d) best = { theta: th, d };
        prev = th;
      }
      return { theta: best.theta, reaches: false };
    };

    // 1) Tiro parabólico desde el canto.
    const parabola = (theta: number) => {
      const sh = shape(base, ds, def, theta, landingLen, p);
      const th = Math.max(theta, minTheta);
      return landingX(sh, ds, sh.lipSpeed * Math.cos(th), sh.lipSpeed * Math.sin(th), g) - target(sh);
    };
    const formula = lowestAngle(parabola).theta;

    // 2) Afinar con la bici de verdad (en la práctica sale 1 o 2° por encima de la fórmula).
    const sim = (theta: number) => {
      const sh = shape(base, ds, def, theta, landingLen, p);
      const r = simulateJump(sh.y, ds, def.designSpeed, false, p);
      // Si no despega en el labio (lo rueda y salta más adelante), no vale.
      if (!r || Math.abs(r.takeoff - sh.xLip) > LIP_TAKEOFF_TOLERANCE) return -1e3;
      return r.landing - target(sh);
    };
    const fit = lowestAngle(sim);
    const sh = shape(base, ds, def, fit.theta, landingLen, p);
    const plain = simulateJump(sh.y, ds, def.designSpeed, false, p);
    const jump = simulateJump(sh.y, ds, def.designSpeed, true, p);
    return { formula, theta: fit.theta, reaches: fit.reaches, sh, plain, jump };
  };

  // Si con Espacio se pasa de la zona de aterrizaje, se alarga y se recalcula.
  let landingLen = def.landingLength;
  let res = solve(landingLen);
  for (let k = 0; k < 5; k++) {
    const needed = (res.jump ? res.jump.landing : 0) - res.sh.xLanding + JUMP_MARGIN;
    if (needed <= landingLen + 1e-3) break;
    landingLen = needed;
    res = solve(landingLen);
  }

  const sh = res.sh;
  for (let i = 0; i < span; i++) h[i0 + i] = sh.y[i];
  const s0 = i0 * ds;
  return {
    launchAngle: Math.max(res.theta, minTheta) / DEG,
    formulaAngle: res.formula / DEG,
    lipHeight: sh.lipHeight,
    lipSpeed: sh.lipSpeed,
    lipStart: s0,
    lipEnd: s0 + sh.xLip,
    landingStart: s0 + sh.xLanding,
    landingEnd: s0 + sh.xLanding + landingLen,
    landingLength: landingLen,
    predictedLanding: s0 + (res.plain ? res.plain.landing : NaN),
    predictedLandingJump: s0 + (res.jump ? res.jump.landing : NaN),
    reachesTarget: res.reaches,
  };
}
