// Pacts, war goals and expeditions (EMBERCROWN-CITY.md 7.1, 7.2, 7.6, H23-H25; OWNER G). Read by K
// (js/game/colony/pacts.js: the ladder, tribute and terms; js/game/colony/expeditions.js: squads sent off the map)
// and L (the realm tick: NPC civs end wars with tribute and vassalage, 2.2). Pure data: no I/O, no side effects.
//
// The saved pact record is `s.colony.trade.dip.pacts = [[civ, state, since, terms]]` (7.1, created lazily by K).
// `state` is the INDEX of the row in DATA.pact, so DATA.pact, DATA.wargoal and DATA.expedition are APPEND-ONLY.
//
// pact      `rank` is the place on the ladder war < truce < peace < trade < defence < alliance (0..5); the side pacts
//           (tribute, vassal, liege) have no rank and sit beside the ladder. `needs` are ALL required (an `any` list
//           holds when one of its entries holds); `terms` are what the pact does once made. Keys K reads:
//             needs: warSeasons (at war this many seasons), anyOf: [{ scoreAtMost } | { levyBelowPct }] (either side),
//                    goodwill (at least), coinAxis (the coin ethic axis at least), sharedEnemy, ethicDist (at most),
//                    scale ('town' or better) or cityType, siteSizeMax, travelDaysMax, lostWar, peacePrice, declared, liege,
//                    warEnded, orBeaten (a civ beaten in war qualifies without siteSizeMax, travelDaysMax and goodwill)
//             terms: years, hosts (false: neither side sends hosts), oathBreak [with them, with all] goodwill,
//                    caravans (+ a year), road (drawn on the World map), tariffs, warCall (answer each other's wars),
//                    reliefHost, squadOut, sharedWars, loreTrade, marriage, perSeason ('goods' | 'coin'), levyOnCall,
//                    raidsStop, loyalty { start, weakWatch, lostWar } (a vassal breaks away at 0), tithe, lord,
//                    independence, score (a war keeps a war score), offerAt / askAt (war score bounds for terms)
// wargoal   7.2: `wins` is what the winner takes; `needs` what must be true to name the goal.
// expedition 7.6: squad size `squad` [min, max]; `away` the multiple of travel days the squad is gone; `gain` what a
//           win brings; `score` the war score of a win [low, high] (0 outside a war); `needs` the target it may name.
// WAR_SCORE (7.2) and the TERMS thresholds are read by K; WAR_CAUSES names the causes letters cite.
// Names and wording are original to Embercrown.

const F = Object.freeze;
const row = (r) => F({ ...r, needs: F(r.needs), terms: F(r.terms) });

export const LADDER = F(['war', 'truce', 'peace', 'trade', 'defence', 'alliance']);
export const SIDE_PACTS = F(['tribute', 'vassal', 'liege']);
/** The state every civ starts in (the default pact, 7.1). */
export const DEFAULT_PACT = 'peace';

export const DATA = F({
  pact: F([
    row({ id: 'war', name: 'War', rank: 0, needs: { declared: true }, terms: { hosts: true, score: true, offerAt: 50, askAt: -50 },
      text: 'Open war: hosts march, and a war score is kept until one side asks for terms.' }),
    row({ id: 'truce', name: 'Truce', rank: 1, needs: { warSeasons: 1, anyOf: F([F({ scoreAtMost: -20 }), F({ levyBelowPct: 50 })]) },
      terms: { years: 2, hosts: false, oathBreak: F([-30, -10]) },
      text: 'Two years without hosts. Breaking it is an oath broken, and every civ hears of it.' }),
    row({ id: 'peace', name: 'Peace', rank: 2, needs: { warEnded: true }, terms: { hosts: false },
      text: 'The usual state between neighbours: no pact, no war.' }),
    row({ id: 'trade', name: 'Trade pact', rank: 3, needs: { goodwill: 25, coinAxis: 0 }, terms: { caravans: 1, road: true, tariffs: false },
      text: 'One more caravan a year, a road on the World map and no tariffs.' }),
    row({ id: 'defence', name: 'Defence pact', rank: 4, needs: { goodwill: 40, sharedEnemy: true }, terms: { warCall: true, reliefHost: true, squadOut: true },
      text: 'Each answers the other\'s call to war: their relief host marches to you, and your squad marches to them.' }),
    row({ id: 'alliance', name: 'Alliance', rank: 5, needs: { goodwill: 60, ethicDist: 10 }, terms: { sharedWars: true, loreTrade: true, marriage: true },
      text: 'Shared wars, a trade in lore, and marriages between houses.' }),
    row({ id: 'tribute', name: 'Tribute', rank: null, needs: { anyOf: F([F({ lostWar: true }), F({ peacePrice: true })]) }, terms: { perSeason: 'goods' },
      text: 'Goods or coin each season, paid by the side that lost or that bought its peace.' }),
    row({ id: 'vassal', name: 'Vassal', rank: null,
      needs: { anyOf: F([F({ scale: 'town' }), F({ cityType: 'bulwark' })]), siteSizeMax: 2, travelDaysMax: 8, goodwill: 30, orBeaten: true },
      terms: { perSeason: 'goods', levyOnCall: true, raidsStop: true, loyalty: F({ start: 60, weakWatch: -5, lostWar: -20 }) },
      text: 'A small neighbour serves you: tribute each season and a levy on call. Its loyalty falls if your Watch is weak or you lose a war.' }),
    row({ id: 'liege', name: 'Liege', rank: null, needs: { liege: true }, terms: { tithe: true, levyOnCall: true, lord: true, independence: true },
      text: 'You serve a greater power: its tithe, its levies and its Lord. A strong town may declare itself free.' }),
  ]),
  wargoal: F([
    row({ id: 'humble', name: 'Humble them', needs: {}, terms: { wins: 'tribute' }, text: 'Make them pay tribute each season.' }),
    row({ id: 'takesite', name: 'Take a site', needs: { siteNextToDistrict: true }, terms: { wins: 'site' }, text: 'A region beside one of your districts changes hands.' }),
    row({ id: 'freekin', name: 'Free our kin', needs: { kinHeld: true }, terms: { wins: 'kin' }, text: 'Kin held by them come home.' }),
    row({ id: 'breakliege', name: 'Break the liege', needs: { liege: true, scale: 'town' }, terms: { wins: 'freedom' }, text: 'The liege\'s claim on the hold ends.' }),
    row({ id: 'avenge', name: 'Avenge the fallen', needs: { slainFigure: true }, terms: { wins: 'vengeance' }, text: 'Answer for a figure of ours they slew.' }),
  ]),
  expedition: F([
    row({ id: 'raid', name: 'Raid', needs: { hostile: true }, terms: { squad: F([3, 8]), away: 2, gain: 'loot', score: F([10, 15]) },
      text: 'Strike a hostile site and come back with what can be carried.' }),
    row({ id: 'rescue', name: 'Rescue', needs: { kinHeld: true }, terms: { squad: F([3, 8]), away: 2, gain: 'kin', score: F([10, 20]) },
      text: 'Bring home kin held captive at the site.' }),
    row({ id: 'escort', name: 'Escort', needs: { tradeRoute: true }, terms: { squad: F([3, 6]), away: 2, gain: 'goodwill', score: F([0, 0]) },
      text: 'Guard a caravan on its road; its people remember it.' }),
    row({ id: 'hunt', name: 'Hunt', needs: { beast: true }, terms: { squad: F([4, 8]), away: 2, gain: 'history', score: F([0, 0]) },
      text: 'Track down a great beast near the site. Win or lose, the Annals tell it.' }),
    row({ id: 'demand', name: 'Demand tribute', needs: { weaker: true }, terms: { squad: F([4, 8]), away: 2, gain: 'tribute', score: F([10, 10]) },
      text: 'Stand at a weaker neighbour\'s gate until it agrees to pay.' }),
  ]),
});

