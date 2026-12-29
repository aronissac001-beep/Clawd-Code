// Animals: farm stock, wild game, beasts and cave creatures (doc 6.5, 9.2; owner G, logic K).
// speed is an integer percent of colonist speed; tame is the Animals level needed to tame;
// pts is the threat cost when the animal comes as a hostile.
// Stage 2 (14.8 rows G and K): the farm four (hen, goat, sheep, ox), game (deer, hare, boar), the
// wolf, and the cave beetle and spider. Art: animal.<id> keys from D; until D registers one, a
// registered look stands in (sheep and ox the goat, boar the wolf...).
export const DATA = {
  animal: [
    { id: 'hen', name: 'Hen', kind: 'farm', hp: 15, speed: 90, size: 1, tame: 0, products: [{ k: 'egg', n: 1, everyD: 1 }], butcher: { meat: 4, bone: 1 }, art: 'animal.hen',
      text: 'Lays an egg a day. Fenced in a pasture with a little feed, a few hens keep a kitchen in eggs.' },
    { id: 'goat', name: 'Goat', kind: 'farm', hp: 45, speed: 100, size: 2, tame: 2, products: [{ k: 'milk', n: 8, everyD: 1 }], butcher: { meat: 30, hide: 1, bone: 4, tallow: 2 }, art: 'animal.goat',
      text: 'Milk every day, from an animal that lives on almost any land. Often the first herd a hold keeps.' },
    { id: 'wolf', name: 'Wolf', kind: 'beast', hp: 60, speed: 130, size: 2, tame: 8, hostile: true, pts: 25, butcher: { meat: 25, pelt: 1, bone: 4 }, art: 'animal.wolf',
      text: 'A wolf hunts people as readily as deer. A patient handler can tame one, and a tame wolf can be trained for war.' },
    // ---- Stage 2 ----
    { id: 'sheep', name: 'Sheep', kind: 'farm', hp: 40, speed: 90, size: 2, tame: 2, products: [{ k: 'wool', n: 20, everyD: 10 }], butcher: { meat: 30, hide: 1, bone: 4, tallow: 3 }, art: 'animal.goat',
      text: 'Shorn of a thick fleece every ten days: the start of warm clothes. Easy to tame and slow to wander.' },
    { id: 'ox', name: 'Ox', kind: 'farm', hp: 120, speed: 80, size: 3, tame: 5, butcher: { meat: 80, hide: 2, bone: 10, tallow: 6 }, art: 'animal.goat',
      text: 'Strong, slow and calm. Harnessed to the plough it works the fields faster. A great deal of meat, if it comes to that.' },
    { id: 'deer', name: 'Deer', kind: 'wild', hp: 50, speed: 140, size: 2, butcher: { meat: 40, pelt: 1, bone: 5, tallow: 2 }, art: 'animal.goat',
      text: 'Wild game that runs at the first arrow. Meat, a pelt and bone for the hunter who gets close. It cannot be tamed.' },
    { id: 'hare', name: 'Hare', kind: 'wild', hp: 10, speed: 150, size: 1, butcher: { meat: 5, pelt: 1 }, art: 'animal.hen',
      text: 'Quick, small and everywhere. Little meat on one, but the pelt is warm.' },
    { id: 'boar', name: 'Boar', kind: 'wild', hp: 80, speed: 110, size: 2, tame: 10, pts: 20, butcher: { meat: 45, pelt: 1, bone: 5, tallow: 4 }, art: 'animal.wolf',
      text: 'Good eating, and it knows it: a wounded boar turns on the hunter. Send somebody who can fight.' },
    { id: 'beetle', name: 'Glowbeetle', kind: 'cave', hp: 25, speed: 80, size: 1, tame: 4, butcher: { meat: 8, bone: 2 }, art: 'animal.hen',
      text: 'A slow, harmless beetle of the first caverns, faintly lit from inside. It is easily tamed.' },
    { id: 'spider', name: 'Cave spider', kind: 'cave', hp: 55, speed: 120, size: 2, tame: 12, hostile: true, pts: 30, products: [{ k: 'silk', n: 10, everyD: 5 }], butcher: { meat: 10 }, art: 'animal.wolf',
      text: 'It hunts by touch in the dark of the caverns. Hard to tame, but a tame one is milked of its silk every five days.' },
    // ---- Stage Z2.7 (EMBERCROWN-FORTRESS.md 2.10): the cavern fauna of the Glowcap Hollows and the Sunless Mere. They
    // live at their dens (the pristine dormant rows) and never leave their cavern (js/game/animals/caverns.js). The
    // beetle row above is the glowbeetle (tameable light). Blindfish keep to pools and shallows; the shellback yields its
    // shell plates (since the Z2 switch).
    { id: 'great_spider', name: 'Great spider', kind: 'cave', hp: 140, speed: 110, size: 3, tame: 16, hostile: true, pts: 80, products: [{ k: 'silk', n: 20, everyD: 5 }], butcher: { meat: 24, bone: 4 },
      text: 'As big as a cart, and it waits in the deepest webs. Only a master handler could tame one; it spins twice the silk.' },
    { id: 'blindfish', name: 'Blindfish', kind: 'cave', hp: 8, speed: 90, size: 1, butcher: { fish: 3 },
      text: 'A pale fish of the underground pools that has no use for eyes. Food for a hold that has dug too deep to farm.' },
    { id: 'mire_leech', name: 'Mire leech', kind: 'cave', hp: 20, speed: 70, size: 1, hostile: true, pts: 10, butcher: { meat: 2 },
      text: 'It lies in the shallows of the Sunless Mere and fastens on whatever wades past. Stay on the shore.' },
    { id: 'shellback', name: 'Shellback', kind: 'cave', hp: 110, speed: 70, size: 2, tame: 9, pts: 40, butcher: { meat: 20, bone: 4, shell: 4 },
      text: 'An armoured giant of the Sunless Mere, peaceful until it is struck. Its shell makes armour.' },
    // ---- W6.1 (EMBERCROWN-WORLD.md 5 P2 row 11; append only): stock and the wild life of the region biomes. Wild
    // groups come in by BIOME_FAUNA below (js/game/animals/spawn.js); realm-less holds keep the Greenvale weights.
    // Farm kinds come with starts, traders and migrants; the beehive and the cave cricket swarm never walk in from the
    // edge (a hive is bought or built; the swarm belongs to the caverns).
    { id: 'longhorn', name: 'Longhorn', kind: 'farm', hp: 130, speed: 80, size: 3, tame: 5, products: [{ k: 'milk', n: 10, everyD: 1 }], butcher: { meat: 85, hide: 2, bone: 10, tallow: 6 },
      text: 'Milk every day and more meat than any other herd animal. It can also be harnessed to the plough.' },
    { id: 'mule', name: 'Mule', kind: 'farm', hp: 90, speed: 100, size: 3, tame: 4, butcher: { meat: 50, hide: 1, bone: 6, tallow: 2 },
      text: 'Sure-footed and stubborn. As a pack animal it helps the haulers carry heavy loads.' },
    { id: 'dog', name: 'Dog', kind: 'farm', hp: 40, speed: 140, size: 1, tame: 3, butcher: { meat: 8, hide: 1, bone: 2 },
      text: 'Kept as a pet it cheers its owner; as a guard it barks when an enemy comes near. It can be trained for war.' },
    { id: 'cat', name: 'Cat', kind: 'farm', hp: 15, speed: 130, size: 1, tame: 2, butcher: { meat: 2, bone: 1 },
      text: 'Kept as a pet it cheers its owner, and it keeps vermin away from the food in any room it sleeps in.' },
    { id: 'beehive', name: 'Bee hive', kind: 'farm', hp: 20, speed: 10, size: 1, tame: 3, products: [{ k: 'honey', n: 4, everyD: 5 }, { k: 'beeswax', n: 2, everyD: 10 }], butcher: { honey: 3, beeswax: 2 },
      text: 'Bees that need no feed: honey every five days and beeswax every ten. Set them in a pasture and leave them to it.' },
    { id: 'heron', name: 'Heron', kind: 'wild', hp: 12, speed: 140, size: 1, butcher: { meat: 4, bone: 1 },
      text: 'A grey fisher standing on one leg at the water\'s edge. Shy, and hardly worth an arrow.' },
    { id: 'ash_beetle', name: 'Ash beetle', kind: 'wild', hp: 30, speed: 70, size: 1, tame: 5, butcher: { meat: 6, shell: 1 },
      text: 'A heavy beetle of the burnt lands, slow enough to catch by hand. Its shell is worth more than its meat.' },
    { id: 'tundra_elk', name: 'Tundra elk', kind: 'wild', hp: 110, speed: 120, size: 3, tame: 9, butcher: { meat: 70, pelt: 2, bone: 8, tallow: 4 },
      text: 'A great deer of the cold country: a week of meat, two pelts and more bone than one hunter can carry.' },
    { id: 'steppe_pony', name: 'Steppe pony', kind: 'wild', hp: 70, speed: 150, size: 2, tame: 5, butcher: { meat: 40, hide: 1, bone: 5, tallow: 2 },
      text: 'A quick, hardy pony that runs in small bands. Tamed, it carries loads for the haulers.' },
    { id: 'mere_eel', name: 'Mere eel', kind: 'wild', hp: 10, speed: 80, size: 1, butcher: { fish: 3 },
      text: 'A long black eel of the shallows and reed beds. It counts as fish in the kitchen.' },
    { id: 'moor_grouse', name: 'Moor grouse', kind: 'wild', hp: 8, speed: 120, size: 1, butcher: { meat: 3, bone: 1 },
      text: 'A small brown bird that bursts out of the heather underfoot. A mouthful of meat.' },
    { id: 'fen_toad', name: 'Fen toad', kind: 'wild', hp: 6, speed: 70, size: 1, butcher: { meat: 1 },
      text: 'A fat toad with a voice like a door. There is one bite of meat on it, and nobody asks for a second.' },
    { id: 'cave_cricket', name: 'Cave cricket swarm', kind: 'cave', hp: 20, speed: 110, size: 1, butcher: { meat: 2 },
      text: 'A pale, clicking cloud of crickets. Harmless, and there is more noise in it than food.' },
    { id: 'salt_lizard', name: 'Salt lizard', kind: 'wild', hp: 18, speed: 110, size: 1, butcher: { meat: 4, hide: 1 },
      text: 'It suns itself on the salt and is gone before you see it move. The hide makes good leather.' },
    { id: 'rock_goat', name: 'Rock goat', kind: 'wild', hp: 50, speed: 120, size: 2, tame: 4, products: [{ k: 'milk', n: 6, everyD: 1 }], butcher: { meat: 28, hide: 1, bone: 4, tallow: 2 },
      text: 'The wild goat of the high crags. Tamed it gives a little less milk than its cousins below, and it is never cold.' },
    { id: 'pack_wolf', name: 'Pack wolf', kind: 'beast', hp: 65, speed: 135, size: 2, tame: 9, hostile: true, pts: 25, butcher: { meat: 25, pelt: 1, bone: 4 },
      text: 'A northern wolf that never hunts alone: see one, and count to four. The best of all war beasts, if you can tame it.' },
    { id: 'marsh_boar', name: 'Marsh boar', kind: 'wild', hp: 90, speed: 105, size: 2, tame: 10, pts: 22, butcher: { meat: 50, pelt: 1, bone: 5, tallow: 4 },
      text: 'Bigger and worse-tempered than the forest boar, and it charges when it is hurt. A great deal of meat.' },
    { id: 'hawk', name: 'Hawk', kind: 'wild', hp: 10, speed: 160, size: 1, tame: 6, butcher: { meat: 2, bone: 1 },
      text: 'A hunter of the open sky. It troubles nobody but the hares.' },
    // ---- v0.8 CAV (exploring the caverns; docs/FEATURES-v08.md F8; append only): the life of the Hollow Reach (Cavern
    // III), shipped from its dormant dens while CAVERNS2 is on (js/game/animals/caverns.js DEN). Gloom hounds hunt in
    // packs by sound; grey bats are harmless but a swarm flying past a colonist gives a small fright (world/ruins.js).
    { id: 'gloom_hound', name: 'Gloom hound', kind: 'cave', hp: 70, speed: 135, size: 2, tame: 14, hostile: true, pts: 30, butcher: { meat: 14, pelt: 1, bone: 3 },
      text: 'A lean, grey-furred hunter of the Reach with wide ears and milky eyes. It hunts in packs by sound, so a quiet tread and a lit hall keep it off.' },
    { id: 'grey_bat', name: 'Grey bat', kind: 'cave', hp: 6, speed: 160, size: 1, butcher: { meat: 1 },
      text: 'Small ash-grey bats that roost in the Reach in their hundreds. Harmless, but a swarm boiling past in the dark startles anyone.' },
  ],
};

