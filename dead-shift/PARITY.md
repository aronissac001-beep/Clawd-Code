# Parity

What exists compared with Space Station 14. **Done** means finished for its scope, **partial** means playable with the gaps listed. Imported numbers and names are in `content/generated`; `content/generated/IMPORT_REPORT.md` lists what the importer skipped.

| System | State | Source | Different or missing |
|---|---|---|---|
| Walking and running | done | `mob` movement speed | No acceleration (see DECISIONS) |
| Airlocks, access, opening and closing | partial | `Entities/Structures/Doors`, `Wires` | Bolts, wires, welding, crushing with the safety off, prying, forcing by hand. No emergency access or per-door timers from a console |
| Hands, bag grid, belt, pockets, clothing | partial | `Item`, `Storage`, `Clothing` | Items cannot be rotated in the grid |
| Picking up, dropping, throwing | partial | `ThrowingSystem` | Knives, stars, spears and darts stay stuck until pulled out, one at a time. Bolas |
| Handing items over | done | `Offer` | Shown as a card to accept or refuse |
| Lockers and crates, hiding inside | partial | `EntityStorage` | No locks beyond ID access, no welding. Contents are laid out in rows, not a heap, so a finger can choose |
| Pulling | done | `PullingSystem` | Pull, hold tight, choke. SS14 has only the pull and the shove; the two holds are ours, after SS13 |
| Slipping | partial | `SlipperySystem` | Knocks down, no injury |
| Vending machines | partial | `VendingMachine` inventories | Free. Wires reveal hidden stock, jam or make them spit. No refills |
| Paper and pens | done | `Paper` | Plain text only, no formatting. Three stamps |
| Mouse and keyboard | partial | Keys and mouse actions of SS14 and its older relatives | Column of chat, windows, right-click list, hover names, 30 keys. Keys can be changed in Settings. One window at a time, no dragging one thing in the world onto another |
| Speech, whisper, radio, emotes | partial | chat ranges | Radio needs its telecoms server powered; the dead talk among themselves. No languages or accents |
| Sight, darkness, hearing through walls | partial | own system | Sound path is ours |
| Examine, radial menu, pointing | done | verbs | Only actions that exist |
| Station map | partial | original | One map, 94 rooms, about the size of a small SS14 station. Lights, stock, litter and tunnel blockages vary each shift |
| Station editor | partial | own system (SS14 has a mapping mode) | Rooms, doors, windows and furniture by finger; wiring and the usual air pipes are automatic, and pipes in five colours, pumps, valves and filters can be laid by hand. Gas chambers cannot be placed. No turning or mirroring of rooms. Up to 96 rooms and 1,500 things. It cannot draw pipes, so gas chambers cannot be added there; a station that has them keeps them |
| Jobs | partial | `Roles/Jobs` | 38 jobs with their starting gear, access and slots, and a working day for each. No job timers, traits or loadouts. Extended access applies below 15 human players, as in SS14 |
| Crew bots | partial | own system | Every job has a routine with real results, and most need another department. Heads hand out work, the Head of Personnel hires, the Captain sets the alert. Counselling, lending books and visiting fail about half the time, because people walk off. Engineers close open door panels but do not mend cut wires Each is one of 18 characters with their own words, a want they go after and a fear that shows, and they shelter from anything enormous. Ordinary crew also steal, miss things, accuse, complain, strike, brawl with bare hands and run quizzes; no disarming or grabbing in a brawl |
| Conversation | partial | own system | Bots understand common greetings, questions, orders, accusations, threats and trades in English by pattern, and answer from memory. Unusual wording gets a short question back They argue about 24 subjects, answer questions about themselves, and bring up what you did for or to them. Nothing is remembered between shifts. |
| Online rooms, codes, public list | done | own system |  |
| Dropped connection, stand-in, return | done | own system |  |
| Solo play | done | own system | Put away on the device every two minutes and on leaving, offered again on the title screen. Whatever anybody was halfway through is dropped. A new version of the game cannot open an old save, and a private window may not keep one |
| Prediction, area filtering, delta snapshots | done | own system |  |
| Lag compensation | done | own system | Blows and shots look back to what the attacker saw, 0.4 s at most |
| Screen layout | done | own drawing, laid out like /tg/station | No body-part targeting, no movable windows. Other clothing slots are one tap away, in the bag window |
| Filter, limits, mute, report, vote-kick, host controls, logs | done | own system | Reports go to the server log only |
| PDA | partial | `PDA` | Orders and shop, messages, crew, news, map, notes, guide. Messages belong to the PDA and its card. No other programs |
| Guidebook | done | own text | 37 pages, every job, and a searchable list of every mixture |
| Settings: text size, left-handed, calm motion, vibration, battery saver | done | own system |  |
| Installable app, offline solo | partial | own system | Built; not tried on a physical phone |
| Combat toggle, aim stick, swings, alerts, health display | done | own layout | Exact numbers only from a health analyzer |
| Body target picker | missing |  | SS14 at this commit has none; damage is to the whole body |
| Gas: pressure, flow, venting, heat | done | `Content.Server/Atmos` | 2,500 L tiles, 101.325 kPa, 293.15 K. Oxygen, nitrogen, carbon dioxide, plasma, tritium, water vapour, ammonia and nitrous oxide only |
| Fire | partial | plasma and tritium reactions | Burns gas and people. Furniture, walls and items do not burn |
| Gas chambers | partial | SS14 maps' atmospherics | Nitrogen, oxygen, carbon dioxide, nitrous oxide, tritium, plasma and mixed waste, filled by filters on the waste pipe, plus a burn and a cold reaction chamber. Station air is really mixed from the first two. Pumps, filters, mixer, freezers, igniter and space doors are worked from one console (SS14 has you walk to each); the burn chamber also has buttons on the wall by the glass. Plasma, carbon dioxide and nitrous oxide are a stock, not mined. |
| Rapid pipe dispenser, pipes and pumps | partial | `RPD`, `Atmos/Piping`; the five colours are after SS13 | Lays and lifts pipe in five colours that cross without joining, pumps, valves, filters, mixers, vents, scrubbers and ports. Pipes turn by themselves to meet their neighbours. No heat exchanger loops or pipes under pressure bursting |
| Gas turbine | partial | None in SS14; our sums | Burn chamber gas drives it, up to 140 kW seen. Glass and walls give way under pressure. Technicians open and shut it |
| Disposals and mail tubes | partial | `Piping/disposal` pictures; routes and figures ours | Units to throw into, climb into or be pushed into, an outlet by the recycler, six mailing units with a choice of address. The crew post what other departments ask for. The tubes cannot be seen, rerouted or built |
| Firelocks, fire alarms, air alarms, vents, scrubbers, canisters | partial | `Atmos/Piping` | Real supply and waste networks. Firelocks across halls and on doorsteps, opened with an engineering card, a crowbar or, slowly, by hand. Freezers run only at the crystal, on their tile and the ones beside it. Space heaters and portable scrubbers work. Pipes in three separate sets are laid, cut and joined; pumps, valves, regulators, filters, mixers, ports, heaters and freezers are built, set and worked. No bends drawn by hand, no pipe on the station map |
| Breathing, tanks, pressure, temperature | done | `RespiratorSystem`, `BarotraumaSystem`, `TemperatureSystem` | |
| Power: engine, storage, substations, APCs, devices | partial | `Power` | Networks split and join. Antimatter engine, solar panels, portable generators and the crystal (its gas table, decay and output are ours). The singularity and Tesla engines work: containment, accelerator, collectors, coils, and what happens when they get loose. The thermoelectric generator can be built from the Build menu; the station does not start with one and bots never build one. Solar panels and engines cannot be built by hand. Crystal collectors need no plasma tanks |
| Damage, critical state, death, stamina, blood | partial | `Damage`, `MobThresholds`, `Stamina`, `Bloodstream` | No rotting. Broken bones and bleeding inside are ours. The dead can watch others or come back as new crew |
| Medicine | partial | `Healing`, `HealthAnalyzer`, `Defibrillator`, `CryoPod` | Packs, gauze, blood, analyzer, defibrillator, drugs, cryo pods. Surgery, cloning, illnesses and genetics have rows of their own |
| Surgery and broken bones | partial | SS14 has none in play; its tools and pictures, our rules | Four bones, bleeding inside, five operations in steps, rough tools, tables and beds, splints. Implants found and taken out, brains into cyborgs. No replacement organs or limbs, no infection of wounds |
| Cloning | partial | SS14 took its own out; its pod and console, our sums | Copy, meat, two and a half minutes. One body to a mind. No faulty copies, no reclaimer: raw meat only |
| Illnesses | partial | SS14 took its own out; our rules | A strain is made up each round from nine signs and ten cures. Coughs, touch, masks, swabs, analyser, vaccine, immunity. Nobody can breed one on purpose |
| Genetics | partial | None in SS14; our rules | Twelve genes, spelt afresh each round, a pair puzzle, strain, injectors. No hulks or telekinesis, no monkeys to practise on, and bots leave it alone |
| Melee and guns | partial | `Weapons` | Rates and damage tested within 5% for 14 weapons. Explosives from the shop work. Long guns, axes, spears and hammers take both hands by themselves when the other is free, with SS14's aim and damage for one hand and two. Shoving works with SS14's odds. Revolvers load one round at a time, no speed loaders |
| Building and repair | partial | `Recipes/Construction` | Girders, walls, reinforced walls, grilles, windows, tables, floors, lattice, cable, machines, computers and doors from boards. Pipes and what goes on them. No furniture. Built doors are plain or glass |
| Wire hacking | partial | `Wires` | Colours laid afresh each round for doors, vending machines, computers and machines. Some SS14 wires are left out |
| Falling into space | partial | | You drift and need a wall or a push. No jetpacks |
| Food and drink | partial | `Nutrition`, `Kitchen` | Hunger, thirst, 146 recipes in microwaves and ovens, drinks machines, vending, drunkenness |
| Botany | partial | `Botany` | 72 plants, water, food, weeds, pests, mutagen, fertiliser, cross-pollination, seed extractor, kudzu. Water goes straight in and other reagents soak at 1 unit every 3 seconds. No sentient plants |
| Medicine by injection | partial | `Injector` | Pens, pills, syringes, hyposprays, the hypopen, overdoses |
| Chemistry | partial | `Reagents`, `Reactions` | 310 reactions, dispenser, ChemMaster, hotplate, grinder, smoke and foam. No splashing or skin contact, centrifuge and electrolysis unit, no holy or DNA reactions. Smoke does not block sight, and drowsiness is simplified |
| Cargo | partial | `CargoProduct`, `CargoBounty` | 221 wares (11 not importable, 9 engine crates held back until there is an engine for them), 62 of 73 bounties, live animals, restocks for vending machines, fultons, crushers, jetpacks, department accounts, mail, supply shuttle. The shuttle flies itself on our timing. No fragile, priority or late mail, and no skipping bounties |
| Salvage | partial | `Salvage` | Magnet offers of rocks and wrecks, 17 ores, drill, ore processor. Rocks are held at the airlock. No expeditions or creatures |
| Research and lathes | partial | `Research`, `Lathe` | 50 technologies and 340 recipes. 83 recipes for things this game has no use for are left out. No better machine parts, as in SS14 at this commit |
| Anomalies | partial | `Anomaly` | Scanner, vessels, particles (the emitter aims itself), cores. No flesh, flora, liquid, shadow, tech or santa kinds, and no behaviours |
| Artifacts | partial | `XenoArch` | Node chains, triggers, points. Many effects missing, no handheld ones |
| Station AI | partial | `StationAi` | Sees by camera, works doors and machines, laws, 5-minute reserve without power. Laws are shared by the AI and all cyborgs unless emagged |
| Cyborgs and robotics | partial | `Borgs` | Six kinds with built-in tools, battery, repair, emag, building one in SS14's order. Up to three extra modules can be fitted. A cell can be swapped with a Research card; no brains from people. One positronic brain in stock |
| Exosuits | working | `Mech`, `Construction` | Ripley, H.O.N.K., HAMTR and Vim, built part by part with SS14's steps, prices, speeds and armour. Clamp and horn. Bots build a Ripley and unload the supply shuttle with it. No big combat suits, as in SS14's own fabricator. The pilot's own hands are out of use inside, where SS14 lets some suits hold tools |
| ID computer, alert levels, news | partial | `IdCardConsole`, `AlertLevel`, `MassMedia` | One held card at a time. A job change also changes the crew list. Alert levels change how the crew behave, not the shuttle's timing or the lights |
| Small machines and hand tools | partial | `RCD`, `Holoprojector`, `HandTeleporter`, `Labeler`, `MagicMirror` | Rapid builder, holoprojectors, holofan, hand teleporter, door remotes, labeler, light replacer, geiger counter, T-ray, parcel wrap, flares, lighters and smokes, jukebox, mirror, heater, scrubber, emitter switch, monitors, intercoms, water cooler, cryo sleeper, light switches, inflatable walls and doors, tools with several ends, mousetraps, igniters, mortar and juicer, ore, anomaly and spectral finders. Losing gravity only slows people down: nobody floats. No cloning, signallers, pAIs, cartridges, Fulton or spray painter |
| Department objectives | done | None in SS14; built for this game | Two or three for each department and one for each person, new every shift, measured from the real station and paid in cash |
| Relations between departments | done | None in SS14; built for this game | Requests, deliveries, thanks and complaints move a score that changes who helps whom |
| Head Office | done | None in SS14; built for this game | 31 notices. Rushes are judged on the real station. The crew react to them |
| Get-togethers | done | None in SS14; built for this game | 37 kinds, hosted and attended by the crew, always with things on the station |
| Table games | done | SS14's tabletop, which has no rules | Chess, draughts, hold'em for real money, liar's dice and darts, all with rules and crew who play. Chess always promotes to a queen. Backgammon has its full rules, without the doubling cube. The parchís board does nothing |
| Bible, instruments, books | partial | `Bible`, `Instruments` | SS14's healing and miss chance; no familiar. Three tunes of our own; no MIDI |
| Shuttle and round flow | partial | `EmergencyShuttle` settings | Called, recalled, docked for 3 minutes, 1 to 3 minutes of flight, automatic at 120 minutes or 70% dead. One shuttle design. Ours calls itself. Three heads can sign for an early launch. Two escape pods leave with it; stations made in the editor have none |
| Classic and Short Shift | done | own rule | Short halves only the large timers |
| Crew monitors and suit sensors | partial | `SuitSensor`, `CrewMonitoring` | Four levels, random at the start, set on your own uniform or by searching somebody; prisoners locked on. The monitor has a map. No battery in the handheld one, pulses do not scramble them |
| Traitors | partial | `Traitor` rule, `Objectives` | Head count, delay, 20 telecrystals and objective weights imported. Orders to steal, kill, protect, help, escape and die. No sabotage or station-wide orders, no codeword-only contact |
| Traitor shop | partial | `uplink_catalog` | All 159 listings. The pocket assistant is a scripted helper, not a player. The hijack beacon works on the cargo bay, as there is no trade station. Bots buy about fifteen of them |
| Evidence | partial | `Forensics` | Prints, fibres, blood on clothes and floors, scanner, pad. No DNA, camera footage or door logs |
| Security | partial | `Cuffs`, `CriminalRecords` | Cuffs, searching, records, cell timers on the doors. The armoury holds what SS14's gun safes hold: two rifles, two shotguns, two submachine guns and three carbines. No sign-out or trials |
| Accidents | partial | `events.yml` weights, delays and minimum crew | Meteors, gas leaks, solar flares, power faults, vent clogs, clerical errors, haywire machines, hallucinations. Ion storms, kudzu and anomalies too. Vermin and vent hordes too. No immovable rod |
| Explosions | partial | `ExplosionSystem` | Damage by distance, holes in the deck, broken walls. Emagged doors stay open to anyone |
| Morgue and crematorium | done | `Morgue`, `Crematorium` | The drawer light does not say whether anyone is still in there. The crew do not use either |
| Ghosts | partial | own layout | Watch anybody, talk to the dead, return as new crew, or take over a cyborg, an animal that can think, a rat, the rat king, a space dragon or the growth. First come, first served, where SS14 holds a raffle. No haunting |
| Ending | done | own text | Every role, order and result, key moments, statistics, and a line from each bot |
| Story director | partial | `dynamic_rules.yml`, `events.yml` | Budget 150 to 350, income, weights, costs, minimum crew and 3 to 9 minute picks. It can only choose threats that are built |
| Zombies | partial | `ZombieRule`, `PendingZombie`, `Zombie` | Infection, bites, armour, turning, healing, prying doors, the cure, the 70% shuttle and five endings. Late outbreaks. Bots do not brew the cure. Dead stand-ins are played by the station, not offered to ghosts |
| Revolution | partial | `RevolutionaryRule`, `Flash` | Flash conversion, mindshields, both endings. Bots do not order mindshields from cargo |
| Sleeper agents | done | `SleeperAgents` | One or two late traitors, announced, alert goes to blue |
| Opting in | done | own | Never, by chance or ask, and each hidden part can be refused |
| Creatures | partial | SS14's `Mobs/NPCs`, `Player/dragon`, `pests`, `events` | Vermin, vent hordes, salvage fauna, carp, rat king, dragon with rifts, four pets, livestock from cargo, guardians, animals that wake up. 59 kinds. Fewer species than SS14; the crew's defence against a dragon is weaker than good players' |
| Operatives | partial | `NukeopsRule`, `LoneOpsSpawn`, `NukeSystem`, `WarDeclarator` | Boat, helm, bomb with disk, code and bolts, pinpointer, war, shop, commander, corpsman and operatives, five endings, and the lone operative. Reinforcements, assault cyborgs and animals can be called in; bots do not call them. The boat has one mooring |
| Wizard | partial | `Wizard` rule, spellbook | Two starts, 10 points, the spellbook with rod form, mind swap, animal shapes, wands and staffs, and summoning; robe and voice needed. Bots choose from a short list |
| Ninja | partial | `NinjaSpawn`, `SpaceNinjaSystem` | Suit, gloves, katana, stars, cloak, spider charge and five errands. No choice of the call's threat by hand |
| Thief | partial | `Thief` rule, `StealConditionSystem` | Beacon, six sets, light fingers, pacifism, 18 kinds of loot and the pets. No structures to steal |
| Changeling | partial | `Changeling` rules and catalogue | Devour, shapes, regeneration, blade, stings, camouflage, acid, recovery, horror form, flesh clothing, voice mimicry, last resort and the rest of the catalogue. Added: extraction sting. Bots buy a handful of these |
| Paradox clone, skeleton, revenant | partial | `ParadoxCloneSpawn`, `ClosetSkeleton`, `RevenantSpawn` | The revenant has harvest, defile, overload and malfunction. Its blight is switched off in SS14 too, so it is left out |
| Bluespace locker, clerical errors, greytide virus | done | `events.yml` |  |
| Xenoborgs, derelict cyborgs | partial | `XenoborgsRule`, `MothershipCore`, `XenoborgExtractor`, `DerelictCyborgSpawn` | Ship, core, four kinds, conversion, extractors, the 70% shuttle, six endings, derelicts with ion laws and assault cyborgs. Nobody plays the core, a body goes straight in without an empty shell, no camera computer, no module upgrades |
| Space pirates | partial | None in SS14's rules; its `PirateGear` and prices | Ransom, boarding, loot counted at cargo prices, accounts drained. No ship guns or boarding pods |
| Blood cult | partial | None in SS14's rules; its dagger, robes and rune art | Converting, offerings, travel circles, great circle, exorcism, mindshields. No constructs, blood magic list, teleporting shuttle curse or cult armour |
| Heretic | partial | None in SS14's rules; its eldritch blade | Thin places, pages to choose, sacrifices who come back, three paths, husks and things to call up, ascension. No mansus |
| Blob | partial | None in SS14's rules; behaviour only | Spreads, eats doors and walls, five kinds of organ, strains, a bruiser, a heart that moves, a mind one of the dead can steer, ends the round at 14% of the floor. Behaviour is ours |
| Rogue station AI | partial | None in SS14; built from behaviour | Boxes drawn, five powers, countdown. No control of cyborgs, no turrets, no moving into a breaker box |
| Sworn pair | partial | None in SS14; built from behaviour | Two people, shared orders, one of three goals each. No recruiting, no hidden stash |
