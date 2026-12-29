// The station editor. Draw rooms with a finger; walls, wiring, pipes, lights and alarms look after
// themselves. The picture behind it is the real game view, so what you draw is what you will walk through.
import { DEPARTMENTS, PROTOS, PROTO_INDEX, TILES, isSolid } from '../sim/content.ts';
import { WALLS, shape } from '../sim/blueprint.ts';
import type { Problem } from '../sim/blueprint.ts';
import { ENDING, FITTING } from '../sim/map.ts';
import type { StationMap } from '../sim/map.ts';
import { KIND, KINDS, LIMIT, blank, blueprint, crewFor, finish, floorName, moved, placeable, readDraft, writeDraft } from '../sim/station.ts';
import type { Draft, Kind } from '../sim/station.ts';
import { POS, S, Writer, encodeSnapshot } from '../sim/wire.ts';
import starterText from '../content/maps/starter.station.json?raw';
import overdueText from '../content/maps/overdue.station.json?raw';
import { MAP, useMap } from './state.ts';
import type { State } from './state.ts';
import type { View } from './view.ts';
import { icon, tilePic } from './atlas.ts';
import plumbing from '../content/ours/pipes.json' with { type: 'json' };
import { buzz, glyph, h, redo, wording } from './dom.ts';
import { hasServer, keep, store } from './net.ts';

type Tool = 'look' | 'room' | 'door' | 'window' | 'thing' | 'pipe' | 'erase';
const TOOLS: [Tool, string, string][] = [['look', 'look', 'Look'], ['room', 'room', 'Rooms'], ['door', 'door', 'Doors'], ['window', 'window', 'Windows'], ['thing', 'chair', 'Things'], ['pipe', 'pipe', 'Pipes'], ['erase', 'erase', 'Erase']];
const HINT: Record<Tool, string> = {
  look: 'Drag to move about, pinch to zoom. Tap a room to change it.', room: 'Drag out a box to make a room. Start inside a room to make it bigger.',
  door: 'Tap a wall between two rooms. The right kind of door goes in.', window: 'Drag along a wall to put in glass. Drag again to take it out.',
  thing: 'Tap a tile to place it. Drag to place a row.', pipe: 'Drag to lay pipe. Air and waste pipes join the ones the station lays for itself.', erase: 'Tap to remove one thing. Drag a box to clear everything in it.',
};
const PIPE_HEX: Record<number, string> = { 8: '#5b93c9', 16: '#c0645d', 32: '#a3abb3', 64: '#e2a03c', 128: '#5fb36c' }, FACES = ['down', 'up', 'right', 'left'];
const HOME_W = 104, HOME_H = 72;
const PARTS: [string, RegExp][] = [
  ['Seats and beds', /Chair|Stool|Bench|Bed$|^RollerBed|Sofa/], ['Tables and shelves', /^(Table|Rack|Bookshelf|FilingCabinet|SmartFridge)/], ['Lockers and crates', /^(Locker|Closet|Wardrobe|Crate|SuitStorage)/], ['Computers', /^Computer/],
  ['Vending', /^Vending|Dispenser$/], ['Engineering', /Canister|^(Ame|SMES|Substation|Generator|PortableG|PortableS|Gas|Teg|Gravity|Telecom|Crystal|Emitter|RadiationCollector|SolarPanel|SpaceHeater|WeldingFuel|WaterTank|Recycler)/], ['Medical', /^(Medical|Stasis|Cryo|Operating|Morgue|Cloning|Chem|Defib)/],
  ['Signs and posters', /^(Sign|Poster|NoticeBoard|StationMap|Mirror)/], ['Plants and comfort', /^(PottedPlant|Carpet|Jukebox|Altar|DogBed)/], ['Machines', /./],
];
const partOf = (p: string) => (PROTOS[p].item ? (/^Food|^Drink/.test(p) ? 'Food and drink' : /^Clothing/.test(p) ? 'Clothes' : 'Items') : PARTS.find(([, re]) => re.test(p))![0]);
const ORDER = ['In this kind of room', ...PARTS.map((p) => p[0]), 'Items', 'Food and drink', 'Clothes'];
const LIGHTS: [string, string][] = [['Usual', ''], ['Warm', '#ffcf96'], ['Cool', '#cfe4ff'], ['Green', '#b8ffd0'], ['Violet', '#d8c4ff'], ['Red', '#ff9a8a']];
/** The furnished room that puts a missing thing right. */
const cure = (p: Problem) => (/engine/.test(p.text) ? 'engine' : /SMES|substation/.test(p.text) ? 'smes' : /gas/.test(p.text) ? 'atmos' : '');
const nice = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Saved { id: string; name: string; at: number }
export const saves = (): Saved[] => store<Saved[]>('stations', []);
export const savedText = (id: string) => store<string>(`station.${id}`, '');
export interface EditorHost { st: State; view: View; root: HTMLElement; play(plan: string): void; host(plan: string): void; leave(): void }

export class Editor {
  d: Draft = blank(); id = ''; on = false; tool: Tool = 'room';
  private at: EditorHost; private past: Draft[] = []; private next: Draft[] = []; private keys = new Map<string, number>(); private lastId = 0;
  private kind = 'medbay'; private stamp = false; private thing = 'Chair'; private recent: string[] = ['Chair', 'Table', 'PottedPlant8']; private part = ''; private pipe: number | string = 32; private face = 2;
  private x = 40; private y = 26; private z = 22; private pad = document.createElement('canvas'); private live: Problem[] = []; private all: Problem[] | null = null;
  private room = 0; private ghost: { d: Draft; x: number; y: number; from: number } | null = null; private box: [number, number, number, number] | null = null;
  private fingers = new Map<number, [number, number]>(); private pinch: { d: number; z: number; w: [number, number] } | null = null; private stroke: { sx: number; sy: number; moved: boolean; pan: boolean; tiles: Set<number>; add: boolean; last?: [number, number] } | null = null;
  private stale = true; private saveAt = 0; private mark: { k: number; until: number } | null = null;

  constructor(at: EditorHost) { this.at = at; this.pad.id = 'pad2'; this.listen(); }

