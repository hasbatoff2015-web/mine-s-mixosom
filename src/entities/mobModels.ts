import type { MobKind } from './mobDefinitions';
import { CREEPER_MODEL_WIDTH, CREEPER_FOOT_HEIGHT } from './cosmeticPets';
import { SKELETON_MODEL, NETHER_SKELETON_MODEL, SKELETON_GEAR } from './skeletonModels';
import { BEE_MODEL } from './beeModel';
import { MEGA_ZOMBIE_MODEL_SCALE } from './megaZombie';
import { MUTANT_ZOMBIE_MODEL } from './megaZombieModel';
import {
  buildLegacyModel,
  LEGACY_MODEL_UNITS_PER_BLOCK,
  type LegacyModelBox,
  type LegacyModelDefinition,
  type LegacyModelPart,
  type LegacyVector,
} from './LegacyModel';
import { VoxelVisualFactory } from './voxelVisuals';
import type { MobModel } from './EntityHost';

export { SKELETON_MODEL, NETHER_SKELETON_MODEL };
export type { MobModel } from './EntityHost';

export interface MobModelDescriptor {
  readonly kind: MobKind;
  readonly texturePath: string;
  readonly logicalTextureSize: readonly [number, number];
  readonly overlayTexturePaths?: readonly string[];
}

export const MOB_MODEL_DESCRIPTORS: Readonly<Record<MobKind, MobModelDescriptor>> = Object.freeze({
  cow: Object.freeze({ kind: 'cow', texturePath: 'entity/cow', logicalTextureSize: [64, 32] as const }),
  pig: Object.freeze({ kind: 'pig', texturePath: 'entity/pig', logicalTextureSize: [64, 32] as const }),
  chicken: Object.freeze({ kind: 'chicken', texturePath: 'entity/hen', logicalTextureSize: [64, 32] as const }),
  sheep: Object.freeze({ kind: 'sheep', texturePath: 'entity/sheep', logicalTextureSize: [64, 32] as const, overlayTexturePaths: Object.freeze(['entity/sheep_fur']) }),
  wolf: Object.freeze({
    kind: 'wolf',
    texturePath: 'entity/wolf/wolf',
    logicalTextureSize: [64, 32] as const,
    overlayTexturePaths: Object.freeze([
      'entity/wolf/wolf_collar',
      'entity/wolf/snowy',
      'entity/wolf/snowy_angry',
      'entity/wolf/snowy_tame',
      'entity/wolf/ginger',
      'entity/wolf/ginger_angry',
      'entity/wolf/ginger_tame',
    ]),
  }),
  cat: Object.freeze({
    kind: 'cat',
    texturePath: 'entity/cat/black',
    logicalTextureSize: [64, 32] as const,
    overlayTexturePaths: Object.freeze(['entity/cat/red', 'entity/cat/siamese', 'entity/cat/ocelot']),
  }),
  zombie: Object.freeze({ kind: 'zombie', texturePath: 'entity/zombie', logicalTextureSize: [64, 64] as const }),
  skeleton: Object.freeze({ kind: 'skeleton', texturePath: 'entity/skeleton', logicalTextureSize: [64, 32] as const, overlayTexturePaths: [SKELETON_GEAR] }),
  nether_skeleton: Object.freeze({ kind: 'nether_skeleton', texturePath: 'entity/nether_skeleton', logicalTextureSize: [64, 32] as const, overlayTexturePaths: [SKELETON_GEAR] }),
  creeper: Object.freeze({ kind: 'creeper', texturePath: 'entity/creeper', logicalTextureSize: [64, 32] as const }),
  spider: Object.freeze({ kind: 'spider', texturePath: 'entity/spider', logicalTextureSize: [64, 32] as const, overlayTexturePaths: Object.freeze(['entity/spider_eyes']) }),
  mega_zombie: Object.freeze({
    kind: 'mega_zombie',
    texturePath: 'entity/mutant_zombie',
    logicalTextureSize: [128, 128] as const,
  }),
  pet_bee: Object.freeze({
    kind: 'pet_bee',
    texturePath: 'entity/bee',
    logicalTextureSize: [64, 64] as const,
  }),
  pet_creeper: Object.freeze({
    kind: 'pet_creeper',
    texturePath: 'entity/creeper',
    logicalTextureSize: [64, 32] as const,
  }),
});

