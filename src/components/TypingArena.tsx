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
  AUTOMATION_BLOCKED_EVENT,
  AutomationBlockedDetail,
  emitAutomationBlocked,
  isTouchDeviceViewport
} from '../utils/antiAutomation';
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
        className="inline-block mr-[0.6ch]"
      >
        {word.split('').map((char: string, cIdx: number) => {
          let charColor = 'text-[var(--typing-untyped)]';

          if (cIdx < currentInput.length) {
            charColor = currentInput[cIdx] === char
              ? 'text-[var(--typing-correct)]'
              : 'text-[var(--typing-incorrect)] bg-[var(--typing-incorrect-bg)] underline decoration-2 underline-offset-4 rounded-xs';
          }

          const isCaretHere = isActive && cIdx === currentInput.length;

          return (
            <span key={cIdx} className="relative inline-block">
              {isCaretHere && (
                <span className="absolute -left-px top-[0.15em] bottom-[0.15em] w-0.5 bg-[var(--typing-caret)] animate-[typetest-cursor-blink_1s_step-end_infinite]" />
              )}
              <span className={charColor}>{char}</span>
            </span>
          );
        })}
        {currentInput.length > word.length &&
          currentInput.substring(word.length).split('').map((char: string, idx: number) => (
            <span key={`extra-${idx}`} className="relative inline-block">
              {isActive && idx === currentInput.length - word.length - 1 && (
                <span className="absolute -left-px top-[0.15em] bottom-[0.15em] w-0.5 bg-[var(--typing-caret)] animate-[typetest-cursor-blink_1s_step-end_infinite]" />
              )}
              <span className="text-[var(--typing-extra-character)] bg-[var(--typing-incorrect-bg)] underline decoration-2 underline-offset-4 line-through rounded-xs">{char}</span>
            </span>
          ))}
        {isActive && currentInput.length >= word.length && (
          <span className="relative inline-block">
            <span className="absolute -left-px top-[0.15em] bottom-[0.15em] w-0.5 bg-[var(--typing-caret)] animate-[typetest-cursor-blink_1s_step-end_infinite]" />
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

  // Immediately disqualify active test if an auto-typer extension or synthetic macro is detected
  const disqualifyForAutomation = useCallback(async (reason: string) => {
    if (!testStarted || testFinished || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setTestFinished(true);
    setDisqualificationReason(reason);

    const finishTimestamp = Date.now();
    const finalMetrics = evaluateTypingSession({
      typedWords,
      targetWords: words,
      currentWordIndex,
      currentInput: inputVal,
      startTime: startTimeRef.current,
      endTime: finishTimestamp,
      history: speedHistory
    });
    setMetrics(finalMetrics);

    const submissionPayload = {
      testId: initialTest ? initialTest.id : `practice-${activeMode}-${Date.now()}`,
      testTitle: initialTest ? initialTest.title : `TYPETEST Free Practice (${activeMode.toUpperCase()})`,
      studentId: currentUser?.id || 'guest',
      studentName: currentUser?.name || 'Guest Typist',
      rollNo: currentUser?.rollNo || (currentUser?.role ? currentUser.role.toUpperCase() : 'GUEST'),
      grossWpm: finalMetrics.grossWpm,
      netWpm: 0,
      accuracy: finalMetrics.accuracy,
      errorCount: finalMetrics.errors,
      characterCount: finalMetrics.totalTypedChars,
      timeSpentSeconds: Math.max(1, Math.round(finalMetrics.elapsedSeconds)),
      proctorBlurFlags: proctorBlurFlags + 1,
      history: speedHistory,
      passed: false,
      status: 'disqualified' as const,
      disqualificationReason: reason
    };

    await logViolation(
      attemptIdRef.current || submissionPayload.testId,
      submissionPayload.studentId,
      'malpractice_disqualified',
      {
        studentName: submissionPayload.studentName,
        rollNo: submissionPayload.rollNo,
        testTitle: submissionPayload.testTitle,
        reason,
        wpm: finalMetrics.netWpm,
        rawWpm: finalMetrics.grossWpm,
        accuracy: finalMetrics.accuracy
      }
    );

    trackEvent('test_disqualified', {
      test_title: submissionPayload.testTitle,
      category: activeMode,
      net_wpm: 0,
      gross_wpm: finalMetrics.grossWpm,
      accuracy: finalMetrics.accuracy,
      errors: finalMetrics.errors,
      passed: false,
      is_proctored: Boolean(initialTest),
      disqualified: true
    }, 'assessment');

    if (attemptIdRef.current) {
      await submitAttempt(attemptIdRef.current, submissionPayload);
    } else {
      await recordSubmission(submissionPayload);
    }
  }, [
    testStarted,
    testFinished,
    typedWords,
    words,
    currentWordIndex,
    inputVal,
    speedHistory,
    initialTest,
    activeMode,
    currentUser,
    proctorBlurFlags,
    logViolation,
    submitAttempt,
    recordSubmission
  ]);

  useEffect(() => {
    const handleAutomationBlocked = (ev: Event) => {
      const custom = ev as CustomEvent<AutomationBlockedDetail>;
      const reason =
        custom.detail?.reason ||
        'Automated typing extension or synthetic input detected and blocked.';
      if (testStarted && !testFinished) {
        disqualifyForAutomation(reason);
      } else if (!testStarted) {
        setInputVal('');
        if (inputRef.current) inputRef.current.value = '';
      }
    };
    window.addEventListener(AUTOMATION_BLOCKED_EVENT, handleAutomationBlocked);
    return () => window.removeEventListener(AUTOMATION_BLOCKED_EVENT, handleAutomationBlocked);
  }, [testStarted, testFinished, disqualifyForAutomation]);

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
    if (!e.nativeEvent.isTrusted) {
      e.preventDefault();
      emitAutomationBlocked('Error: Untrusted synthetic keystrokes from a browser extension or script are disabled.');
      return;
    }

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
    const nativeInput = e.nativeEvent as InputEvent;
    const isComposing = Boolean(nativeInput?.isComposing);
    const val = e.target.value;

    if (!e.nativeEvent.isTrusted || (!isComposing && !isTouchDeviceViewport() && val.length - inputVal.length > 1)) {
      emitAutomationBlocked('Error: Automated multi-character or synthetic text injection from an extension was blocked.');
      return;
    }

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
        <div className="p-4 rounded-2xl bg-[#FF0003]/12 border border-[#FF0003]/45 text-[#FF5B5C] text-xs flex items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#FF0003] shrink-0" />
            <span className="font-semibold text-[#F0F3F4]">{attemptBlockedError}</span>
          </div>
          {onExitProctored && (
            <button
              onClick={onExitProctored}
              className="px-3 py-1.5 rounded-xl bg-[#FF0003] hover:bg-[#CC0002] text-white font-semibold transition-colors cursor-pointer shrink-0"
            >
              Return
            </button>
          )}
        </div>
      )}

      {/* Mode Controls Bar (for Public Practice) */}
      {!isAssessment && (
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#1C242F] border border-[#282F3A] p-3 rounded-2xl shadow-sm">
          {/* Typing Mode Options */}
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <button
              onClick={() => {
                setActiveMode('time');
                resetTest();
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                activeMode === 'time'
                  ? 'bg-[#03519B] text-white border border-[#39C0FA]/40 shadow-sm'
                  : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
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
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                activeMode === 'words'
                  ? 'bg-[#03519B] text-white border border-[#39C0FA]/40 shadow-sm'
                  : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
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
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                activeMode === 'story'
                  ? 'bg-[#03519B] text-white border border-[#39C0FA]/40 shadow-sm'
                  : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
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
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                activeMode === 'code'
                  ? 'bg-[#03519B] text-white border border-[#39C0FA]/40 shadow-sm'
                  : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>code</span>
            </button>
          </div>

          {/* Time & Words Options Pills */}
          <div className="flex items-center gap-2 text-xs font-mono">
            {activeMode === 'time' && (
              <div className="flex items-center gap-1 bg-[#111822] p-1 rounded-xl border border-[#282F3A]">
                {[15, 30, 60, 120, 300].map(sec => (
                  <button
                    key={sec}
                    onClick={() => {
                      setTimeOption(sec);
                      resetTest();
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                      timeOption === sec
                        ? 'bg-[#03519B] text-white'
                        : 'text-[#808080] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            )}

            {activeMode === 'words' && (
              <div className="flex items-center gap-1 bg-[#111822] p-1 rounded-xl border border-[#282F3A]">
                {[25, 50, 100, 200].map(cnt => (
                  <button
                    key={cnt}
                    onClick={() => {
                      setWordOption(cnt);
                      resetTest();
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                      wordOption === cnt
                        ? 'bg-[#03519B] text-white'
                        : 'text-[#808080] hover:text-[#F0F3F4] hover:bg-[#22272E]'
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
        <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-[#BABABA]">
              Net speed
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#39C0FA]">
              <span className="inline-block min-w-[2.4ch]">{metrics.netWpm}</span>{' '}
              <span className="text-xs text-[#808080] font-normal">wpm</span>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#808080] text-right shrink-0">
            gross <span className="text-[#F0F3F4] font-medium inline-block min-w-[2.5ch] text-right">{metrics.grossWpm}</span>
          </div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-[#BABABA]">
              Accuracy
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#F47025]">
              <span className="inline-block min-w-[4ch]">{metrics.accuracy}%</span>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#808080] text-right shrink-0">
            err <span className="text-[#FF5B5C] font-medium inline-block min-w-[2ch] text-right">{metrics.errors}</span>
          </div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-[#BABABA]">
              {activeMode === 'time' || isAssessment ? 'Time left' : 'Elapsed'}
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--typing-timer)]">
              <span className="inline-block min-w-[3.2ch]">
                {activeMode === 'time' || isAssessment
                  ? `${timeLeft}s`
                  : `${Math.floor(elapsedSeconds)}s`}
              </span>
            </div>
          </div>
          <Clock className="w-5 h-5 text-[var(--typing-timer)]/80 shrink-0" />
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl flex items-center justify-between">
          {isAssessment ? (
            <>
              <div>
                <div className="text-xs font-medium text-[#BABABA]">
                  Proctor status
                </div>
                <div
                  className={`text-sm font-semibold font-mono tabular-nums mt-1 ${
                    proctorBlurFlags > 0 ? 'text-[#FF0003]' : 'text-[#3EB75E]'
                  }`}
                >
                  {proctorBlurFlags > 0 ? `Flagged (${proctorBlurFlags})` : 'Secured'}
                </div>
              </div>
              <ShieldAlert
                className={`w-5 h-5 shrink-0 ${proctorBlurFlags > 0 ? 'text-[#FF0003]' : 'text-[#3EB75E]/80'}`}
              />
            </>
          ) : (
            <>
              <div>
                <div className="text-xs font-medium text-[#BABABA]">
                  Consistency
                </div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[#39C0FA]">
                  <span className="inline-block min-w-[4ch]">{metrics.consistency}%</span>
                </div>
              </div>
              <Gauge className="w-5 h-5 text-[#39C0FA]/70 shrink-0" />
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
            className={`relative bg-[var(--typing-bg)] border rounded-3xl p-6 sm:p-8 cursor-text select-none h-[280px] flex flex-col justify-between transition-colors overflow-hidden ${
              capsLockOn ? 'border-[#FF8F3C]/70' : 'border-[#282F3A]'
            }`}
          >
            <div className="absolute top-0 inset-x-0 h-1 bg-[#1C242F]">
              <div
                className="h-full bg-[var(--typing-progress)] transition-[width] duration-200 ease-linear"
                style={{
                  width: `${
                    activeMode === 'time' || isAssessment
                      ? Math.min(100, Math.round(((timeOption - timeLeft) / Math.max(1, timeOption)) * 100))
                      : Math.min(100, Math.round((currentWordIndex / Math.max(1, words.length)) * 100))
                  }%`,
                }}
              />
            </div>
            {capsLockOn && (
              <div
                role="alert"
                className="absolute top-3 right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FF8F3C]/15 border border-[#FF8F3C]/40 text-[#FF8F3C] text-xs pointer-events-none"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-[#FF8F3C] shrink-0" />
                <span className="font-medium text-[#FF8F3C] text-xs">
                  Caps Lock on
                </span>
                <span className="hidden sm:inline text-[#FF8F3C]/90 text-xs">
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
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-typing-arena="true"
              data-gramm="false"
              data-gramm_editor="false"
              data-enable-grammarly="false"
              data-lt-active="false"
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
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#BABABA] font-mono pt-4 border-t border-[#282F3A]">
              <div>
                {!testStarted ? (
                  <span className="text-[#39C0FA] font-semibold animate-pulse">
                    Start typing to begin test...
                  </span>
                ) : isPaused ? (
                  <span className="text-[#FF8F3C] font-semibold flex items-center gap-1.5">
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
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isPaused
                        ? 'bg-[#03519B] hover:bg-[#0464BC] text-white'
                        : 'bg-[#FF8F3C]/15 hover:bg-[#FF8F3C]/25 text-[#FF8F3C] border border-[#FF8F3C]/35'
                    }`}
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{isPaused ? 'Resume' : 'Pause (Esc)'}</span>
                  </button>
                )}
                <span className="text-xs text-[#808080] hidden sm:inline">
                  <kbd className="px-1.5 py-0.5 rounded bg-[#111822] border border-[#282F3A] text-[#BABABA] text-xs">tab</kbd> + <kbd className="px-1.5 py-0.5 rounded bg-[#111822] border border-[#282F3A] text-[#BABABA] text-xs">enter</kbd> to restart
                </span>
                <button
                  onClick={resetTest}
                  className="flex items-center gap-1.5 text-[#BABABA] hover:text-[#39C0FA] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>restart test</span>
                </button>
              </div>
            </div>

            {/* In-Session Pause Modal Overlay */}
            {isPaused && (
              <div className="absolute inset-0 bg-[#101214]/92 rounded-3xl flex flex-col items-center justify-center z-30 p-6 animate-in fade-in">
                <div className="w-14 h-14 rounded-2xl bg-[#FF8F3C]/15 border border-[#FF8F3C]/35 flex items-center justify-center text-[#FF8F3C] mb-4">
                  <Pause className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-semibold text-[#F0F3F4]">Practice Session Paused</h3>
                <p className="text-xs text-[#BABABA] mt-1 mb-6 text-center max-w-sm">
                  The session timer is frozen. Click Resume or press <kbd className="px-2 py-0.5 rounded bg-[#111822] border border-[#282F3A] text-[#F0F3F4] font-mono text-xs">Esc</kbd> / <kbd className="px-2 py-0.5 rounded bg-[#111822] border border-[#282F3A] text-[#F0F3F4] font-mono text-xs">Space</kbd> to continue typing.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    onClick={togglePause}
                    className="px-6 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Resume Practice</span>
                  </button>
                  <button
                    onClick={resetTest}
                    className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#F0F3F4] font-semibold text-xs border border-[#282F3A] flex items-center gap-2 transition-colors cursor-pointer"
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
        <div className="bg-[#FF0003]/10 border-2 border-[#FF0003]/60 rounded-3xl p-8 sm:p-10 text-center space-y-6 animate-in fade-in duration-200">
          <div className="w-20 h-20 mx-auto rounded-2xl bg-[#FF0003]/15 border border-[#FF0003]/45 flex items-center justify-center text-[#FF0003]">
            <ShieldAlert className="w-10 h-10" />
          </div>

          <div className="space-y-2.5 max-w-xl mx-auto">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-mono font-semibold bg-[#FF0003]/15 text-[#FF5B5C] border border-[#FF0003]/45">
              Disqualified
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4]">
              Malpractice Used &amp; Reported to Admin
            </h2>
            <p className="text-xs sm:text-sm text-[#BABABA] font-mono leading-relaxed">
              {disqualificationReason}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
            <div className="px-4 py-2 rounded-xl bg-[#111822] border border-[#FF0003]/40 text-[#FF5B5C]">
              Status: <strong>Disqualified</strong>
            </div>
            <div className="px-4 py-2 rounded-xl bg-[#111822] border border-[#FF0003]/40 text-[#FF5B5C]">
              Incident Log: <strong>Reported to Admin</strong>
            </div>
            <div className="px-4 py-2 rounded-xl bg-[#111822] border border-[#FF0003]/40 text-[#FF5B5C]">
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
                className="px-5 py-2.5 rounded-xl font-semibold text-xs bg-[#1C242F] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Start New Clean Test</span>
              </button>
            )}
            {onExitProctored && (
              <button
                onClick={onExitProctored}
                className="px-5 py-2.5 rounded-xl font-semibold text-xs bg-[#FF0003] hover:bg-[#CC0002] text-white transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>Return to Portal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Test Complete Results Page */
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 space-y-6 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#282F3A]">
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4]">
                {initialTest ? initialTest.title : 'Speed & Accuracy Performance Summary'}
              </h2>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={resetTest}
                className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>

              <button
                onClick={() => {
                  generateNewTestText();
                  resetTest();
                }}
                className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-[#03519B] hover:bg-[#0464BC] text-white transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>New Test</span>
              </button>

              <button
                onClick={() => setShowBiometrics(true)}
                className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-[#F47025] hover:bg-[#DC601C] text-[#101214] transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Hand className="w-4 h-4" />
                <span>Practice Weak Keys</span>
              </button>

              <button
                onClick={handleShareResult}
                className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                {shareCopied ? <Check className="w-4 h-4 text-[#3EB75E]" /> : <Share2 className="w-4 h-4 text-[#39C0FA]" />}
                <span>{shareCopied ? 'Copied!' : 'Share Result'}</span>
              </button>

              {!currentUser ? (
                <button
                  onClick={() => {
                    const headerSignInBtn = document.querySelector('header button');
                    (headerSignInBtn as HTMLElement)?.click();
                  }}
                  className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-[#39C0FA]/15 hover:bg-[#39C0FA]/25 text-[#39C0FA] border border-[#39C0FA]/35 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#39C0FA]" />
                  <span>Sign In to Save</span>
                </button>
              ) : (
                <div className="px-3 py-2 rounded-xl text-xs font-mono font-semibold text-[#3EB75E] bg-[#3EB75E]/12 border border-[#3EB75E]/30 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Saved</span>
                </div>
              )}

              {onExitProctored && (
                <button
                  onClick={onExitProctored}
                  className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-[#03519B] hover:bg-[#0464BC] text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Return to Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Prominent Results Hero Metrics Display */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#111822] border border-[#282F3A] p-5 rounded-2xl text-center">
              <div className="text-xs font-medium text-[#BABABA]">Net speed</div>
              <div className="text-5xl font-semibold font-mono text-[#39C0FA] mt-2">{metrics.netWpm}</div>
              <div className="text-xs text-[#808080] mt-1 font-mono">Net WPM</div>
            </div>

            <div className="bg-[#111822] border border-[#282F3A] p-5 rounded-2xl text-center">
              <div className="text-xs font-medium text-[#BABABA]">Accuracy</div>
              <div className="text-5xl font-semibold font-mono text-[#F47025] mt-2">{metrics.accuracy}%</div>
              <div className="text-xs text-[#808080] mt-1 font-mono">{metrics.errors} errors</div>
            </div>

            <div className="bg-[#111822] border border-[#282F3A] p-5 rounded-2xl text-center">
              <div className="text-xs font-medium text-[#BABABA]">Gross speed</div>
              <div className="text-5xl font-semibold font-mono text-[#F0F3F4] mt-2">{metrics.grossWpm}</div>
              <div className="text-xs text-[#808080] mt-1 font-mono">Raw Gross WPM</div>
            </div>

            <div className="bg-[#111822] border border-[#282F3A] p-5 rounded-2xl text-center">
              <div className="text-xs font-medium text-[#BABABA]">Consistency</div>
              <div className="text-5xl font-semibold font-mono text-[#39C0FA] mt-2">{metrics.consistency}%</div>
              <div className="text-xs text-[#808080] mt-1 font-mono">Cadence Stability</div>
            </div>
          </div>

          {/* Secondary Details Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#111822] p-3.5 rounded-2xl border border-[#282F3A] text-xs font-mono text-[#BABABA]">
            <div>
              Correct Characters: <strong className="text-[#3EB75E]">{metrics.correctChars}</strong>
            </div>
            <div>
              Incorrect Characters: <strong className="text-[#FF5B5C]">{metrics.incorrectChars}</strong>
            </div>
            <div>
              Total Typed: <strong className="text-[#F0F3F4]">{metrics.totalTypedChars}</strong>
            </div>
            <div>
              Elapsed Time: <strong className="text-[#F0F3F4]">{Math.max(1, Math.round(metrics.elapsedSeconds))}s</strong>
            </div>
          </div>

          {/* Performance-Based Smart Recommendations */}
          <div className="p-4 rounded-2xl bg-[#111822] border border-[#39C0FA]/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-medium text-[#39C0FA] block">
                Adaptive recommendation
              </span>
              <p className="text-xs text-[#BABABA]">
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
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#F47025] hover:bg-[#DC601C] text-[#101214] transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Hand className="w-3.5 h-3.5" />
                <span>Practice Weak Keys</span>
              </button>
            </div>
          </div>

          {/* Chart & Biometrics Selector */}
          <div className="flex border-b border-[#282F3A] gap-4 text-xs font-semibold pt-2">
            <button
              onClick={() => setShowBiometrics(false)}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                !showBiometrics
                  ? 'border-[#39C0FA] text-[#39C0FA]'
                  : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Speed & Error Timeline</span>
            </button>
            <button
              onClick={() => setShowBiometrics(true)}
              className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                showBiometrics
                  ? 'border-[#39C0FA] text-[#39C0FA]'
                  : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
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
