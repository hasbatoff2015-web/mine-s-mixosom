# Plugins

Phase 8 is a **server-only plugin platform**. Builtin Anarchy plugins (permissions, TPA, spawn, home, friends, trade, menu, back, RTP, claims, holograms, wand, world-events, AutoMine, Economy, Auction House, Clans, Buyers, Duels, Kits) now load from `server/builtin-plugins/` unless `FC_NO_BUILTIN_PLUGINS=1`. `/kit` stores definitions and the one-time start ledger in `plugin-data/kit/store`.

Plugins talk to the Anarchy server through `ServerAPI`. They never run in the browser, Singleplayer, or the client bundle.

```text
Shared Game Core (GameplayKernel, useInteraction, VoxelWorld)
        │
        │  semantic decision points (break / place / damage / …)
        ▼
ServerGameplay / WorldInstance  (plugin event adapter)
        │
        ▼
EventBus  ──►  Plugins
        │
        └──►  Network (normal game state only)
```

## Trust model

Installing a plugin gives it **server-level authority** through the runtime. This is not a sandbox. Do not load code you do not trust. There is no marketplace, package manager, or remote installer.

## Server only

- Loaded by `AnarchyServer` after the world is READY, before the WebSocket listener is marked ready.
- Missing `server/plugins/` is fine. The server still starts.
- Singleplayer (`Game`) never imports `PluginManager`.
- Clients receive ordinary protocol messages. Plugins cannot send raw packets. Builtin claims denied-build feedback uses WorldInstance `ClaimBoundaryNetwork` (`claim_boundary` to one player), the same pattern as holograms. Successful iron/gold/diamond block-claims and overlap denies reuse that same unicast.

Restart the server to pick up **source file** changes. In-game `/plugins reload <name>` re-runs disable → cleanup → load → enable on the same instance. Failed plugins still need a restart.

## Lifecycle

```text
discover → load (onLoad once) → enable (onEnable once) → active → disable (onDisable once)
```

Guarantees:

- `onLoad` runs at most once per plugin instance.
- `onEnable` runs at most once. `enableAll()` is idempotent.
- `onDisable` runs at most once. Disable removes commands, listeners, and timers.
- A failed plugin is marked `failed`, logged with its name, and does not stop the server or other plugins.
- Disable is terminal for that instance. Restart the server (or register a new instance) to enable again.

Startup:

```text
load world → initialize gameplay / EventBus → discover+load plugins → enable plugins → listen / READY
```

Shutdown:

```text
disable plugins (flush registrations/tasks) → save world → close connections
```

`onLoad` / `onEnable` may return a Promise. The server waits up to **2 seconds**, then fails that plugin. Gameplay event handlers must be **synchronous**. A returned Promise is not awaited and is logged once per event name.

## Installation

`npm run dev:server` loads plugins from **`server/plugins/`** (`FC_PLUGIN_DIR` / `PLUGIN_DIR`). That is the live production discovery path.

- top-level `*.ts` / `*.js` / `*.mjs`
- skip `_` prefixed files, README, `.gitkeep`
- export `plugin`, or `default` (object or factory function)
- missing directory is fine — the server still starts
- `/hello` is **not** a built-in. Stock `server/plugins/` is empty on purpose. Core Anarchy plugins live in `server/builtin-plugins/` and are registered by `WorldInstance.loadPlugins()`.

The canonical example is `server/plugin-examples/hello.ts`. It is **not** auto-loaded. Broken/invalid modules stay under `tests/server/fixtures/plugins/` and must not be used as `FC_PLUGIN_DIR` for ordinary QA.

Local QA (pick one):

```bash
cp server/plugin-examples/hello.ts server/plugins/hello.ts
# restart npm run dev:server
```

or:

```bash
FC_EXAMPLE_PLUGIN=1 npm run dev:server
```

Do not commit a default `server/plugins/hello.ts`. Do not point `FC_PLUGIN_DIR` at `tests/server/fixtures/plugins` — that folder also contains broken/invalid fixtures.

```ts
import type { Plugin } from '../PluginManager';

export const plugin: Plugin = {
  name: 'example',
  version: '1.0.0',
  apiVersion: 1,
  onEnable(api) {
    api.registerCommand({
      name: 'hello',
      usage: '/hello',
      description: 'Example plugin ping',
      execute: (_args, sender) => ({ ok: true, lines: [`Hello, ${sender.name}`] }),
    });
    api.registerEvent('playerJoin', (event) => {
      api.log(`join ${event.name}`);
    });
  },
};
```

