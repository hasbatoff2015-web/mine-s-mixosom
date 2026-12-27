# Local authoritative Anarchy server

Foundation pass: your PC runs a Node.js process that owns the Anarchy world. The browser client is not the source of truth for online play.

## Prerequisites

- Node.js 20+
- Repository dependencies: `npm install`
- Two terminals, or `npm run dev:anarchy`

No VPS, Docker, database, or public IP is required.

## Install

```bash
npm install
```

## Start server

```bash
npm run dev:server
```

`npm run dev:server` with no extra env is Anarchy: `SERVER_MODE=anarchy`, world `anarchy`, port **2567**.

Default bind: `ws://127.0.0.1:2567` (Vite client stays on **4173**).

Console should include:

```
[server] started
Frontier Cubes Server listening on ws://127.0.0.1:2567
[server] mode: anarchy
[server] world loaded: anarchy
Anarchy server ready
```

Configurable env (never bake a machine-specific path or public hostname into gameplay):

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOST` / `FC_HOST` | `127.0.0.1` | Bind address |
| `PORT` / `FC_PORT` | `2567` | Bind port |
| `SERVER_MODE` / `FC_SERVER_MODE` | `anarchy` | `anarchy`, `survival`, or `peaceful`. Blank stays Anarchy. Any other value refuses to boot |
| `WORLD` / `FC_WORLD` | same as `SERVER_MODE` | World id. Unset follows the mode so the three processes do not share a folder |
| `WORLD_PATH` / `FC_WORLD_PATH` | `server/data/worlds` | Parent directory for worlds |
| `WORLD_SEED` | `anarchy-spawn-v1` | Used only when creating a **new** world |
| `TICK_RATE` | `20` | Simulation ticks per second |
| `CHUNK_VIEW_RADIUS` | `4` | Chunk interest radius |
| `MAX_PLAYERS` | `300` | Join cap |
| `SERVER_NAME` | mode name (`Frontier Cubes Anarchy` / `Survival` / `Peaceful`) | Status name |
| `PERSIST_INTERVAL_MS` | `30000` | Periodic save |
| `FC_PLUGIN_DIR` / `PLUGIN_DIR` | `server/plugins` | Live plugin directory (`npm run dev:server`) |
| `FC_EXAMPLE_PLUGIN` | unset | `1` / `true` loads bundled `/hello` without copying |
| `FC_DEBUG_TICK` | unset | `1` appends kernel order to the 200-tick log |
| `FC_DEBUG_TICK_MS` | unset | `1` warns when a tick's wall time ≥ 16 ms (DEV hitch log, not a profiler) |

HTTP `GET http://127.0.0.1:2567/status` returns `{ name, world, mode, ready, online, maxPlayers, tickRate }`.

## Three local servers

The same `server/` process runs every mode. Start each in its own terminal. The scripts set mode, port, and world together and work in Windows PowerShell and Unix shells:

```bash
npm run dev:server:anarchy
npm run dev:server:survival
npm run dev:server:peaceful
```

| Script | Mode | Port | World directory |
| --- | --- | --- | --- |
| `dev:server` / `dev:server:anarchy` | anarchy | 2567 | `server/data/worlds/anarchy/` |
| `dev:server:survival` | survival | 2568 | `server/data/worlds/survival/` |
| `dev:server:peaceful` | peaceful | 2569 | `server/data/worlds/peaceful/` |

Rules:

| Mode | PvP | Explosions |
| --- | --- | --- |
| anarchy | allowed | allowed (current TNT, powerful TNT, destructive TNT, TNT minecart, creeper) |
| survival | allowed | blast cancelled before the world changes |
| peaceful | player → player denied | blast cancelled before the world changes |

Mob hits, fall, lava, and the rest of the simulation stay. The client is not the authority for these rules. Builtin plugins are the same set on every mode. Their JSON lives in that world's `plugin-data/`.

One process owns one world directory. `initialize` creates `server/data/worlds/<worldId>/.instance.lock`. A second process that opens the same directory stops before it reads or writes the JSON store. `SIGINT`, `SIGTERM`, and `SIGHUP` share one shutdown: save, then remove the lock. A lock whose pid is already dead is taken over on the next start.

Client (Vite still on **4173**):

```text
http://localhost:4173/?server=anarchy
http://localhost:4173/?server=survival
http://localhost:4173/?server=peaceful
```

