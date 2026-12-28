import * as THREE from 'three';
import { PLAYER_SKIN_WIDTH as SIZE } from './PlayerSkin';

// 1 MiB, below the WebGL2 minimum of 256 layers. Unsupported images,
// exhausted slots and pending loads use their original individual material.
const CAPACITY = 64;
const STRIDE = SIZE * SIZE * 4;

export class SkinArray {
  private readonly bytes = new Uint8Array(STRIDE * CAPACITY);
  readonly texture = new THREE.DataArrayTexture(this.bytes, SIZE, SIZE, CAPACITY);
  private readonly layers = new Map<THREE.Texture, { index: number; version: number }>();
  private readonly free = Array.from({ length: CAPACITY }, (_, i) => CAPACITY - 1 - i);
  private readonly context: CanvasRenderingContext2D | null;
  private readonly failed = new WeakSet<THREE.Texture>();

  constructor() {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    this.context = canvas.getContext('2d', { willReadFrequently: true });
    // DataArrayTexture uploads raw rows, whereas TextureLoader uses flipY.
    this.context?.setTransform(1, 0, 0, -1, 0, SIZE);
  }

  private readonly release = ({ target }: { target: THREE.Texture }): void => {
    const layer = this.layers.get(target);
    if (layer) this.free.push(layer.index);
    target.removeEventListener('dispose', this.release);
    this.layers.delete(target);
  };

  layer(map: THREE.Texture): number {
    const stored = this.layers.get(map);
    if (stored?.version === map.version) return stored.index;
    const ctx = this.context;
    if (!ctx || (!stored && !this.free.length) || this.failed.has(map)
      || !(map.image instanceof HTMLImageElement) || map.image.width !== SIZE || map.image.height !== SIZE) return -1;
    try {
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(map.image, 0, 0);
      const rgba = ctx.getImageData(0, 0, SIZE, SIZE).data;
      const index = stored?.index ?? this.free.pop()!;
      this.bytes.set(rgba, index * STRIDE);
      this.texture.addLayerUpdate(index);
      this.texture.needsUpdate = true;
      this.layers.set(map, { index, version: map.version });
      if (!stored) map.addEventListener('dispose', this.release);
      return index;
    } catch {
      this.failed.add(map);
      return -1;
    }
  }

  dispose(): void {
    for (const map of this.layers.keys()) map.removeEventListener('dispose', this.release);
    this.layers.clear();
    if (this.context) this.context.canvas.width = this.context.canvas.height = 0;
    this.texture.dispose();
  }

  bind(material: THREE.MeshBasicMaterial): void {
    const compile = material.onBeforeCompile;
    material.map = this.texture;
    material.customProgramCacheKey = () => 'player-centroid-skin-array-v1';
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.vertexShader = 'attribute float skinLayer; flat out float vLayer;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = skinLayer;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray map; flat in float vLayer;')
        .replace('#include <map_fragment>', 'diffuseColor *= texture(map, vec3(vMapUv, vLayer));');
    };
  }
}
