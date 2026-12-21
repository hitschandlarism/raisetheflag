import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  COUNTRIES,
  COUNTDOWN_MS,
  MAX_MATCH_DURATION_MS,
  MAX_TAPS_PER_SECOND,
  MAX_TARGET_TAPS,
  MIN_TAP_INTERVAL_MS,
  MIN_TARGET_TAPS,
  getCountryName,
  sanitizeCountryCode,
  sanitizePlayerName,
  type ActiveMatchSnapshot,
  type ClientMessage,
  type GlobalStats,
  type MatchRecord,
  type ServerMessage,
} from './shared/game.js';
import {
  detectCountryFromBrowserLanguages,
  detectCountryFromRequest,
  detectCountryFromTimeZone,
} from './server/geo.js';
import { DownloadablesAuth } from './server/downloadAuth.js';
import { NotepadStore } from './server/notepadStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const IS_PROD = process.env.NODE_ENV === 'production';
const BOT_FALLBACK_WAIT_MS = Math.min(
  15_000,
  Math.max(500, Number.parseInt(process.env.BOT_FALLBACK_WAIT_MS || '2500', 10) || 2500),
);

interface PlayerSession {
  id: string;
  ws: WebSocket;
  name: string;
  countryCode: string;
  detectedCountryCode: string;
  detectedSource: 'header' | 'language' | 'timezone' | 'default';
  hasCustomCountry: boolean;
  connectedAt: number;
  isAlive: boolean;
  currentMatchId: string | null;
  queuedAt: number | null;
  roomCode: string | null;
  botFallbackTimer: NodeJS.Timeout | null;
  lastMessageAt: number;
}

interface BotProfile {
  baseCps: number;
  adaptWeight: number;
  jitterRatio: number;
  varianceBias: number;
}

interface MatchParticipant {
  playerId: string;
  name: string;
  countryCode: string;
  taps: number;
  lastTapAt: number;
  tapTimestamps: number[];
  isBot?: boolean;
  botProfile?: BotProfile;
}

interface LiveMatch {
  id: string;
  phase: 'countdown' | 'racing' | 'finished';
  targetTaps: number;
  createdAt: number;
  startsAt: number;
  startedAt: number | null;
  endedAt: number | null;
  p1: MatchParticipant;
  p2: MatchParticipant;
  winnerId: string | null;
  winnerCountryCode: string | null;
  reason: 'summit' | 'disconnect' | 'timeout' | null;
  countdownTimer: NodeJS.Timeout | null;
  timeoutTimer: NodeJS.Timeout | null;
  broadcastTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  recorded: boolean;
}

const store = new NotepadStore();
const downloadAuth = new DownloadablesAuth();
const players = new Map<string, PlayerSession>();
const queue: string[] = [];
const matches = new Map<string, LiveMatch>();

let statsBroadcastTimer: NodeJS.Timeout | null = null;
let pendingRecentMatchesDirty = false;

function sendJson(ws: WebSocket, payload: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore transient write errors on closing sockets.
    }
  }
}

function getOnlineCountsByCountry(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const player of players.values()) {
    counts.set(player.countryCode, (counts.get(player.countryCode) ?? 0) + 1);
  }
  return counts;
}

function buildGlobalStatsFromLeaderboard(leaderboard: ReturnType<typeof store.getLeaderboard>): GlobalStats {
  const leader = leaderboard.find((e) => e.wins > 0) ?? null;

  let activeMatches = 0;
  for (const m of matches.values()) {
    if (m.phase === 'countdown' || m.phase === 'racing') {
      activeMatches += 1;
    }
  }

  return {
    totalOnline: players.size,
    inQueue: queue.length,
    activeMatches,
    totalMatchesRecorded: store.getTotalMatches(),
    totalVisits: store.getTotalVisits(),
    topCountry: leader
      ? {
          code: leader.code,
          name: leader.name,
          wins: leader.wins,
          winRate: leader.winRate,
          rating: leader.rating,
        }
      : null,
  };
}

function getGlobalStats(): GlobalStats {
  const onlineCounts = getOnlineCountsByCountry();
  const leaderboard = store.getLeaderboard(onlineCounts);
  return buildGlobalStatsFromLeaderboard(leaderboard);
}

