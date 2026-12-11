# Embercrown: The Hold - v0.8 features and build plan

Owner: lead design. Status: approved scope (10 features), plan for engineering. Baseline: v0.7.1 as merged (another
workflow is finishing it now; nothing here starts before it is on the branch). Releases: v0.8.0 to v0.8.4, one per wave.

Standing owner decisions (every step obeys them): no Hearth (the hold centre is a point; warmth comes from fires the
player builds); no starting grow zone; no Hollow night hordes, husks or omens; threats come from the world and are
known only once someone sights them; no win state; no roguelike; original IP only (names, art, music, text); iPhone
first: text >= 14 px, every target >= 44 pt, portrait and landscape, the eight W1 viewports of tools/ui-phone.mjs.

Engineering rules (from the codebase, restated so each step can work alone):
- Plain ES modules, no npm, no build step. Canvas 2D pixel art, Web Audio synthesis, IndexedDB saves.
- Deterministic sim: no Math.random, Date or object-key-order decisions in js/game; draws from the seeded streams
  (js/game/core/rand.js) or hashes (hash3). Scans in id or tile-index order.
- Data rows are plain literals in js/data (C11, js/data/schema.js); integer percents; no emoji; ids match DATA_ID_RE;
  unknown fields fail `node tools/validate-data.mjs`, so a new field needs its schema line.
- UI reads state and changes it only through commands (`ctx.send({ t: ... })`, validated in js/game/core/commands.js,
  applied by an applier registered with registerApplier).
- Player text lives in js/ui/strings-en.js (`t('key')`) or js/data/text/*; `node tools/check-strings.mjs` must pass.
- New saved state is plain JSON created lazily on first use (absent = feature unused), so a hold that never uses a
  feature saves and hashes exactly as before. New item or entity fields are optional and listed in
  js/game/save/fields.js. Old holds move forward only through `registerSubMigration` (js/game/core/state.js).
- Each feature that would change an existing hold's play sits behind a flags.js flag that is false while its step is
  in review; the wave's SHIP step flips the wave's flags, re-baselines and releases.

## 0. Audit: what exists today (v0.7.0)

Counted with grep and wc on HEAD 1589cc0. Row counts are `id:` rows per file.

| Feature | Already there | Missing |
|---|---|---|
| 1 Encyclopedia | js/ui/help.js (57 lines: 19 Help cards, PANEL_HELP for 7 panels, `helpButton` toasts 2-3 lines); sheet intros with a "?" (js/ui/sheet.js); `tip()` in js/ui/widgets.js; item facts sheet js/ui/iteminfo.js ("What is this?", made at, used in); coach and hints (js/ui/guide.js, js/ui/intros.js, js/data/text/help.js). Registry to draw from: 15 peoples (ancestries.js), ~240 item rows, 232 recipes, ~261 structures (9 files), 32 animals, 40 beast rows, 33 plants, 64 research, 56 laws, 14 offices, 15 levels. | No browsable or searchable guide; "?" shows a toast; Help cards still mention the Hollow and a Great fire Taint cure (stale since v0.6.2); no cross-links. |
| 2 Trade depot, haggling | js/game/colony/trade.js (530) visits, prices, envoys; caravans.js (160) realm sources; traders.js 17 trader types (each people's caravan, CIV_TRADER); ethics refusals (js/data/realm/ethics.js, `checkTrade().refused`, "they will not take"); item-by-item basket UI (js/ui/letters.js openTrade); trade post structure `tradepost` (civic.js); goods land "by the trade post or the hold centre". js/game/work/depot.js is the CITY depot (district ledger), not trade. | Caravans do not walk to or unload at a building; no wagon stock on the ground; no haggling; prices ignore what a people prizes; refusals are ethics only. |
| 3 Military | squads, names, banners, uniforms per squad, training schedule per season `[n0..n3]`, drill, Marshal needed (js/game/people/draft.js 647); orders (threat/orders.js: hold, formation, shelter, refuge doors); training yard and barracks rows; defence: ballista, engines, towers, traps, braziers, vertical (js/game/defence 8 files, 625 lines); ranged weapons (sling, crossbow, bows); js/ui/military.js (140). | No defence plan (who stands where at an alert), no ranged posts or engine crews by plan, no siege response, no war animals (dogs, mules exist as farm kinds with no role). |
| 4 Medicine | js/game/people/health.js (462): parts, blood, wounds (cut, stab, blunt, burn, bite, frost, taint), tending quality, infection, illness (3 rows: Grey Cough contagious by shared room, Rot Fever, Food poisoning), immunity, scars, ageing; Care giver (work/givers/care.js) tend, rescue, feed; infirmary bed, `surgery` table row ("surgery comes later"), room role infirmary; medicines: bandage, poultice, salve, splint, tincture, spirit wash, tonic, burn salve, suture kit. | No fractures or bone-setting (splint unused), no surgery, no diagnosis, illness spreads only by room at midnight, no quarantine, no hospital as a room with roles. Grey Taint is Hollow-born and stays dormant. |
| 5 Animals, farming | breeding (animals/breeding.js), pens, taming, herds, wild spawn, manhunters; 32 animals incl. dog, cat, mule, ox, longhorn, beehive; crops with `minTemp` only (hearthroot, grain, greens, flax, herb, glowcap, dimroot, cavern flora; biome flora rows W6.1); fertile field +20 %, compost heap +20 % near. | No pets, no work animals (pack, plough, cart), no crop seasons or biome crop lists, no fertiliser item, no irrigation. |
| 6 Gems and magma | 6 gem materials as veins (amber, garnet, sapphire, emerald, ruby, heartstone; worldgen.js veins), rough gem and cut gem items, `cut_gem` at the jeweller, jewellery recipes; ember layer (rel -12, ember pools FL.EMBER, emberrock), Ember forge addon (needs an ember pool, no fuel, embersteel). | No gem grades or setting gems into goods; no magma smelter, kiln or glass furnace; no rich veins to find. |
| 7 Nobles and moods | 14 offices with room needs (office_plain..majestic, bedroom, dining, tomb), mandates make/keep with deadlines and justice hooks (colony/offices.js 731); seizures (people/seizures.js 530): Ember-touched, Brooding (memorials), Hollow-whispered; artifacts named, Annals and legends (colony/legends.js 572). | Nobles never demand a specific item in a letter with a reason; no visible workshop claim or gathering trip; artifacts do not enter the realm record; Hollow-whispered contradicts the owner rule (rename, no Hollow). |
| 8 Caverns | 3 cavern bands (Glowcap Hollows -6/-7, Sunless Mere -9/-10, the Reach -13) in levels.js; cavern life (animals/caverns.js): dens for Hollows and Mere, flora seeding; dormant Reach rows (den_gloom_hound, den_grey_bat, husk_barrow) never shipped; Old Crown vaults; render-check-caverns. | Reach has no life; no cavern dangers beyond fauna and firedamp; no lost ruins to find; no per-cavern card. `husk_barrow` must not spawn husks. |
| 9 Sound and music | js/engine/audio.js (941): synthesized SFX, 4 season themes, layers pulse/tension/night/depth, stingers; audio/ambience.js (531): band beds, weather beds, sparse events; settings sound/music/volume. | Themes are fixed tunes; no per-hold procedural composition, no cavern or ember themes, danger layer not tied to sighted threats, no separate music and effects volume. |
| 10 Worker | Fixed-step Loop (engine/loop.js 121), sim.js tick/step, BusyThrottle; UI sends commands through `ctx.send`; window.__ec debug hook (js/main.js 548) used by 20+ tools. | Sim runs on the main thread; nothing posts messages. |

## 1. Shared files rule

Parallel steps of one wave own disjoint files. These files are shared by every step; the rule is **add only, in your
own section**: open a block with a comment `// ---- v0.8 <KEY> (<feature>) ----` at the end of the relevant list or
object, add only new keys, rows or entries inside it, never edit or reorder lines outside it.

- js/ui/strings-en.js (one section per step; keys prefixed by the step's area, e.g. `guide.*`, `med.*`)
- js/game/core/flags.js (one `export const <FLAG> = false;` per step with a comment)
- js/data/schema.js (new DATA_FILES entries; new optional fields in the step's section) and js/data/index.js (imports)
- js/game/core/schema.js (new constants; never change existing ids or orders)
- sw.js: steps do not edit it; each SHIP step runs `node tools/check-sw.mjs --write` and bumps VERSION
- Same rule for these registration points: css/style.css, js/game/core/commands.js (new command kinds),
  js/game/save/fields.js (new optional fields), tools/ui-phone.mjs (flow dispatch row), tools/gate.mjs (v08 rows),
  tools/bench.mjs (scene rows), the subsystem `index.js` install functions (js/game/*/index.js: one install call).

Data rows: a step puts new rows in its **own new data file** (a kind may live in several files), so two steps never
append to items.js or recipes.js in the same wave. Glue between two steps of one wave is done by that wave's SHIP step.

## 2. Features

### F1. The Guide (encyclopedia) - wave 1, key ENC

New: a searchable Guide of every people, item, building, creature, plant, room, office, law, research, illness,
level and rule. Every "?" in the game opens it at the right article; nothing is a toast any more.

Rules
- Entries are built from the content registry at first open, never stored: kinds ancestry, item, structure, animal,
  beast (great beast plans only once one has been sighted in this hold, so the Guide never spoils), plant, room,
  office, law, research, level, illness, plus ~40 hand-written rule articles in js/data/text/guide.js (needs, mood,
  fire and warmth, digging and support, threats and sighting, trade, medicine, farming...).
- Article = title, kind chip, art thumb (thumbs.js), the row's `text`, a facts table (cost, work, value, made at,
  used in, where found, season), and "See also" links (references in the row: recipe inputs, bench, tech, room role).
- Spoiler rule: cavern creatures, great beasts and ruins show "Not yet seen" until the hold's discovery or know record
  has them; levels below the deepest discovered band are hidden.
- Search: case-folded prefix match on title and aliases, then substring in text; ranking title > alias > text;
  results grouped by kind, 50 max. Index built once on open in under 30 ms for 1,500 entries (iPhone 12 budget).
- Every PANEL_HELP key, sheet intro and `tip()` gets a `guide` article key; `helpButton(ctx,key)` opens the sheet at
  it. Stale text fixed: no Hollow, no Great fire Taint cure, no "omen warns of".
- Later waves add rows; their `text` and the rule articles they add (in their own section of guide.js) appear
  automatically.

Data: js/data/text/guide.js `GUIDE = { articles: [{ id, title, kind: 'rule', aliases, text, see: [] }], panels: { Build:
'rule.build', ... } }`; ~40 articles at launch.

