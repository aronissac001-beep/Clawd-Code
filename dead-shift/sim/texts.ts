// Messages from one PDA to another. They belong to the PDA and the card in it, not to the person: whoever
// carries it reads them, and whoever writes on it is taken for its owner.
import type { Ent, World } from './world.ts';
import { channelUp, clean } from './actions.ts';
import { jammed } from './blast.ts';

export interface Text { /** The other end. */ n: string; me: 0 | 1; x: string; at: number }
const KEEP = 60;
export const ownerOf = (w: World, pda: Ent): string => { for (const i of pda.items ?? []) { const c = w.get(i); if (c?.def.idCard && c.idName) return c.idName; } return ''; };
/** The one in their hand if there is one, else the one they wear. */
export function pdaOf(w: World, e: Ent): Ent | undefined { const b = e.body!; for (const i of [b.hands[b.active], b.hands[1 - b.active], b.slots.id]) { const t = i ? w.get(i) : undefined; if (t?.def.pda) return t; } }
/** Where a message to somebody ends up: every PDA with their card in it, wherever it lies. */
function inboxes(w: World, name: string): Ent[] {
  const who = w.crew().find((e) => e.body!.name === name), own = who && [who.body!.slots.id, ...who.body!.hands].map((i) => w.get(i)).find((t) => t?.def.pda && ownerOf(w, t) === name); if (own) return [own];
  return [...w.ents.values()].filter((t) => t.def.pda && ownerOf(w, t) === name).slice(0, 3);
}
const add = (t: Ent, l: Text) => { (t.texts ??= []).push(l); if (t.texts.length > KEEP) t.texts.shift(); t.textVer = (t.textVer ?? 0) + 1; };

export function text(w: World, a: Ent, to: string, raw: string): boolean {
  const x = clean(raw), p = pdaOf(w, a), no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (!x) return false; if (!p) return no('You have no PDA on you.');
  const me = ownerOf(w, p); if (!me) return no('The PDA wants an ID card in it first.'); if (me === to) return no('That is this PDA.'); if (jammed(w, a) || !channelUp(w, 'Common')) return no('Not sent. Telecoms must be down.');
  const l = inboxes(w, to); if (!l.length) return no('There is no PDA by that name.'); const at = Math.floor(w.seconds); add(p, { n: to, me: 1, x, at });
  for (const t of l) { add(t, { n: me, me: 0, x, at }); const o = w.owner(t); w.happenings.push({ k: 'text', from: a.id, name: me, to: o.body ? o.id : 0, for: to, text: x, x: o.x, y: o.y }); if (o.body && !o.body.inside) w.sound('beep', o.x, o.y, 0.25, 3); }
  w.log(a.id, `[to ${to}${me === a.body!.name ? '' : ` as ${me}`}] ${x}`); w.round?.count('talk', a.id); return true;
}
/** What the screen of the PDA they carry shows. */
export const screen = (w: World, e: Ent) => { const p = e.body!.beast ? undefined : pdaOf(w, e); return { t: 'texts', own: p ? ownerOf(w, p) : '', l: p?.texts ?? [] }; };
