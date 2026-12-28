// What makes them people and not staff: things to argue about, what they remember of you, what
// they are after, what gives them the creeps, and how they take each other's habits.
// Everything here comes from content/ours/topics.json, pursuits.json and characters.json.
import type { Act, Meant } from './speech.ts';
import type { Mind } from './mind.ts';
import type { Event } from './types.ts';
import { deptOf } from './tasks.ts';
import { hash } from './nature.ts';
import talk from '../../content/ours/topics.json' with { type: 'json' };
import pursuits from '../../content/ours/pursuits.json' with { type: 'json' };

interface Topic { id: string; name: string; re: string; like: string[]; hate: string[] }
interface Pursuit { at?: string[]; emote?: string[]; say?: string[]; got: string[]; every: number; use?: string }
interface Dread { near: string; emote: string[]; say: string[] }
interface Reaction { re: string; emote: string[]; if?: [string, number, number?]; no?: string[]; nosay?: string[] }
export const TOPICS = (talk.topics as Topic[]).map((t) => ({ ...t, find: new RegExp(`\\b(${t.re})\\b`, 'i') }));
export const pursuitOf = (want: string) => (pursuits.wants as Record<string, Pursuit>)[want];
const FEAR = pursuits.fears as Record<string, Dread>, REACT = (pursuits.reactions as unknown as Reaction[]).map((r) => ({ ...r, find: new RegExp(r.re) }));
type Say = (acts: string[], slots?: Record<string, string>, extra?: string[]) => boolean;

