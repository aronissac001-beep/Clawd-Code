// Build flags (owner A; EMBERCROWN-FORTRESS.md 8.1). Module constants, never sim state: nothing here is
// saved or hashed, and a colony records what it is (its `d`) in its own save.
//
// FORTRESS: the z-level fortress (Stage Z1). On since the switch (step E13, EMBERCROWN-FORTRESS.md 8.3): every
// new colony is a 128 x 128 x 20 hold from mapgen3, saves are EC3 (state v4), and an EC2 colony (one plane)
// migrates on load (5.3, 5.4; js/main.js upgradeWorld). D = 1 worlds remain only in tools and tests (the bots,
// the Stage 2 determinism scenes), which found them through setup.js foundColony({ d: 1 }) directly.

export const FORTRESS = true;

/** True when the page's query string (the caller passes `location.search`) asks for `fortress=1`, or the flag is on. Never read by the sim. */
export function fortressRequested(search = '') {
  if (FORTRESS) return true;
  try { return new URLSearchParams(search || '').get('fortress') === '1'; } catch { return false; }
}

// SHELL2: the new shell (EMBERCROWN-WORLD.md 8.1, Stage W1): the 5-slot bar, the People, Hold and World sheets.
// UI only, never read by the sim. On since W1.10 (the w1 gate); before it the debug URL ?shell=2 turned it on (js/ui/peopleui.js SHELL2_ON).
export const SHELL2 = true;

// REALM: the world map and embark (EMBERCROWN-WORLD.md G1, G8, 3, Stage W2). Entry points only: on the title, New hold
// opens the World step and Worlds lists the saved worlds (js/ui/front.js realmOn); a new hold is founded in a region
// (setup.js foundColony({ realm, rx, ry })). Never read by the sim: a hold that carries s.realm is read from its save,
// whatever this says (G31). On since W2.9 (the w2 gate); before it the debug URL ?realm=1 turned it on.
export const REALM = true;

// HISTORY: the years of world history (EMBERCROWN-WORLD.md 2.3, Stage W3): js/game/realm/gen.js createRealm runs
// js/game/realm/history.js after the land. Off until W3's last step; tools pass createRealm(p, { history: true }).
export const HISTORY = true;

// PEOPLES2: the ten peoples (EMBERCROWN-WORLD.md G11, G12, 4, Stage W4): the gated rows of js/data (js/data/schema.js
// gateOpen: the six new peoples, their backstories, names, thoughts and starts, the new civs' raiders, caravans and
// visitors), the new values of the four old peoples, their needs and drawbacks, swimming and drowning, the band sheet
// and civ ethics. Entry points only: a hold that carries the data reads its save, whatever this says (G31). On since
// W4.8 (the w4 gate, which re-baselined the legacy hashes to tools/out/baseline-w4.json); before it ?peoples=1.
export const PEOPLES2 = true;

// PEOPLES3: five more peoples (Quillet, Ostrel, Rillkin, Lithen, Corvane; track PEOPLES of the v0.7 content pass). Opens the
// gated rows of js/data (gate: 'PEOPLES3': their ancestries, backstories, names, city names and caravans). The anonymous
// ancestry roll of js/game/people/colonists.js never draws a PEOPLES3 row (rollPeoples), so a hold that names none of them
// plays and hashes as before; they come by name: the band sheet (Quillet, Ostrel and Rillkin can found a hold), their civs'
// figures, visitors and joiners, and the civs a gv 3 world's history founds (js/data/realm/civkinds.js ROSTER3). Debug: ?peoples3=1.
export const PEOPLES3 = true;

// CLIMATE2: weather fronts and climate effects (EMBERCROWN-WORLD.md 6.2, Stage W5): js/game/world/weather.js record v2
// (fronts, forecast, storms, blizzards, fog, heat waves, ash fall, lightning, surges, wind-driven fire, snow speed).
// On since W5.9 (the w5 gate, which re-baselined the legacy hashes to tools/out/baseline-w5.json); before it the debug
// URL ?climate=1 (js/main.js boot -> weather.js setClimate2). A hold whose weather record is v2 keeps it, whatever this says.
export const CLIMATE2 = true;

// AIR: the air sim (EMBERCROWN-WORLD.md 6.3, Stage W5): js/game/world/air.js (smoke, foul air, firedamp). On since
// W5.9 (the w5 gate). Since v0.10.2 air.js is the read of the one gas model (FLOW3 below).
export const AIR = true;

// ARRIVALS: the world decides (EMBERCROWN-CITY.md H1-H8, H31, Stage C1). On since C1.9 (the c1 gate, which re-baselined the
// legacy hashes to tools/out/baseline-c1.json); before it the debug URL ?arrivals=1. Entry points only: core/state.js
// runSubMigrations (the loader) moves an old hold to st.v 2 (the seasonal arrivals planner instead of the storyteller,
// reports, the ladder; no Hollow hordes and no omens) and realm.tv 2 (the quiet season tick); the Threats views, On the
// roads and the Create world fields (Settlement, World activity: gv 2 worlds) open (js/ui/threatsheet.js arrivalsUi).
// A hold whose st.v or realm.tv is 2 keeps it, whatever this says (G31).
export const ARRIVALS = true;

