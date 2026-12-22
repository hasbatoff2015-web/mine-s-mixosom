import * as THREE from 'three';
import type { MobVisualState } from './EntityHost';
import { PET_CREEPER_MODEL_SCALE } from './cosmeticPets';

function fuseProgress(seconds: number): number {
  return THREE.MathUtils.clamp(seconds / 1.5, 0, 1);
}

function pulse(progress: number): number {
  return Math.sin(progress * (14 + 26 * progress));
}

export function creeperFuseVisualScale(seconds: number): readonly [number, number, number] {
  const progress = fuseProgress(seconds);
  const swell = progress * (0.055 + 0.035 * pulse(progress));
  return [1 + swell, 1 + swell * 0.65, 1 + swell];
}

/** Reuse the rig's own material and sampled texel. Keep the original face island unlit by the fuse. */
export function bindCrystalGlow(head: THREE.Object3D): void {
  const mesh = head.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const material = mesh.material;
  const glow = { value: 0 };
  head.userData.crystalGlow = glow;
  const compile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'creeper-crystals-v1';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uCrystalGlow = glow;
    shader.fragmentShader = 'uniform float uCrystalGlow;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      bool faceIsland = vMapUv.x >= 0.125 && vMapUv.x < 0.25 && vMapUv.y < 0.75;
      float crystal = faceIsland ? 0.0 : smoothstep(0.025, 0.22, diffuseColor.g - diffuseColor.r);`,
    ).replace(
      '#include <opaque_fragment>',
      `outgoingLight += vec3(0.12, 0.95, 1.0) * crystal * uCrystalGlow;
      #include <opaque_fragment>`,
    );
  };
}

export function poseCreeper(state: MobVisualState): void {
  const head = state.model.head as THREE.Object3D;
  const pet = state.kind === 'pet_creeper';
  const time = state.visualAge;
  const stride = Math.min(1, state.locomotionSpeed / 1.5);
  const phase = state.walkPhase * 2;
  const sway = Math.sin(phase) * stride;
  const idle = Math.sin(time * 2.4) * (1 - stride);
  // The simulation already winds down the fuse. Ease over skipped snapshots too.
  const dt = Math.max(0, time - (head.userData.poseTime ?? time));
  const seconds = pet || state.state === 'die' ? 0
    : Math.max(state.fuseSeconds, (head.userData.visualFuse ?? 0) - dt * 8);
  head.userData.poseTime = time;
  head.userData.visualFuse = seconds;
  const progress = fuseProgress(seconds);
  const shake = progress * progress * Math.sin(time * 72);
  head.rotation.z = idle * 0.009 + sway * 0.052 + shake * 0.035;
  head.position.x = sway * 0.018 + shake * 0.019;
  head.position.y = head.userData.basePositionY - 0.025 * sway * sway - 0.003 * Math.abs(idle) - 0.012 * Math.abs(shake);
  if (!pet) head.userData.crystalGlow.value = progress * (0.9 + pulse(progress) * 0.35);

  state.model.legs.forEach((leg, index) => {
    const sign = state.model.legSwingSigns[index]!;
    const lift = Math.max(0, sign * Math.cos(phase)) * stride;
    leg.position.z = Number(leg.userData.basePositionZ) - sign * sway * 0.085;
    leg.position.y = Number(leg.userData.basePositionY) + lift * 0.055;
    leg.rotation.x = lift * 0.18;
  });
  const root = state.visual as THREE.Object3D;
  if (pet) root.scale.setScalar(PET_CREEPER_MODEL_SCALE);
  else root.scale.set(...creeperFuseVisualScale(seconds));
}
