// Item facts for the menus (owner I; v0.7.0 menus pass): what a stack is, its quality and value, what it is for and
// where it is made or used. Read-only over the content registry (items, materials, quality, recipes, structures).
//   qualityOf(q)            { name, value, tone } of a quality index (0 or none: plain, null)
//   itemValue(d, m, q, n)   coins for n units (value is tenths of a coin; material and quality percents applied)
//   itemUse(d)              one plain word for what the item is for (food, a weapon, building stuff ...)
//   madeAt(k)               [{ bench, recipe }] structures whose bills make the kind (benches by name, once each)
//   usedIn(k)               { recipes: [names], builds: [names] } recipes that take the kind, structures that cost it
//   itemSheet(el, it, where) the hero card, the stat tiles and the made / used rows of one stack, for a sheet, and
//                           (v0.8 ENC) "Read in the Guide", which opens the item's Guide article
import { t } from './strings.js';
import { def, all, structDef } from '../game/core/content.js';
import { itemThumb } from './thumbs.js';
import { heroCard, tiles, pill, secHead, irow, openGuideAt, canOpenGuide } from './widgets.js';
import { mixItemName, mixThumb, mixFacts } from './alchui.js';   // v0.10.3 AUI: a stack that carries a mixture

export function qualityOf(q, d = null) {
  // a stack's q indexes the quality rows (1 = Plain); only unique goods (furniture, gear, art) roll one
  if (q === undefined || q === null || (d && !(d.tags || []).includes('unique'))) return null;
  const row = all('quality')[q | 0];
  if (!row) return null;
  return { name: row.name, value: row.value, tone: row.value >= 250 ? 'good' : row.value < 100 ? 'bad' : row.value > 100 ? 'brass' : '' };
}
export function itemValue(d, m, q, n = 1) {
  if (!d) return 0;
  const mat = m ? def('material', m) : null, ql = qualityOf(q, d);
  return Math.round(((d.value || 0) * n * (mat && mat.value ? mat.value : 100) * (ql ? ql.value : 100)) / 100000);
}
const USE_BY_CAT = { meals: 'food', rawfood: 'food', preserved: 'food', drink: 'drink', weapons: 'weapon', armour: 'armour', apparel: 'clothes', tools: 'tool',
  blocks: 'building', wood: 'building', bricks: 'building', ingots: 'metal', ore: 'smelting', fuel: 'fuel', medicine: 'medicine', furniture: 'furniture', parts: 'part', art: 'art', cloth: 'cloth', leather: 'cloth', gems: 'gem', seeds: 'seed' };
