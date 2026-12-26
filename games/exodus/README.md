# Hexarch: Exodus

A mobile, touch-first 4X about the first colonists on Veyra, a living alien world. It is built from the Hexarch engine (copied, not shared) and turned into a different game: new terrain, resources, factions, tech web, affinities, fauna, satellites, story quests and victories. Every name, text and picture in it is original.

The built game is one self-contained file: `docs/exodus/index.html` (no external requests). It is made for a portrait phone (iPhone 14, 390×844) and also works on desktop browsers.

## Build and test

From the repository root:

```sh
node games/exodus/tools/build.mjs                 # writes docs/exodus/index.html
node games/exodus/tools/test-engine.mjs           # headless engine checks (~40 s)
node games/exodus/tools/test-rogue.mjs            # supply pods, artifacts, Odyssey mode
node games/exodus/tools/test-ui.mjs [shotDir] [dpr]   # Playwright, iPhone 14 at DPR 3 by default
node games/exodus/tools/test-hotseat.mjs [shotDir]    # two players on one phone
node games/exodus/tools/test-late.mjs [shotDir]       # every screen on a turn-180 empire
node games/exodus/tools/test-expedition-ui.mjs [shotDir]
node games/exodus/tools/test-phone.mjs [shotDir]       # small phone (375x667): messages, menus, orders, unexplored ground, end of game
node games/exodus/tools/balance.mjs 80 4 medium bal   # all-AI games in 4 worker processes
node games/exodus/tools/sim.mjs | vicsim.mjs | warsim.mjs   # reports on single AI games
```

The UI tests use a local `playwright` if present, otherwise the global npm install. The build concatenates `src/engine/*.js` and `src/ui/*.js` (order in `tools/build.mjs`) into `src/index.template.html`. `tools/load-engine.mjs` loads the same engine files into a Node VM for the headless tools.

Saves use `localStorage` keys `exodus.save.*` and settings `exodus.settings`, so the game never touches Hexarch's saves.

## What is in the game

**The planet.** Ten terrains (Steppe, Flats, Dunes, Frost, Crystal Ridges, Fungal Forest, Spore Marsh, Spires, Shallows, Deep), glow-rivers, 14 resources including the strategic Chitin, Ferrite and Lumenite that feed each affinity's top units, and ten natural wonders. The **Spore Veil** is a pink, animated hazard layer: it hurts units that are not adapted (10 a turn), lowers morale when it sits in your borders, spreads slowly, and can be scoured by Riggers (Biocontainment), cleared by Veil Scrubber satellites, or embraced by Communion (immune at level 2, worked Veil tiles give science later). Crash sites, Precursor ruins and Echo Vaults are excavated by Explorers, who carry expedition kits; supply pods are opened by walking in.

**Factions and landfall.** Eight sponsors, each with a leader, a bonus, a unique unit, an agenda and an affinity lean (Halcyon Accord, Kestrel Mutual, Brightwater Commune, Ironveil Pact, Choir of Sel, Forgeborn Cooperative, Tidecall Flotilla, Pathfinder Lodge). Before the game you choose an ark loadout (colonists, cargo, ship), and on turn 1 you pick one of three landing sites from orbit. Independent outposts land over the whole game; befriend them with convoys and gifts, and absorb an allied outpost for credits.

**Native fauna.** Six species, from Skitterswarms to the colossal Titanoth and the sea-going Tidewyrm, living in nests. Each faction has its own fauna anger (0–100): attacking, killing and destroying nests raise it, peace lets it fall, and the wild only hunts you when it runs high (or near its nests). Explorers can study nests for science; Communion level 4 with Fauna Ethology tames beasts into your army.

**Affinities.** Communion, Lattice and Lineage, each with 12 levels earned from techs, story choices, excavations and how you treat the planet. Levels grant perks, unlock improvements and buildings, change how other leaders see you, upgrade units into affinity-specific second and third tiers with their own art, and open that affinity's victory.

**Tech web.** 64 techs in eight sectors around Landfall, drawn as a radial web you drag and tap, with up to four Quick picks above it (the suggested tech first, then the ones that feed your affinity) so research is one tap on a phone. Each tech teaches affinity points; costs rise with every tech you know. The first two rings are cheap so the opening turns move quickly, and Riggers can build Hydro Farms from landfall. Branches open from either neighbouring sector, and "Research path" queues every step to a far tech.

