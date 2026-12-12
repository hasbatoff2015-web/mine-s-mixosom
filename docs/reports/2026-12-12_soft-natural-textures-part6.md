# Soft Natural texture pack: part six — 2026-12-12

## Goal

Apply the DEV notes from part five: a separate bow icon, aligned potions, ruby and titanium ingots, the two special arrows, grass top, decorative grass, cobweb, chest lid trim, and one crafting-table side. Do not change shooting, poses, chest lighting, cart logic, or other plants.

## Bow icon and the held model

`itemIconDescriptor('bow')` now returns `item/bow_icon`. Hotbar, inventory, and the recipe book go through `ItemIconRenderer`, which reads that descriptor. `generatedHeldTexturePath('bow')` is still `item/bow`, and `bowPullingTexturePath` still swaps `item/bow_pulling_0..2`. The new icon is the supplied centered diagonal sprite, nearest-scaled from the full 1254² canvas onto 32×32, so its centering and transparency are the file’s own. First-person scale stays `0.60` and the pull animation is untouched.

## Potions

`megacraft_potions_aligned_atlas.png` is 64×64. Each quadrant is copied as a raw 32×32 cell:

- `glass_bottle`, `potion_invisibility`, `potion_regeneration`, `potion_repair`

No crop-to-content, rescale, or alpha edit. The four alpha masks are byte-identical, so the generated mesh and the icon share one bottle silhouette. Liquid and tag colors differ.

## Ingots and arrows

Ruby is the left bar of the red pair. Titanium is the right bar of the dark blue-gray pair. Both use the same 28-pixel fit as iron and gold. Ruby and titanium armor were not touched.

`fire_arrow` stays 16×16. `wh_arrow` stays 32×32. Both keep the supplied diagonal. `arrow.png`, `entity/arrow`, and `entity/spectral_arrow` were not replaced. Fire and WH behavior is unchanged.

## Grass and biome tint

`vegetationTextureTint` multiplies `grass_block_top` and any `biomeTint: 'grass'` face by the biome color. Plains is `[0.62, 0.94, 0.30]`: greener and warmer than the earlier `[0.54, 0.9, 0.42]`, with blue kept under red. A texture that is already green would be tinted a second time. Both new grass images are stored as grayscale albedo (`r = g = b`), so the tint runs once. Opposite edges of the grass top are averaged, so a tiled field does not draw a dark grid. `grass_block_side` and dirt are unchanged.

Tall grass is `renderShape: 'cross'`. The bottom of the PNG is the base of the plane (`plantBase = y`). The new bunch is bottom-aligned in the 32×32 tile and grayscale, so it takes the same plains green as the block top. Other plants still use the global tint.

## Cobweb

`BlockId.Cobweb` is `renderShape: 'cross'` on the cutout layer (`alphaTest` 0.42, no biome tint). `addCrossPlant` draws two corner-to-corner planes, each double-sided. Plants use inset `0.08` and height `0.9`. That inset leaves a cobweb short of the cell corners, and a centered snowflake reads as a sprite in the air.

Cobweb now uses inset `0` and height `1`, so threads at the tile border reach the block faces. Collision, the 0.15 movement multiplier, and the string drop are unchanged. The supplied sheet is a solid beige lattice with a red/yellow fringe, not thin threads. The runtime tile is a deterministic 32×32 web: cross, diagonals, extra spokes, and two rings, one pixel thick, neutral gray `196`. The atlas tile is 32, so a larger PNG would be scaled down to the same grid. Cutout alpha test keeps the gaps between threads clear even where the two planes overlap.

## Chest lid and crafting table

The lid-top UV island is `x 56..83`, `y 0..27` of `entity/chest/normal.png`. The left column and the bottom row were already the dark trim (luminance about 52–54). The top row and the right column were wood (about 110–120). Those two edges were copied from the existing trim. Alpha bytes are unchanged, and chest lighting code was not edited.

The north face already used `block/crafting_table` (dark rails, top fasteners, saw and pliers). The other three faces used `block/crafting_table_side`. `side` now points at `block/crafting_table` as well. Top and bottom are unchanged. The unused side PNG remains on disk but is no longer sampled.

## Inventory UI

Reports and the roadmap do not name a specific inventory-texture correction. The GUI was not redesigned. This still needs a concrete note.

## Importers

Re-running part one skips `grass_block_top`. Re-running part three skips `block/cobweb`. Re-running part five skips the four bottles and `fire_arrow`. Part two only writes `tall_grass` when the supplied alpha matches the old mask, so the new silhouette stays.

## Tests

`tests/soft-natural-textures-part6.test.mjs` covers the bow split, identical potion masks, grayscale seamless grass, grounded tall grass, full-cell cobweb mesh, chest trim, crafting-table mapping, and a part-five rerun that leaves the new bottles and fire arrow in place.

## Deferred

Owner DEV review. Inventory GUI texture. No merge and no deploy.

## Git

Branch `codex/soft-natural-textures`, pull request #155.
