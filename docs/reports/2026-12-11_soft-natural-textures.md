# Soft-natural texture-pack experiment — 2026-12-11

> This report records the initial import. The ten vegetation skips and five first-pass ore versions were superseded by the fully integrated second part. Current combined state: 110 changed runtime PNGs. See `docs/reports/2026-12-11_soft-natural-textures-part2.md`.

## Scope and branch

- Branch: `codex/soft-natural-textures`, created from current `origin/main` at `d24ac9fd`.
- This is a technical texture-pack integration only. Gameplay, renderer logic, UI, server code, and atlas architecture were not changed.
- The previous rejected texture experiment was not inherited.
- No pull request, merge, or deployment is part of this task.

## Supplied sources and reproducible import

The nine original PNG sprite sheets are stored without pixel edits in `assets/texture-packs/soft-natural/`. They were renamed to stable ASCII technical filenames:

- `natural-blocks.png`
- `grass-oak-ores.png`
- `wood-ores-building.png`
- `wool.png`
- `farmland-gourds.png`
- `utility-blocks.png`
- `wheat.png`
- `crops.png`
- `vegetation.png`

`scripts/import-soft-natural-textures.mjs` contains the explicit 86-entry mapping. It validates sheet dimensions, unique target paths, and the presence of every runtime texture; crops proportional source cells; scales each cell with nearest-neighbor; and restores the exact alpha mask of the corresponding texture from `main`. A second import produced the same hashes for all integrated targets.

Run the importer from the repository root:

```bash
node scripts/import-soft-natural-textures.mjs
```

`--capture-baseline` additionally refreshes the comparison baseline and contact sheet. It is intended only when deliberately rebasing this experiment onto a different baseline.

The legacy `npm run assets:import` command is a separate manual importer and can overwrite some block paths. It is not called by `dev`, `typecheck`, `build`, or tests and should not be run after this pack unless those older assets are intentionally being restored.

## Integrated textures: 76

- Natural blocks: `stone`, `cobblestone`, `dirt`, `sand`, `gravel`, `sandstone`, `clay`, `bedrock`, `grass_block_top`, `grass_block_side`.
- Wood and foliage: `oak_log`, `oak_log_top`, `oak_planks`, `oak_leaves`, `birch_log`, `birch_log_top`, `birch_planks`, `spruce_log`, `spruce_log_top`, `spruce_planks`.
- Ores and building blocks: `coal_ore`, `iron_ore`, `gold_ore`, `diamond_ore`, `redstone_ore`, `obsidian`, `bricks`, `stone_bricks`, `bookshelf`, `snow_block`.
- Gourds and farmland: `melon`, `melon_top`, `pumpkin`, `pumpkin_top`, `farmland`, `farmland_moist`.
- Utility blocks: `crafting_table`, `crafting_table_side`, `crafting_table_top`, `tnt`, `furnace_top`, `furnace_side`, `furnace_front`, `furnace_front_on`.
- Wool: `white_wool`, `orange_wool`, `magenta_wool`, `light_blue_wool`, `yellow_wool`, `lime_wool`, `pink_wool`, `gray_wool`, `light_gray_wool`, `cyan_wool`, `purple_wool`, `blue_wool`, `brown_wool`, `green_wool`, `red_wool`, `black_wool`.
- Crops: `wheat_stage0`–`wheat_stage7`, `carrots_stage0`–`carrots_stage3`, `potatoes_stage0`–`potatoes_stage3`.

`grass_block_top` and `oak_leaves` are converted to luminance while keeping their original alpha, because the current renderer applies biome color at runtime. `grass_block_side` remains colored. The supplied alpha of all 16 wheat/carrot/potato stages matched the runtime alpha exactly.

## Skipped textures: 10

The following runtime files remain byte-identical to `main` because their supplied silhouettes do not align with the established runtime alpha masks:

| Texture | Original silhouette missing from source crop |
| --- | ---: |
| `melon_stem` | 53.1% |
| `attached_melon_stem` | 21.5% |
| `pumpkin_stem` | 45.7% |
| `attached_pumpkin_stem` | 24.1% |
| `oak_sapling` | 40.9% |
| `birch_sapling` | 31.2% |
| `spruce_sapling` | 21.3% |
| `tall_grass` | 47.9% |
| `fern` | 29.0% |
| `dead_bush` | 41.7% |

Forcing these cells through the old masks would remove substantial parts of the new art; replacing the masks would violate the alpha-preservation requirement. Keeping the originals is therefore the safe technical outcome.

## Verification

- Focused Vitest suite: 9 files, 60 tests passed. It covers the 86-path manifest, uniqueness, dimensions, exact alpha, allowed-only runtime changes, atlas/registry presence, crop stages, biome tint, farming, beds, furnaces, vegetation lighting, and TNT variant behavior.
- `npm run typecheck`: passed.
- `npm run build`: passed (existing `/sdk.js` and large-chunk warnings only).
- Determinism: all 76 integrated runtime PNG hashes were identical after a clean second import.
- Contact sheet: `docs/artifacts/soft-natural-textures/before-after.png`.
- Machine-readable decisions: `docs/artifacts/soft-natural-textures/import-report.json`.
- A tiled preview was inspected for representative opaque blocks. No extraction bleed was found. Some repeated motifs and directional seams are present in the supplied sheets (notably masonry and the furnace side); they were not artistically redrawn because this task permits technical slicing only.
- Chromium opened the local production-compatible Vite page, but the available desktop capture remained at the orientation/start canvas instead of exposing the rendered QA world. Therefore no claim of successful in-world WebGL visual verification is made; the contact sheet, tiled preview, atlas tests, typecheck, and production build are the available evidence.

## Files and architecture

- Runtime change is limited to the 76 listed files under `public/textures/block/`.
- Source sheets, importer, focused regression test, comparison artifacts, and this documentation were added.
- `tests/tnt-textures.test.mjs` now explicitly verifies the intended contract: special TNT textures remain derived from the pre-pack TNT baseline while ordinary `tnt.png` can be replaced by this pack.
- `docs/ARCHITECTURE.md` is unchanged because no runtime subsystem, data flow, or ownership boundary changed.

## Remaining limitations

- The ten skipped vegetation textures need revised source cells whose silhouettes match the runtime masks, or a separately approved mask migration.
- Source-sheet tiling characteristics are preserved exactly apart from nearest-neighbor reduction; visible artistic seams or repetition require new art, not importer changes.
- Final aesthetic approval requires an in-game pass on a normal WebGL-capable browser/device.
