import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const blocked = new Set(readFileSync(new URL('./retired-images.sha256', import.meta.url), 'utf8').trim().split(/\s+/));
const deferredCane = '653a08184be0c0dc6868217dd82db2a6956840d466fe1f13dc2a8f41086fad87';

export function checkPublicAssets(root, { checkAudio = true } = {}) {
  for (const dir of ['minecraft', 'realms', 'forge', 'fml']) {
    if (existsSync(join('assets', dir))) throw new Error('Retired source folder: ' + dir);
  }
  for (const path of readdirSync(root, { recursive: true })) {
    const key = path.replaceAll('\\', '/');
    if (/^(?:assets\/)?(?:minecraft|realms|forge|fml)(?:\/|$)/i.test(key)
      || key === 'textures/particle/particles.png'
      || (key.startsWith('textures/painting/collectibles/') && key !== 'textures/painting/collectibles/painting_18_lynx_rabbit.png')) {
      throw new Error('Unexpected public path: ' + key);
    }
    if (!/\.(png|mp3)$/i.test(key)) continue;
    if (!checkAudio && /\.mp3$/i.test(key)) continue;
    const bytes = readFileSync(join(root, path));
    if (/\.mp3$/i.test(key)) {
      if (bytes.toString('ascii', 0, 3) === 'ID3' || bytes.subarray(-128, -125).toString() === 'TAG') {
        throw new Error('Tagged MP3: ' + key);
      }
      continue;
    }
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (key === 'textures/item/sugar_cane.png' && hash === deferredCane) continue;
    if (blocked.has(hash)) throw new Error('Retired image: ' + key);
  }
}
