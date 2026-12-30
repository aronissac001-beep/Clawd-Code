// What is folded up in somebody. Everybody carries a few sleeping genes. The console shows one as pairs of letters with
// some missing: A goes with T, C with G. Fill it in rightly and the gene wakes. Every round writes them differently.
// Each useful one strains the body, and too many at once make it ill. SS14 has no genetics; this is ours.
import data from '../content/ours/medicine.json' with { type: 'json' };
import { scannerBy } from './clone.ts';
import type { Desk } from './consoles.ts';
import { lying } from './consoles.ts';
import { IS_DEAD, begin, heal, hurtBody, sum } from './life.ts';
import type { Life } from './life.ts';
import { clearLine } from './actions.ts';
import { scatter } from './systems.ts';
import type { Ent, World } from './world.ts';

type Gene = { name: string; does: string; strain: number; bad?: number };
const G = data.genes, LIST = G.list as Record<string, Gene>, IDS = Object.keys(LIST), PAIR: Record<string, string> = { A: 'T', T: 'A', C: 'G', G: 'C' };
/** One round's spelling of a gene: the top strand, and whether anybody has read it yet. */
export interface Spell { top: string; known?: boolean; /** The number it goes by until it is read, dealt out afresh each round. */ no: number }
/** A console's page: whose gene, and what has been filled in. */
export interface Page { who: number; id: string; top: string; low: string }
const spell = (w: World, id: string): Spell => { let s = w.spells.get(id); if (!s) { let top = ''; for (let i = 0; i < G.pairs; i++) top += w.rng.pick(['A', 'T', 'C', 'G']); const used = [...w.spells.values()].map((q) => q.no), no = w.rng.pick(IDS.map((_, i) => i + 1).filter((n) => !used.includes(n))); w.spells.set(id, (s = { top, no })); } return s; };
const ok = (t: Ent) => { const b = t.body!; return !b.chassis && (!b.beast || /^(monkey|kobold)$/.test(b.beast)) && !b.bones && !b.life.zombie && b.life.state !== IS_DEAD; };
function carried(w: World, t: Ent): string[] { const l = t.body!.life; if (!l.seeds) { l.seeds = []; while (l.seeds.length < G.each) { const k = w.rng.pick(IDS); if (!l.seeds.includes(k)) l.seeds.push(k); } } return l.seeds; }
const isDesk = (e: Ent) => e.p === 'ComputerDna';
export const has = (e: Ent, id: string) => !!e.body?.life.genes?.includes(id);
/** Taking and pressing things without going over there: seen, not on anybody, and not too far. */
export const farHands = (w: World, a: Ent, o: Ent) => has(a, 'far') && !o.body && !a.body!.life.state && Math.hypot(o.x - a.x, o.y - a.y) <= G.far && clearLine(w, a.x, a.y, o.x, o.y);
export const strain = (l: Life) => (l.genes ?? []).reduce((n, k) => n + LIST[k].strain, 0);
export function wakeGene(w: World, t: Ent, id: string) { const l = t.body!.life; if (l.genes?.includes(id)) return; (l.genes ??= []).push(id); t.body!.lookVer++; w.tell(t.id, `Something in you has changed. ${LIST[id].does}`, LIST[id].bad ? 'warn' : undefined); w.log(t.id, `gained a gene: ${LIST[id].name}`); }
export function hushGene(w: World, t: Ent, id: string) { const l = t.body!.life; if (!l.genes?.includes(id)) return; l.genes = l.genes.filter((k) => k !== id); if (!l.genes.length) l.genes = undefined; t.body!.lookVer++; w.tell(t.id, `You are not what you were: ${LIST[id].name.toLowerCase()} is gone.`); }
/** Once a second. */
export function express(w: World, e: Ent, l: Life) {
  const up = !l.state && l.asleep <= w.tick, over = strain(l) - G.limit; if (over > 0) hurtBody(w, e, { Radiation: (G.sick * over) / 100 }, { armour: false, quiet: true }); if (over > 0 && w.rng.chance(0.02)) w.tell(e.id, 'Your skin crawls. This is too much change for one body.', 'warn');
  for (const k of l.genes!) switch (k) {
    case 'heal': if (w.tick - l.hurtAt > 100) heal(w, e, { Blunt: -0.15, Slash: -0.15, Piercing: -0.15, Heat: -0.1 }); break; case 'cough': if (up && w.rng.chance(0.02)) w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'coughs.', x: e.x, y: e.y }); break;
    case 'hulk': { l.stam = 0; if (sum(l.dmg) > G.hulk.until || l.state) { hushGene(w, e, 'hulk'); w.fall(e, 4); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'shrinks, and is a person again.', x: e.x, y: e.y }); } break; }
    case 'clumsy': if (up && w.rng.chance(0.006)) { w.fall(e, 1.5); w.tell(e.id, 'You trip over nothing.'); } break; case 'eyes': if (up && w.rng.chance(0.008)) { l.dazed = Math.max(l.dazed, w.ticks(2.5)); w.tell(e.id, 'Spots, everywhere.'); } break;
    case 'nerves': if (up && w.rng.chance(0.008)) { const it = w.get(e.body!.hands[e.body!.active]); if (it && !it.fixed && !it.still) { w.toFloor(it, ...scatter(w, e.x, e.y, 0.3)); w.tell(e.id, `You let go of the ${it.def.name}.`); } } break;
  }
}

