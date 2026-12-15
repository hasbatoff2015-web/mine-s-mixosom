import * as THREE from 'three';

export const CRIT_HIT_PARTICLE_COUNT = 10;
export const CRIT_HIT_MAX_BURSTS = 8;
export const CRIT_HIT_PARTICLE_SIZE = 0.058;

const CRIT_PARTICLE_CAP = CRIT_HIT_PARTICLE_COUNT * CRIT_HIT_MAX_BURSTS;
const CRIT_PALETTE = [0xfff2b2, 0xffd970, 0xf2be54, 0xffe89e] as const;

export interface CritHitParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: number;
}

export interface CritHitBurstState {
  readonly particles: CritHitParticle[];
}

export function createCritHitBurst(
  x: number,
  y: number,
  z: number,
  random: () => number = Math.random,
): CritHitBurstState {
  const particles: CritHitParticle[] = [];
  for (let i = 0; i < CRIT_HIT_PARTICLE_COUNT; i += 1) {
    const angle = (i / CRIT_HIT_PARTICLE_COUNT) * Math.PI * 2 + (random() - 0.5) * 0.55;
    const speed = 1.05 + random() * 1.15;
    const up = 0.75 + random() * 1.05;
    const maxLife = 0.26 + random() * 0.12;
    const color = CRIT_PALETTE[Math.floor(random() * CRIT_PALETTE.length) % CRIT_PALETTE.length]!;
    particles.push({
      x: x + (random() - 0.5) * 0.26,
      y: y + (random() - 0.5) * 0.34,
      z: z + (random() - 0.5) * 0.26,
      vx: Math.cos(angle) * speed,
      vy: up,
      vz: Math.sin(angle) * speed,
      life: maxLife,
      maxLife,
      color,
    });
  }
  return { particles };
}

export function stepCritHitBurst(burst: CritHitBurstState, deltaSeconds: number): boolean {
  const dt = Math.max(0, Math.min(0.1, deltaSeconds));
  const drag = Math.exp(-dt * 4.5);
  let alive = false;
  for (const particle of burst.particles) {
    if (particle.life <= 0) continue;
    particle.life -= dt;
    if (particle.life <= 0) continue;
    particle.vy -= 5.2 * dt;
    particle.vx *= drag;
    particle.vz *= drag;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    alive = true;
  }
  return alive;
}

/**
 * Restrained Minecraft-style critical hit spark pool.
 * Bounded fixed GPU buffers, cosmetic only, spawned strictly on authoritative crits.
 */
export class CombatHitParticles {
  readonly group = new THREE.Group();
  private readonly bursts: CritHitBurstState[] = [];
  private readonly positions = new Float32Array(CRIT_PARTICLE_CAP * 3);
  private readonly colors = new Float32Array(CRIT_PARTICLE_CAP * 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.PointsMaterial({
    vertexColors: true,
    size: CRIT_HIT_PARTICLE_SIZE,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.NormalBlending,
    sizeAttenuation: true,
  });

  constructor() {
    this.group.name = 'combat-hit-particles';
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setDrawRange(0, 0);
    const points = new THREE.Points(this.geometry, this.material);
    points.frustumCulled = false;
    this.group.add(points);
  }

  get activeBurstCount(): number {
    return this.bursts.length;
  }

  get particleCount(): number {
    let count = 0;
    for (const burst of this.bursts) {
      for (const particle of burst.particles) if (particle.life > 0) count += 1;
    }
    return count;
  }

  burst(x: number, y: number, z: number, random: () => number = Math.random): void {
    if (this.bursts.length >= CRIT_HIT_MAX_BURSTS) this.bursts.shift();
    this.bursts.push(createCritHitBurst(x, y, z, random));
  }

  clear(): void {
    this.bursts.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  update(dt: number): void {
    const seconds = Math.max(0, dt);
    if (this.bursts.length === 0) return;
    for (let index = this.bursts.length - 1; index >= 0; index -= 1) {
      if (!stepCritHitBurst(this.bursts[index]!, seconds)) this.bursts.splice(index, 1);
    }
    let write = 0;
    for (const burst of this.bursts) {
      for (const particle of burst.particles) {
        if (particle.life <= 0 || write >= CRIT_PARTICLE_CAP) continue;
        const fade = Math.min(1, particle.life / Math.min(0.18, particle.maxLife));
        this.positions[write * 3] = particle.x;
        this.positions[write * 3 + 1] = particle.y;
        this.positions[write * 3 + 2] = particle.z;
        this.colors[write * 3] = ((particle.color >> 16) & 255) / 255 * fade;
        this.colors[write * 3 + 1] = ((particle.color >> 8) & 255) / 255 * fade;
        this.colors[write * 3 + 2] = (particle.color & 255) / 255 * fade;
        write += 1;
      }
    }
    this.geometry.setDrawRange(0, write);
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.bursts.length = 0;
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
