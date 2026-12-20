import { BlockId } from '../../src/blocks';
import { dimensionWorldId } from '../../src/world/dimension';
import { isUseTargetBlock } from '../../src/world/blockInteraction';
import type { Plugin } from '../PluginManager';
import { fail, isConsoleSender, ok } from '../commands';
import {
  BLOCK_CLAIM_OVERLAP_MESSAGE,
  CLAIM_ANCHOR_RADIUS,
  allocateBlockClaimName,
  claimAnchorKey,
  claimAnchorVolume,
  findClaimByAnchor,
  overlappingAnchorClaims,
  volumesOverlap,
} from '../services/claimAnchors';
import {
  EVENT_CLAIM_ANCHOR_MESSAGE,
  EVENT_CLAIM_CREATE_MESSAGE,
} from '../services/eventProtection';
import {
  CLAIM_FLAGS,
  CLAIM_BREAK_DENIED_MESSAGE,
  CLAIM_INTERACT_DENIED_MESSAGE,
  CLAIM_PLACE_DENIED_MESSAGE,
  CLAIM_PRIORITY_DEFAULT,
  canAccessClaims,
  clampClaimPriority,
  claimsAt,
  effectiveFlag,
  effectiveFlags,
  flagSetter,
  isTrusted,
  interactionProtectionSources,
  migrateClaimMember,
  migrateClaimOwner,
  migrateClaimStore,
  ownFlagLines,
  protectionSources,
  sortClaimsByPriority,
  type Claim,
  type ClaimStore,
} from '../services/claims';
import { canonicalPlayerId } from '../services/permissionSubject';
import { findClaimByName, parseClaimFlagArgs, parseClaimMemberArgs } from '../services/claimCommands';
import { formatPluginHelp, isHelpRequest, usageError } from '../services/pluginHelp';
import type { BuiltinPluginContext } from './context';
import {
  WORLD_BORDER_CLAIM_ERROR,
  isVolumeInsidePlayableWorld,
} from '../../src/world/worldBorder';

const HELP = {
  name: 'claim',
  title: 'Claims',
  description: 'Protect land with overlapping regions, per-flag priority, and members.',
  commands: [
    { usage: '/claim help', description: 'Show this help' },
    { usage: '/claim pos1', description: 'Set first corner', permission: 'claim.create' },
    { usage: '/claim pos2', description: 'Set second corner', permission: 'claim.create' },
    { usage: '/claim create <name>', description: 'Create a claim from the selection', permission: 'claim.create' },
    { usage: '/claim delete <name>', description: 'Delete your claim', permission: 'claim.use' },
    { usage: '/claim rename <name> <new>', description: 'Rename your claim', permission: 'claim.use' },
    { usage: '/claim info [name]', description: 'Show claim info and effective flags', permission: 'claim.use' },
    { usage: '/claim list', description: 'List your claims', permission: 'claim.use' },
    { usage: '/claim addmember [name] <player>', description: 'Add a member (current claim or named)', permission: 'claim.use' },
    { usage: '/claim removemember [name] <player>', description: 'Remove a member (current claim or named)', permission: 'claim.use' },
    { usage: '/claim members [name]', description: 'List members of the current or named claim', permission: 'claim.use' },
    { usage: '/claim flag [name] <flag> <true|false>', description: 'Set an explicit flag on the current or named claim', permission: 'claim.use' },
    { usage: '/claim priority <name> <number>', description: 'Set claim priority', permission: 'claim.use' },
    { usage: '/claim admin delete <name>', description: 'Delete any claim', permission: 'claim.admin' },
  ],
};

