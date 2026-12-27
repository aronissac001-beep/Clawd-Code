// Contract C8 (owner A; reviewers D, I; provisional until the 1a fun review): event names and
// payloads (doc 13.3). The sim calls emit(s, name, data); the controller drains the queue once
// per frame and hands events to FX, audio, the Chronicle and toasts. The sim never reads the
// queue (rt class 'output' in C13), so events cannot affect determinism.

/** Event name -> payload fields (documentation and dev checks). Add new names at the end. */
export const EVENTS = Object.freeze({
  mined: ['i', 'mat', 'ore', 'colId'],
  oreFound: ['i', 'ore'],
  discovery: ['kind', 'i'],
  built: ['bId', 'def'],
  crafted: ['itemId', 'k', 'q', 'colId'],
  masterwork: ['itemId', 'colId'],
  artifact: ['itemId', 'colId', 'name'],
  hauled: ['itemId', 'colId'],
  ate: ['colId', 'k'],
  slept: ['colId', 'bed'],
  broke: ['colId', 'brk'],
  inspired: ['colId', 'kind'],
  emberTouched: ['colId', 'bId'],
  wounded: ['id', 'part', 'kind', 'dmg'],
  downed: ['id'],
  died: ['id', 'cause', 'killer'],
  raidWarn: ['raidId', 'arriveTick'],
  raidStage: ['raidId', 'stage'],
  raidEnd: ['raidId', 'result'],
  nemesis: ['nemId', 'what'],
  fireStart: ['i'],
  caveIn: ['i', 'tiles'],
  tierUp: ['tier'],
  rankUp: ['colId', 'skill', 'lvl'],
  letter: ['letterId', 'kind'],
  caveRumble: ['tiles'],   // support lost: tiles crack and rumble, then collapse (3.4); emitted by world/support.js
  fuelOut: ['bId', 'def'], // a fuelled light (a Great fire, a brazier) burnt its last fuel (Stage 1b); world/fuel.js
  // Stage 2 (named by G's data: research discoveries and deeds; emitted by the systems that do the thing)
  butchered: ['colId', 'k'],         // an animal carcass was butchered (E's cook giver); k = animal kind
  harvested: ['colId', 'k', 'n'],    // a crop or wild plant was harvested (E's grow and chop givers); k = item kind
  tamed: ['colId', 'animId'],        // an animal was tamed (K's animals)
  gemFound: ['i', 'gem'],            // a gem vein was uncovered (B's terrain, like oreFound)
  researched: ['tech'],              // a tech was learned (K's research)
  // Stage W5 (EMBERCROWN-WORLD.md 6.2; emitted by world/weather.js only while CLIMATE2 is on)
  forecast: ['k', 'arrive', 'leave', 'from'], // a storm or blizzard front is forecast (24 h ahead of its arrival)
  lightning: ['i', 'rod'],                    // a strike at tile i; rod = true when a lightning rod took it
  firedamp: ['i', 'cell', 'gas'],             // W5.2 (6.3): a firedamp blast at voxel i in air cell `cell`
  // Stage W6.4a (EMBERCROWN-WORLD.md P2 row 16; emitted by people/creed.js)
  rite: ['creed', 'n', 'kept'],                 // a creed's yearly rite was held; n = faithful present
  creedTalk: ['a', 'b', 'creed', 'converted'],  // two colonists talked creed; converted = b took a's creed
  festival: ['fest', 'q', 'n'],                 // W6.4b: a festival was held; q quality 0-100, n participants
  // v0.9.7 W10-SHIP: water met magma at voxel i (FLUIDS2; world/fluids.js): the main thread's renderer draws a steam puff
  steam: ['i'],
  // v0.10.3 MIX: a wound was tended (work/givers/care.js; people/health.js Ember Hands): learning by doing (Mixtures)
  tended: ['id', 'by'],
  // ---- v0.11 ARC: an arc tower struck (defence/arctower.js): the tower and the foes in turn [[x, y, z]], for the renderer and the sound
  arc: ['b', 'pts'],
});
export const EVENT_NAMES = Object.freeze(Object.keys(EVENTS));

/** Queue an event on s.rt.events. Unknown names throw (they would never reach a subscriber). */
export function emit(s, name, data = null) {
  if (!(name in EVENTS)) throw new Error(`events: unknown event ${name}`);
  const q = s.rt && s.rt.events;
  if (q) q.push({ name, tick: s.tick, data });
}

/** Take every queued event (controller, once per frame). */
export function drain(s) {
  const q = s.rt.events;
  if (!q.length) return [];
  const out = q.slice();
  q.length = 0;
  return out;
}

// ---- Subscriptions (UI side; the sim never subscribes) ---------------------------------------
const subs = new Map();
export function on(name, fn) {
  if (name !== '*' && !(name in EVENTS)) throw new Error(`events: unknown event ${name}`);
  if (!subs.has(name)) subs.set(name, []);
  subs.get(name).push(fn);
  return () => { const l = subs.get(name); const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
}
/** Drain and dispatch to subscribers; returns the drained list. */
export function dispatch(s) {
  const evs = drain(s);
  for (const e of evs) {
    const l = subs.get(e.name); if (l) for (const fn of l) fn(e);
    const all = subs.get('*'); if (all) for (const fn of all) fn(e);
  }
  return evs;
}
