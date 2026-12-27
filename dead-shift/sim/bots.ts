// Who is on shift. How they think lives in sim/mind; how they perceive in sim/senses.ts.
import { DEPARTMENTS } from './content.ts';
import type { Rng } from './rng.ts';

/** Jobs for a full crew, heads and key posts first, then a spread. */
export function crewJobs(slots: Record<string, number>, n: number, rng: Rng): string[] {
  const key = ['Captain', 'SecurityOfficer', 'StationEngineer', 'MedicalDoctor', 'Scientist', 'CargoTechnician', 'Bartender', 'StationAi', 'HeadOfPersonnel', 'Janitor', 'Chef', 'Botanist', 'AtmosphericTechnician', 'ChiefEngineer', 'HeadOfSecurity', 'Chemist', 'Quartermaster', 'Borg', 'ResearchDirector', 'SalvageSpecialist'];
  const pool = Object.entries(slots).filter(([j]) => j !== 'Passenger' && DEPARTMENTS).flatMap(([j, k]) => Array(k).fill(j) as string[]);
  const out: string[] = [];
  for (const j of key) if (out.length < n && pool.includes(j)) { out.push(j); pool.splice(pool.indexOf(j), 1); }
  while (out.length < n) { if (!pool.length || rng.chance(0.12)) out.push('Passenger'); else out.push(...pool.splice(rng.int(pool.length), 1)); }
  return out;
}
