// Service worker: versioned cache-first storage of every game file, so the
// game plays offline after the first visit. Bump VERSION on every release.
const VERSION = 'embercrown-v1.4.0';
const FILES = [
    './',
    './index.html',
    './manifest.webmanifest',
    './css/citadel.css',
    './css/codex.css',
    './css/run.css',
    './css/style.css',
    './icons/apple-touch-icon.png',
    './icons/icon-192.png',
    './icons/icon-512-maskable.png',
    './icons/icon-512.png',
    './js/data/achievements.js',
    './js/data/balance.js',
    './js/data/beacons.js',
    './js/data/beasts.js',
    './js/data/biomes-ext.js',
    './js/data/biomes.js',
    './js/data/boons.js',
    './js/data/buildings-civic.js',
    './js/data/buildings-ext.js',
    './js/data/buildings.js',
    './js/data/citadel.js',
    './js/data/combos.js',
    './js/data/decrees.js',
    './js/data/enemies-p4.js',
    './js/data/enemies.js',
    './js/data/events.js',
    './js/data/faction-content.js',
    './js/data/factions.js',
    './js/data/heraldry.js',
    './js/data/heroes-p4.js',
    './js/data/heroes.js',
    './js/data/military.js',
    './js/data/modifiers.js',
    './js/data/omens.js',
    './js/data/perks.js',
    './js/data/regionevents.js',
    './js/data/relics-p4.js',
    './js/data/relics.js',
    './js/data/storytellers.js',
    './js/data/units.js',
    './js/engine/audio.js',
    './js/engine/bossart.js',
    './js/engine/camera.js',
    './js/engine/citadelart.js',
    './js/engine/civicart.js',
    './js/engine/colossusart.js',
    './js/engine/comboart.js',
    './js/engine/factionart.js',
    './js/engine/foeart.js',
    './js/engine/heroart-p4.js',
    './js/engine/heroart.js',
    './js/engine/input.js',
    './js/engine/kingart.js',
    './js/engine/loop.js',
    './js/engine/militaryart.js',
    './js/engine/particles.js',
    './js/engine/render.js',
    './js/engine/riftart.js',
    './js/engine/rng.js',
    './js/engine/save.js',
    './js/engine/sprites-ext.js',
    './js/engine/sprites.js',
    './js/engine/territoryart.js',
    './js/engine/weatherfx.js',
    './js/game/content.js',
    './js/game/controller.js',
    './js/game/grid.js',
    './js/game/hooks.js',
    './js/game/mapgen.js',
    './js/game/meta/citadel.js',
    './js/game/meta/records.js',
    './js/game/modes.js',
    './js/game/realmmap.js',
    './js/game/run.js',
    './js/game/runflow.js',
    './js/game/sim.js',
    './js/game/spatial.js',
    './js/game/state.js',
    './js/game/systems/boss.js',
    './js/game/systems/buildings.js',
    './js/game/systems/civic.js',
    './js/game/systems/colossus.js',
    './js/game/systems/combat.js',
    './js/game/systems/combos.js',
    './js/game/systems/common.js',
    './js/game/systems/cycle.js',
    './js/game/systems/director.js',
    './js/game/systems/economy.js',
    './js/game/systems/enemies.js',
    './js/game/systems/factions.js',
    './js/game/systems/foes.js',
    './js/game/systems/fog.js',
    './js/game/systems/heroes.js',
    './js/game/systems/hollowking.js',
    './js/game/systems/military.js',
    './js/game/systems/mood.js',
    './js/game/systems/movement.js',
    './js/game/systems/objectives.js',
    './js/game/systems/pathing.js',
    './js/game/systems/relics-p4.js',
    './js/game/systems/seasons.js',
    './js/game/systems/structures.js',
    './js/game/systems/territory.js',
    './js/game/systems/units.js',
    './js/game/systems/villagers.js',
    './js/game/systems/waves.js',
    './js/game/systems/weather.js',
    './js/main.js',
    './js/ui/buildbar.js',
    './js/ui/citadelui.js',
    './js/ui/coach.js',
    './js/ui/codexui.js',
    './js/ui/debug.js',
    './js/ui/directorui.js',
    './js/ui/dom.js',
    './js/ui/heroui.js',
    './js/ui/hud.js',
    './js/ui/icons.js',
    './js/ui/infocard.js',
    './js/ui/modal.js',
    './js/ui/moodui.js',
    './js/ui/realmmap-ui.js',
    './js/ui/runscreens.js',
    './js/ui/seasonui.js',
    './js/ui/toast.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('embercrown-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Rentopia (/rentopia/) is a separate app with its own hashed assets: never cache it here.
  if (new URL(req.url).pathname.includes('/rentopia/')) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match('./index.html'))),
  );
});
