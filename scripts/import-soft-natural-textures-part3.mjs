#!/usr/bin/env node

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part3');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'part3-before');

/** Part six replaces the cobweb. Re-running part three must not restore the old sheet. */
export const PART3_SUPERSEDED = Object.freeze(['block/cobweb']);

export const PART3_TARGETS = Object.freeze([
  'entity/bed/white',
  'entity/chest/normal',
  'block/fire',
  'block/ice',
  'block/water',
  'block/lava',
  'block/glowstone',
  'block/cobweb',
  'block/chain',
  'block/lantern',
]);

export const PART3_SPECIAL_CELLS = Object.freeze([
  'block/ice',
  'block/water',
  'block/lava',
  'block/glowstone',
  null, // The single fire preview is deliberately unused.
  'block/cobweb',
  'block/chain',
  'block/lantern',
]);

export const PART3_ANIMATION_FRAMES = Object.freeze({
  'block/fire': 8,
  'block/water': 32,
  'block/lava': 20,
  'block/lantern': 3,
});

const SOURCES = Object.freeze({
  bed: ['bed-white-uv.png', 128, 128],
  chest: ['chest-normal-uv.png', 128, 128],
  special: ['special-batch-13.png', 1024, 512],
  fireA: ['fire-layer-a.png', 887, 1774],
  fireB: ['fire-layer-b.png', 887, 1774],
});

function pngSize(path) {
  const bytes = readFileSync(path);
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error(`Not a PNG: ${relative(ROOT, path)}`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: options.binary ? null : 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : result.stderr;
    throw new Error(`${command} ${args.join(' ')} failed: ${stderr.trim()}`);
  }
  return result.stdout;
}

function magick(args, options = {}) {
  return run('magick', args, options);
}

function alphaBytes(path) {
  return magick([path, '-alpha', 'extract', '-depth', '8', 'gray:-'], { binary: true });
}

function rgbaBytes(path) {
  return magick([path, '-depth', '8', 'rgba:-'], { binary: true });
}

function cropBounds(index, width, height, cols, rows) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  const x0 = Math.floor((col * width) / cols);
  const x1 = Math.floor(((col + 1) * width) / cols);
  const y0 = Math.floor((row * height) / rows);
  const y1 = Math.floor(((row + 1) * height) / rows);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function normalizePng(input, output, width, height) {
  magick([
    input,
    '-filter', 'point', '-resize', `${width}x${height}!`,
    '+repage', '-depth', '8', '-interlace', 'none',
    '-define', 'png:color-type=6', '-strip', output,
  ]);
}

function appendFrames(frames, output) {
  magick([
    ...frames, '-append', '+repage', '-depth', '8', '-interlace', 'none',
    '-define', 'png:color-type=6', '-strip', output,
  ]);
}

function preserveAlpha(color, baseline, output, temp) {
  const mask = join(temp, 'alpha.png');
  magick([baseline, '-alpha', 'extract', '-depth', '8', mask]);
  magick([
    color, mask, '-alpha', 'off', '-compose', 'CopyOpacity', '-composite',
    '+repage', '-depth', '8', '-interlace', 'none',
    '-define', 'png:color-type=6', '-strip', output,
  ]);
}

function distinctFrameCount(path, frameSize) {
  const pixels = rgbaBytes(path);
  const frameBytes = frameSize * frameSize * 4;
  if (pixels.length % frameBytes !== 0) throw new Error(`${path}: invalid frame strip`);
  const hashes = new Set();
  for (let offset = 0; offset < pixels.length; offset += frameBytes) {
    hashes.add(createHash('sha256').update(pixels.subarray(offset, offset + frameBytes)).digest('hex'));
  }
  return hashes.size;
}

function buildContactSheet(records) {
  const args = ['montage'];
  for (const record of records) {
    args.push(
      '-label', `${record.target}\nBEFORE PART 3`, record.before,
      '-label', `${record.target}\nPART 3`, record.output,
    );
  }
  args.push(
    '-filter', 'point', '-resize', '160x160',
    '-background', '#10151a', '-fill', '#f4f6f7', '-stroke', 'none',
    '-font', 'DejaVu-Sans', '-pointsize', '10',
    '-bordercolor', '#34414b', '-border', '2',
    '-tile', '4x', '-geometry', '+14+18', join(ARTIFACT_ROOT, 'part3-before-after.png'),
  );
  magick(args);
}

