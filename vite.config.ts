import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { generatePlayerSkinCatalog } from './scripts/generate-player-skins.mjs';
import { readPlayerSkinContentHashes } from './scripts/player-skin-content-hashes.mjs';
import { rebaseBuiltPublicCss } from './scripts/rebase-public-css';

const PLAYER_SKIN_PUBLIC_DIR = resolve('public/textures/player/skins');
const PLAYER_SKIN_OVERRIDES = resolve('src/player/appearance/playerSkinModelOverrides.json');
const PLAYER_SKIN_HASH_MODULE = 'virtual:player-skin-content-hashes';
const PLAYER_SKIN_HASH_MODULE_RESOLVED = `\0${PLAYER_SKIN_HASH_MODULE}`;

/** First 16 hex chars of sha256 for each `public/textures/player/skins/*.png`. */
function playerSkinContentHashes(): Record<string, string> {
  return readPlayerSkinContentHashes(PLAYER_SKIN_PUBLIC_DIR);
}

function playerSkinHashPlugin(): Plugin {
  return {
    name: 'player-skin-content-hashes',
    resolveId(id) {
      if (id === PLAYER_SKIN_HASH_MODULE) return PLAYER_SKIN_HASH_MODULE_RESOLVED;
    },
    load(id) {
      if (id !== PLAYER_SKIN_HASH_MODULE_RESOLVED) return;
      return `export default ${JSON.stringify(playerSkinContentHashes())};`;
    },
    buildStart() {
      generatePlayerSkinCatalog();
    },
    configureServer(server) {
      generatePlayerSkinCatalog();
      server.watcher.add(PLAYER_SKIN_PUBLIC_DIR);
      server.watcher.add(PLAYER_SKIN_OVERRIDES);
    },
    handleHotUpdate(ctx) {
      const isSkinPng = ctx.file.startsWith(PLAYER_SKIN_PUBLIC_DIR) && ctx.file.endsWith('.png');
      const isOverride = ctx.file === PLAYER_SKIN_OVERRIDES;
      if (!isSkinPng && !isOverride) return;
      generatePlayerSkinCatalog();
      if (isSkinPng) {
        const mod = ctx.server.moduleGraph.getModuleById(PLAYER_SKIN_HASH_MODULE_RESOLVED);
        if (mod) ctx.server.moduleGraph.invalidateModule(mod);
      }
      ctx.server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}

/** Root-absolute public urls break when the ZIP is served from a nested directory. */
function rebasePublicCssPlugin(): Plugin {
  return {
    name: 'rebase-public-css-urls',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'asset' || !item.fileName.endsWith('.css')) continue;
        const css = typeof item.source === 'string' ? item.source : new TextDecoder().decode(item.source);
        item.source = rebaseBuiltPublicCss(css);
      }
    },
  };
}

const DEV_HOST = 'dev-game.megacraft.agariobrainrot.ru';

function devRoutesPlugin(): Plugin {
  return {
    name: 'dev-routes',
    config(_, { command, mode }) {
      if (command !== 'build') return;
      const { VITE_ANARCHY_URL = '' } = loadEnv(mode, process.cwd());
      const endpoint = URL.canParse(VITE_ANARCHY_URL) ? new URL(VITE_ANARCHY_URL) : undefined;
      const isDev = endpoint?.hostname === DEV_HOST && ['ws:', 'wss:'].includes(endpoint.protocol);
      if (mode !== 'development' && !isDev) return;
      return { build: { rollupOptions: { input: ['index.html', 'mob-viewer/index.html'] } } };
    },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const path = req.url?.split('?')[0] ?? '';
        if (path === '/mob-viewer' || path === '/mob-viewer/') {
          req.url = '/mob-viewer/index.html';
        }
        if (path === '/moveitems' || path === '/moveitems/') {
          req.url = req.url?.replace(/^\/moveitems\/?/, '/index.html') ?? '/index.html';
        }
        next();
      });
    },
  };
}

// `vite build` loads `.env.production` (`VITE_ANARCHY_URL`). `npm run dev` does not.
const fcBuildId = process.env.FC_BUILD_ID?.slice(0, 64) || 'dev';

export default defineConfig({
  base: './',
  define: {
    __FC_BUILD_ID__: JSON.stringify(fcBuildId),
  },
  plugins: [playerSkinHashPlugin(), devRoutesPlugin(), rebasePublicCssPlugin()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2020',
    // Flatten nested touch selectors for WebViews that support :has() but lack CSS nesting.
    cssTarget: 'chrome105',
  },
  server: {
    host: true,
    allowedHosts: [DEV_HOST],
    port: 4173,
  },
  test: {
    environment: 'node',
    setupFiles: ['./tests/setupClientEntityHost.ts'],
  },
});
