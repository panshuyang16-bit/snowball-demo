import { beforeEach, describe, expect, it } from 'vitest';
import {
  answerReviewForgotten,
  answerReviewRemembered,
  buildTodayReviewQueue,
  createInitialReviewItem,
  createInitialReviewItemsForTraining,
  deferReviewItem,
} from './reviewPool';
import { loadRetestItems, mergeRetestItem, saveRetestItems } from './retest';
import type { RetestItem, VocabularyWord } from './types';

const word: VocabularyWord = {
  id: 'unit-1-a-analyse',
  english: 'analyse',
  chinese: '分析',
};

function reviewItem(
  overrides: Partial<RetestItem> & Pick<RetestItem, 'wordId'>,
): RetestItem {
  return {
    wordId: overrides.wordId,
    english: overrides.english ?? overrides.wordId,
    chinese: overrides.chinese ?? '释义',
    sourceGroupId: overrides.sourceGroupId ?? 'unit-1-a',
    reasons: overrides.reasons ?? ['quiz-forgotten'],
    stageIndex: overrides.stageIndex ?? 0,
    dueAt: overrides.dueAt ?? '2026-06-17',
    risk: overrides.risk ?? 'normal',
    learnedAt: overrides.learnedAt ?? '2026-06-16',
    lastReviewedAt: overrides.lastReviewedAt,
    lastFirstAttemptResult: overrides.lastFirstAttemptResult,
    lapseCount: overrides.lapseCount ?? 0,
    initialLearningResult: overrides.initialLearningResult,
    retryCount: overrides.retryCount ?? 0,
    selfCorrectionCount: overrides.selfCorrectionCount ?? 0,
  };
}

