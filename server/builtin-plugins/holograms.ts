import type { Plugin } from '../PluginManager';
import { fail, ok } from '../commands';
import { formatPluginHelp, isHelpRequest, usageError } from '../services/pluginHelp';
import {
  createHologramRecord,
  normalizeHologramRecord,
  type HologramRecord,
} from '../services/holograms';
import { isBuyerHologramName } from '../../shared/buyers';
import { dimensionWorldId } from '../../src/world/dimension';
import type { BuiltinPluginContext } from './context';

const HELP = {
  name: 'holograms',
  title: 'Holograms',
  description: 'Named multi-line world text markers. The client renders 3D holograms.',
  commands: [
    { usage: '/holograms help', description: 'Show this help' },
    { usage: '/holograms create <name>', description: 'Create a hologram at your position', permission: 'holograms.create' },
    { usage: '/holograms delete <name>', description: 'Delete a hologram', permission: 'holograms.create' },
    { usage: '/holograms list', description: 'List holograms', permission: 'holograms.create' },
    { usage: '/holograms info <name>', description: 'Show hologram details', permission: 'holograms.create' },
    { usage: '/holograms move <name>', description: 'Move a hologram to your position', permission: 'holograms.create' },
    { usage: '/holograms movehere <name>', description: 'Alias of move', permission: 'holograms.create' },
    { usage: '/holograms line add <name> <text>', description: 'Append a line', permission: 'holograms.create' },
    { usage: '/holograms line set <name> <line> <text>', description: 'Replace a line (1-based)', permission: 'holograms.create' },
    { usage: '/holograms line remove <name> <line>', description: 'Remove a line', permission: 'holograms.create' },
    { usage: '/holograms range <name> <distance>', description: 'Set view distance', permission: 'holograms.create' },
    { usage: '/holograms reset <name>', description: 'Restart a timer hologram for every player', permission: 'holograms.create' },
    { usage: '/holograms automine <hologram> <mine>', description: 'Show that AutoMine reset countdown', permission: 'holograms.create' },
    { usage: '/holograms automine <hologram> clear', description: 'Unlink a hologram from AutoMine', permission: 'holograms.create' },
    { usage: '/hologram reset <name>', description: 'Alias of /holograms reset', permission: 'holograms.create' },
  ],
};

interface HologramStore {
  holograms: HologramRecord[];
}