`Играть онлайн` lists Anarchy, Survival, and Peaceful. `?server=` preselects that card. **Подключиться** opens the selected card's preset. `?anarchyUrl=`, `?anarchyHost=`, and `?anarchyPort=` still override the card that the page query addresses. The other cards stay on their presets. Each card reads its own `/status`. The session token for `ws://127.0.0.1:2567` stays `fc.anarchy.sessionToken`. Any other URL uses `fc.session.<ws-url>`.

Equivalent env, if you are not using the npm scripts:

```text
SERVER_MODE=anarchy PORT=2567 WORLD=anarchy
SERVER_MODE=survival PORT=2568 WORLD=survival
SERVER_MODE=peaceful PORT=2569 WORLD=peaceful
```

The server process must compile and boot **without Three.js, DOM, or the Vite client**. Authoritative typecheck: `npm run typecheck:server`. Headless acceptance: `npm run smoke:server`. Import scan: `npm run check:boundaries` (server must not import `src/rendering/**`, `src/core/Game`, `three`).

Shared simulation used by this process is Node-safe (`npm run typecheck:sim`, `npm run smoke:sim`). Client stay on `npm run dev` / `npm run typecheck:client`.

## Production-like local server

`npm run dev:server` stays on `vite-node`. A production-shaped process is a normal Node run of one bundled file. Same env as the dev server (`HOST`, `PORT`, `SERVER_MODE`, `WORLD`, `WORLD_PATH`, and the rest of the table above). There is no dotenv loader.

`npm run build` writes the browser client and clears `dist/`. Run `build:server` after that if you need both artifacts. `dist/server/` is not part of the Yandex static archive check.

```powershell
npm run build:server

$env:SERVER_MODE="anarchy"
$env:PORT="2567"
$env:WORLD="anarchy"
$env:WORLD_PATH="C:\temp\fc-worlds"

npm run start:server
```

`npm run start:server` is `node dist/server/index.mjs`.

Status: `GET http://127.0.0.1:2567/status` → `{ name, world, mode, ready, online, maxPlayers, tickRate }`.

The same bundle runs the other modes. Change only the env, and point `WORLD_PATH` at an absolute directory that is not inside a release folder:

```text
SERVER_MODE=survival PORT=2568 WORLD=survival
SERVER_MODE=peaceful PORT=2569 WORLD=peaceful
```

Builtin plugins are inside the bundle. Disk plugins are still loaded with `import()` from `PLUGIN_DIR` and are not inlined. `FC_EXAMPLE_PLUGIN` resolves `plugin-examples` next to `import.meta.url`. In this bundle that directory is `dist/server/`, and `server/plugin-examples` is not copied there. Example and on-disk plugin loading under plain Node is a later task. `.ts` files in `PLUGIN_DIR` still need `vite-node`.

Check the artifact without touching `server/data/worlds`:

```bash
npm run smoke:server:prod
```

That builds the bundle, starts Anarchy, Survival, and Peaceful one after another on a free port (`PORT=0`) under a temporary `WORLD_PATH`, and checks `GET /status` (`200`, `ready === true`, matching `mode` and `world`). On POSIX it then sends `SIGTERM` and checks exit 0 and removal of `.instance.lock`. `child.kill('SIGTERM')` on Windows is `TerminateProcess` and does not run that handler, so the smoke does not treat a null exit code as a successful stop there.

`SIGINT`, `SIGTERM`, and `SIGHUP` share one shutdown: save, remove `.instance.lock`, exit 0. A second signal during that shutdown does not start a second stop. If `listen` fails (`EADDRINUSE`), or the process hits `uncaughtException` / `unhandledRejection`, the same stop runs and the process exits 1. The bind failure log includes mode, world, host, port, and the original error. The world lock from that failed process is not left on disk.

## Start client

```bash
npm run dev
```

Optional one-command both:

```bash
npm run dev:anarchy
```

## Connect

1. Open the Vite URL (port **4173**).
2. **Играть онлайн** → **Анархия PvP** → **Подключиться**.
3. If the socket does not open, the loading screen is replaced by **Не удалось подключиться к игровому серверу…** with **Повторить** and **К списку серверов**. There is no silent IndexedDB fallback and no reconnect loop.

Query overrides: `?server=anarchy|survival|peaceful` selects the initial card only. `?anarchyUrl=`, `?anarchyHost=` and `?anarchyPort=` override that one card. `?anarchyStatus=` replaces only its status URL. `?anarchyUrl=` still does not rewrite the status URL.

