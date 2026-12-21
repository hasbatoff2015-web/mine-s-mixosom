import * as THREE from 'three';
import type { TextureAtlas } from './TextureAtlas';

const vertexShader = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = /* glsl */ `
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uMap;
uniform vec4 uTile;
uniform float uTime;

void main() {
  // One sheet per opening. Integer periods keep both flows in phase at wrap.
  float phase = fract(uTime / 12.0);
  float angle = phase * 6.2831853;
  vec2 p = (floor(vUv * vec2(48., 72.)) + 0.5) / vec2(48., 72.);
  float bend = 0.058 * sin(p.y * 12.56637 + angle) + 0.03 * sin(p.y * 31.41593 - angle * 2.);
  vec2 a = fract(p + vec2(bend, -phase));
  vec2 b = fract(vec2(p.x - bend, -p.y + phase + 0.31));
  vec4 mist = texture(uMap, mix(uTile.xy, uTile.zw, a));
  vec4 veil = texture(uMap, mix(uTile.xy, uTile.zw, b));
  float seam = abs(p.x - 0.5 - bend * 2. - (veil.r - 0.3) * 0.19);
  float energy = smoothstep(0.06, 0.76, mist.b + veil.r * 0.5);
  vec3 smoke = mix(vec3(0.115, 0.105, 0.15), vec3(0.52, 0.235, 0.74), energy);
  float fire = (1. - smoothstep(0.008, 0.032, seam)) * smoothstep(0.08, 0.45, veil.b);
  fragColor = vec4(mix(smoke, vec3(1., 0.48, 0.14), fire), 0.87);
}
`;

/** Animated portal sheet. UVs are local 0..1; the atlas tile is sampled inside the shader. */
export function createPortalSheetMaterial(atlas: TextureAtlas): THREE.ShaderMaterial {
  const tile = atlas.tile('block/nether_portal');
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: atlas.texture },
      uTile: { value: new THREE.Vector4(tile.u0, tile.v0, tile.u1, tile.v1) },
      uTime: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
}

export function setPortalSheetTime(material: THREE.Material, timeSeconds: number): void {
  if (!(material instanceof THREE.ShaderMaterial)) return;
  const time = material.uniforms.uTime;
  if (time) time.value = timeSeconds;
}
