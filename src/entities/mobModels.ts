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

// The old head repeats the face on every side. Use the neck fur for the other faces.
const dogFur = uvPatch(28, 7.5, 6, 5);
const dogCream = uvPatch(28, 10.5, 4, 2);
const dogEar = { ...uvPatch(28, 1, 2, 2), front: { u: 16, v: 15, width: 2, height: 2 } };

function petLeg(name: string, x: number, z: number, cat = false): LegacyModelPart {
  const height = cat ? 6 : 7;
  const width = cat ? 1.65 : 2.45;
  const paw = width + 0.45;
  const offset: [number, number] = cat ? [8, 13] : [0, 18];
  const toes = cat ? uvPatch(10, 19, 2, 2) : uvPatch(2, 25, 2, 2);
  return modelPart(name, [x, 24 - height, z], [
    box([-1, -0.55, -1], [2, height, 2], offset, { physicalSize: [width, height - 0.6, width] }),
    box([-paw / 2, height - 1.65, -paw / 2 - 0.7], [paw, 1.65, paw + 0.7], offset, { faceUvRects: toes }),
  ]);
}

export const WOLF_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/wolf/wolf', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 12, -6.7], [
      box([-3.7, -3.2, -2.8], [7.4, 6.4, 5.6], [0, 0], {
        faceUvRects: {
          ...dogFur,
          front: { u: 5, v: 5, width: 5, height: 4 },
          top: { u: 28, v: 0.5, width: 7, height: 5.5 },
        },
      }),
      box([-3.8, -5.35, -0.7], [2.4, 2.8, 1.85], [16, 14], { rotation: [0, 0, -0.22], faceUvRects: dogEar }),
      box([1.4, -5.35, -0.7], [2.4, 2.8, 1.85], [16, 14], { rotation: [0, 0, 0.22], faceUvRects: dogEar, mirror: true }),
      box([-2, 0.25, -5.1], [4, 2.65, 2.65], [0, 10], {
        faceUvRects: { ...dogCream, front: { u: 5.5, v: 7.5, width: 4, height: 2.5 } },
      }),
      box([-0.88, 0.08, -5.48], [1.76, 1.28, 0.85], [7, 7.5], {
        faceUvRects: uvPatch(7, 7.5, 1, 1),
      }),
    ]),
    modelPart('body', [0, 14.8, 2], [box([-3, -4.5, -3], [6, 9, 6], [18, 14], {
      physicalSize: [6.8, 10, 6.5],
      faceUvRects: {
        top: { u: 30, v: 14, width: 6, height: 6 },
        back: { u: 36, v: 21, width: 6, height: 7 },
        left: { u: 18, v: 21, width: 6, height: 7 },
        right: { u: 30, v: 21, width: 6, height: 7 },
      },
    })], [Math.PI / 2, 0, 0]),
    modelPart('mane', [0, 14, -3.5], [box([-4, -3, -3.5], [8, 6, 7], [21, 0], {
      faceUvRects: {
        top: { u: 28, v: 0.5, width: 8, height: 6.5 },
        front: { u: 28, v: 7.5, width: 8, height: 5 },
        back: { u: 43, v: 7.5, width: 8, height: 5 },
        left: { u: 21, v: 7.5, width: 7, height: 5 },
        right: { u: 36, v: 7.5, width: 7, height: 5 },
      },
    })], [Math.PI / 2, 0, 0]),
    petLeg('leg1', -1.85, 5.25), petLeg('leg2', 1.85, 5.25),
    petLeg('leg3', -1.85, -4), petLeg('leg4', 1.85, -4),
    modelPart('tail', [0, 13, 6.5], [
      box([-1.35, -0.45, -1.35], [2.7, 6.5, 2.7], [9, 18], { faceUvRects: uvPatch(11, 20.5, 2, 5) }),
      box([-1, 5.4, -1], [2, 2.8, 2], [9, 18], { faceUvRects: dogCream, rotation: [0.24, 0, 0] }),
    ], [0.85, 0, 0]),
  ],
};

export const WOLF_COLLAR_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/wolf/wolf_collar', logicalTextureSize: [64, 32],
  parts: [
    modelPart('mane', [0, 14, -3.5], [
      box([-4.15, -1.85, -3.65], [8.3, 1.3, 7.3], [21, 0], {
        faceUvRects: uvPatch(28, 7, 8, 1), layer: 'collar',
      }),
    ], [Math.PI / 2, 0, 0]),
  ],
};

const catEar = { ...uvPatch(2, 10, 1, 2), front: { u: 2, v: 11, width: 1, height: 2 } };

export const CAT_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/cat/black', logicalTextureSize: [64, 32],
  parts: [
    modelPart('head', [0, 14.25, -6.6], [
      box([-2.5, -2, -2.5], [5, 4, 5], [0, 0], { physicalSize: [6.6, 5.3, 5] }),
      box([-1.5, 0.05, -3.15], [3, 2, 2], [0, 24], {
        physicalSize: [2.85, 1.85, 1.85],
        faceUvRects: {
          ...uvPatch(6.5, 8, 2, 1),
          front: { u: 2, v: 26, width: 3, height: 2 },
        },
      }),
      ...[-1, 1].flatMap(side => [
        box([side * 2.18 - 1, -4.1, -1.35], [2, 2, 2], [0, 10], {
          faceUvRects: catEar, rotation: [0, 0, side * 0.18],
        }),
        box([side * 2.48 - 0.62, -4.95, -1.1], [1.24, 1.3, 1.5], [0, 10], {
          faceUvRects: uvPatch(2, 10, 1, 2), rotation: [0, 0, side * 0.18],
        }),
      ]),
    ]),
    modelPart('body', [0, 16, 0], [
      box([-2, -8, -3], [4, 16, 6], [20, 0], { physicalSize: [4.9, 13, 5.65] }),
    ], [Math.PI / 2, 0, 0]),
    modelPart('tail1', [0, 15.5, 5.8], [
      box([-0.5, -1, -0.5], [1, 8, 1], [0, 15], { physicalSize: [1.5, 6.8, 1.5] }),
    ], [2.45, 0, 0]),
    { ...modelPart('tail2', [0, 6, 0], [
      box([-0.5, -1.2, -0.5], [1, 8, 1], [4, 15], { physicalSize: [1.25, 6.5, 1.25] }),
    ], [-0.75, 0, 0]), parent: 'tail1' },
    petLeg('backLeftLeg', 1.24, 4.65, true), petLeg('backRightLeg', -1.24, 4.65, true),
    petLeg('frontLeftLeg', 1.18, -4.6, true), petLeg('frontRightLeg', -1.18, -4.6, true),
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
      || kind === 'cow' || kind === 'pig' || kind === 'sheep' || kind === 'chicken' || kind === 'wolf' || kind === 'cat'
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
