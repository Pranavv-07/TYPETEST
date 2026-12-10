import { randomBytes } from 'node:crypto';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  PassageDifficulty,
  PassageSource,
  PlayerState,
  RoomSnapshot,
  ServerRoomPhase,
  WsClientMessage,
  WsServerMessage,
  applyAuthoritativeRanks,
  clampFinite,
  detectTypingMalpractice,
  isPlayerDisqualified,
  sanitizeRoomCode,
} from '../src/utils/multiplayerMetrics.ts';
import {
  BotSimulationState,
  createRealisticBot,
  resetBotSimulation,
  stepBotSimulation,
} from '../src/utils/multiplayerBots.ts';
import { getFreshRacePassage, hashPassage } from './passageService.ts';
import { recordServerMalpracticeReport } from './malpracticeStore.ts';

const MAX_PLAYERS_PER_ROOM = 12;
const MAX_BOTS_PER_ROOM = 5;
const COUNTDOWN_MS = 3500;
const DEFAULT_MAX_DURATION_SEC = 180;
const MIN_DURATION_SEC = 30;
const MAX_DURATION_SEC = 600;
const BOT_TICK_MS = 250;
const DISCONNECT_GRACE_MS = 30_000;
const EMPTY_ROOM_TTL_MS = 45_000;
const ROOM_HISTORY_LIMIT = 25;
const MAX_PAYLOAD_BYTES = 16 * 1024;

interface ConnectedClient {
  ws: WebSocket;
  playerId: string | null;
  roomCode: string | null;
}

interface AuthoritativeRoom {
  roomCode: string;
  raceId: string;
  hostId: string;
  state: ServerRoomPhase;
  passage: string;
  passageSource: PassageSource;
  passageDifficulty: PassageDifficulty;
  recentPassageHashes: string[];
  countdownStartAt: number | null;
  raceStartAt: number | null;
  raceEndAt: number | null;
  maxDurationSec: number;
  players: Map<string, PlayerState>;
  bots: Map<string, BotSimulationState>;
  sockets: Map<string, WebSocket>;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  raceEndTimer: ReturnType<typeof setTimeout> | null;
  botTickTimer: ReturnType<typeof setInterval> | null;
  lastBotTickAt: number | null;
  emptyRoomTimer: ReturnType<typeof setTimeout> | null;
  isGeneratingPassage: boolean;
}

function generateRoomCode(existing: Set<string>): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    const bytes = randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!existing.has(code)) return code;
  }
  return randomBytes(3).toString('hex').toUpperCase();
}

