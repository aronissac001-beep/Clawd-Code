// A whole shift with no people in it, and a report on how the crew managed.
// node tests/soak.ts [minutes] [seed] [chat] [name-or-job to follow]    STATION=starter for the small one
import { pathToFileURL } from 'node:url';
import { file, room } from './helpers.ts';
import { finish, readDraft } from '../sim/station.ts';
import { wounds } from '../sim/life.ts';

export interface Report { minutes: number; msPerTick: number; worst: number; lit: number; smes: number; deaths: string[]; did: Record<string, number>; crashes: string[]; stuck: string[]; idle: string[]; lines: number; repeats: number; goals: Record<string, number>; failed: Record<string, number>; hungry: number; thirsty: number; untreated: number }
export function shift(minutes: number, seed: number, o: { chat?: boolean; follow?: string; plots?: boolean; station?: string; each?: (r: ReturnType<typeof room>, tick: number) => void } = {}): Report {
  const r = room({ seed, solo: true }, o.station ? finish(readDraft(file(o.station))).map : undefined), w = r.w; (r as any).sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] }); Object.defineProperty(r, 'connected', { get: () => 1 }); if (!o.plots) { w.round!.picked = true; w.round!.story.force = 'calm'; w.round!.story.next = 1e9; w.round!.events.next = w.round!.events.rocks = 1e9; } // work only: no traitors and no accidents
  const out: Report = { minutes, msPerTick: 0, worst: 0, lit: 0, smes: 0, deaths: [], did: {}, crashes: [], stuck: [], idle: [], lines: 0, repeats: 0, goals: {}, failed: {}, hungry: 0, thirsty: 0, untreated: 0 };
  const said: string[] = [], dead = new Set<number>(), at = new Map<number, { x: number; y: number; since: number }>(), last = new Map<number, string>(); let spent = 0; const lights = [...w.ents.values()].filter((e) => /light/i.test(e.p) && !e.def.item && e.def.light && !e.broken);
  const speech = (r as any).speech.bind(r); (r as any).speech = (h: any, ...rest: any[]) => { if (h.k === 'say') { said.push(h.text.toLowerCase()); out.lines++; } if (o.chat) console.log(`${stamp(w.tick)} ${h.k === 'say' ? `[${h.ch}] ${h.name}: ` : `* ${h.name} `}${h.text}`); speech(h, ...rest); };
  for (const m of r.crewMinds) { const k = m.mind as any, fin = k.finish.bind(k); k.finish = (ok: boolean) => { const g = k.goal; if (!ok && g) { const n = `${g.name.replace(/ (in|to|from) .*/, '')} < ${k.fell} [${k.why}] ${k.now - k.toastAt < 3 ? k.toast : ''}`; out.failed[n] = (out.failed[n] ?? 0) + 1; if (o.follow === m.job || o.follow === m.name) console.log(`${stamp(w.tick)}    failed: ${n} at ${k.f.x.toFixed(1)},${k.f.y.toFixed(1)}`); } fin(ok); }; }
  for (let t = 0; t < minutes * 1200; t++) {
    const a = performance.now(); try { r.tick(); } catch (e) { out.crashes.push(String((e as Error).stack).split('\n').slice(0, 4).join(' | ')); if (out.crashes.length > 12) break; } const d = performance.now() - a; spent += d; if (t > 200) out.worst = Math.max(out.worst, d); o.each?.(r, t);
    if (t % 20) continue;
    for (const m of r.crewMinds) {
      const e = w.get(m.id); if (!e?.body) continue; const l = e.body.life, g = m.mind.goal?.name ?? '';
      if (l.state === 2) { if (!dead.has(m.id)) { dead.add(m.id); out.deaths.push(`${stamp(t)} ${m.name} (${m.job}) by ${l.by || Object.entries(l.dmg).sort((x, y) => y[1] - x[1])[0]?.[0]} at ${w.areaAt?.(e.x, e.y)?.id ?? `${e.x | 0},${e.y | 0}`} doing ${last.get(m.id)}`); } continue; } dead.delete(m.id);
      if (g !== last.get(m.id)) { if (g) out.goals[g.replace(/ (in|to|from) .*/, '')] = (out.goals[g.replace(/ (in|to|from) .*/, '')] ?? 0) + 1; if (o.follow && (m.job === o.follow || m.name === o.follow)) console.log(`${stamp(t)} ${m.name} -> ${g || '(nothing)'} | ${m.mind.log.at(-1)?.why ?? ''} | at ${m.mind.area} | ${m.mind.toast}`); if (g) last.set(m.id, g); }
      if (m.job === 'StationAi') continue; /* it has nothing to walk with */ const p = at.get(m.id); if (!p || Math.hypot(p.x - e.x, p.y - e.y) > 0.5) at.set(m.id, { x: e.x, y: e.y, since: t }); else if (t - p.since === (/^(host|attend|sitin)$/.test(m.mind.goal?.id ?? '') ? 12000 : 2400)) /* a card table is a fine place to sit, but not for ten minutes */ out.stuck.push(`${stamp(t)} ${m.name} (${m.job}) at ${e.x.toFixed(1)},${e.y.toFixed(1)} ${m.mind.area}: ${m.mind.goal?.name ?? 'no goal'} > ${m.mind.steps.at(-1) ?? ''} [${m.mind.why}]`);
    }
  }
  for (const m of r.crewMinds) { for (const d of m.mind.done) out.did[d.act] = (out.did[d.act] ?? 0) + 1; const e = w.get(m.id); if (!e?.body || e.body.life.state === 2) continue; const a = e.body.life.alerts; if (a.includes('starving')) out.hungry++; if (a.includes('parched')) out.thirsty++; if (wounds(e) > 25) out.untreated++; }
  const smes = [...w.ents.values()].filter((e) => /^SMES/.test(e.p) && e.def.battery); out.smes = Math.round(smes.reduce((n, e) => n + e.charge! / e.def.battery!.max, 0) / smes.length * 100); out.lit = Math.round(lights.filter((e) => e.powered !== false).length / lights.length * 100);
  out.repeats = said.length - new Set(said).size; out.msPerTick = Math.round(spent / (minutes * 1200) * 1000) / 1000; out.worst = Math.round(out.worst * 10) / 10; return out;
}
function stamp(t: number) { return `${String(Math.floor(t / 1200)).padStart(2, '0')}:${String(Math.floor(t / 20) % 60).padStart(2, '0')}`; }
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const [, , m = '30', s = '1', c = '', f = ''] = process.argv; const r = shift(+m, +s, { chat: c === 'chat', follow: f, station: process.env.STATION }); const { goals, ...rest } = r; console.log(JSON.stringify(rest, null, 1)); console.log(Object.entries(goals).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v}x ${k}`).join(', ')); }
