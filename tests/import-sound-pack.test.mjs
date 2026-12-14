import { describe, expect, it } from 'vitest';
import { PRODUCTION_SFX_FILE_BUDGET, catalogFiles } from '../src/audio/soundCatalog.ts';
import {
  PRESERVED_SFX,
  SOUND_PACK_MAP,
  SOUND_PACK_OUTPUTS,
  parseSilenceLog,
  trimWindow,
} from '../scripts/import-sound-pack.mjs';

describe('sound pack trim', () => {
  it('cuts the explosion lead-in and the long silent tail', () => {
    const window = trimWindow(2.16, [
      { start: 0, end: 0.109042 },
      { start: 1.49137, end: 2.16 },
    ]);
    expect(window.start).toBeCloseTo(0.097042, 4);
    expect(window.end).toBeCloseTo(1.54137, 4);
  });

  it('cuts the silent tail of a combat hit without moving its attack', () => {
    const window = trimWindow(2.04002, [{ start: 0.2439, end: 2.04002 }]);
    expect(window.start).toBe(0);
    expect(window.end).toBeCloseTo(0.2939, 4);
  });

  it('keeps a short click tail and internal gaps', () => {
    expect(trimWindow(0.25, [{ start: 0.203968, end: 0.25 }])).toEqual({ start: 0, end: 0.25 });
    const dirt = trimWindow(0.56, [
      { start: 0.317, end: 0.347 },
      { start: 0.408, end: 0.56 },
    ]);
    expect(dirt.start).toBe(0);
    expect(dirt.end).toBeCloseTo(0.458, 3);
  });

  it('parses silencedetect lines into closed regions', () => {
    const log = [
      '[silencedetect] silence_start: 0',
      '[silencedetect] silence_end: 0.109042 | silence_duration: 0.109042',
      '[silencedetect] silence_start: 1.49137',
      '[silencedetect] silence_end: 2.16 | silence_duration: 0.66863',
    ].join('\n');
    expect(parseSilenceLog(log)).toEqual([
      { start: 0, end: 0.109042 },
      { start: 1.49137, end: 2.16 },
    ]);
  });

  it('maps thirty outputs and does not replace the preserved Totem file', () => {
    expect(new Set(SOUND_PACK_OUTPUTS).size).toBe(SOUND_PACK_MAP.length);
    expect(SOUND_PACK_OUTPUTS).toHaveLength(31);
    expect(SOUND_PACK_OUTPUTS).not.toContain('totem-sound.mp3');
    expect(SOUND_PACK_OUTPUTS).not.toContain('combat_hit.mp3');
    expect(PRESERVED_SFX).toEqual(['totem-sound.mp3']);
    expect([...SOUND_PACK_OUTPUTS, ...PRESERVED_SFX].sort()).toEqual([...catalogFiles()]);
    expect(catalogFiles().length).toBe(PRODUCTION_SFX_FILE_BUDGET);
  });
});
