import type { RetestItem, RetestItemInput } from './types';
import { getTodayLocalDate } from './reviewSchedule';

const RETEST_STORAGE_KEY = 'snowball-words:retest-items:v2';

function uniqueReasons(items: RetestItem['reasons']): RetestItem['reasons'] {
  return [...new Set(items)];
}

function normalizeRetestItem(item: RetestItemInput): RetestItem {
  const today = getTodayLocalDate();
  return {
    ...item,
    reasons: uniqueReasons(item.reasons ?? ['quiz-forgotten']),
    stageIndex: item.stageIndex ?? 0,
    dueAt: item.dueAt ?? today,
    risk: item.risk ?? 'forgotten',
    learnedAt: item.learnedAt ?? today,
    lapseCount: item.lapseCount ?? 0,
    retryCount: item.retryCount ?? 0,
    selfCorrectionCount: item.selfCorrectionCount ?? 0,
  };
}

export function loadRetestItems(): RetestItem[] {
  const stored = localStorage.getItem(RETEST_STORAGE_KEY);
  if (!stored) {
    return [];
  }

  try {
    return (JSON.parse(stored) as RetestItemInput[]).map(normalizeRetestItem);
  } catch {
    return [];
  }
}

export function saveRetestItems(items: RetestItemInput[]): void {
  localStorage.setItem(RETEST_STORAGE_KEY, JSON.stringify(items.map(normalizeRetestItem)));
}

export function mergeRetestItem(item: RetestItemInput): void {
  const items = loadRetestItems();
  const existing = items.find((candidate) => candidate.wordId === item.wordId);

  if (!existing) {
    saveRetestItems([...items, normalizeRetestItem(item)]);
    return;
  }

  saveRetestItems(
    items.map((candidate) =>
      candidate.wordId === item.wordId
        ? {
            ...candidate,
            ...normalizeRetestItem(item),
            reasons: uniqueReasons([...candidate.reasons, ...item.reasons]),
          }
        : candidate,
    ),
  );
}

export function removeRetestItem(wordId: string): void {
  saveRetestItems(loadRetestItems().filter((item) => item.wordId !== wordId));
}
