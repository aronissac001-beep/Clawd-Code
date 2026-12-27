// Contract C11 (owner G; reviewers E, F, H, K; provisional until the 1a fun review): the content
// data schemas (doc 13.4, 14.3) and the content registry that indexes every js/data file.
//
// File convention (every data file in DATA_FILES)
// - Exports `DATA`: an object { <kind>: [def, def, ...], ... }. A kind may appear in several files
//   (all nine structures/*.js files hold kind 'structure'); ids are unique per kind across files.
// - Defs are plain literals: ids, numbers, strings, arrays, objects. Functions only where a schema
//   field is typed fn (advice rules, incident requires/plan); they must be pure functions of their
//   arguments (no Math.random, Date or globals: determinism rules 14.1).
// - Numbers are integers. Multipliers are integer PERCENTS (100 = x1.0, 150 = x1.5); work is game
//   minutes at speed 1.0 (4.2); durations say their unit in the field name (D days, H hours).
// - Player-facing strings: no emoji, plain sentences; ids match DATA_ID_RE.
// - Positional kinds follow the fixed core orders (skill = SKILL_IDS, worktype = WORK_IDS,
//   need = NEED_IDS, quality = 6 levels) and validate-data checks the order.
// - Stock maps ({ wood: 30, 'ingot:iron': 20 }) name an item id, optionally ':' + a material id.
//
// This module is pure (no I/O, no side effects): js/data/index.js builds the registry from it,
// core/content.js (A) installs the lookups, tools/validate-data.mjs runs validate() plus the checks
// that need other workstreams' code registries.

import { SKILL_IDS, WORK_IDS, NEED_IDS, ATTR_IDS, PART_IDS } from '../game/core/schema.js';
import * as FLAGS from '../game/core/flags.js';
import { REALM_BIOMES } from './realm/biomes.js';
import { LEVELS } from './levels.js';
import { SEASONS, DAYS_PER_SEASON } from '../game/core/time.js';
import { CIVKINDS } from './realm/civkinds.js';
import * as TAVERN from './tavern.js';
import { VISITOR_KINDS, CIV_VISITOR_KINDS } from './visitors.js';
import { INSTRUMENT_KINDS } from './items.js';
import { CRIMES } from './laws.js';
import * as LAWS_MOD from './laws.js';
import { FAME } from './arrivals.js';
import * as POLITY from './city/circles.js';
import * as CITY from './city/citytypes.js';
import { pactChecks } from './realm/pacts.js';

export const SCHEMA_VERSION = 1;

// ---- Gated rows (EMBERCROWN-WORLD.md 12.1 dark merges, W4.1) -------------------------------
// A def may carry `gate: '<FLAG>'` (a js/game/core/flags.js module flag). The registry always indexes it
// (get / has: a gated ancestry, backstory or start can be named explicitly by code and tests), but all(kind)
// lists it only while the flag is on, so every seeded pick over all(kind) (generateColonist's ancestry and
// backstory rolls, the start lists) is exactly what it was before the rows existed: legacy hashes hold with
// the flag off. every(kind) lists every row (validation checks gated rows whatever the flags say).
// A debug URL (?peoples=1) opens a gate for that page only (tests and the bench), never in a save.
// TAVERN (docs/TAVERN.md 4.2, T.1): the tavern rows (js/data/tavern.js, its vessels, recipes, keg, cup rack, dance floor
// and guest bunk stamp); A adds flags.js TAVERN (false until T.6); until then flags.TAVERN is undefined: the gate is closed.
// CITYTYPE, POWER, GEARWORK (EMBERCROWN-CITY.md H31, C5.1): the signature structures (structures/civic.js). A adds the
// flags in C5.6 (CITYTYPE), C8.8 (POWER) and C9.7 (GEARWORK); until then the flag is undefined and the gate is closed.
export const GATES = Object.freeze(['PEOPLES2', 'TAVERN', 'CITYTYPE', 'POWER', 'GEARWORK', 'PACTS', 'DISTRICTS', 'PEOPLES3', 'WARES', 'FLOW3', 'ALCH2', 'MODERN']);
const GATE_URL = Object.freeze({ PEOPLES2: 'peoples', TAVERN: 'tavern', CITYTYPE: 'citytype', POWER: 'power', GEARWORK: 'gearwork', PACTS: 'pacts', DISTRICTS: 'districts', PEOPLES3: 'peoples3', WARES: 'wares', FLOW3: 'flow3', ALCH2: 'alch2', MODERN: 'modern' });
/** True when the gate's flag is on (flags.js), or the page's query string asks for it. */
export function gateOpen(g, flags = FLAGS) {
  if (!g) return true;
  if (flags && flags[g] === true) return true;
  try {
    const q = typeof globalThis !== 'undefined' && globalThis.location && globalThis.location.search;
    return !!(q && GATE_URL[g] && new URLSearchParams(q).get(GATE_URL[g]) === '1');
  } catch { return false; }
}
export const DATA_ID_RE = /^[a-z][a-z0-9_]{0,31}$/;

// ---- Data files (the content registry manifest; doc 13.4) ---------------------------------
// owner: the workstream that owns the file (14.2). reuse: kept from the roguelite, import only.
export const DATA_FILES = Object.freeze([
  { path: 'balance.js', owner: 'G' },
  { path: 'worldgen.js', owner: 'B' },
  { path: 'biomes.js', owner: 'G', reuse: true },
  { path: 'biomes-ext.js', owner: 'G', reuse: true },
  { path: 'materials.js', owner: 'G' },
  { path: 'items.js', owner: 'G' },
  { path: 'quality.js', owner: 'G' },
  { path: 'plants.js', owner: 'B' },
  { path: 'animals.js', owner: 'G' },
  { path: 'recipes.js', owner: 'G' },
  { path: 'structures/housing.js', owner: 'G', group: 'housing' },
  { path: 'structures/walls.js', owner: 'G', group: 'walls' },
  { path: 'structures/storage.js', owner: 'G', group: 'storage' },
  { path: 'structures/farming.js', owner: 'G', group: 'farming' },
  { path: 'structures/workshops.js', owner: 'G', group: 'workshops' },
  { path: 'structures/defence.js', owner: 'G', group: 'defence' },
  { path: 'structures/utility.js', owner: 'G', group: 'utility' },
  { path: 'structures/civic.js', owner: 'G', group: 'civic' },
  { path: 'structures/prestige.js', owner: 'G', group: 'prestige' },
  { path: 'rooms.js', owner: 'G' },
  { path: 'research.js', owner: 'G' },
  { path: 'tiers.js', owner: 'G' },
  { path: 'renown.js', owner: 'G' },
  { path: 'addons.js', owner: 'G' },
  { path: 'professions.js', owner: 'F' },
  { path: 'perks.js', owner: 'F' },
  { path: 'roles.js', owner: 'F' },
  { path: 'advice.js', owner: 'G' },
  { path: 'embertouch.js', owner: 'F' },
  { path: 'skills.js', owner: 'F' },
  { path: 'traits.js', owner: 'F' },
  { path: 'needs.js', owner: 'F' },
  { path: 'thoughts.js', owner: 'F' },
  { path: 'breaks.js', owner: 'F' },
  { path: 'worktypes.js', owner: 'G' },
  { path: 'ancestries.js', owner: 'F' },
  { path: 'names.js', owner: 'F' },
  { path: 'backstories.js', owner: 'F' },
  { path: 'starts.js', owner: 'G' },
  { path: 'storytellers.js', owner: 'H' },
  { path: 'incidents.js', owner: 'H' },
  { path: 'arrivals.js', owner: 'G', reuse: true },
  { path: 'raiders.js', owner: 'H' },
  { path: 'factions.js', owner: 'G' },
  { path: 'traders.js', owner: 'G' },
  { path: 'deeds.js', owner: 'G' },
  { path: 'creeds.js', owner: 'G' },        // W6.0 registered (empty); rows and tenet thoughts W6.4a
  { path: 'festivals.js', owner: 'G' },     // W6.0 registered (empty); rows W6.4b
  { path: 'visitors.js', owner: 'G' },      // births, a child's death, an evening in the tavern or the library: the thoughts (the tables are plain exports)
  { path: 'laws.js', owner: 'G' },          // the justice thoughts (its law rows come in through city/circles.js)
  { path: 'offices.js', owner: 'G' },       // the office thoughts
  { path: 'tavern.js', owner: 'G' },        // T.1: tavern thoughts and lines (gated 'TAVERN'); the tables are plain exports
  { path: 'city/circles.js', owner: 'G' },  // C3.1: circles, demands, rivalries; also registers laws.js LAW_DATA (lawCat, law)
  { path: 'city/citytypes.js', owner: 'G' },  // C5.1: city types and scale (EMBERCROWN-CITY.md 6)
  { path: 'heraldry.js', owner: 'G', reuse: true },
  { path: 'realm/biomes.js', owner: 'G', reuse: true },
  { path: 'realm/params.js', owner: 'G', reuse: true },
  { path: 'text/letters.js', owner: 'G' },
  { path: 'text/thoughts.js', owner: 'G' },
  { path: 'text/chronicle.js', owner: 'G' },
  { path: 'text/nemesis.js', owner: 'G' },
  { path: 'text/artifacts.js', owner: 'G' },
  { path: 'text/help.js', owner: 'G' },
  { path: 'text/incidents.js', owner: 'G' },
  { path: 'text/names-city.js', owner: 'G' },  // C5.1: city name grammar per people (6.3)
  // ---- v0.8 MED (medicine) ----
  { path: 'medicine.js', owner: 'MED', group: 'civic' },   // the medicine chest, the red rash thought (docs/FEATURES-v08.md F2)
  // ---- v0.8 ENC (the Guide) ----
  { path: 'text/guide.js', owner: 'ENC', reuse: true },   // the Guide's rule articles (GUIDE); read by js/ui/guideindex.js, not a registry kind
  // ---- v0.8 GEM (gems and magma) ----
  { path: 'gems.js', owner: 'GEM', group: 'workshops' },   // the magma workshops and their recipes, Set a gem (docs/FEATURES-v08.md F3)
  // ---- v0.8 TRD (trade depot and haggling) ----
  { path: 'trade2.js', owner: 'TRD', reuse: true },   // TRADE2 balance (docs/FEATURES-v08.md F4); read by colony/trade.js and haggle.js, not a registry kind
  // ---- v0.8 FARM (animals and farming) ----
  { path: 'farm2.js', owner: 'FARM', group: 'farming' },   // fertiliser, its compost recipes, pet thoughts (docs/FEATURES-v08.md F5)
  // ---- v0.8 MIL (military depth) ----
  { path: 'military2.js', owner: 'MIL', group: 'defence' },   // kennel, archery target, crossbow bolts (docs/FEATURES-v08.md F6)
  // ---- v0.8 NOB (nobles' demands and strange moods) ----
  { path: 'nobles2.js', owner: 'NOB' },   // demand and mood thoughts (docs/FEATURES-v08.md F7); NOB2 tables read by offices.js and seizures.js
  // ---- v0.8 CAV (exploring the caverns) ----
  { path: 'caverns2.js', owner: 'CAV' },   // cavern thoughts and Chronicle lines (docs/FEATURES-v08.md F8); CAV2 tables read by world/ruins.js and animals/caverns.js
  // ---- v0.8 LIT (wall-mounted lights) ----
  { path: 'lights2.js', owner: 'LIT', group: 'defence' },   // wall torch, wall sconce, wall lantern, crystal sconce (mount 'wall')
  // ---- v0.8 BRG (bridges over water) ----
  { path: 'bridges2.js', owner: 'BRG', group: 'walls' },   // the bridge deck rows (wood, stone, metal) and BRIDGE2 balance; logic in work/bridges.js (BRIDGES2)
  // ---- v0.8 SOC (talk and thoughts) ----
  { path: 'talk.js', owner: 'SOC' },   // talk thoughts; TALK2 balance, kinds and topics read by people/talk.js (docs/FEATURES-v08.md SOC)
  // ---- v0.8 ENG (Engrave and Prospect) ----
  { path: 'engrave.js', owner: 'ENG' },   // the admire thoughts; ENG2 balance, patterns and subject grammar read by work/engrave.js and work/prospect.js  // ---- v0.8 FSH (fishing and the early-food advisor) ----
  { path: 'fish.js', owner: 'FSH' },   // the raw catch, the Fishery and its recipes; FISH2 balance, SPECIES and the advice letter read by work/fishing.js and colony/advisor.js
  // ---- v0.9 KID (children's lives) ----
  { path: 'childhood.js', owner: 'KID' },   // the Lesson bench, the Schoolroom role, play and lesson thoughts, the coming-of-age line; CHILD2 balance and MARKS read by people/childhood.js
  // ---- v0.9 SEA (seasons you can see and feel) ----
  { path: 'seasons2.js', owner: 'SEA' },   // the heat thought; SEA2 balance, the Leaf-Fall Fair row and the flood letter read by world/seasons2.js and colony/festivals.js
  // ---- v0.9 VIS (visitors with stories) ----
  { path: 'guests.js', owner: 'VIS' },   // the guest thoughts and Chronicle lines; GUESTS2 balance, GUEST_KINDS, acts, props and words read by colony/guests.js
  // ---- v0.9 CMB (better combat) ----
  { path: 'combat2.js', owner: 'CMB' },   // the fight thoughts and the battle Chronicle line; COMBAT2 balance and CMB2_WORDS read by threat/morale.js, wear.js and battlelog.js
  // ---- v0.9 WSH (deeper workshops) ----
  { path: 'workshops2.js', owner: 'WSH' },   // the named-masterwork and broken-gear Chronicle lines; WORKSHOP2 balance, REPAIR_MAT, REPAIR_WORK and MW_WORDS read by work/repair.js and work/masterworks.js
  // ---- v0.9 ECO (trade and economy) ----
  { path: 'economy.js', owner: 'ECO', reuse: true },   // ECON2 balance (price indexes, drift, auto-sell); read by colony/economy.js, not a registry kind
  // ---- v0.9 GOL (hold-wide goals) ----
  { path: 'goals.js', owner: 'GOL' },   // the goal thought and Chronicle line; GOALS2 balance, GOALS and CRAFT_SKILLS read by colony/goals.js
  // ---- v0.9 HEAT (heat and temperature you can manage) ----
  { path: 'heat2.js', owner: 'HEAT' },   // heat vent, padded door, draft curtain, panelled wall; HEAT2 balance read by world/temperature.js
  // ---- v0.9 FLU (liquid physics polish) ----
  { path: 'fluids2.js', owner: 'FLU', reuse: true },   // FLUIDS2 balance (levelling, pressure, magma, evaporation, rain, Drain orders); read by world/fluids.js and world/fluids2.js, not a registry kind
  // ---- v0.9 ATM (atmospherics) ----
  { path: 'effects.js', owner: 'F', reuse: true },   // v0.11.2: who tools and helper buildings help; read by people/effects.js
  { path: 'talents.js', owner: 'F', reuse: true },   // v0.11.2: the talents' numbers; read by people/talents.js, not a registry kind
  { path: 'visitors.js', owner: 'K', reuse: true }, { path: 'beasts.js', reuse: true }, { path: 'causes.js', reuse: true }, { path: 'deeds-col.js', reuse: true }, { path: 'laws.js', reuse: true }, { path: 'levels.js', reuse: true }, { path: 'modern.js', reuse: true }, { path: 'offices.js', reuse: true }, { path: 'personality.js', reuse: true }, { path: 'realm/civkinds.js', reuse: true }, { path: 'realm/ethics.js', reuse: true }, { path: 'realm/events.js', reuse: true }, { path: 'realm/pacts.js', reuse: true }, { path: 'seizures.js', reuse: true }, 
  { path: 'text/realm.js', owner: 'RLM', reuse: true }, { path: 'text/legends.js', owner: 'RLM', reuse: true },
  { path: 'knowsources.js', owner: 'SRC', reuse: true },   // v0.9.9 SRC: what settlers, beaten foes and books teach; read by colony/knowsources.js, not a registry kind
  { path: 'atmos2.js', owner: 'ATM' },   // the Smoky room and Stale, damp air thoughts; ATMOS2 balance read by world/atmos2.js and render/atmos2fx.js
  // ---- v0.10.2 AIR (one air model; what a pipe may hold) ----
  { path: 'flow3.js', owner: 'AIR', reuse: true },   // GAS and LIQ rows, the air balance and its letters; read by world/gas.js and world/pipes.js, not a registry kind
  // ---- v0.10.3 MIX (mixtures: bases, ingredients, pairs, deliveries) ----
  { path: 'alchemy.js', owner: 'MIX' },   // the four items, their recipes and the category; ASPECT, BASE, INGREDIENT, PAIR, DELIVERY and ALCH read by colony/alchemy.js
  // ---- v0.10.3 THROW (what mixtures do) ----
  { path: 'alchfight.js', owner: 'THROW' },   // the thoughts and the Chronicle line; FX and ALCHF balance and ALCHF_WORDS read by threat/alchfight.js and mixstate.js
  // ---- v0.11 COLD (heat, cold, light and clean air from machines) ----
  { path: 'climate.js', owner: 'COLD', reuse: true },   // the four machines' numbers and words; read by world/climate.js, world/pipes.js and work/rot.js, not a registry kind
  // ---- v0.11 AUTO (the control desk) ----
  { path: 'control.js', owner: 'AUTO', reuse: true },   // what a rule may ask and do, its words and the ready-made ones; read by world/control.js and core/commands.js, not a registry kind
]);
/** Roguelite data files still imported by legacy modules; deleted with them by A (13.5). */
export const LEGACY_DATA_FILES = Object.freeze(['achievements.js', 'buildings.js', 'buildings-civic.js', 'buildings-ext.js',
  'enemies.js', 'enemies-p4.js', 'events.js', 'faction-content.js', 'heroes.js', 'heroes-p4.js', 'military.js', 'units.js']);

