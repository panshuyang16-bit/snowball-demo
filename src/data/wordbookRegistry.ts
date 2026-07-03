import type { BookId, OfficialBookId, RuntimeWordBookItem, WordBook } from './lexicon';
import wordBooks from './generated/word-books.json';

export type OfficialWordBook = WordBook & {
  bookId: OfficialBookId;
  shortName: string;
  sourceFile: string;
  totalItems: number;
  usableItems: number;
  enabled: boolean;
};

const runtimeLoaders: Record<OfficialBookId, () => Promise<{ default: RuntimeWordBookItem[] }>> = {
  'cet4-v1': () => import('./generated/runtime/cet4-v1.json'),
  'cet6-v1': () => import('./generated/runtime/cet6-v1.json'),
  'postgraduate-v1': () => import('./generated/runtime/postgraduate-v1.json'),
};

export const officialWordBooks = (wordBooks as OfficialWordBook[]).filter(
  (book) => book.enabled && book.bookId in runtimeLoaders,
);

export const DEFAULT_OFFICIAL_BOOK_ID: OfficialBookId = 'cet4-v1';

export function isOfficialBookId(value: string | null | undefined): value is OfficialBookId {
  return Boolean(value && value in runtimeLoaders);
}

export function findOfficialWordBook(bookId: string | null | undefined): OfficialWordBook | undefined {
  return officialWordBooks.find((book) => book.bookId === bookId);
}

export async function loadRuntimeWordBook(bookId: BookId): Promise<RuntimeWordBookItem[]> {
  if (!isOfficialBookId(String(bookId))) {
    throw new Error(`Unknown official wordbook: ${bookId}`);
  }

  const module = await runtimeLoaders[String(bookId) as OfficialBookId]();
  return module.default;
}

