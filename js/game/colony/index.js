// Colony systems (owner K): one entry point that plugs wealth, tiers, research, the hold verbs, the
// Chronicle, deeds and the Dawn Ledger into the sim. Importing has no side effects; installColony()
// registers the tick systems (slot 'colony'), the C13 rebuild for rt.wealth, the command appliers
// (research, trade, caravan) and the BUS / terrain hooks of the ledger and the Chronicle.
// Animals install separately (js/game/animals/index.js).
//
// Stage 1a: wealth (HUD). Stage 1b: + tier Camp and the ledger. Stage 2: everything else.

import { registerSystem, tickSystems } from '../core/bus.js';
import { wealthSystem, installWealthRebuild } from './wealth.js';
import { tiersSystem } from './tiers.js';
import { researchSystem, installResearchCommands, installResearchGates, uninstallResearchGates } from './research.js';
import { verbsSystem } from './verbs/index.js';
import { ledgerSystem, installLedger, onTap, offTap } from './ledger.js';
import { deedsSystem } from './deeds.js';
import { installChronicle, chronicleTap, chronicleFounding } from './chronicle.js';
import { installTradeCommands, tradeSystem } from './trade.js';
import { installCaravanCommands } from './caravans.js';
// Stage Z2 (EMBERCROWN-FORTRESS.md 8.4): offices, visitors and petitions, justice, the Annals, renown, research by
// doing, the winch and the bench add-ons
import { installOffices, officesSystem } from './offices.js';
import { installVisitors, visitorsSystem } from './visitors.js';
import { installJustice } from './justice.js';
import { installLegends, legendTap, legendSystem } from './legends.js';
import { installRenown, renownSystem } from './renown.js';
import { installWinch } from './verbs/winch.js';
import { installAddons } from '../work/addons.js';
import { installRealmTick } from '../realm/tick.js';
import { installNews } from './news.js';
import { installFestivals } from './festivals.js';
import { installFeast } from './feastday.js';
// Stage T (docs/TAVERN.md): the tavern location (T.2), performances and works (T.3)
import { installTavern } from './tavern.js';
import { installExpeditions } from './expeditions.js';
import { declareFree, takeVassal } from './vassals.js';
import { setPact } from './pacts.js';
import { endWar } from './war.js';
import { registerApplier, hasApplier } from '../core/commands.js';
import './migrate-tav.js';   // registers the 'tav' sub-record migration (old taverns convert, T.6; flag TAVERN)
import { performSystem } from '../people/perform.js';
import { worksSeason } from './works.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON, dayOf } from '../core/time.js';
// ---- v0.9 SEA (seasons you can see and feel) ----
import { installSeasons2 } from '../world/seasons2.js';
import { installGuests2 } from './guests.js';   // ---- v0.9 VIS (visitors with stories) ----
import { installGoals2 } from './goals.js';   // ---- v0.9 GOL (hold-wide goals) ----
import { installAlchemy } from './alchemy.js';   // ---- v0.10.3 MIX (mixtures) ----
import { installCurrent } from '../world/current.js';   // ---- v0.11 ELEC (current) ----
import { knows as knowsTech, sameSpace } from '../world/mechanisms.js';   // ---- v0.11 ELEC ----
import { installChemistry } from './chemistry.js';   // ---- v0.11 CHEM (canisters, the sprayer) ----
import { chemPct } from './chemistry.js';   // ---- v0.11 COLD (a chiller's coolant) ----
import { COOL_CHEM } from '../world/climate.js';
import { installControl, bindDesk } from '../world/control.js';   // ---- v0.11 AUTO (the control desk) ----
import { sprayState } from './chemistry.js';   // ---- v0.11 AUTO ----

/** Works lose fame once a season (no-op with no tavern record). */
const worksSeasonSystem = (s) => { if (s.colony && s.colony.tav && s.tick % TICKS_PER_DAY === 0 && dayOf(s.tick) % DAYS_PER_SEASON === 0) worksSeason(s); };

export * as wealth from './wealth.js';
export * as tiers from './tiers.js';
export * as research from './research.js';
export * as verbs from './verbs/index.js';
export * as chronicle from './chronicle.js';
export * as ledger from './ledger.js';
export * as deeds from './deeds.js';
export * as factions from './factions.js';
export * as trade from './trade.js';
export * as caravans from './caravans.js';
export * as festivals from './festivals.js';
export * as feastday from './feastday.js';
export { setColonyContent } from './defs.js';

