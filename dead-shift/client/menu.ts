// The screens before a shift: title, character, jobs, settings and credits.
import { keyChanger } from './keys.ts';
import { BRAND, DEPARTMENTS, JOB, JOBS, PROTOS } from '../sim/content.ts';
import type { Look } from '../sim/world.ts';
import looks from '../content/ours/looks.json' with { type: 'json' };
import names from '../content/ours/names.json' with { type: 'json' };
import artCredits from '../content/atlas/credits.json?url';
import soundCredits from '../content/audio/credits.json?url';
import { guidebook } from './guide.ts';
import { applySettings, buzz, glyph, h, settings } from './dom.ts';
import { pc } from './screen.ts';
import { portrait } from './atlas.ts';
import { personLayers } from './view.ts';
import { hasServer, keep, store, waiting } from './net.ts';
import { savedText, saves } from './editor.ts';
import { wishOf } from './round.ts';
import { play, setVolume, wakeAudio } from './audio.ts';

export interface Character { name: string; look: Look; job: string }
const any = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
export const me: Character = store('me', null as any) ?? fresh();
function fresh(): Character { const body = Math.random() < 0.5 ? 'm' as const : 'f' as const; return { name: `${any(body === 'm' ? names.first_m : names.first_f)} ${any(names.last)}`, job: 'Passenger', look: { body, skin: any(looks.skin), hair: any(body === 'm' ? looks.hair_m : looks.hair_f), hairColor: any(looks.hairColor), beard: '', eyes: any(looks.eyes) } }; }
const save = () => keep('me', me);

const box = () => document.querySelector<HTMLElement>('#menu')!;
function screen(cls: string, back: (() => void) | null, title: string, ...kids: (Node | string | null | false)[]) {
  box().hidden = false; box().className = cls;
  box().replaceChildren(h('div', { class: 'panel' }, back || title ? h('header', {}, back && h('button', { class: 'round flat', 'aria-label': 'Back', onclick: () => { buzz(6); back(); } }, glyph('back')), h('h2', {}, title)) : null, ...kids));
  box().scrollTop = 0;
}
export const hideMenu = () => { box().hidden = true; box().replaceChildren(); };
const btn = (label: string, fn: (e: Event) => void, cls = 'wide') => h('button', { class: cls, onclick: (e: Event) => { wakeAudio(); buzz(8); play('click', 0.4); fn(e); } }, label);

export function gearOf(job: string, body: 'm' | 'f') {
  const j = JOB[job], w: Record<string, string> = {}; if (!j) return w;
  for (const g of j.gear) if (!g.optional) Object.assign(w, body === 'm' || g.options.length < 2 ? g.options[0].equipment : (g.options.find((o) => /skirt/i.test(Object.values(o.equipment).join())) ?? g.options[0]).equipment);
  for (const [k, v] of Object.entries(j.base.equipment)) w[k] ??= v;
  return Object.fromEntries(Object.entries(w).filter(([, v]) => PROTOS[v]));
}
const picture = (c: Character, dir = 0) => (c.job === 'StationAi' || c.job === 'Borg') ? portrait(personLayers({ n: '', l: c.look, w: {}, h: [], c: c.job === 'Borg' ? 'robot' : 'ai' })) : portrait(personLayers({ n: '', l: c.look, w: gearOf(c.job, c.look.body), h: [] }), dir);

export interface Go { solo(plan: string, mode: string, again?: boolean): void; edit(): void; join(code: string): void; host(o: { public: boolean; name: string; station?: string; mode?: string; threat?: string }): Promise<void> }
let go: Go;
export function setGo(g: Go) { go = g; }