describe('review pool', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('normalizes legacy retest items into full review state', () => {
    saveRetestItems([
      {
        wordId: 'legacy',
        english: 'legacy',
        chinese: '旧词',
        sourceGroupId: 'unit-old',
        reasons: ['quiz-forgotten'],
      } as RetestItem,
    ]);

    expect(loadRetestItems()).toEqual([
      expect.objectContaining({
        wordId: 'legacy',
        stageIndex: 0,
        dueAt: expect.any(String),
        risk: 'forgotten',
        lapseCount: 0,
        retryCount: 0,
        selfCorrectionCount: 0,
      }),
    ]);
  });

  it('creates next-day D1 review items for first-pass, recovered, and deferred words', () => {
    expect(
      createInitialReviewItem({
        word,
        sourceGroupId: 'unit-1-a',
        learnedAt: '2026-06-17',
        result: 'first-pass',
      }),
    ).toMatchObject({
      stageIndex: 0,
      dueAt: '2026-06-18',
      risk: 'first-pass',
      initialLearningResult: 'first-pass',
    });

    expect(
      createInitialReviewItem({
        word,
        sourceGroupId: 'unit-1-a',
        learnedAt: '2026-06-17',
        result: 'recovered',
        retryCount: 2,
        selfCorrectionCount: 1,
      }),
    ).toMatchObject({
      dueAt: '2026-06-18',
      risk: 'recovered',
      retryCount: 2,
      selfCorrectionCount: 1,
    });

    expect(
      createInitialReviewItem({
        word,
        sourceGroupId: 'unit-1-a',
        learnedAt: '2026-06-17',
        result: 'deferred',
      }),
    ).toMatchObject({
      dueAt: '2026-06-18',
      risk: 'deferred',
      initialLearningResult: 'deferred',
    });
  });

  it('builds today queue by due date, risk, and overdue days', () => {
    const items = [
      reviewItem({ wordId: 'future', dueAt: '2026-06-18', risk: 'deferred' }),
      reviewItem({ wordId: 'normal-overdue', dueAt: '2026-06-14', risk: 'normal' }),
      reviewItem({ wordId: 'recovered-today', dueAt: '2026-06-17', risk: 'recovered' }),
      reviewItem({ wordId: 'deferred-today', dueAt: '2026-06-17', risk: 'deferred' }),
      reviewItem({ wordId: 'forgotten-overdue', dueAt: '2026-06-15', risk: 'forgotten' }),
    ];

    expect(buildTodayReviewQueue(items, '2026-06-17', () => 0.5).map((item) => item.wordId)).toEqual([
      'deferred-today',
      'forgotten-overdue',
      'recovered-today',
      'normal-overdue',
    ]);
  });

  it('advances stage from the actual remembered review date', () => {
    const item = reviewItem({
      wordId: 'd1',
      stageIndex: 0,
      dueAt: '2026-06-12',
      risk: 'forgotten',
    });

    expect(answerReviewRemembered(item, '2026-06-16')).toMatchObject({
      stageIndex: 1,
      dueAt: '2026-06-18',
      risk: 'normal',
      lastReviewedAt: '2026-06-16',
      lastFirstAttemptResult: 'remembered',
    });
  });

  it('keeps D60 at D60 and schedules 60 days later', () => {
    const item = reviewItem({ wordId: 'd60', stageIndex: 5, dueAt: '2026-06-17' });

    expect(answerReviewRemembered(item, '2026-06-17')).toMatchObject({
      stageIndex: 5,
      dueAt: '2026-08-16',
    });
  });

  it('keeps stage and schedules tomorrow after first forgotten answer', () => {
    const item = reviewItem({ wordId: 'd3', stageIndex: 1, dueAt: '2026-06-17' });

    expect(answerReviewForgotten(item, '2026-06-17')).toMatchObject({
      stageIndex: 1,
      dueAt: '2026-06-18',
      risk: 'forgotten',
      lapseCount: 1,
      lastFirstAttemptResult: 'forgotten',
    });
  });

  it('defers the word to tomorrow with highest priority risk', () => {
    const item = reviewItem({ wordId: 'later', stageIndex: 2, dueAt: '2026-06-17' });

    expect(deferReviewItem(item, '2026-06-17')).toMatchObject({
      stageIndex: 2,
      dueAt: '2026-06-18',
      risk: 'deferred',
    });
  });

  it('merges duplicate items into one review state', () => {
    mergeRetestItem(reviewItem({ wordId: 'same', dueAt: '2026-06-17', risk: 'normal' }));
    mergeRetestItem(reviewItem({ wordId: 'same', dueAt: '2026-06-18', risk: 'deferred' }));

    expect(loadRetestItems()).toHaveLength(1);
    expect(loadRetestItems()[0]).toMatchObject({
      wordId: 'same',
      dueAt: '2026-06-18',
      risk: 'deferred',
    });
  });

  it('creates D1 review items for all trained words except warehouse skipped words', () => {
    const words: VocabularyWord[] = [
      { id: 'first', english: 'first', chinese: '第一' },
      { id: 'recovered', english: 'recovered', chinese: '找回' },
      { id: 'deferred', english: 'deferred', chinese: '下次' },
      { id: 'warehouse', english: 'warehouse', chinese: '仓库' },
    ];
    const wordStates = words.map((item, originalIndex) => ({
      wordId: item.id,
      originalIndex,
      isKnownSkipped: item.id === 'warehouse',
      isFocusReview: false,
      isRecallSkipped: false,
      wasRecallSkipped: false,
      needsRetest: false,
      retestReasons: [],
    }));

    expect(
      createInitialReviewItemsForTraining({
        words,
        wordStates,
        sourceGroupId: 'unit-1-a',
        learnedAt: '2026-06-17',
        forgottenWordIds: ['recovered'],
        deferredWordIds: ['deferred'],
        retryCounts: { recovered: 2 },
        selfCorrectionCounts: { recovered: 1 },
      }).map((item) => ({
        wordId: item.wordId,
        risk: item.risk,
        dueAt: item.dueAt,
        retryCount: item.retryCount,
        selfCorrectionCount: item.selfCorrectionCount,
      })),
    ).toEqual([
      {
        wordId: 'first',
        risk: 'first-pass',
        dueAt: '2026-06-18',
        retryCount: 0,
        selfCorrectionCount: 0,
      },
      {
        wordId: 'recovered',
        risk: 'recovered',
        dueAt: '2026-06-18',
        retryCount: 2,
        selfCorrectionCount: 1,
      },
      {
        wordId: 'deferred',
        risk: 'deferred',
        dueAt: '2026-06-18',
        retryCount: 0,
        selfCorrectionCount: 0,
      },
    ]);
  });
});
