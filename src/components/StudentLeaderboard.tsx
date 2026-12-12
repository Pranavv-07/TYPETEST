import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Trophy,
  Globe,
  Zap,
  Search,
  CheckCircle2,
  Layers,
  Calendar,
  Check,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Monitor
} from 'lucide-react';
import { TypeTestLoader } from './TypeTestLoader';
import { StudentAvatar } from './StudentAvatar';

export interface StudentLeaderboardProps {
  defaultMode?: 'batch' | 'overall';
}

type SortField = 'rank' | 'rollNo' | 'name' | 'speedPts' | 'accuracyPts' | 'testsPts' | 'totalPts';
type RangePreset = 'week' | 'all' | 'custom';

interface RankedStudentEntry {
  studentId: string;
  name: string;
  rollNo: string;
  avatarUrl?: string;
  classId?: string;
  className: string;
  bestWpm: number;
  avgWpm: number;
  avgAccuracy: number;
  testsTaken: number;
  speedPts: number;
  accuracyPts: number;
  testsPts: number;
  totalPts: number;
  rank: number;
}

const PAGE_SIZE = 10;

function toLocalIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildPageButtons(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (current <= 4) {
    for (let p = 2; p <= 5; p++) pages.push(p);
    pages.push('ellipsis');
    pages.push(total);
    return pages;
  }

  if (current >= total - 3) {
    pages.push('ellipsis');
    for (let p = total - 4; p <= total - 1; p++) pages.push(p);
    pages.push(total);
    return pages;
  }

  pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export const StudentLeaderboard: React.FC<StudentLeaderboardProps> = ({ defaultMode = 'batch' }) => {
  const { students, submissions, classes, currentUser, isLoading } = useApp();

  const [leaderboardMode, setLeaderboardMode] = useState<'batch' | 'overall'>(defaultMode);

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);

  const earliestRecordIso = useMemo(() => {
    let minTs = Infinity;
    submissions.forEach((s) => {
      const ts = new Date(s.timestamp).getTime();
      if (!Number.isNaN(ts) && ts < minTs) minTs = ts;
    });
    if (!Number.isFinite(minTs)) {
      const d = new Date();
      d.setMonth(d.getMonth() - 5);
      return toLocalIsoDate(d);
    }
    return toLocalIsoDate(new Date(minTs));
  }, [submissions]);

  const weekAgoIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toLocalIsoDate(d);
  }, []);

  const [rangePreset, setRangePreset] = useState<RangePreset>('all');
  const [fromDate, setFromDate] = useState<string>(earliestRecordIso);
  const [toDate, setToDate] = useState<string>(todayIso);

  useEffect(() => {
    if (rangePreset === 'all') {
      setFromDate(earliestRecordIso);
      setToDate(todayIso);
    }
  }, [earliestRecordIso, todayIso, rangePreset]);

  const enrolledStudentClassId = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return '';
    const st = students.find(
      (s) => s.id === currentUser.id || s.rollNo === (currentUser as any).rollNo
    );
    return st?.classId || '';
  }, [currentUser, students]);

  const defaultClassId = enrolledStudentClassId || classes[0]?.id || '';
  const [selectedClassId, setSelectedClassId] = useState<string>(defaultClassId);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('rank');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    if (defaultClassId && !selectedClassId) {
      setSelectedClassId(defaultClassId);
    }
  }, [defaultClassId, selectedClassId]);

  const handleSelectWeek = () => {
    setRangePreset('week');
    setFromDate(weekAgoIso);
    setToDate(todayIso);
  };

  const handleSelectAllTime = () => {
    setRangePreset('all');
    setFromDate(earliestRecordIso);
    setToDate(todayIso);
  };

  const handleFromDateChange = (val: string) => {
    setRangePreset('custom');
    setFromDate(val);
    if (toDate && val && val > toDate) {
      setToDate(val);
    }
  };

  const handleToDateChange = (val: string) => {
    setRangePreset('custom');
    setToDate(val);
    if (fromDate && val && val < fromDate) {
      setFromDate(val);
    }
  };

  // Filter submissions within active date range (excluding disqualified attempts)
  const dateFilteredSubmissions = useMemo(() => {
    const startMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : -Infinity;
    const endMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : Infinity;

    return submissions.filter((sub) => {
      if (sub.status === 'disqualified') return false;
      const ts = new Date(sub.timestamp).getTime();
      if (Number.isNaN(ts)) return true;
      return ts >= startMs && ts <= endMs;
    });
  }, [submissions, fromDate, toDate]);

  // Compute relative performance points (Speed 40 pts + Accuracy 30 pts + Tests 30 pts = 100 PTS)
  const rankedPool = useMemo<RankedStudentEntry[]>(() => {
    const classMap = new Map<string, string>(classes.map((c) => [c.id, c.name]));
    const aggMap = new Map<
      string,
      {
        studentId: string;
        name: string;
        rollNo: string;
        avatarUrl?: string;
        classId?: string;
        className: string;
        bestWpm: number;
        sumWpm: number;
        sumAccuracy: number;
        testsTaken: number;
      }
    >();

    const relevantStudents =
      leaderboardMode === 'batch' && selectedClassId
        ? students.filter((s) => s.classId === selectedClassId)
        : students;

    relevantStudents.forEach((s) => {
      aggMap.set(s.id, {
        studentId: s.id,
        name: s.name,
        rollNo: s.rollNo,
        avatarUrl: s.avatarUrl,
        classId: s.classId,
        className: s.classId ? classMap.get(s.classId) || 'Unassigned Batch' : 'General',
        bestWpm: 0,
        sumWpm: 0,
        sumAccuracy: 0,
        testsTaken: 0,
      });
    });

    dateFilteredSubmissions.forEach((sub) => {
      const st = aggMap.get(sub.studentId);
      if (st) {
        st.testsTaken += 1;
        st.sumWpm += sub.netWpm || 0;
        st.sumAccuracy += sub.accuracy || 0;
        if ((sub.netWpm || 0) > st.bestWpm) st.bestWpm = sub.netWpm || 0;
      }
    });

    const rawRows = Array.from(aggMap.values())
      .filter((s) => s.testsTaken > 0 || leaderboardMode === 'batch')
      .map((s) => {
        const avgWpm = s.testsTaken > 0 ? Math.round(s.sumWpm / s.testsTaken) : 0;
        const avgAccuracy = s.testsTaken > 0 ? Math.round(s.sumAccuracy / s.testsTaken) : 0;
        return { ...s, avgWpm, avgAccuracy };
      });

    const maxAvgWpm = Math.max(60, ...rawRows.map((r) => r.avgWpm));
    const maxTests = Math.max(5, ...rawRows.map((r) => r.testsTaken));

    const scored = rawRows.map((r) => {
      if (r.testsTaken === 0) {
        return {
          ...r,
          speedPts: 0,
          accuracyPts: 0,
          testsPts: 0,
          totalPts: 0,
          rank: 0,
        };
      }
      const speedPts = Number(Math.min(40, (r.avgWpm / maxAvgWpm) * 40).toFixed(2));
      const accuracyPts = Number(Math.min(30, (r.avgAccuracy / 100) * 30).toFixed(2));
      const testsPts = Number(Math.min(30, (r.testsTaken / maxTests) * 30).toFixed(2));
      const totalPts = Number((speedPts + accuracyPts + testsPts).toFixed(2));
      return {
        ...r,
        speedPts,
        accuracyPts,
        testsPts,
        totalPts,
        rank: 0,
      };
    });

    scored.sort(
      (a, b) =>
        b.totalPts - a.totalPts ||
        b.bestWpm - a.bestWpm ||
        b.avgAccuracy - a.avgAccuracy ||
        a.rollNo.localeCompare(b.rollNo)
    );

    return scored.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));
  }, [classes, dateFilteredSubmissions, leaderboardMode, selectedClassId, students]);

  // Identify current user entry in the active leaderboard pool
  const currentStudentEntry = useMemo(() => {
    if (!currentUser) return null;
    return (
      rankedPool.find(
        (entry) =>
          entry.studentId === currentUser.id ||
          ((currentUser as any).rollNo && entry.rollNo === (currentUser as any).rollNo)
      ) || null
    );
  }, [currentUser, rankedPool]);

  // Apply search filter & column sorting
  const filteredLeaderboard = useMemo(() => {
    let list = rankedPool;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.rollNo.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'rank':
          cmp = a.rank - b.rank;
          break;
        case 'rollNo':
          cmp = a.rollNo.localeCompare(b.rollNo);
          break;
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'speedPts':
          cmp = a.speedPts - b.speedPts;
          break;
        case 'accuracyPts':
          cmp = a.accuracyPts - b.accuracyPts;
          break;
        case 'testsPts':
          cmp = a.testsPts - b.testsPts;
          break;
        case 'totalPts':
          cmp = a.totalPts - b.totalPts;
          break;
      }
      return sortAsc ? cmp : -cmp;
    });

    return sorted;
  }, [rankedPool, searchQuery, sortBy, sortAsc]);

  // Reset pagination whenever filters or sort order change
  useEffect(() => {
    setCurrentPage(1);
  }, [leaderboardMode, selectedClassId, searchQuery, fromDate, toDate, sortBy, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredLeaderboard.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedRows = filteredLeaderboard.slice(pageStartIndex, pageStartIndex + PAGE_SIZE);
  const pageButtons = buildPageButtons(safePage, totalPages);

  const selectedClassName = classes.find((c) => c.id === selectedClassId)?.name || 'Selected Batch';

  const handleSortToggle = (field: SortField) => {
    if (sortBy === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortBy(field);
      setSortAsc(field === 'rank' || field === 'rollNo' || field === 'name');
    }
  };

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#F47025] text-white font-mono text-xs font-bold tabular-nums">
          1
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#2563EB] text-white font-mono text-xs font-bold tabular-nums">
          2
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#16A34A] text-white font-mono text-xs font-bold tabular-nums">
          3
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 font-mono text-xs font-medium text-[#64748B] tabular-nums">
        {rank}
      </span>
    );
  };

  const rangeLabel =
    rangePreset === 'week'
      ? 'This Week'
      : rangePreset === 'all'
      ? 'Till Today'
      : 'Custom Range';

  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-300">
      {/* Top Centered Segmented Mode Selector */}
      <div className="flex justify-center">
        <div className="inline-flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 bg-[#111822] border border-[#282F3A] rounded-2xl p-1.5">
          <button
            type="button"
            onClick={() => setLeaderboardMode('batch')}
            className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              leaderboardMode === 'batch'
                ? 'bg-[#1C242F] border-[#F47025] text-[#F0F3F4]'
                : 'bg-transparent border-transparent text-[#808080] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                leaderboardMode === 'batch'
                  ? 'bg-[#03519B] text-white'
                  : 'bg-[#1C242F] text-[#808080] border border-[#282F3A]'
              }`}
            >
              <Monitor className="w-4 h-4" />
            </span>
            <span className="min-w-0 pr-2">
              <span className="block text-xs font-semibold whitespace-nowrap">
                Batch Leaderboard
              </span>
              <span className="block text-[11px] text-[#808080] whitespace-nowrap mt-0.5">
                Speed · Accuracy · Tests
              </span>
            </span>
            {leaderboardMode === 'batch' && (
              <span className="w-4 h-4 rounded-full bg-[#F47025] text-[#101214] flex items-center justify-center shrink-0 ml-1">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setLeaderboardMode('overall')}
            className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              leaderboardMode === 'overall'
                ? 'bg-[#1C242F] border-[#F47025] text-[#F0F3F4]'
                : 'bg-transparent border-transparent text-[#808080] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                leaderboardMode === 'overall'
                  ? 'bg-[#03519B] text-white'
                  : 'bg-[#1C242F] text-[#808080] border border-[#282F3A]'
              }`}
            >
              <Globe className="w-4 h-4" />
            </span>
            <span className="min-w-0 pr-2">
              <span className="block text-xs font-semibold whitespace-nowrap">
                Overall Readiness
              </span>
              <span className="block text-[11px] text-[#808080] whitespace-nowrap mt-0.5">
                All Batches · Practice · Assessments
              </span>
            </span>
            {leaderboardMode === 'overall' && (
              <span className="w-4 h-4 rounded-full bg-[#F47025] text-[#101214] flex items-center justify-center shrink-0 ml-1">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Header, Date Filters & 3-Column Summary Card */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-5 sm:p-6 space-y-5">
        {/* Title Row + Right Context Badges/Selector */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-[3px] h-5 rounded-full bg-[#F47025] shrink-0" aria-hidden="true" />
            <h2 className="text-base sm:text-lg font-semibold text-[#F0F3F4]">
              Leaderboard (Relative Performance)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-[#03519B]/15 border border-[#39C0FA]/30 text-[#39C0FA] text-xs font-medium whitespace-nowrap">
              Verified Records
            </span>

            {leaderboardMode === 'batch' ? (
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                aria-label="Select Batch"
                className="px-2.5 py-1 rounded-lg bg-[#F8B81F]/12 border border-[#F8B81F]/35 text-[#F8B81F] text-xs font-medium focus:outline-none focus:border-[#F47025] cursor-pointer"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#111822] text-[#F0F3F4]">
                    {c.name}
                    {enrolledStudentClassId && c.id === enrolledStudentClassId ? ' (My Batch)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-[#F8B81F]/12 border border-[#F8B81F]/35 text-[#F8B81F] text-xs font-medium whitespace-nowrap">
                All Batches ({classes.length})
              </span>
            )}

            {currentStudentEntry ? (
              <span className="px-2.5 py-1 rounded-lg bg-[#03519B]/20 border border-[#39C0FA]/35 text-[#39C0FA] text-xs font-mono font-semibold tabular-nums whitespace-nowrap">
                Rank #{currentStudentEntry.rank}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-[#03519B]/20 border border-[#39C0FA]/35 text-[#39C0FA] text-xs font-mono font-semibold tabular-nums whitespace-nowrap">
                {rankedPool.length} Ranked
              </span>
            )}
          </div>
        </div>

        {/* Date Filter Controls & Search */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor="lb-from-date"
                className="block text-[10px] font-semibold uppercase tracking-wider text-[#808080] mb-1.5"
              >
                From Date
              </label>
              <div className="flex items-center gap-2 bg-[#111822] border border-[#282F3A] focus-within:border-[#39C0FA] rounded-xl px-3 py-2">
                <Calendar className="w-3.5 h-3.5 text-[#39C0FA] shrink-0" />
                <input
                  id="lb-from-date"
                  type="date"
                  value={fromDate}
                  max={toDate || todayIso}
                  onChange={(e) => handleFromDateChange(e.target.value)}
                  className="bg-transparent text-xs font-mono text-[#F0F3F4] focus:outline-none tabular-nums cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="lb-to-date"
                className="block text-[10px] font-semibold uppercase tracking-wider text-[#808080] mb-1.5"
              >
                To Date
              </label>
              <div className="flex items-center gap-2 bg-[#111822] border border-[#282F3A] focus-within:border-[#39C0FA] rounded-xl px-3 py-2">
                <Calendar className="w-3.5 h-3.5 text-[#39C0FA] shrink-0" />
                <input
                  id="lb-to-date"
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  max={todayIso}
                  onChange={(e) => handleToDateChange(e.target.value)}
                  className="bg-transparent text-xs font-mono text-[#F0F3F4] focus:outline-none tabular-nums cursor-pointer"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSelectWeek}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                rangePreset === 'week'
                  ? 'border-[#F47025] bg-[#F47025]/15 text-[#F47025]'
                  : 'border-[#F47025]/50 bg-[#F47025]/10 text-[#F47025] hover:bg-[#F47025]/20'
              }`}
            >
              This Week
            </button>

            <button
              type="button"
              onClick={handleSelectAllTime}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                rangePreset === 'all'
                  ? 'border-[#39C0FA] bg-[#03519B]/30 text-[#39C0FA]'
                  : 'border-[#39C0FA]/40 bg-[#03519B]/15 text-[#39C0FA] hover:bg-[#03519B]/25'
              }`}
            >
              Till Today
            </button>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#808080]" />
            <input
              type="text"
              placeholder="Search student or roll no..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#111822] border border-[#282F3A] rounded-xl pl-9 pr-3 py-2 text-xs text-[#F0F3F4] placeholder-[#808080] focus:outline-none focus:border-[#39C0FA] font-mono"
            />
          </div>
        </div>

        {/* 3-Column Summary Stat Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-3.5">
            <div className="text-base font-bold text-[#39C0FA] font-mono tabular-nums">
              {filteredLeaderboard.length}
            </div>
            <div className="text-xs text-[#808080] mt-0.5">Students</div>
          </div>

          <div className="bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-3.5">
            <div className="text-sm font-semibold text-[#39C0FA] font-mono tabular-nums truncate">
              {formatDisplayDate(fromDate)} → {formatDisplayDate(toDate)}
            </div>
            <div className="text-xs text-[#808080] mt-0.5">Range</div>
          </div>

          <div className="bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-3.5">
            <div className="text-sm font-semibold text-[#39C0FA] truncate">
              {rangeLabel} · {leaderboardMode === 'batch' ? selectedClassName : 'All Batches'}
            </div>
            <div className="text-xs text-[#808080] mt-0.5">Showing</div>
          </div>
        </div>
      </div>

      {/* Centered Points Breakdown Legend */}
      <div className="flex flex-wrap items-center justify-center gap-6 text-xs font-medium py-0.5">
        <button
          type="button"
          onClick={() => handleSortToggle('speedPts')}
          className="inline-flex items-center gap-1.5 text-[#818CF8] hover:opacity-85 transition-opacity cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Speed (40 pts)</span>
        </button>

        <button
          type="button"
          onClick={() => handleSortToggle('accuracyPts')}
          className="inline-flex items-center gap-1.5 text-[#39C0FA] hover:opacity-85 transition-opacity cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Accuracy (30 pts)</span>
        </button>

        <button
          type="button"
          onClick={() => handleSortToggle('testsPts')}
          className="inline-flex items-center gap-1.5 text-[#3EB75E] hover:opacity-85 transition-opacity cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Tests (30 pts)</span>
        </button>
      </div>

      {/* Replicated Leaderboard Table Container */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#111822] text-[#808080] text-[11px] font-semibold uppercase tracking-wider border-b border-[#282F3A]">
                <th className="py-3.5 px-4 w-16 text-center">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('rank')}
                    className="inline-flex items-center justify-center gap-1 hover:text-[#F0F3F4] transition-colors cursor-pointer"
                  >
                    <span>#</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3.5 px-4 w-36">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('rollNo')}
                    className="inline-flex items-center gap-1 hover:text-[#F0F3F4] transition-colors cursor-pointer"
                  >
                    <span>ROLL NO</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3.5 px-4 min-w-[200px]">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('name')}
                    className="inline-flex items-center gap-1 hover:text-[#F0F3F4] transition-colors cursor-pointer"
                  >
                    <span>NAME</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-center" title="Speed Score (40 pts max)">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('speedPts')}
                    className="inline-flex items-center justify-center gap-1 text-[#818CF8] hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-center" title="Accuracy Score (30 pts max)">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('accuracyPts')}
                    className="inline-flex items-center justify-center gap-1 text-[#39C0FA] hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-center" title="Tests Completed Score (30 pts max)">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('testsPts')}
                    className="inline-flex items-center justify-center gap-1 text-[#3EB75E] hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-center w-28">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('totalPts')}
                    className="inline-flex items-center justify-center gap-1 hover:text-[#F0F3F4] transition-colors cursor-pointer"
                  >
                    <span>100 PTS</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
              </tr>
            </thead>

            <tbody className="bg-white text-[#0F172A] text-xs divide-y divide-[#E2E8F0]">
              {/* Pinned Current User Row (Separated by Orange Accent Divider) */}
              {currentStudentEntry && (
                <tr className="bg-[#FFFDF9] hover:bg-[#FFF7ED] border-b-2 border-[#F47025]">
                  <td className="py-3.5 px-4 text-center">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] font-mono text-xs font-semibold tabular-nums">
                      {currentStudentEntry.rank}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#2563EB] tabular-nums whitespace-nowrap">
                    {currentStudentEntry.rollNo}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <StudentAvatar
                        rollNo={currentStudentEntry.rollNo}
                        name={currentStudentEntry.name}
                        avatarUrl={currentStudentEntry.avatarUrl}
                        size="sm"
                        rounded="rounded-lg"
                        borderColor="border-[#CBD5E1]"
                      />
                      <span className="font-semibold text-[#0F172A] uppercase tracking-tight">
                        {currentStudentEntry.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#F47025] text-white">
                        YOU
                      </span>
                      {leaderboardMode === 'overall' && (
                        <span className="text-[11px] font-normal text-[#64748B]">
                          · {currentStudentEntry.className}
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className="py-3.5 px-4 text-center font-mono tabular-nums text-[#475569]"
                    title={`${currentStudentEntry.avgWpm} Avg WPM (${currentStudentEntry.bestWpm} Best WPM)`}
                  >
                    <span className="underline decoration-dotted decoration-[#CBD5E1] underline-offset-4 cursor-help">
                      {currentStudentEntry.speedPts.toFixed(2)}
                    </span>
                  </td>
                  <td
                    className="py-3.5 px-4 text-center font-mono tabular-nums text-[#475569]"
                    title={`${currentStudentEntry.avgAccuracy}% Avg Accuracy`}
                  >
                    <span className="underline decoration-dotted decoration-[#CBD5E1] underline-offset-4 cursor-help">
                      {currentStudentEntry.accuracyPts.toFixed(2)}
                    </span>
                  </td>
                  <td
                    className="py-3.5 px-4 text-center font-mono tabular-nums text-[#475569]"
                    title={`${currentStudentEntry.testsTaken} Completed Tests`}
                  >
                    <span className="underline decoration-dotted decoration-[#CBD5E1] underline-offset-4 cursor-help">
                      {currentStudentEntry.testsPts.toFixed(2)}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-center font-mono font-bold text-[#2563EB] tabular-nums">
                    {currentStudentEntry.totalPts.toFixed(2)}
                  </td>
                </tr>
              )}

              {/* Ranked Student Rows */}
              {paginatedRows.map((student) => {
                const isCurrent =
                  currentUser?.id === student.studentId ||
                  ((currentUser as any)?.rollNo && (currentUser as any).rollNo === student.rollNo);

                const rowTint =
                  student.rank === 1
                    ? 'bg-[#FEF9E7] hover:bg-[#FEF3C7]'
                    : student.rank === 2
                    ? 'bg-[#EFF6FF] hover:bg-[#DBEAFE]'
                    : student.rank === 3
                    ? 'bg-[#FFF3E6] hover:bg-[#FFEDD5]'
                    : 'bg-white hover:bg-[#F8FAFC]';

                return (
                  <tr key={student.studentId} className={`transition-colors ${rowTint}`}>
                    <td className="py-3.5 px-4 text-center">{renderRankBadge(student.rank)}</td>
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#2563EB] tabular-nums whitespace-nowrap">
                      {student.rollNo}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <StudentAvatar
                          rollNo={student.rollNo}
                          name={student.name}
                          avatarUrl={student.avatarUrl}
                          size="sm"
                          rounded="rounded-lg"
                          borderColor="border-[#CBD5E1]"
                        />
                        <span className="font-semibold text-[#0F172A] uppercase tracking-tight">
                          {student.name}
                        </span>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#F47025] text-white">
                            YOU
                          </span>
                        )}
                        {leaderboardMode === 'overall' && (
                          <span className="text-[11px] font-normal text-[#64748B]">
                            · {student.className}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className="py-3.5 px-4 text-center font-mono tabular-nums text-[#475569]"
                      title={`${student.avgWpm} Avg WPM (${student.bestWpm} Best WPM)`}
                    >
                      <span className="underline decoration-dotted decoration-[#CBD5E1] underline-offset-4 cursor-help">
                        {student.speedPts.toFixed(2)}
                      </span>
                    </td>
                    <td
                      className="py-3.5 px-4 text-center font-mono tabular-nums text-[#475569]"
                      title={`${student.avgAccuracy}% Avg Accuracy`}
                    >
                      <span className="underline decoration-dotted decoration-[#CBD5E1] underline-offset-4 cursor-help">
                        {student.accuracyPts.toFixed(2)}
                      </span>
                    </td>
                    <td
                      className="py-3.5 px-4 text-center font-mono tabular-nums text-[#475569]"
                      title={`${student.testsTaken} Completed Tests`}
                    >
                      <span className="underline decoration-dotted decoration-[#CBD5E1] underline-offset-4 cursor-help">
                        {student.testsPts.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-bold text-[#2563EB] tabular-nums">
                      {student.totalPts.toFixed(2)}
                    </td>
                  </tr>
                );
              })}

              {/* Empty / Loading State */}
              {paginatedRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center bg-[#1C242F] text-[#808080]">
                    {isLoading && students.length === 0 ? (
                      <TypeTestLoader
                        variant="panel"
                        compact
                        status="Loading leaderboard rankings..."
                      />
                    ) : (
                      <div className="py-6 space-y-3">
                        <Trophy className="w-10 h-10 text-[#282F3A] mx-auto" />
                        <p className="font-mono text-xs text-[#BABABA]">
                          No ranked typing submissions found for the selected range.
                        </p>
                        {rangePreset !== 'all' && (
                          <button
                            type="button"
                            onClick={handleSelectAllTime}
                            className="px-4 py-2 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white text-xs font-semibold cursor-pointer"
                          >
                            Show Till Today
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="bg-[#111822] border-t border-[#282F3A] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-[#808080] font-mono tabular-nums">
            {filteredLeaderboard.length === 0
              ? '0 of 0'
              : `${pageStartIndex + 1}–${Math.min(
                  pageStartIndex + PAGE_SIZE,
                  filteredLeaderboard.length
                )} of ${filteredLeaderboard.length}`}
          </div>

          <div className="flex items-center gap-1.5 font-mono">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 h-[30px] rounded-lg bg-[#1C242F] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            {pageButtons.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`ell-${idx}`} className="px-1.5 text-[#808080]">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCurrentPage(item)}
                  className={`min-w-[30px] h-[30px] px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                    item === safePage
                      ? 'bg-[#03519B] text-white border border-[#39C0FA]/40'
                      : 'bg-[#1C242F] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                  }`}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 h-[30px] rounded-lg bg-[#1C242F] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
