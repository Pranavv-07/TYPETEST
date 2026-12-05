import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  Trophy,
  Swords,
  Zap,
  Users,
  Loader2,
  ArrowLeft,
  Sparkles,
  RotateCcw,
  Car,
  Bot,
  Play,
  Copy,
  Check,
  AlertCircle,
  X
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { soundController } from '../utils/audio';
import { trackEvent } from '../services/analyticsService';
import {
  PlayerState,
  RoomPhase,
  RoomSnapshot,
  WsClientMessage,
  WsServerMessage,
  computeTypingMetrics,
  normalizePassage,
  sanitizeRoomCode,
  sortRacersDeterministically,
} from '../utils/multiplayerMetrics';

export type { PlayerState };

const AVATAR_KEYS = ['car', 'rocket', 'zap', 'flame', 'crown', 'ghost'] as const;

const AVATAR_EMOJI_MAP: Record<string, string> = {
  car: '🏎️',
  rocket: '🚀',
  zap: '⚡',
  flame: '🐆',
  crown: '🏍️',
  ghost: '🛸',
  cpu: '🤖',
  bot: '🤖',
};

const BOT_TIER_LABELS: Record<string, string> = {
  beginner: 'Beginner',
  casual: 'Casual',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  expert: 'Expert',
};

function renderAvatarEmoji(avatarIcon?: string): string {
  if (!avatarIcon) return '🏎️';
  return AVATAR_EMOJI_MAP[avatarIcon] || avatarIcon;
}