// ---- Enums (data-side vocabularies) ----------------------------------------------------------
export const MAT_GROUPS = Object.freeze(['wood', 'stone', 'metal', 'cloth', 'hide', 'gem', 'mineral']);
export const MAT_TAGS = Object.freeze(['flammable', 'glows', 'warm', 'hollowbane', 'shadeproof', 'slow', 'fuel', 'soft']);
export const STRUCT_GROUPS = Object.freeze(['housing', 'walls', 'storage', 'farming', 'workshops', 'defence', 'utility', 'civic', 'prestige']);
export const STRUCT_KINDS = Object.freeze(['construct', 'furniture', 'zone', 'designation']);
export const PLACE_NEEDS = Object.freeze(['shore', 'underground', 'roofed', 'rockFace', 'spring', 'openSky', 'wallAdjacent', 'riverEdge', 'onWall', 'onWater', 'tunnelMouth', 'nearWater',
  'nearForge']);
// Stage 2 flags (appended): fence and window (wall-like), road and bridge (walk), lever, plate, lockable and
// linkable (B's mechanisms, 7.8: a lever or plate drives linked lockable gates and linkable traps), storage
// (holds stacks: see `store`), workplace (no bills: a work spot), pen (an animal enclosure), burial.
export const STRUCT_FLAGS = Object.freeze(['wall', 'door', 'floor', 'roof', 'support', 'shell', 'start', 'unique', 'flammable', 'bed', 'seat', 'table', 'trap', 'tower', 'prestige', 'trophy', 'grave', 'light',
  'fence', 'window', 'road', 'bridge', 'lever', 'plate', 'lockable', 'linkable', 'storage', 'pen', 'burial', 'arrival',
  'floodgate', 'liftbridge', 'pump', 'bath', 'chimney', 'vent', 'fan', 'damplamp', 'rod', 'overair', 'step', 'pipe', 'noflame']);   // step: walked over (pressure plates)   // Z3.4 water control (fluids.js), Z4 pumps (pumps.js)
export const APPAREL_SLOTS = Object.freeze(['body', 'outer', 'head', 'feet', 'hands', 'trinket']);
export const ITEM_TAGS = Object.freeze(['seed', 'fuel', 'medicine', 'tool', 'weapon', 'ranged', 'unique', 'installable', 'art', 'trade', 'corpse', 'deep', 'component', 'feed']);
export const FOOD_KINDS = Object.freeze(['raw', 'meal', 'drink', 'preserved']);
export const BILL_MODES = Object.freeze(['count', 'until', 'forever']);
export const INCIDENT_CATS = Object.freeze(['major', 'minor', 'disaster', 'visitor', 'boon', 'discovery']);
export const THREAT_TAGS = Object.freeze(['hollow', 'reaver', 'beast', 'thief', 'sapper', 'siege', 'rift', 'shade', 'knight', 'blight', 'vermin', 'breach', 'pilgrim', 'wyvern', 'fire', 'cold']);
export const ARRIVE = Object.freeze(['day', 'dusk', 'night', 'any']);
export const FACTION_KINDS = Object.freeze(['traders', 'knights', 'raiders', 'thieves', 'pilgrims']);
export const DEED_CATS = Object.freeze(['founding', 'craft', 'war', 'depth', 'people', 'crown']);
export const ANIMAL_KINDS = Object.freeze(['farm', 'wild', 'beast', 'cave']);
export const PLANT_KINDS = Object.freeze(['crop', 'tree', 'bush', 'wild']);
export const BREAK_SEV = Object.freeze(['minor', 'major', 'extreme']);
export const RAIDER_KINDS = Object.freeze(['hollow', 'reaver', 'gutterkin', 'beast']);
// Great beasts (EMBERCROWN-FORTRESS.md 3.12): where a beast's lair is and the world causes (2.10) that can
// wake it. A beast is never summoned: it comes only while one of its causes holds.
export const BEAST_LAIRS = Object.freeze(['eyrie', 'cavern', 'deep', 'sleep']);
export const INCIDENT_SRCS = Object.freeze(['ladder', 'deep', 'wild', 'waves', 'razing', 'figure', 'road', 'liege', 'world', 'fire', 'mood', 'taint', 'wet', 'air', 'mining', 'climate', 'stores', 'hearth', 'dig', 'sky', 'retired']);
export const CAUSE_KINDS = Object.freeze(['grievance', 'rumour', 'opened_cavern', 'near_lair', 'woken_seep', 'hunger', 'hard_winter', 'seal']);
// Add-on forms (3.7): a structure beside the bench, or a master set.
export const ADDON_FORMS = Object.freeze(['structure', 'master']);
/** Build stages (14.5-14.10). A structure or recipe names the stage that introduces it; menus and
 *  the bot show only what `availableIn(def, stage)` allows (the Stage 1a slice is '1a'). */
export const STAGES = Object.freeze(['1a', '1b', '2', '3', '4']);
/** True when def `d` (a structure or recipe; untagged defs count as Stage 2) is available at `stage`. */
export const availableIn = (d, stage) => STAGES.indexOf(d && d.stage ? d.stage : '2') <= STAGES.indexOf(stage);
/** Material groups an item kind comes in (item.mat is one group or a list; [] when it has none). */
export const matGroupsOf = (it) => (!it || !it.mat ? [] : Array.isArray(it.mat) ? it.mat : [it.mat]);
/** Rule hooks content may name in addon.adds.rules and perk.grants.rule (code owners implement them). */
export const RULE_IDS = Object.freeze([
  'cutInPlace', 'matchedSet', 'temper', 'refit', 'meltDown', 'feastDay', 'tavernService', 'calmingTea', 'drillHour',
  'shootingMatch', 'cellarAgeing', 'quickShoring', 'seamFollower', 'caveSense', 'fieldSurgeon', 'stoneCarver', 'hearthCook',
]);
/** Modifier engine (13.3, A's core/mods.js): { key, op, value, when? }. Keys are dotted, from these roots. */
export const MOD_ROOTS = Object.freeze(['work', 'learn', 'quality', 'need', 'mood', 'thought', 'break', 'dmg', 'armour', 'move',
  'carry', 'light', 'heat', 'beauty', 'glare', 'comfort', 'yield', 'price', 'research', 'threat', 'hp', 'rot', 'tend', 'warn', 'claim', 'fire', 'cold']);
export const MOD_OPS = Object.freeze(['add', 'pct', 'set', 'flag']);
// ---- Peoples (EMBERCROWN-WORLD.md 4.1-4.3, W4.1) ---------------------------------------------
export const DIETS = Object.freeze(['omni', 'herb', 'mineral']);
/** Settlement styles (4.1; js/data/realm/civkinds.js SETTLE_KINDS). */
export const SETTLE_STYLES = Object.freeze(['town', 'hold', 'grove', 'nomad', 'stilt', 'warren', 'kiln']);
/** Value keys an ancestry may bias: the personality values (js/data/personality.js VALUES) plus coin, thrift, hospitality and reverence. */
export const VALUE_KEYS = Object.freeze(['craft', 'kin', 'order', 'valour', 'coin', 'thrift', 'hospitality', 'reverence']);
/** The five faction role keys (G7). */
export const ROLE_KEYS = Object.freeze(['league', 'hearthwatch', 'gutterkin', 'ashfang', 'pilgrims']);
export const REALM_BIOME_IDS = Object.freeze(REALM_BIOMES.map((b) => b.id));
export const LEVEL_IDS = Object.freeze(LEVELS.map((b) => b.id));
// ---- Creeds and festivals (EMBERCROWN-WORLD.md 5 rows 16-17; registered by W6.0) ----------------
/** Civ kinds (js/data/realm/civkinds.js): a creed's `civs` are the kinds whose lieges hold it. */
export const CIVKIND_IDS = Object.freeze(CIVKINDS.map((k) => k.id));
/** When a festival falls: a fixed calendar `day`, the hold's founding day (the Annals), or its creed's day. */
export const FESTIVAL_ON = Object.freeze(['date', 'founding', 'creed']);
/** The festival quality inputs (5 row 17); `weights` is a percent per input and sums to 100. */
export const FESTIVAL_INPUTS = Object.freeze(['food', 'drink', 'music', 'room']);
/** Where an extra need refills (4.2). */
export const NEED_SOURCES = Object.freeze(['sky', 'skylight', 'shaft', 'pool', 'bath', 'rain', 'forge', 'furnace', 'kiln', 'hearth', 'ember']);
/** Rig (7.2 item 5): head shapes and part slots the data-driven people rig draws. */
export const RIG_HEADS = Object.freeze(['oval', 'round', 'long', 'broad', 'thin']);
export const RIG_PARTS = Object.freeze(['ears', 'horns', 'tusks', 'frills', 'tail', 'snout', 'mantle', 'ridge', 'stripe', 'lantern', 'core', 'crown', 'wrap', 'hands', 'hooves', 'cracks',
  'quills', 'crest', 'whiskers', 'facets', 'wings', 'beak']);   // PEOPLES3: Quillet, Ostrel, Rillkin, Lithen, Corvane
/** Law effect keys (js/data/laws.js LAW_DATA; logic M js/game/city/laws.js): integer sizes, percents end in Pct. */
export const LAW_EFFECTS = Object.freeze(['sentence', 'crimePct', 'workPct', 'learnPct', 'moodAdd', 'restHours', 'qualityAdd', 'guildPower', 'coinsSeason',
  'tradePct', 'migrantsPct', 'goodwill', 'pactEase', 'commonsStanding', 'watchStanding', 'templeStanding', 'kinStanding']);
/** Who heads the hold under each Rule option. */
export const GOV_HEADS = Object.freeze(['liege', 'founder', 'speaker', 'guilds', 'priest', 'marshal']);
/** The neutral values of the optional ancestry fields (4.1): a row that leaves a field out plays as this. */
export const ANCESTRY_DEFAULTS = Object.freeze({
  playable: 'start', hunger: 100, diet: 'omni', needs: Object.freeze([]), comfortC: Object.freeze([10, 25]), band: null, swim: false, carry: 100,
  sleepH: 8, dormantH: 0, lifespan: Object.freeze([18, 60, 90]), values: Object.freeze({}), ethic: Object.freeze([0, 0, 0, 0, 0, 0, 0, 0]), build: null,
  relations: Object.freeze({}), roleRel: Object.freeze({}), homeBiomes: Object.freeze({ greenvale: 1 }), settle: 'town', water: false, open: false,
  relief: 0, guard: 0, under: false, heal: 'medicine', births: 'normal', light: 0, trade: 100, mods2: Object.freeze([]), thoughts: Object.freeze({}),
  rig: Object.freeze({ h: 15, w: 0, head: 'oval', parts: Object.freeze([]) }), drinkLean: 'drinks',
  circleBias: Object.freeze({}), lawLean: Object.freeze([]), typeLean: Object.freeze({}),
});
/** One ancestry field with its neutral default (4.1). Callers on the pre-W4 rows read it only while PEOPLES2 is on. */
export const ancField = (a, k) => (a && a[k] !== undefined ? a[k] : ANCESTRY_DEFAULTS[k]);
const MOD_KEY_RE = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9_]+){0,3}$/;
const WHEN_RE = /^[a-z][a-zA-Z0-9]*(:[a-z0-9_]+)?$/;
const SEASONS_RE = /^[TBAD]{1,4}$/;            // Thaw, Bright (Highsun), Ashfall, Deepcold
const PLACEHOLDER_RE = /\{([a-zA-Z0-9_]+)\}/g;
// Emoji, pictographs, dingbats, variation selector 16 and zero-width joiner (no emoji, 14.1 brief).
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/u;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B-\u001F\u007F]/;

