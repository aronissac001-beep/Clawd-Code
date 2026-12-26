# Hexarch

A turn-based 4X strategy game for iPhone Safari, shipped as one self-contained HTML file.

- Play file: `docs/hexarch/index.html` (generated, do not edit by hand)
- Source: `hexarch/src` (engine has no DOM access, so it also runs headless in Node)

## Commands

```
node hexarch/tools/build.mjs          # inline src into docs/hexarch/index.html
node hexarch/tools/test-engine.mjs    # map generation, AI turns, save round trips
node hexarch/tools/test-ui.mjs [dir]  # drives the page at iPhone 14 size; optional screenshot dir
node hexarch/tools/test-hotseat.mjs [dir]  # two players sharing the phone
node hexarch/tools/vicsim.mjs 4 medium continents  # full all-AI games: who wins, how and when
hexarch/tools/deploy-pages.sh "msg"  # publish the built game to GitHub Pages (gh-pages branch)
node hexarch/tools/test-late.mjs  # late-game smoke test: every screen on a turn-180 huge-map empire
node hexarch/tools/test-rogue.mjs  # ruins, relics, Expedition drafts and curses (headless)
node hexarch/tools/test-expedition-ui.mjs [dir]  # an Expedition run in the browser
node hexarch/tools/sim.mjs [games] [turns] [size] [script]  # all-AI games with periodic stats
node hexarch/tools/warsim.mjs [games] [turns] [size] [script]  # wars, captures, eliminations, camps per game
```

## Build plan

1. World, exploration, settling, menus, saves (done)
2. Yields, growth, happiness, 22 buildings, 8 improvements plus roads and railroads, trade routes, 48-tech tree with Insights, culture borders (done)
3. Policies (6 trees, 30 policies, finishers), manual tile pinning and tile buying, new terrain art, fog, units, cities, yields lens, world map, event log (done)
4. Religion: faith, 10 pantheons, founding with 6 founder and 8 follower beliefs, 6 enhancers, spread by pressure, Missionaries, Inquisitors, faith purchases, religion lens (done)
5. Combat: 15 land and 5 naval units plus 6 unique units, embarkation, zones of control, siege, city defense and capture, promotions, upgrades, pillage, Forts, war and peace, barbarians (done)
6. Diplomacy: attitudes with visible reasons, trade builder (gold, gold per turn, luxuries, strategic resources, open borders, alliances, war on a third party), closed borders, shared allied vision, denounce, tribute, AI offers inbox, AI luxury swaps, alliances and sea invasions (done)
7. Wonders and victory: 22 world wonders, 5 great projects, six victory types with live progress, score, history graphs, end screen, warnings, drawn unit icons (done)
8. Synthesized sound effects and generative music, move undo, pass-and-play hotseat for up to 4 players, first-game tips (done)
9. Balance: 100-game parallel harness (tools/balance.mjs) with a watchdog and fifteen tuning rounds (done). Latest 100 medium games with free cities, the Modern era, Golden Ages and spies, all map types: win rate when present 12–32% per civ (target ≤35%), victories 57% science / 37% culture / 6% diplomatic, median end turn 260, turn-100 leader/median score 1.24.

