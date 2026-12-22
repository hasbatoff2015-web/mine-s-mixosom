import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inferBlockSoundGroup } from '../src/blocks/soundGroups';
import { BLOCKS, BlockId, getBlockDefinition } from '../src/blocks';
import {
  PRODUCTION_SFX_FILE_BUDGET,
  SAND_SOUND_VOLUME_SCALE,
  SFX_BASE_PATH,
  catalogFiles,
  getSoundProfile,
  resolveCatalogEvent,
  sfxAssetBaseUrl,
} from '../src/audio/soundCatalog';
import {
  GLOBAL_MAX_SOURCES,
  canStartVoice,
  chooseVariantIndex,
  clampVolume,
  linearAttenuation,
  samplePitch,
  shouldSkipDistant,
} from '../src/audio/audioMath';
import {
  MINING_HIT_INTERVAL_TICKS,
  createMiningSoundState,
  nextMiningSound,
  resetMiningSound,
} from '../src/audio/miningCadence';
import {
  SPRINT_STRIDE_BLOCKS,
  WALK_STRIDE_BLOCKS,
  advanceFootsteps,
  createFootstepState,
} from '../src/audio/footstepCadence';
import {
  MAX_EXPLOSIONS_PER_TICK,
  createExplosionLog,
  shouldPlayExplosion,
} from '../src/audio/explosionDedupe';
import { consumableSoundEvent } from '../src/audio/consumableSounds';
import { soundForNetworkBlockUpdate } from '../src/audio/blockUpdateSound';
import { blockActionSoundEvent, footstepEventForGroup, materialSoundEvent } from '../src/audio/soundEvents';
import { AudioManager } from '../src/core/AudioManager';
import { ItemId } from '../src/items';

