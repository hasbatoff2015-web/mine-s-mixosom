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
  float wave = sin(vUv.y * 7.5 + uTime * 1.15) * 0.018 + sin(vUv.x * 5.5 - uTime * 0.85) * 0.014;
  vec2 flowA = fract(vUv + vec2(uTime * 0.035, uTime * 0.018) + vec2(wave, wave * 0.45));
  vec2 flowB = fract(vUv * vec2(1.0, -1.0) + vec2(0.37, 0.2) + vec2(-uTime * 0.022, uTime * 0.03) + vec2(-wave * 0.7, wave));
  vec2 atlasA = mix(uTile.xy, uTile.zw, flowA);
  vec2 atlasB = mix(uTile.xy, uTile.zw, flowB);
  vec4 primary = texture(uMap, atlasA);
  vec4 secondary = texture(uMap, atlasB);
  vec3 color = mix(primary.rgb, secondary.rgb, 0.42);
  float glow = 0.86 + 0.14 * sin(uTime * 1.6 + vUv.x * 5.0 + vUv.y * 3.4);
  color *= glow;
  float alpha = max(primary.a, secondary.a) * 0.9;
  if (alpha < 0.04) discard;
  fragColor = vec4(color, alpha);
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
