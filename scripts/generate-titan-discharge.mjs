// Bake once: red = hot filament, green = corona, blue = travel time weighted
// by the corona so mip filtering preserves the timing of a narrow branch.
import { writeFileSync } from 'node:fs';
import { encodeRgbaPng } from './png-rgba.mjs';

const size = 512;
const data = Buffer.alloc(size * size * 4);
for (let i = 3; i < data.length; i += 4) data[i] = 255;
let seed = 162;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function spark(x, y, power, time) {
  for (let j = Math.floor(y) - 13; j <= y + 13; j++) {
    for (let i = Math.floor(x) - 13; i <= x + 13; i++) {
      const d = (i - x) ** 2 + (j - y) ** 2;
      const at = ((j & (size - 1)) * size + (i & (size - 1))) * 4;
      const glow = Math.round(power * (165 * Math.exp(-d / 6) + 90 * Math.exp(-d / 54)));
      data[at] = Math.max(data[at], Math.round(255 * power * Math.exp(-d / 0.86)));
      if (glow > data[at + 1]) {
        data[at + 1] = glow;
        data[at + 2] = Math.round(glow * Math.min(1, time));
      }
    }
  }
}

// Subdivide each channel at displaced midpoints, forking from actual vertices.
function arc(x, y, angle, length, power, start, depth) {
  const points = [[x, y], [x + length * Math.cos(angle), y + length * Math.sin(angle)]];
  for (let spacing = length; spacing > 2; spacing /= 2) {
    for (let i = points.length - 1; i > 0; i--) {
      const [a, b] = points[i - 1], [c, d] = points[i];
      const bend = (random() - 0.5) * 0.57;
      points.splice(i, 0, [(a + c) / 2 + (b - d) * bend, (b + d) / 2 + (c - a) * bend]);
    }
  }
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1], [c, d] = points[i];
    const steps = Math.ceil(Math.hypot(c - a, d - b) * 2);
    for (let j = 0; j < steps; j++) {
      const t = j / steps, u = (i - 1 + t) / (points.length - 1);
      spark(a + (c - a) * t, b + (d - b) * t, power * (1 - 0.88 * u ** 4), start + u * length / 420);
    }
  }
  for (let i = 0; i < depth * 2; i++) {
    const k = Math.floor((0.16 + random() * 0.68) * (points.length - 1));
    arc(...points[k], angle + (i % 2 ? 1 : -1) * (0.48 + random() * 0.85),
      length * (0.13 + random() * 0.29), power * 0.67, start + k / (points.length - 1) * length / 420, depth - 1);
  }
}

for (let i = 0; i < 7; i++) {
  arc(256, 256, (i + random() * 0.64) * 2 * Math.PI / 7, 136 + random() * 174, 1, random() * 0.26, 2);
}
writeFileSync(new URL('../public/textures/entity/titan_discharge.png', import.meta.url),
  encodeRgbaPng({ width: size, height: size, data }));