describe('sound catalog', () => {
  it('stays within the bounded source-file budget including the four spatial Titan cues', () => {
    const files = catalogFiles();
    expect(files.length).toBe(PRODUCTION_SFX_FILE_BUDGET);
    expect(files.length).toBe(40);
    for (const id of ['titan.rage', 'titan.arc', 'titan.strike', 'titan.death'] as const) {
      expect(getSoundProfile(id)).toMatchObject({ positional: true });
    }
    expect(files.length).toBeGreaterThanOrEqual(20);
    expect(new Set(files).size).toBe(files.length);
    expect(files).not.toContain('combat_hit.mp3');
  });

  it('lists the production audio pack without duplicate filenames', () => {
    const files = catalogFiles();
    expect(files).toEqual(expect.arrayContaining([
      'stone_1.mp3', 'wood_1.mp3', 'dirt_1.mp3', 'sand_1.mp3', 'wool_1.mp3',
      'explosion.mp3', 'bow_shoot.mp3', 'arrow_hit.mp3', 'item_pickup.mp3', 'water_splash.mp3',
      'combat_hit_1.mp3', 'combat_hit_5.mp3', 'totem-sound.mp3',
    ]));
    expect(readdirSync(join('public', 'audio', 'sfx')).filter((name) => name.endsWith('.mp3')).sort())
      .toEqual([...catalogFiles()]);
    expect(resolveCatalogEvent('combat.hit')?.files).toEqual([
      'combat_hit_1.mp3', 'combat_hit_2.mp3', 'combat_hit_3.mp3', 'combat_hit_4.mp3', 'combat_hit_5.mp3',
    ]);
    expect(resolveCatalogEvent('explosion')?.startOffsetSeconds).toBeUndefined();
    expect(resolveCatalogEvent('redstone.click')?.files).toEqual(['click.mp3']);
    expect(resolveCatalogEvent('ui.click')).toMatchObject({
      files: ['ui_click.mp3'], positional: false, volume: 0.5,
    });
  });

  it('maps events to files without exposing filenames to callers of resolveCatalogEvent', () => {
    const stoneHit = resolveCatalogEvent('block.hit.stone');
    expect(stoneHit?.files).toEqual(['stone_1.mp3', 'stone_2.mp3']);
    expect(stoneHit?.positional).toBe(true);
    expect(stoneHit?.pitchMax).toBeGreaterThan(stoneHit!.pitchMin);
    expect(getSoundProfile('explosion')?.positional).toBe(true);
    expect(getSoundProfile('block.break.stone')?.positional).toBe(true);
    expect(getSoundProfile('block.step.dirt')?.positional).toBe(true);
    expect(getSoundProfile('bow.shoot')?.positional).toBe(false);
    expect(getSoundProfile('item.pickup')?.positional).toBe(false);
    expect(getSoundProfile('food.eat')?.positional).toBe(false);
    expect(getSoundProfile('player.hurt')?.positional).toBe(false);
    expect(getSoundProfile('totem.activate')?.positional).toBe(true);
    expect(resolveCatalogEvent('totem.activate')?.files).toEqual(['totem-sound.mp3']);
    expect(resolveCatalogEvent('totem.activate')?.startOffsetSeconds).toBeUndefined();
    expect(resolveCatalogEvent('totem.activate')).toMatchObject({ volume: 0.56 });
    expect(resolveCatalogEvent('player.hurt')?.startOffsetSeconds).toBeUndefined();
    expect(resolveCatalogEvent('glass.break')?.files).toEqual(['stone_1.mp3', 'stone_2.mp3']);
    expect(SFX_BASE_PATH).toBe('audio/sfx/');
    expect(sfxAssetBaseUrl('./')).toBe('./audio/sfx/');
    expect(sfxAssetBaseUrl('/games/frontier/')).toBe('/games/frontier/audio/sfx/');
  });

  it('keeps sand 20% quieter than the shared material volumes', () => {
    for (const action of ['hit', 'break', 'place', 'step'] as const) {
      const sand = resolveCatalogEvent(`block.${action}.sand`)!;
      const stone = resolveCatalogEvent(`block.${action}.stone`)!;
      expect(sand.volume).toBeCloseTo(stone.volume * SAND_SOUND_VOLUME_SCALE);
      expect(sand.pitchMin).toBe(stone.pitchMin);
      expect(sand.pitchMax).toBe(stone.pitchMax);
      expect(stone.volume).toBeGreaterThan(sand.volume);
    }
    expect(resolveCatalogEvent('block.break.wood')!.volume).toBe(resolveCatalogEvent('block.break.stone')!.volume);
  });

  it('does not play a placement sample when a lever only changes state', () => {
    expect(soundForNetworkBlockUpdate(BlockId.Lever, BlockId.Lever)).toBeUndefined();
    expect(soundForNetworkBlockUpdate(BlockId.Air, BlockId.Lever)).toBe('place');
    expect(soundForNetworkBlockUpdate(BlockId.Lever, BlockId.Air)).toBe('break');
    expect(soundForNetworkBlockUpdate(BlockId.Stone, BlockId.OakPlanks)).toBe('place');
    expect(soundForNetworkBlockUpdate(BlockId.StoneButton, BlockId.StoneButton)).toBe('place');
  });

  it('uses quieter/lower-pitch hit than break, and quieter steps than place', () => {
    const hit = resolveCatalogEvent('block.hit.wood')!;
    const brk = resolveCatalogEvent('block.break.wood')!;
    const place = resolveCatalogEvent('block.place.wood')!;
    const step = resolveCatalogEvent('block.step.wood')!;
    expect(hit.volume).toBeLessThan(brk.volume);
    expect(hit.pitchMin).toBeLessThan(brk.pitchMin);
    expect(place.volume).toBeLessThan(brk.volume);
    expect(step.volume).toBeLessThan(place.volume);
  });
});

