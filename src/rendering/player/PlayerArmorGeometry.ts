import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ArmorSlot } from '../../items';
import type { PlayerModelVariant } from '../../player/appearance/PlayerAppearance';
import { createTexturedCuboidGeometry, type CuboidSize } from '../TexturedCuboid';
import { PLAYER_MODEL_PIXEL, type PlayerSkinPart } from './PlayerSkinGeometry';
import panels from './armorPanels.json';

type Panel = keyof typeof panels;

function rect(panel: Panel) {
  const [u, v, width, height] = panels[panel] as [number, number, number, number];
  return { u, v, width, height };
}

// Coordinates are in skin pixels about each existing rig mesh centre, -Z forward.
// The two relief pieces on titanium are batched with the shell on the same joint.
function armorGeometry(slot: ArmorSlot, part: PlayerSkinPart, heavy: boolean, slim: boolean) {
  const boxes: THREE.BufferGeometry[] = [];
  const left = part === 'leftArm' || part === 'leftLeg';
  const px = PLAYER_MODEL_PIXEL;

  function box(
    center: CuboidSize, size: CuboidSize, front: Panel, side: Panel,
    back: Panel = front, top: Panel = 'top', bottom: Panel = 'under',
  ) {
    const geometry = createTexturedCuboidGeometry({
      size, physicalSize: [size[0] * px, size[1] * px, size[2] * px],
      logicalTextureSize: [128, 64], textureOffset: [0, 0], mirror: left,
      faceUvFlipU: { left: true },
      faceUvRects: {
        front: rect(front), back: rect(back), top: rect(top), bottom: rect(bottom),
        left: rect(side), right: rect(side),
      },
    });
    boxes.push(geometry.translate(center[0] * px, center[1] * px, center[2] * px));
  }

  if (slot === 'head') {
    // The alpha-cut visor ends above the eyes. No bottom face across the opening.
    const width = heavy ? 9.69 : 9.49;
    const height = heavy ? 9.65 : 9.55;
    box([0, height / 8, 0], [width, height * 0.75, width], 'visor', 'temple', 'neck', 'crown', 'clear');
    if (heavy) box([0, 4.93, -0.1], [1.36, 0.48, 9.86], 'ridge', 'under', 'ridge', 'ridge');
  } else if (slot === 'chest' && part === 'body') {
    // Bottom edge at 1.33 px above the hips, just over the belt at 1.44 px.
    box([0, 7 / 6, 0], [heavy ? 9.79 : 9.62, 35 / 3, heavy ? 5.89 : 5.7],
      'chest', 'flank', 'back', 'plate');
  } else if (slot === 'chest') {
    const depth = heavy ? 6.14 : 5.95;
    const height = heavy ? 5.14 : 5.06;
    box([0, height * 5 / 6, 0], [(heavy ? 5.86 : 5.64) - (slim ? 1 : 0), height, depth],
      'shoulder', 'badge');
  } else if (part === 'body') {
    // Leggings own the buckle. The belt stays on the waist when either leg swings.
    box([0, -5.62, 0], [9.46, 2.12, 5.55], 'belt', 'strap', 'strap', 'plate');
  } else {
    // Overlap the inner skin edges even during a stride. Stagger matching planes
    // on adjacent legs at rest, including the end caps visible during jumps.
    const inset = left ? 0.05 : 0;
    if (slot === 'legs') {
      box([left ? -0.12 : 0.12, 2.12, 0], [5, 8.6 - inset, 5 - inset], 'thigh', 'guard', 'guard');
    } else {
      const height = heavy ? 5.72 : 5.12;
      box([0, height / 2 - 6.36, 0], [heavy ? 5.76 : 5.6, height - inset, (heavy ? 5.91 : 5.74) - inset],
        'shin', 'boot', 'boot');
      if (heavy) box([left ? -0.12 : 0.12, -5.58, -2.91], [5.13, 1.46 - inset, 1.18 - inset],
        'toe', 'under', 'under', 'plate');
    }
  }
  return boxes.length === 1 ? boxes[0]! : mergeGeometries(boxes);
}

export class PlayerArmorGeometryCache {
  private readonly geometries = new Map<string, THREE.BufferGeometry>();

  get(slot: ArmorSlot, part: PlayerSkinPart, heavy: boolean, model: PlayerModelVariant): THREE.BufferGeometry {
    const slim = model === 'slim' && (part === 'leftArm' || part === 'rightArm');
    const key = `${slot}:${part}:${heavy}:${slim}`;
    let geometry = this.geometries.get(key);
    if (!geometry) {
      geometry = armorGeometry(slot, part, heavy, slim);
      geometry.name = `player-armor:${key}`;
      this.geometries.set(key, geometry);
    }
    return geometry;
  }

  get size(): number {
    return this.geometries.size;
  }

  dispose(): void {
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
  }
}
