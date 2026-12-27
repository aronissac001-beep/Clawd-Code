// Sheets for the departments' own machines: the chemist's bench, the cryo pod, and the rest as they come.
import cargo from '../content/generated/cargo.json' with { type: 'json' };
import { KITCHEN } from '../sim/content.ts';
import { buzz, h } from './dom.ts';

type Kid = Node | string | null | false | undefined | Kid[]; type Send = (m: object) => void;
type Mix = [string, string, string, number][];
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
export function book(): HTMLElement {
  const all = KITCHEN.reactions.filter((r) => Object.keys(r.to).length && !/Foods|Drinks/.test('')).map((r) => ({ r, id: Object.keys(r.to)[0] })).filter((q) => KITCHEN.reagents[q.id]?.fx || !KITCHEN.reagents[q.id]?.thirst).sort((a, b) => (KITCHEN.reagents[b.id]?.med ?? 0) - (KITCHEN.reagents[a.id]?.med ?? 0) || nameOf(a.id).localeCompare(nameOf(b.id)));
  const list = h('ul', {}), find = h('input', { type: 'search', placeholder: 'Search the book', 'aria-label': 'Search the book' }) as HTMLInputElement;
  const fill = () => { const q = find.value.trim().toLowerCase(); list.replaceChildren(...all.filter((x) => !q || nameOf(x.id).toLowerCase().includes(q) || use(x.id).toLowerCase().includes(q)).slice(0, q ? 40 : 24).map(({ r, id }) => h('li', {}, drop(KITCHEN.reagents[id]?.color ?? '#fff'), h('span', {}, h('b', {}, nameOf(id)), h('small', {}, `${parts(r.from, r.cat)}${r.min ? `, heated to ${Math.round(r.min - 273.15)} °C` : ''}. ${use(id)}`))))); };
  find.oninput = fill; fill(); return h('details', { class: 'book' }, h('summary', {}, 'Recipe book'), find, list);
}
const mem = { amount: 10, dose: 10, find: '', shelf: '', acct: '' };
const WARES = cargo.wares as { id: string; cost: number; cat: string; name: string; desc: string }[];
const chips = (vals: number[], on: number, pick: (n: number) => void) => h('div', { class: 'chips' }, vals.map((n) => h('button', { class: n === on ? 'on' : '', onclick: () => { buzz(8); pick(n); } }, `${n}u`)));
/** How much each tap pours at a lab dispenser. */
export const amounts = (again: () => void) => chips([1, 5, 10, 15, 30, 50], mem.amount, (n) => { mem.amount = n; again(); });
export const amount = () => mem.amount;

