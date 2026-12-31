// The shape of the shift on screen: the shuttle clock, announcements, a hidden job and its shop, handcuffs, records, and how it ended.
import { chart } from './chart.ts';
import { boardEnd } from './board.ts';
import type { BoardView } from '../sim/board.ts';
import visitors from '../content/ours/visitors.json' with { type: 'json' };
import { personLayers } from './view.ts';
import type { Person } from './state.ts';
import { DEPARTMENTS, JOB } from '../sim/content.ts';
import office from '../content/ours/office.json' with { type: 'json' };
import uplink from '../content/generated/uplink.json' with { type: 'json' };
import { icon } from './atlas.ts';
import { $, buzz, h, settings } from './dom.ts';
import { store } from './net.ts';

const LEVELS = office.levels;
type Level = keyof typeof LEVELS;
type Send = (m: object) => void;
type Kid = Node | string | null | false;
export interface Role { /** Neither crew nor the Undersigned's: which kind. */ k?: string; /** Whoever shares these orders. */ with?: string[]; tc: number; words: string[]; goals: [string, number][]; shop: [string, number][]; /** Whose side they are on, and who else is, as far as they have been told. */ side?: { k: string; text: string; mates: string[]; n?: number; ready?: number; /** How the cult is getting on. */ rite?: { given: number; need: number; n: number; few: number; names: string[] } } }
/** What each side calls itself, on the card that breaks the news and on the page in the PDA. */
export const SIDES: Record<string, { call: string; you: string; tag: string }> = {
  infected: { call: 'Something is wrong with you', you: 'You are infected.', tag: 'Carried it aboard' }, zombie: { call: 'You got up again', you: 'You are one of the dead.', tag: 'Dead' },
  headrev: { call: 'The revolution starts with you', you: 'You lead the revolution.', tag: 'Led the revolution' }, rev: { call: 'You see it now', you: 'You are with the revolution.', tag: 'Won over' },
};
SIDES.raider = { call: 'You work for the Undersigned', you: 'You are an operative.', tag: 'Came for the disk' };
SIDES.xeno = { call: 'You are something else now', you: 'You are a xenoborg.', tag: 'Served the core' }; SIDES.stray = { call: 'You were made for war', you: 'You are an assault cyborg.', tag: 'Came out of a wreck' };
SIDES.pirate = { call: 'You go where the money is', you: 'You are a pirate.', tag: 'Came for the money' }; SIDES.cult = { call: 'It chose you', you: 'You are in the cult.', tag: 'Heard it calling' }; SIDES.beast = { call: 'Something else entirely', you: 'You are not crew any more.', tag: '' };
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s)) % 60).padStart(2, '0')}`;
interface Ware { id: string; item: string; name: string; desc: string; cost: number; cat: string }
const WARES = new Map((uplink.items as Ware[]).map((i) => [i.id, i])); for (const i of visitors.wares as unknown as (Ware & { items?: string[]; for: string })[]) WARES.set(i.id, { ...i, item: i.items?.[0] ?? '' });
export const KIND = visitors.kinds as Record<string, { call: string; you: string; tag: string; title: string; ghost?: string; coin: string[]; text: string }>;
/** How one of them looks on the card that offers the part. */
export const stranger = (k: string) => { const j = (visitors.jobs as unknown as Record<string, { equipment: Record<string, string>; sets?: string[][] }>)[({ wizard: 'Wizard', ninja: 'Ninja', ling: 'Stranger', skeleton: 'Skeleton', clone: 'Stranger', pirate: 'PirateCaptain' } as Record<string, string>)[k]], [outer, head] = j?.sets?.[0] ?? []; return personLayers({ n: '', l: { body: 'm', skin: '#dda77c', hair: k === 'skeleton' || k === 'ninja' ? '' : 'messy', hairColor: '#40291b', beard: k === 'wizard' ? 'fullbeard' : '', eyes: '#3a2a1c' }, w: { ...j?.equipment, ...(outer && { outer, head }) }, h: [], ...(k === 'skeleton' && { bn: 1 }) } as Person); };

/** What this device has been told about the round. Nothing here is known to anybody else. */
export class Shift {
  ship: { state: string; due: number; at: string; out: number; watch?: string; sup?: number; raid?: number; pods?: number; free?: [string, string, string, number][]; alert?: string } = { state: 'idle', due: 0, at: '', out: 0 };
  board: BoardView | null = null; now = 0; role: Role | null = null; ended: any = null; private cat = ''; private who = ''; private why = ''; private asked = false; private said = '';
  clear() { this.ship = { state: 'idle', due: 0, at: '', out: 0 }; this.role = null; this.board = null; this.ended = null; this.asked = false; document.querySelector('#end')?.remove(); }

  // ---- shuttle clock and announcements ----------------------------------------------------
  /** Kept up to date a few times a second. `now` is the shift's own clock. */
  clock(now: number) {
    this.now = now;
    const el = document.querySelector<HTMLElement>('#ship'); if (!el) return; const lv = LEVELS[(this.ship.alert ?? 'green') as Level], al = document.querySelector<HTMLElement>('#alert'); if (al && al.dataset.v !== lv.name) { al.dataset.v = lv.name; al.textContent = lv.name === 'Green' ? '' : `Alert ${lv.name.toLowerCase()}`; al.style.color = lv.color; } const { state, due } = this.ship, left = Math.max(0, due - now);
    const text = state === 'called' ? `Shuttle in ${mmss(left)}` : state === 'docked' ? `Shuttle leaves in ${mmss(left)}` : state === 'flight' ? `Home in ${mmss(left)}` : '';
    if (el.textContent !== text) el.textContent = text; el.classList.toggle('hot', state === 'docked');
  }
  /** What the newsroom has printed, newest first. */
  news: { title: string; text: string; by: string; at: number }[] = [];
  drawNews(): Kid[] { return this.news.length ? this.news.map((s, i) => h('details', { class: 'story', open: i === 0 }, h('summary', {}, s.title), h('p', { class: 'hint' }, `${s.by}, ${mmss(s.at)} into the shift`), s.text.split(/\n+/).map((t) => h('p', {}, t)))) : [h('p', { class: 'hint' }, 'No news yet. Stories come from the Newsroom.')]; }
  announce(m: { n: string; x: string; tone?: string }) {
    document.querySelector('#news')?.remove(); buzz(m.tone === 'bad' ? [40, 60, 40, 60, 40] : 25);
    const el = h('div', { id: 'news', class: m.tone ?? 'info', role: 'alert', onclick: () => el.remove() }, h('b', {}, m.n), h('p', {}, m.x)); $('#hud').append(el);
    setTimeout(() => el.remove(), 4000 + m.x.length * 35);
  }

  // ---- the job nobody else knows about --------------------------------------------------
  drawRole(job: string, send: Send, again: () => void): Kid[] {
    const J = JOB[job], r = this.role;
    const out: Kid[] = [];
    const s = r?.side; if (s) {
      out.push(h('p', { class: 'secret' }, h('b', {}, SIDES[s.k]?.you ?? ''), ' Nobody else can see this page.'), s.text ? h('p', {}, s.text) : null, s.k === 'headrev' ? h('p', { class: 'hint' }, s.n ? `Won over by you: ${s.n}.` : 'Nobody has been won over yet.') : null,
        s.rite ? h('div', { class: 'tally' }, h('p', {}, h('b', {}, `${s.rite.given} of ${s.rite.need}`), ' of the dead given'), h('p', {}, h('b', {}, `${s.rite.n} of ${s.rite.few}`), ' people it takes')) : null, s.mates.length ? h('h3', {}, 'With you') : null, s.mates.length ? h('ul', { class: 'mates' }, s.mates.map((n) => h('li', {}, n))) : null, s.ready ? h('button', { class: 'wide main', onclick: () => { buzz(30); send({ t: 'turn' }); } }, 'Let it happen') : null);
      if (!r!.goals.length && !r!.shop.length) return out;
    }
    const v = KIND[r?.k ?? '']; if (v) out.push(...(s ? [] : [h('p', { class: 'secret' }, h('b', {}, v.you), ' Nobody else can see this page.')]), h('p', {}, v.text), ...(r?.with?.length ? [h('h3', {}, 'Sworn to you'), h('ul', { class: 'mates' }, r.with.map((n) => h('li', {}, n)))] : []));
    if (!r?.goals.length && !r?.shop.length) return v ? out : [h('h3', {}, J?.name ?? job), h('p', {}, J?.desc ?? ''), h('p', { class: 'hint' }, 'Do your job, look after the crew, and be on the shuttle when it leaves.')];
    if (r.goals.length) out.push(v ? h('h3', {}, 'What you are after') : h('p', { class: 'secret' }, h('b', {}, 'You work for the Undersigned.'), ' Nobody else can see this page.'),
      h('ul', { class: 'goals' }, r.goals.map(([t, done]) => h('li', { class: done ? 'done' : '' }, t))),
      r.words.length ? h('p', { class: 'hint' }, `Others like you know these words: ${r.words.join(', ')}. Work one into a chat and listen for an answer.`) : null);
    if (!r.shop.length) return out; const coin = (n: number) => (v ? v.coin[n === 1 ? 0 : 1] : `telecrystal${n === 1 ? '' : 's'}`), short = v ? '' : ' TC';
    const cats = [...new Set(r.shop.map(([id]) => WARES.get(id)?.cat ?? ''))].filter(Boolean); if (!cats.includes(this.cat)) this.cat = cats[0];
    out.push(h('div', { class: 'ctl' }, h('h3', {}, v ? 'What you could have' : 'Shop'), h('b', { class: 'tc' }, `${r.tc} ${coin(r.tc)}${v ? ' left' : ''}`)),
      h('div', { class: 'chips' }, cats.map((c) => h('button', { class: c === this.cat ? 'on' : '', onclick: () => { this.cat = c; again(); } }, c))),
      h('div', { class: 'wares' }, r.shop.filter(([id]) => WARES.get(id)?.cat === this.cat).map(([id, left]) => {
        const w = WARES.get(id)!, can = left !== 0 && w.cost <= r.tc;
        return h('div', {}, w.item ? icon(w.item) : h('span', { class: 'what' }, w.name[0]), h('div', {}, h('b', {}, w.name), h('p', {}, w.desc)), h('button', { class: `pill${can ? ' hot' : ''}`, disabled: !can, 'aria-label': `Buy ${w.name} for ${w.cost}`, onclick: () => { buzz(12); send({ t: 'buy', id }); } }, left === 0 ? (v ? 'Have it' : 'Sold out') : `${w.cost}${short}`));
      })));
    return out;
  }

  // ---- sheets that belong to the law ------------------------------------------------------
  /** Fills a sheet for one of the round's own machines, or says it is not one of them. */
  panel(u: any, frame: (title: string, ...b: Kid[]) => void, send: Send, again: () => void, now: number): boolean {
    const set = (what: string, o: object = {}) => () => { buzz(10); send({ t: 'set', id: u.id, do: what, ...o }); }, no = h('p', { class: 'hint' }, 'Your ID does not open this. You can look, but not touch.');
    if (u.kind === 'strip') {
      const names: Record<string, string> = { hand0: 'Left hand', hand1: 'Right hand', jumpsuit: 'Uniform', outer: 'Suit', pocket1: 'Pocket', pocket2: 'Pocket', id: 'ID', suit: 'Suit slot' };
      const l = u.l.filter((i: any) => i.n); frame(u.n, h('p', { class: 'hint' }, u.cuffed ? 'In handcuffs. Taking things takes a few seconds, and they will notice.' : 'Taking things takes a few seconds, and they will notice.'),
        l.length ? h('div', { class: 'wares' }, l.map((i: any) => h('div', {}, i.p ? icon(i.p) : h('span', { class: 'what' }, '?'), h('div', {}, h('b', {}, i.n), h('p', {}, names[i.slot] ?? i.slot[0].toUpperCase() + i.slot.slice(1))), h('button', { class: 'pill', onclick: () => { buzz(10); send({ t: 'strip', id: u.id, slot: i.slot }); } }, 'Take')))) : h('p', {}, 'They have nothing on them.'), u.sen == null ? null : h('div', { class: 'row sensors' }, h('span', {}, 'Suit sensors'), ...(u.sen < 0 ? [h('b', {}, 'Locked on')] : ['Off', 'Alive or dead', 'How hurt', 'Everything'].map((n, i) => h('button', { class: `pill${u.sen === i ? ' hot' : ''}`, disabled: u.sen === i, onclick: set(`sensor${i}`) }, n))))); return true;
    }
    if (u.kind === 'comms') {
      const left = Math.max(0, Math.round(this.ship.due - now)), st = { idle: 'The shuttle is at Head Office.', called: `The shuttle arrives in ${mmss(left)}.`, docked: `The shuttle is here. It leaves in ${mmss(left)}.`, flight: 'The shuttle has left.', done: 'The shift is over.' }[u.state as string] ?? '';
      const why = h('input', { maxLength: 120, placeholder: 'Reason (optional)', 'aria-label': 'Reason', value: this.why, oninput: () => { this.why = why.value; } }), say = h('input', { maxLength: 200, placeholder: 'Announcement to the whole station', 'aria-label': 'Announcement', value: this.said, oninput: () => { this.said = say.value; } });
      frame(u.n, h('p', { class: 'big' }, st), u.ransom ? h('div', { class: 'stack' }, h('p', {}, h('b', {}, `Pirates want ${u.ransom.ask} credits.`), ` They will wait ${mmss(u.ransom.left)}. The station has ${Math.floor(u.ransom.have)}, all accounts together.`), u.ok ? h('button', { class: 'wide warn', disabled: u.ransom.have < u.ransom.ask, onclick: set('ransom') }, 'Pay them') : null) : null, ...(!u.ok ? [no] : [
        u.state === 'idle' && (u.why ? h('p', { class: 'hint' }, u.why) : h('div', { class: 'stack' }, why, h('button', { class: 'wide warn', onclick: () => { set('call', { s: this.why })(); this.why = ''; } }, 'Call the evacuation shuttle'))),
        u.signs && h('div', { class: 'stack' }, h('p', { class: 'hint' }, u.signs[3] ? `Three heads can agree to leave early. ${u.signs[0]} of ${u.signs[1]} so far. It goes ten seconds after the last.` : 'It is about to go.'), u.signs[3] ? h('button', { class: `wide${u.signs[2] ? '' : ' warn'}`, onclick: set(u.signs[2] ? 'unsign' : 'sign') }, u.signs[2] ? 'Take your name back' : 'Agree to leave early') : null),
        u.recall && h('button', { class: 'wide', onclick: set('recall') }, 'Send it back'),
        u.speak && h('div', {}, h('p', { class: 'hint' }, `Alert level: ${LEVELS[u.alert as Level]?.name ?? ''}`), h('div', { class: 'row' }, (Object.keys(LEVELS) as Level[]).filter((l) => l !== u.alert && l !== 'delta').map((l) => h('button', { class: 'pill level', style: { '--c': LEVELS[l].color }, onclick: set('alert', { s: l }) }, LEVELS[l].name)))),
        u.speak && h('div', { class: 'stack' }, h('p', { class: 'hint' }, u.mo ? 'Every department has its maintenance doors open to everybody.' : 'In an emergency you can open every department’s maintenance doors to the whole crew. The bridge and security stay shut.'), h('button', { class: `wide${u.mo ? '' : ' warn'}`, onclick: set('maint') }, u.mo ? 'Lock maintenance again' : 'Open maintenance to everybody')),
        u.speak && h('div', { class: 'stack' }, say, h('button', { class: 'wide', onclick: () => { set('speak', { s: this.said })(); this.said = ''; say.value = ''; } }, 'Announce it'))])); return true;
    }
    if (u.kind === 'idcard') {
      if (!u.ok) { frame(u.n, no); return true; }
      if (!u.card) { frame(u.n, h('p', { class: 'big' }, 'No card'), h('p', { class: 'hint' }, 'Take the card you want to change in your hand, then use this computer again. Your own card stays on you, and says what you may give away.')); return true; }
      const has = new Set<string>(u.card.a), depts = [...new Set<string>(u.jobs.map((j: string[]) => j[2]))], pick = h('select', { 'aria-label': 'Job', onchange: () => { if (pick.value) set('job', { s: pick.value })(); } }, h('option', { value: '' }, 'Choose a job'), depts.map((d) => h('optgroup', { label: DEPARTMENTS[d]?.name ?? d }, u.jobs.filter((j: string[]) => j[2] === d).map((j: string[]) => h('option', { value: j[0], selected: j[0] === u.card.j }, j[1])))));
      frame(u.n, h('p', { class: 'big' }, `${u.card.n || 'Nobody'}. ${JOB[u.card.j]?.name ?? 'No job'}`), h('div', { class: 'stack' }, pick), h('p', { class: 'hint' }, 'A job sets the usual access. Tap below to add or take away single doors.'),
        h('div', { class: 'keys' }, u.access.map(([id, name, can]: [string, string, number]) => h('button', { class: `pill${has.has(id) ? ' on' : ''}`, disabled: !can, 'aria-pressed': String(has.has(id)), onclick: set('access', { s: id }) }, name)))); return true;
    }
    if (u.kind === 'news') {
      const head = h('input', { maxLength: 25, placeholder: 'Headline', 'aria-label': 'Headline', value: this.why, oninput: () => { this.why = head.value; } }), body = h('textarea', { maxLength: 2048, rows: 5, placeholder: 'What happened?', 'aria-label': 'Story', oninput: () => { this.said = body.value; } }); body.value = this.said;
      frame(u.n, ...(!u.ok ? [no] : [h('div', { class: 'stack' }, head, body, h('button', { class: 'wide', onclick: () => { if (!head.value.trim() || !body.value.trim()) return; set('publish', { s: `${head.value}\n${body.value}` })(); this.why = this.said = ''; head.value = body.value = ''; } }, 'Print it')), h('p', { class: 'hint' }, 'Everybody gets it on their PDA, and most of them believe it.')]), ...this.drawNews()); return true;
    }
    if (u.kind === 'records') {
      const LABEL: Record<string, string> = { none: 'Clear', suspected: 'Suspected', wanted: 'Wanted', detained: 'Detained', paroled: 'Paroled', discharged: 'Discharged' }, c = u.l.find((i: any) => i.n === this.who);
      if (c) {
        const why = h('input', { maxLength: 100, placeholder: 'What for?', 'aria-label': 'Reason', value: this.why, oninput: () => { this.why = why.value; } });
        frame(c.n, h('button', { class: 'link', onclick: () => { this.who = ''; again(); } }, 'All records'), h('p', { class: 'big' }, `${c.j}. ${LABEL[c.s]}${c.why ? `: ${c.why}` : ''}`), c.by ? h('p', { class: 'hint' }, `Set by ${c.by}.`) : null, ...(!u.ok ? [no] : [
          h('div', { class: 'prints' }, h('span', {}, 'Fingerprints'), h('code', {}, c.print), h('span', {}, 'DNA'), h('code', {}, c.dna)), why,
          h('div', { class: 'row' }, Object.keys(LABEL).filter((s) => s !== c.s).map((s) => h('button', { class: `pill${s === 'wanted' ? ' warn' : ''}`, onclick: () => { set(s, { s: `${c.n}\n${this.why}` })(); this.why = ''; } }, LABEL[s])))])); return true;
      }
      frame(u.n, h('ul', { class: 'crew recs' }, u.l.map((i: any) => h('li', {}, h('button', { onclick: () => { this.who = i.n; this.why = ''; again(); } }, h('b', {}, i.n), h('span', {}, i.j), i.s !== 'none' && h('em', { class: i.s }, LABEL[i.s])))))); return true;
    }
    if (u.kind === 'crew') {
      const S: Record<string, string> = { alive: 'Alive', ok: 'Fine', hurt: 'Hurt', bad: 'Badly hurt', out: 'Dying', dead: 'Dead' };
      frame(u.n, h('p', { class: 'hint' }, 'Uniforms only tell what they are set to. Open your bag and tap your uniform to change yours, or search somebody to change theirs.'), chart(u.l.filter((i: any) => i.x != null).map((i: any) => [i.x, i.y, i.s, i.n])), h('ul', { class: 'crew mon' }, u.l.map((i: any) => h('li', {}, h('b', {}, i.n), h('span', {}, i.j), h('em', { class: i.s }, S[i.s]), h('small', {}, i.w || 'Place not sent'))))); return true;
    }
    if (u.kind === 'cell') {
      const who = h('input', { maxLength: 40, placeholder: 'Who is in there?', 'aria-label': 'Prisoner', value: this.said, oninput: () => { this.said = who.value; } });
      frame(u.n, h('p', { class: 'big' }, u.left ? `${u.who || 'Somebody'} is out in ${mmss(u.left)}.` : 'The cell is free.'), ...(!u.ok ? [no] : u.left ? [h('button', { class: 'wide', onclick: set('stop') }, 'Let them out now')] : [who, h('div', { class: 'row' }, [2, 5, 10, 15].map((n) => h('button', { class: 'pill', onclick: () => { set('start', { v: n, s: this.said })(); this.said = ''; } }, `${n} min`)))])); return true;
    }
    if (u.kind === 'forensic') {
      const list = (t: string, l: string[]) => (l.length ? [h('h3', {}, t), h('ul', { class: 'codes' }, l.map((c) => h('li', {}, h('code', {}, c))))] : []);
      const empty = !u.prints.length && !u.fibres.length && !u.dna.length && !u.residue && !u.log.length;
      frame(u.of || u.n, ...(!u.of ? [h('p', {}, 'Nothing scanned yet. Use it on a thing, a door or a person.')] : empty ? [h('p', {}, 'Clean. No prints, no fibres, no blood.')] : [u.names?.length ? h('p', { class: 'big' }, `On record as ${u.names.join(', ')}.`) : null, ...list('Fingerprints', u.prints), ...list('Glove fibres', u.fibres), ...list('Blood', u.dna), u.residue && h('p', {}, `Somebody cleaned this. It smells of ${u.residue}.`), ...(u.log.length ? [h('h3', {}, 'Who came through'), h('ul', { class: 'codes' }, (u.log as [number, string][]).map(([t, n]) => h('li', {}, h('b', {}, n), h('span', {}, mmss(t)))))] : [])])); return true;
    }
    return false;
  }

  // ---- the end ----------------------------------------------------------------------------
  end(m: any, next: () => void, leave: () => void) {
    this.ended = m; document.querySelector('#end')?.remove(); const all = m.traitors as any[], T = all.filter((t) => !t.k), others = all.filter((t) => t.k), won = T.filter((t) => t.won).length, me = m.crew.find((c: any) => c.name === m.you), mine = all.find((t) => t.id === m.id), as = KIND[mine?.k ?? ''];
    const S = (m.sides ?? []) as any[], side = S.find((t) => t.name === m.you), revs = S.filter((t) => t.k === 'rev');
    const head = m.head ? m.head : !T.length ? (others.some((t) => t.won && t.goals.length) ? 'Somebody got what they came for' : others.length ? 'The station held' : 'A quiet shift') : won === T.length ? 'The Undersigned win' : won ? 'A split decision' : 'The station held';
    const sub = `${mmss(m.time)} on the clock. ${m.aboard} got home, ${m.left} missed the shuttle, ${m.dead} died.`;
    const go = h('button', { class: 'wide main', onclick: () => { this.asked = true; go.disabled = true; go.textContent = 'Waiting for the others…'; next(); } }, 'Next shift');
    const el = h('section', { id: 'end', role: 'dialog', 'aria-label': 'How the shift ended' }, h('div', { class: 'panel' },
      h('h1', {}, head), h('p', { class: 'sub' }, sub), m.text ? h('p', {}, m.text) : null,
      !me && side ? h('div', { class: 'mine bad' }, h('b', {}, 'You were an operative.'), h('p', {}, `${side.fate}. You were ${side.name}.`)) : null,
      as && !me ? h('div', { class: `mine${mine.won ? '' : ' bad'}` }, h('b', {}, mine.won ? 'You did it' : as.you.replace('are', 'were')), h('p', {}, `${mine.fate}. You were ${mine.name}.`)) : null,
      me && h('div', { class: `mine${mine || side ? ' bad' : ''}` }, h('b', {}, side && !mine ? SIDES[side.k]?.you.replace('are', 'were').replace('lead', 'led') : mine ? (mine.won ? 'You did it' : as ? as.you.replace('are', 'were') : 'You were one of them') : me.fate), h('p', {}, mine ? `${me.fate}.` : `You were ${me.name}, ${me.job}.`)),
      ...S.filter((t) => t.k !== 'rev').map((t) => h('article', {}, h('header', {}, h('b', {}, t.name), h('span', {}, `${t.job}${t.bot ? ', stand-in' : ''}`), h('em', {}, t.first && /infected|zombie/.test(t.k) ? SIDES.infected.tag : SIDES[t.k]?.tag ?? '')), h('p', { class: 'hint' }, `${t.fate}.${t.k === 'headrev' ? ` Won over ${t.n === 1 ? 'one person' : `${t.n || 'nobody'}${t.n ? ' people' : ''}`}.` : ''}`))),
      revs.length ? h('article', {}, h('header', {}, h('b', {}, 'Won over')), h('p', {}, revs.map((t) => t.name).join(', '))) : null,
      T.length ? h('h2', {}, T.length === 1 ? 'The traitor' : 'The traitors')  : S.length || others.length ? null : h('p', {}, 'There was no traitor. Whatever went wrong, you did it yourselves.'),
      ...T.map((t) => h('article', { class: t.won ? 'won' : '' }, h('header', {}, h('b', {}, t.name), h('span', {}, `${t.job}${t.bot ? ', stand-in' : ''}`), h('em', {}, t.won ? 'Won' : 'Failed')),
        h('ul', { class: 'goals' }, t.goals.map((g: any) => h('li', { class: g.done ? 'done' : 'not' }, g.text))),
        h('p', { class: 'hint' }, `${t.fate}. ${t.bought.length ? `Bought ${[...new Set(t.bought as string[])].join(', ')} for ${t.spent} telecrystals.` : 'Bought nothing.'} Style: ${t.style}.`))),
      others.length ? h('h2', {}, T.length || S.length ? 'Also aboard' : 'Who else was here') : null,
      ...others.map((t) => h('article', { class: t.won && t.goals.length ? 'won' : '' }, h('header', {}, h('b', {}, t.name), h('span', {}, `${KIND[t.k].title}${t.bot ? ', stand-in' : ''}`), t.goals.length ? h('em', {}, t.won ? 'Won' : 'Failed') : null),
        h('ul', { class: 'goals' }, t.goals.map((g: any) => h('li', { class: g.done ? 'done' : 'not' }, g.text))), h('p', { class: 'hint' }, `${t.fate}.${t.bought.length ? ` Chose ${[...new Set(t.bought as string[])].join(', ')}.` : ''}`))),
      ...boardEnd(m.board, m.you),
      m.moments.length ? h('h2', {}, 'What happened') : null, h('ol', { class: 'line' }, this.moments(m.moments).map((x: any) => h('li', { class: x.big ? 'big' : '' }, h('time', {}, mmss(x.t)), h('span', {}, x.text)))),
      m.facts.length ? h('h2', {}, 'For the record') : null, h('ul', { class: 'facts' }, m.facts.map((f: string) => h('li', {}, f))),
      h('h2', {}, 'The crew, in their own words'), h('ul', { class: 'words' }, m.crew.map((c: any) => h('li', {}, h('b', {}, c.name), h('span', {}, `${c.job}. ${c.fate}.`), c.line && h('q', {}, c.line)))),
      h('footer', {}, go, h('button', { class: 'pill', onclick: leave }, 'Leave'))));
    $('#hud').append(el); buzz([80, 60, 160]); if (settings.reduce) el.style.animation = 'none';
  }
  /** The big moments, and enough of the small ones to join them up. */
  private moments(l: any[]) { if (l.length <= 24) return l; const small = l.filter((x) => !x.big), room = Math.max(0, 24 - (l.length - small.length)), keep = new Set(small.filter((_, i) => room && i % Math.ceil(small.length / room) === 0)); return l.filter((x) => x.big || keep.has(x)).slice(0, 40); }
}
export const wishOf = (): number => { const v = Number(store('wish', 1)); return v === 0 || v === 2 ? v : 1; };
