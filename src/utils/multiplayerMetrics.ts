export type BotSkillTier = 'beginner' | 'casual' | 'intermediate' | 'advanced' | 'expert';

export type ServerRoomPhase = 'waiting' | 'countdown' | 'racing' | 'finished';
export type RoomPhase = 'lobby' | 'joining' | ServerRoomPhase;
export type PlayerStatus = 'waiting' | 'racing' | 'finished' | 'disqualified';
export type PassageSource = 'gemini' | 'library';
export type PassageDifficulty = 'easy' | 'medium' | 'hard';

export interface PlayerState {
  id: string;
  name: string;
  avatarIcon: string;
  progress: number;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  totalTypedChars: number;
  status: PlayerStatus;
  disqualified?: boolean;
  disqualificationReason?: string;
  isBot?: boolean;
  botTier?: BotSkillTier;
  isHost?: boolean;
  connected?: boolean;
  finishTimeMs?: number;
  finishRank?: number;
  lastSeq?: number;
  lastUpdatedAt?: number;
}

export interface RoomSnapshot {
  roomCode: string;
  raceId: string;
  hostId: string;
  state: ServerRoomPhase;
  passage: string;
  passageSource: PassageSource;
  passageDifficulty: PassageDifficulty;
  countdownStartAt: number | null;
  raceStartAt: number | null;
  raceEndAt: number | null;
  maxDurationSec: number;
  serverNow: number;
  players: PlayerState[];
}

export interface TypingMetricsInput {
  passage: string;
  typedWords: string[];
  currentInput: string;
  totalKeystrokes?: number;
  errorKeystrokes?: number;
  elapsedMs: number;
  isFinished?: boolean;
}

export interface TypingMetricsResult {
  netWpm: number;
  rawWpm: number;
  accuracy: number;
  progress: number;
  correctChars: number;
  incorrectChars: number;
  missedChars: number;
  extraChars: number;
  totalTypedChars: number;
  elapsedSec: number;
}

export type WsClientMessage =
  | { type: 'ping'; clientSentAt: number }
  | {
      type: 'create_room';
      roomCode?: string;
      player: { id: string; name: string; avatarIcon: string };
      difficulty?: PassageDifficulty;
      maxDurationSec?: number;
      excludeTexts?: string[];
    }
  | {
      type: 'join_room';
      roomCode: string;
      player: { id: string; name: string; avatarIcon: string };
    }
  | {
      type: 'quick_race';
      player: { id: string; name: string; avatarIcon: string };
      difficulty?: PassageDifficulty;
      botCount?: number;
      maxDurationSec?: number;
      excludeTexts?: string[];
    }
  | { type: 'add_bots'; roomCode: string; count?: number }
  | { type: 'remove_bot'; roomCode: string; botId: string }
  | { type: 'start_race'; roomCode: string }
  | {
      type: 'player_progress';
      roomCode: string;
      raceId: string;
      seq: number;
      progress: number;
      wpm: number;
      rawWpm: number;
      accuracy: number;
      correctChars: number;
      incorrectChars: number;
      totalTypedChars: number;
      elapsedMs: number;
    }
  | {
      type: 'player_finish';
      roomCode: string;
      raceId: string;
      seq: number;
      wpm: number;
      rawWpm: number;
      accuracy: number;
      correctChars: number;
      incorrectChars: number;
      totalTypedChars: number;
      finishTimeMs: number;
    }
  | { type: 'reset_race'; roomCode: string; difficulty?: PassageDifficulty; excludeTexts?: string[] }
  | { type: 'leave_room'; roomCode: string };

export type WsServerMessage =
  | { type: 'pong'; clientSentAt: number; serverNow: number }
  | { type: 'room_snapshot'; snapshot: RoomSnapshot }
  | {
      type: 'players_update';
      roomCode: string;
      raceId: string;
      serverNow: number;
      players: PlayerState[];
    }
  | { type: 'error'; code: string; message: string };

const MAX_PLAUSIBLE_WPM = 300;
const LIVE_WARMUP_MS = 2000;
const FINISH_MIN_MS = 1000;

/**
 * Normalizes a passage to standard typeable ASCII punctuation and single spaces
 * so every participant validates against the exact same characters.
 */
