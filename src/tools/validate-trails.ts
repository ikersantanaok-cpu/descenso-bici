/// <reference types="node" />
/**
 * npm run validate-trails: valida todos los JSON de src/trails/ (o los que se pasen como argumento).
 * Sale con código 1 si alguna comprobación falla.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { TrailDef } from '../world/TrailBuilder';
import { validateTrail } from './validateTrail';

const dir = resolve(import.meta.dirname, '../trails');
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f));

let failed = 0;
for (const file of files) {
  const def = JSON.parse(readFileSync(file, 'utf8')) as TrailDef;
  const t0 = performance.now();
  const report = validateTrail(def);
  console.log(`\n${report.name} (${file.split(/[\\/]/).pop()}) — ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  for (const c of report.checks) console.log(`  ${c.ok ? '✔' : '✘'} ${c.name}: ${c.detail}`);
  if (!report.ok) failed++;
}
console.log(failed ? `\n${failed} trail(s) con fallos.` : `\nTodo correcto (${files.length} trail(s)).`);
process.exit(failed ? 1 : 0);
