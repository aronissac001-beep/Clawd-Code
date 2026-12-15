// Home, solo setup, host lobby, join and client lobby screens.
import qrcode from 'qrcode-generator';
import { sfx } from '../audio/audio';
import type { Settings } from '../engine/types';
import type { LobbyState } from '../net/protocol';
import { TOKENS } from '../render/tokens';
import { clear, h } from './dom';
import { tokenIcon } from './icons';

export interface Profile { name: string; token: number; clientId: string }

export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem('rentopia:profile') ?? 'null') as Profile | null;
    if (p?.clientId) return p;
  } catch { /* ignore */ }
  const p = { name: '', token: Math.floor(Math.random() * 6), clientId: crypto.randomUUID() };
  saveProfile(p);
  return p;
}

export function saveProfile(p: Profile) {
  try { localStorage.setItem('rentopia:profile', JSON.stringify(p)); } catch { /* ignore */ }
}

const root = () => document.getElementById('screens')!;

export function showScreen(...children: (HTMLElement | null)[]): HTMLElement {
  const r = root();
  clear(r);
  const s = h('div', { class: 'screen' }, ...children);
  r.append(s);
  return s;
}

export function hideScreens() { clear(root()); }

export function tokenPicker(selected: number, taken: number[], onPick: (t: number) => void): HTMLElement {
  const wrap = h('div', { class: 'tokens' });
  const draw = (sel: number) => {
    clear(wrap);
    TOKENS.forEach((t, i) => {
      const b = h('button', { class: `tokpick${i === sel ? ' sel' : ''}`, 'aria-label': t.name, html: tokenIcon(i) });
      if (taken.includes(i) && i !== sel) b.setAttribute('disabled', '');
      b.addEventListener('click', () => { sfx.tap(); onPick(i); draw(i); });
      wrap.append(b);
    });
  };
  draw(selected);
  return wrap;
}

export function profileCard(p: Profile, onChange: () => void): HTMLElement {
  const name = h('input', { class: 'field', placeholder: 'Your name', maxlength: 14, value: p.name, autocomplete: 'nickname', enterkeyhint: 'done' }) as HTMLInputElement;
  name.addEventListener('input', () => { p.name = name.value.trim(); saveProfile(p); onChange(); });
  return h('div', { class: 'card' }, h('h3', {}, 'You'), name, tokenPicker(p.token, [], (t) => { p.token = t; saveProfile(p); onChange(); }));
}

function toggle(label: string, sub: string, on: boolean, editable: boolean, set: (v: boolean) => void) {
  const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
  input.checked = on;
  input.disabled = !editable;
  input.addEventListener('change', () => { sfx.tap(); set(input.checked); });
  return h('label', { class: 'toggle' }, h('span', {}, label, h('small', {}, sub)), h('span', { class: 'switch' }, input, h('span', {})));
}

export function settingsCard(st: Settings, editable: boolean, set: (p: Partial<Settings>) => void): HTMLElement {
  return h('div', { class: 'card' }, h('h3', {}, 'Fast-game rules'),
    toggle('Deal 2 properties each', 'Start with a head start', st.dealProperties, editable, (v) => set({ dealProperties: v })),
    toggle('Speed die', 'Move faster: numbers, Bus and Express', st.speedDie, editable, (v) => set({ speedDie: v })),
    toggle('25-minute limit', 'Richest player wins when time is up', st.timeLimitMin > 0, editable, (v) => set({ timeLimitMin: v ? 25 : 0 })),
    toggle('30-second turn timer', 'Auto-plays when time runs out', st.turnTimerSec > 0, editable, (v) => set({ turnTimerSec: v ? 30 : 0 })),
    toggle('Quick auctions', '10 seconds instead of 25', st.quickAuction, editable, (v) => set({ quickAuction: v })),
  );
}

export function seatList(lobby: LobbyState, me: number, opts: { host?: boolean; onRemove?: (k: number) => void; onLevel?: (k: number) => void } = {}): HTMLElement {
  const card = h('div', { class: 'card' }, h('h3', {}, `Players ${lobby.seats.length}/6`));
  lobby.seats.forEach((s, k) => {
    const row = h('div', { class: 'seat', style: { ['--c' as string]: TOKENS[s.token].color } as Partial<CSSStyleDeclaration> },
      h('div', { class: 'av', html: tokenIcon(s.token) }),
      h('div', { class: 'who' }, s.name || 'Player', k === me ? ' (you)' : '',
        h('small', {}, s.bot ? `${s.bot === 'easy' ? 'Easy' : 'Normal'} bot` : k === 0 ? 'Host' : '',
          !s.bot ? h('span', {}, ' ', h('i', { class: `dot${s.connected ? '' : ' off'}` }), s.connected ? 'connected' : 'reconnecting…') : null)));
    if (opts.host && s.bot) row.append(h('button', { class: 'btn ghost small', onclick: () => opts.onLevel?.(k) }, s.bot === 'easy' ? 'Easy' : 'Normal'));
    if (opts.host && k !== me) row.append(h('button', { class: 'btn ghost small', 'aria-label': 'Remove', onclick: () => opts.onRemove?.(k) }, '✕'));
    card.append(row);
  });
  return card;
}

export function qrBlock(url: string): HTMLElement {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  return h('div', { class: 'qr', html: qr.createImgTag(5, 8) });
}

export function joinUrl(code: string): string {
  const u = new URL(location.href);
  const net = u.searchParams.get('net');
  u.search = '';
  u.hash = '';
  u.searchParams.set('join', code);
  if (net) u.searchParams.set('net', net);
  return u.toString();
}

export async function share(code: string) {
  const url = joinUrl(code);
  const data = { title: 'Rentopia', text: `Join my Rentopia game! Room ${code}`, url };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(url);
      return 'Link copied';
    }
  } catch { /* cancelled */ }
  return '';
}
