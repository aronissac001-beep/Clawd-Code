# Decisions

| Decision | Why |
|---|---|
| Lives in `dead-shift/` in the existing repository, on its own branch | Other games are here too |
| Company Brightwell Amalgamated, station Overdue Station, enemy "the Undersigned" | Original names. All in `content/ours/branding.json`, applied at import |
| Numbers come from SS14 files at a pinned commit | "If the file differs, the file wins" |
| Imported data is committed | The game builds without an SS14 checkout |
| Movement has no acceleration | At 20 ticks a second, SS14's friction reaches full speed within a tick |
| Sight reaches 12 tiles, through a square grid of rays | Fits a phone screen plus a margin. The server sends nothing outside it |
| Tapping a person with an item offers it; they accept or refuse within 12 s | SS14's hand-over, made visible for touch |
| Taps on your target pick the nearest usable thing within a finger's width | 44 px targets on 40 px tiles |
| Doors, tables and lockers join like SS14's; people outside your sight vanish at once | Matches the server's idea of what you can see |
| A silent connection counts as lost after about 4 s; the stand-in takes over 10 s later | Phones often vanish without closing the connection |
| Corrections to your own position glide at up to 7 tiles/s | A door opening on a slow line otherwise makes you jump |
| Rooms are kept in memory, no database | Rounds are short. A restart ends them |
| An empty room pauses after 60 s and closes after 15 min | Cost |
| Solo pauses when the app is in the background | Phones suspend it anyway |
| Slurs are masked, mild swearing is not | Dark comedy between adults, not a free-for-all |
| Hosting must be free (owner's rule): Render's free plan, one server | Allows open connections, builds from this repository, reported to need no card. Fly.io and rented servers cost money |
| The server must fit a tenth of a processor | The free plan's limit. Checked with `tests/e2e/load.mjs` in a container held to it |
| Clearing glass off a frame is not needed before mending it: tools and materials work on the frame, not on shards lying in it | A fingertip cannot aim between them |
| Glass tapped on a bare grille makes a window without the build menu | The most urgent repair should be one tap |
| New construction stops when you are hit or crushed by pressure; suffocating, burning or bleeding does not stop it | SS14's own rule, checked in its source |
| Engineers can use air alarms while fewer than 15 people play | SS14's extended access |
| The engine starts cold again | Starting it is the engineers' first job, as in SS14. In a shift with no engineer, a head asks somebody to |
| Red flashes and shake are mild, and off with "calm motion" | Photosensitivity |
| Sounds without a usable licence are synthesised | Non-commercial assets are refused |
| The free server opens at most two shifts | Two busy ones already run about a tenth slow in the measured limit |
| A bot's mind receives only a `Body`: what it sees, feels, hears and may do | "Its code must have no route to hidden game state." Tests scan the imports and replay a recorded shift into a mind with no station behind it |
| Bots think about once a second each and search for at most one route a tick | Average cost about 0.6 ms a tick for 24 bots, within the free host's limit |
| A drinks machine pours 10 units a press | SS14 lets you choose the amount in a window; one tap suits a thumb |
| Medicine is limited to single-use pens and pills | Mixing and syringes come with chemistry in milestone 5 |
| Somebody unconscious keeps losing breath, as in SS14, and epinephrine is the cure in every survival box | Without it no critically hurt patient could be saved |
| Medics who cannot open a door ask on the radio, and somebody with access carries the patient out | They follow the same access rules as players |
| A radio call takes a bot up to six seconds to act on | Otherwise everybody answers at once |
| AI small talk is off, needs both `ANTHROPIC_API_KEY` and `WIT_BUDGET_USD`, and never sees player text when rewording | Hosting must be free, and the offline lines must stand alone |
| Player words are sent to the AI service only to sort a message the offline reader did not understand | Smallest use that helps. The host should tell players if it is on |
| In combat, touching the station attacks at once; holding repeats; a person under the finger is always a target, even on the walking side | Owner's request. SS14 also repeats while the button is held |
| A blow asked for during the cooldown waits its turn | Nobody can tap in time with a cooldown they cannot see |
| Blows and shots look back to what the attacker's screen showed, 0.4 s at most | Lag compensation within a cap, as the brief asks. Damage and rates are unchanged |
| Upright, the view slides up in a fight | Opponents beside you were hidden under the buttons |
| The editor draws rooms, not walls; walls, wiring, pipes, lights and alarms are worked out | A fingertip cannot lay cable, and a station that cannot be wired wrong is one that runs |
| A room never grows next to another room's floor | The tile between becomes their wall, so rooms cannot join by accident |
| A faulty station can still be played; only one with nowhere to stand is refused | Watching it fail is half the fun |
| A station file is rebuilt from known parts wherever it is opened, and friends are sent the server's own copy | Files come from strangers |
| Custom stations open only the jobs that have a room, with a crew sized to the floor space, 24 at most | People with nowhere to work stand about |
| A second room of a kind is a spare: the crew's routines use the first | Keeps their routes simple |
| Tank dispensers stand in Engineering, Atmospherics and the Evacuation Lounge | Crews ran out of air in long shifts. SS14 stations have them too |
| Traitor success is tuned by how bots plan, never by item numbers | The brief asks for it. Target 30 to 55%. The twelve Classic shifts used for tuning (seeds 12, 14 to 16, 21 to 28) ended at 11 of 24; twelve fresh ones (41 to 52) gave 13 of 24, 54%, so it sits near the top of the range |
| Tests of ordinary work switch off traitors and accidents | They measure the crew, not the luck |
| Everyone except the clown picks up what they slipped on | One bar of soap was felling the same person dozens of times |
| The way out of the brig opens from inside without a card, and a cell door stays open once its time is up | Prisoners could otherwise never leave, whatever their sentence. SS14 relies on an officer walking them out |
| A door without power can be forced bare-handed in 15 seconds | SS14 rule (`PryUnpowered`). Without it a blackout locked everybody in |
| Crew stay on the docked shuttle in thin air and put on a mask | They used to run off it and miss it |
| The supply shuttle flies itself, 45 seconds a trip | SS14 has somebody pilot it by hand. That needs a second control scheme on a phone |
| A salvage rock is held against an airlock, with the shuttle gates bolted while nothing is docked, and paired airlock doors take turns | Nobody should have to steer in space by thumb, or empty the bay by accident |
| Whoever touches a shuttle's doorway when it leaves is put back inside | A shoulder in the gate let people walk through the closing door into space |
| The particle emitter aims itself at the anomaly; the radio says where anomalies and artifacts turn up; one of each is in the lab at the start | Science must have something to do in the first minute |
| Artifact, asteroid floor, crystal and collector pictures are our own | SS14's are non-commercial or missing |
| Laws belong to the station and are shared by the AI and all cyborgs; an emag rewrites one cyborg | One place to look, and one thing to fight over |
| AI bots open doors for crew who ask, but not the armoury, vault, brig or their own core unless a head asks | A traitor should have to work for those |
| A cyborg charges by standing beside the charger | Climbing in is one more button |
| Growing things: water goes straight into a tray, anything else soaks in at one unit every three seconds | SS14's puddle rules would need a second tool |
| The crystal's gas table, decay and output are ours. One emitter gives about 73 kW and two about 92, for ever if it is kept cold | The brief gives its damage; the rest had to be tuned so it cannot run away by itself |
| With two emitters and no cooling it starts to crack after about three minutes and takes ten more to break | Long enough for a crew to notice, argue and fail |
| The ID computer changes the one card in your hand, limited to what your own worn card opens. Anybody may write any job title | SS14's rule, without the two slots. A janitor can be called Captain; no door agrees |
| Changing a card's job changes the crew list and what a bot does all day | "Hired" should mean something |
| Alert levels do not change how fast the shuttle comes | SS14's selectable levels all give ten minutes. They change how the crew behave |
| News goes to PDAs and the crew learn from it, true or not | A newspaper nobody believes is not a weapon |
| Tunes are three short pieces of ours | SS14 plays MIDI files from the player's device |
| An action that fails inside never ends the shift, and a test throws thousands of random ones at it | A bot laying a floor tile that had just been taken from its hand stopped a whole shift in testing |
| The anomaly lab opens with one of the milder kinds, two particle handcannons and a scanner | Fire and ice ones wrecked the wing before the scientists had finished reading them |
| Engineering starts with more steel, rods and glass than it did | The crew ran out half way through a shift and stopped closing holes |
| Medbay and surgery doors open from inside without a card, like the way out of the brig | Patients were healed and then locked in until the shuttle left |
| Once the shuttle has been at the dock for a minute and a half, bots drop their chores and board | People wandered off it to sweep up and missed it |
| The kind of shift can be chosen by whoever sets it up, and joiners are not told | Friends often want a particular round, and telling everybody would spoil it |
| Head Office's quiet trouble (anomalies, leaks, kudzu) comes from the director as well as from accidents | SS14's Dynamic preset runs both |
| Bots of the revolution all go after the same head of staff, and hide the body | One at a time they were beaten, and medbay brought every victim back |
| Zombie voices and the flash are synthesised here | SS14's zombie sounds are licensed non-commercial |
| Bots who go to medbay say where they are sitting, and medics fetch radiation pills | Patients and medics walked past each other until the patient died |
| Creatures are kept apart from people in the simulation and never count as crew | Population rules, the shuttle's head count and medbay must not notice a mouse |
| A dragon nobody plays stays within eight tiles of a rift until it is complete | Roaming the whole station it ate the crew in five minutes, and no player would leave a rift alone |
| The captain or warden empties the armoury onto the floor of the security office when something enormous is aboard | Officers cannot open the armoury, and disablers do nothing to a dragon |
| The dead choose a creature themselves, first come first served | SS14 raffles them; with a handful of players that is only a wait |
| The fox borrows a squeak that is free to use | SS14's fox sounds are licensed non-commercial |
| When an operative is drafted from the crew, the body they had carries on as a bot | SS14 picks them before anybody has spawned; here the shift has already begun |
| The Undersigned's boat docks at a maintenance airlock cut for it | A boat flown by hand would need free flight, which the map does not have |
| The squad brings its own bomb; one on their own is given the code to the vault's | SS14's lone operative has to use the station's |
| Killing a lone operative does not end the shift | One visitor is an incident, a squad is the round |
| Crew bots know operatives by their red suits | It is what a player would see, and nothing else tells them |
| Paper that can be eaten is read first when used in the hand | A masked operative could not read the code |
| Jaws of life open powered doors slowly, and the Undersigned's also force bolts, at SS14's speeds | They did nothing to a door with power |
| Side roles are rolled beside the main threat, and paid from the same budget | SS14 does the same; asking for one by name runs it alone |
| Visitors arrive as bots unless a ghost takes the offer, or somebody asked for the role alone | There may be no ghosts in a solo game |
| Cloaked and unseen beings are left out of the data sent, not only out of the picture | A changed client must not find them |
| An arm blade cannot leave the hand by any route | It is an arm |
| A cremated body stays in the round as a record, out of the world | Its owner, orders and result are still needed at the end |
| Drawers in the morgue slide out southward, so the room was redrawn to leave space for the trays | SS14 does the same |
| Security carries spare magazines on the office table, and bots reload, share them and use the charger | They had never reloaded at all, and lost to half a dozen slimes |
| The clone keeps the first one's orders as well as their face | SS14's paradox clone copies objectives |
| A bot thief looks in lockers, then on tables, then in pockets | Least noticed first |
| The mothership core is a machine the xenoborgs work together, not a player | SS14 gives it to a player who can hardly move; on a phone that is a bad evening |
| A body goes straight into the core for one crystal | SS14 prints an empty shell and then moves the brain. Same price, fewer steps |
| Their stealth unit regains its cloak at half the rate it spends it | SS14 ties it to a module battery this game does not have; the number is mine |
| Bots know xenoborgs by their make, the way they know operatives by their suits | It is what a player would see |
| Xenoborg bots hunt as a pack, start with what is nearest and fall back when outnumbered two to one | One at a time they were shut down within three minutes |
| Guns and vessels that refill themselves in SS14 now do so here | The advanced laser, the captain's laser and the energy magnum had been left without it |
| Pirates, the rogue AI and the sworn pair are written from how such roles behave; no tgstation code was read | The licence. All their odds, costs and times are mine |
| Pirates want 3,000 credits' worth each, counted at cargo prices, ask for 35% of the accounts and wait four minutes | A locker or two each, or the accounts; measured against about 60,000 credits' worth aboard |
| The AI's core takes 12% of a blow during its countdown | At full strength the head of security ended it alone in twenty seconds |
| A countdown stops only when the core is dead or flat | Critical is something it can mend |
| Raw materials are worth what SS14 says they are made of | They had been worth nothing at the cargo shuttle |
| Cult: hands-on conversion needs only one cultist, three dead, a quarter of the living, 90 s for the great circle; eyes turn red at half the crew or when the circle starts | Phones make gathering three people for each convert miserable. Red eyes give the crew something fair to act on. Numbers are mine, set from simulated rounds |
| Heretic's victims are given back alive in maintenance | Being chosen should cost a few minutes, not the round |
| Two SS14 sounds (narsie_rises, voidblink) have no licence on record; ours are synthesised | Licence |
| Growth (blob): own numbers; left to itself it spares the outer hull; heat x1.6; wins at 14% of the floor | It never copies tgstation code. Chewing to vacuum made the crew run instead of fight, and the round was over in minutes |
| Thrown things now hurt whoever they hit, by SS14's `DamageOtherOnHit` | The importer had skipped it, so spears and knives were harmless in the air |
| Power sink fills three times as fast as SS14's per watt | This station makes about 150 kW. At SS14's rate it would take half an hour; now it takes ten minutes |
| Scrambled DNA changes the face, not the ID | The same as a stolen shape: the card is what gives you away |
| Creatures count as a pack the crew stands up to, and the director waits for each event's earliest minute | SS14's own minimum of 20 minutes was being skipped, and bots ran from four snakes one at a time until everybody was dead |
| Crew shut in a room their card does not open ask the AI for the door, then break a window | The escape implant can land a traitor in a locked department, where they used to stand until the shift ended |
| Traitors hide bodies, die by their own bomb when ordered to die, and keep out of danger once done | Medics revived victims up to five times; bombs were thrown away. Behaviour only, no item numbers changed |
| Two-handed things are gripped in both hands whenever the other hand is empty and pulling nothing | SS14 has a separate press for it. On a phone that is one more button for something nobody would leave off, and without it every rifle sprayed like a one-handed one |
| The armoury was restocked from SS14's gun safes | Five real station maps hold a rifle, shotgun, submachine gun and carbine safe each; ours held four guns in all |
| Bots hold the trigger against something enormous, at the gun's own rate | They fired one and a half shots a second whatever they held, slower than any player |
| Security fetches long guns and goes together against a dragon, and questions wait until it is dealt with | One officer with a pistol each, one after another, was how every shift lost its guards |
| A space dragon can eat through a wall in ten seconds | SS14's own number. A dragon outside a sealed hull had no way in |
| Every doorway off a hall or a maintenance passage has a firelock on its step | SS14's maps carry 164 to 296 firelocks; ours had 36. A virus that jammed doors open followed by one meteor emptied the whole station and killed most of the crew in four shifts of twelve |
| Doorstep firelocks mind only lost air, not heat or pressure | With both, people were shut in rooms with a fire. The ones across the halls still react to everything, as in SS14 |
| Bare hands can force a doorstep firelock in 15 seconds, and hurt does not interrupt it | SS14 needs a crowbar, which the survival box does not hold. Being shut in an airless room with nothing to press is no fun on a phone |
| Doors jammed by the virus can be let go by the AI or by pulsing the bolt wire | They could never be shut again, by anybody |
| Loose rock chips by one point a blow with bare hands | A rock anomaly could wall somebody in for the rest of the shift |
| Walking into a crate, canister or tank for half a second shoves it one tile | SS14's crates are pushed about by whoever walks into them; a crate in a doorway could trap a person here |
| Snakes carry 30 units of venom and never make more | SS14's own numbers; the import had them refilling every second |
| With a pack of animals loose, the crew arm themselves and gather by the guards, or at the gate once the shuttle is called | Deaths in the pack tests fell from 27 to 10 over the same eight seeds. Behaviour only, no item or animal numbers changed |
| Thieves shop out of sight, wait for an empty hall before breaking a door, keep credits for a second breaker, and hide the loot in a maintenance cupboard | One search early on ended most thefts for the whole shift |
| Tapping an open locker with something in hand puts it in from any side | It closed instead when standing right above or below it |
| Nobody would run through airless Departures to a docked shuttle. Now they hold their breath and go, in a suit after 45 seconds and without one after 100 | In one shift 21 people stood and watched it leave. The same shift now sends 16 home |
| The station AI calls the shuttle when every commander is known to be dead, or 85 minutes in | SS14's AI can use the communications console. It only acts on deaths it has seen or heard of |
| Crew monitors list what each uniform is set to send, under the name on the card carried. The starting mix is SS14's: one in eight off, two alive or dead, three health, two health and place | They were props. Medics, officers looking for somebody and killers all read them, so using one gives nobody away |
| A thief who cannot find a prized item after three tries goes after the person it belongs to | The magnum, pistol and card are usually carried, not left in a drawer |
| The screen is laid out like /tg/station: bag, belt, two hands and two pockets in a bar along the bottom, health and alerts down the right, machine windows in a drawer. Drawn from scratch, no tg code or art | Asked for by the owner. The bar replaces six floating buttons, and tapping a slot does the obvious thing with whatever is in hand |
| Use, throw, stow and drop show only while something is held. The swap button is gone | Tapping the other hand already swaps. An empty-handed player sees one button by the thumb, not seven |
| Held on its side, a window takes the right part of the screen and the bar moves into what is left | Beakers and tools stay reachable while a machine is open |
| Every crew member is one of 18 characters, on top of traits and quirks: their own words for hello, orders, bad news and running away, and a line of description when you examine them | Everybody drew from one pool of lines, so nobody was anybody. The character goes by the name, never by the role, so it tells nobody who the traitor is, and people have one too |
| Two of a kind on one shift only once all 18 are taken | Three people opened with the same joke |
| They have fixed views on 24 subjects and argue about them; agreeing makes friends, and only the short-tempered mind being disagreed with | A chat was one remark and an "mm" |
| They recognise each other's turns of phrase by the rare words in them, typing mistakes and all | Otherwise "another one. Bo, is it" was answered with "meaning what" |
| They remember being patched up, hit, insulted, given something or argued with, and bring it up when you next meet | What a player does to them should matter ten minutes later |
| What each of them wants is now something they go and do, and what each is afraid of shows when it is near | Both were only ever talked about |
| Fears are told only to people they like and trust, or by the very honest | Something to find out, not a menu entry |
| Holding a finger on somebody offers Talk, with questions already addressed to them | Typing on a phone is slow, and nobody would guess what can be asked |
| Unarmed crew keep clear of rooms where something enormous was last reported and shelter in the nearest closed room, off the halls and out of crowds; the brave carry on longer | They went on working next door to a dragon and were eaten one at a time. Behaviour only |
| Once a rift is announced, everybody brave enough arms, meets next door and goes in together after about 40 seconds | Guards went in singly and died singly. SS14 announces the place, so everybody knows it. Behaviour only |
| The station AI holds a department's doors open while a rift is in it | The crew could not follow a dragon into Cargo. It is what an AI player would do |
| Bolts dropped on an open door hold it open | As in SS14 (`SharedDoorSystem.Bolts.cs`). Ours let the door close and locked it |
| Traitors whose orders are done, and anybody timid, keep out of the way behind a door while beasts are loose | 21 of 71 agents had done everything but get home, then were eaten at work. Timid crew do the same, so hiding gives nobody away |
| Fights against packs | People count what they can see on each side, weighted by what they are holding, and give ground when badly outnumbered. Guards wait for company against a swarm. Running sooner than that was tried and dropped: it only led the animals to more people |
| Frozen patients | SS14's body heat numbers are right as ported (3,000 per kg, 273.15 K, 0.1 a second), so a body from vacuum goes on taking harm for ten minutes. What changed is the care: medics finish whoever they revive and look in again while the scanner shows them below freezing |
| "Cold" is not "no air" | The crew took their own chill for a room without air and ran from good rooms. They now feel the room and the body separately (`bitter` in `sim/senses.ts`) |
| Stopping to talk | Somebody spoken to by name stops and turns, for at most 45 seconds in three minutes however many people are talking to them. Not in an emergency, and not for somebody they dislike. The same for players and crew, so it tells nobody who is a bot |
| False alarms | Told of a hole in the room they are standing in, with good air, people drop it and trust the teller less. A second-hand hole stops blocking a route after two minutes |
| Menus under a finger | A list opened by holding ignores the finger that opened it until that finger lifts. It used to choose whatever was under it |
| What a normal shift is made of | People now want things that are not theirs, notice what is gone, blame whoever they last saw there, complain, back each other, strike, settle grudges with their fists and run quizzes. Rules in `sim/mind/tide.ts`, content in `content/ours/tide.json`. None of it is on a timer or a script: every step needs a real cause, and passes on as speech people heard |
| Ordinary crew steal | Until now nearly every theft was a traitor's, so a thief was as good as unmasked. Several ordinary people a shift now help themselves to gloves, tools or a guitar, which tells nobody anything about secret orders |
| Petty theft and the law | The first time, security take the item back and give a warning. After that it is a cell |
| Brawls | Bare hands only, at most seven blows, and they stop when either is bleeding or badly hurt. Security treat it as assault. People hit with fists answer with fists |
| Strikes | Medics, security and heads do not walk out, and rescue, fire and breaches are still dealt with. A head of staff may give in at once, give in later, or sit it out |
| Answers in one tap | The Talk panel offers replies to what was just said, in gold. They are read off lines the player already received and are sent as ordinary speech |
| Shut in | People ask for a door that leads out rather than further in, and the AI opens that one. Rock that closes off a room is dug through even when it is a few steps away |
| Objectives every shift | Each department draws two or three aims and each person one, from `content/ours/board.json`, by the seed. They are measured from the state of the station, never from a script, and only pay money: they never decide who wins. One that would give away more than the crew know stays hidden until the end |
| Relations between departments | One number for each pair, moved only by things that happened: a delivery, a request ignored, thanks, a complaint. It changes who helps first and what people say, never damage or access |
| Head Office instead of the usual company | Notices come every 4 to 8 minutes from `content/ours/hq.json`. A notice never says or hints who anybody is |
| Making things | The crew look for a thing first, then make it if a machine they may use has the recipe and the material, then ask the other department. Weapons are on a list they never print |
| Get-togethers use real things | A host needs the real board, food, instrument or room, and goes on with their job if nobody comes. Emergencies end them |
| Table games have real rules | The server deals and rolls. A phone is sent its own cards and dice and nobody else's. The crew see only what a player in that chair sees. Money is moved, never made, and a test plays hands at random to prove it |
| No gravity | People walk at 65% speed and nothing floats. Drifting indoors would make a phone very hard to play |
| Prisoners | They pace, sit and grumble until their time is up. Before this they stood still |
| The "stuck" report | It called anybody who stood still for two minutes stuck, card players included. People at a get-together now have ten minutes |
- **Objectives are a tip between ordinary jobs.** They never lift a job above a score of 62, and parties, favours and crafting stop while beasts are loose. Before that, traitors fell to 24% and security died asking questions.
- **Keepsakes are things every station stocks** (a heart mug, a sombrero, a flippo lighter, a propeller hat). The first list held a guitar and soap that three people could want and nobody could get.
- **0.12.0, contraband.** Every number is SS14's (`content/ours/contraband.json` holds only what its prototypes do not say). A listing that would do nothing is not sold: `sold()` in `sim/contraband.ts` decides, and a test buys each of the others.
- **Disguises are decided on the server.** `seem()` gives the prototype a phone is told about, so the word "chameleon", "decoy" or "implant" never leaves the wearer's own phone. Somebody in a still box is not sent at all.
- **A guardian lives inside its owner** as a creature with its own body; 65% of what hurts it hurts them, and it goes home beyond six tiles. If nobody dead wants it, the game plays it.
- **Reinforcements share the caller's orders** and count as help, not as another traitor in the statistics.
- **Creature pictures** are now taken from the creature list itself when the atlas is built, and a test looks each one up.
- **No gas leak starts once the shuttle can no longer be recalled.** SS14 has no such rule. In one test shift plasma leaked at the dock ten seconds before the shuttle arrived, was sealed in with everybody and burnt fourteen of them.

## 0.13.0
- **Hold and choke are our own design**, after how SS13 plays: SS14 at this commit has only the pull and the shove. The shove uses SS14's odds (three in four fail to disarm).
- **Messages belong to the PDA and the card in it**, not to the person. Whoever carries it reads everything on it and writes as its owner. They need telecoms, and a solar flare stops them.
- **The hidden shop opens only through a PDA or an implant**, now that a PDA can be taken away.
- **The hijack beacon works on the cargo bay.** SS14 aims it at the trade station, which this game does not have.
- **The pocket assistant is a scripted helper**, not a role for a ghost.
- **Pipes are three layers that never mix** (supply, waste, plain) with devices between them, as in SS14. Pumps run at SS14's speed-up of eight. A freezer cools the room it stands in unless it is on a plain pipe.
- **A saved solo shift stays on the player's own device.** It holds everything the host knows, hidden roles included, so it is never sent anywhere. It opens only in the build that wrote it. Whatever anybody was halfway through is dropped, because unfinished actions cannot be written down.
- **The shuttle carries air tanks**, and people cut off by a breach put on what they have and go through it once the shuttle is on its way.
- **Outbreaks from the vents are answered**: security fetches rifles before going after a pack and goes together, the Captain does it if nobody else is left, everybody else shuts themselves in, and medics wait until the room is clear. Somebody caught by a creature faster than they are turns round and fights. None of the creatures' numbers were changed.

## 0.17.0: gas chambers
- **The station's air is no longer made from nothing.** The two gas miners used to fill the supply pipe directly. Now they fill two chambers, and a mixer makes 21% oxygen out of them. Cut that pipe, stop the mixer or empty a chamber and the vents run dry.
- **Pipes are drawn on the map there.** Everywhere else the builder still lays them by itself, starting from the drawn part.
- **One console for all of it.** SS14 has a player walk to every pump and filter. Those can still be worked by hand, but a phone needs one list, so each chamber opens to its own few switches. The console finds the machines by following the pipes, so repiping a chamber changes what its switches do.
- **The igniter stays on until switched off.** A burn in a full chamber needs about a minute of sparks to catch, as our fires follow SS14's rule that a small flame dies in cold gas.
- **Space doors open from the console only**, not by hand, crowbar, AI, remote or emag. Bumping one open would empty a chamber by accident.
- **Tank miners work at 400 mol a second up to 4,500 kPa.** SS14's large station miner stops at the same pressure.
- **Freezers now reach the temperature they are set to.** They stopped half a degree short, which made frezon impossible: it forms at 73.15 K and below, and that is as cold as a freezer goes.
- **Bots read the console every few minutes, put right what is out of place, and empty Mixed Waste.** A capable technician with nothing else to do runs one burn. They never open the valve to the station air.
- **Stations from the editor keep the old arrangement**, as it cannot draw pipes.

## 0.15.0: the desktop
- **It changes over by what is used, not by what the machine is.** A mouse in a window of at least 860 by 561 gets the desktop. A finger on the screen brings the thumb controls back, and the next move of the mouse returns the desktop. Settings can hold it on either. The rules are in `client/mouse.ts`; everything else asks `pc` in `client/screen.ts`.
- **One interface, two arrangements.** The same buttons, panels and messages are used. Desktop adds a column (place, clock, PDA pages, chat), all clothes along the bottom, windows moved by their titles, a list for right-click and a name under the mouse. Nothing about a phone changed.
- **Fifteen tiles tall, never more than twenty-three wide.** That matches what a desktop player of the original sees. The wheel only looks closer. Everybody's sight is still twelve tiles and is decided by the host, so a big screen learns nothing extra.
- **The keys follow the original where it has one**: W A S D, Shift to walk, X, Z, Q, E, R, F, T, and the original's letters for departments after a colon. Ctrl and click pulls; as Ctrl and W would shut the tab, the browser asks first while Ctrl is down, and C pulls too.
- **Advice is reworded, not written twice.** `forMouse` turns tap into click. A test reads the whole guide for leftovers.

## 0.14.0: the singularity and Tesla engines
- **The ring is built, the generator is not.** The yard starts with fields, emitters, accelerator, collectors and coils in place. A generator costs 4000 from cargo, so a shift has one only when somebody wants it.
- **Figures are SS14's** (`content/ours/yard.json` marks the few that are ours: how hard it pulls, how fast coils let their charge go).
- **An emitter turns to the nearest containment generator by itself.** SS14 has you rotate it.
- **The pull is a steady drag**, not SS14's shove twice a second, which felt like lag on a phone.
- **Emitters stand to the side of the ring** so nobody has to cross a beam to walk round it.
- **Loose parts are dragged and bolted down with a wrench.** What the map starts with is already bolted.
- **About one engineer in three wants to build one**, going by nerve and skill. They leave a singularity on the lowest setting, where it eats about what it is fed.
- **The singularity is drawn in code.** SS14's pictures go up to 352 pixels with 16 frames each, too much for a phone's memory.
- **Exosuits are worn.** The pilot stays in the world and the suit is held in a hidden slot, so doors, sight, pulling and speech go on working as for anybody else. Parts, steps, speeds and armour come from `content/generated/mechs.json`.
- **Somebody who passes out falls out**, so that medics can reach them.
- **SS14's own footstep and hydraulic sounds for suits are non-commercial**, so those two are synthesised here.
- **Robotics starts with sheets and two gold bars for one suit.** On SS14's maps those come from miners and a materials silo.
- **Only the Ripley is used by bots**: one scientist builds it, walks it to cargo, and whoever unloads the shuttle climbs in.
- **Bots no longer die at firelocks as they did.** One that failed to flee once was barred from trying again for 45 seconds, and thin air was reason enough to force a door into none at all. Now they keep trying, and force one only when the air they stand in is already hurting them.
- **Balance over 24 simulated shifts:** 10.5 deaths a shift and 28% of traitors finishing, against 9.3 and 31% before. That is within chance (the runs differ by about that much from one to the next), but traitors sit at the bottom of the range and creatures' venom is the biggest killer.
- **Raiders' boats are swept before use.** Kudzu once filled one, a lone operative had nowhere to stand, and the round hung. Things no longer sprout there, and nobody can be moved to a place that is not a number.
- **Three heads sign for an early launch**, as in SS14, and the shuttle leaves ten seconds after the third. Any of them can take it back until then.
- **Backgammon has no doubling cube.** Everything else follows the standard rules, for people and crew alike.
- **A door has to have its panel open before a signaller can be tied to it.** Otherwise it would be a key to everything.
- **Revenant blight is left out** because SS14 has it switched off.
- **Medics stay with somebody badly poisoned**: a pen first, then dylovene by needle, up to four doses with time between. They used to give one pen and go back to their desk.

## 0.19.0: pipes, pressure and medicine
- **The game stays under MIT.** You offered tgstation's code; using it would have put the whole game under AGPL, and you chose not to. None of it was read or copied. What SS14 has comes from SS14, and the rest below is written from what such machines do in play.
- **Pipes have five colours that cross without joining**, as layers do in SS13. A pipe has no direction to choose: it joins neighbours of its own colour, because turning pieces by finger is slow.
- **The turbine, the tank valve and glass under pressure are ours.** Figures are in `content/ours`.
- **Surgery is steps with tools, not a menu of cures.** The scalpel opens a list of what can be done, then each tap wants the next tool. Any knife, crowbar or welder will do, worse.
- **A bone breaks from one heavy blow on somebody already badly bruised**, so a scuffle never cripples. Gauze halves the trouble at once.
- **Cloning takes an honest dead body or a copy made earlier.** A copy wakes only when the old body is dead, and that body turns to ash, so nobody is ever in two places. Meat comes from the kitchen, which gives Medical a reason to ask.
- **An illness is made up each round** from signs and cures, so nobody can learn them by heart. It arrives without an announcement. Medics find it by the coughing.
- **An unread gene is only a number**, dealt afresh each round, and that number is all a client is sent.
- **Heads other than the first three may call the shuttle** once it is plain that things have gone further than those three acted on. In two of nine test shifts everybody died with nobody having called it.
- **Disposal tubes are not drawn or laid piece by piece.** The way is worked out from the station's plan, and only a hole in the floor breaks it. Laying bends by finger is slow and nobody would see them.
- **Hurt crew stop running errands for others, and somebody without a suit keeps out of an airless corridor for five minutes** instead of two. A janitor had walked into the same one three times to deliver soap.
- **Every breaker box now feeds one room.** Eleven pairs of rooms had shared a circuit because their cables touched, so a breaker could be off with the lights still on. A test guards it.
- **Traitors told to empty the accounts wait less for an empty cargo bay.** In fourteen test shifts that order succeeded 3 times in 12, against 13 of 17 for killings, and half the beacons were never switched on. The beacon itself is unchanged.
- **Longer sheltering from a dragon was tried and taken out.** Over twelve staged attacks it saved nobody: 10.9 deaths either way.
- **The Tesla feeding test now averages three stations.** One station gave anything from 1.0 to 1.85 times the power, so the old test passed by luck.
- **A changeling that keeps being killed lies still for longer each time.** One got up seventeen times beside the same fish.


## 0.20.0: things that did nothing when touched
- **The burn chamber igniter could only be worked from inside a console page, and a tap on it said "Too far away".** SS13 has a button on the wall by the glass, so now there is one for the igniter and one for the space door. A tap on the igniter or door through the glass presses the button if it is in reach, and otherwise says where it is. Both want an Engineering or Atmospherics ID, as the console does. Pressing it says whether there is anything in there to burn.
- **Two scripts looked for others like it**: one taps every kind of fixture with an empty hand, one uses every item in the hand. No fixture did nothing. Of about 3,100 items, 917 did nothing but describe themselves; most of those have no use in SS14 either, and the rest now work.
- **Anything on a wall is reached at its near edge**, so a window beside it no longer blocks the arm.
- **Every room has a light switch.** SS14 has them on some maps and SS13 in every room. The crew switch the lights back on when they notice.
- **Escape pods leave with the shuttle, full or empty,** as in SS14. Their doors ask for no card, which SS14's do: a way out most of the crew cannot open would only teach people to ignore it.
- **One thing at a time stays stuck in a person**, blade or bola, and the same button gets rid of either. SS14 allows several blades. Removal times are SS14's.
- **A tool with several ends starts on its first**, so bots, who never change it, use a drill as a screwdriver.
- **The crew watch the floor after a fall.** Bots saw a wet floor and ran at it again, up to 200 times a shift. Slipping rules are unchanged; they now walk near anything slippery for 90 seconds after going over, as a person would.
- **Creatures that keep their footing in SS14 keep it here** (`NoSlip`: carp, spiders, dragons and others). Carp had been falling over the same puddle hundreds of times a shift, which also made them easier to beat.
- **A traitor told to die a glorious death buys the minibomb early.** It was last on the list and never reached, so seven of 28 shifts had one who did everything else and then stayed alive on an empty station.
- **Crew shut in somewhere are let out by anybody with the card for it**, not only by the AI. Petty thieves follow people through doors and then could not leave; some spent half a shift there.

## 0.21.0: closer to SS13
- **Aiming at a part changes what happens, not how much it hurts.** SS14 has no body parts at this commit, and its item numbers must stay. So the total is SS14's and the effects by part are ours. Armour still covers the whole body.
- **Raised shields and hand-made things follow SS14's recipes and numbers.** A recipe is listed only if its result does something here.
- **A gun fires what was loaded.** Before this every round in a gun was its usual kind, whatever went in.
- **Splashing takes the place of a blow, at most 20 units a time.** Without a limit one bucket of acid ended every fight.
- **Hulk and telekinesis are called Green fury and Far hands**, with our own rules. SS14 has neither, and no tgstation code was read.
- **The crew rebuild furniture they notice missing**, never furniture they have not seen go.
- **Against a dragon the crew wait, then go for the rift.** Guards used to go in one at a time and die. Now they hold until the rift is announced, meet the others, and whoever has a gun shoots the rift from beyond the distance its owner will chase. Others pick up guns the dead have dropped. In twelve staged attacks (seeds 1-12) the rift broke in 5, where it was 2 before, and the dragon died in 4, where it was 3. Deaths did not change: 11.6 against 11.3.

## 0.22.0: organs, and a crew that uses what it has
- **Four organs wear out: heart, lungs, liver and eyes.** SS14 has organs but nothing here that harms them one by one, so the figures are ours, in `content/ours/medicine.json`. No tgstation code was read. Little wear passes by itself, so an ordinary scuffle never ends in surgery.
- **A stopped organ is replaced, never mended.** A new one is grown in the cloning pod from one piece of meat, or taken from somebody dead, wear and all. The pod was already there, so this adds no new machine.
- **Welding without eye cover blurs, then blinds.** Anything SS14 marks as proof against flashes counts as cover. Engineers fetch a mask.
- **Failing sight also shortens what the server sends**, to 7 tiles and then 2, so nobody can see past it by altering the page.
- **Curious doctors work the genetics console** on a monkey and may inject themselves with what they like. The two strongest genes are left to the reckless.
- **Guards fetch a riot shield against a pack.** In six staged fights against four carp each way, the guard won all six with a shield and none without.
- **People put each other out**, with an extinguisher or a bottle of water.
- **Guards open the cells when the shuttle is called.** Prisoners used to be left behind, a traitor among them.
- **Anybody shut in the AI core now asks for the door.** One had sat there for thirteen minutes without a word.
- **Making guards refuse to meet a dragon alone was tried and taken out.** Over twelve staged attacks the dragon died in 2, against 4 without it, with 12.1 dead against 11.6.
- **Reasons traitors missed the shuttle, fixed by behaviour.** Two had boarded, were cuffed in flight and used an implant that threw them back onto the station. One spent four minutes trying to reach the AI, who never boards anything and so counted as dealt with. A forgetful one forgot that the shuttle had docked while sitting in it, which could strand any forgetful crew member. Whoever guards a hijack beacon now leaves it 75 seconds before departure.
- **Livers were tuned down after a trial.** In one test shift eight people died of failed livers, because a worn liver added poison and poison wore the liver. Poison now does nothing to it until it is severe.
- **Escape pods count as leaving, for everybody.** This differs from SS14, which does not count them for a traitor's orders. Pods here go and arrive with the shuttle, so it stays as it was.
- **Failed lungs are felt as failed lungs.** Bots took "I cannot breathe" for bad air, ran out of a healthy room and died in a corridor with the surgeon behind them. With failed lungs they now lie down in Medical and wait.
- **Medical cyborgs do transplants.** The rules already let them hold an organ and fit it; only the bots declined. Bones, veins and limbs are still left to people.

## 0.23.0: pipework
- **Pipes are drawn by our own code as square-cut tubes** on the picture grid, one lane to a colour, with a collar at each bend and a cap at each open end. Each machine's stubs bend from the middle to the lane they join. The old drawing cut corners and left loose ends.
- **Machines side by side join.** In SS14 two pumps on neighbouring tiles connect. Here nothing passed between them. They now share 200 litres, which gets out if one is taken away, turned or set to another colour.
- **A machine takes the place only of the pipe it joins.** It used to cut every colour on its tile and spill what was in them. What was in the piece it replaces stays in the run.
- **The dispenser turns a machine to run along a pipe** when it was set across one, and says so. SS14 leaves that to the player, but a phone has no key for turning.
- **Gas in a pipe through a wall used to vanish** when that pipe was cut. It now stays in the run, or comes out beside the wall. Found by `tests/plumber.ts`, which does random jobs with the dispenser and counts the gas.
- **Vents and scrubbers show what they are doing**: running, off, locked out, welded or drawing everything. They always looked as if they were running. Pumps, filters and mixers light up when on; those pictures were missing.
- **Holding the mouse button on an item no longer opens its menu**; the right button does. On a slow computer the menu used to open in the middle of a drag and lock the window's title bar.
- **Vents can be welded**, in SS14's one second. Nothing crawls out of a welded one: that part is after SS13, as SS14 does not check.
- **Reinforced and shuttle glass hold any pressure**, at the owner's request and as in SS13. SS14 breaks both once the pressure across them passes 10,000 kPa, which only an overfed burn chamber reaches here. Plain glass keeps SS14's limit, and blows, bullets and blasts break reinforced glass as before.
- **Pipes, and the machines on them, hold any pressure**, also at the owner's request. They always did; bursting was on the list of things to add and has been taken off. Gas tanks still vent and burst.

## 0.24.0: things weaker than SS13
- **The dead rot** on SS14's figures (`content/ours/rot.json`): ten minutes, then 0.06 blunt and cellular damage and 0.0025 mol of ammonia for each unit of mass every second, held off by the cold, a drawer or a stasis bed. An animal gives off a share of that by our own guess, as many of ours have no mass.
- **The drawer light** uses SS14's three pictures. Green means somebody who could still be shocked awake, not that a player is at the other end: that would tell everybody who has left.
- **Tapping an open drawer with somebody in tow lays them on the tray.** SS14 drags with the mouse. Pulling a body onto one exact tile by thumb did not work, for people or for bots.
- **Weightless people drift** on a station with no gravity. Within a tile of anything solid they can hold on and move at SS14's 0.7. Someone at rest in the open gets one push off the floor, so nobody hangs there for good. Pulling something counts as a hold. SS14 lets everybody steer a little; this is closer to SS13.
- **Fire burns things.** SS14 burns little but paper and webs; what else burns, and how fast, is ours. ID cards, theft targets and the disk never do.
- **Emergency access from the bridge** opens the department doors into maintenance. All our crew carry plain maintenance access already, so it would otherwise have done nothing. Doors into the bridge and security rooms are left out.
- **The pipe dispenser's outline** is drawn by the screen from what it already knows. The server still decides.
- **The dead and the unconscious no longer force a locker open from inside.** Pushing the stick used to do it whatever state you were in, so a dead player could pop out of a drawer.
