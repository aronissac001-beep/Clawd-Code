import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Writes the service worker with the list of files this build needs, so the game opens with no signal. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => !/\.(woff|map)$/.test(f) && f !== 'index.html').map((f) => `./${f}`).concat('./', './manifest.webmanifest', './icon-192.png');
    const v = createHash('sha1').update(files.join()).digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='dead-shift-${v}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('dead-shift-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||/^\\/(api|ws)/.test(u.pathname))return;
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match('./')));else e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)));});` });
  },
});
/** Changes whenever the rules or the content do. A shift that was put away can only be opened by the build that did it. */
const build = () => { const h = createHash('sha1'), walk = (d: string) => { for (const f of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) if (f.isDirectory()) { if (f.name !== 'atlas') walk(`${d}/${f.name}`); } else h.update(f.name).update(readFileSync(`${d}/${f.name}`)); }; for (const d of ['sim', 'content']) walk(new URL(d, import.meta.url).pathname); return h.digest('hex').slice(0, 12); };
export default defineConfig({
  define: { __BUILD__: JSON.stringify(build()) },
  root: 'client', base: './', plugins: [offline()],
  worker: { format: 'es' },
  json: { stringify: true },
  build: { outDir: process.env.OUT ?? '../dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 3000 },
  server: { proxy: { '/api': 'http://localhost:8080', '/ws': { target: 'ws://localhost:8080', ws: true } }, fs: { allow: ['..'] } },
});
