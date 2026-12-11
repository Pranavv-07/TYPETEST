import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  Trophy,
  Clock,
  Target,
  Zap,
  Activity,
  Calendar,
  Flame,
  CheckCircle2,
  GraduationCap,
  ArrowRight
} from 'lucide-react';
import { PerformanceOverTimeChart } from './PerformanceOverTimeChart';
import { D3FingerHeatmap } from './D3FingerHeatmap';
import {
  getStudentAcademyProfile,
  getActiveCurriculum,
  getStudentAttemptHistory,
  calculateStreakFromDates,
  isAcademyGloballyOpen
} from '../services/academyService';

interface StudentDashboardProps {
  onOpenAcademy?: () => void;
  onStartPractice?: (text?: string, title?: string) => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  onOpenAcademy,
  onStartPractice
}) => {
  const { currentUser, submissions } = useApp();

  const academyProfile = useMemo(() => {
    return getStudentAcademyProfile(currentUser?.id || 'guest_student');
  }, [currentUser]);

  const curriculum = useMemo(() => getActiveCurriculum(), []);

  const academyStats = useMemo(() => {
    let total = 0;
    let mastered = 0;
    curriculum.levels.forEach(lvl => {
      lvl.lessons.forEach(lsn => {
        total++;
        if (academyProfile.lessonProgress[lsn.id]?.status === 'mastered') mastered++;
      });
    });
    return {
      mastered,
      total,
      percent: total > 0 ? Math.round((mastered / total) * 100) : 0,
      currentLevel:
        curriculum.levels.find(l => l.id === academyProfile.currentLevelId) || curriculum.levels[0],
    };
  }, [curriculum, academyProfile]);

  const mySubmissions = useMemo(
    () =>
      submissions.filter(
        s =>
          s.studentId === currentUser?.id ||
          (currentUser?.rollNo &&
            s.rollNo &&
            s.rollNo.trim().toUpperCase() === currentUser.rollNo.trim().toUpperCase()) ||
          (currentUser?.username &&
            s.rollNo &&
            s.rollNo.trim().toUpperCase() === currentUser.username.trim().toUpperCase()) ||
          (currentUser?.name &&
            s.studentName &&
            s.studentName.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
      ),
    [submissions, currentUser]
  );

  const stats = useMemo(() => {
    let bestWpm = 0;
    let sumWpm = 0;
    let sumAccuracy = 0;
    let totalTime = 0;
    let testsCompleted = 0;

    mySubmissions.forEach(sub => {
      testsCompleted++;
      if (sub.netWpm > bestWpm) bestWpm = sub.netWpm;
      sumWpm += sub.netWpm;
      sumAccuracy += sub.accuracy;
      totalTime += sub.timeTaken || 60;
    });

    // Calculate daily streak from combined test and drill dates
    const dates: string[] = [];
    mySubmissions.forEach(s => {
      if (s.timestamp) dates.push(s.timestamp);
    });
    if (currentUser?.id) {
      const attempts = getStudentAttemptHistory(currentUser.id);
      attempts.forEach(a => {
        if (a.timestamp) dates.push(a.timestamp);
      });
    }
    const streakData = calculateStreakFromDates(dates);

    return {
      bestWpm,
      avgWpm: testsCompleted > 0 ? Math.round(sumWpm / testsCompleted) : 0,
      avgAccuracy: testsCompleted > 0 ? Math.round((sumAccuracy / testsCompleted) * 10) / 10 : 100,
      totalTimeMinutes: Math.round(totalTime / 60),
      testsCompleted,
      currentStreak: streakData.currentStreak,
      practicedToday: streakData.practicedToday,
    };
  }, [mySubmissions, currentUser?.id]);

  return (
    <div className="space-y-6">
      {/* Student Top Performance Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#1C242F] border border-[#282F3A] p-6 rounded-3xl">
        <div>
          <h2 className="text-xl font-semibold text-[#F0F3F4]">
            Overall Diagnostic Performance Overview
          </h2>
          <p className="text-xs text-[#BABABA] mt-1">
            Real-time metric telemetry computed from institutional benchmarks and academy drills.
          </p>
        </div>
        <span className="px-4 py-2 rounded-xl bg-[#03519B]/30 border border-[#39C0FA]/50 text-[#39C0FA] font-mono text-xs font-semibold shrink-0 self-start sm:self-auto">
          Verified Assessment Record
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {/* Streak Card */}
        <div className="bg-[#1C242F] border border-[#F47025] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-2 bg-[#F47025]/20 text-[#F47025] rounded-xl">
              <Flame size={18} className="fill-[#F47025]" />
            </div>
            <h3 className="text-xs font-semibold text-[#F47025] uppercase tracking-wide">CURRENT STREAK</h3>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-semibold text-[#F0F3F4]">{stats.currentStreak}</span>
            <span className="text-xs font-medium text-[#BABABA]">days</span>
          </div>
        </div>

        {/* Best WPM */}
        <div className="bg-[#1C242F] border border-[#282F3A] p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center space-x-2 text-[#BABABA] mb-2">
            <Trophy className="w-4 h-4 text-[#39C0FA]" />
            <span className="font-semibold text-xs text-[#BABABA] uppercase">BEST WPM</span>
          </div>
          <div className="text-3xl font-semibold text-[#39C0FA]">{stats.bestWpm}</div>
        </div>

        {/* Avg WPM */}
        <div className="bg-[#1C242F] border border-[#282F3A] p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center space-x-2 text-[#BABABA] mb-2">
            <Activity className="w-4 h-4 text-[#39C0FA]" />
            <span className="font-semibold text-xs text-[#BABABA] uppercase">AVG WPM</span>
          </div>
          <div className="text-3xl font-semibold text-[#F0F3F4]">{stats.avgWpm}</div>
        </div>

        {/* Accuracy */}
        <div className="bg-[#1C242F] border border-[#282F3A] p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center space-x-2 text-[#BABABA] mb-2">
            <Target className="w-4 h-4 text-[#F47025]" />
            <span className="font-semibold text-xs text-[#BABABA] uppercase">ACCURACY</span>
          </div>
          <div className="text-3xl font-semibold text-[#F47025]">{stats.avgAccuracy || 100}%</div>
        </div>

        {/* Tests Completed */}
        <div className="bg-[#1C242F] border border-[#282F3A] p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center space-x-2 text-[#BABABA] mb-2">
            <CheckCircle2 className="w-4 h-4 text-[#39C0FA]" />
            <span className="font-semibold text-xs text-[#BABABA] uppercase">COMPLETED</span>
          </div>
          <div className="text-3xl font-semibold text-[#F0F3F4]">{stats.testsCompleted}</div>
        </div>
      </div>

      {/* Typing Academy Curriculum Featured Banner */}
      <div className="bg-[#1C242F] border border-[#F47025]/40 rounded-3xl p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
        <div className="space-y-2 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono text-[#F47025] font-semibold">
              {academyStats.mastered} of {academyStats.total} Lessons Mastered ({academyStats.percent}%)
            </span>
          </div>
          <h3 className="text-lg font-semibold text-[#F0F3F4]">
            {academyStats.currentLevel?.title || 'Touch Typing Academy Foundation'}
          </h3>
          <p className="text-xs text-[#BABABA] leading-relaxed max-w-xl">
            {academyStats.currentLevel?.tagline || 'Master keyboard ergonomics and accuracy'} — Progressive touch-typing mastery with guided anatomical finger cues, rhythmic bigrams, and strict 95% accuracy assessments.
          </p>

          <div className="w-full max-w-md h-2.5 bg-[#111822] rounded-full overflow-hidden mt-2 border border-[#282F3A]">
            <div
              className="h-full bg-[#F47025] rounded-full transition-all duration-500"
              style={{ width: `${academyStats.percent}%` }}
            />
          </div>
        </div>

        {onOpenAcademy && (
          <button
            onClick={onOpenAcademy}
            className="px-5 py-3 rounded-2xl bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-semibold text-xs transition-all flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <span>Open Academy</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* D3.js Finger Position & Struggling Keys Heatmap Visualization */}
      <D3FingerHeatmap
        studentId={currentUser?.id || 'std-24b11cs355'}
        onStartTargetedDrill={(drillText, title) => {
          if (onStartPractice) {
            onStartPractice(drillText, title);
          }
        }}
      />

      {/* Speed & Accuracy Over Time Chart */}
      <PerformanceOverTimeChart submissions={mySubmissions} />
    </div>
  );
};
