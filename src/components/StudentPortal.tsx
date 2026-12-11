import { useServerTime } from "../hooks/useServerTime";
import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { TypingTest, StudentCertificate } from '../types';
import { CertificateModal } from './CertificateModal';
import { LeaderboardModal } from './LeaderboardModal';
import { StudentDashboard } from './StudentDashboard';
import { StudentLeaderboard } from './StudentLeaderboard';
import { PerformanceOverTimeChart } from './PerformanceOverTimeChart';
import { D3FingerHeatmap } from './D3FingerHeatmap';
import { StudentAchievements } from './StudentAchievements';
import { StudentAvatar } from './StudentAvatar';
import {
  getStudentAttemptHistory,
  calculateStreakFromDates,
  getStudentAcademyProfile,
  getAcademyAssignments,
  isAcademyGloballyOpen,
  syncAcademyFromCloud
} from '../services/academyService';
import { formatISTDateTime, formatISTDate } from '../utils/dateUtils';
import {
  GraduationCap,
  Play,
  CheckCircle2,
  Clock,
  Code2,
  BookOpen,
  Award,
  AlertTriangle,
  Flame,
  Zap,
  Target,
  Trophy,
  Lock,
  Download,
  Calendar,
  Check,
  LayoutDashboard,
  Swords,
  User,
  Hand,
  ShieldAlert
} from 'lucide-react';

import { ErrorBoundary } from './ErrorBoundary';

