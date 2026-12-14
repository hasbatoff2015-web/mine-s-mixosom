// Run on the generator only. OpenSSH is the only service required on the VPS.
import { build } from 'esbuild';
import { execFileSync, fork, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { combine, ranges, hostUsage } from './measurements.mjs';

process.umask(0o077);
const env = process.env;
const [target, group = 'one'] = process.argv.slice(2);
const worlds = ['anarchy', 'survival', 'peaceful'];
const modes = group === 'trio' ? worlds : [env.WORLD ?? 'anarchy'];
const choices = [
  'daily',
  'construction',
  'explore',
  'pvp',
  'farm',
  'town',
  'raid',
  'spawn',
  'join',
  'stress',
  'spread',
  'mixed',
  'slow',
];
const list = (s) => s.trim().split(/\s+/);
const levels = list(env.LEVELS ?? '25 50 100 150 200 300').map(Number);
const profiles = list(env.PROFILES ?? 'daily');
const workers = Number(env.WORKERS ?? 4);
const profiling = env.LAB_PROFILE === '1';
const seconds = Number(env.SECONDS_PER_RUN ?? 120);
const radius = Number(env.RADIUS ?? 4);
const warm = Number(env.WARM ?? 15000);
const port = Number(env.SSH_PORT ?? 22);
const node = env.VPS_NODE ?? 'node';
const bounded = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
if (
  !/^[a-z_][\w-]*@[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target ?? '') ||
  target.startsWith('root@') ||
  !['one', 'trio'].includes(group) ||
  !modes.every((m) => worlds.includes(m)) ||
  !bounded(port, 1, 65535) ||
  !bounded(seconds, 1, 86400) ||
  !bounded(warm, 0, 180000) ||
  !bounded(radius, 1, 8) ||
  !bounded(workers, 1, 32) ||
  levels.some((n, i) => !bounded(n, 1, 300) || (i && n <= levels[i - 1])) ||
  new Set(profiles).size !== profiles.length ||
  profiles.some((p) => !choices.includes(p)) ||
  !(node === 'node' || /^\/[a-zA-Z0-9_./-]+$/.test(node)) ||
  process.platform !== 'linux' ||
  !process.version.startsWith('v24.')
)
  throw Error('Use Node 24 on Linux/WSL, a non-root user@host and one or trio. See docs/DISTRIBUTED_LOAD.md');

const sshArgs = [
  '-F',
  '/dev/null',
  '-T',
  '-p',
  String(port),
  '-o',
  'BatchMode=yes',
  '-o',
  'StrictHostKeyChecking=yes',
  '-o',
  'ConnectTimeout=15',
  '-o',
  'ServerAliveInterval=10',
  '-o',
  'ServerAliveCountMax=3',
  '-o',
  'ExitOnForwardFailure=yes',
];
if (env.SSH_KEY) sshArgs.push('-o', 'IdentitiesOnly=yes', '-i', env.SSH_KEY);
if (env.KNOWN_HOSTS) sshArgs.push('-o', 'UserKnownHostsFile=' + env.KNOWN_HOSTS);
const out = mkdtempSync('.scale-remote-');
console.log('Results', out);
const tmp = mkdtempSync('/tmp/mc-gen-');
const entry = tmp + '/lab.mjs';
const json = (name, value) => writeFileSync(out + '/' + name + '.json', JSON.stringify(value));
const controller = readFileSync(new URL('./remote.mjs', import.meta.url), 'utf8');
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
const remote = 'exec env -i PATH="$PATH" ' + node + ' --input-type=module -e ' + quote(controller);
const live = new Set();
function stop() {
  for (const child of live) child.kill();
  rmSync(tmp, { recursive: true, force: true });
}
process.once('exit', stop);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => process.exit(1));