// SCALE2: bigger holds (EMBERCROWN-CITY.md H10, H11, 3, Stage C2). On since C2.10 (the c2 gate, which re-baselined the legacy
// hashes to tools/out/baseline-c2.json); before it the debug URL ?scale=1. Entry points only: the Hold size row on the region
// card (js/ui/regioncard.js: Large 160 and Huge 192, chunked founding behind a progress card); core/state.js runSubMigrations
// (the loader) moves an old hold to s.rules 2 and js/main.js founds a new one on it (the CAPS2 caps 150 / 200, the idle
// backoff, amortised needs, mood and joy, the wealth stride, the daily stagger). A hold whose s.rules is 2 keeps it,
// whatever this says (G31).
export const SCALE2 = true;

// TAVERN: the tavern (docs/TAVERN.md 4.2, Stage T). Opens the gated rows of js/data (gate: 'TAVERN'). On since T.6 (the t gate,
// which re-baselined the legacy hashes to tools/out/baseline-t.json); before it ?tavern=1. Entry points: core/state.js
// runSubMigrations (the loader) converts an old hold's tavern halls into locations (colony/migrate-tav.js, once, while
// s.colony.tav is absent); a hold with no tavern hall gets no record. A hold that keeps s.colony.tav keeps it, whatever this says.
export const TAVERN = true;

// CITYTYPE: the city types and their signature structures (EMBERCROWN-CITY.md 6.2, Stage C5). Opens the gated rows of js/data
// (gate: 'CITYTYPE'). On since C5.6 (the c5 gate, which re-baselined the legacy hashes to tools/out/baseline-c5.json); before
// it ?citytype=1. Entry points: the Character tab (js/ui/characterui.js charUi), the loader's 'city' sub-record migration
// (core/state.js runSubMigrations: city/citytype.js ensureCity) and a new hold's record (js/main.js newColony). The sim reads
// s.colony.city, never this flag: a hold that keeps the record keeps it (G31). POWER and GEARWORK (later-era signatures) are
// added in C8.8 and C9.7.
export const CITYTYPE = true;

// PACTS: pacts, war goals and expeditions (EMBERCROWN-CITY.md 7, Stage C6). Opens the gated rows of js/data (gate: 'PACTS':
// the Envoy's seat and, through it, the Embassy room). On since C6.8 (the c6 gate, which re-baselined the legacy hashes to
// tools/out/baseline-c6.json); before it ?pacts=1. Entry points: the Pacts tab of the World sheet (js/ui/pactsui.js pactsUi),
// a live hold's pact record (colony/pacts.js pactsHour makes s.colony.trade.dip.pacts in a hold where diplomacy is live) and
// its NPC vassal rows (realm/tick.js ensureVas: s.realm.vas on a tv 2 hold). The sim reads those records, never this flag,
// once they exist: a hold that keeps them keeps them (G31).
export const PACTS = true;

// POLITY: the circles, laws and unrest of the hold (EMBERCROWN-CITY.md 5, Stage C3, H31). On since C3.8 (the c3 gate, which
// re-baselined the legacy hashes to tools/out/baseline-c3.json). Opens the Council views (js/ui/councilui.js polUi) and the
// 'polity' sub-record migration (core/state.js runSubMigrations: city/circles.js ensurePolity on load) and a new hold's record
// (js/main.js newColony). The sim reads s.colony.polity, never this flag: a hold that keeps the record keeps it (G31).
export const POLITY = true;

// ERAS2: the Crown era (EMBERCROWN-CITY.md 8.1-8.3, 8.6, Stage C4, H31). On since C4.7 (the c4 gate; no re-baseline: the legacy
// row pins it off, and the c4 row continues the save fixtures with it on). Opens the Crown era on the Research tab
// (js/ui/researchui.js), the Reach overlay (js/ui/overlays.js) and the loader's 'treasury', 'lawcodes' and 'reach' sub-record
// migrations (core/state.js runSubMigrations: colony/trade.js ensureTreasury, city/laws.js ensureCodes, people/mood.js
// ensureReach). The sim reads s.colony.treasury, the book's v and s.colony.reach, never this flag: a hold that keeps a record keeps it (G31).
export const ERAS2 = true;

// DISTRICTS: linked districts and strongholds (EMBERCROWN-CITY.md 4, Stage C7, H12-H14, H31). Opens the gated rows of js/data
// (gate: 'DISTRICTS': the depot, structures/storage.js) and the Districts tab of the World sheet (js/ui/districtui.js
// districtsUi: found a district or a stronghold, Go there, flows and roads). On since C7.9 (the c7 gate; no re-baseline: a hold
// with no city record ticks exactly as before, so the legacy hashes keep tools/out/baseline-c6.json). The sim reads the city
// record (s.cityId, s.colony.cityOut, the IndexedDB 'city' store), never this flag: a district keeps its city whatever this says (G31).
export const DISTRICTS = true;

// POWER: the Works era and the power drive (EMBERCROWN-CITY.md 8.2, 8.4, Stage C8, H27, H31). Opens the gated rows of js/data
// (gate: 'POWER': the Works era and its techs, the drive parts, the Works structures and recipes). On since C8.8 (the c8 gate,
// which re-baselined the legacy hashes to tools/out/baseline-c8.json); before it the era stayed dark (research.js eraOpen).
// The sim reads what is saved (the techs bitset, the finished parts in s.bld; world/power.js rebuilds the networks from
// them), never this flag: a hold that has built a drive keeps it, whatever this says (G31). Old saves hold no drive parts,
// so every bench keeps the old water wheel rule until the Works era opens (Crownhold tier or Town scale).
export const POWER = true;

