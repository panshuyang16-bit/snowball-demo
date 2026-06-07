import { describe, expect, it } from 'vitest';
import { buildPlannedRounds, countRecallSlots } from './strategies';

const words = Array.from({ length: 10 }, (_, index) => `w${index + 1}`);

describe('buildPlannedRounds', () => {
  it('builds the baseline prefix snowball', () => {
    const rounds = buildPlannedRounds('baseline', words);

    expect(rounds[0]).toEqual(['w1']);
    expect(rounds[3]).toEqual(['w1', 'w2', 'w3', 'w4']);
    expect(rounds.at(-1)).toEqual(words);
    expect(countRecallSlots(rounds)).toBe(55);
  });

  it('adds a reverse snowball to balance word appearances', () => {
    const rounds = buildPlannedRounds('reverse-balance', words);

    expect(rounds[10]).toEqual(['w10']);
    expect(rounds.at(-1)).toEqual([
      'w10',
      'w9',
      'w8',
      'w7',
      'w6',
      'w5',
      'w4',
      'w3',
      'w2',
    ]);
    expect(countRecallSlots(rounds)).toBe(100);
  });

  it('slides a three-word review window', () => {
    const rounds = buildPlannedRounds('sliding-window', words);

    expect(rounds).toEqual([
      ['w1'],
      ['w1', 'w2'],
      ['w1', 'w2', 'w3'],
      ['w2', 'w3', 'w4'],
      ['w3', 'w4', 'w5'],
      ['w4', 'w5', 'w6'],
      ['w5', 'w6', 'w7'],
      ['w6', 'w7', 'w8'],
      ['w7', 'w8', 'w9'],
      ['w8', 'w9', 'w10'],
    ]);
    expect(countRecallSlots(rounds)).toBe(27);
  });

  it('spaces three appearances with one and then two full rounds between them', () => {
    const rounds = buildPlannedRounds('spaced-queue', words);
    const appearances = new Map<string, number[]>();

    rounds.forEach((round, roundIndex) => {
      round.forEach((wordId) => {
        appearances.set(wordId, [...(appearances.get(wordId) ?? []), roundIndex]);
      });
    });

    expect(appearances.get('w1')).toEqual([0, 2, 5]);
    expect(appearances.get('w10')).toEqual([9, 11, 14]);
    expect(countRecallSlots(rounds)).toBe(30);
  });

  it('compresses skipped known words by accepting only active ids', () => {
    const rounds = buildPlannedRounds('baseline', ['w1', 'w3', 'w5']);

    expect(rounds).toEqual([['w1'], ['w1', 'w3'], ['w1', 'w3', 'w5']]);
  });
});