export function normalizePassage(raw: string): string {
  return String(raw || '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeRoomCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function clampFinite(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Shared exact character-by-character typing validation and speed calculator.
 * Used identically by both human clients and the authoritative bot engine.
 */
export function computeTypingMetrics(input: TypingMetricsInput): TypingMetricsResult {
  const passage = normalizePassage(input.passage);
  const words = passage.length > 0 ? passage.split(' ') : [];
  const totalTargetChars = Math.max(1, passage.length);

  const typedWords = Array.isArray(input.typedWords) ? input.typedWords : [];
  const currentInput = typeof input.currentInput === 'string' ? input.currentInput : '';
  const isFinished = Boolean(input.isFinished);

  const safeElapsedMs = clampFinite(input.elapsedMs, 0, 3_600_000, 0);
  const elapsedSec = safeElapsedMs / 1000;

  let correctChars = 0;
  let incorrectChars = 0;
  let missedChars = 0;
  let extraChars = 0;

  const submittedCount = Math.min(typedWords.length, words.length);
  for (let i = 0; i < submittedCount; i++) {
    const targetWord = words[i];
    const typedWord = typedWords[i] ?? '';
    const minLen = Math.min(targetWord.length, typedWord.length);

    for (let j = 0; j < minLen; j++) {
      if (typedWord[j] === targetWord[j]) {
        correctChars++;
      } else {
        incorrectChars++;
      }
    }

    if (typedWord.length > targetWord.length) {
      const extra = typedWord.length - targetWord.length;
      extraChars += extra;
      incorrectChars += extra;
    } else if (typedWord.length < targetWord.length) {
      missedChars += targetWord.length - typedWord.length;
    }

    // Account for space separator after each submitted word except the final word
    if (i < words.length - 1) {
      if (typedWord === targetWord) {
        correctChars++;
      } else if (typedWord.length > 0) {
        incorrectChars++;
      } else {
        missedChars++;
      }
    }
  }

  // Evaluate currently active in-progress word
  if (submittedCount < words.length && currentInput.length > 0) {
    const targetWord = words[submittedCount];
    const minLen = Math.min(targetWord.length, currentInput.length);

    for (let j = 0; j < minLen; j++) {
      if (currentInput[j] === targetWord[j]) {
        correctChars++;
      } else {
        incorrectChars++;
      }
    }

    if (currentInput.length > targetWord.length) {
      const extra = currentInput.length - targetWord.length;
      extraChars += extra;
      incorrectChars += extra;
    }
  }

  const totalTypedChars = correctChars + incorrectChars;

  const hasKeystrokeTelemetry =
    typeof input.totalKeystrokes === 'number' &&
    Number.isFinite(input.totalKeystrokes) &&
    input.totalKeystrokes > 0;

  const safeTotalKeys = hasKeystrokeTelemetry
    ? Math.max(totalTypedChars, Math.floor(clampFinite(input.totalKeystrokes!, 0, 100_000, 0)))
    : totalTypedChars;

  const safeErrorKeys = hasKeystrokeTelemetry
    ? Math.floor(clampFinite(input.errorKeystrokes ?? 0, 0, safeTotalKeys, 0))
    : incorrectChars;

  // Accuracy calculation:
  // If keystroke telemetry is present, account for both corrected/uncorrected keystroke errors
  // and any skipped characters on submitted words.
  let accuracy = 100;
  if (hasKeystrokeTelemetry) {
    const denom = safeTotalKeys + missedChars;
    const good = Math.max(0, safeTotalKeys - safeErrorKeys);
    accuracy = denom > 0 ? Math.round((good / denom) * 100) : 100;
  } else {
    const denom = totalTypedChars + missedChars;
    accuracy = denom > 0 ? Math.round((correctChars / denom) * 100) : 100;
  }
  accuracy = clampFinite(accuracy, 0, 100, 100);

  // Speed calculation using actual elapsed time, damped during first 2s live to avoid wild spikes
  let netWpm = 0;
  let rawWpm = 0;
  if (totalTypedChars > 0 || (hasKeystrokeTelemetry && safeTotalKeys > 0)) {
    const effectiveMs = isFinished
      ? Math.max(safeElapsedMs, FINISH_MIN_MS)
      : Math.max(safeElapsedMs, LIVE_WARMUP_MS);
    const effectiveMin = effectiveMs / 60_000;

    if (effectiveMin > 0) {
      netWpm = Math.round(correctChars / 5 / effectiveMin);
      rawWpm = Math.round(safeTotalKeys / 5 / effectiveMin);
    }
  }

  netWpm = clampFinite(netWpm, 0, MAX_PLAUSIBLE_WPM, 0);
  rawWpm = clampFinite(Math.max(rawWpm, netWpm), 0, MAX_PLAUSIBLE_WPM, netWpm);

  // Progress tracks accurate completion of the passage; 100% requires clean completion rather than skipped words.
  const accurateCompletionPct = clampFinite(Math.round((correctChars / totalTargetChars) * 100), 0, 100, 0);
  const progress = isFinished
    ? accuracy >= 75 && missedChars <= Math.max(3, Math.floor(totalTargetChars * 0.15))
      ? 100
      : clampFinite(accurateCompletionPct, 1, 99, 1)
    : clampFinite(Math.floor((correctChars / totalTargetChars) * 100), 0, 99, 0);

  return {
    netWpm,
    rawWpm,
    accuracy,
    progress,
    correctChars,
    incorrectChars,
    missedChars,
    extraChars,
    totalTypedChars,
    elapsedSec: Math.round(elapsedSec * 10) / 10,
  };
}

/**
 * Convenience wrapper for linear string typedText (used by bots and tests).
 */
export function computeTypingMetricsFromText(params: {
  passage: string;
  typedText: string;
  totalKeystrokes?: number;
  errorKeystrokes?: number;
  elapsedMs: number;
  isFinished?: boolean;
}): TypingMetricsResult {
  const passage = normalizePassage(params.passage);
  const words = passage.length > 0 ? passage.split(' ') : [];
  const rawTyped = params.typedText || '';

  if (rawTyped.length === 0) {
    return computeTypingMetrics({
      passage,
      typedWords: [],
      currentInput: '',
      totalKeystrokes: params.totalKeystrokes,
      errorKeystrokes: params.errorKeystrokes,
      elapsedMs: params.elapsedMs,
      isFinished: params.isFinished,
    });
  }

  const parts = rawTyped.split(' ');
  const isTrailingSpace = rawTyped.endsWith(' ');
  const typedWords = isTrailingSpace
    ? parts.slice(0, Math.min(parts.length - 1, words.length))
    : parts.slice(0, Math.min(parts.length - 1, words.length));
  const currentInput = isTrailingSpace
    ? ''
    : parts.length - 1 < words.length
    ? parts[parts.length - 1]
    : '';

  return computeTypingMetrics({
    passage,
    typedWords,
    currentInput,
    totalKeystrokes: params.totalKeystrokes,
    errorKeystrokes: params.errorKeystrokes,
    elapsedMs: params.elapsedMs,
    isFinished: params.isFinished,
  });
}

export function isPlayerDisqualified(player: PlayerState): boolean {
  return player.status === 'disqualified' || Boolean(player.disqualified);
}

export interface MalpracticeDetectionResult {
  isMalpractice: boolean;
  reason: string;
}

/**
 * Detects invalid completion / word-skipping malpractice when reaching the end of a race or test.
 */
export function detectTypingMalpractice(params: {
  accuracy: number;
  progress?: number;
  wpm?: number;
  typedWords?: string[];
  targetWords?: string[];
  proctorFlags?: number;
}): MalpracticeDetectionResult {
  const accuracy = clampFinite(params.accuracy, 0, 100, 100);
  const progress =
    typeof params.progress === 'number' ? clampFinite(params.progress, 0, 100, 100) : 100;
  const wpm = typeof params.wpm === 'number' ? clampFinite(params.wpm, 0, 1000, 0) : 0;

  if (typeof params.proctorFlags === 'number' && params.proctorFlags >= 5) {
    return {
      isMalpractice: true,
      reason: `Repeated proctoring violations (${params.proctorFlags} flags detected).`,
    };
  }

  if (wpm > 250) {
    return {
      isMalpractice: true,
      reason: `Abnormal typing velocity (${wpm} WPM) flagged as automated input.`,
    };
  }

  let skippedWords = 0;
  const typedWords = params.typedWords || [];
  const targetWords = params.targetWords || [];
  const submittedCount = Math.min(typedWords.length, targetWords.length);
  if (submittedCount >= 5) {
    for (let i = 0; i < submittedCount; i++) {
      const target = (targetWords[i] || '').trim();
      const typed = (typedWords[i] || '').trim();
      if (target.length >= 3 && typed !== target && typed.length < Math.max(2, Math.floor(target.length * 0.5))) {
        skippedWords++;
      }
    }
    if (skippedWords >= Math.max(3, Math.floor(submittedCount * 0.35))) {
      return {
        isMalpractice: true,
        reason: `Word-skipping malpractice detected (${skippedWords} of ${submittedCount} words skipped, ${accuracy}% accuracy, ${progress}% valid completion).`,
      };
    }
  }

  if (accuracy < 65 || progress < 75) {
    return {
      isMalpractice: true,
      reason: `Invalid completion detected (${accuracy}% accuracy, ${progress}% valid completion). Word skipping or random input is prohibited.`,
    };
  }

  return { isMalpractice: false, reason: '' };
}

export function isQualifiedRaceFinish(player: PlayerState): boolean {
  return (
    !isPlayerDisqualified(player) &&
    player.status === 'finished' &&
    clampFinite(player.accuracy, 0, 100, 0) >= 65 &&
    clampFinite(player.progress, 0, 100, 0) >= 75
  );
}

/**
 * Balanced performance score evaluating Net WPM, Accuracy, Completion Progress, and Errors.
 */
export function computeCompositeRaceScore(player: PlayerState): number {
  if (isPlayerDisqualified(player)) return -1;
  const wpm = clampFinite(player.wpm, 0, MAX_PLAUSIBLE_WPM, 0);
  const accuracy = clampFinite(player.accuracy, 0, 100, 0);
  const progress = clampFinite(player.progress, 0, 100, 0);
  const errors = Math.max(0, player.incorrectChars ?? 0);
  const base = wpm * (accuracy / 100) * (progress / 100);
  const errorPenalty = Math.min(base * 0.4, errors * 0.35);
  return Math.max(0, Math.round((base - errorPenalty) * 100) / 100);
}

/**
 * Deterministic comparator ensuring every participant sees the exact same
 * leaderboard order:
 * 1. Clean finished racers (sorted by composite score, accuracy, errors, Net WPM, time)
 * 2. Active/unfinished clean racers
 * 3. Disqualified racers (always placed last with no rank)
 */
export function sortRacersDeterministically(players: PlayerState[]): PlayerState[] {
  return [...players].sort((a, b) => {
    const aDisq = isPlayerDisqualified(a);
    const bDisq = isPlayerDisqualified(b);
    if (aDisq !== bDisq) return aDisq ? 1 : -1;
    if (aDisq && bDisq) return a.id.localeCompare(b.id);

    const aFinished = a.status === 'finished';
    const bFinished = b.status === 'finished';
    if (aFinished !== bFinished) return aFinished ? -1 : 1;

    if (aFinished && bFinished) {
      const aQualified = isQualifiedRaceFinish(a);
      const bQualified = isQualifiedRaceFinish(b);
      if (aQualified !== bQualified) return aQualified ? -1 : 1;

      const aScore = computeCompositeRaceScore(a);
      const bScore = computeCompositeRaceScore(b);
      if (Math.abs(bScore - aScore) > 0.01) return bScore - aScore;

      if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
      if (a.incorrectChars !== b.incorrectChars) return a.incorrectChars - b.incorrectChars;
      if (b.wpm !== a.wpm) return b.wpm - a.wpm;

      const aTime = Number.isFinite(a.finishTimeMs) ? a.finishTimeMs! : Number.MAX_SAFE_INTEGER;
      const bTime = Number.isFinite(b.finishTimeMs) ? b.finishTimeMs! : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;

      if ((b.rawWpm ?? b.wpm) !== (a.rawWpm ?? a.wpm)) {
        return (b.rawWpm ?? b.wpm) - (a.rawWpm ?? a.wpm);
      }
      return a.id.localeCompare(b.id);
    }

    if (b.progress !== a.progress) return b.progress - a.progress;
    const aLiveScore = computeCompositeRaceScore(a);
    const bLiveScore = computeCompositeRaceScore(b);
    if (Math.abs(bLiveScore - aLiveScore) > 0.01) return bLiveScore - aLiveScore;
    if (b.wpm !== a.wpm) return b.wpm - a.wpm;
    if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Assigns authoritative 1-based finishRank values to clean finished players while
 * leaving unfinished and disqualified players without a finishRank.
 */
export function applyAuthoritativeRanks(players: PlayerState[]): PlayerState[] {
  const sorted = sortRacersDeterministically(players);
  let nextRank = 1;
  return sorted.map((p) => {
    if (p.status === 'finished' && !isPlayerDisqualified(p)) {
      return { ...p, finishRank: nextRank++ };
    }
    const copy = { ...p };
    delete copy.finishRank;
    return copy;
  });
}
