import { describe, expect, it } from 'vitest';
import {
  answerCurrentQuiz,
  completeRecallRound,
  completeRecallWord,
  createTrainingSession,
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

    while (session.stage === 'quiz') {
      session = answerCurrentQuiz(session, false);
    }

    expect(session.stage).toBe('complete');
    expect(session.forgottenQuizWordIds).toHaveLength(10);
    expect(session.wordStates.every((state) => state.needsRetest)).toBe(true);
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
});
