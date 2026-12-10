import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { MultiplayerRoomManager } from './server/multiplayerServer.ts';
import { getFreshRacePassage, hashPassage, warmPassagePool } from './server/passageService.ts';
import { getServerMalpracticeReports, recordServerMalpracticeReport } from './server/malpracticeStore.ts';
import type { PassageDifficulty } from './src/utils/multiplayerMetrics.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const STUDENT_PHOTO_BASE = 'https://backend.digitalservices.adityauniversity.in/api/proxy/student-photo/';
const ROLL_NO_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

const VALID_MODULE_KEYS = new Set([
  'arena',
  'multiplayer',
  'academy',
  'leaderboard',
  'tests',
  'verify',
]);

interface StoredModuleOverride {
  disabled: boolean;
  statusMessage?: string;
}

const MODULE_CONTROLS_FILE = path.resolve(__dirname, '.data', 'module-controls.json');

function loadStoredModuleControls(): {
  controls: Record<string, StoredModuleOverride>;
  updatedAt: number;
} {
  try {
    if (fs.existsSync(MODULE_CONTROLS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(MODULE_CONTROLS_FILE, 'utf8'));
      const controls: Record<string, StoredModuleOverride> = {};
      if (raw && typeof raw.controls === 'object' && raw.controls !== null) {
        for (const [key, val] of Object.entries(raw.controls)) {
          if (!VALID_MODULE_KEYS.has(key) || !val || typeof val !== 'object') continue;
          const v = val as Record<string, unknown>;
          if (typeof v.disabled === 'boolean') {
            controls[key] = {
              disabled: v.disabled,
              ...(typeof v.statusMessage === 'string' && v.statusMessage.trim()
                ? { statusMessage: v.statusMessage.trim().slice(0, 300) }
                : {}),
            };
          }
        }
      }
      return {
        controls,
        updatedAt: typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
      };
    }
  } catch {
    // Fall back to empty overrides if file is unreadable/corrupted
  }
  return { controls: {}, updatedAt: 0 };
}

let moduleControlsStore = loadStoredModuleControls();

function saveStoredModuleControls(): void {
  try {
    fs.mkdirSync(path.dirname(MODULE_CONTROLS_FILE), { recursive: true });
    fs.writeFileSync(MODULE_CONTROLS_FILE, JSON.stringify(moduleControlsStore, null, 2), 'utf8');
  } catch {
    // Keep in-memory state even if filesystem is read-only
  }
}

// Lightweight per-IP rate limiter for passage generation endpoint
const passageRateMap = new Map<string, { count: number; resetAt: number }>();
const PASSAGE_RATE_WINDOW_MS = 60_000;
const PASSAGE_RATE_MAX = 40;

function checkPassageRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = passageRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    passageRateMap.set(ip, { count: 1, resetAt: now + PASSAGE_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= PASSAGE_RATE_MAX) return false;
  entry.count++;
  return true;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  const roomManager = new MultiplayerRoomManager();

  // Health & room stats for diagnostics
  app.get('/api/multiplayer/health', (_req, res) => {
    res.json({
      ok: true,
      serverNow: Date.now(),
      ...roomManager.getStats(),
    });
  });

  // Shared server-side module enable/disable controls
  app.get('/api/module-controls', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(moduleControlsStore);
  });

  app.put('/api/module-controls', (req, res) => {
    const moduleKey = typeof req.body?.moduleKey === 'string' ? req.body.moduleKey.trim() : '';
    if (!VALID_MODULE_KEYS.has(moduleKey)) {
      res.status(400).json({ error: 'Invalid module key.' });
      return;
    }

    const nextControls: Record<string, StoredModuleOverride> = { ...moduleControlsStore.controls };
    if (req.body?.controls && typeof req.body.controls === 'object') {
      for (const [key, val] of Object.entries(req.body.controls)) {
        if (!VALID_MODULE_KEYS.has(key) || !val || typeof val !== 'object') continue;
        const v = val as Record<string, unknown>;
        if (typeof v.disabled === 'boolean') {
          nextControls[key] = {
            disabled: v.disabled,
            ...(typeof v.statusMessage === 'string' && v.statusMessage.trim()
              ? { statusMessage: v.statusMessage.trim().slice(0, 300) }
              : {}),
          };
        }
      }
    }

    const prev = nextControls[moduleKey];
    const hasDisabled = typeof req.body?.disabled === 'boolean';
    const nextDisabled = hasDisabled ? req.body.disabled : prev?.disabled ?? false;
    const rawMessage = typeof req.body?.statusMessage === 'string' ? req.body.statusMessage.trim() : '';
    const nextMessage = rawMessage ? rawMessage.slice(0, 300) : prev?.statusMessage;

    nextControls[moduleKey] = {
      disabled: nextDisabled,
      ...(nextMessage ? { statusMessage: nextMessage } : {}),
    };

    const incomingTs =
      typeof req.body?.updatedAt === 'number' && Number.isFinite(req.body.updatedAt)
        ? req.body.updatedAt
        : Date.now();
    const updatedAt = Math.max(Date.now(), incomingTs, moduleControlsStore.updatedAt + 1);

    moduleControlsStore = {
      controls: nextControls,
      updatedAt,
    };

    saveStoredModuleControls();
    res.json({ ok: true, ...moduleControlsStore });
  });

  // Malpractice & proctoring violation reporting endpoints for Admin visibility
  app.get('/api/malpractice', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ reports: getServerMalpracticeReports() });
  });

  app.post('/api/malpractice', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const report = recordServerMalpracticeReport({
      id: typeof body.id === 'string' ? body.id : undefined,
      attemptId: typeof body.attemptId === 'string' ? body.attemptId : 'arena',
      studentId: typeof body.studentId === 'string' ? body.studentId : 'guest',
      studentName: typeof body.studentName === 'string' ? body.studentName : 'Candidate',
      rollNo: typeof body.rollNo === 'string' ? body.rollNo : 'CANDIDATE',
      testTitle: typeof body.testTitle === 'string' ? body.testTitle : 'Typing Session',
      violationType: typeof body.violationType === 'string' ? body.violationType : 'malpractice_disqualified',
      timestamp: typeof body.timestamp === 'string' ? body.timestamp : undefined,
      metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : {},
    });
    res.status(201).json({ ok: true, report });
  });

  // Server-side Gemini passage generation with automatic textLibrary fallback
  app.post('/api/multiplayer/passage', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkPassageRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many passage requests. Please wait a moment.' });
      return;
    }

    const rawDiff = req.body?.difficulty;
    const difficulty: PassageDifficulty =
      rawDiff === 'easy' || rawDiff === 'hard' ? rawDiff : 'medium';

    const excludeTexts: string[] = Array.isArray(req.body?.excludeTexts)
      ? req.body.excludeTexts
          .filter((item: unknown): item is string => typeof item === 'string')
          .slice(0, 25)
      : [];

    const roomRecentHashes = excludeTexts.map((text) => hashPassage(text));

    try {
      const result = await getFreshRacePassage({ difficulty, roomRecentHashes });
      res.json({
        passage: result.passage,
        source: result.source,
        difficulty: result.difficulty,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load typing passage.' });
    }
  });

  // Preserve student photo proxy with strict roll number validation (prevents SSRF/path traversal)
  app.get('/api/proxy/student-photo/:rollNo', async (req, res) => {
    const rollNo = String(req.params.rollNo || '').trim();
    if (!ROLL_NO_PATTERN.test(rollNo)) {
      res.status(400).json({ error: 'Invalid roll number format.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const targetUrl = `${STUDENT_PHOTO_BASE}${encodeURIComponent(rollNo)}`;
      const upstream = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'image/*',
        },
      });

      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(502).end();
        return;
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch {
      res.status(502).end();
    } finally {
      clearTimeout(timeout);
    }
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  roomManager.attachToServer(httpServer, '/ws/multiplayer');

  const cleanup = () => {
    roomManager.shutdown();
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TYPETEST server listening on http://0.0.0.0:${PORT}`);
    warmPassagePool('medium');
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