function scheduleStatsBroadcast(): void {
  if (statsBroadcastTimer) return;
  statsBroadcastTimer = setTimeout(() => {
    statsBroadcastTimer = null;
    const onlineCounts = getOnlineCountsByCountry();
    const leaderboard = store.getLeaderboard(onlineCounts);
    const stats = buildGlobalStatsFromLeaderboard(leaderboard);
    const includeRecent = pendingRecentMatchesDirty;
    pendingRecentMatchesDirty = false;

    const payload = JSON.stringify({
      type: 'stats_update',
      stats,
      leaderboard,
      ...(includeRecent ? { recentMatches: store.getRecentMatches(30) } : {}),
    } satisfies ServerMessage);

    for (const player of players.values()) {
      if (player.ws.readyState === WebSocket.OPEN && player.ws.bufferedAmount < 65_536) {
        try {
          player.ws.send(payload);
        } catch {
          // Ignore closing socket errors.
        }
      }
    }
  }, 350);
}

function broadcastRecentMatch(_record: MatchRecord): void {
  pendingRecentMatchesDirty = true;
  scheduleStatsBroadcast();
}

function computeTps(timestamps: number[], now: number): number {
  const cutoff = now - 2000;
  while (timestamps.length > 0 && timestamps[0] < cutoff) {
    timestamps.shift();
  }
  if (timestamps.length === 0) return 0;
  return Math.round((timestamps.length / 2) * 10) / 10;
}

function buildSnapshotForPlayer(match: LiveMatch, viewerId: string, now: number): ActiveMatchSnapshot {
  const isP1 = match.p1.playerId === viewerId;
  const selfPart = isP1 ? match.p1 : match.p2;
  const oppPart = isP1 ? match.p2 : match.p1;
  const durationMs =
    match.endedAt && match.startedAt ? Math.max(0, match.endedAt - match.startedAt) : null;

  return {
    matchId: match.id,
    phase: match.phase,
    targetTaps: match.targetTaps,
    startsAt: match.startsAt,
    startedAt: match.startedAt,
    endedAt: match.endedAt,
    serverNow: now,
    you: {
      id: selfPart.playerId,
      name: selfPart.name,
      countryCode: selfPart.countryCode,
      countryName: getCountryName(selfPart.countryCode),
      taps: selfPart.taps,
      tps: computeTps(selfPart.tapTimestamps, now),
      ...(selfPart.isBot ? { isBot: true } : {}),
    },
    opponent: {
      id: oppPart.playerId,
      name: oppPart.name,
      countryCode: oppPart.countryCode,
      countryName: getCountryName(oppPart.countryCode),
      taps: oppPart.taps,
      tps: computeTps(oppPart.tapTimestamps, now),
      ...(oppPart.isBot ? { isBot: true } : {}),
    },
    winnerId: match.winnerId,
    winnerCountryCode: match.winnerCountryCode,
    reason: match.reason,
    durationMs,
  };
}

function emitMatchState(match: LiveMatch, type: 'match_found' | 'match_state' | 'match_over', record?: MatchRecord | null): void {
  const now = Date.now();
  for (const participant of [match.p1, match.p2]) {
    const player = players.get(participant.playerId);
    if (!player) continue;
    const snapshot = buildSnapshotForPlayer(match, participant.playerId, now);
    if (type === 'match_over') {
      sendJson(player.ws, {
        type: 'match_over',
        match: snapshot,
        record: record ?? null,
      });
    } else {
      sendJson(player.ws, {
        type,
        match: snapshot,
      });
    }
  }
}

function scheduleMatchBroadcast(match: LiveMatch): void {
  if (match.broadcastTimer) return;
  match.broadcastTimer = setTimeout(() => {
    match.broadcastTimer = null;
    if (match.phase === 'finished') return;
    emitMatchState(match, 'match_state');
  }, 40);
}

function clearMatchTimers(match: LiveMatch): void {
  if (match.countdownTimer) {
    clearTimeout(match.countdownTimer);
    match.countdownTimer = null;
  }
  if (match.timeoutTimer) {
    clearTimeout(match.timeoutTimer);
    match.timeoutTimer = null;
  }
  if (match.broadcastTimer) {
    clearTimeout(match.broadcastTimer);
    match.broadcastTimer = null;
  }
  if (match.botTimer) {
    clearTimeout(match.botTimer);
    match.botTimer = null;
  }
}

