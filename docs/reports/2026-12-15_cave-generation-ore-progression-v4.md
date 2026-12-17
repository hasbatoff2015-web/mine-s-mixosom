# Worldgen V4 — cave carvers and ore progression

Date: 2026-12-15 (Asia/Yekaterinburg)

## Goal

Replace the single 3D noise cave mask with a deterministic hybrid of tunnels, branches, noodles and chambers, adapted to MegaCraft's vertical range. Slow diamond and titanium without changing the ruby/titanium recipes. Keep player edits when `WORLDGEN_VERSION` moves from 3 to 4.

## Result

`WORLDGEN_VERSION` is 4. `WORLD_SCHEMA_VERSION` stays 1.

On the same 20 seeds × 5×5 chunks (500 chunks):

| | V3 | V4 |
| --- | ---: | ---: |
| Underground cave ratio | 0.214 | 0.042 |
| Cave air blocks (avg per region) | 88,119 | 17,300 |
| Connected components (avg) | 5.6 | 44.3 |
| Median component | ~1 (one blob dominates) | 40 |
| p95 component | ≈ largest | 2,339 |
| Largest component (avg) | 83,767 | 7,300 |
| Largest, min–max across seeds | 29,475–126,239 | 4,060–12,579 |
| Mean horizontal width | 14.6 | 4.5 |
| Width-sample share ≥ 8 | 0.737 | 0.148 |
| Width-sample share ≥ 12 | (inside the 0.74) | 0.066 |
| Floating solid components | not counted as a separate class; the mask left stone inside the blobs | 0 |
| Chunk generate, avg | 10.2 ms | 23.9 ms |
| Lava ponds / source cells | 47 / 1,001 | 32 / 454 |

Planned features whose cells overlap those 20 regions: 834 tunnels, 523 branches, 91 noodles, 44 small chambers, 37 medium chambers, 4 large chambers, 6 pillars. A separate census of ±480 blocks (`chamber-census`) is what the unit test locks: small > medium > large, and every large chamber has 1–2 pillars.

| Ore blocks | V3 | V4 | per chunk V3 | per chunk V4 | mean Y V4 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Coal | 53,459 | 29,078 | 106.9 | 58.2 | 45.1 |
| Iron | 45,840 | 22,141 | 91.7 | 44.3 | 29.9 |
| Gold | 14,106 | 7,094 | 28.2 | 14.2 | 17.1 |
| Redstone | 15,897 | 8,399 | 31.8 | 16.8 | 10.0 |
| Diamond | 1,634 | 415 | 3.27 | 0.83 | 6.7 |
| Titanium | 788 | 157 | 1.58 | 0.31 | 6.8 |

Chunks with at least one diamond: 413/500 → 134/500. Titanium: 304/500 → 61/500.

Blocks touching cave air: coal 14.7% → 8.5% (2,461/29,078), diamond 15.9% → 3.4% (14/415), titanium 15.1% → 1.3% (2/157). Wall ores still occur.

## Root cause of the old caves

`TerrainGenerator.isCave` was three thresholds on two smooth fields (`valueNoise3D` at wavelengths 34–78):

- `abs(main) < 0.10 + max(0, slow) * 0.02`
- if `slow > 0.12`, a third field `abs(branch) < 0.07`
- `slow > 0.50 && main < 0.18`

On a 80×80×28 lattice (step 2, seed `alpha`, Y 6–60) that mask was true for 12,342 / 44,800 samples (27.5%). The third clause alone added 952 of those hits (7.7% of the cave samples). The bulk was already one low-frequency field, so lowering all three thresholds would only shrink the same connected blobs. The 5×5 measurement showed that: most seeds had a single component of 30k–126k blocks and a mean width of 9–20.

The carver does not use that mask. The old formula is still computed in `scripts/sample-worldgen-v4-audit.ts` only so the clause can be counted.

## Cave architecture

`src/world/caves.ts` (`CaveField`):

- Lattice `CAVE_CELL_XZ = 48`, `CAVE_CELL_Y = 32`. Plans are cached by cell and by chunk.
- A cell in Y bands 0 and 1 plans up to five worms. The first worm in Y band 0 is a level deep corridor (Y about 8–11) so lava ponds still find a flat floor. Y band 2 is sparse.
- Each worm is a yaw/pitch walk of control points, then a Catmull-Rom polyline. Carve test is distance to a segment against a radius that tapers at the ends and wobbles along the length. Main radius is about 1.4–2.5 (deep shelves 1.5–2.4). Noodles are thinner and use their own salt.
- About 22% of worms grow an ellipsoid instead of a side branch. Of those, the size roll is 62% small, 28% medium, 10% large. Large chambers are kept only when the center is between Y 18 and 52, and they leave 1–2 uncarved vertical chords (pillars) so the stone joins floor and ceiling.
- The other worms are I or T. A second branch is limited to a narrow band of the shape roll.
- Search radius `CAVE_FEATURE_REACH = 112` uses `Math.floor` on negative coordinates. A chunk reads every cell whose feature can intersect it. The predicate does not depend on which chunk was generated first.
- `isNaturalCaveAir` is the carver plus the existing cap and 3×3 roof (`CAVE_ROOF_DEPTH`). After the column pass, a chunk deletes a solid component of at most four blocks when every outside face is already cave air. Larger stone, arches, and pillars stay because the flood runs into the surrounding mass and stops.

## Ores

`src/world/ores.ts`. Salts: coal 41011, iron 41022, gold 41033, redstone 41044, diamond 41055, titanium 41066.

