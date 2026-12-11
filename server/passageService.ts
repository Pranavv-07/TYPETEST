import { createHash } from 'node:crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { TEXT_LIBRARY } from '../src/data/textLibrary.ts';
import {
  PassageDifficulty,
  PassageSource,
  normalizePassage,
} from '../src/utils/multiplayerMetrics.ts';

export interface GeneratedPassageResult {
  passage: string;
  source: PassageSource;
  difficulty: PassageDifficulty;
  fallbackReason?: string;
}

export interface PassageOptions {
  difficulty?: PassageDifficulty;
  roomRecentHashes?: string[];
  timeoutMs?: number;
  apiKeyOverride?: string;
}

const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 8500;
const BACKGROUND_TIMEOUT_MS = 20_000;
const GLOBAL_HISTORY_LIMIT = 100;
const POOL_TARGET_SIZE = 6;

const aiClientCache = new Map<string, GoogleGenAI>();

function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = aiClientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    aiClientCache.set(apiKey, client);
  }
  return client;
}

const TOPIC_SEEDS = [
  'mountain hiking at sunrise',
  'how ocean currents shape coastal weather',
  'the history of mechanical clocks',
  'building dependable software teams',
  'night markets and street food aromas',
  'how libraries evolved over centuries',
  'bird migration across continents',
  'coffee roasting and morning routines',
  'stargazing away from city lights',
  'the craft of woodworking and joinery',
  'urban public transit and walkable cities',
  'how bridges distribute heavy loads',
  'learning a musical instrument with patience',
  'deep sea exploration and bioluminescence',
  'ancient trade routes and navigation',
  'the science of memory and focused practice',
  'autumn harvests and community gardens',
  'acoustic design in concert halls',
  'how honeybees coordinate their hives',
  'renewable solar and wind microgrids',
  'early aviation and weather forecasting',
  'restoring vintage bicycles and cameras',
  'the quiet rhythm of long train journeys',
  'coral reefs and coastal conservation',
  'origami geometry in modern engineering',
  'lighthouses guiding ships through fog',
  'baking sourdough bread from scratch',
  'how satellites map Earth ecosystems',
  'glassblowing and molten silica art',
  'glacier carving in alpine valleys',
  'designing readable city transit maps',
  'tidal turbines and coastal clean energy',
  'handbound journals and fountain pens',
  'desert wildflowers blooming after rare rain',
  'botanical conservatories in historic parks',
  'ceramic glazes and high-temperature kilns',
  'undersea fiber optic internet cables',
  'river ferries at early dawn',
  'telescopes perched on volcanic peaks',
  'snowshoe trails through quiet pine forests',
  'streetcar bells in historic downtown districts',
  'cheese aging in limestone caves',
  'restoring wooden sailboats by hand',
  'rainforest canopies and nocturnal frogs',
];

const globalRecentHashes: string[] = [];
const prewarmedPool: Record<PassageDifficulty, GeneratedPassageResult[]> = {
  easy: [],
  medium: [],
  hard: [],
};
const prewarmInFlight: Record<PassageDifficulty, boolean> = {
  easy: false,
  medium: false,
  hard: false,
};

export function hashPassage(text: string): string {
  return createHash('sha256').update(normalizePassage(text).toLowerCase()).digest('hex').slice(0, 16);
}

function recordGlobalHash(hash: string): void {
  const existingIdx = globalRecentHashes.indexOf(hash);
  if (existingIdx !== -1) {
    globalRecentHashes.splice(existingIdx, 1);
  }
  globalRecentHashes.push(hash);
  if (globalRecentHashes.length > GLOBAL_HISTORY_LIMIT) {
    globalRecentHashes.shift();
  }
}

function getLibraryPool(difficulty: PassageDifficulty): string[] {
  const proseCategories = new Set([
    'story',
    'article',
    'paragraph',
    'sprint30',
    'vocabulary',
    'career',
  ]);

  const allProse = TEXT_LIBRARY.filter((item) => proseCategories.has(item.category))
    .map((item) => normalizePassage(item.text))
    .filter((text) => text.length >= 110);

  const matching = TEXT_LIBRARY.filter((item) => {
    if (!proseCategories.has(item.category)) return false;
    if (difficulty === 'easy') return item.difficulty === 'Beginner' || item.category === 'sprint30';
    if (difficulty === 'hard') return item.difficulty === 'Advanced' || item.difficulty === 'Expert';
    return item.difficulty === 'Intermediate' || item.difficulty === 'Beginner';
  })
    .map((item) => normalizePassage(item.text))
    .filter((text) => text.length >= 110);

  return matching.length >= 6 ? matching : allProse;
}

