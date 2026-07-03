import type { Strategy } from './types';

const LEARNING_SETTINGS_KEY = 'snowball-words:learning-settings:v1';
const LEGACY_STRATEGY_KEY = 'snowball-words:learning-strategy';

const DEFAULT_SETTINGS = {
  strategy: 'sliding-window' as Strategy,
  groupCount: 1,
  wordsPerGroup: 5,
};

interface LearningSettingsInput {
  strategy?: unknown;
  groupCount?: unknown;
  wordsPerGroup?: unknown;
}

export interface StoredLearningSettings {
  strategy: Strategy;
  groupCount: number;
  wordsPerGroup: number;
}

function isLearningStrategy(value: unknown): value is Strategy {
  return value === 'sliding-window' || value === 'reverse-balance';
}

function sanitizeGroupCount(value: unknown): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_SETTINGS.groupCount;
}

function sanitizeWordsPerGroup(value: unknown): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 5 && parsed % 5 === 0
    ? parsed
    : DEFAULT_SETTINGS.wordsPerGroup;
}

function sanitizeSettings(input: LearningSettingsInput): StoredLearningSettings {
  return {
    strategy: isLearningStrategy(input.strategy) ? input.strategy : DEFAULT_SETTINGS.strategy,
    groupCount: sanitizeGroupCount(input.groupCount),
    wordsPerGroup: sanitizeWordsPerGroup(input.wordsPerGroup),
  };
}

export function getLearningSettings(): StoredLearningSettings {
  const stored = localStorage.getItem(LEARNING_SETTINGS_KEY);
  if (stored) {
    try {
      return sanitizeSettings(JSON.parse(stored) as LearningSettingsInput);
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  const legacyStrategy = localStorage.getItem(LEGACY_STRATEGY_KEY);
  return sanitizeSettings({ ...DEFAULT_SETTINGS, strategy: legacyStrategy });
}

export function saveLearningSettings(settings: Partial<StoredLearningSettings>): void {
  const next = sanitizeSettings({
    ...getLearningSettings(),
    ...settings,
  });
  localStorage.setItem(LEARNING_SETTINGS_KEY, JSON.stringify(next));
  localStorage.setItem(LEGACY_STRATEGY_KEY, next.strategy);
}

export function getLearningStrategy(): Strategy {
  return getLearningSettings().strategy;
}

export function saveLearningStrategy(strategy: Strategy): void {
  saveLearningSettings({ strategy });
}

