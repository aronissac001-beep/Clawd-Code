// State v6 (EMBERCROWN-CITY.md 3.3 #6, 10.2, 10.4; step C2.5; owner A). s.rel pair keys move to a x 2^16 + b and
// work-target keys to kind x 2^24 + id; the compact colonist encoding is lossless. On the three W7 fixtures: every
// relation, job target, claim, toil key and unreach entry survives the migration by (kind, id); no v5-span key is left;
// the loaded hold hashes as the v0.5.0 save did (the hash writes keys in their v5 form while they fit). Ids up to
// 60,000 never collide. The 2-day continuation of the fixtures is tools/tests/fixtures-v5.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../../js/game/core/schema.js';
import { migrations, migrate, stateHash, entitiesJSON, checkState } from '../../js/game/core/state.js';
import * as M6 from '../../js/game/core/migrate6.js';
import { peekEntities, loadBlob } from '../../js/game/save/colonysave.js';
import { COL_IDS_MAX } from '../../js/game/core/commands.js';

const FIX = new URL('../fixtures/', import.meta.url);
const NAMES = ['v5-w7-day120', 'v5-w7-siege', 'v5-w7-noworld'];
const bytesOf = (n) => new Uint8Array(readFileSync(new URL(`${n}.ecsave`, FIX)));
const metaOf = (n) => JSON.parse(readFileSync(new URL(`${n}.json`, FIX), 'utf8'));
const KINDS = ['col', 'anim', 'foes'];

// every work-target key of an ENTITIES object, as [where, key], read by the blob's own field names
function keysOf(ent) {
  const out = [];
  for (const kind of KINDS) {
    const names = ent.fl[kind], ji = names.indexOf('job'), ui = names.indexOf('unreach');
    (ent[kind] || []).forEach((r, n) => {
      if (!r) return;
      const j = r[ji];
      if (j) {
        if ('target' in j) out.push([`${kind}${n}.target`, j.target]);
        (j.claims || []).forEach((c, k) => out.push([`${kind}${n}.claim${k}`, c[0]]));
        (j.toils || []).forEach((t, k) => { if (t && 'key' in t) out.push([`${kind}${n}.toil${k}`, t.key]); });
      }
      if (kind === 'col' && ui >= 0 && r[ui]) r[ui].forEach((u, k) => out.push([`col${n}.unreach${k}`, u[0]]));
    });
  }
  return out;
}
const split = (k, span) => (Number.isInteger(k) && k >= 0 ? [Math.floor(k / span), k % span] : k);

/** v0.6.2: the loaded hash after the Hearth conversion (was the save's hashAtSave). */
const HEARTH_LOAD = Object.freeze({ 'v5-w7-day120': 'dbc77c862dfbf45c', 'v5-w7-siege': '8ae57586d50043f4', 'v5-w7-noworld': 'cadb9d3458a7eb52' });

test('state v6: the version, migrations[4] and the spans', () => {
  assert.equal(S.STATE_VERSION, 6);
  assert.equal(migrations.length, 5);
  assert.equal(migrations[4], M6.v5to6);
  assert.equal(S.PAIR_SPAN, 2 ** 16);
  assert.equal(S.KEY_SPAN, 2 ** 24);
  assert.equal(COL_IDS_MAX, 200);
});

test('ids up to 60,000 never collide: pair keys are unique, decode back, and stay ascending array-index keys', () => {
  const seen = new Map();
  const ids = [0, 1, 2, 1023, 1024, 1025, 4095, 32767, 32768, 59999, 60000];
  for (let k = 0; k < 400; k++) ids.push((Math.imul(k + 1, 2654435761) >>> 0) % 60001);
  for (const a of ids) for (const b of ids) {
    if (a === b) continue;
    const k = M6.pairKey6(a, b);
    assert.equal(k, M6.pairKey6(b, a));
    assert.deepEqual(M6.pairOf(k), [Math.min(a, b), Math.max(a, b)]);
    assert.ok(Number.isSafeInteger(k) && k < 2 ** 32 - 1, 'an array-index key: object order stays ascending');
    const p = seen.get(k);
    assert.ok(p === undefined || p === `${Math.min(a, b)},${Math.max(a, b)}`, `collision at ${a},${b}`);
    seen.set(k, `${Math.min(a, b)},${Math.max(a, b)}`);
  }
  // the v5 span collided from id 1024 on (the bug 3.3 #6 fixes)
  assert.equal(1 * 1024 + 1024, 2 * 1024 + 0);
  // ascending key order is (a, b) lexicographic in both spans
  const rel = {};
  for (const [a, b] of [[3, 9], [1, 700], [2, 5], [1, 2], [900, 1000]]) rel[a * 1024 + b] = [a, b];
  const v6 = M6.rekeyRel(rel);
  assert.deepEqual(Object.values(v6), Object.values(rel), 'same order after re-keying');
  assert.deepEqual(M6.relV5(v6), rel, 'the hash form is the v5 rel');
  const big = { ...v6, [M6.pairKey6(5, 1500)]: [5, 1500] };
  assert.equal(M6.relV5(big), big, 'an id past 1023 keeps the whole rel in v6 form');
  // work-target keys: kind and id survive for ids up to 2^24 - 1 (the v5 span stopped at 1e6)
  for (const kind of [0, 1, 2, 3, 4, 5]) for (const id of [0, 1, 999999, 1000000, 60000, 2 ** 24 - 1]) {
    const k = kind * S.KEY_SPAN + id;
    assert.deepEqual(split(k, S.KEY_SPAN), [kind, id]);
    if (id < 1e6) { assert.equal(M6.rekeyJob(kind * 1e6 + id), k); assert.equal(M6.jobKeyV5(k), kind * 1e6 + id); } else assert.equal(M6.jobKeyV5(k), k);
  }
  for (const v of [-1, null, undefined, 'x']) assert.equal(M6.rekeyJob(v), v);
});

