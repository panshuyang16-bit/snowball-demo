import { buildPlannedRounds, type RecallRound } from './strategies';
import {
  addQuizForgotten,
  createWordStates,
  filterRecallRound,
  getEligibleQuizWordIds,
  markFocusReview,
  markKnownSkipped,
  restoreRecallWord,
  skipRecallWord,
} from './training';
import type { Strategy, TrainingWordState, VocabularyWord } from './types';

export type SessionStage = 'introduce' | 'focus-extra' | 'recall' | 'quiz' | 'complete';

export interface TrainingSession {
  strategy: Strategy;
  words: VocabularyWord[];
  wordStates: TrainingWordState[];
  stage: SessionStage;
  introCursor: number;
  activeWordIds: string[];
  currentRoundTemplate: RecallRound;
  currentRound: RecallRound;
  recallCursor: number;
  currentRecallWordId?: string;
  pendingRounds: RecallRound[];
  supplementsQueued: boolean;
  completedRounds: RecallRound[];
  quizWordIds: string[];
  quizCursor: number;
  rememberedQuizWordIds: string[];
  forgottenQuizWordIds: string[];
  hintedWordIds: string[];
  openHintWordId?: string;
  spacedMissedRecallCounts: Record<string, number>;
  recoveryRounds: RecallRound[];
}

function shuffle<T>(items: T[]): T[] {
  return [...items].sort(() => Math.random() - 0.5);
}

function mergeRounds(first: RecallRound, second: RecallRound): RecallRound {
  return [...new Set([...first, ...second])];
}

function filterSessionRound(
  session: TrainingSession,
  template: RecallRound,
): RecallRound {
  const filtered = filterRecallRound(template, session.wordStates);
  if (session.strategy !== 'spaced-queue') {
    return filtered;
  }

  const completedAppearances = new Map<string, number>();
  session.completedRounds.flat().forEach((wordId) => {
    completedAppearances.set(wordId, (completedAppearances.get(wordId) ?? 0) + 1);
  });

  return filtered.filter((wordId) => (completedAppearances.get(wordId) ?? 0) < 3);
}

function enterRecallRound(
  session: TrainingSession,
  template: RecallRound,
): TrainingSession {
  const [recoveryRound = [], ...remainingRecoveryRounds] = session.recoveryRounds;
  const mergedTemplate = mergeRounds(template, recoveryRound);
  return {
    ...session,
    stage: 'recall',
    recoveryRounds: session.recoveryRounds.length > 0 ? remainingRecoveryRounds : [],
    currentRoundTemplate: mergedTemplate,
    currentRound: filterSessionRound(session, mergedTemplate),
    recallCursor: 0,
    currentRecallWordId: filterSessionRound(session, mergedTemplate)[0],
    openHintWordId: undefined,
  };
}

function enterQuiz(session: TrainingSession): TrainingSession {
  const quizWordIds = shuffle(getEligibleQuizWordIds(session.wordStates));
  return {
    ...session,
    stage: quizWordIds.length === 0 ? 'complete' : 'quiz',
    currentRound: [],
    currentRoundTemplate: [],
    recallCursor: 0,
    currentRecallWordId: undefined,
    quizWordIds,
    quizCursor: 0,
    openHintWordId: undefined,
  };
}

function queueSupplementalRounds(session: TrainingSession): TrainingSession {
  if (session.supplementsQueued) {
    return session;
  }

  const rounds = buildPlannedRounds(session.strategy, session.activeWordIds);
  return {
    ...session,
    supplementsQueued: true,
    pendingRounds: rounds.slice(session.activeWordIds.length),
  };
}

function enterNextRecallOrQuiz(session: TrainingSession): TrainingSession {
  let updated = queueSupplementalRounds(session);

  while (updated.pendingRounds.length > 0 || updated.recoveryRounds.length > 0) {
    const [nextRound = [], ...remaining] = updated.pendingRounds;
    const next = enterRecallRound({ ...updated, pendingRounds: remaining }, nextRound);
    if (next.currentRound.length > 0) {
      return next;
    }
    updated = next;
  }

  return enterQuiz(updated);
}

