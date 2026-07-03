export type Strategy =
  | 'baseline'
  | 'reverse-balance'
  | 'sliding-window'
  | 'spaced-queue';

export type RetestReason = 'quiz-forgotten';
export type InitialLearningResult = 'first-pass' | 'recovered' | 'deferred';
export type ReviewFirstAttemptResult = 'remembered' | 'forgotten';
export type ReviewRisk =
  | 'normal'
  | 'first-pass'
  | 'recovered'
  | 'forgotten'
  | 'deferred';

export interface VocabularyWordCardExample {
  en: string;
  zh?: string;
}

export interface VocabularyWordCard {
  definitionEn?: string;
  examples?: VocabularyWordCardExample[];
  roots?: string[];
  affixes?: string[];
  collocations?: string[];
  usageNotes?: string[];
}

export interface VocabularyWord {
  id: string;
  english: string;
  chinese: string;
  membershipId?: string;
  wordId?: string;
  entryId?: string;
  bookId?: string;
  phoneticUS?: string | null;
  phoneticUK?: string | null;
  card?: VocabularyWordCard;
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

interface RetestItemBase {
  wordId: string;
  membershipId?: string;
  lexiconWordId?: string;
  entryId?: string;
  bookId?: string;
  english: string;
  chinese: string;
  sourceGroupId: string;
  reasons: RetestReason[];
}

interface RetestReviewFields {
  stageIndex: number;
  dueAt: string;
  risk: ReviewRisk;
  learnedAt: string;
  lastReviewedAt?: string;
  lastFirstAttemptResult?: ReviewFirstAttemptResult;
  lapseCount: number;
  initialLearningResult?: InitialLearningResult;
  retryCount: number;
  selfCorrectionCount: number;
}

export type RetestItemInput = RetestItemBase & Partial<RetestReviewFields>;

export interface RetestItem extends RetestItemBase, RetestReviewFields {}

export interface WarehouseItem {
  wordId: string;
  english: string;
  chinese: string;
  sourceGroupId: string;
}