// GEARWORK: the Gearwork era and automation (EMBERCROWN-CITY.md 8.2, 8.3, 8.5, Stage C9, H26, H31). Opens the gated rows of
// js/data (gate: 'GEARWORK': the Gearwork era and its techs, ember-iron, gears and siege bolts, linkages, repeaters, counters,
// water clocks, hoists, cart winches, boilers, screw pumps, siege engines and field works, the Star Bastion). On since C9.7
// (the c9 gate, which re-baselined the legacy hashes to tools/out/baseline-c9.json); before it the era stayed dark
// (research.js eraOpen). The sim reads what is saved (the techs bitset, the finished parts and links in s.bld), never this
// flag: a hold that has built a machine keeps it, whatever this says (G31). Old saves hold no Gearwork parts, so nothing
// changes for them until the era opens (City scale).
export const GEARWORK = true;

// WARES: the wares expansion (the ITEMS track): about 150 item rows (weapons and armour in every metal, tools, decor,
// jewellery and crafts, dishes, preserves, drinks and spirits, medicine, instruments, toys and games, books, a trade good per
// people, coloured blocks), their recipes, three workshops (bone carver, still, toymaker) and six placed decor pieces. Opens
// the gated rows of js/data (gate: 'WARES'). It changes existing holds' behaviour in one place: caravans roll their stock from
// all('item'), and many new kinds sit in leaves they sell (weapons, armour, tools, food, drink, medicine, art), so the legacy
// hashes move while it is on (a re-baseline: `node tools/gate.mjs --legacy --write-baseline` at the owner's gate). Off, every
// hold plays exactly as before. Saves only name item kinds by id, so a hold holding wares loads with the flag off (its stacks
// stay; the registry still indexes gated rows) and nothing is migrated.
export const WARES = true;

// MIST: water mist (track WATER of the v0.7 content pass): js/game/world/mist.js. Falling water and running fountains make a
// mist field (s.colony.world.mist) that cools colonists ("Felt the cool mist") and slows and puts out fires in its area.
// It changes existing holds' behaviour only where water is falling through a hole (a breached shaft, a cliff edge): such a
// hold gains the record, a mood thought and doused flames, so its legacy hash moves; a hold with no falling water and no
// fountain never forms the record and hashes as before. Off, the record never forms (a saved one is kept and ignored).
export const MIST = true;

// ---- v0.8 MED (medicine) ----
// MEDICINE2: fractures and bone-setting, surgery, diagnosis, illnesses that spread by several paths (room, touch, water,
// food) with incubation, the hospital and quarantine (docs/FEATURES-v08.md F2; js/game/people/disease.js, health.js,
// work/givers/care.js). Off until the W1-SHIP step: no fracture roll, no new path, no new illness, so every hold plays and
// hashes as before. Tests and the debug URL ?medicine2=1 (js/ui/hospitalui.js) turn it on with disease.js setMedicine2.
// On since v0.8.0 (W1-SHIP re-baselined the legacy hashes to tools/out/baseline-v08.json).
export const MEDICINE2 = true;

// ---- v0.8 GEM (gems and magma) ----
// GEMS2: rich veins (docs/FEATURES-v08.md F3; js/game/world/richveins.js, work/givers/mine.js). Mining an ore or gem voxel
// may open a rich pocket of 3-6 voxels of its deposit (by hash, no stream draw) that yields x3, with a letter; gem, silver,
// gold, lumenite and clay veins (no worldgen deposit row) yield their goods. Off until the W1-SHIP step: mining yields and
// hashes as before. Gem setting and the magma workshops need no flag (nothing changes until a player orders or builds
// them). Tests turn it on with richveins.js setGems2(true).
// On since v0.8.0 (W1-SHIP re-baselined the legacy hashes to tools/out/baseline-v08.json).
export const GEMS2 = true;

// ---- v0.8 TRD (trade depot and haggling) ----
// TRADE2: caravans walk from the map edge to a finished trade depot (the 'tradepost' row) and unload there; haulers bring
// goods marked "Bring to depot"; prized goods sell dearer and refused ones not at all; haggling (docs/FEATURES-v08.md F4;
// js/game/colony/haggle.js, js/game/work/tradedepot.js, colony/trade.js). Off until the W2-SHIP step: no visit gains the
// new fields and every price and goodwill step is as before, so every hold plays and hashes as before. Tests and the debug
// URL ?trade2=1 (js/ui/tradeui.js) turn it on with haggle.js setTrade2.
// On since v0.8.1 (W2-SHIP re-baselined the legacy hashes to tools/out/baseline-v081.json).
export const TRADE2 = true;