  // ---- opening and closing --------------------------------------------------------------
  open(id = '') {
    const list = saves(); id ||= this.id || (list.sort((a, b) => b.at - a.at)[0]?.id ?? '');
    let d: Draft | null = null; if (id) try { d = readDraft(savedText(id)); } catch { /* lost or damaged: start from the example */ }
    this.on = true; this.at.view.plain = this.at.view.menu = true; this.at.root.hidden = false;
    this.load(d ?? readDraft(starterText), d ? id : '');
  }
  private load(d: Draft, id: string) {
    this.d = d.w === HOME_W && d.h === HOME_H ? d : d.w <= HOME_W && d.h <= HOME_H ? moved(d, HOME_W, HOME_H, (HOME_W - d.w) >> 1, (HOME_H - d.h) >> 1) : d;
    this.id = id || Math.random().toString(36).slice(2, 10); this.past = []; this.next = []; this.room = 0; this.ghost = null; this.all = null; this.keys.clear();
    this.sync(true); this.fit(); this.draw();
  }
  close() { this.flush(); this.on = false; const v = this.at.view; v.plain = false; v.resize(); this.at.root.hidden = true; this.at.root.replaceChildren(); }
  private flush() { if (!this.saveAt) return; this.saveAt = 0; if (!this.d.rooms.length) return; keep(`station.${this.id}`, writeDraft(this.d)); keep('stations', [...saves().filter((s) => s.id !== this.id), { id: this.id, name: this.d.name, at: Date.now() }]); }
  private fit() {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; this.d.area.forEach((a, k) => { if (a) { const x = k % this.d.w, y = Math.floor(k / this.d.w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
    if (x1 < 0) { this.x = this.d.w / 2; this.y = this.d.h / 2; this.z = 24; return; }
    this.x = (x0 + x1 + 1) / 2; this.y = (y0 + y1 + 1) / 2; this.z = Math.max(9, Math.min(30, Math.min(innerWidth / (x1 - x0 + 5), (innerHeight - 260) / (y1 - y0 + 5)))); this.stale = true;
  }

  // ---- changing it -----------------------------------------------------------------------
  /** Every change goes through here, so every change can be undone. */
  private change(f: (d: Draft) => Draft | null | void) {
    const n = f({ ...this.d }); if (!n) return false; this.past.push(this.d); if (this.past.length > 80) this.past.shift(); this.next = []; this.d = n; this.after(); return true;
  }
  private after() { this.all = null; this.saveAt = performance.now() + 700; this.sync(); this.buttons(); }
  private step(from: Draft[], to: Draft[]) { const d = from.pop(); if (!d) return; to.push(this.d); this.d = d; if (this.room > d.rooms.length) this.room = 0; this.ghost = null; this.after(); this.strip(); }
  undo() { this.step(this.past, this.next); } redo() { this.step(this.next, this.past); }

  /** Works out the walls again and tells the view only what is different. */
  private sync(fresh = false) {
    const s = shape(blueprint(this.d)), old = MAP, { st, view } = this.at, names = (m: StationMap, k: number) => (m.floors[m.floor[k] - 1] ?? '') + (m.walls[m.wall[k] - 1] ?? '');
    const map: StationMap = { id: 'draft', name: this.d.name, w: s.W, h: s.H, floors: s.floors, walls: WALLS, areas: s.rooms.map((r) => ({ id: r.id, name: r.name, dept: r.dept, maint: !!r.maint })), floor: s.floor, wall: s.wall, area: s.area, under: this.under(s.W * s.H), entities: s.entities, spawns: {}, lateSpawns: [], slots: {} };
    this.live = s.problems; useMap(map); this.stale = true;
    if (fresh || old.w !== map.w || old.h !== map.h) { st.reset(0); this.keys.clear(); view.station(); }
    else { for (let k = 0; k < map.floor.length; k++) if (names(old, k) !== names(map, k) || old.under[k] !== map.under[k]) st.redraw.push(k); st.redraw.push(...view.redoors()); }
    const now = new Map<string, number>(), updates: any[] = [];
    for (const e of map.entities) {
      let key = `${e.p},${e.x},${e.y},${e.d ?? 0}`; while (now.has(key)) key += '+'; let id = this.keys.get(key);
      if (id == null) { id = ++this.lastId; const lit = /light/i.test(e.p) ? S.on : 0; updates.push({ id, proto: PROTO_INDEX.get(e.p)!, x: (e.x + 0.5) * POS, y: (e.y + 0.5) * POS, state: PROTOS[e.p].door ? 0 : (e.d ?? 0) | lit, extra: undefined }); } now.set(key, id);
    }
    const removed = [...this.keys].filter(([k]) => !now.has(k)).map(([, id]) => id); this.keys = now; if (this.lastId > 60_000) { this.lastId = 0; this.sync(true); return; }
    st.snapshot(encodeSnapshot(new Writer(), { tick: 1, ack: 0, x: 0, y: 0, factor: 1, dir: 0, updates, removed }));
  }
  private k(x: number, y: number) { return y * this.d.w + x; }
  private inb(x: number, y: number) { return x >= 3 && y >= 3 && x < this.d.w - 3 && y < this.d.h - 3; }
  /** Could this tile join room `r`? Not if it would knock through the wall of another. */
  private clear(area: number[], x: number, y: number, r: number) { if (!this.inb(x, y)) return false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = area[this.k(x + dx, y + dy)]; if (a && a !== r) return false; } return true; }
  private tidy(d: Draft): Draft { // walls and what hung on them go when a room takes their place, or when nothing is left to hold them
    const near = (x: number, y: number) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (d.area[this.k(x + dx, y + dy)]) return true; return false; };
    d.doors = d.doors.filter(([, x, y]) => !d.area[this.k(x, y)] && near(x, y)); d.windows = d.windows.filter(([x, y]) => !d.area[this.k(x, y)] && near(x, y)); d.locks = d.locks.filter(([x, y]) => d.area[this.k(x, y)]); if (d.pipes) d.pipes = d.pipes.filter(([x, y]) => d.area[this.k(x, y)]);
    d.things = d.things.filter(([, x, y, of]) => d.area[this.k(x, y)] || (of && near(x, y))); return d;
  }
  private span(b: [number, number, number, number]) { return [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])]; }