interface StudentPortalProps {
  initialTab?: 'dashboard' | 'achievements' | 'biometrics' | 'assigned' | 'leaderboard' | 'history' | 'certificates';
  onStartAssessment: (test: TypingTest) => void;
  onOpenPractice: () => void;
  onOpenMultiplayer?: () => void;
  onOpenAcademy?: () => void;
  onOpenVerification?: (certId: string) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  initialTab,
  onStartAssessment,
  onOpenPractice,
  onOpenMultiplayer,
  onOpenAcademy,
  onOpenVerification
}) => {
  const { currentUser, classes, students, tests, submissions, certificates } = useApp();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'achievements' | 'biometrics' | 'assigned' | 'leaderboard' | 'history' | 'certificates'>(initialTab || 'dashboard');
  const [assignedSubFilter, setAssignedSubFilter] = useState<'all' | 'active' | 'upcoming' | 'completed' | 'expired'>('all');
  const [selectedCertificate, setSelectedCertificate] = useState<StudentCertificate | null>(null);
  const [selectedLeaderboardTest, setSelectedLeaderboardTest] = useState<TypingTest | null>(null);

  // Sync initialTab when prop changes
  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Resolve live student record so class assignment updates made after login take effect immediately
  const liveStudent = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return null;
    const rollUpper = (currentUser.rollNo || currentUser.username || '').trim().toUpperCase();
    return (students || []).find(
      s =>
        s &&
        (s.id === currentUser.id ||
          (rollUpper && s.rollNo && s.rollNo.trim().toUpperCase() === rollUpper))
    ) || null;
  }, [students, currentUser]);

  const effectiveClassId = liveStudent?.classId || currentUser?.classId || '';

  // Enrolled class (match by classId or studentIds roster membership without misassigning unrelated classes)
  const studentClass = useMemo(() => {
    if (!classes || classes.length === 0) return undefined;
    const targetIds = new Set(
      [currentUser?.id, liveStudent?.id].filter(Boolean) as string[]
    );
    return classes.find(
      c =>
        (effectiveClassId && c.id === effectiveClassId) ||
        (Array.isArray(c.studentIds) && c.studentIds.some(sid => targetIds.has(sid)))
    );
  }, [classes, effectiveClassId, currentUser?.id, liveStudent?.id]);

  // Academy assignments state and cloud synchronization
  const [academyAssignmentsList, setAcademyAssignmentsList] = useState(() => getAcademyAssignments());

  useEffect(() => {
    const handleSync = () => {
      try {
        setAcademyAssignmentsList(getAcademyAssignments());
      } catch (e) {
        console.error('Error syncing academy assignments in StudentPortal:', e);
      }
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('typetest_academy_change', handleSync);
    syncAcademyFromCloud().then(handleSync).catch(() => {});
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('typetest_academy_change', handleSync);
    };
  }, []);

  const activeAcademyAssignments = useMemo(() => {
    const list = (academyAssignmentsList || []).filter(a => a && (a.status === 'active' || !a.status));
    if (!currentUser) return list;
    const studentClassId = effectiveClassId;
    return list.filter(a => {
      if (!a) return false;
      const assignClass = (a.classId || '').trim().toLowerCase();
      const assignClassName = (a.className || '').trim().toLowerCase();
      const isGlobal =
        !a.classId ||
        assignClass === 'all' ||
        assignClass === '*' ||
        assignClass === 'global' ||
        assignClassName.includes('all');
      return isGlobal || (studentClassId && a.classId === studentClassId) || (currentUser.id && a.classId === currentUser.id);
    });
  }, [academyAssignmentsList, currentUser, effectiveClassId]);

  // Current time for availability checking
  const getServerDate = useServerTime();
  const now = getServerDate();

  // Filter assigned tests:
  // Tests assigned to this student specifically OR their enrolled class OR all classes
  const visibleAssignedTests = useMemo(() => {
    if (!tests || !Array.isArray(tests)) return [];

    const studentIdCandidates = new Set(
      [currentUser?.id, liveStudent?.id].filter(Boolean) as string[]
    );
    const studentRollUpper = (liveStudent?.rollNo || currentUser?.rollNo || currentUser?.username || '')
      .trim()
      .toUpperCase();
    const classIdCandidates = new Set(
      [effectiveClassId, studentClass?.id].filter(Boolean).map(v => v!.trim())
    );
    const studentClassNameLower = (studentClass?.name || '').trim().toLowerCase();

    return tests.filter(t => {
      if (!t) return false;
      if (!currentUser) return true; // Show preview if in public mode

      // If user is a trainer or admin inspecting student view, show all tests
      if (currentUser.role === 'trainer' || currentUser.role === 'admin') {
        return true;
      }

      if (Array.isArray(t.assignedStudentIds) && t.assignedStudentIds.length > 0) {
        const matchedStudent = t.assignedStudentIds.some(sid => {
          const clean = (sid || '').trim();
          return (
            studentIdCandidates.has(clean) ||
            (studentRollUpper && clean.toUpperCase() === studentRollUpper)
          );
        });
        if (matchedStudent) return true;
      }

      if (Array.isArray(t.assignedClassIds) && t.assignedClassIds.length > 0) {
        const matchedClass = t.assignedClassIds.some(cid => {
          const clean = (cid || '').trim();
          if (!clean) return false;
          const lower = clean.toLowerCase();
          if (lower === 'all' || lower === '*') return true;
          if (classIdCandidates.has(clean)) return true;
          if (studentClassNameLower && lower === studentClassNameLower) return true;
          return false;
        });
        if (matchedClass) return true;
      }

      return false;
    });
  }, [tests, currentUser, liveStudent, effectiveClassId, studentClass]);

  // Filter submissions by this student
  const studentSubmissions = useMemo(() => {
    if (!submissions || !Array.isArray(submissions)) return [];
    if (!currentUser) return [];

    return submissions.filter(
      s =>
        s &&
        (s.studentId === currentUser.id ||
          (currentUser.rollNo && s.rollNo && s.rollNo.trim().toUpperCase() === currentUser.rollNo.trim().toUpperCase()) ||
          (currentUser.username && s.rollNo && s.rollNo.trim().toUpperCase() === currentUser.username.trim().toUpperCase()) ||
          (currentUser.name && s.studentName && s.studentName.trim().toLowerCase() === currentUser.name.trim().toLowerCase()))
    );
  }, [submissions, currentUser]);

  // Filter certificates for this student
  const studentCertificates = useMemo(() => {
    if (!certificates || !Array.isArray(certificates)) return [];
    if (!currentUser) return [];

    return certificates.filter(
      c =>
        c &&
        (c.studentId === currentUser.id ||
          (currentUser.rollNo && c.rollNo && c.rollNo.trim().toUpperCase() === currentUser.rollNo.trim().toUpperCase()) ||
          (currentUser.username && c.rollNo && c.rollNo.trim().toUpperCase() === currentUser.username.trim().toUpperCase()) ||
          (currentUser.name && c.studentName && c.studentName.trim().toLowerCase() === currentUser.name.trim().toLowerCase()))
    );
  }, [certificates, currentUser]);

  // Performance calculations
  const bestWpm = studentSubmissions.length > 0
    ? Math.max(0, ...studentSubmissions.map(s => Number(s.netWpm) || 0))
    : 0;

  const avgAccuracy = studentSubmissions.length > 0
    ? Math.round(
        (studentSubmissions.reduce((acc, s) => acc + (Number(s.accuracy) || 0), 0) / studentSubmissions.length) * 10
      ) / 10
    : 100;

  // Daily Streak calculation
  const streakStats = useMemo(() => {
    const dates: string[] = [];
    studentSubmissions.forEach(s => {
      if (s.timestamp) dates.push(s.timestamp);
    });
    if (currentUser?.id) {
      const attempts = getStudentAttemptHistory(currentUser.id);
      attempts.forEach(a => {
        if (a.timestamp) dates.push(a.timestamp);
      });
    }
    return calculateStreakFromDates(dates);
  }, [studentSubmissions, currentUser?.id]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Student Welcome & Profile Banner */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 shadow-md relative overflow-hidden">
        <div className="flex items-center gap-5 z-10">
          <StudentAvatar
            rollNo={currentUser?.rollNo || currentUser?.username}
            name={currentUser?.name}
            avatarUrl={currentUser?.avatarUrl}
            size="xl"
            rounded="rounded-2xl"
            border={true}
            borderColor="border-[#282F3A]"
            showBadge={true}
          />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#03519B] text-white text-xs font-semibold">
                VERIFIED CANDIDATE
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#F0F3F4] font-medium">
                Roll No: {currentUser?.rollNo || currentUser?.username}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#F47025]/20 text-[#F47025] border border-[#F47025]/30 text-xs font-semibold flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 fill-[#F47025]" />
                <span>{streakStats.currentStreak} DAY STREAK</span>
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4]">{currentUser?.name}</h1>
            <p className="text-xs text-[#BABABA]">
              Enrolled Cohort · <strong className="text-[#F0F3F4] font-medium">{studentClass?.name || 'Full Stack Python AI Dev_2028'}</strong>
            </p>
          </div>
        </div>

        {/* Quick Launch Practice */}
        <div className="z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            onClick={onOpenPractice}
            className="flex items-center justify-center gap-2 px-5 py-3 rounded-2xl font-semibold text-xs bg-[#03519B] hover:bg-[#0464BC] text-white transition-all cursor-pointer shadow-sm"
          >
            <Zap className="w-4 h-4 fill-white text-white" />
            <span>Open Practice Arena</span>
          </button>
        </div>
      </div>

      {/* Metrics Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* Daily Streak Card */}
        <div className="bg-[#1C242F] border border-[#F47025]/60 p-4 rounded-2xl relative overflow-hidden shadow-sm col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-xs font-semibold text-[#F47025]">
            <span>DAILY STREAK</span>
            <div className="p-1 rounded-lg bg-[#F47025]/20 text-[#F47025]">
              <Flame className="w-4 h-4 fill-[#F47025]" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-semibold font-mono text-[#F47025]">
              {streakStats.currentStreak}
            </span>
            <span className="text-xs text-[#F0F3F4] font-semibold font-mono">DAYS</span>
          </div>
          <div className="text-xs text-[#BABABA] mt-0.5">
            Practice today to extend
          </div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs font-semibold text-[#BABABA]">
            <span>ASSIGNED TESTS</span>
            <Target className="w-4 h-4 text-[#39C0FA]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#F0F3F4] mt-1">{visibleAssignedTests.length}</div>
          <div className="text-xs text-[#BABABA] mt-0.5">Active curriculum</div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs font-semibold text-[#BABABA]">
            <span>COMPLETED</span>
            <CheckCircle2 className="w-4 h-4 text-[#39C0FA]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#F0F3F4] mt-1">
            {studentSubmissions.length}
          </div>
          <div className="text-xs text-[#BABABA] mt-0.5">Recorded submissions</div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs font-semibold text-[#BABABA]">
            <span>BEST SPEED</span>
            <Zap className="w-4 h-4 text-[#39C0FA]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#39C0FA] mt-1">{bestWpm} <span className="text-xs text-[#BABABA] font-sans font-medium">WPM</span></div>
          <div className="text-xs text-[#BABABA] mt-0.5">Net verified speed</div>
        </div>

        <div className="bg-[#1C242F] border border-[#282F3A] p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs font-semibold text-[#BABABA]">
            <span>CERTIFICATES</span>
            <Award className="w-4 h-4 text-[#F47025]" />
          </div>
          <div className="text-3xl font-semibold font-mono text-[#F47025] mt-1">{studentCertificates.length}</div>
          <div className="text-xs text-[#BABABA] mt-0.5">Milestone credentials</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#282F3A] gap-6 text-sm font-semibold overflow-x-auto">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'dashboard'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Dashboard</span>
        </button>
        {onOpenAcademy && (
          <button
            onClick={onOpenAcademy}
            className="pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer border-transparent text-[#F47025] hover:text-[#FF8F3C]"
          >
            <GraduationCap className="w-4 h-4 text-[#F47025]" />
            <span>Typing Academy Track</span>
            {activeAcademyAssignments.length > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[#03519B]/30 border border-[#39C0FA]/40 text-xs font-mono font-medium text-[#39C0FA]">
                Assigned ({activeAcademyAssignments.length})
              </span>
            )}
          </button>
        )}
        <button
          onClick={() => setActiveTab('achievements')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'achievements'
              ? 'border-[#F8B81F] text-[#F8B81F]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Trophy className="w-4 h-4 text-[#F8B81F]" />
          <span>Achievements & Badges</span>
        </button>
        <button
          onClick={() => setActiveTab('biometrics')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'biometrics'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Hand className="w-4 h-4" />
          <span>Finger Heatmap & Analytics</span>
        </button>
        <button
          onClick={() => setActiveTab('assigned')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'assigned'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>Assigned Tests ({visibleAssignedTests.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('leaderboard')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'leaderboard'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Leaderboard</span>
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Target className="w-4 h-4" />
          <span>History ({studentSubmissions.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('certificates')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'certificates'
              ? 'border-[#F47025] text-[#F47025]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Certificates ({studentCertificates.length})</span>
        </button>
        {onOpenMultiplayer && (
          <button
            onClick={onOpenMultiplayer}
            className="pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all border-transparent text-[#39C0FA] hover:text-[#F0F3F4] cursor-pointer"
          >
            <Swords className="w-4 h-4" />
            <span>Multiplayer Arena</span>
          </button>
        )}
      </div>

      <div className="pt-2">
        {activeTab === 'dashboard' && (
          <StudentDashboard
            onOpenAcademy={onOpenAcademy}
            onStartPractice={(drillText, title) => {
              if (drillText) {
                onStartAssessment({
                  id: `targeted-drill-${Date.now()}`,
                  title: title || 'Targeted Weak-Key Remediation Assessment',
                  category: 'standard',
                  content: drillText,
                  timeLimit: 60,
                  minAccuracy: 95,
                  assignedClassIds: [],
                  isPrebuilt: false,
                  createdBy: 'D3 Biometrics Engine'
                });
              } else {
                onOpenPractice();
              }
            }}
          />
        )}
        {activeTab === 'achievements' && (
          <StudentAchievements
            studentProfile={getStudentAcademyProfile(currentUser?.id || 'std-24b11cs355')}
            submissions={studentSubmissions}
            rollNo={currentUser?.rollNo || currentUser?.username}
            onOpenAcademy={onOpenAcademy}
            onOpenPractice={onOpenPractice}
          />
        )}
        {activeTab === 'biometrics' && (
          <div className="space-y-4">
            <D3FingerHeatmap
              studentId={currentUser?.id || 'std-24b11cs355'}
              onStartTargetedDrill={(drillText, title) => {
                onStartAssessment({
                  id: `targeted-drill-${Date.now()}`,
                  title: title || 'Targeted Weak-Key Remediation Assessment',
                  category: 'standard',
                  content: drillText,
                  timeLimit: 60,
                  minAccuracy: 95,
                  assignedClassIds: [],
                  isPrebuilt: false,
                  createdBy: 'D3 Biometrics Engine'
                });
              }}
            />
          </div>
        )}
        {activeTab === 'leaderboard' && <StudentLeaderboard />}
      </div>

      {/* TAB 1: ASSIGNED ASSESSMENTS */}
      {activeTab === 'assigned' && (() => {
        const testsWithStatus = visibleAssignedTests.map(test => {
          const previousAttempt = studentSubmissions.find(s => s.testId === test.id);
          const hasCompleted = Boolean(previousAttempt);
          const isSingleAttempt = Boolean(test.isCustomAssignment);
          const isUpcoming = Boolean(test.startAt && new Date(test.startAt).getTime() > now.getTime());
          const isExpired = Boolean(test.endAt && new Date(test.endAt).getTime() < now.getTime());
          const canStart = !isUpcoming && !isExpired && (!isSingleAttempt || !hasCompleted);
          const wordCount = ((test.content || '').match(/\s*\S+/g) || []).length;

          let statusCategory: 'active' | 'upcoming' | 'completed' | 'expired' = 'active';
          if (hasCompleted) statusCategory = 'completed';
          else if (isUpcoming) statusCategory = 'upcoming';
          else if (isExpired) statusCategory = 'expired';

          return {
            test,
            previousAttempt,
            hasCompleted,
            isSingleAttempt,
            isUpcoming,
            isExpired,
            canStart,
            wordCount,
            statusCategory
          };
        });

        const activeCount = testsWithStatus.filter(t => t.statusCategory === 'active').length;
        const upcomingCount = testsWithStatus.filter(t => t.statusCategory === 'upcoming').length;
        const completedCount = testsWithStatus.filter(t => t.statusCategory === 'completed').length;
        const expiredCount = testsWithStatus.filter(t => t.statusCategory === 'expired').length;

        const filteredList = testsWithStatus.filter(t => {
          if (assignedSubFilter === 'all') return true;
          return t.statusCategory === assignedSubFilter;
        });

        return (
          <ErrorBoundary fallbackTitle="Unable to load Assigned Tests">
          <div className="space-y-4">
            <div className="p-4 bg-[#03519B]/10 border border-[#39C0FA]/25 rounded-2xl text-xs text-[#BABABA] flex items-start gap-3">
              <GraduationCap className="w-5 h-5 text-[#39C0FA] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#F0F3F4]">Trainer & Institutional Assessments:</strong> These tests are assigned directly by your trainer or organization. Anti-cheat monitoring is active — copying, pasting, and window switching are audited. Custom tests can be attempted <strong className="text-[#F0F3F4]">only once</strong> within their active time window (in IST).
              </div>
            </div>

            {/* Active Academy Track Banner if Assigned */}
            {activeAcademyAssignments.length > 0 && onOpenAcademy && (
              <div className="bg-[#1C242F] border border-[#F47025]/40 rounded-2xl p-5 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#F0F3F4]">
                    {activeAcademyAssignments[0]?.title || 'Touch Typing Academy Track'}
                  </h3>
                  <p className="text-xs text-[#BABABA]">
                    Cohort Target: <strong className="text-[#F0F3F4]">{activeAcademyAssignments[0]?.className || 'All Cohorts'}</strong> · Levels: <strong className="text-[#39C0FA]">{activeAcademyAssignments[0]?.levelIds?.join(', ') || '1 to 7'}</strong> · Passing Criteria: <strong className="text-[#F47025]">{activeAcademyAssignments[0]?.minAccuracy || 95}% Min Accuracy</strong>
                  </p>
                </div>
                <button
                  onClick={onOpenAcademy}
                  className="px-5 py-2.5 rounded-xl bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-semibold text-xs transition-all flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Open Academy Track</span>
                </button>
              </div>
            )}

            {/* Sub-category Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#282F3A] pb-3">
              <button
                onClick={() => setAssignedSubFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                  assignedSubFilter === 'all'
                    ? 'bg-[#03519B] text-white border border-[#39C0FA]/40'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                All Assigned ({testsWithStatus.length})
              </button>
              <button
                onClick={() => setAssignedSubFilter('active')}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                  assignedSubFilter === 'active'
                    ? 'bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/40'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                Active ({activeCount})
              </button>
              <button
                onClick={() => setAssignedSubFilter('upcoming')}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                  assignedSubFilter === 'upcoming'
                    ? 'bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/40'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                Upcoming ({upcomingCount})
              </button>
              <button
                onClick={() => setAssignedSubFilter('completed')}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                  assignedSubFilter === 'completed'
                    ? 'bg-[#22272E] text-[#F0F3F4] border border-[#39C0FA]/40'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                Completed ({completedCount})
              </button>
              <button
                onClick={() => setAssignedSubFilter('expired')}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                  assignedSubFilter === 'expired'
                    ? 'bg-[#FF0003]/15 text-rose-400 border border-[#FF0003]/40'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                Expired ({expiredCount})
              </button>
            </div>

            {filteredList.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredList.map(({ test, previousAttempt, hasCompleted, isSingleAttempt, isUpcoming, isExpired, canStart, wordCount, statusCategory }) => {
                  return (
                    <div
                      key={test.id}
                      className="bg-[#1C242F] border border-[#282F3A] hover:border-[#39C0FA]/50 rounded-2xl p-5 space-y-4 flex flex-col justify-between transition-all shadow-lg"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 flex-wrap text-xs font-mono text-[#BABABA]">
                            <span className="capitalize text-[#F0F3F4]">{test.category}</span>
                            <span>·</span>
                            <span className={`capitalize ${
                              test.difficulty === 'easy'
                                ? 'text-[#3EB75E]'
                                : test.difficulty === 'hard'
                                ? 'text-rose-400'
                                : 'text-[#FF8F3C]'
                            }`}>
                              {test.difficulty || 'medium'}
                            </span>
                            {test.isCustomAssignment && (
                              <>
                                <span>·</span>
                                <span className="text-[#39C0FA]">Single attempt</span>
                              </>
                            )}
                            {test.language && test.language !== 'none' && (
                              <>
                                <span>·</span>
                                <span className="text-[#39C0FA]">{test.language}</span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${
                              statusCategory === 'completed'
                                ? 'bg-[#111822] text-[#F0F3F4] border border-[#282F3A]'
                                : statusCategory === 'upcoming'
                                ? 'bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/30'
                                : statusCategory === 'expired'
                                ? 'bg-[#FF0003]/15 text-rose-400 border border-[#FF0003]/30'
                                : 'bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30'
                            }`}>
                              {statusCategory}
                            </span>
                            <span className="text-xs font-mono text-[#BABABA] flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#808080]" />
                              {test.timeLimit}s
                            </span>
                          </div>
                        </div>

                        <h3 className="text-base font-semibold text-[#F0F3F4]">{test.title}</h3>
                        <p className="text-xs text-[#BABABA] line-clamp-2">{test.description || 'Proctored test module.'}</p>

                        <div className="flex items-center gap-4 text-xs font-mono text-[#BABABA]">
                          <span>Word Count: <strong className="text-[#F0F3F4]">{wordCount} words</strong></span>
                          <span>Duration: <strong className="text-[#F0F3F4]">{test.timeLimit}s</strong></span>
                        </div>

                        {/* Time Window Notice (IST) */}
                        {test.endAt && (
                          <div className="text-xs font-mono text-[#FF8F3C] bg-[#FF8F3C]/10 p-2 rounded-lg border border-[#FF8F3C]/25 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#FF8F3C]" />
                            <span>Deadline: {formatISTDateTime(test.endAt)}</span>
                          </div>
                        )}
                      </div>

                      {/* Criteria and Action button */}
                      <div className="space-y-3 pt-3 border-t border-[#282F3A]">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-[#808080]">Min Accuracy Target:</span>
                          <span className="font-semibold text-[#F47025]">{test.minAccuracy}%</span>
                        </div>

                        {hasCompleted && previousAttempt && (
                          <div className="p-2.5 rounded-xl bg-[#111822] border border-[#282F3A] flex items-center justify-between text-xs font-mono">
                            <span className="text-[#BABABA]">Best Recorded Score:</span>
                            <span className="text-[#39C0FA] font-semibold">
                              {previousAttempt.netWpm} WPM <span className="text-[#F47025]">({previousAttempt.accuracy}%)</span>
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          {canStart ? (
                            <button
                              onClick={() => onStartAssessment(test)}
                              className="flex-1 py-2.5 rounded-xl font-semibold text-xs bg-[#03519B] hover:bg-[#0464BC] text-white transition-all flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Play className="w-4 h-4 fill-current" />
                              <span>{hasCompleted ? 'Retake Test' : 'Start Test'}</span>
                            </button>
                          ) : hasCompleted ? (
                            <div className="flex-1 flex items-center gap-2">
                              <div className="flex-1 py-2 rounded-xl text-xs font-semibold bg-[#111822] text-[#3EB75E] border border-[#282F3A] flex items-center justify-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Attempt Submitted</span>
                              </div>
                              <button
                                onClick={() => setSelectedLeaderboardTest(test)}
                                className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#F8B81F]/15 text-[#F8B81F] hover:bg-[#F8B81F]/25 border border-[#F8B81F]/30 flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Trophy className="w-3.5 h-3.5" />
                                <span>Leaderboard</span>
                              </button>
                            </div>
                          ) : isUpcoming ? (
                            <div className="w-full py-2.5 rounded-xl font-semibold text-xs bg-[#111822] border border-[#282F3A] text-[#FF8F3C] text-center flex items-center justify-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Test Scheduled For Later</span>
                            </div>
                          ) : (
                            <div className="w-full py-2.5 rounded-xl font-semibold text-xs bg-[#111822] border border-[#282F3A] text-[#808080] text-center flex items-center justify-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" />
                              <span>Test Window Expired</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#111822] border border-[#282F3A] mx-auto flex items-center justify-center text-[#808080]">
                  <Code2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#F0F3F4]">No Tests Found in this Category</h3>
                <p className="text-xs text-[#BABABA] max-w-sm mx-auto">
                  No tests matching "{assignedSubFilter}" filter are currently assigned.
                </p>
                {assignedSubFilter !== 'all' && (
                  <button
                    onClick={() => setAssignedSubFilter('all')}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#03519B] hover:bg-[#0464BC] text-white cursor-pointer"
                  >
                    View All ({visibleAssignedTests.length})
                  </button>
                )}
              </div>
            )}
          </div>
          </ErrorBoundary>
        );
      })()}

      {/* TAB 2: MY SUBMISSION HISTORY */}
      {activeTab === 'history' && (
        <ErrorBoundary fallbackTitle="Unable to load Submission History">
        <div className="space-y-6">
          <PerformanceOverTimeChart submissions={studentSubmissions} />

          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-[#282F3A] bg-[#111822] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#F0F3F4] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#3EB75E]" />
                Verified Institutional Attempts Log (IST)
              </h3>
              <span className="text-xs font-mono text-[#BABABA]">{studentSubmissions.length} Tests Logged</span>
            </div>

            {studentSubmissions.length === 0 ? (
              <div className="p-12 text-center text-[#808080] text-xs">
                No attempts logged yet. Complete a test in the arena or an assigned test to view your metrics here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#BABABA]">
                  <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Test title</th>
                      <th className="py-3 px-4 text-right font-medium">Net WPM</th>
                      <th className="py-3 px-4 text-right font-medium">Gross WPM</th>
                      <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                      <th className="py-3 px-4 text-right font-medium">Errors</th>
                      <th className="py-3 px-4 text-right font-medium">Duration</th>
                      <th className="py-3 px-4 text-right font-medium">Timestamp (IST)</th>
                      <th className="py-3 px-4 text-center font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#282F3A] font-sans">
                    {studentSubmissions.map(sub => (
                      <tr key={sub.id || Math.random().toString()} className="hover:bg-[#22272E] transition-colors">
                        <td className="py-3 px-4 font-semibold text-[#F0F3F4]">{sub.testTitle || 'Typing Assessment'}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA] text-sm">
                          {Number(sub.netWpm) || 0}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#BABABA]">{Number(sub.grossWpm) || 0}</td>
                        <td className="py-3 px-4 text-right font-mono text-[#F47025]">{Number(sub.accuracy) || 0}%</td>
                        <td className="py-3 px-4 text-right font-mono text-[#BABABA]">{sub.errorCount ?? sub.errors ?? 0}</td>
                        <td className="py-3 px-4 text-right font-mono text-[#BABABA]">{sub.timeSpentSeconds || sub.timeTaken || 60}s</td>
                        <td className="py-3 px-4 text-right font-mono text-[#808080] text-xs">
                          {formatISTDateTime(sub.timestamp)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {sub.status === 'disqualified' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[#FF0003]/15 text-rose-400 border border-[#FF0003]/40">
                              <ShieldAlert className="w-3 h-3" /> Disqualified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[#3EB75E]/10 text-[#3EB75E] border border-[#3EB75E]/30">
                              <Check className="w-3 h-3" /> {sub.passed ? 'Passed' : 'Completed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        </ErrorBoundary>
      )}

      {/* TAB 3: MY CERTIFICATES */}
      {activeTab === 'certificates' && (
        <div className="space-y-4">
          <div className="p-4 bg-[#F47025]/10 border border-[#F47025]/25 rounded-2xl text-xs text-[#BABABA] flex items-start gap-3">
            <Award className="w-5 h-5 text-[#F47025] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#F0F3F4]">Official Credentials:</strong> Certificates are issued by the TYPETEST Certification Authority with cryptographic verification and official tamper-evident seals.
            </div>
          </div>

          {studentCertificates.length === 0 ? (
            <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-12 text-center space-y-3">
              <Award className="w-12 h-12 mx-auto text-[#282F3A]" />
              <h3 className="text-base font-semibold text-[#F0F3F4]">No Certificates Awarded Yet</h3>
              <p className="text-xs text-[#BABABA] max-w-sm mx-auto">
                Push your speed above benchmarks or complete the 7 levels of Typing Academy to earn your institutional credentials!
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {studentCertificates.map(cert => (
                <div
                  key={cert.id}
                  className="bg-[#1C242F] border border-[#F47025]/40 rounded-2xl p-6 space-y-4 shadow-xl relative overflow-hidden"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-medium text-[#F47025]">
                      Credential
                    </span>
                    <span className="text-xs font-mono text-[#BABABA]">{formatISTDate(cert.issuedAt)}</span>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-[#F0F3F4]">{cert.achievementTitle}</h3>
                    <p className="text-xs text-[#BABABA] mt-1">
                      TYPETEST Global Certification Authority
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-2 text-xs font-mono">
                    <div className="bg-[#111822] p-2.5 rounded-xl border border-[#282F3A]">
                      <div className="text-xs font-medium text-[#808080]">Speed achieved</div>
                      <div className="text-xl font-semibold text-[#39C0FA] mt-0.5">{cert.wpm} WPM</div>
                    </div>

                    <div className="bg-[#111822] p-2.5 rounded-xl border border-[#282F3A]">
                      <div className="text-xs font-medium text-[#808080]">Accuracy</div>
                      <div className="text-xl font-semibold text-[#F47025] mt-0.5">{cert.accuracy}%</div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#282F3A] flex items-center justify-between">
                    <span className="text-xs font-mono text-[#808080]">
                      Code: {cert.verificationCode}
                    </span>

                    <button
                      onClick={() => setSelectedCertificate(cert)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#03519B] hover:bg-[#0464BC] text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>View & Download</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CERTIFICATE MODAL */}
      {selectedCertificate && (
        <CertificateModal
          certificate={selectedCertificate}
          isOpen={Boolean(selectedCertificate)}
          onClose={() => setSelectedCertificate(null)}
          onOpenVerification={onOpenVerification}
        />
      )}

      {/* LEADERBOARD MODAL */}
      {selectedLeaderboardTest && (
        <LeaderboardModal
          test={selectedLeaderboardTest}
          isOpen={Boolean(selectedLeaderboardTest)}
          onClose={() => setSelectedLeaderboardTest(null)}
        />
      )}
    </div>
  );
};