`npm run dev` does not set `VITE_ANARCHY_URL`, so the three cards stay on `ws://127.0.0.1:2567`, `:2568` and `:2569`. Status is `http://127.0.0.1:<port>/status`. `vite build` loads `.env.production` and bakes `VITE_ANARCHY_URL=wss://megacraft.agariobrainrot.ru`. That card's status is `https://megacraft.agariobrainrot.ru/status` (`wss` → `https`, path `/status`). Optional `VITE_SURVIVAL_URL` and `VITE_PEACEFUL_URL` are the same kind of public socket. They are unset: nginx has a confirmed public route only for Anarchy, so a production build shows Survival and Peaceful as **Сервер пока недоступен** and does not fetch `127.0.0.1`. A failed check says **Не удалось связаться** and offers **Повторить**. It is not labeled «оффлайн».

Public `VITE_MAX_CHANNEL_URL` is the MegaCraft MAX channel for the pause-menu subscription card. Production and local development set `https://max.ru/channel_megacraft`. The client accepts only `https://max.ru` or `https://*.max.ru`, without credentials. If the value is missing or invalid, the card stays visible in online pause and shows **Канал недоступен**. The game does not invent a fallback address.

`PROTOCOL_VERSION` is **4**. Older clients (v1/v2/v3) fail join (`unsupported protocol`). Rebuild both processes after pulling this branch. World files in `server/data/worlds/anarchy/` are unchanged. Targeted Online actions require `targetBlockId`.

## Two-client test

1. Start `npm run dev:server` and `npm run dev`.
2. Browser A: connect Anarchy.
3. Browser B (another window/profile): same origin, connect Anarchy.
4. A and B should see each other, movement, block break/place, chat, entity snapshots, and isolated `/give`.
5. Inventory/craft/attack are server-authoritative: one client cannot loot or damage as a local decision.

Same-machine two tabs share `sessionStorage` **per tab**, so they get distinct players.

## Server data location

Runtime files (gitignored):

```
server/data/worlds/anarchy/
  .instance.lock # pid of the one process that owns this directory
  meta.json      # seed, spawn, timestamps
  world.json     # modifications, blockStates, chests, furnaces, droppedItems, mobs, minecarts, fallingBlocks, redstone
  players.json   # last known player snapshots (inventory, survival, cursor)
  plugin-data/   # permissions, claims, economy, auction, … for this world only
```

Survival and Peaceful use `server/data/worlds/survival/` and `server/data/worlds/peaceful/` with the same files. Anarchy JSON is not shared with them.

Logical gameplay state is `WorldSnapshot` (`src/save/types.ts`). `FsWorldStore` maps that snapshot onto the three files. Do not treat `WorldDiskState` as a second independent format.

Paths are relative to the process working directory. Do not put `C:\Users\...` in server code.

After restart the server **loads** this folder. It does **not** regenerate terrain deltas and does **not** import `.schem`.

Missing `meta.json` = empty world (procedural create). Corrupt or incomplete existing files throw `PersistenceError` and must not be overwritten with a new procedural world.

## Authority

**Online Anarchy (`Играть онлайн → Анархия PvP`)**

SERVER owns: world blocks/chunks **including `BlockRenderState`** (facing, door/button, fluid level), spawn, player position/health/hunger/effects/gamemode, inventory/equipment/crafting, drops and pickups, mobs, melee (including PvP) and arrows, fluids/fire/TNT/explosions, minecarts, commands, 20 TPS tick, filesystem persist.

The 20 TPS simulation **order** is `src/gameplay/GameplayKernel.ts`, the same sequencer singleplayer `Game` uses. `VoxelWorld.tick` (fluids/time/furnaces) runs once per kernel tick. `FC_DEBUG_TICK=1` appends that order to the existing 200-tick server log.

CLIENT owns: rendering, input collection, UI, **local movement prediction** (same `PlayerController`, unacked seq replay), **remote player interpolation on a server-tick timeline** (`RemoteInterpolationBuffer`, 100 ms delay, bounded 100 ms extrapolation), **time-based interpolation for other server entities** (still arrival-time `EntityInterpolationBuffer`), local chunk mesh/light including an urgent live-mutation remesh slice, visual mining overlay, visual-only bow charge while RMB is held. Live `block_update`/`block_batch` apply id+state via `applyNetworkBlockChanges`; online client does not tick fluids.

CLIENT MUST NOT: write authoritative voxels, decide loot/craft/damage/death/explosion/effect expiry/pickup, persist Anarchy to IndexedDB, give itself items, change gamemode locally.

