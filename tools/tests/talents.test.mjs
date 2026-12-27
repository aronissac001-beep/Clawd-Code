// v0.11.2: every talent does what its text says. Found by reading: 21 of the 33 perks granted a name that no rule read,
// so a colonist who earned Deadeye or Salvager got a toast, a Chronicle line and nothing else.
// Oracle: the perk rows' own text (js/data/perks.js) and the numbers in js/data/talents.js; for each talent the same
// deed is done by a colonist with it and one without.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { tick } from '../../js/game/core/sim.js';
import { CONTENT } from '../../js/data/index.js';
import { TALENT } from '../../js/data/talents.js';
import { workSpeed } from '../../js/game/people/skills.js';
import { tendQuality, tend, needsTending, RETEND_H } from '../../js/game/people/health.js';
import { bannerHolds } from '../../js/game/people/draft.js';
import { talentOut, talentQuality, talentMore, strikePct, volleyHit, shotEvery, guardPct, dreadOf } from '../../js/game/people/talents.js';
import { refundOf } from '../../js/game/work/construct.js';
import { tameChancePermille, tryTame, wary } from '../../js/game/animals/tame.js';
import { envoyPct } from '../../js/game/colony/trade.js';
import { spawn, forEachItem } from '../../js/game/work/items.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
function hold(seed = 'talents') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Talent Hold' });
  s.st.queue.length = 0;
  for (const c of s.col) { c.perks = []; c.traits = []; }
  return s;
}
const lvl = (c, skill, n) => { c.sk[SKILL_IDS.indexOf(skill)][0] = n; };
const mean = (n, fn) => { let a = 0; for (let k = 0; k < n; k++) a += fn(); return a / n; };

test('every name a perk grants is read by the rules', () => {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(join(ROOT, 'js/game'));
  const src = files.filter((f) => !f.endsWith('people/perks.js')).map((f) => readFileSync(f, 'utf8')).join('\n') + readFileSync(join(ROOT, 'js/game/people/perks.js'), 'utf8').split('PERK_HOOKS')[0];
  for (const p of CONTENT.all('perk')) {
    const name = p.grants.rule || p.grants.toil || p.grants.recipe;
    assert.ok(new RegExp(`(hasGrant|withGrant|talentMore)\\([^\\n]*'${name}'`).test(src), `${p.name}: nothing reads '${name}'`);
    assert.ok(p.text.length <= 110 && !/[^\x20-\x7e]/.test(p.text), `${p.name}: a short plain text`);
  }
});

test('building talents: props, structures and traps go up faster; a Salvager gets everything back', () => {
  const s = hold(), c = s.col[0];
  c.job = { type: 'construct', target: 'bld:0' };
  const at = (def, perk) => { c.perks = perk ? [perk] : []; s.bld[900] = { id: 900, def, st: 'frame', x: 5, y: 5, z: 0 }; const v = workSpeed(s, c, { t: 'construct', b: 900, sk: 'construction' }); s.bld.length = Math.min(s.bld.length, 900); return v; };
  for (const [def, perk, pct] of [['prop', 'quick_shoring', TALENT.propPct], ['wall', 'master_builder', TALENT.buildPct], ['spiketrap', 'trapwright', TALENT.trapPct]]) {
    const a = at(def, null), b = at(def, perk);
    assert.ok(Math.abs(b * 100 - a * pct) <= 100, `${perk}: ${a} -> ${b}`);
  }
  assert.equal(at('wall', 'quick_shoring'), at('wall', null), 'a wall is no prop');
  const wall = { id: 1, def: 'wall', mat: 'wood', q: 0 }, n = (r) => r.reduce((k, x) => k + x[3], 0);
  assert.ok(n(refundOf(wall, TALENT.refundPct)) >= 2 * n(refundOf(wall)), 'all of it, not half');
});

test('hands that bring in more: ingots, meals, harvests and ore, a quarter on the average, and nothing without the talent', () => {
  const s = hold(), c = s.col[0], R = (id) => CONTENT.get('recipe', id);
  for (const [perk, rec, k, n] of [['reforger', 'smelt_iron', 'ingot', 8], ['hearth_cook', 'simple_meal', 'meal', 1]]) {
    c.perks = [];
    assert.equal(talentOut(s, c, R(rec), k, n), n);
    c.perks = [perk];
    const m = mean(2000, () => talentOut(s, c, R(rec), k, n));
    assert.ok(Math.abs(m / n - 1.25) < 0.04, `${perk}: ${m} of ${n}`);
  }
  c.perks = ['hearth_cook'];
  assert.equal(talentOut(s, c, R('ferment_ale'), 'ale', 6), 6, 'ale is no meal');
  c.perks = ['graft_hand', 'heartdelver'];
  assert.equal(talentMore(s, c, 8, 'graft', TALENT.cropPct), 10);
  assert.equal(talentMore(s, c, 4, 'heartdelver', TALENT.orePct), 5);
});

test('finer work: a second try for the smith, the stone carver and the chronicler; a Crownsmith makes Legendary pieces', () => {
  const s = hold(), c = s.col[0];
  assert.equal(talentQuality(s, c, 'smithing', 2, () => assert.fail('no second try without the talent')), 2);
  for (const [perk, skill] of [['temperer', 'smithing'], ['stone_carver', 'masonry'], ['chronicler', 'engraving']]) {
    c.perks = [perk];
    assert.equal(talentQuality(s, c, skill, 2, () => 3), 3, `${perk}: the better one`);
    assert.equal(talentQuality(s, c, skill, 2, () => 1), 2, `${perk}: never worse`);
    assert.equal(talentQuality(s, c, 'tailoring', 2, () => 5), 2, `${perk}: its own craft only`);
  }
  c.perks = ['crownsmith'];
  const top = mean(3000, () => (talentQuality(s, c, 'smithing', 4, () => 0) === 5 ? 1 : 0));
  assert.ok(Math.abs(top - 0.33) < 0.04, `Legendary ${top}`);
  assert.equal(talentQuality(s, c, 'smithing', 3, () => 0), 3);
});