export function createHologramsPlugin(ctx: BuiltinPluginContext): Plugin {
  return {
    name: 'holograms',
    version: '1.3.0',
    apiVersion: 1,
    onEnable(api) {
      const load = (): HologramStore => {
        const raw = api.loadData<HologramStore>('holograms', { holograms: [] });
        const worldId = api.getWorld().worldId;
        const holograms = (Array.isArray(raw.holograms) ? raw.holograms : [])
          .map((entry) => normalizeHologramRecord(entry, worldId))
          .filter((entry): entry is HologramRecord => entry !== undefined);
        return { holograms };
      };
      const save = (store: HologramStore) => {
        api.saveData('holograms', store);
        ctx.holograms.replace(store.holograms);
      };
      ctx.holograms.replace(load().holograms);
      ctx.holograms.setPersist((holograms) => {
        api.saveData('holograms', { holograms });
      });

      const canEdit = (playerId: string, name: string) => (
        api.hasPermission(playerId, 'holograms.create') || api.isOperator(playerId)
      );

      api.registerCommand({
        name: 'holograms',
        aliases: ['holo', 'hologram'],
        usage: '/holograms help',
        description: 'Manage named holograms',
        permission: 'holograms.create',
        execute: (args, sender) => {
          if (isHelpRequest(args) || args.length === 0) return ok(formatPluginHelp(HELP, sender));
          const sub = args[0]!.toLowerCase();
          const store = load();
          if (sub === 'list') {
            if (!canEdit(sender.playerId, sender.name)) return fail('Недостаточно прав для выполнения этой команды.');
            const names = store.holograms.map((entry) => entry.name);
            return ok(names.length > 0 ? `Holograms: ${names.join(', ')}` : 'No holograms.');
          }
          if (sub === 'info') {
            if (!canEdit(sender.playerId, sender.name)) return fail('Недостаточно прав для выполнения этой команды.');
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/holograms info <name>');
            const hologram = store.holograms.find((entry) => entry.name === name);
            if (!hologram) return fail(`Hologram '${name}' not found.`);
            return ok([
              `Hologram ${hologram.name}`,
              `World: ${hologram.worldId}`,
              `Position: ${hologram.x.toFixed(1)}, ${hologram.y.toFixed(1)}, ${hologram.z.toFixed(1)}`,
              `Range: ${hologram.range}`,
              `Enabled: ${hologram.enabled ? 'yes' : 'no'}`,
              `Kind: ${hologram.kind}`,
              `Font: ${hologram.font}`,
              `Size: ${hologram.size}`,
              `Style: ${hologram.style}`,
              `Background: ${hologram.backgroundEnabled ? 'on' : 'off'} ${hologram.backgroundWidth.toFixed(2)}×${hologram.backgroundHeight.toFixed(2)}`,
              `Orientation: ${hologram.billboard ? 'billboard' : 'fixed'}`,
              ...(hologram.automine
                ? [`AutoMine: ${hologram.automine}`]
                : hologram.kind === 'timer'
                  ? [`Timer: ${hologram.timerDuration}s started ${hologram.timerStartedAt}`]
                  : []),
              `Lines (${hologram.lines.length}):`,
              ...hologram.lines.map((line, index) => `  ${index + 1}. ${line}`),
            ]);
          }
          if (!canEdit(sender.playerId, sender.name)) return fail('Недостаточно прав для выполнения этой команды.');
          const buyerOwned = (name: string | undefined) => name && isBuyerHologramName(name);
          const player = api.getPlayer(sender.playerId);
          if (sub === 'create') {
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/holograms create <name>');
            if (buyerOwned(name)) return fail('Имя зарезервировано системой скупщиков.');
            if (store.holograms.some((entry) => entry.name === name)) return fail(`Hologram '${name}' already exists.`);
            if (!player) return fail('Player not found.');
            const pos = player.position();
            store.holograms.push(createHologramRecord({
              name,
              worldId: dimensionWorldId(api.getWorld().worldId, player.dimension()),
              x: pos.x,
              y: pos.y + 1.8,
              z: pos.z,
              lines: [name],
              range: 48,
            }));
            save(store);
            return ok(`Created hologram '${name}'.`);
          }
          if (sub === 'delete') {
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/holograms delete <name>');
            if (buyerOwned(name)) return fail('Эта голограмма принадлежит скупщику. Используйте /buyer delete.');
            const hologram = store.holograms.find((entry) => entry.name === name);
            if (!hologram) return fail(`Hologram '${name}' not found.`);
            if (player && hologram.worldId !== dimensionWorldId(api.getWorld().worldId, player.dimension())) {
              return fail('Hologram is in another dimension.');
            }
            store.holograms = store.holograms.filter((entry) => entry.name !== name);
            save(store);
            return ok(`Deleted hologram '${name}'.`);
          }
          if (sub === 'move' || sub === 'movehere') {
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/holograms move <name>');
            if (buyerOwned(name)) return fail('Эта голограмма принадлежит скупщику. Используйте /buyer move.');
            const hologram = store.holograms.find((entry) => entry.name === name);
            if (!hologram) return fail(`Hologram '${name}' not found.`);
            if (!player) return fail('Player not found.');
            const here = dimensionWorldId(api.getWorld().worldId, player.dimension());
            if (hologram.worldId !== here) return fail('Hologram is in another dimension.');
            const pos = player.position();
            hologram.x = pos.x;
            hologram.y = pos.y + 1.8;
            hologram.z = pos.z;
            save(store);
            return ok(`Moved hologram '${name}'.`);
          }
          if (sub === 'range') {
            const name = args[1]?.toLowerCase();
            const distance = Number(args[2]);
            if (!name || !Number.isFinite(distance)) {
              return usageError('/holograms range <name> <distance>');
            }
            if (buyerOwned(name)) return fail('Эта голограмма принадлежит скупщику.');
            const hologram = store.holograms.find((entry) => entry.name === name);
            if (!hologram) return fail(`Hologram '${name}' not found.`);
            hologram.range = Math.max(1, Math.min(128, distance));
            save(store);
            return ok(`Set hologram '${name}' range to ${hologram.range}.`);
          }
          if (sub === 'reset') {
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/holograms reset <name>');
            if (buyerOwned(name)) return fail('Эта голограмма принадлежит скупщику.');
            const hologram = store.holograms.find((entry) => entry.name === name);
            if (!hologram) return fail(`Hologram '${name}' not found.`);
            if (hologram.automine) return fail(`Таймер '${name}' идёт по автошахте '${hologram.automine}'.`);
            if (hologram.kind !== 'timer') return fail('Эта голограмма не является таймером.');
            hologram.timerStartedAt = Date.now();
            save(store);
            return ok(`Reset timer '${name}'.`);
          }
          if (sub === 'automine') {
            const name = args[1]?.toLowerCase();
            const mineName = args[2]?.toLowerCase();
            if (!name || !mineName) return usageError('/holograms automine <hologram> <mine>');
            if (buyerOwned(name)) return fail('Эта голограмма принадлежит скупщику.');
            const hologram = store.holograms.find((entry) => entry.name === name);
            if (!hologram) return fail(`Hologram '${name}' not found.`);
            if (mineName === 'clear') {
              hologram.automine = undefined;
              hologram.kind = 'normal';
              save(store);
              return ok(`Голограмма '${name}' больше не привязана к автошахте.`);
            }
            if (!/^[a-z0-9_]{1,24}$/.test(mineName)) return fail(`Авто-шахта '${mineName}' не найдена.`);
            const mine = ctx.autoMine.get(mineName);
            if (!mine) return fail(`Авто-шахта '${mineName}' не найдена.`);
            hologram.automine = mine.name;
            hologram.kind = 'timer';
            if (hologram.lines.length <= 1 && (hologram.lines[0] === hologram.name || hologram.lines.length === 0)) {
              hologram.lines = ['Обновление шахты через:'];
            }
            save(store);
            return ok(mine.nextResetAt === null
              ? `Таймер '${name}' привязан к '${mine.name}'. Расписание ещё не задано.`
              : `Таймер '${name}' показывает обновление '${mine.name}'.`);
          }
          if (sub === 'line') {
            const action = args[1]?.toLowerCase();
            const name = args[2]?.toLowerCase();
            const hologram = name ? store.holograms.find((entry) => entry.name === name) : undefined;
            if (!hologram) return fail(name ? `Hologram '${name}' not found.` : 'Usage: /holograms line add|set|remove ...');
            if (buyerOwned(name)) return fail('Эта голограмма принадлежит скупщику.');
            if (action === 'add') {
              const text = args.slice(3).join(' ').trim();
              if (!text) return usageError('/holograms line add <name> <text>');
              hologram.lines.push(text);
              save(store);
              return ok(`Added line ${hologram.lines.length} to '${name}'.`);
            }
            if (action === 'set') {
              const line = Number(args[3]);
              const text = args.slice(4).join(' ').trim();
              if (!Number.isInteger(line) || line < 1 || !text) return usageError('/holograms line set <name> <line> <text>');
              if (line > hologram.lines.length) return fail(`Hologram '${name}' has no line ${line}.`);
              hologram.lines[line - 1] = text;
              save(store);
              return ok(`Set line ${line} on '${name}'.`);
            }
            if (action === 'remove') {
              const line = Number(args[3]);
              if (!Number.isInteger(line) || line < 1) return usageError('/holograms line remove <name> <line>');
              if (line > hologram.lines.length) return fail(`Hologram '${name}' has no line ${line}.`);
              hologram.lines.splice(line - 1, 1);
              save(store);
              return ok(`Removed line ${line} from '${name}'.`);
            }
            return usageError('/holograms line add|set|remove ...');
          }
          return usageError('/holograms help');
        },
      });
    },
    onDisable() {
      ctx.holograms.replace([]);
    },
  };
}
