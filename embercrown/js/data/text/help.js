// Help and coach text (10.9) (owner G).
// Player-facing templates, kept out of logic for tone editing and translation (doc 13.4).
// {name} placeholders must be listed in vars; no emoji.
export const DATA = {
  text: [
    { id: 'help_mine', text: 'Drag over rock to mark it for mining. Miners dig it out and leave stone behind.' },
    { id: 'help_stockpile', text: 'Paint a stockpile so haulers know where to bring things.' },
    { id: 'help_hearth', text: 'Build fires and keep them fed: a Great fire, a campfire or braziers give light and warmth.' },
  ],
};

// The coach, the hints by need and the "What is new" deck (EMBERCROWN-WORLD.md 8.8, G23; read by js/ui/guide.js and
// js/ui/intros.js; step W1.7). Our own wording; {name} placeholders are filled by the UI. No emoji.
export const COACH_TEXT = Object.freeze({
  label: 'Getting started',
  count: '{n}/{total}',
  chipLabel: 'Getting started: {done} of {total} done. Open the steps',
  fold: 'Fold the steps',
  close: 'Close',
  showMe: 'Show me',
  done: 'Done: {what}.',
  steps: Object.freeze({
    chop: { title: 'Chop some trees', how: ['Drag a box over eight trees or more.', 'A few more: a bedroom takes eight trees.'] },
    stockpile: { title: 'Make a stockpile', how: ['Drag about 6 by 6 tiles near your camp.'] },
    bed: { title: 'Build a bedroom', how: ["First a carpenter's bench: it makes the beds.", 'One room for all: tap a spot, then Build.', 'Now a bed for each person, in the same room.'] },
    food: { title: 'Feed the hold', how: ['Build a campfire, away from anything wooden.', 'Drag a grow zone: hearthroot ripens in 6 days.'] },
    dig: { title: 'Dig into the rock', how: ['Mark some rock to mine: it gives stone.', 'Now stairs down: coal and iron lie below.'] },
    carve: { title: 'Carve into the mountain', how: ['Drag over rock: the pillars are planned for you.'] },
    defend: { title: 'Warm the bedroom', how: ['Put a brazier inside: one outside warms little.'] },
  }),
  end: { title: 'Your hold has begun', how: 'Not sure what comes next? Tap the crown at the right edge: it shows what the hold needs most.' },
});

/** One-line hints, each shown once per hold the first time its moment comes (8.8), listed under Help / Hints. */
export const HINT_TEXT = Object.freeze({
  title: 'Hints',
  none: 'Hints show here once they have appeared in this hold.',
  label: 'Hint',
  rows: Object.freeze({
    night: 'Build a fire and keep it fed: nights are dark and cold',
    cavern: 'Wall off or watch the cavern: things live down there',
    flood: 'Close a door or a floodgate to stop the water',
    visitor: 'Visitors carry news of the world: see World / Letters',
    front: 'Bad weather is coming: bring the harvest in and stock the fires',
    air: 'Build a chimney or a vent shaft',
    clash: 'Peoples keep different customs: see People / their values',
    envoy: 'A demand has a deadline: see World / Peoples',
    petition: 'A circle asks something of you: see Hold / Council',
    vote: 'The Moot sits: law changes now go to its vote',
    type: 'The hold is taking on a character: see Hold / Character',
    district: 'Your city has a second district: see World / Districts',
  }),
});