function finishMatch(
  match: LiveMatch,
  winner: MatchParticipant | null,
  reason: 'summit' | 'disconnect' | 'timeout',
): void {
  if (match.phase === 'finished') return;
  match.phase = 'finished';
  match.endedAt = Date.now();
  match.reason = reason;
  match.winnerId = winner ? winner.playerId : null;
  match.winnerCountryCode = winner ? winner.countryCode : null;
  clearMatchTimers(match);

  const p1Session = players.get(match.p1.playerId);
  const p2Session = players.get(match.p2.playerId);
  if (p1Session && p1Session.currentMatchId === match.id) {
    p1Session.currentMatchId = null;
  }
  if (p2Session && p2Session.currentMatchId === match.id) {
    p2Session.currentMatchId = null;
  }

  let record: MatchRecord | null = null;
  const shouldRecord =
    !match.recorded &&
    winner !== null &&
    (reason === 'summit' ||
      (reason === 'timeout' && (match.p1.taps > 0 || match.p2.taps > 0)) ||
      (reason === 'disconnect' && (match.p1.taps > 0 || match.p2.taps > 0)));

  if (shouldRecord && winner) {
    match.recorded = true;
    const durationMs = match.startedAt
      ? Math.max(250, (match.endedAt ?? Date.now()) - match.startedAt)
      : 0;
    record = {
      id: match.id,
      timestamp: new Date(match.endedAt).toISOString(),
      p1Code: match.p1.countryCode,
      p1Name: match.p1.name,
      p1Taps: match.p1.taps,
      p2Code: match.p2.countryCode,
      p2Name: match.p2.name,
      p2Taps: match.p2.taps,
      winnerCode: winner.countryCode,
      durationMs,
    };
    store.recordMatch(record);
    broadcastRecentMatch(record);
  }

  emitMatchState(match, 'match_over', record);
  scheduleStatsBroadcast();

  setTimeout(() => {
    matches.delete(match.id);
  }, 30_000);
}

function clearBotFallbackTimer(player: PlayerSession): void {
  if (player.botFallbackTimer) {
    clearTimeout(player.botFallbackTimer);
    player.botFallbackTimer = null;
  }
}

function removeFromQueue(playerId: string): boolean {
  const player = players.get(playerId);
  if (player) {
    clearBotFallbackTimer(player);
  }
  const idx = queue.indexOf(playerId);
  if (idx === -1) return false;
  queue.splice(idx, 1);
  if (player) {
    player.queuedAt = null;
    player.roomCode = null;
  }
  return true;
}

function sanitizeRoomCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  return cleaned.length >= 3 ? cleaned : null;
}

function pickRandomForeignCountry(excludedCode: string): string {
  const pool = COUNTRIES.filter((c) => c.code !== excludedCode);
  if (pool.length === 0) return 'US';
  return pool[crypto.randomInt(0, pool.length)].code;
}

function createRandomBotProfile(): BotProfile {
  return {
    baseCps: 4.5 + Math.random() * 4.7, // 4.5 - 9.2 taps/sec randomized baseline
    adaptWeight: 0.3 + Math.random() * 0.4, // 30% - 70% adaptive matching to player speed
    jitterRatio: 0.16 + Math.random() * 0.16, // human-like timing variation
    varianceBias: -0.6 + Math.random() * 1.4, // close, unpredictable races
  };
}

function scheduleNextBotTap(match: LiveMatch): void {
  if (match.phase !== 'racing') return;
  const bot = match.p1.isBot ? match.p1 : match.p2.isBot ? match.p2 : null;
  const human = match.p1.isBot ? match.p2 : match.p1;
  if (!bot || !bot.botProfile) return;

  const now = Date.now();
  const profile = bot.botProfile;
  const humanTps = computeTps(human.tapTimestamps, now);

  let targetCps = profile.baseCps + profile.varianceBias;
  if (human.taps >= 2 && humanTps > 0.5) {
    targetCps =
      profile.baseCps * (1 - profile.adaptWeight) +
      humanTps * profile.adaptWeight +
      profile.varianceBias;
  }
  targetCps = Math.min(13.5, Math.max(3.2, targetCps));

  const baseDelay = 1000 / targetCps;
  const jitter = 1 + (Math.random() * 2 - 1) * profile.jitterRatio;
  let delayMs = baseDelay * jitter;

  // Occasional small stumble or micro-burst for realistic pacing.
  const roll = Math.random();
  if (roll < 0.08) {
    delayMs += 90 + Math.random() * 110;
  } else if (roll > 0.92) {
    delayMs *= 0.72;
  }

  delayMs = Math.min(360, Math.max(65, Math.round(delayMs)));

  match.botTimer = setTimeout(() => {
    match.botTimer = null;
    if (match.phase !== 'racing') return;
    const tapNow = Date.now();
    bot.lastTapAt = tapNow;
    bot.tapTimestamps.push(tapNow);
    bot.taps = Math.min(match.targetTaps, bot.taps + 1);

    if (bot.taps >= match.targetTaps) {
      finishMatch(match, bot, 'summit');
      return;
    }

    scheduleMatchBroadcast(match);
    scheduleNextBotTap(match);
  }, delayMs);
}

