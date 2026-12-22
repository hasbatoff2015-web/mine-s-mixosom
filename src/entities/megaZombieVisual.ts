import * as THREE from 'three';
import type { MobVisualState } from './EntityHost';
import { MEGA_ZOMBIE_MAX_HEALTH } from './megaZombie';

export type TitanSound = 'titan.rage' | 'titan.arc' | 'titan.death' | 'titan.strike';
export type TitanSoundPlayer = (event: TitanSound, x: number, y: number, z: number) => void;

const RAGE_SECONDS = 1.25;
const CRACKLE_INTERVAL = 1.59;
const STEAM_CAPACITY = 12;

function sound(play: TitanSoundPlayer | undefined, event: TitanSound, state: MobVisualState): void {
  play?.(event, state.x, state.y + state.height * 0.7, state.z);
}

// The skin reuses the same texels on both limbs. Project a second set of UVs
// from the chest core in the rest pose so sparks wrap corners and move with each joint.
function bindArcUVs(root: THREE.Object3D, chest: THREE.Object3D): THREE.BufferGeometry[] {
  const owned: THREE.BufferGeometry[] = [];
  root.updateMatrixWorld(true);
  const inverse = chest.matrixWorld.clone().invert();
  const point = new THREE.Vector3();
  root.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh)) return;
    // The factory caches identical limb geometry across sides and entities.
    const geometry: THREE.BufferGeometry = mesh.geometry.clone();
    mesh.geometry = geometry;
    owned.push(geometry);
    const positions = geometry.getAttribute('position');
    const uv = new THREE.BufferAttribute(new Float32Array(2 * positions.count), 2);
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      const z = point.z + 6.5 / 16;
      uv.setXY(i, (point.x + z * 0.72) / 2, (point.y - 5.5 / 16 - z * 0.64) / 2);
    }
    geometry.setAttribute('arcUv', uv);
  });
  return owned;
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
  private readonly energy = new THREE.Vector3(0, 0, -1);
  private readonly armour: THREE.BufferGeometry[];
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly particles = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), STEAM_CAPACITY);

  constructor(root: THREE.Object3D, head: THREE.Object3D, chest: THREE.Object3D, arcs: THREE.Texture) {
    this.armour = bindArcUVs(root, chest);
    arcs.colorSpace = THREE.NoColorSpace;
    arcs.wrapS = arcs.wrapT = THREE.RepeatWrapping;
    arcs.magFilter = THREE.LinearFilter;
    arcs.minFilter = THREE.LinearMipmapLinearFilter;
    arcs.generateMipmaps = true;
    // All armour uses the head's per-entity material. Select cyan in linear
    // colour space before voxel lighting and hurt tint change the palette.
    const material = (head.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material;
    const compile = material.onBeforeCompile;
    const energy = this.energy;
    material.customProgramCacheKey = () => 'titan-surface-discharge-v2';
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.uTitan = { value: energy };
      shader.uniforms.uArcMap = { value: arcs };
      // Stagger the two waves. Each changes direction only when it has faded.
      shader.vertexShader = `
        uniform vec3 uTitan;
        attribute vec2 arcUv;
        varying vec4 vArcUv;
        vec2 turnArc(float cycle) {
          float angle = floor(cycle) * 2.4;
          float c = cos(angle), s = sin(angle);
          return mat2(c, s, -s, c) * arcUv;
        }
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vArcUv = vec4(0.0);
        if (uTitan.z >= 0.0) {
          vArcUv = vec4(turnArc(uTitan.z), turnArc(uTitan.z + 0.5) + 0.43) + 0.5;
        }
      `);
      shader.fragmentShader = `
        uniform vec3 uTitan;
        uniform sampler2D uArcMap;
        varying vec4 vArcUv;
        vec3 discharge(vec2 uv, float phase) {
          vec3 mask = texture2D(uArcMap, uv).rgb;
          float age = fract(phase) - 0.52 * mask.b / max(mask.g, 0.004);
          float pulse = smoothstep(0.0, 0.045, age) * (1.0 - smoothstep(0.07, 0.47, age));
          return pulse * (vec3(2.2, 1.65, 1.38) * mask.r + vec3(1.05, 0.032, 0.016) * mask.g);
        }
      ` + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float plasma = step(2.0 * diffuseColor.r, diffuseColor.g);
        float intensity = diffuseColor.g;`,
      ).replace(
        '#include <opaque_fragment>',
        `vec3 hot = outgoingLight * vec3(2.3, 0.34, 0.31) + vec3(0.13, 0.002, 0.0);
        outgoingLight = mix(outgoingLight, hot, uTitan.x * (1.0 - plasma));
        outgoingLight = mix(outgoingLight, vec3(1.45, 0.055, 0.022) * uTitan.y * intensity, plasma * step(0.01, uTitan.y));
        // Keep the 32 x 16 head island readable, including the pulsing eyes.
        if (uTitan.z >= 0.0 && (vMapUv.x > 0.25 || vMapUv.y < 0.875)) {
          outgoingLight += discharge(vArcUv.xy, uTitan.z) + discharge(vArcUv.zw, uTitan.z + 0.5);
        }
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
      this.energy.set(0, this.criticalStart === Infinity ? 0 : Math.max(0.02, 1 - state.deathSeconds), -1);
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
    this.energy.z = overload >= 0 ? overload / 0.66 : -1;
    this.particles.count = 0;
    if (vent >= 0 && vent < 1) this.steam(vent);
    if (overload >= 0) {
      const burst = Math.floor(overload / CRACKLE_INTERVAL);
      if (burst > this.lastArc) {
        sound(play, 'titan.arc', state);
        this.lastArc = burst;
      }
    }
    this.particles.visible = this.particles.count > 0;
    if (this.particles.visible) {
      this.particles.instanceMatrix.needsUpdate = true;
      this.particles.instanceColor!.needsUpdate = true;
    }
  }

  private steam(vent: number): void {
    for (let i = 0; i < STEAM_CAPACITY; i++) {
      const u = (vent - (i >> 1) * 0.085) / 0.57;
      if (u < 0 || u >= 1) continue;
      const size = (1.35 + (i % 3) * 0.65) * Math.sin(Math.PI * u);
      const x = (i % 2 ? 1 : -1) * (13 + u * (4 + 2 * Math.sin(i * 5)));
      const t = this.transform;
      t.position.set(x / 16, (12 + u * 10) / 16, (1 + Math.cos(i * 3.9) * 2) / 16);
      t.rotation.z = u * 0.4;
      t.scale.setScalar(size / 16);
      t.updateMatrix();
      const index = this.particles.count++;
      this.particles.setMatrixAt(index, t.matrix);
      this.particles.setColorAt(index, this.color.setHex(i % 3 ? 0xe7edf1 : 0xb9c4cb));
    }
  }

  dispose(): void {
    for (const geometry of this.armour) geometry.dispose();
    this.particles.dispose();
    this.particles.geometry.dispose();
    this.particles.material.dispose();
  }
}
