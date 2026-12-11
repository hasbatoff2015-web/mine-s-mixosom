# Soft Natural texture pack: part four — food — 2026-12-12

## Goal

Replace the 14 food item sprites from two supplied sheets. Keep every other texture and every food rule. Do not merge or deploy.

## Result

All 14 existing `public/textures/item/` paths were replaced. Each sprite is 32×32, nearest-neighbor, uniformly scaled so the long side is 28 pixels and centered. Alpha is only 0 or 255. The generated-item renderer, poses, scale, thickness, and eat animation were not changed.

## Replaced files

Sheet `food-eight.png` (1448×1086, 4×2):

- `apple.png`, `bread.png`, `beef.png`, `cooked_beef.png`
- `porkchop.png`, `cooked_porkchop.png`, `chicken.png`, `cooked_chicken.png`

Sheet `food-warm.png` (1536×1024, 3×2):

- `carrot.png`, `potato.png`, `baked_potato.png`
- `melon_slice.png`, `pumpkin_pie.png`, `golden_apple.png`

## Preparation

Cells are equal slices of each sheet. Sheet A keeps texels with alpha ≥ 140 and drops the soft fringe. Sheet B is RGB on black; channels below 28 are background, so dark food outlines stay and the black bloom does not. Components under 200 source pixels are specks. The crop is then point-sampled into the 28-pixel box. Output specks under 3 pixels are removed. Enclosed gaps of 1–2 pixels are filled; the larger stem gap on the golden apple stays.

Previous batches kept the old alpha mask. These foods are allowed to change silhouette, and they do.

## Rendering

`GeneratedItemGeometry` already builds the front, back, and side shell from the PNG alpha, and maps any 32×32 sprite into the same 16×16 model with vanilla thickness `1/16`. `ItemVisualFactory` uses that mesh for the hand, the third-person generic pose, and dropped items. Inventory and hotbar icons sample the same PNG. `FirstPersonRenderer.applyEatPose` only moves the whole model. `itemRenderProfiles` still classifies every one of these foods as `generated` / third-person `generic`, with first-person scale `0.60`.

Measured side spans are 52–88 and raw edges 100–134, in the same range as the previous food sprites. No residual opaque pixels required a pose or mesh change.

## Changed files

- `public/textures/item/` for the 14 names above
- `scripts/import-soft-natural-textures-part4.mjs`
- `tests/soft-natural-textures-part4.test.mjs`
- `assets/texture-packs/soft-natural/part4/food-eight.png`, `food-warm.png`
- `docs/artifacts/soft-natural-textures/part4-before/`, `part4-import-report.json`, `part4-before-after.png`
- `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`

## Tests

- `tests/soft-natural-textures-part4.test.mjs`: 14 paths, 32×32, binary alpha, one foreground component, second run with the same SHA-256, one front and one back quad, vanilla depth, bounded side spans, and the shared generated pose.

## Visual QA

`docs/artifacts/soft-natural-textures/part4-before-after.png` shows the previous sprite above and the new sprite below. An in-game pass is still the check for the hand, hotbar, and dropped items together.

## Deferred

Owner visual review. No merge and no deploy.

## Git

Branch `codex/soft-natural-textures`, pull request #155.
