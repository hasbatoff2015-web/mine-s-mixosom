import * as THREE from 'three';

/** Texels on one repeating smoke tile. */
export const NETHER_SMOKE_MASK = 256;
/** World blocks covered by one texel. */
export const NETHER_SMOKE_WORLD_PER_TEXEL = 6;
export const NETHER_SMOKE_PLANE = 4608;

export interface NetherSmokeLayerSpec {
  readonly height: number;
  readonly driftX: number;
  readonly driftZ: number;
  readonly seed: number;
  readonly alpha: number;
  readonly color: readonly [number, number, number];
}

/** Three slow sheets at fixed world heights. They are not tied to the camera Y. */
export const NETHER_SMOKE_LAYERS: readonly NetherSmokeLayerSpec[] = [
  { height: 112, driftX: 0.42, driftZ: 0.06, seed: 11, alpha: 0.34, color: [0.2, 0.03, 0.05] },
  { height: 146, driftX: -0.28, driftZ: 0.14, seed: 29, alpha: 0.24, color: [0.14, 0.02, 0.04] },
  { height: 178, driftX: 0.18, driftZ: -0.1, seed: 47, alpha: 0.16, color: [0.1, 0.015, 0.03] },
];

const vertexShader = /* glsl */ `
out vec2 vUv;
out vec2 vLocal;
void main() {
  vUv = uv;
  vLocal = position.xy / (${NETHER_SMOKE_PLANE / 2}.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = /* glsl */ `
in vec2 vUv;
in vec2 vLocal;
out vec4 fragColor;
uniform sampler2D uMap;
uniform vec2 uRepeat;
uniform vec2 uOffset;
uniform vec3 uColor;
uniform float uAlpha;

void main() {
  float mask = texture(uMap, vUv * uRepeat + uOffset).r;
  float edge = max(abs(vLocal.x), abs(vLocal.y));
  float fade = 1.0 - smoothstep(0.78, 0.98, edge);
  float alpha = mask * fade * uAlpha;
  if (alpha < 0.015) discard;
  fragColor = vec4(uColor, alpha);
}
`;

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix + seed, 374761393) ^ Math.imul(iy + (seed >>> 16), 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function lattice(x: number, y: number, cells: number, seed: number, size: number): number {
  const scale = size / cells;
  const fx = x / scale;
  const fy = y / scale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const sample = (ix: number, iy: number): number => hash2(
    ((ix % cells) + cells) % cells,
    ((iy % cells) + cells) % cells,
    seed,
  );
  const a = sample(x0, y0);
  const b = sample(x0 + 1, y0);
  const c = sample(x0, y0 + 1);
  const d = sample(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Soft 0..1 coverage. Edges blend; the tile is not a field of hard squares. */
export function netherSmokeMask(size = NETHER_SMOKE_MASK, seed = 11): Uint8Array {
  const alpha = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const broad = lattice(x, y, 4, seed, size);
      const body = lattice(x, y, 9, seed + 3, size);
      const edge = lattice(x, y, 18, seed + 9, size);
      const field = broad * 0.55 + body * 0.3 + edge * 0.15;
      const shaped = Math.min(1, Math.max(0, (field - 0.34) / 0.42));
      alpha[y * size + x] = Math.round(shaped * shaped * 255);
    }
  }
  return alpha;
}

/**
 * UV offset that cancels camera X/Z and adds the layer's own drift.
 * The sheet can be recentered on the camera without the smoke sliding with it.
 */
export function netherSmokeOffset(
  cameraX: number,
  cameraZ: number,
  timeSeconds: number,
  driftX: number,
  driftZ: number,
  span: number,
): { readonly x: number; readonly y: number } {
  return {
    x: (cameraX + timeSeconds * driftX) / span,
    y: -(cameraZ + timeSeconds * driftZ) / span,
  };
}

export class NetherSmokeLayer {
  readonly object = new THREE.Group();
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly textures: THREE.DataTexture[] = [];
  private active = false;

  constructor() {
    this.object.name = 'nether-smoke';
    const span = NETHER_SMOKE_MASK * NETHER_SMOKE_WORLD_PER_TEXEL;
    const repeat = NETHER_SMOKE_PLANE / span;
    for (const spec of NETHER_SMOKE_LAYERS) {
      const alpha = netherSmokeMask(NETHER_SMOKE_MASK, spec.seed);
      const data = new Uint8Array(alpha.length * 4);
      for (let i = 0; i < alpha.length; i += 1) {
        const value = alpha[i] ?? 0;
        data[i * 4] = value;
        data[i * 4 + 1] = value;
        data[i * 4 + 2] = value;
        data[i * 4 + 3] = 255;
      }
      const texture = new THREE.DataTexture(data, NETHER_SMOKE_MASK, NETHER_SMOKE_MASK);
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.colorSpace = THREE.NoColorSpace;
      texture.needsUpdate = true;
      this.textures.push(texture);
      const uniforms = {
        uMap: { value: texture },
        uRepeat: { value: new THREE.Vector2(repeat, repeat) },
        uOffset: { value: new THREE.Vector2() },
        uColor: { value: new THREE.Color(spec.color[0], spec.color[1], spec.color[2]) },
        uAlpha: { value: spec.alpha },
      };
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        fog: false,
      });
      this.materials.push(material);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(NETHER_SMOKE_PLANE, NETHER_SMOKE_PLANE), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.frustumCulled = false;
      mesh.renderOrder = -600;
      mesh.position.y = spec.height;
      mesh.userData.smoke = spec;
      this.object.add(mesh);
    }
    this.object.visible = false;
  }

  setActive(active: boolean): void {
    this.active = active;
    this.object.visible = active;
  }

  /**
   * Horizontal position follows the camera so the finite sheet stays overhead.
   * The mask offset is world-locked, and each sheet keeps its own world height.
   */
  update(cameraX: number, cameraZ: number, timeSeconds: number): void {
    if (!this.active) return;
    const span = NETHER_SMOKE_MASK * NETHER_SMOKE_WORLD_PER_TEXEL;
    this.object.position.x = cameraX;
    this.object.position.z = cameraZ;
    this.object.children.forEach((child, index) => {
      const spec = NETHER_SMOKE_LAYERS[index];
      const material = this.materials[index];
      if (!spec || !material) return;
      const offset = netherSmokeOffset(cameraX, cameraZ, timeSeconds, spec.driftX, spec.driftZ, span);
      material.uniforms.uOffset!.value.set(offset.x, offset.y);
    });
  }

  dispose(): void {
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    for (const child of this.object.children) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    this.object.clear();
  }
}