| | Y | peak | veins × size | spawn | extra vein | exposure skip |
| --- | --- | ---: | --- | ---: | ---: | ---: |
| Coal | 28–61 | 52 | 12 × 6 | always | — | 0.40 |
| Iron | 8–52 | 34 | 10 × 5 | always | — | 0 |
| Gold | 4–32 | 14 | 4 × 4 | always | — | 0 |
| Redstone | 3–18 | 8 | 5 × 4 | always | — | 0 |
| Diamond | 3–12 | 5 | 1 × 4 | 0.25 | 0.08 | 0.75 |
| Titanium | 4–10 | 6 | 1 × 3 | 0.12 | — | 0.90 |

Y is a triangular weight plus `weightFloor`, not a uniform draw. A vein walks in world space from its origin chunk and is written only into the chunk that owns the block, so a border does not clip it and a later chunk does not roll the dice again. Changing the coal vein count does not move iron: `planOreBlocks` is covered by `tests/worldgen-v4.test.ts`.

`size` is still an attempt count. Largest connected vein on the 4-seed unit sample stays under 36 coal and under 12 diamond.

## Ruby / titanium chain

Recipes were not changed. Counted from `CRAFTING_RECIPES`:

- Ruby ingot: 1 diamond, 3 gold ingots, 3 iron ingots.
- Ruby pickaxe: 3 ruby ingots + 2 sticks = 3 diamond, 9 gold, 9 iron.
- Ruby armor (5+8+7+4): 24 ruby ingots = 24 diamond, 72 gold, 72 iron.
- Ruby tools (pick 3, axe 3, shovel 1, sword 2, hoe 2): 11 ruby ingots.
- Full ruby equipment: 35 ruby ingots = 35 diamond, 105 gold, 105 iron.
- Titanium smelt: 1 ore → 1 ingot, 200 ticks. Nine shapeless upgrades, each one ruby piece + one titanium ingot.
- Full titanium armor: 4 ores. Full titanium equipment: 9 ores, on top of the ruby bases.
- Titanium ore still rejects a diamond pickaxe and accepts ruby and titanium.

At 0.83 diamond blocks per chunk, three diamonds is several deep chunks of mining. V3 placed 3.27 per chunk, and the old peak was Y 16, the top of the band.

## Saves

`parseWorldSnapshot` still accepts `worldgenVersion` 1, 2 and 3. A V3 snapshot round-trips player position, health, inventory, a gold-block modification, a chest slot, a furnace, a sign, a block facing, and a nether modification. Restoring it onto `VoxelWorld` keeps the gold block. The next save writes version 4. Natural terrain is whatever the V4 generator produces for that seed. There is no second generator.

## Tests

Passed in this run, against the final generator:

- `tests/worldgen-v4.test.ts` (determinism, order, negative chunks, border crossings, `isNaturalCaveAir`, floating stone, chamber census, lava/bedrock, ore streams, diamond/titanium rates, recipe counts, V3→V4 snapshot)
- `tests/worldgen-terrain.test.ts` including the 20-seed surface pinhole sweep and the 40 ms chunk budget
- `tests/lava-bedrock-ore-pass.test.ts` (20 seeds: ponds enclosed, ores below the V3 totals)
- `tests/worldgen-v2.test.ts` (gravel/clay deposits still sit on cave stone)
- `tests/worldgen-v3.test.ts` (hydrology, gourds, V2 snapshot overlay; pumpkin placement 4.4 s, timeout raised to 12 s)
- `tests/world-generation.test.ts`, `tests/ruby-titanium-equipment.test.ts`, `tests/world-snapshot.test.ts`, `tests/world-border.test.ts`
- `tsc --noEmit`

Not run: the full `npm test` suite, a browser session, and `npm run check`.

The old byte digest of coal/iron/gold/redstone/diamond positions and the "ores are about 2×" assertions were removed. Those contracts required the V3 layout.

## Manual QA

Not done as a camera walk. The 20-seed voxel sample is the measurement above. Seeds `alpha`, `bravo` and `delta` were inside it (ratios 0.031, 0.043, 0.043; largest components 4.1k, 8.1k, 6.9k; floating stone 0).

Suggested in-game pass, three new worlds:

1. Seed `alpha`. Dig or find a cave near the spawn. Walk a tunnel across a chunk border (x = 16 or z = 16). Check a fork and that the ceiling is not a single noise sheet.
2. Seed `bravo`. Look for a wider room. Large chambers are uncommon (4 planned centers in the whole 20-region sample), so this seed may only have a medium bulge.
3. Seed `delta`. Mine at Y 6–10. Diamond and titanium should be sparse; coal should still be common higher up (mean Y 45).
4. Load any existing V3 world. The build you placed and the inventory should remain. New caves in untouched stone follow V4.

## Performance

Contiguous 500-chunk generate: 10.2 ms → 23.9 ms average per chunk. The 9-chunk budget test still finishes under 40 ms. The extra time is feature planning on the first chunks of a region plus per-column segment tests and the ore exposure queries. Generation stays in the existing column slices; the remnant cleanup runs once at the end of the column phase.

## Known limits

- Mean measured width is 4.5, with some seeds up to 6.4, because junctions and chamber samples are included. The carver radii themselves stay in the 1.4–2.5 band.
- Most components in a 5×5 sample touch the border, so the closed-cavern median is not the size of the network you walk. The network size is the border-touching component (average largest 7.3k).
- Lava ponds are fewer (32 vs 47) because flat deep floors are the level shelves, not broad noise caves. The enclosure tests still pass.
- Interactive camera QA was not run.
