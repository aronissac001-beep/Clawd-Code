# Systems rethink: knowledge, mechanisms, air and water, alchemy (v0.10 and on)

Owner decisions, taken from their own answers. Stages ship one at a time, in this order.

| Stage | Version | What |
|---|---|---|
| 1 | v0.10.0 (live) | Knowledge: a branching tree, learned by doing, from settlers, beaten enemies, and documents |
| 2 | v0.10.1 (live) | Mechanisms: early levers and gates, tap to link, visible wires, sensors |
| 3 | v0.10.2 (live) | Air, water and steam: one full simulation (pressure, several gases, pipes, tanks, valves) |
| 4 | v0.10.3 (live) | Alchemy, first age: mixtures and the ways to deliver them |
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