function generateRaceId(): string {
  return `race_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
}

function sanitizePlayerId(raw: unknown): string {
  const str = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_.:-]/g, '')
    .slice(0, 64);
  return str || `guest_${randomBytes(4).toString('hex')}`;
}

function sanitizePlayerName(raw: unknown): string {
  const str = String(raw ?? '')
    .replace(/[\r\n\t\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  return str || 'Racer';
}

function sanitizeAvatarIcon(raw: unknown): string {
  const allowed = new Set(['car', 'rocket', 'zap', 'flame', 'ghost', 'crown', 'cpu', 'bot']);
  const str = String(raw ?? '').trim().toLowerCase();
  return allowed.has(str) ? str : 'car';
}

function sanitizeDifficulty(raw: unknown): PassageDifficulty {
  if (raw === 'easy' || raw === 'hard') return raw;
  return 'medium';
}

export class MultiplayerRoomManager {
  private rooms = new Map<string, AuthoritativeRoom>();
  private clients = new Map<WebSocket, ConnectedClient>();
  private wss: WebSocketServer;

  constructor() {
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_PAYLOAD_BYTES,
    });

    this.wss.on('connection', (ws: WebSocket) => {
      this.handleConnection(ws);
    });
  }

  public attachToServer(server: HttpServer, path = '/ws/multiplayer'): void {
    server.on('upgrade', (request: IncomingMessage, socket, head) => {
      try {
        const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
        if (url.pathname !== path) {
          return;
        }
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit('connection', ws, request);
        });
      } catch {
        socket.destroy();
      }
    });
  }

  public getStats(): { rooms: number; connections: number; activeTimers: number } {
    let activeTimers = 0;
    for (const room of this.rooms.values()) {
      if (room.countdownTimer) activeTimers++;
      if (room.raceEndTimer) activeTimers++;
      if (room.botTickTimer) activeTimers++;
      if (room.emptyRoomTimer) activeTimers++;
      activeTimers += room.disconnectTimers.size;
    }
    return {
      rooms: this.rooms.size,
      connections: this.clients.size,
      activeTimers,
    };
  }

  public shutdown(): void {
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
    for (const ws of this.clients.keys()) {
      try {
        ws.close(1001, 'Server shutting down');
      } catch {
        // Ignore close errors during shutdown
      }
    }
    this.clients.clear();
    this.wss.close();
  }

  private send(ws: WebSocket, msg: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private sendError(ws: WebSocket, code: string, message: string): void {
    this.send(ws, { type: 'error', code, message });
  }

  private buildSnapshot(room: AuthoritativeRoom): RoomSnapshot {
    const ranked = applyAuthoritativeRanks(Array.from(room.players.values())).map((p) => ({
      ...p,
      isHost: p.id === room.hostId,
    }));
    // Sync authoritative finishRank & isHost back to room map
    for (const p of ranked) {
      room.players.set(p.id, p);
    }

    return {
      roomCode: room.roomCode,
      raceId: room.raceId,
      hostId: room.hostId,
      state: room.state,
      passage: room.passage,
      passageSource: room.passageSource,
      passageDifficulty: room.passageDifficulty,
      countdownStartAt: room.countdownStartAt,
      raceStartAt: room.raceStartAt,
      raceEndAt: room.raceEndAt,
      maxDurationSec: room.maxDurationSec,
      serverNow: Date.now(),
      players: ranked,
    };
  }

  private broadcastSnapshot(room: AuthoritativeRoom): void {
    const snapshot = this.buildSnapshot(room);
    const payload = JSON.stringify({ type: 'room_snapshot', snapshot } satisfies WsServerMessage);
    for (const ws of room.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  private broadcastPlayersUpdate(room: AuthoritativeRoom): void {
    const ranked = applyAuthoritativeRanks(Array.from(room.players.values())).map((p) => ({
      ...p,
      isHost: p.id === room.hostId,
    }));
    for (const p of ranked) {
      room.players.set(p.id, p);
    }
    const payload = JSON.stringify({
      type: 'players_update',
      roomCode: room.roomCode,
      raceId: room.raceId,
      serverNow: Date.now(),
      players: ranked,
    } satisfies WsServerMessage);

    for (const ws of room.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  private clearRaceTimers(room: AuthoritativeRoom): void {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    if (room.raceEndTimer) {
      clearTimeout(room.raceEndTimer);
      room.raceEndTimer = null;
    }
    if (room.botTickTimer) {
      clearInterval(room.botTickTimer);
      room.botTickTimer = null;
    }
    room.lastBotTickAt = null;
  }

  private clearRoomTimers(room: AuthoritativeRoom): void {
    this.clearRaceTimers(room);
    if (room.emptyRoomTimer) {
      clearTimeout(room.emptyRoomTimer);
      room.emptyRoomTimer = null;
    }
    for (const timer of room.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.disconnectTimers.clear();
  }

  private scheduleEmptyRoomCleanup(room: AuthoritativeRoom): void {
    if (room.emptyRoomTimer) {
      clearTimeout(room.emptyRoomTimer);
      room.emptyRoomTimer = null;
    }
    const connectedHumans = Array.from(room.players.values()).filter(
      (p) => !p.isBot && p.connected !== false
    );
    if (connectedHumans.length > 0) return;

    room.emptyRoomTimer = setTimeout(() => {
      const stillConnected = Array.from(room.players.values()).filter(
        (p) => !p.isBot && p.connected !== false
      );
      if (stillConnected.length === 0) {
        this.clearRoomTimers(room);
        this.rooms.delete(room.roomCode);
      }
    }, EMPTY_ROOM_TTL_MS);
  }

  private recordRoomPassage(room: AuthoritativeRoom, passage: string): void {
    const hash = hashPassage(passage);
    const idx = room.recentPassageHashes.indexOf(hash);
    if (idx !== -1) room.recentPassageHashes.splice(idx, 1);
    room.recentPassageHashes.push(hash);
    if (room.recentPassageHashes.length > ROOM_HISTORY_LIMIT) {
      room.recentPassageHashes.shift();
    }
  }

  private reassignHostIfNeeded(room: AuthoritativeRoom): void {
    const currentHost = room.players.get(room.hostId);
    if (currentHost && !currentHost.isBot && currentHost.connected !== false) {
      return;
    }
    const connectedHuman = Array.from(room.players.values()).find(
      (p) => !p.isBot && p.connected !== false
    );
    if (connectedHuman) {
      room.hostId = connectedHuman.id;
      return;
    }
    const anyHuman = Array.from(room.players.values()).find((p) => !p.isBot);
    if (anyHuman) {
      room.hostId = anyHuman.id;
    }
  }

  private handleConnection(ws: WebSocket): void {
    const client: ConnectedClient = { ws, playerId: null, roomCode: null };
    this.clients.set(ws, client);

    ws.on('message', (data) => {
      let parsed: WsClientMessage;
      try {
        parsed = JSON.parse(data.toString('utf8')) as WsClientMessage;
      } catch {
        this.sendError(ws, 'INVALID_JSON', 'Malformed WebSocket message.');
        return;
      }
      if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
        this.sendError(ws, 'INVALID_MESSAGE', 'Missing message type.');
        return;
      }
      void this.handleMessage(client, parsed);
    });

    ws.on('close', () => {
      this.handleDisconnect(client);
      this.clients.delete(ws);
    });

    ws.on('error', () => {
      // Errors are followed by close event; keep handler to avoid unhandled exception.
    });
  }

  private async handleMessage(client: ConnectedClient, msg: WsClientMessage): Promise<void> {
    switch (msg.type) {
      case 'ping': {
        this.send(client.ws, {
          type: 'pong',
          clientSentAt: Number.isFinite(msg.clientSentAt) ? msg.clientSentAt : Date.now(),
          serverNow: Date.now(),
        });
        return;
      }

      case 'create_room': {
        await this.onCreateRoom(client, msg);
        return;
      }

      case 'join_room': {
        this.onJoinRoom(client, msg);
        return;
      }

      case 'quick_race': {
        await this.onQuickRace(client, msg);
        return;
      }

      case 'add_bots': {
        this.onAddBots(client, msg.roomCode, msg.count ?? 3);
        return;
      }

      case 'remove_bot': {
        this.onRemoveBot(client, msg.roomCode, msg.botId);
        return;
      }

      case 'start_race': {
        this.onStartRace(client, msg.roomCode);
        return;
      }

      case 'player_progress': {
        this.onPlayerProgress(client, msg);
        return;
      }

      case 'player_finish': {
        this.onPlayerFinish(client, msg);
        return;
      }

      case 'reset_race': {
        await this.onResetRace(client, msg.roomCode, msg.difficulty, msg.excludeTexts);
        return;
      }

      case 'leave_room': {
        this.removePlayerFromRoom(client, sanitizeRoomCode(msg.roomCode), true);
        return;
      }

      default: {
        this.sendError(client.ws, 'UNKNOWN_TYPE', 'Unsupported multiplayer action.');
      }
    }
  }

  private detachFromPreviousRoom(client: ConnectedClient, explicitLeave: boolean): void {
    if (client.roomCode && client.playerId) {
      this.removePlayerFromRoom(client, client.roomCode, explicitLeave);
    }
  }

  private async onCreateRoom(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'create_room' }>
  ): Promise<void> {
    this.detachFromPreviousRoom(client, true);

    const playerId = sanitizePlayerId(msg.player?.id);
    const playerName = sanitizePlayerName(msg.player?.name);
    const avatarIcon = sanitizeAvatarIcon(msg.player?.avatarIcon);
    const difficulty = sanitizeDifficulty(msg.difficulty);
    const maxDurationSec = Math.round(
      clampFinite(
        msg.maxDurationSec ?? DEFAULT_MAX_DURATION_SEC,
        MIN_DURATION_SEC,
        MAX_DURATION_SEC,
        DEFAULT_MAX_DURATION_SEC
      )
    );

    const requestedCode = msg.roomCode ? sanitizeRoomCode(msg.roomCode) : '';
    const roomCode =
      requestedCode.length >= 4 && !this.rooms.has(requestedCode)
        ? requestedCode
        : generateRoomCode(new Set(this.rooms.keys()));

    const clientRecentHashes = Array.isArray(msg.excludeTexts)
      ? msg.excludeTexts.filter((t): t is string => typeof t === 'string').slice(0, 30).map((t) => hashPassage(t))
      : [];

    const generated = await getFreshRacePassage({
      difficulty,
      roomRecentHashes: clientRecentHashes,
    });

    // Guard against client disconnecting while Gemini passage was generating
    if (client.ws.readyState !== WebSocket.OPEN) return;

    const hostPlayer: PlayerState = {
      id: playerId,
      name: playerName,
      avatarIcon,
      progress: 0,
      wpm: 0,
      rawWpm: 0,
      accuracy: 100,
      correctChars: 0,
      incorrectChars: 0,
      totalTypedChars: 0,
      status: 'waiting',
      isHost: true,
      connected: true,
      lastSeq: 0,
      lastUpdatedAt: Date.now(),
    };

    const room: AuthoritativeRoom = {
      roomCode,
      raceId: generateRaceId(),
      hostId: playerId,
      state: 'waiting',
      passage: generated.passage,
      passageSource: generated.source,
      passageDifficulty: generated.difficulty,
      recentPassageHashes: [],
      countdownStartAt: null,
      raceStartAt: null,
      raceEndAt: null,
      maxDurationSec,
      players: new Map([[playerId, hostPlayer]]),
      bots: new Map(),
      sockets: new Map([[playerId, client.ws]]),
      disconnectTimers: new Map(),
      countdownTimer: null,
      raceEndTimer: null,
      botTickTimer: null,
      lastBotTickAt: null,
      emptyRoomTimer: null,
      isGeneratingPassage: false,
    };

    this.recordRoomPassage(room, generated.passage);
    this.rooms.set(roomCode, room);

    client.playerId = playerId;
    client.roomCode = roomCode;

    this.broadcastSnapshot(room);
  }

  private async onQuickRace(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'quick_race' }>
  ): Promise<void> {
    this.detachFromPreviousRoom(client, true);

    const botCount = Math.round(clampFinite(msg.botCount ?? 3, 1, MAX_BOTS_PER_ROOM, 3));
    await this.onCreateRoom(client, {
      type: 'create_room',
      player: msg.player,
      difficulty: msg.difficulty,
      maxDurationSec: msg.maxDurationSec,
      excludeTexts: msg.excludeTexts,
    });

    if (!client.roomCode || client.ws.readyState !== WebSocket.OPEN) return;
    const room = this.rooms.get(client.roomCode);
    if (!room) return;

    this.populateBots(room, botCount);
    this.startCountdown(room);
  }

  private onJoinRoom(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'join_room' }>
  ): void {
    const roomCode = sanitizeRoomCode(msg.roomCode);
    if (roomCode.length < 4) {
      this.sendError(client.ws, 'INVALID_CODE', 'Please enter a valid room code.');
      return;
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      this.sendError(client.ws, 'ROOM_NOT_FOUND', `Room "${roomCode}" was not found.`);
      return;
    }

    const playerId = sanitizePlayerId(msg.player?.id);
    const playerName = sanitizePlayerName(msg.player?.name);
    const avatarIcon = sanitizeAvatarIcon(msg.player?.avatarIcon);

    if (client.roomCode && client.roomCode !== roomCode) {
      this.detachFromPreviousRoom(client, true);
    }

    if (room.emptyRoomTimer) {
      clearTimeout(room.emptyRoomTimer);
      room.emptyRoomTimer = null;
    }

    // Cancel any pending disconnect grace timer if this player is reconnecting
    const pendingTimer = room.disconnectTimers.get(playerId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      room.disconnectTimers.delete(playerId);
    }

    const existingPlayer = room.players.get(playerId);
    if (existingPlayer) {
      // Reconnecting participant: preserve their live progress / frozen finish stats!
      existingPlayer.connected = true;
      existingPlayer.name = playerName;
      existingPlayer.avatarIcon = avatarIcon;
      existingPlayer.lastUpdatedAt = Date.now();
      room.players.set(playerId, existingPlayer);
    } else {
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        this.sendError(client.ws, 'ROOM_FULL', 'This room is full.');
        return;
      }
      const newPlayer: PlayerState = {
        id: playerId,
        name: playerName,
        avatarIcon,
        progress: 0,
        wpm: 0,
        rawWpm: 0,
        accuracy: 100,
        correctChars: 0,
        incorrectChars: 0,
        totalTypedChars: 0,
        status: room.state === 'racing' ? 'racing' : 'waiting',
        isHost: false,
        connected: true,
        lastSeq: 0,
        lastUpdatedAt: Date.now(),
      };
      room.players.set(playerId, newPlayer);
    }

    // Replace previous socket reference cleanly if player opened a replacement connection
    const prevWs = room.sockets.get(playerId);
    if (prevWs && prevWs !== client.ws) {
      const prevClient = this.clients.get(prevWs);
      if (prevClient) {
        prevClient.roomCode = null;
        prevClient.playerId = null;
      }
    }

    room.sockets.set(playerId, client.ws);
    client.playerId = playerId;
    client.roomCode = roomCode;

    this.reassignHostIfNeeded(room);
    this.broadcastSnapshot(room);
  }

  private populateBots(room: AuthoritativeRoom, desiredCount: number): void {
    const existingNames = new Set(Array.from(room.players.values()).map((p) => p.name));
    const currentBots = room.bots.size;
    const roomCapacity = Math.max(0, MAX_PLAYERS_PER_ROOM - room.players.size);
    const botCapacity = Math.max(0, MAX_BOTS_PER_ROOM - currentBots);
    const toAdd = Math.min(desiredCount, roomCapacity, botCapacity);

    for (let i = 0; i < toAdd; i++) {
      const { player, sim } = createRealisticBot(currentBots + i, existingNames);
      room.bots.set(sim.id, sim);
      room.players.set(player.id, player);
    }
  }

  private onAddBots(client: ConnectedClient, rawCode: string, count: number): void {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || !client.playerId) return;
    if (room.hostId !== client.playerId) {
      this.sendError(client.ws, 'FORBIDDEN', 'Only the room host can add bots.');
      return;
    }
    if (room.state !== 'waiting') return;

    const addCount = Math.round(clampFinite(count, 1, MAX_BOTS_PER_ROOM, 3));
    this.populateBots(room, addCount);
    this.broadcastSnapshot(room);
  }

  private onRemoveBot(client: ConnectedClient, rawCode: string, botId: string): void {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || !client.playerId) return;
    if (room.hostId !== client.playerId) {
      this.sendError(client.ws, 'FORBIDDEN', 'Only the room host can remove bots.');
      return;
    }
    if (room.state !== 'waiting') return;

    const safeId = sanitizePlayerId(botId);
    if (room.bots.has(safeId)) {
      room.bots.delete(safeId);
      room.players.delete(safeId);
      this.broadcastSnapshot(room);
    }
  }

  private onStartRace(client: ConnectedClient, rawCode: string): void {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || !client.playerId) return;
    if (room.hostId !== client.playerId) {
      this.sendError(client.ws, 'FORBIDDEN', 'Only the room host can start the race.');
      return;
    }
    if (room.state !== 'waiting' || room.isGeneratingPassage) return;

    this.startCountdown(room);
  }

  private startCountdown(room: AuthoritativeRoom): void {
    this.clearRaceTimers(room);

    const now = Date.now();
    room.state = 'countdown';
    room.countdownStartAt = now;
    room.raceStartAt = now + COUNTDOWN_MS;
    room.raceEndAt = room.raceStartAt + room.maxDurationSec * 1000;

    // Reset all players to ready state for the new race start
    for (const [id, player] of room.players.entries()) {
      const botSim = room.bots.get(id);
      if (botSim) {
        room.players.set(id, resetBotSimulation(botSim));
      } else {
        room.players.set(id, {
          ...player,
          progress: 0,
          wpm: 0,
          rawWpm: 0,
          accuracy: 100,
          correctChars: 0,
          incorrectChars: 0,
          totalTypedChars: 0,
          status: 'waiting',
          disqualified: false,
          disqualificationReason: undefined,
          finishTimeMs: undefined,
          finishRank: undefined,
          lastSeq: 0,
          lastUpdatedAt: now,
        });
      }
    }

    this.broadcastSnapshot(room);

    room.countdownTimer = setTimeout(() => {
      room.countdownTimer = null;
      this.beginRacing(room);
    }, COUNTDOWN_MS);
  }

  private beginRacing(room: AuthoritativeRoom): void {
    if (!this.rooms.has(room.roomCode)) return;
    const now = Date.now();
    room.state = 'racing';
    room.raceStartAt = room.raceStartAt ?? now;
    room.raceEndAt = room.raceStartAt + room.maxDurationSec * 1000;
    room.lastBotTickAt = room.raceStartAt;

    for (const [id, player] of room.players.entries()) {
      room.players.set(id, {
        ...player,
        status: 'racing',
        lastUpdatedAt: now,
      });
    }

    this.broadcastSnapshot(room);

    // Authoritative server-side bot simulation tick (all clients receive identical bot states)
    if (room.bots.size > 0) {
      room.botTickTimer = setInterval(() => {
        this.tickBots(room);
      }, BOT_TICK_MS);
    }

    const msUntilEnd = Math.max(1000, room.raceEndAt - now);
    room.raceEndTimer = setTimeout(() => {
      room.raceEndTimer = null;
      this.finishRoomRace(room);
    }, msUntilEnd);
  }

  private tickBots(room: AuthoritativeRoom): void {
    if (room.state !== 'racing' || !room.raceStartAt) {
      if (room.botTickTimer) {
        clearInterval(room.botTickTimer);
        room.botTickTimer = null;
      }
      return;
    }

    const now = Date.now();
    const prevTick = room.lastBotTickAt ?? room.raceStartAt;
    const deltaMs = Math.max(0, now - prevTick);
    const elapsedMs = Math.max(0, now - room.raceStartAt);
    room.lastBotTickAt = now;

    let anyBotChanged = false;
    let allBotsFinished = true;

    for (const [botId, sim] of room.bots.entries()) {
      const wasFinished = sim.finished;
      const updated = stepBotSimulation(sim, room.passage, deltaMs, elapsedMs);
      room.players.set(botId, updated);
      if (!wasFinished) {
        anyBotChanged = true;
      }
      if (!sim.finished) {
        allBotsFinished = false;
      }
    }

    if (anyBotChanged) {
      this.broadcastPlayersUpdate(room);
    }

    if (allBotsFinished && room.botTickTimer) {
      clearInterval(room.botTickTimer);
      room.botTickTimer = null;
    }

    this.checkIfAllFinished(room);
  }

  private onPlayerProgress(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'player_progress' }>
  ): void {
    const room = this.rooms.get(sanitizeRoomCode(msg.roomCode));
    if (!room || !client.playerId) return;
    if (room.raceId !== msg.raceId) return; // Drop stale race events
    if (room.state !== 'racing') return;

    const player = room.players.get(client.playerId);
    if (!player || player.isBot) return;
    if (player.status === 'finished' || isPlayerDisqualified(player)) return; // Final stats stay strictly frozen

    const seq = Math.floor(clampFinite(msg.seq, 0, Number.MAX_SAFE_INTEGER, 0));
    if (seq > 0 && player.lastSeq !== undefined && seq <= player.lastSeq) {
      return; // Drop out-of-order / duplicate frames
    }

    const correctChars = Math.floor(clampFinite(msg.correctChars, 0, room.passage.length + 50, 0));
    const incorrectChars = Math.floor(clampFinite(msg.incorrectChars, 0, 5000, 0));
    const totalTypedChars = Math.floor(clampFinite(msg.totalTypedChars, 0, 5000, correctChars + incorrectChars));
    const wpm = Math.round(clampFinite(msg.wpm, 0, 300, 0));
    const rawWpm = Math.round(clampFinite(Math.max(msg.rawWpm, wpm), 0, 300, wpm));
    const accuracy = Math.round(clampFinite(msg.accuracy, 0, 100, 100));
    const progress = Math.floor(clampFinite(msg.progress, 0, 99, 0));

    room.players.set(client.playerId, {
      ...player,
      progress,
      wpm,
      rawWpm,
      accuracy,
      correctChars,
      incorrectChars,
      totalTypedChars,
      status: 'racing',
      connected: true,
      lastSeq: seq > 0 ? seq : (player.lastSeq ?? 0) + 1,
      lastUpdatedAt: Date.now(),
    });

    this.broadcastPlayersUpdate(room);
  }

  private onPlayerFinish(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'player_finish' }>
  ): void {
    const room = this.rooms.get(sanitizeRoomCode(msg.roomCode));
    if (!room || !client.playerId) return;
    if (room.raceId !== msg.raceId) return; // Drop stale race events
    if (room.state !== 'racing') return;

    const player = room.players.get(client.playerId);
    if (!player || player.isBot) return;
    if (player.status === 'finished' || isPlayerDisqualified(player)) return; // Already finished/disqualified & frozen

    const now = Date.now();
    const serverElapsedMs = room.raceStartAt ? Math.max(1000, now - room.raceStartAt) : 1000;
    const clientFinishMs = clampFinite(msg.finishTimeMs, 1000, room.maxDurationSec * 1000, serverElapsedMs);
    // Keep finishTimeMs tightly bounded to server elapsed clock (within +/- 1.5s latency tolerance)
    const authoritativeFinishMs = Math.round(
      clampFinite(clientFinishMs, Math.max(1000, serverElapsedMs - 1500), serverElapsedMs + 500, serverElapsedMs)
    );

    const correctChars = Math.floor(clampFinite(msg.correctChars, 0, room.passage.length + 50, room.passage.length));
    const incorrectChars = Math.floor(clampFinite(msg.incorrectChars, 0, 5000, 0));
    const totalTypedChars = Math.floor(clampFinite(msg.totalTypedChars, 0, 5000, correctChars + incorrectChars));
    const wpm = Math.round(clampFinite(msg.wpm, 0, 300, 0));
    const rawWpm = Math.round(clampFinite(Math.max(msg.rawWpm, wpm), 0, 300, wpm));
    const accuracy = Math.round(clampFinite(msg.accuracy, 0, 100, 100));
    const honestPct = clampFinite(Math.round((correctChars / Math.max(1, room.passage.length)) * 100), 1, 100, 100);
    const finishProgress =
      accuracy >= 75 && correctChars >= Math.floor(room.passage.length * 0.85)
        ? 100
        : Math.min(99, honestPct);

    const malpractice = detectTypingMalpractice({
      accuracy,
      progress: finishProgress,
      wpm,
    });

    if (malpractice.isMalpractice) {
      room.players.set(client.playerId, {
        ...player,
        progress: finishProgress,
        wpm,
        rawWpm,
        accuracy,
        correctChars,
        incorrectChars,
        totalTypedChars,
        status: 'disqualified',
        disqualified: true,
        disqualificationReason: malpractice.reason,
        connected: true,
        finishTimeMs: undefined,
        finishRank: undefined,
        lastSeq: Math.max(player.lastSeq ?? 0, Math.floor(clampFinite(msg.seq, 0, Number.MAX_SAFE_INTEGER, 0))),
        lastUpdatedAt: now,
      });

      recordServerMalpracticeReport({
        attemptId: room.raceId,
        studentId: player.id,
        studentName: player.name,
        rollNo: player.isHost ? 'HOST' : 'RACER',
        testTitle: `Multiplayer Speed Arena (Room ${room.roomCode})`,
        violationType: 'malpractice_disqualified',
        metadata: {
          reason: malpractice.reason,
          roomCode: room.roomCode,
          raceId: room.raceId,
          wpm,
          rawWpm,
          accuracy,
          progress: finishProgress,
        },
      });
    } else {
      room.players.set(client.playerId, {
        ...player,
        progress: finishProgress,
        wpm,
        rawWpm,
        accuracy,
        correctChars,
        incorrectChars,
        totalTypedChars,
        status: 'finished',
        disqualified: false,
        disqualificationReason: undefined,
        connected: true,
        finishTimeMs: authoritativeFinishMs,
        lastSeq: Math.max(player.lastSeq ?? 0, Math.floor(clampFinite(msg.seq, 0, Number.MAX_SAFE_INTEGER, 0))),
        lastUpdatedAt: now,
      });
    }

    this.broadcastPlayersUpdate(room);
    this.checkIfAllFinished(room);
  }

  private checkIfAllFinished(room: AuthoritativeRoom): void {
    if (room.state !== 'racing') return;
    const activePlayers = Array.from(room.players.values()).filter(
      (p) => p.isBot || p.connected !== false
    );
    if (activePlayers.length === 0) return;

    const allDone = activePlayers.every((p) => p.status === 'finished' || isPlayerDisqualified(p));
    if (allDone) {
      this.finishRoomRace(room);
    }
  }

  private finishRoomRace(room: AuthoritativeRoom): void {
    if (room.state === 'finished') return;
    this.clearRaceTimers(room);
    room.state = 'finished';
    this.broadcastSnapshot(room);
  }

  private async onResetRace(
    client: ConnectedClient,
    rawCode: string,
    difficultyOverride?: PassageDifficulty,
    excludeTexts?: string[]
  ): Promise<void> {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || !client.playerId) return;
    if (room.hostId !== client.playerId) {
      this.sendError(client.ws, 'FORBIDDEN', 'Only the room host can start a rematch.');
      return;
    }
    if (room.isGeneratingPassage) return;

    room.isGeneratingPassage = true;
    this.clearRaceTimers(room);

    try {
      const difficulty = difficultyOverride
        ? sanitizeDifficulty(difficultyOverride)
        : room.passageDifficulty;

      const extraHashes = Array.isArray(excludeTexts)
        ? excludeTexts.filter((t): t is string => typeof t === 'string').slice(0, 30).map((t) => hashPassage(t))
        : [];
      const mergedHashes = Array.from(new Set([...room.recentPassageHashes, ...extraHashes]));

      const generated = await getFreshRacePassage({
        difficulty,
        roomRecentHashes: mergedHashes,
      });

      if (!this.rooms.has(room.roomCode)) return;

      room.raceId = generateRaceId();
      room.passage = generated.passage;
      room.passageSource = generated.source;
      room.passageDifficulty = generated.difficulty;
      room.state = 'waiting';
      room.countdownStartAt = null;
      room.raceStartAt = null;
      room.raceEndAt = null;
      this.recordRoomPassage(room, generated.passage);

      const now = Date.now();
      for (const [id, player] of room.players.entries()) {
        const botSim = room.bots.get(id);
        if (botSim) {
          room.players.set(id, resetBotSimulation(botSim));
        } else if (player.connected === false) {
          // Prune stale disconnected humans on rematch
          room.players.delete(id);
        } else {
          room.players.set(id, {
            ...player,
            progress: 0,
            wpm: 0,
            rawWpm: 0,
            accuracy: 100,
            correctChars: 0,
            incorrectChars: 0,
            totalTypedChars: 0,
            status: 'waiting',
            disqualified: false,
            disqualificationReason: undefined,
            finishTimeMs: undefined,
            finishRank: undefined,
            lastSeq: 0,
            lastUpdatedAt: now,
          });
        }
      }

      this.reassignHostIfNeeded(room);
      this.broadcastSnapshot(room);
    } finally {
      room.isGeneratingPassage = false;
    }
  }

  private handleDisconnect(client: ConnectedClient): void {
    if (!client.roomCode || !client.playerId) return;
    this.removePlayerFromRoom(client, client.roomCode, false);
  }

  private removePlayerFromRoom(
    client: ConnectedClient,
    roomCode: string,
    explicitLeave: boolean
  ): void {
    const room = this.rooms.get(roomCode);
    const playerId = client.playerId;

    client.roomCode = null;
    client.playerId = null;

    if (!room || !playerId) return;

    // Only act if this socket is still the active socket for playerId
    const activeSocket = room.sockets.get(playerId);
    if (activeSocket && activeSocket !== client.ws) {
      return;
    }
    room.sockets.delete(playerId);

    const existingTimer = room.disconnectTimers.get(playerId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      room.disconnectTimers.delete(playerId);
    }

    if (explicitLeave) {
      room.players.delete(playerId);
      this.reassignHostIfNeeded(room);
      this.broadcastSnapshot(room);
      this.checkIfAllFinished(room);
      this.scheduleEmptyRoomCleanup(room);
      return;
    }

    // Unexpected disconnect: keep player state for DISCONNECT_GRACE_MS so refresh/reconnect works seamlessly
    const player = room.players.get(playerId);
    if (player && !player.isBot) {
      room.players.set(playerId, {
        ...player,
        connected: false,
        lastUpdatedAt: Date.now(),
      });
      this.reassignHostIfNeeded(room);
      this.broadcastSnapshot(room);

      const timer = setTimeout(() => {
        room.disconnectTimers.delete(playerId);
        const current = room.players.get(playerId);
        if (current && current.connected === false) {
          room.players.delete(playerId);
          this.reassignHostIfNeeded(room);
          this.broadcastSnapshot(room);
          this.checkIfAllFinished(room);
          this.scheduleEmptyRoomCleanup(room);
        }
      }, DISCONNECT_GRACE_MS);

      room.disconnectTimers.set(playerId, timer);
    }

    this.scheduleEmptyRoomCleanup(room);
  }
}