Local player: input is sent and **applied locally immediately** at 20 TPS. Server still runs the real `PlayerController`. `player_state` carries `tick` (authoritative simulation checkpoint), `physicsTicks` (latest-input ticks in this flush), and `inputSeq` (latest movement **state**, not a tick id). The client compares the snapshot to last accepted pose + `simTicks` of that latest input. If xz/y match, the live player is not touched. Only a real pose mismatch restores the snapshot and replays remaining predicted ticks. Do not treat `history[inputSeq]` as the checkpoint: the client may predict two seqs while the server simulates one latest-input tick. The server outer loop uses an absolute 50 ms slot so localhost stays ~20 snapshots/s. Apply happens at the next 20 TPS tick, not in the WebSocket callback. Camera look stays on `InputManager`; snapshots do not overwrite yaw/pitch. Hard snap only if the correction ≥ 6 blocks. Combat/use/mining holds are `input.mining` / `input.use`; break/place remain explicit requests that the server re-validates (reach, look, mining progress).

**One tab.** The default Anarchy session token lives in `sessionStorage` (`fc.anarchy.sessionToken`). Another server URL stores `fc.session.<ws-url>`. Duplicating a tab copies it and resumes the same player. Resume now kicks the old socket (`session_taken`). Movement diagnostics are invalid if a second tab with the same token is still connected. F3 `sess socks=` must be `1`.

Positional correction dump: `http://localhost:4173/?corrDiag=1`. The first rewind logs `[corrDiag:first]`. PHYSICS now prints `lastAckedServerTick`, `simTicks`, `extraAssignSite`, `pendingSlotOverwrites`, and APPLIED INPUT TIMELINE (per server physics tick). `extra` is `simTicks`, not `seqGap`. In-game `/predsim` prints lockstep xyz at 1/2/3/10/20 ticks.

Hiding the game tab (switch to ChatGPT, etc.) is a **different** bug from a duplicate tab: same socket, same player. `BACKGROUND` stops `tickOnline`; the server used to keep walking on `lastInput`. The client now sends one idle on hide and resyncs to the latest snapshot on return. F3 `visibility=` / `hiddenDurationMs` / `inGap`.

DEV: `?quietWorld=1` caps streaming to 1 chunk. Console `[reconnectLoad]` / `[frameSpike]` / `[longtask]` / `[vis]` / `[vis-resync]`. F3 `loop late/cb/eld` and `load chunkSend/chunkGen`.

Remote players: `RemoteInterpolationBuffer` on `player_state.tick` (100 ms delay, bounded 100 ms extrapolation then hold). Packet arrival time is not the simulation clock. Crosshair attack against a remote sends `{ type: 'attack' }`; the server raycasts AABBs. DEV: F3 nearest-remote HUD; `?remoteDiag=1` logs the sample timeline at 1 Hz.

Mobs / drops / arrows / minecarts / TNT / falling blocks: arrival-time ~80 ms snapshot buffer (`EntityInterpolationBuffer`), separate from remotes. Spawn is immediate; large corrections snap; yaw uses shortest-angle lerp. Do not assign `mesh.position = serverPosition` on every tick.

Server → client also includes `entity_event` (`hurt`, `death`, `projectile_spawn`, `projectile_hit`) keyed by `entityId`. Interest snapshots put arrows/TNT before mobs/items so the cap of 96 cannot starve projectiles.

**Singleplayer** uses `IdbWorldStore` (IndexedDB `frontier-cubes-saves` / `worlds`). No server required. Logical record is `WorldSnapshot` (`schemaVersion` 1).

IndexedDB may still hold a historical `anarchy` world from before this pass. That copy is **not** shared across machines and is **not** the online authority.

## Plugin API

Plugins run **only** on the Anarchy server. See `docs/PLUGINS.md`.

They receive a frozen, per-plugin `ServerAPI`:

- lifecycle `onLoad` / `onEnable` / `onDisable`
- `getWorld()` / `getPlayers()` / `getPlayer(id|name)` / `getStatus()`
- `broadcast(text)` / `log`
- `registerCommand` / `registerEvent` (handles cleaned up on disable)
- `scheduleOnce` / `scheduleRepeating` (cancelled on disable)

`PLUGIN_API_VERSION` is `1` (not the protocol or world schema).

Trusted server code, not a sandbox. No hot reload. No marketplace.

`/hello` is **not** a built-in. Default `server/plugins/` is empty. For local QA:

```bash
cp server/plugin-examples/hello.ts server/plugins/hello.ts
# restart npm run dev:server
```

or `FC_EXAMPLE_PLUGIN=1 npm run dev:server`.

Starter plugins such as kits are **not** implemented in this pass. Homes/TPA/claims/holograms/wand/world-events/AutoMine/Economy/Auction load from `server/builtin-plugins/`.

## Commands (server registry)

