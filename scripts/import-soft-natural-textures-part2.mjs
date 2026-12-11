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
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part2');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const MAIN_BEFORE_ROOT = join(ARTIFACT_ROOT, 'before');
const PART2_BEFORE_ROOT = join(ARTIFACT_ROOT, 'part2-before');
const EXPECTED_STONE_BLOB = '8d5b027579aff350e756964d03ae5c73ed75435d';

const sheet = (file, width, height, cols, rows, targets, options = {}) => ({
  file,
  width,
  height,
  cols,
  rows,
  targets,
  ...options,
});

export const PART2_SPRITE_SHEETS = Object.freeze([
  sheet('ores.png', 96, 64, 3, 2, [
    'block/coal_ore', 'block/iron_ore', 'block/gold_ore',
    'block/diamond_ore', 'block/redstone_ore', 'block/titanium_ore',
  ], { validateStoneBase: true }),
  sheet('vegetation-stems-saplings.png', 1280, 512, 5, 2, [
    'block/melon_stem', 'block/attached_melon_stem', 'block/pumpkin_stem',
    'block/attached_pumpkin_stem', 'block/oak_sapling',
    'block/birch_sapling', 'block/spruce_sapling', 'block/tall_grass',
    'block/fern', 'block/dead_bush',
  ]),
  sheet('vegetation-extra.png', 1024, 512, 4, 2, [
    'block/birch_leaves', 'block/spruce_leaves', 'block/poppy', 'block/dandelion',
    'block/oxeye_daisy', 'block/cactus', 'block/cactus_top', 'block/sugar_cane',
  ]),
  sheet('utility.png', 768, 768, 3, 3, [
    'block/glass', 'block/oak_door', 'block/oak_door_upper',
    'block/ladder', 'block/oak_sign', 'block/stone_button',
    'block/lever', 'item/oak_door', 'item/oak_sign',
  ]),
  sheet('sign-uv.png', 768, 384, 1, 1, ['entity/sign']),
  sheet('rails-redstone-torches.png', 1280, 256, 5, 1, [
    'block/rail', 'block/rail_corner', 'block/redstone_wire',
    'block/redstone_torch', 'block/torch',
  ]),
]);

export const PART2_TARGETS = Object.freeze(PART2_SPRITE_SHEETS.flatMap((entry) => entry.targets));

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
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : result.stderr;
    throw new Error(`${command} ${args.join(' ')} failed: ${stderr.trim()}`);
  }
  return result.stdout;
}

function runMagick(args, options = {}) {
  return run('magick', args, options);
}

function alphaBytes(path) {
  return runMagick([path, '-alpha', 'extract', '-depth', '8', 'gray:-'], { binary: true });
}

function rgbBytes(path) {
  return runMagick([path, '-alpha', 'off', '-depth', '8', 'rgb:-'], { binary: true });
}

function matchingRgbPixels(leftPath, rightPath) {
  const left = rgbBytes(leftPath);
  const right = rgbBytes(rightPath);
  if (left.length !== right.length) throw new Error('RGB buffers use different dimensions');
  let matching = 0;
  for (let offset = 0; offset < left.length; offset += 3) {
    if (left[offset] === right[offset]
      && left[offset + 1] === right[offset + 1]
      && left[offset + 2] === right[offset + 2]) matching += 1;
  }
  return matching;
}

function cropBounds(index, sourceWidth, sourceHeight, cols, rows) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  const x0 = Math.floor((col * sourceWidth) / cols);
  const x1 = Math.floor(((col + 1) * sourceWidth) / cols);
  const y0 = Math.floor((row * sourceHeight) / rows);
  const y1 = Math.floor(((row + 1) * sourceHeight) / rows);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function buildContactSheet(records) {
  const args = ['montage'];
  for (const record of records) {
    args.push(
      '-label', `${record.target}\nBEFORE PART 2`, record.part2Before,
      '-label', `${record.target}\n${record.status.toUpperCase()}`, record.output,
    );
  }
  args.push(
    '-filter', 'point', '-resize', '128x128',
    '-background', '#10151a', '-fill', '#f4f6f7', '-stroke', 'none',
    '-font', 'DejaVu-Sans', '-pointsize', '10',
    '-bordercolor', '#34414b', '-border', '2',
    '-tile', '4x', '-geometry', '+14+18', join(ARTIFACT_ROOT, 'part2-before-after.png'),
  );
  runMagick(args);
}

