# New look and ages (v0.12.0) Implementation Plan

> **For agentic workers:** each task is done in its own worktree and branch, by one worker, in parallel. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every picture and every screen of Embercrown wears the approved look, and the screen follows the hold's age.

**Architecture:** The base is already on the branch: painters write `PAL` colours and `pixel.js` `bake()` swaps them
(`kindled.js` SWAP) and finishes the sprite (specks out, lit top edge, one outline); the ground uses `palette.js` KIN;
the screen's age is `<html data-era>` plus the frames in `--px-e-*` (`js/ui/era.js`, `js/engine/art/ui.js`). The tasks
carry this through what is still old.

**Tech Stack:** plain ES modules, Canvas 2D, CSS; Node's test runner; Playwright with Chromium for pictures.

**Spec:** docs/superpowers/specs/2026-12-27-new-look-and-ages-design.md

## Global Constraints

- Drawing only: nothing in `js/game` may change what the simulation does. `node tools/determinism.mjs` must print
  `e0c47e31b4d31887/99e3357108bee35f/ecf4da9a4217f158`.
- No image files, no downloads, no libraries, no build step. No emoji. Original designs only.
- Text at least 14 px, contrast at least 4.5:1, touch targets at least 44 pt, upright and sideways.
- Sprites are baked once and cached. No new per-tile work per frame.
- Text the player reads comes from `js/ui/strings-en.js` through literal `t('key')` calls; no unused keys.
- People stay kind A, exactly as approved. Colours stay at strength 2: use the ramps, do not invent new ones.

## Review Focus

1. A small phone or large text setting: frames and cards must not cut words off or cover each other.
2. An old save, opened in any age: the right age at once, with no "new age" message.
3. Snow, night, fog and deep levels: people, foes and marks must still stand out from the new ground.
4. Colour-blind and high-contrast settings: warnings and marks must not depend on the new colours alone.
5. A long session with many people: baking and light must not make the picture stutter.

## Tasks

### Task 1: The land (branch `look12-land`)

**Files:** `js/engine/art/{ground,trees,vertical,caverns,water,bridges2,atlas,critters,fx,beings(crops,bushes)}.js`,
`js/engine/render/{terrain,fluids,weather,atmos,glow}.js`, `js/ui/worldmap.js` colours, minimap colours.

- [ ] Pictures of today's state in the new look: all four seasons, rain, snow, night, fog, every biome's ground, a river
      with falls, ice, magma, cavern, open shafts, ramps, bridges, crops at every stage, the map overview zoomed out.
- [ ] Bring each to the approved look: winter, autumn litter, shafts, water edges, crops and bushes, cave plants, the
      overview and world-map colours (they must match the ground that is drawn).
- [ ] Night, snow and fog: people and foes stand out (contrast of a figure's outline or body to the ground of 3:1).
- [ ] `node --test tools/tests/render*.test.mjs tools/tests/*light*.test.mjs`, `node tools/render-check.mjs`, commit.

### Task 2: Things (branch `look12-things`)

**Files:** `js/engine/art/{kit,kit2,furniture2,goods,items2,lights2,machines2,pipes3,power,modern,alchemy2,citystyle,marks}.js`

- [ ] The contact sheet (`?debug=1&scene=art`) by kind; list every piece that still reads as old or that its name does
      not tell at a glance.
- [ ] Repaint those pieces from the ramps, doors, workshops, machines, pipes, steam and electric works, siege pieces,
      culture styles, marks and zones. Marks and zones must read on the new floors.
- [ ] The sheet reports 0 errors; `node tools/render-check.mjs` and the art tests pass; commit.

### Task 3: Living things (branch `look12-folk`)

**Files:** `js/engine/art/{people,folk2,portrait,combat2,beings(animals, foes),beasts,foes*}.js`, `js/ui/thumbs.js`

- [ ] Remove the old figure code that nothing calls now (`people.js`, `portrait.js`), keeping every exported name that
      is still used; keys for frames, tools and loads stay.
- [ ] Every people, age, trade, tool, weapon, armour, guest and prisoner in kind A; dance, play and recite poses; wounds,
      bandages and shields on the new bodies; children smaller, elders grey.
- [ ] Animals, raiders, cave beasts and the deep ones brought to the same plainness beside the people.
- [ ] People tests and `node tools/render-check-people.mjs` pass; commit.

### Task 4: The screens over the game (branch `look12-hud`)

**Files:** `css/style.css`, `js/engine/art/ui.js`, `js/ui/{shell,toolbar,architect,peek,overlays,levels,zonesui,
colonistui,holdui,peopleui,techtree,billsui,...}.js`

- [ ] Pictures of every sheet and panel in every age, upright and sideways; list what still looks old or is cut off.
- [ ] Mark cards, the second row of Build cards, room cards, research tree nodes, hold, stocks, work, trade, military,
      justice, tavern, council, flows, mixtures and mechanisms: headings, cards, tabs and tables in the age's frames.
- [ ] Sideways: the same. High contrast, large text, colour-blind settings: the same screens hold.
- [ ] Tests for the age on the page (Review Focus 2) in `tools/tests/era.test.mjs`; `ui-phone.mjs`, `ui-phone-overlays`
      and `a11y` checks pass; commit.

### Task 5: The screens around the game (branch `look12-front`)

**Files:** `js/ui/{front,embark,worldui,worldmap,regioncard,settingsui,encyclopedia,guide,menu,letters,annals,app}.js`,
`js/engine/art/{title,appicon,portrait frames}.js`, a new `css/front.css` only if it is linked and cached by `sw.js`.

- [ ] Title picture repainted in the new look; the title stands in the age of the hold last played (Crown if none).
- [ ] New game, choosing people, the world map and region cards, saves, settings, encyclopedia, guide, letters, annals.
- [ ] A page in the encyclopedia and a line in the hold's panel say which age it is and what brings the next.
- [ ] `ui-phone-embark`, `ui-phone-worlds`, `ui-phone-guide`, `render-check-title` pass; commit.

### Task 6: Join, measure, check, publish (branch `claude/vibrant-ride-japlke`)

- [ ] Merge 1 to 5; `docs/ART-STYLE.md` rewritten for the new look; version v0.12.0 in `sw.js` and `version.js`.
- [ ] Compare first load, sprite baking and frame time with v0.11.4 on a slowed-down phone profile, on the owner's save
      and on the 360-day hold. Fix anything clearly slower.
- [ ] A fresh reviewer looks through pictures of every screen in every age and lists faults; fix them.
- [ ] Full suite, all browser checks, determinism; publish; verify the published copy; tell the owner.
