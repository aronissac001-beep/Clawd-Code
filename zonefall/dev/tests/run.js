// Runs the checks in this folder: node dev/tests/run.js [name ...]
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
(async () => {
  const want = process.argv.slice(2), all = fs.readdirSync(__dirname).filter(f => f.startsWith('t_') && f.endsWith('.js')).map(f => f.slice(2, -3));
  const names = want.length ? want : all; let bad = 0;
  const srv = await L.serve(), base = `http://127.0.0.1:${srv.port}`, browser = await L.launch();
  for (const n of names) {
    const t0 = Date.now(), fails = []; let done = 0;
    const ok = (c, what, extra) => { done++; if (!c) { fails.push(what + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('   ✗ ' + what + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } else if (process.env.V) console.log('   ✓ ' + what); };
    console.log('· ' + n);
    try { await require('./t_' + n + '.js')({ L, base, browser, ok }); } catch (e) { fails.push('threw: ' + (e.stack || e)); console.log('   ✗ threw ' + String(e.stack || e).slice(0, 900)); }
    console.log(`  ${fails.length ? 'FAILED' : 'passed'} ${done - fails.length}/${done} in ${Math.round((Date.now() - t0) / 1000)} s`); bad += fails.length;
    for (const c of browser.contexts()) await c.close().catch(() => { });
  }
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