// ---- v0.8 FARM (animals and farming) ----
// FARM2: crop seasons and biomes, the new crops, field fertility and fertiliser, irrigation within 3 tiles of water,
// pets, pack mules, plough oxen, guard dogs, Breed / No breeding and a cap per pen (docs/FEATURES-v08.md F5;
// js/game/world/plants.js, work/givers/grow.js, animals/roles.js, breeding.js, pens.js). Off until the W2-SHIP step:
// nothing is sown, harvested, carried or born differently and no record is made, so every hold plays and hashes as
// before. Tests and the debug URL ?farm2=1 (js/ui/animalsui.js) turn it on with world/plants.js setFarm2.
// On since v0.8.1 (W2-SHIP re-baselined the legacy hashes to tools/out/baseline-v081.json).
export const FARM2 = true;

// ---- v0.8 MIL (military depth) ----
// MIL2: barracks training (x1.5 XP in a Fine barracks, ranged drill at an archery target, soldiers sleep in their
// barracks), squad kit (ammo kept topped up, melee or ranged mode; a ranged squad keeps 4 tiles from foes), defence plans
// with stations and a one-tap alert (optionally raised when a foe is sighted), crewed engines, sighted sappers in the plan
// sheet, and war animals from the kennel (docs/FEATURES-v08.md F6; js/game/defence/plans.js, animals/war.js,
// people/draft.js). Off until the W3-SHIP step: no record is made and nothing is drafted, crewed or fired differently, so
// every hold plays and hashes as before. Tests and the debug URL ?mil2=1 (js/ui/military.js) turn it on with
// defence/plans.js setMil2.
// On since v0.8.2 (W3-SHIP re-baselined the legacy hashes to tools/out/baseline-v082.json).
export const MIL2 = true;

// ---- v0.8 NOB (nobles' demands and strange moods) ----
// NOBLES2: nobles of Thane rank or above raise demands (a room or a named item, with a reason and a 10-20 day deadline,
// none in the hold's first year); strange moods claim a workshop, gather their materials themselves, make a Legendary
// described artifact that enters the realm record (s.realm.arts) and the Annals; the moods are Inspired, Grieving maker
// and Grim mood, with no Hollow words (docs/FEATURES-v08.md F7; js/game/colony/offices.js, people/seizures.js). Off until
// the W3-SHIP step: no demand opens and every mood runs as before, so every hold plays and hashes as before. Tests and the
// debug URL ?nobles2=1 (js/ui/moodui.js) turn it on with people/seizures.js setNobles2.
// On since v0.8.2 (W3-SHIP re-baselined the legacy hashes to tools/out/baseline-v082.json).
export const NOBLES2 = true;

// ---- v0.8 CAV (exploring the caverns) ----
// CAVERNS2: the Reach awakens (gloom hounds and grey bats at its dens), puffballs in the Hollows and mirebloom on the
// Mere's shores, dangers and creatures known only once sighted, and lost ruins (old holds: their vaults and sealed
// barrows; new holds: 1-3 ruin rows per cavern band from mapgen3's dormant step) found on sight, with a letter, a
// Chronicle line and loot (docs/FEATURES-v08.md F8; js/game/world/ruins.js, animals/caverns.js). Off until the W4-SHIP
// step: no den, seeding, record or dormant row is made, so every hold plays, generates and hashes as before. Tests and
// the debug URL ?caverns2=1 (js/ui/cavernui.js) turn it on with world/ruins.js setCaverns2.
// On since v0.8.3 (W4-SHIP re-baselined the legacy hashes to tools/out/baseline-v083.json).
export const CAVERNS2 = true;

// ---- v0.8 WRK (the sim in a worker) ----
// WORKER: the sim runs in a module worker (js/game/core/simworker.js) and the main thread renders and handles input from
// a read-only mirror of its state (core/mirror.js; docs/FEATURES-v08.md F10). No sim change: the same ticks, commands and
// hashes as the main thread (tools/worker-check.mjs). ?worker=1 / ?worker=0 force a mode; with ?debug=1 the default
// is the main thread. Where module workers are missing, the worker fails or is not ready in 3 s, the hold plays on
// the main thread ("Running on the main thread"; Settings > Storage shows the mode). Never read by the sim.
// On since v0.8.4 (WRK: tools/worker-check.mjs and the worker determinism scene pass; no hash moves).
export const WORKER = true;

// ---- v0.8 BRG (bridges over water) ----
// BRIDGES2: drag a straight bridge of wood, stone or metal across water (river, lake, the Mere, a cavern pool, any depth)
// from a walkable bank to a walkable bank; a deck over shallow water stands on a pier and the run over deep water between
// supports is at most 8 / 14 / 20 tiles. Builders lay it from the banks outward standing on finished deck; finished decks
// are walked by everyone (carts ride them), water runs on underneath; taking it down returns half (js/data/bridges2.js,
// js/game/work/bridges.js, js/game/tools/bridgetool.js). Off until the ship step: the bridge tool is never offered, the
// bridge commands refuse and no record is made, so every hold plays and hashes as before. Tests and the debug URL
// ?bridges2=1 (js/game/tools/bridgetool.js) turn it on with work/bridges.js setBridges2.
// On since v0.8.6 (W6-SHIP): the legacy hashes re-baselined to baseline-v086.
export const BRIDGES2 = true;

