import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from 'react';
import {
  User,
  Student,
  Trainer,
  ClassRoom,
  TypingTest,
  TypingSubmission,
  StudentCertificate,
  TestReport,
  Department,
  Batch,
  AdminUser,
  ViolationRecord,
  AuditLogEntry,
  PlatformModuleKey,
  ModuleControlConfig
} from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  authenticateWithDatabase,
  fetchDepartments,
  createDepartment as apiCreateDept,
  updateDepartment as apiUpdateDept,
  deleteDepartment as apiDeleteDept,
  fetchBatches,
  createBatch as apiCreateBatch,
  updateBatch as apiUpdateBatch,
  deleteBatch as apiDeleteBatch,
  fetchClasses,
  createClass as apiCreateClass,
  updateClass as apiUpdateClass,
  deleteClass as apiDeleteClass,
  fetchStudents,
  createStudent as apiCreateStudent,
  updateStudent as apiUpdateStudent,
  deleteStudent as apiDeleteStudent,
  bulkImportStudents,
  fetchTrainers,
  createTrainer as apiCreateTrainer,
  updateTrainer as apiUpdateTrainer,
  deleteTrainer as apiDeleteTrainer,
  fetchTests,
  createTest as apiCreateTest,
  updateTest as apiUpdateTest,
  deleteTest as apiDeleteTest,
  fetchSubmissions,
  resetStudentAttemptAtomic,
  fetchViolations,
  fetchCertificates,
  fetchAuditLogs,
  recordAuditLog,
  fetchAdmins,
  createAdminUser,
  startTestAttemptAtomic,
  checkpointAttempt as apiCheckpointAttempt,
  recordViolation as apiRecordViolation,
  submitTestAttemptAtomic,
  addMemoryCertificate,
  createCertificateRecord,
  updateCertificateStatusInDatabase,
  generateUniqueCertificateId,
  isValidUUID,
  isFallbackAccountId
} from '../services/supabaseService';
import { syncAcademyFromCloud } from '../services/academyService';
import { soundController } from '../utils/audio';

