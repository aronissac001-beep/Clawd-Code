// Conversation: what they make of what they hear, what they answer, and what they bring up
// themselves. Every claim about the station made here comes out of the speaker's own memory.
import { texting } from './texts.ts';
import { gigHeard, gigIn } from './gather.ts';
import { mate } from './sides.ts';
import { hearsShut } from './locked.ts';
import { hushed, machineHears, machineTalk, obeys } from './silicon.ts';
import { Mind } from './mind.ts';
import type { Fact } from './memory.ts';
import type { Heard } from './types.ts';
import { ITEMS, SMALL, ago, isNews, isOrder, understand } from './speech.ts';
import type { Act, Meant } from './speech.ts';
import { deptOf, seeing } from './tasks.ts';
import { PROTOS } from '../content.ts';
import { sly } from './shift.ts';
import { answered, justAnAnswer, learnTide, quizzed, recovered, replyTide, tideTalk } from './tide.ts';
import { chew, deed, dread, opine, personal, rememberMe, settleBets } from './banter.ts';

/** Told to stop: most people stop. Somebody with a bag full of trouble may not. */
const bolt = (m: Mind) => /^(wizard|ninja)$/.test(m.orders?.k ?? '') || sly(m) && m.got.length > 0 && (m.trait('bravery') + m.trait('paranoia')) / 2 + (m.bloodyAt ? 25 : 0) > 62;

export const HEAD: Record<string, string> = { ChiefEngineer: 'Engineering', ChiefMedicalOfficer: 'Medical', HeadOfSecurity: 'Security', Warden: 'Security', ResearchDirector: 'Science', Quartermaster: 'Cargo', HeadOfPersonnel: 'Service', Captain: '*' };
const boss = (m: Mind, who: string) => { const j = HEAD[jobOf(m, who)]; return j === '*' || (!!j && j === deptOf(m.body.job)); };
export const jobOf = (m: Mind, who: string) => (m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job).replace(/ /g, '');
const known = (n: string) => !!n && n !== 'Unknown' && n !== 'Someone';

// ---- listening -------------------------------------------------------------------------------
export function listen(m: Mind, h: Heard) {
  if (h.from === m.body.id) return; const radio = h.ch !== 'local' && h.ch !== 'whisper', who = known(h.name) ? h.name : '';
  if (m.nature.has('deaf') && !radio && !h.near && m.dice(0.5)) return;
  const u = understand(h.text, m.body.name, who || 'someone', m.crew.map((c) => c.n)); if (u.act === 'demand' && new RegExp(`\\b${m.body.job.replace(/([a-z])([A-Z])/g, '$1 $2')}\\b`, 'i').test(h.text)) u.named = true; if (justAnAnswer(m, h)) { quizzed(m, h, who); return; } if (isNews(u.act)) learn(m, u, h, who, radio); hearsShut(m, h.text, who, u.area); answered(m, h, who); quizzed(m, h, who); gigHeard(m, h, who); learnTide(m, u, who, radio);
  if (h.text.split(' ').length > 2 && !radio) m.lonely = Math.max(0, m.lonely - 4);
  const o = who ? m.mem.of_(who) : null; if (o && u.named) o.asked = m.now;
  if (m.body.kind && machineHears(m, h, u, who)) return;
  if (!forMe(m, u, h, radio)) return;
  if (u.act === 'unknown' && Mind.classify?.(h.text, (act) => { if (m.f && !m.f.state) reply(m, { ...u, act }, h, who, radio); })) return;
  reply(m, u, h, who, radio);
}
/** Something in the news: taken in like the radio, but there is nobody to answer. */
export function reads(m: Mind, h: Heard) { const who = known(h.name) ? h.name : '', u = understand(h.text, m.body.name, who || 'someone', m.crew.map((c) => c.n)); if (isNews(u.act)) learn(m, u, h, who, true); m.bored = Math.max(0, m.bored - 3); }
function reply(m: Mind, u: Meant, h: Heard, who: string, radio: boolean) {
  const o = who ? m.mem.of_(who) : null;
  // Two people can only go back and forth so long before one of them has work to do.
  const c = m.talks.get(h.name) ?? { n: 0, t: -99 }; if (m.now - c.t > 40) c.n = 0; c.t = m.now; c.n++; m.talks.set(h.name, c); const asked = u.question || isOrder(u.act) || /insult|threat|accuse|wantitem|trade|unknown/.test(u.act);
  if (c.n > (asked ? 9 : 4) || (!asked && c.n > 1 && m.dice(0.25 + c.n * 0.12))) return;
  if (o) o.talked = m.now; answer(m, u, h, who, radio ? h.ch : 'local');
}
/** Was that meant for them? By name, by standing nearest, or because they were just talking. */
function forMe(m: Mind, u: Meant, h: Heard, radio: boolean): boolean {
  if (u.named) return true; const other = m.crew.some((c) => c.n !== m.body.name && c.n !== h.name && new RegExp(`(^|[ ,])${c.n.split(' ')[0]}([ ,?!]|$)`, 'i').test(h.text) && !/where|seen|who|did it|opinion|think/i.test(h.text)); if (other) return false;
  if (m.body.kind === 'ai' && !u.named && !/\bA\.?I\b/i.test(h.text)) return u.act === 'whereperson' && !!factFor(m, u) && m.dice(0.7); if (m.body.kind === 'ai') return true;
  if (h.ch === 'pda') return true; if (radio) { if (u.act === 'whereperson' || u.act === 'whodid') return !!factFor(m, u) && m.dice(0.35); if (u.act === 'greet') return m.dice(m.trait('sociability') / 900); return false; }
  if (m.mem.of_(h.name).talked > m.now - 14 && h.near) return true; if (!h.near) return false;
  const p = seeing(m, h.name); if (!p) return true; const mine = Math.hypot(p.x - m.f.x, p.y - m.f.y); if (m.here.some((q) => q.name !== h.name && !q.down && Math.hypot(q.x - p.x, q.y - p.y) < mine - 0.2)) return u.act === 'greet' && m.dice(m.trait('sociability') / 300); return true;
}

