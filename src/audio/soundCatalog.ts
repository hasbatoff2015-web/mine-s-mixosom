import type { BlockSoundGroup } from '../blocks/types';
import {
  materialSoundEvent,
  type BlockSoundAction,
  type NamedSoundEventId,
  type SoundEventId,
  type SoundEventProfile,
} from './soundEvents';

const MATERIAL_FILES: Readonly<Record<BlockSoundGroup, readonly string[]>> = {
  stone: ['stone_1.mp3', 'stone_2.mp3'],
  wood: ['wood_1.mp3', 'wood_2.mp3'],
  dirt: ['dirt_1.mp3', 'dirt_2.mp3'],
  sand: ['sand_1.mp3', 'sand_2.mp3'],
  wool: ['wool_1.mp3', 'wool_2.mp3'],
  glass: ['stone_1.mp3', 'stone_2.mp3'],
};

const MATERIAL_ACTIONS: Readonly<Record<BlockSoundAction, {
  volume: number;
  pitchMin: number;
  pitchMax: number;
  maxDistance: number;
  bus: SoundEventProfile['bus'];
  maxConcurrent: number;
  priority: number;
}>> = {
  hit: {
    volume: 0.32, pitchMin: 0.92, pitchMax: 1.02,
    maxDistance: 16, bus: 'blockHit', maxConcurrent: 4, priority: 3,
  },
  break: {
    volume: 0.72, pitchMin: 0.96, pitchMax: 1.08,
    maxDistance: 20, bus: 'blockBreak', maxConcurrent: 6, priority: 5,
  },
  place: {
    volume: 0.48, pitchMin: 0.90, pitchMax: 1.04,
    maxDistance: 16, bus: 'blockPlace', maxConcurrent: 4, priority: 4,
  },
  step: {
    volume: 0.16, pitchMin: 0.94, pitchMax: 1.06,
    maxDistance: 12, bus: 'footstep', maxConcurrent: 2, priority: 2,
  },
};

