import {
  BotSkillTier,
  PlayerState,
  computeTypingMetricsFromText,
  normalizePassage,
} from './multiplayerMetrics.ts';

export interface BotTierConfig {
  tier: BotSkillTier;
  label: string;
  weight: number;
  minWpm: number;
  maxWpm: number;
  errorRateRange: [number, number];
  correctionChance: number;
  pauseChanceAtSpace: number;
  pauseMsRange: [number, number];
}

/**
 * Weighted bot skill distribution so beginner and average-speed typists
 * appear most frequently while advanced and expert bots remain rarer.
 */
export const BOT_TIER_CONFIGS: readonly BotTierConfig[] = [
  {
    tier: 'beginner',
    label: 'Beginner',
    weight: 0.28,
    minWpm: 10,
    maxWpm: 25,
    errorRateRange: [0.06, 0.12],
    correctionChance: 0.72,
    pauseChanceAtSpace: 0.24,
    pauseMsRange: [280, 950],
  },
  {
    tier: 'casual',
    label: 'Casual',
    weight: 0.30,
    minWpm: 25,
    maxWpm: 40,
    errorRateRange: [0.04, 0.085],
    correctionChance: 0.80,
    pauseChanceAtSpace: 0.16,
    pauseMsRange: [200, 650],
  },
  {
    tier: 'intermediate',
    label: 'Intermediate',
    weight: 0.22,
    minWpm: 40,
    maxWpm: 55,
    errorRateRange: [0.025, 0.06],
    correctionChance: 0.88,
    pauseChanceAtSpace: 0.10,
    pauseMsRange: [140, 440],
  },
  {
    tier: 'advanced',
    label: 'Advanced',
    weight: 0.13,
    minWpm: 55,
    maxWpm: 75,
    errorRateRange: [0.015, 0.04],
    correctionChance: 0.92,
    pauseChanceAtSpace: 0.06,
    pauseMsRange: [100, 300],
  },
  {
    tier: 'expert',
    label: 'Expert',
    weight: 0.07,
    minWpm: 75,
    maxWpm: 100,
    errorRateRange: [0.008, 0.025],
    correctionChance: 0.96,
    pauseChanceAtSpace: 0.03,
    pauseMsRange: [70, 190],
  },
] as const;

const BOT_NAME_POOL = [
  'Aarav',
  'Maya',
  'Rohan',
  'Priya',
  'Liam',
  'Neha',
  'Noah',
  'Kavya',
  'Ethan',
  'Ananya',
  'Falcon',
  'Nova',
  'Velocity',
  'Spark',
  'Titan',
  'Echo',
  'Drift',
  'Pulse',
];

const BOT_AVATAR_POOL = ['bot', 'car', 'rocket', 'zap', 'ghost', 'cpu', 'flame'];

const ADJACENT_KEYS: Record<string, string> = {
  a: 'sqwz',
  b: 'vghn',
  c: 'xdfv',
  d: 'serfcx',
  e: 'wsdr',
  f: 'drtgvc',
  g: 'ftyhbv',
  h: 'gyujnb',
  i: 'ujko',
  j: 'huikmn',
  k: 'jiolm',
  l: 'kop',
  m: 'njk',
  n: 'bhjm',
  o: 'iklp',
  p: 'ol',
  q: 'wa',
  r: 'edft',
  s: 'awedxz',
  t: 'rfgy',
  u: 'yhji',
  v: 'cfgb',
  w: 'qase',
  x: 'zsdc',
  y: 'tghu',
  z: 'asx',
};

export interface BotSimulationState {
  id: string;
  name: string;
  avatarIcon: string;
  tier: BotSkillTier;
  baseTargetWpm: number;
  currentSpeedFactor: number;
  wavePhase: number;
  waveSpeed: number;
  errorRate: number;
  correctionChance: number;
  pauseChanceAtSpace: number;
  pauseMsRange: [number, number];
  /** Actual typed string buffer so metrics match human typing engine 1:1 */
  typedText: string;
  /** Number of pending wrong characters queued to be backspaced */
  pendingBackspaces: number;
  /** Accumulated fractional time toward next keystroke action (ms) */
  actionCooldownMs: number;
  /** Total printable keystrokes including errors & retries */
  totalKeystrokes: number;
  /** Total erroneous printable keystrokes */
  errorKeystrokes: number;
  /** Finished flag & frozen stats */
  finished: boolean;
  finishTimeMs?: number;
  frozenPlayer?: PlayerState;
}

function randomBetween(min: number, max: number, rng: () => number): number {
  return min + (max - min) * rng();
}

export function pickWeightedBotTier(rng: () => number = Math.random): BotTierConfig {
  const totalWeight = BOT_TIER_CONFIGS.reduce((sum, cfg) => sum + cfg.weight, 0);
  let r = rng() * totalWeight;
  for (const cfg of BOT_TIER_CONFIGS) {
    r -= cfg.weight;
    if (r <= 0) return cfg;
  }
  return BOT_TIER_CONFIGS[1];
}

