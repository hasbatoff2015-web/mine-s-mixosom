import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockId } from '../src/blocks';
import { ChunkMesher } from '../src/rendering/ChunkMesher';
import { SignRenderer } from '../src/rendering/SignRenderer';
import { SIGN_SHEET_KEY, type TextureAtlas } from '../src/rendering/TextureAtlas';
import { signVisualParts } from '../src/rendering/specialBlockGeometry';
import { VoxelWorld } from '../src/world/World';

const atlas = { tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }) } as unknown as TextureAtlas;
afterEach(() => vi.unstubAllGlobals());

function signMesh(state: { attachment: 'floor' | 'wall'; facing?: 'north' | 'east' | 'south' | 'west'; signRotation?: number }) {
  const world = new VoxelWorld('sign-model');
  const chunk = world.getChunk(0, 0)!;
  chunk.blocks.fill(BlockId.Air);
  chunk.set(8, 40, 8, BlockId.OakSign);
  world.setBlockState(8, 40, 8, state);
  const meshed = new ChunkMesher(atlas, (x, y, z) => world.getBlockState(x, y, z)).build(chunk, world);
  meshed.cutout.computeBoundingBox();
  const bounds = meshed.cutout.boundingBox!.clone();
  const position = meshed.cutout.getAttribute('position');
  const uv = meshed.cutout.getAttribute('uv');
  const front = new THREE.Box3();
  // Locate the full writing surface by its four source corners, not face order.
  for (let i = 0; i < uv.count; i += 4) {
    if (uv.getX(i) !== 4 / 128 || uv.getY(i) !== 1 - 28 / 64 || uv.getX(i + 1) !== 52 / 128) continue;
    for (let j = i; j < i + 4; j++) front.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, j));
  }
  expect(front.isEmpty()).toBe(false);
  for (const value of Object.values(meshed)) if (value instanceof THREE.BufferGeometry) value.dispose();
  return { world, bounds, vertices: position.count, front: front.getCenter(new THREE.Vector3()) };
}

describe('sign entity model', () => {
  it('maps the writing surface, the raised rails and the two support types to sign.png', () => {
    const standing = signVisualParts('floor');
    const wall = signVisualParts('wall');
    expect([...standing, ...wall].every((part) => part.texture === SIGN_SHEET_KEY)).toBe(true);
    expect(wall[0]!.faces).toBe(standing[0]!.faces);
    const board = standing[0]!;
    expect(board.faces.south?.uv).toEqual([2 / 64, 1 - 14 / 32, 26 / 64, 1 - 2 / 32]);
    expect(board.faces.north?.uv).toEqual([28 / 64, 1 - 14 / 32, 52 / 64, 1 - 2 / 32]);
    expect(board.faces.up?.uv).toEqual([2 / 64, 1 - 2 / 32, 26 / 64, 1]);
    expect(board.faces.west?.uv).not.toEqual(board.faces.east?.uv);
    const [post, base] = standing.slice(3);
    expect(post!.faces.south?.uv).toEqual([2 / 64, 1 - 30 / 32, 4 / 64, 1 - 16 / 32]);
    expect(post!.faces.west?.uv).not.toEqual(board.faces.west?.uv);
    expect(board.size[0]).toBeLessThanOrEqual(1);
    expect(board.size[0] / board.size[1]).toBeCloseTo(2);
    expect(post!.center[1] + post!.size[1] / 2).toBe(board.center[1] - board.size[1] / 2);
    expect(post!.center[1] - post!.size[1] / 2).toBe(base!.center[1] + base!.size[1] / 2);
    expect(base!.center[1] - base!.size[1] / 2).toBe(0);
    const wallBoard = wall[0]!;
    expect(wall.slice(3)).toHaveLength(2);
    for (const mount of wall.slice(3)) {
      expect(mount.center[2] - mount.size[2] / 2).toBe(-0.5);
      expect(mount.center[2] + mount.size[2] / 2).toBe(wallBoard.center[2] - wallBoard.size[2] / 2);
    }
  });

  it('keeps the four text rows in front of the board and clear of both rails at every angle', () => {
    const fillText = vi.fn();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillText }) }) });
    const states = [
      ...Array.from({ length: 16 }, (_, signRotation) => ({ attachment: 'floor' as const, signRotation })),
      ...(['north', 'east', 'south', 'west'] as const).map((facing) => ({ attachment: 'wall' as const, facing })),
    ];
    for (const state of states) {
      const { world, front } = signMesh(state);
      const lines = ['Вход', 'Склад', 'Третий ряд', 'Последний'] as const;
      world.setSignText(8, 40, 8, lines);
      const signs = new SignRenderer(world, () => true);
      fillText.mockClear();
      signs.sync();
      expect(fillText.mock.calls.map(([text]) => text)).toEqual(lines);
      const text = signs.group.children[0] as THREE.Mesh<THREE.PlaneGeometry>;
      const gap = text.position.clone().sub(front);
      expect(gap.length()).toBeCloseTo(0.006, 5);
      expect(gap.normalize().dot(text.getWorldDirection(new THREE.Vector3()))).toBeCloseTo(1, 5);
      const parts = signVisualParts(state.attachment);
      const board = parts[0]!;
      expect(text.geometry.parameters.width).toBeLessThan(board.size[0]);
      for (const rail of parts.slice(1, 3)) {
        expect(rail.center[2] - rail.size[2] / 2).toBe(board.center[2] + board.size[2] / 2);
        expect(Math.abs(rail.center[1] - board.center[1]) - rail.size[1] / 2).toBeGreaterThan(text.geometry.parameters.height / 2);
      }
      signs.dispose();
    }
  });

  it('keeps the foot on the floor and the wall mounts flush on all four sides', () => {
    const { bounds: floor0, vertices } = signMesh({ attachment: 'floor', signRotation: 0 });
    expect(vertices).toBe(25 * 4);
    expect(floor0.min.y).toBe(40);
    expect(floor0.max.y).toBe(41);
    const floor4 = signMesh({ attachment: 'floor', signRotation: 4 }).bounds;
    const floor8 = signMesh({ attachment: 'floor', signRotation: 8 }).bounds;
    expect(floor0.max.x - floor0.min.x).toBeCloseTo(1);
    expect(floor4.max.z - floor4.min.z).toBeCloseTo(1);
    expect(floor8.getCenter(new THREE.Vector3()).x).toBeCloseTo(8.5);
    for (const facing of ['north', 'east', 'south', 'west'] as const) {
      const { bounds, vertices } = signMesh({ attachment: 'wall', facing });
      expect(vertices, facing).toBe(24 * 4);
      expect(bounds.min.y).toBe(40.25);
      expect(bounds.max.y).toBe(40.75);
      const back = facing === 'north' ? bounds.max.z : facing === 'south' ? bounds.min.z
        : facing === 'east' ? bounds.min.x : bounds.max.x;
      expect(back).toBe(facing === 'north' || facing === 'west' ? 9 : 8);
      const span = facing === 'east' || facing === 'west'
        ? bounds.max.z - bounds.min.z : bounds.max.x - bounds.min.x;
      expect(span, facing).toBeCloseTo(1);
      const depth = facing === 'east' || facing === 'west'
        ? bounds.max.x - bounds.min.x : bounds.max.z - bounds.min.z;
      expect(depth, facing).toBeCloseTo(2 / 16);
    }
  });
});
