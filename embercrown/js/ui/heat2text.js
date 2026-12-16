// v0.9 HEAT: words for the heat and temperature reads (owner HEAT; flag HEAT2). The UI (inspect, overlay, alerts) calls
// these; it owns where they show. Data: js/game/world/temperature.js roomTempInfo and fireModeInfo, js/game/people/
// needjobs.js coldPeople.
//   roomTempLine(s, roomId)  'Great hall: 18 C. Outside -8 C. Heat from 1 Great fire +12 and 2 braziers +4, lost through
//                            1 door -3. Comfortable at 14+.'
//   fireModeLabel(mode)      'Keep lit' | 'Only when cold' | 'Off'
//   fireModeLine(s, b)       the mode and what it does now ('Only when cold: banked, the room is warm enough')
//   coldLine(s, entry)       a coldPeople entry in words
// t-keys: heat2.comfort.* heat2.mode.* heat2.loss.* heat2.base.* heat2.cold.*

import { t, list } from './strings.js';
import { roomTempInfo, fireModeInfo } from '../game/world/temperature.js';
import { roomInfo } from '../game/world/rooms.js';
import { def } from '../game/core/content.js';

const sign = (c) => (c >= 0 ? `+${c}` : `${c}`);
const nameOf = (id) => { const d = def('structure', id); return d ? d.name : t('heat2.emberPool'); };
const plural = (name, n) => (n === 1 ? name : t('heat2.plural', { name }));

/** The room's name for the line: its role (Bedroom, Great hall ...) or "Room". */
export function roomName(s, id) {
  const r = roomInfo(s, id), d = r && r.role ? def('room', r.role) : null;
  return d && d.name ? d.name : t('heat2.room');
}

/** One line that explains a room's temperature, or '' when roomId is not a room. */
export function roomTempLine(s, roomId) {
  const info = roomTempInfo(s, roomId);
  if (!info) return '';
  const parts = [t('heat2.head', { room: roomName(s, roomId), temp: info.temp, out: info.outdoor })];
  if (info.baseKind === 'ground' || info.baseKind === 'ice') parts.push(t('heat2.base.' + info.baseKind, { base: info.base }));
  const gains = info.sources.filter((x) => x.c).map((x) => t('heat2.src', { n: x.n, name: plural(nameOf(x.def), x.n), c: sign(x.c) }));
  const losses = info.losses.filter((x) => x.c).map((x) => t('heat2.loss.' + x.kind, { n: x.n, c: sign(-x.c) }));
  if (gains.length) {
    const mid = [t('heat2.heatFrom', { list: list(gains) })];
    if (losses.length) mid.push(t('heat2.lostThrough', { list: list(losses) }));
    parts.push(t('heat2.sentence', { text: mid.join(t('heat2.comma')) }));
  } else {
    // v0.9.7: no fire is its own sentence, and the loss reads as one too ("No fire. Heat leaks through 4 doors -1.")
    if (!info.sources.length) parts.push(t('heat2.sentence', { text: t('heat2.noFire') }));
    if (losses.length) parts.push(t('heat2.sentence', { text: t('heat2.lostOnly', { list: list(losses) }) }));
  }
  parts.push(t('heat2.comfortAt', { at: info.comfortAt }));
  return parts.join(' ');
}

/** The comfort word of a room ('Comfortable', 'Cold' ...). */
export const comfortLabel = (comfort) => t('heat2.comfort.' + comfort);
/** 'Keep lit' | 'Only when cold' | 'Off'. */
export const fireModeLabel = (mode) => t('heat2.mode.' + mode);
/** The fire's mode and what it does now, or '' for a building that is not a fire. */
export function fireModeLine(s, b) {
  const m = fireModeInfo(s, b);
  if (!m.fire) return '';
  const now = m.held ? (m.mode === 'off' ? t('heat2.mode.isOff') : t('heat2.mode.banked')) : m.burning ? t('heat2.mode.burning') : t('heat2.mode.noFuel');
  return t('heat2.mode.line', { mode: fireModeLabel(m.mode), now });
}
/** A coldPeople entry in words: why this person is cold and what helps. */
export const coldLine = (s, e) => t('heat2.cold.' + e.reason, { temp: e.temp, warmth: e.warmth });