addEventListener('kept', () => { if (box().querySelector('.sign') && !box().hidden && !box().querySelector('.note')) title(); });
export function title(note = '') {
  const code = h('input', { maxLength: 4, placeholder: 'CODE', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, 'aria-label': 'Room code', oninput: () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); } });
  const rooms = h('div', { id: 'rooms' }), kept = waiting();
  screen('title', null, '',
    h('div', { class: 'sign' }, h('h1', {}, BRAND.game), h('p', {}, `${BRAND.station}, a ${BRAND.company} workplace`)),
    note ? h('p', { class: 'note' }, note) : null,
    h('button', { class: 'who', onclick: () => { buzz(6); character(() => title()); } }, picture(me), h('span', {}, h('b', {}, me.name), h('small', {}, 'Change how you look'))),
    kept ? btn(`Go on as ${kept.name}`, () => { wakeAudio(); go.solo('', '', true); }, 'wide main') : null, kept ? h('p', { class: 'hint' }, `${JOB[kept.job]?.name ?? 'Crew'} on ${kept.station}, ${Math.max(1, Math.floor(kept.clock / 60))} min in`) : null,
    btn(kept ? 'Start a new shift' : 'Play alone', () => { if (saves().length) soloScreen(); else go.solo('', `${store('mode', 'classic')}:${kindOf()}`); }, kept ? 'wide' : 'wide main'),
    saves().length ? null : h('button', { class: 'link', onclick: () => { buzz(6); soloScreen(); } }, `${KINDS.find(([id]) => id === kindOf())![1]}, ${store<string>('mode', 'classic') === 'short' ? 'Short Shift' : 'Classic'}. Change`),
    hasServer ? btn('Host a shift', () => hostScreen()) : null,
    hasServer ? h('form', { class: 'join', onsubmit: (e: Event) => { e.preventDefault(); if (code.value.length === 4) { wakeAudio(); go.join(code.value); } } }, code, h('button', { class: 'wide' }, 'Join')) : h('p', { class: 'hint' }, 'This copy plays alone with a full stand-in crew. To play with friends, run the online host; the project notes say how.'),
    btn('Build a station', () => go.edit()),
    rooms,
    h('nav', {}, btn('How to play', () => help(() => title()), 'link'), btn('Settings', () => settingsScreen(() => title()), 'link'), btn('Credits', () => void credits(), 'link')));
  if (hasServer) void fetch('/api/rooms').then((r) => r.json()).then((m) => { if (m.rooms?.length && rooms.isConnected) rooms.replaceChildren(h('h3', {}, 'Open shifts'), ...m.rooms.map((r: any) => h('button', { class: 'room', onclick: () => { wakeAudio(); go.join(r.code); } }, h('b', {}, r.name, r.station && r.station !== BRAND.station ? h('small', {}, r.station) : null), h('span', {}, `${r.humans} playing, ${Math.floor(r.clock / 60)} min in`)))); }).catch(() => { /* no host: solo still works */ });
}