export function selectFallbackPassage(
  difficulty: PassageDifficulty = 'medium',
  roomRecentHashes: string[] = []
): GeneratedPassageResult {
  const primaryPool = getLibraryPool(difficulty);
  const allPool = TEXT_LIBRARY.filter((item) =>
    ['story', 'article', 'paragraph', 'sprint30', 'vocabulary', 'career'].includes(item.category)
  )
    .map((item) => normalizePassage(item.text))
    .filter((text) => text.length >= 110);

  const blocked = new Set([...roomRecentHashes, ...globalRecentHashes.slice(-30)]);

  let candidates = primaryPool.filter((text) => !blocked.has(hashPassage(text)));
  if (candidates.length === 0) {
    candidates = allPool.filter((text) => !blocked.has(hashPassage(text)));
  }
  if (candidates.length === 0) {
    const roomBlocked = new Set(roomRecentHashes.slice(-15));
    candidates = allPool.filter((text) => !roomBlocked.has(hashPassage(text)));
  }
  if (candidates.length === 0) {
    const lastRoomHash = roomRecentHashes[roomRecentHashes.length - 1];
    candidates = allPool.filter((text) => hashPassage(text) !== lastRoomHash);
  }
  if (candidates.length === 0) {
    candidates = allPool.length > 0 ? allPool : primaryPool;
  }

  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  const normalized = normalizePassage(chosen);
  recordGlobalHash(hashPassage(normalized));

  return {
    passage: normalized,
    source: 'library',
    difficulty,
  };
}

function cleanGeminiText(raw: string): string {
  const withoutFences = raw
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/```/g, '')
    .trim();

  const unwrapped =
    (withoutFences.startsWith('"') && withoutFences.endsWith('"')) ||
    (withoutFences.startsWith("'") && withoutFences.endsWith("'"))
      ? withoutFences.slice(1, -1).trim()
      : withoutFences;

  return normalizePassage(unwrapped);
}

function isValidRacePassage(text: string): boolean {
  if (text.length < 120 || text.length > 480) return false;
  const words = text.split(' ').filter(Boolean);
  if (words.length < 20 || words.length > 80) return false;
  if (/^(here is|sure,|certainly|passage:|typing passage)/i.test(text)) return false;
  if (/[*#`_<>]/.test(text)) return false;
  return true;
}

function buildDifficultyInstruction(difficulty: PassageDifficulty): string {
  if (difficulty === 'easy') {
    return 'Use clear everyday English vocabulary, simple punctuation (periods and commas only), and 28 to 36 words across 2 to 3 natural sentences.';
  }
  if (difficulty === 'hard') {
    return 'Use rich, precise English vocabulary with varied punctuation (commas, periods, hyphens, and occasional semicolons or apostrophes) and 42 to 54 words across 2 to 3 sentences.';
  }
  return 'Use engaging, natural English vocabulary with standard capitalization and punctuation (periods, commas, and apostrophes) and 34 to 44 words across 2 to 3 cohesive sentences.';
}

