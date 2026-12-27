# Parity

What exists compared with Space Station 14. **Done** means finished for its scope, **partial** means playable with the gaps listed. Imported numbers and names are in `content/generated`; `content/generated/IMPORT_REPORT.md` lists what the importer skipped.

| System | State | Source | Different or missing |
|---|---|---|---|
| Walking and running | done | `mob` movement speed | No acceleration (see DECISIONS) |
| Airlocks, access, opening and closing | partial | `Entities/Structures/Doors` | Stop without power and can then be pried, or forced by hand. Cell doors bolt; doors can be welded. No wires or crushing |
| Hands, bag grid, belt, pockets, clothing | partial | `Item`, `Storage`, `Clothing` | Items cannot be rotated in the grid |
| Picking up, dropping, throwing | partial | `ThrowingSystem` | Thrown things do no damage |
| Handing items over | done | `Offer` | Shown as a card to accept or refuse |
| Lockers and crates, hiding inside | partial | `EntityStorage` | No locks beyond ID access, no welding. Contents are laid out in rows, not a heap, so a finger can choose |
| Pulling | partial | `PullingSystem` | No grab stages |
| Slipping | partial | `SlipperySystem` | Knocks down, no injury |
| Vending machines | partial | `VendingMachine` inventories | Free, no stock refill or hacking |
| Paper and pens | done | `Paper` | Plain text only, no formatting or stamps |
| Speech, whisper, radio, emotes | partial | chat ranges | Radio needs its telecoms server powered; the dead talk among themselves. No languages or accents |
| Sight, darkness, hearing through walls | partial | own system | Sound path is ours |
| Examine, radial menu, pointing | done | verbs | Only actions that exist |
| Station map | partial | original | One map, 74 rooms, about the size of a small SS14 station. Lights, stock, litter and tunnel blockages vary each shift |
| Station editor | partial | own system (SS14 has a mapping mode) | Rooms, doors, windows and furniture by finger; wiring, pipes and fittings are automatic and cannot be placed by hand. No turning or mirroring of rooms. Up to 90 rooms and 1,500 things |
| Jobs | partial | `Roles/Jobs` | Starting gear, access, slots and spawn points for the imported jobs. Extended access applies below 15 human players, as in SS14. Duties for every department, light ones in science, cargo and command |
| Crew bots | partial | own system | Senses, fading memory, opinions, needs, moods, 11 traits and 68 quirks drive what they do. They run the power, mend hulls, fight fires, treat patients, cook, serve, farm, clean and patrol. Officers question, search, cuff, charge and jail. No cargo orders. Science, cargo and command have only light routines |
| Conversation | partial | own system | Bots understand common greetings, questions, orders, accusations, threats and trades in English by pattern, and answer from memory. Unusual wording gets a short question back |
| Online rooms, codes, public list | done | own system |  |
| Dropped connection, stand-in, return | done | own system |  |
| Solo play | partial | own system | Not saved on reload |
| Prediction, area filtering, delta snapshots | done | own system |  |
| Lag compensation | done | own system | Blows and shots look back to what the attacker saw, 0.4 s at most |
| Filter, limits, mute, report, vote-kick, host controls, logs | done | own system | Reports go to the server log only |
| PDA | partial | `PDA` | Orders and shop, crew, map, notes, guide. No messages or programs |
| Guidebook | partial | own text | Twenty-three pages |
| Settings: text size, left-handed, calm motion, vibration, battery saver | done | own system |  |
| Installable app, offline solo | partial | own system | Built; not tried on a physical phone |
| Combat toggle, aim stick, swings, alerts, health display | done | own layout | Exact numbers only from a health analyzer |
| Body target picker | missing |  | SS14 at this commit has none; damage is to the whole body |
| Gas: pressure, flow, venting, heat | done | `Content.Server/Atmos` | 2,500 L tiles, 101.325 kPa, 293.15 K. Oxygen, nitrogen, carbon dioxide, plasma, tritium, water vapour, ammonia and nitrous oxide only |
| Fire | partial | plasma and tritium reactions | Burns gas and people. Furniture, walls and items do not burn |
| Firelocks, fire alarms, air alarms, vents, scrubbers, canisters | partial | `Atmos/Piping` | Real supply and waste networks. Heaters, freezers, pumps, filters and mixers cannot be operated. Pipes cannot be built |
| Breathing, tanks, pressure, temperature | done | `RespiratorSystem`, `BarotraumaSystem`, `TemperatureSystem` | |
| Power: engine, storage, substations, APCs, devices | partial | `Power` | Networks split and join. The engine is an antimatter one that starts running; other generators are missing |
| Damage, critical state, death, stamina, blood | partial | `Damage`, `MobThresholds`, `Stamina`, `Bloodstream` | No rotting, no cloning. The dead can watch others or come back as new crew |
| Medicine | partial | `Healing`, `HealthAnalyzer`, `Defibrillator` | Packs, gauze, blood, analyzer, defibrillator. No drugs, surgery or cryo |
| Melee and guns | partial | `Weapons` | Rates and damage tested within 5% for 14 weapons. Explosives from the shop work. No wielding or disarming. Revolvers load one round at a time, no speed loaders |
| Building and repair | partial | `Recipes/Construction` | Girders, walls, reinforced walls, grilles, windows, tables, floors, lattice, cable. No airlocks, machines, boards, pipes or furniture |
| Wire hacking | missing |  | |
| Falling into space | partial | | You drift and need a wall or a push. No jetpacks |
| Food and drink | partial | `Nutrition`, `Kitchen` | Hunger, thirst, cooking in ovens, drinks machines, vending, drunkenness. A small set of recipes |
| Botany | partial | `Botany` | Plant, water, harvest. No mutations, pests or fertiliser |
| Medicine by injection | partial | `Injector` | Single-use pens and pills, with overdoses. No syringes, hyposprays or mixing |
| Chemistry, science, cargo, silicon | missing |  | Milestone 5 |
| Shuttle and round flow | partial | `EmergencyShuttle` settings | Called, recalled, docked for 3 minutes, 1 to 3 minutes of flight, automatic at 120 minutes or 70% dead. One shuttle design. Ours calls itself; no authorising an early launch and no escape pods |
| Classic and Short Shift | done | own rule | Short halves only the large timers |
| Traitors | partial | `Traitor` rule, `Objectives` | Head count, delay, 20 telecrystals and objective weights imported. Orders to steal, kill, protect, help, escape and die. No sabotage or station-wide orders, no codeword-only contact |
| Traitor shop | partial | `uplink_catalog` | 40 of 158 listings. The other 118 need systems that do not exist yet; `content/generated/uplink.json` names them |
| Evidence | partial | `Forensics` | Prints, fibres, blood on clothes and floors, scanner, pad. No DNA, camera footage or door logs |
| Security | partial | `Cuffs`, `CriminalRecords` | Cuffs, searching, records, cell timers on the doors. No armoury sign-out or trials |
| Accidents | partial | `events.yml` weights, delays and minimum crew | Meteors, gas leaks, solar flares, power faults, vent clogs, clerical errors, haywire machines, hallucinations. No ion storm, vermin, kudzu, anomalies or immovable rod |
| Explosions | partial | `ExplosionSystem` | Damage by distance, holes in the deck, broken walls. Emagged doors stay open to anyone |
| Ghosts | partial | own layout | Watch anybody, talk to the dead, return as new crew. No haunting or special roles |
| Ending | done | own text | Every role, order and result, key moments, statistics, and a line from each bot |
| Other threats, silicon-led rounds, story director | missing |  | Milestone 6 |
