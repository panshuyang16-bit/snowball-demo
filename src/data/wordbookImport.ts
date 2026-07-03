import type { VocabularyWord } from '../core/types';
import type {
  BookId,
  LearningEntry,
  LexiconWord,
  RuntimeWordBookItem,
  VerificationStatus,
  WordBook,
  WordBookMembership,
} from './lexicon';
import type { WordGroup } from './wordGroups';

export interface RawWordItem {
  name?: unknown;
  trans?: unknown;
  usphone?: unknown;
  ukphone?: unknown;
}

export interface WordBookSource {
  bookId: BookId;
  name: string;
  shortName: string;
  version: string;
  sourceFile: string;
  items: RawWordItem[];
}

export interface LearningSettingsInput {
  groupCount?: unknown;
  wordsPerGroup?: unknown;
}

export interface LearningSettings {
  groupCount: number;
  wordsPerGroup: number;
}

export interface WordBookImportReport {
  bookId: BookId;
  sourceFile: string;
  rawItemCount: number;
  usableItemCount: number;
  unusableItemCount: number;
  missingUSPhoneticCount: number;
  missingUKPhoneticCount: number;
  needsReviewCount: number;
  duplicateRawItemCount: number;
  duplicateDifferentEntryCount: number;
  undefinedIssueCount: number;
  mixedLanguageIssueCount: number;
  issueCounts: Record<string, number>;
}

export interface WordBookImportResult {
  words: LexiconWord[];
  entries: LearningEntry[];
  wordBooks: WordBook[];
  memberships: WordBookMembership[];
  runtime: Record<string, RuntimeWordBookItem[]>;
  reports: Record<string, WordBookImportReport>;
}

interface NormalizedRawItem {
  sourceOrder: number;
  displayForm: string;
  normalizedForm: string;
  wordId: string;
  translations: string[];
  displayTranslation: string;
  phoneticUS: string | null;
  phoneticUK: string | null;
  partOfSpeech: string[];
  dataIssues: string[];
  needsReview: boolean;
  usable: boolean;
  entryId: string;
}

const DEFAULT_LEARNING_SETTINGS: LearningSettings = {
  groupCount: 1,
  wordsPerGroup: 5,
};