async function fetchFreshFromGemini(
  difficulty: PassageDifficulty,
  apiKey: string,
  timeoutMs: number,
  modelName: string = GEMINI_PRIMARY_MODEL
): Promise<{ passage: string; hash: string } | null> {
  const topic = TOPIC_SEEDS[Math.floor(Math.random() * TOPIC_SEEDS.length)];
  const variationToken = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1_000_000)}`;
  const prompt = [
    `Write one original, meaningful, grammatically correct English paragraph for a competitive typing race about: ${topic}.`,
    buildDifficultyInstruction(difficulty),
    'Return ONLY the plain paragraph text on a single line. No title, no quotes around the paragraph, no bullet points, no markdown, no emojis, and only standard ASCII punctuation.',
    `Variation seed: ${variationToken}.`,
  ].join(' ');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const ai = getGeminiClient(apiKey);

    const thinkingLevel =
      modelName === GEMINI_FAST_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

    const response = await Promise.race([
      ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          abortSignal: controller.signal,
          thinkingConfig: {
            thinkingLevel,
          },
        },
      }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => reject(new Error('Gemini passage request timed out')),
          { once: true }
        );
      }),
    ]);

    const cleaned = cleanGeminiText(response.text || '');
    if (!isValidRacePassage(cleaned)) return null;
    return { passage: cleaned, hash: hashPassage(cleaned) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isTimeoutOrAbort =
      controller.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError') ||
      /timed out|aborted/i.test(message);

    if (!isTimeoutOrAbort) {
      console.warn(`[passageService] ${modelName}:`, message);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function warmPassagePool(difficulty: PassageDifficulty = 'medium'): void {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return;
  if (prewarmInFlight[difficulty] || prewarmedPool[difficulty].length >= POOL_TARGET_SIZE) return;

  prewarmInFlight[difficulty] = true;
  void (async () => {
    try {
      const needed = Math.max(0, POOL_TARGET_SIZE - prewarmedPool[difficulty].length);
      const batchSize = Math.min(2, needed);
      if (batchSize <= 0) return;

      const models = [GEMINI_FAST_MODEL, GEMINI_PRIMARY_MODEL];
      const results: Array<{ passage: string; hash: string } | null> = [];
      for (let idx = 0; idx < batchSize; idx++) {
        const res = await fetchFreshFromGemini(
          difficulty,
          apiKey,
          BACKGROUND_TIMEOUT_MS,
          models[idx % models.length]
        );
        results.push(res);
      }

      for (const res of results) {
        if (!res) continue;
        const alreadyQueued = prewarmedPool[difficulty].some(
          (item) => hashPassage(item.passage) === res.hash
        );
        if (!globalRecentHashes.includes(res.hash) && !alreadyQueued) {
          prewarmedPool[difficulty].push({
            passage: res.passage,
            source: 'gemini',
            difficulty,
          });
        }
      }
    } finally {
      prewarmInFlight[difficulty] = false;
    }
  })();
}

/**
 * Generates a fresh, grammatically correct English typing passage via Gemini
 * using the server-side GEMINI_API_KEY secret. Uses a concurrent background
 * pre-warmed pool of unused Gemini passages for instant (<5ms) room starts,
 * tries fast Gemini generation when the pool is empty, and falls back smoothly
 * to an unused passage from TEXT_LIBRARY if Gemini fails.
 */
export async function getFreshRacePassage(
  options: PassageOptions = {}
): Promise<GeneratedPassageResult> {
  const difficulty: PassageDifficulty =
    options.difficulty === 'easy' || options.difficulty === 'hard'
      ? options.difficulty
      : 'medium';
  const roomRecentHashes = Array.isArray(options.roomRecentHashes)
    ? options.roomRecentHashes
    : [];
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 200
      ? Math.min(options.timeoutMs, 10_000)
      : DEFAULT_TIMEOUT_MS;

  const apiKey = (
    options.apiKeyOverride !== undefined ? options.apiKeyOverride : process.env.GEMINI_API_KEY
  )?.trim();

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const fallback = selectFallbackPassage(difficulty, roomRecentHashes);
    return { ...fallback, fallbackReason: 'missing_api_key' };
  }

  // Consume an unused pre-warmed Gemini passage first (instant start) when using live key
  if (options.apiKeyOverride === undefined) {
    const pool = prewarmedPool[difficulty];
    while (pool.length > 0) {
      const candidate = pool.shift()!;
      const candidateHash = hashPassage(candidate.passage);
      if (!roomRecentHashes.includes(candidateHash) && !globalRecentHashes.includes(candidateHash)) {
        recordGlobalHash(candidateHash);
        warmPassagePool(difficulty);
        return candidate;
      }
    }
  }

  try {
    // Try fast non-thinking model first for snappy live creation, then primary if needed
    let generated = await fetchFreshFromGemini(difficulty, apiKey, timeoutMs, GEMINI_FAST_MODEL);
    if (!generated) {
      generated = await fetchFreshFromGemini(difficulty, apiKey, timeoutMs, GEMINI_PRIMARY_MODEL);
    }

    if (!generated) {
      const fallback = selectFallbackPassage(difficulty, roomRecentHashes);
      if (options.apiKeyOverride === undefined) warmPassagePool(difficulty);
      return { ...fallback, fallbackReason: 'gemini_unavailable' };
    }

    const isDuplicate =
      roomRecentHashes.includes(generated.hash) || globalRecentHashes.includes(generated.hash);

    if (isDuplicate) {
      const fallback = selectFallbackPassage(difficulty, roomRecentHashes);
      if (options.apiKeyOverride === undefined) warmPassagePool(difficulty);
      return { ...fallback, fallbackReason: 'duplicate_passage' };
    }

    recordGlobalHash(generated.hash);
    if (options.apiKeyOverride === undefined) warmPassagePool(difficulty);
    return {
      passage: generated.passage,
      source: 'gemini',
      difficulty,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'gemini_error';
    const fallback = selectFallbackPassage(difficulty, roomRecentHashes);
    return {
      ...fallback,
      fallbackReason: reason,
    };
  }
}
