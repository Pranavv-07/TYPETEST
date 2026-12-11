import React, { useState, useRef, useEffect } from 'react';
import { AcademyDiagnosticResult, StudentAcademyProfile } from '../../types';
import {
  evaluateDiagnosticAssessment,
  applyDiagnosticPlacement
} from '../../services/academyService';
import { soundController } from '../../utils/audio';
import {
  X,
  Gauge,
  Target,
  Trophy,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

interface DiagnosticModalProps {
  studentId: string;
  isOpen: boolean;
  onClose: () => void;
  onPlacementApplied: (updatedProfile: StudentAcademyProfile) => void;
}

const DIAGNOSTIC_PASSAGE =
  'Touch typing enables your fingers to translate ideas directly into digital expression without conscious effort. By establishing strong keyboard anchors on the home row, you unlock remarkable speed, razor-sharp accuracy, and uninterrupted mental flow.';

export const DiagnosticModal: React.FC<DiagnosticModalProps> = ({
  studentId,
  isOpen,
  onClose,
  onPlacementApplied,
}) => {
  const [inputText, setInputText] = useState('');
  const [startTime, setStartTime] = useState<number | null>(null);
  const [errorsList, setErrorsList] = useState<string[]>([]);
  const [result, setResult] = useState<AcademyDiagnosticResult | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setInputText('');
      setStartTime(null);
      setErrorsList([]);
      setResult(null);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!startTime && val.length > 0) {
      setStartTime(Date.now());
    }

    if (val.length > inputText.length) {
      const idx = val.length - 1;
      const expected = DIAGNOSTIC_PASSAGE[idx];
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

    if (val.length >= DIAGNOSTIC_PASSAGE.length) {
      finishDiagnostic(val);
    }
  };

  const finishDiagnostic = (typedVal: string) => {
    const finishTimestamp = Date.now();
    const elapsedMinutes = startTime
      ? Math.max(0.1, (finishTimestamp - startTime) / 60000)
      : 0.5;

    let correctChars = 0;
    let incorrectChars = 0;
    const errorKeys: string[] = [];

    for (let i = 0; i < typedVal.length; i++) {
      if (typedVal[i] === DIAGNOSTIC_PASSAGE[i]) {
        correctChars++;
      } else {
        incorrectChars++;
        if (DIAGNOSTIC_PASSAGE[i]) {
          errorKeys.push(DIAGNOSTIC_PASSAGE[i]);
        }
      }
    }

    const netWpm = Math.max(0, Math.round((correctChars / 5) / elapsedMinutes));
    const accuracy = typedVal.length > 0
      ? Math.max(0, Math.round((correctChars / typedVal.length) * 100))
      : 100;
    const consistency = Math.min(100, Math.max(60, 100 - incorrectChars * 3));

    const evalResult = evaluateDiagnosticAssessment(
      netWpm,
      accuracy,
      incorrectChars,
      consistency,
      [...new Set(errorKeys)]
    );

    setResult(evalResult);
  };

  const handleApplyPlacement = (skipToRecommended: boolean) => {
    if (!result) return;
    const updated = applyDiagnosticPlacement(studentId, result, skipToRecommended);
    onPlacementApplied(updated);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-2xl w-full space-y-6 relative animate-in zoom-in duration-300">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#F0F3F4] border border-[#282F3A] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F47025]/15 border border-[#F47025]/30 flex items-center justify-center text-[#F47025]">
            <Gauge className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4]">
              Diagnostic Typing Assessment
            </h2>
            <p className="text-xs text-[#BABABA]">
              Evaluate your current baseline speed and accuracy to find your starting point.
            </p>
          </div>
        </div>

        {!result ? (
          /* Active Test Screen */
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#111822] border border-[#282F3A] space-y-2">
              <span className="text-xs font-medium text-[#F47025] block">
                Diagnostic passage
              </span>
              <p className="text-xs text-[#BABABA] leading-relaxed">
                Type the passage below naturally at your usual pace. Do not rush; natural accuracy is the primary placement metric.
              </p>
            </div>

            {/* Interactive typing area */}
            <div
              onClick={() => inputRef.current?.focus()}
              className="relative bg-[var(--typing-bg)] border border-[#282F3A] hover:border-[#39C0FA]/40 rounded-2xl p-6 cursor-text min-h-[160px] flex flex-col justify-center overflow-hidden"
            >
              <div className="absolute top-0 inset-x-0 h-1 bg-[#1C242F]">
                <div
                  className="h-full bg-[var(--typing-progress)] transition-[width] duration-150 ease-linear"
                  style={{ width: `${Math.min(100, Math.round((inputText.length / DIAGNOSTIC_PASSAGE.length) * 100))}%` }}
                />
              </div>
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={handleInputChange}
                autoFocus
                className="absolute inset-0 opacity-0 cursor-default"
                aria-label="Diagnostic test input"
              />

              <div
                className="font-mono text-base sm:text-lg leading-relaxed tracking-wide text-left"
                style={{ fontFamily: "'Fira Code', monospace" }}
              >
                {DIAGNOSTIC_PASSAGE.split('').map((char, idx) => {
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
              <span>Progress: <strong className="text-[#39C0FA]">{Math.round((inputText.length / DIAGNOSTIC_PASSAGE.length) * 100)}%</strong></span>
              <span>Errors: <strong className="text-[#FF5B5C]">{errorsList.length}</strong></span>
            </div>
          </div>
        ) : (
          /* Results & Placement Recommendation Screen */
          <div className="space-y-6 animate-in fade-in duration-300">
            {/* Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
              <div className="p-3.5 bg-[#111822] border border-[#282F3A] rounded-2xl text-center">
                <span className="text-xs text-[#808080] font-medium block">Speed</span>
                <span className="text-2xl font-semibold text-[#39C0FA]">{result.wpm} <span className="text-xs text-[#BABABA]">WPM</span></span>
              </div>
              <div className="p-3.5 bg-[#111822] border border-[#282F3A] rounded-2xl text-center">
                <span className="text-xs text-[#808080] font-medium block">Accuracy</span>
                <span className="text-2xl font-semibold text-[#F47025]">{result.accuracy}%</span>
              </div>
              <div className="p-3.5 bg-[#111822] border border-[#282F3A] rounded-2xl text-center">
                <span className="text-xs text-[#808080] font-medium block">Consistency</span>
                <span className="text-2xl font-semibold text-[#39C0FA]">{result.consistency}%</span>
              </div>
              <div className="p-3.5 bg-[#111822] border border-[#282F3A] rounded-2xl text-center">
                <span className="text-xs text-[#808080] font-medium block">Mistakes</span>
                <span className="text-2xl font-semibold text-rose-400">{result.errors}</span>
              </div>
            </div>

            {/* Placement Recommendation Box */}
            <div className="p-5 rounded-2xl bg-[#F47025]/10 border border-[#F47025]/30 space-y-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#F8B81F]" />
                <span className="text-xs font-medium text-[#F47025]">
                  Curriculum placement recommendation
                </span>
              </div>
              <h3 className="text-lg font-semibold text-[#F0F3F4]">
                {result.recommendedLevelTitle}
              </h3>
              <p className="text-xs text-[#BABABA] leading-relaxed">
                {result.placementMessage}
              </p>
            </div>

            {/* Choice Buttons */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              {result.recommendedLevelId > 1 && (
                <button
                  onClick={() => handleApplyPlacement(true)}
                  className="w-full sm:w-1/2 py-3.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Start at Level {result.recommendedLevelId} (Unlock Preceding)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <button
                onClick={() => handleApplyPlacement(false)}
                className={`w-full ${
                  result.recommendedLevelId > 1 ? 'sm:w-1/2' : 'w-full'
                } py-3.5 rounded-2xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer`}
              >
                <span>Start from Level 1 (Fundamentals)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
