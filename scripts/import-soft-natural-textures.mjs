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
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'before');

const sheet = (file, width, height, cols, rows, targets, options = {}) => ({
  file,
  width,
  height,
  cols,
  rows,
  targets,
  ...options,
});

export const SPRITE_SHEETS = Object.freeze([
  sheet('natural-blocks.png', 1774, 887, 4, 2, [
    'stone', 'cobblestone', 'dirt', 'sand',
    'gravel', 'sandstone', 'clay', 'bedrock',
  ]),
  sheet('grass-oak-ores.png', 1774, 887, 4, 2, [
    'grass_block_top', 'grass_block_side', 'oak_log', 'oak_log_top',
    'oak_planks', 'oak_leaves', 'coal_ore', 'iron_ore',
  ], { grayscaleTargets: ['grass_block_top', 'oak_leaves'] }),
  sheet('wood-ores-building.png', 1254, 1254, 4, 4, [
    'birch_log', 'birch_log_top', 'birch_planks', 'spruce_log',
    'spruce_log_top', 'spruce_planks', 'gold_ore', 'diamond_ore',
    'redstone_ore', 'obsidian', 'bricks', 'stone_bricks',
    'bookshelf', 'snow_block', 'melon_top', 'pumpkin_top',
  ]),
  sheet('wool.png', 1254, 1254, 4, 4, [
    'white_wool', 'orange_wool', 'magenta_wool', 'light_blue_wool',
    'yellow_wool', 'lime_wool', 'pink_wool', 'gray_wool',
    'light_gray_wool', 'cyan_wool', 'purple_wool', 'blue_wool',
    'brown_wool', 'green_wool', 'red_wool', 'black_wool',
  ]),
  sheet('farmland-gourds.png', 1254, 1254, 2, 2, [
    'farmland', 'farmland_moist', 'melon', 'pumpkin',
  ]),
  sheet('utility-blocks.png', 1774, 887, 4, 2, [
    'crafting_table_top', 'crafting_table_side', 'crafting_table', 'tnt',
    'furnace_top', 'furnace_side', 'furnace_front', 'furnace_front_on',
  ]),
  sheet('wheat.png', 1024, 512, 4, 2, [
    'wheat_stage0', 'wheat_stage1', 'wheat_stage2', 'wheat_stage3',
    'wheat_stage4', 'wheat_stage5', 'wheat_stage6', 'wheat_stage7',
  ], { requireExactSourceAlpha: true }),
  sheet('crops.png', 1024, 512, 4, 2, [
    'carrots_stage0', 'carrots_stage1', 'carrots_stage2', 'carrots_stage3',
    'potatoes_stage0', 'potatoes_stage1', 'potatoes_stage2', 'potatoes_stage3',
  ], { requireExactSourceAlpha: true }),
  sheet('vegetation.png', 1983, 793, 5, 2, [
    'melon_stem', 'attached_melon_stem', 'pumpkin_stem', 'attached_pumpkin_stem', 'oak_sapling',
    'birch_sapling', 'spruce_sapling', 'tall_grass', 'fern', 'dead_bush',
  ], {
    skipReason: 'provided silhouette does not align with the original runtime alpha mask',
    measureSourceAlpha: true,
  }),
]);

export const TARGETS = Object.freeze(SPRITE_SHEETS.flatMap((entry) => entry.targets));

// Part two provides corrected versions for these paths. The first-part importer
// still validates and documents its source cells, but must never overwrite the
// accepted replacements when it is run again.
export const PART2_SUPERSEDED_TARGETS = Object.freeze([
  'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'redstone_ore',
  'melon_stem', 'attached_melon_stem', 'pumpkin_stem', 'attached_pumpkin_stem',
  'oak_sapling', 'birch_sapling', 'spruce_sapling', 'tall_grass', 'fern', 'dead_bush',
]);
const part2SupersededTargets = new Set(PART2_SUPERSEDED_TARGETS);
/** Part six replaces the grass top. Re-running part one must not restore the old tile. */
const part6SupersededTargets = new Set(['grass_block_top']);

function pngSize(path) {
  const bytes = readFileSync(path);
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error(`Not a PNG: ${relative(ROOT, path)}`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function runMagick(args, options = {}) {
  const result = spawnSync('magick', args, {
    cwd: ROOT,
    encoding: options.binary ? null : 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : result.stderr;
    throw new Error(`magick ${args.join(' ')} failed: ${stderr.trim()}`);
  }
  return result.stdout;
}

function alphaBytes(path) {
  return runMagick([path, '-alpha', 'extract', '-depth', '8', 'gray:-'], { binary: true });
}

function alphaComparison(sourcePath, originalPath) {
  const source = alphaBytes(sourcePath);
  const original = alphaBytes(originalPath);
  if (source.length !== original.length) throw new Error('Alpha buffers use different dimensions');
  let different = 0;
  let originalVisible = 0;
  let sourceVisible = 0;
  let intersection = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] !== original[index]) different += 1;
    if (original[index] > 0) originalVisible += 1;
    if (source[index] > 0) sourceVisible += 1;
    if (source[index] > 0 && original[index] > 0) intersection += 1;
  }
  return {
    different,
    originalVisible,
    sourceVisible,
    intersection,
    originalMissingPercent: originalVisible === 0
      ? 0
      : Number((((originalVisible - intersection) / originalVisible) * 100).toFixed(1)),
    sourceExtraPercent: sourceVisible === 0
      ? 0
      : Number((((sourceVisible - intersection) / sourceVisible) * 100).toFixed(1)),
  };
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
      '-label', `${record.target}\nBEFORE`, record.before,
      '-label', `${record.target}\n${record.status.toUpperCase()}`, record.output,
    );
  }
  args.push(
    '-filter', 'point', '-resize', '96x96',
    '-background', '#10151a', '-fill', '#f4f6f7', '-stroke', 'none',
    '-font', 'DejaVu-Sans', '-pointsize', '12',
    '-bordercolor', '#34414b', '-border', '2',
    '-tile', '8x', '-geometry', '+10+18', join(ARTIFACT_ROOT, 'before-after.png'),
  );
  runMagick(args);
}