/** Second-hand news: believed as far as the teller is trusted, and never quite as clear. */
function learn(m: Mind, u: Meant, h: Heard, who: string, radio: boolean) {
  const o = who ? m.mem.of_(who) : null, trust = o ? o.trust - o.suspect * 0.4 : 40, base = Math.max(10, Math.min(92, 42 + trust * 0.5 - (m.trait('paranoia') - 50) * 0.25)), src = radio ? 'heard' as const : 'told' as const, area = u.area || (radio ? '' : m.area), at = area ? m.plan.middle(area) : [0, 0];
  const note = (k: string, f: Partial<Fact> = {}) => { const x = m.mem.note(k, { src, by: who, sure: base, area, x: at[0], y: at[1], ...f }); x.told = Math.max(x.told, 1); return x; };
  const subject = u.who.find((n) => n !== m.body.name) ?? '';
  switch (u.act) {
    case 'beast': if (area) m.mem.note('beast', { who: u.what, what: PROPER[u.what] ?? u.what, area, src: radio ? 'heard' : 'told', by: who || 'somebody', s: 'up' }); break;
    case 'fire': case 'breach': case 'dark': if (area) note(u.act); break;
    case 'noair': if (area) note('noair', { sure: base * 0.8 }); break;
    case 'hurt': { const v = u.who.find((n) => n !== who) ?? who; if (v && v !== m.body.name) note('hurt', { who: v, s: /out|down|dying|unconscious/.test(u.text) ? 'out' : '' }); break; }
    case 'shut': if (subject && u.area) { note('hurt', { who: subject, s: 'out' }); note('shut', { who: subject }); } break;
    case 'dead': if (subject && subject !== who) note('dead', { who: subject }); break;
    case 'attack': { const l = u.who; if (m.mem.has('event', '', 'doom', 0) && m.crew.some((q) => q.j === 'StationAi' && l.includes(q.n))) break; const by = /attacked|is attacking|hit|shot|stabbed/.test(u.text) ? l.find((n) => n !== who) ?? '' : ''; note('attack', { who: by, what: l.find((n) => n !== by) ?? who }); if (by && by !== m.body.name) m.mem.feel(by, { suspect: base * 0.28, trust: -base * 0.12, fear: base * 0.1 }); break; }
    case 'accuse': if (subject && subject !== who && subject !== m.body.name) { const like = m.mem.of_(subject).like; note('accuse', { who: subject, what: u.what, sure: base * (like > 70 ? 0.5 : 0.9) }); m.mem.feel(subject, { suspect: (base * 0.3 * (0.5 + m.trait('paranoia') / 100)) * (like > 70 ? 0.4 : 1), trust: -base * 0.08 }); } break;
    case 'tip': { if (!subject || subject === who || subject === m.body.name) break; const saw = m.mem.has('person', subject, '', 60), wrong = saw?.src === 'saw' && !!area && saw.area !== area && m.now - saw.t < 45; note(u.what, { who: subject, what: u.what === 'near' ? 'a body' : u.text.match(/(?:with|has|have|stole|took|where) (?:an?|the|our) ([\w' -]+?)(?: in| off| from| is|,|\?|$)/)?.[1] ?? 'something', sure: wrong ? 12 : base * 0.85, s: u.what === 'contraband' ? 'Syndicate' : '' }); if (wrong) m.mem.feel(who, { trust: -12, suspect: 8 }); else m.mem.feel(subject, { suspect: base * 0.22 }); break; }
    case 'alibi': { if (!who || !u.area) break; const mine = m.asked && m.asked.who === who && m.now - m.asked.t < 25, saw = m.mem.has('person', who, '', 8), since = m.asked?.area ? m.mem.of('person', 1).find((f) => f.who === who && f.area === m.asked!.area) : undefined; if (!mine) { m.mem.note('alibi', { who, src: 'told', by: who, area: u.area, s: '' }); break; } // checked against what they saw themselves
      const placed = [...m.mem.facts.values()].find((f) => f.who === who && f.src === 'saw' && f.k !== 'person' && f.area && f.area !== u.area && m.now - f.t < 400) ?? since, told = [...m.mem.facts.values()].find((f) => f.who === who && f.src !== 'saw' && /attack|theft|near|contraband/.test(f.k) && f.area && f.area !== u.area && m.now - f.t < 300); const s = placed && m.plan.dept(placed.area) !== m.plan.dept(u.area) ? 'false' : told ? 'shaky' : 'fits'; void saw;
      m.mem.note('alibi', { who, src: 'told', by: who, area: u.area, s }); m.mem.feel(who, { suspect: s === 'false' ? 26 : s === 'shaky' ? (m.trait('paranoia') - 50) / 4 : -10, trust: s === 'false' ? -20 : 4 }); if (s === 'false') m.tell(['alibi.liar'], { where: m.where(placed!.area) }, { to: who, quick: true }); else if (m.dice(0.6)) m.tell(['alibi.ok'], {}, { to: who }); break; }
    case 'cold': { const e = m.mem.has('machine', '', 'engine', 0); if (!e || e.src !== 'saw' || m.now - e.t > 90) note('machine', { what: 'engine', s: 'cold', v: 0 }); break; }
    case 'engineon': { const n = Number(/\d+/.exec(h.text)?.[0] ?? 0), old = m.mem.has('machine', '', 'engine', 0); m.mem.note('machine', { what: 'engine', s: 'running', v: old && old.v > 0 ? old.v : 95, src, by: who, sure: base }); void n; break; }
    case 'crystal': { const n = Number(/\d+(?= (percent )?whole)/.exec(u.text)?.[0] ?? (u.what === 'cracking' ? 90 : 100)); m.mem.note('machine', { what: 'crystal', s: u.what, v: n, src, by: who || h.name, sure: base }); break; }
    case 'claim': if (who) note('claim', { who, what: u.what }); break;
    case 'fixed': for (const f of m.mem.of(u.what, 1)) if (f.area === u.area && f.src !== 'saw') m.mem.drop(f); if (u.what === 'breach') for (const f of m.mem.of('noair', 1)) if (f.area === u.area) m.mem.drop(f); if (u.what === 'dark') for (const f of m.mem.of('dark', 1)) if (f.area === u.area) m.mem.drop(f); break;
    case 'invite': if (who && u.area) { const s = gigIn(u.text) || (/q\w{0,2}z|prize|shouting out/i.test(u.text) ? 'quiz' : ''); if (s) m.had.add(s); note('invite', { who, s }); } break;
    case 'comfort': if (!radio) { const calm = /Chaplain|Psychologist/.test(jobOf(m, who)); m.stress = Math.max(5, m.stress - (calm ? 16 : 5)); m.lonely = Math.max(0, m.lonely - 10); m.anger = Math.max(0, m.anger - 8); if (who) m.mem.feel(who, { like: calm ? 2 : 1 }); } break;
    case 'plea': if (subject && who && deptOf(m.body.job) === 'Security') note('plea', { who: subject, what: /for (.+)$/.exec(u.text)?.[1] ?? '' }); break;
    case 'wreck': if (u.area && !m.mem.of('wreck', 20).some((f) => f.area === u.area)) note('wreck', { what: '' }); break;
    case 'needs': if (who) note('want', { who, what: u.what }); break;
    case 'hungry': if (who) note('want', { who, what: /thirst|drink|bar/.test(u.text) ? 'drink' : 'food' }); break;
    case 'mail': if (u.named || u.who.includes(m.body.name) || h.text.includes(m.body.name)) note('waiting', { who: m.body.name, what: u.what, area: u.area || 'cargoLobby' }); break;
    case 'mess': if (u.area) note('mess', { s: 'small' }); break;
    case 'clear': break;
  }
}

// ---- answering ---------------------------------------------------------------------------------
const factFor = (m: Mind, u: Meant): Fact | undefined => { const s = u.who.find((n) => n !== m.body.name) ?? ''; if (u.act === 'whereperson') return m.mem.has('hurt', s) ?? m.mem.has('dead', s) ?? m.mem.has('person', s, '', 6); const kinds = u.what === 'dead' ? ['attack', 'accuse'] : u.what === 'fire' ? ['accuse'] : ['attack', 'accuse', 'theft']; return m.mem.facts.size ? kinds.flatMap((k) => m.mem.of(k)).filter((f) => f.who && (!s || f.what === s || f.k === 'accuse') && f.who !== m.body.name)[0] : undefined; };
/** Which way somewhere is from here, in words people use. */
export function heading(m: Mind, x: number, y: number) { const dx = x - m.f.x, dy = y - m.f.y, ns = dy < -6 ? 'north' : dy > 6 ? 'south' : '', ew = dx > 6 ? 'east' : dx < -6 ? 'west' : ''; return ns && ew ? (Math.abs(dx) > Math.abs(dy) * 2.5 ? ew : Math.abs(dy) > Math.abs(dx) * 2.5 ? ns : `${ns} ${ew}`) : ns || ew || 'just next door'; }
const GERUND: Record<string, string> = { Get: 'getting', Put: 'putting', Mop: 'mopping', Sit: 'sitting', Stop: 'stopping', Run: 'running', Nod: 'nodding', Slip: 'slipping', Patrol: 'patrolling' };
export const doing = (m: Mind) => { const g = m.goal?.name; if (!g) return ''; const [v, ...r] = g.split(' '); return [GERUND[v] ?? (v.endsWith('e') && !v.endsWith('ee') ? v.slice(0, -1) : v.toLowerCase()).toLowerCase() + 'ing', ...r].join(' ').replace(/their /g, 'my ').replace(/themselves/g, 'myself'); };

function answer(m: Mind, u: Meant, h: Heard, who: string, ch: string) {
  const o = who ? m.mem.of_(who) : null, cold = !!o && (o.like < 32 || o.grudge > 40), warm = !!o && o.like > 66, busy = m.goal?.urgent || m.stress > 70; const say = (acts: string[], slots: Record<string, string> = {}, extra: string[] = [], facts: string[] = []) => m.tell(acts, slots, { ch, to: who, extra, facts });
  if (m.caretaker) { say(['caretaker']); return; }
  if (busy && !u.urgent && !/threat|insult|stop|leave/.test(u.act) && m.dice(0.6)) return;
  // People stop to talk, unless they cannot stand whoever it is. A hello only slows them down.
  if (ch === 'local' && u.named && who && !cold && !isOrder(u.act)) m.listen(who, /^(greet|bye|thanks|laugh|yes|no|chat)$/.test(u.act) ? 2 : 10);
  const like = (d: number, more: Record<string, number> = {}) => who && m.mem.feel(who, { like: d, ...more }), t = m.nature.trait;
  if (replyTide(m, u, who, (a, s) => say(a, s), boss(m, who), (cost) => willing(m, who, cost))) return; if (ch === 'local' && chew(m, u, who, say)) return;
  switch (u.act) {
    case 'about': case 'afraid': case 'dream': case 'pals': case 'foes': case 'remember': personal(m, u.act, who, say); return;
    case 'chat': if (m.dice(0.3 + t.sociability / 300)) { if (m.dice(0.45)) say(['ack']); else if (m.dice(0.6)) opine(m, who); else say([], {}, m.nature.character.say.idle); } return;
    case 'huh': if (o && m.now - m.said(who) < 30 && m.dice(0.7)) say(['never']); return; case 'never': return;
    case 'greet': like(1); if (m.now - m.said(who) < 45) return; if (!u.named && !cold && m.dice(0.4) && ch === 'local') { if (!m.saying) m.emote(m.r.pick(['nods.', 'raises a hand.', 'nods, without stopping.', 'waves.'])); } else say(cold ? ['greetBack.cold'] : ['greetBack']); return;
    case 'bye': say(['bye']); return;
    case 'thanks': like(2); say(['thanks']); return;
    case 'praise': like(4); m.pride = Math.min(100, m.pride + 6); say(['praise']); return;
    case 'sorry': if (o) { const f = o.grudge; m.mem.feel(who, { grudge: m.nature.has('grudge') ? -6 : -28, like: 3 }); say(f > 45 && t.temper > 50 ? ['sorry.cold'] : ['sorry']); } return;
    case 'how': { const d = m.mood(); say([d === 'hurt' ? 'how.hurt' : d === 'hungry' ? 'how.hungry' : d === 'good' ? 'how.good' : d === 'bad' || d === 'angry' || d === 'scared' ? 'how.bad' : 'how.ok']); return; }
    case 'whoareyou': say(['whoami']); return;
    case 'doing': { const d = doing(m); if (t.honesty < 30 && m.goal?.kind === 'rest' && who && boss(m, who)) say(['doing.lie']); else say(d ? ['doing'] : ['doing.none'], { doing: d }); return; }
    case 'laugh': return; case 'joke': like(t.humour > 40 ? 2 : -1); if (m.dice(0.7)) say(t.humour > 40 ? ['laugh'] : ['laugh.cold']); return;
    case 'askjoke': say(t.humour > 25 || warm ? ['joke'] : ['order.no']); return;
    case 'insult': { deed(m, who, 'insult'); like(-9, { grudge: 8 + t.temper / 5 }); m.anger = Math.min(100, m.anger + t.temper / 5); const q = m.nature.lines('insult'); say(t.temper > 55 || m.anger > 60 ? ['insulted.hot', 'insulted'] : ['insulted'], {}, q); return; }
    case 'threat': if (who) { m.mem.note('threat', { who, src: ch === 'local' ? 'told' : 'heard', area: m.area }); m.mem.feel(who, { fear: 34 - t.bravery / 4, trust: -18, like: -12, suspect: 16 }); } m.shock(14); say(t.bravery > 60 ? ['threatened.brave'] : ['threatened']); return;
    case 'accuse': { const me = u.who.length === 0 || /\byou (did|are|were)\b/i.test(u.text), s = u.who.find((n) => n !== m.body.name && n !== who); if (me && !s) { like(-6); say(t.temper > 60 ? ['accused.angry'] : ['accused'], { where: m.where() }); } else if (s) say(m.mem.of_(s).like > 66 ? ['doubted'] : ['believed'], { who: s.split(' ')[0] }); return; }
    case 'whereperson': where(m, u, who, say); return;
    case 'whereplace': { const [x, y] = m.plan.middle(u.area); say(u.area === m.area ? ['place.here'] : ['place'], { where: m.where(u.area), dir: heading(m, x, y), far: Math.hypot(x - m.f.x, y - m.f.y) > 40 ? 'its a walk' : 'not far' }); return; }
    case 'whereitem': case 'wantitem': item(m, u, who, say); return;
    case 'whodid': { const f = factFor(m, u); if (!f) say(['did.no']); else if (f.src !== 'saw' && f.src !== 'felt') say(['did.heard'], { who: f.who, by: f.by.split(' ')[0] || 'somebody' }, [], ['heard']); else if ((m.mem.of_(f.who).like > 72 || m.mem.of_(f.who).fear > 60) && t.honesty < 60) say(['did.hide']); else say(['did'], { who: f.who, when: when(m, f), where: m.where(f.area) }); return; }
    case 'whathappened': { const n = news(m, who); if (n) { n.told++; say(['news'], { news: tale(m, n) }, []); } else say(['news.none']); return; }
    case 'when': { const s = u.who.find((n) => n !== m.body.name) ?? '', f = [...m.mem.of('dead', 5), ...m.mem.of('attack', 10), ...m.mem.of('breach', 10), ...m.mem.of('fire', 10), ...m.mem.of('person', 5)].find((q) => (!s || q.who === s || q.what === s) && (!u.area || q.area === u.area)); say(f ? ['when.fact'] : ['when.no'], f ? { when: when(m, f) } : {}); return; }
    case 'opinion': { const s = u.who.find((n) => n !== m.body.name) ?? ''; if (!s) return void say(['unsure']); if (s === who) return void say(cold ? ['greet.cold'] : ['how.ok']); const p = m.mem.of_(s), v = p.like + p.trust - p.suspect; if (m.nature.has('tattle') && p.suspect > 30) return void say(['op.bad'], { who: s.split(' ')[0] }); say([v > 125 ? 'op.good' : v < 75 ? 'op.bad' : 'op.mid'], { who: s.split(' ')[0] }); return; }
    case 'fire': case 'breach': case 'noair': case 'hurt': case 'dead': case 'attack': case 'dark': case 'cold': case 'helpme': if (ch !== 'local' && !u.named) return; if (u.act === 'helpme' && who) { command(m, { ...u, act: 'come' }, who, say); return; } say([t.bravery > 45 || /Security|Engineer|Medical|Atmos/.test(m.body.job) ? 'order.yes' : 'threatened'], {}); return;
    case 'hungry': { const l = m.mem.all(/^FoodBread.*Slice|^FoodMeatCooked/)[0]; if (m.body.job === 'Chef') say(['serve']); else if (l && m.dice(0.7)) say(['item'], { what: PROTOS[l.p].name, where: m.where(m.placeOf(l.x, l.y)), when: ago(m.now - l.t) }); else if (m.dice(0.4)) say(['how.hungry']); return; }
    case 'trade': say(t.greed > 60 && (o?.trust ?? 50) < 60 ? ['trade.no'] : ['trade.yes']); if (who) m.mem.note('deal', { who, src: 'told', area: m.area }); return;
    case 'halt': case 'whereyou': {
      const law = !!who && /Security|Warden|Detective|Captain/.test(jobOf(m, who)); if (u.act === 'halt') { if (!law) { say(['halt.no']); return; } if (!m.halted || m.now - m.halted.t > 40) { m.halted = { by: who, t: m.now, run: bolt(m) }; if (m.dice(0.7)) say(m.halted.run ? ['halt.no'] : ['halt.ok']); } return; }
      if (m.halted) m.halted.t = m.now; const hide = sly(m) && !!m.alibi, seen = [...m.mem.of('person', 10)].find((f) => f.who === who)?.area; say(hide || t.temper < 70 ? ['alibi'] : ['alibi.thin'], { where: m.where(hide ? m.alibi : m.came || seen || m.area) }); return; }
    case 'innocent': if (o) say(o.suspect > 45 ? ['doubted'] : o.like > 55 ? ['believed'] : ['ack'], { who: who.split(' ')[0] }); return;
    case 'tip': case 'alibi': case 'invite': case 'wreck': case 'needs': case 'plea': return;
    case 'comfort': if (ch === 'local' && m.dice(0.6)) { like(1); say(cold ? ['ack'] : ['thanks']); } return;
    case 'askcard': if (!who) return; if (m.body.job === 'Passenger' && jobOf(m, who) === 'HeadOfPersonnel' && (u.named || h.near)) { const f = m.mem.note('ask', { who, what: 'card', src: 'told', area: m.area }); f.who = who; say(['order.yes']); } else say(['order.no']); return;
    case 'bribe': { if (!who) return; const open = t.greed - t.honesty * 0.8 + (o!.like - 50) * 0.4 > 10; if (open) { m.mem.note('deal', { who, what: 'hush', src: 'told', area: m.area }); say(['bribe.yes']); } else { m.mem.feel(who, { suspect: 16, trust: -14 }); if (/Security|Warden/.test(m.body.job)) m.mem.note('accuse', { who, what: 'bribery', src: 'felt', area: m.area, sure: 80 }); say(['bribe.no']); } return; }
    case 'blackmail': { if (!who) return; const guilt = sly(m) ? 60 : m.nature.has('liar') || t.honesty < 35 ? 34 : 0, cave = guilt + t.paranoia * 0.3 - t.bravery * 0.35 > 26; m.mem.feel(who, { fear: cave ? 30 : 6, like: -14, grudge: 16, debt: cave ? 45 : 0 }); if (cave) m.mem.note('threat', { who, what: 'secret', src: 'told', area: m.area }); say(cave ? ['blackmail.cave'] : ['blackmail.no']); return; }
    case 'charm': { const vain = m.pride < 45 || t.sociability > 55; like(vain && !cold ? 6 : -1, vain ? { trust: 3, suspect: -4 } : { suspect: 3 }); say(vain && !cold ? ['charm.yes'] : ['charm.no']); return; }
    case 'callshuttle': { if (!/^(Captain|HeadOfPersonnel|HeadOfSecurity)$/.test(m.body.job)) { if (u.named) say(['shuttle.cant']); return; } const why = m.mem.of('dead', 20).length * 22 + m.mem.of('breach', 25).length * 10 + (o ? o.trust - 50 : 0) * 0.5 + m.now / 120; if (why > 26) { m.mem.note('asked', { what: 'shuttle', by: who || 'somebody', src: 'told' }); say(['shuttle.yes']); } else say(['shuttle.no']); return; }
    case 'yes': case 'no': case 'clear': case 'claim': case 'fixed': case 'engineon': case 'mess': return;
    case 'question': say(u.area && /what|how/.test(u.text) ? ['news.none'] : ['unsure']); return;
    default: if (isOrder(u.act)) { command(m, u, who, say); return; } if (u.named && u.text.trim().split(/\s+/).length < 3) { say(['named'], {}, m.nature.lines('what')); return; } if (u.named || (h.near && /\?/.test(h.text) && m.now - m.said(who) > 60 && m.dice(0.4))) say(['unsure'], {}, m.nature.lines('what')); else if (m.dice(0.2 + t.sociability / 200)) say(['ack']); return;
  }
}
type Say = (acts: string[], slots?: Record<string, string>, extra?: string[], facts?: string[]) => boolean;
const when = (m: Mind, f: Fact) => ago(m.now - f.t, m.nature.has('sharp'));
function where(m: Mind, u: Meant, asker: string, say: Say) {
  const s = u.who.find((n) => n !== m.body.name); if (!s) { if (u.named || !u.who.length) say(['seen.me']); return; } if (s === asker) { say(['seen.here'], { who: 'you' }); return; }
  if (seeing(m, s)) { say(['seen.here'], { who: s.split(' ')[0] }); return; } const f = factFor(m, u); if (!f) { say(['seen.no'], { who: s.split(' ')[0] }); return; } const liar = m.nature.has('liar') && m.dice(0.4), sure = m.mem.sure(f);
  // Liars send people the wrong way now and then; so do friends covering for friends.
  const cover = m.mem.of_(s).like > 72 && m.trait('honesty') < 45 && m.mem.of_(asker).trust < 45; if (cover) { say(['seen.no'], { who: s.split(' ')[0] }); return; } const a = liar ? m.r.pick(['bar', 'library', 'cargoLobby', 'chapel']) : f.area;
  say(f.src === 'heard' || f.src === 'told' ? ['seen.heard', 'seen'] : sure < 30 ? ['seen.vague', 'seen'] : ['seen'], { who: s.split(' ')[0], where: m.where(a), when: when(m, f), by: f.by.split(' ')[0] || 'someone' }, [], [f.src === 'saw' ? 'saw' : 'heard']);
}
function item(m: Mind, u: Meant, who: string, say: Say) {
  const i = ITEMS.find((q) => q.name === u.item); if (!i) { say(['unsure']); return; } const own = m.f.hands.concat(Object.values(m.f.worn), [...m.own.values()]).find((q) => q && i.p.test(q.p)), serves = (m.body.job === 'Bartender' && /beer|whisk|wine|cola|water|coffee|tea|drink/.test(u.item)) || (m.body.job === 'Chef' && /bread|steak|food/.test(u.item)) || (/Medical|Paramedic/.test(m.body.job) && /medkit|gauze|bruise|ointment/.test(u.item));
  if (u.act === 'wantitem' && who && (serves || own)) { if (willing(m, who, own && !serves ? 12 + m.trait('greed') / 4 : 0)) { take(m, { ...u, act: 'bring' }, who); say(serves ? ['serve'] : ['order.yes']); return; } say(['order.no']); return; }
  if (own) { say(['item.have']); return; } const s = m.mem.all(i.p).filter((q) => PROTOS[q.p]?.item && m.now - q.t < 1200).sort((a, b) => b.t - a.t)[0]; if (s) { say(['item'], { what: `a ${PROTOS[s.p].name}`.replace(/^a (?=some|the)/, ''), where: m.where(m.placeOf(s.x, s.y)), when: ago(m.now - s.t) }); return; }
  const f = m.plan.sources(i.p)[0]; say(f ? ['item.source'] : ['item.no'], f ? { where: m.where(m.placeOf(f.x, f.y)) } : {});
}
/** Rank, liking, fear and temperament decide whether they do as they are told. */
export function willing(m: Mind, who: string, cost: number): boolean {
  if (m.body.kind) return obeys(m, who);
  const o = m.mem.of_(who), b = boss(m, who); return 34 + (b ? m.trait('loyalty') * 0.6 - 6 : 0) + (o.like - 50) * 0.7 + (o.trust - 50) * 0.3 + o.fear * 0.35 + o.debt * 0.3 - o.grudge * 0.4 - cost - (m.nature.has('insub') ? 26 : 0) - (m.goal?.kind === 'duty' ? m.trait('diligence') * 0.08 : 0) + m.trait('sociability') * 0.1 > 34;
}
const COST: Partial<Record<Act, number>> = { come: 2, follow: 10, goto: 10, bring: 8, stop: 0, wait: 2, leave: 6, work: 4 };
function take(m: Mind, u: Meant, who: string) { const old = m.mem.has('order', who, '', 0); if (old) m.mem.drop(old); m.order = m.mem.note('order', { who, what: u.act, s: u.act === 'fix' ? u.what : u.item, area: u.area, src: 'told', by: who }); m.cool.delete(`order:${u.act}`); }
function command(m: Mind, u: Meant, who: string, say: Say) {
  const d = deptOf(m.body.job), b = !!who && boss(m, who), yes = () => say(b ? ['order.boss', 'order.yes'] : ['order.yes'], {}, b ? m.nature.lines('boss') : m.nature.lines('order')), note = (k: string, f: Partial<Fact>) => m.mem.note(k, { src: 'told', by: who, sure: 80, ...f }); if (!who) { say(['unsure']); return; }
  if (u.act === 'silly') { say(['order.silly']); return; }
  if (u.act === 'attackorder') { const s = u.who.find((n) => n !== m.body.name && n !== who); if (s && d === 'Security' && m.mem.has('attack', s)) { yes(); return; } if (s) m.mem.feel(who, { suspect: 14, trust: -10 }); say(['order.silly']); return; }
  if (u.act === 'start' || (u.act === 'fix' && u.what !== 'light')) {
    if (d !== 'Engineering') { say(['order.cant'], { dept: 'engineering' }); return; } if (!willing(m, who, 0)) { say(['order.no']); return; } const area = u.area || m.area, [x, y] = m.plan.middle(area);
    if (u.act === 'start' || u.what === 'engine') { const e = m.mem.has('machine', '', 'engine', 0); if (e?.s === 'running' && e.src === 'saw' && m.now - e.t < 240) { say(['order.done']); return; } note('machine', { what: 'engine', s: 'cold', v: 0 }); m.cool.delete('engine'); } else { note(u.what || 'breach', { area, x, y }); m.cool.delete(`${u.what}:${area}`); }
    take(m, { ...u, area }, who); yes(); return;
  }
  if (u.act === 'fix' && u.what === 'light') { if (m.body.job !== 'Janitor') { say(['order.cant'], { dept: 'the janitor' }); return; } if (willing(m, who, 0)) { m.order = null; m.cool.delete('lamps'); yes(); } else say(['order.no']); return; }
  if (u.act === 'heal') { if (d !== 'Medical') { say(['order.cant'], { dept: 'medical' }); return; } const s = u.who.find((n) => n !== m.body.name && n !== who) ?? who, [x, y] = u.area ? m.plan.middle(u.area) : [m.f.x, m.f.y]; note('hurt', { who: s, area: u.area || m.area, x, y }); m.cool.delete(`treat:${s}`); yes(); return; }
  if (u.act === 'clean') { if (m.body.job !== 'Janitor') { say(['order.cant'], { dept: 'the janitor' }); return; } const area = u.area || m.area; note('mess', { area, s: 'small' }); m.cool.delete('mop'); yes(); return; }
  if (u.act === 'goto' && u.area && m.mem.of('fire', 30).concat(m.mem.of('noair', 30)).some((f) => f.area === u.area)) { say(['order.scared']); return; }
  if (u.act === 'stop' && m.order) { m.order = null; }
  if (!willing(m, who, COST[u.act] ?? 5)) { say(u.act === 'bring' ? ['order.no', 'order.later'] : ['order.no'], {}, m.nature.lines('order')); return; }
  if (u.act === 'work') { m.cool.delete('post'); m.bored = 0; yes(); return; } if (u.act === 'bring' && !u.item) { say(['unsure']); return; } take(m, u, who); m.mem.of_(who).asked = m.now; yes();
}

// ---- bringing things up --------------------------------------------------------------------------
/** What they would tell somebody, in a few words. */
export function tale(m: Mind, f: Fact): string {
  const w = m.where(f.area), who = f.who.split(' ')[0], old = m.now - f.t > 100; const s = f.k === 'dead' ? `${who} is dead. ${w}` : f.k === 'attack' ? `${who || 'somebody'} attacked ${f.what === m.body.name ? 'me' : f.what.split(' ')[0] || 'someone'} in ${w}` : f.k === 'fire' ? `there was a fire in ${w}` : f.k === 'breach' ? `${old ? 'there was a ' : ''}hull breach in ${w}` : f.k === 'dark' ? `the power ${old ? 'was' : 'is'} out in ${w}` : f.k === 'hurt' ? `${who} got hurt in ${w}` : f.k === 'accuse' ? `${who} is hiding something` : f.k === 'machine' ? (f.s === 'running' ? 'the engine is running' : 'the engine is cold') : ''; return f.src === 'heard' || f.src === 'told' ? `heard ${s}` : s;
}
export const news = (m: Mind, to: string) => ['dead', 'attack', 'breach', 'fire', 'hurt', 'accuse', 'dark'].flatMap((k) => m.mem.of(k)).filter((f) => f.by !== to && f.who !== to && f.what !== to && tale(m, f)).sort((a, b) => a.told - b.told || b.t - a.t)[0];

/** Called every second or so: urgent reports first, then handovers, then small talk. */
export function pipeUp(m: Mind) {
  if (/^(raider|pirate)$/.test(m.orders?.side?.k ?? '')) return; // they did not come to talk
  if (m.f.state || m.f.down || m.speaking) return; if (m.f.offer) return offered(m); if (m.caretaker) return; if (!hushed(m) && alarm(m)) return; if (m.body.kind) return machineTalk(m); if (lead(m)) return;
  if (m.stress > 65 || m.goal?.urgent) return; if (tideTalk(m)) return; settleBets(m); if (dread(m) || texting(m)) return; meet(m); idle(m);
}
const PROPER: Record<string, string> = { ratKing: 'rat king', dragon: 'space dragon', carp: 'space carp' };
const KINDS: [string, string[], string[]][] = [['undead', ['zombie'], ['Common']], ['beast', ['beast'], ['Security', 'Common']], ['fire', ['fire'], ['Engineering', 'Common']], ['breach', ['breach'], ['Engineering', 'Common']], ['dead', ['dead'], ['Common']], ['attack', ['attack'], ['Security', 'Common']], ['hurt', ['hurt'], ['Medical', 'Common']], ['dark', ['dark'], ['Engineering', 'Common']]];
function alarm(m: Mind): boolean {
  if (m.now - m.spoke < 5) return false;
  for (const [k, acts, ch] of KINDS) for (const f of m.mem.facts.values()) {
    if (f.k !== k || f.told || (f.src !== 'saw' && f.src !== 'felt') || m.now - f.t > 60 || m.now - f.first < 1.5 || f.area === 'rock') continue; f.told = 1; if (k === 'hurt' && f.s !== 'out') continue; if (k === 'fire' && f.what) continue; if ((k === 'hurt' || k === 'dead' || k === 'undead' || k === 'attack') && !known(f.who)) continue;
    if ((k === 'undead' || k === 'beast') && f.s === 'dead') continue; if (k === 'beast') return m.tell(f.who === 'operative' ? ['raid'] : f.who === 'cyborg' ? ['hive'] : f.who === 'pirate' ? ['pirates'] : /^(cultist|heretic)$/.test(f.who) ? ['cult'] : acts, { what: f.what, where: m.where(f.area) }, { ch: m.radio(...ch.filter((c) => c === 'Common' || m.f.channels.includes(c))), quick: true }); if (k === 'attack' && mate(m, f.who)) continue; if (k === 'attack' && f.who === m.body.name) continue; // nobody turns themselves in
    if (k === 'dark' && (m.plan.maint(f.area) || m.dice(0.4))) continue; const friend = f.k === 'attack' && m.mem.of_(f.who).like > 74 && m.trait('honesty') < 50; if (friend) continue;
    const me = f.what === m.body.name; return m.tell(k === 'attack' && me ? ['attack.me'] : acts, { who: f.who, whom: f.what, where: m.where(f.area) }, { ch: m.radio(...ch.filter((c) => c === 'Common' || m.f.channels.includes(c))), quick: true });
  }
  return false;
}
/** Heads hand out the work nobody has claimed. */
function lead(m: Mind): boolean {
  const d = HEAD[m.body.job]; if (!d || m.now < 25 || m.now - m.led < 45) return false; const staff = (dept: string) => m.crew.filter((c) => c.n !== m.body.name && !HEAD[c.j] && deptOf(c.j) === dept && !m.mem.has('dead', c.n, '', 5)); const claimed = (w: string, a = '') => m.mem.of('claim', 25).some((c) => c.what === w && (!a || !c.area || c.area === a));
  const give = (dept: string, act: string, slots: Record<string, string>, ch: string) => { const l = staff(dept); if (!l.length) return false; const p = m.r.pick(l); m.led = m.now; return m.tell([act], slots, { ch: m.radio(ch, 'Common'), to: p.n }); };
  if (d === 'Engineering' || d === '*') { const e = m.mem.has('machine', '', 'engine', 0); if (e && e.s === 'cold' && m.now - e.first > (d === '*' ? 150 : 30) && !claimed('engine') && !m.mem.has('asked', '', 'engine')) { m.mem.note('asked', { what: 'engine', src: 'felt' }); return give('Engineering', 'lead.engine', {}, 'Engineering'); } for (const k of ['breach', 'dark'] as const) for (const f of m.mem.of(k)) if (m.now - f.first > (d === '*' ? 70 : 20) && !claimed(k, f.area) && !m.mem.has('asked', '', k + f.area)) { m.mem.note('asked', { what: k + f.area, src: 'felt' }); return give('Engineering', `lead.${k}`, { where: m.where(f.area) }, 'Engineering'); } }
  if (d === 'Medical' || d === '*') for (const f of m.mem.of('hurt')) if (f.area && f.s === 'out' && m.now - f.first > 25 && !claimed('hurt') && !m.mem.has('asked', '', 'hurt' + f.who)) { m.mem.note('asked', { what: 'hurt' + f.who, src: 'felt' }); return give('Medical', 'lead.hurt', { who: f.who, where: m.where(f.area) }, 'Medical'); }
  if (m.quiet(200) && m.now - m.led > 260 && m.dice(0.05)) return give(d === '*' ? m.r.pick(['Engineering', 'Security', 'Medical']) : d, 'lead.status', {}, d === 'Cargo' ? 'Supply' : d === '*' ? 'Command' : d); return false;
}
/** Somebody is holding something out to them. */
function offered(m: Mind) {
  const f = m.f.offer!; if (m.offerAt < 0) { m.offerAt = m.now + m.r.range(0.8, 2.2); return; } if (m.now < m.offerAt) return; m.offerAt = -1; const o = m.mem.of_(f.from), full = m.f.hands.every(Boolean), wary = m.trait('paranoia') * 0.7 + o.suspect + o.grudge - o.trust > 45 && !(/PDA$|IDCard/.test(f.item.p) && (!m.f.worn.id || m.goal?.id === `hire:${f.from}`));
  if (full || wary || (m.nature.has('dry') && /Beer|Whisk|Wine|Vodka/.test(f.item.p)) || !m.body.answerOffer(true)) { if (!full && !wary) return; m.body.answerOffer(false); m.tell(['refuse'], {}, { to: f.from }); return; }
  if (recovered(m, f.from, f.item.p)) return; deed(m, f.from, 'gift', f.item.name); m.mem.note('gift', { who: f.from, what: f.item.name, src: 'felt' }); const bribe = m.trait('greed') / 10; m.mem.feel(f.from, { like: 6 + bribe, debt: 12, trust: 3, suspect: -4 - bribe }); m.tell(['take'], {}, { to: f.from }); if (m.mem.has('deal', f.from, 'hush') || (m.asked?.who === f.from && m.now - m.asked.t < 40 && m.trait('greed') - m.trait('honesty') > 5)) m.bought.add(f.from);
}
/** A word to somebody they have not spoken to for a while. */
function meet(m: Mind) {
  if (!m.quiet(8) || !m.here.length || m.goal?.id === 'flee') return; for (const p of m.here) {
    if (p.down || !known(p.name) || Math.hypot(p.x - m.f.x, p.y - m.f.y) > 3.2) continue; const o = m.mem.of_(p.name); if (m.now - o.talked < 700 || !m.dice(0.02 + m.trait('sociability') / 800)) continue; if (m.said(p.name) > 0) { if (m.dice(0.5)) openTalk(m, p.name); return; } o.talked = m.now;
    if (m.dice(0.75) && rememberMe(m, p.name)) return;
    if (o.grudge > 40 || o.like < 30) { if (m.dice(0.4)) m.tell(['greet.cold'], {}, { to: p.name }); } else m.tell(boss(m, p.name) ? ['greet.boss'] : o.like > 68 ? ['greet.warm'] : ['greet'], {}, { to: p.name }); return;
  }
}
/** Opens a conversation with a friend. */
export function openTalk(m: Mind, who: string) { const f = news(m, who), o = m.mem.of_(who); o.talked = m.now; if (f && m.dice(0.65)) { f.told++; m.tell(['news'], { news: tale(m, f) }, { to: who }); } else if (got(m, who)) return; else if (m.dice(0.62) && opine(m, who)) return; else if (m.dice(0.3)) m.tell(['want', 'greet.warm'], { want: m.nature.want.replace(/\btheir\b/g, 'my') }, { to: who }); else if (m.dice(0.5) || m.said(who) > 0) m.tell([], {}, { extra: SMALL.idle.concat(SMALL.dept[deptOf(m.body.job)] ?? []), to: who }); else m.tell(['greet.warm', 'greet'], {}, { to: who }); }
/** Good news of their own, told once. */
function got(m: Mind, who: string): boolean { const f = m.mem.of('mine', 10).find((q) => !q.told); if (!f) return false; f.told++; return m.tell(['mine'], { got: f.what }, { to: who }); }
function idle(m: Mind) {
  const t = m.nature.trait, near = m.here.filter((p) => !p.down && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 5); if (!near.length || !m.quiet(50) || !m.dice(0.006 + t.sociability / 3000)) return; const p = m.r.pick(near), busy = m.goal?.kind === 'duty' && m.goal.id !== 'post' && t.sociability < 75; if (busy) return;
  const r = m.r.next(), q = m.nature.lines('idle').concat(m.nature.character.say.idle ?? []), gossip = news(m, p.name); if (gossip && (m.nature.has('gossip') || r < 0.22)) { gossip.told++; m.tell(['news'], { news: tale(m, gossip) }, { to: p.name }); return; }
  if (r < 0.45 && q.length) { m.tell([], {}, { extra: q }); return; } if (t.humour > 55 && r < 0.6) { m.tell(['joke'], {}); return; } const tie = [...m.mem.people.values()].find((o) => o.tie && o.name !== p.name); if (r < 0.66 && tie && /friend|card|cousin|owes/.test(tie.tie)) { m.tell([tie.tie.includes('owe') ? 'tie.debt' : 'tie.friend'], { who: tie.name.split(' ')[0] }); return; }
  if (r < 0.86 && ((m.dice(0.4) && got(m, p.name)) || opine(m, p.name))) return;
  if (r < 0.92) { m.tell([m.nature.attitude === 'hates the job' ? 'work.hate' : m.nature.attitude === 'loves the job' ? 'work.love' : 'want'], { want: m.nature.want.replace(/\btheir\b/g, 'my') }); return; } m.tell([], {}, { extra: m.dice(0.6) ? SMALL.dept[deptOf(m.body.job)] ?? SMALL.idle : SMALL.idle });
}
