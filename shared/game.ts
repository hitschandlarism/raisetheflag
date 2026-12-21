export interface CountryInfo {
  code: string;
  name: string;
}

export const MIN_TARGET_TAPS = 35;
export const MAX_TARGET_TAPS = 60;
export const TAPS_TO_WIN = 50;
export const COUNTDOWN_MS = 3000;
export const MAX_MATCH_DURATION_MS = 120_000;
export const MAX_TAPS_PER_SECOND = 18;
export const MIN_TAP_INTERVAL_MS = 45;

export const COUNTRIES: CountryInfo[] = [
  { code: 'AR', name: 'Argentina' },
  { code: 'AU', name: 'Australia' },
  { code: 'AT', name: 'Austria' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'BE', name: 'Belgium' },
  { code: 'BR', name: 'Brazil' },
  { code: 'BG', name: 'Bulgaria' },
  { code: 'CA', name: 'Canada' },
  { code: 'CL', name: 'Chile' },
  { code: 'CN', name: 'China' },
  { code: 'CO', name: 'Colombia' },
  { code: 'HR', name: 'Croatia' },
  { code: 'CZ', name: 'Czechia' },
  { code: 'DK', name: 'Denmark' },
  { code: 'EG', name: 'Egypt' },
  { code: 'FI', name: 'Finland' },
  { code: 'FR', name: 'France' },
  { code: 'DE', name: 'Germany' },
  { code: 'GH', name: 'Ghana' },
  { code: 'GR', name: 'Greece' },
  { code: 'HK', name: 'Hong Kong' },
  { code: 'HU', name: 'Hungary' },
  { code: 'IS', name: 'Iceland' },
  { code: 'IN', name: 'India' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'IE', name: 'Ireland' },
  { code: 'IL', name: 'Israel' },
  { code: 'IT', name: 'Italy' },
  { code: 'JP', name: 'Japan' },
  { code: 'KE', name: 'Kenya' },
  { code: 'KR', name: 'South Korea' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'MX', name: 'Mexico' },
  { code: 'MA', name: 'Morocco' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'NO', name: 'Norway' },
  { code: 'PK', name: 'Pakistan' },
  { code: 'PE', name: 'Peru' },
  { code: 'PH', name: 'Philippines' },
  { code: 'PL', name: 'Poland' },
  { code: 'PT', name: 'Portugal' },
  { code: 'RO', name: 'Romania' },
  { code: 'RU', name: 'Russia' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'RS', name: 'Serbia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'ES', name: 'Spain' },
  { code: 'SE', name: 'Sweden' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'TW', name: 'Taiwan' },
  { code: 'TH', name: 'Thailand' },
  { code: 'TR', name: 'Turkey' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'AE', name: 'UAE' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'US', name: 'United States' },
  { code: 'VN', name: 'Vietnam' },
];

export const COUNTRIES_BY_CODE = new Map<string, CountryInfo>(
  COUNTRIES.map((c) => [c.code, c]),
);

export function getCountryName(code: string): string {
  return COUNTRIES_BY_CODE.get(code.toUpperCase())?.name ?? code.toUpperCase();
}

export function sanitizeCountryCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.trim().toUpperCase();
  if (COUNTRIES_BY_CODE.has(code)) return code;
  return null;
}

