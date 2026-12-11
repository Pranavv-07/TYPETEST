import React, { useState, useEffect, useMemo } from 'react';
import {
  AcademyCurriculum,
  AcademyLevel,
  AcademyLesson,
  StudentAcademyProfile,
  User,
  StudentCertificate
} from '../../types';
import {
  getStudentAcademyProfile,
  getTopWeakKeys,
  getStudentAttemptHistory,
  issueAcademyCertificate,
  getActiveCurriculum,
  checkLessonAccess,
  getAcademyAssignments,
  isAcademyGloballyOpen,
  setAcademyGloballyOpen,
  syncAcademyFromCloud
} from '../../services/academyService';
import { LessonView } from './LessonView';
import { DiagnosticModal } from './DiagnosticModal';
import { WeakKeysPracticeModal } from './WeakKeysPracticeModal';
import { AcademyCertificateModal } from './AcademyCertificateModal';
import { KEYBOARD_BADGES, CertificationBadge } from '../../data/achievementBadges';
import { CertificationMedallion } from './CertificationMedallion';
import { formatISTDate, formatISTDateTime } from '../../utils/dateUtils';
import {
  GraduationCap,
  Lock,
  CheckCircle2,
  Play,
  Trophy,
  Flame,
  Target,
  Zap,
  Clock,
  ArrowRight,
  Crosshair,
  Award,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  ShieldCheck,
  BookOpen,
  Keyboard,
  X,
  Calendar,
  AlertCircle,
  Unlock
} from 'lucide-react';

interface AcademyDashboardProps {
  currentUser: User | null;
  onExit: () => void;
}

