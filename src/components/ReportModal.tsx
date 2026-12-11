import React from 'react';
import { TestReport } from '../types';
import { useApp } from '../context/AppContext';
import {
  X,
  Download,
  Printer,
  FileText,
  Trophy,
  CheckCircle2,
  Clock,
  Target,
  AlertCircle
} from 'lucide-react';
import { StudentAvatar } from './StudentAvatar';

interface ReportModalProps {
  report: TestReport | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({ report, isOpen, onClose }) => {
  const { downloadReportCSV } = useApp();

  if (!isOpen || !report) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85 animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl bg-[#1C242F] border border-[#282F3A] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-6 border-b border-[#282F3A] bg-[#111822] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#BABABA] font-medium">
              Generated {report.generatedAt}
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4] mt-1 flex items-center gap-2">
              <FileText className="w-6 h-6 text-[#39C0FA]" />
              <span>{report.testTitle}</span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => downloadReportCSV(report)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#03519B] hover:bg-[#0464BC] text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>

            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1C242F] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-6 bg-[#111822] border-b border-[#282F3A]">
          <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Total candidates</div>
            <div className="text-2xl font-semibold font-mono text-[#F0F3F4] mt-1">
              {report.totalCompleted} / {report.totalAssigned}
            </div>
            <div className="text-xs text-[#3EB75E] font-medium mt-0.5">
              {Math.round((report.totalCompleted / Math.max(report.totalAssigned, 1)) * 100)}% participation
            </div>
          </div>

          <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Average velocity</div>
            <div className="text-2xl font-semibold font-mono text-[#39C0FA] mt-1">
              {report.averageWpm} <span className="text-xs text-[#808080]">WPM</span>
            </div>
            <div className="text-xs text-[#808080] mt-0.5">Assigned class mean</div>
          </div>

          <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Average accuracy</div>
            <div className="text-2xl font-semibold font-mono text-[#F47025] mt-1">
              {report.averageAccuracy}%
            </div>
            <div className="text-xs text-[#808080] mt-0.5">Typing precision</div>
          </div>

          <div className="bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-2xl">
            <div className="text-xs font-medium text-[#BABABA]">Top speed peak</div>
            <div className="text-2xl font-semibold font-mono text-[#F8B81F] mt-1">
              {report.highestWpm} <span className="text-xs text-[#808080]">WPM</span>
            </div>
            <div className="text-xs text-[#808080] mt-0.5">Rank 1 highest score</div>
          </div>
        </div>

        {/* Detailed Results Table */}
        <div className="p-6 overflow-y-auto flex-1">
          <div className="border border-[#282F3A] rounded-2xl overflow-hidden bg-[#111822]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#282F3A] text-xs font-mono text-[#BABABA] bg-[#1C242F]">
                  <th className="py-3 px-4 w-12">#</th>
                  <th className="py-3 px-4">ROLL NO</th>
                  <th className="py-3 px-4">STUDENT NAME</th>
                  <th className="py-3 px-4">STATUS</th>
                  <th className="py-3 px-4 text-right">NET WPM</th>
                  <th className="py-3 px-4 text-right">ACCURACY</th>
                  <th className="py-3 px-4 text-right">TIME TAKEN</th>
                  <th className="py-3 px-4 text-right">COMPLETED AT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#282F3A] text-xs font-mono">
                {report.studentResults.map((res, idx) => (
                  <tr key={idx} className="hover:bg-[#22272E] transition-colors">
                    <td className="py-3 px-4 font-bold text-[#808080]">
                      {res.rank ? (
                        <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center ${
                          res.rank === 1
                            ? 'bg-[#F8B81F] text-[#101214]'
                            : 'bg-[#1C242F] border border-[#282F3A] text-[#BABABA]'
                        }`}>
                          {res.rank}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#39C0FA]">{res.rollNo}</td>
                    <td className="py-3 px-4 font-sans font-semibold text-[#F0F3F4]">
                      <div className="flex items-center gap-2.5">
                        <StudentAvatar rollNo={res.rollNo} name={res.studentName} size="xs" rounded="rounded-lg" />
                        <span>{res.studentName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {res.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-[#3EB75E] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Completed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#808080]">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Not Attempted</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-[#39C0FA] text-sm">
                      {res.wpm !== undefined ? res.wpm : '-'}
                    </td>
                    <td className="py-3 px-4 text-right text-[#F47025]">
                      {res.accuracy !== undefined ? `${res.accuracy}%` : '-'}
                    </td>
                    <td className="py-3 px-4 text-right text-[#BABABA]">
                      {res.timeTaken !== undefined ? `${res.timeTaken}s` : '-'}
                    </td>
                    <td className="py-3 px-4 text-right text-[#808080] text-xs">
                      {res.timestamp || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#111822] border-t border-[#282F3A] text-center text-xs text-[#808080] font-mono">
          <span>TYPETEST • Assessment & Performance Record</span>
        </div>
      </div>
    </div>
  );
};