Online chat lines starting with `/` go to the server registry: `/help`, `/gamemode`, `/seed`, `/spawn`, `/give`, `/time`, `/tp`, `/clear`, `/kill`. Plugin commands join the same registry. Singleplayer still has its own client command path when not connected.

## Protocol (JSON over WebSocket)

Client → server: `join`, `input`, `break_block`, `place_block`, `chat`, `view`, `ping`, `auction_action`

Server → client: `welcome`, `player_joined`, `player_left`, `player_state`, `block_update`, `block_result`, `chunk_data`, `unload_chunk`, `chat`, `error`, `pong`, `status`, `inventory`, `entity_snapshot`, `entity_event`, `health`, `effects`, `time`, `command_result`, `auction`

`inventory` is also the chest/furnace GUI sync: `window.slots` is applied to the live container even while that GUI is already open. Other players viewing the same chest receive the same message (their inventory + shared slots). No extra protocol type.

`block_result` is sent to the requester on every break/place (ok or reason: `reach` / `bounds` / `empty` / `occupied` / `inventory` / …). `player_state.tick` is monotonic; clients drop stale snapshots.

Shared types: `shared/protocol.ts`. Incoming messages are type-checked; client coordinates/inventory/gamemode are not trusted.

Join bootstrap reuses the existing save representation: **seed + modification deltas + blockStates**. Unmodified terrain is generated from the same seed on both sides. Live edits are `block_update` deltas. `view` / `chunk_data` / `unload_chunk` are the interest-radius streaming hooks.

## Canonical spawn map

The accepted Anarchy spawn is the Sponge schematic `frontier_spawn2.schem` (owner path `C:\Users\миша\Desktop\GAMES\mine123\spawn_map\frontier_spawn2.schem`). It is **not** in git.

Ordinary `npm run dev:server` **never** reads that file. Startup is `FsWorldStore.load("anarchy")` → restore, or a fresh procedural world if the directory is empty.

### Bake the schematic into filesystem persistence (one-shot CLI)

```bash
npm run server:import -- path/to/frontier_spawn2.schem --force
# or, search known local paths including the owner Desktop copy:
npm run server:import -- --schem --force
```

This uses the existing `parseSchematic` / `importAnarchySpawn` path (`ANARCHY_SPAWN_Y_SHIFT = -28`) and writes `server/data/worlds/anarchy/{meta,world,players}.json`. If that directory already exists, the importer refuses unless `--force` is passed; `--force` copies the previous world to `anarchy.backup-<timestamp>` first and keeps `players.json` roster rows.

JSON IndexedDB dumps still work: `npm run server:import -- dump.json [--force]`.

Restart the server after import. Do not commit `.schem` or `server/data/worlds/**`.

This Cloud checkout already ran that bake: spawn `53.5, 68.01, 70.5`, 63 chunks / 361576 modified cells. Other machines still need the local `.schem` + the same CLI if their `server/data/worlds/anarchy` is empty or procedural.

## systemd on one machine

Three production processes of this same server. Units: `docs/SYSTEMD.md`. Enable them without starting, then install the release with `docs/DEPLOYMENT.md`. World files stay in `/var/lib/frontier-cubes/worlds/<world>`, not inside the release tree. `npm run status:servers` checks the three `/status` endpoints.

Nginx, TLS, WSS, a domain, Docker, PM2, Redis, and PostgreSQL are not part of that install.

## Gameplay on the server

`WorldInstance` ticks players then `ServerGameplay.tick`: world (fluids/furnaces/time/support) → falling → arrows (including player hitboxes) → minecarts → mobs → drops/pickup → redstone → explosions. Block deltas flush as one `block_update` or `block_batch`. Per-player `entity_snapshot` uses interest radius 48 (arrows packed first). `entity_event` is broadcast the same tick.

Commands: `/help` `/gamemode` `/seed` `/spawn` `/give` `/time` `/tp` `/clear` `/kill`. `playerCommand` is cancellable. Results go out as `command_result`.

Lighting is not a second online engine. `LightingAdapter` classifies the server world as **immediate** (`deferredLighting = false`): `setBlock` relights before return, and `processDeferredLighting` is a no-op so the Node tick cannot run the client budgeted scheduler. The client stays **deferred** and drains with `WORLD_LIGHT_BUDGET_MS = 2`. Flood code remains `LightEngine`. Simulation RNG on the server is `systemRandomFn` (`RandomSource`), the same adapter as Singleplayer; it is not a world-seeded live stream.

## Foundation limits (intentional)

Not in this pass: VPS deploy, accounts, auth, anti-cheat beyond reach/look/mining-progress checks, production plugins, runtime `.schem`, auto IndexedDB import on server start.