export function createClaimsPlugin(ctx: BuiltinPluginContext): Plugin {
  return {
    name: 'claims',
    version: '1.3.0',
    apiVersion: 1,
    onEnable(api) {
      const load = (): ClaimStore => migrateClaimStore(
        api.loadData<unknown>('claims', { claims: [] }),
        api.getWorld().worldId,
      );
      const save = (store: ClaimStore) => api.saveData('claims', store);
      const ownerId = (playerId: string) => canonicalPlayerId(playerId);
      const worldIdFor = (playerId?: string) => dimensionWorldId(
        api.getWorld().worldId,
        playerId ? (api.getPlayer(playerId)?.dimension() ?? 'overworld') : 'overworld',
      );
      const overlapping = (x: number, y: number, z: number, playerId?: string) => (
        claimsAt(load().claims, worldIdFor(playerId), x, y, z)
      );
      const standingAll = (playerId: string) => {
        const player = api.getPlayer(playerId);
        if (!player) return [];
        const pos = player.position();
        return overlapping(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z), playerId);
      };
      const topAt = (playerId: string) => sortClaimsByPriority(standingAll(playerId))[0];
      const bypass = (playerId: string, name: string) => (
        api.hasPermission(playerId, 'claim.admin') || api.isOperator(playerId)
      );
      const canEdit = (claim: Claim, sender: { playerId: string; name: string }) => (
        claim.owner === ownerId(sender.playerId) || bypass(sender.playerId, sender.name)
      );
      const editableAtFeet = (sender: { playerId: string; name: string }) => (
        sortClaimsByPriority(standingAll(sender.playerId)).find((claim) => canEdit(claim, sender))
      );
      const allowFlag = (
        claims: readonly Claim[],
        flag: 'block-break' | 'block-place' | 'item-drop' | 'item-pickup',
        playerId: string,
        playerName: string,
      ): boolean => {
        return canAccessClaims(claims, playerId, {
          bypass: bypass(playerId, playerName),
          flag,
          isClanMember: (clanId, id) => ctx.clan.isClanMember(clanId, id),
        });
      };

      const deniedAttempts = new Map<string, { attemptId?: number; notices: number[] }>();
      const notifyDenied = (
        player: { id: string; sendMessage(text: string, kind?: 'system' | 'command' | 'error'): void },
        action: 'break' | 'place' | 'interact',
        attemptId: number | undefined,
        text: string,
      ): void => {
        const key = `${player.id}:${action}`;
        const now = Date.now();
        const current = deniedAttempts.get(key) ?? { notices: [] };
        if (attemptId !== undefined && current.attemptId === attemptId) return;
        current.attemptId = attemptId;
        current.notices = current.notices.filter((at) => now - at < 1_000);
        // Normal input gets one event per physical attempt. This cap is only a
        // backstop for clients that manufacture fresh action ids in a packet flood.
        if (current.notices.length >= 4) {
          deniedAttempts.set(key, current);
          return;
        }
        current.notices.push(now);
        deniedAttempts.set(key, current);
        player.sendMessage(text, 'error');
      };

      const describeProtection = (
        claims: readonly Claim[],
        flag: 'block-break' | 'block-place',
        playerId: string,
      ) => {
        const setter = flagSetter(claims, flag);
        return {
          overlap: claims.length,
          flag: effectiveFlag(claims, flag),
          trusted: setter ? isTrusted(setter, playerId) : claims.some((claim) => isTrusted(claim, playerId)),
          names: claims.map((claim) => claim.name).join(','),
        };
      };

      const denyBuild = (
        event: { cancel(): void },
        claims: readonly Claim[],
        flag: 'block-break' | 'block-place',
        player: {
          id: string;
          name: string;
          sendMessage(text: string, kind?: 'system' | 'command' | 'error'): void;
        },
        attemptId?: number,
      ): boolean => {
        if (allowFlag(claims, flag, player.id, player.name)) return false;
        event.cancel();
        const info = describeProtection(claims, flag, player.id);
        api.log(`${flag} deny ${player.name} overlap=${info.overlap} [${info.names}] effective=${info.flag} trusted=${info.trusted}`);
        notifyDenied(
          player,
          flag === 'block-break' ? 'break' : 'place',
          attemptId,
          flag === 'block-break' ? CLAIM_BREAK_DENIED_MESSAGE : CLAIM_PLACE_DENIED_MESSAGE,
        );
        ctx.claimBoundaries.showAll(player.id, protectionSources(claims, flag, player.id));
        return true;
      };

      api.registerEvent('blockBreak', (event) => {
        const claims = overlapping(event.x, event.y, event.z, event.playerId);
        if (claims.length === 0) return;
        const player = api.getPlayer(event.playerId);
        if (!player) {
          api.log(`block-break skip-no-player id=${event.playerId} at=${event.x},${event.y},${event.z} overlap=${claims.length}`);
          return;
        }
        denyBuild(event, claims, 'block-break', player, event.attemptId);
      });
      api.registerEvent('blockPlace', (event) => {
        const player = api.getPlayer(event.playerId);
        if (!player) return;
        const claims = overlapping(event.x, event.y, event.z, player.id);
        if (claims.length > 0 && denyBuild(event, claims, 'block-place', player, event.attemptId)) return;
        const key = claimAnchorKey(event.blockId);
        if (!key) return;
        const volume = claimAnchorVolume(event.x, event.y, event.z, key);
        if (!isVolumeInsidePlayableWorld(volume)) {
          event.cancel();
          player.sendMessage(WORLD_BORDER_CLAIM_ERROR);
          return;
        }
        const eventClaim = ctx.worldEvents.systemClaim();
        if (eventClaim && volumesOverlap(volume, eventClaim.volume)) {
          event.cancel();
          player.sendMessage(EVENT_CLAIM_ANCHOR_MESSAGE);
          ctx.claimBoundaries.show(player.id, eventClaim);
          return;
        }
        const overlappingAnchors = overlappingAnchorClaims(load().claims, worldIdFor(player.id), volume);
        if (overlappingAnchors.length === 0) return;
        event.cancel();
        player.sendMessage(BLOCK_CLAIM_OVERLAP_MESSAGE);
        ctx.claimBoundaries.showAll(player.id, overlappingAnchors);
      });
      api.registerEvent('playerInteract', (event) => {
        if (event.cancelled || !isUseTargetBlock(event.blockId as BlockId)) return;
        const player = api.getPlayer(event.playerId);
        if (!player) return;
        const found = new Map<string, Claim>();
        for (const cell of [{ x: event.x, y: event.y, z: event.z }, ...(event.relatedCells ?? [])]) {
          for (const claim of overlapping(cell.x, cell.y, cell.z, player.id)) found.set(claim.id, claim);
        }
        const claims = [...found.values()];
        if (canAccessClaims(claims, player.id, {
          bypass: bypass(player.id, player.name),
          isClanMember: (clanId, id) => ctx.clan.isClanMember(clanId, id),
        })) return;
        event.cancel();
        notifyDenied(player, 'interact', event.attemptId, CLAIM_INTERACT_DENIED_MESSAGE);
        ctx.claimBoundaries.showAll(player.id, interactionProtectionSources(claims, player.id, {
          isClanMember: (clanId, id) => ctx.clan.isClanMember(clanId, id),
        }));
      });
      api.registerEvent('playerQuit', (event) => {
        for (const key of deniedAttempts.keys()) {
          if (key.startsWith(`${event.playerId}:`)) deniedAttempts.delete(key);
        }
      });
      api.registerEvent('blockPlaced', (event) => {
        const key = claimAnchorKey(event.blockId);
        if (!key) return;
        const player = api.getPlayer(event.playerId);
        if (!player) return;
        const volume = claimAnchorVolume(event.x, event.y, event.z, key);
        const rejectAnchor = (message: string) => {
          api.getWorld().setBlock(event.x, event.y, event.z, BlockId.Air, player.dimension());
          if (player.gamemode !== 'creative') player.give(key, 1);
          player.sendMessage(message);
        };
        if (!isVolumeInsidePlayableWorld(volume)) {
          rejectAnchor(WORLD_BORDER_CLAIM_ERROR);
          return;
        }
        const store = load();
        const eventClaim = ctx.worldEvents.systemClaim();
        if (eventClaim && volumesOverlap(volume, eventClaim.volume)) {
          rejectAnchor(EVENT_CLAIM_ANCHOR_MESSAGE);
          ctx.claimBoundaries.show(player.id, eventClaim);
          return;
        }
        const overlappingAnchors = overlappingAnchorClaims(store.claims, worldIdFor(player.id), volume);
        if (overlappingAnchors.length > 0) {
          rejectAnchor(BLOCK_CLAIM_OVERLAP_MESSAGE);
          ctx.claimBoundaries.showAll(player.id, overlappingAnchors);
          return;
        }
        const ownerKey = ownerId(player.id);
        const owned = store.claims.filter((claim) => claim.owner === ownerKey).length;
        const limit = bypass(player.id, player.name) ? Number.POSITIVE_INFINITY : ctx.donation.limit(player.id, 'claims');
        if (owned >= limit) {
          rejectAnchor(`You can only create ${limit} claims.`);
          return;
        }
        const name = allocateBlockClaimName(store, ownerKey);
        const created: Claim = {
          id: `${ownerKey}:${name}:${Date.now()}`,
          name,
          owner: ownerKey,
          worldId: worldIdFor(player.id),
          volume,
          members: [],
          priority: CLAIM_PRIORITY_DEFAULT,
          flags: {},
          anchor: { x: event.x, y: event.y, z: event.z, block: key },
        };
        store.claims.push(created);
        save(store);
        player.sendMessage(`Приват «${name}» создан.`);
        ctx.claimBoundaries.show(player.id, created);
      });
      api.registerEvent('blockBroken', (event) => {
        const store = load();
        const eventWorldId = event.playerId
          ? worldIdFor(event.playerId)
          : dimensionWorldId(api.getWorld().worldId, event.dimension ?? 'overworld');
        const claim = findClaimByAnchor(store.claims, eventWorldId, event.x, event.y, event.z);
        if (!claim) return;
        if (event.playerId) {
          const allowed = isTrusted(claim, event.playerId)
            || (!!claim.clanId && ctx.clan.isClanMember(claim.clanId, event.playerId))
            || api.isOperator(event.playerId)
            || api.hasPermission(event.playerId, 'claim.admin');
          if (!allowed) return;
        }
        store.claims = store.claims.filter((entry) => entry.id !== claim.id);
        save(store);
        if (claim.clanId) ctx.clan.onClanClaimRemoved(claim.id);
      });
      api.registerEvent('playerDamage', (event) => {
        const player = api.getPlayer(event.playerId);
        if (!player) return;
        const pos = player.position();
        const victimClaims = overlapping(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z), player.id);
        if (victimClaims.length > 0 && !effectiveFlag(victimClaims, 'player-damage')) {
          event.cancel();
          return;
        }
        const attacker = event.attackerId ? api.getPlayer(event.attackerId) : undefined;
        if (attacker) {
          if (victimClaims.length > 0 && !effectiveFlag(victimClaims, 'pvp')) {
            event.cancel();
            return;
          }
          const attackerPos = attacker.position();
          const attackerClaims = overlapping(
            Math.floor(attackerPos.x), Math.floor(attackerPos.y), Math.floor(attackerPos.z),
            attacker.id,
          );
          if (attackerClaims.length > 0 && !effectiveFlag(attackerClaims, 'pvp')) event.cancel();
          return;
        }
        const mobCause = event.cause === 'melee' || event.cause === 'arrow' || event.cause === 'projectile';
        if (victimClaims.length > 0 && !effectiveFlag(victimClaims, 'mob-damage') && mobCause) event.cancel();
      });
      const claimsInDimension = (dimension: 'overworld' | 'nether' | undefined, x: number, y: number, z: number) => (
        claimsAt(
          load().claims,
          dimensionWorldId(api.getWorld().worldId, dimension === 'nether' ? 'nether' : 'overworld'),
          x,
          y,
          z,
        )
      );
      api.registerEvent('explosion', (event) => {
        const claims = claimsInDimension(event.dimension, Math.floor(event.x), Math.floor(event.y), Math.floor(event.z));
        if (claims.length > 0 && !effectiveFlag(claims, 'explosions')) event.cancel();
      });
      api.registerEvent('itemDrop', (event) => {
        if (!event.playerId) return;
        const claims = overlapping(Math.floor(event.x), Math.floor(event.y), Math.floor(event.z), event.playerId);
        if (claims.length === 0) return;
        const player = api.getPlayer(event.playerId);
        if (!player) return;
        if (allowFlag(claims, 'item-drop', player.id, player.name)) return;
        event.cancel();
      });
      api.registerEvent('itemPickup', (event) => {
        const player = api.getPlayer(event.playerId);
        if (!player) return;
        const pos = player.position();
        const claims = overlapping(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z), player.id);
        if (claims.length === 0) return;
        if (allowFlag(claims, 'item-pickup', player.id, player.name)) return;
        event.cancel();
      });
      api.registerEvent('mobSpawn', (event) => {
        const claims = claimsInDimension(event.dimension, Math.floor(event.x), Math.floor(event.y), Math.floor(event.z));
        if (claims.length > 0 && !effectiveFlag(claims, 'mob-spawn')) event.cancel();
      });

      api.registerCommand({
        name: 'claim',
        usage: '/claim help',
        description: 'Protect land',
        execute: (args, sender) => {
          if (isHelpRequest(args) || args.length === 0) return ok(formatPluginHelp(HELP, sender));
          const sub = args[0]!.toLowerCase();
          if (sub === 'migrate-owner' || sub === 'migrate-member') {
            if (!isConsoleSender(sender)) return fail('Only the server console can migrate claims.');
            const claimId = args[1];
            if (!claimId) {
              return usageError(sub === 'migrate-owner'
                ? '/claim migrate-owner <claimId> <playerId>'
                : '/claim migrate-member <claimId> <legacyName> <playerId>');
            }
            const playerArg = sub === 'migrate-owner' ? args[2] : args[3];
            if (!playerArg || (sub === 'migrate-member' && !args[2])) {
              return usageError(sub === 'migrate-owner'
                ? '/claim migrate-owner <claimId> <playerId>'
                : '/claim migrate-member <claimId> <legacyName> <playerId>');
            }
            const confirmed = ctx.resolvePermissionSubject(playerArg);
            if (!confirmed.ok || confirmed.playerId !== playerArg.trim().toLowerCase()) {
              return fail('Player id is required.');
            }
            const store = load();
            const result = sub === 'migrate-owner'
              ? migrateClaimOwner(store, claimId, confirmed.playerId)
              : migrateClaimMember(store, claimId, args[2]!, confirmed.playerId);
            if (!result.ok) return fail(result.error);
            save(store);
            return ok(sub === 'migrate-owner'
              ? `Migrated claim ${claimId} to ${confirmed.playerId}.`
              : `Migrated member on claim ${claimId} to ${confirmed.playerId}.`);
          }
          const ownerKey = ownerId(sender.playerId);
          if (sub === 'pos1' || sub === 'pos2') {
            const player = api.getPlayer(sender.playerId);
            if (!player) return fail('Player not found.');
            const pos = player.position();
            ctx.selection.set(sender.playerId, sub === 'pos1' ? 1 : 2, {
              x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z),
            });
            return ok(`Claim ${sub} set.`);
          }
          if (sub === 'create') {
if (!api.hasPermission(sender.playerId, 'claim.create') && !api.isOperator(sender.playerId)) {
              return fail('Недостаточно прав для выполнения этой команды.');
            }
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/claim create <name>');
            const volume = ctx.selection.volume(sender.playerId);
            if (!volume) return fail('Set /claim pos1 and pos2 first.');
            if (!isVolumeInsidePlayableWorld(volume)) return fail(WORLD_BORDER_CLAIM_ERROR);
            const store = load();
            const claimLimit = bypass(sender.playerId, sender.name)
              ? Number.POSITIVE_INFINITY
              : ctx.donation.limit(sender.playerId, 'claims');
            if (store.claims.filter((claim) => claim.owner === ownerKey).length >= claimLimit) {
              return fail(`You can only create ${claimLimit} claims.`);
            }
            if (store.claims.some((claim) => claim.owner === ownerKey && claim.name.toLowerCase() === name.toLowerCase())) {
              return fail(`You already have a claim named '${name}'.`);
            }
            const eventClaim = ctx.worldEvents.systemClaim();
            if (eventClaim && volumesOverlap(volume, eventClaim.volume)) {
              ctx.claimBoundaries.show(sender.playerId, eventClaim);
              return fail(EVENT_CLAIM_CREATE_MESSAGE);
            }
            store.claims.push({
              id: `${ownerKey}:${name}:${Date.now()}`,
              name,
              owner: ownerKey,
              worldId: worldIdFor(sender.playerId),
              volume,
              members: [],
              priority: CLAIM_PRIORITY_DEFAULT,
              flags: {},
            });
            save(store);
            return ok(`Приват «${name}» создан.`);
          }
          if (sub === 'delete') {
            const name = args[1]?.toLowerCase();
            if (!name) return usageError('/claim delete <name>');
            const store = load();
            const index = store.claims.findIndex((claim) => claim.name === name && (
              claim.owner === ownerId(sender.playerId) || bypass(sender.playerId, sender.name)
            ));
            if (index < 0) return fail(`Claim '${name}' not found.`);
            const removed = store.claims[index]!;
            store.claims.splice(index, 1);
            save(store);
            if (removed.clanId) ctx.clan.onClanClaimRemoved(removed.id);
            return ok(`Deleted claim '${name}'.`);
          }
          if (sub === 'rename') {
            const current = args[1]?.toLowerCase();
            const nextName = args.slice(2).join(' ').trim();
            if (!current || !nextName) return usageError('/claim rename <name> <new>');
            if (nextName.length > 24) return fail('Название привата не длиннее 24 символов.');
            const store = load();
            const live = store.claims.find((claim) => claim.name === current && (
              claim.owner === ownerId(sender.playerId) || bypass(sender.playerId, sender.name)
            ));
            if (!live) return fail(`Claim '${current}' not found.`);
            if (!canEdit(live, sender)) return fail('Недостаточно прав для выполнения этой команды.');
            const key = nextName.toLowerCase();
            if (store.claims.some((claim) => claim.owner === live.owner && claim.name.toLowerCase() === key && claim.id !== live.id)) {
              return fail(`You already have a claim named '${nextName}'.`);
            }
            live.name = nextName;
            save(store);
            return ok(`Claim renamed to '${nextName}'.`);
          }
          if (sub === 'list') {
            const mine = load().claims.filter((claim) => claim.owner === ownerKey || claim.members.includes(ownerKey));
            return ok(mine.length > 0 ? `Claims: ${mine.map((claim) => claim.name).join(', ')}` : 'You have no claims.');
          }
          if (sub === 'info') {
            const named = args[1]?.toLowerCase();
            const here = standingAll(sender.playerId);
            const claim = named
              ? findClaimByName(load().claims, named, ownerKey)
              : sortClaimsByPriority(here)[0];
            if (!claim) return fail(named ? `Claim '${named}' not found.` : 'You are not standing in a claim.');
            const player = api.getPlayer(sender.playerId);
            const pos = player?.position();
            const atPoint = pos
              ? overlapping(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z))
              : [claim];
            const own = ownFlagLines(claim);
            const effective = effectiveFlags(atPoint);
            const anchorLines = claim.anchor
              ? [
                'Type: block',
                `Anchor: ${claim.anchor.x},${claim.anchor.y},${claim.anchor.z} ${claim.anchor.block}`,
                `Radius: ${CLAIM_ANCHOR_RADIUS[claim.anchor.block]}`,
              ]
              : [];
            return ok([
              `Claim: ${claim.name}`,
              `Owner: ${claim.owner}`,
              ...anchorLines,
              `Priority: ${claim.priority}`,
              `Members: ${claim.members.join(', ') || '(none)'}`,
              `Volume: ${claim.volume.minX},${claim.volume.minY},${claim.volume.minZ} → ${claim.volume.maxX},${claim.volume.maxY},${claim.volume.maxZ}`,
              here.length > 1 ? `Overlapping: ${sortClaimsByPriority(here).map((entry) => entry.name).join(', ')}` : '',
              'Own flags:',
              ...(own.length > 0 ? own : ['(none)']),
              'Effective flags:',
              ...CLAIM_FLAGS.map((flag) => `${flag}: ${effective[flag]}`),
            ].filter((line) => line.length > 0));
          }
          if (sub === 'priority') {
            const name = args[1]?.toLowerCase();
            const raw = args[2];
            if (!name || raw === undefined) return usageError('/claim priority <name> <number>');
            const value = Number(raw);
            if (!Number.isFinite(value)) return usageError('/claim priority <name> <number>');
            const store = load();
            const live = findClaimByName(store.claims, name, ownerKey);
            if (!live) return fail(`Claim '${name}' not found.`);
            if (!canEdit(live, sender)) return fail('Недостаточно прав для выполнения этой команды.');
            live.priority = clampClaimPriority(value);
            save(store);
            return ok(`Set priority of '${live.name}' to ${live.priority}.`);
          }
          if (sub === 'addmember' || sub === 'removemember' || sub === 'members' || sub === 'flag') {
            const resolveEditable = (claimName: string | undefined):
              { readonly ok: true; readonly store: ClaimStore; readonly live: Claim }
              | { readonly ok: false; readonly error: ReturnType<typeof fail> } => {
              const store = load();
              if (claimName) {
                const live = findClaimByName(store.claims, claimName, ownerKey);
                if (!live) return { ok: false, error: fail(`Claim '${claimName}' not found.`) };
                if (!canEdit(live, sender)) return { ok: false, error: fail('Недостаточно прав для выполнения этой команды.') };
                return { ok: true, store, live };
              }
              const claim = editableAtFeet(sender) ?? topAt(sender.playerId);
              if (!claim) return { ok: false, error: fail('You are not standing in a claim.') };
              if (!canEdit(claim, sender)) return { ok: false, error: fail('Only the claim owner can do that.') };
              const live = store.claims.find((entry) => entry.id === claim.id);
              if (!live) return { ok: false, error: fail('Claim not found.') };
              return { ok: true, store, live };
            };
            if (sub === 'members') {
              const resolved = resolveEditable(args[1]?.toLowerCase());
              if (!resolved.ok) return resolved.error;
              return ok(`Members: ${resolved.live.members.join(', ') || '(none)'}`);
            }
            if (sub === 'addmember' || sub === 'removemember') {
              const parsed = parseClaimMemberArgs(args.slice(1));
              if (!parsed.ok) {
                return usageError(sub === 'addmember'
                  ? '/claim addmember [name] <player>'
                  : '/claim removemember [name] <player>');
              }
              const resolved = resolveEditable(parsed.claimName);
              if (!resolved.ok) return resolved.error;
              if (sub === 'addmember') {
                const subject = ctx.resolvePermissionSubject(parsed.player);
                if (!subject.ok) return fail(subject.error);
                if (!resolved.live.members.includes(subject.playerId)) resolved.live.members.push(subject.playerId);
                save(resolved.store);
                return ok(`Added ${subject.name} to claim '${resolved.live.name}'.`);
              }
              const subject = ctx.resolvePermissionSubject(parsed.player);
              if (!subject.ok) return fail(subject.error);
              resolved.live.members = resolved.live.members.filter((member) => member !== subject.playerId);
              save(resolved.store);
              return ok(`Removed ${subject.name} from claim '${resolved.live.name}'.`);
            }
            const parsed = parseClaimFlagArgs(args.slice(1));
            if (!parsed.ok) {
              return usageError(`/claim flag [name] <${CLAIM_FLAGS.join('|')}> <true|false>`);
            }
            const resolved = resolveEditable(parsed.claimName);
            if (!resolved.ok) return resolved.error;
            resolved.live.flags[parsed.flag] = parsed.value;
            save(resolved.store);
            return ok(`Set ${parsed.flag}=${parsed.value} on claim '${resolved.live.name}'.`);
          }
          if (sub === 'admin') {
            if (!bypass(sender.playerId, sender.name)) return fail('Недостаточно прав для выполнения этой команды.');
            if (args[1]?.toLowerCase() === 'delete') {
              const name = args[2]?.toLowerCase();
              if (!name) return usageError('/claim admin delete <name>');
              const store = load();
              const removed = store.claims.filter((claim) => claim.name === name);
              const next = store.claims.filter((claim) => claim.name !== name);
              if (next.length === store.claims.length) return fail(`Claim '${name}' not found.`);
              store.claims = next;
              save(store);
              for (const claim of removed) {
                if (claim.clanId) ctx.clan.onClanClaimRemoved(claim.id);
              }
              return ok(`Admin deleted claim '${name}'.`);
            }
            return usageError('/claim admin delete <name>');
          }
          return usageError('/claim help');
        },
      });
    },
  };
}
