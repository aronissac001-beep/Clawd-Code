# Zonefall 4

A first-person, open-world survival base-builder for the browser that you can install on an iPhone Home Screen. Wash up on a beach with a rock and a torch, gather, build a real base out of foundations and walls, raid monuments for loot, and hold your own on an island full of other survivors.

Zonefall 4 is a full first-person remake with a bright, cel-shaded comic-book look. Everything has hard-banded toon lighting and black ink outlines, with hand-drawn hatching in the textures.

**Play:** https://aronissac001-beep.github.io/Clawd-Code/zonefall/ — open it in Safari, then Share → Add to Home Screen, and play in landscape.

## What's in it
- **First person:**
  - Shooting is real 3D ballistics: bullets drop and travel, headshots crit, and cover blocks shots.
  - Recoil and bloom, aim-down-sights with scopes, sprinting, jumping and crouching. Crouching also keeps you hidden.
  - You chop, mine and build by looking at things.
- **Comic style:**
  - Ink outlines and toon lighting.
  - Floating damage numbers, with crits that shout.
  - Loot beams in rarity colours over dropped weapons and rare loot.
  - Eye-level rain and snow, and readable blue nights.
- **One open island** (about 1.9 km across), generated from a seed: beaches, grassland, forests, a snowy north, an arid south, mountains, lakes and a ring road.
  - **Rivers:** five of them run from springs in the hills down to the sea, each in its own valley. The valleys get deeper where the land is higher. Roads and the railway cross them on bridges, straight across; over a deep valley the bridge spans the valley instead of sitting on a tall embankment.
  - **Dry ravines:** cut into the hill country.
  - **Power lines:** strung across the island on steel pylons, from the Reactor Sector out to the coast and between the big sites.
- **Ziplines:**
  - Stand at any pylon and tap **Zipline**. The button shows which way the line goes (downhill, uphill or level) and how long it is. You face the pylon you want to ride to.
  - You climb up the pylon, hook a pulley onto the cable and slide to the next pylon and on down the line. You pick up speed downhill.
  - While you ride, the button changes to **Let go** and shows how far you'd fall. Jump or press E also lets go. If you let go over deep water, you drop in and swim (water breaks the fall).
  - At the end of the line you slow down and slide down the last pylon, so there's no fall damage.
  - Up there, nothing on the ground can reach you.
