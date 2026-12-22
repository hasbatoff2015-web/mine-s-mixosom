import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const texture = key => new URL('../public/textures/' + key + '.png', import.meta.url);

function tile(sheet, output, paint) {
  const src = PNG.sync.read(readFileSync(texture(sheet)));
  if (src.width !== 128 || src.height !== 128) throw new Error('Unexpected sheet size ' + sheet);
  const dst = new PNG({ width: 32, height: 32 });
  paint((sx, sy, width, height, x, y) => PNG.bitblt(src, dst, sx, sy, width, height, x, y));
  writeFileSync(texture(output), PNG.sync.write(dst));
}

// UV islands in the current 2× model sheets. Only used for flat fallback views.
tile('entity/bed/white', 'block/bed_pillow', copy => copy(12, 12, 32, 32, 0, 0));
tile('entity/chest/normal', 'block/chest_front', copy => {
  copy(28, 28, 28, 10, 2, 1);
  copy(28, 66, 28, 20, 2, 11);
  copy(2, 2, 4, 8, 14, 7);
});