export function importSoftNaturalTextures({ captureBaseline = false } = {}) {
  const duplicates = TARGETS.filter((target, index) => TARGETS.indexOf(target) !== index);
  if (TARGETS.length !== 86 || duplicates.length > 0) {
    throw new Error(`Manifest must contain 86 unique targets; got ${TARGETS.length}, duplicates: ${duplicates.join(', ')}`);
  }

  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const temp = mkdtempSync(join(tmpdir(), 'soft-natural-import-'));
  const records = [];
  try {
    for (const spriteSheet of SPRITE_SHEETS) {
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
        const output = join(ROOT, 'public/textures/block', `${target}.png`);
        const before = join(BEFORE_ROOT, 'textures/block', `${target}.png`);
        if (!existsSync(output)) throw new Error(`Missing runtime target: ${relative(ROOT, output)}`);
        const targetSize = pngSize(output);
        mkdirSync(dirname(before), { recursive: true });
        if (captureBaseline) {
          if (existsSync(before)) throw new Error(`Baseline already exists: ${relative(ROOT, before)}`);
          copyFileSync(output, before);
        } else if (!existsSync(before)) {
          throw new Error(`Missing baseline; run once with --capture-baseline: ${relative(ROOT, before)}`);
        }

        const bounds = cropBounds(index, spriteSheet.width, spriteSheet.height, spriteSheet.cols, spriteSheet.rows);
        const cell = join(temp, `${target}.png`);
        const grayscale = spriteSheet.grayscaleTargets?.includes(target) ?? false;
        runMagick([
          source,
          '-crop', `${bounds.width}x${bounds.height}+${bounds.x}+${bounds.y}`,
          '+repage', '-filter', 'point', '-resize', `${targetSize.width}x${targetSize.height}!`,
          ...(grayscale ? ['-colorspace', 'Gray', '-colorspace', 'sRGB'] : []),
          '-strip', cell,
        ]);

        const sourceAlpha = (spriteSheet.requireExactSourceAlpha || spriteSheet.measureSourceAlpha)
          ? alphaComparison(cell, output)
          : undefined;
        if (spriteSheet.requireExactSourceAlpha && sourceAlpha?.different !== 0) {
          throw new Error(`${target}: supplied alpha differs in ${sourceAlpha?.different} pixels`);
        }

        const superseded = part2SupersededTargets.has(target) || part6SupersededTargets.has(target);
        if (!spriteSheet.skipReason && !superseded) {
          runMagick([
            cell,
            '(', output, '-alpha', 'extract', ')',
            '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', '-strip', output,
          ]);
          const resultAlpha = alphaBytes(output);
          const originalAlpha = alphaBytes(before);
          if (!resultAlpha.equals(originalAlpha)) throw new Error(`${target}: output alpha changed`);
        }

        records.push({
          target,
          source: spriteSheet.file,
          cell: bounds,
          size: targetSize,
          status: superseded ? 'superseded' : spriteSheet.skipReason ? 'skipped' : 'integrated',
          reason: part6SupersededTargets.has(target)
            ? 'superseded by the Soft Natural part-six grass top'
            : superseded
            ? 'superseded by the prepared Soft Natural part-two replacement'
            : spriteSheet.skipReason,
          grayscaleForBiomeTint: grayscale,
          sourceAlpha,
          before,
          output,
        });
      }
    }

    buildContactSheet(records);
    const publicRecords = records.map(({ before, output, ...record }) => ({
      ...record,
      before: relative(ROOT, before),
      output: relative(ROOT, output),
    }));
    const report = {
      integrated: records.filter((record) => record.status === 'integrated').length,
      skipped: records.filter((record) => record.status === 'skipped').length,
      superseded: records.filter((record) => record.status === 'superseded').length,
      records: publicRecords,
    };
    writeFileSync(join(ARTIFACT_ROOT, 'import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
    return report;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTextures({ captureBaseline: process.argv.includes('--capture-baseline') });
  console.log(`Integrated ${report.integrated}/86 first-part textures; skipped ${report.skipped}; superseded ${report.superseded}.`);
  console.log(`Contact sheet: ${relative(ROOT, join(ARTIFACT_ROOT, 'before-after.png'))}`);
}