/** "What is new" for holds played before a change (8.8): one card, and the text of every change for the Guide's page of them. */
export const WHATSNEW_TEXT = Object.freeze({
  head: 'The game has grown since you last played',
  how: 'Everything you built is still here and still works. The Guide lists what is new.',
  read: 'What is new',
  ok: 'Got it',
  cards: Object.freeze({
    world: { title: 'The world around your hold', how: 'Your hold now stands in a wider world of peoples, towns and old feuds. World shows its map, its years and the news that reaches you.' },
    menus: { title: 'The new menus', how: 'The bar is sorted by what you do: Build, Mark for orders and zones, People, Hold and World. Menu, at the top left, keeps saves and settings.' },
    air: { title: 'Weather fronts and air', how: 'The sky chip shows a front a day ahead: bring the harvest in before a storm. Smoke and foul air gather in closed halls; chimneys and vent shafts clear them.' },
    // v0.6.2: the Hearth removal (its own one-card set, after the shell and city decks)
    hearth: { title: 'The Hearth is gone', how: 'Warmth comes from the fires you build; your old Hearth burns on as a Great fire. Keep them fed. The hold falls only if everyone is lost.' },
    // v0.7.0: its own three-card set, after the Hearth card
    peoples7: { title: 'Five new peoples', how: 'Quillet, Ostrel, Rillkin, Lithen and Corvane now live in new worlds. Each has its own build, needs and drawbacks; some may come to trade or join you.' },
    wares7: { title: 'New wares and benches', how: 'Weapons, armour, jewellery, toys, drinks, books and decor in every material. The bone carver, the still and the toymaker make them.' },
    water7: { title: 'Waterfalls and mist', how: 'Water that falls through a hole now pours as a fall and raises cool mist that cheers people and damps fires. Fountains do the same.' },
    // ---- v0.8 W1-SHIP: v0.8.0, its own three-card set after v0.7.0
    guide8: { title: 'The Guide', how: 'Every "?" now opens the Guide: search any people, ware, building, creature or rule. Menu > Guide opens it too. What you have not met stays hidden.' },
    medicine8: { title: 'Doctors and the hospital', how: 'Bones break and need setting with a splint; deep wounds need surgery. Sickness spreads by room, touch, water and food. Mark a hospital and set a quarantine.' },
    gems8: { title: 'Gems and magma', how: 'Set cut gems into fine goods at the jeweller. Build a magma smelter, kiln or glass furnace beside an ember pool: no fuel. Miners may strike a rich vein.' },
    // ---- v0.8 W2-SHIP: v0.8.1, its own three-card set after v0.8.0
    depot81: { title: 'The trade depot', how: 'Caravans now walk to your trade depot and lay out their goods. Haulers bring what you sell to the depot. Each people prizes some goods and refuses others, and you can haggle for a better price.' },
    fields81: { title: 'Crops by season', how: 'Fields under the sky are sown only in their crop\'s seasons. Harvests tire the soil: spread fertiliser from the compost heap. Fields near water yield more. Five new crops.' },
    animals81: { title: 'Pets and work animals', how: 'Open a tame animal to give it a role: a pet for one of your people, a guard dog, a pack mule for a hauler or a plough ox for a field. Each pen can stop breeding or cap its numbers.' },
    // ---- v0.8 W3-SHIP: v0.8.2, its own four-card set after v0.8.1
    plans82: { title: 'Defence plans', how: 'People > Squads > Plans: put each squad on a station and raise the alert with one tap, or let it rise when a raid is sighted. Ranged squads keep ammunition; Fine barracks train faster.' },
    war82: { title: 'War animals', how: 'Build a kennel and give a tame dog or wolf to a squad. Once trained, it follows the squad leader into battle and bites foes nearby.' },
    demands82: { title: 'Nobles\' demands', how: 'After the first year your Lord and Thane may demand a room or a fine item, with a reason and a deadline. Hold > Offices shows them; meet them for renown.' },
    moods82: { title: 'Strange moods', how: 'An inspired, grieving or grim crafter claims a workshop, fetches what they need and makes a Legendary artifact with its own story. Tap their mood line for the checklist.' },
    // ---- v0.8 W4-SHIP: v0.8.3, its own three-card set after v0.8.2
    reach83: { title: 'The Reach awakens', how: 'Each cavern has its own life and dangers: puffballs in the Hollows, deep water and mire gas in the Mere, and in the cold Reach gloom hounds and grey bats. Levels > About shows what your people have seen.' },
    ruins83: { title: 'Lost ruins', how: 'Shrines, treasuries, drowned halls and sealed barrows lie in the caverns. Sight one to find it: a letter, old coins and goods, sometimes a lost book or an old-world artifact, and now and then a guardian.' },
    music83: { title: 'A song of your own', how: 'Your hold now has its own soundtrack, composed from its seed. It follows the season and the depth you view, and turns to war only when a foe is sighted. Menu > Settings > Sound sets the music and effects apart.' },
    // ---- v0.8 WRK: v0.8.4, its own one-card set after v0.8.3
    smooth84: { title: 'Smoother big holds', how: 'Your hold now thinks on a second thread, so the map stays smooth at 3x even with a crowd of 200. Nothing in play changes. Menu > Settings > Storage shows where your hold runs.' },
    // ---- v0.8.5: its own one-card set after v0.8.4
    fixes85: { title: 'Fixes and balance', how: 'Newcomers no longer arrive inside a tower or a wall by the hold centre, where they could not walk out and went hungry. Haggling, trades, undo and a new field\'s crop now work as they should on the second thread.' },
    // ---- v0.8 W6-SHIP: v0.8.6, its own three-card set after v0.8.5
    lamps86: { title: 'Lights need no fuel', how: 'Torches, sconces and lanterns now shine for good once built, and no one is sent to refill them. New wall lights hang on a wall and take no floor: Build > Light, then tap a wall.' },
    bridges86: { title: 'Bridges', how: 'Drag a bridge of wood, stone or iron across a river, a lake or a cavern pool: Build > Structure > Bridge. Everyone walks it, carts too, and the water runs on underneath.' },
    talk86: { title: 'Talk and thoughts', how: 'Your people now chat, joke, argue, comfort and teach, most of all in the tavern and at table. Open someone and choose Thoughts to see why they feel as they do, or Relations for friends and rivals.' },
    // ---- v0.8.7: polish, its own two-card set after v0.8.6
    look87: { title: 'A more finished hold', how: 'Every Build card now shows the thing you will build, wall lights too, and the portrait rail shows faces. The Build tabs stay in view while you scroll, and the Menu opens tall so Settings and the Guide are in reach.' },
    fixes87: { title: 'Smaller fixes', how: 'Cancel on all levels now says how many levels it really cleared. Thoughts show what they are about, busy work sounds are gentler, and a new world shows the years of its history as they pass.' },
    // ---- v0.8.8: fixes, its own two-card set after v0.8.7
    talk88: { title: 'More talk, milder quarrels', how: 'Your people now talk a few times an hour when they rest, eat or work side by side, so speech bubbles show often. Hard words sting less, fade sooner and no longer feed on each other.' },
    fixes88: { title: 'Fixes', how: 'Mine and Carve hall with Levels 2 to 5 now mark every level, not just the one in view, and Undo clears them all. Build cards show their whole cost, Mark cards match them, and the colonist sheet header is smaller.' },
    // ---- v0.9.0 W7-SHIP: its own three-card set after v0.8.8
    fish90: { title: 'Fishing', how: 'Mark water with Mark > Zones > Fishing spot and your cooks fish from the bank. Build a Fishery to clean the catch, which spoils in two days. A small pond fished hard runs empty for a while.' },
    engrave90: { title: 'Engrave and prospect', how: 'Mark > Engrave carves scenes from your hold\'s story into rock walls and floors, making rooms finer. Mark > Prospect has a miner read the rock nearby for ore, gems and hidden water.' },
    areas90: { title: 'Allowed areas and filters', how: 'Mark > Zones > Allowed area keeps people to the places you paint. Everyone inside, also in People > Squads, keeps all in the Safe area. Stockpile filters now pick single items, materials and freshness.' },
    // ---- v0.9.1: fixes after v0.9.0, its own two-card set
    fish91: { title: 'Fishing retuned', how: 'Bites are rarer and each river or lake holds fewer fish, refilling slowly. A skilled fisher on good water now feeds two or three people, so fishing helps but fields still feed the hold.' },
    fixes91: { title: 'Fixes', how: 'A prospecting order now sends one letter for all its finds, and none when it finds nothing new. Marks deep in the rock are refused, engravings sit on the wall face, and the engraving card opens with a tap.' },
    // ---- v0.9.2: long-play fixes, its own two-card set
    wounds92: { title: 'Old wounds', how: 'A lost arm or leg no longer gathers wound after wound. Once tended, it keeps one, so a veteran\'s Health tab stays short and long-lived holds save and run lighter.' },
    fixes92: { title: 'Long-play fixes', how: 'In a big hold, the Relations tab lists the 20 strongest friends and rivals and counts the rest. Big holds also update the screen more smoothly and find warm ground faster in winter.' },
    // ---- v0.9.3: growing up, the turning year and guests with tales, its own four-card set
    kids93: { title: 'Growing up', how: 'Children play, go to lessons at a Lesson bench and watch shows in the tavern. Teens learn a trade from a master. At 16 how they grew up gives them a trait and a head start.' },
    seasons93: { title: 'The turning year', how: 'Snow piles up in Deepcold and slows walkers outside, still water freezes, and crops under the sky rest. Thaw brings mud and a spring flood, Highsun heat, and Ashfall the Leaf-Fall Fair.' },
    guests93: { title: 'Guests with tales', how: 'Guests at your tavern ask to stay the season. Bards, poets and dancers perform, scholars write books, and each has a life story. Hold, then Halls, lists them under Guests.' },
    settlers93: { title: 'Settlers come again', how: 'Settlers now join the hold unless you turn them away (an unanswered letter used to send them home), and they bring food of their own. World, then On the roads, says when more will come.' },
    // ---- v0.9.4: steel, craft, coin and ambition, its own five-card set
    combat94: { title: 'Wounds, morale and retreat', how: 'You can see who is bleeding, bandaged or limping. Armour wears as it stops blows. Foes who lose heart run, and Retreat on a squad card pulls your soldiers back to safety.' },
    reports94: { title: 'Battle reports', how: 'After each fight a short report says who fought, the hardest blows, the wounded and the fallen. People, then Squads, keeps the list.' },
    craft94: { title: 'Workshops, wear and repair', how: 'Furniture shows its quality and maker, and a masterwork piece gets a name. Gear and furniture wear out, and the forge, tailor and carpenter mend them.' },
    goals94: { title: 'Goals', how: 'Hold, then Goals, lists ambitions for the hold: a great hall, a hundred souls, battles won, full coffers. Pin one to watch it in the top bar. None is required.' },
    coin94: { title: 'Trade and the treasury', how: 'Prices now rise and fall with what each market wants. Better quality sells for more. Coins are real stacks, and Hold, then Stock, shows the Treasury.' },
    // ---- v0.9.6: polish, its own two-card set
    why96: { title: 'Why people stand idle', how: 'Tap the idle alert to see who has nothing to do and what the hold waits for. A bill or a frame now says what it is short of and where to get it: mine, harvest, add a bill or buy from a caravan.' },
    fixes96: { title: 'Smaller fixes', how: 'The cold alert says when nobody can reach a warm place. Frames count iron ingots right. The Treasury notes coins not yet in a stockpile. Long squad lists, export chips, halls and engravings no longer get cut off.' },
    // ---- v0.9.7: air, water and warmth you can read and steer, its own five-card set
    look97: { title: 'Hold a finger to look', how: 'Hold a finger on any tile to see how warm it is and why, its air, any water, the light and who is there, with one thing to do about it. The Overlays button now starts with Temperature, Water and Air.' },
    heat97: { title: 'Heat you can steer', how: 'A room is as warm as its rock or the weather, plus its fires, minus what leaks out. Padded doors, draft curtains, panelled walls and rugs keep heat in; a heat vent brings a forge\'s heat through a wall. Set a fire to burn only when cold.' },
    water97: { title: 'Water that settles', how: 'Water now settles flat, runs down holes, stairs and ramps, and rises under pressure. A flood says where it comes in. Shut a floodgate, then Mark > Drain to bail it out. Magma meeting water turns to obsidian with a puff of steam.' },
    air97: { title: 'Smoke and air', how: 'Forges, kilns and fires fill a closed room with smoke, which slows work. A chimney takes it away; a vent shaft, a fan or a door helps. Wind, fog and steam now show on the map.' },
    goods97: { title: 'Fewer, clearer goods', how: 'Goods nothing used are gone: seven kinds of book are one Book, tapers are candles, and trinkets no trader wanted are no longer made. An older hold turns them into the kept kind or coins.' },
    // ---- v0.9.8: ores you can find and recognise, its own three-card set
    ores98: { title: 'Ores you can recognise', how: 'Every ore and gem has its own shape and colour in the rock: iron is rust-red bands, copper orange nuggets with green spots, tin pale diamonds, coal black lumps. Zoom in to read their names; hold a finger on one to see what it is for.' },
    find98: { title: 'Finding ore', how: 'Overlays, then Ores, lights up known ore and dims plain rock; the level arrows show which levels have some. Hold, Stock, Minerals lists each deposit with Go to and Mine all. Work that waits for ore says where that ore usually lies.' },
    fixes98: { title: 'Rebuilding, fewer fires', how: 'Settings, Play, Rebuild destroyed buildings puts back what fire, raids or beasts wreck (on for new holds). Fires start less than half as often and spread slower. Mine has an Ore only chip; people bail Drain marks.' },
    food99: { title: 'Food out of reach, floods by the hold', how: 'When people cannot reach the food (a flooded storeroom), the starving alert and the Idle sheet say where it lies and open Drain. The flood alert speaks only of water by the hold. A new hold has two quiet days before rats or locusts.' },
    fixes99: { title: 'Smaller changes', how: 'Letters are named for what happened. Chop and Harvest sit near the top of Mark. A building still going up opens on Info. The Idle sheet shows faces, and waiting lines count properly: 4 unfired mugs.' },
    // ---- v0.10.0: knowledge, its own four-card set
    learn100: { title: 'You learn by doing', how: 'There is no lore to save up any more. Smelting, building, cooking and fighting teach the next technology, and every one can be learned this way. Hold, Research shows the three you are closest to and what to do now.' },
    people100: { title: 'People and foes teach', how: 'New settlers bring part of what they know; their letter says what. Beat a raid and the hold learns from the arms and engines it leaves behind. The battle report says what you learned.' },
    books100: { title: 'Books for your scholars', how: 'Books and old tablets are about a technology. Find them in ruins, buy them from caravans or take them from beaten leaders. A scholar reads each one at a study desk.' },
    older100: { title: 'What older holds keep', how: 'You keep every technology you know. Banked lore becomes a head start: up to three technologies are finished and others begun. Ranks no longer lock research. Husks no longer come up from the deep.' },
    // ---- v0.10.1: machines, its own four-card set
    machines101: { title: 'Gates and levers from wood', how: 'Build some doors or furniture and your people learn Simple machines: wooden levers, timber gates, shafts and a treadwheel, no iron. Build, then Machines, has three ready-made setups. Pick one and tap where it goes.' },
    link101: { title: 'Links you can see', how: 'Tap a lever, tap Link, then tap what it should work. What can be linked is outlined. A thing that does nothing says why, with a button to fix it. Overlays, then Wires, shows every link.' },
    sensors101: { title: 'Sensors do it for you', how: 'A water gauge shuts a floodgate and rings a bell when a cellar floods. A listening horn bars the gate when foes come near and opens it after. Read the sentence on the sensor and tap a piece to change it.' },
    older101: { title: 'What older holds keep', how: 'Every lever, gate and link works as before. If you know Mechanisms or Axles, you know Simple machines too. Levers now cost wood and a stone block, and pressure plates one iron. Shafts and gears are wood.' },
    water102: { title: 'Running water', how: 'Build, then Machines, then Running water: tap by water for a hand pump, tap a spot for a tank, and wooden pipe joins them. No iron. Kitchens, baths and some benches work faster on a pipe. Haulers pump when it runs low.' },
    air102: { title: 'Rooms have air', how: 'Smoke needs a way out. A door does for a small fire, a chimney or a vent shaft for a forge. Overlays, then Air, gives every room one word, the reason, and a button that fixes it. A fan and pipe clear a deep room.' },
    steam102: { title: 'Steam in pipes', how: 'A boiler fills a copper pipe that turns engines and warms rooms. Too much pressure tears the pipe. You are warned first, and a valve set to open above 80 saves it. A burst hurts and floods, but never starts a fire.' },
    older102: { title: 'What older holds keep', how: 'Nothing you built changes. Rooms with doors need nothing from you. If you know Waterworks, you know Simple machines and keep your hand pumps. New: a pressure gauge that rings a bell or stops a pump.' },
    mix103: { title: 'Say what it should do', how: 'Learn Mixtures, then build an Alchemist\'s bench from wood and stone blocks. Tap what a mixture should do, tap how you will use it, tap Make. The bench picks the best things you have.' },
    use103: { title: 'Drink it, throw it, shoot it', how: 'People, then Squads: choose the flasks and arrows a squad carries. They throw healing at their wounded and harm at foes, never beside a friend. Tap a stonethrower, then Load, for siege vessels. A blast lights nothing.' },
    try103: { title: 'Mix your own', how: 'Pick a base and one or two things from your stores. Two alike are stronger, many pairs make something new, opposites spoil. Try a mixture once and the recipe book keeps it. Settlers, books and beaten foes bring recipes.' },
    older103: { title: 'What older holds keep', how: 'The apothecary heals as before. If you know Alchemy, you know Mixtures, and your bench still makes acid and the rest. Also new: people walled in dig, wade or call for help, and beds come before end tables when wood is short.' },
    current110: { title: 'Tap two things: the wire is laid', how: 'A hold that has run steam for long learns Electricity. Put a dynamo on a shaft, tap it, tap a machine, and it runs on current. Any shaft machine can take a motor. Too little current trips a breaker; one tap sets it again.' },
    cold110: { title: 'Cold stores, fields underground', how: 'A chiller in the wall of a store keeps food for months. An electric heater warms a room with no smoke. Under a grow lamp crops grow in caves and all winter, and a compressor keeps deep rooms fresh. Look in Build, Machines, Modern.' },
    desk110: { title: 'Rules, canisters and sparks', how: 'A control desk keeps rules: when this happens, do that. Pick a ready-made one. The Alchemist\'s bench fills canisters for machines, and a sprayer puts any mixture into a room: gas a corridor of raiders. An arc tower strikes foes by itself.' },
    older110: { title: 'What older holds keep', how: 'Nothing you built needs current, and lights need none. Food kept at 0 to 4 C now lasts five times as long in every hold, ice houses too. A bill that keeps 2 of a thing counts every spare one, wherever it lies. No new machine starts a fire by itself.' },
    gear112: { title: 'Tools and talents count', how: 'The tools in your stores are lent to the people who do that work: the Gear page shows who has what. Heavy armour slows its wearer, and every talent, weapon, people and type of city now does what its text says.' },
    trade112: { title: 'Trading is one sheet', how: 'It opens on the goods. A chip says what is cheap or dear, your offer stays in view at the foot, and you can ask for a better price before you agree.' },
    ore112: { title: 'Ore for a waiting bill', how: 'A bill that waits for ore now has buttons: go to the ore you know of, mine all of it, or prospect on the level where that ore is found.' },
    older112: { title: 'What older holds keep', how: 'Nothing you built is lost. Those outside now feel rain, heat and storms, people with nothing to do gather at the fire, and herds move on after a while. A brazier or fireplace no longer sets the house it warms on fire.' },
    crown113: { title: 'The crown says what next', how: 'Tap the crown at the edge of the map: it goes to what the hold needs most and hands you the tool. The Hold page and the Dawn Ledger name the same steps.' },
    raid113: { title: 'Raids you can lead', how: 'The warning says who comes, when and on which level, with buttons to look and to attack. Make squads and pick their members by tapping, and post them where you want them.' },
    laws113: { title: 'Laws do what they say', how: 'Each law of the Council now has the effect its text names, and the sheet shows it in numbers before you propose it: work, mood, prices, settlers, goodwill.' },
    older113: { title: 'What older holds keep', how: 'Nothing you built is lost. Wooden floors now look like boards, the dead of a deep hold are buried at last, and with laws in force prices are a little better from the start.' },
    // ---- v0.12.0: the new look and the ages, its own four-card set
    look120: { title: 'A new look', how: 'Everything is drawn anew: ground, rock, walls, furniture, people, animals and menus, with softer light and calmer floors. People, water, lamps and walls now overlap the right way. A menu\'s tabs sit in its top row.' },
    ages120: { title: 'The screen follows your age', how: 'Timber, Forge, Crown, Steam, Electric: as your hold learns, its frames, colours, clock and food gauge change with it. Hold, Overview says which age you are in and what brings the next.' },
    lights120: { title: 'Pick the side of a wall light', how: 'Tap a wall, or the floor beside one. Where a light could hang on more than one side, each side lights up and you tap the one you want.' },
    fixes120: { title: 'Frostbite heals, wheels need water', how: 'Limbs lost to frostbite come back with rest. New water wheels and watermills stand beside water, a fisher\'s hut near a shore, a quarry near rock. What you already built stays.' },
    stone122: { title: 'Clear the rubble', how: 'Mark, Zones, Dump: people with nothing to do drag the rough stone out of your rooms to it, and it heaps up there. A stockpile set to Stone works too.' },
    clear122: { title: 'Easier to see', how: 'Stairs, ramps and channels you marked stay on the map until they are dug. A stockpile says how full it is, and the work grid names its columns.' },
    feast123: { title: 'Feast days and orchards', how: 'Tap a dining hall, Room, to call a feast for tomorrow evening: it needs a Master cook and a meal for everybody. Apple trees can be sown in a grow zone and are picked every year.' },
    works123: { title: 'Workshops keep their word', how: 'Calming tea ends a bad mood, a cutting yard cuts stone where it lies, a quench trough hardens blades twice, a cask cellar gives more drink, and a Master carpenter makes matched sets.' },
    ward123: { title: 'Infirmaries heal again', how: 'An infirmary above the lowest level gave nothing to the people in it. Now the wounded heal faster there on every level, and a piece of soap in the room makes every tending better.' },
    level123: { title: 'Every level counts', how: 'Tap a building, Open, Room, to see the room it stands in. The Haul, Hunt and Tame marks, ballistas and ember pits work above the lowest level too. The crop list and the Guide show each plant and animal.' },
    flood123: { title: 'Floods drain away', how: 'Water from a river in flood used to lie round a camp for days, and rain made it deeper. Now open ground soaks it up in a day or two, and a river rises only after rain or in the thaw.' },
    roofs121: { title: 'See roofs and take them off', how: 'The map views have a new one, Roofs. Mark, Remove roof opens rooms to the sky: a built roof comes off at once, and a miner digs out the rock over a room in a hill.' },
  }),
});

/** The city overhaul's part of "What is new" (EMBERCROWN-CITY.md C10.2), for holds played before v0.6.0. */
export const CITYNEW_TEXT = Object.freeze({
  cards: Object.freeze({
    arrivals: { title: 'Arrivals', how: 'Everyone who comes sets out from a real place, for a reason. No night hordes, no omens: a threat is known once seen.' },
    bigger: { title: 'Bigger holds', how: 'Up to 200 people, and Large or Huge maps. Old worlds stop spreading; Create world > Settlement: Sparse is thinner.' },
    circles: { title: 'Circles', how: 'Guilds, temples, houses and kin form circles as the hold grows. They petition you, and the Moot votes on laws.' },
    types: { title: 'City types', how: 'What you build, who lives here and your laws shape what the hold becomes. See Hold / Character.' },
    districts: { title: 'Districts', how: 'A city can grow into the regions next to it as linked districts, each its own map. See World / Districts.' },
  }),
});
