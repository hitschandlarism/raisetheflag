import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase, type Database } from 'firebase-admin/database';
import {
  compareLeaderboardByRating,
  computeWilsonRating,
  getCountryName,
  sanitizeCountryCode,
  sanitizePlayerName,
  type LeaderboardEntry,
  type MatchRecord,
} from '../shared/game.js';

interface CountryAggregate {
  code: string;
  wins: number;
  losses: number;
  matches: number;
  totalTaps: number;
}

const MAX_RECENT_MATCHES = 80;
const LEADERBOARD_FILE = 'raise-the-flag-leaderboard.txt';
const MATCHES_FILE = 'raise-the-flag-matches.txt';
const VISITS_FILE = 'raise-the-flag-visits.txt';

const LEADERBOARD_HEADER = [
  'RAISE THE FLAG - LIVE COUNTRY LEADERBOARD (RANKED BY FAIR SCORE)',
  'Format: RANK | CODE | COUNTRY | WINS | LOSSES | MATCHES | TOTAL_TAPS | WIN_RATE | SCORE',
  '==================================================================================================',
].join('\n');

const MATCHES_HEADER = [
  'RAISE THE FLAG - MATCH LOG',
  'Format: TIMESTAMP | MATCH_ID | P1_CODE | P1_NAME | P1_TAPS | P2_CODE | P2_NAME | P2_TAPS | WINNER_CODE | DURATION_MS',
  '================================================================================',
].join('\n');

function getFirebaseCredential() {
  const serializedAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!serializedAccount) return applicationDefault();

  let account: unknown;
  try {
    account = JSON.parse(serializedAccount);
  } catch (error) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT must contain valid JSON', { cause: error });
  }
  if (!account || typeof account !== 'object') {
    throw new Error('FIREBASE_SERVICE_ACCOUNT must contain a service-account object');
  }

  const fields = account as Record<string, unknown>;
  if (
    typeof fields.project_id !== 'string' ||
    typeof fields.client_email !== 'string' ||
    typeof fields.private_key !== 'string'
  ) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is missing required service-account fields');
  }

  return cert({
    projectId: fields.project_id,
    clientEmail: fields.client_email,
    privateKey: fields.private_key.replace(/\\n/g, '\n'),
  });
}

function resolveSafeDataFile(baseDir: string, filename: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, filename);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Resolved data file escaped data directory');
  }
  return resolvedTarget;
}

function formatLeaderboardRow(entry: {
  rank: number;
  code: string;
  name: string;
  wins: number;
  losses: number;
  matches: number;
  totalTaps: number;
}): string {
  const rank = String(entry.rank).padStart(4, ' ');
  const code = entry.code.padEnd(4, ' ');
  const name = entry.name.replace(/[|\r\n]/g, ' ').slice(0, 24).padEnd(24, ' ');
  const wins = String(entry.wins).padStart(5, ' ');
  const losses = String(entry.losses).padStart(6, ' ');
  const matches = String(entry.matches).padStart(7, ' ');
  const taps = String(entry.totalTaps).padStart(10, ' ');
  const winRate = entry.matches > 0 ? `${((entry.wins / entry.matches) * 100).toFixed(1)}%` : '0.0%';
  const score = computeWilsonRating(entry.wins, entry.matches).toFixed(1).padStart(5, ' ');
  return `${rank} | ${code} | ${name} | ${wins} | ${losses} | ${matches} | ${taps} | ${winRate.padStart(8, ' ')} | ${score}`;
}

export class NotepadStore {
  private readonly baseDir: string;
  private readonly leaderboardPath: string;
  private readonly matchesPath: string;
  private readonly visitsPath: string;
  private readonly stats = new Map<string, CountryAggregate>();
  private recentMatches: MatchRecord[] = [];
  private totalMatches = 0;
  private totalVisits = 0;
  private writeTimer: NodeJS.Timeout | null = null;
  private visitsTimer: NodeJS.Timeout | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private lastUpdatedIso = new Date().toISOString();
  private firebaseDatabase: Database | null = null;

