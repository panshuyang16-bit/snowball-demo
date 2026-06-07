import { describe, expect, it } from 'vitest';
import {
  addQuizForgotten,
  calculateMetrics,
  createWordStates,
  filterRecallRound,
  getEligibleQuizWordIds,
  markKnownSkipped,
  restoreRecallWord,
  skipRecallWord,
} from './training';

const ids = Array.from({ length: 10 }, (_, index) => `w${index + 1}`);

describe('training word state', () => {
  it('keeps recall skip state separate from retest state', () => {
    let states = createWordStates(ids);

    states = skipRecallWord(states, 'w2');
    states = restoreRecallWord(states, 'w2');

    expect(states[1]).toMatchObject({
      isKnownSkipped: false,
      isFocusReview: false,
      isRecallSkipped: false,
      wasRecallSkipped: true,
      needsRetest: false,
      retestReasons: [],
    });
  });

  it('permanently removes a known word from recall, quiz and retest', () => {
    const states = markKnownSkipped(createWordStates(ids), 'w3');

    expect(filterRecallRound(['w1', 'w2', 'w3'], states)).toEqual(['w1', 'w2']);
    expect(getEligibleQuizWordIds(states)).not.toContain('w3');
    expect(states[2].needsRetest).toBe(false);
  });

  it('keeps a recall-skipped word in the quiz without adding retest reasons', () => {
    const states = skipRecallWord(createWordStates(ids), 'w4');

    expect(filterRecallRound(['w3', 'w4', 'w5'], states)).toEqual(['w3', 'w5']);
    expect(getEligibleQuizWordIds(states)).toContain('w4');
    expect(states[3]).toMatchObject({
      isRecallSkipped: true,
      needsRetest: false,
      retestReasons: [],
    });
  });

  it('adds a forgotten quiz word to retest reasons without duplication', () => {
    let states = createWordStates(ids);

    states = addQuizForgotten(states, 'w5');
    states = addQuizForgotten(states, 'w5');

    expect(states[4].retestReasons).toEqual(['quiz-forgotten']);
  });
});

describe('calculateMetrics', () => {
  it('reports coverage and completed recall slots against the unskipped ten-word plan', () => {
    const metrics = calculateMetrics('baseline', ids, [
      ['w1'],
      ['w1', 'w2'],
      ['w1', 'w2', 'w4'],
    ]);

    expect(metrics).toEqual({
      introducedWordCount: 10,
      recalledUniqueWordCount: 3,
      actualRecallSlotCount: 6,
      plannedRecallSlotCount: 55,
      recallCoverageRate: 0.3,
      planCompletionRate: 6 / 55,
    });
  });
});
