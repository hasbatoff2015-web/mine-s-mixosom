import * as THREE from 'three';
import type { MobVisualState } from './EntityHost';
import { MEGA_ZOMBIE_MAX_HEALTH } from './megaZombie';

export type TitanSound = 'titan.rage' | 'titan.arc' | 'titan.death' | 'titan.strike';
export type TitanSoundPlayer = (event: TitanSound, x: number, y: number, z: number) => void;

const RAGE_SECONDS = 1.25;

function sound(play: TitanSoundPlayer | undefined, event: TitanSound, state: MobVisualState): void {
  play?.(event, state.x, state.y + state.height * 0.7, state.z);
}

/** One instance per visible boss. Both game modes supply authoritative HP and strike numbers. */
export class TitanEffects {
  private lowestBand?: number;
  private lastStrike = 0;
  private rageStart = -Infinity;
  private pendingVents = 0;
  private criticalStart = Infinity;
  private lastArc = -1;
  private dead = false;
  private readonly energy = new THREE.Vector2();
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly particles = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 24);

  constructor(head: THREE.Object3D, chest: THREE.Object3D) {
    // All armour uses the head's per-entity material. Select cyan in linear
    // colour space before voxel lighting and hurt tint change the palette.
    const material = (head.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material;
    const compile = material.onBeforeCompile;
    const energy = this.energy;
    material.customProgramCacheKey = () => 'titan-energy-v1';
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.uTitan = { value: energy };
      shader.fragmentShader = 'uniform vec2 uTitan;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float plasma = step(2.0 * diffuseColor.r, diffuseColor.g);
        float intensity = diffuseColor.g;`,
      ).replace(
        '#include <opaque_fragment>',
        `vec3 hot = outgoingLight * vec3(2.3, 0.34, 0.31) + vec3(0.13, 0.002, 0.0);
        outgoingLight = mix(outgoingLight, hot, uTitan.x * (1.0 - plasma));
        outgoingLight = mix(outgoingLight, vec3(1.45, 0.055, 0.022) * uTitan.y * intensity, plasma * step(0.01, uTitan.y));
        #include <opaque_fragment>`,
      );
    };
    this.particles.count = 0;
    this.particles.visible = false;
    this.particles.frustumCulled = false;
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particles.setColorAt(0, this.color);
    chest.add(this.particles);
  }

  update(state: MobVisualState, play?: TitanSoundPlayer): void {
    const time = state.visualAge;
    const maximum = state.maxHealth ?? MEGA_ZOMBIE_MAX_HEALTH;
    const hp = state.health ?? maximum;
    if (state.state === 'die' || hp <= 0) {
      if (!this.dead && this.lowestBand !== undefined) sound(play, 'titan.death', state);
      this.dead = true;
      this.particles.visible = false;
      this.energy.set(0, this.criticalStart === Infinity ? 0 : Math.max(0.02, 1 - state.deathSeconds));
      return;
    }
    const strike = state.bossStrike ?? 0;
    if (strike > this.lastStrike) {
      if (state.state === 'attack' && (state.bossStrikeAge ?? 0) < 0.25) sound(play, 'titan.strike', state);
      this.lastStrike = strike;
    }

    // Consume every crossed threshold together. Later snapshots and healing
    // cannot retrigger it. Separate hits wait for the previous vent to end.
    const band = Math.ceil(hp * 10 / maximum);
    this.lowestBand ??= band;
    if (band < this.lowestBand) {
      this.lowestBand = band;
      this.pendingVents++;
    }
    if (this.pendingVents > 0 && time - this.rageStart >= RAGE_SECONDS) {
      this.pendingVents--;
      this.rageStart = time;
      sound(play, 'titan.rage', state);
    }
    if (hp * 20 <= maximum && this.criticalStart === Infinity) this.criticalStart = time;
    const vent = (time - this.rageStart) / RAGE_SECONDS;
    const overload = time - this.criticalStart;
    this.energy.x = vent >= 0 && vent < 1 ? Math.sin(Math.PI * vent) : 0;
    this.energy.y = overload >= 0 ? 0.94 + 0.34 * Math.sin(overload * 21) + 0.2 * Math.sin(overload * 47) : 0;
    this.particles.count = 0;
    if (vent >= 0 && vent < 1) this.steam(vent);
    if (overload >= 0) {
      const burst = Math.floor(overload / 0.53);
      const age = overload - burst * 0.53;
      if (age < 0.24) {
        if (burst !== this.lastArc && burst % 3 === 0) sound(play, 'titan.arc', state);
        this.lastArc = burst;
        this.arc(burst, age);
      }
    }
    this.particles.visible = this.particles.count > 0;
    if (this.particles.visible) {
      this.particles.instanceMatrix.needsUpdate = true;
      this.particles.instanceColor!.needsUpdate = true;
    }
  }

  private cube(x: number, y: number, z: number, length: number, width: number, angle: number, color: number): void {
    const t = this.transform;
    t.position.set(x / 16, y / 16, z / 16);
    t.rotation.z = angle;
    t.scale.set(length / 16, width / 16, width / 16);
    t.updateMatrix();
    const i = this.particles.count++;
    this.particles.setMatrixAt(i, t.matrix);
    this.particles.setColorAt(i, this.color.setHex(color));
  }

  private steam(vent: number): void {
    for (let i = 0; i < 12; i++) {
      const u = (vent - (i >> 1) * 0.085) / 0.57;
      if (u < 0 || u >= 1) continue;
      const size = (1.35 + (i % 3) * 0.65) * Math.sin(Math.PI * u);
      const x = (i % 2 ? 1 : -1) * (13 + u * (4 + 2 * Math.sin(i * 5)));
      this.cube(x, 12 + u * 10, 1 + Math.cos(i * 3.9) * 2, size, size, u * 0.4, i % 3 ? 0xe7edf1 : 0xb9c4cb);
    }
  }

  private arc(burst: number, age: number): void {
    const side = burst % 2 ? 1 : -1;
    const lower = burst % 4 >= 2;
    const flicker = Math.floor(age * 20);
    let x = 0, y = 6;
    for (let i = 1; i <= 6; i++) {
      const nx = side * (i * (lower ? 1.1 : 2.45) + Math.sin(i * 5 + burst) * 1.35);
      const ny = 6 + (lower ? -2.4 : 0.6) * i + (i % 2 ? 1 : -1) * (0.8 + 1.25 * Math.sin(flicker + i * 4));
      const length = Math.hypot(nx - x, ny - y);
      const angle = Math.atan2(ny - y, nx - x);
      this.cube((x + nx) / 2, (y + ny) / 2, -7, length + 0.2, 0.39, angle, 0xff2920);
      this.cube((x + nx) / 2, (y + ny) / 2, -7.18, length + 0.1, 0.16, angle, 0xffe7be);
      x = nx;
      y = ny;
    }
  }

  dispose(): void {
    this.particles.dispose();
    this.particles.geometry.dispose();
    this.particles.material.dispose();
  }
}