const { outputFiles } = await build({
  entryPoints: ['scripts/scale/lab.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  write: false,
  banner: { js: "import {createRequire as _cr} from 'node:module'; const require=_cr(import.meta.url);" },
});
const code = Buffer.from(outputFiles[0].contents);
const sha256 = createHash('sha256').update(code).digest('hex');
writeFileSync(entry, code);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
json('run', {
  sha256,
  revision: git('rev-parse', 'HEAD'),
  dirty: !!git('status', '--porcelain'),
  group,
  modes,
  profiles,
  levels,
  workers,
  seconds,
  warm,
  radius,
  profiling,
  node: process.version,
  model: cpus()[0]?.model,
  cores: availableParallelism(),
  transport: 'OpenSSH per worker',
});

let first = true;
for (const profile of profiles)
  for (const n of levels) {
    const name = profile + '-' + n;
    console.log('Starting', name, modes.join(','));
    const failure = Promise.withResolvers();
    let phase = 'server startup';
    let timer;
    const fail = (err) => failure.reject(err);
    const timeout = (what, ms) => {
      phase = what;
      clearTimeout(timer);
      timer = setTimeout(() => fail(Error('timeout: ' + phase)), ms);
    };
    function track(child, label) {
      live.add(child);
      child.once('error', fail);
      child.stdin?.on('error', fail);
      child.once('close', (rc, signal) => {
        if (live.delete(child) && (rc !== 0 || label === 'tunnel'))
          fail(Error(label + ' exited ' + (signal ?? rc)));
      });
      return child;
    }
    function ssh(extra, command, label) {
      return track(
        spawn('ssh', [...sshArgs, ...extra, target, command], { stdio: ['pipe', 'pipe', 'inherit'] }),
        label,
      );
    }
    const slots = modes.map((mode) => ({
      mode,
      workers: [],
      listening: Promise.withResolvers(),
      prepared: Promise.withResolvers(),
      end: Promise.withResolvers(),
      result: Promise.withResolvers(),
    }));
    const complete = Promise.withResolvers();
    async function run() {
      timeout('server startup', 120000);
      const control = ssh(['-o', 'ClearAllForwardings=yes'], remote, 'controller');
      let finished = false;
      control.once('close', () => {
        if (!finished) fail(Error('VPS closed before completing the level'));
      });
      const send = (line) => control.stdin.write(line + '\n');
      createInterface({ input: control.stdout }).on('line', (line) => {
        try {
          const msg = JSON.parse(line);
          if (msg.event === 'complete') {
            finished = true;
            return complete.resolve(msg);
          }
          const slot = slots.find((s) => s.mode === msg.mode);
          if (!slot) throw Error('unknown world');
          if (msg.event === 'profile' && profiling) {
            const data = Buffer.from(msg.data, 'base64');
            if (!Array.isArray(JSON.parse(data.toString('utf8')).nodes)) throw Error('invalid profile');
            writeFileSync(out + '/' + name + '-' + slot.mode + '.cpuprofile', data);
            slot.profiled = true;
          } else if (msg.event === 'listening' && bounded(msg.port, 1, 65535))
            slot.listening.resolve(msg.port);
          else if (msg.event === 'prepared') slot.prepared.resolve();
          else if (msg.event === 'begin') {
            slot.began = Date.now();
            for (const worker of slot.workers) worker.child.send('begin');
          } else if (msg.event === 'end') {
            for (const worker of slot.workers) worker.child.send('end');
            slot.end.resolve();
          } else if (msg.event === 'result') slot.result.resolve(msg.output);
          else throw Error('unexpected server event');
        } catch (e) {
          fail(e);
        }
      });
      send(
        JSON.stringify({
          bundle: code.toString('base64'),
          sha256,
          modes,
          profile,
          n,
          seconds,
          radius,
          warm,
          profiling,
        }),
      );
      const ports = await Promise.all(slots.map((s) => s.listening.promise));
      const pool = [];
      async function arm(slot, port, range) {
        const i = pool.length;
        const path = tmp + '/' + name + '-' + i;
        const tunnel = ssh(['-L', path + ':127.0.0.1:' + port], 'echo ready && exec cat', 'tunnel');
        const worker = {
          tunnel,
          armed: Promise.withResolvers(),
          ready: Promise.withResolvers(),
          done: Promise.withResolvers(),
        };
        pool.push(worker);
        slot.workers.push(worker);
        createInterface({ input: tunnel.stdout }).once('line', (line) => {
          if (line !== 'ready') return fail(Error('tunnel failed'));
          const child = track(
            fork(entry, [profile, String(n), String(seconds), '-', slot.mode], {
              cwd: tmp,
              execArgv: [],
              serialization: 'advanced',
              env: {
                LAB_ROLE: 'worker',
                LAB_OFFSET: String(range.offset),
                LAB_SIZE: String(range.size),
                LAB_SOCKET: path,
                RADIUS: String(radius),
                HOME: tmp,
                TMPDIR: tmp,
              },
            }),
            'generator',
          );
          worker.child = child;
          let reported = false;
          child.once('close', () => {
            if (!reported) fail(Error('generator exited without metrics'));
          });
          child.on('message', (msg) => {
            if (msg.armed) worker.armed.resolve();
            else if (msg.ready) worker.ready.resolve(msg);
            else if (msg.done) {
              reported = true;
              worker.done.resolve(msg);
            } else fail(Error('unexpected generator event'));
          });
        });
        return worker.armed.promise;
      }
      timeout('tunnels and workers', 120000);
      const jobs = slots.flatMap((slot, i) =>
        ranges(n, workers).map((range) => () => arm(slot, ports[i], range)),
      );
      // Bound concurrent SSH handshakes, including on hosts with low MaxStartups.
      for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((job) => job()));
      timeout('join', 165000);
      for (const worker of pool) worker.child.send('join');
      await Promise.all(pool.map((w) => w.ready.promise));
      send('prepare');
      timeout('preparation and warmup', warm + 100000);
      await Promise.all(slots.map((s) => s.prepared.promise));
      console.log('Measuring', name, pool.length, 'generator processes');
      timeout('measurement', seconds * 1000 + 90000);
      send('go');
      await Promise.all(slots.map((s) => s.end.promise));
      timeout('collecting results', 110000);
      await Promise.all(pool.map((w) => w.done.promise));
      send('release');
      for (const { tunnel } of pool) {
        live.delete(tunnel);
        tunnel.stdin.end();
      }
      const outputs = await Promise.all(slots.map((s) => s.result.promise));
      const host = await complete.promise;
      if (profiling && !slots.every((s) => s.profiled)) throw Error('missing profile');
      if (host.sha256 !== sha256) throw Error('bundle mismatch');
      const overlapMs =
        Math.min(...outputs.map((a) => a.startUtc + a.ms)) - Math.max(...outputs.map((a) => a.startUtc));
      const hostMetrics = hostUsage(host.samples);
      const starts = slots.map((s) => s.began);
      const beginSkewMs = Math.max(...starts) - Math.min(...starts);
      json(name + '-host', { ...host, overlapMs, beginSkewMs, ...hostMetrics });
      for (const [i, slot] of slots.entries()) {
        const ready = await Promise.all(slot.workers.map((w) => w.ready.promise));
        const done = await Promise.all(slot.workers.map((w) => w.done.promise));
        const record = combine(outputs[i], ready, done);
        Object.assign(record.summary, { overlapMs, beginSkewMs, ...hostMetrics });
        record.summary.complete &&= overlapMs > 0;
        json(name + '-' + slot.mode, record);
        const row = record.summary;
        if (first) appendFileSync(out + '/summary.csv', Object.keys(row).join(',') + '\n');
        first = false;
        appendFileSync(out + '/summary.csv', Object.values(row).join(',') + '\n');
        console.log(
          slot.mode,
          row.tps.toFixed(2),
          'TPS',
          row.stateHz.toFixed(2),
          'states/s',
          row.active + '/' + n,
          'active',
          row.minWorkerHz.toFixed(2),
          'min worker Hz',
          row.complete ? '' : 'INCOMPLETE',
        );
        if (row.minWorkerHz < 19)
          console.warn(slot.mode, 'generator below 19 Hz; inspect per-worker load before interpreting TPS');
        if (!row.complete) process.exitCode = 2;
      }
    }
    try {
      await Promise.race([run(), failure.promise]);
    } catch (err) {
      json(name + '-failure', { phase, error: err.message });
      console.error(name, phase, err.message);
      process.exit(1);
    } finally {
      clearTimeout(timer);
    }
  }
