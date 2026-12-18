import * as THREE from 'three';
import type { CuboidFace, LogicalUvRect, TextureSize } from '../rendering/TexturedCuboid';
import type { VoxelVisualFactory } from './voxelVisuals';
import {
  LEGACY_MODEL_GROUND_Y,
  LEGACY_MODEL_UNITS_PER_BLOCK,
  type LegacyVector,
  legacyBoxCenterToLocal,
  legacyRotationPointToWorld,
  legacyRotationToThree,
} from './legacySpace';

export {
  LEGACY_MODEL_GROUND_Y,
  LEGACY_MODEL_UNITS_PER_BLOCK,
  type LegacyVector,
  legacyBoxCenterToLocal,
  legacyRotationPointToWorld,
  legacyRotationToThree,
} from './legacySpace';

export interface LegacyModelBox {
  /** addBox origin relative to the part rotation point, in legacy model units. */
  readonly origin: LegacyVector;
  readonly size: LegacyVector;
  readonly textureOffset: readonly [u: number, v: number];
  /** Fixed rotation around the cuboid center in legacy radians. */
  readonly rotation?: LegacyVector;
  readonly mirror?: boolean;
  readonly faceUvFlipU?: Partial<Readonly<Record<CuboidFace, boolean>>>;
  readonly faceUvFlipV?: Partial<Readonly<Record<CuboidFace, boolean>>>;
  readonly faceUvRects?: Partial<Readonly<Record<CuboidFace, LogicalUvRect>>>;
  /** Optional render dimensions in legacy model units; UV layout still uses `size`. */
  readonly physicalSize?: LegacyVector;
  /** Legacy addBox inflation in model units. */
  readonly inflate?: number;
  readonly texturePath?: string;
  readonly glow?: boolean;
  readonly doubleSided?: boolean;
  readonly alphaTest?: number;
  /** Optional mesh tag, e.g. wolf collar overlay. */
  readonly layer?: string;
}

export interface LegacyModelPart {
  readonly name: string;
  /** setRotationPoint value in legacy model units. */
  readonly rotationPoint: LegacyVector;
  readonly boxes: readonly LegacyModelBox[];
  /** Legacy model Euler angles, radians. */
  readonly rotation?: LegacyVector;
  /**
   * Parent part name. Child pivots are relative to the parent, in legacy
   * Y-down units, and are not shifted by the ground line.
   */
  readonly parent?: string;
}

export interface LegacyModelDefinition {
  readonly texturePath: string;
  readonly logicalTextureSize: TextureSize;
  readonly parts: readonly LegacyModelPart[];
  readonly groundY?: number;
}

export interface BuiltLegacyModel {
  readonly root: THREE.Group;
  readonly parts: ReadonlyMap<string, THREE.Group>;
}

export function buildLegacyModel(
  visuals: VoxelVisualFactory,
  name: string,
  definitions: readonly LegacyModelDefinition[],
): BuiltLegacyModel {
  const root = new THREE.Group();
  root.name = name;
  const parts = new Map<string, THREE.Group>();

  for (const definition of definitions) {
    for (const partDefinition of definition.parts) {
      let part = parts.get(partDefinition.name);
      if (!part) {
        part = new THREE.Group();
        part.name = `${name}:${partDefinition.name}`;
        const pivot = partDefinition.parent
          ? legacyChildPivot(partDefinition.rotationPoint)
          : legacyRotationPointToWorld(
            partDefinition.rotationPoint,
            definition.groundY ?? LEGACY_MODEL_GROUND_Y,
          );
        part.position.set(...pivot);
        if (partDefinition.rotation) part.rotation.set(...legacyRotationToThree(partDefinition.rotation));
        part.userData.baseRotationX = part.rotation.x;
        part.userData.baseRotationY = part.rotation.y;
        part.userData.baseRotationZ = part.rotation.z;
        part.userData.basePositionX = part.position.x;
        part.userData.basePositionY = part.position.y;
        part.userData.basePositionZ = part.position.z;
        part.userData.baseLegacyPivotX = partDefinition.rotationPoint[0];
        part.userData.baseLegacyPivotY = partDefinition.rotationPoint[1];
        part.userData.baseLegacyPivotZ = partDefinition.rotationPoint[2];
        part.userData.legacyParent = partDefinition.parent;
        parts.set(partDefinition.name, part);
      }
      for (const box of partDefinition.boxes) {
        const mesh = visuals.addTexturedCuboid(part, {
          size: box.size,
          textureOffset: box.textureOffset,
          logicalTextureSize: definition.logicalTextureSize,
          ...(box.physicalSize === undefined ? {} : {
            physicalSize: [
              box.physicalSize[0] / LEGACY_MODEL_UNITS_PER_BLOCK,
              box.physicalSize[1] / LEGACY_MODEL_UNITS_PER_BLOCK,
              box.physicalSize[2] / LEGACY_MODEL_UNITS_PER_BLOCK,
            ] as LegacyVector,
          }),
          ...(box.mirror === undefined ? {} : { mirror: box.mirror }),
          ...(box.faceUvFlipU === undefined ? {} : { faceUvFlipU: box.faceUvFlipU }),
          ...(box.faceUvFlipV === undefined ? {} : { faceUvFlipV: box.faceUvFlipV }),
          ...(box.faceUvRects === undefined ? {} : { faceUvRects: box.faceUvRects }),
          ...(box.inflate === undefined ? {} : { inflate: box.inflate / LEGACY_MODEL_UNITS_PER_BLOCK }),
        }, legacyBoxCenterToLocal(box), box.texturePath ?? definition.texturePath, {
          glow: box.glow === true,
          doubleSided: box.doubleSided === true,
          ...(box.alphaTest === undefined ? {} : { alphaTest: box.alphaTest }),
        });
        if (box.rotation) mesh.rotation.set(...legacyRotationToThree(box.rotation));
        if (box.layer) mesh.userData.petLayer = box.layer;
      }
    }
  }
  for (const definition of definitions) {
    for (const partDefinition of definition.parts) {
      const part = parts.get(partDefinition.name);
      if (!part || part.parent) continue;
      const parent = partDefinition.parent ? parts.get(partDefinition.parent) : undefined;
      (parent ?? root).add(part);
    }
  }
  return { root, parts };
}

/** Child setRotationPoint, relative to the parent, legacy Y-down to Three Y-up. */
export function legacyChildPivot(point: LegacyVector): LegacyVector {
  return [
    point[0] / LEGACY_MODEL_UNITS_PER_BLOCK,
    -point[1] / LEGACY_MODEL_UNITS_PER_BLOCK,
    point[2] / LEGACY_MODEL_UNITS_PER_BLOCK,
  ];
}
