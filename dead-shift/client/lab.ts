// Sheets for the departments' own machines: the chemist's bench, the cryo pod, and the rest as they come.
import cargo from '../content/generated/cargo.json' with { type: 'json' };
import { KITCHEN } from '../sim/content.ts';
import { blocked, canMake, costOf, FIELDS, MATS, RECIPES, TECHS } from '../sim/recipes.ts';
import type { Tech } from '../sim/recipes.ts';
import { COLOURS } from '../sim/wires.ts';
import { PARTICLES } from '../sim/anomaly.ts';
import { icon } from './atlas.ts';
import { buzz, h } from './dom.ts';

type Kid = Node | string | null | false | undefined | Kid[]; type Send = (m: object) => void;
type Mix = [string, string, string, number][];
const matName = (k: string) => (MATS[k]?.name ?? k).toLowerCase();
const nameOf = (id: string) => KITCHEN.reagents[id]?.name ?? id;
const drop = (c: string) => h('i', { class: 'drop', style: { background: c } });

/** What each drug in the book is good for, worked out from its own effects. */
function use(id: string): string {
  const r = KITCHEN.reagents[id]; if (!r?.fx) return ''; const out: string[] = [], kinds: [string, string[]][] = [['wounds', ['Blunt', 'Slash', 'Piercing']], ['burns', ['Heat', 'Shock', 'Cold']], ['poison', ['Poison']], ['suffocation', ['Asphyxiation']], ['blood loss', ['Bloodloss']], ['radiation', ['Radiation']]];
  const first = r.fx.filter((f) => !f.min || f.min < 1);
  for (const [n, ks] of kinds) if (first.some((f) => ks.some((k) => (f.d?.[k] ?? 0) < 0) || (f.g?.[{ wounds: 'Brute', burns: 'Burn', poison: 'Toxin', suffocation: 'Airloss', 'blood loss': 'Airloss' }[n] ?? ''] ?? 0) < 0)) out.push(n); let s = out.length ? `Heals ${out.join(', ')}${first.some((f) => f.crit) ? ' in critical patients' : ''}${first.some((f) => f.temp) ? ', only in the cold' : ''}.` : '';
  if (first.some((f) => f.k === 'bleed' && f.v! < 0)) s += ' Stops bleeding.'; if (first.some((f) => f.k === 'speed' && f.v! > 1)) s += ' Speeds you up.'; if (first.some((f) => f.k === 'sleep')) s += ' Puts people to sleep.'; if (first.some((f) => Object.values(f.d ?? {}).some((v) => v > 0)) && !out.length) s += ' Harmful.';
  const bad = r.fx.filter((f) => f.min && Object.values(f.d ?? {}).some((v) => v > 0)).map((f) => f.min!); if (bad.length) s += ` Harmful from ${Math.min(...bad)} units.`; return s.trim();
}
const parts = (o: Record<string, number>, cat?: string[]) => Object.entries(o).map(([k, n]) => `${n} ${nameOf(k)}${cat?.includes(k) ? ' (stays)' : ''}`).join(' + ');
/** The chemistry book: medicines first, then everything else that can be mixed. */
export function book(title = 'Recipe book', q = ''): HTMLElement {
  const all = KITCHEN.reactions.filter((r) => Object.keys(r.to).length && !/Foods|Drinks/.test('')).map((r) => ({ r, id: Object.keys(r.to)[0] })).filter((q) => KITCHEN.reagents[q.id]?.fx || !KITCHEN.reagents[q.id]?.thirst).sort((a, b) => (KITCHEN.reagents[b.id]?.med ?? 0) - (KITCHEN.reagents[a.id]?.med ?? 0) || nameOf(a.id).localeCompare(nameOf(b.id)));
  const list = h('ul', {}), find = h('input', { type: 'search', placeholder: 'Search the book', 'aria-label': 'Search the book', value: q }) as HTMLInputElement;
  const fill = () => { const q = find.value.trim().toLowerCase(); list.replaceChildren(...all.filter((x) => !q || nameOf(x.id).toLowerCase().includes(q) || use(x.id).toLowerCase().includes(q)).slice(0, q ? 40 : 24).map(({ r, id }) => h('li', {}, drop(KITCHEN.reagents[id]?.color ?? '#fff'), h('span', {}, h('b', {}, nameOf(id)), h('small', {}, `${parts(r.from, r.cat)}${r.mix === 'Centrifuge' ? ', in a centrifuge' : r.mix ? ', by electrolysis' : ''}${r.min ? `, heated to ${Math.round(r.min - 273.15)} °C` : ''}. ${use(id)}`))))); };
  find.oninput = fill; fill(); return h('details', { class: 'book', open: !!q }, h('summary', {}, title), q ? null : find, list);
}
const mem = { amount: 10, dose: 10, find: '', shelf: '', acct: '', field: '', tank: '' };
const WARES = cargo.wares as { id: string; cost: number; cat: string; name: string; desc: string }[];
const chips = (vals: number[], on: number, pick: (n: number) => void) => h('div', { class: 'chips' }, vals.map((n) => h('button', { class: n === on ? 'on' : '', onclick: () => { buzz(8); pick(n); } }, `${n}u`)));
/** How much each tap pours at a lab dispenser. */
export const amounts = (again: () => void) => chips([1, 5, 10, 15, 30, 50], mem.amount, (n) => { mem.amount = n; again(); });
export const amount = () => mem.amount;