const box = (
  origin: LegacyVector,
  size: LegacyVector,
  textureOffset: readonly [number, number],
  options: Omit<LegacyModelBox, 'origin' | 'size' | 'textureOffset'> = {},
): LegacyModelBox => ({ origin, size, textureOffset, ...options });

const modelPart = (
  name: string,
  rotationPoint: LegacyVector,
  boxes: readonly LegacyModelBox[],
  rotation?: LegacyVector,
): LegacyModelPart => ({ name, rotationPoint, boxes, ...(rotation ? { rotation } : {}) });

const quadrupedLegParts = (
  height: number,
  pivots: readonly LegacyVector[],
  options: { readonly inflate?: number; readonly texturePath?: string } = {},
): readonly LegacyModelPart[] => pivots.map((pivot, index) => modelPart(`leg${index + 1}`, pivot, [
  box([-2, 0, -2], [4, height, 4], [0, 16], { mirror: index % 2 === 1, ...options }),
]));

const uvPatch = (u: number, v: number, width: number, height: number) => {
  const rect = { u, v, width, height };
  return { front: rect, back: rect, left: rect, right: rect, top: rect, bottom: rect };
};

const SHEEP_SKIN = uvPatch(30, 20, 2, 2);
const SHEEP_WOOL = uvPatch(32, 18, 3, 3);
const COW_HIDE = uvPatch(2, 10, 2, 2);
const COW_HORN = uvPatch(23, 0.5, 1.5, 2.5);
const COW_PINK_SIDE = { u: 9, v: 11, width: 1.5, height: 3 };
const COW_PINK_TOP = { u: 7.5, v: 11, width: 5, height: 1 };
const COW_PINK_BOTTOM = { u: 7.5, v: 13, width: 5, height: 0.5 };
const COW_MUZZLE = {
  front: { u: 7.5, v: 11, width: 5, height: 3 },
  back: COW_PINK_TOP,
  left: COW_PINK_SIDE,
  right: COW_PINK_SIDE,
  top: COW_PINK_TOP,
  bottom: COW_PINK_BOTTOM,
};
const PIG_HIDE = uvPatch(20, 10, 2, 2);
const PIG_SNOUT = {
  front: { u: 17, v: 17, width: 4, height: 3 },
  back: { u: 21, v: 17, width: 1, height: 3 },
  left: { u: 16, v: 17, width: 1, height: 3 },
  right: { u: 21, v: 17, width: 1, height: 3 },
  top: { u: 17, v: 16, width: 4, height: 1 },
  bottom: { u: 21, v: 16, width: 4, height: 1 },
};
const PIG_CHEST = uvPatch(36, 16, 4, 4);

export const COW_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/cow', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 4, -8], [
      box([-4, -4, -6], [8, 8, 6], [0, 0]),
      box([-4.9, -8.2, -4.4], [2, 4.8, 2], [22, 0], {
        faceUvRects: COW_HORN, rotation: [-0.28, 0, 0.42],
      }),
      box([2.9, -8.2, -4.4], [2, 4.8, 2], [22, 0], {
        faceUvRects: COW_HORN, rotation: [-0.28, 0, -0.42], mirror: true,
      }),
      box([-7.6, -0.4, -3.8], [3.8, 2.3, 3.6], [0, 0], {
        faceUvRects: COW_HIDE, rotation: [0.28, 0, 0.92],
      }),
      box([3.8, -0.4, -3.8], [3.8, 2.3, 3.6], [0, 0], {
        faceUvRects: COW_HIDE, rotation: [0.28, 0, -0.92], mirror: true,
      }),
      box([-2.7, 0.15, -8.7], [5.4, 3.5, 2.9], [0, 0], { faceUvRects: COW_MUZZLE }),
    ]),
    modelPart('body', [0, 5, 2], [
      box([-6, -10, -7], [12, 18, 10], [18, 4]),
      box([-2, 2, -8], [4, 6, 1], [52, 0], {
        faceUvRects: { back: { u: 53, v: 1, width: 4, height: 6 } },
      }),
    ], [Math.PI / 2, 0, 0]),
    ...quadrupedLegParts(12, [[-4, 12, 7], [4, 12, 7], [-4, 12, -6], [4, 12, -6]]),
  ],
};