function makeTypoChar(expected: string, rng: () => number): string {
  const lower = expected.toLowerCase();
  const neighbors = ADJACENT_KEYS[lower];
  if (neighbors && neighbors.length > 0) {
    const picked = neighbors[Math.floor(rng() * neighbors.length)];
    return expected === lower ? picked : picked.toUpperCase();
  }
  const fallback = 'etaoinshrdlu';
  const ch = fallback[Math.floor(rng() * fallback.length)];
  return ch === expected ? 'x' : ch;
}

export function createRealisticBot(
  index: number,
  existingNames: Set<string>,
  rng: () => number = Math.random
): { player: PlayerState; sim: BotSimulationState } {
  const tierCfg = pickWeightedBotTier(rng);
  const baseTargetWpm = randomBetween(tierCfg.minWpm, tierCfg.maxWpm, rng);

  // Pick a unique friendly display name
  let baseName = BOT_NAME_POOL[Math.floor(rng() * BOT_NAME_POOL.length)];
  let attempts = 0;
  while (existingNames.has(`${baseName} (Bot)`) && attempts < 25) {
    baseName = BOT_NAME_POOL[Math.floor(rng() * BOT_NAME_POOL.length)];
    attempts++;
  }
  const displayName = existingNames.has(`${baseName} (Bot)`)
    ? `${baseName} ${index + 1} (Bot)`
    : `${baseName} (Bot)`;
  existingNames.add(displayName);

  const id = `bot_${Date.now().toString(36)}_${index}_${Math.floor(rng() * 100_000)}`;
  const avatarIcon = BOT_AVATAR_POOL[Math.floor(rng() * BOT_AVATAR_POOL.length)];

  const sim: BotSimulationState = {
    id,
    name: displayName,
    avatarIcon,
    tier: tierCfg.tier,
    baseTargetWpm,
    currentSpeedFactor: randomBetween(0.88, 1.12, rng),
    wavePhase: randomBetween(0, Math.PI * 2, rng),
    waveSpeed: randomBetween(0.08, 0.22, rng),
    errorRate: randomBetween(tierCfg.errorRateRange[0], tierCfg.errorRateRange[1], rng),
    correctionChance: tierCfg.correctionChance,
    pauseChanceAtSpace: tierCfg.pauseChanceAtSpace,
    pauseMsRange: tierCfg.pauseMsRange,
    typedText: '',
    pendingBackspaces: 0,
    // Realistic human reaction delay at GO! (150ms - 650ms, slightly slower for beginners)
    actionCooldownMs:
      tierCfg.tier === 'beginner'
        ? randomBetween(350, 800, rng)
        : tierCfg.tier === 'casual'
        ? randomBetween(240, 620, rng)
        : randomBetween(140, 420, rng),
    totalKeystrokes: 0,
    errorKeystrokes: 0,
    finished: false,
  };

  const player: PlayerState = {
    id,
    name: displayName,
    avatarIcon,
    progress: 0,
    wpm: 0,
    rawWpm: 0,
    accuracy: 100,
    correctChars: 0,
    incorrectChars: 0,
    totalTypedChars: 0,
    status: 'waiting',
    isBot: true,
    botTier: tierCfg.tier,
    connected: true,
  };

  return { player, sim };
}

export function resetBotSimulation(
  sim: BotSimulationState,
  rng: () => number = Math.random
): PlayerState {
  sim.typedText = '';
  sim.pendingBackspaces = 0;
  sim.totalKeystrokes = 0;
  sim.errorKeystrokes = 0;
  sim.finished = false;
  sim.finishTimeMs = undefined;
  sim.frozenPlayer = undefined;
  sim.currentSpeedFactor = randomBetween(0.88, 1.12, rng);
  sim.wavePhase = randomBetween(0, Math.PI * 2, rng);
  sim.actionCooldownMs =
    sim.tier === 'beginner'
      ? randomBetween(350, 800, rng)
      : sim.tier === 'casual'
      ? randomBetween(240, 620, rng)
      : randomBetween(140, 420, rng);

  return {
    id: sim.id,
    name: sim.name,
    avatarIcon: sim.avatarIcon,
    progress: 0,
    wpm: 0,
    rawWpm: 0,
    accuracy: 100,
    correctChars: 0,
    incorrectChars: 0,
    totalTypedChars: 0,
    status: 'waiting',
    isBot: true,
    botTier: sim.tier,
    connected: true,
  };
}

/**
 * Advances a single bot by deltaMs during an active race.
 * Never rubber-bands or reads human player speeds.
 * Returns a PlayerState calculated by the exact same metric engine as humans.
 */
