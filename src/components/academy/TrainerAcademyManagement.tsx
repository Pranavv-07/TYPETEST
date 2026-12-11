import React, { useState, useMemo, useEffect } from 'react';
import {
  AcademyCurriculum,
  AcademyLevel,
  AcademyLesson,
  ClassRoom,
  Student,
  AcademyAssignment
} from '../../types';
import {
  getActiveCurriculum,
  saveLessonOverride,
  getStudentAcademyProfile,
  setTrainerOverrideUnlockAll,
  getAcademyAssignments,
  saveAcademyAssignment,
  deleteAcademyAssignment,
  isAcademyGloballyOpen,
  setAcademyGloballyOpen
} from '../../services/academyService';
import { formatISTDateOnly } from '../../utils/dateUtils';
import {
  GraduationCap,
  BookOpen,
  Users,
  Settings,
  Unlock,
  Lock,
  Plus,
  Edit2,
  Check,
  AlertTriangle,
  Target,
  Zap,
  Clock,
  Search,
  CheckCircle2,
  BarChart3,
  Calendar,
  Award,
  Trash2,
  Globe,
  Sliders
} from 'lucide-react';

interface TrainerAcademyManagementProps {
  classes: ClassRoom[];
  students: Student[];
  trainerId: string;
  onOpenCertificateModal?: () => void;
}

