// v0.8 MED (docs/FEATURES-v08.md F2; owner MED): the medicine chest and the medicine rows that are not illnesses.
// The illnesses themselves are rows of js/data/needs.js PEOPLE.illness; the tuning is PEOPLE.health; the hospital rule
// is js/data/rooms.js HOSPITAL. Splints and suture kits are the existing items (items.js) and apothecary recipes.
// Read by js/game/people/disease.js, health.js and js/game/work/givers/care.js only while MEDICINE2 is on; the chest
// itself is an ordinary storage construct (medicine only) and the thought is only ever given by the new illness.
export const DATA = {
  structure: [
    { id: 'medchest', name: 'Medicine chest', cat: 'civic', tags: ['civic'], kind: 'construct', size: [1, 1], cost: { wood: 24 }, work: 60, hp: 150,
      band: 'village', tech: 'medicine2', flags: ['storage', 'flammable'], store: { stacks: 2, cats: ['medicine'] }, art: 'struct.strongbox', stage: '2',
      text: 'Holds 50 medicine where the doctors work. With two infirmary beds and a surgery table it makes the room a hospital.' },
  ],
  thought: [
    { id: 'red_rash', label: 'Itching red rash', value: -10, durationH: 24, tags: ['health'], text: 'A rash caught by touch: it itches for days.' },
  ],
};

/** The letter a known contagious illness raises (disease.js), filled with {name}, {ill} and {how}. */
export const MED_LETTER = Object.freeze({
  title: 'Sickness in the hold',
  text: '{name} has {ill}. It spreads {how}. Set a hospital room to Quarantine to keep it in.',
  how: Object.freeze({ room: 'to those who sleep in the same room', touch: 'by touch, when people talk', water: 'from standing water', food: 'in spoilt food' }),
});
