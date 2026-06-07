import type { Strategy } from './types';

export type RecallRound = string[];

function buildBaselineRounds(wordIds: string[]): RecallRound[] {
  return wordIds.map((_, index) => wordIds.slice(0, index + 1));
}

function buildReverseRounds(wordIds: string[]): RecallRound[] {
  const reversed = [...wordIds].reverse();
  return reversed.slice(0, -1).map((_, index) => reversed.slice(0, index + 1));
}

function buildSlidingWindowRounds(wordIds: string[]): RecallRound[] {
  return wordIds.map((_, index) => wordIds.slice(Math.max(0, index - 2), index + 1));
}

function buildSpacedQueueRounds(wordIds: string[]): RecallRound[] {
  const rounds: RecallRound[] = [];
  const scheduled = new Map<number, string[]>();

  const addScheduledWord = (roundIndex: number, wordId: string) => {
    scheduled.set(roundIndex, [...(scheduled.get(roundIndex) ?? []), wordId]);
  };

  wordIds.forEach((wordId, index) => {
    addScheduledWord(index, wordId);
    addScheduledWord(index + 2, wordId);
    addScheduledWord(index + 5, wordId);
  });

  const lastRoundIndex = Math.max(...scheduled.keys(), -1);
  for (let index = 0; index <= lastRoundIndex; index += 1) {
    rounds.push(scheduled.get(index) ?? []);
  }

  return rounds;
}

export function buildPlannedRounds(strategy: Strategy, wordIds: string[]): RecallRound[] {
  switch (strategy) {
    case 'baseline':
      return buildBaselineRounds(wordIds);
    case 'reverse-balance':
      return [...buildBaselineRounds(wordIds), ...buildReverseRounds(wordIds)];
    case 'sliding-window':
      return buildSlidingWindowRounds(wordIds);
    case 'spaced-queue':
      return buildSpacedQueueRounds(wordIds);
  }
}

export function countRecallSlots(rounds: RecallRound[]): number {
  return rounds.reduce((count, round) => count + round.length, 0);
}

