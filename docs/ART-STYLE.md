# Embercrown: The Hold - art style guide

Crisp pixel art, drawn in code. This guide is the contract for every sprite, tile, icon and
illustration from Stage 1b on (owner D; renderer rules owner C). The contact sheet
`?debug=1&scene=art` shows every art key, the palette, the title and the app icons; check it
after any art change (it must report 0 errors and 0 keys not drawn).

## 1. Grid and scale

- **16 x 16 native pixels per map tile.** A tile is 32 world units, so one art pixel = 2 world units
  (`pixel.js NPX`). Every coordinate an art function draws at is a whole native pixel.
- Colonists, animals and Hollow are about **12-16 px tall** inside a 20-24 px sprite canvas (room for
  tools, swings and the outline). Bosses use a 32 px canvas. Furniture and buildings sit on the same
  grid: a bed is 16 x 32, a bench 32 x 16, a wall 16 x 16 plus an 8 px top face (3/4 view).
- Sprites are **baked once at native size** into small offscreen canvases (`pixel.js bake`,
  `tileCanvas`) and cached (`sprites.js` LRU). Nothing is drawn with paths at runtime.
- The renderer draws them at **integer scales with `imageSmoothingEnabled = false`**. The camera
  (`camera.js snap`) steps the zoom so one art pixel covers a whole number of device pixels from
  zoom 0.5 up (at DPR 2: 0.5, 0.75, 1, 1.25 ... 2). Below 0.5 (the strategic view) chunks scale
  smoothly and colonists become pips.
- Terrain chunks bake at the native 16 px per tile in every band (`render/config.js` tscale 0.5), so a
  near chunk is 128 x 128 px. Moving things snap their draw position to whole art pixels.
- UI icons are a separate 16 x 16 one-bit grid (`js/ui/icons.js`), drawn as crisp SVG rectangles in
  `currentColor`. The title illustration and app icons use the same palette at about 3 CSS px per art
  pixel (title) and whole-number scales (app icons: crest 4x in 192 and 180, 12x in 512, 9x maskable).

## 2. Palette (`js/engine/art/palette.js`, `js/engine/art/kindled.js`)

Two names, one look (v0.12.0, approved by the owner from pictures; docs/superpowers/specs/2026-12-27-new-look-and-ages-design.md):

- **`PAL`** (37 named colours; the cap is 38) is what painters write. **`bake()` swaps every `PAL` colour for its `KPAL`
  twin** (`kindled.js` SWAP): a shade warmer and clearer. A painter never needs to know. Whatever is painted straight on
  the canvas or set in CSS does not go through `bake()`: it takes its colours from `KPAL` or a ramp itself.
- **`KIN` in `kindled.js`**: the material ramps, 4 shades dark to light (wood, walnut, stone, slate, basalt, sandstone,
  limestone, marble, duskstone, iron, steel, copper, brass, tin, ember, clay, cloth, blue, green, violet, linen);
  `kinRampOf(mat, fam)` finds the ramp of a material id. Shade leans violet, light leans yellow.
- **`KIN` in `palette.js`**: the ramps of the ground, `[shade, body, light, mark]`: rock (top, face, rim), planks, slabs,
  bricks, mined earth, grass and the other soils, shallow and deep water, banks, leaves by season.
- The older `RAMP`, `STONE_RAMP` and `ORE_PX` stay for painters that use them; `bake()` swaps them too.
- New colours are added to a ramp, never inline.

**Order of brightness, everywhere:** rock darkest, then floors, then the lit faces of walls, then furniture, then goods,
then people and flames. A room must be read first, and the people in it second.

## 3. Outline and finish

- `bake()` finishes every sprite (`kindled.js finish`): loose specks are smoothed away, top edges take a little light, the
  foot a little shade, and **one dark outline** goes round it. `plainKey` lists the sprites it leaves alone (people, order
  marks, zones, live effects). Ground tiles have no outline; their edges are drawn as faces and lips.
- Walls and doors keep the outline off the sides where they join a neighbour (`opt.skip`), so a wall run reads as one mass.
- Hollow foes get a second, emissive 1 px rim (`pixelRim`) drawn after the darkness, so they read at night.

## 4. Shading

