import { beforeEach, describe, expect, it } from 'vitest';
import {
  getLearningSettings,
  saveLearningSettings,
} from './learningSettings';

describe('learning settings storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('uses safe defaults for a fresh browser', () => {
    expect(getLearningSettings()).toEqual({
      strategy: 'sliding-window',
      groupCount: 1,
      wordsPerGroup: 5,
    });
  });

  it('persists strategy, group count, and words per group in the versioned key', () => {
    saveLearningSettings({
      strategy: 'reverse-balance',
      groupCount: 3,
      wordsPerGroup: 10,
    });

    expect(localStorage.getItem('snowball-words:learning-settings:v1')).toContain(
      '"wordsPerGroup":10',
    );
    expect(getLearningSettings()).toEqual({
      strategy: 'reverse-balance',
      groupCount: 3,
      wordsPerGroup: 10,
    });
  });

  it('falls back from unsafe persisted values', () => {
    localStorage.setItem(
      'snowball-words:learning-settings:v1',
      JSON.stringify({
        strategy: 'baseline',
        groupCount: 0,
        wordsPerGroup: 7,
      }),
    );

    expect(getLearningSettings()).toEqual({
      strategy: 'sliding-window',
      groupCount: 1,
      wordsPerGroup: 5,
    });
  });
});