- **Play with friends (co-op):**
  - Up to 4 players, phone-to-phone, with no game server. One player taps **Play with friends → Host a game** and reads out the 5-letter room code. Friends tap **Join** and type it.
  - Everyone plays on the host's island, starts next to them and shares the day/night clock. You see each other as your own custom characters with name tags, plus what you're holding and your vehicles.
  - Shots and melee are replicated. The host can switch PvP (friendly fire) on or off; it's off by default.
  - Deaths show in the kill feed, and there's chat with quick phrases.
  - **One shared world.** The host's phone runs the island and everyone sees the same thing:
    - The same enemies, wildlife and bots. Guests can fight them, and shots and explosions land on the host's copy.
    - The same loot. Crates, barrels, drops, corpses and storage boxes are shared, so if one player empties a crate it's empty for everyone.
    - The same bases. Walls, foundations, upgrades, doors (open or shut), deployables and damage are shared, so you can build one base together.
    - The same gathering. Felled trees, mined rocks and picked plants are gone for everyone.
    - The same train timetable and the same airdrops (a guest's supply signal calls the plane for everyone).
    - The same vehicles. Every buggy, minicopter, rowboat and motorboat is in the same place for everyone. When a friend drives one, you see that exact vehicle move, and it stays where they park it. Damage, fuel, wrecks and respawns are shared too.
    - One driver per vehicle: you can't get into one a friend is using. If two of you jump in at the same moment, the first one keeps it.
  - Visiting a friend never touches your own solo run: it's saved before you join, and leaving takes you straight back to it. The host's island remembers your character, though: leave and rejoin later and you get back the kit, blueprints, health and spot you had there. If you died before you left, your kit is in the bag where you fell.
  - When the host ends the game, guests go back to their own island.
  - Opening the menu doesn't pause a co-op game.
  - One player at a time in a crate, bag or storage box, so nothing is taken twice.
  - **If joining fails:**
    - Both phones need internet and the same version. If one is out of date, the join screen says so; close Zonefall completely and reopen it.
    - Keep the host's game open on screen while friends join. If the host switches apps, the room reconnects by itself when they come back (the co-op screen shows "Room open").
    - Phones on different networks (for example mobile data and someone else's Wi-Fi) connect through a free relay server.
- **Profile and character creator:** pick a name, skin, hair style and colour, beard, shirt, trousers or shorts, a hat and an accent colour, with a live 3D preview. It dresses your first-person arms and how friends see you.
- **Vehicles:**
  - **Dune buggies** sit on the roadsides. Use the stick or WASD to drive, and pull back to brake and reverse. They're fast on roads, slower off-road, and run people over. They drive over bridges, decks and monument floors.
  - **Motorcycles with sidecars** are parked on the roadsides too. They ride like the buggy (fast on roads, slower off-road), lean into the turns, and carry a pillion passenger and one in the sidecar.
  - **Minicopters** wait at the airfield, by Haven Market and out in the fields. They're small Rust-style choppers: an open cockpit tub with a slanted windscreen and a low dashboard you see over, the engine behind the seat, a long two-blade rotor, a tail boom with fin and tail rotor, skids, and a passenger seat on each side.
    - The engine spools up when you climb in. The nose swings round to where you look. The stick asks for a speed, forward or sideways, and she leans into it (full speed, about 80 km/h, in a couple of seconds); ▲/Space climbs and ▼/C descends.
    - Let go and she coasts to a steady hover, holding her height. It settles gently onto the ground, roofs, ship decks and helipads (including the oil rig's), and kicks up dust or spray when it's low. Decks and roofs are solid to it: you can't fly into one edge-on or climb up through it.
    - If the fuel runs out in the air, the rotor autorotates and you come down fast but in one piece.
  - Vehicles are a find rather than a car park: a handful of each, spread out across the island.
  - All of these burn low-grade fuel, which is topped up from your pockets when you climb in.
  - They take damage from crashes, falls and explosions, and wrecked ones respawn later.
  - **Horses** stand saddled at hitching rails by Haven Market, Saltmarsh Village and Hollow Creek, and a few graze out in the grassland. They need no fuel.
    - The stick or WASD walks and trots. Push the stick all the way forward (or hold Shift) to gallop. Galloping uses up the horse's stamina (shown on the HUD), and it gets it back when you trot, walk or stop. Pull back to stop and back up.
    - Horses slow down on steep slopes, wade through shallow water but won't swim, and step over stumps and other low clutter.
    - A horse carries you and one passenger behind the saddle. It gets hurt by crashes, falls and explosions; a killed horse collapses (it doesn't explode), throws you off, and a new one turns up at its spot later.
  - Flying the minicopter keeps you out of reach of ground enemies and animals.
  - Jumping out high up or at speed hurts, and an abandoned heli falls out of the sky.
  - **Passengers:** every vehicle carries a driver and two passengers (a horse carries one). In co-op, walk up to a friend's vehicle and tap **Ride as passenger**. The buggy has a front seat and a jump seat on the engine deck, the motorcycle has a pillion seat and the sidecar, the minicopter has a bench on each side, and the boats have bow and stern seats.
    - Passengers can look around, aim and shoot. Jump or E gets you out (out of a boat in deep water, you go over the side and swim).
    - If the driver gets out, you can take over: **Take the wheel**, **Take the reins** or **Take the handlebars**.
- **Swimming:** wade out past your depth and you swim, head and shoulders above the water. Swim where you look (sprint for a faster crawl). Jump rises and crouch dives.
  - Under water the view turns blue, the sea goes murky a few metres out, you see the surface rippling overhead, and sound goes muffled. An air bar shows how long you can hold your breath; when it runs out you start to drown.
  - You can't use weapons while you swim, and nothing on land can follow you out. Falling into deep water (off a cliff, a bridge or a zipline) doesn't hurt.
- **The map** (M, or the map button):
  - A clean, muted island with a lettered grid (A–J, 1–10), roads, the railway and power lines.
  - Places use different shapes and colours by type, so they're easy to tell apart: the Nuclear Bunker, safe zones, radiation sites, military sites, outlaw forts, caves and ordinary loot spots. The legend shows each one. The bunker's icon says whether its silo is ready; a missile in flight shows with its course and target, and fallout zones show in green.
  - Zoom in (to 2× or 4×) with the + and − buttons or by tapping, and drag to pan; ◎ centres on you. Smaller sites only get their names once you zoom in, so the big picture stays readable.
  - Chips switch layers on and off: names, parked vehicles, the train and cargo ship, and events (airdrops, locked crates, the oil rig's crate while it's being hacked, transport helicopters, the armoured patrol and its wreck, the attack helicopter). Your choice is remembered.
  - It also shows friends in co-op, your base and your sleeping bags.
- **The cargo ship:**
  - From day 2 a freighter appears offshore on most days and sails round the island, calling at each harbor in turn. At each stop it ties up for about five minutes with a fresh crew and fresh crates, then sails on, and after the last stop it heads back out to sea.
  - Climb the gangway from the quay, or pick off the crew at the rail from the quay below (the pipe railing doesn't stop bullets, the hull does). The deck has container stacks and military crates, the crew quarters have lockers, and up the ramp the bridge has an elite crate.
  - Its armed crew guard it.
  - A **locked cargo crate** sits on deck. Hacking it takes two minutes, and more crew come up from below while it runs.
  - The horn warns you a minute before it casts off. Anyone still aboard gets put ashore, and the ship sails back out to sea.
  - It shows on the map and compass while it's in.
- **The oil rig:** a steel platform out at sea, a couple of hundred metres off the coast and past the cargo ship's route. You can see it from the shore on a clear day, and its flare burns at night.
  - Get there by boat and tie up at the pontoon, or swim out and climb one of the ladders up its legs.
  - Five levels, each joined to the next by railed steel stairs: a pump deck, a main deck with cranes and containers (and a recycler), crew quarters and a workshop, a control room, and a helipad on its roof.
  - Scientists hold it: tough, armoured, with rifles and machine guns.
  - Military and elite crates on every level, and a **locked crate** in the control room. Hacking it takes two minutes, and a transport helicopter flies four heavy scientists onto the helipad. It's restocked and locked again a while after it's been opened.
- **Boats:**
  - **Rowboats:** slow, need no fuel, turn on the spot. You find them pulled up on beaches, at the fishing village and on lakes and rivers.
  - **Motorboats:** fast inflatables with an outboard engine that burns low-grade fuel. Harbors, lighthouses, the fishing village and beaches have them.
  - Both bob on the swell, lean into turns, run aground in the shallows, and can be wrecked and sunk (they respawn later).
  - Get out onto a shore, a jetty or the docked cargo ship.
- **The railway:**
  - A track loops through the interior with five halts. Each halt has a platform, a shelter and loot.
  - A little freight train runs the loop on a timetable. It sounds its horn, dwells at each halt and then pulls away.
  - Climb aboard a flatcar (E), walk about, shoot from it, and step off at a platform or jump off anywhere.
  - The flatcars carry cargo crates that restock as the train runs.
  - Standing on the track while the train is moving hurts.
- **Monuments:**
  - No two sites are quite alike. About half are built mirrored, and each one is weathered with oil stains, cracks, puddles, litter, rubble and weeds. Each has odds and ends round its edge (tyres, pallets, drums, wrecks, hay, sandbags) and telegraph poles with sagging wires.
  - Most sites also get one extra spot with a bit of loot: a crashed wreck, a stack of shipping containers, a lookout tower, a squatter's camp or a lock-up shed.
  - Gas stations come as the classic forecourt, a truck stop with a diner, or burnt out with the canopy fallen in.
  - Supermarkets can have a loading dock out back, or an overgrown car park with a car nosed through the front window.
  - Scav camps are tents, scrap-metal shacks, or a convoy camp walled in by an old bus and a truck.
  - Village houses are repainted, burnt-out shells or overgrown with ivy, house by house.
  - Haven Market: a safe zone with vendors, guards and recyclers.
    - It also has the **Lucky Duck Casino**, where you gamble scrap at blackjack against the dealer or on rubber-duck races.
    - Blackjack: a 6-deck shoe, 3:2 for a natural, and you can double or split.
    - Duck races: odds change every race, and the ducks on the real track in the room race along with the screen.
  - **Saltmarsh Village:** a peaceful fishing village and a second safe zone. The Bait & Tackle shop sells rods and bait and pays full value for your catch.
  - Smaller sites: gas stations, supermarkets, lighthouses, Hollow Creek villages and quarries. These are unguarded and full of loot. Scav camps still have scavs.
  - **Radio Outposts:** fenced hilltop relays full of loot. Some have a three-deck steel tower wrapped round the radio mast, with a cable bridge into a two-storey comms house. Others have a watch cabin on stilts and a shack with a roof terrace. The best loot is at the top.
  - **Lighthouses:** climb the tower. A spiral stair winds round a stone core up to the watch room, and a gallery runs all the way round outside. Some have a keeper's house and a boathouse. Others have a coaster run aground on the beach: get in through the torn hull, or go up the gangway to the deck and wheelhouse.
  - **Stone Quarries:** a terraced rock face with haul ramps up to two benches. The explosives store sits on the top bench, and an old timbered tunnel leads to a chamber with ore. Some quarries have a crusher house and stacked site cabins. Others have an ore-bin trestle fed by a mine railway, and a headframe over a shaft.
  - **Caves:** rocky outcrops with winding tunnels, an old camp, crystal grottoes full of ore and something living in the deepest chamber. **Deep caves** hide a military stash and lurkers.
  - **Stone arches** and **hoodoo spires:** landmarks with a little loot tucked away.
  - **Climb up:** every watchtower has stairs to its platform, at Haven Market, the Scav Camp, the Dish Array, the Airfield and Garrison 9. Supermarkets, gas stations and the Train Yard control tower have stairs to rooftops with loot, and the Harbor warehouse has a mezzanine with crates.
  - **Apartment Blocks:** ruined three-storey blocks you can climb. An outside stair leads to the first floor, inside stairs go up to the second floor and the roof, and there's loot and enemies on every level, with a sniper nest up top.
  - Larger sites: the Dish Array, Harbor, Train Yard, Water Treatment and the bandit-held **Observatory**, whose green vault is powered from its generator shed. These have keycard vaults, and some need a fuse or a lever.
    - **Dish Array:** the green vault is on the ground floor of a two-storey control block with a roof deck, and a skywalk runs out from its upper floor. Some arrays have three dishes on bunkers joined by catwalks. Others have one giant dish on a receiver hall whose roof you can reach.
    - **Water Treatment:** bridges run out over the clarifiers, and a catwalk crosses the hot aeration basins to the blower deck. A sniper holds the filter tower. The pump house (fuse box) and the admin block (blue vault) both have upper floors and roof decks. Some works have a long reservoir with a sluice house on its bridge.
  - Military sites: the Airfield and Garrison 9, where the Warlord boss lives.
  - The Reactor Sector, with radiation, anomalies, artifacts and lurkers.
  - **The Nuclear Bunker:** the most valuable site on the island (there is one, inland toward the middle, at the end of its own road).
    - A fenced compound with watchtowers, a helipad, a motor pool and a fuel depot, held by scientists and heavy scientists, with more of them inside. A cut in the fence on the west side lets you sneak in.
    - The bunker is dug into a hill: a concrete facade with a blast-door portal, and earth banks you can walk up onto the grassy top. Next to it stands the round **missile silo**, with a heavy two-leaf hatch on top and the missile standing inside. Walk in through the corridor to look up at it, or climb the ladder to the catwalk.
    - Inside: an entry hall, a guard office, barracks, a generator hall, the **armoury** behind a red keycard door (elite crates and the rack with the **Launch Circuit Fuse**), **launch control** and the **vault**.
    - **The launch puzzle:** launch control has a fuse box, four arming keys (A to D, left to right on the console) and an authorise button. Put the launch fuse in the fuse box, set each key UP or DOWN, and press authorise. The right pattern is new each time the bunker resets. Terminals and logs round the bunker each give away one key's setting, so read them as you clear the place (the prompt on a key reminds you what its log said). A wrong pattern sets off the klaxons and red beacons, sends a wave of guards to launch control, locks the console for 45 s, and tells you how many keys were right.
    - The right pattern opens the vault: the **Nuclear Targeting Controller** on its pedestal, two vault crates (cargo-crate loot and better) and two elite crates.
    - The puzzle resets 2.5 days after it was solved (once nobody is near): new pattern, no power, the controller back on its pedestal, the vault shut again. The fuse rack and the crates restock like other loot.
  - **The Nuclear Targeting Controller** (legendary, one use, stack 1): use it from the inventory or tap it on the belt. The map opens in targeting mode: tap where the missile should come down (at least 150 m from the silo, not on a safe zone), check the rings, then **Launch**. If the silo is still reloading it tells you how long is left (in game time and roughly in real minutes) and the controller isn't used up. Its details show whether the silo is ready.
    - The strike: klaxons, the silo hatch swings open and smoke boils out, then the missile lights and climbs out of the silo with a roar and flies a high arc across the island (20-38 s depending on the distance, plus 8 s of launch sequence), with a smoke trail and a bright exhaust you can see from anywhere. Everyone gets a launch warning with the target's grid square.
    - The blast: a blinding flash, a fireball, a shockwave dome and ring, a dust skirt, a scorched crater and a mushroom cloud that rises for half a minute and hangs over the island for about three minutes. Everyone hears it (later the further away you are) and the shock shakes you when it arrives.
    - Damage: everything within about 45 m dies; from 45 to 60 m it drops steeply (about 520 to 115), and it still hurts out to 115 m (about 90 at 70 m, 70 at 80 m, 30 at 100 m and 10 at the edge, before armour; outside the core, cover takes off up to half). Building pieces (foundations too), doors and deployables are wrecked: even armoured ones inside about 60 m, sheet metal out to about 70 m, stone and wood out to about 80 m, and nothing past 85 m; vehicles within 60 m are destroyed; trees within 42 m are flattened.
    - Fallout: a radiation zone of 95 m round the impact, strong at first and fading out over 1.25 days. It shows on the map in green. Hazmat, gas masks and anti-rad pills help.
    - The silo reloads **2.5 game days** after a launch (about 23 minutes of play). The status screens in launch control and by the silo show it, and so does the map.
    - In co-op the host runs the bunker: a guest's keys, fuse, button, controller pickup and launch go to the host, and everyone sees the same puzzle, vault door, launch, missile, blast and fallout.
    - AI survivors never take the controller or the launch fuse, and they don't raid the bunker.
  - Outlaw Forts, which you raid with satchels or C4.
- **Rust-style building:**
  - 3 m foundations, with walls, doorways, windows, low walls and roofs on their edges.
  - **Up to three storeys:** a roof is the floor of the storey above. Walls go on the edges of any floor, and you aim at the floor you want to build on.
  - **Stairs** fill one cell and climb one storey. Face the way you want to walk up (R turns them) and leave the floor above them open.
  - **Ladders** lean on a wall or a floor edge. Walk into one (or tap Climb) and push forward to go up or back to go down. Jump lets go.
  - **Triangles:** triangle foundations snap onto any free edge of a square or triangle foundation. Triangle floors go over them, or hang off the edge of the floor you stand on. Walls, doorways, windows and low walls fit all three edges, including the slanted ones.
  - Five tiers: twig, wood, stone, sheet metal and armored. The hammer upgrades, repairs, rotates and removes pieces.
  - High external walls and gates.
  - The build bar lists each cost resource on its own line, so it fits on small phone screens.
- **Fishing:**
  - Craft a fishing rod (80 wood, 12 cloth), or buy one at Saltmarsh Village.
  - Tap FIRE to cast where you're looking. When the bobber dips, tap to strike, then hold FIRE to reel in. Ease off when the tension bar goes red, or the line snaps.
  - Lakes give perch and trout. The sea gives mackerel and tuna. Salmon turn up in both, and very rarely a golden fish.
  - Bait (made from raw meat, berries or mushrooms) brings bites faster and bigger fish.
  - Cook fish on a campfire, or sell them.
- **Electricity:** the **Power** tab of the build bar.
  - **Making power:**
    - The **Fuel Generator** makes 40 W. It burns one low grade fuel every 30 s at full load, and less when little is plugged in.
    - The **Solar Panel** makes up to 20 W. It follows the sun, makes less in rain and nothing at night or under a roof, so put it on your roof.
    - The **Wind Turbine** makes up to 60 W. The higher it stands (hilltops, rooftops) and the stormier it is, the more it makes.
  - **Cables:** craft a **Wire Tool** (20 metal, 10 cloth) and hold it.
    - Tap an item to run a cable from its output (red socket). Then walk to another item and tap it to plug the cable into its input (yellow socket). Cables reach 30 m and sag between the sockets.
    - Each output takes one cable. Tap the first item again to cancel. Tapping an item whose outputs are all used opens its sockets, where you can unplug cables.
  - **Battery:** stores 600 Wm (a 10 W light for an hour). It charges from whatever feeds it, passes power on, and covers any shortfall from its charge, up to 50 W. That keeps the lights on at night or when the fuel runs out.
  - **Switch** (tap it), **Splitter** (one in, three out), **Day/Night Timer** (passes power only at night, or only by day) and **Motion Sensor** (passes power while someone is within 9 m; it can ignore you and your friends).
  - **Using power:**
    - The **Ceiling Light** (5 W) hangs from the floor above, or stands on a pole outdoors.
    - At night a lit light pools on the floor under it (a floodlight lights the ground where its beam lands), and indoors the night sky dims, so a lit room looks lit.
    - The **Floodlight** (10 W) now needs power. Floodlights from older saves keep their own battery.
    - The **Electric Furnace** (25 W) smelts ore faster than a furnace and burns no wood.
    - The **Door Controller** (2 W) opens the door or gate next to it and holds it open; when the power goes, the door shuts. Wire it after a switch or a motion sensor.
    - **Auto turrets** work as before. With 10 W of power they get 40% more range and a steadier aim.
    - Lights and the door controller pass the rest of their power on, so you can chain them.
  - **Seeing what's going on:** every item has an indicator lamp. Green means working, red means it needs power, amber means waiting (out of fuel, or a timer or sensor that is off), and grey means switched off. Tap an item for its panel: watts in and out, battery charge and time left, the totals for its whole network, and what is plugged into each socket.
  - Power is worked out once a second, per network. Cables, charge and switch states are saved and shared in co-op.
- **Farming:**
  - Plant seeds in a **Small Planter** (one plot) or a **Large Planter** (three plots; the old planter box).
  - Crops: hemp (cloth), berries, corn, potatoes and pumpkins. Each grows through five stages you can see: seed, sprout, young, flowering and ripe. In good conditions they ripen in 5½ to 9½ minutes.
  - Crops need **water**. A water bottle adds half a planter's water, a water barrel within 4 m waters it by itself, and rain waters planters in the open (and fills barrels).
  - Crops need **light**: the sun when the planter is in the open, or a powered ceiling light or floodlight close by. With lights, they grow at night and indoors.
  - Tap a ripe planter to harvest. You get the crop and often a seed or two back.
  - Seeds only turn up in food crates (no other crate or barrel has them). The General Goods vendor sells them, you can make hemp seeds from cloth, and picking wild hemp or berries sometimes gives one.
- **Cooking and food buffs:**
  - The campfire roasts corn and bakes potatoes.
  - The **Cooking Pot** is a pot on a tripod over its own wood fire. Pick a recipe, and the ingredients come out of your pockets. Light the fire and the dishes cook one after another.
  - **Pumpkin soup** heals 0.8 HP a second for 2½ minutes. **Berry tea** blocks 40% of radiation for 4 minutes. **Meat stew** halves hunger and thirst for 6 minutes. **Woodcutter's hash** gives 35% more wood, and **miner's pie** 35% more stone and ore, for 5 minutes.
  - Active buffs show as chips on the HUD with the time left.
- **Grenades** (the beancan and the frag grenade):
  - Hold FIRE to aim. A dotted line shows where it will fly, bounce and roll, and a ring on the ground shows its blast where it will be when the fuse runs out. The ring turns red when you'd be inside it.
  - Let go to throw. It's a long overhand throw, or a short underhand toss while the aim (eye) button is on. On a computer, hold right click or V for the short toss.
  - Grenades bounce off walls, doors, crates and trees, bounce and roll on the ground, roll down hills, and roll off ledges. They land on upper floors, roofs and the tops of crates, and a ceiling knocks them back down. Grass and sand stop them quickly; roads and floors let them roll further.
  - The frag kills close up: inside about 1.3 m it does 109 damage, about 70 at 2 m, 40 at 3 m and 20 at 4 m, fading out at 5 m. Its shrapnel reaches up to 10 m. The beancan is smaller (about 69 up close, out to 3.4 m) and still sometimes fizzles.
  - Walls, closed doors, cover and floors between storeys block the blast, so hiding behind a wall works.
  - The blast has a white flash, a fireball, a smoke column, dust rolling out over the ground, flying debris, a shockwave ring and a scorch mark. Close by, the camera shakes hard and your ears ring for a moment.
  - Enemies, animals and AI survivors see a grenade land near them, shout and run from it. NPCs that throw grenades at you lob them so they roll in.
  - In co-op everyone sees and hears each other's grenades fly, and the host's NPCs run from a friend's grenade too.
- **New guns:**
  - Ratchet Crossbow
  - Nailgun (crafted nails)
  - Ridgeback semi-auto carbine
  - Longreach bolt-action sniper with a high-power scope
  - Thresher 60-round light machine gun
  - **Minigun** (ultra rare): six spinning barrels and a 300-round belt. Hold the trigger and the barrels spin up for a moment before it fires; it's heavy, so you move slower carrying it and slower still while it spins. It can't be crafted: only a lucky elite crate, airdrop, cargo crate or boss drops one (well under 1 in 100).
  - **Waterpipe Shotgun:** a single-shell pipe gun you can make without a workbench.
  - **Semi-Auto Pistol:** a 10-round sidearm (Workbench 1, blueprint).
  - **Magnum Revolver:** six heavy rounds and a hard kick (Workbench 2, blueprint).
  - **Tactical SMG:** fast, accurate, 30 pistol rounds (Workbench 3, blueprint).
  - **Lancer Rifle:** an automatic rifle with less damage than the Assault Rifle but far less kick (Workbench 3, blueprint).
  - **Combat Auto-Shotgun:** 7 shells, one blast per tap (Workbench 3, blueprint).

  You craft them at the workbench (blueprints for the bigger ones) or find them in crates, airdrops and the cargo ship. Scavs, bandits, outlaws, troopers, hazmat sentries, brutes and the cargo crew carry them too.
- **Weapon attachments:** tap a gun in your inventory to see its slots (sight, muzzle, rail, magazine), then tap or drag an attachment in. Tap a fitted one to take it off. Each gun takes a sensible set: pistols can take a holosight or silencer, shotguns a holosight or brake, rifles everything.
  - **Holosight:** a red-dot sight with a little zoom and tighter aimed fire.
  - **4x and 8x scopes:** real zoom when aiming, with a scope overlay and slower look. They are clumsier from the hip.
  - **Silencer:** enemies only hear your shots from about a fifth as far, and there is no muzzle flash. Range drops slightly.
  - **Muzzle brake:** about half the recoil, but the shots scatter more.
  - **Laser sight:** a red dot where you point and much tighter hip fire.
  - **Weapon flashlight:** a brighter, longer beam than the built-in gun light, on from dusk. It follows the gun flashlight setting.
  - **Extended magazine:** 40% more rounds, a little slower to reload. Taking it off returns the extra rounds.
  - Attachments show on the gun in your hands and in enemies' hands. They stay on the gun when you move, store, drop or save it. You can find them in crates (most in military, elite and airdrop crates), craft them from Workbench 1 to 3 (most need a blueprint), or research them. Some enemies carry guns with attachments, and the guns they drop keep them.
- **Loot that resets:** crates vanish once looted (straight away if empty, a couple of minutes after opening if not) and come back later with fresh loot.
- **Smarter enemies:**
  - They find their way round walls and buildings instead of running into them. When the straight line is blocked they plan a short path with a local grid search, and they take stairs and ladders to reach you on another floor. Floors between storeys, monument floors and the oil rig's decks block their view.
  - They call out your position to friends right beside them, flank you as a group and push in while you reload. Gunshots only bring enemies that are very close; ones further off just glance toward the sound, so one shot doesn't pull in the whole area.
  - Their aim is human: it settles while they hold a bead on you and wobbles while either of you moves, after they're hit and at night. Enemies and AI survivors miss a bit more than they used to.
  - They reload when you're out of sight, bandage themselves up behind cover, and run off to regroup when badly hurt.
- **Inventory quality of life:**
  - **Clearer layout:** equipment on the left (head, body, bag and two artifact slots, with outline icons when empty), then the belt (highlighted, numbered, with the slot in your hand marked) and the backpack, then the open box and the item details. On a phone each column scrolls on its own.
  - **Item details:** rarity, loaded rounds, stats with bars, and markers comparing them with the gun or tool in your hand or the armour you wear. Attachments list what they change and which guns they fit. The actions are Use, Equip, Learn, Fit, Unload, Strip attachments, Split, Move and Drop.
  - **Drag and drop shows where things can go:** while you drag, every valid slot is outlined (an attachment's guns in yellow) and everything else dims. Drop armour, helmets, bags and artifacts straight onto their equipment slots.
  - Slots are tinted by rarity, and guns show a pip for each attachment.
  - Smashed barrels drop their loot straight into your pockets, with a +item popup for each. Anything that doesn't fit drops on the ground, and you can switch this off in Settings.
  - **Sort** buttons for your backpack and for any box. They merge stacks and order items by type.
  - **Deposit all** and **Stack matching** (only what the box already holds), next to Take all.
  - Double-tap an item to send it to the other side: into the open box, or between belt and backpack.
  - Press and hold an item to drag it to any slot. On desktop, just drag.
  - **Split ½** and **Take 1** for stacks, or a slider to split off any amount.
- **Real doors:** walking into your own door swings it open, and it closes behind you. Raiders and animals have to break doors. Doors fit the slanted doorways on triangles too, and their lock side faces into the room.
- **Tool Cupboard:** it claims the land, stores resources and feeds your turrets. If it's destroyed the land is unclaimed and the base starts to decay, but the game goes on: place a new one.
  - **Upkeep:** every in-game day the cupboard takes a share of what your base cost to build: wood for wood and twig, stone for stone, metal fragments for sheet metal, HQM for armored, plus doors and high walls. The share grows with the base: 6% for the first 12 pieces, 10% up to 40, 15% up to 100 and 22% beyond. A hut costs a handful of wood. A 2-storey stone house of about 30 pieces costs about 180 stone a day.
  - The cupboard window shows the upkeep per day and how long your stock lasts.
  - If the cupboard runs dry, or a piece is outside any claim, the piece decays. Twig goes in about a minute, wood in a day and armored in about two days.
- **Survival:** health, food, water, bleeding and radiation. You hunt, cook, smelt, craft with workbench tiers, research blueprints and recycle.
- **Recyclers work like Rust's:**
  - Every recycler is a machine with 6 input slots, 6 output slots and an On/Off switch. You find them at gas stations, supermarkets, Haven Market and on the oil rig, and you can build your own at a Workbench T2.
  - Put things in the input and switch it on. It breaks one item down every 5 seconds, one stack at a time, and puts what comes out in the output. It stops by itself when the input is empty or the output is full.
  - It keeps running when you walk away, and anyone can take things out.
  - While it runs, a green lamp lights up, the flywheels on its sides spin, it hums, and each item comes out with a crunch and a puff of smoke. The window has a progress bar.
  - Gear (guns, tools, armour, helmets, bags and attachments) gives back about half of what it cost to craft, but never wood or stone. Half a part means a 50% chance of getting it. Components and valuables turn into scrap and resources. An item's details show what it recycles into.
  - **+ Components** puts every component and valuable from your backpack in at once.
  - Your own recycler keeps its contents and its switch when you save, and so do the ones at monuments.
  - In co-op the host's game runs the recyclers. Friends see the same contents and can load one, switch it on and empty it.
- **Workbench tech tree:** the **Tech tree** tab next to Craft shows a tree of blueprints for each workbench tier.
  - At a workbench of tier N you can spend scrap to learn any blueprint of tier N or lower, without owning the item.
  - Each tier has a few branches (sidearms, rifles, sights, explosives and so on). In a branch, a blueprint needs the one above it.
  - T1 blueprints cost 80 to 125 scrap, T2 200 to 300 and T3 420 to 600. Cheaper items cost less.
  - Learned blueprints are green, ones you can unlock now glow yellow, and locked ones show what they need. Tap one to see what it crafts from, then tap **Unlock**.
  - Scrap in your Tool Cupboard and boxes counts when you're inside your claim.
  - The Research Table still works and is cheaper (75, 175 or 350 scrap), but it uses up the item.
- **Human-like enemies:**
  - They react a beat after spotting you, and their aim settles the longer they track you.
  - They shoot worse on the move, and getting hit spoils their aim.
  - In a fight they reposition, then plant and fire in bursts.
  - They duck into cover to reload or when badly hurt.
  - When they lose you, they search your last position and sweep the area before returning to post. Idle guards glance around and stroll.
- **AI survivors:** bots that play like other players. They gather, craft, build their own bases, loot, hunt, fight, hold grudges and chat. Some are friendly and can join your team; some shoot on sight. They pause to look around between jobs and face you when they talk.
  - **They progress over the days.** They make better tools, guns, armour and ammo as they find blueprints and build workbenches. They loot crates, roadside barrels and, once better armed, the tougher monuments. They take spare components and valuables to a recycler (they load it, switch it on and wait by it for the output, like you do) and smelt ore in their furnace.
  - **Their bases grow:** a small house, then a second storey up the stairs, then stone, then an annex with a big box, then sheet metal. They rebuild lost pieces, keep their cupboard stocked for upkeep and store loot in their boxes.
  - **Raids are rare, and you get a warning.** A hostile survivor only comes for your base once it has stockpiled enough satchels to blow the cheapest way in to your cupboard. You hear a rumour while it stocks up, and it announces the raid at dusk. There's at most one survivor raid every four days, and none before day 5. Even when it's ready, a raider only goes on some nights.
  - **Their stuff is lootable:** get inside a survivor's base and you can open its boxes and cupboard. They won't like it.
  - **They don't over-farm.** Once a survivor holds enough wood and stone for what its base still needs (at least about 1500 of each, more for a bigger base), it stops chopping and mining them and goes after ore, loot and monuments instead.
  - **They craft guns and explosives.** They make the best gun their workbench and blueprints allow, the new guns included, plus ammo for it, medkits and a small kit of beancans, grenades and a satchel. They go after what a recipe lacks on purpose, such as sulfur, charcoal, HQM or gun parts. In a fight they now and then throw a grenade at someone behind cover.
  - **Blow up their base and they come for you.** An explosive you or a friend throw, stick or fire at a survivor's base turns it hostile. A friendly one is furious. If it's within about 400 m it runs home and fights you, and it holds a grudge for two days. Survivors come in crews of two that help each other, so its crew-mate comes too.
  - **Monument runs:** once a survivor has a decent gun, ammo and meds, it now and then raids a monument that suits its gear. It fights the garrison, loots the crates, best first, and leaves. It pulls out when it's badly hurt or out of ammo.
  - **Events:** now and then they go for an airdrop, the locked-crate drop (they hack it and hold it), the cargo ship (up the gangway and through its crates), the oil rig, or the armoured patrol's wreck. Never more than two go for the same event.
  - **They bank their loot.** With a full pack or a good haul they go home first. Loot goes into their boxes and upkeep into the cupboard, and they restock their kit from the boxes.
  - Near you all of this plays out for real. Far away it takes travel time, then a roll of their gear against the danger. You'll see some of it in the chat and the kill feed.
- **Events:**
  - Airdrops, supply signals, and a patrol gunship you can shoot down.
  - **Locked-crate drop:** now and then from day 3, a twin-rotor transport helicopter flies a locked crate to one of the guarded monuments and lowers it on a line (a red smoke marks it, and it shows on the map). Hacking it takes two minutes, while the site's garrison comes for you and the transport flies in a squad of heavy scientists to take it back.
  - **Armoured patrol:** now and then from day 4, an APC patrols a stretch of the ring road and shoots anyone it sees with its machine gun and cannon. Bullets barely scratch it; rockets and C4 stop it. Walls built across its road don't stop it for long: it slows, stops against them and rams them until they give (armoured ones make it turn back). Its wreck burns, with an elite and two military crates beside it. Out of patience after a while, it leaves.
  - Co-op: the host runs every event and friends see the same helicopters, crates, squads, patrol and wreck. Anyone can hack a locked crate.
- **Loot everywhere:** loot tables now include tools, the bow, boomstick, armour, bags, satchels and every blueprint. Containers restock faster, and there are more stashes.
- **Roadside loot** comes in small clusters every so often along the roads, like in Rust: three things to loot, always including a crate, sometimes beside a wrecked car, with empty stretches in between.
- **No run resets:** it's one persistent island. Dying drops your gear in a bag and you respawn at a sleeping bag or on a beach; nothing ends the game or wipes your base.

- **Dev toggles** (Settings, at the bottom): **God mode** (no damage, hunger, thirst, bleeding, radiation or drowning) and **Infinite building** (building, upgrades, repairs and placeables cost nothing, no workbench needed, and your own base never decays or charges upkeep). AI survivors still pay. They only work on your own island, not as a co-op guest.

## Controls
- **Touch:**
  - Drag on the left side to move. Push the stick all the way forward to sprint.
  - Drag anywhere on the right side to look.
  - The fire buttons also steer while you hold them. There is a big one bottom-right and a small one on the left edge.
  - The other buttons are aim (eye), jump, crouch, reload and heal.
  - The orange hand button is the context action. Hold it to gather.
  - Tap a belt slot to switch items.
- **Keyboard and mouse:** click the game to capture the mouse.

  | Key | Action |
  |---|---|
  | WASD | Move |
  | Shift | Sprint |
  | Mouse | Look |
  | Left click | Fire or swing |
  | Right click or V | Aim |
  | Space | Jump |
  | C or Ctrl | Crouch |
  | E | Use or gather |
  | R | Reload |
  | H | Heal |
  | 1–6 or wheel | Belt slots |
  | B | Build |
  | X | Hammer |
  | Tab | Inventory |
  | Q | Craft (rotates the piece while building) |
  | M | Map |
  | Esc | Pause |

- **Buttons:** every button, menu, build-bar item and inventory slot reacts the instant your finger lifts, even while you hold the move stick.
- **Settings:** look sensitivity, field of view, invert Y, aim assist and graphics quality. There is also a Repair button that clears cached files.

## Tech
Plain static files with no build step. It uses ES modules and [Three.js r170](https://threejs.org/), vendored in `lib/`. Co-op uses [PeerJS](https://peerjs.com/) (MIT, vendored in `lib/`). Its free public server only introduces the phones; game traffic then flows directly between them over WebRTC.
- **Checks:** `node dev/tests/run.js [save|world|fixes|hud|coop|coopleave]` plays the game in a real browser (not deployed). It needs Playwright with Chromium; the two co-op checks also need `npm i peer`.
- **Models and icons:** every model is procedural low-poly geometry built in code (`src/gfx/models_*.js`). The item icons are pixel art drawn in code (`js/art_icons.js`).
- **Comic look:** two pieces make it:
  - A toon patch on the shared Lambert shader chunk (`src/gfx/materials.js`).
  - A post pass (`src/gfx/ink.js`) that inks silhouettes and creases. It finds them from the Laplacian of 1/z in the depth buffer, then grades colour and tone-maps.
- **Island generator** (`src/world/gen.js`): pure data, deterministic per seed, about 1 s on a desktop for the 1.92 km island.
  - Counts scale with the island: things spread over the land (sites, lakes, ravines, scattered caches) by its area, things along the coast or a loop (lighthouses, harbors, halts, rivers, spawn beaches, trunk power lines) by its width. `countOf(def)` gives a monument type's count; unique sites stay unique.
  - Roads and the railway get height profiles first (grade-limited, pinned where they meet a pad, a junction or a level crossing), then their beds are carved in. A last cut-and-fill pass slopes the ground away from every road and rail bed, monument pad and halt platform at no more than 35-40 degrees, so there are no cliff walls beside them, and builds the embankments up to each bridge.
  - Adding a monument: give it an entry in `MONUMENTS` (`src/data.js`) and a layout in one of the `*_LAYOUTS` maps (`src/world/monuments*.js`). Without `late` it is placed with the older sites (biggest first) and gets a spur road; with `late: true` it is placed after the railway, on its own random stream, away from roads. The Nuclear Bunker (size 66) took the room that was left for a large unique inland site; its gate faces its spur road, which ends there. Bump `WORLD_V` in `src/game.js` when the generator's output changes.
- **Rendering cost:** static monuments merge into one mesh per texture, with material colours folded into vertex colours. Vegetation is instanced in 64–128 m blocks. Crates, nodes and drops live in a distance-culled grid (`src/gfx/cullgrid.js`). The far plane follows the fog.
- **Memory:** merged meshes stay indexed (shared corners stored once), skip the uv buffer when nothing is textured, and once a site, the terrain or a base region is on the GPU its JavaScript copy is dropped (normals kept as 16-bit). Starting a new island frees the old one's GPU buffers and world data before the next is built, and the title screen shows the saved island, so Continue doesn't build it again.
- **Audio and offline:** the audio is synthesized with WebAudio and is positional, panned by where you look.
  - **Music** is synthesized live and follows what you're doing. It has a main theme on the menu, warm guitar and marimba when you explore by day, a music box at night, a tense pulse near the big monuments, a lounge groove in safe zones, and drums, bass and brass in a fight (heavier during raids). Moods crossfade, and the exploring music takes breaks. Its volume is under **Settings → Music**.
  - **Ambience:** wind gets stronger up high and in storms. There's rain, surf near the sea, crickets and the odd owl at night, birds by day, and dripping and a low hum in caves.
  - **Sound effects:** guns have a crack, a body, a thump up close and an echo off the land at range. Explosions rumble and rain debris. Footsteps sound different on grass, sand, snow, wood, metal, stone and water. Hits give a hit-marker tick, and a heartbeat warns you when you're nearly dead.
 A network-first service worker lets the game run offline from the Home Screen.

```
src/main.js            boot, wiring
src/game.js            island start/load, day/night, airdrops, events, death/respawn, saving, FP camera
src/input.js           touch look/move zones, buttons, mouse pointer lock, keyboard
src/player.js          FP movement, recoil, ADS, gathering, crafting, interactions
src/fp/viewmodel.js    first-person arms and held items (aims through fitted sights, laser beam, flashlight glow)
src/weapons_extra.js   extra guns and weapon attachments: data, effects (attFx), recipes, loot, NPC loadouts, icons
src/inventory.js       slot inventories; stacks keep their extras (attachments, ammo); attachTo / detachFrom
src/bots.js            AI survivors
src/net.js             co-op: PeerJS room codes, host relay, player sync, shots, chat
src/networld.js        co-op shared world: base/loot/door diffs, vehicle + enemy streaming, host-side hits
src/cargo.js           cargo ship event: route, docking, deck floors/colliders, crew, locked crate
src/events.js          world events: patrol gunship, transport helicopter, locked-crate drop, oil rig hack + reinforcements, armoured patrol
src/infra.js           bridges over the rivers, power line pylons and cables, ziplines
src/casino.js          Lucky Duck Casino: blackjack, duck races, table / track / sign models
src/fishing.js         fishing: data, cast / bite / reel, bobber and line
src/homestead.js       electricity, farming and cooking wired into the game (hooks for build, player, game, ui)
src/data_homestead.js  their items, deployables, recipes, loot, crops, pot recipes, buffs, power specs, icons
src/power.js           electricity: cables, the per-network power flow, indicator lamps, sagging cables
src/farming.js         planters: plots, growth with water and light, harvest, wild seeds, old planters
src/cooking.js         the cooking pot and food buffs
src/ui_homestead.js    panels for powered items, planters and the pot; the wire tool's cable bar
src/gfx/models_ship.js the cargo ship model
src/world/monuments_extra.js  Saltmarsh Village, Observatory
src/world/monuments_climb.js  Radio Outpost, Lighthouse, Stone Quarry, Dish Array, Water Treatment (climbable layouts)
src/world/caves.js     caves, deep caves, stone arches, hoodoo spires
src/world/monuments_tall.js   multi-storey monuments (height-aware floors, stairs, per-level walls)
src/world/monuments_sea.js    the oil rig (offshore; placed in gen.js past the cargo ship's ring)
src/world/monuments_bunker.js the Nuclear Bunker's layout (the hill, the rooms, the silo, the compound)
src/bunker.js          the Nuclear Bunker at runtime: the launch puzzle, the silo, the controller, the strike, fallout, co-op
src/gfx/fx_nuke.js     the strike's visuals: missile trail and flare, blast, mushroom cloud (real size and place, drawn past the far plane, so hills hide them)
src/profile.js         profile + character creator
src/vehicles.js        buggies, motorcycles, minicopters, boats, horses: physics, controls, fuel, damage, respawns, co-op sharing (horse + motorcycle models: src/gfx/models_mounts.js)
src/train.js           railway: track, halts, the train (moving decks you can ride), cargo
src/ai.js              NPC + wildlife brains, steering (whiskers, wall following, stuck re-planning)
src/nav.js             local height-aware A* paths (stairs, ladders, doors) for NPCs and survivors
src/swim.js            swimming: floating, diving, breath, drowning, under-water view and sound
src/combat.js          weapons, 3D projectiles, headshots, explosions (core, falloff, cover, shrapnel), turrets
src/throwing.js        grenade physics (bounce, roll, land on floors), the throw, the aiming arc, co-op ghost throws
src/persist.js         what the island keeps between sessions: looted crates, felled trees, doors, drops, wrecks, the train
src/recycler.js        recyclers: 6 in / 6 out, on/off, one item every 5 s, lamp and hum, co-op deltas, saving
src/techtree.js        the workbench tech tree: blueprints for scrap, per tier
src/build.js           building: storeys, stairs, ladders, triangles, Tool Cupboard upkeep + decay, raider flow field
src/doors.js           hinged doors and gates
src/world/gen.js       island generation
src/world/kit.js       monument builder kit (mirrored layouts, variants); src/world/monuments.js = layouts
src/world/dress.js     monument detail pass: weathering, litter, weeds, edge clutter, points of interest
src/music.js           adaptive synthesized music (moods, instruments, crossfades)
src/world/live.js      loot, loot beams, resources, NPC spawns, wildlife
src/gfx/*              renderer, ink pass, sky, grass, water, rain/snow, terrain,
                       vegetation, effects, materials, models
src/ui.js              HUD, crosshair, damage numbers, inventory, crafting, build bar, map, menus
```

Run it locally with `python3 -m http.server` in this folder and open `http://localhost:8000/`. The pages in `dev/` are model galleries and test views.
