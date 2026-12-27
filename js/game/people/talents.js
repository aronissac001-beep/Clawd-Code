// v0.11.2: the talents at work (owner F). A perk (js/data/perks.js) grants one name; before v0.11.2 most of those names
// were read by nobody, so a colonist could earn "Deadeye" and shoot no better. Each function here answers one question of
// a system that owns the work (speed, yield, quality, a blow) and gives the plain answer for a colonist without the
// talent, with no random draw, so a hold without talents runs exactly as before. The numbers: js/data/talents.js.
//   talentWorkPct(s, col, toil)     percent of the usual work speed (people/skills.js workSpeed)
//   talentMore(s, col, n, name, pct) n, or n and pct percent more when col has the grant (the odd part by a roll)
//   talentQuality(s, col, r, q, roll) a finished piece's quality (work/bills.js, work/engrave.js)
//   strikePct(s, col, foe, w, held)  percent of a blow's harm; volleyHit(s, col) hit points in a hundred
//   shotEvery(col, w, held)          ticks between blows; guardPct(col, held) percent of harm taken
//   dreadOf(s, foe)                  morale a foe loses to a Warcry near it
import { bldById } from '../core/state.js';
import { nextU32 } from '../core/rand.js';
import { structDef } from '../core/content.js';
import { categoryOf } from '../work/items.js';
import { keyId } from '../work/jobs.js';
import { hasGrant } from './perkrules.js';
import { def } from './defs.js';
import { TALENT } from '../../data/talents.js';

const gifted = (col) => !!col && !!col.perks && col.perks.length > 0;
const PROPS = new Set(['prop', 'pillar']);
const isTrap = (d) => !!d && !!d.flags && d.flags.includes('trap');

/** Percent of the usual work speed for a toil (100 without a talent for it). */
export function talentWorkPct(s, col, toil) {
  if (!gifted(col) || !toil || !toil.sk) return 100;
  if (toil.sk === 'art') return (toil.fx === 'eng2carve' || toil.fx === 'engrave') && hasGrant(col, 'chronicle') ? TALENT.engravePct : 100;
  if (toil.sk !== 'construction') return 100;
  const rearm = !!col.job && col.job.type === 'rearm';
  if (!rearm && toil.t !== 'construct') return 100;
  const b = rearm ? bldById(s, keyId(toil.key)) : bldById(s, toil.b), d = b ? structDef(b.def) : null;
  if (!d) return 100;
  if (isTrap(d)) return hasGrant(col, 'trapwright') ? TALENT.trapPct : 100;
  let p = 100;
  if (!rearm && PROPS.has(d.id) && hasGrant(col, 'quickShoring')) p = TALENT.propPct;
  if (!rearm && d.kind !== 'furniture' && hasGrant(col, 'master_builder')) p = Math.max(p, TALENT.buildPct);
  return p;
}

/** n, and `pct` percent more when col has the grant: whole units, the odd part by one roll. */
export function talentMore(s, col, n, name, pct) {
  if (!(n > 0) || !gifted(col) || !hasGrant(col, name)) return n;
  const more = n * pct;
  return n + Math.floor(more / 100) + (more % 100 && nextU32(s, 'main') % 100 < more % 100 ? 1 : 0);
}
const FOOD = new Set(['meals']);
/** What a finished bill puts out: a Reforger's ingots and a Hearth Cook's dishes come out a quarter more. */
export function talentOut(s, col, r, k, n) {
  if (!gifted(col)) return n;
  if (r.skill === 'smithing' && k === 'ingot') return talentMore(s, col, n, 'reforger', TALENT.ingotPct);
  if (r.skill === 'cooking' && FOOD.has(categoryOf(k))) return talentMore(s, col, n, 'hearthCook', TALENT.mealPct);
  return n;
}
/** The quality of a piece: `roll()` is one more try, taken only by those with the talent for that craft. */
export function talentQuality(s, col, skill, q, roll) {
  if (!gifted(col)) return q;
  if ((skill === 'smithing' && hasGrant(col, 'temper')) || (skill === 'masonry' && hasGrant(col, 'stoneCarver')) || (skill === 'engraving' && hasGrant(col, 'chronicle'))) q = Math.max(q, roll());
  if (q === 4 && skill === 'smithing' && hasGrant(col, 'crownsmith') && nextU32(s, 'main') % 100 < TALENT.legendaryPct) q = 5;
  return q;
}

// ---- the fight -------------------------------------------------------------------------------------------------
const TW = 32;
const up = (c) => !c.hp.dead && !c.hp.down;
const elite = (f) => { if (f.nem !== null && f.nem !== undefined) return true; const d = def('raider', f.kind); return !!(f.st && f.st.lead) || (!!d && (d.pts | 0) >= 90); };
/** The living maker of the weapon in col's hands, or null. */
function smithOf(s, col) {
  const w = col.gear && col.gear.slots ? col.gear.slots.weapon : null;
  if (!w || typeof w !== 'object' || w.maker === null || w.maker === undefined) return null;
  for (const c of s.col) if (c.id === w.maker) return c;
  return null;
}
/** Percent of a blow's harm to a foe. */
export function strikePct(s, col, foe, ranged) {
  let p = 100;
  if (gifted(col)) {
    if (!ranged && hasGrant(col, 'duel') && elite(foe)) p = Math.floor((p * TALENT.duelPct) / 100);
    if (ranged && hasGrant(col, 'fire_arrows')) p = Math.floor((p * TALENT.burnArrowPct) / 100);
    if (ranged && hasGrant(col, 'deadeye') && nextU32(s, 'combat') % 100 < TALENT.weakPct) p *= TALENT.weakX;
  }
  const smith = smithOf(s, col);
  if (smith && gifted(smith) && hasGrant(smith, 'ashquencher')) p = Math.floor((p * TALENT.bladePct) / 100);
  return p;
}
/** Points of hit chance an archer has from a Volley Captain on their feet in the same squad. */
export function volleyHit(s, col) {
  if (!col.squad) return 0;
  for (const c of s.col) if (c.squad === col.squad && c.drafted && gifted(c) && up(c) && hasGrant(c, 'volley')) return TALENT.volleyHit;
  return 0;
}
/** Ticks between shots: an Overwatch on a held spot looses sooner. */
export const shotEvery = (col, w, held) => (w.ranged && held && gifted(col) && hasGrant(col, 'overwatch') ? Math.max(6, Math.floor((w.every * TALENT.watchPct) / 100)) : w.every);
/** Percent of a blow's harm that gets through to col. */
export const guardPct = (col, held) => (held && gifted(col) && hasGrant(col, 'shieldwall') ? TALENT.guardPct : 100);
/** Morale a foe loses to the nearest Warcry. */
export function dreadOf(s, foe) {
  for (const c of s.col) {
    if (!gifted(c) || !c.drafted || !up(c) || (c.z | 0) !== (foe.z | 0) || !hasGrant(c, 'warcry')) continue;
    if (Math.abs(c.x - foe.x) <= TALENT.dreadR * TW && Math.abs(c.y - foe.y) <= TALENT.dreadR * TW) return TALENT.dreadPts;
  }
  return 0;
}
