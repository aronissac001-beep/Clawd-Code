// The game's version and how a new one arrives (owner J). The offline worker (sw.js) fetches a new version beside
// the old one and waits: a page that is open keeps its own files, so a hold never runs on two versions at once.
//   GAME_VERSION       the number on the title and in Settings; sw.js carries the same one (tools/check-sw.mjs checks)
//   watchVersions()    registers sw.js; looks for a new version at the start and when the game comes back into view
//   versionReady()     true once a newer version has been fetched ('ec2:version' on window says so)
//   loadVersion()      takes it: the page opens again on the new version. Save first.
export const GAME_VERSION = '0.11.2';

const LOOK_EVERY = 1800000;   // ms between two looks while the game stays open
let reg = null, stale = false, taking = false, looked = 0;

export const versionReady = () => stale || !!(reg && reg.waiting);
const tell = () => { try { window.dispatchEvent(new CustomEvent('ec2:version')); } catch (_) { /* old browsers */ } };

export function loadVersion() {
  if (stale || !reg || !reg.waiting) { location.reload(); return; }
  taking = true;
  reg.waiting.postMessage('take');
  setTimeout(() => location.reload(), 3000);   // a worker that does not answer: the reload at least does no harm
}

function follow(w) {
  if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) tell(); });
}

export async function watchVersions() {
  const sw = navigator.serviceWorker, had = !!sw.controller;
  // another tab, or this one, took the new version: this page's own files are gone from the store
  sw.addEventListener('controllerchange', () => { if (!had && !taking && !stale) return; stale = true; if (taking) location.reload(); else tell(); });
  reg = await sw.register('./sw.js');
  looked = Date.now();
  if (reg.waiting) tell();
  follow(reg.installing);
  reg.addEventListener('updatefound', () => follow(reg.installing));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - looked < LOOK_EVERY) return;
    looked = Date.now();
    reg.update().catch(() => null);   // offline: the next look
  });
}