const NAMED: readonly SoundEventProfile[] = [
  named('titan.rage', ['titan_rage.mp3'], {
    volume: 0.71, pitchMin: 0.98, pitchMax: 1.02, positional: true,
    maxDistance: 32, refDistance: 5, bus: 'world', maxConcurrent: 4, priority: 8,
  }),
  named('titan.death', ['titan_death.mp3'], {
    volume: 0.93, pitchMin: 1, pitchMax: 1, positional: true,
    maxDistance: 52, refDistance: 7, bus: 'world', maxConcurrent: 6, priority: 10,
  }),
  named('titan.strike', ['titan_strike.mp3'], {
    volume: 0.48, pitchMin: 0.95, pitchMax: 1.05, positional: true,
    maxDistance: 22, refDistance: 4, bus: 'combat', maxConcurrent: 4, priority: 6,
  }),
  named('titan.arc', ['titan_arc.mp3'], {
    volume: 0.31, pitchMin: 0.92, pitchMax: 1.08, positional: true,
    maxDistance: 17, refDistance: 4, bus: 'world', maxConcurrent: 3, priority: 4,
  }),
  named('explosion', ['explosion.mp3'], {
    volume: 1, pitchMin: 0.94, pitchMax: 1.06, positional: true,
    maxDistance: 48, refDistance: 4, bus: 'explosion', maxConcurrent: 2, priority: 10,
  }),
  named('bow.shoot', ['bow_shoot.mp3'], {
    volume: 0.55, pitchMin: 0.96, pitchMax: 1.06, positional: false,
    maxDistance: 16, bus: 'combat', maxConcurrent: 3, priority: 6,
  }),
  named('arrow.hit', ['arrow_hit.mp3'], {
    volume: 0.55, pitchMin: 0.94, pitchMax: 1.08, positional: true,
    maxDistance: 24, bus: 'combat', maxConcurrent: 4, priority: 6,
  }),
  named('combat.hit', [
    'combat_hit_1.mp3', 'combat_hit_2.mp3', 'combat_hit_3.mp3', 'combat_hit_4.mp3', 'combat_hit_5.mp3',
  ], {
    volume: 0.62, pitchMin: 0.94, pitchMax: 1.08, positional: true,
    maxDistance: 20, bus: 'combat', maxConcurrent: 4, priority: 7,
  }),
  named('player.hurt', ['player_hurt.mp3'], {
    volume: 0.7, pitchMin: 0.94, pitchMax: 1.06, positional: false,
    maxDistance: 16, bus: 'combat', maxConcurrent: 2, priority: 8,
  }),
  named('item.pickup', ['item_pickup.mp3'], {
    volume: 0.4, pitchMin: 0.96, pitchMax: 1.08, positional: false,
    maxDistance: 12, bus: 'ui', maxConcurrent: 3, priority: 5,
  }),
  named('tnt.prime', ['tnt_prime.mp3'], {
    volume: 0.78, pitchMin: 1, pitchMax: 1, positional: true,
    maxDistance: 24, bus: 'world', maxConcurrent: 6, priority: 6,
  }),
  named('player.death', ['death.mp3'], {
    volume: 0.95, pitchMin: 1, pitchMax: 1, positional: false,
    maxDistance: 16, bus: 'combat', maxConcurrent: 3, priority: 11,
  }),
  named('firework.launch', ['firework_launch.mp3'], {
    volume: 0.72, pitchMin: 1, pitchMax: 1, positional: true,
    maxDistance: 40, bus: 'world', maxConcurrent: 6, priority: 5,
  }),
  named('firework.burst', ['firework_burst.mp3'], {
    volume: 0.96, pitchMin: 1, pitchMax: 1, positional: true,
    maxDistance: 48, bus: 'world', maxConcurrent: 8, priority: 7,
  }),
  named('water.loop', ['water_loop.mp3'], {
    volume: 0.22, pitchMin: 1, pitchMax: 1, positional: false,
    maxDistance: 12, bus: 'ambience', maxConcurrent: 1, priority: 1,
  }),
  named('totem.activate', ['totem-sound.mp3'], {
    volume: 0.56, pitchMin: 0.98, pitchMax: 1.02, positional: true,
    maxDistance: 32, refDistance: 4, bus: 'combat', maxConcurrent: 2, priority: 9,
  }),
  named('food.eat', ['food_eat.mp3'], {
    volume: 0.45, pitchMin: 0.94, pitchMax: 1.08, positional: false,
    maxDistance: 12, bus: 'ui', maxConcurrent: 2, priority: 4,
  }),
  named('potion.drink', ['potion_drink.mp3'], {
    volume: 0.5, pitchMin: 0.96, pitchMax: 1.05, positional: false,
    maxDistance: 12, bus: 'ui', maxConcurrent: 2, priority: 4,
  }),
  named('door.open', ['door_open.mp3'], {
    volume: 0.55, pitchMin: 0.96, pitchMax: 1.04, positional: true,
    maxDistance: 18, bus: 'world', maxConcurrent: 3, priority: 5,
  }),
  named('door.close', ['door_close.mp3'], {
    volume: 0.55, pitchMin: 0.96, pitchMax: 1.04, positional: true,
    maxDistance: 18, bus: 'world', maxConcurrent: 3, priority: 5,
  }),
  named('chest.open', ['chest_open.mp3'], {
    volume: 0.55, pitchMin: 0.96, pitchMax: 1.04, positional: true,
    maxDistance: 16, bus: 'world', maxConcurrent: 2, priority: 5,
  }),
  named('chest.close', ['chest_close.mp3'], {
    volume: 0.55, pitchMin: 0.96, pitchMax: 1.04, positional: true,
    maxDistance: 16, bus: 'world', maxConcurrent: 2, priority: 5,
  }),
  named('redstone.click', ['click.mp3'], {
    volume: 0.4, pitchMin: 0.92, pitchMax: 1.08, positional: true,
    maxDistance: 14, bus: 'world', maxConcurrent: 4, priority: 5,
  }),
  named('ui.click', ['ui_click.mp3'], {
    volume: 0.5, pitchMin: 0.98, pitchMax: 1.02, positional: false,
    maxDistance: 8, bus: 'ui', maxConcurrent: 4, priority: 6,
  }),
  named('fire.ignite', ['fire_ignite.mp3'], {
    volume: 0.5, pitchMin: 0.94, pitchMax: 1.08, positional: true,
    maxDistance: 16, bus: 'world', maxConcurrent: 3, priority: 5,
  }),
  named('water.splash', ['water_splash.mp3'], {
    volume: 0.5, pitchMin: 0.94, pitchMax: 1.08, positional: true,
    maxDistance: 16, bus: 'world', maxConcurrent: 3, priority: 5,
  }),
  named('glass.break', ['stone_1.mp3', 'stone_2.mp3'], {
    volume: 0.72, pitchMin: 0.96, pitchMax: 1.08, positional: true,
    maxDistance: 20, bus: 'blockBreak', maxConcurrent: 6, priority: 5,
  }),
];