Env:

- `FC_PLUGIN_DIR` / `PLUGIN_DIR` — override the live plugin directory
- `FC_EXAMPLE_PLUGIN=1` — register the bundled example without copying it into `server/plugins/`
- `FC_OPERATORS` — comma-separated player names treated as OP (seeded into PermissionService, cannot `/deop`)
- `FC_NO_BUILTIN_PLUGINS=1` — skip permissions/TPA/home/claims/holograms/AutoMine/economy/auction/clan/buyer pack

## Permissions

`CommandRegistry` still accepts legacy `permission: 'operator'`. Any other string is a permission node (`home.use`, `plugins.manage`, `server.*`). OP (`/op`, `FC_OPERATORS`) matches every node. Default/moderator/admin/vip/premium roles exist as infrastructure; vip/premium are not auto-assigned.

The server process stdin is a `ConsoleCommandSender` (`kind: 'console'`). It is not a player, not `FC_OPERATORS`, and not a PermissionService role. `hasPermission` is always true, so `op Misha` and `/op Misha` both run through the same `CommandRegistry`. Replies go to stdout. Unknown commands print `Unknown command ...` and do not stop the process.

In-game: `/permissions help`, `/op`, `/deop`, `/plugins help`. Server terminal: `op`, `plugins`, `permissions roles` (leading `/` optional).

## Builtin Anarchy plugins

| Plugin | Commands | Persistent data |
| --- | --- | --- |
| permissions | `/permissions`, `/op`, `/deop` | `plugin-data/permissions.json` |
| plugin-admin | `/plugins` | — |
| tpa | `/tpa`, `/tpahere`, `/tpaccept`, `/tpdeny` | config |
| spawn | `/spawn`, `/setspawn` | world spawn + config |
| home | `/home`, `/sethome`, `/homes`, `/delhome` | `plugin-data/home/homes.json` (max 3 ordinary homes via `HomeService` / `HOME_MAX_DEFAULT`) |
| back | `/back` | memory (teleport history) |
| rtp | `/rtp` | config |
| rtpportal | `/rtpportal` | `plugin-data/rtpportal/portals.json` |
| claims | `/claim` | `plugin-data/claims/claims.json` (optional `anchor` + `blockClaimSeq`) |
| holograms | `/holograms` (`/hologram reset`) | `plugin-data/holograms/holograms.json` (lines + font/size/style + background + billboard/yaw + timer) |
| wand | `/wand`, `/wand clear` | memory (selection + wand mode) |
| world-events | `/events` | `plugin-data/world-events/state.json` + `plugin-data/config/world-events.json` |
| automine | `/automine` | `plugin-data/automine/automines.json` (+ `originals/<name>.json`) |
| economy | `/balance`, `/bal`, `/pay`, `/baltop`, `/transactions`, `/eco` | `plugin-data/economy/balances.json`, `transactions.json`, `placed-blocks.json` |
| daily-rewards | `/dailyreward` | `plugin-data/config/daily-rewards.json` (amounts only; payouts are not stored here) |
| auction | `/ah`, `/ah sell`, `/ah list` (`/auction`, `/auctionhouse`) | `plugin-data/auction/listings.json` |
| clan | `/clans`, `/clan create|delete|add|accept|leave|makeleader|kick` | `plugin-data/clans/clans.json` |
| buyer | `/buyer create|move|delete|list` (`/buyers`, `/скупщик`) | `plugin-data/buyers/buyers.json` |
| friends | `/friends` | `plugin-data/friends/friends.json` |
| trade | `/trade` | memory (active sessions) |
| menu | `/menu` (`/меню`) | — |

`/tp <x> <y> <z>` remains a builtin and is not replaced by TPA.

## Economy (Мегакоин)

`EconomyService` (`server/services/economy.ts`) is the only balance API. Buyer NPCs, Auction House, Clans, and player Trade call it (`deposit` / `withdraw` / `transfer` / `settle` / `hasBalance`); they must not read `balances.json` themselves.

