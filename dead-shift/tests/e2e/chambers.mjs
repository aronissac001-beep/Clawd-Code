// The gas chamber console by finger: a whole burn, while every gauge on it is moving.
// node tests/e2e/chambers.mjs [WxH]
import { spawn } from 'node:child_process';
import { browser, sleep } from './lib.mjs';
const [W, H] = (process.argv[2] ?? '390x844').split('x').map(Number), P = process.env.PORT ?? 8520, h = spawn('node', ['tests/e2e/stage.ts', '7'], { env: { ...process.env, PORT: P }, stdio: ['ignore', 'pipe', 'inherit'] }); let bad = 0;
const check = (n, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, more); };
try {
  await new Promise((o) => h.stdout.once('data', o)); const js = async (v) => (await fetch(`http://localhost:${P}/do?what=js&v=${encodeURIComponent(v)}`)).json();
  const b = await browser(), c = await b.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, serviceWorkers: 'block' }), p = await c.newPage(), err = []; p.on('pageerror', (e) => err.push(e.message));
  await p.goto(`http://localhost:${P}/?join=TEST`); await p.waitForSelector('.desk,#menu button'); await p.getByText('Start the shift', { exact: true }).click(); await p.waitForFunction(() => window.deadshift.hud && window.deadshift.st.things.size > 3); await sleep(400); await p.locator('#tip .link').click({ timeout: 800 }).catch(() => {});
  // From outside the glass first, with an Atmospherics card and nothing else: the button on the wall, and a tap on the igniter itself.
  const at = async (x, y) => { const q = await p.evaluate(([x, y]) => window.deadshift.view.toScreen(x, y), [x, y]), [X, Y] = Array.isArray(q) ? q : [q.x, q.y]; await p.touchscreen.tap(X, Y); await sleep(700); }, shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/chambers-${W}-${n}.png` });
  const where = await js("const f=(p)=>{const q=[...w.ents.values()].find(o=>o.p===p);return [q.x,q.y]};const c=w.wornId(e);if(c)c.access=['Atmospherics'];b.seat=0;const o=f('ButtonIgniter');w.moveTo(e,o[0],o[1]-1);return {b:o,i:f('ChamberIgniter'),s:f('ButtonChamberDoor')}"), lit = () => js("return [...w.ents.values()].some(q=>q.p==='ChamberIgniter'&&q.on)"); await sleep(1500); await shot('glass');
  const was0 = await lit(); await at(...where.b); check('the button by the glass works the igniter', (await lit()) !== was0); await at(...where.i); check('so does tapping the igniter through the glass', (await lit()) === was0); if (!(await lit())) await at(...where.b); await shot('spark');
  await sleep(400); await shot('after'); if (await lit()) await at(...where.b); check('and off again', !(await lit()));
  await js("const d=[...w.ents.values()].find(q=>q.p==='ComputerChambers');globalThis.D=d;w.opens=()=>true;b.seat=0;w.moveTo(e,d.x,d.y+1);b.ui=d.id;return 1"); await p.waitForSelector('.tanks');
  const sees = () => js("const o={};for(const i of w.fittings){const q=w.get(i);if(/VolumePump|Valve/.test(q.p))o[Math.floor(q.x)+','+Math.floor(q.y)]=!!q.on}return Object.values(o).filter(Boolean).length");
  const open = async (n) => { const q = p.locator('.tank', { hasText: n }); if ((await q.getAttribute('aria-expanded')) !== 'true') await q.tap(); await p.waitForSelector('.valves'); }, tap = async (n) => { await p.locator('.valves .ctl', { hasText: n }).getByRole('switch').tap(); await sleep(350); };
  await open('Oxygen'); await tap('Let out'); check('oxygen runs into the gas line', (await sees()) === 1); await open('Plasma'); await p.getByLabel('Less: How fast').tap(); await sleep(300); await tap('Let out'); check('so does plasma', (await sees()) === 2);
  await open('Burn'); await tap('Take in'); check('and the burn chamber takes it', (await sees()) === 3); await sleep(4000); await tap('Take in'); check('until it is shut again', (await sees()) === 2);
  const top = () => p.evaluate(() => document.querySelector('#sheet .body').scrollTop), was = await top(); await sleep(1500); check('the page stays where it was scrolled to', Math.abs((await top()) - was) < 3, `${was}`);
  await tap('Igniter'); await sleep(500); check('the igniter is on', await js("return [...w.ents.values()].some(q=>q.p==='ChamberIgniter'&&q.on)")); check('and the console says so', /igniter on/.test(await p.locator('.tanklist li.on').innerText()));
  await tap('Door to space'); await sleep(1500); check('the space door opens', await js("return [...w.ents.values()].some(q=>q.p==='BlastDoor'&&q.door.state===2)")); await tap('Door to space'); await sleep(1500); check('and shuts', await js("return ![...w.ents.values()].some(q=>q.p==='BlastDoor'&&q.door.state===2)"));
  const small = await p.evaluate(() => [...document.querySelectorAll('.tanks button')].filter((q) => { const r = q.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).length); check('every button is big enough for a finger', !small, `${small}`);
  check('nothing sticks out sideways', await p.evaluate(() => { const s = document.querySelector('#sheet .body'); return s.scrollWidth <= s.clientWidth + 1; })); check('no errors', !err.length, err.join(' | ')); await b.close();
} catch (e) { bad++; console.log('FAIL', e.message.slice(0, 400)); } finally { h.kill(); }
console.log(bad ? `${bad} bad` : 'all good'); process.exit(bad ? 1 : 0);