function named(
  event: NamedSoundEventId,
  files: readonly string[],
  rest: Omit<SoundEventProfile, 'event' | 'files' | 'refDistance'> & { refDistance?: number },
): SoundEventProfile {
  return {
    event,
    files,
    refDistance: rest.refDistance ?? 2,
    volume: rest.volume,
    pitchMin: rest.pitchMin,
    pitchMax: rest.pitchMax,
    positional: rest.positional,
    maxDistance: rest.maxDistance,
    bus: rest.bus,
    maxConcurrent: rest.maxConcurrent,
    priority: rest.priority,
    ...(rest.startOffsetSeconds === undefined ? {} : { startOffsetSeconds: rest.startOffsetSeconds }),
  };
}

/** Sand samples are 20% quieter than the shared material volumes. Other groups stay put. */
export const SAND_SOUND_VOLUME_SCALE = 0.8;

function materialProfile(action: BlockSoundAction, group: BlockSoundGroup): SoundEventProfile {
  const spec = MATERIAL_ACTIONS[action];
  const volume = group === 'sand' ? spec.volume * SAND_SOUND_VOLUME_SCALE : spec.volume;
  return {
    event: materialSoundEvent(action, group),
    files: MATERIAL_FILES[group],
    volume,
    pitchMin: spec.pitchMin,
    pitchMax: spec.pitchMax,
    positional: true,
    maxDistance: spec.maxDistance,
    refDistance: action === 'step' ? 1.5 : 2,
    bus: spec.bus,
    maxConcurrent: spec.maxConcurrent,
    priority: spec.priority,
  };
}

const MATERIAL_GROUPS = Object.keys(MATERIAL_FILES) as BlockSoundGroup[];
const MATERIAL_ACTION_LIST = Object.keys(MATERIAL_ACTIONS) as BlockSoundAction[];

const ALL_PROFILES: readonly SoundEventProfile[] = [
  ...MATERIAL_ACTION_LIST.flatMap((action) => MATERIAL_GROUPS.map((group) => materialProfile(action, group))),
  ...NAMED,
];

export const SOUND_CATALOG: ReadonlyMap<SoundEventId, SoundEventProfile> = new Map(
  ALL_PROFILES.map((profile) => [profile.event, profile]),
);

export const SFX_BASE_PATH = 'audio/sfx/';

/** Resolve public samples under the same Vite deployment base as textures. */
export function sfxAssetBaseUrl(viteBaseUrl: string): string {
  return `${viteBaseUrl.endsWith('/') ? viteBaseUrl : `${viteBaseUrl}/`}${SFX_BASE_PATH}`;
}

export function getSoundProfile(event: SoundEventId): SoundEventProfile | undefined {
  return SOUND_CATALOG.get(event);
}

export function catalogFiles(): readonly string[] {
  const unique = new Set<string>();
  for (const profile of SOUND_CATALOG.values()) {
    for (const file of profile.files) unique.add(file);
  }
  return [...unique].sort();
}

export function resolveCatalogEvent(event: SoundEventId): SoundEventProfile | undefined {
  if (event === 'glass.break') return SOUND_CATALOG.get('block.break.stone') ?? SOUND_CATALOG.get(event);
  return SOUND_CATALOG.get(event);
}

/** Production source-file budget: material variants, five combat hits, the menu click, and named one-shots. */
export const PRODUCTION_SFX_FILE_BUDGET = 40;
