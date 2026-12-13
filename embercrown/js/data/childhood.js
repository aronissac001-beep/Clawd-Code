// v0.9 KID: children's lives (owner KID; behind CHILD2, js/game/core/flags.js; tests and ?child2=1 force it with
// js/game/people/childhood.js setChild2). Logic: js/game/people/childhood.js (play, lessons, apprentices, upbringing),
// hooks in js/game/people/family.js; art: js/engine/art/children.js; screen words: js/ui/strings-en.js (kid2.*),
// js/ui/childui.js.
//
// Children (under FAMILY.childTo) play when nothing else calls them: with another child, with a toy a toymaker made,
// exploring a safe spot near home, or copying an adult at work. In lesson hours, where a Lesson bench (or the School, or a
// study desk) stands and an elder or a scholar is there to teach, they go to lessons and gain small skill seeds. Teens
// (to FAMILY.teenTo) do light work (hauling, growing, animals) and may be apprenticed to a skilled adult, who passes their
// craft on faster while the two work side by side. When they come of age the childhood leaves its mark: a trait, a small
// head start in a skill and a short "Grew up..." line on their sheet and in the Chronicle.
//
// The Lesson bench row is stage '2' (v0.9.3 ship; it was '4' while CHILD2 was off).
// Original names and text only.

/** Balance. Minutes are game minutes; percents are integers. */
export const CHILD2 = Object.freeze({
  playMin: 60,          // one play job: an hour
  playR: 16,            // a playmate, a toy or an adult to copy within this many tiles (same level)
  snowPack: 24,         // v0.9.3: snow play once the snowpack (SEASONS2) reaches a dusting (SEA2.pack.light)
  snowR: 8,             // v0.9.3: a snow tile under the open sky this far from a parent (or the hold centre) at most
  exploreR: 6,          // exploring: a tile this far from a parent (or the hold centre) at most
  mimicXp: 20,          // copying an adult at work for an hour: XP ticks in that adult's skill
  joyPerPlay: 18,       // joy (whole points) a finished play gives
  // lessons
  schoolFrom: 8, schoolTo: 13,   // lesson hours [from, to)
  lessonMin: 120,       // one lesson: two hours at the bench
  lessonXp: 90,         // XP ticks a child gains from one lesson with a teacher, in the teacher's subject
  teachLore: 4,         // a teacher: Lore at least this ...
  elderAge: 60,         // ... or an elder of this age with any craft skill at elderSkill
  elderSkill: 6,
  teachR: 4,            // the teacher counts as present within this many tiles of the bench
  // apprentices
  masterMin: 8,         // a master needs this skill level
  apprenticePct: 60,    // the apprentice beside the master gains this percent of the master's XP in that skill
  apprenticeR: 6,       // "beside": within this many tiles, same level
  // the marks of a childhood (coming of age)
  playMark: 24,         // finished plays for "played a lot"
  schoolMark: 10,       // lessons for "taught"
  siegeMark: 2,         // days with raiders active on the map
  apprMark: 30,         // days apprenticed for the larger skill head start
  fineTier: 3,          // the home's average tier at or above: a fine home; at 0: a poor one
});

/** Benches that make a place of lessons, best first. */
export const SCHOOL_DEFS = Object.freeze(['school_bench', 'school', 'study']);
/** The toymaker's goods (js/data/recipes.js 'toymaker' rows). */
export const TOYS = Object.freeze(['spintop', 'ragdoll', 'toycart', 'puzzlebox', 'cairnboard', 'kite', 'toysoldiers']);
/** Work a teen may do (the rest stays off until they come of age), plus the master's work while apprenticed. */
export const TEEN_WORK = Object.freeze(['haul', 'grow', 'animals']);
/** Skills that can be taught by a master (crafts and trades; not fighting or talk). */
export const APPRENTICE_SKILLS = Object.freeze(['mining', 'construction', 'woodcraft', 'masonry', 'smithing', 'tailoring', 'cooking',
  'growing', 'animals', 'medicine', 'lore', 'art']);