  constructor(customDataDir?: string) {
    this.baseDir = path.resolve(customDataDir || process.env.DATA_DIR || path.join(process.cwd(), 'data'));
    this.leaderboardPath = resolveSafeDataFile(this.baseDir, LEADERBOARD_FILE);
    this.matchesPath = resolveSafeDataFile(this.baseDir, MATCHES_FILE);
    this.visitsPath = resolveSafeDataFile(this.baseDir, VISITS_FILE);
    this.initSync();
  }

  public async initialize(): Promise<void> {
    const databaseUrl = process.env.FIREBASE_DATABASE_URL;
    if (!databaseUrl) return;

    const projectId = process.env.FIREBASE_PROJECT_ID;
    const app =
      getApps().find((candidate) => candidate.name === 'raise-the-flag') ??
      initializeApp(
        {
          credential: getFirebaseCredential(),
          databaseURL: databaseUrl,
          ...(projectId ? { projectId } : {}),
        },
        'raise-the-flag',
      );
    this.firebaseDatabase = getDatabase(app);

    const [countriesSnapshot, recentSnapshot, visitsSnapshot] = await Promise.all([
      this.firebaseDatabase.ref('raiseTheFlag/countries').get(),
      this.firebaseDatabase
        .ref('raiseTheFlag/matches')
        .orderByChild('timestamp')
        .limitToLast(MAX_RECENT_MATCHES)
        .get(),
      this.firebaseDatabase.ref('raiseTheFlag/meta/totalVisits').get(),
    ]);

    this.totalVisits = Math.max(0, Math.floor(Number(visitsSnapshot.val()) || 0));

    this.stats.clear();
    const countries = countriesSnapshot.val() as Record<string, CountryAggregate> | null;
    for (const [code, aggregate] of Object.entries(countries ?? {})) {
      const cleanCode = sanitizeCountryCode(code);
      if (!cleanCode || !aggregate || typeof aggregate !== 'object') continue;
      this.stats.set(cleanCode, {
        code: cleanCode,
        wins: Math.max(0, Number(aggregate.wins) || 0),
        losses: Math.max(0, Number(aggregate.losses) || 0),
        matches: Math.max(0, Number(aggregate.matches) || 0),
        totalTaps: Math.max(0, Number(aggregate.totalTaps) || 0),
      });
    }

    this.totalMatches = Math.floor(
      [...this.stats.values()].reduce((total, aggregate) => total + aggregate.matches, 0) / 2,
    );
    this.recentMatches = Object.values(
      (recentSnapshot.val() as Record<string, MatchRecord> | null) ?? {},
    ).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    if (this.recentMatches.length > 0) {
      this.lastUpdatedIso = this.recentMatches[0].timestamp;
    }
  }

