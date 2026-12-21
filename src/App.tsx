import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserRound, Volume2, VolumeX } from 'lucide-react';
import {
  MAX_TARGET_TAPS,
  MIN_TARGET_TAPS,
  getCountryName,
  type ActiveMatchSnapshot,
  type ClientMessage,
  type GlobalStats,
  type LeaderboardEntry,
  type MatchRecord,
  type ServerMessage,
} from '../shared/game';
import { FlagSvg } from './components/FlagSvg';
import {
  FlagpoleStage,
  type LanePlayer,
  type StageResultOverlay,
} from './components/FlagpoleStage';
import { LeaderboardSection } from './components/LeaderboardSection';
import { DownloadablesPage } from './components/DownloadablesPage';
import { gameAudio } from './lib/audio';

type ConnectionState = 'connecting' | 'connected' | 'reconnecting';
type QueueState = 'idle' | 'queued';

function getBrowserLanguages(): string[] {
  if (typeof navigator === 'undefined') return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return [...navigator.languages].slice(0, 8);
  }
  return navigator.language ? [navigator.language] : [];
}

function GameApp() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const clockOffsetRef = useRef(0);
  const lastCountdownBeepRef = useRef<number | null>(null);
  const soloStartRef = useRef<number | null>(null);
  const soloTimestampsRef = useRef<number[]>([]);
  const desiredQueueRef = useRef(false);
  const visitRecordedRef = useRef(false);

  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [countryCode, setCountryCode] = useState<string>('US');
  const [playerName, setPlayerName] = useState<string>('Player');
  const [muted, setMuted] = useState<boolean>(false);

  const [stats, setStats] = useState<GlobalStats>({
    totalOnline: 0,
    inQueue: 0,
    activeMatches: 0,
    totalMatchesRecorded: 0,
    totalVisits: 0,
    topCountry: null,
  });
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchRecord[]>([]);

  const [queueState, setQueueState] = useState<QueueState>('idle');
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<ActiveMatchSnapshot | null>(null);
  const [localMyTaps, setLocalMyTaps] = useState<number>(0);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [noticeText, setNoticeText] = useState<string | null>(null);

  // Solo warm-up state (clearly labeled as practice, never logged to 1v1 leaderboard).
  const [soloActive, setSoloActive] = useState<boolean>(false);
  const [soloTarget, setSoloTarget] = useState<number>(45);
  const [soloTaps, setSoloTaps] = useState<number>(0);
  const [soloTps, setSoloTps] = useState<number>(0);
  const [soloLastMs, setSoloLastMs] = useState<number | null>(null);

  const sendWs = useCallback((msg: ClientMessage) => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const connectWs = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      setConnState('connected');
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const browserLanguages = getBrowserLanguages();
      socket.send(
        JSON.stringify({
          type: 'set_profile',
          timeZone,
          browserLanguages,
        } satisfies ClientMessage),
      );
      if (desiredQueueRef.current) {
        socket.send(JSON.stringify({ type: 'find_match' } satisfies ClientMessage));
      }
    };

    socket.onmessage = (event) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'welcome': {
          clockOffsetRef.current = msg.serverNow - Date.now();
          setCountryCode(msg.countryCode);
          setPlayerName(msg.playerName);
          setStats(msg.stats);
          setLeaderboard(msg.leaderboard);
          setRecentMatches(msg.recentMatches);
          break;
        }
        case 'profile_updated': {
          setCountryCode(msg.countryCode);
          setPlayerName(msg.playerName);
          break;
        }
        case 'stats_update': {
          setStats(msg.stats);
          setLeaderboard(msg.leaderboard);
          if (msg.recentMatches) {
            setRecentMatches(msg.recentMatches);
          }
          break;
        }
        case 'recent_match': {
          setRecentMatches((prev) => {
            if (prev.some((m) => m.id === msg.match.id)) return prev;
            return [msg.match, ...prev].slice(0, 30);
          });
          break;
        }
        case 'queue_joined': {
          setQueueState('queued');
          setQueueMessage(msg.message);
          setSoloActive(false);
          setNoticeText(null);
          break;
        }
        case 'queue_left': {
          setQueueState('idle');
          setQueueMessage(null);
          desiredQueueRef.current = false;
          break;
        }
        case 'match_found': {
          clockOffsetRef.current = msg.match.serverNow - Date.now();
          desiredQueueRef.current = false;
          lastCountdownBeepRef.current = null;
          setQueueState('idle');
          setQueueMessage(null);
          setSoloActive(false);
          setActiveMatch(msg.match);
          setLocalMyTaps(msg.match.you.taps);
          setNoticeText(null);
          document.getElementById('arena')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
        case 'match_state': {
          clockOffsetRef.current = msg.match.serverNow - Date.now();
          setActiveMatch((prev) => {
            if (!prev || prev.matchId !== msg.match.matchId) {
              setLocalMyTaps(msg.match.you.taps);
              return msg.match;
            }
            setLocalMyTaps((curr) =>
              Math.max(
                msg.match.you.taps,
                prev.phase === 'racing' ? Math.min(curr, msg.match.you.taps + 2) : msg.match.you.taps,
              ),
            );
            return msg.match;
          });
          break;
        }
        case 'match_over': {
          clockOffsetRef.current = msg.match.serverNow - Date.now();
          setActiveMatch(msg.match);
          setLocalMyTaps(msg.match.you.taps);
          setCountdownSec(null);
          if (msg.match.winnerId === msg.match.you.id) {
            gameAudio.playVictory();
          } else if (msg.match.winnerId) {
            gameAudio.playDefeat();
          }
          break;
        }
        case 'error': {
          setNoticeText(msg.message);
          break;
        }
      }
    };

    socket.onclose = () => {
      setConnState('reconnecting');
      reconnectTimerRef.current = window.setTimeout(() => {
        connectWs();
      }, 1500);
    };

    socket.onerror = () => {
      socket.close();
    };
  }, []);

  useEffect(() => {
    connectWs();
    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connectWs]);

  // Increment persistent visit counter once per visit to the game page.
  useEffect(() => {
    if (visitRecordedRef.current) return;
    visitRecordedRef.current = true;
    fetch('/api/visit', { method: 'POST' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { totalVisits?: number } | null) => {
        if (data && typeof data.totalVisits === 'number') {
          setStats((prev) => ({
            ...prev,
            totalVisits: Math.max(prev.totalVisits, data.totalVisits as number),
          }));
        }
      })
      .catch(() => {
        // Ignore transient network errors; live stats will sync over WebSocket.
      });
  }, []);

  // Countdown tick clock synced with server timestamp.
  useEffect(() => {
    if (!activeMatch || activeMatch.phase !== 'countdown') {
      if (activeMatch?.phase !== 'countdown') setCountdownSec(null);
      return;
    }

    const tick = () => {
      const serverNow = Date.now() + clockOffsetRef.current;
      const remainingMs = activeMatch.startsAt - serverNow;
      const sec = Math.max(0, Math.ceil(remainingMs / 1000));
      setCountdownSec(sec);
      if (lastCountdownBeepRef.current !== sec && sec <= 3) {
        lastCountdownBeepRef.current = sec;
        gameAudio.playCountdownTick(sec === 0);
      }
    };

    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [activeMatch]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      gameAudio.setMuted(next);
      return next;
    });
  }, []);

  const handleFindMatch = useCallback(() => {
    setNoticeText(null);
    setSoloActive(false);
    setSoloLastMs(null);
    if (activeMatch?.phase === 'finished') {
      setActiveMatch(null);
    }
    desiredQueueRef.current = true;
    const ok = sendWs({ type: 'find_match' });
    if (!ok) {
      setNoticeText('Reconnecting to game server. Your match search will begin automatically.');
    }
    document.getElementById('arena')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activeMatch, sendWs]);

  const handleCancelQueue = useCallback(() => {
    desiredQueueRef.current = false;
    sendWs({ type: 'cancel_queue' });
    setQueueState('idle');
    setQueueMessage(null);
  }, [sendWs]);

  const handleLeaveMatch = useCallback(() => {
    sendWs({ type: 'leave_match' });
    setActiveMatch(null);
    setLocalMyTaps(0);
    setCountdownSec(null);
  }, [sendWs]);

  const handleStartSolo = useCallback(() => {
    if (queueState === 'queued') {
      handleCancelQueue();
    }
    const nextTarget =
      MIN_TARGET_TAPS + Math.floor(Math.random() * (MAX_TARGET_TAPS - MIN_TARGET_TAPS + 1));
    setActiveMatch(null);
    setSoloTarget(nextTarget);
    setSoloTaps(0);
    setSoloTps(0);
    setSoloLastMs(null);
    soloTimestampsRef.current = [];
    soloStartRef.current = performance.now();
    setSoloActive(true);
    setNoticeText(null);
  }, [queueState, handleCancelQueue]);

  const handleStopSolo = useCallback(() => {
    setSoloActive(false);
    setSoloTaps(0);
    setSoloTps(0);
    soloStartRef.current = null;
  }, []);

  const handleHoistTap = useCallback(() => {
    if (activeMatch && activeMatch.phase === 'racing') {
      setLocalMyTaps((prev) => {
        const next = Math.min(activeMatch.targetTaps, prev + 1);
        gameAudio.playHoistClick(next / activeMatch.targetTaps);
        return next;
      });
      sendWs({ type: 'tap', matchId: activeMatch.matchId });
      return;
    }

    if (soloActive) {
      const now = performance.now();
      soloTimestampsRef.current.push(now);
      const cutoff = now - 2000;
      while (soloTimestampsRef.current.length > 0 && soloTimestampsRef.current[0] < cutoff) {
        soloTimestampsRef.current.shift();
      }
      setSoloTps(Math.round((soloTimestampsRef.current.length / 2) * 10) / 10);

      setSoloTaps((prev) => {
        const next = Math.min(soloTarget, prev + 1);
        gameAudio.playHoistClick(next / soloTarget);
        if (next >= soloTarget && soloStartRef.current !== null) {
          const elapsed = Math.round(now - soloStartRef.current);
          setSoloLastMs(elapsed);
          setSoloActive(false);
          soloStartRef.current = null;
          gameAudio.playVictory();
        }
        return next;
      });
    }
  }, [activeMatch, soloActive, soloTarget, sendWs]);

  // Keyboard bindings: Space / ArrowUp / W (ignore key repeat so holding doesn't cheat).
  useEffect(() => {
    const canHoist = activeMatch?.phase === 'racing' || soloActive;
    if (!canHoist) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        handleHoistTap();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMatch, soloActive, handleHoistTap]);

  const stageMode = useMemo(() => {
    if (activeMatch) return activeMatch.phase;
    if (soloActive) return 'solo';
    if (queueState === 'queued') return 'queued';
    return 'idle';
  }, [activeMatch, soloActive, queueState]);

  const canTap = activeMatch?.phase === 'racing' || soloActive;

  const leftPlayer: LanePlayer = useMemo(() => {
    if (activeMatch) {
      return {
        name: activeMatch.you.name,
        countryCode: activeMatch.you.countryCode,
        countryName: activeMatch.you.countryName,
        taps: activeMatch.phase === 'racing' ? Math.max(activeMatch.you.taps, localMyTaps) : activeMatch.you.taps,
        tps: activeMatch.you.tps,
        isWinner: activeMatch.phase === 'finished' && activeMatch.winnerId === activeMatch.you.id,
      };
    }
    if (soloActive || soloLastMs !== null) {
      return {
        name: playerName || 'You',
        countryCode,
        countryName: getCountryName(countryCode),
        taps: soloActive ? soloTaps : soloLastMs !== null ? soloTarget : 0,
        tps: soloActive ? soloTps : 0,
        isWinner: !soloActive && soloLastMs !== null,
      };
    }
    return {
      name: playerName || 'You',
      countryCode,
      countryName: getCountryName(countryCode),
      taps: 0,
      tps: 0,
    };
  }, [activeMatch, localMyTaps, soloActive, soloLastMs, soloTaps, soloTarget, soloTps, playerName, countryCode]);

  const rightPlayer: LanePlayer = useMemo(() => {
    if (activeMatch) {
      return {
        name: activeMatch.opponent.name,
        countryCode: activeMatch.opponent.countryCode,
        countryName: activeMatch.opponent.countryName,
        taps: activeMatch.opponent.taps,
        tps: activeMatch.opponent.tps,
        isWinner: activeMatch.phase === 'finished' && activeMatch.winnerId === activeMatch.opponent.id,
        isBot: Boolean(activeMatch.opponent.isBot),
      };
    }
    return {
      name: soloActive || soloLastMs !== null ? 'Solo Practice' : 'Waiting...',
      countryCode: 'US',
      countryName: soloActive || soloLastMs !== null ? 'Practice Lane' : 'Cross-Country Rival',
      taps: 0,
      tps: 0,
      isEmpty: true,
    };
  }, [activeMatch, soloActive, soloLastMs]);

  const currentTarget = activeMatch?.targetTaps ?? (soloActive || soloLastMs !== null ? soloTarget : MAX_TARGET_TAPS);
  const hasFixedTarget = Boolean(activeMatch || soloActive || soloLastMs !== null);

  const bannerText = useMemo(() => {
    if (activeMatch) {
      if (activeMatch.phase === 'countdown' || activeMatch.phase === 'racing') {
        return `${activeMatch.you.countryName} vs ${activeMatch.opponent.countryName}`;
      }
      return null;
    }
    if (soloActive) return 'Solo warm-up';
    return null;
  }, [activeMatch, soloActive]);

  const resultOverlay: StageResultOverlay | null = useMemo(() => {
    if (activeMatch?.phase === 'finished') {
      const winnerIsYou = activeMatch.winnerId === activeMatch.you.id;
      const winnerCode = activeMatch.winnerCountryCode;
      const winnerName = winnerCode ? getCountryName(winnerCode) : null;
      const timeText = activeMatch.durationMs ? ` · ${(activeMatch.durationMs / 1000).toFixed(2)}s` : '';
      const scoreText = `${activeMatch.you.countryName} ${activeMatch.you.taps} – ${activeMatch.opponent.taps} ${activeMatch.opponent.countryName}${timeText}`;

      if (!winnerCode || !winnerName) {
        return {
          winnerCountryCode: null,
          winnerCountryName: null,
          headline: 'Match Ended',
          subline: scoreText,
        };
      }
      return {
        winnerCountryCode: winnerCode,
        winnerCountryName: winnerName,
        headline: winnerIsYou ? `${winnerName} Won!` : `${winnerName} Won`,
        subline: activeMatch.reason === 'disconnect' ? `Opponent disconnected · ${scoreText}` : scoreText,
      };
    }
    if (!soloActive && soloLastMs !== null) {
      return {
        winnerCountryCode: countryCode,
        winnerCountryName: getCountryName(countryCode),
        headline: 'Warm-Up Complete',
        subline: `${soloTarget} taps in ${(soloLastMs / 1000).toFixed(2)}s`,
        isSolo: true,
      };
    }
    return null;
  }, [activeMatch, soloActive, soloLastMs, soloTarget, countryCode]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8] text-[#0F172A]">
      {/* Compact 3-zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#DCE2E8]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-8">
          <a
            href="#arena"
            className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
          >
            Raise the Flag
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]" aria-label="Primary navigation">
            <a href="#arena" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Arena
            </a>
            <a href="#leaderboard" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Leaderboard
            </a>
            <a href="#matches" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Recent Matches
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="h-8.5 px-2.5 rounded-lg border border-[#DCE2E8] bg-white text-[#0F172A] flex items-center gap-1.5 shrink-0"
              title="Total visits"
              aria-label={`Total visits: ${stats.totalVisits.toLocaleString()}`}
            >
              <UserRound className="w-4 h-4 text-[#475569] shrink-0" aria-hidden="true" />
              <span className="font-mono tabular-nums text-xs sm:text-sm font-semibold">
                {stats.totalVisits.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              className="h-8.5 w-8.5 rounded-lg border border-[#DCE2E8] bg-white hover:bg-[#F8FAFC] text-[#334155] flex items-center justify-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            >
              {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-3 sm:px-6 py-2.5 sm:py-4 space-y-12">
        {/* Centered Arena Section — starts immediately above the fold */}
        <section id="arena" className="scroll-mt-16 space-y-2.5 sm:space-y-3 max-w-[920px] mx-auto w-full">
          <h1
            className="text-center font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Race another country to the top.
          </h1>

          {noticeText && (
            <div className="px-4 py-2 rounded-lg bg-[#FEF3C7] border border-[#F59E0B]/40 text-xs font-medium text-[#78350F] text-center">
              {noticeText}
            </div>
          )}

          {/* Dual Flagpole Stage with Centered Overlays & Integrated Raise Flag Dock */}
          <FlagpoleStage
            leftPlayer={leftPlayer}
            rightPlayer={rightPlayer}
            targetTaps={currentTarget}
            hasFixedTarget={hasFixedTarget}
            mode={stageMode}
            countdownSec={countdownSec}
            bannerText={bannerText}
            queueMessage={queueMessage}
            resultOverlay={resultOverlay}
            onHoistTap={handleHoistTap}
            onPlay1v1={handleFindMatch}
            onCancelQueue={handleCancelQueue}
            onLeaveMatch={handleLeaveMatch}
            onStopSolo={handleStopSolo}
            onStartSolo={handleStartSolo}
            canTap={canTap}
          />
        </section>

        {/* Live Country Leaderboard */}
        <LeaderboardSection entries={leaderboard} userCountryCode={countryCode} />

        {/* Recent Matches */}
        <section id="matches" className="scroll-mt-24">
          <div className="pb-5 border-b border-[#DCE2E8]">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A]">
              Recent Cross-Country Duels
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Every finished 1v1 race appears here immediately.
            </p>
          </div>

          <div className="mt-5 rounded-xl border border-[#DCE2E8] bg-white overflow-hidden">
            {recentMatches.length === 0 ? (
              <div className="py-10 px-6 text-center text-sm text-[#64748B]">
                No completed matches yet. Press Play 1v1 above to start the first race.
              </div>
            ) : (
              <div className="divide-y divide-[#EEF2F6]">
                {recentMatches.slice(0, 12).map((m) => (
                  <div
                    key={m.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex items-center gap-2 font-medium text-[#0F172A]">
                        <FlagSvg code={m.p1Code} className="w-6 h-4 rounded-[2px]" title={getCountryName(m.p1Code)} />
                        <span className={m.winnerCode === m.p1Code ? 'font-bold' : 'text-[#475569]'}>
                          {getCountryName(m.p1Code)}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-[#64748B]">{m.p1Taps}</span>
                      </span>
                      <span className="text-xs text-[#94A3B8]">vs</span>
                      <span className="inline-flex items-center gap-2 font-medium text-[#0F172A]">
                        <FlagSvg code={m.p2Code} className="w-6 h-4 rounded-[2px]" title={getCountryName(m.p2Code)} />
                        <span className={m.winnerCode === m.p2Code ? 'font-bold' : 'text-[#475569]'}>
                          {getCountryName(m.p2Code)}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-[#64748B]">{m.p2Taps}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                      <span className="font-sans font-semibold text-[#047857]">
                        {getCountryName(m.winnerCode)} won
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{(m.durationMs / 1000).toFixed(2)}s</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(m.timestamp).toLocaleTimeString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Bottom Global Status Strip */}
        <section
          aria-label="Global totals"
          className="rounded-xl border border-[#DCE2E8] bg-white px-6 py-5 flex flex-wrap items-center justify-between gap-6"
        >
          <div>
            <div className="text-xs text-[#64748B]">Leading Country</div>
            <div className="mt-0.5 font-display text-2xl font-bold text-[#0F172A] flex items-center gap-2">
              {stats.topCountry ? (
                <>
                  <FlagSvg code={stats.topCountry.code} className="w-6 h-4 rounded-[2px]" title={stats.topCountry.name} />
                  <span>{stats.topCountry.name}</span>
                  <span className="font-mono tabular-nums text-sm font-medium text-[#64748B]">
                    ({stats.topCountry.rating.toFixed(1)} score · {stats.topCountry.winRate.toFixed(1)}%)
                  </span>
                </>
              ) : (
                <span className="text-[#64748B] font-normal text-lg">None yet</span>
              )}
            </div>
          </div>

          <div>
            <div className="text-xs text-[#64748B]">Matches Recorded</div>
            <div className="mt-0.5 font-mono tabular-nums text-2xl font-semibold text-[#0F172A]">
              {stats.totalMatchesRecorded.toLocaleString()}
            </div>
          </div>

          <div>
            <div className="text-xs text-[#64748B]">Players Online</div>
            <div className="mt-0.5 font-mono tabular-nums text-2xl font-semibold text-[#0F172A] flex items-center gap-2">
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  connState === 'connected' ? 'bg-[#047857]' : 'bg-[#D97706]'
                }`}
                aria-hidden="true"
              />
              <span>{stats.totalOnline.toLocaleString()}</span>
              <span className="sr-only">({connState})</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="mt-10 border-t border-[#DCE2E8] bg-white">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#64748B]">
          <span>Raise the Flag · Real-time cross-country 1v1 game</span>
          <div className="flex items-center gap-5">
            <a href="#arena" className="hover:text-[#0F172A] transition-colors">
              Arena
            </a>
            <a href="#leaderboard" className="hover:text-[#0F172A] transition-colors">
              Leaderboard
            </a>
            <a href="#matches" className="hover:text-[#0F172A] transition-colors">
              Recent Matches
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function isDownloadablesRoute(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '');
  return normalized === '/downloadables';
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (isDownloadablesRoute(pathname)) {
    return (
      <DownloadablesPage
        onBackToGame={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  return <GameApp />;
}