// ---- opinions ------------------------------------------------------------------------------------
/** For or against. Theirs for life: ask twice and the answer is the same. */
export const likes = (m: Mind, t: { id: string }) => (m.body.job === 'Clown' && t.id === 'clown') || (m.body.job === 'Botanist' && t.id === 'plants') || hash(`${m.body.name}/${t.id}`) % 2 === 0;
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).filter((w) => w.length > 3));
/** Whether somebody sounded for it, against it, or was only asking. */
export function leaning(text: string, t: Topic): 1 | -1 | 0 {
  const w = words(text), like = (l: string) => { const q = [...words(l)]; return q.filter((x) => w.has(x)).length / Math.max(1, q.length); }, a = Math.max(...t.like.map(like)), b = Math.max(...t.hate.map(like));
  if (Math.max(a, b) > 0.6) return a > b ? 1 : -1; if (/\?/.test(text)) return 0;
  if (/\b(hate|worst|awful|terrible|horrible|bad|boring|stupid|cant stand|dont like|not a fan|overrated|disgusting)\b/i.test(text.replace(/'/g, ''))) return -1; return /\b(love|like|best|great|good|favou?rite|miss|amazing|lovely|nice|enjoy)\b/i.test(text) ? 1 : 0;
}
/** Starts on something they have views about. */
export function opine(m: Mind, to = ''): boolean {
  const list = TOPICS.filter((t) => m.can(`topic:${t.id}`)); if (!list.length) return false; const t = m.r.pick(list); m.rest(`topic:${t.id}`, 900); return m.tell([], {}, { extra: likes(m, t) ? t.like : t.hate, ...(to ? { to } : {}) });
}
/** Answers somebody who brought up one of those things. True if it was one. */
export function chew(m: Mind, u: Meant, who: string, say: Say): boolean {
  if (!/^(unknown|chat|question|opinion)$/.test(u.act) || (u.act === 'opinion' && u.who.some((n) => n !== m.body.name && n !== who))) return false; const t = TOPICS.find((q) => q.find.test(u.text)); if (!t) return false;
  const mine = likes(m, t), own = mine ? t.like : t.hate, lean = leaning(u.text, t); m.rest(`topic:${t.id}`, 900); if (!lean) return say([], {}, own) || say(['ack']);
  const same = (lean > 0) === mine, fresh = !m.mem.has('view', who, t.name, 5); if (who) { const f = m.mem.note('view', { who, what: t.name, src: 'told', by: who, s: same ? 'same' : 'other' }); if (f.n > 2 && m.dice(0.6)) { if (m.dice(0.5)) m.emote(m.r.pick(same ? ['nods.', 'smiles.'] : ['shakes their head.', 'waves a hand.'])); return true; } }
  // Agreeing makes friends. Arguing is company too, unless they are the sort to mind.
  if (fresh) { m.mem.feel(who, { like: same ? 4 : m.trait('temper') > 62 ? -3 : 1 }); m.lonely = Math.max(0, m.lonely - 6); m.bored = Math.max(0, m.bored - 6); }
  return m.dice(0.5) ? say([], {}, own) || say([], {}, same ? talk.agree : talk.differ) : say([], {}, same ? talk.agree : talk.differ) || say([], {}, own);
}

// ---- themselves -----------------------------------------------------------------------------------
const first = (n: string) => n.split(' ')[0], mine = (s: string) => s.replace(/\btheir\b/g, 'my');
/** Questions about the person rather than the station. They tell friends more than strangers. */
export function personal(m: Mind, act: Act, who: string, say: Say): boolean {
  const o = who ? m.mem.of_(who) : null, n = m.nature, known = [...m.mem.people.values()].filter((q) => q.name !== m.body.name && q.name !== who);
  switch (act) {
    case 'about': m.lonely = Math.max(0, m.lonely - 8); if (who) m.mem.feel(who, { like: 2 }); return say(['about', 'whoami']);
    case 'afraid': if ((o?.like ?? 50) + (o?.trust ?? 50) + n.trait.honesty * 0.5 > 118) { if (who) m.mem.feel(who, { trust: 4 }); return say(['afraid.tell'], { fear: n.fear }); } return say(['afraid.hide']);
    case 'dream': return say(['dream'], { want: mine(n.want) });
    case 'pals': { const p = known.filter((q) => q.like > 62).sort((a, b) => b.like - a.like)[0]; return p ? say(['pals'], { who: first(p.name) }) : say(['pals.none']); }
    case 'foes': { const p = known.filter((q) => q.grudge > 25 || q.like < 36).sort((a, b) => b.grudge - b.like - a.grudge + a.like)[0]; return p && ((o?.trust ?? 50) > 44 || n.trait.honesty > 60) ? say(['foes'], { who: first(p.name) }) : say(['foes.none']); }
    case 'remember': return recall(m, who, say) || say(['knows.no']);
    default: return false;
  }
}
/** Something that passed between the two of them, worst first. */
function recall(m: Mind, who: string, say: Say, fresh = false): boolean {
  const l = [...m.mem.facts.values()].filter((f) => f.who === who && (f.k === 'deed' || f.k === 'view') && (!fresh || (!f.told && m.now - f.t > 90))); for (const k of ['hit', 'healed', 'insult', 'gift']) { const f = l.find((q) => q.k === 'deed' && q.what === k); if (f && (k !== 'hit' && k !== 'insult' || m.mem.of_(who).grudge > 8 || !fresh)) { f.told++; return say([`knows.${k}`], { what: f.s }); } }
  const v = l.find((f) => f.k === 'view'); if (!v) return false; v.told++; return fresh ? say([], { what: v.what }, v.s === 'same' ? talk.same : talk.again) : say(['knows.talk'], { what: v.what });
}
/** Something done to them, kept for a long time. */
export function deed(m: Mind, who: string, what: 'hit' | 'healed' | 'insult' | 'gift', s = '') { if (!who || /^(Unknown|Someone)$/.test(who) || who === m.body.name) return; const f = m.mem.note('deed', { who, what, s, src: 'felt' }); if (f.n > 1 && m.now - f.first > 300) { f.told = 0; f.first = m.now; } }
/** Meeting somebody there is history with. */
export const rememberMe = (m: Mind, who: string) => recall(m, who, (a, s, x) => m.tell(a, s, { to: who, extra: x }), true);
/** Read off their own screen: who has just looked after them. */
export function thank(m: Mind, text: string) { const who = /^(.+) patched you up\.$/.exec(text)?.[1]; if (!who) return; deed(m, who, 'healed'); m.mem.feel(who, { like: 7, trust: 6, debt: 14, fear: -10 }); m.tell(['thankheal'], {}, { to: who, pause: 1 }); }

// ---- each other -------------------------------------------------------------------------------------
/** Somebody waved, hummed, or was sick. */
export function react(m: Mind, e: Extract<Event, { k: 'emote' }>) {
  if (e.id === m.body.id || m.caretaker || m.body.kind || m.saying || !m.can('react') || m.stress > 60 || m.goal?.urgent) return; const p = m.here.find((q) => q.id === e.id); if (p && Math.hypot(p.x - m.f.x, p.y - m.f.y) > 6) return;
  const r = REACT.find((q) => q.find.test(e.text)); if (!r || !m.dice(0.25 + m.trait('sociability') / 220)) return; m.rest('react', m.r.range(35, 70)); const [t, n, up = 1] = r.if ?? ['humour', -1], yes = (m.trait(t as 'humour') - n) * up > 0;
  if (!yes && r.nosay) { m.mem.feel(e.who, { like: -2 }); m.tell([], {}, { extra: r.nosay, to: e.who }); return; } const l = yes ? r.emote : r.no ?? []; if (l.length) m.emote(m.r.pick(l)); if (yes && l.length) m.mem.feel(e.who, { like: 1 });
}
const near = (m: Mind, re: RegExp, d = 4) => m.here.some((p) => !p.down && re.test(p.job) && Math.hypot(p.x - m.f.x, p.y - m.f.y) < d), fresh = (m: Mind, k: string, s = 12) => m.mem.of(k, 30).some((f) => f.area === m.area && m.now - f.t < s);
const NEAR: Record<string, (m: Mind) => boolean> = {
  fire: (m) => fresh(m, 'fire'), breach: (m) => fresh(m, 'breach', 25), dark: (m) => !m.lit, blood: (m) => deptOf(m.body.job) !== 'Medical' && m.here.some((p) => p.bleeding || p.bloody), small: (m) => /^(maint|pod|janitor|cell)/.test(m.area), crowd: (m) => m.here.length > 4, law: (m) => deptOf(m.body.job) !== 'Security' && near(m, /Security|Warden/),
  alone: (m) => !m.here.length, doctor: (m) => m.f.hp > 0 && deptOf(m.body.job) !== 'Medical' && near(m, /Medical|Paramedic/), engine: (m) => /^(engBay|engine|crystal)/.test(m.area), boss: (m) => near(m, /^(Captain|Head)/, 5) && !/^(Captain|Head)/.test(m.body.job), noise: (m) => m.mem.of('noise', 30).some((f) => m.now - f.t < 3),
};
/** The thing they cannot stand is right here. It shows, whoever they are and whatever they are hiding. */
export function dread(m: Mind): boolean {
  const f = FEAR[m.nature.fear]; if (!f || !m.can('dread') || m.goal?.urgent || !NEAR[f.near]?.(m) || !m.dice(0.2)) return false; m.rest('dread', m.r.range(170, 320));
  if (f.near === 'alone') m.lonely = Math.min(100, m.lonely + 22); else if (f.near === 'boss') { m.bored = 0; m.cool.delete('post'); } else { m.shock(7); if (/fire|breach|dark|blood|small|engine/.test(f.near)) m.creeps = { t: m.now, area: m.area }; }
  if (m.dice(0.6)) m.emote(m.r.pick(f.emote)); else m.tell([], {}, { extra: f.say }); return true;
}

// ---- habits with a mouth -----------------------------------------------------------------------------
const ODD: [string, string][] = [['dark', 'the lights go'], ['breach', 'a window breaks'], ['beast', 'something crawls out of a vent'], ['theft', 'things go missing'], ['dead', 'somebody stops turning up'], ['fire', 'something catches light'], ['noise', 'there is a bang nobody explains']];
/** Two things that did happen, and a line between them that is probably not there. */
export function theory(m: Mind): boolean { const l = ODD.filter(([k]) => m.mem.of(k, 15).length); if (l.length < 2) return false; const a = m.r.pick(l), b = m.r.pick(l.filter((q) => q !== a)); return m.tell(['theory'], { a: a[1], b: b[1] }, { ch: m.radio('Common') }); }
export function bet(m: Mind): boolean { if (m.mem.has('bet', '', '', 0)) return false; const p = m.here.find((q) => !q.down && q.name !== 'Unknown' && q.name !== 'Someone' && Math.hypot(q.x - m.f.x, q.y - m.f.y) < 4); if (!p) return false; const w = m.r.pick(ODD.slice(0, 4)); if (!m.tell(['bet'], { what: w[1] }, { to: p.name })) return false; m.mem.note('bet', { who: p.name, what: w[0], s: w[1], src: 'plan', sure: 100 }); return true; }
/** Did it happen? They keep score, out loud, the next time the two of them are together. */
export function settleBets(m: Mind) {
  const f = m.mem.has('bet', '', '', 0); if (!f) return; const won = m.mem.of(f.what, 10).some((q) => q.first > f.t), late = m.now - f.t > 600; if (!won && !late) return; if (m.now - f.t > 1500) { m.mem.drop(f); return; }
  if (m.here.some((p) => p.name === f.who && !p.down) && m.tell([won ? 'bet.won' : 'bet.lost'], { what: 'luck' }, { to: f.who })) { m.mem.drop(f); m.mem.feel(f.who, { like: 2 }); m.pride = Math.min(100, m.pride + (won ? 8 : 0)); }
}
/** Something they say because of who they are, with the room as it really is. */
export function musing(m: Mind, lines: string[]): boolean { const p = m.here.find((q) => !q.down && q.name !== 'Unknown' && q.name !== 'Someone'); return m.tell([], { n: String(m.here.length + 1), mins: String(Math.max(1, Math.round(m.now / 60))), where: m.where(), ...(p ? { who: first(p.name) } : {}) }, { extra: m.here.length ? lines : lines.filter((l) => !/\{n\}/.test(l)) }); }