  private initSync(): void {
    fs.mkdirSync(this.baseDir, { recursive: true });

    if (!fs.existsSync(this.matchesPath)) {
      fs.writeFileSync(this.matchesPath, `${MATCHES_HEADER}\n`, 'utf8');
    } else {
      const content = fs.readFileSync(this.matchesPath, 'utf8');
      this.parseMatchesFile(content);
    }

    if (!fs.existsSync(this.leaderboardPath)) {
      fs.writeFileSync(this.leaderboardPath, this.buildLeaderboardText(), 'utf8');
    } else if (this.stats.size === 0) {
      const content = fs.readFileSync(this.leaderboardPath, 'utf8');
      this.parseLeaderboardFile(content);
    }

    if (!fs.existsSync(this.visitsPath)) {
      fs.writeFileSync(this.visitsPath, '0\n', 'utf8');
    } else {
      const raw = fs.readFileSync(this.visitsPath, 'utf8').trim();
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        this.totalVisits = parsed;
      }
    }
  }

  private getOrCreate(code: string): CountryAggregate {
    const clean = code.toUpperCase();
    let agg = this.stats.get(clean);
    if (!agg) {
      agg = { code: clean, wins: 0, losses: 0, matches: 0, totalTaps: 0 };
      this.stats.set(clean, agg);
    }
    return agg;
  }

  private parseMatchesFile(content: string): void {
    const lines = content.split(/\r?\n/);
    const parsed: MatchRecord[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (
        !trimmed ||
        trimmed.startsWith('RAISE THE FLAG') ||
        trimmed.startsWith('Format:') ||
        trimmed.startsWith('=') ||
        trimmed.startsWith('-')
      ) {
        continue;
      }

      const parts = trimmed.split('|').map((p) => p.trim());
      if (parts.length < 10) continue;

      const [timestamp, id, p1CodeRaw, p1NameRaw, p1TapsRaw, p2CodeRaw, p2NameRaw, p2TapsRaw, winnerRaw, durationRaw] =
        parts;
      const p1Code = sanitizeCountryCode(p1CodeRaw);
      const p2Code = sanitizeCountryCode(p2CodeRaw);
      const winnerCode = sanitizeCountryCode(winnerRaw);
      const p1Taps = Number.parseInt(p1TapsRaw, 10);
      const p2Taps = Number.parseInt(p2TapsRaw, 10);
      const durationMs = Number.parseInt(durationRaw, 10);

      if (!p1Code || !p2Code || !winnerCode || !Number.isFinite(p1Taps) || !Number.isFinite(p2Taps)) {
        continue;
      }

      const record: MatchRecord = {
        id: id.slice(0, 32),
        timestamp,
        p1Code,
        p1Name: sanitizePlayerName(p1NameRaw),
        p1Taps: Math.max(0, p1Taps),
        p2Code,
        p2Name: sanitizePlayerName(p2NameRaw),
        p2Taps: Math.max(0, p2Taps),
        winnerCode,
        durationMs: Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0,
      };

      parsed.push(record);
      this.applyRecordToMemory(record);
    }

    this.recentMatches = parsed.slice(-MAX_RECENT_MATCHES).reverse();
  }

  private parseLeaderboardFile(content: string): void {
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !/^\d+\s*\|/.test(trimmed)) continue;
      const parts = trimmed.split('|').map((p) => p.trim());
      if (parts.length < 7) continue;
      const code = sanitizeCountryCode(parts[1]);
      if (!code) continue;
      const wins = Number.parseInt(parts[3], 10);
      const losses = Number.parseInt(parts[4], 10);
      const matches = Number.parseInt(parts[5], 10);
      const totalTaps = Number.parseInt(parts[6], 10);
      if (![wins, losses, matches, totalTaps].every(Number.isFinite)) continue;
      this.stats.set(code, {
        code,
        wins: Math.max(0, wins),
        losses: Math.max(0, losses),
        matches: Math.max(0, matches),
        totalTaps: Math.max(0, totalTaps),
      });
    }
  }

  private applyRecordToMemory(record: MatchRecord): void {
    const p1 = this.getOrCreate(record.p1Code);
    const p2 = this.getOrCreate(record.p2Code);

    p1.matches += 1;
    p1.totalTaps += record.p1Taps;
    p2.matches += 1;
    p2.totalTaps += record.p2Taps;

    if (record.winnerCode === record.p1Code) {
      p1.wins += 1;
      p2.losses += 1;
    } else if (record.winnerCode === record.p2Code) {
      p2.wins += 1;
      p1.losses += 1;
    }

    this.totalMatches += 1;
  }

  public recordMatch(record: MatchRecord): void {
    this.lastUpdatedIso = record.timestamp;
    this.applyRecordToMemory(record);
    this.recentMatches.unshift(record);
    if (this.recentMatches.length > MAX_RECENT_MATCHES) {
      this.recentMatches.length = MAX_RECENT_MATCHES;
    }

    const cleanP1Name = sanitizePlayerName(record.p1Name);
    const cleanP2Name = sanitizePlayerName(record.p2Name);
    const matchLine = [
      record.timestamp,
      record.id,
      record.p1Code,
      cleanP1Name,
      String(record.p1Taps),
      record.p2Code,
      cleanP2Name,
      String(record.p2Taps),
      record.winnerCode,
      String(Math.round(record.durationMs)),
    ].join(' | ');

    // Queue append safely to prevent interleaved writes under high load.
    const p1Aggregate = this.stats.get(record.p1Code);
    const p2Aggregate = this.stats.get(record.p2Code);
    const p1Snapshot = p1Aggregate ? { ...p1Aggregate } : null;
    const p2Snapshot = p2Aggregate ? { ...p2Aggregate } : null;
    this.writeChain = this.writeChain
      .then(async () => {
        if (!this.firebaseDatabase) return;
        if (!p1Snapshot || !p2Snapshot) {
          throw new Error('Match country aggregates are missing');
        }
        const matchRef = this.firebaseDatabase.ref(`raiseTheFlag/matches/${record.id}`);
        const existing = await matchRef.get();
        if (existing.exists()) return;

        await this.firebaseDatabase.ref('raiseTheFlag').update({
          [`matches/${record.id}`]: record,
          [`countries/${record.p1Code}`]: p1Snapshot,
          [`countries/${record.p2Code}`]: p2Snapshot,
        });
      })
      .then(() => fsp.appendFile(this.matchesPath, `${matchLine}\n`, 'utf8'))
      .catch((err) => {
        console.error('[NotepadStore] Failed to append match log:', err);
      });

    this.scheduleLeaderboardFlush();
  }

  private scheduleLeaderboardFlush(): void {
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      const snapshot = this.buildLeaderboardText();
      const tmpPath = `${this.leaderboardPath}.tmp`;
      this.writeChain = this.writeChain
        .then(async () => {
          await fsp.writeFile(tmpPath, snapshot, 'utf8');
          await fsp.rename(tmpPath, this.leaderboardPath);
        })
        .catch((err) => {
          console.error('[NotepadStore] Failed to flush leaderboard snapshot:', err);
        });
    }, 250);
  }

  public recordVisit(): number {
    this.totalVisits += 1;
    const countSnapshot = this.totalVisits;

    if (this.firebaseDatabase) {
      const db = this.firebaseDatabase;
      this.writeChain = this.writeChain
        .then(async () => {
          await db.ref('raiseTheFlag/meta/totalVisits').transaction((current) => {
            const numeric = Number(current);
            return (Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0) + 1;
          });
        })
        .catch((err) => {
          console.error('[NotepadStore] Failed to persist visit count to Firebase:', err);
        });
    }

    if (!this.visitsTimer) {
      this.visitsTimer = setTimeout(() => {
        this.visitsTimer = null;
        const snapshot = `${this.totalVisits}\n`;
        const tmpPath = `${this.visitsPath}.tmp`;
        this.writeChain = this.writeChain
          .then(async () => {
            await fsp.writeFile(tmpPath, snapshot, 'utf8');
            await fsp.rename(tmpPath, this.visitsPath);
          })
          .catch((err) => {
            console.error('[NotepadStore] Failed to flush visit count:', err);
          });
      }, 300);
    }

    return countSnapshot;
  }

  public async flushSync(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    if (this.visitsTimer) {
      clearTimeout(this.visitsTimer);
      this.visitsTimer = null;
    }
    const snapshot = this.buildLeaderboardText();
    const tmpPath = `${this.leaderboardPath}.tmp`;
    const visitsSnapshot = `${this.totalVisits}\n`;
    const visitsTmpPath = `${this.visitsPath}.tmp`;
    await this.writeChain;
    await fsp.writeFile(tmpPath, snapshot, 'utf8');
    await fsp.rename(tmpPath, this.leaderboardPath);
    await fsp.writeFile(visitsTmpPath, visitsSnapshot, 'utf8');
    await fsp.rename(visitsTmpPath, this.visitsPath);
  }

  public getTotalMatches(): number {
    return this.totalMatches;
  }

  public getTotalVisits(): number {
    return this.totalVisits;
  }

  public getRecentMatches(limit = 30): MatchRecord[] {
    return this.recentMatches.slice(0, Math.min(limit, MAX_RECENT_MATCHES));
  }

  public getLeaderboard(onlineCounts: Map<string, number>): LeaderboardEntry[] {
    const allCodes = new Set<string>([...this.stats.keys(), ...onlineCounts.keys()]);
    const entries: LeaderboardEntry[] = [];

    for (const code of allCodes) {
      const agg = this.stats.get(code) ?? { code, wins: 0, losses: 0, matches: 0, totalTaps: 0 };
      const onlinePlayers = onlineCounts.get(code) ?? 0;
      const winRate = agg.matches > 0 ? Math.round((agg.wins / agg.matches) * 1000) / 10 : 0;
      const rating = Math.round(computeWilsonRating(agg.wins, agg.matches) * 10) / 10;
      entries.push({
        code,
        name: getCountryName(code),
        wins: agg.wins,
        losses: agg.losses,
        matches: agg.matches,
        totalTaps: agg.totalTaps,
        onlinePlayers,
        winRate,
        rating,
        rank: 0,
      });
    }

    entries.sort(compareLeaderboardByRating);

    for (let i = 0; i < entries.length; i += 1) {
      entries[i].rank = i + 1;
    }

    return entries;
  }

  public buildLeaderboardText(): string {
    const sorted = this.getLeaderboard(new Map());
    const lines = [
      LEADERBOARD_HEADER,
      `Updated: ${this.lastUpdatedIso} | Total Recorded Matches: ${this.totalMatches}`,
      'RANK | CODE | COUNTRY                  |  WINS | LOSSES | MATCHES | TOTAL_TAPS | WIN_RATE | SCORE',
      '--------------------------------------------------------------------------------------------------',
    ];

    if (sorted.length === 0) {
      lines.push('(No matches recorded yet. Complete a 1v1 match to write the first row.)');
    } else {
      for (const entry of sorted) {
        lines.push(formatLeaderboardRow(entry));
      }
    }

    return `${lines.join('\n')}\n`;
  }

  public async readNotepadFile(kind: 'leaderboard' | 'matches'): Promise<{
    filename: string;
    content: string;
    sizeBytes: number;
    updatedAt: string;
  }> {
    if (kind === 'leaderboard' && this.firebaseDatabase) {
      const content = this.buildLeaderboardText();
      return {
        filename: LEADERBOARD_FILE,
        content,
        sizeBytes: Buffer.byteLength(content, 'utf8'),
        updatedAt: this.lastUpdatedIso,
      };
    }

    if (kind === 'matches' && this.firebaseDatabase) {
      const snapshot = await this.firebaseDatabase.ref('raiseTheFlag/matches').get();
      const matches = Object.values(
        (snapshot.val() as Record<string, MatchRecord> | null) ?? {},
      ).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      const lines = matches.map((record) =>
        [
          record.timestamp,
          record.id,
          record.p1Code,
          sanitizePlayerName(record.p1Name),
          String(record.p1Taps),
          record.p2Code,
          sanitizePlayerName(record.p2Name),
          String(record.p2Taps),
          record.winnerCode,
          String(Math.round(record.durationMs)),
        ].join(' | '),
      );
      const content = `${MATCHES_HEADER}\n${lines.join('\n')}${lines.length ? '\n' : ''}`;
      return {
        filename: MATCHES_FILE,
        content,
        sizeBytes: Buffer.byteLength(content, 'utf8'),
        updatedAt: this.lastUpdatedIso,
      };
    }

    const targetPath = kind === 'leaderboard' ? this.leaderboardPath : this.matchesPath;
    const filename = kind === 'leaderboard' ? LEADERBOARD_FILE : MATCHES_FILE;
    await this.writeChain;
    const content = await fsp.readFile(targetPath, 'utf8');
    const stat = await fsp.stat(targetPath);
    return {
      filename,
      content,
      sizeBytes: stat.size,
      updatedAt: stat.mtime.toISOString(),
    };
  }
}