/** Which station to play on: ours, or one drawn on this device. */
function stations(chosen: string, pick: (id: string) => void) { return h('div', { class: 'joblist' }, [{ id: '', name: BRAND.station }, ...saves().sort((a, b) => b.at - a.at)].map((s) => h('button', { class: s.id === chosen ? 'on' : '', onclick: () => { buzz(6); pick(s.id); } }, s.name, h('small', {}, s.id ? 'Yours' : 'Full crew')))); }
/** How long the shift runs. Only the big timers differ. */
const length = () => { const v = () => store('mode', 'classic'); const box = h('div', { class: 'joblist' }); const draw = () => box.replaceChildren(...[['classic', 'Classic', 'Up to two hours'], ['short', 'Short Shift', 'About an hour at most']].map(([id, n, s]) => h('button', { class: v() === id ? 'on' : '', onclick: () => { keep('mode', id); buzz(6); draw(); } }, n, h('small', {}, s)))); draw(); return box; };
/** What sort of trouble to expect. Kept to whoever sets the shift up. */
export const KINDS: [string, string, string][] = [['', 'Surprise', 'The director decides'], ['traitor', 'Traitors', 'Some of the crew have secret orders'], ['nukeops', 'Operatives', 'A team is coming with a bomb'], ['revolution', 'Revolution', 'Somebody is winning the crew over'], ['zombies', 'Outbreak', 'The dead get up again'], ['xenoborgs', 'Xenoborgs', 'Machines that build more machines'], ['wizard', 'Wizard', 'One guest, far too much magic'], ['ling', 'Changeling', 'Somebody aboard is not somebody'], ['thief', 'Thief', 'Nothing is nailed down'], ['ninja', 'Ninja', 'You will not see them coming'], ['cult', 'Cult', 'Something is asleep under the floor'], ['reader', 'Heretic', 'Somebody has been reading'], ['blob', 'Growth', 'It eats doors, walls and staff'], ['pirates', 'Pirates', 'Pay them, or do not'], ['rogue', 'Rogue AI', 'It has stopped listening'], ['sworn', 'Sworn pair', 'Two of the crew, one set of orders'], ['calm', 'No villains', 'Only the station itself']];
export const kindOf = () => { const v = store('threat', ''); return KINDS.some(([id]) => id === v) ? v : ''; };
const kinds = () => { const box = h('div', { class: 'joblist' }); const draw = () => box.replaceChildren(...KINDS.map(([id, n, s]) => h('button', { class: kindOf() === id ? 'on' : '', 'aria-pressed': kindOf() === id, onclick: () => { keep('threat', id); buzz(6); draw(); } }, n, h('small', {}, s)))); draw(); return box; };
/** Hidden parts they would rather not play. */
export const skipOf = (): string[] => { const v = store<string[]>('skip', []); return Array.isArray(v) ? v : []; };
const parts = () => { const box = h('div', { class: 'chips' }); const draw = () => box.replaceChildren(...[['traitor', 'Traitor'], ['revolution', 'Revolutionary'], ['zombies', 'Infected'], ['nukeops', 'Operative'], ['xenoborgs', 'Xenoborg'], ['derelict', 'Derelict'], ['thief', 'Thief'], ['ling', 'Changeling'], ['wizard', 'Wizard'], ['ninja', 'Ninja'], ['sworn', 'Sworn pair'], ['cult', 'Cultist'], ['reader', 'Heretic'], ['rogue', 'Rogue AI'], ['pirate', 'Pirate']].map(([id, n]) => h('button', { class: skipOf().includes(id) ? '' : 'on', 'aria-pressed': !skipOf().includes(id), onclick: () => { keep('skip', skipOf().includes(id) ? skipOf().filter((q) => q !== id) : [...skipOf(), id]); buzz(6); draw(); } }, n))); draw(); return box; };
const wish = (then?: () => void) => { const box = h('div', { class: 'chips' }); const draw = () => box.replaceChildren(...['Never', 'By chance', 'Ask for it'].map((n, i) => h('button', { class: wishOf() === i ? 'on' : '', 'aria-pressed': wishOf() === i, onclick: () => { keep('wish', i); buzz(6); draw(); then?.(); } }, n))); draw(); return box; };
function soloScreen(chosen = '') { screen('', () => title(), 'Play alone', h('h3', {}, 'Station'), stations(chosen, soloScreen), h('h3', {}, 'Kind of shift'), kinds(), h('h3', {}, 'Length'), length(), btn('Start', () => go.solo(chosen ? savedText(chosen) : '', `${store('mode', 'classic')}:${kindOf()}`), 'wide main')); }
export function hostScreen(plan = '', back = () => title(), chosen = '') {
  const name = h('input', { value: `${me.name.split(' ')[0]}'s shift`, maxLength: 32, 'aria-label': 'Shift name' }), pub = h('input', { type: 'checkbox' }), err = h('p', { class: 'note', hidden: true });
  screen('', back, 'Host a shift', h('label', {}, 'Name', name), !plan && saves().length ? h('h3', {}, 'Station') : null, !plan && saves().length ? stations(chosen, (id) => hostScreen('', back, id)) : null, h('h3', {}, 'Kind of shift'), kinds(), h('h3', {}, 'Length'), length(), h('label', { class: 'check' }, pub, 'Show it in the list of open shifts'), h('p', { class: 'hint' }, 'You get a four-letter code to share. Empty jobs are filled by stand-ins, up to a full crew.'), err,
    btn('Open the shift', (e) => { const b = e.target as HTMLButtonElement; b.disabled = true; go.host({ mode: store('mode', 'classic'), threat: kindOf(), public: pub.checked, name: name.value, station: plan || (chosen ? savedText(chosen) : undefined) }).catch((x) => { err.textContent = String(x.message ?? x); err.hidden = false; b.disabled = false; }); }, 'wide main'));
}

