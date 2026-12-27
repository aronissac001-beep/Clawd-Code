# Embercrown v0.12.0: the new look, and a screen that changes with the hold's age

Status: approved by the owner on 2026-12-27 from pictures of their own hold (three rounds of pictures, three sets of
clicked answers). This note records what was approved.

## Why

The owner asked for "better sprites and menu designs", options to pick from, and "the hud to change with your era/tech
progress". They play on an iPhone, upright (390 x 664) and sideways (844 x 335).

## Approaches considered

1. **Forged**: a rich new look with detailed figures. Turned down: "less detailed characters as Forged characters look
   horrendous".
2. **Clear, Chronicle, Diorama**: three other directions, shown in the first round. Not picked.
3. **In between today and Forged** (picked): today's pixel size and simple chunky shapes; clean materials, smooth warm
   light and quiet floors from Forged; small plain figures. Then moved back towards today: of two strengths shown, the
   owner picked **strength 2**.

## What was approved

- **People:** kind A, small with dot eyes, one plain mark for each people, the tunic in the colour of the work.
- **Colours and light:** strength 2 (the fixed values in `js/engine/art/kindled.js`, `palette.js` KIN, `walls.js`,
  `render/light.js`). Honey planks four boards to a tile, neutral stone, olive grass with small specks, warm soft light.
- **Order of brightness:** rock darkest, then floor, lit wall faces, furniture, goods, then people and flames.
- **Shapes on the screen:** what floats over the map is round (portraits in their mood ring, buttons, the level pill);
  bars, cards, tabs and panels are framed in the material of the hold's age.
- **Five ages:** Timber (the start), Forge (Smithing known), Crown (4 technologies of the eras Hold and Crown), Steam
  (Steam engines, or 4 of the era Works), Electric (Electricity). The highest that applies counts. The age changes the
  colours, frames, day dial and food gauge. A new age is told once, without a pause.
- **It replaces the old look everywhere**, in one update, with no switch: map, people, furniture, menus, title screen.
- Saves and rules stay as they are. Later the same day the owner asked for three rule changes to go in with it: a wall
  light asks which side when more than one fits; frostbitten limbs heal; what works by water stands beside water.

## Must not happen

- Nothing in the simulation may change (the determinism hash stays the same). The age is read, never saved.
- No screen may be left in the old look. No text under 14 px, no contrast under 4.5:1, no touch target under 44 pt, no
  emoji, nothing copied from another game. The map may not be covered more than today.
- It may not run slower on a phone than v0.11.4 in a way a player feels.

## My calls (the owner can change them)

- The first age is called Timber, because Camp is already the lowest rank of a hold.
- The title screen stands in the age of the hold last played, and in Crown when there is none.
- Reduced motion and high contrast keep working in every age.
