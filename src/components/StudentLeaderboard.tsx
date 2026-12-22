import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  Monitor,
  X
} from 'lucide-react';
import { TypeTestLoader } from './TypeTestLoader';
import { StudentAvatar } from './StudentAvatar';

export interface StudentLeaderboardProps {
  defaultMode?: 'batch' | 'overall';
}

type SortField = 'rank' | 'rollNo' | 'name' | 'speedPts' | 'accuracyPts' | 'testsPts' | 'totalPts';
type RangePreset = 'week' | 'all' | 'custom';
type MetricKey = 'speed' | 'accuracy' | 'tests' | 'total';

interface ActivePopoverState {
  student: RankedStudentEntry;
  metric: MetricKey;
  anchorRect: {
    top: number;
    left: number;
    bottom: number;
    width: number;
    height: number;
  };
  pinned: boolean;
  rowKey: string;
}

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
  const { students, submissions, classes, currentUser, isLoading, theme } = useApp();
  const isLight = theme === 'light';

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
  const [activePopover, setActivePopover] = useState<ActivePopoverState | null>(null);
  const popoverCardRef = useRef<HTMLDivElement | null>(null);
  const hidePopoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

    const maxAvgWpm = Math.max(1, ...rawRows.map((r) => r.avgWpm));
    const maxTests = Math.max(1, ...rawRows.map((r) => r.testsTaken));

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

  // Top performers & per-metric rank maps for relative comparison popovers
  const comparisonBenchmarks = useMemo(() => {
    const empty = {
      topSpeed: null as RankedStudentEntry | null,
      topAccuracy: null as RankedStudentEntry | null,
      topTests: null as RankedStudentEntry | null,
      topOverall: null as RankedStudentEntry | null,
      speedRanks: new Map<string, number>(),
      accuracyRanks: new Map<string, number>(),
      testsRanks: new Map<string, number>(),
      maxAvgWpm: 0,
      maxAvgAccuracy: 0,
      maxTests: 0,
      maxTotalPts: 0,
    };
    if (rankedPool.length === 0) return empty;

    const bySpeed = [...rankedPool].sort(
      (a, b) => b.avgWpm - a.avgWpm || b.bestWpm - a.bestWpm || a.rank - b.rank
    );
    const byAccuracy = [...rankedPool].sort(
      (a, b) => b.avgAccuracy - a.avgAccuracy || b.testsTaken - a.testsTaken || a.rank - b.rank
    );
    const byTests = [...rankedPool].sort(
      (a, b) => b.testsTaken - a.testsTaken || b.avgWpm - a.avgWpm || a.rank - b.rank
    );
    const topOverall = rankedPool[0];

    const speedRanks = new Map<string, number>();
    const accuracyRanks = new Map<string, number>();
    const testsRanks = new Map<string, number>();

    bySpeed.forEach((entry, idx) => speedRanks.set(entry.studentId, idx + 1));
    byAccuracy.forEach((entry, idx) => accuracyRanks.set(entry.studentId, idx + 1));
    byTests.forEach((entry, idx) => testsRanks.set(entry.studentId, idx + 1));

    return {
      topSpeed: bySpeed[0],
      topAccuracy: byAccuracy[0],
      topTests: byTests[0],
      topOverall,
      speedRanks,
      accuracyRanks,
      testsRanks,
      maxAvgWpm: bySpeed[0].avgWpm,
      maxAvgAccuracy: byAccuracy[0].avgAccuracy,
      maxTests: byTests[0].testsTaken,
      maxTotalPts: topOverall.totalPts,
    };
  }, [rankedPool]);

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

  const clearHidePopoverTimer = useCallback(() => {
    if (hidePopoverTimerRef.current) {
      clearTimeout(hidePopoverTimerRef.current);
      hidePopoverTimerRef.current = null;
    }
  }, []);

  const scheduleHidePopover = useCallback(() => {
    clearHidePopoverTimer();
    hidePopoverTimerRef.current = setTimeout(() => {
      setActivePopover((prev) => (prev && !prev.pinned ? null : prev));
    }, 120);
  }, [clearHidePopoverTimer]);

  const openMetricPopover = useCallback(
    (
      e: React.MouseEvent<HTMLElement>,
      student: RankedStudentEntry,
      metric: MetricKey,
      rowKey: string,
      pin: boolean
    ) => {
      clearHidePopoverTimer();
      const rect = e.currentTarget.getBoundingClientRect();
      const anchorRect = {
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };

      setActivePopover((prev) => {
        if (pin && prev?.pinned && prev.rowKey === rowKey && prev.metric === metric) {
          return null;
        }
        if (!pin && prev?.pinned && (prev.rowKey !== rowKey || prev.metric !== metric)) {
          return prev;
        }
        return {
          student,
          metric,
          anchorRect,
          pinned: pin || Boolean(prev?.pinned && prev.rowKey === rowKey && prev.metric === metric),
          rowKey,
        };
      });
    },
    [clearHidePopoverTimer]
  );

  // Dismiss comparison popover on scroll, resize, Escape, or outside click
  useEffect(() => {
    if (!activePopover) return;

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setActivePopover(null);
    };
    const handleScrollOrResize = () => {
      setActivePopover(null);
    };
    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (popoverCardRef.current?.contains(target)) return;
      if (target?.closest('[data-lb-metric-cell="true"]')) return;
      setActivePopover(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', handleScrollOrResize);
    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [activePopover]);

  useEffect(() => {
    return () => clearHidePopoverTimer();
  }, [clearHidePopoverTimer]);

  const isCellActive = (rowKey: string, metric: MetricKey) =>
    activePopover?.rowKey === rowKey && activePopover?.metric === metric;

  const renderMetricCell = (
    student: RankedStudentEntry,
    metric: MetricKey,
    rowKey: string,
    displayValue: string,
    accentHex: string
  ) => {
    const active = isCellActive(rowKey, metric);
    return (
      <td
        data-lb-metric-cell="true"
        onMouseEnter={(e) => openMetricPopover(e, student, metric, rowKey, false)}
        onMouseLeave={scheduleHidePopover}
        onClick={(e) => openMetricPopover(e, student, metric, rowKey, true)}
        className={`py-3.5 px-4 text-center font-mono tabular-nums cursor-pointer select-none transition-colors relative ${
          active
            ? isLight
              ? 'bg-[#EEF2FF] text-[#1E3A8A]'
              : 'bg-[#1B263B] text-[#F0F3F4]'
            : metric === 'total'
            ? 'font-bold text-[#2563EB]'
            : 'text-[#475569]'
        }`}
        style={
          active
            ? {
                boxShadow: `inset 0 0 0 1.5px ${accentHex}`,
              }
            : undefined
        }
      >
        <span
          className={`underline underline-offset-4 ${
            active
              ? 'font-semibold decoration-solid'
              : metric === 'total'
              ? 'decoration-dotted decoration-[#93C5FD]'
              : 'decoration-dotted decoration-[#CBD5E1]'
          }`}
          style={active ? { color: isLight ? '#1D4ED8' : accentHex } : undefined}
        >
          {displayValue}
        </span>
      </td>
    );
  };

  const renderComparisonPopover = () => {
    if (!activePopover || typeof document === 'undefined') return null;

    const { student, metric, anchorRect } = activePopover;
    const isSelf = Boolean(
      currentUser &&
        (currentUser.id === student.studentId ||
          ((currentUser as any).rollNo && (currentUser as any).rollNo === student.rollNo))
    );
    const shortLabel = isSelf ? 'You' : student.name.split(/\s+/)[0] || 'Student';
    const totalStudents = Math.max(1, rankedPool.length);

    let title = 'Speed';
    let maxPts = 40;
    let score = student.speedPts;
    let studentRaw = student.avgWpm;
    let topRaw = comparisonBenchmarks.maxAvgWpm;
    let topHolder = comparisonBenchmarks.topSpeed;
    let metricRank = comparisonBenchmarks.speedRanks.get(student.studentId) || student.rank;
    let studentValueLabel = `${student.avgWpm} WPM`;
    let topValueLabel = `${comparisonBenchmarks.maxAvgWpm} WPM`;
    let topBarLabel = "Top Performer's Speed";
    let accent = '#6366F1';
    let badgeBg = isLight ? 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]' : 'bg-[#312E81]/60 text-[#C7D2FE] border-[#6366F1]/50';
    let iconBg = isLight ? 'bg-[#EEF2FF] text-[#4F46E5]' : 'bg-[#312E81]/70 text-[#A5B4FC]';
    let ringColor = '#6366F1';
    let IconComp = Zap;
    let formulaText = '';

    const rawRatioPct =
      topRaw > 0 ? Math.min(100, (studentRaw / topRaw) * 100) : 0;

    if (metric === 'speed') {
      const denom = Math.max(1, comparisonBenchmarks.maxAvgWpm);
      formulaText = `${student.avgWpm} / ${denom} × 40 = ${student.speedPts.toFixed(2)} → ${rawRatioPct.toFixed(2)}%`;
    } else if (metric === 'accuracy') {
      title = 'Accuracy';
      maxPts = 30;
      score = student.accuracyPts;
      studentRaw = student.avgAccuracy;
      topRaw = comparisonBenchmarks.maxAvgAccuracy;
      topHolder = comparisonBenchmarks.topAccuracy;
      metricRank = comparisonBenchmarks.accuracyRanks.get(student.studentId) || student.rank;
      studentValueLabel = `${student.avgAccuracy}%`;
      topValueLabel = `${comparisonBenchmarks.maxAvgAccuracy}%`;
      topBarLabel = "Top Performer's Accuracy";
      accent = '#39C0FA';
      ringColor = '#39C0FA';
      badgeBg = isLight ? 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]' : 'bg-[#0C4A6E]/60 text-[#BAE6FD] border-[#39C0FA]/50';
      iconBg = isLight ? 'bg-[#E0F2FE] text-[#0284C7]' : 'bg-[#0C4A6E]/70 text-[#7DD3FC]';
      IconComp = CheckCircle2;
      const accPct = topRaw > 0 ? Math.min(100, (studentRaw / topRaw) * 100) : 0;
      formulaText = `${student.avgAccuracy} / 100 × 30 = ${student.accuracyPts.toFixed(2)} → ${accPct.toFixed(2)}%`;
    } else if (metric === 'tests') {
      title = 'Tests';
      maxPts = 30;
      score = student.testsPts;
      studentRaw = student.testsTaken;
      topRaw = comparisonBenchmarks.maxTests;
      topHolder = comparisonBenchmarks.topTests;
      metricRank = comparisonBenchmarks.testsRanks.get(student.studentId) || student.rank;
      studentValueLabel = `${student.testsTaken}`;
      topValueLabel = `${comparisonBenchmarks.maxTests}`;
      topBarLabel = "Top Performer's Tests";
      accent = '#3EB75E';
      ringColor = '#3EB75E';
      badgeBg = isLight ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]' : 'bg-[#14532D]/60 text-[#BBF7D0] border-[#3EB75E]/50';
      iconBg = isLight ? 'bg-[#DCFCE7] text-[#16A34A]' : 'bg-[#14532D]/70 text-[#86EFAC]';
      IconComp = Layers;
      const denom = Math.max(1, comparisonBenchmarks.maxTests);
      const tPct = topRaw > 0 ? Math.min(100, (studentRaw / topRaw) * 100) : 0;
      formulaText = `${student.testsTaken} / ${denom} × 30 = ${student.testsPts.toFixed(2)} → ${tPct.toFixed(2)}%`;
    } else {
      title = 'Overall Score';
      maxPts = 100;
      score = student.totalPts;
      studentRaw = student.totalPts;
      topRaw = comparisonBenchmarks.maxTotalPts;
      topHolder = comparisonBenchmarks.topOverall;
      metricRank = student.rank;
      studentValueLabel = `${student.totalPts.toFixed(2)}`;
      topValueLabel = `${comparisonBenchmarks.maxTotalPts.toFixed(2)}`;
      topBarLabel = "Top Performer's Score";
      accent = '#39C0FA';
      ringColor = '#39C0FA';
      badgeBg = isLight ? 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]' : 'bg-[#03519B]/60 text-[#BAE6FD] border-[#39C0FA]/50';
      iconBg = isLight ? 'bg-[#DBEAFE] text-[#2563EB]' : 'bg-[#03519B]/70 text-[#7DD3FC]';
      IconComp = Trophy;
      const totPct = topRaw > 0 ? Math.min(100, (studentRaw / topRaw) * 100) : 0;
      formulaText = `${student.speedPts.toFixed(1)} + ${student.accuracyPts.toFixed(1)} + ${student.testsPts.toFixed(1)} = ${student.totalPts.toFixed(2)} → ${totPct.toFixed(2)}%`;
    }

    const pctOfTop = topRaw > 0 ? Math.min(100, (studentRaw / topRaw) * 100) : 0;
    const isTopSelf = topHolder?.studentId === student.studentId && topRaw > 0;
    const gapRaw = Math.max(0, Number((topRaw - studentRaw).toFixed(metric === 'total' ? 2 : 0)));

    // SVG Circular Progress Ring geometry
    const ringSize = 84;
    const strokeWidth = 8;
    const radius = (ringSize - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - pctOfTop / 100);

    // Viewport-aware positioning (centered above cell, flips below if near top)
    const popoverWidth = Math.min(352, window.innerWidth - 24);
    const estimatedHeight = 290;
    const cellCenterX = anchorRect.left + anchorRect.width / 2;
    const placeBelow = anchorRect.top < estimatedHeight + 16;
    const rawLeft = cellCenterX - popoverWidth / 2;
    const left = Math.max(12, Math.min(window.innerWidth - popoverWidth - 12, rawLeft));
    const arrowLeft = Math.max(20, Math.min(popoverWidth - 20, cellCenterX - left));

    const style: React.CSSProperties = placeBelow
      ? {
          position: 'fixed',
          top: anchorRect.bottom + 10,
          left,
          width: popoverWidth,
          zIndex: 90,
        }
      : {
          position: 'fixed',
          bottom: window.innerHeight - anchorRect.top + 10,
          left,
          width: popoverWidth,
          zIndex: 90,
        };

    const topNameDisplay = topHolder ? topHolder.name : '—';

    return createPortal(
      <div
        ref={popoverCardRef}
        role="dialog"
        aria-label={`${title} comparison for ${student.name}`}
        onMouseEnter={clearHidePopoverTimer}
        onMouseLeave={scheduleHidePopover}
        style={{
          ...style,
          borderColor: isLight ? `${accent}88` : `${accent}AA`,
        }}
        className={`rounded-2xl border overflow-visible animate-in fade-in duration-150 ${
          isLight
            ? 'bg-white text-[#0F172A] shadow-[0_20px_50px_rgba(15,23,42,0.18)]'
            : 'bg-[#171E2E] text-[#F0F3F4] shadow-[0_20px_50px_rgba(0,0,0,0.72)]'
        }`}
      >
        <div className="rounded-2xl overflow-hidden">
          {/* Header */}
          <div className="px-4 pt-3.5 pb-2.5 flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
                <IconComp className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold leading-tight flex items-center gap-1.5">
                  <span>{title}</span>
                  <span
                    className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${
                      isLight ? 'bg-[#F1F5F9] text-[#334155]' : 'bg-[#252F45] text-[#CBD5E1]'
                    }`}
                  >
                    #{metricRank} / {totalStudents}
                  </span>
                </div>
                <div
                  className={`text-[11px] font-medium uppercase tracking-wide truncate mt-0.5 ${
                    isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'
                  }`}
                >
                  {student.name}
                  {student.rank !== metricRank ? ` · Overall #${student.rank}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full border text-xs font-mono font-bold tabular-nums whitespace-nowrap ${badgeBg}`}
              >
                {score.toFixed(2)} <span className="opacity-70 font-normal">/ {maxPts}</span>
              </span>
              {activePopover.pinned && (
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  aria-label="Close comparison card"
                  className={`p-1 rounded-lg transition-colors cursor-pointer ${
                    isLight ? 'text-[#64748B] hover:bg-[#F1F5F9]' : 'text-[#94A3B8] hover:bg-[#252F45]'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Date Range */}
          <div
            className={`px-4 pb-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium ${
              isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'
            }`}
          >
            <Calendar className="w-3 h-3 opacity-80" />
            <span className="font-mono tabular-nums">
              {formatDisplayDate(fromDate)} to {formatDisplayDate(toDate)}
            </span>
          </div>

          {/* Comparison Inner Panel */}
          <div className="px-3.5 pb-3">
            <div
              className={`rounded-xl border p-3.5 flex items-center gap-4 ${
                isLight
                  ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                  : 'bg-[#0F1523] border-[#263047]'
              }`}
            >
              {/* Circular Donut Ring */}
              <div className="relative shrink-0" style={{ width: ringSize, height: ringSize }}>
                <svg width={ringSize} height={ringSize} className="-rotate-90">
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={radius}
                    fill="none"
                    stroke={isLight ? '#E2E8F0' : '#252F45'}
                    strokeWidth={strokeWidth}
                  />
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={radius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span
                    className={`text-[13px] font-bold font-mono tabular-nums leading-none ${
                      isLight ? 'text-[#0F172A]' : 'text-[#F0F3F4]'
                    }`}
                  >
                    {pctOfTop.toFixed(1)}%
                  </span>
                  <span
                    className={`text-[8px] font-semibold uppercase tracking-wider mt-1 leading-none ${
                      isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'
                    }`}
                  >
                    OF TOP
                  </span>
                </div>
              </div>

              {/* Horizontal Comparison Bars */}
              <div className="flex-1 min-w-0 space-y-3">
                <div>
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                    <span
                      className={`font-medium truncate ${
                        isLight ? 'text-[#334155]' : 'text-[#E2E8F0]'
                      }`}
                    >
                      {shortLabel}
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        isLight ? 'text-[#0F172A]' : 'text-white'
                      }`}
                    >
                      {studentValueLabel}
                    </span>
                  </div>
                  <div
                    className={`w-full h-2 rounded-full overflow-hidden ${
                      isLight ? 'bg-[#E2E8F0]' : 'bg-[#252F45]'
                    }`}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(studentRaw > 0 ? 4 : 0, pctOfTop)}%`,
                        backgroundColor: ringColor,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                    <span
                      className={`font-medium leading-tight ${
                        isLight ? 'text-[#475569]' : 'text-[#CBD5E1]'
                      }`}
                    >
                      {topBarLabel}
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        isLight ? 'text-[#0F172A]' : 'text-white'
                      }`}
                    >
                      {topValueLabel}
                    </span>
                  </div>
                  <div
                    className={`w-full h-2 rounded-full overflow-hidden ${
                      isLight ? 'bg-[#E2E8F0]' : 'bg-[#252F45]'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-[#F47025]"
                      style={{ width: topRaw > 0 ? '100%' : '0%' }}
                    />
                  </div>
                </div>

                <div
                  className={`text-[10px] leading-snug truncate ${
                    isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'
                  }`}
                  title={topNameDisplay}
                >
                  {isTopSelf ? (
                    <span className="text-[#3EB75E] font-semibold">
                      #1 top performer in {title.toLowerCase()}
                    </span>
                  ) : topHolder ? (
                    <>
                      <span>Top: {topNameDisplay}</span>
                      {gapRaw > 0 && (
                        <span className="text-[#F47025] font-mono tabular-nums">
                          {' '}
                          (−{gapRaw}
                          {metric === 'speed'
                            ? ' WPM'
                            : metric === 'accuracy'
                            ? '%'
                            : metric === 'tests'
                            ? ''
                            : ' pts'}
                          )
                        </span>
                      )}
                    </>
                  ) : (
                    <span>No benchmark data yet</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Formula Footer */}
          <div
            className={`px-4 py-2.5 border-t flex items-center justify-between gap-2 text-[11px] ${
              isLight
                ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                : 'bg-[#121826] border-[#263047]'
            }`}
          >
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                isLight ? 'text-[#64748B]' : 'text-[#808080]'
              }`}
            >
              FORMULA
            </span>
            <span
              className={`font-mono tabular-nums truncate ${
                isLight ? 'text-[#334155]' : 'text-[#93C5FD]'
              }`}
              title={formulaText}
            >
              {formulaText}
            </span>
          </div>
        </div>

        {/* Caret Arrow pointing straight at the active cell */}
        <span
          aria-hidden="true"
          className="absolute w-3 h-3 rotate-45 pointer-events-none"
          style={{
            left: arrowLeft - 6,
            ...(placeBelow
              ? {
                  top: -6,
                  backgroundColor: isLight ? '#FFFFFF' : '#171E2E',
                  borderLeft: `1px solid ${isLight ? `${accent}88` : `${accent}AA`}`,
                  borderTop: `1px solid ${isLight ? `${accent}88` : `${accent}AA`}`,
                }
              : {
                  bottom: -6,
                  backgroundColor: isLight ? '#F8FAFC' : '#121826',
                  borderRight: `1px solid ${isLight ? `${accent}88` : `${accent}AA`}`,
                  borderBottom: `1px solid ${isLight ? `${accent}88` : `${accent}AA`}`,
                }),
          }}
        />
      </div>,
      document.body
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
                Overall Website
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
                  {renderMetricCell(
                    currentStudentEntry,
                    'speed',
                    'pinned',
                    currentStudentEntry.speedPts.toFixed(2),
                    '#6366F1'
                  )}
                  {renderMetricCell(
                    currentStudentEntry,
                    'accuracy',
                    'pinned',
                    currentStudentEntry.accuracyPts.toFixed(2),
                    '#39C0FA'
                  )}
                  {renderMetricCell(
                    currentStudentEntry,
                    'tests',
                    'pinned',
                    currentStudentEntry.testsPts.toFixed(2),
                    '#3EB75E'
                  )}
                  {renderMetricCell(
                    currentStudentEntry,
                    'total',
                    'pinned',
                    currentStudentEntry.totalPts.toFixed(2),
                    '#39C0FA'
                  )}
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
                    {renderMetricCell(
                      student,
                      'speed',
                      student.studentId,
                      student.speedPts.toFixed(2),
                      '#6366F1'
                    )}
                    {renderMetricCell(
                      student,
                      'accuracy',
                      student.studentId,
                      student.accuracyPts.toFixed(2),
                      '#39C0FA'
                    )}
                    {renderMetricCell(
                      student,
                      'tests',
                      student.studentId,
                      student.testsPts.toFixed(2),
                      '#3EB75E'
                    )}
                    {renderMetricCell(
                      student,
                      'total',
                      student.studentId,
                      student.totalPts.toFixed(2),
                      '#39C0FA'
                    )}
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

      {/* Relative Performance Comparison Popover */}
      {renderComparisonPopover()}
    </div>
  );
};