// t-keys: mx.use.*
export function itemUse(d) {
  if (!d) return t('mx.use.goods');
  if (d.food) return t(d.food.kind === 'drink' ? 'mx.use.drink' : 'mx.use.food');
  if (d.weapon) return t('mx.use.weapon');
  if (d.wear || d.armour) return t('mx.use.armour');
  const u = USE_BY_CAT[d.cat];
  return u ? t('mx.use.' + u) : (d.tags || []).includes('trade') ? t('mx.use.trade') : t('mx.use.goods');
}
let REC = null;
const recipes = () => { if (!REC) { try { REC = all('recipe'); } catch (_) { REC = []; } } return REC; };
export function madeAt(k) {
  const out = [], seen = new Set();
  for (const r of recipes()) {
    if (!(r.out || []).some((o) => o.k === k)) continue;
    for (const b of r.bench || []) { if (seen.has(b)) continue; seen.add(b); const sd = structDef(b); out.push({ bench: sd ? sd.name : b, id: b, recipe: r.name }); }
  }
  return out;
}
export function usedIn(k, cat) {
  const recs = [], builds = [];
  for (const r of recipes()) if ((r.in || []).some((i) => i.k === k || (cat && i.cat === cat))) recs.push(r.name);
  let ss = [];
  try { ss = all('structure'); } catch (_) { ss = []; }
  for (const sd of ss) { const c = sd.cost || {}; if (Object.keys(c).some((x) => x === k || x.split(':')[0] === k)) builds.push(sd.name); }
  return { recipes: [...new Set(recs)], builds: [...new Set(builds)] };
}
const few = (a, n = 4) => (a.length > n ? `${a.slice(0, n).join(', ')} ${t('mx.andMore', { n: a.length - n })}` : a.join(', '));
/** Fill a sheet with one stack's facts. it: { k, m, n, q }. */
export function itemSheet(el, it, where = null) {
  const d = def('item', it.k) || { name: it.k, id: it.k };
  const mix = mixItemName(it.k, it.m);   // v0.10.3 AUI: 'Flask of healing mist', never its key
  const mat = it.m && !mix ? (def('material', it.m) || { name: it.m }).name : null;
  const ql = qualityOf(it.q, d), n = it.n || 1;
  const chips = [pill(itemUse(d), 'brass')];
  if (ql) chips.push(pill(ql.name, ql.tone));
  if (mat) chips.push(pill(mat));
  el.append(heroCard({ art: (mix && mixThumb(it.k, it.m, 48)) || itemThumb(d, 56, it.m), ic: 'gear', title: mix || d.name, sub: mix ? t('alch.item.stack', { n }) : where || null, chips, text: mix ? null : d.text || null }));
  if (mix) el.append(mixFacts(it.k, it.m));
  el.append(tiles([
    { ic: 'pop', label: t('mx.count'), value: n },
    { ic: 'gold', label: t('mx.value'), value: itemValue(d, it.m, it.q, n), sub: n > 1 ? t('mx.eachCoins', { n: itemValue(d, it.m, it.q, 1) }) : t('mx.coins') },
    { ic: 'crown', label: t('mx.quality'), value: ql ? ql.name : t('mx.plain') },
    d.mass ? { ic: 'stone', label: t('mx.weight'), value: d.mass * n } : null,
  ]));
  const ma = madeAt(it.k), us = usedIn(it.k, d.cat);
  el.append(secHead('hammer', t('mx.madeAndUsed'), { help: t('mx.madeAndUsedHelp'), guide: 'rule.bills' }));
  el.append(irow({ ic: 'hammer', title: t('mx.madeAt'), sub: ma.length ? few(ma.map((x) => x.bench)) : t('mx.notMade') }));
  if (us.recipes.length) el.append(irow({ ic: 'gear', title: t('mx.usedFor'), sub: few(us.recipes) }));
  if (us.builds.length) el.append(irow({ ic: 'house', title: t('mx.builds'), sub: few(us.builds) }));
  if (!us.recipes.length && !us.builds.length) el.append(irow({ ic: 'info', title: t('mx.usedFor'), sub: itemUse(d) }));
  if (d.food && d.food.nutr) el.append(irow({ ic: 'food', title: t('mx.nourishes'), sub: t('mx.nutrition', { n: d.food.nutr }) }));
  if (d.shelfD) el.append(irow({ ic: 'moon', title: t('mx.keeps'), sub: t('mx.keepsDays', { n: d.shelfD }) }));
  // v0.8 W1-SHIP: the gems set into this piece (item field `set`: [[gemMaterial, quality], ...], js/game/work/addons.js)
  if (Array.isArray(it.set) && it.set.length) {
    const gems = it.set.map((g) => { const gm = def('material', g[0]) || { name: g[0] }, gq = qualityOf(g[1]); return (gq ? gq.name + ' ' : '') + gm.name; });
    el.append(irow({ ic: 'gold', title: t('ship.setWith'), sub: t('ship.setWithSub', { gems: gems.join(', ') }) }));
  }
  if (canOpenGuide()) el.append(irow({ ic: 'book', title: t('guide.read'), sub: mix ? t('alch.item.uses') : t('guide.readSub', { name: d.name }), act: 'item-guide', fn: () => openGuideAt(mix ? 'rule.concoctions' : 'item.' + (d.id || it.k)) }));
}

