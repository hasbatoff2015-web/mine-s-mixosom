import { requestPoseRefresh } from './playerReplication';
import { sendBlockRow, sendText, POSE_WATERMARK } from './socketPressure';
import { canObserve } from './playerInterest';
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http';
import {
  AnnouncementUploadGate,
  handleAnnouncementHttp,
  preauthorizeAnnouncementPost,
  type AnnouncementAdmission,
} from './announcements/http';
import { ANNOUNCEMENT_MAX_UPLOAD_BYTES } from '../shared/announcementBoard';
import { WebSocketServer, WebSocket } from 'ws';
import {
  MAX_CLIENT_MESSAGE_BYTES,
  PROTOCOL_VERSION,
} from '../shared/config';
import { SIMULATION_REVISION, currentBuildId } from '../shared/compatibility';
import { CHAT_TOO_LONG_ERROR } from '../shared/chat';
import {
  decodeJson,
  encodeMessage,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
  type ServerWelcomeMessage,
} from '../shared/protocol';
import { blockIntentFromFields, hasCapturedBlockIntent } from '../shared/playerActions';
import { existsSync } from 'node:fs';
import { AdminHttpServer } from './admin/http';
import { adminAssetIndex, resolveAdminAssetsRoot } from './admin/assets';
import { AdminPanelHost } from './admin/panelHost';
import { AuthRateLimiter, socketPeerKey } from './identity/authRateLimit';
import { yandexAuthLogLabel, type ServerConfig } from './config';
import type { CommandResult } from './commands';
import { serverLog } from './log';
import { isPromise } from './economy/currencyPort';
import { WorldInstance, type ConnectedSink, type ServerPlayer, type WorldInstanceOptions } from './WorldInstance';

interface SocketBinding {
  playerId: string;
  connectionId: string;
  superseded: boolean;
}

/** One in-flight join for a socket. A second message must not start another. */
interface JoinFlight {
  readonly id: number;
}

function readyLabel(mode: ServerConfig['serverMode']): string {
  if (mode === 'survival') return 'Survival';
  if (mode === 'peaceful') return 'Peaceful';
  return 'Anarchy';
}

class WsSink implements ConnectedSink {
  constructor(private readonly socket: WebSocket, readonly stateStream?: 1, readonly poseCodec?: 1, readonly sceneCodec?: 1, readonly blockCodec?: 1) {}

  sendBlock(row: string): void {
    sendBlockRow(this.socket, row);
  }

  sendFrame(bytes: Uint8Array): void {
    sendText(this.socket, bytes);
  }

  get congested(): boolean {
    return this.socket.bufferedAmount >= POSE_WATERMARK;
  }

  sendEncoded(text: string): void {
    sendText(this.socket, text);
  }

  send(payload: unknown): void {
    if (this.socket.readyState !== WebSocket.OPEN) return;
    sendText(this.socket, encodeMessage(payload as ServerMessage));
  }
}

export class AnarchyServer {
  readonly world: WorldInstance;
  private http?: HttpServer;
  private wss?: WebSocketServer;
  private adminHttp?: AdminHttpServer;
  private readonly announcementUploads = new AnnouncementUploadGate();
  private readonly startedAt = Date.now();
  private listeningPort = 0;
  private readonly sockets = new Map<WebSocket, SocketBinding>();
  private readonly pendingJoins = new WeakMap<WebSocket, JoinFlight>();
  private nextJoinFlight = 1;
  private readonly linkInFlight = new Set<string>();
  private readonly authLimiter = new AuthRateLimiter();
  private readonly socketRequests = new WeakMap<WebSocket, IncomingMessage>();
  private receiptPurge?: ReturnType<typeof setInterval>;

  constructor(readonly config: ServerConfig, options?: WorldInstanceOptions) {
    this.world = new WorldInstance(config, options);
  }

  get port(): number {
    return this.listeningPort;
  }

  /** Loopback admin listener, or 0 when admin HTTP is off or already stopped. */
  get adminPort(): number {
    return this.adminHttp?.port ?? 0;
  }

  get host(): string {
    return this.config.host;
  }

  wsUrl(): string {
    return `ws://${this.host}:${this.port}`;
  }

  dispatchConsole(raw: string): CommandResult {
    return this.world.dispatchConsole(raw);
  }

  async start(): Promise<void> {
    // Bind admin HTTP before the world loads. A failed admin port must not
    // create a snapshot, and it must not fall back onto the public listener.
    await this.openAdminHttp();
    try {
      await this.startWorld();
    } catch (error) {
      await this.closeAdminHttp();
      throw error;
    }
  }