// ---- v0.8 LIT (wall-mounted lights; no light needs fuel) ----
// LIGHTS2: every light source shines with no fuel and makes no refuel job (torches, sconces, lanterns, candle racks,
// shrines' candles, beacons, lens lanterns); a building that is also a heat source (campfire, brazier, hearth fires, the
// Great fire, the forge, the warm shrine) shines without fuel but still burns fuel for its heat, so it is still refuelled.
// A b.fuel already stored on a light is ignored, never cleared. Wall-mounted lights (js/data/lights2.js: wall torch, wall
// sconce, wall lantern, crystal sconce) hang on a wall face, take no floor tile, light the open side and drop their
// materials when their wall goes (js/game/tools/wallmount.js, js/game/colony/verbs/lightnet.js). Off until the ship step:
// fuel and light run as before and the wall lights are not in the build menu, so every hold plays and hashes as before.
// Tests and the debug URL ?lights2=1 (js/game/tools/wallmount.js) turn it on with world/fuel.js setLights2.
// On since v0.8.6 (W6-SHIP): the legacy hashes re-baselined to baseline-v086.
export const LIGHTS2 = true;

// ---- v0.8 SOC (talk and thoughts) ----
// TALK2: colonists near each other at rest, at joy, eating, drinking or working side by side start short talks picked by
// hash from their personalities, skills, relation, needs, creed and recent events (chat, joke, story, shop talk, comfort,
// argue, insult, flirt, reconcile, teach, gossip); each moves the pair's opinion and leaves thoughts that name who and
// what about; the colonist sheet shows Thoughts and Relations tabs and a Recent talk feed; pixel speech bubbles show over
// the talkers (js/game/people/talk.js, js/data/talk.js, js/ui/thoughtsui.js, js/engine/render/bubbles.js). Off until the
// ship step: the old hourly chat runs, no record is made and no thought carries a cause, so every hold plays and hashes
// as before. Tests and the debug URL ?talk2=1 (js/ui/thoughtsui.js) turn it on with people/talk.js setTalk2.
// On since v0.8.6 (W6-SHIP): the legacy hashes re-baselined to baseline-v086.
export const TALK2 = true;

// ---- v0.8 ENG (Engrave and Prospect: the two Orders cards) ----
// ENGRAVE2: Orders > Engrave marks rock walls and floors of the hold; a worker with Art smooths rough rock first (Masonry),
// then carves an engraving whose quality comes from skill and whose subject is drawn by hash from the hold's own story
// (the founding, deaths, artifacts, masterworks, raids, the vale's legends) or a pattern, with plain words for the peek
// card. Engravings add beauty and value to rooms and give passers-by 'Admired a fine engraving'. Orders > Prospect marks
// rock; a miner surveys it from an adjacent tile and reads ores, gems, rich pockets and water or ember within a small
// radius through the rock, then sends a short letter (js/game/work/engrave.js, js/game/work/prospect.js,
// js/data/engrave.js). Off until the ship step: the two cards stay locked, the commands refuse and no record is made, so
// every hold plays and hashes as before. Tests and the debug URL ?engrave2=1 turn it on with work/engrave.js setEngrave2.
// On since v0.9.0 (W7-SHIP): the legacy hashes re-baselined to baseline-v090.
export const ENGRAVE2 = true;

// ---- v0.8 ZON (allowed areas and the full stockpile filter) ----
// AREAS2: allowed areas (Home, Safe, Inside and up to 5 custom areas, painted on any level; each colonist, tame animal
// and pen group gets an area or Anywhere; colonists take jobs, haul and idle only inside it, needs and orders ignore it;
// "Everyone inside" gives all the Safe area and back; js/game/world/areas.js, hooks in work/think.js and animals/wild.js)
// and the full stockpile filter (item kinds, materials, fresh or going off, presets Food / Stone / Wood / Weapons /
// Everything, Copy and Paste; js/ui/zonesui.js, work/stockpiles.js). Off until the ship step: area2 refuses, no record
// is made, every hook answers "allowed" and the filter keeps its old keys, so every hold plays and hashes as before.
// Tests and the debug URL ?areas2=1 (js/ui/zonesui.js) turn it on with world/areas.js setAreas2.
// On since v0.9.0 (W7-SHIP): the legacy hashes re-baselined to baseline-v090.
export const AREAS2 = true;

// ---- v0.8 FSH (fishing and the early-food advisor) ----
// FISH2: Zones > Fishing spot paints water (river, lake, pond, shore, the Mere, a cavern pool; a frozen tile is fished
// through the ice); a Cook stands at the edge (bank, shallows or bridge deck) and tries for a catch every half hour of
// work: the fish by water, biome and season (js/data/fish.js SPECIES), the chance by Cooking skill, and each water body
// keeps a fish stock that a catch lowers and a day slowly refills (living blindfish and mere eels count), so a small pond
// fished hard runs empty. The raw catch is cleaned into fish at a new Fishery (which also dries fish on racks). The
// early-food advisor sends one letter when the stores hold 10 days of food or less, saying plainly what to do with
// buttons to each tool (js/game/work/fishing.js, js/game/colony/advisor.js, js/ui/fishui.js, js/engine/art/fish.js).
// Off until the ship step: the fish2 command refuses, the giver has no target, the advisor stays quiet and no record is
// made, so every hold plays and hashes as before. Tests and the debug URL ?fish2=1 turn it on with work/fishing.js setFish2.
// The ship step also drops stage '4' from the Fishery row and its recipes (js/data/fish.js).
// On since v0.9.0 (W7-SHIP): the legacy hashes re-baselined to baseline-v090.
export const FISH2 = true;

