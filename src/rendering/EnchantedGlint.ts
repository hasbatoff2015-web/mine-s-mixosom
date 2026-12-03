import * as THREE from 'three';

const GLINT_NAME = 'enchant-glint';

let glintTexture: THREE.Texture | undefined;
const glintMaterials = new Map<string, THREE.MeshBasicMaterial>();

function createGlintTexture(): THREE.Texture {
  const size = 64;
  const paint = (data: Uint8ClampedArray | Uint8Array): void => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const stripe = ((x + y) % 16) < 5;
        const offset = (y * size + x) * 4;
        data[offset] = stripe ? 186 : 120;
        data[offset + 1] = stripe ? 120 : 70;
        data[offset + 2] = 255;
        data[offset + 3] = stripe ? 150 : 28;
      }
    }
  };
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (context) {
      const image = context.createImageData(size, size);
      paint(image.data);
      context.putImageData(image, 0, 0);
      const texture = new THREE.CanvasTexture(canvas);
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearFilter;
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    }
  }
  const data = new Uint8Array(size * size * 4);
  paint(data);
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function sharedGlintTexture(): THREE.Texture {
  glintTexture ??= createGlintTexture();
  return glintTexture;
}

interface GlintSurface {
  readonly polygonOffset: boolean;
  readonly polygonOffsetFactor: number;
  readonly polygonOffsetUnits: number;
  readonly side: THREE.Side;
}

function glintSurface(source: THREE.Material | readonly THREE.Material[] | undefined): GlintSurface {
  const material = Array.isArray(source) ? source[0] : source;
  if (!material) {
    return { polygonOffset: false, polygonOffsetFactor: 0, polygonOffsetUnits: 0, side: THREE.FrontSide };
  }
  return {
    polygonOffset: material.polygonOffset,
    polygonOffsetFactor: material.polygonOffsetFactor,
    polygonOffsetUnits: material.polygonOffsetUnits,
    side: material.side,
  };
}

function surfaceKey(surface: GlintSurface): string {
  return `${surface.polygonOffset ? 1 : 0}:${surface.polygonOffsetFactor}:${surface.polygonOffsetUnits}:${surface.side}`;
}

/**
 * Glint material whose depth test matches one source surface.
 * Materials are cached by depth settings and must not be mutated: armor pieces
 * with different polygon offsets cannot share one offset.
 */
export function enchantGlintMaterial(source?: THREE.Material | readonly THREE.Material[]): THREE.MeshBasicMaterial {
  const surface = glintSurface(source);
  const key = surfaceKey(surface);
  let material = glintMaterials.get(key);
  if (!material) {
    material = new THREE.MeshBasicMaterial({
      map: sharedGlintTexture(),
      transparent: true,
      depthTest: true,
      depthWrite: false,
      depthFunc: THREE.EqualDepth,
      blending: THREE.AdditiveBlending,
      polygonOffset: surface.polygonOffset,
      polygonOffsetFactor: surface.polygonOffsetFactor,
      polygonOffsetUnits: surface.polygonOffsetUnits,
      side: surface.side,
      toneMapped: false,
    });
    material.name = 'enchant-glint';
    glintMaterials.set(key, material);
  }
  return material;
}

export function tickEnchantGlint(deltaSeconds: number): void {
  const map = glintTexture;
  if (!map || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
  const step = deltaSeconds * 0.18;
  map.offset.x = (map.offset.x + step) % 1;
  map.offset.y = (map.offset.y - step * 0.65) % 1;
  map.needsUpdate = true;
}

function isMesh(node: THREE.Object3D): node is THREE.Mesh {
  return (node as THREE.Mesh).isMesh === true;
}

function placeGlint(glint: THREE.Mesh, mesh: THREE.Mesh, renderOrder: number): void {
  const material = enchantGlintMaterial(mesh.material);
  if (glint.material !== material) glint.material = material;
  glint.renderOrder = renderOrder;
  glint.position.set(0, 0, 0);
  glint.rotation.set(0, 0, 0);
  glint.scale.set(1, 1, 1);
  glint.frustumCulled = mesh.frustumCulled;
}

/**
 * Child glint on every real surface. Geometry is shared, not cloned.
 * The pass uses equal depth, so it only survives where the source already wrote
 * depth. Transparent texels discarded by the source alphaTest stay dark.
 */
export function setEnchantGlint(root: THREE.Object3D, enchanted: boolean, renderOrder?: number): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (!isMesh(node) || node.name === GLINT_NAME) return;
    meshes.push(node);
  });
  for (const mesh of meshes) {
    const existing = mesh.children.find((child): child is THREE.Mesh => child.name === GLINT_NAME && isMesh(child));
    if (!enchanted) {
      existing?.removeFromParent();
      continue;
    }
    const order = renderOrder ?? (mesh.renderOrder || 0) + 1;
    if (existing) {
      placeGlint(existing, mesh, order);
      continue;
    }
    const glint = new THREE.Mesh(mesh.geometry, enchantGlintMaterial(mesh.material));
    glint.name = GLINT_NAME;
    placeGlint(glint, mesh, order);
    mesh.add(glint);
  }
}
