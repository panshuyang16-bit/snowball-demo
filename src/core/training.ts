import { buildPlannedRounds, countRecallSlots, type RecallRound } from './strategies';
import type {
  RetestReason,
  Strategy,
  TrainingMetrics,
  TrainingWordState,
} from './types';

function withReason(
  state: TrainingWordState,
  reason: RetestReason,
): TrainingWordState {
  return {
    ...state,
    needsRetest: true,
    retestReasons: state.retestReasons.includes(reason)
      ? state.retestReasons
      : [...state.retestReasons, reason],
  };
}

function updateWord(
  states: TrainingWordState[],
  wordId: string,
  update: (state: TrainingWordState) => TrainingWordState,
): TrainingWordState[] {
  return states.map((state) => (state.wordId === wordId ? update(state) : state));
}

export function createWordStates(wordIds: string[]): TrainingWordState[] {
  return wordIds.map((wordId, originalIndex) => ({
    wordId,
    originalIndex,
    isKnownSkipped: false,
    isFocusReview: false,
    isRecallSkipped: false,
    wasRecallSkipped: false,
    needsRetest: false,
    retestReasons: [],
  }));
}

export function markKnownSkipped(
  states: TrainingWordState[],
  wordId: string,
): TrainingWordState[] {
  return updateWord(states, wordId, (state) => ({
    ...state,
    isKnownSkipped: true,
    isRecallSkipped: false,
  }));
}

export function markFocusReview(
  states: TrainingWordState[],
  wordId: string,
): TrainingWordState[] {
  return updateWord(states, wordId, (state) => ({
    ...state,
    isFocusReview: true,
  }));
}

export function skipRecallWord(
  states: TrainingWordState[],
  wordId: string,
): TrainingWordState[] {
  return updateWord(states, wordId, (state) => ({
    ...state,
    isRecallSkipped: true,
    wasRecallSkipped: true,
  }));
}

export function restoreRecallWord(
  states: TrainingWordState[],
  wordId: string,
): TrainingWordState[] {
  return updateWord(states, wordId, (state) => ({
    ...state,
    isRecallSkipped: false,
  }));
}

export function addQuizForgotten(
  states: TrainingWordState[],
  wordId: string,
): TrainingWordState[] {
  return updateWord(states, wordId, (state) =>
    withReason(state, 'quiz-forgotten'),
  );
}

export function filterRecallRound(
  round: RecallRound,
  states: TrainingWordState[],
): RecallRound {
  const included = new Set(
    states
      .filter((state) => !state.isKnownSkipped && !state.isRecallSkipped)
      .map((state) => state.wordId),
  );
  return round.filter((wordId) => included.has(wordId));
}

export function getEligibleQuizWordIds(states: TrainingWordState[]): string[] {
  return states
    .filter((state) => !state.isKnownSkipped)
    .map((state) => state.wordId);
}

export function calculateMetrics(
  strategy: Strategy,
  originalWordIds: string[],
  completedRounds: RecallRound[],
): TrainingMetrics {
  const recalledWords = new Set(completedRounds.flat());
  const actualRecallSlotCount = countRecallSlots(completedRounds);
  const plannedRecallSlotCount = countRecallSlots(
    buildPlannedRounds(strategy, originalWordIds),
  );

  return {
    introducedWordCount: originalWordIds.length,
    recalledUniqueWordCount: recalledWords.size,
    actualRecallSlotCount,
    plannedRecallSlotCount,
    recallCoverageRate:
      originalWordIds.length === 0 ? 0 : recalledWords.size / originalWordIds.length,
    planCompletionRate:
      plannedRecallSlotCount === 0 ? 0 : actualRecallSlotCount / plannedRecallSlotCount,
  };
}
