import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CrowdJournal, sceneMiB } from '../src/dev/CrowdDiagnostics';

afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the previous interrupted run when editing the next group', () => {
  let stored: string | null = null;
  vi.stubGlobal('localStorage', {
    getItem: () => stored,
    setItem: (_key: string, value: string) => { stored = value; },
  });
  vi.stubGlobal('document', { createElement: () => ({ textContent: '' }) });
  const first = new CrowdJournal();
  first.setup.gradual = true;
  first.setup.armor = false;
  first.checkpoint(first.setup, 65, 150, 'до отрисовки');
  first.setup.armor = true;
  first.save();
  const afterReload = new CrowdJournal();
  expect(afterReload.setup.armor).toBe(true);
  expect(afterReload.setup.gradual).toBe(true);
  expect(afterReload.previous.textContent).toContain('по 5 · 65/150 · до отрисовки · выкл. Броня');
});

it('counts shared textures, mips and interleaved buffers once in the DEV scene estimate', () => {
  const scene = new THREE.Scene();
  const map = new THREE.DataArrayTexture(null, 256, 256, 4);
  map.generateMipmaps = true;
  const geometry = new THREE.BufferGeometry();
  const data = new THREE.InterleavedBuffer(new Float32Array(262144), 4);
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
  geometry.setAttribute('a', new THREE.InterleavedBufferAttribute(data, 1, 3));
  for (let i = 0; i < 10; i++) scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map })));
  expect(sceneMiB(scene)).toBe('2.3');
});