test('the fight: harder blows, quicker and surer shots, a held guard, foes that lose heart, banners that hold', () => {
  const s = hold(), [a, b] = s.col, foe = { kind: 'reaver', x: a.x + 64, y: a.y, z: a.z, nem: null, st: {} };
  const bow = { ranged: true, every: 40 }, sword = { ranged: false, every: 24 };
  assert.equal(strikePct(s, a, foe, true), 100);
  a.perks = ['fire_arrows'];
  assert.equal(strikePct(s, a, foe, true), TALENT.burnArrowPct); assert.equal(strikePct(s, a, foe, false), 100);
  a.perks = ['duelist'];
  assert.equal(strikePct(s, a, foe, false), 100); assert.equal(strikePct(s, a, { ...foe, nem: 3 }, false), TALENT.duelPct);
  a.perks = ['deadeye'];
  const m = mean(3000, () => strikePct(s, a, foe, true));
  assert.ok(Math.abs(m - 140) < 6, `one in five for three times the harm: ${m}`);
  a.perks = []; b.perks = ['ashquencher'];
  a.gear = { ...(a.gear || {}), slots: { weapon: { k: 'sword', m: 'iron', q: 2, n: 1, maker: b.id } } };
  assert.equal(strikePct(s, a, foe, false), TALENT.bladePct);
  a.perks = ['overwatch'];
  assert.equal(shotEvery(a, bow, true), 30); assert.equal(shotEvery(a, bow, false), 40); assert.equal(shotEvery(a, sword, true), 24);
  a.perks = ['shieldwall'];
  assert.equal(guardPct(a, true), TALENT.guardPct); assert.equal(guardPct(a, false), 100);
  a.perks = []; b.perks = ['volley_captain']; a.squad = 1; b.squad = 1; b.drafted = true;
  assert.equal(volleyHit(s, a), TALENT.volleyHit); b.squad = 2; assert.equal(volleyHit(s, a), 0);
  b.perks = ['warcry']; b.x = foe.x; b.y = foe.y; b.z = foe.z;
  assert.equal(dreadOf(s, foe), TALENT.dreadPts); b.x += 32 * 7; assert.equal(dreadOf(s, foe), 0);
  b.perks = []; a.drafted = true;
  s.bld[901] = { id: 901, def: 'banner', st: 'done', x: Math.floor(a.x / 32), y: Math.floor(a.y / 32), z: a.z | 0 };
  assert.equal(bannerHolds(s, a), false, 'no Banner-maker in the hold');
  b.perks = ['banner_maker'];
  assert.equal(bannerHolds(s, a), true);
});

test('care, beasts and bargains', () => {
  const s = hold(), [d, p] = s.col;
  lvl(d, 'medicine', 5);
  const base = tendQuality(s, d, p, 'bandage');
  d.perks = ['field_surgeon'];
  assert.equal(tendQuality(s, d, p, 'bandage'), base + TALENT.fieldTend);
  d.perks = []; p.hp.taint = 5000; tend(s, d, p, null, 60);
  const good = 5000 - p.hp.taint;
  assert.equal(good, 300, 'good care takes 3 points off');
  d.perks = ['taintbreaker']; p.hp.taint = 5000; tend(s, d, p, null, 60);
  assert.equal(5000 - p.hp.taint, good + TALENT.taintPer * 100);
  const wolf = { id: 1, kind: 'wolf', x: 0, y: 0, z: 0, tame: false, st: {} };
  lvl(d, 'animals', 10); d.perks = [];
  const plain = tameChancePermille(d, wolf);
  d.perks = ['beast_friend'];
  assert.ok(tameChancePermille(d, wolf) >= Math.min(950, plain + TALENT.tamePermille));
  lvl(d, 'animals', CONTENT.get('animal', 'wolf').tame);
  for (let k = 0; k < 40 && !wolf.tame; k++) { tryTame(s, d, wolf); assert.equal(wary(s, wolf), false, 'never scared off'); }
  d.perks = []; const e = envoyPct(s); d.perks = ['silver_tongue'];
  assert.equal(envoyPct(s), e + TALENT.bargainPct);
});

test('a lingering patient is tended in rounds of RETEND_H hours, not without a pause', () => {
  const s = hold('tend-rounds'), p = s.col[0];
  for (let k = 0; k < 2; k++) spawn(s, 'salve', null, 0, 20, Math.floor(p.x / 32) + 1, Math.floor(p.y / 32) + k, { z: p.z | 0 });
  p.hp.wounds.push({ part: 1, kind: 'cut', dmg: 12, bleed: 0, tended: 40, infected: 60, infx: 6000, rolled: 1, age: 20000, lt: s.tick });
  const left = () => { let n = 0; forEachItem(s, (it) => { if (it.k === 'salve') n += it.n; }); return n; };
  const had = left();
  assert.ok(needsTending(p, s.tick));
  for (let k = 0; k < 24 * TICKS_PER_HOUR; k++) { s.st.queue.length = 0; tick(s); }
  const used = had - left();
  assert.ok(used >= 1 && used <= 24 / RETEND_H + 2, `${used} salves in a day (39 in half a day before)`);
});