function startMatchLifecycle(match: LiveMatch): void {
  matches.set(match.id, match);
  emitMatchState(match, 'match_found');
  scheduleStatsBroadcast();

  match.countdownTimer = setTimeout(() => {
    match.countdownTimer = null;
    if (match.phase !== 'countdown') return;
    match.phase = 'racing';
    match.startedAt = Date.now();
    emitMatchState(match, 'match_state');

    if (match.p1.isBot || match.p2.isBot) {
      scheduleNextBotTap(match);
    }

    match.timeoutTimer = setTimeout(() => {
      match.timeoutTimer = null;
      if (match.phase !== 'racing') return;
      let winner: MatchParticipant | null = null;
      if (match.p1.taps > match.p2.taps) winner = match.p1;
      else if (match.p2.taps > match.p1.taps) winner = match.p2;
      finishMatch(match, winner, 'timeout');
    }, MAX_MATCH_DURATION_MS);
  }, COUNTDOWN_MS);
}

function randomTargetTaps(): number {
  return crypto.randomInt(MIN_TARGET_TAPS, MAX_TARGET_TAPS + 1);
}

function createCrossCountryMatch(p1: PlayerSession, p2: PlayerSession): LiveMatch {
  const now = Date.now();
  const matchId = `M-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const startsAt = now + COUNTDOWN_MS;

  const match: LiveMatch = {
    id: matchId,
    phase: 'countdown',
    targetTaps: randomTargetTaps(),
    createdAt: now,
    startsAt,
    startedAt: null,
    endedAt: null,
    p1: {
      playerId: p1.id,
      name: p1.name,
      countryCode: p1.countryCode,
      taps: 0,
      lastTapAt: 0,
      tapTimestamps: [],
    },
    p2: {
      playerId: p2.id,
      name: p2.name,
      countryCode: p2.countryCode,
      taps: 0,
      lastTapAt: 0,
      tapTimestamps: [],
    },
    winnerId: null,
    winnerCountryCode: null,
    reason: null,
    countdownTimer: null,
    timeoutTimer: null,
    broadcastTimer: null,
    botTimer: null,
    recorded: false,
  };

  clearBotFallbackTimer(p1);
  clearBotFallbackTimer(p2);
  p1.currentMatchId = match.id;
  p2.currentMatchId = match.id;
  p1.queuedAt = null;
  p2.queuedAt = null;
  p1.roomCode = null;
  p2.roomCode = null;

  startMatchLifecycle(match);
  return match;
}

function createCrossCountryBotMatch(human: PlayerSession): LiveMatch {
  const now = Date.now();
  const matchId = `M-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const startsAt = now + COUNTDOWN_MS;
  const botCountry = pickRandomForeignCountry(human.countryCode);
  const botNum = crypto.randomInt(10, 99);

  const match: LiveMatch = {
    id: matchId,
    phase: 'countdown',
    targetTaps: randomTargetTaps(),
    createdAt: now,
    startsAt,
    startedAt: null,
    endedAt: null,
    p1: {
      playerId: human.id,
      name: human.name,
      countryCode: human.countryCode,
      taps: 0,
      lastTapAt: 0,
      tapTimestamps: [],
    },
    p2: {
      playerId: `BOT-${crypto.randomBytes(3).toString('hex')}`,
      name: `Opponent ${botNum}`,
      countryCode: botCountry,
      taps: 0,
      lastTapAt: 0,
      tapTimestamps: [],
      isBot: true,
      botProfile: createRandomBotProfile(),
    },
    winnerId: null,
    winnerCountryCode: null,
    reason: null,
    countdownTimer: null,
    timeoutTimer: null,
    broadcastTimer: null,
    botTimer: null,
    recorded: false,
  };

  clearBotFallbackTimer(human);
  human.currentMatchId = match.id;
  human.queuedAt = null;
  human.roomCode = null;

  startMatchLifecycle(match);
  return match;
}

