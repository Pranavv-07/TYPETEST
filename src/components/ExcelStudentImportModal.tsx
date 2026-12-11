import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Student, ClassRoom, StudentImportSummary } from '../types';
import { isValidUUID } from '../services/supabaseService';
import {
  downloadStudentImportTemplate,
  parseStudentSpreadsheet,
  exportImportErrorsToExcel,
  exportImportSummaryToExcel,
  ParsedStudentRow
} from '../utils/excelUtils';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileText,
  Filter,
  Check,
  RefreshCw,
  Layers,
  ArrowRight,
  ShieldCheck,
  Info
} from 'lucide-react';

interface ExcelStudentImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allowedClasses?: ClassRoom[];
  defaultClassId?: string;
  role?: string;
  onSuccess?: (summary: StudentImportSummary) => void;
}

export const ExcelStudentImportModal: React.FC<ExcelStudentImportModalProps> = ({
  isOpen,
  onClose,
  allowedClasses,
  defaultClassId,
  onSuccess
}) => {
  const { classes, students, bulkAddStudents, updateStudent, currentUser } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filter classes according to role / allowedClasses
  const effectiveClasses = allowedClasses && allowedClasses.length > 0
    ? allowedClasses
    : classes;

  const [selectedClassId, setSelectedClassId] = useState<string>(
    defaultClassId || 'auto'
  );

  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update' | 'reject'>('skip');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedStudentRow[]>([]);
  const [activeFilter, setActiveFilter] = useState<'all' | 'valid' | 'warning' | 'error'>('all');
  const [importSummary, setImportSummary] = useState<StudentImportSummary | null>(null);
  const [dragOver, setDragOver] = useState(false);

  if (!isOpen) return null;

  const handleDownloadTemplate = (format: 'xlsx' | 'csv' = 'xlsx') => {
    const classExportList = effectiveClasses.map(c => ({ id: c.id, name: c.name }));
    downloadStudentImportTemplate(classExportList, format);
  };

  const processFile = async (file: File) => {
    setSelectedFile(file);
    setIsParsing(true);
    setImportSummary(null);

    try {
      const result = await parseStudentSpreadsheet(
        file,
        students,
        selectedClassId === 'auto' ? undefined : selectedClassId,
        effectiveClasses
      );
      setParsedRows(result.rows);
    } catch (err: any) {
      alert(`Error reading file: ${err.message || 'Please check that the file is a valid Excel or CSV spreadsheet.'}`);
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv'))) {
      processFile(file);
    }
  };

  const handleTargetClassChange = async (newClassId: string) => {
    setSelectedClassId(newClassId);
    if (selectedFile) {
      setIsParsing(true);
      try {
        const result = await parseStudentSpreadsheet(
          selectedFile,
          students,
          newClassId === 'auto' ? undefined : newClassId,
          effectiveClasses
        );
        setParsedRows(result.rows);
      } catch (err) {
        console.error(err);
      } finally {
        setIsParsing(false);
      }
    }
  };

  const validRows = parsedRows.filter(r => r.isValid && !r.isWarning);
  const warningRows = parsedRows.filter(r => r.isValid && r.isWarning);
  const errorRows = parsedRows.filter(r => !r.isValid);

  const filteredDisplayRows = parsedRows.filter(r => {
    if (activeFilter === 'valid') return r.isValid && !r.isWarning;
    if (activeFilter === 'warning') return r.isValid && r.isWarning;
    if (activeFilter === 'error') return !r.isValid;
    return true;
  });

  const handleDownloadErrors = () => {
    const errorList = errorRows.map(r => ({
      row: r.rowNumber,
      rollNo: r.rollNo,
      name: r.name,
      error: r.errors.join('; ')
    }));
    exportImportErrorsToExcel(errorList);
  };

  const handleExecuteImport = async () => {
    if (parsedRows.length === 0) return;
    setIsImporting(true);

    try {
      const candidatesToImport: Omit<Student, 'id' | 'createdAt'>[] = [];
      const newlyAddedStudents: Student[] = [];
      let importedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      const failedCount = errorRows.length;
      const errorList = errorRows.map(r => ({
        row: r.rowNumber,
        rollNo: r.rollNo,
        name: r.name,
        error: r.errors.join('; ')
      }));

      for (const row of parsedRows) {
        if (!row.isValid) continue;

        const existing = students.find(
          s => s.rollNo?.toUpperCase() === row.rollNo || (s.email && s.email.toLowerCase() === row.email.toLowerCase())
        );

        if (existing) {
          if (duplicateStrategy === 'update') {
            const validClassId = row.classId && isValidUUID(row.classId) ? row.classId : existing.classId;
            await updateStudent(existing.id, {
              name: row.name || existing.name,
              email: row.email || existing.email,
              classId: validClassId,
              password: row.password || existing.password,
              status: row.status || existing.status
            });
            updatedCount++;
            newlyAddedStudents.push({ ...existing, name: row.name, email: row.email, classId: validClassId });
          } else {
            // 'skip' or 'reject'
            skippedCount++;
          }
        } else {
          // Brand new student record
          const resolvedValidClassId = row.classId && isValidUUID(row.classId) ? row.classId : undefined;
          candidatesToImport.push({
            rollNo: row.rollNo,
            name: row.name,
            email: row.email,
            classId: resolvedValidClassId,
            batch: row.batch || 'Batch 2024-28',
            password: row.password || '1234',
            status: row.status || 'active'
          });
          importedCount++;
        }
      }

      if (candidatesToImport.length > 0) {
        await bulkAddStudents(candidatesToImport);
      }

      const summary: StudentImportSummary = {
        totalRows: parsedRows.length,
        importedCount,
        updatedCount,
        skippedCount,
        failedCount,
        errors: errorList,
        importedStudents: newlyAddedStudents
      };

      setImportSummary(summary);
      if (onSuccess) {
        onSuccess(summary);
      }
    } catch (err: any) {
      alert(`Bulk import failed: ${err.message || 'Please check database connection.'}`);
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setParsedRows([]);
    setImportSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#101214]/85 animate-in fade-in duration-200">
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl max-w-4xl w-full flex flex-col shadow-2xl overflow-hidden max-h-[94vh]">
        {/* Header */}
        <div className="p-5 border-b border-[#282F3A] bg-[#111822] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#03519B]/15 border border-[#39C0FA]/30 flex items-center justify-center text-[#39C0FA]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-[#F0F3F4] flex items-center gap-2">
                Bulk Student Roster Import
              </h2>
              <p className="text-xs text-[#BABABA]">
                Upload Excel (.xlsx) or CSV rosters mapped to classes and training sections.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-6">
          {!importSummary ? (
            <>
              {/* Step 1 & Class Assignment Strip */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Target Class Dropdown */}
                <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#F0F3F4] flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#39C0FA]" />
                      <span>Target Class / Section</span>
                    </label>
                    <span className="text-xs text-[#39C0FA] font-medium">Class dropdown</span>
                  </div>
                  <select
                    value={selectedClassId}
                    onChange={e => handleTargetClassChange(e.target.value)}
                    className="w-full bg-[#1C242F] border border-[#282F3A] rounded-xl px-3 py-2.5 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA] cursor-pointer"
                  >
                    <option value="auto">Auto-detect from 'Class / Batch' Column</option>
                    <option value="none">None / Unassigned (Leave Classroom Blank)</option>
                    {effectiveClasses.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.id})
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-[#BABABA] leading-relaxed">
                    Select a fixed class for all rows (e.g. <strong className="text-[#39C0FA]">Python_AIDEV</strong>) or map automatically per row.
                  </p>
                </div>

                {/* Download Standard Template Button */}
                <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-4 space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-[#F0F3F4] flex items-center gap-1.5">
                        <Download className="w-3.5 h-3.5 text-[#F47025]" />
                        <span>Formatted Templates</span>
                      </span>
                      <span className="text-xs text-[#BABABA]">Pre-filled with classes</span>
                    </div>
                    <p className="text-xs text-[#BABABA]">
                      Download a ready-to-use template pre-configured with active classes.
                    </p>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => handleDownloadTemplate('xlsx')}
                      className="flex-1 py-2 px-3 bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#39C0FA]" />
                      <span>Excel (.xlsx)</span>
                    </button>
                    <button
                      onClick={() => handleDownloadTemplate('csv')}
                      className="flex-1 py-2 px-3 bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#F0F3F4] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#F47025]" />
                      <span>CSV (.csv)</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 2: Drag and Drop Upload Area */}
              {!selectedFile ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all ${
                    dragOver
                      ? 'border-[#39C0FA] bg-[#03519B]/15 scale-[1.01]'
                      : 'border-[#282F3A] hover:border-[#39C0FA]/60 bg-[#111822] hover:bg-[#22272E]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-14 h-14 rounded-2xl bg-[#03519B]/15 border border-[#39C0FA]/30 flex items-center justify-center text-[#39C0FA] mx-auto mb-4">
                    <Upload className="w-7 h-7" />
                  </div>
                  <h3 className="text-sm font-bold text-[#F0F3F4] mb-1">
                    Drag and drop your student roster here
                  </h3>
                  <p className="text-xs text-[#BABABA] mb-4">
                    Supports <strong className="text-[#F0F3F4]">.xlsx</strong>, <strong className="text-[#F0F3F4]">.xls</strong>, and <strong className="text-[#F0F3F4]">.csv</strong> files
                  </p>
                  <button
                    type="button"
                    className="px-4 py-2 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white text-xs font-semibold transition-all cursor-pointer"
                  >
                    Browse Files
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* File Metadata Bar */}
                  <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-[#03519B]/15 border border-[#39C0FA]/30 flex items-center justify-center text-[#39C0FA]">
                        <FileSpreadsheet className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-[#F0F3F4] flex items-center gap-2">
                          <span>{selectedFile.name}</span>
                          <span className="text-xs text-[#BABABA] font-mono">
                            ({(selectedFile.size / 1024).toFixed(1)} KB)
                          </span>
                        </div>
                        <p className="text-xs text-[#BABABA] font-mono">
                          {parsedRows.length} total rows detected
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleReset}
                        className="px-3 py-1.5 rounded-xl bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Change File
                      </button>
                    </div>
                  </div>

                  {/* Validation Counters Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <button
                      onClick={() => setActiveFilter('all')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        activeFilter === 'all'
                          ? 'bg-[#22272E] border-[#39C0FA]/50 text-[#F0F3F4]'
                          : 'bg-[#111822] border-[#282F3A] text-[#BABABA] hover:bg-[#22272E]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#BABABA]">Total records</div>
                      <div className="text-xl font-semibold font-mono text-[#F0F3F4]">{parsedRows.length}</div>
                    </button>

                    <button
                      onClick={() => setActiveFilter('valid')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        activeFilter === 'valid'
                          ? 'bg-[#3EB75E]/15 border-[#3EB75E]/50 text-[#3EB75E]'
                          : 'bg-[#111822] border-[#282F3A] text-[#BABABA] hover:bg-[#22272E]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#3EB75E] flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Ready (new)</span>
                      </div>
                      <div className="text-xl font-semibold font-mono text-[#3EB75E]">{validRows.length}</div>
                    </button>

                    <button
                      onClick={() => setActiveFilter('warning')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        activeFilter === 'warning'
                          ? 'bg-[#FF8F3C]/15 border-[#FF8F3C]/50 text-[#FF8F3C]'
                          : 'bg-[#111822] border-[#282F3A] text-[#BABABA] hover:bg-[#22272E]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#FF8F3C] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Existing in DB</span>
                      </div>
                      <div className="text-xl font-semibold font-mono text-[#FF8F3C]">{warningRows.length}</div>
                    </button>

                    <button
                      onClick={() => setActiveFilter('error')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        activeFilter === 'error'
                          ? 'bg-[#FF0003]/15 border-[#FF0003]/50 text-rose-400'
                          : 'bg-[#111822] border-[#282F3A] text-[#BABABA] hover:bg-[#22272E]'
                      }`}
                    >
                      <div className="text-xs font-medium text-rose-400 flex items-center gap-1">
                        <XCircle className="w-3 h-3" />
                        <span>Invalid / errors</span>
                      </div>
                      <div className="text-xl font-semibold font-mono text-rose-400">{errorRows.length}</div>
                    </button>
                  </div>

                  {/* Duplicate Strategy Configuration */}
                  {warningRows.length > 0 && (
                    <div className="bg-[#FF8F3C]/10 border border-[#FF8F3C]/30 rounded-2xl p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#FF8F3C]">
                        <AlertTriangle className="w-4 h-4" />
                        <span>Duplicate / Existing Student Resolution ({warningRows.length} detected)</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <label className="flex items-center gap-2 text-[#F0F3F4] cursor-pointer">
                          <input
                            type="radio"
                            name="strategy"
                            checked={duplicateStrategy === 'skip'}
                            onChange={() => setDuplicateStrategy('skip')}
                            className="accent-[#03519B]"
                          />
                          <span>Skip existing students (Safe)</span>
                        </label>
                        <label className="flex items-center gap-2 text-[#F0F3F4] cursor-pointer">
                          <input
                            type="radio"
                            name="strategy"
                            checked={duplicateStrategy === 'update'}
                            onChange={() => setDuplicateStrategy('update')}
                            className="accent-[#03519B]"
                          />
                          <span>Update existing student details & class</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Row by Row Preview Table */}
                  <div className="bg-[#111822] border border-[#282F3A] rounded-2xl overflow-hidden">
                    <div className="p-3 bg-[#1C242F] border-b border-[#282F3A] flex items-center justify-between text-xs">
                      <span className="font-mono text-[#BABABA]">
                        Showing {filteredDisplayRows.length} of {parsedRows.length} Rows
                      </span>
                      {errorRows.length > 0 && (
                        <button
                          onClick={handleDownloadErrors}
                          className="text-xs font-mono font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download Error Report ({errorRows.length})</span>
                        </button>
                      )}
                    </div>

                    <div className="max-h-64 overflow-y-auto overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#BABABA]">
                        <thead className="bg-[#1C242F] text-[#BABABA] font-medium text-xs border-b border-[#282F3A] sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Row</th>
                            <th className="py-2.5 px-3">Roll Number</th>
                            <th className="py-2.5 px-3">Candidate Name</th>
                            <th className="py-2.5 px-3">Class</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Details / Validation</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#282F3A] font-sans">
                          {filteredDisplayRows.map((row) => (
                            <tr
                              key={row.rowNumber}
                              className={`hover:bg-[#22272E] transition-colors ${
                                !row.isValid
                                  ? 'bg-[#FF0003]/5'
                                  : row.isWarning
                                  ? 'bg-[#FF8F3C]/5'
                                  : ''
                              }`}
                            >
                              <td className="py-2.5 px-3 font-mono text-[#808080]">{row.rowNumber}</td>
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#F0F3F4]">
                                {row.rollNo || <span className="text-rose-400">Empty</span>}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-[#F0F3F4]">
                                {row.name || <span className="text-rose-400">Empty</span>}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#39C0FA]">
                                {row.className}
                              </td>
                              <td className="py-2.5 px-3">
                                {!row.isValid ? (
                                  <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-[#FF0003]/15 text-rose-400 border border-[#FF0003]/30 flex items-center gap-1 w-fit">
                                    <XCircle className="w-3 h-3" />
                                    <span>Invalid</span>
                                  </span>
                                ) : row.isWarning ? (
                                  <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/30 flex items-center gap-1 w-fit">
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>Existing</span>
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30 flex items-center gap-1 w-fit">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Valid</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                {!row.isValid ? (
                                  <span className="text-rose-400 font-mono">{row.errors.join(', ')}</span>
                                ) : row.isWarning ? (
                                  <span className="text-[#FF8F3C] font-mono">{row.warningReason}</span>
                                ) : (
                                  <span className="text-[#BABABA] font-mono">Ready to insert</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Step 3: Success Summary Screen */
            <div className="space-y-6 animate-in zoom-in-95 duration-200">
              <div className="p-6 bg-[#111822] border border-[#3EB75E]/40 rounded-3xl text-center space-y-4 shadow-xl">
                <div className="w-14 h-14 rounded-full bg-[#3EB75E]/15 text-[#3EB75E] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-[#F0F3F4]">
                    Bulk Roster Import Complete
                  </h3>
                  <p className="text-xs text-[#BABABA] max-w-md mx-auto">
                    Students have been registered, assigned to their classes, and can now take typing assessments.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl mx-auto pt-2">
                  <div className="p-3 bg-[#1C242F] border border-[#282F3A] rounded-2xl">
                    <div className="text-xs font-medium text-[#BABABA]">Processed</div>
                    <div className="text-xl font-semibold font-mono text-[#F0F3F4]">{importSummary.totalRows}</div>
                  </div>
                  <div className="p-3 bg-[#3EB75E]/10 border border-[#3EB75E]/30 rounded-2xl">
                    <div className="text-xs font-medium text-[#3EB75E]">Imported new</div>
                    <div className="text-xl font-semibold font-mono text-[#3EB75E]">{importSummary.importedCount}</div>
                  </div>
                  <div className="p-3 bg-[#FF8F3C]/10 border border-[#FF8F3C]/30 rounded-2xl">
                    <div className="text-xs font-medium text-[#FF8F3C]">Updated</div>
                    <div className="text-xl font-semibold font-mono text-[#FF8F3C]">{importSummary.updatedCount}</div>
                  </div>
                  <div className="p-3 bg-[#1C242F] border border-[#282F3A] rounded-2xl">
                    <div className="text-xs font-medium text-[#BABABA]">Skipped</div>
                    <div className="text-xl font-semibold font-mono text-[#F0F3F4]">{importSummary.skippedCount}</div>
                  </div>
                </div>

                <div className="pt-4 flex flex-wrap justify-center gap-3">
                  <button
                    onClick={() => exportImportSummaryToExcel(importSummary)}
                    className="px-4 py-2.5 rounded-xl bg-[#1C242F] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#39C0FA]" />
                    <span>Download Execution Report (.xlsx)</span>
                  </button>
                  <button
                    onClick={onClose}
                    className="px-6 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Done & View Roster
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {!importSummary && (
          <div className="p-4 bg-[#111822] border-t border-[#282F3A] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#BABABA] font-mono">
              {parsedRows.length > 0 ? (
                <span>
                  Ready to commit: <strong className="text-[#39C0FA]">{validRows.length + (duplicateStrategy === 'update' ? warningRows.length : 0)}</strong> student records
                </span>
              ) : (
                <span>Upload a spreadsheet to inspect candidates</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] font-semibold text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>

              {parsedRows.length > 0 && (
                <button
                  type="button"
                  disabled={isImporting || (validRows.length === 0 && (duplicateStrategy !== 'update' || warningRows.length === 0))}
                  onClick={handleExecuteImport}
                  className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] disabled:opacity-50 text-white font-semibold text-xs transition-all flex items-center gap-2 cursor-pointer"
                >
                  {isImporting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Ingesting Roster...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        Import {validRows.length + (duplicateStrategy === 'update' ? warningRows.length : 0)} Valid Students
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