export function character(back: () => void) {
  const draw = () => {
    const y = box().scrollTop, l = me.look, set = (k: keyof Look, v: string) => { (l as any)[k] = v; save(); draw(); };
    const swatches = (k: keyof Look, list: string[], label: string) => h('div', { class: 'swatches', role: 'group', 'aria-label': label }, list.map((c) => h('button', { class: l[k] === c ? 'on' : '', style: { background: c }, 'aria-label': `${label} ${list.indexOf(c) + 1}`, onclick: () => set(k, c) })));
    const heads = (k: 'hair' | 'beard', list: string[]) => h('div', { class: 'heads' }, list.map((v) => { const c = portrait(personLayers({ n: '', l: { ...l, [k]: v }, w: {}, h: [] })); return h('button', { class: l[k] === v ? 'on' : '', 'aria-label': v || 'None', onclick: () => set(k, v) }, c); }));
    const name = h('input', { value: me.name, maxLength: 26, 'aria-label': 'Name', oninput: () => { me.name = name.value; save(); } });
    screen('', () => { if (me.name.trim().length < 2) me.name = fresh().name; save(); back(); }, 'Your character',
      h('div', { class: 'stage' }, picture(me, 0), picture(me, 2), picture(me, 1)),
      h('div', { class: 'join' }, name, btn('Random', () => { const f = fresh(); me.name = f.name; me.look = f.look; save(); draw(); }, 'pill')),
      h('div', { class: 'chips' }, (['f', 'm'] as const).map((b) => h('button', { class: l.body === b ? 'on' : '', onclick: () => { if (b === 'f') l.beard = ''; set('body', b); } }, b === 'f' ? 'Body A' : 'Body B'))),
      h('h3', {}, 'Skin'), swatches('skin', looks.skin, 'Skin'), h('h3', {}, 'Hair'), heads('hair', [...new Set([...(l.body === 'm' ? looks.hair_m : looks.hair_f), ...looks.hair_m, ...looks.hair_f])].filter((x) => x).concat('')), swatches('hairColor', looks.hairColor, 'Hair colour'),
      h('h3', {}, 'Beard'), heads('beard', looks.beard), h('h3', {}, 'Eyes'), swatches('eyes', looks.eyes, 'Eyes'));
    box().scrollTop = y;
  };
  draw();
}

/** After connecting: pick a job and start. */
export function jobs(m: { code: string; name: string; humans: number; crew: number; open: Record<string, number>; clock: number; solo: boolean; over?: boolean }, start: () => void, leave: () => void) {
  if (!(m.open[me.job] > 0)) me.job = 'Passenger';
  const draw = () => {
    const y = box().scrollTop, order = Object.values(DEPARTMENTS).sort((a, b) => b.weight - a.weight), J = JOB[me.job];
    screen('jobs', leave, m.solo ? 'Choose a job' : m.name || `Shift ${m.code}`,
      m.solo ? null : h('p', { class: 'hint' }, `Code ${m.code}. ${m.humans ? `${m.humans === 1 ? '1 player' : `${m.humans} players`} aboard, ${Math.floor(m.clock / 60)} minutes in.` : 'You are the first one here.'}`),
      h('div', { class: 'desk' }, h('button', { class: 'stage', 'aria-label': 'Change how you look', onclick: () => character(() => draw()) }, picture(me)), h('div', {}, h('b', {}, me.name), h('strong', {}, J.name), h('p', {}, J.desc))),
      m.over ? h('p', { class: 'note' }, 'This shift is over. The next one starts in a moment.') : null,
      h('section', {}, h('h3', {}, 'Play a hidden part?'), wish(draw), wishOf() ? parts() : null, h('p', { class: 'hint' }, m.solo ? 'Ask for it and, if the shift has a villain, it will be you. The call comes a few minutes in. Security and heads are never picked.' : 'Some of the crew get a secret call during the shift. Turn off any part you would rather not play. Security and heads are never picked.')),
      ...order.map((d) => { const list = JOBS.filter((j) => j.department === d.id && m.open[j.id] != null).sort((a, b) => b.weight - a.weight); return list.length ? h('section', {}, h('h3', { class: 'dept' }, h('i', { style: { background: d.color.slice(0, 7) } }), d.name), h('div', { class: 'joblist' }, list.map((j) => h('button', { class: j.id === me.job ? 'on' : '', disabled: m.open[j.id] <= 0, onclick: () => { me.job = j.id; save(); buzz(6); draw(); } }, j.name, m.open[j.id] <= 0 ? h('small', {}, 'Taken') : null)))) : null; }),
      h('footer', {}, btn('Start the shift', start, 'wide main')));
    box().scrollTop = y;
  };
  draw();
}

