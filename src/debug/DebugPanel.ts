/**
 * Panel de depuración (F1): un slider por cada parámetro numérico, editable en vivo.
 * Los objetos de parámetros se modifican tal cual, así que la física y la cámara los
 * leen en el siguiente frame. HTML puro, sin librerías.
 */
type NumRecord = Record<string, number>;

/** [mín, máx, paso] de los parámetros conocidos. El resto se calcula a partir del valor. */
const RANGES: Record<string, [number, number, number]> = {
  gravity: [1, 20, 0.01],
  gravityScale: [0, 3, 0.05],
  maxSpeed: [5, 40, 0.5],
  rollingResistance: [0, 1, 0.01],
  airDrag: [0, 0.02, 0.0005],
  brakeForce: [0, 20, 0.5],
  turnRate: [0.2, 5, 0.05],
  turnSpeedFalloff: [0, 0.3, 0.005],
  turnMinSpeed: [0, 5, 0.1],
  steerRamp: [0, 0.6, 0.01],
  grip: [0, 2, 0.05],
  bermMinSpeed: [0.5, 15, 0.5],
  bermMinBank: [0, 15, 0.5],
  airRollAutoLevel: [0, 12, 0.1],
  startSpeed: [0, 12, 0.5],
  respawnSpeed: [0, 15, 0.5],
  crashRespawnDelay: [0, 1, 0.05],
  resetHoldTime: [0.2, 2, 0.05],
  showGhost: [0, 1, 1],
  ghostOpacity: [0, 1, 0.01],
  ghostBlinkTime: [0, 2, 0.05],
  splitShowTime: [0.5, 6, 0.1],
  sunIntensity: [0, 6, 0.1],
  sunElevation: [5, 90, 1],
  sunAzimuth: [0, 360, 5],
  hemiIntensity: [0, 3, 0.05],
  shadowSoftness: [0, 10, 0.5],
  shadowSize: [20, 150, 5],
  terrainShadows: [0, 1, 1],
  skyTopHue: [0, 360, 1],
  skyTopSat: [0, 1, 0.01],
  skyTopLight: [0, 1, 0.01],
  horizonHue: [0, 360, 1],
  horizonSat: [0, 1, 0.01],
  horizonLight: [0, 1, 0.01],
  skyCurve: [0.1, 3, 0.05],
  fogNear: [0, 200, 5],
  fogFar: [50, 400, 5],
  colorVariation: [0, 1.5, 0.05],
  patchScale: [5, 80, 1],
  dryGrass: [0, 1, 0.01],
  dirtPatches: [0, 1, 0.01],
  stonePatches: [0, 1, 0.01],
  stoneSlope: [5, 60, 1],
  faceJitter: [0, 0.2, 0.005],
  relief: [0, 1, 0.05],
  hillAmp: [0, 20, 0.5],
  hillScale: [20, 250, 5],
  ridgeHeight: [0, 40, 1],
  cutAmp: [0, 5, 0.1],
  cutScale: [30, 400, 10],
  wallHeight: [0, 3, 0.1],
  wallMinBerm: [10, 60, 1],
  crouchDragFactor: [0.2, 1, 0.05],
  pumpForce: [0, 3, 0.05],
  pumpWindow: [2, 20, 0.5],
  curvatureSampleStep: [0.1, 1, 0.05],
  jumpImpulse: [0, 10, 0.1],
  coyoteTime: [0, 0.3, 0.01],
  jumpBuffer: [0, 0.3, 0.01],
  airControl: [0, 3, 0.05],
  airPitchRate: [0, 6, 0.1],
  airYawRate: [0, 10, 0.1],
  airAutoLevel: [0, 6, 0.1],
  airYawRampIn: [0, 1, 0.01],
  airYawDamping: [0, 30, 0.5],
  airHeldYawDelay: [0, 1, 0.01],
  flipRate: [0, 12, 0.1],
  flipLevelOff: [0, 180, 1],
  flipLevelRate: [0, 20, 0.5],
  flipAssistAngle: [0, 180, 1],
  airTuckDepth: [0, 0.5, 0.01],
  airExtendHeight: [0, 0.2, 0.01],
  airExtendLead: [0, 0.6, 0.01],
  airPoseRate: [1, 30, 0.5],
  noHanderArmAngle: [0, 180, 1],
  leanFromSteer: [0, 60, 1],
  leanFullSpeed: [0.5, 15, 0.5],
  frontWheelSteerAngle: [0, 60, 1],
  frontSteerRate: [1, 40, 0.5],
  whipRoll: [0, 90, 1],
  whipYaw: [0, 90, 1],
  tabletopRoll: [0, 90, 1],
  trickInTime: [0.02, 1, 0.01],
  trickOutTime: [0.02, 1, 0.01],
  trickMinHold: [0, 1, 0.01],
  whipBase: [0, 1000, 10],
  tabletopBase: [0, 1000, 10],
  noHanderBase: [0, 1000, 10],
  spinBase: [0, 2000, 10],
  whipMinAir: [0, 2, 0.05],
  tabletopMinAir: [0, 2, 0.05],
  noHanderMinAir: [0, 2, 0.05],
  spinMinAir: [0, 2, 0.05],
  backflipBase: [0, 2000, 10],
  frontflipBase: [0, 2000, 10],
  flipMinAir: [0, 2, 0.05],
  airBonusStart: [0, 2, 0.05],
  airBonusRate: [0, 3, 0.05],
  airBonusMax: [1, 5, 0.05],
  combo2: [1, 4, 0.05],
  combo3: [1, 6, 0.05],
  trickTextTime: [0.3, 5, 0.1],
  trickDirtyFactor: [0, 1, 0.05],
  trickCrashFraction: [0, 1, 0.05],
  landCleanPitch: [0, 90, 1],
  landCleanRoll: [0, 90, 1],
  landCleanYaw: [0, 120, 1],
  landCrashPitch: [10, 180, 1],
  landCrashRoll: [10, 180, 1],
  landCrashYaw: [10, 180, 1],
  landDirtySpeedLoss: [0, 1, 0.01],
  landRealignTime: [0, 1, 0.01],
  distance: [1, 10, 0.1],
  height: [0.5, 5, 0.1],
  lookAhead: [0, 15, 0.5],
  lookHeight: [0, 3, 0.1],
  followLateral: [1, 20, 0.5],
  followVertical: [1, 20, 0.5],
  groundClearance: [0.1, 2, 0.05],
  fovBase: [40, 100, 1],
  fovMax: [40, 120, 1],
  fovRefSpeed: [5, 40, 0.5],
  speedLag: [0, 3, 0.05],
  speedShake: [0, 0.15, 0.005],
  speedShakeMin: [0, 20, 0.5],
  landingDip: [0, 0.3, 0.005],
  landingDipMin: [0, 10, 0.5],
  landingDipMax: [0, 2, 0.05],
  landingDipStiffness: [2, 30, 0.5],
  particles: [0, 1, 1],
  dustRate: [0, 300, 5],
  dustMinSpeed: [0, 20, 0.5],
  dustLife: [0.1, 3, 0.05],
  landingDust: [0, 20, 0.5],
  windRate: [0, 150, 5],
  windMinSpeed: [0, 25, 0.5],
  windOpacity: [0, 1, 0.01],
  windLength: [0.01, 0.3, 0.005],
  fovRate: [0.5, 10, 0.1],
  shakeImpactMin: [0, 15, 0.5],
  shakePerImpact: [0, 0.1, 0.005],
  shakeDecay: [1, 20, 0.5],
  modelAlignRate: [1, 40, 0.5],
  crouchDepth: [0, 0.5, 0.01],
  airYawAutoLevel: [0, 6, 0.1],
  airYawAssistAngle: [0, 90, 1],
  // Editor de saltos
  t: [0, 1, 0.001],
  designSpeed: [4, 25, 0.1],
  gap: [1, 20, 0.1],
  landingLength: [4, 30, 0.1],
};

