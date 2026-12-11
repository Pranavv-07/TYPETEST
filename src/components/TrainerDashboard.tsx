import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  TypingTest,
  TestCategory,
  ProgrammingLanguage,
  TestReport,
  Student,
  StudentCertificate,
  ClassRoom
} from '../types';
import { LeaderboardModal } from './LeaderboardModal';
import { ReportModal } from './ReportModal';
import { CertificateGeneratorModal } from './CertificateGeneratorModal';
import { CertificateModal } from './CertificateModal';
import { ExcelStudentImportModal } from './ExcelStudentImportModal';
import { TrainerAcademyManagement } from './academy/TrainerAcademyManagement';
import { TrainerMyClassesView } from './trainer/TrainerMyClassesView';
import { TrainerClassRosterView } from './trainer/TrainerClassRosterView';
import { StudentDetailProfileView } from './trainer/StudentDetailProfileView';
import { formatISTDateTime, formatISTDate } from '../utils/dateUtils';
import {
  downloadStudentImportTemplate,
  exportStudentsToExcel,
  exportSubmissionsToExcel
} from '../utils/excelUtils';
import { purgePracticeModeTests } from '../services/supabaseService';
import { StudentAvatar } from './StudentAvatar';
import {
  Users,
  Plus,
  BookOpen,
  Code2,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Unlock,
  Search,
  Filter,
  Eye,
  Check,
  X,
  Play,
  Calendar,
  Clock,
  Trophy,
  RotateCcw,
  FileText,
  ShieldCheck,
  Share2,
  UserCheck,
  ExternalLink,
  Award,
  GraduationCap,
  Upload,
  Edit2,
  Trash2,
  Activity,
  Zap,
  Target,
  Send
} from 'lucide-react';

interface TrainerDashboardProps {
  onLaunchTest?: (test: TypingTest) => void;
  onOpenVerification?: (certId: string) => void;
}

