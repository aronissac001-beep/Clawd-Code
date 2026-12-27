// v0.11.2: a text that sends the player somewhere ("Mark > Zones > Grow") names places that exist, by the names the
// screens show now. Found by reading: 70 directions still said Orders, Colony, or a tab renamed long ago.
// Oracle: the screens' own name tables (BUILD_TABS, hold.tab.*, world.tab.*, PEOPLE_VIEWS, the string table).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { EN } from '../../js/ui/strings-en.js';

const ROOT = new URL('../../js/', import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((f) => { const p = d + '/' + f; return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : []; });
const label = (k) => EN[k];
const under = (p) => Object.entries(EN).filter(([k]) => k.startsWith(p)).map(([, v]) => v).filter((v) => typeof v === 'string');
/** Every short name the screens show: what a second or third step may be called (buttons, and the pieces and rooms of the data). */
const ROWS = files(ROOT + 'data').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bname: '([A-Z][^']{1,30})'/g)].map((m) => m[1]));
const NAMES = new Set([...Object.values(EN).filter((v) => typeof v === 'string' && v.length <= 32), ...ROWS]);
const BUILD = ['rooms', 'structure', 'housing', 'storage', 'farm', 'workshops', 'furniture', 'defence', 'light', 'utility', 'civic'].map((k) => label('architect.' + k)).concat(label('mech2.tab'));
const STEPS = { Build: new Set(BUILD), Hold: new Set([...under('hold.tab.')]), World: new Set([...under('world.tab.')]) };
/** The directions in the player's texts (comments aside): [file, whole phrase, steps]. */
export function directions() {
  const out = [];
  for (const f of [...files(ROOT + 'ui'), ...files(ROOT + 'data')]) {
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    for (const m of src.matchAll(/\b(Build|Mark|People|Hold|World|Menu|Settings|Orders|Zones|Colony)((?: > [A-Z][a-z]+(?: [a-z]+){0,5})+)/g)) out.push([f.slice(ROOT.length), m[0], [m[1], ...m[2].split(' > ').slice(1)]]);
  }
  return out;
}
/** Does the text after a ">" begin with a name of the set? */
const begins = (step, set) => { for (const n of set) if (step === n || step.startsWith(n + ' ')) return true; return false; };

test('every "X > Y" in the texts names places that exist', () => {
  const list = directions(), bad = [];
  assert.ok(list.length > 60, `found ${list.length}`);
  for (const [f, whole, [root, ...steps]] of list) {
    if (root === 'Orders' || root === 'Colony' || (root === 'Zones' && !/Mark > Zones/.test(whole))) { bad.push(`${f}: ${whole} (no such button)`); continue; }
    if (STEPS[root] && !begins(steps[0], STEPS[root]) && !begins(steps[0], NAMES)) bad.push(`${f}: ${whole}`);
    else if (root === 'Build' && !begins(steps[0], STEPS.Build)) bad.push(`${f}: ${whole} (no such Build tab)`);
    else for (const st of steps) if (!begins(st, NAMES)) { bad.push(`${f}: ${whole} ("${st}")`); break; }
  }
  assert.deepEqual(bad, []);
});
