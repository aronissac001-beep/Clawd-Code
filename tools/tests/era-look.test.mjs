// The look of the ages (css/style.css "THE AGES", js/ui/era.js, js/ui/shell.js): a hold shows its age the moment it is
// opened and says nothing of it; a new age is told once and does not pause; and in every age each text colour reads on
// each panel colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { loadBlob } from '../../js/game/save/colonysave.js';
import { grantTech } from '../../js/game/colony/research.js';
import { eraOf } from '../../js/game/colony/era.js';
import { syncEra } from '../../js/ui/era.js';
import { TEXT_TOKENS, TEXT_MIN, contrast } from '../../js/ui/a11y.js';
import { ERA_PIECES, eraGrid } from '../../js/engine/art/ui.js';

installSim({ stage: '2' });
const hold = (...ids) => { const s = foundColony({ seed: 7 }); for (const id of ids) assert.ok(grantTech(s, id), id); return s; };
const KNOWN = { 1: ['pottery'], 2: ['smithing'], 3: ['smithing', 'steel', 'glassblowing', 'coinage', 'lime'], 4: ['steam'], 5: ['steam', 'electricity'] };
const page = () => {   // as much of a page as js/ui/era.js touches
  const root = { dataset: {}, style: { setProperty() {} } };
  globalThis.document = { documentElement: root };
  globalThis.window = { devicePixelRatio: 2, location: { search: '' } };
  return root;
};
const leave = () => { delete globalThis.document; delete globalThis.window; };

test('an old hold opened in any age shows that age at once and is no new age', () => {
  const root = page();
  try {
    const holds = [1, 2, 3, 4, 5].map((n) => hold(...KNOWN[n]));
    for (const order of [[0, 1, 2, 3, 4], [4, 0, 3, 1, 2]]) for (const i of order) {   // also from one hold straight into a later one
      const a = syncEra(holds[i]);
      assert.deepEqual(a, { era: i + 1, up: 0 });
      assert.equal(root.dataset.era, String(i + 1));
      assert.equal(syncEra(holds[i]).up, 0, 'nor at the next look');
    }
  } finally { leave(); }
});

test('real saves of earlier versions open in an age without a word', async () => {
  const root = page();
  try {
    const dir = new URL('../fixtures/', import.meta.url), names = readdirSync(dir).filter((f) => /^v(2-s2-iron|8-w2-trade|14-|17-).*\.ecsave$/.test(f));
    assert.ok(names.length >= 3, names.join());
    for (const f of names) {
      const s = await loadBlob(new Uint8Array(readFileSync(new URL(f, dir)))), a = syncEra(s);
      assert.equal(a.up, 0, f);
      assert.equal(a.era, eraOf(s), f);
      assert.equal(root.dataset.era, String(a.era), f);
    }
  } finally { leave(); }
});

test('a new age is told once', () => {
  const root = page();
  try {
    const s = hold();
    assert.deepEqual(syncEra(s), { era: 1, up: 0 });
    assert.ok(grantTech(s, 'pottery'));
    assert.equal(syncEra(s).up, 0, 'learning within an age says nothing');
    assert.ok(grantTech(s, 'smithing'));
    assert.deepEqual(syncEra(s), { era: 2, up: 2 });
    assert.equal(root.dataset.era, '2');
    assert.deepEqual(syncEra(s), { era: 2, up: 0 });
    assert.ok(grantTech(s, 'steam'));
    assert.equal(syncEra(s).up, 4, 'an age jumped over is not told');
    assert.equal(syncEra(s).up, 0);
  } finally { leave(); }
});

test('the line on a new age goes to the notes over the map and never touches the speed', () => {
  const src = readFileSync(new URL('../../js/ui/shell.js', import.meta.url), 'utf8');
  const uses = src.split('\n').filter((l) => l.includes('newAgeText('));
  assert.equal(uses.length, 1);
  assert.match(uses[0], /age\.up && !ruin\.on\) toast\.show\(newAgeText\(age\.up\), 'age'\);\s*$/);
});

const css = readFileSync(new URL('../../css/style.css', import.meta.url), 'utf8');
const block = (head) => { const i = css.indexOf(head); assert.ok(i >= 0, head); return css.slice(i, css.indexOf('}', i)); };
const token = (b, n) => { const m = [...b.matchAll(new RegExp(`${n}:\\s*(#[0-9a-fA-F]+)\\s*;`, 'g'))].pop(); return m && m[1]; };

test('in every age every text colour reads on every panel colour (4.5 to 1)', () => {
  const base = block(':root'), bad = [];
  for (let e = 1; e <= 5; e++) {
    const own = block(`:root[data-era="${e}"] {`), at = (n) => token(own, n) || token(base, n);
    for (const f of TEXT_TOKENS) for (const b of ['--surface', '--surface-2', '--raised', '--raised-hi', '--sel']) {
      assert.ok(at(f) && at(b), `${f} ${b} in age ${e}`);
      const r = contrast(at(f), at(b));
      if (r < TEXT_MIN) bad.push(`age ${e}: ${f} on ${b} ${r.toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('every age draws every piece of the frames, the quiet card among them', () => {
  assert.ok(ERA_PIECES.includes('card'));
  for (let e = 1; e <= 5; e++) for (const p of ERA_PIECES) { const g = eraGrid(e, p); assert.ok(g.w > 0 && g.h > 0 && g.px.some(Boolean), `${p} in age ${e}`); }
});