function advanceAfterIntroduction(session: TrainingSession): TrainingSession {
  if (session.introCursor < session.words.length) {
    return { ...session, stage: 'introduce' };
  }

  return enterNextRecallOrQuiz(session);
}

function acceptCurrentWord(session: TrainingSession): TrainingSession {
  const currentWord = session.words[session.introCursor];
  if (!currentWord) {
    return advanceAfterIntroduction(session);
  }

  const activeWordIds = [...session.activeWordIds, currentWord.id];
  const plannedRounds = buildPlannedRounds(session.strategy, activeWordIds);
  const primaryRound = plannedRounds[activeWordIds.length - 1] ?? [];

  return enterRecallRound(
    {
      ...session,
      introCursor: session.introCursor + 1,
      activeWordIds,
    },
    primaryRound,
  );
}

export function createTrainingSession(
  strategy: Strategy,
  words: VocabularyWord[],
): TrainingSession {
  return {
    strategy,
    words,
    wordStates: createWordStates(words.map((word) => word.id)),
    stage: words.length === 0 ? 'quiz' : 'introduce',
    introCursor: 0,
    activeWordIds: [],
    currentRoundTemplate: [],
    currentRound: [],
    recallCursor: 0,
    currentRecallWordId: undefined,
    pendingRounds: [],
    supplementsQueued: false,
    completedRounds: [],
    quizWordIds: [],
    quizCursor: 0,
    rememberedQuizWordIds: [],
    forgottenQuizWordIds: [],
    hintedWordIds: [],
    openHintWordId: undefined,
    spacedMissedRecallCounts: {},
    recoveryRounds: [],
  };
}

export function submitCurrentWord(session: TrainingSession): TrainingSession {
  return acceptCurrentWord(session);
}

export function skipCurrentWordAsKnown(session: TrainingSession): TrainingSession {
  const currentWord = session.words[session.introCursor];
  if (!currentWord) {
    return advanceAfterIntroduction(session);
  }

  return advanceAfterIntroduction({
    ...session,
    introCursor: session.introCursor + 1,
    wordStates: markKnownSkipped(session.wordStates, currentWord.id),
  });
}

export function markCurrentWordFocus(session: TrainingSession): TrainingSession {
  const currentWord = session.words[session.introCursor];
  if (!currentWord) {
    return session;
  }

  return {
    ...session,
    stage: 'focus-extra',
    wordStates: markFocusReview(session.wordStates, currentWord.id),
  };
}

export function completeFocusReading(session: TrainingSession): TrainingSession {
  return acceptCurrentWord(session);
}

export function completeRecallRound(session: TrainingSession): TrainingSession {
  let next = session;
  while (next.stage === 'recall') {
    next = completeRecallWord(next);
  }
  return next;
}

export function completeRecallWord(session: TrainingSession): TrainingSession {
  const wordId = session.currentRecallWordId;
  if (!wordId) {
    return completeCurrentRound(session);
  }

  const completedRounds = [...session.completedRounds, [wordId]];
  const nextCursor = session.recallCursor + 1;

  if (nextCursor < session.currentRound.length) {
    return {
      ...session,
      completedRounds,
      recallCursor: nextCursor,
      currentRecallWordId: session.currentRound[nextCursor],
      openHintWordId: undefined,
    };
  }

  return completeCurrentRound({
    ...session,
    completedRounds,
    recallCursor: nextCursor,
    currentRecallWordId: undefined,
    openHintWordId: undefined,
  });
}

function completeCurrentRound(session: TrainingSession): TrainingSession {
  const spacedMissedRecallCounts = { ...session.spacedMissedRecallCounts };

  if (session.strategy === 'spaced-queue') {
    session.currentRoundTemplate.forEach((wordId) => {
      if (!session.currentRound.includes(wordId)) {
        spacedMissedRecallCounts[wordId] = (spacedMissedRecallCounts[wordId] ?? 0) + 1;
      }
    });
  }

  const updated = { ...session, spacedMissedRecallCounts };

  if (updated.introCursor < updated.words.length) {
    return { ...updated, stage: 'introduce' };
  }

  return enterNextRecallOrQuiz(updated);
}

