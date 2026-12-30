// Ports Space Station 14 data (MIT) into typed JSON for the simulation.
//   node tools/import-ss14/main.ts <path to space-station-14>
// It imports only what content/import.json asks for, follows references from
// there (containers, vending stock, job gear), and reports what it skipped.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Prototypes, readFluent } from './yaml.ts';
import type { Raw } from './yaml.ts';
import type { FillTable, JobDef, Proto, SpriteLayer } from '../../sim/content.ts';

const src = process.argv[2] ?? process.env.SS14_DIR;
if (!src) { console.error('usage: node tools/import-ss14/main.ts <space-station-14 checkout>'); process.exit(1); }
const root = new URL('../../', import.meta.url).pathname;
const want = JSON.parse(readFileSync(join(root, 'content/import.json'), 'utf8'));
const brand = JSON.parse(readFileSync(join(root, 'content/ours/branding.json'), 'utf8'));

const P = new Prototypes(join(src, 'Resources/Prototypes'));
const L = readFluent(join(src, 'Resources/Locale/en-US'));
const warnings: string[] = [];
const skippedComponents = new Map<string, number>();

const rebrand = (s: unknown) => {
  let t = typeof s === 'string' ? s : '';
  for (const [a, b] of brand.replace) t = t.split(a).join(b);
  return t.replace(/\\([[\]])/g, '$1').replace(/\b([Aa]) (?=Undersigned)/g, '$1n ');
};

// ---- entity component translators -----------------------------------------
// One entry per SS14 component we understand. Anything else is counted and skipped.
/** Creatures by the makers' own names, and those the table being read would let out. */
const animal: Record<string, string> = Object.fromEntries(Object.entries(want.beasts as Record<string, string>).map(([k, v]) => [v, k])); Object.assign(animal, want.alias); let herd: [string, number][] = [], penned = false;
const queue: string[] = [], plantsWanted = new Set<string>();
const need = (id: string) => { if (id && !out[id] && !queue.includes(id)) queue.push(id); return id; };