export const PIG_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/pig', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 12, -6], [
      box([-4, -4, -8], [8, 8, 8], [0, 0]),
      box([-2.2, -0.15, -12.1], [4.4, 3.3, 4.2], [16, 16], { faceUvRects: PIG_SNOUT }),
      box([-3.7, -6.5, -5.4], [2.3, 2.7, 1.5], [0, 0], { faceUvRects: PIG_HIDE }),
      box([1.4, -6.5, -5.4], [2.3, 2.7, 1.5], [0, 0], { faceUvRects: PIG_HIDE, mirror: true }),
    ]),
    modelPart('body', [0, 11, 2], [
      box([-5, -10, -7], [10, 16, 8], [28, 8]),
      box([-5.7, -10.3, -7.6], [11.4, 6.4, 8.8], [28, 8], { faceUvRects: PIG_CHEST }),
    ], [Math.PI / 2, 0, 0]),
    ...quadrupedLegParts(6, [[-3, 18, 7], [3, 18, 7], [-3, 18, -5], [3, 18, -5]]),
  ],
};

export const SHEEP_BASE_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/sheep', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 6, -8], [
      box([-3, -4, -6], [6, 6, 8], [0, 0]),
      box([-7.8, -2.9, -3.7], [4.8, 2.35, 2.05], [28, 8], {
        faceUvRects: SHEEP_SKIN, rotation: [0.1, 0, 0.2],
      }),
      box([3, -2.9, -3.7], [4.8, 2.35, 2.05], [28, 8], {
        faceUvRects: SHEEP_SKIN, rotation: [0.1, 0, -0.2], mirror: true,
      }),
    ]),
    modelPart('body', [0, 5, 2], [box([-4, -10, -7], [8, 16, 6], [28, 8])], [Math.PI / 2, 0, 0]),
    ...quadrupedLegParts(12, [[-3, 12, 7], [3, 12, 7], [-3, 12, -5], [3, 12, -5]]),
  ],
};

export const SHEEP_WOOL_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/sheep_fur', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 6, -8], [
      box([-3, -4, -4], [6, 6, 6], [0, 0], { inflate: 0.6 }),
      box([-2.6, -5.7, -2.4], [2.6, 2.0, 2.5], [0, 0], { faceUvRects: SHEEP_WOOL }),
      box([0.2, -5.5, -1.5], [2.4, 1.8, 2.3], [0, 0], { faceUvRects: SHEEP_WOOL }),
    ]),
    modelPart('body', [0, 5, 2], [
      box([-4, -10, -7], [8, 16, 6], [28, 8], { inflate: 1.75 }),
      box([-2.4, -5.6, -9.5], [4.8, 5.0, 2.6], [28, 8], { faceUvRects: SHEEP_WOOL }),
      box([-6.9, -3.8, -5.6], [2.7, 5.2, 3.5], [28, 8], { faceUvRects: SHEEP_WOOL }),
      box([4.2, -3.8, -5.6], [2.7, 5.2, 3.5], [28, 8], { faceUvRects: SHEEP_WOOL }),
    ], [Math.PI / 2, 0, 0]),
    ...quadrupedLegParts(6, [[-3, 12, 7], [3, 12, 7], [-3, 12, -5], [3, 12, -5]], { inflate: 0.5, texturePath: 'entity/sheep_fur' }),
  ],
};

const chickenLeg = (name: string, x: number) => modelPart(name, [x, 20.5, 0], [
  box([-0.5, 0, -0.5], [1, 3, 1], [45, 19]),
  box([-1, 2.5, -2], [2, 1, 3], [32, 19]),
]);

