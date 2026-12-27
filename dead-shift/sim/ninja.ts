// The ninja's gloves: what they do depends on what they touch. Everything else about the suit is in gifts.ts.
import data from '../content/ours/visitors.json' with { type: 'json' };
import { begin } from './life.ts';
import { begin as send } from './director.ts';
import { openDoor } from './systems.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';

const N = data.ninja;
export function gloves(w: World, a: Ent, t: Ent, no: (s: string) => boolean): boolean {
  const g = a.body!.gifts!, r = w.round, role = r?.roles.get(a.id), tally = (k: string, n = 1) => { if (role) role.tally[k] = (role.tally[k] ?? 0) + n; };
  if (t.body) {
    if (g.juice < N.stun) return no('The suit\'s battery is too low.'); if (t.body.beast || t.body.life.state) return no('It would do nothing.'); g.juice -= N.stun; w.fall(t, 5); t.body.life.asleep = 0; w.sound('stun', t.x, t.y, 0.9, 10); w.tell(t.id, 'Every muscle you have locks up.', 'warn'); return true;
  }
  if (t.door) {
    if (t.door.state !== DOOR.closed) return no('It is open already.'); if (t.emagged || t.bolt || t.welded || t.powered === false || t.def.door!.firelock) return no('The gloves get nothing out of it.');
    t.emagged = true; openDoor(w, t); w.sound('sparks', t.x, t.y, 0.8, 9); w.touch(t); tally('doors'); return true;
  }
  const near = () => Math.hypot(t.x - a.x, t.y - a.y) < 2 && !!w.get(t.id);
  if (t.def.battery && !t.def.item && (t.charge ?? 0) > 0) {
    if (g.juice >= g.most) return no('The suit is full.');
    return begin(w, a, 'Drawing power', 1, () => { if (!near()) return; const n = Math.min(g.most - g.juice, (t.charge ?? 0) * 0.001); g.juice += n; t.charge = Math.max(0, (t.charge ?? 0) - n / 0.001); w.sound('sparks', t.x, t.y, 0.9, 10); w.touch(t); }, t.id);
  }
  if (t.powered === false || t.broken) return no('It is dead. The gloves need it running.');
  if (/^ResearchAndDevelopmentServer/.test(t.p)) { const have = w.sci.done.length; if (!have || have <= (role?.tally.science ?? 0)) return no('There is nothing on it you have not got.'); return begin(w, a, 'Copying their research', 5, () => { if (!near()) return; if (role) role.tally.science = Math.max(role.tally.science ?? 0, w.sci.done.length); w.tell(a.id, `${w.sci.done.length} finished technologies, all yours now.`); }, t.id); }
  if (/^ComputerComms/.test(t.p)) { if (role?.tally.call) return no('You have sent for them. Once is plenty.'); return begin(w, a, 'Sending for help', 10, () => { if (!near() || !r || role?.tally.call) return; tally('call'); const l = r.rng.shuffle(['dragon', 'ratKing', 'sleepers']); for (const id of l) if (!r.story.used.has(id) && send(r, id)) { r.story.used.add(id); break; } r.moment('Somebody told the wrong people where the station is.', true); }, t.id); }
  if (/^ComputerCriminalRecords/.test(t.p)) { if (role?.tally.wanted) return no('Everybody is wanted already.'); return begin(w, a, 'Rewriting the records', 5, () => { if (!near() || !r) return; tally('wanted'); for (const e of w.crew()) if (!r.lost.has(e.body!.name)) r.card(e.body!.name).status = 'wanted'; r.moment('Somebody declared the whole crew wanted.', true); w.happenings.push({ k: 'record', name: 'Everybody', status: 'wanted', was: 'none', why: 'no reason given', by: 'Unknown' }); }, t.id); }
  return no('There is nothing in that for the gloves.');
}