type Translate = (c: Raw, p: Partial<Proto>, e: Raw) => void;
const translators: Record<string, Translate> = {
  Item: (c, p) => { p.item = { size: c.size ?? 'Small', shape: boxes(c.shape), heldPrefix: c.heldPrefix, sprite: c.sprite }; },
  Clothing: (c, p) => {
    const slots = [c.slots ?? []].flat().map((s: string) => slotAlias[s.toLowerCase()] ?? s.toLowerCase());
    p.clothing = { slots, sprite: c.sprite, quickEquip: c.quickEquip ?? true, prefix: c.equippedPrefix, state: c.equippedState, visuals: c.clothingVisuals };
  },
  Storage: (c, p) => { p.storage = { grid: boxes(c.grid) ?? [[0, 0, 3, 1]], maxSize: c.maxItemSize, whitelistTags: c.whitelist?.tags, whitelistComps: c.whitelist?.components, blacklistTags: c.blacklist?.tags }; },
  Tool: (c, p) => { p.tool = c.qualities ?? []; },
  MeleeWeapon: (c, p) => { p.melee = { damage: hurt(c.damage), rate: c.attackRate ?? 1, range: c.range, angle: c.angle, heavyRate: c.heavyRateModifier, heavyDamage: c.heavyDamageBaseModifier, heavyStamina: c.heavyStaminaCost, stamina: c.bluntStaminaDamageFactor, sound: soundOf(c.soundHit), swing: soundOf(c.soundSwing) }; },
  // ---- damage, protection and medicine
  Destructible: (c, p, e) => {
    const all = (c.thresholds ?? []).map((t: Raw) => ({ n: Number(t.trigger?.damage ?? NaN), b: (t.behaviors ?? []) as Raw[] })).filter((t: Raw) => t.n > 0 && t.b.length).sort((a: Raw, b: Raw) => a.n - b.n);
    if (!all.length) return;
    const end = all.find((t: Raw) => t.b.some((b: Raw) => /DoActs|ChangeConstructionNode|SpawnEntities|PlaySound/.test(b.$type)) && !t.b.some((b: Raw) => /EjectVendor/.test(b.$type))) ?? all[0];
    const drops: { id: string; min: number; max: number }[] = []; let becomes: string | undefined, sound: string | undefined;
    for (const b of end.b as Raw[]) {
      if (b.$type === 'SpawnEntitiesBehavior') for (const [id, n] of Object.entries(b.spawn ?? {}) as [string, Raw][]) if (P.get('entity', id) && !/Broken$/.test(id)) drops.push({ id: need(id), min: n.min ?? 1, max: n.max ?? 1 });
      if (b.$type === 'ChangeConstructionNodeBehavior') becomes = b.node;
      if (b.$type === 'PlaySoundBehavior') sound = soundOf(b.sound);
    }
    p.hp = { n: end.n, mod: modOf(e), ...(drops.length ? { drops } : {}), ...(becomes ? { becomes } : {}), ...(sound ? { sound } : {}) };
  },
  Damageable: (c, p, e) => { if (!e.components.Destructible && c.damageModifierSet) modOf(e); void p; },
  Blocking: (c, p) => { const nums = (q: Raw | undefined) => Object.fromEntries(Object.entries((q ?? {}) as Raw).map(([k, v]) => [k, Number(v)])), m = c.passiveBlockModifier ?? {}; p.block = { flat: nums(m.flatReductions), ...(m.coefficients && { coef: nums(m.coefficients) }) }; },
  HeldSpeedModifier: (c, p) => { p.drag = Number(c.sprintModifier ?? 1); },
  Construction: (c, p) => { p.graph = { id: c.graph, node: c.node }; },
  Repairable: (c, p) => { p.weldable = { time: c.doAfterDelay ?? 1 }; },
  Armor: (c, p) => { p.armor = { ...(c.modifiers?.coefficients ?? {}) }; },
  PressureProtection: (c, p) => { p.pressure = { high: c.highPressureMultiplier ?? 1, highAdd: c.highPressureModifier ?? 0, low: c.lowPressureMultiplier ?? 1, lowAdd: c.lowPressureModifier ?? 0 }; },
  TemperatureProtection: (c, p) => { p.insulation = c.coefficient ?? c.heatingCoefficient ?? 1; },
  FireProtection: (c, p) => { p.fireproof = c.reduction ?? 0; },
  ClothingSpeedModifier: (c, p) => { p.speed = c.sprintModifier ?? 1; },
  Insulated: (c, p) => { if (Number(c.coefficient ?? 0) > 1) { delete p.insulated; p.conducts = Number(c.coefficient); } else p.insulated = true; },
  DamageOtherOnHit: (c, p) => { const h = hurt(c.damage); if (Object.keys(h ?? {}).length) p.thrown = h; },
  ToggleableClothing: (c, p) => { if (c.clothingPrototype) p.hood = need(c.clothingPrototype); },
  Healing: (c, p) => { p.heal = { damage: hurt(c.damage), bleed: c.bloodlossModifier ?? 0, blood: c.modifyBloodLevel ?? 0, delay: c.delay ?? 3, self: c.selfHealPenaltyMultiplier ?? 3, sound: soundOf(c.healingBeginSound), done: soundOf(c.healingEndSound) }; },
  AnomalyScanner: (_c, p) => { p.probe = 'anomaly'; }, NodeScanner: (_c, p) => { p.probe = 'node'; },
  HealthAnalyzer: (_c, p) => { p.scanner = 'health'; },
  GasAnalyzer: (_c, p) => { p.scanner = 'gas'; },
  Defibrillator: (c, p) => { p.defib = { heal: hurt(c.zapHeal), delay: c.zapDelay ?? 5, wait: c.doAfterDuration ?? 3 }; },
  // ---- air
  GasTank: (c, p) => { p.tank = { volume: c.air?.volume ?? 5, moles: c.air?.moles ?? {}, out: c.releasePressure ?? 21.3 }; },
  GasCanister: (c, p) => { p.canister = { volume: c.air?.volume ?? 1000, moles: c.air?.moles ?? {}, max: c.maxReleasePressure ?? 1013.25 }; },
  BreathMask: (_c, p) => { p.breath = true; }, BreathTool: (_c, p) => { p.breath = true; },
  // ---- power
  ApcPowerReceiver: (c, p) => { if (c.needsPower !== false) p.power = { load: c.powerLoad ?? 5 }; },
  Battery: (c, p) => { p.battery = { max: c.maxCharge ?? 0, start: c.startingCharge ?? 0 }; },
  BatterySelfRecharger: (c, p) => { p.refill = { ...p.refill, charge: Number(c.autoRechargeRate ?? 0) }; },
  SolutionRegeneration: (c, p) => { const l = (c.generated?.reagents ?? []) as Raw[], s = Number(c.duration ?? 1); if (l.length) p.refill = { ...p.refill, soln: Object.fromEntries(l.map((r) => [r.ReagentId, Number(r.Quantity) / s])) }; },
  PredictedBattery: (c, p) => { p.battery = { max: c.maxCharge ?? 0, start: c.startingCharge ?? 0 }; },
  PowerNetworkBattery: (c, p) => { p.cell = { out: c.maxSupply ?? 0, in: c.maxChargeRate ?? 0 }; },
  PowerSupplier: (c, p) => { p.supply = c.supplyRate ?? 0; },
  CablePlacer: (c, p) => { p.cable = ({ HighVoltage: 1, MediumVoltage: 2, Apc: 4 } as Record<string, number>)[c.blockingWireType] ?? 4; },
  // ---- weapons
  Gun: (c, p, e) => {
    const slot = e.components.ItemSlots?.slots?.gun_magazine, bat = e.components.BatteryAmmoProvider ?? e.components.ProjectileBatteryAmmoProvider ?? e.components.HitscanBatteryAmmoProvider;
    p.gun = { rate: c.fireRate ?? 8, mode: c.selectedMode ?? 'SemiAuto', burst: c.shotsPerBurst ?? 3, burstRate: c.burstFireRate ?? 8, min: c.minAngle ?? 0, max: c.maxAngle ?? 2, up: c.angleIncrease ?? 0.5, down: c.angleDecay ?? 4, speed: c.projectileSpeed ?? 25, sound: soundOf(c.soundGunshot), mags: slot?.whitelist?.tags, mag: slot?.startingItem ? need(slot.startingItem) : undefined, shot: bat ? need(bat.proto) : undefined, cost: bat?.fireCost };
  },
  DisarmMalus: (c, p) => { p.shove = Number(c.malus ?? 0.3); }, ComponentToggler: (c, p) => { const d = (c.components ?? []).find((q: Raw) => q.type === 'DisarmMalus'); if (d) p.shoveOn = Number(d.malus ?? 0.3); },
  Wieldable: (_, p, e) => {
    const k = e.components, b = k.GunWieldBonus, d = k.IncreaseDamageOnWield; if (!b && !d && !k.GunRequiresWield) return;
    p.grip = { ...(b ? { min: Number(b.minAngle ?? -43), max: Number(b.maxAngle ?? -43), up: Number(b.angleIncrease ?? 0), down: Number(b.angleDecay ?? 0) } : {}), hurt: d ? hurt(d.damage) : undefined, must: k.GunRequiresWield ? true : undefined };
  },
  RevolverAmmoProvider: (c, p) => { p.ammo = { cap: c.capacity ?? 6, proto: c.proto ? need(c.proto) : undefined, tags: c.whitelist?.tags ?? [] }; },
  BallisticAmmoProvider: (c, p) => { p.ammo = { cap: c.capacity ?? 30, proto: c.proto ? need(c.proto) : undefined, tags: c.whitelist?.tags ?? [] }; },
  CartridgeAmmo: (c, p) => { p.round = need(c.proto); },
  Projectile: (c, p, e) => { const k = e.components, x = k.Explosive; p.bullet = { damage: hurt(c.damage), stamina: k.StaminaDamageOnCollide?.damage, ...(k.IgniteOnCollide && { fire: Number(k.IgniteOnCollide.fireStacks ?? 1) }), ...(x && k.ExplodeOnTrigger && { boom: { type: x.explosionType ?? 'Default', total: Number(x.totalIntensity ?? 0), slope: Number(x.intensitySlope ?? 1), max: Number(x.maxIntensity ?? 4), vacuum: x.canCreateVacuum !== false } }) }; },
  // ---- things that come apart into other things, and animals that wait in crates
  ScatteringGrenade: (c, p) => { if (c.fillPrototype) p.scatters = { id: need(c.fillPrototype), n: Number(c.capacity ?? 30), after: Number(c.delayBeforeTriggerContents ?? 1) }; },
  ItemBorgModule: (c, p) => { p.module = (c.hands ?? []).map((h: Raw) => h.item).filter(Boolean).map((i: string) => need(i)); },
  ProjectileGrenade: (c, p, e) => { if (c.fillPrototype && !e.components.Projectile) p.shrapnel = { id: need(c.fillPrototype), n: Number(c.capacity ?? 30) }; },
  Rehydratable: (c, p) => { p.hatch = (c.possibleSpawns ?? []).map((id: string) => animal[id]).filter(Boolean); },
  SurplusBundle: (c, p) => { p.surplus = Number(c.totalPrice ?? 50); }, LandMine: (_c, p) => { p.mine = true; }, HotPotato: (_c, p) => { p.sticks = true; },
  Jetpack: (c, p) => { p.jet = Number(c.moleUsage ?? 0.012); },
  VendingMachineRestock: (c, p) => { p.restock = c.canRestock ?? []; },
  BallisticAmmoSelfRefiller: (c, p) => { if (p.gun && c.powerConsumption) p.gun.cost = Number(c.powerConsumption); },
  ProjectileSpread: (c, p) => { p.spread = { proto: need(c.proto), n: c.count ?? 1, angle: c.spread ?? 5 }; },
  HitscanBasicDamage: (c, p, e) => { p.bullet = { damage: hurt(c.damage), stamina: e.components.HitscanStaminaDamage?.staminaDamage, beam: true }; },
  StaminaDamageOnHit: (c, p) => { p.stun = c.damage ?? 0; },
  ItemToggleMeleeWeapon: (c, p) => { p.lit = { damage: hurt(c.activatedDamage), sound: soundOf(c.activatedSoundOnHit) }; },
  // ---- the other side: contraband, explosives, locks undone
  Contraband: (c, p) => { p.contraband = { level: c.severity ?? 'Restricted', depts: c.allowedDepartments ?? [], jobs: c.allowedJobs ?? [] }; },
  Explosive: (c, p) => { p.bomb = { ...p.bomb, type: c.explosionType ?? 'Default', total: Number(c.totalIntensity ?? 0), slope: Number(c.intensitySlope ?? 1), max: Number(c.maxIntensity ?? 4), vacuum: c.canCreateVacuum !== false }; },
  EmpOnTrigger: (c, p) => { p.emp = { range: Number(c.range ?? 1), drain: Number(c.energyConsumption ?? 0), sec: Number(c.disableDuration ?? 60) }; },
  TimerTrigger: (c, p, e) => { p.fuse = { sec: Number(c.delay ?? 5), beep: Number(c.beepInterval ?? 1), sound: soundOf(c.beepSound), ...(c.delayOptions ? { options: c.delayOptions.map(Number) } : {}), ...(e.components.Sticky ? { stick: Number(e.components.Sticky.stickDelay ?? 0) } : {}) }; },
  TriggerOnLand: (_c, p) => { p.impact = true; }, TriggerOnThrowDoHit: (_c, p) => { p.impact = true; }, LandAtCursor: () => {},
  TimerTriggerVisuals: (c, p) => { p.primeSound = soundOf(c.primingSound); },
  Emag: (c, p, e) => { p.emag = { type: c.emagType ?? 'Interaction', charges: Number(e.components.LimitedCharges?.maxCharges ?? 3), refill: Number(e.components.AutoRecharge?.rechargeDuration ?? 90) }; },
  Handcuff: (c, p) => { p.cuff = { on: Number(c.cuffTime ?? 3.5), off: Number(c.uncuffTime ?? 3.5), out: Number(c.breakoutTime ?? 15), bonus: Number(c.stunBonus ?? 2), breaks: !!c.breakOnRemove }; },
  Flash: (c, p, e) => { p.flash = { charges: Number(e.components.LimitedCharges?.maxCharges ?? 5), wait: Number(e.components.UseDelay?.delay ?? 4), sec: Number(c.meleeDuration ?? 5), stun: Number(c.meleeStunDuration ?? 1.5), wide: Number(c.aoeFlashDuration ?? 2), range: Number(c.range ?? 7), slow: Number(c.slowTo ?? 0.5) }; },
  Implanter: (c, p) => { if (c.implant) p.implant = String(c.implant); },
  AgentIDCard: (_c, p) => { p.agent = true; },
  Wires: (c, p) => { if (c.layoutId) p.wires = String(c.layoutId); },
  WiresPanel: (_c, p) => { p.panel = true; },
  MachineBoard: (c, p) => { p.board = { makes: String(c.prototype).replace(/^(ParticleAccelerator\w+)Unfinished$/, '$1'), stacks: Object.fromEntries(Object.entries(c.stackRequirements ?? {}).map(([k, v]) => [k, Number(v)])), tags: Object.fromEntries(Object.entries({ ...(c.tagRequirements ?? {}), ...(c.componentRequirements ?? {}) }).map(([k, v]) => [k, [Number((v as Raw).amount ?? 1), need((v as Raw).defaultPrototype)]])) }; },
  ComputerBoard: (c, p) => { if (c.prototype) p.board = { makes: String(c.prototype), stacks: {}, tags: {}, screen: true }; },
  NoSlip: (_c, p) => { p.noSlip = true; },
  Fiber: (c, p) => { p.fibre = rebrand([L.get(c.fiberColor), L.get(c.fiberMaterial)].filter(Boolean).join(' ')); },
  FingerprintMask: (_c, p) => { p.gloved = true; },
  Residue: (c, p) => { p.residue = L.get(c.residueColor) ?? ''; },
  CleansForensics: (c, p) => { p.cleans = Number(c.cleanDelay ?? 12); },
  ForensicScanner: (_c, p) => { p.forensic = 'scan'; }, ForensicPad: (_c, p) => { p.forensic = 'pad'; },
  SpawnTableOnUse: (c, p) => { const t0 = c.table as Raw, l = (t0?.children ?? [t0]).filter((q: Raw) => q?.id); p.unwrap = l.map((q: Raw) => need(q.id)); },
  Prying: (c, p) => { p.pry = { speed: Number(c.speedModifier ?? 1), force: !!c.force, ...(c.pryPowered && { powered: true }) }; },
  ItemToggle: (c, p) => { p.toggle = { on: soundOf(c.soundActivate), off: soundOf(c.soundDeactivate), tap: c.onUse !== false }; },
  // ---- eating, drinking, cooking, growing
  Solution: (c, p) => { const has = Object.fromEntries((c.solution?.reagents ?? []).map((r: Raw) => [r.ReagentId, Number(r.Quantity)])); const n = Object.values(has).reduce((a: number, b) => a + (b as number), 0); if (/^(food|drink|beaker|spray|hypospray|injector)$/.test(c.id ?? 'food')) p.soln = { max: Number(c.solution?.maxVol ?? Math.max(n, 1)), has }; },
  Edible: (c, p) => { if (c.solution !== 'puddle' && !c.requiresSpecialDigestion) p.food = { drink: c.edible === 'Drink', bite: Number(c.transferAmount ?? 5), delay: Number(c.delay ?? 1), keep: c.destroyOnEmpty === false, trash: (c.trash ?? []).map(need) }; },
  ToolRefinable: (c, p) => { if (c.qualityNeeded === 'Slicing') p.slice = (c.refineResult ?? []).map((r: Raw) => ({ id: need(r.id), n: r.amount ?? 1 })); },
  Seed: (c, p) => { p.seed = c.plantId; plantsWanted.add(c.plantId); },
  Microwave: (c, p) => { p.oven = { ...p.oven, cap: c.capacity ?? 10, ...(c.cookTimeMultiplier && c.cookTimeMultiplier !== 1 ? { quick: Number(c.cookTimeMultiplier) } : {}) }; },
  FoodRecipeProvider: (c, p) => { p.oven = { cap: 10, ...p.oven, book: c.providedRecipes ?? [] }; },
  // Single-use pens empty themselves in one go; the rest can be filled again.
  Injector: (c, p) => { const m = P.get('injectorMode', c.activeModeProtoId) ?? {}, t = (m.transferAmounts ?? [1, 5, 10, 15]).map(Number); if (c.activeModeProtoId === 'HyposprayInjectMode') p.inject = true; else p.needle = { take: t, wait: Number(m.mobTime ?? 5), per: Number(m.delayPerVolume ?? 0.1) }; },
  FlashImmunity: (_c, p) => { p.flashproof = true; },
  SolutionScanner: (_c, p) => { p.reads = true; }, Pill: (_c, p) => { p.pill = true; }, SolutionHeater: (c, p) => { p.heater = Number(c.heatPerSecond ?? 100); },
  Spray: (c, p) => { p.squirt = { n: Number(c.transferAmount ?? 10), far: Number(c.sprayDistance ?? 3.5) }; },
  Extractable: (c, p) => { p.grind = c.juiceSolution ? { juice: Object.fromEntries((c.juiceSolution.reagents ?? []).map((r: Raw) => [r.ReagentId, Number(r.Quantity)])) } : {}; },
  Absorbent: (c, p, e) => { p.mop = { pick: Number(c.pickupAmount ?? 120), hold: Number(e.components.Solution?.solution?.maxVol ?? 120) }; },
  Tag: (c, p) => { p.tags = c.tags ?? []; },
  Headset: (_c, p, e) => { p.headset = channelsOf(e); },
  EncryptionKey: (c, p) => { p.keyChannels = c.channels ?? []; },
  PresetIdCard: (c, p) => { p.idCard = { job: c.job }; },
  IdCard: (_c, p) => { p.idCard ??= {}; },
  Access: (c, p) => { p.access = c.tags ?? []; },
  Pda: (c, p) => { p.pda = { idCard: c.id ? need(c.id) : undefined }; },
  AccessReader: (c, p, e) => { p.reader = (c.access ?? doorAccess(e) ?? []) as string[][]; },
  EntityStorage: (_c, p) => { p.locker = { base: '', closed: '', open: '' }; },
  Lock: (c, p) => { p.lock = { locked: c.locked ?? true }; },
  Door: (_c, p) => { p.door = {}; },
  Firelock: (_c, p) => { p.door = { firelock: true }; },
  VendingMachine: (c, p, e) => {
    const inv = P.get('vendingMachineInventory', c.pack);
    if (!inv) return void warnings.push(`${e.id}: no vending pack ${c.pack}`);
    const stock: Record<string, number> = {};
    for (const cat of inv.categories ?? [inv]) for (const [id, n] of Object.entries(cat.startingInventory ?? {})) stock[need(id)] = Number(n);
    for (const [id, n] of Object.entries(inv.startingInventory ?? {})) stock[need(id)] = Number(n);
    const banned: Record<string, number> = {}; for (const cat of [...(inv.categories ?? []), inv]) for (const [id, n] of Object.entries(cat.contrabandInventory ?? {})) banned[need(id)] = Number(n);
    p.vending = { pack: c.pack, stock, eject: e.components.VendingMachineEject?.ejectDelay ?? 1.2, ...(Object.keys(banned).length ? { banned } : {}) };
  },
  TelecomServer: (_c, p, e) => { p.telecom = channelsOf(e); },
  IdentityBlocker: (c, p) => { if (c.enabled !== false) p.hidesFace = String(c.coverage ?? 'FULL').toLowerCase(); },
  AllowSuitStorage: (_c, p) => { p.suitStore = true; },
  Slippery: (c, p) => { const f = c.slipData ?? c; p.slip = { stun: f.stunTime ?? 0.5, down: f.knockdownTime ?? 1.5, force: f.launchForwardsMultiplier ?? 1.5 }; },
  ItemTogglePointLight: (_c, p, e) => { p.light = lightOf(e, true); },
  Physics: () => {},
  Fixtures: (c, p) => {
    const layers = Object.values(c.fixtures ?? {}).flatMap((f: any) => (f.hard === false ? [] : f.layer ?? [])) as string[];
    p.layers = [...new Set(layers)];
  },
  Occluder: (c, p) => { p.occluder = c.enabled !== false; },
  HandheldLight: (_c, p, e) => { p.light = lightOf(e, true); },
  UnpoweredFlashlight: (_c, p, e) => { p.light = lightOf(e, true); },
  PointLight: (_c, p, e) => { p.light ??= lightOf(e, false); },
  EmitSoundOnUse: (c, p) => { p.useSound = c.sound?.collection ?? c.sound?.path; },
  EmitSoundOnActivate: (c, p) => { p.useSound ??= c.sound?.collection ?? c.sound?.path; },
  Paper: (c, p) => { p.paper = { text: L.get(c.content) ?? '' }; },
  PhysicalComposition: (c, p) => { if (c.materialComposition) p.mats = Object.fromEntries(Object.entries(c.materialComposition as Raw).map(([k, n]) => [k, Number(n)])); },
  Lathe: (c, p) => { p.lathe = { st: [...(c.staticPacks ?? [])], dy: [...(c.dynamicPacks ?? [])], time: Number(c.timeMultiplier ?? 1), use: Number(c.materialUseMultiplier ?? 1) }; },
  MaterialStorage: (c, p) => { p.takes = { tags: c.whitelist?.tags ?? [], ...(c.materialWhiteList && { only: c.materialWhiteList }) }; },
  ResearchDisk: (c, p) => { p.points = Number(c.points ?? 1000); },
  Stack: (c, p) => { p.stack = { type: c.stackType, count: c.count ?? 30 }; },
  Strap: (c, p) => { p.seat = { lying: c.position === 'Down' }; },
  Material: (_c, p) => { (p as Raw).raw = true; },
  StaticPrice: (c, p) => { p.price = c.price; }, StackPrice: (c, p) => { p.unit = Number(c.price ?? 0); },
  ContainerFill: (c, p, e) => {
    for (const [slot, list] of Object.entries(c.containers ?? {})) {
      if (slot === 'item' && e.components.ItemSlots?.slots?.item?.name === 'CaneBlade') { p.sheath = need((list as string[])[0]); continue; }
      if (slot === 'key_slots' || slot === 'board') { if (slot === 'key_slots') for (const k of list as string[]) need(k); continue; }
      if (slot !== 'storagebase' && slot !== 'entity_storage') continue;
      p.fill = { type: 'all', children: (list as string[]).map((id) => ({ type: 'item', id: need(id) })) };
    }
  },
  StorageFill: (c, p) => {
    p.fill = { type: 'all', children: (c.contents ?? []).map((x: Raw) => ({ type: 'item', id: need(x.id), prob: x.prob, min: x.amount, max: x.maxAmount })) };
  },
  EntityTableContainerFill: (c, p, e) => {
    const t = c.containers?.storagebase ?? c.containers?.entity_storage;
    herd = []; penned = /^CrateNPC/.test(e.id); if (t) p.fill = table(t); if (herd.length) { p.herd = herd; delete p.fill; } if (c.containers?.delivery) p.gift = table(c.containers.delivery);
  },
  EntityStorageVisuals: () => {}, ComputerVisuals: () => {}, Sprite: () => {}, Icon: () => {}, IconSmooth: () => {},
  ContainerContainer: () => {}, SolutionContainerManager: () => {}, ItemSlots: () => {}, UserInterface: () => {}, Appearance: () => {}, GenericVisualizer: () => {}, Transform: () => {},
};

