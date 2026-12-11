import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped release helper; the shell scripts call the same module
import { assertOutsideWorldData, assertReleaseBundle, assertReleaseId, cleanupPlan, copyRuntimePackages, externalPackageNames, gitReleaseId, installRelease, packRelease, packageNameFromSpecifier, runtimeDependencyClosure, siblingServerBundles, WORLD_DATA_ROOT } from '../../scripts/release-ops.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../..');
const bashProbe = spawn('bash', ['-c', 'echo ok'], { stdio: 'ignore' });
const bashAvailable = await new Promise<boolean>((resolve) => {
  bashProbe.on('error', () => resolve(false));
  bashProbe.on('exit', (code) => resolve(code === 0));
});

async function fixtureRelease(parent: string, name: string): Promise<string> {
  const dir = join(parent, name);
  await mkdir(join(dir, 'dist/server'), { recursive: true });
  await mkdir(join(dir, 'dist/admin'), { recursive: true });
  await mkdir(join(dir, 'node_modules/ws'), { recursive: true });
  await mkdir(join(dir, 'node_modules/pg'), { recursive: true });
  await mkdir(join(dir, 'worlds/anarchy'), { recursive: true });
  await writeFile(join(dir, 'dist/server/index.mjs'), 'export {}\n');
  await writeFile(join(dir, 'dist/admin/index.html'), '<!doctype html><title>admin</title>\n');
  await writeFile(join(dir, 'node_modules/ws/package.json'), '{"name":"ws"}\n');
  await writeFile(join(dir, 'node_modules/pg/package.json'), '{"name":"pg","dependencies":{}}\n');
  await writeFile(join(dir, 'worlds/anarchy/world.json'), '{"keep":true}\n');
  return dir;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, cwd: ROOT });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString(); });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, out, err }));
  });
}

