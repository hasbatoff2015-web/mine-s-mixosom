import type { LegacyModelBox, LegacyModelDefinition, LegacyModelPart, LegacyVector } from './LegacyModel';

/**
 * MegaCraft titanium armour. Retains the joint hierarchy and atlas layout of
 * the Mutant Beasts rig by Chumbanotz (AGPL-3.0).
 * https://github.com/Chumbanotz/MutantBeasts/blob/master/src/main/java/chumbanotz/mutantbeasts/client/renderer/entity/model/MutantZombieModel.java
 */
const rect = (u: number, v: number, width: number, height: number) => ({ u, v, width, height });
const steel = rect(80, 6, 6, 6);
const joint = rect(104, 13, 2, 8);
const rail = rect(110, 33, 6, 6);
const cap = rect(86, 0, 6, 6);
const band = rect(104, 28, 6, 4);

// Reuse opaque panels of the original sheet, keeping the light strips off end caps.
function plate(center: LegacyVector, size: LegacyVector, panel = steel, side = panel): LegacyModelBox {
  return {
    origin: [center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2],
    size, textureOffset: [0, 0],
    faceUvRects: { top: cap, bottom: joint, front: panel, back: panel, left: side, right: side },
  };
}

function limbs(n: 1 | 2, s: number): LegacyModelPart[] {
  return [
    { name: 'arm' + n, rotationPoint: [s * 12.2, -7, 0], parent: 'chest', boxes: [
      plate([0, 4, 0], [6.4, 10.5, 7], rect(104, 7, 6, 6)),
    ] },
    { name: 'forearm' + n, rotationPoint: [0, 8, 0], parent: 'arm' + n, boxes: [
      plate([0, 4.7, 0], [7.6, 9.5, 8], rail),
      plate([0, 1, 0], [8.4, 3.2, 8.8], band),
      plate([0, 12.1, -0.5], [7, 6.4, 7.6]),
      plate([-s * 3.25, 11.6, -2.35], [2.4, 3.5, 4.1], band),
    ] },
    { name: 'leg' + n, rotationPoint: [s * 4.4, -0.5, 0], parent: 'pelvis', boxes: [
      plate([0, 4, 0], [6.8, 9.6, 7.8], rect(104, 8, 6, 5)),
      plate([0, 1.65, -0.3], [7.6, 4, 9.2], band),
    ] },
    { name: 'foreleg' + n, rotationPoint: [0, 8, 0], parent: 'leg' + n, boxes: [
      plate([0, 4, 0], [7.8, 9.8, 8.6], rail, rect(12, 56, 4, 12)),
      plate([0, 0.4, -3.8], [8, 2.8, 2.4], band),
      plate([0, 9.1, -1.3], [8.6, 4.3, 11.7]),
    ] },
  ];
}

export const MUTANT_ZOMBIE_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/mutant_zombie',
  logicalTextureSize: [128, 128],
  parts: [
    { name: 'pelvis', rotationPoint: [0, 7, 1.6], boxes: [] },
    { name: 'waist', rotationPoint: [0, 0, 0], parent: 'pelvis', boxes: [
      plate([0, -2.7, 0], [13, 5.6, 9.5], rect(13, 60, 4, 10)),
      plate([0, -5.6, 0], [16, 4.5, 11.6], rect(13, 51, 12, 4), band),
      plate([0, -2, -4.7], [8.6, 3.4, 1.3], rect(13, 45, 12, 5)),
    ] },
    { name: 'chest', rotationPoint: [0, -7, 0], parent: 'waist', boxes: [
      { origin: [-12, -11.5, -8], size: [24, 12, 16], textureOffset: [0, 16], physicalSize: [20.5, 11.2, 13] },
      plate([-13.8, -8.3, 0], [9.4, 7.5, 13.5]),
      plate([13.8, -8.3, 0], [9.4, 7.5, 13.5]),
    ] },
    { name: 'head', rotationPoint: [0, -10.6, -2.4], parent: 'chest', boxes: [
      { origin: [-4, -8, -4], size: [8, 8, 8], textureOffset: [0, 0], physicalSize: [8.4, 8.4, 8.4] },
    ] },
    ...limbs(1, -1), ...limbs(2, 1),
  ],
};