  private async startWorld(): Promise<void> {
    await this.world.initialize();
    this.world.closePlayerConnection = (playerId, connectionId) => this.closeAdminKick(playerId, connectionId);
    await this.world.loadPlugins();
    await this.world.plugins.enableAll();
    const enabled = this.world.plugins.recordsView().filter((record) => record.phase === 'enabled');
    const failed = this.world.plugins.recordsView().filter((record) => record.phase === 'failed');
    const names = enabled.map((record) => record.plugin.name);
    serverLog(
      names.length > 0
        ? `plugins: ${names.length} enabled: ${names.join(', ')}`
        : `plugins: 0 enabled from ${this.config.pluginDir}. /hello is not a built-in; copy server/plugin-examples/hello.ts to server/plugins/hello.ts or set FC_EXAMPLE_PLUGIN=1`,
    );
    if (failed.length > 0) {
      serverLog(`plugins: ${failed.length} failed: ${failed.map((record) => record.plugin.name).join(', ')}`, 'warn');
    }
    try {
      await new Promise<void>((resolve, reject) => {
        const http = createServer((req, res) => this.handleHttp(req, res));
        this.http = http;
        http.once('error', reject);
        http.listen(this.config.port, this.config.host, () => {
          const address = http.address();
          this.listeningPort = typeof address === 'object' && address ? address.port : this.config.port;
          const wss = new WebSocketServer({
            server: http,
            maxPayload: MAX_CLIENT_MESSAGE_BYTES,
          });
          this.wss = wss;
          wss.on('connection', (socket, request) => {
            this.socketRequests.set(socket, request);
            this.handleConnection(socket);
          });
          resolve();
        });
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(
        `listen failed mode=${this.config.serverMode} world=${this.config.worldId} host=${this.config.host} port=${this.config.port}: ${detail}`,
        'error',
      );
      throw error;
    }
    this.world.startLoops();
    this.receiptPurge = setInterval(() => {
      void this.world.purgeOldYandexReceipts();
    }, 10 * 60 * 1000);
    this.receiptPurge.unref?.();
    serverLog('started');
    console.log(`Frontier Cubes Server listening on ${this.wsUrl()}`);
    serverLog(`mode: ${this.config.serverMode}`);
    serverLog(yandexAuthLogLabel(this.config.yandexAuth));
    serverLog(`world loaded: ${this.config.worldId}`);
    console.log(`${readyLabel(this.config.serverMode)} server ready`);
  }

  async stop(): Promise<void> {
    if (this.receiptPurge) clearInterval(this.receiptPurge);
    this.receiptPurge = undefined;
    await this.closeAdminHttp();
    this.world.prepareForServerShutdown();
    const seen = new Set<string>();
    for (const [socket, binding] of this.sockets) {
      if (!seen.has(binding.playerId)) {
        seen.add(binding.playerId);
        this.world.disconnect(binding.playerId, true, binding.connectionId, 'shutdown');
      }
      socket.close();
    }
    this.sockets.clear();
    await this.world.stop();
    await new Promise<void>((resolve) => {
      this.wss?.close(() => resolve());
      if (!this.wss) resolve();
    });
    await new Promise<void>((resolve) => {
      this.http?.close(() => resolve());
      if (!this.http) resolve();
    });
    serverLog('stopped');
  }

  private async openAdminHttp(): Promise<void> {
    const admin = this.config.adminHttp;
    if (!admin.enabled) return;
    const assetsRoot = resolveAdminAssetsRoot(import.meta.url);
    if (!existsSync(adminAssetIndex(assetsRoot))) {
      throw new Error(
        `admin ui bundle is missing (${adminAssetIndex(assetsRoot)}). Run npm run build:admin before enabling FC_ADMIN_PORT.`,
      );
    }
    const panel = new AdminPanelHost(
      this.world,
      (playerId, connectionId) => this.closeAdminKick(playerId, connectionId),
      this.world.database,
      this.config.database.enabled ? this.config.database.deploymentId : 'disabled',
    );
    const listener = new AdminHttpServer({
      port: admin.port,
      credentials: admin.credentials,
      assetsRoot,
      panel,
      startedAt: this.startedAt,
      inspect: (adminId, playerId) => this.world.inspectPlayer(adminId, playerId),
      describe: () => ({
        serverMode: this.config.serverMode,
        worldId: this.config.worldId,
      }),
    });
    this.adminHttp = listener;
    try {
      await listener.start();
    } catch (error) {
      this.adminHttp = undefined;
      await listener.stop();
      throw error;
    }
    serverLog(`admin http: 127.0.0.1:${listener.port}`);
  }

  private closeAdminKick(playerId: string, connectionId: string): void {
    for (const [socket, binding] of this.sockets) {
      if (binding.playerId !== playerId || binding.connectionId !== connectionId || binding.superseded) continue;
      socket.close();
    }
  }

  private async closeAdminHttp(): Promise<void> {
    const listener = this.adminHttp;
    this.adminHttp = undefined;
    await listener?.stop();
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const url = req.url ?? '/';
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '600',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    if ((req.url ?? '/').split('?')[0]?.startsWith('/announcements/')) {
      void this.handleAnnouncement(req, res);
      return;
    }
    if (req.method === 'GET' && (url === '/status' || url === '/status.json')) {
      const body = JSON.stringify({
        name: this.config.serverName,
        world: this.config.worldId,
        mode: this.config.serverMode,
        ready: this.world.readyState === 'READY',
        online: this.world.onlineCount(),
        maxPlayers: this.config.maxPlayers,
        tickRate: this.config.tickRate,
      });
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(body);
      return;
    }
    res.writeHead(404, cors);
    res.end('Not found');
  }

  private async handleAnnouncement(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    const deps = {
      library: this.world.announcements,
      actorForToken: (token: string) => this.world.announcementActor(token),
      log: (line: string) => serverLog(line),
      gate: this.announcementUploads,
      onPublished: (dimension: 'overworld' | 'nether', board: { id: string; version: number; image: string | null }) => {
        this.world.announceBoardChange(dimension, board);
      },
    };
    let admittedId: string | undefined;
    try {
      let body: Buffer | undefined;
      let admission: AnnouncementAdmission | undefined;
      if (method === 'POST') {
        const declared = Number(req.headers['content-length']);
        const opened = preauthorizeAnnouncementPost(req.url, req.headers, deps);
        if (!opened.ok) {
          this.finishAnnouncement(res, opened.result);
          req.resume();
          return;
        }
        admittedId = opened.actor.id;
        admission = opened;
        if (Number.isFinite(declared) && declared > ANNOUNCEMENT_MAX_UPLOAD_BYTES) {
          this.finishAnnouncement(res, announcementJson(413, 'Файл слишком большой. Максимум 5 МБ.'));
          req.resume();
          return;
        }
        const read = await readLimitedBody(req, ANNOUNCEMENT_MAX_UPLOAD_BYTES, 20_000);
        if (read === 'too-large') {
          this.finishAnnouncement(res, announcementJson(413, 'Файл слишком большой. Максимум 5 МБ.'));
          return;
        }
        if (read === 'timeout') {
          this.finishAnnouncement(res, announcementJson(408, 'Загрузка прервана по таймауту.'));
          return;
        }
        body = read;
      }
      const result = await handleAnnouncementHttp({
        method,
        url: req.url,
        headers: req.headers,
        ...(body ? { body } : {}),
      }, deps, admission);
      this.finishAnnouncement(res, result);
    } catch (error) {
      serverLog(`announcement http failed: ${error instanceof Error ? error.message : String(error)}`, 'error');
      if (!res.headersSent) {
        this.finishAnnouncement(res, announcementJson(500, 'Не удалось сохранить изображение.'));
      } else if (!res.writableEnded) {
        res.end();
      }
    } finally {
      if (admittedId) this.announcementUploads.leave(admittedId);
    }
  }

  private finishAnnouncement(
    res: ServerResponse,
    result: { status: number; headers: Record<string, string>; body: Buffer },
  ): void {
    if (res.headersSent) return;
    res.writeHead(result.status, result.headers);
    res.end(result.body);
  }

  private handleConnection(socket: WebSocket): void {
    serverLog('client connected');
    let joined = false;
    socket.on('message', (data) => {
      try {
        this.onMessage(socket, data.toString(), joined, (playerId, connectionId) => {
          joined = true;
          this.sockets.set(socket, { playerId, connectionId, superseded: false });
        });
      } catch (error) {
        serverLog(`invalid client message: ${error instanceof Error ? error.message : String(error)}`, 'warn');
        this.send(socket, { type: 'error', code: 'invalid', message: 'Invalid message' });
      }
    });
    socket.on('close', () => {
      this.pendingJoins.delete(socket);
      const binding = this.sockets.get(socket);
      this.sockets.delete(socket);
      if (binding && !binding.superseded) {
        this.world.disconnect(binding.playerId, true, binding.connectionId);
      }
      if (binding) this.refreshActiveSocketCount(binding.playerId);
      serverLog('client disconnected');
    });
    socket.on('error', () => {
      socket.close();
    });
  }

  private onMessage(
    socket: WebSocket,
    text: string,
    joined: boolean,
    onJoin: (playerId: string, connectionId: string) => void,
  ): void {
    if (text.length > MAX_CLIENT_MESSAGE_BYTES) {
      this.send(socket, { type: 'error', code: 'too_large', message: 'Message too large' });
      return;
    }
    let parsedJson: unknown;
    try {
      parsedJson = decodeJson(text);
    } catch {
      this.send(socket, { type: 'error', code: 'invalid', message: 'Invalid JSON' });
      return;
    }
    const message = parseClientMessage(parsedJson);
    if ('error' in message) {
      if (!joined && message.error === 'incompatible_build') {
        this.send(socket, {
          type: 'error',
          code: 'client_outdated',
          message: 'Игра обновлена. Перезагрузите страницу, чтобы продолжить',
        });
        socket.close();
        return;
      }
      if (joined && (message.error === 'chat.text too long' || message.error === 'chat.channel invalid')) {
        const binding = this.sockets.get(socket);
        const player = binding ? this.world.players.get(binding.playerId) : undefined;
        if (player?.connected && player.connectionId === binding?.connectionId) {
          this.world.sendChatError(
            player,
            message.error === 'chat.text too long' ? CHAT_TOO_LONG_ERROR : 'Некорректный канал чата.',
          );
          return;
        }
      }
      if (joined && message.error === 'chat.text empty') return;
      this.send(socket, { type: 'error', code: 'invalid', message: message.error });
      return;
    }
    if (!joined) {
      if (message.type !== 'join') {
        this.send(socket, { type: 'error', code: 'need_join', message: 'Send join first' });
        return;
      }
      this.handleJoin(socket, message, onJoin);
      return;
    }
    const binding = this.sockets.get(socket);
    if (!binding || binding.superseded) {
      this.send(socket, { type: 'error', code: 'stale_session', message: 'Session moved to another tab' });
      return;
    }
    const player = this.world.players.get(binding.playerId);
    if (!player || !player.connected || player.connectionId !== binding.connectionId) {
      this.send(socket, { type: 'error', code: 'stale_session', message: 'Session moved to another tab' });
      return;
    }
    this.handlePlayMessage(player, binding.connectionId, message);
  }

  private handleJoin(
    socket: WebSocket,
    message: Extract<ClientMessage, { type: 'join' }>,
    onJoin: (playerId: string, connectionId: string) => void,
  ): void {
    if (this.pendingJoins.has(socket)) {
      serverLog('duplicate join ignored while another join is pending on this connection');
      return;
    }
    if ((message.authMode === 'resume_yandex' || message.authMode === 'yandex_auto') && !this.authLimiter.allowConnection(socket, this.peerKey(socket))) {
      this.pendingJoins.delete(socket);
      this.send(socket, { type: 'error', code: 'rate_limited', message: 'Слишком много попыток входа. Подождите и повторите.' });
      socket.close();
      return;
    }
    const flight: JoinFlight = { id: this.nextJoinFlight++ };
    this.pendingJoins.set(socket, flight);
    const sink = new WsSink(socket, message.stateStream, message.poseCodec, message.sceneCodec, message.blockCodec);
    const subjectRate = (identity: { providerUserId: string; proofHash: string }): boolean => {
      const subjectOk = this.authLimiter.allowVerifiedSubject(identity.providerUserId);
      const proofOk = this.authLimiter.allowProof(identity.proofHash);
      return subjectOk && proofOk;
    };
    const pending = message.authMode === 'resume_yandex'
      ? this.world.resumeYandexJoin({
        sink,
        name: message.name,
        appearance: message.appearance,
        proof: message.yandexProof ?? '',
        guestToken: message.confirmYandexResume ? undefined : message.sessionToken,
        confirmOtherCharacter: message.confirmYandexResume === true,
        subjectRate,
      })
      : message.authMode === 'yandex_auto'
        ? this.world.autoYandexJoin({
          sink,
          name: message.name,
          appearance: message.appearance,
          proof: message.yandexProof ?? '',
          guestToken: message.confirmYandexResume ? undefined : message.sessionToken,
          freshGuest: message.freshGuest,
          confirmOtherCharacter: message.confirmYandexResume === true,
          subjectRate,
        })
      : this.world.join({
        sink,
        name: message.name,
        sessionToken: message.sessionToken,
        appearance: message.appearance,
        freshGuest: message.freshGuest,
        durableFresh: true,
      });
    const settle = (
      result: { player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string; yandexSync?: ServerWelcomeMessage['yandexSync'] } | { error: string; code?: string },
    ): void => {
      if (this.pendingJoins.get(socket) !== flight) {
        if (!('error' in result)) {
          this.world.disconnect(result.player.id, true, result.connectionId);
        }
        return;
      }
      this.finishJoin(socket, result, onJoin);
      if (this.pendingJoins.get(socket) === flight && !('error' in result)) {
        this.pendingJoins.delete(socket);
      }
    };
    if (isPromise(pending)) {
      pending.then(settle, () => settle({ error: 'Сервер временно недоступен.' }));
      return;
    }
    settle(pending);
  }

  private finishJoin(
    socket: WebSocket,
    result: { player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string; yandexSync?: ServerWelcomeMessage['yandexSync'] } | { error: string; code?: string },
    onJoin: (playerId: string, connectionId: string) => void,
  ): void {
    if ('error' in result) {
      this.send(socket, {
        type: 'error',
        code: result.code ?? 'join_failed',
        message: result.error,
      });
      socket.close();
      return;
    }
    const { player, resumed, previousConnectionId, connectionId, yandexSync } = result;
    if (player.connectionId !== connectionId) {
      this.send(socket, {
        type: 'error',
        code: 'session_taken',
        message: 'Сессия открыта в другом подключении',
      });
      socket.close();
      return;
    }
    if (socket.readyState !== WebSocket.OPEN) {
      this.world.disconnect(player.id, true, connectionId);
      return;
    }
    onJoin(player.id, connectionId);
    this.supersedeOtherSockets(player.id, socket);
    this.refreshActiveSocketCount(player.id);
    const others = this.world.visiblePlayers()
      .filter((other) => other.id !== player.id && canObserve(player, other))
      .map((other) => other.remoteInfo());
    const welcomeStarted = performance.now();
    const welcome: ServerWelcomeMessage = {
      type: 'welcome',
      ...(player.sink?.blockCodec ? { blockCodec: 1 } : {}),
      ...(player.sink?.sceneCodec ? { sceneCodec: 1 } : {}),
      ...(player.sink?.poseCodec ? { poseCodec: player.sink?.poseCodec } : {}),
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION,
      buildId: currentBuildId(),
      hurtSeq: player.survival.hurtSeq,
      playerId: player.id,
      sessionToken: player.sessionToken,
      name: player.name,
      seed: this.world.seed,
      worldId: this.world.worldId,
      timeOfDay: (player.dimension === 'nether' ? this.world.netherWorld : this.world.world).timeOfDay,
      dimension: player.dimension,
      spawn: this.world.spawn,
      you: { ...player.snapshot(), appearance: player.appearance },
      inventory: player.inventory.serialize(),
      players: others,
      modifications: player.dimension === 'nether'
        ? this.world.netherWorld.serializeModifications()
        : this.world.networkModifications(),
      blockStates: (player.dimension === 'nether' ? this.world.netherWorld : this.world.world).serializeBlockStates(),
      furnacesLit: (player.dimension === 'nether' ? this.world.netherWorld : this.world.world).networkFurnaceLit(),
      online: this.world.onlineCount(),
      maxPlayers: this.config.maxPlayers,
      serverName: this.config.serverName,
      holograms: [...this.world.hologramsForDimension(player.dimension)],
      buyers: player.dimension === 'nether' ? [] : this.world.buyer.networkBuyers(),
      serverNow: this.world.nowMs(),
      inClan: Boolean(this.world.clan.playerClan(player.id)),
      pvpUntil: this.world.playerRules.pvpUntil(player.id, this.world.nowMs()),
      ...(yandexSync ? { yandexSync } : {}),
    };
    const encoded = encodeMessage(welcome);
    const welcomeMs = performance.now() - welcomeStarted;
    if (welcomeMs >= 20) {
      serverLog(
        `welcome encode ${welcomeMs.toFixed(1)}ms bytes=${encoded.length} `
        + `modChunks=${Object.keys(welcome.modifications).length} `
        + `resumed=${resumed} prev=${previousConnectionId?.slice(0, 8) ?? '—'}`,
        'warn',
      );
    }
    sendText(socket, encoded);
    this.send(socket, { type: 'holograms', holograms: [...this.world.hologramsForDimension(player.dimension)] });
    this.send(socket, this.world.eventChestBarMessage());
    this.world.sendAnnouncementBoards(player);
    this.send(socket, { type: 'buyers', buyers: this.world.buyer.networkBuyers() });
    // Resume after disconnect still needs a full remoteInfo (appearance, fire,
    // pose). `player_appearance` alone no-ops on clients that already ran
    // player_left and would then spawn from player_state with the default skin.
    const joined = player.remoteInfo();
    for (const other of this.world.connectedPlayers()) {
      if (other.id !== player.id && canObserve(other, player)) {
        this.world.sendTo(other, { type: 'player_joined', player: joined });
      }
    }
    this.world.broadcast({
      type: 'status',
      online: this.world.onlineCount(),
      maxPlayers: this.config.maxPlayers,
    });
  }

  private handlePlayMessage(
    player: ServerPlayer,
    connectionId: string,
    message: ClientMessage,
  ): void {
    switch (message.type) {
      case 'pose_resync':
        if (player.sink?.poseCodec) requestPoseRefresh(player.sink);
        return;
      case 'join':
        return;
      case 'auth_link':
        void this.handleAuthLink(player, connectionId, message.proof, message.requestId);
        return;
      case 'input':
        this.world.applyInput(player, message, { connectionId });
        return;
      case 'break_block': {
        const intent = blockIntentFromFields(message);
        if (hasCapturedBlockIntent(message) && !intent) {
          this.world.sendTo(player, {
            type: 'block_result',
            ok: false,
            action: 'break',
            x: message.x,
            y: message.y,
            z: message.z,
            reason: 'invalid',
          });
          this.world.sendTo(player, {
            type: 'action_result',
            actionSeq: message.actionSeq ?? -1,
            kind: 'break',
            ok: false,
            reason: 'invalid',
            targetX: message.x,
            targetY: message.y,
            targetZ: message.z,
          });
          return;
        }
        const result = this.world.tryBreak(player, message.x, message.y, message.z, intent, message.commandSeq);
        this.world.sendTo(player, {
          type: 'block_result',
          ok: result.ok,
          action: 'break',
          x: message.x,
          y: message.y,
          z: message.z,
          ...(result.ok ? {} : { reason: result.reason }),
        });
        this.world.sendTo(player, {
          type: 'action_result',
          actionSeq: message.actionSeq ?? -1,
          kind: 'break',
          ok: result.ok,
          ...(result.ok ? {} : { reason: result.reason }),
          targetX: message.x,
          targetY: message.y,
          targetZ: message.z,
        });
        if (!result.ok) {
          serverLog(`break rejected: ${result.reason} ${message.x},${message.y},${message.z} by ${player.name}`, 'warn');
        }
        return;
      }
      case 'place_block': {
        const intent = blockIntentFromFields(message);
        if (hasCapturedBlockIntent(message) && !intent) {
          this.world.sendTo(player, {
            type: 'block_result',
            ok: false,
            action: 'place',
            x: message.x,
            y: message.y,
            z: message.z,
            reason: 'invalid',
          });
          this.world.sendTo(player, {
            type: 'action_result',
            actionSeq: message.actionSeq ?? -1,
            kind: 'place',
            ok: false,
            reason: 'invalid',
            targetX: message.x,
            targetY: message.y,
            targetZ: message.z,
          });
          return;
        }
        const result = this.world.tryPlace(player, message.x, message.y, message.z, message.blockId, intent, message.commandSeq);
        this.world.sendTo(player, {
          type: 'block_result',
          ok: result.ok,
          action: 'place',
          x: message.x,
          y: message.y,
          z: message.z,
          ...(result.ok ? {} : { reason: result.reason }),
        });
        this.world.sendTo(player, {
          type: 'action_result',
          actionSeq: message.actionSeq ?? -1,
          kind: 'place',
          ok: result.ok,
          ...(result.ok ? {} : { reason: result.reason }),
          targetX: message.x,
          targetY: message.y,
          targetZ: message.z,
        });
        if (!result.ok) {
          serverLog(`place rejected: ${result.reason} ${message.x},${message.y},${message.z} by ${player.name}`, 'warn');
        }
        return;
      }
      case 'chat':
        this.world.handleChat(player, message.text, message.channel ?? 'global', message.clientRequestId);
        return;
      case 'view':
        this.world.setView(player, message.cx, message.cz, message.radius);
        return;
      case 'ping':
        this.world.sendTo(player, { type: 'pong', t: message.t, serverNow: this.world.nowMs() });
        return;
      case 'inventory_action':
        this.world.applyInventoryAction(player, message, 'client');
        return;
      case 'interact': {
        const intent = blockIntentFromFields(message);
        if (hasCapturedBlockIntent(message) && !intent) {
          this.world.sendTo(player, {
            type: 'action_result',
            actionSeq: message.actionSeq ?? -1,
            kind: 'block_use',
            ok: false,
            reason: 'invalid',
          });
          return;
        }
        const result = this.world.interact(player, intent, message.actionSeq, message.commandSeq, message.selectedSlot);
        this.world.sendTo(player, {
          type: 'action_result',
          actionSeq: message.actionSeq ?? -1,
          kind: 'block_use',
          ok: result.ok,
          ...(result.ok ? {} : { reason: result.reason }),
          ...(intent ? { targetX: intent.targetX, targetY: intent.targetY, targetZ: intent.targetZ, faceX: intent.faceX, faceY: intent.faceY, faceZ: intent.faceZ } : {}),
        });
        return;
      }
      case 'bow_release': {
        this.world.handleSequencedBowRelease(player, {
          kind: 'bow_release',
          actionSeq: message.actionSeq,
          commandSeq: message.commandSeq,
          selectedSlot: message.selectedSlot ?? -1,
          yaw: message.yaw,
          pitch: message.pitch,
          ...(message.renderTick !== undefined ? { renderTick: message.renderTick } : {}),
        });
        return;
      }
      case 'action': {
        this.handleSequencedAction(player, message);
        return;
      }
      case 'attack':
        if (message.actionSeq !== undefined && !this.world.acceptClientActionSeq(player, message.actionSeq)) {
          this.world.sendTo(player, {
            type: 'action_result',
            actionSeq: message.actionSeq,
            kind: 'attack',
            ok: false,
            reason: 'duplicate',
          });
          return;
        }
        // Protocol v4 bare clicks retain presentation only. No unbound damage path.
        if (!player.survival.dead && player.gamemode !== 'spectator') player.presentSwing();
        if (message.actionSeq !== undefined) this.world.sendTo(player, {
          type: 'action_result', actionSeq: message.actionSeq, kind: 'attack', ok: false, reason: 'invalid',
        });
        return;
      case 'pickup':
        this.world.pickup(player);
        return;
      case 'book_update':
        this.world.updateBook(player, message);
        return;
      case 'sign_update':
        this.world.updateSign(player, message);
        return;
      case 'announcement_clear':
        this.world.clearAnnouncement(player, message.boardId);
        return;
      case 'vehicle_input':
        this.world.vehicleInput(player, message);
        return;
      case 'appearance':
        this.world.setAppearance(player, message);
        return;
      case 'respawn':
        this.world.respawn(player);
        return;
      case 'hologram_interact':
        this.world.interactHologram(player, message.name);
        return;
      case 'hologram_update':
        this.world.updateHologramAppearance(player, message);
        return;
      case 'auction_action':
        this.world.handleAuctionAction(player, message, { connectionId });
        return;
      case 'clan_action':
        this.world.handleClanAction(player, message);
        return;
      case 'menu_action':
        this.world.handleMenuAction(player, message);
        return;
      case 'direct_message_action':
        this.world.handleDirectMessage(player, message, { connectionId });
        return;
      case 'emote':
        this.world.setPlayerEmote(player, message);
        return;
      case 'buyer_interact':
        this.world.interactBuyer(player, message.buyerId);
        return;
      case 'buyer_action':
        this.world.handleBuyerAction(player, message);
        return;
      case 'trade_action':
        this.world.handleTradeAction(player, message);
        return;
      case 'rewarded_tool':
        this.world.handleRewardedTool(player, message.action, message.requestId);
        return;
      case 'subscription_bonus':
        this.world.handleSubscriptionBonus(player, message.action, message.requestId);
        return;
    }
  }

  private handleSequencedAction(
    player: ServerPlayer,
    message: Extract<ClientMessage, { type: 'action' }>,
  ): void {
    const intent = blockIntentFromFields(message);
    const targeted = message.kind === 'block_use'
      || message.kind === 'block_break_start'
      || message.kind === 'block_break_finish';
    let result: { ok: true } | { ok: false; reason: string };
    if (targeted && !intent) {
      result = { ok: false, reason: 'invalid' };
    } else if (message.kind === 'block_use') {
      result = this.world.interact(player, intent, message.actionSeq, message.commandSeq, message.selectedSlot);
    } else if (message.kind === 'block_break_start') {
      result = this.world.beginMining(player, intent!, message.actionSeq, message.commandSeq);
    } else if (message.kind === 'block_break_abort') {
      if (!this.world.acceptClientActionSeq(player, message.actionSeq)) {
        result = { ok: false, reason: 'duplicate' };
      } else {
        this.world.abortMining(player);
        result = { ok: true };
      }
    } else if (message.kind === 'block_break_finish') {
      const x = message.targetX ?? message.x;
      const y = message.targetY ?? message.y;
      const z = message.targetZ ?? message.z;
      if (x === undefined || y === undefined || z === undefined) {
        result = { ok: false, reason: 'invalid' };
      } else if (!this.world.acceptClientActionSeq(player, message.actionSeq)) {
        result = { ok: false, reason: 'duplicate' };
      } else {
        result = this.world.tryBreak(player, x, y, z, intent, message.commandSeq);
      }
    } else if (message.kind === 'bow_release') {
      if (message.yaw === undefined || message.pitch === undefined) {
        result = { ok: false, reason: 'look' };
      } else {
        this.world.handleSequencedBowRelease(player, {
          kind: 'bow_release',
          actionSeq: message.actionSeq,
          commandSeq: message.commandSeq,
          selectedSlot: message.selectedSlot ?? -1,
          yaw: message.yaw,
          pitch: message.pitch,
          ...(message.renderTick !== undefined ? { renderTick: message.renderTick } : {}),
        });
        return;
      }
    } else if (message.kind === 'entity_use') {
      if (!message.targetId) {
        result = { ok: false, reason: 'invalid' };
      } else {
        this.world.handleSequencedEntityUse(player, {
          kind: 'entity_use',
          actionSeq: message.actionSeq,
          commandSeq: message.commandSeq,
          selectedSlot: message.selectedSlot ?? -1,
          targetId: message.targetId,
          ...(message.yaw !== undefined ? { yaw: message.yaw } : {}),
          ...(message.pitch !== undefined ? { pitch: message.pitch } : {}),
          ...(message.targetRenderTick !== undefined ? { targetRenderTick: message.targetRenderTick } : {}),
        });
        return;
      }
    } else {
      if (message.eyeAlpha === undefined || message.movementEpoch === undefined) {
        this.world.sendTo(player, {
          type: 'action_result', actionSeq: message.actionSeq, kind: 'attack', ok: false,
          reason: this.world.acceptClientActionSeq(player, message.actionSeq) ? 'invalid' : 'duplicate',
        });
        return;
      }
      this.world.handleSequencedAttack(player, {
        kind: 'attack',
        actionSeq: message.actionSeq,
        commandSeq: message.commandSeq,
        beforeInput: message.beforeInput,
        eyeAlpha: message.eyeAlpha,
        movementEpoch: message.movementEpoch,
        cartId: message.cartId,
        selectedSlot: message.selectedSlot ?? -1,
        ...(message.yaw !== undefined ? { yaw: message.yaw } : {}),
        ...(message.pitch !== undefined ? { pitch: message.pitch } : {}),
        ...(message.targetId !== undefined ? { targetId: message.targetId } : {}),
        ...(message.targetRenderTick !== undefined ? { targetRenderTick: message.targetRenderTick } : {}),
        ...(message.clientClickAtMs !== undefined ? { clientClickAtMs: message.clientClickAtMs } : {}),
      });
      return;
    }
    this.world.sendTo(player, {
      type: 'action_result',
      actionSeq: message.actionSeq,
      kind: message.kind,
      ok: result.ok,
      ...(result.ok ? {} : { reason: result.reason }),
      ...(intent
        ? {
          targetX: intent.targetX,
          targetY: intent.targetY,
          targetZ: intent.targetZ,
          faceX: intent.faceX,
          faceY: intent.faceY,
          faceZ: intent.faceZ,
        }
        : {}),
      ...(message.yaw !== undefined ? { yaw: message.yaw } : {}),
      ...(message.pitch !== undefined ? { pitch: message.pitch } : {}),
    });
    if (!result.ok) {
      const at = intent
        ? ` at ${intent.targetX},${intent.targetY},${intent.targetZ} id=${intent.targetBlockId}`
        : '';
      const mine = player.miningTarget
        ? ` mine=${player.miningTarget.x},${player.miningTarget.y},${player.miningTarget.z} progress=${player.miningProgress}`
        : ' mine=—';
      serverLog(
        `action ${message.kind} rejected: ${result.reason} by ${player.name}${at}${mine} mode=${player.gamemode} block=${intent ? this.world.world.getBlock(intent.targetX, intent.targetY, intent.targetZ) : '—'}`,
        'warn',
      );
    }
  }

  private async handleAuthLink(
    player: ServerPlayer,
    connectionId: string,
    proof: string,
    requestId?: string,
  ): Promise<void> {
    const reply = (status: 'busy' | 'rate_limited' | Awaited<ReturnType<WorldInstance['linkYandex']>>): void => {
      const live = this.socketFor(player.id, connectionId);
      if (!live) return;
      this.send(live, {
        type: 'auth_result',
        action: 'link',
        status,
        ...(requestId ? { requestId } : {}),
      });
    };
    const socket = this.socketFor(player.id, connectionId);
    if (!socket) return;
    if (this.linkInFlight.has(player.id)) {
      reply('busy');
      return;
    }
    if (!this.authLimiter.allowConnection(socket, this.peerKey(socket))) {
      reply('rate_limited');
      return;
    }
    this.linkInFlight.add(player.id);
    try {
      const status = await this.world.linkYandex(
        player.id,
        connectionId,
        proof,
        (identity) => {
          const subjectOk = this.authLimiter.allowVerifiedSubject(identity.providerUserId);
          const proofOk = this.authLimiter.allowProof(identity.proofHash);
          return subjectOk && proofOk;
        },
      );
      reply(status);
    } finally {
      this.linkInFlight.delete(player.id);
    }
  }

  private peerKey(socket: WebSocket): string | undefined {
    return socketPeerKey(socket, this.socketRequests.get(socket), this.config.trustedProxies);
  }

  private socketFor(playerId: string, connectionId: string): WebSocket | undefined {
    for (const [socket, binding] of this.sockets) {
      if (binding.playerId === playerId && binding.connectionId === connectionId && !binding.superseded) return socket;
    }
    return undefined;
  }

  private supersedeOtherSockets(playerId: string, keep: WebSocket): void {
    for (const [socket, binding] of this.sockets) {
      if (binding.playerId !== playerId || socket === keep) continue;
      binding.superseded = true;
      this.send(socket, {
        type: 'error',
        code: 'session_taken',
        message: 'Сессия открыта в другой вкладке',
      });
      socket.close();
    }
  }

  private refreshActiveSocketCount(playerId: string): void {
    let count = 0;
    for (const binding of this.sockets.values()) {
      if (binding.playerId === playerId && !binding.superseded) count += 1;
    }
    this.world.setActiveSocketCount(playerId, count);
  }

  activeSocketCount(playerId: string): number {
    let count = 0;
    for (const binding of this.sockets.values()) {
      if (binding.playerId === playerId && !binding.superseded) count += 1;
    }
    return count;
  }

  private send(socket: WebSocket, payload: ServerMessage): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    sendText(socket, encodeMessage(payload));
  }
}

function announcementJson(status: number, message: string): { status: number; headers: Record<string, string>; body: Buffer } {
  const body = Buffer.from(JSON.stringify({ ok: false, message }));
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(body.length),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
    body,
  };
}

function readLimitedBody(
  req: IncomingMessage,
  max: number,
  timeoutMs: number,
): Promise<Buffer | 'too-large' | 'timeout'> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.destroy();
      resolve('timeout');
    }, timeoutMs);
    const finish = (value: Buffer | 'too-large' | 'timeout'): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bytes.length;
      if (total > max) {
        req.resume();
        finish('too-large');
        return;
      }
      chunks.push(bytes);
    });
    req.on('end', () => finish(Buffer.concat(chunks)));
    req.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}