const slotAlias: Record<string, string> = {
  innerclothing: 'jumpsuit', outerclothing: 'outer', feet: 'shoes', idcard: 'id', suitstorage: 'suitstorage', pocket: 'pocket',
  head: 'head', mask: 'mask', eyes: 'eyes', ears: 'ears', gloves: 'gloves', neck: 'neck', belt: 'belt', back: 'back',
};
/** Damage written per type or per group, as amounts per type. */
function hurt(d: Raw | undefined): Record<string, number> {
  const r: Record<string, number> = {}; for (const [k, v] of Object.entries(d?.types ?? {})) r[k] = Number(v);
  for (const [g, v] of Object.entries(d?.groups ?? {})) { const types = (P.get('damageGroup', g)?.damageTypes ?? []) as string[]; for (const t of types) r[t] = (r[t] ?? 0) + Number(v) / types.length; }
  return r;
}
const soundOf = (c: any): string | undefined => typeof c === 'string' ? c : c?.collection ?? c?.path;
const mods: Record<string, { coef: Record<string, number>; flat: Record<string, number> }> = {};
function modOf(e: Raw): string | undefined {
  const id = e.components.Damageable?.damageModifierSet; if (!id) return undefined;
  const m = P.get('damageModifierSet', id); if (!m) return undefined;
  mods[id] = { coef: m.coefficients ?? {}, flat: m.flatReductions ?? {} }; return id;
}
const boxes = (l: any): number[][] | undefined => Array.isArray(l) ? l.map((b) => String(b).split(',').map(Number)) : undefined;

function lightOf(e: Raw, toggle: boolean): Proto['light'] {
  const c = e.components.PointLight ?? {};
  return { radius: c.radius ?? 5, energy: c.energy ?? 1, color: c.color ?? '#ffffff', toggle, cone: typeof c.mask === 'string' || c.lightMask ? true : undefined, on: toggle ? false : c.enabled !== false };
}
function channelsOf(e: Raw): string[] {
  const keys: string[] = e.components.ContainerFill?.containers?.key_slots ?? [];
  const chans = keys.flatMap((k) => (P.get('entity', k)?.components.EncryptionKey?.channels ?? []) as string[]);
  return [...new Set(chans)];
}
function doorAccess(e: Raw): string[][] | undefined {
  const board = e.components.ContainerFill?.containers?.board?.[0];
  return board ? P.get('entity', board)?.components.AccessReader?.access : undefined;
}

const num = (v: any, d: number): [number, number] => {
  if (v == null) return [d, d];
  if (typeof v === 'number') return [v, v];
  if (v.range) { const [a, b] = String(v.range).split(',').map(Number); return [a, b]; }
  if (v.value != null) return [Number(v.value), Number(v.value)];
  return [d, d];
};
function table(t: Raw): FillTable {
  const [rmin, rmax] = num(t.rolls, 1);
  const base = { prob: t.prob, weight: t.weight, rolls: rmin === 1 && rmax === 1 ? undefined : [rmin, rmax] as [number, number] };
  const kind = t.$type ?? (t.id ? 'EntSelector' : t.tableId ? 'NestedSelector' : 'NoneSelector');
  switch (kind) {
    case 'AllSelector': return { type: 'all', ...base, children: (t.children ?? []).map(table) };
    case 'GroupSelector': if (penned && (t.children ?? []).some((c: Raw) => animal[c.id])) { herd.push([(t.children as Raw[]).filter((c) => animal[c.id]).map((c) => animal[c.id]).join('|'), 1]); return { type: 'none' }; } return { type: 'pick', ...base, children: (t.children ?? []).map(table) };
    case 'EntSelector': { const [min, max] = num(t.amount, 1); if (penned && animal[t.id]) { herd.push([animal[t.id], min]); return { type: 'none' }; } return { type: 'item', ...base, id: need(t.id), min, max }; }
    case 'NestedSelector': {
      const inner = P.get('entityTable', t.tableId);
      if (!inner) { warnings.push(`missing entityTable ${t.tableId}`); return { type: 'none' }; }
      return { type: 'all', ...base, children: [table(inner.table)] };
    }
    case 'NoneSelector': return { type: 'none', ...base };
    default: warnings.push(`table selector ${kind} not supported`); return { type: 'none' };
  }
}

// ---- sprites ---------------------------------------------------------------
const cleanRsi = (s: string) => s.replace(/^\/?(Textures\/)?/, '');
function spriteOf(e: Raw): SpriteLayer[] {
  const s = e.components.Sprite ?? {}, icon = e.components.Icon ?? {};
  const base = s.sprite ?? icon.sprite;
  const layers: SpriteLayer[] = [];
  const all: Raw[] = s.layers ?? (s.state ? [{ state: s.state }] : icon.state ? [{ state: icon.state }] : []);
  const pdaType = e.components.Appearance?.appearanceDataInit?.['enum.PdaVisuals.PdaType']?.value;
  for (const l of all) {
    if (l.visible === false || (!l.state && !l.texture)) continue;
    const rsi = l.sprite ?? base;
    if (!rsi || l.texture) continue;
    const map = String(l.map ?? '');
    let state = String(l.state);
    if (map.includes('PdaVisualLayers.Base') && pdaType) state = pdaType;
    if (map.includes('Panel') || map.includes('PaperLabel')) continue;
    if (map.includes('BaseUnshaded') || map.includes('VendingMachineVisualLayers.Base')) state = map.includes('Unshaded') ? 'normal-unshaded' : state;
    const off = l.offset ? String(l.offset).split(',').map(Number) as [number, number] : undefined;
    const one: SpriteLayer = { rsi: cleanRsi(rsi), state };
    if (l.color) one.color = l.color; if (off) one.offset = off; if (l.shader === 'unshaded') one.glow = true; if (map) one.key = map.replace(/^enum\./, '');
    layers.push(one);
  }
  // Consoles name their four layers in a separate component.
  const cv = e.components.ComputerVisuals;
  if (cv && !layers.length) {
    const rsi = cleanRsi(base);
    layers.push({ rsi, state: cv.stateFrame }, { rsi, state: cv.stateKeyboard }, ...[cv.stateScreen, cv.stateKeys].filter(Boolean).map((state: string) => ({ rsi, state, glow: true })));
  }
  return layers;
}

