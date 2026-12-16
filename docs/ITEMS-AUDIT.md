# Item audit (v0.9.7 ITM)

Owner request: "Remove useless items and so forth." Every item kind in js/data was checked for where it comes from and
what uses it, with the registry and a scan of every data file and game module (the script's checks now live in
tools/tests/items097.test.mjs and tools/validate-data.mjs).

- **Comes from**: a recipe output, a plant yield, an animal product or carcass, an ore deposit, a trader category it
  sells, or the sim itself (mining, felling, gathering, fishing, death, founding stores).
- **Used by**: a recipe input (by kind or by category), a build cost (by kind or by material category), a furniture
  install, a light's fuel, being eaten, drunk, worn, wielded or used as medicine, fuel or a tool, or a named role in a
  system: festivals and performances (INSTRUMENT_KINDS), children's play (childhood.js TOYS), tavern vessels,
  guests' gear, noble demands and likes, goals, research, ethics, trader prizes. Goods tagged trade or art (sold to
  caravans, counted as wealth, prized by art and gem traders) count as having a trade or decor role.

Counts as shipped (all gates open): **361 item kinds, 435 recipes**. After the clean-up: **327 item kinds, 393 recipes**
(34 kinds and 42 recipes retired, 9 of the recipes the magma benches' copies).

The clean-up sits behind `RETIRE_ITEMS` (js/game/core/flags.js), off until the ship step, so every hold plays and
hashes as before while it is in review. When it is on, the rows leave DATA (js/data/items.js `RETIRED_ITEMS`,
js/data/recipes.js `RETIRED_RECIPES`), the Guide, the item facts sheet, the bench menus, stockpile filters and caravans
stop showing them (they all read the registry), and an old hold converts on load (js/game/core/migrate-items.js).

## 1. Retired items (34)

Why each one goes: nothing ever consumed, placed, wore, ate, demanded or prized it. Each was made at a bench and could
only sit in a stockpile until a caravan bought it. Several are near-duplicates of an item that does have a use (seven
book kinds beside the Book that guests write, nobles want and schools need; three candle kinds that no lamp burns beside
the Candle that every lantern burns). The "trade good for each people" rows promised a buyer ("the Deepforge trust
nothing else") that no trader row or caravan rule ever had.

"Becomes" is what an old save's stacks turn into: the named kind one for one (name, maker and quality kept), or
`coins`: n x value / 10 coins, at least 1, on the same tile (forbidden stays forbidden).

| Kind | Name | Category | Value (tenths) | Made by | Becomes |
|---|---|---|---|---|---|
| almanac | Almanac | goods | 700 | write_almanac (scriptorium) | book |
| herbal | Herbal | goods | 900 | write_herbal (scriptorium) | book |
| songbook | Songbook | goods | 760 | write_songbook (scriptorium) | book |
| bestiary | Bestiary | goods | 1000 | write_bestiary (scriptorium) | book |
| treatise | Smith's treatise | goods | 1200 | write_treatise (scriptorium) | book |
| primer | Primer | goods | 260 | write_primer (scriptorium) | book |
| atlas | Atlas | goods | 1400 | bind_atlas (scriptorium) | book |
| chart | Drawn chart | goods | 240 | draw_chart (scriptorium) | scroll |
| ledger | Bound ledger | goods | 160 | bind_ledger (papermill) | scroll |
| waxtablet | Wax tablet | goods | 50 | make_waxtablet (apiary) | scroll |
| taper | Tapers | parts | 12 | roll_tapers (chandler) | candle |
| scentcandle | Herb candles | parts | 20 | make_scentcandle (chandler) | candle |
| mourncandle | Mourning candles | goods | 50 | dip_mourncandle (chandler) | candle |
| herbsoap | Herb soap | parts | 16 | herb_soap (soapworks) | soap |
| urn | Storage urn | furniture | 120 | make_storage_urn (potter), mg_make_storage_urn (magma_kiln) | finepottery |
| cruciblepot | Crucible set | goods | 340 | fire_crucibles (kiln), mg_fire_crucibles (magma_kiln) | finepottery |
| bonebeads | Bone beads | goods | 25 | carve_bonebeads (bonecarver) | coins |
| bonecomb | Bone comb | goods | 45 | carve_bonecomb (bonecarver) | coins |
| dice | Bone dice | goods | 20 | carve_dice (bonecarver) | coins |
| whistle | Bone whistle | goods | 15 | bore_whistle (bonecarver) | coins |
| inlaybox | Inlaid box | goods | 520 | make_inlaybox (bonecarver) | coins |
| pearlbox | Shell-inlay casket | goods | 640 | make_pearlbox (bonecarver) | coins |
| grovecharm | Grove charm | goods | 70 | tie_grovecharm (bonecarver) | coins |
| glassbeads | Glass beads | goods | 40 | wind_glassbeads (glassworks), mg_wind_glassbeads (magma_glass) | coins |
| marbles | Glass marbles | goods | 30 | make_marbles (glassworks), mg_make_marbles (magma_glass) | coins |
| cutglassbowl | Cut-glass bowl | goods | 460 | cut_glassbowl (glassworks), mg_cut_glassbowl (magma_glass) | coins |
| glowlantern | Glowglass lantern | goods | 380 | make_glowlantern (glassworks), mg_make_glowlantern (magma_glass) | coins |
| glasslantern | Glass lantern | parts | 45 | make_glass_lantern (glassworks), mg_make_glass_lantern (magma_glass) | coins |
| handlamp | Hand lamp | parts | 90 | make_handlamp (chandler) | coins |
| firejar | Fire oil jar | goods | 110 | seal_firejar (chandler) | coins |
| gravenbar | Graven bar | goods | 260 | engrave_bar (forge) | coins |
| seedbundle | Seed bundle | goods | 60 | wrap_seedbundle (stove) | coins |
| saddlecloth | Felted saddlecloth | goods | 150 | felt_saddlecloth (dyer) | coins |
| paintedware | Painted crockery | goods | 90 | paint_crockery (potter), mg_paint_crockery (magma_kiln) | coins |

## 2. Retired recipes (42)

A recipe goes when everything it makes is retired. An old hold's bill for it becomes a bill for the merged recipe (same
bench, mode, count and limits) when that bench makes it and has no such bill yet; otherwise the bill is removed. A job
in progress for a retired recipe ends ("no recipe") and drops what it carried.

| Recipe | Bench | Made | Bill becomes |
|---|---|---|---|
| write_almanac | scriptorium | almanac | copy_book_paper |
| write_herbal | scriptorium | herbal | copy_book_paper |
| write_songbook | scriptorium | songbook | copy_book_paper |
| write_bestiary | scriptorium | bestiary | copy_book_paper |
| write_treatise | scriptorium | treatise | copy_book_paper |
| write_primer | scriptorium | primer | copy_book_paper |
| bind_atlas | scriptorium | atlas | copy_book_paper |
| draw_chart | scriptorium | chart | write_scroll |
| bind_ledger | papermill | ledger | bill removed |
| make_waxtablet | apiary | waxtablet | bill removed |
| roll_tapers | chandler | taper | pour_wax_candles |
| make_scentcandle | chandler | scentcandle | pour_wax_candles |
| dip_mourncandle | chandler | mourncandle | dip_candles |
| herb_soap | soapworks | herbsoap | boil_soap |
| make_storage_urn | potter | urn | fine_pottery |
| mg_make_storage_urn | magma_kiln | urn | mg_fine_pottery |
| fire_crucibles | kiln | cruciblepot | bill removed |
| mg_fire_crucibles | magma_kiln | cruciblepot | mg_fine_pottery |
| paint_crockery | potter | paintedware | fine_pottery |
| mg_paint_crockery | magma_kiln | paintedware | mg_fine_pottery |
| carve_bonebeads | bonecarver | bonebeads | bill removed |
| carve_bonecomb | bonecarver | bonecomb | bill removed |
| carve_dice | bonecarver | dice | bill removed |
| bore_whistle | bonecarver | whistle | bill removed |
| make_inlaybox | bonecarver | inlaybox | bill removed |
| make_pearlbox | bonecarver | pearlbox | bill removed |
| tie_grovecharm | bonecarver | grovecharm | bill removed |
| wind_glassbeads | glassworks | glassbeads | blow_glassfigurine |
| mg_wind_glassbeads | magma_glass | glassbeads | mg_blow_glassfigurine |
| make_marbles | glassworks | marbles | blow_glassfigurine |
| mg_make_marbles | magma_glass | marbles | mg_blow_glassfigurine |
| cut_glassbowl | glassworks | cutglassbowl | blow_glassfigurine |
| mg_cut_glassbowl | magma_glass | cutglassbowl | mg_blow_glassfigurine |
| make_glowlantern | glassworks | glowlantern | blow_glassfigurine |
| mg_make_glowlantern | magma_glass | glowlantern | mg_blow_glassfigurine |
| make_glass_lantern | glassworks | glasslantern | blow_glassfigurine |
| mg_make_glass_lantern | magma_glass | glasslantern | mg_blow_glassfigurine |
| make_handlamp | chandler | handlamp | bill removed |
| seal_firejar | chandler | firejar | bill removed |
| engrave_bar | forge | gravenbar | bill removed |
| wrap_seedbundle | stove | seedbundle | bill removed |
| felt_saddlecloth | dyer | saddlecloth | full_felt |

## 3. Kept although no recipe or building consumes them

| Kinds | Why they stay |
|---|---|
| reedpipes, handdrum, boneflute, fiddle, lapharp, brasshorn, lute, handbells, zither, ocarina, wardrum, glasschimes | Instruments: festival quality counts them, tavern performers play them (people/perform.js), guests carry a lute, the war drum is a faction's |
| spintop, ragdoll, toycart, puzzlebox, cairnboard, kite, toysoldiers | Children play with them (childhood.js TOYS) |
| book, scroll | Guests write and read them, nobles demand them, goals and the school use them |
| woodmug, firedmug, goblet | Tavern vessels; a fine goblet is a noble's like and a thought |
| painting, carvedpanel, mosaic, figurine, glassfigurine, bust, obelisk, statues, jewellery | Art: room value and wealth, art traders prize them, nobles demand them, strange moods make them |
| finepottery, bonecraft, vials | Trader prizes (the pedlar), noble likes, and inputs (vials) |
| bluedye, reddye, yellowdye, browndye | Used by category (any dye) in dyeing recipes |
| glazegreen, glazeblue, glazered, glazewhite, whiteblock, carvedblock | Coloured building blocks: build walls and floors by material category |
| catch_* (12 fish) | Fishing catch, cleaned into fish (fish.js) |
| bolt, siegebolt, blastcharge, fertiliser, spyglass | Read by code: ballista and bolt battery ammunition, blasting, soil care, research |
| burialurn | Named grave goods in the peoples' ethics (realm/ethics.js) |
| calmingtea, keystone | Kept for now: the Herbalist's set and Vault kiln add-ons (js/data/addons.js) add their recipes, but neither add-on's rule (calming tea ends a minor break; the brick vault) is implemented. Implement the rules or retire them with the add-ons (addons.js owner) |

## 4. Items that cannot be made in the hold

All of these can still be had, so none were removed:

| Kind | How it is had |
|---|---|
| apple | Traders only (six sell raw food); used in tarts, dried fruit, cider and apple wine |
| silk | Traders only (fibre); woven into spidersilk cloth |
| embersalts | Traders only (one sells deep ore); embersteel and the emberward coat |
| stone, clay, sand, gem, ore, wood | Mining, digging and felling |
| carcass, corpse | Death and hunting |
| provisions | Founding stores only (value 0, never traded) |

## 5. Near-duplicates left for a later pass

These confuse a little but each is used, so they stay:

- Candle recipes at two benches: make_candles and make_candles_wax (apothecary), dip_candles and pour_wax_candles (chandler).
- Soap recipes: make_soap (apothecary), boil_soap and boil_soapwort (soapworks).
- Books at three benches: copy_book, copy_book_paper (scriptorium), print_book (press).
- 16 meals and 13 preserved foods; their nutrition and joy differ, so each is a real choice.

## 6. For the ship step

- Flip `RETIRE_ITEMS` to true and re-baseline: caravan stock rolls draw from fewer goods, so legacy hashes move.
  With the flag on (tried on a copy of the tree): validate-data clean (2345 defs), items097, art-keys, economy, coin,
  data-2 and workshops2 pass, and the Guide flow (ui-phone --flows=guide) is clean at 390 x 664 and 844 x 335.
- Update the tests that name retired rows, which fail with the flag on: tools/tests/chains.test.mjs (apiary, chandler
  and soapworks chains, roll_tapers bills), tools/tests/renown.test.mjs (make_glass_lantern, make_storage_urn) and
  tools/tests/wares.test.mjs test 7 (a carve_dice bill).
- The retired rows' `item.<id>` art keys already drop with the flag (js/engine/art/items2.js WARE_ITEM_KEYS). After the
  flip the rows themselves and their drawings can be deleted from items.js, recipes.js and items2.js
  (RETIRED_ITEMS, RETIRED_RECIPES and migrate-items.js RETIRED_VALUES stay: the migration needs them).
