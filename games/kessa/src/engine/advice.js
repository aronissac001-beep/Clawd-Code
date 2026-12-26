// ===== advice.js : the colony advisor: forecasts, problems and what to build next =====
// each item: { sev: 'bad'|'warn'|'info', id, text, at?: {x,y}, act?: { k: 'build'|'connect'|'tab'|'show', ... } }
function mainNets(G) { const L = G.buildings.find(b => b.t === 'lander'); return { pn: L ? L._pn : -1, wn: L ? L._wn : -1, L }; }
function nearestFreeDeposit(G, type, from) {
  let best = null, bd = 1e9;
  for (const d of G.deposits) { if (d.type !== type || d.amount <= 50 || !depKnown(G, d) || G.buildings.some(b => b.dep === d.id)) continue; const dd = Math.hypot(d.x - from.x, d.y - from.y); if (dd < bd) { bd = dd; best = d; } }
  return best;
}
function plannedMake(G, r) { let s = 0; for (const b of G.buildings) if (!b.built && !b.mod) { const d = BUILDINGS[b.t]; if (d.make && d.make[r]) s += d.make[r]; } return s; }
function freeDome(G, slots) { for (const b of G.buildings) if (!b.mod && b.built && BUILDINGS[b.t].dome && domeFree(G, b) >= slots) return b; return null; }
function lifeTotals(G) {
  const o = { w: { prod: 0, dem: 0, sto: 0 }, o: { prod: 0, dem: 0, sto: 0 } };
  if (G._wnets) for (const n of G._wnets.values()) for (const k of ['w', 'o']) { o[k].prod += Math.max(0, n[k].prod); o[k].dem += n[k].dem; o[k].sto += n[k].sto; }
  return o;
}
// expected daily solar/wind/other output, the dark-hours deficit, and battery capacity
function powerBudget(G) {
  let daily = 0, steady = 0, demand = 0, cap = 0, planned = 0, dailyWip = 0, capWip = 0;
  const sunAvg = 0.37 * 24, perSolar = BUILDINGS.solar.gen.amt * sunAvg * (1 + M(G, 'solar'));
  for (const b of G.buildings) {
    if (!b.on || b.broken) continue; const d = def(b);
    // sites under construction are counted apart: they do not make power yet, but they do not have to be ordered twice
    if (!b.built) { if (d.gen || d.battery) { planned++; if (d.gen) dailyWip += d.gen.kind === 'solar' ? d.gen.amt * sunAvg * (1 + M(G, 'solar')) : d.gen.amt * 24 * (d.gen.kind === 'wind' ? 1.4 : 0.5); if (d.battery) capWip += d.battery * (1 + M(G, 'battery')); } continue; }
    if (d.gen) { if (d.gen.kind === 'solar') daily += d.gen.amt * sunAvg * (1 + M(G, 'solar')); else if (d.gen.kind === 'fuel') { if (G.res.fuel > 5) { daily += d.gen.amt * 24 * 0.5; steady += d.gen.amt * 0.5; } } else { const a = d.gen.kind === 'wind' ? d.gen.amt * 1.4 : d.gen.amt * 0.9; daily += a * 24; steady += a; } }
    if (d.make && d.make.power) { daily += d.make.power * 24; steady += d.make.power; }
    if (d.battery) cap += d.battery * (1 + M(G, 'battery'));
    if (d.use && d.use.power) demand += d.use.power * (d.jobs && !d.auto ? 0.8 : 1) * (1 + M(G, 'powerUse'));
  }
  return { daily, demand, cap, night: Math.max(0, demand - steady) * 11, perSolar, planned, dailyWip, capWip };
}
// what to build for more power right now (null if the sites under construction will do)
function powerFix(G) {
  const pb = powerBudget(G);
  if (pb.daily + pb.dailyWip < pb.demand * 24 * 1.05) return { type: 'solar', n: Math.max(1, Math.ceil((pb.demand * 24 * 1.15 - pb.daily - pb.dailyWip) / pb.perSolar)) };
  if (pb.night > (pb.cap + pb.capWip) * 0.95) return { type: 'battery', n: Math.max(1, Math.ceil((pb.night * 1.1 - pb.cap - pb.capWip) / 60)) };
  return null;
}
// ---- food: what people eat a sol, what the farms make, and what they could make with every open shift staffed ----
// `extra` people (an ark being filled) and arks already on the way are added to `need`
function foodPlan(G, extra) {
  const per = Math.max(0.4, 1 + M(G, 'foodUse')), P = { eat: foodNeed(G), now: 0, full: 0, wip: 0, slots: 0, empty: 0, open: [], down: [], sites: [], stock: G.res.food, inbound: 0, coming: 0, eta: Infinity };
  for (const r of G.rockets) if (r.st === 'out') { for (const c of r.ark) P.inbound += eats(c) * per; const f = ((r.cargo && r.cargo.food) || 0) * CARGO.food.give.food; if (f) { P.coming += f; P.eta = Math.min(P.eta, r.t); } }
  for (const b of G.buildings) {
    const o = makesFood(b); if (!o) continue;
    const d = def(b), hour = o * prodMult(G, b), dome = b.mod ? bById(G, b.dome) : null, shifts = d.jobs ? b.shifts.filter(Boolean).length : 3;
    if (!b.built || (dome && !dome.built)) { P.wip += hour * 8 * shifts; P.sites.push(b); continue; }
    if (!b.on || b.broken) { P.down.push(b); continue; }
    P.full += hour * 8 * shifts;
    if (!d.jobs) { P.now += hour * 24; continue; }
    const n = staffSlots(G, d); let miss = 0;
    for (let k = 0; k < 3; k++) { if (!b.shifts[k]) continue; let w = 0; for (const id of b.jobs[k]) { const c = cById(G, id); if (c && !c.rest) w += workPerf(G, c, b, d); } P.now += hour * 8 * Math.min(1.5, w / n); P.slots += n; miss += n - b.jobs[k].length; }
    if (miss > 0) { P.empty += miss; P.open.push(b); }
  }
  P.need = P.eat + P.inbound + (extra || 0) * per;
  // the last sol as it really went: farms also stop without power or water
  P.fall = Math.max(P.eat - P.now, -(G.rate.food || []).reduce((a, b) => a + b, 0));
  P.left = P.fall > 0.3 ? P.stock / (P.fall * (G.ration ? 0.7 : 1)) * 24 : Infinity;
  return P;
}
// crates to order: an act the advisor's button puts straight into the next rocket's cargo
function orderAct(cargo, label) { return { k: 'order', cargo, label }; }
const crates = (k, amt) => Math.max(1, Math.ceil(amt / CARGO[k].give[k]));
// the material that keeps planned sites from starting: the reserve does not count as missing
function missingFor(G, sites) {
  const need = {}; for (const b of sites) { if (b.paid) continue; const c = costOf(G, b.t, b.mod); for (const k in c) if (k !== 'funds') need[k] = (need[k] || 0) + c[k]; }
  let worst = null; for (const k in need) { const lack = need[k] - G.res[k]; if (lack > 0.01 && CARGO[k] && (!worst || lack / need[k] > worst.lack / need[worst.k])) worst = { k, lack, need: need[k] }; }
  return worst;
}
function foodAdvice(G) {
  const P = foodPlan(G), out = []; if (!P.eat) return out;
  const travel = travelTime(G), n0 = Math.round, days = P.left / 24;
  // running out before a rocket ordered later could land: order now
  const price = cargoPrice(G, 'food'), want = Math.max(2, crates('food', Math.max(P.fall, P.eat * 0.4) * 6)), most = Math.floor(rocketCap(G) / CARGO.food.w), nc = Math.min(want, most);
  if (P.left < travel + 24 && P.stock >= 1 && !(P.coming && P.eta <= P.left)) out.push({ sev: 'bad', id: 'foodorder', text: 'Food runs out in about ' + hoursText(P.left) + ' and a rocket takes ' + travel + ' h' + (P.coming ? '. The food on the way arrives too late: ration until it lands.' : '. Order ' + nc + ' food crates now (' + nc * price + ' funding).'), act: P.coming ? { k: 'crisis', what: 'ration', label: 'Ration' } : { k: 'food', crates: nc } });
  if (P.fall < 0.5 || days > 10) return out;
  const sev = days < 2 && !P.coming ? 'bad' : 'warn', aim = P.eat + P.inbound, gap = P.eat - P.now;
  const head = 'Food: people eat about ' + n0(P.eat) + ' a sol and the farms make ' + n0(gap > 0.5 ? P.now : Math.max(0, P.eat - P.fall)) + '. ' + n0(P.stock) + ' left, about ' + hoursText(P.left) + (P.coming ? ', and ' + P.coming + ' more on the way' : '') + '. ';
  const say = (text, act, extra) => out.push(Object.assign({ sev, id: 'food', text: head + text }, act ? { act } : {}, extra || {}));
  const at = b => { const c = center(b.mod ? bById(G, b.dome) : b); return { at: { x: c.x, y: c.y } }; };
  if (P.down.length) {
    const o = outOfReach(G), far = o.list.filter(q => P.down.includes(q.b)), brk = P.down.some(b => b.broken);
    say(plural(P.down.length, 'farm is', 'farms are') + (brk ? ' broken' : ' switched off') + (far.length ? ' and no drone can get there to repair it.' : brk ? '. Drones will repair ' + (P.down.length > 1 ? 'them' : 'it') + '; order food if it takes long.' : ': turn ' + (P.down.length > 1 ? 'them' : 'it') + ' on again.'), far.length ? reachAct(G, Object.assign(o, { list: far })) : null, at(P.down[0]));
    return out;
  }
  if (gap <= 0.5) {
    // staffed well enough, yet the last sol fell short: the farms stood still
    if (days < 6) { const f = powerFix(G), dry = P.sites.length === 0 && G.sol && (G.sol.short.water || 0) > 0; say('The farms are staffed but stood still for part of the last sol: they need ' + (dry ? 'water' : 'power') + ' through both day shifts.', !dry && f ? { k: 'build', type: f.type } : null); }
    return out;
  }
  if (P.empty > 0 && P.full >= P.eat * 0.95) {
    // Normal farms are staffed on their own once the stores are down to five sols: only Low priority or missing people stop that
    const low = P.open.filter(b => b.prio < 1);
    if (low.length) say(P.empty + ' of ' + P.slots + ' farm jobs are empty because the farms have Low priority.', { k: 'prio', ids: low.map(b => b.id), label: 'Farms first' });
    else if (days < 5) say(P.empty + ' of ' + P.slots + ' farm jobs are empty: too few adults live within reach of the farms. Order food until more people can work there.', P.coming ? null : { k: 'food', crates: nc });
    return out;
  }
  if (P.full + P.wip >= aim * 0.95) {
    const lack = missingFor(G, P.sites), wait = P.sites.filter(b => !b.paid && b.prio < 2);
    if (lack) say(plural(P.sites.length, 'farm is', 'farms are') + ' planned but ' + RES[lack.k].name.toLowerCase() + ' are missing: order ' + plural(crates(lack.k, lack.lack), 'crate', 'crates') + '.', orderAct({ [lack.k]: crates(lack.k, lack.lack) }, 'Order ' + RES[lack.k].name.toLowerCase()));
    else say(plural(P.sites.length, 'farm', 'farms') + ' under construction will cover it' + (wait.length ? '. High priority lets the drones start before anything else.' : '.'), wait.length ? { k: 'prio', ids: wait.map(b => b.id), label: 'Build farms first' } : null);
    return out;
  }
  // not enough farms: say how many, and what one of them brings
  const fd = freeDome(G, 1), type = fd ? 'hydro' : 'greenhouse', unit = (fd ? MODULES.hydro : BUILDINGS.greenhouse).prod.out.food * 16 * prodMult(G, { t: type });
  const more = Math.max(1, Math.ceil((aim * 1.05 - P.full - P.wip) / unit)), cost = costOf(G, type, !!fd), lack = Object.keys(cost).find(k => CARGO[k] && G.res[k] < cost[k]);
  const name = fd ? 'Hydroponics' : more > 1 ? 'Greenhouses' : 'Greenhouse';
  if (lack) say('You need ' + more + ' more ' + name + ' (about ' + n0(unit) + ' food a sol each), but ' + RES[lack].name.toLowerCase() + ' are missing: order ' + plural(crates(lack, cost[lack] * more - G.res[lack]), 'crate', 'crates') + '.', orderAct({ [lack]: crates(lack, cost[lack] * more - G.res[lack]) }, 'Order ' + RES[lack].name.toLowerCase()));
  else say((fd ? 'Add ' : 'Build ') + more + ' more ' + name + ': each makes about ' + n0(unit) + ' food a sol with ' + (fd ? MODULES.hydro : BUILDINGS.greenhouse).jobs * 2 + ' workers.', fd ? { k: 'module', dome: fd.id, type: 'hydro' } : { k: 'build', type: 'greenhouse', nearDome: true });
  return out;
}
// building sites and planned cable, pipe or rail that no drone can reach, and how to reach them: send the Drone Crawler,
// or build a hub at the edge of the drones' range when the crawler is busy with another place
function outOfReach(G) {
  // a hub without drones reaches nothing
  const all = hubsOf(G), hubs = all.filter(h => h.n > 0), empty = all.filter(h => !(h.n > 0)), n = MAP_N, sites = [], lines = [], worn = [];
  for (const v of G.vehicles) if (v.t === 'crawler' && v.path.length) { const e = v.path[v.path.length - 1]; hubs.push({ src: v, x: (e.x === undefined ? e[0] : e.x) + 0.5, y: (e.y === undefined ? e[1] : e.y) + 0.5, r: VEHICLES.crawler.hub.radius + Math.floor(M(G, 'hubRange') / 2) }); }
  const by = (x, y, skip) => hubs.some(h => h.src !== skip && cheb(h.x, h.y, x, y) <= h.r + 0.5), crawler = G.vehicles.find(v => v.t === 'crawler');
  let held = 0;
  const see = (x, y, into, q) => { if (!by(x, y)) into.push(q); else if (crawler && !by(x, y, crawler)) held++; };
  for (const b of G.buildings) { if (b.mod) continue; const c = center(b); if (!b.built) see(c.x, c.y, sites, { b, x: c.x, y: c.y }); else if (BUILDINGS[b.t].maint && (b.broken || b.wear >= 65)) see(c.x, c.y, worn, { b, x: c.x, y: c.y }); }
  for (const kind of ['cable', 'pipe', 'rail']) { const L = G[kind]; for (let i = 0; i < L.length; i++) if (L[i] === 3) see(i % n + 0.5, ((i / n) | 0) + 0.5, lines, { x: i % n, y: (i / n) | 0, kind }); }
  // what keeps people alive comes first, then lines and repairs, then other sites
  const vital = q => ['life', 'power'].includes(BUILDINGS[q.b.t].cat) || makesFood(q.b) || BUILDINGS[q.b.t].dome;
  const list = [...sites.filter(vital), ...worn.filter(vital), ...lines, ...worn.filter(q => !vital(q)), ...sites.filter(q => !vital(q))];
  return { list, sites, lines, worn, crawler, held, empty };
}
function dronesComing(G) { return G.rockets.reduce((s, r) => s + (r.st === 'out' && r.cargo && r.cargo.drone || 0), 0); }
function reachAct(G, o) {
  const t = o.list[0]; if (!t) return null;
  if (o.empty.some(h => cheb(h.x, h.y, t.x, t.y) <= h.r + 0.5)) return dronesComing(G) ? null : orderAct({ drone: 3 }, 'Order 3 drones');
  if (o.crawler && !o.held && !(t.b && t.b.built)) return t.b ? { k: 'crawler', id: t.b.id } : { k: 'crawler', to: { x: t.x, y: t.y } };
  return G.buildings.some(b => b.t === 'hub' && !b.built) ? null : { k: 'build', type: 'hub', at: { x: t.x, y: t.y } };
}
// why oxygen or water is short, and what helps: more machines are no use while the ones there are stand still
const LIFE_MAKERS = { oxygen: ['airsynth', 'algae'], water: ['icedrill', 'condenser', 'reclaimer'] };
function lifeCause(G, res) {
  const T = lifeTotals(G)[res === 'oxygen' ? 'o' : 'w'], bonus = 1 + (res === 'oxygen' ? M(G, 'oxygen') : 0), out = v => ((BUILDINGS[v.t].make || {})[res] || 0) * bonus;
  const { pn, wn } = mainNets(G); let pot = 0, downPot = 0, offPot = 0; const dark = [], down = [], off = [];
  for (const b of G.buildings) {
    if (!b.built || b.mod || !LIFE_MAKERS[res].includes(b.t)) continue;
    if (b.t === 'icedrill') { const dp = G.deposits[b.dep]; if (!dp || dp.amount <= 0) continue; }
    if (!b.on || b.broken) { down.push(b); downPot += out(b); continue; }
    if (b._wn !== wn || (b._pn !== pn && BUILDINGS[b.t].use)) { off.push(b); offPot += out(b); continue; }
    pot += out(b); if (b._pf !== undefined && b._pf < 0.6) dark.push(b);
  }
  const at = b => ({ x: b.x + b.s / 2, y: b.y + b.s / 2 }), names = l => (l.length > 1 ? l.length + ' of your ' + (res === 'oxygen' ? 'air' : 'water') + ' machines' : 'The ' + BUILDINGS[l[0].t].name);
  if (dark.length && pot >= T.dem) {
    const f = powerFix(G), n = f && f.n;
    return { text: names(dark) + (dark.length > 1 ? ' stand' : ' stands') + ' without power, so more of them would not help. ' + (f ? 'Build ' + (f.type === 'solar' ? plural(n, 'more Solar Array', 'more Solar Arrays') : plural(n, 'more Battery Bank', 'more Battery Banks')) + '.' : powerBudget(G).planned ? 'The power sites under construction will help; switch off factories until then.' : 'On average you make enough, so this is a gap in a storm or a long night: a Wind Mast keeps running, and switching off factories helps now.'), act: f ? { k: 'build', type: f.type } : powerBudget(G).planned ? null : { k: 'build', type: 'wind' } };
  }
  if (off.length && pot < T.dem && pot + offPot >= T.dem) {
    const o = outOfReach(G), act = o.lines.length ? reachAct(G, Object.assign(o, { list: o.lines })) : [...G.cable, ...G.pipe].includes(3) ? null : { k: 'connect', id: off[0].id };
    return { text: names(off) + (off.length > 1 ? ' are' : ' is') + ' not connected to the base. ' + (o.lines.length ? 'The planned cable and pipe run where no drone can reach: ' + (act && act.k === 'crawler' ? 'send the Drone Crawler there.' : act && act.k === 'order' ? 'the hub there has no drones.' : 'a Drone Hub on that side reaches them.') : act ? 'Plan cable and pipe to it.' : 'Drones are laying the cable and pipe.'), act, at: at(off[0]) };
  }
  if (down.length && pot + downPot >= T.dem) { const b = down[0], r = BUILDINGS[b.t].maint; return { text: names(down) + (down.length > 1 ? ' are' : ' is') + (b.broken ? ' broken. ' + (G.res[r] < 2 ? 'The repair needs ' + RES[r].name.toLowerCase() + '.' : 'Drones will repair it: make sure there are enough of them in range.') : ' switched off: turn it on.'), act: b.broken && G.res[r] < 2 ? orderAct({ [r]: 1 }, 'Order ' + RES[r].name.toLowerCase()) : null, at: at(b) }; }
  return null;
}
// drones that cannot keep up: worn or broken buildings pile up although the materials are there
function droneBacklog(G) {
  const hubs = hubsOf(G); let wait = 0, all = 0;
  for (const b of G.buildings) { if (!b.built || b.mod || !BUILDINGS[b.t].maint) continue; all++; if ((b.broken || b.wear >= 80) && !b._need && G.res[BUILDINGS[b.t].maint] >= 2) { const c = center(b); if (hubs.some(h => cheb(h.x, h.y, c.x, c.y) <= h.r + 0.5)) wait++; } }
  return { wait, all, drones: hubs.reduce((s, h) => s + h.n, 0), coming: dronesComing(G) };
}
// immediate dangers to people: domes failing now, starvation, falling health; each with a cause and time left
function dangers(G) {
  const out = [], info = G._domes || domeInfo(G), groups = new Map();
  for (const I of info.values()) {
    if (!I.res.length) continue;
    const b = I.b, name = BUILDINGS[b.t].name, at = { x: b.x + b.s / 2, y: b.y + b.s / 2 };
    if (!b.built || !I.ok) { out.push({ id: 'dome-' + b.id, text: I.res.length + ' colonists live in an unfinished or broken ' + name + ' and are losing health.', extra: { at } }); continue; }
    const minH = Math.min(...I.res.map(c => c.health));
    const lack = [];
    if (b._of !== undefined && b._of < 0.99) lack.push(['oxygen', 'airsynth', 4.5 * (1 - b._of)]);
    if (b._wf !== undefined && b._wf < 0.99) lack.push(['water', 'icedrill', 1.6 * (1 - b._wf)]);
    if (b._pf !== undefined && b._pf < 0.5) lack.push(['power', 'battery', 0.4]);
    if (!lack.length) continue;
    const loss = lack.reduce((s, l) => s + l[2], 0), hrs = minH / Math.max(0.1, loss), key = lack.map(l => l[0]).join(' and ');
    const g = groups.get(key) || { domes: 0, res: 0, hrs: 1e9, at, lack }; g.domes++; g.res += I.res.length; if (hrs < g.hrs) { g.hrs = hrs; g.at = at; } groups.set(key, g);
  }
  for (const [key, g] of groups) {
    const k0 = g.lack[0][0], offT = { oxygen: ['airsynth', 'algae'], water: ['icedrill', 'condenser', 'reclaimer'], power: ['solar', 'wind', 'fuelgen', 'battery', 'thinfilm', 'reactor'] }[k0];
    const down = G.buildings.filter(x => x.built && offT.includes(x.t) && (!x.on || x.broken)).length;
    const fix = (down ? down + ' ' + (k0 === 'oxygen' ? 'air' : k0 === 'water' ? 'water' : 'power') + ' building' + (down > 1 ? 's are' : ' is') + ' switched off or broken. ' : '') + (k0 === 'oxygen' ? 'Restore or build Air Synthesizers, or move people to a dome with air.' : k0 === 'water' ? 'Restore water production on the domes\' pipe network.' : 'Add power or batteries for the domes.');
    const cause = k0 === 'power' ? null : lifeCause(G, k0), pf = k0 === 'power' || cause ? null : { k: 'build', type: k0 === 'oxygen' ? 'airsynth' : 'icedrill' }, pw = k0 === 'power' ? powerFix(G) : null;
    out.push({ id: 'dome-' + key, text: (g.domes > 1 ? g.domes + ' domes are' : 'A dome is') + ' short of ' + key + ' right now: ' + g.res + ' residents could die in about ' + hoursText(g.hrs) + '. ' + (cause ? cause.text : fix), extra: Object.assign({ at: g.at }, cause ? (cause.act ? { act: cause.act } : {}) : pw ? { act: { k: 'build', type: pw.type } } : pf ? { act: pf } : {}) });
  }
  const pop = G.colonists.length;
  if (pop && G.res.food < 1) out.push({ id: 'starving', text: 'Food has run out: ' + (pop === 1 ? '1 colonist is' : pop + ' colonists are') + ' starving. ' + (G.rockets.some(r => r.st === 'out' && r.cargo && r.cargo.food) ? 'Food is on the way: lands in ' + Math.min(...G.rockets.filter(r => r.st === 'out' && r.cargo && r.cargo.food).map(r => r.t)) + ' h.' : 'Order food by rocket and get farms staffed.'), extra: { act: { k: 'food' } } });
  const sick = G.colonists.filter(c => c.health < 70);
  if (sick.length && !out.length) out.push({ id: 'sick', text: sick.length + ' colonist' + (sick.length > 1 ? 's are' : ' is') + ' in poor health (lowest ' + Math.round(Math.min(...sick.map(c => c.health))) + '). Check their dome\'s life support, food and clinic.', extra: { act: { k: 'tab', tab: 'people' } } });
  return out;
}
// hours until oxygen and water run out at today's rates, and the crises worth an emergency measure
function lifeForecast(G) {
  const T = lifeTotals(G), out = {};
  for (const k of ['o', 'w']) { const R = T[k], net = R.prod - R.dem; out[k] = { net, hrs: net < -0.01 ? R.sto / -net : Infinity, sto: R.sto }; }
  return out;
}
function emergencies(G, dz) {
  const out = [], F = lifeForecast(G), pop = G.colonists.length; if (!pop) return out;
  const airBad = dz.some(d => /oxygen/.test(d.text)) || F.o.hrs < 12, waterBad = dz.some(d => /water/.test(d.text)) || F.w.hrs < 18;
  if (airBad && !candleCheck(G).err) out.push({ sev: 'bad', id: 'em-candles', text: 'Emergency: light oxygen candles (' + (candleCheck(G).stock ? 'the lander\'s own stock, restocked every 25 sols' : CANDLE.fuel + ' fuel, ' + CANDLE.polymers + ' polymers') + '): +' + CANDLE.rate + ' oxygen an hour in every inhabited dome for ' + CANDLE.hours + ' h, time to repair or build air.', act: { k: 'crisis', what: 'candles', label: 'Light candles' } });
  else if (airBad && G.candles && G.candles.until > G.tick) out.push({ sev: 'warn', id: 'em-candles', text: 'Oxygen candles are burning: ' + (G.candles.until - G.tick) + ' h left. Fix the air before they go out.' });
  const sh = shelterOffer(G);
  if ((airBad || waterBad) && sh.ok && G.colonists.some(c => c.health < 75)) out.push({ sev: 'bad', id: 'em-shelter', text: 'Emergency: move the ' + sh.n + ' most at risk (of ' + sh.of + ' in failing domes) into the lander\'s shelter for ' + Math.round(SHELTER.hours / 24 * 10) / 10 + ' sols. They are safe there but cannot work, and their sanity falls.', act: { k: 'crisis', what: 'shelter', label: 'Shelter ' + sh.n } });
  const fp = foodPlan(G), foodLow = fp.left < travelTime(G) + 24 && !(fp.coming && fp.eta <= fp.left);
  if ((waterBad || foodLow) && !G.ration) out.push({ sev: 'warn', id: 'em-ration', text: (foodLow && !waterBad ? 'Ration food until more arrives' : 'Ration water and food') + ': domes use half the water per person and everyone eats 30% less, at a cost in sanity and comfort.', act: { k: 'crisis', what: 'ration', label: 'Ration' } });
  // at full meals the stores must last a few sols (or the farms keep up), so lifting the rations does not bring them straight back
  if (G.ration && !waterBad && (fp.now >= fp.eat ? fp.stock > fp.eat : fp.stock + fp.coming > (fp.eat - fp.now) * 5)) out.push({ sev: 'warn', id: 'em-unration', text: 'Rationing is still on, but water and food look safe now. Lift it: it costs sanity and comfort every hour.', act: { k: 'crisis', what: 'unration', label: 'Lift rationing' } });
  // out of upkeep materials and unable to buy them: the emergency drop
  const upk = upkeepPerSol(G), dry = ['parts', 'sinter', 'metals'].filter(k => G.res[k] < 5 && (upk[k] || 0) > 0.5);
  const canBuy = G.funds > 300 && G.rockets.some(r => r.st === 'home');
  const lifeRisk = G.buildings.some(b => b.built && !b.mod && (['airsynth', 'icedrill', 'condenser', 'algae', 'reclaimer'].includes(b.t) || BUILDINGS[b.t].dome) && (b.broken || b.wear >= 90));
  if (dry.length && !canBuy && lifeRisk && dropOffer(G).ok) out.push({ sev: 'bad', id: 'em-drop', text: 'Emergency: ' + dry.map(k => RES[k].name.toLowerCase()).join(' and ') + ' are gone and upkeep is failing. The sponsor can drop ' + DROP.give.parts + ' parts, ' + DROP.give.metals + ' metals and ' + DROP.give.sinter + ' sinter right now for ' + dropOffer(G).price + ' funding (into debt if need be) and some confidence.', act: { k: 'crisis', what: 'drop', label: 'Call the drop' } });
  // early warnings: worn life support with no upkeep material, and storms that will cut water
  for (const b of G.buildings) {
    if (!b.built || b.mod || b.broken || !['airsynth', 'icedrill', 'condenser', 'algae', 'reclaimer'].includes(b.t) || b.wear < 85) continue;
    const r = BUILDINGS[b.t].maint; if (G.res[r] >= 1) continue;
    const rate = WEAR_BASE * (BUILDINGS[b.t].wear || 1) * DIFFICULTY[G.cfg.difficulty].maint, hrs = (150 - b.wear) / Math.max(0.05, rate);
    out.push({ sev: hrs < 24 ? 'bad' : 'warn', id: 'wearing-' + b.id, text: 'The ' + BUILDINGS[b.t].name + ' is wearing out and there are no ' + RES[r].name.toLowerCase() + ' for its upkeep: it breaks in about ' + hoursText(hrs) + '. Get ' + RES[r].name.toLowerCase() + ' (rocket, or raise its maker to High priority).', act: orderAct({ [r]: 2 }, 'Order ' + RES[r].name.toLowerCase()) });
    break;
  }
  const dust = G.hz.upcoming.find(u => u.kind === 'dust');
  if (dust) {
    let cond = 0; for (const b of G.buildings) if (b.t === 'condenser' && b.built && b.on && !b.broken) cond += b._out || 0;
    const lossW = cond * 0.7, net = F.w.net - lossW;
    if (lossW > 0.2 && net < 0) { const hrs = F.w.sto / -net; if (hrs < (dust.dur || 30)) out.push({ sev: 'warn', id: 'storm-water', text: 'The dust storm in ' + Math.max(0, dust.at - G.tick) + ' h will cut condensers to 30%: water would fall short by ' + round1(-net) + '/h and the tanks last about ' + hoursText(hrs) + ' of the storm\'s ' + hoursText(dust.dur || 30) + '. Add Water Tanks or an Ice Drill now.', act: { k: 'build', type: 'watertank' } }); }
  }
  return out;
}
function hoursText(h) { return h > 48 ? Math.round(h / 24) + ' sols' : Math.max(1, Math.round(h)) + ' h'; }
// materials that upkeep will use per sol at the current wear rates (drones service at 65 wear)
function upkeepPerSol(G) {
  const diff = DIFFICULTY[G.cfg.difficulty].maint, mm = Math.max(0.25, 1 + M(G, 'maint')), out = {};
  for (const b of G.buildings) { if (!b.built || b.mod) continue; const d = BUILDINGS[b.t]; if (!d.maint) continue; out[d.maint] = (out[d.maint] || 0) + WEAR_BASE * (d.wear || 1) * diff * mm * (b.on ? 1 : 0.25) * 24 / 65; }
  return out;
}
// more water: the next free ice if it is near the base, otherwise condensers beside the base (they need no deposit)
const ICE_NEAR = 14;
function nearIce(G, base) { const d = nearestFreeDeposit(G, 'ice', base); return d && Math.hypot(d.x - base.x, d.y - base.y) <= ICE_NEAR ? d : null; }
function waterAct(G, base) { const d = nearIce(G, base); return d ? { k: 'build', type: 'icedrill', at: { x: d.x, y: d.y } } : { k: 'build', type: 'condenser' }; }
function waterFix(G, base, need) {
  const d = nearIce(G, base), far = nearestFreeDeposit(G, 'ice', base), n = Math.max(1, Math.ceil(need / BUILDINGS.condenser.make.water));
  return d ? 'Build an Ice Drill on the ice at ' + d.x + ',' + d.y + ', or Frost Condensers anywhere.' : 'Build ' + plural(n, 'Frost Condenser', 'Frost Condensers') + ' beside the base' + (far ? ': the next free ice, at ' + far.x + ',' + far.y + ', is far away.' : ': no free water ice is known. Survey more sectors (Layers → Survey) and research Water Reclamation.');
}
function advice(G) {
  const out = [], pop = G.colonists.length, sol = solOf(G.tick), { pn, wn, L } = mainNets(G), base = L ? center(L) : { x: 32, y: 32 };
  const add = (sev, id, text, extra) => out.push(Object.assign({ sev, id, text }, extra || {}));
  const rate = k => (G.rate[k] || []).reduce((a, b) => a + b, 0);
  // people in danger come first, read straight from domes and health (never from forecasts or plans)
  const dz = dangers(G);
  for (const d of dz) add('bad', d.id, d.text, d.extra);
  // emergency measures, offered while people are in danger (or about to be)
  for (const e of emergencies(G, dz)) add(e.sev, e.id, e.text, { act: e.act });
  // decisions and deadlines
  if (G.event) add('bad', 'event', 'A decision is waiting: ' + eventInfo(G).title + '.', { act: { k: 'event' } });
  // the wider world: offers waiting, a beacon about to fade, an idle skimmer
  if (G.world) {
    const W = G.world, beacon = W.sites.find(s => s.fades && !s.claimed && !s.exp);
    if (W.offers.length) add('info', 'trade', W.offers.length + ' trade offer' + (W.offers.length > 1 ? 's' : '') + ' from rival colonies ' + (W.offers.length > 1 ? 'are' : 'is') + ' waiting.', { act: { k: 'tab', tab: 'world', sub: 'trade' } });
    if (beacon && beacon.fades - sol <= 6) add('warn', 'beacon', 'A distress beacon on the world map fades in ' + Math.max(0, beacon.fades - sol) + ' sols: stranded people need an expedition' + (padOf(G) ? '.' : ' (build an Expedition Pad).'), { act: { k: 'tab', tab: 'world', sub: 'exp' } });
    else if (padOf(G) && padOf(G).built && skimmersFree(G) > 0 && !W.exps.length && W.sites.some(s => !s.claimed && !s.exp) && pop >= 20) add('info', 'skimmer', 'The skimmer is on its pad and ' + W.sites.filter(s => !s.claimed).length + ' remote sites are open.', { act: { k: 'tab', tab: 'world', sub: 'exp' } });
  }
  if (!G.st.everColonists && !G.rockets.some(r => r.ark.length)) { const left = DIFFICULTY[G.cfg.difficulty].patience - sol, why = arkBlock(G); add(left < 12 ? 'bad' : why ? 'info' : 'warn', 'patience', 'The sponsor expects colonists within ' + left + ' sols. ' + (why ? 'Before an ark can launch: ' + why : 'Ready: open Rockets → Ark, pick applicants and launch an ark.'), { act: why && /Living Quarters/.test(why) && freeDome(G, 1) ? { k: 'module', dome: freeDome(G, 1).id, type: 'quarters' } : { k: 'tab', tab: 'rockets' } }); }
  if (G.council) for (const k in FACTIONS) { const d = G.council.dem[k]; if (!d) continue; const left = (d.due - G.tick) / 24; add(left < 2 ? 'warn' : 'info', 'council-' + k, FACTIONS[k].name + ' (support ' + Math.round(G.council.sup[k]) + ') asks: ' + d.text + ' ' + Math.floor(demandProgress(G, d)) + ' / ' + d.need + ', ' + Math.max(0, Math.ceil(left)) + ' sols left.', { act: { k: 'tab', tab: 'people', sub: 'council' } }); }
  // Reshaping Kessa: point at the first step once it is possible
  if (techDone(G, 'hazeforge') && G.colonists.length >= 30 && !G.buildings.some(b => b.t === 'hazeforge')) add('info', 'terra-forge', 'Reshaping Kessa: a Haze Forge warms the planet and thickens the Veil. Over many sols the frost melts, lakes fill the craters and the ground turns green (Goals → Reshaping).', { act: { k: 'build', type: 'hazeforge' } });
  const C = G.contracts && G.contracts.active;
  if (C) { const left = (C.due - G.tick) / 24; add(left < 3 ? 'warn' : 'info', 'contract', 'Contract "' + C.name + '": ' + Math.floor(contractProgress(G, C)) + ' / ' + C.need + ', ' + Math.max(0, Math.ceil(left)) + ' sols left.', { act: { k: 'tab', tab: 'rockets' } }); }
  if (G.contracts && G.contracts.offer) add('info', 'offer', 'The sponsor offers a contract worth ' + G.contracts.offer.reward + ' funding.', { act: { k: 'tab', tab: 'rockets' } });
  // life support forecasts
  const T = lifeTotals(G);
  const domesLived = G.buildings.filter(b => !b.mod && BUILDINGS[b.t].dome && b.built);
  if (domesLived.length) {
    for (const [k, name, build] of [['o', 'Oxygen', 'airsynth'], ['w', 'Water', 'icedrill']]) {
      const R = T[k], net = R.prod - R.dem, wip = plannedMake(G, k === 'o' ? 'oxygen' : 'water');
      if (net < -0.01) {
        const hrs = R.sto / -net;
        let fix = k === 'o' ? 'Build an Air Synthesizer (or an Algae Reactor).' : '';
        const cause = lifeCause(G, k === 'o' ? 'oxygen' : 'water');
        if (k === 'w') fix = waterFix(G, base, -net - wip);
        if (wip > 0) fix = 'Sites under construction would add ' + round1(wip) + '/h once drones finish them' + (wip + net < 0 ? ', still not enough. ' + fix : '. Make sure they have drones and materials.');
        if (cause) { add(hrs < 36 ? 'bad' : 'warn', 'short-' + k, name + ' use exceeds production by ' + round1(-net) + '/h: tanks last ' + hoursText(hrs) + '. ' + cause.text, Object.assign({}, cause.act ? { act: cause.act } : {}, cause.at ? { at: cause.at } : {})); continue; }
        // sites that already cover the gap are not ordered twice
        if (wip + net >= 0) { add(hrs < 36 ? 'bad' : 'warn', 'short-' + k, name + ' use exceeds production by ' + round1(-net) + '/h: tanks last ' + hoursText(hrs) + '. ' + fix); continue; }
        add(hrs < 36 || wip + net < 0 ? 'bad' : 'warn', 'short-' + k, name + ' use exceeds production by ' + round1(-net) + '/h: tanks last ' + hoursText(hrs) + '. ' + fix, { act: k === 'o' ? { k: 'build', type: 'airsynth' } : waterAct(G, base) });
      } else if (R.prod > 0 && R.sto < R.dem * 6 && pop > 0) add('info', 'tank-' + k, name + ' tanks are low (' + Math.round(R.sto) + '). Add ' + (k === 'o' ? 'Air' : 'Water') + ' Tanks as a buffer for storms.', { act: { k: 'build', type: k === 'o' ? 'airtank' : 'watertank' } });
    }
  }
  // ice running out
  const onIce = new Map(); let dryPot = 0, wetPot = 0;
  for (const b of G.buildings) if (b.t === 'icedrill' && b.built && b.on) { const d = G.deposits[b.dep]; if (d && d.amount > 0) onIce.set(b.dep, (onIce.get(b.dep) || []).concat(b)); }
  // drills on the same deposit empty it together
  const iceLeft = dep => G.deposits[dep].amount / (BUILDINGS.icedrill.make.water * onIce.get(dep).length);
  for (const [dep, l] of onIce) { if (iceLeft(dep) < 7 * 24) dryPot += l.length; else wetPot += l.length; }
  const other = wetPot * BUILDINGS.icedrill.make.water + plannedMake(G, 'water') + G.buildings.reduce((s, b) => s + (b.t !== 'icedrill' && b.built && b.on && !b.broken && !b.mod && (BUILDINGS[b.t].make || {}).water || 0), 0);
  if (dryPot && other < T.w.dem * 1.1)
    for (const [dep, l] of onIce) {
      if (iceLeft(dep) >= 7 * 24) continue; const b = l[0];
      add(iceLeft(dep) < 48 ? 'bad' : 'warn', 'ice-' + b.id, (l.length > 1 ? l.length + ' Ice Drills share a deposit that' : 'An Ice Drill\'s deposit') + ' runs dry in about ' + hoursText(iceLeft(dep)) + ', and the rest of your water is not enough. ' + waterFix(G, base, T.w.dem * 1.1 - other), { act: waterAct(G, base) });
      break;
    }
  // power
  let prod = 0, dem = 0, sto = 0, cap = 0; if (G._pnets) for (const n of G._pnets.values()) { prod += n.prod; dem += n.demand; sto += n.stored; cap += n.cap; }
  const env = G._env || envNow(G);
  // a day/night energy budget: daily generation vs use, and battery size vs the night gap
  const pb = powerBudget(G);
  if (pb.demand > 0) {
    const wipTxt = pb.planned ? ' (' + pb.planned + ' power site' + (pb.planned > 1 ? 's' : '') + ' under construction)' : '', now = dem > prod + sto + 0.5;
    const need = pb.demand * 24, f = powerFix(G), fixTxt = f ? ' Build about ' + plural(f.n, 'more ' + BUILDINGS[f.type].name, 'more ' + BUILDINGS[f.type].name + 's') + (f.type === 'solar' ? ' (or Wind Masts).' : '.') : ' The sites under construction will cover it.', act = f ? { act: { k: 'build', type: f.type } } : {};
    if (pb.daily < need * 1.05) add(now ? 'bad' : f ? 'warn' : 'info', 'power', (pb.daily >= need ? 'Power is tight: you make about ' + Math.round(pb.daily) + ' a sol and use ' + Math.round(need) + wipTxt + ', under 5% to spare.' : 'Power: you use about ' + Math.round(need) + ' a sol but make only ' + Math.round(pb.daily) + wipTxt + '.') + fixTxt, act);
    else if (pb.night > pb.cap * 0.95) add(now ? 'bad' : f ? 'warn' : 'info', 'night', 'Nights need about ' + Math.round(pb.night) + ' stored power but batteries hold ' + Math.round(pb.cap) + wipTxt + '.' + fixTxt, act);
  }
  const up = G.hz.upcoming.find(u => u.kind === 'dust');
  if (up) add('warn', 'dust', 'Dust storm ' + (up.at - G.tick > 0 ? 'in ' + (up.at - G.tick) + ' h' : 'arriving now') + ': solar will collapse. Wind Masts and Fuel Generators keep running; consider turning off factories (lower their priority).', { act: { k: 'build', type: 'wind' } });
  // food
  if (pop > 0) {
    for (const f of foodAdvice(G)) out.push(f);
    // homes and jobs
    const info = G._domes || domeInfo(G), homes = [...info.values()].reduce((s, I) => s + I.cap, 0);
    const homesPlanned = G.buildings.some(b => !b.built && (b.t === 'quarters' || b.t === 'apartments' || (!b.mod && BUILDINGS[b.t].dome)));
    if (homes - pop < 3 && !homesPlanned) { const fd = freeDome(G, 1); add(homes < pop ? 'warn' : 'info', 'homes', (homes < pop ? (pop - homes === 1 ? '1 colonist has no bed.' : (pop - homes) + ' colonists have no bed.') : 'Homes are nearly full.') + (fd ? ' Add Living Quarters to a dome.' : ' Every dome is full: build a new dome.'), { act: fd ? { k: 'module', dome: fd.id, type: 'quarters' } : { k: 'build', type: 'dome_s' } }); }
    const idle = G.colonists.filter(c => canWork(c) && !c.job).length;
    if (idle >= 4) add('info', 'idle', idle + ' adults have no job. Build workplaces near their domes, open more shifts, or move them (People → Unemployed has one-tap fixes).', { act: { k: 'tab', tab: 'people', filter: 'idle' } });
    let open = 0; for (const b of G.buildings) { if (!b.built || !b.jobs || !b.on) continue; const d = def(b); for (let s2 = 0; s2 < 2; s2++) if (b.shifts[s2]) open += Math.max(0, staffSlots(G, d) - b.jobs[s2].length); }
    if (open >= 8 && idle === 0 && !arkBlock(G) && !arkCheck(G, arkSize(G)).length) add('info', 'jobs', open + ' day-shift job slots are empty. Bring more colonists by ark.', { act: { k: 'tab', tab: 'rockets' } });
  }
  // growth: what the next ark needs
  if (pop > 0 && pop < DIFFICULTY[G.cfg.difficulty].pop && G.rockets.some(r => r.st === 'home') && !G.rockets.some(r => r.st === 'out' && r.ark.length)) {
    const why = arkBlock(G), probs = why ? [why] : arkCheck(G, arkSize(G));
    const domeWip = G.buildings.some(b => !b.built && !b.mod && BUILDINGS[b.t].dome) || G.buildings.some(b => b.mod && !b.built && MODULES[b.t].housing);
    if (domeWip && probs.length && /Homes/.test(probs[0])) probs[0] = probs[0] + ' (new homes are under construction).';
    if (probs.length) { const p0 = probs[0], act = domeWip && /Homes/.test(p0) ? null : /Oxygen/.test(p0) ? { k: 'build', type: 'airsynth' } : /Water/.test(p0) ? waterAct(G, base) : /Homes|beds|Living Quarters/.test(p0) ? (freeDome(G, 1) ? { k: 'module', dome: freeDome(G, 1).id, type: 'quarters' } : { k: 'build', type: 'dome_s' }) : /Food/.test(p0) ? (/under construction/.test(p0) ? null : { k: 'build', type: 'greenhouse', nearDome: true }) : { k: 'tab', tab: 'rockets' };
      add('warn', 'nextark', 'Before the next ark of ' + arkSize(G) + ' colonists: ' + probs.join(' '), act ? { act } : {}); }
  }
  // materials: running out now, or falling fast enough to run out within a few sols (upkeep stops without them)
  const upk = upkeepPerSol(G);
  for (const k of ['parts', 'metals', 'sinter', 'polymers', 'electronics']) {
    const r = rate(k), u = upk[k] || 0, stock = G.res[k], sols = r < -0.3 ? stock / -r : Infinity;
    const empty = stock < 15 && r <= 0.5 && sol > 4 && (u > 0.3 || k === 'parts' || k === 'metals' || k === 'sinter');
    if (!empty && !(sols < 5 && u > 0.3 && sol > 4)) continue;
    const maker = { parts: 'works', metals: 'oremine', sinter: 'sinterer', polymers: 'polymer', electronics: 'foundry' }[k], has = G.buildings.some(b => b.t === maker), can = unlocked(G, maker);
    const needsCrew = maker !== 'sinterer' && !G.colonists.length;
    const head = empty ? RES[k].name + ' are running out (' + Math.floor(stock) + ' left).' : RES[k].name + ' fall by ' + round1(-r) + ' a sol: ' + Math.floor(stock) + ' left, about ' + hoursText(sols * 24) + '.';
    const domesB = G.buildings.filter(b => !b.mod && BUILDINGS[b.t].dome && b.built);
    const makers = G.buildings.filter(b => b.t === maker && b.built && b.jobs && !BUILDINGS[maker].auto && !b.broken && b.on);
    const reachable = makers.filter(b => domesB.some(d => workplaceReach(G, b, d)));
    if (!needsCrew && makers.length && !reachable.length && G.colonists.length) { add(stock < 5 || sols < 2 ? 'bad' : 'warn', 'mat-' + k, (empty ? RES[k].name + ' are running out (' + Math.floor(stock) + ' left).' : RES[k].name + ' fall by ' + round1(-r) + ' a sol: ' + Math.floor(stock) + ' left.') + ' No dome is close enough for anyone to work your ' + BUILDINGS[maker].name + ': build one within walking range of a dome.', { act: { k: 'build', type: maker, nearDome: true } }); continue; }
    const idleMakers = reachable.filter(b => !b.jobs.some(j => j.length));
    if (!needsCrew && idleMakers.length && G.colonists.length && idleMakers.every(b => b.prio >= 2)) { const nc = Math.min(4, Math.max(2, crates(k, u * 5))); add(stock < 5 || sols < 2 ? 'bad' : 'warn', 'mat-' + k, head + ' Your ' + BUILDINGS[maker].name + ' already has High priority, but everyone is busy with farms and other High priority work. Order ' + nc + ' crates, and bring more colonists.', { act: orderAct({ [k]: nc }, 'Order ' + RES[k].name.toLowerCase()) }); continue; }
    if (!needsCrew && idleMakers.length && G.colonists.length) { add(stock < 5 || sols < 2 ? 'bad' : 'warn', 'mat-' + k, (empty ? RES[k].name + ' are running out (' + Math.floor(stock) + ' left).' : RES[k].name + ' fall by ' + round1(-r) + ' a sol: ' + Math.floor(stock) + ' left.') + ' Your ' + BUILDINGS[maker].name + (idleMakers.length > 1 ? (/s$/.test(BUILDINGS[maker].name) ? ' have' : 's have') : ' has') + ' no workers: other jobs come first. Give ' + (idleMakers.length > 1 ? 'them' : 'it') + ' High priority.', { act: { k: 'prio', ids: idleMakers.map(b => b.id), label: 'High priority' } }); continue; }
    const fix = needsCrew ? 'Order ' + RES[k].name.toLowerCase() + ' by rocket: a ' + BUILDINGS[maker].name + ' needs colonists to work it.'
      : has ? 'Make sure your ' + BUILDINGS[maker].name + ' has workers, build another, or order by rocket.'
        : can ? 'Build a ' + BUILDINGS[maker].name + (k === 'sinter' ? ' on fine regolith' : '') + ', or order by rocket.' : 'Order ' + RES[k].name.toLowerCase() + ' by rocket.';
    add(stock < 5 || sols < 2 ? 'bad' : 'warn', 'mat-' + k, head + (u > 0.3 ? ' Upkeep alone needs about ' + round1(u) + ' a sol; without it buildings wear out and break.' : '') + ' ' + fix, { act: needsCrew || (has && G.funds > 200) || !can ? orderAct({ [k]: Math.min(4, Math.max(2, crates(k, u * 5))) }, 'Order ' + RES[k].name.toLowerCase()) : { k: 'build', type: maker } });
  }
  const cap2 = storageCap(G); for (const k of ['metals', 'sinter', 'food']) if (G.res[k] >= cap2 - 0.5) add('info', 'full-' + k, RES[k].name + ' storage is full: production is wasted. Build a Cargo Depot, or sell the surplus (Rockets → Exports).', { act: (G.trade.keep[k] || -1) < 0 ? { k: 'tab', tab: 'exports' } : { k: 'build', type: 'depot' } });
  // funding
  const fr = (G.st.lastStipend || 0) - (G.st.lastPayroll || 0);
  if (sol > 20 && G.funds < 400 && pop > 0) {
    const sell = Object.keys(EXPORT).filter(k => EXPORT[k].sat && (G.trade.keep[k] === undefined || G.trade.keep[k] < 0) && G.res[k] > 120).sort((a, b) => G.res[b] * exportPrice(G, b) - G.res[a] * exportPrice(G, a))[0];
    const crit = G.res.parts < 10 || G.res.metals < 15 || G.res.food < pop * 2;
    const adv = crit && G.funds < 150 && !advanceOffer(G).err;
    add('warn', 'funds', 'Funding is low (' + Math.round(G.funds) + '; stipend ' + (G.st.lastStipend || 0) + ', payroll ' + (G.st.lastPayroll || 0) + (G.loan ? ', advance repayment ' + G.loan.per : '') + ' a sol). ' + (adv ? 'Supplies are critical: the sponsor will advance ' + advanceOffer(G).amount + ' funding (Rockets → Sponsor). ' : '') + (sell ? 'You hold ' + Math.floor(G.res[sell]) + ' ' + RES[sell].name.toLowerCase() + ': sell the surplus on returning rockets (Rockets → Exports). ' : '') + 'Mine rare metals for export, and take sponsor contracts.', { act: adv ? { k: 'tab', tab: 'sponsor' } : sell ? { k: 'tab', tab: 'exports' } : { k: 'build', type: 'raremine' } });
  }
  if (G.res.rare >= 20 && !G.exportOn) add('info', 'export', 'You hold ' + Math.floor(G.res.rare) + ' rare metals but exports are off.', { act: { k: 'tab', tab: 'rockets' } });
  // grid and drones
  let stranded = 0, strandedB = null; for (const b of G.buildings) if (b.built && !b.mod && b.t !== 'lander' && (b._pn !== pn || b._wn !== wn) && ((BUILDINGS[b.t].use && (BUILDINGS[b.t].use.power || BUILDINGS[b.t].use.water)) || BUILDINGS[b.t].make || BUILDINGS[b.t].dome)) { stranded++; strandedB = strandedB || b; }
  const laying = G.cable.includes(3) || G.pipe.includes(3);
  if (stranded && laying) add('info', 'grid', stranded + ' building' + (stranded > 1 ? 's are' : ' is') + ' not on the main grid yet: cable and pipe are planned and wait for drones.', { at: { x: strandedB.x + strandedB.s / 2, y: strandedB.y + strandedB.s / 2 } });
  else if (stranded) add('warn', 'grid', stranded + ' building' + (stranded > 1 ? 's are' : ' is') + ' not on the main grid. Use Connect to grid' + (stranded > 1 ? ' on each (Show finds the first).' : '.'), { at: { x: strandedB.x + strandedB.s / 2, y: strandedB.y + strandedB.s / 2 }, act: { k: 'connect', id: strandedB.id } });
  const far = outOfReach(G);
  if (far.list.length) {
    const act = reachAct(G, far), t = far.list[0], old = t.b && t.b.built, what = old ? 'The ' + BUILDINGS[t.b.t].name + (t.b.broken ? ' is broken' : ' needs upkeep') + ' and stands outside the range of your drones.' : t.b ? 'The ' + BUILDINGS[t.b.t].name + ' site has no drones in range.' : 'Planned ' + (t.kind === 'rail' ? 'track' : 'cable and pipe') + ' near ' + t.x + ',' + t.y + (t.kind === 'rail' ? ' has' : ' have') + ' no drones in range, so nothing gets built there.';
    add('warn', 'nodrones', what + ' ' + (act && act.k === 'order' ? 'The Drone Hub there has no drones: order some.' : !act ? 'The Drone Hub or drones on the way will reach it.' : act.k === 'crawler' ? 'Send the Drone Crawler there, or build a Drone Hub nearby.' : (far.crawler && !old ? 'The Drone Crawler is busy elsewhere: build' : 'Build') + ' a Drone Hub on that side of the base.'), Object.assign({ at: { x: t.x, y: t.y } }, act ? { act } : {}));
  }
  const DB = droneBacklog(G);
  if (DB.wait >= 3 && DB.wait >= DB.drones * 0.4) { const nd = Math.min(6, Math.max(2, Math.ceil(DB.all / 9) - DB.drones - DB.coming)); if (!DB.coming) add('warn', 'drones', 'Your ' + plural(DB.drones, 'drone', 'drones') + ' cannot keep up: ' + DB.wait + ' of ' + DB.all + ' buildings wait for upkeep or repair and will break down. Order ' + nd + ' more drones (' + nd * cargoPrice(G, 'drone') + ' funding).', { act: orderAct({ drone: nd }, 'Order ' + nd + ' drones') }); }
  const stuck = G.buildings.filter(b => !b.built && !b.paid && b._st === 'materials');
  if (stuck.length >= 2) {
    const lack = missingFor(G, stuck);
    if (lack && !G.rockets.some(r => r.st === 'out' && r.cargo && r.cargo[lack.k])) add('info', 'materials', stuck.length + ' construction sites wait for materials: they need ' + Math.ceil(lack.need) + ' ' + RES[lack.k].name.toLowerCase() + ' and you have ' + Math.floor(G.res[lack.k]) + '. Order some by rocket, or wait for your own.', { act: orderAct({ [lack.k]: Math.min(4, crates(lack.k, lack.lack)) }, 'Order ' + RES[lack.k].name.toLowerCase()) });
    else if (!lack) add('info', 'materials', stuck.length + ' construction sites wait because of the construction reserve. Lower it or raise their priority to High.', { act: { k: 'show', what: 'reserve' } });
  }
  // research
  if (!G.research.cur && Object.keys(TECHS).some(id => techAvailable(G, id))) add('warn', 'research', 'Nothing is being researched.', { act: { k: 'tab', tab: 'research' } });
  // the road to Independence
  if (techCount(G) >= 16 && pop >= 40 && !techDone(G, 'charter') && G.research.cur !== 'charter' && !G.research.queue.includes('charter')) add('info', 'charter', 'Independence needs the Charter of Kessa (Social research, after Canopy Domes). Queue it now so the labs work towards it.', { act: { k: 'tab', tab: 'research' } });
  if (G.ms.spire && pop >= DIFFICULTY[G.cfg.difficulty].pop && G.funds < buyoutCost(G)) add('info', 'buyout', 'Everything is in place for Independence except ' + Math.ceil(buyoutCost(G) - G.funds) + ' funding for the buyout. Hold off on arks and big purchases, and sell surplus on returning rockets.', { act: { k: 'tab', tab: 'exports' } });
  // what next
  const ailing = G.colonists.some(c => c.health < 90);
  if (!out.some(a => a.sev !== 'info') && !ailing) {
    const next = !G.buildings.some(b => b.t === 'dome_s' || b.t === 'dome_m' || b.t === 'dome_l') ? ['Build a dome next to your base for the first colonists.', 'dome_s']
      : !G.buildings.some(b => b.t === 'lab') && pop >= 8 ? ['Build a Research Station: scientists research much faster.', 'lab']
        : !G.buildings.some(b => b.t === 'raremine') && pop >= 8 ? ['Build a Rare Ore Extractor: rare metals are your main export income.', 'raremine']
          : !G.buildings.some(b => b.t === 'works') && pop >= 6 ? ['Build a Machine Works to make your own parts.', 'works'] : null;
    if (next) add('info', 'next', next[0], { act: { k: 'build', type: next[1] } });
    else add('info', 'ok', 'Things look steady. Check Goals for the road to Independence.', { act: { k: 'tab', tab: 'goals' } });
  }
  const order = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.sev] - order[b.sev]);
}
// plan cable and pipe from a building to the main grid along the cheapest open route
function autoConnect(G, id, dryRun) {
  const b = bById(G, id); if (!b || b.mod) return { err: 'Nothing to connect' };
  if (G._netDirty) computeNets(G);
  const { pn, wn } = mainNets(G), n = MAP_N, s = b.s;
  const mine = (x, y) => x >= b.x && y >= b.y && x < b.x + s && y < b.y + s;
  const okTile = (x, y) => x >= 0 && y >= 0 && x < n && y < n && !G._occ[y * n + x] && G._T.slope[y * n + x] <= SLOPE_LINE;
  const isGoal = (x, y) => { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= n || yy >= n || mine(xx, yy)) continue; const k = yy * n + xx; if (G._occ[k] && G._cableNet[k] === pn && G._pipeNet[k] === wn) return true; } const k = y * n + x; return (G.cable[k] === 1 && G._cableNet[k] === pn) || G.cable[k] === 3; };
  const prev = new Int32Array(n * n).fill(-1), q = [];
  for (let i = 0; i < s; i++) for (const [x, y] of [[b.x + i, b.y - 1], [b.x + i, b.y + s], [b.x - 1, b.y + i], [b.x + s, b.y + i]]) if (okTile(x, y) && prev[y * n + x] === -1) { prev[y * n + x] = -2; q.push(y * n + x); }
  let end = -1;
  for (let qi = 0; qi < q.length; qi++) { const i = q[qi], x = i % n, y = (i / n) | 0; if (isGoal(x, y)) { end = i; break; } for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (okTile(xx, yy) && prev[yy * n + xx] === -1) { prev[yy * n + xx] = i; q.push(yy * n + xx); } } }
  if (end < 0) return { err: 'No open route to the main grid (slopes or buildings in the way)' };
  const path = []; for (let c = end; c >= 0; c = prev[c]) path.push([c % n, (c / n) | 0]);
  const newC = path.filter(([x, y]) => !G.cable[y * n + x]).length, newP = path.filter(([x, y]) => !G.pipe[y * n + x]).length;
  const cost = Math.round((newC + newP) * BUILDINGS.cable.cost.metals * 100) / 100;
  if (dryRun) return { ok: true, tiles: path.length, cost, path };
  if (newC) placeLine(G, 'cable', path); if (newP) placeLine(G, 'pipe', path);
  return { ok: true, tiles: path.length, cost, path };
}
// will the colony support n more colonists? returns a list of problems
// '1 more Battery Bank', '3 more Battery Banks'
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function arkCheck(G, n, foodIn) {
  const T = lifeTotals(G), probs = [];
  const o = T.o.prod - T.o.dem - n * 0.1 * (1 + M(G, 'o2Use')), w = T.w.prod - T.w.dem - n * 0.07;
  if (o < 0) probs.push('Oxygen: production would fall short by ' + round1(-o) + '/h (tanks ' + Math.round(T.o.sto) + ').');
  if (w < 0) probs.push('Water: production would fall short by ' + round1(-w) + '/h (tanks ' + Math.round(T.w.sto) + ').');
  const info = G._domes || domeInfo(G), homes = [...info.values()].reduce((s, I) => s + I.cap, 0), inbound = G.rockets.reduce((s, r) => s + (r.st === 'out' ? r.ark.length : 0), 0);
  if (homes < G.colonists.length + inbound + n) probs.push('Homes: ' + homes + ' beds for ' + (G.colonists.length + inbound + n) + ' people.');
  // farms already built will be staffed by the newcomers. Stores must bridge eight sols of any gap, and the first two sols in any case
  const P = foodPlan(G, n), gap = P.need - P.full * 0.95, stock = P.stock + P.coming + (foodIn || 0), want = gap > 0.5 ? Math.max(gap * 8, P.need * 2) : P.need * 2;
  if (stock < want) {
    const nc = crates('food', want - stock), unit = Math.round(BUILDINGS.greenhouse.prod.out.food * 16 * prodMult(G, { t: 'greenhouse' })), g = Math.ceil(gap / unit);
    probs.push('Food: ' + (gap > 0.5 ? 'the farms can feed about ' + Math.floor(P.full * 0.95 + 0.01) + ' and there would be ' + Math.round(P.need) + ' to feed. ' + (P.wip >= gap ? 'Farms under construction will cover it' : 'Build ' + (g > 1 ? g + ' Greenhouses' : 'a Greenhouse') + ' (feeds ' + unit + (g > 1 ? ' each)' : ')')) + ', or pack ' : 'the stores must last until the farms get going. Pack ') + plural(nc, 'more food crate', 'more food crates') + '.');
  }
  return probs;
}
// drive the crawler next to a site so its drones can work there
function sendCrawler(G, id, to) {
  const b = to ? null : bById(G, id), v = G.vehicles.find(x => x.t === 'crawler'); if ((!b && !to) || !v) return { err: 'No Drone Crawler' };
  const c = b ? center(b) : to, r = b ? Math.ceil(b.s / 2) + 1 : 1;
  for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r], [r + 2, 0], [0, r + 2]]) { const res = moveVehicle(G, v.id, Math.round(c.x + dx), Math.round(c.y + dy)); if (res.ok) return res; }
  return { err: 'No route for the crawler' };
}
function autoConnectSite(G, id) { return autoConnect(G, id, false); }
Object.assign(KC, { outOfReach, foodPlan, foodAdvice, lifeCause, powerFix, droneBacklog, lifeForecast, emergencies, upkeepPerSol, dangers, sendCrawler, arkCheck, powerBudget, autoConnectSite, advice, autoConnect, nearestFreeDeposit, lifeTotals });