**Virtues.** Four trees (Resolve, Industry, Inquiry, Kinship) of eight virtues each in four tiers, phase-gated, with depth synergies at 3, 6 and 8 in one tree and Balance synergies for breadth across all four.

**Satellites.** Four shared types (Helio Lens, Survey Eye, Sentinel Platform, Veil Scrubber) plus one per affinity at level 3. Colonies build them; you launch them over any tile within 4 and they work on everything under their footprint for a few dozen turns, then burn up. On the map each one is a small craft with solar wings circling its own orbit high over its footprint, with a beam to the ground, a fading trail, its ring and the turns it has left.

**Story quests.** 29 quests fire on milestones (first colony, first building of each kind, first study, first vault, first satellite, affinity levels 3/6/9 and more). Each asks the council a question with permanent effects and affinity experience; every answer carries the color and glyph of the affinity it leans toward, and the dialog reminds you which way your colony leans.

**War.** AI factions plan campaigns: they pick a target colony, mass an army (with siege engines) at their nearest colony, and only then declare war and march. A campaign they planned is pressed while it is going well or the walls are half down; a conqueror keeps going for the next first colony. Captured colonies keep half their health so they can be held.

**Sieges.** Ranged units and siege engines wear a colony down; at 1 health its walls are down (🔥 on its banner). A healthy melee soldier standing next to it when its faction's turn begins marches in and takes it, so a siege no longer depends on a melee unit having a move left after crossing rough ground. Tap an enemy colony to see a health bar, which of your units can strike it this turn and for how much in all, and who is at the walls. The defender is warned the moment its walls fall.

**Diplomacy.** Agendas, opinion reasons you can expand, trade deals, open borders, alliances, denouncements, war and peace, and AI offers in an inbox.

**Veil storms.** From turn 25 the Veil sometimes boils up into a storm a few tiles wide that drifts for four to six turns, drawn as a slow violet vortex with lightning. Under it the Veil spreads and units in the open lose 12 health a turn unless Veil-adapted; colonies under it sample the spores for science but lose some stored food. A Veil Scrubber satellite overhead tears a storm apart. Routes that end under a storm warn you, and so does the tile panel.

**The Eclipse Cycle.** A planet-wide event chain in the middle of the game, at turns 78, 98 and 118 of a 350-turn game. It can be turned off in New Game.
- **The Moons Align:** Veil storms come three times as often for twenty turns.
- **The Great Migration:** every nest sends out a beast.
- **The Long Eclipse:** six turns of darkness; the map goes to night and the forests glow.

Each omen asks every faction to choose, for example storm shelters or a science boost, peace with the herds or a hunt, light, listening or a strike in the dark. Most choices are temporary effects lasting 10–25 turns.

**Morale.** Tap the morale counter for the breakdown, concrete ways to raise it (the cheapest morale building you can build, luxuries to improve, Veil to scour) and a Landfall Festival: +5 morale for 10 turns for credits that scale with your colony count, then a 15-turn rest. The AI uses festivals too, and the counter glows red when morale is negative.

**Landfall goals.** Nine early objectives (in the command menu, with a done count) pay credits, science, culture, production or affinity as soon as you reach them: a second colony, four techs, three improved tiles, 120 explored tiles, a first virtue, a Field Lab, an excavation, first contact and a size-4 colony. They lapse after turn 120 and can be turned off in New Game. Directives from colony command start only once the goals are done or have lapsed, so the two never compete.

