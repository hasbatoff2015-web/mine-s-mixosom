import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const image = new PNG({ width: 128, height: 16 });
// The luminous arc grows, then trails off. Keep effective area comparable
// across the lifetime of a sprite, including the low-opacity spawn frames.
const lengths = [6, 10, 16, 29, 34, 39, 36, 25];
for (const [frame, length] of lengths.entries()) {
  const phase = frame * Math.PI / 4;
  const pixels = new Map();
  function point(angle, radius, alpha) {
    const x = Math.round(7.5 + radius * Math.cos(angle));
    const y = Math.round(7.5 + radius * Math.sin(angle));
    const offset = (y * image.width + frame * 16 + x) * 4;
    pixels.set(offset, Math.max(pixels.get(offset) ?? 0, alpha));
  }
  for (let j = 0; j < length; j++) {
    const t = phase + j * 0.145;
    const r = 5.2 - j * 0.077;
    point(t, r, 255 - j * 3);
    if (j < length * 0.65) point(t, r + 1, 228 - j * 3);
  }
  point(phase - 0.83, 6, 250);
  if (frame >= 3) point(phase - 0.62, 6, 190);
  for (const [offset, alpha] of pixels) image.data.set([255, 255, 255, alpha], offset);
}
writeFileSync(new URL('../public/textures/particle/runes.png', import.meta.url), PNG.sync.write(image));