export function settingsScreen(back: () => void) {
  const check = (k: 'left' | 'reduce' | 'haptics' | 'saver', label: string, hint: string) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: settings[k], onchange: (e: Event) => { settings[k] = (e.target as HTMLInputElement).checked; applySettings(); } }), h('span', {}, label, h('small', {}, hint)));
  const range = (label: string, k: 'text' | 'volume', min: number, max: number) => h('label', {}, label, h('input', { type: 'range', min, max, step: 0.05, value: settings[k], oninput: (e: Event) => { settings[k] = Number((e.target as HTMLInputElement).value); applySettings(); setVolume(settings.volume); } }));
  const lay = h('div', { class: 'chips' }), draw = () => lay.replaceChildren(...[['auto', 'Automatic'], ['phone', 'Touch'], ['desktop', 'Mouse and keyboard']].map(([id, n]) => h('button', { class: settings.screen === id ? 'on' : '', 'aria-pressed': settings.screen === id, onclick: () => { settings.screen = id; buzz(6); applySettings(); settingsScreen(back); } }, n))); draw();
  screen('', back, 'Settings', h('h3', {}, 'Controls'), lay, h('p', { class: 'hint' }, 'Automatic goes by what you use. Mouse and keyboard needs a window with some space.'), range('Text size', 'text', 0.85, 1.5), range('Sound', 'volume', 0, 1), pc ? '' : check('left', 'Left-handed', 'Walking pad on the right, hands on the left'), check('reduce', 'Calm motion', 'No shaking, bobbing or spinning'), pc ? '' : check('haptics', 'Vibration', 'Small buzz when you press things, where the phone allows it'), check('saver', 'Battery saver', 'Draws 30 frames a second instead of 60'), pc ? h('details', {}, h('summary', {}, 'Change the keys'), keyChanger()) : '');
}
export function help(back: () => void) { screen('wideish', back, 'How to play', guidebook(pc ? 'keys' : 'start')); }

async function credits() {
  const list = h('div', { class: 'credits' }, h('p', {}, 'Loading…'));
  screen('', () => title(), 'Credits',
    h('p', {}, `${BRAND.game} is an original game that borrows its rules, numbers and much of its art from open projects. It is not connected to or endorsed by any of them.`),
    h('p', {}, 'Game data is from Space Station 14 by Space Wizards Federation, used under the MIT licence. Pictures and sounds below were changed only by cropping, packing and tinting, and stay under their own licences.'), list);
  const [art, sound] = await Promise.all([artCredits, soundCredits].map((u) => fetch(u).then((r) => r.json())));
  const url = (l: string) => { const m = /^(CC-BY(?:-SA)?|CC0)-?([\d.]+)?/.exec(l); return m ? (m[1] === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : `https://creativecommons.org/licenses/${m[1].slice(3).toLowerCase()}/${m[2] ?? '3.0'}/`) : ''; };
  list.replaceChildren(h('h3', {}, 'Pictures'), ...art.map((c: any) => h('details', {}, h('summary', {}, `${c.by || 'Unknown'}`), h('p', {}, h('a', { href: url(c.licence), target: '_blank', rel: 'noopener' }, c.licence)), h('p', { class: 'files' }, c.files.join(', ')))),
    h('h3', {}, 'Sounds'), ...sound.map((c: any) => h('details', {}, h('summary', {}, c.by), h('p', {}, h('a', { href: url(c.license), target: '_blank', rel: 'noopener' }, c.license), ` ${c.source ?? ''}`), h('p', { class: 'files' }, c.file))));
}
