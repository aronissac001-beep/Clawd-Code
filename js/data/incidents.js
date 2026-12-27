// Incidents (doc 9.1, 9.3, 9.7, 9.8, 9.10). OWNER H. Schema C12 is in js/game/threat/incidents.js;
// data fields per C11 (js/data/schema.js). The code half of each incident (plan, start, tick, end)
// registers by id in js/game/threat/* (horde.js, thieves.js, beasts.js, reavers.js, sappers.js,
// rift.js, breach.js, minors.js, disasters.js, visitors.js).
//   cat      major | minor | disaster | visitor | boon (discovery: never scheduled)
//   pts      { min, mult }: a hostile incident's share of the threat budget (percent); no pts: nothing
//            hostile comes (a disaster, a visitor, a boon)
//   warnH    the incident's own warning lead in hours (majors use their storyteller's lead; 0: none)
//   X 2.7 balance: the wanderer weight 5 -> 8 and cooldown 8 -> 6 days (Hamlet needs 5 colonists by day 25);
//            reaver_raid weight 9 -> 6, pts { min 150 -> 110, mult 100 -> 85 } (the first warbands at Hamlet
//            wiped 6-9 colonist holds, and reavers were half the late majors); manhunters pts mult 80 -> 55
//            (a day-65 pack was 14 boars against 17 colonists: 10 dead in an hour, with no light or
//            Hearth shot to help as against the Hollow).
//   arrive   day | dusk | night | any (the arrival hour, balance.js THREAT.arriveH)
//   src      the rule that brings it (EMBERCROWN-CITY.md 1.5; INCIDENT_SRCS in js/game/threat/incidents.js): the arrivals
//            planner's sources ladder, deep, wild, waves, razing, figure, road, liege, world; the sim's own rules
//            fire, mood, taint (the hold's tainted land), wet, air, mining, climate, stores, hearth, dig, sky (events2.js SIM_RULES, st.v >= 2); retired: no
//            source brings it any more (the night hordes, husks and Rift; rows kept so old saves load)
//   cast     { role: selector } (9.10, js/game/threat/cast.js), chosen at the Omen and saved
//   after    aftermath ids a major may leave (9.10, js/game/threat/aftermath.js)
// Stage 1b runs only hollow_horde; the rest run from Stage 2 (the people stage, F's stage2()).
// The letter texts sit below as `text` rows (kind 'text', ids inc_*); G may move them to
// js/data/text/incidents.js unchanged.
export const DATA = {
  incident: [
    // ---- Majors (9.3) ----
    { id: 'hollow_horde', cat: 'major', src: 'retired', minTier: 'camp', seasons: 'TBAD', weight: 10, cooldownD: 3, pts: { min: 40, mult: 100 }, warnH: [12, 24],
      arrive: 'night', tags: ['hollow'], cast: { prey: 'wounded' }, after: ['blight_scar'], letter: 'inc_hollow_horde' },
    { id: 'thieves', cat: 'major', src: 'ladder', minTier: 'camp', seasons: 'TBAD', weight: 6, cooldownD: 8, pts: { min: 50, mult: 70 }, warnH: [8, 16],
      arrive: 'day', tags: ['thief'], cast: { mark: 'bestCrafter:smithing' }, after: ['stolen_heirloom'], letter: 'inc_thieves' },
    { id: 'manhunters', cat: 'major', src: 'ladder', minTier: 'camp', seasons: 'TBA', weight: 5, cooldownD: 10, pts: { min: 50, mult: 55 }, warnH: [8, 16],
      arrive: 'any', tags: ['beast'], letter: 'inc_manhunters' },
    { id: 'reaver_raid', cat: 'major', src: 'ladder', minTier: 'hamlet', seasons: 'TBAD', weight: 6, cooldownD: 6, pts: { min: 110, mult: 85 }, warnH: [12, 24],
      arrive: 'day', tags: ['reaver'], cast: { hunted: 'captainSlayer', kin: 'newest' }, after: ['captive', 'wreckage'], letter: 'inc_reaver_raid' },
    { id: 'sapper_raid', cat: 'major', src: 'ladder', minTier: 'village', seasons: 'TBAD', weight: 6, cooldownD: 8, pts: { min: 150, mult: 100 }, warnH: [12, 24],
      arrive: 'night', tags: ['sapper'], after: ['captive'], letter: 'inc_sapper_raid' },
    { id: 'hollow_rift', cat: 'major', src: 'retired', minTier: 'village', seasons: 'TBAD', weight: 5, cooldownD: 15, pts: { min: 200, mult: 90 }, warnH: [12, 24],
      arrive: 'night', tags: ['rift'], after: ['blight_scar'], letter: 'inc_hollow_rift' },
    { id: 'deep_breach', cat: 'major', src: 'deep', minTier: 'camp', seasons: 'TBAD', weight: 5, cooldownD: 12, pts: { min: 150, mult: 100 }, warnH: [12, 24],
      arrive: 'night', tags: ['breach'], cast: { prey: 'wounded' }, after: ['blight_scar'], letter: 'inc_deep_breach' },
    { id: 'siege', cat: 'major', src: 'ladder', minTier: 'hold', seasons: 'TBA', weight: 0, cooldownD: 20, pts: { min: 600, mult: 120 }, warnH: [24, 36],
      arrive: 'day', tags: ['siege', 'reaver'], after: ['siege_camp'], letter: 'inc_siege' },
    // ---- Z3.1: the deep (D > 1 only: events2.js DEEP_LOGIC requires an opened cavern; entries in raidplan.js) ----
    // a pack of an opened cavern's life comes out of its deep passages (cause Opened cavern; the pack by cavern)
    { id: 'cavern_pack', cat: 'minor', src: 'deep', minTier: 'camp', seasons: 'TBAD', weight: 5, cooldownD: 6, pts: { min: 40, mult: 30 }, warnH: [6, 10],
      arrive: 'any', tags: ['beast'], letter: 'inc_cavern_pack' },
    // the Lamplost: half their visits trade, half are thieves' raids (2.10); both up the Mere's passage once it is open
    { id: 'lamplost_thieves', cat: 'minor', src: 'deep', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 10, pts: { min: 40, mult: 30 }, warnH: [6, 10],
      arrive: 'day', tags: ['thief'], letter: 'inc_lamplost_thieves' },
    { id: 'lamplost_trade', cat: 'visitor', src: 'deep', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 10, warnH: [0, 0], arrive: 'day', letter: 'inc_lamplost_trade' },
    // ---- Minor threats ----
    { id: 'lone_husks', cat: 'minor', src: 'retired', minTier: 'camp', seasons: 'TBAD', weight: 6, cooldownD: 3, pts: { min: 20, mult: 25 }, warnH: [3, 6],
      arrive: 'night', tags: ['hollow'], letter: 'inc_lone_husks' },
    { id: 'lone_thief', cat: 'minor', src: 'ladder', minTier: 'camp', seasons: 'TBAD', weight: 5, cooldownD: 4, pts: { min: 25, mult: 15 }, warnH: [2, 4],
      arrive: 'day', tags: ['thief'], letter: 'inc_lone_thief' },
    { id: 'wolf_pair', cat: 'minor', src: 'wild', minTier: 'camp', seasons: 'TBAD', weight: 4, cooldownD: 5, pts: { min: 50, mult: 25 }, warnH: [3, 6],
      arrive: 'any', tags: ['beast'], letter: 'inc_wolf_pair' },
    { id: 'brawl', cat: 'minor', src: 'mood', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 6, warnH: [0, 0], arrive: 'any', cast: { pair: 'rivalPair' }, letter: 'inc_brawl' },
    { id: 'hollow_whisper', cat: 'minor', src: 'taint', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 8, warnH: [0, 0], arrive: 'night', cast: { dreamer: 'lowestMood' }, letter: 'inc_hollow_whisper' },
    // ---- Disasters (9.7) ----
    { id: 'fire', cat: 'disaster', src: 'fire', minTier: 'camp', seasons: 'BA', weight: 1, cooldownD: 16, warnH: [0, 0], arrive: 'any', tags: ['fire'], letter: 'inc_fire' },
    { id: 'blight_surge', cat: 'disaster', src: 'wet', minTier: 'camp', seasons: 'A', weight: 4, cooldownD: 10, warnH: [24, 24], arrive: 'dusk', tags: ['blight'], letter: 'inc_blight_surge' },
    { id: 'crop_blight', cat: 'disaster', src: 'wet', minTier: 'camp', seasons: 'TB', weight: 3, cooldownD: 10, warnH: [0, 0], arrive: 'day', tags: ['blight'], letter: 'inc_crop_blight' },
    { id: 'grey_cough', cat: 'disaster', src: 'air', minTier: 'camp', seasons: 'TBAD', weight: 2, cooldownD: 20, warnH: [0, 0], arrive: 'any', letter: 'inc_grey_cough' },
    { id: 'deep_tremor', cat: 'disaster', src: 'mining', minTier: 'village', seasons: 'TBAD', weight: 2, cooldownD: 12, warnH: [6, 6], arrive: 'any', letter: 'inc_deep_tremor' },
    { id: 'cold_snap', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'AD', weight: 3, cooldownD: 12, warnH: [24, 24], arrive: 'night', tags: ['cold'], letter: 'inc_cold_snap' },
    { id: 'drought', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'B', weight: 3, cooldownD: 15, warnH: [24, 24], arrive: 'day', letter: 'inc_drought' },
    { id: 'flood', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'T', weight: 3, cooldownD: 15, warnH: [12, 12], arrive: 'any', letter: 'inc_flood' },
    { id: 'vermin', cat: 'disaster', src: 'stores', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 10, warnH: [0, 0], arrive: 'night', tags: ['vermin'], letter: 'inc_vermin' },
    { id: 'ember_gutter', cat: 'disaster', src: 'retired', minTier: 'camp', seasons: 'TBAD', weight: 1, cooldownD: 20, warnH: [0, 0], arrive: 'night', letter: 'inc_ember_gutter' },
    // ---- Visitors (9.8; traders and envoys are K's colony/trade.js) ----
    { id: 'wanderer', cat: 'visitor', src: 'figure', minTier: 'camp', seasons: 'TBAD', weight: 8, cooldownD: 6, warnH: [0, 0], arrive: 'day', letter: 'inc_wanderer' },
    { id: 'migrants', cat: 'visitor', src: 'waves', minTier: 'hamlet', seasons: 'TB', weight: 3, cooldownD: 12, warnH: [0, 0], arrive: 'day', letter: 'inc_migrants' },
    { id: 'refugees', cat: 'visitor', src: 'razing', minTier: 'hamlet', seasons: 'TBAD', weight: 2, cooldownD: 20, warnH: [0, 0], arrive: 'day', letter: 'inc_refugees' },
    // ---- Boons ----
    { id: 'herd_passing', cat: 'boon', src: 'wild', minTier: 'camp', seasons: 'TBA', weight: 3, cooldownD: 20, warnH: [0, 0], arrive: 'day', letter: 'inc_herd_passing' },
    { id: 'lost_cache', cat: 'boon', src: 'dig', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 10, warnH: [0, 0], arrive: 'day', letter: 'inc_lost_cache' },
    { id: 'starfall', cat: 'boon', src: 'sky', minTier: 'village', seasons: 'TBAD', weight: 1, cooldownD: 30, warnH: [0, 0], arrive: 'night', letter: 'inc_starfall' },
    // ---- W6.5 (EMBERCROWN-WORLD.md 5 P3 row 20; F26): fifteen incidents of the world. Each one happens only in a hold of a
    // world (s.realm) and only while its live cause holds: the cause and its effect are js/game/threat/incidents.js
    // W6_CAUSES (checked at scheduling and again at arrival), and the letter ends with the cause line inc_why_<id>.
    // A realm-less hold never draws them, so its storyteller draws exactly as before (the legacy-hash rule, 12.1).
    { id: 'ash_fall', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 12, warnH: [0, 0], arrive: 'day', tags: ['fire'], letter: 'inc_ash_fall' },
    { id: 'valley_fog', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'TAD', weight: 3, cooldownD: 8, warnH: [0, 0], arrive: 'night', letter: 'inc_valley_fog' },
    { id: 'cavern_mist', cat: 'minor', src: 'deep', minTier: 'camp', seasons: 'TBAD', weight: 2, cooldownD: 10, warnH: [0, 0], arrive: 'any', letter: 'inc_cavern_mist' },
    { id: 'foul_air_pocket', cat: 'disaster', src: 'air', minTier: 'camp', seasons: 'TBAD', weight: 3, cooldownD: 10, warnH: [0, 0], arrive: 'any', letter: 'inc_foul_air_pocket' },
    { id: 'mere_surge', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'TA', weight: 2, cooldownD: 15, warnH: [0, 0], arrive: 'any', letter: 'inc_mere_surge' },
    { id: 'aurora', cat: 'boon', src: 'sky', minTier: 'camp', seasons: 'AD', weight: 2, cooldownD: 20, warnH: [0, 0], arrive: 'night', letter: 'inc_aurora' },
    { id: 'heat_wave', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'B', weight: 3, cooldownD: 15, warnH: [0, 0], arrive: 'day', tags: ['fire'], letter: 'inc_heat_wave' },
    { id: 'hailstorm', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'TBA', weight: 3, cooldownD: 10, warnH: [0, 0], arrive: 'any', letter: 'inc_hailstorm' },
    { id: 'migration_herd', cat: 'boon', src: 'wild', minTier: 'camp', seasons: 'TA', weight: 3, cooldownD: 20, warnH: [0, 0], arrive: 'day', letter: 'inc_migration_herd' },
    { id: 'comet_omen', cat: 'boon', src: 'sky', minTier: 'camp', seasons: 'TBAD', weight: 1, cooldownD: 40, warnH: [0, 0], arrive: 'night', letter: 'inc_comet_omen' },
    { id: 'tremor_swarm', cat: 'disaster', src: 'mining', minTier: 'hamlet', seasons: 'TBAD', weight: 2, cooldownD: 20, warnH: [0, 0], arrive: 'any', letter: 'inc_tremor_swarm' },
    { id: 'locust_year', cat: 'disaster', src: 'climate', minTier: 'camp', seasons: 'B', weight: 2, cooldownD: 40, warnH: [0, 0], arrive: 'day', tags: ['vermin'], letter: 'inc_locust_year' },
    { id: 'minstrel_troupe', cat: 'visitor', src: 'road', minTier: 'hamlet', seasons: 'TBA', weight: 3, cooldownD: 20, warnH: [0, 0], arrive: 'dusk', letter: 'inc_minstrel_troupe' },
    { id: 'crown_tax', cat: 'visitor', src: 'liege', minTier: 'hamlet', seasons: 'A', weight: 4, cooldownD: 40, warnH: [0, 0], arrive: 'day', letter: 'inc_crown_tax' },
    { id: 'envoy_dispute', cat: 'minor', src: 'world', minTier: 'hamlet', seasons: 'TBAD', weight: 2, cooldownD: 20, warnH: [0, 0], arrive: 'day', letter: 'inc_envoy_dispute' },
  ],
  text: [
    // ---- W6.5: the letters of the world's incidents (inc_<id>) and their cause lines (inc_why_<id>[_<key>], F26) ----
    { id: 'inc_ash_fall', text: 'Grey ash is falling over the hold. The crops will slow until it stops, and the air tastes of cinders.' },
    { id: 'inc_why_ash_fall_land', text: 'The cinder country around us breathes ash whenever the deep fire stirs.' },
    { id: 'inc_why_ash_fall_wind', text: 'The wind is carrying ash from the burning country to the {side}.', vars: ['side'] },
    { id: 'inc_valley_fog', text: 'A thick fog has filled the valley. Work outside will be slow, and sound carries strangely.' },
    { id: 'inc_why_valley_fog', text: 'Cold air settles over the wet ground of {land} at night, and the mist rises from it.', vars: ['land'] },
    { id: 'inc_cavern_mist', text: 'A warm mist is rising in {cavern}. Those working below come up damp and uneasy.', vars: ['cavern'] },
    { id: 'inc_why_cavern_mist', text: 'Since we opened {cavern}, its breath has found our tunnels.', vars: ['cavern'] },
    { id: 'inc_foul_air_pocket', text: 'A pick broke into a pocket of foul air {depth}. Keep flames away until it clears.', vars: ['depth'] },
    { id: 'inc_foul_air_nose', text: '{name} smelled it first and called the diggers back.', vars: ['name'] },
    { id: 'inc_why_foul_air_pocket', text: 'The deeper we dig, the older the air we let out.' },
    { id: 'inc_mere_surge', text: 'The river is rising fast. The land along it will flood for a day or so.' },
    { id: 'inc_why_mere_surge', text: 'Rain on the high ground feeds the river that comes in from the {side}.', vars: ['side'] },
    { id: 'inc_aurora', text: 'Green and violet fire is moving across the northern sky. Nobody in the hold wants to go to bed.' },
    { id: 'inc_why_aurora', text: 'On cold, clear nights in {land} the sky sometimes burns like this.', vars: ['land'] },
    { id: 'inc_heat_wave', text: 'A heat wave has settled on the hold. Crops wilt and tempers fray; shade and water will help.' },
    { id: 'inc_why_heat_wave', text: 'High summer in {land} brings days like these.', vars: ['land'] },
    { id: 'inc_hailstorm', text: 'Hail the size of walnuts is beating down on the fields. Some of the crop is lost.' },
    { id: 'inc_why_hailstorm', text: 'The storm from the {side} carried ice in its belly.', vars: ['side'] },
    { id: 'inc_migration_herd', text: 'A great herd of {kind} is moving through the land to the {edge}.', vars: ['kind', 'edge'] },
    { id: 'inc_why_migration_herd', text: 'The {kind} of {land} move to new grazing every {season}.', vars: ['kind', 'land', 'season'] },
    { id: 'inc_comet_omen', text: 'A comet hangs over the hold with a tail like a torn banner. Some say it is a blessing; others will not look at it.' },
    { id: 'inc_why_comet_omen', text: 'Folk read it as a sign of the news from the world: {news}.', vars: ['news'] },
    { id: 'inc_tremor_swarm', text: 'Tremor after tremor runs through the rock. Weak ground in the tunnels may give way.' },
    { id: 'inc_why_tremor_swarm', text: 'The rock under {land} is restless, and our tunnels reach down into it.', vars: ['land'] },
    { id: 'inc_locust_year', text: 'Locusts came down on the fields in a humming cloud and left bare stalks behind.' },
    { id: 'inc_why_locust_year', text: 'A dry year in {land} lets the swarms grow.', vars: ['land'] },
    { id: 'inc_minstrel_troupe', text: 'A troupe of wandering players stopped for the night and played until the fires burned low.' },
    { id: 'inc_why_minstrel_troupe', text: 'They walk the road between the hold and {place}.', vars: ['place'] },
    { id: 'inc_crown_tax', text: 'A clerk of {liege} came with two guards and counted out the yearly tithe: {coins} coins.', vars: ['liege', 'coins'] },
    { id: 'inc_crown_tax_empty', text: 'A clerk of {liege} came for the yearly tithe and found our coffers empty. The liege will hear of it.', vars: ['liege'] },
    { id: 'inc_why_crown_tax', text: 'The hold owes a tithe to {liege} each harvest.', vars: ['liege'] },
    { id: 'inc_envoy_dispute', text: 'Envoys of {a} and {b} met under our roof and came to shouting. Each left thinking we favoured the other.', vars: ['a', 'b'] },
    { id: 'inc_why_envoy_dispute', text: '{a} and {b} are at war, and both pass through our land.', vars: ['a', 'b'] },
    { id: 'inc_thieves', text: 'Small figures watch the stores from the {edge} woods. Gutterkin thieves will come for our goods in {hours} hours.', vars: ['edge', 'hours'] },
    { id: 'inc_manhunters', text: 'Something has maddened the beasts to the {edge}. A pack will hunt us in {hours} hours.', vars: ['edge', 'hours'] },
    { id: 'inc_reaver_raid', text: 'Ashfang banners on the {edge} road. A reaver warband reaches the hold in {hours} hours.', vars: ['edge', 'hours'] },
    { id: 'inc_hollow_rift', text: 'The grey land to the {edge} is tearing open. A Hollow Rift will wake in {hours} hours.', vars: ['edge', 'hours'] },
    { id: 'inc_deep_breach', text: 'Cold air breathes up from the deepest tunnel. Something will climb up from below in {hours} hours.', vars: ['hours'] },
    { id: 'inc_cavern_pack', text: 'Things are stirring in the deep passages. A pack of cavern beasts will come up in {hours} hours.', vars: ['hours'] },
    { id: 'inc_lamplost_thieves', text: 'Lantern light bobs in the Mere passage. Lamplost scavengers will come for our stores in {hours} hours.', vars: ['hours'] },
    { id: 'inc_lamplost_trade', text: 'Pale folk with lanterns came up from the Mere and left {goods} for the hold, asking only for news of the sky.', vars: ['goods'] },
    { id: 'inc_lone_husks', text: 'A few Husks drift in from the {edge} in {hours} hours.', vars: ['edge', 'hours'] },
    { id: 'inc_lone_thief', text: 'A Gutterkin sneak was seen to the {edge}. Watch the stores.', vars: ['edge'] },
    { id: 'inc_wolf_pair', text: 'Hungry wolves are circling to the {edge}.', vars: ['edge'] },
    { id: 'inc_brawl', text: '{a} and {b} came to blows. Neither will say who threw the first punch.', vars: ['a', 'b'] },
    { id: 'inc_hollow_whisper', text: '{name} woke screaming. A voice in the dark knew their name.', vars: ['name'] },
    { id: 'inc_fire', text: 'Fire! Flames have caught {where}.', vars: ['where'] },
    { id: 'inc_blight_surge', text: 'The grey stirs at the {edge} edge. By dusk tomorrow the blight will surge toward us.', vars: ['edge'] },
    { id: 'inc_crop_blight', text: 'A grey rot is in the fields. Harvest what you can before it spreads.' },
    { id: 'inc_grey_cough', text: '{name} has a dry, grey cough. It may spread through shared rooms.', vars: ['name'] },
    { id: 'inc_deep_tremor', text: 'The ground shudders. Weak rock in the tunnels may fall within {hours} hours.', vars: ['hours'] },
    { id: 'inc_cold_snap', text: 'The wind turns bitter. A cold snap is coming, and it will last for days.' },
    { id: 'inc_drought', text: 'No rain is coming. A drought will slow the crops and dry the timber.' },
    { id: 'inc_flood', text: 'The river swells. Low ground by the water will flood in {hours} hours.', vars: ['hours'] },
    { id: 'inc_flood_now', text: 'The river is over its banks. The low ground by the water is flooding, for a day or so.' },
    { id: 'inc_vermin', text: 'Rats got into the stores in the night. Some of the food is spoiled.' },
    { id: 'inc_ember_gutter', text: 'The fire guttered in the night and drank deep of its fuel.' },   // retired (v0.6.2)
    { id: 'inc_wanderer', text: '{name} has come out of the wilds and asks to join the hold.', vars: ['name'] },
    { id: 'inc_migrants', text: 'A group of {n} travellers ask for a place in the hold.', vars: ['n'] },
    { id: 'inc_refugees', text: '{n} wounded refugees beg for shelter. Their pursuers may follow.', vars: ['n'] },
    { id: 'inc_herd_passing', text: 'A herd of deer is crossing the land. Good hunting.' },
    { id: 'inc_lost_cache', text: 'A lost caravan crate was found by the {edge} road.', vars: ['edge'] },
    { id: 'inc_starfall', text: 'A star fell in the night and struck the earth near the hold.' },
    { id: 'inc_captive', text: 'The {name} was taken alive: a {story}. What will we do with them?', vars: ['name', 'story'] },
    { id: 'inc_heirloom', text: 'The thieves carried off {item}. Word says their camp lies past the {edge} hills.', vars: ['item', 'edge'] },
    { id: 'inc_heros_memory', text: '{name} was a master of their craft. Raise a statue within 10 days, or they will be forgotten.', vars: ['name'] },
    { id: 'nem_made', text: '{nemesis} escaped. It will remember {target}.', vars: ['nemesis', 'target'] },
    { id: 'nem_slain', text: '{nemesis} is dead at last, felled by {killer}.', vars: ['nemesis', 'killer'] },
    { id: 'nem_epithet_scar', variants: ['the Scarred', 'Burnt-Hide', 'the Cut-Eye', 'Old Wound'] },
    { id: 'nem_epithet_ear', variants: ['with the Split Ear', 'the Torn', 'Half-Ear'] },
    { id: 'nem_epithet_ash', variants: ['the Ash-Marked', 'Cinder-Back', 'the Smoking'] },
    { id: 'nem_title', variants: ['Bane of the Hold', 'the Widowmaker', 'Gate-Breaker'] },
    { id: 'nem_hound_name', variants: ['The Grey Alpha', 'Old Grin', 'The Long Hound'] },
    { id: 'nem_hollow_name', variants: ['The Pale Warden', 'The Unsleeping', 'The Hollow Reeve'] },
  ],
};
