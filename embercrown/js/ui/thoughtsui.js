// v0.8 SOC: the colonist sheet's Thoughts and Relations tabs and the Recent talk feed (owner SOC; flag TALK2).
//   Thoughts   the mood, its base and the sum of thoughts as tiles, then every thought strongest first: its label (x n
//              when stacked), its cause in plain words (a talk names who and what about; others say where they come
//              from: the row's own text, else its first tag), its mood value and the time left
//   Relations  every tie, grouped: love (lover, spouse), family (kin, parents, children), friends, rivals, others they
//              know; each with the opinion and the last thing said between them; then Recent talk (the last 6 talks)
// Read-only: no command is sent. ?talk2=1 turns TALK2 on for the page (people/talk.js setTalk2), as tests do.
// t-keys: talk2.cause.* talk2.tag.* talk2.topic.* talk2.said.* talk2.kind.* talk2.rel.*
import { h } from './kit.js';
import { secHead, irow, empty, tiles, shortName } from './widgets.js';
import { colonistThumb } from './thumbs.js';
import { t } from './strings.js';
import { def } from '../game/core/content.js';
import { FIX } from '../game/core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../game/core/time.js';
import { talk2On, setTalk2, thoughtRows, lastSaid, recentTalk } from '../game/people/talk.js';
import { relation } from '../game/people/social.js';
import { parentsOf, childrenOf } from '../game/people/family.js';
import { TALK_KINDS, TOPICS } from '../data/talk.js';

try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('talk2') === '1') setTalk2(true); } catch (_) { /* no location */ }
export { talk2On };

const TAGS = ['grief', 'need', 'food', 'rest', 'room', 'event', 'social', 'health', 'trait', 'break', 'dark'];
const colById = (s, id) => s.col.find((c) => c.id === id) || null;
const first = (c, s) => (c ? shortName(s, c) : t('talk2.someone'));
const topicWord = (k) => (k >= 0 && k < TOPICS.length ? t('talk2.topic.' + TOPICS[k]) : '');

/** A thought's cause in plain words. */
export function causeText(s, id, cause, d) {
  if (cause) {
    const o = colById(s, cause[1]), third = cause[3] >= 0 ? colById(s, cause[3]) : null;
    return t('talk2.cause.' + id, { name: first(o, s), topic: topicWord(cause[2]), third: first(third, s) });
  }
  if (d && d.text) return d.text;
  const tag = d && d.tags ? TAGS.find((x) => d.tags.includes(x)) : null;
  return t('talk2.tag.' + (tag || 'other'));
}
/** Time left on a thought (ticks; -1 while its cause holds). */
export function leftText(left) {
  if (left < 0) return t('talk2.while');
  if (left < TICKS_PER_HOUR) return t('talk2.leftMin');
  if (left < TICKS_PER_DAY) return t('talk2.leftH', { n: Math.ceil(left / TICKS_PER_HOUR) });
  return t('talk2.leftD', { n: Math.ceil(left / TICKS_PER_DAY) });
}
const agoText = (dt) => (dt < TICKS_PER_HOUR ? t('talk2.agoNow') : dt < TICKS_PER_DAY ? t('talk2.agoH', { n: Math.floor(dt / TICKS_PER_HOUR) }) : t('talk2.agoD', { n: Math.floor(dt / TICKS_PER_DAY) }));
/** One talk record entry ([tick, kind, speakerId, ..., topic, cId] fields given apart) as a line. */
function saidLine(s, kind, speakerId, topic, cid) {
  const k = TALK_KINDS[kind];
  if (!k) return '';
  return t('talk2.said.' + k.id, { who: first(colById(s, speakerId), s), topic: topicWord(topic), third: first(cid >= 0 ? colById(s, cid) : null, s) });
}

