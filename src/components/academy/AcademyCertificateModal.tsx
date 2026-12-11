import React, { useRef, useState } from 'react';
import { StudentCertificate } from '../../types';
import {
  Award,
  Printer,
  Download,
  X,
  ShieldCheck,
  GraduationCap
} from 'lucide-react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { formatISTDate } from '../../utils/dateUtils';

interface AcademyCertificateModalProps {
  certificate: StudentCertificate | null;
  isOpen: boolean;
  onClose: () => void;
}

export const AcademyCertificateModal: React.FC<AcademyCertificateModalProps> = ({
  certificate,
  isOpen,
  onClose,
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const certRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !certificate) return null;

  const handleDownloadPDF = async () => {
    if (!certRef.current) return;
    setIsExporting(true);
    try {
      const canvas = await html2canvas(certRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#101214'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('landscape', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`${(certificate.studentName || 'Learner').replace(/\s+/g, '_')}_TYPETEST_Academy_Certificate.pdf`);
    } catch (err) {
      console.error('Failed to export PDF:', err);
      window.print();
    } finally {
      setIsExporting(false);
    }
  };

  const formattedDate = formatISTDate(certificate.issuedAt);
  const orgName = certificate.organizationName || certificate.issuingAuthority || 'TYPETEST Touch Typing Academy';
  const primarySigner = certificate.primarySignerName || 'Alex Mercer';
  const primaryTitle = certificate.primarySignerTitle || 'Lead Academy Instructor';
  const secondarySigner = certificate.secondarySignerName || 'TYPETEST Verification Board';
  const secondaryTitle = certificate.secondarySignerTitle || 'Curriculum Director';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/90 animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-[#1C242F] border border-[#282F3A] rounded-3xl overflow-hidden flex flex-col max-h-[96vh]">
        {/* Top Control Bar */}
        <div className="p-4 border-b border-[#282F3A] bg-[#111822] flex items-center justify-between no-print">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#F47025]" />
            <span className="text-sm font-bold text-[#F0F3F4]">
              TYPETEST Touch Typing Academy Credential
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleDownloadPDF}
              disabled={isExporting}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#03519B] hover:bg-[#0464BC] text-white flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Certificate Canvas */}
        <div className="p-6 sm:p-8 overflow-y-auto flex-1 flex justify-center bg-[#101214]">
          <div
            ref={certRef}
            id="printable-academy-certificate"
            className="relative w-full max-w-3xl bg-[#101214] border-[6px] border-[#F47025]/70 rounded-2xl p-8 sm:p-12 text-center text-[#F0F3F4] overflow-hidden print:border-[#F47025] print:text-black print:bg-white"
            style={{
              backgroundImage: 'radial-gradient(ellipse at 50% 10%, rgba(244, 112, 37, 0.08) 0%, rgba(16, 18, 20, 0) 70%)'
            }}
          >
            {/* Elegant Double Inner Border */}
            <div className="absolute inset-2 sm:inset-3 border border-[#F8B81F]/30 rounded-xl pointer-events-none" />

            {/* Decorative Corner Filigrees */}
            <div className="absolute top-4 left-4 w-7 h-7 border-t-2 border-l-2 border-[#F8B81F]" />
            <div className="absolute top-4 right-4 w-7 h-7 border-t-2 border-r-2 border-[#F8B81F]" />
            <div className="absolute bottom-4 left-4 w-7 h-7 border-b-2 border-l-2 border-[#F8B81F]" />
            <div className="absolute bottom-4 right-4 w-7 h-7 border-b-2 border-r-2 border-[#F8B81F]" />

            {/* Header / Institutional Branding */}
            <div className="space-y-1.5 pt-2">
              <div className="text-sm sm:text-base font-semibold text-[#39C0FA] font-mono">
                {orgName}
              </div>
              <div className="text-xs sm:text-sm font-medium text-[#BABABA] font-mono">
                Typing Proficiency Credential
              </div>
            </div>

            {/* Title */}
            <div className="my-6 space-y-1.5">
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-semibold text-[#F8B81F] print:text-amber-700 font-serif">
                Touch Typing Mastery Certificate
              </h1>
              <p className="text-xs sm:text-sm text-[#BABABA] italic font-serif">
                This credential certifies that
              </p>
            </div>

            {/* Student Name */}
            <div className="my-4 inline-block px-8 py-2 border-b-2 border-[#F47025]/50">
              <div className="text-2xl sm:text-3xl md:text-4xl font-semibold text-[#F47025] font-serif print:text-orange-700">
                {certificate.studentName}
              </div>
              {certificate.rollNo && (
                <div className="text-xs sm:text-sm font-mono text-[#BABABA] mt-1 font-medium">
                  Identifier: <span className="text-[#39C0FA] font-semibold">{certificate.rollNo}</span>
                </div>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[#BABABA] max-w-xl mx-auto leading-relaxed my-4">
              has achieved touch-typing mastery across progressive curriculum levels, demonstrating consistent speed and accuracy.
            </p>

            {/* Benchmark Metrics Display */}
            <div className="grid grid-cols-2 max-w-xs mx-auto gap-4 my-5 bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-xl font-mono text-xs">
              <div className="border-r border-[#282F3A] pr-2">
                <span className="text-[#BABABA] text-xs font-medium block">Mastery speed</span>
                <span className="text-2xl sm:text-3xl font-semibold text-[#39C0FA] font-mono">{certificate.wpm} WPM</span>
              </div>
              <div className="pl-2">
                <span className="text-[#BABABA] text-xs font-medium block">Mastery accuracy</span>
                <span className="text-2xl sm:text-3xl font-semibold text-[#F47025] font-mono">{certificate.accuracy}%</span>
              </div>
            </div>

            {/* Signatures & Verification Code */}
            <div className="pt-6 mt-4 border-t border-[#282F3A] grid grid-cols-3 items-end text-xs text-[#BABABA] font-mono">
              <div className="text-left space-y-1">
                <div className="font-serif italic text-[#F0F3F4] text-sm">{primarySigner}</div>
                <div className="h-[1px] w-24 bg-[#282F3A]" />
                <div className="text-xs text-[#F0F3F4] font-semibold">{primaryTitle}</div>
                <div className="text-xs text-[#808080]">{orgName}</div>
              </div>

              <div className="flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-full border-2 border-[#F8B81F]/60 bg-[#F8B81F]/10 flex items-center justify-center text-[#F8B81F]">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-[#F8B81F] mt-1">
                  Digitally Authenticated
                </span>
                <span className="text-xs text-[#BABABA] font-mono">{certificate.verificationCode}</span>
                <span className="text-xs text-[#808080] mt-0.5">{formattedDate}</span>
              </div>

              <div className="text-right space-y-1">
                <div className="font-serif italic text-[#F8B81F] text-sm font-semibold">{secondarySigner}</div>
                <div className="h-[1px] w-28 bg-[#282F3A] ml-auto" />
                <div className="text-xs text-[#F0F3F4] font-semibold">{secondaryTitle}</div>
                <div className="text-xs text-[#F47025] font-medium">Academic Council</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
