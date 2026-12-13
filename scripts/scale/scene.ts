// Bundle as a Vite library for local browser measurements. No connection to a game server.
import * as THREE from 'three';
import { RemotePlayerView } from '../../src/net/RemotePlayerView';
import { PlayerVisual } from '../../src/rendering/player/PlayerVisual';
import { MinecraftSkinRegistry } from '../../src/rendering/player/MinecraftSkin';
import { PlayerSkinGeometryCache } from '../../src/rendering/player/PlayerSkinGeometry';
import { ItemVisualFactory } from '../../src/rendering/ItemVisualFactory';
import { DEFAULT_PLAYER_APPEARANCE } from '../../src/player/appearance/PlayerAppearance';
import { VoxelWorld } from '../../src/world/World';

const nextFrame = () => new Promise(requestAnimationFrame);
export async function scene(n: number, width: number, height: number, frames = 45) {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(width, height);
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, width / height, 0.05, 160);
  camera.position.set(0, 73, 4);
  camera.lookAt(0, 70, -12);
  const skins = new MinecraftSkinRegistry(),
    geometry = new PlayerSkinGeometryCache();
  const items = new ItemVisualFactory(),
    world = new VoxelWorld('scale');
  const begin = performance.now();
  const actors = Array.from({ length: n }, (_, i) => {
    const state = {
      id: String(i),
      name: 'Load' + i,
      x: ((i % 15) - 7) * 1.25,
      y: 70,
      z: -Math.floor(i / 15) * 2,
      yaw: Math.PI,
      pitch: 0,
      vx: 1,
      vy: 0,
      vz: 0,
      health: 20,
      gamemode: 'survival' as const,
      sneaking: false,
      onGround: true,
      selectedSlot: 0,
      sprinting: false,
      appearance: DEFAULT_PLAYER_APPEARANCE,
    };
    const visual = new PlayerVisual(skins, geometry, items, DEFAULT_PLAYER_APPEARANCE);
    const view = new RemotePlayerView(state, { visual, world }, 0);
    scene.add(view.group);
    return { view, state };
  });
  const createMs = performance.now() - begin;
  let nodes = 0,
    lines = 0;
  scene.traverse((o) => {
    nodes++;
    if (o instanceof THREE.LineSegments) lines++;
  });
  const rows = [];
  let started = 0,
    prev = performance.now(),
    tick = -1;
  for (let i = -6; i < frames; i++) {
    await nextFrame();
    const t = performance.now(),
      delta = (t - prev) / 1000;
    prev = t;
    if (!i) started = t;
    const step = Math.floor((t - begin) / 50);
    if (step > tick) {
      tick = step;
      for (const { view, state } of actors)
        view.applySnapshot({ ...state, x: state.x + Math.sin(step * 0.05) }, t, tick);
    }
    const a = performance.now();
    for (const { view } of actors) {
      view.interpolate(t, delta, 1);
      view.updateNameplate(camera, t);
    }
    const b = performance.now();
    renderer.render(scene, camera);
    if (i >= 0)
      rows.push([
        t,
        delta * 1000,
        a - t,
        b - a,
        performance.now() - b,
        renderer.info.render.calls,
        renderer.info.render.triangles,
      ]);
  }
  await nextFrame();
  const fps = (1000 * frames) / (performance.now() - started);
  const gl = renderer.getContext(),
    debug = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unavailable';
  for (const { view } of actors) view.dispose();
  geometry.dispose();
  items.dispose();
  skins.dispose();
  renderer.dispose();
  renderer.domElement.remove();
  return { n, width, height, frames, createMs, nodes, lines, rows, fps, gpu };
}
