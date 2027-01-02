/**
 * @vitest-environment happy-dom
 */
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { request, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdminApp } from '../admin-ui/main';
import { AdminHttpServer } from '../server/admin/http';
import type { AdminPanelApi } from '../server/admin/panelHost';
import { digestAdminSecret, generateAdminSecret, type AdminCredential } from '../server/admin/credentials';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';

const IDS = ['admin-owner', 'admin-colleague'] as const;

function credentials(owner: string, colleague: string): readonly [AdminCredential, AdminCredential] {
  return [
    { adminId: IDS[0], digest: digestAdminSecret(owner) },
    { adminId: IDS[1], digest: digestAdminSecret(colleague) },
  ];
}

function raw(options: {
  port: number;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const payload = options.body === undefined ? undefined : Buffer.from(options.body);
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1',
      port: options.port,
      method: options.method ?? 'GET',
      path: options.path ?? '/admin/',
      headers: {
        Host: `127.0.0.1:${options.port}`,
        ...(payload ? { 'Content-Length': String(payload.length) } : {}),
        ...(options.headers ?? {}),
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode ?? 0,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function panel(): AdminPanelApi {
  return {
    overview: () => ({ serverMode: 'anarchy', worldId: 'anarchy', online: 1, maxPlayers: 8 }),
    players: () => ({ players: [] }),
    incidents: () => ({ incidents: [], scanned: false }),
    autoclickerIncidents: () => ({
      storage: 'memory',
      persistent: false,
      incidents: [{
        caseId: '11111111-1111-4111-8111-111111111111',
        playerId: 'p1',
        playerName: '<script>x</script>',
        serverMode: 'anarchy',
        worldId: 'anarchy',
        status: 'watch',
        score: 51,
        lastSeenAt: '2026-12-27T00:00:00.000Z',
        evidence: { sampleCount: 20, cps: 12, medianIntervalMs: 50, coefficientOfVariation: 0.04, madOverMedian: 0.02, repeatedIntervalRatio: 0.9, durationMs: 2000 },
      }],
    }),
    autoclickerIncident: (caseId: string) => ({
      storage: 'memory',
      persistent: false,
      incident: { caseId, playerName: 'Ada', status: 'watch', score: 51, evidence: { note: 'наблюдение', triggeredFeatures: ['client:low_cv'] } },
    }),
    resources: () => ({ knownGaps: [], scanned: false, resources: [], anomalies: [] }),
    serverStatus: () => ({ measuredTickMs: null, configuredTickRate: 20, online: 1, postgres: false, release: null }),
    economy: async () => ({ balance: 10, backend: 'legacy_json', entries: [] }),
    audit: async () => ({ entries: [] }),
    recheck: async () => ({ scanned: true }),
    kick: async () => ({ ok: true }),
    ban: async () => ({ ok: true }),
    unban: async () => ({ ok: true }),
    adjust: async () => ({ ok: true, balance: 20, replayed: false }),
  };
}

describe('autoclicker admin api', () => {
  const servers: AdminHttpServer[] = [];
  afterEach(async () => {
    for (const server of servers.splice(0)) await server.stop().catch(() => undefined);
  });

  it('requires a session and returns the incident list', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fc-admin-ac-'));
    await mkdir(join(root, 'assets'), { recursive: true });
    await writeFile(join(root, 'index.html'), '<!doctype html><title>Панель</title>');
    await writeFile(join(root, 'assets/app.js'), 'console.log(1)');
    const owner = generateAdminSecret();
    const server = new AdminHttpServer({
      port: 0,
      credentials: credentials(owner, generateAdminSecret()),
      assetsRoot: root,
      panel: panel(),
      inspect: () => null,
      describe: () => ({ serverMode: 'anarchy', worldId: 'anarchy' }),
    });
    servers.push(server);
    await server.start();
    const denied = await raw({ port: server.port, path: '/admin/api/autoclicker/incidents' });
    expect(denied.status).toBe(401);
    const origin = `http://127.0.0.1:${server.port}`;
    const login = await raw({
      port: server.port,
      method: 'POST',
      path: '/admin/api/login',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: owner }),
    });
    expect(login.status).toBe(200);
    const cookie = String(login.headers['set-cookie']?.[0] ?? login.headers['set-cookie']);
    const session = cookie.slice(0, cookie.indexOf(';'));
    const list = await raw({
      port: server.port,
      path: '/admin/api/autoclicker/incidents',
      headers: { Origin: origin, Cookie: session },
    });
    expect(list.status).toBe(200);
    expect(JSON.parse(list.body).persistent).toBe(false);
    const detail = await raw({
      port: server.port,
      path: '/admin/api/autoclicker/incidents/11111111-1111-4111-8111-111111111111',
      headers: { Origin: origin, Cookie: session },
    });
    expect(detail.status).toBe(200);
    expect(JSON.parse(detail.body).incident.caseId).toBe('11111111-1111-4111-8111-111111111111');
  });
});