/** Kinds whose ids are fixed by core contracts (C2) rather than by data files. */
export const STATIC_KINDS = Object.freeze({ skill: SKILL_IDS, work: WORK_IDS, need: NEED_IDS, attr: ATTR_IDS, part: PART_IDS });
/** Content kinds named by command validators (core/commands.js setContentLookup) -> registry kind. */
export const COMMAND_KINDS = Object.freeze({ structure: 'structure', material: 'material', role: 'role', recipe: 'recipe',
  tech: 'tech', perk: 'perk', stamp: 'stamp', outfit: 'outfit', item: 'item',
  zonePreset: 'zonePreset', crop: 'plant', town: 'town' });

// ---- Field descriptors ---------------------------------------------------------------------
const D = (t, o = {}) => Object.freeze({ t, ...o });
export const T = Object.freeze({
  id: () => D('id'),
  str: (max = 48) => D('str', { max }),
  text: (max = 400) => D('text', { max }),
  int: (min = 0, max = 1e9) => D('int', { min, max }),
  pct: (min = 0, max = 10000) => D('int', { min, max }),
  bool: () => D('bool'),
  oneOf: (vals) => D('enum', { vals }),
  ref: (kind) => D('ref', { kind }),
  refs: (kind, min = 0, max = 64) => D('refs', { kind, min, max }),
  list: (item, min = 0, max = 256) => D('list', { item, min, max }),
  obj: (fields) => D('obj', { fields }),
  map: (key, val) => D('map', { key, val }),
  stock: (min = 1) => D('stock', { min }),
  range: (min = 0, max = 1e9) => D('range', { min, max }),
  mods: () => D('mods'),
  fn: () => D('fn'),
  json: () => D('json'),
});
const opt = (d) => Object.freeze({ ...d, opt: true });
const { id, str, text, int, pct, bool, oneOf, ref, refs, list, obj, map, stock, range, mods, fn, json } = T;
const size = () => list(int(1, 8), 2, 2);
/** One material group, or a list of 2-4 (furniture that comes in wood or stone). */
const matGroups = () => D('matGroups');
const light = () => obj({ lvl: int(1, 3), r: int(1, 24), fuel: opt(obj({ k: ref('item'), perDay: int(1, 100) })) });