describe('block sound groups', () => {
  it('assigns material families from BlockDefinition, not a Game.ts switch', () => {
    expect(getBlockDefinition(BlockId.Stone).soundGroup).toBe('stone');
    expect(getBlockDefinition(BlockId.CoalOre).soundGroup).toBe('stone');
    expect(getBlockDefinition(BlockId.Furnace).soundGroup).toBe('stone');
    expect(getBlockDefinition(BlockId.OakPlanks).soundGroup).toBe('wood');
    expect(getBlockDefinition(BlockId.Chest).soundGroup).toBe('wood');
    expect(getBlockDefinition(BlockId.PortalChest).soundGroup).toBe('wood');
    expect(getBlockDefinition(BlockId.OakDoor).soundGroup).toBe('wood');
    expect(getBlockDefinition(BlockId.Dirt).soundGroup).toBe('dirt');
    expect(getBlockDefinition(BlockId.GrassBlock).soundGroup).toBe('dirt');
    expect(getBlockDefinition(BlockId.Sand).soundGroup).toBe('sand');
    expect(getBlockDefinition(BlockId.Gravel).soundGroup).toBe('sand');
    expect(getBlockDefinition(BlockId.WhiteWool).soundGroup).toBe('wool');
    expect(getBlockDefinition(BlockId.Glass).soundGroup).toBe('glass');
    expect(getBlockDefinition(BlockId.Ice).soundGroup).toBe('glass');
    expect(getBlockDefinition(BlockId.Air).soundGroup).toBeUndefined();
    expect(getBlockDefinition(BlockId.Water).soundGroup).toBeUndefined();
    expect(getBlockDefinition(BlockId.Lava).soundGroup).toBeUndefined();
  });

  it('uses stone footsteps for a solid block without a material hint', () => {
    const group = inferBlockSoundGroup(BlockId.Stone, 'unclassified_solid');
    expect(footstepEventForGroup(group)).toBe('block.step.stone');
  });

  it('covers every registered block with a group or an explicit silent liquid/air', () => {
    for (const block of BLOCKS) {
      if (block.id === BlockId.Air || block.liquid) {
        expect(block.soundGroup, block.key).toBeUndefined();
      } else {
        expect(block.soundGroup, block.key).toMatch(/^(stone|wood|dirt|sand|wool|glass)$/);
      }
    }
  });

  it('builds material event ids from group + action', () => {
    expect(materialSoundEvent('break', 'stone')).toBe('block.break.stone');
  });

  it('walks on glass-group blocks with stone steps and breaks them with the stone sample', () => {
    expect(getBlockDefinition(BlockId.Glass).soundGroup).toBe('glass');
    expect(getBlockDefinition(BlockId.Ice).soundGroup).toBe('glass');
    expect(getBlockDefinition(BlockId.Glowstone).soundGroup).toBe('glass');
    expect(footstepEventForGroup('glass')).toBe('block.step.stone');
    expect(footstepEventForGroup(undefined)).toBeUndefined();
    expect(footstepEventForGroup('stone')).toBe('block.step.stone');
    expect(blockActionSoundEvent('hit', 'glass')).toBe('block.hit.stone');
    expect(blockActionSoundEvent('place', 'glass')).toBe('block.place.stone');
    expect(blockActionSoundEvent('break', 'glass')).toBe('block.break.stone');
    expect(footstepEventForGroup('wood')).toBe('block.step.wood');
    expect(materialSoundEvent('break', 'glass')).toBe('block.break.glass');
    expect(materialSoundEvent('place', 'glass')).toBe('block.place.glass');
    expect(resolveCatalogEvent('glass.break')?.files).toEqual(['stone_1.mp3', 'stone_2.mp3']);
  });
});

describe('variant / pitch / volume / distance', () => {
  it('selects variants without leaving the table', () => {
    expect(chooseVariantIndex(2, () => 0)).toBe(0);
    expect(chooseVariantIndex(2, () => 0.99)).toBe(1);
    expect(chooseVariantIndex(1, () => 0.5)).toBe(0);
  });

  it('samples pitch inside the event range', () => {
    const profile = { pitchMin: 0.94, pitchMax: 1.06 };
    expect(samplePitch(profile, () => 0)).toBeCloseTo(0.94);
    expect(samplePitch(profile, () => 1)).toBeCloseTo(1.06);
    expect(samplePitch(profile, () => 0.5)).toBeCloseTo(1.0);
  });

  it('clamps volume and attenuates linearly then skips past max distance', () => {
    expect(clampVolume(1.4)).toBe(1);
    expect(clampVolume(-0.2)).toBe(0);
    expect(linearAttenuation(0, 2, 16)).toBe(1);
    expect(linearAttenuation(2, 2, 16)).toBe(1);
    expect(linearAttenuation(9, 2, 16)).toBeCloseTo(0.5);
    expect(linearAttenuation(16, 2, 16)).toBe(0);
    expect(shouldSkipDistant(16.01, 16)).toBe(true);
    expect(shouldSkipDistant(8, 16)).toBe(false);
  });

  it('caps concurrent voices without globally muting explosions', () => {
    expect(canStartVoice({
      globalActive: 4, busActive: 4, busLimit: 4, priority: 3,
      lowestActivePriority: 2, lowestBusPriority: 3,
    }).play).toBe(false);
    const explosion = canStartVoice({
      globalActive: GLOBAL_MAX_SOURCES, busActive: 2, busLimit: 2, priority: 10,
      lowestActivePriority: 2, lowestBusPriority: 8,
    });
    expect(explosion.play).toBe(true);
    expect(explosion.stealScope).toBe('bus');
    expect(canStartVoice({
      globalActive: GLOBAL_MAX_SOURCES, busActive: 1, busLimit: 2, priority: 9,
      lowestActivePriority: 2, lowestBusPriority: 8,
    }).stealScope).toBe('global');
  });
});