export const AcademyDashboard: React.FC<AcademyDashboardProps> = ({
  currentUser,
  onExit,
}) => {
  const studentId = currentUser?.id || currentUser?.username || '24B11CS355';
  const studentName = currentUser?.name || 'Candidate';

  // Curriculum data
  const curriculum = useMemo(() => getActiveCurriculum(), []);

  // Profile state
  const [profile, setProfile] = useState<StudentAcademyProfile>(() =>
    getStudentAcademyProfile(studentId)
  );

  const [globallyOpen, setGloballyOpenState] = useState(() => isAcademyGloballyOpen());
  const [assignments, setAssignments] = useState(() => getAcademyAssignments());

  // Active expanded level in the roadmap
  const [expandedLevelId, setExpandedLevelId] = useState<number>(profile.currentLevelId || 1);

  // Selected active lesson to view/practice
  const [activeLesson, setActiveLesson] = useState<{
    lesson: AcademyLesson;
    level: AcademyLevel;
  } | null>(null);

  // Modals
  const [diagnosticOpen, setDiagnosticOpen] = useState(false);
  const [weakKeysOpen, setWeakKeysOpen] = useState(false);
  const [certificateModalOpen, setCertificateModalOpen] = useState(false);
  const [activeCertificate, setActiveCertificate] = useState<StudentCertificate | null>(null);
  const [selectedBadge, setSelectedBadge] = useState<CertificationBadge | null>(null);

  // Refresh profile & assignments whenever student changes or sync updates occur
  useEffect(() => {
    const refreshAll = () => {
      setGloballyOpenState(isAcademyGloballyOpen());
      setAssignments(getAcademyAssignments());
      setProfile(getStudentAcademyProfile(studentId));
    };

    refreshAll();
    syncAcademyFromCloud().then(refreshAll).catch(() => {});

    // Listen to storage changes from other tabs or windows
    const handleStorage = () => {
      refreshAll();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('typetest_academy_change', handleStorage);

    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('typetest_academy_sync') : null;
    if (channel) {
      channel.onmessage = () => {
        refreshAll();
      };
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('typetest_academy_change', handleStorage);
      if (channel) channel.close();
    };
  }, [studentId]);

  const toggleGlobalOpen = () => {
    const next = !globallyOpen;
    setGloballyOpenState(next);
    setAcademyGloballyOpen(next);
    setAssignments(getAcademyAssignments());
    setProfile(getStudentAcademyProfile(studentId));
  };

  // Overall statistics calculation
  const stats = useMemo(() => {
    let totalLessons = 0;
    let completedLessons = 0;
    let masteredLessons = 0;
    let sumWpm = 0;
    let countWpm = 0;
    let sumAcc = 0;
    let countAcc = 0;
    let highestWpm = 0;
    let highestAcc = 0;

    curriculum.levels.forEach(lvl => {
      lvl.lessons.forEach(lsn => {
        totalLessons++;
        const prog = profile.lessonProgress[lsn.id];
        if (prog?.status === 'mastered') {
          masteredLessons++;
          completedLessons++;
        } else if (prog?.status === 'completed' || prog?.status === 'in_progress') {
          completedLessons++;
        }

        if (prog?.bestWpm) {
          sumWpm += prog.bestWpm;
          countWpm++;
          highestWpm = Math.max(highestWpm, prog.bestWpm);
        }
        if (prog?.bestAccuracy) {
          sumAcc += prog.bestAccuracy;
          countAcc++;
          highestAcc = Math.max(highestAcc, prog.bestAccuracy);
        }
      });
    });

    const completionPercent = totalLessons > 0 ? Math.round((masteredLessons / totalLessons) * 100) : 0;
    const avgWpm = countWpm > 0 ? Math.round(sumWpm / countWpm) : 0;
    const avgAcc = countAcc > 0 ? Math.round(sumAcc / countAcc) : 100;

    return {
      totalLessons,
      completedLessons,
      masteredLessons,
      lockedLessons: Math.max(0, totalLessons - masteredLessons),
      completionPercent,
      avgWpm,
      highestWpm,
      avgAcc,
      highestAcc,
    };
  }, [curriculum, profile]);

  // Top weak keys
  const weakKeys = useMemo(() => getTopWeakKeys(studentId, 4), [studentId, profile]);

  // Handle Certificate Claim
  const handleClaimCertificate = () => {
    const cert = issueAcademyCertificate(
      { id: studentId, name: studentName, rollNo: currentUser?.rollNo || '24B11CS355' },
      'TYPETEST Global Touch Typing Academy',
      stats.highestWpm || 85,
      stats.avgAcc || 99
    );
    setActiveCertificate(cert);
    setCertificateModalOpen(true);
  };

  // If viewing/practicing a specific lesson, render full LessonView
  if (activeLesson) {
    return (
      <LessonView
        lesson={activeLesson.lesson}
        level={activeLesson.level}
        profile={profile}
        studentId={studentId}
        studentName={studentName}
        onBack={() => {
          setActiveLesson(null);
          setProfile(getStudentAcademyProfile(studentId));
        }}
        onProfileUpdated={(updated) => {
          setProfile(updated);
        }}
        onLessonCompleted={() => {
          const updated = getStudentAcademyProfile(studentId);
          setProfile(updated);
        }}
      />
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      {/* Academy Header Banner */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-[#F47025] font-medium">
              Touch Typing & Keyboard Mastery Program
            </span>
            {profile.streakDays > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F47025]/15 text-[#F47025] border border-[#F47025]/30 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-[#F47025]" />
                {profile.streakDays} day streak
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4] tracking-tight">
            Touch Typing Mastery Curriculum
          </h1>
          <p className="text-xs text-[#BABABA] max-w-xl leading-relaxed">
            Progressive 7-level touch-typing program. Build blind tactile muscle memory, key reach agility, and consistent keystroke flow.
          </p>
        </div>

        {/* Action controls */}
        <div className="flex flex-wrap items-center gap-3 z-10">
          {(currentUser?.role === 'trainer' || currentUser?.role === 'admin') && (
            <button
              onClick={toggleGlobalOpen}
              className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all border flex items-center gap-2 cursor-pointer ${
                globallyOpen
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                  : 'bg-[#111822] text-[#BABABA] border-[#282F3A] hover:bg-[#22272E]'
              }`}
            >
              {globallyOpen ? <Unlock className="w-4 h-4 text-emerald-400" /> : <Lock className="w-4 h-4 text-[#FF8F3C]" />}
              <span>{globallyOpen ? 'Academy Open for All' : 'Strict Assignment Mode'}</span>
            </button>
          )}

          <button
            onClick={() => setDiagnosticOpen(true)}
            className="px-4 py-2.5 rounded-2xl bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-[#39C0FA]" />
            <span>Placement Test</span>
          </button>

          {weakKeys.length > 0 && (
            <button
              onClick={() => setWeakKeysOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-4 h-4 text-[#101214]" />
              <span>Target Weak Keys</span>
            </button>
          )}

          <button
            onClick={onExit}
            className="px-4 py-2.5 rounded-2xl bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#F0F3F4] border border-[#282F3A] font-bold text-xs transition-all cursor-pointer"
          >
            Exit Academy
          </button>
        </div>
      </div>

      {/* Active Faculty Schedule / Assignments Banner */}
      {assignments.length > 0 && (
        <div className="bg-[#1C242F] border border-[#39C0FA]/30 rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#39C0FA]" />
              <h3 className="text-xs font-medium text-[#F0F3F4]">
                Active Faculty Schedule & Assignments (IST)
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {assignments.map(assign => (
              <div
                key={assign.id}
                className="bg-[#111822] p-3.5 rounded-2xl border border-[#282F3A] space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F0F3F4]">{assign.title}</span>
                  <span className="text-xs font-medium text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded">
                    Active
                  </span>
                </div>
                <div className="text-xs text-[#BABABA] font-mono flex items-center justify-between">
                  <span>Target: {assign.className || 'All Students'}</span>
                  <span>Due: {formatISTDateTime(assign.dueDate)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* OVERVIEW METRICS STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#BABABA]">
            <span>Curriculum mastery</span>
            <Target className="w-4 h-4 text-[#F47025]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#F0F3F4] pt-1">
            {stats.completionPercent}%
          </div>
          <div className="text-xs font-mono text-[#808080]">
            {stats.masteredLessons} of {stats.totalLessons} lessons mastered
          </div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#BABABA]">
            <span>Peak speed</span>
            <Zap className="w-4 h-4 text-[#39C0FA]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#39C0FA] pt-1">
            {stats.highestWpm} <span className="text-xs text-[#BABABA] font-normal">WPM</span>
          </div>
          <div className="text-xs font-mono text-[#808080]">
            Avg: {stats.avgWpm} WPM
          </div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#BABABA]">
            <span>Peak accuracy</span>
            <Trophy className="w-4 h-4 text-[#F47025]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#F47025] pt-1">
            {stats.highestAcc}%
          </div>
          <div className="text-xs font-mono text-[#808080]">
            Target benchmark: ≥95%
          </div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#BABABA]">
            <span>Weak key targets</span>
            <Crosshair className="w-4 h-4 text-rose-400" />
          </div>
          <div className="pt-1 flex items-center gap-1.5 flex-wrap">
            {weakKeys.length > 0 ? (
              weakKeys.map(k => (
                <span
                  key={k.key}
                  className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 font-mono font-semibold text-xs border border-rose-500/30"
                >
                  {k.key.toUpperCase()}
                </span>
              ))
            ) : (
              <span className="text-xs text-[#808080] font-mono">None detected</span>
            )}
          </div>
          <div className="text-xs font-mono text-[#808080]">
            Calibrated focus
          </div>
        </div>
      </div>

      {/* Graduation Certificate Banner (Unlocked when completed) */}
      {(stats.completionPercent >= 100 || profile.certificateEarned) && (
        <div className="p-6 rounded-3xl bg-[#1C242F] border border-[#F47025]/40 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#F47025]/15 border border-[#F47025]/40 flex items-center justify-center text-[#F47025]">
              <Award className="w-8 h-8" />
            </div>
            <div>
              <span className="text-xs font-medium text-[#F47025] block">
                Academy graduation milestone
              </span>
              <h2 className="text-xl font-semibold text-[#F0F3F4]">
                Touch Typing Certificate Ready
              </h2>
              <p className="text-xs text-[#BABABA]">
                Verified proficiency certificate ready for download.
              </p>
            </div>
          </div>

          <button
            onClick={handleClaimCertificate}
            className="px-6 py-3 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center gap-2 cursor-pointer"
          >
            <Award className="w-4 h-4" />
            <span>View & Download Certificate</span>
          </button>
        </div>
      )}

      {/* 7-TIER CERTIFICATION MEDALLIONS */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#282F3A] pb-5">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#F8B81F]/15 border border-[#F8B81F]/30 flex items-center justify-center text-[#F8B81F]">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-[#F0F3F4]">
                Certification Medallions
              </h2>
              <p className="text-xs text-[#BABABA] mt-0.5">
                Progression from Level 1 Foundations to the Level 7 Capstone Medallion.
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 bg-[#111822] px-4 py-2 rounded-2xl border border-[#282F3A] text-xs font-mono">
            <span className="text-[#BABABA]">Mastered:</span>
            <strong className="text-[#F8B81F] text-sm">
              {KEYBOARD_BADGES.filter(b => {
                const lvl = curriculum.levels.find(l => l.id === b.levelNumber);
                return lvl && lvl.lessons.every(l => profile.lessonProgress[l.id]?.status === 'mastered');
              }).length}
            </strong>
            <span className="text-[#808080]">/ 7 Badges</span>
          </div>
        </div>

        {/* Medallions Display Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-6 py-2 justify-items-center">
          {KEYBOARD_BADGES.map(badge => {
            const lvl = curriculum.levels.find(l => l.id === badge.levelNumber);
            const isUnlocked = lvl ? lvl.lessons.every(l => profile.lessonProgress[l.id]?.status === 'mastered') : false;
            const lessonsCompleted = lvl ? lvl.lessons.filter(l => profile.lessonProgress[l.id]?.status === 'mastered').length : 0;
            const totalLessons = lvl ? lvl.lessons.length : 5;

            return (
              <CertificationMedallion
                key={badge.id}
                badge={badge}
                isUnlocked={isUnlocked}
                lessonsCompleted={lessonsCompleted}
                totalLessons={totalLessons}
                size="md"
                onClick={() => setSelectedBadge(badge)}
              />
            );
          })}
        </div>
      </div>

      {/* BADGE INSPECTION DETAIL MODAL */}
      {selectedBadge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
          <div className="relative bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-6 text-center animate-in zoom-in duration-300">
            <button
              onClick={() => setSelectedBadge(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex justify-center pt-2">
              <CertificationMedallion
                badge={selectedBadge}
                isUnlocked={Boolean(
                  curriculum.levels.find(l => l.id === selectedBadge.levelNumber)?.lessons.every(
                    l => profile.lessonProgress[l.id]?.status === 'mastered'
                  )
                )}
                size="lg"
              />
            </div>

            <div className="space-y-2 text-left bg-[#111822] p-4 rounded-2xl border border-[#282F3A]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#F47025]">
                  Credential specification
                </span>
                <span
                  className="text-xs font-mono px-2 py-0.5 rounded font-medium capitalize"
                  style={{
                    backgroundColor: `${selectedBadge.color}20`,
                    color: selectedBadge.color
                  }}
                >
                  {selectedBadge.rarity}
                </span>
              </div>
              <h3 className="text-base font-semibold text-[#F0F3F4]">
                {selectedBadge.name}
              </h3>
              <p className="text-xs text-[#BABABA] leading-relaxed">
                {selectedBadge.description}
              </p>
              
              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#282F3A] text-xs font-mono">
                <div>
                  <span className="text-[#808080] block">Hardware tier:</span>
                  <span className="text-[#F0F3F4] font-semibold">{selectedBadge.keyboardType}</span>
                </div>
                <div>
                  <span className="text-[#808080] block">Switch dynamics:</span>
                  <span className="text-[#F0F3F4] font-semibold">{selectedBadge.switchType}</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setSelectedBadge(null)}
              className="w-full py-3 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all cursor-pointer"
            >
              Close Inspector
            </button>
          </div>
        </div>
      )}

      {/* CURRICULUM ROADMAP (LEVELS 1 - 7) */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-[#39C0FA]" />
            <h2 className="text-xl font-semibold text-[#F0F3F4]">
              Curriculum Roadmap
            </h2>
          </div>
          <span className="text-xs font-mono text-[#808080]">
            {curriculum.levels.length} Progressive Levels
          </span>
        </div>

        {/* Levels Accordion List */}
        <div className="space-y-4">
          {curriculum.levels.map((level) => {
            const isExpanded = expandedLevelId === level.id;
            const levelLessons = level.lessons;

            const isLevelMastered = levelLessons.every(
              l => profile.lessonProgress[l.id]?.status === 'mastered'
            );

            const completedInLevel = levelLessons.filter(
              l => profile.lessonProgress[l.id]?.status === 'mastered'
            ).length;

            return (
              <div
                key={level.id}
                className={`bg-[#1C242F] border rounded-3xl overflow-hidden transition-all ${
                  isLevelMastered
                    ? 'border-emerald-500/40'
                    : 'border-[#282F3A] hover:border-[#39C0FA]/40'
                }`}
              >
                {/* Level Header Bar */}
                <button
                  onClick={() => setExpandedLevelId(isExpanded ? 0 : level.id)}
                  className="w-full p-5 sm:p-6 flex items-center justify-between text-left transition-colors hover:bg-[#22272E] cursor-pointer"
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center font-mono font-semibold text-base border ${
                        isLevelMastered
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                          : 'bg-[#111822] border-[#282F3A] text-[#F0F3F4]'
                      }`}
                    >
                      {isLevelMastered ? (
                        <CheckCircle2 className="w-6 h-6" />
                      ) : (
                        `L${level.id}`
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[#F47025]">
                          Level {level.id}
                        </span>
                        {isLevelMastered && (
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            Completed
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-semibold text-[#F0F3F4]">
                        {level.title}
                      </h3>
                      <p className="text-xs text-[#BABABA] hidden sm:block">
                        {level.tagline}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right font-mono text-xs hidden sm:block">
                      <span className="text-[#BABABA]">
                        {completedInLevel} / {levelLessons.length} Lessons
                      </span>
                    </div>

                    <div className="p-2 rounded-xl bg-[#111822] border border-[#282F3A] text-[#BABABA]">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </button>

                {/* Level Lessons List */}
                {isExpanded && (
                  <div className="p-5 sm:p-6 pt-0 border-t border-[#282F3A] space-y-3 mt-2">
                    <p className="text-xs text-[#BABABA] pt-3 pb-2 leading-relaxed">
                      {level.description}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {levelLessons.map((lesson) => {
                        const progress = profile.lessonProgress[lesson.id];
                        const isMastered = progress?.status === 'mastered';
                        const accessCheck = checkLessonAccess(level.id, lesson.id, currentUser);
                        const isAccessible = accessCheck.isAccessible;

                        return (
                          <div
                            key={lesson.id}
                            className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                              isMastered
                                ? 'bg-[#111822] border-emerald-500/35'
                                : !isAccessible
                                ? 'bg-[#111822]/60 border-[#282F3A] opacity-75'
                                : 'bg-[#111822] border-[#282F3A] hover:border-[#39C0FA]/40'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-[#F47025]">
                                  Lesson {lesson.order}
                                </span>
                                {isMastered ? (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Mastered
                                  </span>
                                ) : !isAccessible ? (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#1C242F] text-[#FF8F3C] border border-[#FF8F3C]/30 flex items-center gap-1">
                                    <Lock className="w-3 h-3" /> Locked
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#39C0FA]/10 text-[#39C0FA] border border-[#39C0FA]/30">
                                    Ready
                                  </span>
                                )}
                              </div>

                              <h4 className="text-sm font-semibold text-[#F0F3F4]">
                                {lesson.title}
                              </h4>
                              <p className="text-xs text-[#BABABA] line-clamp-2">
                                {lesson.objective}
                              </p>
                            </div>

                            {/* Benchmark Requirements or Access Lock Notice */}
                            {!isAccessible ? (
                              <div className="p-2.5 rounded-xl bg-[#1C242F] border border-[#282F3A] text-xs text-[#FF8F3C] flex items-start gap-2">
                                <Lock className="w-3.5 h-3.5 text-[#FF8F3C] shrink-0 mt-0.5" />
                                <span>{accessCheck.reason || 'Assigned by Trainer Only. Contact your mentor to unlock.'}</span>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between pt-1">
                                <div className="flex items-center gap-2 font-mono text-xs text-[#BABABA]">
                                  <span>Acc: <strong className="text-[#F47025]">{lesson.minAccuracy}%</strong></span>
                                  <span>•</span>
                                  <span>WPM: <strong className="text-[#39C0FA]">{lesson.minWpm}</strong></span>
                                </div>

                                <button
                                  onClick={() => setActiveLesson({ lesson, level })}
                                  className="px-3.5 py-1.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                                >
                                  <span>{isMastered ? 'Review' : 'Start'}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Modals */}
      <DiagnosticModal
        studentId={studentId}
        isOpen={diagnosticOpen}
        onClose={() => setDiagnosticOpen(false)}
        onPlacementApplied={(updated) => setProfile(updated)}
      />

      <WeakKeysPracticeModal
        studentId={studentId}
        isOpen={weakKeysOpen}
        onClose={() => setWeakKeysOpen(false)}
        onProfileUpdated={(updated) => setProfile(updated)}
      />

      <AcademyCertificateModal
        certificate={activeCertificate}
        isOpen={certificateModalOpen}
        onClose={() => setCertificateModalOpen(false)}
      />
    </div>
  );
};
