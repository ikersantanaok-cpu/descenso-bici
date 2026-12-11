import type { TableDef } from '../world/Jumps';
import type { TrailDef } from '../world/TrailBuilder';
import type { TrailWorld } from '../world/TrailWorld';
import { cloneTrail, formatTrailJson, roundTable, tablesOf } from '../world/trailJson';
import type { DebugPanel } from './DebugPanel';

const fmt = (v: number, d = 1) => v.toFixed(d).replace('.', ',');

/**
 * Editor de saltos en vivo (sección del panel F1). Cada table tiene sliders de t, designSpeed,
 * gap y landingLength; al soltar un slider se regenera el trail entero (tarda 1-2 s) y se
 * muestran el ángulo y la altura del labio calculados. "Exportar JSON" descarga el trail editado
 * con el formato de src/trails/, listo para sustituir el archivo.
 */
export class JumpEditor {
  private def: TrailDef;
  private readonly status = document.createElement('div');
  private readonly infos = new Map<number, HTMLElement>();

  constructor(
    private readonly panel: DebugPanel,
    private readonly world: TrailWorld,
    private readonly original: TrailDef,
    private readonly hooks: {
      /** Tras regenerar: recolocar la bici si se ha quedado bajo el suelo. */
      rebuilt: () => void;
      /** Poner la bici al pie del labio a su velocidad de diseño. */
      tryJump: (s: number, speed: number) => void;
    },
  ) {
    this.def = cloneTrail(original);
    const section = panel.addSection('Saltos');
    this.status.className = 'debug-note';
    const tools = document.createElement('div');
    tools.className = 'debug-header';
    tools.append(
      panel.button('Exportar JSON', () => this.export()),
      panel.button('Restaurar saltos', () => this.restore(section)),
    );
    section.append(tools, this.status);
    this.fill(section);
    this.showInfo();
  }

  private fill(section: HTMLElement): void {
    for (const el of section.querySelectorAll('.jump')) el.remove();
    this.infos.clear();
    for (const { index, table } of tablesOf(this.def)) {
      const box = document.createElement('div');
      box.className = 'jump';
      const title = document.createElement('div');
      title.className = 'jump-title';
      title.textContent = `${table.type === 'double' ? 'Double' : 'Table'} ${tablesOf(this.def).findIndex((x) => x.index === index) + 1}`;
      title.append(this.panel.button('Probar', () => this.tryJump(index)));
      const info = document.createElement('div');
      info.className = 'debug-note';
      this.infos.set(index, info);
      box.append(title);
      const rec = table as unknown as Record<string, number>;
      for (const key of ['t', 'designSpeed', 'gap', 'landingLength'] as const) {
        box.append(this.panel.slider(rec, key, () => this.rebuild()));
      }
      box.append(info);
      section.append(box);
    }
  }

  private rebuild(): void {
    for (const { table } of tablesOf(this.def)) roundTable(table);
    this.status.textContent = 'Regenerando el trail…';
    // Dejar que se pinte el aviso antes del trabajo pesado.
    setTimeout(() => {
      const t0 = performance.now();
      try {
        this.world.build(this.def);
        this.status.textContent = `Regenerado en ${fmt((performance.now() - t0) / 1000)} s`;
      } catch (e) {
        this.status.textContent = `Error: ${(e as Error).message}`;
      }
      this.showInfo();
      this.hooks.rebuilt();
    }, 30);
  }

  private showInfo(): void {
    for (const o of this.world.trail.obstacles) {
      const el = this.infos.get(o.index);
      const info = o.table;
      if (!el || !info) continue;
      const def = o.def as TableDef;
      el.textContent =
        `labio ${fmt(info.launchAngle)}° · ${fmt(info.lipHeight, 2)} m · canto a ${fmt(info.lipSpeed)} m/s\n` +
        `aterrizaje ${fmt(info.landingStart)}–${fmt(info.landingEnd)} m` +
        (info.landingLength > def.landingLength + 0.01 ? ` (alargado a ${fmt(info.landingLength)} m)` : '') +
        `\ncae en ${fmt(info.predictedLanding)} m, con Espacio en ${fmt(info.predictedLandingJump)} m` +
        (info.reachesTarget ? '' : '\n⚠ no llega: sube designSpeed o baja gap');
    }
  }

  private tryJump(index: number): void {
    const placed = this.world.trail.obstacles.find((o) => o.index === index);
    if (!placed?.table) return;
    this.hooks.tryJump(placed.table.lipStart + 0.5, (placed.def as TableDef).designSpeed);
  }

  private restore(section: HTMLElement): void {
    this.def = cloneTrail(this.original);
    this.fill(section);
    this.rebuild();
  }

  /** Descarga el JSON y lo copia al portapapeles. */
  private export(): void {
    const text = formatTrailJson(this.def);
    const name = `${this.def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trail'}.json`;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    navigator.clipboard?.writeText(text).catch(() => console.log(text));
    this.status.textContent = `Exportado ${name} (también en el portapapeles). Sustituye el archivo en src/trails/.`;
  }
}
