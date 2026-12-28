// Finding somebody, holding a finger on them, and having a conversation. node tests/e2e/talk.mjs [folder for screenshots]
import { Player, browser, server, sleep } from './lib.mjs';
const until = async (f, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(80); } return false; };
const out = process.argv[2], host = await server(Number(process.env.PORT ?? 8151)), b = await browser(); let bad = 0;
await Promise.all([[844, 390], [390, 844]].map(async ([width, height]) => {
  const p = await Player.open(b, host.url, { width, height }), say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${width}x${height} ${what}`); }, snap = (k) => out && p.page.screenshot({ path: `${out}/${width}-${k}.png` });
  await p.tapText('Play alone'); await p.start('B', 'Bartender'); await sleep(2500); let asked = new Map(), met = false, several = 0, chose = 0; await p.s(() => { const { hud } = window.deadshift, was = hud.radial.bind(hud); hud.radial = (x, y, l) => { window.offered = l.length; was(x, y, l); }; });
  const folk = () => p.s(() => { const { st } = window.deadshift; return [...st.things.values()].filter((q) => q.p === 'Human' && q.id !== st.me).map((q) => ({ id: q.id, x: q.x, y: q.y, d: Math.hypot(q.x - st.x, q.y - st.y) })).sort((a, c) => a.d - c.d); });
  for (let i = 0; i < 70 && !met; i++) {
    const tried = (z) => (asked.get(z.id) ?? 0) < 3, was = (await folk()).filter(tried); await sleep(300); const all = (await folk()).filter(tried), still = all.filter((q) => was.some((z) => z.id === q.id && Math.hypot(z.x - q.x, z.y - q.y) < 0.05)), near = still.length ? still : all, w = near[i % Math.min(3, near.length || 1)]; /* somebody standing still, if anybody is */ if (!w) { await sleep(2000); continue; } if (w.d > 1.8 && !(await p.walk(w.x, w.y, 1.2, 5000))) { await sleep(500); }
    const q = (await folk()).find((z) => z.id === w.id); if (!q || q.d > 3) continue; if (q.d < 1.5) asked.set(q.id, (asked.get(q.id) ?? 0) + 1); /* the cat has nothing to say */ const [px, py] = await p.s(([x, y]) => window.deadshift.view.toScreen(x, y), [q.x, q.y]); await p.s(() => { window.offered = 0; }); await p.hold(px, py); await sleep(150); if (await p.s(() => window.offered > 1)) { several++; if (!(await p.s(() => !!document.querySelector('#radial .pick')))) chose++; } const auto = await p.s(() => document.querySelector('#radial').classList.contains('held')); if (auto) say(false, 'the menu wakes up once the finger lifts'); await sleep(400);
    met = await p.s(() => { const pick = [...document.querySelectorAll('#radial .pick button')].find((e) => e.querySelector('i')); if (pick) pick.click(); return [...document.querySelectorAll('#radial button')].some((e) => e.textContent === 'Talk'); }); if (!met) await p.s(() => window.deadshift.hud.closeRadial());
  }
  say(!chose, `lifting the finger chooses nothing by itself (${several} lists)`); say(met, 'holding on somebody offers to talk'); if (met) {
    await snap('ring'); await p.s(() => [...document.querySelectorAll('#radial button')].find((e) => e.textContent === 'Talk').click()); await sleep(500);
    const name = await p.s(() => document.querySelector('#sheet h2')?.textContent ?? document.querySelector('#sheet').textContent.slice(0, 40)); say(/Talk to/.test(name), `the panel names them (${name})`); let got = 0; const heard = [], first = /Talk to (\w+)/.exec(name)?.[1] ?? '';
    for (const re of ['about yourself', 'afraid', 'think about']) { const n = await p.s(() => window.deadshift.hud.lines.length); const ok = await p.s((r) => { const e = [...document.querySelectorAll('.quick button')].find((q) => q.textContent.includes(r)); e?.click(); return !!e; }, re); if (!ok) break; if (await until(() => p.s(([n, f]) => window.deadshift.hud.lines.slice(n).some((l) => l.n?.startsWith(f) && /local|emote/.test(l.ch)), [n, first]), 9000)) got++; heard.push(...await p.s(([n, f]) => window.deadshift.hud.lines.slice(n).filter((l) => l.n?.startsWith(f)).map((l) => l.x), [n, first])); await sleep(600); }
    say(got > 0, `they answer (${got} of 3): ${heard.join(' / ')}`); await snap('talk');
  }
  say(!p.errors.length, `no errors ${p.errors}`); await p.c.close();
}));
await b.close(); host.stop(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
