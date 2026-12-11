import React, { useState, useMemo } from 'react';
import { ClassRoom, Student, TypingSubmission, StudentCertificate, ViolationRecord, TypingTest } from '../../types';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  User,
  Award,
  Activity,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  TrendingUp,
  ShieldCheck,
  Target,
  Zap,
  BarChart2,
  BookOpen,
  Lock,
  ExternalLink
} from 'lucide-react';
import { formatISTDate, formatISTDateTime } from '../../utils/dateUtils';
import { StudentAvatar } from '../StudentAvatar';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid
} from 'recharts';

interface StudentDetailProfileViewProps {
  student: Student;
  classRoom: ClassRoom;
  studentsInClass: Student[];
  submissions: TypingSubmission[];
  certificates: StudentCertificate[];
  violations: ViolationRecord[];
  tests: TypingTest[];
  onBackToRoster: () => void;
  onSelectStudent: (student: Student) => void;
  onOpenVerification?: (certId: string) => void;
}

export const StudentDetailProfileView: React.FC<StudentDetailProfileViewProps> = ({
  student,
  classRoom,
  studentsInClass,
  submissions,
  certificates,
  violations,
  tests,
  onBackToRoster,
  onSelectStudent,
  onOpenVerification
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'tests' | 'practice' | 'performance' | 'activity' | 'achievements'
  >('overview');

  const [dateRange, setDateRange] = useState<'7' | '30' | '90' | 'all'>('all');

  // Calendar state for Activity tab
  const [calendarYear, setCalendarYear] = useState(new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth()); // 0-11
  const [selectedDayStr, setSelectedDayStr] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  // Previous / Next student navigation within class
  const studentIndex = useMemo(() => {
    return studentsInClass.findIndex(s => s.id === student.id);
  }, [studentsInClass, student.id]);

  const prevStudent = studentIndex > 0 ? studentsInClass[studentIndex - 1] : null;
  const nextStudent = studentIndex >= 0 && studentIndex < studentsInClass.length - 1 ? studentsInClass[studentIndex + 1] : null;

  // Student specific submissions & certificates & violations
  const studentSubmissions = useMemo(() => {
    return submissions.filter(sub => sub.studentId === student.id);
  }, [submissions, student.id]);

  const formalSubmissions = useMemo(() => {
    return studentSubmissions.filter(sub => !sub.isPractice && sub.netWpm !== undefined);
  }, [studentSubmissions]);

  const practiceSubmissions = useMemo(() => {
    return studentSubmissions.filter(sub => sub.isPractice);
  }, [studentSubmissions]);

  const studentCertificates = useMemo(() => {
    return certificates.filter(c => c.studentId === student.id);
  }, [certificates, student.id]);

  const studentViolations = useMemo(() => {
    return violations.filter(v => v.studentId === student.id);
  }, [violations, student.id]);

  // Date filtering cutoff
  const cutoffTime = useMemo(() => {
    if (dateRange === '7') return Date.now() - 7 * 86400000;
    if (dateRange === '30') return Date.now() - 30 * 86400000;
    if (dateRange === '90') return Date.now() - 90 * 86400000;
    return 0;
  }, [dateRange]);

  const filteredFormalSubs = useMemo(() => {
    if (cutoffTime === 0) return formalSubmissions;
    return formalSubmissions.filter(sub => new Date(sub.timestamp || 0).getTime() >= cutoffTime);
  }, [formalSubmissions, cutoffTime]);

  // Summary Metrics calculations
  const metrics = useMemo(() => {
    const assignedTestsCount = tests.filter(
      t => (t.assignedClassIds || []).includes(classRoom.id) || (t.assignedStudentIds || []).includes(student.id)
    ).length;

    const attemptedCount = new Set(formalSubmissions.map(sub => sub.testId)).size;
    const completedCount = formalSubmissions.filter(sub => sub.passed !== false).length;
    const pendingCount = Math.max(0, assignedTestsCount - attemptedCount);

    const wpms = formalSubmissions.map(sub => sub.netWpm || 0).filter(n => n > 0);
    const accs = formalSubmissions.map(sub => sub.accuracy || 100).filter(n => n > 0);

    const avgWpm = wpms.length > 0 ? Math.round(wpms.reduce((a, b) => a + b, 0) / wpms.length) : 0;
    const bestWpm = wpms.length > 0 ? Math.max(...wpms) : 0;
    const avgAccuracy = accs.length > 0 ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : 0;
    const bestAccuracy = accs.length > 0 ? Math.max(...accs) : 0;

    const practiceTimeMinutes = practiceSubmissions.reduce((acc, sub) => acc + Math.round((sub.timeSpentSeconds || 60) / 60), 0);

    let lastActivityTimestamp: string | null = null;
    if (studentSubmissions.length > 0) {
      const sorted = [...studentSubmissions].sort(
        (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
      );
      lastActivityTimestamp = sorted[0].timestamp || null;
    }

    return {
      assignedCount: assignedTestsCount || tests.length,
      attemptedCount,
      completedCount,
      pendingCount,
      practiceSessions: practiceSubmissions.length,
      practiceTimeMinutes,
      avgWpm,
      bestWpm,
      avgAccuracy,
      bestAccuracy,
      certificatesEarned: studentCertificates.length,
      lastActivityTimestamp
    };
  }, [tests, classRoom.id, student.id, formalSubmissions, practiceSubmissions, studentSubmissions, studentCertificates]);

  // Performance Chart Data (Recharts)
  const chartData = useMemo(() => {
    const sorted = [...filteredFormalSubs].sort(
      (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
    );

    return sorted.map((sub, idx) => {
      const d = new Date(sub.timestamp || Date.now());
      return {
        index: idx + 1,
        dateLabel: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        netWpm: Number(sub.netWpm) || 0,
        rawWpm: Number(sub.rawWpm) || Number(sub.netWpm) || 0,
        accuracy: Number(sub.accuracy) || 100,
        errors: sub.errorCount ?? sub.errors ?? 0,
        testTitle: sub.testTitle || 'Assessment'
      };
    });
  }, [filteredFormalSubs]);

  // Calendar calculations for Activity tab
  const calendarDays = useMemo(() => {
    const firstDay = new Date(calendarYear, calendarMonth, 1);
    const lastDay = new Date(calendarYear, calendarMonth + 1, 0);
    const startDayOfWeek = firstDay.getDay(); // 0 (Sun) - 6 (Sat)
    const totalDays = lastDay.getDate();

    const days = [];
    // Padding for previous month
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push({ dayNum: null, dateStr: null, hasActivity: false, count: 0 });
    }

    for (let d = 1; d <= totalDays; d++) {
      const monthStr = String(calendarMonth + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      const dateStr = `${calendarYear}-${monthStr}-${dayStr}`;

      const daySubs = studentSubmissions.filter(sub => {
        if (!sub.timestamp) return false;
        return sub.timestamp.startsWith(dateStr);
      });

      days.push({
        dayNum: d,
        dateStr,
        hasActivity: daySubs.length > 0,
        count: daySubs.length
      });
    }

    return days;
  }, [calendarYear, calendarMonth, studentSubmissions]);

  const selectedDaySubmissions = useMemo(() => {
    if (!selectedDayStr) return [];
    return studentSubmissions.filter(sub => sub.timestamp && sub.timestamp.startsWith(selectedDayStr));
  }, [studentSubmissions, selectedDayStr]);

  return (
    <div className="space-y-6">
      {/* Profile Header */}
      <div className="bg-[#1C242F] border border-[#282F3A] p-6 rounded-3xl space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <button
                onClick={onBackToRoster}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#39C0FA] hover:text-[#F0F3F4] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Class Roster</span>
              </button>
              <span className="text-[#282F3A]">|</span>
              <span className="text-xs font-mono text-[#BABABA]">
                Class: <strong className="text-[#F0F3F4]">{classRoom.name}</strong> ({classRoom.code || 'Cohort'})
              </span>
            </div>

            <div className="flex items-center gap-4">
              {/* Student Photo / Avatar */}
              <StudentAvatar
                rollNo={student.rollNo}
                name={student.name}
                avatarUrl={student.avatarUrl}
                size="lg"
                rounded="rounded-2xl"
                border={true}
                borderColor="border-[#39C0FA]/40"
              />

              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-semibold text-[#F0F3F4]">{student.name}</h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30 text-xs font-medium">
                    {student.status || 'Active'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#BABABA] mt-1">
                  <span>Roll No: <strong className="text-[#39C0FA]">{student.rollNo}</strong></span>
                  {student.email && (
                    <>
                      <span>·</span>
                      <span>{student.email}</span>
                    </>
                  )}
                  <span>·</span>
                  <span>Last Active: <strong className="text-[#F0F3F4]">{metrics.lastActivityTimestamp ? formatISTDateTime(metrics.lastActivityTimestamp) : 'No activity'}</strong></span>
                </div>
              </div>
            </div>
          </div>

          {/* Student Navigation Controls (Prev / Next within class) */}
          <div className="flex items-center gap-2 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => prevStudent && onSelectStudent(prevStudent)}
              disabled={!prevStudent}
              className={`px-3 py-2 rounded-xl text-xs font-mono transition-all border flex items-center gap-1 ${
                prevStudent
                  ? 'bg-[#111822] hover:bg-[#22272E] border-[#282F3A] text-[#F0F3F4] cursor-pointer'
                  : 'bg-[#111822]/40 border-[#282F3A] text-[#808080] cursor-not-allowed'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Prev Student</span>
            </button>

            <button
              type="button"
              onClick={() => nextStudent && onSelectStudent(nextStudent)}
              disabled={!nextStudent}
              className={`px-3 py-2 rounded-xl text-xs font-mono transition-all border flex items-center gap-1 ${
                nextStudent
                  ? 'bg-[#111822] hover:bg-[#22272E] border-[#282F3A] text-[#F0F3F4] cursor-pointer'
                  : 'bg-[#111822]/40 border-[#282F3A] text-[#808080] cursor-not-allowed'
              }`}
            >
              <span>Next Student</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Metric Cards (12 Key Metrics) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Tests attempted</div>
            <div className="text-xl font-semibold font-mono text-[#39C0FA] mt-1">{metrics.attemptedCount} / {metrics.assignedCount}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Completed passed</div>
            <div className="text-xl font-semibold font-mono text-[#3EB75E] mt-1">{metrics.completedCount}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Average speed</div>
            <div className="text-xl font-semibold font-mono text-[#39C0FA] mt-1">{metrics.avgWpm} <span className="text-xs text-[#BABABA]">WPM</span></div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Best speed</div>
            <div className="text-xl font-semibold font-mono text-[#F8B81F] mt-1">{metrics.bestWpm} <span className="text-xs text-[#BABABA]">WPM</span></div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Average accuracy</div>
            <div className="text-xl font-semibold font-mono text-[#F47025] mt-1">{metrics.avgAccuracy}%</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Certificates</div>
            <div className="text-xl font-semibold font-mono text-[#F47025] mt-1">{metrics.certificatesEarned}</div>
          </div>
        </div>

        {/* Profile Navigation Tabs */}
        <div className="flex border-b border-[#282F3A] gap-6 text-sm font-semibold overflow-x-auto pt-2">
          {[
            { id: 'overview', label: 'Overview', icon: User },
            { id: 'tests', label: `Test History (${formalSubmissions.length})`, icon: FileText },
            { id: 'practice', label: `Practice Activity (${practiceSubmissions.length})`, icon: Activity },
            { id: 'performance', label: 'Performance Analytics', icon: TrendingUp },
            { id: 'activity', label: 'Activity Calendar', icon: Calendar },
            { id: 'achievements', label: `Achievements & Certs (${studentCertificates.length})`, icon: Award }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`pb-3 px-1 flex items-center gap-2 border-b-2 whitespace-nowrap text-xs transition-all cursor-pointer ${
                  isActive
                    ? 'border-[#39C0FA] text-[#39C0FA] font-semibold'
                    : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Summary & Recent Activity / Highlights */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#39C0FA]" />
                <span>Performance & Engagement Summary</span>
              </h3>
              <p className="text-xs text-[#BABABA] leading-relaxed">
                Candidate is enrolled in <strong className="text-[#F0F3F4]">{classRoom.name}</strong>. Over the training period, they have completed <strong className="text-[#39C0FA]">{metrics.completedCount} formal institutional assessments</strong> with an average typing speed of <strong className="text-[#39C0FA]">{metrics.avgWpm} WPM</strong> at <strong className="text-[#F47025]">{metrics.avgAccuracy}% accuracy</strong>.
              </p>

              {/* Recent Tests Preview */}
              <div className="pt-3 border-t border-[#282F3A] space-y-3">
                <h4 className="text-xs font-medium text-[#BABABA]">Recent assessment attempts</h4>
                {formalSubmissions.length === 0 ? (
                  <div className="text-xs font-mono text-[#808080] py-3">No institutional assessments attempted yet.</div>
                ) : (
                  <div className="space-y-2">
                    {formalSubmissions.slice(0, 3).map(sub => (
                      <div key={sub.id} className="bg-[#111822] border border-[#282F3A] p-3 rounded-2xl flex items-center justify-between text-xs font-mono">
                        <div>
                          <div className="font-semibold text-[#F0F3F4]">{sub.testTitle}</div>
                          <div className="text-xs text-[#808080] mt-0.5">{formatISTDateTime(sub.timestamp)}</div>
                        </div>
                        <div className="flex items-center gap-4 text-right">
                          <div>
                            <div className="text-[#39C0FA] font-semibold">{sub.netWpm} WPM</div>
                            <div className="text-[#F47025] text-xs">{sub.accuracy}% acc</div>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${sub.passed !== false ? 'bg-[#3EB75E]/15 text-[#3EB75E]' : 'bg-[#FF8F3C]/15 text-[#FF8F3C]'}`}>
                            {sub.passed !== false ? 'Passed' : 'Attempted'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Violations / Security Log if any */}
            {studentViolations.length > 0 && (
              <div className="bg-[#FF8F3C]/10 border border-[#FF8F3C]/40 rounded-3xl p-6 space-y-3">
                <h3 className="text-base font-semibold text-[#FF8F3C] flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-[#FF8F3C]" />
                  <span>Proctoring & Security Audit Flags ({studentViolations.length})</span>
                </h3>
                <div className="space-y-2">
                  {studentViolations.map(v => (
                    <div key={v.id} className="bg-[#111822] border border-[#FF8F3C]/30 p-3 rounded-xl text-xs font-mono flex justify-between items-center">
                      <div>
                        <span className="text-[#FF8F3C] font-semibold capitalize">{v.violationType.replace('_', ' ')}</span>
                        <div className="text-xs text-[#BABABA] mt-0.5">{v.testTitle || 'Exam Attempt'}</div>
                      </div>
                      <span className="text-[#808080] text-xs">{formatISTDateTime(v.timestamp)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Col: Quick Info & Certificates Preview */}
          <div className="space-y-6">
            <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#F8B81F]" />
                <span>Earned Certificates ({studentCertificates.length})</span>
              </h3>
              {studentCertificates.length === 0 ? (
                <div className="text-xs font-mono text-[#808080] py-6 text-center">
                  No verified certificates issued yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {studentCertificates.map(cert => (
                    <div key={cert.id} className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl space-y-2">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="text-xs font-semibold text-[#F0F3F4]">{cert.achievementTitle}</div>
                          <div className="text-xs font-mono text-[#F47025] mt-0.5">{cert.id}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#39C0FA]/15 text-[#39C0FA] text-xs font-mono font-semibold">
                          {cert.wpm} WPM
                        </span>
                      </div>
                      {onOpenVerification && (
                        <button
                          onClick={() => onOpenVerification(cert.id)}
                          className="w-full py-1.5 rounded-xl bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-xs font-mono text-[#39C0FA] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Verify Certificate</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TEST HISTORY */}
      {activeTab === 'tests' && (
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#282F3A] pb-4">
            <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#39C0FA]" />
              <span>Test History & Attempts ({formalSubmissions.length})</span>
            </h3>
          </div>

          {formalSubmissions.length === 0 ? (
            <div className="text-center py-12 text-[#808080] font-mono text-xs">
              This student has not completed any formal institutional test attempts yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#BABABA]">
                <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Test title</th>
                    <th className="py-3 px-4 font-medium">Category</th>
                    <th className="py-3 px-4 text-right font-medium">Net WPM</th>
                    <th className="py-3 px-4 text-right font-medium">Raw WPM</th>
                    <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                    <th className="py-3 px-4 text-right font-medium">Errors</th>
                    <th className="py-3 px-4 text-right font-medium">Duration</th>
                    <th className="py-3 px-4 text-right font-medium">Timestamp (IST)</th>
                    <th className="py-3 px-4 text-center font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A] font-sans">
                  {formalSubmissions.map(sub => (
                    <tr key={sub.id} className="hover:bg-[#22272E] transition-colors">
                      <td className="py-3 px-4 font-semibold text-[#F0F3F4]">{sub.testTitle}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#BABABA] capitalize">{sub.testCategory || 'standard'}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA]">{sub.netWpm} WPM</td>
                      <td className="py-3 px-4 text-right font-mono text-[#BABABA]">{sub.rawWpm || sub.netWpm} WPM</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#F47025]">{sub.accuracy}%</td>
                      <td className="py-3 px-4 text-right font-mono text-rose-400">{sub.errorCount ?? sub.errors ?? 0}</td>
                      <td className="py-3 px-4 text-right font-mono text-[#BABABA]">{sub.timeSpentSeconds || sub.timeTaken || 60}s</td>
                      <td className="py-3 px-4 text-right font-mono text-[#808080] text-xs">{formatISTDateTime(sub.timestamp)}</td>
                      <td className="py-3 px-4 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${sub.passed !== false ? 'bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30' : 'bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/30'}`}>
                          {sub.passed !== false ? 'Passed' : 'Completed'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PRACTICE ACTIVITY */}
      {activeTab === 'practice' && (
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#282F3A] pb-4">
            <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#F47025]" />
              <span>Practice Sessions & Drill History ({practiceSubmissions.length})</span>
            </h3>
            <span className="text-xs font-mono text-[#BABABA]">Total Practice Time: {metrics.practiceTimeMinutes} mins</span>
          </div>

          {practiceSubmissions.length === 0 ? (
            <div className="text-center py-12 text-[#808080] font-mono text-xs">
              No recorded practice sessions or drill attempts found for this student.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#BABABA]">
                <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Session title</th>
                    <th className="py-3 px-4 text-right font-medium">Net WPM</th>
                    <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                    <th className="py-3 px-4 text-right font-medium">Time spent</th>
                    <th className="py-3 px-4 text-right font-medium">Timestamp (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A] font-sans">
                  {practiceSubmissions.map(sub => (
                    <tr key={sub.id} className="hover:bg-[#22272E] transition-colors">
                      <td className="py-3 px-4 font-semibold text-[#F0F3F4]">{sub.testTitle}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA]">{sub.netWpm} WPM</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#F47025]">{sub.accuracy}%</td>
                      <td className="py-3 px-4 text-right font-mono text-[#BABABA]">{sub.timeSpentSeconds || 60}s</td>
                      <td className="py-3 px-4 text-right font-mono text-[#808080] text-xs">{formatISTDateTime(sub.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PERFORMANCE ANALYTICS (RECHARTS) */}
      {activeTab === 'performance' && (
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#282F3A] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#39C0FA]" />
                <span>Typing Speed & Accuracy Over Time</span>
              </h3>
              <p className="text-xs text-[#BABABA] mt-0.5">Chronological progression curves across institutional assessments.</p>
            </div>

            {/* Date filter buttons */}
            <div className="flex items-center gap-1 bg-[#111822] border border-[#282F3A] p-1 rounded-2xl">
              {(['7', '30', '90', 'all'] as const).map(range => (
                <button
                  key={range}
                  onClick={() => setDateRange(range)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                    dateRange === range
                      ? 'bg-[#03519B] text-white'
                      : 'text-[#BABABA] hover:text-[#F0F3F4]'
                  }`}
                >
                  {range === 'all' ? 'All Time' : `${range}D`}
                </button>
              ))}
            </div>
          </div>

          {chartData.length === 0 ? (
            <div className="text-center py-16 text-[#808080] font-mono text-xs">
              Insufficient assessment history to render time-series performance charts.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Chart 1: WPM Progression */}
              <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-4 space-y-3">
                <h4 className="text-xs font-medium text-[#39C0FA]">Net speed (WPM) trajectory</h4>
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#282F3A" />
                      <XAxis dataKey="dateLabel" stroke="#808080" textAnchor="end" fontSize={11} />
                      <YAxis stroke="#808080" fontSize={11} domain={[0, (dataMax: number) => Math.max(80, Math.ceil(dataMax * 1.15))]} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#101214', borderColor: '#282F3A', borderRadius: '10px', fontSize: '12px' }}
                        labelStyle={{ color: '#39C0FA', fontWeight: 'bold' }}
                      />
                      <Line type="monotone" dataKey="netWpm" name="Net WPM" stroke="#39C0FA" strokeWidth={3} dot={{ r: 4, fill: '#39C0FA' }} activeDot={{ r: 6 }} />
                      <Line type="monotone" dataKey="rawWpm" name="Raw WPM" stroke="#BABABA" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Chart 2: Accuracy Progression */}
              <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-4 space-y-3">
                <h4 className="text-xs font-medium text-[#F47025]">Accuracy progression (%)</h4>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#282F3A" />
                      <XAxis dataKey="dateLabel" stroke="#808080" fontSize={11} />
                      <YAxis stroke="#808080" fontSize={11} domain={[70, 100]} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#101214', borderColor: '#282F3A', borderRadius: '10px', fontSize: '12px' }}
                        labelStyle={{ color: '#F47025', fontWeight: 'bold' }}
                      />
                      <Line type="monotone" dataKey="accuracy" name="Accuracy %" stroke="#F47025" strokeWidth={3} dot={{ r: 4, fill: '#F47025' }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ACTIVITY CALENDAR */}
      {activeTab === 'activity' && (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Calendar Left (8 Cols) */}
          <div className="lg:col-span-8 bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#282F3A] pb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#39C0FA]" />
                <h3 className="text-base font-semibold text-[#F0F3F4]">
                  Activity Tracker Calendar ({new Date(calendarYear, calendarMonth).toLocaleString('default', { month: 'long', year: 'numeric' })})
                </h3>
              </div>

              {/* Month Navigation */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (calendarMonth === 0) {
                      setCalendarMonth(11);
                      setCalendarYear(y => y - 1);
                    } else {
                      setCalendarMonth(m => m - 1);
                    }
                  }}
                  className="p-2 rounded-xl bg-[#111822] border border-[#282F3A] text-[#BABABA] hover:text-[#39C0FA] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    if (calendarMonth === 11) {
                      setCalendarMonth(0);
                      setCalendarYear(y => y + 1);
                    } else {
                      setCalendarMonth(m => m + 1);
                    }
                  }}
                  className="p-2 rounded-xl bg-[#111822] border border-[#282F3A] text-[#BABABA] hover:text-[#39C0FA] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekday headers */}
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-[#808080]">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-2">
              {calendarDays.map((day, idx) => {
                if (!day.dayNum) {
                  return <div key={`empty-${idx}`} className="h-14 sm:h-16 rounded-2xl bg-[#111822]/30 border border-transparent" />;
                }

                const isSelected = selectedDayStr === day.dateStr;

                return (
                  <div
                    key={day.dateStr}
                    onClick={() => day.dateStr && setSelectedDayStr(day.dateStr)}
                    className={`h-14 sm:h-16 rounded-2xl p-2 flex flex-col justify-between border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#39C0FA] bg-[#03519B]/30 ring-2 ring-[#39C0FA]/20'
                        : day.hasActivity
                        ? 'bg-[#03519B]/15 border-[#39C0FA]/40 hover:border-[#39C0FA]'
                        : 'bg-[#111822] border-[#282F3A] hover:border-[#39C0FA]/50'
                    }`}
                  >
                    <div className="flex justify-between items-center text-xs font-mono">
                      <span className={isSelected ? 'text-[#39C0FA] font-semibold' : 'text-[#BABABA]'}>{day.dayNum}</span>
                      {day.hasActivity && (
                        <span className="w-2 h-2 rounded-full bg-[#39C0FA] animate-pulse" />
                      )}
                    </div>
                    {day.hasActivity && (
                      <div className="text-xs font-mono text-[#39C0FA] truncate">
                        {day.count} act
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Legend */}
            <div className="pt-3 border-t border-[#282F3A] flex items-center gap-6 text-xs font-mono text-[#BABABA]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-[#03519B]/25 border border-[#39C0FA]/50" />
                <span>Recorded Activity</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-[#111822] border border-[#282F3A]" />
                <span>No Recorded Activity</span>
              </div>
            </div>
          </div>

          {/* Right Col: Selected Day Details Panel (4 Cols) */}
          <div className="lg:col-span-4 bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2 border-b border-[#282F3A] pb-3">
              <Clock className="w-4 h-4 text-[#39C0FA]" />
              <span>Activity on {selectedDayStr}</span>
            </h3>

            {selectedDaySubmissions.length === 0 ? (
              <div className="text-center py-12 text-[#808080] font-mono text-xs">
                No recorded tests or practice sessions on this date.
              </div>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
                {selectedDaySubmissions.map(sub => (
                  <div key={sub.id} className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between items-start">
                      <span className="font-semibold text-[#F0F3F4]">{sub.testTitle}</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${sub.isPractice ? 'bg-[#F47025]/15 text-[#F47025]' : 'bg-[#03519B]/20 text-[#39C0FA]'}`}>
                        {sub.isPractice ? 'Practice' : 'Exam'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#BABABA] text-xs">
                      <span>Speed: <strong className="text-[#39C0FA]">{sub.netWpm} WPM</strong></span>
                      <span>Accuracy: <strong className="text-[#F47025]">{sub.accuracy}%</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: ACHIEVEMENTS & CERTIFICATES */}
      {activeTab === 'achievements' && (
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-[#282F3A] pb-4">
            <h3 className="text-base font-semibold text-[#F0F3F4] flex items-center gap-2">
              <Award className="w-5 h-5 text-[#F8B81F]" />
              <span>Verified Certificates & Achievements ({studentCertificates.length})</span>
            </h3>
          </div>

          {studentCertificates.length === 0 ? (
            <div className="text-center py-16 text-[#808080] font-mono text-xs">
              No official certificates have been issued to this student yet.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {studentCertificates.map(cert => (
                <div key={cert.id} className="bg-[#111822] border border-[#282F3A] rounded-2xl p-5 space-y-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-sm font-semibold text-[#F0F3F4]">{cert.achievementTitle}</div>
                      <div className="text-xs font-mono text-[#F47025] mt-0.5">Token ID: {cert.id}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded bg-[#39C0FA]/15 text-[#39C0FA] text-xs font-mono font-semibold">
                      {cert.wpm} WPM
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono py-2 border-t border-b border-[#282F3A] text-[#BABABA]">
                    <div>Accuracy: <strong className="text-[#F47025]">{cert.accuracy}%</strong></div>
                    <div>Issued: <strong className="text-[#F0F3F4]">{formatISTDate(cert.issuedAt)}</strong></div>
                  </div>

                  {onOpenVerification && (
                    <button
                      onClick={() => onOpenVerification(cert.id)}
                      className="w-full py-2 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-xs font-mono font-semibold text-white flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Public Verification Portal</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
