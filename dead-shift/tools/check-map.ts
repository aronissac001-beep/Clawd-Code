// Checks the finished stations from the command line. The rules are in sim/check.ts, shared with the editor.
import { readFileSync } from 'node:fs';
import { checkMap } from '../sim/check.ts';
import { finish, readDraft } from '../sim/station.ts';
import type { StationMap } from '../sim/map.ts';

const file = (f: string) => readFileSync(new URL(`../content/maps/${f}`, import.meta.url), 'utf8');
for (const m of [JSON.parse(file('overdue.json')) as StationMap, finish(readDraft(file('starter.station.json'))).map]) {
  const { errors, warnings } = checkMap(m);
  for (const w of warnings) console.log('warning:', w); for (const e of errors) console.log('ERROR:', e);
  console.log(`${m.name}: ${m.areas.length} rooms, ${errors.length} errors, ${warnings.length} warnings`); if (errors.length) process.exitCode = 1;
}
