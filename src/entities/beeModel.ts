import type { LegacyModelBox, LegacyModelDefinition, LegacyModelPart } from './LegacyModel';

// Local coordinates around the flight pivot, in sixteenths of a block.
const dark = { u: 26, v: 9, width: 2, height: 1 };
const charcoal = { front: dark, back: dark, left: dark, right: dark, top: dark, bottom: dark };

function stripe(z: number, depth: number, sourceZ = z): LegacyModelBox {
  // Side columns and top rows run in opposite directions on the sheet.
  const start = 5 - sourceZ - depth;
  const edge = { u: start, v: 10, width: depth, height: 7 };
  return {
    origin: [-3.66, -4.16, z], size: [7.32, 7.32, depth], textureOffset: [0, 0],
    faceUvRects: {
      left: edge, right: { ...edge, u: 22 + sourceZ },
      top: { u: 10, v: start, width: 7, height: depth },
      bottom: { u: 17, v: start, width: 7, height: depth },
      front: dark, back: z === 3 ? { u: 27, v: 10, width: 7, height: 7 } : dark,
    },
    faceUvFlipU: { left: true, right: true }, faceUvFlipV: { top: true },
    // The last band ends just beyond the rear face to avoid coplanar surfaces.
    ...(z === 3 ? { physicalSize: [7.32, 7.32, 2.06] as const } : {}),
  };
}

function feeler(side: number): LegacyModelBox[] {
  return [
    {
      origin: [side * 1.94 - 0.3, -4.1, -7.25], size: [0.6, 0.6, 2.8],
      rotation: [-0.48, -side * 0.25, 0], textureOffset: [2, 0], faceUvRects: charcoal,
    },
    {
      origin: [side * 2.3 - 0.52, -5, -7.65], size: [1.04, 1, 1.05],
      textureOffset: [2, 0], faceUvRects: charcoal,
    },
  ];
}

// One double-sided cutout per wing. The unused underside samples empty space.
function wing(side: number): LegacyModelPart {
  return {
    name: side < 0 ? 'rightwing_bone' : 'leftwing_bone', parent: 'body',
    rotationPoint: [side * 1.65, -4.1, -2.3], rotation: [0.25, -side * 0.18, 0],
    boxes: [{
      origin: [side < 0 ? -8.7 : 0, 0, -0.85], size: [8.7, 0, 5.35],
      textureOffset: [0, 0], doubleSided: true, alphaTest: 0.15,
      faceUvFlipU: { top: true },
      faceUvRects: {
        top: { u: side < 0 ? 8 : 15, v: side < 0 ? 18 : 24, width: 7, height: 6 },
        bottom: { u: 0, v: 32, width: 7, height: 6 },
      },
    }],
  };
}

function legs(name: string, z: number, row: number): LegacyModelPart {
  const spread = row === 1 ? 1 : 2;
  return {
    name, parent: 'body', rotationPoint: [0, 3, z],
    boxes: [-1, 1].map((side): LegacyModelBox => {
      const strip = { u: 29 + side * spread, v: row, width: 1, height: 2 };
      return {
        origin: [side * spread - 0.5, -0.2, -0.28], size: [1, 2.2, 0.56], textureOffset: [26, row],
        faceUvRects: { ...charcoal, front: strip, back: strip, left: strip, right: strip },
      };
    }),
  };
}

export const BEE_MODEL: LegacyModelDefinition = {
  texturePath: 'entity/bee', logicalTextureSize: [64, 64],
  parts: [
    {
      name: 'body', rotationPoint: [0, 19, 0],
      boxes: [{
        origin: [-3.5, -4, -5], size: [7, 7, 10], textureOffset: [0, 0],
        faceUvFlipU: { left: true, right: true }, faceUvFlipV: { top: true },
      }],
    },
    {
      name: 'details', parent: 'body', rotationPoint: [0, 0, 0],
      // Repeat the first dark island toward the face without repainting the sheet.
      boxes: [stripe(-3, 1, -1), stripe(-1, 1), stripe(1, 1), stripe(3, 2), ...feeler(-1), ...feeler(1)],
    },
    {
      name: 'stinger', parent: 'body', rotationPoint: [0, -0.5, 5],
      boxes: [{ origin: [-0.2, -0.4, -0.1], size: [0.4, 0.8, 1.9], textureOffset: [26, 7], faceUvRects: charcoal }],
    },
    wing(-1), wing(1),
    legs('leg_front', -2, 1), legs('leg_mid', 0, 3), legs('leg_back', 2, 5),
  ],
};
