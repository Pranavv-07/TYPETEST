import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  AcademyLesson,
  AcademyLevel,
  StudentAcademyProfile,
  StudentLessonAttempt,
  GuidedDrill
} from '../../types';
import {
  FINGER_PALETTE
} from '../../data/academyCurriculum';
import {
  recordStudentLessonAttempt,
  recordStudentDrillCompletion,
  recordConceptRead,
  getActiveCurriculum,
  isAcademyGloballyOpen,
  getStudentAcademyProfile,
  saveStudentAcademyProfile
} from '../../services/academyService';
import { trackEvent } from '../../services/analyticsService';
import { soundController } from '../../utils/audio';
import {
  AUTOMATION_BLOCKED_EVENT,
  emitAutomationBlocked,
  isTouchDeviceViewport
} from '../../utils/antiAutomation';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Trophy,
  RotateCcw,
  BookOpen,
  Keyboard,
  Target,
  Zap,
  Clock,
  ChevronRight,
  AlertCircle,
  Volume2,
  VolumeX,
  Layers,
  Award,
  Flame,
  Check,
  ArrowRight
} from 'lucide-react';

interface LessonViewProps {
  lesson: AcademyLesson;
  level: AcademyLevel;
  profile?: StudentAcademyProfile;
  studentId: string;
  studentName?: string;
  onBack: () => void;
  onNextLesson?: (nextLessonId: string) => void;
  onProfileUpdated?: (updated: StudentAcademyProfile) => void;
  onLessonCompleted?: () => void;
  onLessonComplete?: () => void;
}

// Generate 3 progressive drills for any lesson
export function resolveLessonDrills(lesson: AcademyLesson): GuidedDrill[] {
  if (lesson.drills && lesson.drills.length >= 2) {
    return lesson.drills;
  }

  const keysStr = lesson.keysIntroduced.length > 0
    ? lesson.keysIntroduced.slice(0, 4).join(' ')
    : 'home row keys';

  return [
    {
      id: `${lesson.id}-drill-1`,
      drillNumber: 1,
      title: 'Key Isolates & Bigrams',
      subtitle: 'Build raw muscle memory for target keys & finger anchors',
      drillType: 'bigram',
      targetText: lesson.guidedText || `${keysStr} ${keysStr} ${keysStr}`,
      focusHint: 'Focus on clean anatomical finger placement. Do not rush.'
    },
    {
      id: `${lesson.id}-drill-2`,
      drillNumber: 2,
      title: 'Rhythmic Words & Cadence',
      subtitle: 'Chain keystrokes into fluid multi-letter word chunks',
      drillType: 'words',
      targetText: lesson.practiceText || `${lesson.guidedText} ${lesson.guidedText}`,
      focusHint: 'Maintain steady metronome rhythm between alternating hands.'
    },
    {
      id: `${lesson.id}-drill-3`,
      drillNumber: 3,
      title: 'Contextual Phrasing & Flow',
      subtitle: 'Realistic sentence transitions and continuous flow',
      drillType: 'phrasing',
      targetText: `${lesson.guidedText} ${lesson.practiceText}`.slice(0, 140),
      focusHint: 'Keep eyes strictly on the text. Never look down at the keyboard.'
    }
  ];
}