// ---- v0.9 KID (children's lives) ----
// CHILD2: children play (with other children, with a toymaker's toys, exploring near home, copying adults at work) and go
// to lessons at a Lesson bench (or the School or a study desk) where an elder or a scholar teaches; teens do light work
// and may be apprenticed to a master, who passes the craft on faster side by side; coming of age leaves a trait, a skill
// head start and a "Grew up..." line (js/game/people/childhood.js, hooks in people/family.js, js/data/childhood.js,
// js/engine/art/children.js: smaller child and teen sprites). Off until the ship step: no play or lesson job, no record,
// teens keep their old work and coming of age writes the old line, so every hold plays and hashes as before. Tests and
// the debug URL ?child2=1 turn it on with people/childhood.js setChild2. The ship step sets the Lesson bench to stage '2'.
export const CHILD2 = true;

// ---- v0.9 SEA (seasons you can see and feel) ----
// SEASONS2: the four seasons show and are felt: a snowpack builds on open ground through Deepcold (drawn as a dusting
// then full cover, slows walking outdoors, outdoor crops rest) and melts in Thaw into mud and, once a year, a mild river
// flood with a letter; Highsun heat leaves 'Parched in the heat' on those out under the sky and fire spreads a little
// faster; Ashfall drops leaf litter under the trees and holds the Leaf-Fall Fair when the stores are good; the world
// map shows the season, the snow line and storms (js/game/world/seasons2.js, js/data/seasons2.js, hooks in
// world/weather.js, colony/festivals.js, engine/render/terrain.js, ui/worldmap.js). Off until the ship step: no record
// is made and every hook answers as before, so every hold plays and hashes as before. Tests and the debug URL
// ?seasons2=1 turn it on with world/weather.js setSeasons2.
export const SEASONS2 = true;

// ---- v0.9 VIS (visitors with stories) ----
// GUESTS2: guests who come down the roads to an open tavern (threat/arrivals.js planGuests: known, friendly sites only;
// scholars need a library, pilgrims a shrine) ask in a short letter to stay the season; staying, bards, poets and dancers
// perform in the tavern (people/perform.js: thoughts by skill and instrument), scholars write a book for the library that
// gives research, adventurers ask after the country's beasts and may go after a known one, pilgrims pray at the shrine,
// merchants' kin speak for their kin's trade; each has a home and a short life story from the world's history; at the
// season's end they may ask to join the hold or go home, with a Chronicle line; rarely one makes trouble (theft is caught
// by a warden while the laws are on). Hold > Halls shows a Guests list (js/game/colony/guests.js, js/data/guests.js,
// js/ui/guestsui.js, js/engine/art/guests.js). Off until the ship step: no hook runs and no record is made, so every hold
// plays and hashes as before. Tests and the debug URL ?guests2=1 turn it on with colony/guests.js setGuests2.
export const GUESTS2 = true;

// ---- v0.9 CMB (better combat) ----
// COMBAT2: visible wounds (bleeding, limping and bandaged marks on colonists and foes; the health tab lists wounds by body
// part in plain words), armour wear (blocked blows wear the covering pieces and shields, which protect less as they wear
// and break at wear 100; worn gear is flagged for repair: js/game/threat/wear.js wearOf), morale for both sides (wounds,
// fallen allies, numbers, leaders, a fortress in sight, brave/steady/craven; broken foes rout off the map, civilians flee
// to safety and drafted soldiers hold unless their morale breaks: js/game/threat/morale.js), the squad Retreat order to
// the Safe area or the hold centre (people/draft.js), and a battle report after each fight: a letter, a Chronicle line and
// the Battles list under People > Squads (js/game/threat/battlelog.js, js/ui/battleui.js). Off until the ship step: no
// hook runs and no record is made, so every hold plays and hashes as before. Tests and the debug URL ?combat2=1 turn it on
// with threat/morale.js setCombat2.
export const COMBAT2 = true;

// ---- v0.9 WSH (deeper workshops) ----
// WORKSHOP2: furniture keeps and shows its crafted quality and maker; rooms list their furniture by quality and weigh it
// more in their beauty and wealth; Fine and better furniture draws with small trims; a Masterwork piece of furniture gets a
// name, a short description (maker, material, a decoration from the hold's history) and a Chronicle line; clothes,
// armour, weapons, tools and furniture wear with use (0-100: the item's hp, CMB's shared js/game/threat/wear.js helper),
// work worse when badly worn and break at 100; a Repair job at the matching workshop (smith, tailor, craft) restores them
// with a little material, with a 'Repair worn gear' toggle and a repair bill per workshop; each workshop card shows its
// worker, current job, quality odds from the worker's skill and recent products (js/game/work/repair.js,
// js/game/work/masterworks.js, js/game/work/wear.js, js/data/workshops2.js, js/ui/workshop2ui.js,
// js/engine/art/furniture2.js). Off until the ship step: no hook runs and no record is made, so every hold plays and
// hashes as before. Tests and the debug URL ?workshop2=1 turn it on with work/repair.js setWorkshop2.
export const WORKSHOP2 = true;

