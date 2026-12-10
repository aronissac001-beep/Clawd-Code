# C10.1 balance pass (EMBERCROWN-CITY.md 12.11)

Date 2026-12-10, branch claude/vibrant-ride-japlke, base e420882 (v0.5.10 + WIP). SHIP FAST scope (owner): 300-day
soaks on 3 seeds at the main difficulty (Warden) and size (Standard), one Hard set and one Huge run, instead of the
plan's 600 days x 5 seeds x 4 difficulties x 3 sizes.

## What was run

| Run | Command | Wall time |
|---|---|---|
| Arrivals soak | `node tools/arrivals-report.mjs --seeds=1-3 --days=300 --difficulties=warden,hard --jobs=4 --out=tools/out/c10-arrivals.json` | 58 min, 6 runs |
| City type soak | scratch driver (bot v4 + tavern, politics and city policies on a realm hold under the arrivals rules, gv 2), 250 days, one targeted type per run (colonybot.mjs CITY_BUILD), Warden, Standard; plus one Huge, untargeted | 13-24 min a run |
| City bot | `node tools/citybot.mjs --days=60` (3 districts, switches, drift checks) | see below |

## Arrivals: survival bands (R2 targets)

| Difficulty | Standing at day 300 | Alive day 120 | Alive day 300 | Civ hosts | First host day | Budget median (before levy) | Levy-capped |
|---|---|---|---|---|---|---|---|
| Warden | 3/3 | 19, 17, 16 | 18, 16, 17 | 38 (raids) | -, 141.5, 141 | 192 (236) | 19/38 |
| Hard | 2/3 | 19, 10, 16 | 18, 9, 0 | 67 (48 raids, 19 sieges) | 81, 81.5, 89 | 80 (337) | 57/67 |

Death causes over 300 days. Warden: taint 33, starvation 9, wounds 8. Hard: wounds (bleeding, stab, cut, bite, burn) 65,
taint 21, starvation 8. On Warden the hold dies from the inside (mood breaks and food), not from hosts; on Hard the
hosts kill (the fallen seed 3 lost 14 to stab wounds in a siege).

Oracle rows: 0 hosts with no path (105 hosts); no Hollow horde and no omen; every run clean; budget tracks known wealth
rho 0.703 over all hosts (Warden 0.816; Hard 0.496, because the levy, a world fact, set 57 of 67 Hard budgets; before
the levy the rho is 0.861). The w7.json survival row cannot run here (no tools/out/w7.json on this machine).

Survival bands, set as the R2 targets for later soaks (300 days, Standard; the unmeasured rows are extrapolated from
the hostPct and thrPct ladder and must be confirmed by the full C10 soak):

| Difficulty | Holds standing at day 300 | Mean alive at day 300 | Measured |
|---|---|---|---|
| Hearthkeeper | 100 % | >= 16 | no |
| Warden | 100 % | >= 14 | yes: 3/3, mean 17.0 |
| Steadfast | >= 80 % | >= 10 | no |
| Hard | >= 50 % | >= 6 | yes: 2/3, mean 9.0 |

No change to `js/data/arrivals.js` DIFFICULTY: both measured rows sit inside their bands.

## City types

| Run (seed, target) | Alive d120 / d250 (peak, ever) | Types held (first day) | Target score at end | Best other |
|---|---|---|---|---|
| 1 bulwark | 16 / 9 (19, 33) | breadhold (110) | 19 | breadhold 29 |
| 2 lanternhold | 17 / 7 (18, 30) | lanternhold (130) | 33 (42 while held) | breadhold 25 |
| 3 breadhold | 20 / 7 (20, 21) | breadhold (70) | 36 (45 while held) | chartertown 12 |
| 1 shrinehold | 4 / 12 (12, 20) | none | 28 | havenhold 26 |
| 2 fairstead | 14 / 13 (20, 37) | none | 22 | breadhold 34 |
| 3 chartertown | 20 / 9 (20, 21) | none | 17 | breadhold 37 |
| 1 havenhold | 8 / 6 (18, 23) | none | 32 (threshold 36) | breadhold 28 |
| 2 Huge (192), none | 20 / 20 (20, 22) | none | - | breadhold 32 |

Data change kept from the C10.1 WIP (js/data/city/citytypes.js): RULES.leadPct 130 -> 120; Bulwark weights renown 20 -> 15
(built 45); Breadhold built 40 -> 50, renown 20 -> 5, place 15 -> 20; Lanternhold built 45, people 25, law 15, renown 10;
Havenhold threshold 40 -> 36. Why: 'growing' and 'arms' renown are known by nearly every hold by day 100, so Breadhold
sat near its threshold everywhere and, with a 1.3 lead, blocked the type a hold was built for. Measured now: the
Lanternhold hold held Lanternhold from day 130 (Breadhold 25 there); Breadhold no longer passes 40 in a hold not built
for food (29-37), though at 37 on the Charter Town seed it stays the nearest type of an unfocused hold.

Oracle "every city type reached by some seed": NOT met in this short soak: 2 of 9 reached (Breadhold, Lanternhold;
Bulwark, Lanternhold and Breadhold in the c5 gate's 300-day legacy runs). The misses are not the type rows: every hold
that missed lost most of its people between day 120 and 250 (31, 8, 27, 12 and 17 deaths) and its builder stalled
(Bulwark built 4 of its 12 towers, Shrinehold 1 of its 4 shrines, Fairstead never built its treasury or counting house). The type data is not
retuned further on these numbers.

## Findings for other owners

0. Huge (192 x 192 x 20), seed 2, Warden, 250 days, no type target: 20 alive at day 120 and 250, 2 deaths (burns), 0 civ
   hosts, no errors, 24 min wall time. The same seed on Standard with the Lanternhold policy lost 23; the untargeted
   hold neither changed laws nor built a type's rows, so the city policy's law changes and building are a suspect
   for the mood collapse below (not proven: hosts also differ).

1. Hollow-whispered breaks kill (F, js/data/needs.js and breaks.js): taint is the first cause of death at Warden (33 of
   50 deaths over 3 holds; 23 of 31 in the Bulwark type run). An extreme break (mood < 8) can be Hollow-whispered; the
   toil adds whisperTaint 25, and taint then rises taintPerDay 34 while the colonist is up, so one break kills unless
   the colonist goes to bed. A falling hold breaks, the dead grieve, more break: a cascade from 30 to 7 in 100 days.
2. Starvation at 20-37 people (G/K): 24 of 27 deaths in the Fairstead run; bot v4's food plan does not scale past 20.
3. Hard rho: the levy caps 85 % of Hard budgets at 80 points, so the C1.8 rho row reads 0.496 on Hard. By design (a
   civ sends what its sites can field); the c10 gate should read the rho before the levy (0.861) or per uncapped host.
