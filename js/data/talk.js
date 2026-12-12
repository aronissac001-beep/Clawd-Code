// v0.8 SOC: colonists talk to each other, and their thoughts are visible (step SOC). Owner SOC.
// Logic: js/game/people/talk.js (who talks, what about, what it does), js/game/people/social.js (the hourly slot calls it
// in place of the old chat while TALK2 is on), js/game/people/mood.js (a thought may carry its cause). UI:
// js/ui/thoughtsui.js (the Thoughts and Relations tabs, the Recent talk feed), js/engine/render/bubbles.js (the pixel
// speech bubbles). Every rule runs only while TALK2 is on (js/game/core/flags.js; tests and ?talk2=1 force it with
// people/talk.js setTalk2). Screen words (causes, topics, kinds) live in js/ui/strings-en.js (talk2.*).

/** Balance. Ticks are sim ticks (600 a game hour). */
export const TALK2 = Object.freeze({
  // v0.8.8: talk was rare (about one a day in a small hold): colonists now look six times an hour, talk again after
  // three quarters of an hour, find a partner a little further off, and one at rest may talk to one at work nearby;
  // tickMax bounds the talks of one tick (the cost at 200 colonists)
  everyTicks: 60,       // each colonist looks for someone to talk to once in this many ticks (staggered by id)
  coolTicks: 360,       // ... and not again until this long after their last talk
  restR: 6,             // tiles apart for two colonists at rest (idle, eating, at joy, drinking, warming at a fire)
  workR: 3,             // tiles apart for two colonists working side by side (or one at rest beside one at work)
  tickMax: 2,           // at most this many talks start in one tick
  startPermille: 650,   // chance a meeting turns into a talk (x the starter's sociability and drink percents)
  workPct: 50,          // ... halved while working
  logMax: 40,           // the hold's recent talk feed (newest last)
  saidMax: 400,         // pairs remembered with their last words (the oldest are dropped)
  upsetMood: 30,        // a colonist under this mood (or grieving) may be comforted
  flirtOp: 20,          // opinion needed to flirt
  teachGap: 4,          // a teacher is this many levels above the learner, and at least teachMin
  teachMin: 5,
  teachXp: 400,         // XP ticks the learner gains
  gossipOp: 30,         // a third colonist talked about is felt at least this strongly
  gossipShift: 3,       // ... and the listener's opinion of them moves this far
  bubbleTicks: 180,     // how long a speech bubble shows (about three seconds at normal speed)
  // v0.8.8: hard words stay modest and do not feed on themselves. A colonist who carries a fresh grievance (an argument,
  // an insult or an insult spree's cruel words) is slow to start another quarrel (calmPct of the weight) and quick to
  // make peace (calmReconcile more weight); a pair already at coldOp or worse moves only half as far on hard words.
  calmPct: 50,
  calmReconcile: 0,
  coldOp: -30,
  // ---- v0.8 W6-SHIP glue: the tavern and the dining hall are where people talk ----
  venuePct: 160,        // two at rest in a Tavern or Dining hall room start a talk this percent as often
  venueOp: 1,           // ... and a warm talk there adds this much more to the pair's opinion
});

/**
 * The kinds of talk, in a fixed order (the index is saved). w: base weight (talk.js adds the situation); op: the pair's
 * opinion change [min, max]; a / b: the starter's and the listener's thought; bubble: the icon over each head.
 */
export const TALK_KINDS = Object.freeze([
  Object.freeze({ id: 'chat', w: 30, op: [1, 4], a: 'talk_chat', b: 'talk_chat', bubble: 'chat', joy: true }),
  Object.freeze({ id: 'joke', w: 12, op: [2, 5], a: 'talk_joke', b: 'talk_joke', bubble: 'laugh', joy: true }),
  Object.freeze({ id: 'story', w: 8, op: [2, 4], a: 'talk_story', b: 'talk_story', bubble: 'chat', joy: true }),
  Object.freeze({ id: 'shop', w: 0, op: [3, 5], a: 'talk_shop', b: 'talk_shop', bubble: 'teach', joy: true }),
  Object.freeze({ id: 'comfort', w: 0, op: [4, 7], a: 'talk_comforter', b: 'talk_comforted', bubble: 'comfort', joy: true }),
  Object.freeze({ id: 'argue', w: 3, op: [-6, -3], a: 'talk_argued', b: 'talk_argued', bubble: 'anger', joy: false }),
  Object.freeze({ id: 'insult', w: 0, op: [-9, -5], a: null, b: 'talk_insulted', bubble: 'anger', joy: false }),
  Object.freeze({ id: 'flirt', w: 0, op: [4, 7], a: 'talk_flirted', b: 'talk_flirted', bubble: 'heart', joy: true }),
  Object.freeze({ id: 'reconcile', w: 0, op: [6, 10], a: 'talk_reconciled', b: 'talk_reconciled', bubble: 'comfort', joy: true }),
  Object.freeze({ id: 'teach', w: 0, op: [2, 4], a: 'talk_taught', b: 'talk_learned', bubble: 'teach', joy: false }),
  Object.freeze({ id: 'gossip', w: 0, op: [1, 3], a: 'talk_gossip', b: 'talk_gossip', bubble: 'chat', joy: true }),
  Object.freeze({ id: 'rebuff', w: 0, op: [-3, -1], a: 'talk_rebuffed', b: null, bubble: 'anger', joy: false }),   // a flirt turned down
]);
export const TALK_KIND_IDS = Object.freeze(TALK_KINDS.map((k) => k.id));
/** The six bubble icons (js/engine/render/bubbles.js draws them). */
export const BUBBLES = Object.freeze(['chat', 'laugh', 'anger', 'heart', 'comfort', 'teach']);

