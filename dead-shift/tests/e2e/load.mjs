// How many people can a small server hold? Bots on real sockets walk about; reports how evenly the server's updates arrive.
// node tests/e2e/load.mjs <url> <players> <seconds> [shifts]
import { WebSocket } from 'ws';
import { encodeInputs } from '../../sim/wire.ts';
const [url, people, secs, shifts] = [process.argv[2], Number(process.argv[3] ?? 4), Number(process.argv[4] ?? 12), Number(process.argv[5] ?? 1)];
const state = async () => (await fetch(url + '/healthz')).json(), codes = [];
for (let i = 0; i < shifts; i++) codes.push((await (await fetch(url + '/api/rooms', { method: 'POST', body: '{}' })).json()).code);
const gaps = []; let bytes = 0, closed = 0, measuring = false;
await Promise.all(Array.from({ length: people }, async (_, n) => {
  const ws = new WebSocket(`${url.replace('http', 'ws')}/ws?room=${codes[n % shifts]}`); ws.binaryType = 'nodebuffer'; let last = 0, seq = 0, turn = 0, dir = [127, 0];
  ws.on('close', () => { closed++; }); ws.on('error', (e) => console.log(String(e)));
  await new Promise((ok) => ws.once('open', ok));
  ws.send(JSON.stringify({ t: 'hello', token: `loadtest-${process.pid}-${n}-`.padEnd(32, 'x') }));
  await new Promise((ok) => ws.on('message', (d, binary) => {
    bytes += d.length; const now = performance.now();
    if (!binary) { const m = JSON.parse(d); if (m.t === 'lobby') ws.send(JSON.stringify({ t: 'join', job: 'Passenger' })); if (m.t === 'welcome') ok(); return; }
    if (last && measuring) gaps.push(now - last); last = now;
  }));
  setInterval(() => { if (++turn % 25 === 0) dir = [[127, 0], [-127, 0], [0, 127], [0, -127]][Math.floor(Math.random() * 4)]; ws.send(encodeInputs(seq, [{ dx: dir[0], dy: dir[1], run: true }])); seq = (seq + 1) & 0xffff; }, 50);
}));
await new Promise((r) => setTimeout(r, 2000)); const before = await state(); measuring = true; bytes = 0; await new Promise((r) => setTimeout(r, secs * 1000)); const after = await state();
gaps.sort((a, b) => a - b); const q = (f) => Math.round(gaps[Math.floor(gaps.length * f)]);
console.log(JSON.stringify({ people, shifts, updatesPerSecond: +(gaps.length / people / secs).toFixed(1), gapMs: { mid: q(0.5), p99: q(0.99), worst: q(0.9999) }, lostClockMs: after.behindMs - before.behindMs, kbPerSecondEach: +(bytes / 1024 / secs / people).toFixed(2), closed }));
process.exit(0);
