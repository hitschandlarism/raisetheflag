import { useEffect, useRef, useState } from 'react';
import { FlagSvg } from './FlagSvg';

export interface LanePlayer {
  name: string;
  countryCode: string;
  countryName: string;
  taps: number;
  tps: number;
  isWinner?: boolean;
  isEmpty?: boolean;
}

interface FlagpoleStageProps {
  leftPlayer: LanePlayer;
  rightPlayer: LanePlayer;
  targetTaps: number;
  mode: 'idle' | 'queued' | 'countdown' | 'racing' | 'finished' | 'solo';
  countdownSec: number | null;
  bannerText: string | null;
  subText: string | null;
  onHoistTap?: () => void;
  canTap: boolean;
}

const TRAVEL_PX = 280;

function PoleLane({
  player,
  targetTaps,
  side,
  isRacing,
  isFinished,
  accentColor,
}: {
  player: LanePlayer;
  targetTaps: number;
  side: 'you' | 'opponent';
  isRacing: boolean;
  isFinished: boolean;
  accentColor: string;
}) {
  const progress = Math.min(1, Math.max(0, player.taps / Math.max(1, targetTaps)));
  const percent = Math.round(progress * 100);
  const translateY = (1 - progress) * TRAVEL_PX;

  const prevTapsRef = useRef(player.taps);
  const [tugKey, setTugKey] = useState(0);

  useEffect(() => {
    if (player.taps > prevTapsRef.current) {
      setTugKey((k) => k + 1);
    }
    prevTapsRef.current = player.taps;
  }, [player.taps]);

  return (
    <div className="relative flex flex-col items-center justify-end flex-1 min-w-0 select-none">
      {/* Player label above pole */}
      <div className="w-full max-w-[220px] mb-3 px-2 text-center">
        <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#475569]">
          <span className="truncate max-w-[120px]">{side === 'you' ? 'You' : 'Opponent'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#0F172A] font-semibold">
            {player.isEmpty ? '—' : `${percent}%`}
          </span>
        </div>
        <div className="mt-0.5 flex items-center justify-center gap-1.5">
          {!player.isEmpty && (
            <FlagSvg code={player.countryCode} className="w-5 h-3.5 rounded-[2px]" title={player.countryName} />
          )}
          <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
            {player.isEmpty ? 'Waiting...' : player.countryName}
          </span>
        </div>
        <div className="text-[11px] font-mono tabular-nums text-[#64748B] truncate">
          {player.isEmpty
            ? 'Different country required'
            : `${player.name} · ${player.taps}/${targetTaps} · ${player.tps.toFixed(1)} taps/s`}
        </div>
      </div>

      {/* Flagpole track */}
      <div className="relative w-full max-w-[240px] h-[360px] flex justify-center">
        {/* Progress rail behind pole */}
        <div
          className="absolute bottom-6 left-1/2 -translate-x-1/2 w-[10px] rounded-full bg-white/60 border border-[#CBD5E1]/70 overflow-hidden"
          style={{ height: `${TRAVEL_PX + 20}px` }}
          aria-hidden="true"
        >
          <div
            className="absolute inset-x-0 bottom-0 h-full origin-bottom transition-transform duration-100 ease-out"
            style={{
              backgroundColor: accentColor,
              opacity: player.isEmpty ? 0.15 : 0.32,
              transform: `scaleY(${progress})`,
            }}
          />
        </div>

        {/* Steel flagpole */}
        <div
          className="relative z-10 w-[8px] rounded-t-full shadow-[2px_0_6px_rgba(15,23,42,0.18)]"
          style={{
            height: `${TRAVEL_PX + 74}px`,
            marginTop: '6px',
            background: 'linear-gradient(90deg, #94A3B8 0%, #E2E8F0 40%, #475569 100%)',
          }}
        >
          {/* Summit finial sphere */}
          <div
            className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full shadow-md"
            style={{
              background:
                player.isWinner
                  ? 'radial-gradient(circle at 35% 30%, #FDE68A, #D97706 60%, #92400E 100%)'
                  : 'radial-gradient(circle at 35% 30%, #F8FAFC, #CBD5E1 60%, #475569 100%)',
            }}
          />
          {player.isWinner && isFinished && (
            <div
              className="summit-ring pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 w-10 h-10 rounded-full border-2 border-[#D97706]"
              aria-hidden="true"
            />
          )}

          {/* Halyard rope */}
          <div
            className="absolute top-2 -right-[6px] w-[1.5px] bg-[#334155]/45"
            style={{ height: `${TRAVEL_PX + 54}px` }}
            aria-hidden="true"
          />
        </div>

        {/* Moving Flag Carriage */}
        {!player.isEmpty && (
          <div
            className="absolute z-20 left-[calc(50%+3px)] top-[22px] will-change-transform transition-transform duration-100 ease-out"
            style={{
              transform: `translate3d(0, ${translateY}px, 0)`,
            }}
          >
            <div key={tugKey} className={tugKey > 0 ? 'flag-tug' : ''}>
              {/* Hoist collar clamp */}
              <div className="relative flex items-start">
                <div className="w-[7px] h-[54px] -ml-[7px] rounded-l-xs bg-[#1E293B] shadow-sm shrink-0" />
                <div
                  className={
                    isRacing || player.tps > 0.5 ? 'flag-flutter-fast' : 'flag-flutter'
                  }
                >
                  <FlagSvg
                    code={player.countryCode}
                    className="w-[70px] h-[47px] sm:w-[108px] sm:h-[72px] rounded-[2px] shadow-[0_6px_16px_rgba(15,23,42,0.22)]"
                    title={player.countryName}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Stone plinth base */}
        <div
          className="absolute bottom-0 z-10 flex flex-col items-center"
          aria-hidden="true"
        >
          <div className="w-16 h-3 rounded-t-sm bg-[#94A3B8] border border-[#64748B]/40" />
          <div className="w-24 h-4 rounded-t-xs bg-[#E2E8F0] border border-[#CBD5E1] shadow-sm" />
        </div>
      </div>
    </div>
  );
}

export function FlagpoleStage({
  leftPlayer,
  rightPlayer,
  targetTaps,
  mode,
  countdownSec,
  bannerText,
  subText,
  onHoistTap,
  canTap,
}: FlagpoleStageProps) {
  const isRacing = mode === 'racing' || mode === 'solo';
  const isFinished = mode === 'finished';
  const leadDiff = leftPlayer.taps - rightPlayer.taps;

  const leadSummary =
    rightPlayer.isEmpty || mode === 'idle' || mode === 'queued'
      ? null
      : leadDiff === 0
        ? 'Neck and neck'
        : leadDiff > 0
          ? `You lead by +${leadDiff}`
          : `${rightPlayer.countryName} leads by +${Math.abs(leadDiff)}`;

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-[#DCE2E8] bg-[#E8EEF4] shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
      onPointerDown={(e) => {
        if (!canTap || !onHoistTap) return;
        if ((e.target as HTMLElement).closest('button, a, select, input')) return;
        onHoistTap();
      }}
    >
      {/* Sunlit Olympic plaza backdrop */}
      <img
        src="/src/assets/images/stadium_sky_plaza_1797852619913.jpg"
        alt="Sunlit international stadium terrace"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-bottom opacity-95"
      />
      {/* Gentle atmospheric scrim for razor-sharp text & pole legibility */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#F8FAFC]/65 via-[#F1F5F9]/30 to-[#E2E8F0]/55"
        aria-hidden="true"
      />

      {/* Top arena status bar inside stage */}
      <div className="relative z-10 flex items-center justify-between gap-4 px-5 py-3 border-b border-[#0F172A]/8 bg-white/70 backdrop-blur-[4px]">
        <div className="text-xs font-medium text-[#334155] truncate">
          {bannerText || 'First flag to the top wins'}
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#475569] whitespace-nowrap shrink-0">
          {leadSummary && (
            <span
              className={
                leadDiff > 0
                  ? 'text-[#047857] font-semibold'
                  : leadDiff < 0
                    ? 'text-[#B91C1C] font-semibold'
                    : 'text-[#334155] font-medium'
              }
            >
              {leadSummary}
            </span>
          )}
          <span>Target: {targetTaps} taps</span>
        </div>
      </div>

      {/* Main vertical pole stage */}
      <div className="relative z-10 px-4 sm:px-10 pt-5 pb-6">
        {/* Horizontal elevation marker lines */}
        <div
          className="pointer-events-none absolute inset-x-4 sm:inset-x-10 bottom-[48px] flex flex-col justify-between"
          style={{ height: `${TRAVEL_PX}px` }}
          aria-hidden="true"
        >
          {[100, 75, 50, 25].map((mark) => (
            <div key={mark} className="relative w-full border-t border-dashed border-[#0F172A]/12">
              <span className="absolute -top-2.5 left-0 text-[10px] font-mono tabular-nums text-[#475569]/80 bg-white/70 px-1 rounded-xs">
                {mark}%
              </span>
            </div>
          ))}
        </div>

        {/* Side-by-side dual flagpoles */}
        <div className="relative z-10 grid grid-cols-2 gap-4 sm:gap-12 items-end max-w-[680px] mx-auto">
          <PoleLane
            player={leftPlayer}
            targetTaps={targetTaps}
            side="you"
            isRacing={isRacing}
            isFinished={isFinished}
            accentColor="#C81E1E"
          />
          <PoleLane
            player={rightPlayer}
            targetTaps={targetTaps}
            side="opponent"
            isRacing={isRacing}
            isFinished={isFinished}
            accentColor="#1D4ED8"
          />
        </div>

        {/* Countdown center callout (only during 3-2-1 countdown) */}
        {mode === 'countdown' && countdownSec !== null && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="px-7 py-4 rounded-xl bg-white/92 border border-[#DCE2E8] shadow-[0_12px_32px_rgba(15,23,42,0.16)] text-center">
              <div className="font-display text-6xl font-extrabold tabular-nums text-[#0F172A] leading-none">
                {countdownSec > 0 ? countdownSec : 'GO!'}
              </div>
              <div className="mt-1 text-xs font-medium text-[#475569]">
                Get ready to raise your flag
              </div>
            </div>
          </div>
        )}

        {/* Quiet bottom context line */}
        {subText && (
          <div className="relative z-20 mt-3 text-center text-xs text-[#334155] font-medium">
            {subText}
          </div>
        )}
      </div>
    </div>
  );
}
