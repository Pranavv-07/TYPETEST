import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { TypingTest, TypingMode, SubmissionHistoryPoint } from '../types';
import { MONKEYTYPE_WORDS } from '../data/initialData';
import { TEXT_LIBRARY } from '../data/textLibrary';
import { pickUnusedPassageFromList, recordRecentPassage, getRecentPassages } from '../utils/recentPassages';
import { soundController } from '../utils/audio';
import confetti from 'canvas-confetti';
import { D3SessionChart } from './D3SessionChart';
import { D3FingerHeatmap } from './D3FingerHeatmap';
import { MechanicalKeyboard } from './MechanicalKeyboard';
import { recordKeystrokeEvent } from '../services/keystrokeAnalyticsService';
import { trackEvent } from '../services/analyticsService';
import {
  evaluateTypingSession,
  calculateGrossWpm,
  calculateNetWpm,
  calculateAccuracy,
  calculateConsistency,
  TypingMetrics
} from '../utils/typingCalculations';
import { detectTypingMalpractice } from '../utils/multiplayerMetrics';
import {
  RotateCcw,
  Clock,
  Type,
  Code2,
  BookOpen,
  AlertTriangle,
  Trophy,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  ArrowRight,
  TrendingUp,
  Award,
  Hash,
  Delete,
  Hand,
  Share2,
  Sparkles,
  Zap,
  Gauge,
  Check,
  Pause,
  Play
} from 'lucide-react';

interface TypingArenaProps {
  initialTest?: TypingTest | null;
  onExitProctored?: () => void;
  onSelectDifferentTest?: () => void;
}

const WordRenderer = React.memo(({ rawWord, wIdx, isActive, currentInput, activeWordRef }: any) => {
  const word = rawWord.trim();
  const wordStart = rawWord.indexOf(word);
  const prefix = wordStart >= 0 ? rawWord.substring(0, wordStart) : '';
  const newlines = (prefix.match(/\n/g) || []).length;
  const indentStr = prefix.split('\n').pop() || '';
  const indentCount = indentStr.length;

  return (
    <React.Fragment key={wIdx}>
      {newlines > 0 && Array.from({ length: newlines }).map((_, i) => (
        <div key={`nl-${wIdx}-${i}`} className={`w-full ${i > 0 ? 'h-6' : 'h-0'} basis-full`}></div>
      ))}
      {newlines > 0 && indentCount > 0 && (
        <span style={{ width: `${indentCount * 1}ch` }} className="inline-block pointer-events-none select-none"></span>
      )}
      <span
        ref={isActive ? activeWordRef : null}
        className={`inline-block py-1 px-1.5 mr-1 rounded transition-colors ${
          isActive ? 'bg-slate-800/80 ring-1 ring-emerald-400/40' : ''
        }`}
      >
        {word.split('').map((char: string, cIdx: number) => {
          let charColor = 'text-slate-500';
          let bg = '';

          if (cIdx < currentInput.length) {
            if (currentInput[cIdx] === char) {
              charColor = 'text-emerald-400';
            } else {
              charColor = 'text-rose-400';
              bg = 'bg-rose-500/25';
            }
          }

          const isCaretHere = isActive && cIdx === currentInput.length;

          return (
            <span key={cIdx} className="relative inline-block">
              {isCaretHere && (
                <span className="absolute -left-[1px] top-1 bottom-1 w-[2.5px] bg-emerald-400 animate-pulse rounded-full shadow-[0_0_8px_#10b981]" />
              )}
              <span className={`${charColor} ${bg} font-medium rounded-sm`}>{char}</span>
            </span>
          );
        })}
        {currentInput.length > word.length &&
          currentInput.substring(word.length).split('').map((char: string, idx: number) => (
            <span key={`extra-${idx}`} className="relative inline-block">
              {isActive && idx === currentInput.length - word.length - 1 && (
                <span className="absolute -left-[1px] top-1 bottom-1 w-[2.5px] bg-emerald-400 animate-pulse rounded-full" />
              )}
              <span className="text-rose-400 bg-rose-500/30 rounded-sm px-[0.5px] line-through">{char}</span>
            </span>
          ))}
        {isActive && currentInput.length >= word.length && (
          <span className="relative inline-block">
            <span className="absolute -left-[1px] top-1 bottom-1 h-full w-[2.5px] bg-emerald-400 animate-pulse rounded-full shadow-[0_0_8px_#10b981]" />
          </span>
        )}
      </span>
    </React.Fragment>
  );
});

