import * as THREE from 'three';
import { BlockId } from '../blocks';
import type { VoxelWorld } from '../world/World';

const POOL = 36;

export interface PortalAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Mote {
  anchor: number;
  angle: number;
  spin: number;
  radius: number;
  y: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
}

const vertexShader = /* glsl */ `
in float aSize;
in float aGlow;
out float vGlow;
void main() {
  vGlow = aGlow;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (140.0 / max(1.0, -view.z));
  gl_Position = projectionMatrix * view;
}
`;

const fragmentShader = /* glsl */ `
in float vGlow;
out vec4 fragColor;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float dist = length(uv);
  if (dist > 0.5) discard;
  float falloff = smoothstep(0.5, 0.05, dist);
  vec3 color = mix(vec3(0.32, 0.08, 0.62), vec3(0.78, 0.45, 1.0), vGlow);
  fragColor = vec4(color, falloff * (0.35 + vGlow * 0.45));
}
`;

/** Nearby active portal cells. Bounded so a lit frame does not scan the world. */
export function collectPortalAnchors(
  world: Pick<VoxelWorld, 'getBlock'>,
  camera: { x: number; y: number; z: number },
  radius = 12,
  limit = 18,
): PortalAnchor[] {
  const anchors: PortalAnchor[] = [];
  const x0 = Math.floor(camera.x) - radius;
  const z0 = Math.floor(camera.z) - radius;
  const y0 = Math.max(1, Math.floor(camera.y) - 6);
  const y1 = Math.min(250, Math.floor(camera.y) + 8);
  for (let x = x0; x <= x0 + radius * 2 && anchors.length < limit; x += 1) {
    for (let z = z0; z <= z0 + radius * 2 && anchors.length < limit; z += 1) {
      for (let y = y0; y <= y1 && anchors.length < limit; y += 1) {
        if (world.getBlock(x, y, z, false) === BlockId.NetherPortal) anchors.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      }
    }
  }
  return anchors;
}

export function stepPortalMote(mote: Mote, dt: number): void {
  const step = Math.max(0, Math.min(0.05, dt));
  mote.life -= step;
  mote.angle += mote.spin * step;
  mote.y += mote.vy * step;
  if (mote.y > 1.1 || mote.y < -0.2) mote.vy *= -1;
}

/**
 * Pooled purple motes around active portals. One geometry. No motes when no portal is nearby.
 */
export class NetherPortalParticles {
  readonly group = new THREE.Group();
  private readonly motes: Mote[] = [];
  private readonly positions = new Float32Array(POOL * 3);
  private readonly sizes = new Float32Array(POOL);
  private readonly glows = new Float32Array(POOL);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.group.name = 'nether-portal-motes';
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aGlow', new THREE.BufferAttribute(this.glows, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const points = new THREE.Points(this.geometry, this.material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    this.group.add(points);
    for (let index = 0; index < POOL; index += 1) this.motes.push(this.fresh(0));
  }

  update(dt: number, anchors: readonly PortalAnchor[]): void {
    if (anchors.length === 0) {
      this.geometry.setDrawRange(0, 0);
      return;
    }
    let write = 0;
    for (const mote of this.motes) {
      if (mote.life <= 0 || mote.anchor >= anchors.length) Object.assign(mote, this.fresh(anchors.length));
      stepPortalMote(mote, dt);
      const anchor = anchors[mote.anchor % anchors.length];
      if (!anchor || mote.life <= 0 || write >= POOL) continue;
      this.positions[write * 3] = anchor.x + Math.cos(mote.angle) * mote.radius;
      this.positions[write * 3 + 1] = anchor.y + mote.y;
      this.positions[write * 3 + 2] = anchor.z + Math.sin(mote.angle) * mote.radius;
      this.sizes[write] = mote.size;
      this.glows[write] = 0.35 + 0.65 * (mote.life / mote.maxLife);
      write += 1;
    }
    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.attributes.aSize!.needsUpdate = true;
    this.geometry.attributes.aGlow!.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.group.clear();
  }

  private fresh(anchorCount: number): Mote {
    const spin = (this.random() < 0.5 ? -1 : 1) * (0.25 + this.random() * 0.7);
    return {
      anchor: anchorCount > 0 ? Math.floor(this.random() * anchorCount) : 0,
      angle: this.random() * Math.PI * 2,
      spin,
      radius: 0.25 + this.random() * 0.55,
      y: (this.random() - 0.5) * 1.2,
      vy: (this.random() - 0.45) * 0.18,
      size: 4 + this.random() * 10,
      life: 2.2 + this.random() * 3.4,
      maxLife: 5.6,
    };
  }
}
