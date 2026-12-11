import React from 'react';
import { Hammer, ArrowLeft, Home, Lock, Power } from 'lucide-react';

interface ModuleUnderDevelopmentProps {
  moduleName: string;
  customMessage?: string;
  onBackToArena: () => void;
  onGoToDashboard?: () => void;
  isAdmin?: boolean;
  onAdminEnable?: () => void;
}

export const ModuleUnderDevelopment: React.FC<ModuleUnderDevelopmentProps> = ({
  moduleName,
  customMessage,
  onBackToArena,
  onGoToDashboard,
  isAdmin,
  onAdminEnable
}) => {
  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300">
      <div className="max-w-xl w-full bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-10 text-center relative overflow-hidden">
        {/* Status Badge */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FF8F3C]/15 border border-[#FF8F3C]/30 text-[#FF8F3C] text-xs font-medium mb-6">
          <Hammer className="w-3.5 h-3.5 text-[#FF8F3C]" />
          <span>Paused</span>
        </div>

        {/* Central Icon Illustration */}
        <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-[#101214] border border-[#282F3A] flex items-center justify-center text-[#FF8F3C]">
          <Lock className="w-8 h-8 text-[#FF8F3C]" />
        </div>

        {/* Title */}
        <h2 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4] tracking-tight mb-3">
          {moduleName} <span className="text-[#FF8F3C]">is Paused</span>
        </h2>

        {/* Message */}
        <p className="text-sm text-[#BABABA] leading-relaxed mb-8 font-sans max-w-md mx-auto">
          {customMessage ||
            `This module is currently paused by the administration. Please continue with your typing practice and scheduled assessments.`}
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={onBackToArena}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Practice Arena</span>
          </button>

          {onGoToDashboard && (
            <button
              onClick={onGoToDashboard}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#22272E] hover:bg-[#282F3A] text-[#F0F3F4] font-semibold text-xs flex items-center justify-center gap-2 border border-[#282F3A] transition-colors cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Student Dashboard</span>
            </button>
          )}

          {isAdmin && onAdminEnable && (
            <button
              onClick={onAdminEnable}
              className="w-full sm:w-auto px-4 py-3 rounded-xl bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Power className="w-4 h-4" />
              <span>Admin: Re-enable Module</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