export function stepBotSimulation(
  sim: BotSimulationState,
  rawPassage: string,
  deltaMs: number,
  elapsedMs: number,
  rng: () => number = Math.random
): PlayerState {
  if (sim.finished && sim.frozenPlayer) {
    return sim.frozenPlayer;
  }

  const passage = normalizePassage(rawPassage);
  const safeDelta = Math.max(0, Math.min(deltaMs, 2000));
  const safeElapsed = Math.max(0, elapsedMs);

  // Subtle Ornstein-Uhlenbeck-like natural speed fluctuation + gentle wave
  sim.wavePhase += (safeDelta / 1000) * sim.waveSpeed * Math.PI * 2;
  const pullToMean = (1.0 - sim.currentSpeedFactor) * 0.12;
  const noise = (rng() - 0.5) * 0.14;
  sim.currentSpeedFactor = Math.min(1.28, Math.max(0.68, sim.currentSpeedFactor + pullToMean + noise));

  const waveMultiplier = 1 + Math.sin(sim.wavePhase) * 0.10;
  // Mild natural fatigue after 45s for non-expert typists
  const fatigue =
    sim.tier === 'expert'
      ? 1
      : Math.max(0.88, 1 - Math.max(0, safeElapsed - 45_000) / 450_000);

  const instantWpm = Math.max(6, sim.baseTargetWpm * sim.currentSpeedFactor * waveMultiplier * fatigue);
  // Average characters per second = (WPM * 5) / 60
  const baseCharIntervalMs = 60_000 / (instantWpm * 5);

  let remainingMs = safeDelta;

  while (remainingMs > 0 && !sim.finished) {
    if (sim.actionCooldownMs > remainingMs) {
      sim.actionCooldownMs -= remainingMs;
      remainingMs = 0;
      break;
    }

    remainingMs -= sim.actionCooldownMs;
    const actionTimeMs = Math.max(0, safeElapsed - remainingMs);

    if (sim.pendingBackspaces > 0 && sim.typedText.length > 0) {
      sim.typedText = sim.typedText.slice(0, -1);
      sim.pendingBackspaces--;
      // Backspace is slightly faster after initial realization pause
      sim.actionCooldownMs = baseCharIntervalMs * randomBetween(0.55, 0.95, rng);
      continue;
    }

    const cursor = sim.typedText.length;
    if (cursor >= passage.length) {
      sim.finished = true;
      sim.finishTimeMs = Math.round(actionTimeMs);
      break;
    }

    const expectedChar = passage[cursor];
    const isSpace = expectedChar === ' ';
    const isUpperOrPunct = /[A-Z.,;:'"!?()-]/.test(expectedChar);

    sim.totalKeystrokes++;

    // Decide whether the bot makes a realistic typo (don't typo on space to keep word boundaries realistic)
    const effectiveErrorRate = isUpperOrPunct ? sim.errorRate * 1.35 : sim.errorRate;
    const makesTypo = !isSpace && rng() < effectiveErrorRate;

    if (makesTypo) {
      sim.errorKeystrokes++;
      sim.typedText += makeTypoChar(expectedChar, rng);

      if (rng() < sim.correctionChance) {
        // Realize mistake after a brief human delay and backspace it
        sim.pendingBackspaces = 1;
        sim.actionCooldownMs = baseCharIntervalMs * randomBetween(1.35, 2.5, rng);
      } else {
        // Leave the typo unfixed and continue typing
        sim.actionCooldownMs = baseCharIntervalMs * randomBetween(0.85, 1.3, rng);
      }
    } else {
      sim.typedText += expectedChar;

      if (sim.typedText.length >= passage.length) {
        sim.finished = true;
        sim.finishTimeMs = Math.round(actionTimeMs);
        break;
      }

      // Per-keystroke jitter + natural pauses at word boundaries & punctuation
      let nextDelay = baseCharIntervalMs * randomBetween(0.7, 1.38, rng);
      if (isUpperOrPunct) {
        nextDelay *= randomBetween(1.12, 1.48, rng);
      }
      if (isSpace && rng() < sim.pauseChanceAtSpace) {
        nextDelay += randomBetween(sim.pauseMsRange[0], sim.pauseMsRange[1], rng);
      } else if (/[.,!?;:]/.test(expectedChar) && rng() < 0.35) {
        nextDelay += randomBetween(90, 280, rng);
      }
      sim.actionCooldownMs = nextDelay;
    }
  }

  const metricElapsedMs = sim.finished ? sim.finishTimeMs ?? safeElapsed : safeElapsed;
  const metrics = computeTypingMetricsFromText({
    passage,
    typedText: sim.typedText,
    totalKeystrokes: sim.totalKeystrokes,
    errorKeystrokes: sim.errorKeystrokes,
    elapsedMs: metricElapsedMs,
    isFinished: sim.finished,
  });

  const snapshot: PlayerState = {
    id: sim.id,
    name: sim.name,
    avatarIcon: sim.avatarIcon,
    progress: metrics.progress,
    wpm: metrics.netWpm,
    rawWpm: metrics.rawWpm,
    accuracy: metrics.accuracy,
    correctChars: metrics.correctChars,
    incorrectChars: metrics.incorrectChars,
    totalTypedChars: metrics.totalTypedChars,
    status: sim.finished ? 'finished' : 'racing',
    isBot: true,
    botTier: sim.tier,
    connected: true,
    finishTimeMs: sim.finished ? sim.finishTimeMs : undefined,
    lastUpdatedAt: Date.now(),
  };

  if (sim.finished) {
    sim.frozenPlayer = snapshot;
  }

  return snapshot;
}
