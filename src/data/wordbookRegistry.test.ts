import { describe, expect, it } from 'vitest';
import {
  officialWordBooks,
  loadRuntimeWordBook,
} from './wordbookRegistry';

describe('official wordbook registry', () => {
  it('shows the three main wordbooks and excludes IELTS listening corpus', () => {
    expect(officialWordBooks.map((book) => book.bookId)).toEqual([
      'cet4-v1',
      'cet6-v1',
      'postgraduate-v1',
    ]);
    expect(officialWordBooks.map((book) => book.sourceFile)).not.toContain(
      'IELTS9988wangyong.json',
    );
  });

  it('loads one runtime wordbook on demand', async () => {
    const cet4 = await loadRuntimeWordBook('cet4-v1');

    expect(cet4[0]).toEqual(
      expect.objectContaining({
        membershipId: 'cet4-v1:word-cancel',
        wordId: 'word-cancel',
        english: 'cancel',
      }),
    );
  });
});