function findRealForeignOpponentIndex(requester: PlayerSession, roomCode: string | null): number {
  for (let i = 0; i < queue.length; i += 1) {
    const candidateId = queue[i];
    if (candidateId === requester.id) continue;
    const candidate = players.get(candidateId);
    if (!candidate || candidate.ws.readyState !== WebSocket.OPEN || candidate.currentMatchId) {
      continue;
    }

    // Strict cross-country matchmaking: only pair players from DIFFERENT countries.
    if (candidate.countryCode === requester.countryCode) {
      continue;
    }

    // If either player requested a private room code, both must share it.
    if (roomCode || candidate.roomCode) {
      if (candidate.roomCode !== roomCode) continue;
    }

    return i;
  }
  return -1;
}

function tryMatchmake(requester: PlayerSession, roomCode: string | null): void {
  if (requester.currentMatchId) {
    const existing = matches.get(requester.currentMatchId);
    if (existing && existing.phase !== 'finished') {
      sendJson(requester.ws, {
        type: 'match_state',
        match: buildSnapshotForPlayer(existing, requester.id, Date.now()),
      });
      return;
    }
    requester.currentMatchId = null;
  }

  removeFromQueue(requester.id);

  // Always prefer pairing with a real human opponent from another country first.
  const matchedIndex = findRealForeignOpponentIndex(requester, roomCode);
  if (matchedIndex !== -1) {
    const [candidateId] = queue.splice(matchedIndex, 1);
    const opponent = players.get(candidateId);
    if (opponent && opponent.ws.readyState === WebSocket.OPEN) {
      createCrossCountryMatch(opponent, requester);
      return;
    }
  }

  requester.queuedAt = Date.now();
  requester.roomCode = roomCode;
  queue.push(requester.id);

  // In the global queue, wait briefly so real foreign players pair first, then fall back to a computer opponent from another country.
  if (!roomCode) {
    requester.botFallbackTimer = setTimeout(() => {
      requester.botFallbackTimer = null;
      if (
        requester.ws.readyState !== WebSocket.OPEN ||
        requester.currentMatchId ||
        requester.queuedAt === null
      ) {
        return;
      }

      // Final check: always take a real foreign player if one is waiting now.
      const lateMatchIdx = findRealForeignOpponentIndex(requester, null);
      if (lateMatchIdx !== -1) {
        const [oppId] = queue.splice(lateMatchIdx, 1);
        const opp = players.get(oppId);
        removeFromQueue(requester.id);
        if (opp && opp.ws.readyState === WebSocket.OPEN && !opp.currentMatchId) {
          createCrossCountryMatch(opp, requester);
          return;
        }
      }

      removeFromQueue(requester.id);
      createCrossCountryBotMatch(requester);
    }, BOT_FALLBACK_WAIT_MS);
  }

  sendJson(requester.ws, {
    type: 'queue_joined',
    position: queue.length,
    waitingCount: queue.length,
    countryCode: requester.countryCode,
    message: roomCode
      ? `Waiting in room ${roomCode} for an opponent from another country...`
      : `Searching for an opponent outside ${getCountryName(requester.countryCode)}...`,
  });

  scheduleStatsBroadcast();
}

function handleTap(player: PlayerSession, matchId: string): void {
  const match = matches.get(matchId);
  if (!match || match.phase !== 'racing') return;

  const participant =
    match.p1.playerId === player.id
      ? match.p1
      : match.p2.playerId === player.id
        ? match.p2
        : null;
  if (!participant) return;

  const now = Date.now();
  if (now - participant.lastTapAt < MIN_TAP_INTERVAL_MS) {
    return;
  }

  const windowStart = now - 1000;
  let recentInSecond = 0;
  for (let i = participant.tapTimestamps.length - 1; i >= 0; i -= 1) {
    if (participant.tapTimestamps[i] >= windowStart) recentInSecond += 1;
    else break;
  }
  if (recentInSecond >= MAX_TAPS_PER_SECOND) {
    return;
  }

  participant.lastTapAt = now;
  participant.tapTimestamps.push(now);
  participant.taps = Math.min(match.targetTaps, participant.taps + 1);

  if (participant.taps >= match.targetTaps) {
    finishMatch(match, participant, 'summit');
    return;
  }

  scheduleMatchBroadcast(match);
}