export function importSoftNaturalTexturesPart2({ captureBaseline = false } = {}) {
  const duplicates = PART2_TARGETS.filter((target, index) => PART2_TARGETS.indexOf(target) !== index);
  const blockCount = PART2_TARGETS.filter((target) => target.startsWith('block/')).length;
  const itemCount = PART2_TARGETS.filter((target) => target.startsWith('item/')).length;
  const entityCount = PART2_TARGETS.filter((target) => target.startsWith('entity/')).length;
  if (PART2_TARGETS.length !== 39 || duplicates.length > 0
    || blockCount !== 36 || itemCount !== 2 || entityCount !== 1) {
    throw new Error(`Part-two manifest must contain 39 unique targets (36 block, 2 item, 1 entity); got ${PART2_TARGETS.length}`);
  }

  const stone = join(ROOT, 'public/textures/block/stone.png');
  const stoneBlob = run('git', ['hash-object', stone]).trim();
  if (stoneBlob !== EXPECTED_STONE_BLOB) {
    throw new Error(`stone.png blob differs: expected ${EXPECTED_STONE_BLOB}, got ${stoneBlob}`);
  }

  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const temp = mkdtempSync(join(tmpdir(), 'soft-natural-part2-import-'));
  const records = [];
  try {
    for (const spriteSheet of PART2_SPRITE_SHEETS) {
      const source = join(SOURCE_ROOT, spriteSheet.file);
      if (!existsSync(source)) throw new Error(`Missing source sheet: ${relative(ROOT, source)}`);
      const actual = pngSize(source);
      if (actual.width !== spriteSheet.width || actual.height !== spriteSheet.height) {
        throw new Error(`${spriteSheet.file}: expected ${spriteSheet.width}x${spriteSheet.height}, got ${actual.width}x${actual.height}`);
      }
      if (spriteSheet.targets.length !== spriteSheet.cols * spriteSheet.rows) {
        throw new Error(`${spriteSheet.file}: grid and target count differ`);
      }

      for (let index = 0; index < spriteSheet.targets.length; index += 1) {
        const target = spriteSheet.targets[index];
        const output = join(ROOT, 'public/textures', `${target}.png`);
        const mainBefore = join(MAIN_BEFORE_ROOT, 'textures', `${target}.png`);
        const part2Before = join(PART2_BEFORE_ROOT, 'textures', `${target}.png`);
        if (!existsSync(output)) throw new Error(`Missing runtime target: ${relative(ROOT, output)}`);
        const targetSize = pngSize(output);
        mkdirSync(dirname(mainBefore), { recursive: true });
        mkdirSync(dirname(part2Before), { recursive: true });
        if (captureBaseline) {
          if (!existsSync(mainBefore)) copyFileSync(output, mainBefore);
          if (!existsSync(part2Before)) copyFileSync(output, part2Before);
        }
        if (!existsSync(mainBefore) || !existsSync(part2Before)) {
          throw new Error(`Missing baseline for ${target}; run once with --capture-baseline`);
        }
        if (pngSize(mainBefore).width !== targetSize.width
          || pngSize(mainBefore).height !== targetSize.height) {
          throw new Error(`${target}: baseline dimensions differ from runtime target`);
        }

        const bounds = cropBounds(index, spriteSheet.width, spriteSheet.height, spriteSheet.cols, spriteSheet.rows);
        const cell = join(temp, `${target.replace('/', '-')}.png`);
        runMagick([
          source,
          '-crop', `${bounds.width}x${bounds.height}+${bounds.x}+${bounds.y}`,
          '+repage', '-filter', 'point', '-resize', `${targetSize.width}x${targetSize.height}!`,
          '-depth', '8', '-interlace', 'none', '-define', 'png:color-type=6', '-strip', cell,
        ]);

        const suppliedAlpha = alphaBytes(cell);
        const originalAlpha = alphaBytes(mainBefore);
        const alphaMatches = suppliedAlpha.equals(originalAlpha);
        let stoneMatchingPixels;
        if (spriteSheet.validateStoneBase) {
          stoneMatchingPixels = matchingRgbPixels(cell, stone);
          if (stoneMatchingPixels < 700) {
            throw new Error(`${target}: only ${stoneMatchingPixels}/1024 pixels match the approved stone base`);
          }
        }

        if (alphaMatches) copyFileSync(cell, output);

        records.push({
          target,
          source: spriteSheet.file,
          cell: bounds,
          size: targetSize,
          status: alphaMatches ? 'integrated' : 'skipped',
          reason: alphaMatches ? undefined : 'supplied alpha does not match the original runtime alpha mask',
          alphaDifferentBytes: alphaMatches
            ? 0
            : suppliedAlpha.reduce((count, value, byte) => count + (value !== originalAlpha[byte] ? 1 : 0), 0),
          stoneMatchingPixels,
          mainBefore,
          part2Before,
          output,
        });
      }
    }

    buildContactSheet(records);
    const publicRecords = records.map(({ mainBefore, part2Before, output, ...record }) => ({
      ...record,
      mainBefore: relative(ROOT, mainBefore),
      part2Before: relative(ROOT, part2Before),
      output: relative(ROOT, output),
    }));
    const report = {
      integrated: records.filter((record) => record.status === 'integrated').length,
      skipped: records.filter((record) => record.status === 'skipped').length,
      records: publicRecords,
    };
    writeFileSync(join(ARTIFACT_ROOT, 'part2-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
    return report;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart2({ captureBaseline: process.argv.includes('--capture-baseline') });
  console.log(`Integrated ${report.integrated}/39 part-two textures; skipped ${report.skipped}.`);
  console.log(`Contact sheet: ${relative(ROOT, join(ARTIFACT_ROOT, 'part2-before-after.png'))}`);
}
