# Тестирование

## 2026-12-21 Chat command colors

```text
npx vitest run tests/server/chat-notifications.test.ts tests/chat-styles.test.ts
```

`/help` for a default player lists `/spawn` and omits `/pay`, `/boss`, `/events`, `/holograms`, `/plugins`, `/rtpportal`, and `/tp`. Help lines have `kind: 'command'` and no `style`.

## 2026-10-25 Seller mode on buyer NPCs

```text
npx vitest run tests/server/buyer.test.ts tests/server/buyer-plugin.test.ts tests/buyer-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Contracts: old `buyers.json` without `role` still sells as a buyer. A seller charges server price × session quantity, ignores spoofed price/amount, does not spend `stock`, and a second buy does not repeat. A stored stock number does not cap the sale. Short balance and a full inventory fail before the withdraw. A withdraw that fails grants nothing. Two purchases cannot share one lock. A reserved journal row with a matching `TRADER_PURCHASE` delivers the stack once; an unpaid row does not. Restart keeps the saved stock number, price, balance, and the bought items. The seller trade markup has no «Количество» line. `npx tsc --noEmit -p tsconfig.server.json` and `npx tsc --noEmit -p tsconfig.client.json` are run with these tests.

## 2026-10-18 Decorative bee and mini creeper

```text
npx vitest run tests/cosmetic-pets.test.ts tests/cosmetic-bee-visual.test.ts tests/server/cosmetic-pets-world.test.ts tests/server/spawnpet-command.test.ts tests/entities.test.ts tests/visual-models.test.ts tests/hostile-mob-balance.test.ts tests/pets.test.ts tests/server/pets-anarchy.test.ts
```

Contracts: `pet_bee` stays airborne and does not cross a solid wall; a gap over 16 blocks relocates it. `pet_creeper` stops inside 2 blocks and walks after 3. Its fuse stays 0 while a hostile creeper still explodes. Damage, melee, and arrows skip cosmetic pets. They are absent from `serialize()` / natural weights / the wolf-cat tame count. `/spawnpet wolf|cat` does not spawn. A player, VIP, and PREMIUM cannot summon either cosmetic pet. BOSS can summon the bee. TITAN and OP can summon both. Rank expiry removes the live pet on the next tick and keeps the saved choice. Reconnect and restart restore one pet from `cosmeticPet` only while the player still has the node or OP. An invalid saved value restores none. Rendered mini-creeper height is 0.75–0.85 and stays scaled across `syncMob`. Bee wings mirror at 6.5 Hz from render time. The donate «Питомцы» card posts `donate_pet` into the same command.

## 2026-09-29 Saplings, flint, footsteps, fall damage, chat

```text
npx vitest run tests/server/saplings-and-drops.test.ts tests/fall-damage.test.ts tests/audio-sfx.test.ts tests/player-physics.test.ts tests/block-registry.test.ts tests/chat-layout.test.ts tests/chat-channels.test.ts tests/random-source.test.ts
```

Contracts: leaf drop keeps the leaf and adds a sapling at 0.2; gravel is flint at 0.1 otherwise gravel; saplings plant only on dirt/grass/farmland/snow; growth waits `SAPLING_GROW_MS` of real time, survives `blockStates` restore, and will not overwrite a solid build; glass/ice/glowstone have no step event while `glass.break` stays; fall damage is `floor(ceil(distance - 3) / 2)` once and lethal falls leave 1 HP; melee/lava/void still kill; chat close PNG is the attached 1283×1226 file and the control is Tab. Main HUD `#chat-close` is `right: -6px; top: 113.3px; 166.78×159.38`, `#chat-visibility` is `right: 7.61px; top: 255.8px; 137.78×124.8`.
## 2026-12-20 Chat notifications, colors, and request rows

```text
npx vitest run tests/chat-styles.test.ts tests/live-form-patch.test.ts tests/server/chat-notifications.test.ts tests/server/friend-join-chat.test.ts tests/server/direct-messages.test.ts tests/server/economy-plugin.test.ts
```

Contracts: friend/trade/clan request rows disappear after accept or reject even if the button stays focused. A private message writes `Ник написал вам сообщение в ЛС.` without the body. `/help` hides admin commands, `/pay`, and `/balance` from a default player. Friend join/leave lines use `style: presence`. `Сундук события появился` maps to `spawn`, other event lines to `event`.

## 2026-09-28 Friend join chat and player chat bubbles

```text
npx vitest run tests/player-chat-bubble.test.ts tests/player-nameplate.test.ts tests/chat-layout.test.ts tests/chat-channels.test.ts tests/server/chat-channels.test.ts tests/server/friends.test.ts tests/server/anarchy-server.test.ts tests/remote-appearance-join.test.ts tests/server/friend-join-chat.test.ts
```

Contracts: join text is `<name> зашел в игру.` and leave text is `<name> вышел из игры.`, both without `style`. Pending requests and a live session takeover do not notify. A stale connectionId does not leave. A real disconnect then resume sends one leave and one join. Bubble lifetime is 5000 ms. `ку` → `да` redraws the same texture; `ку` → `привет` replaces the CanvasTexture. Wrap stays within 32 columns, and `SERVER_MESSAGE_TYPES` has no speech-bubble packet.

## 2026-09-24 Golden tools

```text
npx vitest run tests/golden-tools.test.ts tests/crafting.test.ts tests/mining.test.ts tests/ruby-titanium-equipment.test.ts tests/item-rendering.test.ts tests/combat.test.ts tests/third-person-held-item.test.ts tests/sword-blocking-visual.test.ts tests/block-registry.test.ts tests/authored-item-assets.test.mjs
```

Contracts: five `golden_*` tools, one registry row each; hoe stats stay durability 32 / miningSpeed 12 / attackDamage 1 / tier gold; sword damage 5 and `isSwordItem`; gold harvest rank equals wood; mirrored axe and hoe craft from Gold Ingot + Stick; Titanium upgrades stay nine shapeless Ruby recipes; runtime PNG bytes match `assets/minecraft/textures/items/gold_*.png`.

## 2026-09-23 Merge origin/main into wolves-cats-pets

Semantic merge of current `main` (`5d972cfc`) into `codex/wolves-cats-pets`. Docs conflicts kept both sides. `MobManager.spawn` keeps playable-border spawn and wild-only `maxMobs`. Auto-merged code kept both pet and current-main families.

## 2026-09-22 Pet hit registration / wolf tail / spawnpet

```text
npx vitest run tests/pets.test.ts tests/pets-performance.test.ts tests/visual-models.test.ts tests/entities.test.ts tests/entity-snapshot-interpolation.test.ts tests/melee-action-intent.test.ts tests/mob-pose-history.test.ts tests/server/pets-anarchy.test.ts tests/server/pet-hit-registration.test.ts tests/server/spawnpet-command.test.ts tests/pet-textures.test.mjs --maxWorkers=2
```

Подробности: `docs/reports/2026-09-22_pet-hit-registration-wolf-tail.md`.

## 2026-09-20 Pet models / 3-step taming / rendered melee

```text
npx vitest run tests/pets.test.ts tests/pets-performance.test.ts tests/pet-textures.test.mjs tests/visual-models.test.ts tests/entities.test.ts tests/server/pets-anarchy.test.ts tests/server/melee-lag-compensation.test.ts tests/melee-action-intent.test.ts tests/use-interaction.test.ts tests/mob-pose-history.test.ts tests/entity-snapshot-interpolation.test.ts tests/combat.test.ts tests/online-consumable-use.test.ts tests/action-pose-history.test.ts tests/server/player-actions.test.ts --maxWorkers=2
```

DEV visual: `?qaMob=wolf&view=front|side|rear|three-quarter&petState=wild|tamed|sitting` and `?qaMob=cat&view=side&walkPhase=1.5708|4.7124&petState=sitting`.

Подробности: `docs/reports/2026-09-20_pet-models-taming-targeting.md`.

## 2026-09-20 Wolves / cats / pets

```text
npx vitest run tests/pets.test.ts tests/pets-performance.test.ts tests/pet-textures.test.mjs tests/visual-models.test.ts tests/entities.test.ts tests/server/pets-anarchy.test.ts tests/server/permissions.test.ts tests/server/anarchy-gameplay.test.ts tests/mob-polish.test.ts tests/entity-host.test.ts tests/entity-interpolation.test.ts tests/entity-snapshot-interpolation.test.ts tests/mob-hurt-flash.test.ts tests/mob-projectile-routing.test.ts tests/network-entity-visual-events.test.ts tests/entity-death-animation.test.ts tests/entity-initial-lighting.test.ts --maxWorkers=2
```

DEV visual: `?qaMob=wolf&petState=wild|angry|tamed|sitting&view=front|side|rear|three-quarter` and `?qaMob=cat&variant=black|red|siamese&petState=sitting`.

Подробности: `docs/reports/2026-09-20_wolves-cats-pets.md`.

## 2026-09-21 Merge origin/main into Worldgen V3