## Content added after the plan
- 10 natural wonders with discovery rewards and +1 happiness inside your borders
- 20 random events, each with two choices (can be turned off for a new game)
- Two more civilizations, Frostmark Holds and the Coralline Thalassocracy, and a Huge map for eight civs
- Great People: scientists, engineers, merchants, artists and generals
- Free cities: twelve city-states of six types to befriend with gold or conquer
- Leader quotes that change with mood; bit-packed saves
- Advisor picks for builds and research, a Codex encyclopedia, a Hall of Fame of finished games, Golden Ages, Quick start, spies, upgrade-ready badges
- A sixth era: six Modern techs before Grand Theory (54 techs in all), with Infantry, Landships, Field Guns, Destroyers, five buildings and two wonders
- Drawn unit icons, era-styled cities with walls and landmarks, and improvement art
- 3D terrain view (Settings): tilted camera, per-terrain height with shaded cliff faces, upright trees and peaks, distance haze, units standing on the ground
- Roguelike layer:
  - Ancient ruins on every map (can be turned off): the first land unit to step on one gets treasure, science, culture, faith, a map, recruits, a Builder, a citizen, experience, a relic, or a barbarian trap. AI scouts detour for them.
  - 21 relics, each unique in the world and feeding the same effect keys as policies; four are double-edged (Blood Crown, Hungry Coin, Mad Prophet's Skull, Iron Oath). The Dowsing Rod shows every ruin and doubles ruin rewards.
  - Expedition mode (main menu): choose one of three boons at the start and at every new era (relics or one-off windfalls), one ironman save slot with no undo, and Heat 0-6. Each Heat level adds a curse (raging barbarians, harder rivals, lean start, −2 happiness, an extra rival, armed rivals) and +25% run score; winning unlocks the next level. Runs are recorded in the Hall of Fame.
- Balance re-check with ruins and relics on (100 medium games): win rate when present 10–33% per civ, victories 50% science / 46% culture / 4% diplomatic, median end turn 255.
- Quests: at each new era (and once early on) human players may take one of two optional objectives with a deadline (loot ruins, found cities, grow a city, research, build a wonder, clear a camp, adopt policies, hold gold, construct buildings) for a relic or gold. The 📜 button tracks progress. Can be turned off for a new game.
- Barbarian hoards: about 30% of camps (marked 💎) have an extra guard and give a relic when destroyed.
- Short Expeditions: 150 turns, with all costs scaled to match.
- Living map (Settings): water glints and drifting cloud shadows, redrawn at about 9 fps while idle; off in battery mode.
- Balance re-check with quests and hoards (100 medium games): win rate when present 9–27% per civ, victories 59% science / 36% culture / 5% diplomatic.
- World omens: ten world-wide rules (Age of Reason, Gold Rush, Age of Zeal, Age of Muses, Age of Iron, Age of Plenty, Restless Forges, Long Peace, Lost Kingdoms with twice the ruins, Age of Wonders Past with a free relic for everyone). Every Expedition rolls one from its seed; a toggle adds one to other games.
- Event chains: Strange Lights → The Sky Stone, A Ship of the Sick → Grateful Sailors or Harbor Fever, The Hermit's Riddle → treasure or an empty pit (27 events in all).
- 3D cliff faces are pre-rendered per terrain and height; the idle living-map loop runs at about 6–7 fps.
- Fixed: the Expedition screen offered a Tiny map that does not exist (now Small, Medium, Large); city banners showed a doubled ❗! when idle.
- Balance re-check with event chains (100 medium games): win rate when present 11–30% per civ, victories 62% science / 30% culture / 8% diplomatic.

## Art and design system
Everything is painted procedurally on canvas or as inline SVG; there are no image files.

- **Terrain** (`render.js` `drawTerrainSprite`, `GROUND`): each terrain has its own three-tone palette lit from the upper left and its own texture (grass tufts and flowers, combed dry grass on plains, dune crests and wind ripples, snow and lichen on tundra, pools and cattails in marsh, a caustic net on shallows, depth on ocean) plus a separate fresh-water lake tile. Coasts get a sand band and surf line, rivers a dark bank, roads a packed-earth track, railroads sleepers under two rails. In 3D, cliff faces carry strata, cracks and a lip of the tile's own ground. Ground sprites are painted flat and squashed when drawn, so tiles meet the hex grid exactly.
- **Units** (`figures.js`): every unit type is a drawn figure, vehicle or ship (`UNIT_FIG`): a parametric person (body, headgear, weapon, shield, civ-coloured tabard, sash, cape or collar), riders on horses with caparisons, crewed siege guns, a landship, eight hulls from galley to destroyer, a settler wagon and a caravan camel. Land units stand on a disc in their civ colour; a white ring means the unit can still move. Below about 0.56 zoom they fall back to compact shield tokens with drawn icons. Health bars sit under the base, promotions are gold chevrons above the head. The same figures are the portraits in unit panels, the city build list and the Codex.
- **Cities** (`art.js` `paintCity`): size adds houses; the owner's era sets the style (thatched huts, whitewashed towns with tile roofs, timber-framed streets, spired Renaissance cities, brick and smokestacks, a glass skyline). Walls, castles and bastions wrap around the houses with a back and a front half, and capitals, temples, observatories, factories, harbors and broadcast masts show as landmarks. All 29 wonders and projects have their own small landmark on a gold plinth (`paintWonder`), shown around the city and in the Victory, Codex and build lists.
- **Improvements and props** (`art.js`): farms are a patchwork of fields with hedgerows and plantations rows of bushes, both baked into the tile sprite; mines, quarries, lumber mills, pastures with sheep, hunting camps, fishing boats and forts are small vignettes; barbarian camps are a palisade, hide tent and skull banner; resources are painted medallions ringed by kind (green bonus, orange strategic, violet luxury).
- **Caching**: terrain, grey and dimmed tiles, improvements, figures, cities, wonders and icons are painted once and reused. Art keeps a stale copy across zoom changes and repaints a few items per frame (6 ms budget), so pinching never stalls on repainting everything. Measured in headless Chromium at 390x844 @2x, steady frame times are equal to or slightly below the previous renderer in 3D, flat and battery modes.
- **UI** (`style.css`, `icons.js`): colour tokens (surfaces, ink, gold accent, blue focus), a type scale (11-40 px) with tabular numbers, 44 px minimum tap targets, visible focus rings, and `prefers-reduced-motion` support (CSS animations off; map animations start off on such devices). `icons.js` holds a drawn SVG icon set (gold, science, food, production, culture, faith, citizens, moods, golden age, map, lens, policies, diplomacy, victory, quest, swords, rocket, medal, heart, menu, back, close); a MutationObserver swaps those emoji for the icons in every screen, keeping the emoji as visually hidden text for screen readers.
- **Glyphs** (`glyphs.js`): about a hundred more drawn icons in the same ink-outlined family, defined once as layered paths that paint both as SVG (DOM) and through Path2D (canvas): every building, all 21 relics, the 10 natural wonders, the policy trees, religion marks, pantheons and beliefs (each shows the icon of what it does), plus markers such as Insight, railroad, trade route, quests, boons, omens and curses. Their emoji register with `iconize`, and the map renderer's `glyph()` paints the drawn icon for any emoji that has one, so city banners, natural wonder medallions and religion marks use them too. Each building, relic and natural wonder has a unique emoji key so no two share an icon. Units in lists and tech chips show their drawn figure.
- **3D hills, forests and mountains** (`render.js` `drawPropSprite`): hills are rolling mounds with a crest toward the light, a shaded lee side, contour lines, a sunlit ridge, grass tufts and stones; mountains are faceted peaks with a jagged ridge, a lit west and shaded east face, strata and cracks, a two-tone snow cap with a ragged edge and scree at the foot; conifers have curved tiers with a lit flank and broadleaf trees three-puff crowns, all with a thin ink outline. They are pre-rendered per terrain and variant like before, so they cost nothing per frame.
- **Modern skylines** (`art.js`): fewer, taller blocks that rise toward the back of the city with low podiums in front, calm facades (a few floor bands and one sky reflection instead of a dotted window grid), lighter roof caps and a crowned main tower with its antenna.

## Polish round (UI quick wins)
Found by playing 60 turns with scripted taps at 390x844 and 375x667 and by walking every screen of a turn-180 huge-map save:
- City screen: the eight yield cards are a compact four-column strip, so what the city is producing shows on the first screen.
- Settlers whose tile cannot hold a city get a "Go to best site (n turns)" button that sends them to the advisor's pick (`HX.suggestSite`).
- A tappable reminder when a policy becomes affordable or a pantheon can be founded (the dots on the map buttons were easy to miss).
- Last turn's toasts are cleared when the turn ends, and toasts are a little more compact.
- "Tap an enemy to see the odds" only shows when an enemy or camp is within three tiles.
- Upgrade hints say how much gold you have ("Costs 65 gold; you have 48").
- Completed policy trees fold up and move to the end of the list.
- Pantheons no longer all read "taken" while you cannot afford one, and taken ones no longer say "taken · taken".
- Empire screen: zero upkeep is neutral instead of a red "+0"; net happiness is signed; negative numbers use a real minus sign everywhere.
- The World map dialog no longer runs off the right edge of the screen.
- 375 px: the end-turn button never wraps to two lines, the HUD and yield strip tighten, long religion names wrap inside their card.
- Units in the city build card and in tech unlock chips show their drawn figure instead of an emoji; building upkeep no longer wraps a lone "." onto its own line.
- Contrast: every text element on the menu, HUD, city, research, policies, religion, empire, diplomacy, victory, codex, settings, pause, log and help screens now meets WCAG AA (4.5:1, 3:1 for large text); item costs and locked wonder requirements were below it.

## Phone round (0.10)
- **Unexplored land** is drawn as an unlit chart (`render.js`, `CHART`): a faint hex grid over a soft blue texture, with a glow where the known world ends. It shows nothing about the terrain. The texture is painted once; the glow is a small blurred layer. Battery quality draws the flat colour and the grid only. The first view frames everything the start can see in the open part of the map.
- **Orders for all units**: the arrow beside Next unit fortifies, skips or wakes every waiting unit (`HX.groupOrder`). Civilians are left alone unless included. The message and the dialog both offer undo for the rest of the turn (`HX.undoGroupOrder`).
- **Alarms**: a human's fortified, sleeping or healing unit asks for orders when an enemy fighter comes within three tiles or it is attacked (`raiseAlarms`). It keeps its order and fortify bonus until told otherwise and calls once per scare.
- **Map tools** sit behind one round button that opens a labelled panel. A tool with a dot, a quest under way or a lens that is on also stands on the map by itself.
- **Top bar**: gold and research use two short lines, so technology names fit at 375 px. Disband is in the unit's information dialog (the "i" button) and asks first.
- Industrial and modern cities have ramparts, barriers and bunkers instead of medieval walls. Improvements in the technology list show their own drawing. Quest rewards show the relic's icon at a readable size.
- A message raised inside a full screen or dialog shows above it; the turn's news waits until it closes, so it never covers a button. Long dialogs scroll. A screen that redraws after a tap keeps its scroll position; a newly opened one starts at the top. An event that arrives while a dialog is open appears once it closes.
- Rules fixed: a stolen technology no longer cancels the research in progress; a building can no longer be started before the one it needs; offers from or about a fallen civilization, or from before a war, are withdrawn; tribute is not demanded from an empty treasury; quest goals count from the day they are offered; science from events, natural wonders and free cities is kept when no research is chosen; a Great Merchant earns the foreign bonus beside a foreign city, where it can stand; victory warnings do not name civilizations you have not met; the happiness table adds up.

0.10.1 carries over rule fixes first found in Hexarch: Exodus (tests: "fixes carried between the two hex games" in `test-engine.mjs`):
income can no longer be promised to several sides, events never put you in debt, a won-back first city becomes the only capital,
a full queue says so, a unit cannot be bought without a free tile, a civilization falls with its last Settler, news does not name
strangers, and an Inspiration offer opens even when the research it was drawn for has finished.

## Arcade
The site root (docs/index.html) is a launcher for four games: Hexarch, Starwake (games/starwake), Kessa Colony (games/kessa) and Hexarch: Exodus (games/exodus). Each game has its own README, build and tests; `hexarch/tools/deploy-pages.sh` publishes the hub and every built game.