- Currency display name: **Мегакоин** / **Мегакоинов**. Internal plugin name: `economy`.
- New player: **100**. Maximum: **999 999 999**. Integers only. Negative balances are rejected. Deposit that would exceed the max is rejected (no clamp, no overflow).
- Identity: `playerId` (UUID). Display names are cached for `/baltop` and `/pay`; they are not the storage key. `/pay` may target an offline stored profile.
- Persistence: `plugin-data/economy/balances.json` (balance + display name + **kills**), `transactions.json`, `placed-blocks.json`. Missing `kills` loads as 0.
- Transactions: every balance change writes a row (`transactionId`, `type`, `amount`, `balanceBefore`/`After`, `reason`, `timestamp`, optional `relatedPlayerId` / `pairId`). Transfers write two linked rows and are atomic. Kill increments do **not** write a transaction row.
- Reasons include `BLOCK_BREAK`, `MOB_KILL`, `PLAYER_KILL`, `PLAYER_TRANSFER`, `ADMIN_*`, `TRADER_*`, `AUCTION_*`, `TRADE`, `OTHER`.
- Block rewards (natural / AutoMine-generated only): Dirt/Grass/Sand/Gravel/Clay/Sandstone **1**, Stone **2**, logs **3**, Coal Ore **8**, Diamond Ore **25**. Player-placed copies pay **0**. TNT / explosion `blockBroken` (no `playerId`) pays **0**. AutoMine fill uses `applyBlockBatch` (not `blockPlaced`) and clears placed marks so regenerated ore pays through the same table.
- Mob rewards: chicken 2, pig/sheep 3, cow 4, spider 8, zombie 10, skeleton 12, creeper 15. Unknown kinds pay 0. One `entityId` cannot be rewarded twice.
- PvP: killer receives `floor(victimBalance * 0.10)`, victim loses that amount, atomic, reason `PLAYER_KILL`. Balance 0 or 1 → 0. Same killer→victim pair has a **5 minute** anti-farm cooldown (PvP itself is unchanged). Duplicate `entityDeath` for the same death does not double-pay. Persistent kill statistic is separate: `recordPvpKill` increments `kills` even when the money reward is on cooldown; mob deaths never call it. Clan/menu rankings read `getKills` / `rankPlayers`.
- Commands: `/balance` `/bal`, `/pay`, `/baltop`, `/transactions`, `/eco give|take|set|reset|balance|transactions`. `/balance` and `/pay` требуют `economy.balance` / `economy.pay` и обычному игроку не выдаются. OP и admin сохраняют доступ.
- Permissions: `economy.balance`, `economy.pay`, `economy.baltop`, `economy.transactions`, `economy.admin`, `economy.*`. Default role gets `economy.baltop` and `economy.transactions`. Admin role gets `economy.*`. OP bypasses via PermissionService.

## Daily rewards

Builtin plugin `daily-rewards` (`server/builtin-plugins/dailyRewards.ts`). It is server-only. There is no client window and no new gameplay packet. A successful payout is one personal system line: `🎁 Награда за ежедневный вход: +50 Мегакоинов.` The number is the committed PostgreSQL amount. `already_claimed`, a database error, and the balance cap do not send that line.

The reward is for a successful join, or for a player who is still online when the Moscow calendar day changes. No play time, ad, or quest is required. The calendar is `Europe/Moscow`, not the VPS zone and not the browser zone. Anarchy, Survival, and Peaceful each have their own series and their own payout. The id is the server UUID, including guests. The nickname is not the id.

Joins and the midnight sweep share one queue. One plugin instance runs at most four `claimDailyReward` calls at once. One player has at most one of those calls in flight, even when the Moscow date changes while the previous day is still running. The same player and Moscow date are one task. The series is read when a slot starts, so a config change applies before PostgreSQL and not inside an open transaction. A database error or the balance cap waits 30 seconds, then 60, then 120, then 300. A new join uses that same wait. `/dailyreward disable` drops tasks that have not started. An SQL call that already started may commit and does not pay twice. While the builtin plugin itself is disabled, it sends no chat. If the player was offline at commit, the process remembers one notice until the next join or until that same plugin instance is enabled again. The notice does not survive a process crash and is not a second payout.

`/dailyreward status` and `/dailyreward series` show the current mode, backend, timezone, and series. `/dailyreward help` lists the commands. `/dailyreward enable`, `/dailyreward disable`, and `/dailyreward set <день> <сумма>` require `dailyreward.manage`. OP and the console pass that check through the existing permission service. `set` changes an existing level or appends the next level. It does not leave a gap. Changes apply on the next claim without a restart. Defaults are `enabled: false` and `seriesJson: []`, so a fresh install pays nothing.

