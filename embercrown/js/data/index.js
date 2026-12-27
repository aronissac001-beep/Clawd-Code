// Content registry (owner G; contract C11). Imports every colony data file statically (no build
// step; the service worker caches them) and builds the registry once. core/content.js (A) installs
// it: setContentLookup(commandLookup(CONTENT)), setItemDefs(itemDefLookup(CONTENT)),
// setWorkBalance(balanceOf(CONTENT, 'work')). Pure: building the registry has no side effects.
// The import list must match DATA_FILES in schema.js (validate-data checks it).

import { DATA_FILES, buildRegistry, validate } from './schema.js';
import * as m_balance from './balance.js';
import * as m_worldgen from './worldgen.js';
import * as m_materials from './materials.js';
import * as m_items from './items.js';
import * as m_quality from './quality.js';
import * as m_plants from './plants.js';
import * as m_animals from './animals.js';
import * as m_recipes from './recipes.js';
import * as m_structures_housing from './structures/housing.js';
import * as m_structures_walls from './structures/walls.js';
import * as m_structures_storage from './structures/storage.js';
import * as m_structures_farming from './structures/farming.js';
import * as m_structures_workshops from './structures/workshops.js';
import * as m_structures_defence from './structures/defence.js';
import * as m_structures_utility from './structures/utility.js';
import * as m_structures_civic from './structures/civic.js';
import * as m_structures_prestige from './structures/prestige.js';
import * as m_rooms from './rooms.js';
import * as m_research from './research.js';
import * as m_tiers from './tiers.js';
import * as m_renown from './renown.js';
import * as m_addons from './addons.js';
import * as m_professions from './professions.js';
import * as m_perks from './perks.js';
import * as m_roles from './roles.js';
import * as m_advice from './advice.js';
import * as m_embertouch from './embertouch.js';
import * as m_skills from './skills.js';
import * as m_traits from './traits.js';
import * as m_needs from './needs.js';
import * as m_thoughts from './thoughts.js';
import * as m_breaks from './breaks.js';
import * as m_worktypes from './worktypes.js';
import * as m_ancestries from './ancestries.js';
import * as m_names from './names.js';
import * as m_backstories from './backstories.js';
import * as m_starts from './starts.js';
import * as m_storytellers from './storytellers.js';
import * as m_incidents from './incidents.js';
import * as m_raiders from './raiders.js';
import * as m_factions from './factions.js';
import * as m_traders from './traders.js';
import * as m_deeds from './deeds.js';
import * as m_creeds from './creeds.js';
import * as m_festivals from './festivals.js';
import * as m_visitors from './visitors.js';
import * as m_laws from './laws.js';
import * as m_offices from './offices.js';
import * as m_tavern from './tavern.js';
import * as m_city_circles from './city/circles.js';
import * as m_city_citytypes from './city/citytypes.js';
import * as m_text_letters from './text/letters.js';
import * as m_text_thoughts from './text/thoughts.js';
import * as m_text_chronicle from './text/chronicle.js';
import * as m_text_nemesis from './text/nemesis.js';
import * as m_text_artifacts from './text/artifacts.js';
import * as m_text_help from './text/help.js';
import * as m_text_incidents from './text/incidents.js';
import * as m_text_names_city from './text/names-city.js';
// ---- v0.8 MED (medicine) ----
import * as m_medicine from './medicine.js';
// ---- v0.8 GEM (gems and magma) ----
import * as m_gems from './gems.js';
// ---- v0.8 FARM (animals and farming) ----
import * as m_farm2 from './farm2.js';
// ---- v0.8 MIL (military depth) ----
import * as m_military2 from './military2.js';
// ---- v0.8 NOB (nobles' demands and strange moods) ----
import * as m_nobles2 from './nobles2.js';
// ---- v0.8 CAV (exploring the caverns) ----
import * as m_caverns2 from './caverns2.js';
// ---- v0.8 LIT (wall-mounted lights) ----
import * as m_lights2 from './lights2.js';
// ---- v0.8 BRG (bridges over water) ----
import * as m_bridges2 from './bridges2.js';
// ---- v0.8 SOC (talk and thoughts) ----
import * as m_talk from './talk.js';
// ---- v0.8 ENG (Engrave and Prospect) ----
import * as m_engrave from './engrave.js';
// ---- v0.8 FSH (fishing and the early-food advisor) ----
import * as m_fish from './fish.js';
// ---- v0.9 KID (children's lives) ----
import * as m_childhood from './childhood.js';
// ---- v0.9 SEA (seasons you can see and feel) ----
import * as m_seasons2 from './seasons2.js';
// ---- v0.9 VIS (visitors with stories) ----
import * as m_guests from './guests.js';
// ---- v0.9 CMB (better combat) ----
import * as m_combat2 from './combat2.js';
// ---- v0.9 WSH (deeper workshops) ----
import * as m_workshops2 from './workshops2.js';
// ---- v0.9 GOL (hold-wide goals) ----
import * as m_goals from './goals.js';
// ---- v0.9 HEAT (heat and temperature you can manage) ----
import * as m_heat2 from './heat2.js';
// ---- v0.9 ATM (atmospherics) ----
import * as m_atmos2 from './atmos2.js';
// ---- v0.10.3 MIX (mixtures) ----
import * as m_alchemy from './alchemy.js';
// ---- v0.10.3 THROW (what mixtures do) ----
import * as m_alchfight from './alchfight.js';

