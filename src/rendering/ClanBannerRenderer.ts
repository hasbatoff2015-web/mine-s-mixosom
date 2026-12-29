import * as THREE from 'three';
import type { NetworkClanBanner } from '../../shared/protocol';
import { isClanBannerId } from '../../shared/clanProgression';
import { paintClanBannerCloth } from './clanBannerDesigns';

interface BannerVisual {
  root: THREE.Group;
  signature: string;
}

function clothGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    -0.42, 1.55, 0.03, 0.42, 1.55, 0.03, 0.42, 0.42, 0.03,
    -0.42, 1.55, 0.03, 0.42, 0.42, 0.03, -0.42, 0.42, 0.03,
    -0.42, 0.42, 0.03, 0.42, 0.42, 0.03, 0.0, 0.08, 0.03,
  ]);
  const uvs = new Float32Array([
    0, 1, 1, 1, 1, 0.25,
    0, 1, 1, 0.25, 0, 0.25,
    0, 0.25, 1, 0.25, 0.5, 0,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export class ClanBannerRenderer {
  readonly group = new THREE.Group();
  private readonly visuals = new Map<string, BannerVisual>();
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly cloth = clothGeometry();
  private readonly pole = new THREE.BoxGeometry(0.08, 1.85, 0.08);
  private readonly bar = new THREE.BoxGeometry(1.0, 0.08, 0.08);
  private readonly wood = new THREE.MeshLambertMaterial({ color: 0x6b4a2b });
  private banners: readonly NetworkClanBanner[] = [];

  constructor() {
    this.group.name = 'clan-banners';
  }

  sync(banners: readonly NetworkClanBanner[]): void {
    this.banners = banners;
    const seen = new Set<string>();
    for (const banner of banners) {
      if (!isClanBannerId(banner.designId)) continue;
      seen.add(banner.clanId);
      const signature = `${banner.designId}:${banner.x}:${banner.y}:${banner.z}`;
      const existing = this.visuals.get(banner.clanId);
      if (existing && existing.signature === signature) continue;
      if (existing) {
        this.group.remove(existing.root);
        existing.root.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.Material && child.material !== this.wood) {
            child.material.dispose();
          }
        });
      }
      const root = new THREE.Group();
      const pole = new THREE.Mesh(this.pole, this.wood);
      pole.position.set(0, 0.92, 0);
      const bar = new THREE.Mesh(this.bar, this.wood);
      bar.position.set(0, 1.78, 0);
      const cloth = new THREE.Mesh(this.cloth, new THREE.MeshLambertMaterial({
        map: this.textureFor(banner.designId),
        side: THREE.DoubleSide,
      }));
      root.add(pole, bar, cloth);
      root.position.set(banner.x + 0.5, banner.y, banner.z + 0.5);
      this.group.add(root);
      this.visuals.set(banner.clanId, { root, signature });
    }
    for (const [clanId, visual] of this.visuals) {
      if (seen.has(clanId)) continue;
      this.group.remove(visual.root);
      this.visuals.delete(clanId);
    }
  }

  dispose(): void {
    this.sync([]);
    this.cloth.dispose();
    this.pole.dispose();
    this.bar.dispose();
    this.wood.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.textures.clear();
  }

  private textureFor(designId: string): THREE.Texture {
    const cached = this.textures.get(designId);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) paintClanBannerCloth(ctx, designId, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(designId, texture);
    return texture;
  }
}
