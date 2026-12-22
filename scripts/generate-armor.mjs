// Run with node scripts/generate-armor.mjs. The same indexed pixels supply the
// in-game atlas and the icons. Rows run from top to bottom, '.' is transparent.
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeRgbaPng } from './png-rgba.mjs';

const root = new URL('../', import.meta.url);
const panels = JSON.parse(readFileSync(new URL('src/rendering/player/armorPanels.json', root)));
const palettes = {
  iron: '343544 515262 696d7e 878b9c a7aab6 c7cad1 e1e4eb f3f6ff ffffff',
  gold: '522414 713215 9e5018 c07318 e69b21 ffc433 ffe36a fff3af fffff1',
  diamond: '082c3c 0b4656 106170 138593 18b3b3 36dacc 71f2e4 b4fffa f4ffff',
  ruby: '340b15 550e19 710f1d 921522 b72330 d43942 f25d61 ff9b91 ffe3ce',
  titanium: '101822 1a2431 263342 354557 45596d 5b7187 8197aa b9cddd e4f6ff',
  chainmail: '22232b 353843 484e5b 606776 777f8d 909ba6 a6b1bb c4cdd5 e3e9ee',
};

// Dark reflections, narrow bevels and small specular hits, painted at atlas resolution.
const standard = {
  visor: [
    '3444444333333332', '4776665555555443', '3755544444444432', '4544333333333442',
    '3432223333222232', '32....2332....22', '32............32', '3..............2',
    '2..............1', '................', '................', '................',
  ],
  temple: [
    '3444444433333332', '4776665555444443', '4755544444443442', '4655443333333342',
    '3544433333223342', '3544333322233442', '3443332223334452', '3443322333445552',
    '2332333344555442', '....233445544442', '........23344332', '............2221',
  ],
  chest: [
    '3443........3443', '47752......25463', '475552....255552', '4655452..2544552',
    '3544445225444442', '3544444554444442', '3544444444444442', '3444455555544442',
    '3445555555555442', '3445555555555442', '2444555555554442', '2344444444444432',
    '2343334444333342', '2344443333444442', '2344444444444432', '2334444444444332',
    '2333334444333332', '2244433333344432', '2333444444443332', '1222222222222221',
  ],
  shoulder: [
    '34443332', '47765542', '47554432', '35444332', '34443332',
    '34433342', '23334452', '24455442', '12222221',
  ],
  thigh: [
    '12222221', '34455542', '36555442', '36555442', '35554432', '35554432',
    '34554432', '34444332', '34444332', '34443332', '34443342', '23433342',
    '23333442', '23444442', '23344332', '12222221',
  ],
  shin: [
    '34443332', '47766542', '36554432', '35544332', '34433342',
    '23334442', '24455442', '34444332', '23333332', '11111111',
  ],
  top: [
    '34444332', '47765542', '47544332', '35433332',
    '34333442', '24334452', '24455442', '22222221',
  ],
};

