import type { TrainingSession } from './session';
import type { Strategy } from './types';

const STUDY_SESSION_DRAFT_KEY = 'snowball-words:study-session-draft:v1';

export interface StudySessionDraft {
  sessionId: string;
  groupId: string;
  strategy: Strategy;
  session: TrainingSession;
  savedAt: string;
}

function readDraft(): StudySessionDraft | undefined {
  const stored = localStorage.getItem(STUDY_SESSION_DRAFT_KEY);
  if (!stored) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(stored) as StudySessionDraft;
    return parsed.sessionId && parsed.groupId && parsed.strategy && parsed.session
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveStudySessionDraft(draft: StudySessionDraft): void {
  localStorage.setItem(STUDY_SESSION_DRAFT_KEY, JSON.stringify(draft));
}

export function loadStudySessionDraft(
  groupId: string,
  strategy: Strategy,
): StudySessionDraft | undefined {
  const draft = readDraft();
  if (!draft || draft.groupId !== groupId || draft.strategy !== strategy) {
    return undefined;
  }
  if (draft.session.stage === 'complete') {
    return undefined;
  }
  return draft;
}

export function clearStudySessionDraft(groupId?: string, strategy?: Strategy): void {
  const draft = readDraft();
  if (!draft) {
    return;
  }
  if (groupId && strategy && (draft.groupId !== groupId || draft.strategy !== strategy)) {
    return;
  }
  localStorage.removeItem(STUDY_SESSION_DRAFT_KEY);
}
