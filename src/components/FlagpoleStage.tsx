import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { FlagSvg } from './FlagSvg';

export interface LanePlayer {
  name: string;
  countryCode: string;
  countryName: string;
  taps: number;
  tps: number;
  isWinner?: boolean;
  isEmpty?: boolean;
  isBot?: boolean;
}

export interface StageResultOverlay {
  winnerCountryCode: string | null;
  winnerCountryName: string | null;
  headline: string;
  subline: string;
  isSolo?: boolean;
}

interface FlagpoleStageProps {
  leftPlayer: LanePlayer;
  rightPlayer: LanePlayer;
  targetTaps: number;
  hasFixedTarget: boolean;
  mode: 'idle' | 'queued' | 'countdown' | 'racing' | 'finished' | 'solo';
  countdownSec: number | null;
  bannerText: string | null;
  queueMessage: string | null;
  resultOverlay: StageResultOverlay | null;
  onHoistTap?: () => void;
  onPlay1v1: () => void;
  onCancelQueue: () => void;
  onLeaveMatch: () => void;
  onStopSolo: () => void;
  onStartSolo: () => void;
  canTap: boolean;
}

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
      {/* Compact player label above pole */}
      <div className="w-full max-w-[220px] mb-1.5 sm:mb-2 px-1 text-center">
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#475569]">
          <span className="truncate max-w-[120px]">
            {side === 'you' ? 'You' : player.isBot ? 'Computer' : 'Opponent'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#0F172A] font-semibold">
            {player.isEmpty ? '—' : `${percent}%`}
          </span>
        </div>
        <div className="flex items-center justify-center gap-1.5">
          {!player.isEmpty && (
            <FlagSvg code={player.countryCode} className="w-5 h-3.5 rounded-[2px]" title={player.countryName} />
          )}
          <span className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[#0F172A] leading-tight truncate">
            {player.isEmpty ? 'Waiting...' : player.countryName}
          </span>
        </div>
        <div className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[#64748B] truncate">
          {player.isEmpty
            ? 'Different country'
            : `${player.taps}/${targetTaps} · ${player.tps.toFixed(1)}/s`}
        </div>
      </div>

      {/* Responsive flagpole track (fits cleanly on mobile without scrolling) */}
      <div className="relative w-full max-w-[240px] h-[235px] sm:h-[310px] flex justify-center">
        {/* Progress rail behind pole */}
        <div
          className="absolute top-3 bottom-6 left-1/2 -translate-x-1/2 w-[10px] rounded-full bg-white/60 border border-[#CBD5E1]/70 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="absolute inset-x-0 bottom-0 h-full origin-bottom transition-transform duration-100 ease-out"
            style={{
              backgroundColor: accentColor,
              opacity: player.isEmpty ? 0.15 : 0.34,
              transform: `scaleY(${progress})`,
            }}
          />
        </div>

        {/* Steel flagpole */}
        <div
          className="relative z-10 w-[8px] h-[calc(100%-22px)] mt-2 rounded-t-full shadow-[2px_0_6px_rgba(15,23,42,0.18)]"
          style={{
            background: 'linear-gradient(90deg, #94A3B8 0%, #E2E8F0 40%, #475569 100%)',
          }}
        >
          {/* Summit finial sphere */}
          <div
            className="absolute -top-3 left-1/2 -translate-x-1/2 w-4.5 h-4.5 rounded-full shadow-md"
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
            className="absolute top-2 bottom-4 -right-[6px] w-[1.5px] bg-[#334155]/45"
            aria-hidden="true"
          />
        </div>

        {/* GPU-composited Moving Flag Carriage (responsive travel range) */}
        {!player.isEmpty && (
          <div
            className="pointer-events-none absolute z-20 left-[calc(50%+3px)] top-3 bottom-[68px] sm:bottom-[92px] will-change-transform transition-transform duration-100 ease-out"
            style={{
              transform: `translate3d(0, ${(1 - progress) * 100}%, 0)`,
            }}
          >
            <div key={tugKey} className={tugKey > 0 ? 'flag-tug' : ''}>
              <div className="relative flex items-start">
                <div className="w-[6px] h-[44px] sm:h-[58px] -ml-[6px] rounded-l-xs bg-[#1E293B] shadow-sm shrink-0" />
                <div
                  className={
                    isRacing || player.tps > 0.5 ? 'flag-flutter-fast' : 'flag-flutter'
                  }
                >
                  <FlagSvg
                    code={player.countryCode}
                    className="w-[66px] h-[44px] sm:w-[104px] sm:h-[69px] rounded-[2px] shadow-[0_6px_16px_rgba(15,23,42,0.22)]"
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
          <div className="w-14 h-2.5 rounded-t-sm bg-[#94A3B8] border border-[#64748B]/40" />
          <div className="w-22 h-3.5 rounded-t-xs bg-[#E2E8F0] border border-[#CBD5E1] shadow-sm" />
        </div>
      </div>
    </div>
  );
}

export function FlagpoleStage({
  leftPlayer,
  rightPlayer,
  targetTaps,
  hasFixedTarget,
  mode,
  countdownSec,
  bannerText,
  queueMessage,
  resultOverlay,
  onHoistTap,
  onPlay1v1,
  onCancelQueue,
  onLeaveMatch,
  onStopSolo,
  onStartSolo,
  canTap,
}: FlagpoleStageProps) {
  const isRacing = mode === 'racing' || mode === 'solo';
  const isFinished = mode === 'finished';
  const leadDiff = leftPlayer.taps - rightPlayer.taps;

  const leadSummary =
    rightPlayer.isEmpty || mode === 'idle' || mode === 'queued'
      ? null
      : leadDiff === 0
        ? 'Tied'
        : leadDiff > 0
          ? `+${leadDiff} ahead`
          : `${Math.abs(leadDiff)} behind`;

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-[#DCE2E8] bg-[#E8EEF4] shadow-[0_1px_3px_rgba(15,23,42,0.06)]"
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
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#F8FAFC]/70 via-[#F1F5F9]/30 to-[#E2E8F0]/55"
        aria-hidden="true"
      />

      {/* Compact scoreboard bar with prominent Target */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 sm:px-5 py-2.5 border-b border-[#0F172A]/10 bg-white/85 backdrop-blur-[6px]">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-[#475569]">
            Target
          </span>
          <span className="font-display text-2xl sm:text-3xl font-extrabold leading-none tabular-nums text-[#0F172A] whitespace-nowrap">
            {hasFixedTarget ? `${targetTaps} taps` : '35–60 taps'}
          </span>
          <span className="hidden sm:inline text-xs text-[#64748B] truncate">
            {hasFixedTarget ? 'First to the top wins' : 'Random each match'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-medium text-[#334155] whitespace-nowrap shrink-0">
          {leadSummary && (
            <span
              className={`font-mono tabular-nums font-semibold ${
                leadDiff > 0
                  ? 'text-[#047857]'
                  : leadDiff < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#334155]'
              }`}
            >
              {leadSummary}
            </span>
          )}
          {bannerText && (
            <span className="truncate max-w-[210px] sm:max-w-[280px] text-[#334155]">
              {bannerText}
            </span>
          )}
        </div>
      </div>

      {/* Main vertical pole stage */}
      <div className="relative z-10 px-3 sm:px-10 pt-3 sm:pt-4 pb-3 sm:pb-4">
        {/* Responsive horizontal elevation markers */}
        <div
          className="pointer-events-none absolute inset-x-3 sm:inset-x-10 top-[68px] sm:top-[84px] bottom-[38px] sm:bottom-[42px] flex flex-col justify-between"
          aria-hidden="true"
        >
          {[100, 75, 50, 25].map((mark) => (
            <div key={mark} className="relative w-full border-t border-dashed border-[#0F172A]/12">
              <span className="absolute -top-2.5 left-0 text-[10px] font-mono tabular-nums text-[#475569]/80 bg-white/75 px-1 rounded-xs">
                {mark}%
              </span>
            </div>
          ))}
        </div>

        {/* Side-by-side dual flagpoles */}
        <div className="relative z-10 grid grid-cols-2 gap-3 sm:gap-12 items-end max-w-[680px] mx-auto">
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

        {/* Centered Play 1v1 Overlay (Idle) */}
        {mode === 'idle' && !resultOverlay && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
            <div className="flex flex-col items-center gap-2.5 px-7 py-5 rounded-2xl bg-white/90 backdrop-blur-md border border-[#DCE2E8] shadow-[0_14px_40px_rgba(15,23,42,0.14)] text-center">
              <button
                type="button"
                onClick={onPlay1v1}
                className="min-w-[205px] h-13 px-9 rounded-xl bg-[#C81E1E] hover:bg-[#B01818] active:scale-[0.985] text-white font-display text-3xl font-extrabold tracking-wide shadow-[0_6px_18px_rgba(200,30,30,0.3)] transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
              >
                Play 1v1
              </button>
              <button
                type="button"
                onClick={onStartSolo}
                className="text-xs font-medium text-[#475569] hover:text-[#0F172A] underline underline-offset-4 transition-colors cursor-pointer"
              >
                Warm-Up Solo
              </button>
            </div>
          </div>
        )}

        {/* Centered Searching Overlay (Queued) */}
        {mode === 'queued' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
            <div className="flex flex-col items-center gap-2.5 px-7 py-5 rounded-2xl bg-white/92 backdrop-blur-md border border-[#DCE2E8] shadow-[0_14px_40px_rgba(15,23,42,0.14)] text-center max-w-sm">
              <div className="font-display text-2xl font-bold text-[#0F172A]">
                Finding your opponent
              </div>
              <p className="text-xs text-[#475569]">
                {queueMessage || 'Matching you with another country...'}
              </p>
              <button
                type="button"
                onClick={onCancelQueue}
                className="mt-1 h-10 px-6 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-sm font-semibold text-[#0F172A] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Centered Countdown Overlay */}
        {mode === 'countdown' && countdownSec !== null && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
            <div className="px-8 py-4 rounded-2xl bg-white/94 backdrop-blur-md border border-[#DCE2E8] shadow-[0_14px_38px_rgba(15,23,42,0.18)] text-center">
              <div className="text-xs font-semibold text-[#475569]">
                Target: <span className="font-mono tabular-nums text-[#0F172A] font-bold">{targetTaps} taps</span>
              </div>
              <div className="mt-0.5 font-display text-7xl font-extrabold tabular-nums text-[#0F172A] leading-none">
                {countdownSec > 0 ? countdownSec : 'GO!'}
              </div>
              <button
                type="button"
                onClick={onLeaveMatch}
                className="mt-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] underline underline-offset-2 cursor-pointer"
              >
                Leave match
              </button>
            </div>
          </div>
        )}

        {/* Centered Result + Play 1v1 Overlay */}
        {resultOverlay && (mode === 'finished' || mode === 'idle') && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
            <div className="flex flex-col items-center gap-2.5 px-7 py-5 rounded-2xl bg-white/94 backdrop-blur-md border border-[#DCE2E8] shadow-[0_16px_44px_rgba(15,23,42,0.18)] text-center max-w-sm w-full">
              {resultOverlay.winnerCountryCode && (
                <FlagSvg
                  code={resultOverlay.winnerCountryCode}
                  className="w-13 h-8.5 rounded-[3px] shadow-sm"
                  title={resultOverlay.winnerCountryName || resultOverlay.winnerCountryCode}
                />
              )}
              <div>
                <div className="font-display text-3xl font-extrabold text-[#0F172A] leading-tight">
                  {resultOverlay.headline}
                </div>
                <div className="mt-0.5 text-xs font-mono tabular-nums text-[#475569]">
                  {resultOverlay.subline}
                </div>
              </div>
              <button
                type="button"
                onClick={onPlay1v1}
                className="mt-1 min-w-[200px] h-12 px-8 rounded-xl bg-[#C81E1E] hover:bg-[#B01818] active:scale-[0.985] text-white font-display text-2xl font-extrabold tracking-wide shadow-[0_6px_18px_rgba(200,30,30,0.28)] transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
              >
                Play 1v1
              </button>
              <button
                type="button"
                onClick={onStartSolo}
                className="text-xs font-medium text-[#475569] hover:text-[#0F172A] underline underline-offset-4 transition-colors cursor-pointer"
              >
                {resultOverlay.isSolo ? 'Practice Again' : 'Warm-Up Solo'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Integrated Raise Flag Tap Dock inside the game card (zero scrolling on mobile!) */}
      {canTap && (
        <div className="relative z-20 px-3 sm:px-5 py-3 bg-white/95 backdrop-blur-sm border-t border-[#DCE2E8]">
          <div className="flex items-center gap-3 max-w-[680px] mx-auto">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onHoistTap?.();
              }}
              className="flex-1 min-h-[68px] sm:min-h-[72px] rounded-xl bg-[#C81E1E] hover:bg-[#B01818] active:scale-[0.98] text-white font-display text-3xl sm:text-4xl font-extrabold tracking-wide shadow-[0_4px_12px_rgba(200,30,30,0.28)] transition-transform duration-75 flex items-center justify-center gap-2.5 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
            >
              <ArrowUp className="w-7 h-7 stroke-[2.75]" aria-hidden="true" />
              <span>Raise Flag</span>
            </button>

            <div className="flex flex-col items-end justify-center shrink-0 min-w-[78px] sm:min-w-[116px]">
              <div className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#0F172A]">
                {leftPlayer.taps}/{targetTaps}
              </div>
              <div className="hidden sm:block text-[11px] text-[#64748B]">Space / ↑</div>
              <button
                type="button"
                onClick={mode === 'solo' ? onStopSolo : onLeaveMatch}
                className="mt-0.5 text-[11px] font-medium text-[#64748B] hover:text-[#0F172A] underline underline-offset-2 cursor-pointer"
              >
                {mode === 'solo' ? 'Exit' : 'Forfeit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
