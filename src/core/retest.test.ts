import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadRetestItems,
  mergeRetestItem,
  removeRetestItem,
  saveRetestItems,
} from './retest';

describe('retest storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('merges retest reasons without duplicating the word', () => {
    saveRetestItems([
      {
        wordId: 'w1',
        english: 'essential',
        chinese: '必要的',
        sourceGroupId: 'unit-1-a',
        reasons: ['quiz-forgotten'],
      },
    ]);

    mergeRetestItem({
      wordId: 'w1',
      english: 'essential',
      chinese: '必要的',
      sourceGroupId: 'unit-1-a',
      reasons: ['quiz-forgotten'],
    });

    expect(loadRetestItems()).toEqual([
      {
        wordId: 'w1',
        english: 'essential',
        chinese: '必要的',
        sourceGroupId: 'unit-1-a',
        reasons: ['quiz-forgotten'],
      },
    ]);
  });

  it('removes a remembered retest word', () => {
    saveRetestItems([
      {
        wordId: 'w2',
        english: 'avoid',
        chinese: '避免',
        sourceGroupId: 'unit-1-a',
        reasons: ['quiz-forgotten'],
      },
    ]);

    removeRetestItem('w2');

    expect(loadRetestItems()).toEqual([]);
  });
});
