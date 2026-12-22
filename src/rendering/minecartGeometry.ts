import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TextureAtlas } from './TextureAtlas';
import { createTexturedCuboidGeometry, useCentroidUVs, type CuboidFace, type CuboidSize, type LogicalUvRect } from './TexturedCuboid';
import { bindEntityLightReceiver, createEntityMaterial } from './worldLighting';

export const MINECART_ENTITY_KIND = 'minecart-entity';
export const MINECART_TEXTURE_KEY = 'entity/minecart';
export const MINECART_TNT_TEXTURE_KEY = 'block/tnt';
export const MINECART_FLOOR_NAME = 'minecart-floor';
export const MINECART_TNT_CARGO_NAME = 'tnt-cargo';

const PX = 1 / 16;
const SHEET = [64, 32] as const;

/** Outside dimensions including the rolled rim, in blocks. */
export const MINECART_WIDTH = 16 * PX;
export const MINECART_LENGTH = 20 * PX;
export const MINECART_WALL = 1.5 * PX;
export const MINECART_FLOOR_THICKNESS = 0.75 * PX;
/** Top of the solid inner floor; must sit above the 2/16 rail strip. */
export const MINECART_FLOOR_TOP = 5 * PX;
export const MINECART_HEIGHT = MINECART_FLOOR_TOP + 8 * PX;
export const RAIL_STRIP_HEIGHT = 2 / 16;
export const MINECART_TNT_SIZE = 0.76;
/** Sit the cargo on the inner floor without sharing the floor plane (z-fight). */
export const MINECART_TNT_SEAT = 0.006;
/** Extra height so arrows/use hit the TNT cube above the rim. */
export const MINECART_HIT_HEIGHT = 1.15;

export interface MinecartVisual extends THREE.Group {
  userData: THREE.Object3D['userData'] & {
    kind: typeof MINECART_ENTITY_KIND;
    variant: 'normal' | 'tnt';
    tntTextureKey?: string;
  };
}

export function isMinecartEntityVisual(object: THREE.Object3D): boolean {
  return object.userData.kind === MINECART_ENTITY_KIND;
}

export function minecartFloorMesh(visual: THREE.Object3D): THREE.Mesh | undefined {
  const found = visual.getObjectByName(MINECART_FLOOR_NAME);
  return found instanceof THREE.Mesh ? found : undefined;
}

// Small details reuse steel from the painted outer wall, never blank sheet margins.
const DARK_STEEL = { u: 6, v: 8, width: 3, height: 2 };
const LIGHT_STEEL = { u: 4, v: 2, width: 12, height: 2 };
const UPRIGHT = { u: 2, v: 3.5, width: 1.5, height: 6.5 };

function steel(size: CuboidSize, center: CuboidSize, uv: LogicalUvRect, omitFaces: CuboidFace[]): THREE.BufferGeometry {
  const edge = { ...uv, width: Math.min(uv.width, size[2]) };
  return createTexturedCuboidGeometry({
    size, textureOffset: [0, 0], logicalTextureSize: SHEET, omitFaces,
    faceUvRects: { front: uv, back: uv, top: uv, bottom: uv, left: edge, right: edge },
  }).translate(center[0] * PX, center[1] * PX, center[2] * PX);
}

/** Local −Z is out. Opposite panels share a batch including the rim and running gear. */
function wallGeometry(long: boolean): THREE.BufferGeometry {
  const width = long ? 17 : 15;
  const pieces = [
    createTexturedCuboidGeometry({
      size: [16, 8, 2], textureOffset: [0, 0], logicalTextureSize: SHEET,
      physicalSize: [width * PX, 6.5 * PX, PX],
      omitFaces: long ? ['top', 'bottom', 'left', 'right'] : ['top', 'bottom'],
    }).translate(0, 8.25 * PX, 0),
    steel([long ? 17 : 16, 1.5, 1.5], [0, 12.25, -0.25], LIGHT_STEEL, long ? ['left', 'right'] : []),
  ];
  for (const x of [-6, 6]) {
    pieces.push(steel([1.5, 6.5, 0.75], [x, 8.25, -0.625], UPRIGHT, ['top', 'bottom', 'back']));
    if (long) {
      // On 45° track the 2 px vertical rail height projects to √2 px
      // along the wheel normal. Seat the tread just below that, also on flats.
      const bottom = RAIL_STRIP_HEIGHT / PX * Math.SQRT1_2 - 1 / 32;
      pieces.push(
        steel([3, 4.5 - bottom, 2.5], [x, (4.5 + bottom) / 2, 1], DARK_STEEL, ['top']),
        steel([1, 1, 0.75], [x, 3.25, -0.375], { u: 5, v: 2, width: 1, height: 1 }, ['back']),
      );
    }
  }
  return mergeGeometries(pieces);
}

