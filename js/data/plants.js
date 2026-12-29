// Plants: trees, bushes, crops and wild plants (doc 3.2 step 7, 6.5; OWNER B).
// The value in the `plant` tile layer is the index in DATA.plant plus 1 (0 = none), so this list is
// APPEND-ONLY (the layer is saved).
// `growth` (tile layer) runs 0-255: 255 is mature (choppable / harvestable); days = days to mature.
// Yields are the full-grown amounts; a younger plant yields growth / 255 of them (rounded down,
// at least 1 once half grown).
// Stage 1a: the two trees and hearthroot. Stage 2 (G's food chain, 6.5): berry bushes (wild, they
// regrow after picking), grain, greens and flax (sown in grow zones), healing herbs (wild and sown)
// and glowcaps (a cave mushroom sown underground in the dark). minTemp: growth stops below it, and an
// annual crop dies of frost WORLD.weather.frostKillBelow degrees under it (plants.js).
export const DATA = {
  plant: [
    { id: 'oak', name: 'Oak', kind: 'tree', days: 30, yield: { wood: 25 }, minTemp: 0, sow: false, art: 'plant.oak',
      text: 'The common tree of the green lands. Slow to grow and good for a lot of wood.' },
    { id: 'pine', name: 'Pine', kind: 'tree', days: 26, yield: { wood: 20 }, minTemp: -10, sow: false, art: 'plant.pine',
      text: 'Grows where the oak cannot: it stands ten degrees of frost. A little less wood for a little less time.' },
    { id: 'hearthroot', name: 'Hearthroot', kind: 'crop', days: 6, yield: { hearthroot: 10 }, minTemp: 0, sow: true, art: 'plant.hearthroot',
      text: 'A plain, reliable root that is ready in six days. Eat it raw if you must; cook it if you can.' },
    // Stage 2 (append only)
    { id: 'berry', name: 'Berry bush', kind: 'bush', days: 8, yield: { berries: 8 }, minTemp: 0, sow: false, perennial: true, art: 'plant.berry',
      text: 'A wild bush that fruits again and again. Pick it for food in the first days, before any field is ripe.' },
    { id: 'grain', name: 'Grain', kind: 'crop', days: 10, yield: { grain: 12 }, minTemp: 4, sow: true,
      text: 'The staple of a settled hold: flour and bread, porridge, and ale from the same sack. It wants warm days.' },
    { id: 'greens', name: 'Greens', kind: 'crop', days: 5, yield: { greens: 8 }, minTemp: 2, sow: true,
      text: 'The quickest crop there is, five days from seed to basket. Good in the pot, and it spoils soon.' },
    { id: 'flax', name: 'Flax', kind: 'crop', days: 9, yield: { flax: 8 }, minTemp: 4, sow: true,
      text: 'Fibre for the loom. The first cloth of most holds, and their first bandages, come from a flax field.' },
    { id: 'herb', name: 'Healing herb', kind: 'wild', days: 8, yield: { herbs: 4 }, minTemp: 2, sow: true,
      text: 'The healer\'s plant. It grows wild in the meadows, and it can be sown to keep the infirmary stocked.' },
    { id: 'glowcap', name: 'Glowcap', kind: 'wild', days: 7, yield: { glowcap: 6 }, minTemp: 4, sow: true, underground: true, dark: true,
      text: 'A cave mushroom that shines a little and grows only in the dark. Food for a hold under the mountain.' },
    // Stage Z2.7 (EMBERCROWN-FORTRESS.md 2.10, 3.7; append only): the cavern flora of the Glowcap Hollows and the
    // Sunless Mere. `underground` plants need no light and grow (and are sown) on cave loam (plants.js caveLoam).
    // Greyshank is the giant grey fungus of Cavern I: felled like a tree, it yields shankwood (plants.js CAVE.mat
    // until the plant schema has `mat`). Mere-reed is the Mere's cloth fibre (flax until a reed item exists);
    // shore lichen glows faintly on the Mere's shores (light 1 once light.js reads plant light).
    { id: 'greyshank', name: 'Greyshank', kind: 'tree', days: 24, yield: { wood: 18 }, minTemp: 2, sow: false, underground: true,
      text: 'A grey fungus as tall as a tree. It is felled like one, for the pale wood called shankwood.' },
    { id: 'merereed', name: 'Mere-reed', kind: 'wild', days: 9, yield: { flax: 6 }, minTemp: 2, sow: true, underground: true, perennial: true,
      text: 'The reed of the Sunless Mere. It is cut for fibre and grows back by itself.' },
    { id: 'lichen', name: 'Shore lichen', kind: 'wild', days: 12, yield: { herbs: 1 }, minTemp: 0, sow: false, underground: true, perennial: true,
      text: 'A dim blue crust on the shores of the Mere, scraped off for medicine. It returns slowly.' },
    // Z2 switch (append only): dimroot, the Mere's brewing tuber, a cave crop
    { id: 'dimroot', name: 'Dimroot', kind: 'crop', days: 8, yield: { dimroot: 10 }, minTemp: 2, sow: true, underground: true,
      text: 'A sour tuber of the caves. Hardly food, but it brews well, and it needs no sun.' },
    // W6.1 (EMBERCROWN-WORLD.md 5 P2 row 10; append only): the plants of the region biomes. Trees and wild plants are
    // placed once on a region hold by js/game/world/plants.js seedBiomeFlora from BIOME_FLORA below; realm-less holds
    // never get them from the map (their sowable crops show in the grow list like any crop). The dye crops (woad, madder)
    // feed W6.2a's dyer; hops yield herbs until W6.2b's brewer items exist.
    { id: 'birch', name: 'Birch', kind: 'tree', days: 22, yield: { wood: 16 }, minTemp: -12, sow: false,
      text: 'A pale tree of the north that shrugs off the cold. It grows fast and gives light, bright wood.' },
    { id: 'yew', name: 'Yew', kind: 'tree', days: 40, yield: { wood: 26 }, minTemp: -4, sow: false,
      text: 'Forty days to grow and worth the wait: the most wood of any tree, dense and springy.' },
    { id: 'willow', name: 'Willow', kind: 'tree', days: 20, yield: { wood: 18 }, minTemp: -2, sow: false,
      text: 'Trails its branches in fens and by rivers. The quickest of the woodland trees.' },
    { id: 'cedar', name: 'Cedar', kind: 'tree', days: 34, yield: { wood: 24 }, minTemp: 2, sow: false,
      text: 'A tall, sweet-smelling tree of the dry lands. Slow, straight and full of timber.' },
    { id: 'alder', name: 'Alder', kind: 'tree', days: 24, yield: { wood: 18 }, minTemp: -6, sow: false,
      text: 'A tree with wet feet: it grows in marsh and on river banks where others drown.' },
    { id: 'thornbush', name: 'Thornbush', kind: 'wild', days: 10, yield: { berries: 5 }, minTemp: -2, sow: false, perennial: true,
      text: 'All spikes, with a few berries behind them. It fruits again after picking.' },
    { id: 'saltgrass', name: 'Saltgrass', kind: 'wild', days: 6, yield: { hay: 4 }, minTemp: 0, sow: false, perennial: true,
      text: 'The only grass the salt flats will grow. Cut it for hay; it comes back.' },
    { id: 'sedge', name: 'Sedge', kind: 'wild', days: 7, yield: { flax: 3 }, minTemp: -4, sow: false, perennial: true,
      text: 'Tough marsh grass with a little fibre in it. It comes back after cutting.' },
    { id: 'heather', name: 'Heather', kind: 'wild', days: 9, yield: { herbs: 2 }, minTemp: -6, sow: false, perennial: true,
      text: 'Purple hills of it cover the moor. A pinch of healing herb in every armful.' },
    { id: 'reedmace', name: 'Reedmace', kind: 'wild', days: 8, yield: { flax: 5 }, minTemp: 0, sow: true, perennial: true,
      text: 'Tall brown reeds of the fen. Cut them for fibre, or sow them where flax will not take.' },
    { id: 'cloudberry', name: 'Cloudberry', kind: 'wild', days: 9, yield: { berries: 4 }, minTemp: -8, sow: false, perennial: true,
      text: 'An amber berry of the cold bogs. A handful to a plant, and it fruits in weather that kills a field.' },
    { id: 'seakale', name: 'Sea kale', kind: 'wild', days: 7, yield: { greens: 5 }, minTemp: 0, sow: true, perennial: true,
      text: 'Thick blue leaves that grow in sand and salt. It can be sown, and it grows back after every cutting.' },
    { id: 'cinderweed', name: 'Cinderweed', kind: 'wild', days: 8, yield: { herbs: 2 }, minTemp: 6, sow: false, perennial: true,
      text: 'It comes up through warm ash where nothing else will. A weak healing herb.' },
    { id: 'emberbloom', name: 'Emberbloom', kind: 'wild', days: 12, yield: { herbs: 3 }, minTemp: 12, sow: false, underground: true, perennial: true,
      text: 'A flower that opens only beside molten rock. Healers will risk a great deal for its petals.' },
    { id: 'bellcap', name: 'Bellcap', kind: 'tree', days: 28, yield: { wood: 20 }, minTemp: 2, sow: false, underground: true,
      text: 'A cavern mushroom the size of a house, felled for its wood.' },
    { id: 'barley', name: 'Barley', kind: 'crop', days: 9, yield: { grain: 11 }, minTemp: 1, sow: true,
      text: 'Hardier than grain and ready a day sooner, for almost as much. Milled, baked and brewed like any other grain.' },
    { id: 'turnip', name: 'Turnip', kind: 'crop', days: 7, yield: { greens: 9 }, minTemp: -2, sow: true,
      text: 'It grows through frost and can be sown even in Deepcold. Nobody\'s favourite, and many a hold\'s last meal.' },
    { id: 'woad', name: 'Woad', kind: 'crop', days: 11, yield: { woad: 4 }, minTemp: 2, sow: true,
      text: 'A plain leaf with a deep blue in it. A crop for the dyer, not the cook.' },
    { id: 'madder', name: 'Madder', kind: 'crop', days: 12, yield: { madder: 4 }, minTemp: 6, sow: true,
      text: 'The red is in the root. A slow crop for the dyer that wants a hot summer.' },
    { id: 'hops', name: 'Hops', kind: 'crop', days: 10, yield: { herbs: 4 }, minTemp: 4, sow: true,
      text: 'Climbs its poles all summer. The flowers go to the healer\'s shelf like any other herb.' },
    // ---- v0.8 FARM (docs/FEATURES-v08.md F5; append only). Sown only while FARM2 is on (js/data/farm2.js FARM2_CROPS;
    // world/plants.js canSow refuses them with the flag off, and the crop picker hides them). seasons: the sow window
    // (0 Thaw .. 3 Deepcold; open sky only); biomes: region biomes where it grows outdoors (empty = anywhere);
    // irrig: sown only on an irrigated tile; ember: sown only on the ember layer's warm ground. Yields are existing goods.
    { id: 'sunbarley', name: 'Sunbarley', kind: 'crop', days: 8, yield: { grain: 13 }, minTemp: 8, sow: true, seasons: [1], biomes: [],
      text: 'A tall, pale barley that wants the long days of Highsun. Sow it at midsummer and it is in the barn before Ashfall.' },
    { id: 'frostkale', name: 'Frostkale', kind: 'crop', days: 9, yield: { greens: 9 }, minTemp: -6, sow: true, seasons: [2, 3], biomes: [],
      text: 'Blue, crinkled leaves that sweeten in the cold. It keeps growing down to six below and is sown in Ashfall and Deepcold.' },
    { id: 'marsh_rice', name: 'Marsh rice', kind: 'crop', days: 11, yield: { grain: 16 }, minTemp: 8, sow: true, seasons: [0, 1], biomes: [], irrig: true,
      text: 'A grain that stands with its feet in water. Sown in Thaw and Highsun on irrigated ground only, it gives more than any field grain.' },
    { id: 'stonebean', name: 'Stonebean', kind: 'crop', days: 9, yield: { dimroot: 10 }, minTemp: 2, sow: true, underground: true,
      text: 'A hard little bean that sprouts in the dark on cave loam or tilled ground under rock, in any season.' },
    { id: 'emberpepper', name: 'Emberpepper', kind: 'crop', days: 7, yield: { herbs: 4 }, minTemp: 20, sow: true, underground: true, ember: true,
      text: 'A red pod that ripens only on the warm ground of the ember layer. Cooks and healers both want it.' },
    // ---- v0.8 CAV (exploring the caverns; docs/FEATURES-v08.md F8; append only): placed once on cavern ground while
    // CAVERNS2 is on (js/game/animals/caverns.js seedCaverns2). A puffball bursts when someone walks on it (world/ruins.js).
    { id: 'puffball', name: 'Spore puffball', kind: 'wild', days: 10, yield: { herbs: 1 }, minTemp: 2, sow: false, underground: true,
      text: 'A grey puffball of the Glowcap Hollows. Step on a ripe one and it bursts in a choking cloud: an unpleasant cough at best, the Grey Cough at worst.' },
    { id: 'mirebloom', name: 'Mirebloom', kind: 'wild', days: 12, yield: { woad: 3 }, minTemp: 2, sow: false, underground: true, perennial: true,
      text: 'A pale blue flower of the Sunless Mere\'s shores. Its petals give a deep blue dye.' },
    // ---- v0.12.3 (append only): the orchard. A tree sown in a grow zone like a crop: slow the first time, then a harvest every year.
    { id: 'apple', name: 'Apple tree', kind: 'wild', days: 24, yield: { apple: 26 }, minTemp: 2, sow: true, perennial: true,
      text: 'Sow an orchard once and pick it every year. It is slow to bear, but winter does not kill it, and apples are eaten raw, dried or pressed to cider.' },
  ],
};

