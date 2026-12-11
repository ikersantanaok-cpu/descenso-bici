import type { TableDef } from './Jumps';
import type { TrailDef } from './TrailBuilder';

/**
 * JSON de un trail con el mismo estilo que los de src/trails/: cada punto, cada par y cada
 * obstáculo en una línea. Así el editor de saltos exporta algo que se puede pegar tal cual.
 */
export function formatTrailJson(def: TrailDef): string {
  let out = JSON.stringify(def, null, 2);
  out = out.replace(/\[\s+(-?[\d.e+-]+),\s+(-?[\d.e+-]+),\s+(-?[\d.e+-]+)\s+\]/g, '[$1, $2, $3]');
  out = out.replace(/\[\s+(-?[\d.e+-]+),\s+(-?[\d.e+-]+)\s+\]/g, '[$1, $2]');
  out = out.replace(/\{\s+("type"[^{}]*?)\s+\}/g, (_m, body: string) => `{ ${body.replace(/\s*\n\s*/g, ' ')} }`);
  out = out.replace(/\{\s+("(?:len|turn)"[^{}]*?)\s+\}/g, (_m, body: string) => `{ ${body.replace(/\s*\n\s*/g, ' ')} }`);
  out = out.replace(/\{\s+("(?:gold|maxDistance)"[^{}]*?)\s+\}/g, (_m, body: string) => `{ ${body.replace(/\s*\n\s*/g, ' ')} }`);
  return out + '\n';
}

/** Copia profunda del trail, para editarla sin tocar la original. */
export function cloneTrail(def: TrailDef): TrailDef {
  return JSON.parse(JSON.stringify(def)) as TrailDef;
}

/** Los saltos (tables y doubles) del trail con su índice en `obstacles` (los que edita el panel). */
export function tablesOf(def: TrailDef): { index: number; table: TableDef }[] {
  const out: { index: number; table: TableDef }[] = [];
  def.obstacles.forEach((o, index) => {
    if (o.type === 'table' || o.type === 'double') out.push({ index, table: o });
  });
  return out;
}

/** Redondea los valores editados con slider para que el JSON exportado quede limpio. */
export function roundTable(t: TableDef): void {
  t.t = Math.round(t.t * 1000) / 1000;
  t.designSpeed = Math.round(t.designSpeed * 10) / 10;
  t.gap = Math.round(t.gap * 10) / 10;
  t.landingLength = Math.round(t.landingLength * 10) / 10;
}
