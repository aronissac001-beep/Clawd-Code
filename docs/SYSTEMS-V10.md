# Systems rethink: knowledge, mechanisms, air and water, alchemy (v0.10 and on)

Owner decisions, taken from their own answers. Stages ship one at a time, in this order.

| Stage | Version | What |
|---|---|---|
| 1 | v0.10.0 (live) | Knowledge: a branching tree, learned by doing, from settlers, beaten enemies, and documents |
| 2 | v0.10.1 (live) | Mechanisms: early levers and gates, tap to link, visible wires, sensors |
| 3 | v0.10.2 (live) | Air, water and steam: one full simulation (pressure, several gases, pipes, tanks, valves) |
| 4 | v0.10.3 (live) | Alchemy, first age: mixtures and the ways to deliver them |
| 4b | v0.10.4 | Early building: no idle builders, beds first; Kilnfolk do not starve without coal; people keep ahead of a fire |
| 5 | v0.11 | Later technology: the modern age, and chemistry for machines |

## Standing rules
- No roguelike picks, no win state, no husks or hordes. Lights need no fuel.
- Easy to understand quickly on a phone. No clutter items.
- Nothing here may raise the rate of accidental fires.
- Old saves load. The sim stays deterministic.

## Technology ages (owner's words: steampunk first, modern later)
Early machines are mechanical and steam driven: levers, gears, axles, bellows, brass pipes, boilers.
Only long progression opens modern systems: electric power, compressors, refrigeration, automatic control.

## Air, water and steam: full simulation
- Every pipe section, tank and room holds an amount of water and of each gas: air, steam, smoke, foul air, firedamp.
- Pressure drives flow. Pipes can leak or burst; valves, pumps, vents and fans steer.
- The screen stays simple: one plain line for what is wrong and one button for the fix.
- Budget: no more than 1 ms a tick at 200 colonists on the test machine.

## Alchemy (owner: both, in two stages)
The apothecary stays as it is: it heals people with herbs. Alchemy makes mixtures.

**Any mixture, any delivery.** A mixture is what it does. A delivery is how it gets there. Every pairing works
unless it makes no sense, and the bench says why when it does not.

- A mixture is a base plus one or two ingredients. The pairing decides the effect, its strength and how long it lasts.
- Deliveries: drink or apply, throwing flask, coated arrow or bolt, siege vessel, and later a pipe or vent.
- The owner's examples must all work: explosive siege ammo, healing flasks thrown at allies, polymorph arrows.
- One item kind per delivery that carries its mixture as a property. No separate item for each pairing.

First age (mystic): ember, gems, cavern plants, salt, ash. Effects such as heal, sleep, frost, smoke, acid, glow,
haste, stoneskin, fear, polymorph.
Second age (chemistry): explosive, sealant, gas filter, water treatment, boiler cleaner, coolant.

Rules to keep it fair and clear:
- Polymorph turns a target into a small harmless creature for a short time. It ends, and the target is itself again.
- Soldiers do not throw harmful flasks where allies stand; healing flasks are aimed at allies.
- An explosive vessel breaks things but lights no fire. Only a mixture made to burn does.
- Raiders may use simple flasks only once the hold itself knows how.
- The bench always shows what a known mixture does, and lets the player pick the mixture for a squad's ammo.

### How the first age works (v0.10.3)
- **One bench.** The Alchemist's bench, opened early by a new technology, Mixtures. The Alchemy technology keeps its
  chemicals (acid, saltpetre, quicklime, dyes, charges). No second bench.
- **Pick what you want, or experiment.** The bench opens on effects (Heal, Freeze, Explode, Change shape...) and fills
  in the best ingredients the hold has. "Experiment" lets the player choose a base and one or two ingredients.
- **A base sets the manner:** water (gentle, long), spirit (quick, strong), oil (clings, soaks in, can burn), brine (hard,
  against metal and stone), ember salts (violent, wide).
- **An ingredient brings one aspect:** heal, sleep, frost, smoke, acid, glow, haste, stoneskin, fear, change, blast, fire.
- **Two ingredients combine:** the same aspect twice is stronger; many pairs make a named mixture of their own; other
  pairs give both effects, weaker; opposites spoil each other. The bench says which before anything is spent, once known.
