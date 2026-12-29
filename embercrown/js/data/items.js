// Items, stockpile categories, stockpile presets and outfits (doc 5.5, 5.6, 6.2, 6.6; owner G).
// value is in tenths of a coin per unit; mass per unit (carry capacity 35 x Might factor, 5.6);
// stack is the stack limit (1 = unique); mat names the material group a stack carries (k + m).
// mat may list several groups (furniture in wood or stone); the stack's m is the exact material.
// Stage 1a: the category tree in full and every slice kind (14.6 Items). Stage 1b: food, the forge.
// Stage 2 (14.8 row G): every Camp, Hamlet and Village kind of 6.2: the food chain (farming,
// cooking, brewing, preserving), cloth and leather, medicine, apparel, armour, weapons, tools, the
// Stage 2 furniture of section 7, art and trade goods. Weapon, wear, tool and medicine numbers are
// the 6.6 table (fields in schema.js). Lumenite, spidersilk and the Hold-tier gear are Stage 3.
//
// Category notes for consumers:
//   - Raw food (cat 'rawfood', food.kind 'raw') holds every edible raw kind, meat and fish included,
//     so F's eat search (meals, rawfood) and the campfire's "5 raw food" keep working.
//   - Made food is 'meals' (meal, finemeal, feast, bread), 'preserved' (rations, smoked, pickles,
//     cheese: food.kind 'preserved') and 'drink' (ale, mead, wine: food.kind 'drink'). F: the eat
//     search should add 'preserved' (and 'drink' for joy) in Stage 2.
//   - Smelting fuel is cat 'fuel' (coal, charcoal): the bloomery and blast furnace take { cat: 'fuel' }.
//   - Components (cat 'parts': iron bands, jars, candles, millstones, carpet kits) are never eaten,
//     worn or smelted; recipes and structure costs name them by kind.
// ---- v0.9.7 ITM: the retired kinds (RETIRED_ITEMS below) leave WARE_ITEMS and DATA.item while flags.js RETIRE_ITEMS is on ----
import { RETIRE_ITEMS } from '../game/core/flags.js';
// ---- v0.9.7 ITM (remove useless items; docs/ITEMS-AUDIT.md) ----
// Item kinds retired by the clean-up: nothing consumed, placed, wore, ate, demanded or prized them (no recipe input, no
// build cost, no need, noble, guest, goal, festival or trader row). kind -> what an old hold's stacks become on load
// (core/migrate-items.js): another kind, one for one (a near-duplicate: every book becomes a book), or 'coins' (the
// stack's value: n x value / 10 coins). While flags.js RETIRE_ITEMS is off the rows stay, so every hold plays as before.
export const RETIRED_ITEMS = Object.freeze({
  // books and papers: one Book and one Scroll do the work of nine
  almanac: 'book', herbal: 'book', songbook: 'book', bestiary: 'book', treatise: 'book', primer: 'book', atlas: 'book',
  chart: 'scroll', ledger: 'scroll', waxtablet: 'scroll',
  // candles, soap, tea, bricks and pots that nothing burned or used: the plain kind does it
  taper: 'candle', scentcandle: 'candle', mourncandle: 'candle', herbsoap: 'soap',
  urn: 'finepottery', cruciblepot: 'finepottery',
  // trade filler with no buyer of its own: its value in coins
  bonebeads: 'coins', bonecomb: 'coins', dice: 'coins', whistle: 'coins', inlaybox: 'coins', pearlbox: 'coins',
  grovecharm: 'coins', glassbeads: 'coins', marbles: 'coins', cutglassbowl: 'coins', glowlantern: 'coins',
  glasslantern: 'coins', handlamp: 'coins', firejar: 'coins', gravenbar: 'coins', seedbundle: 'coins',
  saddlecloth: 'coins', paintedware: 'coins',
  rushlight: 'candle', keystone: 'brick',   // v0.12.3
});
/** v0.9.7 ITM: a row list without the retired rows while RETIRE_ITEMS is on (frozen, as before). */
const keptRows = (rows) => Object.freeze(RETIRE_ITEMS ? rows.filter((d) => !Object.hasOwn(RETIRED_ITEMS, d.id)) : rows);
// ---- Wares (the ITEMS track, append only): weapons and armour in every metal, tools, decor, jewellery and crafts,
// dishes, preserves, drinks and spirits, medicine, instruments, toys and games, books and scrolls, a trade good for each
// people and coloured building blocks. Every row is gated on WARES (js/game/core/flags.js, js/data/schema.js GATES): many
// sit in leaves the caravans sell (weapons, armour, tools, food, medicine, art), so opening the gate changes caravan
// stock rolls (the legacy hashes move with it; WARES off restores them exactly). Every row draws its own 16 px art
// (js/engine/art/items2.js, keys item.<id>). value is in tenths of a coin per unit, as above.
const WG = 'WARES';
const ware = (id, name, cat, stack, mass, value, more, text) => ({ id, name, cat, stack, mass, value, ...more, art: `item.${id}`, gate: WG, text });
const WPN = ['weapon', 'unique'], RNG = ['weapon', 'ranged', 'unique'], TOOL = ['tool', 'unique'], UQ = ['unique'], UT = ['unique', 'trade'], TR = ['trade'];
const PLACE = ['installable', 'unique'], ARTP = ['installable', 'unique', 'art', 'trade'], ARTT = ['unique', 'art', 'trade'], CMP = ['component'], MED = ['medicine'];
const wpn = (id, name, mass, value, mat, w, text) => ware(id, name, 'weapons', 1, mass, value, { mat, tags: w.reach >= 30 ? RNG : WPN, weapon: w }, text);
const worn = (id, name, cat, mass, value, mat, slot, wear, text, mods) => ware(id, name, cat, 1, mass, value, { ...(mat ? { mat } : {}), slot, wear, tags: UQ, ...(mods ? { mods } : {}) }, text);
const tool = (id, name, mass, value, key, pct, text) => ware(id, name, 'tools', 1, mass, value, { mat: 'metal', tags: TOOL, mods: [{ key, op: 'pct', value: pct }] }, text);
const dish = (id, name, cat, stack, value, shelfD, kind, nutr, joy, text) => ware(id, name, cat, stack, 1, value, { shelfD, food: joy ? { kind, nutr, joy } : { kind, nutr } }, text);
const salve = (id, name, value, shelfD, med, text) => ware(id, name, 'medicine', 25, 1, value, { ...(shelfD ? { shelfD } : {}), tags: MED, med }, text);
export const WARE_ITEMS = keptRows([
  // Weapons: forged in any metal (the ingots' material), quality by the smith; wood for the staff, the bow and the club
  wpn('shortsword', 'Short sword', 2, 380, 'metal', { dmg: 10, speed: 115, reach: 10 }, 'A short, quick blade: the first sword most smiths learn.'),
  wpn('greatsword', 'Greatsword', 5, 1150, 'metal', { dmg: 16, speed: 70, reach: 12, mods: [{ key: 'dmg.parry', op: 'add', value: 5 }] }, 'Two hands and a long reach; slow, but it turns one melee blow in twenty.'),
  wpn('crescentblade', 'Crescent blade', 2, 560, 'metal', { dmg: 11, speed: 110, reach: 10 }, 'A curved single edge that draws as it cuts.'),
  wpn('handaxe', 'Hand axe', 1, 180, 'metal', { dmg: 8, speed: 120, reach: 10 }, 'Small enough for the belt; good for wood or a fight.'),
  wpn('beardedaxe', 'Bearded axe', 3, 640, 'metal', { dmg: 13, speed: 85, reach: 10, mods: [{ key: 'dmg.armour', op: 'pct', value: 20 }] }, 'Its long lower edge hooks a shield away: 20% harder against armoured foes.'),
  wpn('mace', 'Mace', 3, 520, 'metal', { dmg: 12, speed: 90, reach: 10, mods: [{ key: 'dmg.armour', op: 'pct', value: 15 }] }, 'A flanged head that dents what it cannot cut: 15% harder against armoured foes.'),
  wpn('flail', 'Flail', 3, 600, 'metal', { dmg: 13, speed: 85, reach: 12 }, 'A spiked weight on a chain: it swings round a raised shield.'),
  wpn('warhammer', 'Warhammer', 4, 760, 'metal', { dmg: 15, speed: 75, reach: 10, mods: [{ key: 'dmg.armour', op: 'pct', value: 45 }] }, 'A narrow face and a spike behind, made for plate: 45% harder against armoured foes.'),
  wpn('pike', 'Pike', 5, 540, 'metal', { dmg: 11, speed: 80, reach: 20 }, 'A long shaft and a small head: keeps foes two steps away.'),
  wpn('barbedspear', 'Barbed spear', 3, 330, 'metal', { dmg: 10, speed: 95, reach: 15, mods: [{ key: 'dmg.beast', op: 'pct', value: 60 }] }, 'Hooked barbs that hold a beast on the shaft.'),
  wpn('javelin', 'Javelin', 2, 240, 'metal', { dmg: 8, speed: 100, reach: 40 }, 'A light throwing spear: four tiles, then it is a short spear.'),
  wpn('spikedclub', 'Spiked club', 3, 160, 'wood', { dmg: 9, speed: 95, reach: 10 }, 'A heavy club studded with nails.'),
  wpn('quarterstaff', 'Quarterstaff', 2, 110, 'wood', { dmg: 6, speed: 115, reach: 15 }, 'A shod staff: walking stick by day, guard by night.'),
  wpn('hornbow', 'Recurve bow', 2, 760, 'wood', { dmg: 11, speed: 90, reach: 100, mods: [{ key: 'dmg.armour', op: 'pct', value: 30 }] }, 'Shoots far and hard: 30% harder against armoured foes.'),
  wpn('sling', 'Sling', 1, 60, 'hide', { dmg: 5, speed: 110, reach: 60 }, 'A strap and a stone: any herder can make one.'),
  // Armour and shields
  worn('mailcoif', 'Mail coif', 'armour', 2, 520, 'metal', 'head', { armour: 14, insul: 1 }, 'A hood of rings over a padded cap.'),
  worn('greathelm', 'Great helm', 'armour', 4, 1300, 'metal', 'head', { armour: 26, insul: 0 }, 'A closed helm with eye slits: hard to see out of, harder to hurt.'),
  worn('bonehelm', 'Bone helm', 'armour', 2, 240, null, 'head', { armour: 10, insul: 1 }, 'Boiled bone plates sewn to a leather cap.'),
  worn('paddedcoif', 'Padded coif', 'armour', 1, 140, 'cloth', 'head', { armour: 6, insul: 3 }, 'Quilted cloth: worn under a helm, or alone.'),
  worn('gauntlets', 'Gauntlets', 'armour', 2, 560, 'metal', 'hands', { armour: 12, insul: 1 }, 'Plated gloves. A hand in them cannot hold a shield too.'),
  worn('greaves', 'Greaves', 'armour', 3, 640, 'metal', 'feet', { armour: 14, insul: 1 }, 'Shaped plates that guard the shins over boots.'),
  worn('breastplate', 'Breastplate', 'armour', 7, 1500, 'metal', 'body', { armour: 22, insul: 0 }, 'A curved plate for the chest and back, buckled at the side.'),
  worn('scalecoat', 'Scale coat', 'armour', 9, 1700, 'metal', 'outer', { armour: 26, insul: 2 }, 'Small plates laced in rows like a fish. The wearer walks 5% slower.', [{ key: 'move.speed', op: 'pct', value: -5 }]),
  worn('plateharness', 'Plate harness', 'armour', 14, 3200, 'metal', 'outer', { armour: 34, insul: 0 }, 'A full harness of fitted plate: the finest a hold\'s smiths can make. The wearer walks 10% slower.', [{ key: 'move.speed', op: 'pct', value: -10 }]),
  worn('studdedjerkin', 'Studded jerkin', 'armour', 5, 780, 'hide', 'body', { armour: 14, insul: 4 }, 'Leather set with metal studs.'),
  worn('buckler', 'Buckler', 'armour', 2, 300, 'metal', 'hands', { armour: 12, insul: 0 }, 'A fist-sized round shield, quick to bring up.'),
  worn('kiteshield', 'Kite shield', 'armour', 6, 620, 'wood', 'hands', { armour: 18, insul: 0 }, 'Long and pointed: it covers the leg as well.'),
  worn('hideshield', 'Hide shield', 'armour', 3, 200, 'hide', 'hands', { armour: 12, insul: 0 }, 'Rawhide stretched on a wicker frame.'),
  // Apparel
  worn('gloves', 'Gloves', 'apparel', 1, 120, ['cloth', 'hide'], 'hands', { armour: 1, insul: 3 }, 'Warm hands keep working in the cold.'),
  worn('furmittens', 'Fur mittens', 'apparel', 1, 180, 'hide', 'hands', { armour: 1, insul: 6 }, 'Fur inside and out: no frostbitten fingers.'),
  worn('shoes', 'Shoes', 'apparel', 1, 140, ['cloth', 'hide'], 'feet', { armour: 1, insul: 2 }, 'Light shoes for the hall and the workshop.'),
  worn('furboots', 'Fur boots', 'apparel', 3, 300, 'hide', 'feet', { armour: 3, insul: 8 }, 'Tall boots lined with fur, for deep snow.'),
  worn('dress', 'Long dress', 'apparel', 2, 380, 'cloth', 'body', { armour: 1, insul: 5 }, 'A fitted dress to the ankle: everyday wear, finer when dyed.'),
  worn('vest', 'Vest', 'apparel', 1, 160, ['cloth', 'hide'], 'body', { armour: 2, insul: 3 }, 'A sleeveless vest: cool in Highsun.'),
  worn('apron', 'Work apron', 'apparel', 2, 180, 'hide', 'body', { armour: 4, insul: 2 }, 'A heavy leather apron against sparks and spills.'),
  worn('hat', 'Broad hat', 'apparel', 1, 130, ['cloth', 'hide'], 'head', { armour: 1, insul: 2 }, 'A wide brim for sun and rain.'),
  worn('woolcap', 'Wool cap', 'apparel', 1, 110, 'cloth', 'head', { armour: 1, insul: 4 }, 'A knitted cap pulled over the ears.'),
  worn('shawl', 'Shawl', 'apparel', 1, 260, 'cloth', 'outer', { armour: 1, insul: 6 }, 'A wide wrap of soft cloth.'),
  worn('furcoat', 'Fur coat', 'apparel', 5, 760, 'hide', 'outer', { armour: 3, insul: 16 }, 'A long coat of pelts: Deepcold\'s best answer after the mantle.'),
  // Tools (carried for the work they name; traded at their value)
  tool('shovel', 'Shovel', 3, 140, 'work.dig.soil', 30, 'Soil is dug 30% faster with it (not rock). Each one in your stores serves one worker.'),
  tool('handsaw', 'Handsaw', 2, 170, 'work.craft', 15, 'A carpenter works 15% faster with it. Each one in your stores serves one worker.'),
  tool('chisels', 'Chisel set', 1, 160, 'work.art', 15, 'Masons, carvers and sculptors work 15% faster with them. Each one in your stores serves one worker.'),
  tool('hoe', 'Hoe', 2, 120, 'work.grow', 15, 'A grower works 15% faster with it. Each one in your stores serves one worker.'),
  tool('fishingrod', 'Fishing rod', 1, 90, 'work.fish', 25, 'A fisher catches 25% more with it. Each one in your stores serves one worker.'),
  tool('shears', 'Shears', 1, 130, 'work.animals', 20, 'Work with animals goes 20% faster with them. Each one in your stores serves one worker.'),
  tool('pestle', 'Mortar and pestle', 2, 150, 'work.care', 15, 'A healer tends 15% faster with it. Each one in your stores serves one worker.'),
  tool('cookpot', 'Cooking pot', 3, 150, 'work.cook', 15, 'A cook works 15% faster with it. Each one in your stores serves one worker.'),
  tool('plumbline', 'Plumb and level', 1, 140, 'work.build', 10, 'A builder works 10% faster with it. Each one in your stores serves one worker.'),
  tool('bellows', 'Hand bellows', 2, 160, 'work.smith', 10, 'A smith works 10% faster with them. Each one in your stores serves one worker.'),
  tool('skinknife', 'Skinning knife', 1, 110, 'work.animals', 15, 'Work with animals goes 15% faster with it. Each one in your stores serves one worker.'),
  tool('quillset', 'Quill set', 1, 120, 'work.lore', 15, 'A scholar works 15% faster with it. Each one in your stores serves one worker.'),
  tool('spindle', 'Drop spindle', 1, 70, 'work.tailor', 10, 'A tailor works 10% faster with it. Each one in your stores serves one worker.'),
  // Decor, placed: fountain, display case, rug, gaming table; art: bust, obelisk
  ware('fountain', 'Fountain', 'furniture', 1, 120, 2400, { mat: 'stone', tags: PLACE }, 'A carved basin with a spout: the sound of water in a hall.'),
  ware('displaycase', 'Display case', 'furniture', 1, 30, 900, { mat: 'wood', tags: PLACE }, 'Glass panes in a wooden frame: a hall shows off its finest work.'),
  ware('rug', 'Woven rug', 'furniture', 1, 6, 520, { mat: 'cloth', tags: PLACE }, 'A patterned rug: warm underfoot and fine to look at.'),
  ware('gamingtable', 'Gaming table', 'furniture', 1, 30, 820, { mat: ['wood', 'stone'], tags: PLACE }, 'A table with a board inlaid in its top: friends gather round it.'),
  ware('bust', 'Bust', 'art', 1, 20, 1300, { mat: ['stone', 'metal'], tags: ARTP }, 'A head and shoulders of a remembered colonist.'),
  ware('obelisk', 'Obelisk', 'art', 1, 80, 2100, { mat: 'stone', tags: ARTP }, 'A tall carved needle of stone, engraved with the hold\'s years.'),
  // Art for traders and halls
  ware('painting', 'Painting', 'art', 1, 2, 1100, { tags: ARTT }, 'Pigment on stretched linen: a scene of the hold.'),
  ware('carvedpanel', 'Carved panel', 'art', 1, 6, 700, { mat: 'wood', tags: ARTT }, 'A wooden panel cut deep with leaves and beasts.'),
  ware('mosaic', 'Mosaic', 'art', 1, 15, 1600, { tags: ARTT }, 'Glass and coloured stone set in mortar.'),
  // Jewellery (worn as trinkets) and small crafts of gems, bone, shell and glass
  ware('brooch', 'Brooch', 'art', 1, 0, 700, { mat: 'metal', slot: 'trinket', tags: ARTT }, 'A cloak pin set with a stone.'),
  ware('bracelet', 'Bracelet', 'art', 1, 0, 800, { mat: 'metal', slot: 'trinket', tags: ARTT }, 'A twisted band for the wrist.'),
  ware('earrings', 'Earrings', 'art', 1, 0, 600, { mat: 'metal', slot: 'trinket', tags: ARTT }, 'A pair of hoops with drops of cut gem.'),
  ware('pendant', 'Pendant', 'art', 1, 0, 1400, { mat: 'metal', slot: 'trinket', tags: ARTT }, 'A cut gem hung on a fine chain.'),
  ware('crown', 'Crown', 'art', 1, 2, 5200, { mat: 'metal', slot: 'trinket', tags: ARTT }, 'A band of metal set with gems: a ruler\'s sign, or a trader\'s fortune.'),
  ware('gemcharm', 'Gem charm', 'art', 1, 0, 500, { mat: 'gem', slot: 'trinket', tags: ARTT }, 'A polished stone on a cord, carried for luck.'),
  ware('bonering', 'Bone ring', 'art', 1, 0, 120, { slot: 'trinket', tags: ARTT }, 'A ring turned from a knuckle of bone.'),
  ware('shellbracelet', 'Shell bracelet', 'art', 1, 0, 220, { slot: 'trinket', tags: ARTT }, 'Shell discs strung on gut.'),
  ware('glassfigurine', 'Glass figurine', 'art', 1, 1, 380, { tags: ARTT }, 'A small beast drawn out of hot glass.'),
  ware('bonebeads', 'Bone beads', 'goods', 25, 0, 25, { tags: TR }, 'Strings of carved bone beads: small change for traders.'),
  ware('glassbeads', 'Glass beads', 'goods', 25, 0, 40, { tags: TR }, 'Bright beads wound on a wire: every people buys them.'),
  ware('bonecomb', 'Bone comb', 'goods', 10, 0, 45, { tags: TR }, 'A fine-toothed comb with a carved back.'),
  ware('inlaybox', 'Inlaid box', 'goods', 1, 2, 520, { tags: UT }, 'A small wooden box inlaid with shell and bone.'),
  ware('cutglassbowl', 'Cut-glass bowl', 'goods', 1, 2, 460, { tags: UT }, 'A heavy bowl with facets that throw the light.'),
  // Dishes (meals), preserves and cured food
  dish('porridge', 'Porridge', 'meals', 10, 18, 3, 'meal', 14, 0, 'Grain boiled in milk: plain, warm and filling.'),
  dish('stew', 'Hearty stew', 'meals', 10, 55, 4, 'meal', 24, 2, 'Meat, roots and greens slow-cooked in one pot.'),
  dish('meatpie', 'Meat pie', 'meals', 10, 60, 6, 'meal', 24, 3, 'Meat in a pastry case: it keeps a little longer than a plate.'),
  dish('fishpie', 'Fish pie', 'meals', 10, 58, 5, 'meal', 23, 3, 'Fish and greens under a crust.'),
  dish('rootroast', 'Root roast', 'meals', 10, 34, 4, 'meal', 18, 1, 'Roots roasted in their skins with a little fat.'),
  dish('mushbroth', 'Mushroom broth', 'meals', 10, 30, 3, 'meal', 16, 1, 'Cave mushrooms and roots in a dark broth.'),
  dish('appletart', 'Apple tart', 'meals', 10, 48, 8, 'meal', 14, 5, 'Apples and honey on a sweet crust.'),
  dish('berrytart', 'Berry tart', 'meals', 10, 46, 6, 'meal', 14, 5, 'Berries baked until they burst.'),
  dish('flatbread', 'Flatbread', 'meals', 20, 14, 10, 'meal', 10, 0, 'Unleavened rounds baked on a stone: they travel well.'),
  dish('omelette', 'Omelette', 'meals', 10, 28, 2, 'meal', 16, 2, 'Eggs and herbs folded in a pan.'),
  dish('cheeseloaf', 'Cheese loaf', 'meals', 10, 40, 8, 'meal', 18, 2, 'Bread baked round a heart of cheese.'),
  dish('jerky', 'Jerky', 'preserved', 50, 10, 120, 'preserved', 4, 0, 'Strips of meat salted and dried hard: it keeps for a year.'),
  dish('driedfruit', 'Dried fruit', 'preserved', 50, 8, 90, 'preserved', 3, 1, 'Apples and berries dried on racks.'),
  dish('jam', 'Jam', 'preserved', 25, 16, 200, 'preserved', 5, 2, 'Berries boiled with honey and sealed in a jar.'),
  dish('sausage', 'Sausage', 'preserved', 50, 12, 60, 'preserved', 5, 1, 'Minced meat, salt and fat in a casing, hung to dry.'),
  dish('biscuit', 'Hard biscuit', 'preserved', 50, 6, 150, 'preserved', 4, 0, 'Flour and salt baked twice: dull, but it never spoils.'),
  dish('pickledfish', 'Pickled fish', 'preserved', 50, 11, 80, 'preserved', 4, 0, 'Fish in brine and herbs, kept in a jar.'),
  dish('smokedcheese', 'Smoked cheese', 'preserved', 25, 18, 70, 'preserved', 8, 2, 'Cheese smoked over wood chips: a dark rind and a long life.'),
  // Drinks and spirits (cider is brewed as a wort and casked like ale; spirits come from the still)
  ware('ciderwort', 'Cider wort', 'drink', 5, 4, 45, { shelfD: 20 }, 'Pressed apple juice: load it into a cask for 4 days.'),
  dish('cider', 'Cider', 'drink', 25, 13, 90, 'drink', 2, 6, 'Apple cider, sharp and cold.'),
  dish('cordial', 'Berry cordial', 'drink', 25, 10, 60, 'drink', 3, 3, 'Berries and honey boiled down and thinned: no ale in it.'),
  dish('herbtea', 'Herb tea', 'drink', 25, 6, 30, 'drink', 1, 2, 'A hot cup of steeped herbs.'),
  dish('mulledwine', 'Mulled wine', 'drink', 25, 24, 20, 'drink', 2, 9, 'Wine warmed with honey and herbs: a Deepcold favourite.'),
  dish('brandy', 'Brandy', 'drink', 25, 40, 240, 'drink', 1, 10, 'Wine stilled and aged: strong and warming.'),
  dish('grainspirit', 'Grain spirit', 'drink', 25, 32, 240, 'drink', 1, 9, 'Ale run through the still: clear and fierce.'),
  dish('honeyspirit', 'Honey spirit', 'drink', 25, 44, 240, 'drink', 1, 10, 'Mead stilled: sweet fire.'),
  dish('bitters', 'Herb bitters', 'drink', 25, 36, 240, 'drink', 1, 8, 'Spirit steeped with bitter herbs: a cup before a meal.'),
  // Medicine
  salve('splint', 'Splint', 18, 0, 70, 'Boards and wrappings that hold a broken limb straight.'),
  salve('tincture', 'Herb tincture', 60, 120, 120, 'Herbs steeped in spirit: strong medicine in a vial.'),
  salve('spiritwash', 'Spirit wash', 45, 200, 110, 'Clear spirit to clean a wound before it is bound.'),
  salve('tonic', 'Herbal tonic', 35, 40, 90, 'Herbs and honey: a cup that helps the sick rally.'),
  salve('burnsalve', 'Burn salve', 55, 60, 130, 'Fat, wax and cooling herbs for burns and scalds.'),
  salve('suturekit', 'Suture kit', 80, 0, 160, 'Gut thread, a curved needle and a spirit wash: wounds close clean.'),
  // Instruments (festival quality counts them: INSTRUMENT_KINDS below)
  ware('lute', 'Lute', 'goods', 1, 3, 420, { tags: UT }, 'A round-backed lute of thin wooden staves: songs for the hall.'),
  ware('handbells', 'Handbells', 'goods', 1, 4, 360, { tags: UT }, 'A set of tuned bells rung in turn by a ring of players.'),
  ware('zither', 'Zither', 'goods', 1, 3, 380, { tags: UT }, 'Many strings over a flat box, plucked on a table.'),
  ware('ocarina', 'Ocarina', 'goods', 1, 1, 80, { tags: UT }, 'A fired clay egg with finger holes: a soft, round voice.'),
  ware('wardrum', 'War drum', 'goods', 1, 8, 300, { tags: UT }, 'A great drum on a strap: it sets the pace of a march.'),
  ware('glasschimes', 'Glass chimes', 'goods', 1, 2, 340, { tags: UT }, 'Hanging rods of glass that ring in a draught.'),
  // Toys and games
  ware('spintop', 'Spinning top', 'goods', 10, 0, 30, { tags: TR }, 'A turned top and its whip cord.'),
  ware('ragdoll', 'Rag doll', 'goods', 10, 0, 40, { tags: TR }, 'A soft doll of scraps, with button eyes.'),
  ware('toycart', 'Toy cart', 'goods', 1, 1, 90, { tags: UT }, 'A little cart with turning wheels.'),
  ware('puzzlebox', 'Puzzle box', 'goods', 1, 1, 240, { tags: UT }, 'A box that opens only in the right order of slides.'),
  ware('dice', 'Bone dice', 'goods', 25, 0, 20, { tags: TR }, 'Carved cubes for games of chance.'),
  ware('cairnboard', 'Cairns board', 'goods', 1, 2, 260, { tags: UT }, 'A board of lines and stone pieces: two players race to build their cairn.'),
  ware('marbles', 'Glass marbles', 'goods', 25, 0, 30, { tags: TR }, 'A pouch of bright glass marbles.'),
  ware('kite', 'Kite', 'goods', 1, 1, 70, { tags: UT }, 'Paper on a light frame, with a long tail.'),
  ware('toysoldiers', 'Toy soldiers', 'goods', 1, 1, 280, { tags: UT }, 'A painted company of tiny cast soldiers.'),
  ware('whistle', 'Bone whistle', 'goods', 25, 0, 15, { tags: TR }, 'A short bone whistle: every child wants one.'),
  // Books and scrolls (the scriptorium)
  ware('scroll', 'Scroll', 'goods', 10, 1, 120, { tags: TR }, 'A letter, a deed or a poem on a rolled sheet.'),
  ware('almanac', 'Almanac', 'goods', 1, 2, 700, { tags: UT }, 'The seasons, the stars and the planting days for a year.'),
  ware('herbal', 'Herbal', 'goods', 1, 2, 900, { tags: UT }, 'A book of plants drawn leaf by leaf, with what each one cures.'),
  ware('songbook', 'Songbook', 'goods', 1, 2, 760, { tags: UT }, 'The hold\'s songs and their tunes written down.'),
  ware('bestiary', 'Bestiary', 'goods', 1, 2, 1000, { tags: UT }, 'Beasts of the region, drawn from the hunters\' tales.'),
  ware('atlas', 'Atlas', 'goods', 1, 3, 1400, { tags: UT }, 'Drawn charts bound in leather: the valleys and roads for days around.'),
  ware('treatise', 'Smith\'s treatise', 'goods', 1, 2, 1200, { tags: UT }, 'A master\'s notes on fire, ore and temper.'),
  ware('primer', 'Primer', 'goods', 1, 1, 260, { tags: UT }, 'Letters and numbers for the hold\'s children.'),
  // A trade good for each people: made in the hold, wanted on the roads
  ware('paintedware', 'Painted crockery', 'goods', 10, 2, 90, { tags: TR }, 'Plates painted with market scenes: Human traders buy them by the crate.'),
  ware('grovecharm', 'Grove charm', 'goods', 10, 0, 70, { tags: TR }, 'A knot of living wood and herbs: the Thornwake hang them by their doors.'),
  ware('gravenbar', 'Graven bar', 'goods', 10, 1, 260, { tags: TR }, 'An ingot engraved with its maker\'s mark: the Deepforge trust nothing else.'),
  ware('firejar', 'Fire oil jar', 'goods', 10, 2, 110, { tags: TR }, 'Rendered fat and resin sealed in clay: Emberkin lamps burn it.'),
  ware('seedbundle', 'Seed bundle', 'goods', 10, 1, 60, { tags: TR }, 'Dried fruit and grain wrapped for planting: the Murrow pay well for good stock.'),
  ware('pearlbox', 'Shell-inlay casket', 'goods', 1, 2, 640, { tags: UT }, 'A casket faced with shell and pearl: a gift fit for the Mere court.'),
  ware('saddlecloth', 'Felted saddlecloth', 'goods', 10, 2, 150, { tags: TR }, 'A thick saddle blanket in bright bands: the Wendrel ride on nothing else.'),
  ware('glowlantern', 'Glowglass lantern', 'goods', 1, 2, 380, { tags: UT }, 'Green glass round a glowcap wick: the Lamplost read by it.'),
  ware('cruciblepot', 'Crucible set', 'goods', 1, 4, 340, { tags: UT }, 'Fired clay crucibles nested in straw: Kilnfolk smelters wear them out.'),
  ware('mourncandle', 'Mourning candles', 'goods', 25, 1, 50, { tags: TR }, 'Long grey candles for the vigil: the Greyborn light one for each of their dead.'),
  // Building materials and coloured blocks (blocks carry a stone material and build walls and floors as any block does)
  ware('glazegreen', 'Green glazed bricks', 'blocks', 75, 1, 14, { mat: 'stone' }, 'Bricks glazed green with copper: walls that shine after rain.'),
  ware('glazeblue', 'Blue glazed bricks', 'blocks', 75, 1, 16, { mat: 'stone' }, 'Bricks glazed deep blue with a ground gem.'),
  ware('glazered', 'Red glazed bricks', 'blocks', 75, 1, 13, { mat: 'stone' }, 'Bricks glazed rust red with iron.'),
  ware('glazewhite', 'White glazed bricks', 'blocks', 75, 1, 14, { mat: 'stone' }, 'Bricks glazed milk white with tin.'),
  ware('whiteblock', 'Whitewashed blocks', 'blocks', 75, 1, 11, { mat: 'stone' }, 'Cut stone washed with lime: bright halls.'),
  ware('carvedblock', 'Carved blocks', 'blocks', 75, 1, 15, { mat: 'stone' }, 'Blocks cut with a running pattern for fine halls.'),
  ware('mortar', 'Mortar', 'parts', 50, 1, 8, { tags: CMP }, 'Lime and sand worked wet: it sets fountains, mosaics and obelisks.'),
  ware('beam', 'Timber beams', 'parts', 25, 3, 20, { mat: 'wood', tags: CMP }, 'Squared beams for frames, cases and tables.'),
  ware('nails', 'Nails', 'parts', 75, 1, 6, { tags: CMP }, 'Forged nails, a handful at a time.'),
  ware('pigment', 'Pigments', 'parts', 25, 1, 15, { tags: CMP }, 'Earths and dyes ground in oil: the painter\'s colours.'),
  ware('canvas', 'Canvas', 'parts', 10, 1, 30, { tags: CMP }, 'Linen stretched and sized on a frame, ready for paint.'),
  ware('bonesplinters', 'Polished bone', 'parts', 50, 1, 4, { tags: CMP }, 'Bone sawn and polished into blanks for carving.'),
]);

