import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useApp } from '../context/AppContext';
import { TEXT_LIBRARY } from '../data/textLibrary';
import {
  Trophy,
  Swords,
  Zap,
  Users,
  ArrowLeft,
  Sparkles,
  RotateCcw,
  Car,
  Bot,
  Play,
  Copy,
  Check,
  AlertCircle,
  ShieldAlert,
  Ban,
  X
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { soundController } from '../utils/audio';
import { trackEvent } from '../services/analyticsService';
import { TypeTestLoader } from './TypeTestLoader';
import { getRecentPassages, recordRecentPassage } from '../utils/recentPassages';
import {
  PlayerState,
  RoomPhase,
  RoomSnapshot,
  WsClientMessage,
  WsServerMessage,
  applyAuthoritativeRanks,
  computeTypingMetrics,
  detectTypingMalpractice,
  isPlayerDisqualified,
  normalizePassage,
  sanitizeRoomCode,
  sortRacersDeterministically,
} from '../utils/multiplayerMetrics';
import {
  BotSimulationState,
  createRealisticBot,
  resetBotSimulation,
  stepBotSimulation,
} from '../utils/multiplayerBots';

export type { PlayerState };

type BusyActionType = 'quick' | 'create' | 'join' | 'rematch' | null;
type TransportMode = 'ws' | 'realtime';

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

function generateLocalRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function generateLocalRaceId(): string {
  return `race_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function pickLocalLibraryPassage(recentTexts: string[]): string {
  const proseCategories = new Set(['story', 'article', 'paragraph', 'sprint30', 'vocabulary', 'career']);
  const pool = TEXT_LIBRARY.filter((item) => proseCategories.has(item.category))
    .map((item) => normalizePassage(item.text))
    .filter((text) => text.length >= 100);

  const recentSet = new Set(recentTexts.slice(-10));
  const unused = pool.filter((t) => !recentSet.has(t));
  const candidates = unused.length > 0 ? unused : pool;
  return candidates[Math.floor(Math.random() * candidates.length)] || normalizePassage(TEXT_LIBRARY[0].text);
}

async function fetchPassageWithFallback(recentTexts: string[]): Promise<{
  passage: string;
  source: 'gemini' | 'library';
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch('/api/multiplayer/passage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        difficulty: 'medium',
        excludeTexts: recentTexts.slice(-15),
      }),
      signal: controller.signal,
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.passage === 'string' && data.passage.trim().length >= 80) {
        return {
          passage: normalizePassage(data.passage),
          source: data.source === 'gemini' ? 'gemini' : 'library',
        };
      }
    }
  } catch {
    // Static host or offline: immediately fall back to built-in prose library
  } finally {
    clearTimeout(timer);
  }
  return {
    passage: pickLocalLibraryPassage(recentTexts),
    source: 'library',
  };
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

interface FallbackRoomRecord {
  snapshot: RoomSnapshot;
  bots: Map<string, BotSimulationState>;
  recentPassages: string[];
  countdownTimer: ReturnType<typeof setTimeout> | null;
  botInterval: ReturnType<typeof setInterval> | null;
  raceEndTimer: ReturnType<typeof setTimeout> | null;
  lastBotTickAt: number | null;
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
      className={`inline-block py-1 px-1.5 mr-1 rounded transition-colors ${
        isActive ? 'bg-slate-800/80 ring-1 ring-emerald-400/40' : ''
      }`}
    >
      {word.split('').map((char, cIdx) => {
        let charColor = 'text-slate-500';

        if (isActive) {
          if (cIdx < currentInput.length) {
            charColor =
              currentInput[cIdx] === char
                ? 'text-emerald-400'
                : 'text-rose-400';
          }
        } else if (typedWord !== undefined) {
          if (cIdx < typedWord.length) {
            charColor = typedWord[cIdx] === char ? 'text-emerald-400' : 'text-rose-400';
          } else {
            charColor =
              typedWord === word
                ? 'text-emerald-400'
                : 'text-rose-400/60 underline decoration-rose-500/40';
          }
        }

        const isCaretHere = isActive && cIdx === currentInput.length;

        return (
          <span key={cIdx} className="relative inline-block">
            {isCaretHere && (
              <span className="absolute -left-[1px] top-1 bottom-1 w-[2.5px] bg-emerald-400 animate-pulse rounded-full shadow-[0_0_8px_#10b981]" />
            )}
            <span className={`${charColor} font-medium rounded-sm`}>{char}</span>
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
  const { currentUser, soundEnabled, logViolation } = useApp();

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
  const [busyAction, setBusyAction] = useState<BusyActionType>(null);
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
  const [isDisqualified, setIsDisqualified] = useState<boolean>(false);
  const [disqualificationReason, setDisqualificationReason] = useState<string>('');
  const [frozenStats, setFrozenStats] = useState<FrozenFinishStats | null>(null);

  // Transport & fallback refs
  const transportModeRef = useRef<TransportMode>('ws');
  const wsRef = useRef<WebSocket | null>(null);
  const wsOpenedOnceRef = useRef<boolean>(false);
  const wsConnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingActionRef = useRef<WsClientMessage | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Realtime fallback refs (used automatically when /ws/multiplayer is unavailable, e.g. static hosting)
  const rtChannelRef = useRef<RealtimeChannel | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const joinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackRoomRef = useRef<FallbackRoomRecord | null>(null);

  // Race & UI timers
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
  const passageContainerRef = useRef<HTMLDivElement>(null);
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

  const clearActionTimers = useCallback(() => {
    if (wsConnectTimerRef.current) {
      clearTimeout(wsConnectTimerRef.current);
      wsConnectTimerRef.current = null;
    }
    if (actionSafetyTimerRef.current) {
      clearTimeout(actionSafetyTimerRef.current);
      actionSafetyTimerRef.current = null;
    }
  }, []);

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

  const clearFallbackRoomTimers = useCallback(() => {
    const room = fallbackRoomRef.current;
    if (!room) return;
    if (room.countdownTimer) clearTimeout(room.countdownTimer);
    if (room.botInterval) clearInterval(room.botInterval);
    if (room.raceEndTimer) clearTimeout(room.raceEndTimer);
    room.countdownTimer = null;
    room.botInterval = null;
    room.raceEndTimer = null;
  }, []);

  const teardownFallbackChannels = useCallback(() => {
    if (joinTimeoutRef.current) {
      clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }
    clearFallbackRoomTimers();
    fallbackRoomRef.current = null;
    if (rtChannelRef.current) {
      supabase.removeChannel(rtChannelRef.current).catch(() => {});
      rtChannelRef.current = null;
    }
    if (bcRef.current) {
      try {
        bcRef.current.close();
      } catch {
        // Ignore close error
      }
      bcRef.current = null;
    }
  }, [clearFallbackRoomTimers]);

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
    setIsDisqualified(false);
    setDisqualificationReason('');
    setFrozenStats(null);
    setElapsedTime(0);
    totalKeystrokesRef.current = 0;
    errorKeystrokesRef.current = 0;
    seqRef.current = 0;
    lastProgressSentAtRef.current = 0;
  }, [clearProgressThrottle]);

  const applyRoomSnapshot = useCallback(
    (snapshot: RoomSnapshot) => {
      clearActionTimers();
      if (joinTimeoutRef.current) {
        clearTimeout(joinTimeoutRef.current);
        joinTimeoutRef.current = null;
      }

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
      if (normalized) {
        recordRecentPassage(normalized);
      }

      setBusyAction(null);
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
      } else if (myRecord && isPlayerDisqualified(myRecord) && !hasFinishedRef.current) {
        setHasFinished(true);
        hasFinishedRef.current = true;
        setIsDisqualified(true);
        setDisqualificationReason(
          myRecord.disqualificationReason ||
            'Malpractice detected: excessive word skipping or invalid completion accuracy.'
        );
        setFrozenStats(null);
        setMyWpm(0);
        setMyRawWpm(myRecord.rawWpm ?? 0);
        setMyAccuracy(myRecord.accuracy);
        setMyProgress(myRecord.progress);
      } else if (myRecord?.status === 'finished' && !hasFinishedRef.current) {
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
        setIsDisqualified(false);
        setDisqualificationReason('');
        setFrozenStats(frozen);
        setMyWpm(frozen.wpm);
        setMyRawWpm(frozen.rawWpm);
        setMyAccuracy(frozen.accuracy);
        setMyProgress(myRecord.progress);
        setElapsedTime(Math.floor(finishSec));
      }

      if (snapshot.state === 'finished' && !hasFinishedRef.current) {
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
    [clearActionTimers, resetLocalTypingState]
  );

  // Broadcast helper for Realtime fallback transport (Supabase + BroadcastChannel with eventId deduplication)
  const broadcastRealtime = useCallback((eventName: string, payload: Record<string, unknown>) => {
    const eventId = `${activeUserRef.current.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const wrapped = { ...payload, eventId, senderId: activeUserRef.current.id };
    if (seenEventIdsRef.current.size > 400) seenEventIdsRef.current.clear();
    seenEventIdsRef.current.add(eventId);

    if (rtChannelRef.current) {
      rtChannelRef.current
        .send({ type: 'broadcast', event: eventName, payload: wrapped })
        .catch(() => {});
    }
    if (bcRef.current) {
      try {
        bcRef.current.postMessage({ event: eventName, payload: wrapped });
      } catch {
        // Ignore closed channel
      }
    }
  }, []);

  const broadcastFallbackSnapshot = useCallback(
    (room: FallbackRoomRecord) => {
      const ranked = applyAuthoritativeRanks(room.snapshot.players).map((p) => ({
        ...p,
        isHost: p.id === room.snapshot.hostId,
      }));
      room.snapshot = {
        ...room.snapshot,
        players: ranked,
        serverNow: Date.now(),
      };
      applyRoomSnapshot(room.snapshot);
      broadcastRealtime('room_snapshot', { snapshot: room.snapshot });
    },
    [applyRoomSnapshot, broadcastRealtime]
  );

  const startFallbackCountdown = useCallback(
    (room: FallbackRoomRecord) => {
      clearFallbackRoomTimers();
      const now = Date.now();
      const raceStart = now + 3500;
      const raceEnd = raceStart + room.snapshot.maxDurationSec * 1000;

      const resetPlayers = room.snapshot.players.map((p) => {
        const botSim = room.bots.get(p.id);
        if (botSim) return resetBotSimulation(botSim);
        return {
          ...p,
          progress: 0,
          wpm: 0,
          rawWpm: 0,
          accuracy: 100,
          correctChars: 0,
          incorrectChars: 0,
          totalTypedChars: 0,
          status: 'waiting' as const,
          disqualified: false,
          disqualificationReason: undefined,
          finishTimeMs: undefined,
          finishRank: undefined,
          lastSeq: 0,
        };
      });

      room.snapshot = {
        ...room.snapshot,
        state: 'countdown',
        countdownStartAt: now,
        raceStartAt: raceStart,
        raceEndAt: raceEnd,
        players: resetPlayers,
      };
      broadcastFallbackSnapshot(room);

      room.countdownTimer = setTimeout(() => {
        if (fallbackRoomRef.current !== room) return;
        const startNow = Date.now();
        room.snapshot = {
          ...room.snapshot,
          state: 'racing',
          players: room.snapshot.players.map((p) => ({ ...p, status: 'racing' })),
        };
        room.lastBotTickAt = room.snapshot.raceStartAt ?? startNow;
        broadcastFallbackSnapshot(room);

        if (room.bots.size > 0) {
          room.botInterval = setInterval(() => {
            if (fallbackRoomRef.current !== room || room.snapshot.state !== 'racing') return;
            const tickNow = Date.now();
            const deltaMs = Math.max(0, tickNow - (room.lastBotTickAt ?? tickNow));
            const elapsedMs = Math.max(0, tickNow - (room.snapshot.raceStartAt ?? tickNow));
            room.lastBotTickAt = tickNow;

            let allDone = true;
            const updatedPlayers = room.snapshot.players.map((p) => {
              const sim = room.bots.get(p.id);
              if (!sim) {
                if (p.status !== 'finished' && !isPlayerDisqualified(p)) allDone = false;
                return p;
              }
              const nextBot = stepBotSimulation(sim, room.snapshot.passage, deltaMs, elapsedMs);
              if (!sim.finished) allDone = false;
              return nextBot;
            });

            room.snapshot.players = applyAuthoritativeRanks(updatedPlayers);
            setPlayers(sortRacersDeterministically(room.snapshot.players));
            broadcastRealtime('players_update', {
              roomCode: room.snapshot.roomCode,
              raceId: room.snapshot.raceId,
              players: room.snapshot.players,
            });

            if (allDone) {
              clearFallbackRoomTimers();
              room.snapshot.state = 'finished';
              broadcastFallbackSnapshot(room);
            }
          }, 250);
        }

        room.raceEndTimer = setTimeout(() => {
          if (fallbackRoomRef.current !== room || room.snapshot.state === 'finished') return;
          clearFallbackRoomTimers();
          room.snapshot.state = 'finished';
          broadcastFallbackSnapshot(room);
        }, room.snapshot.maxDurationSec * 1000);
      }, 3500);
    },
    [broadcastFallbackSnapshot, broadcastRealtime, clearFallbackRoomTimers]
  );

  const openFallbackChannels = useCallback(
    (code: string, onSubscribed?: () => void) => {
      teardownFallbackChannels();

      const handleEvent = (eventName: string, payload: Record<string, unknown>) => {
        if (!payload || typeof payload !== 'object') return;
        const eventId = typeof payload.eventId === 'string' ? payload.eventId : '';
        if (eventId) {
          if (seenEventIdsRef.current.has(eventId)) return;
          seenEventIdsRef.current.add(eventId);
        }
        if (payload.senderId === activeUserRef.current.id) return;

        const room = fallbackRoomRef.current;

        if (eventName === 'join_request') {
          const incoming = payload.player as { id?: string; name?: string; avatarIcon?: string } | undefined;
          if (!room || room.snapshot.hostId !== activeUserRef.current.id || !incoming?.id) return;
          const exists = room.snapshot.players.some((p) => p.id === incoming.id);
          if (!exists) {
            room.snapshot.players.push({
              id: incoming.id,
              name: incoming.name || 'Racer',
              avatarIcon: incoming.avatarIcon || 'car',
              progress: 0,
              wpm: 0,
              rawWpm: 0,
              accuracy: 100,
              correctChars: 0,
              incorrectChars: 0,
              totalTypedChars: 0,
              status: room.snapshot.state === 'racing' ? 'racing' : 'waiting',
              isHost: false,
              connected: true,
              lastSeq: 0,
            });
          } else {
            room.snapshot.players = room.snapshot.players.map((p) =>
              p.id === incoming.id ? { ...p, connected: true } : p
            );
          }
          broadcastFallbackSnapshot(room);
        } else if (eventName === 'room_snapshot') {
          const snap = payload.snapshot as RoomSnapshot | undefined;
          if (snap && snap.roomCode === code) {
            applyRoomSnapshot(snap);
          }
        } else if (eventName === 'players_update') {
          if (payload.roomCode !== code || payload.raceId !== raceIdRef.current) return;
          const incomingPlayers = payload.players as PlayerState[] | undefined;
          if (Array.isArray(incomingPlayers)) {
            setPlayers(sortRacersDeterministically(incomingPlayers));
          }
        } else if (eventName === 'player_state') {
          const playerUpdate = payload.player as PlayerState | undefined;
          if (!playerUpdate || payload.raceId !== raceIdRef.current) return;
          if (room && room.snapshot.hostId === activeUserRef.current.id) {
            room.snapshot.players = applyAuthoritativeRanks(
              room.snapshot.players.map((p) => (p.id === playerUpdate.id ? playerUpdate : p))
            );
            setPlayers(sortRacersDeterministically(room.snapshot.players));
            broadcastRealtime('players_update', {
              roomCode: room.snapshot.roomCode,
              raceId: room.snapshot.raceId,
              players: room.snapshot.players,
            });
            const allHumanBotsDone = room.snapshot.players.every(
              (p) => p.status === 'finished' || isPlayerDisqualified(p)
            );
            if (allHumanBotsDone && room.snapshot.state === 'racing') {
              clearFallbackRoomTimers();
              room.snapshot.state = 'finished';
              broadcastFallbackSnapshot(room);
            }
          } else {
            setPlayers((prev) =>
              sortRacersDeterministically(
                prev.map((p) => (p.id === playerUpdate.id ? playerUpdate : p))
              )
            );
          }
        } else if (eventName === 'leave_notice') {
          const leftId = typeof payload.playerId === 'string' ? payload.playerId : '';
          if (!leftId) return;
          if (room && room.snapshot.hostId === activeUserRef.current.id) {
            room.snapshot.players = room.snapshot.players.filter((p) => p.id !== leftId);
            broadcastFallbackSnapshot(room);
          } else {
            setPlayers((prev) => sortRacersDeterministically(prev.filter((p) => p.id !== leftId)));
          }
        }
      };

      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const bc = new BroadcastChannel(`testtype-mp-fallback-${code}`);
        bc.onmessage = (e) => {
          if (e.data?.event) handleEvent(e.data.event, e.data.payload);
        };
        bcRef.current = bc;
      }

      if (isSupabaseConfigured()) {
        const ch = supabase
          .channel(`mp-room-${code}`)
          .on('broadcast', { event: 'join_request' }, (e) => handleEvent('join_request', e.payload))
          .on('broadcast', { event: 'room_snapshot' }, (e) => handleEvent('room_snapshot', e.payload))
          .on('broadcast', { event: 'players_update' }, (e) => handleEvent('players_update', e.payload))
          .on('broadcast', { event: 'player_state' }, (e) => handleEvent('player_state', e.payload))
          .on('broadcast', { event: 'leave_notice' }, (e) => handleEvent('leave_notice', e.payload))
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              onSubscribed?.();
            }
          });
        rtChannelRef.current = ch;
      } else {
        onSubscribed?.();
      }
    },
    [
      applyRoomSnapshot,
      broadcastFallbackSnapshot,
      broadcastRealtime,
      clearFallbackRoomTimers,
      teardownFallbackChannels,
    ]
  );

  const executeFallbackAction = useCallback(
    async (action: WsClientMessage) => {
      transportModeRef.current = 'realtime';
      clearActionTimers();

      if (action.type === 'create_room' || action.type === 'quick_race') {
        const code = generateLocalRoomCode();
        const { passage, source } = await fetchPassageWithFallback(getRecentPassages());
        if (isUnmountedRef.current) return;
        recordRecentPassage(passage);

        const hostPlayer: PlayerState = {
          id: activeUserRef.current.id,
          name: activeUserRef.current.name,
          avatarIcon: activeUserRef.current.avatarIcon,
          progress: 0,
          wpm: 0,
          rawWpm: 0,
          accuracy: 100,
          correctChars: 0,
          incorrectChars: 0,
          totalTypedChars: 0,
          status: 'waiting',
          isHost: true,
          connected: true,
          lastSeq: 0,
        };

        const bots = new Map<string, BotSimulationState>();
        const initialPlayers: PlayerState[] = [hostPlayer];
        if (action.type === 'quick_race') {
          const usedNames = new Set([hostPlayer.name]);
          const botCountTarget = action.botCount ?? 3;
          for (let i = 0; i < botCountTarget; i++) {
            const { player, sim } = createRealisticBot(i, usedNames);
            bots.set(sim.id, sim);
            initialPlayers.push(player);
          }
        }

        const room: FallbackRoomRecord = {
          snapshot: {
            roomCode: code,
            raceId: generateLocalRaceId(),
            hostId: hostPlayer.id,
            state: 'waiting',
            passage,
            passageSource: source,
            passageDifficulty: 'medium',
            countdownStartAt: null,
            raceStartAt: null,
            raceEndAt: null,
            maxDurationSec: 180,
            serverNow: Date.now(),
            players: initialPlayers,
          },
          bots,
          recentPassages: [passage],
          countdownTimer: null,
          botInterval: null,
          raceEndTimer: null,
          lastBotTickAt: null,
        };

        openFallbackChannels(code);
        fallbackRoomRef.current = room;
        applyRoomSnapshot(room.snapshot);

        if (action.type === 'quick_race') {
          startFallbackCountdown(room);
        }
        return;
      }

      if (action.type === 'join_room') {
        const code = sanitizeRoomCode(action.roomCode);
        let joined = false;
        openFallbackChannels(code, () => {
          if (joined) return;
          joined = true;
          broadcastRealtime('join_request', { player: activeUserRef.current });
        });
        // Also immediately announce over local BroadcastChannel
        setTimeout(() => {
          broadcastRealtime('join_request', { player: activeUserRef.current });
        }, 120);

        joinTimeoutRef.current = setTimeout(() => {
          if (roomCodeRef.current !== code) {
            teardownFallbackChannels();
            setBusyAction(null);
            setErrorMessage(`Room "${code}" was not found.`);
          }
        }, 3500);
        return;
      }

      setBusyAction(null);
    },
    [
      applyRoomSnapshot,
      broadcastRealtime,
      clearActionTimers,
      openFallbackChannels,
      startFallbackCountdown,
      teardownFallbackChannels,
    ]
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
    (initialAction?: WsClientMessage, activeBusy: BusyActionType = null) => {
      if (initialAction) {
        pendingActionRef.current = initialAction;
      }

      if (transportModeRef.current === 'realtime' && initialAction) {
        void executeFallbackAction(initialAction);
        pendingActionRef.current = null;
        return;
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
      clearActionTimers();

      // Guarantee button never stays stuck loading if WS hangs
      if (activeBusy) {
        actionSafetyTimerRef.current = setTimeout(() => {
          if (isUnmountedRef.current) return;
          const queued = pendingActionRef.current;
          if (queued && wsRef.current?.readyState !== WebSocket.OPEN) {
            pendingActionRef.current = null;
            void executeFallbackAction(queued);
          } else {
            setBusyAction((curr) => {
              if (curr) {
                setErrorMessage('Request timed out. Please try again.');
                return null;
              }
              return curr;
            });
          }
        }, 7000);
      }

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildWsUrl());
      } catch {
        const queued = pendingActionRef.current;
        pendingActionRef.current = null;
        if (queued) {
          void executeFallbackAction(queued);
        } else {
          setBusyAction(null);
        }
        return;
      }

      wsRef.current = ws;
      let openedThisSocket = false;

      // If WebSocket cannot open within 2.5s (e.g. static deploy or blocked proxy), auto-switch to Supabase Realtime fallback
      wsConnectTimerRef.current = setTimeout(() => {
        if (openedThisSocket || isUnmountedRef.current || wsRef.current !== ws) return;
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        if (wsRef.current === ws) wsRef.current = null;
        const queued = pendingActionRef.current;
        pendingActionRef.current = null;
        if (queued) {
          void executeFallbackAction(queued);
        } else {
          setBusyAction(null);
        }
      }, 2500);

      ws.onopen = () => {
        openedThisSocket = true;
        wsOpenedOnceRef.current = true;
        transportModeRef.current = 'ws';
        if (wsConnectTimerRef.current) {
          clearTimeout(wsConnectTimerRef.current);
          wsConnectTimerRef.current = null;
        }
        if (isUnmountedRef.current || wsRef.current !== ws) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setIsReconnecting(false);

        ws.send(JSON.stringify({ type: 'ping', clientSentAt: Date.now() } satisfies WsClientMessage));

        if (pendingActionRef.current) {
          ws.send(JSON.stringify(pendingActionRef.current));
          pendingActionRef.current = null;
        } else if (roomCodeRef.current) {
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
          if (msg.roomCode !== roomCodeRef.current || msg.raceId !== raceIdRef.current) {
            return;
          }
          setPlayers(sortRacersDeterministically(msg.players));
          const updatedMe = msg.players.find((p) => p.id === activeUserRef.current.id);
          if (updatedMe && isPlayerDisqualified(updatedMe)) {
            setHasFinished(true);
            hasFinishedRef.current = true;
            setIsDisqualified(true);
            setDisqualificationReason(
              updatedMe.disqualificationReason ||
                'Malpractice detected: excessive word skipping or invalid completion accuracy.'
            );
            setFrozenStats(null);
          }
        } else if (msg.type === 'error') {
          clearActionTimers();
          setBusyAction(null);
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
        if (wsConnectTimerRef.current) {
          clearTimeout(wsConnectTimerRef.current);
          wsConnectTimerRef.current = null;
        }
        if (pingIntervalRef.current) {
          clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (isUnmountedRef.current) return;

        // If this connection never opened while user triggered a lobby action, immediately fall back instead of hanging!
        if (!openedThisSocket && pendingActionRef.current) {
          const queued = pendingActionRef.current;
          pendingActionRef.current = null;
          void executeFallbackAction(queued);
          return;
        }

        if (roomCodeRef.current && wsOpenedOnceRef.current) {
          setIsReconnecting(true);
          const attempt = reconnectAttemptRef.current;
          reconnectAttemptRef.current = Math.min(attempt + 1, 5);
          const delayMs = Math.min(8000, 500 * Math.pow(2, attempt));
          reconnectTimerRef.current = setTimeout(() => {
            if (!isUnmountedRef.current && roomCodeRef.current) {
              connectSocket();
            }
          }, delayMs);
        } else {
          clearActionTimers();
          pendingActionRef.current = null;
          setBusyAction(null);
        }
      };

      ws.onerror = () => {
        // Handled cleanly in onclose
      };
    },
    [applyRoomSnapshot, clearActionTimers, executeFallbackAction]
  );

  // Full cleanup on unmount
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      clearActionTimers();
      clearCountdownTimer();
      clearRaceTimer();
      clearProgressThrottle();
      teardownFallbackChannels();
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
  }, [clearActionTimers, clearCountdownTimer, clearProgressThrottle, clearRaceTimer, teardownFallbackChannels]);

  // Synchronized countdown timer driven by authoritative raceStartAt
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

        const updatedMe: PlayerState = {
          id: activeUserRef.current.id,
          name: activeUserRef.current.name,
          avatarIcon: activeUserRef.current.avatarIcon,
          progress: metrics.progress,
          wpm: metrics.netWpm,
          rawWpm: metrics.rawWpm,
          accuracy: metrics.accuracy,
          correctChars: metrics.correctChars,
          incorrectChars: metrics.incorrectChars,
          totalTypedChars: metrics.totalTypedChars,
          status: 'racing',
          isHost: hostId === activeUserRef.current.id,
          connected: true,
          lastSeq: seqRef.current,
        };

        setPlayers((prev) =>
          sortRacersDeterministically(
            prev.map((p) =>
              p.id === activeUserRef.current.id && p.status !== 'finished' ? updatedMe : p
            )
          )
        );

        if (transportModeRef.current === 'realtime') {
          const room = fallbackRoomRef.current;
          if (room && room.snapshot.hostId === activeUserRef.current.id) {
            room.snapshot.players = applyAuthoritativeRanks(
              room.snapshot.players.map((p) => (p.id === updatedMe.id ? updatedMe : p))
            );
            broadcastRealtime('players_update', {
              roomCode: room.snapshot.roomCode,
              raceId: room.snapshot.raceId,
              players: room.snapshot.players,
            });
          } else {
            broadcastRealtime('player_state', {
              raceId: raceIdRef.current,
              player: updatedMe,
            });
          }
          return;
        }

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
    [broadcastRealtime, clearProgressThrottle, getServerNow, hostId, sendWs]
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

      const malpractice = detectTypingMalpractice({
        accuracy: finalMetrics.accuracy,
        progress: finalMetrics.progress,
        wpm: finalMetrics.netWpm,
        typedWords: finalTypedWords,
        targetWords: wordsRef.current,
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
      setTypedWords(finalTypedWords);
      typedWordsRef.current = finalTypedWords;
      setInputVal('');
      inputValRef.current = '';
      setMyAccuracy(frozen.accuracy);
      setMyProgress(finalMetrics.progress);
      setElapsedTime(Math.floor(finishTimeSec));

      if (malpractice.isMalpractice) {
        setIsDisqualified(true);
        setDisqualificationReason(malpractice.reason);
        setFrozenStats(null);
        setMyWpm(0);
        setMyRawWpm(frozen.rawWpm);
      } else {
        setIsDisqualified(false);
        setDisqualificationReason('');
        setFrozenStats(frozen);
        setMyWpm(frozen.wpm);
        setMyRawWpm(frozen.rawWpm);
      }

      seqRef.current += 1;

      if (malpractice.isMalpractice) {
        const userRoll =
          (currentUser as any)?.rollNo ||
          (currentUser?.role ? currentUser.role.toUpperCase() : 'GUEST');
        logViolation(
          raceIdRef.current || `mp-${Date.now()}`,
          activeUserRef.current.id,
          'malpractice_disqualified',
          {
            studentName: activeUserRef.current.name,
            rollNo: userRoll,
            testTitle: `Multiplayer Speed Arena (Room ${roomCodeRef.current || 'LOCAL'})`,
            roomCode: roomCodeRef.current,
            reason: malpractice.reason,
            wpm: frozen.wpm,
            rawWpm: frozen.rawWpm,
            accuracy: frozen.accuracy,
            progress: finalMetrics.progress,
          }
        ).catch(() => {});
      }

      if (transportModeRef.current === 'realtime') {
        const finishedMe: PlayerState = {
          id: activeUserRef.current.id,
          name: activeUserRef.current.name,
          avatarIcon: activeUserRef.current.avatarIcon,
          progress: finalMetrics.progress,
          wpm: frozen.wpm,
          rawWpm: frozen.rawWpm,
          accuracy: frozen.accuracy,
          correctChars: frozen.correctChars,
          incorrectChars: frozen.incorrectChars,
          totalTypedChars: frozen.totalTypedChars,
          status: malpractice.isMalpractice ? 'disqualified' : 'finished',
          disqualified: malpractice.isMalpractice,
          disqualificationReason: malpractice.isMalpractice ? malpractice.reason : undefined,
          finishTimeMs: malpractice.isMalpractice ? undefined : elapsedMs,
          isHost: hostId === activeUserRef.current.id,
          connected: true,
          lastSeq: seqRef.current,
        };
        const room = fallbackRoomRef.current;
        if (room && room.snapshot.hostId === activeUserRef.current.id) {
          room.snapshot.players = applyAuthoritativeRanks(
            room.snapshot.players.map((p) => (p.id === finishedMe.id ? finishedMe : p))
          );
          setPlayers(sortRacersDeterministically(room.snapshot.players));
          broadcastRealtime('players_update', {
            roomCode: room.snapshot.roomCode,
            raceId: room.snapshot.raceId,
            players: room.snapshot.players,
          });
          if (
            room.snapshot.players.every(
              (p) => p.status === 'finished' || isPlayerDisqualified(p)
            )
          ) {
            clearFallbackRoomTimers();
            room.snapshot.state = 'finished';
            broadcastFallbackSnapshot(room);
          }
        } else {
          setPlayers((prev) =>
            applyAuthoritativeRanks(prev.map((p) => (p.id === finishedMe.id ? finishedMe : p)))
          );
          broadcastRealtime('player_state', {
            raceId: raceIdRef.current,
            player: finishedMe,
          });
        }
      } else {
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
      }

      trackEvent(
        malpractice.isMalpractice ? 'multiplayer_race_disqualified' : 'multiplayer_race_finished',
        {
          final_wpm: frozen.wpm,
          raw_wpm: frozen.rawWpm,
          accuracy: frozen.accuracy,
          finish_time_ms: elapsedMs,
          total_players: players.length,
          disqualified: malpractice.isMalpractice,
        },
        'multiplayer'
      );

      if (!malpractice.isMalpractice) {
        try {
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 },
          });
        } catch {
          // Ignore confetti errors in headless contexts
        }
      }
    },
    [
      broadcastFallbackSnapshot,
      broadcastRealtime,
      clearFallbackRoomTimers,
      clearProgressThrottle,
      currentUser,
      getServerNow,
      hostId,
      logViolation,
      players.length,
      sendWs,
    ]
  );

  // Room actions
  const handleCreateRoom = () => {
    setErrorMessage(null);
    setBusyAction('create');
    connectSocket(
      {
        type: 'create_room',
        player: activeUserRef.current,
        difficulty: 'medium',
        excludeTexts: getRecentPassages(),
      },
      'create'
    );
  };

  const handleJoinRoom = () => {
    const code = sanitizeRoomCode(joinCodeInput);
    if (code.length < 4) {
      setErrorMessage('Please enter a valid room code.');
      return;
    }
    setErrorMessage(null);
    setBusyAction('join');
    connectSocket(
      {
        type: 'join_room',
        roomCode: code,
        player: activeUserRef.current,
      },
      'join'
    );
  };

  const handleStartQuickRaceWithBots = () => {
    setErrorMessage(null);
    setBusyAction('quick');
    connectSocket(
      {
        type: 'quick_race',
        player: activeUserRef.current,
        difficulty: 'medium',
        botCount: 3,
        excludeTexts: getRecentPassages(),
      },
      'quick'
    );
  };

  const handleAddBots = () => {
    if (!roomCode) return;
    if (transportModeRef.current === 'realtime') {
      const room = fallbackRoomRef.current;
      if (!room || room.snapshot.state !== 'waiting') return;
      const existingNames = new Set(room.snapshot.players.map((p) => p.name));
      const toAdd = Math.min(3, Math.max(0, 5 - room.bots.size));
      for (let i = 0; i < toAdd; i++) {
        const { player, sim } = createRealisticBot(room.bots.size + i, existingNames);
        room.bots.set(sim.id, sim);
        room.snapshot.players.push(player);
      }
      broadcastFallbackSnapshot(room);
      return;
    }
    sendWs({ type: 'add_bots', roomCode, count: 3 });
  };

  const handleRemoveBot = (botId: string) => {
    if (!roomCode) return;
    if (transportModeRef.current === 'realtime') {
      const room = fallbackRoomRef.current;
      if (!room || room.snapshot.state !== 'waiting') return;
      room.bots.delete(botId);
      room.snapshot.players = room.snapshot.players.filter((p) => p.id !== botId);
      broadcastFallbackSnapshot(room);
      return;
    }
    sendWs({ type: 'remove_bot', roomCode, botId });
  };

  const handleStartRace = () => {
    if (!roomCode) return;
    if (transportModeRef.current === 'realtime') {
      const room = fallbackRoomRef.current;
      if (!room || room.snapshot.state !== 'waiting') return;
      startFallbackCountdown(room);
      return;
    }
    sendWs({ type: 'start_race', roomCode });
  };

  const handlePlayAgain = async () => {
    if (!roomCode) return;
    setBusyAction('rematch');
    if (transportModeRef.current === 'realtime') {
      const room = fallbackRoomRef.current;
      if (!room) {
        setBusyAction(null);
        return;
      }
      clearFallbackRoomTimers();
      const mergedRecent = Array.from(new Set([...room.recentPassages, ...getRecentPassages()]));
      const { passage, source } = await fetchPassageWithFallback(mergedRecent);
      if (isUnmountedRef.current || fallbackRoomRef.current !== room) return;
      recordRecentPassage(passage);
      room.recentPassages.push(passage);
      if (room.recentPassages.length > 20) room.recentPassages.shift();

      const resetPlayers = room.snapshot.players.map((p) => {
        const botSim = room.bots.get(p.id);
        if (botSim) return resetBotSimulation(botSim);
        return {
          ...p,
          progress: 0,
          wpm: 0,
          rawWpm: 0,
          accuracy: 100,
          correctChars: 0,
          incorrectChars: 0,
          totalTypedChars: 0,
          status: 'waiting' as const,
          disqualified: false,
          disqualificationReason: undefined,
          finishTimeMs: undefined,
          finishRank: undefined,
          lastSeq: 0,
        };
      });

      room.snapshot = {
        ...room.snapshot,
        raceId: generateLocalRaceId(),
        state: 'waiting',
        passage,
        passageSource: source,
        countdownStartAt: null,
        raceStartAt: null,
        raceEndAt: null,
        players: resetPlayers,
      };
      broadcastFallbackSnapshot(room);
      return;
    }
    sendWs({ type: 'reset_race', roomCode, excludeTexts: getRecentPassages() });
  };

  const handleLeaveRoom = () => {
    if (roomCodeRef.current) {
      if (transportModeRef.current === 'realtime') {
        broadcastRealtime('leave_notice', { playerId: activeUserRef.current.id });
      } else {
        sendWs({ type: 'leave_room', roomCode: roomCodeRef.current });
      }
    }
    pendingActionRef.current = null;
    clearActionTimers();
    clearCountdownTimer();
    clearRaceTimer();
    teardownFallbackChannels();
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
    setBusyAction(null);
    setIsReconnecting(false);
    setErrorMessage(null);
    setRoomState('joining');
    roomStateRef.current = 'joining';
  };

  // Word submission helper (Space / Enter)
  const submitCurrentWord = useCallback(
    (wordValue: string) => {
      if (roomStateRef.current !== 'racing' || hasFinishedRef.current) return;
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

    if (rawVal.endsWith(' ') && !rawVal.startsWith(' ')) {
      submitCurrentWord(rawVal.slice(0, -1));
      return;
    }

    const sanitizedVal = rawVal.replace(/\s/g, '');
    const prevVal = inputValRef.current;
    const targetWord = wordsRef.current[currentWordIndex] ?? '';

    if (sanitizedVal.length > targetWord.length + 15) {
      return;
    }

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

    const isLastWord = currentWordIndex === wordsRef.current.length - 1;
    if (isLastWord && sanitizedVal.length > 0 && sanitizedVal === targetWord) {
      const finalTypedWords = [...typedWordsRef.current];
      finalTypedWords[currentWordIndex] = sanitizedVal;
      completeLocalRace(finalTypedWords);
      return;
    }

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
    const container = passageContainerRef.current;
    if (!container) return;
    if (currentWordIndex === 0) {
      container.scrollTop = 0;
      return;
    }
    const activeEl = activeWordRef.current;
    if (!activeEl) return;

    const topRel = activeEl.offsetTop - container.offsetTop;
    const bottomRel = topRel + activeEl.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;

    if (bottomRel > viewBottom - 16) {
      container.scrollTo({
        top: Math.max(0, topRel - 40),
        behavior: 'smooth',
      });
    } else if (topRel < viewTop + 8) {
      container.scrollTo({
        top: Math.max(0, topRel - 12),
        behavior: 'smooth',
      });
    }
  }, [currentWordIndex]);

  const sortedPlayers = useMemo(() => sortRacersDeterministically(players), [players]);
  const liveRankMap = useMemo(() => {
    const map = new Map<string, number>();
    let rank = 1;
    sortedPlayers.forEach((p) => {
      if (isPlayerDisqualified(p)) return;
      map.set(p.id, p.finishRank ?? rank);
      rank += 1;
    });
    return map;
  }, [sortedPlayers]);

  // Keep fixed lane rows while racing so lanes never jump up and down every 250ms; sort by rank once finished
  const displayTrackPlayers = useMemo(() => {
    if (roomState === 'finished' || hasFinished) return sortedPlayers;
    return [...players].sort((a, b) => {
      if (a.id === activeUser.id && b.id !== activeUser.id) return -1;
      if (b.id === activeUser.id && a.id !== activeUser.id) return 1;
      if (a.isHost && !b.isHost) return -1;
      if (b.isHost && !a.isHost) return 1;
      if (!a.isBot && b.isBot) return -1;
      if (a.isBot && !b.isBot) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [players, sortedPlayers, roomState, hasFinished, activeUser.id]);

  const isHost = hostId === activeUser.id;
  const myPlayerRecord = useMemo(
    () => sortedPlayers.find((p) => p.id === activeUser.id),
    [sortedPlayers, activeUser.id]
  );
  const amIDisqualified =
    isDisqualified || Boolean(myPlayerRecord && isPlayerDisqualified(myPlayerRecord));
  const myAuthoritativeRank = amIDisqualified ? null : myPlayerRecord?.finishRank ?? null;
  const botCount = useMemo(() => players.filter((p) => p.isBot).length, [players]);
  const showPodium = hasFinished || roomState === 'finished';

  const loaderStatusText =
    busyAction === 'quick'
      ? 'Preparing quick race & AI racers...'
      : busyAction === 'create'
      ? 'Creating synchronized race room...'
      : busyAction === 'join'
      ? 'Joining race room...'
      : busyAction === 'rematch'
      ? 'Generating a fresh race passage...'
      : '';

  // SCREEN 1: ROOM CREATION & JOINING SCREEN
  if (roomState === 'joining') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-8 animate-in fade-in duration-300">
        {busyAction !== null && (
          <TypeTestLoader variant="fullscreen" status={loaderStatusText} />
        )}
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
            disabled={busyAction !== null}
            onClick={handleStartQuickRaceWithBots}
            className="z-10 px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-sm transition-all shadow-xl shadow-emerald-500/30 flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Quick Race Now</span>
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
              disabled={busyAction !== null}
              onClick={handleCreateRoom}
              className="w-full py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-100 font-bold text-sm transition-all border border-slate-700 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Zap className="w-4 h-4 text-emerald-400 fill-current" />
              <span>Create Room Code</span>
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
                  if (e.key === 'Enter' && joinCodeInput.trim().length >= 6 && busyAction === null) {
                    handleJoinRoom();
                  }
                }}
                maxLength={6}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-center text-xl text-emerald-300 font-mono font-black tracking-widest focus:outline-none focus:border-emerald-500 transition-colors uppercase placeholder:text-slate-700"
              />
            </div>
            <button
              disabled={joinCodeInput.trim().length < 6 || busyAction !== null}
              onClick={handleJoinRoom}
              className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:hover:bg-emerald-500 text-slate-950 font-black text-sm transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>Enter Race Room</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 2: ACTIVE MULTIPLAYER ARENA (Lobby, Countdown, Racing, Finished)
  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6 animate-in fade-in duration-300">
      {busyAction === 'rematch' && (
        <TypeTestLoader variant="fullscreen" status={loaderStatusText} />
      )}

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

          {roomState === 'countdown' && (
            <div className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono font-black text-xs tabular-nums flex items-center gap-2">
              <span className="uppercase tracking-wider">Starting in</span>
              <span className="text-base text-emerald-400 min-w-[2.5ch] text-center">
                {countdown > 0 ? countdown : 'GO!'}
              </span>
            </div>
          )}

          {showPodium && isHost && (
            <button
              disabled={busyAction === 'rematch'}
              onClick={handlePlayAgain}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Race Again</span>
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

      {/* MULTIPLAYER RACE TRACK (fixed lane rows & tabular-nums eliminate vertical/horizontal jiggling) */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-3.5">
        <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-mono">
          <span className="text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
            <Car className="w-4 h-4 text-emerald-400" />
            Live Race Distance & Speed
          </span>
          <div className="flex items-center gap-4 text-slate-400 tabular-nums">
            <span className="inline-block min-w-[6ch]">⏱️ {formatDuration(elapsedTime)}</span>
            {remainingTime !== null && (roomState === 'racing' || roomState === 'countdown') && (
              <span className="text-slate-500 inline-block min-w-[10ch]">
                Left: {formatDuration(remainingTime)}
              </span>
            )}
            <span>🏁 Finish Line</span>
          </div>
        </div>

        {/* Individual Player Lanes */}
        <div className="space-y-2.5">
          {displayTrackPlayers.map((player) => {
            const isMe = player.id === activeUser.id;
            const isDisconnected = !player.isBot && player.connected === false;
            const isPlayerDQ = isPlayerDisqualified(player);
            const tierLabel = player.botTier ? BOT_TIER_LABELS[player.botTier] : null;
            const liveRank = liveRankMap.get(player.id);

            return (
              <div
                key={player.id}
                className={`p-3 rounded-2xl border ${
                  isPlayerDQ
                    ? 'bg-rose-950/25 border-rose-500/50 shadow-md shadow-rose-950/20'
                    : isMe
                    ? 'bg-slate-950 border-emerald-500/40 shadow-md shadow-emerald-950/20'
                    : 'bg-slate-950/60 border-slate-800/80'
                } ${isDisconnected ? 'opacity-60' : ''}`}
              >
                <div className="flex flex-wrap justify-between items-center gap-2 text-xs mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {(roomState === 'racing' || roomState === 'finished' || hasFinished) && (
                      isPlayerDQ ? (
                        <span className="w-6 text-center text-[10px] font-mono font-black text-rose-400">
                          DQ
                        </span>
                      ) : liveRank !== undefined ? (
                        <span className="w-6 text-center text-[10px] font-mono font-bold tabular-nums text-slate-400">
                          #{liveRank}
                        </span>
                      ) : null
                    )}
                    <span className="text-base shrink-0">{renderAvatarEmoji(player.avatarIcon)}</span>
                    <span className={`font-bold truncate ${isPlayerDQ ? 'text-rose-300' : isMe ? 'text-emerald-300' : 'text-slate-200'}`}>
                      {player.name} {isMe && '(You)'}
                    </span>
                    {player.isHost && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                        HOST
                      </span>
                    )}
                    {player.isBot && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
                        {tierLabel ? `AI · ${tierLabel}` : 'AI BOT'}
                      </span>
                    )}
                    {isDisconnected && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 shrink-0">
                        Reconnecting
                      </span>
                    )}
                    {roomState === 'waiting' && isHost && player.isBot && (
                      <button
                        onClick={() => handleRemoveBot(player.id)}
                        className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                        title="Remove bot"
                        aria-label={`Remove ${player.name}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Fixed-width right-aligned stat cells prevent horizontal jiggling */}
                  <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
                    <span className={`${isPlayerDQ ? 'text-rose-400/70 line-through' : 'text-emerald-400'} font-bold w-16 text-right`}>
                      {player.wpm} WPM
                    </span>
                    <span className="text-slate-500 hidden sm:inline-block w-14 text-right">
                      Raw {player.rawWpm ?? player.wpm}
                    </span>
                    <span className={`${isPlayerDQ ? 'text-rose-400' : 'text-amber-400/90'} w-10 text-right`}>
                      {player.accuracy}%
                    </span>
                    <span className="text-slate-400 w-10 text-right">
                      {player.progress}%
                    </span>
                    {isPlayerDQ ? (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-1 min-w-[3.2rem] justify-center">
                        <Ban className="w-3 h-3" />
                        DQ
                      </span>
                    ) : (
                      player.status === 'finished' && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1 min-w-[3.2rem] justify-center">
                          <Trophy className="w-3 h-3" />
                          {player.finishRank ? `#${player.finishRank}` : 'Done'}
                        </span>
                      )
                    )}
                  </div>
                </div>

                {/* Asphalt Track Bar with Smooth Horizontal Racer Movement */}
                <div className="w-full h-8 bg-slate-900 rounded-xl overflow-hidden relative border border-slate-800 flex items-center px-1">
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-b border-dashed border-slate-700/60 pointer-events-none" />

                  <div
                    className={`h-full absolute left-0 top-0 transition-[width] duration-200 ease-linear rounded-l-xl ${
                      isPlayerDQ
                        ? 'bg-gradient-to-r from-rose-500/20 to-rose-500/35'
                        : isMe
                        ? 'bg-gradient-to-r from-emerald-500/20 to-emerald-500/40'
                        : 'bg-gradient-to-r from-slate-700/20 to-slate-700/40'
                    }`}
                    style={{ width: `${player.progress}%` }}
                  />

                  <div
                    className="absolute transition-[left] duration-200 ease-linear flex items-center"
                    style={{
                      left: `calc(${Math.min(93, Math.max(1.5, player.progress))}% - 10px)`,
                    }}
                  >
                    <span className="text-lg leading-none select-none">
                      {renderAvatarEmoji(player.avatarIcon)}
                    </span>
                  </div>

                  <div className="absolute right-2 text-xs select-none">🏁</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* TYPING TEXT BOX & INPUT (Pre-rendered during countdown so zero layout jump or paragraph buffer occurs on GO!) */}
      {(roomState === 'countdown' || roomState === 'racing' || roomState === 'finished') && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5 shadow-2xl relative">
          {/* Race Paragraph Box (fixed height h-44) */}
          <div
            ref={passageContainerRef}
            className={`p-5 sm:p-6 bg-slate-950 border border-slate-800 rounded-2xl text-lg sm:text-xl font-mono leading-relaxed h-44 overflow-y-auto select-none shadow-inner transition-opacity duration-200 ${
              roomState === 'countdown' ? 'opacity-75' : 'opacity-100'
            }`}
          >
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

          {/* Active / Countdown Typing Input (always mounted during countdown & racing so no height jump) */}
          {(roomState === 'countdown' || (roomState === 'racing' && !hasFinished)) && (
            <div className="space-y-2">
              <input
                ref={inputRef}
                type="text"
                autoFocus={roomState === 'racing'}
                disabled={roomState !== 'racing'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={
                  roomState === 'countdown'
                    ? `Race starting in ${countdown > 0 ? countdown : 'GO!'} — get ready on home row...`
                    : 'Type here to race...'
                }
                value={inputVal}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                className="w-full bg-slate-950 border-2 border-emerald-500/50 disabled:border-slate-800 disabled:text-slate-500 rounded-2xl px-5 py-4 text-slate-100 font-mono text-lg focus:outline-none focus:border-emerald-400 transition-colors shadow-lg"
              />
              <div className="flex flex-wrap justify-between gap-2 text-xs font-mono tabular-nums text-slate-400 px-2">
                <span>
                  Net:{' '}
                  <strong className="text-emerald-400 inline-block min-w-[6.5ch]">
                    {myWpm} WPM
                  </strong>
                </span>
                <span>
                  Raw:{' '}
                  <strong className="text-slate-200 inline-block min-w-[6.5ch]">
                    {myRawWpm} WPM
                  </strong>
                </span>
                <span>
                  Accuracy:{' '}
                  <strong className="text-amber-400 inline-block min-w-[4.5ch]">
                    {myAccuracy}%
                  </strong>
                </span>
                <span>
                  Progress:{' '}
                  <strong className="text-slate-200 inline-block min-w-[4.5ch]">
                    {myProgress}%
                  </strong>
                </span>
                <span>
                  Word:{' '}
                  <strong className="inline-block min-w-[6ch] text-right">
                    {Math.min(currentWordIndex + 1, Math.max(1, words.length))} / {words.length}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* Post-Race Podium / Disqualification Showcase */}
          {showPodium && amIDisqualified && (
            <div className="p-6 sm:p-8 bg-rose-950/30 border-2 border-rose-500/50 rounded-2xl text-center space-y-4 animate-in zoom-in-95 duration-200">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-lg">
                <ShieldAlert className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-xl mx-auto">
                <span className="inline-block px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono font-black text-[11px] uppercase tracking-wider">
                  Disqualified · Zero Result Awarded
                </span>
                <h3 className="text-2xl font-black text-rose-200">
                  Malpractice Used &amp; Reported to Admin
                </h3>
                <p className="text-xs text-rose-200/80 font-mono leading-relaxed">
                  {disqualificationReason ||
                    myPlayerRecord?.disqualificationReason ||
                    'Word skipping or invalid completion accuracy was detected. Test results and placement rankings are withheld.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2 text-xs font-mono">
                <div className="px-4 py-2 rounded-xl bg-slate-950 border border-rose-500/30 text-rose-300">
                  Placement: <strong>Disqualified (DQ)</strong>
                </div>
                <div className="px-4 py-2 rounded-xl bg-slate-950 border border-rose-500/30 text-rose-300">
                  Incident Log: <strong>Reported to Admin</strong>
                </div>
              </div>
            </div>
          )}

          {showPodium && !amIDisqualified && (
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
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-1">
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
                  <span className="text-xl font-black font-mono tabular-nums text-emerald-400">
                    {frozenStats ? frozenStats.wpm : myWpm} WPM
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Raw Speed</span>
                  <span className="text-xl font-black font-mono tabular-nums text-slate-200">
                    {frozenStats ? frozenStats.rawWpm : myRawWpm} WPM
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Accuracy</span>
                  <span className="text-xl font-black font-mono tabular-nums text-emerald-400">
                    {frozenStats ? frozenStats.accuracy : myAccuracy}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                  <span className="text-[10px] font-mono text-slate-400 block">Finish Rank</span>
                  <span className="text-xl font-black font-mono tabular-nums text-amber-400">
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