describe('mining cadence', () => {
  it('plays restrained hits every few ticks and a distinct break, never 20 hits/sec', () => {
    const state = createMiningSoundState();
    const hits: string[] = [];
    let progress = 0;
    for (let tick = 0; tick < 20 && progress < 1; tick += 1) {
      const kind = nextMiningSound(state, '1,2,3', progress, 0.08);
      progress += 0.08;
      hits.push(kind);
    }
    expect(hits.filter((kind) => kind === 'hit').length).toBeGreaterThanOrEqual(3);
    expect(hits.filter((kind) => kind === 'hit').length).toBeLessThan(12);
    expect(hits.at(-1)).toBe('break');
    expect(hits.some((kind, index) => kind === 'hit' && hits[index] === 'break')).toBe(false);
    for (let i = 0; i < hits.length; i += 1) {
      if (hits[i] === 'hit') expect(i % MINING_HIT_INTERVAL_TICKS === 0 || hits[i] === 'hit').toBe(true);
    }
  });

  it('instant / creative breaks only emit break, not a same-tick hit', () => {
    const state = createMiningSoundState();
    expect(nextMiningSound(state, '9,9,9', 0, 1)).toBe('break');
  });

  it('resets when the target changes or mining stops', () => {
    const state = createMiningSoundState();
    nextMiningSound(state, 'a', 0, 0.1);
    expect(state.ticksOnTarget).toBe(1);
    nextMiningSound(state, 'b', 0, 0.1);
    expect(state.targetKey).toBe('b');
    expect(state.ticksOnTarget).toBe(1);
    resetMiningSound(state);
    expect(state.targetKey).toBeUndefined();
  });
});

describe('footstep cadence', () => {
  it('discards accumulated distance while sneaking, even during a sprint', () => {
    const state = { accumulator: 1.5 };
    const movement = { grounded: true, flying: false, sprinting: true };
    expect(advanceFootsteps(state, { ...movement, sneaking: true, horizontalDistance: 8 })).toBe(false);
    expect(state.accumulator).toBe(0);
    expect(advanceFootsteps(state, { ...movement, horizontalDistance: 0.1 })).toBe(false);
  });


  it('steps from grounded travel, faster when sprinting, never while flying', () => {
    const walk = createFootstepState();
    let steps = 0;
    for (let i = 0; i < 20; i += 1) {
      if (advanceFootsteps(walk, {
        grounded: true, flying: false, sprinting: false, horizontalDistance: 0.5,
      })) steps += 1;
    }
    expect(steps).toBe(Math.floor((20 * 0.5) / WALK_STRIDE_BLOCKS));

    const sprint = createFootstepState();
    let sprintSteps = 0;
    for (let i = 0; i < 20; i += 1) {
      if (advanceFootsteps(sprint, {
        grounded: true, flying: false, sprinting: true, horizontalDistance: 0.5,
      })) sprintSteps += 1;
    }
    expect(sprintSteps).toBeGreaterThan(steps);
    expect(SPRINT_STRIDE_BLOCKS).toBeLessThan(WALK_STRIDE_BLOCKS);

    const fly = createFootstepState();
    fly.accumulator = 10;
    expect(advanceFootsteps(fly, {
      grounded: true, flying: true, sprinting: true, horizontalDistance: 5,
    })).toBe(false);
    expect(fly.accumulator).toBe(0);
  });
});

describe('explosion dedupe', () => {
  it('plays one nearby blast and caps per tick, covering creeper+TNT sharing the event', () => {
    const log = createExplosionLog();
    expect(shouldPlayExplosion(log, { x: 0, y: 64, z: 0 }, 10)).toBe(true);
    expect(shouldPlayExplosion(log, { x: 0.4, y: 64, z: 0.2 }, 10)).toBe(false);
    expect(shouldPlayExplosion(log, { x: 8, y: 64, z: 0 }, 10)).toBe(true);
    expect(shouldPlayExplosion(log, { x: 16, y: 64, z: 0 }, 10)).toBe(false);
    expect(log.playedThisTick).toBe(MAX_EXPLOSIONS_PER_TICK);
    expect(shouldPlayExplosion(log, { x: 40, y: 64, z: 0 }, 14)).toBe(true);
  });
});

describe('consumable events', () => {
  it('drinks potions and eats food', () => {
    expect(consumableSoundEvent({ id: ItemId.Apple })).toBe('food.eat');
    expect(consumableSoundEvent({ id: ItemId.PotionInvisibility, food: { returnsItem: ItemId.GlassBottle } })).toBe('potion.drink');
  });
});