const out: Record<string, Proto> = {};
function importEntity(id: string) {
  const e = P.get('entity', id);
  if (!e) { warnings.push(`missing entity ${id}`); return; }
  const p: Partial<Proto> = { id, name: rebrand(e.name ?? id), desc: rebrand(e.description ?? ''), sprite: spriteOf(e) };
  out[id] = p as Proto;
  if (e.components.Sprite?.color) p.tint = e.components.Sprite.color;
  if (e.components.Sprite?.offset) p.offset = String(e.components.Sprite.offset).split(',').map(Number) as [number, number];
  if (e.components.Sprite?.drawdepth) p.depth = e.components.Sprite.drawdepth;
  for (const [type, comp] of Object.entries(e.components as Raw)) {
    const t = translators[type];
    if (t) t(comp, p, e);
    else skippedComponents.set(type, (skippedComponents.get(type) ?? 0) + 1);
  }
  // Pipes and fittings are carried only once unbolted, which needs construction (a later milestone).
  if (p.item && e.components.Transform?.anchored) delete p.item;
  const vis = e.components.EntityStorageVisuals;
  const stateAt = (part: string) => p.sprite!.find((l) => l.key?.includes(`StorageVisualLayers.${part}`))?.state;
  const tray = p.locker && e.components.Morgue ? 'morgue' : p.locker && e.components.Crematorium ? 'crema' : null;
  if (p.locker && !vis && !tray) delete p.locker; // body bags: opened by their own system, not built yet
  if (p.locker && tray) {
    p.locker = { base: `${tray}_closed`, closed: '', open: `${tray}_tray`, baseOpen: `${tray}_open`, capacity: e.components.EntityStorage?.capacity ?? 1, tray: 1 }; const rsi = p.sprite![0].rsi;
    p.sprite = [{ rsi, state: `${tray}_closed`, key: 'StorageVisualLayers.Base' }, { rsi, state: `${tray}_tray`, key: 'StorageVisualLayers.Door', offset: [0, -1] }, ...(tray === 'crema' ? [{ rsi, state: 'crema_active_light', key: 'Cooking', glow: true }] : [])]; if (tray === 'crema') p.burns = Number(e.components.Crematorium.cookTime ?? 5);
  } else if (p.locker && vis) p.locker = { base: vis.stateBaseClosed ?? stateAt('Base') ?? p.sprite![0]?.state ?? 'generic', closed: vis.stateDoorClosed ?? stateAt('Door') ?? 'generic_door', open: vis.stateDoorOpen ?? 'generic_open', baseOpen: vis.stateBaseOpen, capacity: e.components.EntityStorage?.capacity ?? 30 };
  if (p.clothing) p.clothing.sprite = cleanRsi(p.clothing.sprite ?? e.components.Sprite?.sprite ?? '');
  if (p.item) p.item.sprite = cleanRsi(p.item.sprite ?? e.components.Sprite?.sprite ?? '');
  for (const l of p.sprite!) if (p.locker && !tray && l.key?.includes('StorageVisualLayers')) l.state = l.key.includes('Door') ? p.locker.closed : p.locker.base;
}

// ---- jobs ------------------------------------------------------------------
function gearOf(l: Raw) {
  const sg = l.startingGear ? P.get('startingGear', l.startingGear) : undefined;
  const equipment: Record<string, string> = { ...(sg?.equipment ?? {}), ...(l.equipment ?? {}) };
  const slotFix: Record<string, string> = { outerClothing: 'outer' };
  const eq: Record<string, string> = {};
  for (const [s, id] of Object.entries(equipment)) if (typeof id === 'string' && id) eq[slotFix[s] ?? s] = need(id);
  const back = [...(sg?.storage?.back ?? []), ...(l.storage?.back ?? [])].map(need);
  const hands = [...(sg?.inhand ?? []), ...(l.inhand ?? [])].map(need);
  return { equipment: eq, back, hands };
}
const effectBlocks = (l: Raw) => (l.effects ?? []).some((f: Raw) => {
  const flat = JSON.stringify(f.$type === 'GroupLoadoutEffect' ? P.get('loadoutEffectGroup', f.proto) ?? f : f);
  return /Time|Requirement/.test(flat) || (f.$type === 'GroupLoadoutEffect' && /Nitrogen|Vox|Slime|Senior/i.test(f.proto) && !/Oxygen/.test(f.proto));
});

function importJob(id: string): JobDef {
  const j = P.get('job', id);
  if (!j) throw new Error(`missing job ${id}`);
  const groups = (P.get('roleLoadout', `Job${id}`)?.groups ?? []) as string[];
  const gear = [];
  for (const g of groups) {
    if (/AssistiveItems|Trinkets|Glasses/.test(g)) continue;
    const def = P.get('loadoutGroup', g);
    if (!def) { warnings.push(`${id}: missing loadoutGroup ${g}`); continue; }
    const options = (def.loadouts ?? []).map((x: string) => P.get('loadout', x)).filter((x: Raw) => x && !effectBlocks(x));
    if (!options.length) continue;
    gear.push({ group: g, optional: (def.minLimit ?? 1) === 0, options: options.slice(0, 3).map(gearOf) });
  }
  const depts = P.ids('department').map((d) => P.get('department', d)!).filter((d) => d.roles?.includes(id));
  const primary = depts.find((d) => d.primary !== false) ?? depts[0];
  const access = new Set<string>(j.access ?? []);
  for (const g of j.accessGroups ?? []) for (const t of P.get('accessGroup', g)?.tags ?? []) access.add(t);
  return {
    id, name: rebrand(L.get(j.name) ?? id).replace(/^Security Cadet$/, 'Cadet'), desc: rebrand(L.get(j.description) ?? ''), department: primary?.id ?? 'Civilian',
    head: depts.some((d) => d.id === 'Command'), weight: j.weight ?? 0, access: [...access].sort(), ...(j.extendedAccess?.length && { extra: j.extendedAccess }), ...((j.special ?? []).some((q: Raw) => q.implants?.length) && { implants: j.special.flatMap((q: Raw) => q.implants ?? []) }),
    supervisors: rebrand(L.get(j.supervisors) ?? ''),
    base: j.startingGear ? gearOf({ startingGear: j.startingGear }) : { equipment: {}, back: [], hands: [] }, gear,
  };
}

// ---- building ---------------------------------------------------------------
type Step = { mat?: string; n?: number; tool?: string; time: number };
type Edge = { to: string; steps: Step[]; give: { id: string; n: number }[]; gone: boolean };
const graphs: Record<string, { start: string; nodes: Record<string, { entity?: string; edges: Edge[] }> }> = {};
for (const [id, keep] of Object.entries(want.graphs) as [string, string[]][]) {
  const g = P.get('constructionGraph', id); if (!g) { warnings.push(`missing graph ${id}`); continue; }
  const nodes: (typeof graphs)[string]['nodes'] = {};
  for (const n of g.graph as Raw[]) if (n.node === g.start || keep.includes(n.node)) {
    if (n.entity) need(n.entity);
    nodes[n.node] = { entity: n.entity, edges: (n.edges ?? []).filter((e: Raw) => (e.to === g.start || keep.includes(e.to)) && (e.steps ?? []).every((x: Raw) => x.material || x.tool)).map((e: Raw) => ({
      to: e.to, steps: e.steps.map((x: Raw) => ({ ...(x.material ? { mat: x.material, n: x.amount ?? 1 } : { tool: x.tool }), time: x.doAfter ?? 0 })),
      give: (e.completed ?? []).filter((c: Raw) => /SpawnPrototype|GivePrototype/.test(c.$type)).map((c: Raw) => ({ id: need(c.prototype), n: c.amount ?? 1 })), gone: (e.completed ?? []).some((c: Raw) => c.$type === 'DeleteEntity'),
      ...((e.completed ?? []).find((c: Raw) => c.$type === 'SetStackCount') ? { count: (e.completed ?? []).find((c: Raw) => c.$type === 'SetStackCount').amount } : {}),
    })) };
  }
  graphs[id] = { start: g.start, nodes };
}
// Things made by hand: each recipe in one go, whatever stages the makers' own has, with everything it takes.
const crafts: Raw[] = [], unmade: string[] = [];
for (const [cat, ids] of Object.entries(want.crafts as Record<string, string[]>)) for (const id of ids) {
  const c = P.get('construction', id), g = c && P.get('constructionGraph', c.graph); if (!c || !g) { unmade.push(`${id}: not found`); continue; }
  const nodes = new Map((g.graph as Raw[]).map((n) => [n.node, n])), from = c.startNode ?? g.start, way = new Map<string, Raw[]>([[from, []]]), line = [from];
  for (const n of line) for (const e of (nodes.get(n)?.edges ?? []) as Raw[]) if (!way.has(e.to)) { way.set(e.to, [...way.get(n)!, e]); line.push(e.to); }
  const path = way.get(c.targetNode), made = nodes.get(c.targetNode)?.entity; if (!path?.length || typeof made !== 'string') { unmade.push(`${id}: no way to it`); continue; }
  const steps = path.flatMap((e) => (e.steps ?? []) as Raw[]), odd = steps.find((x) => !x.material && !x.tag && !x.tool); if (odd) { unmade.push(`${id}: ${Object.keys(odd).join()}`); continue; }
  need(made); crafts.push({ id, cat, made, graph: c.graph, ...(Number((path.at(-1)!.completed ?? []).find((q: Raw) => q.$type === 'SetStackCount')?.amount) > 1 && { count: Number(path.at(-1)!.completed.find((q: Raw) => q.$type === 'SetStackCount').amount) }), steps: steps.map((x) => ({ ...(x.material ? { mat: x.material, n: x.amount ?? 1 } : x.tag ? { tag: x.tag, name: String(L.get(x.name) ?? x.tag).toLowerCase() } : { tool: x.tool }), time: x.doAfter ?? 0 })) });
}
for (const m of new Set(crafts.flatMap((c) => (c.steps as Raw[]).map((s) => s.mat)).filter(Boolean))) { const s = P.get('stack', m)?.spawn; if (s) need(s); }
const materials = Object.fromEntries([...new Set(['Steel', 'Plasteel', 'Glass', 'ReinforcedGlass', 'MetalRod', 'Cable', 'CableMV', 'CableHV', 'WoodPlank', ...crafts.flatMap((c) => (c.steps as Raw[]).map((s) => s.mat as string)).filter(Boolean)])].map((id) => { const m = P.get('stack', id); return [id, { name: rebrand(L.get(m?.name) ?? id), max: m?.maxCount ?? 30, spawn: m?.spawn ? need(m.spawn) : undefined }]; }));

