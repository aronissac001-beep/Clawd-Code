// Complaining, and answering the crew with one tap. node tests/e2e/reply.mjs [folder for screenshots]
import { Player, browser, server, sleep } from './lib.mjs';
const out = process.argv[2], host = await server(Number(process.env.PORT ?? 8161)), b = await browser(); let bad = 0;
await Promise.all([[844, 390], [390, 844]].map(async ([width, height]) => {
  const p = await Player.open(b, host.url, { width, height }), say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${width}x${height} ${what}`); };
  const press = (re) => p.s((r) => { const e = [...document.querySelectorAll('.quick button')].find((q) => new RegExp(r).test(q.textContent)); e?.click(); return !!e; }, re), gold = () => p.s(() => [...document.querySelectorAll('.quick .reply')].map((e) => e.textContent));
  await p.tapText('Play alone'); await p.start('B', 'Passenger'); await sleep(2500); await p.s(() => document.querySelector('#b-chat').click()); await sleep(400);
  say(await press('fed up'), 'there is a way to complain'); await sleep(1200); const next = await gold(); say(next.some((t) => /Enough is enough/.test(t)), `and then to act on it (${next.join(' / ')})`); await sleep(9000);
  const heard = await p.s(() => window.deadshift.hud.lines.map((l) => `${l.n}: ${l.x}`)); say(heard.some((l) => /fed up/.test(l)), 'the complaint was said aloud'); console.log('    ', heard.slice(-5).join(' | ').slice(0, 260));
  await p.s(() => { const { hud, st } = window.deadshift, me = st.things.get(st.me).extra.n.split(' ')[0]; hud.chat({ n: 'Mara Voss', x: `${me}, did you take the multitool from Engineering Bay?`, ch: 'local', id: 0 }); hud.drawChat(true); }); await sleep(200);
  const l = await gold(); say(l.some((t) => /it was not me/.test(t)) && l.some((t) => /it was me/.test(t)), `accused, they can deny it or own up (${l.join(' / ')})`); const small = await p.s(() => [...document.querySelectorAll('.quick .reply')].filter((e) => e.getBoundingClientRect().height < 40).length); say(!small, 'the buttons are big enough for a thumb');
  if (out) await p.page.screenshot({ path: `${out}/${width}-reply.png` }); say(await press('it was not me'), 'and tap it'); await sleep(800); say(await p.s(() => window.deadshift.hud.lines.some((q) => /it was not me/.test(q.x))), 'the answer is said aloud'); say(!p.errors.length, `no errors ${p.errors}`); await p.c.close();
}));
await b.close(); host.stop(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