  private build(b: [number, number, number, number]) {
    const from = this.inb(b[0], b[1]) ? this.d.area[this.k(b[0], b[1])] : 0, [x0, y0, x1, y1] = this.span(b); let made = 0, full = '';
    this.change((d) => {
      d.area = d.area.slice(); d.rooms = d.rooms.slice(); let r = from;
      if (!r) { if (new Set(d.area).size > LIMIT.rooms) { full = 'No more rooms will fit.'; return null; } const k = KIND[this.kind]; r = d.rooms.push({ kind: k.id, name: k.name, floor: k.floor }); }
      const want: number[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!d.area[this.k(x, y)] && this.clear(this.d.area, x, y, r)) want.push(this.k(x, y));
      if (d.area.reduce((n, a) => n + (a ? 1 : 0), 0) + want.length > LIMIT.tiles) { full = 'The station is as big as it can be.'; return null; }
      if (!want.length) return null; for (const k of want) d.area[k] = r; made = r; return this.tidy(d);
    });
    if (full) this.say(full); else if (!made) this.say(from ? 'There is no space to grow that way.' : 'Too close to another room. Leave a tile between for the wall.'); else { buzz(12); this.room = made; if (!from) this.say(`${this.d.rooms[made - 1].name}. ${this.d.rooms.length === 1 ? 'Now draw another beside it.' : 'It needs a door.'}`); }
  }
  /** The door that suits the rooms on both sides: the pickier one decides. */
  private doorFor(x: number, y: number): string | null {
    const a = (dx: number, dy: number) => this.d.area[this.k(x + dx, y + dy)], ns = [a(0, -1), a(0, 1)], ew = [a(-1, 0), a(1, 0)];
    const two = ns[0] && ns[1] && ns[0] !== ns[1] ? ns : ew[0] && ew[1] && ew[0] !== ew[1] ? ew : null;
    if (!two) return (ns[0] || ns[1]) && !ew[0] && !ew[1] || (ew[0] || ew[1]) && !ns[0] && !ns[1] ? 'AirlockExternalGlassLocked' : null;
    const [p, q] = two.map((r) => KIND[this.d.rooms[r - 1].kind]); if (p.shuttle || q.shuttle) return 'AirlockGlassShuttle'; if (p.maint || q.maint) return 'AirlockMaintLocked';
    const rank = (k: Kind) => (/^AirlockGlass$|^Airlock$/.test(k.door) ? 0 : /Glass/.test(k.door) ? 1 : 2); return rank(p) >= rank(q) ? p.door : q.door;
  }
  private door(x: number, y: number) {
    let best: [number, number, string] | null = null, bd = 9; // a fingertip covers more than one tile, so take the nearest that works
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const tx = Math.floor(x) + dx, ty = Math.floor(y) + dy; if (!this.inb(tx, ty) || this.d.area[this.k(tx, ty)]) continue; const id = this.doorFor(tx, ty), dist = Math.hypot(tx + 0.5 - x, ty + 0.5 - y) + (id === 'AirlockExternalGlassLocked' ? 0.35 : 0); if (id && dist < bd) { bd = dist; best = [tx, ty, id]; } }
    if (!best) { this.say('A door goes in a wall, between two rooms.'); return; } const [tx, ty, id] = best, old = this.d.doors.find((t) => t[1] === tx && t[2] === ty);
    if (old) { this.say(`${nice(PROTOS[old[0]].name)}. Use the eraser to take it out.`); return; } if (this.d.doors.length >= LIMIT.doors) return this.say('No more doors will fit.');
    const step = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([a, b]) => this.k(tx + a, ty + b)); buzz(12);
    let shifted = false; this.change((d) => { d.doors = [...d.doors, [id, tx, ty]]; d.windows = d.windows.filter((w) => w[0] !== tx || w[1] !== ty); const n = d.things.filter((t) => !step.includes(this.k(t[1], t[2])) || !isSolid(PROTOS[t[0]])); shifted = n.length < d.things.length; d.things = n; return d; });
    this.say(`${nice(PROTOS[id].name)}${id === 'AirlockExternalGlassLocked' ? ', straight out to space' : ''}.${shifted ? ' Furniture in the way was removed.' : ''}`);
  }
  private wallAt(x: number, y: number) { return this.inb(x, y) && !this.d.area[this.k(x, y)] && MAP.wall[this.k(x, y)] > 0 && !this.d.doors.some((t) => t[1] === x && t[2] === y); }
  private paintWindows(tiles: Set<number>, add: boolean) { if (!tiles.size) return this.say('Windows go in walls.'); buzz(8); this.change((d) => { const has = new Set(d.windows.map(([x, y]) => this.k(x, y))); for (const k of tiles) if (add) has.add(k); else has.delete(k); if (has.size > LIMIT.windows) return null; d.windows = [...has].map((k) => [k % d.w, Math.floor(k / d.w)]); return d; }); }
  private place(tiles: Set<number>) {
    const p = PROTOS[this.thing], wallish = /WallMounted/.test(p.depth ?? '') || /^(Sign|Poster)/.test(this.thing); let n = 0, why = '';
    this.change((d) => {
      d.things = d.things.slice(); for (const k of tiles) {
        const x = k % d.w, y = Math.floor(k / d.w), of = d.area[k] || (wallish && this.wallAt(x, y) ? [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([a, b]) => d.area[this.k(x + a, y + b)]).find((v) => v) ?? 0 : 0), here = d.things.filter((t) => t[1] === x && t[2] === y);
        if (!of) { why = 'Things go on a floor, inside a room.'; continue; } if (here.some((t) => t[0] === this.thing) && !p.item) { why = 'There is one there already.'; continue; } if (here.length >= LIMIT.perTile) { why = 'That tile is full.'; continue; }
        if (isSolid(p) && here.some((t) => isSolid(PROTOS[t[0]]))) { why = `${nice(PROTOS[here.find((t) => isSolid(PROTOS[t[0]]))![0]].name)} is in the way.`; continue; }
        if (isSolid(p) && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([a, b]) => d.doors.some((t) => t[1] === x + a && t[2] === y + b))) { why = 'That would block the door.'; continue; }
        if (d.things.length >= LIMIT.things) { why = 'The station can hold no more things.'; break; } d.things.push(d.area[k] ? [this.thing, x, y] : [this.thing, x, y, of]); n++;
      } return n ? d : null;
    });
    if (n) { buzz(8); this.recent = [this.thing, ...this.recent.filter((r) => r !== this.thing)].slice(0, 8); } else if (why) this.say(why);
  }
  private under(n: number) { const u = new Array<number>(n).fill(0); for (const [x, y, bits] of this.d.pipes ?? []) u[this.k(x, y)] = bits; return u; }
  /** Lays pipe in one colour, or sets one machine down on the pipes, facing the way it is turned. */
  private plumb(tiles: Set<number>) {
    const p = this.pipe; let n = 0, why = '';
    this.change((d) => {
      const all = new Map((d.pipes ?? []).map((q) => [this.k(q[0], q[1]), q] as const)), here = (k: number) => d.things.filter((t) => t[1] === k % d.w && t[2] === Math.floor(k / d.w)); d.things = d.things.slice();
      for (const k of tiles) {
        if (!d.area[k]) { why = 'Pipes run under a floor, inside a room.'; continue; } const was = all.get(k), x = k % d.w, y = Math.floor(k / d.w), fixed = here(k).find((t) => FITTING.test(t[0]) || ENDING.test(t[0]));
        if (typeof p === 'number') { if (fixed && FITTING.test(fixed[0])) { why = 'The pipe stops at the machine there.'; continue; } if (was && was[2] & p) { n++; continue; } all.set(k, [x, y, (was?.[2] ?? 0) | p, was?.[3] ?? -1]); n++; continue; }
        if (fixed) { d.things = d.things.filter((t) => t !== fixed); if (fixed[0] === p && was?.[3] === this.face) { why = 'It is there already.'; d.things.push(fixed); continue; } } else if (here(k).some((t) => isSolid(PROTOS[t[0]]))) { why = 'Something is in the way.'; continue; }
        if (!FITTING.test(p) && !was?.[2]) { why = 'That goes on top of a pipe. Lay one first.'; if (fixed) d.things.push(fixed); continue; } if (d.things.length >= LIMIT.things) { why = 'The station can hold no more things.'; break; } d.things.push([p, x, y]); all.set(k, [x, y, FITTING.test(p) ? 0 : was![2], this.face]); n++;
      } d.pipes = [...all.values()]; return n ? d : null;
    }); if (n) buzz(8); else if (why) this.say(why);
  }
  private pipeSheet() {
    const go = (p: number | string) => { buzz(6); this.pipe = p; this.shut(); this.strip(); };
    this.up('Pipes', h('h3', {}, 'Pipe'), h('div', { class: 'hues' }, plumbing.lay.map(([, name, bit]) => h('button', { class: `hue${this.pipe === bit ? ' on' : ''}`, style: { '--c': PIPE_HEX[bit as number] }, onclick: () => go(bit as number) }, h('i', {}), String(name).replace(/ pipe$/, '')))),
      h('h3', {}, 'Machines'), h('div', { class: 'things' }, plumbing.make.filter((p) => placeable(p)).map((p) => h('button', { class: p === this.pipe ? 'on' : '', onclick: () => go(p) }, icon(p), h('span', {}, nice(PROTOS[p].name))))));
  }
  private rub(x: number, y: number) {
    const k = this.k(x, y); let what = '';
    this.change((d) => {
      const i = d.things.findLastIndex((t) => t[1] === x && t[2] === y); if (i >= 0) { what = PROTOS[d.things[i][0]].name; if (FITTING.test(d.things[i][0]) || ENDING.test(d.things[i][0])) d.pipes = d.pipes?.map((q) => (q[0] === x && q[1] === y ? [q[0], q[1], q[2], -1] as [number, number, number, number] : q)).filter((q) => q[2]); d.things = d.things.filter((_, j) => j !== i); return d; }
      const lock = d.locks.findIndex((t) => t[0] === x && t[1] === y); if (lock >= 0) { what = 'firelock'; d.locks = d.locks.filter((_, j) => j !== lock); return d; }
      if (d.doors.some((t) => t[1] === x && t[2] === y)) { what = 'door'; d.doors = d.doors.filter((t) => t[1] !== x || t[2] !== y); return d; }
      if (d.windows.some((t) => t[0] === x && t[1] === y)) { what = 'window'; d.windows = d.windows.filter((t) => t[0] !== x || t[1] !== y); return d; }
      if (d.pipes?.some((q) => q[0] === x && q[1] === y)) { what = 'pipe'; d.pipes = d.pipes.filter((q) => q[0] !== x || q[1] !== y); return d; }
      if (d.area[k]) { what = 'floor'; d.area = d.area.slice(); d.area[k] = 0; return this.tidy(d); } return null;
    });
    if (what) { buzz(8); this.say(`${nice(what)} removed.`); }
  }
  private rubBox(b: [number, number, number, number]) {
    const [x0, y0, x1, y1] = this.span(b), out = (x: number, y: number) => x < x0 || x > x1 || y < y0 || y > y1;
    buzz(12); this.change((d) => { d.area = d.area.map((a, k) => (out(k % d.w, Math.floor(k / d.w)) ? a : 0)); d.things = d.things.filter((t) => out(t[1], t[2])); d.doors = d.doors.filter((t) => out(t[1], t[2])); d.windows = d.windows.filter((t) => out(...t)); d.locks = d.locks.filter((t) => out(t[0], t[1])); if (d.pipes) d.pipes = d.pipes.filter((t) => out(t[0], t[1])); return this.tidy(d); });
  }

  // ---- furnished rooms and moving ----------------------------------------------------------
  /** A room on its own little sheet, to carry about before setting it down. */
  private carry(d: Draft, from = 0) { this.ghost = { d, from, x: Math.round(this.x - d.w / 2), y: Math.round(this.y - d.h / 2) }; this.stale = true; this.strip(); }
  private sample(k: Kind): Draft { const w = k.w!, hh = k.h!; return { v: 1, name: '', w, h: hh, rooms: [{ kind: k.id, name: k.name, floor: k.floor }], area: new Array(w * hh).fill(1), things: k.cells!.filter(([p]) => placeable(p)).map((c) => [...c] as [string, number, number]), doors: [], windows: [], locks: [] }; }
  private lift(r: number): Draft {
    const d = this.d, ks = d.area.flatMap((a, k) => (a === r ? [k] : [])), xs = ks.map((k) => k % d.w), ys = ks.map((k) => Math.floor(k / d.w)), x0 = xs.reduce((a, b) => Math.min(a, b)), y0 = ys.reduce((a, b) => Math.min(a, b)), w = xs.reduce((a, b) => Math.max(a, b)) - x0 + 1, hh = ys.reduce((a, b) => Math.max(a, b)) - y0 + 1;
    const area = new Array(w * hh).fill(0); for (const k of ks) area[(Math.floor(k / d.w) - y0) * w + (k % d.w) - x0] = 1;
    return { v: 1, name: '', w, h: hh, rooms: [{ ...d.rooms[r - 1] }], area, things: d.things.filter((t) => d.area[this.k(t[1], t[2])] === r).map((t) => [t[0], t[1] - x0, t[2] - y0]), doors: [], windows: [], ...(d.pipes && { pipes: d.pipes.filter((t) => d.area[this.k(t[0], t[1])] === r).map((t) => [t[0] - x0, t[1] - y0, t[2], t[3]] as [number, number, number, number]) }), locks: d.locks.filter((t) => d.area[this.k(t[0], t[1])] === r).map((t) => [t[0] - x0, t[1] - y0, t[2]]) };
  }
  private bare(d: Draft, r: number): Draft { if (r) { d.things = d.things.filter((t) => d.area[this.k(t[1], t[2])] !== r && t[3] !== r); d.locks = d.locks.filter((t) => d.area[this.k(t[0], t[1])] !== r); if (d.pipes) d.pipes = d.pipes.filter((t) => d.area[this.k(t[0], t[1])] !== r); d.area = d.area.map((a) => (a === r ? 0 : a)); } return d; }
  private fits(g = this.ghost!) { const area = g.from ? this.d.area.map((a) => (a === g.from ? 0 : a)) : this.d.area; return g.d.area.every((a, k) => !a || this.clear(area, (k % g.d.w) + g.x, Math.floor(k / g.d.w) + g.y, 0)); }
  private drop() {
    const g = this.ghost!; if (!this.fits(g)) { this.say('It does not fit there. Leave a tile between rooms for the wall.'); buzz([20, 40, 20]); return; } let r = g.from;
    const ok = this.change((d) => {
      if (g.from) this.bare(d, g.from); d.area = d.area.slice(); d.rooms = d.rooms.slice(); if (!r) { if (new Set(d.area).size > LIMIT.rooms) return null; r = d.rooms.push(g.d.rooms[0]); }
      if (d.things.length + g.d.things.length > LIMIT.things || d.area.filter((a) => a).length + g.d.area.length > LIMIT.tiles) return null;
      g.d.area.forEach((a, k) => { if (a) d.area[this.k((k % g.d.w) + g.x, Math.floor(k / g.d.w) + g.y)] = r; }); d.things = [...d.things, ...g.d.things.map((t) => [t[0], t[1] + g.x, t[2] + g.y] as [string, number, number])]; if (g.d.pipes?.length) d.pipes = [...(d.pipes ?? []), ...g.d.pipes.map((t) => [t[0] + g.x, t[1] + g.y, t[2], t[3]] as [number, number, number, number])]; d.locks = [...d.locks, ...g.d.locks.map((t) => [t[0] + g.x, t[1] + g.y, t[2]] as [number, number, number])]; return this.tidy(d);
    });
    if (!ok) { this.say('The station can hold no more.'); return; } this.ghost = null; this.room = r; this.say('Set down. It needs a door.'); buzz(14); this.strip();
  }

  // ---- fingers -------------------------------------------------------------------------------
  private tile(x: number, y: number): [number, number] { const w = this.at.view.toWorld(x, y); return [Math.floor(w[0]), Math.floor(w[1])]; }
  private listen() {
    const p = this.pad, off = (e: PointerEvent) => { this.fingers.delete(e.pointerId); if (this.fingers.size < 2) this.pinch = null; };
    p.addEventListener('pointerdown', (e) => {
      e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.(); try { p.setPointerCapture(e.pointerId); } catch { /* already gone */ } this.fingers.set(e.pointerId, [e.clientX, e.clientY]); this.toast.classList.remove('up');
      if (this.fingers.size === 2) { this.stroke = null; this.box = null; const [a, b] = [...this.fingers.values()]; this.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: this.z, w: this.at.view.toWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) }; this.stale = true; return; }
      if (this.fingers.size > 2) return; const [tx, ty] = this.tile(e.clientX, e.clientY), g = this.ghost, on = !!g && tx >= g.x - 1 && ty >= g.y - 1 && tx <= g.x + g.d.w && ty <= g.y + g.d.h;
      this.stroke = { sx: e.clientX, sy: e.clientY, moved: false, pan: (this.tool === 'look' && !g) || (!!g && !on) || e.button > 0, tiles: new Set(), add: !this.d.windows.some((w) => w[0] === tx && w[1] === ty) };
      if (!g && !this.stroke.pan) { if (this.tool === 'room' || this.tool === 'erase') this.box = [tx, ty, tx, ty]; this.brush(tx, ty); } this.stale = true;
    });
    p.addEventListener('pointermove', (e) => {
      const f = this.fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f[0], dy = e.clientY - f[1]; this.fingers.set(e.pointerId, [e.clientX, e.clientY]); this.stale = true;
      if (this.pinch && this.fingers.size >= 2) { const [a, b] = [...this.fingers.values()], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; this.z = Math.max(5, Math.min(64, (this.pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / this.pinch.d)); this.x = this.pinch.w[0] - (mx - innerWidth / 2) / this.z; this.y = this.pinch.w[1] - (my - innerHeight / 2) / this.z; this.bound(); return; }
      const s = this.stroke; if (!s) return; if (!s.moved && Math.hypot(e.clientX - s.sx, e.clientY - s.sy) < 7) return; s.moved = true;
      if (s.pan) { this.x -= dx / this.z; this.y -= dy / this.z; this.bound(); return; }
      if (this.ghost) { const [ax, ay] = this.at.view.toWorld(s.sx, s.sy), [bx, by] = this.at.view.toWorld(e.clientX, e.clientY), mx = Math.round(bx - ax), my = Math.round(by - ay); if (mx || my) { this.ghost.x += mx; this.ghost.y += my; s.sx += mx * this.z; s.sy += my * this.z; } return; }
      const [tx, ty] = this.tile(e.clientX, e.clientY); if (this.box) { this.box[2] = tx; this.box[3] = ty; } this.brush(tx, ty);
    });
    p.addEventListener('pointerup', (e) => {
      const s = this.stroke; off(e); if (!s || this.fingers.size) return; this.stroke = null; const [tx, ty] = this.tile(e.clientX, e.clientY), b = this.box; this.box = null; this.stale = true;
      if (this.ghost) { if (!s.moved && s.pan) { this.ghost.x = tx - (this.ghost.d.w >> 1); this.ghost.y = ty - (this.ghost.d.h >> 1); } return; } if (s.pan) { if (!s.moved && e.button < 1) this.tap(tx, ty); return; }
      if (this.tool === 'room') { if (b && s.moved) this.build(b); else { const r = this.inb(tx, ty) ? this.d.area[this.k(tx, ty)] : 0; if (r) { this.room = r; this.say(`${this.d.rooms[r - 1].name}. Drag from inside it to make it bigger.`); } else this.say(HINT.room); } }
      else if (this.tool === 'door') { if (this.inb(tx, ty)) this.door(...this.at.view.toWorld(e.clientX, e.clientY)); }
      else if (this.tool === 'window') this.paintWindows(s.tiles, s.add); else if (this.tool === 'thing') this.place(s.tiles); else if (this.tool === 'pipe') this.plumb(s.tiles);
      else if (this.tool === 'erase' && b) { if (s.moved && (b[0] !== b[2] || b[1] !== b[3])) this.rubBox(b); else if (this.inb(tx, ty)) this.rub(tx, ty); }
    });
    p.addEventListener('pointercancel', (e) => { off(e); this.stroke = null; this.box = null; this.stale = true; }); p.addEventListener('contextmenu', (e) => e.preventDefault());
    p.addEventListener('wheel', (e) => { e.preventDefault(); const w = this.at.view.toWorld(e.clientX, e.clientY); this.z = Math.max(5, Math.min(64, this.z * Math.exp(-e.deltaY * 0.0015))); this.x = w[0] - (e.clientX - innerWidth / 2) / this.z; this.y = w[1] - (e.clientY - innerHeight / 2) / this.z; this.bound(); }, { passive: false });
    // Held keys move the view, and numbers pick a tool.
    addEventListener('keydown', (e) => { if (!this.on || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return; if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) { e.preventDefault(); this.held.add(e.code); } const t = /^Digit(\d)$/.exec(e.code), pick = t && !e.repeat ? TOOLS[Number(t[1]) - 1] : null; if (pick) this.pick(pick[0]); if (e.key === 'Escape' && !this.sheet.hidden) this.shut(); });
    addEventListener('keyup', (e) => this.held.delete(e.code)); addEventListener('blur', () => this.held.clear());
    addEventListener('keydown', (e) => { if (!this.on || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName) || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return; e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); });
    addEventListener('pagehide', () => { if (this.on) this.flush(); }); document.addEventListener('visibilitychange', () => { if (this.on && document.hidden) this.flush(); });
  }
  /** A quick finger skips tiles, so fill in the line since last time. */
  private brush(x: number, y: number) { const s = this.stroke!, [px, py] = s.last ?? [x, y], n = Math.max(1, Math.abs(x - px), Math.abs(y - py)); s.last = [x, y]; for (let i = 0; i <= n; i++) this.dab(Math.round(px + ((x - px) * i) / n), Math.round(py + ((y - py) * i) / n)); }
  private dab(x: number, y: number) { const s = this.stroke!; if (!this.inb(x, y)) return; if (this.tool === 'thing' || (this.tool === 'pipe' && (typeof this.pipe === 'number' || !s.tiles.size))) s.tiles.add(this.k(x, y)); else if (this.tool === 'window' && this.wallAt(x, y)) s.tiles.add(this.k(x, y)); }
  private bound() { this.x = Math.max(0, Math.min(this.d.w, this.x)); this.y = Math.max(0, Math.min(this.d.h, this.y)); this.stale = true; }
  private tap(x: number, y: number) { const r = this.inb(x, y) ? this.d.area[this.k(x, y)] : 0; this.room = r; this.stale = true; buzz(6); if (r) this.roomSheet(r); else this.strip(); }

  // ---- drawing over the picture --------------------------------------------------------------------
  private held = new Set<string>();
  frame(now: number, dt: number) {
    if (this.held.size) { const k = (...c: string[]) => (c.some((q) => this.held.has(q)) ? 1 : 0), v = (dt * 620) / this.z; this.x += (k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')) * v; this.y += (k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp')) * v; this.bound(); }
    const v = this.at.view, r = Math.min(devicePixelRatio || 1, 2); v.scale = Math.round(this.z * r) / r; v.shiftX = 0; v.shiftY = 0; v.xray = true; v.frame(this.at.st, [this.x, this.y], now, dt);
    if (this.saveAt && now > this.saveAt) this.flush(); if (this.mark && now > this.mark.until) { this.mark = null; this.stale = true; } if (!this.stale && !this.mark) return; this.stale = false;
    const c = this.pad, W = innerWidth, H = innerHeight; if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); } const g = c.getContext('2d')!, z = v.scale, d = this.d; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    const P = (x: number, y: number) => v.toScreen(x, y), rect = (x0: number, y0: number, x1: number, y1: number) => { const [a, b] = P(x0, y0); g.rect(a, b, (x1 - x0) * z, (y1 - y0) * z); };
    if (z >= 12 && this.tool !== 'look') { g.strokeStyle = '#ffffff1f'; g.lineWidth = 1; g.beginPath(); const [ox, oy] = P(0, 0); for (let x = Math.max(0, Math.floor(-ox / z)); x <= Math.min(d.w, (W - ox) / z); x++) { const a = Math.round(ox + x * z) + 0.5; g.moveTo(a, Math.max(0, oy)); g.lineTo(a, Math.min(H, oy + d.h * z)); } for (let y = Math.max(0, Math.floor(-oy / z)); y <= Math.min(d.h, (H - oy) / z); y++) { const b = Math.round(oy + y * z) + 0.5; g.moveTo(Math.max(0, ox), b); g.lineTo(Math.min(W, ox + d.w * z), b); } g.stroke(); }
    g.strokeStyle = '#7fd0c4aa'; g.lineWidth = 2; g.setLineDash([10, 8]); g.beginPath(); rect(3, 3, d.w - 3, d.h - 3); g.stroke(); g.setLineDash([]);
    if (this.room && !this.ghost) { g.strokeStyle = '#f2efe6'; g.lineWidth = 3; g.beginPath(); d.area.forEach((a, k) => { if (a !== this.room) return; const x = k % d.w, y = Math.floor(k / d.w), [sx, sy] = P(x, y); if (d.area[k - 1] !== a) { g.moveTo(sx, sy); g.lineTo(sx, sy + z); } if (d.area[k + 1] !== a) { g.moveTo(sx + z, sy); g.lineTo(sx + z, sy + z); } if (d.area[k - d.w] !== a) { g.moveTo(sx, sy); g.lineTo(sx + z, sy); } if (d.area[k + d.w] !== a) { g.moveTo(sx, sy + z); g.lineTo(sx + z, sy + z); } }); g.stroke(); }
    const flag = (k: number, big = 1) => { const [x, y] = P((k % d.w) + 0.5, Math.floor(k / d.w) + 0.5), s = Math.max(9, z * 0.42) * big; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.8); g.lineTo(x - s, y + s * 0.8); g.closePath(); g.fillStyle = '#e4502f'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#161d1c'; g.stroke(); g.fillStyle = '#fff'; g.fillRect(x - 1.2, y - s * 0.35, 2.4, s * 0.6); g.fillRect(x - 1.2, y + s * 0.4, 2.4, 2.4); };
    for (const p of [...(this.all ?? []), ...this.live]) if (p.k != null) flag(p.k);
    if (z < 26 || this.tool === 'look') { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${Math.max(10, Math.min(16, z * 0.8))}px 'Barlow Condensed',sans-serif`; const m = new Map<number, [number, number, number, number]>(); d.area.forEach((a, k) => { if (!a) return; const x = k % d.w, y = Math.floor(k / d.w), q = m.get(a); if (!q) m.set(a, [x, y, x, y]); else { q[0] = Math.min(q[0], x); q[2] = Math.max(q[2], x); q[3] = y; } }); g.lineJoin = 'round';
      for (const [a, q] of m) { const t = d.rooms[a - 1].name, w = (q[2] - q[0] + 1) * z, [x, y] = P((q[0] + q[2] + 1) / 2, (q[1] + q[3] + 1) / 2), words = t.split(' '), lines: string[] = []; for (const o of words) { const l = lines.at(-1); if (l && g.measureText(`${l} ${o}`).width < w) lines[lines.length - 1] = `${l} ${o}`; else lines.push(o); } if (lines.some((l) => g.measureText(l).width > w * 1.15) || lines.length * 14 > (q[3] - q[1] + 1) * z) continue; g.lineWidth = 4; g.strokeStyle = '#0b1010d9'; g.fillStyle = '#fff'; lines.forEach((l, i) => { const ty = y + (i - (lines.length - 1) / 2) * Math.max(11, Math.min(17, z * 0.85)); g.strokeText(l, x, ty); g.fillText(l, x, ty); }); } }
    if (this.box) { const [x0, y0, x1, y1] = this.span(this.box), rm = this.tool === 'erase', from = !rm && this.inb(this.box[0], this.box[1]) ? d.area[this.k(this.box[0], this.box[1])] : 0; g.fillStyle = rm ? '#e4502f55' : '#7fd0c455'; g.beginPath();
      if (rm) rect(x0, y0, x1 + 1, y1 + 1); else for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.inb(x, y) && !d.area[this.k(x, y)] && this.clear(d.area, x, y, from || -1)) rect(x, y, x + 1, y + 1); g.fill();
      g.strokeStyle = rm ? '#ff7a55' : '#7fd0c4'; g.lineWidth = 2; g.beginPath(); rect(x0, y0, x1 + 1, y1 + 1); g.stroke(); const [sx, sy] = P((x0 + x1 + 1) / 2, y0); g.font = "600 18px 'Barlow Condensed',sans-serif"; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.lineWidth = 5; g.strokeStyle = '#0b1010'; g.fillStyle = '#fff'; const t = `${x1 - x0 + 1} by ${y1 - y0 + 1}`; g.strokeText(t, sx, Math.max(110, sy - 6)); g.fillText(t, sx, Math.max(110, sy - 6)); }
    if (this.stroke && this.stroke.tiles.size) { g.fillStyle = this.tool === 'window' && !this.stroke.add ? '#e4502f66' : '#7fd0c466'; g.beginPath(); for (const k of this.stroke.tiles) rect(k % d.w, Math.floor(k / d.w), (k % d.w) + 1, Math.floor(k / d.w) + 1); g.fill(); }
    if (this.ghost) { const o = this.ghost, ok = this.fits(o); g.fillStyle = ok ? '#20493fdd' : '#5a251cdd'; g.beginPath(); o.d.area.forEach((a, k) => { if (a) rect(o.x + (k % o.d.w), o.y + Math.floor(k / o.d.w), o.x + (k % o.d.w) + 1, o.y + Math.floor(k / o.d.w) + 1); }); g.fill(); g.imageSmoothingEnabled = false; for (const [p, x, y] of o.d.things) { const [a, b] = P(o.x + x, o.y + y); g.drawImage(this.pic(p), a, b, z, z); } g.strokeStyle = ok ? '#7fd0c4' : '#ff7a55'; g.lineWidth = 3; g.beginPath(); rect(o.x, o.y, o.x + o.d.w, o.y + o.d.h); g.stroke(); }
    if (this.mark) { const f = (this.mark.until - now) / 2200, [x, y] = P((this.mark.k % d.w) + 0.5, Math.floor(this.mark.k / d.w) + 0.5); g.strokeStyle = '#ffd98a'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, z * (1 + (f * 6) % 1), 0, 7); g.stroke(); }
  }
  private pics = new Map<string, HTMLCanvasElement>(); private pic(p: string) { let c = this.pics.get(p); if (!c) this.pics.set(p, (c = icon(p))); return c; }

  // ---- buttons ------------------------------------------------------------------------------------
  private tray = h('div', { id: 'tray' }); private toast = h('p', { id: 'said', role: 'status' }); private sheet = h('div', { id: 'esheet', hidden: true }); private saidT = 0;
  say(t: string) { this.toast.textContent = wording.say(t); this.toast.classList.add('up'); clearTimeout(this.saidT); this.saidT = window.setTimeout(() => this.toast.classList.remove('up'), 3400); }
  private bar: HTMLButtonElement[] = [];
  private buttons() { const [u, r] = this.bar; if (u) { u.disabled = !this.past.length; r.disabled = !this.next.length; } const n = this.at.root.querySelector('#ename b'); if (n) n.textContent = this.d.name; }
  draw() {
    const round = (g: string, label: string, fn: () => void, cls = 'round') => h('button', { class: cls, 'aria-label': label, onclick: () => { buzz(6); fn(); } }, glyph(g)) as HTMLButtonElement;
    this.bar = [round('undo', 'Undo', () => this.undo()), round('redo', 'Redo', () => this.redo())];
    this.at.root.replaceChildren(this.pad, h('header', { id: 'ebar' }, round('back', 'Back to the title', () => { this.close(); this.at.leave(); }), h('button', { id: 'ename', onclick: () => { buzz(6); this.stationSheet(); } }, h('b', {}, this.d.name), h('small', {}, 'My stations')), ...this.bar, h('button', { id: 'eplay', onclick: () => { buzz(8); this.checkSheet(); } }, glyph('play'), 'Play')),
      this.toast, h('footer', { id: 'etools' }, this.tray, h('nav', {}, TOOLS.map(([t, g, label], i) => h('button', { 'data-tool': t, class: t === this.tool ? 'on' : '', 'aria-pressed': String(t === this.tool), onclick: () => { buzz(6); this.pick(t); } }, glyph(g), label, h('kbd', {}, i + 1))))), this.sheet);
    this.shut(); this.buttons(); this.strip(); this.say(HINT[this.tool]); this.stale = true;
  }
  pick(t: Tool) { this.tool = t; this.ghost = null; this.shut(); for (const b of this.at.root.querySelectorAll<HTMLElement>('#etools nav button')) { const on = b.dataset.tool === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } this.strip(); this.say(HINT[t]); this.stale = true; }
  /** What the tool in hand is set to. */
  private strip() {
    const btn = (label: string, fn: () => void, cls = 'pill') => h('button', { class: cls, onclick: () => { buzz(6); fn(); } }, label), t = this.tray; this.stale = true;
    if (this.ghost) { t.replaceChildren(h('p', {}, 'Drag it into place.'), btn('Cancel', () => { this.ghost = null; this.strip(); }), btn('Set down', () => this.drop(), 'pill go')); return; }
    if (this.tool === 'room') { const k = KIND[this.kind]; t.replaceChildren(h('button', { class: 'choice', onclick: () => { buzz(6); this.kindSheet(); } }, h('i', { style: { background: DEPARTMENTS[k.dept]?.color.slice(0, 7) ?? '#888' } }), h('span', {}, h('b', {}, k.name), h('small', {}, 'Change kind'))), k.cells ? btn('Add furnished', () => this.carry(this.sample(k))) : null!); if (!k.cells) t.lastChild?.remove(); }
    else if (this.tool === 'thing') t.replaceChildren(h('button', { class: 'choice', onclick: () => { buzz(6); this.thingSheet(); } }, icon(this.thing), h('span', {}, h('b', {}, nice(PROTOS[this.thing].name)), h('small', {}, 'Choose another'))), ...this.recent.filter((r) => r !== this.thing).slice(0, 3).map((r) => h('button', { class: 'quick', 'aria-label': PROTOS[r].name, onclick: () => { buzz(6); this.thing = r; this.strip(); } }, icon(r))));
    else if (this.tool === 'pipe') { const n = typeof this.pipe === 'number', l = plumbing.lay.find((q) => q[2] === this.pipe); t.replaceChildren(h('button', { class: 'choice', onclick: () => { buzz(6); this.pipeSheet(); } }, n ? h('i', { style: { background: PIPE_HEX[this.pipe as number] } }) : icon(this.pipe as string), h('span', {}, h('b', {}, n ? String(l![1]) : nice(PROTOS[this.pipe].name)), h('small', {}, 'Choose another'))), ...(n ? [] : [btn(`Gas flows ${FACES[this.face]}`, () => { this.face = [3, 2, 0, 1][this.face]; this.strip(); })])); }
    else if (this.tool === 'door') t.replaceChildren(btn('Add firelock', () => this.lockHere()), h('p', {}, 'Firelocks seal a long hall when a wall breaks.')); else t.replaceChildren();
    t.hidden = !t.childElementCount;
  }
  private lockHere() { // across the hall under the middle of the screen
    const x = Math.floor(this.x), y = Math.floor(this.y), k = this.k(x, y), a = this.inb(x, y) ? this.d.area[k] : 0; if (!a) { this.say('Move the middle of the screen over a hall first.'); return; } const run = (dx: number, dy: number) => { const out: [number, number][] = []; for (const s of [1, -1]) for (let i = s > 0 ? 0 : 1; i < 40; i++) { const px = x + dx * i * s, py = y + dy * i * s; if (!this.d.area[this.k(px, py)]) break; out.push([px, py]); } return out; }, v = run(0, 1), r = run(1, 0), l = v.length <= r.length ? v : r, dir = l === v ? 2 : 0;
    if (l.length > 9) return this.say('That is too wide for firelocks.'); this.change((d) => { const at = new Set(l.map(([px, py]) => this.k(px, py))); d.locks = [...d.locks.filter((t) => !at.has(this.k(t[0], t[1]))), ...l.filter(([px, py]) => !d.things.some((t) => t[1] === px && t[2] === py && isSolid(PROTOS[t[0]]))).map(([px, py]) => [px, py, dir] as [number, number, number])]; return d; }); this.say(`Firelocks across ${l.length} tiles.`);
  }

  // ---- sheets --------------------------------------------------------------------------------------
  private shut() { this.sheet.hidden = true; this.sheet.replaceChildren(); }
  private up(title: string, ...body: (Node | null)[]) { this.sheet.hidden = false; const same = this.sheet.querySelector('h2')?.textContent === title, kids = [h('header', {}, h('h2', {}, title), h('button', { class: 'round flat', 'aria-label': 'Close', onclick: () => { buzz(6); this.shut(); } }, glyph('close'))), h('div', { class: 'body' }, ...body)]; if (same) redo(this.sheet, ...kids); else this.sheet.replaceChildren(...kids); }
  private kindSheet(pick?: (k: Kind) => void) {
    const kinds = KINDS.filter((k) => !k.of && !k.tank), depts = Object.values(DEPARTMENTS).sort((a, b) => b.weight - a.weight), have = new Set(this.d.area.filter((a) => a).map((a) => this.d.rooms[a - 1].kind));
    this.up('Kind of room', ...depts.map((dp) => { const l = kinds.filter((k) => k.dept === dp.id); return l.length ? h('section', {}, h('h3', { class: 'dept' }, h('i', { style: { background: dp.color.slice(0, 7) } }), dp.id === 'Civilian' ? 'Public' : dp.name), h('div', { class: 'joblist' }, l.map((k) => h('button', { class: k.id === this.kind ? 'on' : '', onclick: () => { buzz(6); this.shut(); if (pick) pick(k); else { this.kind = k.id; this.strip(); } } }, k.name, have.has(k.id) ? h('small', {}, 'On board') : null)))) : null; }));
  }
  private thingSheet() {
    const near = this.room ? KIND[this.d.rooms[this.room - 1].kind] : KIND[this.kind], group = new Map<string, string[]>(), put = (g: string, p: string) => { const l = group.get(g); if (l) l.push(p); else group.set(g, [p]); };
    for (const p of new Set((near.cells ?? []).map((c) => c[0]))) if (placeable(p)) put(ORDER[0], p); for (const p of Object.keys(PROTOS)) if (placeable(p)) put(partOf(p), p);
    const list = h('div', { class: 'things' }), find = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search things', enterKeyHint: 'search', oninput: () => show() }) as HTMLInputElement, chips = h('div', { class: 'chips' });
    const show = () => { const q = find.value.trim().toLowerCase(), l = q ? [...new Set([...group.values()].flat())].filter((p) => PROTOS[p].name.toLowerCase().includes(q) || p.toLowerCase().includes(q)) : group.get(this.part) ?? []; list.replaceChildren(...l.slice(0, 160).map((p) => h('button', { class: p === this.thing ? 'on' : '', onclick: () => { buzz(6); this.thing = p; this.shut(); this.strip(); } }, icon(p), h('span', {}, nice(PROTOS[p].name))))); if (!l.length) list.append(h('p', { class: 'hint' }, 'Nothing by that name.')); for (const b of chips.children) b.classList.toggle('on', !q && (b as HTMLElement).dataset.g === this.part); };
    const parts = ORDER.filter((g) => group.has(g)); if (!group.has(this.part)) this.part = parts[0]; chips.append(...parts.map((g) => h('button', { 'data-g': g, onclick: () => { buzz(6); find.value = ''; this.part = g; show(); } }, g === ORDER[0] ? near.name : g))); this.up('Things', find, chips, list); show();
  }
  private roomSheet(r: number) {
    const q = this.d.rooms[r - 1], k = KIND[q.kind], set = (o: Partial<typeof q>) => this.change((d) => { d.rooms = d.rooms.map((x, i) => (i === r - 1 ? { ...x, ...o } : x)); return d; }), btn = (label: string, fn: () => void, cls = 'pill') => h('button', { class: cls, onclick: () => { buzz(6); fn(); } }, label);
    const name = h('input', { value: q.name, maxLength: 28, 'aria-label': 'Room name', onchange: () => { const t = name.value.trim(); if (t) set({ name: t }); } }) as HTMLInputElement;
    const floors = [...new Set([k.floor, ...KINDS.map((x) => x.floor)])].filter((f) => TILES[f]), draw = (f: string) => { const c = document.createElement('canvas'); c.width = c.height = 32; const s = tilePic(f); if (s) c.getContext('2d')!.drawImage(s, 0, 0); return c; };
    this.up(q.name, h('label', {}, 'Name', name), h('div', { class: 'two' }, btn('Move', () => { this.shut(); this.carry(this.lift(r), r); this.ghost!.x = Math.min(...this.d.area.flatMap((a, i) => (a === r ? [i % this.d.w] : []))); this.ghost!.y = Math.floor(this.d.area.indexOf(r) / this.d.w); }), btn('Copy', () => { this.shut(); this.carry(this.lift(r)); }), btn('Delete', () => { this.shut(); this.change((d) => this.tidy(this.bare(d, r))); this.room = 0; this.say(`${q.name} deleted. Undo brings it back.`); }, 'pill bad')),
      h('label', {}, 'Kind', btn(`${k.name}: ${(k.jobs ?? []).length ? 'people work here' : k.maint ? 'service tunnel' : 'nobody is posted here'}`, () => this.kindSheet((n) => { set({ kind: n.id, name: q.name === k.name ? n.name : q.name, floor: q.floor === k.floor ? n.floor : q.floor }); this.roomSheet(r); }), 'wide')),
      h('h3', {}, 'Floor'), h('div', { class: 'floors' }, floors.map((f) => h('button', { class: f === q.floor ? 'on' : '', 'aria-label': floorName(f), title: floorName(f), onclick: () => { buzz(6); set({ floor: f }); this.roomSheet(r); } }, draw(f)))),
      h('h3', {}, 'Light'), h('div', { class: 'chips' }, LIGHTS.map(([n, c]) => h('button', { class: (q.light ?? '') === c ? 'on' : '', style: { '--c': c || '#ece9dd' }, onclick: () => { buzz(6); set({ light: c || undefined }); this.roomSheet(r); } }, n))));
    if (this.sheet.offsetHeight > innerHeight * 0.4 && innerHeight > innerWidth) { const ks = this.d.area.flatMap((a, i) => (a === r ? [Math.floor(i / this.d.w)] : [])); this.y = (ks[0] + ks.at(-1)!) / 2 + (innerHeight * 0.26) / this.z; this.stale = true; } // keep the room in sight above the sheet
  }
  private checkSheet() {
    this.flush(); if (!this.d.area.some((a) => a)) return this.say('Draw a room first.'); this.up('Checking…'); requestAnimationFrame(() => setTimeout(() => {
      const { map, problems } = finish(this.d); this.all = problems; this.stale = true; const bad = problems.some((p) => p.bad), plan = writeDraft(this.d), jobs = Object.keys(map.slots).length - 1;
      const go = (label: string, fn: () => void, cls = 'wide') => h('button', { class: cls, disabled: bad, onclick: () => { buzz(8); this.close(); fn(); } }, label);
      this.up(problems.length ? `${problems.length} ${problems.length === 1 ? 'thing' : 'things'} to look at` : 'Everything works', h('p', { class: 'hint' }, `A crew of ${crewFor(map)}, with ${jobs} ${jobs === 1 ? 'job' : 'jobs'} besides passenger.${problems.length && !bad ? ' You can play it as it is and see what happens.' : ''}`),
        go('Play alone', () => this.at.play(plan), 'wide main'), hasServer ? go('Host it for friends', () => this.at.host(plan)) : null,
        problems.length ? h('div', { class: 'faults' }, problems.slice(0, 60).map((p) => h('button', { onclick: () => { buzz(6); if (p.k == null) { if (cure(p)) { this.shut(); this.pick('room'); this.kind = cure(p); this.carry(this.sample(KIND[this.kind])); } return; } this.shut(); this.x = (p.k % this.d.w) + 0.5; this.y = Math.floor(p.k / this.d.w) + 0.5; this.z = Math.max(this.z, 24); this.mark = { k: p.k, until: performance.now() + 2200 }; this.say(p.text); } }, glyph('close'), h('span', {}, nice(p.text)), p.k != null ? h('em', {}, 'Show') : cure(p) ? h('em', {}, 'Add one') : null))) : null); }, 0));
  }
  private stationSheet() {
    this.flush(); const btn = (label: string, fn: (e: Event) => void, cls = 'pill') => h('button', { class: cls, onclick: (e: Event) => { buzz(6); fn(e); } }, label), take = (d: Draft) => { this.load({ ...d }, ''); this.saveAt = 1; this.flush(); };
    const name = h('input', { value: this.d.name, maxLength: 28, 'aria-label': 'Station name', onchange: () => { const t = name.value.trim(); if (t) this.change((d) => { d.name = t; return d; }); } }) as HTMLInputElement;
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => { const f = file.files?.[0]; if (!f) return; try { take(readDraft(await f.text())); this.say('Opened.'); } catch (e) { this.say((e as Error).message); } } }) as HTMLInputElement;
    const save = () => { const a = h('a', { href: URL.createObjectURL(new Blob([writeDraft(this.d)], { type: 'application/json' })), download: `${this.d.name.replace(/[^\w -]/g, '').trim() || 'station'}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    const others = saves().filter((s) => s.id !== this.id).sort((a, b) => b.at - a.at);
    this.up('Your station', h('label', {}, 'Name', name), h('div', { class: 'two' }, btn('Save as a file', save), btn('Open a file', () => file.click())), file, h('p', { class: 'hint' }, 'It is saved on this device as you work. Send the file to a friend and they can open it here.'),
      h('h3', {}, 'Start another'), h('div', { class: 'two' }, btn('Empty space', () => { const n = blank(); this.load(n, ''); this.pick('room'); }), btn('Second Chance', () => take(readDraft(starterText))), btn('Overdue Station', () => take(readDraft(overdueText)))),
      others.length ? h('h3', {}, 'Your other stations') : null, h('div', { class: 'faults' }, others.map((s) => h('div', {}, h('button', { onclick: () => { buzz(6); try { this.load(readDraft(savedText(s.id)), s.id); } catch (e) { this.say((e as Error).message); } } }, h('span', {}, s.name), h('em', {}, 'Open')), h('button', { class: 'round flat', 'aria-label': `Delete ${s.name}`, onclick: (e: Event) => { const b = e.currentTarget as HTMLElement; if (!b.classList.contains('sure')) { b.classList.add('sure'); this.say('Tap again to delete it for good.'); return; } keep('stations', saves().filter((x) => x.id !== s.id)); try { localStorage.removeItem(`deadshift.station.${s.id}`); } catch { /* nothing kept */ } this.stationSheet(); } }, glyph('erase'))))));
  }
}