const jobs = (want.jobs as string[]).map(importJob);
const roles = Object.fromEntries(Object.entries((want.roles ?? {}) as Record<string, string>).map(([id, startingGear]) => [id, gearOf({ startingGear })]));
for (const group of Object.values(want.entities) as string[][]) group.forEach(need);
for (const id of want.uplink as string[]) { const q = P.get('listing', id); if (q?.productEntity) need(q.productEntity); }
while (queue.length) importEntity(queue.shift()!);
// ---- cargo ----------------------------------------------------------------------
// What can be ordered, what Head Office pays for, and what turns up in the post. Lines that need a system
// this game does not have yet are left out and named in the report.
const NOT_YET = /Lockbox|LockBox|Conveyor|Shuttle|Gyroscope|Thruster|ArtifactContainer|RandomArtifact/;
const wares: Raw[] = [], notYet: string[] = [];
for (const f of P.ids('cargoProduct')) {
  const r = P.get('cargoProduct', f)!; if (r.abstract || !r.product) continue; const c = P.get('entity', r.product); if (!c || (r.group && !/^(market|SalvageJobReward)/.test(r.group))) { notYet.push(f); continue; }
  if (NOT_YET.test(r.product)) { notYet.push(f); continue; }
  need(r.product); wares.push({ id: f, p: r.product, cost: Number(r.cost), cat: ((c) => c[0].toUpperCase() + c.slice(1))(String(r.category ?? 'other').split('-').at(-1)!), name: rebrand(c.name ?? f), desc: rebrand(c.description ?? ''), ...(/^SalvageJob/.test(r.group ?? '') && { salvage: Number(/\d/.exec(r.group)?.[0] ?? 4) }) });
}
while (queue.length) importEntity(queue.shift()!);
for (const id of ['MailTeleporter', 'LetterDelivery', 'PackageDelivery', 'PaperCargoBountyManifest', 'SalvageMagnet', 'CrateTrashCart']) if (P.get('entity', id)) need(id); while (queue.length) importEntity(queue.shift()!);
const bounties: Raw[] = P.ids('cargoBounty').map((id) => ({ ...P.get('cargoBounty', id)!, id })).map((b: Raw) => ({ id: b.id, pay: Number(b.reward), why: rebrand(L.get(b.description) ?? ''), want: (b.entries as Raw[]).map((e) => ({ name: L.get(e.name) ?? e.name, n: Number(e.amount ?? 1), tags: e.whitelist?.tags ?? [], comps: e.whitelist?.components ?? [] })) }));
const bountyComps = new Set(bounties.flatMap((b) => b.want.flatMap((e: Raw) => e.comps)));

// ---- fabricators and research -----------------------------------------------------
// Every lathe's recipes, what they are made of, and the technologies that unlock them.
for (const id of ['Autolathe', 'Protolathe', 'CircuitImprinter', 'ExosuitFabricator', 'OreProcessor', 'SecurityTechFab', 'MedicalTechFab', 'Pickaxe', 'MiningDrill', 'OreBag', 'ResearchDisk', 'ResearchDisk5000', 'AsteroidRock', 'FloorAsteroidSand', 'SalvageMagnet']) if (P.get('entity', id)) need(id); while (queue.length) importEntity(queue.shift()!);
const prints: Record<string, Raw> = {}, packs: Record<string, string[]> = {}, noRecipe: string[] = [];
{ const BAN = /^Mech(?!Equipment)|Exosuit|Shuttle|Xeno|Mob|Cube|Instrument|Radar|MassScanner|Jetpack|Thruster|Gyroscope/, wantPacks = new Set(Object.values(out).flatMap((p) => p.lathe ? [...p.lathe.st, ...p.lathe.dy] : []));
  for (const k of wantPacks) { const r = P.get('latheRecipePack', k); if (!r) { warnings.push(`missing recipe pack ${k}`); continue; } const ids: string[] = []; for (const id of r.recipes ?? []) { const q = P.get('latheRecipe', id); if (!q?.result || !P.get('entity', q.result) || BAN.test(q.result)) { noRecipe.push(id); continue; } prints[id] ??= { p: q.result, s: Number(q.completetime ?? 5), m: Object.fromEntries(Object.entries((q.materials ?? {}) as Raw).map(([m, n]) => [m, Number(n)])), ...(q.applyMaterialDiscount === false && { fixed: 1 }) }; need(q.result); ids.push(id); } packs[k] = ids; }
  while (queue.length) importEntity(queue.shift()!); for (const [k, r] of Object.entries(prints)) { r.n = out[r.p]?.name ?? k; } }
// ---- exosuits: what goes into one, in order, and what it is like to be inside ------------------------
const mechs: Record<string, Raw> = {};
for (const [id, frame] of [['Ripley', 'RipleyHarness'], ['Honker', 'HonkerHarness'], ['Hamtr', 'HamtrHarness'], ['Vim', 'VimHarness']]) {
  const g = P.get('constructionGraph', id)!, edge = (g.graph as Raw[]).find((n) => n.node === g.start)!.edges[0], h = P.get('entity', frame)!.components, made = (g.graph as Raw[]).find((n) => n.node === edge.to)!.actions[0].mechPrototype as string, m = P.get('entity', made)!.components, base = P.get('entity', made)!;
  need(frame); need(made); const mod = Object.values((m.Vehicle.transferDamageModifier?.coefficients ?? {}) as Record<string, number>).map(Number);
  mechs[made] = { frame, parts: (Object.values(h.PartAssembly.parts)[0] as string[]), steps: (edge.steps as Raw[]).slice(1).map((q) => ({ ...(q.tool && { tool: q.tool }), ...(q.material && { mat: q.material, n: Number(q.amount ?? 1) }), ...(q.tag && { tag: q.tag }), ...(q.component && { cell: 1 }), time: Number(q.doAfter ?? 0), ...(q.completed && { look: Number(q.completed[0].data) }) })),
    walk: Number(m.MovementSpeedModifier.baseWalkSpeed), run: Number(m.MovementSpeedModifier.baseSprintSpeed), through: Math.max(...mod), kit: Number(m.Mech.maxEquipmentAmount ?? 3), small: !!m.Mech.equipmentWhitelist, hands: m.Vehicle.requiresHands !== false, rider: (m.Vehicle.operatorWhitelist.tags ?? ['Human'])[0], tight: !!m.ContainerAir?.airtight, draw: Number(m.PowerCellDraw.drawRate), fix: Number(m.Repairable.doAfterDelay), fuel: Number(m.Repairable.fuelCost), breaks: 275, gone: 400, melee: hurt(m.MeleeWeapon.damage), rate: Number(m.MeleeWeapon.attackRate) }; void base;
}
for (const id of ['MechEquipmentGrabber', 'MechEquipmentGrabberSmall', 'MechEquipmentHorn', 'VoiceTrigger']) need(id); while (queue.length) importEntity(queue.shift()!);
const clamps = Object.fromEntries(['MechEquipmentGrabber', 'MechEquipmentGrabberSmall'].map((id) => { const c = P.get('entity', id)!.components.MechGrabber; return [id, { max: Number(c.maxContents ?? 10), sec: Number(c.grabDelay ?? 2.5), cost: Number(c.grabEnergyCost ?? 30) }]; }));
const techs: Raw[] = P.ids('technology').map((id) => ({ ...P.get('technology', id)!, id })).filter((t: Raw) => !t.hidden).map((t: Raw) => ({ id: t.id, name: rebrand(L.get(t.name) ?? t.id), disc: t.discipline, tier: Number(t.tier ?? 1), cost: Number(t.cost ?? 10000), gives: (t.recipeUnlocks ?? []).filter((r: string) => prints[r]), needs: t.technologyPrerequisites ?? [] })).filter((t: Raw) => t.gives.length);
const fields = P.ids('techDiscipline').map((id) => { const d = P.get('techDiscipline', id)!; return { id, name: L.get(d.name) ?? id, color: d.color, tiers: d.tierPrerequisites }; }).filter((d) => techs.some((t) => t.disc === d.id));
const mats = Object.fromEntries(P.ids('material').map((id) => { const d = P.get('material', id)!; return [id, { name: L.get(d.name) ?? id, sheet: d.stackEntity, color: d.color }]; }).filter(([id]) => Object.values(prints).some((r) => (id as string) in r.m) || Object.values(out).some((p) => p.mats && (id as string) in p.mats && p.item))) as Record<string, Raw>;
for (const d of Object.values(mats)) if (d.sheet && P.get('entity', d.sheet)) need(d.sheet); while (queue.length) importEntity(queue.shift()!);
const ores = Object.fromEntries(P.ids('ore').map((id) => { const d = P.get('ore', id)!; return [id, { p: d.oreEntity, min: Number(d.minOreYield ?? 1), max: Number(d.maxOreYield ?? 1) }]; }).filter(([, d]) => (d as Raw).p)) as Record<string, Raw>; const veins = P.get('weightedRandomOre', 'AsteroidOre')?.weights ?? P.get('weightedRandom', 'AsteroidOre')?.weights ?? {};
for (const d of Object.values(ores)) if (P.get('entity', d.p)) need(d.p); while (queue.length) importEntity(queue.shift()!);