test('the sim reads the v6 spans (people/social.js, work/jobs.js)', async () => {
  const social = await import('../../js/game/people/social.js');
  const jobs = await import('../../js/game/work/jobs.js');
  assert.equal(social.PAIR_SPAN, S.PAIR_SPAN, 'social.js PAIR_SPAN is schema PAIR_SPAN');
  assert.equal(social.pairKey(60000, 59999), M6.pairKey6(59999, 60000));
  assert.equal(jobs.KEY.SPAN, S.KEY_SPAN, 'jobs.js KEY.SPAN is schema KEY_SPAN');
  assert.deepEqual([jobs.KEY.ITEM, jobs.KEY.BLD, jobs.KEY.COL, jobs.KEY.ANIM, jobs.KEY.FUEL], [1, 2, 3, 4, 5].map((k) => k * S.KEY_SPAN));
  assert.equal(jobs.keyKind(jobs.keyCol(60000)), 'col');
  assert.equal(jobs.keyId(jobs.keyItem(2 ** 24 - 1)), 2 ** 24 - 1);
});

for (const name of NAMES) {
  test(`${name}: v5 -> v6 keeps every relation, job target, claim, toil key and unreach entry`, async () => {
    const { header, ent } = await peekEntities(bytesOf(name));
    assert.equal(header.stateVersion, 5);
    const before = structuredClone(ent);
    const relN = Object.keys(before.rel).length, keys0 = keysOf(before);
    assert.ok(relN > 20 && keys0.length >= 10, `${relN} relations, ${keys0.length} keys`);
    const out = migrate(ent, 5);
    // relations: same count, same values, keyed by the same pair
    assert.equal(Object.keys(out.rel).length, relN);
    for (const [key, v] of Object.entries(before.rel)) {
      const [a, b] = M6.pairOf(+key, 1024);
      assert.deepEqual(out.rel[M6.pairKey6(a, b)], v, `pair ${a},${b}`);
    }
    // keys: the same places, the same (kind, id); none left in the v5 span (a non-tile key below 2^24)
    const keys1 = keysOf(out);
    assert.deepEqual(keys1.map(([w]) => w), keys0.map(([w]) => w));
    keys0.forEach(([w, k], n) => assert.deepEqual(split(keys1[n][1], S.KEY_SPAN), split(k, 1e6), w));
    if (keys0.some(([, k]) => k >= 1e6)) assert.ok(keys1.some(([, k]) => k >= S.KEY_SPAN), 'the non-tile keys were re-keyed');
    assert.ok(keys1.every(([, k]) => !(k >= 1e6 && k < S.KEY_SPAN)), 'no key left in the v5 span');
    // nothing else changed: drop rel and the key places, compare the rest field by field
    const strip = (e) => { const c = structuredClone(e); delete c.rel; delete c.meta.migratedFrom; for (const kind of KINDS) { const ji = c.fl[kind].indexOf('job'), ui = c.fl[kind].indexOf('unreach'); for (const r of c[kind] || []) if (r) { if (ji < r.length) r[ji] = null; if (kind === 'col' && ui < r.length) r[ui] = null; } } return c; };
    assert.deepEqual(strip(out), strip(before));
    assert.equal(out.meta.migratedFrom, before.meta.migratedFrom || 5);
    // idempotent shape: migrating a fresh copy gives the same JSON
    assert.equal(JSON.stringify(migrate(structuredClone(before), 5)), JSON.stringify(out));
  });

  test(`${name}: loads at v6 and hashes as the v0.5.0 save did (v0.6.2: plus the Hearth conversion on load)`, async () => {
    const meta = metaOf(name);
    const s = await loadBlob(bytesOf(name));
    assert.equal(s.v, 6);
    assert.deepEqual(checkState(s), []);
    // v0.6.2: every load turns the old Hearth into a Great fire and sets the hold centre (colony/centre.js migrateHearth),
    // so the loaded hash is pinned per fixture (was meta.hashAtSave)
    assert.equal(stateHash(s), HEARTH_LOAD[name] || meta.hashAtSave, 'the hash writes v6 keys in their v5 form');
    const rel = JSON.parse(entitiesJSON(s)).rel;
    assert.ok(Object.keys(s.rel).every((k) => +k % S.PAIR_SPAN < 1024 && +k >= 0), 's.rel is in v6 form');
    assert.equal(Object.keys(rel).length, Object.keys(s.rel).length);
  });

  test(`${name}: the compact colonist rows are lossless and smaller`, async () => {
    const { ent } = await peekEntities(bytesOf(name));
    for (const r of ent.col) {
      const j = JSON.stringify(r);
      assert.equal(JSON.stringify(M6.unpackCol(JSON.parse(JSON.stringify(M6.packCol(r))))), j, 'one row: decode(encode(row)) is the row, byte for byte');
    }
    const raw = JSON.stringify(ent.col).length, p = M6.packCols(ent.col), packed = JSON.stringify(p).length;
    assert.equal(JSON.stringify(M6.unpackCols(JSON.parse(JSON.stringify(p)))), JSON.stringify(ent.col), 'decode(encode(rows)) is the rows, byte for byte');
    assert.deepEqual(M6.unpackCols(p), ent.col, 'field by field');
    const cut = 1 - packed / raw;
    console.log(`${name}: colonists ${raw} -> ${packed} bytes (${(cut * 100).toFixed(1)} % smaller)`);
    assert.ok(cut >= 0.4, `${(cut * 100).toFixed(1)} % smaller`);
  });
}

