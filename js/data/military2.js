// v0.8 MIL: military depth (docs/FEATURES-v08.md F6; step MIL, wave 3). Owner MIL.
// Logic: js/game/defence/plans.js (defence plans, the alert, siege crews, squad kit and barracks), js/game/animals/war.js
// (war animals), js/game/people/draft.js (section "v0.8 MIL") and js/game/threat/orders.js (the ammo order, drill XP).
// Every rule runs only while MIL2 is on (js/game/core/flags.js; tests and ?mil2=1 force it with defence/plans.js setMil2).
//
// Rows here are new content nothing uses until a player builds or orders it: the kennel and the archery target, the
// crossbow bolt (its own item category, Ammunition, which no trader sells, so no stock roll changes) and its recipe at the
// fletcher's bench, and two Chronicle lines.

/** Balance (F6). */
export const MIL2 = Object.freeze({
  plans: 3, ammoKeep: 20, rangedKeep: 4, warTrainDays: 5, fineBarracksPct: 150,
  handlerMin: 4, warKinds: Object.freeze(['dog', 'wolf', 'pack_wolf']), warFollowR: 2, warFightR: 8, warBiteEvery: 50,
  handlerXp: 120, planRows: 12, planName: 24, stationMax: 16, gateMax: 8,
});

/** Ammunition a squad may keep (kit `ammo`): the item kind each names. Stones are the rough stone of the quarry. */
export const AMMO_KINDS = Object.freeze({ bolt: 'bolt', stone: 'stone' });
/** Squad kit modes. */
export const KIT_MODES = Object.freeze(['melee', 'ranged']);
/** Plan stations a squad can hold, and the civilians' one. */
export const STATION_KINDS = Object.freeze(['muster', 'tower', 'engine', 'gate', 'wall', 'refuge']);
/** Raider tags that mark a siege threat (sappers and breachers) in the plan sheet. */
export const SIEGE_TAGS = Object.freeze(['sapper', 'breach', 'siege']);

export const DATA = {
  structure: [
    { id: 'kennel', name: 'Kennel', cat: 'defence', tags: ['defence'], kind: 'construct', size: [2, 2], cost: { wood: 40 }, work: 120, hp: 300, band: 'hamlet', tech: 'watchtowers',
      flags: ['flammable'], art: 'struct.kennel', stage: '2',
      text: 'A handler with Animals 4 trains a tame dog, wolf or pack wolf here into a war animal in 5 days. It follows its squad into a fight.' },
    { id: 'archery_target', name: 'Archery target', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { wood: 15, cloth: 2 }, work: 30, hp: 80, band: 'hamlet', tech: 'watchtowers',
      flags: ['flammable'], art: 'struct.archery_target', stage: '2',
      text: 'Straw butts on a frame: ranged squads drill here. In a Fine barracks they learn half again as fast.' },
  ],
  itemCat: [
    // a new leaf no trader sells, so bolts never enter a caravan's stock roll
    { id: 'ammunition', name: 'Ammunition', parent: 'materials' },
  ],
  item: [
    { id: 'bolt', name: 'Crossbow bolts', cat: 'ammunition', stack: 50, mass: 1, value: 2, art: 'sword',
      text: 'Short iron-tipped bolts. A ranged squad keeps 20 each, topped up from the stores.' },
  ],
  recipe: [
    { id: 'make_bolts', name: 'Crossbow bolts', bench: ['fletcher'], in: [{ k: 'wood', n: 5 }, { k: 'ingot', mat: 'iron', n: 1 }], out: [{ k: 'bolt', n: 20 }],
      skill: 'woodcraft', work: 40, minSkill: 0, quality: false, tech: 'fletching', xp: 400, stage: '2', text: 'Twenty bolts for a ranged squad.' },
  ],
  text: [
    { id: 'chron_war_trained', text: '{name} finished training as a war {kind}.', vars: ['name', 'kind'] },
    { id: 'chron_plan_raised', text: 'The alert was raised: plan {plan}.', vars: ['plan'] },
  ],
};