/** Thoughts tab. */
// v0.8.7: each thought shows an icon for what it is about (a skull on every sad thought read as a death in the hold)
const NEED_IC = Object.freeze({ hungry: 'hunger', ravenous: 'hunger', starving: 'hunger', tired: 'bed', exhausted: 'bed', chilly: 'deepcold', freezing: 'deepcold', bored: 'dice', joyless: 'dice' });
const TAG_IC = Object.freeze([['grief', 'skull'], ['health', 'alert'], ['food', 'food'], ['rest', 'bed'], ['dark', 'moon'], ['social', 'pop'], ['circle', 'pop'],
  ['air', 'wind'], ['weather', 'wx.cloud'], ['environment', 'wx.cloud'], ['room', 'rooms'], ['beauty', 'nova'], ['work', 'hammer'], ['v_craft', 'hammer'],
  ['ember', 'flame'], ['joy', 'dice'], ['reverence', 'shrine'], ['ethic', 'shrine'], ['news', 'book'], ['memory', 'book'], ['wealth', 'crown'],
  ['v_valour', 'shield'], ['event', 'banner'], ['ancestry', 'house'], ['comfort', 'house']]);
/** The icon of a thought row: its need, else its first tag with an icon, else a heart (glad) or an omen cloud (sad). */
export function thoughtIcon(d, val) {
  if (d && NEED_IC[d.id]) return NEED_IC[d.id];
  const tags = (d && d.tags) || [];
  for (const [tag, ic] of TAG_IC) if (tags.includes(tag)) return ic;
  return val < 0 ? 'wx.storm' : 'heart';
}

export function thoughtsTab(el, ctx, c) {
  const s = ctx.s, v = thoughtRows(s, c);
  const mood = Math.max(0, Math.min(100, Math.round(c.mood / FIX)));
  const sum = Math.round(v.rows.reduce((n, r) => n + r.raw, 0) / FIX);
  const sg = (n) => (n > 0 ? '+' : '') + n;
  el.append(tiles([{ ic: 'heart', label: t('talk2.moodTile'), value: mood, tone: mood < 25 ? 'bad' : mood < 45 ? 'warn' : 'good' },
    { ic: 'pop', label: t('talk2.baseTile'), value: Math.round(v.base / FIX) },
    { ic: 'info', label: t('talk2.sumTile'), value: sg(sum), tone: sum < 0 ? 'bad' : sum > 0 ? 'good' : '' }]),
  secHead('info', t('talk2.thoughts'), { count: v.rows.length, help: t('talk2.thoughtsHelp'), guide: 'rule.talk' }));
  if (!v.rows.length) { el.append(empty('info', t('talk2.none'), t('talk2.noneText'))); return; }
  const list = h('div.ec-talk-list', { role: 'list', 'data-row': 'talk-thoughts' });
  for (const r of v.rows) {
    const d = def('thought', r.id) || { label: r.id };
    const label = r.stack > 1 ? t('talk2.stack', { label: d.label || r.id, n: r.stack }) : d.label || r.id;
    list.append(irow({ act: 'thought-' + r.id, ic: thoughtIcon(d, r.val), title: label, sub: `${causeText(s, r.id, r.cause, d)} · ${leftText(r.left)}`,
      right: sg(r.val), tone: r.val < 0 ? 'bad' : r.val > 0 ? 'good' : '' }));
  }
  el.append(list);
}

/** Rows listed per group of the Relations tab (the strongest first; the count shows them all). */
export const REL_ROWS = 20;
/** Every tie of the colonist, grouped: [{ key, n, rows: [{ o, op, word }] }] (s.col order within a group; n: all of them). */
export function relationGroups(s, c) {
  const par = new Set(parentsOf(s, c.id)), kids = new Set(childrenOf(s, c.id));
  const G = { lovers: [], family: [], friends: [], rivals: [], others: [] };
  for (const o of s.col) {
    if (o === c) continue;
    const r = relation(s, c.id, o.id), op = r ? r[0] : 0, kind = r ? r[1] : null;
    const fam = par.has(o.id) ? 'parent' : kids.has(o.id) ? 'child' : kind === 'kin' ? 'kin' : null;
    if (!r && !fam) continue;
    if (kind === 'lover' || kind === 'spouse') G.lovers.push({ o, op, word: kind });
    else if (fam) G.family.push({ o, op, word: fam });
    else if (kind === 'friend') G.friends.push({ o, op, word: 'friend' });
    else if (kind === 'rival') G.rivals.push({ o, op, word: 'rival' });
    else if (op !== 0) G.others.push({ o, op, word: op >= 0 ? 'warm' : 'cold' });
  }
  for (const k of ['friends', 'rivals', 'others']) G[k].sort((x, y) => Math.abs(y.op) - Math.abs(x.op) || x.o.id - y.o.id);
  G.others.length = Math.min(G.others.length, 8);
  // v0.9.2: in a big old hold one colonist can count a hundred friends (2,000 nodes, a 10,000 px tab): the strongest
  // REL_ROWS of a group are listed, the rest counted ("and 84 more")
  return ['lovers', 'family', 'friends', 'rivals', 'others'].map((key) => ({ key, n: G[key].length, rows: G[key].slice(0, REL_ROWS) })).filter((g) => g.rows.length);
}

