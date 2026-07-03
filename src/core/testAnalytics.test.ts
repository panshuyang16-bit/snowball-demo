import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAnalytics } from './analytics';
import { ensureParticipantProfile } from './participant';
import {
  exportEventsCsv,
  exportParticipantsCsv,
  getTestDayLabel,
  loadFailedEvents,
  loadLocalEvents,
  summarizeEventsByDay,
} from './testAnalytics';

describe('test analytics', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000001');
    ensureParticipantProfile('2026-06-18T08:00:00.000Z');
  });

  it('stores events locally with participant and membership identity before transport', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const analytics = createAnalytics(write, () => '2026-06-18T10:00:00.000Z');

    await analytics.trackEvent({
      type: 'quiz_answered',
      sessionId: 'session-1',
      groupSessionId: 'session-1',
      bookId: 'cet4-v1',
      membershipId: 'cet4-v1:word-cancel',
      wordId: 'word-cancel',
      entryId: 'entry-cancel-a',
      payload: {
        answer: 'remembered',
        attemptIndex: 1,
        isFirstAttempt: true,
        phase: 'quiz',
      },
    });

    expect(loadLocalEvents()).toMatchObject([
      {
        eventName: 'quiz_answered',
        participantId: 'participant-00000000-0000-4000-8000-000000000001',
        displayName: expect.stringMatching(/^测试用户-/),
        sessionId: 'session-1',
        groupSessionId: 'session-1',
        bookId: 'cet4-v1',
        membershipId: 'cet4-v1:word-cancel',
        wordId: 'word-cancel',
        entryId: 'entry-cancel-a',
      },
    ]);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('adds transport failures to a failed queue without throwing', async () => {
    const analytics = createAnalytics(
      vi.fn().mockRejectedValue(new Error('offline')),
      () => '2026-06-18T10:00:00.000Z',
    );

    await expect(analytics.trackEvent({ type: 'app_opened' })).resolves.toBeUndefined();

    expect(loadLocalEvents()).toHaveLength(1);
    expect(loadFailedEvents()).toMatchObject([
      {
        eventName: 'app_opened',
        failureReason: 'offline',
      },
    ]);
  });

  it('marks first study date from study_plan_started and calculates test days', async () => {
    const analytics = createAnalytics(vi.fn(), () => '2026-06-18T10:00:00.000Z');

    await analytics.trackEvent({ type: 'study_plan_started' });

    expect(getTestDayLabel('2026-06-18', '2026-06-18')).toBe('D0');
    expect(getTestDayLabel('2026-06-18', '2026-06-19')).toBe('D1');
    expect(getTestDayLabel('2026-06-18', '2026-06-21')).toBe('D3');
    expect(getTestDayLabel('2026-06-18', '2026-06-23')).toBe('D5');
    expect(getTestDayLabel('2026-06-18', '2026-06-28')).toBe('D10');
    expect(getTestDayLabel('2026-06-18', '2026-07-01')).toBe('after-D12');
  });

  it('exports events and participants as CSV', async () => {
    const analytics = createAnalytics(vi.fn(), () => '2026-06-18T10:00:00.000Z');

    await analytics.trackEvent({
      type: 'quiz_answered',
      sessionId: 'session-1',
      membershipId: 'cet4-v1:word-cancel',
      payload: { answer: 'forgotten' },
    });

    expect(exportEventsCsv()).toContain(
      'eventId,eventName,occurredAt,participantId,displayName,sessionId,groupSessionId,bookId,membershipId,wordId,entryId,payloadJson',
    );
    expect(exportEventsCsv()).toContain('quiz_answered');
    expect(exportEventsCsv()).toContain('cet4-v1:word-cancel');
    expect(exportParticipantsCsv()).toContain(
      'participantId,displayName,createdAt,manualRemindedAt,firstStudyDate',
    );
    expect(summarizeEventsByDay()).toMatchObject([
      {
        date: '2026-06-18',
        quiz_answered: 1,
      },
    ]);
  });
});