// Ruby has a deeper red core and a second, reflected band of light at the rim.
const ruby = {
  ...standard,
  visor: [
    '2333333222222221', '4787665555444552', '3755443333333442', '3543332222223441',
    '2322223333222221', '21....2332....21', '31............21', '2..............2',
    '1..............1', '................', '................', '................',
  ],
  temple: [
    '2333333332222221', '4787666555444442', '3755444433333442', '3644433322222342',
    '3544332222222341', '2443322222233441', '2443222223344551', '2432222334456652',
    '2322233445555442', '....234455544431', '........23344331', '............2211',
  ],
  chest: [
    '2332........2332', '47851......15752', '376551....155651', '3654451..1544551',
    '3544445225444441', '2544444554444441', '2444444444444441', '2444555555554441',
    '2445555555555441', '2344555555554431', '2334444554444331', '2343334444333441',
    '2444433333344441', '2344554444554431', '2334445555444331', '2333334444333331',
    '2234433333344321', '2344554444554431', '2333445555443331', '1222222222222221',
  ],
  shoulder: [
    '23333221', '37865542', '37543331', '35433221', '24332231',
    '24322341', '23223451', '23455441', '12222211',
  ],
  thigh: [
    '12222221', '24455542', '26655542', '26554432', '25544331', '25443321',
    '24433221', '24432231', '24322341', '23323441', '23234451', '22345541',
    '23455441', '24444331', '23333321', '12222211',
  ],
  shin: [
    '23333221', '37766542', '36544331', '25433221', '24322341',
    '23223451', '23445541', '24554431', '23333321', '11111111',
  ],
  top: [
    '23333221', '37655432', '36433331', '25322231',
    '24322241', '23323451', '23455441', '12222211',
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
    const rim = i === 0 || y === 0 || y === h - 1;
    switch (name) {
      case 'clear': return -1;
      case 'crown':
        if (heavy) return i >= 6 ? (i === 7 ? 6 : 3) : y < 2 || y > 13 ? 5 : 4;
        if (rim) return y === 0 || x === 0 ? 3 : 1;
        return Number(art.temple[Math.floor(y / 2)][x]);
      case 'neck': {
        if (!heavy) {
          if (y === h - 1) return 1;
          if (!i) return 2;
          if (y < 7) return Number(art.temple[y][x]);
          return Number(art.temple[h - 1 - y + 3][w - 1 - x]) - 1;
        }
        const line = y - Math.floor(i / 3);
        if (i === 7 && y < 5) return y < 3 ? 5 : 4;
        if (line >= 4 && line <= 7) return [4, 5, 3, 2][line - 4];
        return y === 11 ? 1 : y > 5 || !i ? 2 : 3;
      }
      case 'badge': return Number(art.shoulder[y][x]);
      case 'belt':
        if (i >= 6 && y > 0 && y < 5) {
          if (y === 1) return heavy ? 7 : 6;
          if (y === 4) return 3;
          return heavy ? i - 1 : 4;
        }
        if (heavy && i === 2 && y > 0 && y < 5) return 3;
        return (!heavy && rim) || y === 0 || y === 5 ? 0 : 1;
      case 'strap': return heavy || rim ? 0 : 1;
      case 'back': {
        if (!heavy) {
          if (rim) return y === 0 ? 2 : 1;
          if (y < 5) return i < 3 ? 5 : 4;
          return Number(art.chest[y][x]) - 1;
        }
        const step = y - Math.floor(i / 2);
        if (step >= 1 && step <= 5) return [5, 6, 4, 3, 2][step - 1];
        if (y > 9 && y < 17 && i > 1) return step % 5 === 0 ? 2 : 3;
        return y === 0 ? 5 : y > 16 || i === 0 ? 3 : 4;
      }
      case 'flank':
        if (!heavy) return Number(art.thigh[Math.floor(y * art.thigh.length / h)][x]);
        return y === 19 ? 2 : y > 13 ? 3 : 4;
      case 'guard':
        if (!heavy) return Number(art.thigh[y][x]);
        return !i || y === 9 || y > 13 ? 2 : (y < 6 && i > 1) || y === 10 ? 4 : 3;
      case 'boot':
        if (!heavy) return Number(art.shin[y][x]);
        if (!y) return 5;
        if (y > 7) return 1;
        if (!i || y === 1) return 2;
        return i > 1 && y < 5 ? (y === 3 ? 5 : 4) : 3;
      case 'toe': return y === 0 ? x < 6 ? 4 : 3 : y === 2 ? 2 : x < 3 ? 4 : 3;
      case 'ridge': return 6;
      case 'plate':
      case 'top':
        if (heavy) return i === 0 || y === 0 ? 5 : 4;
        if (rim) return 2;
        return Number(art.temple[y][x]);
      case 'under': return !heavy && rim ? 0 : 1;
      default: throw new Error('Missing armour panel ' + name);
    }
  }

  for (const [name, [u, v, w, h]] of Object.entries(panels)) {
    const rows = tiles[name] = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => {
        const c = shade(name, x, y, w, h);
        // Keep the outside contour clear of chain links.
        if (material !== 'chainmail' || c < 3 || c >= 6) return c;
        if (!x || !y || x === w - 1 || y === h - 1) return 2;
        return [2, 5, 4, 3][(x + (y % 2) * 2) % 4];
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
