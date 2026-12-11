// City name grammar per people (EMBERCROWN-CITY.md 5.8, 6.3, H22; step C5.1). Owner G; read by M (js/game/city/*) once
// CITYTYPE is on: the people with the largest share names new districts and the city (style follows the leading people
// after RULES.styleDays, js/data/city/citytypes.js). Every word here is original to Embercrown.
//   id      an ancestry id (one row per people; the six new peoples are gated with their ancestries)
//   a, b    name parts: a base name is a + b ("Brackwell"); each part one capitalised syllable group
//   pats    city name patterns over {a}, {b} and {base}
//   district  district name patterns over {base} (the city's base name)
const P2 = 'PEOPLES2';
const P3 = 'PEOPLES3';
export const DATA = {
  cityName: [
    { id: 'human', a: ['Brack', 'Hollin', 'Marl', 'Ash', 'Calder', 'Fen', 'Wick', 'Thorn'], b: ['well', 'ford', 'stead', 'mere', 'bury', 'combe', 'leigh', 'gate'],
      pats: ['{a}{b}', '{base} Market', 'Upper {base}'], district: ['{base} Under', 'Low {base}', 'New {base}', '{base} by the Gate'] },
    { id: 'sylvari', a: ['Thessel', 'Ylra', 'Wenn', 'Siola', 'Alder', 'Fernu', 'Lirra', 'Moss'], b: ['glade', 'thorn', 'rill', 'wend', 'hollow', 'brake', 'shade', 'bower'],
      pats: ['{a}{b}', 'the Green of {base}', '{base} Ring'], district: ['{base} Deeprooted', 'Far {base}', '{base} of the Saplings', 'Under-{base}'] },
    { id: 'deepforge', a: ['Durr', 'Kell', 'Brom', 'Grund', 'Thrak', 'Orm', 'Varr', 'Hask'], b: ['delve', 'hold', 'anvil', 'mund', 'deep', 'karr', 'stane', 'hewn'],
      pats: ['{a}{b}', 'the Halls of {base}', '{base} Deep'], district: ['{base} Lower Halls', '{base} Seventh Cut', 'Nether {base}', '{base} of the New Seam'] },
    { id: 'emberkin', a: ['Cind', 'Pyre', 'Ashk', 'Scor', 'Brann', 'Vell', 'Kael', 'Sear'], b: ['brand', 'hearth', 'flare', 'kiln', 'char', 'wrath', 'glow', 'spark'],
      pats: ['{a}{b}', '{base} Burning', 'the Fires of {base}'], district: ['{base} Ashward', 'High {base}', '{base} Second Flame', '{base} Under Smoke'] },
    { id: 'murrow', gate: P2, a: ['Burr', 'Tumm', 'Delf', 'Pudd', 'Morr', 'Nobb', 'Hubb', 'Wirr'], b: ['sett', 'burrow', 'warren', 'nook', 'den', 'holt', 'delf', 'run'],
      pats: ['{a}{b}', 'the Warrens of {base}', '{base} Sett'], district: ['{base} Back-Runs', 'Deep {base}', '{base} New Holes', '{base} Under the Hill'] },
    { id: 'tarnfolk', gate: P2, a: ['Tarn', 'Mirl', 'Sedge', 'Lowe', 'Wade', 'Eelm', 'Rush', 'Pell'], b: ['water', 'pool', 'mire', 'lake', 'reed', 'staithe', 'mere', 'wash'],
      pats: ['{a}{b}', '{base} Landing', 'the Still of {base}'], district: ['{base} Far Shore', '{base} on the Piles', 'Shallow {base}', '{base} Reedside'] },
    { id: 'wendrel', gate: P2, a: ['Wend', 'Harr', 'Stall', 'Ryde', 'Gall', 'Mare', 'Torv', 'Sken'], b: ['ride', 'garth', 'fold', 'paddock', 'wold', 'run', 'hoof', 'march'],
      pats: ['{a}{b}', '{base} Horse-Fair', 'the Folds of {base}'], district: ['{base} Outer Fold', 'East {base}', '{base} Long Paddock', '{base} Over the Ridge'] },
    { id: 'lamplost', gate: P2, a: ['Glim', 'Wane', 'Dusk', 'Lume', 'Faro', 'Shiel', 'Mote', 'Ebb'], b: ['lamp', 'wick', 'hollow', 'gleam', 'rest', 'beacon', 'shelter', 'lantern'],
      pats: ['{a}{b}', 'the Lamps of {base}', '{base} Refuge'], district: ['{base} Last Light', '{base} Below the Lamps', 'Lesser {base}', '{base} Waystation'] },
    { id: 'kilnfolk', gate: P2, a: ['Kiln', 'Fett', 'Clay', 'Shard', 'Glaze', 'Tile', 'Pott', 'Slipp'], b: ['fire', 'yard', 'oven', 'bake', 'crock', 'mould', 'wheel', 'ware'],
      pats: ['{a}{b}', '{base} Kilns', 'the Yards of {base}'], district: ['{base} Second Kiln', 'Clayside {base}', '{base} Lowyards', '{base} by the Pits'] },
    { id: 'greyborn', gate: P2, a: ['Grey', 'Cairn', 'Hush', 'Sallow', 'Pale', 'Still', 'Ward', 'Vigil'], b: ['watch', 'rest', 'cairn', 'barrow', 'keep', 'stone', 'lea', 'hush'],
      pats: ['{a}{b}', 'the Quiet of {base}', '{base} Barrows'], district: ['{base} Lower Cairns', '{base} Grey Ward', 'Old {base}', '{base} of the Long Rest'] },
    // PEOPLES3 (gate 'PEOPLES3')
    { id: 'quillet', gate: P3, a: ['Skee', 'Prisk', 'Tess', 'Rusk', 'Dun', 'Quill', 'Sker', 'Brack'], b: ['burrow', 'gallery', 'spine', 'run', 'holt', 'dig', 'mound', 'shaft'],
      pats: ['{a}{b}', 'the Galleries of {base}', '{base} Diggings'], district: ['{base} Lower Galleries', 'Dry {base}', '{base} New Shafts', '{base} Under the Sand'] },
    { id: 'ostrel', gate: P3, a: ['Aiy', 'Lio', 'Tava', 'Kerr', 'Selu', 'Imr', 'Naru', 'Owe'], b: ['stride', 'reach', 'plain', 'crest', 'wind', 'grass', 'camp', 'field'],
      pats: ['{a}{b}', '{base} Gathering', 'the Long Camp of {base}'], district: ['{base} Far Camp', 'Windward {base}', '{base} of the Tall Grass', 'Low {base}'] },
    { id: 'rillkin', gate: P3, a: ['Rill', 'Weir', 'Eddy', 'Plash', 'Race', 'Wade', 'Brook', 'Coble'], b: ['weir', 'staithe', 'bank', 'run', 'pool', 'ford', 'mill', 'reach'],
      pats: ['{a}{b}', '{base} Landing', 'the Weirs of {base}'], district: ['{base} Downstream', '{base} Millside', 'Upper {base}', '{base} by the Race'] },
    { id: 'lithen', gate: P3, a: ['Ohm', 'Lunn', 'Vael', 'Quor', 'Esk', 'Myrr', 'Hoon', 'Tyrr'], b: ['geode', 'spar', 'facet', 'vein', 'prism', 'hollow', 'glint', 'lode'],
      pats: ['{a}{b}', 'the Lattice of {base}', '{base} Resonance'], district: ['{base} Inner Facet', '{base} Deep Spar', 'Clear {base}', '{base} of the Long Vein'] },
    { id: 'corvane', gate: P3, a: ['Kesk', 'Rho', 'Vorr', 'Ask', 'Kreel', 'Hek', 'Ivr', 'Tolk'], b: ['crag', 'perch', 'eyrie', 'ledge', 'scar', 'cliff', 'roost', 'spire'],
      pats: ['{a}{b}', 'the Eyries of {base}', '{base} Heights'], district: ['{base} High Ledges', '{base} Windward', 'Lower {base}', '{base} Under the Roost'] },
  ],
};