UI (portrait 390 wide; one sheet, pushes inside it)
```
+--------------------------------------+
| < Guide                          [x] |
| [ Search the guide...            ]   |  44pt field, 16px text (no iOS zoom)
| People  Items  Buildings  Creatures  |  chips, scroll horizontally
| Plants  Rooms  Rules  Offices ...    |
|--------------------------------------|
| [img] Iron sword          Item  >    |  44pt rows
| [img] Ironmonger's forge  Building > |
+--------------------------------------+
  article:  title, kind chip, thumb, text, Facts (2 cols), Made at > , Used in > , See also >
```
Landscape: list left 40 %, article right 60 % when width >= 700.

Save: none (UI only). The last open article and search text are per-viewer localStorage (try/catch).
Performance: lazy index, no work until first open; rows virtualised (render 30 at a time).

### F2. Medicine - wave 1, key MED

New: fractures and bone-setting, surgery, diagnosis, diseases that spread by several paths, a hospital room and
quarantine.

Rules
- Fracture: a blunt hit of >= 12 dmg on an arm or leg, or a fall of >= 2 levels, breaks it (hashed, 35 %). A broken
  leg: walk 30 %, no hauling; a broken arm: work 50 %. Set with a splint by a doctor (Medicine >= 4) on a bed: heals in
  8 days; unset it heals crooked in 14 days and leaves a scar `crooked` (-10 % work or move, permanent).
- Surgery: on the `surgery` table, a doctor with Medicine >= 6 and a suture kit treats a stab or bite of >= 20 dmg on
  head or torso, internal bleeding (blood falling while no wound bleeds), or an infected wound >= 60. Success
  `hash % 100 < 40 + 5 x Medicine + room bonus` (cap 95): the wound becomes tended 100 and infection 0; failure adds
  10 dmg to that part. Each try uses 1 suture kit and 2 game hours.
- Diagnosis: an illness shows as "Sick (unknown)" until a doctor tends the patient once; then its name, course and
  whether it spreads show. A known contagious illness raises a letter "Sickness in the hold".
- Spread paths per illness: `room` (shared sleeping room at midnight, as today), `touch` (each social chat, x pct),
  `water` (drinking from untreated standing water), `food` (spoilt meals). Incubation `incD` days before symptoms.
- New illnesses (original): Marsh ague (water; fever, -30 % work, 6 days), Red rash (touch; -10 mood, 5 days,
  immunity after), Damp lung (room; in rooms with foul air from air.js; -20 % work).
- Quarantine: a hospital room can be set to Quarantine (command `roomCfg { room, quarantine: true }`). Contagious
  patients go to bed there; while inside they spread only to doctors at 25 % of the rate.
- Hospital: room role `hospital` = infirmary role with >= 2 infirmary beds, a surgery table and a medicine chest
  (new furniture, stores 50 medicine). Tend quality +10, heal x2.5, doctors pick it first.
- Doctor priority: patients sorted by danger (bleeding to death > surgery needed > fracture > illness > wounds).

Data (new file js/data/medicine.js): structure `medchest`; the existing medicine items are reused (splint, suture kit);
new illness rows are in js/data/needs.js PEOPLE.illness (append only): `{ id: 'marsh_ague', paths: ['water'], incD: 2,
sevPerDay: 20, immPerDay: 18, workPct: 70, contagionPct: 15 }`, `red_rash` (touch, 10), `damp_lung` (room, 12);
PEOPLE.health new keys `fractureDmg: 12, fracturePct: 35, setDays: 8, crookedDays: 14, surgeryMin: 6, surgeryBase: 40`.

UI
```
Colonist > Health                         Hold > Hospital (new card under Overview)
+------------------------------------+    +-----------------------------------+
| Left leg   BROKEN  [Set: waiting]  |    | Hospital: Plain, 3 beds, 1 table  |
| Torso      Stab 24 needs surgery   |    | Patients 2   Doctors 1   Kits 3   |
| Sick (unknown) - day 2             |    | [ Quarantine: Off  ( ) ]  44pt    |
| Doctor: Hal (Medicine 7) >         |    | Waiting: Brin - set left leg  >   |
+------------------------------------+    +-----------------------------------+
```
Save: wounds gain kind `fracture` and optional fields `set` (0/1) and `crooked`; `hp.illness.known` (0/1);
`s.colony.med = { v: 1, quarantine: [roomId] }` created on first use. No migration needed: absent fields read as
before. Flag MEDICINE2 gates fracture rolls, new paths and new illnesses (old holds hash as before while it is off).
Performance: contagion stays a midnight pass plus O(chats); surgery and setting are jobs on the Care board.

### F3. Gems and magma - wave 1, key GEM

New: gem grades and setting gems into goods; magma workshops in the ember layer; rich veins found by mining.

Rules
- Cut grade = the cut gem's quality (the jeweller's skill, existing quality rolls). Value x (1 + quality).
- Set a gem: jeweller bill "Set a gem" takes one finished item with quality (weapon, armour, furniture, art,
  instrument) and one cut gem; the item gets `set: [gemMat, q]`; value + 3 x the gem's value; room beauty +1 per set
  furniture; 1 setting per item, 3 for a crown or throne. The bill picks the best unset item of a chosen kind.
- Magma workshops (built only on a tile next to an ember pool, no fuel, `needs: 'emberPool'` as EMBER_FORGE):
  Magma smelter (all ore recipes of the bloomery), Magma kiln (kiln and potter recipes), Magma glass furnace (glass).
  The ember layer is 38 C: workers there gain heat stress unless they wear an ember hood or work under 4 h a shift.
- Rich veins: mining an ore or gem voxel rolls `hash3(seed, voxel, 7) % 1000 < richPermille` (ore 6, gem 4). A hit
  marks a rich pocket of 3-6 adjoining voxels of the same deposit (decided by hash, no stream draw), yields x3, and a
  letter "A rich vein of {mat}" when first sighted. Pockets are revealed as known on the map.

Data (new file js/data/gems.js): structures `magma_smelter`, `magma_kiln`, `magma_glass` (workshops, `needs:
['emberPool', 'underground']`); recipe `set_gem` (jeweller, in: [{ tag: 'quality' }, { k: 'cutgem' }]); balance
`GEMS = { richPermille: { ore: 6, gem: 4 }, pocket: [3, 6], richYieldPct: 300, setValueX: 3, maxSet: { crown: 3,
throne: 3 } }`.

UI: billsui "Set a gem: [Iron sword v] with [best cut gem v]" (pickers 44 pt); build card for magma workshops says
"Next to an ember pool"; placement ghost red elsewhere with the reason. Item name gains "set with garnet" (SHIP glue
into iteminfo.js).
Save: item field `set` (optional, js/game/save/fields.js); rich pockets in `s.colony.rich = { v: 1, p: [[voxel,
deposit, left]] }` lazily. Flag GEMS2 gates rich rolls. Performance: one hash per mined voxel; no scans.

### F4. Trade depot and haggling - wave 2, key TRD

New: caravans walk to the trade depot you build, unload their goods there as stacks, and you trade item by item;
each people prizes some goods and refuses others; you can haggle.

Rules
- The existing `tradepost` row is shown as "Trade depot" (id unchanged). With a finished depot reachable from the map
  edge, a caravan walks its wagon and walkers to it (pathing from the edge), unloads its stock as stacks on the
  depot's tiles (forbidden to haulers, owned by the visit) and waits 1 day from arrival. Without a depot: today's
  behaviour (goods appear at the hold centre), and prices are 15 % worse.
- Haulers bring goods you mark "Bring to depot" from stockpiles (a per-visit list); you can only sell what is on the
  depot. Bought goods become the hold's stacks on the depot.
- Prized and refused goods: each trader row gains `prizes: [cat or item]` (+40 % when they buy it) and `refuses:
  [cat]`, plus the existing ethic refusals. The Guide shows each people's lists.
- Haggling: per trade, up to 3 tries. Ask for a better deal by 5, 10 or 20 %; success if `hash(visit, try) % 100 <
  base + 4 x broker Social - 3 x pct` (base 60, broker = the Envoy office holder or the best Social colonist at the
  depot); failure lowers goodwill 1 and that try's offer stays; 2 failures and they refuse to haggle this visit.
- Goodwill: a fair trade (value within 10 %) +1; a gift (you give more) +1 per 100 coins of surplus, max +5.

Data: js/data/traders.js gains `prizes` and `refuses` on every row (TRD owns traders.js this wave); balance in new
js/data/trade2.js `TRADE2 = { noDepotPct: 85, prizePct: 140, haggle: { base: 60, perSocial: 4, perPct: 3, tries: 3 } }`.

UI
```
Trade with Kiln Synod caravan        leaves in 14 h
Their goods          | Your goods on the depot
Coal x40   2c  [-][3][+] | Iron sword  90c PRIZED [-][1][+]
...                      | Ale x20      no: refused
Balance  +120 coins (they pay)
[ Ask 5% ] [ Ask 10% ] [ Ask 20% ]     tries left 3
[ Offer ]   [ Bring goods to depot > ]
```
Two columns from 700 px wide; stacked tabs "Theirs / Yours" in portrait.
Save: `visit.depot` (bld id), `visit.haggle = [tries, fails]`, `visit.bring = [[k, m, n]]`; caravan walkers are
visitors (existing visitor records). Old visits without these fields run as today. Flag TRADE2.
Performance: one path per caravan arrival; unloading is one pass over its stock.

### F5. Animals and farming - wave 2, key FARM

New: pets, work animals, breeding choices, crops by season and biome, fertiliser and irrigated fields.

Rules
- Pets: a tamed dog or cat can be adopted by a colonist (command `pet { animal, col }`); the owner gets +4 mood
  ("My dog") when near it, -12 for 5 days if it dies. Cats kill vermin (food rot -20 % in a room they wander);
  dogs bark at a sighted foe within 12 tiles (a sighting, so it obeys the "known when sighted" rule).
- Work animals: mule (pack: a hauler with a mule carries x3), ox (plough: a grow zone with an ox assigned sows 40 %
  faster; pulls a cart), dog (guard: see F6 for war training). Assigned from the animal sheet.
- Breeding: the pen can be set to Breed or No breeding; a cap per pen; newborns follow the mother; inbreeding is not
  modelled. Old animals (age > lifespan 80 %) give less.
- Crop seasons: each crop row gets `seasons: [0..3]` (sow window) and `biomes` (where it grows outdoors; empty =
  anywhere). A grow zone's crop picker lists crops sowable this season here; out of season it rests.
  New crops: sunbarley (Highsun), frostkale (Ashfall, Deepcold, survives -6 C), marsh rice (Thaw-Highsun, needs
  irrigation), stonebean (any, underground), emberpepper (ember layer warm ground only).
- Fertility: each grow zone keeps `fert` 0-100 (start 60, 100 on a fertile field); each harvest -10; fertiliser +30.
  Yield x (50 + fert) / 110. Fertiliser item made at the compost heap from spoilt food, bone or ash (10 -> 4).