- **Unknown mixtures** show a hint. Making one once writes it into the hold's recipe book for good. People, documents and
  beaten enemies can bring recipes, as with technologies.
- **Four delivery items,** each carrying its mixture: potion, flask, coated ammunition, siege vessel.

## How the modern age works (v0.11)
The look is brass, copper and glass: the first electric age, not today's. Everything old keeps working; nothing old is
taken away or needs replacing. A hold reaches this age by running steam for a long time, or sooner through documents,
settlers who know it, and enemies who use it.

**New technologies** (each opens one clear thing)

| Technology | Needs | Opens |
|---|---|---|
| Electricity | Steam engines, Brass | Dynamo, copper wire, accumulator |
| Electric motors | Electricity | Any machine on a shaft can take a motor instead |
| Grow lamps | Electricity, Lenses | Crops underground and in winter |
| Compressed air | Steam engines, Pump stacks | Compressor: clean air for sealed rooms, faster mining near it |
| Refrigeration | Compressed air, Alchemy | Chiller, heater, cold stores |
| Automatic control | Electricity, Linkage | Control desk |
| Chemistry | Alchemy, Mixtures | Canisters and the sprayer |
| Arc works | Electric motors, Siege engines | Arc tower |

**Current.** A dynamo on a shaft makes current. Tap two things and the wire is laid, through walls and between levels.
An accumulator stores what is spare. When there is too little, the hold's own order decides who gets it: safety, food,
then work. Too much load trips a breaker, which says so and can be set again with one tap. It never starts a fire.

**Heat and cold.** A chiller makes a room cold and gives the heat off at its other end; a heater warms a room with no
smoke. A room kept under 4 C keeps food for months. Both hold the number the player sets.

**Automatic control.** A control desk is a list of plain sentences: *When* a gauge says something (and, or, not another
one), *then* a machine does something. Ready-made ones: keep the room at, keep the tank full, clear the smoke, shut the
gates in a raid, gas the corridor.

**Chemistry.** The second age of mixtures works on machines and rooms. One new item, the canister, carries any mixture:
- Sealant stops leaks and makes a wall watertight. Filter cleans air through a vent. Purifier keeps stored water healthy.
  Cleaner makes a boiler burn less and stand more. Coolant lets a chiller work. Blasting mix breaks rock.
- The sprayer puts any mixture, old or new, into a room: healing mist in the infirmary, sleep in the prison corridor.

**Rules.** Lights still need no fuel and no current. No new way for a fire to start by accident. No upkeep chores: a
canister helps for a season and its machine works without one, only worse (a chiller is the one thing that needs it).

## Open points for the release of v0.11 (the release step works through these, then deletes this section)
1. An arc tower switched off by a lever or a rule still strikes: `drawShot` in current.js must refuse when `stoppedNow`.
2. Refrigeration can be known before Chemistry, and then no chiller can ever get coolant: Refrigeration also needs Chemistry.
3. A chiller being placed says "Pours north": it needs its own words ("Cools north", or which side gets warm). A finished chiller
   between two closed rooms can be turned by command only: offer it on the card.
4. An arc tower with current but no accumulator says what is wrong and has no button (`arcWhy` in modernui.js `whyNow`).
5. In landscape the sprayer's warning line is cut off until you scroll; in portrait the long "Needs ..." hint of the ready-made
   setups covers the map button; "The hold can mix" and "Chemistry for machines" cover the map with about 11 lines: two or three
   lines are enough, the rest belongs in the Guide.
6. "Shut the gates in a raid" can leave our own people outside: wait a short while for those on their way in, name who is still
   out, and offer one tap to open again, at once and not after two hours.
7. "Keep N" bills now count every piece at hand, in every hold: check that a hold still makes what its people wear and fight with.
8. Food at 0 to 4 C keeps five times as long as before in every hold, ice houses included: say so in What is new.
9. Play one hold on, with the bot or by commands, that learns, builds and wires these machines by itself; nobody has seen that yet.
10. Budgets were measured on a crowded machine: measure once with `chrt -r 5 node ...`, which gives a run the processor to itself.