/**
 * W6.1: the flora of each region biome (js/data/realm/biomes.js ids), read by js/game/world/plants.js seedBiomeFlora.
 *   own    the biome's own plants (the region card and the test read it; every id is a DATA.plant row)
 *   trees  [id, weight]: the surface trees mapgen3 planted are drawn again from these weights, by a hash of the tile
 *          (null keeps mapgen3's oaks and pines, as in greenvale: today's reference row)
 *   wild   [id, habitat, permille]: a free open-sky tile of the habitat gets the plant at that chance. Habitats:
 *          'grass' (grass, meadow), 'dry' (dirt, sand, grass), 'sand', 'marsh', 'wet' (marsh, or ground beside water),
 *          'heat' (ground beside lava or ember fluid, at any level)
 * No plant lands within FLORA_CLEAR tiles of the hold centre, in a zone, on a designation, a floor, a building or an item.
 */
export const FLORA_CLEAR = 8;
export const BIOME_FLORA = Object.freeze({
  greenvale: { own: ['oak', 'pine', 'berry'], trees: null, wild: [] },
  elderwood: { own: ['oak', 'yew', 'birch', 'thornbush'], trees: [['oak', 50], ['yew', 25], ['birch', 15], ['pine', 10]], wild: [['thornbush', 'grass', 6], ['herb', 'grass', 3]] },
  ruins: { own: ['birch', 'yew', 'thornbush', 'cinderweed'], trees: [['oak', 45], ['birch', 35], ['yew', 20]], wild: [['thornbush', 'dry', 8], ['cinderweed', 'dry', 3]] },
  ashlands: { own: ['cedar', 'cinderweed', 'emberbloom', 'thornbush'], trees: [['pine', 55], ['cedar', 45]], wild: [['cinderweed', 'dry', 12], ['thornbush', 'dry', 3], ['emberbloom', 'heat', 120]] },
  fen: { own: ['willow', 'alder', 'sedge', 'reedmace'], trees: [['willow', 50], ['alder', 50]], wild: [['reedmace', 'wet', 40], ['sedge', 'grass', 12]] },
  moor: { own: ['birch', 'heather', 'thornbush'], trees: [['birch', 60], ['pine', 40]], wild: [['heather', 'grass', 30], ['thornbush', 'dry', 4]] },
  taiga: { own: ['pine', 'birch', 'cloudberry', 'heather'], trees: [['pine', 80], ['birch', 20]], wild: [['cloudberry', 'grass', 6], ['heather', 'grass', 3]] },
  tundra: { own: ['birch', 'cloudberry', 'sedge'], trees: [['birch', 100]], wild: [['cloudberry', 'grass', 10], ['sedge', 'wet', 12]] },
  saltflat: { own: ['cedar', 'saltgrass', 'thornbush'], trees: [['cedar', 100]], wild: [['saltgrass', 'dry', 25], ['thornbush', 'dry', 4]] },
  redscar: { own: ['cedar', 'thornbush', 'cinderweed'], trees: [['cedar', 60], ['pine', 40]], wild: [['thornbush', 'dry', 10], ['cinderweed', 'dry', 6]] },
  shore: { own: ['willow', 'saltgrass', 'seakale', 'reedmace'], trees: [['pine', 50], ['willow', 30], ['oak', 20]], wild: [['saltgrass', 'sand', 20], ['seakale', 'sand', 8], ['reedmace', 'marsh', 20]] },
  highcrag: { own: ['pine', 'yew', 'heather', 'cloudberry'], trees: [['pine', 60], ['yew', 20], ['birch', 20]], wild: [['heather', 'grass', 12], ['cloudberry', 'grass', 4]] },
});
/** W6.1: the cavern flora every region hold gets once (not biome-bound): [id, habitat, permille]; 'moss' is cave moss. */
export const REGION_CAVE_FLORA = Object.freeze([['bellcap', 'moss', 10], ['emberbloom', 'heat', 120]]);

// Stage Z2.7 rows once STAGED: in DATA.plant since the Z2 switch (the export stays, empty, for old readers).
export const STAGED = { plant: [] };

/** Plant layer codes by id (index + 1). */
export const PLANT_CODE = Object.freeze(Object.fromEntries(DATA.plant.map((p, i) => [p.id, i + 1])));
