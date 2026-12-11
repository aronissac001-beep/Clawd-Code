// Artifact names and subjects (4.5 Ember-touched) (owner G).
// Player-facing templates, kept out of logic for tone editing and translation (doc 13.4).
// {name} placeholders must be listed in vars; no emoji.
// v0.8 NOB (docs/FEATURES-v08.md F7; NOB owns this file in wave 3): the art2_* rows name a strange mood's Legendary
// artifact (a first half and a second half, by hash) and describe it: its make and materials, an image from a Chronicle
// line of this hold, and its maker (js/game/people/seizures.js artName / artDescription, while NOBLES2 is on).
export const DATA = {
  text: [
    { id: 'art_name', variants: ['Ironmourn', 'Coalheart', 'Lastlight', 'Stillwater', 'Emberfall'] },
    { id: 'art_subject', text: '{item} made the season {event}.', vars: ['item', 'event'] },
    // ---- v0.8 NOB (strange moods) ----
    { id: 'art2_first', variants: ['Iron', 'Stone', 'Deep', 'Ash', 'Cinder', 'Frost', 'Long', 'Grey', 'Bright', 'Root', 'Storm', 'Still', 'Red', 'Under', 'Star', 'Salt'] },
    { id: 'art2_second', variants: ['song', 'mourn', 'ward', 'heart', 'fall', 'keep', 'vow', 'crown', 'light', 'oath', 'brand', 'mantle', 'reach', 'bell', 'tide', 'watch'] },
    { id: 'art2_desc', text: 'A Legendary {item} of {mats}, made by {maker} of {hold} in year {year}.', vars: ['item', 'mats', 'maker', 'hold', 'year'] },
    { id: 'art2_image', variants: ['On it is an image of the day when {event}', 'Its face shows the time when {event}', 'Worked into it is the tale of how {event}'], vars: ['event'] },
    { id: 'art2_noimage', variants: ['On it is an image of the hold\'s first fire', 'Its face shows the founders at the gate', 'Worked into it is the shape of the mountain'] },
    { id: 'art2_grief', text: 'It is made in memory of {dead}.', vars: ['dead'] },
  ],
};