export const PACT_INDEX = F(Object.fromEntries(DATA.pact.map((p, i) => [p.id, i])));

/** War score events (7.2), clamped to -100..+100 by K. */
export const WAR_SCORE = F({ raidRepelled: 10, siegeBroken: 25, figureCaptured: 15, expeditionWon: F([10, 20]), districtOverrun: -25, squadLost: -10 });
/** At +offerAt the enemy offers terms; at askAt you are offered terms (letters: accept, counter with tribute, refuse). */
export const TERMS = F({ min: -100, max: 100, offerAt: 50, askAt: -50, choices: F(['accept', 'counter', 'refuse']) });
/** War causes (7.2) a declaration letter may cite. */
export const WAR_CAUSES = F(['oathBroken', 'offence', 'kinMistreated', 'siteTaken', 'titheRefused', 'districtClaim', 'marriageSlight']);
/** Embassy (7.3): goodwill drift a season while a civ keeps an envoy in an Embassy room. Marriage pact (7.5). */
export const EMBASSY = F({ room: 'embassy', gwPerSeason: 2 });
export const MARRIAGE = F({ gw: 15 });

/**
 * Cross-row checks (validate-data, via js/data/schema.js): every pact has needs and terms; the ladder has its six
 * ranks in order; the side pacts have no rank; every war goal and expedition has needs and terms; squads are 3-8.
 * `has(kind, id)` (optional) resolves city types. Returns error strings.
 */
export function pactChecks(D = DATA, has = null) {
  const e = [];
  const nonEmpty = (o) => o && typeof o === 'object' && Object.keys(o).length > 0;
  const ids = new Set();
  for (const kind of ['pact', 'wargoal', 'expedition']) for (const r of D[kind] || []) {
    const w = `${kind} '${r.id}'`;
    if (ids.has(`${kind}:${r.id}`)) e.push(`${w}: duplicate id`);
    ids.add(`${kind}:${r.id}`);
    if (!r.needs || typeof r.needs !== 'object') e.push(`${w}: has no needs`);
    if (!nonEmpty(r.terms)) e.push(`${w}: has no terms`);
    if (!r.name || !r.text) e.push(`${w}: needs a name and a text`);
  }
  for (const p of D.pact || []) if (!nonEmpty(p.needs)) e.push(`pact '${p.id}': has no needs`);
  LADDER.forEach((id, i) => { const p = (D.pact || []).find((r) => r.id === id); if (!p) e.push(`pact '${id}': missing from the ladder`); else if (p.rank !== i) e.push(`pact '${id}': rank must be ${i}`); });
  for (const id of SIDE_PACTS) { const p = (D.pact || []).find((r) => r.id === id); if (!p) e.push(`pact '${id}': missing`); else if (p.rank !== null) e.push(`pact '${id}': a side pact has no rank`); }
  if (!(D.pact || []).some((p) => p.id === DEFAULT_PACT)) e.push(`DEFAULT_PACT '${DEFAULT_PACT}' is not a pact`);
  for (const x of D.expedition || []) {
    const [a, b] = x.terms.squad || [];
    if (!(a >= 3 && b <= 8 && a <= b)) e.push(`expedition '${x.id}': squad must be within 3-8`);
    if (!(x.terms.away >= 1)) e.push(`expedition '${x.id}': away must be at least 1`);
  }
  if (has) for (const p of D.pact || []) for (const n of [p.needs, ...(p.needs.anyOf || [])]) if (n.cityType && !has('citytype', n.cityType)) e.push(`pact '${p.id}': city type '${n.cityType}' does not exist`);
  return e;
}
