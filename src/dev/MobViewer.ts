import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ItemVisualFactory } from '../rendering/ItemVisualFactory';
import { ThreeEntityHost } from '../entities/ThreeEntityHost';
import { MOB_DEFINITIONS, type MobKind } from '../entities/mobDefinitions';

const select = document.querySelector('select')!;
for (const { kind } of Object.values(MOB_DEFINITIONS)) {
  select.add(new Option(kind, kind));
}
const requestedKind = new URLSearchParams(location.search).get('kind');
if (requestedKind && requestedKind in MOB_DEFINITIONS) select.value = requestedKind;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x999999);
scene.add(new THREE.AmbientLight(0xffffff, Math.PI));
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;

const itemVisuals = new ItemVisualFactory();
const host = new ThreeEntityHost(scene, { itemVisuals });
let current: MobKind;
let mob: ReturnType<typeof host.createMob>;
let startedAt: number;

function animate(seconds: number): void {
  const { kind, width, height, speed } = MOB_DEFINITIONS[current];
  const locomotionSpeed = Math.min(speed, 2.2);
  host.syncMob({
    ...mob, kind, width, height, locomotionSpeed,
    x: 0, y: 0, z: 0, yaw: 0,
    state: 'wander', stateSeconds: seconds, visualAge: seconds,
    walkPhase: seconds * Math.max(3, locomotionSpeed * 4.5),
    deathSeconds: 0, fuseSeconds: 0, hurtFlashSeconds: 0, onFire: false,
  });
}

function frameMob(): void {
  const bounds = new THREE.Box3().setFromObject(mob.visual as THREE.Object3D, true);
  bounds.getCenter(controls.target);
  const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const angle = Math.atan(Math.tan(halfFov) * Math.min(camera.aspect, 1));
  const distance = 1.15 * radius / Math.sin(angle);
  const view = new URLSearchParams(location.search).get('view');
  const offset = view === 'front' ? [0, 0.12, -1] as const
    : view === 'side' ? [1, 0.12, 0] as const
    : [0.6, 0.25, -1] as const;
  camera.position.set(offset[0], offset[1], offset[2]).setLength(distance).add(controls.target);
  controls.minDistance = radius * 0.25;
  controls.maxDistance = distance * 4;
  controls.update();
}

async function showMob(): Promise<void> {
  const kind = select.value as MobKind;
  if (kind === 'skeleton') {
    // Use the same alpha-derived bow geometry as the game without loading every item.
    await itemVisuals.loadGeneratedAsset('item/bow');
    if (select.value !== kind) return;
  }
  current = kind;
  if (mob) host.disposeVisual(mob.visual, { materials: true });
  mob = host.createMob(kind);
  host.attach(mob.visual);
  startedAt = performance.now();
  animate(0);
  frameMob();
}

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

resize();
showMob();
select.addEventListener('change', showMob);
window.addEventListener('resize', () => {
  resize();
  frameMob();
});
renderer.setAnimationLoop(() => {
  animate((performance.now() - startedAt) / 1000);
  renderer.render(scene, camera);
});
