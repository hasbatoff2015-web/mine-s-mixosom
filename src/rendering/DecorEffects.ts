import type { VoxelWorld } from '../world/World';
import { candleOffsets, decorOf } from '../blocks/decor';
import * as THREE from 'three';
import { horizontalFacingNormal, type HorizontalFacing } from '../blocks';

export interface EffectCell {
  x: number;
  y: number;
  z: number;
  kind: string;
  candles?: number;
  facing: HorizontalFacing;
}
const capacity = 1536;

/** Only meshed sections with active effects are indexed. One draw call, 24 Hz maximum. */
export class DecorEffects {
  readonly mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), capacity);
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly sections = new Map<THREE.Group, EffectCell[]>();
  private last = -1;

  private readonly smoke = new WeakMap<EffectCell, { until: number; active: boolean }>();
  private smoking(cell: EffectCell, world: VoxelWorld, time: number) {
    const cached = this.smoke.get(cell);
    if (cached && cached.until > time) return cached.active;
    let active = false;
    for (let i = 1; i <= 32; i++) {
      const e = decorOf(world.getBlock(cell.x, cell.y - i, cell.z, false));
      if (e?.kind === 'chimney') continue;
      active = Boolean(e?.light && (e.kind === 'fireplace' || e.kind === 'campfire'));
      break;
    }
    this.smoke.set(cell, { until: time + 0.5, active });
    return active;
  }
  constructor() {
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  set(group: THREE.Group, cells: EffectCell[]) {
    if (cells.length) this.sections.set(group, cells);
  }
  remove(group: THREE.Group) {
    this.sections.delete(group);
  }
  update(world: VoxelWorld, eye: { x: number; y: number; z: number }, time = performance.now() / 1000) {
    if (time - this.last < 1 / 24) return;
    this.last = time;
    const mesh = this.mesh;
    mesh.count = 0;
    for (const cells of this.sections.values())
      for (const cell of cells) {
        if (mesh.count >= capacity) break;
        const { x, y, z, kind, facing } = cell;
        if ((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 > 32 ** 2) continue;
        if (kind === 'chimney' && !this.smoking(cell, world, time)) continue;
        const [dx, , dz] = horizontalFacingNormal(facing);
        const put = (u: number, v: number, w: number, a: number, b: number, c: number, color: number) => {
          if (mesh.count >= capacity) return;
          this.matrix.makeScale((dx ? c : a) / 16, b / 16, (dx ? a : c) / 16);
          this.matrix.setPosition(x + 0.5 + (u * dz + w * dx) / 16, y + v / 16, z + 0.5 + (w * dz - u * dx) / 16);
          mesh.setMatrixAt(mesh.count, this.matrix);
          mesh.setColorAt(mesh.count++, this.tint.setHex(color));
        };
        const t = time + x * 2.7 + z * 1.1;
        if (kind === 'aquarium') {
          for (let i = 0; i < 3; i++) {
            const phase = t * (1 + i * 0.21) + i * 2;
            const u = Math.sin(phase) * 4.3,
              v = 6.5 + i * 2 + Math.cos(phase * 2) * 0.5,
              w = 3 - i * 2;
            const dir = Math.cos(phase) > 0 ? 1 : -1;
            const color = [0xff8837, 0x68eaea, 0xffcd39][i]!;
            put(u, v, w, 3, 1.7, 1, color);
            put(u - dir * 1.9, v, w + Math.sin(phase * 7) * 0.4, 1, 2.1, 0.5, color);
            put(u + dir * 0.85, v + 0.2, w + 0.55, 0.4, 0.4, 0.2, 0x16172c);
            put(u, v, w, 0.5, 1.75, 1.1, 0xfff8d2);
            put(-5.4, 4 + ((t * 3 + i * 3) % 9), 1, 0.4, 0.4, 0.4, 0xc0ffff);
          }
          continue;
        }
        if (kind === 'crystal_lamp') {
          const h = 10 + Math.sin(t * 2) * 0.7;
          for (let i = -2; i <= 2; i++) {
            const s = 5 - Math.abs(i) * 1.6;
            put(0, h + i * 1.6, 0, s, 1.6, s, [0x4856be, 0x3784ea, 0x49eded, 0x8cfff3, 0xf2fff9][i + 2]!);
          }
          for (let i = 0; i < 4; i++)
            put(
              5 * Math.cos(t + i * 1.6),
              7 + ((time * 4 + i * 2) % 8),
              5 * Math.sin(t + i * 1.6),
              0.5,
              0.5,
              0.5,
              0x97fffb,
            );
          continue;
        }
        if (kind === 'candle') {
          for (const [u, v, h] of candleOffsets(cell.candles)) {
            const height = 2.3 + Math.sin(t * 12 + u) * 0.5;
            put(u, h + 1 + height / 2, v, 1.3, height, 1.3, 0xff721d);
            put(u, h + 1 + height * 0.28, v, 1.45, height * 0.55, 1.45, 0xffdf60);
          }
          continue;
        }
        if (kind !== 'chimney') {
          for (let i = -2; i <= 2; i++) {
            const h = 4 + Math.sin(t * 12 + i * 4) * 0.7 + Math.sin(t * 8 + i * 2) * 0.6;
            const base = 5;
            const u = i * 1.6;
            put(u, base + h / 2, 1, 1.75, h, 1.6, 0xff721d);
            put(u, base + h * 0.28, 1.2, 1.45, h * 0.6, 2, 0xffdf60);
          }

          for (let i = 0; i < 3; i++)
            put(Math.sin(i + t * 2) * 3, 7 + ((time * 6 + i * 2) % 5), 2, 0.4, 0.55, 0.4, 0xffbc28);
        }
        if (kind === 'campfire' || kind === 'chimney')
          for (let i = 0; i < 5; i++) {
            const f = (time * 0.48 + i / 5) % 1,
              s = 1 + 3 * Math.sin(f * Math.PI);
            put(
              Math.sin(t + f * 6) * f * 4,
              (kind === 'chimney' ? 17 : 11) + f * 18,
              0,
              s,
              s,
              s,
              i % 2 ? 0xa9a5a2 : 0x87858a,
            );
          }
      }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  dispose() {
    this.sections.clear();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
