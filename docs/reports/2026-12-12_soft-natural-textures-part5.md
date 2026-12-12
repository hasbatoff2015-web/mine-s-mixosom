# Soft Natural texture pack: part five — 2026-12-12

## Goal

Replace 41 item icons and the minecart entity UV from the eleven part-five sheets. Leave every other texture, the renderer, and gameplay rules alone. Do not merge or deploy.

## Result

42 gameplay PNGs were replaced. Item icons use the part-four fit: nearest neighbor, long side 28 inside 32×32 (14 inside 16×16 for `fire_arrow` and `flint_and_steel`), alpha only 0 or 255. The minecart sheet is copied at 128×64. Its alpha mask matches the previous sheet on all 8192 pixels, so the existing UV layout and cart geometry stay valid for both the plain cart and the TNT cart.

## Replaced files

`public/textures/item/`:

- `iron_ingot`, `gold_ingot`, `diamond`, `coal`, `charcoal`, `redstone_dust`, `flint`, `gunpowder`
- `stick`, `string`, `feather`, `leather`, `paper`, `book`, `brick`, `clay_ball`
- `wheat`, `wheat_seeds`, `pumpkin_seeds`, `melon_seeds`, `bone`, `bone_meal`
- `bucket`, `water_bucket`, `lava_bucket`, `milk_bucket`
- `glass_bottle`, `potion_invisibility`, `potion_regeneration`, `potion_repair`
- `bow`, `bow_pulling_0`, `bow_pulling_1`, `bow_pulling_2`, `arrow`, `fire_arrow`
- `melon_slice`, `flint_and_steel`, `minecart`, `firework_rocket`, `totem_of_undying`

`public/textures/entity/minecart.png`

Not used from the sheets: the second and fourth items of the cart row (old flint and the golden totem), seven of the eight totem concepts, and the two empty seed cells.

## Preparation

Equal cells are used where the sheet is a grid. Bows and arrows are taken from connected components because the drawn bow crosses the column boundary and the arrows do not sit on that grid. The four bows share one scale, one left edge, and one vertical center, so the grip does not jump while the string moves right. Thin strings are kept by sampling any opaque texel in the destination footprint. The four buckets share one scale and are each centered, so their footprints match. Seeds and dust keep separate grains above 40 source pixels. The totem is only the top-row rightmost concept; low-alpha glow is dropped and the orange cracks stay. `melon_slice` is the corrected red slice, fitted the same way as the tested part-four icon (28×24 against the previous 28×23).

## Rendering

No renderer, pose, or UV constant changed. `GeneratedItemGeometry` still builds one front, one back, and a side shell at vanilla thickness `1/16`. Inventory icons, first person, third person, and dropped items read the new PNGs. Bow pull stages still swap `item/bow_pulling_0..2`. Flying arrows still use `entity/arrow` (fire arrows only tint that sheet). The totem flash still uses `item/totem_of_undying`. Both minecarts still use `entity/minecart`.

## Tests

`tests/soft-natural-textures-part5.test.mjs` checks the 42 paths, native sizes, binary alpha, separate seed grains, identical bucket footprints, a shared bow grip column, preserved minecart alpha, generated-mesh thickness, unchanged pose constants, and a second import with the same SHA-256.

## Visual QA

`docs/artifacts/soft-natural-textures/part5-before-after.png` places each previous sprite above the new one. An in-game pass remains the check for the bow in the hand and the cart in the world.

## Deferred

Owner visual review. No merge and no deploy.

## Git

Branch `codex/soft-natural-textures`, pull request #155.
