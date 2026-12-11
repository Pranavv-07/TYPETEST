import React, { useState, useEffect, useRef } from 'react';
import { StudentAcademyProfile } from '../../types';
import {
  getTopWeakKeys,
  generateWeakKeysDrill,
  recordStudentLessonAttempt
} from '../../services/academyService';
import { soundController } from '../../utils/audio';
import {
  Crosshair,
  X,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Zap,
  Target
} from 'lucide-react';

interface WeakKeysPracticeModalProps {
  studentId: string;
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated: (updated: StudentAcademyProfile) => void;
}

export const WeakKeysPracticeModal: React.FC<WeakKeysPracticeModalProps> = ({
  studentId,
  isOpen,
  onClose,
  onProfileUpdated,
}) => {
  const [weakKeysList, setWeakKeysList] = useState<{ key: string; count: number }[]>([]);
  const [drill, setDrill] = useState<{ title: string; practiceText: string }>({
    title: '',
    practiceText: '',
  });

  const [inputText, setInputText] = useState('');
  const [startTime, setStartTime] = useState<number | null>(null);
  const [errorsList, setErrorsList] = useState<string[]>([]);
  const [isCompleted, setIsCompleted] = useState(false);
  const [stats, setStats] = useState<{ wpm: number; accuracy: number } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const topKeys = getTopWeakKeys(studentId, 5);
      setWeakKeysList(topKeys);
      const generated = generateWeakKeysDrill(topKeys.map(k => k.key));
      setDrill(generated);

      setInputText('');
      setStartTime(null);
      setErrorsList([]);
      setIsCompleted(false);
      setStats(null);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, studentId]);

  if (!isOpen) return null;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const target = drill.practiceText;

    if (!startTime && val.length > 0) {
      setStartTime(Date.now());
    }

    if (val.length > inputText.length) {
      const idx = val.length - 1;
      const expected = target[idx];
      const typed = val[idx];
      if (expected !== typed) {
        soundController.playErrorSound();
        if (expected) {
          setErrorsList(prev => [...prev, expected]);
        }
      } else {
        soundController.playKeySound(typed);
      }
    }

    setInputText(val);

    if (val.length >= target.length) {
      finishDrill(val);
    }
  };

  const finishDrill = (typedVal: string) => {
    const finishTimestamp = Date.now();
    const elapsedMinutes = startTime
      ? Math.max(0.08, (finishTimestamp - startTime) / 60000)
      : 0.2;

    let correct = 0;
    for (let i = 0; i < typedVal.length; i++) {
      if (typedVal[i] === drill.practiceText[i]) correct++;
    }

    const netWpm = Math.max(0, Math.round((correct / 5) / elapsedMinutes));
    const accuracy = typedVal.length > 0
      ? Math.max(0, Math.round((correct / typedVal.length) * 100))
      : 100;

    setStats({ wpm: netWpm, accuracy });
    setIsCompleted(true);
  };

  const handleReset = () => {
    setInputText('');
    setStartTime(null);
    setErrorsList([]);
    setIsCompleted(false);
    setStats(null);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-2xl w-full space-y-6 relative animate-in zoom-in duration-300">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <Crosshair className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4]">
              Weak Keys Targeted Practice
            </h2>
          </div>
        </div>

        {/* Weak Keys Identified Pill Badges */}
        <div className="p-4 rounded-2xl bg-[#111822] border border-[#282F3A] space-y-2">
          <span className="text-xs font-medium text-[#BABABA] block">
            Your most frequently missed keys
          </span>
          <div className="flex flex-wrap gap-2">
            {weakKeysList.length > 0 ? (
              weakKeysList.map(item => (
                <div
                  key={item.key}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-center gap-2"
                >
                  <strong className="text-sm font-semibold text-rose-300">
                    '{item.key.toUpperCase()}'
                  </strong>
                  <span className="text-xs text-rose-400/80">({item.count} errors)</span>
                </div>
              ))
            ) : (
              <span className="text-xs text-[#808080] italic">
                No persistent weak keys detected yet! Great precision.
              </span>
            )}
          </div>
        </div>

        {/* Typing Box */}
        {!isCompleted ? (
          <div className="space-y-4">
            <div
              onClick={() => inputRef.current?.focus()}
              className="relative bg-[var(--typing-bg)] border border-[#282F3A] hover:border-[#39C0FA]/40 rounded-2xl p-6 cursor-text min-h-[160px] flex flex-col justify-center overflow-hidden"
            >
              <div className="absolute top-0 inset-x-0 h-1 bg-[#1C242F]">
                <div
                  className="h-full bg-[var(--typing-progress)] transition-[width] duration-150 ease-linear"
                  style={{ width: `${Math.min(100, Math.round((inputText.length / Math.max(1, drill.practiceText.length)) * 100))}%` }}
                />
              </div>
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={handleInputChange}
                autoFocus
                className="absolute inset-0 opacity-0 cursor-default"
                aria-label="Weak keys practice input"
              />

              <div
                className="font-mono text-base sm:text-lg leading-relaxed tracking-wide text-left"
                style={{ fontFamily: "'Fira Code', monospace" }}
              >
                {drill.practiceText.split('').map((char, idx) => {
                  const isTyped = idx < inputText.length;
                  const isCurrent = idx === inputText.length;
                  const isCorrect = isTyped && inputText[idx] === char;
                  const isWrong = isTyped && inputText[idx] !== char;

                  return (
                    <span
                      key={idx}
                      className={`relative ${
                        isCorrect
                          ? 'text-[var(--typing-correct)]'
                          : isWrong
                          ? 'text-[var(--typing-incorrect)] bg-[var(--typing-incorrect-bg)] underline decoration-2 underline-offset-4 rounded-xs'
                          : isCurrent
                          ? 'text-[var(--typing-caret)] font-bold bg-[#F47025]/15 rounded px-0.5'
                          : 'text-[var(--typing-untyped)]'
                      }`}
                    >
                      {isCurrent && (
                        <span className="absolute -top-0.5 left-0 bottom-0 w-0.5 bg-[var(--typing-caret)] animate-pulse" />
                      )}
                      {char}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between font-mono text-xs text-[#BABABA]">
              <span>Progress: {Math.round((inputText.length / drill.practiceText.length) * 100)}%</span>
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        ) : (
          /* Completion Stats */
          <div className="space-y-6 text-center animate-in fade-in duration-300">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-semibold text-[#F0F3F4]">
                Precision Drill Completed
              </h3>
              <p className="text-xs text-[#BABABA]">
                Targeted repetition strengthens motor memory on your weak keys.
              </p>
            </div>

            {stats && (
              <div className="grid grid-cols-2 gap-3 max-w-xs mx-auto font-mono">
                <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-2xl">
                  <span className="text-xs text-[#808080] font-medium block">Speed</span>
                  <span className="text-2xl font-semibold text-[#39C0FA]">{stats.wpm} WPM</span>
                </div>
                <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-2xl">
                  <span className="text-xs text-[#808080] font-medium block">Accuracy</span>
                  <span className="text-2xl font-semibold text-[#F47025]">{stats.accuracy}%</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={handleReset}
                className="px-6 py-3 rounded-2xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] font-semibold text-xs transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Practice Another Drill</span>
              </button>
              <button
                onClick={onClose}
                className="px-6 py-3 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all cursor-pointer"
              >
                Return to Curriculum
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