- **Light comes from the top left.** Top and left edges take the light shade, bottom and right edges the dark one.
- 2 or 3 flat tones a surface, a 4th only for a highlight. **No dithering, no speckle fields**: grain is a few specks on a
  board or a tuft on a lawn. If a piece needs explaining, make it simpler.
- A thing casts one soft patch of shade under its feet.

## 5. Terrain (`ground.js`, `walls.js`, `trees.js`, `vertical.js`)

- **Ground** takes three close tones from one quiet noise that runs on across tiles (`field`), so no tile shows its edge;
  a few specks, and a small mark (tuft, flower, pebble) on some tiles only.
- **Rock** is one dark mass with a thin lit rim and a coursed face toward the viewer (`walls.js stoneFace`); its kind shows
  in the face, the rim and one small mark. Unknown rock is nearly black. **Ores** have a shape of their own each.
- **Built walls** (`walls.js wallBlock`): the same height and the same face as rock; timber walls show log ends on top.
- **Floors**: planks four boards to a tile with staggered joints, slabs, bricks, cobbles, soft mined earth.
- **Water**: two depths with a dark bank line and thin foam; low flat patches instead of ripples everywhere.
- **Trees** are a few round clumps, dark gaps between them, one crown colour a season.

## 6. Characters and animation

- **People are small and plain** (`folk2.js drawFolk`): a round-cornered head with two dot eyes, one mark for each people
  (ears, horns, fin, plume, crystal ...), a one-shape body in the colour of the work, two legs, no detail that needs a
  second look. The owner chose this figure over richer ones: do not add to it.
- Frames (`people.js`): 0 idle, 1 and 2 walk (cycle 1, 0, 2, 0 by distance walked), 3 and 4 the work swing with the job's
  tool, 5-7 carry, 8 breath, 9 sit, 10 sleep, 11 eat. A portrait is the same figure seen close.
- Foes and animals: 0 idle, 1 and 2 walk, 3 strike, in the same plainness as the people beside them.
- The selection ring is a 1 px dashed ellipse under the feet (flame and bone; danger red and bone when drafted).
- Animation is whole-frame swaps at 2-6 a second; positions snap to whole art pixels; no rotation or scaling.
- Drafted people carry their weapon: the spear upright at rest, raised and thrust on the blow.

## 7. Light and darkness (`render/light.js`, `render/glow.js`)

- The simulation's light map stays the only light model. The darkness texture has 4 px a tile, is smoothed once into a
  canvas of the art's own pixels, and goes over the picture in one unsmoothed pass (a smooth stretch over the whole screen
  costs a phone much more).
- Shade is a cool dark you can still read a floor through, not black; under a roof by day about half, at night more.
- A flame lights a soft warm pool that follows walls and corners, and carries a small bloom (`glow.js`). Light never
  crosses rock. Fog is flat.

## 8. Marks, zones and pips

- Designation marks: corner brackets and a glyph in the order's colour (mine flame, chop moss3, forbid
  danger ...). Zones: a dithered tint with dashed edges where the zone ends. Blueprints: a shallow-blue
  dither with a dashed border. Stripes and previews are pixel tiles too.
- Strategic pips (zoom < 0.5): a 10 px disc drawn at 2 CSS px per pixel in screen space, the role
  glyph inside, a mood ring; foes red; raids a dithered red hull with a count.

## 9. Stage 1b additions (the first night)

- **Hollow** (`beings.js`): husks and gloom hounds use the `PALLID` ramp (slate1-3), lighter than the
  rock ramps so they read on a mined floor; no tone above luminance 190 except the bone eyes, so only
  the eyes light up in `pixelRim`. The rim ignores the dithered contact shadow (ink pixels with no
  opaque 4-neighbour). At night they are drawn again over the darkness at partial alpha, like colonists.
- **Kits**: `struct.bloomery` (a tapered shaft furnace with clay bands, glowing mouth, bellows, slag)
  and `struct.forge` (hooded coal bed, anvil on a stump, quench tub, tongs), both 2 x 2 with a small
  live flame; crops sit on a soil mound in three stages; items `item.berries`, `item.pick`,
  `item.spear` (a def whose data art is not a kit key falls back to `struct.<id>` / `item.<id>`).
