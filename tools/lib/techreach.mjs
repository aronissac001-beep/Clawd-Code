// v0.9.9 TREE: is every technology reachable by doing alone? (tools/validate-data.mjs, tools/tests/knowledge.test.mjs)
//
// techReach(reg, raw) plays the tree on the data: from the technologies known at the start, with what the ground, the plants
// and the animals give (raw), it grows the set of things the hold can build and make, and learns every technology whose
// prerequisites are known and that has a 'do' way worth the whole 1000 which those things allow. A way that would need the
// technology itself (or one that comes later) never counts. Pure over the data.
//   reg   a content registry (js/data/schema.js buildRegistry or js/data/index.js CONTENT)
//   raw   { mats: Set of stone, soil and ore materials and deposit ids; animals: Set of item kinds animals and fish give }

/** Events a hold can always bring about or meet, whatever it knows (kind-less, or with the kinds listed). */
const ALWAYS = { oreFound: null, mined: null, tamed: null, raidEnd: ['repelled'] };
/** What hunting, herding and foraging give without a technology. */
export const ANIMAL_ITEMS = Object.freeze(['carcass', 'milk', 'wool', 'egg', 'fish']);
/** One-off luck: never enough for a proof. */
const LUCK = new Set(['caveRumble', 'caveIn', 'discovery', 'gemFound']);

export function cycleIn(reg) {
  const state = new Map();
  const walk = (id, path) => {
    if (state.get(id) === 2) return null;
    if (state.get(id) === 1) return [...path.slice(path.indexOf(id)), id];
    state.set(id, 1);
    for (const p of (reg.get('tech', id) || {}).pre || []) { const c = walk(p, [...path, id]); if (c) return c; }
    state.set(id, 2);
    return null;
  };
  for (const t of reg.all('tech')) { const c = walk(t.id, []); if (c) return c; }
  return null;
}

/** The things a hold with these technologies can have: { items: Map kind -> Set of materials, structs: Set }. */
export function makeable(reg, known, raw) {
  const items = new Map(), structs = new Set();
  const cats = new Map(reg.all('itemCat').map((c) => [c.id, c.parent || null]));
  const inCat = (k, cat) => { const it = reg.get('item', k); for (let c = it && it.cat; c; c = cats.get(c)) if (c === cat) return true; return false; };
  const add = (k, m = null) => { let e = items.get(k), n = 0; if (!e) { items.set(k, e = new Set()); n = 1; } if (m && !e.has(m)) { e.add(m); n = 1; } return n; };
  for (const m of raw.mats) add('stone', m);
  for (const k of ['stone', 'coal', 'clay', 'sand', 'gem', 'wood']) add(k);
  for (const m of ['copper', 'tin', 'iron', 'silver', 'gold']) if (raw.mats.has(m)) add('ore', m);
  for (const p of reg.all('plant')) if (!p.ember && !(p.biomes && p.biomes.length)) for (const k of Object.keys(p.yield || {})) add(k);
  for (const k of raw.animals || ANIMAL_ITEMS) add(k);
  const ok = (d) => !d.tech || known.has(d.tech);
  const have = (i) => (i.k ? items.has(i.k) && (!i.mat || items.get(i.k).has(i.mat)) : [...items.keys()].some((k) => inCat(k, i.cat)));
  const matsOf = (i) => (i.mat ? [i.mat] : i.k ? [...(items.get(i.k) || [])] : [...items].filter(([k]) => inCat(k, i.cat)).flatMap(([, m]) => [...m]));
  for (let again = 1; again;) {
    again = 0;
    for (const d of reg.all('structure')) {
      if (structs.has(d.id) || !ok(d) || (d.flags || []).includes('start')) continue;
      if (d.item && !items.has(d.item)) continue;
      if (Object.keys(d.cost || {}).every((c) => { const [k, mat] = c.split(':'); return have({ k, mat }); })) { structs.add(d.id); again = 1; }
    }
    for (const r of reg.all('recipe')) {
      if (!ok(r) || !(r.bench || []).some((b) => structs.has(b)) || !(r.in || []).every(have)) continue;
      const mats = (r.in || []).flatMap(matsOf);
      for (const o of r.out || []) { if (add(o.k)) again = 1; for (const m of o.mat ? [o.mat] : mats) if (add(o.k, m)) again = 1; }
    }
  }
  return { items, structs };
}

