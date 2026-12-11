import React, { useState, useMemo } from 'react';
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
import { TestSubmission } from '../types';
import { TrendingUp, Target, Activity, Award, Filter, Calendar } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface PerformanceOverTimeChartProps {
  submissions: TestSubmission[];
  className?: string;
}

export const PerformanceOverTimeChart: React.FC<PerformanceOverTimeChartProps> = ({
  submissions,
  className = ''
}) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const [filterRange, setFilterRange] = useState<'all' | '10' | '5'>('all');

  // Sort chronologically (oldest to newest) for a proper time-series curve
  const chartData = useMemo(() => {
    const validSubs = (submissions || []).filter(Boolean);
    if (validSubs.length === 0) return [];

    const sorted = [...validSubs].sort((a, b) => {
      const timeA = new Date(a.timestamp || 0).getTime() || 0;
      const timeB = new Date(b.timestamp || 0).getTime() || 0;
      return timeA - timeB;
    });

    const sliced =
      filterRange === '5'
        ? sorted.slice(-5)
        : filterRange === '10'
        ? sorted.slice(-10)
        : sorted;

    return sliced.map((sub, index) => {
      const d = sub.timestamp ? new Date(sub.timestamp) : new Date();
      const safeDate = isNaN(d.getTime()) ? new Date() : d;
      const formattedDate = safeDate.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric'
      });
      const formattedTime = safeDate.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit'
      });

      const netWpm = Number(sub.netWpm) || 0;
      const rawWpm = Number(sub.rawWpm) || netWpm || 0;
      const accuracy = typeof sub.accuracy === 'number' && !isNaN(sub.accuracy) ? sub.accuracy : 100;

      return {
        id: sub.id || `sub-${index}`,
        attemptIndex: index + 1,
        dateLabel: `${formattedDate} ${formattedTime}`,
        shortLabel: `#${index + 1} (${formattedDate})`,
        netWpm,
        rawWpm,
        accuracy,
        errors: sub.errorCount ?? sub.errors ?? 0,
        testTitle: sub.testTitle || 'Typing Assessment',
        isPractice: sub.isPractice || false,
        timeTaken: sub.timeSpentSeconds || sub.timeTaken || 60
      };
    });
  }, [submissions, filterRange]);

  // Derived metrics
  const stats = useMemo(() => {
    if (chartData.length === 0) {
      return { peakWpm: 0, avgWpm: 0, avgAccuracy: 0, progressDiff: 0 };
    }
    const wpms = chartData.map(d => d.netWpm).filter(n => typeof n === 'number' && !isNaN(n));
    const accs = chartData.map(d => d.accuracy).filter(n => typeof n === 'number' && !isNaN(n));
    const peakWpm = wpms.length > 0 ? Math.max(0, ...wpms) : 0;
    const avgWpm = wpms.length > 0 ? Math.round(wpms.reduce((a, b) => a + b, 0) / wpms.length) : 0;
    const avgAccuracy = accs.length > 0 ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : 100;

    const firstWpm = chartData[0]?.netWpm || 0;
    const latestWpm = chartData[chartData.length - 1]?.netWpm || 0;
    const progressDiff = latestWpm - firstWpm;

    return { peakWpm, avgWpm, avgAccuracy, progressDiff };
  }, [chartData]);

  // Custom Recharts Tooltip
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length && payload[0]?.payload) {
      const data = payload[0].payload;
      return (
        <div className="bg-[#111822] border border-[#282F3A] rounded-xl p-3.5 font-mono text-xs space-y-2 z-50">
          <div className="border-b border-[#282F3A] pb-1.5 flex items-center justify-between gap-3">
            <span className="font-semibold text-[#F0F3F4]">{data.testTitle || 'Assessment'}</span>
            <span className="text-xs text-[#BABABA]">{data.dateLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[#BABABA]">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#39C0FA]" />
              <span>Net Speed:</span>
              <strong className="text-[#39C0FA] font-semibold">{data.netWpm} WPM</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#F47025]" />
              <span>Accuracy:</span>
              <strong className="text-[#F47025] font-semibold">{data.accuracy}%</strong>
            </div>
            <div className="flex items-center gap-1.5 text-[#808080] text-xs">
              <span>Raw: {data.rawWpm} WPM</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#808080] text-xs">
              <span>Errors: {data.errors}</span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className={`bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-7 space-y-5 ${className}`}>
      {/* Header and controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#282F3A] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#39C0FA]" />
            <h2 className="text-lg font-semibold text-[#F0F3F4]">Performance Over Time</h2>
          </div>
          <p className="text-xs text-[#BABABA] mt-1">
            Historical progression of Net WPM speed velocity and accuracy metrics
          </p>
        </div>

        {/* Filter buttons */}
        <div className="flex items-center gap-1.5 bg-[#111822] p-1 rounded-xl border border-[#282F3A] self-start sm:self-auto">
          <button
            onClick={() => setFilterRange('all')}
            className={`px-3 py-1 text-xs font-mono rounded-lg transition-all cursor-pointer ${
              filterRange === 'all'
                ? 'bg-[#03519B] text-white font-semibold'
                : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            All History
          </button>
          <button
            onClick={() => setFilterRange('10')}
            className={`px-3 py-1 text-xs font-mono rounded-lg transition-all cursor-pointer ${
              filterRange === '10'
                ? 'bg-[#03519B] text-white font-semibold'
                : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            Last 10
          </button>
          <button
            onClick={() => setFilterRange('5')}
            className={`px-3 py-1 text-xs font-mono rounded-lg transition-all cursor-pointer ${
              filterRange === '5'
                ? 'bg-[#03519B] text-white font-semibold'
                : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            Last 5
          </button>
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
        <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-xl">
          <span className="text-xs font-medium text-[#808080] block">Peak verified</span>
          <span className="text-xl font-semibold text-[#39C0FA]">{stats.peakWpm} <span className="text-xs font-normal text-[#808080]">WPM</span></span>
        </div>
        <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-xl">
          <span className="text-xs font-medium text-[#808080] block">Average speed</span>
          <span className="text-xl font-semibold text-[#F0F3F4]">{stats.avgWpm} <span className="text-xs font-normal text-[#808080]">WPM</span></span>
        </div>
        <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-xl">
          <span className="text-xs font-medium text-[#808080] block">Avg accuracy</span>
          <span className="text-xl font-semibold text-[#F47025]">{stats.avgAccuracy}%</span>
        </div>
        <div className="p-3 bg-[#111822] border border-[#282F3A] rounded-xl">
          <span className="text-xs font-medium text-[#808080] block">Speed progress</span>
          <span className={`text-xl font-semibold ${stats.progressDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {stats.progressDiff >= 0 ? `+${stats.progressDiff}` : stats.progressDiff} <span className="text-xs font-normal text-[#808080]">WPM</span>
          </span>
        </div>
      </div>

      {/* Recharts Line Chart Container */}
      <div className="h-64 sm:h-72 w-full pt-2">
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 15, left: -10, bottom: 5 }}>
              <defs>
                <linearGradient id="wpmColor" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#39C0FA" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#39C0FA" stopOpacity={0.1} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={isLight ? '#E2E8F0' : '#282F3A'} vertical={false} />
              <XAxis
                dataKey="shortLabel"
                stroke={isLight ? '#64748B' : '#808080'}
                tick={{ fill: isLight ? '#475569' : '#BABABA', fontSize: 11, fontFamily: 'monospace' }}
                tickLine={false}
              />
              {/* Left Y Axis: WPM */}
              <YAxis
                yAxisId="left"
                stroke={isLight ? '#03519B' : '#39C0FA'}
                tick={{ fill: isLight ? '#03519B' : '#39C0FA', fontSize: 11, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={false}
                domain={[0, (dataMax: number) => {
                  const safeMax = isFinite(dataMax) && dataMax > 0 ? dataMax : 80;
                  return Math.max(80, Math.ceil(safeMax * 1.15));
                }]}
              />
              {/* Right Y Axis: Accuracy (%) */}
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="#F47025"
                tick={{ fill: isLight ? '#EA580C' : '#FF8F3C', fontSize: 11, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={false}
                domain={[60, 100]}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                wrapperStyle={{ paddingBottom: '10px', fontSize: '11px', fontFamily: 'monospace' }}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="netWpm"
                name="Net Speed (WPM)"
                stroke={isLight ? '#03519B' : '#39C0FA'}
                strokeWidth={3}
                dot={{ r: 4, fill: isLight ? '#03519B' : '#39C0FA', stroke: isLight ? '#FFFFFF' : '#1C242F', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: isLight ? '#0464BC' : '#7AD6FC', stroke: isLight ? '#FFFFFF' : '#1C242F', strokeWidth: 2 }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="accuracy"
                name="Accuracy (%)"
                stroke="#F47025"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: '#F47025', stroke: isLight ? '#FFFFFF' : '#1C242F', strokeWidth: 1.5 }}
                activeDot={{ r: 5, fill: '#FF8F3C' }}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#282F3A] rounded-2xl bg-[#111822]">
            <Activity className="w-8 h-8 text-[#808080] mb-2 animate-pulse" />
            <h4 className="text-sm font-semibold text-[#F0F3F4]">No Assessment Runs Recorded Yet</h4>
            <p className="text-xs text-[#808080] max-w-sm mt-1">
              Complete practice arena tests or trainer assessments to plot your WPM and accuracy progression over time.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
