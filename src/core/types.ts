export type Strategy =
  | 'baseline'
  | 'reverse-balance'
  | 'sliding-window'
  | 'spaced-queue';

export type RetestReason = 'quiz-forgotten';

export interface VocabularyWord {
  id: string;
  english: string;
  chinese: string;
}

export interface TrainingWordState {
  wordId: string;
  originalIndex: number;
  isKnownSkipped: boolean;
  isFocusReview: boolean;
  isRecallSkipped: boolean;
  wasRecallSkipped: boolean;
  needsRetest: boolean;
  retestReasons: RetestReason[];
}

export interface TrainingMetrics {
  introducedWordCount: number;
  recalledUniqueWordCount: number;
  actualRecallSlotCount: number;
  plannedRecallSlotCount: number;
  recallCoverageRate: number;
  planCompletionRate: number;
}

export interface RetestItem {
  wordId: string;
  english: string;
  chinese: string;
  sourceGroupId: string;
  reasons: RetestReason[];
}
