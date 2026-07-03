import { describe, expect, it } from 'vitest';
import {
  REVIEW_STAGE_DAYS,
  addDaysLocal,
  compareLocalDate,
  getNextIntervalDays,
  getNextStageIndex,
  getOverdueDays,
  getStageLabel,
  getTomorrowLocalDate,
  isReviewDue,
} from './reviewSchedule';

describe('review schedule', () => {
  it('derives stage labels from fixed day nodes', () => {
    expect(REVIEW_STAGE_DAYS).toEqual([1, 3, 7, 14, 30, 60]);
    expect(getStageLabel(0)).toBe('D1');
    expect(getStageLabel(5)).toBe('D60');
  });

  it('advances through fixed stages without creating stages after D60', () => {
    expect(getNextStageIndex(0)).toBe(1);
    expect(getNextStageIndex(4)).toBe(5);
    expect(getNextStageIndex(5)).toBe(5);
  });

  it('calculates interval days from adjacent stage nodes', () => {
    expect([0, 1, 2, 3, 4, 5].map(getNextIntervalDays)).toEqual([
      2, 4, 7, 16, 30, 60,
    ]);
  });

  it('adds days using local calendar dates', () => {
    expect(addDaysLocal('2026-06-17', 1)).toBe('2026-06-18');
    expect(addDaysLocal('2026-06-30', 2)).toBe('2026-07-02');
    expect(getTomorrowLocalDate('2026-12-31')).toBe('2027-01-01');
  });

  it('compares due dates by natural day', () => {
    expect(compareLocalDate('2026-06-16', '2026-06-17')).toBe(-1);
    expect(compareLocalDate('2026-06-17', '2026-06-17')).toBe(0);
    expect(compareLocalDate('2026-06-18', '2026-06-17')).toBe(1);
  });

  it('detects due and overdue words', () => {
    expect(isReviewDue('2026-06-16', '2026-06-17')).toBe(true);
    expect(isReviewDue('2026-06-17', '2026-06-17')).toBe(true);
    expect(isReviewDue('2026-06-18', '2026-06-17')).toBe(false);
    expect(getOverdueDays('2026-06-15', '2026-06-17')).toBe(2);
    expect(getOverdueDays('2026-06-17', '2026-06-17')).toBe(0);
    expect(getOverdueDays('2026-06-18', '2026-06-17')).toBe(0);
  });
});