export function sanitizePlayerName(input: unknown): string {
  if (typeof input !== 'string') return 'Player';
  const cleaned = input
    .replace(/[\r\n\t|]/g, ' ')
    .replace(/[^\p{L}\p{N}\s._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned || 'Player';
}

export interface LeaderboardEntry {
  code: string;
  name: string;
  wins: number;
  losses: number;
  matches: number;
  totalTaps: number;
  onlinePlayers: number;
  winRate: number;
  rating: number;
  rank: number;
}

export interface MatchRecord {
  id: string;
  timestamp: string;
  p1Code: string;
  p1Name: string;
  p1Taps: number;
  p2Code: string;
  p2Name: string;
  p2Taps: number;
  winnerCode: string;
  durationMs: number;
}

export interface GlobalStats {
  totalOnline: number;
  inQueue: number;
  activeMatches: number;
  totalMatchesRecorded: number;
  totalVisits: number;
  topCountry: {
    code: string;
    name: string;
    wins: number;
    winRate: number;
    rating: number;
  } | null;
}

const WILSON_Z_99 = 2.5758293035489004;

/**
 * Wilson score lower bound (99% confidence), scaled 0–100.
 * Balances win rate against sample size automatically so lucky 1-win countries
 * cannot stay #1 while high-skill smaller countries can still beat huge populations.
 */
export function computeWilsonRating(wins: number, matches: number): number {
  if (matches <= 0 || wins <= 0) return 0;
  const p = Math.min(1, wins / matches);
  const z2 = WILSON_Z_99 * WILSON_Z_99;
  const denom = 1 + z2 / matches;
  const center = p + z2 / (2 * matches);
  const margin = WILSON_Z_99 * Math.sqrt((p * (1 - p) + z2 / (4 * matches)) / matches);
  return Math.max(0, Math.min(100, ((center - margin) / denom) * 100));
}

export function compareLeaderboardByRating(
  a: Pick<LeaderboardEntry, 'wins' | 'matches' | 'totalTaps' | 'onlinePlayers' | 'name'>,
  b: Pick<LeaderboardEntry, 'wins' | 'matches' | 'totalTaps' | 'onlinePlayers' | 'name'>,
): number {
  const aPlayed = a.matches > 0;
  const bPlayed = b.matches > 0;
  if (aPlayed !== bPlayed) return aPlayed ? -1 : 1;

  if (aPlayed && bPlayed) {
    const aRating = computeWilsonRating(a.wins, a.matches);
    const bRating = computeWilsonRating(b.wins, b.matches);
    if (bRating !== aRating) return bRating - aRating;

    const aRate = a.wins / a.matches;
    const bRate = b.wins / b.matches;
    if (bRate !== aRate) return bRate - aRate;
  }

  if (b.wins !== a.wins) return b.wins - a.wins;
  if (b.totalTaps !== a.totalTaps) return b.totalTaps - a.totalTaps;
  if (b.onlinePlayers !== a.onlinePlayers) return b.onlinePlayers - a.onlinePlayers;
  return a.name.localeCompare(b.name);
}

export interface MatchPlayerSnapshot {
  id: string;
  name: string;
  countryCode: string;
  countryName: string;
  taps: number;
  tps: number;
  isBot?: boolean;
}

export type MatchPhase = 'countdown' | 'racing' | 'finished';

export interface ActiveMatchSnapshot {
  matchId: string;
  phase: MatchPhase;
  targetTaps: number;
  startsAt: number;
  startedAt: number | null;
  endedAt: number | null;
  serverNow: number;
  you: MatchPlayerSnapshot;
  opponent: MatchPlayerSnapshot;
  winnerId: string | null;
  winnerCountryCode: string | null;
  reason: 'summit' | 'disconnect' | 'timeout' | null;
  durationMs: number | null;
}

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      detectedCountryCode: string;
      detectedSource: 'header' | 'language' | 'timezone' | 'default';
      countryCode: string;
      playerName: string;
      stats: GlobalStats;
      leaderboard: LeaderboardEntry[];
      recentMatches: MatchRecord[];
      serverNow: number;
    }
  | {
      type: 'profile_updated';
      countryCode: string;
      playerName: string;
    }
  | {
      type: 'stats_update';
      stats: GlobalStats;
      leaderboard: LeaderboardEntry[];
      recentMatches?: MatchRecord[];
    }
  | {
      type: 'recent_match';
      match: MatchRecord;
    }
  | {
      type: 'queue_joined';
      position: number;
      waitingCount: number;
      countryCode: string;
      message: string;
    }
  | {
      type: 'queue_left';
    }
  | {
      type: 'match_found';
      match: ActiveMatchSnapshot;
    }
  | {
      type: 'match_state';
      match: ActiveMatchSnapshot;
    }
  | {
      type: 'match_over';
      match: ActiveMatchSnapshot;
      record: MatchRecord | null;
    }
  | {
      type: 'error';
      message: string;
    }
  | {
      type: 'pong';
      serverNow: number;
    };

export type ClientMessage =
  | {
      type: 'set_profile';
      playerName?: string;
      timeZone?: string;
      browserLanguages?: string[];
    }
  | {
      type: 'find_match';
      roomCode?: string;
    }
  | {
      type: 'cancel_queue';
    }
  | {
      type: 'tap';
      matchId: string;
      seq?: number;
    }
  | {
      type: 'leave_match';
    }
  | {
      type: 'ping';
    };