Semantic merge of current `main` (`d2d45e6`, sword blocking PR #99). Docs conflicts kept both sides. `Game.ts` auto-merged with both `syncLocalCombatUse` and Worldgen V3 border helpers.

## 2026-09-21 Wild gourd density 0.25

`GOURD_PATCH_DENSITY === 0.25` on the final spawn chance. `npx vitest run tests/worldgen-v3.test.ts` includes the subset/ratio regression. Sampler: pumpkin 1896 / melon 610 planned patches (was 7582 / 2434). OWNER MANUAL QA: Worldgen V3 generation and this density were checked in-game; owner reports the result looks good. Other manual scenarios are not claimed.

## 2026-09-21 Worldgen V3 audit harden

Report: `reports/2026-09-21_worldgen-v3-border-migration-harden.md`.

```text
npx vitest run tests/world-border-interactions.test.ts tests/minecart-world-border.test.ts tests/server/world-border-authority.test.ts tests/server/world-events-v3-migration.test.ts tests/worldgen-v3.test.ts tests/world-border.test.ts --maxWorkers=2
npx vitest run tests/worldgen-v2.test.ts tests/worldgen-terrain.test.ts tests/generation-stages.test.ts tests/server/world-events.test.ts tests/server/world-events-plugin.test.ts --maxWorkers=1
npm run sample:worldgen-v3
npx vite-node scripts/benchmark-worldgen-compare.ts
npx vite-node scripts/benchmark-worldgen-phases.ts
```

Contracts: outside-border use does not mutate scenery; minecart dismount/enter keep the player AABB inside; placing-journal rebase is the recovery authority; generator migration is one-shot; `waterBiome` is never lake/ocean on a dry column; `oceanWater+lakeWater+legacyWater === physicalWater`. GitHub CI was empty at this pass — do not treat local green as CI PASS.

## 2026-09-21 Worldgen V3 / world border

Report: `reports/2026-09-21_worldgen-v3-water-gourds-border.md`.

```text
npx vitest run tests/worldgen-v3.test.ts tests/world-border.test.ts tests/worldgen-terrain.test.ts tests/worldgen-v2.test.ts tests/generation-stages.test.ts --maxWorkers=1
npm run sample:worldgen-v3
npm run benchmark:worldgen
```

Contracts: `WORLDGEN_VERSION === 3`, V2 snapshot overlays on V3 terrain, hydrology lakes/oceans, gourd salts, playable `-10000 <= x,z < 10000`, opacity 0 at ≥50, max alpha ≤ 0.28.

## 2026-09-21 Merge origin/main into sword-blocking

Semantic merge of current `main` (`cd8ecf3`). Docs conflicts kept both sides. Code auto-merged.

## 2026-09-20 Sword blocking hand follow

Report: `reports/2026-09-20_sword-blocking-hand-follow.md`.

```text
npx vitest run tests/sword-blocking-visual.test.ts tests/player-visual-animation.test.ts tests/classic-combat-integration.test.ts tests/combat.test.ts tests/third-person-held-item.test.ts tests/remote-action-presentation.test.ts tests/server/remote-presentation.test.ts tests/player-main-integration.test.ts --maxWorkers=2
```

Contracts: LMB swing and RMB block keep the sword parented to `rightArm`/`heldItem`; local `/moveitems` transform is unchanged while arm pose and world position change; grip distance to the hand attachment stays constant; release restores idle world pose. First-person overlay still differs from idle. Focused **8 files / 132 tests PASS**.

## 2026-09-20 Sword blocking live Anarchy fix

Report: `reports/2026-09-20_sword-blocking-animation-live-fix.md`.

```text
npx vitest run tests/sword-blocking-visual.test.ts tests/player-visual-animation.test.ts tests/classic-combat-integration.test.ts tests/combat.test.ts tests/third-person-held-item.test.ts tests/remote-action-presentation.test.ts tests/server/remote-presentation.test.ts tests/player-main-integration.test.ts --maxWorkers=2
```

Contracts: Anarchy `tickOnline` and SP `tickPlayers` share `syncLocalCombatUse`; skipping `updateUse` while `using=true` leaves the idle first-person matrix; after `updateUse` the held-sword transform differs from idle (`distance > 0.2`). Overlay offsets are non-zero. Focused **8 files / 132 tests PASS**.

## 2026-09-20 Sword blocking animation

Report: `reports/2026-09-20_sword-blocking-animation.md`.

```text
npx vitest run tests/sword-blocking-visual.test.ts tests/player-visual-animation.test.ts tests/classic-combat-integration.test.ts tests/combat.test.ts tests/third-person-held-item.test.ts tests/remote-action-presentation.test.ts tests/server/remote-presentation.test.ts --maxWorkers=2
```

Contracts: sword + RMB uses existing `CombatSystem.swordBlocking`; tools do not block; 0.1 s lerp overlay on first-person and third-person held transforms; production `/moveitems` defaults unchanged; remote `presentation.swordBlocking` drives `PlayerVisual`. Focused **7 files / 125 tests PASS**.

## 2026-09-20 Merge origin/main into always-run / KeyC

Semantic merge of world-events `main` (`6447556`). Docs conflicts kept both sides. Code auto-merged.

## 2026-09-20 Fixed always-run 7 / crouch 2

Report: `reports/2026-09-20_player-move-speed-7-crouch-2.md`.

```text
npx vitest run tests/player-physics.test.ts tests/prediction-timeline.test.ts tests/pred-isolation-matrix.test.ts tests/local-motion-pipeline.test.ts tests/correction-diag-dump.test.ts tests/hidden-tab-motion.test.ts tests/minecart-controls.test.ts tests/creative-flight.test.ts --maxWorkers=2
```

Contracts: `PLAYER_MOVE_SPEED === 7`, `SNEAK_SPEED === 2`, Shift crouch + jump, hypot diagonal, minecart still `WALK_SPEED×1.5`. Focused player-physics/pipeline/prediction/minecart/move-sim **86/86 PASS**. `typecheck` PASS. `build` PASS.

## 2026-09-20 Always-run / crouch ×1.25 / KeyC camera

Report: `reports/2026-09-20_player-run-crouch-camera.md`.

```text
npx vitest run tests/player-physics.test.ts tests/lighting-physics-interaction.test.ts tests/third-person-camera.test.ts tests/player-main-integration.test.ts tests/menu-model.test.ts tests/prediction-timeline.test.ts tests/pred-isolation-matrix.test.ts tests/local-motion-pipeline.test.ts tests/correction-diag-dump.test.ts tests/hidden-tab-motion.test.ts tests/creative-flight.test.ts --maxWorkers=2
npx vitest run tests/fire-contact-sunlight-minecart.test.ts -t "binds dismount" --maxWorkers=1
```

Contracts: `PLAYER_MOVE_SPEED = 4.317×1.25`, `SNEAK_SPEED = 1.295×1.25`, Shift crouch + jump, hypot diagonal, `KeyC` camera, F5 unbound, remaining WASD/Space/E keybinds, minecart Shift/sneak dismount. Minecart cap still `WALK_SPEED×1.5`. Focused **93/93 PASS** (`player-physics` 14, lighting 8, camera 10, player-main 4, menu 3, prediction/diag/hidden-tab/pipeline 44, creative-flight 9, minecart dismount 1). `typecheck` PASS. `build` PASS.

## 2026-09-20 Event overlay on reconnect

Focused:

```text
npx vitest run tests/server/world-events.test.ts tests/server/world-events-plugin.test.ts tests/server/anarchy-server.test.ts tests/server/anarchy-gameplay.test.ts tests/incremental-mesh.test.ts tests/fs-world-store.test.ts tests/world-state.test.ts --maxWorkers=2
```

## 2026-09-19 World events persistence/streaming races

Focused:

```text
npx vitest run tests/server/event-scheduler.test.ts tests/server/event-templates.test.ts tests/server/wand-selection.test.ts tests/server/world-events.test.ts tests/server/world-events-plugin.test.ts tests/server/auto-mine.test.ts tests/server/claims.test.ts tests/server/claim-commands.test.ts tests/server/claim-anchors.test.ts tests/server/claim-anchor-blocks.test.ts tests/event-chest.test.ts tests/event-chest-texture.test.mjs tests/chest-model.test.ts tests/portal-chest-texture.test.mjs tests/longtask-monitor.test.ts tests/hidden-tab-motion.test.ts tests/incremental-mesh.test.ts tests/generation-stages.test.ts tests/urgent-block-mesh.test.ts tests/automine-reset-pipeline.test.ts --maxWorkers=2
```

DEV timings (not a CI gate):

```text
npx vite-node scripts/qa-streaming-budget.ts
npx vite-node scripts/qa-world-events-races.ts
```

## 2026-09-19 World events hardening + bounded streaming

Focused:

```text
npx vitest run tests/server/event-scheduler.test.ts tests/server/event-templates.test.ts tests/server/wand-selection.test.ts tests/server/world-events.test.ts tests/server/world-events-plugin.test.ts tests/server/auto-mine.test.ts tests/server/claims.test.ts tests/server/claim-commands.test.ts tests/server/claim-anchors.test.ts tests/server/claim-anchor-blocks.test.ts tests/event-chest.test.ts tests/event-chest-texture.test.mjs tests/chest-model.test.ts tests/portal-chest-texture.test.mjs tests/longtask-monitor.test.ts tests/hidden-tab-motion.test.ts tests/incremental-mesh.test.ts tests/generation-stages.test.ts tests/urgent-block-mesh.test.ts tests/automine-reset-pipeline.test.ts --maxWorkers=2
```

DEV timings (not a CI gate):

```text
npx vite-node scripts/qa-streaming-budget.ts
```

## 2026-09-19 Timed world events + event chest

Focused:

```text
npx vitest run tests/server/event-scheduler.test.ts tests/server/event-templates.test.ts tests/server/wand-selection.test.ts tests/server/world-events.test.ts tests/server/world-events-plugin.test.ts tests/server/auto-mine.test.ts tests/event-chest.test.ts tests/event-chest-texture.test.mjs tests/chest-model.test.ts tests/portal-chest-texture.test.mjs tests/special-preview-contract.test.ts --maxWorkers=2
```

**11 files / 44 tests PASS**. Related chest/plugin regression **27/27**. `typecheck` / `typecheck:server` / `typecheck:client` / `typecheck:sim` / `check:boundaries` PASS.

## 2026-09-19 Clan invitations + leader announcement

Report: `reports/2026-09-19_clan-invites-announce.md`.

```text
npx vitest run tests/server/clan-invites-announce.test.ts tests/server/clan.test.ts tests/server/clan-plugin.test.ts tests/server/clan-roles-ranking.test.ts tests/clan-gui.test.ts tests/game-menu-gui.test.ts tests/server/game-menu.test.ts --maxWorkers=2
```

## 2026-09-19 Clan roles + Rating menu

Report: `reports/2026-09-19_clan-roles-rating.md`.

```text
npx vitest run tests/server/clan.test.ts tests/server/clan-plugin.test.ts tests/server/clan-roles-ranking.test.ts tests/clan-gui.test.ts tests/server/economy.test.ts tests/server/friends.test.ts tests/game-menu-gui.test.ts tests/server/game-menu.test.ts --maxWorkers=2
```

Contracts: roles leader/veteran/member with server-side invite/kick/promote/transfer; nickname invite errors; online snapshot; PvP kills persist independently of economy cooldown and ignore mobs; clan kills = current members; four ranking kinds, top 50 / 10 per page / personal place >50; menu 4+4 + `icon_rating.png` and no «Топ»; friends cancel outgoing; missing roles/kills migrate. Focused **8 files / 80 tests PASS**. `typecheck` / client / server / sim and `check:boundaries` PASS. `test:server` **56/548**, `test:sim` **12/66**, build **4.78 MiB / 405 files**.

## 2026-09-19 Minecart visual pose interpolation

```text
npx vitest run tests/tnt-minecart.test.ts tests/rail-corner-path.test.ts tests/player-visual-animation.test.ts tests/entity-snapshot-interpolation.test.ts tests/entity-host.test.ts tests/server/tnt-minecart.test.ts tests/server/anarchy-gameplay.test.ts --maxWorkers=2
npx vitest run tests/fire-contact-sunlight-minecart.test.ts -t "caps at 1.5" --maxWorkers=1
```

Focused: **tnt-minecart 18/18** (four ascending shapes, alpha 0.5 yaw/pitch, wrap), **rail-corner-path 10/10**, **player-visual-animation 18/18**, **entity-snapshot-interpolation 11/11**, **entity-host 5/5**, **server/tnt-minecart 5/5**, **anarchy-gameplay** PASS, isolated fire-contact W/S **PASS**. `typecheck` ×4, `check:boundaries`, `build` PASS. Full `fire-contact-sunlight-minecart.test.ts` still hangs on this host (baseline).

Подробности: `docs/reports/2026-09-19_minecart-visual-pose-interpolation.md`.

## 2026-09-19 Minecart rider interpolation / 1.5× speed

```text
npx vitest run tests/player-visual-animation.test.ts tests/tnt-minecart.test.ts tests/rail-corner-path.test.ts tests/server/tnt-minecart.test.ts tests/server/anarchy-gameplay.test.ts --maxWorkers=2
npx vitest run tests/fire-contact-sunlight-minecart.test.ts -t "caps at 1.5" --maxWorkers=1
```

Focused: **player-visual-animation 18/18**, **tnt-minecart 10/10**, **rail-corner-path 10/10**, isolated fire-contact W/S **PASS**, **server/tnt-minecart + anarchy-gameplay 40/40**. `typecheck` ×4, `check:boundaries`, `build` PASS. Full `fire-contact-sunlight-minecart.test.ts` still hangs on this host (baseline); that one W/S case uses `deferredLighting` so it can finish.

Подробности: `docs/reports/2026-09-19_minecart-rider-interpolation-speed.md`.

## 2026-09-19 Minecart visual yaw

```text
npx vitest run tests/tnt-minecart.test.ts tests/rail-corner-path.test.ts tests/player-visual-animation.test.ts tests/entity-special-block-rendering.test.ts --maxWorkers=2
```

Подробности: `docs/reports/2026-09-19_minecart-visual-yaw.md`.

## 2026-09-18 Rail corner UV south-east / straight seated pose

```text
npx vitest run tests/entity-special-block-rendering.test.ts tests/rail-corner-path.test.ts tests/player-visual-animation.test.ts tests/tnt-minecart.test.ts tests/lighting-physics-interaction.test.ts tests/block-registry.test.ts tests/unknown-block-load.test.ts --maxWorkers=2
```

Focused: **entity-special-block-rendering 9/9** (PNG bottom+right probe + SE identity), **rail-corner-path 10/10**, **player-visual-animation 17/17**, **tnt-minecart 8/8**, **block-registry + unknown-block-load 21/21**. `typecheck` ×4, `check:boundaries`, `build`, `check:size`, `check:archive` PASS (**4.75 MiB / 404 files**).

Подробности: `docs/reports/2026-09-18_rail-corner-uv-seated-straight.md`.

## 2026-09-18 Seated pose / door facing / rail connectivity

```text
npx vitest run tests/player-visual-animation.test.ts tests/rail-corner-path.test.ts tests/special-block-items.test.ts tests/entity-special-block-rendering.test.ts tests/lighting-physics-interaction.test.ts tests/tnt-minecart.test.ts tests/block-registry.test.ts tests/unknown-block-load.test.ts tests/content-pass.test.ts tests/chest-model.test.ts tests/use-interaction.test.ts tests/server/anarchy-gameplay.test.ts --maxWorkers=2
```

Focused: **player-visual-animation 16/16**, **rail-corner-path 10/10**, **special-block-items 13/13**, **entity-special-block-rendering 8/8**, **block-registry + unknown-block-load 21/21**, **tnt-minecart 8/8**. Related anarchy/content/chest/use **PASS**. `typecheck` ×4, `check:boundaries`, `build`, `check:size`, `check:archive` PASS (**4.75 MiB / 404 files**). Full `fire-contact-sunlight-minecart.test.ts` skipped (known host hang); topology cases live in `rail-corner-path`.

Manual DEV: `/?qaSpecial=rails&row=tracks`, `/?qaSpecial=doors`, `/?qaSpecial=seated`.

Подробности: `docs/reports/2026-09-18_seated-door-rail-connectivity.md`.

## 2026-09-18 Rail corners / sign / door / minecart / seated

```text
npx vitest run tests/entity-special-block-rendering.test.ts tests/sign-entity-model.test.ts tests/special-block-items.test.ts tests/rail-corner-path.test.ts tests/player-visual-animation.test.ts tests/lighting-physics-interaction.test.ts tests/tnt-minecart.test.ts tests/block-registry.test.ts tests/unknown-block-load.test.ts tests/utility-items.test.ts tests/arrow-visual-orientation.test.ts tests/skeleton-presentation.test.ts tests/mob-projectile-routing.test.ts tests/server/anarchy-gameplay.test.ts tests/block-selection-raycast.test.ts --maxWorkers=2
```

Focused (without full fire-contact file): **rail-corner-path 3/3**, **sign-entity-model 3/3**, **special-block-items 12/12**, **player-visual-animation 16/16**, **entity-special-block-rendering 8/8**, plus 165/unknown and anarchy 35/35. Isolated minecart floor visual **PASS**. `typecheck` ×4, `check:boundaries`, `build`, `check:size`, `check:archive` — PASS (**4.75 MiB / 404 files**).

Подробности: `docs/reports/2026-09-18_rail-sign-door-minecart-seated.md`.

## 2026-09-18 Merge current main into entity-special-visual-fixes

Save/block:

```text
npx vitest run tests/block-registry.test.ts tests/unknown-block-load.test.ts tests/fs-world-store.test.ts --maxWorkers=1
```

**29/29 PASS.** `BlockId.OakSign === 165`, `isKnownBlockId(165) === true`, restore of `"165"` / numeric 165 succeeds as `oak_sign`. Generic unknown `65534` stays unregistered placeholder `unknown_65534` and serializes as 65534.

Focused feature:

```text
npx vitest run tests/entity-special-block-rendering.test.ts tests/skeleton-presentation.test.ts tests/mob-projectile-routing.test.ts tests/visual-models.test.ts tests/player-visual-animation.test.ts tests/server/anarchy-gameplay.test.ts tests/arrow-visual-orientation.test.ts tests/network-entity-visual-events.test.ts --maxWorkers=2
```

Plus related main arrow tests already in that set. **12 files / 122 tests PASS.**

`npm run typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size`, `check:archive` — PASS. Production **4.75 MiB / 404 files**.

Full `npx vitest run --maxWorkers=2`: **251 passed / 5 failed / 256 files**. Failures match current origin/main host baseline classes (extractor parse, chat-layout CRLF, fire-contact-sunlight-minecart timeout, worldgen timeout, tick-load-flight >80ms). Isolated `tnt-minecart` / `import-schematic` / `block-geometry` PASS; `lighting-scheduler` radius-6 can flake under load.

Manual QA harnesses (`/?qaSpecial=1`, `/?qaChicken=1`, `/?qaSkeleton=1`, `/?qaPlayer=1`, `/?qaArrow=1`) exercised in the Cursor browser. Live two-client skeleton attribution and continuous minecart ride remain owner-deferred. This browser had no IndexedDB save with 165; restore coverage is the 29/29 suite.

Подробности: `docs/reports/2026-09-18_merge-main-into-entity-special-visuals.md`.

## 2026-09-18 Third-person axe 180° handle flip

Focused:

```text
npx vitest run tests/third-person-held-item.test.ts --maxWorkers=2 --silent
```

Contracts: every `tool === 'axe'` uses tool position/scale plus local 180° handle flip `(1,1,0)`; pickaxe/shovel/hoe stay unflipped tool pose; swords stay sword pose; first-person / block / generated / bow unchanged. Axe IDs include `golden_axe` between iron and diamond. Parallel id `gold_axe` stays absent.

## 2026-09-18 Third-person sword vs tool poses

Focused:

```text
npx vitest run tests/third-person-held-item.test.ts tests/item-rendering.test.ts --maxWorkers=2 --silent
```

Contracts: every `weapon === 'sword'` uses sword pose; every `kind: 'tool'` except axes uses tool pose; wooden/iron/diamond sword+pickaxe, shovel, hoe covered; stick/flint stay historical `handheld`; block/generated/bow unchanged; `FIRST_PERSON_SPRITE_POSE` unchanged. Canonical ids are `golden_*` (including `golden_sword` and `golden_pickaxe`). Parallel `gold_sword` / `gold_pickaxe` ids stay absent. Armor ids stay `gold_*`.

## 2026-09-18 Third-person held-item calibrator `/moveitems`

Focused:

```text
npx vitest run tests/third-person-held-item.test.ts --maxWorkers=2 --silent
```

Contracts: `/moveitems` path helper; production category defaults unchanged (`block` 0.24, `handheld` 0.55, `generated` 0.40, `bow` 0.46); first-person `FIRST_PERSON_SPRITE_POSE` untouched; per-item live store + RESET; COPY/COPY ALL text; `PlayerVisual.setHeldItem` applies defaults then `applyHeldItemCalibration` overlays without mutating defaults.

DEV URL: `http://localhost:4173/moveitems`. First-person harness `?qaItem=` / `qaView=held` не используется этим маршрутом.

## 2026-09-18 Merge Utility Items V1 into current main

```text
npx vitest run tests/block-registry.test.ts tests/unknown-block-load.test.ts tests/fs-world-store.test.ts --maxWorkers=1
```

**165 / unknown:** block-registry 17/17, unknown-block-load 4/4, fs-world-store 8/8 (serial). OakSign=165 known; generic unknown uses 65534.

Utility + menu focused (23 files): **22 files / 219 tests PASS**; `chat-layout` 4 failures are the existing CRLF vs LF `style.css` host issue (selectors present). `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size`, `check:archive` — PASS. Production **4.74 MiB / 403 files**. Full `npx vitest run --maxWorkers=2`: **245/252 files, 2358/2381**; isolated `lighting-scheduler` 19/19 and `import-schematic` 5/5 PASS. Remaining classes: extractor parse, chat CRLF, fire/worldgen 5s, tick-load-flight. See `docs/reports/2026-09-18_merge-utility-items-v1.md`.

## 2026-09-18 Totem particle spread / quieter sound

```text
npx vitest run tests/totem-burst.test.ts tests/audio-sfx.test.ts tests/server/utility-items-authority.test.ts --maxWorkers=2 --silent
```

**3 files / 50 tests PASS** (`totem-burst` 5, `audio-sfx` 27, `utility-items-authority` 18). `typecheck`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size`, `check:archive` — PASS. Production **4.39 MiB / 368 files**. `startOffsetSeconds` Totem остаётся `0.7`, volume `0.225`. Live two-client QA не выполнялся. Подробности: `docs/reports/2026-09-18_totem-particle-spread-volume.md`.

## 2026-09-18 Bed occupancy / Totem particles / utility icons

Focused:

```text
npx vitest run tests/totem-burst.test.ts tests/item-icon-utility.test.ts tests/server/utility-items-authority.test.ts tests/utility-items.test.ts tests/special-block-items.test.ts tests/special-preview-contract.test.ts --maxWorkers=2 --silent
```

**6 files / 81 tests PASS** (`totem-burst` 3, `item-icon-utility` 5, `utility-items-authority` 18 включая occupancy A–E и nearby `totem_activate`, `utility-items` 39, `special-block-items` 12, `special-preview-contract` 4). `npm run typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size`, `check:archive` — PASS. Production **4.39 MiB / 368 files**. Full `npm test` на этой ветке ранее имел известные host baseline failures (timeouts, CRLF chat-layout, tick-load-flight); полный suite в этом проходе не запускался и не считается green. Live two-client occupancy/Totem/icon QA не выполнялся. Подробности: `docs/reports/2026-09-18_utility-bed-occupancy-totem-particles-icons.md`.

## 2026-09-14 Utility Items live QA fixes

Профильный прогон: `npx vitest run tests/utility-items.test.ts tests/server/utility-items-authority.test.ts tests/player-nameplate.test.ts tests/network-entity-visual-events.test.ts tests/special-block-items.test.ts tests/world-generation.test.ts tests/item-rendering.test.ts tests/entities.test.ts --maxWorkers=2 --silent` — **8 files / 106 tests PASS**. Отдельно `tests/audio-sfx.test.ts` — **20/20 PASS**. Проверены четыре направления Bed mesh, реальный детерминированный берег Cane, collision Firework, 6 WH-линий после Classic/Slim, impact direction сетевой стрелы, Firework interpolation buffer.

`npm run typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size`, `check:archive` — PASS. Build 4.32 MiB / 367 files. Полный `npm test` в этом проходе не запускался: предыдущий проход документировал host-sensitive timeouts/CRLF failures; требуемый ручной visual QA ещё открыт. Подробности: `docs/reports/2026-09-14_utility-items-live-qa-fixes.md`.

## 2026-09-13 Utility Items V1

Focused: `npx vitest run tests/entities.test.ts tests/utility-items.test.ts tests/server/utility-items-authority.test.ts tests/item-rendering.test.ts --maxWorkers=2 --silent` — 71/71 passed (26 utility, 9 server authority, 27 item rendering, 9 entity regressions). Server cases include three-player WH privacy, invisible target, cancelled versus accepted PvP hit, book validation, sign permission checks, rocket visibility, Milk clearing all viewers, and Totem hand priority. Four typechecks, `check:boundaries`, `build`, `check:size` and `check:archive` passed; production build is 4.27 MiB / 366 files.

Unbounded parallel `npm test` on this Windows host produced 37 failures / 2234 tests, dominated by worldgen/streaming/minecart timing thresholds and worker timeouts. The `tick-load-flight` max-80ms assertion also failed on isolated archived `main@1c802ab` (110–121ms), so that particular failure is host baseline. A second full run with two workers was stopped as impractical after a single 39-case minecart/fire suite took 282 seconds and timed out 17 cases. That run exposed an arrow mesh-name regression; it was fixed and `tests/entities.test.ts` now passes 9/9. White Bed/Oak Sign texture registry keys were also corrected and item-rendering passes 27/27. `tests/chat-layout.test.ts` compares LF literals with a CRLF checkout; the separate reference-extractor Vitest failure remains unclassified. See the report for exact QA limits.
## 2026-09-17 Unknown-block save load compat

Report: `reports/2026-09-17_unknown-block-save-load.md`.

```text
npx vitest run tests/unknown-block-load.test.ts tests/block-registry.test.ts tests/fs-world-store.test.ts --maxWorkers=2
```

Focused unknown-block + persist tests PASS (unknown-block-load 3/3, block-registry 16/16, fs-world-store 7/7). `test:server` 50/51 files / 497/498 (`tick-load-flight` timing flake under load; isolated 3/3 PASS). Four typechecks, boundaries, and `build` PASS.

## 2026-09-16 Unified in-game UI chrome

Report: `reports/2026-09-16_ui-redesign.md`.

```text
npm test -- tests/game-menu-gui.test.ts tests/trade-gui.test.ts tests/crafting-ui.test.ts tests/chat-layout.test.ts tests/ui-visual-contract.test.mjs tests/clan-gui.test.ts tests/auction-gui.test.ts tests/buyer-gui.test.ts tests/container-ui.test.ts tests/ui-visual-system.test.ts tests/server/game-menu.test.ts tests/server/friends.test.ts tests/server/trade.test.ts tests/chat-channels.test.ts tests/gameplay-ui-entity-polish.test.ts --maxWorkers=2
```

Focused UI + related server: **123 PASS**. Four typechecks, boundaries, and `build` PASS.

## 2026-09-16 Merge unknown-block into menu visual

Report: `reports/2026-09-16_merge-unknown-block-into-menu-visual.md`. Merge `d3801a1`.

```text
npm test -- tests/unknown-block-load.test.ts tests/block-registry.test.ts tests/game-menu-gui.test.ts tests/trade-gui.test.ts tests/server/game-menu.test.ts
```

Focused: **31/31 PASS** (unknown-block-load 2/2, block-registry 16/16, game-menu-gui 6/6, trade-gui 2/2, server/game-menu 5/5). Four typechecks, boundaries, and `build` PASS.

## 2026-09-16 Main Menu visual restyle

Report: `reports/2026-09-16_main-menu-visual.md`.

```text
npx vitest run tests/game-menu-gui.test.ts tests/trade-gui.test.ts tests/server/game-menu.test.ts tests/server/friends.test.ts tests/server/trade.test.ts tests/crafting-ui.test.ts tests/container-ui.test.ts --maxWorkers=2
```

Contracts: root HTML is a 4+3 icon grid with live `Баланс: … монет`; `closeButtonHtml()` remains the close control; server `menu` snapshots include `balance` / `balanceLabel` from `EconomyService`; inventory close CSS (X+E) is unchanged.

## 2026-09-16 Unknown block load compat

Report: `reports/2026-09-16_unknown-block-load-compat.md`.

```text
npx vitest run tests/block-registry.test.ts tests/unknown-block-load.test.ts --maxWorkers=2
```

Focused: block-registry 16/16, unknown-block-load 2/2. Related world/lighting 55/55. `test:server` **51 files / 497 PASS**. Four typechecks, boundaries, and `build` PASS.

## 2026-09-16 Main Menu + Friends + Trade

Report: `reports/2026-09-16_main-menu-friends-trade.md`.

```text
npx vitest run tests/server/friends.test.ts tests/server/trade.test.ts tests/server/homes.test.ts tests/server/game-menu.test.ts tests/game-menu-gui.test.ts tests/trade-gui.test.ts tests/clan-gui.test.ts tests/menu-model.test.ts --maxWorkers=2
```

Focused: friends 3/3, trade 5/5, homes 3/3, game-menu, game-menu-gui 5/5, trade-gui 2/2, clan-gui 7/7, menu-model 3/3, claim-anchor 8/8. `test:server` **51 files / 497 tests PASS**. Four typechecks, boundaries, and `build` PASS. Live browser Anarchy QA was not run in this cloud pass.

Contracts: friends teleport needs friendship + online + the friend's own permission; home names are unique per player in the menu path (`/sethome` still overwrites); claim rename rejects a duplicate and `/claim create` shares the cap of 4; trade rejects forged slot indexes, resets both Ready flags on any offer change, needs double Accept, and returns escrow on cancel / X / E / disconnect.

Canonical modules are `shared/gameMenu.ts`, `server/services/gameMenu.ts`, `src/ui/gameMenuGui.ts`. A parallel `shared/menu.ts` / `MenuService` / `menuGui.ts` from the same branch was dropped during merge so there is only one menu system.

## 2026-09-13 Crafting UI merged into main

Report: `reports/2026-09-13_crafting-ui-main-merge.md`. Merge commit `7e8b928`. No extra test run on the merge commit itself; feature-branch gates are in the crafting UI reports.

## 2026-09-13 Close X inner E

Report: `reports/2026-09-13_close-button-inner-e.md`.

```text
npx vitest run tests/crafting-ui.test.ts tests/container-ui.test.ts tests/gameplay-ui-entity-polish.test.ts --maxWorkers=2
```

Focused: crafting-ui 7/7, container-ui 22/22, gameplay-ui-entity-polish 27/27. `test:server` 46/47 files (tick-load-flight flake under load; isolated retry 3/3 PASS). Four typechecks, boundaries, and `build` PASS.

## 2026-09-13 Crafting UI UX patch

Report: `reports/2026-09-13_crafting-ui-ux.md`.

```text
npx vitest run tests/crafting-catalog.test.ts tests/crafting-once.test.ts tests/crafting-ui.test.ts tests/crafting.test.ts tests/container-ui.test.ts tests/ui-main-integration.test.ts tests/gameplay-ui-entity-polish.test.ts --maxWorkers=2
```

Focused: catalog 6/6 (craftable-first sort), once 8/8, ui 7/7, crafting 12/12, container-ui 22/22 (list geometry), ui-main-integration 5/5, gameplay-ui-entity-polish 27/27. `test:server` **47 files / 481 tests PASS**. Four typechecks, boundaries, and `build` PASS.

## 2026-09-12 Crafting UI overhaul

Report: `reports/2026-09-12_crafting-ui.md`.

```text
npx vitest run tests/crafting-catalog.test.ts tests/crafting-once.test.ts tests/crafting-ui.test.ts tests/crafting.test.ts tests/container-ui.test.ts tests/ui-main-integration.test.ts tests/server/craft-recipe.test.ts --maxWorkers=2
```

Focused: crafting-catalog 5/5, crafting-once 8/8, crafting-ui 7/7, crafting 12/12, container-ui 22/22, ui-main-integration 5/5, server craft-recipe 3/3. `test:server` **47 files / 481 tests PASS**. Four typechecks, boundaries, and `build` PASS.

## 2026-09-12 Chat fullscreen transparent

Report: `reports/2026-09-12_chat-fullscreen.md`.

```text
npx vitest run tests/chat-layout.test.ts tests/chat-channels.test.ts tests/chat-commands.test.ts tests/server/chat-channels.test.ts tests/server/chat-scroll.test.ts tests/ui-main-integration.test.ts --maxWorkers=2
```

Focused: chat-layout 10/10, chat-channels 6/6, chat-commands 10/10, server chat-channels 8/8, chat-scroll 3/3, ui-main-integration 5/5. `test:server` **46 files / 478 tests PASS**. Four typechecks, boundaries, and `build` PASS. Full `npm test`: 231/232 files, 2208/2213 tests PASS; 5 failures are known 5s timeouts in `tests/fire-contact-sunlight-minecart.test.ts` (not from chat).

## 2026-09-12 Chat layout top-left

Report: `reports/2026-09-12_chat-layout.md`.

```text
npx vitest run tests/chat-layout.test.ts tests/chat-channels.test.ts tests/chat-commands.test.ts tests/server/chat-channels.test.ts tests/server/chat-scroll.test.ts tests/ui-main-integration.test.ts --maxWorkers=2
```

Focused: chat-layout 8/8, chat-channels 6/6, chat-commands 10/10, server chat-channels 8/8, chat-scroll 3/3, ui-main-integration 5/5. `test:server` **46 files / 478 tests PASS**. Four typechecks, boundaries, and `build` PASS. Full `npm test`: 231/232 files, 2202/2207 tests PASS; 5 failures are known 5s timeouts in `tests/fire-contact-sunlight-minecart.test.ts` (not from chat).

## 2026-09-12 Chat channels

Report: `reports/2026-09-12_chat-channels.md`.

```text
npx vitest run tests/chat-channels.test.ts tests/chat-commands.test.ts tests/server/chat-channels.test.ts tests/server/chat-scroll.test.ts tests/server/clan-plugin.test.ts tests/ui-main-integration.test.ts --maxWorkers=2
```

Focused: chat-channels 6/6, chat-commands 10/10, server chat-channels 8/8, chat-scroll 3/3, ui-main-integration 5/5, clan-plugin 7/7. `test:server` **46 files / 478 tests PASS**. Four typechecks, boundaries, and `build` PASS. Full `npm test`: 230/231 files, 2198/2203 tests PASS; 5 failures are known 5s timeouts in `tests/fire-contact-sunlight-minecart.test.ts` (not from chat).

## 2026-09-12 Buyer System merged into main

Report: `reports/2026-09-12_buyer-system-main-merge.md`. Merge `--no-ff` `c4d0ca6`. Pre-merge gates: four typechecks, `test:server` 45/470, boundaries, build PASS.

## 2026-09-12 Buyer hologram editor

Report: `reports/2026-09-11_buyer-system.md`.

Buyer hologram settings use the shared hologram editor (`hologram_editor` / `hologram_update`). `holograms.create` does not grant edit on `buyer-<id>`.

```text
npx vitest run tests/server/buyer.test.ts tests/server/buyer-plugin.test.ts tests/buyer-gui.test.ts tests/server/hologram-editor.test.ts tests/hologram-style.test.ts tests/hologram-hit.test.ts tests/hologram-timer.test.ts tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/clan.test.ts tests/server/clan-plugin.test.ts tests/clan-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: buyer 17/17, buyer-plugin 6/6, buyer-gui 6/6, hologram-editor 9/9, hologram-style 8/8, hologram-hit 3/3, hologram-timer 10/10, auction 24/24, auction-plugin 9/9, auction-gui 6/6, clan 20/20, clan-plugin 7/7, clan-gui 7/7, economy 15/15. `test:server` **45 files / 470 tests PASS**. Four typechecks, boundaries, and `build` PASS.

## 2026-09-11 Buyer NPC system

Report: `reports/2026-09-11_buyer-system.md`.

```text
npx vitest run tests/server/buyer.test.ts tests/server/buyer-plugin.test.ts tests/buyer-gui.test.ts tests/server/permissions.test.ts tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/clan.test.ts tests/server/clan-plugin.test.ts tests/clan-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: buyer 15/15, buyer-plugin 5/5, buyer-gui 6/6, permissions 5/5, auction 24/24, auction-plugin 9/9, auction-gui 6/6, clan 20/20, clan-plugin 7/7, clan-gui 7/7, economy 15/15. `test:server` **45 files / 467 tests PASS**. Four typechecks, boundaries, and `build` PASS. Live Anarchy QA: `/buyer create Farmer`, admin GUI, Pumpkin 50, trade 32 → 1 600 MK, sell chat, hologram without HP.

## 2026-09-11 Clan system merged into main

Report: `reports/2026-09-11_clan-system-main-merge.md`. Merge `--no-ff` `ae904a3`. Pre-merge gates as below.

## 2026-09-11 Clan QA fixes

Report: `reports/2026-09-11_clan-qa-fixes.md`.

```text
npx vitest run tests/server/clan.test.ts tests/server/clan-plugin.test.ts tests/clan-gui.test.ts tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: clan 20/20, clan-plugin 7/7, clan-gui 7/7, auction 24/24, auction-plugin 9/9, auction-gui 6/6, economy 15/15. `test:server` **43 files / 447 tests PASS**. Four typechecks, boundaries, and `build` PASS.

## 2026-09-10 Clan system

Report: `reports/2026-09-10_clan-system.md`.

```text
npx vitest run tests/server/clan.test.ts tests/server/clan-plugin.test.ts tests/clan-gui.test.ts tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: clan 15/15, clan-plugin 5/5, clan-gui 6/6, auction 24/24, auction-plugin 9/9, auction-gui 6/6, economy 15/15. `test:server` **43 files / 440 tests PASS**. Four typechecks, boundaries, and `build` PASS. Live browser Anarchy QA was not run.

## 2026-09-10 Auction House tooltip type

Report: `reports/2026-09-10_auction-house-tooltip-type.md`.

```text
npx vitest run tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: auction 24/24, auction-plugin 9/9, auction-gui 6/6, economy 15/15. `test:server` 41 files / 420 tests PASS. Four typechecks, boundaries, and `build` PASS. Live browser Anarchy QA was not run.

## 2026-09-10 Auction House amount + claimable lots

Report: `reports/2026-09-10_auction-house-amount-claim.md`.

```text
npx vitest run tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: auction 23/23, auction-plugin 9/9, auction-gui 5/5, economy 15/15. `test:server` 41 files / 419 tests PASS. Four typechecks, boundaries, and `build` PASS. Live browser Anarchy QA was not run.

## 2026-09-10 Auction House UI polish

Report: `reports/2026-09-10_auction-house-ui.md`.

```text
npx vitest run tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/auction-gui.test.ts tests/server/economy.test.ts --maxWorkers=2
```

Focused: auction 21/21, auction-plugin 8/8, auction-gui 2/2, economy 15/15. `test:server` 41 files / 416 tests PASS. `typecheck` / `typecheck:client` / `typecheck:server` / `typecheck:sim` / `check:boundaries` / `build` PASS. Live browser Anarchy QA was not run.

## 2026-09-09 Auction House

Report: `reports/2026-09-09_auction-house.md`.

```text
npx vitest run tests/server/auction.test.ts tests/server/auction-plugin.test.ts tests/server/economy.test.ts tests/server/economy-plugin.test.ts tests/server/anarchy-plugins.test.ts tests/plugin-boundaries.test.ts --maxWorkers=2
```

Contracts: listing create/persist/expire/cancel/claim/relist; exact and partial stack extract; metadata preserved; price 10..100000000 integers only; 30 ACTIVE cap; cancelled frees a slot and expired does not count; buy withdraw/deposit via `settle` with `listingId` pairId; self-buy / sold / expired / full inventory / duplicate buy rejected; search case-insensitive; pagination clamps after last-item purchase; restart keeps SOLD listings and seller balance; GUI commands open inventory-style snapshots.

Focused run: auction 18/18, auction-plugin 5/5, economy 15/15, economy-plugin 10/10, anarchy-plugins 36/36, auto-mine 3/3, plugin-boundaries 4/4. `test:sim` 12 files / 65 tests PASS. `test:server` 41 files / 410 tests PASS. `typecheck` / `typecheck:client` / `typecheck:server` / `typecheck:sim` / `check:boundaries` / `build` PASS. Live browser Anarchy QA was not run.

## 2026-09-10 Economy plugin (Мегакоин)

Report: `reports/2026-09-10_economy-plugin.md`.

```text
npx vitest run tests/server/economy.test.ts tests/server/economy-plugin.test.ts tests/server/anarchy-plugins.test.ts tests/server/auto-mine.test.ts tests/plugin-boundaries.test.ts --maxWorkers=2
```

Contracts: new player 100; deposit/withdraw/transfer atomicity; overflow/negative/insufficient rejected; reset 100; persistence of balances+transactions; `/bal` `/pay` `/baltop` `/eco *`; natural Stone/Dirt/Sand/Gravel/Wood/Coal/Diamond reward; placed and TNT no reward; AutoMine diamond uses the same table; peaceful < hostile mob reward; duplicate mob/player death no double pay; PvP floor(10%) and 5-minute same-pair cooldown; offline `/pay`.

Focused run: economy 14/14, economy-plugin 10/10, anarchy-plugins 36/36, auto-mine 3/3, plugin-boundaries 4/4. `test:sim` 12/65. `test:server` 39 files / 386 tests PASS. `typecheck` / `typecheck:server` / `typecheck:sim` / `check:boundaries` / `build` PASS. Live browser Anarchy QA was not run.

## 2026-09-10 Player layer z-fighting + current main integration

Report: `reports/2026-09-10_player-layer-zfighting-main-integration.md`.

`npm run assets:validate-player-skins` classified all **45 production skins** and accepted the four descriptor-marked translucent outers while keeping intermediate alpha found only in unused atlas pixels from changing the runtime policy.

Focused renderer gate: **13 files / 75 tests PASS**. It covers opaque base, binary outer, runtime custom translucent descriptor, unique Classic/Slim `0..5` and `10..15` ranks, independent `0/-1/-2` polygon bias, layer toggles, appearance/handle lifecycle, invisibility, all armor materials, first-person, selector and previews. New-main regression gate: **30 files / 314 tests PASS**, including bow release/timeline, melee rewind, networking queues, plugins/AutoMine, holograms, world sounds, online death/respawn and appearance sync.

Static/package gates: all four typechecks, `check:boundaries`, production `build`, `check:size`, `check:archive`, conflict-marker scan and `git diff --check` PASS. `test:sim`: **12 files / 65 tests PASS**. Archive remains **4.14 MiB / 353 files**.

Full `npm test -- --maxWorkers=2`: **212/216 files, 2024/2040 tests PASS**, plus one worker RPC timeout. Compared with the exact source-main baseline (**2016/2033**, 17 failures), the feature adds seven passing skin tests and introduces no new failure class. Current failures are the unchanged `minecraft-reference-extractor` parse suite, two `worldgen-terrain` 5 s timeouts, 13 load-sensitive `fire-contact-sunlight-minecart` timeouts and one `tick-load-flight` `<80 ms` miss (samples 118–128 ms). None of those files changed; no timeout or threshold was relaxed.

## 2026-09-09 Fully ordered translucent skin parts

Report: `reports/2026-09-09_fully-ordered-translucent-skin-parts.md`.

Focused gate is the same eight player/skin/armor/appearance/preview/network files below, now **50/50 PASS**. Added invariants: Classic, Slim and production-translucent outer each have six unique orders; exact ranks are body `0`, head `1`, right leg `2`, left leg `3`, right arm `4`, left arm `5`; base `0..5`, outer `10..15`; no head/body, right arm/leg or left arm/leg tie. The `max outer < armor base` assertion is explicitly only a numeric namespace invariant because opaque and transparent objects use separate Three.js queues. Depth bias is independently capped at `0/1/2`.

A custom descriptor registered through `MinecraftSkinRegistry.registerValidated(..., 64, 64)` returns `SkinTextureHandle.outerLayerAlpha='translucent'` and makes every world outer material transparent while base stays opaque. This proves runtime registry metadata, not the global built-in map, owns the renderer policy.

Manual Chromium `/?qaPlayer=1`: `5bc8ad7edfb7ee86` covered walk/sprint/jump/sneak/attack/bow, camera orbit `-180..180` in 60° steps, distance `2.0/4.2/8.0`, head yaw ±120°, pitch ±80°, and none/Iron/Diamond/Ruby/Titanium/Leather/mixed armor. `00f6338deb336a6e`, `0f15ad5e5c148f40`, `55264c2ebdb9ed9d` were rotated during walk/attack/bow. Neck, shoulders, hip, pants and boots seams stayed stable; warn/error console empty.

## 2026-09-09 Player skin layer depth stability

Report: `reports/2026-09-09_player-skin-layer-zfighting.md`.

```text
npm run assets:validate-player-skins
npm test -- tests/player-skins.test.ts tests/player-skin-assets.test.mjs tests/player-armor-visual.test.ts tests/player-skin-selector.test.ts tests/player-visual-animation.test.ts tests/player-armor-network.test.ts tests/player-nameplate.test.ts tests/remote-player-view.test.ts
npm run typecheck
npm run typecheck:sim
npm run typecheck:client
npm run typecheck:server
npm run check:boundaries
npm run build
git diff --check
```

Focused result after the follow-up: **8 files / 50 tests PASS**. Contracts cover entity-owned base/outer materials over one texture, binary/translucent outer policy, unique `0..5` / `10..15` numeric namespaces, separate outer depth bias, Classic/Slim, six layer toggles, appearance swap/ref release/material reuse, first-person separation, invisibility, all armor materials and mixed/leather composition. Alpha scanner classifies all 45 production PNGs and fails on metadata drift. Four typechecks, boundaries and production build pass.

Full `npm test`: **188/201 files, 1903/1933 tests PASS**. The 30 failures are outside player rendering: CPU-heavy worldgen/fluid/fire/minecart/server tests exceeded existing time/performance budgets under the full parallel run, and `minecraft-reference-extractor.test.mjs` retains its independent parse failure. All changed/related suites pass.

Manual in-app Chromium `/?qaPlayer=1`: seven Classic/Slim and binary/translucent skins across no armor, full Iron/Diamond/Ruby/Titanium/Leather and mixed armor; front/back/oblique rotation; idle/walk/sprint/sneak/jump/attack/bow; each of the six outer toggles; invisibility and first person. Main-menu and selector previews sampled continuous 360° rotation, including `5bc8ad7edfb7ee86` with 1488 used outer intermediate-alpha pixels. No camera-dependent flicker observed; warn/error console empty.

## 2026-09-10 Bow PvP + current main integration

Report: `reports/2026-09-10_bow-pvp-main-integration.md`.

Targeted semantic gate: **28 files / 259 tests PASS**. It covers release after sent `N/use=true` → future boundary `N+1`, release after sent `N/use=false` → current boundary `N`, deterministic 20-phase 180 FPS simulation, pending wait, one projectile/one ammo, frozen draw, captured aim, receive-time rewind, historical AABB catch-up, melee sequencing, Claims/damage/FireArrow, main spatial sounds, AutoMine, holograms, death/respawn and appearance/nameplates.

Static/package gates: `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, production `build`, `check:size`, `check:archive` and conflict-marker/diff checks PASS. `test:sim`: **12 files / 65 tests PASS**. Archive: **4.14 MiB / 353 files**.

Full `npm test -- --maxWorkers=2`: **212/216 files, 2016/2033 tests PASS**. Four known baseline files remain red: `minecraft-reference-extractor` parse failure; two `worldgen-terrain` 5 s timeouts; load-sensitive `fire-contact-sunlight-minecart` timeouts; `tick-load-flight` max 102–150 ms vs `<80`. The latter three were rerun alone and reproduced. No timeout or performance threshold was changed. All bow/main conflict-zone and newly merged main tests pass.

## 2026-09-09 Bow release actual input boundary

Report: `reports/2026-09-09_bow-release-input-boundary.md`.

Обязательные contracts: release после sent `N/use=true` выбирает `N+1` и приходит на server раньше input; pending разрешается после `N+1/use=false` с одним spawn/ammo. Если `N/use=false` уже отправлен, action выбирает N. Deterministic 20-phase simulation для 20 TPS input / 180 FPS render обязана дать 20/20 server spawns с authoritative draw ticks. `captureBowRelease` принимает explicit boundary seq, не мутирует input seq и сохраняет captured aim/renderTick.

Manual browser gate: сначала 20 fully charged air shots, затем 20 коротких releases; только после 20/20 переходить к standing/moving/lead target. F3 обязан показывать `wire`, `use`, `chosen`, `mode`. In-app browser без pointer lock и раздельного right-button down/up не может подтвердить hold/release; такой прогон нельзя записывать как PASS.

## 2026-09-09 Bow PvP client timeline

Report: `reports/2026-09-09_bow-pvp-client-timeline.md`.

Focused contracts: direct/median rendered timeline selection without re-sampling; finite wire parsing; exact post-physics boundary origin plus captured fast aim; action before/after boundary; render-frame release between input ticks; four-command backlog with frozen draw and step catch-up; slot mismatch/switch; duplicate one-projectile/one-ammo; five-tick receive window; eight-tick pending timeout; owner exclusion. Mathematical projectile tests prove current-AABB miss versus historical-AABB hit and a lead shot whose release ray has no target. Existing arrow block/embed/pickup/FireArrow/mob/minecart/cobweb/water, combat, prediction, networking and Claims projectile PvP suites remain required.

Automated validation for this pass is recorded in the report. Manual two-client QA is not claimed: stationary, strafe/sprint, moving/jumping shooter, lead at 5–10 and 15–25 blocks, direction reversal, wall and FireArrow remain owner acceptance scenarios at 0/50/100/150 ms simulated latency where available.

## 2026-09-09 Melee PvP receive-time rewind

Report: `reports/2026-09-09_melee-pvp-receive-time-rewind.md`.

```text
npx vitest run \
  tests/melee-action-intent.test.ts \
  tests/remote-action-presentation.test.ts \
  tests/combat-pose-history.test.ts \
  tests/server/melee-lag-compensation.test.ts \
  --maxWorkers=2
```

Contracts: receive-time-valid target rewind remains valid while the attack waits for its exact attacker command boundary; a moving target uses the frozen server historical AABB, not its current AABB. Future/older-than-five target ticks are rejected at packet receipt. Pending lifetime is independently bounded at eight ticks, duplicate `actionSeq` cannot damage twice, and a second valid ray hit during HurtResistance is `immune` rather than `miss`/`stale`. Diagnostics expose `receivedServerTick` and `pendingTicks`.

Results: focused 27/27; broad melee/network/prediction/claims 362/362; additional filename-audit network/claim files 28/28; six general suites containing melee contracts 82/82. Total targeted audit: 38 unique files, 499/499 tests PASS. `test:sim` 42/42 PASS. `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, import boundaries and production build PASS. No bow behavior is part of this pass.

## 2026-09-08 Melee PvP client timeline

Report: `reports/2026-09-08_melee-pvp-client-timeline.md`.

```text
npx vitest run \
  tests/melee-action-intent.test.ts \
  tests/remote-action-presentation.test.ts \
  tests/combat-pose-history.test.ts \
  tests/server/melee-lag-compensation.test.ts \
  --maxWorkers=2
```

Contracts: production LMB uses sequenced `action(kind=attack)`; target hint is the exact delayed render sample rather than the newest snapshot; attack waits for an exact authoritative command-boundary; target rewind accepts at most 5 ticks and rejects stale/future data. Server ray/AABB, 3-block reach and current voxel LOS stay authoritative. A missed hinted player never falls through to another player. Duplicate, hurt immunity, attacker/victim claim cancellation, mob, minecart and air-swing behavior are covered.

Results: focused 24/24; adjacent combat/network/action/interpolation/prediction 309/309; `plugin-platform` + server melee rerun 27/27; `test:sim` 42/42; `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, boundaries and production build PASS. The full default-timeout run reached 1907/1924 before its one discovered compatibility failure was fixed and rerun. Remaining unrelated baseline classes were reproduced separately: two `worldgen-terrain` 5s timeouts, `fire-contact-sunlight-minecart` 5s timeouts, `tick-load-flight` max 103–110 ms vs <80 ms, and the unchanged `minecraft-reference-extractor` parse error. No timeout or threshold was relaxed.

## 2026-09-09 AutoMine plugin

Report: `reports/2026-09-09_automine-plugin.md`.

```text
npx vitest run \
  tests/server/auto-mine-core.test.ts \
  tests/server/auto-mine.test.ts \
  tests/server/anarchy-plugins.test.ts \
  tests/plugin-boundaries.test.ts \
  --maxWorkers=2
```

Contracts: inclusive cuboid from reversed corners; wand first/second click; name validation; 12-type weights sum 100% with Obsidian=Coal and Titanium rarest; deterministic cumulative selector; batched `applyBlockBatch`; reset replaces the volume; inside/edge evacuate with yaw/pitch, outside and other-world skipped; no overlapping reset; overdue restart runs one reset; `/automine` commands + `automine.manage`; delete restores original voxels.

## 2026-09-09 Hologram close-up text quality

Report: `reports/2026-09-09_hologram-text-quality.md`.

```text
npx vitest run tests/hologram-timer.test.ts tests/hologram-style.test.ts tests/hologram-hit.test.ts --maxWorkers=2
```

Contracts: physical canvas > logical; scale clamped 2–4; world-space sprite size unchanged; one CanvasTexture per hologram; magFilter linear (not nearest); timer still has no tick packets.

## 2026-09-09 Hologram background, fixed orientation, timer

Report: `reports/2026-09-09_hologram-bg-timer.md`.

```text
npx vitest run \
  tests/hologram-style.test.ts \
  tests/hologram-hit.test.ts \
  tests/hologram-timer.test.ts \
  tests/server/hologram-editor.test.ts \
  tests/server/anarchy-plugins.test.ts \
  --maxWorkers=2
```

Contracts: legacy background on + billboard + kind=normal; background size independent of text size; disabled background omitted from AABB; fixed yaw persists; timer remaining shared for join-mid-cycle; no hologram packets per tick; `/hologram reset` broadcasts; reset of a normal hologram returns «Эта голограмма не является таймером.»; `hologram_update` still drops yaw/timerStartedAt.

## 2026-09-09 Hologram in-game editor

Report: `reports/2026-09-09_hologram-editor.md`.

```text
npx vitest run \
  tests/hologram-style.test.ts \
  tests/hologram-hit.test.ts \
  tests/server/hologram-editor.test.ts \
  tests/server/anarchy-plugins.test.ts \
  --maxWorkers=2
```

Contracts: old records default to `sans`/`bold`/`size=1`; unknown font and out-of-range size rejected; `hologram_update` drops position/owner/id; RMB hologram AABB wins over a farther block; permission denied uses `You do not have permission.`; Save persists and broadcasts; Cancel does not write.

## 2026-09-09 Death scatter 3× + spatial world_sound

Report: `reports/2026-09-09_death-scatter-world-sound.md`.

```text
npx vitest run \
  tests/random-source.test.ts \
  tests/world-sound-events.test.ts \
  tests/server/world-sound-events.test.ts \
  tests/server/online-gameplay-polish.test.ts \
  --maxWorkers=2
```

Contracts: death origin ±0.75 / horizontal velocity ±2.1 / `vy=2.2`; movement/jump/charge do not emit `bow.shoot`; one successful release emits once; distant clients do not receive `bow.shoot` or `item.pickup`; spawn/teleport/despawn do not emit pickup; confirmed collect emits once.

## 2026-09-08 Online/Anarchy gameplay polish

Report: `reports/2026-09-08_online-gameplay-polish.md`.

```text
npx vitest run \
  tests/online-gameplay-polish.test.ts \
  tests/server/online-gameplay-polish.test.ts \
  tests/random-source.test.ts \
  tests/server/anarchy-gameplay.test.ts \
  --maxWorkers=2
```

Contracts: `syncNetworkFire` drives `isOnFire`; death loot scatters with unique xz and non-zero horizontal velocity inside ~1.2 blocks, no second drop on a second `respawnIfDead`; explicit `respawn` revives and a second request is rejected; `{ type: 'respawn' }` and `{ type: 'world_sound' }` parse; explosion emit is catalog id only; recipe with zero ingredients ghosts missing cells and server result-click does not grant sticks; recipe with planks still crafts. `test:sim` includes `dropScatterOrigin`.

## 2026-09-08 Player skin selector, appearance sync, nameplates

Report: `reports/2026-09-08_player-skin-selector-sync.md`.

```text
npx vitest run \
  tests/player-skin-selector.test.ts \
  tests/player-appearance-network.test.ts \
  tests/player-nameplate.test.ts \
  tests/player-skins.test.ts \
  tests/player-skin-assets.test.mjs \
  tests/remote-player-view.test.ts \
  tests/ui-main-integration.test.ts \
  tests/server/player-appearance.test.ts \
  --maxWorkers=2
```

Contracts: selector sees 45 production skins; preview/cancel/confirm; `Game.setPlayerAppearance` is the apply path; join/welcome/`player_appearance` carry `{ skinId, model, layers }` only; invalid skinId rejected; PNG/base64 never on the wire; reconnect and server restart restore appearance from `players.json`; remote nameplate shows nickname + ❤ HP from authoritative snapshots; interpolation follows `RemotePlayerView`; local player has no nameplate.

## 2026-09-08 Placed TNT fall distance (minecart uncapped)

Report: `reports/2026-09-08_tnt-placed-fall-distance.md`.

```text
npx vitest run \
  tests/tnt-placed-fall.test.ts \
  tests/tnt-minecart.test.ts \
  tests/server/tnt-minecart.test.ts \
  tests/redstone.test.ts \
  tests/lighting-physics-interaction.test.ts \
  --maxWorkers=2
```

Contracts: `primeTnt` sets `launchOriginY`/`maxFallBlocks`; ordinary air-explodes ~20, powerful/destructive ~30, from primed Y not world Y=20/30; closer floor explodes on collision. `launchMinecartTnt` omits those fields; after fire-arrow ignition a cart TNT does not start a 20-block downward flight. Fire arrow remains the only cart ignition; `tntBlockId` and chain type stay.

## 2026-09-08 TNT minecart fall distance

Report: `reports/2026-09-08_tnt-minecart-fall-distance.md`.

```text
npx vitest run \
  tests/tnt-minecart.test.ts \
  tests/server/tnt-minecart.test.ts \
  --maxWorkers=2
```

Contracts: fall is `startY - currentY` from eject, not world Y=20/30 and not fuse time. Ordinary air-explodes ~20; powerful and destructive ~30 (not 20). A floor closer than the cap explodes on collision. A rail on a support block over a void still reaches ~20 (does not hop-explode on the support). Default 4s fuse does not fire first. `blockId` is kept.

## 2026-09-08 TNT in minecart online

Report: `reports/2026-09-08_tnt-minecart-online.md`.

```text
npx vitest run \
  tests/tnt-minecart.test.ts \
  tests/server/tnt-minecart.test.ts \
  tests/use-interaction.test.ts \
  --maxWorkers=2
```

Isolated TNT-routing describes in `tests/fire-contact-sunlight-minecart.test.ts` also cover flint-none and fire-arrow eject. The full fire-contact file often hits Vitest's 5s timeout under load (pre-existing derail/sunlight class).

Contracts: all three TNT types store `tntBlockId` and show cargo from a live snapshot without respawn; late joiner sees `tnt_powerful`; fire arrow ejects primed TNT of that type (hop `vy=4`, 4s fuse, no 20/30 fall cap); ordinary arrow and flint do not ignite cart cargo; fire-arrow ignition works inside a foreign iron block-claim; chain keeps `blockId`; off-rail push is 50% of `MINECART_PUSH_GAIN`.

## 2026-09-08 Anarchy TNT types

Report: `reports/2026-09-08_anarchy-tnt-types.md`.

```text
npx vitest run \
  tests/tnt-profiles.test.ts \
  tests/tnt-textures.test.mjs \
  tests/server/tnt-types.test.ts \
  tests/server/claim-anchor-blocks.test.ts \
  tests/crafting.test.ts \
  tests/block-registry.test.ts \
  tests/redstone.test.ts \
  tests/explosion-performance.test.ts \
  --maxWorkers=2
```

Contracts: ordinary TNT never breaks iron/gold/diamond anchors; powerful/destructive do and `blockBroken` deletes that block-claim; no TNT type destroys regular `/claim` voxels; obsidian is a spatial shield for ordinary/powerful and is breakable for destructive; powerful radius ~6; destructive radius = ordinary 4; chain preserves the second TNT's profile; shapeless powerful and shaped destructive recipes; textures recolor only the red TNT body; primed mesh/pulse reused.

## 2026-09-07 Claim-anchor blocks

Report: `reports/2026-09-07_claim-anchor-blocks.md`.

```text
npx vitest run \
  tests/server/claim-anchors.test.ts \
  tests/server/claim-anchor-blocks.test.ts \
  tests/server/claims.test.ts \
  tests/server/anarchy-plugins.test.ts \
  tests/crafting.test.ts \
  tests/block-registry.test.ts \
  tests/claim-anchor-textures.test.mjs \
  --maxWorkers=2
```

Contracts: iron/gold/diamond radii 10/20/30; block-claim ∩ block-claim always denied; regular `/claim create` overlap unchanged; per-owner `"1"`, `"2"` without reuse; `Claim.anchor` optional; break of the stored cell deletes that claim only; TNT/`ExplosionQueue` destroy of the stored cell deletes that claim, nearby miss does not.

## 2026-09-08 Claim-anchor explosion cleanup

Report: `reports/2026-09-08_claim-anchor-explosion.md`.

```text
npx vitest run \
  tests/server/claim-anchors.test.ts \
  tests/server/claim-anchor-blocks.test.ts \
  tests/server/claims.test.ts \
  tests/server/anarchy-plugins.test.ts \
  tests/server/plugin-platform.test.ts \
  --maxWorkers=2
```

Contracts: primed TNT / `ExplosionQueue.process` emits `blockBroken` without `playerId` for destroyed voxels; Claims deletes only the claim whose stored `anchor` coords match; owner `tryBreak` of an surviving gold/diamond anchor still deletes that claim.

## 2026-09-08 Claim-anchor boundary UX

Report: `reports/2026-09-08_claim-anchor-boundary-ux.md`.

```text
npx vitest run \
  tests/server/claim-anchor-blocks.test.ts \
  tests/server/anarchy-plugins.test.ts \
  --maxWorkers=2
```

Contracts: successful iron/gold/diamond place unicasts `claim_boundary` for that claim's stored volume; overlap deny unicasts existing overlapping block-claim AABBs (not the attempted radius); regular denied place/break still uses `protectionSources` + the same packet.

## 2026-09-08 Claim-anchor cubic volume

Report: `reports/2026-09-08_claim-anchor-cube-bounds.md`.

```text
npx vitest run \
  tests/server/claim-anchors.test.ts \
  tests/server/claim-anchor-blocks.test.ts \
  tests/claim-boundary.test.ts \
  tests/claim-boundary-runtime.test.ts \
  tests/server/anarchy-plugins.test.ts \
  tests/server/claims.test.ts \
  --maxWorkers=2
```

Contracts: iron/gold/diamond `Claim.volume` is ±10/±20/±30 on X, Y and Z; load rebuilds volume from `anchor`; `ClaimBoundaryNetwork` → `encodeMessage` → `parseServerMessage` → `ClaimBoundaryRenderer.show` keeps the mesh until the 10s expiry; vertical spacing 20 overlaps, 21 does not.

## 2026-09-07 Portal Chest texture polish

Report: `reports/2026-09-07_portal-chest-texture.md`.

```text
npx vitest run tests/portal-chest-texture.test.mjs tests/portal-chest.test.ts tests/chest-model.test.ts --maxWorkers=2
```

Contracts: `portal.png` stays 128×128; latch 12×10 gold/lime hex unchanged; lid/body have purple+teal accents; `normal.png` wooden latch is not gold.

## 2026-09-07 Portal Chest

Report: `reports/2026-09-07_portal-chest.md`.

```text
npx vitest run \
  tests/portal-chest.test.ts \
  tests/server/portal-chest.test.ts \
  tests/crafting.test.ts \
  tests/online-container-sync.test.ts \
  tests/chest-model.test.ts \
  tests/special-preview-contract.test.ts \
  tests/gameplay-modal.test.ts \
  tests/placement-support.test.ts \
  tests/audio-sfx.test.ts \
  tests/server/anarchy-chest-sync.test.ts \
  --maxWorkers=2
npm run typecheck && npm run typecheck:client && npm run typecheck:server && npm run typecheck:sim
npm run check:boundaries
npm run test:sim && npm run test:server -- --maxWorkers=2
npm run build
```

Contracts: distinct `portal_chest` id; recipe redstone/chest/obsidian×3; 27 personal slots keyed by player id; not written to `VoxelWorld.chests`; two players do not share; persist across restart; break/replace keeps store; claims place/break still cancel; ordinary chest still shared.

## 2026-09-07 PR #64 onto current main (PR #65)

Report: `reports/2026-09-07_pr64-onto-pr65-main.md`.

```text
npx vitest run \
  tests/player-visual-animation.test.ts \
  tests/player-skins.test.ts \
  tests/remote-action-presentation.test.ts \
  tests/remote-player-view.test.ts \
  tests/server/remote-presentation.test.ts \
  tests/fire-overlay-hurt.test.ts \
  tests/item-rendering.test.ts \
  tests/online-consumable-use.test.ts \
  tests/player-physics.test.ts \
  tests/claim-boundary.test.ts \
  tests/server/claims.test.ts \
  tests/server/player-actions.test.ts \
  tests/redstone.test.ts \
  --maxWorkers=2
npm run typecheck && npm run typecheck:client && npm run typecheck:server && npm run typecheck:sim
npm run check:boundaries
npm run test:sim && npm run test:server -- --maxWorkers=2
npm run build
```

Contracts: no `heldItemEatPose` / `player-armor:*`; sneak hip XZ stable; HUD flash 0.28 vs model peak 1; air miss still increments `swingSeq`; PR #65 food/potion/cobweb/TNT/PvP/use-movement remain; claim wires 3px + depth.

## 2026-09-06 Player visual follow-up (no armor overlay / crouch hip / bright flash)


Report: `reports/2026-09-06_player-visual-followup.md`.

```text
npx vitest run \
  tests/player-visual-animation.test.ts \
  tests/player-skins.test.ts \
  tests/remote-action-presentation.test.ts \
  tests/remote-player-view.test.ts \
  tests/server/remote-presentation.test.ts \
  tests/fire-overlay-hurt.test.ts \
  tests/item-rendering.test.ts
npm run typecheck && npm run typecheck:client && npm run typecheck:server && npm run typecheck:sim
npm run test:sim && npm run test:server
npm run build
```

Contracts: no `player-armor:*` meshes; sneak `bodyZOffset === 0` and hip/feet world XZ unchanged; head Y still drops from pitch; eat bobble follows `foodUseProgress` and clears at 0; HUD flash alpha stays 0.28 while model intensity peaks at 1; server still publishes `presentation.armor` / `hurtSeq`; air `attack()` still increments `swingSeq`.

## 2026-09-06 Armor overlay / crouch hierarchy / air swing / MP hurt flash

Report: `reports/2026-09-06_armor-crouch-swing-flash.md`. Overlay renderer later removed; see follow-up above.

## 2026-09-06 Integrate remote actions into plugin/mining line

Merge `codex/remote-action-presentation-v2` into `cursor/claim-boundary-depth-3f93` (branch `cursor/integrate-remote-actions-3f93`). Report: `reports/2026-09-06_integrate-remote-actions.md`.

Directed (mining + claims + presentation + Anarchy):

```text
npx vitest run \
  tests/server/mining-lifecycle.test.ts \
  tests/server/mining-lock.test.ts \
  tests/server/oak-planks-mining.test.ts \
  tests/online-mining.test.ts \
  tests/oak-planks-mining-pipeline.test.ts \
  tests/mining.test.ts \
  tests/claim-boundary.test.ts \
  tests/server/claims.test.ts \
  tests/remote-action-presentation.test.ts \
  tests/remote-breaking-overlays.test.ts \
  tests/server/remote-presentation.test.ts \
  tests/server/anarchy-server.test.ts \
  --maxWorkers=2
```

Also: `typecheck`, `typecheck:client`, `typecheck:server`, `typecheck:sim`, `test:sim`, `test:server`, `build`, `check:boundaries`. Do not weaken VM-flake thresholds.

## 2026-09-05 Remote action presentation v2

Focused: `npx vitest run tests/remote-action-presentation.test.ts tests/remote-breaking-overlays.test.ts tests/server/remote-presentation.test.ts tests/server/anarchy-server.test.ts --maxWorkers=2`.

Покрытие: initial state до spatial samples; mining/bow/food/blocking/held item → existing visual API; event dedupe и late ticks; stages 0..9, max same-target, local arbitration, geometry reuse и disposal; abort/finish/switch, world replacement, stale/unload/disconnect/session cleanup; server formula, inventory authority, validation/plugin rejection, bow outcome, death/resume. Wire test подключает второй WS client во время копания и проверяет welcome, player_state, duplicate attack, abort и player_left.

Manual gate остаётся отдельным: A observes B mining with a pickaxe, all crack stages, abort/target switch/finish, movement while mining, bow draw/release и disconnect. Фактические browser наблюдения и baseline/full-suite comparison — в `reports/2026-09-06_remote-action-presentation-v2.md`.

## 2026-09-04 Farming V1 + Networking V2 union

Report: `reports/2026-09-04_farming-networking-v2-union.md`.

- Protocol 3 + FIFO + prediction + serverTick remote samples + Farming IDs 150–157 + `hydrated`/`age`.
- Directed: `tests/farming-networking-v2-integration.test.ts` plus existing V2/Farming suites.

## 2026-09-04 Farming V1

Report: `reports/2026-09-04_farming-core.md`. Baseline/integration main: `4d803e5de22e551e3f71941c0abb03c91e78cf4c`.

- Core Farming files (`farming`, complete rules, performance, rendering, server authority) — **35/35 passed**. The wider interaction/save/network/render regression gate — **30 files / 267 tests passed**.
- `npm run test:sim -- --testTimeout=15000 --silent` — **9 files / 42 tests passed**.
- `npm run test:server -- --testTimeout=15000 --silent` — **6 files / 78 tests passed**.
- `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `smoke:sim`, `smoke:server` — PASS.
- `npm run benchmark:farming`: 1024 indexed/visited in **6.066 ms**, 4096 in **13.908 ms**; no state/fruit writes in the dry benchmark fixture and no per-position timer.
- `build`, `check:size`, `check:archive` — PASS at **3.91 MiB / 326 files**. The source/public/dist audit verified 43 required assets (129 exact-case PNG copies), all 32×32 with identical SHA-256.
- Exact-main full suite (`4d803e5`, same command/environment): **113/122 files and 1253/1267 tests passed; 14 tests plus one parse-suite failed; 2 RPC errors**. Farming: **121/127 files and 1291/1303 tests passed; 12 tests plus one parse-suite failed; 2 RPC errors**. All 36 added tests passed and Farming introduced no failure class; its failures are a strict subset of the established main reference-parser and CPU-sensitive lighting/worldgen/fire/minecart/streaming classes.
- Actual in-app WebGL `?qaFarming=1`: dry/wet farmland, water channels, Wheat ages 0–7, Carrot/Potato stage mapping, attached Melon/Pumpkin stems, both fruits, five hoes, Bone Meal, seeds/foods rendered without missing textures. Manual native SP/two-client interaction remains owner QA.## 2026-09-04 Online networking v2

Report: `reports/2026-09-04_online-networking-v2.md`.

```text
npx vitest run \
  tests/player-command-queue.test.ts \
  tests/block-action-intent.test.ts \
  tests/bow-release-intent.test.ts \
  tests/online-networking-v2-contract.test.ts \
  tests/local-player-prediction.test.ts \
  tests/prediction-timeline.test.ts \
  tests/checkpoint-extra-source.test.ts \
  tests/local-motion-pipeline.test.ts \
  tests/server/client-server-lockstep.test.ts \
  tests/server/anarchy-server.test.ts \
  tests/remote-player-interpolation.test.ts \
  tests/hidden-tab-motion.test.ts
```

Contracts: FIFO applies one queued command per physics tick; sticky last when empty; `history[ackCommandSeq]` accept does not mutate live pose; catch-up of extra sticky ticks is a classified correction; client target A vs server ray B never becomes B; bow release aim is captured and later yaw is ignored; remote samples stay on `serverTick`; protocol 1 join is rejected.

Manual two-client: see the report checklist. Client and server must both be protocol 2.

## 2026-09-04 Local interaction aim

Report: `reports/2026-09-04_local-aim-desync.md`.

```text
npx vitest run tests/local-aim.test.ts tests/player-main-integration.test.ts tests/camera-look.test.ts tests/use-interaction.test.ts
```

Contracts: when `PlayerController` look is still the last tick and `InputManager` look has moved, the live-aim raycast hits the camera block (not the stale tick block); selection and action share origin/direction; bow direction matches `viewDirectionFromLook(live yaw/pitch)` and differs from stale `player.viewDirection()`; unchanged look matches the controller. Game targeting does not use `session.player.viewDirection()` or `camera.getWorldDirection`. Physics/TPS/remote interpolation unchanged. Manual: look between two logs — outline matches crosshair.

## 2026-09-03 Remote player interpolation

Report: `reports/2026-09-03_remote-player-interpolation.md`.

```text
npx vitest run tests/remote-player-interpolation.test.ts tests/remote-player-view.test.ts tests/remote-interp-diagnostics.test.ts tests/entity-snapshot-interpolation.test.ts
```

Contracts: perfect 20 Hz samples render two ticks behind latest; irregular arrival (50/90/35/75/45 ms) keeps monotonic server-tick motion and the same pose as even spacing at the same `renderTick`; batched snapshots do not snap to the newest pose; missing tick 102 lerps 101→103; duplicates/stale never rewind; 50 ms / 100 ms velocity extrapolation then hold the capped pose; one snapshot holds; yaw wraps shortest-path; booleans are not lerped; `?remoteDiag=1` formats HUD; PlayerVisual locomotion comes from interpolated velocity. Entity interpolation still uses arrival-time 80 ms and is uncoupled from remotes. Local prediction / PlayerController / server TPS unchanged.

Manual (two clients): `http://localhost:4173/?remoteDiag=1` on observer. See checklist in the report.

## 2026-09-03 Online Creative Flight permission

Report: `reports/2026-09-03_online-creative-flight-permission.md`. PR #37.

```text
npx vitest run tests/online-creative-flight-prediction.test.ts tests/creative-flight.test.ts tests/local-player-prediction.test.ts tests/correction-diag-dump.test.ts tests/player-main-integration.test.ts tests/server/client-server-lockstep.test.ts tests/hidden-tab-motion.test.ts
```

Contracts: unsynced Online `predictLocalMove` with `creativeFlightAllowed=false` falls while server hover stays `vy=0 fly=true`; scratch without permission clears `isFlying`; scratch/copy from live or snapshot `gamemode=creative` keeps hover; SP vs Online hover 200 ticks `corr=0`; flight forward / SHIFT / reconnect / alt-tab accept; survival walk/jump do not fly. `tickOnline` sets permission **before** `predictLocalMove`. `applyLocalPlayerSnapshot` sets it **before** reconcile. No physics/tolerance/timeline change. Manual: Creative Online, fly, release keys 10 s — no Y oscillation, `corr/s=0`.

## 2026-09-03 Checkpoint extra source

Report: `reports/2026-09-03_checkpoint-extra-source.md`. PR #37.

```text
npx vitest run tests/checkpoint-extra-source.test.ts tests/correction-diag-dump.test.ts tests/local-player-prediction.test.ts tests/server/client-server-lockstep.test.ts
```

Contracts: `simulationTicksFromServerTick(13771, 13774, 1)===3`; old extra formula `max(0,1-3)===0`; pending overwrite 2 + lastStateTick-on-receive → tickGap=1 extra=3 extra===simTicks; mixed seqs 3-tick replay corrects xz; hover leftover vy extra=3 vs 1 server tick corrects y. Dump prints APPLIED INPUT TIMELINE and `extra is NOT max(0, physicsTicks-seqGap)`. No physics/tolerance change. Manual: `?corrDiag=1`, paste extra=3 dump + hover `firstDiff=y`.

## 2026-09-03 Prediction checkpoint

Report: `reports/2026-09-03_prediction-checkpoint.md`. PR #37.

```text
npx vitest run tests/prediction-timeline.test.ts tests/local-player-prediction.test.ts tests/correction-diag-dump.test.ts tests/server/client-server-lockstep.test.ts tests/server-tick-clock.test.ts tests/hidden-tab-motion.test.ts tests/pred-isolation-matrix.test.ts tests/local-motion-pipeline.test.ts
```

Contracts: owner dump `seqGap=2 physicsTicks=1` → history would correct (~walkStep), checkpoint accepts; 1:1 and phase batches checkpoint corr=0; flight+SHIFT 2-vs-1 checkpoint corr=0; Anarchy lockstep 1:1 accepts on `checkpoint`; coalesce 2-vs-1 accepts; catch-up uses `simTicks` from `physicsTicks` or `serverTick` delta. No lerp / tolerance / FIFO / seqGap special cases. Manual QA: one tab, Normal Online ≈ `predNoState`, `corr/s=0` for walk/sprint/strafe/jump/flight/flight+SHIFT/stationary flight.

## 2026-09-03 One-correction diagnostic

Report: `reports/2026-09-03_one-correction-diag.md`. PR #37.

```text
npx vitest run tests/correction-diag-dump.test.ts tests/server/client-server-lockstep.test.ts tests/local-player-prediction.test.ts tests/move-sim-compare.test.ts tests/server-tick-clock.test.ts tests/hidden-tab-motion.test.ts
```

Contracts: extra-tick formula (`physicsTicks=1` → history[N]; `=2`/`seqGap=1` → +1 extra); dump contains SEQ/TIMING/PHYSICS/INPUT/POSE/DIFF/STATE/WORLD; PlayerController lockstep identical 1…20 including flight hover; WorldInstance 1:1 walk matches; 2-seq client vs 1 server tick dumps `firstDiff=z` ≈ walkStep; `tickCatchUp(2)` accepts only with `physicsTicks=2`. No physics/tolerance change. Manual QA: `?corrDiag=1`, one tab, paste `[corrDiag:first]`.

## 2026-09-03 Hidden-tab Page Visibility

Report: `reports/2026-09-03_hidden-tab-visibility.md`. PR #37.

```text
npx vitest run tests/hidden-tab-motion.test.ts tests/local-player-prediction.test.ts tests/fixed-step.test.ts tests/server-tick-clock.test.ts
```

Contracts: BACKGROUND skips client ticks; a 2 s frame delta is clamped to 4 catch-up ticks; legacy hide leaves pred/send at 0 while the server walks and duplicate-seq ignores the frozen pose (correction ~walk×hiddenSeconds); resume policy sends one idle, resets the clock, force-resyncs, and 5× walk plus flight+SHIFT stay at corr=0. Physics/tolerance/TPS unchanged. Manual QA: **one game tab**, hide 1–2 s, return.

## 2026-09-03 Session isolation + event-loop load

Report: `reports/2026-09-03_session-isolation-event-loop.md`. PR #37.

```text
npx vitest run tests/server/anarchy-server.test.ts tests/server/tick-load-flight.test.ts tests/session-fingerprint.test.ts tests/quiet-world.test.ts tests/longtask-monitor.test.ts tests/server-tick-clock.test.ts
```

Contracts: live resume kicks the old socket; stale `connectionId` cannot `applyInput` or `disconnect` the live player; snapshots go only to the new sink; `serializeChunkModifications` does not dump the whole world; `setView` into new columns stays under a 50 ms tick budget on the test map; `?quietWorld=1` caps rd=1. Physics/prediction/tolerance unchanged. Manual QA: **one browser tab**.

## 2026-09-03 Server tick clock and catch-up snapshots

Report: `reports/2026-09-03_server-tick-clock-corrections.md`. PR #37.

```text
npx vitest run tests/server-tick-clock.test.ts tests/local-player-prediction.test.ts tests/move-sim-compare.test.ts tests/server/anarchy-server.test.ts
```

Contracts: drift `setTimeout(tickMs-work)` is ~17 snapshots/s with ~20 physics ticks; absolute slots stay ~20/20; `tickCatchUp(2)` still one snapshot with `physicsTicks=2`; 2-tick catch-up pose corrects if compared as 1 tick and accepts with `physicsTicks=2`. No lerp/tolerance change.

## 2026-09-03 Incoming local `player_state` side effects

Report: `reports/2026-09-03_player-state-incoming-side-effects.md`. PR #37.

```text
npx vitest run tests/pred-isolation-flags.test.ts tests/pred-isolation-matrix.test.ts tests/local-player-prediction.test.ts tests/player-main-integration.test.ts
```

Contracts: matching xz/y ack does not write velocity/flying/onGround even if those disagree; `inspectPredictedPlayer` is a dry-run; `predStateObserve` implies noState; category skips parse in DEV; fly+SHIFT-style `vy` mismatch must not correct; xz mismatch still corrects; firstBadEvent includes `soft=`. Physics/remesh unchanged.

## 2026-09-03 Online network-path isolation

Report: `reports/2026-09-03_online-network-path-isolation.md`. PR #37.

```text
npx vitest run tests/pred-isolation-flags.test.ts tests/pred-isolation-matrix.test.ts tests/local-player-prediction.test.ts tests/local-motion-pipeline.test.ts tests/local-player-render-state.test.ts tests/urgent-block-mesh.test.ts
```

Contracts: DEV flags (`predNoNet` = send+state; independent `predNoState` / `predNoSend`; production ignores them); 4-mode walk matrix (lockstep accept never mutates; noState matches noNet; noSend duplicate idle snapshots do not rewind); accepted ack is a full-field no-op; firstBadEvent captures the first large online render jump. Physics/remesh unchanged.

## 2026-09-03 LocalPlayerRenderState

Report: `reports/2026-09-03_local-player-render-state.md`. PR #37.

```text
npx vitest run tests/local-player-render-state.test.ts tests/fixed-step.test.ts tests/local-motion-pipeline.test.ts tests/local-player-prediction.test.ts tests/urgent-block-mesh.test.ts
```

Contracts: 0/1/2/3-tick adjacent-pair timelines (2 ticks do not lerp back to S1); synthetic 20 TPS at 60/120/144/165 FPS has zero negative render deltas; SP, no-net prediction, and lockstep Online match at 155 FPS; physics `previousPosition` is not the render origin. DEV F3 `rΔ` / camera; `?predNoNet=1`.

## 2026-09-02 Fixed-step interpolation window

Report: `reports/2026-09-02_fixed-step-interpolation.md`. PR #37.

```text
npx vitest run tests/fixed-step.test.ts tests/local-motion-pipeline.test.ts tests/local-player-prediction.test.ts tests/urgent-block-mesh.test.ts
```

Contracts: leftover/dt against last-inner `previousPosition` hitch-steps one walk tick on a 2-tick frame; restoring origin keeps the render step small and the following 0-tick frame monotonic; SP and Online match on hitchy 60 Hz walk with `corr/s=0`; 1-tick restore is a no-op; ticks=0 does not rewrite previousPosition. Networking/prediction tests unchanged.

## 2026-09-02 Correction diagnosis + 20 TPS catch-up

Report: `reports/2026-09-02_online-correction-diagnosis.md`. PR #37.

```text
npx vitest run tests/move-sim-compare.test.ts tests/correction-diagnostics.test.ts tests/local-player-prediction.test.ts tests/local-motion-pipeline.test.ts tests/server/anarchy-server.test.ts tests/server/tick-latency.test.ts
```

Contracts: lockstep identical at 1/2/5/10/20; 2 client vs 1 server latest-input ≈ one walk step; 2=2 aligned; `tickCatchUp(2)` one snapshot; `/predsim`; FIFO/bow/prediction tests unchanged. DEV `?corrDiag=1`, `FC_DEBUG_SNAP=1`, `/predsim`.

## 2026-09-02 Remove Online movement FIFO

Report: `reports/2026-09-02_online-input-queue-revert.md`. PR #37.

```text
npx vitest run tests/local-player-prediction.test.ts tests/local-motion-pipeline.test.ts tests/player-main-integration.test.ts tests/urgent-block-mesh.test.ts tests/server/anarchy-server.test.ts
```

Contracts: latest-input burst (one physics step); 64 packets do not take 3.2 s; stop on latest idle; jump latch; creative flight/descend latest-input; bow press via `interact` is immediate; bow release on the next tick after `use:false`; matching ack still no-touch; urgent remesh unchanged. DEV `FC_DEBUG_BOW=1` / `?bowDiag=1`.

## 2026-09-02 Online local-motion pipeline (SP vs Online)

Report: `reports/2026-09-02_online-local-motion-pipeline.md`. PR #37.

```text
npx vitest run tests/local-player-prediction.test.ts tests/local-motion-pipeline.test.ts tests/player-main-integration.test.ts tests/urgent-block-mesh.test.ts tests/server/anarchy-server.test.ts
```

Contracts: SP and 1:1 online walk produce the same 60 fps render-step stats; 1:1 snapshots accept with `acceptMutated=false`; lastInput coalesce (10 Hz) documents lerp collapse; latest-input 20 Hz with phase offset does not backlog movement; small correction keeps `previousPosition`; urgent remesh unchanged. F3 `Motion` HUD; `?motionDiag=1` console trace. FIFO `inputQueue` was reverted — see the 2026-09-02 remove-FIFO section.

## 2026-09-02 Online Anarchy prediction-history jitter fix

Report: `reports/2026-09-02_online-prediction-jitter.md`. PR #37.

```text
npx vitest run tests/local-player-prediction.test.ts tests/player-main-integration.test.ts
```

Contracts: matching ack does not touch live pose/previousPosition; delayed snapshot does not jitter; duplicate inputSeq ignored; mismatch rewinds only seq > N; coalesced lastInput; walk/sprint/jump/fly/descend/strafe/snap/reconnect.

## 2026-09-02 Online Anarchy prediction + urgent remesh

Report: `reports/2026-09-02_online-prediction-remesh.md`. Branch: `cursor/online-prediction-remesh-86e1` from `origin/main` `4d803e5`.

Targeted:

```text
npx vitest run tests/local-player-prediction.test.ts tests/urgent-block-mesh.test.ts tests/player-main-integration.test.ts tests/authoritative-motion.test.ts tests/online-session-transition.test.ts tests/inactive-client-world-sync.test.ts tests/network-block-state-respawn.test.ts tests/server/tick-latency.test.ts
```

Contracts: prediction without snapshots; rewind+replay unacked seq; jump arc / landing; stale snapshot does not drop Y; ack does not re-jump; snap ≥ 6; reconnect seq reset; `tickOnline` uses `applyPredictedTick` not `stepTowardTarget`; urgent remesh with `allowPendingLighting` and no `WORLD_JOB_BUDGET_MS` bump; ordinary walk/jump server ticks < 50 ms.

## 2026-09-02 PR #22 post-server + player integration

Reports: `reports/2026-08-30_ui-visual-system-hud-menu-polish.md` (`POST-SERVER + PLAYER INTEGRATION`) and `reports/2026-09-02_pr22-ui-server-player-integration.md`. Integrated exact main: `020d9d38d58f2d23231683a6aca736acf813bcb7`.

- UI gate including `ui-main-integration`: **7 files / 50 tests passed**.
- Combined UI + player + breaking overlay + server/network: **29 files / 241 tests passed**.
- `test:sim`: **42/42**; `test:server`: **73/73**.
- `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `smoke:sim`, `smoke:server`: PASS.
- Full two-worker comparison: feature **118/122 files, 1251/1267 tests**; exact main **114/119 files, 1236/1253 tests**. No new failure class. Both retain CPU-heavy worldgen/fire/minecart timeouts, stale GeneratedItemGeometry fingerprint, reference-extractor parse failure and one worker RPC timeout. The exact-main detached worktree also lacked the ignored authored input pack; the feature checkout instead observed one additional timeout inside the same variable fire/minecart class.
- `build`, `check:size`, `check:archive`: PASS at **3.88 MiB / 284 files**; CSS **47.80 KiB / 10.84 KiB gzip**, JS **1,093.61 KiB / 309.75 KiB gzip**. Established `/sdk.js` and >500 KiB warnings remain.

In-app Chromium matrix for Loading, HUD full, Creative and World Select passed **28/28** at 1920×1080, 1366×768, 1280×720, 932×430, 896×414, 844×390 and 740×360. No document overflow or clipping; loading has no inner scroll; HUD has nine slots and separated bars; Creative stage/close remain inside viewport, close is 56 px desktop / 44 px compact and catalog scrolls 260/396; World Select fits. Press Start 2P/Inter loaded. HUD full/low/absorption and authored hunger images loaded. Creative ARIA tabs and close callback passed. World Select selection/double-click, modal autofocus, explicit Tab/Shift+Tab loop, Escape/Cancel and trigger restoration passed. The destructive fixture callback is guarded by tests and was not reinvoked during this post-integration browser pass. Actual main-menu Online rendered two rows, localhost/offline live status and current server guidance. `?qaPlayer=1` and `?qaBreaking=1` both loaded with zero console warnings/errors.

## 2026-08-30 UI visual system / responsive HUD and menus

Report: `reports/2026-08-30_ui-visual-system-hud-menu-polish.md`. Branch baseline: `origin/main` at `a056e6f5d4b7f2e206b697f0a774ece921cbbefa`.

Automated UI gate: `npx vitest run tests/ui-visual-system.test.ts tests/ui-visual-contract.test.mjs tests/container-ui.test.ts tests/heart-hud.test.ts tests/armor-hud.test.ts tests/menu-model.test.ts --maxWorkers=2` → **46/46 PASS**. Coverage includes local font/license assets, forbidden fallback-family removal, loading semantics and Russian strings, hunger full/half/empty mapping, HUD constants, Creative compact height/stage+close fit, canonical close callback/catalog scroll contracts, World Select selection/double-click/disabled state and in-game delete callback.

`npm run typecheck`, `npm run build`, `npm run check:size`, `npm run check:archive`: PASS. Production output is **3.73 MiB / 228 files**; Inter WOFF2 subsets are 71.2/28.9 KiB and Press Start 2P Latin is 12.2 KiB. Vite still reports the established `/sdk.js` non-module and >500 KiB main-chunk warnings.

Actual in-app Chromium QA used the isolated `?qaUi=` fixtures. Loading, HUD, Creative and World Select each passed at **1920×1080, 1366×768, 1280×720, 932×430, 896×414, 844×390 and 740×360**: 28/28 geometry cases, zero clipping/overlap/document overflow, no loading-card inner scroll, Creative close ≥44 px and scrollHeight > clientHeight, and no console errors/warnings. Interaction smoke: all three HUD health/absorption/hunger variants; Creative catalog scroll 322/396, both ARIA tabs, close → 9-slot HUD; World Select single selection/`aria-pressed`, double-click load toast, modal autofocus, Escape, Cancel, destructive callback and 4→3 row update. Computed primary Play background differs from neutral Back.

Full `npm test -- --maxWorkers=2`: **982 passed / 14 failed / 996**, one unhandled Vitest worker RPC timeout. UI suites are green. Unrelated failures: 12 default 5-second timeouts (two worldgen plus sunlight/minecart cases), GeneratedItemGeometry source hash mismatch, intermittent mob-separation assertion, and a separate `minecraft-reference-extractor.test.mjs` parse failure. No unrelated expectation or timeout was changed.
## 2026-09-02 PR #31 post-server integration

Automated focused gate:

```text
npx vitest run tests/player-skins.test.ts tests/player-skin-assets.test.mjs tests/player-visual-animation.test.ts tests/third-person-camera.test.ts tests/player-main-integration.test.ts tests/remote-player-view.test.ts tests/classic-combat-integration.test.ts
```

Итог: **7 files / 41 tests passed**. Расширенный player + overlay + server/network gate: **28 files / 236 tests passed**. Отдельно: `test:sim` **42/42**, `test:server` **73/73**, `typecheck`, `typecheck:sim`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `smoke:sim`, `smoke:server` — PASS.

`player-skins` проверяет 64×64 validation, Classic/Slim dimensions, body/head, independent left/right/base/outer UV, nearest/no-mipmap texture, cache/ref-count, live appearance swap/dispose и feet/height bounds. `player-skin-assets` читает реальные IHDR всех 45 supplied PNG + QA skin. `player-visual-animation` покрывает head/body yaw, opposite gait, sneak, attack/eat/block/bow overlays. `third-person-camera` покрывает F5 order/active edge, 4-block distance, swept-corner wall/slab clipping, non-solid empty source и smooth restore. `player-main-integration` guards authoritative Online no-local-world-tick, player-eye targeting, render-path breaking overlay and lifecycle-neutral perspective switching. `remote-player-view` verifies bounded interpolation feeding canonical `PlayerVisual`, default appearance, animation/invisibility/light path, no placeholder box and no fabricated held item.

DEV URL: `/?qaPlayer=1`. Проверены Classic и Slim supplied skins, outer on/off (`draw 13 → 8` with held sword), first-person arm, sprint/mining/bow and all remaining pose states, head sliders, front/back/first and shared sword/pickaxe/block/bow/food visuals. Cache после смены skin остаётся `1 texture / 2 refs`; geometry stabilizes at 14 per variant, 28 after both variants. `/?qaBreaking=1` на том же merged build визуально прошёл cube stage `0/9 → 4/9` и special-block samples.

Full comparable `npm run test -- --maxWorkers=2`: integration **115/119 files, 1238/1253 tests**, exact clean `origin/main` `57724f6` baseline **109/114 files, 1214/1231 tests**. Integration failures are the same baseline classes: stale `GeneratedItemGeometry.ts` source fingerprint, `minecraft-reference-extractor` parse failure, CPU-heavy worldgen/fire/minecart timeouts and one Vitest worker RPC timeout. The clean worktree additionally lacked ignored `assets/minecraft` inputs, so two authored-asset tests failed only there. All 22 net additional tests pass; no player/remote/overlay/server regression class was added. `npm run check` therefore stops at the known full-suite failures, while standalone build/size/archive pass at **3.75 MiB / 277 files**.

Manual/device follow-up: actual gameplay F5 near full blocks/slabs/stairs/fences, crosshair target before/after camera pull-in, front-mode W semantics, cave near-plane comfort, landscape mobile GPU cost, and two-client remote `PlayerVisual`. Standalone harness proves model/pose resources, pure tests prove collision math; neither simulates real pointer lock/device thermals.

## 2026-09-02 PR #28 block breaking overlay integration

Reports: `reports/2026-08-31_block-breaking-overlay.md` and `reports/2026-09-02_pr28-block-breaking-overlay-integration.md`. Integrated baseline `origin/main`=`a305dc5`. Branch `cursor/block-breaking-overlay-3f86`.

Targeted: `tests/block-breaking-overlay.test.ts`, `tests/breaking-overlay-textures.test.mjs`, retained mining/block-geometry/selection/Game/use/GameplayKernel packs, online simulation/network block updates, and server Anarchy gameplay.

Contracts: stage mapping (`<=0`/`>=1` hidden, `0.01→0` … `0.9→9`), texture path `gui/destroy/destroy_stage_N`, UV 0..1 per face, shape keys for cube/slab/stairs/fence/door, target change resets visual stage, vanished block hides, same stage reuses material/map/geometry, no chunk dirty/remesh, world coordinates at x=15/16, dispose.

DEV harness: `/?qaBreaking=1` (cube/slab/stairs/fence/door, keys `0–9`, `[` `]`, `C` auto-cycle). Production builds do not import the harness.

Online authority contract: overlay only reads local progress; client completion sends a request and does not write the block. Server `advanceMining` / `breakBlock` remains authority; authoritative block packets update clients. No second mining timer or online world tick was added.

Final test/build/full-suite results are recorded in the 2026-09-02 integration report. Manual desktop/mobile/two-client checklist remains an owner acceptance gate. HUD mining bar is intentionally still present.

## 2026-09-01 inactive Anarchy client world sync

Report: `reports/2026-09-01_inactive-client-world-sync.md`.

`tests/inactive-client-world-sync.test.ts`: remesh policy PLAYING (inventory overlay) vs PAUSED/BACKGROUND vs MENU; `applyNetworkBlockChanges` while paused; batch last-write; parsed `block_batch` without resume replay; x=15/16; fluid state; deferred lighting queue; kernel still off online.

Retain `gameplay-modal`, `network-block-state-respawn`, online session/respawn, `anarchy-server` / `anarchy-gameplay`.

## 2026-09-01 Phase 7 tooling split

Report: `reports/2026-09-01_shared-tooling-split.md`.

Layer commands (do not replace `npm run check`):

```bash
npm run typecheck:sim      # tsconfig.sim.json — no DOM, no Three
npm run typecheck:client    # tsconfig.client.json
npm run typecheck:server    # tsconfig.server.json
npm run check:boundaries    # static import scan
npm run smoke:sim           # Node import of shared sim; fails if `three` loads
npm run smoke:server        # Anarchy start/tick/mutate/persist, no renderer
npm run test:sim            # kernel, interaction, geometry, RNG, snapshot, lighting adapter, tooling
npm run test:server          # tests/server + fs-world-store
npx tsc --noEmit            # umbrella (still meaningful)
npm run build               # tsc --noEmit && vite build
npm run dev                 # Vite client
npm run dev:server           # Node Anarchy
```

Vitest default environment is still **Node**. Shared tests must not need jsdom. Client visual tests (`entity-initial-lighting`, `mob-hurt-flash`, …) import Three and register `tests/setupClientEntityHost.ts` so `new MobManager(new THREE.Scene(), …)` still wraps `ThreeEntityHost`. Server tests stay Node.

`npm run check` now also runs `check:boundaries` before the existing test/build/size/archive chain.

## 2026-08-30 initial entity lighting (online join)

Report: `reports/2026-08-30_entity-initial-lighting.md`.

`tests/entity-initial-lighting.test.ts`: join-time mob dark until chunk light + `interpolateVisuals` (no hurt); dynamic spawn already lit; hurt is not the initializer; day vs night compose; `entity_snapshot` restore path; dropped-item visual sync; two-mob isolation; minecart interpolate without `update()`; skeleton snapshot restore. Retain `mob-hurt-flash`, `entity-lighting`.

## 2026-08-30 Phase 6 RNG + lighting adapters

Report: `reports/2026-08-30_shared-rng-lighting-adapters.md`.

Targeted: `tests/random-source.test.ts` (seed determinism, drop counts, scatter envelope, explosion injected RNG) and `tests/lighting-adapter.test.ts` (`WORLD_LIGHT_BUDGET_MS === 2`, immediate vs deferred, `processDeferredLighting` no-op on server worlds). Retain lighting-jobs / lighting-height-256 / lighting-scheduler, combat, explosion, gameplay-kernel, anarchy-gameplay, use-interaction, entity-host.

## 2026-08-29 Phase 2 shared interaction

Report: `reports/2026-08-29_shared-interaction.md`.

Targeted: `tests/use-interaction.test.ts` (intent order, `placeFromHit`, online `interact`-only) plus retained `placement-support` (still `Game.useTargetOrItem`), `glowstone-lantern-chain`, `gameplay-kernel`, `tests/server/anarchy-gameplay.test.ts` / `anarchy-server.test.ts`, bucket + network block-state/input packs.

## 2026-08-29 Anarchy server QA fixes

Report: `reports/2026-08-29_local-server-qa-fixes.md`.

Targeted: `tests/authoritative-motion.test.ts`, `tests/remote-player-view.test.ts`, `tests/server/anarchy-server.test.ts` (plus retained `tests/anarchy-world.test.ts`). Covers stale snapshots, no local hard-teleport, camera look isolation, remote delay lerp, input seq, break/place accept/reject, two-client broadcast, persist, reconnect.

## 2026-08-29 local authoritative Anarchy server

Report: `reports/2026-08-29_local-authoritative-server.md`. Docs: `docs/LOCAL_SERVER.md`.

Targeted: `tests/server/anarchy-server.test.ts` (start/load/join/spawn/two clients/movement/break/place/reach reject/persist/plugins/API surface/singleplayer isolation) plus retained `tests/anarchy-world.test.ts` (IndexedDB identity still valid for the legacy helper / SP list filter).

## 2026-08-29 lateral skylight / lighting consistency

Report and full 25-step manual checklist: `reports/2026-08-29_lighting-quality-lateral-sky.md`.

Current branch integrates height256 main `25fb847`. New height256 targeted run: **274/274 in 18 files**, `--maxWorkers=1`, before the final teardown regression. It includes the 14 suites below plus lighting-height-256, world-height-256, schematic-import and anarchy-world. Current save schema1/high-Y and all four Game creation/load paths are covered. Detailed full-check/build/WebGL follow-up results are in the report's **Height-256 integration** section. Use transient DEV fixtures or fresh-origin throwaway worlds for QA; no save downgrade is involved.

The next targeted/full-check counts are **historical height96** results, preserved for comparison, not the final height256 acceptance numbers.

Height256 follow-up after the last code edit:50/50 in5 files; full check962 passed/24 failed/986, one failed suite and two RPC errors versus fresh main880 passed/36 failed. A new observed dismount default timeout remains6.64 s vs5 s; explicit30 s diagnostic passes6 sunlight/dismount cases but does not make default check green. Build/size/archive PASS:3.60 MiB/221 files. WebGL all7 fixtures at1280x720/844x390 plus real Creative/Anarchy new-save-load smoke; native pointer lock/manual gameplay acceptance remains open.

Targeted run: **228/228, 14 files**, `--maxWorkers=1`, unchanged timeout/assertion thresholds. Files: lighting-seams/jobs/scheduler/physics-interaction/torch-selection, entity-lighting, vegetation-lighting, glowstone-lantern-chain, furnace-orientation-lit, streaming-scheduler, fluid-streaming, dirty-queue, block-break-batch and interaction-support-polish. Final focused checks: **74/74**, including the 56th lighting-seams regression for an opaque cold furnace at a relight boundary. A separate 5/5 sunlight integration diagnostic used an explicit 30 s timeout; see the report, not a default-suite green claim.

New coverage: lateral room/cave gradients, roof hole closure/same-bounds restart, canopy filters, all-six-face external emission, torch/glowstone/lantern removal, sliced furnace on/off/break, >8192 emitters, frozen-clock caps, per-world ownership, unchanged-region no-remesh, eight-neighbor readiness/build order, real cube/special vertex attributes, uniform-only daylight and direct-sun semantics. Old vertical-only neighbor-zero expectations were replaced; fixtures include diagonals and clear dirty state only after all initial lighting settles.

CPU benchmark: `npm run benchmark:lighting`; `.local/lighting-benchmark-256-after.json` contains 3 trials per scenario plus radius2/4/6 memory accounting. Includes highYRoom, highYEmitter and a multi-batch importedStructureLighting. `--case=initial81StreamingSlices` repeats one case into a separate file without overwriting the full sweep. For identical before/after comparison, create a detached `.local/lighting-baseline` worktree at `25fb847` and run `npm run benchmark:lighting -- --baseline`; remove the clean worktree before full Vitest discovery. Archived `benchmarks/*lighting256-*.json` is current; `*lighting-before/after.json` remains historical96. Mesh acknowledgements are not GPU draws or mesh-build timings. `npm run benchmark:streaming` remains the canonical streaming sweep.

DEV browser fixtures reuse `VegetationQaHarness` and `WorldRenderer`: `/?qaLighting=room`, `closed`, `hole`, `cave`, `forest`, `sources`, `high` (floor192/roof200). Wall / roof hole / light source / day-night controls invoke actual world paths; F7 uses existing SKY/BLOCK/FINAL. Fixture worlds are transient and do not touch IndexedDB saves. Screenshots/pixel checks are distinct from long native-GPU and real-mobile acceptance.

Full `npm run check` is **not green** on this Windows checkout: final run 919 passed / 20 failed / 939 tests, one failed suite and two RPC errors. Unlike older reports below, the current baseline failure is not a missing authored asset pack: CRLF source fingerprint, reference-audio extractor syntax, CPU timing/RPC failures were observed before edits. An intermittent entity-separation failure passes on rerun but is not proven baseline. Full-run results, new failures and their resolution are recorded in the report; unrelated tests were not rewritten to hide them. Separate build/size/archive checks pass: 3.59 MiB / 219 files.

## 2026-08-28 Anarchy persistent canonical world

Актуальный отчёт: `reports/2026-08-28_anarchy-canonical-persistent.md`. Ветка `cursor/spawn-map-import-256-height`.

Contracts: production Anarchy restores IndexedDB without `.schem`; stale `importVersion` does not rebuild; canonical spawn is `serverWorld.spawn`; modifications survive restart; missing schematic does not block; singleplayer list still hides Anarchy. DEV `importAnarchySpawn` remains for offline baking.

## 2026-08-28 Anarchy cocoa → air

Актуальный отчёт: `reports/2026-08-28_anarchy-cocoa-to-air.md`. Ветка `cursor/spawn-map-import-256-height`.

Contracts: `minecraft:cocoa` (и legacy pod/beans ids) → Air, не Diamond и не Oak Log; jungle_log → Oak Log; unknown → Diamond; `importVersion` 3.

`npx tsc --noEmit`: PASS. Full vitest: **918 passed / 2 failed / 920** (pre-existing authored-asset ENOENT). Production **3.61 MiB / 221 files**.

## 2026-08-28 Anarchy jungle→oak log and Y-28

Актуальный отчёт: `reports/2026-08-28_anarchy-jungle-oak-y-shift.md`. Ветка `cursor/spawn-map-import-256-height`.

Targeted: `tests/schematic-import.test.ts`, `tests/anarchy-world.test.ts`.

Contracts: jungle_log/jungle_wood → Oak Log (not Diamond, not planks); unknown → Diamond; Anarchy `yShift === -28`; X/Z = 0; bounds 0..255; `importVersion` 1 is stale, 2 imports once; save/load keeps shifted structure and oak logs.

`npx tsc --noEmit`: PASS. Full vitest: **917 passed / 2 failed / 919**. The two failures are the pre-existing `authored-item-assets.test.mjs` ENOENT on missing `assets/`. Vite build / size / archive: PASS, **3.61 MiB / 221 files**.

## 2026-08-28 world height 256 + Anarchy spawn import

Актуальный отчёт: `reports/2026-08-28_spawn-map-import-256-height.md`. Baseline `origin/main`=`6e27b93`.

Targeted: `tests/world-height-256.test.ts`, `tests/schematic-import.test.ts`, `tests/anarchy-world.test.ts`, plus retained worldgen/lighting/menu.

Contracts: `WORLD_HEIGHT=256`, Y=0/255 valid, Y=-1/256 invalid, save/load at Y=255, high-Y light/fluid/raycast, schematic palette mapping, unsupported→Diamond, import-once Anarchy, singleplayer list filter.

`npx tsc --noEmit`: PASS. Full vitest: **913 passed / 2 failed / 915**. The two failures are the pre-existing `authored-item-assets.test.mjs` ENOENT on missing `assets/` (Cloud has no Faithful tree). Vite build / size / archive: PASS, **3.61 MiB / 221 files**.

## 2026-08-28 glowstone / lantern / chain

Актуальный отчёт: `reports/2026-08-28_glowstone-lantern-chain.md`. Baseline `origin/main`=`73a78f4`.

Targeted: `tests/glowstone-lantern-chain.test.ts` (22) + `tests/glowstone-pack-textures.test.mjs` (2) plus retained `block-registry`, `crafting`, `block-selection-raycast`, `placement-support`, `creeper-fence-plants-tooltip-ru`, `special-preview-contract`, `lighting-torch-selection`, `interaction-support-polish`.

Light contracts: Glowstone = 15, Lantern = 15, Torch = 14. Placement covers standing/hanging lantern, chain-under-chain, lantern-under-chain, support cascade, thin selection, save/load, chunk border x=15/16. Icons: Faithful 32px glowstone; lantern/chain GUI sprites; held atlas UVs.

`npm run typecheck`: PASS. Full vitest: **898 passed / 2 failed / 900**. The two failures are the pre-existing `authored-item-assets.test.mjs` ENOENT on missing `assets/minecraft/textures`. Vite build / size / archive: PASS, **3.59 MiB / 219 files**.

## 2026-08-28 core sample SFX

Актуальный отчёт: `reports/2026-08-28_core-audio-sfx-pass.md`. Catalog: `AUDIO_ASSETS.md`.

Targeted: `tests/audio-sfx.test.ts` (20), `tests/minecraft-reference-extractor.test.mjs` (6), plus retained `classic-combat-integration`, `placement-support`, `block-registry`.

Full `npm test -- --maxWorkers=2`: **874 passed / 2 failed / 876**. The two failures are the pre-existing `authored-item-assets.test.mjs` ENOENT on missing `assets/minecraft/textures/items/bucket_empty.png` (unrelated source-pack fixture). Previous audio-pass baseline was 872/2/874 with the same two failures.

`npm run typecheck`, `npm run build`, `npm run check:size`, `npm run check:archive`: PASS. Production **3.53 MiB / 214 files** (26 new short MP3).

Unit coverage (no speakers): catalog resolution, block sound groups, variant/pitch/volume, distance skip, mining cadence, footsteps, explosion dedupe, potion vs food, missing sample does not throw, pause/mute/volume, `debugSnapshot` recent plays. Extractor copies fake 1.8 index objects to friendly `.ogg` names without storing hashes in the repo.

DEV browser overlay: `/?audioDebug=1`. Headless Chromium after local-footstep fix: walk overlay `block.step.dirt dirt_2.mp3 p0.98 v0.16` (**no `3d`**); `block.break.dirt` still ends with `3d`. Production MP3 pack is 26× mono. Speaker listen of TNT/bow/combat/UI remains a local-device gate.

## 2026-08-28 creeper / fence / plants / tooltip / RU polish

Актуальный отчёт: `reports/2026-08-28_creeper-fence-plants-tooltip-ru-polish.md`. Baseline `origin/main`=`9dc3300`.

Targeted file: `tests/creeper-fence-plants-tooltip-ru.test.ts` (24/24) plus retained `entities`, `player-physics`, `interaction-support-polish`, `gameplay-ui-entity-polish`, `heart-hud`, `container-ui`, `content-pass`, `block-registry`, `chat-commands`.

Full `npm test -- --maxWorkers=2`: **848 passed / 2 failed / 850**. The two failures are the pre-existing `authored-item-assets.test.mjs` ENOENT on missing `assets/minecraft/textures/items/bucket_empty.png` in this environment (unrelated source-pack fixture). Previous main polish baseline was 824/2/826 with the same two failures. Unrelated timeout thresholds were not changed.

`npm run typecheck`, `npm run build`, `npm run check:size`, `npm run check:archive`: PASS. Production **3.46 MiB / 188 files**.

- Creeper player-kill death pose (`rotation.z > 0` at half duration), primed-fuse cancel, self-explosion still removes immediately without drops.
- Fence 1.5 collision during walk/jump/elevated feet; connected/corner; slab/stairs step-up; mob broadphase; visual height remains 1.
- TallGrass/Fern/Flower/DeadBush support-loss via existing queue; cobweb/fire excluded; water replaceable plants drop nothing.
- Golden Apple absorption 0→4, 1→4, 4→4; duration refresh 300→2400; Creative HUD no longer zeros absorption; expiry and save/restore.
- Item slot HTML has no native item `title`; tooltip clamp; dynamic hover metadata patch.
- Exhaustive Russian mapping for `obtainableItems()` and every `BLOCKS` key; Recipe Book search `меч` / `алмаз` / `доски`.

Unrelated timeout thresholds were not changed.

## 2026-08-28 gameplay / UI / entity polish

Актуальный отчёт: `reports/2026-08-28_gameplay-ui-entity-polish.md`. Baseline HEAD=`67afc97`.

Targeted polish files: `combat`, `classic-combat-integration`, `mob-polish`, `shield-removal`, `stairs-slabs-icons`, `special-preview-contract`, `container-ui`, `heart-hud`, `visual-models`, `gameplay-ui-entity-polish`, `embedded-arrow-support`, `content-pass`. All green.

Full `npm test -- --maxWorkers=2`: **824 passed / 2 failed / 826**. The two failures are `authored-item-assets.test.mjs` ENOENT on missing `assets/minecraft/textures/items/bucket_empty.png` in this environment (unrelated source-pack fixture, not this diff). Historical main baseline was 771/796 with more timeout failures. Unrelated thresholds were not loosened.

`npm run typecheck`, `npm run build`, `npm run check:size`, `npm run check:archive`: PASS. Production **3.46 MiB / 188 files** (two new 9×9 absorption heart PNGs).

- Vertical apex ~0.576 / ~0.841; initial XZ 8/18 unchanged; 20-tick open travel 1.80024 / 4.44323 (earlier landing).
- Sprint remains true on the next tick with held W+sprint after a successful extra hit.
- Block items use `special_preview`; apple/sword/bow/torch stay `texture`.
- 16 stair occupancy fixtures (4 facings × inner/outer × left/right); mesh/collision share boxes.
- Collision-mode raycast skips TallGrass/flowers/fire and still hits stone/stairs.
- Player arrow pickup, full-inventory leave-in-world, creative consume-without-grant, skeleton non-pickup.
- Absorption HUD icons 4→2 full yellow; damage 3 then 2; effect expiry zeros HP; serialize round-trip.
- Close control is a stage sibling; `MC_CLOSE_HIT_MIN_PX=44`; landscape sizes keep the button in-viewport.

## 2026-08-27 interaction / support / mouse / mob polish

Актуальный отчёт: `reports/2026-08-27_interaction-support-mouse-mob-polish.md`. Baseline HEAD=origin/main=`3b9e68e`: typecheck PASS, targeted207/207, full692/714 (22 failures +1RPC). Final targeted **330/330,21files,26.04s**. Full **771/796,25failures +2RPC,242.24s**: те же5 числовых ошибок и6 failing files, но fire-contact timeouts17 вместо14. Три дополнительных случая отдельно PASS на baseline и current с почти одинаковым временем; strict full-suite no-worse condition всё ещё не объявлен выполненным. Scheduler thresholds/CRLF fingerprint не ослаблены. Production результаты — в отчёте.

- `interaction-support-polish.test.ts` (54): actual DDA center/edge/oblique/miss для Button/Lever floor/ceiling/4walls и powered states; real redstone orientation/pulse/restore; support matrix и exactly-once Game→DroppedItemManager, slab-face changes, unloaded support/queue overflow; real ExplosionQueue→support/light/power/arrow; all6 fluid-displaceable blocks при normal5-tick water arrival, light removal, non-displaceable barriers.
- `embedded-arrow-support.test.ts` (10): player/skeleton impact record, unchanged pose, Air/Water release, changed door shape, unrelated edits, same visual/geometry identity.
- `pointer-motion-polish.test.ts` (13): ordinary exact deltas, invalid values, isolated spike, sustained high-DPI exact sum, fresh-session reset, bounded history, raw/plain Promise+event fallback, legacy void/TypeError, denied request/cancellation, honest unknown unlock.
- `mob-polish.test.ts` (5): zombie facing/gait across recoil and AI resume, intentional passive flee, retreating skeleton look, two independent20-tick reference trajectories including hitY/stepped.
- Existing arrow visual test mock now supplies the complete actual VoxelHit/world support contract; geometry expectations unchanged. Existing Escape classification fixture supplies observed Escape evidence; no weakening of combat/fluids/placement assertions.

Reproducible browser fixture: DEV URL `/?inputDebug=1&polishQa=1`, create a **new** Creative world, seed exactly `interaction-support-polish`. `Build QA platform` explicitly replaces only the test arena (x4..12,z4..14,y71..77); do not use the seed/fixture on a valued save. Buttons invoke real Game targeting/use/break and real World/managers, not injected state. After Build: aim/use controls; remove supports; water→both torches; five arrows→remove log; normal/sprint hit. Browser QA actually inspected these scenarios, but does not substitute for hardware input.

Problem-PC checklist: use DEV `?inputDebug=1` without the fixture, play several minutes. At a failure capture locked, changes/errors, reason, focus/visibility, last/largest dxdy, invalid/spike counts and raw/plain status. Stable lock + spike increment indicates sanitation; lock transition is a separate lifecycle event. Check normal fast turns, Escape pause, inventory/chat close, focus loss/reacquire; no automatic retry. Browser automation here produced pointerlockerror, locked=false and no movement events, so it cannot establish problem-PC root cause or acceptance. If Escape keydown is hidden by the browser, unlock is intentionally classified unknown, not guessed Escape.

Remaining browser matrix: native right-click/edge/oblique control use; all decoration mounts/RedstoneTorch/Ladder support; skeleton arrows; crit/wall/W-tap/armor/block; mobile and10–15min GPU soak. Partial browser results and component PASS must stay distinct.

## 2026-08-27 classic combat

Текущая спецификация: `MINECRAFT_1_8_COMBAT_REFERENCE.md`; полный baseline/post-change результат: `reports/2026-08-27_classic-1-8-combat-pass.md`. Combat tests выполняются на реальных системах с deterministic collision field, без worldgen/GPU. Browser acceptance pending, не выдавать CPU geometry/pose checks за screenshots.

Финальный targeted набор: **194/194, 14 files**, 22.91s (`--maxWorkers=2`). Full suite:690/713 с23 failures/1RPCerror; canonical `npm run check`:675/713 с38 failures/2RPCerrors при default concurrency, остановился на tests. После этого отдельно build/typecheck/size/archive PASS:127modules,3.45MiB/186files. Full runs были до добавления последнего CPU soak test (теперь total714); soak включён в final194. Unrelated tests/thresholds не изменялись.

- `combat.test.ts` (47): total damage, мгновенные full attempts, crit+sprint/запреты, 20-tick hurt boundary/differences, block-before-armor/absorption, canonical base/extra KB, attacker slowdown, save migration, bow curve и survival smoke.
- `classic-combat-integration.test.ts` (17): Game click queue → real MobManager/Inventory/Survival; no sweep; accepted-only wear/exhaustion; sprint latch; reach3/wall; held-use movement mapping; shared player/mob trajectory; skeleton arrow impulse; cached first-person object stability; CPU soak24mobs/300ticks/7200attempts без роста object/geometry/material identities.
- `mob-hurt-flash.test.ts`: rejected hit не обновляет flash; новый full hit на half-window boundary обновляет. Материалы/геометрия/cleanup остаются прежними.
- `shield-removal.test.ts`: legacy migration сохранена; held sword без active Combat blocking не даёт защиты. Отдельный classic тест проверяет active sword use.

Manual browser matrix (в разрешённом сеансе, новый тестовый мир, `?perf=1`; не изменять пользовательский save):

1. Diamond sword → zombie, 10–20 CPS: swings продолжаются, каждый attempt damage8; target не принимает equal hits чаще 10 ticks. Проверить fist/wood/stone/iron/diamond и переключение без cooldown.
2. Ровная каменная площадка и высокая стенка: стоячий hit, sprint hit, падение и отрицательная/положительная target Y velocity. Не должно быть повторного base KB на ignored/differential hit или прохода сквозь стену.
3. Sprint→accepted hit→удерживать W+sprint: sprint не перезапускается автоматически. Отпустить W или sprint, снова нажать: extra hit доступен. Ordinary hit не тормозит attacker.
4. Прыжок/falling hit ×1.5, в том числе sprinting; rising/ground/water/ladder/riding — без crit.
5. Incoming melee без armor / iron / diamond: fixed reduction; sword held-use `(raw+1)/2` до armor; источник fall/drown/starve/suffocate не блокируется.
6. Sword hold-use: видимая block pose, движение 20%, sprint off. Release/switch/сломанный меч/death/pause/inventory снимают block. Быстрые attack↔block переходы без зависания pose; shield/indicator отсутствуют.
7. Bow короткий/полный draw, Survival ammo/Creative, fire arrows, stuck arrows с разных углов. Старый shield save без потери других stacks; обычный save/reload.
8. 10–15 min combat soak и mobile landscape attack/use: object/GPU resources/FPS/tick p95 до/после. Автотесты не доказывают эти browser показатели.

## 2026-08-27 item / arrow / placement / shield cleanup

Targeted suite — 205/205 в 19 файлах; typecheck/build/size/archive PASS. Итог полного suite и baseline failures см. `reports/2026-08-27_item-arrow-placement-shield-cleanup.md`; старые fingerprints/performance thresholds не ослаблялись.

Новые tests:

- `authored-item-assets.test.mjs`: точные bytes source→runtime, deterministic potion tint/alpha/cork, repeated import, forced fallback precedence, missing-required preflight без потери runtime files.
- `arrow-visual-cleanup.test.ts`: finite geometry/UV/normals, tail-only fins, +Z orientation и embedded tip по шести направлениям, stable inGround quaternion, 240 shots → cap48, geometry1/materials2/texture1, removal без children.
- `placement-support.test.ts`: реальные Game.useTargetOrItem calls без DOM constructor — torch anchor rejection, все faces для torch/redstone torch/button/lever/ladder, stone/slab/stair/door/chest/furnace/rail/plate/wire controls, slab merge, replaceable vegetation, bow/food/potion use dispatch. После Phase 2 это тот же `performUseHeld`.
- `use-interaction.test.ts`: чистый `resolveUseIntent` (bucket / lever / door / cartCloser / food / place), `placeFromHit` torch+lantern support, online client шлёт только `interact`.
- `shield-removal.test.ts`: player/offhand/armor/chest/furnace/drop migration, сохранность metadata/durability/bucket overflow, Game damage+armor+normal knockback без active blocking, отсутствие shield-specific runtime. Sword blocking добавлен последующим classic pass; `/give shield` обязан завершаться ошибкой.

Browser QA **не пройден**: браузер ранее отклонил localhost по policy; сейчас browser/user tabs пусты. Обход через другой host/browser/CDP не использовался. PNG inspection и component tests не означают WebGL acceptance.

После восстановления разрешённого сеанса выполнить:

1. Inventory/hotbar: bucket, water_bucket, lava_bucket, minecart, glass_bottle, potion_invisibility, potion_regeneration, potion_repair; silhouettes и прозрачность.
2. `?qaItem=<id>&qaView=held&pose=idle` для каждого; guard items iron_pickaxe/diamond_sword/apple/coal/torch/bow без изменения pose.
3. `?qaArrow=1&arrowScene=inspect&arrowView=front`: кнопки front/back/side/top/angle; normal/fire.
4. `?qaArrow=1&arrowScene=ground` и `arrowScene=wall`: tip inside, shaft outside, нет billboard при смене camera angle; затем реальные player и skeleton shots в игре.
5. `arrowScene=flying` и `arrowScene=stress`: 120 meshes; много раз stress→inspect→stress, normal/fire. HUD geometries/textures должны стабилизироваться; записать renderer.info и FPS. CPU cache test не заменяет GPU leak check.
6. Torch matrix в Creative и Survival: stone-on-torch / torch-on-torch отклонены без расхода; floor+4 walls stone разрешены; ceiling запрещён; ladder/button/lever и full/partial slabs/stairs. После polish удаления опоры ожидается exactly-once environmental drop, а не floating decoration.
7. Empty/sword/axe + hold-use: нет shield/slowdown; bow charge, food/potions, bucket pickup/place работают; legacy save не теряет остальные stacks.

## Цель

Проверки разделены на три уровня:

1. unit/component tests для чистых TypeScript systems;
2. production validation для typecheck, bundle, archive paths и размера;
3. browser/device smoke для WebGL, input, UI, lifecycle и IndexedDB.

Green unit suite не равна готовности к публикации: WebGL, browser storage, touch и Yandex lifecycle требуют отдельной проверки.

## Команды

Установка и запуск:

```bash
npm install
npm run dev
```

Отдельные проверки:

```bash
npm run typecheck
npm test
npm run build
npm run check:size
npm run check:archive
npm run benchmark:performance
npx vite-node scripts/benchmark-perf-pass.ts
npm run benchmark:lighting
npm run benchmark:streaming
npm run benchmark:fluids
```

Полный локальный pipeline:

```bash
npm run check
```

`npm run check` последовательно запускает strict TypeScript check, Vitest, production build и size/path validation. `check:archive` дополнительно отвергает `.ts`, `.map` и `.psd` в production output.

Если локальная исходная папка `assets/` доступна, перед тестированием импорта:

```bash
npm run assets:import
```

Команда должна завершиться отчётом о 161 выбранном runtime asset. В clean clone
без локального source pack этот шаг нужно пропустить: готовый whitelist уже
закоммичен в `public/textures`, а importer завершится до очистки output.

## Main-menu redesign check (2026-08-25)

```text
npm run typecheck                                      PASS
npm test -- --run tests/menu-model.test.ts             PASS (3/3)
npm run build                                          PASS (101 modules)
npm run check:size / npm run check:archive             PASS (3.36 MiB, 168 files)
HTTP / and /ui/frontier-menu-background.png            200 / 200
```

`tests/menu-model.test.ts` фиксирует названия offline server mock, `0 / 300`, фактические Shift/C desktop bindings, чат `T` / команду `/` и форматирование menu values.

Ручной browser checklist для этого pass:

- main: background cover, logo, три primary actions, без scroll на desktop;
- singleplayer: select, double-click/load, create, delete confirmation, back/Esc;
- online: два mock server rows, online count, signal bars, disabled connect, back/Esc;
- settings: четыре существующих sliders, live values, controls, apply/back/Esc;
- controls: read-only sections, scroll, actual key list, no rebinding;
- compact landscape: footer/actions не перекрывают scrollable content.

В текущем Windows runner встроенный browser runtime не стартовал (`apply deny-read ACLs`), поэтому screenshot/console visual smoke отложен. Production HTML/background доступны по HTTP, но это не подменяет ручной browser QA.

Полный `npm run check` на clean baseline `8935772` останавливается в Vitest: 30/551 failures (CRLF-sensitive source fingerprint, radius-6 streaming bounds и CPU-heavy timeout tests). После fluid-routing/item-lava pass полный параллельный run: 34/563 failures тех же baseline-классов; 12 новых tests все green. Build/size/archive запускаются отдельно и green. Не трактовать вариативное число timeout как regression без isolated reproduction.

## Текущее автоматическое покрытие

Срез локального запуска **2026-08-27** (fluid timing + bucket follow-up, поверх local routing patch):

```text
tsc --noEmit: PASS
Targeted:     7 test files, 77 tests, 77 passed
Vitest full:  570/598 passed, 28 failures
npm run check: 573/601 passed, 28 failures + 2 worker RPC timeouts; stops at test stage
Final count:  603 tests; 2 legacy bucket tests added after check, included in targeted 77
production:   124 modules, 3.44 MiB / 187 files
Main JS: ~962 kB / ~269 kB gzip; CSS: 38.93 kB / 9.04 kB gzip
```

| Test file | Tests | Что проверяется |
| --- | ---: | --- |
| `tests/fluid-timing.test.ts` | 9 | Exact first-arrival ticks, parallel Water/Lava fronts, generic edits/legacy +1 cannot accelerate, Air not queued, material/lifetime replacement, already-due retry, Lava drain cadence |
| `tests/bucket-interaction.test.ts` | 31 | Same-DDA liquid hits vs ordinary targeting, source/flow/falling/occlusion/reach, source removal/save delta/mesh, inventory modes/full fallback, source placement and promotion delay, drain, deferred Lava light removal, legacy player bucket stacks |
| `tests/block-registry.test.ts` | 12 | Registry invariants, independent render layers, special shapes, hidden stone_stairs и replaceable cross-plant definitions |
| `tests/inventory.test.ts` | 7 | Stack insertion/remainder/removal, cursor clicks, equipment, shift move, drag API, serialization, atomic consume, durability break |
| `tests/crafting.test.ts` | 12 | Shapeless/shifted/mirrored recipes, white-bed restriction, consumption plan, core recipe outputs including brick stairs/stone plate, smelting/fuel data |
| `tests/crafting-catalog.test.ts` | 6 | All obtainable items, uncraftable last, plank/tool/armor/TNT order, available/missing/no-recipe bands after inventory changes, name search, availability and ingredient have/need |
| `tests/crafting-once.test.ts` | 8 | One-craft output count, repeat crafts, missing/unknown no-op, full-inventory atomicity, remainders, `craft_recipe` ignores forged count |
| `tests/crafting-ui.test.ts` | 7 | Survival CRAFT button, no 2×2/book, craft menu chrome, search focus helper, X/E close, E under X, clan back and chat X unchanged |
| `tests/server/craft-recipe.test.ts` | 3 | Protocol recipeId-only, server one-craft + availability, full inventory does not consume |
| `tests/combat.test.ts` | 47 | Classic total damage, shared hurt resistance, crit+sprint, canonical KB, armor, sword blocking, legacy migration, bow/survival |
| `tests/player-physics.test.ts` | 5 | Floor/wall sliding, fall damage, slab collision/step-up, stair generic step-up и takeoff-only jump event |
| `tests/entities.test.ts` | 9 | Dropped-item merge/pickup/cap/restore, all 8 mob models, raycast/damage, creeper, skeleton, Creative non-targetability, vertical melee guard и bounded soft separation |
| `tests/dropped-item-environment.test.ts` | 5 | Java-1.9-style item health, Lava/Fire destruction, partial AABB overlap, Water safety, old-save default and health round-trip |
| `tests/world-generation.test.ts` | 4 | Negative chunk coordinates, seed determinism, five ore vertical bands/rarity и deterministic biome vegetation across real chunks |
| `tests/world-state.test.ts` | 3 | Runtime furnace flow, modified blocks/chests/furnaces restore и placement collision guard |
| `tests/redstone.test.ts` | 8 | Power `0–15`, timed sources/TNT, primed TNT keeps `block/tnt` map through fuse tint, all 24 lever attachment/facing/power geometry combinations, v2 orientation round-trip, v1 fallback и bounded propagation |
| `tests/visual-models.test.ts` | 10 | Atlas layout, descriptors/sheets, logical UVs, model-space conversion, corrected sheep layers, zombie classic biped UVs, targeted skeleton double-side/zombie front-side materials, spider constants and articulated rigs |
| `tests/chunk-mesher.test.ts` | 1 | Generated column cache is reused without per-face noise resampling |
| `tests/performance-stats.test.ts` | 1 | Bounded rolling average/p95/spike telemetry |
| `tests/item-rendering.test.ts` | 27 | Routing generated/handheld/block/bow, shared FP pose, bow 0.65/0.9, one front/back quad, no row-span fronts, depth `1/16`, alpha==0 span merge, 32×32 size, cache reuse, torch/arrow/lever/ladder/door generated held path, held* QA parse/defaults, idle front-facing camera, invisibility hides FP arm |
| `tests/special-block-items.test.ts` | 7 | Lever/ladder/door held ≠ cube, placed lever intact, ladder thin N/S/E/W + selection, door UV/half/hinge/open routing, shield отсутствует в registry/obtainable/render paths |
| `tests/stairs-slabs-icons.test.ts` | 22 | Stair/slab families, hidden stone_stairs, geometry/corners/collision/selection, slab merge/raycast, stone plate, special icon categories, pose lock |
| `tests/ladder-climbing.test.ts` | 13 | Thin ladder contact, N/S/E/W into-wall climb, back+S climb, descent clamp, gravity resume, stairs are not ladders |
| `tests/icon-scroll-fixes.test.ts` | 6 | Icon auto-fit extent, no per-item padding, Creative patch-dynamic keeps scroll/catalog, special-icon preview lighting (bright face shades, entity-light hooks stripped on clone) |
| `tests/pointer-lock.test.ts` | 11 | Unlock reasons (escape/programmatic/focus-lost), Esc pause without duplicate exit, Continue one request, failed request → fallback, no auto-retry |
| `tests/chest-model.test.ts` | 10 | Chest ≠ oak cube, entity texture, no chunk faces, opposite-of-look facing vs doors, lid opens up, lid interior `down` face, coplanar seam, held special_model, 27-slot persist, Creative catalog gate (chest **and** portal-chest), shift transfer, single open target |
| `tests/portal-chest.test.ts` | 7 | Distinct block id/texture, recipe, 27 personal slots, not shared, snapshot parse, meshing/collision |
| `tests/server/portal-chest.test.ts` | 8 | Open, second block same store, two players, break/replace, persist/restart, playerInteract cancel, claims place/break, ordinary chest still shared |
| `tests/container-ui.test.ts` | 22 | Logical 176×166 scale, craft menu 256×166, book button in craft row (no extra closed width), no furnace Recipe Book, no Survival inventory Recipe Book, furnace slot rules, smelting without GUI, 3×3 consume/return, recipe A→B transaction, abort-on-full, craftable quantities, 2×2 filter, Creative tab slot contract without offhand, slot DOM identity, icon category tabs |
| `tests/creative-flight.test.ts` | 8 | 7-tick edge double-tap, Survival never flies, toggle on/off, hover/ascend/descend/Ctrl sprint, collision/landing/ladder override, mode switch, GUI input block while world ticks |
| `tests/gameplay-modal.test.ts` | 9 | Esc Pause stops sim; inventory/creative/chest/furnace/crafting keep PLAYING; gameplay input blocked; furnace cook/burn while GUI open; Recipe Book does not pause; pointer-lock overlay rules; `LOADING_WORLD` is not simulating |
| `tests/furnace-orientation-lit.test.ts` | 5 | N/S/E/W front, lit/unlit texture, GUI icon uses furnace_front not side, torch emission, LightEngine on/off, save/load burning |
| `tests/special-preview-contract.test.ts` | 4 | Every special_model → special_preview, shared pose/policy, chest entity preload, furnace cube GUI uses front texture |
| `tests/camera-look.test.ts` | 2 | Live input rotation immediately reaches render camera between fixed ticks; fixed simulation remains `20 TPS` |
| `tests/arrow-physics.test.ts` | 2 | Full-charge launch is `3 blocks/tick`; common air drag/gravity constants and update order |
| `tests/mining.test.ts` | 3 | 1.9 harvest vs preferred-tool, hand/axe/pickaxe/shovel break times |
| `tests/lighting-physics-interaction.test.ts` | 8 | Block light, mob step-up, falling sand, primed TNT gravity, torch/button/door placement, door collision/geometry |
| `tests/vegetation-lighting.test.ts` | 8 | Vegetation lighting profile, grass-compatible tint, upward normals, FrontSide cutout, torch block light |
| `tests/explosion-performance.test.ts` | 5 | Batch relight dedupe, redstone notify dedupe, chain TNT once, 32-job budget drain, single TNT in one slice |
| `tests/lighting-torch-selection.test.ts` | 11 | Bottom-face torch lighting, cave darkness floor, warm block-light tint, wall torch attachment/size, shape-aware selection, cave-opening sky interpolation |
| `tests/entity-lighting.test.ts` | 4 | Daylight mob brightness, unlit cave darkness, warm torch tint, feet/torso/head averaging |
| `tests/entity-interpolation.test.ts` | 3 | Render lerp at α=0.5, shortest-yaw wrap, snap on large correction |
| `tests/fixed-step.test.ts` | 3 | ~20 ticks / 60 Hz second, 300 ms stall capped at `MAX_CATCH_UP_TICKS`, leftover accumulator |
| `tests/local-player-render-state.test.ts` | 8 | 0/1/2/3-tick adjacent-pair timelines; synthetic 60/120/144/165 FPS monotonic |
| `tests/world-loading.test.ts` | 4 | No gameplay/pointer lock in `LOADING_WORLD`, ready radius, monotonic progress, generate/light/mesh required |
| `tests/dirty-queue.test.ts` | 4 | 20 edits → 1 pending mesh, boundary neighbor only, interior no extra chunks, follow-up after rebuild |
| `tests/lighting-jobs.test.ts` | 6 | Skip lighting on grass→air, torch flood, furnace emission, deferred light dedupe, no full-chunk sky storm, lava emitter light stable after settle without remesh churn |
| `tests/fluids.test.ts` | 11 | Exact Water `8→1` / Lava `8→6→4→2` flat levels, downward-only waterfall, lower-level range reset without global cap, source removal idle/late-write guard, mixing, loaded/unloaded borders, queue/HUD |
| `tests/fluid-routing.test.ts` | 5 | Different/equal minimum flow costs, turning path, no-drop four-way fallback and exclusive direct-down priority |
| `tests/fluid-streaming.test.ts` | 18 | Level-only skip relight, no water region flood, no-op, queue dedupe, remesh coalesce, equilibrium soak, distant pause/resume, generated lava **boundary-only** enqueue, mix, water/lava/both fly streaming, mesh cost |
| `tests/lighting-seams.test.ts` | 10 | Flat chunk-border sky match, cross-chunk torch, cave/roof-hole, torch/furnace skip sky, stale mesh versions, halo ready, light-context activation, resumable slice, `?chunks=1` |
| `tests/block-break-batch.test.ts` | 3 | 30 interior breaks one mesh job, 100 deferred edits one light job, batch sky ≤ 2 chunks |
| `tests/perf-profiler.test.ts` | 4 | `?perf=1` parsing, `chunks=1` overlay flag, spike classification, last-spike timestamp/age, adaptive job budget shrinks when frame is already expensive |
| `tests/chunk-streaming-inspector.test.ts` | 26 | DEV streaming inspector: state→color, blockers, read-only queue rank, obsolete/wanted counts (halo light ≠ obsolete mesh), durations, F9 freeze, slow-chunk threshold, READY MESH STARVATION uses readyWanted not litAt, LAST SPIKE age, ready vs blocked head, front-target selection, player-visible vs prefetch latency, wanted enter/leave/re-enter, rolling stats exclude never-wanted halo |
| `tests/lighting-scheduler.test.ts` | 19 | Lighting flood skip past blocked head; 70 blocked + 1 ready; resume near flood owner; mesh-context DAG (no lighting A↔B cycle); A→B→C leaf lighting; near-unlock priority; distant flood preempt; obsolete unlit skip; orphaned/obsolete flood after prune or leave radius; radius-6 wanted set; 2 ms slice; torch border; flat sky seam; rapid break; CPU fly near-hole bound |
| `tests/fluid-surface.test.ts` | 7 | Corner heights, flat source pool culls internals, flowing slopes, shared edges, fluid-above no top, chunk-border seams, lava geometry, falling column |
| `tests/content-pass.test.ts` | 8 | New items/blocks in creative, fire-arrow leftover bucket, golden apple/potion effects (invis 3 min, regen potion 1 min), cobweb/fence collision, rails+minecart, flint TNT, fire-arrow ignite, clustered lava lakes |
| `tests/potion-effects-hud.test.ts` | 5 | Potion durations, `M:SS` countdown, HUD chip stack/hide, swirl UV row, FP particle overlay bounds/opacity |
| `tests/armor-hud.test.ts` | 7 | Vanilla leather/gold/iron/diamond piece+set totals, mixed equipment, HUD full/half/empty mapping, clamp 0–20, Fire/Lava still mitigated via the same `getArmorPoints` |
| `tests/heart-hud.test.ts` | 3 | 20 HP = 10 hearts, half-heart odd HP, shared armor/heart layout constants |
| `tests/menu-model.test.ts` | 3 | Offline server mock names/`0 / 300`, desktop bindings including chat `T` / `/`, play-time and setting formatters |
| `tests/mob-hurt-flash.test.ts` | 8 | Successful mob damage starts per-entity red tint; miss/zero/fire DOT do not; decay + restart; same-type isolation (geometry/texture shared, material/uniform not); three spiders; zombie+spider; owned-material dispose; fire overlay survives |
| `tests/fire-arrow-and-fire.test.ts` | 5 | Fire arrow only primes TNT / ignites living (no world fire), periodic burn + water extinguish, 6-plane fire mesh, animated fire strip, flint/fire-arrow icons and handheld models |
| `tests/tnt-minecart.test.ts` | 13 | Cargo `tntBlockId` for all three TNT types, live snapshot visual without respawn, texture keys, fire-arrow eject + profile, simulated fall 20/30 from eject Y, powerful/destructive not 20, floor before cap, rail-on-stone over void, chain `blockId`, off-rail 50% push |
| `tests/server/tnt-minecart.test.ts` | 5 | Two-client + late joiner cargo snapshot, fire arrow inside foreign iron block-claim, ordinary arrow no-ignite, fire-arrow rail-over-void fall ~20, off-rail 50% push snapshot |
| `tests/fire-contact-sunlight-minecart.test.ts` | 39 | Fire AABB contact vs leave, Fire vs Lava cadence, armor reduces Fire/Lava (no bypass), independent Fire Arrow timer, hostile daylight burn (all hostiles, shade/water/night/passive/player exempt), rail look-axis + EW visual yaw, 3D cart, W/S cap/coast/reverse, push projection, curve/slope/chunk-border, opaque inner floor, derail/off-rail inertia/gravity/friction/no-steer/recapture, Shift dismount edge + safe position, TNT insert of stored type, Flint does not prime cart cargo, Fire Arrow ejects primed TNT vs ordinary arrow via `PlayerArrowManager`, U-recipe + Recipe Book |
| `tests/hostile-spawn-balance.test.ts` | 8 | Surface night hostiles ≈ ×0.5, passive day rate independent of the night factor, cave hostiles in dark air not lava/water, min distance / floor / headroom, max 1 new cave hostile per chunk/event, density, respawn after death, global cap |
| `tests/block-selection-raycast.test.ts` | 22 | Screenshot rail empty-cell miss → Dirt; direct rail hit; plate/ladder/slab/stairs/fence pass-through; nearest actual AABB; chunk-border; face normal; shared outline/LMB target; minecart break/drop/ridden/TNT/priority/hitbox/pickup; Survival vs Creative loot helper; reach |
| `tests/chat-commands.test.ts` | 10 | Parse say vs command; registry names/aliases; gamemode s/c/0/1; time presets; give known/unknown; tp/seed/clear/kill/help; death messages; fade/history/Up-Down; overlay + typing Esc do not open pause |
| `tests/chat-layout.test.ts` | 4 | Top-left anchor; fixed open log height; ENTER/TAB/CHAT ON labels; hidden native scrollbar with wheel/touch pan-y |
| `tests/server/chat-channels.test.ts` | 8 | Global/nearby/clan routing, inclusive 3D radius 20, sender-only nearby, ClanService live membership, no replay, 128 reject, forged fields stripped |
| `tests/fire-overlay-hurt.test.ts` | 6 | FP fire overlay: two lower quads, translucent, UV animation without remesh; hurt flash/kick on real damage, time decay, look unchanged, bounded repeats |
| `tests/lava-bedrock-ore-pass.test.ts` | 10 | Stone cap Y=3, 20-seed pond bounds/depth/support/exposed-bedrock=0/enclosed waterline=0, Coal/Iron/Gold/Redstone ×2, Diamond ≈0.33× current, chunk-border determinism + generator-space neighbor walls, boundary-only enqueue + shore-break + cross-chunk 15/16, idle enclosed pond, ore Y/vein size |

Тесты выполняются в Node и не создают настоящий browser/WebGL context.

Targeted regression pass также подтвердил кодовые fixes:

- `jumped` true только на takeoff, поэтому удержание Space не начисляет exhaustion в каждом airborne tick;
- Survival sprint запрещён при hunger `≤ 6`, Creative не ограничен hunger;
- Creative player не является hostile AI target;
- mob melee использует 3D eye distance и voxel line of sight;
- base knockback игрока применяется только при `DamageResult.fullHurt`, включая absorption-only hit; ignored/differential hit не повторяют его.

## Что пока не покрыто автоматически

- full `Game` boot и lifecycle transitions;
- IndexedDB schema/transaction round trip;
- complete `SaveService`/IndexedDB save/load с player, drops и mobs;
- более широкий deterministic terrain snapshot corpus и chunk-boundary mesh regression;
- WebGL renderer, texture loading и missing-texture detection;
- DOM inventory end-to-end gestures;
- touch pointer capture, orientation change и safe-area devices;
- runtime melee/bow/mob/explosion chain без shield;
- полный `Game`-level redstone path от use/placement до chain explosion и save through `SaveService`;
- autosave при visibility/pagehide;
- Yandex SDK draft/debug-panel behavior;
- memory/performance soak.

Это P0 gaps, а не доказательство неработоспособности уже протестированных data systems.

## Выполненный browser smoke и responsive QA

На локальном dev server уже проверен базовый путь через управляемый Chromium:

- загрузка главного меню без runtime console errors;
- переход в список миров и форму создания;
- создание Survival мира с seed;
- появление terrain, HUD и hotbar;
- открытие/закрытие inventory (мир продолжает tick; WASD/look заблокированы);
- pause через `Esc` (simulation останавливается);
- «Сохранить и выйти»;
- появление мира в списке и повторная загрузка.
- загрузка сохранённого мира и respawn path;
- inventory/pause controls suppression;
- отсутствие console warnings/errors (`[]`) в финальном smoke;
- возврат viewport к исходному размеру после matrix.

Visual parity pass дополнительно использовал три детерминированные WebGL-сцены:

- Forest: пять перекрывающихся крон подтвердили полностью непрозрачные зелёные pixels leaves, сохранённые alpha holes и отдельную translucent water surface;
- Mobs: одновременно проверены cow, pig, chicken, sheep, zombie, skeleton, creeper и spider с локальными sheets, fur/eyes overlays и pivot hierarchy;
- Lever: floor/wall/ceiling pairs подтвердили неподвижную base, противоположные on/off handle angles и non-cube torch/wire/button/plate;
- после этих сцен в browser log не было runtime/WebGL warning/error, кроме служебных debug-сообщений Vite.

First-person/items pass добавил dev-only `?qaItem=` harness и реальный Survival smoke:

- пустая рука, apple, stone block, iron pickaxe, bow визуально проверены (историческая проверка щита больше не применима) как отдельная WebGL geometry, а не DOM-картинка;
- drops-сцена подтвердила textured generated items, atlas-cube block item и bounded stack copies;
- Q-drop в Survival уменьшил hotbar stack и создал тот же textured world visual;
- F3 после world + viewmodel passes показал `180 FPS`, frame `5.56 ms`, fixed `20 TPS`, `112290` triangles и `88` calls; item cache сохранил один generated texture;
- pointer-lock вызвал `WrongDocumentError` только при управляемом automation click в in-app browser; это ограничение среды автоматизации, не воспроизведённый runtime defect игры.

Feel/polish pass повторно проверен во встроенном браузере на локальном dev server:

- в реальном Creative-мире пустой main hand показывает компактную textured Steve arm, а apple/feather/coal/stick/sword скрывают отдельную руку и сохраняют читаемый контур;
- `?qaItem=` подтвердил одинаковую cached generated geometry для held/dropped item, глубину и stack copies; stone остаётся настоящим atlas cube;
- `?qaItem=iron_pickaxe` — isolated inspect (front, центр, без bob/swing, orthographic); overlay печатает spans/UV/depth;
- `?qaItem=iron_pickaxe&qaSideDebug=1` — textured front, dim back, стороны UP red / DOWN green / LEFT blue / RIGHT yellow;
- `?qaItem=iron_pickaxe&qaView=left` / `qaView=right` / `qaView=back` — лёгкий угол и тыл;
- `?qaItem=iron_pickaxe&qaView=held&pose=idle` — first-person; overlay печатает camera FOV/aspect, matrices, axis stages, silhouette landmarks `screen01` и F2 2048×1152 comparison (proposed vanilla не applied; comparison camera фиксирована на F2 16:9 FOV70). Residual idle bob заморожен. `held*` knobs работают только здесь;
- `?qaPose=subtle|balanced|stronger` — QA candidate shared pose (не production). Можно сузить отдельным `held*`;
- `?qaPoseCompare=1&qaView=held&pose=idle&qaPose=balanced` — цикл 1–8 / `[` `]` по pickaxe, sword, coal, arrow, stick, apple, bow, torch без правки query;
- `?qaItem=iron_pickaxe&qaView=held&pose=idle` — live pose panel справа: sliders/numeric для X/Y/Z/Pitch/Yaw/Roll/Scale, RESET production (`0.67, -0.29, -0.70` / `1, -90, 34` / `0.60`) / subtle/balanced/stronger, COPY POSE/QUERY/TS. Смена предмета pose не сбрасывает. Только DEV;
- `?qaItem=iron_pickaxe&qaView=held&pose=idle&heldScale=0.60&heldX=0.67&heldY=-0.29&heldZ=-0.70&heldPitch=1&heldYaw=-90&heldRoll=34` — `held*` knobs работают только при `qaView=held`;
- bow standby/partial/full используют локальные `bow_pulling_0/1/2` textures, vanilla pull thresholds `0.65/0.9`, movement slowdown и плавный FOV zoom. Mesh лука не изгибается.

Minecraft generated-item geometry audit (локальный visual QA всё ещё нужен):

- `diamond_sword`, `iron_pickaxe`, `stick` — handheld sprite, видна FRONT texture, тонкий depth; `iron_pickaxe.png` 32×32 даёт 104 merged side spans (много 1-texel на диагонали — это контур, не баг merge);
- `coal`, `apple`, `arrow` — generated sprite, не voxel cubes и не projectile mesh;
- `torch` — held generated sprite, placed world cuboid без изменений;
- `lever` — held generated sprite from `block/lever.png` (vanilla 1.21.8 item JSON); placed lever base+handle;
- `ladder` — held generated sprite from `block/ladder.png`; placed thin plane on N/S/E/W support;
- `oak_door` — held generated composite of upper+lower block textures; placed 3/16 cuboid with half/hinge UV;
- `bow` — texture stages на том же generated mesh;
- `stone` — atlas cube control.
- `?qaItem=lever&qaView=held`, `?qaItem=ladder&qaView=held`, `?qaItem=oak_door&qaView=held`.
- `?qaArrow=1` показал три real-texture arrow visuals на разных траекториях с общей physics update;
- mob QA спереди/сзади/сбоку подтвердил длинные base sheep legs под коротким wool overlay, readable two-sided skeleton ribs и чистый zombie headwear cutout;
- `?qaTime=night` ставит факел, соседние plants и каменный навес, чтобы был виден block light.
- Mass TNT: F3 строка `boom Q pending/processed vx destroyed · cpu/relight ms sky N`. Одиночный TNT должен закрыться за один tick; 32/64 — очередь дренируется без зависания вкладки. Radius/power/cap не уменьшались.
- F3 в реальном forest-мире: около `178–180 FPS`, frame `5.56 ms`, p95 `5.70 ms`, fixed `20 TPS`, tick примерно `0.94–1.16 ms`, `81/81` chunks, `137358` faces, `125852` triangles, `96` calls и `16` mobs;
- browser automation не смог синтетически отправить pointer-lock movement через доступный locator API. Camera regression поэтому отдельно доказан unit test: изменение input между fixed ticks сразу меняет render camera; физический fast-mouse smoke на целевом устройстве остаётся обязательным.

Последний CPU benchmark после vegetation/projectile pass:

```text
generation: avg 15.400 ms, p95 18.375 ms, max 22.401 ms
meshing:    avg 18.222 ms, p95 23.071 ms, max 47.373 ms
scan:       avg 16.728 ms, p95 21.610 ms, max 27.269 ms
geometry:   avg  1.479 ms, p95  2.041 ms, max 19.774 ms
mob tick:   avg  0.896 ms, p95  1.650 ms, max  2.643 ms (24 mobs)
faces:      233331 across the benchmark world
```

Responsive pass дополнительно выполнен на всех заданных размерах:

- desktop: `1920×1080`, `1366×768`, `1280×720`, `1024×768` и малое окно;
- mobile landscape: `932×430`, `844×390`, `800×360`, `768×360`, `740×360`, `720×360`, `667×375`;
- на каждом размере прошли visibility/count checks ключевых UI элементов;
- на representative `667×375` визуально проверены inventory, pause и settings;
- в portrait визуально проверен fullscreen rotate overlay.

Во время responsive QA touch look/joystick/actions оказались поверх menus/modals. Дефект исправлен: `controls-suppressed` скрывает gameplay controls вне активной игры.

Во время smoke был найден и исправлен бесконечный рост генерации на границе chunk meshing: lookup соседнего face больше не создаёт новый chunk. Это хороший regression candidate для будущего integration test.

Browser viewport matrix закрывает layout baseline, но не заменяет реальные Safari/iOS/Android, multi-touch и Yandex draft. После изменений main loop, combat, entities, redstone или rendering страницу нужно полностью reload-ить до следующей оценки.

## Desktop manual matrix

Все обязательные размеры уже прошли visibility/count checks:

- `1920×1080`;
- `1366×768`;
- `1280×720`;
- `1024×768`;
- небольшое свободно изменяемое окно.

Следующие functional scenarios всё ещё нужно полноценно пройти, особенно после финальной сборки:

1. loading → main menu, нет горизонтального/вертикального scroll;
2. create/list/load/delete world;
3. pointer lock acquire/release, blur и `Esc`; закрытие inventory по E/Close и pause «Продолжить» сразу возвращают lock без повторного click по canvas; Esc из gameplay открывает pause с видимым курсором;
4. WASD, jump, Shift sprint (земля) / descend (полёт), Ctrl fly sprint, double Space Creative flight, C sneak, edge protection, step/slab/chest collision;
5. mine/place, 1.9-like break times, thin torch/button/door/ladder, stairs/slabs (half/double, facing, top stairs), запрет placement внутри игрока;
6. hotbar `1–9` и wheel, Q-drop/pickup;
7. inventory left/right click, armor/off-hand, crafting 2×2/3×3;
8. chest model/facing/lid, chest/furnace/crafting GUI (без Creative catalog), Recipe Book, block destruction drops contents;
9. food, fall/water/lava/cactus damage, death, respawn и bed spawn;
10. classic melee/hurt resistance/crit+sprint, sword blocking, отсутствие shield/attack indicator, bow with/without arrow;
11. passive/hostile spawn, skeleton shot, creeper fuse/explosion, loot pickup, mob 1-block step-up, zombie limbs;
12. lever/button/plate → dust levels → primed TNT gravity/fuse/explosion/chain, falling sand entity, torch block light;
13. F3 overlay, viewmodel без shield, settings FOV/sensitivity/render distance/volume;
14. pause/background/resume without hidden simulation;
15. save/quit/reload and world/redstone/block-state/falling-block comparison.

## Stairs / slabs / special icons visual QA

Последний pass перед merge ветки `cursor/minecraft-item-pipeline-rework-935a`. Полный checklist также в `docs/reports/2026-08-22_stairs-slabs-special-icons-pass.md`.

Stairs:

- oak + birch/spruce, cobblestone, bricks, stone bricks;
- facing N/S/E/W, bottom и top half;
- серия вверх и вниз обычным WASD (не climb);
- боковое столкновение, jump, corner join;
- `stone_stairs` нет в Creative/крафте.

Slabs:

- bottom / top / double merge одинакового материала;
- разные материалы не merge;
- стоять на 0.5, проходить под top slab;
- held и icon — half, не full cube.

Pressure plates:

- oak и stone: thin model, placement на верхнюю опору, icon, activation.

Icons:

- Creative / survival inventory / hotbar;
- special 3D icons максимально крупные в slot (auto-fit, не мелкий padding);
- stairs/slabs/button/plates не почти чёрные: oak/birch/brick/stone цвета как у texture/held;
- `stone_button` не stone cube;
- ordinary cubes без regression;
- held generated pose без изменений.

Creative scroll:

- прокрутить каталог вниз, взять/положить/shift-click — scroll не прыгает наверх.

Ladder:

- стена 5–10 блоков, лестницы вверх;
- лицом + W вверх; спиной + S вверх;
- no input — медленно вниз; C sneak — удержание;
- от стены — отцепиться; падение на ladder — clamp;
- верх/низ; N/S/E/W; stairs рядом не дают climb.

## Container UI / Recipe Book / Creative flight

Полный checklist: `docs/reports/2026-08-22_container-ui-recipebook-creative-flight.md`.

Chest: facing N/S/E/W latch/front toward player, entity texture, lid opens up, lid interior visible, no chunk cube under entity, 27 slots, Survival и Creative GUI одинаковы (без Creative catalog), left/right/shift clicks, held/icon через canonical special_preview.

Furnace: input / flame / fuel / arrow / output, **без Recipe Book**, facing N/S/E/W, lit front + torch light while burning, GUI icon = furnace_front, progress live while GUI open, shift-click routing.

Crafting: 3×3 → arrow → result, close возвращает grid, Recipe Book (left panel + craft-row book button + icon tabs), transactional A→B, ghost ≠ stack.

Creative E: вкладки Каталог (catalog + scrollbar gutter + 9 hotbar) / Инвентарь (armor silhouettes, без offhand, 3×9 + hotbar), без giant / overflowing slots.

Flight: только Creative, double Space 7 ticks, Space/Shift высота, Ctrl sprint, landing off, walls/ceiling, ladder не перехватывает, Survival — только прыжок.

Pointer lock: close E / chest / furnace / crafting / Continue / Esc overlay без второго flow.

## Mobile/touch manual matrix

Все landscape targets из platform checklist прошли browser visibility/count checks:

- `932×430`;
- `844×390`;
- `800×360`;
- `768×360`;
- `740×360`;
- `720×360`;
- `667×375`.

На `667×375` inventory/pause/settings уже прошли representative visual QA, portrait overlay также подтверждён. На реальных устройствах всё ещё проверить:

- joystick reaches full movement vector and releases on pointercancel;
- look zone не конфликтует с action buttons;
- mine/use hold и release не «залипают»;
- jump/sprint/sneak toggles понятны и доступны;
- inventory/pause buttons не перекрываются safe-area/notch;
- все 9 hotbar slots видимы и нажимаются;
- health/hunger и critical UI не закрыты controls;
- inventory помещается по высоте `360 px`, нужные sections scrollable;
- multi-touch movement + look + action работает;
- portrait показывает rotate overlay;
- возврат в landscape не пересоздаёт мир, не теряет open-state/save и не запускает background simulation.

Responsive browser layout считается пройденным; реальные Safari/iOS и Android tests остаются обязательными.

## Save/load regression scenario

Создать фиксированный seed, затем:

1. добыть блоки по обе стороны chunk boundary;
2. поставить несколько blocks, chest, furnace и bed;
3. положить уникальные stacks в chest/furnace, экипировать armor; проверить legacy shield migration;
4. выбросить item и оставить его неподобранным;
5. дождаться/создать mobs, нанести одному damage;
6. включить lever/button, запустить TNT и сохранить мир с незавершённым fuse;
7. изменить позицию, view, health/hunger и selected slot;
8. дождаться autosave, затем save-and-quit;
9. reload страницы и загрузить мир;
10. сравнить все перечисленные fields, active sources/remaining fuse и отсутствие duplicated entities/items;
11. повторить после pagehide/background и после forced tab close.

Отдельно повредить один inventory/container/mob record в test fixture: список миров и остальные records должны продолжить загружаться.

## Seeded world checks

Для каждого test seed полезно фиксировать не screenshot всей карты, а небольшую стабильную выборку:

- numeric seed;
- biome/height для известных coordinates;
- hash нескольких chunk block arrays;
- наличие каждой ore только в разрешённом Y range;
- отсутствие out-of-range block IDs;
- одинаковый результат для нового `TerrainGenerator(seed)`;
- корректность floor division около X/Z `-1`, `-16`, `-17`, `0`, `15`, `16`.

Decoration у края chunk нужно проверять отдельно, потому что текущий placer намеренно не строит дерево через соседний chunk.

Worldgen mountains/caves/density (`tests/worldgen-terrain.test.ts`, `npm run benchmark:worldgen`):

- same seed → identical heights/caves/trees/cacti; other seed → different terrain;
- surface in `58–84`, sea `63`, generated peaks capped by `MAX_GENERATED_SURFACE = 84` (independent of `WORLD_HEIGHT = 256`);
- mountain contribution `+10…+20` на части мира, не на каждом chunk;
- neighbor height delta ≤ 4, в том числе на biome borders и chunk borders;
- bedrock `Y 0–2` sealed with Stone cap `Y=3`; caves never carve cap; extra ~15 underground vs old surface~49;
- cave networks cross `x=15|16`; connected-component size/width vs swiss-cheese ratio;
- **no 1×1 / 1–2 surface cave pinholes** on plains/forest/desert/mountains; ordinary caves keep `CAVE_ROOF_DEPTH = 4` under the 3×3 local min surface;
- Forest oak ≈ 35–50% old count; Desert cactus ≈ 20–30% old count;
- ores only inside shifted `ORE_RULES` bands, including new deep stone; Coal/Iron/Gold/Redstone vein **attempts ×2**; Diamond **≈ current/3** (`veins: 1` + `extraVeinChance: 1/3`); vein `size` unchanged;
- small irregular **enclosed** cave lava ponds (depth ≤ 3, bounded footprint, Stone shore above waterline, no open cave-edge escape, generator-space chunk-border validation, ordinary pond queue 0);
- spawn on plains grass above sea, not mountain/cave/desert;
- old modification linear indices still restore after `WORLD_HEIGHT` 80→96→256.

DEV: `?worldgenDebug=1` appends `surfaceY=` / `mtn=` / `hills=` / `cave=` / `cap=` / `blk=` on the chunk HUD. Visual QA только на **новых** мирах: сохранённые deltas не мигрируются, unexplored chunks получают новый generator.

```bash
npm run benchmark:worldgen
```

CPU-only (no GPU FPS). Compare plains/forest/desert chunk ms and 81-chunk batch with the numbers in `docs/reports/2026-08-23_worldgen-mountains-caves-density.md`.

Fluids (`tests/fluids.test.ts`, `tests/fluid-routing.test.ts`, `tests/fluid-timing.test.ts`, `tests/bucket-interaction.test.ts`, `tests/fluid-surface.test.ts`, `tests/fluid-streaming.test.ts`, `npm run benchmark:fluids`):

- exact causal first-arrival ticks: Water5/10/15/20, Lava30/60/90; timing fixture freezes CPU-budget clock only, arrivals are measured by `world.tickNumber`, not FPS;
- real parallel fronts, generic edit notifications and legacy+1 calls cannot shorten material delay; removed/recreated cells cannot inherit extracted tickets;
- empty bucket uses the same DDA with liquid-stop option, rejects flowing/falling foreground, solid occlusion and out-of-reach sources; default targeting still skips fluids;
- source pickup/placement, gradual drain, deferred Lava emission removal, Survival stack/full-inventory fallback and Creative active-slot behavior; max stacks16/1/1; legacy player bucket stacks preserved;
- water falls before spreading and reaches exact flat levels `7..1`, then Air;
- lava falls and reaches exact overworld flat levels `6,4,2`, then Air;
- bounded flow-cost routing can turn, excludes more expensive initial directions and keeps equal-minimum ties;
- a filled falling column remains down-only; landing starts a new range, so total original-source distance may exceed 7/3 without a global cap;
- removing a source dries flowing water, queue reaches 0 and 100 late ticks write 0;
- water + lava source → obsidian; water + flowing lava → cobblestone;
- flow continues across a loaded chunk border;
- queue stays ≤ 2048 and per-tick updates ≤ 48;
- render uses four corner heights, culls same-fluid internals, and keeps chunk-border corners identical;
- settled water/lava extra ticks write 0; distant fluids pause and resume;
- water/lava level-only changes skip relight; water flood does not queue a lighting region;
- deterministic terraced-hill stats record initial branches, cells/Y, footprint, queue peak, writes, settle and late writes for BEFORE/AFTER comparison;
- current clean baseline does **not** satisfy the old `<8 s` radius-6 near-hole assertion: fluid/no-fluid simulations report the same existing lighting-streaming issue (`14.816–22.233 s` depending scenario). `WORLD_LIGHT_BUDGET_MS = 2` remains unchanged; this pass does not hide it by raising budgets.

Follow-up browser gate: current Browser connection works, but navigation/reload of the local game was denied by its URL security policy. No bypass; real cadence/pickup/drain/light gameplay QA is still required. See `docs/reports/2026-08-27_fluid-timing-and-bucket-interaction.md` for the remaining manual matrix and full validation results.

```bash
npm run benchmark:fluids
```

## Combat/entity regression scenarios

- Удар рукой/sword/pickaxe/shovel/axe всегда с полным damage; quick switch не сбрасывает несуществующий cooldown.
- Falling crit ×1.5 совместим со sprint; equal/weaker hits в первой половине hurt window ignored, stronger damage — difference.
- Hold-use sword включает block/pose/movement ×0.2; пустая рука/axe не блокируют; bow draw сохраняет свой slowdown. Shield отсутствует.
- Melee/projectile damage проходит через shared hurt gate и classic armor; base melee KB только fullHurt, extra sprint отдельно. Legacy shield не восстанавливается.
- Bow: слишком короткое удержание не стреляет, Survival требует arrow, Creative не требует.
- Arrow сталкивается с ближайшим mob/block и не проходит сквозь wall.
- Каждый passive loot stack валиден для item registry.
- Skeleton projectile наносит player damage; Creative игнорирует damage.
- Creeper fuse отменяется/продолжается по ожидаемому range, explosion не ломает bedrock/слишком hard blocks.
- Redstone dust показывает `15, 14, …, 0`, timed button гаснет, plate реагирует на player/mob/drop и powered TNT detonates after 80 ticks.
- Save/restore сохраняет source/fuse state, но пересчитывает derived wire power; взрывом primed TNT запускает chain.
- Mob death/remove/dispose не оставляет scene children; repeated world load не увеличивает entity count.

## Performance/soak

DEV overlay: `?perf=1` — FPS, frame/tick p95/p99/max, SIM player/mobs/world/combat/entities/other, job counts, LAST SPIKE with **age**, READY MESH STARVATION > 500 ms (readyWanted wait, not litAt), PLAYER-VISIBLE `WANTED→VISIBLE` / `READY-WANTED→MESH` histograms plus separate PREFETCH HISTORY (`lit→meshStart`). Chunk streaming inspector (PLAYER/FRONT CHUNK, halo, DEPENDENCY CHAIN, GEN/LIGHT/MESH ready vs blocked, LIGHT `skipsBlockedHead` / `criticalBlocked`, `queuedObsolete` = pending outside wanted). Не логирует console каждый кадр. F8 цветная сетка, F7 light view, F9 freeze front chunk (CURRENT STATE vs LAST WANTED PERIOD; CURRENTLY NOT WANTED if outside mesh radius). Prefetch vs player-visible: `docs/reports/2026-08-23_chunk-streaming-inspector.md`. Mesh starvation: `docs/reports/2026-08-23_chunk-streaming-starvation-fix.md`. Lighting halo flood skip: `docs/reports/2026-08-23_lighting-halo-scheduler-starvation.md`. Scripted:

- `?perf=1&perfScenario=CREATIVE_BREAK_STRESS` — 100 canonical `applyBlockBatch` air mutations after world ready;
- `?perf=1&perfScenario=MOB_SMOOTHNESS` — one cow with interpolated visual sample.

CPU streaming scheduler (no GPU):

```bash
npm run benchmark:streaming
```

Минимальный soak — 15 минут активной игры:

- двигаться по прямой достаточно далеко для repeated ensure/prune;
- менять render distance `2 → 6 → 2`;
- добывать/ставить blocks и создавать dirty chunks;
- держать passive/hostile populations близко к caps;
- вызвать несколько explosions и много drops;
- выполнить несколько autosaves и один reload.

Собирать минимум:

- FPS и подтверждение fixed `20 TPS`;
- loaded chunk count и rendered face count из F3;
- dropped item/mob/projectile counts;
- `performance.memory` там, где API доступен;
- long tasks, frame spikes, console errors и unhandled rejections;
- save duration/size.

- Rapid Creative break: держать ломание по площадке; FPS не должен уходить в устойчивые 0–10; F3/`?perf=1` last spike не multi-hundred-ms mesh-per-block.
- Мобы при 60+ Hz: ходьба/поворот без 20 FPS steps (AI decisions остаются дискретными).
- World entry: loading overlay с живым percent до PLAYING; первый gameplay кадр в уже мешнутой зоне, без провала в пустоту.
- Бег вперёд 30–60 с: recurring multi-frame stalls без категории в perf overlay — регресс.

Failure signs: монотонный рост scene children после pruning/load, duplicated pickups, autosave backlog, постоянные multi-frame mesh stalls и значимый drift от 20 TPS.

## Production/archive validation

Финальный production check после feel/polish pass пройден: `63` модуля, `164` файла, `0.90 MiB` uncompressed; main JS `693.81 kB` (`184.82 kB` gzip), CSS `12.90 kB` (`3.82 kB` gzip). Dev-only item/arrow/biome QA harness symbols в `dist` отсутствуют. После каждого следующего `npm run build` повторно проверить:

- `dist/index.html` существует в корне;
- paths relative и работают при размещении не в `/`;
- `/sdk.js` остаётся platform path и local absence не блокирует меню;
- нет `.ts`, `.map`, `.psd`, raw source pack, tests и docs;
- нет имён с пробелами или кириллицей;
- uncompressed total укладывается в project budget и официальный лимит;
- high-risk assets из `ASSET_AUDIT.md` отсутствуют;
- hard reload direct entry не даёт 404;
- Yandex draft debug panel видит ready/gameplay calls в правильные моменты.

## Правило завершения P0 regression

Изменение считается проверенным для release branch, когда:

- typecheck, все tests, build, size и archive checks green;
- основной desktop smoke green;
- browser viewport matrix, representative mobile landscape и portrait overlay green;
- real-device touch/rotation smoke green;
- save/load round trip green;
- нет новых console errors/unhandled rejections;
- известное ограничение либо исправлено, либо честно записано в `PROJECT_STATE.md`/report и не является moderation blocker.
