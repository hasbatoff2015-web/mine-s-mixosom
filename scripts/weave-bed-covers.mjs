// Lay wool and a narrow embroidered stripe over the blanket regions of our bed UV net.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { PNG } from 'pngjs';
const root = 'public/textures/';
for (const file of readdirSync(root + 'block').filter((f) => f.endsWith('_wool.png') && f !== 'white_wool.png')) {
  const sheet = PNG.sync.read(readFileSync(root + 'entity/bed/white.png'));
  const wool = PNG.sync.read(readFileSync(root + 'block/' + file));
  for (let y = 28; y < 88; y++)
    for (let x = 0; x < 76; x++) {
      if (y >= 44 && y < 56 ? x < 44 : x >= 56) continue;
      const at = (y * 128 + x) * 4;
      if (!sheet.data[at + 3] || sheet.data[at] - sheet.data[at + 2] > 29) continue;
      const tex = ((y % wool.height) * wool.width + (x % wool.width)) * 4;
      const trim = y === 30 || y === 31 || y === 82 || y === 85;
      for (let i = 0; i < 3; i++)
        sheet.data[at + i] = Math.min(
          255,
          Math.round(((wool.data[tex + i] * (trim ? 0.45 : 1) + (trim ? 125 : 0)) * sheet.data[at + i]) / 245),
        );
    }
  writeFileSync(root + 'entity/bed/' + file.replace('_wool', ''), PNG.sync.write(sheet));
}
