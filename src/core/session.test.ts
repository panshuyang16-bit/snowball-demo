import { describe, expect, it } from 'vitest';
import {
  answerCurrentQuiz,
  completeRecallRound,
  completeRecallWord,
  createTrainingSession,
  getCompletionQuizReviewItems,
  requeueRememberedQuizWord,
  skipCurrentWordAsKnown,
  submitCurrentWord,
  toggleRecallHint,
} from './session';
import type { Strategy, VocabularyWord } from './types';

const words: VocabularyWord[] = Array.from({ length: 10 }, (_, index) => ({
  id: `w${index + 1}`,
  english: `word-${index + 1}`,
  chinese: `词-${index + 1}`,
}));

function finishTraining(strategy: Strategy) {
  let session = createTrainingSession(strategy, words);

  while (session.stage !== 'quiz') {
    if (session.stage === 'introduce') {
      session = submitCurrentWord(session);
    } else if (session.stage === 'recall') {
      while (session.stage === 'recall') {
        session = completeRecallWord(session);
      }
    } else {
      throw new Error(`Unexpected stage: ${session.stage}`);
    }
  }

  return session;
}

describe('training session', () => {
  it.each([
    ['baseline', 55],
    ['reverse-balance', 100],
    ['sliding-window', 27],
    ['spaced-queue', 30],
  ] satisfies Array<[Strategy, number]>)(
    'runs %s through introduction and recall before quiz',
    (strategy, expectedSlots) => {
      const session = finishTraining(strategy);

      expect(session.completedRounds.flat()).toHaveLength(expectedSlots);
      expect(session.quizWordIds).toHaveLength(10);
    },
  );

  it('removes a known word and compresses later baseline rounds', () => {
    let session = createTrainingSession('baseline', words);

    session = submitCurrentWord(session);
    session = completeRecallWord(session);
    session = skipCurrentWordAsKnown(session);
    session = submitCurrentWord(session);

    expect(session.currentRound).toEqual(['w1', 'w3']);
    expect(session.recallCursor).toBe(0);
    expect(session.currentRecallWordId).toBe('w1');
    expect(session.wordStates[1].isKnownSkipped).toBe(true);
  });

  it('completes without a quiz when every word is already known', () => {
    let session = createTrainingSession('baseline', words);

    while (session.stage === 'introduce') {
      session = skipCurrentWordAsKnown(session);
    }

    expect(session.stage).toBe('complete');
    expect(session.quizWordIds).toEqual([]);
  });

  it('steps through a recall round one highlighted word at a time', () => {
    let session = createTrainingSession('baseline', words);

    session = submitCurrentWord(session);
    session = completeRecallWord(session);
    session = submitCurrentWord(session);

    expect(session.currentRound).toEqual(['w1', 'w2']);
    expect(session.currentRecallWordId).toBe('w1');
    expect(session.recallCursor).toBe(0);

    session = completeRecallWord(session);

    expect(session.stage).toBe('recall');
    expect(session.currentRecallWordId).toBe('w2');
    expect(session.completedRounds).toEqual([['w1'], ['w1']]);

    session = completeRecallWord(session);

    expect(session.stage).toBe('introduce');
    expect(session.completedRounds).toEqual([['w1'], ['w1'], ['w2']]);
  });

  it('toggles the current recall word hint on and off', () => {
    let session = createTrainingSession('baseline', words);

    session = submitCurrentWord(session);
    session = toggleRecallHint(session);

    expect(session.hintedWordIds).toEqual(['w1']);
    expect(session.openHintWordId).toBe('w1');

    session = toggleRecallHint(session);

    expect(session.hintedWordIds).toEqual(['w1']);
    expect(session.openHintWordId).toBeUndefined();
  });

  it('adds a forgotten quiz word to retest and completes the quiz', () => {
    let session = finishTraining('baseline');
    const firstQuizWordId = session.quizWordIds[0];

    session = answerCurrentQuiz(session, 'forgotten');
    while (session.stage === 'quiz' && session.quizRound === 1) {
      session = answerCurrentQuiz(session, 'remembered');
    }

    expect(session.stage).toBe('quiz');
    expect(session.quizRound).toBe(2);
    expect(session.quizWordIds).toEqual([firstQuizWordId]);
    expect(
      session.wordStates.find((state) => state.wordId === firstQuizWordId)?.needsRetest,
    ).toBe(false);

    session = answerCurrentQuiz(session, 'later');

    expect(session.stage).toBe('complete');
    expect(session.forgottenQuizWordIds).toContain(firstQuizWordId);
    expect(
      session.wordStates.find((state) => state.wordId === firstQuizWordId)?.needsRetest,
    ).toBe(true);
  });

  it('allows a remembered quiz answer to be marked mistaken and retried', () => {
    let session = finishTraining('baseline');
    const firstQuizWordId = session.quizWordIds[0];

    session = answerCurrentQuiz(session, 'remembered');
    session = requeueRememberedQuizWord(session, firstQuizWordId);
    while (session.stage === 'quiz' && session.quizRound === 1) {
      session = answerCurrentQuiz(session, 'remembered');
    }

    expect(session.stage).toBe('quiz');
    expect(session.quizRound).toBe(2);
    expect(session.quizWordIds).toEqual([firstQuizWordId]);
    expect(session.rememberedQuizWordIds).not.toContain(firstQuizWordId);
    expect(session.quizSelfCorrectionCounts[firstQuizWordId]).toBe(1);
    expect(session.quizRetryCounts[firstQuizWordId]).toBe(1);
  });

  it('tracks deferred and retry quiz outcomes separately', () => {
    let session = finishTraining('baseline');
    const firstQuizWordId = session.quizWordIds[0];
    const secondQuizWordId = session.quizWordIds[1];

    session = answerCurrentQuiz(session, 'forgotten');
    session = answerCurrentQuiz(session, 'later');

    expect(session.forgottenQuizWordIds).toContain(firstQuizWordId);
    expect(session.quizRetryCounts[firstQuizWordId]).toBe(1);
    expect(session.quizDeferredWordIds).toContain(secondQuizWordId);
  });

  it('orders completion quiz review items by final quiz pressure', () => {
    const session = {
      ...finishTraining('baseline'),
      stage: 'complete' as const,
      rememberedQuizWordIds: ['w2', 'w4'],
      forgottenQuizWordIds: ['w1', 'w2', 'w3'],
      quizDeferredWordIds: ['w1'],
      quizRetryCounts: {
        w1: 1,
        w2: 1,
      },
    };

    expect(getCompletionQuizReviewItems(session).slice(0, 4)).toEqual([
      { wordId: 'w1', status: 'second-round-deferred' },
      { wordId: 'w2', status: 'second-round-remembered' },
      { wordId: 'w3', status: 'first-round-forgotten' },
      { wordId: 'w4', status: 'first-round-remembered' },
    ]);
  });

  it('does not add an intro skipped word to quiz or retest', () => {
    let session = createTrainingSession('spaced-queue', words);

    session = skipCurrentWordAsKnown(session);

    expect(session.wordStates[0]).toMatchObject({
      isKnownSkipped: true,
      needsRetest: false,
      retestReasons: [],
    });
  });

  it('starts past words already stored in the snowball warehouse', () => {
    const session = createTrainingSession('baseline', words, ['w1']);

    expect(session.introCursor).toBe(1);
    expect(session.wordStates[0]).toMatchObject({
      isKnownSkipped: true,
      needsRetest: false,
    });
  });
});
