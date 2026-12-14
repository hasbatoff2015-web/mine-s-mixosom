#!/usr/bin/env node
/**
 * Build the production SFX pack from the curated replacement sources.
 *
 * Sources are Vorbis (and one stereo MP3). WebKit decodeAudioData, including
 * iOS Safari and the iOS Yandex browser, does not decode Vorbis, so the
 * shipped files are mono MPEG-1 Layer III at 44.1 kHz. Leading and trailing
 * digital silence is cut in the file. That is not a playback delay: the voice
 * starts at the transient and does not keep its bus after the sound ends.
 * Peak level is brought to about -3 dBFS so the existing catalog volumes stay
 * in the same range as the previous pack.
 *
 * `totem-sound.mp3` is not in the source pack and is left in place.
 */
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOUND_PACK_SOURCE_DIR = join(ROOT, 'assets', 'audio', 'selected-pack');
export const SOUND_PACK_OUTPUT_DIR = join(ROOT, 'public', 'audio', 'sfx');

/** Production filename, source relative to the selected-pack directory. */
export const SOUND_PACK_MAP = [
  ['stone_1.mp3', 'dig/stone1.ogg'],
  ['stone_2.mp3', 'dig/stone4.ogg'],
  ['wood_1.mp3', 'dig/wood3.ogg'],
  ['wood_2.mp3', 'dig/wood4.ogg'],
  ['dirt_1.mp3', 'block/rooted_dirt/break1.ogg'],
  ['dirt_2.mp3', 'block/rooted_dirt/break3.ogg'],
  ['sand_1.mp3', 'dig/sand1.ogg'],
  ['sand_2.mp3', 'dig/sand3.ogg'],
  ['wool_1.mp3', 'dig/cloth2.ogg'],
  ['wool_2.mp3', 'dig/cloth4.ogg'],
  ['glass_1.mp3', 'random/glass2.ogg'],
  ['explosion.mp3', 'explosion/freesound-medium-explosion-40472.mp3'],
  ['bow_shoot.mp3', 'random/bow.ogg'],
  ['arrow_hit.mp3', 'combat/bowhit3.ogg'],
  ['combat_hit_1.mp3', 'combat/hit1.ogg'],
  ['combat_hit_2.mp3', 'combat/hit2.ogg'],
  ['combat_hit_3.mp3', 'combat/hit3.ogg'],
  ['combat_hit_4.mp3', 'combat/hit4.ogg'],
  ['combat_hit_5.mp3', 'combat/hit5.ogg'],
  ['player_hurt.mp3', 'damage/hit1.ogg'],
  ['item_pickup.mp3', 'random/pop2.ogg'],
  ['food_eat.mp3', 'random/eat1.ogg'],
  ['potion_drink.mp3', 'random/drink.ogg'],
  ['door_open.mp3', 'block/wooden_door/open4.ogg'],
  ['door_close.mp3', 'block/wooden_door/close2.ogg'],
  ['chest_open.mp3', 'block/chest/open.ogg'],
  ['chest_close.mp3', 'block/chest/close2.ogg'],
  ['click.mp3', 'click/click.ogg'],
  ['ui_click.mp3', 'ui/menu-click.mp3'],
  ['fire_ignite.mp3', 'fire/ignite.ogg'],
  ['water_splash.mp3', 'liquid/splash2.ogg'],
];

/** Already in the production folder and absent from the replacement pack. */
export const PRESERVED_SFX = ['totem-sound.mp3'];

export const SOUND_PACK_OUTPUTS = SOUND_PACK_MAP.map(([file]) => file);

const PEAK_TARGET_DB = -3;
const MAX_OUTPUT_SECONDS = 1.7;
const SAMPLE_RATE = 44100;

export function parseSilenceLog(stderr) {
  const regions = [];
  let open = null;
  for (const line of String(stderr).split('\n')) {
    const start = line.match(/silence_start:\s*([0-9.]+)/);
    const end = line.match(/silence_end:\s*([0-9.]+)/);
    if (start) open = Number(start[1]);
    if (end && open !== null && Number.isFinite(open)) {
      regions.push({ start: open, end: Number(end[1]) });
      open = null;
    }
  }
  return regions;
}

/**
 * Drop digital silence at the ends. Internal gaps stay: a creak or a crumble
 * is part of the sample. A short pre-roll keeps the attack transient.
 */
export function trimWindow(duration, regions) {
  let start = 0;
  let end = duration;
  const first = regions[0];
  if (first && first.start <= 0.02 && first.end - first.start >= 0.02) {
    start = Math.max(0, first.end - 0.012);
  }
  const last = regions[regions.length - 1];
  if (last && duration - last.end <= 0.03 && last.end - last.start >= 0.08) {
    end = Math.min(duration, last.start + 0.05);
  }
  if (!(end > start + 0.04) || !(duration > 0)) return { start: 0, end: duration };
  return { start, end };
}

