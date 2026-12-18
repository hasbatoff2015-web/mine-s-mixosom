import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ThreeEntityHost } from '../entities/ThreeEntityHost';
import { MOB_DEFINITIONS, type MobKind } from '../entities/mobDefinitions';

const select = document.querySelector('select')!;
for (const { kind } of Object.values(MOB_DEFINITIONS)) {
  select.add(new Option(kind, kind));
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x999999);
scene.add(new THREE.AmbientLight(0xffffff, Math.PI));
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;

const host = new ThreeEntityHost(scene);
let mob: ReturnType<typeof host.createMob>;
let startedAt: number;

function animate(seconds: number): void {
  const { kind, width, height, speed } = MOB_DEFINITIONS[select.value as MobKind];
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
  camera.position.set(0.6, 0.25, -1).setLength(distance).add(controls.target);
  controls.minDistance = radius * 0.25;
  controls.maxDistance = distance * 4;
  controls.update();
}

function showMob(): void {
  if (mob) host.disposeVisual(mob.visual, { materials: true });
  mob = host.createMob(select.value as MobKind);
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
