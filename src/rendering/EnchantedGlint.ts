import * as THREE from 'three';

const GLINT_NAME = 'enchant-glint';

let sharedMaterial: THREE.MeshBasicMaterial | undefined;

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

/** One shared material. Item meshes keep their own cached materials untouched. */
export function enchantGlintMaterial(): THREE.MeshBasicMaterial {
  if (!sharedMaterial) {
    sharedMaterial = new THREE.MeshBasicMaterial({
      map: createGlintTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
    });
    sharedMaterial.name = 'enchant-glint';
  }
  return sharedMaterial;
}

export function tickEnchantGlint(deltaSeconds: number): void {
  const map = sharedMaterial?.map;
  if (!map || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
  const step = deltaSeconds * 0.18;
  map.offset.x = (map.offset.x + step) % 1;
  map.offset.y = (map.offset.y - step * 0.65) % 1;
  map.needsUpdate = true;
}

function isMesh(node: THREE.Object3D): node is THREE.Mesh {
  return (node as THREE.Mesh).isMesh === true;
}

/** Adds a child glint mesh on every real surface. Shared geometry is not cloned or disposed. */
export function setEnchantGlint(root: THREE.Object3D, enchanted: boolean): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (!isMesh(node) || node.name === GLINT_NAME) return;
    meshes.push(node);
  });
  for (const mesh of meshes) {
    const existing = mesh.children.find((child) => child.name === GLINT_NAME);
    if (!enchanted) {
      existing?.removeFromParent();
      continue;
    }
    if (existing) continue;
    const glint = new THREE.Mesh(mesh.geometry, enchantGlintMaterial());
    glint.name = GLINT_NAME;
    glint.renderOrder = (mesh.renderOrder || 0) + 2;
    glint.frustumCulled = mesh.frustumCulled;
    mesh.add(glint);
  }
}