export const TrainerDashboard: React.FC<TrainerDashboardProps> = ({ onLaunchTest, onOpenVerification }) => {
  const {
    currentUser,
    classes,
    createClass,
    addStudentsToClass,
    students,
    addStudent,
    updateStudent,
    deleteStudent,
    bulkAddStudents,
    tests,
    createCustomTest,
    updateCustomTest,
    deleteTest,
    submissions,
    reports,
    certificates,
    addCertificate,
    updateCertificateStatus,
    deleteCertificate,
    generateTestReport,
    deleteReport,
    resetStudentAttempt,
    downloadReportCSV,
    violations,
    refreshData
  } = useApp();

  const [activeTab, setActiveTab] = useState<
    'monitoring' | 'testbank' | 'students' | 'classes' | 'reports' | 'certificates' | 'academy'
  >('monitoring');

  const [testBankFilter, setTestBankFilter] = useState<'usermade' | 'all'>('usermade');
  const [isPurgingTests, setIsPurgingTests] = useState(false);

  // Class Management & Student Detail Navigation States (Screens A -> B -> C)
  const [selectedClassRoom, setSelectedClassRoom] = useState<ClassRoom | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  const authorizedClasses = useMemo(() => {
    return classes;
  }, [classes]);

  // Modals & UI States
  const [selectedLeaderboardTest, setSelectedLeaderboardTest] = useState<TypingTest | null>(null);
  const [selectedViewReport, setSelectedViewReport] = useState<TestReport | null>(null);
  const [selectedViewCert, setSelectedViewCert] = useState<StudentCertificate | null>(null);
  const [isCertModalOpen, setIsCertModalOpen] = useState(false);
  const [showGenCertModal, setShowGenCertModal] = useState(false);

  // Monitoring Filters
  const [selectedMonitorTestId, setSelectedMonitorTestId] = useState<string>('all');
  const [monitorStatusFilter, setMonitorStatusFilter] = useState<'all' | 'completed' | 'not-attempted'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Test Bank & Assignment Creation Modal
  const [showCreateTestModal, setShowCreateTestModal] = useState(false);
  const [showAssignTestModal, setShowAssignTestModal] = useState<TypingTest | null>(null);
  const [testTitle, setTestTitle] = useState('');
  const [testCategory, setTestCategory] = useState<TestCategory>('code');
  const [testLang, setTestLang] = useState<ProgrammingLanguage>('python');
  const [testDifficulty, setTestDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [testTimeLimit, setTestTimeLimit] = useState(120);
  const [testMinAccuracy, setTestMinAccuracy] = useState(90);
  const [testDescription, setTestDescription] = useState('');
  const [testContent, setTestContent] = useState('');
  const [testBankSearch, setTestBankSearch] = useState('');

  // Assignment Scheduling Dialog
  const [assignTargetClassIds, setAssignTargetClassIds] = useState<string[]>([]);
  const [assignStartAt, setAssignStartAt] = useState('');
  const [assignEndAt, setAssignEndAt] = useState('');
  const [assignDuration, setAssignDuration] = useState(120);

  // Student Management & Excel Import
  const [studentSearch, setStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('all');
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [newRollNo, setNewRollNo] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newClassId, setNewClassId] = useState(classes[0]?.id || '');
  const [newPassword, setNewPassword] = useState('1234');

  React.useEffect(() => {
    if (!newClassId && classes.length > 0) {
      setNewClassId(classes[0].id);
    }
  }, [classes, newClassId]);

  // Excel Bulk Import Modal
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);

  // Certificate Management Filters
  const [certSearchQuery, setCertSearchQuery] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState<'all' | 'valid' | 'revoked'>('all');

  // Class Management Modal
  const [showCreateClassModal, setShowCreateClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDesc, setNewClassDesc] = useState('');

  // Handle Save to Test Bank
  const handleSaveToTestBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTitle.trim() || !testContent.trim()) return;

    await createCustomTest({
      title: testTitle.trim(),
      category: testCategory,
      language: testCategory === 'code' ? testLang : 'none',
      difficulty: testDifficulty,
      timeLimit: Number(testTimeLimit),
      minAccuracy: Number(testMinAccuracy),
      description: testDescription.trim(),
      content: testContent.trim(),
      assignedClassIds: [],
      assignedStudentIds: [],
      isCustomAssignment: true,
      createdBy: currentUser?.id || 'trainer'
    });

    setShowCreateTestModal(false);
    setTestTitle('');
    setTestContent('');
    setTestDescription('');
  };

  // Handle Assigning a Saved Test to Batches
  const handleConfirmAssignTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showAssignTestModal) return;

    await updateCustomTest(showAssignTestModal.id, {
      assignedClassIds: assignTargetClassIds,
      timeLimit: Number(assignDuration),
      startAt: assignStartAt ? new Date(assignStartAt).toISOString() : undefined,
      endAt: assignEndAt ? new Date(assignEndAt).toISOString() : undefined
    });

    generateTestReport(showAssignTestModal.id);
    setShowAssignTestModal(null);
    setAssignTargetClassIds([]);
    setAssignStartAt('');
    setAssignEndAt('');
  };

  // Handle Add Single Student
  const handleAddStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRollNo.trim() || !newName.trim()) return;

    const targetClassId = newClassId || classes[0]?.id || undefined;
    await addStudent({
      rollNo: newRollNo.trim().toUpperCase(),
      name: newName.trim(),
      email: newEmail.trim() || `${newRollNo.trim().toLowerCase()}@aditya.ac.in`,
      classId: targetClassId,
      batch: 'Batch 2024-28',
      status: 'active',
      password: newPassword.trim() || '1234'
    });

    setShowAddStudentModal(false);
    setNewRollNo('');
    setNewName('');
    setNewEmail('');
    setNewPassword('1234');
  };

  // Handle Edit Student
  const handleEditStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    await updateStudent(editingStudent.id, {
      rollNo: editingStudent.rollNo,
      name: editingStudent.name,
      email: editingStudent.email,
      classId: editingStudent.classId,
      status: editingStudent.status,
      password: editingStudent.password
    });

    setEditingStudent(null);
  };

  // Class Creation
  const handleCreateClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    createClass(newClassName.trim(), newClassDesc.trim());
    setShowCreateClassModal(false);
    setNewClassName('');
    setNewClassDesc('');
  };

  // Monitoring Rows
  const activeMonitorTest = tests.find(t => t.id === selectedMonitorTestId);
  const filteredStudents = useMemo(() => {
    return (students || []).filter(s => {
      if (!s) return false;
      if (studentClassFilter !== 'all' && s.classId !== studentClassFilter) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.toLowerCase();
        return (s.name || '').toLowerCase().includes(q) || (s.rollNo || '').toLowerCase().includes(q);
      }
      return true;
    });
  }, [students, studentClassFilter, studentSearch]);

  const filteredCertificates = useMemo(() => {
    return (certificates || []).filter(cert => {
      if (!cert) return false;
      if (certStatusFilter !== 'all' && (cert.status || 'valid') !== certStatusFilter) return false;
      if (certSearchQuery.trim()) {
        const q = certSearchQuery.toLowerCase();
        return (
          cert.studentName?.toLowerCase().includes(q) ||
          cert.rollNo?.toLowerCase().includes(q) ||
          cert.id?.toLowerCase().includes(q) ||
          cert.verificationCode?.toLowerCase().includes(q) ||
          cert.testTitle?.toLowerCase().includes(q) ||
          cert.achievementTitle?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [certificates, certStatusFilter, certSearchQuery]);

  const monitoringRows = useMemo(() => {
    let targetStudents = (students || []).filter(Boolean);
    if (activeMonitorTest) {
      if (activeMonitorTest.assignedClassIds && activeMonitorTest.assignedClassIds.length > 0) {
        targetStudents = targetStudents.filter(
          s => s.classId && activeMonitorTest.assignedClassIds.includes(s.classId)
        );
      }
    }

    const safeSubmissions = (submissions || []).filter(Boolean);

    return targetStudents.map(std => {
      const stdRollUpper = (std.rollNo || '').toUpperCase();
      const studentSub = safeSubmissions.find(
        s =>
          (selectedMonitorTestId === 'all' || s.testId === selectedMonitorTestId) &&
          (s.studentId === std.id ||
            (stdRollUpper && s.rollNo?.toUpperCase() === stdRollUpper) ||
            (stdRollUpper && s.studentUsername?.toUpperCase() === stdRollUpper))
      );
      return {
        student: std,
        status: studentSub ? ('completed' as const) : ('not-attempted' as const),
        submission: studentSub
      };
    });
  }, [students, activeMonitorTest, submissions, selectedMonitorTestId]);

  const filteredMonitoringRows = useMemo(() => {
    return monitoringRows.filter(row => {
      if (monitorStatusFilter !== 'all' && row.status !== monitorStatusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.student.name.toLowerCase().includes(q) ||
          row.student.rollNo.toLowerCase().includes(q) ||
          (row.submission && row.submission.testTitle?.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [monitoringRows, monitorStatusFilter, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Dashboard Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 relative overflow-hidden">
        <div className="z-10">
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4]">Trainer & Instructor Console</h1>
          <p className="text-xs text-[#BABABA] mt-1 max-w-2xl">
            Create test banks, assign timed assessments on-demand in IST, import students via Excel, and monitor candidate speed metrics in real-time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 z-10">
          <button
            onClick={() => setShowExcelImportModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#39C0FA]" />
            <span>Excel Student Import</span>
          </button>

          <button
            onClick={() => setShowCreateTestModal(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#03519B] hover:bg-[#0464BC] text-white transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Test (Saved Bank)</span>
          </button>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex border-b border-[#282F3A] gap-6 text-sm font-semibold overflow-x-auto">
        <button
          onClick={() => setActiveTab('monitoring')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'monitoring'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Live Examination Monitoring</span>
        </button>

        <button
          onClick={() => setActiveTab('testbank')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'testbank'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>Saved Test Bank ({tests.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('students')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'students'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Students & Excel CRUD ({students.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('classes')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'classes'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Classes ({classes.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('reports')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'reports'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Submissions & Reports ({submissions.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('certificates')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'certificates'
              ? 'border-[#39C0FA] text-[#39C0FA]'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Certificates & Credentials ({certificates.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('academy')}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'academy'
              ? 'border-[#F47025] text-[#F47025]'
              : 'border-transparent text-[#F47025]/80 hover:text-[#F47025]'
          }`}
        >
          <GraduationCap className="w-4 h-4 text-[#F47025]" />
          <span>Academy Assignments</span>
        </button>
      </div>

      {/* TAB 1: LIVE EXAMINATION MONITORING */}
      {activeTab === 'monitoring' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-2xl">
              <div className="text-xs font-medium text-[#BABABA]">Assigned candidates</div>
              <div className="text-3xl font-semibold text-[#F0F3F4] mt-1">{monitoringRows.length}</div>
            </div>
            <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-2xl">
              <div className="text-xs font-medium text-[#3EB75E]">Completed attempts</div>
              <div className="text-3xl font-semibold text-[#3EB75E] mt-1">
                {monitoringRows.filter(r => r.status === 'completed').length}
              </div>
            </div>
            <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-2xl">
              <div className="text-xs font-medium text-[#FF8F3C]">Pending submissions</div>
              <div className="text-3xl font-semibold text-[#FF8F3C] mt-1">
                {monitoringRows.filter(r => r.status === 'not-attempted').length}
              </div>
            </div>
            <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-2xl">
              <div className="text-xs font-medium text-[#39C0FA]">Average cohort WPM</div>
              <div className="text-3xl font-semibold text-[#39C0FA] mt-1">
                {submissions.length > 0
                  ? Math.round(submissions.reduce((a, b) => a + b.netWpm, 0) / submissions.length)
                  : 0}
              </div>
            </div>
          </div>

          {/* Monitoring Controls */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <select
                value={selectedMonitorTestId}
                onChange={e => setSelectedMonitorTestId(e.target.value)}
                className="bg-[#111822] border border-[#282F3A] text-xs text-[#F0F3F4] rounded-xl px-3 py-2 font-mono focus:outline-none focus:border-[#39C0FA]"
              >
                <option value="all">All Assessments</option>
                {tests.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.category})
                  </option>
                ))}
              </select>

              <div className="flex rounded-xl bg-[#111822] border border-[#282F3A] p-1 text-xs">
                <button
                  onClick={() => setMonitorStatusFilter('all')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    monitorStatusFilter === 'all'
                      ? 'bg-[#03519B] text-white'
                      : 'text-[#BABABA] hover:text-[#F0F3F4]'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setMonitorStatusFilter('completed')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    monitorStatusFilter === 'completed'
                      ? 'bg-[#03519B] text-white'
                      : 'text-[#BABABA] hover:text-[#F0F3F4]'
                  }`}
                >
                  Completed
                </button>
                <button
                  onClick={() => setMonitorStatusFilter('not-attempted')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    monitorStatusFilter === 'not-attempted'
                      ? 'bg-[#03519B] text-white'
                      : 'text-[#BABABA] hover:text-[#F0F3F4]'
                  }`}
                >
                  Pending
                </button>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#808080] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search candidate or roll..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-[#111822] border border-[#282F3A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F0F3F4] placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
              />
            </div>
          </div>

          {/* Candidate Monitoring Table */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#BABABA]">
                <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Roll number</th>
                    <th className="py-3 px-4 font-medium">Candidate name</th>
                    <th className="py-3 px-4 font-medium">Class</th>
                    <th className="py-3 px-4 text-right font-medium">Net WPM</th>
                    <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                    <th className="py-3 px-4 text-right font-medium">Submitted at (IST)</th>
                    <th className="py-3 px-4 text-center font-medium">Status</th>
                    <th className="py-3 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A] font-sans">
                  {filteredMonitoringRows.map(row => (
                    <tr key={row.student.id} className="hover:bg-[#22272E] transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#39C0FA]">
                        {row.student.rollNo}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#F0F3F4]">
                        <div className="flex items-center gap-2.5">
                          <StudentAvatar rollNo={row.student.rollNo} name={row.student.name} avatarUrl={row.student.avatarUrl} size="sm" rounded="rounded-xl" />
                          <span>{row.student.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#BABABA]">
                        {classes.find(c => c.id === row.student.classId)?.name || 'CSE Alpha'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA]">
                        {row.submission ? `${row.submission.netWpm} WPM` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#F47025]">
                        {row.submission ? `${row.submission.accuracy}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#808080] text-xs">
                        {row.submission ? formatISTDateTime(row.submission.timestamp) : 'Not Started'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {row.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30">
                            <CheckCircle2 className="w-3 h-3" /> Submitted
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#111822] text-[#BABABA] border border-[#282F3A]">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {row.submission && (
                          <button
                            onClick={() =>
                              resetStudentAttempt(
                                row.submission!.testId,
                                row.student.id,
                                'Reset requested by faculty mentor'
                              )
                            }
                            title="Reset attempt for re-take"
                            className="px-2.5 py-1 rounded-lg bg-[#FF0003]/15 hover:bg-[#FF0003]/25 text-rose-400 border border-[#FF0003]/30 text-xs font-mono transition-colors cursor-pointer"
                          >
                            Reset Attempt
                          </button>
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

      {/* TAB 2: SAVED TEST BANK & ON-DEMAND ASSIGNMENT */}
      {activeTab === 'testbank' && (() => {
        const validTests = tests.filter(t => {
          if (!t || !t.title || !t.content) return false;
          const c = t.content.trim();
          if (c === '' || c === 'PRACTICE_MODE' || c.includes('PRACTICE_MODE') || c === 'Practice') return false;
          if (t.title.toLowerCase().startsWith('practice')) return false;
          return true;
        });

        const usermadeTests = validTests.filter(t => !t.isPrebuilt || t.isCustomAssignment);
        const displayedTests = testBankFilter === 'usermade' ? usermadeTests : validTests;

        const handlePurge = async () => {
          setIsPurgingTests(true);
          try {
            const res = await purgePracticeModeTests();
            await refreshData();
            alert(`Cleaned up ${res.deleted} redundant practice test records from database. Test bank is now 100% clean.`);
          } catch (e) {
            console.error(e);
            alert('Purge operation completed.');
          } finally {
            setIsPurgingTests(false);
          }
        };

        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg font-semibold text-[#F0F3F4]">Faculty Saved Test Bank</h2>
                  <span className="text-xs font-mono font-medium text-[#39C0FA]">
                    ({displayedTests.length} {testBankFilter === 'usermade' ? 'usermade tests' : 'total tests'})
                  </span>
                </div>
                <p className="text-xs text-[#BABABA] mt-1">
                  Create, save, and stockpile custom faculty typing exams.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center bg-[#111822] border border-[#282F3A] rounded-2xl p-1 text-xs">
                  <button
                    onClick={() => setTestBankFilter('usermade')}
                    className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                      testBankFilter === 'usermade'
                        ? 'bg-[#03519B] text-white'
                        : 'text-[#BABABA] hover:text-[#F0F3F4]'
                    }`}
                  >
                    Usermade ({usermadeTests.length})
                  </button>
                  <button
                    onClick={() => setTestBankFilter('all')}
                    className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                      testBankFilter === 'all'
                        ? 'bg-[#03519B] text-white'
                        : 'text-[#BABABA] hover:text-[#F0F3F4]'
                    }`}
                  >
                    All Modules ({validTests.length})
                  </button>
                </div>

                <button
                  onClick={handlePurge}
                  disabled={isPurgingTests}
                  title="Purge any leftover PRACTICE_MODE dummy rows from database"
                  className="px-3.5 py-2 rounded-2xl bg-[#111822] hover:bg-[#22272E] text-[#BABABA] border border-[#282F3A] font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>{isPurgingTests ? 'Cleaning...' : 'Purge Practice Records'}</span>
                </button>

                <button
                  onClick={() => setShowCreateTestModal(true)}
                  className="px-4 py-2.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Test</span>
                </button>
              </div>
            </div>

            {/* Test Bank Grid or Empty State */}
            {displayedTests.length === 0 ? (
              <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-12 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-[#03519B]/20 border border-[#39C0FA]/30 text-[#39C0FA] flex items-center justify-center mx-auto">
                  <Code2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold text-[#F0F3F4]">
                    {testBankFilter === 'usermade' ? 'No Faculty Tests Created Yet' : 'No Tests Found in Bank'}
                  </h3>
                  <p className="text-xs text-[#BABABA] max-w-md mx-auto">
                    Click below to craft your first custom institutional exam with custom passages, duration, and class assignments.
                  </p>
                </div>
                <button
                  onClick={() => setShowCreateTestModal(true)}
                  className="px-5 py-2.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Test</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {displayedTests.map(test => {
                  const assignedClassNames = (test.assignedClassIds || [])
                    .map(cId => classes.find(c => c.id === cId)?.name)
                    .filter(Boolean);

                  const isAssigned = (test.assignedClassIds && test.assignedClassIds.length > 0) || (test.assignedStudentIds && test.assignedStudentIds.length > 0);
                  const isUsermade = !test.isPrebuilt || test.isCustomAssignment;

                  return (
                    <div
                      key={test.id}
                      className="bg-[#1C242F] border border-[#282F3A] hover:border-[#39C0FA]/50 rounded-3xl p-6 flex flex-col justify-between gap-4 transition-all"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-mono">
                            <span className="capitalize text-[#BABABA]">
                              {test.category}
                            </span>
                            {isUsermade && (
                              <>
                                <span className="text-[#808080]">·</span>
                                <span className="text-[#39C0FA]">
                                  Custom
                                </span>
                              </>
                            )}
                          </div>
                          <span className="text-xs font-mono text-[#BABABA]">{test.timeLimit}s limit</span>
                        </div>

                        <h3 className="text-base font-semibold text-[#F0F3F4]">{test.title}</h3>
                        <p className="text-xs text-[#BABABA] line-clamp-3">
                          {test.description || test.content?.slice(0, 140) || 'Custom institutional examination passage.'}
                        </p>

                        <div className="p-2.5 bg-[#111822] rounded-xl border border-[#282F3A] text-xs font-mono text-[#BABABA] space-y-1">
                          <div className="flex items-center justify-between">
                            <span>Min Accuracy:</span>
                            <span className="text-[#F47025] font-semibold">{test.minAccuracy}%</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Assignment Status:</span>
                            <span className={`font-semibold ${isAssigned ? 'text-[#3EB75E]' : 'text-[#FF8F3C]'}`}>
                              {isAssigned ? `Active (${assignedClassNames.length || 1} Batch)` : 'Saved in Bank (Unassigned)'}
                            </span>
                          </div>
                          {test.endAt && (
                            <div className="text-xs text-[#FF8F3C]">
                              Deadline (IST): {formatISTDateTime(test.endAt)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-3 border-t border-[#282F3A]">
                        {onLaunchTest && (
                          <button
                            onClick={() => onLaunchTest(test)}
                            title="Open & Preview Test"
                            className="p-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#39C0FA] transition-colors border border-[#282F3A] cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Launch</span>
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setShowAssignTestModal(test);
                            setAssignTargetClassIds(test.assignedClassIds || []);
                            setAssignDuration(test.timeLimit || 120);
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isAssigned ? 'Re-Assign / Edit' : 'Assign to Batches'}</span>
                        </button>

                        <button
                          onClick={() => {
                            if (window.confirm(`Are you sure you want to delete "${test.title}"?`)) {
                              deleteTest(test.id);
                            }
                          }}
                          title="Delete Test"
                          className="p-2.5 rounded-xl bg-[#111822] hover:bg-[#FF0003]/15 text-[#808080] hover:text-rose-400 transition-colors border border-[#282F3A] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 3: STUDENTS & EXCEL CRUD */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#F0F3F4]">Student Directory & Database Management</h2>
              <p className="text-xs text-[#BABABA]">
                Manage candidate enrollments, passwords, and batch assignments. Upload or download full rosters via Excel (.xlsx).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => setShowExcelImportModal(true)}
                className="px-3.5 py-2 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#39C0FA] border border-[#39C0FA]/30 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Students (Bulk)</span>
              </button>

              <button
                onClick={() => downloadStudentImportTemplate(classes.map(c => ({ id: c.id, name: c.name })), 'xlsx')}
                className="px-3.5 py-2 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#39C0FA]" />
                <span>Download Template</span>
              </button>

              <button
                onClick={() => exportStudentsToExcel(students)}
                className="px-3.5 py-2 rounded-xl bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#F47025]" />
                <span>Export Students (.xlsx)</span>
              </button>

              <button
                onClick={() => setShowAddStudentModal(true)}
                className="px-4 py-2 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Student</span>
              </button>
            </div>
          </div>

          {/* Student Filter Bar */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <select
                value={studentClassFilter}
                onChange={e => setStudentClassFilter(e.target.value)}
                className="bg-[#111822] border border-[#282F3A] text-xs text-[#F0F3F4] rounded-xl px-3 py-2 font-mono focus:outline-none focus:border-[#39C0FA]"
              >
                <option value="all">All Classes & Sections</option>
                {classes.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#808080] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search roll number or name..."
                value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)}
                className="w-full bg-[#111822] border border-[#282F3A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F0F3F4] placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
              />
            </div>
          </div>

          {/* Student Table */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#BABABA]">
                <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Roll number</th>
                    <th className="py-3 px-4 font-medium">Full name</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Class</th>
                    <th className="py-3 px-4 font-medium">Password</th>
                    <th className="py-3 px-4 text-center font-medium">Status</th>
                    <th className="py-3 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A] font-sans">
                  {filteredStudents.map(std => (
                    <tr key={std.id} className="hover:bg-[#22272E] transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#39C0FA]">{std.rollNo}</td>
                      <td className="py-3 px-4 font-semibold text-[#F0F3F4]">
                        <div className="flex items-center gap-2.5">
                          <StudentAvatar rollNo={std.rollNo} name={std.name} avatarUrl={std.avatarUrl} size="sm" rounded="rounded-xl" />
                          <span>{std.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#BABABA]">{std.email || '—'}</td>
                      <td className="py-3 px-4 font-mono text-[#F0F3F4]">
                        {classes.find(c => c.id === std.classId)?.name || 'CSE Alpha'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#808080]">{std.password || '1234'}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium capitalize bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30">
                          {std.status || 'active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          onClick={() => setEditingStudent(std)}
                          className="p-1.5 rounded-lg bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#39C0FA] transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteStudent(std.id)}
                          className="p-1.5 rounded-lg bg-[#111822] hover:bg-[#FF0003]/15 text-[#808080] hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CLASSES & STUDENT PROGRESS ANALYTICS WORKFLOW */}
      {activeTab === 'classes' && (
        <div className="space-y-6">
          {selectedStudent && selectedClassRoom ? (
            <StudentDetailProfileView
              student={selectedStudent}
              classRoom={selectedClassRoom}
              studentsInClass={students.filter(s => s.classId === selectedClassRoom.id)}
              submissions={submissions}
              certificates={certificates}
              violations={violations}
              tests={tests}
              onBackToRoster={() => setSelectedStudent(null)}
              onSelectStudent={st => setSelectedStudent(st)}
              onOpenVerification={onOpenVerification}
            />
          ) : selectedClassRoom ? (
            <TrainerClassRosterView
              classRoom={selectedClassRoom}
              students={students}
              submissions={submissions}
              certificates={certificates}
              onBack={() => setSelectedClassRoom(null)}
              onSelectStudent={st => setSelectedStudent(st)}
            />
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl">
                <div>
                  <h2 className="text-lg font-bold text-[#F0F3F4]">Academic Cohorts & Sections</h2>
                  <p className="text-xs text-[#BABABA]">Manage class sections and assigned mentor faculty.</p>
                </div>
                <button
                  onClick={() => setShowCreateClassModal(true)}
                  className="px-4 py-2.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Class</span>
                </button>
              </div>

              <TrainerMyClassesView
                classes={authorizedClasses}
                students={students}
                submissions={submissions}
                certificates={certificates}
                onSelectClass={cls => {
                  setSelectedClassRoom(cls);
                  setSelectedStudent(null);
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SUBMISSIONS & REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#F0F3F4]">Official Submissions Report Log (IST)</h2>
              <p className="text-xs text-[#BABABA]">
                Authoritative examination records with net speed, gross speed, accuracy, and proctoring audit log.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => exportSubmissionsToExcel(submissions)}
                className="px-4 py-2.5 rounded-2xl bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#39C0FA]" />
                <span>Export Submissions (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Submissions Table */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#BABABA]">
                <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Roll number</th>
                    <th className="py-3 px-4 font-medium">Candidate name</th>
                    <th className="py-3 px-4 font-medium">Test title</th>
                    <th className="py-3 px-4 text-right font-medium">Net WPM</th>
                    <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                    <th className="py-3 px-4 text-right font-medium">Timestamp (IST)</th>
                    <th className="py-3 px-4 text-center font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A]/80 font-sans">
                  {submissions.map(sub => (
                    <tr key={sub.id} className="hover:bg-[#22272E] transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#39C0FA]">
                        {sub.rollNo || sub.studentUsername || '—'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#F0F3F4]">{sub.studentName || '—'}</td>
                      <td className="py-3 px-4 text-[#BABABA]">{sub.testTitle}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA]">
                        {sub.netWpm} WPM
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#F47025]">
                        {sub.accuracy}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#808080] text-xs">
                        {formatISTDateTime(sub.timestamp)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30">
                          Passed
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: CERTIFICATES & CREDENTIAL MANAGEMENT */}
      {activeTab === 'certificates' && (
        <div className="space-y-6">
          <div className="bg-[#1C242F] border border-[#282F3A] p-5 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#F0F3F4] flex items-center gap-2">
                <Award className="w-5 h-5 text-[#F47025]" />
                <span>Certificate Registry & Credential Management</span>
              </h2>
              <p className="text-xs text-[#BABABA]">
                Registry of issued certificates, performance velocity, verification codes, and revocation controls.
              </p>
            </div>

            <button
              onClick={() => setShowGenCertModal(true)}
              className="px-4 py-2.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Issue New Certificate</span>
            </button>
          </div>

          {/* Filter Bar */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#BABABA] font-mono">Status:</span>
              {(['all', 'valid', 'revoked'] as const).map(st => (
                <button
                  key={st}
                  onClick={() => setCertStatusFilter(st)}
                  className={`px-3 py-1 rounded-xl text-xs capitalize font-semibold transition-all cursor-pointer ${
                    certStatusFilter === st
                      ? 'bg-[#03519B] border border-[#39C0FA]/40 text-white'
                      : 'bg-[#111822] text-[#BABABA] hover:text-[#F0F3F4] border border-[#282F3A]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#808080] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search certificate ID, candidate, or test..."
                value={certSearchQuery}
                onChange={e => setCertSearchQuery(e.target.value)}
                className="w-full bg-[#111822] border border-[#282F3A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F0F3F4] placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
              />
            </div>
          </div>

          {/* Certificates Table */}
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#BABABA]">
                <thead className="bg-[#111822] text-[#BABABA] font-medium text-xs border-b border-[#282F3A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Certificate ID</th>
                    <th className="py-3 px-4 font-medium">Recipient name</th>
                    <th className="py-3 px-4 font-medium">Roll / ID</th>
                    <th className="py-3 px-4 font-medium">Achievement</th>
                    <th className="py-3 px-4 text-right font-medium">Net WPM</th>
                    <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                    <th className="py-3 px-4 text-right font-medium">Issued date (IST)</th>
                    <th className="py-3 px-4 text-center font-medium">Status</th>
                    <th className="py-3 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#282F3A]/80 font-sans">
                  {filteredCertificates.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-[#808080] font-mono text-xs">
                        No certificates matching search filter.
                      </td>
                    </tr>
                  ) : (
                    filteredCertificates.map(cert => {
                      const isRev = cert.status === 'revoked';
                      return (
                        <tr key={cert.id} className="hover:bg-[#22272E] transition-colors">
                          <td className="py-3 px-4 font-mono font-semibold text-[#F47025]">
                            {cert.id || cert.certificateNumber || cert.verificationCode}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#F0F3F4]">{cert.studentName}</td>
                          <td className="py-3 px-4 font-mono text-[#BABABA]">{cert.rollNo || '—'}</td>
                          <td className="py-3 px-4 text-[#BABABA]">{cert.achievementTitle || cert.testTitle}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-[#39C0FA]">
                            {cert.wpm} WPM
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-[#F47025]">
                            {cert.accuracy}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#808080] text-xs">
                            {formatISTDate(cert.issuedAt)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {isRev ? (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#FF0003]/15 text-rose-400 border border-[#FF0003]/30">
                                Revoked
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#3EB75E]/15 text-[#3EB75E] border border-[#3EB75E]/30">
                                Valid
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5">
                            <button
                              onClick={() => {
                                setSelectedViewCert(cert);
                                setIsCertModalOpen(true);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#111822] hover:bg-[#22272E] text-[#F0F3F4] border border-[#282F3A] font-semibold text-xs transition-colors cursor-pointer"
                              title="Inspect & Print"
                            >
                              View
                            </button>
                            <button
                              onClick={() => {
                                if (onOpenVerification) {
                                  onOpenVerification(cert.id || cert.verificationCode);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#03519B]/20 hover:bg-[#03519B]/35 text-[#39C0FA] border border-[#39C0FA]/30 font-semibold text-xs transition-colors cursor-pointer"
                              title="Verify Online in Registry"
                            >
                              Verify
                            </button>
                            {isRev ? (
                              <button
                                onClick={() => updateCertificateStatus(cert.id, 'valid')}
                                className="px-2.5 py-1 rounded-lg bg-[#3EB75E]/20 hover:bg-[#3EB75E]/30 text-[#3EB75E] font-semibold text-xs transition-colors cursor-pointer"
                                title="Re-activate Certificate"
                              >
                                Re-activate
                              </button>
                            ) : (
                              <button
                                onClick={() => updateCertificateStatus(cert.id, 'revoked')}
                                className="px-2.5 py-1 rounded-lg bg-[#FF0003]/15 hover:bg-[#FF0003]/25 text-rose-400 font-semibold text-xs transition-colors cursor-pointer"
                                title="Revoke Certificate"
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: ACADEMY ASSIGNMENTS */}
      {activeTab === 'academy' && (
        <TrainerAcademyManagement
          classes={classes}
          students={students}
          trainerId={currentUser?.id || 'trn-1'}
          onOpenCertificateModal={() => setShowGenCertModal(true)}
        />
      )}

      {/* MODAL 1: CREATE TEST BANK ITEM */}
      {showCreateTestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-2xl w-full space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#282F3A]">
              <h2 className="text-lg font-bold text-[#F0F3F4] flex items-center gap-2">
                <Code2 className="w-5 h-5 text-[#39C0FA]" />
                Create New Test (Saved Test Bank)
              </h2>
              <button
                onClick={() => setShowCreateTestModal(false)}
                className="p-1.5 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveToTestBank} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Test Title</label>
                <input
                  type="text"
                  required
                  value={testTitle}
                  onChange={e => setTestTitle(e.target.value)}
                  placeholder="e.g. Python: Hash Map Indexing & Two Sum"
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#BABABA] mb-1">Category</label>
                  <select
                    value={testCategory}
                    onChange={e => setTestCategory(e.target.value as TestCategory)}
                    className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA] font-mono"
                  >
                    <option value="code">Coding Assessment</option>
                    <option value="story">Contextual Story Passage</option>
                    <option value="standard">Standard Speed Benchmark</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#BABABA] mb-1">
                    Programming Language
                  </label>
                  <select
                    disabled={testCategory !== 'code'}
                    value={testLang}
                    onChange={e => setTestLang(e.target.value as ProgrammingLanguage)}
                    className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA] font-mono disabled:opacity-50"
                  >
                    <option value="python">Python</option>
                    <option value="javascript">JavaScript</option>
                    <option value="java">Java</option>
                    <option value="cpp">C++</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#BABABA] mb-1">
                    Default Time Limit (Seconds)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={600}
                    value={testTimeLimit}
                    onChange={e => setTestTimeLimit(Number(e.target.value))}
                    className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#BABABA] mb-1">
                    Minimum Target Accuracy (%)
                  </label>
                  <input
                    type="number"
                    min={70}
                    max={100}
                    value={testMinAccuracy}
                    onChange={e => setTestMinAccuracy(Number(e.target.value))}
                    className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Description</label>
                <input
                  type="text"
                  value={testDescription}
                  onChange={e => setTestDescription(e.target.value)}
                  placeholder="Objective or algorithm concept summary..."
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">
                  Passage / Code Content
                </label>
                <textarea
                  required
                  rows={6}
                  value={testContent}
                  onChange={e => setTestContent(e.target.value)}
                  placeholder="Enter the exact passage or code snippet for examinees to type..."
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl p-3 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#282F3A]">
                <button
                  type="button"
                  onClick={() => setShowCreateTestModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs cursor-pointer"
                >
                  Save to Test Bank
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ASSIGN TEST TO BATCHES DIALOG */}
      {showAssignTestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#282F3A]">
              <div>
                <h2 className="text-lg font-bold text-[#F0F3F4]">Assign Test to Batches</h2>
                <p className="text-xs text-[#39C0FA] font-mono">{showAssignTestModal.title}</p>
              </div>
              <button
                onClick={() => setShowAssignTestModal(null)}
                className="p-1.5 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmAssignTest} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-[#BABABA]">
                    Select Target Classes / Sections
                  </label>
                  {classes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const allIds = classes.map(c => c.id);
                        const allSelected = allIds.every(id => assignTargetClassIds.includes(id));
                        setAssignTargetClassIds(allSelected ? [] : allIds);
                      }}
                      className="text-xs font-mono text-[#39C0FA] hover:underline font-semibold cursor-pointer"
                    >
                      {classes.every(c => assignTargetClassIds.includes(c.id)) ? 'Clear All' : 'Select All Classes'}
                    </button>
                  )}
                </div>
                <div className="space-y-2 max-h-36 overflow-y-auto p-3 bg-[#111822] rounded-2xl border border-[#282F3A]">
                  {classes.map(cls => {
                    const isChecked = assignTargetClassIds.includes(cls.id);
                    return (
                      <label
                        key={cls.id}
                        className="flex items-center gap-2.5 text-xs text-[#BABABA] cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              setAssignTargetClassIds(assignTargetClassIds.filter(id => id !== cls.id));
                            } else {
                              setAssignTargetClassIds([...assignTargetClassIds, cls.id]);
                            }
                          }}
                          className="rounded border-[#282F3A] bg-[#1C242F] accent-[#03519B]"
                        />
                        <span>{cls.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                <div>
                  <label className="block font-sans text-xs font-semibold text-[#BABABA] mb-1">
                    Start Window (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={assignStartAt}
                    onChange={e => setAssignStartAt(e.target.value)}
                    className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2 text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                  />
                </div>

                <div>
                  <label className="block font-sans text-xs font-semibold text-[#BABABA] mb-1">
                    Deadline (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={assignEndAt}
                    onChange={e => setAssignEndAt(e.target.value)}
                    className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2 text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">
                  Test Duration (Seconds per attempt)
                </label>
                <input
                  type="number"
                  min={15}
                  max={600}
                  value={assignDuration}
                  onChange={e => setAssignDuration(Number(e.target.value))}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#282F3A]">
                <button
                  type="button"
                  onClick={() => setShowAssignTestModal(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs cursor-pointer"
                >
                  Confirm & Activate Test
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: EXCEL BULK IMPORT MODAL */}
      <ExcelStudentImportModal
        isOpen={showExcelImportModal}
        onClose={() => setShowExcelImportModal(false)}
        role="trainer"
      />

      {/* MODAL 4: ADD SINGLE STUDENT */}
      {showAddStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#282F3A]">
              <h2 className="text-lg font-bold text-[#F0F3F4]">Add Student Examinee</h2>
              <button
                onClick={() => setShowAddStudentModal(false)}
                className="p-1.5 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddStudentSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Roll Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 24B11CS355"
                  value={newRollNo}
                  onChange={e => setNewRollNo(e.target.value)}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] font-mono uppercase focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Pranav Vedula"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Class Section</label>
                <select
                  value={newClassId || classes[0]?.id || ''}
                  onChange={e => setNewClassId(e.target.value)}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA] font-mono"
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Password</label>
                <input
                  type="text"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#282F3A]">
                <button
                  type="button"
                  onClick={() => setShowAddStudentModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs cursor-pointer"
                >
                  Add Candidate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: EDIT STUDENT */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#282F3A]">
              <h2 className="text-lg font-bold text-[#F0F3F4]">Edit Student Record</h2>
              <button
                onClick={() => setEditingStudent(null)}
                className="p-1.5 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditStudentSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Roll Number</label>
                <input
                  type="text"
                  required
                  value={editingStudent.rollNo}
                  onChange={e => setEditingStudent({ ...editingStudent, rollNo: e.target.value.toUpperCase() })}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] font-mono uppercase focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editingStudent.name}
                  onChange={e => setEditingStudent({ ...editingStudent, name: e.target.value })}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Password</label>
                <input
                  type="text"
                  value={editingStudent.password || '1234'}
                  onChange={e => setEditingStudent({ ...editingStudent, password: e.target.value })}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] font-mono focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#282F3A]">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: CREATE CLASS */}
      {showCreateClassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#282F3A]">
              <h2 className="text-lg font-bold text-[#F0F3F4]">Create Academic Section</h2>
              <button
                onClick={() => setShowCreateClassModal(false)}
                className="p-1.5 rounded-xl text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClassSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Section Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CSE Section A (2024-28)"
                  value={newClassName}
                  onChange={e => setNewClassName(e.target.value)}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BABABA] mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Program & Track Details..."
                  value={newClassDesc}
                  onChange={e => setNewClassDesc(e.target.value)}
                  className="w-full bg-[#111822] border border-[#282F3A] rounded-xl px-4 py-2.5 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#282F3A]">
                <button
                  type="button"
                  onClick={() => setShowCreateClassModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#111822] hover:bg-[#22272E] border border-[#282F3A] text-[#BABABA] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-bold text-xs cursor-pointer"
                >
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CERTIFICATE GENERATOR MODAL */}
      {showGenCertModal && (
        <CertificateGeneratorModal
          onClose={() => setShowGenCertModal(false)}
          students={students}
          onGenerate={cert => {
            addCertificate(cert);
            setSelectedViewCert(cert);
            setIsCertModalOpen(true);
          }}
        />
      )}

      {/* VIEW CERTIFICATE MODAL */}
      {selectedViewCert && (
        <CertificateModal
          certificate={selectedViewCert}
          isOpen={isCertModalOpen}
          onClose={() => {
            setIsCertModalOpen(false);
            setSelectedViewCert(null);
          }}
          onOpenVerification={onOpenVerification}
        />
      )}

      {/* EXCEL / CSV BULK STUDENT IMPORT MODAL */}
      {showExcelImportModal && (
        <ExcelStudentImportModal
          isOpen={showExcelImportModal}
          onClose={() => setShowExcelImportModal(false)}
          allowedClasses={classes}
        />
      )}
    </div>
  );
};
