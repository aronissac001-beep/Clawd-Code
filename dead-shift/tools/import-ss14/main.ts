// Ports Space Station 14 data (MIT) into typed JSON for the simulation.
//   node tools/import-ss14/main.ts <path to space-station-14>
// It imports only what content/import.json asks for, follows references from
// there (containers, vending stock, job gear), and reports what it skipped.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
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
  return t;
};

// ---- entity component translators -----------------------------------------
// One entry per SS14 component we understand. Anything else is counted and skipped.
const queue: string[] = [];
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
  MeleeWeapon: (c, p) => { p.melee = { damage: c.damage?.types ?? {}, rate: c.attackRate ?? 1 }; },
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
    p.vending = { stock, eject: e.components.VendingMachineEject?.ejectDelay ?? 1.2 };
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
  Stack: (c, p) => { p.stack = { type: c.stackType, count: c.count ?? 1 }; },
  Strap: (c, p) => { p.seat = { lying: c.position === 'Down' }; },
  StaticPrice: (c, p) => { p.price = c.price; },
  Fiber: () => {},
  ContainerFill: (c, p) => {
    for (const [slot, list] of Object.entries(c.containers ?? {})) {
      if (slot === 'key_slots' || slot === 'board') { if (slot === 'key_slots') for (const k of list as string[]) need(k); continue; }
      if (slot !== 'storagebase' && slot !== 'entity_storage') continue;
      p.fill = { type: 'all', children: (list as string[]).map((id) => ({ type: 'item', id: need(id) })) };
    }
  },
  StorageFill: (c, p) => {
    p.fill = { type: 'all', children: (c.contents ?? []).map((x: Raw) => ({ type: 'item', id: need(x.id), prob: x.prob, min: x.amount, max: x.maxAmount })) };
  },
  EntityTableContainerFill: (c, p) => {
    const t = c.containers?.storagebase ?? c.containers?.entity_storage;
    if (t) p.fill = table(t);
  },
  EntityStorageVisuals: () => {}, ComputerVisuals: () => {}, Sprite: () => {}, Icon: () => {}, IconSmooth: () => {},
  ContainerContainer: () => {}, ItemSlots: () => {}, UserInterface: () => {}, Appearance: () => {}, GenericVisualizer: () => {}, Transform: () => {},
};

const slotAlias: Record<string, string> = {
  innerclothing: 'jumpsuit', outerclothing: 'outer', feet: 'shoes', idcard: 'id', suitstorage: 'suitstorage', pocket: 'pocket',
  head: 'head', mask: 'mask', eyes: 'eyes', ears: 'ears', gloves: 'gloves', neck: 'neck', belt: 'belt', back: 'back',
};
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
    case 'GroupSelector': return { type: 'pick', ...base, children: (t.children ?? []).map(table) };
    case 'EntSelector': { const [min, max] = num(t.amount, 1); return { type: 'item', ...base, id: need(t.id), min, max }; }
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
  if (p.locker && !vis) delete p.locker; // body bags, morgue trays: opened by their own system, not built yet
  if (p.locker && vis) p.locker = { base: vis.stateBaseClosed ?? stateAt('Base') ?? p.sprite![0]?.state ?? 'generic', closed: vis.stateDoorClosed ?? stateAt('Door') ?? 'generic_door', open: vis.stateDoorOpen ?? 'generic_open', baseOpen: vis.stateBaseOpen, capacity: e.components.EntityStorage?.capacity ?? 30 };
  if (p.clothing) p.clothing.sprite = cleanRsi(p.clothing.sprite ?? e.components.Sprite?.sprite ?? '');
  if (p.item) p.item.sprite = cleanRsi(p.item.sprite ?? e.components.Sprite?.sprite ?? '');
  for (const l of p.sprite!) if (p.locker && l.key?.includes('StorageVisualLayers')) l.state = l.key.includes('Door') ? p.locker.closed : p.locker.base;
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
    head: depts.some((d) => d.id === 'Command'), weight: j.weight ?? 0, access: [...access].sort(),
    supervisors: rebrand(L.get(j.supervisors) ?? ''),
    base: j.startingGear ? gearOf({ startingGear: j.startingGear }) : { equipment: {}, back: [], hands: [] }, gear,
  };
}

const jobs = (want.jobs as string[]).map(importJob);
for (const group of Object.values(want.entities) as string[][]) group.forEach(need);
while (queue.length) importEntity(queue.shift()!);
// Belts and boxes accept some items by component. Keep just the component names they ask about.
const asked = new Set(Object.values(out).flatMap((p) => p.storage?.whitelistComps ?? []));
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
  return [id, Array.isArray(d.values) ? d.values : []];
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
save('prototypes.json', sorted(out));
save('jobs.json', jobs);
save('misc.json', { source: { repo: 'space-wizards/space-station-14', commit, licence: 'MIT' }, constants, tiles, sizes, channels, departments, names });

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