export function labPanel(u: any, frame: (t: string, ...b: Kid[]) => void, send: Send, again: () => void): boolean {
  const set = (what: string, v?: number) => () => { buzz(10); send({ t: 'set', id: u.id, do: what, v }); };
  const off = u.power === false ? h('p', { class: 'hint' }, 'It has no power.') : null;
  if (u.kind === 'chemmaster') {
    const rows = (m: Mix, verb: string, label: string) => h('ul', { class: 'mix' }, m.map(([k, n, c, v]) => h('li', {}, drop(c), h('span', {}, h('b', {}, n), h('small', {}, `${v} units`)), h('button', { class: 'pill', onclick: set(`${verb}:${k}`, mem.amount) }, `${label} ${mem.amount}`), h('button', { class: 'pill', onclick: set(`${verb}:${k}`) }, 'All'))));
    const total = (u.buf as Mix).reduce((n, q) => n + q[3], 0), doses = [5, 10, 15, 20];
    frame(u.n, off, h('h3', {}, u.cup ? `In the ${u.cup}` : 'No beaker'), u.cup ? (u.in.length ? rows(u.in, 'take', 'Move') : h('p', { class: 'hint' }, 'It is empty.')) : h('p', { class: 'hint' }, 'Tap the machine holding a beaker to put it in.'),
      u.cup ? h('div', { class: 'row' }, chips([1, 5, 10, 25], mem.amount, (n) => { mem.amount = n; again(); }), h('button', { class: 'pill', onclick: set('eject') }, 'Take it out')) : null,
      h('h3', {}, `Buffer, ${Math.round(total)} units`), u.buf.length ? rows(u.buf, 'back', 'Return') : h('p', { class: 'hint' }, 'Move chemicals here, then turn them into pills or a bottle.'),
      u.buf.length ? [h('div', { class: 'ctl' }, h('span', {}, 'Dose'), chips(doses, mem.dose, (n) => { mem.dose = n; again(); })), h('div', { class: 'row' }, h('button', { class: 'pill lit', onclick: set('pills', mem.dose) }, `Make ${Math.min(10, Math.ceil(total / mem.dose - 0.01))} pills`), h('button', { class: 'pill', onclick: set('bottle', 30) }, 'Fill a bottle'), h('button', { class: 'pill', onclick: set('dump') }, 'Pour away'))] as any : null); return true;
  }
  if (u.kind === 'cryo') {
    frame(u.n, off, u.who ? h('div', { class: 'read' }, h('p', { class: u.state ? 'bad' : '' }, h('b', {}, u.who), h('b', {}, `${u.hurt} damage`), h('span', {}, `${u.c} °C`))) : h('p', { class: 'hint' }, 'Drag someone here and tap the pod, or long-press it to climb in. Cryoxadone heals almost anything, but only below 0 °C.'),
      u.who && u.blood.length ? h('ul', { class: 'mix' }, u.blood.map(([, n, c, v]: any) => h('li', {}, drop(c), h('span', {}, h('b', {}, n), h('small', {}, `${v} units in the blood`))))) : null,
      h('p', {}, u.cup ? `Dripping from the ${u.cup}: ${u.in.map((q: any) => q[1]).join(', ') || 'nothing'}.` : 'No beaker fitted.'), h('div', { class: 'row' }, u.who ? h('button', { class: 'pill lit', onclick: set('out') }, 'Let them out') : null, u.cup ? h('button', { class: 'pill', onclick: set('eject') }, 'Take the beaker') : null)); return true;
  }
  if (u.kind === 'orders') {
    const waiting = u.orders.filter((o: any) => !o.ok), going = u.orders.filter((o: any) => o.ok);
    const line = (o: any) => h('li', {}, h('span', {}, h('b', {}, `${o.n > 1 ? `${o.n} × ` : ''}${o.name}`), h('small', {}, `${o.by} · ${o.acct} pays ${o.cost}`)), u.can && !o.ok ? [h('button', { class: 'pill lit', onclick: set('ok', o.no) }, 'Approve'), h('button', { class: 'pill', onclick: set('deny', o.no) }, 'Refuse')] : null);
    frame(u.n, off, h('p', {}, tripText(u)), h('dl', { class: 'bank' }, Object.entries(u.bank).map(([k, n]) => [h('dt', {}, k), h('dd', {}, String(n))]).flat()),
      waiting.length ? [h('h3', {}, 'Waiting for approval'), h('ul', { class: 'mix' }, waiting.map(line))] : null, going.length ? [h('h3', {}, 'On order'), h('ul', { class: 'mix' }, going.map(line))] : null,
      h('h3', {}, 'Order something'), shop(u, (id, n) => { buzz(10); send({ t: 'set', id: u.id, do: `ask:${id}`, v: n, s: mem.acct || u.mine }); }));  return true;
  }
  if (u.kind === 'bounties') { frame(u.n, off, h('p', { class: 'hint' }, 'Print the label, stick it on a crate that holds everything, and send the crate on the supply shuttle.'), h('ul', { class: 'mix' }, u.jobs.map((j: any) => h('li', {}, h('span', {}, h('b', {}, j.want.map((q: any) => `${q[1]} × ${q[0]}`).join(', ')), h('small', {}, `Pays ${j.pay}. ${j.why}`)), h('button', { class: 'pill', onclick: set('print', j.no) }, 'Label'))))); return true; }
  if (u.kind === 'supply') {
    const go = u.ship === 'away' ? 'Call the shuttle' : u.ship === 'docked' ? 'Send it off' : ''; frame(u.n, off, h('p', {}, tripText(u)), h('div', { class: 'read' }, h('p', {}, h('b', {}, String(u.waiting)), h('span', {}, 'crates on order')), h('p', {}, h('b', {}, String(u.aboard)), h('span', {}, 'things aboard')), h('p', {}, h('b', {}, String(u.cash)), h('span', {}, 'in the cargo account'))),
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
