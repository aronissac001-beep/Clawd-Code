// Overdue Station: an original layout for a crew of about 24.
// Rooms are drawn as text. Walls, lights, vents, alarms and cameras are placed by
// tools/build-map.ts, and tools/check-map.ts proves the result is playable.
export interface Room {
  id: string; name: string; dept: string; x: number; y: number; floor: string; rows?: string[];
  rects?: [number, number, number, number][]; // x0, y0, x1, y1 inclusive, for corridors
  key?: Record<string, string | string[]>; jobs?: string[]; sign?: string; rwall?: boolean; shuttle?: boolean; maint?: boolean; light?: string; open?: boolean; /** A sealed gas chamber, what it holds, and how full it starts. */ tank?: string; kpa?: number;
  put?: [string | string[], number, number][]; carpet?: string; /** Only when the room is stamped down by itself in the editor. */ stamp?: [string | string[], number, number][];
}
export const NAME = 'Overdue Station';
export const OFFSET: [number, number] = [7, 2];
export const SIZE: [number, number] = [126, 80];

/** Letters that mean the same thing in every room. */
export const KEY: Record<string, string | string[]> = {
  0: 'DisposalUnit', 9: 'MailingUnit',
  T: 'Table', R: 'TableReinforced', G: 'TableGlass', W: 'TableWood', C: 'TableCounterWood', M: 'TableCounterMetal',
  c: 'Chair', o: 'ChairOfficeDark', w: 'ChairWood', q: 'ComfyChair', s: 'StoolBar', b: 'Bed', m: 'MedicalBed', n: 'WoodenBench', k: 'WardrobeMixedFilled',
  K: 'Rack', B: 'Bookshelf', p: 'plant', f: 'FilingCabinet', t: ['Table', 'ToolboxEmergencyFilled'], z: ['TableWood', 'Paper'], e: 'ClosetEmergencyFilledRandom', x: 'ClosetFireFilled', v: 'ClosetMaintenanceFilledRandom', u: 'CrateGenericSteel',
};

const steel = 'FloorSteel', dark = 'FloorDark', white = 'FloorWhite', wood = 'FloorWood', tech = 'FloorTechMaint2', plating = 'Plating';

