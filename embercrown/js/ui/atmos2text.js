// v0.9 ATM: words for the air and weather reads (owner ATM; flag ATMOS2). The UI (inspect, overlay, top bar) calls these;
// UX owns where they show. Data: js/game/world/atmos2.js roomAirInfo, airAt, weatherNow.
//   roomAirLine(s, roomId)  'Forge room: Smoky. Smoke has no way out. No chimney: build one or open a vent.' ('' when
//                           roomId is not a room)
//   airLine(s, i)           'Smoky air (96)' | 'Damp air (70)' | 'Fresh air' (the worst of the voxel's air, plus steam)
//   weatherLine(s)          'Rain, 6 C, wind from the west. 5 h left. Storm in 12 h.'
// t-keys: atm2.level.* atm2.reason.* atm2.fix.* atm2.air.* atm2.dir.*

import { t } from './strings.js';
import { roomAirInfo, airAt, weatherNow } from '../game/world/atmos2.js';
import { roomName } from './heat2text.js';

export function roomAirLine(s, roomId) {
  const info = roomAirInfo(s, roomId);
  if (!info) return '';
  const level = t('atm2.level.' + info.level), room = roomName(s, roomId);
  const parts = [info.damp >= 60 && info.level === 'clear' ? t('atm2.headDamp', { room, level, damp: t('atm2.damp') }) : t('atm2.head', { room, level })];
  if (info.reasonKey) parts.push(t(info.reasonKey));
  if (info.fix) parts.push(t(info.fix));
  if (info.made > 0 && info.level === 'clear' && info.settles >= 60) parts.push(t('atm2.settles', { n: info.settles }));
  return parts.join(' ');
}

export function airLine(s, i) {
  const a = airAt(s, i);
  const worst = Math.max(a.smoke, a.damp, a.foul, a.gas);
  let line = t('atm2.air.fresh');
  if (worst >= 30) {
    const k = a.gas === worst ? 'gas' : a.smoke === worst ? 'smoky' : a.foul === worst ? 'foul' : 'damp';
    line = t('atm2.air.' + k, { n: worst });
  }
  return a.steam ? line + '. ' + t('atm2.air.steam') : line;
}

export function weatherLine(s) {
  const w = weatherNow(s);
  const parts = [w.wind.speed > 20 ? t('atm2.wx.now', { name: w.name, temp: w.temp, from: t('atm2.dir.' + w.wind.from) }) : t('atm2.wx.calm', { name: w.name, temp: w.temp })];
  if (w.hoursLeft > 0) parts.push(t('atm2.wx.left', { h: w.hoursLeft }));
  if (w.next) parts.push(t('atm2.wx.next', { name: w.next.name, h: w.next.hours }));
  return parts.join(' ');
}