export const LessonView: React.FC<LessonViewProps> = ({
  lesson,
  level,
  profile: propProfile,
  studentId,
  studentName,
  onBack,
  onNextLesson,
  onProfileUpdated,
  onLessonCompleted,
  onLessonComplete,
}) => {
  // Ensure profile is always available safely
  const profile = useMemo(() => {
    return propProfile || getStudentAcademyProfile(studentId);
  }, [propProfile, studentId]);

  // Resolve 3 progressive drills
  const drills = useMemo(() => resolveLessonDrills(lesson), [lesson]);

  // Current lesson progress from profile
  const lessonProgress = profile?.lessonProgress?.[lesson.id];
  const isMastered = lessonProgress?.status === 'mastered';

  // Sequential Phase State: 'learn' | 'drills' | 'assessment'
  // When opening any new lesson, default strictly to 'learn' (Concept phase)
  const [activeTab, setActiveTab] = useState<'learn' | 'drills' | 'assessment'>('learn');

  // Active sub-drill index (0 = Drill 1, 1 = Drill 2, 2 = Drill 3)
  const [activeDrillIndex, setActiveDrillIndex] = useState<number>(0);

  // Track completed drills in local session + profile
  const [completedDrillsMap, setCompletedDrillsMap] = useState<Record<number, boolean>>(() => {
    const map: Record<number, boolean> = {};
    if (lessonProgress?.completedDrillNumbers) {
      lessonProgress.completedDrillNumbers.forEach(num => {
        map[num - 1] = true; // 1-indexed to 0-indexed
      });
    }
    if (lessonProgress?.guidedCompleted || isMastered || profile?.trainerOverrideUnlockAll || isAcademyGloballyOpen()) {
      map[0] = true;
      map[1] = true;
      map[2] = true;
    }
    return map;
  });

  // Sound toggle
  const [soundOn, setSoundOn] = useState(true);

  // Typing engine states
  const [inputText, setInputText] = useState('');
  const [startTime, setStartTime] = useState<number | null>(null);
  const [endTime, setEndTime] = useState<number | null>(null);
  const [currentKeystrokeErrors, setCurrentKeystrokeErrors] = useState<string[]>([]);
  const [showResultsModal, setShowResultsModal] = useState(false);
  const [lastAttempt, setLastAttempt] = useState<StudentLessonAttempt | null>(null);
  const [isNewlyMastered, setIsNewlyMastered] = useState(false);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // Check if all 3 drills are done
  const allDrillsCompleted = Boolean(
    (completedDrillsMap[0] && completedDrillsMap[1] && completedDrillsMap[2]) ||
    lessonProgress?.guidedCompleted ||
    isMastered ||
    profile?.trainerOverrideUnlockAll ||
    isAcademyGloballyOpen()
  );

  // Find next lesson in curriculum
  const nextLessonInfo = useMemo(() => {
    const curriculum = getActiveCurriculum();
    let currentFound = false;
    for (const lvl of curriculum.levels) {
      for (const lsn of lvl.lessons) {
        if (currentFound) {
          return { lesson: lsn, level: lvl };
        }
        if (lsn.id === lesson.id) {
          currentFound = true;
        }
      }
    }
    return null;
  }, [lesson.id]);

  // When lesson prop changes (e.g. student clicked next lesson), reset strictly to Step 1 (Learn Concept)
  useEffect(() => {
    setActiveTab('learn');
    setActiveDrillIndex(0);
    setInputText('');
    setStartTime(null);
    setEndTime(null);
    setCurrentKeystrokeErrors([]);
    setShowResultsModal(false);
    setLockedNotice(null);

    // Re-initialize completed drills map
    const prog = profile.lessonProgress[lesson.id];
    const map: Record<number, boolean> = {};
    if (prog?.completedDrillNumbers) {
      prog.completedDrillNumbers.forEach(num => {
        map[num - 1] = true;
      });
    }
    if (prog?.guidedCompleted || prog?.status === 'mastered' || profile.trainerOverrideUnlockAll || isAcademyGloballyOpen()) {
      map[0] = true;
      map[1] = true;
      map[2] = true;
    }
    setCompletedDrillsMap(map);
  }, [lesson.id]);

  // Target text calculation
  const activeTargetText = useMemo(() => {
    if (activeTab === 'drills') {
      const drill = drills[activeDrillIndex] || drills[0];
      return drill.targetText;
    }
    if (activeTab === 'assessment') {
      return lesson.assessmentText;
    }
    return drills[0].targetText;
  }, [activeTab, activeDrillIndex, drills, lesson]);

  // Reset typing input when changing active drill or tab
  useEffect(() => {
    setInputText('');
    setStartTime(null);
    setEndTime(null);
    setCurrentKeystrokeErrors([]);
    setShowResultsModal(false);
    if (activeTab !== 'learn') {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [activeTab, activeDrillIndex]);

  // Reset active drill/assessment progress if an auto-typer extension is blocked
  useEffect(() => {
    const handleAutomationBlocked = () => {
      if (activeTab !== 'learn' && !showResultsModal) {
        setInputText('');
        setStartTime(null);
        setCurrentKeystrokeErrors([]);
        if (inputRef.current) inputRef.current.value = '';
      }
    };
    window.addEventListener(AUTOMATION_BLOCKED_EVENT, handleAutomationBlocked);
    return () => window.removeEventListener(AUTOMATION_BLOCKED_EVENT, handleAutomationBlocked);
  }, [activeTab, showResultsModal]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!e.nativeEvent.isTrusted) {
      e.preventDefault();
      emitAutomationBlocked('Error: Untrusted synthetic keystrokes from a browser extension or script are disabled.');
    }
  };

  // Handle keystroke typing
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nativeInput = e.nativeEvent as InputEvent;
    const isComposing = Boolean(nativeInput?.isComposing);
    const val = e.target.value;
    const target = activeTargetText;

    if (!e.nativeEvent.isTrusted || (!isComposing && !isTouchDeviceViewport() && val.length - inputText.length > 1)) {
      emitAutomationBlocked('Error: Automated multi-character or synthetic text injection from an extension was blocked.');
      return;
    }

    if (!startTime && val.length > 0) {
      setStartTime(Date.now());
    }

    // Audio acoustic feedback & error tracking
    if (val.length > inputText.length) {
      const idx = val.length - 1;
      const expectedChar = target[idx];
      const typedChar = val[idx];

      if (expectedChar !== typedChar) {
        if (soundOn) soundController.playErrorSound();
        if (expectedChar) {
          setCurrentKeystrokeErrors(prev => [...prev, expectedChar]);
        }
      } else {
        if (soundOn) soundController.playKeySound(typedChar);
      }
    }

    setInputText(val);

    // When typing completed
    if (val.length >= target.length) {
      finishAttempt(val);
    }
  };

  // Evaluate & finish attempt
  const finishAttempt = (typedVal: string) => {
    const finishTimestamp = Date.now();
    setEndTime(finishTimestamp);

    const elapsedSeconds = startTime
      ? Math.max(1, Math.round((finishTimestamp - startTime) / 1000))
      : 1;
    const elapsedMinutes = elapsedSeconds / 60;

    const target = activeTargetText;
    let correctChars = 0;
    let incorrectChars = 0;
    const detectedErrors: string[] = [];

    for (let i = 0; i < typedVal.length; i++) {
      if (typedVal[i] === target[i]) {
        correctChars++;
      } else {
        incorrectChars++;
        if (target[i]) {
          detectedErrors.push(target[i]);
        }
      }
    }

    const rawWpm = Math.max(0, Math.round((typedVal.length / 5) / elapsedMinutes));
    const netWpm = Math.max(0, Math.round((correctChars / 5) / elapsedMinutes));
    const accuracy = typedVal.length > 0
      ? Math.max(0, Math.round((correctChars / typedVal.length) * 100))
      : 100;

    const isAssessment = activeTab === 'assessment';
    const strictMinAcc = Math.max(95, lesson.minAccuracy || 95);
    const passed = isAssessment
      ? accuracy >= strictMinAcc && netWpm >= lesson.minWpm
      : accuracy >= 80;

    // If active tab was a guided drill, mark this drill completed!
    if (activeTab === 'drills') {
      const drillNum = activeDrillIndex + 1;
      setCompletedDrillsMap(prev => ({
        ...prev,
        [activeDrillIndex]: true
      }));
      recordStudentDrillCompletion(studentId, lesson.id, drillNum);
    }

    // Record attempt
    const { attempt, profile: updatedProfile, newlyMastered } = recordStudentLessonAttempt(
      studentId,
      {
        studentId,
        lessonId: lesson.id,
        levelId: level.id,
        phase: activeTab === 'drills' ? 'guided' : 'assessment',
        wpm: netWpm,
        rawWpm,
        accuracy,
        correctChars,
        incorrectChars,
        totalChars: typedVal.length,
        errors: incorrectChars,
        timeTakenSeconds: elapsedSeconds,
        passed,
        mastered: passed && isAssessment,
        weakKeysDetected: [...new Set(detectedErrors)],
      }
    );

    setLastAttempt(attempt);
    setIsNewlyMastered(newlyMastered);
    trackEvent('academy_lesson_completed', {
      lesson_id: lesson.id,
      lesson_title: lesson.title,
      level_id: level.id,
      wpm: netWpm,
      accuracy,
      passed,
      mastered: passed && isAssessment
    }, 'academy');
    if (onProfileUpdated) onProfileUpdated(updatedProfile);
    if (onLessonCompleted) onLessonCompleted();
    if (onLessonComplete) onLessonComplete();
    setShowResultsModal(true);

    if (newlyMastered) {
      try {
        confetti({
          particleCount: 160,
          spread: 100,
          origin: { y: 0.6 }
        });
      } catch {}
    }
  };

  // Transition from Step 1 (Learn) to Step 2 (Drills)
  const handleStartDrills = () => {
    recordConceptRead(studentId, lesson.id);
    setLockedNotice(null);
    setActiveTab('drills');
    setActiveDrillIndex(0);
  };

  // Transition to next sub-drill or final assessment
  const handleNextDrillOrAssessment = () => {
    setShowResultsModal(false);
    if (activeDrillIndex === 0) {
      setActiveDrillIndex(1); // Go to Drill 2
    } else if (activeDrillIndex === 1) {
      setActiveDrillIndex(2); // Go to Drill 3
    } else if (activeDrillIndex === 2) {
      // All 3 drills done! Open Step 3: Final Assessment
      setLockedNotice(null);
      setActiveTab('assessment');
    }
  };

  // Current target key & anatomical finger guide
  const currentTargetChar = activeTargetText[inputText.length] || '';
  const currentFingerGuide = lesson.targetFingers.find(
    tf => tf.key.toLowerCase() === currentTargetChar.toLowerCase()
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6 animate-in fade-in duration-300">
      
      {/* Top Header & Breadcrumb Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#1C242F] border border-[#282F3A] rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2.5 rounded-2xl bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#F0F3F4] border border-[#282F3A] transition-colors cursor-pointer"
            title="Return to Curriculum Roadmap"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#F47025]">
                Level {level.id} · Lesson {lesson.order}
              </span>
              {isMastered && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Mastered
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4] flex items-center gap-2 mt-0.5">
              {lesson.title}
            </h1>
          </div>
        </div>

        {/* Strict Criteria & Sound Toggle */}
        <div className="flex items-center gap-3 self-end sm:self-auto font-mono text-xs">
          <div className="px-3 py-1.5 rounded-xl bg-[#111822] border border-[#F47025]/30 text-[#BABABA] flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-[#F47025]" />
            <span>Min acc: <strong className="text-[#F47025]">{Math.max(95, lesson.minAccuracy || 95)}%</strong></span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#111822] border border-[#39C0FA]/30 text-[#BABABA] flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#39C0FA]" />
            <span>Min speed: <strong className="text-[#39C0FA]">{lesson.minWpm} WPM</strong></span>
          </div>
          <button
            onClick={() => setSoundOn(!soundOn)}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              soundOn
                ? 'bg-[#F47025]/15 border-[#F47025]/35 text-[#F47025]'
                : 'bg-[#111822] border-[#282F3A] text-[#808080]'
            }`}
            title="Toggle typing acoustics"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* SEQUENTIAL 3-STEP WIZARD STEPPER */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#111822] p-2.5 rounded-2xl border border-[#282F3A]">
        
        {/* Step 1: Learn Concept */}
        <button
          onClick={() => {
            setLockedNotice(null);
            setActiveTab('learn');
          }}
          className={`py-3 px-4 rounded-xl font-semibold text-xs flex items-center justify-between transition-all cursor-pointer ${
            activeTab === 'learn'
              ? 'bg-[#F47025] text-[#101214]'
              : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] bg-[#1C242F]'
          }`}
        >
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            <span>Step 1: Learn Concept</span>
          </div>
          <span className="text-xs font-mono opacity-90">
            {lessonProgress?.conceptRead || allDrillsCompleted ? 'Done' : 'Start'}
          </span>
        </button>

        {/* Step 2: Guided Drills */}
        <button
          onClick={() => {
            setLockedNotice(null);
            setActiveTab('drills');
          }}
          className={`py-3 px-4 rounded-xl font-semibold text-xs flex items-center justify-between transition-all cursor-pointer ${
            activeTab === 'drills'
              ? 'bg-[#F47025] text-[#101214]'
              : allDrillsCompleted
              ? 'text-emerald-400 hover:text-emerald-300 hover:bg-[#22272E] bg-[#1C242F]'
              : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] bg-[#1C242F]'
          }`}
        >
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4" />
            <span>Step 2: Guided Drills</span>
          </div>
          <div className="flex items-center gap-1 font-mono text-xs">
            {allDrillsCompleted ? (
              <span className={`font-semibold flex items-center gap-1 ${activeTab === 'drills' ? 'text-[#101214]' : 'text-emerald-400'}`}>
                <CheckCircle2 className="w-3.5 h-3.5" /> 3/3 Done
              </span>
            ) : (
              <span className={`px-2 py-0.5 rounded font-semibold ${activeTab === 'drills' ? 'bg-[#101214]/15 text-[#101214]' : 'bg-[#111822] text-[#BABABA]'}`}>
                {Object.values(completedDrillsMap).filter(Boolean).length}/3 Drills
              </span>
            )}
          </div>
        </button>

        {/* Step 3: Final Assessment (Strictly Locked until Drills 1, 2, 3 are done) */}
        <button
          onClick={() => {
            if (!allDrillsCompleted) {
              setLockedNotice(
                'Final Assessment is locked! Complete all 3 Guided Drills to unlock this assessment.'
              );
            } else {
              setLockedNotice(null);
              setActiveTab('assessment');
            }
          }}
          className={`py-3 px-4 rounded-xl font-semibold text-xs flex items-center justify-between transition-all ${
            !allDrillsCompleted
              ? 'bg-[#1C242F]/50 text-[#808080] border border-[#282F3A] cursor-not-allowed'
              : activeTab === 'assessment'
              ? 'bg-[#F47025] text-[#101214] cursor-pointer'
              : isMastered
              ? 'text-emerald-400 hover:text-emerald-300 hover:bg-[#22272E] bg-[#1C242F] cursor-pointer'
              : 'text-[#39C0FA] hover:bg-[#22272E] bg-[#1C242F] cursor-pointer'
          }`}
          title={!allDrillsCompleted ? 'Complete all 3 drills first to unlock' : 'Open Final Assessment'}
        >
          <div className="flex items-center gap-2">
            {!allDrillsCompleted ? (
              <Lock className="w-4 h-4 text-[#FF8F3C]" />
            ) : (
              <Trophy className="w-4 h-4" />
            )}
            <span>Step 3: Final Assessment</span>
          </div>
          <div className="font-mono text-xs">
            {!allDrillsCompleted ? (
              <span className="bg-[#111822] text-[#FF8F3C] px-2 py-0.5 rounded font-medium">Locked</span>
            ) : isMastered ? (
              <span className={activeTab === 'assessment' ? 'text-[#101214] font-semibold' : 'text-emerald-400 font-semibold'}>Mastered</span>
            ) : (
              <span className={activeTab === 'assessment' ? 'text-[#101214] font-semibold' : 'text-[#F47025] font-semibold'}>95% Acc</span>
            )}
          </div>
        </button>
      </div>

      {/* Locked Notice Alert */}
      {lockedNotice && (
        <div className="bg-[#FF8F3C]/10 border border-[#FF8F3C]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-[#FF8F3C] shrink-0" />
            <p className="text-xs text-[#FF8F3C] font-medium leading-relaxed">
              {lockedNotice}
            </p>
          </div>
          <button
            onClick={() => {
              setLockedNotice(null);
              setActiveTab('drills');
            }}
            className="px-4 py-2 bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-semibold text-xs rounded-xl transition-colors whitespace-nowrap self-end sm:self-auto flex items-center gap-1.5 cursor-pointer"
          >
            <span>Start Guided Drills Now</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* STEP 1: LEARN CONCEPT & FINGER POSITIONS */}
      {activeTab === 'learn' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <span className="text-xs font-medium text-[#F47025]">
                Step 1: Learning objective & posture
              </span>
              <h2 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4]">
                {lesson.objective}
              </h2>
              <p className="text-[#BABABA] leading-relaxed text-sm pt-2">
                {lesson.concept}
              </p>
            </div>

            {/* Target Keys Introduced */}
            {lesson.keysIntroduced.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-[#282F3A]">
                <span className="text-xs font-medium text-[#BABABA]">
                  Target keys introduced
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {lesson.keysIntroduced.map(key => (
                    <div
                      key={key}
                      className="px-4 py-2 rounded-xl bg-[#111822] border border-[#F47025]/40 text-[#F47025] font-mono font-semibold text-lg flex items-center gap-2"
                    >
                      <span>{key === ' ' ? 'Spacebar' : key.toUpperCase()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Anatomical Finger Assignment Table */}
            {lesson.targetFingers.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-[#282F3A]">
                <span className="text-xs font-medium text-[#BABABA]">
                  Finger assignments & reach guide
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {lesson.targetFingers.map(tf => {
                    const palette = FINGER_PALETTE[tf.finger] || {
                      name: tf.finger,
                      color: '#F47025',
                    };
                    return (
                      <div
                        key={tf.key}
                        className="p-3.5 rounded-2xl bg-[#111822] border border-[#282F3A] flex items-center justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="w-10 h-10 rounded-xl flex items-center justify-center font-mono font-semibold text-base"
                            style={{
                              backgroundColor: `${palette.color}25`,
                              borderColor: `${palette.color}60`,
                              borderWidth: '1px',
                              color: palette.color,
                            }}
                          >
                            {tf.key === ' ' ? '␣' : tf.key.toUpperCase()}
                          </span>
                          <div>
                            <span className="text-xs font-semibold text-[#F0F3F4] block">
                              {tf.key === ' ' ? 'Space' : `Key "${tf.key.toUpperCase()}"`}
                            </span>
                            <span className="text-xs text-[#BABABA] font-mono">
                              {tf.label || palette.name}
                            </span>
                          </div>
                        </div>
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: palette.color }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clear Primary Action Button to Proceed to Step 2: Guided Drills */}
            <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-[#282F3A]">
              <span className="text-xs text-[#BABABA]">
                3 progressive drills unlock Step 3: Final Assessment
              </span>
              <button
                onClick={handleStartDrills}
                className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Begin Step 2: Guided Drills (1/3)</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: GUIDED DRILLS ARENA */}
      {activeTab === 'drills' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          
          {/* Sub-drill sequence bar (Drill 1 -> Drill 2 -> Drill 3) */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#282F3A] pb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#F47025]" />
                <span className="text-xs font-semibold text-[#F0F3F4]">
                  Step 2: Guided Drills Sequence (Complete 1, 2, and 3 to unlock Assessment)
                </span>
              </div>
              <span className="text-xs font-mono text-[#BABABA]">
                Active Drill: <strong className="text-[#F47025]">{activeDrillIndex + 1} of 3</strong>
              </span>
            </div>

            {/* 3 Sequential Drill Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {drills.map((d, idx) => {
                const isDone = completedDrillsMap[idx] || allDrillsCompleted;
                const isActive = activeDrillIndex === idx;
                const isLocked = idx > 0 && !completedDrillsMap[idx - 1] && !allDrillsCompleted && !isAcademyGloballyOpen();

                return (
                  <button
                    key={d.id}
                    disabled={isLocked}
                    onClick={() => {
                      if (!isLocked) {
                        setActiveDrillIndex(idx);
                      }
                    }}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
                      isActive
                        ? 'bg-[#F47025]/15 border-[#F47025]/50 text-[#F47025] cursor-pointer'
                        : isDone
                        ? 'bg-[#111822] border-emerald-500/35 text-[#F0F3F4] hover:bg-[#22272E] cursor-pointer'
                        : isLocked
                        ? 'bg-[#111822]/50 border-[#282F3A] text-[#808080] cursor-not-allowed opacity-60'
                        : 'bg-[#111822] border-[#282F3A] text-[#BABABA] hover:bg-[#22272E] cursor-pointer'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-[#808080]">
                          Drill {idx + 1}
                        </span>
                        {isDone && (
                          <Check className="w-3.5 h-3.5 text-emerald-400 inline" />
                        )}
                        {isLocked && (
                          <Lock className="w-3 h-3 text-[#808080] inline" />
                        )}
                      </div>
                      <h4 className="font-semibold text-xs mt-0.5 line-clamp-1">{d.title}</h4>
                    </div>

                    <span
                      className={`text-xs font-mono px-2 py-0.5 rounded-full font-medium shrink-0 ${
                        isActive
                          ? 'bg-[#F47025] text-[#101214]'
                          : isDone
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : isLocked
                          ? 'bg-[#1C242F] text-[#808080]'
                          : 'bg-[#1C242F] text-[#BABABA]'
                      }`}
                    >
                      {isActive ? 'Active' : isDone ? 'Done' : isLocked ? 'Locked' : 'Ready'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Real-time Anatomical Finger Indicator */}
          {currentFingerGuide && (
            <div className="bg-[#1C242F] border border-[#F47025]/30 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center font-mono font-semibold text-2xl border"
                  style={{
                    backgroundColor: `${FINGER_PALETTE[currentFingerGuide.finger]?.color || '#F47025'}25`,
                    borderColor: `${FINGER_PALETTE[currentFingerGuide.finger]?.color || '#F47025'}60`,
                    color: FINGER_PALETTE[currentFingerGuide.finger]?.color || '#F47025',
                  }}
                >
                  {currentTargetChar === ' ' ? '␣' : currentTargetChar.toUpperCase()}
                </div>
                <div>
                  <span className="text-xs font-medium text-[#BABABA] block">
                    Drill {activeDrillIndex + 1} · {drills[activeDrillIndex]?.title}
                  </span>
                  <span className="text-sm font-semibold text-[#F0F3F4]">
                    Strike with{' '}
                    <strong
                      style={{
                        color: FINGER_PALETTE[currentFingerGuide.finger]?.color || '#F47025',
                      }}
                    >
                      {currentFingerGuide.label}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="text-right font-mono text-xs text-[#BABABA]">
                <span>Progress: </span>
                <strong className="text-[#39C0FA]">
                  {Math.round((inputText.length / activeTargetText.length) * 100)}%
                </strong>
              </div>
            </div>
          )}

          {/* Interactive Typing Arena */}
          <div
            onClick={() => inputRef.current?.focus()}
            className="relative bg-[var(--typing-bg)] border border-[#282F3A] hover:border-[#39C0FA]/40 rounded-3xl p-6 sm:p-8 cursor-text select-none min-h-[200px] flex flex-col justify-center transition-all overflow-hidden"
          >
            <div className="absolute top-0 inset-x-0 h-1 bg-[#1C242F]">
              <div
                className="h-full bg-[var(--typing-progress)] transition-[width] duration-150 ease-linear"
                style={{ width: `${Math.min(100, Math.round((inputText.length / Math.max(1, activeTargetText.length)) * 100))}%` }}
              />
            </div>
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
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
              aria-label="Typing drill input"
            />

            <div
              className="font-mono text-lg sm:text-2xl leading-relaxed tracking-wider text-left transition-all"
              style={{ fontFamily: "'Fira Code', monospace" }}
            >
              {activeTargetText.split('').map((char, idx) => {
                const isTyped = idx < inputText.length;
                const isCurrent = idx === inputText.length;
                const isCorrect = isTyped && inputText[idx] === char;
                const isWrong = isTyped && inputText[idx] !== char;

                return (
                  <span
                    key={idx}
                    className={`relative transition-colors ${
                      isCorrect
                        ? 'text-[var(--typing-correct)] font-medium'
                        : isWrong
                        ? 'text-[var(--typing-incorrect)] bg-[var(--typing-incorrect-bg)] underline decoration-2 underline-offset-4 rounded-xs'
                        : isCurrent
                        ? 'text-[var(--typing-caret)] font-bold bg-[#F47025]/15 rounded px-0.5'
                        : 'text-[var(--typing-untyped)]'
                    }`}
                  >
                    {isCurrent && (
                      <span className="absolute -top-1 left-0 bottom-0 w-0.5 bg-[var(--typing-caret)] animate-pulse" />
                    )}
                    {char === ' ' && isWrong ? '␣' : char}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Status & Restart */}
          <div className="flex items-center justify-between font-mono text-xs text-[#BABABA] px-2">
            <div className="flex items-center gap-4">
              <span>
                Typed: <strong className="text-[#F0F3F4]">{inputText.length}</strong> / {activeTargetText.length}
              </span>
              <span>
                Errors: <strong className="text-[#FF5B5C]">{currentKeystrokeErrors.length}</strong>
              </span>
            </div>

            <button
              onClick={() => {
                setInputText('');
                setStartTime(null);
                setCurrentKeystrokeErrors([]);
                setTimeout(() => inputRef.current?.focus(), 50);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#1C242F] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart Drill</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: FINAL ASSESSMENT ARENA */}
      {activeTab === 'assessment' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {!allDrillsCompleted ? (
            /* Locked Screen if accessed before completing Drills */
            <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#FF8F3C]/15 border border-[#FF8F3C]/30 text-[#FF8F3C] mx-auto flex items-center justify-center">
                <Lock className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-semibold text-[#F0F3F4]">
                Final Assessment is Locked
              </h3>
              <p className="text-sm text-[#BABABA] max-w-md mx-auto">
                Complete all 3 Guided Drills to unlock the Step 3 Final Assessment.
              </p>
              <button
                onClick={() => setActiveTab('drills')}
                className="px-6 py-3 bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-semibold text-xs rounded-2xl transition-all inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Go to Step 2: Guided Drills</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Unlocked Assessment Banner */}
              <div className="bg-[#1C242F] border border-[#F47025]/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#F8B81F]/15 border border-[#F8B81F]/40 flex items-center justify-center text-[#F8B81F] shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#F0F3F4]">
                      Step 3: Final Mastery Benchmark Assessment
                    </h3>
                    <p className="text-xs text-[#BABABA]">
                      Institutional touch typing requires a <strong className="text-[#F47025]">strict minimum 95% accuracy</strong> and <strong className="text-[#39C0FA]">{lesson.minWpm} WPM</strong>.
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1 rounded-xl bg-[#F47025]/15 text-[#F47025] border border-[#F47025]/30 text-xs font-mono font-bold self-start sm:self-auto">
                  Strict Benchmark: ≥95% Acc
                </span>
              </div>

              {/* Typing Arena */}
              <div
                onClick={() => inputRef.current?.focus()}
                className="relative bg-[var(--typing-bg)] border border-[#282F3A] hover:border-[#39C0FA]/40 rounded-3xl p-6 sm:p-8 cursor-text select-none min-h-[220px] flex flex-col justify-center transition-all overflow-hidden"
              >
                <div className="absolute top-0 inset-x-0 h-1 bg-[#1C242F]">
                  <div
                    className="h-full bg-[var(--typing-progress)] transition-[width] duration-150 ease-linear"
                    style={{ width: `${Math.min(100, Math.round((inputText.length / Math.max(1, activeTargetText.length)) * 100))}%` }}
                  />
                </div>
                <input
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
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
                  aria-label="Final assessment typing input"
                />

                <div
                  className="font-mono text-lg sm:text-2xl leading-relaxed tracking-wider text-left transition-all"
                  style={{ fontFamily: "'Fira Code', monospace" }}
                >
                  {activeTargetText.split('').map((char, idx) => {
                    const isTyped = idx < inputText.length;
                    const isCurrent = idx === inputText.length;
                    const isCorrect = isTyped && inputText[idx] === char;
                    const isWrong = isTyped && inputText[idx] !== char;

                    return (
                      <span
                        key={idx}
                        className={`relative transition-colors ${
                          isCorrect
                            ? 'text-[var(--typing-correct)] font-medium'
                            : isWrong
                            ? 'text-[var(--typing-incorrect)] bg-[var(--typing-incorrect-bg)] underline decoration-2 underline-offset-4 rounded-xs'
                            : isCurrent
                            ? 'text-[var(--typing-caret)] font-bold bg-[#F47025]/15 rounded px-0.5'
                            : 'text-[var(--typing-untyped)]'
                        }`}
                      >
                        {isCurrent && (
                          <span className="absolute -top-1 left-0 bottom-0 w-0.5 bg-[var(--typing-caret)] animate-pulse" />
                        )}
                        {char === ' ' && isWrong ? '␣' : char}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Status & Restart */}
              <div className="flex items-center justify-between font-mono text-xs text-[#BABABA] px-2">
                <div className="flex items-center gap-4">
                  <span>
                    Typed: <strong className="text-[#F0F3F4]">{inputText.length}</strong> / {activeTargetText.length}
                  </span>
                  <span>
                    Errors: <strong className="text-[#FF5B5C]">{currentKeystrokeErrors.length}</strong>
                  </span>
                </div>

                <button
                  onClick={() => {
                    setInputText('');
                    setStartTime(null);
                    setCurrentKeystrokeErrors([]);
                    setTimeout(() => inputRef.current?.focus(), 50);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#1C242F] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restart Assessment</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* RESULTS & TRANSITION MODAL */}
      {showResultsModal && lastAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-6 text-center animate-in zoom-in duration-300">
            {/* Header Icon */}
            <div
              className={`w-20 h-20 rounded-3xl mx-auto flex items-center justify-center border ${
                isNewlyMastered || (isMastered && activeTab === 'assessment')
                  ? 'bg-[#F8B81F]/15 border-[#F8B81F]/40 text-[#F8B81F]'
                  : activeTab === 'drills'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
              }`}
            >
              {isNewlyMastered || (isMastered && activeTab === 'assessment') ? (
                <Trophy className="w-10 h-10" />
              ) : activeTab === 'drills' ? (
                <CheckCircle2 className="w-10 h-10" />
              ) : (
                <AlertCircle className="w-10 h-10" />
              )}
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#F47025]">
                {activeTab === 'assessment'
                  ? 'Step 3: Final assessment results'
                  : `Step 2: Guided drill ${activeDrillIndex + 1} of 3 complete`}
              </span>
              <h2 className="text-2xl font-semibold text-[#F0F3F4]">
                {activeTab === 'assessment'
                  ? isNewlyMastered || (lastAttempt.accuracy >= 95 && lastAttempt.wpm >= lesson.minWpm)
                    ? 'Lesson Mastered'
                    : 'Benchmark Not Met'
                  : `Drill ${activeDrillIndex + 1} Complete`}
              </h2>
              <p className="text-xs text-[#BABABA] max-w-sm mx-auto leading-relaxed">
                {activeTab === 'assessment' ? (
                  lastAttempt.accuracy >= 95 && lastAttempt.wpm >= lesson.minWpm ? (
                    'You met the 95% accuracy benchmark. The next lesson is now unlocked.'
                  ) : (
                    `Mastery requires at least 95% accuracy (You scored ${lastAttempt.accuracy}%). Focus on eliminating errors and retry.`
                  )
                ) : activeDrillIndex < 2 ? (
                  `Proceed to Drill ${activeDrillIndex + 2} of 3 to continue training.`
                ) : (
                  'All 3 Guided Drills completed! Step 3: Final Assessment is now unlocked.'
                )}
              </p>
            </div>

            {/* Performance Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
              <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-2xl">
                <span className="text-xs text-[#808080] font-medium block">Speed</span>
                <span className="text-xl font-semibold text-[#39C0FA]">{lastAttempt.wpm} <span className="text-xs text-[#BABABA]">WPM</span></span>
              </div>
              <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-2xl">
                <span className="text-xs text-[#808080] font-medium block">Accuracy</span>
                <span
                  className={`text-xl font-semibold ${
                    lastAttempt.accuracy >= 95
                      ? 'text-emerald-400'
                      : 'text-[#F47025]'
                  }`}
                >
                  {lastAttempt.accuracy}%
                </span>
              </div>
              <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-2xl">
                <span className="text-xs text-[#808080] font-medium block">Duration</span>
                <span className="text-xl font-semibold text-[#F0F3F4]">{lastAttempt.timeTakenSeconds}s</span>
              </div>
              <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-2xl">
                <span className="text-xs text-[#808080] font-medium block">Errors</span>
                <span className="text-xl font-semibold text-rose-400">{lastAttempt.errors}</span>
              </div>
            </div>

            {/* Sequential Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <button
                onClick={() => {
                  setShowResultsModal(false);
                  setInputText('');
                  setStartTime(null);
                  setCurrentKeystrokeErrors([]);
                  setTimeout(() => inputRef.current?.focus(), 100);
                }}
                className="w-full sm:w-1/2 py-3 rounded-2xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Exercise</span>
              </button>

              {activeTab === 'drills' ? (
                <button
                  onClick={handleNextDrillOrAssessment}
                  className="w-full sm:w-1/2 py-3 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>
                    {activeDrillIndex === 0
                      ? 'Proceed to Drill 2 (2/3)'
                      : activeDrillIndex === 1
                      ? 'Proceed to Drill 3 (3/3)'
                      : 'Unlock Final Assessment'}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : isNewlyMastered && nextLessonInfo && onNextLesson ? (
                <button
                  onClick={() => {
                    setShowResultsModal(false);
                    onNextLesson(nextLessonInfo.lesson.id);
                  }}
                  className="w-full sm:w-1/2 py-3 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Next Lesson: Learn Concept</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={() => setShowResultsModal(false)}
                  className="w-full sm:w-1/2 py-3 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all cursor-pointer"
                >
                  Continue
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
