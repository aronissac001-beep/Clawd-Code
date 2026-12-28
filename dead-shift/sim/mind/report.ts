// What one of the crew senses, believes, wants and plans. Only the developer view loads this; public builds leave it out.
import type { Mind } from './mind.ts';

export function report(x: Mind) {
  const n = x.nature, m = x.mem;
  return {
    name: x.body.name, job: x.body.job, caretaker: x.caretaker, traits: n.trait, attitude: n.attitude, character: n.character.name, want: n.want, fear: n.fear, quirks: n.quirks.map((q) => q.name), style: n.style, mood: { name: x.mood(), stress: Math.round(x.stress), boredom: Math.round(x.bored), pride: Math.round(x.pride), anger: Math.round(x.anger), loneliness: Math.round(x.lonely) },
    senses: { area: x.area, lit: x.lit, people: x.here.map((p) => p.name), alerts: x.f?.alerts ?? [], hands: x.f?.hands.map((h) => h?.name ?? '') ?? [] }, goal: x.goal?.name ?? '', scores: x.lastGoals, plan: x.steps.slice(), route: x.route.length, last: x.log.at(-1) ?? null, blocked: x.why,
    facts: [...m.facts.values()].sort((a, b) => b.t - a.t).slice(0, 24).map((f) => ({ k: f.k, who: f.who, what: f.what || f.s, area: f.area, age: Math.round(x.now - f.t), sure: Math.round(m.sure(f)), src: f.src, by: f.by })),
    people: [...m.people.values()].filter((o) => o.tie || o.like !== 50 || o.trust !== 50 || o.suspect).sort((a, b) => Math.abs(b.like - 50) + b.suspect - Math.abs(a.like - 50) - a.suspect).slice(0, 8).map((o) => ({ name: o.name, trust: Math.round(o.trust), like: Math.round(o.like), fear: Math.round(o.fear), suspect: Math.round(o.suspect), skill: Math.round(o.skill), debt: Math.round(o.debt), tie: o.tie })),
  };
}
