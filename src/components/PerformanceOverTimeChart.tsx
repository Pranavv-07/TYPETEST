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

interface PerformanceOverTimeChartProps {
  submissions: TestSubmission[];
  className?: string;
}

export const PerformanceOverTimeChart: React.FC<PerformanceOverTimeChartProps> = ({
  submissions,
  className = ''
}) => {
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
        <div className="bg-slate-950/95 border border-slate-700/80 rounded-xl p-3.5 shadow-2xl backdrop-blur font-mono text-xs space-y-2 z-50">
          <div className="border-b border-slate-800 pb-1.5 flex items-center justify-between gap-3">
            <span className="font-bold text-slate-200">{data.testTitle || 'Assessment'}</span>
            <span className="text-[10px] text-slate-400">{data.dateLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-slate-300">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Net Speed:</span>
              <strong className="text-emerald-300 font-bold">{data.netWpm} WPM</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>Accuracy:</span>
              <strong className="text-amber-300 font-bold">{data.accuracy}%</strong>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
              <span>Raw: {data.rawWpm} WPM</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
              <span>Errors: {data.errors}</span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className={`bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-xl space-y-5 ${className}`}>
      {/* Header and controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-bold text-slate-100">Performance Over Time</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Recharts Telemetry
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Historical progression of Net WPM speed velocity and accuracy metrics
          </p>
        </div>

        {/* Filter buttons */}
        <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 self-start sm:self-auto">
          <button
            onClick={() => setFilterRange('all')}
            className={`px-3 py-1 text-xs font-mono rounded-lg transition-all ${
              filterRange === 'all'
                ? 'bg-slate-800 text-emerald-300 font-bold border border-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All History
          </button>
          <button
            onClick={() => setFilterRange('10')}
            className={`px-3 py-1 text-xs font-mono rounded-lg transition-all ${
              filterRange === '10'
                ? 'bg-slate-800 text-emerald-300 font-bold border border-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Last 10
          </button>
          <button
            onClick={() => setFilterRange('5')}
            className={`px-3 py-1 text-xs font-mono rounded-lg transition-all ${
              filterRange === '5'
                ? 'bg-slate-800 text-emerald-300 font-bold border border-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Last 5
          </button>
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
        <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl">
          <span className="text-[10px] text-slate-500 block uppercase">Peak Verified</span>
          <span className="text-xl font-bold text-emerald-400">{stats.peakWpm} <span className="text-xs font-normal text-slate-500">WPM</span></span>
        </div>
        <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl">
          <span className="text-[10px] text-slate-500 block uppercase">Average Speed</span>
          <span className="text-xl font-bold text-slate-200">{stats.avgWpm} <span className="text-xs font-normal text-slate-500">WPM</span></span>
        </div>
        <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl">
          <span className="text-[10px] text-slate-500 block uppercase">Avg Accuracy</span>
          <span className="text-xl font-bold text-emerald-400">{stats.avgAccuracy}%</span>
        </div>
        <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl">
          <span className="text-[10px] text-slate-500 block uppercase">Speed Progress</span>
          <span className={`text-xl font-bold ${stats.progressDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {stats.progressDiff >= 0 ? `+${stats.progressDiff}` : stats.progressDiff} <span className="text-xs font-normal text-slate-500">WPM</span>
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
                  <stop offset="5%" stopColor="#b9f36b" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#b9f36b" stopOpacity={0.1} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#22272b" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                stroke="#78838a"
                tick={{ fill: '#a0a8ae', fontSize: 11, fontFamily: 'monospace' }}
                tickLine={false}
              />
              {/* Left Y Axis: WPM */}
              <YAxis
                yAxisId="left"
                stroke="#b9f36b"
                tick={{ fill: '#b9f36b', fontSize: 11, fontFamily: 'monospace' }}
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
                stroke="#f2b84b"
                tick={{ fill: '#f7d58a', fontSize: 11, fontFamily: 'monospace' }}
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
                stroke="#b9f36b"
                strokeWidth={3}
                dot={{ r: 4, fill: '#b9f36b', stroke: '#191d20', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: '#d2f89b', stroke: '#191d20', strokeWidth: 2 }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="accuracy"
                name="Accuracy (%)"
                stroke="#f2b84b"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: '#f2b84b', stroke: '#191d20', strokeWidth: 1.5 }}
                activeDot={{ r: 5, fill: '#f7d58a' }}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 border border-dashed border-slate-800 rounded-2xl bg-slate-950/40">
            <Activity className="w-8 h-8 text-slate-600 mb-2 animate-pulse" />
            <h4 className="text-sm font-semibold text-slate-300">No Assessment Runs Recorded Yet</h4>
            <p className="text-xs text-slate-500 max-w-sm mt-1">
              Complete practice arena tests or trainer assessments to plot your WPM and accuracy progression over time.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
