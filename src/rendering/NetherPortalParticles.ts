import * as THREE from 'three';
import { BlockId } from '../blocks';
import { findNetherPortalFrame, portalSheetQuad } from '../world/netherPortal';
import type { VoxelWorld } from '../world/World';

/** Enough for three portals at about twenty specks each. The pool is not grown. */
const POOL = 60;
const PER_PORTAL = 20;

export interface PortalAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PortalSpeck {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  life: number;
  maxLife: number;
}

const COLORS = [
  [0.28, 0.05, 0.45],
  [0.52, 0.12, 0.86],
  [0.74, 0.52, 0.96],
] as const;

/** One center per lit frame, not one point per portal block. */
export function collectPortalAnchors(
  world: VoxelWorld,
  camera: { x: number; y: number; z: number },
  radius = 12,
  limit = 3,
): PortalAnchor[] {
  const anchors: PortalAnchor[] = [];
  const seen = new Set<string>();
  const x0 = Math.floor(camera.x) - radius;
  const z0 = Math.floor(camera.z) - radius;
  const y0 = Math.max(1, Math.floor(camera.y) - 6);
  const y1 = Math.min(250, Math.floor(camera.y) + 8);
  for (let x = x0; x <= x0 + radius * 2 && anchors.length < limit; x += 1) {
    for (let z = z0; z <= z0 + radius * 2 && anchors.length < limit; z += 1) {
      for (let y = y0; y <= y1 && anchors.length < limit; y += 1) {
        if (world.getBlock(x, y, z, false) !== BlockId.NetherPortal) continue;
        const frame = findNetherPortalFrame(world, x, y, z);
        if (!frame) continue;
        const sheet = portalSheetQuad(frame);
        const key = `${sheet.anchor.x},${sheet.anchor.y},${sheet.anchor.z}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [minX, minY, minZ] = sheet.corners[0]!;
        const [maxX, , maxZ] = sheet.corners[2]!;
        anchors.push({
          x: (minX + maxX) / 2,
          y: (minY + (sheet.corners[2]?.[1] ?? minY)) / 2,
          z: frame.axis === 'z' ? minZ : (minZ + maxZ) / 2,
        });
      }
    }
  }
  return anchors;
}

export function stepPortalSpeck(speck: PortalSpeck, dt: number): void {
  const step = Math.max(0, Math.min(0.05, dt));
  speck.life -= step;
  const turn = speck.spin * step;
  const cosine = Math.cos(turn);
  const sine = Math.sin(turn);
  const x = speck.x * cosine - speck.z * sine;
  const z = speck.x * sine + speck.z * cosine;
  speck.x = x + speck.vx * step;
  speck.y += speck.vy * step;
  speck.z = z + speck.vz * step;
  if (Math.abs(speck.x) > 0.85) speck.vx *= -1;
  if (speck.y > 1.35 || speck.y < -1.35) speck.vy *= -1;
  if (Math.abs(speck.z) > 0.35) speck.vz *= -1;
}

/**
 * Small purple specks around lit portals. Same pooling idea as the ash, without a glow disc.
 */
export class NetherPortalParticles {
  readonly group = new THREE.Group();
  private readonly specks: PortalSpeck[] = [];
  private readonly colors = new Float32Array(POOL * 3);
  private readonly positions = new Float32Array(POOL * 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.PointsMaterial;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.group.name = 'nether-portal-specks';
    this.material = new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.045,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const points = new THREE.Points(this.geometry, this.material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    this.group.add(points);
    for (let index = 0; index < POOL; index += 1) {
      this.specks.push(this.fresh());
      const color = COLORS[index % COLORS.length]!;
      this.colors[index * 3] = color[0];
      this.colors[index * 3 + 1] = color[1];
      this.colors[index * 3 + 2] = color[2];
    }
  }

  update(dt: number, anchors: readonly PortalAnchor[]): void {
    if (anchors.length === 0) {
      this.geometry.setDrawRange(0, 0);
      return;
    }
    const used = Math.min(POOL, anchors.length * PER_PORTAL);
    for (let index = 0; index < used; index += 1) {
      const speck = this.specks[index]!;
      const portal = Math.floor(index / PER_PORTAL);
      if (speck.life <= 0) Object.assign(speck, this.fresh());
      stepPortalSpeck(speck, dt);
      const anchor = anchors[portal];
      if (!anchor) continue;
      this.positions[index * 3] = anchor.x + speck.x;
      this.positions[index * 3 + 1] = anchor.y + speck.y;
      this.positions[index * 3 + 2] = anchor.z + speck.z;
    }
    this.geometry.setDrawRange(0, used);
    this.geometry.attributes.position!.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.group.clear();
  }

  private fresh(): PortalSpeck {
    return {
      x: (this.random() - 0.5) * 1.2,
      y: (this.random() - 0.5) * 2.2,
      z: (this.random() - 0.5) * 0.4,
      vx: (this.random() - 0.5) * 0.12,
      vy: (this.random() - 0.5) * 0.1,
      vz: (this.random() - 0.5) * 0.05,
      spin: (this.random() - 0.5) * 0.6,
      life: 2.4 + this.random() * 3.2,
      maxLife: 5.6,
    };
  }
}