/** Relations tab, then the Recent talk feed. */
export function relationsTab(el, ctx, c) {
  const s = ctx.s, groups = relationGroups(s, c);
  if (!groups.length) el.append(empty('pop', t('talk2.noTies'), t('talk2.noTiesText')));
  const go = (o) => { ctx.select({ kind: 'colonist', id: o.id }, false, true); ctx.closeSheet(); ctx.centerOn(o.x, o.y); };
  let firstGroup = true;
  for (const g of groups) {
    el.append(secHead(g.key === 'rivals' ? 'skull' : g.key === 'lovers' ? 'heart' : 'pop', t('talk2.rel.' + g.key), firstGroup ? { count: g.n, help: t('talk2.relHelp') } : { count: g.n }));
    firstGroup = false;
    const list = h('div.ec-talk-list', { role: 'list', 'data-row': 'talk-rel-' + g.key });
    for (const { o, op, word } of g.rows) {
      const ls = lastSaid(s, c.id, o.id);
      const last = ls ? t('talk2.last', { line: saidLine(s, ls[2], ls[3], ls[4], ls[5]), ago: agoText(s.tick - ls[1]) }) : t('talk2.lastNone');
      const name = o.hp && o.hp.dead ? t('talk2.dead', { name: o.name }) : o.name;
      list.append(irow({ act: 'rel-' + o.id, art: colonistThumb(o, 40, { s }) || undefined, ic: 'pop', title: name,
        sub: `${t('talk2.kind.' + word)} · ${last}`, right: (op > 0 ? '+' : '') + op, tone: op < 0 ? 'bad' : op > 0 ? 'good' : '',
        fn: o.hp && o.hp.dead ? undefined : () => go(o) }));
    }
    el.append(list);
    if (g.n > g.rows.length && g.key !== 'others') el.append(h('p.ec-note', { 'data-row': 'talk-rel-more', text: t('mx.andMore', { n: g.n - g.rows.length }) }));
  }
  recentFeed(el, ctx, c);
}

/** The Recent talk feed: the colonist's last 6 talks, newest first. */
export function recentFeed(el, ctx, c) {
  const s = ctx.s, rows = recentTalk(s, c.id, 6);
  el.append(secHead('pop', t('talk2.recent'), { count: rows.length, help: t('talk2.recentHelp') }));
  if (!rows.length) { el.append(h('p.ec-note', { 'data-row': 'talk-recent-none', text: t('talk2.recentNone') })); return; }
  const list = h('div.ec-talk-list.ec-talk-feed', { role: 'list', 'data-row': 'talk-recent' });
  for (const [tick, kind, aId, bId, topic, cid] of rows) {
    const other = colById(s, aId === c.id ? bId : aId);
    list.append(h('div.ec-talk-line' + (TALK_KINDS[kind] && TALK_KINDS[kind].op[1] < 0 ? '.bad' : ''), { role: 'listitem' },
      h('span.ec-talk-l', { text: t('talk2.with', { line: saidLine(s, kind, aId, topic, cid), other: first(aId === c.id ? other : c, s) }) }),
      h('span.ec-talk-ago', { text: agoText(s.tick - tick) })));
  }
  el.append(list);
}
