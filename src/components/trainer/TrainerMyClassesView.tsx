import React, { useState, useMemo } from 'react';
import { ClassRoom, Student, TypingSubmission, StudentCertificate } from '../../types';
import {
  Users,
  School,
  Building2,
  Calendar,
  Award,
  Activity,
  CheckCircle2,
  AlertCircle,
  Search,
  Filter,
  ArrowRight,
  TrendingUp,
  Clock,
  ChevronRight
} from 'lucide-react';
import { formatISTDate } from '../../utils/dateUtils';

interface TrainerMyClassesViewProps {
  classes: ClassRoom[];
  students: Student[];
  submissions: TypingSubmission[];
  certificates: StudentCertificate[];
  onSelectClass: (cls: ClassRoom) => void;
}

export const TrainerMyClassesView: React.FC<TrainerMyClassesViewProps> = ({
  classes,
  students,
  submissions,
  certificates,
  onSelectClass
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'size' | 'wpm' | 'accuracy' | 'activity'>('name');

  const processedClasses = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return classes
      .filter(cls => {
        if (!q) return true;
        return (
          cls.name.toLowerCase().includes(q) ||
          (cls.code && cls.code.toLowerCase().includes(q)) ||
          (cls.section && cls.section.toLowerCase().includes(q))
        );
      })
      .map(cls => {
        const classStudents = students.filter(
          s => s.classId === cls.id || (cls.studentIds && cls.studentIds.includes(s.id))
        );
        const studentIds = new Set(classStudents.map(s => s.id));

        const classSubmissions = submissions.filter(
          sub => studentIds.has(sub.studentId) && !sub.isPractice && sub.netWpm !== undefined
        );

        const practiceSubmissions = submissions.filter(
          sub => studentIds.has(sub.studentId) && sub.isPractice
        );

        const studentsWithAttempts = new Set(classSubmissions.map(sub => sub.studentId));
        const studentsNeverAttempted = classStudents.length - studentsWithAttempts.size;

        // Active within last 7 days
        const now = Date.now();
        const sevenDaysAgo = now - 7 * 86400000;
        const activeStudentsLast7Days = classStudents.filter(s => {
          const sSubs = submissions.filter(sub => sub.studentId === s.id);
          if (sSubs.length === 0) return false;
          const latest = Math.max(...sSubs.map(sub => new Date(sub.timestamp || 0).getTime()));
          return latest >= sevenDaysAgo;
        }).length;

        // Averages
        const totalWpm = classSubmissions.reduce((acc, sub) => acc + (sub.netWpm || 0), 0);
        const totalAccuracy = classSubmissions.reduce((acc, sub) => acc + (sub.accuracy || 0), 0);
        const avgWpm = classSubmissions.length > 0 ? Math.round(totalWpm / classSubmissions.length) : 0;
        const avgAccuracy = classSubmissions.length > 0 ? Math.round(totalAccuracy / classSubmissions.length) : 0;

        // Latest activity
        let latestTimestamp: string | null = null;
        if (classSubmissions.length > 0) {
          const sorted = [...classSubmissions].sort(
            (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
          );
          latestTimestamp = sorted[0].timestamp || null;
        }

        return {
          room: cls,
          enrolledCount: classStudents.length,
          attemptedCount: studentsWithAttempts.size,
          neverAttemptedCount: Math.max(0, studentsNeverAttempted),
          completedAttempts: classSubmissions.length,
          practiceSessionsCount: practiceSubmissions.length,
          avgWpm,
          avgAccuracy,
          activeLast7Days: activeStudentsLast7Days,
          latestTimestamp
        };
      })
      .sort((a, b) => {
        if (sortBy === 'size') return b.enrolledCount - a.enrolledCount;
        if (sortBy === 'wpm') return b.avgWpm - a.avgWpm;
        if (sortBy === 'accuracy') return b.avgAccuracy - a.avgAccuracy;
        if (sortBy === 'activity') {
          const timeA = a.latestTimestamp ? new Date(a.latestTimestamp).getTime() : 0;
          const timeB = b.latestTimestamp ? new Date(b.latestTimestamp).getTime() : 0;
          return timeB - timeA;
        }
        return a.room.name.localeCompare(b.room.name);
      });
  }, [classes, students, submissions, searchQuery, sortBy]);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-[#1C242F] border border-[#282F3A] p-6 rounded-3xl flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xl">
        <div>
          <h2 className="text-xl font-semibold text-[#F0F3F4] flex items-center gap-2.5">
            <School className="w-5 h-5 text-[#39C0FA]" />
            <span>My Assigned Classes & Student Analytics</span>
          </h2>
          <p className="text-xs text-[#BABABA] mt-1 max-w-2xl leading-relaxed">
            Select an academic cohort below to inspect detailed student rosters, assessment attempts, time-series performance charts, practice histories, and activity logs.
          </p>
        </div>

        {/* Search & Sort */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-[#808080] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search classes or codes..."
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
              <option value="name" className="bg-[#1C242F]">Name (A-Z)</option>
              <option value="size" className="bg-[#1C242F]">Class Size</option>
              <option value="wpm" className="bg-[#1C242F]">Avg Speed (WPM)</option>
              <option value="accuracy" className="bg-[#1C242F]">Avg Accuracy</option>
              <option value="activity" className="bg-[#1C242F]">Latest Activity</option>
            </select>
          </div>
        </div>
      </div>

      {/* Classes Grid */}
      {processedClasses.length === 0 ? (
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#111822] border border-[#282F3A] text-[#808080] flex items-center justify-center mx-auto">
            <School className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#F0F3F4]">No Assigned Classes Found</h3>
          <p className="text-xs text-[#BABABA] max-w-md mx-auto">
            {searchQuery
              ? `No classes match your search query "${searchQuery}". Try clearing the search filter.`
              : 'You currently have no classes assigned to your trainer profile. Please contact the academic administrator to assign classes.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {processedClasses.map(({ room, enrolledCount, attemptedCount, neverAttemptedCount, completedAttempts, practiceSessionsCount, avgWpm, avgAccuracy, activeLast7Days, latestTimestamp }) => (
            <div
              key={room.id}
              onClick={() => onSelectClass(room)}
              className="bg-[#1C242F] border border-[#282F3A] hover:border-[#39C0FA]/60 rounded-3xl p-6 flex flex-col justify-between gap-5 shadow-xl transition-all cursor-pointer group"
            >
              {/* Card Top */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-[#39C0FA]">
                    {room.code || 'Section'}
                  </span>
                  <span className="text-xs font-mono text-[#BABABA] flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-[#39C0FA]" />
                    <span>{enrolledCount} Enrolled</span>
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-[#F0F3F4] group-hover:text-[#39C0FA] transition-colors">
                    {room.name}
                  </h3>
                  <p className="text-xs text-[#BABABA] line-clamp-1 mt-0.5">
                    {room.description || 'Institutional Typing Cohort'}
                  </p>
                </div>

                {/* Metrics Breakdown */}
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <div className="bg-[#111822] border border-[#282F3A] p-3 rounded-2xl space-y-0.5">
                    <div className="text-xs font-medium text-[#BABABA]">Avg speed</div>
                    <div className="text-lg font-semibold font-mono text-[#39C0FA]">{avgWpm} <span className="text-xs font-normal text-[#808080]">WPM</span></div>
                  </div>
                  <div className="bg-[#111822] border border-[#282F3A] p-3 rounded-2xl space-y-0.5">
                    <div className="text-xs font-medium text-[#BABABA]">Avg accuracy</div>
                    <div className="text-lg font-semibold font-mono text-[#F47025]">{avgAccuracy}%</div>
                  </div>
                </div>

                {/* Secondary stats row */}
                <div className="space-y-1.5 text-xs text-[#BABABA] font-mono pt-1">
                  <div className="flex justify-between items-center py-1 border-b border-[#282F3A]">
                    <span className="text-[#808080]">Tests Completed:</span>
                    <span className="font-semibold text-[#F0F3F4]">{completedAttempts} attempts</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-[#282F3A]">
                    <span className="text-[#808080]">Practice Sessions:</span>
                    <span className="font-semibold text-[#F0F3F4]">{practiceSessionsCount} recorded</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-[#282F3A]">
                    <span className="text-[#808080]">Active (7 Days):</span>
                    <span className="font-semibold text-[#3EB75E]">{activeLast7Days} students</span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-[#808080]">Never Attempted:</span>
                    <span className={`font-semibold ${neverAttemptedCount > 0 ? 'text-[#FF8F3C]' : 'text-[#808080]'}`}>
                      {neverAttemptedCount} students
                    </span>
                  </div>
                </div>
              </div>

              {/* Card Footer */}
              <div className="pt-3 border-t border-[#282F3A] flex items-center justify-between text-xs font-mono">
                <span className="text-xs text-[#808080] truncate max-w-[180px]">
                  {latestTimestamp ? `Active: ${formatISTDate(latestTimestamp)}` : 'No recent activity'}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-[#03519B] group-hover:bg-[#0464BC] text-white font-semibold transition-all flex items-center gap-1 group-hover:translate-x-0.5">
                  <span>View Roster</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