export const CHICKEN_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/hen', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 15, -3], [
      box([-3, -4, -3], [6, 5, 5], [0, 0]),
      box([-1.5, -1.6, -4.85], [3, 2, 2], [32, 12], { physicalSize: [2.6, 1.45, 2] }),
      box([-0.75, -0.5, -3.55], [1.5, 2, 1], [44, 12]),
      box([-0.85, -5.7, -2.35], [1.7, 2, 2.5], [44, 12]),
      box([-0.7, -5.2, 0], [1.4, 1.5, 1.65], [44, 12]),
    ]),
    modelPart('body', [0, 18, 0.5], [
      box([-3.5, -3, -4], [7, 6, 8], [0, 11]),
      box([-2, -4.5, 3.65], [4, 4, 2], [48, 0], { rotation: [-0.71, 0, 0] }),
      box([-1.3, -6.1, 2.95], [2.6, 4, 2], [48, 0], { rotation: [-0.4, 0, 0] }),
    ]),
    chickenLeg('rightLeg', -1.65),
    chickenLeg('leftLeg', 1.65),
    modelPart('rightWing', [-3.25, 16, 0.8], [
      box([-1.6, 0, -3], [2, 4, 6], [31, 0], { rotation: [-0.14, 0, 0] }),
    ]),
    modelPart('leftWing', [3.25, 16, 0.8], [
      box([-0.4, 0, -3], [2, 4, 6], [31, 0], { rotation: [-0.14, 0, 0] }),
    ]),
  ],
};

const zombieUpperPart = (
  name: string,
  rotationPoint: LegacyVector,
  boxes: readonly LegacyModelBox[],
): LegacyModelPart => ({ name, rotationPoint, boxes, parent: 'body' });

export const ZOMBIE_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/zombie', logicalTextureSize: [64, 64],
  parts: [
    // Pivot at the waist so head and shoulders follow the torso without moving the legs.
    modelPart('body', [0, 12, 0], [box([-4, -12, -2], [8, 12, 4], [16, 16])]),
    zombieUpperPart('head', [0, -12, 0], [
      box([-4, -8, -4], [8, 8, 8], [0, 0]),
      box([-4, -8, -4], [8, 8, 8], [32, 0], { inflate: 0.5, alphaTest: 0.45 }),
      // Sample only the mossy crown of the original sheet.
      box([-4, -9, -2], [2, 1, 2], [8, 0]),
      box([-2, -8.5, -2.5], [1.5, 0.5, 1.5], [10, 0]),
      box([-4.5, -8.5, -1.5], [0.5, 1.5, 1.5], [11, 0]),
    ]),
    zombieUpperPart('rightArm', [-5, -10, 0], [box([-3, -2, -2], [4, 12, 4], [40, 16])]),
    zombieUpperPart('leftArm', [5, -10, 0], [
      box([-1, -2, -2], [4, 12, 4], [40, 16], { mirror: true }),
      box([1, -3, -1.5], [2, 1, 2], [8, 0]),
      box([0, -2.5, -0.5], [1.5, 0.5, 1.5], [10, 0]),
      box([3, -2.5, -1.5], [0.5, 2, 1.5], [11, 0]),
    ]),
    modelPart('rightLeg', [-1.9, 12, 0], [box([-2, 0, -2], [4, 12, 4], [0, 16])]),
    modelPart('leftLeg', [1.9, 12, 0], [box([-2, 0, -2], [4, 12, 4], [0, 16], { mirror: true })]),
  ],
};

