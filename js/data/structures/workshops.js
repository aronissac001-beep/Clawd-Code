// Structure defs (doc 7.1 schema; owner G). size [w, h] in tiles; cost is per tile for walls and
// floors, otherwise per structure; work is game minutes at speed 1.0 x the material work percent.
// art is a key in the art registry (D, js/engine/art/keys.js). stage: the build stage that
// introduces the def (schema STAGES; menus show availableIn(def, stage)). Stage 1a: the slice
// structures of 14.6 are tagged '1a'; the rest are early samples for later stages.
// autoBills are the smart default bills (5.7): building the bench adds them at once.
// Stage 2 (7.6, Camp to Village; the blast furnace is Village here, not Hold, because steel is a
// Hold-era (Village) tech and Hearth level 3 needs it; the mint, runeforge and siege workshop are
// Stage 3). workplace benches have no bills: the work type works at them (woodyard, quarry, study).
// An icon stands in as art until D registers struct.<id> (the renderer then draws it on its own).
// Z2.9 (F27, ranks not unlocks): no row has a `tier` gate. `band` is the rank a row was written for (a
// content label for menus and tests, never read by a placement gate); a row is paced by its materials,
// its `tech` and, for furniture, its recipe's minSkill (js/data/recipes.js). A row that must wait for an
// arrival (a noble's rooms) would keep `tier` with the `arrival` flag; none does yet.
import { STRUCTURES as ADDON_ROWS } from '../addons.js';
import { DATA as RESEARCH } from '../research.js';
import { alch2On } from '../../game/core/flags.js';   // v0.10.3 MIX
// Z2.4 (3.10): the bench add-ons and the winch (js/data/addons.js STRUCTURES), every hold's from Stage 2: no tier
// gate (F27; `band` is the rank they were written for)
const bandOf = (tech) => { const t = RESEARCH.tech.find((x) => x.id === tech), e = t && RESEARCH.era.find((x) => x.id === t.era); return e ? e.tier : 'camp'; };
// (their art: struct.<id>, drawn by kit2.js's Z2 parts; the icons in addons.js are menu icons)
const ADDON_ART = Object.fromEntries(['cutting_yard', 'cask_cellar', 'quench_trough', 'armourer_stand', 'slag_pit', 'alloy_crucible', 'ember_forge', 'tap_stand',
  'hardening_vat', 'silk_frame', 'glazing_kiln', 'vault_kiln', 'winch'].map((id) => [id, `struct.${id}`]));
const addonRows = ADDON_ROWS.filter((r) => r.cat === 'workshops').map(({ tier, ...r }) => ({ ...r, band: bandOf(r.tech), stage: '2', art: ADDON_ART[r.id] || r.art }));
/** The winch (utility.js takes it: its rows must be cat 'utility'). */
export const WINCH_ROWS = ADDON_ROWS.filter((r) => r.cat !== 'workshops').map(({ tier, ...r }) => ({ ...r, band: bandOf(r.tech), stage: '2', art: ADDON_ART[r.id] || r.art }));

