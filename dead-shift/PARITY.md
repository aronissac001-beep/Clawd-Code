# Parity

What exists compared with Space Station 14. **Done** means finished for its scope, **partial** means playable with the gaps listed. Imported numbers and names are in `content/generated`; `content/generated/IMPORT_REPORT.md` lists what the importer skipped.

| System | State | Source | Different or missing |
|---|---|---|---|
| Walking and running | done | `mob` movement speed | No acceleration (see DECISIONS) |
| Airlocks, access, opening and closing | partial | `Entities/Structures/Doors` | Stop without power and can then be pried. No bolts, wires, welding shut or crushing |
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
| Jobs | partial | `Roles/Jobs` | Starting gear, access, slots and spawn points for the imported jobs. Extended access applies below 15 human players, as in SS14. No duties |
| Crew bots | partial | own system | Senses, fading memory, opinions, needs, moods, 11 traits and 68 quirks drive what they do. They run the power, mend hulls, fight fires, treat patients, cook, serve, farm, clean and patrol. No arrests, investigations or cargo orders. Science, cargo and command have only light routines |
| Conversation | partial | own system | Bots understand common greetings, questions, orders, accusations, threats and trades in English by pattern, and answer from memory. Unusual wording gets a short question back |
| Online rooms, codes, public list | done | own system |  |
| Dropped connection, stand-in, return | done | own system |  |
| Solo play | partial | own system | Not saved on reload |
| Prediction, area filtering, delta snapshots | done | own system |  |
| Lag compensation | done | own system | Blows and shots look back to what the attacker saw, 0.4 s at most |
| Filter, limits, mute, report, vote-kick, host controls, logs | done | own system | Reports go to the server log only |
| PDA | partial | `PDA` | Crew, map, notes, guide. No messages, objectives or programs |
| Guidebook | partial | own text | Thirteen pages |
| Settings: text size, left-handed, calm motion, vibration, battery saver | done | own system |  |
| Installable app, offline solo | partial | own system | Built; not tried on a physical phone |
| Combat toggle, aim stick, swings, alerts, health display | done | own layout | Exact numbers only from a health analyzer |
| Body target picker | missing |  | SS14 at this commit has none; damage is to the whole body |
| Gas: pressure, flow, venting, heat | done | `Content.Server/Atmos` | 2,500 L tiles, 101.325 kPa, 293.15 K. Oxygen, nitrogen, carbon dioxide, plasma, tritium, water vapour, ammonia and nitrous oxide only |
| Fire | partial | plasma and tritium reactions | Burns gas and people. Furniture, walls and items do not burn |
| Firelocks, fire alarms, air alarms, vents, scrubbers, canisters | partial | `Atmos/Piping` | Real supply and waste networks. Heaters, freezers, pumps, filters and mixers cannot be operated. Pipes cannot be built |
| Breathing, tanks, pressure, temperature | done | `RespiratorSystem`, `BarotraumaSystem`, `TemperatureSystem` | |
| Power: engine, storage, substations, APCs, devices | partial | `Power` | Networks split and join. The engine is an antimatter one that starts running; other generators are missing |
| Damage, critical state, death, stamina, blood | partial | `Damage`, `MobThresholds`, `Stamina`, `Bloodstream` | No rotting, no cloning. Death leaves you watching from the body |
| Medicine | partial | `Healing`, `HealthAnalyzer`, `Defibrillator` | Packs, gauze, blood, analyzer, defibrillator. No drugs, surgery or cryo |
| Melee and guns | partial | `Weapons` | Rates and damage tested within 5% for 14 weapons. No wielding, disarming, grenades or explosions. Revolvers load one round at a time, no speed loaders |
| Building and repair | partial | `Recipes/Construction` | Girders, walls, reinforced walls, grilles, windows, tables, floors, lattice, cable. No airlocks, machines, boards, pipes or furniture |
| Wire hacking | missing |  | |
| Falling into space | partial | | You drift and need a wall or a push. No jetpacks |
| Food and drink | partial | `Nutrition`, `Kitchen` | Hunger, thirst, cooking in ovens, drinks machines, vending, drunkenness. A small set of recipes |
| Botany | partial | `Botany` | Plant, water, harvest. No mutations, pests or fertiliser |
| Medicine by injection | partial | `Injector` | Single-use pens and pills, with overdoses. No syringes, hyposprays or mixing |
| Chemistry, science, cargo, silicon | missing |  | Milestone 5 |
| Antagonists, director, objectives, shuttle, round end, ghosts | missing |  | Milestones 4 and 6 |