The plugin does not pay on the JSON wallet. Enable is refused unless the process backend is PostgreSQL and a read against that database succeeds. A damaged series pays nothing and is not rewritten into a guessed list. Replacing day 1 is an explicit admin command.

Timers and the join listener are registered through `ServerAPI` and removed on disable and reload. The payout itself is `MegacoinService.claimDailyReward`. See `docs/POSTGRESQL.md`.

## Auction House

Builtin plugin `auction` + `AuctionService` (`server/services/auction.ts`). This is a **fixed-price** listing market, not bidding. It does **not** create a second wallet: every purchase is `EconomyService.settle(buyer, seller, price, 'AUCTION_PURCHASE', 'AUCTION_SALE', listingId)`. No fee, no tax.

- Commands: `/ah` (browse others), `/ah sell` (list from inventory), `/ah list` (own active + returnable). Aliases: `/auction`, `/auctionhouse`.
- Permissions: `auction.use`, `auction.sell`, `auction.buy`, `auction.list`, `auction.*`. Default role gets the four player nodes. Admin gets `auction.*`. OP bypass.
- GUI is the existing inventory/chest chrome (`mc-backdrop` / `mc-panel` / `mc-slot` / `mc-close`, item icons, `attachItemTooltip`). Not the Frontier Cubes menu cards. Close: top-right ×, Cancel where shown, key **E** (unless a search/price field is focused).
- Screens: browse (27 slots/page, newest first, search, **Обновить**), buy confirm, sell-pick (player inventory + hotbar), sell-confirm (`−` / item / `+` with stack count on the icon), mine, manage (cancel / relist), relist price, claim. `CANCELLED` / `EXPIRED` cells in `/ah list` use a muted red slot and a yellow hover hint «Заберите этот предмет».
- Listing lifetime: `expiresAt = createdAt + 2 days`. Server `expireDue` runs on a 1s plugin timer and on every action / load. `ACTIVE` → `EXPIRED` (returnable). Items are **not** auto-returned and are **not** dropped.
- Listing lifetime: `expiresAt = createdAt + 2 days`. Server `expireDue` runs on a 1s plugin timer and on every action / load. `ACTIVE` → `EXPIRED` (returnable). Items are **not** auto-returned and are **not** dropped.
- `/ah list` shows `ACTIVE` first, then `CANCELLED` / `EXPIRED`. Click active → cancel or relist. Click returnable → claim the **entire** stack or `"Недостаточно места в инвентаре."`
- Relist is atomic: old listing `RELISTED` (not claimable), new `ACTIVE` with a fresh 2-day timer. Cancel on the price screen leaves the old listing `ACTIVE`. The item never re-enters inventory during relist.
- Limits: 30 `ACTIVE` listings per player; price integer **10 … 100 000 000** Мегакоинов for the whole listing (not per item). Empty price → `Укажите цену этого предмета`. Out of range → `Доступная цена для выставления на продажу - от 10 до 100 000 000 Мегакоинов`.
- Persistence: `plugin-data/auction/listings.json` via existing `JsonFileStore`. Full `ItemStack` clone (id, count, durability, metadata). Confirmed sales also append buy/sell rows to `plugin-data/auction/history.json` (24h TTL; UI shows the last 20). Create/cancel/claim/failed buys are not recorded. Menu **История сделок** is a nested `auction-history` screen (`auction_history`).
- Protocol: client `auction_action` (intent only; includes `refresh`), server `auction` (paged snapshot). Search updates patch the listing grid in place so the search input keeps focus and caret. The client never mutates listings, balances, or inventory locally.
- Anti-dupe: listing+player locks; re-validate slot/item/amount/price/status/balance/space on the server; item exists in **either** inventory **or** a listing, never both while `ACTIVE`.

## Clans

Builtin plugin `clan` + `ClanService` (`server/services/clan.ts`). There is **no clan wallet**. Rank wealth is the live sum of member `EconomyService` balances; clan kills are the live sum of current members' `getKills`, computed when building a `/clans` or menu Rating snapshot (open / search / refresh / page), never every tick.

