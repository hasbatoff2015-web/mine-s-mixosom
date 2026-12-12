# Soft Natural tools — 2026-12-12

## Goal

Replace the 35 sword, pickaxe, axe, shovel, and hoe icons for diamond, wood, stone, iron, gold, ruby, and titanium. Keep every alpha mask. Leave God Sword, armor, bows, and held-item transforms alone.

## Result

The approved diamond atlas is the shading reference. Handles stay the warm wood from that atlas. Heads take a material palette from oak planks, stone, or the matching ingot, with a soft 2–4 pixel grain. Diamond, iron, gold, ruby, and titanium use that grain on the head only. Wood and stone keep the earlier textured heads.

Each output is 32×32. Opaque pixels can change RGB. Transparent pixels and the alpha channel match the saved originals in `docs/artifacts/soft-natural-textures/tools-before/`.

`node scripts/recolor-soft-natural-tools.mjs --apply` writes `public/textures/item/`.

## Not changed

Vegetation tint, chest lighting, item poses, God Sword, armor, arrows, and the bow.

## Git

Branch `codex/soft-natural-textures`, pull request #155. Not merged and not deployed.
