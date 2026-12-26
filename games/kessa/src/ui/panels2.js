// ===== panels2.js : people, research, rockets, log, goals, game menu =====
const FIELD_SHORT = { bio: 'Biotech', eng: 'Engin.', robo: 'Robotics', phys: 'Physics', soc: 'Social', bt: 'Finds' };
const h5t = (icon, cls, ...t) => h('h5', { class: 'row', style: 'gap:6px' }, ic(icon, cls), ...t);
const lowest = c => { const m = Math.min(c.health, c.sanity, c.comfort); return m === c.health ? 'poor health' : m === c.sanity ? 'low sanity' : 'low comfort'; };
Object.assign(Panels, {
  people(tab, domeId) {
    const G = UI.G;
    this._pf = this._pf || 'all';
    Sheet.show({ tab: 'people', title: 'People', icon: 'people', tall: true, live: true, tabs: [['list', 'Colonists'], ['council', 'Council'], ['domes', 'Domes'], ['apply', 'Applicants']], tabK: tab || 'list', body: k => {
      if (k === 'council') return this.councilBody();
      if (k === 'domes') {
        const info = G._domes || KC.domeInfo(G), list = h('div', { class: 'list' });
        if (!info.size) return emptyState('dome_s', 'No domes yet', 'Domes are where colonists live. Build one from Build → Domes, then add Living Quarters.', h('button', { class: 'pri', onclick: () => Panels.build('domes') }, 'Open Build → Domes'));
        for (const I of info.values()) {
          const b = I.b, n = I.res.length, avg = k2 => n ? Math.round(I.res.reduce((s, c) => s + c[k2], 0) / n) : 0;
          list.appendChild(h('div', { class: 'it tap', onclick: () => { R.centerOn(b.x + b.s / 2, b.y + b.s / 2); R.sel = { k: 'b', id: b.id }; Panels.building(b); } },
            h('div', { class: 'portrait', style: 'width:44px;height:44px;flex:0 0 44px;border-radius:10px;background:radial-gradient(110% 90% at 50% 25%,#3d3027,#1a1411);display:flex;align-items:center;justify-content:center' }, iconCanvas(b.t, 40)),
            h('div', { class: 'grow' }, h('div', null, BUILDINGS[b.t].name + ' #' + b.id + (b.built ? '' : ' (building)')), h('div', { class: 'sub' }, n + '/' + I.cap + ' residents · comfort ' + avg('comfort') + ' · morale ' + avg('morale') + ' · ' + KC.domeModules(G, b).length + '/' + KC.domeSlots(G, b) + ' modules' + (b.focus ? ' · focus ' + KC.FOCUS[b.focus].toLowerCase() : ''))),
            statusChip(b._st || 'ok')));
        }
        return list;
      }
      if (k === 'apply') return this.applicantsBody(false);
      const filters = [['all', 'All'], ['idle', 'Unemployed'], ['homeless', 'Homeless'], ['unhappy', 'Unhappy'], ['leaving', 'Leaving'], ['young', 'Children']];
      const pass = { all: () => true, idle: c => KC.canWork(c) && !c.job, homeless: c => c.homeless || !c.home, unhappy: c => c.morale < 40, leaving: c => c.leaving, young: c => KC.stage(c) === 'child' || KC.stage(c) === 'youth' };
      const out = [h('div', { class: 'tabs wrap', style: 'padding:0 0 8px' }, ...filters.map(([f, n]) => { const cnt = G.colonists.filter(pass[f]).length; return h('button', { class: (this._pf === f ? 'on' : '') + (cnt || f === 'all' ? '' : ' zero'), onclick: () => { this._pf = f; Sheet.render(); } }, n + ' ', h('b', { class: 'cnt' }, String(cnt))); }))];
      // what needs doing, with one-tap fixes
      const issues = KC.peopleIssues(G).filter(is => this._pf === 'all' || { idle: 'idle', homeless: 'homeless', unhappy: 'unhappy', leaving: 'leaving' }[this._pf] === is.kind);
      for (const is of issues) out.push(h('div', { class: 'card issue ' + is.sev, 'data-issue': is.kind, style: 'margin-bottom:6px' }, h('p', null, is.text),
        is.acts.length ? h('div', { class: 'row wrap', style: 'margin-top:6px' }, ...is.acts.map(a => h('button', { class: 'pri', onclick: () => this.peopleAct(a) }, a.label))) : null));
      let cs = G.colonists.filter(pass[this._pf]); if (domeId) cs = cs.filter(c => c.home === domeId);
      if (!G.colonists.length) out.push(emptyState('people', 'No colonists yet', 'Finish a dome with Living Quarters, power, water and oxygen, then order a colonist ark from Rockets.', h('button', { class: 'pri', onclick: () => Panels.rockets('ark') }, 'Open Rockets → Ark')));
      const list = h('div', { class: 'list' });
      for (const c of cs.slice(0, 150)) {
        const job = c.job ? KC.bById(G, c.job) : null;
        list.appendChild(h('div', { class: 'it tap', onclick: () => Panels.colonist(c.id) },
          h('div', { class: 'avatar' }, ic(c.spec, 'sp-' + c.spec)),
          h('div', { class: 'grow' }, h('div', { class: 'ell' }, c.name + ' · ' + Math.floor(c.age)), h('div', { class: 'sub ell' }, (c.leaving ? 'leaving · ' : '') + (c.rest ? 'resting · ' : '') + (job ? KC.def(job).name + ' (' + 'ABC'[c.shift] + ')' + (c.pinJob ? ' · pinned' : '') : KC.canWork(c) ? 'unemployed' : KC.stage(c)) + (c.homeless ? ' · homeless' : '') + (c.morale < 40 ? ' · ' + lowest(c) : ''))),
          h('div', { style: 'width:70px' }, barEl(c.morale / 100, c.morale < 35 ? 'bad' : c.morale < 55 ? 'warn' : ''), h('div', { class: 'sub', style: 'text-align:right' }, 'morale ' + Math.round(c.morale)))));
      }
      if (cs.length > 150) list.appendChild(h('p', { class: 'small mut' }, '…and ' + (cs.length - 150) + ' more'));
      out.push(list);
      return out;
    } });
  },
  // the Colony Assembly: government, seats, mood, laws in force, and laws to propose with a forecast of the vote
  assemblyBody() {
    const G = UI.G, A = G.assembly, out = [sec('Colony Assembly')];
    if (!A.gov) {
      out.push(h('p', { class: 'small' }, 'Choose how the 15 seats are shared. The choice is final; with no choice the Assembly becomes a Commonwealth after 5 sols.'));
      for (const [k, gv] of Object.entries(KC.GOVS)) out.push(h('div', { class: 'card', style: 'margin-top:6px' }, h('h5', null, gv.name), h('p', { class: 'small' }, gv.desc), h('button', { class: 'pri', 'data-gov': k, onclick: () => { KC.chooseGov(G, k); Sound.play('good'); Sheet.render(true); } }, 'Adopt')));
      return out;
    }
    const st = KC.seats(G), bk = KC.backing(G), bar = h('div', { class: 'seatbar' });
    for (const k in FACTIONS) bar.appendChild(h('i', { style: 'flex:' + st[k] + ';background:' + FACTIONS[k].color, title: FACTIONS[k].name }, String(st[k])));
    out.push(h('div', { class: 'card' }, h('div', { class: 'row small' }, h('b', { class: 'grow' }, KC.GOVS[A.gov].name), h('span', { class: bk >= KC.ASM.backing ? 'goodc' : 'badc' }, 'mood ' + bk)), bar,
      h('p', { class: 'sub' }, 'A declaration of Independence needs a mood of ' + KC.ASM.backing + ' or more. ' + (G.tick < A.next ? 'Next sitting in ' + Math.ceil((A.next - G.tick) / 24) + ' sols.' : 'The Assembly is sitting: propose a law.'))));
    const inForce = Object.keys(A.laws);
    out.push(h('h5', { style: 'margin:10px 0 4px' }, 'In force (' + inForce.length + ' of ' + KC.ASM.maxLaws + ')'));
    if (!inForce.length) out.push(h('p', { class: 'small mut' }, 'No laws yet.'));
    for (const l of inForce) { const c = KC.lawCheck(G, l, true); out.push(h('div', { class: 'row card', style: 'margin-top:6px' }, h('div', { class: 'grow' }, h('b', { class: 'small' }, KC.LAWS[l].name), h('div', { class: 'sub' }, KC.LAWS[l].text)), h('button', { 'data-repeal': l, disabled: !c.ok, onclick: () => { const r = KC.propose(G, l, true); HUD.toast(r.err || (r.pass ? 'Repealed.' : 'The repeal failed.'), r.pass ? 'good' : 'warn'); Sheet.render(true); } }, 'Repeal'))); }
    for (const [f, fname] of Object.entries(KC.LAW_FIELDS)) {
      out.push(h('h5', { style: 'margin:10px 0 4px' }, fname));
      for (const [l, L] of Object.entries(KC.LAWS)) {
        if (L.f !== f || A.laws[l]) continue;
        const c = KC.lawCheck(G, l), v = KC.countVote(G, l), chips = Object.keys(FACTIONS).filter(k => L.st[k]).map(k => h('span', { class: 'chip', style: 'border-color:' + FACTIONS[k].color + ';color:' + FACTIONS[k].color }, (L.st[k] > 0 ? '+ ' : '− ') + FACTIONS[k].name.replace('The ', '')));
        out.push(h('div', { class: 'card law', style: 'margin-top:6px' }, h('div', { class: 'row' }, h('b', { class: 'grow small' }, L.name), h('span', { class: 'sub ' + (v.pass ? 'goodc' : 'badc') }, v.yes + '/15 yes')), h('div', { class: 'sub' }, L.text), h('div', { class: 'row wrap', style: 'gap:4px;margin:4px 0' }, ...chips),
          h('div', { class: 'row' }, h('span', { class: 'grow sub' }, c.ok ? (v.pass ? 'Likely to pass.' : 'Likely to fail.') : c.why), h('button', { class: 'pri', 'data-law': l, disabled: !c.ok, onclick: () => { const r = KC.propose(G, l); if (r.err) HUD.toast(r.err, 'warn'); else { Sound.play(r.pass ? 'good' : 'error'); HUD.toast(r.pass ? L.name + ' passed (' + r.vote.yes + '/15).' : L.name + ' was voted down (' + r.vote.yes + '/15).', r.pass ? 'good' : 'warn'); } Sheet.render(true); } }, 'Propose'))));
      }
    }
    return out;
  },
  councilBody() {
    const G = UI.G, C = G.council, out = [];
    if (!C) return [emptyState('people', 'No council yet', 'It forms at 25 colonists.'), h('p', { class: 'mut' }, 'At 25 colonists, people form a Colony Council: three factions that speak for their members, make demands with deadlines, and reward or punish the colony for how it answers. You have ' + G.colonists.length + '.')];
    const sz = KC.factionSizes(G);
    out.push(h('p', { class: 'small mut' }, 'Meet a demand and that faction\'s support rises; ignore or refuse it and support falls. Above 65 a faction grants its perk; below 25 it protests.'));
    for (const k in KC.FACTIONS) {
      const F = KC.FACTIONS[k], s = C.sup[k], st = KC.councilState(G, k), d = C.dem[k];
      out.push(h('div', { class: 'card fac', 'data-faction': k, style: 'margin-top:8px;border-left:4px solid ' + F.color },
        h('div', { class: 'row' }, h('span', { class: 'avatar', style: 'color:' + F.color }, ic(F.icon)), h('div', { class: 'grow' }, h('h5', null, F.name), h('div', { class: 'small mut' }, sz[k] + ' members · ' + F.desc)), h('b', { class: 'num' }, Math.round(s))),
        barEl(s / 100, st === 'unrest' ? 'bad' : st === 'perk' ? '' : 'warn'),
        h('p', { class: st === 'unrest' ? 'small bad' : st === 'perk' ? 'small good' : 'small mut' }, st === 'perk' ? 'Pleased: ' + F.perkText + '.' : st === 'unrest' ? 'Protesting: ' + F.unrestText + '.' : 'Perk above 65: ' + F.perkText + '. Protest below 25: ' + F.unrestText + '.'),
        d ? h('div', { class: 'card', style: 'margin-top:8px;background:var(--s1)' }, h('div', { class: 'small', style: 'font-weight:650' }, 'Demand: ' + d.text), barEl(Math.min(1, KC.demandProgress(G, d) / d.need)), h('div', { class: 'row small' }, h('span', { class: 'grow mut' }, Math.floor(KC.demandProgress(G, d)) + ' / ' + d.need + ' · due sol ' + KC.solOf(d.due) + ' (' + Math.max(0, Math.ceil((d.due - G.tick) / 24)) + ' sols)'),
          h('button', { class: 'danger', 'data-refuse': k, onclick: () => Modal.confirm('Refuse ' + F.name + '?', 'Support falls by 8 now instead of 14 at the deadline.', () => { KC.refuseDemand(G, k); Sheet.render(); }, 'Refuse') }, 'Refuse'))) : h('p', { class: 'small mut' }, 'No demand right now.')));
    }
    out.push(kv('Demands met / failed', C.won + ' / ' + C.lost));
    if (G.assembly) out.push(...Panels.assemblyBody());
    else out.push(h('p', { class: 'small mut', style: 'margin-top:10px' }, 'At ' + KC.ASM.pop + ' colonists the council becomes the Colony Assembly: 15 seats, a form of government, and laws.'));
    return out;
  },
  peopleAct(a) {
    const G = UI.G;
    let msg = '';
    if (a.k === 'move') { const n = KC.moveGroup(G, a.ids, a.dome); msg = n + ' colonist' + (n === 1 ? '' : 's') + ' moved.'; }
    else if (a.k === 'nightshift') { const n = KC.openNightShifts(G, a.dome); KC.assignJobs(G); msg = 'Night shifts opened at ' + n + ' workplaces.'; }
    else if (a.k === 'module') { const r = KC.addModule(G, a.dome, a.type); msg = r.err || MODULES[a.type].name + ' planned. Drones will build it.'; }
    else if (a.k === 'build') { Sheet.close(); UI.beginBuild(a.type); return; }
    else if (a.k === 'rest') { const n = KC.giveRest(G, a.ids); msg = n + ' colonist' + (n === 1 ? '' : 's') + ' take a sol off.'; }
    Sound.play('tap'); HUD.toast(msg, /could not|full|reach|Not/.test(msg) ? 'warn' : 'good'); Sheet.render();
  },
  // pick a job or a home for one colonist
  colonistJob(id) {
    const G = UI.G, c = KC.cById(G, id); if (!c) return;
    const opts = KC.jobOptions(G, c);
    const list = h('div', { class: 'list' });
    if (!opts.length) list.appendChild(h('p', { class: 'mut' }, 'No workplace is within reach of their dome. Build one nearby, or move them.'));
    for (const o of opts.slice(0, 30)) list.appendChild(h('div', { class: 'it' + (o.open || o.here ? ' tap' : ''), 'data-job': o.b.id, onclick: o.open || o.here ? () => { const r = KC.pinJob(G, c.id, o.b.id); Modal.close(); HUD.toast(r.err || c.name.split(' ')[0] + ' now works at the ' + KC.def(o.b).name + '.', r.err ? 'warn' : 'good'); Sheet.render(); } : null },
      h('div', { class: 'grow' }, h('div', null, KC.def(o.b).name + (o.here ? ' · current' : '')), h('div', { class: 'sub' }, KC.FOCUS[o.kind] + ' · ' + o.open + ' open of ' + o.slots + (o.spec ? ' · best for ' + SPECS[o.spec].name.toLowerCase() + 's' + (o.spec === c.spec ? ' ✓' : '') : '')))));
    Modal.show('Job for ' + c.name, [h('p', { class: 'small mut' }, 'Pick a workplace and they will keep it until you let them choose again. Specialists work much better where they fit.'), list], [['Close'], c.pinJob ? ['Let them choose', () => { KC.pinJob(G, c.id, null); Sheet.render(); }] : null].filter(Boolean));
  },
  colonistHome(id) {
    const G = UI.G, c = KC.cById(G, id); if (!c) return;
    const list = h('div', { class: 'list' });
    for (const o of KC.homeOptions(G, c)) list.appendChild(h('div', { class: 'it' + (o.free > 0 && !o.here ? ' tap' : ''), 'data-home': o.b.id, onclick: o.free > 0 && !o.here ? () => { const r = KC.pinHome(G, c.id, o.b.id); Modal.close(); HUD.toast(r.err || c.name.split(' ')[0] + ' moved to ' + BUILDINGS[o.b.t].name + ' #' + o.b.id + '.', r.err ? 'warn' : 'good'); Sheet.render(); } : null },
      h('div', { class: 'grow' }, h('div', null, BUILDINGS[o.b.t].name + ' #' + o.b.id + (o.here ? ' · current' : '')), h('div', { class: 'sub' }, o.free + ' free of ' + o.cap + ' beds' + (o.b.focus ? ' · focus ' + KC.FOCUS[o.b.focus].toLowerCase() : '') + (o.life ? '' : ' · life support failing')))));
    Modal.show('Home for ' + c.name, [h('p', { class: 'small mut' }, 'They will stay in the dome you pick, unless its life support fails.'), list], [['Close'], c.pinHome ? ['Let them choose', () => { KC.pinHome(G, c.id, null); Sheet.render(); }] : null].filter(Boolean));
  },
  colonist(id) {
    const G = UI.G, c = KC.cById(G, id); if (!c) return;
    const home = c.home ? KC.bById(G, c.home) : null, job = c.job ? KC.bById(G, c.job) : null;
    const need = (n, v) => h('div', null, h('div', { class: 'row small' }, h('span', { class: 'grow mut' }, n), h('span', null, Math.round(v))), barEl(v / 100, v < 30 ? 'bad' : v < 55 ? 'warn' : ''));
    Modal.show(c.name, [
      h('p', { class: 'small mut' }, (c.sex === 'f' ? 'She' : 'He') + ' is ' + Math.floor(c.age) + ' (' + KC.stage(c) + ')' + (c.born !== undefined ? ', born on Kessa on sol ' + KC.solOf(c.born) : ', arrived sol ' + KC.solOf(c.arrived || 0)) + '.'),
      kv('Specialization', h('span', { class: 'icv' }, ic(c.spec, 'sp-' + c.spec), SPECS[c.spec].name)),
      kv('Home', home ? BUILDINGS[home.t].name + ' #' + home.id + (c.homeless ? ' (no bed)' : '') : 'none'),
      kv('Job', job ? KC.def(job).name + ', shift ' + 'ABC'[c.shift] + (c.pinJob ? ' (your pick)' : '') : KC.canWork(c) ? 'unemployed' : '—'),
      kv('Wants', h('span', { class: 'row wrap', style: 'gap:4px 10px;justify-content:flex-end' }, ...c.wants.map(w => svc(w, SERVICES[w].name)))),
      h('div', { style: 'margin:8px 0' }, ...c.traits.map(t => h('span', { class: 'chip ' + (TRAITS[t].good ? 'good' : 'bad'), title: TRAITS[t].desc }, TRAITS[t].name))),
      ...c.traits.map(t => h('div', { class: 'small mut' }, TRAITS[t].name + ': ' + TRAITS[t].desc)),
      need('Health', c.health), need('Sanity', c.sanity), need('Comfort', c.comfort), need('Morale', c.morale),
      c.leaving ? h('p', { class: 'bad small' }, 'Homesick: will board the next rocket home unless morale recovers above 60.') : null,
      c.rest ? h('p', { class: 'warnc small' }, 'Recovering from a breakdown (' + c.rest + 'h).') : null,
      h('div', { class: 'row wrap', style: 'margin-top:8px' },
        KC.canWork(c) ? h('button', { 'data-act': 'job', onclick: () => this.colonistJob(c.id) }, c.pinJob ? [ic('pin'), 'Change job'] : 'Choose job') : null,
        c.home ? h('button', { 'data-act': 'home', onclick: () => this.colonistHome(c.id) }, c.pinHome ? [ic('pin'), 'Move home'] : 'Move home') : null,
        !c.rest && KC.stage(c) !== 'child' ? h('button', { 'data-act': 'rest', onclick: () => { KC.giveRest(G, [c.id]); HUD.toast(c.name.split(' ')[0] + ' takes a sol off.', 'good'); Modal.close(); Sheet.render(); } }, 'A sol off') : null),
    ], [['Close'], ['Show home', () => { if (home) { R.centerOn(home.x + home.s / 2, home.y + home.s / 2); R.sel = { k: 'b', id: home.id }; Panels.building(home); } }]]);
  },
  applicantsBody(pick) {
    const G = UI.G, o = UI.order, out = [];
    if (pick) out.push(h('div', { class: 'row', style: 'margin-bottom:6px' }, h('span', { class: 'grow small' }, o.ark.size + ' / ' + KC.arkSize(G) + ' selected · ark ' + KC.arkPrice(G) + ' ¤'), h('button', { 'data-pick': '1', onclick: () => { o.ark = new Set(bestApplicants(G).map(a => a.aid)); if (o.ark.size < KC.arkSize(G) && o.ark.size < G.applicants.length) HUD.toast('Picked ' + o.ark.size + ': as many as you have beds and food for.', 'info'); Sheet.render(); } }, 'Pick best'), h('button', { onclick: () => { o.ark.clear(); Sheet.render(); } }, 'Clear')));
    else out.push(h('p', { class: 'small mut' }, 'People at home waiting for a seat. Choose them in Rockets → Ark. The pool changes every 5 sols.'));
    const list = h('div', { class: 'list' });
    for (const a of G.applicants) {
      const on = o && o.ark.has(a.aid);
      list.appendChild(h('div', { class: 'it' + (pick ? ' tap' : ''), onclick: pick ? () => { if (on) o.ark.delete(a.aid); else if (o.ark.size < KC.arkSize(G)) o.ark.add(a.aid); else { HUD.toast('The ark is full.', 'warn'); return; } Sound.play('tap'); Sheet.render(); } : null },
        pick ? h('div', { class: 'tick' + (on ? ' on' : ''), 'aria-label': on ? 'Selected' : 'Not selected' }, ic(on ? 'boxOn' : 'box')) : null,
        h('div', { class: 'avatar' }, ic(a.spec, 'sp-' + a.spec)),
        h('div', { class: 'grow' }, h('div', { class: 'ell' }, a.name + ' · ' + Math.floor(a.age) + ' · ' + SPECS[a.spec].name), h('div', null, ...a.traits.map(t => h('span', { class: 'chip ' + (TRAITS[t].good ? 'good' : 'bad') }, TRAITS[t].name))))));
    }
    out.push(list);
    return out;
  },
  research(field) {
    const G = UI.G;
    UI.techPip = false;
    const tabs = Object.keys(FIELDS).filter(f => f !== 'bt' || G.research.found.length).map(f => [f, [ic(FIELD_ICON[f] || 'research'), h('span', null, FIELD_SHORT[f] || FIELDS[f].name)]]);
    Sheet.show({ tab: 'research', title: 'Research', icon: 'research', iconCls: 'res-rp', gridTabs: true, tall: true, live: true, tabs, tabK: field || this._rf || 'eng', head: () => [], body: k => {
      this._rf = k;
      const R2 = G.research, out = [];
      const cur = R2.cur ? KC.TECHS[R2.cur] : null;
      out.push(h('div', { class: 'card' }, h('h5', { class: 'row', style: 'gap:6px' }, ic('rp', 'res-rp'), cur ? cur.name : 'Nothing being researched'), cur ? barEl((R2.prog[R2.cur] || 0) / KC.techCost(G, R2.cur)) : null,
        h('p', null, fmt(G._rp || 0) + ' research per hour' + (cur ? ' · ' + Math.ceil((KC.techCost(G, R2.cur) - (R2.prog[R2.cur] || 0)) / Math.max(0.1, G._rp || 1)) + ' h left' : '') + (R2.pool > 1 ? ' · ' + fmt(R2.pool) + ' banked' : '')),
        R2.queue.length ? h('p', null, 'Queue: ' + R2.queue.map(q => KC.TECHS[q].name).join(' → ')) : null,
        R2.queue.length ? h('button', { style: 'margin-top:6px', onclick: () => { R2.queue = []; Sheet.render(); } }, 'Clear queue') : null));
      out.push(h('div', { class: 'row', style: 'margin:6px 0' }, h('span', { class: 'grow small mut' }, 'Labs and scientists make research. Tap a tech to research it now; locked techs are queued with what they need. When idle, labs pick the cheapest tech.'), h('button', { class: G.autoResearch !== false ? 'on' : '', onclick: () => { G.autoResearch = G.autoResearch === false; Sheet.render(); } }, 'Auto-pick ' + (G.autoResearch !== false ? 'on' : 'off'))));
      const list = Object.values(KC.TECHS).filter(t => t.field === k && !t.hidden && (!t.breakthrough || G.research.found.includes(t.id) || KC.techDone(G, t.id)));
      for (const t of list) {
        const done = KC.techDone(G, t.id), avail = KC.techAvailable(G, t.id), isCur = R2.cur === t.id, q = R2.queue.includes(t.id);
        const cls = 'tech' + (done ? ' done' : isCur ? ' cur' : q ? ' q' : !avail ? ' na' : '');
        const pr = R2.prog[t.id] || 0;
        out.push(h('button', { class: cls, 'data-tech': t.id, onclick: () => {
          if (done) return;
          if (avail) { KC.setResearch(G, t.id); Sound.play('tech'); } else if (KC.queueResearch(G, t.id)) { Sound.play('tap'); HUD.toast('Queued with prerequisites.', 'good'); }
          Sheet.render();
        } }, h('div', { class: 'row' }, h('b', { class: 'grow' }, (t.tier ? 'T' + t.tier + ' · ' : '') + t.name), h('span', { class: 'small' + (done ? ' good' : '') }, done ? ic('check') : isCur ? Math.round(100 * pr / t.cost) + '%' : fmt(t.cost) + ' ⚛')),
          h('div', { class: 'small mut' }, t.desc + (!done && t.req.length && !avail ? ' · needs ' + t.req.filter(r => !KC.techDone(G, r)).map(r => KC.TECHS[r].name).join(', ') : '')),
          pr > 0 && !done && !isCur ? barEl(pr / t.cost) : null));
      }
      return out;
    } });
  },
  rockets(tab) {
    const G = UI.G;
    UI.order = UI.order || { cargo: {}, ark: new Set() };
    Sheet.show({ tab: 'rockets', title: 'Rockets', icon: 'rockets', tall: true, live: true, tabs: [['fleet', 'Fleet'], ['cargo', 'Cargo'], ['ark', 'Ark'], ['exports', 'Exports'], ['sponsor', 'Sponsor' + (G.contracts.offer ? ' •' : '')]], tabK: tab || this._rt || 'fleet', body: k => {
      this._rt = k;
      if (k === 'sponsor') return this.sponsorBody();
      if (k === 'exports') return this.exportsBody();
      const o = UI.order, out = [];
      for (const id of o.ark) if (!G.applicants.some(a => a.aid === id)) o.ark.delete(id); // someone in the order has left the pool
      const s = KC.orderSummary(G, o.cargo, [...o.ark]);
      const free = G.rockets.find(r => r.st === 'home');
      const summary = h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Order: ' + fmt(s.w || 0) + ' / ' + s.cap + ' cargo' + (o.ark.size ? ' + ' + o.ark.size + ' colonists' : '')), h('b', { class: (s.price > G.funds ? 'bad' : '') }, fmt(s.price || 0) + ' ¤')),
        barEl((s.w || 0) / s.cap, s.w > s.cap ? 'bad' : ''),
        h('p', null, 'Funding ' + fmt(G.funds) + ' · travel ' + KC.travelTime(G) + ' h · ' + (free ? 'rocket ' + free.id + ' ready' : 'no rocket free')),
        h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'grow', onclick: () => { o.cargo = {}; o.ark.clear(); Sheet.render(); } }, 'Clear'),
          h('button', { class: 'pri grow', 'data-launch': '1', disabled: !free, onclick: () => {
            const probs = o.ark.size ? KC.arkCheck(G, o.ark.size, (o.cargo.food || 0) * 20) : [];
            if (probs.length && !o.force) { Modal.show('Ready for ' + o.ark.size + ' more people?', [h('p', null, 'The colony may not support them yet:'), ...probs.map(p => h('p', { class: 'warnc' }, '• ' + p)), h('p', { class: 'small mut' }, 'They arrive in about ' + KC.travelTime(G) + ' hours. You can still fix things before then.')], [['Wait'], ...(probs.some(p => p.startsWith('Food')) && KC.cargoUnlocked(G, 'food') ? [['Add food', () => { // 2.3: one tap packs enough food crates for the newcomers (within the rocket's capacity)
              let n = o.cargo.food || 0; const cap = KC.orderSummary(G, o.cargo, [...o.ark]).cap;
              while (KC.arkCheck(G, o.ark.size, n * 20).some(p => p.startsWith('Food')) && KC.orderSummary(G, Object.assign({}, o.cargo, { food: n + 1 }), [...o.ark]).w <= cap) n++;
              const added = n - (o.cargo.food || 0); o.cargo.food = n; Sheet.render(); HUD.toast(added ? 'Added ' + added + ' food crate' + (added > 1 ? 's' : '') + ' to the cargo. Tap Launch when ready.' : 'No room for more food on this rocket.', added ? 'good' : 'warn'); }, 'pri']] : []), ['Launch anyway', () => { o.force = true; $('[data-launch]').click(); }, 'danger']]); return; }
            o.force = false;
            const r = KC.orderRocket(G, o.cargo, [...o.ark]);
            if (r.err) { HUD.toast(r.err, 'bad'); Sound.play('error'); return; }
            Sound.play('rocket'); HUD.toast('Rocket ' + r.rocket.id + ' launched. Arrival in ' + r.rocket.t + ' hours.', 'good'); o.cargo = {}; o.ark.clear(); Sheet.go('fleet');
          } }, 'Launch')));
      if (k === 'fleet') {
        const list = h('div', { class: 'list' });
        for (const r of G.rockets) {
          const txt = r.st === 'home' ? 'At home, ready to load' : r.st === 'out' ? 'Inbound to Kessa · ' + r.t + ' h' + (r.ark.length ? ' · ' + r.ark.length + ' colonists' : '') : r.st === 'landed' ? 'Landed, unloading · departs in ' + r.t + ' h' : 'Returning home · ' + r.t + ' h' + (r.exp ? ' · exports: ' + Object.keys(r.exp.goods).map(k2 => r.exp.goods[k2] + ' ' + RES[k2].name.toLowerCase()).join(', ') : '');
          list.appendChild(h('div', { class: 'it' }, h('div', { class: 'avatar' }, ic('rockets', 'res-fuel')), h('div', { class: 'grow' }, h('div', null, 'Rocket ' + r.id), h('div', { class: 'sub' }, txt))));
        }
        out.push(list);
        const m = KC.exportManifest(G);
        out.push(h('div', { class: 'row', style: 'margin-top:10px' }, h('span', { class: 'grow small' }, G.exportOn ? (m.value ? 'The next rocket home carries exports worth about ' + m.value + ' funding.' : 'Nothing to export right now.') : 'Exports are off.'), h('button', { onclick: () => { Sheet.go('exports'); } }, 'Exports')));
        out.push(kv('Sponsor', SPONSORS[G.cfg.sponsor].name)); out.push(kv('Rare metals / Kessite in stock', fmt(G.res.rare) + ' / ' + fmt(G.res.crystals)));
        out.push(h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'pri grow', onclick: () => { Sheet.go('cargo'); } }, 'Order cargo'), h('button', { class: 'grow', onclick: () => { Sheet.go('ark'); } }, 'Send colonists')));
        return out;
      }
      out.push(summary);
      if (k === 'cargo') {
        const list = h('div', { class: 'list' });
        for (const [id, c] of Object.entries(CARGO)) {
          if (!KC.cargoUnlocked(G, id)) continue;
          const n = o.cargo[id] || 0;
          list.appendChild(h('div', { class: 'it' }, h('div', { class: 'grow' }, h('div', null, c.name), h('div', { class: 'sub' }, KC.cargoPrice(G, id) + ' ¤ · weight ' + c.w + (c.give ? ' · have ' + fmt(G.res[Object.keys(c.give)[0]]) : ''))),
            h('button', { class: 'icon', disabled: !n, onclick: () => { o.cargo[id] = n - 1; Sheet.render(); } }, '−'), h('b', { style: 'width:26px;text-align:center' }, n), h('button', { class: 'icon', 'data-add': id, onclick: () => { o.cargo[id] = n + 1; Sound.play('tap'); Sheet.render(); } }, '+')));
        }
        out.push(list);
      } else {
        const why = KC.arkBlock(G); if (why) out.push(h('p', { class: 'warnc small' }, 'Not ready for colonists: ' + why));
        out.push(...this.applicantsBody(true));
      }
      return out;
    } });
  },
  log() { this.advice('log'); },
  logBody() {
    const G = UI.G, k = this._lf = this._lf || 'all';
    UI.logSeen = G.log[G.log.length - 1] || null;
    const list = h('div', { class: 'list' });
    const items = G.log.slice().reverse().filter(l => k === 'all' || (k === 'alerts' ? l.k === 'bad' || l.k === 'warn' : l.k === 'good'));
    for (const l of items.slice(0, 120)) list.appendChild(h('div', { class: 'it' + (l.x !== undefined ? ' tap' : ''), onclick: l.x !== undefined ? () => { R.centerOn(l.x + 0.5, l.y + 0.5); R.addAnim({ k: 'ping', x: l.x, y: l.y, dur: 1.6 }); Sheet.close(); } : null },
      h('div', { style: 'width:10px;height:10px;border-radius:50%;flex:0 0 10px;background:' + ({ bad: 'var(--bad)', warn: 'var(--warn)', good: 'var(--good)' }[l.k] || 'var(--acc2)') }),
      h('div', { class: 'grow' }, h('div', { class: 'small' }, l.m), h('div', { class: 'sub' }, KC.fmtTime(l.t) + (l.x !== undefined ? ' · tap to view' : '')))));
    if (!items.length) list.appendChild(emptyState('lander', k === 'alerts' ? 'No alerts' : k === 'good' ? 'No good news yet' : 'Nothing yet', k === 'alerts' ? 'Warnings and emergencies will be listed here.' : 'Milestones, arrivals and discoveries will be listed here.'));
    return [h('div', { class: 'tabs wrap', style: 'padding:0 0 8px' }, ...[['all', 'All'], ['alerts', 'Alerts'], ['good', 'Good news']].map(([f, n]) => h('button', { class: k === f ? 'on' : '', 'data-lf': f, onclick: () => { this._lf = f; Sound.play('tap'); Sheet.render(true); } }, n))), list];
  },
  // Reshaping Kessa: the globe, four gauges, the stages, what feeds each gauge, and comet strikes
  reshapeBody() {
    const G = UI.G, T = KC.terraOf(G), R0 = KC.terraRates(G), out = [];
    const pct = Math.round(KC.terraProgress(G) * 100), done = KC.TERRA_STAGES.filter(S => T.st[S.k]).length;
    out.push(h('div', { class: 'card globe-card' }, planetCanvas(G, 300, 170), h('h5', null, 'Reshaping Kessa · ' + pct + '%'), h('p', { class: 'small mut' }, done + ' of ' + KC.TERRA_STAGES.length + ' stages reached. Raise the four gauges with Haze Forges, Lichen Spreaders, the Seed Ark, the Lodestone Ring and comet strikes. The map changes as they climb.')));
    const gauges = h('div', { class: 'card', style: 'margin-top:8px' });
    for (const [k, D] of Object.entries(KC.TERRA)) {
      const v = T[k], rt = R0.r[k];
      gauges.appendChild(h('div', { class: 'gauge' }, h('div', { class: 'row small' }, h('span', { class: 'dot', style: 'background:' + D.color }), h('b', { class: 'grow' }, D.name), h('span', null, v.toFixed(1) + '%'), h('span', { class: 'sub', style: 'min-width:64px;text-align:right' }, (rt >= 0 ? '+' : '') + rt.toFixed(2) + '/sol')), h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.min(100, v) + '%;background:' + D.color })), h('div', { class: 'sub' }, D.desc)));
    }
    out.push(gauges);
    out.push(sec('Stages'));
    const list = h('div', { class: 'list' });
    for (const S of KC.TERRA_STAGES) {
      const need = Object.entries(S.need).map(([k, v]) => KC.TERRA[k].name + ' ' + Math.floor(T[k]) + '/' + v).join(' · ');
      list.appendChild(h('div', { class: 'it' + (T.st[S.k] ? '' : ' mutd') }, h('div', { class: 'stg' + (T.st[S.k] ? ' on' : '') }, T.st[S.k] ? '✓' : ''), h('div', { class: 'grow' }, h('div', { class: 'small' }, h('b', null, S.name), T.st[S.k] ? ' · sol ' + T.st[S.k] : ''), h('div', { class: 'sub' }, T.st[S.k] ? S.text : need))));
    }
    out.push(list);
    out.push(sec('Sources, per sol'));
    if (!R0.by.length) out.push(emptyState('hazeforge', 'Nothing is reshaping Kessa yet', 'Research Haze Forging (Engineering) and Pioneer Lichens (Biotech), then build them. The Orbital Mirror adds Warmth too.'));
    else for (const s2 of R0.by) out.push(kv((BUILDINGS[s2.t] ? BUILDINGS[s2.t].name + ' ×' + s2.n : s2.name), Object.entries(s2.add).map(([k, v]) => KC.TERRA[k].name + ' +' + v.toFixed(2)).join(', ')));
    const lossT = Object.entries(R0.loss).filter(([, v]) => v > 0.001).map(([k, v]) => KC.TERRA[k].name + ' −' + v.toFixed(2)).join(', ');
    if (lossT) out.push(kv('Losses', lossT, 'warnc'));
    const ck = KC.cometCheck(G), cm = T.comets[0];
    out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('meteor', 'res-water', 'Ice comet strike'), h('p', { class: 'small' }, 'A tug nudges a small ice comet onto Kessa, far from the colony: Water +' + KC.COMET.give.water + ', Veil +' + KC.COMET.give.veil + ', Warmth +' + KC.COMET.give.warm + '. Costs ' + KC.cometPrice(G) + ' funding and ' + KC.COMET.fuel + ' fuel; impact after ' + KC.COMET.sols + ' sols.'),
      cm ? h('p', { class: 'small warnc' }, 'A comet is on its way: impact in ' + Math.max(0, Math.ceil((cm.at - G.tick) / 24)) + ' sols.') : null,
      h('div', { class: 'row' }, h('span', { class: 'grow small mut' }, ck.ok ? 'Ready.' : ck.why), h('button', { class: 'pri', 'data-comet': '1', disabled: !ck.ok, onclick: () => { const r = KC.orderComet(G); if (r.err) { HUD.toast(r.err, 'warn'); return; } Sound.play('rocket'); HUD.toast('Comet ordered. Impact in ' + KC.COMET.sols + ' sols.', 'good'); Sheet.render(true); } }, 'Order a comet'))));
    return out;
  },
  goals() {
    const G = UI.G;
    this._gt = this._gt || 'goals';
    Sheet.show({ tab: 'goals', title: 'Goals', icon: 'goals', iconCls: 'res-funds', tall: true, live: true, tabs: [['goals', 'Goals'], ['reshape', 'Reshaping']], tabK: this._gt, body: k => {
      this._gt = k; if (k === 'reshape') return Panels.reshapeBody();
      const out = [];
      out.push(h('div', { class: 'card' }, h5t('star', 'res-funds', 'Independence'), h('p', null, 'Become a self-governing world: meet every condition at once.'), ...KC.independence(G).map(c => h('div', { class: 'goal' + (c.ok ? ' ok' : '') }, h('div', { class: 'row small' }, h('span', { class: 'gk' }, c.ok ? ic('check') : null), h('span', { class: 'grow' }, c.name), h('span', null, Math.floor(c.have) + ' / ' + c.need)), barEl(c.have / c.need, c.ok ? '' : 'warn')))));
      if (G.ms.independence) out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('star', 'res-oxygen', 'Free Kessa'), h('p', null, 'Kessa is independent. Keep building: these goals each add 250 to your score.'), ...KC.freeGoals(G).map(c => h('div', { class: 'goal' + (c.ok ? ' ok' : '') }, h('div', { class: 'row small' }, h('span', { class: 'gk' }, c.ok ? ic('check') : null), h('span', { class: 'grow' }, c.name), h('span', null, Math.min(c.have, c.need) + ' / ' + c.need)), barEl(Math.min(1, c.have / c.need), c.ok ? '' : 'warn')))));
      out.push(kv('Score', String(KC.score(G))));
      const st = G.myst ? G.myst.stage : 0;
      out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('star', 'res-oxygen', 'The Choir of the Wardens' + (st >= 4 ? ' · solved' : '')), h('p', null, st === 0 ? 'Something about the basalt Wardens is odd. Investigate Wardens and repeating signals with the Pathfinder.' : KC.MYSTERY[Math.min(3, st - 1)]), h('p', null, ['', 'Next: research Warden Harmonics (Breakthroughs).', 'Next: send the Pathfinder to The Choir.', 'Next: build the Resonance Array (Science).', ''][st])));
      const s2 = G.myst2 ? G.myst2.stage : 0;
      out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('cold', 'res-water', 'The Halcyon Sleepers' + (s2 >= 4 ? ' · solved' : '')), h('p', null, s2 === 0 ? 'Old probe wrecks and buried caches litter the plain. Someone was here before you. Investigate them with the Pathfinder' + (G.myst2 && G.myst2.seen ? ' (' + G.myst2.seen + ' of 2 found)' : '') + '.' : KC.HALCYON[Math.min(3, s2 - 1)]), h('p', null, ['', 'Next: research Recorder Forensics (Breakthroughs).', 'Next: send the Pathfinder to Halcyon Camp.', 'Next: build the Revival Vault (Science), with 12 free beds.', ''][s2])));
      const s3 = G.myst3 ? G.myst3.stage : 0;
      out.push(h('div', { class: 'card', style: 'margin-top:8px', 'data-myst': 'bloom' }, h5t('spore', 'res-food', 'The Bloom Below' + (s3 >= 4 ? ' · solved' : '')), h('p', null, s3 === 0 ? 'The fossil bloom beds and the warm vents hold something that is not quite dead. Investigate them with the Pathfinder' + (G.myst3 && G.myst3.seen ? ' (' + G.myst3.seen + ' of 2 found)' : '') + '.' : KC.BLOOM[Math.min(3, s3 - 1)]), h('p', null, ['', 'Next: research Mycelial Signalling (Breakthroughs).', 'Next: send the Pathfinder to the Bloom Heart.', 'Next: build the Undergrove (Science).', ''][s3])));
      const s4 = G.myst4 ? G.myst4.stage : 0;
      out.push(h('div', { class: 'card', style: 'margin-top:8px', 'data-myst': 'moon' }, h5t('orbit', 'res-rp', 'The Ninth Moon' + (s4 >= 5 ? ' · solved' : '')), h('p', null, s4 === 0 ? 'Kessa has eight small moons. Keep an eye on the night sky.' : KC.MOON[Math.min(4, s4 - 1)]), h('p', null, ['', 'Next: send the Pathfinder to the Fallen Fragment.', 'Next: research Orbital Forensics (Breakthroughs).', 'Next: send the Pathfinder to the Moonfall Capsule.', 'Next: build the Skyward Relay (Science).', ''][s4])));
      const rl = G.world ? G.world.relics.length : 0;
      out.push(h('div', { class: 'card', style: 'margin-top:8px', 'data-myst': 'orrery' }, h5t('relic', 'res-funds', 'The Orrery Relics' + (G.ms.orrery ? ' · solved' : '')), h('p', null, rl >= 3 ? 'The relics fit together into the key of an ancient orrery.' : 'Expeditions to the pillar ruins on the world map bring back relics (' + rl + ' of 3).'), h('p', null, G.ms.orrery ? '' : rl >= 3 ? 'Next: build the Great Orrery (Science).' : 'Next: send an expedition to the pillar ruins (World → Expeditions).')));
      const DF = DIFFICULTY[G.cfg.difficulty];
      if (!G.st.everColonists) out.push(kv('Sponsor patience', 'colonists needed by sol ' + DF.patience, KC.solOf(G.tick) > DF.patience - 12 ? 'bad' : 'warnc'));
      out.push(sec('History'));
      const cv = h('canvas', { width: 700, height: 220, style: 'width:100%;height:110px;background:#1b1411;border-radius:10px' });
      drawHistory(cv, G); out.push(cv);
      out.push(h('div', { class: 'small mut' }, h('span', { style: 'color:#8fdc8a' }, '— colonists  '), h('span', { style: 'color:#b48cff' }, '— research per sol  '), h('span', { style: 'color:#f6e27a' }, '— funding'), ' (each scaled to its peak)'));
      out.push(sec('Milestones'));
      const list = h('div', { class: 'list' });
      for (const [k, m] of Object.entries(KC.MILESTONES)) list.appendChild(h('div', { class: 'it' }, h('span', { class: 'gk' + (G.ms[k] ? ' on' : '') }, G.ms[k] ? ic('check') : null), h('div', { class: 'grow' }, h('div', { class: G.ms[k] ? 'good' : '' }, m.name), h('div', { class: 'sub' }, m.desc + (m.grant ? ' · grant ' + KC.grantOf(G, k) : ''))), h('span', { class: 'small mut' }, G.ms[k] ? 'sol ' + G.ms[k] : '')));
      out.push(list);
      out.push(sec('Statistics'));
      out.push(kv('Births / deaths', G.st.births + ' / ' + G.st.deaths)); out.push(kv('Arrived / left', G.st.arrived + ' / ' + G.st.left)); out.push(kv('Anomalies investigated', String(G.st.anomalies)));
      out.push(kv('Disasters weathered', String(G.hz.n))); out.push(kv('Export income', fmt(G.st.exportFunds)));
      out.push(kv('Colony', SPONSORS[G.cfg.sponsor].name + ' · ' + COMMANDERS[G.cfg.commander].name + ' · ' + DF.name));
      return out;
    } });
  },
  // 2.4: the colony log lives here too, as the second page: what to do now, and what has happened
  advice(tab) {
    const G = UI.G;
    Sheet.show({ title: () => Sheet.cur && Sheet.cur.tabK === 'log' ? 'Colony log' : 'Advisor', icon: 'advisor', iconCls: 'res-power', tall: true, live: true, tabs: [['now', 'What to do'], ['log', () => UI.unread && Sheet.cur.tabK !== 'log' ? 'Log · new' : 'Log']], tabK: tab || 'now', body: k => {
      if (k === 'log') return this.logBody();
      const items = KC.advice(G), out = [h('p', { class: 'small mut' }, 'What needs attention now, worst first, with a shortcut for each.')];
      const col = { bad: 'var(--bad)', warn: 'var(--warn)', info: 'var(--acc2)' };
      for (const a of items) {
        const acts = [];
        if (a.at) acts.push(h('button', { onclick: () => { R.centerOn(a.at.x, a.at.y); R.addAnim({ k: 'ping', x: Math.floor(a.at.x), y: Math.floor(a.at.y), dur: 1.6 }); Sheet.close(); } }, 'Show'));
        const act = a.act;
        if (act && act.k === 'build' && BUILDINGS[act.type] && KC.unlocked(G, act.type)) acts.push(h('button', { class: 'pri', 'data-advbuild': act.type, onclick: () => { Sound.play('open'); UI.buildAt(act); } }, 'Build ' + BUILDINGS[act.type].name));
        if (act && act.k === 'crawler') acts.push(h('button', { class: 'pri', onclick: () => { const r = KC.sendCrawler(G, act.id, act.to); if (r.err) HUD.toast(r.err, 'warn'); else { HUD.toast('The Drone Crawler is on its way (' + r.len + ' tiles).', 'good'); Sound.play('place'); } Sheet.render(); } }, 'Send Crawler'));
        if (act && act.k === 'module') acts.push(h('button', { class: 'pri', onclick: () => { const r = KC.addModule(G, act.dome, act.type); if (r.err) HUD.toast(r.err, 'warn'); else { Sound.play('place'); HUD.toast(MODULES[act.type].name + ' added to the dome.', 'good'); } Sheet.render(); } }, 'Add ' + MODULES[act.type].name));
        if (act && act.k === 'connect') acts.push(h('button', { class: 'pri', onclick: () => { const r = KC.autoConnect(G, act.id); if (r.err) HUD.toast(r.err, 'warn'); else { HUD.toast('Lines planned: ' + r.tiles + ' tiles. Drones will build them.', 'good'); Sound.play('place'); } Sheet.render(); } }, 'Connect to grid'));
        if (act && act.k === 'tab') acts.push(h('button', { onclick: () => ({ rockets: () => Panels.rockets(act.tab === 'rockets' && (G.contracts.offer || G.contracts.active) ? 'sponsor' : undefined), exports: () => Panels.rockets('exports'), sponsor: () => Panels.rockets('sponsor'), people: () => { if (act.filter) Panels._pf = act.filter; Panels.people(act.sub); }, research: () => Panels.research(), goals: () => Panels.goals(), world: () => Panels.world(act.sub) })[act.tab]() }, 'Open ' + act.tab));
        if (act && act.k === 'prio') acts.push(h('button', { class: 'pri', onclick: () => { for (const id of act.ids) KC.setPrio(G, id, 2); KC.assignJobs(G); Sound.play('tap'); HUD.toast('Set to High priority: workers move there first.', 'good'); Sheet.render(); } }, act.label || 'High priority'));
        if (act && act.k === 'crisis') acts.push(h('button', { class: act.what === 'unration' ? '' : 'pri', 'data-crisis': act.what, onclick: () => { const r = act.what === 'candles' ? KC.burnCandles(G) : act.what === 'shelter' ? KC.takeShelter(G) : act.what === 'drop' ? KC.emergencyDrop(G) : KC.setRation(G, act.what === 'ration'); if (r.err) HUD.toast(r.err, 'warn'); else { Sound.play('place'); KC.assignJobs(G); HUD.update(); } Sheet.render(); } }, act.label));
        // one-tap orders: the crates the text names go into the cargo and Rockets → Cargo opens, ready to launch
        if (act && act.k === 'food') acts.push(h('button', { class: 'pri', 'data-advfood': '1', onclick: () => packCargo({ food: act.crates || Math.max(2, Math.ceil(G.colonists.length * 5 / 20)) }) }, 'Order food'));
        if (act && act.k === 'order') acts.push(h('button', { class: 'pri', 'data-advorder': Object.keys(act.cargo).join(' '), onclick: () => packCargo(act.cargo) }, act.label));
        if (act && act.k === 'event') acts.push(h('button', { class: 'pri', onclick: () => Screens.event() }, 'Decide'));
        if (act && act.k === 'show' && act.what === 'reserve') acts.push(h('button', { onclick: () => Panels.resource('parts') }, 'Reserve'));
        out.push(h('div', { class: 'advi' }, h('div', { class: 'dot', style: 'background:' + col[a.sev] }, ic(SEV_ICON[a.sev])), h('div', { class: 'grow' }, a.text, acts.length ? h('div', { class: 'acts' }, ...acts) : null)));
      }
      return out;
    } });
  },
  exportsBody() {
    const G = UI.G, T = G.trade, out = [], m = KC.exportManifest(G);
    out.push(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h5', { class: 'grow' }, 'Exports'), h('button', { class: G.exportOn ? 'on' : '', 'data-export': 'all', onclick: () => { G.exportOn = !G.exportOn; Sheet.render(); } }, G.exportOn ? 'On' : 'Off')),
      h('p', null, 'Every rocket leaving Kessa carries what you choose to sell. Rare metals and Kessite always fetch full price; made goods flood the market, so their price falls as you sell and recovers over a few sols. Each trip burns 5 local fuel, or the sponsor refuels it and keeps a quarter.'),
      h('p', null, G.exportOn ? (m.value ? 'Next rocket home: ' + Object.keys(m.goods).map(k => m.goods[k] + ' ' + RES[k].name.toLowerCase()).join(', ') + ', about ' + m.value + ' funding' + (m.w ? ' (' + fmt(m.w) + ' / ' + KC.rocketCap(G) + ' hold)' : '') + '.' : 'Nothing to sell at these settings.') : 'Exports are off.'),
      h('div', { class: 'row', style: 'margin-top:6px' }, h('span', { class: 'grow small' }, 'Empty pickup runs: an idle rocket flies out to collect when about 300 funding of exports is waiting'), h('button', { class: T.auto ? 'on' : '', onclick: () => { T.auto = !T.auto; Sheet.render(); } }, T.auto ? 'On' : 'Off'))));
    const lab = v => v < 0 ? 'Off' : v === 0 ? 'All' : '>' + v;
    for (const k of Object.keys(KC.EXPORT)) {
      const E = KC.EXPORT[k], keep = T.keep[k] === undefined ? -1 : T.keep[k], d = KC.demandOf(G, k);
      out.push(h('div', { class: 'card', style: 'margin-top:6px' }, h('div', { class: 'row small' }, h('span', { class: 'grow icv' }, ic(resIcon(k), 'res-' + k), RES[k].name + ' · have ' + fmt(G.res[k])), h('b', { class: E.sat && d < 0.6 ? 'warnc' : '' }, fmt(KC.exportPrice(G, k)) + ' ¤ each' + (E.sat ? ' · market ' + Math.round(d * 100) + '%' : ''))),
        h('div', { class: 'seg', style: 'margin-top:4px' }, ...KC.KEEP_OPTS.map(v => h('button', { class: keep === v ? 'on' : '', 'data-keep': k + ':' + v, onclick: () => { T.keep[k] = v; Sound.play('tap'); Sheet.render(); } }, lab(v))))));
    }
    out.push(h('p', { class: 'small mut', style: 'margin-top:6px' }, '"> 100" sells only what is above 100 (and above the construction reserve). "All" sells everything.'));
    return out;
  },
  sponsorBody() {
    const G = UI.G, out = [], C = G.contracts;
    out.push(h('div', { class: 'card' }, h('h5', null, SPONSORS[G.cfg.sponsor].name), h('div', { class: 'row small' }, h('span', { class: 'grow' }, 'Sponsor confidence'), h('b', null, Math.round(G.conf))), barEl(G.conf / 100, G.conf < 35 ? 'bad' : G.conf < 55 ? 'warn' : ''),
      h('p', null, 'Stipend ' + KC.stipendNow(G) + ' a sol (falls as the colony matures; confidence scales it) · Earth payroll ' + KC.payrollNow(G) + ' a sol for colonists born at home.')));
    if (C.active) { const c = C.active, p = KC.contractProgress(G, c); out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('log', 'res-parts', '' + c.name), h('p', null, c.text + ' Reward ' + c.reward + '.'), barEl(p / c.need), h('p', null, Math.floor(p) + ' / ' + c.need + ' · due sol ' + KC.solOf(c.due) + ' (' + Math.max(0, Math.ceil((c.due - G.tick) / 24)) + ' sols)'))); }
    if (C.offer) { const o = C.offer; out.push(h('div', { class: 'card sel', style: 'margin-top:8px' }, h('h5', null, 'Offer: ' + o.name), h('p', null, o.text + ' Within ' + o.sols + ' sols. Reward ' + o.reward + ' funding; missing it costs sponsor confidence.'),
      h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'grow', onclick: () => { KC.declineContract(G); Sheet.render(); } }, 'Decline'), h('button', { class: 'pri grow', 'data-accept': '1', disabled: !!C.active, onclick: () => { KC.acceptContract(G); Sound.play('good'); Sheet.render(); } }, C.active ? 'Finish the current one first' : 'Accept')))); }
    if (!C.offer && !C.active) out.push(emptyState('rocket', 'No contract on offer', 'The sponsor proposes a new contract every 10 to 16 sols.'));
    const adv = KC.advanceOffer(G);
    out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('funds', 'res-funds', 'Advance' + (adv.err ? '' : ' · ' + adv.amount + ' ¤')),
      h('p', null, G.loan ? 'Repaying ' + G.loan.per + ' a sol, ' + Math.round(G.loan.left) + ' still owed.' : adv.err ? adv.err : 'The sponsor can advance ' + adv.amount + ' funding now, repaid as ' + adv.repay + ' over ' + adv.sols + ' sols out of later stipends. Asking costs a little confidence. Meant for emergencies.'),
      G.loan || adv.err ? null : h('button', { class: 'pri', 'data-advance': '1', style: 'margin-top:6px', onclick: () => Modal.show('Take an advance?', [h('p', null, 'Get ' + adv.amount + ' funding now. ' + adv.repay + ' will be held back over the next ' + adv.sols + ' sols.')], [['Cancel'], ['Take it', () => { const r = KC.takeAdvance(G); if (r.err) HUD.toast(r.err, 'warn'); else Sound.play('good'); Sheet.render(); }, 'pri']]) }, 'Ask for an advance')));
    out.push(sec('Buy from the sponsor'));
    out.push(h('div', { class: 'card' }, h5t('rp', 'res-rp', 'Research grant · ' + KC.grantPrice(G) + ' ¤'), h('p', null, 'Universities at home add ' + KC.grantAmount(G) + ' research. Each grant costs more than the last.'),
      h('button', { class: 'pri', style: 'margin-top:6px', disabled: G.funds < KC.grantPrice(G), onclick: () => { const r = KC.buyGrant(G); if (r.err) HUD.toast(r.err, 'warn'); else Sound.play('tech'); Sheet.render(); } }, 'Buy grant')));
    this._rs = this._rs || 'engineer';
    out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('people', 'res-pop', 'Recruiting drive · ' + KC.recruitPrice(G) + ' ¤'), h('p', null, 'Adds six applicants with the specialization you need.'),
      h('div', { class: 'tabs wrap', style: 'padding:6px 0' }, ...Object.keys(SPECS).filter(k => k !== 'none').map(k => h('button', { class: this._rs === k ? 'on' : '', onclick: () => { this._rs = k; Sheet.render(); } }, ic(k, 'sp-' + k), SPECS[k].name))),
      h('button', { class: 'pri', disabled: G.funds < KC.recruitPrice(G), onclick: () => { const r = KC.recruit(G, this._rs); if (r.err) HUD.toast(r.err, 'warn'); else Sound.play('good'); Sheet.render(); } }, 'Recruit ' + SPECS[this._rs].name.toLowerCase() + 's')));
    out.push(h('div', { class: 'card', style: 'margin-top:8px' }, h5t('star', 'res-funds', 'Independence buyout · ' + KC.buyoutCost(G) + ' ¤'), h('p', null, 'Declaring independence means buying out the sponsor\'s stake. Keep this much funding when every other goal is met.')));
    return out;
  },
  gameMenu() {
    Sheet.show({ title: 'Kessa Colony', icon: 'menu', body: () => h('div', { class: 'pick' },
      h('button', { onclick: () => { Sheet.close(); } }, 'Resume', h('p', null, 'Back to the colony.')),
      h('button', { 'data-menu': 'save', onclick: () => Screens.saves('save') }, 'Save game', h('p', null, 'Five manual slots plus the autosave.')),
      h('button', { onclick: () => Screens.saves('load') }, 'Load game', h('p', null, 'Continue another colony.')),
      h('button', { onclick: () => Screens.exportSave() }, 'Export / import', h('p', null, 'Copy the colony as text, or paste one in.')),
      h('button', { onclick: () => Screens.settings() }, 'Settings', h('p', null, 'Sound, music, tips, graphics.')),
      h('button', { onclick: () => Screens.help() }, 'Help', h('p', null, 'How Kessa works.')),
      h('button', { class: 'danger', onclick: () => Modal.confirm('Leave this colony?', 'The colony is autosaved. You can continue it from the main menu.', () => { Saves.write('auto', UI.G); UI.G = null; $('#hud').hidden = true; Sheet.close(); Screens.main(); }) }, 'Main menu', h('p', null, 'Autosaves first.'))) });
  },
});
// put crates into the next rocket (up to its hold) and open the cargo list
function packCargo(want) {
  const G = UI.G, o = UI.order = UI.order || { cargo: {}, ark: new Set() }, sum = c => KC.orderSummary(G, c, [...o.ark]), got = [];
  for (const k in want) { let n = o.cargo[k] || 0; while (n < want[k] && sum(Object.assign({}, o.cargo, { [k]: n + 1 })).w <= sum(o.cargo).cap) o.cargo[k] = ++n; if (n) got.push(n + ' × ' + CARGO[k].name.toLowerCase()); }
  Sound.play('open'); Panels.rockets('cargo');
  HUD.toast(got.length ? got.join(', ') + ' in the cargo: tap Launch to send it.' : 'The hold is full.', got.length ? 'info' : 'warn');
}
function bestApplicants(G) {
  const want = { engineer: 3, scientist: 2.6, botanist: 3, geologist: 2.2, medic: 1.2, security: 1.2, none: 1.5 }, have = {};
  for (const c of G.colonists) have[c.spec] = (have[c.spec] || 0) + 1;
  const sc = a => a.traits.reduce((s, t) => s + (TRAITS[t].good ? 2 : -3), 0) + want[a.spec] / (1 + (have[a.spec] || 0) / 6) - (a.age > 50 ? 1.5 : 0);
  // 2.3: never more than there are free beds (counting people already on the way), so Pick best does not trip the ark check
  const homes = [...(G._domes || new Map()).values()].reduce((s, I) => s + I.cap, 0), inbound = G.rockets.reduce((s, r) => s + (r.st === 'out' ? r.ark.length : 0), 0), free = homes - G.colonists.length - inbound;
  // 2.4: and no more than the farms can feed, unless that would leave the ark nearly empty (the ark check then names the remedy)
  const P = KC.foodPlan(G), fed = Math.floor((P.full + P.wip) * 0.95 - P.need), n = free > 0 ? Math.min(KC.arkSize(G), free) : KC.arkSize(G);
  return G.applicants.slice().sort((a, b) => sc(b) - sc(a)).slice(0, fed >= 4 ? Math.min(n, fed) : n);
}
function drawHistory(cv, G) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, hs = G.hist;
  c.fillStyle = '#1b1411'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#3a2d25'; c.lineWidth = 1; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(0, H * k / 4); c.lineTo(W, H * k / 4); c.stroke(); }
  if (hs.length < 2) { c.fillStyle = '#b8a597'; c.font = '24px sans-serif'; c.fillText('History appears after the first sols.', 20, H / 2); return; }
  const series = [[h2 => h2.pop, '#8fdc8a'], [h2 => h2.rp, '#b48cff'], [h2 => h2.funds, '#f6e27a']];
  for (const [f, col] of series) {
    const mx = Math.max(1, ...hs.map(f));
    c.strokeStyle = col; c.lineWidth = 3; c.beginPath();
    hs.forEach((x, i) => { const px = i / (hs.length - 1) * (W - 10) + 5, py = H - 8 - f(x) / mx * (H - 20); if (i) c.lineTo(px, py); else c.moveTo(px, py); });
    c.stroke();
  }
  c.fillStyle = '#8fdc8a'; c.font = 'bold 22px sans-serif'; c.fillText('peak ' + Math.max(...hs.map(x => x.pop)) + ' colonists', 12, 26);
}