const UNUSED = new Set<string>();

function rangeFor(key: string, value: number): [number, number, number] {
  if (RANGES[key]) return RANGES[key];
  const max = Math.max(1, Math.abs(value) * 3);
  return [0, max, max / 200];
}

function decimals(step: number): number {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

export class DebugPanel {
  readonly el = document.createElement('div');
  private readonly defaults = new Map<string, NumRecord>();
  private readonly refreshers: (() => void)[] = [];

  /**
   * `onCommit`: por grupo, función que se llama al soltar uno de sus sliders (por ejemplo, para
   * regenerar algo caro). Sin ella, los valores se leen en vivo cada frame.
   */
  constructor(
    private readonly groups: Record<string, NumRecord>,
    private readonly onCommit: Record<string, () => void> = {},
  ) {
    this.el.id = 'debug';
    this.el.hidden = true;

    const header = document.createElement('div');
    header.className = 'debug-header';
    const title = document.createElement('strong');
    title.textContent = 'Depuración (F1)';
    const copy = this.button('Copiar valores', () => this.copy(copy));
    const reset = this.button('Restaurar', () => this.restore());
    header.append(title, copy, reset);
    this.el.append(header);

    for (const [name, obj] of Object.entries(groups)) {
      this.defaults.set(name, { ...obj });
      const section = document.createElement('details');
      section.open = true;
      const summary = document.createElement('summary');
      summary.textContent = name;
      section.append(summary);
      for (const key of Object.keys(obj)) {
        if (typeof obj[key] === 'number') section.append(this.row(obj, key, onCommit[name]));
      }
      this.el.append(section);
    }

    document.body.append(this.el);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F1') {
        e.preventDefault(); // que el navegador no abra su ayuda
        this.toggle();
      }
    });
  }

  toggle(): void {
    this.el.hidden = !this.el.hidden;
  }

  /** Vuelve a leer los valores de todos los sliders (si se cambiaron desde fuera del panel). */
  refresh(): void {
    for (const r of this.refreshers) r();
  }

  /** Sección plegable extra al final del panel (por ejemplo, el editor de saltos). */
  addSection(name: string): HTMLDetailsElement {
    const section = document.createElement('details');
    section.open = true;
    const summary = document.createElement('summary');
    summary.textContent = name;
    section.append(summary);
    this.el.append(section);
    return section;
  }

  /** Slider para obj[key]. `onCommit` se llama al soltarlo (no en cada movimiento). */
  slider(obj: NumRecord, key: string, onCommit: () => void): HTMLElement {
    return this.row(obj, key, onCommit);
  }

  button(text: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = text;
    b.addEventListener('click', () => {
      onClick();
      b.blur(); // devolver el teclado al juego
    });
    return b;
  }

  private row(obj: NumRecord, key: string, onCommit?: () => void): HTMLElement {
    const [min, max, step] = rangeFor(key, obj[key]);
    const dec = decimals(step);
    const row = document.createElement('label');
    row.className = 'debug-row';
    const name = document.createElement('span');
    name.textContent = UNUSED.has(key) ? `${key} (sin uso)` : key;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(Math.max(max, obj[key]));
    input.step = String(step);
    input.value = String(obj[key]);
    const value = document.createElement('span');
    value.className = 'debug-value';
    const show = () => {
      value.textContent = obj[key].toFixed(dec);
    };
    show();
    let dirty = false;
    input.addEventListener('input', () => {
      obj[key] = parseFloat(input.value);
      dirty = true;
      show();
    });
    // Al soltar el slider, el teclado vuelve al juego y se avisa una sola vez del cambio.
    const commit = () => {
      input.blur();
      if (dirty && onCommit) onCommit();
      dirty = false;
    };
    input.addEventListener('change', commit);
    input.addEventListener('pointerup', commit);
    this.refreshers.push(() => {
      input.value = String(obj[key]);
      show();
    });
    row.append(name, input, value);
    return row;
  }

  private restore(): void {
    for (const [name, obj] of Object.entries(this.groups)) Object.assign(obj, this.defaults.get(name));
    for (const r of this.refreshers) r();
    for (const cb of Object.values(this.onCommit)) cb();
  }

  /** Copia los valores actuales listos para pegar en src/game/params.ts. */
  private copy(btn: HTMLButtonElement): void {
    const names: Record<string, string> = {
      Física: 'params',
      Carrera: 'raceParams',
      Trucos: 'trickParams',
      Cámara: 'cameraParams',
      Render: 'renderParams',
      Velocidad: 'fxParams',
      Luz: 'lightParams',
      'Color del terreno': 'terrainColorParams',
      Relieve: 'reliefParams',
      Fantasma: 'ghostParams',
    };
    const text = Object.entries(this.groups)
      .map(([name, obj]) => {
        const body = Object.entries(obj)
          .map(([k, v]) => `  ${k}: ${v},`)
          .join('\n');
        return `export const ${names[name] ?? name} = {\n${body}\n};`;
      })
      .join('\n\n');
    const done = (msg: string) => {
      btn.textContent = msg;
      setTimeout(() => (btn.textContent = 'Copiar valores'), 1500);
    };
    navigator.clipboard?.writeText(text).then(
      () => done('¡Copiado!'),
      () => {
        console.log(text);
        done('Mira la consola');
      },
    );
  }
}