export const TypingArena: React.FC<TypingArenaProps> = ({
  initialTest,
  onExitProctored,
  onSelectDifferentTest
}) => {
  const {
    currentUser,
    recordSubmission,
    soundEnabled,
    startAttempt,
    submitAttempt,
    logViolation
  } = useApp();

  const isAssessment = Boolean(initialTest);

  // Available Modes & Configurations
  const [activeMode, setActiveMode] = useState<TypingMode>(
    initialTest?.category === 'code' ? 'code' : initialTest?.category === 'story' ? 'story' : 'time'
  );
  const [timeOption, setTimeOption] = useState<number>(initialTest?.timeLimit || 30);
  const [wordOption, setWordOption] = useState<number>(25);

  const [attemptBlockedError, setAttemptBlockedError] = useState<string | null>(null);
  const attemptIdRef = useRef<string | null>(null);

  // Words & Progress State
  const [targetText, setTargetText] = useState<string>('');
  const [words, setWords] = useState<string[]>([]);
  const [typedWords, setTypedWords] = useState<string[]>(['']);
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(0);
  const [inputVal, setInputVal] = useState<string>('');

  // Clock & Execution State
  const [testStarted, setTestStarted] = useState<boolean>(false);
  const [testFinished, setTestFinished] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [timeLeft, setTimeLeft] = useState<number>(timeOption);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Live Metrics & Telemetry
  const startTimeRef = useRef<number | null>(null);
  const pausedAtRef = useRef<number | null>(null);
  const totalPausedMsRef = useRef<number>(0);
  const isSubmittingRef = useRef<boolean>(false);
  const lastRecordedSecondRef = useRef<number>(0);
  const lastKeyTimestampRef = useRef<number>(Date.now());
  const tabPressedTimestampRef = useRef<number>(0);

  const [proctorBlurFlags, setProctorBlurFlags] = useState<number>(0);
  const [speedHistory, setSpeedHistory] = useState<SubmissionHistoryPoint[]>([]);
  const [showBiometrics, setShowBiometrics] = useState<boolean>(false);
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [capsLockOn, setCapsLockOn] = useState<boolean>(false);
  const [disqualificationReason, setDisqualificationReason] = useState<string | null>(null);

  // Authoritative metrics snapshot
  const [metrics, setMetrics] = useState<TypingMetrics>({
    grossWpm: 0,
    netWpm: 0,
    accuracy: 100,
    consistency: 100,
    correctChars: 0,
    incorrectChars: 0,
    extraChars: 0,
    totalTypedChars: 0,
    errors: 0,
    elapsedSeconds: 0,
    wordsCompleted: 0,
    totalWords: 0
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const textContainerRef = useRef<HTMLDivElement>(null);
  const activeWordRef = useRef<HTMLSpanElement>(null);

  // Initialize attempt if proctored assessment
  useEffect(() => {
    if (initialTest && currentUser) {
      startAttempt(initialTest.id, currentUser.id).then(res => {
        if (!res.success) {
          setAttemptBlockedError(res.message || 'Unable to start examination attempt.');
        } else if (res.attempt) {
          attemptIdRef.current = res.attempt.id;
        }
      });
    }
  }, [initialTest, currentUser, startAttempt]);

  useEffect(() => {
    if (initialTest) {
      setActiveMode(
        initialTest.category === 'code' ? 'code' : initialTest.category === 'story' ? 'story' : 'time'
      );
      setTimeOption(initialTest.timeLimit || 30);
    }
  }, [initialTest]);

  const targetTextRef = useRef<string>('');
  const preloadedStoryRef = useRef<string | null>(null);
  const prefetchStoryInFlightRef = useRef<boolean>(false);

  const prefetchNextGeminiStory = useCallback(() => {
    if (initialTest || prefetchStoryInFlightRef.current) return;
    prefetchStoryInFlightRef.current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    fetch('/api/multiplayer/passage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        difficulty: 'medium',
        excludeTexts: getRecentPassages(),
      }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.passage === 'string' && data.passage.trim().length >= 80) {
          const cleaned = data.passage.trim();
          if (!getRecentPassages().includes(cleaned)) {
            preloadedStoryRef.current = cleaned;
          }
        }
      })
      .catch(() => {
        // Silent background prefetch fallback
      })
      .finally(() => {
        clearTimeout(timer);
        prefetchStoryInFlightRef.current = false;
      });
  }, [initialTest]);

  // Generate test content based on selected mode (never repeats consecutive passages)
  const generateNewTestText = useCallback(() => {
    if (initialTest) {
      const content = initialTest.content.trim();
      targetTextRef.current = content;
      setTargetText(content);
      setWords(initialTest.content.match(/\s*\S+/g) || []);
      return;
    }

    if (activeMode === 'code') {
      const codeSnippets = [
        `function binarySearch(arr, target) {\n  let low = 0, high = arr.length - 1;\n  while (low <= high) {\n    let mid = Math.floor((low + high) / 2);\n    if (arr[mid] === target) return mid;\n    if (arr[mid] < target) low = mid + 1;\n    else high = mid - 1;\n  }\n  return -1;\n}`,
        `def quick_sort(arr):\n    if len(arr) <= 1:\n        return arr\n    pivot = arr[len(arr) // 2]\n    left = [x for x in arr if x < pivot]\n    middle = [x for x in arr if x == pivot]\n    right = [x for x in arr if x > pivot]\n    return quick_sort(left) + middle + quick_sort(right)`,
        `const debounce = (fn, delay = 300) => {\n  let timerId;\n  return (...args) => {\n    clearTimeout(timerId);\n    timerId = setTimeout(() => fn(...args), delay);\n  };\n};`,
        `SELECT department, COUNT(id) as total_users, AVG(wpm) as avg_speed\nFROM examinees\nWHERE active = TRUE\nGROUP BY department\nHAVING COUNT(id) >= 5\nORDER BY avg_speed DESC;`,
        `#include <iostream>\n#include <vector>\n#include <algorithm>\n\nint main() {\n    std::vector<int> nums = {4, 2, 7, 1, 9};\n    std::sort(nums.begin(), nums.end());\n    for (int n : nums) std::cout << n << " ";\n    return 0;\n}`,
        ...TEXT_LIBRARY.filter((item) => item.category === 'code').map((item) => item.text),
      ];
      const recent = getRecentPassages();
      const nonRepeating = codeSnippets.filter((s) => !recent.includes(s.trim()));
      const pool =
        nonRepeating.length > 0
          ? nonRepeating
          : codeSnippets.filter((s) => s.trim() !== targetTextRef.current.trim());
      const finalPool = pool.length > 0 ? pool : codeSnippets;
      const selected = finalPool[Math.floor(Math.random() * finalPool.length)];
      recordRecentPassage(selected);
      targetTextRef.current = selected;
      setTargetText(selected);
      setWords(selected.match(/\s*\S+/g) || []);
      return;
    }

    if (activeMode === 'story') {
      const preloaded = preloadedStoryRef.current;
      if (preloaded && preloaded !== targetTextRef.current) {
        preloadedStoryRef.current = null;
        recordRecentPassage(preloaded);
        targetTextRef.current = preloaded;
        setTargetText(preloaded);
        setWords(preloaded.match(/\s*\S+/g) || []);
        prefetchNextGeminiStory();
        return;
      }

      const proseLibrary = TEXT_LIBRARY.filter((item) =>
        ['story', 'article', 'paragraph', 'sprint30', 'career'].includes(item.category)
      ).map((item) => item.text);

      const selected = pickUnusedPassageFromList(
        [
          ...proseLibrary,
          'In the quiet laboratory, researchers watched as crystalline neural processors calculated quantum simulations with effortless precision. Every keystroke echoed across the silent floor, tracing pathways of computational elegance that bridged theoretical mathematics with real-world architecture.',
          'The ancient lighthouse keeper ascended the spiral granite staircase at twilight. Outside, violent ocean breakers crashed against basalt reefs, but within the lantern vault, the polished brass gears turned in perfect mechanical harmony, casting golden beacons into the dark horizon.',
          'A symphony of rain tapped gently against the high conservatory glass as steam rose from porcelain teacups. Across the polished mahogany desk, ink dried slowly on parchment maps detailing uncharted archipelagoes and forgotten trade routes across the southern seas.',
        ],
        targetTextRef.current ? [targetTextRef.current] : []
      );
      targetTextRef.current = selected;
      setTargetText(selected);
      setWords(selected.match(/\s*\S+/g) || []);
      prefetchNextGeminiStory();
      return;
    }

    // Word or Time mode
    const count = activeMode === 'words' ? wordOption : 100;
    const shuffled: string[] = [];
    let prevWord = '';
    for (let i = 0; i < count; i++) {
      let nextWord = MONKEYTYPE_WORDS[Math.floor(Math.random() * MONKEYTYPE_WORDS.length)];
      if (nextWord === prevWord && MONKEYTYPE_WORDS.length > 1) {
        nextWord = MONKEYTYPE_WORDS[Math.floor(Math.random() * MONKEYTYPE_WORDS.length)];
      }
      shuffled.push(nextWord);
      prevWord = nextWord;
    }
    const txt = shuffled.join(' ');
    targetTextRef.current = txt;
    setTargetText(txt);
    setWords(txt.match(/\s*\S+/g) || []);
  }, [initialTest, activeMode, wordOption, prefetchNextGeminiStory]);

  // Clean reset of all test state (flawless idempotency)
  const resetTest = useCallback(() => {
    isSubmittingRef.current = false;
    setTestStarted(false);
    setTestFinished(false);
    setIsPaused(false);
    pausedAtRef.current = null;
    totalPausedMsRef.current = 0;
    setTimeLeft(timeOption);
    setElapsedSeconds(0);
    setInputVal('');
    setTypedWords(['']);
    setCurrentWordIndex(0);
    setSpeedHistory([]);
    setProctorBlurFlags(0);
    setShareCopied(false);
    setDisqualificationReason(null);
    startTimeRef.current = null;
    lastRecordedSecondRef.current = 0;
    tabPressedTimestampRef.current = 0;

    setMetrics({
      grossWpm: 0,
      netWpm: 0,
      accuracy: 100,
      consistency: 100,
      correctChars: 0,
      incorrectChars: 0,
      extraChars: 0,
      totalTypedChars: 0,
      errors: 0,
      elapsedSeconds: 0,
      wordsCompleted: 0,
      totalWords: 0
    });

    generateNewTestText();
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [timeOption, generateNewTestText]);

  // Toggle pause during active typing
  const togglePause = useCallback(() => {
    if (!testStarted || testFinished) return;
    setIsPaused(prev => {
      const next = !prev;
      if (next) {
        pausedAtRef.current = Date.now();
      } else {
        if (pausedAtRef.current) {
          totalPausedMsRef.current += (Date.now() - pausedAtRef.current);
          pausedAtRef.current = null;
        }
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      return next;
    });
  }, [testStarted, testFinished]);

  useEffect(() => {
    resetTest();
  }, [resetTest]);

  // Compute live metrics snapshot using authoritative engine
  const computeLiveMetrics = useCallback(() => {
    return evaluateTypingSession({
      typedWords,
      targetWords: words,
      currentWordIndex,
      currentInput: inputVal,
      startTime: startTimeRef.current,
      history: speedHistory
    });
  }, [typedWords, words, currentWordIndex, inputVal, speedHistory]);

  // Finish and record test attempt (idempotent, protected against race conditions)
  const finishTest = useCallback(async (
    overrideTypedWords?: string[],
    overrideInputVal?: string,
    overrideCurrentIndex?: number
  ) => {
    if (isSubmittingRef.current || testFinished) return;
    isSubmittingRef.current = true;
    setTestFinished(true);

    const finishTimestamp = Date.now();
    const finalTypedWords = overrideTypedWords ?? typedWords;
    const finalInputVal = overrideInputVal ?? inputVal;
    const finalWordIndex = overrideCurrentIndex ?? currentWordIndex;

    const finalMetrics = evaluateTypingSession({
      typedWords: finalTypedWords,
      targetWords: words,
      currentWordIndex: finalWordIndex,
      currentInput: finalInputVal,
      startTime: startTimeRef.current,
      endTime: finishTimestamp,
      history: speedHistory
    });

    setMetrics(finalMetrics);

    const reachedEnd = Boolean(words.length > 0 && finalWordIndex >= words.length - 1 && (overrideTypedWords || finalInputVal));
    const submittedCount = Math.min(finalTypedWords.length, reachedEnd ? finalWordIndex + 1 : finalWordIndex);
    const completionPct = reachedEnd
      ? Math.round((finalMetrics.correctChars / Math.max(1, targetTextRef.current.length)) * 100)
      : 100;

    const malpractice = detectTypingMalpractice({
      accuracy: finalMetrics.totalTypedChars >= 10 || reachedEnd ? finalMetrics.accuracy : 100,
      progress: completionPct,
      wpm: finalMetrics.netWpm,
      typedWords: finalTypedWords.slice(0, submittedCount),
      targetWords: words.slice(0, submittedCount),
      proctorFlags: isAssessment ? proctorBlurFlags : undefined,
    });

    const isDisqualified = malpractice.isMalpractice;
    if (isDisqualified) {
      setDisqualificationReason(malpractice.reason);
    } else {
      setDisqualificationReason(null);
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch {}
    }

    const submissionPayload = {
      testId: initialTest ? initialTest.id : `practice-${activeMode}-${Date.now()}`,
      testTitle: initialTest ? initialTest.title : `TYPETEST Free Practice (${activeMode.toUpperCase()})`,
      studentId: currentUser?.id || 'guest',
      studentName: currentUser?.name || 'Guest Typist',
      rollNo: currentUser?.rollNo || (currentUser?.role ? currentUser.role.toUpperCase() : 'GUEST'),
      grossWpm: finalMetrics.grossWpm,
      netWpm: isDisqualified ? 0 : finalMetrics.netWpm,
      accuracy: finalMetrics.accuracy,
      errorCount: finalMetrics.errors,
      characterCount: finalMetrics.totalTypedChars,
      timeSpentSeconds: Math.max(1, Math.round(finalMetrics.elapsedSeconds)),
      proctorBlurFlags,
      history: speedHistory,
      passed: !isDisqualified && finalMetrics.accuracy >= (initialTest?.minAccuracy || 90),
      status: (isDisqualified ? 'disqualified' : 'submitted') as 'disqualified' | 'submitted',
      ...(isDisqualified ? { disqualificationReason: malpractice.reason } : {})
    };

    if (isDisqualified) {
      await logViolation(
        attemptIdRef.current || submissionPayload.testId,
        submissionPayload.studentId,
        'malpractice_disqualified',
        {
          studentName: submissionPayload.studentName,
          rollNo: submissionPayload.rollNo,
          testTitle: submissionPayload.testTitle,
          reason: malpractice.reason,
          wpm: finalMetrics.netWpm,
          rawWpm: finalMetrics.grossWpm,
          accuracy: finalMetrics.accuracy
        }
      );
    }

    trackEvent(isDisqualified ? 'test_disqualified' : 'test_completed', {
      test_title: submissionPayload.testTitle,
      category: activeMode,
      net_wpm: submissionPayload.netWpm,
      gross_wpm: finalMetrics.grossWpm,
      accuracy: finalMetrics.accuracy,
      errors: finalMetrics.errors,
      passed: submissionPayload.passed,
      is_proctored: Boolean(initialTest),
      disqualified: isDisqualified
    }, 'assessment');

    if (attemptIdRef.current) {
      await submitAttempt(attemptIdRef.current, submissionPayload);
    } else {
      await recordSubmission(submissionPayload);
    }
  }, [
    testFinished,
    typedWords,
    words,
    currentWordIndex,
    inputVal,
    speedHistory,
    initialTest,
    activeMode,
    currentUser,
    isAssessment,
    proctorBlurFlags,
    logViolation,
    submitAttempt,
    recordSubmission
  ]);

  // Timestamp-based live timer loop
  useEffect(() => {
    if (!testStarted || testFinished || isPaused) return;

    const interval = setInterval(() => {
      const now = Date.now();
      const effectiveStart = (startTimeRef.current || now) + totalPausedMsRef.current;
      const elapsed = Math.max(0, (now - effectiveStart) / 1000);
      setElapsedSeconds(elapsed);

      // Time-based limit check
      if (activeMode === 'time' || isAssessment) {
        const remaining = Math.max(0, timeOption - Math.floor(elapsed));
        setTimeLeft(remaining);
        if (remaining <= 0) {
          finishTest();
          return;
        }
      }

      // Smooth 200ms HUD refresh without jiggling, plus 1-second timeline history
      const live = evaluateTypingSession({
        typedWords,
        targetWords: words,
        currentWordIndex,
        currentInput: inputVal,
        startTime: startTimeRef.current ? startTimeRef.current + totalPausedMsRef.current : null,
        endTime: now,
        history: speedHistory
      });
      setMetrics(live);

      const currentSec = Math.floor(elapsed);
      if (currentSec > lastRecordedSecondRef.current) {
        lastRecordedSecondRef.current = currentSec;
        setSpeedHistory(prev => [
          ...prev,
          {
            second: currentSec,
            wpm: live.netWpm,
            rawWpm: live.grossWpm,
            errors: live.errors,
            accuracy: live.accuracy
          }
        ]);
      }
    }, 200);

    return () => clearInterval(interval);
  }, [testStarted, testFinished, isPaused, activeMode, isAssessment, timeOption, finishTest, typedWords, words, currentWordIndex, inputVal, speedHistory]);

  // Page blur / switch tabs handling: auto-pause in practice mode
  useEffect(() => {
    const handleWindowBlur = () => {
      if (testStarted && !testFinished && !isAssessment && !isPaused) {
        togglePause();
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [testStarted, testFinished, isAssessment, isPaused, togglePause]);

  // Sync hardware Caps Lock state across keydown, keyup, and mousedown so the warning updates immediately
  const syncCapsLockState = useCallback(
    (e: { getModifierState?: (keyArg: string) => boolean }) => {
      if (typeof e.getModifierState === 'function') {
        setCapsLockOn(e.getModifierState('CapsLock'));
      }
    },
    []
  );

  useEffect(() => {
    const handleModifierEvent = (e: KeyboardEvent | MouseEvent) => {
      syncCapsLockState(e);
    };

    window.addEventListener('keydown', handleModifierEvent);
    window.addEventListener('keyup', handleModifierEvent);
    window.addEventListener('mousedown', handleModifierEvent);

    return () => {
      window.removeEventListener('keydown', handleModifierEvent);
      window.removeEventListener('keyup', handleModifierEvent);
      window.removeEventListener('mousedown', handleModifierEvent);
    };
  }, [syncCapsLockState]);

  // Tab + Enter Global/Arena Keyboard Shortcut & Esc to Pause
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      // Don't trigger if user is actively in a form or input modal outside arena
      const activeEl = document.activeElement;
      const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA' || activeEl?.tagName === 'SELECT';
      const isArenaInput = activeEl === inputRef.current;

      if (isInput && !isArenaInput) {
        return;
      }

      // ESC to pause/resume
      if (e.key === 'Escape' && testStarted && !testFinished) {
        e.preventDefault();
        togglePause();
        return;
      }

      // TAB + ENTER restart shortcut
      if (e.key === 'Tab') {
        tabPressedTimestampRef.current = Date.now();
      }

      if (e.key === 'Enter') {
        const now = Date.now();
        // If Tab was pressed within last 600ms, or Tab is held
        if (now - tabPressedTimestampRef.current <= 600) {
          e.preventDefault();
          resetTest();
          return;
        }
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [testStarted, testFinished, togglePause, resetTest]);

  // Keystroke Handler
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    syncCapsLockState(e);

    if (e.key === 'Escape') {
      if (testStarted && !testFinished) {
        e.preventDefault();
        togglePause();
        return;
      }
    }

    if (isPaused) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    // Tab key inside arena: prevent default focus navigation and track for Tab + Enter
    if (e.key === 'Tab') {
      e.preventDefault();
      tabPressedTimestampRef.current = Date.now();
      return;
    }

    if (e.key === 'Enter' && Date.now() - tabPressedTimestampRef.current <= 600) {
      e.preventDefault();
      resetTest();
      return;
    }

    if (testFinished) return;

    if (soundEnabled) {
      if (e.key === 'Backspace' || e.key.length === 1) {
        soundController.playKeyClick();
      }
    }

    // Start timer on first printable keypress
    if (!testStarted) {
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setTestStarted(true);
        startTimeRef.current = Date.now();
        trackEvent('test_started', {
          test_title: initialTest?.title || 'Standard Practice Test',
          mode: activeMode,
          duration_seconds: timeOption,
          is_proctored: Boolean(initialTest)
        }, 'assessment');
      }
    }

    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) {
      return;
    }

    const currentTargetWord = (words[currentWordIndex] || '').trim();

    // Backspace handling: allows jumping back to previous word if current word is empty
    if (e.key === 'Backspace') {
      if (inputVal === '' && currentWordIndex > 0) {
        e.preventDefault();
        const prevIndex = currentWordIndex - 1;
        const prevWord = typedWords[prevIndex] || '';
        setCurrentWordIndex(prevIndex);
        setInputVal(prevWord);
        setTypedWords(prev => prev.slice(0, -1));
      }
      return;
    }

    const now = Date.now();
    const latency = Math.min(600, now - lastKeyTimestampRef.current);
    lastKeyTimestampRef.current = now;

    // Word submission via Space or Enter
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!inputVal.trim() && inputVal !== '') return;

      recordKeystrokeEvent(currentUser?.id || 'guest', ' ', ' ', latency);

      const updated = [...typedWords];
      updated[currentWordIndex] = inputVal;

      // Check if test reached final word
      if (currentWordIndex + 1 >= words.length) {
        setTypedWords(updated);
        finishTest(updated, inputVal, currentWordIndex);
        return;
      }

      updated.push('');
      setTypedWords(updated);
      setCurrentWordIndex(prev => prev + 1);
      setInputVal('');
      return;
    }

    // Printable single character keypress
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const charIndex = inputVal.length;
      const expectedChar = charIndex < currentTargetWord.length ? currentTargetWord[charIndex] : e.key;

      recordKeystrokeEvent(currentUser?.id || 'guest', expectedChar, e.key, latency);

      if (charIndex < currentTargetWord.length && e.key !== currentTargetWord[charIndex]) {
        if (soundEnabled) soundController.playErrorSound();
      }
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (testFinished) return;
    const val = e.target.value;
    setInputVal(val);

    // If on the final word and the user has typed the target word completely
    if (words.length > 0 && currentWordIndex === words.length - 1) {
      const currentTargetWord = (words[currentWordIndex] || '').trim();
      if (val === currentTargetWord) {
        const updated = [...typedWords];
        updated[currentWordIndex] = val;
        setTypedWords(updated);
        finishTest(updated, val, currentWordIndex);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    if (attemptIdRef.current && currentUser) {
      logViolation(attemptIdRef.current, currentUser.id, 'paste_attempt', {
        time: Date.now()
      });
      setProctorBlurFlags(prev => prev + 1);
    }
  };

  // Copy shareable result to clipboard
  const handleShareResult = () => {
    const text = `⚡ TYPETEST Speed Result: ${metrics.netWpm} Net WPM | ${metrics.accuracy}% Accuracy | ${metrics.consistency}% Consistency | Mode: ${activeMode.toUpperCase()}`;
    navigator.clipboard.writeText(text);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  };

  // Keep caret scrolled into view smoothly inside the passage container only (zero initial jump)
  useEffect(() => {
    const container = textContainerRef.current;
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
        top: Math.max(0, topRel - 44),
        behavior: 'smooth',
      });
    } else if (topRel < viewTop + 8) {
      container.scrollTo({
        top: Math.max(0, topRel - 16),
        behavior: 'smooth',
      });
    }
  }, [currentWordIndex]);

  // Active anti-cheat proctoring monitor for official assessments
  useEffect(() => {
    if (!isAssessment || !testStarted || testFinished) return;

    const handleWindowBlur = () => {
      setProctorBlurFlags(prev => prev + 1);
      if (attemptIdRef.current && currentUser) {
        logViolation(attemptIdRef.current, currentUser.id, 'window_blur', {
          time: Date.now(),
          type: 'window_blur'
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setProctorBlurFlags(prev => prev + 1);
        if (attemptIdRef.current && currentUser) {
          logViolation(attemptIdRef.current, currentUser.id, 'tab_switch', {
            time: Date.now(),
            type: 'tab_switch'
          });
        }
      }
    };

    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAssessment, testStarted, testFinished, currentUser, logViolation]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Attempt Blocked Notice */}
      {attemptBlockedError && (
        <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            <span className="font-semibold">{attemptBlockedError}</span>
          </div>
          {onExitProctored && (
            <button
              onClick={onExitProctored}
              className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-bold transition-colors cursor-pointer shrink-0"
            >
              Return
            </button>
          )}
        </div>
      )}

      {/* Mode Controls Bar (for Public Practice) */}
      {!isAssessment && (
        <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-3 rounded-2xl shadow-sm">
          {/* Typing Mode Options */}
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <button
              onClick={() => {
                setActiveMode('time');
                resetTest();
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                activeMode === 'time'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>time</span>
            </button>

            <button
              onClick={() => {
                setActiveMode('words');
                resetTest();
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                activeMode === 'words'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>words</span>
            </button>

            <button
              onClick={() => {
                setActiveMode('story');
                resetTest();
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                activeMode === 'story'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>story</span>
            </button>

            <button
              onClick={() => {
                setActiveMode('code');
                resetTest();
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                activeMode === 'code'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>code</span>
            </button>
          </div>

          {/* Time & Words Options Pills */}
          <div className="flex items-center gap-2 text-xs font-mono">
            {activeMode === 'time' && (
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                {[15, 30, 60, 120, 300].map(sec => (
                  <button
                    key={sec}
                    onClick={() => {
                      setTimeOption(sec);
                      resetTest();
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                      timeOption === sec
                        ? 'text-emerald-400 bg-emerald-500/15'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            )}

            {activeMode === 'words' && (
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                {[25, 50, 100, 200].map(cnt => (
                  <button
                    key={cnt}
                    onClick={() => {
                      setWordOption(cnt);
                      resetTest();
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                      wordOption === cnt
                        ? 'text-emerald-400 bg-emerald-500/15'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {cnt} words
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Real-time HUD (tabular-nums & fixed widths prevent live stat jiggling) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Net Speed
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-emerald-400">
              <span className="inline-block min-w-[2.4ch]">{metrics.netWpm}</span>{' '}
              <span className="text-xs text-slate-500 font-normal">WPM</span>
            </div>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 text-right shrink-0">
            gross <span className="text-slate-300 font-bold inline-block min-w-[2.5ch] text-right">{metrics.grossWpm}</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Accuracy
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-amber-400">
              <span className="inline-block min-w-[4ch]">{metrics.accuracy}%</span>
            </div>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 text-right shrink-0">
            err <span className="text-rose-400 font-bold inline-block min-w-[2ch] text-right">{metrics.errors}</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              {activeMode === 'time' || isAssessment ? 'Time Left' : 'Elapsed'}
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-slate-100">
              <span className="inline-block min-w-[3.2ch]">
                {activeMode === 'time' || isAssessment
                  ? `${timeLeft}s`
                  : `${Math.floor(elapsedSeconds)}s`}
              </span>
            </div>
          </div>
          <Clock className="w-5 h-5 text-slate-500 shrink-0" />
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-2xl flex items-center justify-between">
          {isAssessment ? (
            <>
              <div>
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                  Proctor Status
                </div>
                <div
                  className={`text-sm font-black font-mono tabular-nums mt-1 ${
                    proctorBlurFlags > 0 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
                  }`}
                >
                  {proctorBlurFlags > 0 ? `Flagged (${proctorBlurFlags})` : 'Secured'}
                </div>
              </div>
              <ShieldAlert
                className={`w-5 h-5 shrink-0 ${proctorBlurFlags > 0 ? 'text-rose-500' : 'text-emerald-500/40'}`}
              />
            </>
          ) : (
            <>
              <div>
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                  Consistency
                </div>
                <div className="text-2xl font-black font-mono tabular-nums text-teal-400">
                  <span className="inline-block min-w-[4ch]">{metrics.consistency}%</span>
                </div>
              </div>
              <Gauge className="w-5 h-5 text-teal-500/50 shrink-0" />
            </>
          )}
        </div>
      </div>

      {/* Main Interactive Typing Area */}
      {!testFinished ? (
        <>
          <div
            onClick={() => inputRef.current?.focus()}
            onCopy={e => e.preventDefault()}
            onCut={e => e.preventDefault()}
            onContextMenu={e => e.preventDefault()}
            className={`relative bg-slate-900 border rounded-3xl p-6 sm:p-8 cursor-text select-none shadow-xl h-[280px] flex flex-col justify-between transition-colors ${
              capsLockOn ? 'border-amber-500/50' : 'border-slate-800'
            }`}
          >
            {capsLockOn && (
              <div
                role="alert"
                className="absolute top-3 right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs shadow-lg pointer-events-none"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                <span className="font-mono uppercase tracking-wider text-amber-300 font-bold text-[11px]">
                  Caps Lock ON
                </span>
                <span className="hidden sm:inline text-amber-200/90 text-[11px]">
                  Turn off Caps Lock to continue cleanly
                </span>
              </div>
            )}

            <input
              ref={inputRef}
              type="text"
              value={inputVal}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onKeyUp={syncCapsLockState}
              onPaste={handlePaste}
              autoFocus
              className="absolute inset-0 opacity-0 cursor-default"
              aria-label="Typing input area"
            />

            {/* Target Words Container (fixed height eliminates start/wrap buffer) */}
            <div
              ref={textContainerRef}
              className="h-44 overflow-y-auto font-mono text-lg sm:text-2xl leading-relaxed tracking-wide text-left relative pr-1"
            >
              {words.map((rawWord, wIdx) => {
                const isActive = wIdx === currentWordIndex;
                const currentInput = isActive ? inputVal : typedWords[wIdx] || '';
                return (
                  <WordRenderer
                    key={wIdx}
                    rawWord={rawWord}
                    wIdx={wIdx}
                    isActive={isActive}
                    currentInput={currentInput}
                    activeWordRef={isActive ? activeWordRef : null}
                  />
                );
              })}
            </div>

            {/* Hint & Restart Helper Footer */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono pt-4 border-t border-slate-800/80">
              <div>
                {!testStarted ? (
                  <span className="text-emerald-400 font-semibold animate-pulse">
                    Start typing to begin test...
                  </span>
                ) : isPaused ? (
                  <span className="text-amber-400 font-semibold flex items-center gap-1.5">
                    <Pause className="w-3.5 h-3.5" /> Session paused — click Resume or press Space to continue
                  </span>
                ) : (
                  <span>Space to advance word • Backspace to correct</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {testStarted && !testFinished && (
                  <button
                    onClick={togglePause}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isPaused
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20'
                        : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{isPaused ? 'Resume' : 'Pause (Esc)'}</span>
                  </button>
                )}
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  <kbd className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-400 text-[10px]">tab</kbd> + <kbd className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-400 text-[10px]">enter</kbd> to restart
                </span>
                <button
                  onClick={resetTest}
                  className="flex items-center gap-1.5 text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>restart test</span>
                </button>
              </div>
            </div>

            {/* In-Session Pause Modal Overlay */}
            {isPaused && (
              <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md rounded-3xl flex flex-col items-center justify-center z-30 p-6 animate-in fade-in">
                <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-xl">
                  <Pause className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-slate-100">Practice Session Paused</h3>
                <p className="text-xs text-slate-400 mt-1 mb-6 text-center max-w-sm">
                  The session timer is frozen. Click Resume or press <kbd className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[11px]">Esc</kbd> / <kbd className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[11px]">Space</kbd> to continue typing.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    onClick={togglePause}
                    className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-emerald-500/20 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Resume Practice</span>
                  </button>
                  <button
                    onClick={resetTest}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs border border-slate-700 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restart Test</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="w-full pt-2">
            <MechanicalKeyboard interactive={true} compact={false} />
          </div>
        </>
      ) : disqualificationReason ? (
        /* Disqualified Malpractice Screen (no score/result awarded) */
        <div className="bg-rose-950/25 border-2 border-rose-500/50 rounded-3xl p-8 sm:p-10 shadow-2xl text-center space-y-6 animate-in fade-in duration-200">
          <div className="w-20 h-20 mx-auto rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-xl">
            <ShieldAlert className="w-10 h-10" />
          </div>

          <div className="space-y-2.5 max-w-xl mx-auto">
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-mono font-black uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/40">
              Disqualified · Zero Result Awarded
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-rose-200">
              Malpractice Used &amp; Reported to Admin
            </h2>
            <p className="text-xs sm:text-sm text-rose-200/80 font-mono leading-relaxed">
              {disqualificationReason}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
            <div className="px-4 py-2 rounded-xl bg-slate-950 border border-rose-500/30 text-rose-300">
              Status: <strong>Disqualified</strong>
            </div>
            <div className="px-4 py-2 rounded-xl bg-slate-950 border border-rose-500/30 text-rose-300">
              Incident Log: <strong>Reported to Admin</strong>
            </div>
            <div className="px-4 py-2 rounded-xl bg-slate-950 border border-rose-500/30 text-rose-300">
              Certificate: <strong>Blocked</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!isAssessment && (
              <button
                onClick={() => {
                  generateNewTestText();
                  resetTest();
                }}
                className="px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Start New Clean Test</span>
              </button>
            )}
            {onExitProctored && (
              <button
                onClick={onExitProctored}
                className="px-5 py-2.5 rounded-xl font-bold text-xs bg-rose-500 hover:bg-rose-400 text-slate-950 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>Return to Portal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Test Complete Results Page */
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Test Complete
                </span>
                <span className="text-xs font-mono text-slate-400">
                  TYPETEST Verified Scorecard
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-100 mt-2">
                {initialTest ? initialTest.title : 'Speed & Accuracy Performance Summary'}
              </h2>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={resetTest}
                className="px-4 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>

              <button
                onClick={() => {
                  generateNewTestText();
                  resetTest();
                }}
                className="px-4 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>New Test</span>
              </button>

              <button
                onClick={() => setShowBiometrics(true)}
                className="px-4 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Hand className="w-4 h-4 text-emerald-400" />
                <span>Practice Weak Keys</span>
              </button>

              <button
                onClick={handleShareResult}
                className="px-4 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                {shareCopied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                <span>{shareCopied ? 'Copied!' : 'Share Result'}</span>
              </button>

              {!currentUser ? (
                <button
                  onClick={() => {
                    const headerSignInBtn = document.querySelector('header button');
                    (headerSignInBtn as HTMLElement)?.click();
                  }}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Sign In to Save</span>
                </button>
              ) : (
                <div className="px-3 py-2 rounded-xl text-xs font-mono font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Saved</span>
                </div>
              )}

              {onExitProctored && (
                <button
                  onClick={onExitProctored}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center gap-1.5 shadow-sm shadow-emerald-500/20 cursor-pointer"
                >
                  <span>Return to Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Prominent Results Hero Metrics Display */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-950/80 border border-slate-800 p-5 rounded-2xl text-center">
              <div className="text-xs font-mono text-slate-400 uppercase font-bold">NET SPEED</div>
              <div className="text-5xl font-black font-mono text-emerald-400 mt-2">{metrics.netWpm}</div>
              <div className="text-xs text-slate-400 mt-1 font-mono">Net WPM</div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 p-5 rounded-2xl text-center">
              <div className="text-xs font-mono text-slate-400 uppercase font-bold">ACCURACY</div>
              <div className="text-5xl font-black font-mono text-amber-400 mt-2">{metrics.accuracy}%</div>
              <div className="text-xs text-slate-400 mt-1 font-mono">{metrics.errors} errors</div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 p-5 rounded-2xl text-center">
              <div className="text-xs font-mono text-slate-400 uppercase font-bold">GROSS SPEED</div>
              <div className="text-5xl font-black font-mono text-slate-100 mt-2">{metrics.grossWpm}</div>
              <div className="text-xs text-slate-400 mt-1 font-mono">Raw Gross WPM</div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 p-5 rounded-2xl text-center">
              <div className="text-xs font-mono text-slate-400 uppercase font-bold">CONSISTENCY</div>
              <div className="text-5xl font-black font-mono text-teal-400 mt-2">{metrics.consistency}%</div>
              <div className="text-xs text-slate-400 mt-1 font-mono">Cadence Stability</div>
            </div>
          </div>

          {/* Secondary Details Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/50 p-3.5 rounded-2xl border border-slate-800/80 text-xs font-mono text-slate-400">
            <div>
              Correct Characters: <strong className="text-emerald-400">{metrics.correctChars}</strong>
            </div>
            <div>
              Incorrect Characters: <strong className="text-rose-400">{metrics.incorrectChars}</strong>
            </div>
            <div>
              Total Typed: <strong className="text-slate-200">{metrics.totalTypedChars}</strong>
            </div>
            <div>
              Elapsed Time: <strong className="text-slate-200">{Math.max(1, Math.round(metrics.elapsedSeconds))}s</strong>
            </div>
          </div>

          {/* Performance-Based Smart Recommendations */}
          <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-emerald-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Adaptive Recommendation
              </span>
              <p className="text-xs text-slate-300">
                {metrics.accuracy < 94 ? (
                  <>Your speed is solid at <strong>{metrics.netWpm} WPM</strong>, but accuracy was <strong>{metrics.accuracy}%</strong>. Focus on slow-paced accuracy drills to avoid finger misfires.</>
                ) : metrics.netWpm >= 80 ? (
                  <>Phenomenal performance! You're operating in the top tier of typists. Try challenging programming syntax modules or compete in the Multiplayer Arena.</>
                ) : (
                  <>Great rhythm and stability! To build muscle memory, practice consistent 60-second prose tests or target weak finger keys.</>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowBiometrics(true)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Hand className="w-3.5 h-3.5 text-emerald-400" />
                <span>Practice Weak Keys</span>
              </button>
            </div>
          </div>

          {/* Chart & Biometrics Selector */}
          <div className="flex border-b border-slate-800 gap-4 text-xs font-bold pt-2">
            <button
              onClick={() => setShowBiometrics(false)}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                !showBiometrics
                  ? 'border-emerald-400 text-emerald-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Speed & Error Timeline</span>
            </button>
            <button
              onClick={() => setShowBiometrics(true)}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                showBiometrics
                  ? 'border-emerald-400 text-emerald-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span>Finger-Position & Weak Key Heatmap (D3)</span>
            </button>
          </div>

          {!showBiometrics ? (
            <D3SessionChart data={speedHistory} height={220} isLive={false} />
          ) : (
            <D3FingerHeatmap
              studentId={currentUser?.id || 'guest'}
              onStartTargetedDrill={(drillText, title) => {
                setTargetText(drillText);
                setWords(drillText.match(/\s*\S+/g) || []);
                resetTest();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
