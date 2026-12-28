import type * as THREE from 'three';

export const labels = {
  names: 'Ники и HP', chat: 'Чат', armor: 'Броня', hands: 'Предметы',
  glint: 'Чары', skins: 'Разные скины', animation: 'Анимации',
};
export type Feature = keyof typeof labels;
export const features = Object.keys(labels) as Feature[];
export type Setup = Record<Feature, boolean> & { gradual: boolean };

const storageKey = 'dev-crowd-v1';

/** Keep the last checkpoint separate from edits for the next run. Restoring
 * switches must never restart an expensive test on page load. */
export class CrowdJournal {
  readonly setup: Setup = {
    names: true, chat: true, armor: true, hands: true, glint: true, skins: true, animation: true, gradual: false,
  };
  readonly previous = document.createElement('div');
  private last = '';

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      for (const key of [...features, 'gradual'] as const) {
        if (typeof saved?.setup?.[key] === 'boolean') this.setup[key] = saved.setup[key];
      }
      if (typeof saved?.last === 'string') {
        this.last = saved.last;
        this.previous.textContent = 'Прошлый запуск · ' + this.last;
      }
    } catch {
      this.previous.textContent = 'Не удалось прочитать журнал';
    }
  }

  checkpoint(active: Setup, count: number, target: number, stage: string): void {
    const off = features.filter(key => !active[key]).map(key => labels[key]);
    this.last = [new Date().toLocaleTimeString(), active.gradual ? 'по 5' : 'сразу',
      count + '/' + target, stage, off.length ? 'выкл. ' + off.join(', ') : 'всё вкл.'].join(' · ');
    this.save();
  }

  save(): void {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ setup: this.setup, last: this.last }));
    } catch {
      this.previous.textContent = 'Запись журнала недоступна';
    }
  }
}

/** Estimate unique scene maps (RGBA8, including mip levels) and attribute
 * storage. Includes CPU-only sources, excludes driver overhead and render targets. */
export function sceneMiB(scene: THREE.Scene): string {
  const buffers = new Set<ArrayBufferLike>();
  const textures = new Set<THREE.Texture>();
  const geometries = new Set<THREE.BufferGeometry>();
  let bytes = 0;
  function attribute(a?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null): void {
    if (!a || buffers.has(a.array.buffer)) return;
    buffers.add(a.array.buffer);
    bytes += a.array.buffer.byteLength;
  }
  function material(m: THREE.Material): void {
    const map = (m as THREE.MeshBasicMaterial).map;
    if (!map?.image?.width || textures.has(map)) return;
    textures.add(map);
    let { width, height } = map.image;
    const depth = (map as THREE.DataArrayTexture).image.depth || 1;
    for (;;) {
      bytes += width * height * depth * 4;
      if (!map.generateMipmaps || (width === 1 && height === 1)) break;
      width = Math.max(1, width >> 1);
      height = Math.max(1, height >> 1);
    }
  }
  scene.traverse(object => {
    const mesh = object as THREE.InstancedMesh;
    const geo = mesh.geometry;
    if (!geo) return;
    if (!geometries.has(geo)) {
      geometries.add(geo);
      attribute(geo.index);
      for (const a of Object.values(geo.attributes)) attribute(a);
    }
    attribute(mesh.instanceMatrix);
    attribute(mesh.instanceColor);
    if (Array.isArray(mesh.material)) mesh.material.forEach(material);
    else if (mesh.material) material(mesh.material);
  });
  return (bytes / 1048576).toFixed(1);
}
