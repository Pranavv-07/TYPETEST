import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { TypingTest } from '../types';
import {
  X,
  Share2,
  Trophy,
  Check,
  Calendar,
  Clock,
  Target,
  ArrowUpDown,
  ExternalLink,
  Award
} from 'lucide-react';
import { StudentAvatar } from './StudentAvatar';

interface LeaderboardModalProps {
  test: TypingTest;
  isOpen: boolean;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ test, isOpen, onClose }) => {
  const { submissions, students, currentUser } = useApp();
  const [copied, setCopied] = useState(false);
  const [sortBy, setSortBy] = useState<'rank' | 'rollNo' | 'name' | 'wpm'>('rank');
  const [sortAsc, setSortAsc] = useState(false);

  if (!isOpen) return null;

  // Filter submissions for this test (excluding disqualified runs)
  const testSubmissions = submissions.filter(
    s => s.testId === test.id && s.status !== 'disqualified'
  );

  // Compile leaderboard list
  const rankedData = testSubmissions
    .map(sub => ({
      id: sub.id,
      studentId: sub.studentId,
      rollNo: sub.rollNo,
      name: sub.studentName,
      wpm: sub.netWpm,
      rawWpm: sub.rawWpm,
      accuracy: sub.accuracy,
      timeTaken: sub.timeTaken,
      timestamp: sub.timestamp,
      passed: sub.passed
    }))
    .sort((a, b) => b.wpm - a.wpm || b.accuracy - a.accuracy)
    .map((item, index) => ({
      ...item,
      rank: index + 1
    }));

  // Sort according to active selection
  const sortedData = [...rankedData].sort((a, b) => {
    if (sortBy === 'rank') {
      return sortAsc ? a.rank - b.rank : b.rank - a.rank;
    }
    if (sortBy === 'wpm') {
      return sortAsc ? a.wpm - b.wpm : b.wpm - a.wpm;
    }
    if (sortBy === 'rollNo') {
      return sortAsc
        ? a.rollNo.localeCompare(b.rollNo)
        : b.rollNo.localeCompare(a.rollNo);
    }
    if (sortBy === 'name') {
      return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
    }
    return 0;
  });

  const handleCopyLink = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?leaderboard=${test.id}`;
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSortToggle = (col: 'rank' | 'rollNo' | 'name' | 'wpm') => {
    if (sortBy === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(col);
      setSortAsc(col === 'rollNo' || col === 'name');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-[#1C242F] border border-[#282F3A] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Strip */}
        <div className="p-6 border-b border-[#282F3A] bg-[#111822] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#BABABA] font-medium">
              {rankedData.length} candidates submitted
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4] mt-1 flex items-center gap-2">
              <Trophy className="w-6 h-6 text-[#F8B81F]" />
              <span>{test.title}</span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyLink}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                copied
                  ? 'bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/40'
                  : 'bg-[#1C242F] text-[#F0F3F4] hover:bg-[#22272E] border border-[#282F3A]'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied!' : 'Share Leaderboard'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top Points / Benchmark Badges */}
        <div className="px-6 py-3 bg-[#111822] border-b border-[#282F3A] flex flex-wrap items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-1.5 text-[#BABABA]">
            <Calendar className="w-4 h-4 text-[#808080]" />
            <span className="font-semibold">Duration:</span>
            <span className="text-[#F0F3F4]">{test.timeLimit}s limit</span>
          </div>

          <div className="text-[#282F3A]">•</div>

          <div className="flex items-center gap-1.5 text-[#F47025]">
            <Target className="w-4 h-4" />
            <span className="font-semibold">Target Accuracy:</span>
            <span className="text-[#F0F3F4]">Min {test.minAccuracy}%</span>
          </div>

          <div className="text-[#282F3A]">•</div>

          <div className="flex items-center gap-1.5 text-[#39C0FA]">
            <Award className="w-4 h-4" />
            <span className="font-semibold">Top Speed:</span>
            <span className="text-[#F0F3F4] font-bold">
              {rankedData.length > 0 ? `${rankedData[0].wpm} WPM` : 'No attempts yet'}
            </span>
          </div>
        </div>

        {/* Table Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {rankedData.length === 0 ? (
            <div className="py-16 text-center text-[#808080] space-y-2">
              <Trophy className="w-12 h-12 mx-auto text-[#282F3A] stroke-[1.5]" />
              <p className="text-base font-semibold text-[#BABABA]">No submissions recorded yet</p>
              <p className="text-xs text-[#808080]">
                Assigned candidates who complete this assessment will appear on this live leaderboard.
              </p>
            </div>
          ) : (
            <div className="border border-[#282F3A] rounded-2xl overflow-hidden bg-[#111822]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#282F3A] text-xs font-mono text-[#BABABA] bg-[#1C242F]">
                    <th
                      onClick={() => handleSortToggle('rank')}
                      className="py-3.5 px-4 font-semibold cursor-pointer hover:text-[#39C0FA] select-none w-16"
                    >
                      <div className="flex items-center gap-1">
                        <span>#</span>
                        <ArrowUpDown className="w-3 h-3 text-[#808080]" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSortToggle('rollNo')}
                      className="py-3.5 px-4 font-semibold cursor-pointer hover:text-[#39C0FA] select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>ROLL NO</span>
                        <ArrowUpDown className="w-3 h-3 text-[#808080]" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSortToggle('name')}
                      className="py-3.5 px-4 font-semibold cursor-pointer hover:text-[#39C0FA] select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>NAME</span>
                        <ArrowUpDown className="w-3 h-3 text-[#808080]" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSortToggle('wpm')}
                      className="py-3.5 px-4 font-semibold text-right cursor-pointer hover:text-[#39C0FA] select-none"
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#39C0FA]" />
                        <span>NET WPM</span>
                        <ArrowUpDown className="w-3 h-3 text-[#808080]" />
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A] text-sm">
                  {sortedData.map(row => {
                    const isCurrentUser =
                      currentUser?.role === 'student' &&
                      (currentUser.id === row.studentId || currentUser.rollNo === row.rollNo);

                    let rankBadgeClass =
                      'w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs bg-[#1C242F] border border-[#282F3A] text-[#BABABA]';
                    if (row.rank === 1) {
                      rankBadgeClass =
                        'w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs bg-[#F8B81F] text-[#101214]';
                    } else if (row.rank === 2) {
                      rankBadgeClass =
                        'w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs bg-[#F0F3F4] text-[#101214]';
                    } else if (row.rank === 3) {
                      rankBadgeClass =
                        'w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs bg-[#F47025] text-[#101214]';
                    }

                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          isCurrentUser
                            ? 'bg-[#03519B]/15 border-l-4 border-[#39C0FA]'
                            : 'hover:bg-[#22272E]'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className={rankBadgeClass}>{row.rank}</div>
                        </td>

                        <td className="py-3 px-4 font-mono font-medium text-[#39C0FA]">
                          {row.rollNo}
                        </td>

                        <td className="py-3 px-4 font-semibold text-[#F0F3F4]">
                          <div className="flex items-center gap-2.5">
                            <StudentAvatar rollNo={row.rollNo} name={row.name} size="sm" rounded="rounded-xl" />
                            <div className="flex items-center gap-2">
                              <span>{row.name}</span>
                              {isCurrentUser && (
                                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-[#03519B] text-white">
                                  You
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="font-mono font-semibold text-base text-[#39C0FA]">
                            {row.wpm.toFixed(2)}
                          </div>
                          <div className="text-xs font-mono text-[#BABABA]">
                            <span className="text-[#F47025]">{row.accuracy}% acc</span> • {row.rawWpm} raw
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="p-4 bg-[#111822] border-t border-[#282F3A] text-center text-xs text-[#808080] font-mono">
          <span>Official Assessment Leaderboard • TYPETEST Verified Rankings</span>
        </div>
      </div>
    </div>
  );
};
