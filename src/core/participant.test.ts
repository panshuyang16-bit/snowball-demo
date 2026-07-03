import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureParticipantProfile,
  getParticipantProfile,
  markFirstStudyDate,
  updateParticipantDisplayName,
} from './participant';

describe('participant profile', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000001');
  });

  it('creates a stable participant profile on first access', () => {
    const first = ensureParticipantProfile('2026-06-18T08:00:00.000Z');
    const second = ensureParticipantProfile('2026-06-19T08:00:00.000Z');

    expect(first.created).toBe(true);
    expect(first.profile).toMatchObject({
      participantId: 'participant-00000000-0000-4000-8000-000000000001',
      createdAt: '2026-06-18T08:00:00.000Z',
    });
    expect(first.profile.displayName).toMatch(/^测试用户-/);
    expect(second.created).toBe(false);
    expect(second.profile).toEqual(first.profile);
  });

  it('updates display name without changing the stable participant id', () => {
    const { profile } = ensureParticipantProfile('2026-06-18T08:00:00.000Z');

    updateParticipantDisplayName('  小雪  ');

    expect(getParticipantProfile()).toMatchObject({
      participantId: profile.participantId,
      displayName: '小雪',
    });
  });

  it('keeps the first study date once it has been marked', () => {
    ensureParticipantProfile('2026-06-18T08:00:00.000Z');

    markFirstStudyDate('2026-06-18');
    markFirstStudyDate('2026-06-20');

    expect(getParticipantProfile()?.firstStudyDate).toBe('2026-06-18');
  });
});