/**
 * W6.1: the wild life of each region biome (js/data/realm/biomes.js ids), read by js/game/animals/spawn.js.
 *   own    the biome's own animals (the region card and the test read it; every id is a DATA.animal row)
 *   first  the kinds of the first herds on the hold's first animal tick (a random group follows)
 *   wild   [id, weight]: the kind of each later group from the edge
 * Greenvale is today's table exactly, so a greenvale region spawns as a realm-less hold does.
 */
export const BIOME_FAUNA = Object.freeze({
  greenvale: { own: ['deer', 'hare', 'boar'], first: ['goat', 'deer'], wild: [['deer', 26], ['hare', 18], ['goat', 18], ['hen', 12], ['sheep', 12], ['boar', 8], ['wolf', 6]] },
  elderwood: { own: ['deer', 'marsh_boar', 'hawk', 'boar'], first: ['goat', 'deer'], wild: [['deer', 24], ['hare', 14], ['boar', 12], ['goat', 10], ['hen', 8], ['marsh_boar', 6], ['hawk', 6], ['sheep', 6], ['wolf', 6]] },
  ruins: { own: ['hare', 'wolf', 'hawk'], first: ['goat', 'deer'], wild: [['hare', 18], ['deer', 16], ['goat', 14], ['boar', 10], ['wolf', 10], ['hen', 8], ['hawk', 6]] },
  ashlands: { own: ['ash_beetle', 'salt_lizard', 'hawk'], first: ['goat', 'ash_beetle'], wild: [['ash_beetle', 22], ['goat', 16], ['salt_lizard', 14], ['hare', 12], ['deer', 10], ['hen', 8], ['boar', 6], ['hawk', 6]] },
  fen: { own: ['heron', 'fen_toad', 'mere_eel', 'marsh_boar'], first: ['goat', 'deer'], wild: [['deer', 16], ['heron', 14], ['fen_toad', 12], ['mere_eel', 12], ['marsh_boar', 10], ['hare', 10], ['goat', 10], ['hen', 8], ['wolf', 4]] },
  moor: { own: ['moor_grouse', 'steppe_pony', 'rock_goat'], first: ['sheep', 'steppe_pony'], wild: [['moor_grouse', 18], ['sheep', 16], ['hare', 14], ['steppe_pony', 12], ['deer', 12], ['rock_goat', 10], ['hawk', 6], ['wolf', 6]] },
  taiga: { own: ['tundra_elk', 'pack_wolf', 'hare'], first: ['goat', 'tundra_elk'], wild: [['deer', 18], ['hare', 18], ['tundra_elk', 16], ['goat', 10], ['boar', 8], ['pack_wolf', 6], ['hen', 6], ['wolf', 4]] },
  tundra: { own: ['tundra_elk', 'pack_wolf', 'rock_goat'], first: ['goat', 'tundra_elk'], wild: [['tundra_elk', 24], ['hare', 22], ['goat', 10], ['sheep', 10], ['rock_goat', 10], ['pack_wolf', 6]] },
  saltflat: { own: ['salt_lizard', 'steppe_pony', 'hawk'], first: ['goat', 'steppe_pony'], wild: [['salt_lizard', 22], ['goat', 16], ['hare', 16], ['steppe_pony', 14], ['hawk', 8], ['hen', 8], ['ash_beetle', 6]] },
  redscar: { own: ['rock_goat', 'salt_lizard', 'ash_beetle'], first: ['goat', 'rock_goat'], wild: [['rock_goat', 20], ['salt_lizard', 16], ['hare', 14], ['goat', 12], ['deer', 10], ['ash_beetle', 8], ['hawk', 8], ['boar', 6]] },
  shore: { own: ['heron', 'mere_eel', 'hen'], first: ['goat', 'deer'], wild: [['heron', 18], ['mere_eel', 14], ['hare', 14], ['goat', 14], ['hen', 12], ['deer', 12], ['sheep', 10]] },
  highcrag: { own: ['rock_goat', 'hawk', 'moor_grouse', 'tundra_elk'], first: ['goat', 'rock_goat'], wild: [['rock_goat', 24], ['moor_grouse', 14], ['hare', 14], ['goat', 12], ['hawk', 10], ['tundra_elk', 10], ['wolf', 6]] },
});
