import type { LegacyModelBox, LegacyModelDefinition, LegacyModelPart, LegacyVector } from './LegacyModel';

export const SKELETON_GEAR = 'entity/skeleton_gear';
export const BOW_HAND_Y = -4.8 / 16;
export const FOOT_OFFSET = 0.68;
export const footDepth = (guard: boolean) => guard ? 4.35 : 3.5;
const gear = { scarf: 0, slate: 1, silver: 2, leather: 3, iron: 4, cloth: 5, brass: 6, crimson: 7 };

// Centres in sixteenths of a block, Y up. Bone strips reuse opaque pixels on the original sheets.
function piece(center: LegacyVector, size: LegacyVector, tile?: number, u = 0, v = 18): LegacyModelBox {
  const [x, y, z] = center;
  const [w, h, d] = size;
  const equipment = tile !== undefined;
  if (equipment) {
    u = (tile % 4) * 16;
    v = Math.floor(tile / 4) * 16;
  }
  const rect = (width: number, height: number) => ({
    u, v, width: Math.max(1, Math.min(equipment ? 16 : 8, Math.round(width))), height: Math.max(1, Math.round(height)),
  });
  const front = rect(w, h);
  const side = rect(d, h);
  const top = rect(w, d);
  return {
    origin: [x - w / 2, -y - h / 2, z - d / 2], size, textureOffset: [u, v],
    texturePath: equipment ? SKELETON_GEAR : undefined,
    faceUvRects: { front, back: front, left: side, right: side, top, bottom: top },
  };
}

function joint(name: string, parent: string | undefined, [x, y, z]: LegacyVector, boxes: LegacyModelBox[]): LegacyModelPart {
  return { name, parent, rotationPoint: [x, -y, z], boxes };
}

function helmet(): LegacyModelBox[] {
  return [
    piece([0, 4.08, 0], [9.8, 1.16, 8.6], gear.iron),
    piece([0, 4.98, 0], [7.6, 0.72, 7], gear.iron),
    piece([0, 4.67, 0], [1.95, 2.26, 8.85], gear.crimson),
    piece([0, 1, 3.6], [8, 5.2, 1.2], gear.iron),
    ...[-1, 1].flatMap(s => [
      piece([s * 4.2, 0.65, 0], [1.4, 5.85, 8.55], gear.iron),
      piece([s * 4.22, 2.85, 0], [1.45, 0.8, 8.65], gear.crimson),
    ]),
  ];
}

function skeleton(guard: boolean): LegacyModelDefinition {
  const hip = guard ? 10.1 : 12.8;
  const chest = (guard ? 21.3 : 20.5) - hip;
  const skull = guard ? 7 : 7.6;
  const span = guard ? 10.5 : 7.3;
  const torso = [
    piece([0, chest / 2, 0.6], [guard ? 3.9 : 1.9, chest + 0.7, guard ? 2.5 : 1.85]),
    piece([0, chest + 1.35, 0], [guard ? 3.5 : 1.85, 3.2, 1.9]),
    piece([0, chest - 2.4, -1.85], [guard ? 2.25 : 1.65, 6.5, 1.3]),
    piece([0, 0, 0], [guard ? 7 : 4.5, 1.85, 3]),
    ...[0, 1, 2].map(i => piece([0, chest - i * (guard ? 2.85 : 2.15), 0], [span - i * 0.45, guard ? 1.95 : 1.25, guard ? 4.7 : 4], undefined, 0, 18 + i)),
  ];
  if (guard) {
    torso.push(
      piece([0, 1.9, 0], [9.4, 2.25, 4.7], gear.leather),
      piece([0, 1.9, -2.55], [2.65, 1.95, 0.6], gear.brass),
      piece([0, 1.9, -2.91], [1.25, 0.9, 0.2], gear.leather),
    );
  } else {
    torso.push(
      piece([0, chest + 0.85, 0.1], [7.6, 1.75, 5.7], gear.scarf),
      piece([-0.5, chest + 0.32, -2.35], [5.9, 1, 1.5], gear.scarf),
      piece([2, chest + 1.2, 2.7], [2.6, 2, 2.1], gear.scarf),
    );
  }
  const parts = [
    joint('body', undefined, [0, hip, 0], torso),
    joint('head', 'body', [0, 26 - hip, -0.5], [
      {
        origin: [-4, -4, -4], size: [8, 8, 8], physicalSize: [skull, skull, skull],
        textureOffset: [0, 0], faceUvRects: { bottom: { u: 8, v: 0, width: 8, height: 8 } },
      },
      ...(guard ? helmet() : []),
    ]),
  ];
  if (guard) {
    parts.push(joint('tabard', 'body', [0, 1.1, -2.05], [
      piece([0, -2.7, 0], [4.1, 5.55, 0.55], gear.cloth),
      piece([0, -3, -0.29], [2.4, 6.35, 0.32], gear.crimson),
      piece([0, -5.7, -0.48], [2.45, 0.4, 0.15], gear.brass),
    ]));
  } else {
    parts.push(joint('scarf', 'body', [2.1, chest + 1.25, 3.1], [
      piece([0, 0, 3.5], [2.55, 1.7, 7.4], gear.scarf),
      piece([0.3, -0.95, 4.4], [2.2, 0.85, 3.6], gear.scarf),
    ]));
  }
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'right' : 'left';
    const arm = guard ? 2.35 : 1.55;
    const leg = guard ? 2.5 : 1.65;
    const pad = guard ? gear.iron : gear.slate;
    const edge = guard ? gear.crimson : gear.silver;
    const upper = [piece([0, -2.1, 0], [arm, 6.1, arm], undefined, 42, 18)];
    if (guard || s > 0) {
      const w = guard ? 5.2 : 3.9;
      upper.push(
        piece([0, -0.45, 0], [w, w - 0.6, w + 0.8], pad),
        piece([s * w * 0.26, -0.46, 0], [0.85, w - 0.45, w + 1], edge),
        piece([0, w / 2 - 0.52, 0], [w - 0.8, 0.65, w - 0.25], pad),
      );
    }
    const fist = guard ? 3.05 : 2.55;
    parts.push(
      joint(side + 'Arm', 'body', [s * (guard ? 6.6 : 4.1), chest, 0], upper),
      joint(side + 'Forearm', side + 'Arm', [0, -4.8, 0], [
        piece([0, -2.3, 0], [arm + 0.1, 5.2, arm + 0.1], undefined, 42, 24),
        piece([0, 16 * BOW_HAND_Y, 0], [fist, fist, fist], undefined, 0, 18),
      ]),
      joint(side + 'Leg', undefined, [s * (guard ? 3.2 : 1.65), hip, 0], [
        piece([0, -hip / 4, 0], [leg, hip / 2 + 0.7, leg], undefined, 2, 18),
      ]),
      joint(side + 'Shin', side + 'Leg', [0, -hip / 2, 0], [
        piece([0, -hip / 4, 0], [leg - 0.08, hip / 2, leg - 0.08], undefined, 2, 23),
        piece([0, 0, -0.35], [leg + 0.65, 1.9, leg + 0.45], undefined, 1, 24),
        piece([0, -hip / 2 + 0.8, -FOOT_OFFSET], [leg + 1, 1.6, footDepth(guard)], undefined, 0, 18),
      ]),
    );
  }
  return { texturePath: guard ? 'entity/nether_skeleton' : 'entity/skeleton', logicalTextureSize: [64, 32], groundY: 0, parts };
}

export const SKELETON_MODEL = skeleton(false);
export const NETHER_SKELETON_MODEL = skeleton(true);
