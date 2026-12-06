# Embercrown: The Hold - revision 5: the city (overhaul design and build plan)

Status: **design of record for the city overhaul, edition 2 (2026-11-30, after the critic pass).** This document amends `EMBERCROWN-WORLD.md` (revision 4, cited as "R4 x.y"), and through it `EMBERCROWN-FORTRESS.md` (R3) and `EMBERCROWN-COLONY.md` (R2). Everything this document does not name still holds. Where they disagree, this document wins for the parts it names. Work starts **after W7 ships (v0.5.0)**; nothing here is built while W6 and W7 are in progress.

**Inputs.** The owner's request and clarified answers (below). Three research notes in the session scratchpad `city/`: `events.md` (DF-style arrivals, slower NPC expansion), `scale.md` (engine measurements, linked districts) and `politics.md` (circles, city types, diplomacy, technology). R4 sections 0, 9, 10 and 12. Code read at HEAD `913a723` (W6 in progress, `STATE_VERSION = 5`, codec `EC3`, gate stages up to `w7`).

**Research method.** The three tracks used WebSearch. WebFetch could not reach the Dwarf Fortress wiki (the host is not on the session's network allowlist), so the DF facts come from search-result summaries and the authors' own knowledge, and wiki numbers are treated as orders of magnitude only. The scale track measured the engine itself in Node (`scratchpad/city/scale.mjs`). This lead-design pass made **no new web queries**: it uses the three notes plus targeted code reads. No DF, RimWorld, Frostpunk, Crusader Kings or Songs of Syx names, numbers or text are used in data; every name below is our own. Generic nouns (guild, temple, moot, tithe, vassal, district) are common words. **Critic pass (edition 2, same day):** no web queries; the plan was checked against the three notes, the raw measurement files (`out_*.json`, `diag_*.json`) and the code at `913a723`. It corrected the tech count (32 at HEAD, not 34), replaced the guild name "Hammerhall" with **Forgebond** (too close to a city name in a commercial fantasy setting), marked unmeasured performance rows as provisional with a measuring step (C2.0), kept the pagehide save synchronous, and added the city's clock, RNG-stream, outbox, relation and circle rules (4.2, 4.6).

**The owner's request, verbatim:** "Reduce amount npc colonys expand across the world , remove rogue like mechanics and make it play more like dwarf fortress, allow for complex conlony development of different variations of city and with changes for politics and race , mega citys and strongholds , more technology and mechanics ."

**Clarified answers:**
1. The roguelike part is **random events**. They are reworked to work like Dwarf Fortress: threats and arrivals are driven by the world and by the hold's own wealth, population, fame, digging and diplomacy, not by a storyteller's dice.
2. City scale means **both**: larger maps with a much higher population, **and** cities that span neighbouring regions as linked districts on the world map.
3. Politics means:
   - inner factions (guilds, temples, noble houses, racial communities) with demands, rivalries, elections and unrest;
   - city types (a great mountain hold, a trade city, a temple city, a military stronghold, and others) shaped by peoples, laws and government, each with buildings and bonuses;
   - diplomacy: treaties, tribute, vassals, wars and alliances.

**Hard constraints (unchanged from R4):** original IP only; iPhone first (text >= 14 px, targets >= 44 pt, portrait and landscape, Safari 390 x 664 and 844 x 335); 60 fps and battery friendly; no build step; deterministic seeded sim; small saves with export and import; **old saves keep working**; no emoji; **no win state**; the R3 6 and R4 10 budgets hold unless a row below amends them; minimum device iPhone 11 (A13), iOS 17.

---

## 0. Decisions

Decisions are numbered H1-H34 (the revision letter after R4's G; unrelated to workstream H).

| # | Replaces | Decision |
|---|---|---|
| H1 | R2 storyteller, R3 incident pacing | **The storyteller is retired; the Arrivals model replaces it.** Every arrival (migrants, caravans, envoys, thieves, raids, sieges, beasts, refugees, visitors) is an actor with a **home on the world map, a path, and a rule that fired**. No timer, block quota or "tension" picks a day. New module `js/game/threat/arrivals.js` (H). The warning, queue, raid, cast, nemesis and letter machinery stays. F26 (every hostile incident needs a live cause) still holds; the cause now also decides *when*, not only *whether* (1). |
| H2 | new | **The world acts on what it knows.** Each civ keeps a **report** of the hold (wealth, exported wealth, people, fame, day), updated only when one of its people leaves the hold: a caravan, envoy, visitor, released prisoner or escaped raider. Allies pass reports on a season late. Unreported growth draws nobody until the next report (1.2). |
| H3 | new | **Hostility is a ladder with finite armies.** Per civ: *Watching, Probing, Raiding, Besieging*. A civ climbs by thresholds and by its own raids; its hosts come out of a **levy** that is spent by losses and heals slowly. A civ beaten badly goes quiet for years (1.4). |
| H4 | R2 disasters | **Disasters come from the simulation, boons from the world.** Fire, brawls, blight, cough, tremors, cold, drought, flood and vermin fire only when their sim condition holds. Caches are dug up, starfall is a world sky event, wanderers are living figures (1.5). |
| H5 | R2 storyteller picker | **Difficulty is thresholds, size and switches.** Hearthkeeper, Warden, Steadfast and Hard keep their ids. Each arrival class can be switched off. A **population cap** and a **strict cap** are settings, as in DF (1.6). |
| H6 | `raidplan.js` floor | **The calendar alone never raises the threat.** The calendar floor (`floorPerDay`, `yearEndPts`) is removed from threat points. Seasons only set *when* routine visitors come (caravans by people, the liege's factor in Ashfall, marching season in Highsun, passes closed in Deepcold). |
| H7 | R4 2.3 history params | **New worlds are sparser.** `REALM_GEN.version` 2: slower daughter founding, a per-civ site cap, a claimed-land cap, a lower world site cap, and a new Create world field **Settlement: Sparse (default) / Normal / Crowded**. Stored v1 worlds load unchanged (G3) (2.1). |
| H8 | R4 G5 season tick | **After embark the world mostly holds still.** Realm tick rules v2 (`s.realm.tv = 2`): fewer wars and battles, a lost battle usually ends in **tribute or vassalage**, not conquest; one site per war; no civ may own more than 20 % of living sites; foreign-people sites may rebel. Old holds migrate to v2 (the owner wants less spread everywhere). New Create world field **World activity: Quiet / Normal (default) / Turbulent** (2.2). |
| H9 | R2 hold size | **Three hold sizes:** Standard 128, Large 160 and Huge 192, all 20 levels deep. Standard stays the default. Larger holds cost memory, founding time and snapshot time, not tick time (3.1). |
| H10 | R2 CAPS 30/40 | **Population per hold: soft cap 150, hard cap 200** (data rows; the player's population cap setting may lower them). The old 30/40 caps stay in force for a hold until its sim rules move to v2 (3.2). |
| H11 | new | **Engine work comes before population.** The lover-search O(n^3) bug, the job board, fog skipping, amortised needs, index widths and save compression land and pass a `pop200` bench before any cap is raised (3.3). |
| H12 | new | **Mega cities are linked districts.** A city is 1-6 contiguous world regions. Each district is a full hold map with its own save; only the district on screen (the **live** district) runs the full sim, the others run an hourly **abstract** ledger tick. Switching is DF-style unretire with a reconcile step (4). |
| H13 | R3 slots | **A city is one hold.** It uses one slot (`MAX_COLONIES` counts cities), one shared clock, one city-wide colonist id counter, and a new IndexedDB store `city`. A single hold is a city of one district; it gets no city record until its second district is founded. |
| H14 | new | **Strongholds hold points; they do not paint the map.** A stronghold is a district with `role: 'stronghold'` on a pass, ford or road region next to the city. Hosts whose path crosses it must fight it first. It is the DF-like way to project force without spreading colonies (4.8). |
| H15 | new | **Inner factions are called circles** (code `circle`), because "faction" already means an outside civ role (G7). Families: Guild, Temple, House, Kin (a people), Watch and Commons. Circles **form by themselves** from the people you have and are dormant in a small hold (5.1). |
| H16 | R2 offices | **The Moot.** At 30 adults the hold gains an assembly whose seats are split by circle power each Founding Day. With a Moot, the elected Thane becomes the **Speaker**; without one, `electThane` is unchanged (5.5). |
| H17 | R2 laws | **A law book of six categories** (Rule, Order, Labour, Faith, Kin, Coin). Government is the Rule law. Laws have backers and opposers among the circles; changes go through the Moot when the government says so (5.7). |
| H18 | new | **Unrest = discontent x power.** A small angry circle is noise; a large one is a crisis. The ladder runs grumbling, slowdown, walkout, riot, seizure, secession. Secession never founds a new site (5.6). |
| H19 | new | **City types emerge; they are never chosen from a menu.** Nine types (Deephall, Fairstead, Shrinehold, Bulwark, Anvilseat, Breadhold, Lanternhold, Charter Town, Havenhold) are scored each season from what is built, who lives there, the laws, renown and the place. A hold has one primary and at most one secondary type, with hysteresis (6). |
| H20 | keeps F11, F27 | **Types and ranks never gate a structure.** Each type has two **signature structures**, gated by technology like any structure; they weigh heavily in that type's score, and the type, once held, makes them stronger. A type gives bonuses and changes how the world treats you. |
| H21 | R2 tiers | **A second rank axis, scale:** Hold (< 40 adults), Town (40-89), City (90-179) and Great City (180+), counted across districts. Scale opens offices, the Works and Gearwork eras, and Moot chambers (6.4). |
| H22 | extends G11-G13 | **Peoples shape politics and the look of the city.** Each people row gains `circleBias`, `lawLean` and `typeLean` (neutral defaults); the people with the largest share sets the city's style keys and name grammar. A mixed city has more circles, more rivalry and more types open (5.8, 6.3). |
| H23 | extends R4 4.4 | **A pact ladder per civ:** war, truce, peace, trade pact, defence pact, alliance; plus tribute, vassal (they serve you) and liege (you serve them). Vassalage and tribute replace conquest as the usual end of a war, in the realm tick and for the hold (7.1). |
| H24 | new | **Wars have causes, goals and a score.** War score comes from events the sim already has (raids repelled, foes slain, figures captured, sieges broken, expeditions). At +50 the enemy offers terms; at -50 you are offered terms, both by letter (7.2). |
| H25 | amends R4 Q4, keeps G32 | **Expeditions.** Squads (3-8) may leave the map on a mission to a site in reach: raid, rescue, escort, hunt, demand tribute. They resolve off-map by a deterministic formula. The hold never travels; only its people do (7.6). |
| H26 | extends R2 research | **Technology grows from 32 to 58 techs** (HEAD `913a723` has 32: Kindling 12, Hearth 9, Hold 11, Crown 0; W6 adds none) in three filled or new eras: Crown (exists, empty today), Works (opens at scale Town) and Gearwork (opens at scale City). Techs stay append-only (the bitset is positional). Eras open by tier **or** scale (8.1). |
| H27 | extends `pumps.js` | **A power drive network** (`js/game/world/power.js`, B): wheels, windmills, treadwheels and boilers drive axles and gearboxes to hammers, bellows, mills, saws, pumps, hoists and winches. It is rebuilt only on change, never per tick (8.4). |
| H28 | new | **Blasting powder digs; there are no firearms.** |
| H29 | keeps R4 determinism | **New systems draw only from `hash32(...)`** (R4 G2), never `s.rng`, except the arrivals planner, which keeps the `story` stream so the save layout holds. Each behaviour change is tied to a saved rules version, so the sim reads the save, never a flag (G31). Re-baselines happen only in the steps named in 12.1. |
| H30 | extends G26 | **State v6** (index widths, compact colonists) in C2; IndexedDB version 4 (the `city` store) in C7. Every other new record is a lazily created sub-record with its own `v`: `s.st.v` 2, `s.realm.tv` 2, `s.rules` 2, `s.colony.polity`, `s.colony.city`, `dip.pacts`, `s.cityId` (10). |
| H31 | extends G31 | **Module flags:** `ARRIVALS`, `SCALE2`, `POLITY`, `ERAS2`, `CITYTYPE`, `PACTS`, `DISTRICTS`, `POWER`, `GEARWORK`. Each is `false` until its stage's last step; debug URLs (`?arrivals=1`, `?scale=1`, ...) turn one on for tests and the bench. |
| H32 | extends G30 | **New workstream M (the city).** It owns `js/game/city/*` (new): circles, petitions, laws logic, the Moot, unrest, scale, city types, districts, the abstract tick, switching and reconcile. Data stays with G (`js/data/city/*`, new). K keeps diplomacy and trade; L keeps the realm; H keeps arrivals. |
| H33 | extends G31 | **Build stages C1-C10** after W7, gate stages `c1` ... `c10` (inserted after `w7` in `tools/gate.mjs STAGES`), shipping v0.5.1 ... v0.6.0. |
| H34 | keeps F13, F14, G28, G32 | **No win state.** Great City scale, sovereignty and a conquered rival are changes in who demands what, not victories. Holds in the same world still never see each other (G28); districts are one hold by definition. |

---

## 1. Arrivals: the world, not dice

### 1.1 What changes, what stays

| Today (code) | After C1 |
|---|---|
| `storyteller.js` schedules a scripted first horde (day 3-4), then a major every `majorD` days, pushed back while `tension > 60`, plus fixed minor and boon slots per 10-day block, drawn by weight | `arrivals.js` runs a **seasonal planner**: each source on the world map tests its rules; a firing rule plans a departure and a path; the arrival is queued at `depart + travel days`. No scripted first horde |
| `causes.js` gates and weights the pick | `causes.js` stays and becomes the *why* line; each queue entry also carries `src`, `path`, `depart` and `why` (rule ids) |
| `raidplan.js threatPoints` = base + wealth knee + 14 per able colonist + **calendar floor** x difficulty x storyteller x defence | the floor and the storyteller % are removed; host size is also capped by the source civ's **levy** |
| 10 disaster rows are dice | each disaster fires only when its sim condition holds (1.5) |
| migrants only on tier-up, 2-4 people, stop at 30 | seasonal waves from the liege and friendly sites, sized by the **reported** wealth and fame, up to the population cap |
| storyteller picker (Steady Flame, Wandering Ember, Long Night) | difficulty thresholds and switches (1.6); the old ids map on load |

Kept as they are: the queue and its omen, sighted and imminent stages (`scheduleIncident(s, incId, warnTick, arriveTick, init)` is reused with `init.src/path/why`); raids, horde, sappers, capture, cast, nemesis, aftermath, letters; `caravans.js` (already world-sourced) and `visitors.js`.

### 1.2 The report: what the world knows

`s.st.know[civ] = [wealth, exported, people, fame, day]`, written when a carrier of that civ **leaves** the map (caravan, envoy, visitor, released prisoner, escaped raider). An ally of that civ copies the report one season later (rumour). The liege's factor always carries a report home in Ashfall.

Measured inputs (all integers, computed at the moment of leaving):

| Input | Source |
|---|---|
| wealth | `computeWealth(s)` (`colony/wealth.js`) |
| exported | the trade ledger's exported value, last 4 seasons (K adds a getter in `trade.js`) |
| people | `headCount(s)` (children at one half) |
| fame (0-100) | data formula `FAME` in `js/data/arrivals.js` (new): renown domain levels x 4, Dawn Ledger deeds x 2 (cap 30), named artifacts x 3 (cap 15), scale (Town 5, City 10, Great City 20) |
| depth | deepest dug level; caverns opened (count) |
| deep noise (0-255) | voxels dug in cavern levels this season, blasting (C8) x 20, scaled |
| wild anger (0-255) | trees felled + animals hunted this season, against the region's `wild` |

Depth, deep noise and wild anger are local (no carrier needed): the caverns and the woods notice for themselves.

### 1.3 The seasonal planner

- **When.** At the first tick of each season, right after `realmTickSystem` (R4 G5), so the planner reads the season's new wars and pacts.
- **Order.** Sources in id order (civs by id, then lairs, cavern, taint, wild). Draws: `nextU32(s, 'story')`, the same stream as today, so the save layout holds. In a city the stream's state travels in the city record (4.2 sync rule), so the draws do not depend on which district is live.
- **Path.** `travelField` (`colony/caravans.js`) from the source site to the hold region, cached once per season per civ. The sea closes a path; Deepcold multiplies cost x3 on regions above the `highland` band. The entry edge is the side through which the path enters the hold region.
- **Departure.** A day in the season by hash; arrival = departure + travel days. A host on the road is shown as a token on the World map (position = elapsed / step cost); no per-tick cost.
- **Warning is earned.** The omen fires when the host enters the hold's **watch radius**: 1 region, +1 per manned watchtower facing it, +2 for a lit beacon, +1 for each allied civ whose road it uses (they send word), +2 from a stronghold district on its path (4.8). A Bulwark city type adds +1.
- **Seasonal ceiling.** At most one siege-class host and two smaller hostile hosts per season in total (hostile cap 80 and the perf budget), the oldest-qualifying civ first.
- **No path, no host.** An island or sealed valley gets no surface hosts, only deep, taint and beasts. The region card at embark says "Remote: no armies can reach this site."

### 1.4 Trigger rules (Steadfast; data rows `arrival` in `js/data/arrivals.js`)

Wealth is in today's `computeWealth` units; heads count children at one half. C1.8 retunes the numbers from the soak and writes them here.

| Arrival | Source | Rule (all must hold) | Size |
|---|---|---|---|
| Migrant wave | the liege's sites and friendly civs within 12 travel days; peoples mixed from those sites; Kin law filters | waves 1-2 in seasons 1-2 are fixed (3-5 people); later: known wealth >= 2,000 x wave number **or** fame >= 20; heads < population cap; food and beds not in crisis (else half size) | `2 + known wealth / 6,000 + fame / 20`, cap 12 (Town 16, City 20) |
| Refugees | a site razed or taken within 8 days this season | not at war with the victor | from that site's size and people |
| Caravan | each friendly site in `caravanSources` | its people's `tradeSeason` (new ancestry field, default Highsun); path open; one per civ a year (+1 with a trade pact, +1 Fairstead) | as today |
| Envoy / the liege's factor | the liege every Ashfall; other civs on a pact offer, demand or war declaration (7) | path open | 1-3 |
| Thieves | a `band`-kind hostile civ within 16 days | heads >= 10 **or** known wealth >= 8,000 | 1-3, sneaking |
| Raiding party | a hostile civ within 20 days, land path | heads >= 20 **or** known wealth >= 20,000 **or** exported >= 30,000; one per civ a season | `min(levy, threatPoints x 0.6)` |
| Siege | a hostile civ (war with the hold or its liege, `rel <= -40`, or `dip.siege`) | heads >= 40 **or** known wealth >= 60,000; this civ has raided >= 2 times; levy >= 40 % of full | `min(levy, threatPoints x 1.0)` |
| Great siege | a civ at war with the hold or its liege, with a city-size site in reach | heads >= 80 **or** known wealth >= 200,000 **or** the hold is a Bulwark or Great City | `min(levy, threatPoints x 1.6)`; led by the civ's hero or ruler |
| World beast | a realm beast lair within 6 regions | (heads >= 30 **and** wealth >= 50,000) **or** fame >= 60; >= 6 seasons since the last | the beast, its history kills shown |
| Deep beast | the hold's caverns (mapgen3 lairs) | a cavern opened **and** wealth >= 30,000; chance a season = deep noise / divisor; >= 4 seasons since the last | one generated deep beast |
| Cavern packs, Lamplost | an opened cavern and passage (existing `requires`) | deep noise above a floor this season | small |
| Hollow incursion | the nearest fall site or tainted region (`opts.region.taint`) | region taint > 0 and hearth light above a level, or a vault opened | from the taint ring |
| Wildlife | the region's biome and `wild` | herds pass each Thaw and Highsun; hostile packs when wild anger > `wild`, or carrion lies out | biome rows |
| Relief host (C6) | an ally or defence-pact civ | the hold is besieged and asked for help (a letter verb) | their levy share |
| Pilgrims (C5) | same-creed civs | the hold is a Shrinehold, or a festival of its creed is held | 2-6 visitors |

**Levy (finite armies).** `s.st.civ[c] = [stage, raids, lastSeason, levyLost]`. A civ's levy = the sum over its living sites within reach of `20 x size^2`, minus `levyLost`. Foes killed or captured add to `levyLost`, which heals 25 % a year. Two failed sieges drop the civ to Watching for 4 years.

**Ladder stages.** Watching (no rule met) -> Probing (thieves) -> Raiding (raid rule met) -> Besieging (siege rule met). A civ never skips Raiding unless difficulty says "raids before first siege: 1".

### 1.5 Every existing incident gets a source

Every row in `js/data/incidents.js` gains a `src` field naming its rule; `validate-data` fails a row without one (this replaces the W6.5 "every incident has a live cause" oracle).

| Incident ids | Source rule |
|---|---|
| `siege`, `reaver_raid`, `sapper_raid`, `thieves`, `lone_thief`, `manhunters` | civ ladder (1.4) |
| `hollow_horde`, `lone_husks`, `hollow_rift`, `hollow_whisper` | taint source; `hollow_horde` no longer opens the game by script |
| `deep_breach`, `cavern_pack`, `lamplost_thieves`, `lamplost_trade` | cavern and deep noise |
| `wolf_pair`, `herd_passing` | wildlife and wild anger |
| `fire` | the fire sim: an open flame or overheated forge next to fuel, never a roll |
| `brawl` | a mood break (existing `breaks.js`), or a circle riot (5.6) |
| `blight_surge`, `crop_blight` | wet weather (climate) x crop density x no rotation |
| `grey_cough` | foul air (R4 G16) above a level for a day |
| `deep_tremor` | mined volume near the ember layer or a fault this season |
| `cold_snap`, `drought`, `flood` | climate fronts (W5); `flood` also from melt in Thaw on river regions |
| `vermin` | open food stores (not in a room with a door) above a size |
| `ember_gutter` | the hearth's fuel below a level |
| `migrants`, `refugees`, `wanderer` | migrant waves, razings, living figures |
| `lost_cache` | a ruin or vault opened by digging (mapgen relics) |
| `starfall` | a world sky event in the season tick (a comet year, L) |

The starts row field `story.firstMajorD` is ignored once `s.st.v >= 2`; "the storyteller sends a wanderer" start text becomes "a wanderer seeks you out in the first season" (a living figure in reach).

### 1.6 Difficulty and switches

The storyteller picker is removed. Difficulty becomes data rows (`js/data/arrivals.js DIFFICULTY`):

| | Hearthkeeper | Warden | Steadfast | Hard |
|---|---|---|---|---|
| trigger thresholds | x2.0 | x1.5 | x1.0 | x0.5 |
| host size (`difficultyPct`, kept) | 35 | 70 | 100 | 140 |
| raids before the first siege | 3 | 2 | 2 | 1 |
| world and deep beast period (seasons) | 10 | 8 | 6 | 4 |
| levy healing a year | 40 % | 30 % | 25 % | 20 % |

**Switches** (Settings > Threats, and the founding sheet): Sieges, Thieves and raids, World beasts, Deep beasts, Hollow incursions, Hostile wildlife (each a 44 pt toggle row). **Population cap** (slider 20-200, default 150) and **Strict cap** (births; default 200).

**Old saves (`s.st.v < 2` -> 2, C1.6):**
- queued entries finish under the old rules (they already carry `inc`, ticks and cause);
- `know[civ]` is seeded from current wealth and people for the liege and every civ whose traders visited this year;
- each hostile civ's ladder stage is seeded from today's thresholds; `raids` from the Dawn Ledger and nemesis records;
- `lastSeason` = now, so the first new host departs next season at the earliest (no instant siege);
- `cooldowns.majorDay`, `small` and `tension` stay in the save, unused;
- `s.colony.storyteller`: `steady` and `wandering` map to nothing; `long_night` maps to Hard thresholds with the hold's current host size.
- Holds with no realm record (R4 9.2) use the five legacy roles as abstract sources at a fixed 8 travel days on their legacy edges, under the same rules.

### 1.7 What the player sees

- **World > On the roads:** every party travelling to the hold, with its home, leader, days away and **why** ("Drawn by your wealth: their trader reported 38,000 in Ashfall"; "Your liege is at war with them").
- **Hold > Threats:** per civ, its ladder stage and the next threshold ("They will besiege when you pass 40 people or 60,000 wealth"). DF hides this; on a phone, showing it is fairer. A setting **Show thresholds** (default on) hides the numbers for players who want DF's fog.
- **Letters** name the source, path and rule (`causes.js causeLine` already writes the civ part).
- **Region card at embark:** a "Who can reach this site" line: hostile civs in reach and their days, lairs, taint.

---

## 2. Slower NPC expansion

### 2.1 World generation (`REALM_GEN.version` 2; new worlds only)

Owner L; data G in `js/data/realm/civkinds.js` (`HISTORY_GEN`) and `params.js`.

| Parameter | v1 (today) | v2 (Sparse default) | Normal | Crowded |
|---|---|---|---|---|
| daughter site chance a year | 0.06 | 0.025, only from size >= 3 | 0.04 | 0.06 |
| daughter reach / gap (regions) | 6 / 2 | 4 / 3 | 5 / 2 | 6 / 2 |
| world site cap (Standard, scales by land area) | 160 | 100 | 130 | 160 |
| per-civ site cap (new) | none | realm, league 12; clans, court, synod 9; band, warren 7; drovers, nomads 4 | x1.25 | x1.5 |
| claimed land cap (new) | none | daughters stop at 40 % of land regions | 55 % | 70 % |
| never settled (new) | none | regions with `wild >= 170` and lair regions | same | `wild >= 200` |

Instead of founding, a civ at its cap **grows** an existing site (size +1 up to `capByFit`) or **vassalises** a weaker neighbour (a pact row, no new site, 7.1). The Create world sheet gains the **Settlement** segment.

**Target** (oracle in C1.2): on 200 Standard seeds at 250 years, median living sites <= 60 % of v1 and claimed land <= 40 % (Sparse).

### 2.2 After embark (`s.realm.tv` 2; all holds)

Owner L, `js/game/realm/tick.js TICK`. The tv 2 numbers are **new rows** (`TICK.v2`: battle, war start, `outcome`); `HISTORY_GEN.war.outcome` in `civkinds.js` (today 40 / 35 / 25) is also read by world history, so it is not edited: v1 records must regenerate CRC-identical (C1.2 oracle).

| Parameter | tv 1 (today) | tv 2 |
|---|---|---|
| battle chance a season (near) | 350 / 1000 | 200 / 1000 |
| war start (near) | the yearly chance / 4 | the yearly chance / 8 |
| outcome of a lost battle: taken / razed / tribute | 40 / 35 / 25 | 15 / 20 / 65 (tribute = vassal pact) |
| sites one war may take | unbounded | 1 |
| share of living sites one civ may own | unbounded | 20 % (a battle past it ends in tribute) |
| rebellion | none | a taken site whose people differ from the owner's frees itself at 10 % a year (back to its old civ, or a new civ entry for the same site) |
| new founding after embark | none | stays none; "resettle ruins" (1 per world per 2 years) is a Turbulent-only option |
| **World activity** field | n/a | Quiet x0.5, Normal x1, Turbulent x1.5 on war start and battle chance |

**Target** (oracle in C1.2): over 20 game years on 50 seeds, at most one site changes owner per 2 years within 12 regions of the hold, and no civ owns more than 20 % of living sites.

The player sees border changes on the World map marked with a small flag for a season, and Annals rows. Old holds' worlds are not regenerated; only their future ticks follow tv 2 (allowed: R4 G27 "not tick-identical across an upgrade"). So an old world keeps the sites its history already made; it simply stops spreading. The "What is new" card (C10.2) says so and that **Create world > Settlement: Sparse** gives a thinner map. Today's tick founds no sites after embark (checked: `tick.js` has no founding path); the spread the owner sees is world history (2.1) plus conquest (this table).

---

## 3. Scale: bigger holds, more people

### 3.1 Map sizes

| Size | Voxels | Typed arrays | Founding (A15, chunked) | Snapshot | Offered |
|---|---|---|---|---|---|
| Small 96 x 96 x 16 (W7.6) | 147 k | about 6 MB | <= 150 ms | < 5 ms | yes |
| **Standard 128 x 128 x 20** | 328 k | 12.6 MB | <= 250 ms (R4 10) | < 10 ms (R3 6.5) | default |
| Large 160 x 160 x 20 | 512 k | 19.7 MB | <= 1 s (C2.0 warm desktop median 242-263 ms x 2.5, rounded up), chunked, progress card | target < 10 ms (C2.0 warm desktop at 200 people: 10.8 / 12.0 ms; dirty clusters) | yes |
| Huge 192 x 192 x 20 | 737 k | 28.3 MB | <= 1.5 s (C2.0 warm desktop 391-416 ms), chunked, progress card | target < 10 ms (C2.0 warm desktop at 200 people: 10.8 / 12.0 ms; dirty clusters) | yes |

**What is measured and what is not.** Typed-array sizes are exact. Everything else for 160 and 192 is a projection from one cold, single-run Node measurement taken under parallel load (`scale.md`, `out_*.json`): `generateWorld3` took 0.86-1.64 s at 128 and **2.97 s at 192** desktop, and `snapshot` took 29-41 ms at 128-192 desktop at 40-200 people. These are far above the R4 founding row (41 ms measured for the prototype mapgen on the owner's phone, R3 6.0) and the R3 snapshot row, so either today's `mapgen3` is much heavier than the prototype or the cold, loaded runs inflate it. **C2.0** (below) measures both warm (median of 5, one process) at 128, 160 and 192 before any number in this table or in 11 is final. Chunking spreads founding over frames; it does not shorten it. The provisional Large and Huge founding rows are the measured desktop time x 1.5 (A15 at x2.5, less the warm-run gain); if C2.0 shows Standard already over 250 ms, that is reported to J as an R4 10 finding, not hidden here. **C2.0 (warm, median of 5, one process; tools/out/c2-sizes.json):** generateWorld3 201-260 ms at 128, 242-263 ms at 160, 391-416 ms at 192 desktop; snapshot 10.3 / 10.8 / 12.0 ms at 200 people (5-10 ms at 40), deflate 4-8 ms, blob 33-38 KB. Standard sits at the 250 ms row on desktop (about 500-650 ms on an A15): reported to J as an R4 10 finding.

- 224 and larger are refused: `INDEX_SPAN` is 1e6 and the gain over districts is small. Depth stays 20 (open question Q12).
- The size is chosen on the region card ("Hold size: Standard / Large / Huge"), with a line on memory and founding time. A hold never changes size.
- **Amends R3 6.1:** the typed-array cap is 24 MB for Standard and Large and **32 MB for Huge**, which is opt-in.

### 3.2 Population

- **Soft cap 150** (migrant waves and births slow from here), **hard cap 200** per hold or district, as data rows in `balance.js CAPS2` (G). The population cap setting (1.6) and a Kin law (5.7) can lower them.
- Housing, food and work drive the actual number: a migrant wave is halved when beds or meals run short, and migrants leave a hold with no work for a season.
- **3x speed above 150 people:** when the sim for a frame exceeds 4 ms, the loop runs 2 ticks per frame and the speed button reads "3x (busy)". Ticks are not frames, so this is deterministic. On the projection in 3.3 (about 0.8 ms a tick desktop at 200 after the fixes, about 2 ms on an A15) a 200-person hold on an A15 will run **"3x (busy)" most of the time**, which is effectively 2x; 1x and 2x stay smooth. The owner's phone measured 0.2-0.3x of the A15 estimates (R3 6.0), so it should hold full 3x.
- The old caps (`colonistsSoft 30`, `colonistsHard 40`) stay for a hold whose `s.rules < 2`.

### 3.3 Engine work (in order; measured in `scale.md`)

Desktop Node, 128 map: tick mean 0.43 ms at 40 people and 2.43 ms at 200; the midnight tick 9 ms at 40 and **345 ms** at 200, of which `socialSystem` is 317 ms, so **about 28 ms of other daily work remains** after the lover fix. The A15 is about 2.5x slower than desktop.

**Projection from the measured profile at 200** (`diag_128_200.json`, means per tick): think 1.46, fog 0.41, toils 0.10, wealth 0.08, walk 0.06, needs 0.06, the rest 0.26 ms. With think 5x lower, fog at 10 %, needs on n/4 and wealth on a stride, the mean is **about 0.75-0.8 ms**, not 0.55. Reaching 0.55 needs a further 30 %: think nearer 8x lower (backoff, #3) or the remaining 0.26 ms of small systems on strides. So the gate is set in two rows: a hard row the projection supports and a stretch row.

| # | Change | Owner, file | Expected | Hash |
|---|---|---|---|---|
| 1 | **Lover search:** a `hasLover` set once a day; iterate only `s.rel` pairs with opinion >= `loverOp`; audit the other `a x b` loops (`seizures.js`, `family.js`, `justice.js`) | F `people/social.js` | `socialSystem` at midnight 317 ms -> < 3 ms at 200 | identical (same pairs, same order) |
| 1b | **Daily stagger:** profile every system that runs at midnight (about 28 ms at 200 besides social); move per-colonist daily work into 24 hourly slots (`id % 24`), keeping whole-hold daily steps (ledger, renown, dawn save) at dawn | F, K, J profile first | midnight tick < 8 ms desktop at 200 | changes; behind `s.rules >= 2` |
| 2 | **Job board:** a posted-work counter per giver kept by `windex.js`; `think` skips givers at 0 in O(1); a giver whose candidates are all claimed is saturated until a claim is released (bus event) | E `work/think.js`, `windex.js`, `givers/*` | thinks per tick about 5x fewer | identical |
| 3 | **Idle backoff:** `idleWaitTicks` 60, 120, 240, cap 600; reset for all when work is posted | E `work/think.js`, `jobs.js` | think cost lower again | changes; behind `s.rules >= 2` |
| 4 | **Fog skip:** skip a colonist whose tile and level are unchanged since its last sight and whose cluster saw no terrain change; a per-cluster "all seen" bit | B `world/fog.js` | fog under 10 % of today in a settled hold | identical |
| 5 | **Amortise** needs, mood and joy: n/4 colonists per tick, staggered by id, deltas x4; wealth on a stride | F `needs.js`, `mood.js`, `joy.js`; K `wealth.js` | p95 flat as people grow | changes; behind `s.rules >= 2` |
| 6 | **Index widths:** `PAIR_SPAN` 1024 -> 2^16 (ids >= 1024 corrupt `s.rel` today); jobs `KEY` span 1e6 -> 2^24; `colIds` 40 -> 200 | F `social.js`, E `jobs.js`, A `commands.js`, A `migrate6.js` | correctness at 200 people over years | state v6 |
| 7 | **Saves:** compact colonist encoding (skills packed, thoughts capped: colonist JSON is about 362 of the 377 KB RLE quick-save at 200); snapshot by dirty-cluster bitmap. The pagehide quick-save **stays synchronous** (`saveBlobSync`, RLE into `localStorage`, `slots.js`): `CompressionStream` is async and Safari may suspend the page before it resolves, so it is used only for the dawn slot write and an hourly visible-state checkpoint. If compact colonists leave the sync quick-save over budget, a small synchronous LZ coder of our own (`js/game/save/lz.js`, new, plain JS) runs after RLE, gated on < 8 ms A15 for 400 KB | A `save/rtsave.js`, `colonysave.js`, `pristine.js`, `codec.js`, `slots.js` | sync quick-save 377 KB -> < 200 KB at 200 people; deflate blob is already 64-73 KB | state v6 |
| 8 | **Chunked mapgen** for Large and Huge, as W2 world creation | B `world/mapgen3.js` | no frame > 50 ms | identical per seed |
| 9 | **UI lists:** the roster, work grid and squads virtualised past 60 rows | I `peopleui.js`, `military.js` | sheet open in 1 frame at 200 | n/a |

**Gate rows** (`tools/bench.mjs --scene=pop200`, new): at 128 and 192 with 200 people, **hard:** tick mean < 0.8 ms and p95 < 1.8 ms desktop (the projection above); **stretch:** mean < 0.55 ms and p95 < 1.2 ms (full 3x on an A15); midnight tick < 8 ms; a 300-day soak at 150 people. Missing the hard row triggers R2 (caps 120/150) before C2.10, not a later fix.

---

## 4. Linked districts: the mega city

### 4.1 Shape

- A **city** is 1-6 world regions, 4-adjacent and contiguous. Each region is a **district**: a full Standard, Large or Huge hold with its own `s`, pristine and slot blob.
- Districts are founded from the World tab once the city is at scale **Town** (40 adults).
- The **live** district is the one on screen; it runs today's full sim. The others are **abstract**.
- Limit 6 districts x 200 people = 1,200 people in one city. Only one district's people are ever simulated in full.

### 4.2 The city record (IndexedDB store `city`, key `cityId`; embedded in backups)

```text
{ v: 1, cityId, wid, name, type, second, capital: districtId, tick,            // one shared clock
  next: { col },                                                               // city-wide colonist ids
  districts: [{ id, rx, ry, slot, mapW, role, name, pop, adults, housing,
                jobs: {work: n}, stock: {kind: n}, prod: {kind: perDay}, cons: {kind: perDay},
                wealth, defence, morale, reeve, lastLive, inbound: [] }],
  roads: [{ a, b, kind: 'track'|'road'|'paved'|'tunnel'|'cartway', cap, days, cut }],
  flows: [{ from, to, kind, perDay }],                                          // standing orders
  people: [[id, districtId, blob]],                                             // colonists in transit
  threat: { know, civ },                                                        // the arrivals state (1.2, 1.4)
  polity: { ... },                                                              // shared circles, laws, Moot (5)
  ledger: [32 rows] }
```

- About 2-10 KB. The district's slot blob is today's hold save plus `cityId`.
- A single hold has no city record. It is created when the second district is founded, and the hold's own `polity` and `st.know`/`st.civ` move into it.
- **Sync rule:** the live district reads and writes `s.st.know`, `s.st.civ`, **`s.rng.story`** (the planner's stream, 1.3) and `s.colony.polity` as today; on every switch and every save they are copied to the city record, and the next live district loads them from it. Without `s.rng.story` in the record, the planner's draws would depend on which district happened to be live. One code path, no city-only branch in the sim.
- **One clock:** every district's `s.tick` equals the city `tick` while it is live; on a switch the target is reconciled up to the city tick (4.4) and its `s.tick` set to it. Switching takes **no game time**: the travel card's "1 day by road" is the distance goods and people travel, not a wait.
- **Crash safety:** the city record is written in the **same IndexedDB transaction** as every slot write of the live district (dawn, switch, manual save). The pagehide quick-save (sync, `localStorage`, 3.3 #7) cannot reach IndexedDB, so items and people leaving the live district wait in an **outbox** in its own state (`s.colony.cityOut`, saved with it) until a transaction commits them to the record. On load, a record older than the live district is caught up by replaying abstract hours (pure, 4.3) and then applying the outbox once (each entry has an id; applied ids are kept in the record). A killed app therefore neither loses nor duplicates a cart.
- **Circles across districts:** the daily circle step (5.1) sees only live colonists, so each district entry also keeps `circles: {circleId: [members, adults, officeHolders]}`, captured when it goes abstract and moved by its abstract growth step; power (5.2) sums live ties and these counts.

### 4.3 The abstract tick

Once per game hour, when the live district's clock crosses the hour, each abstract district in id order:
1. production and consumption from the rates captured when it was last live (workshops x workers x skill, fields x season, mines x veins left), clamped by stock;
2. a growth or decline step (housing, food, morale);
3. road flows, capped by road capacity;
4. its inbound arrivals (4.7).

Draws are `hash32(cityId, districtId, hour)`, never `s.rng`. Cost about 20-50 µs per district-hour desktop.

**Rates** are captured from a 3-day average of the district's ledger when it goes abstract, clamped to [0.5, 1.5] x the 10-day average.

### 4.4 Switching districts ("Go there")

1. Save the live district; capture its rates; mark it abstract.
2. Load the target (blob, pristine, `initRuntime`) behind a short **travel card** (road art, days, the district's name and alerts): 150-400 ms on an A15.
3. **Reconcile** the hours since its `lastLive`:
   - stock deltas become stacks spawned in its stockpiles, or are removed oldest-first;
   - arrived residents are spawned at the road edge; leavers are removed;
   - wear and abstract raid damage become a few deterministic damage events;
   - needs and moods advance by closed-form decay, clamped.
4. The switch is a command (`goDistrict`) in the command log, so the same commands give the same city hash.

**Invariant:** ledger in = ledger out. A test loops live -> abstract -> live 50 times with zero drift.

### 4.5 Depots and flows

- A **depot** (one per district, built at a road edge; G row, E logic) is the bridge. Items hauled into the depot leave the map into the district's ledger stock; items ordered from other districts arrive at the depot as stacks.
- Transfers travel along roads with travel time (`days = road length / speed`) as abstract carts.
- **Standing flows:** "Send 50 blocks a day from Quarry Ward to Crown Ward". The Districts sheet shows balances and shortfalls.

### 4.6 People between districts

- People move by housing, jobs, circles and peoples (a Kin circle gathers in one district), and by explicit orders.
- A colonist leaving the live district walks to the road edge and becomes a record in `people` (compact blob, C2), then appears in the target when it is next live, or at once if the target is live.
- Colonist ids are unique **city-wide** (`next.col`), which is why `PAIR_SPAN` 2^16 (C2) is required.
- **Relations travel with the person:** the transit blob carries that colonist's `s.rel` rows (capped at the 24 strongest, spouse, parents and children always kept). In the target they are re-inserted; rows whose other party lives elsewhere stay in the blob and come back into play when both share a live district. Families can be split across districts; a spouse apart gives a mild thought, and the people sheet offers "Move to join".
- **People in abstract districts** are counted, not simulated: the district's `pop` and `adults` move by its growth step; when it goes live, reconcile spawns or removes generated colonists of its peoples (ids from `next.col`), so the abstract growth step never removes a named person; named people die off screen only by the raid outcomes of 4.7, each with a letter naming them.

### 4.7 Arrivals in a city

- The planner (1.3) targets the city as a whole: the report sums all districts. A hostile host chooses its **target district** by wealth, fame and the side it comes from.
- An arrival aimed at an abstract district goes to that district's `inbound` list.
  - The player is told by letter with **Go there** (switch and fight it live) and **Let them hold** (resolve abstractly).
  - Abstract resolution: `defence = garrison strength x (1 + walls / 100) x (1 + towers x 0.1)` against host points. The outcome band (repelled, costly, overrun) is chosen by `hash32`, and writes ledger lines: stock lost, buildings damaged, deaths drawn by hash from that district's people.
- Caravans and migrants come to the district whose road they arrive on; the player can redirect a wave.

### 4.8 Strongholds

- A **stronghold** is a district with `role: 'stronghold'`, founded on a region that is a pass, ford, bridge or road crossing next to the city (L checks the region).
- It needs a keep (structure) and one squad garrisoned; it pays no tithe and gets half the migrants.
- A hostile host whose path crosses a stronghold region must **fight it first**: live if it is the live district, else abstractly (4.7). A broken host turns back and its losses go to `levyLost`.
- Watch radius +2 on that side (1.3). Stronghold districts lean the city toward Bulwark (6).
- **Tunnels:** a tunnel road between two Deephall or stronghold districts runs in the deep levels; hosts cannot cut it.

### 4.9 Roads

World-map roads between district regions are **city projects**: cost in goods, labour drawn from the districts' abstract labour, and days. The kind sets capacity and speed (track 20 a day, road 60, paved 150, cartway 400 with Gearwork). A raid can cut a road (`cut` days); flows stop until it is cleared by a squad or repaired.

### 4.10 Founding a district

World tab > the city > **Found a district** on a 4-adjacent region: a sheet like **Ready the band** (R4 3.5) with 4-12 colonists and goods from a chosen district, the hold size, and a road project. The new district is founded by `mapgen3` with that region's opts, exactly as a new hold, with its people already there. Max 6. Regions with a living NPC site cannot be chosen (R4 Q9); a ruin can.

---

## 5. Inner politics: circles

### 5.1 Circle families (data `js/data/city/circles.js`, G; logic `js/game/city/circles.js`, M)

A circle forms when enough colonists share a tie, is dormant below that, and dissolves after a year below it. A 7-colonist hold has none, so the early game is unchanged.

| Family | A colonist is tied by | Forms at | Example rows | Wants (demand rows) |
|---|---|---|---|---|
| **Guild** | best skill >= 6 in the guild's skills, or the job held most hours | 5 members | Forgebond (smithing, arms), the Chiselry (masonry, carving), Delvers' Lodge (mining), Hearthbound Fellowship (cooking, brewing, farming), Shuttle Guild (weaving, tailoring, tanning), Lampwrights (research, glass, jewels), Wheelwrights' Round (mechanisms, power; after Works) | a guildhall of a quality, a stock target kept, an export ban, a monopoly law, apprentices |
| **Temple** | the colonist's creed (W6.4a), weighted by piety | 4 believers | one per creed row | a temple of a quality, the rite day kept, its tenet law, a priest office |
| **House** | kin (`people/family.js`) of an office holder or the Lord | an office holder with 2+ adult kin | House {surname} | an office for one of theirs, fine rooms, a tomb, a marriage pact |
| **Kin** | the colonist's people, when it is not the founding people | 4 members and >= 10 % of the hold | "the Murrow of {hold}" | their people's need met (damp, sky, heat: G12), their ethic respected, the open-gates law, Moot seats |
| **Watch** | squad member or Marshal | 6 soldiers | the Shieldhall | barracks quality, steel kit, war on the civ that last raided, militia law |
| **Commons** | every adult with no tie above weak | always, at 30 adults | the Commons of {hold} | food variety, rest hours, a low tithe, no forced labour |

Every colonist keeps at most **3 ties** `[circle, strength 1-3]`, recomputed once a day in id order: O(people x circles), about 200 x 25 at the top.

### 5.2 Power and standing

- **Power** (share of the hold, 0-100, normalised daily) = sum of members' `tie strength x weight` (adult 1, office holder 3, artifact maker 2, child 0) + its hall's room tier + renown in a matching domain + Moot seats held.
- **Standing** (-100..+100) per circle: up for demands met, a law it backs in force, its hall improved, a member promoted; down for a demand refused or failed, a law it opposes, a member jailed or exiled, a rival gaining an office. Drifts 10 % a season toward 0.
- **Mood link:** each member gets one aggregate thought, `circle_content` or `circle_aggrieved`, scaled by standing x tie strength (one row, stack capped), so mood cost stays O(people).

### 5.3 Petitions (asked, answered, never on a timer)

- A circle with standing below +20 raises **one** demand at a time, drawn by `hash32(seed, 'circle', id, season)` from its rows that fit (data `circleDemand`: kind make, keep, build, law, office, ban, rite; amount; days; standing weight).
- It arrives as a **petition letter**: **Grant**, **Promise** (counts as granted now, judged at the deadline; a broken promise costs double), or **Refuse**.
- At most 3 petitions are heard a season (`RULES.petitionsPerSeason`); the rest wait, and waiting slowly costs standing.
- Make, keep and ban reuse the mandate machinery (`offices.js makeMandateFor`, `mandateBars`, `noteTradeOut`), so a broken ban is a justice case as today.
- **Let the Steward answer** (a Council setting): the Steward grants what is cheap and refuses what breaks a law, so a player who does not want politics can mostly ignore it.

### 5.4 Rivalries

Data rows `rivalry`: ethic conflicts (Delvers' Lodge against a temple whose creed reveres the deep; Kin circles whose peoples' ethic distance is >= 3 on an axis, extending R4 4.4), interest conflicts (Commons against Houses on the tithe; Hearthbound against the Watch on rations), and zero-sum offices (two Houses). Granting one rival's demand costs the other `rivalry.cost` standing. Rivals' members lose opinion of each other in `social.js`, which feeds brawls.

### 5.5 The Moot and elections

- Opens at **30 adults** (or at 6 adults in a new district, for its own seats). Seats: 12, then 24 at 90 adults, 36 at 180; split by power each Founding Day by largest remainder.
- It votes on law changes in the categories the government lets it touch, the Speaker, and (if the government says so) war declarations and pacts.
- Each circle votes its seats as a bloc by its law stance (data), shifted by standing: an aggrieved circle votes against the hold's proposals half again as often (decided by hash). Normal laws need a majority; Rule laws two thirds. A failed law cannot be proposed again for a season.
- **Bargains:** before a vote, the player may swing one circle by granting a pending petition, promising an office, or giving a gift from stock.
- **Elections:** with a Moot, the Thane becomes **Speaker of the Moot**, chosen yearly by seats from each circle's top-opinion member. Without a Moot `electThane` is unchanged (old saves identical).
- **Districts** (C7): each district sends seats by its adults; its **Reeve** office opens with the district.

### 5.6 Unrest

Hold unrest = sum over circles of `power x max(0, -standing) / 100`.

| Unrest | Effect (deterministic, hash per day) |
|---|---|
| 10 | grumbling thoughts; petitions ask for more |
| 25 | **slowdown:** the angriest circle's members work 15 % slower at their guild's work |
| 40 | **walkout:** its members drop their guild's work types for a day (the letter names circle and cause) |
| 55 | **riot:** vandalism and assault cases (`justice.js reportCrime`), a stockpile looted |
| 70 | **seizure:** the circle takes an office or a hall; a House may raise a **pretender** to the Lord's seat |
| 85 | **secession:** up to 25 % of the hold (that circle's members) leave to join the nearest friendly realm site, never founding a new one; in a city, a district may declare itself apart (it becomes an NPC site of the city's people, and its slot is archived as a ruin) |

Calming: grant demands; a festival (W6.4b); a law it backs; the Order law; a speech by the Speaker (a 1-day verb); or force (the Watch quells: unrest -20, that circle's standing -30, and a grievance cause for its kin civ).

### 5.7 The law book (extends `js/data/laws.js`, G; logic `js/game/city/laws.js`, M)

Laws become rows with `cat`, `options`, `backers`, `opposers`, `effects` and `cooldownDays`. A change is proposed, goes to a Moot vote if the government needs one, and takes force at the next dawn; then a season's cooldown. Old saves: today's single `justice` switch maps to the Order category.

| Category | Options (one active) | Example effects |
|---|---|---|
| **Rule** | Liege-held (default with a liege), Band (founder by opinion; default without), Moot (elected Speaker), Guild Council (seats by guild wealth), Temple Rule (high priest; one creed), Marshal's Rule (martial law) | who proposes and votes; which circles gain seats; pacts with like-ruled civs easier |
| **Order** | Lenient, Standard, Harsh justice; Curfew; Militia duty | sentence offset, crime rate, Watch against Commons standing |
| **Labour** | Free hours, Long shifts, Rest days; Child apprentices; Guild monopoly | work speed, mood, guild power |
| **Faith** | Free faith, Hearth faith (one creed), No shrines | temple standing; other creeds' kin standing |
| **Kin** | Open gates, Kin first, Closed to {people} | migrants by people; kin standing; that people's civ goodwill |
| **Coin** | Free trade, Tariffs, Export bans by guild; Tithe none, tenth or fifth | coins a season, trade goodwill, Commons standing |

A government change needs two thirds in the Moot, a seizure (5.6) or independence (7.4).

### 5.8 Peoples in politics

| People | `circleBias` | `lawLean` (backs) | `typeLean` | City style keys (D) |
|---|---|---|---|---|
| Human | House +1 | Standard justice, Tithe tenth | Fairstead, Charter Town | timber and plaster, banners |
| Thornwake (`sylvari`) | Temple +1 | no felling tenets, Free faith | Shrinehold, Breadhold | living-wood courts open to the sky |
| Deepforge | Guild +1 | Guild monopoly, Long shifts | Deephall, Anvilseat | carved gates, rune lintels |
| Emberkin | Watch +1 | Harsh justice, Militia duty | Bulwark, Anvilseat | basalt and brass, fire bowls |
| Murrow | Kin +1 | Rest days, Kin first | Breadhold, Deephall | round doors, tunnel stalls |
| Tarnfolk | Temple +1 | Free faith, Open gates | Havenhold, Fairstead | pool courts, reed roofs |
| Wendrel | Watch +1 | Free trade | Fairstead, Bulwark | hide awnings, horn standards |
| Lamplost | Kin +1 | Closed gates | Deephall, Lanternhold | lantern halls |
| Kilnfolk | Guild +1 | Long shifts | Anvilseat | kiln brick, ember grates |
| Greyborn | Temple +1 | Lenient justice | Lanternhold, Havenhold | grey stone, quiet cloisters |

These are starting values (C3.1 and C5.1 tune them). Creed tenets give Temple demands and law stances; mixed creeds and peoples create rivalries automatically. A single-people, single-creed hold is calm but has fewer types open. The founding people's civ kind sets the default Rule: `realm` Liege-held, `league` Guild Council, `synod` and `choir` Temple Rule, `clans` Marshal's Rule, others Band.

---

## 6. City types and how they emerge

### 6.1 Emergence

Once a season (with `rollSeason`), M computes a **character score** per type row (`js/data/city/citytypes.js`, G) from five inputs:
1. **Built:** summed value of tagged structures (`civic`, `faith`, `defence`, `trade`, `forge`, `food`, `lore`, `deep`) and room roles of grand quality; signature structures count x3.
2. **People:** shares by people, guild and creed.
3. **Law:** the government and active options.
4. **Renown:** the hold's "known for" domains.
5. **Place:** region facts (river, massif, ember depth, roads, district roles).

A type **holds** when its score is above its threshold and above 1.3 x the next type for 2 seasons (as renown's hysteresis). One primary and at most one secondary; a city's primary is computed over all districts, and each district has its own secondary. There is no menu: the player sees "Your hold is becoming a Fairstead" after one season above threshold, and the Character tab shows the bars.

### 6.2 The types

| Type | Grows from | Signature structures (tech) | Bonuses (no gating) | How the world treats you |
|---|---|---|---|---|
| **Deephall** (great mountain hold) | levels opened, Delvers' Lodge, Deepforge or Murrow majority, stone rooms, deep renown | Great Stair (Hold era), Deep Hall (Crown: lime) | mining +15 %, earlier cave-in warnings, stone room tier +1 | deep civs friendlier; deep beasts drawn more often |
| **Fairstead** (trade city) | trade value, market hall, roads, Free trade or Tariffs | Market Hall (Crown: coinage), Counting House (Crown: coinage) | +1 caravan a year, prices +10 % your way | trade civs offer trade pacts; thieves more interested |
| **Shrinehold** (temple city) | grand temples, Temple Rule or Hearth faith, one creed > 60 % | High Temple (Crown: lawcodes), Pilgrims' Rest (Hold) | festivals +50 % quality, pilgrims, unrest -25 % | same-creed civs ally easier; rival creeds hold grievances |
| **Bulwark** (military stronghold) | walls, towers, keep, Watch power > 25 %, Marshal's Rule or Militia, arms renown, stronghold districts | Keep (Hold), Bastion (Gearwork: fieldworks) | squads train 25 % faster, warning +1 region, lighter levy demands | the liege asks levies of you; enemies besiege rather than raid |
| **Anvilseat** (forge city) | forges, furnaces, power drive, Forgebond power, masterworks | Great Forge (Crown: crucible), Trip-hammer Mill (Works) | metalwork +15 %, artifacts a little likelier | smiths' envoys; caravans buy arms |
| **Breadhold** (granary town) | farms, granaries, mills, Hearthbound power, food renown | Granary Vault (Crown: irrigation), Mill Race (Works: axles) | spoilage -25 %, migrants +1 | famine-struck civs send refugees and ask grain tribute |
| **Lanternhold** (city of learning) | studies, scriptorium, press, Lampwrights, lore renown | Scriptorium (Crown: lawcodes), Printing House (Works: printing) | research +20 %, visiting scholars teach a tech | allies trade lore |
| **Charter Town** (free city) | Moot government, 3+ peoples each >= 15 %, no liege | Moot Hall (Crown: lawcodes), Charter Stone (Hold) | migrants by kin, Kin unrest -30 % | lieges distrust free towns; free towns pact with each other |
| **Havenhold** (refuge) | Open gates, refugees taken, many peoples, hospitals | Hospice (Hold), Refuge Gate (Crown: lime) | refugees arrive with skills | civs whose exiles you shelter hold grievances |

Bonuses are read through one function, `cityMod(s, key)` (M), so each system adds one lookup.

### 6.3 Style is separate from type

The people with the largest share chooses the palette, banners, gates and names (5.8): a Murrow Fairstead is a warren market with tunnel stalls; a Deepforge Bulwark has carved gates. These are art keys `citystyle.{people}.{part}` (D) and name grammar rows (G), not rules. Style changes only when the leading people changes for a full year.

### 6.4 Scale (data rows `scale`, G)

| Scale | Adults (whole city) | Districts allowed | Opens (rank effects, F27) |
|---|---|---|---|
| Hold | < 40 | 1 | today |
| Town | 40-89 | 2 | the Moot's second seat band, Reeves, the Works era, founding districts |
| City | 90-179 | 4 | the Gearwork era, the district chamber of the Moot |
| Great City | 180+ | 6 | Gearwork costs -20 %; envoys from every civ in reach; a sovereign Great City is listed in the World tab's realm list as a power (only in its own realm deltas: G28) |

---

## 7. Diplomacy

### 7.1 The pact ladder (`s.colony.trade.dip.pacts = [[civ, state, since, terms]]`; data `js/data/realm/pacts.js`, G; logic `js/game/colony/pacts.js`, K)

`war` < `truce` < `peace` (default) < `trade` < `defence` < `alliance`, plus `tribute` (one pays the other), `vassal` (they serve you) and `liege` (you serve them; today's liege).

| Pact | Needs | Terms |
|---|---|---|
| Truce | war for 1+ season; either side's war score <= -20 or its levy < 50 % | 2 years, no hosts; breaking it is an oath break (-30 with them, -10 with all) |
| Trade pact | goodwill >= 25, coin axis >= 0 | +1 caravan a year, a road drawn on the World map, no tariffs |
| Defence pact | goodwill >= 40, a shared enemy | each answers the other's war call: their relief host arrives (1.4); your squad leaves on an expedition |
| Alliance | goodwill >= 60, ethic distance <= 10 | shared wars, lore trade, marriage pacts |
| Tribute | a lost war or a peace price | goods or coins each season, read as a recurring demand row |
| Vassal | you are Town scale or a Bulwark; a site of size <= 2 within 8 travel days with goodwill >= 30, or beaten in war | tribute each season, a levy on call, its raids stop; **loyalty** falls when your Watch is weak or you lose a war; at 0 it breaks away |
| Liege | today's default | tithe, levies, the Lord; independence (7.4) |

NPC civs use the same ladder in the realm tick (L): after a won battle they prefer tribute or vassalage over taking the site (2.2), which keeps the map sparse.

### 7.2 Wars: causes, goals, score

- **Causes:** an oath broken, offence ladder step 3 (exists), kin mistreated (a Kin circle exiled), a site taken, a refused tithe, a claim on a district region, a slighted marriage.
- **A civ declares war on the hold** at the season tick when `hostility = (ethic distance x 2) + grievances + (your known wealth and fame against their strength) + digging under their side (diplomacy tile hook) - goodwill` passes a data threshold. This is the same world model the arrivals ladder reads (1.4).
- **War goals** (data `wargoal`): Humble (tribute), Take site (a region next to a district), Free kin, Break the liege, Avenge (a slain figure).
- **War score** (-100..+100): raids repelled +10, a siege broken +25, a figure captured +15, an expedition won +10 to +20, a district overrun -25, a squad lost -10. At +50 the enemy offers terms; at -50 you are offered terms (letters with choices: accept, counter with tribute, refuse).

### 7.3 Envoys, embassies, lore

- **Embassy** (room role): a civ with an embassy keeps an envoy in the hold; goodwill drifts +2 a season; its demands come earlier and softer.
- **Lore trade:** an allied or trade-pact civ whose people know a tech (`ancestries.js knows`, new, neutral default) sells a manuscript (a research discount) or sends a scholar who halves one tech's cost. Sheltered peoples bring knowledge too (Kilnfolk migrants: glass half price).

### 7.4 Independence

A hold with a liege may **declare itself free** when it is Town scale and its Watch strength is at least the liege's estimated raid size (shown). The government holder (or the Moot) must agree. Result: war with the liege, goal Break the liege. A won war makes the hold sovereign: the liege role is cleared, the Lord stays or leaves by House politics. No victory screen.

### 7.5 Marriage pacts

A House circle can marry a member to a civ figure (`figures.js`): +15 goodwill, the House gains power, the figure arrives as a colonist. A widowed or slighted figure is a war cause.

### 7.6 Expeditions

From World > a site > **Send a squad** (3-8 soldiers, supplies from stock): Raid (loot, war score), Rescue (kin captives), Escort (a caravan; trade goodwill), Hunt (a beast; a history entry), Demand tribute (from a weaker neighbour). The squad walks off the map edge facing the site and is gone `travel days x 2`. On return, `hash32` decides the outcome band from `squad strength x gear x skill` against the site's defence; losses, loot and a letter follow. A squad away counts as absent for raids at home.

---

## 8. Technology and mechanics

### 8.1 Eras

| Era | Opens with | Theme |
|---|---|---|
| Kindling, Hearth, Hold | today | survive, craft, defend |
| **Crown** (exists, empty) | Hold tier | civic: coin, law codes, aqueducts, crucible steel |
| **Works** (new) | scale Town **or** Crownhold tier | power drive, glass and alchemy, printing |
| **Gearwork** (new) | scale City | automation, lifts, engines, siege engines |

Era rows gain an optional `scale` field. Discovery stays event-driven where it fits (`discover`): `blasting` is half price after a cave-in, `alchemy` after a vial is found, `steam` after a water wheel has run for a year.

### 8.2 New techs (appended after the last existing row; positional bitset)

| Era | id: name (cost) | Unlocks | System |
|---|---|---|---|
| Crown | `coinage`: Coinage (400) | mint (ingots -> coins), Market Hall, Counting House | `trade.js`: coins pay tribute and tithe at full value |
| Crown | `lawcodes`: Law codes (350) | court hall, Moot Hall, Scriptorium, High Temple | laws: Order and Labour categories |
| Crown | `guildcharters`: Guild charters (300) | guildhall tiers, apprentice bench | circles: guild halls count double |
| Crown | `aqueducts`: Aqueducts (450) | aqueduct span (water across a gap), cistern, channel gate | `fluids.js`: a fluid-passable span over air |
| Crown | `irrigation`: Irrigation (300) | ditch, sluice, Granary Vault | a farm tile within 3 of a wet ditch +20 % yield, no drought loss |
| Crown | `sanitation`: Sanitation (350) | cesspit, sewer channel, bathhouse | air sim: foul air -1 near a sewer; illness down |
| Crown | `crucible`: Crucible steel (600) | crucible furnace, crucible steel, Great Forge | metallurgy tier 4 |
| Crown | `lime`: Lime mortar (250) | lime kiln, mortared walls (hp +50 %), Deep Hall, Refuge Gate | materials |
| Works | `axles`: Axles and gears (400) | axle, gearbox, millstone drive, Mill Race | power (8.4) |
| Works | `treadwheel`: Treadwheels (200) | treadwheel (a colonist or ox walks it) | power |
| Works | `triphammer`: Trip hammers (350) | trip hammer, powered bellows, Trip-hammer Mill | forge +30 % when powered |
| Works | `sawmill`: Sawmill (300) | powered saw: planks x2 | power consumer |
| Works | `lenses`: Lenses (350) | lens grinder, spyglass (tower watch +1 region), lens lantern | light radius, watch radius |
| Works | `alchemy`: Alchemy (500) | alchemist's bench: acids, saltpetre, quicklime, dyes | recipes |
| Works | `blasting`: Blasting powder (550) | blast charge: digs 3 x 3 rock at once | deep noise +20 (1.2); no firearms (H28) |
| Works | `printing`: Printing (450) | press (paper -> books), school, Printing House | research +10 % per library tier; children learn |
| Works | `broadsheets`: Broadsheets (250) | news board | unrest -10 % in reach; fame spreads faster |
| Works | `brass`: Brass and bells (300) | brass, clock tower | schedule bonus, alarm reach |
| Gearwork | `linkage`: Linkage (450) | rod line, repeater, counter, water clock | one lever drives up to 8 targets; timed gates |
| Gearwork | `hoists`: Hoists (400) | powered hoist: 10 stacks between levels | `haul.js`: a fast vertical link |
| Gearwork | `cartways`: Cartways (350) | powered winch on cart tracks (W6.6); cartway roads between districts | logistics |
| Gearwork | `steam`: Steam engines (800) | boiler (fuel + water -> 4 x a wheel) | power; a neglected boiler bursts (cause: neglect) |
| Gearwork | `pumpworks`: Pump stacks (400) | screw pump stack (1 level per pump) | `fluids.js` |
| Gearwork | `siegeengines`: Siege engines (600) | stonethrower, bolt battery, siege workshop | defence; expedition strength |
| Gearwork | `fieldworks`: Field fortification (350) | earthwork, sally port, murder hole, Bastion | Bulwark score; stronghold defence |
| Gearwork | `emberforge`: Ember forging (900) | ember furnace on the ember layer: ember-iron | metallurgy tier 5; heat hazards |

### 8.3 Metallurgy

Copper and tin -> bronze (Hearth) -> iron (bloomery) -> steel (Hold) -> **crucible steel** (Crown: +15 % armour and edge over steel) -> **ember-iron** (Gearwork: heat-proof, glows). Two `material` rows and their item variants, appended in order.

### 8.4 The power drive (`js/game/world/power.js`, B)

- **Sources:** water wheel 10 (on a flowing river edge; scales with flow), windmill 6 (open sky; x the climate's wind), treadwheel 4 (a worker or ox), boiler 40 (fuel and water each hour).
- **Carriers:** axle (straight), gearbox (turns, joins levels).
- **Consumers:** trip hammer 8, powered bellows 4, millstone 6, saw 6, pump 5, hoist 10, cart winch 8.
- **Cost:** union-find over power structures, rebuilt only when one is built, broken or a source changes state (wind and flow once a game hour). At most 1,000 power parts: under 1 ms. Networks are runtime, rebuilt on load.
- **Overload:** needs > makes slows every consumer in the network pro rata; a boiler over pressure with no worker becomes a blast incident with the cause "neglect".
- **Old saves:** the 25 % "benches within 6 tiles of a wheel" rule stays for any bench not in a network.

### 8.5 Automation (extends `world/mechanisms.js`, B)

Rod lines carry a signal (no power); one lever links to up to 8 targets; a repeater and a water clock pulse at set hours; a counter counts plate presses (traps, airlocks). Data: `link: { in, out, delay }` on structure rows.

### 8.6 Civic mechanics for big cities

- **Treasury and tithe:** coins (Crown) collect in the treasury from the Tithe law and markets; they pay tribute, guild wages (a Guild Council demand) and road projects.
- **Service reach:** wells, temples, watch posts and news boards have a reach in tiles; a home outside the reach of a well, a temple of its creed or a watch post gives its people a small thought and raises crime. The Rooms overlay (R4 G24) gains a **Reach** mode.
- **Housing quality bands:** the migrant wave is sized partly by free beds of a quality its people accept (Houses want fine rooms; Murrow want snug ones).

---

## 9. UI on a phone

Rules from R4 hold: the bottom bar is **Build | Mark | People | Hold | World**; sheets have two detents and never stack (sub-screens push with a breadcrumb); text >= 14 px; targets >= 44 pt; landscape sheets take 45-50 % of the width. New tabs sit in a horizontally scrolling chip row at the top of the sheet. Wireframes are portrait at 390 pt.

### 9.1 Where things live

| Sheet | New tabs or rows | Stage |
|---|---|---|
| Hold | **Threats**, **Council** (circles, petitions, Moot, laws), **Character** (types, scale) | C1, C3, C5 |
| World | **On the roads**, **Pacts**, **Districts**, a site's **Send a squad** | C1, C6, C7 |
| Settings | **Threats** (switches, caps, show thresholds) | C1 |
| Region card | hold size, "Who can reach this site" | C1, C2 |
| Letters | petition, vote result, pact offer, terms, expedition return, district alert | C3-C7 |
| HUD | the city chip (district name, tap = Districts) when a city has 2+ districts | C7 |

### 9.2 Hold > Threats

```text
+------------------------------------+
| Hold > Threats                ? x  |
| [Overview][Stock][Council][Threats]|
|------------------------------------|
| WHAT THE WORLD KNOWS OF US         |
| Ashfang Clans          Raiding  >  |
|  heard: 41 people, 38,000 wealth   |
|  next: siege at 40 people or       |
|  60,000 wealth (2 raids done)      |
| Gutter band            Probing  >  |
| Hearthwatch (liege)   Watching  >  |
|------------------------------------|
| OUR STANDING                       |
| Wealth 52,000   Exported 12,000    |
| People 38       Fame: Known (34)   |
| Deep noise: low  Wild anger: calm  |
|------------------------------------|
| [ Threat settings              > ] |
+------------------------------------+
```

### 9.3 World > On the roads

```text
+------------------------------------+
| World > On the roads          ? x  |
|------------------------------------|
| (!) Ashfang raiding party   3 days |
|  from Cinderholt, led by Varra     |
|  Why: your wealth, reported by     |
|  their trader in Ashfall           |
|  [ Show on map ]                   |
|------------------------------------|
|     Hearthwatch caravan     5 days |
|  from Brightwater, 2 wagons        |
|------------------------------------|
|     Migrants (6)            8 days |
|  Human 4, Murrow 2 - beds: 3 free  |
+------------------------------------+
```

A row is 64 pt; the warning icon is drawn pixel art, not an emoji.

### 9.4 Hold > Council

```text
+------------------------------------+
| Hold > Council                ? x  |
| [Circles][Petitions 2][Moot][Laws] |
|------------------------------------|
| Unrest  [####------]  32 slowdown  |
|------------------------------------|
| Forgebond (guild)   power 22      |
|  standing -18  aggrieved       >   |
|  wants: a guildhall, fine          |
| Commons              power 31      |
|  standing +12  content         >   |
| the Murrow of Ashby  power 14      |
|  standing -40  angry           >   |
|  rival: Shieldhall                 |
|------------------------------------|
| [x] Let the Steward answer         |
+------------------------------------+
```

### 9.5 A petition letter (medium detent)

```text
+------------------------------------+
| Petition - the Murrow of Ashby     |
|------------------------------------|
| "Our burrows are dry as bone. We   |
|  ask for two damp rooms by Thaw."  |
|  Standing -40, power 14            |
|  If granted: Murrow +25,           |
|  Delvers' Lodge -10 (rivals)       |
|------------------------------------|
| [ Grant ] [ Promise ] [ Refuse ]   |
|  Petitions heard this season: 2/3  |
+------------------------------------+
```

### 9.6 Moot vote

```text
+------------------------------------+
| Council > Moot > Propose      < x  |
|------------------------------------|
| Law: Coin - Tithe a tenth -> none  |
| For      Commons 9  Murrow 3   =12 |
| Against  Houses 5  Forgebond 4 =9 |
| Unsure   Shieldhall 3              |
| Needs a majority of 24: 13         |
|------------------------------------|
| Win them over:                     |
| [ Grant Shieldhall's petition ]    |
| [ Gift: 40 steel to Shieldhall ]   |
|------------------------------------|
| [        Call the vote        ]    |
+------------------------------------+
```

### 9.7 Hold > Character

```text
+------------------------------------+
| Hold > Character              ? x  |
|------------------------------------|
| Scale: Town (62 adults)            |
|  City at 90 adults                 |
|------------------------------------|
| Becoming: Fairstead                |
|  [########--] holds in 1 season    |
| Second: Deephall [#####-----]      |
| Bulwark          [###-------]      |
|------------------------------------|
| Fairstead grows from: trade,       |
|  Market Hall, roads, Free trade.   |
| Signature: Market Hall [built]     |
|            Counting House [ ]      |
+------------------------------------+
```

### 9.8 World > Pacts and terms

```text
+------------------------------------+
| World > Pacts                 ? x  |
|------------------------------------|
| Hearthwatch   LIEGE    tithe 1/10  |
|  [ Declare ourselves free...  ]    |
| Greywater     TRADE    since Y12   |
| Ashfang       WAR      score +34   |
|  goal: Humble them (tribute)       |
|  [ Offer terms ] [ Send a squad ]  |
| Fenmoor hamlet VASSAL loyalty 61   |
|------------------------------------|
| Offers waiting: 1              >   |
+------------------------------------+
```

### 9.9 World > Districts and the travel card

```text
+------------------------------------+
| World > Districts             ? x  |
|------------------------------------|
| Crown Ward (here)    142 people    |
| Quarry Ward          61   (!) raid |
|  stone +120/day   food -8/day      |
|  [ Go there ]  [ Flows ]           |
| Pass Keep (stronghold) 14 people   |
|  garrison 9, walls 2               |
|  [ Go there ]                      |
|------------------------------------|
| [ + Found a district...        ]   |
+------------------------------------+

 travel card (full screen, 0.3-0.6 s):
 +----------------------------------+
 |   ~ road art, district banner ~  |
 |   To Quarry Ward - 1 day by road |
 |   Since you left: +2 people,     |
 |   stone +2,400, one raid held    |
 +----------------------------------+
```

### 9.10 Landscape and accessibility

- Landscape: the sheet takes the left 48 % at full height; the map keeps the selection (a district, a host token) in view.
- Every new list over 60 rows is virtualised; every bar has a text value; colour is never the only signal (stage words beside the ladder colour).
- New strings go through `t(key)` (R4 G25).

---

## 10. Saves and migration

### 10.1 What is new in the save

| Where | Field | Size | Stage |
|---|---|---|---|
| ENTITIES | `st.v` 2, `st.know`, `st.civ` | 0.2-1 KB | C1 |
| ENTITIES | `realm.tv` 2, `realm.params.settle`, `activity` | 20 B | C1 |
| ENTITIES | `rules` (sim rules version: 1 legacy, 2 scale) | 1 B | C2 |
| ENTITIES | colonists in a compact positional encoding | -40 % per colonist | C2 (v6) |
| ENTITIES | `colony.polity` (`v`, circles, packed ties, laws, gov, moot, unrest, petitions, promises) | 0.5-4 KB | C3 (lazy at 30 adults or a law change) |
| ENTITIES | `colony.city` (`v`, type, second, scores, scale) | 100 B | C5 (lazy) |
| ENTITIES | `colony.trade.dip.pacts`, war records, expeditions away | 0.2-1 KB | C6 (lazy) |
| ENTITIES | `cityId`, `districtId`, `colony.cityOut` (outbox, 4.2) | 10 B + outbox | C7 |
| RUNTIME | power networks | rebuilt on load, not saved | C8 |
| IndexedDB | store `city` (key `cityId`) | 2-10 KB | C7 |

### 10.2 Versions and migrations

- **State v6** (C2.5, `js/game/core/migrate6.js`, A): re-key `s.rel` to `PAIR_SPAN` 2^16; widen jobs `KEY` spans to 2^24 and remap saved job targets, claims and unreach keys (`schema.js mapKey` already finds them); compact colonist encoding. Pure and byte-checked: decode(encode(v5 state)) equals the v5 state field by field.
- **Sub-record migrations** run after the state chain, each idempotent:
  - `st.v` 1 -> 2 (1.6) when `ARRIVALS` is on;
  - `realm.tv` 1 -> 2 (2.2);
  - `rules` 1 -> 2 when `SCALE2` is on: caps move to `CAPS2`, backoff and amortisation start next dawn;
  - `polity`, `city`, `pacts` created lazily on first need.
- **IndexedDB v4** (C7.1): `onupgradeneeded` only adds the `city` store.
- **EC3** stays `formatVersion` 3. `flags` bit 2 = CITY bundle: the export of a city holds the city record, every district's blob and pristine, and the realm record once.
- **Import:** v4, v5 and v6 `EC3`, plus `EC2` through the chain. A file with bit 2 restores the whole city into free slots (one slot); a file without it is one hold as today.
- **Old builds:** a v6 file is refused with "Made by a newer version of the game".

### 10.3 Old holds, step by step

- A v5 hold from W7 loads as a city of one district (no city record), with `st.v` 2 and `realm.tv` 2 after C1, and `rules` 2 after C2.
- Its first arrival under the new rules comes no earlier than the next season (1.6).
- Its caps rise to 150/200 only after `rules` 2; a "What is new" card names the change.
- Circles form at its next dawn if it has 30 adults: they start at standing 0, with no petition in the first season.
- City type is scored from the next season; its first type can hold after 2 seasons, like a new hold's.

### 10.4 Checks (`tools/tests/migrate6.test.mjs`, `migrate-st.test.mjs`)

Fixtures: W7's `v5-w7-day120`, `v5-w7-siege` and `v5-w7-noworld` (taken in C1.1); C2.10 adds `v6-c2-pop150`; C7.9 adds `v6-c7-city3`.
- **Local state untouched:** every L layer and the pristine CRCs byte-identical through each migration.
- **Determinism:** load, migrate, continue 2 game days, save, reload and continue gives identical hashes in Node and Chromium.
- **No instant threat:** no hostile arrival within the season of migration.
- **Mood:** no colonist's mood moves by more than 5 within one game hour from a migration alone.
- **Bot:** `colonybot --fixture=v5-w7-day120 --days=60` within 10 % of the W7 report on survival and idle share.

---

## 11. Performance budgets (new rows; R3 6 and R4 10 stand)

| Item | Budget (A15) | Desktop gate | Notes |
|---|---|---|---|
| Sim per frame at 3x, 200 people | <= 4 ms (2 ticks a frame when busy) | hard: tick mean < 0.8 ms, p95 < 1.8 ms; stretch: < 0.55 / 1.2 ms (`pop200`, 128 and 192) | today 2.43 ms mean; projection 0.75-0.8 ms (3.3); over 4 ms, auto 2 ticks a frame ("3x (busy)") |
| Midnight tick, 200 people | <= 20 ms | < 8 ms | C2.0 warm: 384-427 ms desktop at 200 (social 361-391, other 14-28: perks-earn 7.7, blight 5.4, mood 4.6, fog 4.4); needs 3.3 #1 and #1b |
| Arrivals planner | <= 2 ms, once a season | < 0.8 ms | <= 16 civs, cached travel fields |
| Host tokens on the World map | <= 0.2 ms a frame | | drawn only while the World tab is open |
| Circles daily step | <= 1.2 ms at 200 people | < 0.5 ms | ties, power, standing |
| Moot vote, city type score | <= 1 ms each | < 0.4 ms | on demand or seasonal |
| Abstract districts | <= 0.5 ms per game hour for 5 districts | < 0.25 ms | 20-50 µs each desktop |
| District switch | <= 600 ms behind the travel card (estimate) | < 250 ms | not measured: load 150-400 ms is an estimate from inflate (3 ms on the owner's phone) + `initRuntime` + region labels; C7.3 measures it first and amends this row |
| Power network rebuild | <= 1 ms at 1,000 parts | < 0.4 ms | on change only |
| Founding Large / Huge | <= 1 s / 1.5 s, chunked, no frame > 50 ms | warm median < 400 / < 600 ms (C2.0: 242-263 / 391-416 ms) | progress card; 3.1 |
| Snapshot | <= 10 ms at 192 | < 4 ms | C2.0 warm desktop at 200 people: 10.3 / 10.8 / 12.0 ms at 128 / 160 / 192 (cold was 29-41 ms); dirty-cluster bitmap + compact colonists still needed for < 4 ms |
| Typed arrays | 24 MB (Standard, Large); 32 MB (Huge) | | amends R3 6.1 |
| Portrait cache | <= 5 MB at 200 people | | LRU past 120 |
| Slot blob, 200 people, day 300 | < 150 KB | | deflate |
| Quick-save (sync, pagehide), 200 people | < 200 KB, write < 8 ms | | today 377 KB (RLE); stays synchronous (3.3 #7) |
| City export, 6 districts | <= 1.5 MB | | bundle (10.2) |
| IndexedDB total, one 6-district city | <= 2 MB | | 6 blobs + 6 pristines + city + realm |
| Lists in sheets | first paint of the medium detent in 1 frame | | virtualised past 60 rows |

**Battery:** abstract districts tick only when the live clock crosses an hour; the World map draws host tokens only while it is open; a paused game runs no abstract tick.

---

## 12. Build plan

### 12.1 Ground rules (amend R4 12.1)

- **Steps** list Owns (the only files written), Depends, Builds, Test (command plus gate), Oracle and Size (S, M, L). Workstreams A-L as R4, plus **M, the city** (H32). (new) marks a file that does not exist yet; a test, tool flag or scene named in Test that does not exist yet is part of the step's Owns.
- **Start:** C1 starts when `--stage=w7` is green and v0.5.0 is deployed. `tools/gate.mjs STAGES` gains `c1` ... `c10` after `w7` (J, in C1.1).
- **Dark merges:** each flag of H31 stays `false` until its stage's last step. Debug URLs turn one on for tests and the bench only.
- **The legacy-hash rule:** until a step declares a **re-baseline**, bot seeds 1-5 and the three W7 fixtures continued 2 days give hashes **identical** to `tools/out/baseline-w7.json`. Only these steps re-baseline: **C1.9** (arrivals, realm tv 2), **C2.10** (rules 2), **C3.8** (circles), **C5.6** (type bonuses), **C6.8** (pacts in the realm tick), **C8.8** (power) and **C9.7** (Gearwork). Each writes `tools/out/baseline-cN.json`.
- **Single writers unchanged:** `commands.js` and `schema.js` (A), `balance.js` (G), `css/style.css` (I), `js/data/realm/*` (G), `js/game/realm/*` (L). New: `js/data/city/*` (G), `js/game/city/*` (M). A step that needs a change in a file it does not own lists it as a request; the writer lands it as an S step the same day.
- **`sw.js`** is still written only by `node tools/check-sw.mjs --write`.
- **Parallel:** each stage names at least two steps that run at the same time on disjoint files. C2.0-C2.4 (engine) may start on the first day of C1: their files do not overlap with C1's.

### 12.2 Stage C1: the world decides (v0.5.1)

**Playable result:** the storyteller is gone. Migrants, caravans, envoys, thieves, raids, sieges and beasts come from places on the World map, along roads, for reasons shown in their letters and on **On the roads**. Disasters come from the sim. The Threats tab shows each civ's ladder and what it knows of you. New worlds are sparse, and every world holds much stiller after embark. Difficulty is thresholds and switches.

**Parallel:** C1.2 (L) with C1.3 (H); C1.4a with C1.5 (disjoint H and G files); C1.7 (I) once C1.3's API is merged.

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C1.1 Fixtures and stage** (J) | `tools/gate.mjs` (stages `c1`-`c10`); `tools/fixtures/v5-w7-day120.ecsave`, `v5-w7-siege.ecsave`, `v5-w7-noworld.ecsave` and sidecars; `tools/tests/fixtures-v5.test.mjs` (new) | v0.5.0 | fixtures via `capture-fixture.mjs`; the W7 bot report `tools/out/w7.json` | `node tools/gate.mjs --stage=w7 && node --test tools/tests/fixtures-v5.test.mjs` | sidecar hashes produced by v0.5.0 itself | S |
| **C1.2 Sparse worlds, quiet ticks** (L; G data) | L `js/game/realm/history.js`, `civs.js`, `tick.js`; G `js/data/realm/civkinds.js`, `params.js` (`REALM_GEN.version` 2, `settle`, `activity`); `tools/tests/realm-spread.test.mjs` (new) | C1.1 | 2.1 and 2.2 (tv 2 behind `s.realm.tv`) | `node --test tools/tests/realm-spread.test.mjs tools/tests/realm-gen.test.mjs` | v1 records regenerate CRC-identical; 200 v2 seeds: median living sites <= 60 % of v1, claimed land <= 40 %, per-civ caps hold; tv 2 over 20 years on 50 seeds: <= 1 owner change per 2 years within 12 regions, no civ > 20 %; tv 1 ticks identical | L |
| **C1.3 The report and the ladder** (H; K request C1.3a: exported-value getter in `trade.js`) | H `js/game/threat/know.js`, `ladder.js` (both new); `tools/tests/know.test.mjs` (new) | C1.1 | 1.2, levy and ladder of 1.4 | `node --test tools/tests/know.test.mjs` | `know` changes only when a carrier leaves (scene: a caravan arrives, the hold doubles its wealth, the report is unchanged until the caravan leaves); levy equals the formula on 20 random realms; ladder stages monotone in thresholds | M |
| **C1.4a Planner and civ hosts** (H; G data) | H `js/game/threat/arrivals.js` (new), `storyteller.js` (runs only for `st.v < 2`), `raidplan.js` (no floor at `st.v 2`), `causes.js`; G `js/data/arrivals.js` (new: `arrival`, `DIFFICULTY`, `FAME`, calendar rows), `ancestries.js` (`tradeSeason`, `envoySeason`, neutral default); `tools/tests/arrivals.test.mjs` (new) | C1.3 | 1.3; the thieves, raid, siege and great-siege rows of 1.4; 1.6 rows | `node --test tools/tests/arrivals.test.mjs tools/tests/causes.test.mjs && node tools/validate-data.mjs` | each civ rule fires exactly when its condition holds (property test, 1,000 random states); an island gets no surface host; no entry without `src`, `path` and `why`; seasonal ceiling holds; planner hash equal in Node and Chromium | L |
| **C1.4b Peaceful, beast and wild sources** (H; K requests: `caravans.js` and `visitors.js` take a planner entry) | H `arrivals.js` (sources), `threat/beasts/*`; `tools/tests/arrivals-sources.test.mjs` (new) | C1.4a | the migrant, refugee, caravan, envoy, world-beast, deep-beast, cavern, hollow, wildlife, relief and pilgrim rows of 1.4 (the last two as dormant rows until C5 and C6) | `node --test tools/tests/arrivals-sources.test.mjs` | waves 1-2 have fixed sizes and later waves follow the size formula on reported values only; caravans come in their people's `tradeSeason`; a beast never comes inside its period; a hostile pack only above wild anger | M |
| **C1.5 Disasters and boons from the sim** (H; G rows) | H `js/game/threat/incidents.js`, `events2.js`; G `js/data/incidents.js` (`src` on every row), `starts.js` (text); `tools/tests/incidents-src.test.mjs` (new) | C1.1 | 1.5 | `node --test tools/tests/incidents-src.test.mjs && node tools/validate-data.mjs` | every row has a `src`; in unit scenes each disaster fires only when its sim condition holds and never otherwise over 300 days; migrants come only as waves | M |
| **C1.6 Old saves and difficulty mapping** (H; A hook) | H `js/game/threat/migrate-st.js` (new); A `js/game/core/state.js` (sub-record migration list); `tools/tests/migrate-st.test.mjs` (new) | C1.4b | 1.6 "Old saves" | `node --test tools/tests/migrate-st.test.mjs` | on the 3 fixtures: queued entries finish, no new host in the migration season, `long_night` maps to Hard, the noworld fixture uses legacy roles; determinism check of 10.4 | M |
| **C1.7 Threats, On the roads, settings, Create world** (I) | `js/ui/threatsheet.js` (new), `threatui.js`, `worldui.js`, `embark.js`, `regioncard.js`, `settingsui.js`, `strings-en.js` | C1.3 (API), C1.2 (fields) | 1.7, 9.2, 9.3; the Settlement and World activity segments | `node tools/ui-phone.mjs --flows=arrivals,worlds` | every host on the road shows home, days and why within 2 taps of the map; Threats reachable in 2 taps; switches toggle in 1 tap; 44 pt and 14 px at 8 viewports | M |
| **C1.8 Bot and pacing** (J) | `tools/colonybot.mjs` policy; `tools/arrivals-report.mjs` (new) | C1.4a-C1.6 | a 300-day soak, 5 seeds x 4 difficulties; retuned numbers written into 1.4 | `node tools/arrivals-report.mjs --seeds=1-5 --days=300` | Steadfast, untainted region: no hostile host before day 10; survival on Warden within 10 % of `w7.json`; host points track known wealth (Spearman >= 0.6); 0 hosts with no path | M |
| **C1.9 Gate c1** (J; A flips `ARRIVALS`) | `tools/gate.mjs`; A `flags.js` | C1.1-C1.8 | the switch; **re-baseline** `baseline-c1.json` | `node tools/gate.mjs --stage=c1` | determinism scenes, fixtures and flows green; deploys v0.5.1 | S |

### 12.3 Stage C2: bigger holds (v0.5.2)

**Playable result:** found a Large (160) or Huge (192) hold; populations grow to 150 and up to 200, with migrant waves sized by what the world knows of you; 3x stays smooth ("3x (busy)" when it must). A 40-person hold runs faster than before.

**Parallel:** C2.1 (F) with C2.2 (E) with C2.3 (B); C2.6 (A saves) with C2.7 (B mapgen). C2.0 runs first (one day).

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C2.0 Warm measurements** (J) | `tools/bench.mjs` (`--scene=sizes`: warm median of 5 `generateWorld3` and `snapshot` runs at 128, 160, 192; midnight-system profile at 200) | v0.5.0 | the numbers 3.1 and 11 mark provisional | `node tools/bench.mjs --scene=sizes` | one process, no other load; writes `tools/out/c2-sizes.json`; J amends 3.1 and 11 before C2.7 starts | S |
| **C2.1 Social loops and daily stagger** (F; K requests for daily K systems) | `js/game/people/social.js`, `seizures.js`, `family.js`; `tools/tests/social-scale.test.mjs` (new) | C2.0 | 3.3 #1, #1b (stagger behind `rules 2`) | `node --test tools/tests/social-scale.test.mjs` | lovers chosen equal brute force on 500 random states; legacy hashes identical at `rules 1`; `socialSystem` < 3 ms and the whole midnight tick < 8 ms at 200 desktop at `rules 2` | M |
| **C2.2 Job board and giver skip** (E) | `js/game/work/think.js`, `windex.js`, `givers/*`; `tools/tests/jobboard.test.mjs` (new) | v0.5.0 | 3.3 #2, and #3 behind `s.rules >= 2` | `node --test tools/tests/jobboard.test.mjs` | at `rules 1` hashes identical; at `rules 2` thinks per tick <= 0.5 at 200 people; no posted job waits more than 600 ticks with an idle able worker in reach | M |
| **C2.3 Fog skip** (B) | `js/game/world/fog.js`; `tools/tests/fog-skip.test.mjs` (new) | v0.5.0 | 3.3 #4 | `node --test tools/tests/fog-skip.test.mjs` | the explored mask equals the unskipped run tile for tile over 30 days; fog time < 10 % of today in the settled scene | S |
| **C2.4 Amortised needs and mood** (F; K wealth stride) | F `needs.js`, `mood.js`, `joy.js`; K `colony/wealth.js` | C2.1 | 3.3 #5 behind `rules 2` | `node --test tools/tests/needs.test.mjs tools/tests/amortise.test.mjs` | `rules 1` identical; `rules 2`: each colonist's needs within 1 point of the per-tick run at every dawn for 30 days | M |
| **C2.5 State v6** (A; F, E requests for constants) | `js/game/core/schema.js` (`STATE_VERSION` 6), `state.js`, `migrate6.js` (new), `commands.js` (`colIds` 200); `tools/tests/migrate6.test.mjs` (new) | C2.1, C2.2 | 3.3 #6, 10.2 | `node --test tools/tests/migrate6.test.mjs tools/tests/fields-tile.test.mjs` | v5 fixtures migrate with every relation, claim and job target preserved; ids up to 60,000 never collide | M |
| **C2.6 Saves** (A) | `js/game/save/rtsave.js`, `colonysave.js`, `pristine.js`, `codec.js`, `slots.js`, `lz.js` (new, only if needed) | C2.5 | 3.3 #7 | `node tools/persist.mjs && node --test tools/tests/save-size.test.mjs` | the pagehide save stays synchronous (no `await` on its path; test stubs `CompressionStream` to never resolve and the save still lands); sync quick-save < 200 KB and blob < 150 KB at 200 people, day 300 (soak save); snapshot < 4 ms desktop at 192; v5 RLE quick-saves still load | M |
| **C2.7 Large and Huge holds** (B; A `setup.js`; I `regioncard.js`) | B `js/game/world/mapgen3.js` (chunked), `js/data/worldgen.js` (size rows); A `setup.js`; I `regioncard.js` | C2.3 | 3.1 | `node --test tools/tests/hold-sizes.test.mjs && node tools/check-mapgen.mjs --sizes=160,192` | guarantees pass at 160 and 192 for 12 biomes x 10 seeds; Standard hashes identical; no generation frame > 50 ms; total founding within the C2.0 rows | M |
| **C2.8 Caps, waves and the busy throttle** (G `balance.js CAPS2`; H waves; F family; K visitors; A loop) | G `balance.js`; H `arrivals.js` (wave sizes); F `family.js`; K `visitors.js`; A `js/game/core/sim.js` (busy throttle) | C2.4, C1.9 | 3.2 | `node --test tools/tests/caps.test.mjs` | `rules 1` keeps 30/40; `rules 2` waves stop at the population cap; births stop at the strict cap; throttle is frame-only (hash equal at 3x and 2x) | M |
| **C2.9 Big lists** (I) | `js/ui/peopleui.js`, `military.js`, `list.js` (new: virtual list) | C2.5 | 3.3 #9 | `node tools/ui-phone.mjs --flows=pop200` | People sheet opens in 1 frame with 200 colonists; scroll at 60 fps on the desktop proxy | S |
| **C2.10 Bench and gate c2** (J; A flips `SCALE2`) | `tools/bench.mjs` (`pop200`), `tools/gate.mjs`; fixture `v6-c2-pop150`; A `flags.js` | C2.0-C2.9 | 3.3 gate rows; **re-baseline** `baseline-c2.json` | `node tools/gate.mjs --stage=c2` | 11 rows for population; 300-day soak at 150 people; deploys v0.5.2 | M |

### 12.4 Stage C3: inner politics (v0.5.3)

**Playable result:** at 30 adults, guilds, temples, houses, kin communities, the Watch and the Commons form from your people. They petition; you grant, promise or refuse. A law book with six categories; a Moot that votes and elects a Speaker; unrest that can slow, strike, riot, seize an office or leave.

**Parallel:** C3.3 (petitions) with C3.4 (laws); C3.7 (UI) with C3.6 (unrest).

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C3.1 Tables** (G) | `js/data/city/circles.js` (new: `circle`, `circleDemand`, `rivalry`), `js/data/laws.js` (law rows, categories; old exports kept), `thoughts.js`, `ancestries.js` (`circleBias`, `lawLean`, neutral), `js/data/index.js`, `schema.js` | C2.10 | 5.1, 5.3, 5.4, 5.7, 5.8 rows | `node tools/validate-data.mjs` | every demand kind has a judge; every law option has backers or opposers; legacy hashes identical | M |
| **C3.2 Circles** (M) | `js/game/city/circles.js`, `index.js` (new); `tools/tests/circles.test.mjs` (new) | C3.1 | 5.1, 5.2, 5.4 | `node --test tools/tests/circles.test.mjs` | a 7-person hold has 0 circles; ties deterministic and <= 3 each; power sums to 100; daily step < 0.5 ms desktop at 200 | M |
| **C3.3 Petitions** (M; K request C3.3a: `offices.js` exports for mandates) | `js/game/city/petitions.js` (new); `tools/tests/petitions.test.mjs` (new) | C3.2 | 5.3 | `node --test tools/tests/petitions.test.mjs` | <= 3 heard a season; a promise is judged on its deadline; a broken ban opens a justice case; Steward mode never grants a law-breaking demand | M |
| **C3.4 Law book and government** (M; K `justice.js` reads the Order offset) | `js/game/city/laws.js` (new); K `colony/justice.js`; `tools/tests/laws.test.mjs` (new) | C3.2 | 5.7 | `node --test tools/tests/laws.test.mjs tools/tests/justice.test.mjs` | the old `justice` switch maps to Order; every effect applies at the next dawn and only then; cooldown holds | M |
| **C3.5 The Moot and the Speaker** (M; K `offices.js` fallback) | `js/game/city/moot.js` (new); K `colony/offices.js` | C3.3, C3.4 | 5.5 | `node --test tools/tests/moot.test.mjs` | seats by largest remainder sum to the seat count; without a Moot `electThane` is unchanged (hash); a two-thirds law fails at 15/24 | M |
| **C3.6 Unrest** (M; F `skills.js` work-speed hook; K `justice.js` crimes) | `js/game/city/unrest.js` (new); F `people/skills.js`; `tools/tests/unrest.test.mjs` (new) | C3.2 | 5.6 | `node --test tools/tests/unrest.test.mjs` | each band triggers its effect in a scene and not below it; secession never creates a realm site; a quell costs the stated standing | M |
| **C3.7 Council UI and letters** (I) | `js/ui/councilui.js` (new), `holdui.js`, `letters.js`, `strings-en.js` | C3.2 (API) | 9.4-9.6 | `node tools/ui-phone.mjs --flows=council` | petition answered in 1 tap from its letter; a vote called in <= 3 taps from Hold; 44 pt, 14 px, landscape | M |
| **C3.8 Bot, soak, gate c3** (J; A flips `POLITY`) | `tools/colonybot.mjs` (politics policy: grant cheap, refuse costly), `tools/gate.mjs`; A `flags.js` | C3.1-C3.7 | **re-baseline** `baseline-c3.json` | `node tools/gate.mjs --stage=c3` | 300-day soak at 100+ people: unrest above 55 on < 10 % of days with the bot's policy; tick budgets hold; deploys v0.5.3 | M |

### 12.5 Stage C4: the Crown era (v0.5.4)

**Playable result:** the Crown era is full: coinage and a mint, law codes and court halls, guild charters, aqueduct spans, irrigation ditches, sewers and bathhouses, crucible steel and lime mortar. Metal climbs a new tier.

**Parallel:** C4.2 (B fluids) with C4.4 (K trade, M circles); C4.5 (E, D) with C4.6 (I).

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C4.1 Crown rows** (G) | `research.js` (8 techs appended; era `scale` field), `items.js`, `recipes.js`, `materials.js`, `structures/civic.js`, `utility.js` | C3.8 | 8.2 Crown rows, 8.3 crucible | `node tools/validate-data.mjs && node --test tools/tests/research.test.mjs` | the tech bitset of every fixture decodes to the same techs (append-only); legacy hashes identical | M |
| **C4.2 Aqueducts and irrigation** (B) | `js/game/world/fluids.js`, `plants.js`; `tools/tests/aqueduct.test.mjs` (new) | C4.1 | span, cistern, channel gate, ditch, sluice | `node --test tools/tests/aqueduct.test.mjs tools/tests/fluids.test.mjs` | water crosses a 6-tile gap on a span and nowhere else; volume conserved; irrigated yield +20 % within 3 tiles only | M |
| **C4.3 Sanitation** (B; F illness) | B `js/game/world/air.js`; F `people/health.js` | C4.1 | cesspit, sewer, bathhouse | `node --test tools/tests/air.test.mjs tools/tests/sanitation.test.mjs` | foul air -1 per cluster near a sewer; cough cases fall in the soak scene | S |
| **C4.4 Coin and charters** (K; M) | K `colony/trade.js`, `research.js`; M `city/circles.js`, `laws.js` | C4.1 | mint, treasury, tithe in coins; guild hall weight; Order and Labour categories gated by `lawcodes` | `node --test tools/tests/coin.test.mjs` | treasury in = out over a 100-day ledger; tribute paid in coins at full value | M |
| **C4.5 Metallurgy and lime** (E; D art) | E `work/bills.js`; D `js/engine/art/kit2.js` | C4.1 | crucible furnace, lime kiln, mortared walls | `node --test tools/tests/chains.test.mjs && node tools/render-check.mjs --scene=art` | each chain reachable from raw goods; mortared wall hp +50 %; 0 undrawn keys | M |
| **C4.6 Research by era** (I) | `js/ui/researchui.js` (new; moved from `holdui.js`), `holdui.js` | C4.1 | an era strip with locked eras saying what opens them | `node tools/ui-phone.mjs --flows=research` | any tech reachable in 2 taps; locked era shows its opening rule | S |
| **C4.6b Service reach and housing bands** (F thoughts; K `justice.js` crime; H wave sizing; I Rooms overlay mode) | F `people/mood.js`; K `colony/justice.js`; H `arrivals.js` (beds by quality); I `js/ui/overlays.js` (Reach mode); G `structures/*` (`reach` field on wells, shrines, watch posts, news boards); `tools/tests/reach.test.mjs` (new) | C4.1 | 8.6 service reach and housing bands (the treasury is C4.4) | `node --test tools/tests/reach.test.mjs && node tools/ui-phone.mjs --flows=overlays` | reach is computed per room on change only (no per-tick cost); a home outside every well's reach gets the thought and nothing else; a wave is sized by beds its peoples accept; legacy hashes identical | M |
| **C4.7 Gate c4** (J; A flips `ERAS2`) | `tools/gate.mjs`, bot research rows; A `flags.js` | C4.1-C4.6b | | `node tools/gate.mjs --stage=c4` | bot reaches 4 Crown techs by day 200 on seed 3; deploys v0.5.4 | S |

### 12.6 Stage C5: city types and scale (v0.5.5)

**Playable result:** the hold becomes something: a Deephall, Fairstead, Shrinehold, Bulwark, Anvilseat, Breadhold, Lanternhold, Charter Town or Havenhold, from what you built, who lives there and your laws. Signature structures, bonuses, and a look set by your leading people. Scale ranks: Hold, Town, City, Great City.

**Parallel:** C5.3a (E, K trade files) with C5.3b (H, B, K festivals); C5.4 (D) with C5.5 (I).

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C5.1 Type, scale and signature rows** (G) | `js/data/city/citytypes.js` (new: `citytype`, `scale`), `structures/civic.js` (18 signature rows), structure tags, `ancestries.js` (`typeLean`), `js/data/text/names*.js` (city name grammar per people) | C4.7 | 6.2, 6.4 rows; a quick web check of the nine type names, noted in 13 | `node tools/validate-data.mjs` | every type has 2 signature rows with a tech; no type gates a structure (lint: no `requires.citytype`) | M |
| **C5.2 Scoring, hysteresis, `cityMod`** (M) | `js/game/city/citytype.js`, `scale.js` (new); `tools/tests/citytype.test.mjs` (new) | C5.1 | 6.1, 6.4 | `node --test tools/tests/citytype.test.mjs` | 9 scripted holds each reach their intended type; a type never flips back and forth within 2 seasons; score step < 0.4 ms desktop | M |
| **C5.3a Bonuses: work and trade** (E; K) | E `work/toils.js` (speed mods); K `colony/trade.js`, `caravans.js`, `research.js` | C5.2 | the work, price, caravan and research bonuses | `node --test tools/tests/citymods.test.mjs` | each bonus equals its row in a scene; at no type every mod is 1.0 (hash) | S |
| **C5.3b Bonuses: threat and world** (H; B; K) | H `arrivals.js` (pilgrims, siege preference, warning); B `world/support.js` (cave-in warning); K `colony/festivals.js` (from W6.4b) | C5.2 | the threat and world effects | `node --test tools/tests/arrivals.test.mjs tools/tests/citymods.test.mjs` | a Bulwark gets sieges, not raids, at equal thresholds; a Shrinehold gets pilgrims | S |
| **C5.4 City styles** (D) | `js/engine/art/citystyle.js` (new), `keys.js`, `kit2.js` | C5.1 | 6.3 style keys for 10 peoples (banners, gates, door frames, stall roofs) | `node tools/render-check.mjs --scene=citystyle` | 10 peoples x 6 parts, 0 errors; palette unchanged | M |
| **C5.5 Character tab** (I) | `js/ui/characterui.js` (new), `holdui.js`, `strings-en.js` | C5.2 (API) | 9.7; the "becoming" letter | `node tools/ui-phone.mjs --flows=character` | type bars and the next scale in 2 taps; every bar has its number | S |
| **C5.6 Gate c5** (J; A flips `CITYTYPE`) | `tools/gate.mjs`, bot building rows; A `flags.js` | C5.1-C5.5 | **re-baseline** `baseline-c5.json` | `node tools/gate.mjs --stage=c5` | the bot's 5 seeds reach at least 3 different primary types by day 300; deploys v0.5.5 | S |

### 12.7 Stage C6: diplomacy (v0.5.6)

**Playable result:** truces, trade pacts, defence pacts, alliances, tribute and vassals; wars with goals and a score, ending by terms; independence from the liege; embassies, lore trade and marriage pacts; squads sent on expeditions. NPC civs end their wars with tribute and vassalage too.

**Parallel:** C6.2 (K pacts) with C6.5 (K expeditions, F draft) on disjoint files; C6.7 (I) once C6.2 is merged.

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C6.1 Pact rows** (G) | `js/data/realm/pacts.js` (new: `pact`, `wargoal`, `expedition`), `ancestries.js` (`knows`), `rooms.js` (embassy role) | C5.6 | 7 rows | `node tools/validate-data.mjs` | every pact has needs and terms; legacy hashes identical | S |
| **C6.2 Pacts and tribute** (K) | `js/game/colony/pacts.js` (new), `diplomacy.js`; `tools/tests/pacts.test.mjs` (new) | C6.1 | 7.1, 7.3 | `node --test tools/tests/pacts.test.mjs tools/tests/diplomacy.test.mjs` | the ladder moves only by its needs; an oath break costs -30 / -10 all; tribute recurs each season | M |
| **C6.3 War goals and score** (K; L request: declarations in `tick.js`) | `js/game/colony/war.js` (new); L `realm/tick.js` | C6.2 | 7.2 | `node --test tools/tests/war.test.mjs` | the score follows its table in scenes; terms offered at +50 and -50; a truce stops hosts in the arrivals planner | M |
| **C6.4 Vassals and independence** (K; L) | `js/game/colony/vassals.js` (new); L `realm/tick.js` (NPC vassalage) | C6.3 | 7.1 vassal, 7.4 | `node --test tools/tests/vassals.test.mjs tools/tests/realm-spread.test.mjs` | loyalty 0 breaks away; independence needs Town scale and the strength rule; NPC battles end in vassalage per 2.2 | M |
| **C6.5 Expeditions** (K; F `people/draft.js` exit verb) | `js/game/colony/expeditions.js` (new); F `draft.js` | C6.1 | 7.6 | `node --test tools/tests/expeditions.test.mjs` | a squad leaves by the edge facing its site and returns after travel days x 2; outcome bands monotone in strength; away soldiers absent from home | M |
| **C6.6 Embassies, lore, marriage** (K; M houses) | K `colony/visitors.js`, `research.js`; M `city/circles.js` | C6.2 | 7.3, 7.5 | `node --test tools/tests/lore.test.mjs` | a scholar halves exactly one tech's cost; a marriage moves a figure into the hold and +15 goodwill | S |
| **C6.7 Pacts UI** (I) | `js/ui/pactsui.js`, `expeditionui.js` (new), `worldui.js`, `letters.js` | C6.2 (API) | 9.8; terms and expedition letters | `node tools/ui-phone.mjs --flows=pacts` | offer terms in 2 taps from a war row; send a squad in 3 taps; 44 pt, 14 px | M |
| **C6.8 Gate c6** (J; A flips `PACTS`) | `tools/gate.mjs`, bot diplomacy rows; A `flags.js` | C6.1-C6.7 | **re-baseline** `baseline-c6.json` | `node tools/gate.mjs --stage=c6` | 20-year realm runs still meet 2.2 targets with pacts; deploys v0.5.6 | S |

### 12.8 Stage C7: districts and strongholds (v0.5.7)

**Playable result:** a Town can found a second district on a neighbouring region, then up to six, linked by roads and flows; switch between them; strongholds guard passes and stop hosts on the road. A Great City of hundreds of people, one district simulated at a time.

**Parallel:** C7.1 (A store) with C7.2 (M model); C7.4 (E depot) with C7.5 (L, I founding); C7.8 (C, D) any time after C7.2.

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C7.1 City store and bundle** (A) | `js/game/save/citystore.js` (new), `idb.js` (v4), `codec.js` (flag bit 2), `slots.js` (a city is one slot), `backups.js` | C6.8 | 4.2 storage, 10.2 | `node --test tools/tests/city-store.test.mjs && node tools/persist.mjs` | the record round-trips; a 3-district export imports on a fresh profile; a v5 file imports as one hold | M |
| **C7.2 City model and abstract tick** (M) | `js/game/city/record.js`, `abstract.js`, `rates.js` (new); `tools/tests/abstract.test.mjs` (new) | C6.8 | 4.2, 4.3 | `node --test tools/tests/abstract.test.mjs` | abstract hours are pure functions of the record and the hour; stock never negative; 5 districts < 0.25 ms per hour desktop | M |
| **C7.3 Switch and reconcile** (M; A `js/ui/app.js` load path, `schema.js` `cityOut`) | `js/game/city/switch.js`, `reconcile.js`, `outbox.js` (new); A `app.js`, `schema.js` | C7.1, C7.2 | 4.4, the travel card hook | `node --test tools/tests/reconcile.test.mjs` | 50 live-abstract-live loops: zero ledger drift; same commands give the same city hash in Node and Chromium; the planner's draws are identical whichever district is live; a kill after a pagehide quick-save (record older than the district) reloads with zero drift and no duplicated outbox entry; switch measured first, then < 250 ms desktop | L |
| **C7.4 Depots and flows** (E; G row; M flows) | E `js/game/work/depot.js` (new); G `structures/storage.js` (depot); M `js/game/city/flows.js` (new) | C7.2 | 4.5 | `node --test tools/tests/depot.test.mjs` | a stack hauled into a depot leaves the map into the ledger exactly once; flows capped by road capacity | M |
| **C7.5 Founding a district** (L; A; I) | L `js/game/realm/districts.js` (new: adjacency, stronghold regions); A `setup.js` (`foundDistrict`); I `js/ui/districtui.js` (new) | C7.3 | 4.10, 9.9 | `node --test tools/tests/found-district.test.mjs && node tools/ui-phone.mjs --flows=districts` | only 4-adjacent regions, no living site, max 6; founders leave the source district and arrive in the new one with ids kept | M |
| **C7.6 Arrivals in a city, strongholds, roads** (H; M) | H `arrivals.js` (targets, intercepts); M `js/game/city/inbound.js`, `roads.js` (new) | C7.3 | 4.7, 4.8, 4.9 | `node --test tools/tests/city-arrivals.test.mjs` | a host whose path crosses a stronghold fights it first; abstract outcome bands monotone in defence; a cut road stops flows until cleared | M |
| **C7.7 District politics** (M; K `offices.js` Reeve) | M `city/moot.js`, `unrest.js`; K `colony/offices.js` | C7.3 | 5.5 district seats, Reeves; district secession (5.6) | `node --test tools/tests/moot.test.mjs tools/tests/unrest.test.mjs` | seats follow district adults; a seceded district becomes an NPC site and an archived ruin slot, never a new site elsewhere | M |
| **C7.8 The city on the World map** (C; D) | C `js/engine/render/atlas.js`; D `js/engine/art/atlas.js` | C7.2 | district marks, roads, flows, host tokens, stronghold banners | `node tools/render-check.mjs --scene=atlas,city` | world map frame within R4 10; 0 errors | S |
| **C7.9 City bot and gate c7** (J; A flips `DISTRICTS`) | `tools/citybot.mjs` (new), `tools/gate.mjs`; fixture `v6-c7-city3`; A `flags.js` | C7.1-C7.8 | a 3-district, 300-day soak with switches every 5 days | `node tools/gate.mjs --stage=c7` | no drift; IndexedDB <= 2 MB at 6 districts; switch budget met; deploys v0.5.7 | M |

### 12.9 Stage C8: the Works era and power (v0.5.8)

**Playable result:** axles and gearboxes carry power from wheels, windmills and treadwheels to trip hammers, bellows, mills and saws; lenses, alchemy, blasting powder, printing, broadsheets, brass and clock towers. A Power overlay.

**Parallel:** C8.2 (B power) with C8.5 (K, M, B light); C8.6 (D) with C8.7 (I).

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C8.1 Works rows** (G) | `research.js` (10 techs), structures, recipes, items | C7.9 | 8.2 Works rows | `node tools/validate-data.mjs` | append-only bitset check | M |
| **C8.2 Power drive** (B) | `js/game/world/power.js` (new), `pumps.js`; `tools/tests/power.test.mjs` (new) | C8.1 | 8.4 | `node --test tools/tests/power.test.mjs` | networks equal brute-force flood on 200 random layouts; overload pro rata; a bench outside a network keeps the old 25 % rule (hash) | M |
| **C8.3 Consumers** (E) | `work/bills.js`, `toils.js` | C8.2 | hammer, bellows, millstone, saw speed from network power | `node --test tools/tests/power-consumers.test.mjs` | speed = power share x row; unpowered = base | S |
| **C8.4 Blasting** (E `work/vdig.js`; H deep noise) | E `vdig.js`; H `know.js` | C8.1 | a 3 x 3 blast verb; deep noise +20 | `node --test tools/tests/blasting.test.mjs tools/tests/world3d.test.mjs` | support rules apply to every blasted voxel; deep noise rises exactly by the row | S |
| **C8.5 Lenses, printing, broadsheets, brass** (B light; K research; M unrest) | B `world/light.js`; K `colony/research.js`; M `city/unrest.js` | C8.1 | effects of 8.2 rows | `node --test tools/tests/works-effects.test.mjs` | each effect equals its row in a scene | S |
| **C8.6 Works art** (D) | `kit2.js`, `js/engine/art/power.js` (new: turning axle frames) | C8.1 | baked frames, no per-frame drawing (G19) | `node tools/render-check.mjs --scene=power` | 0 undrawn keys; axle animation 2 frames, still under Reduce motion | M |
| **C8.7 Power overlay** (I; C overlay layer) | I `js/ui/overlays.js`; C `js/engine/render/overlays.js` | C8.2 | Power mode: networks coloured by load with a legend (the Reach mode landed in C4.6b) | `node tools/ui-phone.mjs --flows=overlays` | one overlay at a time; legend text >= 14 px | S |
| **C8.8 Gate c8** (J; A flips `POWER`) | `tools/gate.mjs`, bot power rows; A `flags.js` | C8.1-C8.7 | **re-baseline** `baseline-c8.json` | `node tools/gate.mjs --stage=c8` | the bot builds a powered forge by day 250 on seed 3; budgets hold; deploys v0.5.8 | S |

### 12.10 Stage C9: the Gearwork era and automation (v0.5.9)

**Playable result:** linkages, repeaters, counters and water clocks; hoists between levels; powered cartways and cartway roads between districts; steam engines with real risk; pump stacks; siege engines and field works; ember-iron from the ember layer.

**Parallel:** C9.2 (B mechanisms) with C9.3a (E hoists, carts); C9.3b (B) after C9.2 (both touch B files); C9.5 (D) with C9.4 (H, K defence).

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C9.1 Gearwork rows** (G) | `research.js` (8 techs), structures, items, `materials.js` (ember-iron) | C8.8 | 8.2 Gearwork rows, 8.3 | `node tools/validate-data.mjs` | append-only check | M |
| **C9.2 Linkage and timers** (B) | `js/game/world/mechanisms.js` | C9.1 | 8.5 | `node --test tools/tests/mechanisms.test.mjs` | a lever drives 8 targets in one tick; a water clock pulses only with water | M |
| **C9.3a Hoists and cartways** (E; M request to `roads.js`) | E `work/haul.js`, `carts.js` (from W6.6); `tools/tests/hoist.test.mjs` (new) | C9.1 | powered hoist, cart winch; cartway roads between districts | `node --test tools/tests/hoist.test.mjs tools/tests/carts.test.mjs` | a hoist moves 10 stacks a level faster than haulers; an unpowered hoist or winch does nothing; cartway road capacity 400 a day | M |
| **C9.3b Steam and pump stacks** (B) | B `power.js`, `fluids.js`; `tools/tests/steam.test.mjs` (new) | C9.1 | boiler, screw pump stack | `node --test tools/tests/steam.test.mjs tools/tests/fluids.test.mjs` | a boiler makes power only with fuel and water; a neglected boiler bursts only after its warning letter; a pump stack lifts one level per pump, volume conserved | M |
| **C9.4 Siege engines, field works, ember forging** (H; K expeditions; B heat) | H `js/game/defence/*` engine aim; K `expeditions.js`; B `temperature.js` | C9.1 | defence and expedition strength; heat hazards | `node --test tools/tests/siegeengines.test.mjs` | engines fire only with crew and ammunition; expedition strength rises by the row | M |
| **C9.5 Gearwork art** (D) | `kit2.js`, `power.js` art | C9.1 | frames for all new rows | `node tools/render-check.mjs --scene=gearwork` | 0 undrawn keys | M |
| **C9.6 Linkage UI** (I) | `js/ui/linkui.js` (new), `peek.js` | C9.2 | link a lever to targets by tapping them; a counter's number in its peek | `node tools/ui-phone.mjs --flows=linkage` | link 3 targets in <= 5 taps | S |
| **C9.7 Gate c9** (J; A flips `GEARWORK`) | `tools/gate.mjs`; A `flags.js` | C9.1-C9.6 | **re-baseline** `baseline-c9.json` | `node tools/gate.mjs --stage=c9` | budgets hold with 1,000 power parts; deploys v0.5.9 | S |

### 12.11 Stage C10: tuning and release (v0.6.0)

**Playable result:** the whole city overhaul tuned, explained to returning players, and measured on the owner's iPhone.

| Step | Owns | Depends | Builds | Test | Oracle | Size |
|---|---|---|---|---|---|---|
| **C10.1 Balance pass** (G, J) | `balance.js`, `js/data/arrivals.js`, `js/data/city/*`; `tools/out/c10-balance.md` | C9.7 | numbers from 600-day soaks, 5 seeds x 4 difficulties x 3 sizes | `node tools/arrivals-report.mjs --days=600 && node tools/citybot.mjs --days=600` | survival bands per difficulty as R2 targets; every city type reached by some seed | M |
| **C10.2 What is new and help** (I; G text) | `js/ui/intros.js`, `guide.js`, `js/data/text/help.js` | C9.7 | a 5-card deck (arrivals, bigger holds, circles, types, districts); hints by need for the first petition, vote, type and district | `node tools/ui-phone.mjs --flows=coach` | each card <= 20 % of portrait height; hints fire once | S |
| **C10.3 Strings and accessibility** (I) | every new `js/ui/*` | C10.2 | 9.10 | `node tools/check-strings.mjs --all && node tools/ui-phone.mjs --a11y` | 0 raw literals; focus traps on new sheets | S |
| **C10.4 Device tuning and release** (J, owner) | `spike/z.html` (adds pop200, districts, power rows) | C10.1-C10.3 | measured 11 rows on the iPhone (and an iPhone 11 if available) | the owner runs the page in Safari and from the Home Screen | every 11 row within budget, or a tuning request; then `--stage=c10` deploys v0.6.0 | M |

### 12.12 Dependency order

```text
v0.5.0 ──> C1 (arrivals, sparse worlds) ──> C2 (scale) ──> C3 (circles, laws, Moot) ──> C4 (Crown era)
              │  C2.0-C2.4 may start beside C1 ──┘                                         │
              └────────────────────────────────────────────────────────────────────────────┘
C4 ──> C5 (types, scale ranks) ──> C6 (pacts, wars, vassals) ──> C7 (districts, strongholds)
C7 ──> C8 (Works, power) ──> C9 (Gearwork) ──> C10 (tune, v0.6.0)
```

**Critical path:** C1.3 > C1.4a > C1.4b > C1.9 > C2.5 > C2.10 > C3.2 > C3.5 > C5.2 > C6.2 > C7.2 > C7.3 > C7.9. H, M and A are the critical workstreams.

**Ship order:** C1 v0.5.1 (the world decides), C2 v0.5.2 (bigger holds), C3 v0.5.3 (politics), C4 v0.5.4 (Crown era), C5 v0.5.5 (city types), C6 v0.5.6 (diplomacy), C7 v0.5.7 (districts), C8 v0.5.8 (Works), C9 v0.5.9 (Gearwork), C10 v0.6.0.

---

## 13. Risks and open questions

### 13.1 Risks

| # | Risk | Likelihood | Mitigation |
|---|---|---|---|
| R1 | Without a storyteller, the early game feels empty | medium | waves 1-2 fixed; wildlife each Thaw and Highsun; taint husks in tainted regions; thieves at 10 people; C1.8's "no host before day 10" is a floor, and the soak checks there is a first hostile arrival by day 40 in a non-remote region |
| R2 | The engine fixes do not reach the 200-person budget on the A13 | high | the projection from measured profiles is about 0.8 ms a tick desktop at 200, not the 0.55 ms stretch (3.3), so this is expected on an A15 at full 3x; the cap is data: ship soft 120 / hard 150 if the C2.10 hard row or C10.4 says so; the busy throttle keeps 60 fps; districts carry the rest |
| R3 | Reconcile creates or loses items or people | medium | the ledger invariant and the 50-loop zero-drift test (C7.3); people move only as records with ids |
| R4 | Politics overwhelms a phone player | high | circles dormant below 30 adults; 3 petitions a season; Let the Steward answer; one aggregate thought per member; the Council shows unrest first |
| R5 | Thresholds tied to population drift as caps rise | medium | all thresholds are data rows; C1.8 and C10.1 retune; the Threats tab shows each one |
| R6 | Saves grow past budgets with 200 people or 6 districts | medium | compact colonists and deflate (C2.6); the city bundle is opt-in by founding a district; IndexedDB 2 MB budget gated in C7.9 |
| R7 | Determinism breaks across district switches | medium | the switch is a command; abstract ticks use `hash32` only; Node and Chromium hash checks in C7.3 |
| R8 | Old holds change too much overnight (no storyteller, tv 2, caps) | medium | no host in the migration season; caps rise only at `rules 2`; "What is new" cards; the 10.4 mood and bot checks |
| R9 | Scope: about 60 steps | high | each stage ships alone; C8 and C9 can be cut or delayed without hurting C1-C7 |
| R10 | Name clashes for city types and circles | low | quick web check in C5.1; ids are never shown, so renames are cheap. C5.1: web check of the nine type names found no game using them (Fairstead only as a campaign-wiki place); kept. |
| R11 | Huge holds run out of memory on the A13 | low | Huge is opt-in with a memory line on the card; one live district only; 32 MB cap measured in C10.4 |
| R12 | Realm tick v2 makes NPC civs too passive | low | World activity Turbulent; vassalage and rebellion still move borders; wars still start |
| R13 | Expeditions read as an adventure mode (G32) | low | squads only, no map travel UI beyond a letter and a token; resolution is a formula |

### 13.2 Open questions (with the default taken if the owner does not answer)

| # | Question | Default |
|---|---|---|
| Q1 | Should a city type, once held, unlock a structure nobody else can build? | **No.** Signature structures are tech-gated for all; the type makes them stronger (H20, F27) |
| Q2 | May a seceding circle found a new site? | **No.** It joins the nearest friendly site; a district that secedes becomes an NPC site where it is |
| Q3 | Blasting powder: digging only, no firearms? | **Yes** (H28) |
| Q4 | How many districts at most? | **6** |
| Q5 | Default hold size? | **Standard 128**; Large and Huge opt-in |
| Q6 | Default population cap? | **Soft 150, hard 200**, and a slider down to 20 |
| Q7 | Should old worlds also follow the quieter realm tick? | **Yes** (tv 2 for all); their stored history is not regenerated |
| Q8 | Show the ladder thresholds (DF hides them)? | **Show**, with a Show thresholds setting to hide the numbers |
| Q9 | Raids on abstract districts: auto-resolve or force the player there? | **Ask** by letter: Go there or Let them hold; no answer within the warning window = Let them hold |
| Q10 | Should a Great City appear in other holds' worlds? | **No** (G28) |
| Q11 | Districts on non-adjacent regions (outposts)? | **No.** Contiguous only; a stronghold must touch a district |
| Q12 | Deeper holds (24 levels) for Huge? | **No** for now; it would need the `INDEX_SPAN` widening |
| Q13 | Can the player end a war by taking an NPC site as a district? | **Yes, only as a war goal "Take site" on a region next to a district**, and the site becomes a district with its people (a new Kin circle), not a ruin |
| Q14 | Keep the storyteller as an optional "Classic" mode? | **No.** The owner asked to remove it; the old ids only map to difficulty |