export const TrainerAcademyManagement: React.FC<TrainerAcademyManagementProps> = ({
  classes,
  students,
  trainerId,
  onOpenCertificateModal
}) => {
  const [activeTab, setActiveTab] = useState<'curriculum' | 'students' | 'assignments'>('curriculum');
  const [curriculum, setCurriculum] = useState<AcademyCurriculum>(() => getActiveCurriculum());
  const [globallyOpen, setGloballyOpen] = useState<boolean>(() => isAcademyGloballyOpen());

  // Search & Filters
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedClassId, setSelectedClassId] = useState<string>('all');

  // Editing lesson criteria modal / state
  const [editingLesson, setEditingLesson] = useState<AcademyLesson | null>(null);
  const [editMinAcc, setEditMinAcc] = useState<number>(95);
  const [editMinWpm, setEditMinWpm] = useState<number>(20);
  const [editDuration, setEditDuration] = useState<number>(60);

  // Assignment Creation Form State
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignClassId, setAssignClassId] = useState<string>('all');
  const [assignTitle, setAssignTitle] = useState('Typing Academy — Comprehensive Touch Typing Track (All Cohorts)');
  const [assignLevels, setAssignLevels] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [assignStartDate, setAssignStartDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [assignDueDate, setAssignDueDate] = useState(
    new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0]
  );
  const [assignmentsList, setAssignmentsList] = useState<AcademyAssignment[]>(() =>
    getAcademyAssignments()
  );

  // Sync listener across windows & tabs
  useEffect(() => {
    const handleSync = () => {
      setAssignmentsList(getAcademyAssignments());
      setGloballyOpen(isAcademyGloballyOpen());
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('typetest_academy_change', handleSync);

    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('typetest_academy_sync') : null;
    if (channel) {
      channel.onmessage = handleSync;
    }
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('typetest_academy_change', handleSync);
      if (channel) channel.close();
    };
  }, []);

  const handleToggleGlobalAcademy = (open: boolean) => {
    setAcademyGloballyOpen(open);
    setGloballyOpen(open);
    setAssignmentsList(getAcademyAssignments());
  };

  // Student list with computed progress
  const studentsWithProgress = useMemo(() => {
    return students.map(student => {
      const profile = getStudentAcademyProfile(student.id);
      let masteredCount = 0;
      let totalCount = 0;
      let sumWpm = 0;
      let countWpm = 0;
      let sumAcc = 0;
      let countAcc = 0;

      curriculum.levels.forEach(lvl => {
        lvl.lessons.forEach(lsn => {
          totalCount++;
          const p = profile.lessonProgress[lsn.id];
          if (p?.status === 'mastered') masteredCount++;
          if (p?.bestWpm) {
            sumWpm += p.bestWpm;
            countWpm++;
          }
          if (p?.bestAccuracy) {
            sumAcc += p.bestAccuracy;
            countAcc++;
          }
        });
      });

      const avgWpm = countWpm > 0 ? Math.round(sumWpm / countWpm) : 0;
      const avgAcc = countAcc > 0 ? Math.round(sumAcc / countAcc) : 100;
      const completionPercent = totalCount > 0 ? Math.round((masteredCount / totalCount) * 100) : 0;
      const isStruggling = (avgAcc < 90 && countAcc > 0) || (completionPercent < 20 && countWpm > 2);

      return {
        student,
        profile,
        masteredCount,
        totalCount,
        completionPercent,
        avgWpm,
        avgAcc,
        isStruggling,
      };
    });
  }, [students, curriculum]);

  // Filtered students
  const filteredStudents = useMemo(() => {
    return studentsWithProgress.filter(s => {
      const matchesSearch =
        s.student.name.toLowerCase().includes(studentSearch.toLowerCase()) ||
        s.student.rollNo?.toLowerCase().includes(studentSearch.toLowerCase());
      const matchesClass =
        selectedClassId === 'all' || s.student.classId === selectedClassId;
      return matchesSearch && matchesClass;
    });
  }, [studentsWithProgress, studentSearch, selectedClassId]);

  // Save lesson criteria edit
  const handleSaveLessonEdit = () => {
    if (!editingLesson) return;
    saveLessonOverride(editingLesson.id, {
      minAccuracy: editMinAcc,
      minWpm: editMinWpm,
      assessmentDuration: editDuration,
    });
    setCurriculum(getActiveCurriculum());
    setEditingLesson(null);
  };

  // Toggle override unlock for a student
  const handleToggleUnlockAll = (studentId: string, currentVal: boolean) => {
    setTrainerOverrideUnlockAll(studentId, !currentVal);
    // Trigger re-render
    setCurriculum(getActiveCurriculum());
  };

  // Create Assignment
  const handleCreateAssignment = (e: React.FormEvent) => {
    e.preventDefault();
    const targetClass = classes.find(c => c.id === assignClassId);
    const resolvedClassName = assignClassId === 'all' ? 'All Batches & Classes (Global Access)' : (targetClass?.name || 'Assigned Class');

    saveAcademyAssignment({
      title: assignTitle.trim() || 'Typing Academy Track',
      classId: assignClassId,
      className: resolvedClassName,
      trainerId,
      curriculumId: curriculum.id,
      levelIds: assignLevels.length > 0 ? assignLevels : [1, 2, 3, 4, 5, 6, 7],
      lessonIds: [], // Empty means ALL lessons in the selected levels
      minWpm: 20,
      minAccuracy: 95,
      startDate: assignStartDate,
      dueDate: assignDueDate,
      status: 'active',
    });

    setAssignmentsList(getAcademyAssignments());
    if (assignClassId === 'all') {
      setGloballyOpen(true);
      setAcademyGloballyOpen(true);
    }
    setShowAssignModal(false);
  };

  const handleDeleteAssignment = (id: string) => {
    if (confirm('Are you sure you want to remove this academy assignment?')) {
      deleteAcademyAssignment(id);
      setAssignmentsList(getAcademyAssignments());
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
              globallyOpen ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35' : 'bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/35'
            }`}>
              {globallyOpen ? 'Unrestricted practice' : 'Assigned windows only'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4] flex items-center gap-2 mt-1">
            <GraduationCap className="w-6 h-6 text-[#F47025]" />
            Typing Academy Curriculum & Access Control
          </h1>
          <p className="text-xs text-[#BABABA]">
            Configure passing benchmarks (95% min accuracy), assign structured modules to specific classes/batches, and control student access windows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => handleToggleGlobalAcademy(!globallyOpen)}
            className={`px-4 py-2.5 rounded-2xl border font-bold text-xs transition-all flex items-center gap-2 cursor-pointer ${
              globallyOpen
                ? 'bg-[#111822] hover:bg-[#22272E] text-[#BABABA] border-[#282F3A]'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border-emerald-500/35'
            }`}
          >
            {globallyOpen ? <Lock className="w-4 h-4 text-[#FF8F3C]" /> : <Unlock className="w-4 h-4 text-emerald-400" />}
            <span>{globallyOpen ? 'Lock Academy (Schedule Only)' : 'Unlock Academy for All'}</span>
          </button>

          {onOpenCertificateModal && (
            <button
              onClick={onOpenCertificateModal}
              className="px-4 py-2.5 rounded-2xl bg-[#F47025] hover:bg-[#DC601C] text-[#101214] font-bold text-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              <Award className="w-4 h-4 text-[#101214]" />
              <span>Issue Certificate</span>
            </button>
          )}

          <button
            onClick={() => setShowAssignModal(true)}
            className="px-5 py-2.5 rounded-2xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-all flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Assign Module to Class</span>
          </button>
        </div>
      </div>

      {/* Tabs Row */}
      <div className="flex gap-4 border-b border-[#282F3A]">
        <button
          onClick={() => setActiveTab('curriculum')}
          className={`px-2 py-2.5 text-xs font-medium transition-all flex items-center gap-2 border-b-2 cursor-pointer ${
            activeTab === 'curriculum'
              ? 'border-[#39C0FA] text-[#39C0FA] font-semibold'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Curriculum & Benchmarks</span>
        </button>

        <button
          onClick={() => setActiveTab('students')}
          className={`px-2 py-2.5 text-xs font-medium transition-all flex items-center gap-2 border-b-2 cursor-pointer ${
            activeTab === 'students'
              ? 'border-[#39C0FA] text-[#39C0FA] font-semibold'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Student Progress & Overrides</span>
        </button>

        <button
          onClick={() => setActiveTab('assignments')}
          className={`px-2 py-2.5 text-xs font-medium transition-all flex items-center gap-2 border-b-2 cursor-pointer ${
            activeTab === 'assignments'
              ? 'border-[#39C0FA] text-[#39C0FA] font-semibold'
              : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Class Assignments ({assignmentsList.length})</span>
        </button>
      </div>

      {/* TAB 1: CURRICULUM & BENCHMARKS */}
      {activeTab === 'curriculum' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {curriculum.levels.map(lvl => (
              <div key={lvl.id} className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <span className="text-xs font-medium text-[#F47025]">
                      Level {lvl.order || lvl.id}
                    </span>
                    <h3 className="font-semibold text-[#F0F3F4] text-sm">{lvl.title}</h3>
                  </div>
                  <span className="text-xs text-[#808080] font-mono">
                    {lvl.lessons.length} Lessons
                  </span>
                </div>
                <p className="text-xs text-[#BABABA] line-clamp-2">{lvl.description}</p>

                <div className="space-y-2 pt-2 border-t border-[#282F3A]">
                  {lvl.lessons.map(lsn => (
                    <div
                      key={lsn.id}
                      className="p-2.5 rounded-xl bg-[#111822] border border-[#282F3A] flex items-center justify-between text-xs"
                    >
                      <div className="truncate pr-2">
                        <span className="font-mono text-xs text-[#808080] mr-1.5">
                          {lsn.order}.
                        </span>
                        <span className="font-semibold text-[#F0F3F4]">{lsn.title}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono text-[#F47025]">
                          ≥{lsn.minAccuracy || 95}%
                        </span>
                        <button
                          onClick={() => {
                            setEditingLesson(lsn);
                            setEditMinAcc(lsn.minAccuracy || 95);
                            setEditMinWpm(lsn.minWpm || 20);
                            setEditDuration(lsn.assessmentDuration || 60);
                          }}
                          className="p-1 rounded-lg hover:bg-[#22272E] text-[#BABABA] hover:text-[#39C0FA] cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: STUDENT PROGRESS & OVERRIDES */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 justify-between items-center">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-3 text-[#808080]" />
              <input
                type="text"
                placeholder="Search students by name or roll..."
                value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)}
                className="w-full bg-[#111822] border border-[#282F3A] rounded-xl pl-9 pr-3 py-2 text-xs text-[#F0F3F4] placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
              />
            </div>
            <select
              value={selectedClassId}
              onChange={e => setSelectedClassId(e.target.value)}
              className="bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2 text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA] w-full sm:w-auto"
            >
              <option value="all">All Classrooms</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="bg-[#1C242F] border border-[#282F3A] rounded-2xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111822] border-b border-[#282F3A] text-[#BABABA] font-medium text-xs">
                <tr>
                  <th className="p-3.5">Student / Roll</th>
                  <th className="p-3.5">Progress</th>
                  <th className="p-3.5">Mastered</th>
                  <th className="p-3.5">Avg WPM</th>
                  <th className="p-3.5">Avg Accuracy</th>
                  <th className="p-3.5">Override Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#282F3A] font-sans">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center p-8 text-[#808080] font-mono">
                      No student records match search filter.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map(item => (
                    <tr key={item.student.id} className="hover:bg-[#22272E] transition-colors">
                      <td className="p-3.5">
                        <div className="font-semibold text-[#F0F3F4]">{item.student.name}</div>
                        <div className="text-xs font-mono text-[#39C0FA]">{item.student.rollNo}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="w-28 bg-[#111822] rounded-full h-2 border border-[#282F3A] overflow-hidden mb-1">
                          <div
                            className="bg-[#39C0FA] h-full rounded-full transition-all"
                            style={{ width: `${item.completionPercent}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono text-[#BABABA]">
                          {item.completionPercent}% completed
                        </span>
                      </td>
                      <td className="p-3.5 font-mono text-[#F0F3F4]">
                        {item.masteredCount} / {item.totalCount}
                      </td>
                      <td className="p-3.5 font-mono font-semibold text-[#39C0FA]">
                        {item.avgWpm} WPM
                      </td>
                      <td className="p-3.5 font-mono">
                        <span className={`px-2 py-0.5 rounded ${
                          item.avgAcc >= 95
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/30'
                        }`}>
                          {item.avgAcc}%
                        </span>
                      </td>
                      <td className="p-3.5">
                        <button
                          onClick={() =>
                            handleToggleUnlockAll(item.student.id, Boolean(item.profile.trainerOverrideUnlockAll))
                          }
                          className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                            item.profile.trainerOverrideUnlockAll
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                              : 'bg-[#111822] text-[#BABABA] border-[#282F3A] hover:text-[#F0F3F4]'
                          }`}
                        >
                          {item.profile.trainerOverrideUnlockAll ? (
                            <>
                              <Unlock className="w-3 h-3 text-emerald-400" />
                              <span>Unlocked All</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3 text-[#808080]" />
                              <span>Sequential Lock</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ASSIGNMENTS */}
      {activeTab === 'assignments' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-[#F0F3F4] text-sm">Active Class Academy Assignments</h3>
            <button
              onClick={() => setShowAssignModal(true)}
              className="px-4 py-2 bg-[#03519B] hover:bg-[#0464BC] text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Assignment</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignmentsList.length === 0 ? (
              <div className="col-span-2 p-10 text-center bg-[#1C242F] border border-[#282F3A] rounded-2xl text-[#808080] font-mono text-xs">
                No active academy assignments created yet. Click above to assign modules to classes.
              </div>
            ) : (
              assignmentsList.map(a => (
                <div key={a.id} className="bg-[#1C242F] border border-[#282F3A] rounded-2xl p-5 space-y-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-xs font-medium text-[#39C0FA]">
                        {a.className}
                      </span>
                      <h4 className="font-semibold text-[#F0F3F4] text-sm mt-1">{a.title}</h4>
                    </div>
                    <button
                      onClick={() => handleDeleteAssignment(a.id)}
                      className="p-1.5 rounded-lg text-[#808080] hover:text-rose-400 hover:bg-[#22272E] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono text-[#BABABA] bg-[#111822] p-3 rounded-xl border border-[#282F3A]">
                    <div>
                      <span className="text-[#808080] block">Start Date:</span>
                      <span className="text-[#F0F3F4]">{formatISTDateOnly(a.startDate)}</span>
                    </div>
                    <div>
                      <span className="text-[#808080] block">Due Date:</span>
                      <span className="text-[#F47025] font-semibold">{formatISTDateOnly(a.dueDate)}</span>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-[#282F3A] flex justify-between">
                      <span>Assigned Levels:</span>
                      <span className="text-[#F0F3F4]">
                        {a.levelIds?.length ? `Levels ${a.levelIds.join(', ')}` : 'All Levels'}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* BENCHMARK EDIT MODAL */}
      {editingLesson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85">
          <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5">
            <div>
              <span className="text-xs font-medium text-[#F47025]">
                Customize passing criteria
              </span>
              <h3 className="text-lg font-semibold text-[#F0F3F4]">{editingLesson.title}</h3>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-mono text-[#BABABA] block mb-1">
                  Minimum Required Accuracy (%)
                </label>
                <input
                  type="number"
                  min={80}
                  max={100}
                  value={editMinAcc}
                  onChange={e => setEditMinAcc(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="text-xs font-mono text-[#BABABA] block mb-1">
                  Minimum Required Speed (WPM)
                </label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={editMinWpm}
                  onChange={e => setEditMinWpm(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="text-xs font-mono text-[#BABABA] block mb-1">
                  Assessment Duration (Seconds)
                </label>
                <input
                  type="number"
                  min={30}
                  max={600}
                  value={editDuration}
                  onChange={e => setEditDuration(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setEditingLesson(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveLessonEdit}
                className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                Save Benchmark Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE ASSIGNMENT MODAL */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101214]/85">
          <form
            onSubmit={handleCreateAssignment}
            className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-5"
          >
            <div>
              <span className="text-xs font-medium text-[#F47025]">
                Class curriculum assignment
              </span>
              <h3 className="text-xl font-semibold text-[#F0F3F4]">
                Assign Typing Academy Track
              </h3>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-mono text-[#BABABA] block mb-1">
                  Assignment Title
                </label>
                <input
                  type="text"
                  required
                  value={assignTitle}
                  onChange={e => setAssignTitle(e.target.value)}
                  className="w-full p-3 rounded-2xl bg-[#111822] border border-[#282F3A] text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                />
              </div>

              <div>
                <label className="text-xs font-mono text-[#BABABA] block mb-1">
                  Target Class / Cohort
                </label>
                <select
                  value={assignClassId}
                  onChange={e => {
                    const val = e.target.value;
                    setAssignClassId(val);
                    if (val === 'all') {
                      setAssignTitle('Typing Academy — Comprehensive Touch Typing Track (All Cohorts)');
                      setAssignLevels([1, 2, 3, 4, 5, 6, 7]);
                    } else {
                      const c = classes.find(item => item.id === val);
                      setAssignTitle(`Typing Academy — ${c?.name || 'Cohort'} Track`);
                    }
                  }}
                  className="w-full p-3 rounded-2xl bg-[#111822] border border-[#282F3A] text-xs text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA] font-mono"
                >
                  <option value="all">🌟 All Batches & Classes (Global Access for All Students)</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {assignClassId === 'all' && (
                  <p className="text-xs text-[#39C0FA] mt-1 flex items-center gap-1 font-mono">
                    <span>This unlocks and assigns the curriculum for all enrolled students across departments.</span>
                  </p>
                )}
              </div>

              {/* Curriculum Level Selector */}
              <div className="space-y-2 pt-1 border-t border-[#282F3A]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono text-[#BABABA]">
                    Included Levels ({assignLevels.length} of 7 Selected)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (assignLevels.length === 7) {
                        setAssignLevels([1]);
                      } else {
                        setAssignLevels([1, 2, 3, 4, 5, 6, 7]);
                      }
                    }}
                    className="text-xs font-mono text-[#39C0FA] hover:underline font-semibold cursor-pointer"
                  >
                    {assignLevels.length === 7 ? 'Deselect All' : 'Select All 7 Levels'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 1, name: 'L1: Home Row' },
                    { id: 2, name: 'L2: Top Row' },
                    { id: 3, name: 'L3: Bottom Row' },
                    { id: 4, name: 'L4: Numbers' },
                    { id: 5, name: 'L5: Symbols' },
                    { id: 6, name: 'L6: Code Syntax' },
                    { id: 7, name: 'L7: Speed Capstone' },
                  ].map(lvl => {
                    const isSelected = assignLevels.includes(lvl.id);
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            if (assignLevels.length > 1) {
                              setAssignLevels(assignLevels.filter(id => id !== lvl.id));
                            }
                          } else {
                            setAssignLevels([...assignLevels, lvl.id].sort((a, b) => a - b));
                          }
                        }}
                        className={`p-2 rounded-xl text-left text-xs font-mono transition-all border cursor-pointer ${
                          isSelected
                            ? 'bg-[#03519B] text-white border-[#39C0FA]/50 font-semibold'
                            : 'bg-[#111822] text-[#808080] border-[#282F3A] hover:border-[#39C0FA]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span>{lvl.name}</span>
                          {isSelected && <span className="text-xs text-[#39C0FA] font-semibold">✓</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono text-[#BABABA] block mb-1">
                    Start Date (IST)
                  </label>
                  <input
                    type="date"
                    required
                    value={assignStartDate}
                    onChange={e => setAssignStartDate(e.target.value)}
                    className="w-full p-3 rounded-2xl bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                  />
                </div>
                <div>
                  <label className="text-xs font-mono text-[#BABABA] block mb-1">
                    Due Date (IST)
                  </label>
                  <input
                    type="date"
                    required
                    value={assignDueDate}
                    onChange={e => setAssignDueDate(e.target.value)}
                    className="w-full p-3 rounded-2xl bg-[#111822] border border-[#282F3A] text-xs font-mono text-[#F0F3F4] focus:outline-none focus:border-[#39C0FA]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#BABABA] hover:text-[#F0F3F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                Assign to Class
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