export function dnaTap(w: World, a: Ent, t: Ent): boolean | null { if (!isDesk(t)) return null; a.body!.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
const inIt = (w: World, e: Ent) => { const s = scannerBy(w, e), q = s && s.powered !== false ? lying(w, s) : undefined; return q && ok(q) ? q : undefined; };
const title = (w: World, id: string) => (spell(w, id).known ? LIST[id].name : `Unread gene ${spell(w, id).no}`);
/** What the console calls a gene when it talks to a client: never its name before somebody has read it. */
const code = (w: World, id: string) => { const q = spell(w, id); return q.known ? id : `#${q.no}`; }, decode = (w: World, s: string) => (s[0] === '#' ? [...w.spells].find(([, q]) => `#${q.no}` === s && !q.known)?.[0] ?? '' : w.spells.get(s)?.known ? s : '');
export function dnaPanel(w: World, e: Ent, a?: Ent): Desk | null {
  if (!isDesk(e)) return null; if (e.powered === false) return { kind: 'desk', note: 'It has no power.' }; if (a && !w.opens(a, e, [['Medical'], ['Research']])) return { kind: 'desk', note: 'Medical and Science staff only.' }; type B = [string, number, string, string, number];
  const q = inIt(w, e); if (!q) return { kind: 'desk', note: scannerBy(w, e) ? 'Lay somebody living in the scanner. It reads what is asleep in them.' : 'No scanner close enough.' }; const l = q.body!.life, p = e.page?.who === q.id ? e.page : undefined;
  if (p) { const at = hole(p); return { kind: 'desk', mono: 1, title: title(w, p.id), note: 'A goes with T, and C with G. Where both are missing you have to guess: a wrong strand burns.', rows: [['Top', [...p.top].map((c) => (c === '?' ? '·' : c)).join(' '), 0], ['Bottom', [...p.low].map((c) => (c === '?' ? '·' : c)).join(' '), 0], ['Next', `Pair ${at[0] + 1}, ${at[1] ? 'bottom' : 'top'}`, 0]], btns: [...['A', 'T', 'C', 'G'].map((c) => ['put', 0, c, c, 0] as B), ['back', 0, '', 'Back', 0]] }; }
  const all = [...new Set([...carried(w, q), ...(l.genes ?? [])])]; return { kind: 'desk', title: `Genes of ${w.nameOf(q)}`, note: 'Wake a gene by completing its strand. Once read, it can be switched or printed at once.', rows: [['Strain', `${strain(l)} of ${G.limit}`, strain(l) > G.limit ? 1 : 0], ...all.map((k) => [title(w, k), l.genes?.includes(k) ? (w.spells.get(k)?.known ? `Awake. ${LIST[k].does}` : 'Awake') : w.spells.get(k)?.known ? `Asleep. ${LIST[k].does}` : 'Asleep', l.genes?.includes(k) && w.spells.get(k)?.known && LIST[k].bad ? 1 : 0] as [string, string, number])],
    btns: all.flatMap((k): B[] => { const on = l.genes?.includes(k), known = w.spells.get(k)?.known; return known ? [[on ? 'hush' : 'wake', 0, k, `${on ? 'Put to sleep' : 'Wake'}: ${LIST[k].name}`, 0], ['print', 0, k, `Print: ${LIST[k].name}`, 0]] : [['read', 0, code(w, k), `Work on gene ${spell(w, k).no}`, 0]]; }) };
}
const hole = (p: Page): [number, 0 | 1] => { for (let i = 0; i < p.top.length; i++) { if (p.top[i] === '?') return [i, 0]; if (p.low[i] === '?') return [i, 1]; } return [-1, 0]; };
export function dnaRun(w: World, a: Ent, e: Ent, what: string, s: string): boolean | null {
  if (!isDesk(e)) return null; if (what !== 'put') s = decode(w, s); const no = (t: string) => { w.tell(a.id, t, 'warn'); w.sound('deny', e.x, e.y, 0.5, 6); return false; }; if (e.powered === false) return no('It has no power.'); if (!w.opens(a, e, [['Medical'], ['Research']])) return no('Access denied.'); const q = inIt(w, e); if (!q) return no('Nobody living is in the scanner.');
  const l = q.body!.life, mine = [...carried(w, q), ...(l.genes ?? [])]; if (what === 'back') { e.page = undefined; return true; }
  if (what === 'read' && mine.includes(s)) { const t = spell(w, s).top, top = [...t], low = [...t].map((c) => PAIR[c]), n = G.holes[0] + w.rng.int(G.holes[1] - G.holes[0] + 1); for (let i = 0; i < n + 2; i++) (w.rng.chance(0.5) ? top : low)[w.rng.int(G.pairs)] = '?'; e.page = { who: q.id, id: s, top: top.join(''), low: low.join('') }; if (hole(e.page)[0] < 0) e.page.top = '?' + e.page.top.slice(1); w.sound('keyboard', e.x, e.y, 0.4, 5); return true; }
  if (what === 'put' && e.page?.who === q.id && PAIR[s]) {
    const p = e.page, [i, row] = hole(p); if (i < 0) return false; const set = (t: string) => t.slice(0, i) + s + t.slice(i + 1); if (row) p.low = set(p.low); else p.top = set(p.top); if (hole(p)[0] >= 0) return true; const sp = spell(w, p.id), right = [...sp.top].map((c) => PAIR[c]).join(''); e.page = undefined;
    if (p.top !== sp.top || p.low !== right) { hurtBody(w, q, { Radiation: G.wrong }, { armour: false }); w.sound('buzzer', e.x, e.y, 0.6, 7); w.tell(a.id, 'The strand will not hold. Whoever is in there felt that.', 'warn'); w.log(a.id, `burnt a strand in ${q.body!.name}`); return true; }
    if (!sp.known) { sp.known = true; w.round?.count('genes', a.id); } w.sound('machine_done', e.x, e.y, 0.6, 7); wakeGene(w, q, p.id); w.log(a.id, `woke a gene in ${q.body!.name}: ${LIST[p.id].name}`); return true;
  }
  if (!mine.includes(s) || !w.spells.get(s)?.known) return false; if (what === 'wake') { wakeGene(w, q, s); w.log(a.id, `woke a gene in ${q.body!.name}: ${LIST[s].name}`); return true; } if (what === 'hush') { hushGene(w, q, s); return true; }
  if (what === 'print') { if ((e.busyUntil ?? 0) > w.tick) return no(`The printer needs ${Math.ceil((e.busyUntil! - w.tick) / 20)} s.`); e.busyUntil = w.ticks(G.print); const it = w.create('DnaInjector', ...scatter(w, e.x, e.y + 0.8, 0.2)); it.text = undefined; it.kind = s; w.sound('machine_done', e.x, e.y, 0.6, 7); w.log(a.id, `printed an injector: ${LIST[s].name}`); return true; } return false;
}
export function injector(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  if (it.p !== 'DnaInjector') return null; const id = it.kind ?? ''; if (!LIST[id]) return false; if (!ok(t)) { w.tell(a.id, 'It would do nothing for them.'); return false; }
  return begin(w, a, t === a ? 'Injecting yourself' : `Injecting ${w.nameOf(t)}`, 2, () => { if (!w.get(it.id)) return; w.remove(it); a.body!.invVer++; a.body!.lookVer++; w.sound('hiss', t.x, t.y, 0.4, 5); wakeGene(w, t, id); w.log(a.id, `injected ${t.body!.name} with a gene`); }, t.id);
}
export const geneText = (t: Ent) => (t.p === 'DnaInjector' && t.kind ? `Labelled: ${LIST[t.kind]?.name}. ${LIST[t.kind]?.does}` : '');
