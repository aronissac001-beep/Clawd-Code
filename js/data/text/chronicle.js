// Chronicle lines (owner G).
// Player-facing templates, kept out of logic for tone editing and translation (doc 13.4).
// {name} placeholders must be listed in vars; no emoji.
export const DATA = {
  text: [
    { id: 'chron_founded', text: '{hold} was founded in {season}, year {year}.', vars: ['hold', 'season', 'year'] },
    { id: 'chron_death', text: '{name} died of {cause}.', vars: ['name', 'cause'] },
    { id: 'chron_masterwork', text: '{maker} made {item}, a masterwork.', vars: ['maker', 'item'] },
    { id: 'chron_fell', text: '{hold} fell. No one was left to hold it. {date}.', vars: ['hold', 'date'] },
    { id: 'chron_recovered', text: 'Recovered from a copy of {date}. The hold had fallen on {fell}.', vars: ['date', 'fell'] },
    { id: 'chron_depth', text: 'The hold learned the depth of the world: the old mountain is real rock above, and there is a world below.', vars: [] },
    { id: 'chron_world', text: 'Year {year}: the hold learned of the wider world.', vars: ['year'] },
    { id: 'chron_birth', text: '{name} was born to {a} and {b}.', vars: ['name', 'a', 'b'] },
    { id: 'chron_grown', text: '{name} came of age.', vars: ['name'] },
    { id: 'chron_life_goal', text: '{name} lived to see it: {goal}.', vars: ['name', 'goal'] },
    { id: 'chron_melancholy', text: '{name} grieved for {dead} and would not be comforted.', vars: ['name', 'dead'] },
    { id: 'chron_memorial', text: '{maker} made {item} in memory of {dead}.', vars: ['maker', 'item', 'dead'] },
    { id: 'chron_grey_artifact', text: '{maker} made {item}, a grim thing no one asked for.', vars: ['maker', 'item'] },
    { id: 'chron_grey_rage', text: '{name} was stopped at a grim work, and raged.', vars: ['name'] },
    { id: 'chron_visitor', text: '{name} the {kind} came {entry} to the {hall}.', vars: ['name', 'kind', 'entry', 'hall'] },
    { id: 'chron_visitor_left', text: '{name} the {kind} went on their way.', vars: ['name', 'kind'] },
    { id: 'chron_petition', text: '{name} the {kind} asked to stay, and stayed.', vars: ['name', 'kind'] },
    { id: 'chron_book', text: '{name} wrote {book} in the library.', vars: ['name', 'book'] },
  ],
};
