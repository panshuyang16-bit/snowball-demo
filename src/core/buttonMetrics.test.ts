import { describe, expect, it } from 'vitest';
import {
  buttonMetricKey,
  flattenButtonClickCounts,
  recordButtonClick,
} from './buttonMetrics';

describe('button metrics', () => {
  it('counts button clicks by stage and stable button id', () => {
    let counts = {};

    counts = recordButtonClick(counts, 'introduce', 'reading_completed');
    counts = recordButtonClick(counts, 'introduce', 'reading_completed');
    counts = recordButtonClick(counts, 'recall', 'hint_open');

    expect(counts).toEqual({
      'introduce.reading_completed': 2,
      'recall.hint_open': 1,
    });
    expect(flattenButtonClickCounts(counts)).toEqual({
      'button.introduce.reading_completed': 2,
      'button.recall.hint_open': 1,
    });
  });

  it('builds metric keys without depending on UI copy', () => {
    expect(buttonMetricKey('quiz', 'forgotten')).toBe('button.quiz.forgotten');
  });
});