export const ROOMS: Room[] = [
  // ---- concourse ring
  { id: 'hallN', name: 'North Concourse', dept: 'Civilian', x: 0, y: 0, floor: steel, rects: [[20, 22, 73, 24]], put: [[['Table', 'MedkitFilled'], 43, 24], ['PottedPlant3', 20, 22], ['PottedPlant8', 73, 22], ['SteelBench', 38, 24], ['SteelBench', 39, 24], ['VendingMachineCoffee', 48, 24], ['SteelBench', 60, 24], ['StationMap', 47, 21]] },
  { id: 'hallS', name: 'South Concourse', dept: 'Civilian', x: 0, y: 0, floor: steel, rects: [[20, 42, 73, 44]], put: [[['Table', 'MedkitFilled', 'ToolboxEmergencyFilled'], 48, 44], ['PottedPlant5', 20, 44], ['PottedPlant10', 73, 44], ['SteelBench', 56, 42], ['SteelBench', 57, 42], ['VendingMachineCola', 46, 42], ['VendingMachineSnack', 47, 42], ['StationMap', 40, 45]] },
  { id: 'hallW', name: 'West Concourse', dept: 'Civilian', x: 0, y: 0, floor: steel, rects: [[20, 25, 22, 41]], put: [['PottedPlant14', 22, 36], ['StationMap', 19, 30]] },
  { id: 'hallE', name: 'East Concourse', dept: 'Civilian', x: 0, y: 0, floor: steel, rects: [[71, 25, 73, 41]], put: [['PottedPlant19', 71, 34], ['ClosetEmergencyFilledRandom', 73, 40], ['StationMap', 70, 27]] },

  // ---- service block
  { id: 'bar', name: 'The Unpaid Break', dept: 'Service', x: 24, y: 26, floor: wood, sign: 'SignBar', jobs: ['Bartender', 'Musician', 'ServiceWorker'], light: '#ffcf96', rows: [
    'p..........J',
    '..WW..WW....',
    '.wWWwwWWw..9',
    '............',
    '.s.s.s.s...0',
    'CCGCCCGCC...',
    'DO...o...V..',
    'L..........S',
  ], key: { J: 'Jukebox', D: ['TableCounterWood', 'BoozeDispenser'], O: ['TableCounterWood', 'SodaDispenser'], V: 'VendingMachineBooze', L: 'LockerBoozeFilled', S: 'Sink' } },
  { id: 'kitchen', name: 'Kitchen', dept: 'Service', x: 24, y: 35, floor: 'FloorKitchen', sign: 'SignKitchen', jobs: ['Chef'], rows: [
    'OGFSRRDV...L',
    '............',
    '..RRKNRR....',
    '............',
    '............',
    'X..MMMMMM..H',
  ], key: { O: ['TableReinforced', 'KitchenMicrowave'], G: ['TableReinforced', 'KitchenReagentGrinder'], F: 'SmartFridge', S: 'Sink', D: 'VendingMachineDinnerware', V: 'VendingMachineChefvend', L: 'ClosetChefFilled', X: 'CrateFreezer', K: ['TableReinforced', 'KitchenKnife'], N: ['TableReinforced', 'FoodBanana'], H: 'DisposalUnit' } },
  { id: 'hydro', name: 'Hydroponics', dept: 'Service', x: 37, y: 35, floor: 'FloorLaundry', sign: 'SignHydro1', jobs: ['Botanist'], rows: [
    'H..HHHHH.L',
    'H........S',
    'H..HHHH..E',
    '...HHHH..V',
    '..........',
    'HH......TB',
  ], key: { H: 'HydroponicsTray', L: 'LockerBotanistFilled', S: 'Sink', E: 'SeedExtractor', V: 'VendingMachineSeeds', B: ['Table', 'Bucket'] } },
  { id: 'theatre', name: 'Theatre', dept: 'Service', x: 37, y: 26, floor: wood, sign: 'SignTheater', jobs: ['Clown', 'Mime'], light: '#ffb9a0', rows: [
    '..........',
    '.c.c.c.c..',
    'M.........',
    'KKKKKKKKKV',
    'KKKKKKKKKL',
  ], key: { M: ['Table', 'AcousticGuitarInstrument', 'ViolinInstrument', 'SaxophoneInstrument'], K: 'CarpetPurple', V: 'VendingMachineTheater', L: 'WardrobeMixedFilled' } },
  { id: 'dorms', name: 'Dormitory', dept: 'Civilian', x: 48, y: 26, floor: wood, sign: 'SignCryo', rows: [
    'bk....0.kb',
    '..........',
    'bk......kb',
    '..........',
    'ZZ......ZZ',
  ], key: { Z: 'CryogenicSleepUnit' } },
  { id: 'library', name: 'Library', dept: 'Service', x: 48, y: 35, floor: wood, sign: 'SignLibrary', jobs: ['Librarian'], light: '#ffdca8', rows: [
    'B..BBBBBBB',
    'B.........',
    'B..HI.JW.B',
    '..wWWwWWw.',
    '..........',
    'BB.....Wo.',
  ], key: { H: ['Table', 'BookRandom', 'BookRandomStory', 'BookRandom'], I: ['Table', 'BookSpaceEncyclopedia', 'BookHowToSurvive'], J: ['Table', 'BookRandomStory', 'BookRandom', 'BookRandomStory'] } },
  { id: 'chapel', name: 'Chapel', dept: 'Service', x: 59, y: 26, floor: dark, sign: 'SignChapel', jobs: ['Chaplain'], light: '#ffd9a0', rows: [
    'L........cp',
    '...........',
    '.nn.....nn.',
    '...........',
    '.nn.....nn.',
    '...rrrrr...',
    '...rrArr...',
    'p.........B',
  ], key: { c: 'Crematorium', L: 'WardrobeChapelFilled', r: 'Carpet', A: ['Carpet', 'AltarSpaceChristian', 'Bible'] } },
  { id: 'janitor', name: "Janitor's Closet", dept: 'Service', x: 59, y: 35, floor: 'FloorSteelMini', sign: 'SignJanitor', jobs: ['Janitor'], rows: [
    'LKS.U',
    '.....',
    'D....',
    '.....',
    '.....',
    'W...O',
  ], key: { L: 'ClosetJanitorFilled', K: ['Rack', 'MopItem'], S: 'Sink', U: ['Rack', 'Bucket'], D: 'DisposalUnit', W: 'WaterTankFull', O: ['Table', 'Soap'] } },
  { id: 'tools', name: 'Tool Storage', dept: 'Civilian', x: 65, y: 35, floor: 'FloorSteelMini', sign: 'SignToolStorage', jobs: ['Passenger'], rows: [
    'YKHAF',
    '.....',
    'U....',
    '.....',
    'V....',
    'X...N',
  ], key: { Y: 'VendingMachineYouTool', K: ['Rack', 'ToolboxMechanicalFilled'], H: ['Rack', 'ToolboxElectricalFilled'], A: ['Rack', 'SheetSteel', 'SheetSteel', 'SheetGlass', 'PartRodMetal'], F: 'WeldingFuelTankFull', U: ['Table', 'FlashlightLantern', 'Welder'], V: 'VendingMachineVendomat', X: 'Autolathe', N: 'ClosetToolFilled' } },
  { id: 'maintC', name: 'Central Maintenance', dept: 'Civilian', x: 37, y: 32, floor: plating, maint: true, rows: [
    '.....................',
    'v.....u...vv.......KK',
  ], key: { K: ['Rack', 'CrowbarRed'] } },

  // ---- west: arrivals and civilians
  { id: 'arrivals', name: 'Arrivals', dept: 'Civilian', x: 5, y: 30, floor: 'FloorSteelCheckerLight', sign: 'SignArrivals', rows: [
    'p..cc.cc..VGSp',
    '..............',
    '..............',
    '..cc.TT.cc....',
    '..............',
    '..............',
    'pcc...cc..e..p',
  ], key: { V: 'VendingMachineCola', G: 'VendingMachineSnack', S: 'VendingMachineCigs' } },
  { id: 'arrivalsShuttle', name: 'Arrivals Shuttle', dept: 'Civilian', x: -4, y: 31, floor: 'FloorShuttleBlue', shuttle: true, rows: [
    'O.cc.c.',
    'P......',
    'O.cc.c.',
    '.......',
    'e.cc.c.',
  ], key: { O: 'ComputerRadar', P: 'ChairPilotSeat' } },
  { id: 'lockers', name: 'Locker Room', dept: 'Civilian', x: 10, y: 22, floor: 'FloorSteelCheckerDark', jobs: ['Passenger'], rows: [
    'kkgkkgkVG',
    '.........',
    '.........',
    '.........',
    '..nn.nn..',
    '.........',
    'kkgkkgkMM',
  ], key: { g: 'WardrobeGreyFilled', V: 'VendingMachineClothing', G: 'VendingMachineGames', M: 'Mirror' } },
  { id: 'maintW', name: 'West Maintenance', dept: 'Civilian', x: 5, y: 22, floor: plating, maint: true, rows: ['v..u', '....', '....', '....', 'K...', '....', 'x..e'] },
  { id: 'news', name: 'Newsroom', dept: 'Service', x: 5, y: 38, floor: wood, sign: 'SignNews', jobs: ['Reporter'], rows: ['fOW..f', '.o....', '......', 'zwWz..', 'WWWz..', '......', 'p..K.p'], key: { O: 'ComputerMassMedia' } },
  { id: 'law', name: 'Legal Office', dept: 'Service', x: 12, y: 38, floor: wood, sign: 'SignLawyer', jobs: ['Lawyer'], rows: ['fBBOBfL', '.......', '..WzW..', '...o...', '.......', '..q.q..', 'p.....p'], key: { O: 'ComputerCriminalRecords', L: 'ClosetLegalFilled' } },

  // ---- security
  { id: 'secLobby', name: 'Security Reception', dept: 'Security', x: 21, y: 16, floor: dark, sign: 'SignSecurity', rows: ['......f', '.oO....', 'RRR...c', '......c', 'c...90p'], key: { O: 'ComputerStationRecords' } },
  { id: 'secHall', name: 'Brig', dept: 'Security', x: 5, y: 15, floor: dark, sign: 'SignPrison', jobs: ['SecurityOfficer', 'SecurityCadet'], rows: ['...............', '...............'] },
  { id: 'cellA', name: 'Cell A', dept: 'Security', x: 5, y: 18, floor: dark, rows: ['b..t', '....', '....'], key: { t: 'toilet' } },
  { id: 'cellB', name: 'Cell B', dept: 'Security', x: 10, y: 18, floor: dark, rows: ['b..t', '....', '....'], key: { t: 'toilet' } },
  { id: 'cellC', name: 'Cell C', dept: 'Security', x: 15, y: 18, floor: dark, rows: ['b..t', '....', '....'], key: { t: 'toilet' } },
  { id: 'warden', name: "Warden's Office", dept: 'Security', x: 5, y: 9, floor: dark, sign: 'SignSecurity', jobs: ['Warden'], rows: ['LR...K', '......', 'OoR...', 'A.....', 'f.....'], key: { L: 'LockerWardenFilled', O: 'ComputerCriminalRecords', A: 'ComputerSurveillanceCameraMonitor', K: 'WeaponCapacitorRecharger' } },
  { id: 'armoury', name: 'Armoury', dept: 'Security', x: 5, y: 4, floor: 'FloorReinforced', sign: 'SignArmory', rwall: true, rows: ['LLLLHH', '......', '......', '125.34'], key: { L: 'LockerSecurityFilled', H: 'SuitStorageEVA', 1: ['Rack', 'WeaponRifleLecter', 'WeaponRifleLecter', 'MagazineRifle', 'MagazineRifle', 'MagazineRifle', 'MagazineRifle'], 2: ['Rack', 'WeaponShotgunKammerer', 'WeaponShotgunKammerer', 'BoxLethalshot', 'ClothingOuterArmorBasic', 'ClothingOuterArmorBasic'], 3: ['TableReinforced', 'WeaponCapacitorRecharger'], 4: ['Rack', 'WeaponLaserCarbine', 'WeaponLaserCarbine', 'WeaponLaserCarbine'], 5: ['Rack', 'WeaponSubMachineGunDrozd', 'WeaponSubMachineGunDrozd', 'MagazinePistolSubMachineGun', 'MagazinePistolSubMachineGun', 'MagazinePistolSubMachineGun', 'MagazinePistolSubMachineGun'] } },
  { id: 'secOffice', name: 'Security Office', dept: 'Security', x: 12, y: 9, floor: dark, sign: 'SignSecurity', jobs: ['SecurityOfficer', 'SecurityCadet'], rows: ['LLL..VDF', '........', '.omRo..O', '.oRRo..A', '........'], key: { m: ['TableReinforced', ...Array<string>(6).fill('MagazinePistol')], L: 'LockerSecurityFilled', V: 'VendingMachineSec', D: 'VendingMachineDonut', F: 'SecurityTechFab', O: 'ComputerCriminalRecords', A: 'ComputerSurveillanceCameraMonitor' } },
  { id: 'hos', name: "Head of Security's Office", dept: 'Security', x: 12, y: 4, floor: 'FloorDarkMini', sign: 'SignHead', jobs: ['HeadOfSecurity'], rows: ['LOA..p', '.o....', 'zWW...', '.q....'], key: { L: 'LockerHeadOfSecurityFilled', O: 'ComputerCriminalRecords', A: 'ComputerSurveillanceCameraMonitor' } },
  { id: 'detective', name: "Detective's Office", dept: 'Security', x: 21, y: 10, floor: wood, sign: 'SignDetective', jobs: ['Detective'], light: '#ffcf96', rows: ['LOf..fp', '.o.....', '.WzW...', '.q.....', 'p.....B'], key: { L: 'LockerDetectiveFilled', O: 'ComputerCriminalRecords' } },
  { id: 'interrogation', name: 'Interrogation', dept: 'Security', x: 21, y: 4, floor: dark, sign: 'SignInterrogation', rows: ['K......', '..c....', '..RR...', '...c...', 'f.....p'] },
  { id: 'maintNW', name: 'Security Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[5, 1, 35, 2], [29, 3, 35, 6], [29, 7, 29, 20]], put: [['ClosetMaintenanceFilledRandom', 6, 1], ['CrateGenericSteel', 13, 1], ['CrateGenericSteel', 14, 1], ['ClosetFireFilled', 20, 1], ['Rack', 31, 1], ['ClosetMaintenanceFilledRandom', 35, 1], ['ClosetMaintenanceFilledRandom', 35, 6], ['WaterTankFull', 33, 4], [['Table', 'CrowbarRed'], 35, 3]] },

  // ---- command
  { id: 'captain', name: "Captain's Quarters", dept: 'Command', x: 31, y: 8, floor: wood, sign: 'SignHead', jobs: ['Captain'], light: '#ffdca8', rows: ['bL.Cp', '.....', '.....', '.....', '..WzW', '...q.', 'f...B'], key: { L: 'LockerCaptainFilled', C: 'ComputerComms' } },
  { id: 'hop', name: "Head of Personnel's Office", dept: 'Command', x: 31, y: 16, floor: wood, sign: 'SignHead', jobs: ['HeadOfPersonnel'], rows: ['LfIO.', '..o..', '.....', 'WzW..', 'c....'], key: { L: 'LockerHeadOfPersonnelFilled', I: 'ComputerId', O: 'ComputerCargoOrders' } },
  { id: 'bridge', name: 'Bridge', dept: 'Command', x: 37, y: 8, floor: 'FloorDarkMini', sign: 'SignBridge', jobs: ['Captain'], light: '#cfe4ff', rows: [
    'ACR..IEPM.S',
    '.oo..oooo.o',
    '...........',
    '...........',
    '..RRRRRRR..',
    '..RTTRTTR..',
    'p.........p',
  ], key: { A: 'ComputerAlert', C: 'ComputerComms', R: 'TableReinforced', I: 'ComputerId', E: 'ComputerCrewMonitoring', P: 'ComputerPowerMonitoring', M: 'ComputerCriminalRecords', S: 'ComputerRadar', T: ['TableReinforced', 'Paper'] } },
  { id: 'foyer', name: 'Command Foyer', dept: 'Command', x: 37, y: 16, floor: 'FloorBlue', sign: 'SignBridge', rows: ['p.......p', '.........', '.........', '.qq...qq.', 'p.......p'] },
  { id: 'meeting', name: 'Conference Room', dept: 'Command', x: 47, y: 16, floor: wood, sign: 'SignConference', rows: ['p.oo..', '.oWWo.', '.oWzo.', '..oo..', 'V.....'], key: { V: 'WaterCooler' } },
  { id: 'vault', name: 'Vault', dept: 'Command', x: 49, y: 8, floor: 'FloorReinforced', sign: 'SignVault', rwall: true, rows: ['KKKK', '....', '....', '....', '.N..', '....', 'uuKK'], key: { N: 'NuclearBomb' } },
  { id: 'ai', name: 'AI Core', dept: 'Command', x: 37, y: 2, floor: 'FloorBlueCircuit', sign: 'SignAi', jobs: ['StationAi'], rwall: true, light: '#9cc8ff', rows: ['sU.C.C.Bs', '.........', '...RRR...', '.........', 's.......s'], key: { C: 'ComputerRoboticsControl', s: 'ResearchAndDevelopmentServer', U: 'StationAiUploadComputer', B: ['Rack', 'CrewsimovCircuitBoard', 'NTDefaultCircuitBoard', 'StationEfficiencyCircuitBoard', 'RobocopCircuitBoard', 'AntimovCircuitBoard'] } },
  { id: 'maintStore', name: 'Forgotten Storage', dept: 'Civilian', x: 47, y: 2, floor: plating, maint: true, rows: ['uuv..K', '......', '..W...', '.wW...', 'v....u'] },

  // ---- medical
  { id: 'medLobby', name: 'Medical Reception', dept: 'Medical', x: 57, y: 16, floor: white, sign: 'SignMedical', rows: ['.O.f.p', '.oG..9', '......', 'c....B', 'c....V'], key: { O: 'ComputerMedicalRecords', V: 'VendingMachineCoffee', B: 'MedicalBed' } },
  { id: 'chem', name: 'Chemistry', dept: 'Medical', x: 57, y: 8, floor: 'FloorWhiteMini', sign: 'SignChem', jobs: ['Chemist'], rows: ['DYCZ.L', '......', '......', 'H.TG..', '..GB..', '......', 'S....K'], key: { D: 'ChemDispenser', Y: ['TableGlass', 'MachineElectrolysisUnit'], Z: ['TableGlass', 'MachineCentrifuge'], C: 'ChemMaster', L: 'LockerChemistryFilled', S: 'Sink', H: ['TableGlass', 'ChemistryHotplate'], T: ['TableGlass', 'LargeBeaker', 'LargeBeaker', 'Beaker', 'Syringe', 'Syringe', 'ClothingEyesGlassesChemical'], B: ['TableGlass', 'KitchenReagentGrinder'] } },
  { id: 'medbay', name: 'Medbay', dept: 'Medical', x: 64, y: 14, floor: white, sign: 'SignMedical', jobs: ['MedicalDoctor', 'Paramedic', 'MedicalIntern'], rows: [
    'm...LLPF.V.',
    '...........',
    'm.........Y',
    '...DGK.....',
    'm..........',
    '........R.M',
    'mXX.0...E.M',
  ], key: { L: 'LockerMedicalFilled', P: 'LockerParamedicFilled', F: 'SmartFridge', V: 'VendingMachineMedical', Y: 'CryoPod', K: ['TableGlass', 'MedkitFilled', 'HandheldHealthAnalyzer', 'Defibrillator'], D: ['TableGlass', 'MedkitBurnFilled', 'MedkitBruteFilled', 'MedkitToxinFilled', 'Bloodpack', 'Syringe'], M: 'MedicalScanner', E: 'ComputerCrewMonitoring', X: 'StasisBed', R: 'RollerBedOpen' } },
  { id: 'surgery', name: 'Surgery', dept: 'Medical', x: 64, y: 8, floor: 'FloorWhiteMini', sign: 'SignSurgery', rows: ['LGT..S', '......', '...O..', '......', '.X....'], key: { L: 'LockerMedicineFilled', S: 'Sink', O: 'OperatingTable', X: 'StasisBed', T: ['TableGlass', 'Scalpel', 'Retractor', 'Hemostat', 'Cautery', 'Saw'] } },
  { id: 'morgue', name: 'Morgue', dept: 'Medical', x: 71, y: 8, floor: 'FloorFreezer', sign: 'SignMorgue', light: '#bcd8ff', rows: ['D.DD', '....', 'D.DD', '....', '...B'], key: { D: 'Morgue', B: 'BoxBodyBag' } },
  { id: 'psych', name: 'Therapy Room', dept: 'Medical', x: 76, y: 8, floor: wood, sign: 'SignPsychology', jobs: ['Psychologist'], light: '#ffdca8', rows: ['pBBf.p', '......', 'WzW...', '.q....', '...bq.', '......', '.....p'] },
  { id: 'cmo', name: "Chief Medical Officer's Office", dept: 'Medical', x: 76, y: 16, floor: 'FloorWhiteMini', sign: 'SignHead', jobs: ['ChiefMedicalOfficer'], rows: ['LO.Mfp', '.o....', '......', '..GGG.', 'p..o..'], key: { L: 'LockerChiefMedicalOfficerFilled', O: 'ComputerCrewMonitoring', M: 'ComputerMedicalRecords' } },
  { id: 'genetics', name: 'Genetics', dept: 'Medical', x: 86, y: 5, floor: 'FloorWhiteMini', sign: 'SignCloning', rows: ['PC.DM.', '......', '......', 'Y....R', 'L.GN.S'], key: { N: ['TableGlass', 'MonkeyCubeBox'], P: 'CloningPod', C: 'ComputerCloningConsole', D: 'ComputerDna', M: 'MedicalScanner', L: 'LockerMedicineFilled', S: 'Sink', R: 'ClosetRadiationSuitFilled', Y: ['CrateFreezer', 'FoodMeat', 'FoodMeat', 'FoodMeat', 'FoodMeat', 'FoodMeat'] } },
  { id: 'virology', name: 'Virology', dept: 'Medical', x: 86, y: 11, floor: 'FloorWhiteMini', sign: 'SignVirology', rows: ['VG..KS', '......', '.X..X.', '......', 'L....F'], key: { V: 'Vaccinator', G: ['TableGlass', 'BoxMouthSwab', 'BoxSterileMask'], K: ['TableGlass', 'DiseaseSwab', 'DiseaseSwab', 'DiseaseSwab', 'ClothingMaskSterile', 'ClothingMaskSterile', 'Syringe'], S: 'Sink', X: 'MedicalBed', L: 'LockerMedicalFilled', F: 'WaterCooler' } },
  { id: 'maintMed', name: 'Medical Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[54, 5, 84, 6], [54, 7, 55, 20], [83, 7, 84, 18]], put: [['ClosetMaintenanceFilledRandom', 57, 5], ['CrateMedical', 63, 5], ['ClosetEmergencyFilledRandom', 70, 5], ['Rack', 77, 5], ['CrateGenericSteel', 84, 5], ['ClosetFireFilled', 54, 14], ['ClosetMaintenanceFilledRandom', 84, 15]] },

  // ---- science
  { id: 'rnd', name: 'Research and Development', dept: 'Science', x: 75, y: 22, floor: white, sign: 'SignRND', jobs: ['Scientist', 'ResearchAssistant'], rows: ['PC.GGG.L.', '.........', '..o......', '..RGGR...', '.........', '.........', 'LS.GG..OK'], key: { S: ['Rack', 'SheetSteel', 'SheetGlass', 'SheetPlastic10', 'SheetPlasma'], P: 'Protolathe', C: 'CircuitImprinter', L: 'LockerScienceFilled', O: 'ComputerResearchAndDevelopment', R: 'TableGlass' } },
  { id: 'rd', name: "Research Director's Office", dept: 'Science', x: 85, y: 22, floor: 'FloorDarkMini', sign: 'SignHead', jobs: ['ResearchDirector'], rows: ['LORf..p', '.oo....', '.......', '.......', '..GGG..', '...o...', 'p.....B'], key: { L: 'LockerResearchDirectorFilled', O: 'ComputerResearchAndDevelopment', R: 'ComputerRoboticsControl' } },
  { id: 'sciHall', name: 'Science Lobby', dept: 'Science', x: 75, y: 30, floor: white, sign: 'SignScience', rows: ['p...p', '.....', '.....', '.....', '.....', '.....', 'c9.0V'], key: { V: 'WaterCooler' } },
  { id: 'robotics', name: 'Robotics', dept: 'Science', x: 81, y: 30, floor: 'FloorSteelMini', sign: 'SignRobo', jobs: ['Scientist', 'Borg'], rows: ['FF.TKN.VG.B', '...........', '...........', '...........', '..LT...B...', '..TT......M', 'S........RE'], key: { L: ['Table', 'SheetSteel', 'SheetSteel', 'SheetGlass', 'SheetGlass', 'IngotGold1', 'IngotGold1'], R: ['Rack', 'SheetSteel', 'SheetSteel', 'SheetGlass', 'SheetGlass', 'SheetPlastic10', 'PartRodMetal10', 'PowerCellMedium'], N: ['Table', 'PositronicBrain', 'Flash', 'Flash', 'CableApcStack10'], M: ['Rack', 'SheetSteel', 'SheetSteel', 'SheetGlass', 'SheetPlastic10'], F: 'ExosuitFabricator', K: ['Table', 'ToolboxElectricalFilled'], V: 'VendingMachineRobotics', G: 'PowerCellRecharger', B: 'BorgCharger', S: 'WardrobeScienceFilled', E: 'CrateGenericSteel' } },
  { id: 'anomaly', name: 'Anomaly Lab', dept: 'Science', x: 75, y: 38, floor: 'FloorDark', sign: 'SignAnomaly', jobs: ['Scientist'], light: '#d8c4ff', rows: ['V......V', '........', '...A....', '........', 'P......P', '........', 'CoGT.e.R'], key: { T: ['TableReinforced', 'WeaponPistolCHIMP', 'WeaponPistolCHIMP', 'AnomalyScanner'], V: 'MachineAnomalyVessel', A: 'MachineArtifactAnalyzer', P: 'MachineAPE', C: 'ComputerAnalysisConsole', R: 'ClosetRadiationSuitFilled' } },
  { id: 'server', name: 'Research Servers', dept: 'Science', x: 84, y: 38, floor: 'FloorGreenCircuit', sign: 'SignServer', light: '#b8ffd0', rows: ['S.S.S.SS', '........', 'S..S..S.', '........', 'S..S..S.', '........', 'Co....KK'], key: { S: 'ResearchAndDevelopmentServer', C: 'ComputerResearchAndDevelopment' } },
  { id: 'maintSci', name: 'Science Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[83, 19, 94, 20], [93, 21, 94, 57]], put: [['ClosetMaintenanceFilledRandom', 88, 19], ['CrateGenericSteel', 94, 19], [['Rack', 'SheetGlass10', 'PartRodMetal10', 'Welder'], 94, 28], ['ClosetEmergencyFilledRandom', 94, 33], ['CrateGenericSteel', 94, 41], ['ClosetMaintenanceFilledRandom', 94, 46], ['ClosetFireFilled', 94, 53]] },
  { id: 'podE', name: 'Escape Pod', dept: 'Civilian', x: 96, y: 29, floor: 'FloorShuttleWhite', shuttle: true, rows: ['cce', '...', 'ccO'], key: { O: 'ComputerRadar' } },

  // ---- engineering
  { id: 'engLobby', name: 'Engineering Reception', dept: 'Engineering', x: 52, y: 46, floor: steel, sign: 'SignEngineering', rows: ['p.....V', '.......', '.......', '..RRR..', 'c9.o..c'], key: { V: 'VendingMachineCoffee' } },
  { id: 'engBay', name: 'Engineering Bay', dept: 'Engineering', x: 60, y: 46, floor: 'FloorSteelMini', sign: 'SignEngineering', jobs: ['StationEngineer', 'TechnicalAssistant'], rows: [
    'LLLLL5...EWVFX',
    '..............',
    '..............',
    '...RABR.......',
    '...RCDR.......',
    '..............',
    'O............0',
    'P............u',
    '....12..34eHHu',
  ], key: { L: 'LockerEngineerFilled', E: 'LockerElectricalSuppliesFilled', W: 'LockerWeldingSuppliesFilled', V: 'VendingMachineEngivend', F: 'WeldingFuelTankFull', X: 'Autolathe', 5: 'VendingMachineTankDispenserEngineering', A: ['TableReinforced', 'ToolboxElectricalFilled'], B: ['TableReinforced', 'Multitool'], C: ['TableReinforced', 'SheetSteel', 'SheetSteel'], D: ['TableReinforced', 'CableApcStack'], O: 'ComputerAlert', P: 'ComputerPowerMonitoring', 1: ['Rack', 'SheetSteel', 'SheetSteel', 'SheetSteel', 'PartRodMetal', 'PartRodMetal'], 2: ['Rack', 'SheetGlass', 'SheetGlass', 'SheetRGlass'], 3: ['Rack', 'SheetPlasteel', 'CableHVStack', 'CableMVStack', 'CableApcStack'], H: 'SuitStorageEngi', 4: ['Rack', 'ClothingHandsGlovesColorYellow', 'Welder', 'Welder', 'FloorTileItemSteel'] } },
  { id: 'ce', name: "Chief Engineer's Office", dept: 'Engineering', x: 52, y: 52, floor: 'FloorDarkMini', sign: 'SignHead', jobs: ['ChiefEngineer'], rows: ['LOA.f.p', '.oo....', '.......', '..WzW..', 'p......'], key: { L: 'LockerChiefEngineerFilled', O: 'ComputerAlert', A: 'ComputerPowerMonitoring' } },
  { id: 'telecoms', name: 'Telecommunications', dept: 'Engineering', x: 52, y: 58, floor: 'FloorGreenCircuit', sign: 'SignTelecomms', rwall: true, light: '#b8ffd0', rows: ['A.....B', '.......', '.C.D..E', '.......', 'F..G..H', '.......'], key: { A: 'TelecomServerFilledCommon', B: 'TelecomServerFilledCargo', C: 'TelecomServerFilledEngineering', D: 'TelecomServerFilledMedical', E: 'TelecomServerFilledScience', F: 'TelecomServerFilledSecurity', G: 'TelecomServerFilledService', H: 'TelecomServerFilledCommand' } },
  { id: 'atmos', name: 'Atmospherics', dept: 'Engineering', x: 60, y: 56, floor: 'FloorSteelMini', sign: 'SignAtmos', jobs: ['AtmosphericTechnician'], rows: [
    'LLM5....x..RKR',
    '..............',
    '..............',
    'A.O.N.C.P.Z...',
    '..............',
    'A.O.N.C.P.Z...',
    '..............',
    'Q.............',
    'SS.........HHe',
  ], rects: [[52, 65, 81, 70], [48, 69, 51, 70], [82, 69, 84, 70]], stamp: [['GasMinerNitrogenStation', 63, 64], ['GasMinerOxygenStation', 65, 64], ['GasOutletInjector', 67, 64]],
  put: [['ComputerChambers', 57, 65], ['ComputerChambers', 79, 65], ['ButtonIgniter', 79, 71], ['ButtonChamberDoor', 85, 71], ['StorageCanister', 53, 65], ['StorageCanister', 54, 65], ['ClosetFireFilled', 76, 65], ['GasMixer', 55, 70], ['GasValve', 54, 67], ['GasPort', 51, 69], ['GasVolumePump', 50, 69], ['GasVolumePump', 50, 70], ['GasVolumePump', 80, 70], ['GasVolumePump', 84, 70],
    ...[76, 72, 68, 64].map((x): [string, number, number] => ['GasFilterFlipped', x, 66]), ...[52, 58, 62, 66, 70, 74, 78].flatMap((x): [string, number, number][] => [['GasPort', x, 70], ['GasVolumePump', x, 69]])],
  key: { 5: 'VendingMachineTankDispenserEngineering', L: 'LockerAtmosphericsFilled', M: 'ComputerAtmosMonitoring', A: 'AirCanister', O: 'OxygenCanister', N: 'NitrogenCanister', C: 'CarbonDioxideCanister', P: 'PlasmaCanister', Z: 'NitrousOxideCanister', Q: ['Rack', 'RPD', 'RPD'], S: 'PortableScrubber', H: 'SpaceHeater', K: ['TableReinforced', 'GasAnalyzer'] } },
  // The chambers, behind glass along the south wall. Waste comes in from the east, and each filter takes out the gas its chamber is for.
  { id: 'tankCold', name: 'Cold Reaction Chamber', dept: 'Engineering', x: 48, y: 72, floor: 'FloorReinforced', rwall: true, tank: 'Cold', light: '#a8d8ff', rows: ['I.F', '.V.', 'F..'], key: { I: 'GasOutletInjector', V: 'GasPassiveVent', F: 'GasThermoMachineFreezer' } },
  ...([['tankN2', 'Nitrogen', 'Nitrogen', 52, 4500, '#ffb0a8', ['...', 'V.V', '.M.'], 'GasMinerNitrogenStationLarge'], ['tankO2', 'Oxygen', 'Oxygen', 56, 4500, '#a8c8ff', ['...', 'V.V', '.M.'], 'GasMinerOxygenStationLarge'], ['tankMix', 'Mixed Waste', 'Mix', 60, 0, '#e8e8d0'], ['tankCO2', 'Carbon Dioxide', 'CarbonDioxide', 64, 2000, '#d0d0d0'], ['tankN2O', 'Nitrous Oxide', 'NitrousOxide', 68, 2000, '#ffd0d0'], ['tankTrit', 'Tritium', 'Tritium', 72, 0, '#b8ffb0'], ['tankPlasma', 'Plasma', 'Plasma', 76, 3000, '#e0a8ff']] as [string, string, string, number, number, string, string[]?, string?][])
    .map(([id, name, tank, x, kpa, light, rows, miner]): Room => ({ id, name: `${name} Chamber`, dept: 'Engineering', x, y: 72, floor: 'FloorReinforced', rwall: true, tank, kpa, light, rows: rows ?? ['...', 'I.V', '...'], key: { I: 'GasOutletInjector', V: 'GasPassiveVent', ...(miner && { M: miner }) } })),
  { id: 'tankBurn', name: 'Burn Chamber', dept: 'Engineering', x: 80, y: 72, floor: 'FloorReinforced', rwall: true, tank: 'Burn', light: '#ffc890', rows: ['.....', 'I.F.V', '....V'], key: { I: 'GasOutletInjector', V: 'GasPassiveVent', F: 'ChamberIgniter' } },
  // Whatever the burn chamber makes can be let through here, and out into space.
  { id: 'turbine', name: 'Turbine Room', dept: 'Engineering', x: 86, y: 69, floor: 'FloorReinforced', sign: 'SignAtmos', rwall: true, light: '#ffe0b0', rows: ['R...K', '.....', '.....', '.....', '..T..', '.....'], key: { T: 'GasTurbine', R: ['Rack', 'RPD', 'Wrench'], K: 'ClosetFireFilled' } },
  { id: 'turbineOut', name: 'Turbine Exhaust', dept: 'Engineering', x: 92, y: 73, floor: 'Lattice', open: true, rows: ['V'], key: { V: 'GasPassiveVent' } },
  { id: 'smes', name: 'Power Storage', dept: 'Engineering', x: 75, y: 46, floor: 'FloorSteelMini', sign: 'SignElectrical', rows: ['S.S.S.S', '.......', '.......', 'O......', 'o......', '.......', '.......', '......P', 'B.B...G'], key: { P: ['Rack', 'SheetPlasma', 'SheetPlasma'], S: 'SMESBasic', B: 'SubstationBasic', O: 'ComputerPowerMonitoring', G: 'PortableGeneratorPacman' } },
  { id: 'gravity', name: 'Gravity Generator', dept: 'Engineering', x: 75, y: 56, floor: 'FloorGreenCircuit', sign: 'SignGravity', rwall: true, light: '#b8ffd0', rows: ['.......', '.......', '.......', '...G...', '.......', '.......', 'K.....K'], key: { G: 'GravityGeneratorMini' } },
  { id: 'engine', name: 'Engine Room', dept: 'Engineering', x: 83, y: 46, floor: 'FloorReinforced', sign: 'SignEngine', rwall: true, rows: ['RR.....e.', '.........', '..AAAAA..', '..AAAAA..', '..AACAA..', '.........', '.........', '.........', '.F.......', '.........', '......KK.'], key: { R: 'ClosetRadiationSuitFilled', A: 'AmeShielding', C: 'AmeController', F: 'CrateEngineering', K: ['Rack', 'AmeJar'] } },
  { id: 'crystalCtl', name: 'Crystal Control', dept: 'Engineering', x: 96, y: 46, floor: 'FloorSteelMini', sign: 'SignEngine', rwall: true, rows: ['RR.e', '....', '....', 'o..O', '..oC', '....', '..oS', '....', '....', 'K...', 'N..U'], key: { R: 'ClosetRadiationSuitFilled', C: 'ComputerCrystal', S: 'ComputerSolarControl', O: 'ComputerPowerMonitoring', K: ['Rack', 'GeigerCounter', 'GeigerCounter', 'Wrench'], N: 'NitrogenCanister', U: 'NitrousOxideCanister' } },
  { id: 'crystal', name: 'Crystal Chamber', dept: 'Engineering', x: 101, y: 46, floor: 'FloorReinforced', sign: 'SignElectrical', rwall: true, light: '#ffe9b0', rows: ['.......', '.Q.Q...', '.......', 'Z...Z..', '.......', 'E.X...E', '.......', 'Z...Z..', '.......', '.Q.Q...', '.......'], key: { X: 'Crystal', Q: 'RadiationCollector', Z: 'GasThermoMachineFreezer', E: 'Emitter' } },
  { id: 'solarLock', name: 'Solar Airlock', dept: 'Engineering', x: 96, y: 58, floor: plating, rows: ['..', '..'], key: {} },
  { id: 'solar', name: 'Solar Array', dept: 'Engineering', x: 99, y: 58, floor: 'Lattice', open: true, rows: ['...............', '...............', '.SSSSSSSSSSSSS.', '...............', '...............', '.SSSSSSSSSSSSS.', '...............', '...............'], key: { S: 'SolarPanel' } },
  { id: 'yardLock', name: 'Yard Airlock', dept: 'Engineering', x: 96, y: 43, floor: plating, rows: ['...', '...'], key: {} },
  // The ring is nine across with nothing under the middle of it but a gangway, since whatever is held there eats the deck.
  { id: 'yard', name: 'Engine Yard', dept: 'Engineering', x: 0, y: 0, floor: 'Lattice', open: true, rects: [[96, 40, 99, 41], [99, 35, 99, 39], [100, 32, 116, 34], [100, 42, 116, 44], [100, 35, 105, 41], [113, 35, 116, 41], [106, 38, 109, 38]], put: [['Emitter', 103, 34], ['RadiationCollector', 107, 32], ['RadiationCollector', 111, 32], ['Emitter', 115, 34], ['ContainmentFieldGenerator', 105, 34], ['ContainmentFieldGenerator', 113, 34], ['TeslaCoil', 114, 36], ['TeslaCoil', 109, 33], ['TeslaCoil', 109, 43], ['ParticleAcceleratorEmitterPort', 103, 37], ['ParticleAcceleratorEndCap', 100, 38], ['ParticleAcceleratorFuelChamber', 101, 38], ['ParticleAcceleratorPowerBox', 102, 38], ['ParticleAcceleratorEmitterFore', 103, 38], ['TeslaGroundingRod', 115, 38], ['ParticleAcceleratorControlBox', 101, 39], ['ParticleAcceleratorEmitterStarboard', 103, 39], ['TeslaCoil', 114, 40], ['ContainmentFieldGenerator', 105, 42], ['ContainmentFieldGenerator', 113, 42], ['Emitter', 103, 42], ['RadiationCollector', 107, 44], ['RadiationCollector', 111, 44], ['Emitter', 115, 42]] },
  { id: 'maintE', name: 'Engineering Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[83, 58, 94, 59], [83, 60, 84, 67]], put: [['ClosetMaintenanceFilledRandom', 90, 59], ['CrateEngineering', 94, 59], ['CrateGenericSteel', 84, 67], [['Rack', 'SheetSteel10', 'CableApcStack', 'Wirecutter'], 84, 65], ['ClosetMaintenanceFilledRandom', 84, 63], ['WeldingFuelTankFull', 84, 61]] },
  { id: 'maintEvac', name: 'Evac Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[49, 46, 50, 67]], put: [['ClosetEmergencyFilledRandom', 50, 53], ['CrateGenericSteel', 49, 62], ['ClosetMaintenanceFilledRandom', 49, 67]] },

  // ---- south: evacuation and cargo
  { id: 'evac', name: 'Evacuation Lounge', dept: 'Civilian', x: 33, y: 46, floor: 'FloorSteelCheckerLight', sign: 'SignEscapePods', rows: [
    'p....V.S.....ep',
    '...............',
    '...............',
    '..ccc.....ccc..',
    '..TTT..O..TTT..',
    '..ccc.....ccc..',
    '...............',
    '...............',
    'p5.....x..0...p',
  ], key: { 5: 'VendingMachineTankDispenserEVA', V: 'VendingMachineCoffee', S: 'VendingMachineSnack', O: 'ComputerEmergencyShuttle' } },
  { id: 'cargoLobby', name: 'Cargo Reception', dept: 'Cargo', x: 24, y: 46, floor: steel, sign: 'SignCargo', rows: ['p......p', '........', '...RRRRR', '....o...', '...O...f', 'p..C.T..'], key: { O: 'ComputerCargoOrders', C: 'ComputerCargoBounty' } },
  { id: 'cargo', name: 'Cargo Bay', dept: 'Cargo', x: 9, y: 46, floor: 'FloorSteelMini', sign: 'SignCargoDock', jobs: ['CargoTechnician'], rows: [
    'VDK.9.ABE...N.',
    '..............',
    '..............',
    '...uu...uu....',
    '...uu...uu....',
    '..............',
    '..............',
    '...uu...uu....',
    '..............',
    '..............',
    'KK....K..YZ...',
  ], key: { V: 'VendingMachineCargoDrobe', D: 'Autolathe', A: 'ComputerCargoOrders', B: 'ComputerCargoBounty', E: 'ComputerShuttleCargo', N: 'CargoMailTeleporter', Z: 'Recycler', Y: 'DisposalOutlet' } },
  { id: 'qm', name: "Quartermaster's Office", dept: 'Cargo', x: 24, y: 53, floor: wood, sign: 'SignHead', jobs: ['Quartermaster'], rows: ['LOB.f..p', '.oo.....', '........', '...WzW..', '....o...', 'p......B'], key: { L: 'LockerQuarterMasterFilled', O: 'ComputerCargoOrders', B: 'ComputerCargoBounty' } },
  { id: 'salvage', name: 'Salvage', dept: 'Cargo', x: 9, y: 58, floor: 'FloorSteelMini', sign: 'SignSalvage', jobs: ['SalvageSpecialist'], rows: ['LLL..OKK', '........', '........', 'M.......', 'u....ZPS'], key: { L: 'LockerSalvageSpecialistFilled', O: 'ComputerRadar', M: 'SalvageMagnet', Z: ['Rack', 'OreBag', 'OreBag', 'MiningDrill'], S: 'SuitStorageSalv', P: 'OreProcessor' } },
  { id: 'salvageLock', name: 'Salvage Airlock', dept: 'Cargo', x: 11, y: 64, floor: plating, rows: ['...', '...'], key: {} },
  { id: 'maintSW', name: 'Cargo Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[6, 46, 7, 63]], put: [['ClosetMaintenanceFilledRandom', 6, 48], ['CrateGenericSteel', 7, 50], [['Rack', 'SheetGlass10', 'PartRodMetal10', 'Welder'], 7, 57], ['ClosetEmergencyFilledRandom', 6, 63]] },
  { id: 'maintS', name: 'South Maintenance', dept: 'Civilian', x: 0, y: 0, floor: plating, maint: true, rects: [[18, 58, 22, 61], [23, 60, 31, 61]], put: [['ClosetMaintenanceFilledRandom', 22, 58], ['CrateGenericSteel', 27, 61], ['ClosetMaintenanceFilledRandom', 31, 61], ['WaterTankFull', 31, 60]] },
  { id: 'podW', name: 'Escape Pod', dept: 'Civilian', x: 2, y: 54, floor: 'FloorShuttleWhite', shuttle: true, rows: ['ecc', '...', 'Occ'], key: { O: 'ComputerRadar' } },
];

export const DOORS: [string, number, number][] = [
  // public
  ['AirlockGlass', 30, 25], ['AirlockGlass', 23, 29], ['AirlockGlass', 41, 25], ['AirlockGlass', 52, 25], ['AirlockGlass', 52, 41], ['AirlockGlass', 64, 25], ['AirlockGlass', 70, 30],
  ['AirlockGlass', 67, 41], ['AirlockGlass', 70, 38], ['AirlockGlass', 19, 32], ['AirlockGlass', 19, 34], ['AirlockGlass', 19, 25], ['AirlockGlass', 24, 21], ['AirlockGlass', 59, 21], ['AirlockGlass', 55, 45],
  ['AirlockGlass', 37, 45], ['AirlockGlass', 43, 45], ['AirlockGlass', 27, 45], ['Airlock', 8, 37],
  // service
  ['AirlockKitchenGlassLocked', 34, 34], ['AirlockKitchenGlassLocked', 26, 41], ['AirlockKitchenLocked', 36, 38], ['AirlockHydroGlassLocked', 41, 41], ['AirlockJanitorLocked', 61, 41], ['AirlockLawyerLocked', 19, 41],
  ['AirlockMaintBarLocked', 36, 32], ['AirlockMaintHydroLocked', 39, 34], ['AirlockMaintTheatreLocked', 43, 31], ['AirlockMaintLocked', 52, 31], ['AirlockMaintLocked', 50, 34], ['AirlockMaintChapelLocked', 58, 32], ['AirlockMaintLocked', 64, 38],
  // west
  ['AirlockMaintLocked', 9, 25], ['AirlockMaintLocked', 7, 29], ['AirlockMaintLocked', 6, 45], ['AirlockGlassShuttle', 3, 32], ['AirlockGlassShuttle', 3, 34], ['AirlockGlassShuttle', 4, 32], ['AirlockGlassShuttle', 4, 34],
  // security
  ['AirlockSecurityGlassLocked', 20, 16], ['AirlockBrigGlassLocked', 6, 17], ['AirlockBrigGlassLocked', 11, 17], ['AirlockBrigGlassLocked', 16, 17], ['AirlockSecurityLocked', 8, 14], ['AirlockArmoryLocked', 8, 8], ['AirlockSecurityGlassLocked', 15, 14],
  ['AirlockHeadOfSecurityLocked', 15, 8], ['AirlockDetectiveLocked', 24, 15], ['AirlockSecurityLocked', 24, 9], ['AirlockMaintSecLocked', 24, 3], ['AirlockMaintDetectiveLocked', 28, 12], ['AirlockMaintLocked', 29, 21],
  // command
  ['AirlockCaptainLocked', 36, 11], ['AirlockMaintCaptainLocked', 30, 11], ['AirlockHeadOfPersonnelLocked', 33, 21], ['AirlockHeadOfPersonnelLocked', 36, 18], ['AirlockMaintHOPLocked', 30, 18], ['AirlockCommandGlassLocked', 41, 21], ['AirlockCommandGlassLocked', 41, 15],
  ['AirlockVaultLocked', 48, 11], ['AirlockCommandLocked', 46, 18], ['AirlockCommandLocked', 50, 21], ['HighSecCommandLocked', 41, 7], ['AirlockMaintLocked', 53, 5],
  // medical
  ['AirlockMedicalGlassLocked', 63, 18], ['AirlockMedicalGlassLocked', 69, 21], ['AirlockChemistryGlassLocked', 59, 15], ['AirlockMaintChemLocked', 56, 12], ['AirlockMedicalGlassLocked', 66, 13], ['AirlockMedicalMorgueLocked', 72, 13], ['AirlockMaintMedLocked', 72, 7],
  ['AirlockChiefMedicalOfficerLocked', 75, 18], ['AirlockMedicalLocked', 75, 14], ['AirlockMaintMedLocked', 82, 11], ['AirlockMedicalGlassLocked', 85, 7], ['AirlockMedicalGlassLocked', 85, 13], ['AirlockMaintLocked', 55, 21],
  // science
  ['AirlockScienceGlassLocked', 74, 25], ['AirlockScienceGlassLocked', 77, 29], ['AirlockMaintRnDLocked', 83, 21], ['AirlockResearchDirectorLocked', 84, 25], ['AirlockMaintRnDLocked', 92, 25], ['AirlockGlass', 74, 33], ['AirlockScienceGlassLocked', 80, 33], ['AirlockScienceGlassLocked', 77, 37],
  ['AirlockScienceLocked', 87, 37], ['AirlockMaintRnDLocked', 92, 33], ['AirlockScienceLocked', 83, 41], ['AirlockExternalGlassShuttleEscape', 95, 30],
  // engineering
  ['AirlockEngineeringGlassLocked', 59, 48], ['AirlockEngineeringGlassLocked', 66, 45], ['AirlockMaintLocked', 51, 48], ['AirlockAtmosphericsGlassLocked', 66, 55], ['AirlockAtmosphericsGlassLocked', 85, 70], ['AirlockEngineeringLocked', 74, 50], ['AirlockChiefEngineerLocked', 59, 54], ['AirlockChiefEngineerLocked', 55, 57], ['AirlockMaintEngiLocked', 51, 60],
  ['AirlockMaintAtmoLocked', 51, 66], ['AirlockMaintAtmoLocked', 82, 66], ['BlastDoor', 61, 75], ['BlastDoor', 82, 75], ['AirlockEngineeringGlassLocked', 82, 50], ['AirlockEngineeringLocked', 92, 51], ['AirlockEngineeringLocked', 95, 51], ['AirlockEngineeringLocked', 100, 47], ['AirlockExternalLocked', 98, 45], ['AirlockExternalLocked', 99, 43], ['AirlockExternalLocked', 95, 58], ['AirlockExternalLocked', 98, 58], ['AirlockEngineeringLocked', 78, 55], ['AirlockMaintEngiLocked', 82, 58], ['AirlockMaintLocked', 49, 45],
  // south
  ['AirlockMaintLocked', 48, 50], ['AirlockExternalGlassLocked', 36, 55], ['AirlockExternalGlassLocked', 44, 55], ['AirlockCargoGlassLocked', 23, 49], ['AirlockCargoGlassLocked', 20, 45], ['AirlockMaintCargoLocked', 8, 52], ['AirlockExternalGlassLocked', 5, 51], ['AirlockQuartermasterLocked', 23, 55], ['AirlockMaintCargoLocked', 20, 57],
  ['AirlockSalvageLocked', 13, 57], ['AirlockMaintSalvageLocked', 17, 60], ['AirlockMaintSalvageLocked', 8, 60], ['AirlockExternalLocked', 12, 63], ['AirlockExternalLocked', 12, 66], ['AirlockExternalGlassShuttleEscape', 5, 55],
];

/** Walls replaced with reinforced glass: x0, y0, x1, y1. */
export const WINDOWS: [number, number, number, number][] = [
  [26, 25, 28, 25], [32, 25, 34, 25], [23, 27, 23, 27], [23, 31, 23, 31], [38, 41, 39, 41], [43, 41, 45, 41], [28, 41, 32, 41], [54, 41, 56, 41], [66, 25, 67, 25], [61, 25, 62, 25],
  [19, 31, 19, 31], [19, 35, 19, 35], [21, 21, 22, 21], [61, 21, 62, 21], [65, 21, 67, 21], [71, 21, 73, 21], [74, 23, 74, 23], [74, 31, 74, 31], [74, 35, 74, 35],
  [38, 21, 39, 21], [43, 21, 44, 21], [39, 15, 39, 15], [43, 15, 43, 15], [38, 45, 39, 45], [41, 45, 41, 45], [34, 45, 35, 45], [45, 45, 46, 45], [25, 45, 25, 45], [29, 45, 30, 45], [53, 45, 53, 45], [57, 45, 57, 45], [62, 45, 64, 45], [68, 45, 71, 45],
  [38, 55, 42, 55], [34, 55, 34, 55], [46, 55, 46, 55], [4, 30, 4, 30], [4, 36, 4, 36], [59, 47, 59, 47], [59, 49, 59, 49], [82, 48, 82, 48], [100, 49, 100, 53], [82, 52, 82, 52], [79, 37, 79, 37], [75, 37, 75, 37], [80, 32, 80, 32], [80, 34, 80, 34],
  [57, 15, 57, 15], [61, 15, 61, 15], [63, 17, 63, 17], [63, 19, 63, 19], [23, 48, 23, 48], [23, 50, 23, 50], [-5, 32, -5, 34], [99, 30, 99, 30], [1, 55, 1, 55],
  [49, 71, 50, 71], [48, 71, 48, 71], [52, 71, 54, 71], [56, 71, 58, 71], [60, 71, 62, 71], [64, 71, 66, 71], [68, 71, 70, 71], [72, 71, 74, 71], [76, 71, 78, 71], [80, 71, 84, 71],
];

/** Pipe laid by hand in atmospherics, x0, y0, x1, y1, which kind, and which way a machine there faces. Kinds cross without mixing: air 8, waste 16, grey 32, amber 64. */
const AIR = 8, FOUL = 16, GAS = 32, HOT = 64, S = 0, N = 1, E = 2, O = 3, still = 0;
export const PIPES: [number, number, number, number, number, number?][] = [
  // Nitrogen from behind and oxygen from the side into the mixer, and on into the station's air.
  [54, 71, 54, 73, GAS], [55, 71, 55, 71, GAS], [56, 70, 56, 73, AIR], [55, 70, 55, 70, still, N], [55, 66, 55, 69, AIR],
  // The gas line, and the pump that lets each chamber into it past a port for canisters.
  [51, 68, 80, 68, GAS], [51, 69, 51, 69, GAS], ...[52, 58, 62, 66, 70, 74, 78].flatMap((x): [number, number, number, number, number, number?][] => [[x, 70, x, 73, GAS], [x, 69, x, 69, still, N]]),
  // Out of the line: a valve into the station's own air, and a pump into each reaction chamber.
  [54, 67, 54, 67, still, N], [54, 66, 54, 66, AIR], [80, 69, 80, 69, GAS], [80, 70, 80, 70, still, S], [80, 71, 80, 73, GAS], [50, 69, 50, 69, still, O], [48, 69, 49, 69, GAS], [48, 70, 48, 72, GAS],
  // Waste, from the east. What nothing has a use for ends up with the mixed waste.
  [84, 71, 84, 73, FOUL], [84, 70, 84, 70, still, N], [80, 69, 84, 69, FOUL], [80, 66, 80, 68, FOUL], [61, 66, 79, 66, FOUL], ...[76, 72, 68, 64].flatMap((x): [number, number, number, number, number, number?][] => [[x, 66, x, 66, still, E], [x, 67, x, 73, FOUL]]), [60, 66, 60, 73, FOUL],
  // From the burn chamber through the turbine, and out.
  [84, 74, 87, 74, HOT], [87, 73, 87, 73, HOT], [88, 73, 88, 73, still, E], [89, 73, 92, 73, HOT],
  [49, 70, 49, 73, FOUL], [50, 70, 50, 70, still, E], [51, 70, 53, 70, FOUL], [53, 69, 57, 69, FOUL], [57, 67, 57, 68, FOUL], [58, 67, 59, 67, FOUL],
];

/** Crew slots for a full station. Bots will fill what people leave open. */
export const ID = 'overdue';
/** Firelocks across the concourse. */
export const LOCKS: [number, number, number, number][] = [[32, 22, 32, 24], [45, 22, 45, 24], [58, 22, 58, 24], [32, 42, 32, 44], [49, 42, 49, 44], [61, 42, 61, 44], [20, 25, 22, 25], [71, 25, 73, 25], [20, 41, 22, 41], [71, 41, 73, 41], [20, 33, 22, 33], [71, 36, 73, 36]];
