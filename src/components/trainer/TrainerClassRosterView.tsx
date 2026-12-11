import React, { useState, useMemo } from 'react';
import { ClassRoom, Student, TypingSubmission, StudentCertificate } from '../../types';
import {
  ArrowLeft,
  Users,
  Search,
  Filter,
  Award,
  Activity,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  ChevronRight,
  TrendingUp,
  ShieldCheck,
  Download,
  School
} from 'lucide-react';
import { formatISTDate } from '../../utils/dateUtils';
import { StudentAvatar } from '../StudentAvatar';

interface TrainerClassRosterViewProps {
  classRoom: ClassRoom;
  students: Student[];
  submissions: TypingSubmission[];
  certificates: StudentCertificate[];
  onBack: () => void;
  onSelectStudent: (student: Student) => void;
}

export const TrainerClassRosterView: React.FC<TrainerClassRosterViewProps> = ({
  classRoom,
  students,
  submissions,
  certificates,
  onBack,
  onSelectStudent
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<'7' | '30' | '90' | 'all'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'roll' | 'wpm' | 'accuracy' | 'tests' | 'activity'>('roll');

  const classStudents = useMemo(() => {
    return students.filter(
      s => s.classId === classRoom.id || (classRoom.studentIds && classRoom.studentIds.includes(s.id))
    );
  }, [students, classRoom]);

  const studentIds = useMemo(() => new Set(classStudents.map(s => s.id)), [classStudents]);

  // Date filtering cutoff
  const cutoffTime = useMemo(() => {
    if (dateRange === '7') return Date.now() - 7 * 86400000;
    if (dateRange === '30') return Date.now() - 30 * 86400000;
    if (dateRange === '90') return Date.now() - 90 * 86400000;
    return 0; // all time
  }, [dateRange]);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter(sub => {
      if (!studentIds.has(sub.studentId)) return false;
      if (cutoffTime > 0) {
        const subTime = new Date(sub.timestamp || 0).getTime();
        if (subTime < cutoffTime) return false;
      }
      return true;
    });
  }, [submissions, studentIds, cutoffTime]);

  // Class-level summary metrics
  const summaryMetrics = useMemo(() => {
    const formalSubs = filteredSubmissions.filter(sub => !sub.isPractice && sub.netWpm !== undefined);
    const practiceSubs = filteredSubmissions.filter(sub => sub.isPractice);

    const studentsWithTests = new Set(formalSubs.map(sub => sub.studentId));
    const studentsNeverAttempted = classStudents.filter(s => !studentsWithTests.has(s.id)).length;

    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const activeCount = classStudents.filter(s => {
      const sSubs = submissions.filter(sub => sub.studentId === s.id);
      if (sSubs.length === 0) return false;
      const latest = Math.max(...sSubs.map(sub => new Date(sub.timestamp || 0).getTime()));
      return latest >= (cutoffTime > 0 ? cutoffTime : sevenDaysAgo);
    }).length;

    const totalWpm = formalSubs.reduce((acc, sub) => acc + (sub.netWpm || 0), 0);
    const totalAccuracy = formalSubs.reduce((acc, sub) => acc + (sub.accuracy || 0), 0);
    const avgWpm = formalSubs.length > 0 ? Math.round(totalWpm / formalSubs.length) : 0;
    const avgAccuracy = formalSubs.length > 0 ? Math.round(totalAccuracy / formalSubs.length) : 0;

    return {
      enrolled: classStudents.length,
      completedTestsStudents: studentsWithTests.size,
      totalFormalAttempts: formalSubs.length,
      totalPracticeSessions: practiceSubs.length,
      avgWpm,
      avgAccuracy,
      noTestAttempts: studentsNeverAttempted,
      activeCount
    };
  }, [classStudents, filteredSubmissions, submissions, cutoffTime]);

  // Process student roster rows
  const rosterRows = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return classStudents
      .filter(s => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.rollNo.toLowerCase().includes(q) ||
          (s.username && s.username.toLowerCase().includes(q))
        );
      })
      .map(student => {
        const sSubs = filteredSubmissions.filter(sub => sub.studentId === student.id);
        const formal = sSubs.filter(sub => !sub.isPractice && sub.netWpm !== undefined);
        const practice = sSubs.filter(sub => sub.isPractice);

        const attempted = formal.length;
        const completed = formal.filter(sub => sub.passed !== false).length;

        const wpmSum = formal.reduce((acc, sub) => acc + (sub.netWpm || 0), 0);
        const accSum = formal.reduce((acc, sub) => acc + (sub.accuracy || 0), 0);
        const avgWpm = formal.length > 0 ? Math.round(wpmSum / formal.length) : 0;
        const avgAccuracy = formal.length > 0 ? Math.round(accSum / formal.length) : 0;

        let lastActiveTimestamp: string | null = null;
        const allStudentSubs = submissions.filter(sub => sub.studentId === student.id);
        if (allStudentSubs.length > 0) {
          const sorted = [...allStudentSubs].sort(
            (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
          );
          lastActiveTimestamp = sorted[0].timestamp || null;
        }

        // Activity status
        let statusLabel = 'No activity recorded';
        let statusColor = 'text-[#808080] bg-[#111822] border-[#282F3A]';
        if (lastActiveTimestamp) {
          const diffDays = (Date.now() - new Date(lastActiveTimestamp).getTime()) / 86400000;
          if (diffDays <= 3) {
            statusLabel = 'Active recently';
            statusColor = 'text-[#3EB75E] bg-[#3EB75E]/10 border-[#3EB75E]/30';
          } else if (diffDays <= 14) {
            statusLabel = 'Active earlier';
            statusColor = 'text-[#BABABA] bg-[#111822] border-[#282F3A]';
          } else {
            statusLabel = 'Inactive (>2 weeks)';
            statusColor = 'text-[#FF8F3C] bg-[#FF8F3C]/10 border-[#FF8F3C]/30';
          }
        } else if (attempted === 0) {
          statusLabel = 'No test attempts';
          statusColor = 'text-[#FF8F3C] bg-[#FF8F3C]/10 border-[#FF8F3C]/30';
        }

        return {
          student,
          attempted,
          completed,
          practiceCount: practice.length,
          avgWpm,
          avgAccuracy,
          lastActiveTimestamp,
          statusLabel,
          statusColor
        };
      })
      .sort((a, b) => {
        if (sortBy === 'roll') return a.student.rollNo.localeCompare(b.student.rollNo);
        if (sortBy === 'name') return a.student.name.localeCompare(b.student.name);
        if (sortBy === 'wpm') return b.avgWpm - a.avgWpm;
        if (sortBy === 'accuracy') return b.avgAccuracy - a.avgAccuracy;
        if (sortBy === 'tests') return b.completed - a.completed;
        if (sortBy === 'activity') {
          const timeA = a.lastActiveTimestamp ? new Date(a.lastActiveTimestamp).getTime() : 0;
          const timeB = b.lastActiveTimestamp ? new Date(b.lastActiveTimestamp).getTime() : 0;
          return timeB - timeA;
        }
        return 0;
      });
  }, [classStudents, filteredSubmissions, submissions, searchQuery, sortBy]);

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="bg-[#1C242F] border border-[#282F3A] p-6 rounded-3xl space-y-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#39C0FA] hover:text-[#F0F3F4] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to My Classes</span>
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-medium text-[#BABABA]">
                {classRoom.code || 'Cohort'}
              </span>
              <span className="text-[#808080]">·</span>
              <span className="text-xs font-mono text-[#808080]">Class Roster & Analytics</span>
            </div>
            <h2 className="text-2xl font-semibold text-[#F0F3F4] flex items-center gap-3">
              <School className="w-6 h-6 text-[#39C0FA]" />
              <span>{classRoom.name}</span>
            </h2>
            <p className="text-xs text-[#BABABA] max-w-2xl leading-relaxed">
              {classRoom.description || 'Institutional class section displaying student progress, test attempts, speed averages, and activity history.'}
            </p>
          </div>

          {/* Date Range Selector */}
          <div className="flex items-center gap-1.5 bg-[#111822] border border-[#282F3A] p-1.5 rounded-2xl shrink-0">
            <Calendar className="w-4 h-4 text-[#808080] ml-2" />
            {(['7', '30', '90', 'all'] as const).map(range => (
              <button
                key={range}
                onClick={() => setDateRange(range)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                  dateRange === range
                    ? 'bg-[#03519B] text-white'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                {range === 'all' ? 'All Time' : `${range} Days`}
              </button>
            ))}
          </div>
        </div>

        {/* Summary Metric Cards (8 KPIs) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-2">
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Enrolled</div>
            <div className="text-xl font-semibold font-mono text-[#39C0FA] mt-1">{summaryMetrics.enrolled}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Tested</div>
            <div className="text-xl font-semibold font-mono text-[#3EB75E] mt-1">{summaryMetrics.completedTestsStudents}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Attempts</div>
            <div className="text-xl font-semibold font-mono text-[#F0F3F4] mt-1">{summaryMetrics.totalFormalAttempts}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Practice</div>
            <div className="text-xl font-semibold font-mono text-[#F47025] mt-1">{summaryMetrics.totalPracticeSessions}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Avg WPM</div>
            <div className="text-xl font-semibold font-mono text-[#39C0FA] mt-1">{summaryMetrics.avgWpm}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Avg accuracy</div>
            <div className="text-xl font-semibold font-mono text-[#F47025] mt-1">{summaryMetrics.avgAccuracy}%</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Untested</div>
            <div className="text-xl font-semibold font-mono text-[#FF8F3C] mt-1">{summaryMetrics.noTestAttempts}</div>
          </div>
          <div className="bg-[#111822] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Active</div>
            <div className="text-xl font-semibold font-mono text-[#3EB75E] mt-1">{summaryMetrics.activeCount}</div>
          </div>
        </div>
      </div>

      {/* Roster Table Section */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#282F3A] pb-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#39C0FA]" />
            <h3 className="text-base font-semibold text-[#F0F3F4]">
              Student Roster ({rosterRows.length} Candidates)
            </h3>
          </div>

          {/* Search & Sort Table Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px]">
              <Search className="w-4 h-4 text-[#808080] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search name or roll no..."
                className="w-full bg-[#111822] border border-[#282F3A] rounded-xl pl-10 pr-4 py-2 text-xs text-[#F0F3F4] placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-1.5 text-xs text-[#BABABA]">
              <Filter className="w-3.5 h-3.5 text-[#808080]" />
              <span className="font-mono text-[#808080]">Sort:</span>
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as any)}
                className="bg-transparent text-[#F0F3F4] focus:outline-none font-medium cursor-pointer"
              >
                <option value="roll" className="bg-[#1C242F]">Roll Number</option>
                <option value="name" className="bg-[#1C242F]">Student Name</option>
                <option value="wpm" className="bg-[#1C242F]">Speed (WPM)</option>
                <option value="accuracy" className="bg-[#1C242F]">Accuracy</option>
                <option value="tests" className="bg-[#1C242F]">Tests Completed</option>
                <option value="activity" className="bg-[#1C242F]">Last Active</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table */}
        {rosterRows.length === 0 ? (
          <div className="text-center py-12 text-[#808080] font-mono text-xs">
            No students found matching your search in this class roster.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#BABABA]">
              <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                <tr>
                  <th className="py-3 px-4 font-medium">Roll number</th>
                  <th className="py-3 px-4 font-medium">Student name</th>
                  <th className="py-3 px-4 text-center font-medium">Tests attempted</th>
                  <th className="py-3 px-4 text-center font-medium">Completed</th>
                  <th className="py-3 px-4 text-center font-medium">Practice</th>
                  <th className="py-3 px-4 text-right font-medium">Avg net WPM</th>
                  <th className="py-3 px-4 text-right font-medium">Avg accuracy</th>
                  <th className="py-3 px-4 font-medium">Last active</th>
                  <th className="py-3 px-4 font-medium">Activity status</th>
                  <th className="py-3 px-4 text-right font-medium">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#282F3A] font-sans">
                {rosterRows.map(({ student, attempted, completed, practiceCount, avgWpm, avgAccuracy, lastActiveTimestamp, statusLabel, statusColor }) => (
                  <tr
                    key={student.id}
                    onClick={() => onSelectStudent(student)}
                    className="hover:bg-[#22272E] transition-colors cursor-pointer group"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-[#39C0FA]">
                      {student.rollNo}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#F0F3F4] group-hover:text-[#39C0FA] transition-colors">
                      <div className="flex items-center gap-2.5">
                        <StudentAvatar rollNo={student.rollNo} name={student.name} avatarUrl={student.avatarUrl} size="sm" rounded="rounded-xl" />
                        <span>{student.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[#BABABA]">
                      {attempted}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-semibold text-[#3EB75E]">
                      {completed}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[#F47025]">
                      {practiceCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA]">
                      {avgWpm > 0 ? `${avgWpm} WPM` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#F47025]">
                      {avgAccuracy > 0 ? `${avgAccuracy}%` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#808080] text-xs">
                      {lastActiveTimestamp ? formatISTDate(lastActiveTimestamp) : 'Never'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border inline-block ${statusColor}`}>
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectStudent(student);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#111822] group-hover:bg-[#03519B] group-hover:text-white text-[#F0F3F4] border border-[#282F3A] text-xs font-mono font-semibold transition-all inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>View</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
