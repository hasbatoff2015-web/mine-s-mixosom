// Small patches on the finished 32px Soft Natural sprites. Spaces keep the
// original grain, dots cut out a pixel. Every ink is sampled from this tool.
export function shapeTool(image, kind, material) {
  const { width, data: original } = image;
  const heavy = material === 'titanium';
  const data = Buffer.from(original);
  const at = (x, y) => (y * width + x) * 4;
  function patch(x, y, rows, inks, mirror = false) {
    rows.forEach((row, dy) => [...row].forEach((symbol, dx) => {
      if (symbol === ' ') return;
      const dest = mirror ? at(31 - y - dy, 31 - x - dx) : at(x + dx, y + dy);
      if (symbol === '.') {
        data.fill(0, dest, dest + 4);
        return;
      }
      const source = at(...inks[symbol]);
      if (!original[source + 3]) throw new Error(`Missing ${kind} sample for ${symbol}`);
      original.copy(data, dest, source, source + 4);
    }));
  }

  switch (kind) {
    case 'sword': {
      const inks = { '#': [4, 14], m: [5, 15], '+': [6, 15], b: [30, 2], d: [31, 2] };
      // Taper the point and sweep both quillons slightly toward the blade.
      if (!heavy) {
        patch(28, 0, ['.#', '#'], inks);
        patch(30, 3, ['d.'], inks);
      }
      const guard = heavy
        ? [' ###', '#m++#', '#m++m#', '   +m#', '     m#']
        : [' ##', '.#+#', '.#mm#', '.#  #'];
      patch(4, 13, guard, inks);
      patch(4, 13, guard, inks, true);
      patch(0, 27, [' .#+', '.#+#', '   m', '    .', '   .'], inks);
      if (heavy) {
        // A short reinforced heel. Leave both long cutting edges straight.
        for (let y = 14; y <= 21; y++) {
          patch(34 - y, y, ['bd'], inks);
          patch(34 - y, y, ['bd'], inks, true);
        }
      }
      break;
    }
    case 'pickaxe': {
      const inks = { '#': [12, 5], m: [15, 6], '+': [12, 6], d: [14, 7] };
      patch(10, 5, [' .#', '##++', '#++mmm', ' ddddd'], inks);
      patch(25, 18, ['dm', 'dm', 'dm', 'd+', 'd++#', ' ##'], inks);
      if (heavy) {
        patch(13, 4, [' ######', ' #mmmmmm#', '       m'], inks);
        patch(27, 13, [' #', ' m#', ' m#', ' m#', ' m#', ' m#', ' #'], inks);
      }
      break;
    }
    case 'axe': {
      const inks = { '#': [15, 7], '+': [14, 10], m: [16, 11], d: [15, 12] };
      patch(12, 9, [' #', '#+', '#+m', '#+mmdd', '#+md', ' dd'], inks);
      patch(21, 3, ['##', 'm#'], inks);
      if (heavy) {
        for (let i = 0; i < 8; i++) patch(11 + i, 10 - i, ['#+'], inks);
        patch(19, 2, ['###', '+m'], inks);
        patch(11, 11, ['#+'], inks);
        patch(13, 13, [' +mdd', ' d'], inks);
      }
      break;
    }
    case 'shovel': {
      const inks = { '#': [29, 6], m: [28, 6], '+': [28, 7] };
      patch(24, 3, ['#######', '++++++#', '   m++#', '     +#', '     +#', '     +#', '     +#'], inks);
      patch(17, 10, ['.#', ' #'], inks);
      patch(22, 15, [' #', ' .'], inks);
      if (heavy) {
        patch(23, 16, ['#'], inks);
        patch(22, 4, ['#m', 'm'], inks);
        patch(28, 10, ['m#'], inks);
        for (let i = 0; i < 5; i++) {
          patch(17 + i, 9 - i, ['#+'], inks);
          patch(24 + i, 15 - i, ['+#'], inks);
        }
      }
      break;
    }
    case 'hoe': {
      const inks = { '#': [14, 3], '+': [15, 4], m: [16, 5], d: [15, 5] };
      patch(12, 3, ['  .#', ' ##+', '#++mm', '#md', '#'], inks);
      if (heavy) {
        patch(14, 2, [' ####', ' #mm+#', '      #'], inks);
        patch(14, 6, [' mmd', '  d'], inks);
      }
      break;
    }
    default: throw new Error(`Unknown tool ${kind}`);
  }
  return { ...image, data };
}
