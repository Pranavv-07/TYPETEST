import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ServerMalpracticeReport {
  id: string;
  attemptId: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  testTitle: string;
  violationType: string;
  timestamp: string;
  recordedAt: string;
  metadata?: Record<string, unknown>;
}

const MALPRACTICE_FILE = path.resolve(__dirname, '..', '.data', 'malpractice-reports.json');
const MAX_STORED_REPORTS = 500;

function loadStoredReports(): ServerMalpracticeReport[] {
  try {
    if (fs.existsSync(MALPRACTICE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MALPRACTICE_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        return parsed.slice(0, MAX_STORED_REPORTS);
      }
    }
  } catch {
    // Fall back to empty array on corrupt file
  }
  return [];
}

let malpracticeReports: ServerMalpracticeReport[] = loadStoredReports();

function saveReports(): void {
  try {
    fs.mkdirSync(path.dirname(MALPRACTICE_FILE), { recursive: true });
    fs.writeFileSync(MALPRACTICE_FILE, JSON.stringify(malpracticeReports, null, 2), 'utf8');
  } catch {
    // Ignore read-only filesystem errors
  }
}

export function recordServerMalpracticeReport(
  input: Omit<ServerMalpracticeReport, 'id' | 'timestamp' | 'recordedAt'> & {
    id?: string;
    timestamp?: string;
  }
): ServerMalpracticeReport {
  const nowIso = input.timestamp || new Date().toISOString();
  const reportId =
    input.id ||
    `mal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // Avoid duplicate logging for the exact same attempt/race + user + violationType
  const existing = malpracticeReports.find(
    (r) =>
      r.id === reportId ||
      (r.attemptId &&
        r.attemptId === input.attemptId &&
        r.studentId === input.studentId &&
        r.violationType === input.violationType)
  );
  if (existing) {
    return existing;
  }

  const record: ServerMalpracticeReport = {
    id: reportId,
    attemptId: String(input.attemptId || 'arena').slice(0, 120),
    studentId: String(input.studentId || 'guest').slice(0, 120),
    studentName: String(input.studentName || 'Candidate').slice(0, 120),
    rollNo: String(input.rollNo || 'CANDIDATE').slice(0, 64),
    testTitle: String(input.testTitle || 'Typing Session').slice(0, 160),
    violationType: String(input.violationType || 'malpractice_disqualified').slice(0, 64),
    timestamp: nowIso,
    recordedAt: nowIso,
    metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : {},
  };

  malpracticeReports = [record, ...malpracticeReports].slice(0, MAX_STORED_REPORTS);
  saveReports();
  return record;
}

export function getServerMalpracticeReports(): ServerMalpracticeReport[] {
  return [...malpracticeReports];
}
