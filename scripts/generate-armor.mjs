// Run with node scripts/generate-armor.mjs. The same indexed pixels supply the
// in-game atlas and the icons. Rows run from top to bottom, '.' is transparent.
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeRgbaPng } from './png-rgba.mjs';

const root = new URL('../', import.meta.url);
const panels = JSON.parse(readFileSync(new URL('src/rendering/player/armorPanels.json', root)));
const palettes = {
  iron: '485467 637288 8492a3 9ba8b7 b6c1cc cbd4dd e2eaf1 fcfdff ffffff',
  gold: '5b301f 83451f ae6123 d08423 eba72e ffd14e ffe87c fff4b3 fffff1',
  diamond: '0c4155 116478 128594 18a8ac 26c6bd 4ce4d1 80f4df b2fff3 eaffff',
  ruby: '4a1329 721831 9a203b bb2944 d83c53 f45969 ff8490 ffb6b5 fff1e7',
  titanium: '101822 1a2431 263342 354557 45596d 5b7187 8197aa b9cddd e4f6ff',
  chainmail: '22232b 353843 484e5b 606776 777f8d 909ba6 a6b1bb c4cdd5 e3e9ee',
};

const standard = {
  visor: [
    '6666666665555555', '4777755555554444', '6766665555554444', '4565555555554444',
    '4433334444333344', '44....3333....44', '43............34', '4..............4',
    '3..............3', '................', '................', '................',
  ],
  temple: [
    '5555555555555555', '6666644444443333', '4644444444443333', '4644444444443333',
    '4644444444443333', '4444444444443333', '3333444444443333', '3333333344443333',
    '2222333333333333', '....222233333333', '........22223333', '............2222',
  ],
  chest: [
    '6666........6666', '66661......16443', '667661....164443', '6766561..1644443',
    '6665556116544443', '6655555665544443', '6555555555544443', '3555555555544443',
    '3555555555544443', '3555555555544443', '3555555555544443', '3555555555544443',
    '3444444444444443', '3444444444444443', '3444444444444443', '3444444444444443',
    '3444444444444443', '3334444444444333', '3334444444444333', '3333333333333333',
  ],
  shoulder: [
    '55555555', '66665543', '36555443', '35554443',
    '35544443', '35444443', '34444443', '33333333',
    '22222222',
  ],
  thigh: [
    '22222222', '35555543', '35555543', '35555543',
    '35555543', '35555543', '35555543', '35555543',
    '35555543', '35555543', '35555543', '34444443',
    '34444443', '34444443', '34444443', '34444443',
  ],
  shin: [
    '66666666', '37775543', '35555443', '35554443',
    '35554443', '35544443', '35444443', '34444443',
    '33333333', '11111111',
  ],
};

// Facets use the same cuts and dimensions as the standard set. The visor,
// shoulders and breastplate catch the light along a common diagonal.
const ruby = {
  ...standard,
  visor: [
    '6666666666555555', '4777655544555444', '4666554445555443', '3555444555544433',
    '3433335445333333', '34....3333....43', '43............34', '4..............4',
    '2..............2', '................', '................', '................',
  ],
  temple: [
    '5555555555555444', '6666555444444333', '4655544444443333', '4555444444433333',
    '4554444444333444', '4444444433344443', '3333444333444433', '3333333344443333',
    '2222333333333333', '....222233333333', '........22223333', '............2222',
  ],
  chest: [
    '6666........6666', '67661......16554', '667661....165544', '6766561..1655443',
    '6655556116555443', '5555555665554433', '4555555555544334', '4455555554443344',
    '3444555444334443', '3344444443344453', '4333444333445553', '4433333344555543',
    '3444334455555443', '3444445555544433', '3444555554444333', '3345555444433332',
    '3344444443333332', '2334444333333222', '2223333333322222', '2222222222222222',
  ],
  shoulder: [
    '66666555', '67765554', '46555544', '45555443', '35554433',
    '35444334', '34433444', '33333333', '22222222',
  ],
  thigh: [
    '22222222', '34444443', '35555543', '35555443', '35554443', '35544443',
    '35444433', '34444333', '34443343', '34433443', '34334443', '33444433',
    '34444333', '34443332', '33333332', '22222222',
  ],
  shin: [
    '66666555', '44444443', '35565443', '35655443', '35554433',
    '35444334', '34433444', '33334443', '23333332', '11111111',
  ],
};