export function importSoftNaturalTexturesPart3() {
  if (new Set(PART3_TARGETS).size !== 10) throw new Error('Part-three manifest must contain 10 unique targets');
  for (const [name, [file, width, height]] of Object.entries(SOURCES)) {
    const path = join(SOURCE_ROOT, file);
    if (!existsSync(path)) throw new Error(`Missing ${name} source: ${relative(ROOT, path)}`);
    const actual = pngSize(path);
    if (actual.width !== width || actual.height !== height) {
      throw new Error(`${file}: expected ${width}x${height}, got ${actual.width}x${actual.height}`);
    }
  }

  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const temp = mkdtempSync(join(tmpdir(), 'soft-natural-part3-import-'));
  const generated = new Map();
  const records = [];
  try {
    generated.set('entity/bed/white', join(SOURCE_ROOT, SOURCES.bed[0]));
    generated.set('entity/chest/normal', join(SOURCE_ROOT, SOURCES.chest[0]));

    const special = join(SOURCE_ROOT, SOURCES.special[0]);
    for (let index = 0; index < PART3_SPECIAL_CELLS.length; index += 1) {
      const target = PART3_SPECIAL_CELLS[index];
      if (!target) continue;
      const bounds = cropBounds(index, 1024, 512, 4, 2);
      const targetPath = join(ROOT, 'public/textures', `${target}.png`);
      const { width, height } = pngSize(targetPath);
      const frameSize = width;
      const sourceFrame = join(temp, `${target.replace('/', '-')}-source.png`);
      magick([
        special, '-crop', `${bounds.width}x${bounds.height}+${bounds.x}+${bounds.y}`,
        '+repage', '-filter', 'point', '-resize', `${frameSize}x${frameSize}!`,
        '-depth', '8', '-interlace', 'none', '-define', 'png:color-type=6', '-strip', sourceFrame,
      ]);

      const frameCount = PART3_ANIMATION_FRAMES[target] ?? 1;
      const frames = Array.from({ length: frameCount }, () => sourceFrame);
      const colorStrip = join(temp, `${target.replace('/', '-')}-color.png`);
      if (frameCount === 1) copyFileSync(sourceFrame, colorStrip);
      else appendFrames(frames, colorStrip);
      const output = join(temp, `${target.replace('/', '-')}.png`);
      if (height !== frameSize * frameCount) {
        throw new Error(`${target}: ${width}x${height} does not match ${frameCount} square frames`);
      }
      preserveAlpha(colorStrip, join(BEFORE_ROOT, 'textures', `${target}.png`), output, temp);
      generated.set(target, output);
    }

    const fireFrames = [];
    for (let index = 0; index < PART3_ANIMATION_FRAMES['block/fire']; index += 1) {
      const layers = [];
      for (const sourceKey of ['fireA', 'fireB']) {
        const [file, width, height] = SOURCES[sourceKey];
        const bounds = cropBounds(index, width, height, 2, 4);
        const layer = join(temp, `fire-${sourceKey}-${index}.png`);
        magick([
          join(SOURCE_ROOT, file),
          '-crop', `${bounds.width}x${bounds.height}+${bounds.x}+${bounds.y}`,
          '+repage', '-filter', 'point', '-resize', '16x16!',
          '-depth', '8', '-interlace', 'none', '-define', 'png:color-type=6', '-strip', layer,
        ]);
        layers.push(layer);
      }
      const frame = join(temp, `fire-${index}.png`);
      magick([layers[0], layers[1], '-compose', 'over', '-composite', '+repage', frame]);
      fireFrames.push(frame);
    }
    const fire = join(temp, 'block-fire.png');
    appendFrames(fireFrames, fire);
    generated.set('block/fire', fire);

    for (const target of PART3_TARGETS) {
      const output = join(ROOT, 'public/textures', `${target}.png`);
      const before = join(BEFORE_ROOT, 'textures', `${target}.png`);
      const candidate = generated.get(target);
      if (!candidate || !existsSync(before) || !existsSync(output)) {
        throw new Error(`Incomplete part-three paths for ${target}`);
      }
      const expected = pngSize(before);
      const actual = pngSize(candidate);
      if (actual.width !== expected.width || actual.height !== expected.height) {
        throw new Error(`${target}: expected ${expected.width}x${expected.height}, got ${actual.width}x${actual.height}`);
      }
      if (target !== 'block/fire' && !PART3_SUPERSEDED.includes(target)
        && !alphaBytes(candidate).equals(alphaBytes(before))) {
        throw new Error(`${target}: alpha mask differs from the pre-part-three texture`);
      }
      mkdirSync(dirname(output), { recursive: true });
      if (!PART3_SUPERSEDED.includes(target)) copyFileSync(candidate, output);
      const frameSize = actual.width;
      records.push({
        target,
        output,
        before,
        size: actual,
        frames: actual.height / frameSize,
        distinctFrames: distinctFrameCount(candidate, frameSize),
      });
    }

    buildContactSheet(records);
    const report = {
      integrated: records.length,
      unusedSpecialFireCell: true,
      fireSources: [SOURCES.fireA[0], SOURCES.fireB[0]],
      notes: {
        water: 'The supplied special sheet contains one water frame; it is repeated to preserve the existing 32-frame strip and original alpha bytes.',
        lava: 'The supplied special sheet contains one lava frame; it is repeated to preserve the existing 20-frame strip.',
        lantern: 'The supplied complete lantern cell is repeated across the existing three-section strip.',
      },
      records: records.map((record) => ({
        ...record,
        output: relative(ROOT, record.output),
        before: relative(ROOT, record.before),
      })),
    };
    writeFileSync(join(ARTIFACT_ROOT, 'part3-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
    return report;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart3();
  console.log(`Integrated ${report.integrated}/10 part-three textures.`);
  console.log(`Contact sheet: ${relative(ROOT, join(ARTIFACT_ROOT, 'part3-before-after.png'))}`);
}