// ---- Schemas per kind ----------------------------------------------------------------------
// fields: descriptor per field (unknown fields are errors). check(def, c): custom rules.
export const SCHEMAS = {
  balance: { fields: { id: id(), values: json() } },
  // materials.js (6.1)
  material: { fields: { id: id(), name: str(), group: oneOf(MAT_GROUPS), hp: pct(1, 1000), work: pct(1, 1000),
    beauty: int(-10, 50), value: pct(1, 100000), tags: opt(list(oneOf(MAT_TAGS))), insul: opt(pct(0, 1000)),
    vsHollow: opt(pct(0, 1000)), armour: opt(pct(0, 1000)), fuelD: opt(int(1, 100)), tint: opt(str(9)) } },
  // items.js (5.5, 5.6, 6.2, 6.6)
  itemCat: { fields: { id: id(), name: str(), parent: opt(ref('itemCat')) } },
  item: {
    fields: { id: id(), name: str(), cat: ref('itemCat'), stack: int(1, 1000), mass: int(0, 1000), value: int(0, 1000000),
      mat: opt(matGroups()), shelfD: opt(int(1, 1000)), roofRotPct: opt(pct(0, 100)), food: opt(obj({ kind: oneOf(FOOD_KINDS), nutr: int(1, 100), joy: opt(int(0, 20)) })),
      slot: opt(oneOf(APPAREL_SLOTS)), tags: opt(list(oneOf(ITEM_TAGS))), art: opt(str()), text: opt(text()),
      // Stage 2 (6.6): weapon stats (dmg per hit, speed percent, reach in tenths of a tile: 10 melee,
      // 15 a spear's reach, 80 a shortbow), worn protection (armour percent of damage stopped, insul
      // degrees C of cold kept off), modifiers while carried or worn (a pick: work.mine +25%),
      // medicine potency (tend quality percent) and fuel value (percent of one wood).
      weapon: opt(obj({ dmg: int(1, 100), speed: pct(10, 300), reach: int(10, 200), mods: opt(mods()) })),
      wear: opt(obj({ armour: pct(0, 90), insul: int(0, 40) })), mods: opt(mods()), med: opt(pct(1, 300)), fuel: opt(pct(1, 10000)) },
    check(d, c) {
      if (d.slot && d.stack !== 1) c.err('slot', 'apparel and gear must have stack 1');
      if (d.weapon && d.stack !== 1) c.err('weapon', 'a weapon must have stack 1');
      if (d.wear && !d.slot) c.err('wear', 'worn protection needs an apparel slot');
    },
  },
  zonePreset: { fields: { id: id(), name: str(), cats: refs('itemCat', 1), pri: int(0, 3), text: opt(text()) } },
  outfit: { fields: { id: id(), name: str(), allow: opt(refs('itemCat')), text: opt(text()) } },
  // quality.js (5.8)
  quality: { fields: { id: id(), name: str(), min: int(-99, 99), value: pct(), beauty: pct(), comfort: pct(), armour: pct(), dmg: pct() } },
  // plants.js (6.5; owner B)
  plant: { fields: { id: id(), name: str(), kind: oneOf(PLANT_KINDS), days: int(1, 400), yield: stock(), minTemp: int(-30, 45),
    sow: bool(), underground: opt(bool()), dark: opt(bool()), perennial: opt(bool()), tech: opt(ref('tech')), art: opt(str()) } },
  // animals.js (6.5, 9.2)
  animal: { fields: { id: id(), name: str(), kind: oneOf(ANIMAL_KINDS), hp: int(1, 2000), speed: pct(10, 400), size: int(1, 4),
    tame: opt(int(0, 20)), hostile: opt(bool()), pts: opt(int(1, 5000)), products: opt(list(obj({ k: ref('item'), n: int(1, 100), everyD: int(1, 40) }))),
    butcher: opt(stock()), art: opt(str()) } },
  // recipes.js (6.4)
  recipe: {
    fields: { id: id(), name: str(), bench: refs('structure', 1), in: list(obj({ k: opt(ref('item')), cat: opt(ref('itemCat')), n: int(1, 1000), mat: opt(ref('material')) }), 1, 8),
      // out.mat: a fixed material for the product (bronze from copper and tin; E's bills.js reads it)
      out: list(obj({ k: ref('item'), n: int(1, 1000), matFrom: opt(int(0, 7)), mat: opt(ref('material')) }), 1, 8), skill: ref('skill'), work: int(1, 10000),
      minSkill: int(0, 20), quality: bool(), tech: opt(ref('tech')), addon: opt(ref('addon')), xp: opt(int(0, 100000)), stage: oneOf(STAGES), text: opt(text()),
      // waitH: game hours the loaded batch then sits unattended before it can be taken out (cask, smokehouse, tannery, charcoal kiln)
      waitH: opt(int(1, 240)),
      mix: opt(id()) },   // v0.10.3 MIX: the delivery this recipe makes (js/data/alchemy.js): its bill names the mixture, and so what goes in
    check(d, c) {
      (d.in || []).forEach((x, i) => { if (!x || (x.k ? 1 : 0) + (x.cat ? 1 : 0) !== 1) c.err(`in[${i}]`, 'needs exactly one of k or cat'); });
      (d.out || []).forEach((x, i) => {
        if (x && x.matFrom !== undefined && x.matFrom >= (d.in || []).length) c.err(`out[${i}].matFrom`, 'points past the ingredient list');
        if (x && x.matFrom !== undefined && x.mat) c.err(`out[${i}]`, 'needs at most one of matFrom or mat');
      });
    },
  },
  // structures/*.js (7.1)
  structure: {
    fields: { id: id(), name: str(), cat: oneOf(STRUCT_GROUPS), kind: oneOf(STRUCT_KINDS), size: size(), cost: opt(stock()),
      costByMat: opt(list(obj({ cat: ref('itemCat'), n: int(1, 1000) }), 1, 4)), item: opt(ref('item')), work: opt(int(0, 100000)),
      hp: opt(int(1, 100000)), tech: opt(ref('tech')), tier: opt(ref('tier')), band: opt(ref('tier')), claim: opt(bool()), claimR: opt(int(1, 40)),
      needs: opt(list(oneOf(PLACE_NEEDS))), beauty: opt(int(-20, 50)), comfort: opt(pct(0, 300)), light: opt(light()), heat: opt(int(0, 1000)),
      roomRole: opt(ref('room')), cap: opt(int(1, 16)),
      reach: opt(obj({ svc: oneOf(['water', 'faith', 'watch', 'news']), r: int(1, 64) })),
      workbench: opt(obj({ workType: ref('work'), addons: opt(refs('addon')), workplace: opt(bool()),
        autoBills: opt(list(obj({ recipe: ref('recipe'), mode: oneOf(BILL_MODES), n: int(1, 1000), perCol: opt(bool()) }), 0, 10)) })),
      levels: opt(list(obj({ name: str(), tech: opt(ref('tech')), tier: opt(ref('tier')), cost: stock(), work: int(1, 100000) }), 1, 4)),
      stages: opt(list(obj({ name: str(), cost: stock(), work: int(1, 1000000) }), 1, 3)),
      flags: opt(list(oneOf(STRUCT_FLAGS))), art: str(), ancestry: opt(ref('ancestry')), mods: opt(mods()), stage: oneOf(STAGES), text: opt(text()),
      // C5.1 (EMBERCROWN-CITY.md 6.1): the city type score's built input; 'sig' marks a signature structure
      tags: opt(list(oneOf(CITY.STRUCT_TAGS), 1, 4)),
      // Stage 2: storage furniture and buildings (5.5, 7.4): stacks held per tile (or in all), the categories
      // they take (default any), the rot percent while stored (100 = normal; 0 = frozen) and whether thieves
      // take longer (theftPct). E's stockpiles read it.
      store: opt(obj({ stacks: int(1, 64), cats: opt(refs('itemCat', 1)), rotPct: opt(pct(0, 100)), theftPct: opt(pct(100, 1000)), vermin: opt(bool()) })) },
    check(d, c) {
      if (c.group && d.cat !== c.group) c.err('cat', `must be '${c.group}' in this file`);
      if ((d.flags || []).includes('prestige') && d.cat !== 'prestige') c.err('flags', 'prestige buildings live in structures/prestige.js');
      if (d.cat === 'prestige' && d.mods && d.mods.length) c.err('mods', 'a prestige building has no percentage effects (3.11)');
      const shell = (d.flags || []).includes('start');
      if (d.kind === 'construct' && !d.cost && !d.costByMat && !d.stages && !shell) c.err('cost', 'a construct needs cost, costByMat or stages');
      if (d.kind !== 'construct' && (d.cost || d.costByMat)) c.err('cost', `a ${d.kind} has no build cost (furniture is crafted, zones are painted)`);
      if (d.kind !== 'furniture' && d.item) c.err('item', 'only furniture installs an item');
    },
  },
  // rooms.js (7.11, 10.11)
  room: { fields: { id: id(), name: str(), order: int(0, 100), match: obj({ any: opt(refs('structure')), count: opt(int(1, 20)),
    workbench: opt(bool()), underground: opt(bool()), fallback: opt(bool()) }), thoughts: opt(list(int(-20, 20), 6, 6)), text: opt(text()) } },
  roomTier: { fields: { id: id(), name: str(), min: int(0, 100000) } },
  stamp: { fields: { id: id(), name: str(), room: ref('room'), minSize: int(3, 20), bench: opt(bool()), preset: opt(ref('zonePreset')),
    furnish: list(obj({ def: ref('structure'), per: opt(int(1, 100)) }), 0, 8), lights: opt(int(0, 4)), stage: opt(oneOf(STAGES)) } },
  // research.js (7.12)
  era: { fields: { id: id(), name: str(), tier: ref('tier'), scale: opt(oneOf(['town', 'city', 'great'])) } },
  // discover.k narrows the event to one kind, as deed goals do (oreFound k 'clay'; K's discover() matches it)
  tech: { fields: { id: id(), name: str(), era: ref('era'), cost: int(0, 5000), discover: opt(obj({ event: str(), k: opt(str()), effect: oneOf(['free', 'half']) })), text: opt(text()) } },
  // tiers.js (8.4)
  // v0.6.2 (no Hearth): a rank also needs every structure in `bld` finished and every tech in `techs` known
  tier: { fields: { id: id(), name: str(), abbr: str(3), i: int(0, 5), wealth: int(0, 10000000), colonists: int(0, 40),
    bld: opt(refs('structure', 0, 4)), techs: opt(refs('tech', 0, 4)), waystones: int(-1, 100), text: text() } },
  // renown.js (EMBERCROWN-FORTRESS.md 3.10): never gates anything; lean is cause kind -> weight percent
  renown: { fields: { id: id(), name: str(), epithet: str(64), threshold: int(1, 100000), measures: list(id(), 1, 6), visitor: str(80),
    lean: opt(map(oneOf(CAUSE_KINDS), pct(1, 1000))), text: text() } },
  // addons.js (3.7)
  addon: { fields: { id: id(), name: str(), bench: refs('structure', 1, 3), form: oneOf(ADDON_FORMS),
    adds: obj({ recipes: opt(refs('recipe')), toils: opt(list(id())), structures: opt(refs('structure')), rules: opt(list(oneOf(RULE_IDS))) }),
    text: text(), also: opt(text(80)) },
    check(d, c) { const a = d.adds || {}; if (!(a.recipes || []).length && !(a.toils || []).length && !(a.structures || []).length && !(a.rules || []).length) c.err('adds', 'an add-on must add a verb (3.7: recipes, toils, structures or rules)'); } },
  // starts.js (8.5)
  start: { fields: { id: id(), name: str(), default: opt(bool()), hard: opt(bool()),
    band: list(obj({ anc: opt(ref('ancestry')), any: opt(bool()), liege: opt(bool()), worn: opt(bool()), hurt: opt(bool()),
      req: opt(obj({ skill: ref('skill'), min: int(0, 20) })) }), 1, 7),
    tithePct: opt(pct(1, 50)), reach: opt(oneOf(['in', 'out'])),
    items: stock(), animals: opt(map(ref('animal'), int(1, 20))),
    map: obj({ biome: str(), mountainD: opt(int(0, 64)), cavernD: opt(int(0, 64)), edge: opt(str()) }),
    story: opt(obj({ firstMajorD: opt(int(0, 40)), wandererD: opt(int(0, 40)) })), text: text() },
    check(d, c) { (d.band || []).forEach((b, i) => { if (b && !b.anc === !b.any) c.err(`band[${i}]`, 'needs exactly one of anc or any'); }); } },
  // factions.js, traders.js (9.8)
  faction: { fields: { id: id(), name: str(), kind: oneOf(FACTION_KINDS), goodwill: bool(), start: int(-100, 100), text: text() } },
  town: { fields: { id: id(), name: str(), faction: ref('faction'), days: range(1, 20), text: opt(text()) } },
  trader: { fields: { id: id(), name: str(), tier: ref('tier'), faction: opt(ref('faction')), sells: refs('itemCat', 1), buys: refs('itemCat', 1),
    buyPct: pct(1, 1000), sellPct: pct(1, 1000), river: opt(bool()), text: text() } },
  // deeds.js
  deed: { fields: { id: id(), name: str(), cat: oneOf(DEED_CATS), goal: obj({ event: str(), n: int(1, 100000), k: opt(str()) }), hidden: opt(bool()), text: text() } },
  // advice.js (10.10)
  // go.def: the structure a 'place' tool starts with (I's card: { kind: 'place', def })
  advice: { fields: { id: id(), text: text(120), when: fn(), score: fn(), go: obj({ panel: opt(id()), tool: opt(id()), def: opt(ref('structure')) }), cooldownD: opt(int(0, 40)),
    stage: opt(oneOf(STAGES)) },
    check(d, c) { if (d.go && !d.go.panel === !d.go.tool) c.err('go', 'needs exactly one of panel or tool'); } },
  // worktypes.js (5.1)
  worktype: { order: 'work', fields: { id: id(), name: str(), skills: refs('skill', 0, 2), givers: list(id(), 1, 8), text: text() } },
  // text/*.js
  text: { fields: { id: id(), text: opt(text(600)), variants: opt(list(text(600), 1, 32)), vars: opt(list(id())) },
    check(d, c) {
      if (!d.text === !d.variants) { c.err('text', 'needs exactly one of text or variants'); return; }
      const vars = new Set(d.vars || []);
      for (const t of d.text ? [d.text] : d.variants) for (const m of String(t).matchAll(PLACEHOLDER_RE)) if (!vars.has(m[1])) c.err('vars', `placeholder {${m[1]}} is not listed in vars`);
    } },
  // ---- F's files (people, 4.x, 5.1, 8.1) --------------------------------------------------
  skill: { order: 'skill', fields: { id: id(), name: str(), attr: ref('attr'), key: bool(), work: refs('work', 0, 4), text: opt(text()) } },
  trait: { fields: { id: id(), name: str(), excl: opt(ref('trait')), weight: int(0, 100), mods: mods(), text: text() } },
  // need.stage: the build stage whose sim runs this need (Stage 1b: food, rest, light; joy and
  // warmth from Stage 2). thoughts: condition thoughts by threshold; the lowest `below` that holds wins.
  need: { order: 'need', fields: { id: id(), name: str(), fallPerDay: int(0, 1000), thoughts: list(obj({ below: int(0, 100), thought: ref('thought') }), 0, 4),
    stage: opt(oneOf(STAGES)), text: opt(text()) } },
  // thought.durationH 0 = a condition thought (lasts while its cause holds); text is the card line.
  thought: { fields: { id: id(), label: str(64), value: int(-50, 50), durationH: int(0, 2400), stack: opt(obj({ max: int(1, 20), decay: pct(0, 100) })), tags: opt(list(id())),
    text: opt(text()) } },
  // break.stage: the stage whose sim has this break's behaviour (job); later ones are skipped.
  break: { fields: { id: id(), name: str(), sev: oneOf(BREAK_SEV), hours: range(1, 48), trait: opt(ref('trait')), job: opt(id()), stage: opt(oneOf(STAGES)), text: text() } },
  // ancestry (EMBERCROWN-WORLD.md 4.1, 4.3): every field after `text` is optional and its absence is the neutral
  // (human-like) default of ANCESTRY_DEFAULTS. On the four rows that predate W4 the new fields (and mods2, the
  // modifiers they gain) are read only while PEOPLES2 is on; the six new rows are gated (gate: 'PEOPLES2').
  ancestry: { fields: { id: id(), name: str(), learn: opt(map(ref('skill'), pct(10, 400))), mods: mods(), art: opt(str()),
    passions: opt(int(0, 3)), look: opt(obj({ skin: int(1, 16), hair: int(1, 16), hairC: int(1, 16), beard: int(1, 16), cloth: int(1, 16) })), text: text(),
    playable: opt(oneOf(['start', 'semi'])), quirk: opt(text(160)), hunger: opt(pct(25, 300)), diet: opt(oneOf(DIETS)),
    needs: opt(refs('extraNeed', 0, 3)), comfortC: opt(range(-20, 50)), band: opt(oneOf(LEVEL_IDS)), swim: opt(bool()), carry: opt(pct(25, 300)),
    sleepH: opt(int(0, 16)), dormantH: opt(int(1, 12)), lifespan: opt(list(int(1, 600), 3, 3)), values: opt(map(oneOf(VALUE_KEYS), int(-2, 2))),
    ethic: opt(list(int(-2, 2), 8, 8)), build: opt(obj({ mats: opt(refs('material', 0, 6)), roomTag: opt(id()), thought: ref('thought') })),
    relations: opt(map(ref('ancestry'), int(-2, 2))), roleRel: opt(map(oneOf(ROLE_KEYS), int(-2, 2))),
    homeBiomes: opt(map(oneOf(REALM_BIOME_IDS), int(0, 3))), settle: opt(oneOf(SETTLE_STYLES)), water: opt(bool()), open: opt(bool()),
    relief: opt(int(0, 3)), guard: opt(int(0, 5)), under: opt(bool()), heal: opt(oneOf(['medicine', 'mason'])), births: opt(oneOf(['normal', 'none', 'rite'])),
    light: opt(int(1, 4)), trade: opt(pct(50, 150)), mods2: opt(mods()), thoughts: opt(map(id(), ref('thought'))),
    rig: opt(obj({ h: int(10, 18), w: int(-2, 3), head: oneOf(RIG_HEADS), parts: opt(list(oneOf(RIG_PARTS), 0, 6)), hairless: opt(bool()) })),
    drinkLean: opt(oneOf(['drinks', 'abstain'])), circleBias: opt(map(oneOf(POLITY.FAMILY_IDS), int(-2, 2))), lawLean: opt(list(str(32), 0, 6)),
    typeLean: opt(map(id(), int(-2, 2))) },
    check(d, c) {
      const L = d.lifespan; if (Array.isArray(L) && !(L[0] < L[1] && L[1] < L[2])) c.err('lifespan', 'must be [adult, old, max] rising');
      if (d.relations && d.relations[d.id] !== undefined) c.err('relations', 'a people has no relation offset with itself');
      if (d.dormantH && d.sleepH !== 0) c.err('dormantH', 'dormancy replaces sleep: set sleepH 0');
      if (d.playable === 'semi' && d.gate === undefined) c.err('playable', 'a semi-playable people is new content: gate it');
    } },
  // names (4.6): first and family lists (a colonist is `first family`, or `first<join>family`); titles are figure
  // title templates over {first}, {family} and {place} (world figures, "Old Brask of the Long Halls").
  names: { fields: { id: id(), first: list(str(16), 2), family: list(str(24), 2), join: opt(oneOf([' ', '-'])), titles: opt(list(str(48), 1, 8)) },
    check(d, c) { for (const [i, t] of (d.titles || []).entries()) for (const m of String(t).matchAll(PLACEHOLDER_RE)) if (!['first', 'family', 'place'].includes(m[1])) c.err(`titles[${i}]`, `unknown placeholder {${m[1]}}`); } },
  // backstory.anc: the people this story belongs to (only they roll it, W4.2); none = anyone.
  backstory: { fields: { id: id(), name: str(), slot: oneOf(['child', 'adult']), title: str(), skills: map(ref('skill'), int(-6, 8)),
    disables: opt(refs('work', 0, 2)), trait: opt(ref('trait')), anc: opt(ref('ancestry')), text: opt(text()) } },
  // extraNeed (4.2; needs.js): the per-ancestry needs sky, damp and heat. Not positional (the saved need array keeps
  // NEED_IDS); only a colonist whose ancestry lists one has it. fallPerDay and refillPerH in points (0-100);
  // `outsidePct`: the fall above ground in Highsun; `r`: the reach of a source in tiles.
  extraNeed: { fields: { id: id(), name: str(), fallPerDay: int(0, 1000), refillPerH: int(1, 100), sources: list(oneOf(NEED_SOURCES), 1, 8),
    thoughts: list(obj({ below: int(0, 100), thought: ref('thought') }), 0, 4), outsidePct: opt(pct(100, 400)), r: opt(int(1, 12)),
    stage: opt(oneOf(STAGES)), text: opt(text()) } },
  perk: { fields: { id: id(), skill: ref('skill'), lvl: oneOf([10, 15, 20]), name: str(), text: text(),
    grants: obj({ toil: opt(id()), recipe: opt(ref('recipe')), rule: opt(oneOf(RULE_IDS)) }), mods: mods() },
    check(d, c) { const g = d.grants || {}; if (((g.toil ? 1 : 0) + (g.recipe ? 1 : 0) + (g.rule ? 1 : 0)) > 1) c.err('grants', 'a perk grants at most one hook (8.1)'); } },
  profession: { fields: { id: id(), name: str(), skill: ref('skill'), look: opt(str()) } },
  role: { fields: { id: id(), name: str(), icon: str(24), prio: map(ref('work'), int(1, 4)), soldier: bool(), all: opt(int(1, 4)), stage: opt(oneOf(STAGES)) },
    check(d, c) { if (!d.all && !Object.keys(d.prio || {}).length) c.err('prio', 'a role needs key work or all'); } },
  emberDemand: { fields: { id: id(), skill: ref('skill'), tier: ref('tier'), mats: stock(), deep: stock() } },
  // ---- Creeds (creeds.js, W6.4a; logic F js/game/people/creed.js) -------------------------------
  // tenets: what the faithful react to; `act` is an act key F's creed.js matches (a felled tree, a fire let
  // out, a burial), `thought` the reaction (its sign says approve or offend; tenet thoughts live in creeds.js).
  // shrine: the structure id of the creed's shrine or altar (W6.3 rows; checked once structures exist).
  // rite: the yearly observance on `day`. peoples / civs: whose creed it is (a colonist takes their
  // people's or liege's creed at 70 %, 5 row 16). ethic: the creed's lean on the 8 axes (G13), for matching.
  creed: { fields: { id: id(), name: str(), text: text(), tenets: list(obj({ act: id(), thought: ref('thought'), text: opt(text(160)) }), 1, 6),
    shrine: id(), rite: obj({ name: str(), hours: int(1, 24), text: opt(text(160)) }),
    day: obj({ season: oneOf(SEASONS), day: int(1, DAYS_PER_SEASON) }),
    peoples: opt(refs('ancestry', 0, 10)), civs: opt(list(oneOf(CIVKIND_IDS), 0, 12)), ethic: opt(list(int(-2, 2), 8, 8)), art: opt(str()) },
    check(d, c) {
      const acts = (d.tenets || []).map((t) => t && t.act);
      if (new Set(acts).size !== acts.length) c.err('tenets', 'each tenet names a different act');
    } },
  // ---- Festivals (festivals.js, W6.4b; logic K js/game/colony/festivals.js) ------------------------
  // on: 'date' needs `day`; 'creed' needs `creed` (the festival falls on the creed's day); 'founding' needs
  // neither. weights: percent of quality from each input (FESTIVAL_INPUTS), summing to 100. thoughts: by
  // quality (0-100), the highest `min` reached wins; `min` rises. renown: points to a renown measure (a deed).
  festival: { fields: { id: id(), name: str(), text: text(), on: oneOf(FESTIVAL_ON),
    day: opt(obj({ season: oneOf(SEASONS), day: int(1, DAYS_PER_SEASON) })), creed: opt(ref('creed')), hours: opt(int(1, 24)),
    weights: obj({ food: int(0, 100), drink: int(0, 100), music: int(0, 100), room: int(0, 100) }),
    thoughts: list(obj({ min: int(0, 100), thought: ref('thought') }), 1, 4),
    renown: opt(obj({ measure: id(), pts: int(1, 1000) })), art: opt(str()) },
    check(d, c) {
      if ((d.on === 'date') !== !!d.day) c.err('day', "a 'date' festival needs day; others have none");
      if ((d.on === 'creed') !== !!d.creed) c.err('creed', "a 'creed' festival needs creed; others have none");
      const w = d.weights || {};
      if (FESTIVAL_INPUTS.reduce((a, k) => a + (w[k] | 0), 0) !== 100) c.err('weights', 'must sum to 100');
      (d.thoughts || []).forEach((t, i, a) => { if (i && t && a[i - 1] && t.min <= a[i - 1].min) c.err(`thoughts[${i}].min`, 'must rise'); });
    } },
  // ---- Circles and the law book (js/data/city/circles.js, js/data/laws.js LAW_DATA; C3.1, EMBERCROWN-CITY.md 5) ---
  // Cross-row rules (demand `what` by kind, every option backed or opposed, rivalry sides) are in polityChecks.
  circle: { fields: { id: id(), name: str(), family: oneOf(POLITY.FAMILY_IDS), forms: int(1, 200), pct: opt(pct(1, 100)), text: text(160),
    skills: opt(refs('skill', 1, 3)), work: opt(refs('work', 1, 3)), creed: opt(ref('creed')), tech: opt(ref('tech')), hall: ref('room'),
    domain: opt(ref('renown')), art: opt(str()) },
    check(d, c) {
      const g = d.family === 'guild', t = d.family === 'temple';
      if (g !== !!(d.skills && d.work)) c.err('skills', 'a guild (and only a guild) names skills and work');
      if (t !== !!d.creed) c.err('creed', 'a temple (and only a temple) names its creed');
    } },
  circleDemand: { fields: { id: id(), circle: opt(ref('circle')), family: opt(oneOf(POLITY.FAMILY_IDS)), kind: oneOf(POLITY.DEMAND_KIND_IDS),
    what: str(32), mat: opt(ref('material')), tier: opt(ref('roomTier')), n: int(1, 500), days: int(1, 224), weight: int(1, 50), text: text(160) },
    check(d, c) {
      if (!d.circle === !d.family) c.err('circle', 'exactly one of circle or family');
      if ((d.kind === 'build' && d.what !== 'need') !== !!d.tier) c.err('tier', 'a build demand for a room names its tier; no other demand does');
      if (d.mat && !['make', 'keep'].includes(d.kind)) c.err('mat', 'only make and keep demands name a material');
    } },
  rivalry: { fields: { id: id(), a: id(), b: id(), why: oneOf(['ethic', 'interest', 'office']), dist: opt(int(1, 4)), law: opt(ref('law')), item: opt(ref('item')),
    cost: int(1, 50), opinion: int(1, 30), text: text(160) },
    check(d, c) {
      if ((d.why === 'ethic') !== (d.dist !== undefined)) c.err('dist', 'an ethic rivalry (and only one) names dist');
      if (d.why === 'interest' && !d.law === !d.item) c.err('law', 'an interest rivalry names exactly one of law or item');
    } },
  lawCat: { fields: { id: id(), name: str(), order: int(1, 20), vote: oneOf(['majority', 'twothirds']), text: text(160) } },
  // ---- City types and scale (js/data/city/citytypes.js, text/names-city.js; C5.1, EMBERCROWN-CITY.md 6) ----------
  // Cross-row rules (signature rows, input keys, law options, no type gate anywhere) are in cityChecks.
  citytype: { fields: { id: id(), name: str(), epithet: str(40), order: int(1, 20), threshold: int(1, 100),
    weights: obj({ built: int(0, 100), people: int(0, 100), law: int(0, 100), renown: int(0, 100), place: int(0, 100) }),
    signature: refs('structure', 2, 2), built: map(oneOf(CITY.STRUCT_TAGS), int(1, 10)), rooms: opt(map(ref('room'), int(1, 10))),
    people: opt(map(id(), int(1, 10))), circles: opt(map(id(), int(1, 10))), creedPct: opt(pct(1, 100)),
    laws: opt(map(str(32), int(-10, 10))), renown: opt(map(ref('renown'), int(1, 10))), place: opt(map(oneOf(CITY.PLACE_FACTS), int(1, 10))),
    mods: map(oneOf(CITY.CITY_MOD_KEYS), int(-100, 100)), world: list(oneOf(CITY.WORLD_EFFECTS), 0, 4), text: text(160) },
    check(d, c) {
      const w = d.weights || {};
      if (CITY.INPUTS.reduce((a, k) => a + (w[k] | 0), 0) !== 100) c.err('weights', 'must sum to 100');
      if (w.law && !d.laws) c.err('laws', 'a law weight needs law rows');
      if (w.renown && !d.renown) c.err('renown', 'a renown weight needs renown rows');
      if (w.place && !d.place) c.err('place', 'a place weight needs place rows');
    } },
  scale: { fields: { id: id(), name: str(), order: int(1, 10), minAdults: int(0, 1000), districts: int(1, 6), opens: list(oneOf(CITY.SCALE_OPENS), 0, 6),
    gearworkCostPct: opt(int(-100, 0)), text: text(160) } },
  cityName: { fields: { id: id(), a: list(str(12), 4, 16), b: list(str(12), 4, 16), pats: list(str(48), 1, 6), district: list(str(48), 2, 8) },
    check(d, c) {
      const WORD = /^[A-Z][a-z]+$/, LOW = /^[a-z]+$/;
      (d.a || []).forEach((x, i) => { if (!WORD.test(x)) c.err(`a[${i}]`, 'one capitalised word'); });
      (d.b || []).forEach((x, i) => { if (!LOW.test(x)) c.err(`b[${i}]`, 'one lower-case word'); });
      (d.pats || []).forEach((p, i) => { const ph = placeholders(p); if (!ph.length || ph.some((x) => !['a', 'b', 'base'].includes(x))) c.err(`pats[${i}]`, 'uses only {a}, {b} and {base}'); });
      (d.district || []).forEach((p, i) => { const ph = placeholders(p); if (ph.join() !== 'base') c.err(`district[${i}]`, 'uses {base} once'); });
      if (!(d.pats || []).includes('{a}{b}')) c.err('pats', "must include '{a}{b}' (the base name)");
    } },
  law: { fields: { id: id(), cat: ref('lawCat'), name: str(), default: id(), cooldownDays: int(1, 224),
    options: list(obj({ id: id(), name: str(), text: text(160), backers: list(id(), 0, 6), opposers: list(id(), 0, 6),
      effects: map(oneOf(LAW_EFFECTS), int(-500, 500)), gov: opt(obj({ head: oneOf(GOV_HEADS), moot: oneOf(['none', 'advise', 'vote']), seats: oneOf(['power', 'guild', 'temple']) })) }), 2, 8) },
    check(d, c) {
      const ids = (d.options || []).map((o) => o && o.id);
      if (new Set(ids).size !== ids.length) c.err('options', 'option ids are unique within a law');
      if (!ids.includes(d.default)) c.err('default', 'must be one of the options');
      (d.options || []).forEach((o, i) => { if (o && ((d.cat === 'rule') !== !!o.gov)) c.err(`options[${i}].gov`, 'Rule options (and only they) name gov'); });
    } },
  // ---- H's files (threats, 9.x) ---------------------------------------------------------------
  storyteller: { fields: { id: id(), name: str(), majorD: range(1, 40), warnH: range(0, 36), minors: range(0, 20), boons: range(0, 20),
    ptsPct: pct(1, 1000), floorPct: pct(1, 1000), default: opt(bool()), text: text() } },
  incident: { fields: { id: id(), cat: oneOf(INCIDENT_CATS), minTier: ref('tier'), seasons: str(4), weight: int(0, 1000), cooldownD: int(0, 400),
    pts: opt(obj({ min: int(0, 5000), mult: pct(1, 1000) })), warnH: opt(range(0, 36)), arrive: oneOf(ARRIVE), src: oneOf(INCIDENT_SRCS), requires: opt(fn()), plan: opt(fn()),
    cast: opt(json()), after: opt(list(id())), tags: opt(list(oneOf(THREAT_TAGS))), letter: ref('text') },
    check(d, c) { if (typeof d.seasons === 'string' && !SEASONS_RE.test(d.seasons)) c.err('seasons', 'letters from TBAD'); } },
  raider: { fields: { id: id(), name: str(), kind: oneOf(RAIDER_KINDS), pts: int(1, 5000), hp: int(1, 100000), tags: opt(list(oneOf(THREAT_TAGS))), art: opt(str()) } },
  beast: { fields: { id: id(), name: str(), legend: opt(bool()), lair: oneOf(BEAST_LAIRS), causes: list(oneOf(CAUSE_KINDS), 1, 4), art: opt(str()), text: text() } },
  // ---- B's files (world, 3.2) -----------------------------------------------------------------
  rockLayer: { fields: { id: id(), name: str(), depth: range(1, 255), stones: refs('material', 1, 4), work: int(1, 1000) } },
  deposit: { fields: { id: id(), item: ref('item'), mat: opt(ref('material')), depth: range(1, 255), veins: range(0, 40), yield: int(1, 20), glow: opt(bool()) } },
};