interface AppContextType {
  currentUser: User | null;
  departments: Department[];
  batches: Batch[];
  classes: ClassRoom[];
  students: Student[];
  trainers: Trainer[];
  admins: AdminUser[];
  tests: TypingTest[];
  submissions: TypingSubmission[];
  certificates: StudentCertificate[];
  violations: ViolationRecord[];
  auditLogs: AuditLogEntry[];
  reports: TestReport[];
  soundEnabled: boolean;
  theme: 'light' | 'dark';
  isLoading: boolean;
  isDatabaseConnected: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  refreshData: () => Promise<void>;
  login: (identifier: string, pass: string) => Promise<{ success: boolean; user?: User; message?: string }>;
  logout: () => void;
  // Departments
  createDepartment: (dept: Omit<Department, 'id' | 'createdAt'>) => Promise<Department>;
  updateDepartment: (id: string, updates: Partial<Department>) => Promise<void>;
  deleteDepartment: (id: string) => Promise<void>;
  // Batches
  createBatch: (batch: Omit<Batch, 'id' | 'createdAt'>) => Promise<Batch>;
  updateBatch: (id: string, updates: Partial<Batch>) => Promise<void>;
  deleteBatch: (id: string) => Promise<void>;
  // Classes
  createClass: (name: string, description?: string, deptId?: string, batchId?: string) => Promise<ClassRoom>;
  updateClass: (id: string, updates: Partial<ClassRoom>) => Promise<void>;
  deleteClass: (id: string) => Promise<void>;
  addStudentsToClass: (classId: string, studentIds: string[]) => Promise<void>;
  // Students
  addStudent: (studentData: Omit<Student, 'id' | 'createdAt'>) => Promise<Student>;
  updateStudent: (studentId: string, updatedData: Partial<Student>) => Promise<void>;
  deleteStudent: (studentId: string) => Promise<void>;
  bulkAddStudents: (newStudents: Omit<Student, 'id' | 'createdAt'>[]) => Promise<number>;
  // Trainers
  addTrainer: (trainerData: Omit<Trainer, 'id' | 'createdAt'>) => Promise<Trainer>;
  updateTrainer: (trainerId: string, updatedData: Partial<Trainer>) => Promise<void>;
  deleteTrainer: (trainerId: string) => Promise<void>;
  // Admins
  addAdmin: (adminData: Omit<AdminUser, 'id' | 'createdAt'>) => Promise<AdminUser>;
  // Tests
  createCustomTest: (testData: Omit<TypingTest, 'id' | 'isPrebuilt'>) => Promise<TypingTest>;
  updateCustomTest: (testId: string, updatedData: Partial<TypingTest>) => Promise<void>;
  deleteTest: (testId: string) => Promise<void>;
  assignTestToClasses: (testId: string, classIds: string[]) => Promise<void>;
  toggleTestAssignment: (testId: string, classId: string) => Promise<void>;
  // Submissions & Attempts
  recordSubmission: (submissionData: Omit<TypingSubmission, 'id' | 'timestamp'>) => Promise<TypingSubmission | null>;
  startAttempt: (testId: string, studentId: string) => Promise<{ success: boolean; attempt?: any; message?: string }>;
  checkpoint: (attemptId: string, metrics: any) => Promise<boolean>;
  logViolation: (attemptId: string, studentId: string, violationType: ViolationRecord['violationType'], meta?: any) => Promise<void>;
  submitAttempt: (attemptId: string, submissionData: Omit<TypingSubmission, 'id' | 'timestamp'>) => Promise<{ success: boolean; submission?: TypingSubmission; certificate?: StudentCertificate; message?: string }>;
  resetStudentAttempt: (testId: string, studentId: string, reason?: string) => Promise<void>;
  // Reports & Certificates
  generateTestReport: (testId: string) => TestReport;
  deleteReport: (reportId: string) => void;
  getStudentCertificates: (studentId: string) => StudentCertificate[];
  downloadReportCSV: (report: TestReport) => void;
  addCertificate: (cert: StudentCertificate) => Promise<void>;
  updateCertificateStatus: (certId: string, status: 'valid' | 'revoked' | 'expired') => Promise<void>;
  deleteCertificate: (certId: string) => Promise<void>;
  issueManualCertificate: (certData: {
    studentId?: string;
    studentName: string;
    rollNo?: string;
    achievementTitle: string;
    wpm: number;
    accuracy: number;
    testTitle: string;
    issuingAuthority?: string;
  }) => Promise<StudentCertificate>;
  // Module / Feature Controls
  moduleControls: Record<PlatformModuleKey, ModuleControlConfig>;
  toggleModule: (moduleKey: PlatformModuleKey, disabled?: boolean, customMessage?: string) => void;
  isModuleDisabled: (moduleKey: PlatformModuleKey) => boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const USER_SESSION_KEY = 'testtype_session_user';
const SOUND_KEY = 'testtype_sound_v2';
const THEME_KEY = 'testtype_theme_v1';
const MODULE_CONTROLS_KEY = 'testtype_module_controls_v3';

const DEFAULT_MODULE_CONTROLS: Record<PlatformModuleKey, ModuleControlConfig> = {
  multiplayer: {
    key: 'multiplayer',
    name: 'Multiplayer Arena',
    description: 'Real-time head-to-head competitive typing battles and live race tracks.',
    disabled: true,
    statusMessage: 'Multiplayer Arena is currently disabled by institutional administration. Please focus on your practice and assessments.',
    badgeText: 'Under Development'
  },
  academy: {
    key: 'academy',
    name: 'Touch Typing Academy',
    description: 'Progressive key-by-key structured learning curriculum with accuracy drills.',
    disabled: false,
    statusMessage: 'Touch Typing Academy is temporarily paused by institutional administration.',
    badgeText: 'Curriculum'
  },
  leaderboard: {
    key: 'leaderboard',
    name: 'Public Leaderboard',
    description: 'Global and institutional speed rankings and hall of fame.',
    disabled: false,
    statusMessage: 'Public Leaderboards are temporarily paused during active examination sessions.',
    badgeText: 'Rankings'
  },
  tests: {
    key: 'tests',
    name: 'Explore Tests Directory',
    description: 'Public catalog of prose, speed paragraphs, and code typing exercises.',
    disabled: false,
    statusMessage: 'Public Tests directory is temporarily paused during active examinations.',
    badgeText: 'Catalog'
  },
  arena: {
    key: 'arena',
    name: 'Practice Arena',
    description: 'Core adaptive typing test arena with instant speed calculation.',
    disabled: false,
    statusMessage: 'Practice Arena is temporarily unavailable.',
    badgeText: 'Core'
  },
  verify: {
    key: 'verify',
    name: 'Certificate Verification',
    description: 'Authoritative public database certificate validation portal.',
    disabled: false,
    statusMessage: 'Public certificate verification is currently undergoing maintenance.',
    badgeText: 'Portal'
  }
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const isDatabaseConnected = isSupabaseConfigured();

  // Active user in session
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = sessionStorage.getItem(USER_SESSION_KEY) || localStorage.getItem(USER_SESSION_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error(e);
    }
    return null;
  });

  // Institutional data collections backed by Supabase
  const [departments, setDepartments] = useState<Department[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [tests, setTests] = useState<TypingTest[]>([]);
  const [submissions, setSubmissions] = useState<TypingSubmission[]>([]);
  const [certificates, setCertificates] = useState<StudentCertificate[]>([]);
  const [violations, setViolations] = useState<ViolationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [reports, setReports] = useState<TestReport[]>([]);

  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_KEY);
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage error
    }
    return 'dark';
  });

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage error
    }
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme: 'light' | 'dark') => {
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState(prev => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const mergeModuleControls = (
    raw: unknown,
    base: Record<PlatformModuleKey, ModuleControlConfig> = DEFAULT_MODULE_CONTROLS
  ): Record<PlatformModuleKey, ModuleControlConfig> => {
    const result = { ...DEFAULT_MODULE_CONTROLS };
    (Object.keys(DEFAULT_MODULE_CONTROLS) as PlatformModuleKey[]).forEach(key => {
      const baseEntry = base[key] || DEFAULT_MODULE_CONTROLS[key];
      const incoming =
        raw && typeof raw === 'object' && key in (raw as Record<string, unknown>)
          ? (raw as Record<string, Partial<ModuleControlConfig>>)[key]
          : undefined;
      result[key] = {
        ...DEFAULT_MODULE_CONTROLS[key],
        ...baseEntry,
        ...(incoming && typeof incoming === 'object'
          ? {
              ...(typeof incoming.disabled === 'boolean' ? { disabled: incoming.disabled } : {}),
              ...(typeof incoming.statusMessage === 'string' && incoming.statusMessage.trim()
                ? { statusMessage: incoming.statusMessage.trim() }
                : {}),
            }
          : {}),
      };
    });
    return result;
  };

  const serializeModuleOverrides = (
    controls: Record<PlatformModuleKey, ModuleControlConfig>
  ): Record<string, { disabled: boolean; statusMessage: string }> => {
    const out: Record<string, { disabled: boolean; statusMessage: string }> = {};
    (Object.keys(DEFAULT_MODULE_CONTROLS) as PlatformModuleKey[]).forEach(key => {
      const entry = controls[key] || DEFAULT_MODULE_CONTROLS[key];
      out[key] = {
        disabled: Boolean(entry.disabled),
        statusMessage: entry.statusMessage || DEFAULT_MODULE_CONTROLS[key].statusMessage,
      };
    });
    return out;
  };

  // Feature / Module Controls State
  const initialModuleState = (() => {
    try {
      const saved = localStorage.getItem(MODULE_CONTROLS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && 'controls' in parsed) {
          return {
            controls: mergeModuleControls(parsed.controls),
            updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
          };
        }
        return { controls: mergeModuleControls(parsed), updatedAt: 0 };
      }
    } catch (e) {
      console.error('Failed to load module controls from localStorage:', e);
    }
    return { controls: DEFAULT_MODULE_CONTROLS, updatedAt: 0 };
  })();

  const [moduleControls, setModuleControlsState] = useState<Record<PlatformModuleKey, ModuleControlConfig>>(
    () => initialModuleState.controls
  );

  const moduleControlsRef = useRef(moduleControls);
  moduleControlsRef.current = moduleControls;
  const lastModuleUpdatedAtRef = useRef<number>(initialModuleState.updatedAt);

  const persistControlsLocally = (
    updated: Record<PlatformModuleKey, ModuleControlConfig>,
    updatedAt: number
  ) => {
    try {
      localStorage.setItem(
        MODULE_CONTROLS_KEY,
        JSON.stringify({ controls: updated, updatedAt })
      );
    } catch (err) {
      console.error('Failed to save module controls locally:', err);
    }
  };

  const applyRemoteControlsIfNewer = useCallback(
    (rawControls: unknown, remoteUpdatedAt: number) => {
      if (!rawControls || typeof rawControls !== 'object') return;
      if (Object.keys(rawControls as Record<string, unknown>).length === 0) return;
      if (remoteUpdatedAt > 0 && remoteUpdatedAt <= lastModuleUpdatedAtRef.current) return;

      const merged = mergeModuleControls(rawControls, DEFAULT_MODULE_CONTROLS);
      const nextTs = remoteUpdatedAt > 0 ? remoteUpdatedAt : Date.now();
      lastModuleUpdatedAtRef.current = nextTs;
      moduleControlsRef.current = merged;
      setModuleControlsState(merged);
      persistControlsLocally(merged, nextTs);
    },
    []
  );

  const toggleModule = (moduleKey: PlatformModuleKey, disabled?: boolean, customMessage?: string) => {
    const prev = moduleControlsRef.current;
    const current = prev[moduleKey] || DEFAULT_MODULE_CONTROLS[moduleKey];
    const nextDisabled = typeof disabled === 'boolean' ? disabled : current.disabled;
    const trimmedMessage = typeof customMessage === 'string' ? customMessage.trim() : undefined;
    const now = Date.now();

    const updated: Record<PlatformModuleKey, ModuleControlConfig> = {
      ...prev,
      [moduleKey]: {
        ...DEFAULT_MODULE_CONTROLS[moduleKey],
        ...current,
        disabled: nextDisabled,
        ...(trimmedMessage ? { statusMessage: trimmedMessage } : {})
      }
    };

    lastModuleUpdatedAtRef.current = now;
    moduleControlsRef.current = updated;
    setModuleControlsState(updated);
    persistControlsLocally(updated, now);

    const overrides = serializeModuleOverrides(updated);

    // 1. Notify other tabs in the same browser
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const bc = new BroadcastChannel('testtype_module_controls_v3');
        bc.postMessage({ controls: updated, updatedAt: now });
        bc.close();
      }
    } catch {
      // Ignore BroadcastChannel unavailability
    }

    // 2. Persist to Express server API (when Node backend is running)
    fetch('/api/module-controls', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moduleKey,
        disabled: nextDisabled,
        ...(trimmedMessage ? { statusMessage: trimmedMessage } : {}),
        controls: overrides,
        updatedAt: now,
      }),
    }).catch(() => {
      // Safe fallback when hosted statically
    });

    // 3. Persist durably to Supabase audit_logs so ALL browsers, devices, and deployments stay in sync
    if (isDatabaseConnected) {
      void Promise.resolve(
        supabase.from('audit_logs').insert({
          admin_id: currentUser && isValidUUID(currentUser.id) ? currentUser.id : null,
          admin_name: currentUser?.name || 'Admin',
          action: 'MODULE_CONTROL_UPDATE',
          entity_type: 'module_controls',
          entity_id: moduleKey,
          details: {
            moduleKey,
            disabled: nextDisabled,
            ...(trimmedMessage ? { statusMessage: trimmedMessage } : {}),
            controls: overrides,
            updatedAt: now,
          },
        })
      ).catch((err) => {
        console.warn('Supabase module controls persist failed:', err);
      });
    }
  };

  useEffect(() => {
    let active = true;

    const syncModuleControls = async () => {
      const requestStartedAt = Date.now();
      let bestControls: unknown = null;
      let bestUpdatedAt = lastModuleUpdatedAtRef.current;

      // Check Node server API
      try {
        const res = await fetch('/api/module-controls', { cache: 'no-store' });
        if (res.ok && active) {
          const data = await res.json();
          const ts = typeof data?.updatedAt === 'number' && Number.isFinite(data.updatedAt) ? data.updatedAt : 0;
          if (data?.controls && typeof data.controls === 'object' && Object.keys(data.controls).length > 0 && ts > bestUpdatedAt) {
            bestControls = data.controls;
            bestUpdatedAt = ts;
          }
        }
      } catch {
        // Ignore when static host or offline
      }

      // Check durable Supabase audit_logs table
      if (isDatabaseConnected && active) {
        try {
          const { data, error } = await supabase
            .from('audit_logs')
            .select('details, created_at')
            .eq('action', 'MODULE_CONTROL_UPDATE')
            .eq('entity_type', 'module_controls')
            .order('created_at', { ascending: false })
            .limit(1);

          if (!error && Array.isArray(data) && data.length > 0) {
            const row = data[0] as { details?: Record<string, unknown>; created_at?: string };
            const details = row.details;
            const createdMs = row.created_at ? Date.parse(row.created_at) : 0;
            const ts =
              typeof details?.updatedAt === 'number' && Number.isFinite(details.updatedAt)
                ? details.updatedAt
                : Number.isFinite(createdMs)
                ? createdMs
                : 0;
            if (details?.controls && typeof details.controls === 'object' && ts > bestUpdatedAt) {
              bestControls = details.controls;
              bestUpdatedAt = ts;
            }
          }
        } catch {
          // Ignore network timeout to Supabase
        }
      }

      if (!active) return;
      // Never overwrite a local toggle clicked while this sync was in flight
      if (lastModuleUpdatedAtRef.current > requestStartedAt) return;
      if (bestControls && bestUpdatedAt > lastModuleUpdatedAtRef.current) {
        applyRemoteControlsIfNewer(bestControls, bestUpdatedAt);
      }
    };

    void syncModuleControls();

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== MODULE_CONTROLS_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed && typeof parsed === 'object' && 'controls' in parsed) {
          applyRemoteControlsIfNewer(parsed.controls, Number(parsed.updatedAt) || Date.now());
        } else {
          applyRemoteControlsIfNewer(parsed, Date.now());
        }
      } catch (err) {
        console.error('Failed to sync module controls from storage:', err);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncModuleControls();
      }
    };

    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel('testtype_module_controls_v3');
      bc.onmessage = (e) => {
        if (e.data?.controls) {
          applyRemoteControlsIfNewer(e.data.controls, Number(e.data.updatedAt) || Date.now());
        }
      };
    }

    // Instant cross-device sync via Supabase Realtime when connected
    let rtChannel: ReturnType<typeof supabase.channel> | null = null;
    if (isDatabaseConnected) {
      try {
        rtChannel = supabase
          .channel('module-controls-live')
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'audit_logs',
              filter: 'entity_type=eq.module_controls',
            },
            (payload) => {
              const row = payload.new as { action?: string; details?: Record<string, unknown>; created_at?: string };
              if (row?.action === 'MODULE_CONTROL_UPDATE' && row.details?.controls) {
                const ts =
                  typeof row.details.updatedAt === 'number' && Number.isFinite(row.details.updatedAt)
                    ? row.details.updatedAt
                    : row.created_at
                    ? Date.parse(row.created_at)
                    : Date.now();
                applyRemoteControlsIfNewer(row.details.controls, ts);
              }
            }
          )
          .subscribe();
      } catch {
        // Polling & focus listeners cover environments without realtime websockets
      }
    }

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', syncModuleControls);
    document.addEventListener('visibilitychange', handleVisibility);
    const pollTimer = setInterval(syncModuleControls, 15_000);

    return () => {
      active = false;
      clearInterval(pollTimer);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', syncModuleControls);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bc) bc.close();
      if (rtChannel) {
        supabase.removeChannel(rtChannel).catch(() => {});
      }
    };
  }, [applyRemoteControlsIfNewer, isDatabaseConnected]);

  const isModuleDisabled = (moduleKey: PlatformModuleKey): boolean => {
    return Boolean(moduleControls[moduleKey]?.disabled);
  };

  const setSoundEnabled = (enabled: boolean) => {
    setSoundEnabledState(enabled);
    soundController.enabled = enabled;
    localStorage.setItem(SOUND_KEY, JSON.stringify(enabled));
  };

  // Synchronize active session user
  useEffect(() => {
    if (currentUser) {
      sessionStorage.setItem(USER_SESSION_KEY, JSON.stringify(currentUser));
      localStorage.setItem(USER_SESSION_KEY, JSON.stringify(currentUser));
    } else {
      sessionStorage.removeItem(USER_SESSION_KEY);
      localStorage.removeItem(USER_SESSION_KEY);
    }
  }, [currentUser]);

  // Load authoritative institutional dataset from Supabase / Service
  const refreshData = useCallback(async () => {
    try {
      const [
        deptsData,
        batchesData,
        classesData,
        studentsData,
        trainersData,
        adminsData,
        testsData,
        subsData,
        certsData,
        violsData,
        logsData
      ] = await Promise.all([
        fetchDepartments(),
        fetchBatches(),
        fetchClasses(),
        fetchStudents(),
        fetchTrainers(),
        fetchAdmins(),
        fetchTests(),
        fetchSubmissions(),
        fetchCertificates(),
        fetchViolations(),
        fetchAuditLogs()
      ]);

      setDepartments(deptsData);
      setBatches(batchesData);
      setClasses(classesData);
      setStudents(studentsData);
      setTrainers(trainersData);
      setAdmins(adminsData);
      setTests(testsData);
      setSubmissions(subsData);
      setCertificates(certsData);
      setViolations(violsData);
      setAuditLogs(logsData);

      // Sync Academy curriculum access, assignments, and global open state from cloud
      syncAcademyFromCloud().catch(e => console.warn('Academy cloud sync:', e));
    } catch (err) {
      console.error('Failed to load institutional records:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);


  // Validate session on load without false logouts on fallback IDs or transient errors
  useEffect(() => {
    const validateSession = async () => {
      if (!currentUser || !isDatabaseConnected) return;
      if (!isValidUUID(currentUser.id)) {
        return;
      }

      try {
        const { data, error } = await supabase
          .from(currentUser.role + 's')
          .select('status')
          .eq('id', currentUser.id)
          .maybeSingle();

        if (error) {
          console.warn('Session validation skipped due to transient DB/network error:', error.message);
          return;
        }

        if (!data) {
          if (!isFallbackAccountId(currentUser.id)) {
            console.warn('Session account no longer exists in database, logging out');
            logout();
          }
          return;
        }

        if (data.status && data.status !== 'active') {
          console.warn('Account status is no longer active, logging out');
          logout();
        }
      } catch (err) {
        console.warn('Session validation error (keeping active session):', err);
      }
    };

    validateSession();
  }, []);


  // Supabase Realtime Subscriptions (For live proctoring and examiner dashboards)
  useEffect(() => {
    if (!isDatabaseConnected) return;

    let subTimeout: any = null;
    let violTimeout: any = null;
    let testTimeout: any = null;

    const debouncedFetchSubmissions = () => {
      clearTimeout(subTimeout);
      subTimeout = setTimeout(() => {
        fetchSubmissions().then(setSubmissions).catch(console.error);
      }, 1200);
    };

    const debouncedFetchViolations = () => {
      clearTimeout(violTimeout);
      violTimeout = setTimeout(() => {
        fetchViolations().then(setViolations).catch(console.error);
      }, 1200);
    };

    const debouncedFetchTests = () => {
      clearTimeout(testTimeout);
      testTimeout = setTimeout(() => {
        fetchTests().then(setTests).catch(console.error);
      }, 800);
    };

    const isStaff = currentUser?.role === 'admin' || currentUser?.role === 'trainer';
    const channelName = `public:changes_${isStaff ? 'staff_' + (currentUser?.id || 'admin') : 'student'}`;
    const channel = supabase.channel(channelName);

    if (isStaff) {
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'attempts' }, debouncedFetchSubmissions)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'violations' }, debouncedFetchViolations);
    }

    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tests' }, debouncedFetchTests)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'test_assignments' }, debouncedFetchTests);

    channel.subscribe();

    return () => {
      clearTimeout(subTimeout);
      clearTimeout(violTimeout);
      clearTimeout(testTimeout);
      supabase.removeChannel(channel);
    };
  }, [isDatabaseConnected, currentUser?.role, currentUser?.id]);

  // ==========================================================================
  // AUTHENTICATION
  // ==========================================================================
  const login = async (identifier: string, pass: string): Promise<{ success: boolean; user?: User; message?: string }> => {
    const res = await authenticateWithDatabase(identifier, pass);
    if (res.success && res.user) {
      setCurrentUser(res.user);
      return { success: true, user: res.user };
    }
    return {
      success: false,
      message: res.message || 'Invalid username or password.'
    };
  };

  const logout = () => {
    sessionStorage.removeItem(USER_SESSION_KEY);
    localStorage.removeItem(USER_SESSION_KEY);
    setCurrentUser(null);
  };

  // ==========================================================================
  // DEPARTMENTS
  // ==========================================================================
  const createDepartment = async (dept: Omit<Department, 'id' | 'createdAt'>): Promise<Department> => {
    const created = await apiCreateDept(dept);
    setDepartments(prev => [created, ...prev.filter(d => d.id !== created.id)]);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Admin',
      action: 'CREATE_DEPARTMENT',
      entityType: 'department',
      entityId: created.id,
      details: { code: created.code, name: created.name }
    });
    fetchDepartments().then(setDepartments).catch(console.error);
    return created;
  };

  const updateDepartment = async (id: string, updates: Partial<Department>) => {
    await apiUpdateDept(id, updates);
    setDepartments(prev => prev.map(d => d.id === id ? { ...d, ...updates } : d));
    fetchDepartments().then(setDepartments).catch(console.error);
  };

  const deleteDepartment = async (id: string) => {
    await apiDeleteDept(id);
    setDepartments(prev => prev.filter(d => d.id !== id));
    fetchDepartments().then(setDepartments).catch(console.error);
  };

  // ==========================================================================
  // BATCHES
  // ==========================================================================
  const createBatch = async (batch: Omit<Batch, 'id' | 'createdAt'>): Promise<Batch> => {
    const created = await apiCreateBatch(batch);
    setBatches(prev => [created, ...prev.filter(b => b.id !== created.id)]);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Admin',
      action: 'CREATE_BATCH',
      entityType: 'batch',
      entityId: created.id,
      details: { name: created.name, batchYear: created.batchYear }
    });
    fetchBatches().then(setBatches).catch(console.error);
    return created;
  };

  const updateBatch = async (id: string, updates: Partial<Batch>) => {
    await apiUpdateBatch(id, updates);
    setBatches(prev => prev.map(b => b.id === id ? { ...b, ...updates } : b));
    fetchBatches().then(setBatches).catch(console.error);
  };

  const deleteBatch = async (id: string) => {
    await apiDeleteBatch(id);
    setBatches(prev => prev.filter(b => b.id !== id));
    fetchBatches().then(setBatches).catch(console.error);
  };

  // ==========================================================================
  // CLASSES
  // ==========================================================================
  const createClass = async (
    name: string,
    description?: string,
    deptId?: string,
    batchId?: string
  ): Promise<ClassRoom> => {
    const created = await apiCreateClass({
      name,
      description,
      departmentId: deptId,
      batchId,
      trainerId: currentUser?.id || '',
      studentIds: [],
      status: 'active'
    });
    setClasses(prev => [created, ...prev.filter(c => c.id !== created.id)]);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Admin',
      action: 'CREATE_CLASS',
      entityType: 'class',
      entityId: created.id,
      details: { name, code: created.code }
    });
    fetchClasses().then(setClasses).catch(console.error);
    return created;
  };

  const updateClass = async (id: string, updates: Partial<ClassRoom>) => {
    await apiUpdateClass(id, updates);
    setClasses(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
    fetchClasses().then(setClasses).catch(console.error);
  };

  const deleteClass = async (id: string) => {
    await apiDeleteClass(id);
    setClasses(prev => prev.filter(c => c.id !== id));
    fetchClasses().then(setClasses).catch(console.error);
  };

  const addStudentsToClass = async (classId: string, studentIds: string[]) => {
    // Update students in state & database
    for (const sId of studentIds) {
      await apiUpdateStudent(sId, { classId });
    }
    setStudents(prev =>
      prev.map(s => studentIds.includes(s.id) ? { ...s, classId } : s)
    );
    setClasses(prev =>
      prev.map(c => {
        if (c.id === classId) {
          const combined = Array.from(new Set([...c.studentIds, ...studentIds]));
          return { ...c, studentIds: combined };
        }
        return c;
      })
    );
    fetchStudents().then(setStudents).catch(console.error);
    fetchClasses().then(setClasses).catch(console.error);
  };

  // ==========================================================================
  // STUDENTS
  // ==========================================================================
  const addStudent = async (studentData: Omit<Student, 'id' | 'createdAt'>): Promise<Student> => {
    const created = await apiCreateStudent(studentData);
    setStudents(prev => [created, ...prev]);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Admin',
      action: 'CREATE_STUDENT',
      entityType: 'student',
      entityId: created.id,
      details: { rollNo: created.rollNo, name: created.name }
    });
    return created;
  };

  const updateStudent = async (studentId: string, updatedData: Partial<Student>) => {
    await apiUpdateStudent(studentId, updatedData);
    setStudents(prev => prev.map(s => s.id === studentId ? { ...s, ...updatedData } : s));
  };

  const deleteStudent = async (studentId: string) => {
    await apiDeleteStudent(studentId);
    setStudents(prev => prev.filter(s => s.id !== studentId));
  };

  const bulkAddStudents = async (newStudentsData: Omit<Student, 'id' | 'createdAt'>[]): Promise<number> => {
    const res = await bulkImportStudents(newStudentsData);
    if (res.valid === 0 && res.errors.length > 0) {
      throw new Error(res.errors[0]);
    }
    const reloaded = await fetchStudents();
    setStudents(reloaded);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Admin',
      action: 'BULK_IMPORT_STUDENTS',
      entityType: 'student',
      details: { totalImported: res.valid, duplicates: res.duplicates }
    });
    return res.valid;
  };

  // ==========================================================================
  // TRAINERS
  // ==========================================================================
  const addTrainer = async (trainerData: Omit<Trainer, 'id' | 'createdAt'>): Promise<Trainer> => {
    const created = await apiCreateTrainer(trainerData);
    setTrainers(prev => [...prev, created]);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Admin',
      action: 'CREATE_TRAINER',
      entityType: 'trainer',
      entityId: created.id,
      details: { username: created.username, name: created.name }
    });
    return created;
  };

  const updateTrainer = async (trainerId: string, updatedData: Partial<Trainer>) => {
    await apiUpdateTrainer(trainerId, updatedData);
    setTrainers(prev => prev.map(t => t.id === trainerId ? { ...t, ...updatedData } : t));
  };

  const deleteTrainer = async (trainerId: string) => {
    await apiDeleteTrainer(trainerId);
    setTrainers(prev => prev.filter(t => t.id !== trainerId));
  };

  // ==========================================================================
  // ADMINS
  // ==========================================================================
  const addAdmin = async (adminData: Omit<AdminUser, 'id' | 'createdAt'>): Promise<AdminUser> => {
    const created = await createAdminUser(adminData);
    setAdmins(prev => [...prev, created]);
    return created;
  };

  // ==========================================================================
  // TESTS & ASSIGNMENTS
  // ==========================================================================
  const createCustomTest = async (testData: Omit<TypingTest, 'id' | 'isPrebuilt'>): Promise<TypingTest> => {
    const created = await apiCreateTest(testData);
    setTests(prev => [created, ...prev]);
    recordAuditLog({
      adminId: currentUser?.id,
      adminName: currentUser?.name || 'Trainer',
      action: 'CREATE_TEST',
      entityType: 'test',
      entityId: created.id,
      details: { title: created.title, category: created.category }
    });
    return created;
  };

  const updateCustomTest = async (testId: string, updatedData: Partial<TypingTest>) => {
    await apiUpdateTest(testId, updatedData);
    setTests(prev => prev.map(t => t.id === testId ? { ...t, ...updatedData } : t));
  };

  const deleteTest = async (testId: string) => {
    await apiDeleteTest(testId);
    setTests(prev => prev.filter(t => t.id !== testId));
  };

  const assignTestToClasses = async (testId: string, classIds: string[]) => {
    await apiUpdateTest(testId, { assignedClassIds: classIds });
    setTests(prev => prev.map(t => t.id === testId ? { ...t, assignedClassIds: classIds } : t));
  };

  const toggleTestAssignment = async (testId: string, classId: string) => {
    const test = tests.find(t => t.id === testId);
    if (!test) return;
    const current = test.assignedClassIds || [];
    const exists = current.includes(classId);
    const updated = exists ? current.filter(id => id !== classId) : [...current, classId];
    await assignTestToClasses(testId, updated);
  };

  // ==========================================================================
  // ATTEMPTS & SUBMISSIONS
  // ==========================================================================
  const startAttempt = async (testId: string, studentId: string) => {
    return await startTestAttemptAtomic(testId, studentId);
  };

  const checkpoint = async (attemptId: string, metrics: any) => {
    return await apiCheckpointAttempt(attemptId, metrics);
  };

  const logViolation = async (
    attemptId: string,
    studentId: string,
    violationType: ViolationRecord['violationType'],
    meta?: any
  ) => {
    const matchedStudent = students.find(s => s.id === studentId);
    const enrichedMeta = {
      studentName: meta?.studentName || matchedStudent?.name || (currentUser?.id === studentId ? currentUser.name : undefined) || 'Candidate',
      rollNo: meta?.rollNo || matchedStudent?.rollNo || (currentUser?.id === studentId ? (currentUser.rollNo || currentUser.role?.toUpperCase()) : undefined) || 'CANDIDATE',
      ...(meta || {})
    };
    const record = await apiRecordViolation(attemptId, studentId, violationType, enrichedMeta);
    setViolations(prev => [record, ...prev.filter(v => v.id !== record.id)]);
  };

  const submitAttempt = async (
    attemptId: string,
    submissionData: Omit<TypingSubmission, 'id' | 'timestamp'>
  ) => {
    let finalAttemptId = attemptId;
    if (!finalAttemptId && currentUser) {
      try {
        const { getOrCreatePracticeTest } = await import('../services/supabaseService');
        const pId = await getOrCreatePracticeTest(submissionData.testCategory || 'standard');
        const startRes = await startTestAttemptAtomic(pId, currentUser.id);
        if (startRes.attempt) {
          finalAttemptId = startRes.attempt.id;
        }
      } catch (err) {
        console.error('Failed to create practice attempt', err);
      }
    }
    const res = await submitTestAttemptAtomic(finalAttemptId, submissionData);
    if (res.submission) {
      setSubmissions(prev => [res.submission!, ...prev.filter(s => s.id !== res.submission!.id)]);
    }
    if (res.certificate) {
      setCertificates(prev => [res.certificate!, ...prev.filter(c => c.id !== res.certificate!.id)]);
    }
    // Synchronize global dashboard stores only for staff (students already have state updated locally)
    if (currentUser?.role === 'admin' || currentUser?.role === 'trainer') {
      setTimeout(() => {
        refreshData().catch(console.error);
      }, 500);
    }
    return res;
  };

  const recordSubmission = async (
    submissionData: Omit<TypingSubmission, 'id' | 'timestamp'>
  ): Promise<TypingSubmission | null> => {
    const res = await submitAttempt('', submissionData);
    return res.submission || null;
  };

  const resetStudentAttempt = async (testId: string, studentId: string, reason: string = 'Authorized re-examination') => {
    await resetStudentAttemptAtomic(
      testId,
      studentId,
      currentUser?.id || 'admin',
      currentUser?.name || 'Administrator',
      reason
    );
    setSubmissions(prev => prev.filter(s => !(s.testId === testId && s.studentId === studentId)));
  };

  // ==========================================================================
  // REPORTS & CERTIFICATES
  // ==========================================================================
  const generateTestReport = (testId: string): TestReport => {
    const test = tests.find(t => t.id === testId);
    const testTitle = test?.title || 'Typing Assessment';
    const testDuration = test?.timeLimit || 120;

    let assignedStudentList: Student[] = [];
    if (test?.assignedStudentIds && test.assignedStudentIds.length > 0) {
      assignedStudentList = students.filter(s => test.assignedStudentIds?.includes(s.id));
    } else if (test?.assignedClassIds && test.assignedClassIds.length > 0) {
      const classStudentIds = classes
        .filter(c => test.assignedClassIds.includes(c.id))
        .flatMap(c => c.studentIds);
      assignedStudentList = students.filter(s => classStudentIds.includes(s.id));
    } else {
      assignedStudentList = students;
    }

    const testSubmissions = submissions.filter(s => s.testId === testId);

    const studentResults: TestReport['studentResults'] = assignedStudentList.map(std => {
      const sub = testSubmissions.find(s => s.studentId === std.id);
      if (sub) {
        return {
          rank: undefined,
          studentId: std.id,
          studentName: std.name,
          rollNo: std.rollNo,
          status: 'completed',
          wpm: sub.netWpm,
          rawWpm: sub.rawWpm,
          accuracy: sub.accuracy,
          errors: sub.errors,
          timeTaken: sub.timeTaken,
          timestamp: sub.timestamp
        };
      }
      return {
        rank: undefined,
        studentId: std.id,
        studentName: std.name,
        rollNo: std.rollNo,
        status: 'not-attempted'
      };
    });

    const completedStudents = studentResults
      .filter(r => r.status === 'completed')
      .sort((a, b) => (b.wpm || 0) - (a.wpm || 0) || (b.accuracy || 0) - (a.accuracy || 0));

    completedStudents.forEach((st, idx) => {
      st.rank = idx + 1;
    });

    const totalAssigned = assignedStudentList.length;
    const totalCompleted = completedStudents.length;
    const avgWpm =
      totalCompleted > 0
        ? Math.round(
            completedStudents.reduce((acc, curr) => acc + (curr.wpm || 0), 0) / totalCompleted
          )
        : 0;
    const avgAccuracy =
      totalCompleted > 0
        ? Math.round(
            (completedStudents.reduce((acc, curr) => acc + (curr.accuracy || 0), 0) /
              totalCompleted) *
              10
          ) / 10
        : 0;
    const highestWpm = completedStudents.length > 0 ? completedStudents[0].wpm || 0 : 0;

    const report: TestReport = {
      id: `rep-${testId}-${Date.now()}`,
      testId,
      testTitle,
      trainerId: currentUser?.id || 'trainer',
      generatedAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
      durationSeconds: testDuration,
      totalAssigned,
      totalCompleted,
      averageWpm: avgWpm,
      averageAccuracy: avgAccuracy,
      highestWpm,
      studentResults
    };

    setReports(prev => [report, ...prev.filter(r => r.testId !== testId)]);
    return report;
  };

  const deleteReport = (reportId: string) => {
    setReports(prev => prev.filter(r => r.id !== reportId));
  };

  const getStudentCertificates = (studentId: string): StudentCertificate[] => {
    return certificates.filter(c => c.studentId === studentId);
  };

  const addCertificate = async (cert: StudentCertificate) => {
    const persisted = await createCertificateRecord(cert);
    setCertificates(prev => [persisted, ...prev.filter(c => c.id !== persisted.id)]);
  };

  const updateCertificateStatus = async (certId: string, status: 'valid' | 'revoked' | 'expired') => {
    setCertificates(prev =>
      prev.map(c => (c.id === certId || c.verificationCode === certId || c.certificateNumber === certId ? { ...c, status } : c))
    );
    await updateCertificateStatusInDatabase(certId, status);
  };

  const deleteCertificate = async (certId: string) => {
    setCertificates(prev =>
      prev.filter(c => c.id !== certId && c.verificationCode !== certId && c.certificateNumber !== certId)
    );
    await updateCertificateStatusInDatabase(certId, 'revoked');
    if (isSupabaseConfigured()) {
      try {
        await supabase
          .from('certificate_records')
          .delete()
          .or(`id.eq.${certId},certificate_id.eq.${certId}`);
        await supabase
          .from('certificates')
          .delete()
          .or(`id.eq.${certId},verification_code.eq.${certId},certificate_number.eq.${certId}`);
      } catch (e) {
        console.warn('Could not delete certificate in Supabase:', e);
      }
    }
  };

  const issueManualCertificate = async (certData: {
    studentId?: string;
    studentName: string;
    rollNo?: string;
    achievementTitle: string;
    wpm: number;
    accuracy: number;
    testTitle: string;
    issuingAuthority?: string;
    attemptId?: string;
    template?: string;
    organizationName?: string;
  }): Promise<StudentCertificate> => {
    const certId = generateUniqueCertificateId();
    const newCert = await createCertificateRecord({
      id: certId,
      studentId: certData.studentId || `std-ext-${Date.now()}`,
      studentName: certData.studentName,
      rollNo: certData.rollNo || 'EXT-VERIFIED',
      achievementTitle: certData.achievementTitle,
      wpm: certData.wpm,
      accuracy: certData.accuracy,
      testTitle: certData.testTitle,
      issuingAuthority: certData.issuingAuthority || 'TYPETEST Global Certification Authority',
      attemptId: certData.attemptId,
      template: certData.template || 'modern',
      organizationName: certData.organizationName || 'TYPETEST',
      status: 'valid'
    });
    setCertificates(prev => [newCert, ...prev.filter(c => c.id !== newCert.id)]);
    return newCert;
  };

  const downloadReportCSV = (report: TestReport) => {
    const headers = [
      'Rank',
      'Roll No',
      'Student Name',
      'Status',
      'Net WPM',
      'Raw WPM',
      'Accuracy (%)',
      'Errors',
      'Time Taken (s)',
      'Submission Timestamp'
    ];

    const rows = report.studentResults.map(r => [
      r.rank ? String(r.rank) : '-',
      `"${r.rollNo}"`,
      `"${r.studentName}"`,
      r.status,
      r.wpm !== undefined ? String(r.wpm) : '-',
      r.rawWpm !== undefined ? String(r.rawWpm) : '-',
      r.accuracy !== undefined ? `${r.accuracy}%` : '-',
      r.errors !== undefined ? String(r.errors) : '-',
      r.timeTaken !== undefined ? String(r.timeTaken) : '-',
      r.timestamp ? `"${r.timestamp}"` : '-'
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map(e => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `TestReport_${report.testTitle.replace(/\s+/g, '_')}_${report.testId}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        departments,
        batches,
        classes,
        students,
        trainers,
        admins,
        tests,
        submissions,
        certificates,
        violations,
        auditLogs,
        reports,
        soundEnabled,
        theme,
        isLoading,
        isDatabaseConnected,
        setSoundEnabled,
        setTheme,
        toggleTheme,
        refreshData,
        login,
        logout,
        createDepartment,
        updateDepartment,
        deleteDepartment,
        createBatch,
        updateBatch,
        deleteBatch,
        createClass,
        updateClass,
        deleteClass,
        addStudentsToClass,
        addStudent,
        updateStudent,
        deleteStudent,
        bulkAddStudents,
        addTrainer,
        updateTrainer,
        deleteTrainer,
        addAdmin,
        createCustomTest,
        updateCustomTest,
        deleteTest,
        assignTestToClasses,
        toggleTestAssignment,
        recordSubmission,
        startAttempt,
        checkpoint,
        logViolation,
        submitAttempt,
        resetStudentAttempt,
        generateTestReport,
        deleteReport,
        getStudentCertificates,
        downloadReportCSV,
        addCertificate,
        updateCertificateStatus,
        deleteCertificate,
        issueManualCertificate,
        moduleControls,
        toggleModule,
        isModuleDisabled
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
