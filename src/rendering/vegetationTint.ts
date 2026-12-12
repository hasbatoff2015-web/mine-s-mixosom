/**
 * Existing foliage colors. Keep these stable: the grass correction must not
 * recolor oak, birch, or spruce leaves.
 */
const PLAINS_FOLIAGE_TINT = [0.62, 0.94, 0.30] as const;
const FOREST_FOLIAGE_TINT = [0.50, 0.84, 0.24] as const;
const DESERT_FOLIAGE_TINT = [0.78, 0.82, 0.28] as const;
const SNOWY_FOLIAGE_TINT = [0.58, 0.78, 0.38] as const;

/** About 11% less luminance with a slightly stronger natural green. */
const GRASS_TINT_MULTIPLIER = [0.87, 0.90, 0.80] as const;

function grassTint(
  foliage: readonly [number, number, number],
): readonly [number, number, number] {
  return [
    foliage[0] * GRASS_TINT_MULTIPLIER[0],
    foliage[1] * GRASS_TINT_MULTIPLIER[1],
    foliage[2] * GRASS_TINT_MULTIPLIER[2],
  ];
}

/** Uncolored albedo. Chunk faces and inventory cubes share this. */
export const WHITE_TINT = [1, 1, 1] as const;

/** Biome 0 is plains, the default green used when an icon has no column biome. */
export function biomeFoliageTint(biome: number): readonly [number, number, number] {
  if (biome === 1) return FOREST_FOLIAGE_TINT;
  if (biome === 2) return DESERT_FOLIAGE_TINT;
  if (biome === 3) return SNOWY_FOLIAGE_TINT;
  return PLAINS_FOLIAGE_TINT;
}

export function biomeGrassTint(biome: number): readonly [number, number, number] {
  return grassTint(biomeFoliageTint(biome));
}

/**
 * Grass-biome tint, grass-block top, and leaf textures.
 * Every other face stays white so a grass-block side is not recolored.
 */
export function vegetationTextureTint(
  biomeTint: string | undefined,
  texture: string,
  biome = 0,
): readonly [number, number, number] {
  if (texture.includes('leaves')) return biomeFoliageTint(biome);
  if (biomeTint === 'grass' || texture.includes('grass_block_top')) {
    return biomeGrassTint(biome);
  }
  return WHITE_TINT;
}