export const WOLF_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/wolf/wolf', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [-1, 13.5, -7], [
      box([-3, -3, -2], [6, 6, 4], [0, 0]),
      box([-3, -5, 0], [2, 2, 1], [16, 14]),
      box([1, -5, 0], [2, 2, 1], [16, 14]),
      box([-1.5, 0, -5], [3, 3, 4], [0, 10]),
    ]),
    // Vanilla body/mane rotateAngleX is +π/2. The previous follow-up negated body
    // rotation so the torso reached the head while the mane/collar stayed at Z=+2
    // (body centre). Sitting already uses mane pivot Z=-3; standing must match.
    // This pack leaves the vanilla top island (24,14) empty; remap that end-cap
    // to the painted underside so alphaTest does not punch a hole in the abdomen.
    modelPart('body', [0, 14, 2], [box([-4, -2, -3], [6, 9, 6], [18, 14], {
      faceUvRects: { top: { u: 30, v: 14, width: 6, height: 6 } },
    })], [Math.PI / 2, 0, 0]),
    modelPart('mane', [-1, 14, -3], [box([-4, -3, -3], [8, 6, 7], [21, 0])], [Math.PI / 2, 0, 0]),
    modelPart('leg1', [-2.5, 16, 7], [box([-1, 0, -1], [2, 8, 2], [0, 18])]),
    modelPart('leg2', [0.5, 16, 7], [box([-1, 0, -1], [2, 8, 2], [0, 18])]),
    modelPart('leg3', [-2.5, 16, -4], [box([-1, 0, -1], [2, 8, 2], [0, 18])]),
    modelPart('leg4', [0.5, 16, -4], [box([-1, 0, -1], [2, 8, 2], [0, 18])]),
    modelPart('tail', [-1, 12, 8], [box([-1, 0, -1], [2, 8, 2], [9, 18])]),
  ],
};

export const WOLF_COLLAR_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/wolf/wolf_collar', logicalTextureSize: [64, 32],
  parts: [
    modelPart('mane', [-1, 14, -3], [
      box([-4, -3, -3], [8, 6, 7], [21, 0], { inflate: 0.35, layer: 'collar', alphaTest: 0.1 }),
    ], [Math.PI / 2, 0, 0]),
  ],
};

export const CAT_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/cat/black', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 15, -9], [
      box([-2.5, -2, -3], [5, 4, 5], [0, 0]),
      box([-1.5, 0, -4], [3, 2, 2], [0, 24]),
      box([-2, -3, 0], [1, 1, 2], [0, 10]),
      box([1, -3, 0], [1, 1, 2], [6, 10]),
    ]),
    // Vanilla addBox Z=-8. Local Z=+4 through Rx(-π/2) raised the sausage 0.25
    // and left a gap between rear legs and the torso underside.
    modelPart('body', [0, 12, -10], [box([-2, 3, -8], [4, 16, 6], [20, 0])], [Math.PI / 2, 0, 0]),
    // Vanilla ModelOcelot keeps the first segment at 0.9 rad and bends the
    // second around 1.7278761 rad. The pivots are chosen so tail2 starts at
    // tail1's transformed tip; giving both segments 0.9 makes them read as
    // two parallel independent sticks.
    modelPart('tail1', [0, 15, 8], [box([-0.5, 0, 0], [1, 8, 1], [0, 15])], [0.9, 0, 0]),
    modelPart('tail2', [0, 20, 14], [box([-0.5, 0, 0], [1, 8, 1], [4, 15])], [1.7278761, 0, 0]),
    modelPart('backLeftLeg', [1.1, 18, 5], [box([-1, 0, 1], [2, 6, 2], [8, 13])]),
    modelPart('backRightLeg', [-1.1, 18, 5], [box([-1, 0, 1], [2, 6, 2], [8, 13])]),
    modelPart('frontLeftLeg', [1.2, 13.8, -5], [box([-1, 0, 0], [2, 10, 2], [40, 0])]),
    modelPart('frontRightLeg', [-1.2, 13.8, -5], [box([-1, 0, 0], [2, 10, 2], [40, 0])]),
  ],
};

const cube = CREEPER_MODEL_WIDTH * LEGACY_MODEL_UNITS_PER_BLOCK;
const foot = CREEPER_FOOT_HEIGHT * LEGACY_MODEL_UNITS_PER_BLOCK;

// Keep the original head UV cross. Only the physical dimensions change.
export const CREEPER_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/creeper', logicalTextureSize: [64, 32], groundY: 0,
  parts: [
    modelPart('head', [0, -foot - cube / 2, 0], [
      box([-4, -4, -4], [8, 8, 8], [0, 0], { physicalSize: [cube, cube, cube] }),
    ]),
    ...[-1, 1].map((side, i) => modelPart(`leg${i + 1}`, [side * cube / 3, -foot / 2, -cube * 0.375], [
      box([-1, -1, -1.5], [2, 2, 3], [16, 11], { physicalSize: [foot, foot, foot * 1.5] }),
    ])),
  ],
};