export function labPanel(u: any, frame: (t: string, ...b: Kid[]) => void, send: Send, again: () => void): boolean {
  const set = (what: string, v?: number, s?: string) => () => { buzz(10); send({ t: 'set', id: u.id, do: what, v, s }); };
  const off = u.power === false ? h('p', { class: 'hint' }, 'It has no power.') : null;
  if (u.kind === 'chemmaster') {
    const rows = (m: Mix, verb: string, label: string) => h('ul', { class: 'mix' }, m.map(([k, n, c, v]) => h('li', {}, drop(c), h('span', {}, h('b', {}, n), h('small', {}, `${v} units`)), h('button', { class: 'pill', onclick: set(`${verb}:${k}`, mem.amount) }, `${label} ${mem.amount}`), h('button', { class: 'pill', onclick: set(`${verb}:${k}`) }, 'All'))));
    const total = (u.buf as Mix).reduce((n, q) => n + q[3], 0), doses = [5, 10, 15, 20];
    frame(u.n, off, h('h3', {}, u.cup ? `In the ${u.cup}` : 'No beaker'), u.cup ? (u.in.length ? rows(u.in, 'take', 'Move') : h('p', { class: 'hint' }, 'It is empty.')) : h('p', { class: 'hint' }, 'Tap the machine holding a beaker to put it in.'),
      u.cup ? h('div', { class: 'row' }, chips([1, 5, 10, 25], mem.amount, (n) => { mem.amount = n; again(); }), h('button', { class: 'pill', onclick: set('eject') }, 'Take it out')) : null,
      h('h3', {}, `Buffer, ${Math.round(total)} units`), u.buf.length ? rows(u.buf, 'back', 'Return') : h('p', { class: 'hint' }, 'Move chemicals here, then turn them into pills or a bottle.'),
      u.buf.length ? [h('div', { class: 'ctl' }, h('span', {}, 'Dose'), chips(doses, mem.dose, (n) => { mem.dose = n; again(); })), h('div', { class: 'row' }, h('button', { class: 'pill lit', onclick: set('pills', mem.dose) }, `Make ${Math.min(10, Math.ceil(total / mem.dose - 0.01))} pills`), h('button', { class: 'pill', onclick: set('bottle', 30) }, 'Fill a bottle'), h('button', { class: 'pill', onclick: set('dump') }, 'Pour away'))] as any : null); return true;
  }
  if (u.kind === 'plant') {
    if (u.gone) { frame(u.n, off, h('p', { class: 'hint' }, 'The plant is gone.')); return true; }
    const bar = (n: string, v: number, of: number, bad: boolean) => h('div', { class: `bar${bad ? ' bad' : ''}` }, h('span', {}, n), h('b', {}, `${v}`), h('i', {}, h('em', { style: { width: `${Math.max(0, Math.min(100, (v / of) * 100))}%` } })));
    frame(u.n, off, bar('Health', u.hp, u.end, u.hp < u.end / 2), bar('Water', u.water, 100, u.water <= 10), bar('Plant food', u.food, 100, u.food <= 10), bar('Weeds', u.weeds, 10, u.weeds >= 5), bar('Pests', u.pests, 10, u.pests >= 5), bar('Poison in the soil', u.tox, 100, u.tox >= 50),
      u.traits.length ? h('ul', { class: 'traits' }, u.traits.map((q: string) => h('li', {}, q))) : null,
      h('h3', {}, 'Each fruit holds'), h('ul', { class: 'mix' }, u.chems.map(([n, v, own]: [string, number, number]) => h('li', {}, h('span', {}, h('b', {}, n), own ? null : h('small', {}, 'Not natural for this plant')), h('b', {}, `${v}u`)))),
      h('h3', {}, 'The strain'), h('dl', { class: 'stats' }, (u.rows as [string, string][]).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])), h('p', { class: 'hint' }, `${u.turns ? 'This species can turn into another one. ' : ''}Mutagen changes these numbers, a swab crosses two plants, and the seed extractor keeps a strain you like.`)); return true;
  }
  if (u.kind === 'laws') { frame(u.n, off, h('ol', { class: 'laws' }, u.l.map(([n, t]: [string, string]) => h('li', { class: n === '?' ? 'odd' : '' }, h('i', {}, n), h('span', {}, t)))), h('p', { class: 'hint' }, 'Tap the console holding a law board to replace all of them. The AI and every cyborg follow the same list.')); return true; }
  if (u.kind === 'cams') { frame(u.n, off, h('p', { class: 'hint' }, u.now ? 'Walk away to stop watching.' : 'Choose a camera to look through.'), h('div', { class: 'joblist' }, (u.l as [number, string][]).slice().sort((a, b) => a[1].localeCompare(b[1])).map(([id, n], i, l) => { const same = l.filter((q) => q[1] === n); return h('button', { class: id === u.now ? 'on' : '', onclick: set('cam', id) }, same.length > 1 ? `${n} ${same.findIndex((q) => q[0] === id) + 1}` : n); }))); return true; }
  if (u.kind === 'borgs') { frame(u.n, off, u.l.length ? h('ul', { class: 'mix' }, u.l.map(([id, n, kind, bat, state, where, odd]: any) => h('li', {}, h('span', {}, h('b', {}, n), h('small', {}, `${kind} · ${state === 2 ? 'wrecked' : state ? 'down' : `${bat}%`} · ${where}${odd ? ' · laws do not match' : ''}`)), state ? null : h('button', { class: 'pill', onclick: set('halt', id) }, 'Stop 1 min')))) : h('p', { class: 'hint' }, 'No cyborgs aboard.')); return true; }
  if (u.kind === 'cryo') {
    frame(u.n, off, u.who ? h('div', { class: 'read' }, h('p', { class: u.state ? 'bad' : '' }, h('b', {}, u.who), h('b', {}, `${u.hurt} damage`), h('span', {}, `${u.c} °C`))) : h('p', { class: 'hint' }, 'Drag someone here and tap the pod, or long-press it to climb in. Cryoxadone heals almost anything, but only below 0 °C.'),
      u.who && u.blood.length ? h('ul', { class: 'mix' }, u.blood.map(([, n, c, v]: any) => h('li', {}, drop(c), h('span', {}, h('b', {}, n), h('small', {}, `${v} units in the blood`))))) : null,
      h('p', {}, u.cup ? `Dripping from the ${u.cup}: ${u.in.map((q: any) => q[1]).join(', ') || 'nothing'}.` : 'No beaker fitted.'), h('div', { class: 'row' }, u.who ? h('button', { class: 'pill lit', onclick: set('out') }, 'Let them out') : null, u.cup ? h('button', { class: 'pill', onclick: set('eject') }, 'Take the beaker') : null)); return true;
  }
  if (u.kind === 'orders') {
    const waiting = u.orders.filter((o: any) => !o.ok), going = u.orders.filter((o: any) => o.ok);
    const line = (o: any) => h('li', {}, h('span', {}, h('b', {}, `${o.n > 1 ? `${o.n} × ` : ''}${o.name}`), h('small', {}, `${o.by} · ${o.acct} pays ${o.cost}`)), u.can && !o.ok ? [h('button', { class: 'pill lit', onclick: set('ok', o.no) }, 'Approve'), h('button', { class: 'pill', onclick: set('deny', o.no) }, 'Refuse')] : null);
    frame(u.n, off, h('p', {}, tripText(u)), h('dl', { class: 'bank' }, ...Object.entries(u.bank).map(([k, n]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(n))))),
      waiting.length ? [h('h3', {}, 'Waiting for approval'), h('ul', { class: 'mix' }, waiting.map(line))] : null, going.length ? [h('h3', {}, 'On order'), h('ul', { class: 'mix' }, going.map(line))] : null,
      h('h3', {}, 'Order something'), shop(u, (id, n) => { buzz(10); send({ t: 'set', id: u.id, do: `ask:${id}`, v: n, s: mem.acct || u.mine }); }));  return true;
  }
  if (u.kind === 'lathe') {
    const have: Record<string, number> = Object.fromEntries(u.mats as [string, number][]), can = canMake(u.p, u.done), q = mem.find.trim().toLowerCase(), list = h('ul', { class: 'mix' }), find = h('input', { type: 'search', placeholder: 'Search what it can make', 'aria-label': 'Search what it can make', value: mem.find }) as HTMLInputElement; void q;
    const fill = () => { mem.find = find.value; const s = mem.find.trim().toLowerCase(), l = can.map((id) => ({ id, r: RECIPES[id], cost: costOf(u.p, id) })).map((x) => ({ ...x, ok: Object.entries(x.cost).every(([k, n]) => (have[k] ?? 0) >= n) })).filter((x) => !s || x.r.n.toLowerCase().includes(s)).sort((a, b) => Number(b.ok) - Number(a.ok) || a.r.n.localeCompare(b.r.n)); list.replaceChildren(...l.slice(0, 60).map((x) => h('li', { class: x.ok ? '' : 'dim' }, h('span', {}, h('b', {}, x.r.n), h('small', {}, Object.entries(x.cost).map(([k, n]) => `${n / 100} ${matName(k)}`).join(', '))), h('button', { class: 'pill', disabled: !x.ok, onclick: set(`make:${x.id}`, 1) }, 'Make')))); };
    find.oninput = fill; fill(); frame(u.n, off, h('h3', {}, 'Material, in sheets'), u.mats.length ? h('ul', { class: 'mix' }, u.mats.map(([k, n]: [string, number]) => h('li', {}, drop(MATS[k]?.color ?? '#9aa7ad'), h('span', {}, h('b', {}, matName(k)), h('small', {}, `${Math.floor(n / 10) / 10}`)), h('button', { class: 'pill', onclick: set(`eject:${k}`) }, 'Take out')))) : h('p', { class: 'hint' }, 'It is empty. Tap it holding sheets, ingots or a bag of ore.'),
      u.q.length ? [h('h3', {}, `Making, ${u.left} s left on this one`), h('div', { class: 'row' }, h('p', {}, u.q.map(([id, n]: [string, number]) => `${RECIPES[id]?.n ?? id}${n > 1 ? ` × ${n}` : ''}`).join(', ')), h('button', { class: 'pill', onclick: set('cancel') }, 'Cancel the last'))] : null, h('h3', {}, 'What it can make'), h('div', { class: 'book' }, find, list)); return true;
  }
  if (u.kind === 'research') {
    const tier = (t: Tech) => { const why = blocked(u, t); return h('li', { class: why && why !== 'Done' ? 'dim' : '' }, h('span', {}, h('b', {}, t.name), h('small', {}, `${t.cost} points · ${t.gives.map((g) => RECIPES[g].n).slice(0, 5).join(', ')}${t.gives.length > 5 ? ` and ${t.gives.length - 5} more` : ''}`)), why === 'Done' ? h('small', { class: 'ok' }, 'Known') : why ? h('small', {}, why) : h('button', { class: 'pill lit', onclick: set(`learn:${t.id}`) }, 'Research')); };
    mem.field ||= FIELDS[0].id; frame(u.n, off, h('div', { class: 'read tally' }, h('p', {}, h('b', {}, String(u.pts)), h('span', {}, 'points')), h('p', {}, h('b', {}, `+${u.rate}`), h('span', {}, 'each second')), h('p', {}, h('b', {}, `${u.done.length} of ${TECHS.size}`), h('span', {}, 'known'))), u.rate ? null : h('p', { class: 'hint' }, 'Points come from anomalies with a vessel tuned to them, alien artifacts and research disks.'),
      h('div', { class: 'chips wrap' }, FIELDS.map((f) => h('button', { class: f.id === mem.field ? 'on' : '', onclick: () => { buzz(8); mem.field = f.id; again(); } }, f.name))), h('ul', { class: 'mix' }, [...TECHS.values()].filter((t) => t.disc === mem.field).sort((a, b) => a.tier - b.tier || a.cost - b.cost).map(tier))); return true;
  }
  if (u.kind === 'crystal') {
    const kw = (n: number) => `${(n / 1000).toFixed(1)} kW`, bar = (n: string, pct: number, text: string, bad: boolean) => h('div', { class: `bar${bad ? ' bad' : ''}` }, h('span', {}, n), h('b', {}, text), h('i', {}, h('em', { style: { width: `${Math.max(2, Math.min(100, pct))}%` } })));
    const sw = (n: string, on: boolean, act: string, v?: number) => h('div', { class: 'ctl' }, h('span', {}, n), h('button', { class: `pill switch${on ? ' lit' : ''}`, role: 'switch', 'aria-checked': on, onclick: set(act, v) }, on ? 'On' : 'Off'));
    const step = (n: string, val: string, act: string, lo: number, hi: number) => h('div', { class: 'ctl' }, h('span', {}, n), h('div', { class: 'step' }, h('button', { class: 'round', 'aria-label': `Less ${n}`, onclick: set(act, lo) }, '−'), h('b', {}, val), h('button', { class: 'round', 'aria-label': `More ${n}`, onclick: set(act, hi) }, '+')));
    if (u.gone) { frame(u.n, off, h('p', { class: 'bad' }, 'No reading. There is no crystal in the chamber.')); return true; }
    frame(u.n, off, u.left ? h('p', { class: 'bad' }, `It breaks up in ${u.left} s.`) : null, bar('Whole', u.whole, `${u.whole}%`, u.whole < 95), bar('Energy', u.e / 50, String(u.e), u.e > 5000), bar('Temperature', (u.c + 273) / 6, `${u.c} °C`, u.c > 40), u.why ? h('p', { class: 'bad' }, u.why) : null,
      step('Emitters on', `${u.beams} of ${u.most}`, 'beams', u.beams - 1, u.beams + 1), sw(`Freezers (${u.live} of ${u.coolers} running)`, u.cool, 'cool'), step('Cool to', `${u.want} °C`, 'want', u.want - 20, u.want + 20),
      h('p', { class: 'hint' }, `Collectors are making ${kw(u.out)}. The air on it: ${u.air.length ? u.air.map(([g, v]: [string, number]) => `${g} ${v}%`).join(', ') : 'none'}; ${u.mol} mol.`), h('p', { class: 'hint' }, 'It cracks above 40 °C, over 5,000 energy, or under a great weight of gas, and mends when cold. Beams feed it.')); return true;
  }
  if (u.kind === 'rpd') {
    const hex: Record<number, string> = { 8: '#5b93c9', 16: '#c0645d', 32: '#a3abb3', 64: '#e2a03c', 128: '#5fb36c' }, out = u.what === '', swatch = (b: number, n: string, on: boolean, fn: () => void) => h('button', { class: `hue${on ? ' on' : ''}`, 'aria-pressed': on, style: { '--c': hex[b] ?? '#5a6662' }, onclick: fn }, h('i', {}), n), ways = ['Down', 'Up', 'Right', 'Left'], made = u.make.find(([p]: [string]) => p === u.what);
    frame('Rapid pipe dispenser', off, h('div', { class: 'rpd' },
      h('section', {}, h('h3', {}, 'Pipe'), h('div', { class: 'hues' }, u.pipes.map(([b, n]: [number, string]) => swatch(b, n.replace(/ (gas )?pipe$/, ''), u.what === b, set('pipe', b)))),
        h('div', { class: 'pair' }, h('button', { class: `pill${u.walk ? ' on' : ''}`, 'aria-pressed': u.walk, onclick: set('walk') }, u.walk ? 'Laying as you walk' : 'Lay as I walk'), h('button', { class: `pill${out ? ' red' : ''}`, 'aria-pressed': out, onclick: set('out') }, 'Take out'))),
      h('section', {}, h('h3', {}, 'Machine'), made ? h('div', { class: 'made' }, made[2] ? h('p', { class: 'hint' }, made[2]) : null, h('p', { class: 'lab' }, 'Gas flows'), h('div', { class: 'four' }, [3, 1, 0, 2].map((d) => h('button', { class: u.dir === d ? 'on' : '', 'aria-label': `Gas flows ${ways[d].toLowerCase()}`, 'aria-pressed': u.dir === d, onclick: set('dir', d) }, h('b', { style: { transform: `rotate(${[180, 0, 90, -90][d]}deg)` } }, '\u2191')))),
          u.flip == null ? null : [h('p', { class: 'lab' }, 'Side pipe'), h('div', { class: 'pair' }, [false, true].map((v) => { const way = [['left', 'right'], ['right', 'left'], ['bottom', 'top'], ['top', 'bottom']][u.dir][+v], on = u.flip === v; return h('button', { class: `pill${on ? ' on' : ''}`, 'aria-pressed': on, onclick: on ? () => {} : set('flip') }, `On the ${way}`); }))],
          h('p', { class: 'lab' }, 'Joins'), h('div', { class: 'hues' }, swatch(0, 'Any pipe', !u.lay, set('lay', 0)), u.pipes.map(([b, n]: [number, string]) => swatch(b, n.replace(/ (gas )?pipe$/, ''), u.lay === b, set('lay', b))))) : null,
        h('div', { class: 'parts' }, u.make.map(([p, n]: [string, string]) => h('button', { class: u.what === p ? 'on' : '', 'aria-pressed': u.what === p, onclick: set('make', 0, p) }, icon(p), h('span', {}, n)))))),
      h('p', { class: 'hint' }, out ? 'Tap a pipe or a machine to take it out. What was in it comes with it.' : 'Tap the station to put it there, through the floor or under a wall.')); return true;
  }
  if (u.kind === 'tanks') {
    const gas = (l: [string, number][]) => (l.length ? l.map(([g, v]) => `${g.replace(/\B([A-Z])/g, ' $1').toLowerCase()} ${v}%`).join(', ') : 'nothing'), num = (n: number) => n.toLocaleString('en-GB'), dead = u.power === false;
    const sw = (n: string, on: boolean, act: string, s = '', yes = 'On', no = 'Off', hot = false) => h('div', { class: 'ctl' }, h('span', {}, n), h('button', { class: `pill switch${on ? (hot ? ' hot' : ' lit') : ''}`, role: 'switch', 'aria-checked': on, disabled: dead, onclick: set(act, undefined, s) }, on ? yes : no));
    const step = (n: string, val: string, act: string, lo: number, hi: number, s = '') => h('div', { class: 'ctl' }, h('span', {}, n), h('div', { class: 'step' }, h('button', { class: 'round', 'aria-label': `Less: ${n}`, disabled: dead, onclick: set(act, lo, s) }, '−'), h('b', {}, val), h('button', { class: 'round', 'aria-label': `More: ${n}`, disabled: dead, onclick: set(act, hi, s) }, '+')));
    const less = (v: number) => (v > 50 ? v - 50 : v > 10 ? v - 10 : v - 1), more = (v: number) => (v >= 50 ? v + 50 : v >= 10 ? v + 10 : v + 1), m = u.main;
    const valves = (t: any): Kid => [h('p', {}, `Holds ${gas(t.mix)}${t.mol ? `; ${num(t.mol)} mol` : ''}.`), t.dead ? h('p', { class: 'bad' }, 'The pump on it has no power.') : null,
      t.out == null ? null : [sw(t.gas === 'Burn' || t.gas === 'Cold' ? 'Pump out to the filters' : t.gas === 'Mix' ? 'Pump out' : 'Let out into the gas line', t.out, 'out', t.id, 'Open', 'Shut'), step('How fast', `${t.rate} L/s`, 'rate', less(t.rate), more(t.rate), t.id)],
      t.feed == null ? null : [sw('Take in from the gas line', t.feed, 'feed', t.id, 'Open', 'Shut'), step('Taking in', `${t.pull} L/s`, 'pull', less(t.pull), more(t.pull), t.id)],
      t.sieve == null ? null : sw('Filter from the waste', t.sieve, 'sieve', t.id), t.spark == null ? null : sw('Igniter', t.spark, 'spark', t.id, 'On', 'Off', true),
      t.cool == null ? null : [sw('Freezers', t.cool, 'cool', t.id), step('Cool to', `${t.want} °C`, 'want', t.want - 20, t.want + 20, t.id)], t.door == null ? null : sw('Door to space', t.door, 'door', t.id, 'Open', 'Shut', true)];
    frame(u.n, off, h('div', { class: 'tanks' },
      h('section', { class: 'mains' }, h('h3', {}, 'Air for the station'), h('div', { class: `bar${m.kpa < 150 ? ' bad' : ''}` }, h('span', {}, gas(m.mix)), h('b', {}, `${num(m.kpa)} kPa`), h('i', {}, h('em', { style: { width: `${Math.min(100, m.kpa / 5)}%` } }))),
        m.on == null ? h('p', { class: 'bad' }, 'No mixer is feeding it.') : [sw('Mixer', m.on, 'mixer'), step('Oxygen', `${m.one}%`, 'oxygen', m.one - 1, m.one + 1)],
        h('h3', {}, 'Gas line'), h('p', { class: 'hint' }, `${num(u.line.kpa)} kPa; ${gas(u.line.mix)}. Waste pipe ${num(u.waste)} kPa.`), u.line.open == null ? null : sw('Valve into the station air', u.line.open, 'valve', '', 'Open', 'Shut', true)),
      h('section', {}, h('h3', {}, 'Chambers'), h('ul', { class: 'tanklist' }, u.l.map((t: any) => { const on = mem.tank === t.id; return h('li', { class: on ? 'on' : '' }, h('button', { class: 'tank', 'aria-expanded': on, onclick: () => { buzz(8); mem.tank = on ? '' : t.id; again(); } },
        h('b', {}, t.n), h('span', {}, `${t.lit ? 'burning, ' : ''}${num(t.kpa)} kPa${t.c == null ? '' : `, ${num(t.c)} °C`}`), h('i', { class: t.lit ? 'lit' : '' }, h('em', { style: { width: `${Math.min(100, t.kpa / 45)}%` } })), h('small', {}, [t.out ? 'letting out' : '', t.feed ? 'taking in' : '', t.sieve === false ? 'filter off' : '', t.spark ? 'igniter on' : '', t.door ? 'open to space' : ''].filter(Boolean).join(', ') || (t.kpa ? 'shut' : 'empty'))), on ? h('div', { class: 'valves' }, (valves(t) as Node[]).flat() as Node[]) : null); }))))); return true;
  }
  if (u.kind === 'solar') {
    const dial = (n: string, v: number, c: string) => h('i', { class: c, style: { transform: `rotate(${v}deg)` }, 'aria-label': `${n} ${v}°` });
    frame(u.n, off, h('div', { class: 'sundial', role: 'img', 'aria-label': `Sun at ${u.sun} degrees, panels at ${u.set} degrees` }, dial('Sun', u.sun, 'sun'), dial('Panels', u.set, 'arm')), h('p', {}, `Sun at ${u.sun}°. Panels at ${u.set}°, making ${(u.out / 1000).toFixed(1)} of ${(u.n0 / 1000).toFixed(1)} kW.`),
      h('div', { class: 'row' }, h('button', { class: 'pill lit', onclick: set('sun') }, 'Face the sun'), h('button', { class: `pill${u.turn && u.turn === u.drift ? ' lit' : ''}`, onclick: set('follow') }, 'Follow it'), h('button', { class: 'pill', onclick: set('set', u.set - 15) }, '−15°'), h('button', { class: 'pill', onclick: set('set', u.set + 15) }, '+15°'), u.turn ? h('button', { class: 'pill', onclick: set('turn', 0) }, 'Stop turning') : null),
      h('p', { class: 'hint' }, u.turn ? `Turning ${u.turn}° a second; the sun moves ${u.drift}°.` : 'The panels are still. The sun is not.')); return true;
  }
  if (u.kind === 'gen') {
    frame(u.n, h('div', { class: `bar${u.fuel < 5 ? ' bad' : ''}` }, h('span', {}, 'Fuel'), h('b', {}, `${u.fuel} of ${u.max} sheets`), h('i', {}, h('em', { style: { width: `${(u.fuel / u.max) * 100}%` } }))), h('div', { class: 'ctl' }, h('span', {}, 'Engine'), h('button', { class: `pill switch${u.on ? ' lit' : ''}`, role: 'switch', 'aria-checked': u.on, onclick: set('on') }, u.on ? 'Running' : 'Pull the cord')),
      h('div', { class: 'ctl' }, h('span', {}, 'Output'), h('div', { class: 'step' }, h('button', { class: 'round', 'aria-label': 'Less output', onclick: set('want', u.want - 5000) }, '−'), h('b', {}, `${u.want / 1000} kW`), h('button', { class: 'round', 'aria-label': 'More output', onclick: set('want', u.want + 5000) }, '+'))),
      u.wired ? null : h('p', { class: 'bad' }, 'It is not standing on a high voltage cable.'), h('p', { class: 'hint' }, `Burns ${u.what} sheets: tap it with some in your hand.${u.fuel ? ` ${Math.floor(u.left / 60)} min ${u.left % 60} s left at this output.` : ''} It gives off carbon dioxide.`)); return true;
  }
  if (u.kind === 'magnet') {
    frame(u.n, off, !u.room ? h('p', { class: 'hint' }, 'There is no airlock with clear space outside it near enough to use this.') : u.on ? h('p', {}, `Something is alongside. The magnet holds for ${u.left} s more, then everything left on it is gone.`) : u.left ? h('p', {}, `Cooling for ${u.left} s.`) : h('p', {}, 'Pick what to pull in. It will be held against the airlock. There is no air out there: wear a suit.'),
      u.on && u.can ? h('div', { class: 'row' }, h('button', { class: 'pill', onclick: set('let') }, 'Let go in 20 s')) : null, u.l.length ? h('ul', { class: 'mix' }, u.l.map((n: string, i: number) => h('li', {}, h('span', {}, h('b', {}, n)), u.can && !u.left ? h('button', { class: 'pill lit', onclick: set('take', i) }, 'Pull in') : null))) : null, u.can ? null : h('p', { class: 'hint' }, 'Only cargo can work the magnet.')); return true;
  }
  if (u.kind === 'wires') {
    frame(`${u.n}: wiring`, off, h('div', { class: 'lamps' }, u.lamps.map(([n, c, st]: string[]) => h('span', { class: st, style: { '--c': COLOURS[c] } }, h('i', {}), n))),
      h('ul', { class: 'wires' }, u.wires.map(([c, l, cut]: [string, string, boolean], i: number) => h('li', { style: { '--c': COLOURS[c] }, class: cut ? 'cut' : '' }, h('i', {}), h('b', {}, l), h('span', {}, c), h('button', { onclick: set(`${cut ? 'mend' : 'cut'}:${i}`) }, cut ? 'Mend' : 'Cut'), h('button', { disabled: cut, onclick: set(`pulse:${i}`) }, 'Pulse')))),
      h('p', { class: 'hint' }, 'Wirecutters cut and mend, a multitool pulses. What each colour does changes every shift, but is the same on every machine of this kind. Wear insulated gloves.')); return true;
  }
  if (u.kind === 'locks') { frame(u.n, off, h('p', { class: 'hint' }, u.on.length ? 'The door will open for anyone with one of these.' : 'The door will open for everybody.'), h('div', { class: 'chips wrap' }, u.all.map(([k, n]: [string, string]) => h('button', { class: u.on.includes(k) ? 'on' : '', onclick: set(`lock:${k}`) }, n)))); return true; }
  if (u.kind === 'text') { frame(u.n, off, h('p', {}, u.text)); return true; }
  if (u.kind === 'anomaly') {
    const says = ['Makes it stronger', 'Makes it less stable', 'Weakens it', 'Makes it stronger, and may do something odd']; frame(u.n, off, u.boom ? h('p', { class: 'hint' }, h('b', {}, `It goes off in ${u.boom} s. Run.`)) : null,
      h('div', { class: 'read tally' }, h('p', {}, h('b', {}, u.sev < 0 ? '?' : `${u.sev}%`), h('span', {}, 'strength')), h('p', {}, h('b', {}, u.mood || '?'), h('span', {}, 'condition')), h('p', {}, h('b', {}, String(u.pts)), h('span', {}, 'points a second'))),
      h('p', { class: 'hint' }, 'Growing ones get stronger with every pulse and go off at 100%. Decaying ones fade away. Unstable is worth more points.'), h('h3', {}, 'What particles do to it'), h('ul', { class: 'mix' }, u.parts.map((n: string, i: number) => h('li', {}, h('span', {}, h('b', {}, n), h('small', {}, says[i]))))), h('p', { class: 'hint' }, u.linked ? 'A vessel is collecting points from it.' : 'Tap a vessel with this scanner to collect points from it.')); return true;
  }
  if (u.kind === 'vessel') { frame(u.n, off, u.on ? h('div', { class: 'read tally' }, h('p', {}, h('b', {}, u.mood), h('span', {}, 'condition')), h('p', {}, h('b', {}, `+${u.pts}`), h('span', {}, 'points a second'))) : h('p', { class: 'hint' }, 'It is following nothing. Scan an anomaly, then tap this with the scanner.')); return true; }
  if (u.kind === 'ape') {
    frame(u.n, off, h('p', { class: 'hint' }, u.target ? 'It has an anomaly in its sights. Which particle does what is different for every anomaly: scan it to find out.' : 'There is no anomaly in its line of sight.'),
      h('div', { class: 'chips' }, PARTICLES.map((n) => h('button', { class: n === u.mode ? 'on' : '', onclick: set(n) }, n))), h('div', { class: 'row' }, h('button', { class: `pill ${u.on ? '' : 'lit'}`, onclick: set('fire') }, u.on ? 'Stop firing' : 'Fire'))); return true;
  }
  if (u.kind === 'artifact') {
    type N = { i: number; up: number[]; depth: number; open: boolean; act: boolean; left: number; most: number; need: string; does: string; pts: number }; const l = u.nodes as N[], deep = (n: N): string[] => [...n.up.flatMap((k) => deep(l[k])), n.need];
    frame(u.n, off, !u.has ? h('p', { class: 'hint' }, 'There is no artifact on the analyser. Pull one onto it.') : h('p', { class: 'hint' }, u.busy ? 'It is humming. Finish quickly.' : 'Do everything a node asks for, and nothing else, within a few seconds. Bare hands set off what is awake.'),
      u.console && u.has ? h('div', { class: 'row' }, h('p', {}, h('b', {}, String(u.total)), ' points to extract'), h('button', { class: 'pill lit', disabled: !u.total, onclick: set('extract') }, 'Extract')) : null,
      l.length ? h('ul', { class: 'mix' }, l.filter((n) => n.open || n.need).map((n) => h('li', { class: n.open && !n.act ? 'dim' : '' }, h('span', {}, h('b', {}, n.open ? n.does : `Locked, depth ${n.depth + 1}`), h('small', {}, n.open ? `${n.act ? 'Awake' : 'Asleep'} · ${n.left} of ${n.most} uses left · opened by ${n.need.toLowerCase()}` : `Wants: ${[...new Set(deep(n))].join(' + ').toLowerCase()}`)), n.pts ? h('small', { class: 'ok' }, String(n.pts)) : null))) : null); return true;
  }
  if (u.kind === 'bounties') { frame(u.n, off, h('p', { class: 'hint' }, 'Print the label, stick it on a crate that holds everything, and send the crate on the supply shuttle.'), h('ul', { class: 'mix' }, u.jobs.map((j: any) => h('li', {}, h('span', {}, h('b', {}, j.want.map((q: any) => `${q[1]} × ${q[0]}`).join(', ')), h('small', {}, `Pays ${j.pay}. ${j.why}`)), h('button', { class: 'pill', onclick: set('print', j.no) }, 'Label'))))); return true; }
  if (u.kind === 'supply') {
    const go = u.ship === 'away' ? 'Call the shuttle' : u.ship === 'docked' ? 'Send it off' : ''; frame(u.n, off, h('p', {}, tripText(u)), h('div', { class: 'read tally' }, h('p', {}, h('b', {}, String(u.waiting)), h('span', {}, 'crates on order')), h('p', {}, h('b', {}, String(u.aboard)), h('span', {}, 'things aboard')), h('p', {}, h('b', {}, String(u.cash)), h('span', {}, 'in the cargo account'))),
      u.sold ? h('p', {}, `Last trip: ${u.sold}.`) : null, u.bay ? null : h('p', { class: 'hint' }, 'This station has no berth for the shuttle. Goods arrive around this console, and crates near it are taken away.'), h('p', { class: 'hint' }, 'Anything left aboard is sold when the shuttle leaves.'),
      go && u.can ? h('div', { class: 'row' }, h('button', { class: 'pill lit', onclick: set('fly') }, go)) : go ? h('p', { class: 'hint' }, 'Only cargo can send it.') : null); return true;
  }
  return false;
}
const tripText = (u: any) => ({ away: 'The supply shuttle is waiting at the depot.', coming: `The supply shuttle arrives in ${u.due} s.`, docked: 'The supply shuttle is docked.', going: 'The supply shuttle is leaving.', depot: 'The supply shuttle is at the depot, unloading.' } as Record<string, string>)[u.ship];
/** The order catalogue, by shelf or by search. */
function shop(u: any, ask: (id: string, n: number) => void): HTMLElement {
  const list = h('ul', { class: 'mix' }), find = h('input', { type: 'search', placeholder: 'Search the catalogue', 'aria-label': 'Search the catalogue', value: mem.find }) as HTMLInputElement, shelf = h('select', { 'aria-label': 'Shelf' }, [...new Set(WARES.map((q) => q.cat))].map((c) => h('option', { value: c, selected: c === mem.shelf }, c))) as HTMLSelectElement;
  const pays = h('select', { 'aria-label': 'Account' }, Object.keys(u.bank).map((c) => h('option', { value: c, selected: c === (mem.acct || u.mine) }, `${c} pays`))) as HTMLSelectElement;
  const fill = () => { mem.find = find.value; mem.shelf = shelf.value; const q = mem.find.trim().toLowerCase(); list.replaceChildren(...WARES.filter((w) => (q ? w.name.toLowerCase().includes(q) : w.cat === mem.shelf)).slice(0, 40).map((w) => h('li', {}, h('span', {}, h('b', {}, w.name), h('small', {}, `${w.cost} · ${w.desc}`)), h('button', { class: 'pill', onclick: () => ask(w.id, 1) }, 'Order')))); };
  find.oninput = fill; shelf.onchange = () => { find.value = ''; fill(); }; pays.onchange = () => { mem.acct = pays.value; }; mem.shelf ||= shelf.value; shelf.value = mem.shelf; fill(); return h('div', { class: 'book shop' }, h('div', { class: 'row' }, shelf, pays), find, list);
}
