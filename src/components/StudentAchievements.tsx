import React, { useState, useMemo } from 'react';
import {
  ALL_ACHIEVEMENTS,
  AchievementCategory,
  EvaluatedBadge,
  evaluateStudentAchievements
} from '../data/achievementBadges';
import {
  Trophy,
  Award,
  Zap,
  Flame,
  GraduationCap,
  Target,
  Lock,
  CheckCircle2,
  Filter,
  Shield,
  Keyboard,
  ArrowRight,
  Info
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface StudentAchievementsProps {
  studentProfile: {
    currentLevelId: number;
    streakDays: number;
    longestStreakDays?: number;
    lessonProgress: Record<string, { status: string }>;
  };
  submissions: Array<{ netWpm: number; accuracy: number; timestamp?: string }>;
  rollNo?: string;
  onOpenAcademy?: () => void;
  onOpenPractice?: () => void;
}

export const StudentAchievements: React.FC<StudentAchievementsProps> = ({
  studentProfile,
  submissions,
  rollNo,
  onOpenAcademy,
  onOpenPractice
}) => {
  const [selectedCategory, setSelectedCategory] = useState<AchievementCategory | 'all'>('all');
  const [selectedBadge, setSelectedBadge] = useState<EvaluatedBadge | null>(null);

  const evaluatedData = useMemo(() => {
    return evaluateStudentAchievements(studentProfile, submissions, rollNo);
  }, [studentProfile, submissions, rollNo]);

  const filteredBadges = useMemo(() => {
    if (selectedCategory === 'all') return evaluatedData.badges;
    return evaluatedData.badges.filter(b => b.category === selectedCategory);
  }, [evaluatedData.badges, selectedCategory]);

  const handleBadgeClick = (badge: EvaluatedBadge) => {
    setSelectedBadge(badge);
    if (badge.isUnlocked) {
      confetti({
        particleCount: 40,
        spread: 60,
        origin: { y: 0.7 }
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-[#3EB75E] font-semibold">
              {evaluatedData.unlockedCount} / {evaluatedData.totalCount} Unlocked
            </span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4]">
            Student Achievement Badges & Milestones
          </h2>
          <p className="text-xs text-[#BABABA] leading-relaxed">
            Unlock prestige badge credentials, artisan keyboard badges, and speed trophies across WPM speed barriers, daily streak consistency, curriculum tiers, and precision.
          </p>

          <div className="w-full max-w-md pt-2 space-y-1">
            <div className="flex justify-between text-xs font-mono text-[#BABABA] font-medium">
              <span>Overall Completion Progress</span>
              <span className="text-[#F47025]">{evaluatedData.completionPercent}%</span>
            </div>
            <div className="w-full h-3 bg-[#111822] rounded-full overflow-hidden border border-[#282F3A]">
              <div
                className="h-full bg-gradient-to-r from-[#F47025] to-[#39C0FA] rounded-full transition-all duration-700"
                style={{ width: `${evaluatedData.completionPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Quick Launch Buttons */}
        <div className="flex flex-wrap gap-2.5 shrink-0">
          {onOpenAcademy && (
            <button
              onClick={onOpenAcademy}
              className="px-4 py-2.5 rounded-xl bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Academy Levels</span>
            </button>
          )}
          {onOpenPractice && (
            <button
              onClick={onOpenPractice}
              className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-4 h-4 text-[#39C0FA]" />
              <span>Speed Drills</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#282F3A] pb-4">
        {[
          { id: 'all', label: 'All Achievements', icon: Trophy, count: evaluatedData.totalCount },
          { id: 'wpm', label: 'WPM Milestones', icon: Zap, count: ALL_ACHIEVEMENTS.filter(b => b.category === 'wpm').length },
          { id: 'streak', label: 'Daily Streaks', icon: Flame, count: ALL_ACHIEVEMENTS.filter(b => b.category === 'streak').length },
          { id: 'curriculum', label: 'Keyboard Tiers (1-7)', icon: Keyboard, count: ALL_ACHIEVEMENTS.filter(b => b.category === 'curriculum').length },
          { id: 'accuracy', label: 'Precision Marksman', icon: Target, count: ALL_ACHIEVEMENTS.filter(b => b.category === 'accuracy').length },
          { id: 'experience', label: 'Exam Volume', icon: Shield, count: ALL_ACHIEVEMENTS.filter(b => b.category === 'experience').length }
        ].map(cat => {
          const Icon = cat.icon;
          const isActive = selectedCategory === cat.id;

          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id as any)}
              className={`px-4 py-2 rounded-2xl text-xs font-medium transition-all flex items-center gap-2 cursor-pointer border ${
                isActive
                  ? 'bg-[#03519B] text-white font-semibold border-[#39C0FA]/50'
                  : 'bg-[#1C242F] border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#39C0FA]'}`} />
              <span>{cat.label}</span>
              <span className={`text-xs px-1.5 rounded-full font-mono ${
                isActive ? 'bg-[#101214]/25 text-white' : 'bg-[#111822] text-[#808080]'
              }`}>
                {cat.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Badges Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredBadges.map(badge => {
          return (
            <div
              key={badge.id}
              onClick={() => handleBadgeClick(badge)}
              className={`rounded-3xl p-5 border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-4 group ${
                badge.isUnlocked
                  ? `bg-gradient-to-b ${badge.badgeBg} hover:scale-[1.02] shadow-xl hover:shadow-2xl`
                  : 'bg-[#111822] border-[#282F3A] opacity-70 hover:opacity-90'
              }`}
            >
              <div className="space-y-3">
                {/* Top status bar */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#BABABA] capitalize">
                      {badge.tier}
                    </span>
                    {badge.keyboardType && (
                      <span className="text-xs font-medium text-[#F8B81F]">
                        · {badge.keyboardType.split(' ')[0]}
                      </span>
                    )}
                  </div>

                  {badge.isUnlocked ? (
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/40 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-[#3EB75E]" />
                      Unlocked
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#1C242F] text-[#808080] border border-[#282F3A] flex items-center gap-1">
                      <Lock className="w-3 h-3 text-[#808080]" />
                      Locked
                    </span>
                  )}
                </div>

                {/* Badge Icon & Name */}
                <div className="flex items-start gap-3.5">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shrink-0 border transition-transform ${
                    badge.isUnlocked
                      ? 'bg-[#1C242F] border-[#282F3A]'
                      : 'bg-[#1C242F]/50 border-[#282F3A] grayscale'
                  }`}>
                    {badge.icon}
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-[#F0F3F4] group-hover:text-[#39C0FA] transition-colors">
                      {badge.name}
                    </h3>
                    <p className="text-xs font-medium text-[#BABABA]">
                      {badge.tagline}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#BABABA] line-clamp-2 leading-relaxed">
                  {badge.description}
                </p>

                {/* Hardware Spec callout if available */}
                {badge.switchType && (
                  <div className="p-2 rounded-xl bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#BABABA] flex items-center gap-2">
                    <Keyboard className="w-3.5 h-3.5 text-[#F47025] shrink-0" />
                    <span className="truncate">Hardware: <strong className="text-[#F0F3F4]">{badge.switchType}</strong></span>
                  </div>
                )}
              </div>

              {/* Progress Bar / Requirement */}
              <div className="space-y-1.5 pt-3 border-t border-[#282F3A]">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-[#BABABA]">{badge.requirementText}</span>
                  <span className={`font-semibold ${badge.isUnlocked ? 'text-[#3EB75E]' : 'text-[#808080]'}`}>
                    {badge.isUnlocked ? '100%' : `${badge.currentProgress}%`}
                  </span>
                </div>

                <div className="w-full h-2 bg-[#111822] rounded-full overflow-hidden border border-[#282F3A]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      badge.isUnlocked
                        ? 'bg-[#3EB75E]'
                        : 'bg-[#282F3A]'
                    }`}
                    style={{ width: `${badge.isUnlocked ? 100 : badge.currentProgress}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Badge Detail Modal */}
      {selectedBadge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 text-center relative overflow-hidden">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-[#111822] border-2 border-[#282F3A] flex items-center justify-center text-4xl shadow-xl">
              {selectedBadge.icon}
            </div>

            <div className="space-y-1">
              <span className="text-xs font-medium text-[#39C0FA] capitalize">
                {selectedBadge.tier} Tier · {selectedBadge.category}
              </span>
              <h3 className="text-xl font-semibold text-[#F0F3F4] mt-1">
                {selectedBadge.name}
              </h3>
              <p className="text-xs text-[#BABABA] font-medium">
                {selectedBadge.tagline}
              </p>
            </div>

            <p className="text-xs text-[#BABABA] leading-relaxed bg-[#111822] p-4 rounded-2xl border border-[#282F3A] text-left">
              {selectedBadge.description}
            </p>

            {selectedBadge.keyboardType && (
              <div className="bg-[#111822] p-3 rounded-2xl border border-[#282F3A] text-left space-y-1 text-xs font-mono">
                <div className="text-[#808080] text-xs font-medium">Reward Mechanical Chassis</div>
                <div className="font-semibold text-[#F0F3F4]">{selectedBadge.keyboardType}</div>
                {selectedBadge.switchType && (
                  <div className="text-xs text-[#F47025]">Switches: {selectedBadge.switchType}</div>
                )}
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#111822] border border-[#282F3A] flex items-center justify-between text-xs font-mono">
              <span className="text-[#BABABA]">Status:</span>
              <span className={`font-bold ${selectedBadge.isUnlocked ? 'text-[#3EB75E]' : 'text-[#F8B81F]'}`}>
                {selectedBadge.isUnlocked ? '✓ UNLOCKED & VERIFIED' : `IN PROGRESS (${selectedBadge.currentProgress}%)`}
              </span>
            </div>

            <button
              onClick={() => setSelectedBadge(null)}
              className="w-full py-3 bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
            >
              Close Showcase
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