/** Can the hold do this way with what it can have? */
export function doable(reg, w, have, raw) {
  if (LUCK.has(w.ev)) return false;
  const any = w.any || [], ks = any.length && (!w.k || any.includes(w.k)) ? any : w.k ? [w.k] : [];
  const ms = any.length && !(ks === any) ? any : any.length && w.mat && any.includes(w.mat) ? any : w.mat ? [w.mat] : [];
  switch (w.ev) {
    case 'crafted': case 'masterwork': {
      const made = ks.length && ks !== ms ? ks : [...have.items.keys()];
      return made.some((k) => have.items.has(k) && reg.all('recipe').some((r) => (r.out || []).some((o) => o.k === k)) && (!ms.length || ms.some((m) => have.items.get(k).has(m))));
    }
    case 'built': return !ks.length || ks.some((k) => have.structs.has(k));
    case 'harvested': return !ks.length || ks.some((k) => reg.all('plant').some((p) => p.yield && k in p.yield) && have.items.has(k));
    case 'butchered': return have.structs.has('butcher') && have.items.has('meat');
    case 'mined': case 'oreFound': { const l = ms.length ? ms : ks; return !l.length || l.some((m) => raw.mats.has(m)); }
    default: { const a = ALWAYS[w.ev]; return a === null || (Array.isArray(a) && (!ks.length || ks.some((k) => a.includes(k)))); }
  }
}

const fullDo = (w) => w.by === 'do' && (w.give === undefined || w.give >= 1000);
/** { order: [[tech, way text]], stuck: [tech], alone: [tech with no full way from its own prerequisites only] } */
export function techReach(reg, raw) {
  const techs = reg.all('tech'), known = new Set(techs.filter((t) => t.cost === 0).map((t) => t.id)), start = [...known], order = [];
  for (let again = true; again;) {
    again = false;
    const have = makeable(reg, known, raw);   // one wave: only what was known before it
    const wave = [];
    for (const t of techs) {
      if (known.has(t.id) || !(t.pre || []).every((p) => known.has(p))) continue;
      const w = (t.learn || []).find((x) => fullDo(x) && doable(reg, x, have, raw));
      if (w) wave.push([t.id, w.text]);
    }
    for (const row of wave) { known.add(row[0]); order.push(row); again = true; }
  }
  // stricter: with nothing but its own prerequisites (and what every hold starts with)
  const alone = [];
  for (const t of techs) {
    if (start.includes(t.id)) continue;
    const anc = new Set(start), walk = (id) => { for (const p of (reg.get('tech', id) || {}).pre || []) if (!anc.has(p)) { anc.add(p); walk(p); } };
    walk(t.id); anc.delete(t.id);
    const have = makeable(reg, anc, raw);
    if (!(t.learn || []).some((w) => fullDo(w) && doable(reg, w, have, raw))) alone.push(t.id);
  }
  return { order, stuck: techs.filter((t) => !known.has(t.id)).map((t) => t.id), alone };
}
/** Structures and recipes of a technology that its prerequisites (with it) cannot make: [`tech: id`] (information). */
export function idleUnlocks(reg, raw) {
  const out = [], start = reg.all('tech').filter((t) => t.cost === 0).map((t) => t.id);
  for (const t of reg.all('tech')) {
    const anc = new Set([...start, t.id]), walk = (id) => { for (const p of (reg.get('tech', id) || {}).pre || []) if (!anc.has(p)) { anc.add(p); walk(p); } };
    walk(t.id);
    const have = makeable(reg, anc, raw), mine = reg.all('structure').filter((d) => d.tech === t.id);
    const bad = mine.filter((d) => !have.structs.has(d.id)).map((d) => d.id);
    if (mine.length && bad.length === mine.length) out.push([t.id, 'all', bad]); else if (bad.length) out.push([t.id, 'some', bad]);
  }
  return out;
}