// ---- the kitchen ---------------------------------------------------------------
// Start from what the station can actually get hold of, then keep adding every meal, slice, dough
// and crop that can be made from it until nothing new turns up.
const reagents: Record<string, { name: string; color: string; hunger?: number; thirst?: number; drunk?: number; toxin?: number; slip?: number; rate?: number; med?: 1; heat?: number; plant?: Record<string, number>; fx?: Raw[] }> = {};
const STATES: Record<string, string> = { ForcedSleeping: 'sleep', Drowsiness: 'drowsy', Stunned: 'stun', Knockdown: 'stun', SeeingRainbow: 'rainbow', Drunk: 'drunk', Muted: 'mute', Adrenaline: 'numb', PainNumbness: 'numb', Blindness: 'blind' }, dullFx = new Map<string, number>();
/** One SS14 metabolism effect as data the simulation can run. Those meant for species this game lacks are dropped. */
function effect(id: string, e: Raw): Raw[] {
  const of: Raw = {}, skip = (why: string) => { dullFx.set(why, (dullFx.get(why) ?? 0) + 1); return []; };
  for (const c of (e.conditions ?? []) as Raw[]) {
    if (c.$type === 'ReagentCondition') { if (!c.reagent || c.reagent === id) { if (c.min != null) of.min = Number(c.min); if (c.max != null) of.max = Number(c.max); } else (of.with ??= []).push([c.reagent, Number(c.min ?? 0), c.max != null ? Number(c.max) : 1e9]); }
    else if (c.$type === 'MetabolizerTypeCondition') { if ((c.type ?? []).includes('Human') === !!c.inverted) return []; }
    else if (c.$type === 'MobStateCondition') { if (c.mobstate === 'Critical') of.crit = true; else if (c.mobstate !== 'Alive') return skip(`${c.$type} ${c.mobstate}`); }
    else if (c.$type === 'TemperatureCondition') of.temp = [Number(c.min ?? 0), Number(c.max ?? 1e9)];
    else return skip(c.$type);
  }
  if (e.probability) of.p = Number(e.probability); const t = e.$type as string, as = (k: string, v: number, more: Raw = {}) => [{ ...of, k, v, ...more }];
  if (t === 'HealthChange' || t === 'EvenHealthChange') {
    of.d = {}; const raw = t === 'EvenHealthChange' ? e.damage : hurt(e.damage), parts: Record<string, string[]> = { Brute: ['Blunt', 'Slash', 'Piercing'], Burn: ['Heat', 'Shock', 'Cold', 'Caustic'], Airloss: ['Asphyxiation', 'Bloodloss'], Toxin: ['Poison'] };
    if (t === 'EvenHealthChange') { of.g = Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, Number(v)])); delete of.d; return [of]; }
    for (const [k, v] of Object.entries(raw ?? {})) for (const q of parts[k] ?? [k]) of.d[q] = (of.d[q] ?? 0) + Math.round((Number(v) / (parts[k]?.length ?? 1)) * 1000) / 1000; return Object.keys(of.d).length ? [of] : [];
  }
  if (t === 'ModifyBleed') return as('bleed', Number(e.amount ?? -1)); if (t === 'ModifyBloodLevel') return as('blood', Number(e.amount ?? 1)); if (t === 'AdjustTemperature') return as('heat', Number(e.amount)); if (t === 'AdjustReagent') return as('adjust', Number(e.amount), { to: e.reagent });
  if (t === 'MovementSpeedModifier') return as('speed', Number(e.sprintSpeedModifier ?? 1)); if (t === 'Vomit') return as('vomit', 1); if (t === 'Oxygenate') return as('oxygen', Number(e.factor ?? 1)); if (t === 'Drunk') return as('drunk', Number(e.boozePower ?? 3)); if (t === 'Flammable') return as('fuel', Number(e.multiplier ?? 0.05)); if (t === 'Ignite') return as('ignite', 1); if (t === 'Extinguish') return as('douse', 1);
  if (t === 'StaminaDamage') return as('stam', Number(e.damage)); if (t === 'Electrocute') return as('shock', 1); if (t === 'ModifyKnockdown' && e.type === 'Remove') return as('stun', -Number(e.time)); if (t === 'Jitter') return as('jitter', 2); if (t === 'Emote') return as('emote', 1, { say: String(e.emote) });
  if (t === 'PopupMessage') { const say = ((e.messages ?? []) as string[]).map((q) => rebrand(L.get(q) ?? '')).filter(Boolean); return say.length ? as('feel', 1, { say, ...(e.type === 'Pvs' && { out: true }) }) : []; }
  if (t === 'ModifyStatusEffect') { const k = STATES[String(e.effectProto).replace('StatusEffect', '')]; return k ? as(k, e.type === 'Remove' ? -Number(e.time ?? 2) : Number(e.time ?? 2)) : skip(String(e.effectProto)); }
  if (t === 'CureZombieInfection') return as('cure', e.innoculate ? 2 : 1); if (t === 'Satiate') return []; return skip(t);
}
/** What a reagent in the soil does every time it is used up: [what, how much, how likely, at least this many units]. */
function plantDoes(e: Raw): (string | number)[][] {
  const t = String(e.$type), m = /^PlantAdjust(Toxins|Health|Nutrition|Water|Weeds|Pests|MutationMod|Potency|HighHeatTolerance|LowHeatTolerance)$/.exec(t), tail = [Number(e.probability ?? 1), Number(e.minScale ?? 0)];
  if (m) return [[m[1], Number(e.amount ?? 1), ...tail]]; if (t === 'PlantAdjustMutationLevel') { const k = ({ RandomPlantMutations: 'random', FarmingPlantMutations: 'farm' } as Record<string, string>)[e.mutationTable]; return k ? [[`mutate:${k}`, Number(e.amount ?? 1), ...tail]] : []; }
  if (t === 'RobustHarvest' || t === 'PlantCryoxadone' || t === 'PlantDiethylamine' || t === 'PlantRestoreSeeds') return [[t.replace('Plant', ''), 1, ...tail]]; if (t === 'PlantAffectGrowth') return [['Growth', Number(e.amount), ...tail]];
  if (t === 'PlantChangeTraits') return [[`${e.type === 'Remove' ? 'cure' : 'trait'}:${String(e.trait).replace('PlantTrait', '').toLowerCase()}`, 1, ...tail]]; return [];
}
function reagent(id: string) {
  if (reagents[id]) return; const r = P.get('reagent', id); if (!r) return void warnings.push(`missing reagent ${id}`);
  const d = r.metabolisms?.Digestion, eff = (d?.effects ?? []) as Raw[], rate = Number(d?.metabolismRate ?? 0.5);
  const per = (t: string) => eff.filter((e) => e.$type === 'Satiate' && e.satiationType === t).reduce((n, e) => n + Number(e.factor ?? 1.5), 0) / rate;
  const poison = eff.filter((e) => e.$type === 'HealthChange' && !e.conditions?.length).reduce((n, e) => n + Math.max(0, Number(hurt(e.damage).Poison ?? 0)), 0);
  // What it does in the blood each second: wounds closed or caused, and everything else it does to a body.
  const blood = r.metabolisms?.Bloodstream, fx = ((blood?.effects ?? []) as Raw[]).flatMap((e) => effect(id, e));
  const plant = ((r.plantMetabolism ?? []) as Raw[]).flatMap((e) => plantDoes(e));
  reagents[id] = { ...(r.group === 'Medicine' && { med: 1 }), ...(r.specificHeat && r.specificHeat !== 1 && { heat: Number(r.specificHeat) }), ...(plant.length && { plant }), ...(fx.length && { rate: Number(blood?.metabolismRate ?? 0.5), fx }), name: rebrand(L.get(r.name) ?? id), color: r.color ?? '#ffffff', ...(per('Hunger') && { hunger: per('Hunger') }), ...(per('Thirst') && { thirst: per('Thirst') }), ...(/Drunk|"Ethanol"/.test(JSON.stringify(r.metabolisms ?? {})) || id === 'Ethanol' ? { drunk: 1 } : {}), ...(r.slipData && { slip: 1 }), ...(poison && { toxin: poison / Math.max(rate, 0.1) }) };
}
const heatInto = (id: string): string | undefined => { const c = P.get('entity', id)?.components.Construction, g = c && P.get('constructionGraph', c.graph); if (!g) return; const n = (g.graph as Raw[]).find((x) => x.node === c.node), e = n?.edges?.find((x: Raw) => x.steps?.length === 1 && x.steps[0].minTemperature); const to = e && (g.graph as Raw[]).find((x) => x.node === e.to); return to?.entity; };
reagent('Blood'); reagent('ZombieBlood'); reagent('AmbuzolPlus'); reagent('Water'); for (const id of (JSON.parse(readFileSync('content/import.json', 'utf8')).reagents ?? []) as string[]) reagent(id);
const recipes: { id: string; to: string; time: number; solids: Record<string, number>; reagents: Record<string, number> }[] = [];
const reactions: Raw[] = [];
const plants: Record<string, object> = {};
// What can change in a plant, and how likely one unit of mutagen makes it. Sentience and slipperiness are done by name.
const STAT: Record<string, string> = { WaterConsumption: 'water', NutrientConsumption: 'food', ToxinsTolerance: 'tox', LowPressureTolerance: 'thin', HighPressureTolerance: 'thick', LowHeatTolerance: 'cold', HighHeatTolerance: 'hot', PestTolerance: 'pest', WeedTolerance: 'weed', Endurance: 'end', Yield: 'yield', Lifespan: 'life', Maturation: 'mature', Production: 'produce', Potency: 'potency' };
const mutations = Object.fromEntries([['random', 'RandomPlantMutations'], ['farm', 'FarmingPlantMutations']].map(([k, id]) => [k, (P.get('randomPlantMutationList', id)!.mutations as Raw[]).flatMap((m): object[] => {
  const e = m.effect, t = String(e.$type), n = { odds: Number(m.baseOdds) };
  if (t === 'PlantChangeStat') return [{ ...n, stat: STAT[e.targetDataField], min: Number(e.applyRange.min), max: Number(e.applyRange.max), up: Number(e.up.amount), down: Number(e.down.amount) }];
  if (t === 'PlantChangeTraits') return [{ ...n, trait: String(e.trait).replace('PlantTrait', '').toLowerCase() }];
  if (t === 'PlantMutateChemicals') return [{ ...n, chems: ((e.randomChemTables as string[]).flatMap((q) => (P.get('weightedRandomFillSolution', q)!.fills as Raw[]).map((f) => { const from = (f.reagents as string[]).filter((r) => { reagent(r); return reagents[r]; }); return [Number(f.quantity), Number(f.weight), from]; }))) }];
  const what = ({ PlantMutateSpeciesChange: 'species', PlantMutateExudeGases: 'breathes', PlantMutateConsumeGases: 'eats', PlantMutateHarvest: 'again', Slipify: 'slip' } as Record<string, string>)[t]; if (!what) warnings.push(`plant mutation left out: ${m.name}`); return what ? [{ ...n, does: what }] : [];
})]));
const books = new Set(P.ids('entity').flatMap((id) => (want.entities.covert as string[]).includes(id) ? (P.get('entity', id)!.components as Raw)?.FoodRecipeProvider?.providedRecipes ?? [] : []));
const cookable = P.ids('microwaveMealRecipe').map((id) => P.get('microwaveMealRecipe', id)!).filter((r) => (!r.secretRecipe || books.has(r.id)) && !/Moth|Medicine/i.test(r.group ?? ''));
const mixes = P.ids('reaction').map((id) => ({ ...P.get('reaction', id)!, id })) as Raw[];
for (let again = true; again;) {
  again = false; const add = (id: string) => { if (id && P.get('entity', id) && !out[id]) { need(id); while (queue.length) importEntity(queue.shift()!); again = true; } };
  for (const p of Object.values(out)) { for (const id of [...Object.keys(p.soln?.has ?? {}), ...Object.keys(p.grind?.juice ?? {})]) if (!reagents[id]) { reagent(id); again = true; } if ((p.food || p.soln) && !p.cook) { const h = heatInto(p.id); if (h && P.get('entity', h)) { p.cook = h; add(h); } } }
  for (const id of plantsWanted) if (!plants[id]) {
    const c = P.get('entity', id)?.components; if (!c) continue; const g = c.PlantGrowth ?? {}, pl = c.Plant ?? {}, pd = c.PlantData ?? {};
    const chems = Object.fromEntries(Object.entries(c.PlantChemicals?.chemicals ?? {}).map(([k, v]: any) => { reagent(k); return [k, [Number(v.min ?? 0), Number(v.max ?? 0), Number(v.potencyDivisor ?? 0)]]; }));
    const at = c.PlantAtmospheric ?? {}, turns = ((pd.mutationPrototypes ?? []) as string[]).filter((q) => P.get('entity', q)); for (const q of turns) if (!plantsWanted.has(q)) plantsWanted.add(q); if (pd.packetPrototype) add(pd.packetPrototype);
    const gases = (o: Raw | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, Number(v)]));
    plants[id] = { name: P.get('entity', id)!.name, rsi: cleanRsi(String(c.Sprite?.sprite)), life: Number(pl.lifespan ?? 0), mature: Number(pl.maturation ?? 0), produce: Number(pl.production ?? 0), yield: Number(pl.yield ?? 0), stages: Number(pl.growthStages ?? 6), water: Number(g.waterConsumption ?? 0.5), food: Number(g.nutrientConsumption ?? 0.75), again: ({ Repeat: 1, SelfHarvest: 2 } as Record<string, number>)[c.PlantHarvest?.harvestRepeat ?? ''] ?? 0, gives: (pd.productPrototypes ?? [])[0], ...((pd.productPrototypes ?? []).length > 1 && { or: pd.productPrototypes }), packet: pd.packetPrototype ?? '', turns, potency: Number(pl.potency ?? 1), end: Number(pl.endurance ?? 100), tox: Number(c.PlantToxins?.toxinsTolerance ?? 4), cold: Number(at.lowHeatTolerance ?? 283), hot: Number(at.highHeatTolerance ?? 313), thin: Number(at.lowPressureTolerance ?? 81), thick: Number(at.highPressureTolerance ?? 121), weed: Number(c.PlantWeedPest?.weedTolerance ?? 5), pest: Number(c.PlantWeedPest?.pestTolerance ?? 5), traits: ['Seedless', 'Ligneous', 'Kudzu', 'Scream', 'Unviable'].filter((q) => c[`PlantTrait${q}`]).map((q) => q.toLowerCase()), eats: gases(c.PlantConsumeExudeGas?.consumeGasses), breathes: gases(c.PlantConsumeExudeGas?.exudeGasses), chems };
    for (const q of pd.productPrototypes ?? []) add(q); again = true;
  }
  for (const r of cookable) if (!recipes.some((q) => q.id === r.id) && Object.keys(r.solids ?? {}).every((k) => out[k]) && Object.keys(r.reagents ?? {}).every((k) => reagents[k])) {
    recipes.push({ id: r.id, to: r.result, time: Number(r.time ?? 5), ...(r.secretRecipe && { only: true }), ...(r.stacks && { stacks: r.stacks }), solids: r.solids ?? {}, reagents: Object.fromEntries(Object.entries(r.reagents ?? {}).map(([k, v]) => [k, Number(v)])) }); add(r.result); again = true;
  }
  for (const r of mixes) if (!reactions.some((q) => q.id === r.id)) {
    const from = Object.fromEntries(Object.entries(r.reactants ?? {}).map(([k, v]: any) => [k, Number(v.amount ?? v)])), to = Object.fromEntries(Object.entries(r.products ?? {}).map(([k, v]) => [k, Number(v)]));
    const done = (r.effects ?? []) as Raw[], one = (t: string) => done.find((e) => e.$type === t), spawn = one('SpawnEntity')?.entity, area = one('AreaReactionEffect'), boom = one('Explosion'), gas = one('CreateGas');
    if (!Object.keys(from).length || !Object.keys(from).every((k) => reagents[k]) || done.some((e) => /DnaImprinter|SpawnEntityTable|NestedSelector/.test(e.$type)) || (spawn && !P.get('entity', spawn))) continue;
    if (area && !/^(Smoke|Foam)$/.test(area.prototypeId)) continue;
    const more = { ...(r.minTemp && { min: Number(r.minTemp) }), ...(r.maxTemp && Number(r.maxTemp) < 1e6 && { max: Number(r.maxTemp) }), ...(r.priority && { rank: Number(r.priority) }), ...(area && { cloud: area.prototypeId, secs: Number(area.duration ?? 10) }), ...(gas && { gas: gas.gas, mult: Number(gas.multiplier ?? 1) }), ...(one('Flash') && { flash: 1 }), ...(one('Emp') && { emp: 1 }), ...(boom && { boom: { type: boom.explosionType ?? 'Default', per: Number(boom.intensityPerUnit ?? 1), slope: Number(boom.intensitySlope ?? 1), max: Number(boom.maxIntensity ?? 100), total: Number(boom.maxTotalIntensity ?? 100) } }), ...(one('AdjustSolutionThermalEnergy') && { warm: Number(one('AdjustSolutionThermalEnergy')!.delta ?? 0) }) };
    const cat = Object.entries(r.reactants ?? {}).filter(([, v]: any) => v.catalyst).map(([k]) => k);
    const mix = ((r.requiredMixerCategories ?? []) as string[]).find((c) => /^(Centrifuge|Electrolysis|Holy)$/.test(c)); /* stirring and shaking a drink goes without saying */
    reactions.push({ id: r.id, from, to, ...(mix && { mix }), ...(cat.length && { cat }), ...more, ...(spawn && { spawn }) }); Object.keys(to).forEach(reagent); if (spawn) add(spawn); again = true;
  }
}
// Belts and boxes accept some items by component. Keep just the component names they ask about.
const asked = new Set([...Object.values(out).flatMap((p) => p.storage?.whitelistComps ?? []), ...bountyComps]);
for (const p of Object.values(out)) {
  const have = Object.keys(P.get('entity', p.id)!.components).filter((c) => asked.has(c));
  if (p.item && have.length) p.comps = have;
}

