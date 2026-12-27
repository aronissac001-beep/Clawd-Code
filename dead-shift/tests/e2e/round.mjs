// The shape of a round on a phone: the call to work for the other side, the shop, handcuffs, records, the shuttle, and the end.
// node tests/e2e/round.mjs
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { Player, browser, sleep } from './lib.mjs';
const shots = process.env.SHOTS ?? 'shots', port = Number(process.env.PORT ?? 8190), W = Number(process.env.W ?? 390), H = Number(process.env.H ?? 844); mkdirSync(shots, { recursive: true });
const host = spawn('node', ['tests/e2e/stage.ts', process.env.SEED ?? '7'], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] }); process.once('exit', () => host.kill()); await new Promise((r) => host.stdout.once('data', r));
const url = `http://localhost:${port}`, say = async (what, v = '') => { const r = await fetch(`${url}/do?what=${what}&v=${encodeURIComponent(v)}`), t = await r.text(); if (!r.ok) throw new Error(t); return JSON.parse(t); };
const b = await browser(), p = await Player.open(b, `${url}/?join=TEST`, { width: W, height: H }, Number(process.env.SCALE ?? 1));
let failed = 0; const check = (ok, what, x = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${x}`); if (!ok) failed++; };
const shot = (n) => p.page.screenshot({ path: `${shots}/round-${n}.png` }), text = (s) => p.page.locator(s).first().innerText().catch(() => ''), close = () => p.page.locator('#sheet header .round').tap().catch(() => {});
await p.page.waitForSelector('.desk'); await p.tapText('Ask for it'); await shot('00-jobs'); await p.start('T', 'Passenger');
check(!(await p.page.locator('#b-pda.secret').count()), 'nobody is a traitor before the call');
await say('traitor'); await p.page.waitForSelector('#hired'); await shot('01-hired'); await p.tapText('Read the orders'); await p.page.waitForSelector('.goals'); await shot('02-orders');
check((await text('.tc')).startsWith('20'), 'twenty telecrystals to spend'); await p.page.locator('.wares .pill.hot').first().scrollIntoViewIfNeeded(); await shot('03-shop'); await p.page.locator('.wares .pill.hot').first().tap(); await sleep(500);
check(!(await text('.tc')).startsWith('20'), 'buying costs crystals', await text('.tc')); await close();
await say('cuff'); await p.page.waitForFunction(() => /Struggle/.test(document.querySelector('#quick').textContent)); await sleep(300); await shot('04-cuffed'); await p.tapText('Struggle free'); await sleep(600); check(/loose/i.test(await text('#work')), 'you can work the cuffs loose', await text('#work'));
await say('free'); await say('card'); await say('open', 'ComputerCriminalRecords'); await p.page.waitForSelector('.recs', { timeout: 8000 }); await shot('05-records'); await p.page.locator('.recs button').nth(3).tap(); await p.page.waitForSelector('.prints'); await shot('06-record'); await close();
await say('open', 'ComputerComms$'); await p.page.waitForSelector('#sheet .stack', { timeout: 8000 }); await shot('07-comms'); await p.page.getByLabel('Announcement').fill('Testing, testing.'); await p.tapText('Announce it'); await p.page.waitForSelector('#news'); await say('call'); await p.page.waitForFunction(() => /Evac/.test(document.querySelector('#news')?.textContent)); await sleep(400); await shot('08-called');
check(/Shuttle in/.test(await text('#ship')), 'the clock counts down', await text('#ship')); await close(); await say('at', '58.5,26.5'); await sleep(800); await say('boom', '4,60'); await sleep(140); await shot('09-boom'); await sleep(900); await shot('10-after');
await p.page.locator('#b-pda').tap(); await p.tapText('Map'); await shot('11-map'); await close();
for (let i = 0; i < 22 && !/leaves/.test(await text('#ship')); i++) { await say('skip', '30'); await sleep(250); } check(/leaves/.test(await text('#ship')), 'the shuttle docks', await text('#ship')); await shot('12-docked');
const dock = await p.s(() => { const M = window.deadshift.MAP.dock; return M && [M.in, window.deadshift.MAP.w]; }); if (dock) { await say('at', `${(dock[0] % dock[1]) + 0.5},${Math.floor(dock[0] / dock[1]) + 0.5}`); await sleep(1500); await shot('13-shuttle'); }
await say('kill'); await sleep(1200); await shot('14-dead'); if (await p.page.getByText('Stay', { exact: true }).count()) { await p.tapText('Stay'); await p.page.getByLabel('Watch the next one').tap(); await sleep(1500); await shot('15-ghost'); check((await text('#watched')) !== 'Your body', 'ghosts can follow others', await text('#watched')); }
await say('end'); await p.page.waitForSelector('#end'); await sleep(500); await shot('16-end'); await p.page.evaluate(() => { document.querySelector('#end').scrollTop = 700; }); await sleep(200); await shot('17-end'); await p.page.evaluate(() => { document.querySelector('#end').scrollTop = 1e6; }); await sleep(200); await shot('18-end');
await p.tapText('Next shift'); await p.page.waitForSelector('.desk', { timeout: 30000 }); check(true, 'a new shift opens'); await p.start('T', 'Passenger'); await sleep(1000); await shot('19-again'); check((await text('#ship')) === '' && !(await p.page.locator('#b-pda.secret').count()), 'nothing is left over from the last one');
check(!p.errors.length, 'no errors', p.errors.slice(0, 3).join(' | ')); await b.close(); host.kill(); process.exit(failed ? 1 : 0);