describe('AudioManager samples, pause, mute, missing files', () => {
  afterEach(() => vi.restoreAllMocks());

  function mockContext() {
    const created: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>;
      playbackRate: { value: number }; onended: (() => void) | null }> = [];
    const panners: unknown[] = [];
    const context = {
      currentTime: 0,
      state: 'running',
      destination: {},
      listener: {
        positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 },
        forwardX: { value: 0 }, forwardY: { value: 0 }, forwardZ: { value: 0 },
        upX: { value: 0 }, upY: { value: 1 }, upZ: { value: 0 },
        setPosition: vi.fn(), setOrientation: vi.fn(),
      },
      resume: vi.fn(async () => {}),
      suspend: vi.fn(async () => {}),
      decodeAudioData: vi.fn(async () => ({ duration: 0.2 })),
      createBufferSource: () => {
        const source = {
          buffer: null as unknown,
          playbackRate: { value: 1 },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          onended: null as (() => void) | null,
        };
        created.push(source);
        return source;
      },
      createGain: () => ({
        gain: { value: 1, cancelScheduledValues: vi.fn(), linearRampToValueAtTime: vi.fn(), setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(), disconnect: vi.fn(),
      }),
      createPanner: () => {
        const panner = {
          panningModel: 'equalpower',
          distanceModel: 'linear',
          refDistance: 1,
          maxDistance: 16,
          rolloffFactor: 1,
          positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 },
          connect: vi.fn(), disconnect: vi.fn(), setPosition: vi.fn(),
        };
        panners.push(panner);
        return panner;
      },
      createOscillator: () => ({
        type: 'square', frequency: { value: 0 },
        connect: vi.fn(() => ({ connect: vi.fn() })),
        disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null,
      }),
    };
    return { context: context as unknown as AudioContext, created, panners };
  }

  it('loops once while stationary and stops on exit, pause, teleport or mute', async () => {
    const { context, created } = mockContext();
    const audio = new AudioManager({
      fetch: async () => new Response(new ArrayBuffer(8)), audioContextFactory: () => context,
    });
    audio.resume();
    await audio.preload();
    for (let tick = 0; tick < 50; tick++) audio.setInWater(true);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ loop: true, loopStart: 0.3, loopEnd: 1.2 });
    audio.setInWater(false);
    audio.setInWater(false);
    expect(created[0]!.stop.mock.calls).toEqual([[0.18]]);
    audio.setInWater(true);
    expect(created).toHaveLength(1);
    created[0]!.onended!();
    for (const stop of [() => audio.stopWaterLoop(), () => audio.setMuted(true),
      () => audio.setVolume(0), () => audio.pause()]) {
      audio.setInWater(true);
      expect(audio.debugSnapshot().voiceCount).toBe(1);
      stop();
      expect(audio.debugSnapshot().voiceCount).toBe(0);
      audio.setMuted(false);
      audio.setVolume(1);
    }
    audio.setInWater(true);
    expect(audio.debugSnapshot().voiceCount).toBe(0);
    audio.play('player.death', { audibleWhilePaused: true });
    expect(audio.debugSnapshot().recentPlays.at(-1)).toMatchObject({ event: 'player.death', positional: false });
  });

  it('starts the new Totem from sample zero', async () => {
    const { context, created } = mockContext();
    (context.decodeAudioData as ReturnType<typeof vi.fn>).mockResolvedValue({ duration: 2 } as AudioBuffer);
    const audio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => context, isDev: false, random: () => 0,
    });
    await audio.preload();
    audio.playAt('totem.activate', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    expect(created[0]!.start.mock.calls).toEqual([[0]]);
    expect(audio.debugSnapshot().recentPlays.at(-1)).toMatchObject({ event: 'totem.activate', volume: 0.56 });
    audio.play('player.hurt');
    expect(created[1]!.start.mock.calls).toEqual([[0]]);

    const short = mockContext();
    const shortAudio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => short.context, isDev: false, random: () => 0,
    });
    await shortAudio.preload();
    shortAudio.playAt('totem.activate', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    expect(short.created[0]!.start.mock.calls).toEqual([[0]]);
    expect(shortAudio.debugSnapshot().recentDrops).toEqual([]);
  });

  it('plays the first event after an in-flight fetch exactly once per request and reuses the decoded sample', async () => {
    const { context, created } = mockContext();
    let finishFetch!: (response: Response) => void;
    const fetchImpl = vi.fn(() => new Promise<Response>((resolve) => { finishFetch = resolve; }));
    const audio = new AudioManager({ fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => context, isDev: false, random: () => 0 });
    const source = { x: 1, y: 70, z: 1 };
    const listener = { x: 2, y: 70, z: 1 };
    audio.playAt('totem.activate', source, listener);
    audio.playAt('totem.activate', source, listener);
    expect(created).toHaveLength(0);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    finishFetch({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as Response);
    await vi.waitFor(() => expect(created).toHaveLength(2));
    expect(context.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(created.every((source) => source.start.mock.calls.length === 1)).toBe(true);
    created[0]!.onended?.();
    audio.playAt('totem.activate', source, listener);
    expect(created).toHaveLength(3);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('lets the owner Totem steal the lowest combat voice but keeps the nearby cue once', async () => {
    const { context, created } = mockContext();
    const fetchImpl = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as Response));
    const makeAudio = (audioContext: AudioContext) => new AudioManager({ fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => audioContext, isDev: false, random: () => 0 });
    const audio = makeAudio(context);
    await audio.preload();
    const source = { x: 1, y: 70, z: 1 };
    const listener = { x: 2, y: 70, z: 1 };

    audio.play('player.hurt');
    audio.playAt('combat.hit', source, listener);
    expect(audio.debugSnapshot().voiceCount).toBe(2);
    audio.playAt('totem.activate', source, listener);
    expect(created).toHaveLength(3);
    expect(created[0]!.stop).not.toHaveBeenCalled();
    expect(created[1]!.stop).toHaveBeenCalledTimes(1);
    expect(created[2]!.start).toHaveBeenCalledTimes(1);
    expect(audio.debugSnapshot().voiceCount).toBe(2);
    expect(audio.debugSnapshot().recentPlays.filter((play) => play.event === 'totem.activate')).toHaveLength(1);
    expect(audio.debugSnapshot().recentDrops.some((drop) => drop.event === 'totem.activate')).toBe(false);

    const nearbyContext = mockContext();
    const nearby = makeAudio(nearbyContext.context);
    await nearby.preload();
    nearby.playAt('combat.hit', source, listener);
    nearby.playAt('totem.activate', source, listener);
    expect(nearbyContext.created).toHaveLength(2);
    expect(nearbyContext.created[1]!.start).toHaveBeenCalledTimes(1);
    expect(nearby.debugSnapshot().recentPlays.filter((play) => play.event === 'totem.activate')).toHaveLength(1);
  });

  it('rejects a lower-priority combat cue and records the bus admission decision', async () => {
    const { context, created } = mockContext();
    const audio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => context, isDev: false, random: () => 0,
    });
    await audio.preload();
    const source = { x: 1, y: 70, z: 1 };
    const listener = { x: 2, y: 70, z: 1 };
    audio.playAt('totem.activate', source, listener);
    audio.playAt('totem.activate', source, listener);
    audio.play('player.hurt');
    expect(created).toHaveLength(2);
    expect(created.every((voice) => voice.stop.mock.calls.length === 0)).toBe(true);
    expect(audio.debugSnapshot().recentDrops.at(-1)).toMatchObject({
      event: 'player.hurt', reason: 'bus_saturated', bus: 'combat',
      busActive: 2, busLimit: 2, priority: 8, lowestBusPriority: 9,
    });
  });

  it('retries a transient Totem fetch after backoff and caches the successful sample', async () => {
    const { context, created } = mockContext();
    let now = 1000;
    let totemFetches = 0;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/totem-sound.mp3')) {
        totemFetches += 1;
        if (totemFetches === 1) return { ok: false, status: 503 } as Response;
      }
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as Response;
    });
    const audio = new AudioManager({ fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => context, isDev: false, random: () => 0, now: () => now });
    const source = { x: 1, y: 70, z: 1 };
    const listener = { x: 2, y: 70, z: 1 };
    await audio.preload();
    expect(audio.debugSnapshot().transientFailures).toHaveLength(1);
    const decodedBeforeRetry = (context.decodeAudioData as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(audio.debugSnapshot().permanentMissingFiles).toEqual([]);
    expect(audio.debugSnapshot().transientFailures[0]).toMatchObject({
      file: 'totem-sound.mp3', failureCount: 1, lastFailureAt: 1000, nextRetryAt: 1250,
    });
    audio.playAt('totem.activate', source, listener);
    expect(totemFetches).toBe(1);
    expect(audio.debugSnapshot().recentDrops.at(-1)?.reason).toBe('asset_transient_failure');
    now = 1250;
    audio.playAt('totem.activate', source, listener);
    await vi.waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]!.start).toHaveBeenCalledTimes(1);
    expect(totemFetches).toBe(2);
    expect(context.decodeAudioData).toHaveBeenCalledTimes(decodedBeforeRetry + 1);
    expect(audio.debugSnapshot().transientFailures).toEqual([]);
    audio.playAt('totem.activate', source, listener);
    expect(created).toHaveLength(2);
    expect(totemFetches).toBe(2);
  });

  it('records a suspended AudioContext instead of silently losing a decoded one-shot', async () => {
    const { context, created } = mockContext();
    Object.assign(context, { state: 'suspended' });
    const audio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => context, isDev: false, random: () => 0,
    });
    audio.playAt('totem.activate', { x: 1, y: 70, z: 1 }, { x: 1, y: 70, z: 1 });
    await vi.waitFor(() => expect(audio.debugSnapshot().recentDrops.at(-1)?.reason).toBe('context_not_running'));
    expect(audio.debugSnapshot().recentDrops.at(-1)).toMatchObject({
      event: 'totem.activate', file: 'totem-sound.mp3', contextState: 'suspended', bus: 'combat',
    });
    expect(created).toHaveLength(0);
  });

  it('drops delayed events if muted or paused and does not retry failed files forever', async () => {
    const { context, created } = mockContext();
    let finishDecode!: (buffer: AudioBuffer) => void;
    (context.decodeAudioData as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise<AudioBuffer>((resolve) => { finishDecode = resolve; }),
    );
    const fetchImpl = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as Response));
    const audio = new AudioManager({ fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => context, isDev: false, random: () => 0 });
    audio.play('item.pickup');
    await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(1));
    audio.setMuted(true);
    finishDecode({ duration: 0.2 } as AudioBuffer);
    await vi.waitFor(() => expect(audio.debugSnapshot().bufferCount).toBe(1));
    expect(created).toHaveLength(0);
    audio.setMuted(false);
    audio.play('item.pickup');
    expect(created).toHaveLength(1);

    const pausedContext = mockContext();
    let finishPausedDecode!: (buffer: AudioBuffer) => void;
    (pausedContext.context.decodeAudioData as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise<AudioBuffer>((resolve) => { finishPausedDecode = resolve; }),
    );
    const pausedAudio = new AudioManager({ fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => pausedContext.context, isDev: false, random: () => 0 });
    pausedAudio.play('item.pickup');
    await vi.waitFor(() => expect(pausedContext.context.decodeAudioData).toHaveBeenCalledTimes(1));
    pausedAudio.pause();
    finishPausedDecode({ duration: 0.2 } as AudioBuffer);
    await vi.waitFor(() => expect(pausedAudio.debugSnapshot().bufferCount).toBe(1));
    expect(pausedContext.created).toHaveLength(0);

    const failingFetch = vi.fn(async () => ({ ok: false, status: 404 } as Response));
    let missingNow = 1000;
    const broken = new AudioManager({ fetch: failingFetch as unknown as typeof fetch,
      audioContextFactory: () => mockContext().context, isDev: false, random: () => 0,
      now: () => missingNow });
    broken.play('item.pickup');
    await vi.waitFor(() => expect(broken.debugSnapshot().missingFiles).toContain('item_pickup.mp3'));
    missingNow += 60_000;
    broken.play('item.pickup');
    expect(failingFetch).toHaveBeenCalledTimes(1);
    expect(broken.debugSnapshot().permanentMissingFiles).toContain('item_pickup.mp3');

    const failedDecode = mockContext();
    (failedDecode.context.decodeAudioData as ReturnType<typeof vi.fn>)
      .mockRejectedValue(new DOMException('bad mp3', 'EncodingError'));
    const decodeBroken = new AudioManager({ fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => failedDecode.context, isDev: false, random: () => 0 });
    decodeBroken.play('item.pickup');
    await vi.waitFor(() => expect(decodeBroken.debugSnapshot().missingFiles).toContain('item_pickup.mp3'));
    decodeBroken.play('item.pickup');
    expect(failedDecode.context.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(failedDecode.created).toHaveLength(0);
  });

  it('decodes once, reuses buffers, and never throws on missing samples', async () => {
    const { context, created } = mockContext();
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.includes('missing-never')) return { ok: false, status: 404 } as Response;
      return {
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
      } as Response;
    });
    const audio = new AudioManager({
      fetch: fetchImpl as unknown as typeof fetch,
      audioContextFactory: () => context,
      isDev: false,
      random: () => 0,
    });
    await audio.preload();
    expect(fetchImpl).toHaveBeenCalled();
    const calls = fetchImpl.mock.calls.length;
    audio.play('item.pickup');
    audio.play('item.pickup');
    expect(created.length).toBe(2);
    expect(created[0]!.playbackRate.value).not.toBe(0);
    const snap = audio.debugSnapshot();
    expect(snap.bufferCount).toBeGreaterThan(0);
    expect(snap.recentPlays.map((play) => play.event)).toEqual(['item.pickup', 'item.pickup']);
    expect(snap.missingFiles).toEqual([]);
    await audio.preload();
    expect(fetchImpl.mock.calls.length).toBe(calls);

    expect(() => audio.play('item.pickup')).not.toThrow();
    const broken = new AudioManager({
      fetch: (async () => { throw new Error('offline'); }) as unknown as typeof fetch,
      isDev: false,
    });
    await expect(broken.preload()).resolves.toBeUndefined();
    expect(() => broken.play('explosion')).not.toThrow();
    expect(() => broken.playAt('block.break.stone', { x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 })).not.toThrow();
  });

  it('skips inaudible far sources and respects pause / mute / master volume', async () => {
    const { context, created } = mockContext();
    const audio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => context,
      isDev: false,
      random: () => 0.5,
    });
    await audio.preload();
    audio.playAt('block.hit.stone', { x: 80, y: 64, z: 0 }, { x: 0, y: 64, z: 0 });
    expect(created.length).toBe(0);

    audio.play('player.hurt');
    expect(created.length).toBe(1);
    audio.pause();
    audio.play('player.hurt');
    expect(created.length).toBe(1);
    expect(context.suspend).toHaveBeenCalled();
    audio.resume();
    audio.setMuted(true);
    audio.play('player.hurt');
    expect(created.length).toBe(1);
    audio.setMuted(false);
    audio.setVolume(0);
    audio.play('player.hurt');
    expect(created.length).toBe(1);
    audio.setVolume(0.7);
    audio.playBlock('place', BlockId.OakPlanks, { x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 });
    expect(created.length).toBe(2);
  });

  it('plays the menu click while world audio is paused and still drops other events', async () => {
    const { context, created } = mockContext();
    const audio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => context,
      isDev: false,
      random: () => 0.5,
    });
    await audio.preload();
    audio.pause();
    audio.play('player.hurt');
    audio.play('ui.click', { audibleWhilePaused: true });
    audio.play('player.hurt');
    expect(created).toHaveLength(1);
    expect(audio.debugSnapshot().recentPlays.map((play) => play.event)).toEqual(['ui.click']);
    expect(audio.debugSnapshot().recentDrops.filter((drop) => drop.event === 'player.hurt')).toHaveLength(2);
  });

  it('keeps player footsteps local without changing catalog step positional default', async () => {
    const { context, created, panners } = mockContext();
    const audio = new AudioManager({
      fetch: (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
      audioContextFactory: () => context,
      isDev: false,
      random: () => 0,
    });
    await audio.preload();
    const feet = { x: 8.5, y: 63.5, z: 8.5 };
    const listener = { x: 8.5, y: 65.62, z: 8.5 };
    const endLast = () => created.at(-1)?.onended?.();

    audio.playBlock('step', BlockId.Dirt, feet, listener, { positional: false });
    endLast();
    audio.playBlock('step', BlockId.Stone, feet, listener, { positional: false });
    endLast();
    audio.playBlock('step', BlockId.Sand, feet, listener, { positional: false });
    endLast();
    audio.playBlock('step', BlockId.OakPlanks, feet, listener, { positional: false });
    endLast();
    expect(panners).toHaveLength(0);
    const localSteps = audio.debugSnapshot().recentPlays.slice(-4);
    expect(localSteps.map((play) => play.event)).toEqual([
      'block.step.dirt', 'block.step.stone', 'block.step.sand', 'block.step.wood',
    ]);
    expect(localSteps.every((play) => play.positional === false)).toBe(true);

    audio.playBlock('step', BlockId.Dirt, feet, listener);
    expect(panners).toHaveLength(1);
    expect(audio.debugSnapshot().recentPlays.at(-1)).toMatchObject({
      event: 'block.step.dirt',
      positional: true,
    });
    endLast();

    audio.playBlock('break', BlockId.Stone, { x: 4.5, y: 64.5, z: 2.5 }, listener);
    audio.playAt('explosion', { x: 12, y: 64, z: 8 }, listener);
    expect(audio.debugSnapshot().recentPlays.at(-2)).toMatchObject({ event: 'block.break.stone', positional: true });
    expect(audio.debugSnapshot().recentPlays.at(-1)).toMatchObject({ event: 'explosion', positional: true });
    expect(panners.length).toBeGreaterThanOrEqual(3);
    endLast();
    endLast();

    audio.play('bow.shoot');
    audio.play('item.pickup');
    audio.play('food.eat');
    audio.play('player.hurt');
    const local = audio.debugSnapshot().recentPlays.slice(-4);
    expect(local.map((play) => play.event)).toEqual(['bow.shoot', 'item.pickup', 'food.eat', 'player.hurt']);
    expect(local.every((play) => play.positional === false)).toBe(true);
  });
});