describe('autoclicker admin ui', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it('shows an empty autoclicker tab and keeps other tabs available', async () => {
    const session = {
      adminId: 'admin-owner',
      csrfToken: 'csrf-token-value',
      serverMode: 'anarchy',
      worldId: 'anarchy',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/admin/api/me') return json(session);
      if (url === '/admin/api/autoclicker/incidents') {
        return json({ storage: 'memory', persistent: false, incidents: [] });
      }
      if (String(url).startsWith('/admin/api/incidents')) return json({ incidents: [], scanned: false });
      if (String(url).startsWith('/admin/api/resources')) {
        return json({ knownGaps: [], scanned: false, resources: [], anomalies: [] });
      }
      if (String(url).startsWith('/admin/api/players')) return json({ players: [] });
      return json({ ok: true });
    }));
    const root = document.createElement('div');
    document.body.append(root);
    createAdminApp(root, fetch);
    await flush();
    expect([...root.querySelectorAll('button')].map((button) => button.textContent)).toEqual(
      expect.arrayContaining(['Игроки', 'Экономика', 'Антидюп', 'Автокликер', 'Журнал', 'Сервер']),
    );
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Автокликер')?.click();
    await flush();
    expect(root.textContent).toContain('Записей пока нет');
    expect(root.textContent).toContain('PostgreSQL отключён');
    expect(root.textContent).not.toContain('100%');
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Антидюп')?.click();
    await flush();
    expect(root.textContent).toContain('Антидюп');
  });

  it('renders incident details as text', async () => {
    const session = {
      adminId: 'admin-owner',
      csrfToken: 'csrf-token-value',
      serverMode: 'anarchy',
      worldId: 'anarchy',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/admin/api/me') return json(session);
      if (url === '/admin/api/autoclicker/incidents') {
        return json({
          storage: 'memory',
          persistent: false,
          enforcement: {
            enabled: false,
            policyVersion: 'autoclicker-enforcement-v1',
            banDurationMs: 1_800_000,
            minSuspiciousDurationMs: 7_000,
            postgres: false,
            activeTemporaryBans: [],
          },
          incidents: [{
            caseId: 'case-1',
            playerId: 'p1',
            playerName: '<img src=x>',
            serverMode: 'anarchy',
            worldId: 'anarchy',
            status: 'suspicious',
            score: 80,
            lastSeenAt: 'now',
            evidence: { sampleCount: 24, cps: 20, medianIntervalMs: 50, coefficientOfVariation: 0.01, madOverMedian: 0, repeatedIntervalRatio: 1, durationMs: 2400 },
          }],
        });
      }
      if (url === '/admin/api/autoclicker/incidents/case-1') {
        return json({
          storage: 'memory',
          persistent: false,
          enforcement: { activeTemporaryBans: [] },
          incident: {
            caseId: 'case-1',
            playerName: '<img src=x>',
            status: 'suspicious',
            score: 80,
            evidence: {
              note: 'наблюдение',
              clientEvidenceQuality: 'good',
              serverEvidenceQuality: 'fair',
              batchGroupsCount: 1,
              triggeredFeatures: ['client:low_cv'],
              recentClientIntervalsMs: [50, 50],
              recentServerIntervalsMs: [51],
              clientHistogram: [{ binMs: 50, count: 2 }],
              serverHistogram: [],
              scoreHistory: [{ score: 80, status: 'suspicious' }],
            },
          },
        });
      }
      return json({ ok: true });
    }));
    const root = document.createElement('div');
    document.body.append(root);
    createAdminApp(root, fetch);
    await flush();
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Автокликер')?.click();
    await flush();
    expect(root.textContent).toContain('<img src=x>');
    expect(root.textContent).toContain('Автоматическое наказание выключено');
    expect(root.querySelector('img[src="x"]')).toBeNull();
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Подробнее')?.click();
    await flush();
    expect(root.textContent).toContain('client:low_cv');
    expect(root.textContent).toContain('Пакетных групп: 1');
    expect(root.textContent).toContain('Наблюдение:');
    expect(root.textContent).toContain('Подозрение:');
    expect(root.textContent).toContain('Автоматическое наказание:');
    expect(root.textContent).toContain('не является 100% доказательством');
  });

  it('shows automatic ban evidence, duration, and unsynced cache state', async () => {
    const session = {
      adminId: 'admin-owner',
      csrfToken: 'csrf-token-value',
      serverMode: 'anarchy',
      worldId: 'anarchy',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/admin/api/me') return json(session);
      if (url === '/admin/api/autoclicker/incidents') {
        return json({
          storage: 'postgres',
          persistent: true,
          enforcement: {
            enabled: true,
            policyVersion: 'autoclicker-enforcement-v1',
            banDurationMs: 1_800_000,
            minSuspiciousDurationMs: 7_000,
            postgres: true,
            banCacheSynced: false,
            lastDecisions: [{
              decidedAt: '2026-12-27T10:00:00.000Z',
              playerId: 'p1',
              connectionId: 'c1',
              enforcementEnabled: false,
              postgresConfigured: true,
              banCacheSynced: true,
              detectorStatus: 'suspicious',
              action: 'suspicious',
              reason: 'enforcement_disabled',
              refusalReason: 'enforcement_disabled',
              analyzedEventCount: 80,
              validClientIntervals: 79,
              validServerIntervals: 79,
              cleanSegmentDurationMs: 4000,
              clientEvidenceQuality: 'good',
              serverEvidenceQuality: 'good',
              client: { cv: 0, mad: 0, median: 50, stdev: 0, repeatedRatio: 1 },
              server: { cv: 0, mad: 0, median: 50, stdev: 0, repeatedRatio: 1 },
              batchGroupsInSegment: 0,
              missingInSegment: 0,
              invalidInSegment: 0,
              lifetimeMissingClientTelemetry: 1,
              lifetimeInvalidClientTelemetry: 0,
              consecutiveWindows: 3,
              episodeDurationMs: 4000,
            }],
            activeTemporaryBans: [{
              playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              reason: 'AutoClicker — deterministic PvP click pattern',
              appliedAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2026-12-27T10:30:00.000Z',
              durationMs: 1_800_000,
              automatic: true,
              evidence: {
                coefficientOfVariation: 0.01,
                madOverMedian: 0.02,
                standardDeviationMs: 1.2,
                repeatedIntervalRatio: 0.95,
                modeNeighborhoodRatio: 0.91,
                validIntervalCount: 80,
                observationDurationMs: 7_200,
                clientEvidenceQuality: 'good',
                serverEvidenceQuality: 'good',
                score: 92,
                triggeredFeatures: ['client:low_cv'],
              },
            }],
          },
          incidents: [],
        });
      }
      return json({ ok: true });
    }));
    const root = document.createElement('div');
    document.body.append(root);
    createAdminApp(root, fetch);
    await flush();
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Автокликер')?.click();
    await flush();
    expect(root.textContent).toContain('Автоматический бан');
    expect(root.textContent).toContain('AutoClicker — deterministic PvP click pattern');
    expect(root.textContent).toContain('2026-12-27T10:00:00.000Z');
    expect(root.textContent).toContain('2026-12-27T10:30:00.000Z');
    expect(root.textContent).toContain('длительность 1800000 мс');
    expect(root.textContent).toContain('CV 0.01');
    expect(root.textContent).toContain('stdev 1.2 мс');
    expect(root.textContent).toContain('интервалы 80');
    expect(root.textContent).toContain('Кэш банов ещё не синхронизирован.');
    expect(root.textContent).toContain('enforcement_disabled');
    expect(root.textContent).toContain('lifetime missing/invalid 1/0');
    expect(root.textContent).toContain('Снять временный бан можно во вкладке «Игроки»');
    expect(root.textContent).toContain('Legacy evidence');
    expect(root.textContent).toContain('legacy detector score 92');
  });

  it('shows v2 enforcement evidence separately from detector observation', async () => {
    const session = {
      adminId: 'admin-owner',
      csrfToken: 'csrf-token-value',
      serverMode: 'anarchy',
      worldId: 'anarchy',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/admin/api/me') return json(session);
      if (url === '/admin/api/autoclicker/incidents') {
        return json({
          storage: 'postgres',
          persistent: true,
          enforcement: {
            enabled: true,
            banCacheSynced: true,
            thresholds: { highConfidenceServerCoverage: 0.9 },
            lastDecisions: [{
              decidedAt: '2026-12-30T10:00:00.000Z',
              playerId: 'p1',
              connectionId: 'c1',
              enforcementEnabled: true,
              postgresConfigured: true,
              banCacheSynced: true,
              detectorStatus: 'observing',
              action: 'suspicious',
              reason: 'server_ingress_quality_insufficient',
              refusalReason: 'server_ingress_quality_insufficient',
              analyzedEventCount: 200,
              validClientIntervals: 99,
              validServerIntervals: 99,
              consideredServerIntervals: 198,
              validServerIntervalCoverage: 0.5,
              ingressBurstCount: 99,
              excludedServerIntervals: 99,
              cleanSegmentDurationMs: 7000,
              clientEvidenceQuality: 'good',
              serverEvidenceQuality: 'good',
              client: { cv: 0, mad: 0, median: 49, stdev: 0, repeatedRatio: 1 },
              server: { cv: 0, mad: 0, median: 49, stdev: 0, repeatedRatio: 1 },
              batchGroupsInSegment: 0,
              missingInSegment: 0,
              invalidInSegment: 0,
              lifetimeMissingClientTelemetry: 0,
              lifetimeInvalidClientTelemetry: 0,
              consecutiveWindows: 0,
              episodeDurationMs: 7000,
            }],
            activeTemporaryBans: [{
              playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              reason: 'AutoClicker — deterministic PvP click pattern',
              appliedAt: '2026-12-30T10:00:00.000Z',
              expiresAt: '2026-12-30T10:30:00.000Z',
              durationMs: 1_800_000,
              automatic: true,
              evidence: {
                evidenceFormat: 'autoclicker-high-confidence-v2',
                observationDurationMs: 7_200,
                validClientIntervals: 80,
                validServerIntervals: 80,
                validServerIntervalCoverage: 1,
                ingressBurstCount: 0,
                rhythmAgreement: 0,
                consecutiveHighConfidenceEvaluations: 3,
                clientMetrics: { coefficientOfVariation: 0, madOverMedian: 0, standardDeviationMs: 0 },
                serverMetrics: { coefficientOfVariation: 0, madOverMedian: 0, standardDeviationMs: 0 },
                detectorObservation: {
                  status: 'observing',
                  score: 0,
                  triggeredFeatures: ['insufficient_samples'],
                  note: 'Дополнительное наблюдение detector. Это не основание автоматической санкции.',
                },
              },
            }],
          },
          incidents: [],
        });
      }
      return json({ ok: true });
    }));
    const root = document.createElement('div');
    document.body.append(root);
    createAdminApp(root, fetch);
    await flush();
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Автокликер')?.click();
    await flush();
    expect(root.textContent).toContain('server_ingress_quality_insufficient');
    expect(root.textContent).toContain('полнота сервера 0.5');
    expect(root.textContent).toContain('High-confidence enforcement');
    expect(root.textContent).toContain('Detector observation');
    expect(root.textContent).toContain('insufficient_samples');
    expect(root.textContent).toContain('не основание автоматической санкции');
    expect(root.textContent).toContain('полнота серверных интервалов ≥ 0.9');
  });

  it('downloads trace JSON without revoking the Blob URL immediately', async () => {
    const session = {
      adminId: 'admin-owner',
      csrfToken: 'csrf-token-value',
      serverMode: 'anarchy',
      worldId: 'anarchy',
    };
    const trace = {
      format: 'autoclicker-interval-trace-v1',
      rows: [{ seq: 1, clientIntervalMs: null, clientReason: 'segment_start' }],
      markers: [],
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/admin/api/me') return json(session);
      if (url === '/admin/api/autoclicker/incidents') {
        return json({
          storage: 'memory',
          persistent: false,
          enforcement: { enabled: false, intervalTraceEnabled: true },
          incidents: [],
        });
      }
      if (String(url).startsWith('/admin/api/autoclicker/trace')) return json(trace);
      return json({ ok: true });
    }));
    const created: string[] = [];
    const revoked: string[] = [];
    const createObjectURL = vi.fn(() => {
      const href = `blob:trace-${created.length}`;
      created.push(href);
      return href;
    });
    const revokeObjectURL = vi.fn((href: string) => { revoked.push(href); });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL });
    const clicks: Array<{ download: string; href: string }> = [];
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click() {
      clicks.push({ download: this.download, href: this.href });
    };
    const root = document.createElement('div');
    document.body.append(root);
    createAdminApp(root, fetch);
    await flush();
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Автокликер')?.click();
    await flush();
    const field = root.querySelector('input');
    if (field) field.value = 'player-session';
    [...root.querySelectorAll('button')].find((button) => button.textContent === 'Скачать trace JSON')?.click();
    await flush();
    expect(root.textContent).toContain('Trace сохранён локально.');
    expect(clicks[0]?.download).toBe('autoclicker-interval-trace.json');
    expect(created).toEqual(['blob:trace-0']);
    expect(revoked).toEqual([]);
    expect(document.querySelector('a[download="autoclicker-interval-trace.json"]')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 1_050));
    expect(revoked).toEqual(['blob:trace-0']);
    HTMLAnchorElement.prototype.click = originalClick;
  });
});

describe('autoclicker store isolation', () => {
  it('does not mix cases across deployment, mode, or world', () => {
    const a = new AutoclickerStore(undefined, 'dep-a', 'anarchy', 'world-a');
    const b = new AutoclickerStore(undefined, 'dep-b', 'survival', 'world-b');
    a.upsert({
      playerId: 'p1', playerName: 'Ada', status: 'watch', score: 50, sampleCount: 20,
      evidence: { note: 'a' } as never, nowIso: '2026-12-27T00:00:00.000Z',
    });
    expect(a.list()).toHaveLength(1);
    expect(b.list()).toHaveLength(0);
    expect(a.persistent).toBe(false);
  });
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}
