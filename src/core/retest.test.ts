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
      expect.objectContaining({
        wordId: 'w1',
        english: 'essential',
        chinese: '必要的',
        sourceGroupId: 'unit-1-a',
        reasons: ['quiz-forgotten'],
        stageIndex: 0,
        risk: 'forgotten',
        lapseCount: 0,
        retryCount: 0,
        selfCorrectionCount: 0,
      }),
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

  it('keeps review records for the same global word isolated by membership id', () => {
    mergeRetestItem({
      wordId: 'cet4-v1:word-cancel',
      english: 'cancel',
      chinese: '取消',
      sourceGroupId: 'cet4-v1:0:5',
      reasons: ['quiz-forgotten'],
    });
    mergeRetestItem({
      wordId: 'cet6-v1:word-cancel',
      english: 'cancel',
      chinese: '取消，删去',
      sourceGroupId: 'cet6-v1:0:5',
      reasons: ['quiz-forgotten'],
    });

    expect(loadRetestItems().map((item) => item.wordId)).toEqual([
      'cet4-v1:word-cancel',
      'cet6-v1:word-cancel',
    ]);
  });

  it('does not blindly migrate legacy retest entries without membership ids', () => {
    localStorage.setItem(
      'snowball-words:retest-items',
      JSON.stringify([
        {
          wordId: 'word-cancel',
          english: 'cancel',
          chinese: '取消',
          sourceGroupId: 'legacy',
          reasons: ['quiz-forgotten'],
        },
      ]),
    );

    expect(loadRetestItems()).toEqual([]);
  });
});
