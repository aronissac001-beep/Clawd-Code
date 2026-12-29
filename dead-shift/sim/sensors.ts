import data from '../content/ours/sensors.json' with { type: 'json' };
import { JOB } from './content.ts';
import { IN_CRIT, IS_DEAD, begin, wounds } from './life.ts';
import type { Ent, World } from './world.ts';

const re = (s: string) => new RegExp(s), LOCKED = re(data.locked), ON = re(data.always), NEVER = re(data.never);
export const SENSOR = data.names;
/** What a uniform tells the crew monitors. Fresh ones come set at random, so it is worked out from which one it is. */
export function sensorOf(w: World, suit: Ent): number { return suit.sensor ?? (NEVER.test(suit.p) ? 0 : ON.test(suit.p) ? 3 : data.mix[(Math.imul(suit.id ^ w.seed, 2654435761) >>> 16) % data.mix.length]); }
export const sensorLocked = (suit: Ent) => LOCKED.test(suit.p);
export interface Reading { n: string; j: string; s: 'alive' | 'ok' | 'hurt' | 'bad' | 'out' | 'dead'; a: string; w?: string; x?: number; y?: number }

/** The list on a crew monitor: only what each uniform is set to send, under the name on the card they carry. */
export function readings(w: World): Reading[] {
  const out: Reading[] = []; for (const e of w.crew()) {
    const b = e.body!, suit = w.get(b.slots.jumpsuit); if (!suit) continue; const mode = sensorOf(w, suit), area = w.areaAt(e.x, e.y); if (!mode) continue;
    const id = w.get(b.slots.id), card = id?.def.idCard ? id : id?.items?.map((i) => w.get(i)!).find((i) => i?.def.idCard), st = b.life.state, hurt = wounds(e);
    const s = st === IS_DEAD ? 'dead' : mode < 2 ? 'alive' : st === IN_CRIT ? 'out' : hurt >= 60 ? 'bad' : hurt >= 20 ? 'hurt' : 'ok';
    out.push({ n: card?.idName || 'Unknown', j: card?.idJob ? (JOB[card.idJob]?.name ?? card.idJob) : 'No card', s, a: mode === 3 ? area?.id ?? 'space' : '', ...(mode === 3 && { w: area?.name ?? 'Outside', x: Math.floor(e.x), y: Math.floor(e.y) }) });
  }
  const rank = { dead: 0, out: 1, bad: 2, hurt: 3, ok: 4, alive: 4 }; return out.sort((a, b) => rank[a.s] - rank[b.s] || a.n.localeCompare(b.n));
}
/** Somebody else's, while going through their pockets. */
export function setSensors(w: World, a: Ent, t: Ent, n: number): boolean {
  const suit = w.get(t.body!.slots.jumpsuit); if (!suit || sensorLocked(suit) || sensorOf(w, suit) === n) return false;
  return begin(w, a, 'Setting their sensors', data.time, () => { if (suit.holder !== t.id || Math.hypot(t.x - a.x, t.y - a.y) > 2) return; suit.sensor = n; w.tell(a.id, `Their sensors: ${SENSOR[n].toLowerCase()}.`); if (!t.body!.life.state) w.tell(t.id, `${w.nameOf(a)} did something to your uniform.`, 'warn'); w.log(a.id, `set ${t.body!.name}'s sensors`); }, t.id);
}