- **Warnings** (`marks.js`): the edge marker is a red arrowhead with an edge bar pointing into the map
  (orange and gold on the pulse frame), drawn at 3 css px per art px; the route preview is the order
  line's dashes in danger red (`PATH_ROUTE`). Health bars are 16 x 2 art px in an ink frame (foes
  violet; colonists moss, gold, danger by blood).
- **Sound** (`audio.js`): `warhorn` (the Omen, Sighted softer, the arrival), `drums` (Imminent and the
  arrival), `bellows`; `clash`, `bite`, `thud` on wounds and downs. Peaks stay near 0.25 so the
  slice sounds (about 0.08) are not drowned.

## 10. Stage 2 additions (the hold grows)

- **Structure kit** (`kit2.js`): every Camp, Hamlet and Village buildable draws from 40 new kit parts
  (bases that read their key for the variant, plus four props), with the material ramp and the bake's
  outline; the 14.8 budget is 45 (`keys.js STAGE2_PARTS` lists them, 43 with the creature parts).
  Bases: `shell` (any walled and roofed building: thatch for wood, slate for stone, a front wall with
  door and windows, a key touch such as a chimney, a steeple or a hay door), `kiln`, `stove`, `mill`,
  `vat`, `rack`, `chest`, `bedroll`, `fence`, `bigdoor`, `field`, `tower`, `ballista`, `trap`, `barricade`,
  `stele`, `beacon`, `bellpost`, `well`, `grave`, `bellows`, `switch`, `yard`, `statue`, `hanging`, `stall`,
  `fireplace`, `potwheel`, `desks`, `plot`, `headframe`, `frame.seat`; props `wares` (the goods on a
  bench by key), `wallmark` (stakes, iron bands, an arrow slit, a window pane), `sign`, `bunkframe`;
  floors `cobbles`, `bricks`, `carpet`, `deck`. Benches, beds, tables and walls reuse the 1a frames.
  A def whose data `art` is still an icon draws `struct.<id>` (index.js installKit and floorArt).
- **Roofs** sit over the back two thirds of a shell so the door and windows stay visible in the 3/4
  view; thatch is `sandy` with 1 px straw flecks, slate is `slate` with a course line every 3 px.
- **Crops** (`beings.js cropSprite`): 8 kinds x 4 stages (sown, young, grown, ripe), 16 x 20 px on a
  soil mound (glowcaps on cave moss); ripe shows the harvest colour (gold grain, blue flax, red
  berries and apples, teal glowcaps, orange hearthroot crowns). `stageOf` gives 0-3; trees draw 3 as 2.
- **Animals**: sheep, ox, deer, boar, cave spider, hare, cave beetle join hen, goat and wolf (24 px).
- **Foes**: one raider rig for people-shaped raiders: Ashfang reavers in rust-red and black leather
  (club, spear with a helm, bow, crossbow; the captain in iron with a gold-plumed helm and a red
  cloak) and the Gutterkin, small and green with big ears (the thief carries a sack). The Hollow add
  the swift husk, the shade (a ragged dark shroud with violet eyes and a slate edge so it reads on
  rock), the Hollow knight (pallid iron plate, a horned helm) and the Rift (a standing violet and teal
  tear, 32 px). Hostile beasts are the animals with a red eye; the great spider is 32 px.
- **Ancestries**: Sylvari have long ears and a leaf sprig in the hair; Deepforge a heavy brow, a gold
  beard bead and a wider frame; Emberkin swept bone horns and coal-bright eyes.

## 11. Stage W1 additions (pixel FX)

| Sheet | File | Frames | Rules |
|---|---|---|---|
| FX sheet | `fx.js` (`fxSheet`, `fxText`, `fxTint`) | 65 on 80 x 65: puffs (3 sizes), squares, star, chip, drop, splash x3, ripple x6 and a fade, leaf x4, petal x2, flake, mote, puddle (2 sizes), footprints L/R | Fades step through dithered alphas 16, 11 and 6 of 16, never canvas alpha; every tint snaps to 3 palette colours; drawn 1:1 at a whole art pixel; floating numbers use our own 5 x 7 glyphs (`0-9 + - % x . ! ? /`) with an ink outline, the only text in art besides the raid count |

## 12. Stage W2 additions (the world map and the biome ground sets, W2.5)

