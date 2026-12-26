// TARGET=<port> measures a server that is already running, such as a container with very little CPU.
// Counts any frame in which the picture of your own character moves further than running plus a glide allows.
// A bad line: 200 ms round trip, 3% of packets delayed by a resend. Is walking still smooth, and what does it cost?
import { Player, browser, cable, server, sleep } from './lib.mjs';
const P = Number(process.env.PORT ?? 8140), T = Number(process.env.TARGET ?? 0), host = T ? { url: `http://localhost:${T}`, stop() {} } : await server(P), line = await cable(P + 1, T || P, { delay: 100, loss: 0.03 }), b = await browser();
const code = (await (await fetch(host.url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()).code;
const p = await Player.open(b, `${line.url}/?join=${code}`, { width: 390, height: 844 }); let bytes = 0;
await p.cdp.send('Network.enable'); p.cdp.on('Network.webSocketFrameReceived', (e) => { bytes += e.response.opcode === 2 ? e.response.payloadData.length * 0.75 : e.response.payloadData.length; });
await p.start('S', 'Passenger'); await sleep(1500); bytes = 0; const t0 = Date.now();
await p.s(() => { window.trace = []; const f = () => { const v = window.deadshift.view; window.trace.push([performance.now(), v.cx, v.cy]); requestAnimationFrame(f); }; f(); });
const went = await p.walk(30.5, 25.5, 0.35, 35000), secs = (Date.now() - t0) / 1000;
const r = await p.s(() => { const log = []; let snap = 0, worst = 0, far = 0; for (let i = 1; i < trace.length; i++) { const [a, x, y] = trace[i - 1], [b, u, v] = trace[i], d = Math.hypot(u - x, v - y), max = 11.5 * Math.min(100, b - a) / 1000; far += d; if (d > max + 0.2) { snap++; worst = Math.max(worst, d); log.push([+(b - trace[0][0]).toFixed(0), x.toFixed(2), y.toFixed(2), u.toFixed(2), v.toFixed(2), Math.round(b - a)]); } } return { log, frames: trace.length, snap, worst, far }; });
const fps = await p.s(() => window.deadshift.stats.fps), kb = bytes / 1024 / secs;
console.log(JSON.stringify({ went, secs, ...r, fps: Math.round(fps), kbPerSecond: +kb.toFixed(2) }));
const ok = went && r.snap === 0 && kb < 15 && !p.errors.length; console.log(ok ? 'ok' : `FAIL ${p.errors}`);
await b.close(); line.stop(); host.stop(); process.exit(ok ? 0 : 1);