// ---- Validation ----------------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

function badString(v, max) {
  if (typeof v !== 'string') return 'must be a string';
  if (!v.length) return 'must not be empty';
  if (v.length > max) return `longer than ${max} characters`;
  if (v.trim() !== v) return 'has leading or trailing spaces';
  if (EMOJI_RE.test(v)) return 'contains an emoji or pictograph (not allowed)';
  if (CONTROL_RE.test(v)) return 'contains a control character';
  return null;
}
function badJson(v, depth = 0) {
  if (depth > 12) return 'nested too deeply';
  if (v === null || typeof v === 'boolean') return null;
  if (typeof v === 'string') return EMOJI_RE.test(v) || CONTROL_RE.test(v) ? 'contains an emoji or control character' : null;
  if (typeof v === 'number') return Number.isFinite(v) ? null : 'must be a finite number';
  if (Array.isArray(v)) { for (const x of v) { const e = badJson(x, depth + 1); if (e) return e; } return null; }
  if (isObj(v)) { for (const k of Object.keys(v)) { const e = badJson(v[k], depth + 1); if (e) return `${k}: ${e}`; } return null; }
  return `type ${typeof v} is not plain data`;
}

/** Check one value against a descriptor. c = { err(path, msg), ref(kind, id, path) }. */
export function checkValue(d, v, path, c) {
  if (v === undefined || v === null) { if (!d.opt) c.err(path, 'is required'); return; }
  const e = (m) => c.err(path, m);
  switch (d.t) {
    case 'id': if (typeof v !== 'string' || !DATA_ID_RE.test(v)) e(`must be an id (${DATA_ID_RE})`); return;
    case 'str': case 'text': { const b = badString(v, d.max); if (b) e(b); return; }
    case 'int': if (!Number.isInteger(v)) e('must be an integer (multipliers are integer percents)'); else if (v < d.min || v > d.max) e(`must be ${d.min}..${d.max}`); return;
    case 'bool': if (typeof v !== 'boolean') e('must be true or false'); return;
    case 'enum': if (!d.vals.includes(v)) e(`must be one of ${d.vals.join(', ')}`); return;
    case 'ref': if (typeof v !== 'string' || !DATA_ID_RE.test(v)) e(`must be a ${d.kind} id`); else c.ref(d.kind, v, path); return;
    case 'refs': {
      if (!Array.isArray(v)) { e(`must be a list of ${d.kind} ids`); return; }
      if (v.length < d.min || v.length > d.max) e(`must list ${d.min}..${d.max} ids`);
      if (new Set(v).size !== v.length) e('lists an id twice');
      v.forEach((x, i) => checkValue({ t: 'ref', kind: d.kind }, x, `${path}[${i}]`, c));
      return;
    }
    case 'list':
      if (!Array.isArray(v)) { e('must be a list'); return; }
      if (v.length < d.min || v.length > d.max) e(`must have ${d.min}..${d.max} entries`);
      v.forEach((x, i) => checkValue(d.item, x, `${path}[${i}]`, c));
      return;
    case 'obj': {
      if (!isObj(v)) { e('must be an object'); return; }
      for (const k of Object.keys(v)) if (!(k in d.fields)) c.err(`${path}.${k}`, 'unknown field');
      for (const k of Object.keys(d.fields)) checkValue(d.fields[k], v[k], `${path}.${k}`, c);
      return;
    }
    case 'map': {
      if (!isObj(v)) { e('must be an object'); return; }
      for (const k of Object.keys(v)) {
        checkValue(d.key, d.key.t === 'enum' && /^-?\d+$/.test(k) ? Number(k) : k, `${path} key '${k}'`, c);
        checkValue(d.val, v[k], `${path}.${k}`, c);
      }
      return;
    }
    case 'stock': {
      if (!isObj(v)) { e("must be a stock map { item: n, 'item:material': n }"); return; }
      const keys = Object.keys(v);
      if (keys.length < d.min) e(`must name at least ${d.min} item`);
      for (const k of keys) {
        const [k1, m1, extra] = k.split(':');
        if (extra !== undefined || !DATA_ID_RE.test(k1 || '') || (m1 !== undefined && !DATA_ID_RE.test(m1))) { c.err(`${path} key '${k}'`, "must be 'item' or 'item:material'"); continue; }
        c.ref('item', k1, `${path} key '${k}'`);
        if (m1 !== undefined) c.ref('itemMat', `${k1}:${m1}`, `${path} key '${k}'`);
        if (!Number.isInteger(v[k]) || v[k] < 1) c.err(`${path}.${k}`, 'must be a positive integer');
      }
      return;
    }
    case 'range':
      if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isInteger)) { e('must be [lo, hi] integers'); return; }
      if (v[0] > v[1]) e('lo is above hi');
      if (v[0] < d.min || v[1] > d.max) e(`must lie in ${d.min}..${d.max}`);
      return;
    case 'mods':
      if (!Array.isArray(v)) { e('must be a list of modifiers'); return; }
      v.forEach((m, i) => {
        const p = `${path}[${i}]`;
        if (!isObj(m)) { c.err(p, 'must be { key, op, value, when? }'); return; }
        for (const k of Object.keys(m)) if (!['key', 'op', 'value', 'when'].includes(k)) c.err(`${p}.${k}`, 'unknown field');
        if (typeof m.key !== 'string' || !MOD_KEY_RE.test(m.key)) c.err(`${p}.key`, 'must be a dotted modifier key');
        else if (!MOD_ROOTS.includes(m.key.split('.')[0])) c.err(`${p}.key`, `root must be one of ${MOD_ROOTS.join(', ')}`);
        if (!MOD_OPS.includes(m.op)) c.err(`${p}.op`, `must be one of ${MOD_OPS.join(', ')}`);
        else if (m.op === 'flag' ? typeof m.value !== 'boolean' : !Number.isInteger(m.value)) c.err(`${p}.value`, m.op === 'flag' ? 'must be true or false' : 'must be an integer');
        if (m.when !== undefined && (typeof m.when !== 'string' || !WHEN_RE.test(m.when))) c.err(`${p}.when`, "must be a condition id such as 'night' or 'room:bedroom'");
      });
      return;
    case 'matGroups': {
      const list = Array.isArray(v) ? v : [v];
      if (Array.isArray(v) && (v.length < 2 || v.length > 4 || new Set(v).size !== v.length)) e('a list of material groups needs 2..4 distinct groups');
      for (const g of list) if (!MAT_GROUPS.includes(g)) e(`must be a material group (${MAT_GROUPS.join(', ')}) or a list of them`);
      return;
    }
    case 'fn': if (typeof v !== 'function') e('must be a function'); return;
    case 'json': { const b = badJson(v); if (b) e(b); return; }
    default: e(`schema error: unknown descriptor ${d.t}`);
  }
}

