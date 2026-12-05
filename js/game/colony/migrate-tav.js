// Old taverns convert (docs/TAVERN.md 5 "Old taverns convert"; step T.6). Owner K. Registered in core/state.js's
// sub-record migration list (flag TAVERN, T.6) when this module is imported; idempotent.
//
// A hold made before stage T keeps its taverns as plain halls (visitors.js hallsOf 'tavern'). On load with TAVERN on,
// and only while s.colony.tav is absent:
//   - every room hallsOf reports as 'tavern' becomes a location (room order; the first TAV.maxLocs): a generated name
//     (hash32(seed, 'tav', 'name', id), as defineLoc), tier Taproom, default rules, renown 0, or TAV_MIG.shellRenown
//     when the room holds a Tavern shell ('tavern') or a Skald's stage ('stage'); its kegs are synced (none yet);
//   - the legacy visitors at that hall bind to it (v.loc): a bench (room -1), no road (src/path empty, why null), and
//     their petition state kept: a pending petition letter becomes the guest's request (v.req = its id; the letter keeps
//     its id, text and choices, gains data { req: 'work', buttons: ['yes', 'notnow'] } so the `request` command and the
//     Guests tab answer it, and its kind becomes 'tavpet', whose handler is answerPetition plus req -2); a refused or
//     answered one is req -2, a not-yet-asked one req -1 (the request rules of 2.7 then apply);
//   - keeper: with a tap stand (a brewery serving the tavern), the colonist with the best Social who holds no office is
//     proposed in a one-time choice letter (k 'tavkeeper'); nobody is assigned silently;
//   - drink in stores is already stock until the first keg (tavern.js pour falls back to the stores);
//   - old visitRec.marks (bare artifact ids) are read as 'wa' keys by their readers (visitors.js markKeys); not rewritten;
//   - a hold with no tavern hall gets no record and is not touched (its hash is unchanged).
// Determinism: no rng draw (names by hash32 as defineLoc), integer arithmetic, rooms and visitors in id order.
import { registerSubMigration } from '../core/state.js';
import { hash32 } from '../core/rand.js';
import { roomInfo } from '../world/rooms.js';
import { level } from '../people/skills.js';
import { benchHasRule } from '../work/addons.js';
import { sendLetter, fillText, onChoice } from '../threat/letters.js';
import { TAV, tavernName } from '../../data/tavern.js';
import { tavRec, ensureTav, defaultRules, syncKegs, setPost, locById } from './tavern.js';
import { hallsOf, visitorsOf, visitorById, answerPetition } from './visitors.js';
import { officeOf } from './offices.js';

export const TAV_MIG = Object.freeze({
  shellRenown: 60, shells: Object.freeze(['tavern', 'stage']),
  keeperTitle: 'Your tavern needs a keeper',
  keeperText: '{tavern} has no one behind the tap. {name} has the surest tongue in the hold and holds no office. Shall {name} keep the tavern?',
  keeperChoices: Object.freeze(['Yes', 'Not now']), keeperHours: 48,
});
const seedOf = (s) => (s.seed >>> 0) || 1;
const alive = (c) => !!c && !c.hp.dead && !c.gone;

/** The old tavern halls a migration would convert: [{ room, first }] in room order, at most TAV.maxLocs. */
export const oldTaverns = (s) => hallsOf(s).filter((h) => h.id === 'tavern').slice(0, TAV.maxLocs);

const tapStand = (s) => s.bld.some((b) => b && b.st === 'done' && b.def === 'brewery' && benchHasRule(s, b, 'tavernService'));
/** The colonist the keeper letter proposes: best Social, an adult holding no office, lowest id on a tie; or null. */
export function keeperPick(s) {
  let best = null, bl = -1;
  for (const c of s.col) {
    if (!alive(c) || c.hp.down || (c.age !== undefined && c.age < 18) || officeOf(s, c.id)) continue;
    const l = level(c, 'social');
    if (l > bl || (l === bl && c.id < best.id)) { best = c; bl = l; }
  }
  return best;
}

/** Convert the old taverns (sub-record migration 'tav'). Returns true when it changed s. */
export function migrateTav(s) {
  if (!s || !s.colony || tavRec(s) || !s.rt || !s.rt.room) return false;
  const halls = oldTaverns(s);
  if (!halls.length) return false;
  const t = ensureTav(s);
  for (const h of halls) {
    const id = t.seq++;
    const info = roomInfo(s, h.room);
    const shell = !!info && info.contents.some((bid) => { const b = s.bld[bid]; return !!b && b.st === 'done' && TAV_MIG.shells.includes(b.def); });
    const loc = { id, kind: 'tav', name: tavernName(hash32(seedOf(s), 'tav', 'name', id)), at: h.first, closed: false,
      rules: defaultRules(), keeper: null, perf: [], rooms: [], renown: shell ? TAV_MIG.shellRenown : 0, tier: 0, night: -1, kegs: [], sv: 0, bd: -1, dry: -1 };
    t.locs.push(loc);
    syncKegs(s, loc);
    for (const v of visitorsOf(s)) {
      if (v.loc !== undefined || v.hall !== 'tavern' || (s.rt.room[v.at] | 0) !== h.room) continue;
      bindGuest(s, v, loc);
    }
  }
  // a legacy tavern visitor whose hall is not among the converted rooms (a 4th tavern) binds to the first location
  for (const v of visitorsOf(s)) if (v.loc === undefined && v.hall === 'tavern') bindGuest(s, v, t.locs[0]);
  if (tapStand(s)) {
    const c = keeperPick(s), loc = t.locs[0];
    if (c) sendLetter(s, 'choice', { title: TAV_MIG.keeperTitle, text: fillText(TAV_MIG.keeperText, { tavern: loc.name, name: c.name }),
      choices: TAV_MIG.keeperChoices.slice(), deflt: 1, hours: TAV_MIG.keeperHours, data: { k: 'tavkeeper', loc: loc.id, colId: c.id } });
  }
  return true;
}

function bindGuest(s, v, loc) {
  v.loc = loc.id; v.at = loc.at; v.room = -1;
  v.src = []; v.path = []; v.why = null; v.site = null; v.civ = null; v.tier = 0; v.told = null; v.heard = [];
  const l = Number.isInteger(v.asked) && v.asked >= 0 ? (s.st.letters || []).find((x) => x.id === v.asked) : null;
  if (l && l.data && l.data.k === 'petition') {
    l.data.k = 'tavpet'; l.data.req = 'work'; l.data.buttons = ['yes', 'notnow'];
    v.req = l.id;
  } else v.req = v.asked === -1 ? -1 : -2;
}

// a converted petition: the old answer, then the guest's request is done (stays: they joined; refused: they may go)
onChoice('tavpet', (s, l, choice) => {
  answerPetition(s, l.data.visitorId, choice === 0);
  const v = visitorById(s, l.data.visitorId);
  if (v) v.req = -2;
});
onChoice('tavkeeper', (s, l, choice) => { if (choice === 0 && locById(s, l.data.loc)) setPost(s, l.data.loc, 'keeper', l.data.colId, true); });

registerSubMigration('tav', migrateTav, { flag: 'TAVERN', order: 50 });
