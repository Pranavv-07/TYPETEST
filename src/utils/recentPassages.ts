import { normalizePassage } from './multiplayerMetrics';

const RECENT_PASSAGES_STORAGE_KEY = 'testtype_recent_passages_v1';
const MAX_RECENT_PASSAGES = 40;

const inMemoryRecent: string[] = [];

export function getRecentPassages(): string[] {
  const combined = [...inMemoryRecent];
  try {
    const raw = localStorage.getItem(RECENT_PASSAGES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') {
            const norm = normalizePassage(item);
            if (norm && !combined.includes(norm)) {
              combined.push(norm);
            }
          }
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return combined.slice(-MAX_RECENT_PASSAGES);
}

export function recordRecentPassage(text: string): string[] {
  const norm = normalizePassage(text);
  if (!norm) return getRecentPassages();

  const existing = getRecentPassages().filter((t) => t !== norm);
  existing.push(norm);
  const trimmed = existing.slice(-MAX_RECENT_PASSAGES);

  inMemoryRecent.length = 0;
  inMemoryRecent.push(...trimmed);

  try {
    localStorage.setItem(RECENT_PASSAGES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
  return trimmed;
}

export function pickUnusedPassageFromList(
  candidates: string[],
  extraExclude: string[] = []
): string {
  const normalizedCandidates = candidates
    .map((c) => normalizePassage(c))
    .filter((c) => c.length > 0);
  if (normalizedCandidates.length === 0) return '';

  const recent = getRecentPassages();
  const blocked = new Set([
    ...recent,
    ...extraExclude.map((e) => normalizePassage(e)).filter(Boolean),
  ]);

  let pool = normalizedCandidates.filter((c) => !blocked.has(c));
  if (pool.length === 0) {
    // Avoid immediate back-to-back repeat
    const lastSeen = recent[recent.length - 1];
    pool = normalizedCandidates.filter((c) => c !== lastSeen);
  }
  if (pool.length === 0) {
    pool = normalizedCandidates;
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)];
  recordRecentPassage(chosen);
  return chosen;
}
