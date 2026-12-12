# Soft Natural hostile mobs — 2026-12-12

## Goal

Replace six entity sheets. Five supplied UV layouts are already at the runtime size. The infected zombie is a 1254² picture and has to be cut onto the original 128×128 sheet.

## Direct imports

`creeper.png` 128×64, `skeleton.png` 128×64, `spider.png` 128×64, `nether_skeleton.png` 64×32, and `mutant_zombie.png` 128×128 match the original alpha byte for byte, including the nether skeleton's 98 partial pixels and the mega zombie's one partial pixel. Those files are copied unchanged. Geometry, hitboxes, and animation stay on the existing models. `spider_eyes.png` is untouched. Its opaque pixels sit on the spider head front (`logical` 40,12), the same island as the new red eyes, so the glow overlay still lines up.

Mini creeper uses `creeper.png`, so it picks up the cave texture.

## Zombie unwrap

`ZOMBIE_MODEL` is a 64×64 logical sheet on a 128×128 image (2×). The head is an 8×8×8 cube at `[0, 0]` plus a fully transparent hat at `[32, 0]`. Body is 8×12×4 at `[16, 16]`. Both arms share `[40, 16]` and both legs share `[0, 16]`; the left limbs set `mirror`.

The source crosses were measured, not scaled as a whole image:

- Head middle row starts at (22, 215), faces are 196², order left / front / right / back. The face with the eyes is the front.
- Body, one arm, and one leg use the same order. The other arm and leg are the mirrored copies already produced by the model.
- Each face is nearest-scaled into its vanilla UV rectangle. Only opaque texels are written. The original alpha mask is copied back unchanged, including the empty hat layer.

Front, side, and back of that sheet are in `docs/artifacts/soft-natural-textures/part8-zombie-doll.png`.

## Not changed

Peaceful mobs, armor, tools, blocks, UI, and mob code.

## Git

Branch `codex/soft-natural-textures`, pull request #155. Not merged and not deployed.