// ---- Registry ------------------------------------------------------------------------------
// v0.10.3 MIX: rows that are worked out, not written. A mixture ('oil+glowcap+gem.garnet') is asked for like a material, so
// a stack of flasks has a name, a price and a place in every filter; colony/alchemy.js answers. get and has only: all() never
// lists one, and no written id holds a '+'.
const MADE = {};
export function setMadeRows(kind, fn) { MADE[kind] = fn; }
const madeRow = (kind, x) => (typeof x === 'string' && MADE[kind] && x.includes('+') ? MADE[kind](x) : null);
/**
 * Build the content registry from loaded modules.
 * @param {Array<{path:string, owner?:string, group?:string, reuse?:boolean, mod:object|null}>} entries in DATA_FILES order
 * @returns registry: has(kind, id), get(kind, id), all(kind) (file order), srcOf(kind, id), kinds(), errors[]
 */
export function buildRegistry(entries, { flags = FLAGS } = {}) {
  const by = new Map(), lists = new Map(), every = new Map(), src = new Map(), errors = [];
  const open = new Map(GATES.map((g) => [g, gateOpen(g, flags)]));
  for (const en of entries) {
    if (en.reuse) continue;
    const mod = en.mod;
    if (!mod) { errors.push(`${en.path}: missing (owner ${en.owner || '?'})`); continue; }
    const data = mod.DATA;
    if (!isObj(data)) { errors.push(`${en.path}: must export DATA = { kind: [defs] }`); continue; }
    for (const kind of Object.keys(data)) {
      if (!SCHEMAS[kind]) { errors.push(`${en.path}: unknown kind '${kind}'`); continue; }
      const arr = data[kind];
      if (!Array.isArray(arr)) { errors.push(`${en.path}: DATA.${kind} must be an array`); continue; }
      if (!by.has(kind)) { by.set(kind, new Map()); lists.set(kind, []); every.set(kind, []); }
      const m = by.get(kind);
      arr.forEach((def, i) => {
        const did = def && def.id;
        if (typeof did !== 'string') { errors.push(`${en.path}: ${kind}[${i}] has no string id`); return; }
        if (m.has(did)) { errors.push(`${en.path}: duplicate ${kind} id '${did}' (first in ${src.get(`${kind}:${did}`)})`); return; }
        m.set(did, def); every.get(kind).push(def); src.set(`${kind}:${did}`, en.path);
        if (!def.gate || open.get(def.gate) === true) lists.get(kind).push(def);
      });
    }
  }
  const has = (kind, x) => (STATIC_KINDS[kind] ? STATIC_KINDS[kind].includes(x) : !!(by.get(kind) && by.get(kind).has(x)) || !!madeRow(kind, x));
  return {
    has, errors,
    get: (kind, x) => (by.get(kind) && by.get(kind).get(x)) || madeRow(kind, x),
    all: (kind) => lists.get(kind) || [],
    /** Every row of a kind, gated ones included (validation, tools). */
    every: (kind) => every.get(kind) || [],
    /** True when the row exists but its gate is closed (all() leaves it out). */
    gated: (kind, x) => { const d = by.get(kind) && by.get(kind).get(x); return !!(d && d.gate && open.get(d.gate) !== true); },
    srcOf: (kind, x) => src.get(`${kind}:${x}`) || null,
    kinds: () => [...by.keys()],
  };
}

/** Lookup for core/commands.js setContentLookup: fn(kind, id) -> boolean. */
export function commandLookup(reg) {
  return (kind, x) => reg.has(COMMAND_KINDS[kind] || kind, x);
}
/** Lookup for work/items.js setItemDefs: fn(kind) -> { stack, cat, mass } | null. */
export function itemDefLookup(reg) {
  return (k) => { const d = reg.get('item', k); return d ? { stack: d.stack, cat: d.cat, mass: d.mass } : null; };
}

/** Values of a balance section (DATA.balance entry), or null. */
export const balanceOf = (reg, sectionId) => { const b = reg.get('balance', sectionId); return b ? b.values : null; };

// ---- Whole-registry validation (pure; no I/O) --------------------------------------------------
/**
 * Validate every def and every cross reference.
 * @returns {{ errors: string[], warnings: string[], defs: number }}
 */
export function validate(registry, entries) {
  // Gated rows are checked whatever the flags say: the view lists every row.
  const reg = registry.every ? { ...registry, all: registry.every } : registry;
  const errors = [...reg.errors], warnings = [];
  const refs = [];
  let defs = 0;
  const groupOf = new Map(entries.map((e) => [e.path, e.group || null]));
  for (const kind of reg.kinds()) {
    const sch = SCHEMAS[kind];
    for (const def of reg.all(kind)) {
      defs++;
      const where = `${reg.srcOf(kind, def.id)}: ${kind} '${def.id}'`;
      const c = { group: groupOf.get(reg.srcOf(kind, def.id)), err: (p, m) => errors.push(`${where}${p ? ` .${p.replace(/^\./, '')}` : ''}: ${m}`), ref: (k, x, p) => refs.push([k, x, where, p]) };
      let body = def;
      if (def && 'gate' in def) { const { gate, ...rest } = def; body = rest; if (!GATES.includes(gate)) c.err('gate', `must be one of ${GATES.join(', ')}`); }
      checkValue({ t: 'obj', fields: sch.fields }, body, '', c);
      if (sch.check) sch.check(def, c);
    }
  }
  for (const [k, x, where, p] of refs) {
    const at = `${where} ${p.replace(/^\./, '')}`;
    if (k === 'itemMat') {
      const [ik, mk] = x.split(':'), it = reg.get('item', ik), m = reg.get('material', mk);
      if (!m) errors.push(`${at}: unknown material '${mk}'`);
      else if (it && !matGroupsOf(it).includes(m.group)) errors.push(`${at}: item '${ik}' does not come in ${m.group} material '${mk}'`);
    } else if (!reg.has(k, x)) errors.push(`${at}: unknown ${k} '${x}'`);
  }
  crossCheck(reg, errors, warnings);
  return { errors, warnings, defs };
}

function crossCheck(reg, errors, warnings) {
  // Positional kinds follow the core orders exactly.
  for (const [kind, ord] of [['skill', SKILL_IDS], ['worktype', WORK_IDS], ['need', NEED_IDS]]) {
    const got = reg.all(kind).map((d) => d.id);
    if (got.length && got.join() !== ord.join()) errors.push(`${kind}: ids must be exactly [${ord.join(', ')}] in this order (got [${got.join(', ')}])`);
  }
  const q = reg.all('quality');
  if (q.length && q.length !== 6) errors.push(`quality: must define the 6 levels (got ${q.length})`);
  for (let i = 1; i < q.length; i++) if (q[i].min <= q[i - 1].min) errors.push(`quality '${q[i].id}': min must rise level by level`);
  const tiers = reg.all('tier');
  tiers.forEach((t, i) => { if (t.i !== i) errors.push(`tier '${t.id}': i must be ${i} (file order is tier order)`); });
  // Item categories: items sit on leaves.
  const parents = new Set(reg.all('itemCat').map((cdef) => cdef.parent).filter(Boolean));
  for (const it of reg.all('item')) if (parents.has(it.cat)) errors.push(`item '${it.id}': cat '${it.cat}' is a group; use a leaf category`);
  // Recipes: benches are workbenches; add-on recipes are listed by their add-on.
  for (const r of reg.all('recipe')) {
    for (const b of r.bench || []) { const s = reg.get('structure', b); if (s && !s.workbench) errors.push(`recipe '${r.id}': bench '${b}' has no workbench block`); }
    if (r.addon) { const ad = reg.get('addon', r.addon); if (ad && !((ad.adds && ad.adds.recipes) || []).includes(r.id)) errors.push(`recipe '${r.id}': add-on '${r.addon}' does not list it in adds.recipes`); }
    for (const x of r.in || []) if (x && x.mat && x.k) { const it = reg.get('item', x.k), m = reg.get('material', x.mat); if (it && m && !matGroupsOf(it).includes(m.group)) errors.push(`recipe '${r.id}': material '${x.mat}' does not fit item '${x.k}'`); }
  }
  // Structures: furniture has an item and is made somewhere; autoBills run on this bench.
  const made = new Set(reg.all('recipe').flatMap((r) => (r.out || []).map((o) => o.k)));
  for (const s of reg.all('structure')) {
    if (s.kind === 'furniture') {
      const k = s.item || s.id;
      if (!reg.has('item', k)) errors.push(`structure '${s.id}': furniture needs item '${k}' in items.js`);
      else if (!made.has(k)) warnings.push(`structure '${s.id}': no recipe makes item '${k}' yet`);
    }
    for (const b of (s.workbench && s.workbench.autoBills) || []) { const r = reg.get('recipe', b.recipe); if (r && !(r.bench || []).includes(s.id)) errors.push(`structure '${s.id}': autoBill recipe '${b.recipe}' is not made at this bench`); }
    for (const ad of (s.workbench && s.workbench.addons) || []) { const d = reg.get('addon', ad); if (d && !(d.bench || []).includes(s.id)) errors.push(`structure '${s.id}': add-on '${ad}' does not name this bench`); }
  }
  // Stages: a recipe needs a bench of its stage or earlier; furniture needs a recipe by its stage;
  // a bench's default bills run recipes of its stage.
  const stg = (d) => STAGES.indexOf(d.stage || '2');
  for (const r of reg.all('recipe')) {
    const benches = (r.bench || []).map((b) => reg.get('structure', b)).filter(Boolean);
    if (benches.length && !benches.some((b) => stg(b) <= stg(r))) errors.push(`recipe '${r.id}': stage ${r.stage} but no bench is available by then`);
  }
  for (const s of reg.all('structure')) {
    if (s.kind === 'furniture') {
      const k = s.item || s.id;
      const by = reg.all('recipe').filter((r) => (r.out || []).some((o) => o.k === k));
      if (by.length && !by.some((r) => stg(r) <= stg(s) && (r.bench || []).some((b) => { const bd = reg.get('structure', b); return bd && stg(bd) <= stg(s); }))) errors.push(`structure '${s.id}': stage ${s.stage} but nothing can make item '${k}' by then`);
    }
    for (const ab of (s.workbench && s.workbench.autoBills) || []) { const r = reg.get('recipe', ab.recipe); if (r && stg(r) > stg(s)) errors.push(`structure '${s.id}': autoBill recipe '${ab.recipe}' arrives at stage ${r.stage}, after the bench`); }
  }
  for (const sp of reg.all('stamp')) for (const f of sp.furnish || []) { const d = reg.get('structure', f.def); if (d && stg(d) > STAGES.indexOf(sp.stage || '1a')) errors.push(`stamp '${sp.id}': furnishes '${f.def}' (stage ${d.stage}) before the stamp's stage ${sp.stage || '1a'}`); }
  stage2Checks(reg, errors, warnings, stg);
  tavernChecks(reg, errors, TAVERN);
  polityChecks(reg, errors);
  cityChecks(reg, errors, warnings);
  for (const m of pactChecks(undefined, (k, id) => reg.has(k, id))) errors.push(`realm/pacts.js: ${m}`);  // C6.1 (7.1)
  // Add-ons: benches are workbenches; recipes they add point back at them.
  for (const ad of reg.all('addon')) {
    for (const b of ad.bench || []) { const s = reg.get('structure', b); if (s && !s.workbench) errors.push(`add-on '${ad.id}': bench '${b}' has no workbench block`); }
    for (const rid of (ad.adds && ad.adds.recipes) || []) { const r = reg.get('recipe', rid); if (r && r.addon !== ad.id) errors.push(`add-on '${ad.id}': recipe '${rid}' must have addon '${ad.id}'`); }
  }
  // Traits: exclusive pairs are mutual.
  for (const t of reg.all('trait')) if (t.excl) { const o = reg.get('trait', t.excl); if (o && o.excl !== t.id) errors.push(`trait '${t.id}': excl '${t.excl}' must point back`); }
  // Names tables exist per ancestry.
  for (const n of reg.all('names')) if (!reg.has('ancestry', n.id)) errors.push(`names '${n.id}': no ancestry with this id`);
  for (const a of reg.all('ancestry')) if (reg.all('names').length && !reg.has('names', a.id)) warnings.push(`ancestry '${a.id}': no names table`);
  // Perks sit on their skill's levels (key skills 10 and 20, the others 15).
  const keySkills = new Set(reg.all('skill').filter((sk) => sk.key).map((sk) => sk.id));
  for (const p of reg.all('perk')) if (keySkills.size && (keySkills.has(p.skill) ? p.lvl === 15 : p.lvl !== 15)) errors.push(`perk '${p.id}': ${keySkills.has(p.skill) ? 'key skills give perks at 10 and 20' : 'signature perks come at level 15'}`);
  // Starts: exactly one default.
  const st = reg.all('start');
  if (st.length && st.filter((x) => x.default).length !== 1) errors.push(`start: exactly one start must be default (got ${st.filter((x) => x.default).length})`);
  const tl = reg.all('storyteller');
  if (tl.length && tl.filter((x) => x.default).length !== 1) errors.push('storyteller: exactly one storyteller must be default');
  // Roles: every work type is key work (priority 1) of some role, unless a role covers all work.
  const roles = reg.all('role');
  if (roles.length && !roles.some((r) => r.all)) for (const w of WORK_IDS) if (!roles.some((r) => r.prio && r.prio[w] === 1)) warnings.push(`role: no role has work type '${w}' at priority 1`);
  // Every kind a command validator names has content.
  for (const [ck, rk] of Object.entries(COMMAND_KINDS)) if (!reg.all(rk).length) warnings.push(`command kind '${ck}' (${rk}) has no content yet`);
  // Creeds and festivals (W6.0): a creed's shrine is a structure once structures exist (W6.3 adds the altars
  // in parallel, so a missing one is a warning); at most one festival per creed; renown measures exist.
  const structs = reg.all('structure');
  if (structs.length) for (const k of reg.all('creed')) if (!reg.has('structure', k.shrine)) warnings.push(`creed '${k.id}': shrine '${k.shrine}' is not a structure yet`);
  const perCreed = new Map();
  for (const f of reg.all('festival')) if (f.creed) {
    if (perCreed.has(f.creed)) errors.push(`festival '${f.id}': creed '${f.creed}' already has festival '${perCreed.get(f.creed)}'`);
    else perCreed.set(f.creed, f.id);
  }
  const measures = new Set(reg.all('renown').flatMap((r) => r.measures || []));
  for (const f of reg.all('festival')) if (f.renown && !measures.has(f.renown.measure)) errors.push(`festival '${f.id}': renown.measure '${f.renown.measure}' is in no renown row`);
}

/**
 * Stage 2 content checks (14.8 row G): tiers and techs line up, a rank's structures and techs can be had
 * before it, every cost and ingredient can be had by the stage that asks for it, benches make
 * something, installable items have a place to go.
 */
