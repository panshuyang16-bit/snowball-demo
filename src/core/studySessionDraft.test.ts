import { beforeEach, describe, expect, it } from 'vitest';
import { createTrainingSession } from './session';
import {
  clearStudySessionDraft,
  loadStudySessionDraft,
  saveStudySessionDraft,
} from './studySessionDraft';
import type { VocabularyWord } from './types';

const words: VocabularyWord[] = [
  {
    id: 'cet4-v1:word-cancel',
    membershipId: 'cet4-v1:word-cancel',
    wordId: 'word-cancel',
    entryId: 'entry-cancel-a',
    bookId: 'cet4-v1',
    english: 'cancel',
    chinese: '取消',
  },
];

describe('study session draft', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves and reloads an unfinished session for the same group and strategy', () => {
    const session = createTrainingSession('sliding-window', words);

    saveStudySessionDraft({
      sessionId: 'session-1',
      groupId: 'cet4-v1:0:5',
      strategy: 'sliding-window',
      session,
      savedAt: '2026-06-18T10:00:00.000Z',
    });

    expect(loadStudySessionDraft('cet4-v1:0:5', 'sliding-window')).toMatchObject({
      sessionId: 'session-1',
      groupId: 'cet4-v1:0:5',
      strategy: 'sliding-window',
      session: {
        words: [
          {
            membershipId: 'cet4-v1:word-cancel',
          },
        ],
      },
    });
    expect(loadStudySessionDraft('cet4-v1:5:5', 'sliding-window')).toBeUndefined();
  });

  it('clears a completed draft', () => {
    saveStudySessionDraft({
      sessionId: 'session-1',
      groupId: 'cet4-v1:0:5',
      strategy: 'sliding-window',
      session: createTrainingSession('sliding-window', words),
      savedAt: '2026-06-18T10:00:00.000Z',
    });

    clearStudySessionDraft('cet4-v1:0:5', 'sliding-window');

    expect(loadStudySessionDraft('cet4-v1:0:5', 'sliding-window')).toBeUndefined();
  });
});