function run(command, args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(' ')} failed: ${stderr || code}`));
    });
  });
}

function maxVolumeDb(stderr) {
  const match = String(stderr).match(/max_volume:\s*(-?[0-9.]+)\s*dB/);
  if (!match) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

function mp3ChannelCount(bytes) {
  for (let i = 0; i < bytes.length - 4; i += 1) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;
    return ((bytes[i + 3] >> 6) & 0x3) === 3 ? 1 : 2;
  }
  return 0;
}

async function probeDuration(file) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`No duration for ${file}`);
  }
  return duration;
}

async function detectRegions(file) {
  const { stderr } = await run('ffmpeg', [
    '-nostdin', '-hide_banner', '-i', file,
    '-ac', '1',
    '-af', 'silencedetect=noise=-42dB:d=0.02',
    '-f', 'null', '-',
  ]);
  return parseSilenceLog(stderr);
}

export async function importSoundPack({
  sourceDir = SOUND_PACK_SOURCE_DIR,
  outDir = SOUND_PACK_OUTPUT_DIR,
  only,
} = {}) {
  if (!existsSync(sourceDir)) throw new Error(`Missing source pack: ${sourceDir}`);
  const selected = only?.length
    ? SOUND_PACK_MAP.filter(([file]) => only.includes(file))
    : SOUND_PACK_MAP;
  if (only?.length && selected.length !== only.length) {
    const known = new Set(SOUND_PACK_MAP.map(([file]) => file));
    const missing = only.filter((file) => !known.has(file));
    throw new Error(`Unknown pack file: ${missing.join(', ')}`);
  }
  await mkdir(outDir, { recursive: true });
  const scratch = join(tmpdir(), `fc-sfx-${process.pid}`);
  await mkdir(scratch, { recursive: true });
  const report = [];
  try {
    for (const [output, relativeSource] of selected) {
      const source = join(sourceDir, relativeSource);
      if (!existsSync(source)) throw new Error(`Missing source ${relativeSource}`);
      const duration = await probeDuration(source);
      const regions = await detectRegions(source);
      const window = trimWindow(duration, regions);
      const analyzed = await run('ffmpeg', [
        '-nostdin', '-y', '-hide_banner', '-loglevel', 'info',
        '-i', source,
        '-af', `atrim=start=${window.start.toFixed(4)}:end=${window.end.toFixed(4)},asetpts=PTS-STARTPTS,volumedetect`,
        '-ac', '1', '-ar', String(SAMPLE_RATE),
        '-f', 'null', '-',
      ]);
      const peak = maxVolumeDb(analyzed.stderr);
      if (peak === undefined) throw new Error(`No peak for ${output}`);
      const gain = PEAK_TARGET_DB - peak;
      if (gain > 18 || gain < -12) throw new Error(`Refusing gain ${gain.toFixed(1)} dB on ${output}`);
      const encoded = join(scratch, output);
      await run('ffmpeg', [
        '-nostdin', '-y', '-hide_banner', '-loglevel', 'error',
        '-i', source,
        '-af', `atrim=start=${window.start.toFixed(4)}:end=${window.end.toFixed(4)},asetpts=PTS-STARTPTS,volume=${gain.toFixed(3)}dB`,
        '-ac', '1', '-ar', String(SAMPLE_RATE),
        '-codec:a', 'libmp3lame', '-b:a', '96k',
        encoded,
      ]);
      const encodedDuration = await probeDuration(encoded);
      if (encodedDuration < 0.04 || encodedDuration > MAX_OUTPUT_SECONDS) {
        throw new Error(`${output} duration ${encodedDuration.toFixed(3)}s is outside 0.04..${MAX_OUTPUT_SECONDS}`);
      }
      const bytes = await readFile(encoded);
      if (mp3ChannelCount(bytes) !== 1) throw new Error(`${output} is not mono`);
      report.push({
        output,
        source: relativeSource,
        trimStart: Number(window.start.toFixed(4)),
        trimEnd: Number(window.end.toFixed(4)),
        gainDb: Number(gain.toFixed(2)),
        duration: Number(encodedDuration.toFixed(3)),
        bytes: bytes.length,
      });
    }
    for (const row of report) {
      await copyFile(join(scratch, row.output), join(outDir, row.output));
    }
    if (!only?.length) {
      const keep = new Set([...SOUND_PACK_OUTPUTS, ...PRESERVED_SFX]);
      for (const name of await readdir(outDir)) {
        if (keep.has(name)) continue;
        if (!/\.(mp3|ogg|wav|m4a)$/i.test(name)) continue;
        await rm(join(outDir, name));
        report.push({ output: name, removed: true });
      }
    }
    for (const name of PRESERVED_SFX) {
      if (!existsSync(join(outDir, name))) throw new Error(`Preserved file missing: ${name}`);
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  return report;
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const onlyFlag = process.argv.indexOf('--only');
  const only = onlyFlag >= 0 && process.argv[onlyFlag + 1] ? [process.argv[onlyFlag + 1]] : undefined;
  importSoundPack({ only }).then((report) => {
    const lines = report.filter((row) => !row.removed);
    const removed = report.filter((row) => row.removed).map((row) => row.output);
    const bytes = lines.reduce((sum, row) => sum + row.bytes, 0);
    process.stdout.write(`Imported ${lines.length} mono MP3 files (${(bytes / 1024).toFixed(1)} KiB)\n`);
    for (const row of lines) {
      process.stdout.write(
        `${row.output}\t${row.duration.toFixed(3)}s\tgain ${row.gainDb.toFixed(1)} dB\ttrim ${row.trimStart.toFixed(3)}..${row.trimEnd.toFixed(3)}\t${row.source}\n`,
      );
    }
    if (removed.length) process.stdout.write(`Removed replaced files: ${removed.join(', ')}\n`);
  }).catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : error}\n`);
    process.exitCode = 1;
  });
}
