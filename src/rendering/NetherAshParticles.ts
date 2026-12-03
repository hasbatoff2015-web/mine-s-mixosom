import * as THREE from 'three';

/** Pooled ash and embers. Cosmetic only: no collision, no save, no network. */
const POOL = 42;
const ASH_COUNT = 30;

interface AshSpeck {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  ember: boolean;
}

export function stepAshSpeck(speck: AshSpeck, dt: number): void {
  const step = Math.max(0, Math.min(0.05, dt));
  speck.life -= step;
  speck.x += speck.vx * step;
  speck.y += speck.vy * step;
  speck.z += speck.vz * step;
}

export class NetherAshParticles {
  readonly group = new THREE.Group();
  private readonly specks: AshSpeck[] = [];
  private readonly positions = new Float32Array(POOL * 3);
  private readonly colors = new Float32Array(POOL * 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.PointsMaterial;
  private active = false;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.group.name = 'nether-ash';
    this.material = new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.045,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const points = new THREE.Points(this.geometry, this.material);
    points.frustumCulled = false;
    points.renderOrder = 2;
    this.group.add(points);
    for (let index = 0; index < POOL; index += 1) this.specks.push(this.fresh(index < ASH_COUNT, 0, 0, 0));
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.group.visible = active;
    if (!active) {
      for (const speck of this.specks) speck.life = 0;
      this.geometry.setDrawRange(0, 0);
    }
  }

  update(dt: number, camera: { x: number; y: number; z: number }): void {
    if (!this.active) return;
    let write = 0;
    for (const speck of this.specks) {
      if (speck.life <= 0) Object.assign(speck, this.fresh(speck.ember, camera.x, camera.y, camera.z));
      stepAshSpeck(speck, dt);
      if (speck.life <= 0 || write >= POOL) continue;
      const fade = Math.min(1, speck.life / Math.min(0.4, speck.maxLife));
      this.positions[write * 3] = speck.x;
      this.positions[write * 3 + 1] = speck.y;
      this.positions[write * 3 + 2] = speck.z;
      const color = speck.ember ? [0.85, 0.28, 0.08] : [0.22, 0.2, 0.18];
      this.colors[write * 3] = color[0]! * fade;
      this.colors[write * 3 + 1] = color[1]! * fade;
      this.colors[write * 3 + 2] = color[2]! * fade;
      write += 1;
    }
    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.attributes.color!.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.group.clear();
  }

  private fresh(ember: boolean, x: number, y: number, z: number): AshSpeck {
    const angle = this.random() * Math.PI * 2;
    const radius = 2 + this.random() * 8;
    return {
      x: x + Math.cos(angle) * radius,
      y: y + (this.random() - 0.2) * 6,
      z: z + Math.sin(angle) * radius,
      vx: (this.random() - 0.5) * (ember ? 0.16 : 0.08),
      vy: ember ? 0.06 + this.random() * 0.14 : -0.03 + this.random() * 0.06,
      vz: (this.random() - 0.5) * (ember ? 0.16 : 0.08),
      life: 2.5 + this.random() * 3.5,
      maxLife: 6,
      ember,
    };
  }
}