function getOrCreateSessionGuest(): { id: string; name: string } {
  try {
    const storedId = sessionStorage.getItem('testtype_mp_guest_id');
    const storedName = sessionStorage.getItem('testtype_mp_guest_name');
    if (storedId && storedName) {
      return { id: storedId, name: storedName };
    }
    const id = `guest-${Math.random().toString(36).substring(2, 10)}`;
    const name = `Racer-${Math.floor(100 + Math.random() * 900)}`;
    sessionStorage.setItem('testtype_mp_guest_id', id);
    sessionStorage.setItem('testtype_mp_guest_name', name);
    return { id, name };
  } catch {
    return {
      id: `guest-${Math.random().toString(36).substring(2, 10)}`,
      name: `Racer-${Math.floor(100 + Math.random() * 900)}`,
    };
  }
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/multiplayer`;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return mins > 0 ? `${mins}:${String(rem).padStart(2, '0')}` : `${rem}s`;
}

interface FrozenFinishStats {
  wpm: number;
  rawWpm: number;
  accuracy: number;
  finishTimeSec: number;
  correctChars: number;
  incorrectChars: number;
  totalTypedChars: number;
}

const MultiplayerWordRenderer: React.FC<{
  rawWord: string;
  isActive: boolean;
  currentInput: string;
  typedWord?: string;
  activeWordRef?: React.RefObject<HTMLSpanElement | null> | null;
}> = React.memo(({ rawWord, isActive, currentInput, typedWord, activeWordRef }) => {
  const word = rawWord.trim();

  return (
    <span
      ref={isActive ? (activeWordRef as React.RefObject<HTMLSpanElement>) : null}
      className={`inline-block py-1 rounded transition-colors mr-2.5 ${
        isActive ? 'bg-slate-800/80 px-1.5 ring-1 ring-emerald-400/40' : ''
      }`}
    >
      {word.split('').map((char, cIdx) => {
        let charColor = 'text-slate-500';

        if (isActive) {
          if (cIdx < currentInput.length) {
            charColor =
              currentInput[cIdx] === char
                ? 'text-emerald-400 font-semibold'
                : 'text-rose-400 font-semibold';
          }
        } else if (typedWord !== undefined) {
          if (cIdx < typedWord.length) {
            charColor = typedWord[cIdx] === char ? 'text-emerald-400' : 'text-rose-400';
          } else {
            charColor = typedWord === word ? 'text-emerald-400' : 'text-rose-400/60 underline decoration-rose-500/40';
          }
        }

        const isCaretHere = isActive && cIdx === currentInput.length;

        return (
          <span key={cIdx} className="relative inline-block">
            {isCaretHere && (
              <span className="absolute -left-[1px] top-1 bottom-1 w-[2.5px] bg-emerald-400 animate-pulse rounded-full shadow-[0_0_8px_#10b981]" />
            )}
            <span className={`${charColor} rounded-sm px-[0.5px]`}>{char}</span>
          </span>
        );
      })}

      {isActive &&
        currentInput.length > word.length &&
        currentInput
          .substring(word.length)
          .split('')
          .map((char, idx) => (
            <span key={`extra-${idx}`} className="relative inline-block">
              <span className="text-rose-400 bg-rose-500/30 rounded-sm px-[0.5px] line-through">
                {char}
              </span>
            </span>
          ))}

      {!isActive &&
        typedWord !== undefined &&
        typedWord.length > word.length &&
        typedWord
          .substring(word.length)
          .split('')
          .map((char, idx) => (
            <span key={`past-extra-${idx}`} className="relative inline-block">
              <span className="text-rose-400/80 bg-rose-500/20 rounded-sm px-[0.5px] line-through">
                {char}
              </span>
            </span>
          ))}
    </span>
  );
});

export const MultiplayerArena: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const { currentUser, soundEnabled } = useApp();

  const fallbackGuest = useMemo(() => {
    const g = getOrCreateSessionGuest();
    return {
      id: g.id,
      name: g.name,
      role: 'student' as const,
      email: 'guest@testtype.local',
    };
  }, []);
  const activeUser = currentUser || fallbackGuest;

  const myAvatarKey = useMemo(() => {
    const hash = (activeUser.name || 'player')
      .split('')
      .reduce((acc, c) => acc + c.charCodeAt(0), 0);
    return AVATAR_KEYS[hash % AVATAR_KEYS.length];
  }, [activeUser.name]);

  // Room state
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [roomState, setRoomState] = useState<RoomPhase>('joining');
  const [roomCode, setRoomCode] = useState<string>('');
  const [raceId, setRaceId] = useState<string>('');
  const [hostId, setHostId] = useState<string>('');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [countdown, setCountdown] = useState<number>(3);
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);

  // Passage state
  const [raceText, setRaceText] = useState<string>('');
  const [words, setWords] = useState<string[]>([]);

  // Authoritative timing state (in server epoch ms)
  const [raceStartAt, setRaceStartAt] = useState<number | null>(null);
  const [raceEndAt, setRaceEndAt] = useState<number | null>(null);
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);

  // Local typing state
  const [inputVal, setInputVal] = useState<string>('');
  const [typedWords, setTypedWords] = useState<string[]>([]);
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(0);
  const [myWpm, setMyWpm] = useState<number>(0);
  const [myRawWpm, setMyRawWpm] = useState<number>(0);
  const [myAccuracy, setMyAccuracy] = useState<number>(100);
  const [myProgress, setMyProgress] = useState<number>(0);
  const [hasFinished, setHasFinished] = useState<boolean>(false);
  const [frozenStats, setFrozenStats] = useState<FrozenFinishStats | null>(null);

  // Mutable refs for clean timers, zero stale closures, and no duplicate subscriptions
  const wsRef = useRef<WebSocket | null>(null);
  const pendingActionRef = useRef<WsClientMessage | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const raceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const progressThrottleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProgressSentAtRef = useRef<number>(0);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isUnmountedRef = useRef<boolean>(false);

  const serverOffsetMsRef = useRef<number>(0);
  const roomCodeRef = useRef<string>('');
  const raceIdRef = useRef<string>('');
  const roomStateRef = useRef<RoomPhase>('joining');
  const raceTextRef = useRef<string>('');
  const wordsRef = useRef<string[]>([]);
  const raceStartAtRef = useRef<number | null>(null);
  const typedWordsRef = useRef<string[]>([]);
  const inputValRef = useRef<string>('');
  const hasFinishedRef = useRef<boolean>(false);
  const totalKeystrokesRef = useRef<number>(0);
  const errorKeystrokesRef = useRef<number>(0);
  const seqRef = useRef<number>(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const activeWordRef = useRef<HTMLSpanElement>(null);

  const activeUserRef = useRef({
    id: activeUser.id,
    name: activeUser.name,
    avatarIcon: myAvatarKey,
  });
  activeUserRef.current = {
    id: activeUser.id,
    name: activeUser.name,
    avatarIcon: myAvatarKey,
  };

  roomCodeRef.current = roomCode;
  raceIdRef.current = raceId;
  roomStateRef.current = roomState;
  raceTextRef.current = raceText;
  wordsRef.current = words;
  raceStartAtRef.current = raceStartAt;
  typedWordsRef.current = typedWords;
  inputValRef.current = inputVal;
  hasFinishedRef.current = hasFinished;

  const getServerNow = useCallback(() => Date.now() + serverOffsetMsRef.current, []);

  const clearCountdownTimer = useCallback(() => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  const clearRaceTimer = useCallback(() => {
    if (raceTimerRef.current) {
      clearInterval(raceTimerRef.current);
      raceTimerRef.current = null;
    }
  }, []);

  const clearProgressThrottle = useCallback(() => {
    if (progressThrottleRef.current) {
      clearTimeout(progressThrottleRef.current);
      progressThrottleRef.current = null;
    }
  }, []);

  const resetLocalTypingState = useCallback(() => {
    clearProgressThrottle();
    setInputVal('');
    inputValRef.current = '';
    setTypedWords([]);
    typedWordsRef.current = [];
    setCurrentWordIndex(0);
    setMyWpm(0);
    setMyRawWpm(0);
    setMyAccuracy(100);
    setMyProgress(0);
    setHasFinished(false);
    hasFinishedRef.current = false;
    setFrozenStats(null);
    setElapsedTime(0);
    totalKeystrokesRef.current = 0;
    errorKeystrokesRef.current = 0;
    seqRef.current = 0;
    lastProgressSentAtRef.current = 0;
  }, [clearProgressThrottle]);

  const applyRoomSnapshot = useCallback(
    (snapshot: RoomSnapshot) => {
      // Smoothly update clock offset from server timestamp
      if (Number.isFinite(snapshot.serverNow)) {
        const estimatedOffset = snapshot.serverNow - Date.now();
        if (Math.abs(estimatedOffset - serverOffsetMsRef.current) > 250 || serverOffsetMsRef.current === 0) {
          serverOffsetMsRef.current = estimatedOffset;
        }
      }

      const prevRaceId = raceIdRef.current;
      const isNewRace = prevRaceId !== snapshot.raceId;
      const normalized = normalizePassage(snapshot.passage);
      const splitWords = normalized.length > 0 ? normalized.split(' ') : [];

      setIsBusy(false);
      setIsReconnecting(false);
      setErrorMessage(null);
      setRoomCode(snapshot.roomCode);
      roomCodeRef.current = snapshot.roomCode;
      setRaceId(snapshot.raceId);
      raceIdRef.current = snapshot.raceId;
      setHostId(snapshot.hostId);
      setRaceText(normalized);
      raceTextRef.current = normalized;
      setWords(splitWords);
      wordsRef.current = splitWords;
      setRaceStartAt(snapshot.raceStartAt);
      raceStartAtRef.current = snapshot.raceStartAt;
      setRaceEndAt(snapshot.raceEndAt);
      setPlayers(sortRacersDeterministically(snapshot.players));

      const myRecord = snapshot.players.find((p) => p.id === activeUserRef.current.id);

      if (isNewRace || snapshot.state === 'waiting') {
        resetLocalTypingState();
        setRemainingTime(snapshot.maxDurationSec);
      } else if (snapshot.state === 'countdown') {
        resetLocalTypingState();
        setRemainingTime(snapshot.maxDurationSec);
      } else if (myRecord?.status === 'finished' && !hasFinishedRef.current) {
        // Hydrate frozen finish stats if reconnecting after completing the race
        const finishSec = Number.isFinite(myRecord.finishTimeMs)
          ? Math.round((myRecord.finishTimeMs! / 1000) * 10) / 10
          : 0;
        const frozen: FrozenFinishStats = {
          wpm: myRecord.wpm,
          rawWpm: myRecord.rawWpm ?? myRecord.wpm,
          accuracy: myRecord.accuracy,
          finishTimeSec: finishSec,
          correctChars: myRecord.correctChars,
          incorrectChars: myRecord.incorrectChars,
          totalTypedChars: myRecord.totalTypedChars ?? myRecord.correctChars + myRecord.incorrectChars,
        };
        setHasFinished(true);
        hasFinishedRef.current = true;
        setFrozenStats(frozen);
        setMyWpm(frozen.wpm);
        setMyRawWpm(frozen.rawWpm);
        setMyAccuracy(frozen.accuracy);
        setMyProgress(100);
        setElapsedTime(Math.floor(finishSec));
      }

      if (snapshot.state === 'finished' && !hasFinishedRef.current) {
        // Race timed out before local player finished: freeze current metrics cleanly
        const elapsedMs = snapshot.raceStartAt
          ? Math.max(0, (snapshot.raceEndAt ?? snapshot.serverNow) - snapshot.raceStartAt)
          : 0;
        const finalMetrics = computeTypingMetrics({
          passage: normalized,
          typedWords: typedWordsRef.current,
          currentInput: inputValRef.current,
          totalKeystrokes: totalKeystrokesRef.current,
          errorKeystrokes: errorKeystrokesRef.current,
          elapsedMs,
          isFinished: false,
        });
        setMyWpm(finalMetrics.netWpm);
        setMyRawWpm(finalMetrics.rawWpm);
        setMyAccuracy(finalMetrics.accuracy);
        setMyProgress(finalMetrics.progress);
      }

      const prevState = roomStateRef.current;
      setRoomState(snapshot.state);
      roomStateRef.current = snapshot.state;

      if (snapshot.state === 'racing' && prevState !== 'racing' && !hasFinishedRef.current) {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 40);
      }
    },
    [resetLocalTypingState]
  );

  const sendWs = useCallback((msg: WsClientMessage): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const connectSocket = useCallback(
    (initialAction?: WsClientMessage) => {
      if (initialAction) {
        pendingActionRef.current = initialAction;
      }

      const existing = wsRef.current;
      if (existing && existing.readyState === WebSocket.OPEN) {
        if (pendingActionRef.current) {
          existing.send(JSON.stringify(pendingActionRef.current));
          pendingActionRef.current = null;
        }
        return;
      }
      if (existing && existing.readyState === WebSocket.CONNECTING) {
        return;
      }

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (isUnmountedRef.current || wsRef.current !== ws) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setIsReconnecting(false);

        // Immediately sample server clock offset for synchronized countdowns & timers
        ws.send(JSON.stringify({ type: 'ping', clientSentAt: Date.now() } satisfies WsClientMessage));

        if (pendingActionRef.current) {
          ws.send(JSON.stringify(pendingActionRef.current));
          pendingActionRef.current = null;
        } else if (roomCodeRef.current) {
          // Automatic seamless re-join after temporary network drop
          ws.send(
            JSON.stringify({
              type: 'join_room',
              roomCode: roomCodeRef.current,
              player: activeUserRef.current,
            } satisfies WsClientMessage)
          );
        }

        if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', clientSentAt: Date.now() } satisfies WsClientMessage));
          }
        }, 12_000);
      };

      ws.onmessage = (event) => {
        if (isUnmountedRef.current || wsRef.current !== ws) return;
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as WsServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'pong') {
          const rtt = Math.max(0, Date.now() - msg.clientSentAt);
          const estimatedServerNow = msg.serverNow + rtt / 2;
          serverOffsetMsRef.current = Math.round(estimatedServerNow - Date.now());
        } else if (msg.type === 'room_snapshot') {
          applyRoomSnapshot(msg.snapshot);
        } else if (msg.type === 'players_update') {
          // Strictly ignore updates belonging to an older race or different room
          if (msg.roomCode !== roomCodeRef.current || msg.raceId !== raceIdRef.current) {
            return;
          }
          setPlayers(sortRacersDeterministically(msg.players));
        } else if (msg.type === 'error') {
          setIsBusy(false);
          setErrorMessage(msg.message);
          if (msg.code === 'ROOM_NOT_FOUND' || msg.code === 'ROOM_FULL') {
            setRoomCode('');
            roomCodeRef.current = '';
            setRoomState('joining');
            roomStateRef.current = 'joining';
          }
        }
      };

      ws.onclose = () => {
        if (pingIntervalRef.current) {
          clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (isUnmountedRef.current) return;

        // Reconnect automatically only if user is currently in an active room or has a queued action
        if (roomCodeRef.current || pendingActionRef.current) {
          setIsReconnecting(true);
          const attempt = reconnectAttemptRef.current;
          reconnectAttemptRef.current = Math.min(attempt + 1, 5);
          const delayMs = Math.min(8000, 500 * Math.pow(2, attempt));
          reconnectTimerRef.current = setTimeout(() => {
            if (!isUnmountedRef.current && (roomCodeRef.current || pendingActionRef.current)) {
              connectSocket();
            }
          }, delayMs);
        } else {
          setIsBusy(false);
        }
      };

      ws.onerror = () => {
        // Error handling is delegated to onclose reconnect flow
      };
    },
    [applyRoomSnapshot]
  );

  // Full cleanup on unmount (no leaked timers or duplicate sockets)
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      clearCountdownTimer();
      clearRaceTimer();
      clearProgressThrottle();
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      const ws = wsRef.current;
      if (ws) {
        if (ws.readyState === WebSocket.OPEN && roomCodeRef.current) {
          try {
            ws.send(JSON.stringify({ type: 'leave_room', roomCode: roomCodeRef.current }));
          } catch {
            // Ignore unload send errors
          }
        }
        ws.close();
        wsRef.current = null;
      }
    };
  }, [clearCountdownTimer, clearProgressThrottle, clearRaceTimer]);

  // Synchronized countdown timer driven by authoritative server raceStartAt
  useEffect(() => {
    clearCountdownTimer();
    if (roomState !== 'countdown' || !raceStartAt) return;

    const tick = () => {
      const remainingMs = raceStartAt - getServerNow();
      setCountdown(Math.max(0, Math.ceil(remainingMs / 1000)));
    };

    tick();
    countdownIntervalRef.current = setInterval(tick, 50);
    return clearCountdownTimer;
  }, [roomState, raceStartAt, getServerNow, clearCountdownTimer]);

  // Synchronized elapsed & remaining race timer + live WPM refresh
  useEffect(() => {
    clearRaceTimer();
    if (roomState !== 'racing' || !raceStartAt) return;

    const tick = () => {
      const now = getServerNow();
      const elapsedMs = Math.max(0, now - raceStartAt);

      if (!hasFinishedRef.current) {
        setElapsedTime(Math.floor(elapsedMs / 1000));
        const live = computeTypingMetrics({
          passage: raceTextRef.current,
          typedWords: typedWordsRef.current,
          currentInput: inputValRef.current,
          totalKeystrokes: totalKeystrokesRef.current,
          errorKeystrokes: errorKeystrokesRef.current,
          elapsedMs,
          isFinished: false,
        });
        setMyWpm(live.netWpm);
        setMyRawWpm(live.rawWpm);
        setMyAccuracy(live.accuracy);
        setMyProgress(live.progress);
      }

      if (raceEndAt) {
        setRemainingTime(Math.max(0, Math.ceil((raceEndAt - now) / 1000)));
      }
    };

    tick();
    raceTimerRef.current = setInterval(tick, 250);
    return clearRaceTimer;
  }, [roomState, raceStartAt, raceEndAt, getServerNow, clearRaceTimer]);

  // Emit progress throttled (~120ms) so opponents see real-time progress without flooding
  const emitProgress = useCallback(
    (nextTypedWords: string[], nextInput: string, immediate = false) => {
      if (roomStateRef.current !== 'racing' || hasFinishedRef.current) return;
      if (!roomCodeRef.current || !raceIdRef.current || !raceStartAtRef.current) return;

      const sendNow = () => {
        if (roomStateRef.current !== 'racing' || hasFinishedRef.current) return;
        const elapsedMs = Math.max(0, getServerNow() - (raceStartAtRef.current ?? getServerNow()));
        const metrics = computeTypingMetrics({
          passage: raceTextRef.current,
          typedWords: nextTypedWords,
          currentInput: nextInput,
          totalKeystrokes: totalKeystrokesRef.current,
          errorKeystrokes: errorKeystrokesRef.current,
          elapsedMs,
          isFinished: false,
        });

        setMyWpm(metrics.netWpm);
        setMyRawWpm(metrics.rawWpm);
        setMyAccuracy(metrics.accuracy);
        setMyProgress(metrics.progress);

        seqRef.current += 1;
        lastProgressSentAtRef.current = Date.now();

        // Optimistically update my own row immediately for zero-lag UI feel
        setPlayers((prev) =>
          sortRacersDeterministically(
            prev.map((p) =>
              p.id === activeUserRef.current.id && p.status !== 'finished'
                ? {
                    ...p,
                    progress: metrics.progress,
                    wpm: metrics.netWpm,
                    rawWpm: metrics.rawWpm,
                    accuracy: metrics.accuracy,
                    correctChars: metrics.correctChars,
                    incorrectChars: metrics.incorrectChars,
                    totalTypedChars: metrics.totalTypedChars,
                    status: 'racing',
                  }
                : p
            )
          )
        );

        sendWs({
          type: 'player_progress',
          roomCode: roomCodeRef.current,
          raceId: raceIdRef.current,
          seq: seqRef.current,
          progress: metrics.progress,
          wpm: metrics.netWpm,
          rawWpm: metrics.rawWpm,
          accuracy: metrics.accuracy,
          correctChars: metrics.correctChars,
          incorrectChars: metrics.incorrectChars,
          totalTypedChars: metrics.totalTypedChars,
          elapsedMs: Math.round(elapsedMs),
        });
      };

      const sinceLast = Date.now() - lastProgressSentAtRef.current;
      if (immediate || sinceLast >= 120) {
        clearProgressThrottle();
        sendNow();
      } else if (!progressThrottleRef.current) {
        progressThrottleRef.current = setTimeout(() => {
          progressThrottleRef.current = null;
          sendNow();
        }, 120 - sinceLast);
      }
    },
    [clearProgressThrottle, getServerNow, sendWs]
  );

  const completeLocalRace = useCallback(
    (finalTypedWords: string[]) => {
      if (hasFinishedRef.current) return;
      clearProgressThrottle();

      const elapsedMs = raceStartAtRef.current
        ? Math.max(1000, Math.round(getServerNow() - raceStartAtRef.current))
        : 1000;

      const finalMetrics = computeTypingMetrics({
        passage: raceTextRef.current,
        typedWords: finalTypedWords,
        currentInput: '',
        totalKeystrokes: totalKeystrokesRef.current,
        errorKeystrokes: errorKeystrokesRef.current,
        elapsedMs,
        isFinished: true,
      });

      const finishTimeSec = Math.round((elapsedMs / 1000) * 10) / 10;
      const frozen: FrozenFinishStats = {
        wpm: finalMetrics.netWpm,
        rawWpm: finalMetrics.rawWpm,
        accuracy: finalMetrics.accuracy,
        finishTimeSec,
        correctChars: finalMetrics.correctChars,
        incorrectChars: finalMetrics.incorrectChars,
        totalTypedChars: finalMetrics.totalTypedChars,
      };

      hasFinishedRef.current = true;
      setHasFinished(true);
      setFrozenStats(frozen);
      setTypedWords(finalTypedWords);
      typedWordsRef.current = finalTypedWords;
      setInputVal('');
      inputValRef.current = '';
      setMyWpm(frozen.wpm);
      setMyRawWpm(frozen.rawWpm);
      setMyAccuracy(frozen.accuracy);
      setMyProgress(100);
      setElapsedTime(Math.floor(finishTimeSec));

      seqRef.current += 1;

      sendWs({
        type: 'player_finish',
        roomCode: roomCodeRef.current,
        raceId: raceIdRef.current,
        seq: seqRef.current,
        wpm: frozen.wpm,
        rawWpm: frozen.rawWpm,
        accuracy: frozen.accuracy,
        correctChars: frozen.correctChars,
        incorrectChars: frozen.incorrectChars,
        totalTypedChars: frozen.totalTypedChars,
        finishTimeMs: elapsedMs,
      });

      trackEvent(
        'multiplayer_race_finished',
        {
          final_wpm: frozen.wpm,
          raw_wpm: frozen.rawWpm,
          accuracy: frozen.accuracy,
          finish_time_ms: elapsedMs,
          total_players: players.length,
        },
        'multiplayer'
      );

      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
        });
      } catch {
        // Ignore confetti errors in headless contexts
      }
    },
    [clearProgressThrottle, getServerNow, players.length, sendWs]
  );

  // Room actions
  const handleCreateRoom = () => {
    setErrorMessage(null);
    setIsBusy(true);
    connectSocket({
      type: 'create_room',
      player: activeUserRef.current,
      difficulty: 'medium',
    });
  };

  const handleJoinRoom = () => {
    const code = sanitizeRoomCode(joinCodeInput);
    if (code.length < 4) {
      setErrorMessage('Please enter a valid room code.');
      return;
    }
    setErrorMessage(null);
    setIsBusy(true);
    connectSocket({
      type: 'join_room',
      roomCode: code,
      player: activeUserRef.current,
    });
  };

  const handleStartQuickRaceWithBots = () => {
    setErrorMessage(null);
    setIsBusy(true);
    connectSocket({
      type: 'quick_race',
      player: activeUserRef.current,
      difficulty: 'medium',
      botCount: 3,
    });
  };

  const handleAddBots = () => {
    if (!roomCode) return;
    sendWs({ type: 'add_bots', roomCode, count: 3 });
  };

  const handleRemoveBot = (botId: string) => {
    if (!roomCode) return;
    sendWs({ type: 'remove_bot', roomCode, botId });
  };

  const handleStartRace = () => {
    if (!roomCode) return;
    sendWs({ type: 'start_race', roomCode });
  };

  const handlePlayAgain = () => {
    if (!roomCode) return;
    setIsBusy(true);
    sendWs({ type: 'reset_race', roomCode });
  };

  const handleLeaveRoom = () => {
    if (roomCodeRef.current) {
      sendWs({ type: 'leave_room', roomCode: roomCodeRef.current });
    }
    pendingActionRef.current = null;
    clearCountdownTimer();
    clearRaceTimer();
    resetLocalTypingState();
    setRoomCode('');
    roomCodeRef.current = '';
    setRaceId('');
    raceIdRef.current = '';
    setHostId('');
    setPlayers([]);
    setRaceText('');
    setWords([]);
    setRaceStartAt(null);
    setRaceEndAt(null);
    setRemainingTime(null);
    setIsBusy(false);
    setIsReconnecting(false);
    setErrorMessage(null);
    setRoomState('joining');
    roomStateRef.current = 'joining';
  };

  // Word submission helper (Space / Enter)
  const submitCurrentWord = useCallback(
    (wordValue: string) => {
      if (roomStateRef.current !== 'racing' || hasFinishedRef.current) return;
      // Prevent skipping empty words by spamming Space
      if (wordValue.length === 0) return;

      const currentWords = wordsRef.current;
      const targetWord = currentWords[currentWordIndex] ?? '';
      const isLastWord = currentWordIndex >= currentWords.length - 1;

      if (!isLastWord) {
        totalKeystrokesRef.current += 1;
        if (wordValue !== targetWord) {
          errorKeystrokesRef.current += 1;
        }
      }

      const nextTypedWords = [...typedWordsRef.current];
      nextTypedWords[currentWordIndex] = wordValue;

      if (isLastWord) {
        completeLocalRace(nextTypedWords);
        return;
      }

      setTypedWords(nextTypedWords);
      typedWordsRef.current = nextTypedWords;
      setCurrentWordIndex(currentWordIndex + 1);
      setInputVal('');
      inputValRef.current = '';

      emitProgress(nextTypedWords, '', true);
    },
    [completeLocalRace, currentWordIndex, emitProgress]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (roomState !== 'racing' || hasFinished) return;

    if (soundEnabled && (e.key === 'Backspace' || e.key.length === 1)) {
      soundController.playKeyClick();
    }

    if (e.key === 'Backspace' && inputVal === '' && currentWordIndex > 0) {
      e.preventDefault();
      const prevIdx = currentWordIndex - 1;
      const prevWord = typedWords[prevIdx] ?? '';
      const nextTypedWords = typedWords.slice(0, prevIdx);
      setCurrentWordIndex(prevIdx);
      setTypedWords(nextTypedWords);
      typedWordsRef.current = nextTypedWords;
      setInputVal(prevWord);
      inputValRef.current = prevWord;
      emitProgress(nextTypedWords, prevWord, false);
      return;
    }

    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      submitCurrentWord(inputVal);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (roomState !== 'racing' || hasFinished) return;
    const rawVal = e.target.value;

    // Handle mobile keyboards that insert a trailing space into input value instead of keyDown ' '
    if (rawVal.endsWith(' ') && !rawVal.startsWith(' ')) {
      submitCurrentWord(rawVal.slice(0, -1));
      return;
    }

    const sanitizedVal = rawVal.replace(/\s/g, '');
    const prevVal = inputValRef.current;
    const targetWord = wordsRef.current[currentWordIndex] ?? '';

    // Prevent runaway input buffer far past word length
    if (sanitizedVal.length > targetWord.length + 15) {
      return;
    }

    // Track exact newly inserted characters (works consistently across desktop & mobile IME)
    if (sanitizedVal.length > prevVal.length) {
      let commonPrefix = 0;
      while (
        commonPrefix < prevVal.length &&
        commonPrefix < sanitizedVal.length &&
        prevVal[commonPrefix] === sanitizedVal[commonPrefix]
      ) {
        commonPrefix++;
      }
      const addedCount = sanitizedVal.length - prevVal.length;
      let hadError = false;
      for (let i = 0; i < addedCount; i++) {
        const pos = commonPrefix + i;
        const ch = sanitizedVal[pos];
        totalKeystrokesRef.current += 1;
        if (pos >= targetWord.length || ch !== targetWord[pos]) {
          errorKeystrokesRef.current += 1;
          hadError = true;
        }
      }
      if (hadError && soundEnabled) {
        soundController.playErrorSound();
      }
    }

    setInputVal(sanitizedVal);
    inputValRef.current = sanitizedVal;

    // Auto-complete immediately when the player accurately types the final character of the passage
    const isLastWord = currentWordIndex === wordsRef.current.length - 1;
    if (isLastWord && sanitizedVal.length > 0 && sanitizedVal === targetWord) {
      const finalTypedWords = [...typedWordsRef.current];
      finalTypedWords[currentWordIndex] = sanitizedVal;
      completeLocalRace(finalTypedWords);
      return;
    }

    // Immediate local metric update + throttled broadcast to server
    const elapsedMs = raceStartAtRef.current
      ? Math.max(0, getServerNow() - raceStartAtRef.current)
      : 0;
    const metrics = computeTypingMetrics({
      passage: raceTextRef.current,
      typedWords: typedWordsRef.current,
      currentInput: sanitizedVal,
      totalKeystrokes: totalKeystrokesRef.current,
      errorKeystrokes: errorKeystrokesRef.current,
      elapsedMs,
      isFinished: false,
    });
    setMyWpm(metrics.netWpm);
    setMyRawWpm(metrics.rawWpm);
    setMyAccuracy(metrics.accuracy);
    setMyProgress(metrics.progress);

    emitProgress(typedWordsRef.current, sanitizedVal, false);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
  };

  const copyRoomCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    if (activeWordRef.current) {
      activeWordRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest',
      });
    }
  }, [currentWordIndex]);

  const sortedPlayers = useMemo(() => sortRacersDeterministically(players), [players]);
  const isHost = hostId === activeUser.id;
  const myPlayerRecord = useMemo(
    () => sortedPlayers.find((p) => p.id === activeUser.id),
    [sortedPlayers, activeUser.id]
  );
  const myAuthoritativeRank = myPlayerRecord?.finishRank ?? null;
  const botCount = useMemo(() => players.filter((p) => p.isBot).length, [players]);
  const showPodium = hasFinished || roomState === 'finished';

  // SCREEN 1: ROOM CREATION & JOINING SCREEN
  if (roomState === 'joining') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-8 animate-in fade-in duration-300">
        <div className="flex items-center gap-4">
          <button
            onClick={onExit}
            className="p-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 transition-colors shadow-md cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Synchronized Arena
              </span>
              <span className="text-xs font-mono text-slate-400">TYPETEST Global Arena</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-100 flex items-center gap-2.5">
              <Swords className="w-7 h-7 text-emerald-400" />
              Multiplayer Speed Arena
            </h1>
          </div>
        </div>

        {errorMessage && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-mono">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-rose-300/80 hover:text-rose-200 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Featured Solo vs AI Quick Match Banner */}
        <div className="bg-gradient-to-r from-emerald-500/20 via-teal-900/40 to-slate-900 border-2 border-emerald-500/50 rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-2xl relative overflow-hidden">
          <div className="space-y-2 z-10 max-w-lg">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
              <Sparkles className="w-4 h-4" />
              <span>Instant Solo Race Mode</span>
            </div>
            <h2 className="text-2xl font-black text-slate-100">
              ⚡ Quick Match vs 3 AI Competitors
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              No waiting! Jump straight into a 4-player race against realistic human-paced AI racers with varied skill levels, natural speed changes, and fresh typing passages every match.
            </p>
          </div>

          <button
            disabled={isBusy}
            onClick={handleStartQuickRaceWithBots}
            className="z-10 px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-sm transition-all shadow-xl shadow-emerald-500/30 flex items-center gap-2 shrink-0 cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4 fill-current" />
            )}
            <span>{isBusy ? 'Preparing Race...' : 'Start Quick Race Now'}</span>
          </button>

          <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Create Room Card */}
          <div className="bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-3xl p-7 space-y-6 flex flex-col items-center justify-between text-center transition-all shadow-xl shadow-emerald-950/10">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
              <Zap className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-black text-slate-100">Host Custom Race</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Generate a 6-letter room code. Invite peers across devices or add bots to compete in real-time.
              </p>
            </div>
            <button
              disabled={isBusy}
              onClick={handleCreateRoom}
              className="w-full py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-100 font-bold text-sm transition-all border border-slate-700 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              ) : (
                <Zap className="w-4 h-4 text-emerald-400 fill-current" />
              )}
              <span>{isBusy ? 'Creating Room...' : 'Create Room Code'}</span>
            </button>
          </div>

          {/* Join Room Card */}
          <div className="bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-3xl p-7 space-y-6 flex flex-col items-center justify-between text-center transition-all shadow-xl shadow-emerald-950/10">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
              <Users className="w-8 h-8" />
            </div>
            <div className="w-full space-y-3">
              <h2 className="text-xl font-black text-slate-100">Join Existing Race</h2>
              <input
                type="text"
                placeholder="6-LETTER CODE"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(sanitizeRoomCode(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && joinCodeInput.trim().length >= 6 && !isBusy) {
                    handleJoinRoom();
                  }
                }}
                maxLength={6}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-center text-xl text-emerald-300 font-mono font-black tracking-widest focus:outline-none focus:border-emerald-500 transition-colors uppercase placeholder:text-slate-700"
              />
            </div>
            <button
              disabled={joinCodeInput.trim().length < 6 || isBusy}
              onClick={handleJoinRoom}
              className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:hover:bg-emerald-500 text-slate-950 font-black text-sm transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Swords className="w-4 h-4" />}
              <span>{isBusy ? 'Joining Room...' : 'Enter Race Room'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 2: ACTIVE MULTIPLAYER ARENA (Lobby, Countdown, Racing, Finished)
  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Navigation & Status Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={handleLeaveRoom}
            className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase text-slate-400">
                Room Code:
              </span>
              <button
                onClick={copyRoomCode}
                className="px-2.5 py-0.5 rounded-lg bg-emerald-950/80 border border-emerald-800 text-emerald-400 font-mono font-black text-sm flex items-center gap-1.5 cursor-pointer hover:bg-emerald-900/80"
              >
                <span>{roomCode}</span>
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {players.length} {players.length === 1 ? 'Racer' : 'Racers'} in Lobby
              {isReconnecting && ' · Reconnecting...'}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {roomState === 'waiting' && isHost && (
            <>
              <button
                disabled={botCount >= 5}
                onClick={handleAddBots}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Bot className="w-4 h-4 text-emerald-400" />
                <span>Add AI Bots (3 Racers)</span>
              </button>

              <button
                onClick={handleStartRace}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Race</span>
              </button>
            </>
          )}

          {roomState === 'waiting' && !isHost && (
            <span className="text-xs font-mono text-slate-400 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800">
              Waiting for host to start...
            </span>
          )}

          {showPodium && isHost && (
            <button
              disabled={isBusy}
              onClick={handlePlayAgain}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              <span>{isBusy ? 'Loading New Passage...' : 'Race Again'}</span>
            </button>
          )}

          {showPodium && !isHost && (
            <span className="text-xs font-mono text-slate-400 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800">
              Waiting for host rematch...
            </span>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-mono">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-300/80 hover:text-rose-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Countdown Overlay */}
      {roomState === 'countdown' && (
        <div className="bg-slate-900/90 border border-emerald-500/40 rounded-3xl p-8 text-center space-y-3 shadow-2xl backdrop-blur-md">
          <span className="text-xs font-mono font-bold uppercase text-emerald-400 tracking-widest">
            RACE STARTING IN
          </span>
          <div className="text-6xl font-black font-mono text-emerald-300">
            {countdown > 0 ? countdown : 'GO!'}
          </div>
          <p className="text-xs text-slate-400 font-mono">
            Get your fingers placed on home row keys!
          </p>
        </div>
      )}

      {/* MULTIPLAYER RACE TRACK */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-mono">
          <span className="text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
            <Car className="w-4 h-4 text-emerald-400" />
            Live Race Distance & Speed
          </span>
          <div className="flex items-center gap-3 text-slate-400">
            <span>⏱️ {formatDuration(elapsedTime)}</span>
            {remainingTime !== null && roomState === 'racing' && (
              <span className="text-slate-500">Left: {formatDuration(remainingTime)}</span>
            )}
            <span>🏁 Finish Line (100%)</span>
          </div>
        </div>

        {/* Individual Player Lanes */}
        <div className="space-y-3">
          {sortedPlayers.map((player) => {
            const isMe = player.id === activeUser.id;
            const isDisconnected = !player.isBot && player.connected === false;
            const tierLabel = player.botTier ? BOT_TIER_LABELS[player.botTier] : null;

            return (
              <div
                key={player.id}
                className={`p-3.5 rounded-2xl border transition-all ${
                  isMe
                    ? 'bg-slate-950 border-emerald-500/40 shadow-md shadow-emerald-950/20'
                    : 'bg-slate-950/60 border-slate-800/80'
                } ${isDisconnected ? 'opacity-60' : ''}`}
              >
                <div className="flex flex-wrap justify-between items-center gap-2 text-xs mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">{renderAvatarEmoji(player.avatarIcon)}</span>
                    <span className={`font-bold ${isMe ? 'text-emerald-300' : 'text-slate-200'}`}>
                      {player.name} {isMe && '(You)'}
                    </span>
                    {player.isHost && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        HOST
                      </span>
                    )}
                    {player.isBot && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {tierLabel ? `AI · ${tierLabel}` : 'AI BOT'}
                      </span>
                    )}
                    {isDisconnected && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                        Reconnecting
                      </span>
                    )}
                    {roomState === 'waiting' && isHost && player.isBot && (
                      <button
                        onClick={() => handleRemoveBot(player.id)}
                        className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                        title="Remove bot"
                        aria-label={`Remove ${player.name}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-emerald-400 font-bold">{player.wpm} WPM</span>
                    <span className="text-slate-500 hidden sm:inline">
                      Raw {player.rawWpm ?? player.wpm}
                    </span>
                    <span className="text-amber-400/90">{player.accuracy}%</span>
                    <span className="text-slate-400">{player.progress}%</span>
                    {player.status === 'finished' && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1">
                        <Trophy className="w-3 h-3" />
                        {player.finishRank ? `#${player.finishRank}` : 'Finished'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Asphalt Track Bar with Moving Racer Icon */}
                <div className="w-full h-8 bg-slate-900 rounded-xl overflow-hidden relative border border-slate-800 flex items-center px-1">
                  {/* Dashed Road Center Line */}
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-b border-dashed border-slate-700/50 pointer-events-none" />

                  {/* Progress Fill Trail */}
                  <div
                    className={`h-full absolute left-0 top-0 transition-all duration-200 rounded-l-xl ${
                      isMe
                        ? 'bg-gradient-to-r from-emerald-500/20 to-emerald-500/40'
                        : 'bg-gradient-to-r from-slate-700/20 to-slate-700/40'
                    }`}
                    style={{ width: `${player.progress}%` }}
                  />

                  {/* Moving Car / Racer Icon */}
                  <div
                    className="absolute transition-all duration-200 flex items-center gap-1"
                    style={{
                      left: `calc(${Math.min(94, Math.max(1, player.progress))}% - 12px)`,
                    }}
                  >
                    <span className="text-lg filter drop-shadow-md">
                      {renderAvatarEmoji(player.avatarIcon)}
                    </span>
                    {player.progress > 0 && player.status === 'racing' && (
                      <span className="text-[10px] text-orange-400 animate-pulse">🔥</span>
                    )}
                  </div>

                  {/* Finish Checkered Flag */}
                  <div className="absolute right-2 text-xs">🏁</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* TYPING TEXT BOX & INPUT (When racing or finished) */}
      {(roomState === 'racing' || roomState === 'finished') && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
          {/* Race Paragraph Box */}
          <div className="p-5 sm:p-6 bg-slate-950 border border-slate-800 rounded-2xl text-lg sm:text-xl font-mono leading-relaxed max-h-48 overflow-y-auto select-none shadow-inner">
            {words.map((w, idx) => (
              <MultiplayerWordRenderer
                key={`${raceId}-${idx}`}
                rawWord={w}
                isActive={idx === currentWordIndex && roomState === 'racing' && !hasFinished}
                currentInput={inputVal}
                typedWord={idx < typedWords.length ? typedWords[idx] : undefined}
                activeWordRef={idx === currentWordIndex ? activeWordRef : null}
              />
            ))}
          </div>

          {/* Active Typing Input */}
          {roomState === 'racing' && !hasFinished && (
            <div className="space-y-2">
              <input
                ref={inputRef}
                type="text"
                autoFocus
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Type here to race..."
                value={inputVal}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                className="w-full bg-slate-950 border-2 border-emerald-500/50 rounded-2xl px-5 py-4 text-slate-100 font-mono text-lg focus:outline-none focus:border-emerald-400 transition-colors shadow-lg"
              />
              <div className="flex flex-wrap justify-between gap-2 text-xs font-mono text-slate-400 px-2">
                <span>
                  Net: <strong className="text-emerald-400">{myWpm} WPM</strong>
                </span>
                <span>
                  Raw: <strong className="text-slate-200">{myRawWpm} WPM</strong>
                </span>
                <span>
                  Accuracy: <strong className="text-amber-400">{myAccuracy}%</strong>
                </span>
                <span>
                  Progress: <strong className="text-slate-200">{myProgress}%</strong>
                </span>
                <span>
                  Word:{' '}
                  <strong>
                    {Math.min(currentWordIndex + 1, Math.max(1, words.length))} / {words.length}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* Post-Race Podium Showcase */}
          {showPodium && (
            <div className="p-6 bg-slate-950 border border-emerald-500/30 rounded-2xl text-center space-y-4 animate-in zoom-in-95 duration-200">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-3xl shadow-lg">
                🏆
              </div>

              <div>
                <h3 className="text-2xl font-black text-slate-100">
                  {!hasFinished
                    ? '⏱️ Race Time Expired'
                    : myAuthoritativeRank === 1
                    ? '🥇 1st Place Victory!'
                    : myAuthoritativeRank === 2
                    ? '🥈 2nd Place Podium!'
                    : myAuthoritativeRank === 3
                    ? '🥉 3rd Place Finish!'
                    : '🏁 Race Completed!'}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-1">
                  {hasFinished ? (
                    <>
                      You completed the race in{' '}
                      <strong>{frozenStats ? frozenStats.finishTimeSec : elapsedTime}s</strong> with{' '}
                      <strong>{frozenStats ? frozenStats.wpm : myWpm} Net WPM</strong> (
                      {frozenStats ? frozenStats.rawWpm : myRawWpm} Raw) at{' '}
                      <strong>{frozenStats ? frozenStats.accuracy : myAccuracy}% Accuracy</strong>.
                    </>
                  ) : (
                    <>
                      Final snapshot: <strong>{myWpm} Net WPM</strong> ({myRawWpm} Raw) at{' '}
                      <strong>{myAccuracy}% Accuracy</strong> ({myProgress}% completed).
                    </>
                  )}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl mx-auto pt-2">
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Net Speed</span>
                  <span className="text-xl font-black font-mono text-emerald-400">
                    {frozenStats ? frozenStats.wpm : myWpm} WPM
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Raw Speed</span>
                  <span className="text-xl font-black font-mono text-slate-200">
                    {frozenStats ? frozenStats.rawWpm : myRawWpm} WPM
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Accuracy</span>
                  <span className="text-xl font-black font-mono text-emerald-400">
                    {frozenStats ? frozenStats.accuracy : myAccuracy}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Finish Rank</span>
                  <span className="text-xl font-black font-mono text-amber-400">
                    {myAuthoritativeRank ? `#${myAuthoritativeRank}` : 'DNF'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
