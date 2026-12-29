// Messages on the PDA: who has written, one conversation at a time, and somebody new to write to.
import type { Text } from '../sim/texts.ts';
import { JOB } from '../sim/content.ts';
import { buzz, h } from './dom.ts';

type Kid = Node | string | null | false;
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s)) % 60).padStart(2, '0')}`;
export class Texts {
  own = ''; l: Text[] = []; private seen = new Map<string, number>(); private who = ''; private pick = false; private draft = '';
  /** Another PDA in the hand is another set of messages. */
  set(m: { own: string; l: Text[] }) { if (m.own !== this.own) { this.who = ''; this.seen.clear(); if (this.own) for (const t of m.l) this.seen.set(t.n, t.at); } this.own = m.own; this.l = m.l; }
  private fresh = (n: string) => this.l.some((t) => !t.me && t.n === n && t.at > (this.seen.get(n) ?? -1));
  unread() { return new Set(this.l.filter((t) => this.fresh(t.n)).map((t) => t.n)).size; }
  read() { const at = this.l.filter((t) => t.n === this.who).at(-1)?.at; if (at != null) this.seen.set(this.who, at); return this.unread(); }
  draw(crew: { n: string; j: string }[], now: number, send: (m: object) => void, again: () => void): Kid[] {
    if (!this.own) return [h('p', { class: 'hint' }, 'You need a PDA with an ID card in it.')]; const job = (n: string) => { const j = crew.find((c) => c.n === n)?.j; return j ? JOB[j]?.name ?? j : ''; }, open = (n: string) => () => { buzz(8); this.who = n; this.pick = false; this.draft = ''; again(); };
    if (this.pick) return [h('button', { class: 'link', onclick: open('') }, 'Back'), h('ul', { class: 'threads' }, crew.filter((c) => c.n !== this.own && !/^(StationAi|Borg)$/.test(c.j)).map((c) => h('li', {}, h('button', { onclick: open(c.n) }, h('b', {}, c.n), h('span', {}, job(c.n))))))];
    if (this.who) {
      const input = h('input', { maxLength: 240, placeholder: 'Write a message', 'aria-label': `Message to ${this.who}`, enterKeyHint: 'send', value: this.draft, oninput: () => { this.draft = input.value; } }) as HTMLInputElement, go = () => { const text = input.value.trim(); if (!text) return; send({ t: 'text', to: this.who, text }); input.value = this.draft = ''; buzz(8); }; input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      const l = this.l.filter((t) => t.n === this.who); return [h('button', { class: 'link', onclick: open('') }, 'All messages'), h('h3', {}, this.who, h('small', {}, ` ${job(this.who)}`)), l.length ? h('ul', { class: 'thread' }, l.map((t) => h('li', { class: t.me ? 'me' : '' }, t.x, h('small', {}, mmss(t.at))))) : h('p', { class: 'hint' }, 'Nothing yet. Whoever carries their PDA will read it.'), h('div', { class: 'say' }, input, h('button', { class: 'pill hot', onclick: go }, 'Send'))];
    }
    const who = [...new Set(this.l.map((t) => t.n).reverse())]; return [h('button', { class: 'wide', onclick: () => { buzz(8); this.pick = true; again(); } }, 'Write to somebody'), who.length ? h('ul', { class: 'threads' }, who.map((n) => { const t = this.l.filter((q) => q.n === n).at(-1)!; return h('li', { class: this.fresh(n) ? 'new' : '' }, h('button', { onclick: open(n) }, h('b', {}, n), h('small', {}, `${mmss(now - t.at)} ago`), h('span', {}, `${t.me ? 'You: ' : ''}${t.x}`))); })) : h('p', { class: 'hint' }, 'No messages yet. They go to one person, wherever they are, as long as telecoms works.')];
  }
}