function stage2Checks(reg, errors, warnings, stg) {
  const tierIx = (id) => { const t = reg.get('tier', id); return t ? t.i : -1; };
  const eraTier = (techId) => { const t = reg.get('tech', techId); const e = t && reg.get('era', t.era); return e ? tierIx(e.tier) : -1; };
  for (const s of reg.all('structure')) {
    // Z2.9 (F27): a structure's rank is a `band` label; a `tier` gate is kept only on a row flagged `arrival`.
    if (s.tier && !(s.flags || []).includes('arrival')) errors.push(`structure '${s.id}': a tier gate needs the 'arrival' flag (F27); use band`);
    const band = s.band || s.tier;
    if (!band) errors.push(`structure '${s.id}': needs a band`);
    else if (s.tech && eraTier(s.tech) > tierIx(band)) errors.push(`structure '${s.id}': band ${band} but its tech '${s.tech}' opens at a later tier`);
    for (const [i, l] of (s.levels || []).entries()) if (l.tech && l.tier && eraTier(l.tech) > tierIx(l.tier)) errors.push(`structure '${s.id}' levels[${i}]: tech '${l.tech}' opens after tier ${l.tier}`);
    const wb = s.workbench;
    if (wb && !wb.workplace && !reg.all('recipe').some((r) => (r.bench || []).includes(s.id))) warnings.push(`structure '${s.id}': a workbench with no recipe (mark it workplace if it has none)`);
  }
  // v0.6.2: a rank's structures and techs open no later than the rank before it (so a hold can earn them).
  for (const t of reg.all('tier')) {
    for (const b of t.bld || []) { const d = reg.get('structure', b); if (d && d.tech && t.i > 0 && eraTier(d.tech) > t.i - 1) errors.push(`tier '${t.id}': structure '${b}' needs tech '${d.tech}', which opens after tier ${t.i - 1}`); }
    for (const k of t.techs || []) if (t.i > 0 && eraTier(k) > t.i - 1) errors.push(`tier '${t.id}': tech '${k}' opens after tier ${t.i - 1}`);
  }
  // Obtainable items: raw goods (the Raw tree, raw food, gems, corpses, coins) or the product of a recipe
  // of that stage or earlier at a bench of that stage or earlier.
  const parentOf = new Map(reg.all('itemCat').map((c) => [c.id, c.parent || null]));
  const under = (cat, root) => { for (let c = cat; c; c = parentOf.get(c)) if (c === root) return true; return false; };
  // v0.9.0 W7-SHIP: the raw catch (cat 'catch', FISH2) comes from fishing spots, not a recipe
  const raw = (it) => under(it.cat, 'raw') || (it.food && it.food.kind === 'raw') || it.cat === 'gems' || it.cat === 'corpses' || it.cat === 'coins' || it.cat === 'catch';
  const madeBy = new Map();
  for (const r of reg.all('recipe')) {
    const bs = (r.bench || []).map((b) => reg.get('structure', b)).filter(Boolean);
    const at = Math.max(stg(r), bs.length ? Math.min(...bs.map(stg)) : 0);
    for (const o of r.out || []) if (!madeBy.has(o.k) || madeBy.get(o.k) > at) madeBy.set(o.k, at);
  }
  const by = (k) => { const it = reg.get('item', k); if (!it) return 99; return raw(it) ? 0 : madeBy.has(k) ? madeBy.get(k) : 99; };
  const need = (k, at, who) => { if (by(k) > at) warnings.push(`${who}: needs '${k}', which nothing makes by stage ${STAGES[at] || at}`); };
  for (const s of reg.all('structure')) {
    for (const k of Object.keys(s.cost || {})) need(k.split(':')[0], stg(s), `structure '${s.id}'`);
    for (const [i, l] of (s.levels || []).entries()) for (const k of Object.keys(l.cost || {})) need(k.split(':')[0], Math.max(stg(s), 2), `structure '${s.id}' levels[${i}]`);
  }
  for (const r of reg.all('recipe')) for (const x of r.in || []) {
    if (x.k) need(x.k, stg(r), `recipe '${r.id}'`);
    else if (x.cat && !reg.all('item').some((it) => it.cat === x.cat && by(it.id) <= stg(r))) warnings.push(`recipe '${r.id}': no '${x.cat}' item can be had by stage ${r.stage}`);
  }
  // Installable items go somewhere: a furniture structure installs them.
  const installs = new Set(reg.all('structure').filter((s) => s.kind === 'furniture').map((s) => s.item || s.id));
  for (const it of reg.all('item')) if ((it.tags || []).includes('installable') && !installs.has(it.id)) warnings.push(`item '${it.id}': installable, but no furniture structure installs it`);
  // Deeds that name a tier name a real one.
  for (const d of reg.all('deed')) if (d.goal && d.goal.event === 'tierUp' && d.goal.k && !reg.has('tier', d.goal.k)) errors.push(`deed '${d.id}': goal.k '${d.goal.k}' is not a tier`);
}

/**
 * Tavern checks (docs/TAVERN.md 4.1, T.1 oracle). `reg` lists every row (gated ones included). T: the tavern.js tables
 * (a parameter so the self-test can pass broken ones).
 *  - every request, tier and rumour names what exists: visitor kinds, text rows, thoughts, room tiers;
 *  - every vessel is reachable from raw goods through recipes (the fixed point over every recipe);
 *  - tavern and work names come only from grammar: single-word slots, and patterns of slots and NAME_WORDS only,
 *    every tavern name expansion within TAV.nameMax;
 *  - the crime, the FAME terms and the ancestry field the tavern code reads exist.
 */