// The three segments are baked into one rigid mesh per leg. Only the hip moves.
function spiderLeg(index: number): LegacyModelPart {
  const side = index % 2 === 0 ? -1 : 1;
  const row = Math.floor(index / 2) - 1.5;
  const outer = Math.abs(row) > 1;
  const segment = (x: number, y: number, angle: number, length: number, depth: number, u: number) =>
    box([side * x - 2, y - 1, -1], [4, 2, 2], [u, 0], {
      physicalSize: [length, 3.3, depth], rotation: [0, 0, side * angle], mirror: side < 0,
    });
  return modelPart(`leg${index + 1}`, [side * (outer ? 3.8 : 4.4), -5.3, row * 4], [
    segment(2.25, -1.3, -0.5, 6.8, 3.2, 6),
    segment(7.1, -1.1, 0.54, 6.9, 3.4, 18),
    segment(10, 2.64, 1.32, 4.65, 3.3, 9),
  ], [0, -side * row * (outer ? 0.56 : 0.35), 0]);
}

// Wrap the outermost eye pixels around the front corners on both sheets.
const spiderHead = {
  physicalSize: [11.5, 11.5, 11.5],
  faceUvFlipU: { left: true, right: true },
  // Keep the top edge half a texel away from the adjacent red eye row under MSAA.
  faceUvRects: { top: { u: 40, v: 4, width: 8, height: 7.75 } },
} as const;

export const SPIDER_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/spider', logicalTextureSize: [64, 32], groundY: 0,
  parts: [
    modelPart('head', [0, -8.5, -5.6], [
      box([-4, -4, -4], [8, 8, 8], [32, 4], spiderHead),
      box([-4, -4, -4], [8, 8, 8], [32, 4], {
        ...spiderHead, texturePath: 'entity/spider_eyes', inflate: 0.1, glow: true,
      }),
    ]),
    modelPart('body', [0, -7, 5.7], [
      box([-5, -4, -6], [10, 8, 12], [0, 12], { physicalSize: [9, 7, 11.5] }),
    ]),
    ...Array.from({ length: 8 }, (_, index) => spiderLeg(index)),
  ],
};

export const MOB_LEGACY_MODELS: Readonly<Record<MobKind, readonly LegacyModelDefinition[]>> = {
  cow: [COW_MODEL], pig: [PIG_MODEL], sheep: [SHEEP_BASE_MODEL, SHEEP_WOOL_MODEL],
  chicken: [CHICKEN_MODEL], wolf: [WOLF_MODEL, WOLF_COLLAR_MODEL], cat: [CAT_MODEL],
  zombie: [ZOMBIE_MODEL], skeleton: [SKELETON_MODEL], nether_skeleton: [NETHER_SKELETON_MODEL],
  creeper: [CREEPER_MODEL], spider: [SPIDER_MODEL],
  mega_zombie: [MUTANT_ZOMBIE_MODEL],
  pet_bee: [BEE_MODEL as unknown as LegacyModelDefinition],
  pet_creeper: [CREEPER_MODEL],
};