**Victories.** Rootsong (Communion: grow the Heartbloom), Convergence (Lattice: the Lattice Core), Genesis (Lineage: the Genesis Engine, with the Veil kept out of your land), Awakening (decode three Echo Vaults and build the Listening Array), Dominion (hold conquered rival colonies worth two points per rival, where a rival's first colony counts 2 and any other colony it founded 1, for about 12 turns, or be the last faction), and Legacy (highest score at the turn limit). Each project must be held for a number of turns, and a captured project is destroyed. Victories can be turned off in New Game.

**Also kept from Hexarch and rewritten:** undo of moves that revealed nothing, hotseat for up to the map's player count with a curtain between turns, a first-game tip guide, a codex (Units, Buildings, Wonders, Factions, Veyra), a Hall of Fame, colony events with chains, Visionaries, Agents, directives, the Odyssey roguelike mode with Peril levels, and procedural sound and music that change with phase, war and your affinity.

## Look

Teal, violet and bioluminescent palette, in a tilted 3D view with a violet sky haze. A slow day and night cycle lasts about a minute and is off with ambient animation or in battery mode. At night the land dims while fungal forests, spore marshes, ridges and spires glow.

All the art is procedural: painted once per size into cached sprites (`src/ui/art.js` and the tile painters in `src/ui/render.js`), with no image files.

- **Terrain:**
  - Each of the ten terrains has its own texture:
    - glowing teal tufts and blooms on the Steppe;
    - cracked rust plates, lichen and the odd hoodoo on the Flats;
    - rippled lilac dunes with standing glass shards;
    - blue ice plates, cracks and ice spikes on the Frost Shelf;
    - crystal rubble under the ridges;
    - violet moss and glowing mycelium under the mushrooms;
    - dark pools with bright rims, reeds and bubbles in the marsh;
    - canyon cracks under the spires;
    - caustic light and little reefs in the shallows;
    - violet swirls and plankton in the deep.
  - Every tile has a soft bevel, and the hexes meet without gaps in the 3D view.
  - Coasts have a lit shelf of shallow water, wet lilac sand and a line of surf; rivers have dark banks and a bright current.
- **The Veil:**
  - It stains the ground and drifts in two layers of mist at different heights, moving in opposite directions, with spores rising through both.
- **Natural wonders:**
  - Each of the ten is its own set piece on its tile: the Hollow Titan's ribcage, the glowing Lumina Falls, the singing Choir Spires, the molten Abyssal Rift, the Mother Grove's giant cap, the Glass Eye, the Frozen Leviathan in its ice, the steaming Ember Vents, the Drowned Spire and the Kelp Cathedral.
- **Units:**
  - When zoomed in, every unit is a painted figure standing on a round base in its owner's colors. The base has a white rim while the unit can still move and an affinity-colored rim on affinity units. Ships ride a wake ring in the owner's colors, and fauna carry a dashed magenta ring.
  - Each line has its own figure, with a distinct design for every affinity tier:
    - Communion grows chitin, thorns, quills, canopies, ridden beasts and living ships;
    - Lattice builds gold frames, sensor eyes, rail guns, hover craft and shielded hulls;
    - Lineage trains crimson armor with crests, plumes, shields, bikes and battleships.
  - The fauna are distinct creatures: the Skitter swarm, the burrowing Delver, the Spinemaw, the six-legged Ravager, the plated Titanoth and the Tidewyrm's coils.
  - Explorers, Riggers, convoys, agents and satellites on the pad are drawn too. Each of the five visionaries has a silhouette of its own: the Pioneer Scholar with a seeker drone, the Master Fabricator in a work frame with a crane arm and welder, the Trade Magnate under a wide hat beside a hovering cargo crate, the Muse under arcs of light-paint, and the Field Marshal under a tall standard.
  - A unit garrisoned in a colony stands as a smaller figure at the colony's edge, so the colony stays visible; it turns into a token only when zoomed out.
  - Zoomed out, units fall back to the heraldic shield tokens. The *Drawn units* setting keeps the tokens at every zoom.
- **Colonies:**
  - A colony grows from a landing pad with a few habitats into a cluster, then towers, then an arcology. It is built in its faction's leading philosophy:
    - glass domes with no affinity;
    - living onion pods, stalk towers and finally a tree city for Communion;
    - faceted gold blocks, light-seamed spires and a ziggurat under a floating ring for Lattice;
    - red-roofed terraces, keeps with flags and a stepped citadel for Lineage.
  - The capital keeps the landed ark. Science, industry, harbor and garden buildings show on the pad, and walls rise as an energy fence whose pylons grow with each upgrade.
  - At night the windows light up: a lit version of the colony sprite, with warm lamps on every habitat, tower and arcology, fades in over the day version. Colony thumbnails in panels always show the colony at dusk, with stars and its affinity's light pooled under it.
- **Sites:**
  - Crash sites (a lander on its side in a scorched furrow), Precursor ruins (two leaning monoliths under a broken arch, glyph seams lit), Echo Vaults (an obsidian lens in a ring of fins), fauna nests (a ribbed living mound with glowing eggs, gold ones for a hoard) and supply pods (half buried, chute trailing) are painted sprites like the units, each with a light that pulses over it from one cached glow sprite.
  - Wonders and victory projects stand around the colony as their own buildings: each has a shape and palette on a gold plinth.
- **Improvements:**
  - Drawn structures: hydro farms with a greenhouse, drill-rig derricks, quarries, harvest camps, herd pens, bloom gardens, spore mills, kelp nets with floats, bio-wells, nexus pylons, terraces and forts.
  - Roads are packed paths with glowing waystones; maglev is a dark bed with a running light.
- **Panels:**
  - The same sprites appear in the city screen's production cards and its Built list, the unit, colony and tile panels, and the codex: units, buildings, wonders, satellites, visionaries, sites, nests, supply pods, natural wonders, improvements and terrain. The colony screen's title and the Empire screen's colony list show each colony's thumbnail.

## Design system

- **Tokens** (`src/ui/style.css`, the design-system layer at the end):
  - Surfaces `--s0`…`--s3`, lines `--line`/`--line2`, and text `--text`/`--mut`/`--dim`. Every text color is checked at WCAG AA or better on the surfaces it sits on.
  - Accent `--acc` (teal) and `--acc2` (violet).
  - Yield colors `--y-food`, `--y-prod`, `--y-gold`, `--y-sci`, `--y-cul`, `--y-hap`.
  - Affinity colors `--aff-communion` (green), `--aff-lattice` (gold), `--aff-lineage` (rose), plus `--veil`.
- **Scales:**
  - Type runs 11, 13, 15, 17, 20, 26 and 34 px, with tabular numbers on stats, counters and costs.
  - Spacing runs 4, 8, 12, 16 and 24 px; radii are 10, 14 and 20 px.
  - Elevation `--e1`/`--e2`, and a teal glow `--e-glow` for selection.
- **Components:**
  - Buttons: primary (teal gradient with glow), secondary (surface gradient), danger; all press with a scale and inner light.
  - Chips are pills.
  - Cards share one gradient surface.
  - Dialogs get a painted header.
- **Icons** (`src/ui/icons.js`):
  - One family of 24×24 line icons drawn as inline SVG: the six yields, the three affinities, the HUD and map buttons, Veil, storm, colony, citizens, satellite, shield, sword, fire and laurel.
  - Yield and affinity emoji in any text are swapped for these icons as the UI renders. On the map the same paths are drawn as cached canvas sprites with a dark halo: every resource has its own icon, as do the improvements, convoys, pins, the walls-down fire and each colony banner's current build (a unit icon for units, a building icon otherwise). Credits (💠) and Lattice (⬢) no longer share a glyph.
  - Log entries and toasts drop any emoji that has no drawn icon (`plainMsg` in `icons.js`), since those render in a different font on every phone. Every emoji used in the game's data has a drawn icon (`EMOJI_ICON`), and `test-phone.mjs` fails if one is missing.
- **Scene art:**
  - `sceneArt()` paints an alien horizon from a seed: aurora in a chosen tint, twin moons, crystal ridges, glowing fungal forest, and optionally the ark coming down or a storm.
  - It is used for the main-menu hero, the chosen sponsor's landing preview, the headers of story, event and landfall dialogs, and the end screen.
- **Motion:**
  - Screens slide in and are solid from the first frame, dialogs scale in, the selection panel slides up, and the credits counter pulses when it changes.
  - Everything is cut short under `prefers-reduced-motion`, or when *Animation* is off in Settings.

## Playing on a phone

- One command menu button opens a tray with every screen and map tool; its dot shows when something inside wants attention, and the most urgent items also show as small alerts beside it.
- The orders menu gives every idle unit the same order at once: fortify, sleep or skip. Civilians are left alone unless you include them, sleeping and fortified units wake when an enemy comes near, and Wake all undoes it.
- Messages have their own place at the top of the map and never cover the "rivals are moving" note; while a menu is open they wait behind it. They also show on top of full screens. Tapping one that names a place goes there.
- Ground nobody has explored is drawn as a dim orbital scan with a faint hex lattice. The pattern is the same on every planet and says nothing about the terrain. Ground seen before but not in view now stays grayed-out terrain.
- The opening view is zoomed to fit the land around the ark.
- When the last human player is out, or a finished game is loaded, the result screen opens.
- Stories and events never open on top of another screen; they wait for the map. Tips never cover a dialog.
- A route that would end a turn inside the Spore Veil says so before you confirm the move, and each turn the log tells you which units the Veil burned.
- The Affinity screen says where experience comes from and shows the next perk for each affinity.
- An Explorer with nothing left to explore goes to sleep instead of asking for orders every turn, and a new convoy sets out for its best route on its own (open a route yourself to choose).
- Computer players route around Veil storms and step out of them.
- A tip suggests spending credits when they pile up.
- The research counter wraps a long tech name onto two lines, and on a phone the credit change sits under the treasury, so the name is not cut to a few letters.
- Toasts are one line of text with their icons inline. Tapping a deal or tribute toast opens Diplomacy; tapping "needs something to build" opens that colony.
- A unit with nothing left it can reach to explore no longer offers Explore (an Explorer says why), so it is not put to sleep with a toast every turn.
- A Fabricator or Muse outside your colonies offers "Go to (nearest colony)".
- The Colony Pod's site value says how good it is (poor, fair, good or excellent), and the colony screen shows what it is producing as art, with "1 turn" in the singular.

## Rendering performance

- Steady frames on a turn-150 medium map take about 1 to 3 ms in headless Chromium.
- After a zoom change the old terrain sprites keep drawing, scaled, while the new set is painted a few terrains per frame and swapped in when complete (`buildSprites`/`spriteStep` in `render.js`).
- Each frame also has a 9 ms budget for painting new art sprites (`ART_DEADLINE` in `art.js`). Past it, the nearest size of the same piece already painted stands in, scaled, and the renderer asks for another frame. Every sprite remembers the size it was painted at (`.q`) and is drawn with `artBlit`.
- Sprites that are no longer needed are emptied a few per frame (`drop`/`sweep` in `render.js`) instead of being left for the garbage collector, so old zoom levels do not pile up in memory.
- Unexplored tiles in a row are drawn as one outline, filled from a pattern made once.
- The first frame after a zoom change went from a median of about 85–140 ms to about 25 ms.

## Rules worth knowing

- A colony queues up to six items. An item whose groundwork is only planned waits behind it, and removing the groundwork removes what depended on it.
- Credits cannot buy a unit when there is no free tile for it.
- Per-turn credits can only be promised once: what is already promised counts against later deals. Offers lapse when war breaks out or a faction is destroyed.
- A faction with no colony and no Colony Pod is out of the game.
- News about factions you have not met does not name them.

1.1.1: peace can be paid for again (1.1.0 refused credits in a peace deal), a Trade Magnate earns more beside a foreign colony,
credit directives count from the day they are accepted, a Datacache offer opens even when its research has finished, and a call to
arms that is no longer possible says so.

## Balance

`tools/balance.mjs` plays full all-AI games on medium maps (five factions), mixing the four map types; every tenth game is a conquest setup with only Dominion and Legacy on. The last run, 200 games on the 1.1.1 rules, gave:

- **Win rate when present** (20% would be even): Forgeborn 32%, Ironveil 28%, Kestrel 26%, Brightwater 24%, Choir 15%, Pathfinder 12%, Tidecall 12%, Halcyon 10%. Each faction played 122 to 130 games, so a figure can be off by about 7 points by chance. The gap between the top and the bottom is larger than that, so it is real: Halcyon, Pathfinder and Tidecall are the harder picks. The two 100-game runs before this one put Brightwater at 15% and 7%, and Forgeborn at 27% and 35%, which shows how little 100 games can tell.
- **Victory types:** Rootsong 23%, Dominion 22%, Genesis 20%, Convergence 18%, Awakening 16%, Legacy 3%. Winners split across affinities as Lineage 78, Communion 66, Lattice 56.
- **Game length:** the median game ends on turn 206 (range 111 to 351).

The report also lists, per game, the most conquest points any one faction held at once.

## Layout

- `src/engine/` – rules, AI and map generation. New files for Exodus: `affinity.js`, `virtues.js`, `planet.js` (Veil, landfall, loadouts, excavation), `orbital.js`, `story.js`.
- `src/ui/` – rendering, screens and input. `art.js` paints the unit figures, fauna, natural wonders, colonies, structures and improvements; `webui.js` holds the tech web, virtues, affinity, story and landfall screens.
- `tools/` – build, headless loader, tests, balance and simulation reports.