// ---- v0.9 GOL (hold-wide goals) ----
// GOALS2: optional hold-wide milestones the player can browse and pin in Hold > Goals (about thirty across three tiers:
// a great hall, a hundred souls, a gem vault, deep delvers, master craftsfolk, well fed, three generations...). Progress
// is read from the records the hold already keeps, one goal each in-game hour in turn (js/game/colony/goals.js,
// js/data/goals.js, js/ui/goalsui.js, js/engine/art/goals.js); reaching one writes a Chronicle line, gives the whole hold
// a good thought and renown, and the list keeps the day; the first pinned goal shows a progress chip in the top bar. No
// goal is required and none ends the game. Off until the ship step: no system runs, the gol2 command refuses and no
// record is made, so every hold plays and hashes as before. Tests and the debug URL ?goals2=1 turn it on with
// colony/goals.js setGoals2.
export const GOALS2 = true;

// ---- v0.9 ECO (trade and economy) ----
// ECON2: prices that move (each market keeps a price index per goods category that rises with what it lacks, its wars
// and the season and falls when the hold floods it with one good, drifting back each dawn; the trade sheet shows the
// trend, "They want ..." and "They have plenty of ..."), export goods (kinds marked for export are hauled to the trade
// depot when a caravan comes), coin as items (caravans and the mint pay in coin stacks for a Treasury chest), auto-sell
// of crafted goods up to a limit a visit, and the Treasury section on Hold > Stock (income and spending by season, net
// worth). js/game/colony/economy.js, js/data/economy.js, js/ui/treasuryui.js. Off until the ship step: no hook runs and
// no record is made, so every hold plays and hashes as before. Tests and the debug URL ?econ2=1 turn it on with
// colony/economy.js setEcon2.
export const ECON2 = true;

// ---- v0.9 FLU (liquid physics polish) ----
// FLUIDS2: water levels settle flat with no flicker at equal depths, run over lips into holes, down stairs and ramps, and
// rise in U-shapes under pressure from a source or a fall (never above the source level - 1); magma spreads slowly and
// turns to obsidian where water meets it (a steam puff); shallow outdoor puddles dry in Highsun and rain tops them up; a
// Drain order marks a flooded area for the bucket line; pumps report their flow an hour and whether they are powered; the
// flood list names where the water is coming from; water draws its depth in seven bands with flow marks, magma glows
// (world/fluids.js, world/fluids2.js, world/pumps.js, js/data/fluids2.js, render/fluids.js). Off until the ship step: the
// legacy step runs, no record is made and the flu2 command refuses, so every hold plays and hashes as before. Tests and
// the debug URL ?fluids2=1 turn it on with world/fluids.js setFluids2.
export const FLUIDS2 = true;

// ---- v0.9 HEAT (heat and temperature you can manage) ----
// HEAT2: a clear room temperature model (each enclosed room: its ground or outdoor base, plus the heat of its fires and
// vents spread over its floor, minus what leaks out through doors, windows, open sky and thin built walls; rock and
// panelled walls hold heat, rugs and tapestries cut the leak; a door to the outside lets the outdoor air in as a draft),
// heat tools (the heat vent passes a forge's heat through a wall, the padded door, the draft curtain for an open
// doorway, the panelled wall; an ice house keeps any dug room cool), a fire mode per fire (Keep lit / Only when cold /
// Off: the heat2Mode command), colonists who look for the nearest warm room and dress warmly when cold, and the read
// API for the UI: tempAt, roomTempInfo, coldPeople (js/game/world/temperature.js, fuel.js, js/game/people/needjobs.js,
// js/data/heat2.js, js/ui/heat2text.js). Off until the ship step: the legacy model runs, no record is made and the
// heat2Mode command refuses, so every hold plays and hashes as before. Tests turn it on with world/fuel.js setHeat2.
export const HEAT2 = true;

// ---- v0.9 ATM (atmospherics) ----
// ATMOS2: room air you can read and fix: the thoughts of bad air, slower work in it, and the read API for the UI (roomAirInfo,
// weatherNow); in the renderer steam where water meets magma, drifting wind motes and Thaw morning fog banks; in the ambience
// muffled rain and thunder under a ceiling near an opening (js/game/world/atmos2.js, js/data/atmos2.js,
// js/engine/render/atmos2fx.js, js/ui/atmos2text.js). Its own room model was replaced by FLOW3 (below) in v0.10.2.
export const ATMOS2 = true;

// ---- v0.9.7 ITM (remove useless items) ----
// RETIRE_ITEMS: the item clean-up (docs/ITEMS-AUDIT.md): 34 item kinds that nothing used (unconsumed parts, near-duplicate
// books, beads and trinkets, the per-people trade goods no trader asks for) and the 42 recipes that made them leave the data
// (js/data/items.js RETIRED_ITEMS, js/data/recipes.js RETIRED_RECIPES). An old hold converts on load (core/migrate-items.js,
// sub-record migration 'items.retire'): each stack becomes its merge target (an almanac a book, tapers candles) or its value in
// coins, bills for a retired recipe become the merged recipe's bill or go. Off until the ship step: every row stays and no
// migration runs, so every hold plays and hashes as before. Tests build the trimmed registry with migrate-items.js retiredEntries.
export const RETIRE_ITEMS = true;

