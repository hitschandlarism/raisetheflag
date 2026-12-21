import { useMemo, useState } from 'react';
import { Crown } from 'lucide-react';
import {
  compareLeaderboardByRating,
  computeWilsonRating,
  type LeaderboardEntry,
} from '../../shared/game';
import { FlagSvg } from './FlagSvg';

type SortKey = 'rating' | 'winRate' | 'wins' | 'totalTaps';

interface LeaderboardSectionProps {
  entries: LeaderboardEntry[];
  userCountryCode: string;
}

export function LeaderboardSection({
  entries,
  userCountryCode,
}: LeaderboardSectionProps) {
  const [sortBy, setSortBy] = useState<SortKey>('rating');

  const sortedEntries = useMemo(() => {
    const copy = [...entries];
    copy.sort((a, b) => {
      if (sortBy === 'rating') {
        return compareLeaderboardByRating(a, b);
      }
      if (sortBy === 'winRate') {
        const aPlayed = a.matches > 0;
        const bPlayed = b.matches > 0;
        if (aPlayed !== bPlayed) return aPlayed ? -1 : 1;
        if (aPlayed && bPlayed) {
          const aRate = a.wins / a.matches;
          const bRate = b.wins / b.matches;
          if (bRate !== aRate) return bRate - aRate;
        }
      } else if (sortBy === 'totalTaps') {
        if (b.totalTaps !== a.totalTaps) return b.totalTaps - a.totalTaps;
      } else if (sortBy === 'wins') {
        if (b.wins !== a.wins) return b.wins - a.wins;
      }
      return compareLeaderboardByRating(a, b);
    });
    return copy.map((entry, idx) => ({
      ...entry,
      displayRating:
        typeof entry.rating === 'number'
          ? entry.rating
          : Math.round(computeWilsonRating(entry.wins, entry.matches) * 10) / 10,
      displayRank: idx + 1,
    }));
  }, [entries, sortBy]);

  const topCountry = useMemo(() => {
    const byRating = [...entries].sort(compareLeaderboardByRating);
    const leader = byRating.find((e) => e.wins > 0) ?? null;
    if (!leader) return null;
    return {
      ...leader,
      rating:
        typeof leader.rating === 'number'
          ? leader.rating
          : Math.round(computeWilsonRating(leader.wins, leader.matches) * 10) / 10,
    };
  }, [entries]);

  return (
    <section id="leaderboard" className="scroll-mt-24">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DCE2E8]">
        <div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A]">
            Country Leaderboard
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Balanced score combining win rate and matches played
          </p>
        </div>

        {/* Interactive segmented sort control */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E9EEF3] self-start sm:self-auto"
          role="group"
          aria-label="Sort leaderboard"
        >
          {(
            [
              { key: 'rating', label: 'Score' },
              { key: 'winRate', label: 'Win Rate' },
              { key: 'wins', label: 'Wins' },
              { key: 'totalTaps', label: 'Taps' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSortBy(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8] ${
                sortBy === tab.key
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top Country Spotlight */}
      {topCountry && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 px-5 py-4 rounded-xl bg-white border border-[#DCE2E8]">
          <div className="flex items-center gap-3.5 min-w-0">
            <Crown className="w-5 h-5 text-[#B45309] shrink-0" aria-hidden="true" />
            <FlagSvg code={topCountry.code} className="w-9 h-6 rounded-[2px]" title={topCountry.name} />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#92400E]">Current Leading Country</div>
              <div className="font-display text-2xl font-bold text-[#0F172A] leading-tight truncate">
                {topCountry.name}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-6 font-mono tabular-nums text-sm">
            <div>
              <span className="block text-[11px] font-sans text-[#64748B]">Score</span>
              <span className="font-semibold text-[#047857]">{topCountry.rating.toFixed(1)}</span>
            </div>
            <div>
              <span className="block text-[11px] font-sans text-[#64748B]">Win Rate</span>
              <span className="font-semibold text-[#0F172A]">{topCountry.winRate.toFixed(1)}%</span>
            </div>
            <div>
              <span className="block text-[11px] font-sans text-[#64748B]">Record</span>
              <span className="font-semibold text-[#0F172A]">
                {topCountry.wins}W–{topCountry.losses}L
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-sans text-[#64748B]">Total Taps</span>
              <span className="font-semibold text-[#0F172A]">{topCountry.totalTaps.toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="mt-5 overflow-x-auto rounded-xl border border-[#DCE2E8] bg-white">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="border-b border-[#DCE2E8] bg-[#F8FAFC] text-xs font-medium text-[#475569]">
              <th className="py-3 pl-5 pr-3 w-16">Rank</th>
              <th className="py-3 px-3">Country</th>
              <th className="py-3 px-3 text-right">Score</th>
              <th className="py-3 px-3 text-right">Win Rate</th>
              <th className="py-3 px-3 text-right">Wins</th>
              <th className="py-3 px-3 text-right">Losses</th>
              <th className="py-3 pl-3 pr-5 text-right">Total Taps</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6] text-sm">
            {sortedEntries.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-[#64748B]">
                  No players recorded yet. Start a 1v1 match to place your country on the board.
                </td>
              </tr>
            ) : (
              sortedEntries.map((row) => {
                const isUser = row.code === userCountryCode;
                const isLeader = topCountry?.code === row.code;
                return (
                  <tr
                    key={row.code}
                    className={`transition-colors ${
                      isUser ? 'bg-[#EFF6FF]/65' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <td className="py-3.5 pl-5 pr-3 font-mono tabular-nums text-[#475569] font-medium">
                      #{row.displayRank}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <FlagSvg code={row.code} className="w-7 h-[19px] rounded-[2px]" title={row.name} />
                        <span className="font-semibold text-[#0F172A] truncate">{row.name}</span>
                        {isLeader && (
                          <span className="text-xs font-medium text-[#92400E] whitespace-nowrap">
                            · Top
                          </span>
                        )}
                        {isUser && (
                          <span className="text-xs font-medium text-[#1D4ED8] whitespace-nowrap">
                            · Your country
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono tabular-nums ${
                        sortBy === 'rating' ? 'font-semibold text-[#047857]' : 'text-[#334155]'
                      }`}
                    >
                      {row.matches > 0 ? row.displayRating.toFixed(1) : '—'}
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono tabular-nums ${
                        sortBy === 'winRate' ? 'font-semibold text-[#0F172A]' : 'text-[#334155]'
                      }`}
                    >
                      {row.matches > 0 ? `${row.winRate.toFixed(1)}%` : '—'}
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono tabular-nums ${
                        sortBy === 'wins' ? 'font-semibold text-[#0F172A]' : 'text-[#334155]'
                      }`}
                    >
                      {row.wins}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#475569]">
                      {row.losses}
                    </td>
                    <td
                      className={`py-3.5 pl-3 pr-5 text-right font-mono tabular-nums ${
                        sortBy === 'totalTaps' ? 'font-semibold text-[#0F172A]' : 'text-[#334155]'
                      }`}
                    >
                      {row.totalTaps.toLocaleString()}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
