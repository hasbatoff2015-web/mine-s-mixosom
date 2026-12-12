# Generated item side seams — 2026-12-12

## Cause

Side spans already sample the opaque texel center on the collapsed axis. Along the span, both ends sat on the texel boundary (`min / size` and `(max + 1) / size`). Nearest filtering at that exact edge flips to the neighboring texel as the mesh moves. On a diagonal blade that neighbor is the next highlight or a transparent pixel, so the joint flashes a thin light line during idle. Positions already meet, so this is not a T-junction crack. `alphaTest` 0.08 only makes a transparent neighbor disappear and show the bright background.

## Fix

Span UVs now run from the center of the first opaque texel to the center of the last. A one-texel span is a single center. Geometry, depth, front/back quads, and `alphaTest` are unchanged. PNG textures are unchanged.

## Tests

`tests/item-rendering.test.ts` checks that every side UV is off a texel edge and nearest-samples an opaque texel, including a staircase. Plus-mask positions and normals stay on the previous hash; only the UV hash moved.