function handleLeaveOrDisconnect(player: PlayerSession, isDisconnect: boolean): void {
  const removedFromQueue = removeFromQueue(player.id);

  if (player.currentMatchId) {
    const match = matches.get(player.currentMatchId);
    if (match && match.phase !== 'finished') {
      const remaining = match.p1.playerId === player.id ? match.p2 : match.p1;
      finishMatch(match, match.phase === 'racing' ? remaining : null, 'disconnect');
    }
    player.currentMatchId = null;
  }

  if (isDisconnect) {
    players.delete(player.id);
    scheduleStatsBroadcast();
  } else if (removedFromQueue) {
    sendJson(player.ws, { type: 'queue_left' });
    scheduleStatsBroadcast();
  }
}

async function startServer(): Promise<void> {
  await store.initialize();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/visit', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const totalVisits = store.recordVisit();
    scheduleStatsBroadcast();
    res.json({ totalVisits });
  });

  app.get('/api/state', (req, res) => {
    const detected = detectCountryFromRequest(req);
    const onlineCounts = getOnlineCountsByCountry();
    res.json({
      detectedCountryCode: detected.code,
      detectedSource: detected.source,
      stats: getGlobalStats(),
      leaderboard: store.getLeaderboard(onlineCounts),
      recentMatches: store.getRecentMatches(30),
      serverNow: Date.now(),
    });
  });

  const requireDownloadAuth = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ): void => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const token = downloadAuth.extractBearer(req.headers.authorization);
    if (!downloadAuth.isTokenValid(token)) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    next();
  };

  app.use('/downloadables', (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/downloadables/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const token = downloadAuth.extractBearer(req.headers.authorization);
    res.json({
      configured: downloadAuth.isConfigured(),
      authenticated: downloadAuth.isTokenValid(token),
    });
  });

  app.post('/api/downloadables/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    const result = downloadAuth.claimInitialKey(key);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ token: result.token });
  });

  app.post('/api/downloadables/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!downloadAuth.checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }
    if (!downloadAuth.isConfigured()) {
      res.status(409).json({ error: 'Access key is not set up yet.' });
      return;
    }
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    const token = downloadAuth.verifyAndIssueToken(key);
    if (!token) {
      res.status(401).json({ error: 'Invalid access key.' });
      return;
    }
    downloadAuth.resetRateLimit(clientIp);
    res.json({ token });
  });

  app.post('/api/downloadables/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = downloadAuth.extractBearer(req.headers.authorization);
    downloadAuth.revokeToken(token);
    res.json({ ok: true });
  });

  app.get('/api/downloadables/:kind', requireDownloadAuth, async (req, res) => {
    const kind = req.params.kind;
    if (kind !== 'leaderboard' && kind !== 'matches') {
      res.status(400).json({ error: 'Invalid file type' });
      return;
    }
    try {
      const fileData = await store.readNotepadFile(kind);
      const maxChars = 60_000;
      const truncated = fileData.content.length > maxChars;
      const content = truncated
        ? `... (showing latest ${maxChars} characters — download for full file)\n\n${fileData.content.slice(-maxChars)}`
        : fileData.content;
      res.json({
        filename: fileData.filename,
        sizeBytes: fileData.sizeBytes,
        updatedAt: fileData.updatedAt,
        truncated,
        content,
      });
    } catch {
      res.status(500).json({ error: 'Could not read file' });
    }
  });

  app.get('/api/downloadables/:kind/download', requireDownloadAuth, async (req, res) => {
    const kind = req.params.kind;
    if (kind !== 'leaderboard' && kind !== 'matches') {
      res.status(400).send('Invalid file type');
      return;
    }
    try {
      const fileData = await store.readNotepadFile(kind);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileData.filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(fileData.content);
    } catch {
      res.status(500).send('Could not download file');
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.basename(__dirname) === 'dist' ? __dirname : path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: 'index.html' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 4096,
  });

  wss.on('connection', (ws, req) => {
    const detected = detectCountryFromRequest(req);
    const id = `P-${crypto.randomBytes(4).toString('hex')}`;
    const shortNum = Number.parseInt(id.slice(2, 5), 16) % 900 + 100;

    const session: PlayerSession = {
      id,
      ws,
      name: `Racer ${shortNum}`,
      countryCode: detected.code,
      detectedCountryCode: detected.code,
      detectedSource: detected.source,
      hasCustomCountry: false,
      connectedAt: Date.now(),
      isAlive: true,
      currentMatchId: null,
      queuedAt: null,
      roomCode: null,
      botFallbackTimer: null,
      lastMessageAt: 0,
    };

    players.set(id, session);

    const onlineCounts = getOnlineCountsByCountry();
    sendJson(ws, {
      type: 'welcome',
      playerId: session.id,
      detectedCountryCode: session.detectedCountryCode,
      detectedSource: session.detectedSource,
      countryCode: session.countryCode,
      playerName: session.name,
      stats: getGlobalStats(),
      leaderboard: store.getLeaderboard(onlineCounts),
      recentMatches: store.getRecentMatches(30),
      serverNow: Date.now(),
    });
    scheduleStatsBroadcast();

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (raw) => {
      session.isAlive = true;
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ping': {
          sendJson(ws, { type: 'pong', serverNow: Date.now() });
          break;
        }
        case 'set_profile': {
          let changed = false;
          if (typeof msg.playerName === 'string') {
            const cleaned = sanitizePlayerName(msg.playerName);
            if (cleaned !== session.name) {
              session.name = cleaned;
              changed = true;
            }
          }

          if (session.detectedSource !== 'header') {
            const langCountry = detectCountryFromBrowserLanguages(msg.browserLanguages);
            if (langCountry) {
              if (langCountry !== session.countryCode || session.detectedSource !== 'language') {
                session.countryCode = langCountry;
                session.detectedCountryCode = langCountry;
                session.detectedSource = 'language';
                changed = true;
              }
            } else if (session.detectedSource !== 'language' && typeof msg.timeZone === 'string') {
              const tzCountry = detectCountryFromTimeZone(msg.timeZone);
              if (tzCountry && tzCountry !== session.countryCode) {
                session.countryCode = tzCountry;
                session.detectedCountryCode = tzCountry;
                session.detectedSource = 'timezone';
                changed = true;
              }
            }
          }

          if (changed) {
            sendJson(ws, {
              type: 'profile_updated',
              countryCode: session.countryCode,
              playerName: session.name,
            });
            if (session.queuedAt !== null && !session.currentMatchId) {
              tryMatchmake(session, session.roomCode);
            } else {
              scheduleStatsBroadcast();
            }
          }
          break;
        }
        case 'find_match': {
          const roomCode = sanitizeRoomCode(msg.roomCode);
          tryMatchmake(session, roomCode);
          break;
        }
        case 'cancel_queue': {
          if (removeFromQueue(session.id)) {
            sendJson(ws, { type: 'queue_left' });
            scheduleStatsBroadcast();
          }
          break;
        }
        case 'tap': {
          if (typeof msg.matchId === 'string') {
            handleTap(session, msg.matchId);
          }
          break;
        }
        case 'leave_match': {
          handleLeaveOrDisconnect(session, false);
          break;
        }
      }
    });

    ws.on('close', () => {
      handleLeaveOrDisconnect(session, true);
    });

    ws.on('error', () => {
      handleLeaveOrDisconnect(session, true);
    });
  });

  const heartbeat = setInterval(() => {
    for (const [id, session] of players.entries()) {
      if (!session.isAlive) {
        session.ws.terminate();
        handleLeaveOrDisconnect(session, true);
        players.delete(id);
        continue;
      }
      session.isAlive = false;
      try {
        session.ws.ping();
      } catch {
        // Ignore ping error on closing socket.
      }
    }
  }, 30_000);

  const shutdown = async (): Promise<void> => {
    clearInterval(heartbeat);
    await store.flushSync();
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void shutdown();
  });
  process.on('SIGINT', () => {
    void shutdown();
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Raise the Flag] Server listening on http://localhost:${PORT}`);
  });
}

void startServer();