const titanium = {
  visor: [
    '5655445665445565', '4565546776455654', '3454457887544543', '3343346776433433',
    '2311115555111132', '33....1111....33', '44............44', '31............13',
    '2..............2', '1..............1', '................', '................',
  ],
  temple: [
    '5555444444444555', '4565544433344554', '3456655433334443', '3345566544333333',
    '2334455544433332', '3233344443332223', '4322233332223334', '3443222223334443',
    '2334443344443332', '1111113333332222', '......1111112222', '............1111',
  ],
  chest: [
    '56521......12565', '556421....124655', '4455421..1245544', '3455542112455543',
    '3344566556654433', '2234567777654322', '2345678888765432', '3455677777765543',
    '3444567777654443', '2233456666543322', '1122345555432211', '4432123333212344',
    '5544332222334455', '4345544554455434', '3233456776543323', '2222345665432222',
    '3443234554323443', '3444422332244443', '2333444224443332', '1222222222222221',
  ],
  shoulder: [
    '65556654', '76555654', '55544554', '44555443',
    '33445554', '23334455', '32223334', '34332222',
    '22222211',
  ],
  badge: [
    '55566555', '45677654', '34566543', '33455433',
    '43344334', '54333345', '34555543', '22333322',
    '11122211',
  ],
  thigh: [
    '11111111', '33344433', '44565543', '34565543',
    '34555543', '34555443', '34444443', '23444432',
    '23333332', '35555543', '34455443', '34444433',
    '23344332', '22344322', '11222211', '11111111',
  ],
  shin: [
    '56677665', '33455433', '22344322', '34566543',
    '45677654', '34566543', '22344322', '34455443',
    '22222222', '11111111',
  ],
};

const image = (width, height) => ({ width, height, data: Buffer.alloc(width * height * 4) });
const save = (path, img) => writeFileSync(new URL(path, root), encodeRgbaPng(img));