/** path -> module namespace, for every non-reuse DATA_FILES entry. */
export const MODULES = Object.freeze({
  'balance.js': m_balance,
  'worldgen.js': m_worldgen,
  'materials.js': m_materials,
  'items.js': m_items,
  'quality.js': m_quality,
  'plants.js': m_plants,
  'animals.js': m_animals,
  'recipes.js': m_recipes,
  'structures/housing.js': m_structures_housing,
  'structures/walls.js': m_structures_walls,
  'structures/storage.js': m_structures_storage,
  'structures/farming.js': m_structures_farming,
  'structures/workshops.js': m_structures_workshops,
  'structures/defence.js': m_structures_defence,
  'structures/utility.js': m_structures_utility,
  'structures/civic.js': m_structures_civic,
  'structures/prestige.js': m_structures_prestige,
  'rooms.js': m_rooms,
  'research.js': m_research,
  'tiers.js': m_tiers,
  'renown.js': m_renown,
  'addons.js': m_addons,
  'professions.js': m_professions,
  'perks.js': m_perks,
  'roles.js': m_roles,
  'advice.js': m_advice,
  'embertouch.js': m_embertouch,
  'skills.js': m_skills,
  'traits.js': m_traits,
  'needs.js': m_needs,
  'thoughts.js': m_thoughts,
  'breaks.js': m_breaks,
  'worktypes.js': m_worktypes,
  'ancestries.js': m_ancestries,
  'names.js': m_names,
  'backstories.js': m_backstories,
  'starts.js': m_starts,
  'storytellers.js': m_storytellers,
  'incidents.js': m_incidents,
  'raiders.js': m_raiders,
  'factions.js': m_factions,
  'traders.js': m_traders,
  'deeds.js': m_deeds,
  'creeds.js': m_creeds,
  'festivals.js': m_festivals,
  'visitors.js': m_visitors,
  'laws.js': m_laws,
  'offices.js': m_offices,
  'tavern.js': m_tavern,
  'city/circles.js': m_city_circles,
  'city/citytypes.js': m_city_citytypes,
  'text/letters.js': m_text_letters,
  'text/thoughts.js': m_text_thoughts,
  'text/chronicle.js': m_text_chronicle,
  'text/nemesis.js': m_text_nemesis,
  'text/artifacts.js': m_text_artifacts,
  'text/help.js': m_text_help,
  'text/incidents.js': m_text_incidents,
  'text/names-city.js': m_text_names_city,
  // ---- v0.8 MED (medicine) ----
  'medicine.js': m_medicine,
  // ---- v0.8 GEM (gems and magma) ----
  'gems.js': m_gems,
  // ---- v0.8 FARM (animals and farming) ----
  'farm2.js': m_farm2,
  // ---- v0.8 MIL (military depth) ----
  'military2.js': m_military2,
  // ---- v0.8 NOB (nobles' demands and strange moods) ----
  'nobles2.js': m_nobles2,
  // ---- v0.8 CAV (exploring the caverns) ----
  'caverns2.js': m_caverns2,
  // ---- v0.8 LIT (wall-mounted lights) ----
  'lights2.js': m_lights2,
  // ---- v0.8 BRG (bridges over water) ----
  'bridges2.js': m_bridges2,
  // ---- v0.8 SOC (talk and thoughts) ----
  'talk.js': m_talk,
  // ---- v0.8 ENG (Engrave and Prospect) ----
  'engrave.js': m_engrave,
  // ---- v0.8 FSH (fishing and the early-food advisor) ----
  'fish.js': m_fish,
  // ---- v0.9 KID (children's lives) ----
  'childhood.js': m_childhood,
  // ---- v0.9 SEA (seasons you can see and feel) ----
  'seasons2.js': m_seasons2,
  // ---- v0.9 VIS (visitors with stories) ----
  'guests.js': m_guests,
  // ---- v0.9 CMB (better combat) ----
  'combat2.js': m_combat2,
  // ---- v0.9 WSH (deeper workshops) ----
  'workshops2.js': m_workshops2,
  // ---- v0.9 GOL (hold-wide goals) ----
  'goals.js': m_goals,
  // ---- v0.9 HEAT (heat and temperature you can manage) ----
  'heat2.js': m_heat2,
  // ---- v0.9 ATM (atmospherics) ----
  'atmos2.js': m_atmos2,
  // ---- v0.10.3 MIX (mixtures) ----
  'alchemy.js': m_alchemy,
  // ---- v0.10.3 THROW (what mixtures do) ----
  'alchfight.js': m_alchfight,
});

/** Manifest entries with their modules, in DATA_FILES order. */
export const ENTRIES = Object.freeze(DATA_FILES.map((e) => ({ ...e, mod: e.reuse ? null : MODULES[e.path] || null })));
/** The content registry: has(kind, id), get(kind, id), all(kind), srcOf, kinds, errors. */
export const CONTENT = buildRegistry(ENTRIES);
/** Full schema and reference validation (debug builds and tools; not run at import). */
export const validateContent = () => validate(CONTENT, ENTRIES);