const PART_NAMES: Readonly<Record<MobKind, {
  readonly head?: string;
  readonly legs: readonly string[];
  readonly legSwingSigns: readonly number[];
  readonly arms?: readonly string[];
  readonly wings?: readonly string[];
  readonly tail?: string;
  readonly tail2?: string;
  readonly mane?: string;
}>> = {
  cow: { head: 'head', legs: ['leg1', 'leg2', 'leg3', 'leg4'], legSwingSigns: [1, -1, -1, 1] },
  pig: { head: 'head', legs: ['leg1', 'leg2', 'leg3', 'leg4'], legSwingSigns: [1, -1, -1, 1] },
  sheep: { head: 'head', legs: ['leg1', 'leg2', 'leg3', 'leg4'], legSwingSigns: [1, -1, -1, 1] },
  chicken: { head: 'head', legs: ['rightLeg', 'leftLeg'], legSwingSigns: [1, -1], wings: ['rightWing', 'leftWing'] },
  wolf: {
    head: 'head',
    legs: ['leg1', 'leg2', 'leg3', 'leg4'],
    legSwingSigns: [1, -1, -1, 1],
    tail: 'tail',
    mane: 'mane',
  },
  cat: {
    head: 'head',
    legs: ['backLeftLeg', 'backRightLeg', 'frontLeftLeg', 'frontRightLeg'],
    legSwingSigns: [1, -1, -1, 1],
    tail: 'tail1',
    tail2: 'tail2',
  },
  zombie: { head: 'head', legs: ['rightLeg', 'leftLeg'], legSwingSigns: [1, -1], arms: ['rightArm', 'leftArm'] },
  skeleton: { head: 'head', legs: ['rightLeg', 'leftLeg'], legSwingSigns: [1, -1], arms: ['rightArm', 'leftArm'] },
  nether_skeleton: { head: 'head', legs: ['rightLeg', 'leftLeg'], legSwingSigns: [1, -1], arms: ['rightArm', 'leftArm'] },
  creeper: { head: 'head', legs: ['leg1', 'leg2'], legSwingSigns: [1, -1] },
  pet_bee: {
    head: 'body',
    legs: ['leg_front', 'leg_mid', 'leg_back'],
    legSwingSigns: [1, -1, 1],
    wings: ['rightwing_bone', 'leftwing_bone'],
  },
  pet_creeper: { head: 'head', legs: ['leg1', 'leg2'], legSwingSigns: [1, -1] },
  spider: { head: 'head', legs: ['leg1', 'leg2', 'leg3', 'leg4', 'leg5', 'leg6', 'leg7', 'leg8'], legSwingSigns: [] },
  mega_zombie: {
    head: 'head',
    legs: ['leg1', 'leg2'],
    legSwingSigns: [1, -1],
    arms: ['arm1', 'arm2'],
  },
};

export function createMobModel(
  visuals: VoxelVisualFactory,
  kind: MobKind,
  options?: { readonly texturePath?: string },
): MobModel {
  visuals.beginEntityMaterials();
  try {
    const definitions = MOB_LEGACY_MODELS[kind].map((definition, index) => {
      if (!options?.texturePath || definition.texturePath !== MOB_MODEL_DESCRIPTORS[kind].texturePath) {
        return definition;
      }
      if (index > 0 && definition.texturePath !== MOB_LEGACY_MODELS[kind][0]?.texturePath) return definition;
      return { ...definition, texturePath: options.texturePath };
    });
    const built = buildLegacyModel(visuals, `mob:${kind}`, definitions);
    if (
      kind === 'skeleton' || kind === 'nether_skeleton' || kind === 'zombie' || kind === 'spider'
      || kind === 'cow' || kind === 'pig' || kind === 'sheep' || kind === 'chicken'
    ) {
      for (const part of built.parts.values()) visuals.mergeRigidCuboids(part);
    }
    if (kind === 'mega_zombie') built.root.scale.setScalar(MEGA_ZOMBIE_MODEL_SCALE);
    const names = PART_NAMES[kind];
    const model: MobModel = {
      root: built.root,
      parts: built.parts,
      ...(names.head ? { head: built.parts.get(names.head) } : {}),
      legs: names.legs.map((name) => built.parts.get(name)!),
      legSwingSigns: names.legSwingSigns,
      arms: (names.arms ?? []).map((name) => built.parts.get(name)!),
      wings: (names.wings ?? []).map((name) => built.parts.get(name)!),
      ...(names.tail ? { tail: built.parts.get(names.tail) } : {}),
      ...(names.tail2 ? { tail2: built.parts.get(names.tail2) } : {}),
      ...(names.mane ? { mane: built.parts.get(names.mane) } : {}),
    };
    if (kind === 'wolf') {
      built.root.traverse((object) => {
        const mesh = object as { userData?: { petLayer?: string }; visible?: boolean };
        if (mesh.userData?.petLayer === 'collar' && mesh.visible !== undefined) mesh.visible = false;
      });
    }
    return model;
  } finally {
    visuals.endEntityMaterials();
  }
}
