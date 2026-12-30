// The small machines and the table games on a phone, both ways up. node tests/e2e/desks.mjs [folder for screenshots]
import { Player, browser, server, sleep } from './lib.mjs';
const out = process.argv[2], host = await server(Number(process.env.PORT ?? 8171)), b = await browser(); let bad = 0;
const sit = (n, chips, bet, on, last, cards) => [n, chips, bet, on, last, cards], back = 'RNBQKBNR', B = [...`${back.toLowerCase()}pppp.ppp............p.......P...........PPPP.PPP${back}`];
const U = {
  chess: { kind: 'game', g: 'chess', title: 'Chess', you: 0, on: true, msg: 'Mara plays e5.', turn: 0, left: 40, room: false, held: false, seats: [['Ada Quill', ''], ['Mara Voss', '']], b: B, last: [12, 28], go: [[62, 45], [62, 47], [61, 52], [61, 43], [61, 34], [59, 52]], check: -1 },
  poker: { kind: 'game', g: 'poker', title: 'Poker', you: 0, on: true, msg: 'Boyd raises to 40.', turn: 0, left: 30, room: true, held: false, seats: [sit('Ada Quill', 160, 20, true, 'calls', ['A♠', 'K♥']), sit('Boyd Dunmore', 240, 40, true, 'raises', ['', '']), sit('Celeste Zielinski', 0, 0, false, 'folds', ['', ''])], table: ['10♥', 'J♠', '2♦'], board: [32, 37, 2], mine: [48, 45], pot: 85, owe: 20, raise: 20, button: 1 },
  dice: { kind: 'game', g: 'dice', title: "Liar's dice", you: 0, on: true, msg: 'Boyd says 3 dice show 4.', turn: 0, left: 30, room: false, held: false, seats: [['Ada Quill', 5, '', [1, 4, 4, 6, 2]], ['Boyd Dunmore', 4, '3 × 4', []], ['Mara Voss', 0, '', []]], bid: [3, 4], bidder: 1, total: 9 },
  juke: { kind: 'juke', on: true, now: 2, tunes: ['Slow Boat to Nowhere', 'Overtime Waltz', 'The Vent Song', 'Company Anthem, Verse Nine', 'Dance of the Mop', 'Late for the Shuttle', "Somebody Else's Birthday", 'Two Ducks and a Forklift'] },
  power: { kind: 'desk', note: 'The engine is not running. No rooms dark.', rows: [['Battery bank 1', '18%, in 0 W, out 41.2 kW', 1], ...['Robotics Laboratory', 'Medbay', 'Hydroponics', 'Conference Room', 'Bridge', 'Warden’s Office', 'Atmospherics', 'Cargo Bay'].map((n, i) => [n, `${12 + i * 9}%, 2.${i} kW`, i ? 0 : 1])] },
  rcd: { kind: 'desk', title: 'Rapid builder', note: '26 of 30 matter. Choose, then tap where it goes.', btns: ['Wall · 4', 'Steel floor · 1', 'Plating · 1', 'Grille · 4', 'Window · 3', 'Reinforced window · 4', 'Airlock · 4', 'Glass airlock · 4', 'Firelock · 4', 'Light tube · 2', 'Low-voltage cable · 1', 'Take apart · 6'].map((n, i) => ['pick', i, '', n, i ? 0 : 1]) },
  heater: { kind: 'desk', rows: [['Room', '14 °C'], ['State', 'Heating']], btns: [['on', 0, '', 'Switch off', 1], ['mode', 0, '', 'Auto', 1], ['mode', 1, '', 'Heat', 0], ['mode', 2, '', 'Cool', 0], ['power', 0, '', 'Low', 0], ['power', 1, '', 'Medium', 1], ['power', 2, '', 'High', 0]], steps: [['Set to', '20 °C', 'temp', 288, 298]] },
  intercom: { kind: 'desk', note: 'Open to everybody on Common. It says where it was used, not who by.', ask: { do: 'speak', label: 'What to say', go: 'Say it', max: 200 } },
  mirror: { kind: 'mirror', hair: 'bun', color: '#1c1815', beard: '', hairs: ['bob', 'bobcurl', 'braid', 'braided', 'bun', 'curls', 'doublebun', 'highponytail', 'long', 'longfringe', 'pixie', 'ponytail'], colors: ['#1c1815', '#3a2618', '#a33f1f'], beards: [''] },
  map: { kind: 'desk', title: 'Station map', map: 1 },
};
await Promise.all([[844, 390], [390, 844]].map(async ([width, height]) => {
  const p = await Player.open(b, host.url, { width, height }), say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${width}x${height} ${what}`); };
  await p.tapText('Play alone'); await p.start('B', 'Passenger'); await sleep(2500);
  for (const [k, u] of Object.entries(U)) {
    const r = await p.s((u) => { const { hud } = window.deadshift; hud.open2('panel', { id: 999999, p: 'Jukebox', n: 'machine', ...u }); const s = document.querySelector('#sheet'), b = s?.getBoundingClientRect(), body = s?.querySelector('.body') ?? s, small = [...(s?.querySelectorAll('button') ?? [])].filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.width < 30 || q.height < 30); }).map((e) => e.textContent + e.className); return { on: !!b?.width, wide: body ? body.scrollWidth - body.clientWidth : 0, small, h: b?.height, off: b ? b.right > innerWidth + 1 || b.left < -1 : 1 }; }, u);
    await sleep(120); if (out) await p.page.screenshot({ path: `${out}/${width}-${k}.png` }); say(r.on && r.wide <= 1 && !r.off && !r.small.length, `${k} fits and can be tapped${r.small.length ? ` (small: ${r.small.slice(0, 3)})` : ''}${r.wide > 1 ? ` (${r.wide} too wide)` : ''}`);
  }
  await p.s(() => { const { hud } = window.deadshift; hud.close(); hud.open('build'); }); await sleep(900);
  for (let i = 0; i < 12; i++) {
    const r = await p.s((i) => { const s = document.querySelector('#sheet'), tabs = [...s.querySelectorAll('.chips button')], t = tabs[i]; if (!t) return null; t.click(); const n = document.querySelector('#sheet'), body = n.querySelector('.body') ?? n, b = n.getBoundingClientRect(); return { tab: t.textContent, tabs: tabs.length, wide: body.scrollWidth - body.clientWidth, off: b.right > innerWidth + 1 || b.bottom > innerHeight + 1, rows: body.querySelectorAll('button').length }; }, i); if (!r) { say(i > 2, `making things has its tabs (${i})`); break; }
    await sleep(120); if (out) await p.page.screenshot({ path: `${out}/${width}-build${i}.png` }); say(r.wide <= 1 && !r.off && (r.tab === 'Ready' || r.rows > 0), `making things, ${r.tab}, fits`);
  }
  const errs = p.errors ?? []; say(!errs.length, `no errors ${errs.slice(0, 2)}`);
}));
await b.close(); host.stop(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