const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
const reg = (slot, name, fn, order = 0) => { if (!has(slot, name)) registerSystem(slot, name, fn, order); };

/**
 * Register K's colony systems (idempotent).
 * @param {{ tiers?: boolean, research?: boolean, verbs?: boolean, ledger?: boolean, deeds?: boolean,
 *           chronicle?: boolean, commands?: boolean }} [opts]  (`charters`: the pre-Stage-2.9 name of `verbs`)
 */
export function installColony({ tiers = false, research = false, charters = false, verbs = charters, ledger = false, deeds = false, chronicle = true, commands = true, trade = research, z2 = false } = {}) {
  installWealthRebuild();
  reg('colony', 'wealth', wealthSystem, 100);   // last in the slot: after every system that changes items or buildings
  if (tiers) reg('colony', 'tiers', tiersSystem, 110);
  // Stage 2 (research on): the research gates and discoveries, the Chronicle's story lines, caravans and envoys
  if (research) { reg('colony', 'research', researchSystem, 120); installResearchGates(); onTap(chronicleTap); reg('colony', 'founding', chronicleFounding, 105); }
  else { uninstallResearchGates(); offTap(chronicleTap); }
  if (trade) reg('colony', 'trade', tradeSystem, 125);
  if (verbs) reg('colony', 'verbs', verbsSystem, 130);
  if (ledger) { installLedger(); reg('colony', 'ledger', ledgerSystem, 140); }
  if (deeds) reg('colony', 'deeds', deedsSystem, 150);
  if (chronicle) installChronicle();
  installAlchemy();   // ---- v0.10.3 MIX: what a mixture bill takes and makes, and the hourly look at the recipe book ----
  installCurrent({ knows: knowsTech, sameSpace });   // ---- v0.11 ELEC: current, wire and motors (quiet in a hold with no electric machine) ----
  installControl(); bindDesk('chem', { sprayState });   // ---- v0.11 AUTO: the control desk's rules (nothing at all in a hold without one) ----
  installChemistry();   // ---- v0.11 CHEM: canisters and the sprayer (nothing in a hold with no canister loaded) ----
  COOL_CHEM.pct = chemPct;   // ---- v0.11 COLD: a chiller runs on the coolant in its canister ----
  installSeasons2();   // ---- v0.9 SEA: the hourly snowpack, flood and heat step (quiet while SEASONS2 is off) ----
  if (commands) { installResearchCommands(); installTradeCommands(); installCaravanCommands(); }
  installExpeditions();   // C6.5: inert without s.colony.exped
  if (!hasApplier('declareFree')) registerApplier('declareFree', (s) => { const r = declareFree(s); return r.ok ? r : { ok: false, reason: r.why }; });   // C6.4
  if (!hasApplier('takeVassal')) registerApplier('takeVassal', (s, c) => { const r = takeVassal(s, c.civ, { beaten: !!c.beaten }); return r.ok ? r : { ok: false, reason: r.why }; });
  if (!hasApplier('pact')) registerApplier('pact', (s, c) => { const r = c.act === 'terms' ? endWar(s, c.civ, c.how || 'peace') : c.act === 'free' ? declareFree(s) : setPact(s, c.civ, c.pact); return r.ok ? r : { ok: false, reason: r.why }; });   // C6.8
  // Stage Z2 (after installPeople: justice wraps the smash toil and the urgent think hook)
  if (z2) {
    installOffices(); reg('colony', 'offices', officesSystem, 135);
    installVisitors(); reg('colony', 'visitors', visitorsSystem, 136);
    installJustice();                                  // 'justice' at 137
    installTavern(); reg('colony', 'perform', performSystem, 139); reg('colony', 'works', worksSeasonSystem, 149); // 'tavern' at 138
    installGuests2();   // ---- v0.9 VIS: GUESTS2 hooks into visitors.js and perform.js (inert while the flag is off) ----
    installGoals2();    // ---- v0.9 GOL: the hourly goal check and the gol2 command (inert while GOALS2 is off) ----
    installRenown(); reg('colony', 'renown', renownSystem, 145);
    installLegends(); onTap(legendTap); reg('colony', 'legends', legendSystem, 146);
    installWinch(); installAddons();
    installRealmTick(); installNews(); installFestivals(); installFeast(); // 'realmtick' at 104, 'news' at 147 (2.8), 'festivals' at 148 (W6.4b)
  }
}
