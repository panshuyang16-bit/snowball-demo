import {
  addDaysLocal,
  getNextIntervalDays,
  getNextStageIndex,
  getOverdueDays,
  getTodayLocalDate,
  getTomorrowLocalDate,
  isReviewDue,
} from './reviewSchedule';
import type {
  InitialLearningResult,
  RetestItem,
  ReviewRisk,
  TrainingWordState,
  VocabularyWord,
} from './types';

const RISK_RANK: Record<ReviewRisk, number> = {
  deferred: 0,
  forgotten: 1,
  recovered: 1,
  'first-pass': 2,
  normal: 2,
};

interface InitialReviewInput {
  word: VocabularyWord;
  sourceGroupId: string;
  learnedAt: string;
  result: InitialLearningResult;
  retryCount?: number;
  selfCorrectionCount?: number;
}

interface TrainingReviewInput {
  words: VocabularyWord[];
  wordStates: TrainingWordState[];
  sourceGroupId: string;
  learnedAt: string;
  forgottenWordIds: string[];
  deferredWordIds: string[];
  retryCounts: Record<string, number>;
  selfCorrectionCounts: Record<string, number>;
}

function initialRisk(result: InitialLearningResult): ReviewRisk {
  return result;
}

export function createInitialReviewItem({
  word,
  sourceGroupId,
  learnedAt,
  result,
  retryCount = 0,
  selfCorrectionCount = 0,
}: InitialReviewInput): RetestItem {
  return {
    wordId: word.id,
    membershipId: word.membershipId ?? word.id,
    lexiconWordId: word.wordId,
    entryId: word.entryId,
    bookId: word.bookId,
    english: word.english,
    chinese: word.chinese,
    sourceGroupId,
    reasons: ['quiz-forgotten'],
    stageIndex: 0,
    dueAt: getTomorrowLocalDate(learnedAt),
    risk: initialRisk(result),
    learnedAt,
    lapseCount: 0,
    initialLearningResult: result,
    retryCount,
    selfCorrectionCount,
  };
}

export function createInitialReviewItemsForTraining({
  words,
  wordStates,
  sourceGroupId,
  learnedAt,
  forgottenWordIds,
  deferredWordIds,
  retryCounts,
  selfCorrectionCounts,
}: TrainingReviewInput): RetestItem[] {
  const knownSkippedWordIds = new Set(
    wordStates
      .filter((state) => state.isKnownSkipped)
      .map((state) => state.wordId),
  );
  const forgotten = new Set(forgottenWordIds);
  const deferred = new Set(deferredWordIds);

  return words
    .filter((word) => !knownSkippedWordIds.has(word.id))
    .map((word) => {
      const result: InitialLearningResult = deferred.has(word.id)
        ? 'deferred'
        : forgotten.has(word.id)
          ? 'recovered'
          : 'first-pass';
      return createInitialReviewItem({
        word,
        sourceGroupId,
        learnedAt,
        result,
        retryCount: retryCounts[word.id] ?? 0,
        selfCorrectionCount: selfCorrectionCounts[word.id] ?? 0,
      });
    });
}

export function buildTodayReviewQueue(
  items: RetestItem[],
  today = getTodayLocalDate(),
  random: () => number = Math.random,
): RetestItem[] {
  return items
    .filter((item) => isReviewDue(item.dueAt, today))
    .map((item) => ({
      item,
      overdueDays: getOverdueDays(item.dueAt, today),
      tieBreaker: random(),
    }))
    .sort((first, second) => {
      const riskDiff = RISK_RANK[first.item.risk] - RISK_RANK[second.item.risk];
      if (riskDiff !== 0) {
        return riskDiff;
      }

      const overdueDiff = second.overdueDays - first.overdueDays;
      if (overdueDiff !== 0) {
        return overdueDiff;
      }

      return first.tieBreaker - second.tieBreaker;
    })
    .map(({ item }) => item);
}

export function answerReviewRemembered(
  item: RetestItem,
  reviewedAt = getTodayLocalDate(),
): RetestItem {
  const nextStageIndex = getNextStageIndex(item.stageIndex);
  return {
    ...item,
    stageIndex: nextStageIndex,
    dueAt: addDaysLocal(reviewedAt, getNextIntervalDays(item.stageIndex)),
    risk: 'normal',
    lastReviewedAt: reviewedAt,
    lastFirstAttemptResult: 'remembered',
  };
}

export function answerReviewForgotten(
  item: RetestItem,
  reviewedAt = getTodayLocalDate(),
): RetestItem {
  return {
    ...item,
    dueAt: getTomorrowLocalDate(reviewedAt),
    risk: 'forgotten',
    lastReviewedAt: reviewedAt,
    lastFirstAttemptResult: 'forgotten',
    lapseCount: item.lapseCount + 1,
  };
}

export function deferReviewItem(
  item: RetestItem,
  reviewedAt = getTodayLocalDate(),
): RetestItem {
  return {
    ...item,
    dueAt: getTomorrowLocalDate(reviewedAt),
    risk: 'deferred',
    lastReviewedAt: reviewedAt,
  };
}
