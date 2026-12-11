// Name tables per ancestry (doc 4.1; EMBERCROWN-WORLD.md 4.6). Data owner G since W4.1. A colonist is
// `first family` (or `first<join>family`), drawn on the 'names' RNG stream. titles: figure title templates
// over {first}, {family} and {place} (world figures; read by the realm code once PEOPLES2 is on). The six new
// peoples' tables are gated with their ancestries. Every name here is original to Embercrown.
const P2 = 'PEOPLES2';
const P3 = 'PEOPLES3';
export const DATA = {
  names: [
    { id: 'human',
      first: ['Bryn', 'Hal', 'Edda', 'Tamsin', 'Oswin', 'Maren', 'Corin', 'Isolde', 'Rook', 'Wenna', 'Aldric', 'Petra', 'Garrow', 'Linnet',
        'Tobin', 'Hester', 'Ewan', 'Saffi', 'Brannoc', 'Ilsa', 'Merrow', 'Cade', 'Rowena', 'Fenwick', 'Juno', 'Ansel', 'Della', 'Quill'],
      family: ['Ashford', 'Wick', 'Marlow', 'Hollins', 'Carrow', 'Thorne', 'Pellam', 'Greaves', 'Dunmore', 'Fallow', 'Briggs', 'Calder',
        'Hearne', 'Tolliver', 'Ravel', 'Sallow', 'Bramwell', 'Coldwater', 'Emberly', 'Rushden'],
      titles: ['{first} {family}', 'Old {first} of {place}', '{first} {family} of {place}'] },
    { id: 'sylvari',
      first: ['Ilwen', 'Saelor', 'Thessa', 'Veyra', 'Oriel', 'Faelan', 'Lirra', 'Callith', 'Nyssa', 'Tavrin', 'Elowen', 'Seren'],
      family: ['Fernhollow', 'Mossgleam', 'Briarleaf', 'Thornwhisper', 'Dewmantle', 'Ashbough', 'Willowmere', 'Hazelglen'],
      titles: ['{first} {family}', '{first} who Keeps {place}', '{first} of the Green Ring'] },
    { id: 'deepforge',
      first: ['Durra', 'Korvin', 'Hesk', 'Bramm', 'Odda', 'Thrain', 'Gisla', 'Varn', 'Holdra', 'Brokk', 'Ysolt', 'Dagny'],
      family: ['Stonebrow', 'Coalvein', 'Deepmantle', 'Ironhand', 'Anvilborn', 'Slatebeard', 'Emberdelve', 'Hammerfall'],
      titles: ['{first} {family}', '{first} of the Long Halls', '{first} {family} of {place}'] },
    { id: 'emberkin',
      first: ['Ruk', 'Szara', 'Grosh', 'Vekka', 'Muro', 'Tazh', 'Orla', 'Krev', 'Zhanna', 'Borak', 'Ishke', 'Durm'],
      family: ['Ashfang', 'Cindermaw', 'Scorchhide', 'Greytusk', 'Smokeborn', 'Kilnheart', 'Charmark', 'Embergrip'],
      titles: ['{first} {family}', '{first} the Unburnt', '{first} {family} of {place}'] },
    // ---- new peoples (4.6) ----
    // Murrow: short round syllables, then a burrow name ("Pob Tumble-of-Fennock").
    { id: 'murrow', gate: P2,
      first: ['Pob', 'Tumm', 'Brin', 'Hobb', 'Pell', 'Rudd', 'Mopp', 'Nubb', 'Wiln', 'Tibb', 'Dorra', 'Bekka', 'Fenna', 'Lobb', 'Mabbet', 'Orrin'],
      family: ['Tumble-of-Fennock', 'Root-of-Barrowmead', 'Down-of-Hollin', 'Burrow-of-Pellsey', 'Mound-of-Tansy', 'Delve-of-Rushby',
        'Hole-of-Marrowdean', 'Sett-of-Brackenlow'],
      titles: ['{first} {family}', 'Grandam {first} of {place}', '{first} of the Deep Sett'] },
    // Tarnfolk: liquid consonants and doubled vowels ("Liira Oomlass").
    { id: 'tarnfolk', gate: P2,
      first: ['Liira', 'Oolo', 'Maarel', 'Neela', 'Ruul', 'Laavi', 'Yool', 'Seerin', 'Wuulo', 'Ileea', 'Oonra', 'Meeli'],
      family: ['Oomlass', 'Weelorn', 'Lummaar', 'Raalun', 'Ooriel', 'Neemur', 'Laarwen', 'Yuulas'],
      titles: ['{first} {family}', '{first} of the Still Water', '{first} {family} of {place}'] },
    // Wendrel: two-part herd names ("Kesh of the Seven Horns").
    { id: 'wendrel', gate: P2,
      first: ['Kesh', 'Darro', 'Ulme', 'Tavik', 'Hesra', 'Brannu', 'Oska', 'Vellen', 'Marrik', 'Siddo', 'Ashko', 'Teyla'],
      family: ['of the Seven Horns', 'of the Grey Mane', 'of the Long Drove', 'of the Salt Track', 'of the High Fold', 'of the Red Fleece',
        'of the Far Pasture', 'of the Nine Bells'],
      titles: ['{first} {family}', '{first} Who Rode to {place}', 'Herd-Elder {first}'] },
    // Kilnfolk: mineral words joined ("Ash-Under-Slate").
    { id: 'kilnfolk', gate: P2, join: '-',
      first: ['Ash', 'Cinder', 'Flint', 'Clinker', 'Slag', 'Char', 'Tuff', 'Scoria', 'Pumice', 'Soot', 'Marl', 'Grit'],
      family: ['Under-Slate', 'Over-Coal', 'Beside-Iron', 'In-Basalt', 'Below-Tin', 'Under-Brick', 'Through-Granite', 'After-Marl'],
      titles: ['{first}-{family}', '{first} the Twice-Fired', '{first} of the Kiln at {place}'] },
    // Lamplost: soft sibilants, then a lantern name ("Siv Low-Lamp").
    { id: 'lamplost', gate: P2,
      first: ['Siv', 'Sessa', 'Hish', 'Sorra', 'Shen', 'Lissa', 'Fess', 'Asse', 'Sule', 'Wisse', 'Hesse', 'Isso'],
      family: ['Low-Lamp', 'Dim-Wick', 'Pale-Glass', 'Still-Flame', 'Cold-Light', 'Moss-Lamp', 'Far-Glow', 'Thin-Wick'],
      titles: ['{first} {family}', '{first} who Walked Below {place}', 'Lamp-Bearer {first}'] },
    // Greyborn: a pilgrim number and a virtue ("Third Patience").
    { id: 'greyborn', gate: P2,
      first: ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Ninth'],
      family: ['Patience', 'Silence', 'Mercy', 'Vigil', 'Ashes', 'Mending', 'Stillness', 'Remembrance'],
      titles: ['{first} {family}', '{first} {family} of the Grey Path', '{first} {family}, Who Returned'] },
    // ---- PEOPLES3 (gate 'PEOPLES3') ----
    // Quillet: clipped, clicking names and a spine-clan ("Tikka Rustquill").
    { id: 'quillet', gate: P3,
      first: ['Tikka', 'Prisk', 'Skeel', 'Nib', 'Quess', 'Rikk', 'Pittle', 'Siska', 'Tesk', 'Kib', 'Sprit', 'Ekka', 'Tissel', 'Brakk'],
      family: ['Rustquill', 'Sandspine', 'Dryprick', 'Ochrespine', 'Dustquill', 'Redback', 'Saltquill', 'Flintspine'],
      titles: ['{first} {family}', 'Burrow-Mother {first}', '{first} who Dug to {place}'] },
    // Ostrel: open vowels, then a running-name ("Kiri Far-Running").
    { id: 'ostrel', gate: P3,
      first: ['Aiyo', 'Kerrin', 'Lio', 'Tavaya', 'Imri', 'Owenna', 'Kiri', 'Yarro', 'Selu', 'Peyo', 'Avi', 'Naru'],
      family: ['Far-Running', 'Wind-Crest', 'Grass-Over', 'Long-Shadow', 'Dust-Feather', 'High-Step', 'Cloud-Follow', 'Reed-Stride'],
      titles: ['{first} {family}', '{first} who Outran the Storm', '{first} {family} of {place}'] },
    // Rillkin: soft river diminutives and a water-place ("Wessel Weirsong").
    { id: 'rillkin', gate: P3,
      first: ['Pip', 'Wessel', 'Ottery', 'Dabb', 'Tansy', 'Plash', 'Merri', 'Skim', 'Nettle', 'Burbel', 'Wren', 'Coble'],
      family: ['Weirsong', 'Racebank', 'Eddyhold', 'Pebblerun', 'Millrace', 'Rushwater', 'Fordling', 'Wadeburn'],
      titles: ['{first} {family}', '{first} of the Long Weir', 'Boat-Elder {first} of {place}'] },
    // Lithen: one resonant tone, then a facet count ("Ohm Sevenfold").
    { id: 'lithen', gate: P3,
      first: ['Ohm', 'Lunn', 'Esk', 'Tyrr', 'Vael', 'Ilm', 'Hoon', 'Sarr', 'Quor', 'Ennu', 'Myrr', 'Aud'],
      family: ['Onefold', 'Threefold', 'Fivefold', 'Sevenfold', 'Ninefold', 'Clearfold', 'Deepfold', 'Lastfold'],
      titles: ['{first} {family}', '{first} who Rang Beneath {place}', 'Elder Facet {first}'] },
    // Corvane: harsh calls, then a cliff name ("Kesk Highperch").
    { id: 'corvane', gate: P3,
      first: ['Kesk', 'Rhoa', 'Tchak', 'Vorra', 'Aska', 'Kreel', 'Hekka', 'Ivra', 'Tolk', 'Quarra', 'Caddo', 'Skarra'],
      family: ['Highperch', 'Cliffcall', 'Windtalon', 'Ledgeborn', 'Stormfeather', 'Greycrag', 'Duskwing', 'Ashfeather'],
      titles: ['{first} {family}', '{first} of the Eyrie at {place}', 'Talon-Elder {first}'] },
  ],
};
