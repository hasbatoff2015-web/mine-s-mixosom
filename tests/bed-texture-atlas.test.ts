import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bedItemVisualParts, bedVisualParts, signVisualParts } from '../src/rendering/specialBlockGeometry';
import {
  BED_SHEET_KEY, BED_SHEET_SIZE, SIGN_SHEET_HEIGHT, SIGN_SHEET_KEY, SIGN_SHEET_WIDTH, TextureAtlas,
} from '../src/rendering/TextureAtlas';

afterEach(() => vi.unstubAllGlobals());

describe('entity sheet atlas registration', () => {
  it('centers both placed halves on the item seam without changing their size or UVs', () => {
    const preview = bedItemVisualParts();
    const head = bedVisualParts('head'), foot = bedVisualParts('foot');
    expect(preview).toHaveLength(head.length + foot.length);
    for (const [index, part] of [...head, ...foot].entries()) {
      const [x, y, z] = part.center;
      expect(preview[index]).toEqual({ ...part, center: [x, y, z + (index < head.length ? -0.5 : 0.5)] });
    }
  });

  it('samples only painted texels for both bed halves, boards and mounts', () => {
    const parts = [...bedItemVisualParts(), ...signVisualParts('floor'), ...signVisualParts('wall')];
    for (const key of [BED_SHEET_KEY, SIGN_SHEET_KEY]) {
      const { width, height, data } = PNG.sync.read(readFileSync(new URL(`../public/textures/${key}.png`, import.meta.url)));
      for (const part of parts.filter((part) => part.texture === key)) {
        for (const [face, { uv }] of Object.entries(part.faces)) {
          const [u0, v0, u1, v1] = uv;
          const left = Math.min(u0, u1) * width, right = Math.max(u0, u1) * width;
          const top = (1 - Math.max(v0, v1)) * height, bottom = (1 - Math.min(v0, v1)) * height;
          expect([left, right, top, bottom].every(Number.isInteger)).toBe(true);
          expect(0 <= left && left < right && right <= width && 0 <= top && top < bottom && bottom <= height).toBe(true);
          let minAlpha = 255;
          for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) minAlpha = Math.min(minAlpha, data[(y * width + x) * 4 + 3]!);
          }
          expect(minAlpha, `${key} ${part.center} ${face}`).toBe(255);
        }
      }
    }
  });

  it('loads the actual bed and sign sheets without cropping either to a block tile', async () => {
    const png = readFileSync(new URL('../public/textures/entity/bed/white.png', import.meta.url));
    expect(png.readUInt32BE(16)).toBe(BED_SHEET_SIZE);
    expect(png.readUInt32BE(20)).toBe(BED_SHEET_SIZE);
    const signPng = readFileSync(new URL('../public/textures/entity/sign.png', import.meta.url));
    expect(signPng.readUInt32BE(16)).toBe(SIGN_SHEET_WIDTH);
    expect(signPng.readUInt32BE(20)).toBe(SIGN_SHEET_HEIGHT);

    const draws: Array<{ source: string; args: unknown[] }> = [];
    const canvas = { width: 0, height: 0 } as HTMLCanvasElement;
    const context = {
      canvas,
      imageSmoothingEnabled: true,
      fillStyle: '',
      drawImage(source: { src?: string }, ...args: unknown[]) {
        if (source.src) draws.push({ source: source.src, args });
      },
      fillRect() {},
      clearRect() {},
    };
    canvas.getContext = (() => context as unknown as CanvasRenderingContext2D) as unknown as HTMLCanvasElement['getContext'];
    vi.stubGlobal('document', { createElement: () => canvas });
    class FakeImage {
      naturalWidth = 32;
      naturalHeight = 32;
      decoding = 'async';
      onload?: () => void;
      onerror?: () => void;
      private path = '';
      get src() { return this.path; }
      set src(value: string) {
        this.path = value;
        if (value.endsWith('/entity/bed/white.png')) {
          this.naturalWidth = BED_SHEET_SIZE;
          this.naturalHeight = BED_SHEET_SIZE;
        } else if (value.endsWith('/entity/sign.png')) {
          this.naturalWidth = SIGN_SHEET_WIDTH;
          this.naturalHeight = SIGN_SHEET_HEIGHT;
        }
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);

    const atlas = await TextureAtlas.create();
    const draw = draws.find((entry) => entry.source.endsWith('/entity/bed/white.png'));
    expect(draw).toBeDefined();
    expect(draw!.args).toHaveLength(2); // Full-resolution drawImage(image, x, y).
    const bed = atlas.tile(BED_SHEET_KEY);
    const fallback = atlas.tile('block/missing');
    expect(bed).not.toEqual(fallback);
    expect((bed.u1 - bed.u0) * canvas.width).toBe(BED_SHEET_SIZE);
    expect((bed.v1 - bed.v0) * canvas.height).toBe(BED_SHEET_SIZE);
    const signDraw = draws.find((entry) => entry.source.endsWith('/entity/sign.png'));
    expect(signDraw?.args).toHaveLength(2);
    const sign = atlas.tile(SIGN_SHEET_KEY);
    expect(sign).not.toEqual(fallback);
    expect((sign.u1 - sign.u0) * canvas.width).toBe(SIGN_SHEET_WIDTH);
    expect((sign.v1 - sign.v0) * canvas.height).toBe(SIGN_SHEET_HEIGHT);
    expect(sign.v1).toBeLessThan(bed.v0); // Separate, guttered source regions.
    atlas.dispose();
  });
});
