// Bundle into the ignored directory so a client fork is independent of vite-node.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
const outfile = '.local/scale.mjs';
await build({
  entryPoints: ['scripts/scale/lab.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile,
});
const child = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exitCode = child.status ?? 1;
