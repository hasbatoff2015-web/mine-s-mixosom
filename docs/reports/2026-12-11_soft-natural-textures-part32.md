# Chest light and soft-natural part 3.2 — 2026-12-11

## Goal

Finish the chest-brightness fix and the two part-3.2 texture replacements that were described as done in Codex but never published. Do not change other textures, gameplay rules, glowstone emission, or chest UV constants. Do not merge or deploy.

## Result

`origin/codex/soft-natural-textures` was still `02b75a9a` (`feat(art): integrate soft natural textures part three`). There was no later commit, stash, worktree, or pull request, and no other cloud agent held this diff. The unpublished Codex tree was not available here. The behavior below was rebuilt from that description and from the uploaded `3.2` archive.

## Implemented

- `ChestRenderer.sync` now takes the world and calls `applySampledEntityLight` on each chest group. The three samples use the chest collision height `14/16`, so they stay in the chest cell, and they read `worldDaylightUniform`. `WorldRenderer.updateChests` passes `this.world` every frame.
- `bindEntityLightReceiver` was already walking from the body, lid, and latch up to that group. The missing write is why the shared uniform stayed `(1, 1, 1)`. Normal, portal, and event chests share this path; their texture keys are unchanged.
- `public/textures/entity/chest/normal.png` is resampled from the 1254² oak sheet onto the existing 128×128 grid (22 source pixels per logical texel, origin `(12, 146)`). Alpha bytes and the 12×10 lock corner are copied from the frozen part-three sheet. `chestModel` UV constants are untouched.
- `public/textures/block/glowstone.png` is a nearest-neighbor 32×32 sample of the 1254² amber sheet. Its alpha mask is the previous texture. `BlockId.Glowstone` emission stays 15.

## Changed files

- `src/rendering/ChestRenderer.ts`, `src/rendering/WorldRenderer.ts`
- `scripts/import-soft-natural-textures-part32.mjs`
- `tests/chest-lighting.test.ts`, `tests/soft-natural-textures-part32.test.mjs`
- `assets/texture-packs/soft-natural/part32/chest-oak.png`
- `assets/texture-packs/soft-natural/part32/glowstone-amber.png`
- `public/textures/entity/chest/normal.png`, `public/textures/block/glowstone.png`
- `docs/artifacts/soft-natural-textures/part32-before/`, `part32-import-report.json`, `part32-before-after.png`
- `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`

## Architecture decisions

Chest light reuses `applySampledEntityLight` rather than a second sampler. The per-texture material stays shared; each mesh still copies its own root vector in `onBeforeRender`. The part-3.2 importer reads masks and the lock from `part32-before`, not from the file it writes, so a second run cannot drift.

## Tests

- `tests/chest-lighting.test.ts`: dark surface is below 0.25 and is not identity; lit day is above 0.7 and night is under half of day; normal, portal, and event roots are distinct and lit; a glowstone pocket is brighter than a sealed stone pocket.
- `tests/soft-natural-textures-part32.test.mjs`: only the two targets, chest UV/latch constants, exact alpha, exact 12×10 lock, 32×32 glowstone, emission 15, and a second import with the same SHA-256.
- Part-three texture tests still compare alpha with their own frozen baseline. These two RGB replacements keep that alpha.

## Visual QA

`docs/artifacts/soft-natural-textures/part32-before-after.png` places the part-three chest and glowstone on the left and the part-3.2 results on the right. The chest islands, transparent margin, black body-top cell, and corner latch stay in the same places. Glowstone remains a full 32×32 tile. An in-game WebGL pass is still the check for chest seams and world brightness.

## Performance

Chest sync adds three integer light lookups per visible chest per frame, the same helper mobs already use. No mesh or atlas layout change.

## Known issues

The oak sheet is a generated UV layout, not a perfect integer scale of the 64² grid. The chosen origin removes black samples on opaque wood texels outside the intentional black body-top cell. A live game view can still show a seam the contact sheet does not.

## Deferred

Owner visual review. No merge and no deploy.

## Next work

Wait for that review before merging `codex/soft-natural-textures`.

## Git

Branch `codex/soft-natural-textures`. Base of this follow-up: `02b75a9a44cf96c13eae6785df88690025a140af`.