export const DATA = {
  structure: [
    { id: 'carpenter', name: "Carpenter's bench", cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 60, hp: 200,
      tech: 'carpentry', band: 'camp', workbench: { workType: 'craft', addons: ['matched_sets'] }, flags: ['flammable'], art: 'struct.carpenter', stage: '1a',
      levels: [{ name: 'Joinery', cost: { wood: 40, 'ingot:iron': 10 }, work: 120 }],
      text: 'Wooden beds, tables, chairs and props. Placing furniture with none in stock adds a bill here.' },
    { id: 'mason', name: "Mason's bench", cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 20, stone: 2 }, work: 60, hp: 300,
      tech: 'masonry', band: 'camp', workbench: { workType: 'craft', addons: ['cutting_yard'], autoBills: [{ recipe: 'cut_blocks', mode: 'until', n: 100 }] },
      art: 'struct.mason', stage: '1a', levels: [{ name: 'Stoneyard', cost: { block: 40, 'ingot:iron': 10 }, work: 120 }],
      text: 'Cuts rough stone into blocks (until 100 by default), and makes pillars and stone furniture.' },
    { id: 'campfire', name: 'Campfire', cat: 'workshops', kind: 'construct', size: [1, 1], cost: { wood: 20 }, work: 20, hp: 80, band: 'camp',
      light: { lvl: 2, r: 4, fuel: { k: 'wood', perDay: 4 } }, heat: 60,
      workbench: { workType: 'cook', autoBills: [{ recipe: 'simple_meal', mode: 'until', n: 2, perCol: true }] },
      flags: ['flammable', 'light'], art: 'struct.campfire', stage: '1b', text: 'Cooks simple meals (until 2 per colonist by default). Light and warmth.' },
    // Art: the 'flame' and 'hammer' icons stand in (the renderer then draws kit.js) until D registers struct.bloomery and struct.forge.
    { id: 'bloomery', name: 'Bloomery', cat: 'workshops', tags: ['forge'], kind: 'construct', size: [2, 2], cost: { stone: 6, wood: 20 }, work: 90, hp: 400, band: 'camp', tech: 'bloomery',
      heat: 80, workbench: { workType: 'smith', autoBills: [{ recipe: 'smelt_iron', mode: 'until', n: 60 }] }, art: 'flame', stage: '1b',
      text: 'Smelts ore with coal into copper, tin and iron ingots. By default: iron while ore is stocked, until 60 iron ingots.' },
    { id: 'forge', name: 'Forge and anvil', cat: 'workshops', tags: ['forge'], kind: 'construct', size: [2, 2], cost: { stone: 4, wood: 30 }, work: 90, hp: 400, band: 'camp', tech: 'bloomery',
      heat: 80, workbench: { workType: 'smith' }, art: 'hammer', stage: '1b',
      text: 'Hammers ingots into picks and spears.' },
    // ---- Stage 2: fire and food ----
    { id: 'butcher', name: 'Butcher\'s table', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 1], cost: { wood: 30 }, work: 60, hp: 150, band: 'camp', tech: 'cooking',
      workbench: { workType: 'cook', autoBills: [{ recipe: 'butcher', mode: 'forever', n: 1 }] }, flags: ['flammable'], beauty: -1, art: 'food', stage: '2',
      text: 'Cuts carcasses into meat, hide, bone and tallow (forever by default, while carcasses exist).' },
    { id: 'stove', name: 'Hearthstove kitchen', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 1], cost: { block: 30, 'ingot:iron': 10 }, work: 120, hp: 400, band: 'hamlet', tech: 'cooking',
      heat: 80, workbench: { workType: 'cook', autoBills: [{ recipe: 'stove_meal', mode: 'until', n: 2, perCol: true }] }, art: 'flame', stage: '2',
      text: 'A proper kitchen: fine meals, feasts, stews, bread, rations and cheese. Simple meals until 2 per colonist by default.' },
    { id: 'smokehouse', name: 'Smokehouse', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { wood: 60, block: 20 }, work: 150, hp: 300, band: 'hamlet', tech: 'smokehouse',
      workbench: { workType: 'cook' }, flags: ['flammable'], art: 'flame', stage: '2', text: 'Smokes meat and fish to keep six times as long. Loaded, it works unattended.' },
    { id: 'windmill', name: 'Windmill', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { wood: 80, millstone: 1 }, work: 240, hp: 400, band: 'hamlet', tech: 'milling', needs: ['openSky'],
      workbench: { workType: 'cook' }, flags: ['flammable'], art: 'wheel', stage: '2', text: 'Grinds grain into flour under the open sky.' },
    { id: 'watermill', name: 'Watermill', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { wood: 80, block: 40, millstone: 1 }, work: 300, hp: 600, band: 'village', tech: 'waterworks',
      needs: ['riverEdge'], workbench: { workType: 'cook' }, mods: [{ key: 'work.bench', op: 'pct', value: 25, when: 'near' }], art: 'wheel', stage: '2',
      text: 'Grinds grain on the river, and its wheel drives benches next to it 25% faster.' },
    { id: 'brewery', name: 'Brewery', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { wood: 60, block: 10 }, work: 150, hp: 300, band: 'camp', tech: 'brewing',
      workbench: { workType: 'cook' }, flags: ['flammable'], art: 'food', stage: '2', text: 'Boils grain, honey or fruit into wort for the casks.' },
    { id: 'cask', name: 'Fermenting cask', cat: 'workshops', tags: ['food'], kind: 'construct', size: [1, 1], cost: { wood: 25 }, work: 40, hp: 100, band: 'camp', tech: 'brewing',
      workbench: { workType: 'cook' }, flags: ['flammable'], art: 'crate', stage: '2', text: 'Load one wort: 4 days later it holds 6 drinks. Cool cellars age it well.' },
    // ---- Stage 2: wood ----
    { id: 'woodyard', name: 'Woodcutter\'s yard', cat: 'workshops', kind: 'construct', size: [3, 3], cost: { wood: 50 }, work: 120, hp: 300, band: 'camp',
      workbench: { workType: 'chop', workplace: true }, flags: ['flammable', 'storage'], store: { stacks: 6, cats: ['wood'] },
      mods: [{ key: 'work.chop', op: 'pct', value: 20, when: 'near' }], art: 'lumber', stage: '2', text: 'Choppers within 12 tiles work 20% faster; it stores six stacks of logs.' },
    { id: 'fletcher', name: 'Fletcher\'s bench', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 60, hp: 200, band: 'hamlet', tech: 'fletching',
      workbench: { workType: 'craft' }, flags: ['flammable'], art: 'saw', stage: '2', text: 'Shortbows, longbows and crossbows.' },
    { id: 'charkiln', name: 'Charcoal kiln', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { block: 30, wood: 10 }, work: 90, hp: 300, band: 'camp', tech: 'charcoal',
      heat: 40, workbench: { workType: 'craft' }, art: 'flame', stage: '2', text: 'Burns wood slowly into charcoal. Loaded, it works unattended.' },
    // ---- Stage 2: stone ----
    { id: 'quarry', name: 'Surface quarry', cat: 'workshops', tags: ['deep'], kind: 'construct', size: [3, 3], cost: { wood: 40 }, work: 120, hp: 400, band: 'camp', needs: ['rockFace'],
      workbench: { workType: 'mine', workplace: true }, art: 'quarry', stage: '2', text: 'Against a rock face: miners cut rough stone here slowly, without end. Stone piles near it count as stored.' },
    { id: 'sculptor', name: 'Sculptor\'s studio', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { block: 40, wood: 20 }, work: 120, hp: 300, band: 'village', tech: 'sculpture',
      workbench: { workType: 'art' }, art: 'trophy', stage: '2', text: 'Statues of the hold\'s stories, and figurines for traders.' },
    // ---- Stage 2: metal ----
    { id: 'blastfurnace', name: 'Blast furnace', cat: 'workshops', tags: ['forge'], kind: 'construct', size: [2, 3], cost: { brick: 60, block: 40, 'ingot:iron': 20 }, work: 300, hp: 800, band: 'village', tech: 'steel',
      heat: 120, workbench: { workType: 'smith' }, art: 'flame', stage: '2', text: 'Iron and charcoal become steel.' },
    // ---- Stage 2: cloth ----
    { id: 'tannery', name: 'Tannery', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { wood: 50 }, work: 120, hp: 200, band: 'hamlet', tech: 'tanning',
      workbench: { workType: 'tailor' }, beauty: -2, flags: ['flammable'], art: 'crate', stage: '2', text: 'Hides become leather and pelts fur. Loaded, a batch cures for a day.' },
    { id: 'loom', name: 'Loom', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 50 }, work: 90, hp: 150, band: 'hamlet', tech: 'weaving',
      workbench: { workType: 'tailor' }, flags: ['flammable'], art: 'crate', stage: '2', text: 'Flax becomes linen, wool becomes wool cloth.' },
    { id: 'tailor', name: 'Tailor\'s bench', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40, cloth: 10 }, work: 90, hp: 150, band: 'hamlet', tech: 'tailoring',
      workbench: { workType: 'tailor', autoBills: [{ recipe: 'make_bandages', mode: 'until', n: 10 }] }, flags: ['flammable'], art: 'crate', stage: '2',
      text: 'Clothes, leather gear, bandages (until 10 by default), carpets and banners.' },
    // ---- Stage 2: earth ----
    { id: 'potter', name: 'Potter\'s wheel', cat: 'workshops', kind: 'construct', size: [1, 1], cost: { wood: 30, block: 10 }, work: 60, hp: 120, band: 'hamlet', tech: 'pottery',
      workbench: { workType: 'craft' }, art: 'wheel', stage: '2', text: 'Jars, pickles and fine pottery for traders.' },
    { id: 'kiln', name: 'Brick kiln', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { block: 40 }, work: 120, hp: 500, band: 'hamlet', tech: 'pottery',
      heat: 60, workbench: { workType: 'craft' }, art: 'flame', stage: '2', text: 'Fires clay into bricks.' },
    { id: 'glassworks', name: 'Glassworks', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { brick: 40, block: 20 }, work: 180, hp: 500, band: 'village', tech: 'glassblowing',
      heat: 80, workbench: { workType: 'craft' }, art: 'eye', stage: '2', text: 'Sand and charcoal become glass: windows, lanterns and vials.' },
    // ---- Stage 2: care, fine work and lore ----
    { id: 'apothecary', name: 'Apothecary', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [2, 2], cost: { wood: 50, block: 10 }, work: 120, hp: 200, band: 'hamlet', tech: 'herbalism',
      workbench: { workType: 'care', autoBills: [{ recipe: 'make_poultice', mode: 'until', n: 2, perCol: true }] }, flags: ['flammable'], art: 'heart', stage: '2',
      text: 'Poultices (until 2 per colonist by default), salves, sleeping draughts and candles.' },
    { id: 'jeweller', name: 'Jeweller\'s bench', cat: 'workshops', tags: ['forge'], kind: 'construct', size: [2, 1], cost: { wood: 30, 'ingot:iron': 10 }, work: 120, hp: 200, band: 'village', tech: 'jewellery',
      workbench: { workType: 'art' }, art: 'gold', stage: '2', text: 'Cuts gems and sets them in rings, amulets and circlets.' },
    { id: 'study', name: 'Study desk', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 60, hp: 150, band: 'camp',
      workbench: { workType: 'lore', workplace: true }, flags: ['flammable'], art: 'book', stage: '2', text: 'A scholar reads the books and tablets the hold finds here. A finished desk also makes everything the hold does teach a quarter more.' },
    { id: 'surveytable', name: 'Survey table', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [2, 1], cost: { wood: 40, cloth: 10 }, work: 90, hp: 150, band: 'village', tech: 'prospecting',
      workbench: { workType: 'lore', workplace: true }, flags: ['flammable'], art: 'map', stage: '2', text: 'Maps the rock: a surveyor reveals ore veins within 12 tiles of a chosen spot.' },
    { id: 'scriptorium', name: 'Scriptorium', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [3, 2], cost: { wood: 80, block: 40 }, work: 240, hp: 400, band: 'village', tech: 'masonry2',
      workbench: { workType: 'lore' }, mods: [{ key: 'research.speed', op: 'pct', value: 25, when: 'here' }], flags: ['flammable'], art: 'book', stage: '2',
      text: 'Copies books for joy and trade. Writing them teaches Law codes and Printing.' },
    { id: 'trainingyard', name: 'Training yard', cat: 'workshops', tags: ['defence'], kind: 'construct', size: [4, 4], cost: { wood: 80 }, work: 180, hp: 300, band: 'village', tech: 'watchtowers',
      flags: ['flammable'], mods: [{ key: 'learn.melee', op: 'pct', value: 50, when: 'here' }, { key: 'learn.archery', op: 'pct', value: 50, when: 'here' }],
      art: 'sword', stage: '2', text: 'Soldiers spar and shoot at butts in their joy hours: Melee and Archery at half speed.' },
    ...addonRows,
    // ---- W6.2a (EMBERCROWN-WORLD.md 5 P2 row 13, append only): four chain workshops. Their art is drawn by kit2.js
    // (CHAIN_ARTS: struct.<id>); the icon stands in until keys.js registers the keys. Their smart default bills start
    // each chain from wood, which every region has (js/data/recipes.js W6.2a).
    { id: 'dyer', name: 'Dyer\'s vats', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { wood: 40, block: 10 }, work: 120, hp: 200, band: 'hamlet', tech: 'weaving',
      workbench: { workType: 'tailor', autoBills: [{ recipe: 'boil_bark', mode: 'until', n: 4 }] }, beauty: -1, flags: ['flammable'], art: 'crate', stage: '2',
      text: 'Woad, madder, herbs and bark steep into dyes; dyed cloth makes finer clothes. Felt from wool and soap.' },
    { id: 'apiary', name: 'Apiary', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { wood: 50 }, work: 90, hp: 150, band: 'hamlet', tech: 'husbandry',
      workbench: { workType: 'cook', autoBills: [{ recipe: 'build_hiveframe', mode: 'until', n: 4 }, { recipe: 'set_frames', mode: 'until', n: 8 }, { recipe: 'press_comb', mode: 'until', n: 20 }] },
      beauty: 1, flags: ['flammable'], art: 'farm', stage: '2', text: 'Comb frames go out to the hives and come back full in three days: honey and beeswax.' },
    { id: 'chandler', name: 'Chandler\'s bench', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 90, hp: 150, band: 'hamlet', tech: 'herbalism',
      workbench: { workType: 'craft', autoBills: [{ recipe: 'make_splints', mode: 'until', n: 12 }] }, flags: ['flammable'], art: 'flame', stage: '2',
      text: 'Candles from tallow or wax, rushlights and splints, tapers for the shrines, hand lamps and wax figures.' },
    { id: 'soapworks', name: 'Soapworks', cat: 'workshops', kind: 'construct', size: [2, 2], cost: { block: 30, wood: 20 }, work: 150, hp: 300, band: 'hamlet', tech: 'herbalism',
      heat: 30, workbench: { workType: 'craft', autoBills: [{ recipe: 'burn_ash', mode: 'until', n: 10 }, { recipe: 'calcine_potash', mode: 'until', n: 4 }] }, beauty: -2, art: 'heart', stage: '2',
      text: 'Ash, lye and fat boil into soap; a hold with a soapworks breathes cleaner air. Potash for the glassworks.' },
    // ---- W6.2b (EMBERCROWN-WORLD.md 5 P2 row 13, append only): four more chain workshops.
    // Art: kit2.js CHAIN_ARTS (struct.<id>). Default bills start each chain from wood (js/data/recipes.js W6.2b).
    { id: 'papermill', name: 'Papermill', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [2, 2], cost: { wood: 50, block: 10 }, work: 120, hp: 200, band: 'hamlet', tech: 'weaving',
      workbench: { workType: 'craft', autoBills: [{ recipe: 'pulp_wood', mode: 'until', n: 6 }, { recipe: 'couch_paper', mode: 'until', n: 24 }] }, beauty: -1, flags: ['flammable'],
      art: 'book', stage: '2', text: 'Wood, reed fibre or rags to pulp, pulp to paper; ink from soot. Books copied on paper take less work.' },
    { id: 'saltworks', name: 'Saltworks', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { block: 30, 'ingot:iron': 4 }, work: 150, hp: 300, band: 'hamlet', tech: 'smokehouse',
      heat: 30, workbench: { workType: 'cook', autoBills: [{ recipe: 'boil_brine', mode: 'until', n: 20 }] }, beauty: -1, art: 'stone', stage: '2',
      text: 'A brine pump and boiling pans: salt, then salt meat and fish that keep for months.' },
    { id: 'cooper', name: 'Cooper\'s bench', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 90, hp: 150, band: 'hamlet', tech: 'brewing',
      workbench: { workType: 'craft', autoBills: [{ recipe: 'rive_staves', mode: 'until', n: 16 }, { recipe: 'bend_withies', mode: 'until', n: 4 }, { recipe: 'raise_barrel', mode: 'until', n: 2 }] },
      flags: ['flammable'], art: 'crate', stage: '2', text: 'Staves and hoops to barrels: a cask with a barrel makes nine drinks.' },
    { id: 'luthier', name: 'Instrument maker', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 90, hp: 150, band: 'hamlet', tech: 'carpentry',
      workbench: { workType: 'art', autoBills: [{ recipe: 'cut_pipes', mode: 'until', n: 1 }] }, beauty: 1, flags: ['flammable'], art: 'trophy', stage: '2',
      text: 'Pipes, drums, flutes, fiddles, harps and horns: music for the hall and better festivals.' },
    // ---- C8.1 (EMBERCROWN-CITY.md 8.2, append only): the Works era's workshops, gated on POWER (dark until C8.8). Their
    // recipes are js/data/recipes.js C8.1; icons stand in as art until D registers struct.<id> (C8.6). ----
    { id: 'millstonedrive', name: 'Millstone drive', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { block: 30, wood: 20, millstone: 1 }, work: 240, hp: 500, band: 'hamlet',
      tech: 'milling', gate: 'POWER', workbench: { workType: 'cook', autoBills: [{ recipe: 'grind_flour_drive', mode: 'until', n: 40 }] }, art: 'wheel', stage: '2',
      text: 'A millstone turned by a shaft, anywhere one can reach: grain to flour, twice as fast on full power.' },
    { id: 'lensgrinder', name: 'Lens grinder', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 30, 'ingot:iron': 6 }, work: 120, hp: 200, band: 'crownhold', tech: 'lenses', gate: 'POWER',
      workbench: { workType: 'art' }, flags: ['flammable'], art: 'eye', stage: '2', text: 'A turning lap of fine grit: glass becomes lenses, and lenses and brass a spyglass.' },
    { id: 'alchemist', name: 'Alchemist\'s bench', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [2, 1], cost: { wood: 30, block: 10, glass: 6 }, work: 150, hp: 200, band: 'crownhold',
      tech: 'alchemy', gate: 'POWER', heat: 30, workbench: { workType: 'care' }, flags: ['flammable'], art: 'heart', stage: '2',
      text: 'Retorts, vials and a small furnace: acid, saltpetre, quicklime, fixed dyes and, with Blasting powder, blast charges.',
      // v0.10.3 MIX: the one bench of mixtures, early and without glass; the chemicals still wait for Alchemy (their recipes' tech)
      ...(alch2On() ? { cost: { wood: 30, block: 10 }, band: 'hamlet', tech: 'mixtures', text: 'Say what a mixture should do and how you will use it: potions, flasks, coated arrows and siege vessels. With Alchemy also acid, saltpetre, quicklime, fixed dyes and blast charges.' } : {}) },
    { id: 'press', name: 'Printing press', cat: 'workshops', tags: ['lore'], kind: 'construct', size: [2, 1], cost: { wood: 40, 'ingot:iron': 10 }, work: 180, hp: 250, band: 'crownhold', tech: 'printing', gate: 'POWER',
      workbench: { workType: 'lore' }, flags: ['flammable'], art: 'book', stage: '2', text: 'Set type, inked and pressed onto paper: books in a fraction of a scribe\'s time.' },
    // ---- C9.1 (EMBERCROWN-CITY.md 8.2, append only): the Gearwork era's workshop, gated on GEARWORK (dark until C9.7). Its
    // recipes are js/data/recipes.js C9.1; an icon stands in as art until D registers struct.siegeworkshop (C9.5). ----
    { id: 'siegeworkshop', name: 'Siege workshop', cat: 'workshops', tags: ['defence'], kind: 'construct', size: [3, 2], cost: { wood: 80, block: 20, 'ingot:iron': 20 }, work: 300, hp: 600, band: 'crownhold',
      tech: 'siegeengines', gate: 'GEARWORK', workbench: { workType: 'smith', autoBills: [{ recipe: 'make_siegebolts', mode: 'until', n: 50 }] }, flags: ['flammable'], art: 'hammer', stage: '2',
      text: 'A long shed of jigs and great saws: gears, siege bolts and the frames of the engines.' },
    // ---- Wares (the ITEMS track, append only): three benches for the wares chains, gated on WARES (js/game/core/flags.js). Their
    // recipes are js/data/recipes.js WARE_RECIPES; art struct.<id> is js/engine/art/items2.js WARE_STRUCTS. ----
    { id: 'bonecarver', name: 'Bone carver', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 30, block: 6 }, work: 90, hp: 150, band: 'hamlet', gate: 'WARES',
      workbench: { workType: 'art', autoBills: [{ recipe: 'saw_bone', mode: 'until', n: 12 }] }, flags: ['flammable'], art: 'struct.bonecarver', stage: '2',
      text: 'Saws, drills and polishing stones: bone into beads, combs, dice, rings and charms; shell into inlay.' },
    { id: 'distillery', name: 'Still', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { brick: 20, 'ingot:copper': 12, wood: 20 }, work: 160, hp: 250, band: 'hamlet',
      tech: 'brewing', gate: 'WARES', heat: 40, workbench: { workType: 'cook' }, art: 'struct.distillery', stage: '2',
      text: 'A copper pot and a coiled pipe over a fire: wine, ale and mead run into brandy and spirits.' },
    { id: 'toymaker', name: 'Toymaker\'s bench', cat: 'workshops', kind: 'construct', size: [2, 1], cost: { wood: 40 }, work: 90, hp: 150, band: 'hamlet', tech: 'carpentry',
      gate: 'WARES', workbench: { workType: 'craft', autoBills: [{ recipe: 'turn_spintop', mode: 'until', n: 3 }] }, flags: ['flammable'], art: 'struct.toymaker', stage: '2',
      text: 'Tops, dolls, carts, puzzle boxes, kites and the Cairns board: toys for children and for traders.' },
  ],
};
