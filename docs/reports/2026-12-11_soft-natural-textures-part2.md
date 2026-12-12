# Soft Natural texture pack: part two — 2026-12-11

## Result

- Branch: `codex/soft-natural-textures`.
- Integrated: **39/39** supplied textures; skipped: **0**.
- Runtime scope: 36 block textures, 2 item textures, and 1 entity UV sheet.
- Five ordinary ores replace their first-part variants. Ten prepared vegetation sprites replace the first-part skips. The other 24 paths extend the pack.
- Combined result against the branch base `main`: **110 changed gameplay PNGs**.
- No renderer, model, UV, gameplay, server, menu, or deployment changes were made.

## Reproducible import

The six supplied PNGs are preserved without artistic edits under `assets/texture-packs/soft-natural/part2/`:

- `ores.png`
- `vegetation-stems-saplings.png`
- `vegetation-extra.png`
- `utility.png`
- `sign-uv.png`
- `rails-redstone-torches.png`

Run the importers in this order:

```bash
node scripts/import-soft-natural-textures.mjs
node scripts/import-soft-natural-textures-part2.mjs
```

The first importer now marks all 15 overlapping part-two targets as `superseded` and does not write them. This prevents a later first-part rerun from restoring the rejected vegetation or old ore variants. The part-two importer validates its 39-entry unique manifest, source dimensions, the expected `stone.png` Git blob, target dimensions, and exact alpha before writing.

All resizing uses nearest-neighbor. PNG export is fixed to 8-bit non-interlaced RGBA so the existing raw PNG rail-orientation regression decoder can read the supplied pixels; this changes encoding only, not the artwork or alpha.

## Replaced files

### Corrected ores: 6

- `public/textures/block/coal_ore.png`
- `public/textures/block/iron_ore.png`
- `public/textures/block/gold_ore.png`
- `public/textures/block/diamond_ore.png`
- `public/textures/block/redstone_ore.png`
- `public/textures/block/titanium_ore.png`

The first five supersede first-part variants. `titanium_ore.png` is new to this pack. The current stone blob is exactly `8d5b027579aff350e756964d03ae5c73ed75435d`; each ore retains 753–845 pixels that match that stone base exactly.

### Stems, saplings, and vegetation: 18

- `public/textures/block/melon_stem.png`
- `public/textures/block/attached_melon_stem.png`
- `public/textures/block/pumpkin_stem.png`
- `public/textures/block/attached_pumpkin_stem.png`
- `public/textures/block/oak_sapling.png`
- `public/textures/block/birch_sapling.png`
- `public/textures/block/spruce_sapling.png`
- `public/textures/block/tall_grass.png`
- `public/textures/block/fern.png`
- `public/textures/block/dead_bush.png`
- `public/textures/block/birch_leaves.png`
- `public/textures/block/spruce_leaves.png`
- `public/textures/block/poppy.png`
- `public/textures/block/dandelion.png`
- `public/textures/block/oxeye_daisy.png`
- `public/textures/block/cactus.png`
- `public/textures/block/cactus_top.png`
- `public/textures/block/sugar_cane.png`

The first ten are the corrected replacements for the first-part skips. Birch/spruce leaves, tall grass, and fern retain their supplied grayscale albedo for the existing biome tint.

### Utility, items, and sign UV: 10

- `public/textures/block/glass.png`
- `public/textures/block/oak_door.png`
- `public/textures/block/oak_door_upper.png`
- `public/textures/block/ladder.png`
- `public/textures/block/oak_sign.png`
- `public/textures/block/stone_button.png`
- `public/textures/block/lever.png`
- `public/textures/item/oak_door.png`
- `public/textures/item/oak_sign.png`
- `public/textures/entity/sign.png`

The sign UV image is resized as one 768×384 image to 128×64; it is not sliced, rotated, reflected, or rearranged.

### Rails, redstone, and torches: 5

- `public/textures/block/rail.png`
- `public/textures/block/rail_corner.png`
- `public/textures/block/redstone_wire.png`
- `public/textures/block/redstone_torch.png`
- `public/textures/block/torch.png`

`redstone_wire.png` remains grayscale for dynamic signal coloring. `TORCH_SIDE_UV`, `TORCH_TOP_UV`, and `TORCH_BOTTOM_UV` were not changed.

## Verification

- Source sheets: all six present with exact declared dimensions.
- Manifest: 39 unique targets; exactly 36 block, 2 item, and 1 entity path.
- Original paths and dimensions: all present and preserved.
- Alpha: exact byte-for-byte match to the `main` baseline for all 39 outputs.
- UV contracts: sign remains 128×64; existing rail-corner and torch UV regression tests pass.
- Stone base: expected blob confirmed; more than 700/1024 pixels of every ore match it exactly.
- Tint: birch/spruce leaves, tall grass, fern, and redstone wire are verified grayscale; existing biome tint tests pass.
- Atlas/render/item regression suite: 12 test files, **138/138 tests passed**.
- `npm run typecheck`: passed.
- `npm run build`: passed; only the existing `/sdk.js` and large-chunk warnings remain.
- Part-two importer determinism: all 39 hashes remain identical on repeat import.
- First-part rerun protection: all 15 superseded part-two hashes remain unchanged.
- Runtime scope: exactly 39 current-work changes (36 block, 2 item, 1 entity) and exactly 110 changed gameplay PNGs against `main`.
- `git diff --check`: checked before commit.

## Comparison artifacts

- Part-two contact sheet: `docs/artifacts/soft-natural-textures/part2-before-after.png`.
- Part-two machine-readable report: `docs/artifacts/soft-natural-textures/part2-import-report.json`.
- Immediate pre-part-two baselines: `docs/artifacts/soft-natural-textures/part2-before/`.
- Original-`main` baselines used for total-scope and alpha checks: `docs/artifacts/soft-natural-textures/before/`.

The contact sheet was visually inspected. Cell order, door halves, sign UV, rails, rail corner, redstone wire, torches, stems, and plant orientation match the supplied map; no neighboring-cell bleed was found.

## Known limitations

- This task performs technical integration only. Any remaining artistic repetition, palette choice, or in-world aesthetic issue belongs to the supplied art and was not corrected.
- A normal in-game DEV/WebGL pass remains the authoritative visual acceptance step; no deployment was performed here.
- The older manual `npm run assets:import` workflow can overwrite texture-pack paths and must not be run unless deliberately restoring its source pack. It is not part of `dev`, `typecheck`, `build`, or test hooks.
- `docs/ARCHITECTURE.md` remains unchanged because no runtime architecture or ownership boundary changed.