- **Biome ground sets** (`ground.js`): a hold founded in a world region paints its surface with the set of
  its biome (`s.realm.embark.biome`, an id or a realm biome index; `groundSetOf(s)`). The 8 new biomes each
  repaint 3-5 soft terrains: fen (reedy wet grass, sedge, peat, reed beds), moor (heather tufts, heather in
  bloom, stony peat), taiga (needle floor, moss and bilberry, pine litter), tundra (lichen on slate, frozen
  soil with rime crystals, frost gravel), saltflat (salt crust with crack lines, ochre ground, dry scrub),
  redscar (banded rust, rust sand, scrub on rust), shore (beach with sea glass, dune grass, salt marsh) and
  highcrag (alpine turf, alpine flowers, scree). Greenvale, elderwood, ruins, ashlands and holds with no
  world keep the default set: same tiles, same cache keys. Fringe priorities never change with the set.
- **World map atlas** (`art/atlas.js` colours, glyphs and icons; `render/atlas.js` bakes and draws): 8 px a
  region up to 64 x 64 (a 512 x 512 canvas, 1 MB), 5 px at 96 x 96. Each biome has a 4-step map ramp
  walked by a hillshade lit from the top left; the step between two shades is a steep Bayer dither, so
  only a narrow band is dithered. Region edges are ragged (a hashed 2 px warp). Sea depth walks the water
  ramp; coasts get a foam line (`mist`) and a dithered shallow pixel; lakes are `water` with a level-2
  shallow dither. Rivers are 1, 2 or 3 px by class (`shallow` with a `water` core), centre to a hashed bend
  to the downstream centre. 17 glyphs of 8 x 8 (tree, tree2, pine, pine2, peak, peak2, hill, dune, reed,
  wave, ruin, cinder, heather, crack, rime, mesa, crag), placed by a hash at each biome's density. Roads
  are dotted `umber3`; civ borders are dotted tinctures (`TINCTURES`) inside the owner's edge.
- **Site icons**: 16 x 16 one-bit by size class (camp, hamlet, village, town, city, hold, tower, ruin,
  lair, pin) in the civ's tincture with a 1 px `ink` outline, drawn per frame at a whole-pixel scale.
- **Layers**: the 10 layers of the map (Atlas, Elevation, Temperature, Rain, Drainage, Ember, Hollowing,
  Wildness, Peoples, Rock) are palette ramps in `ATLAS_LAYERS`: temperature blue-orange, drainage
  purple-green, the rest single-hue with a steady lightness change; Peoples and Rock are categorical.
- **Cloud shadows**: a 64 x 64 tile of solid `ink` blobs drawn at 2 map px a cloud px with one low alpha
  (`CLOUD_ALPHA` 0.16), drifting east by whole cloud px; static under Reduce motion, off under Battery
  saver. This is the one map effect drawn with canvas alpha: a single even shade step, never a gradient.

## 13. The screen and the hold's age (`js/ui/era.js`, `js/engine/art/ui.js`, `css/style.css`)

- The hold's age (`js/game/colony/era.js eraOf`: Timber, Forge, Crown, Steam, Electric) is read from what the hold knows;
  it is never saved and changes nothing but the screen. `showEra(age)` sets `<html data-era="1..5">`, the colour tokens of
  `css/style.css` follow, and `eraVars` paints the age's frames into `--px-e-*` (button, panel, beam).
- Bars, cards, tabs and panels are framed in the age's material: lashed timber, riveted iron, dressed stone with gold and
  blue, copper and brass, dark glass with lamp light. What floats over the map is round, in the age's colours.
- A new screen uses the shared classes and tokens; it never sets a colour of its own. Every age keeps text contrast at
  4.5:1 or more, and warnings differ by shape or word, not by colour alone.

## 14. Rules of thumb

- Text is never drawn into art (the raid count and the FX floating numbers are the only numbers; UI text stays HTML, >= 14 px).
- No emoji, no image files, no external art; original designs only.
- Every art key in `js/engine/art/keys.js` must draw (the contact sheet and `validate-data` check it).
- A new piece: pick its ramp, block the silhouette in the mid shade, add the top-left light and the
  bottom-right shadow, one highlight, then let `bake()` finish it. Check it at zoom 1 on a phone.