- Roles: **Глава** (`leader` = `ownerId`), **Ветеран**, **Участник**. Leader has all rights. Veteran may invite and kick members only. Member has none. Unlimited veterans. Transfer leadership only to a veteran; old leader becomes veteran.
- Commands: `/clans` (ranking), `/clan create`, `/clan delete`, `/clan add`, `/clan accept`, `/clan leave`, `/clan makeleader`, `/clan kick <ник>`.
- Permissions: `clan.use`, `clan.create`, `clan.delete`, `clan.add`, `clan.accept`, `clan.leave`, `clan.makeleader`, `clan.kick`, `clan.list`, `clan.*`. Default role gets the player nodes. Admin gets `clan.*`. OP bypass.
- GUI reuses Auction House inventory chrome (`mc-backdrop` / `mc-panel` / `mc-ah-btn` / close × / E to close unless a field is focused). Ranking uses a fixed-width rank column (emoji 🏆 for #1–#3 with gold/silver/bronze filters, `#N` after that) then `[icon] name`, compact МК or kills, `n/20`, money/kills sort. Clan card lists members with online dots (snapshot on open), role after nick, leader first. Clicking a member opens a player card (friends + kick/promote/demote/transfer by rights). An active invitation to that clan shows **Вступить в клан** (`joinState: invited`); the server re-checks the invitation on click. The `shield` badge is `🛡️` (VS16) so it renders in the pixel UI font stack.
- Successful invite sends a one-shot system chat to the target: `Игрок <ник> пригласил вас в клан <название>. Примите приглашение в меню`. Duplicate invite is an error (`Игрок уже получил приглашение`) and does not resend. Menu Кланы **Приглашения** (`clans_invitations`) lists current invites with accept/reject; `/clan accept` still opens the same list (blocked if already in a clan). Requests tab also invites by nickname (offline stored identities allowed); `/clan add` picker stays online-only.
- Leader-only **Объявление соклановцам** (`open_announce` / `send_announcement`) uses `MAX_CHAT_LENGTH` (128). Online members of that clan receive `[ОБЪЯВЛЕНИЕ ОТ ГЛАВЫ КЛАНА] - text` with chat `style: announcement`. Cooldown is 3 hours per clan (`announcementCooldownUntil` on the clan record). Veteran/Member/no-clan are rejected server-side.
- After `makeleader` the old owner becomes a **veteran**; `leave`/`kick` detach them from every clan they do not own and clear the create-name draft. They can create a new clan while the old one still exists.
- Create costs **10 000** Мегакоинов via `withdraw(..., 'CLAN_CREATE')`. Atomic: no clan if the debit fails. `canCreateClan(playerId)` is the future playtime hook; today it always returns ok. Names 3–16 letters/digits/space/`_`/`-`, unique case-insensitively, not renameable. Icon is one of 10 ids, not changeable later.
- Max **20** members including owner. One player, one clan. Invitations (online picker or nickname) and join requests expire after 24h; expiry is checked on load/open/action, not with per-item timers. One active request per player; sending another offers replacement.
- Persistence: `plugin-data/clans/clans.json` via `JsonFileStore` (includes `roles` and optional `announcementCooldownUntil`). Totals and kills are not stored on the clan. Load migrates missing roles (owner→leader, others→member) and missing cooldown (treat as none).
- Protocol: client `clan_action` (intent only, including `invite_by_name` / `reject_invitation` / `open_announce` / `send_announcement` / `set_member_sort` / `promote_veteran` / `transfer_leader` / `friends_request`), server `clan` (paged snapshot + `playerCard`). Search patches the list in place so the input keeps focus and caret.
- Locks serialize player+clan keys so last-slot joins, duplicate accepts, and invite/request races cannot put a player in two clans or exceed 20.
- In-game menu Кланы opens this same GUI (`clans_mine` / `clans_list` / `clans_create` / `clans_invitations`). Messages include `source: 'menu'`; ranking/card/create/accept ← returns to the menu Clans hub instead of closing everything. Menu **Рейтинг** is a nested `menu` screen (`rating_set` / `rating_page`), not a second clan overlay. Rating money rows reuse `icon_coin.png`.

## Friends and Trade (in-game menu)

Builtin plugins `friends`, `trade`, and `menu` plus `FriendsService` / `TradeService` / `HomeService`. The client never decides friendship, online, teleport permission, offer stacks, money, Ready, or Accept.

- Friends: max **50**; requests/accept/reject/remove; `cancelOutgoing` for an unanswered request; teleport only if the friend is online and has `allowFriendTeleport`. Permission `friends.use` (default role). Persistence: `plugin-data/friends/friends.json`. Clan member cards reuse `relation` / `request` / `cancelOutgoing`.
- Trade: 6 escrow slots, integer Мегакоины via `EconomyService` reason `TRADE`, Ready then Accept, both flags reset on offer change, atomic commit or nothing. Cancel / X / E / disconnect returns items. Permission `trade.use`. Sessions are in-memory.
- Menu shell: `/menu` uses `spawn.use`. Protocol: `menu_action` / `menu` and `trade_action` / `trade`. Unread badges (`friends` / `clans` / `auction` / `trade`) live in `NotificationService` (`plugin-data/notifications/unread.json`). Domain services call `notifyUnread` once; opening the matching menu screen clears that counter. Missing fields load as 0.
- Ordinary players may own at most **4** claims (`CLAIM_MAX_OWNED` / `GAME_MENU_MAX_CLAIMS`), including mineral-block claims. `/claim create` enforces the same cap unless the sender bypasses.

## Buyers and sellers (торговцы)

Builtin plugin `buyer` + `BuyerService` (`server/services/buyer.ts`). There is **no NPC wallet** and no second inventory. A buyer pays `EconomyService.deposit(playerId, quantity × pricePerItem, 'TRADER_SELL')`. A seller charges `EconomyService.withdraw(playerId, total, 'TRADER_PURCHASE', buyerId, purchaseId)` and hands out the configured item. Seller stock does not run out and is not decremented. A saved `stock` number is kept and ignored. Holograms reuse `HologramNetwork`; names are `buyer-<id>` and are blocked from `/holograms` create/delete/move/line/range/reset.

- Commands: `/buyer create <name>` (buyer), `/buyer create seller <name>` (seller), `/buyer move <name>`, `/buyer delete <name>`, `/buyer list`. Aliases: `/buyers`, `/скупщик`, `/продавец`. Create uses the admin's current position + yaw/pitch and opens the admin GUI. A leading `seller` / `продавец` selects the mode only when a name follows it; `/buyer create <name>` is unchanged.
- Permissions: `buyer.use`, `buyer.create`, `buyer.delete`, `buyer.move`, `buyer.list`, `buyer.edit`, `buyer.*`. Default role gets `buyer.use`. Admin gets `buyer.*`. OP bypass via PermissionService. Sellers use the same nodes.
- One NPC handles exactly one known Item ID. Pumpkin/melon means whole blocks (`pumpkin`, `melon`), not seeds or slices. Price is an integer **1…999 999 999** MK per item and stays the configured unit price. Records without `role` load as buyers. A seller is configured by item and price. Unconfigured NPCs cannot trade.
- RMB: server checks reach + permissions. `buyer.edit` (admin/OP) opens admin GUI; `buyer.use` opens the single-item trade GUI. Client cannot choose which menu.
- GUI reuses Auction House inventory chrome (`mc-panel`, `mc-grid`, `mc-slot`, close ×, E). Admin: mode (Скупщик / Продавец), name, item picker from inventory, price, «Настроить голограмму» (opens the existing hologram editor), save, delete, optional «Открыть торговлю». Buyer trade: item, price/each, trade slot, quantity line, total, **ПРОДАТЬ**. Seller trade: item, price/each, − / + around the selected stack, total, **КУПИТЬ**. The seller window has no «Количество» line and no remaining-stock line. Wrong items are rejected, not destroyed. Close/E/disconnect returns the buyer trade slot (overflow goes to `returns` in `buyers.json` and is restored on join).
- Bound hologram `buyer-<id>` is a normal `HologramRecord`. Appearance (lines, font, style, size, background, billboard/yaw, timer) lives in `plugin-data/holograms/holograms.json` via `HologramNetwork`. BuyerService creates/moves/deletes that record and may open the shared editor; it does not have a second renderer or editor. `/buyer move` updates hologram position only and does not reset yaw or other appearance. `/holograms` still cannot create/delete/move/line/range/reset `buyer-*`. RMB on the hologram opens the buyer GUI, not the hologram editor.
- Client visual: `BuyerNpcView` on existing `PlayerVisual` + skin `buyer_merchant` (not in `PRODUCTION_PLAYER_SKINS`). No HP nameplate; text is the bound hologram only. NPC is not a mob: no physics, knockback, fire, drown, damage, or death.
- Protocol: client `buyer_interact` / `buyer_action` (intent only, including `edit_hologram`, `set_role`, `set_stock`, `buy`). Server `buyers` snapshot (`role`, seller `stock`) + `buyer` GUI snapshot. Price/item/quantity on sell or buy are ignored; the server uses the NPC record, the session trade slot (buyer), or `orderQuantity` (seller). Hologram save is the existing `hologram_update`; the server allows it for `buyer-<id>` only when the hologram belongs to that buyer and the player has `buyer.edit` / `buyer.*` / OP. `holograms.create` is not enough.
- Persistence: `plugin-data/buyers/buyers.json` via JsonFileStore. Restart restores pose, role, item, price, seller stock, and the bound hologram (appearance from holograms.json). `ensureHolograms()` creates a missing bound hologram with defaults, repositions an existing one without rewriting appearance, and removes orphan `buyer-*` records.
- Anti-dupe: player+NPC locks on sell and buy. Buyer items leave inventory into the session slot before payout; failed deposit restores the slot; a second sell sees an empty slot. A seller purchase writes a `purchases` row before withdraw and does not change `stock`. A failed withdraw drops that row and grants nothing. After a successful withdraw the owed stack is stored in `returns` in the same buyers file that drops the journal row, then `restoreOverflow` moves it into the inventory. Load delivers a paid reservation once and drops an unpaid one without minting items. A repeated buy with a cleared order does not charge again. Quantity is limited by the player's balance and inventory space.

## API version

`PLUGIN_API_VERSION` is `1`. It is independent of:

- WebSocket protocol version
- `WORLD_SCHEMA_VERSION`
- schematic import version

If a plugin sets `apiVersion` to something else, it is refused with an explicit error. Inline test plugins may omit the field (treated as current).

## ServerAPI

Plugins receive a frozen `ServerAPI` scoped to that plugin:

| Method | Role |
| --- | --- |
| `apiVersion` | `PLUGIN_API_VERSION` |
| `getStatus()` | world id, seed, tick rate, tick number, player count |
| `getWorld()` | seed, spawn, time, `getBlock` / `setBlock` / `breakBlock`, entity id lookup |
| `getPlayers()` / `getPlayer(id or name)` | online players |
| `broadcast(text)` | system chat to every connected player (not player Global/Nearby/Clan channels) |
| `registerCommand(handler)` | existing `CommandRegistry`; returns unregister |
| `registerEvent(name, handler)` | EventBus; returns unsubscribe |
| `scheduleOnce(ms, fn)` / `scheduleRepeating(ms, fn)` | Node timers; cancelled on disable |
| `log(message)` | `[server] plugin <name> …` |
| `hasPermission` / `isOperator` | PermissionService |
| `teleport` / `lastTeleport` / `consumeLastTeleport` | TeleportService |
| `loadData` / `saveData` | namespaced JSON under `plugin-data/` |
| `loadConfig` / `getConfig` / `setConfig` | in-game mutable plugin config |
| `formatHelp` | standard `/<plugin> help` lines |

`registerCommand` / `registerEvent` / timers are remembered. On disable they all disappear. You do not need to store every handle yourself.

### World

`setBlock` / `breakBlock` go through the authoritative world view (bounds, known ids, persist, broadcast). This is a trusted server mutation, not a client break/place request. It does not impersonate a player’s reach/mining checks.

`breakBlock` is `setBlock(Air)` — it does not simulate tool harvest or drops.

### Player

Safe fields/actions: id, name, connected, gamemode, health, position, snapshot, teleport, sendMessage, give, removeItem, clearInventory, hasItem, kick.

Not exposed: WebSocket, session token, input sequence, interpolation, renderer, DOM.

### Commands

One registry (`server/commands.ts`). Built-ins stay: `/help` `/gamemode` `/seed` `/give` `/time` `/tp` `/clear` `/kill`. `/spawn` is provided by the Spawn plugin.

Permission:

- default `player` — anyone online
- `operator` — OP / `FC_OPERATORS`
- any other string — permission node (`home.use`, `plugins.manage`, wildcards)
- `ConsoleCommandSender` — trusted stdin, bypasses every node without being a player

`/<plugin> help` is the standard help form. Help for a plugin root command is available without admin unless that command itself is operator-only (`/op`).

### Inventory

`give` / `removeItem` / `clearInventory` / `hasItem` use `Inventory` operations. Raw slot arrays are not part of the plugin surface.

## Events

Events are **gameplay** events, not renderer events. No `PlaySound`, `CreateMesh`, or hurt-flash.

Registration order is the dispatch order. There is no priority framework.

### Pre (cancellable)

The plugin runs **before** the simulation mutates. `event.cancel()` means the action does not happen. The client gets rejection / current state.

| Event | When | Cancel means |
| --- | --- | --- |
| `blockBreak` | after reach/mining checks, before air write | block stays |
| `blockPlace` | `allowPlace` in shared `useInteraction` | block not placed |
| `playerDamage` / `entityDamage` | before health change | health unchanged |
| `playerInteract` | before use-target (chest, door, …) | interact skipped |
| `itemDrop` / `itemPickup` | before spawn / inventory add | no drop / no pickup |
| `playerCommand` | after `/`, before registry dispatch | command does not run |
| `explosion` | before the explosion queue | TNT/creeper does not enqueue |
| `mobSpawn` | before a new mob is created | mob is not spawned |
| `vehicleEnter` / `vehicleExit` | before mount/dismount | stay as-is |
| `playerMove` | after physics moved the player | teleport back |

### Post (observation)

Not cancellable.

| Event | When |
| --- | --- |
| `playerJoin` / `playerQuit` | after session connect/disconnect |
| `blockBroken` / `blockPlaced` | after the voxel write (player mining, or each cell `ExplosionQueue` actually destroyed) |
| `playerDamaged` / `entityDamaged` | after health applied |
| `entityDeath` | after a player or mob dies (`playerId` is killer for mobs, victim for players; optional `attackerId` / `mobKind`) |
| `playerCommandExecuted` | after dispatch (`ok` is the result) |
| `fluidUpdate` | after a committed fluid cell |
| `projectileHit` | arrow hit with coordinates |
| `craft` | after the inventory craft transaction |

`craft` still has a `cancel()` method for historical typing. **Cancel does nothing** — the craft already committed. Do not treat it as a pre-event.

### Example: break

```text
break_block request
  → server validation (reach, bounds, mining)
  → blockBreak (pre)     plugin may cancel
  → if not cancelled: set Air, drops, notify clients
  → blockBroken (post, playerId set)

ExplosionQueue.applyBlockBatch
  → blockBroken (post, playerId omitted) for each destroyed voxel
  Nearby blast that did not destroy a cell does not emit.
```

### Example: damage

```text
attack / fall / projectile
  → playerDamage or entityDamage (pre)
  → if not cancelled: apply damage
  → playerDamaged / entityDamaged
  → entityDeath if dead, then respawn as today
```

Payloads carry ids, positions, block ids, item ids, amounts, causes. Never Mesh, Object3D, sockets, or DOM.

## Errors

A plugin callback that throws is caught, logged as `plugin <name> event|command <id> threw: …`, and the server continues. The offending listener is not required to kill the plugin; the EventBus still skips that throw. `onEnable` throws → plugin `failed`, registrations from that plugin are flushed.

Do not swallow errors silently.

## Tick safety

Plugin callbacks run on the Node event loop / server tick that emitted the event. Do not:

- busy-loop
- `await` inside a gameplay handler
- touch the world from a second thread (there isn’t one)

`scheduleOnce` / `scheduleRepeating` run later on the event loop, still through `ServerAPI`. They are cleared on disable. Do not use raw `setInterval` — it will survive disable.

## Persistence

Plugin JSON lives next to the world save: `<dataDir>/<worldId>/plugin-data/`. Config defaults are written on enable so admins can also change them with `/<plugin> config set`.

## What this is not

- Not a Bukkit/Spigot jar loader
- Not a second combat / fluid / inventory system
- Not client mods
- Not Auction House bidding / kits. Auction House (fixed-price listings) **is** implemented as builtin `auction` + `AuctionService` on the existing EconomyService. Clans **are** implemented as builtin `clan` + `ClanService` on the same EconomyService. Buyer NPCs **are** implemented as builtin `buyer` + `BuyerService` on EconomyService + HologramNetwork.
- Not a WorldGuard clone (claims are overlapping regions with per-flag priority; iron/gold/diamond blocks create extra cuboid claims in the same store)
