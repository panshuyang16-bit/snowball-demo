import type { BookId } from '../data/lexicon';

const BOOK_PROGRESS_KEY = 'snowball-words:book-progress:v1';

export interface LocalBookProgress {
  bookId: BookId;
  nextBookOrder: number;
  updatedAt: string;
}

function readAllProgress(): LocalBookProgress[] {
  const stored = localStorage.getItem(BOOK_PROGRESS_KEY);
  if (!stored) {
    return [];
  }

  try {
    const parsed = JSON.parse(stored) as LocalBookProgress[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAllProgress(items: LocalBookProgress[]): void {
  localStorage.setItem(BOOK_PROGRESS_KEY, JSON.stringify(items));
}

export function getBookProgress(bookId: BookId): LocalBookProgress {
  return (
    readAllProgress().find((item) => item.bookId === bookId) ?? {
      bookId,
      nextBookOrder: 0,
      updatedAt: '',
    }
  );
}

export function saveBookProgress(progress: LocalBookProgress): void {
  const items = readAllProgress();
  const existing = items.find((item) => item.bookId === progress.bookId);
  const next = existing
    ? items.map((item) => (item.bookId === progress.bookId ? progress : item))
    : [...items, progress];
  saveAllProgress(next);
}

export function updateBookProgress(
  bookId: BookId,
  nextBookOrder: number,
  updatedAt = new Date().toISOString(),
): void {
  const current = getBookProgress(bookId);
  saveBookProgress({
    bookId,
    nextBookOrder: Math.max(current.nextBookOrder, nextBookOrder),
    updatedAt,
  });
}

