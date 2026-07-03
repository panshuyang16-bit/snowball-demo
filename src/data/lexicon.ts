import type { VocabularyWord, VocabularyWordCard } from '../core/types';

export type OfficialBookId = 'cet4-v1' | 'cet6-v1' | 'postgraduate-v1';
export type BookId = OfficialBookId | string;
export type VerificationStatus = 'unreviewed' | 'auto-checked' | 'manual-verified';

export interface LexiconWord {
  wordId: string;
  displayForm: string;
  normalizedForm: string;
  entryType: 'word' | 'phrase' | 'unknown' | string;
  partOfSpeech?: string[];
  sourceRefs?: string[];
  needsReview?: boolean;
}

export interface LearningEntry {
  entryId: string;
  wordId: string;
  meaningZh?: string;
  meaningZhShort?: string;
  meaningZhFull?: string;
  translations?: string[];
  definitionEn?: string;
  partOfSpeech?: string[];
  phonetic?: string | null;
  phoneticUS?: string | null;
  phoneticUK?: string | null;
  needsReview?: boolean;
  dataIssues?: string[];
  verificationStatus?: VerificationStatus;
  card?: VocabularyWordCard;
}

export interface WordBook {
  bookId: BookId;
  name: string;
  shortName?: string;
  description?: string;
  version?: string;
  sourceFile?: string;
  enabled?: boolean;
  totalItems?: number;
  usableItems?: number;
}

export interface WordBookMembership {
  membershipId?: string;
  bookId: BookId;
  entryId: string;
  wordId: string;
  bookOrder?: number;
  sourceOrder: number;
  unit?: string | null;
  themeId?: string | null;
  themeTitle?: string | null;
  displayMeaningOverride?: string;
  verified?: boolean;
  needsReview?: boolean;
  dataIssues?: string[];
  verificationStatus?: VerificationStatus;
}

export interface RuntimeWordBookItem {
  membershipId: string;
  bookId: BookId;
  wordId: string;
  entryId: string;
  english: string;
  translations: string[];
  displayTranslation: string;
  phoneticUS: string | null;
  phoneticUK: string | null;
  bookOrder: number;
  sourceOrder?: number;
  needsReview: boolean;
  dataIssues: string[];
}

export interface BuildTrainingWordsInput {
  words: LexiconWord[];
  entries: LearningEntry[];
  memberships: WordBookMembership[];
  bookId: string;
  unit?: string;
  themeId?: string;
  limit?: number;
}

function trainingWordId(membership: WordBookMembership): string {
  return membership.membershipId ?? `${membership.bookId}:${membership.entryId}`;
}

function pickMeaning(entry: LearningEntry, membership: WordBookMembership): string {
  return (
    membership.displayMeaningOverride ??
    entry.meaningZhShort ??
    entry.meaningZh ??
    entry.meaningZhFull ??
    ''
  );
}

function buildCard(entry: LearningEntry): VocabularyWordCard | undefined {
  const card: VocabularyWordCard = {};

  if (entry.card?.definitionEn ?? entry.definitionEn) {
    card.definitionEn = entry.card?.definitionEn ?? entry.definitionEn;
  }
  if (entry.card?.examples) {
    card.examples = entry.card.examples;
  }
  if (entry.card?.roots) {
    card.roots = entry.card.roots;
  }
  if (entry.card?.affixes) {
    card.affixes = entry.card.affixes;
  }
  if (entry.card?.collocations) {
    card.collocations = entry.card.collocations;
  }
  if (entry.card?.usageNotes) {
    card.usageNotes = entry.card.usageNotes;
  }

  return Object.keys(card).length > 0 ? card : undefined;
}

export function buildTrainingWords({
  words,
  entries,
  memberships,
  bookId,
  unit,
  themeId,
  limit,
}: BuildTrainingWordsInput): VocabularyWord[] {
  const wordById = new Map(words.map((word) => [word.wordId, word]));
  const entryById = new Map(entries.map((entry) => [entry.entryId, entry]));
  const matched = memberships
    .filter((membership) => membership.bookId === bookId)
    .filter((membership) => (unit ? membership.unit === unit : true))
    .filter((membership) => (themeId ? membership.themeId === themeId : true))
    .sort(
      (left, right) =>
        (left.bookOrder ?? left.sourceOrder) - (right.bookOrder ?? right.sourceOrder),
    );

  return matched
    .map((membership): VocabularyWord | undefined => {
      const entry = entryById.get(membership.entryId);
      const word = wordById.get(membership.wordId);
      if (!entry || !word) {
        return undefined;
      }

      return {
        id: trainingWordId(membership),
        english: word.displayForm,
        chinese: pickMeaning(entry, membership),
        wordId: word.wordId,
        entryId: entry.entryId,
        bookId: membership.bookId,
        membershipId: membership.membershipId ?? trainingWordId(membership),
        phoneticUS: entry.phoneticUS,
        phoneticUK: entry.phoneticUK,
        card: buildCard(entry),
      };
    })
    .filter((word): word is VocabularyWord => word !== undefined)
    .slice(0, limit);
}