const tiles = Object.fromEntries((want.tiles as string[]).map((id) => {
  const t = P.get('tile', P.get('tileAlias', id)?.target ?? id);
  if (!t) throw new Error(`missing tile ${id}`);
  return [id, { id, name: rebrand(L.get(t.name) ?? id), sprite: cleanRsi(String(t.sprite)), variants: t.variants ?? 1, steps: t.footstepSounds?.collection ?? 'FootstepFloor', friction: t.friction, subfloor: !!t.isSubfloor }];
}));
const sizes = Object.fromEntries(P.ids('itemSize').map((id) => { const s = P.get('itemSize', id)!; return [id, { weight: s.weight, shape: boxes(s.defaultShape) }]; }));
const channels = Object.fromEntries((want.channels as string[]).map((id) => { const c = P.get('radioChannel', id)!; return [id, { id, key: c.keycode ?? '', color: c.color, longRange: !!c.longRange }]; }));
const departments = Object.fromEntries(P.ids('department').map((id) => { const d = P.get('department', id)!; return [id, { id, name: rebrand(L.get(d.name) ?? id), color: d.color, weight: d.weight ?? 0 }]; }));
const names = Object.fromEntries((want.datasets as string[]).map((id) => {
  const d = P.get('dataset', id) ?? P.get('localizedDataset', id);
  if (!d) { warnings.push(`missing dataset ${id}`); return [id, []]; }
  return [id, Array.isArray(d.values) ? d.values : Array.from({ length: Number(d.values?.count ?? 0) }, (_, i) => L.get(`${d.values.prefix}${i + 1}`) ?? '').filter(Boolean)];
}));

