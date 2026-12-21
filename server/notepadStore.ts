import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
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

const LEADERBOARD_HEADER = [
  'RAISE THE FLAG - LIVE COUNTRY LEADERBOARD',
  'Format: RANK | CODE | COUNTRY | WINS | LOSSES | MATCHES | TOTAL_TAPS',
  '================================================================================',
].join('\n');

const MATCHES_HEADER = [
  'RAISE THE FLAG - MATCH LOG',
  'Format: TIMESTAMP | MATCH_ID | P1_CODE | P1_NAME | P1_TAPS | P2_CODE | P2_NAME | P2_TAPS | WINNER_CODE | DURATION_MS',
  '================================================================================',
].join('\n');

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
  return `${rank} | ${code} | ${name} | ${wins} | ${losses} | ${matches} | ${taps}`;
}

export class NotepadStore {
  private readonly baseDir: string;
  private readonly leaderboardPath: string;
  private readonly matchesPath: string;
  private readonly stats = new Map<string, CountryAggregate>();
  private recentMatches: MatchRecord[] = [];
  private totalMatches = 0;
  private writeTimer: NodeJS.Timeout | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private lastUpdatedIso = new Date().toISOString();

  constructor(customDataDir?: string) {
    this.baseDir = path.resolve(customDataDir || process.env.DATA_DIR || path.join(process.cwd(), 'data'));
    this.leaderboardPath = resolveSafeDataFile(this.baseDir, LEADERBOARD_FILE);
    this.matchesPath = resolveSafeDataFile(this.baseDir, MATCHES_FILE);
    this.initSync();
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
    this.writeChain = this.writeChain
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

  public async flushSync(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    const snapshot = this.buildLeaderboardText();
    const tmpPath = `${this.leaderboardPath}.tmp`;
    await this.writeChain;
    await fsp.writeFile(tmpPath, snapshot, 'utf8');
    await fsp.rename(tmpPath, this.leaderboardPath);
  }

  public getTotalMatches(): number {
    return this.totalMatches;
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
      entries.push({
        code,
        name: getCountryName(code),
        wins: agg.wins,
        losses: agg.losses,
        matches: agg.matches,
        totalTaps: agg.totalTaps,
        onlinePlayers,
        winRate,
        rank: 0,
      });
    }

    entries.sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.totalTaps !== a.totalTaps) return b.totalTaps - a.totalTaps;
      if (b.onlinePlayers !== a.onlinePlayers) return b.onlinePlayers - a.onlinePlayers;
      return a.name.localeCompare(b.name);
    });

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
      'RANK | CODE | COUNTRY                  |  WINS | LOSSES | MATCHES | TOTAL_TAPS',
      '--------------------------------------------------------------------------------',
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