export function tavernChecks(reg, errors, T = TAVERN) {
  const e = (m) => errors.push(`tavern.js: ${m}`);
  const kinds = new Set([...VISITOR_KINDS, ...CIV_VISITOR_KINDS].map((k) => k.id));
  const tiers = T.TIERS || [];
  tiers.forEach((t, i) => {
    if (i && t.renown <= tiers[i - 1].renown) e(`tier '${t.id}': renown must rise tier by tier`);
    for (const k of t.opens || []) if (k !== '*' && !kinds.has(k)) e(`tier '${t.id}': opens unknown visitor kind '${k}'`);
    if (t.needs && t.needs.room && !reg.has('roomTier', t.needs.room)) e(`tier '${t.id}': needs room tier '${t.needs.room}', which is not a room tier`);
  });
  for (const rq of T.REQUESTS || []) {
    if (!(rq.kinds || []).length) e(`request '${rq.id}': names no visitor kind`);
    for (const k of rq.kinds || []) if (!kinds.has(k)) e(`request '${rq.id}': visitor kind '${k}' does not exist (js/data/visitors.js)`);
    if (!(rq.tier >= 0 && rq.tier < tiers.length)) e(`request '${rq.id}': tier ${rq.tier} is not a tier index`);
    for (const b of rq.buttons || []) if (!T.REQUEST_BUTTONS || !T.REQUEST_BUTTONS[b]) e(`request '${rq.id}': button '${b}' has no label`);
    if (!(rq.buttons || []).includes('notnow')) e(`request '${rq.id}': must offer 'notnow' (the default after ${T.TAV ? T.TAV.request.waitH : '?'} h)`);
    if (!reg.has('text', rq.text)) e(`request '${rq.id}': text '${rq.text}' is not a text row`);
  }
  for (const r of T.RUMOURS || []) if (!reg.has('text', r.text)) e(`rumour '${r.id}': text '${r.text}' is not a text row`);
  for (const f of T.FORMS || []) {
    if (!reg.has('thought', f.thought)) e(`form '${f.id}': thought '${f.thought}' is not a thought`);
    if (!SKILL_IDS.includes(f.skill)) e(`form '${f.id}': skill '${f.skill}' is not a skill`);
    if (f.attr && !ATTR_IDS.includes(f.attr)) e(`form '${f.id}': attr '${f.attr}' is not an attribute`);
  }
  for (const b of (T.INE && T.INE.bands) || []) if (b.after && !reg.has('thought', b.after)) e(`ine band '${b.id}': thought '${b.after}' is not a thought`);
  for (const k of T.ANY_INSTRUMENT || []) if (!INSTRUMENT_KINDS.includes(k)) e(`ANY_INSTRUMENT: '${k}' is not an instrument`);
  // vessels from raw goods: obtainable = raw items, then every recipe whose inputs are all obtainable, to a fixed point
  const parentOf = new Map(reg.all('itemCat').map((c) => [c.id, c.parent || null]));
  const under = (cat, root) => { for (let c = cat; c; c = parentOf.get(c)) if (c === root) return true; return false; };
  const items = reg.all('item');
  const got = new Set(items.filter((it) => under(it.cat, 'raw') || (it.food && it.food.kind === 'raw')).map((it) => it.id));
  const ok = (x) => (x.k ? got.has(x.k) : items.some((it) => it.cat === x.cat && got.has(it.id)));
  for (let grew = true; grew;) {
    grew = false;
    for (const r of reg.all('recipe')) if ((r.in || []).every(ok)) for (const o of r.out || []) if (!got.has(o.k)) { got.add(o.k); grew = true; }
  }
  for (const v of (T.TAV && T.TAV.vessels) || []) {
    if (!reg.has('item', v)) e(`vessel '${v}' is not an item`);
    else if (!got.has(v)) e(`vessel '${v}': no recipe chain makes it from raw goods`);
  }
  for (const r of reg.all('recipe')) if (r.gate === 'TAVERN' && !(r.in || []).every(ok)) e(`recipe '${r.id}': an ingredient cannot be had from raw goods`);
  // names: grammar only
  const N = T.NAMES || {}, words = new Set(T.NAME_WORDS || []);
  const WORD = /^[A-Z][a-z]+$/;
  if (Object.keys(N).sort().join() !== 'adj,noun,pat') e('NAMES: must hold exactly adj, noun and pat (no free names)');
  for (const k of ['adj', 'noun']) for (const w of N[k] || []) if (!WORD.test(w)) e(`NAMES.${k}: '${w}' must be one capitalised word`);
  for (const k of ['adj', 'noun']) if (new Set(N[k] || []).size !== (N[k] || []).length) e(`NAMES.${k}: duplicate words`);
  const patOk = (p, slots) => {
    for (const m of String(p).matchAll(PLACEHOLDER_RE)) if (!slots.includes(m[1])) return false;
    const rest = String(p).replace(PLACEHOLDER_RE, ' ').replace(/'s\b/g, ' ').split(/\s+/).filter(Boolean);
    return placeholders(p).length > 0 && rest.every((w) => words.has(w));
  };
  for (const p of N.pat || []) if (!patOk(p, ['adj', 'noun', 'noun2'])) e(`NAMES.pat '${p}': only {adj}, {noun}, {noun2} and NAME_WORDS`);
  const longA = Math.max(0, ...(N.adj || []).map((w) => w.length)), longN = Math.max(0, ...(N.noun || []).map((w) => w.length));
  for (const p of N.pat || []) {
    const len = String(p).replace('{adj}', 'x'.repeat(longA)).replace('{noun2}', 'x'.repeat(longN)).replace('{noun}', 'x'.repeat(longN)).length;
    if (T.TAV && len > T.TAV.nameMax) e(`NAMES.pat '${p}': the longest expansion (${len}) is over ${T.TAV.nameMax} characters`);
  }
  const W = T.WORK_NAMES || {};
  for (const f of T.FORMS || []) {
    const ps = W[f.id] || [];
    if (ps.length !== 4) e(`WORK_NAMES.${f.id}: needs 4 patterns (got ${ps.length})`);
    for (const p of ps) if (!patOk(p, ['who', 'event', 'place', 'word'])) e(`WORK_NAMES.${f.id} '${p}': only {who}, {event}, {place}, {word} and NAME_WORDS`);
    if (!ps.some((p) => String(p).includes('{word}'))) e(`WORK_NAMES.${f.id}: needs a {word} pattern (it always fits)`);
  }
  for (const w of W.word || []) if (!/^[A-Z][a-z]+( [A-Z][a-z]+)?$/.test(w)) e(`WORK_NAMES.word: '${w}' must be one or two capitalised words`);
  for (const k of Object.keys(W)) if (k !== 'word' && !(T.FORMS || []).some((f) => f.id === k)) e(`WORK_NAMES.${k}: not a form`);
  // rows the tavern code reads elsewhere
  if (!CRIMES.disorder || CRIMES.disorder.becomes !== 'assault' || !CRIMES.assault) e("laws.js: crime 'disorder' (becomes 'assault') is missing");
  for (const k of ['tavTierPer', 'tavTierCap', 'worksPer', 'worksCap']) if (!Number.isInteger(FAME[k])) e(`arrivals.js FAME.${k} is missing`);
  if (ANCESTRY_DEFAULTS.drinkLean !== 'drinks') e("schema.js ANCESTRY_DEFAULTS.drinkLean must default to 'drinks'");
}

/** C3.1 (EMBERCROWN-CITY.md 5.1-5.8): circles, demands, rivalries, the law book and the peoples' leanings. */
export function polityChecks(reg, errors, P = POLITY) {
  const e = (m) => errors.push(m);
  const circles = reg.all('circle'), laws = reg.all('law');
  if (!circles.length && !laws.length) return;
  // every demand kind has a judge, and every judge judges some kind
  const judges = new Set(Object.keys(P.JUDGES || {}));
  for (const [k, dk] of Object.entries(P.DEMAND_KINDS || {})) if (!dk || !judges.has(dk.judge)) e(`circles.js DEMAND_KINDS.${k}: no judge (JUDGES has no '${dk && dk.judge}')`);
  for (const j of judges) if (!Object.values(P.DEMAND_KINDS || {}).some((dk) => dk.judge === j)) e(`circles.js JUDGES.${j}: no demand kind uses it`);
  // law options: 'law:option' resolves
  const optOf = (ref) => { const [l, o] = String(ref).split(':'); const L = reg.get('law', l); return L ? (L.options || []).find((x) => x.id === o) || null : null; };
  const side = (x) => P.FAMILY_IDS.includes(x) || reg.has('circle', x);
  // families: each has a circle row, and every circle can ask for something
  for (const f of P.FAMILY_IDS) if (!circles.some((ci) => ci.family === f)) e(`circles.js: family '${f}' has no circle row`);
  const demands = reg.all('circleDemand');
  for (const ci of circles) if (!demands.some((d) => d.circle === ci.id || d.family === ci.family)) e(`circle '${ci.id}': has no demand row`);
  for (const ci of circles.filter((x) => x.family === 'temple')) if (circles.filter((x) => x.creed === ci.creed).length > 1) e(`circle '${ci.id}': creed '${ci.creed}' has two temples`);
  for (const cr of reg.all('creed')) if (!circles.some((ci) => ci.creed === cr.id)) e(`creed '${cr.id}': has no temple circle`);
  // demand `what` by kind
  const tok = P.WHAT_TOKENS || {};
  const OFFICE_IDS = ['lord', 'thane', 'steward', 'reckoner', 'marshal', 'healer', 'keeper', 'warden'];
  for (const d of demands) {
    const where = `circleDemand '${d.id}'`, dk = P.DEMAND_KINDS[d.kind];
    if (!dk) continue;
    if ((tok[d.kind] || []).includes(d.what)) continue;
    if (dk.what === 'item' && !reg.has('item', d.what)) e(`${where}: what '${d.what}' is not an item`);
    else if (dk.what === 'room' && !reg.has('room', d.what)) e(`${where}: what '${d.what}' is not a room role`);
    else if (dk.what === 'law' && !optOf(d.what)) e(`${where}: what '${d.what}' is not a 'law:option'`);
    else if (dk.what === 'office' && !OFFICE_IDS.includes(d.what)) e(`${where}: what '${d.what}' is not an office`);
    else if (dk.what === 'rite' && !reg.has('festival', d.what)) e(`${where}: what '${d.what}' is not a festival or 'own'`);
    if (d.mat && reg.has('item', d.what)) { const it = reg.get('item', d.what), m = reg.get('material', d.mat); if (it && m && !matGroupsOf(it).includes(m.group)) e(`${where}: material '${d.mat}' does not fit item '${d.what}'`); }
  }
  // every demand kind is asked for somewhere
  for (const k of P.DEMAND_KIND_IDS) if (!demands.some((d) => d.kind === k)) e(`circles.js: no demand of kind '${k}'`);
  // rivalries
  for (const r of reg.all('rivalry')) for (const k of ['a', 'b']) if (!side(r[k])) e(`rivalry '${r.id}': ${k} '${r[k]}' is not a circle or a family`);
  // the law book: every category has a law; every option is backed or opposed (a people's lawLean backs it); sides resolve
  for (const cat of reg.all('lawCat')) if (!laws.some((l) => l.cat === cat.id)) e(`lawCat '${cat.id}': has no law`);
  const lean = new Set(reg.all('ancestry').flatMap((a) => a.lawLean || []));
  for (const l of laws) for (const o of l.options || []) {
    const ref = `${l.id}:${o.id}`;
    if (!(o.backers || []).length && !(o.opposers || []).length && !lean.has(ref)) e(`law '${l.id}' option '${o.id}': has no backers or opposers`);
    for (const x of [...(o.backers || []), ...(o.opposers || [])]) if (!side(x)) e(`law '${l.id}' option '${o.id}': '${x}' is not a circle or a family`);
    if ((o.backers || []).some((x) => (o.opposers || []).includes(x))) e(`law '${l.id}' option '${o.id}': a side both backs and opposes it`);
  }
  if (reg.has('lawCat', 'rule') && !reg.has('law', 'rule')) e("law 'rule': the Rule category needs the government law");
  for (const a of reg.all('ancestry')) for (const x of a.lawLean || []) if (!optOf(x)) e(`ancestry '${a.id}' lawLean: '${x}' is not a 'law:option'`);
  const L = (n) => reg.get('law', n);
  for (const [lid, m] of Object.entries(LAWS_MOD.LAW_LEGACY || {})) for (const o of Object.values(m)) if (!optOf(`${lid}:${o}`)) e(`laws.js LAW_LEGACY.${lid}: '${o}' is not an option`);
  for (const [k, o] of Object.entries(LAWS_MOD.RULE_BY_CIVKIND || {})) {
    if (!CIVKIND_IDS.includes(k)) e(`laws.js RULE_BY_CIVKIND: '${k}' is not a civ kind`);
    if (L('rule') && !optOf(`rule:${o}`)) e(`laws.js RULE_BY_CIVKIND.${k}: '${o}' is not a Rule option`);
  }
  // unrest bands rise; thoughts named by the circle tables exist
  const U = P.UNREST || [];
  U.forEach((b, i) => { if (i && b.min <= U[i - 1].min) e(`circles.js UNREST '${b.id}': min must rise`); if (b.thought && !reg.has('thought', b.thought)) e(`circles.js UNREST '${b.id}': thought '${b.thought}' is not a thought`); });
  for (const t of ['circle_content', 'circle_aggrieved']) if (!reg.has('thought', t)) e(`thought '${t}' is missing (5.2 mood link)`);
}

/**
 * C5.1 (EMBERCROWN-CITY.md 6.2, 6.4, H20, F27): city types, scale and city names. Oracle: every type has 2 signature rows
 * with a tech; no type gates a structure (no `requires.citytype`, no `citytype` field on any row of any other kind).
 */
export function cityChecks(reg, errors, warnings = [], C = CITY) {
  const e = (m) => errors.push(m);
  const types = reg.all('citytype');
  if (!types.length) return;
  const typeIds = new Set(types.map((t) => t.id)), sigOf = new Map();
  for (const t of types) {
    for (const sid of t.signature || []) {
      const st = reg.get('structure', sid);
      if (!st) continue;   // the ref check reports it
      if (sigOf.has(sid)) e(`structure '${sid}': signature of both '${sigOf.get(sid)}' and '${t.id}'`); else sigOf.set(sid, t.id);
      if (!st.tech) e(`citytype '${t.id}': signature '${sid}' has no tech (6.2: each is gated by technology like any structure)`);
      if (st.tier) e(`citytype '${t.id}': signature '${sid}' has a tier gate (F27)`);
      if (!(st.tags || []).includes('sig')) e(`structure '${sid}': a signature structure carries the 'sig' tag`);
      const later = C.LATER_TECH && C.LATER_TECH[sid];
      if (later && reg.has('tech', later)) e(`structure '${sid}': tech '${later}' now exists: repoint it (citytypes.js LATER_TECH) and drop the entry`);
      else if (later && !st.gate) e(`structure '${sid}': waits for tech '${later}': keep it gated (POWER / GEARWORK) until then`);
    }
    if ((t.signature || []).length !== 2) e(`citytype '${t.id}': needs exactly 2 signature structures`);
    for (const k of Object.keys(t.built || {})) if (!(reg.all('structure').some((s) => (s.tags || []).includes(k)))) e(`citytype '${t.id}': built tag '${k}' is on no structure`);
    for (const k of Object.keys(t.people || {})) if (!C.PEOPLE_TOKENS.includes(k) && !reg.has('ancestry', k)) e(`citytype '${t.id}': people '${k}' is not an ancestry or ${C.PEOPLE_TOKENS.join('/')}`);
    for (const k of Object.keys(t.circles || {})) if (!reg.has('circle', k) && !POLITY.FAMILY_IDS.includes(k)) e(`citytype '${t.id}': circle '${k}' is not a circle or a family`);
    for (const k of Object.keys(t.laws || {})) {
      const [lid, oid] = k.split(':'), law = reg.get('law', lid);
      if (!law || !(law.options || []).some((o) => o.id === oid)) e(`citytype '${t.id}': law '${k}' is not a law:option`);
    }
    for (const k of Object.keys(t.mods || {})) if (!/Pct$/.test(k) && Math.abs(t.mods[k]) > 12) e(`citytype '${t.id}': mods.${k} is a count; ${t.mods[k]} is too large`);
  }
  for (const s of reg.all('structure')) if ((s.tags || []).includes('sig') && !sigOf.has(s.id)) e(`structure '${s.id}': tagged 'sig' but no city type names it`);
  const orders = types.map((t) => t.order);
  if (new Set(orders).size !== orders.length) e('citytype: order values must be distinct');
  // no type gates anything (H20, F27): no row of any kind names a city type as a requirement
  const gating = (v) => v && typeof v === 'object' && (('citytype' in v) || (v.requires && typeof v.requires === 'object' && 'citytype' in v.requires));
  for (const kind of reg.kinds()) {
    if (kind === 'citytype') continue;
    for (const d of reg.all(kind)) if (gating(d)) e(`${kind} '${d.id}': names a city type as a requirement (H20: types never gate; use the tech)`);
  }
  // typeLean names real types
  for (const a of reg.all('ancestry')) for (const k of Object.keys(a.typeLean || {})) if (!typeIds.has(k)) e(`ancestry '${a.id}': typeLean '${k}' is not a city type`);
  // scale: rises from 0, districts rise, the doc's four ranks
  const sc = [...reg.all('scale')].sort((x, y) => x.order - y.order);
  if (sc.map((x) => x.id).join() !== 'hold,town,city,great') e(`scale: must be hold, town, city, great in order (got ${sc.map((x) => x.id).join()})`);
  sc.forEach((x, i) => { if (i === 0 ? x.minAdults !== 0 : x.minAdults <= sc[i - 1].minAdults || x.districts < sc[i - 1].districts) e(`scale '${x.id}': minAdults and districts must rise from 0`); });
  // a name grammar per people
  for (const a of reg.all('ancestry')) if (!reg.has('cityName', a.id)) e(`ancestry '${a.id}': has no city name grammar (text/names-city.js)`);
  for (const n of reg.all('cityName')) if (!reg.has('ancestry', n.id)) e(`cityName '${n.id}': is not an ancestry`);
}

/** Placeholder names used by a text template (for UI fill-in). */
export function placeholders(t) { return [...String(t).matchAll(PLACEHOLDER_RE)].map((m) => m[1]); }

// ---- v0.8 GEM (gems and magma) ----
// New optional fields (docs/FEATURES-v08.md F3, js/data/gems.js): a recipe ingredient may be `{ tag: 'quality', n }` (one finished
// item with quality of the bill's chosen kind: Set a gem; the generic bill code never gathers it), and such a recipe may have an
// empty out list (the item comes back set). A structure may need 'emberPool' (built on a tile next to an ember pool, the Ember
// forge's rule: js/game/work/addons.js). Added here so the rows above keep their lines.
export const RECIPE_TAGS = Object.freeze(['quality']);
export const PLACE_NEEDS_V08 = Object.freeze(['emberPool']);
{
  const R = SCHEMAS.recipe, check = R.check;
  R.fields.in = list(obj({ k: opt(ref('item')), cat: opt(ref('itemCat')), n: int(1, 1000), mat: opt(ref('material')), tag: opt(oneOf(RECIPE_TAGS)) }), 1, 8);
  R.fields.out = list(obj({ k: ref('item'), n: int(1, 1000), matFrom: opt(int(0, 7)), mat: opt(ref('material')) }), 0, 8);
  R.check = (d, c) => {
    const tagged = (d.in || []).some((x) => x && x.tag);
    if (tagged) (d.in || []).forEach((x, i) => { if (x && x.tag && (x.k || x.cat)) c.err(`in[${i}]`, 'a tag ingredient has no k or cat'); });
    if (!(d.out || []).length && !tagged) c.err('out', 'needs at least one product');
    if (check) check({ ...d, in: (d.in || []).map((x) => (x && x.tag ? { ...x, k: 'tagged' } : x)) }, c);
  };
  SCHEMAS.structure.fields.needs = opt(list(oneOf([...PLACE_NEEDS, ...PLACE_NEEDS_V08])));
}

// ---- v0.8 TRD (trade depot and haggling) ----
// New optional trader fields (docs/FEATURES-v08.md F4, js/data/traders.js): `prizes` (item categories or item ids the people
// pay TRADE2.prizePct for; tools/tests/trade2.test.mjs checks each names a category or an item) and `refuses` (item categories
// they never buy). Added here so the trader row above keeps its line.
SCHEMAS.trader.fields.prizes = opt(list(str(), 1, 8));
SCHEMAS.trader.fields.refuses = opt(refs('itemCat', 0, 8));

// ---- v0.8 FARM (animals and farming) ----
// New optional plant fields (docs/FEATURES-v08.md F5; js/data/plants.js FARM rows, js/game/world/plants.js canSow while
// FARM2 is on): `seasons` (the sow window, season indexes 0-3, open sky only), `biomes` (region biome ids where it grows
// outdoors; empty = anywhere), `irrig` (sown only on irrigated ground), `ember` (sown only on the ember layer) and `text`.
// Added here so the plant rows above keep their lines.
SCHEMAS.plant.fields.seasons = opt(list(int(0, 3), 1, 4));
SCHEMAS.plant.fields.biomes = opt(list(id(), 0, 16));
SCHEMAS.plant.fields.irrig = opt(bool());
SCHEMAS.plant.fields.ember = opt(bool());
SCHEMAS.plant.fields.text = opt(text());

// ---- v0.8 CAV (exploring the caverns) ----
// New optional animal field (docs/FEATURES-v08.md F8, js/data/animals.js CAV rows): `text`, the Guide's words for the
// creature (js/ui/guideindex.js reads d.text). Added here so the animal row above keeps its line.
SCHEMAS.animal.fields.text = opt(text());

// ---- v0.8 LIT (wall-mounted lights) ----
// New optional structure field (js/data/lights2.js): `mount: 'wall'`, a light that hangs on a wall face (js/game/tools/
// wallmount.js): it takes no floor tile and lights the open side. Such a row is a 1 x 1 construct with a light.
export const MOUNTS = Object.freeze(['wall']);
{
  const S = SCHEMAS.structure, check = S.check;
  S.fields.mount = opt(oneOf(MOUNTS));
  S.check = (d, c) => {
    if (d.mount && (d.kind !== 'construct' || !d.light || !d.size || d.size[0] !== 1 || d.size[1] !== 1)) c.err('mount', 'a wall light is a 1 x 1 construct with a light');
    if (check) check(d, c);
  };
}

// ---- v0.9.9 TREE (the branching tree and learning by doing) ----
// New technology fields (js/data/research.js TREE, read by js/game/colony/knowledge.js): `branch`, `pre`
// (technologies it builds on) and `learn` (the ways to understand it). tools/validate-data.mjs checks the tree as a whole
// (no cycle; every technology can be learned by doing alone).
SCHEMAS.tech.fields.branch = opt(oneOf(['stone', 'fire', 'water', 'air', 'craft', 'life', 'war']));
SCHEMAS.tech.fields.pre = opt(refs('tech'));
SCHEMAS.tech.fields.learn = opt(list(obj({ by: oneOf(['do', 'document', 'scholar']), ev: str(), k: opt(str()), mat: opt(str()),
  any: opt(list(str(), 1, 16)), n: int(1, 10000), give: opt(int(1, 1000)), text: text() }), 1, 6));
