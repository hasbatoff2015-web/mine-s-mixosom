// Executed via SSH stdin/stdout on the VPS. No listening control socket.
// One invocation owns one level, including all its worlds and scratch files.
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, openSync, closeSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { availableParallelism, cpus, totalmem } from 'node:os';

process.umask(0o077);
const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n');
const children = new Map();
const dir = mkdtempSync('/tmp/megacraft-lab-');
const entry = dir + '/lab.mjs';
function cleanup() {
  for (const child of children.values()) if (child.exitCode === null) child.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true });
}
process.once('exit', cleanup);
for (const signal of ['SIGHUP', 'SIGTERM', 'SIGINT']) process.once(signal, () => process.exit(1));
input.on('close', () => process.exit(1));

function proc(path) {
  try {
    return readFileSync(path, 'utf8').trim();
  } catch {
    return '';
  }
}
function host() {
  return {
    at: Date.now(),
    availableKB: Number(proc('/proc/meminfo').match(/MemAvailable:\s+(\d+)/)?.[1]),
    cpu: proc('/proc/stat').split('\n')[0],
    net: proc('/proc/net/dev').split('\n').slice(2),
    cgroup: proc('/sys/fs/cgroup/cpu.stat'),
  };
}

const { bundle, sha256, modes, profile, n, seconds, radius, warm, profiling } = JSON.parse(
  (await lines.next()).value,
);
if (process.platform !== 'linux' || Number(process.versions.node.split('.')[0]) !== 24)
  throw Error('VPS requires Linux and Node 24');
const code = Buffer.from(bundle, 'base64');
if (createHash('sha256').update(code).digest('hex') !== sha256) throw Error('bundle checksum mismatch');
writeFileSync(entry, code, { flag: 'wx' });
const samples = [host()];
const timer = setInterval(() => samples.push(host()), 5000);
let ended = 0;
const completed = [];
for (const mode of modes) {
  if (!['anarchy', 'survival', 'peaceful'].includes(mode) || children.has(mode)) throw Error('invalid world');
  const log = openSync(dir + '/' + mode + '.log', 'wx');
  const child = fork(entry, [profile, String(n), String(seconds), mode + '.json', mode], {
    cwd: dir,
    execArgv: [],
    stdio: ['ignore', log, log, 'ipc'],
    env: {
      LAB_ROLE: 'server',
      ...(profiling ? { LAB_PROFILE: '1' } : {}),
      TMPDIR: dir,
      HOME: dir,
      RADIUS: String(radius),
      WARM: String(warm),
    },
  });
  closeSync(log);
  children.set(mode, child);
  child.on('message', (data) => {
    if (data.event === 'end' && ++ended === modes.length) samples.push({ ...host(), phase: 'end' });
    send({ ...data, mode });
  });
  completed.push(
    new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (status, signal) => {
        if (status === 0) return resolve();
        const last = proc(dir + '/' + mode + '.log')
          .split('\n')
          .filter((s) => /^\w*Error:/.test(s))
          .at(-1);
        reject(Error(mode + ' exited ' + (signal ?? status) + ' ' + (last ?? '')));
      });
    }),
  );
}
const commands = async () => {
  for (const expected of ['prepare', 'go', 'release']) {
    if ((await lines.next()).value !== expected) throw Error('unexpected lab command');
    samples.push({ ...host(), phase: expected });
    for (const child of children.values()) child.send(expected);
  }
};
await Promise.all([commands(), ...completed]);
clearInterval(timer);
if (profiling) {
  for (const mode of modes) {
    const data = readFileSync(dir + '/' + mode + '.json.cpuprofile');
    send({ event: 'profile', mode, data: data.toString('base64') });
  }
}
send({
  event: 'complete',
  sha256,
  samples,
  node: process.version,
  model: cpus()[0]?.model,
  memory: totalmem(),
  cores: availableParallelism(),
  quota: proc('/sys/fs/cgroup/cpu.max'),
});
input.removeAllListeners('close');
input.close();
process.stdin.destroy();