describe('release layout', () => {
  it('accepts a git sha and rejects path segments', () => {
    expect(assertReleaseId('228492d')).toBeUndefined();
    expect(assertReleaseId('228492d6607b')).toBeUndefined();
    expect(gitReleaseId(ROOT)).toMatch(/^[0-9a-f]{12,}$/);
    for (const id of ['', '.', '..', '../etc', 'a/b', 'rel ease', '/opt/frontier-cubes']) {
      expect(() => assertReleaseId(id)).toThrow(/invalid release id/);
    }
  });

  it('refuses world data paths and keeps them out of an installed release', async () => {
    expect(() => assertOutsideWorldData(`${WORLD_DATA_ROOT}/worlds/anarchy`)).toThrow(/world data/);
    expect(() => assertOutsideWorldData(WORLD_DATA_ROOT)).toThrow(/world data/);

    const parent = await mkdtemp(join(tmpdir(), 'fc-release-'));
    const source = await fixtureRelease(parent, 'source');
    const worlds = join(parent, 'var-worlds');
    await mkdir(join(worlds, 'anarchy'), { recursive: true });
    const sentinel = join(worlds, 'anarchy', 'world.json');
    await writeFile(sentinel, '{"blocks":1}\n');
    try {
      const dest = await installRelease({ root: join(parent, 'opt'), source, releaseId: '228492d6607b' });
      expect(dest).toBe(join(parent, 'opt', 'releases', '228492d6607b'));
      expect(await readFile(join(dest, 'dist/server/index.mjs'), 'utf8')).toContain('export');
      expect(await readFile(join(dest, 'dist/admin/index.html'), 'utf8')).toContain('admin');
      expect(await readFile(join(dest, 'node_modules/ws/package.json'), 'utf8')).toContain('ws');
      expect(await readFile(join(dest, 'RELEASE_ID'), 'utf8')).toBe('228492d6607b\n');
      await expect(readFile(join(dest, 'worlds/anarchy/world.json'), 'utf8')).rejects.toThrow();
      expect(await readFile(sentinel, 'utf8')).toBe('{"blocks":1}\n');
      await expect(installRelease({
        root: join(parent, 'opt'),
        source,
        releaseId: '228492d6607b',
      })).rejects.toThrow(/already exists/);

      const packed = await packRelease({ repo: source, releaseId: 'aabbccddee01' });
      expect(packed.out).toBe(join(source, 'release', 'aabbccddee01'));
      expect(await readFile(join(packed.out, 'dist/server/index.mjs'), 'utf8')).toContain('export');
      expect(await readFile(join(packed.out, 'dist/admin/index.html'), 'utf8')).toContain('admin');
      expect(await readFile(join(packed.out, 'node_modules/ws/package.json'), 'utf8')).toContain('ws');
      expect(await readFile(join(packed.out, 'package.json'), 'utf8')).toContain('frontier-cubes-server');
      expect(await readFile(join(packed.out, 'RELEASE_ID'), 'utf8')).toBe('aabbccddee01\n');
      await expect(readFile(join(packed.out, 'worlds/anarchy/world.json'), 'utf8')).rejects.toThrow();
      const again = await packRelease({ repo: source, releaseId: 'aabbccddee01' });
      expect(again.out).toBe(packed.out);
      const explicit = join(parent, 'explicit-pack');
      await packRelease({ repo: source, out: explicit, releaseId: 'aabbccddee01' });
      await expect(packRelease({ repo: source, out: explicit, releaseId: 'aabbccddee01' })).rejects.toThrow(/already exists/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it('plans cleanup without current, previous, or world paths', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-clean-'));
    const root = join(parent, 'opt');
    await mkdir(join(root, 'releases/currentish'), { recursive: true });
    await mkdir(join(root, 'releases/previousish'), { recursive: true });
    await mkdir(join(root, 'releases/oldone'), { recursive: true });
    try {
      expect(await cleanupPlan(root, '', 'previousish')).toEqual([]);
      expect(await cleanupPlan(root, 'currentish', 'currentish')).toEqual([]);
      expect(await cleanupPlan(root, 'currentish', 'previousish')).toEqual(['oldone']);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
});

describe('release shell scripts', () => {
  const scripts = [
    'scripts/deploy-release.sh',
    'scripts/rollback-release.sh',
    'scripts/cleanup-releases.sh',
    'scripts/lib/release-common.sh',
  ];

  it('names the three systemd services, the bundle, and the atomic symlink', async () => {
    const deploy = await readFile(join(ROOT, 'scripts/deploy-release.sh'), 'utf8');
    const rollback = await readFile(join(ROOT, 'scripts/rollback-release.sh'), 'utf8');
    const common = await readFile(join(ROOT, 'scripts/lib/release-common.sh'), 'utf8');
    const health = await readFile(join(ROOT, 'scripts/check-game-servers.mjs'), 'utf8');
    expect(common).toContain('frontier-cubes-anarchy.service');
    expect(common).toContain('frontier-cubes-survival.service');
    expect(common).toContain('frontier-cubes-peaceful.service');
    expect(common).toContain('ln -s "$target" "$root/current.new"');
    expect(common).toContain('mv -Tf "$root/current.new" "$root/current"');
    expect(common).toContain('dist/server/index.mjs');
    expect(common).toContain('node_modules/ws/package.json');
    expect(common).toContain('node_modules/pg/package.json');
    expect(common).toContain('check-game-servers.mjs');
    expect(deploy).not.toMatch(/systemctl daemon-reload/);
    expect(rollback).toContain('switch_current');
    for (const mode of ['anarchy', 'survival', 'peaceful']) {
      expect(health).toContain(`mode: '${mode}'`);
      expect(health).toContain(`world: '${mode}'`);
    }
    expect(health).toContain('2567');
    expect(health).toContain('2568');
    expect(health).toContain('2569');
    for (const script of scripts) {
      const text = await readFile(join(ROOT, script), 'utf8');
      expect(text).not.toContain('vite-node');
      expect(text).not.toContain('dev:server');
      expect(text).not.toContain('npm install');
      expect(text).not.toContain('npm ci');
      expect(text).not.toMatch(/rm\s+-rf\s+\/var\/lib\/frontier-cubes/);
      expect(text).not.toContain('worlds/*');
    }
  });

  it.skipIf(!bashAvailable || process.platform === 'win32')('deploys, rolls back, and leaves world bytes untouched', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-deploy-sh-'));
    const opt = join(parent, 'opt');
    const worlds = join(parent, 'worlds', 'anarchy');
    const sentinel = join(worlds, 'world.json');
    await mkdir(worlds, { recursive: true });
    await writeFile(sentinel, '{"keep":1}\n');
    const sourceA = await fixtureRelease(parent, 'pack-a');
    const sourceB = await fixtureRelease(parent, 'pack-b');
    const sourceC = await fixtureRelease(parent, 'pack-c');
    const systemctlLog = join(parent, 'systemctl.log');
    const systemctl = join(parent, 'systemctl');
    const health = join(parent, 'health.sh');
    await writeFile(systemctl, '#!/bin/bash\nprintf \'%s\\n\' "$*" >> "$SYSTEMCTL_LOG"\nexit 0\n');
    await writeFile(health, `#!/bin/bash
id=$(basename "$(readlink "$FC_OPT_ROOT/current")")
if [[ "$id" == "$UNHEALTHY_ID" ]]; then
  echo "unhealthy $id" >&2
  exit 1
fi
echo "[status:servers] anarchy, survival, peaceful ready"
`);
    await chmod(systemctl, 0o755);
    await chmod(health, 0o755);
    const env = {
      ...process.env,
      FC_OPT_ROOT: opt,
      FC_SYSTEMCTL: systemctl,
      SYSTEMCTL_LOG: systemctlLog,
      FC_HEALTHCHECK: health,
      FC_HEALTH_TIMEOUT: '1',
      FC_HEALTH_INTERVAL: '0.2',
      UNHEALTHY_ID: 'none',
    };
    try {
      const refused = await run('bash', [
        'scripts/deploy-release.sh',
        '--release-id', 'aabbccd',
        '--source', sourceA,
        '--root', '/var/lib/frontier-cubes',
      ], env);
      expect(refused.code).not.toBe(0);
      expect(refused.err).toContain('refusing to touch world data');

      const first = await run('bash', [
        'scripts/deploy-release.sh',
        '--release-id', 'aaaaaaa',
        '--source', sourceA,
        '--root', opt,
      ], env);
      expect(first.code).toBe(0);
      expect(first.out).toContain('deployed aaaaaaa');
      expect(await readFile(join(opt, 'current', 'RELEASE_ID'), 'utf8')).toBe('aaaaaaa\n');
      await expect(readFile(join(opt, 'releases', 'aaaaaaa', 'worlds/anarchy/world.json'), 'utf8')).rejects.toThrow();

      const failed = await run('bash', [
        'scripts/deploy-release.sh',
        '--release-id', 'bbbbbbb',
        '--source', sourceB,
        '--root', opt,
      ], { ...env, UNHEALTHY_ID: 'bbbbbbb' });
      expect(failed.code).not.toBe(0);
      expect(failed.err).toContain('restoring release aaaaaaa');
      expect(await readFile(join(opt, 'current', 'RELEASE_ID'), 'utf8')).toBe('aaaaaaa\n');
      expect(await readFile(join(opt, 'releases', 'bbbbbbb', 'RELEASE_ID'), 'utf8')).toBe('bbbbbbb\n');

      const second = await run('bash', [
        'scripts/deploy-release.sh',
        '--release-id', 'ccccccc',
        '--source', sourceC,
        '--root', opt,
      ], { ...env, UNHEALTHY_ID: 'none' });
      expect(second.code).toBe(0);
      expect(await readFile(join(opt, 'previous'), 'utf8')).toBe('aaaaaaa\n');
      expect(await readFile(join(opt, 'current', 'RELEASE_ID'), 'utf8')).toBe('ccccccc\n');

      const dry = await run('bash', ['scripts/cleanup-releases.sh', '--root', opt], env);
      expect(dry.code).toBe(0);
      expect(dry.out).toContain('would remove');
      expect(dry.out).toContain('bbbbbbb');
      expect(await readFile(join(opt, 'releases', 'bbbbbbb', 'RELEASE_ID'), 'utf8')).toContain('bbbbbbb');

      const applied = await run('bash', ['scripts/cleanup-releases.sh', '--root', opt, '--apply'], env);
      expect(applied.code).toBe(0);
      await expect(readFile(join(opt, 'releases', 'bbbbbbb', 'RELEASE_ID'), 'utf8')).rejects.toThrow();
      expect(await readFile(join(opt, 'releases', 'aaaaaaa', 'RELEASE_ID'), 'utf8')).toContain('aaaaaaa');
      expect(await readFile(join(opt, 'releases', 'ccccccc', 'RELEASE_ID'), 'utf8')).toContain('ccccccc');

      const back = await run('bash', ['scripts/rollback-release.sh', '--root', opt], env);
      expect(back.code).toBe(0);
      expect(back.out).toContain('rolled back to aaaaaaa');
      expect(await readFile(join(opt, 'current', 'RELEASE_ID'), 'utf8')).toBe('aaaaaaa\n');
      expect(await readFile(join(opt, 'previous'), 'utf8')).toBe('ccccccc\n');
      expect(await readFile(sentinel, 'utf8')).toBe('{"keep":1}\n');

      const failedBack = await run('bash', ['scripts/rollback-release.sh', '--root', opt], {
        ...env,
        UNHEALTHY_ID: 'ccccccc',
      });
      expect(failedBack.code).not.toBe(0);
      expect(failedBack.err).toContain('returning current to aaaaaaa');
      expect(failedBack.err).toContain('restored release is healthy; rollback still failed');
      expect(await readFile(join(opt, 'current', 'RELEASE_ID'), 'utf8')).toBe('aaaaaaa\n');
      expect(await readFile(join(opt, 'previous'), 'utf8')).toBe('ccccccc\n');
      expect(await readFile(sentinel, 'utf8')).toBe('{"keep":1}\n');

      const log = await readFile(systemctlLog, 'utf8');
      expect(log).toContain('frontier-cubes-anarchy.service');
      expect(log).toContain('frontier-cubes-survival.service');
      expect(log).toContain('frontier-cubes-peaceful.service');
      expect(log).toContain('restart');
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  }, 30_000);
});

async function directoryBytes(dir: string): Promise<number> {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) total += await directoryBytes(full);
    else if (entry.isFile()) total += (await stat(full)).size;
  }
  return total;
}

describe('postgres runtime closure', () => {
  it('ignores prose that looks like an import and keeps real package names', () => {
    expect(packageNameFromSpecifier('${name}')).toBeNull();
    expect(packageNameFromSpecifier('pg')).toBe('pg');
    expect(packageNameFromSpecifier('@scope/pkg/file.js')).toBe('@scope/pkg');
    expect(externalPackageNames("ok(`removed from '\${name}'.`);\nimport pg from 'pg';\nimport ws from 'ws';\n")).toEqual(['pg', 'ws']);
  });

  it('follows production manifests and leaves optional packages behind', () => {
    const closure = runtimeDependencyClosure(ROOT, ['ws', 'pg']);
    const names = closure.map((pkg: { name: string; dependencies: string[] }) => pkg.name);
    for (const name of ['ws', 'pg', 'pg-pool', 'pg-protocol', 'pg-types', 'pgpass', 'split2', 'xtend']) {
      expect(names).toContain(name);
    }
    for (const name of ['three', 'pg-cloudflare', 'pg-native', 'bufferutil', 'utf-8-validate']) {
      expect(names).not.toContain(name);
    }
    for (const pkg of closure as Array<{ name: string; dependencies: string[] }>) {
      for (const dep of pkg.dependencies) expect(names).toContain(dep);
    }
  });

  it('rejects a release that omitted a declared pg dependency', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-pg-missing-'));
    try {
      const source = await fixtureRelease(parent, 'source');
      await writeFile(join(source, 'node_modules/pg/package.json'), `${JSON.stringify({
        name: 'pg',
        dependencies: { 'pg-pool': '1.0.0' },
      })}\n`);
      await expect(assertReleaseBundle(source)).rejects.toThrow(/pg-pool/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it('packs a release that can import pg and ws without npm install', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-pg-closure-'));
    const dest = join(parent, 'release');
    try {
      const copied = await copyRuntimePackages(ROOT, dest, ['ws', 'pg']);
      expect(copied).toContain('pg');
      expect(copied).toContain('ws');
      expect(copied).toContain('pg-pool');
      await mkdir(join(dest, 'dist/server'), { recursive: true });
      await mkdir(join(dest, 'dist/admin'), { recursive: true });
      await writeFile(join(dest, 'dist/server/index.mjs'), "import 'pg';\nimport 'ws';\n");
      await writeFile(join(dest, 'dist/admin/index.html'), '<!doctype html><title>admin</title>\n');
      await writeFile(join(dest, 'package.json'), `${JSON.stringify({ name: 'frontier-cubes-server', private: true, type: 'module' })}\n`);
      await writeFile(join(dest, 'check.mjs'), `
        import pg from 'pg';
        import WebSocket from 'ws';
        import 'pg-pool';
        import 'pg-types';
        import 'pg-protocol';
        import 'pgpass';
        import 'split2';
        import 'xtend';
        const Pool = pg.Pool ?? pg.default?.Pool;
        if (typeof Pool !== 'function') throw new Error('missing pg.Pool');
        if (typeof WebSocket !== 'function') throw new Error('missing ws');
      `);
      await assertReleaseBundle(dest);
      const child = spawn(process.execPath, ['check.mjs'], { cwd: dest });
      const result = await new Promise<{ code: number | null; err: string }>((resolve, reject) => {
        let err = '';
        child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString(); });
        child.on('error', reject);
        child.on('exit', (code) => resolve({ code, err }));
      });
      expect(result.err).toBe('');
      expect(result.code).toBe(0);
      await expect(readFile(join(dest, 'node_modules/three/package.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(dest, 'node_modules/pg-cloudflare/package.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(dest, 'node_modules/pg-native/package.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(dest, 'worlds/anarchy/world.json'), 'utf8')).rejects.toThrow();
      expect(await directoryBytes(dest)).toBeLessThan(20 * 1024 * 1024);
      await rm(join(dest, 'node_modules/pg-pool'), { recursive: true, force: true });
      await expect(assertReleaseBundle(dest)).rejects.toThrow(/pg-pool/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  }, 30_000);

  it('stops the release when the announcement worker or its packages are missing', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-announce-release-'));
    try {
      const source = await fixtureRelease(parent, 'source');
      await writeFile(join(source, 'dist/server/index.mjs'), 'new URL("./announcement-image-worker.mjs", import.meta.url);\n');
      await expect(assertReleaseBundle(source)).rejects.toThrow(/announcement-image-worker\.mjs/);
      await writeFile(join(source, 'dist/server/announcement-image-worker.mjs'), "import { PNG } from 'pngjs';\nimport jpeg from 'jpeg-js';\n");
      await expect(assertReleaseBundle(source)).rejects.toThrow(/jpeg-js/);
      await mkdir(join(source, 'node_modules/jpeg-js'), { recursive: true });
      await writeFile(join(source, 'node_modules/jpeg-js/package.json'), '{"name":"jpeg-js"}\n');
      await expect(assertReleaseBundle(source)).rejects.toThrow(/pngjs/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it('packs the announcement worker and only its external packages', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-announce-pack-'));
    try {
      const source = await fixtureRelease(parent, 'source');
      await writeFile(
        join(source, 'dist/server/index.mjs'),
        'new URL("./announcement-image-worker.mjs", import.meta.url);\n',
      );
      await writeFile(
        join(source, 'dist/server/announcement-image-worker.mjs'),
        "import { PNG } from 'pngjs';\nimport jpeg from 'jpeg-js';\nexport { PNG, jpeg };\n",
      );
      await mkdir(join(source, 'node_modules/pngjs'), { recursive: true });
      await mkdir(join(source, 'node_modules/jpeg-js'), { recursive: true });
      await mkdir(join(source, 'node_modules/left-behind'), { recursive: true });
      await writeFile(join(source, 'node_modules/pngjs/package.json'), '{"name":"pngjs"}\n');
      await writeFile(join(source, 'node_modules/pngjs/index.js'), 'export const PNG = function PNG() {};\n');
      await writeFile(join(source, 'node_modules/jpeg-js/package.json'), '{"name":"jpeg-js"}\n');
      await writeFile(join(source, 'node_modules/jpeg-js/index.js'), 'export default {};\n');
      await writeFile(join(source, 'node_modules/left-behind/package.json'), '{"name":"left-behind"}\n');
      expect(siblingServerBundles(await readFile(join(source, 'dist/server/index.mjs'), 'utf8')))
        .toEqual(['announcement-image-worker.mjs']);
      const packed = await packRelease({ repo: source, releaseId: 'announcepack1' });
      expect(await readFile(join(packed.out, 'dist/server/announcement-image-worker.mjs'), 'utf8')).toContain('pngjs');
      expect(await readFile(join(packed.out, 'node_modules/pngjs/package.json'), 'utf8')).toContain('pngjs');
      expect(await readFile(join(packed.out, 'node_modules/jpeg-js/package.json'), 'utf8')).toContain('jpeg-js');
      await expect(readFile(join(packed.out, 'node_modules/left-behind/package.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(packed.out, 'node_modules/esbuild/package.json'), 'utf8')).rejects.toThrow();
      const installed = await installRelease({
        root: join(parent, 'opt'),
        source: packed.out,
        releaseId: 'announcepack1',
      });
      await assertReleaseBundle(installed);
      expect(await readFile(join(installed, 'dist/server/announcement-image-worker.mjs'), 'utf8')).toContain('jpeg-js');
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it('decodes a PNG from the installed production release, not the source tree', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fc-announce-prod-'));
    const script = `
      import { Worker } from 'node:worker_threads';
      import { PNG } from 'pngjs';
      const png = new PNG({ width: 4, height: 3 });
      for (let i = 0; i < png.data.length; i += 4) {
        png.data[i] = 200;
        png.data[i + 3] = 255;
      }
      const bytes = PNG.sync.write(png);
      const worker = new Worker(new URL('./dist/server/announcement-image-worker.mjs', import.meta.url));
      const copy = new Uint8Array(bytes);
      worker.on('message', (message) => {
        if (!message.ok || !/^[a-f0-9]{64}$/.test(message.hash) || message.width !== 4 || message.height !== 3) {
          console.error(message.ok ? 'unexpected image' : message.message);
          process.exit(1);
        }
        console.log('release-worker-ok ' + message.hash.slice(0, 12));
        worker.terminate();
      });
      worker.on('error', (error) => {
        console.error(error && error.message ? error.message : error);
        process.exit(1);
      });
      worker.postMessage({ id: 1, bytes: copy }, [copy.buffer]);
    `;
    try {
      const packed = await packRelease({
        repo: ROOT,
        out: join(parent, 'pack'),
        releaseId: 'announceprod1',
      });
      const installed = await installRelease({
        root: join(parent, 'opt'),
        source: packed.out,
        releaseId: 'announceprod1',
      });
      expect(await readFile(join(installed, 'dist/server/announcement-image-worker.mjs'), 'utf8')).toContain("from \"pngjs\"");
      expect(await readFile(join(installed, 'node_modules/pngjs/package.json'), 'utf8')).toContain('"name": "pngjs"');
      expect(await readFile(join(installed, 'node_modules/jpeg-js/package.json'), 'utf8')).toContain('"name": "jpeg-js"');
      await expect(readFile(join(installed, 'node_modules/esbuild/package.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(installed, 'node_modules/vitest/package.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(installed, 'node_modules/three/package.json'), 'utf8')).rejects.toThrow();
      await writeFile(join(installed, 'decode-announcement.mjs'), script);
      const child = spawn(process.execPath, ['decode-announcement.mjs'], { cwd: installed });
      const result = await new Promise<{ code: number | null; out: string; err: string }>((resolve, reject) => {
        let out = '';
        let err = '';
        child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString(); });
        child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString(); });
        child.on('error', reject);
        child.on('exit', (code) => resolve({ code, out, err }));
      });
      expect(result.err).toBe('');
      expect(result.out).toContain('release-worker-ok');
      expect(result.code).toBe(0);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  }, 60_000);
});