// ---- v0.9.7 UX (easier to understand and manipulate) ----
// UX2: one Overlays button with clear modes (Temperature with a C scale and the comfort line, Water with floods named,
// Air with smoke and damp, Light, Rooms by use or quality, Areas) each with a one-line legend and a tap for details;
// tap-and-hold any tile for the Inspect card (what is here, temperature and why, air and the fix, water, light, room,
// who is here, one suggested action); one-time hints the first time the hold meets cold, smoke, a flood or a stuck
// bill (Settings > Hints); long-press any icon button for its name (js/ui/inspect.js, js/ui/explain.js,
// js/ui/overlays.js). UI only: nothing here touches the sim or the save. Off until the ship step: the overlays, the
// long-press menu and the settings are as before. Tests and the debug URL ?ux2=1 turn it on with explain.js setUx2.
export const UX2 = true;

// ---- v0.9.9 TREE (the branching tree and learning by doing) ----
// KNOW2: there is no lore to spend any more. Technologies form a branching tree (js/data/research.js TREE: branch, pre,
// learn): one is open when the technologies it builds on are known, whatever the hold tier, and the hold learns it by
// understanding it (0-1000): by doing, from newcomers, from beaten foes and from documents scholars read
// (js/game/colony/knowledge.js, knowsources.js, js/ui/techtree.js). An old hold keeps what it knows, and its banked lore
// becomes a head start once. On since v0.10.0. The old rules (lore that buys technologies, era gates, half costs) are gone
// from the code, so this row records the change (tools/gate.mjs, stage v0100) and runs the 'know2'
// sub-record migration that converts an old hold on load.
export const KNOW2 = true;

// ---- v0.10.1 MEC (early machines, sensors, and wires the player can read) ----
// MECH2: simple wooden machines from the first days (the technology 'Simple machines': a wooden lever, a timber gate, a
// treadwheel with wooden shafts), sensors (water, heat, bad air, a foe near) that work gates, pumps, fans, lamps and bells
// (js/game/world/sensors.js), a read of what works what and why a part does nothing (mechGraph, mechWhy), automatic links that
// stay inside one space, and gates that wait for people. On since v0.10.1. The old rules (iron levers late, links to whatever
// stood nearest) are gone from the code, so this row records the change (tools/gate.mjs, stage v0101) and runs the
// 'mech2' sub-record migration: an old hold that knows Mechanisms, Axles, Treadwheels or Linkage knows Simple machines too.
export const MECH2 = true;

// ---- v0.10.2 FLOW3 (one air model, pipes, steam; docs/SYSTEMS-V10.md stage 3) ----
// FLOW3: one gas model (js/game/world/gas.js: every enclosed room, and 16 x 16 cells for open and cavern space, holds amounts
// of air, steam, smoke, foul air and firedamp that move by pressure through doors, stairs, shafts and vents) in place of the
// air cells (air.js) and the room lines (atmos2.js), whose reads answer from it; and pipe networks (js/game/world/pipes.js) of
// water, steam or air with pumps, tanks, valves, grilles, boilers, engines and radiators. Data: js/data/flow3.js. On since
// v0.10.2. The old air rules are gone from the code, so this row records the change (tools/gate.mjs, stage v0102), opens the
// rows gated 'FLOW3' (js/data/structures/utility.js) and runs the 'pipes' sub-record migration: an old hold that knows
// Waterworks knows Simple machines, which the hand pump belongs to now. An old hold's air becomes amounts on its first step.
export const FLOW3 = true;

// ---- v0.10.3 ALCH2 (the first age of alchemy; docs/SYSTEMS-V10.md stage 4) ----
// ALCH2: a mixture is a base and up to two ingredients (js/data/alchemy.js, js/game/colony/alchemy.js) and any mixture goes
// into any delivery: a potion to drink, a flask to throw, coated arrows and bolts, a vessel for a siege engine. Everything a
// mixture does in the world goes through js/game/threat/alchfight.js useMix. On since v0.10.3: this row records the change
// (tools/gate.mjs, stage v0103) and opens the rows gated 'ALCH2'. Whoever knows Alchemy knows Mixtures from the first hour
// (colony/alchemy.js alchHour), so an old hold's bench goes on working.
export const ALCH2 = true;

// ---- v0.11 MODERN (the first electric age; docs/SYSTEMS-V10.md "How the modern age works") ----
// MODERN: dynamos, copper wire, accumulators and motors (js/data/modern.js, js/game/world/current.js), heat, cold and clean air
// from machines (world/climate.js), the control desk (world/control.js), chemistry for machines (colony/chemistry.js) and the arc
// tower. Off until the ship step: no row gated 'MODERN' is listed, no hook does anything and no record is made, so every hold
// plays and hashes as before. Tests turn it on with setModern(true) (null goes back to the flag); a test that needs the rows in
// the lists too (technologies, building menus) imports tools/tests/modernurl.mjs before the game. Debug URL: ?modern=1&worker=0.
export const MODERN = false;
let modernForce = null;
/** Is the modern age on (the flag, or a test or the debug URL)? */
export const modernOn = () => (modernForce === null ? MODERN : modernForce);
export function setModern(on) { modernForce = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && typeof location.search === 'string') {
  const v = new URLSearchParams(location.search).get('modern');
  if (v === '1') modernForce = true; else if (v === '0') modernForce = false;
}
