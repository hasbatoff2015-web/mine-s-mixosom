# Audio assets

Frontier Cubes core SFX pack. Gameplay talks to `SoundEventId` / `AudioManager.play` / `playAt` / `playBlock`. Filenames stay in this catalog.

## Production pack

The importer builds 36 mono MP3s. The original pack targets approximately −3 dBFS. The five additional sources have individual gains based on loudness and transient levels. See [measurements and playback rules](reports/2026-12-17_sound-pack-events.md).

| Event / use | File(s) | Group | Volume | Pitch | Positional | Source in `assets/audio/selected-pack/` |
| --- | --- | --- | --- | --- | --- | --- |
| `block.hit.stone` / break / place / step | `stone_1.mp3`, `stone_2.mp3` | stone | hit 0.32, break 0.72, place 0.48, step 0.16 | hit 0.92–1.02, break 0.96–1.08, place 0.90–1.04, step 0.94–1.06 | yes | `dig/stone1.ogg`, `dig/stone4.ogg` |
| `block.*.wood` | `wood_1.mp3`, `wood_2.mp3` | wood | same family | same family | yes | `dig/wood3.ogg`, `dig/wood4.ogg` |
| `block.*.dirt` | `dirt_1.mp3`, `dirt_2.mp3` | dirt | same family | same family | yes | `block/rooted_dirt/break1.ogg`, `break3.ogg` |
| `block.*.sand` | `sand_1.mp3`, `sand_2.mp3` | sand | hit 0.256, break 0.576, place 0.384, step 0.128 | same family | yes | `dig/sand1.ogg`, `dig/sand3.ogg`. 20% quieter than the other materials. Gravel uses this group. |
| `block.*.wool` | `wool_1.mp3`, `wool_2.mp3` | wool | same family | same family | yes | `dig/cloth2.ogg`, `dig/cloth4.ogg` |
| `block.*.glass` / `glass.break` | `stone_1.mp3`, `stone_2.mp3` | glass group plays stone hit, place, break and step | same as stone | same as stone | yes | Glass, ice and glowstone have no separate sample. |
| `explosion` | `explosion.mp3` | — | 1.0 | 0.94–1.06 | yes, max 48 | `explosion/freesound-medium-explosion-40472.mp3` (TNT sample; the only explosion event) |
| `bow.shoot` | `bow_shoot.mp3` | — | 0.55 | 0.96–1.06 | no (player-local) | `random/bow.ogg` |
| `arrow.hit` | `arrow_hit.mp3` | — | 0.55 | 0.94–1.08 | yes | `combat/bowhit3.ogg` |
| `combat.hit` | `combat_hit_1.mp3` … `combat_hit_5.mp3` | — | 0.62 | 0.94–1.08 | yes | `combat/hit1.ogg` … `hit5.ogg` |
| `player.hurt` | `player_hurt.mp3` | — | 0.70 | 0.94–1.06 | no | `damage/hit1.ogg` |
| `item.pickup` | `item_pickup.mp3` | — | 0.40 | 0.96–1.08 | no | `random/pop2.ogg` |
| `tnt.prime` | `tnt_prime.mp3` | — | 0.78 | 1 | yes, max 24 | `extra/activate tnt.mp3` |
| `player.death` | `death.mp3` | — | 0.95 | 1 | no | `extra/death.mp3` |
| `firework.launch` | `firework_launch.mp3` | — | 0.72 | 1 | yes, max 40 | `extra/firework.mp3` |
| `firework.burst` | `firework_burst.mp3` | — | 0.96 | 1 | yes, max 48 | `extra/firework.mp3` |
| `water.loop` | `water_loop.mp3` | — | 0.22 | 1 | no | `extra/swiming.mp3` |
| `totem.activate` | `totem-sound.mp3` | — | 0.56 | 0.98–1.02 | yes, max 32 | `extra/totem.mp3` |
| `food.eat` | `food_eat.mp3` | — | 0.45 | 0.94–1.08 | no | `random/eat1.ogg` |
| `potion.drink` | `potion_drink.mp3` | — | 0.50 | 0.96–1.05 | no | `random/drink.ogg` |
| `door.open` / `door.close` | `door_open.mp3` / `door_close.mp3` | — | 0.55 | 0.96–1.04 | yes | `block/wooden_door/open4.ogg`, `close2.ogg` |
| `chest.open` / `chest.close` | `chest_open.mp3` / `chest_close.mp3` | — | 0.55 | 0.96–1.04 | yes | `block/chest/open.ogg`, `close2.ogg` |
| `redstone.click` | `click.mp3` | — | 0.40 | 0.92–1.08 (ON higher / OFF lower) | yes | `click/click.ogg` |
| `ui.click` | `ui_click.mp3` | — | 0.50 | 0.98–1.02 | no | `ui/menu-click.mp3`. Menu, pause and modal buttons, excluding inventory slots. Audible while world audio is suspended. |
| `fire.ignite` | `fire_ignite.mp3` | — | 0.50 | 0.94–1.08 | yes | `fire/ignite.ogg` |
| `water.splash` | `water_splash.mp3` | — | 0.50 | 0.94–1.08 | yes | `liquid/splash2.ogg` |

Runtime files live in `public/audio/sfx/`. Replacement files are **mono MPEG-1 Layer III, 44.1 kHz, 96 kbps**. Vorbis is not shipped: WebKit `decodeAudioData` does not decode it, so iOS Safari and the iOS Yandex browser would stay silent. The supplied explosion was stereo 24 kHz and is downmixed to one channel before the panner. The rear-footstep bug was spatial routing, not stereo assets.

Catalog `block.*.step` stays positional (`yes` above) for world/mob callers. The **player** footstep caller passes `{ positional: false }` so first-person steps are centered. Hit, break, place and step of one material still share that material's files.

Not imported, because no event matches them: `levelup.ogg` (no XP event), `explode1.ogg` (the designated TNT sample already fills the single `explosion` event), `last hit before kill.ogg` (no separate finishing-blow event; it is not mixed into ordinary hits), `click_stereo.ogg` (same PCM as `click.ogg`).

Rebuild the production MP3s from the sources:

```bash
npm run audio:import-pack
```

`npm run audio:generate-sfx` no longer writes `public/audio/sfx/`. Pass `--out <directory>` to render the old procedural set somewhere else.

## Material groups

`BlockDefinition.soundGroup` is data-driven (`src/blocks/soundGroups.ts`). One family is reused for hit (quiet, slightly lower pitch), break (full), place (quieter), and step (much quieter). Gameplay must not switch on `BlockId` to pick a filename.

Silent: Air, Water, Lava.

## Minecraft Java 1.8 — local reference only

Original Minecraft sounds are **not** production assets. Do not commit, push, or ship them.

On a Windows machine with Minecraft Java installed, extract a comparison set with one command:

```bash
npm run audio:extract-reference
```

The script (`scripts/extract-minecraft-reference-sounds.mjs`):

1. Finds `%APPDATA%\.minecraft\assets` (also Linux/macOS defaults, or `--assets`).
2. Selects a 1.8 asset index (`1.8.json`, else the newest `1.8.x.json`).
3. Resolves logical keys through that index’s SHA-1 object map (hashes are not stored in the repo).
4. Copies friendly `.ogg` names into `.local/minecraft-reference-audio/` (gitignored).

Cloud/Linux agents without a Minecraft install cannot run this step; that is expected. The AudioManager architecture does not depend on those files.

## Not in this pass

Music, cave ambients, weather, unique mob voices, extra footstep files.
