import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Check, Copy, Volume2, VolumeX } from 'lucide-react';
import {
  COUNTRIES,
  TAPS_TO_WIN,
  getCountryName,
  type ActiveMatchSnapshot,
  type ClientMessage,
  type GlobalStats,
  type LeaderboardEntry,
  type MatchRecord,
  type ServerMessage,
} from '../shared/game';
import { FlagSvg } from './components/FlagSvg';
import { FlagpoleStage, type LanePlayer } from './components/FlagpoleStage';
import { LeaderboardSection } from './components/LeaderboardSection';
import { DownloadablesPage } from './components/DownloadablesPage';
import { gameAudio } from './lib/audio';

type ConnectionState = 'connecting' | 'connected' | 'reconnecting';
type QueueState = 'idle' | 'queued';

function getInitialRoomFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room') || '';
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
}

function GameApp() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const clockOffsetRef = useRef(0);
  const lastCountdownBeepRef = useRef<number | null>(null);
  const soloStartRef = useRef<number | null>(null);
  const soloTimestampsRef = useRef<number[]>([]);
  const desiredQueueRef = useRef(false);
  const roomCodeRef = useRef('');

  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [countryCode, setCountryCode] = useState<string>('US');
  const [detectedSource, setDetectedSource] = useState<'header' | 'language' | 'timezone' | 'default'>('default');
  const [playerName, setPlayerName] = useState<string>('Player');
  const [roomCode, setRoomCode] = useState<string>(() => getInitialRoomFromUrl());
  const [muted, setMuted] = useState<boolean>(false);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  const [stats, setStats] = useState<GlobalStats>({
    totalOnline: 0,
    inQueue: 0,
    activeMatches: 0,
    totalMatchesRecorded: 0,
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
  const [soloTaps, setSoloTaps] = useState<number>(0);
  const [soloTps, setSoloTps] = useState<number>(0);
  const [soloBestMs, setSoloBestMs] = useState<number | null>(() => {
    try {
      const saved = window.localStorage.getItem('rtf_solo_best_ms');
      return saved ? Number.parseInt(saved, 10) : null;
    } catch {
      return null;
    }
  });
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
      let savedCountry: string | undefined;
      let savedName: string | undefined;
      try {
        savedCountry = window.localStorage.getItem('rtf_country') || undefined;
        savedName = window.localStorage.getItem('rtf_name') || undefined;
      } catch {
        // Ignore storage errors.
      }
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      socket.send(
        JSON.stringify({
          type: 'set_profile',
          countryCode: savedCountry,
          playerName: savedName,
          timeZone,
        } satisfies ClientMessage),
      );
      if (desiredQueueRef.current) {
        socket.send(
          JSON.stringify({
            type: 'find_match',
            roomCode: roomCodeRef.current.trim() || undefined,
          } satisfies ClientMessage),
        );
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
          let savedCountry: string | null = null;
          let savedName: string | null = null;
          try {
            savedCountry = window.localStorage.getItem('rtf_country');
            savedName = window.localStorage.getItem('rtf_name');
          } catch {
            // Ignore storage errors.
          }
          setCountryCode(savedCountry || msg.countryCode);
          setDetectedSource(msg.detectedSource);
          setPlayerName(savedName || msg.playerName);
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
            // Reconcile optimistic taps with authoritative server count.
            setLocalMyTaps((curr) => Math.max(msg.match.you.taps, prev.phase === 'racing' ? Math.min(curr, msg.match.you.taps + 2) : msg.match.you.taps));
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

  const handleCountryChange = useCallback(
    (nextCode: string) => {
      setCountryCode(nextCode);
      try {
        window.localStorage.setItem('rtf_country', nextCode);
      } catch {
        // Ignore storage errors.
      }
      sendWs({ type: 'set_profile', countryCode: nextCode });
      if (queueState === 'queued') {
        setQueueMessage(`Searching for a live opponent outside ${getCountryName(nextCode)}...`);
      }
    },
    [sendWs, queueState],
  );

  const handleNameChange = useCallback(
    (val: string) => {
      const next = val.slice(0, 18);
      setPlayerName(next);
      try {
        window.localStorage.setItem('rtf_name', next);
      } catch {
        // Ignore storage errors.
      }
    },
    [],
  );

  const handleNameBlur = useCallback(() => {
    sendWs({ type: 'set_profile', playerName: playerName.trim() || 'Player' });
  }, [playerName, sendWs]);

  const handleFindMatch = useCallback(() => {
    setNoticeText(null);
    setSoloActive(false);
    if (activeMatch?.phase === 'finished') {
      setActiveMatch(null);
    }
    sendWs({ type: 'set_profile', countryCode, playerName: playerName.trim() || 'Player' });
    desiredQueueRef.current = true;
    const ok = sendWs({
      type: 'find_match',
      roomCode: roomCode.trim() || undefined,
    });
    if (!ok) {
      setNoticeText('Reconnecting to game server. Your match search will begin automatically.');
    }
    document.getElementById('arena')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activeMatch, countryCode, playerName, roomCode, sendWs]);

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
    setActiveMatch(null);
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
        const next = Math.min(TAPS_TO_WIN, prev + 1);
        gameAudio.playHoistClick(next / TAPS_TO_WIN);
        if (next >= TAPS_TO_WIN && soloStartRef.current !== null) {
          const elapsed = Math.round(now - soloStartRef.current);
          setSoloLastMs(elapsed);
          setSoloActive(false);
          soloStartRef.current = null;
          gameAudio.playVictory();
          setSoloBestMs((curr) => {
            if (curr === null || elapsed < curr) {
              try {
                window.localStorage.setItem('rtf_solo_best_ms', String(elapsed));
              } catch {
                // Ignore storage errors.
              }
              return elapsed;
            }
            return curr;
          });
        }
        return next;
      });
    }
  }, [activeMatch, soloActive, sendWs]);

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

  const handleCopyInvite = useCallback(() => {
    const code = roomCode.trim() || `C-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    if (!roomCode.trim()) setRoomCode(code);
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    }
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }, [roomCode]);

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
        taps: soloActive ? soloTaps : soloLastMs !== null ? TAPS_TO_WIN : 0,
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
  }, [activeMatch, localMyTaps, soloActive, soloLastMs, soloTaps, soloTps, playerName, countryCode]);

  const rightPlayer: LanePlayer = useMemo(() => {
    if (activeMatch) {
      return {
        name: activeMatch.opponent.name,
        countryCode: activeMatch.opponent.countryCode,
        countryName: activeMatch.opponent.countryName,
        taps: activeMatch.opponent.taps,
        tps: activeMatch.opponent.tps,
        isWinner: activeMatch.phase === 'finished' && activeMatch.winnerId === activeMatch.opponent.id,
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

  const bannerText = useMemo(() => {
    if (activeMatch) {
      if (activeMatch.phase === 'countdown') {
        return `${activeMatch.you.countryName} vs ${activeMatch.opponent.countryName} · Starting soon`;
      }
      if (activeMatch.phase === 'racing') {
        return `Live 1v1 · ${activeMatch.you.countryName} vs ${activeMatch.opponent.countryName}`;
      }
      const won = activeMatch.winnerId === activeMatch.you.id;
      if (!activeMatch.winnerId) return 'Match ended with no winner recorded';
      if (won) return `Victory! ${activeMatch.you.countryName} raised the flag first`;
      return `${activeMatch.opponent.countryName} reached the summit first`;
    }
    if (soloActive) return 'Solo warm-up sprint (not saved to 1v1 leaderboard)';
    if (soloLastMs !== null) {
      return `Solo warm-up finished in ${(soloLastMs / 1000).toFixed(2)}s${soloBestMs ? ` · Best ${(soloBestMs / 1000).toFixed(2)}s` : ''}`;
    }
    if (queueState === 'queued') {
      return queueMessage || 'Searching for a live opponent from another country...';
    }
    return 'Cross-country 1v1 flag-raising race';
  }, [activeMatch, soloActive, soloLastMs, soloBestMs, queueState, queueMessage]);

  const stageSubText = useMemo(() => {
    if (activeMatch?.phase === 'racing') {
      return 'Press the Raise Flag button below, tap the sky arena, or press Space repeatedly.';
    }
    if (soloActive) {
      return 'Practice your hoist speed with Space, Up Arrow, or tapping the button.';
    }
    if (activeMatch?.phase === 'finished' && activeMatch.durationMs) {
      const reasonText =
        activeMatch.reason === 'disconnect' ? 'Opponent disconnected' : `Race time ${(activeMatch.durationMs / 1000).toFixed(2)}s`;
      return `${reasonText} · Result added to leaderboard`;
    }
    return null;
  }, [activeMatch, soloActive]);

  const detectedLabel =
    detectedSource === 'header'
      ? 'Detected from network location'
      : detectedSource === 'timezone'
        ? 'Detected from timezone'
        : detectedSource === 'language'
          ? 'Detected from browser language'
          : 'Select your country';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8] text-[#0F172A]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#DCE2E8]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#arena"
            className="font-display text-2xl font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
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

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleFindMatch}
              className="px-4 py-2 rounded-lg bg-[#C81E1E] text-white text-sm font-semibold hover:bg-[#B01818] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
            >
              Play 1v1
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-14">
        {/* Arena Section */}
        <section id="arena" className="scroll-mt-20 space-y-5">
          {/* Compact headline + live global counts */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <h1
                className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#0F172A] leading-[1.02]"
                style={{ textWrap: 'balance' }}
              >
                Race another country to the top.
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-[#475569] max-w-xl">
                Press as fast as you can to hoist your national flag in real time. Matchmaking pairs players from different countries only.
              </p>
            </div>

            {/* Clean unboxed live global totals */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm border-t lg:border-t-0 pt-3 lg:pt-0 border-[#DCE2E8]">
              <div>
                <div className="text-[11px] text-[#64748B]">Players Online</div>
                <div className="font-mono tabular-nums font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <span
                    className={`inline-block w-2 h-2 rounded-full ${
                      connState === 'connected' ? 'bg-[#047857]' : 'bg-[#D97706]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{stats.totalOnline}</span>
                  <span className="sr-only">({connState})</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64748B]">Matches Recorded</div>
                <div className="font-mono tabular-nums font-semibold text-[#0F172A]">
                  {stats.totalMatchesRecorded}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64748B]">Leading Country</div>
                <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                  {stats.topCountry ? (
                    <>
                      <FlagSvg code={stats.topCountry.code} className="w-5 h-3.5 rounded-[2px]" title={stats.topCountry.name} />
                      <span>{stats.topCountry.name}</span>
                      <span className="font-mono tabular-nums text-xs text-[#64748B]">
                        ({stats.topCountry.wins})
                      </span>
                    </>
                  ) : (
                    <span className="text-[#64748B] font-normal">None yet</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {noticeText && (
            <div className="px-4 py-2.5 rounded-lg bg-[#FEF3C7] border border-[#F59E0B]/40 text-xs font-medium text-[#78350F]">
              {noticeText}
            </div>
          )}

          {/* Dual Flagpole Stage */}
          <FlagpoleStage
            leftPlayer={leftPlayer}
            rightPlayer={rightPlayer}
            targetTaps={activeMatch?.targetTaps ?? TAPS_TO_WIN}
            mode={stageMode}
            countdownSec={countdownSec}
            bannerText={bannerText}
            subText={stageSubText}
            onHoistTap={handleHoistTap}
            canTap={canTap}
          />

          {/* Primary Play / Hoist Action Deck */}
          <div className="rounded-xl border border-[#DCE2E8] bg-white p-4 sm:p-5">
            {canTap ? (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleHoistTap();
                  }}
                  className="flex-1 min-h-[72px] rounded-xl bg-[#C81E1E] hover:bg-[#B01818] active:scale-[0.985] text-white font-display text-3xl sm:text-4xl font-extrabold tracking-wide shadow-[0_4px_12px_rgba(200,30,30,0.28)] transition-transform duration-75 flex items-center justify-center gap-3 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
                >
                  <ArrowUp className="w-7 h-7 stroke-[2.75]" aria-hidden="true" />
                  <span>Raise Flag</span>
                </button>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 sm:min-w-[140px]">
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#0F172A]">
                    {leftPlayer.taps} / {activeMatch?.targetTaps ?? TAPS_TO_WIN} taps
                  </div>
                  <div className="text-xs text-[#64748B]">
                    Or tap Space / ↑
                  </div>
                  <button
                    type="button"
                    onClick={soloActive ? handleStopSolo : handleLeaveMatch}
                    className="mt-0.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] underline underline-offset-2"
                  >
                    {soloActive ? 'Exit practice' : 'Forfeit match'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-5">
                {/* Identity controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                  <label className="block">
                    <span className="block text-[11px] font-medium text-[#475569] mb-1">
                      Your Country · {detectedLabel}
                    </span>
                    <div className="relative flex items-center">
                      <span className="pointer-events-none absolute left-2.5">
                        <FlagSvg code={countryCode} className="w-5 h-3.5 rounded-[2px]" title={getCountryName(countryCode)} />
                      </span>
                      <select
                        value={countryCode}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-sm font-medium text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </label>

                  <label className="block">
                    <span className="block text-[11px] font-medium text-[#475569] mb-1">
                      Display Name
                    </span>
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => handleNameChange(e.target.value)}
                      onBlur={handleNameBlur}
                      maxLength={18}
                      placeholder="Your name"
                      className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-[11px] font-medium text-[#475569] mb-1">
                      Room Code (Optional)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={roomCode}
                        onChange={(e) =>
                          setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12))
                        }
                        placeholder="Global queue"
                        className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-sm font-mono text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        title="Copy invite link"
                        className="h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                        aria-label="Copy invite link"
                      >
                        {copiedInvite ? (
                          <Check className="w-4 h-4 text-[#047857]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </label>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {queueState === 'queued' ? (
                    <button
                      type="button"
                      onClick={handleCancelQueue}
                      className="h-11 px-5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] text-sm font-semibold hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                    >
                      Cancel Search
                    </button>
                  ) : activeMatch?.phase === 'countdown' ? (
                    <button
                      type="button"
                      onClick={handleLeaveMatch}
                      className="h-11 px-5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] text-sm font-semibold hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                    >
                      Leave Match
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFindMatch}
                      className="h-11 px-6 rounded-lg bg-[#C81E1E] hover:bg-[#B01818] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
                    >
                      {activeMatch?.phase === 'finished' ? 'Play Again' : 'Find Opponent'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleStartSolo}
                    className="h-11 px-4 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-sm font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                  >
                    Warm-Up Solo
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="h-11 w-11 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] flex items-center justify-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  >
                    {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}

            {/* Quiet queue context line */}
            {queueState === 'queued' && (
              <div className="mt-3 pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                <span>
                  {queueMessage} · {stats.inQueue} player{stats.inQueue === 1 ? '' : 's'} searching · {stats.activeMatches} active duel{stats.activeMatches === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
                >
                  {copiedInvite ? 'Invite link copied' : 'Copy invite link for a friend abroad'}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Live Country Leaderboard */}
        <LeaderboardSection
          entries={leaderboard}
          userCountryCode={countryCode}
          totalOnline={stats.totalOnline}
        />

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
                No completed matches yet. Open this link in another country (or a second browser tab with another country selected) to play your first 1v1 race.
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
      </main>

      <footer className="mt-16 border-t border-[#DCE2E8] bg-white">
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
