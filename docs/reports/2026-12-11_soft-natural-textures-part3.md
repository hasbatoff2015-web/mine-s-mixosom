# Soft Natural texture pack: part three — 2026-12-11

## Result

- Branch: `codex/soft-natural-textures`.
- Integrated: **10/10** requested replacements, all at existing runtime paths.
- Runtime scope: 8 block textures and 2 entity UV sheets.
- Combined scope after all three parts: exactly **120 changed gameplay PNGs** against `main`.
- No renderer, UV constants, gameplay, server, menu, deployment, or new gameplay-asset paths were changed.

## Replaced files

- `public/textures/entity/bed/white.png` — 128×128.
- `public/textures/entity/chest/normal.png` — 128×128.
- `public/textures/block/fire.png` — 16×128, 8 frames.
- `public/textures/block/ice.png` — 32×32.
- `public/textures/block/water.png` — 32×1024, 32 frames.
- `public/textures/block/lava.png` — 32×640, 20 frames.
- `public/textures/block/glowstone.png` — 32×32.
- `public/textures/block/cobweb.png` — 16×16.
- `public/textures/block/chain.png` — 32×32.
- `public/textures/block/lantern.png` — 32×96, three retained UV sections.

The original bed and chest sheets are copied directly. The common 4×2 special sheet is cropped only at its seven requested non-fire cells. It is a clean source grid with no labels, mock-up framing, or comparison content; unrelated screenshots or comparison images are not imported.

## Fire source and animation

`fire.png` is assembled from `fire-layer-a.png` and `fire-layer-b.png`, the two dedicated 2×4 fire-animation sheets. Corresponding cells are resized with nearest-neighbor and composited into eight 16×16 frames, then appended vertically. All eight final frames are distinct. The single fire cell at index 4 of the common special sheet is explicitly `null` in the import manifest and is never read for the fire output.

The final fire image remains exactly 16×128, so `SharedFireTexture` continues to discover eight frames and advance them at the existing 0.1-second interval. No animation code changed.

## Water, lava, and lantern source limitation

The supplied common special sheet contains one square source cell for water, one for lava, and one complete lantern UV cell; it does not contain separate animated water/lava strips.

- Water repeats the supplied source color cell across the existing 32-frame 32×1024 format and reapplies the exact pre-part-three alpha strip. The alpha animation makes all 32 stored frames distinct.
- Lava repeats the supplied source cell across the existing 20-frame 32×640 format. The supplied archive has no additional lava animation frames, so all 20 stored frames have the same pixels; no frames were invented or repainted.
- Lantern repeats its supplied complete 32×32 UV cell in the existing three-section 32×96 layout, matching the prior sheet structure.

The current terrain atlas already samples only the first square of water and lava strips (`TextureAtlas` uses `min(width, height)`); only fire has a dedicated runtime frame animator. This pre-existing renderer behavior was left unchanged because this task authorizes texture replacement only. A truly animated new lava appearance needs a supplied 20-frame strip and a separate renderer task if terrain animation is required.

## Reproducible import

The five source PNGs are preserved under `assets/texture-packs/soft-natural/part3/`. Run the importers in order:

```bash
node scripts/import-soft-natural-textures.mjs
node scripts/import-soft-natural-textures-part2.mjs
node scripts/import-soft-natural-textures-part3.mjs
```

The part-three importer validates source dimensions, the ten unique target paths, exact output dimensions, frame-strip counts, and non-fire alpha masks. It writes `docs/artifacts/soft-natural-textures/part3-import-report.json` and the visual contact sheet `part3-before-after.png`.

## Verification

- Source-to-target mapping: 10/10 paths integrated.
- Existing dimensions: preserved for all ten outputs.
- Alpha: exact pre-part-three bytes for bed, chest, ice, water, lava, glowstone, cobweb, chain, and lantern; fire intentionally uses the supplied new silhouettes.
- Fire: 8/8 distinct frames; only the two dedicated fire sheets are used.
- Water/lava/lantern strip contracts: 32 / 20 / 3 square sections retained.
- Relevant texture, atlas, fire, bed, and preview tests: **28/28 passed** across 6 test files.
- TypeScript, production build, deterministic re-import, and `git diff --check`: recorded after the final verification pass.

## Visual QA handoff

The generated contact sheet was inspected for cell order, UV orientation, neighboring-cell bleed, and transparent edges. A normal in-game DEV/WebGL pass remains authoritative for bed/chest model seams and world appearance. No deployment was performed.