- Irrigation: a grow tile within 3 tiles of water (fluid depth >= 1, not ember) or of a filled ditch is irrigated:
  +25 % yield and no drought loss. Checked once a day per zone, cached in the zone record.

Data (new js/data/farm2.js): plant rows are append-only in js/data/plants.js (FARM owns it this wave); items
`fertiliser`, seeds for new crops via existing yield; recipe `make_fertiliser`; balance `FARM2 = { fertStart: 60,
fertHarvest: 10, fertAdd: 30, irrigR: 3, irrigPct: 25, petMood: 4, mulePct: 300, oxSowPct: 140 }`.
UI: Zones > Grow zone card: crop picker with season chips ("Sow now", "Next: Ashfall"), Fertility meter, Irrigated
yes/no; Animal sheet: Role [None, Pet of.., Pack, Plough, Guard] as 44 pt segmented rows; Pen card: Breed toggle, cap.
Save: zone fields `fert`, `irr`; animal fields `role`, `owner`; pen `breed`, `cap`. All optional. Flag FARM2.
Performance: the daily zone pass is O(zone tiles) once a day, spread over 24 hours by zone id.

### F6. Military depth - wave 3, key MIL

New: training schedules with barracks, equipment per squad (exists: extend), defence plans with ranged posts and
siege crews, war animals.

Rules
- Training: a squad on its schedule trains at a barracks room (role barracks, needs a training yard or weapon rack);
  melee, ranged (archery target) and drill; +XP per hour as today, x1.5 in a Fine barracks. Soldiers sleep there if
  assigned (no commute).
- Equipment: uniform per squad as today plus `ammo` (bolts or stones, kept topped up from stores to 20) and a
  `mode` (melee or ranged). A ranged squad keeps 4+ tiles from foes.
- Defence plans: up to 3 named plans (e.g. "Walls", "Inner hall"); a plan maps each squad to a station (a tower, a
  wall stretch zone, a ballista or engine, a gate) and each civilian group to a refuge. Raising the alert (1 tap)
  sends everyone to their station; the alert can be set to raise itself when a foe is sighted (never before).
- Siege defence: crewed engines (ballista, engines.js) fire only when a station crew is on them; sappers and
  siege engines of raiders are shown as soon as sighted, with a suggested plan.
- War animals: a kennel trains a tamed dog, wolf or pack wolf (Animal handling >= 4, 5 days) into a war animal;
  assigned to a squad, it follows the leader and fights; it is drafted with the squad.

Data (new js/data/military2.js): structures `kennel`, `archery_target`; balance `MIL2 = { plans: 3, ammoKeep: 20,
rangedKeep: 4, warTrainDays: 5, fineBarracksPct: 150 }`. Commands `defPlan`, `alert`, `warAnimal`.
UI
```
Military  [Squads] [Plans] [Animals]
Plan: Walls  (active)          [Raise alert]  <- 56pt red
 Squad 1 Ironhands  -> North tower   [change]
 Squad 2 Slings     -> Wall: east    [change]
 Ballista B1 crew   -> Squad 2 (2)   [change]
 Civilians          -> Refuge: hall  [change]
 [x] Raise when a foe is sighted
```
Save: `s.colony.mil.plans = [[id, name, rows]]`, `alert`, squad `ammo`, `mode`; animal `war`, `squad`. Lazily.
Flag MIL2. Performance: stations resolved once when the alert rises, not per tick.

### F7. Nobles' demands and strange moods - wave 3, key NOB

New: nobles ask for rooms and named items in letters with reasons and deadlines; strange moods are a visible story:
the inspired colonist claims a workshop, fetches the materials, and makes a legendary artifact that enters the
world's history.

