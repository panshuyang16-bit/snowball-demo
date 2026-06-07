import type { RetestItem } from './types';

const RETEST_STORAGE_KEY = 'snowball-words:retest-items';

function uniqueReasons(items: RetestItem['reasons']): RetestItem['reasons'] {
  return [...new Set(items)];
}

export function loadRetestItems(): RetestItem[] {
  const stored = localStorage.getItem(RETEST_STORAGE_KEY);
  if (!stored) {
    return [];
  }

  try {
    return JSON.parse(stored) as RetestItem[];
  } catch {
    return [];
  }
}

export function saveRetestItems(items: RetestItem[]): void {
  localStorage.setItem(RETEST_STORAGE_KEY, JSON.stringify(items));
}

export function mergeRetestItem(item: RetestItem): void {
  const items = loadRetestItems();
  const existing = items.find((candidate) => candidate.wordId === item.wordId);

  if (!existing) {
    saveRetestItems([...items, { ...item, reasons: uniqueReasons(item.reasons) }]);
    return;
  }

  saveRetestItems(
    items.map((candidate) =>
      candidate.wordId === item.wordId
        ? {
            ...candidate,
            ...item,
            reasons: uniqueReasons([...candidate.reasons, ...item.reasons]),
          }
        : candidate,
    ),
  );
}

export function removeRetestItem(wordId: string): void {
  saveRetestItems(loadRetestItems().filter((item) => item.wordId !== wordId));
}