const CONTROL_AND_INVISIBLE_PATTERN = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g;
const MULTISPACE_PATTERN = /\s+/g;
const CJK_PATTERN = /[\u3400-\u9fff]/;
const PHONETIC_LIKE_PATTERN = /^[ˈˌA-Za-zɪʊʌəɚɝæɑɒɔɛeɜθðʃʒŋːˑ.,;:'`\-\s/]+$/;
const POS_VALUES = [
  'n',
  'v',
  'vt',
  'vi',
  'adj',
  'adv',
  'prep',
  'conj',
  'pron',
  'num',
  'art',
  'int',
  'det',
  'aux',
  'modal',
];

function cleanText(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }

  return value
    .normalize('NFC')
    .replace(CONTROL_AND_INVISIBLE_PATTERN, '')
    .replace(MULTISPACE_PATTERN, ' ')
    .trim();
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(7, '0');
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || `unknown-${stableHash(value)}`;
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function addIssue(counts: Record<string, number>, issue: string) {
  counts[issue] = (counts[issue] ?? 0) + 1;
}

export function normalizeWordName(name: unknown): {
  displayForm: string;
  normalizedForm: string;
  wordId: string;
} {
  const displayForm = cleanText(name);
  const normalizedForm = displayForm.toLowerCase();
  return {
    displayForm,
    normalizedForm,
    wordId: `word-${slugify(normalizedForm)}`,
  };
}

function normalizeTranslations(trans: unknown): string[] {
  const rawItems = Array.isArray(trans) ? trans : [trans];
  return unique(rawItems.map(cleanText).filter(Boolean));
}

function normalizePhonetic(value: unknown, displayForm: string, dataIssues: string[], field: string) {
  const phonetic = cleanText(value);
  if (!phonetic) {
    return null;
  }

  if (phonetic.toLowerCase() === displayForm.toLowerCase()) {
    dataIssues.push(`${field}-equals-word`);
    return null;
  }

  if (/\b(undefined|null|nan)\b/i.test(phonetic)) {
    dataIssues.push(`${field}-contains-invalid-token`);
    return null;
  }

  return phonetic;
}

function parsePartOfSpeech(translations: string[], dataIssues: string[]): string[] {
  const joined = translations.join(' ');
  const candidates: string[] = [];

  const parentheticalMatches = joined.matchAll(/\(([^)]{1,30})\)/g);
  for (const match of parentheticalMatches) {
    candidates.push(match[1]);
  }

  const prefixMatches = joined.matchAll(
    /(?:^|[；;，,]\s*)((?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|det|aux|modal)(?:[.&/、\s]*(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|det|aux|modal))*\.)\s*/gi,
  );
  for (const match of prefixMatches) {
    candidates.push(match[1]);
  }

  const parsed = unique(
    candidates.flatMap((candidate) =>
      candidate
        .toLowerCase()
        .replace(/&/g, ' ')
        .replace(/\//g, ' ')
        .replace(/、/g, ' ')
        .split(/\s+/)
        .map((part) => part.replace(/\.$/, '').trim())
        .filter((part) => POS_VALUES.includes(part)),
    ),
  );

  if (/\((?:[a-z.&/\s]+)\)/i.test(joined) && parsed.length === 0) {
    dataIssues.push('unparsed-part-of-speech');
  }

  return parsed;
}

function hasUnclosedBracket(value: string): boolean {
  const pairs: Array<[string, string]> = [
    ['(', ')'],
    ['（', '）'],
    ['[', ']'],
    ['【', '】'],
  ];
  return pairs.some(
    ([open, close]) => value.split(open).length !== value.split(close).length,
  );
}

function detectTranslationIssues(
  translations: string[],
  displayForm: string,
  dataIssues: string[],
) {
  translations.forEach((translation) => {
    if (/\b(undefined|null|nan)\b/i.test(translation)) {
      dataIssues.push('translation-contains-invalid-token');
    }
    if (translation.toLowerCase() === displayForm.toLowerCase()) {
      dataIssues.push('translation-equals-word');
    }
    if (hasUnclosedBracket(translation)) {
      dataIssues.push('unclosed-bracket');
    }
    if (!CJK_PATTERN.test(translation) && PHONETIC_LIKE_PATTERN.test(translation)) {
      dataIssues.push('translation-suspicious-phonetic');
    }
    if (/personified/i.test(translation)) {
      dataIssues.push('mixed-language-personified');
    }
  });
}

function normalizeRawItem(item: RawWordItem, sourceOrder: number): NormalizedRawItem {
  const dataIssues: string[] = [];
  const { displayForm, normalizedForm, wordId } = normalizeWordName(item.name);
  const translations = normalizeTranslations(item.trans);

  if (!displayForm) {
    dataIssues.push('missing-english');
  }
  if (translations.length === 0) {
    dataIssues.push('missing-translation');
  }
  if (translations.length > 0 && !translations.some((translation) => CJK_PATTERN.test(translation))) {
    dataIssues.push('missing-chinese-translation');
  }

  detectTranslationIssues(translations, displayForm, dataIssues);

  const phoneticUS = normalizePhonetic(item.usphone, displayForm, dataIssues, 'phonetic-us');
  const phoneticUK = normalizePhonetic(item.ukphone, displayForm, dataIssues, 'phonetic-uk');
  const partOfSpeech = parsePartOfSpeech(translations, dataIssues);
  const displayTranslation = translations.join('；');
  const entryFingerprint = JSON.stringify({
    wordId,
    translations,
    partOfSpeech,
    phoneticUS,
    phoneticUK,
  });
  const entryId = `entry-${slugify(normalizedForm)}-${stableHash(entryFingerprint)}`;
  const usable =
    Boolean(displayForm) &&
    translations.length > 0 &&
    translations.some((translation) => CJK_PATTERN.test(translation));

  return {
    sourceOrder,
    displayForm,
    normalizedForm,
    wordId,
    translations,
    displayTranslation,
    phoneticUS,
    phoneticUK,
    partOfSpeech,
    dataIssues: unique(dataIssues),
    needsReview: dataIssues.length > 0,
    usable,
    entryId,
  };
}

function createEntry(item: NormalizedRawItem): LearningEntry {
  const verificationStatus: VerificationStatus = 'auto-checked';
  return {
    entryId: item.entryId,
    wordId: item.wordId,
    meaningZh: item.displayTranslation,
    meaningZhShort: item.displayTranslation,
    meaningZhFull: item.displayTranslation,
    translations: item.translations,
    partOfSpeech: item.partOfSpeech,
    phoneticUS: item.phoneticUS,
    phoneticUK: item.phoneticUK,
    needsReview: item.needsReview,
    dataIssues: item.dataIssues,
    verificationStatus,
  };
}

function createRuntimeItem(
  membership: WordBookMembership,
  entry: LearningEntry,
  word: LexiconWord,
): RuntimeWordBookItem {
  const translations = entry.translations?.length
    ? entry.translations
    : [entry.meaningZhShort ?? entry.meaningZh ?? entry.meaningZhFull ?? ''].filter(Boolean);

  return {
    membershipId: membership.membershipId ?? `${membership.bookId}:${membership.wordId}`,
    bookId: membership.bookId,
    wordId: membership.wordId,
    entryId: membership.entryId,
    english: word.displayForm,
    translations,
    displayTranslation: membership.displayMeaningOverride ?? translations.join('；'),
    phoneticUS: entry.phoneticUS ?? null,
    phoneticUK: entry.phoneticUK ?? null,
    bookOrder: membership.bookOrder ?? membership.sourceOrder,
    sourceOrder: membership.sourceOrder,
    needsReview: Boolean(membership.needsReview ?? entry.needsReview),
    dataIssues: unique([
      ...(entry.dataIssues ?? []),
      ...(membership.dataIssues ?? []),
    ]),
  };
}

export function generateWordBookData(sources: WordBookSource[]): WordBookImportResult {
  const wordsById = new Map<string, LexiconWord>();
  const entriesById = new Map<string, LearningEntry>();
  const wordBooks: WordBook[] = [];
  const memberships: WordBookMembership[] = [];
  const runtime: Record<string, RuntimeWordBookItem[]> = {};
  const reports: Record<string, WordBookImportReport> = {};

  sources.forEach((source) => {
    const issueCounts: Record<string, number> = {};
    let duplicateRawItemCount = 0;
    let duplicateDifferentEntryCount = 0;
    let missingUSPhoneticCount = 0;
    let missingUKPhoneticCount = 0;

    const normalizedItems = source.items.map((item, sourceOrder) =>
      normalizeRawItem(item, sourceOrder),
    );
    const usableItems = normalizedItems.filter((item) => item.usable);
    const distinctByWordAndEntry = new Map<string, NormalizedRawItem>();

    usableItems.forEach((item) => {
      if (!item.phoneticUS) {
        missingUSPhoneticCount += 1;
      }
      if (!item.phoneticUK) {
        missingUKPhoneticCount += 1;
      }
      item.dataIssues.forEach((issue) => addIssue(issueCounts, issue));

      const exactKey = `${item.wordId}:${item.entryId}`;
      if (distinctByWordAndEntry.has(exactKey)) {
        duplicateRawItemCount += 1;
        return;
      }
      distinctByWordAndEntry.set(exactKey, item);
    });

    normalizedItems
      .filter((item) => !item.usable)
      .forEach((item) => item.dataIssues.forEach((issue) => addIssue(issueCounts, issue)));

    const distinctItems = [...distinctByWordAndEntry.values()];
    const itemsByWordId = new Map<string, NormalizedRawItem[]>();
    distinctItems.forEach((item) => {
      itemsByWordId.set(item.wordId, [...(itemsByWordId.get(item.wordId) ?? []), item]);
    });

    itemsByWordId.forEach((items) => {
      if (items.length > 1) {
        duplicateDifferentEntryCount += 1;
      }
    });

    const bookMemberships: WordBookMembership[] = [];

    distinctItems
      .sort((left, right) => left.sourceOrder - right.sourceOrder)
      .forEach((item) => {
        if (!wordsById.has(item.wordId)) {
          wordsById.set(item.wordId, {
            wordId: item.wordId,
            displayForm: item.displayForm,
            normalizedForm: item.normalizedForm,
            entryType: item.normalizedForm.includes(' ') ? 'phrase' : 'word',
            partOfSpeech: item.partOfSpeech,
            needsReview: false,
          });
        }
        if (!entriesById.has(item.entryId)) {
          entriesById.set(item.entryId, createEntry(item));
        }

        const duplicates = itemsByWordId.get(item.wordId) ?? [];
        const hasDifferentDuplicate = duplicates.length > 1;
        const membershipIssues = hasDifferentDuplicate ? ['duplicate-different-entry'] : [];
        membershipIssues.forEach((issue) => addIssue(issueCounts, issue));
        const membershipId = hasDifferentDuplicate
          ? `${source.bookId}:${item.wordId}:${stableHash(item.entryId)}`
          : `${source.bookId}:${item.wordId}`;

        bookMemberships.push({
          membershipId,
          bookId: source.bookId,
          wordId: item.wordId,
          entryId: item.entryId,
          bookOrder: bookMemberships.length,
          sourceOrder: item.sourceOrder,
          verified: false,
          verificationStatus: 'auto-checked',
          needsReview: item.needsReview || hasDifferentDuplicate,
          dataIssues: unique([...item.dataIssues, ...membershipIssues]),
        });
      });

    memberships.push(...bookMemberships);
    wordBooks.push({
      bookId: source.bookId,
      name: source.name,
      shortName: source.shortName,
      version: source.version,
      sourceFile: source.sourceFile,
      enabled: true,
      totalItems: source.items.length,
      usableItems: bookMemberships.length,
    });

    const entries = entriesById;
    const words = wordsById;
    runtime[String(source.bookId)] = bookMemberships.map((membership) =>
      createRuntimeItem(
        membership,
        entries.get(membership.entryId) as LearningEntry,
        words.get(membership.wordId) as LexiconWord,
      ),
    );

    const needsReviewCount = bookMemberships.filter((item) => item.needsReview).length;
    reports[String(source.bookId)] = {
      bookId: source.bookId,
      sourceFile: source.sourceFile,
      rawItemCount: source.items.length,
      usableItemCount: bookMemberships.length,
      unusableItemCount: source.items.length - bookMemberships.length - duplicateRawItemCount,
      missingUSPhoneticCount,
      missingUKPhoneticCount,
      needsReviewCount,
      duplicateRawItemCount,
      duplicateDifferentEntryCount,
      undefinedIssueCount: issueCounts['translation-contains-invalid-token'] ?? 0,
      mixedLanguageIssueCount: issueCounts['mixed-language-personified'] ?? 0,
      issueCounts,
    };
  });

  return {
    words: [...wordsById.values()].sort((left, right) =>
      left.wordId.localeCompare(right.wordId),
    ),
    entries: [...entriesById.values()].sort((left, right) =>
      left.entryId.localeCompare(right.entryId),
    ),
    wordBooks,
    memberships,
    runtime,
    reports,
  };
}

export function sanitizeLearningSettings(input: LearningSettingsInput): LearningSettings {
  const groupCount = Number(input.groupCount);
  const wordsPerGroup = Number(input.wordsPerGroup);

  return {
    groupCount:
      Number.isInteger(groupCount) && groupCount > 0
        ? groupCount
        : DEFAULT_LEARNING_SETTINGS.groupCount,
    wordsPerGroup:
      Number.isInteger(wordsPerGroup) && wordsPerGroup >= 5 && wordsPerGroup % 5 === 0
        ? wordsPerGroup
        : DEFAULT_LEARNING_SETTINGS.wordsPerGroup,
  };
}

export function buildRuntimeWordGroup(
  bookId: BookId,
  items: RuntimeWordBookItem[],
  startIndex: number,
  wordsPerGroup: number,
): (WordGroup & {
  bookId: BookId;
  startIndex: number;
  wordsPerGroup: number;
  isGenerated: true;
  isLastGroup: boolean;
}) | undefined {
  const parsedStartIndex = Number(startIndex);
  const safeStartIndex = Number.isFinite(parsedStartIndex)
    ? Math.max(0, Math.floor(parsedStartIndex))
    : 0;
  const safeSettings = sanitizeLearningSettings({ groupCount: 1, wordsPerGroup });
  const sortedItems = [...items].sort((left, right) => left.bookOrder - right.bookOrder);
  const selected = sortedItems.slice(
    safeStartIndex,
    safeStartIndex + safeSettings.wordsPerGroup,
  );

  if (selected.length === 0) {
    return undefined;
  }

  const endIndex = safeStartIndex + selected.length;
  const words: VocabularyWord[] = selected.map((item) => ({
    id: item.membershipId,
    membershipId: item.membershipId,
    english: item.english,
    chinese: item.displayTranslation,
    wordId: item.wordId,
    entryId: item.entryId,
    bookId: item.bookId,
    phoneticUS: item.phoneticUS,
    phoneticUK: item.phoneticUK,
  }));

  return {
    id: `${bookId}:${safeStartIndex}:${safeSettings.wordsPerGroup}`,
    bookId,
    startIndex: safeStartIndex,
    wordsPerGroup: safeSettings.wordsPerGroup,
    isGenerated: true,
    isLastGroup: endIndex >= sortedItems.length,
    unit: `${safeStartIndex + 1}-${endIndex}`,
    title: `${String(bookId)} ${safeStartIndex + 1}-${endIndex}`,
    description: `${selected.length} words`,
    words,
  };
}

export function buildRuntimeWordGroups(
  bookId: BookId,
  items: RuntimeWordBookItem[],
  startIndex: number,
  groupCount: number,
  wordsPerGroup: number,
) {
  const settings = sanitizeLearningSettings({ groupCount, wordsPerGroup });
  return Array.from({ length: settings.groupCount }, (_, index) =>
    buildRuntimeWordGroup(
      bookId,
      items,
      startIndex + index * settings.wordsPerGroup,
      settings.wordsPerGroup,
    ),
  ).filter((group): group is NonNullable<typeof group> => Boolean(group));
}