export function skipSessionRecallWord(
  session: TrainingSession,
  wordId: string,
): TrainingSession {
  const wordStates = skipRecallWord(session.wordStates, wordId);
  const currentRound = filterSessionRound(
    { ...session, wordStates },
    session.currentRoundTemplate,
  );
  const nextCursor = Math.min(session.recallCursor, Math.max(currentRound.length - 1, 0));
  return {
    ...session,
    wordStates,
    currentRound,
    recallCursor: nextCursor,
    currentRecallWordId: currentRound[nextCursor],
    openHintWordId: undefined,
  };
}

function appendRecoveryRounds(
  rounds: RecallRound[],
  wordId: string,
  count: number,
): RecallRound[] {
  const updated = rounds.map((round) => [...round]);
  const offsets = [0, 2, 5];
  offsets.slice(0, count).forEach((offset) => {
    while (updated.length <= offset) {
      updated.push([]);
    }
    updated[offset] = mergeRounds(updated[offset], [wordId]);
  });
  return updated;
}

export function restoreSessionRecallWord(
  session: TrainingSession,
  wordId: string,
): TrainingSession {
  const wordStates = restoreRecallWord(session.wordStates, wordId);
  const missedCount =
    session.strategy === 'spaced-queue'
      ? (session.spacedMissedRecallCounts[wordId] ?? 0)
      : 0;
  const spacedMissedRecallCounts = { ...session.spacedMissedRecallCounts };
  spacedMissedRecallCounts[wordId] = 0;
  const currentRound = filterSessionRound(
    { ...session, wordStates },
    session.currentRoundTemplate,
  );
  const restoredIndex = currentRound.indexOf(wordId);
  const nextCursor = restoredIndex >= 0 ? restoredIndex : session.recallCursor;

  return {
    ...session,
    wordStates,
    spacedMissedRecallCounts,
    recoveryRounds: appendRecoveryRounds(session.recoveryRounds, wordId, missedCount),
    currentRound,
    recallCursor: nextCursor,
    currentRecallWordId: currentRound[nextCursor],
    openHintWordId: undefined,
  };
}

export function revealHint(session: TrainingSession, wordId: string): TrainingSession {
  return {
    ...session,
    hintedWordIds: session.hintedWordIds.includes(wordId)
      ? session.hintedWordIds
      : [...session.hintedWordIds, wordId],
  };
}

export function toggleRecallHint(session: TrainingSession): TrainingSession {
  const wordId = session.currentRecallWordId;
  if (!wordId) {
    return session;
  }

  const isOpening = session.openHintWordId !== wordId;
  return {
    ...session,
    openHintWordId: isOpening ? wordId : undefined,
    hintedWordIds: !isOpening || session.hintedWordIds.includes(wordId)
      ? session.hintedWordIds
      : [...session.hintedWordIds, wordId],
  };
}

export function jumpToRecallWord(
  session: TrainingSession,
  wordId: string,
): TrainingSession {
  const index = session.currentRound.indexOf(wordId);
  if (index < 0) {
    return session;
  }

  return {
    ...session,
    recallCursor: index,
    currentRecallWordId: wordId,
    openHintWordId: undefined,
  };
}

export function answerCurrentQuiz(
  session: TrainingSession,
  remembered: boolean,
): TrainingSession {
  const wordId = session.quizWordIds[session.quizCursor];
  if (!wordId) {
    return { ...session, stage: 'complete' };
  }

  const quizCursor = session.quizCursor + 1;
  const isComplete = quizCursor >= session.quizWordIds.length;

  return {
    ...session,
    stage: isComplete ? 'complete' : 'quiz',
    quizCursor,
    wordStates: remembered
      ? session.wordStates
      : addQuizForgotten(session.wordStates, wordId),
    rememberedQuizWordIds: remembered
      ? [...session.rememberedQuizWordIds, wordId]
      : session.rememberedQuizWordIds,
    forgottenQuizWordIds: remembered
      ? session.forgottenQuizWordIds
      : [...session.forgottenQuizWordIds, wordId],
  };
}
