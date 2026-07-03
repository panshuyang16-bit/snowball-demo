import { beforeEach, describe, expect, it } from 'vitest';
import {
  getBookProgress,
  saveBookProgress,
  updateBookProgress,
} from './bookProgress';

describe('local book progress', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps progress isolated per wordbook', () => {
    saveBookProgress({ bookId: 'cet4-v1', nextBookOrder: 10, updatedAt: '2026-06-17' });
    saveBookProgress({ bookId: 'cet6-v1', nextBookOrder: 20, updatedAt: '2026-06-17' });

    expect(getBookProgress('cet4-v1')).toMatchObject({ nextBookOrder: 10 });
    expect(getBookProgress('cet6-v1')).toMatchObject({ nextBookOrder: 20 });
  });

  it('only moves progress forward', () => {
    saveBookProgress({ bookId: 'cet4-v1', nextBookOrder: 10, updatedAt: '2026-06-17' });

    updateBookProgress('cet4-v1', 5, '2026-06-18');
    expect(getBookProgress('cet4-v1')).toMatchObject({ nextBookOrder: 10 });

    updateBookProgress('cet4-v1', 15, '2026-06-18');
    expect(getBookProgress('cet4-v1')).toMatchObject({ nextBookOrder: 15 });
  });
});