/** Play kinds (the play toil and its thought). */
export const PLAY_KINDS = Object.freeze(['friends', 'toy', 'explore', 'mimic']);
export const PLAY_THOUGHT = Object.freeze({ friends: 'kid2_played_friends', toy: 'kid2_played_toy', explore: 'kid2_explored', mimic: 'kid2_copied_work', snow: 'kid2_snow', watch: 'kid2_watched' });

/**
 * The marks, in priority order: the first that fits the childhood gives the trait and the line. {teacher}: who taught
 * them most; {master}: who they were apprenticed to. A trait the colonist cannot take (full, or its opposite) is skipped,
 * and the line stands alone.
 */
export const MARKS = Object.freeze([
  Object.freeze({ id: 'lost', trait: 'steady', line: 'Grew up with one parent gone, and learned early to stand alone.' }),
  Object.freeze({ id: 'siege', trait: 'brave', line: 'Grew up behind the walls while raiders came, and never forgot it.' }),
  Object.freeze({ id: 'apprentice', trait: 'hardworking', line: 'Grew up at {master}\'s elbow, learning the trade by hand.' }),
  Object.freeze({ id: 'school', trait: 'quick_learner', line: 'Grew up at {teacher}\'s lessons, always asking why.' }),
  Object.freeze({ id: 'play', trait: 'cheerful', line: 'Grew up running and playing with the other children of the hold.' }),
  Object.freeze({ id: 'fine', trait: 'beauty_lover', line: 'Grew up in a fine home, among good things.' }),
  Object.freeze({ id: 'poor', trait: 'ascetic', line: 'Grew up in a bare room with little to call their own.' }),
  Object.freeze({ id: 'quiet', trait: null, line: 'Grew up quietly in the hold.' }),
]);

export const DATA = {
  structure: [
    { id: 'school_bench', name: 'Lesson bench', cat: 'civic', tags: ['lore'], kind: 'construct', size: [2, 1], cost: { wood: 30 }, work: 60, hp: 150, band: 'camp',
      flags: ['flammable'], art: 'struct.bench', stage: '2',
      text: 'A long bench and a slate. In the morning an elder or a scholar teaches the children here; a teen can be apprenticed to a master instead.' },
  ],
  room: [
    { id: 'schoolroom', name: 'Schoolroom', order: 65, match: { any: ['school_bench'] }, thoughts: [-2, 0, 1, 2, 3, 4],
      text: 'A lesson bench: where the children of the hold are taught.' },
  ],
  thought: [
    { id: 'kid2_played_friends', label: 'Played with friends', value: 3, durationH: 8, tags: ['joy', 'social'], text: 'Games with the other children.' },
    { id: 'kid2_played_toy', label: 'Played with a toy', value: 4, durationH: 8, tags: ['joy'], text: 'A toy from the toymaker.' },
    { id: 'kid2_explored', label: 'Explored the hold', value: 2, durationH: 6, tags: ['joy'], text: 'Poked into every corner near home.' },
    { id: 'kid2_copied_work', label: 'Played at grown-up work', value: 2, durationH: 6, tags: ['joy', 'v_craft'], text: 'Copied an adult at work.' },
    // ---- v0.9.3 ship glue: snow play (SEASONS2) and watching a performance
    { id: 'kid2_snow', label: 'Played in the snow', value: 4, durationH: 8, tags: ['joy'], text: 'Snowballs and snow forts out under the sky.' },
    { id: 'kid2_watched', label: 'Watched a show', value: 3, durationH: 8, tags: ['joy'], text: 'Sat up front for the music and the dancing.' },
    { id: 'kid2_lesson', label: 'Learned something at lessons', value: 3, durationH: 12, tags: ['v_craft'], text: 'A morning of lessons with a teacher.' },
    { id: 'kid2_taught', label: 'Taught the children', value: 3, durationH: 12, tags: ['social', 'v_craft'], text: 'Passed on what they know.' },
    { id: 'kid2_apprentice', label: 'Proud of my apprentice', value: 2, durationH: 24, tags: ['v_craft'], text: 'A teen learns the trade from them.' },
  ],
  text: [
    { id: 'chron_grew_up', text: '{name} came of age. {line}', vars: ['name', 'line'] },
  ],
};
