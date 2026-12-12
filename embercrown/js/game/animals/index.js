// Animals (owner K): one entry point that plugs the animal systems into the sim (slot 'animals')
// and the Animals work givers (js/game/work/givers/animals.js, K's) into BUS.workGivers.
// Importing has no side effects. Stage 2 (ai: true) turns the AI on: wild arrivals, wandering and
// grazing, pens, breeding and products, manhunters, and penGuard in the 'path' slot. Stage Z2.7: cavern life
// (caverns.js: the dens of Caverns I and II, their creatures kept inside their cavern, the cavern flora).

import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { wildSystem, penGuard } from './wild.js';
import { manhunterSystem, installManhunters } from './manhunter.js';
import { pensSystem, installPens } from './pens.js';
import { breedingSystem } from './breeding.js';
import { wildSpawnSystem } from './spawn.js';
import { ANIMAL_GIVERS } from '../work/givers/animals.js';
import { cavernLifeSystem } from './caverns.js';
// ---- v0.8 FARM (animals and farming) ----
import { installRoles } from './roles.js';
import { FERT_GIVER } from '../work/givers/grow.js';
import { installFarmZones } from '../world/plants.js';
// ---- v0.8 MIL (military depth) ----
import { installWar } from './war.js';
// ---- v0.8 CAV (exploring the caverns) ----
import { ruinsSystem } from '../world/ruins.js';

export * as spawn from './spawn.js';
export * as wild from './wild.js';
export * as manhunter from './manhunter.js';
export * as tame from './tame.js';
export * as pens from './pens.js';
export * as breeding from './breeding.js';
export * as herds from './herds.js';
export * as caverns from './caverns.js';

const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
const reg = (slot, name, fn, order = 0) => { if (!has(slot, name)) registerSystem(slot, name, fn, order); };

/** Register K's animal systems and the Animals givers (idempotent). */
export function installAnimals({ ai = false, giver = true } = {}) {
  reg('animals', 'manhunter', manhunterSystem, 10);
  if (ai) {
    installManhunters(); installPens();
    reg('animals', 'spawn', wildSpawnSystem, 0);
    reg('animals', 'caverns', cavernLifeSystem, 2);   // Z2.7: cavern flora and fauna (D > 1 only)
    reg('animals', 'wild', wildSystem, 5);
    reg('animals', 'pens', pensSystem, 20);
    reg('animals', 'breeding', breedingSystem, 30);
    reg('path', 'pen-guard', penGuard, 50);
  }
  if (giver) for (const g of ANIMAL_GIVERS) if (!BUS.workGivers.includes(g)) BUS.workGivers.push(g);
  // ---- v0.8 FARM (animals and farming): roles, pen settings, the daily zone pass and the fertilise job (inert while FARM2 is off)
  if (ai) { installRoles(); installFarmZones(); if (giver && !BUS.workGivers.includes(FERT_GIVER)) BUS.workGivers.push(FERT_GIVER); }
  // ---- v0.8 MIL (military depth): the warAnimal applier and the war animal system (inert while MIL2 is off)
  if (ai) installWar();
  // ---- v0.8 CAV (exploring the caverns): lost ruins, sightings, puffballs and bats (inert while CAVERNS2 is off)
  if (ai) reg('animals', 'ruins', ruinsSystem, 3);
}
