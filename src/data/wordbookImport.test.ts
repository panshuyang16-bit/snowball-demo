import { describe, expect, it } from 'vitest';
import {
  buildRuntimeWordGroup,
  generateWordBookData,
  normalizeWordName,
  sanitizeLearningSettings,
} from './wordbookImport';
import type { RuntimeWordBookItem } from './lexicon';

describe('formal wordbook import pipeline', () => {
  it('generates stable global word ids and book-specific membership ids', () => {
    const first = generateWordBookData([
      {
        bookId: 'cet4-v1',
        name: 'CET4',
        shortName: 'CET4',
        version: 'v1',
        sourceFile: 'CET4_T.json',
        items: [
          {
            name: ' cancel ',
            trans: ['取消，撤销'],
            usphone: "'kænsl",
            ukphone: "'kænsl",
          },
        ],
      },
      {
        bookId: 'cet6-v1',
        name: 'CET6',
        shortName: 'CET6',
        version: 'v1',
        sourceFile: 'CET6_T.json',
        items: [
          {
            name: 'cancel',
            trans: ['取消，撤销，删去 (vt.)'],
            usphone: "'kænsl",
            ukphone: "'kænsl",
          },
        ],
      },
    ]);
    const second = generateWordBookData([
      {
        bookId: 'cet4-v1',
        name: 'CET4',
        shortName: 'CET4',
        version: 'v1',
        sourceFile: 'CET4_T.json',
        items: [
          {
            name: ' cancel ',
            trans: ['取消，撤销'],
            usphone: "'kænsl",
            ukphone: "'kænsl",
          },
        ],
      },
      {
        bookId: 'cet6-v1',
        name: 'CET6',
        shortName: 'CET6',
        version: 'v1',
        sourceFile: 'CET6_T.json',
        items: [
          {
            name: 'cancel',
            trans: ['取消，撤销，删去 (vt.)'],
            usphone: "'kænsl",
            ukphone: "'kænsl",
          },
        ],
      },
    ]);

    expect(first.words).toEqual([
      expect.objectContaining({
        wordId: 'word-cancel',
        displayForm: 'cancel',
        normalizedForm: 'cancel',
      }),
    ]);
    expect(first.entries.map((entry) => entry.entryId)).toEqual(
      second.entries.map((entry) => entry.entryId),
    );
    expect(first.memberships.map((item) => item.membershipId)).toEqual([
      'cet4-v1:word-cancel',
      'cet6-v1:word-cancel',
    ]);
    expect(first.runtime['cet4-v1'][0].membershipId).not.toBe(
      first.runtime['cet6-v1'][0].membershipId,
    );
  });

  it('keeps different duplicate entries in the same book with stable suffixes', () => {
    const result = generateWordBookData([
      {
        bookId: 'postgraduate-v1',
        name: 'Postgraduate',
        shortName: '考研',
        version: 'v1',
        sourceFile: '2025KaoYanHongBaoShu.json',
        items: [
          { name: 'object', trans: ['n. 物体；目标'] },
          { name: 'object', trans: ['v. 反对，不赞成'] },
          { name: 'object', trans: ['v. 反对，不赞成'] },
        ],
      },
    ]);

    expect(result.runtime['postgraduate-v1']).toHaveLength(2);
    expect(result.runtime['postgraduate-v1'].map((item) => item.membershipId)).toEqual([
      expect.stringMatching(/^postgraduate-v1:word-object:/),
      expect.stringMatching(/^postgraduate-v1:word-object:/),
    ]);
    expect(new Set(result.runtime['postgraduate-v1'].map((item) => item.membershipId)).size).toBe(2);
    expect(result.reports['postgraduate-v1'].duplicateRawItemCount).toBe(1);
    expect(result.reports['postgraduate-v1'].duplicateDifferentEntryCount).toBe(1);
  });

  it('builds dynamic Snowball groups without wrapping or dropping the final short group', () => {
    const items: RuntimeWordBookItem[] = Array.from({ length: 12 }, (_, index) => ({
      membershipId: `cet4-v1:word-${index}`,
      bookId: 'cet4-v1',
      wordId: `word-${index}`,
      entryId: `entry-${index}`,
      english: `word${index}`,
      translations: [`释义${index}`],
      displayTranslation: `释义${index}`,
      phoneticUS: null,
      phoneticUK: null,
      bookOrder: index,
      needsReview: false,
      dataIssues: [],
    }));

    expect(buildRuntimeWordGroup('cet4-v1', items, 10, 5)).toMatchObject({
      id: 'cet4-v1:10:5',
      startIndex: 10,
      wordsPerGroup: 5,
      isLastGroup: true,
    });
    expect(buildRuntimeWordGroup('cet4-v1', items, 10, 5)?.words.map((word) => word.id)).toEqual([
      'cet4-v1:word-10',
      'cet4-v1:word-11',
    ]);
  });

  it('falls back to the first runtime group when start index is invalid', () => {
    const items: RuntimeWordBookItem[] = Array.from({ length: 6 }, (_, index) => ({
      membershipId: `cet4-v1:word-${index}`,
      bookId: 'cet4-v1',
      wordId: `word-${index}`,
      entryId: `entry-${index}`,
      english: `word${index}`,
      translations: [`释义${index}`],
      displayTranslation: `释义${index}`,
      phoneticUS: null,
      phoneticUK: null,
      bookOrder: index,
      needsReview: false,
      dataIssues: [],
    }));

    const group = buildRuntimeWordGroup('cet4-v1', items, Number.NaN, 5);

    expect(group?.unit).toBe('1-5');
    expect(group?.words[0]?.id).toBe('cet4-v1:word-0');
  });

  it('falls back to safe learning settings for invalid values', () => {
    expect(sanitizeLearningSettings({ groupCount: -1, wordsPerGroup: 7 })).toMatchObject({
      groupCount: 1,
      wordsPerGroup: 5,
    });
    expect(sanitizeLearningSettings({ groupCount: 3, wordsPerGroup: 20 })).toMatchObject({
      groupCount: 3,
      wordsPerGroup: 20,
    });
  });

  it('normalizes names without changing user-facing spelling', () => {
    expect(normalizeWordName('  analyse   carefully  ')).toEqual({
      displayForm: 'analyse carefully',
      normalizedForm: 'analyse carefully',
      wordId: 'word-analyse-carefully',
    });
  });
});
