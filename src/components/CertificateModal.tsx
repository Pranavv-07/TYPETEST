import React, { useRef, useState } from 'react';
import { StudentCertificate } from '../types';
import {
  X,
  Download,
  Printer,
  Award,
  ShieldCheck,
  CheckCircle2,
  Layout,
  ExternalLink,
  Copy,
  Check,
  Share2,
  Building
} from 'lucide-react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { formatISTDate } from '../utils/dateUtils';
import { QRCodeSVG } from 'qrcode.react';

interface CertificateModalProps {
  certificate: StudentCertificate | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenVerification?: (certId: string) => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  certificate,
  isOpen,
  onClose,
  onOpenVerification
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [template, setTemplate] = useState<'modern' | 'classic' | 'minimal' | 'corporate'>(
    (certificate?.template as any) || 'modern'
  );
  const certRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !certificate) return null;

  const certId = certificate.id || certificate.certificateNumber || certificate.verificationCode;
  const verificationUrl = `${window.location.origin}/#verify-certificate/${encodeURIComponent(certId)}`;

  const handleDownloadPDF = async () => {
    if (!certRef.current) return;
    setIsExporting(true);
    try {
      const canvas = await html2canvas(certRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: template === 'minimal' ? '#1C242F' : '#101214'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('landscape', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`${(certificate.studentName || 'Recipient').replace(/\s+/g, '_')}_TYPETEST_Certificate.pdf`);
    } catch (err) {
      console.error('Failed to export PDF:', err);
      window.print();
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyVerificationLink = () => {
    navigator.clipboard.writeText(verificationUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  const formattedDate = formatISTDate(certificate.issuedAt);
  const orgName = certificate.organizationName || certificate.issuingAuthority || 'TYPETEST Global Verification Authority';
  const certTitle = certificate.certificateTitle || 'Certificate of Achievement';
  const primarySigner = certificate.primarySignerName || 'Alex Mercer';
  const primaryTitle = certificate.primarySignerTitle || 'Director of Evaluations';
  const secondarySigner = certificate.secondarySignerName || 'TYPETEST Registry';
  const secondaryTitle = certificate.secondarySignerTitle || 'Authenticated Credential Officer';
  const isInstitutional = certificate.certificateType === 'dott_university' || Boolean(certificate.department);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#101214]/90 animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-[#1C242F] border border-[#282F3A] rounded-3xl overflow-hidden flex flex-col max-h-[96vh]">
        {/* Top bar controls */}
        <div className="p-4 border-b border-[#282F3A] bg-[#111822] flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-[#F47025]" />
            <span className="text-sm font-bold text-[#F0F3F4]">
              {isInstitutional ? 'Institutional Credential' : 'Official TYPETEST Credential'}
            </span>
          </div>

          {/* Template Switcher */}
          <div className="flex items-center gap-1.5 bg-[#1C242F] p-1 rounded-xl border border-[#282F3A] text-xs font-mono">
            <span className="text-[#808080] px-2 text-xs font-medium hidden sm:inline">Theme:</span>
            {(['modern', 'classic', 'minimal', 'corporate'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTemplate(t)}
                className={`px-2.5 py-1 rounded-lg text-xs capitalize transition-colors cursor-pointer ${
                  template === t ? 'bg-[#03519B] text-white font-bold' : 'text-[#BABABA] hover:text-[#F0F3F4]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            {/* Verify Certificate Button */}
            <button
              onClick={() => {
                if (onOpenVerification) {
                  onOpenVerification(certId);
                } else {
                  window.open(verificationUrl, '_blank');
                }
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#F47025] hover:bg-[#DC601C] text-[#101214] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verify Online</span>
            </button>

            <button
              onClick={handleCopyVerificationLink}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Copy Public Verification Link"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </button>

            <button
              onClick={handleDownloadPDF}
              disabled={isExporting}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#03519B] hover:bg-[#0464BC] text-white flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Generating...' : 'PDF'}</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Certificate Rendering Area */}
        <div className="p-4 sm:p-8 overflow-y-auto flex-1 flex justify-center bg-[#101214]">
          <div
            ref={certRef}
            id="printable-certificate"
            className={`relative w-full max-w-3xl text-center text-[#F0F3F4] overflow-hidden p-6 sm:p-12 transition-all ${
              template === 'minimal'
                ? 'bg-[#1C242F] border-2 border-[#282F3A] rounded-xl'
                : template === 'classic'
                ? 'bg-[#101214] border-[8px] border-[#F8B81F]/70 rounded-2xl'
                : template === 'corporate'
                ? 'bg-[#101214] border-4 border-[#03519B] rounded-2xl'
                : 'bg-[#101214] border-[6px] border-[#F47025]/70 rounded-2xl'
            }`}
            style={{
              backgroundImage:
                template === 'classic'
                  ? 'radial-gradient(ellipse at 50% 15%, rgba(248, 184, 31, 0.08) 0%, rgba(16, 18, 20, 0) 75%)'
                  : 'radial-gradient(ellipse at 50% 10%, rgba(57, 192, 250, 0.08) 0%, rgba(16, 18, 20, 0) 70%)'
            }}
          >
            {/* Elegant Inner Frame */}
            <div className="absolute inset-2 sm:inset-3 border border-[#F8B81F]/25 rounded-xl pointer-events-none" />

            {/* Corner Accents */}
            <div className="absolute top-4 left-4 w-6 h-6 border-t-2 border-l-2 border-[#F8B81F]/80" />
            <div className="absolute top-4 right-4 w-6 h-6 border-t-2 border-r-2 border-[#F8B81F]/80" />
            <div className="absolute bottom-4 left-4 w-6 h-6 border-b-2 border-l-2 border-[#F8B81F]/80" />
            <div className="absolute bottom-4 right-4 w-6 h-6 border-b-2 border-r-2 border-[#F8B81F]/80" />

            {/* Header / Brand */}
            <div className="space-y-1 pt-1">
              <div className="text-xs sm:text-sm font-semibold text-[#39C0FA] font-mono">
                {orgName}
              </div>
              <div className="text-xs text-[#BABABA] font-medium font-mono">
                {isInstitutional && certificate.department
                  ? certificate.department
                  : 'Official typing proficiency credential'}
              </div>
            </div>

            {/* Certificate Title */}
            <div className="my-4 sm:my-5 space-y-1">
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-semibold tracking-wide text-[#F8B81F] font-serif">
                {certTitle}
              </h1>
              <p className="text-xs text-[#BABABA] italic font-serif">
                This certifies that
              </p>
            </div>

            {/* Candidate Name */}
            <div className="my-2 sm:my-3 inline-block px-8 py-2 border-b-2 border-[#F47025]/50">
              <div className="text-2xl sm:text-3xl md:text-4xl font-semibold text-[#F47025] font-serif tracking-wide">
                {certificate.studentName}
              </div>
              {certificate.rollNo && (
                <div className="text-xs font-mono text-[#BABABA] mt-1">
                  Candidate ID: <span className="text-[#39C0FA] font-semibold">{certificate.rollNo}</span>
                </div>
              )}
            </div>

            {/* Citation */}
            <div className="my-3 sm:my-4 max-w-xl mx-auto space-y-2">
              <p className="text-xs sm:text-sm text-[#BABABA] leading-relaxed font-sans">
                has successfully established verified proficiency in touch-typing velocity, ergonomic rhythm, and precision accuracy in:
              </p>
              <div className="inline-block bg-[#F47025]/10 border border-[#F47025]/30 px-5 py-2 rounded-xl text-[#F47025] font-semibold text-xs sm:text-sm">
                {certificate.achievementTitle || certificate.testTitle}
              </div>
            </div>

            {/* Scorecard Strip */}
            <div className="grid grid-cols-2 max-w-xs mx-auto gap-4 my-4 sm:my-5 bg-[#1C242F] border border-[#282F3A] p-3.5 rounded-xl font-mono text-xs">
              <div className="border-r border-[#282F3A] pr-2">
                <div className="text-[#BABABA] text-xs font-medium font-sans">Verified net speed</div>
                <div className="text-2xl sm:text-3xl font-semibold text-[#39C0FA]">{certificate.wpm} WPM</div>
              </div>
              <div className="pl-2">
                <div className="text-[#BABABA] text-xs font-medium font-sans">Verified accuracy</div>
                <div className="text-2xl sm:text-3xl font-semibold text-[#F47025]">{certificate.accuracy}%</div>
              </div>
            </div>

            {/* Signatures & Verified QR Seal */}
            <div className="pt-6 mt-4 border-t border-[#282F3A] grid grid-cols-3 items-end text-xs text-[#BABABA] font-mono">
              {/* Primary Signature */}
              <div className="text-left space-y-1">
                <div className="font-serif italic text-[#F0F3F4] text-sm">{primarySigner}</div>
                <div className="h-[1px] w-24 bg-[#282F3A]" />
                <div className="text-xs text-[#F0F3F4] font-semibold">{primaryTitle}</div>
                <div className="text-xs text-[#808080]">{orgName}</div>
              </div>

              {/* Verified Digital Seal with Real QR Code */}
              <div className="flex flex-col items-center justify-center space-y-1">
                <div className="p-1.5 bg-white rounded-lg">
                  <QRCodeSVG
                    value={verificationUrl}
                    size={48}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                <span className="text-xs font-medium text-[#F8B81F]">
                  Scan to verify
                </span>
                <span className="text-xs text-[#808080] font-mono">{certId}</span>
              </div>

              {/* Secondary Signature */}
              <div className="text-right space-y-1">
                <div className="font-serif italic text-[#F8B81F] text-sm font-semibold">{secondarySigner}</div>
                <div className="h-[1px] w-28 bg-[#282F3A] ml-auto" />
                <div className="text-xs text-[#F0F3F4] font-semibold">{secondaryTitle}</div>
                <div className="text-xs text-[#39C0FA] font-semibold">TYPETEST Evaluation Board</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