// Which SS14 facts the simulation hard-codes, checked against the live source.
const read = (f: string) => readFileSync(join(src, f), 'utf8');
const constant = (f: string, re: RegExp) => Number(re.exec(read(f))?.[1] ?? NaN);
const mover = 'Content.Shared/Movement/Components/MovementSpeedModifierComponent.cs', door = 'Content.Shared/Doors/Components/DoorComponent.cs', chat = 'Content.Shared/Chat/SharedChatSystem.cs';
const constants = {
  walkSpeed: constant(mover, /DefaultBaseWalkSpeed = ([\d.]+)f/), runSpeed: constant(mover, /DefaultBaseSprintSpeed = ([\d.]+)f/),
  acceleration: constant(mover, /DefaultAcceleration = ([\d.]+)f/), friction: constant(mover, /DefaultFriction = ([\d.]+)f/),
  doorOpenOne: constant(door, /OpenTimeOne = TimeSpan.FromSeconds\(([\d.]+)f/), doorOpenTwo: constant(door, /OpenTimeTwo = TimeSpan.FromSeconds\(([\d.]+)f/),
  doorCloseOne: constant(door, /CloseTimeOne = TimeSpan.FromSeconds\(([\d.]+)f/), doorCloseTwo: constant(door, /CloseTimeTwo = TimeSpan.FromSeconds\(([\d.]+)f/),
  doorDeny: constant(door, /DenyDuration = TimeSpan.FromSeconds\(([\d.]+)f/), autoClose: constant('Content.Shared/Doors/Components/AirlockComponent.cs', /AutoCloseDelay = TimeSpan.FromSeconds\(([\d.]+)f/),
  interactRange: constant('Content.Shared/Interaction/SharedInteractionSystem.cs', /InteractionRange = ([\d.]+)f/),
  voiceRange: constant(chat, /VoiceRange = (\d+)/), whisperClear: constant(chat, /WhisperClearRange = (\d+)/), whisperMuffled: constant(chat, /WhisperMuffledRange = (\d+)/),
};
for (const [k, v] of Object.entries(constants)) if (!Number.isFinite(v)) throw new Error(`could not read constant ${k} from source`);

const commit = execSync('git log -1 --format=%H', { cwd: src }).toString().trim();
const gen = join(root, 'content/generated');
mkdirSync(gen, { recursive: true });
const save = (name: string, data: unknown) => writeFileSync(join(gen, name), JSON.stringify(data, null, 1) + '\n');
const sorted = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
// PricingSystem: a thing that is a raw material is worth what it is made of, and never its stack price as well.
for (const p of Object.values(out) as Raw[]) if (p.raw) { delete p.raw; const n = Object.entries((p.mats ?? {}) as Record<string, number>).reduce((a, [k, v]) => a + v * Number(P.get('material', k)?.price ?? 0), 0); if (n) p.unit = Math.round(n * 1000) / 1000; else delete p.unit; }
save('prototypes.json', sorted(out));
// The hidden shop, with the makers' own prices. Words can be numbered lists in their data.
{
  const cats = Object.fromEntries(P.ids('storeCategory').map((id) => [id, rebrand(L.get(P.get('storeCategory', id)!.name) ?? id)]));
  const listing = (id: string) => { const q = P.get('listing', id)!, item = P.get('entity', q.productEntity); const o = out[q.productEntity], cond = (q.conditions ?? []) as Raw[];
    const jobs = cond.filter((k) => /BuyerJobCondition/.test(k.$type)).flatMap((k) => k.whitelist ?? []), depts = cond.filter((k) => /BuyerDepartmentCondition/.test(k.$type)).flatMap((k) => k.whitelist ?? []);
    const stock = cond.find((k) => /LimitedStock/.test(k.$type))?.stock; void item; const tag = cond.find((k) => /StoreWhitelistCondition/.test(k.$type)), ops = JSON.stringify(tag?.whitelist ?? '').includes('NukeOpsUplink') ? 1 : JSON.stringify(tag?.blacklist ?? '').includes('NukeOpsUplink') ? -1 : 0;
    return { id, item: q.productEntity, name: rebrand(L.get(q.name) ?? o?.name ?? id), desc: rebrand(L.get(q.description) ?? o?.desc ?? ''), cost: Number(q.cost?.Telecrystal ?? 0), cat: cats[(q.categories ?? [])[0]] ?? 'Other', ...(stock ? { stock: Number(stock) } : {}), ...(jobs.length ? { jobs } : {}), ...(depts.length ? { depts } : {}), ...(ops ? { ops } : {}), ...((g) => (g ? { goal: g } : {}))(/HijackTradeStation/.test(JSON.stringify(cond)) ? 'hijack' : /DieCondition/.test(JSON.stringify(cond)) ? 'die' : '') }; };
  const mine = (want.uplink as string[]).filter((id) => { if (P.get('listing', id)) return true; warnings.push(`missing listing ${id}`); return false; }).map(listing);
  const rest = P.ids('listing').filter((id) => id.toLowerCase().startsWith('uplink') && !want.uplink.includes(id)).map((id) => rebrand(L.get(P.get('listing', id)!.name) ?? id));
  save('uplink.json', { items: mine, missing: rest });
}
save('jobs.json', jobs); save('roles.json', roles);
{ // Wire looms: what each layout has behind it, with the seconds a pulse lasts, and blanks for the dummies.
  const name: Record<string, string> = { PowerWireAction: 'power', LogWireAction: 'log', DoorBoltWireAction: 'bolt', DoorBoltLightWireAction: 'boltlight', DoorTimingWireAction: 'timing', DoorSafetyWireAction: 'safety', AiInteractWireAction: 'ai', AccessWireAction: 'access', VendingMachineContrabandWireAction: 'contraband', VendingMachineEjectItemWireAction: 'eject', AirAlarmPanicWire: 'panic', AiVisionWireAction: 'vision', ActivateWireAction: 'activate', BoltWireAction: 'anchor', DelayWireAction: 'delay', ProceedWireAction: 'proceed', BoomWireAction: 'boom' };
  const looms: Record<string, string[]> = {}, wanted = new Set(Object.values(out).flatMap((p) => p.wires ?? [])); for (const id of wanted) { const l = P.get('wireLayout', id); if (!l) continue; looms[id] = [...(l.wires ?? []).map((q: Raw) => { const n = name[String(q.$type)]; return n ? (n === 'power' && q.pulseTimeout ? `power:${q.pulseTimeout}` : n) : 'dummy'; }), ...new Array(Number(l.dummyWires ?? 0)).fill('dummy')]; } save('wires.json', looms);
  save('access.json', P.ids('accessLevel').map((i: string) => P.get('accessLevel', i)!).filter((q: Raw) => q.name && !/CentralCommand|Syndicate|Nuclear|Wizard|Xenoborg|Borg|StationAi|Emergency|Cryo|DV|Deathsquad/i.test(q.id)).map((q: Raw) => [q.id, L.get(q.name) ?? q.id.replace(/([a-z])([A-Z])/g, '$1 $2')])); }
save('science.json', { recipes: prints, packs, techs, fields, mats, ores, veins, missing: [...new Set(noRecipe)] }); console.log(`science: ${Object.keys(prints).length} recipes, ${techs.length} technologies, ${Object.keys(mats).length} materials; ${new Set(noRecipe).size} recipes not yet`);
{ const can = (e: Raw) => Object.values(out).some((p) => p.item && (e.tags.some((t: string) => p.tags?.includes(t)) || e.comps.some((c: string) => p.comps?.includes(c)))), ok = bounties.filter((b) => b.want.every(can));
  save('cargo.json', { wares: wares.sort((a, b) => a.cat.localeCompare(b.cat) || a.cost - b.cost), bounties: ok, missing: { wares: notYet, bounties: bounties.filter((b) => !ok.includes(b)).map((b) => b.id) } }); console.log(`cargo: ${wares.length} wares, ${notYet.length} not yet; ${ok.length} of ${bounties.length} bounties`); }
const sat = (id: string) => { const q = P.get('satiation', id)!, t = q.thresholds; return { rate: -Number(q.baseChangeRate), max: Number(q.maximumValue), steps: Object.values(t).map(Number).sort((a, b) => b - a), slow: Object.values(q.changeModifiers ?? {}).map(Number), start: [Number(t[q.startingValueMinimum] ?? q.startingValueMinimum), Number(t[q.startingValueMaximum] ?? q.startingValueMaximum)] }; };
// What each does to somebody it is thrown over, for every unit that lands on them.
save('touch.json', Object.fromEntries(Object.keys(reagents).flatMap((id) => { const l = Object.values((P.get('reagent', id)?.reactiveEffects ?? {}) as Raw).flatMap((g: Raw) => ((g.methods ?? []) as string[]).includes('Touch') ? ((g.effects ?? []) as Raw[]).flatMap((e) => effect(id, e)) : []); return l.length ? [[id, l]] : []; })));
save('kitchen.json', { hunger: sat('NormalSatiationHunger'), thirst: sat('NormalSatiationThirst'), reagents, recipes, reactions, plants, mutations });
const blasts = Object.fromEntries(P.ids('explosion').map((id) => { const x = P.get('explosion', id)!; return [id, { damage: Object.fromEntries(Object.entries((x.damagePerIntensity?.types ?? {}) as Raw).map(([k, v]) => [k, Number(v)])), chance: (x.tileBreakChance ?? [0, 1]).map(Number), at: (x.tileBreakIntensity ?? [0, 15]).map(Number), reroll: Number(x.tileBreakRerollReduction ?? 10) }]; }));
// Animals and worse. What they are like to meet is in content/ours/beasts.json; these are only their numbers and pictures.
const numbers = (r: Raw | undefined) => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, Number(v)]));
const beasts = Object.fromEntries(Object.entries(want.beasts as Record<string, string>).flatMap(([key, id]) => {
  const e = P.get('entity', id); if (!e) { warnings.push(`missing creature ${id}`); return []; } const c = e.components as Raw, th = Object.entries((c.MobThresholds?.thresholds ?? {}) as Raw).map(([n, s]) => [Number(n), s] as [number, string]), at = (s: string) => th.find((t) => t[1] === s)?.[0];
  const sp = c.Sprite ?? {}, layers = ((sp.layers ?? [{ state: sp.state }]) as Raw[]).filter((l) => l.state && l.visible !== false), home = sp.sprite ?? layers.find((l) => l.sprite)?.sprite ?? '', pic = (l: Raw) => [`${l.sprite ?? home}#${l.state}`, l.shader === 'unshaded' ? 1 : 0], look = (c.DamageStateVisuals?.states?.Dead ?? {}) as Raw, move = c.SpriteMovement?.movementLayers?.movement?.state;
  const bag = [c.SolutionManager?.solutions ?? []].flat().map((s: string) => P.get('entity', s)?.components as Raw).find((s: Raw) => s?.Solution), venom = c.MeleeChemicalInjector && bag ? Object.entries(((bag.Solution.solution?.reagents ?? []) as Raw[])[0] ?? {}).length ? (bag.Solution.solution.reagents as Raw[])[0] : (bag.SolutionRegeneration?.generated?.reagents ?? [])[0] : null; if (venom) reagent(venom.ReagentId);
  return [[key, { id, name: rebrand(e.name ?? key), desc: rebrand(e.description ?? ''), crit: at('Critical') ?? at('Dead'), dead: at('Dead'), walk: Number(c.MovementSpeedModifier?.baseWalkSpeed ?? 2.5), run: Number(c.MovementSpeedModifier?.baseSprintSpeed ?? 4.5), bite: hurt(c.MeleeWeapon?.damage), rate: Number(c.MeleeWeapon?.attackRate ?? 1), slow: Object.entries(c.SlowOnDamage?.speedModifierThresholds ?? {}).map(([k, v]) => [Number(k), Number(v)]),
    ...(modOf(e) && { mod: modOf(e) }), ...(c.PassiveDamage && { mend: numbers(c.PassiveDamage.damage?.types) }), ...(venom && { venom: { what: venom.ReagentId, dose: Number(c.MeleeChemicalInjector.transferAmount ?? 1), max: Number((bag!.SolutionRegeneration ? bag!.Solution.solution?.maxVol : bag!.Solution.solution?.reagents?.[0]?.Quantity) ?? 30), more: Number((bag!.SolutionRegeneration?.generated?.reagents ?? [])[0]?.Quantity ?? 0) } }),
    ...(!c.Barotrauma && { vacuum: true }), ...(c.MovementAlwaysTouching && { flies: true }), ...(c.NoSlip && { sure: true }), ...(c.Prying && { pry: Number(c.Prying.speedModifier ?? 1) }), ...((c.Tag?.tags ?? []).includes('DoorBumpOpener') && { doors: true }), drops: ((c.ToolRefinable?.refineResult ?? []) as Raw[]).filter((d) => out[d.id]).map((d) => [d.id, Number(d.amount ?? 1), Number(d.prob ?? 1)]),
    pics: layers.map(pic), ...(move && { moving: `${sp?.sprite ?? home}#${move}` }), deadPics: Object.entries(look).filter(([, s]) => s && existsSync(join(src!, 'Resources/Textures', home, `${s}.png`))).map(([k, s]) => [`${home}#${s}`, /Unshaded/.test(k) ? 1 : 0]) }]];
}));
for (const [k, v] of Object.entries((want.pics ?? {}) as Record<string, Raw>)) Object.assign((beasts as Raw)[k], v);
save('beasts.json', beasts);
{ const has = (t: string) => Object.values(out).some((p) => p.item && p.tags?.includes(t)) || (want.madeTags as string[]).includes(t), ok = crafts.filter((c) => (c.steps as Raw[]).every((s) => { if (!s.tag || has(s.tag)) return true; unmade.push(`${c.id}: nothing here is a ${s.tag}`); return false; }));
  save('crafts.json', { list: ok.map(({ steps, ...c }) => ({ ...c, ...(!out[c.made]?.item && { tile: true }), steps })), missing: unmade }); console.log(`crafts: ${ok.length} recipes; ${unmade.join('; ')}`); }
save('mechs.json', { mechs, clamps, enter: 3, leave: 3, fit: 5, cellOut: 2 });
save('misc.json', { blasts, source: { repo: 'space-wizards/space-station-14', commit, licence: 'MIT' }, constants, tiles, sizes, channels, departments, names, mods, graphs, materials });

const skipped = [...skippedComponents].sort((a, b) => b[1] - a[1]);
writeFileSync(join(gen, 'IMPORT_REPORT.md'), `# SS14 import report

Source commit \`${commit}\` (${P.files} files, ${P.count} prototypes read).

- Imported entities: ${Object.keys(out).length}
- Imported jobs: ${jobs.length}
- Imported tiles: ${Object.keys(tiles).length}
- Entities in the source not imported yet: ${P.ids('entity').length - Object.keys(out).length}

## Warnings
${warnings.length ? [...new Set(warnings)].map((w) => `- ${w}`).join('\n') : '- none'}

## Components skipped on imported entities
These exist in the source data and have no behaviour in this build yet.

| Component | Entities |
|---|---|
${skipped.map(([k, n]) => `| ${k} | ${n} |`).join('\n')}
`);
console.log(`${Object.keys(out).length} entities, ${jobs.length} jobs, ${Object.keys(tiles).length} tiles; ${warnings.length} warnings; ${skipped.length} component types skipped`);