Rules
- Demands: each office holder of rank >= Thane may demand: a room (existing needs) or an item ("A gem-set silver
  goblet", from the holder's liked material and the hold's means). A letter gives the reason (a line from grammar),
  a deadline (10-20 days) and the stakes: met +renown and holder mood +10; missed holder mood -10 and
  `mandateBroken` (justice hook exists). At most one open demand per noble; none in the first year.
- Strange moods (the three seizures, renamed in player text: Ember-touched -> "Inspired", Brooding -> "Grieving
  maker", Hollow-whispered -> "Grim mood"; ids unchanged; no Hollow words):
  1 Claim: the colonist claims the nearest free workshop of their skill; it is marked and no one else works there.
  2 Gather: they fetch the demanded materials themselves (a haul job per stack), showing a checklist; missing
  materials are shown as "Wanted" and can be bought or mined.
  3 Make: work for `workH` hours; the artifact is named (grammar in js/data/text/artifacts.js), gets quality
  Legendary and a description of its make, materials, images (scenes from the hold's Chronicle) and maker.
  4 Fail: as today (break); the workshop is freed.
- History: each artifact is added to the realm record (`realm.arts`) with maker, hold, year; the Annals and the world
  history list it; later visitors may ask to see it (a letter, renown +) and a covetous civ may demand or steal it
  (an existing raid goal `loot`, known only when the raiders are sighted).

Data (new js/data/nobles2.js): demand kinds per office, deadline ranges, reason grammar keys; artifact images grammar
appended in js/data/text/artifacts.js (NOB owns it this wave). Flag NOBLES2.
UI: a mood banner on the colonist and on the workshop ("Inspired: Ama claims the forge - 2/4 materials"), a
checklist card with "Find in stock" and "Buy" links; Hold > Offices: Demands list with deadline bars.
Save: `ember.claim` (bld id), `ember.got`; mandate kind `item` with `why`; `realm.arts = [[key, name, maker, hold,
y]]` (realm record; js/game/save/realmstore.js keeps it). Migration: none; old seizures continue as today.
Performance: one claim scan per new mood; no per-tick cost.

### F8. Exploring the caverns - wave 4, key CAV

New: each cavern band has its own life, plants, dangers and lost ruins, and its own card.

Rules
- Hollows (Cavern I): as today plus spore puffballs (a plant that bursts when stepped on: -mood, cough 10 %).
- Mere (Cavern II): as today plus deep water (swim or drown; existing swimming), mire gas pockets (firedamp in
  air.js, shown once sighted).
- Reach (Cavern III): ships its dormant rows with original creatures: gloom hounds (pack, hunt by sound; a fight
  stance), grey bats (swarm, harmless, scare), cold (2 C: warmth needed). `husk_barrow` is read as a **sealed
  barrow**: a ruin, never a husk spawner.
- Lost ruins: each cavern has 1-3 ruin rows (vaults, shrines, sealed barrows, drowned halls). A ruin is found when a
  colonist sights its first tile: a letter, a Chronicle line, a Guide entry; it holds loot (old coins, an old-world
  artifact from realm history, rare books for research) and sometimes a guardian (a cavern creature, known when seen).
- Dangers are known only when sighted; the cavern card lists "Seen here" only.

Data (new js/data/caverns2.js): per band `{ band, creatures, plants, hazards, ruins: [[kind, n]] }`; creature rows
for gloom_hound, grey_bat (animals kind 'cave'); plant rows puffball, mirebloom (append in plants.js: CAV owns it this
wave); ruin loot tables. Dormant rows for Hollows and Mere ruins are new worldgen rows (flag CAVERNS2: only new holds
get them; old holds get ruins from their existing barrows and vaults).
UI: Levels strip > a cavern band > card: name, depth, "Seen here: glowbeetles, cave spiders", "Found: the Drowned
Hall", hazards seen; tap to the Guide entry.
Save: `herdRec(s).cav.reach` (seeded), `s.colony.ruins = { v: 1, found: [[key, day]], looted: [key] }`.
Performance: creatures stay inside CAVE_LIFE.max; ruins are dormant rows (no scans until sighted via fog events).

### F9. Sound and music - wave 4, key SND

New: a procedurally composed soundtrack per hold that changes with season, depth and danger; all Web Audio.

Rules
- Composer (js/engine/audio/composer.js): from the hold seed and the season it writes 8-bar phrases from a mode per
  season (Thaw dorian, Highsun ionian, Ashfall aeolian, Deepcold phrygian), a rhythm grammar and a motif bank; the
  same hold always gets the same tunes (seeded with its own PRNG, never the sim streams).
- Depth themes: surface (season), stone (lower register, slow pulse), caverns (open fifths, drips as percussion),
  ember (low drone, metallic hits). Chosen from the viewed level band (ambienceBand exists).
- Danger: the tension layer and a war theme follow only threats the hold has sighted (threat/know.js), never the
  arrivals queue; when the last sighted foe leaves or dies the war theme resolves over 4 bars.
- Settings: Music volume and Effects volume as separate 44 pt sliders, plus "Music: Off / Quiet / Full".
- No audio files: everything synthesized; original melodies only.

Data: themes as parameters in js/engine/audio/themes.js (modes, tempo ranges, instruments as oscillator recipes).
Save: none (settings in the existing settings store). Performance: schedule ahead 0.5 s on the audio clock, at most 24
voices, composer runs once per phrase (< 1 ms), 0 allocations per frame in the render loop.

### F10. The sim in a module Web Worker - wave 5, key WRK (alone)

New: the sim runs in a module worker; the main thread renders and handles input from a read-only mirror.

Rules
- Host abstraction (js/game/core/simhost.js): `MainHost` (today's code path) and `WorkerHost`. Both expose
  `send(cmd)`, `step(n)`, `save()`, `hash()`, `state` (the mirror or the real state).
- Worker (js/game/core/simworker.js, `new Worker(url, { type: 'module' })`) imports installSim and the same modules;
  receives the save blob, runs ticks from its own fixed-step clock at the chosen speed, applies commands at the next
  tick boundary in arrival order, and records `[tick, cmd]` in a command log.
- Mirror: each frame (<= 30 Hz) the worker posts: tick, events, all mobile entities (col, animals, foes, visitors,
  carts) as plain JSON, items and buildings changed since last post (by BUS hooks placed/removed/spawned/taken plus
  a per-entity version), `s.colony` sub-records whose JSON changed (checked every 10 ticks per record), and changed
  16 x 16 voxel chunks of each typed layer (chunk checksums in the worker; layers sent as transferable slices). The
  main thread applies them into a mirror state and marks the renderer's chunk caches dirty.
- Determinism: same code, same command log -> same hash. Test: a command log replayed on main and in the worker
  reaches the same stateHash at ticks 1k, 5k, 20k.
- Saves: the worker serializes (saveBlob) on request and posts the bytes; the main thread alone writes IndexedDB
  (slots.js). Autosave cadence unchanged; on `visibilitychange: hidden` the main thread asks for a save and also
  keeps the last hourly blob for pagehide.
- window.__ec: unchanged in main mode. In worker mode `__ec.step(n)` returns a Promise of the tick, `__ec.hash()`
  returns a Promise, `__ec.stats()` a Promise, `__ec.mode === 'worker'`. With `?debug=1` the default is main mode
  unless `?worker=1`, so every existing tool keeps working unchanged.
- Fallback: no module worker support, a worker error, or no 'ready' within 3 s -> main thread, loading the newest
  blob; a toast "Running on the main thread". `?worker=0` forces main mode. A Settings row shows the mode.

Save: no format change. Flag WORKER (default on only after the gate). Performance: main-thread frame p95 at 200
people <= 8 ms with mirror apply <= 2 ms; worker tick p95 unchanged; posted bytes <= 300 KB/s at 3x.

## 3. Build plan

Each wave: 2-4 steps run in parallel on disjoint files, then its SHIP step runs alone (it is short: flags, glue,
re-baseline, version, What is new). Every step: start from the branch tip, read this doc and the files it owns, keep
to them plus its own sections of the shared files, add tests, run its Test commands, commit with the step key.

Common Test commands (every step, plus its own):
```
node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs
node --test tools/tests/            # the whole suite, must stay green
node tools/determinism.mjs          # determinism scenes PASS
node tools/gate.mjs --legacy --stage=c10   # legacy hashes identical while the step's flag is off
```
Browser check (every UI step): serve the repo (`tools/lib/static-server.mjs` or `node tools/ui-phone.mjs`), open
`/?debug=1` in WebKit (or Chromium with `--browser=chromium` when WebKit is not installed) at 390 x 664 portrait and
844 x 390 landscape, exercise the feature, save screenshots to tools/out/v08/<key>-*.png, and check text >= 14 px,
targets >= 44 pt, no horizontal overflow, no console errors.

### Wave 1 - v0.8.0 "Know, heal and cut": ENC, MED, GEM, then W1-SHIP

| Step | Owns (only these, plus own sections of shared files) |
|---|---|
| ENC | new js/ui/encyclopedia.js, new js/ui/guideindex.js, new js/data/text/guide.js, js/ui/help.js, js/ui/widgets.js, js/ui/sheet.js, js/ui/iteminfo.js, js/ui/menu.js, js/ui/front.js, new tools/tests/guide-index.test.mjs, new tools/ui-phone-guide.mjs |
| MED | js/game/people/health.js, new js/game/people/disease.js, js/game/work/givers/care.js, js/data/needs.js, new js/data/medicine.js, js/data/structures/civic.js, js/data/rooms.js, js/ui/colonistui.js, new js/ui/hospitalui.js, js/ui/holdui.js, new tools/tests/medicine2.test.mjs, new tools/ui-phone-hospital.mjs |
| GEM | new js/data/gems.js, js/data/addons.js, js/game/work/addons.js, js/game/work/givers/craft.js, js/game/work/givers/mine.js, new js/game/world/richveins.js, js/ui/billsui.js, js/ui/architect.js, new tools/tests/gems2.test.mjs |
| W1-SHIP | flags.js (MEDICINE2, GEMS2 -> true), js/ui/intros.js + js/data/text/help.js (What is new v080), glue: iteminfo shows `set`; guide articles for medicine and gems; sw.js; baselines; fixture |

### Wave 2 - v0.8.1 "Roads and fields": TRD, FARM, then W2-SHIP

| Step | Owns |
|---|---|
| TRD | js/game/colony/trade.js, js/game/colony/caravans.js, new js/game/colony/haggle.js, new js/game/work/tradedepot.js, js/data/traders.js, new js/data/trade2.js, js/data/structures/civic.js, js/ui/letters.js, new js/ui/tradeui.js, new tools/tests/trade2.test.mjs, new tools/ui-phone-trade.mjs |
| FARM | js/data/plants.js, new js/data/farm2.js, js/data/structures/farming.js, js/data/animals.js, js/game/world/plants.js, js/game/work/givers/grow.js, js/game/work/givers/animals.js, js/game/animals/breeding.js, js/game/animals/pens.js, js/game/animals/tame.js, new js/game/animals/roles.js, js/ui/zonesui.js, new js/ui/animalsui.js, new tools/tests/farm2.test.mjs, new tools/ui-phone-farm.mjs |
| W2-SHIP | flags (TRADE2, FARM2), What is new v081, glue (Guide lists prizes/refuses; pet thoughts in thoughts.js), sw.js, baselines |

### Wave 3 - v0.8.2 "Arms and ambition": MIL, NOB, then W3-SHIP

| Step | Owns |
|---|---|
| MIL | js/game/people/draft.js, js/game/threat/orders.js, js/game/defence/engines.js, js/game/defence/towers.js, js/game/defence/ballista.js, new js/game/defence/plans.js, new js/game/animals/war.js, js/data/structures/defence.js, new js/data/military2.js, js/ui/military.js, new js/ui/defenceplanui.js, new tools/tests/military2.test.mjs, new tools/ui-phone-military.mjs |
| NOB | js/game/colony/offices.js, js/data/offices.js, new js/data/nobles2.js, js/game/people/seizures.js, js/data/seizures.js, js/data/embertouch.js, js/data/text/artifacts.js, js/game/colony/legends.js, js/game/realm/figures.js, js/game/save/realmstore.js, js/ui/officesui.js, new js/ui/moodui.js, js/ui/peek.js, new tools/tests/nobles2.test.mjs, new tools/ui-phone-moods.mjs |
| W3-SHIP | flags (MIL2, NOBLES2), What is new v082, glue (war animals in Guide; demand letters in Annals), sw.js, baselines |

### Wave 4 - v0.8.3 "The deep and its song": CAV, SND, then W4-SHIP

| Step | Owns |
|---|---|
| CAV | js/game/animals/caverns.js, js/game/animals/spawn.js, js/data/worldgen.js, js/game/world/mapgen3.js (dormant rows only), new js/data/caverns2.js, js/data/plants.js, js/data/animals.js, new js/game/world/ruins.js, js/engine/art/caverns.js, js/engine/render/critters.js, js/ui/levels.js, new js/ui/cavernui.js, new tools/tests/caverns2.test.mjs, tools/render-check-caverns.mjs; ruins system registered in js/game/animals/index.js (own section) |
| SND | js/engine/audio.js, js/engine/audio/ambience.js, new js/engine/audio/composer.js, new js/engine/audio/themes.js, js/ui/settingsui.js, new tools/tests/composer.test.mjs, tools/tests/audio-graph.test.mjs |
| W4-SHIP | flag CAVERNS2, What is new v083, glue (cavern band -> music theme), sw.js, baselines, new fixture v8-cav |

### Wave 5 - v0.8.4 "A second thread": WRK alone

| Step | Owns |
|---|---|
| WRK | js/main.js, js/engine/loop.js, js/ui/app.js, new js/game/core/simhost.js, new js/game/core/simworker.js, new js/game/core/mirror.js, js/engine/render/index.js (chunk dirty API only), js/game/save/slots.js (save from bytes), js/ui/settingsui.js (mode row), flags.js WORKER, sw.js, new tools/tests/mirror.test.mjs, new tools/worker-check.mjs, tools/determinism-webkit.mjs, tools/gate.mjs (v08 worker row), What is new v084 |

Shippable ends: W1 gives a complete Guide plus medicine and gems; W2 adds trade and farms; W3 military and nobles;
W4 caverns and music; W5 performance with no feature change.

Risks: (1) save size: all new records are small JSON, budget < 150 KB at day 300 holds (gate w6 soak). (2) Hash
churn: flags keep steps hash-neutral until SHIP; SHIP re-baselines once per wave. (3) Worker mirror drift: mirror is
read-only, and the gate compares a mirror rebuilt from a worker save blob against the mirror every 1,000 ticks.

## 4. Machine-readable plan

```json
{"waves":[
{"name":"W1","version":"v0.8.0","title":"Know, heal and cut: the Guide, medicine, gems and magma","steps":[
{"key":"ENC","title":"The Guide (in-game encyclopedia)","owns":"new js/ui/encyclopedia.js, new js/ui/guideindex.js, new js/data/text/guide.js, js/ui/help.js, js/ui/widgets.js, js/ui/sheet.js, js/ui/iteminfo.js, js/ui/menu.js, js/ui/front.js, new tools/tests/guide-index.test.mjs, new tools/ui-phone-guide.mjs; own sections of js/ui/strings-en.js, css/style.css, js/data/schema.js, js/data/index.js, tools/ui-phone.mjs","task":"Read docs/FEATURES-v08.md sections 0, 1, F1 and 3. Build the Guide, a searchable encyclopedia opened from every '?'. UI only: never write sim state, never send a command. (1) js/data/text/guide.js: export GUIDE = { articles: [{ id: 'rule.<x>', title, kind: 'rule', aliases: [], text, see: [] }], panels: { <PANEL_HELP key>: articleId } } with about 40 original rule articles (needs, mood, warmth and fires you build, light, digging and support, stockpiles, bills, rooms and tiers, farming, animals, trade, threats known only when sighted, raids, great beasts, health and wounds, research, offices, justice, seasons and weather, caverns, the ember layer, saving). No Hearth, no Hollow, no omens, no emoji. Register the file in js/data/schema.js DATA_FILES only if validate-data requires text files there; otherwise import it directly. (2) js/ui/guideindex.js, pure and Node-testable: buildGuide(registry, holdView) returns entries { id, kind, title, aliases, text, facts, see } from the registry kinds ancestry, item, structure, animal, beast, plant, room, office, law, research, level and the illness rows of js/data/needs.js, plus GUIDE articles; spoiler rule: beasts, cavern creatures and levels deeper than the hold's deepest discovery are 'Not yet seen' (read discovery and know records if present; with no hold, show all). search(index, q) does case-folded prefix match on title and aliases, then substring in text, ranks title > alias > text, groups by kind, max 50. Index built once, lazily. (3) js/ui/encyclopedia.js: openGuide(ctx, articleId|null, query|null) opens one sheet with a 16 px search field (44 pt tall, no iOS zoom), horizontally scrolling kind chips, a virtualised result list (30 rows at a time, 44 pt rows with a thumbs.js thumb), and article pages pushed inside the sheet (title, kind chip, thumb, text, facts table, Made at, Used in, See also links). Landscape >= 700 px wide: list left 40 percent, article right. Remember last article and query in localStorage wrapped in try/catch. (4) Hook every entry point: help.js helpButton opens the article mapped by GUIDE.panels instead of a toast, and openHelp becomes a Guide home with the HELP_CARDS as rule articles; fix stale HELP_CARDS text (no Hollow, no Great fire Taint cure, no omen warning; threats are known when sighted). widgets.js tip(text, label, guideId) gains an optional 'More in the Guide' link. sheet.js intro '?' gets the same link when the sheet declares a guide id. iteminfo.js itemSheet adds 'Read in the Guide'. menu.js gets Menu > Guide; front.js title Help opens the Guide without a hold. Strings in a 'v0.8 ENC' section of strings-en.js (keys guide.*); CSS in a 'v0.8 ENC' section of css/style.css. Tests: tools/tests/guide-index.test.mjs (every registry row of the listed kinds has an entry; every GUIDE.panels target exists; every 'see' link resolves; search('iron') ranks the Iron items first; spoiler rule hides an unseen beast; index of the full registry builds in < 30 ms in Node); tools/ui-phone-guide.mjs registered as --flows=guide in tools/ui-phone.mjs (own section): open from Menu, from a panel '?', from an item's 'What is this?', search 'sword' and open an article, back, at the eight viewports, text >= 14 px, targets >= 44 pt, no overflow. Test commands: node --test tools/tests/guide-index.test.mjs && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node --test tools/tests/ && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/ui-phone.mjs --flows=guide --browser=webkit (or --browser=chromium if WebKit is missing). Browser check: serve the repo, open /?debug=1 at 390x664 and 844x390, found a hold, tap three different '?' buttons and confirm each opens the right article; screenshot to tools/out/v08/enc-*.png. Commit as 'v0.8 ENC: the Guide'."},
{"key":"MED","title":"Medicine: fractures, surgery, diagnosis, spreading disease, hospital and quarantine","owns":"js/game/people/health.js, new js/game/people/disease.js, js/game/work/givers/care.js, js/data/needs.js, new js/data/medicine.js, js/data/structures/civic.js, js/data/rooms.js, js/ui/colonistui.js, new js/ui/hospitalui.js, js/ui/holdui.js, new tools/tests/medicine2.test.mjs, new tools/ui-phone-hospital.mjs; own sections of js/ui/strings-en.js, css/style.css, js/game/core/flags.js, js/data/schema.js, js/data/index.js, js/game/core/commands.js, js/game/save/fields.js, tools/ui-phone.mjs","task":"Read docs/FEATURES-v08.md sections 0, 1, F2 and 3, then the header comments of js/game/people/health.js and js/game/work/givers/care.js. Add flag export const MEDICINE2 = false in its own section of js/game/core/flags.js; every new rule below runs only when MEDICINE2 is true (read it like the other flags), so with it false the legacy hashes are identical. Rules (exact numbers in F2): (1) Fractures: a blunt hit >= PEOPLE.health.fractureDmg (12) on an arm or leg, or a fall of >= 2 levels, breaks it when hash3(col.id, s.tick, part) % 100 < fracturePct (35); wound kind 'fracture' with fields set (0/1) and crooked; a broken leg moves at 30 percent and cannot haul, a broken arm works at 50 percent; a doctor with Medicine >= 4 and a splint sets it on a bed (new Care job, 1 hour): heals in setDays (8); unset it heals in crookedDays (14) and leaves scar 'crooked' (-10 percent work or move). (2) Surgery on the existing 'surgery' structure: Medicine >= surgeryMin (6), 1 suture kit, 2 game hours; candidates: stab or bite >= 20 dmg on head or torso, internal bleeding (blood falling with no bleeding wound), infection >= 60; success when hash3(patient, tick, wound) % 100 < min(95, 40 + 5 x Medicine + room bonus): tended 100, infected 0; failure +10 dmg on that part. (3) Diagnosis: hp.illness.known 0 until a doctor tends the patient; the UI shows 'Sick (unknown)' until then; a known contagious illness sends a letter. (4) js/game/people/disease.js: spread paths per illness row field paths: 'room' (today's midnight pass, keep it), 'touch' (on each social chat, contagionPct of the row), 'water' (drinking from untreated standing water), 'food' (eating a spoilt meal); incubation incD days before symptoms; append new illness rows to js/data/needs.js PEOPLE.illness: marsh_ague (water), red_rash (touch), damp_lung (room, foul air from js/game/world/air.js if present) with original names and the numbers in F2; existing rows keep their behaviour. (5) Quarantine and hospital: room role 'hospital' in js/data/rooms.js (infirmary with >= 2 infirmary beds, a surgery table and a medchest); new structure medchest in js/data/medicine.js (stores 50 medicine); hospital: tend +10, heal x2.5, doctors pick it first. Command roomCfg { room, quarantine } registered in commands.js (own section) with its applier in disease.js; s.colony.med = { v: 1, quarantine: [roomId] } created on first use; contagious patients go to bed in a quarantine room and spread only to doctors at 25 percent. (6) Doctor priority on the Care board: bleeding to death > surgery > fracture > illness > other wounds. (7) UI: colonistui.js health section lists parts with BROKEN, 'needs surgery', set status, illness known or unknown, the doctor; hospitalui.js card on Hold > Overview (holdui.js): beds, tables, patients, doctors, suture kits, a 44 pt Quarantine toggle sending roomCfg, the waiting list. Strings in 'v0.8 MED' section (med.*). Register new item or wound fields in js/game/save/fields.js if the codec needs them. Tests in tools/tests/medicine2.test.mjs with MEDICINE2 forced on in the test: a fracture from a blunt hit, set vs unset outcome, surgery success and failure by hash, red_rash spreading on chats and not through quarantine, diagnosis flag, save and load round-trip keeps fracture fields and s.colony.med, same hash after reload; and with the flag off the legacy scenes hash as before. tools/ui-phone-hospital.mjs as --flows=hospital: Hold > Hospital card in 2 taps, Quarantine toggle in 1 tap, eight viewports. Test commands: node --test tools/tests/medicine2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/ui-phone.mjs --flows=hospital --browser=webkit. Browser check: /?debug=1&medicine2=1 (add that debug URL override like the other flags read in js/main.js only if main.js already has such a table you can extend in your own section; otherwise use window.__ec in the page to set up a patient), open a colonist's health and the hospital card at 390x664 and 844x390, screenshots to tools/out/v08/med-*.png. Commit as 'v0.8 MED: medicine'."},
{"key":"GEM","title":"Gem setting, magma workshops and rich veins","owns":"new js/data/gems.js, js/data/addons.js, js/game/work/addons.js, js/game/work/givers/craft.js, js/game/work/givers/mine.js, new js/game/world/richveins.js, js/ui/billsui.js, js/ui/architect.js, new tools/tests/gems2.test.mjs; own sections of js/ui/strings-en.js, css/style.css, js/game/core/flags.js, js/data/schema.js, js/data/index.js, js/game/save/fields.js","task":"Read docs/FEATURES-v08.md sections 0, 1, F3 and 3, then js/data/addons.js (EMBER_FORGE, the emberPool rule), js/game/work/addons.js, js/game/work/givers/craft.js and mine.js. Add flag export const GEMS2 = false (own section of flags.js); rich-vein rolls run only when it is true; gem setting and magma workshops are hash-neutral until a player builds or orders them, so they need no flag. (1) js/data/gems.js (new data file, register in js/data/schema.js DATA_FILES and js/data/index.js in own sections): structures magma_smelter, magma_kiln, magma_glass (workshop kind, needs emberPool and underground like the Ember forge, no fuel; each offers the recipes of bloomery, kiln plus potter, and glass furnace respectively by listing the bench ids it stands in for, using the mechanism that adds benches or recipes in addons.js), recipe set_gem at the jeweller (in: one finished item with quality of a chosen kind plus one cut gem; out: the same item with field set = [gemMat, gemQuality]), and the GEMS balance object from F3. Add any new row fields to js/data/schema.js in own section. (2) Setting: value of a set item = base + setValueX (3) x the gem's value; a set furniture adds beauty +1 to its room; at most 1 setting per item, 3 for crown and throne; register the optional item field 'set' in js/game/save/fields.js so saves keep it. (3) Magma workshops: placement only on a tile orthogonally next to an ember pool voxel (js/game/world/pass.js isEmber); the architect ghost turns red with the reason 'Next to an ember pool' elsewhere; workers on the ember layer (rel -12, 38 C) take heat stress through the existing temperature rules; no new rule if one exists. (4) Rich veins in js/game/world/richveins.js: when a voxel of an ore or gem deposit is mined and GEMS2 is on, if hash3(s.seed, voxel, 7) % 1000 < richPermille (ore 6, gem 4) mark a pocket of 3-6 adjoining voxels of the same deposit chosen by hash order (no stream draw), store s.colony.rich = { v: 1, p: [[voxel, deposit, left]] } lazily, multiply their yield by richYieldPct (300) and send a letter 'A rich vein of {mat}' the first time; mark the pocket voxels known (fog API). Hook it from js/game/work/givers/mine.js at the point where mined yield is decided. (5) UI: billsui.js bill editor for set_gem with two 44 pt pickers (item kind, gem: best first); architect.js build card text for the magma workshops. Strings in 'v0.8 GEM' section (gem.*). Do not touch js/ui/iteminfo.js (ENC owns it this wave; the SHIP step adds the 'set with garnet' line). Tests tools/tests/gems2.test.mjs: set_gem raises value by the rule and survives save and reload with the same hash; a magma smelter is refused away from ember and accepted beside it and runs with no fuel; with GEMS2 on a seeded hold finds a rich pocket within N mined voxels deterministically (same result twice), with GEMS2 off nothing changes; validate-data passes. Test commands: node --test tools/tests/gems2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10. Browser check: /?debug=1, use window.__ec to give a jeweller, gems and an item, open the bill editor and place a magma smelter beside and away from ember at 390x664 and 844x390; screenshots tools/out/v08/gem-*.png. Commit as 'v0.8 GEM: gems and magma'."},
{"key":"W1-SHIP","title":"Ship v0.8.0 (run alone after ENC, MED and GEM are merged)","owns":"js/game/core/flags.js (flip MEDICINE2, GEMS2), js/ui/iteminfo.js (set line), js/data/text/guide.js (own section), js/ui/intros.js, js/data/text/help.js, sw.js, tools/out baselines, new fixture tools/fixtures/v8-w1-med.*","task":"Run only after ENC, MED and GEM are merged and green. Read docs/FEATURES-v08.md sections 1, F1-F3 and 3. (1) Flip MEDICINE2 and GEMS2 to true in js/game/core/flags.js with a comment 'On since v0.8.0'. (2) Glue: js/ui/iteminfo.js shows 'Set with <gem material>' for items with field set; add Guide rule articles 'rule.medicine', 'rule.hospital', 'rule.gems', 'rule.magma' in a 'v0.8 W1-SHIP' section of js/data/text/guide.js and map the hospital card '?' to rule.hospital. (3) What is new: a three-card set 'v080' in js/ui/intros.js and WHATSNEW_TEXT in js/data/text/help.js: the Guide, medicine, gems and magma. Original words, no emoji. (4) Re-baseline the legacy hashes the way previous gates did (tools/gate.mjs --legacy --stage=c10 --write-baseline, writing tools/out/baseline-v080.json; if the gate needs a stage id, add 'v08' after 'c10' in its STAGES in its own section) and capture a fixture with tools/capture-fixture.mjs named v8-w1-med (a hold with a fracture and a quarantine room). (5) node tools/check-sw.mjs --write, then set VERSION in sw.js to 'embercrown-hold-v0.8.0'. (6) Test commands: node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/check-sw.mjs && node --test tools/tests/ && node tools/determinism.mjs && node tools/colonybot.mjs --seeds=1-5 --days=120 (survival within 10 percent of the v0.7.1 report) && node tools/ui-phone.mjs --flows=guide && node tools/ui-phone.mjs --flows=hospital && node tools/gate.mjs --stage=c10. Browser check: a fresh hold at 390x664 and 844x390, the What is new deck shows 3 cards, the Guide opens from a '?', screenshot tools/out/v08/w1-*.png. Commit 'v0.8.0: the Guide, medicine, gems and magma'."}]},
{"name":"W2","version":"v0.8.1","title":"Roads and fields: trade depot, haggling, farming and animals","steps":[
{"key":"TRD","title":"Trade depot and haggling","owns":"js/game/colony/trade.js, js/game/colony/caravans.js, new js/game/colony/haggle.js, new js/game/work/tradedepot.js, js/data/traders.js, new js/data/trade2.js, js/data/structures/civic.js, js/ui/letters.js, new js/ui/tradeui.js, new tools/tests/trade2.test.mjs, new tools/ui-phone-trade.mjs; own sections of strings-en.js, css/style.css, flags.js, js/data/schema.js, js/data/index.js, commands.js, js/game/save/fields.js, js/game/work/index.js, tools/ui-phone.mjs","task":"Read docs/FEATURES-v08.md sections 0, 1, F4 and 3, then the header of js/game/colony/trade.js, js/game/colony/caravans.js, js/ui/letters.js openTrade and js/data/realm/ethics.js refusals. Note js/game/work/depot.js is the CITY depot: do not touch it; the trade depot is the existing 'tradepost' structure, shown to players as 'Trade depot' (change its name in civic.js, keep the id). Add flag TRADE2 = false; every new behaviour runs only when TRADE2 is true. (1) Walking caravans: with a finished trade depot reachable from the map edge, an arriving visit spawns its walkers and wagon at the edge (existing visitor records and pathing), they walk to the depot, and its stock becomes stacks on the depot tiles owned by the visit (forbidden to haulers); the visit stays 1 day from arrival. With no depot, today's behaviour and prices x noDepotPct (85). (2) Bring list: the trade sheet can mark goods 'Bring to depot'; haulers carry them from stockpiles to the depot (new haul job in tradedepot.js, registered via js/game/work/index.js own section); only goods on the depot can be sold; bought goods become hold stacks on the depot. Commands depotBring { visitId, k, m, n } and haggle { visitId, pct }. (3) Prizes and refusals: give every trader row in js/data/traders.js prizes: [category or item ids] and refuses: [categories] fitting its people (original choices, e.g. kiln synod prizes coal and ore, refuses raw meat); a prized good sells at prizePct (140); refused goods cannot be sold, in addition to ethic refusals; add the fields to js/data/schema.js own section. (4) Haggling in js/game/colony/haggle.js: up to tries (3) per visit; ask 5, 10 or 20 percent; success when hash3(visit.id, try, s.tick) % 100 < base (60) + perSocial (4) x broker Social - perPct (3) x pct, broker = Envoy office holder or best Social colonist at the depot; failure: goodwill -1; 2 failures end haggling for the visit; store visit.haggle = [tries, fails] and the agreed pct applied to the next trade. Fair trade +1 goodwill; gifts +1 per 100 coins surplus, max +5. (5) UI js/ui/tradeui.js (letters.js openTrade delegates to it): two columns from 700 px, else tabs 'Theirs / Yours'; rows show PRIZED or 'refused' chips, -/+ 44 pt, balance line, Ask 5/10/20 buttons with tries left, Offer, 'Bring goods to depot' sheet. Strings 'v0.8 TRD' (trade2.*). Tests tools/tests/trade2.test.mjs with TRADE2 on: a caravan walks to and unloads on a depot, goods brought by haulers can be sold, a prized good pays 40 percent more, a refused good is rejected by the command, haggling outcomes are deterministic by hash and the 2-fail rule holds, save and reload mid-visit gives the same hash; with TRADE2 off, legacy hashes identical. tools/ui-phone-trade.mjs as --flows=trade. Test commands: node --test tools/tests/trade2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/ui-phone.mjs --flows=trade --browser=webkit. Browser check: /?debug=1, use window.__ec to place a depot and call a caravan, trade one prized item, haggle once, at 390x664 and 844x390; screenshots tools/out/v08/trd-*.png. Commit 'v0.8 TRD: trade depot and haggling'."},
{"key":"FARM","title":"Animals and farming: pets, work animals, breeding, seasonal crops, fertiliser, irrigation","owns":"js/data/plants.js, new js/data/farm2.js, js/data/structures/farming.js, js/data/animals.js, js/game/world/plants.js, js/game/work/givers/grow.js, js/game/work/givers/animals.js, js/game/animals/breeding.js, js/game/animals/pens.js, js/game/animals/tame.js, new js/game/animals/roles.js, js/ui/zonesui.js, new js/ui/animalsui.js, new tools/tests/farm2.test.mjs, new tools/ui-phone-farm.mjs; own sections of strings-en.js, css/style.css, flags.js, js/data/schema.js, js/data/index.js, commands.js, js/game/save/fields.js, js/game/animals/index.js, tools/ui-phone.mjs","task":"Read docs/FEATURES-v08.md sections 0, 1, F5 and 3, then js/data/plants.js (append only: the plant layer stores index+1), js/game/world/plants.js, js/game/animals/breeding.js and pens.js. Add flag FARM2 = false; new rules run only when true. (1) Crop seasons and biomes: add optional fields seasons (sow seasons 0-3) and biomes (region biome ids, empty = anywhere) to crop rows via js/data/schema.js own section; set them on existing crops only through an override table in js/data/farm2.js read when FARM2 is on (so existing rows are untouched); append new crop rows sunbarley, frostkale (survives -6 C), marsh_rice (needs irrigation), stonebean (underground), emberpepper (warm ember-layer ground) with original text and their yield items in farm2.js. A grow zone out of season rests (no sowing); the crop picker lists only crops sowable here and now and shows the next window. (2) Fertility: zone field fert 0-100 (start fertStart 60, 100 on a fertile field), each harvest -fertHarvest (10), fertiliser +fertAdd (30) via a new grower job that carries fertiliser to the zone; yield x (50 + fert) / 110. Item fertiliser and recipe make_fertiliser at the compost heap (10 spoilt food, bone or ash -> 4). (3) Irrigation: once a day per zone (spread over the day by zone id), tiles within irrigR (3) of water depth >= 1 that is not ember are irrigated: +irrigPct (25) yield and no drought loss; cache zone.irr. (4) Animal roles in js/game/animals/roles.js: command animalRole { animal, role: none|pet|pack|plough|guard, col? }; pet: owner +petMood (4) near it, -12 for 5 days on its death (thought rows in farm2.js or thoughts own section), cats cut food rot 20 percent in rooms they wander, dogs bark at a foe they sight within 12 tiles (raise a sighting only through the existing know/sighting API, never before sight); pack mule: its hauler carries x3 (mulePct 300); plough ox: its zone sows at oxSowPct (140). (5) Breeding: pen fields breed (on/off) and cap; no births when off or at cap. (6) UI: zonesui.js grow zone card with season chips, Fertility meter, Irrigated yes/no; js/ui/animalsui.js animal sheet with a 44 pt segmented Role row and owner picker; pen card Breed toggle and cap stepper. Strings 'v0.8 FARM' (farm2.*). Register optional fields (zone fert, irr; animal role, owner; pen breed, cap) in js/game/save/fields.js. Tests tools/tests/farm2.test.mjs with FARM2 on: a crop not sown out of season, fertility falls with harvests and rises with fertiliser, irrigated tiles yield more, a pet thought appears, a mule hauler carries 3x, breeding stops at cap, save and reload same hash; FARM2 off keeps legacy hashes. tools/ui-phone-farm.mjs as --flows=farm. Test commands: node --test tools/tests/farm2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/ui-phone.mjs --flows=farm --browser=webkit. Browser check: /?debug=1 at 390x664 and 844x390: make a grow zone, open its card, adopt a dog as a pet; screenshots tools/out/v08/farm-*.png. Commit 'v0.8 FARM: animals and farming'."},
{"key":"W2-SHIP","title":"Ship v0.8.1 (run alone after TRD and FARM are merged)","owns":"js/game/core/flags.js (flip TRADE2, FARM2), js/data/text/guide.js (own section), js/ui/encyclopedia.js or js/ui/guideindex.js (prizes and refusals facts), js/ui/intros.js, js/data/text/help.js, sw.js, tools/out baselines, new fixture tools/fixtures/v8-w2-trade.*","task":"Run only after TRD and FARM are merged and green. Read docs/FEATURES-v08.md sections 1, F4, F5 and 3. (1) Flip TRADE2 and FARM2 to true ('On since v0.8.1'). (2) Glue: the Guide's people and trader entries list prizes and refuses (js/ui/guideindex.js facts); add rule articles rule.trade_depot, rule.haggling, rule.crop_seasons, rule.fertility, rule.irrigation, rule.animal_roles in a 'v0.8 W2-SHIP' section of js/data/text/guide.js. (3) What is new set 'v081' (3 cards: the trade depot and haggling, crops by season with fertiliser and water, pets and work animals). (4) Re-baseline legacy hashes to tools/out/baseline-v081.json as W1-SHIP did; capture fixture v8-w2-trade (a caravan unloaded at a depot). Extend tools/colonybot.mjs in its own section with a minimal policy: build a trade depot when a trade post would be built; sow only crops in season. (5) node tools/check-sw.mjs --write; VERSION 'embercrown-hold-v0.8.1'. Test commands: node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/check-sw.mjs && node --test tools/tests/ && node tools/determinism.mjs && node tools/colonybot.mjs --seeds=1-5 --days=120 (survival within 10 percent of v0.8.0) && node tools/ui-phone.mjs --flows=trade && node tools/ui-phone.mjs --flows=farm && node tools/gate.mjs --stage=c10. Browser check: fresh hold at both orientations, What is new shows the v081 cards; screenshot tools/out/v08/w2-*.png. Commit 'v0.8.1: trade depot, haggling, farming and animals'."}]},
{"name":"W3","version":"v0.8.2","title":"Arms and ambition: military depth, nobles' demands and strange moods","steps":[
{"key":"MIL","title":"Military depth: barracks training, squad kit, defence plans, siege crews, war animals","owns":"js/game/people/draft.js, js/game/threat/orders.js, js/game/defence/engines.js, js/game/defence/towers.js, js/game/defence/ballista.js, new js/game/defence/plans.js, new js/game/animals/war.js, js/data/structures/defence.js, new js/data/military2.js, js/ui/military.js, new js/ui/defenceplanui.js, new tools/tests/military2.test.mjs, new tools/ui-phone-military.mjs; own sections of strings-en.js, css/style.css, flags.js, js/data/schema.js, js/data/index.js, commands.js, js/game/save/fields.js, js/game/defence/index.js, js/game/animals/index.js, tools/ui-phone.mjs","task":"Read docs/FEATURES-v08.md sections 0, 1, F6 and 3, then the s.colony.mil header in js/game/people/draft.js, js/game/threat/orders.js and js/game/defence/*.js. Add flag MIL2 = false; new rules only when true. (1) Training: a squad on its schedule trains in a barracks room (room role barracks with a training yard or a weapon rack; archery_target for ranged); x fineBarracksPct (150) XP in a Fine or better barracks; squad members assigned to a barracks sleep there. (2) Kit: uniform gains ammo (bolts or stones; keep ammoKeep 20 topped up from stores via the existing equip order) and mode melee|ranged; a ranged squad keeps rangedKeep (4) tiles from foes when it can. (3) Defence plans in js/game/defence/plans.js: s.colony.mil.plans = [[id, name, rows]] (max 3) where a row maps a squad to a station (tower, a wall-stretch area zone, a ballista or engine, a gate) or civilians to a refuge; commands defPlan { op: add|edit|remove, ... } and alert { plan|null }; raising the alert resolves stations once and gives orders through orders.js; an option raises the alert automatically when a foe is first sighted (hook the existing sighting or know event; never from the arrivals queue). (4) Siege: engines and ballistae fire only with a crew from the plan on them; sighted sappers and raider engines appear in the plan sheet with a suggested station. (5) War animals in js/game/animals/war.js: structure kennel (defence.js, own section); a handler with Animal handling >= 4 trains a tamed dog, wolf or pack wolf in warTrainDays (5) into animal.war = 1; command warAnimal { animal, squad }; a war animal follows its squad leader, is drafted with the squad and fights with its own attack. (6) UI: js/ui/military.js gains tabs Squads, Plans, Animals; js/ui/defenceplanui.js lists plan rows with 44 pt change buttons, a 56 pt Raise alert button and the auto-raise checkbox. Strings 'v0.8 MIL' (mil2.*). Optional fields registered in js/game/save/fields.js. Tests tools/tests/military2.test.mjs with MIL2 on: training XP higher in a Fine barracks, ammo topped up, a plan sends squads to stations on alert, auto-alert only after a sighting, a ballista fires only crewed, a war dog follows and fights, save and reload same hash; MIL2 off keeps legacy hashes. tools/ui-phone-military.mjs as --flows=military: plan made and alert raised in <= 4 taps at eight viewports. Test commands: node --test tools/tests/military2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/ui-phone.mjs --flows=military --browser=webkit. Browser check: /?debug=1 at 390x664 and 844x390 make a plan and raise the alert; screenshots tools/out/v08/mil-*.png. Commit 'v0.8 MIL: military depth'."},
{"key":"NOB","title":"Nobles' demands and strange moods that enter history","owns":"js/game/colony/offices.js, js/data/offices.js, new js/data/nobles2.js, js/game/people/seizures.js, js/data/seizures.js, js/data/embertouch.js, js/data/text/artifacts.js, js/game/colony/legends.js, js/game/realm/figures.js, js/game/save/realmstore.js, js/ui/officesui.js, new js/ui/moodui.js, js/ui/peek.js, new tools/tests/nobles2.test.mjs, new tools/ui-phone-moods.mjs; own sections of strings-en.js, css/style.css, flags.js, js/data/schema.js, js/data/index.js, js/game/save/fields.js, tools/ui-phone.mjs","task":"Read docs/FEATURES-v08.md sections 0, 1, F7 and 3, then the headers of js/game/colony/offices.js (mandates) and js/game/people/seizures.js. Add flag NOBLES2 = false; new rules only when true. (1) Demands: an office holder of Thane rank or above may raise one open demand at a time (none in the hold's first year): a room (the existing needs) or an item (kind and material from the holder's liked material and what the hold can make, optionally gem-set); store it as a mandate of kind 'item' with why (a grammar key from js/data/nobles2.js) and due (10-20 days by hash); a letter states reason, deadline and stakes; met: renown + and holder mood +10; missed: mood -10 and the existing mandate-broken justice hook. (2) Strange moods: keep the three seizure ids; player text becomes 'Inspired' (ember), 'Grieving maker' (brooding) and 'Grim mood' (whispered), with no Hollow words anywhere in player text. Phases: Claim (the colonist claims the nearest free workshop of their skill: ember.claim = bld id; no other bills run there), Gather (the colonist fetches the demanded stacks themself with haul jobs; ember.got tracks them; missing ones show as 'Wanted'), Make (as today, workH hours; the artifact gets Legendary quality and a description from grammar in js/data/text/artifacts.js: materials, an image from a Chronicle event of this hold, the maker), Fail (as today; the claim is freed). (3) History: each new artifact is appended to the realm record realm.arts = [[key, name, maker, holdName, year]] (saved by js/game/save/realmstore.js; old records without arts load as empty) and to legends.js so the Annals and world history list it; a later visitor may ask to see it (letter, renown +). (4) UI: js/ui/moodui.js: a banner on the colonist sheet and peek card 'Inspired: Ama claims the forge - 2 of 4 materials' and a checklist card with 'Find in stock' links; js/ui/officesui.js: a Demands list with deadline bars and the reason. Strings 'v0.8 NOB' (nob2.*). Tests tools/tests/nobles2.test.mjs with NOBLES2 on: a Thane raises an item demand with a due day, it is met by making the item, a missed one fires the hook once; a strange mood claims a workshop, gathers, makes a Legendary named artifact that appears in realm.arts and the Annals; no player string in the seizure data contains 'Hollow'; save and reload same hash; NOBLES2 off keeps legacy hashes. tools/ui-phone-moods.mjs as --flows=moods. Test commands: node --test tools/tests/nobles2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/ui-phone.mjs --flows=moods --browser=webkit. Browser check: /?debug=1, trigger a mood through window.__ec, check the banner and checklist at 390x664 and 844x390; screenshots tools/out/v08/nob-*.png. Commit 'v0.8 NOB: nobles and strange moods'."},
{"key":"W3-SHIP","title":"Ship v0.8.2 (run alone after MIL and NOB are merged)","owns":"js/game/core/flags.js (flip MIL2, NOBLES2), js/data/text/guide.js (own section), js/ui/annals.js (demand and artifact lines), js/ui/intros.js, js/data/text/help.js, tools/colonybot.mjs (own section), sw.js, tools/out baselines, new fixture tools/fixtures/v8-w3-mood.*","task":"Run only after MIL and NOB are merged and green. Read docs/FEATURES-v08.md sections 1, F6, F7 and 3. (1) Flip MIL2 and NOBLES2 ('On since v0.8.2'). (2) Glue: Guide articles rule.defence_plans, rule.war_animals, rule.noble_demands, rule.strange_moods in a 'v0.8 W3-SHIP' section of guide.js; js/ui/annals.js shows met and missed demands and new realm artifacts. (3) colonybot.mjs own section: make one defence plan with all squads on the nearest station, raise the alert on first sighting; answer item demands by adding a bill. (4) What is new 'v082' (defence plans, war animals, demands, strange moods). (5) Re-baseline to tools/out/baseline-v082.json; fixture v8-w3-mood (a mood mid-gather). (6) check-sw --write; VERSION 'embercrown-hold-v0.8.2'. Test commands: node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/check-sw.mjs && node --test tools/tests/ && node tools/determinism.mjs && node tools/colonybot.mjs --seeds=1-5 --days=120 (survival within 10 percent of v0.8.1) && node tools/ui-phone.mjs --flows=military && node tools/ui-phone.mjs --flows=moods && node tools/gate.mjs --stage=c10. Browser check: fresh hold both orientations, What is new v082; screenshots tools/out/v08/w3-*.png. Commit 'v0.8.2: military depth, nobles and strange moods'."}]},
{"name":"W4","version":"v0.8.3","title":"The deep and its song: caverns and music","steps":[
{"key":"CAV","title":"Exploring the caverns: life, plants, dangers and lost ruins per cavern","owns":"js/game/animals/caverns.js, js/game/animals/spawn.js, js/data/worldgen.js, js/game/world/mapgen3.js (dormant rows only), new js/data/caverns2.js, js/data/plants.js, js/data/animals.js, new js/game/world/ruins.js, js/engine/art/caverns.js, js/engine/render/critters.js, js/ui/levels.js, new js/ui/cavernui.js, new tools/tests/caverns2.test.mjs, tools/render-check-caverns.mjs; own sections of strings-en.js, css/style.css, flags.js, js/data/schema.js, js/data/index.js, js/game/save/fields.js, js/game/animals/index.js (register the ruins system there; js/game/world has no index.js)","task":"Read docs/FEATURES-v08.md sections 0, 1, F8 and 3, then js/game/animals/caverns.js, js/data/levels.js and the dormant rows in js/data/worldgen.js. Add flag CAVERNS2 = false; new behaviour only when true. (1) Reach life: ship the dormant Reach rows: den_gloom_hound -> gloom_hound (pack hunter, original art and text) and den_grey_bat -> grey_bat (harmless swarm that scares: a small mood hit when it flies past); add both as animal rows (kind 'cave', append only in js/data/animals.js) and to DEN in caverns.js. husk_barrow is read as a sealed barrow ruin and never spawns husks or any Hollow creature. (2) New plants (append only in plants.js): puffball (Hollows; bursts when walked on: -2 mood and Grey Cough 10 percent by hash) and mirebloom (Mere shore, a dye plant). (3) Dangers known only when sighted: mire gas pockets use the existing firedamp of js/game/world/air.js (no new gas); deep water uses existing swimming; the Reach is 2 C. (4) Ruins in js/game/world/ruins.js: js/data/caverns2.js lists per band { band, creatures, plants, hazards, ruins: [[kind, n]] } and loot tables; with CAVERNS2 on, mapgen3 writes 1-3 new dormant ruin rows per cavern band for NEW holds only (the dormant-row step, same stream order rule as existing rows; do not change other mapgen output); old holds use their existing barrows and vaults as ruins. A ruin is found when a colonist first sees one of its tiles (fog or know event): letter, Chronicle line, s.colony.ruins = { v: 1, found: [[key, day]], looted: [key] }; looting (an existing haul or order) yields old coins, a rare book (research lore) or an old-world artifact from realm history when present; some ruins hold a guardian creature, known when seen. (5) UI js/ui/cavernui.js: from the levels strip (js/ui/levels.js) a cavern band opens a card: name, depth, 'Seen here' creatures and hazards, 'Found' ruins, each tapping through to the Guide when it exists (call openGuide if js/ui/encyclopedia.js exports it). Art: pixel sprites for gloom hound, grey bat, puffball, mirebloom and a ruin tile set in js/engine/art/caverns.js, drawn in js/engine/render/critters.js; palette unchanged. Strings 'v0.8 CAV' (cav2.*). Tests tools/tests/caverns2.test.mjs with CAVERNS2 on: Reach dens fill and creatures stay in their cavern, husk_barrow never spawns a creature, a ruin is found on sight and recorded once, loot is deterministic, new-hold mapgen places 1-3 ruins per cavern and twice gives the same result, save and reload same hash; CAVERNS2 off keeps legacy hashes and mapgen output identical (node tools/check-mapgen.mjs). Test commands: node --test tools/tests/caverns2.test.mjs && node --test tools/tests/ && node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/check-mapgen.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10 && node tools/render-check.mjs --scene=caverns. Browser check: /?debug=1, reveal the Reach through window.__ec, open its cavern card at 390x664 and 844x390; screenshots tools/out/v08/cav-*.png. Commit 'v0.8 CAV: caverns'."},
{"key":"SND","title":"Procedural soundtrack by season, depth and sighted danger","owns":"js/engine/audio.js, js/engine/audio/ambience.js, new js/engine/audio/composer.js, new js/engine/audio/themes.js, js/ui/settingsui.js, new tools/tests/composer.test.mjs, tools/tests/audio-graph.test.mjs; own sections of strings-en.js, css/style.css","task":"Read docs/FEATURES-v08.md sections 0, 1, F9 and 3, then the header comments of js/engine/audio.js and js/engine/audio/ambience.js. Audio never touches sim state or the sim RNG streams. (1) js/engine/audio/themes.js: parameter tables for season themes (Thaw dorian, Highsun ionian, Ashfall aeolian, Deepcold phrygian), depth themes (surface, stone, caverns, ember), a war theme; tempo ranges, instruments as oscillator and envelope recipes, rhythm grammars. Original material only; no audio files. (2) js/engine/audio/composer.js: a pure, Node-testable composer seeded from the hold seed plus season plus band (its own small PRNG, e.g. mulberry32): phrase(seed, theme, bar) returns 8-bar note events (time, pitch, dur, vel, voice) built from a motif bank and the mode; the same inputs always give the same phrase; it runs once per phrase in under 1 ms. (3) audio.js plays composer phrases through the existing deck and layers (keep setLayers, stingers and crossfades); depth themes follow the viewed band from ambienceBand; the tension layer and war theme follow only sighted threats (read the hold's known threats or foes in sight, as the UI does; never the arrivals queue), and the war theme resolves over 4 bars after the last sighted foe is gone. Keep at most 24 voices, schedule 0.5 s ahead, 0 allocations per animation frame (pool note objects). (4) Settings: Music volume and Effects volume as separate 44 pt sliders and Music Off/Quiet/Full in js/ui/settingsui.js; stored in the existing settings store; old settings map volume to both. Strings 'v0.8 SND' (snd.*). Tests: tools/tests/composer.test.mjs (determinism of phrases, notes in mode, range limits, voice cap, timing under 1 ms per phrase in Node); extend tools/tests/audio-graph.test.mjs for the new graph nodes; renderMusicOffline for each theme produces non-silent, non-clipping buffers. Test commands: node --test tools/tests/composer.test.mjs tools/tests/audio-graph.test.mjs && node --test tools/tests/ && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/determinism.mjs && node tools/gate.mjs --legacy --stage=c10. Browser check: /?debug=1 at 390x664 and 844x390, tap to unlock audio, change levels and seasons through window.__ec and confirm (via the engine's debug state) the theme changes; settings sliders >= 44 pt; screenshots tools/out/v08/snd-*.png. Commit 'v0.8 SND: soundtrack'."},
{"key":"W4-SHIP","title":"Ship v0.8.3 (run alone after CAV and SND are merged)","owns":"js/game/core/flags.js (flip CAVERNS2), js/engine/audio/ambience.js (cavern band to theme glue), js/data/text/guide.js (own section), js/ui/intros.js, js/data/text/help.js, sw.js, tools/out baselines, new fixture tools/fixtures/v8-w4-cav.*","task":"Run only after CAV and SND are merged and green. Read docs/FEATURES-v08.md sections 1, F8, F9 and 3. (1) Flip CAVERNS2 ('On since v0.8.3'). (2) Glue: each cavern band picks its depth theme (Hollows and Mere 'caverns', Reach 'caverns' at lower register, ember band 'ember'); Guide articles rule.caverns, rule.ruins, rule.music. (3) What is new 'v083' (the Reach awakens, lost ruins, a soundtrack of your own hold). (4) Re-baseline to tools/out/baseline-v083.json (mapgen changes for new holds are expected; check-mapgen baseline rewritten the way previous mapgen changes did); fixture v8-w4-cav (a found ruin). (5) check-sw --write; VERSION 'embercrown-hold-v0.8.3'. Test commands: node tools/validate-data.mjs && node tools/check-strings.mjs && node tools/check-imports.mjs && node tools/check-sw.mjs && node tools/check-mapgen.mjs && node --test tools/tests/ && node tools/determinism.mjs && node tools/colonybot.mjs --seeds=1-5 --days=120 (survival within 10 percent of v0.8.2) && node tools/render-check.mjs --scene=caverns && node tools/gate.mjs --stage=c10. Browser check: fresh hold both orientations, What is new v083; screenshots tools/out/v08/w4-*.png. Commit 'v0.8.3: caverns and music'."}]},
{"name":"W5","version":"v0.8.4","title":"A second thread: the sim in a module Web Worker","steps":[
{"key":"WRK","title":"Run the sim in a module Web Worker with a main-thread mirror and safe fallback","owns":"js/main.js, js/engine/loop.js, js/ui/app.js, new js/game/core/simhost.js, new js/game/core/simworker.js, new js/game/core/mirror.js, js/engine/render/index.js (chunk dirty API only), js/game/save/slots.js, js/ui/settingsui.js (mode row), js/game/core/flags.js (WORKER), sw.js, js/ui/intros.js, js/data/text/help.js, new tools/tests/mirror.test.mjs, new tools/worker-check.mjs, tools/determinism-webkit.mjs, tools/gate.mjs (own section); own sections of strings-en.js","task":"This step runs alone; nothing else is in flight. Read docs/FEATURES-v08.md sections 0, 1, F10 and 3, then js/main.js (boot, window.__ec, saves), js/engine/loop.js, js/game/core/sim.js and js/game/save/slots.js. Add flag WORKER = false (flip to true at the end of this step after every check passes). (1) js/game/core/simhost.js: interface { mode, state, send(cmd), step(n), save(), hash(), stats(), setSpeed(x), onFrame(fn) } with MainHost wrapping today's code exactly (no behaviour change) and WorkerHost. js/main.js and js/ui/app.js call the host instead of the sim directly (ctx.send goes to host.send). (2) js/game/core/simworker.js, a module worker started with new Worker(new URL('./simworker.js', import.meta.url), { type: 'module' }): receives { boot: saveBytes, flags, speed }, loads with loadBlob, installSim as main does, runs fixed ticks on its own clock at the chosen speed, applies commands at the next tick boundary in arrival order, keeps a command log [[tick, cmd]], answers { step, hash, stats, save } requests. It never touches the DOM. (3) js/game/core/mirror.js: the worker posts at most 30 times a second { tick, events, movers (colonists, animals, foes, visitors, carts as JSON), items and buildings changed since the last post (tracked by the BUS hooks placed, removed, spawned, taken plus a per-entity version counter kept in the worker only, never saved or hashed), s.colony sub-records whose JSON changed (checked every 10 ticks, round robin), changed 16 x 16 chunks of each typed layer (checksums in the worker; send slices as transferables) }; the main thread applies them into a read-only mirror state that the renderer and UI read, and marks the renderer's chunk caches dirty through a small API in js/engine/render/index.js. Bus events posted by the worker are re-emitted on the main thread so audio, letters and UI listeners keep working. (4) Saves: the worker serializes on request and posts the bytes; the main thread alone writes IndexedDB via slots.js (add a save-from-bytes entry). Ask for a save on visibilitychange hidden; keep the last hourly blob for the synchronous pagehide quick-save. (5) window.__ec: unchanged in main mode; in worker mode step, hash, stats and reload return Promises and __ec.mode is 'worker'. With ?debug=1 the default is main mode unless ?worker=1, so every existing tool keeps working unchanged. ?worker=0 forces main mode. (6) Fallback: if module workers are missing, the worker errors, or 'ready' does not arrive in 3 s, load the newest blob on the main thread and toast 'Running on the main thread'; Settings shows the mode. (7) Determinism: the same command log replayed on MainHost and WorkerHost reaches the same stateHash at ticks 1000, 5000 and 20000; every 1000 ticks in debug the mirror rebuilt from a worker save blob must equal the live mirror on the hashed fields. Tests: tools/tests/mirror.test.mjs (chunk diff and apply round-trip on typed layers, entity patch apply, sub-record diff, a mirror equals the source state after 2000 ticks of a bot scene run through the diff path in Node without a real Worker); tools/worker-check.mjs (WebKit and Chromium: boot with ?worker=1, run 20000 ticks at 3x, compare hashes with a main-mode run of the same command log, save and reload, kill the worker and see the fallback, measure main-thread frame p95 <= 8 ms and mirror apply <= 2 ms at 200 people using tools/lib/populate.mjs, posted bytes <= 300 KB/s); add a worker scene to tools/determinism-webkit.mjs and a 'worker' row to tools/gate.mjs in its own section. Then flip WORKER to true, add What is new 'v084' (one card: smoother big holds), run node tools/check-sw.mjs --write and set VERSION 'embercrown-hold-v0.8.4'. Test commands: node --test tools/tests/mirror.test.mjs && node --test tools/tests/ && node tools/check-imports.mjs && node tools/check-strings.mjs && node tools/check-sw.mjs && node tools/determinism.mjs && node tools/determinism-webkit.mjs && node tools/worker-check.mjs --browser=webkit && node tools/ui-phone.mjs && node tools/persist.mjs && node tools/bench.mjs && node tools/gate.mjs --stage=c10. Browser check: on /?worker=1 and on / (no debug) at 390x664 and 844x390, play 5 minutes at 3x with a 150-person hold, open sheets, save, reload, and confirm the mode row in Settings; screenshots tools/out/v08/wrk-*.png. Commit 'v0.8.4: the sim in a worker'."}]}
]}
```