export class MinecartVisualFactory {
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private cart?: THREE.MeshBasicMaterial;
  private readonly tntByKey = new Map<string, THREE.MeshBasicMaterial>();
  private floorGeometry?: THREE.BufferGeometry;
  private sideGeometry?: THREE.BufferGeometry;
  private endGeometry?: THREE.BufferGeometry;
  private cargoGeometry?: THREE.BufferGeometry;
  private disposed = false;

  create(): MinecartVisual {
    if (this.disposed) throw new Error('MinecartVisualFactory is disposed');
    const group = new THREE.Group() as MinecartVisual;
    group.name = 'minecart-entity';
    group.userData.kind = MINECART_ENTITY_KIND;
    group.userData.variant = 'normal';

    const cart = this.cart ??= this.texturedMaterial(MINECART_TEXTURE_KEY);
    const floorGeometry = this.floorGeometry ??= this.createFloorGeometry();
    const side = this.sideGeometry ??= wallGeometry(true);
    const end = this.endGeometry ??= wallGeometry(false);

    const floor = new THREE.Mesh(floorGeometry, cart);
    floor.name = MINECART_FLOOR_NAME;
    floor.rotation.x = Math.PI / 2;
    floor.position.y = MINECART_FLOOR_TOP - MINECART_FLOOR_THICKNESS / 2;
    bindEntityLightReceiver(floor);
    group.add(floor);

    this.addWall(group, side, cart, [0, 0, -7 * PX], 0);
    this.addWall(group, side, cart, [0, 0, 7 * PX], Math.PI);
    this.addWall(group, end, cart, [-9 * PX, 0, 0], Math.PI / 2);
    this.addWall(group, end, cart, [9 * PX, 0, 0], -Math.PI / 2);

    this.cargoGeometry ??= new THREE.BoxGeometry(MINECART_TNT_SIZE, MINECART_TNT_SIZE, MINECART_TNT_SIZE);
    const tnt = new THREE.Mesh(this.cargoGeometry, this.tntMaterial(MINECART_TNT_TEXTURE_KEY));
    tnt.name = MINECART_TNT_CARGO_NAME;
    tnt.position.set(0, MINECART_FLOOR_TOP + MINECART_TNT_SEAT + MINECART_TNT_SIZE / 2, 0);
    tnt.visible = false;
    bindEntityLightReceiver(tnt);
    group.add(tnt);

    return group;
  }

  setVariant(visual: THREE.Object3D, variant: 'normal' | 'tnt', textureKey = MINECART_TNT_TEXTURE_KEY): void {
    visual.userData.variant = variant;
    visual.userData.tntTextureKey = textureKey;
    const cargo = visual.getObjectByName(MINECART_TNT_CARGO_NAME);
    if (!(cargo instanceof THREE.Mesh)) return;
    cargo.visible = variant === 'tnt';
    if (variant === 'tnt') cargo.material = this.tntMaterial(textureKey);
  }

  pulsePrimed(visual: THREE.Object3D, fuseRatio: number): void {
    const cargo = visual.getObjectByName(MINECART_TNT_CARGO_NAME);
    if (!cargo) return;
    const pulse = fuseRatio > 0 ? 1 + Math.sin(fuseRatio * 40) * 0.04 * fuseRatio : 1;
    cargo.scale.setScalar(pulse);
    cargo.position.y = MINECART_FLOOR_TOP + MINECART_TNT_SEAT + MINECART_TNT_SIZE * pulse / 2;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.floorGeometry?.dispose();
    this.sideGeometry?.dispose();
    this.endGeometry?.dispose();
    this.cargoGeometry?.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.materials.length = 0;
    this.textures.length = 0;
    this.tntByKey.clear();
  }

  private addWall(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: readonly [number, number, number],
    yaw: number,
  ): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.y = yaw;
    bindEntityLightReceiver(mesh);
    parent.add(mesh);
  }

  private createFloorGeometry(): THREE.BufferGeometry {
    return createTexturedCuboidGeometry({
      size: [20, 16, 2],
      textureOffset: [0, 10],
      logicalTextureSize: SHEET,
      physicalSize: [MINECART_LENGTH, MINECART_WIDTH, MINECART_FLOOR_THICKNESS],
    });
  }

  private tntMaterial(textureKey: string): THREE.MeshBasicMaterial {
    const existing = this.tntByKey.get(textureKey);
    if (existing) return existing;
    const material = this.texturedMaterial(textureKey);
    this.tntByKey.set(textureKey, material);
    return material;
  }

  private texturedMaterial(textureKey: string): THREE.MeshBasicMaterial {
    const map = typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(TextureAtlas.url(textureKey));
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    this.textures.push(map);
    const material = createEntityMaterial({
      map,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    if (textureKey === MINECART_TEXTURE_KEY) useCentroidUVs(material);
    this.materials.push(material);
    return material;
  }
}