/** Topics, in a fixed order (the index is saved; words in strings-en talk2.topic.<id>). */
export const TOPICS = Object.freeze(['work', 'mines', 'building', 'wood', 'stone', 'forge', 'cloth', 'food', 'fields', 'beasts',
  'healing', 'fighting', 'people', 'books', 'art', 'faith', 'weather', 'old_days', 'family', 'drink', 'the_dark']);
/** A colonist's best skill gives the topic of shop talk and of most of their words. */
export const SKILL_TOPIC = Object.freeze({ mining: 'mines', construction: 'building', woodcraft: 'wood', masonry: 'stone', smithing: 'forge',
  tailoring: 'cloth', cooking: 'food', growing: 'fields', animals: 'beasts', medicine: 'healing', melee: 'fighting', archery: 'fighting',
  social: 'people', lore: 'books', art: 'art' });
/** Small-talk topics picked by hash for a chat, a joke or a story. */
export const IDLE_TOPICS = Object.freeze(['weather', 'old_days', 'family', 'food', 'work', 'drink', 'the_dark']);
/** Thoughts that mark someone as grieving (a friend may comfort them). */
export const GRIEF_THOUGHTS = Object.freeze(['friend_died', 'lover_died', 'kin_died', 'colonist_died']);
/** v0.8.8: thoughts of a fresh grievance (TALK2.calmPct): the holder is slow to quarrel again. */
export const GRUDGE_THOUGHTS = Object.freeze(['talk_argued', 'talk_insulted', 'insulted']);

export const DATA = {
  thought: [
    { id: 'talk_chat', label: 'A good chat', value: 2, durationH: 6, stack: { max: 3, decay: 50 }, tags: ['social'] },
    { id: 'talk_joke', label: 'Shared a laugh', value: 3, durationH: 6, stack: { max: 3, decay: 50 }, tags: ['social'] },
    { id: 'talk_story', label: 'Heard a good story', value: 3, durationH: 8, tags: ['social'] },
    { id: 'talk_shop', label: 'Talked shop', value: 2, durationH: 8, tags: ['social', 'v_craft'] },
    { id: 'talk_comforted', label: 'Was comforted', value: 6, durationH: 24, tags: ['social'] },
    { id: 'talk_comforter', label: 'Comforted someone', value: 2, durationH: 12, tags: ['social', 'v_kin'] },
    { id: 'talk_argued', label: 'Had an argument', value: -2, durationH: 8, stack: { max: 2, decay: 50 }, tags: ['social'] },
    { id: 'talk_insulted', label: 'Was insulted', value: -3, durationH: 12, stack: { max: 2, decay: 50 }, tags: ['social'] },
    { id: 'talk_flirted', label: 'A sweet word', value: 4, durationH: 12, tags: ['social'] },
    { id: 'talk_rebuffed', label: 'Turned down', value: -2, durationH: 12, tags: ['social'] },
    { id: 'talk_reconciled', label: 'Made peace', value: 3, durationH: 24, tags: ['social'] },
    { id: 'talk_taught', label: 'Taught a little', value: 2, durationH: 12, tags: ['social', 'v_craft'] },
    { id: 'talk_learned', label: 'Learned something', value: 2, durationH: 12, tags: ['social', 'v_craft'] },
    { id: 'talk_gossip', label: 'Traded gossip', value: 1, durationH: 6, tags: ['social'] },
  ],
};