test('the compact encoding: escapes, tables with mixed keys, grids, zero tails', () => {
  const cases = [
    null, 0, 'x', [], {}, [1, 2], [{ a: 1 }], [{ a: 1, b: 2 }, { b: 3, a: 4 }, { a: 5, c: null }],
    { '~t': 1, '~o': [2] }, [{ '~z': 1 }, { a: 2 }], [[1, 2], [3, 4], [5, 6]], [[1, 2], [3]], [[1, 'a'], [2, 'b']],
    [5, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0], [1, 2, 3, 4, 5, 6, 7, 0], { hp: { wounds: [{ part: 1, kind: 'bite' }, { part: 2, kind: 'cut', infx: 0 }] } },
    [{ a: [{ '~g': 1 }, { '~g': 2 }] }, { a: [] }], [null, { a: 1 }, null, { b: 2 }], [null, null], [{ a: 1 }, null],
  ];
  for (const v of cases) assert.equal(JSON.stringify(M6.unpackCol(JSON.parse(JSON.stringify(M6.packCol(v))))), JSON.stringify(v), JSON.stringify(v));
  const rows = [[1, 'abc', { x: 'abc' }], null, [2], [], [3, '~0', { y: [1, 2], z: ['~', '~~x', 'abc'] }, true], [4, '~0', { '~t': 'abc' }], [5, [['abc', 1], ['~1', 2]]]];
  assert.equal(JSON.stringify(M6.unpackCols(JSON.parse(JSON.stringify(M6.packCols(rows))))), JSON.stringify(rows));
  assert.deepEqual(M6.unpackCols(M6.packCols([])), []);
  for (const v of [[[1, 2], [3, 4, 5]], [[], []], [7, 7, 7, 7, 7, 1], ['x', 'x', 'x', 'x', 'y'], [[{ a: 1 }], [], [{ a: 2 }, { b: 3 }]]]) {
    assert.equal(JSON.stringify(M6.unpackCol(M6.packCol(v))), JSON.stringify(v));
    assert.equal(JSON.stringify(M6.unpackCols(M6.packCols([v, v]))), JSON.stringify([v, v]));
  }
});

test('the compact encoding round-trips 2,000 random JSON values (seeded)', () => {
  let x = 12345;
  const rnd = (n) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x % n; };
  const STR = ['a', 'abc', '~', '~0', '~~', '~t', 'bite', 'wood', ''];
  const KEYS = ['a', 'b', 'k', '~t', '~g', '~o', '~u', '~a', 'hp'];
  const gen = (d) => {
    const t = rnd(d > 3 ? 4 : 8);
    if (t === 0) return rnd(5) === 0 ? null : rnd(3) - 1;
    if (t === 1) return STR[rnd(STR.length)];
    if (t === 2) return rnd(2) === 0;
    if (t === 3) return rnd(100000);
    if (t === 4 || t === 5) { const n = rnd(9), a = []; for (let i = 0; i < n; i++) a.push(gen(d + 1)); return a; }
    if (t === 6) { const n = rnd(4), a = [], w = 1 + rnd(3); for (let i = 0; i < n; i++) { const r = []; for (let k = 0; k < w; k++) r.push(rnd(3)); a.push(r); } return a; }
    const o = {}, n = rnd(4); for (let i = 0; i < n; i++) o[KEYS[rnd(KEYS.length)]] = gen(d + 1); return o;
  };
  for (let k = 0; k < 2000; k++) {
    const v = gen(0), j = JSON.stringify(v);
    assert.equal(JSON.stringify(M6.unpackCol(JSON.parse(JSON.stringify(M6.packCol(v))))), j, j);
    const rows = [gen(0), gen(0), gen(0)].map((r) => (Array.isArray(r) ? r : [r]));
    assert.equal(JSON.stringify(M6.unpackCols(JSON.parse(JSON.stringify(M6.packCols(rows))))), JSON.stringify(rows), JSON.stringify(rows));
  }
});
