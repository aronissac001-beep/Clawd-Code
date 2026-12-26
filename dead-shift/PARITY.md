# Parity

What exists compared with Space Station 14. **Done** means finished for its scope, **partial** means playable with the gaps listed. Imported numbers and names are in `content/generated`; `content/generated/IMPORT_REPORT.md` lists what the importer skipped.

| System | State | Source | Different or missing |
|---|---|---|---|
| Walking and running | done | `mob` movement speed | No acceleration (see DECISIONS) |
| Airlocks, access, opening and closing | partial | `Entities/Structures/Doors` | No power, wires, bolts, prying or crushing |
| Hands, bag grid, belt, pockets, clothing | partial | `Item`, `Storage`, `Clothing` | Items cannot be rotated in the grid |
| Picking up, dropping, throwing | partial | `ThrowingSystem` | Thrown things do no damage |
| Handing items over | done | `Offer` | Shown as a card to accept or refuse |
| Lockers and crates, hiding inside | partial | `EntityStorage` | No locks beyond ID access, no welding |
| Pulling | partial | `PullingSystem` | No grab stages |
| Slipping | partial | `SlipperySystem` | Knocks down, no injury |
| Vending machines | partial | `VendingMachine` inventories | Free, no stock refill or hacking |
| Paper and pens | done | `Paper` | Plain text only, no formatting or stamps |
| Speech, whisper, radio, emotes | partial | chat ranges | Telecoms never fail; no dead chat, languages or accents |
| Sight, darkness, hearing through walls | partial | own system | Station lights always on; sound path is ours |
| Examine, radial menu, pointing | done | verbs | Only actions that exist |
| Station map | partial | original | One map, 74 rooms, about the size of a small SS14 station. Lights, stock, litter and tunnel blockages vary each shift |
| Jobs | partial | `Roles/Jobs` | Starting gear, access, slots and spawn points for the imported jobs. No duties |
| Crew bots | partial | own system | Stand-ins: walk, sit, greet, answer, take items. No memory, needs, plans or work |
| Online rooms, codes, public list | done | own system |  |
| Dropped connection, stand-in, return | done | own system |  |
| Solo play | partial | own system | Not saved on reload |
| Prediction, area filtering, delta snapshots | done | own system |  |
| Lag compensation | missing |  | Arrives with combat |
| Filter, limits, mute, report, vote-kick, host controls, logs | done | own system | Reports go to the server log only |
| PDA | partial | `PDA` | Crew, map, notes, guide. No messages, objectives or programs |
| Guidebook | partial | own text | Seven pages |
| Settings: text size, left-handed, calm motion, vibration, battery saver | done | own system |  |
| Installable app, offline solo | partial | own system | Built; not tried on a physical phone |
| Body target picker, combat toggle, health display | missing |  | Milestone 2 |
| Damage, medicine, gas, fire, power, building, weapons | missing |  | Milestone 2 |
| Chemistry, science, cargo, cooking, botany, silicon | missing |  | Milestones 3 to 5 |
| Antagonists, director, objectives, shuttle, round end, ghosts | missing |  | Milestones 4 and 6 |
