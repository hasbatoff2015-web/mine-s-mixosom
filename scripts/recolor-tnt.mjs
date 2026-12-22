import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { encodeRgbaPng } from './png-rgba.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const tntPath = join(here, '..', 'public', 'textures', 'block', 'tnt.png');

function variant(source, tint) {
  const data = Buffer.from(source.data);
  for (let y = 0; y < source.height; y++) {
    // Preserve the label and inset lettering byte for byte.
    if (y >= 10 && y < 22) continue;
    for (let x = 0; x < source.width; x++) {
      const i = (y * source.width + x) * 4;
      const light = data[i] * 0.46 + data[i + 1] * 0.42 + data[i + 2] * 0.12;
      data.set(tint.map(channel => Math.round(channel * light)), i);
    }
  }
  return encodeRgbaPng({ width: source.width, height: source.height, data });
}

export async function writeTntVariantTextures() {
  const src = PNG.sync.read(await readFile(tntPath));
  if (src.width !== 32 || src.height !== 32) throw new Error('Expected 32px TNT');
  await writeFile(join(dirname(tntPath), 'tnt_powerful.png'), variant(src, [0.44, 0.46, 0.52]));
  await writeFile(join(dirname(tntPath), 'tnt_destructive.png'), variant(src, [0.73, 0.27, 1.07]));
  return { width: src.width, height: src.height };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const result = await writeTntVariantTextures();
  console.log(`Wrote tnt_powerful.png and tnt_destructive.png (${result.width}×${result.height})`);
}