function build(material, swatches) {
  const palette = swatches.split(' ').map(rgb => Buffer.from(rgb + 'ff', 'hex'));
  const heavy = material === 'titanium';
  const art = heavy ? titanium : material === 'ruby' ? ruby : standard;
  const atlas = image(128, 64);
  const tiles = {};
  const pixel = (img, x, y, ink) => {
    if (ink >= 0) palette[ink].copy(img.data, (x + img.width * y) * 4);
  };

  function shade(name, x, y, w, h) {
    const row = art[name]?.[y];
    if (row) return row[x] === '.' ? -1 : Number(row[x]);
    const i = Math.min(x, w - 1 - x);
    switch (name) {
      case 'clear': return -1;
      case 'crown': return heavy && i >= 6 ? (i === 7 ? 6 : 3) : y < 2 || y > 13 ? 5 : 4;
      case 'neck':
        if (heavy) {
          const line = y - Math.floor(i / 3);
          if (i === 7 && y < 5) return y < 3 ? 5 : 4;
          if (line >= 4 && line <= 7) return [4, 5, 3, 2][line - 4];
          return y === 11 ? 1 : y > 5 || !i ? 2 : 3;
        }
        return !y || (x === 1 && y < 4) ? 5 : y === 11 ? 2 : y > 7 || !i ? 3 : 4;
      case 'badge': return Number(art.shoulder[y][x]);
      case 'belt':
        if (i >= 6 && y > 0 && y < 5) {
          if (y === 1) return heavy ? 7 : 6;
          if (y === 4) return 3;
          return heavy ? i - 1 : 4;
        }
        if (heavy && i === 2 && y > 0 && y < 5) return 3;
        return y === 0 || y === 5 ? 0 : 1;
      case 'strap': return 0;
      case 'back': {
        const step = y - Math.floor(i / 2);
        if (material === 'ruby' && step >= 4 && step <= 8) return [5, 4, 3, 3, 4][step - 4];
        if (heavy && step >= 1 && step <= 5) return [5, 6, 4, 3, 2][step - 1];
        if (heavy && y > 9 && y < 17 && i > 1) return step % 5 === 0 ? 2 : 3;
        return y === 0 ? 5 : y > 16 || i === 0 ? 3 : 4;
      }
      case 'flank': return y === 19 ? 2 : y > 13 ? 3 : 4;
      case 'guard':
        if (material === 'ruby' && i && x + y >= 9 && x + y < 12) return 3;
        if (heavy) return !i || y === 9 || y > 13 ? 2 : (y < 6 && i > 1) || y === 10 ? 4 : 3;
        return !i || y >= 13 ? 3 : 4;
      case 'boot':
        if (material === 'ruby' && y > 1 && y < 6 && i > 0) return x + y < 6 ? 5 : 4;
        if (!y) return 5;
        if (y > 7) return 1;
        if (!i || (heavy && y === 1)) return 2;
        return i > 1 && y < 5 ? (heavy && y === 3 ? 5 : 4) : 3;
      case 'toe': return y === 0 ? x < 6 ? 4 : 3 : y === 2 ? 2 : x < 3 ? 4 : 3;
      case 'ridge': return 6;
      case 'plate':
      case 'top': return i === 0 || y === 0 ? 5 : 4;
      case 'under': return 1;
      default: throw new Error('Missing armour panel ' + name);
    }
  }

  for (const [name, [u, v, w, h]] of Object.entries(panels)) {
    const rows = tiles[name] = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => {
        const c = shade(name, x, y, w, h);
        if (material === 'chainmail' && c > 2 && c < 6) return [2, 5, 4, 3][(x + (y % 2) * 2) % 4];
        return c;
      }));
    // Duplicate the outermost texels in a one-pixel gutter on all four sides.
    for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
      pixel(atlas, u + x, v + y, rows[Math.max(0, Math.min(h - 1, y))][Math.max(0, Math.min(w - 1, x))]);
    }
  }
  save('assets/megacraft/armor/' + material + '.png', atlas);
  if (material === 'chainmail') return; // Preview only.
  for (const item of ['helmet', 'chestplate', 'leggings', 'boots']) {
    const icon = image(32, 32);
    function stamp(name, x, y, w, h, light = 0, flip = false) {
      const rows = tiles[name];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const row = rows[Math.round(j * (rows.length - 1) / (h - 1))];
        const c = row[Math.round((flip ? w - 1 - i : i) * (row.length - 1) / (w - 1))];
        if (c >= 0) pixel(icon, x + i, y + j, Math.min(8, Math.max(0, c + light)));
      }
    }
    if (item === 'helmet') {
      stamp('neck', 6, 10, 20, 13, -3);
      stamp('crown', 7, 5, 18, 5, 1);
      stamp('visor', 4, 7, 24, 21);
      for (const x of [4, 23]) stamp('temple', x, 12, 5, heavy ? 16 : 14, 0, x === 4);
      if (heavy) stamp('ridge', 14, 3, 4, 5);
    } else if (item === 'chestplate') {
      stamp('chest', 8, 5, 16, 22);
      for (const x of [heavy ? 2 : 3, 22]) stamp('shoulder', x, 6, heavy ? 8 : 7, heavy ? 11 : 9, 0, x === 22);
    } else if (item === 'leggings') {
      stamp('guard', 6, 8, 20, 6);
      for (const x of [6, 18]) {
        stamp('thigh', x, 10, 8, 17, 0, x === 18);
        if (heavy) stamp('guard', x === 6 ? 4 : 25, 10, 3, 8);
      }
      stamp('belt', heavy ? 4 : 5, 5, heavy ? 24 : 22, 6);
    } else {
      for (const x of [5, 18]) {
        const toe = x === 5 ? 3 : 18;
        stamp('shin', x, heavy ? 5 : 7, 9, heavy ? 18 : 16, 0, x === 18);
        stamp('under', toe, 23, 11, 3);
        stamp(heavy ? 'toe' : 'plate', toe, 19, 11, 5, heavy ? 1 : 0);
        if (heavy) stamp('boot', x - 1, 5, 11, 3);
      }
    }
    // A single outline at the native inventory resolution.
    const alpha = icon.data.filter((_, i) => i % 4 === 3);
    for (let i = 0; i < alpha.length; i++) {
      if (!alpha[i] && (alpha[i - 1] || alpha[i + 1] || alpha[i - 32] || alpha[i + 32])) {
        pixel(icon, i % 32, Math.floor(i / 32), 0);
      }
    }
    save('public/textures/item/' + material + '_' + item + '.png', icon);
  }
}
for (const [material, swatches] of Object.entries(palettes)) build(material, swatches);
