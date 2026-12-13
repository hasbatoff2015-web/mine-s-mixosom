/**
 * Bundle the authoritative server for plain Node.
 * Dev still uses vite-node via `npm run dev:server`.
 * Disk plugins stay a runtime import(); they are not inlined.
 */
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const outfile = 'dist/server/index.mjs';
const workerOutfile = 'dist/server/announcement-image-worker.mjs';

await build({
  entryPoints: ['server/announcements/imageWorker.ts'],
  outfile: workerOutfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
});

await build({
  entryPoints: ['server/index.ts'],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  define: {
    __FC_BUILD_ID__: JSON.stringify((process.env.FC_BUILD_ID || 'dev').slice(0, 64)),
  },
  plugins: [
    {
      name: 'reject-client-runtime',
      setup(result) {
        result.onResolve({ filter: /^(three|three\/.*|vite|vite\/.*)$/ }, (args) => {
          return {
            errors: [{
              text: `Server bundle must not import ${args.path} (from ${args.importer})`,
            }],
          };
        });
      },
    },
  ],
});

const source = await readFile(outfile, 'utf8');
if (!source.includes('import(')) {
  throw new Error('Production bundle dropped runtime import(). Disk plugins must stay dynamic.');
}
if (source.includes('example enabled') || source.includes("name: 'example'")) {
  throw new Error('server/plugin-examples/hello.ts was inlined. Disk plugin loading must stay external.');
}
if (/\bfrom\s+["']three["']/.test(source) || /require\(\s*["']three["']\s*\)/.test(source)) {
  throw new Error('Production bundle references three.');
}
if (!/from\s+["']pg["']|import\s*\(\s*["']pg["']\s*\)/.test(source)) {
  throw new Error('Production bundle does not reference pg. The pool must stay an external import.');
}
if (source.includes('class ConnectionParameters')) {
  throw new Error('pg was inlined into the server bundle. It must stay external.');
}
if (/import\s*\(\s*["']esbuild["']\s*\)/.test(source) || /from\s+["']esbuild["']/.test(source)) {
  throw new Error('Production bundle imports esbuild. The dev worker compiler must stay off the release allowlist.');
}
if (!source.includes('./announcement-image-worker.mjs')) {
  throw new Error('Production bundle does not reference announcement-image-worker.mjs.');
}
const workerSource = await readFile(workerOutfile, 'utf8');
for (const pkg of ['pngjs', 'jpeg-js']) {
  if (!new RegExp(`from\\s+["']${pkg}["']`).test(workerSource)) {
    throw new Error(`Announcement worker does not import ${pkg} as an external package.`);
  }
}
for (const marker of ['admin_audit_log', 'idempotency_requests', 'schema_migrations', 'pg_advisory_lock']) {
  if (!source.includes(marker)) {
    throw new Error(`Production bundle is missing migration text (${marker}).`);
  }
}

console.log(`[build:server] ${outfile}`);
console.log('[build:server] npm packages, including ws and pg, stay external and resolve from node_modules.');
console.log('[build:server] builtin plugins are inside the bundle. Disk plugin import() is unchanged.');
console.log('[build:server] FC_EXAMPLE_PLUGIN looks beside dist/server/index.mjs via import.meta.url.');
console.log('[build:server] server/plugin-examples is not copied there. Example plugins stay a later task.');