export const DATA = {
  itemCat: [
    { id: 'raw', name: 'Raw' },
    { id: 'wood', name: 'Wood', parent: 'raw' },
    { id: 'stone', name: 'Stone', parent: 'raw' },
    { id: 'ore', name: 'Ore', parent: 'raw' },
    { id: 'clay', name: 'Clay', parent: 'raw' },
    { id: 'sand', name: 'Sand', parent: 'raw' },
    { id: 'animal', name: 'Animal goods', parent: 'raw' },
    { id: 'materials', name: 'Materials' },
    { id: 'blocks', name: 'Blocks', parent: 'materials' },
    { id: 'ingots', name: 'Ingots', parent: 'materials' },
    { id: 'cloth', name: 'Cloth', parent: 'materials' },
    { id: 'leather', name: 'Leather', parent: 'materials' },
    { id: 'glass', name: 'Glass', parent: 'materials' },
    { id: 'food', name: 'Food' },
    { id: 'rawfood', name: 'Raw food', parent: 'food' },
    { id: 'meals', name: 'Meals', parent: 'food' },
    { id: 'drink', name: 'Drink', parent: 'food' },
    { id: 'preserved', name: 'Preserved', parent: 'food' },
    { id: 'medicine', name: 'Medicine' },
    { id: 'apparel', name: 'Apparel' },
    { id: 'weapons', name: 'Weapons' },
    { id: 'armour', name: 'Armour' },
    { id: 'tools', name: 'Tools' },
    { id: 'furniture', name: 'Furniture' },
    { id: 'art', name: 'Art' },
    { id: 'gems', name: 'Gems' },
    { id: 'coins', name: 'Coins' },
    { id: 'goods', name: 'Trade goods' },
    { id: 'corpses', name: 'Corpses' },
    // ---- Stage 2 (appended leaves) ----
    { id: 'fuel', name: 'Fuel', parent: 'raw' },
    { id: 'fibre', name: 'Fibre', parent: 'raw' },
    { id: 'herbs', name: 'Herbs', parent: 'raw' },
    { id: 'parts', name: 'Components', parent: 'materials' },
    // ---- W6.2a (append): the dyer's plants and dyes (no trader sells these leaves: a new leaf never enters a stock roll)
    { id: 'dyestuff', name: 'Dye plants', parent: 'raw' },
    { id: 'dyes', name: 'Dyes', parent: 'materials' },
    // ---- W6.2b (append): salted food (no trader sells these leaves: a new leaf never enters a stock roll)
    { id: 'cured', name: 'Salted', parent: 'food' },
  ],
  item: [
    // ---- Raw (Stage 1a: wood, rough stone as stone piles, ore and coal) ----
    { id: 'wood', name: 'Wood', cat: 'wood', stack: 75, mass: 3, value: 12, mat: 'wood', tags: ['fuel'], fuel: 100, art: 'item.wood', text: 'Logs from felled trees. Walls, floors, doors and wooden furniture.' },
    { id: 'stone', name: 'Rough stone', cat: 'stone', stack: 10, mass: 12, value: 5, mat: 'stone', art: 'item.stone',
      text: 'Stone from mining. It lies where it fell until a job needs it, or idle people drag it to a dump. A mason cuts it into blocks.' },
    { id: 'ore', name: 'Ore', cat: 'ore', stack: 50, mass: 1, value: 15, mat: 'metal', art: 'item.ore', text: 'Copper, tin, iron, silver or gold ore. Smelted into ingots at a bloomery.' },
    { id: 'coal', name: 'Coal', cat: 'fuel', stack: 50, mass: 1, value: 10, tags: ['fuel'], fuel: 200, art: 'item.coal', text: 'Burns hot: bloomery and blast furnace fuel.' },
    // ---- Materials ----
    { id: 'block', name: 'Stone blocks', cat: 'blocks', stack: 75, mass: 1, value: 9, mat: 'stone', art: 'item.block', text: 'Cut stone for walls, flagstone floors, pillars and stone furniture.' },
    { id: 'ingot', name: 'Ingots', cat: 'ingots', stack: 75, mass: 1, value: 40, mat: 'metal', art: 'item.ingot',
      text: 'Smelted metal, ready for the forge. Which metal it is decides how hard the blade and how thick the plate.' },
    // ---- Food (doc 6.5). nutr is need points (0-100): a colonist needs about 33 a day, so about 1.6 simple
    // meals or 8 raw units; 5 raw units cook into 1 meal of the same nourishment (without the raw-food thought).
    { id: 'hearthroot', name: 'Hearthroot', cat: 'rawfood', stack: 75, mass: 1, value: 4, shelfD: 30, food: { kind: 'raw', nutr: 4 }, art: 'item.hearthroot',
      text: 'A hardy root from grow zones. Edible raw; better cooked.' },
    { id: 'berries', name: 'Berries', cat: 'rawfood', stack: 75, mass: 1, value: 5, shelfD: 10, food: { kind: 'raw', nutr: 4 }, art: 'plant.berry',
      text: 'Picked from wild bushes, which grow back. Edible raw; better cooked.' },
    { id: 'meat', name: 'Meat', cat: 'rawfood', stack: 75, mass: 1, value: 5, shelfD: 4, food: { kind: 'raw', nutr: 4 }, art: 'item.meat',
      text: 'Raw and good for four days. Cook it, smoke it or keep it cold.' },
    { id: 'egg', name: 'Eggs', cat: 'rawfood', stack: 75, mass: 1, value: 5, shelfD: 15, food: { kind: 'raw', nutr: 4 }, art: 'item.egg',
      text: 'A day\'s work for a hen. It keeps for two weeks, and the kitchen turns it into omelettes.' },
    { id: 'meal', name: 'Simple meal', cat: 'meals', stack: 10, mass: 1, value: 30, shelfD: 4, food: { kind: 'meal', nutr: 20 }, art: 'item.meal',
      text: 'Cooked at a campfire from five raw food. Eaten at a table it lifts the mood.' },
    // Art: 'pick' and 'sword' are UI icons standing in until D registers item.pick and item.spear (berries use plant.berry).
    // Tools and weapons (Stage 1b: the forge). Material from the ingots (copper, tin, iron).
    { id: 'pick', name: 'Pick', cat: 'tools', stack: 1, mass: 4, value: 200, mat: 'metal', tags: ['tool', 'unique'], art: 'pick',
      mods: [{ key: 'work.mine', op: 'pct', value: 25 }], text: 'A miner digs 25% faster with it. Each one in your stores serves one worker.' },
    { id: 'spear', name: 'Spear', cat: 'weapons', stack: 1, mass: 3, value: 250, mat: 'metal', tags: ['weapon', 'unique'], art: 'sword',
      weapon: { dmg: 9, speed: 90, reach: 15, mods: [{ key: 'dmg.beast', op: 'pct', value: 50 }] }, text: 'Reach and first strike; strong against hounds.' },
    // Furniture (crafted, then installed: D8). Wood or stone; the material comes from the ingredients.
    { id: 'bed', name: 'Bed', cat: 'furniture', stack: 1, mass: 30, value: 600, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'item.bed',
      text: 'The one thing every colonist wants for their own. Rest comes at full speed.' },
    { id: 'table', name: 'Table', cat: 'furniture', stack: 1, mass: 25, value: 450, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'item.table',
      text: 'People who eat at a table are happier than people who eat standing up.' },
    { id: 'chair', name: 'Chair', cat: 'furniture', stack: 1, mass: 10, value: 240, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'item.chair',
      text: 'A seat at a table or a workbench.' },
    { id: 'prop', name: 'Wooden prop', cat: 'furniture', stack: 1, mass: 15, value: 300, mat: 'wood', tags: ['installable', 'unique'], art: 'item.prop',
      text: 'A timber roof support: holds the roof within 4 tiles. It burns.' },
    { id: 'pillar', name: 'Stone pillar', cat: 'furniture', stack: 1, mass: 30, value: 380, mat: 'stone', tags: ['installable', 'unique'], art: 'item.pillar',
      text: 'A cut stone roof support: holds the roof within 4 tiles.' },

    // =================== Stage 2 (Camp to Village) ===================
    // Art: until D registers item.<id>, an icon stands in and the renderer draws item.<id> once it exists
    // (art/index.js itemKey falls back to item.<kind>).
    // ---- Raw ----
    { id: 'charcoal', name: 'Charcoal', cat: 'fuel', stack: 50, mass: 1, value: 12, tags: ['fuel'], fuel: 200, art: 'flame', text: 'Burnt wood from a charcoal kiln: fuel for smelting, steel and fires.' },
    { id: 'clay', name: 'Clay', cat: 'clay', stack: 50, mass: 2, value: 3, art: 'stone', text: 'Dug from clay seams. A potter shapes it; a kiln fires it into bricks.' },
    { id: 'sand', name: 'Sand', cat: 'sand', stack: 50, mass: 2, value: 2, art: 'stone', text: 'Scooped from river banks and sand. Glass begins here.' },
    { id: 'gem', name: 'Rough gem', cat: 'gems', stack: 25, mass: 1, value: 10, mat: 'gem', tags: ['trade'], art: 'gold', text: 'Amber, garnet, sapphire, emerald, ruby or heartstone, uncut. A jeweller cuts it.' },
    { id: 'hide', name: 'Hide', cat: 'animal', stack: 25, mass: 2, value: 8, art: 'crate', text: 'A raw hide from butchering. A tannery turns two hides into leather.' },
    { id: 'pelt', name: 'Pelt', cat: 'animal', stack: 25, mass: 2, value: 14, art: 'crate', text: 'A furred pelt from wolves, boars and deer. Cured into fur.' },
    { id: 'bone', name: 'Bone', cat: 'animal', stack: 50, mass: 1, value: 2, art: 'skull', text: 'From butchering. Carved into figurines.' },
    { id: 'tallow', name: 'Tallow', cat: 'animal', stack: 50, mass: 1, value: 4, tags: ['fuel'], art: 'food', text: 'Rendered fat: candles and ember-pit fuel.' },
    { id: 'beeswax', name: 'Beeswax', cat: 'animal', stack: 50, mass: 1, value: 8, art: 'food', text: 'From beehives: candles and salves.' },
    { id: 'hay', name: 'Hay', cat: 'animal', stack: 75, mass: 1, value: 1, tags: ['feed'], art: 'farm', text: 'Dried grain stalks: winter feed for penned animals.' },
    { id: 'wool', name: 'Raw wool', cat: 'fibre', stack: 50, mass: 1, value: 6, art: 'crate', text: 'Shorn from sheep. A loom weaves it into warm cloth.' },
    { id: 'flax', name: 'Flax fibre', cat: 'fibre', stack: 50, mass: 1, value: 4, art: 'farm', text: 'Harvested flax. A loom weaves it into linen.' },
    { id: 'herbs', name: 'Herbs', cat: 'herbs', stack: 50, mass: 1, value: 6, shelfD: 20, tags: ['medicine'], med: 40, art: 'heart',
      text: 'Healing herbs, grown or gathered wild. A poor dressing alone; an apothecary makes them into poultices.' },
    // ---- Materials ----
    { id: 'brick', name: 'Bricks', cat: 'blocks', stack: 75, mass: 1, value: 8, mat: 'stone', art: 'wall', text: 'Fired clay: walls and tiled floors. Kiln bricks are always of brick.' },
    { id: 'cloth', name: 'Cloth', cat: 'cloth', stack: 75, mass: 1, value: 10, mat: 'cloth', tags: ['trade'], art: 'crate', text: 'Linen or wool cloth from a loom: clothes, bandages, carpets and tapestries.' },
    { id: 'leather', name: 'Leather', cat: 'leather', stack: 75, mass: 1, value: 16, mat: 'hide', art: 'crate', text: 'Tanned leather or cured fur: jerkins, caps, boots and mantles.' },
    { id: 'glass', name: 'Glass', cat: 'glass', stack: 75, mass: 1, value: 15, art: 'eye', text: 'Window panes, lanterns and vials.' },
    { id: 'cutgem', name: 'Cut gem', cat: 'gems', stack: 25, mass: 1, value: 30, mat: 'gem', tags: ['trade'], art: 'gold', text: 'A faceted gem: jewellery and Waystones.' },
    { id: 'ironbands', name: 'Iron bands', cat: 'parts', stack: 50, mass: 1, value: 110, tags: ['component'], art: 'gear', text: 'Strapping for reinforced walls and iron-bound gates.' },
    { id: 'jar', name: 'Jar', cat: 'parts', stack: 25, mass: 1, value: 15, tags: ['component'], art: 'crate', text: 'A clay jar for pickling.' },
    { id: 'candle', name: 'Candles', cat: 'parts', stack: 50, mass: 1, value: 8, tags: ['component', 'fuel'], art: 'flame', text: 'Candles of tallow or wax: a small, steady ware for trade and the home.' },
    { id: 'millstone', name: 'Millstone', cat: 'parts', stack: 1, mass: 40, value: 420, mat: 'stone', tags: ['component', 'unique'], art: 'wheel', text: 'A dressed grinding stone for a windmill or a watermill.' },
    { id: 'carpetkit', name: 'Carpet roll', cat: 'parts', stack: 10, mass: 2, value: 120, mat: 'cloth', tags: ['component'], art: 'floor', text: 'Lays one tile of carpet.' },
    // ---- Raw food (all in 'rawfood', see the header) ----
    { id: 'grain', name: 'Grain', cat: 'rawfood', stack: 75, mass: 1, value: 4, shelfD: 60, food: { kind: 'raw', nutr: 4 }, art: 'farm', text: 'Keeps for a season. Milled into flour, brewed into ale.' },
    { id: 'greens', name: 'Greens', cat: 'rawfood', stack: 75, mass: 1, value: 4, shelfD: 5, food: { kind: 'raw', nutr: 3 }, art: 'farm', text: 'Leafy and fast to grow; spoils fast. Pickle it.' },
    { id: 'apple', name: 'Apples', cat: 'rawfood', stack: 75, mass: 1, value: 5, shelfD: 15, food: { kind: 'raw', nutr: 4, joy: 1 }, art: 'food', text: 'From apple trees, picked once a year. They keep for a season and a half and cheer whoever eats one.' },
    { id: 'glowcap', name: 'Glowcap', cat: 'rawfood', stack: 75, mass: 1, value: 6, shelfD: 10, food: { kind: 'raw', nutr: 4 }, art: 'food', text: 'A cave mushroom that grows only in the dark.' },
    { id: 'fish', name: 'Fish', cat: 'rawfood', stack: 75, mass: 1, value: 6, shelfD: 3, food: { kind: 'raw', nutr: 4 }, art: 'food', text: 'From a fisher\'s hut on the shore.' },
    { id: 'milk', name: 'Milk', cat: 'rawfood', stack: 50, mass: 1, value: 4, shelfD: 3, food: { kind: 'raw', nutr: 3 }, art: 'food', text: 'From goats. Make cheese before it turns.' },
    { id: 'honey', name: 'Honey', cat: 'rawfood', stack: 50, mass: 1, value: 10, shelfD: 300, food: { kind: 'raw', nutr: 5, joy: 2 }, art: 'food', text: 'From beehives. Mead, salves and feasts.' },
    { id: 'flour', name: 'Flour', cat: 'rawfood', stack: 75, mass: 1, value: 6, shelfD: 30, food: { kind: 'raw', nutr: 3 }, art: 'food', text: 'Milled grain. Baked into bread.' },
    // ---- Meals, preserved food and drink ----
    { id: 'finemeal', name: 'Fine meal', cat: 'meals', stack: 10, mass: 1, value: 60, shelfD: 4, food: { kind: 'meal', nutr: 25, joy: 3 }, art: 'item.meal', text: 'Meat and greens cooked well. Lifts the mood more than a simple meal.' },
    { id: 'feast', name: 'Feast', cat: 'meals', stack: 5, mass: 2, value: 160, shelfD: 3, food: { kind: 'meal', nutr: 40, joy: 8 }, art: 'item.meal', text: 'A lavish spread: the best mood a meal can give.' },
    { id: 'bread', name: 'Bread', cat: 'meals', stack: 20, mass: 1, value: 20, shelfD: 8, food: { kind: 'meal', nutr: 12 }, art: 'food', text: 'Baked loaves: a cooked meal that keeps for 8 days.' },
    { id: 'ration', name: 'Trail ration', cat: 'preserved', stack: 20, mass: 1, value: 28, shelfD: 60, food: { kind: 'preserved', nutr: 15 }, art: 'food', text: 'Dried meat and grain: keeps for two seasons.' },
    { id: 'smokedmeat', name: 'Smoked meat', cat: 'preserved', stack: 75, mass: 1, value: 8, shelfD: 24, food: { kind: 'preserved', nutr: 4 }, art: 'item.meat', text: 'Keeps six times as long as fresh meat.' },
    { id: 'smokedfish', name: 'Smoked fish', cat: 'preserved', stack: 75, mass: 1, value: 9, shelfD: 18, food: { kind: 'preserved', nutr: 4 }, art: 'food', text: 'Keeps six times as long as fresh fish.' },
    { id: 'pickles', name: 'Pickles', cat: 'preserved', stack: 75, mass: 1, value: 7, shelfD: 40, food: { kind: 'preserved', nutr: 3 }, art: 'food', text: 'Greens kept in a jar for 40 days.' },
    { id: 'cheese', name: 'Cheese', cat: 'preserved', stack: 50, mass: 1, value: 14, shelfD: 30, food: { kind: 'preserved', nutr: 8, joy: 1 }, art: 'food', text: 'Goat milk made to keep.' },
    { id: 'alewort', name: 'Ale wort', cat: 'drink', stack: 5, mass: 4, value: 40, shelfD: 20, art: 'food', text: 'Unfermented: load it into a cask for 4 days.' },
    { id: 'meadwort', name: 'Mead wort', cat: 'drink', stack: 5, mass: 4, value: 70, shelfD: 20, art: 'food', text: 'Honey wort: load it into a cask for 4 days.' },
    { id: 'winewort', name: 'Berry wine wort', cat: 'drink', stack: 5, mass: 4, value: 50, shelfD: 20, art: 'food', text: 'Fruit wort: load it into a cask for 4 days.' },
    { id: 'ale', name: 'Ale', cat: 'drink', stack: 25, mass: 1, value: 12, shelfD: 60, food: { kind: 'drink', nutr: 2, joy: 6 }, tags: ['trade'], art: 'food', text: 'A mug of ale: joy, and a tavern\'s trade.' },
    { id: 'mead', name: 'Mead', cat: 'drink', stack: 25, mass: 1, value: 18, shelfD: 90, food: { kind: 'drink', nutr: 2, joy: 7 }, tags: ['trade'], art: 'food', text: 'Honey wine. Sells well.' },
    { id: 'wine', name: 'Berry wine', cat: 'drink', stack: 25, mass: 1, value: 15, shelfD: 90, food: { kind: 'drink', nutr: 2, joy: 7 }, tags: ['trade'], art: 'food', text: 'Wine of berries or apples.' },
    // ---- Medicine (4.6): bandage < poultice < salve; the draught helps the wounded sleep ----
    { id: 'bandage', name: 'Bandages', cat: 'medicine', stack: 25, mass: 1, value: 10, tags: ['medicine'], med: 60, art: 'heart', text: 'Stops bleeding. Better than nothing.' },
    { id: 'poultice', name: 'Herbal poultice', cat: 'medicine', stack: 25, mass: 1, value: 22, shelfD: 30, tags: ['medicine'], med: 100, art: 'heart', text: 'Herbs bound to a wound: tends well and staves off infection.' },
    { id: 'salve', name: 'Healing salve', cat: 'medicine', stack: 25, mass: 1, value: 50, shelfD: 60, tags: ['medicine'], med: 140, art: 'heart', text: 'Herbs in wax or honey: the best tending before ember tonic.' },
    { id: 'draught', name: 'Sleeping draught', cat: 'medicine', stack: 25, mass: 1, value: 40, shelfD: 60, tags: ['medicine'], med: 80, art: 'moon', text: 'The wounded rest deeply and heal faster in bed.' },
    // ---- Apparel (slots 6.6; material cloth or hide) ----
    { id: 'tunic', name: 'Tunic', cat: 'apparel', stack: 1, mass: 2, value: 280, mat: ['cloth', 'hide'], slot: 'body', wear: { armour: 2, insul: 4 }, tags: ['unique'], art: 'crate',
      text: 'Plain work clothes. Any cloth or leather will do, and a warmer one makes a warmer tunic.' },
    { id: 'robe', name: 'Robe', cat: 'apparel', stack: 1, mass: 3, value: 440, mat: ['cloth', 'hide'], slot: 'body', wear: { armour: 2, insul: 7 }, tags: ['unique'], art: 'crate',
      text: 'Long, loose and warm. No protection worth the name.' },
    { id: 'jerkin', name: 'Leather jerkin', cat: 'apparel', stack: 1, mass: 4, value: 600, mat: 'hide', slot: 'body', wear: { armour: 10, insul: 5 }, tags: ['unique'], art: 'shield',
      text: 'Stiff leather over the chest: the first real armour a hold can sew.' },
    { id: 'gambeson', name: 'Gambeson', cat: 'apparel', stack: 1, mass: 5, value: 560, mat: 'cloth', slot: 'body', wear: { armour: 14, insul: 6 }, tags: ['unique'], art: 'shield',
      text: 'Layers of quilted cloth. It stops more than a jerkin does and keeps out the cold as well.' },
    { id: 'cloak', name: 'Cloak', cat: 'apparel', stack: 1, mass: 3, value: 460, mat: ['cloth', 'hide'], slot: 'outer', wear: { armour: 1, insul: 10 }, tags: ['unique'], art: 'crate',
      text: 'Worn over everything else, and the warmest thing a hold can make. Every hauler wants one in Deepcold.' },
    { id: 'furmantle', name: 'Fur mantle', cat: 'apparel', stack: 1, mass: 4, value: 680, mat: 'hide', slot: 'outer', wear: { armour: 3, insul: 18 }, tags: ['unique'], art: 'crate', text: 'Cut from fur: the warmest thing to wear in Deepcold.' },
    { id: 'hood', name: 'Hood', cat: 'apparel', stack: 1, mass: 1, value: 120, mat: ['cloth', 'hide'], slot: 'head', wear: { armour: 1, insul: 3 }, tags: ['unique'], art: 'crate',
      text: 'Keeps the wind out of the ears.' },
    { id: 'boots', name: 'Boots', cat: 'apparel', stack: 1, mass: 2, value: 220, mat: ['cloth', 'hide'], slot: 'feet', wear: { armour: 3, insul: 4 }, tags: ['unique'], art: 'crate',
      text: 'Warm, dry feet, and a little protection.' },
    // ---- Armour ----
    { id: 'leathercap', name: 'Leather cap', cat: 'armour', stack: 1, mass: 1, value: 190, mat: 'hide', slot: 'head', wear: { armour: 8, insul: 2 }, tags: ['unique'], art: 'shield',
      text: 'Boiled leather. Better than hair.' },
    { id: 'ironhelm', name: 'Iron helm', cat: 'armour', stack: 1, mass: 3, value: 700, mat: 'metal', slot: 'head', wear: { armour: 18, insul: 0 }, tags: ['unique'], art: 'shield',
      text: 'A plain metal helm. A blow to the head is the one that kills, so make these first.' },
    { id: 'steelhelm', name: 'Steel helm', cat: 'armour', stack: 1, mass: 3, value: 1100, mat: 'metal', slot: 'head', wear: { armour: 24, insul: 0 }, tags: ['unique'], art: 'shield',
      text: 'The best helm a forge can make without a master\'s secrets.' },
    { id: 'mailshirt', name: 'Mail shirt', cat: 'armour', stack: 1, mass: 10, value: 1800, mat: 'metal', slot: 'outer', wear: { armour: 28, insul: 0 }, tags: ['unique'], art: 'shield',
      mods: [{ key: 'move.speed', op: 'pct', value: -5 }], text: 'Rings of metal over the body: the best a Village smith can make. The wearer walks 5% slower.' },
    { id: 'woodshield', name: 'Wooden shield', cat: 'armour', stack: 1, mass: 4, value: 260, mat: 'wood', slot: 'hands', wear: { armour: 10, insul: 0 }, tags: ['unique'], art: 'shield',
      text: 'Boards and a strap. Cheap, light, and it turns the first blow.' },
    { id: 'ironshield', name: 'Iron shield', cat: 'armour', stack: 1, mass: 6, value: 900, mat: 'metal', slot: 'hands', wear: { armour: 18, insul: 0 }, tags: ['unique'], art: 'shield',
      text: 'A metal shield that takes nearly twice the beating of a wooden one.' },
    { id: 'towershield', name: 'Tower shield', cat: 'armour', stack: 1, mass: 9, value: 1400, mat: 'metal', slot: 'hands', wear: { armour: 26, insul: 0 }, tags: ['unique'], art: 'shield',
      mods: [{ key: 'move.speed', op: 'pct', value: -10 }], text: 'The best shield there is. The bearer walks 10% slower.' },
    // ---- Weapons (6.6 table: dmg, speed percent, reach in tenths of a tile) ----
    { id: 'club', name: 'Club', cat: 'weapons', stack: 1, mass: 2, value: 120, mat: 'wood', tags: ['weapon', 'unique'], weapon: { dmg: 7, speed: 100, reach: 10 }, art: 'sword', text: 'Crude, but anyone can swing it.' },
    { id: 'dagger', name: 'Dagger', cat: 'weapons', stack: 1, mass: 1, value: 260, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 6, speed: 140, reach: 10 }, art: 'sword', text: 'The quickest blade there is, but light and very short.' },
    { id: 'axe', name: 'War axe', cat: 'weapons', stack: 1, mass: 3, value: 420, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 11, speed: 90, reach: 10, mods: [{ key: 'dmg.armour', op: 'pct', value: 15 }] }, art: 'axe',
      text: 'Hits armoured foes 15% harder.' },
    { id: 'sword', name: 'Sword', cat: 'weapons', stack: 1, mass: 2, value: 620, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 12, speed: 100, reach: 10, mods: [{ key: 'dmg.parry', op: 'add', value: 10 }] }, art: 'sword',
      text: 'Turns one melee blow in ten.' },
    { id: 'maul', name: 'Maul', cat: 'weapons', stack: 1, mass: 6, value: 800, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 15, speed: 70, reach: 10, mods: [{ key: 'dmg.armour', op: 'pct', value: 45 }] }, art: 'hammer',
      text: 'Slow and heavy. It breaks armour: 45% harder against armoured foes.' },
    { id: 'halberd', name: 'Halberd', cat: 'weapons', stack: 1, mass: 6, value: 980, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 14, speed: 75, reach: 15, mods: [{ key: 'dmg.armour', op: 'pct', value: 45 }] }, art: 'sword',
      text: 'A long reach, and 45% harder against armoured foes.' },
    { id: 'shortbow', name: 'Shortbow', cat: 'weapons', stack: 1, mass: 1, value: 300, mat: 'wood', tags: ['weapon', 'ranged', 'unique'], weapon: { dmg: 7, speed: 100, reach: 80 }, art: 'sword', text: 'Shoots 8 tiles: foes fall before they reach the door.' },
    { id: 'longbow', name: 'Longbow', cat: 'weapons', stack: 1, mass: 2, value: 560, mat: 'wood', tags: ['weapon', 'ranged', 'unique'], weapon: { dmg: 10, speed: 80, reach: 120 }, art: 'sword', text: 'Shoots 12 tiles.' },
    { id: 'crossbow', name: 'Crossbow', cat: 'weapons', stack: 1, mass: 3, value: 900, mat: 'wood', tags: ['weapon', 'ranged', 'unique'], weapon: { dmg: 14, speed: 50, reach: 100, mods: [{ key: 'dmg.armour', op: 'pct', value: 45 }] }, art: 'sword',
      text: 'Slow, but its bolt pierces armour: 45% harder against armoured foes.' },
    // ---- Tools (v0.11.2: kept in the stores; each one serves one worker, people/effects.js) ----
    { id: 'fellingaxe', name: 'Felling axe', cat: 'tools', stack: 1, mass: 3, value: 200, mat: 'metal', tags: ['tool', 'unique'], mods: [{ key: 'work.chop', op: 'pct', value: 25 }], art: 'axe', text: 'A woodcutter fells trees 25% faster with it. Each one in your stores serves one worker.' },
    { id: 'hammer', name: 'Hammer', cat: 'tools', stack: 1, mass: 2, value: 160, mat: 'metal', tags: ['tool', 'unique'], mods: [{ key: 'work.build', op: 'pct', value: 15 }], art: 'hammer', text: 'A builder works 15% faster with it. Each one in your stores serves one worker.' },
    { id: 'sickle', name: 'Sickle', cat: 'tools', stack: 1, mass: 1, value: 150, mat: 'metal', tags: ['tool', 'unique'], mods: [{ key: 'work.grow', op: 'pct', value: 20 }], art: 'hoe', text: 'A grower works 20% faster with it. Each one in your stores serves one worker.' },
    { id: 'tongs', name: 'Smith\'s tongs', cat: 'tools', stack: 1, mass: 2, value: 170, mat: 'metal', tags: ['tool', 'unique'], mods: [{ key: 'work.smith', op: 'pct', value: 15 }], art: 'gear', text: 'A smith works 15% faster with them. Each one in your stores serves one worker.' },
    { id: 'needles', name: 'Needle set', cat: 'tools', stack: 1, mass: 1, value: 120, mat: 'metal', tags: ['tool', 'unique'], mods: [{ key: 'work.tailor', op: 'pct', value: 15 }], art: 'gear', text: 'A tailor works 15% faster with them. Each one in your stores serves one worker.' },
    { id: 'surgeonkit', name: 'Surgeon\'s kit', cat: 'tools', stack: 1, mass: 2, value: 600, mat: 'metal', tags: ['tool', 'unique'], mods: [{ key: 'tend.quality', op: 'pct', value: 20 }], art: 'heart', text: 'A doctor\'s care is 20 points better with it. Each one in your stores serves one doctor.' },
    // ---- Furniture (installable; section 7) ----
    { id: 'bedroll', name: 'Bedroll', cat: 'furniture', stack: 1, mass: 4, value: 90, mat: ['wood', 'cloth', 'hide'], tags: ['installable', 'unique'], art: 'bed', text: 'Straw or cloth on the floor: better than the ground.' },
    { id: 'cot', name: 'Cot', cat: 'furniture', stack: 1, mass: 15, value: 300, mat: 'wood', tags: ['installable', 'unique'], art: 'bed',
      text: 'A wooden frame off the floor. Rest comes a little slower than in a bed, for a good deal less wood.' },
    { id: 'doublebed', name: 'Double bed', cat: 'furniture', stack: 1, mass: 50, value: 1000, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'bed',
      text: 'Sleeps two. Couples are unhappy without one.' },
    { id: 'bunk', name: 'Bunk', cat: 'furniture', stack: 1, mass: 40, value: 800, mat: 'wood', tags: ['installable', 'unique'], art: 'bed',
      text: 'Two sleepers, one above the other. Two of these make a barracks.' },
    { id: 'wardrobe', name: 'Wardrobe', cat: 'furniture', stack: 1, mass: 30, value: 600, mat: 'wood', tags: ['installable', 'unique'], art: 'crate',
      text: 'Makes a bedroom more comfortable and better to look at.' },
    { id: 'endtable', name: 'End table', cat: 'furniture', stack: 1, mass: 12, value: 300, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'table',
      text: 'Set beside a bed: people rest a little faster in it.' },
    { id: 'shelf', name: 'Shelf', cat: 'furniture', stack: 1, mass: 18, value: 360, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'crate',
      text: 'Holds three stacks on one tile. Stand it in a stockpile and it takes the same goods.' },
    { id: 'longtable', name: 'Long table', cat: 'furniture', stack: 1, mass: 45, value: 900, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'table',
      text: 'Six can eat at it: the heart of a dining hall.' },
    { id: 'stool', name: 'Stool', cat: 'furniture', stack: 1, mass: 5, value: 120, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'chair',
      text: 'A quick, plain seat.' },
    { id: 'bench', name: 'Bench', cat: 'furniture', stack: 1, mass: 15, value: 300, mat: ['wood', 'stone'], tags: ['installable', 'unique'], art: 'chair',
      text: 'Seats two at a long table.' },
    { id: 'cradle', name: 'Cradle', cat: 'furniture', stack: 1, mass: 12, value: 360, mat: 'wood', tags: ['installable', 'unique'], art: 'bed',
      text: 'For the children of the hold, when births are switched on.' },
    { id: 'medbed', name: 'Infirmary bed', cat: 'furniture', stack: 1, mass: 30, value: 760, mat: 'wood', tags: ['installable', 'unique'], art: 'bed',
      text: 'The sick and the wounded lie here first. Two or more make an infirmary, where people are tended better and heal faster.' },
    { id: 'sarcophagus', name: 'Sarcophagus', cat: 'furniture', stack: 1, mass: 60, value: 700, mat: 'stone', tags: ['installable', 'unique'], art: 'skull',
      text: 'A carved stone tomb. Mourners take comfort from it.' },
    { id: 'waystone', name: 'Waystone', cat: 'furniture', stack: 1, mass: 50, value: 1200, mat: 'stone', tags: ['installable', 'unique'], art: 'beacon', text: 'A carved stone with a gem set in it: it claims land around it.' },
    // ---- Art (installable statues, wall hangings, jewellery as trinkets) ----
    { id: 'statue', name: 'Small statue', cat: 'art', stack: 1, mass: 25, value: 900, mat: ['stone', 'wood', 'metal'], tags: ['installable', 'unique', 'art', 'trade'], art: 'trophy',
      text: 'Carved after a Chronicle moment; beauty by quality.' },
    { id: 'bigstatue', name: 'Grand statue', cat: 'art', stack: 1, mass: 90, value: 3000, mat: ['stone', 'metal'], tags: ['installable', 'unique', 'art', 'trade'], art: 'trophy',
      text: 'A great carved work for the middle of a hall. It lifts the whole room.' },
    { id: 'figurine', name: 'Figurine', cat: 'art', stack: 1, mass: 1, value: 160, mat: ['stone', 'mineral'], tags: ['unique', 'art', 'trade'], art: 'trophy', text: 'Small carved work for traders.' },
    { id: 'tapestry', name: 'Tapestry', cat: 'art', stack: 1, mass: 4, value: 1100, mat: 'cloth', tags: ['installable', 'unique', 'art', 'trade'], art: 'banner',
      text: 'Woven with a story of the hold, to hang on a wall.' },
    { id: 'banner', name: 'Banner', cat: 'art', stack: 1, mass: 2, value: 420, mat: 'cloth', tags: ['installable', 'unique', 'art'], art: 'banner', text: 'The hold\'s colours: beauty, and a rallying point for soldiers.' },
    { id: 'ring', name: 'Ring', cat: 'art', stack: 1, mass: 0, value: 900, mat: 'metal', slot: 'trinket', tags: ['unique', 'art', 'trade'], art: 'gold',
      text: 'A band of metal set with a cut gem. Whoever wears a jewel is a little happier, and traders pay well for them.' },
    { id: 'amulet', name: 'Amulet', cat: 'art', stack: 1, mass: 0, value: 1800, mat: 'metal', slot: 'trinket', tags: ['unique', 'art', 'trade'], art: 'gold',
      text: 'Two cut gems in heavy metal. It is worn for pleasure, or sold for a small fortune.' },
    { id: 'circlet', name: 'Circlet', cat: 'art', stack: 1, mass: 1, value: 3200, mat: 'metal', slot: 'trinket', tags: ['unique', 'art', 'trade'], art: 'crown',
      text: 'Three cut gems in a crown of fine metal: the costliest thing a jeweller makes to be worn.' },
    // ---- Trade goods ----
    { id: 'coins', name: 'Coins', cat: 'coins', stack: 500, mass: 0, value: 10, tags: ['trade'], art: 'gold', text: 'Struck silver and gold: what traders want.' },
    { id: 'finepottery', name: 'Glazed pottery', cat: 'goods', stack: 1, mass: 3, value: 260, tags: ['unique', 'trade'], art: 'crate', text: 'Glazed ware for traders; value by quality.' },
    { id: 'book', name: 'Book', cat: 'goods', stack: 1, mass: 2, value: 1000, tags: ['unique', 'trade'], art: 'book', text: 'A copied book: joy to read, and a trader\'s prize.' },
    { id: 'vials', name: 'Glass vials', cat: 'goods', stack: 25, mass: 1, value: 30, tags: ['trade'], art: 'eye', text: 'Traders pay well for clear glass.' },
    // ---- Corpses ----
    { id: 'carcass', name: 'Carcass', cat: 'corpses', stack: 1, mass: 30, value: 20, tags: ['corpse', 'unique'], art: 'skull', text: 'A slain animal. A butcher cuts it into meat, hide, bone and tallow.' },
    { id: 'corpse', name: 'Corpse', cat: 'corpses', stack: 1, mass: 60, value: 0, tags: ['corpse', 'unique'], art: 'skull', text: 'Bury the dead: an unburied corpse weighs on the living.' },
    // ---- Stage Z2.4 (EMBERCROWN-FORTRESS.md 3.7, appended): the deep chains and the surviving add-ons ----
    // (the chain items in traded categories and the forge add-ons' gear follow at the end of the list: Z2 switch)
    // Ember salts: steel and ember salts make embersteel at an ember forge
    { id: 'embersalts', name: 'Ember salts', cat: 'ore', stack: 50, mass: 1, value: 30, tags: ['deep'], art: 'flame', text: 'A crust from the ember layer. Steel and ember salts make embersteel at an ember forge.' },
    // Lye and soap
    { id: 'ash', name: 'Ash', cat: 'parts', stack: 75, mass: 1, value: 1, tags: ['component'], art: 'flame', text: 'Wood ash from the charcoal kiln. The apothecary leaches lye from it.' },
    { id: 'lye', name: 'Lye', cat: 'parts', stack: 25, mass: 1, value: 6, tags: ['component'], art: 'eye', text: 'Leached from ash. With tallow it makes soap.' },
    { id: 'soap', name: 'Soap', cat: 'parts', stack: 25, mass: 1, value: 10, tags: ['component'], art: 'heart', text: 'Keep some in an infirmary: hands are washed there, every wound is tended better and fewer fester.' },
    // Glass and clay
    { id: 'lens', name: 'Lens', cat: 'glass', stack: 25, mass: 0, value: 40, tags: ['component'], art: 'eye', text: 'Ground glass: survey lenses and observatory parts.' },
    { id: 'glasslantern', name: 'Glass lantern', cat: 'parts', stack: 10, mass: 1, value: 45, tags: ['component'], art: 'beacon', text: 'A glazed lantern: lantern posts and light mirrors take them.' },
    { id: 'urn', name: 'Storage urn', cat: 'furniture', stack: 1, mass: 8, value: 120, tags: ['unique'], art: 'crate', text: 'A sealed clay urn: food stored in it rots half as fast.' },
    { id: 'burialurn', name: 'Burial urn', cat: 'furniture', stack: 1, mass: 6, value: 160, tags: ['unique'], art: 'skull', text: 'A glazed urn for the ashes of one of the dead. Place it as a tomb, where a sarcophagus would take three times the room.' },
    { id: 'keystone', name: 'Keystone bricks', cat: 'parts', stack: 50, mass: 1, value: 10, mat: 'stone', tags: ['component'], art: 'wall', text: 'Wedge bricks from the vault kiln: a brick vault is built of them.' },
    // Shell and bone crafts
    { id: 'bonecraft', name: 'Bone and shell craft', cat: 'goods', stack: 10, mass: 1, value: 60, tags: ['trade'], art: 'trophy', text: 'Combs, beads and carved shell: small goods for traders.' },
    // The Herbalist's set
    { id: 'calmingtea', name: 'Calming tea', cat: 'parts', stack: 10, mass: 1, value: 15, shelfD: 30, tags: ['component'], art: 'heart',
      text: 'The Herbalist\'s tea: a carer brings a cup to someone who sulks or binges, and the break is over.' },
    // ---- Z2 switch (append only): the Stage Z2.4 items in traded categories (once STAGED) ----
    // Fungus brewing: drink for a hold that never sees the sun (dimroot ale is ale brewed from dimroot wort)
    { id: 'dimroot', name: 'Dimroot', cat: 'rawfood', stack: 75, mass: 1, value: 5, shelfD: 15, food: { kind: 'raw', nutr: 3 }, tags: ['deep'], art: 'food',
      text: 'A pale cave tuber. Edible raw; a brewery makes ale wort of it.' },
    { id: 'glowspirit', name: 'Glowcap spirit', cat: 'drink', stack: 25, mass: 1, value: 22, shelfD: 120, food: { kind: 'drink', nutr: 1, joy: 8 }, tags: ['trade', 'deep'], art: 'food',
      text: 'Glowcaps steeped and stilled: a faint light in the cup.' },
    // Silk and shell: the deep's cloth and armour
    { id: 'silk', name: 'Spider silk', cat: 'fibre', stack: 50, mass: 1, value: 12, tags: ['deep'], art: 'farm', text: 'Combed every few days from tamed cave spiders. A loom with a Silk frame weaves it into spidersilk.' },
    { id: 'shell', name: 'Shell plates', cat: 'animal', stack: 25, mass: 2, value: 14, mat: 'hide', tags: ['deep'], art: 'shield', text: 'Cut from a shellback by the butcher: lamellar and ember-proof gear.' },
    // The forge's add-ons: the Weaponsmith's master set, the Armourer's stand (ember-proof gear), the hardening vat
    { id: 'warpick', name: 'War pick', cat: 'weapons', stack: 1, mass: 3, value: 700, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 13, speed: 90, reach: 10, mods: [{ key: 'dmg.armour', op: 'pct', value: 30 }] }, art: 'pick',
      text: 'A smith-master\'s pick for war: 30% harder against armoured foes.' },
    { id: 'glaive', name: 'Glaive', cat: 'weapons', stack: 1, mass: 4, value: 900, mat: 'metal', tags: ['weapon', 'unique'], weapon: { dmg: 14, speed: 85, reach: 15 }, art: 'sword',
      text: 'A blade on a pole: strikes from the second rank.' },
    { id: 'brigandine', name: 'Brigandine', cat: 'armour', stack: 1, mass: 8, value: 1500, mat: 'metal', slot: 'outer', wear: { armour: 24, insul: 3 }, tags: ['unique'], art: 'shield',
      text: 'Plates riveted inside cloth: refitted from what raiders leave behind.' },
    { id: 'lamellar', name: 'Lamellar', cat: 'armour', stack: 1, mass: 7, value: 900, mat: 'hide', slot: 'outer', wear: { armour: 20, insul: 2 }, tags: ['unique'], art: 'shield',
      text: 'Laced plates of hardened leather or shellback shell.' },
    { id: 'emberward', name: 'Emberward coat', cat: 'armour', stack: 1, mass: 8, value: 1600, mat: 'hide', slot: 'outer', wear: { armour: 18, insul: 0 }, tags: ['unique', 'deep'], art: 'shield',
      text: 'Shell plates sealed with ember salts: its wearer ignores Sweltering and ember splash.' },
    { id: 'emberhood', name: 'Emberward hood', cat: 'armour', stack: 1, mass: 2, value: 600, mat: 'hide', slot: 'head', wear: { armour: 10, insul: 0 }, tags: ['unique', 'deep'], art: 'shield',
      text: 'The coat\'s hood: the face kept from the ember\'s breath.' },
    // ---- W6.2a (EMBERCROWN-WORLD.md 5 P2 row 13, append only): the dyer, the apiary, the chandler and the soapworks ----
    // Every new kind sits in a leaf no trader sells (dyestuff, dyes, parts, meals, goods), so a hold that never builds the
    // four workshops rolls the same trader stock as before (the legacy-hash rule, 12.1).
    // The dyer: woad, madder, heather tops and bark steep into four dyes; dye colours cloth ("Dyed", material dye)
    { id: 'woad', name: 'Woad', cat: 'dyestuff', stack: 75, mass: 1, value: 4, shelfD: 30, art: 'farm', text: 'Woad leaves from the field. A dyer steeps them into blue dye.' },
    { id: 'madder', name: 'Madder', cat: 'dyestuff', stack: 75, mass: 1, value: 5, shelfD: 40, art: 'farm', text: 'Madder root, dug after its season. A dyer steeps it into red dye.' },
    { id: 'bluedye', name: 'Blue dye', cat: 'dyes', stack: 50, mass: 1, value: 18, art: 'eye', text: 'Woad blue. One crock colours eight lengths of cloth.' },
    { id: 'reddye', name: 'Red dye', cat: 'dyes', stack: 50, mass: 1, value: 20, art: 'eye', text: 'Madder red. One crock colours eight lengths of cloth.' },
    { id: 'yellowdye', name: 'Yellow dye', cat: 'dyes', stack: 50, mass: 1, value: 14, art: 'eye', text: 'Steeped from heather tops and yellowing herbs.' },
    { id: 'browndye', name: 'Brown dye', cat: 'dyes', stack: 50, mass: 1, value: 10, art: 'eye', text: 'Bark boiled down: the plain brown any hold can make.' },
    // The apiary: comb frames go out to the hives and come back full; the press parts honey from wax
    { id: 'hiveframe', name: 'Comb frame', cat: 'parts', stack: 25, mass: 2, value: 12, tags: ['component'], art: 'farm', text: 'A wooden frame for the bees to build comb on.' },
    { id: 'honeycomb', name: 'Honeycomb', cat: 'parts', stack: 25, mass: 1, value: 20, shelfD: 60, tags: ['component'], art: 'food', text: 'Full comb from the hives. Pressed, it gives honey and beeswax.' },
    { id: 'honeycake', name: 'Honey cake', cat: 'meals', stack: 10, mass: 1, value: 40, shelfD: 12, food: { kind: 'meal', nutr: 16, joy: 4 }, art: 'food',
      text: 'Flour and honey baked at the stove: a treat that keeps.' },
    { id: 'waxtablet', name: 'Wax tablet', cat: 'goods', stack: 10, mass: 1, value: 50, art: 'book', text: 'A wooden frame poured with beeswax: scribes write on it and traders pay for it.' },
    // The chandler: candles from tallow or wax, rushlights, tapers for the shrines and a hand lamp
    { id: 'rushlight', name: 'Rushlights', cat: 'parts', stack: 50, mass: 1, value: 3, tags: ['component', 'fuel'], fuel: 20, art: 'flame',
      text: 'Pith or pine splints dipped in fat: a poor, cheap light.' },
    { id: 'taper', name: 'Tapers', cat: 'parts', stack: 50, mass: 1, value: 12, tags: ['component'], art: 'flame', text: 'Slim beeswax tapers that burn clean: shrines and rites take them.' },
    { id: 'scentcandle', name: 'Herb candles', cat: 'parts', stack: 25, mass: 1, value: 20, tags: ['component'], art: 'flame', text: 'Beeswax with herbs worked in: the room it burns in smells of summer.' },
    { id: 'handlamp', name: 'Hand lamp', cat: 'parts', stack: 10, mass: 1, value: 90, tags: ['component'], art: 'beacon', text: 'A metal lamp with a candle inside, carried by its ring: a light that goes where you go.' },
    // The soapworks: ash, lye and fat; potash for the glassworks; herb soap for the infirmary
    { id: 'potash', name: 'Potash', cat: 'parts', stack: 50, mass: 1, value: 8, tags: ['component'], art: 'flame', text: 'Ash boiled down and baked white. Glass melts sooner with it.' },
    { id: 'herbsoap', name: 'Herb soap', cat: 'parts', stack: 25, mass: 1, value: 16, tags: ['component'], art: 'heart', text: 'Soap with herbs boiled in: the cleanest wash an infirmary can have.' },
    // ---- W6.2b (EMBERCROWN-WORLD.md 5 P2 row 13, append only): the papermill, the saltworks, the cooper and the
    // instrument maker. As in W6.2a every new kind sits in a leaf no trader sells (parts, goods, cured); the
    // instruments are trade goods listed in INSTRUMENT_KINDS below (K's festivals count them).
    // The papermill: wood, reed fibre or old cloth beaten to pulp, pulp couched into sheets; ink for the scriptorium
    { id: 'pulp', name: 'Paper pulp', cat: 'parts', stack: 50, mass: 1, value: 2, tags: ['component'], art: 'crate', text: 'Wood, reed or rags beaten to a wet mash. The papermill couches it into sheets.' },
    { id: 'paper', name: 'Paper', cat: 'parts', stack: 75, mass: 1, value: 6, tags: ['component'], art: 'book', text: 'Pressed sheets. A scriptorium copies books on paper with less work than on linen.' },
    { id: 'ink', name: 'Ink', cat: 'parts', stack: 50, mass: 1, value: 5, tags: ['component'], art: 'eye', text: 'Soot or charcoal ground with gum and herbs: the scribe\'s black.' },
    { id: 'ledger', name: 'Bound ledger', cat: 'goods', stack: 10, mass: 1, value: 160, tags: ['trade'], art: 'book', text: 'Blank pages bound in leather: every trading house wants more of them.' },
    { id: 'chart', name: 'Drawn chart', cat: 'goods', stack: 1, mass: 1, value: 240, tags: ['unique', 'trade'], art: 'map', text: 'The hold\'s valleys and passes on one sheet: travellers pay well for a good one.' },
    // The saltworks: brine boiled to salt; salt keeps meat and fish through the winter
    { id: 'salt', name: 'Salt', cat: 'parts', stack: 75, mass: 1, value: 5, tags: ['component'], art: 'stone', text: 'Brine boiled dry in iron pans. Meat and fish packed in it keep for months.' },
    { id: 'saltmeat', name: 'Salt meat', cat: 'cured', stack: 75, mass: 1, value: 9, shelfD: 90, food: { kind: 'preserved', nutr: 4 }, art: 'item.meat',
      text: 'Packed in salt: keeps fifteen times as long as fresh meat.' },
    { id: 'saltfish', name: 'Salt fish', cat: 'cured', stack: 75, mass: 1, value: 10, shelfD: 75, food: { kind: 'preserved', nutr: 4 }, art: 'food',
      text: 'Split, salted and dried: a winter store from a summer catch.' },
    // The cooper: staves and hoops raise barrels; a barrel in the cask stretches one wort to nine drinks, and a
    // barrel store holds the drink
    { id: 'stave', name: 'Staves', cat: 'parts', stack: 50, mass: 1, value: 3, tags: ['component'], art: 'lumber', text: 'Riven and shaved boards, curved to stand in a ring.' },
    { id: 'hoop', name: 'Hoops', cat: 'parts', stack: 50, mass: 1, value: 4, tags: ['component'], art: 'wheel', text: 'Bent withies or iron bands that hold the staves tight.' },
    { id: 'barrel', name: 'Barrel', cat: 'parts', stack: 10, mass: 4, value: 40, tags: ['component'], art: 'crate', text: 'A tight barrel. In a fermenting cask it holds a larger brew; a barrel store holds drink.' },
    // The instrument maker: strings, drums, flutes, pipes, harps, fiddles and horns for the music hall and the festivals
    { id: 'strings', name: 'Strings', cat: 'parts', stack: 50, mass: 1, value: 6, tags: ['component'], art: 'gear', text: 'Twisted flax or dried gut, wound for an instrument.' },
    { id: 'handdrum', name: 'Hand drum', cat: 'goods', stack: 1, mass: 2, value: 120, tags: ['unique', 'trade'], art: 'trophy', text: 'A hide stretched over a bent wooden frame: it keeps the dance.' },
    { id: 'boneflute', name: 'Bone flute', cat: 'goods', stack: 1, mass: 1, value: 90, tags: ['unique', 'trade'], art: 'trophy', text: 'A long bone bored with six holes: thin and clear.' },
    { id: 'reedpipes', name: 'Pipes', cat: 'goods', stack: 1, mass: 1, value: 60, tags: ['unique', 'trade'], art: 'trophy', text: 'A row of wooden pipes bound side by side: any hand can make them.' },
    { id: 'lapharp', name: 'Lap harp', cat: 'goods', stack: 1, mass: 3, value: 320, tags: ['unique', 'trade'], art: 'trophy', text: 'A small harp held on the knee: the instrument of the feast hall.' },
    { id: 'fiddle', name: 'Fiddle', cat: 'goods', stack: 1, mass: 2, value: 260, tags: ['unique', 'trade'], art: 'trophy', text: 'Played with a bow: it can lead a whole festival.' },
    { id: 'brasshorn', name: 'Horn', cat: 'goods', stack: 1, mass: 3, value: 380, tags: ['unique', 'trade'], art: 'trophy', text: 'A coiled metal horn: heard from the far side of the valley.' },
    // ---- T.1 (docs/TAVERN.md 2.3, 4.1, append only): the tavern's vessels. A served drink needs a clean one; they are
    // never used up. gate 'TAVERN' (js/data/schema.js GATES): all('item') lists them only once the flag is on, and their
    // leaf (parts) is one no trader sells, so no stock roll changes. mugblank is the potter's unfired mug (the kiln fires it).
    { id: 'woodmug', name: 'Wooden mug', cat: 'parts', stack: 25, mass: 1, value: 4, mat: 'wood', tags: ['component'], art: 'food', gate: 'TAVERN',
      text: 'A turned wooden mug: the tavern\'s plain vessel.' },
    { id: 'mugblank', name: 'Unfired mug', cat: 'parts', stack: 25, mass: 1, value: 2, tags: ['component'], art: 'stone', gate: 'TAVERN',
      text: 'A clay mug shaped on the wheel. A kiln fires it hard.' },
    { id: 'firedmug', name: 'Fired mug', cat: 'parts', stack: 25, mass: 1, value: 8, tags: ['component'], art: 'food', gate: 'TAVERN',
      text: 'A glazed clay mug: a step finer than wood.' },
    { id: 'goblet', name: 'Goblet', cat: 'parts', stack: 10, mass: 1, value: 30, tags: ['component'], art: 'gold', gate: 'TAVERN',
      text: 'A stemmed cup of metal or glass. A fine one is remembered by whoever drinks from it.' },
    // ---- C4.1 (EMBERCROWN-CITY.md 8.2 Lime mortar, appended): the lime kiln's quicklime, a component of mortared walls. Its
    // leaf (parts) is one no trader or caravan sells, so no stock roll changes. ----
    { id: 'lime', name: 'Quicklime', cat: 'parts', stack: 75, mass: 1, value: 6, tags: ['component'], art: 'stone', text: 'Limestone or chalk burnt in a lime kiln: the binding of mortared walls.' },
    // ---- C8.1 (EMBERCROWN-CITY.md 8.2, the Works era, appended): gated on POWER (dark until C8.8), so all('item') and every
    // stock roll over it are unchanged until then. Brass is an item, not a material (8.3 adds only crucible steel and
    // ember-iron), so the positional material list does not move. The lens is the Hold-era item (glassworks). ----
    { id: 'spyglass', name: 'Spyglass', cat: 'tools', stack: 1, mass: 1, value: 260, tags: ['trade'], art: 'eye', gate: 'POWER',
      text: 'Two lenses in a brass tube. Kept at a watchtower, its lookout sees one region further.' },
    { id: 'acid', name: 'Acid', cat: 'parts', stack: 25, mass: 1, value: 20, tags: ['component'], art: 'eye', gate: 'POWER',
      text: 'A biting liquor in a sealed vial: it etches metal and fixes dyes.' },
    { id: 'saltpetre', name: 'Saltpetre', cat: 'parts', stack: 50, mass: 1, value: 14, tags: ['component'], art: 'stone', gate: 'POWER',
      text: 'White crystals leached from potash and salt: the heart of blasting powder.' },
    { id: 'blastcharge', name: 'Blast charge', cat: 'parts', stack: 10, mass: 2, value: 60, tags: ['component'], art: 'flame', gate: 'POWER',
      text: 'Powder packed in a paper case with a slow wick. Set in rock, it breaks a 3 by 3 block at once. Never a weapon.' },
    { id: 'brass', name: 'Brass', cat: 'parts', stack: 50, mass: 1, value: 30, tags: ['component'], art: 'gold', gate: 'POWER',
      text: 'A bright yellow metal for gears, bells and fittings. It does not rust.' },
    // ---- C9.1 (EMBERCROWN-CITY.md 8.2, the Gearwork era, appended): gated on GEARWORK (dark until C9.7). Gears go into every
    // Gearwork machine; the siege bolt is the bolt battery's shot (the stonethrower throws stone blocks). Ember-iron is a
    // material (materials.js), so its ingots are the ingot item's variant and need no row here. ----
    { id: 'gears', name: 'Gears', cat: 'parts', stack: 25, mass: 2, value: 90, tags: ['component'], art: 'gear', gate: 'GEARWORK',
      text: 'Cut brass wheels and iron pins: the works of hoists, winches, clocks and engines.' },
    { id: 'siegebolt', name: 'Siege bolts', cat: 'parts', stack: 50, mass: 1, value: 16, tags: ['component'], art: 'sword', gate: 'GEARWORK',
      text: 'Heavy iron-tipped bolts, a bundle at a time: the bolt battery looses nothing else.' },
    // ---- Wares (append only): the rows of WARE_ITEMS above, gated on WARES ----
    ...WARE_ITEMS,
    // ---- v0.7.1 (BALANCE track, appended): the founding provisions of a hold founded from the title (people/forage.js
    // starterAid, NEEDS.forage.prov). A few sacks, each unit a day's food for one: preserved (rats never reach them: the
    // vermin incident spoils raw food and meals only), slow to spoil, at half the rate again under a roof (roofRotPct).
    // Value 0: never bought, sold or counted as wealth, so no trader's stock roll or wealth sum changes. ----
    { id: 'provisions', name: 'Founding stores', cat: 'preserved', stack: 40, mass: 1, value: 0, shelfD: 120, roofRotPct: 50, food: { kind: 'preserved', nutr: 33 }, art: 'crate',
      text: 'Sealed sacks of hard bread, dried peas and salt pork packed for the road: a day\'s food for one each. Rats cannot get in; they keep a season and more, longer under a roof. They will not last: plant a field.' },
  ],
  zonePreset: [
    { id: 'all', name: 'All', cats: ['raw', 'materials', 'food', 'medicine', 'apparel', 'weapons', 'armour', 'tools', 'furniture', 'art', 'gems', 'coins', 'goods'], pri: 1,
      text: 'All but rough stone and corpses.' },
    { id: 'raw', name: 'Raw', cats: ['raw'], pri: 1, text: 'Wood, ore, clay, hides.' },
    { id: 'goods', name: 'Workshop goods', cats: ['materials', 'furniture', 'tools'], pri: 1, text: 'Blocks, ingots, furniture.' },
    { id: 'store', name: 'Food store', cats: ['food'], pri: 2, text: 'Food and drink, filled first.' },
    { id: 'armoury', name: 'Armoury', cats: ['weapons', 'armour', 'apparel'], pri: 1, text: 'Weapons, armour and clothes.' },
    { id: 'dump', name: 'Dump', cats: ['stone', 'corpses'], pri: 0, text: 'Rough stone and corpses, out of the way.' },
    // Stage 2
    { id: 'medicine', name: 'Medicine', cats: ['medicine', 'herbs'], pri: 2, text: 'Herbs, bandages, salves.' },
    { id: 'valuables', name: 'Valuables', cats: ['gems', 'coins', 'art', 'goods'], pri: 1, text: 'Gems, coins, art, trade goods.' },
  ],
  outfit: [
    { id: 'worker', name: 'Worker', allow: ['apparel', 'tools'] },
    { id: 'soldier', name: 'Soldier', allow: ['apparel', 'armour', 'weapons'] },
    { id: 'any', name: 'Any' },
  ],
};

// Stage Z2.4 items once STAGED: moved into DATA.item above at the Z2 switch (the export stays, empty, for old readers).
export const STAGED = { item: [] };

/** W6.2b: the instrument maker's goods (all cat 'goods', stack 1, quality-bearing); festival quality counts them. */
export const INSTRUMENT_KINDS = Object.freeze(['reedpipes', 'handdrum', 'boneflute', 'fiddle', 'lapharp', 'brasshorn',
  // Wares (gated on WARES: a closed gate leaves these kinds out of every stock, so nothing counts them)
  'lute', 'handbells', 'zither', 'ocarina', 'wardrum', 'glasschimes']);
// ---- v0.9.7 ITM: the retired rows outside the wares lists leave too ----
if (RETIRE_ITEMS) DATA.item = DATA.item.filter((d) => !Object.hasOwn(RETIRED_ITEMS, d.id));
