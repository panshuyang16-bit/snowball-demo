import { describe, expect, it } from 'vitest';
import { buildTrainingWords } from './lexicon';

describe('lexicon training word adapter', () => {
  const words = [
    {
      wordId: 'word-charge',
      displayForm: 'charge',
      normalizedForm: 'charge',
      entryType: 'word',
    },
  ];

  it('uses book-specific learning entries for the same word', () => {
    const entries = [
      {
        entryId: 'entry-charge-junior',
        wordId: 'word-charge',
        meaningZhShort: '收费；要价',
      },
      {
        entryId: 'entry-charge-ielts',
        wordId: 'word-charge',
        meaningZhShort: '指控；控告',
      },
    ];
    const memberships = [
      {
        bookId: 'junior-v1',
        entryId: 'entry-charge-junior',
        wordId: 'word-charge',
        sourceOrder: 1,
      },
      {
        bookId: 'ielts-v1',
        entryId: 'entry-charge-ielts',
        wordId: 'word-charge',
        sourceOrder: 1,
      },
    ];

    expect(buildTrainingWords({ words, entries, memberships, bookId: 'junior-v1' })).toEqual([
      expect.objectContaining({
        id: 'junior-v1:entry-charge-junior',
        english: 'charge',
        chinese: '收费；要价',
        bookId: 'junior-v1',
        entryId: 'entry-charge-junior',
        wordId: 'word-charge',
      }),
    ]);
    expect(buildTrainingWords({ words, entries, memberships, bookId: 'ielts-v1' })).toEqual([
      expect.objectContaining({
        id: 'ielts-v1:entry-charge-ielts',
        english: 'charge',
        chinese: '指控；控告',
      }),
    ]);
  });

  it('keeps entry card content with the training word', () => {
    const entries = [
      {
        entryId: 'entry-charge-ielts',
        wordId: 'word-charge',
        meaningZhShort: '指控；控告',
        meaningZhFull: 'v. 指控；控告；收费；充电',
        definitionEn: 'to accuse someone formally or ask someone to pay money',
        card: {
          examples: [
            {
              en: 'The police charged him with theft.',
              zh: '警方指控他盗窃。',
            },
          ],
          roots: ['charg'],
          affixes: ['re-'],
          collocations: ['charge someone with something'],
          usageNotes: ['雅思阅读中常见“指控”义。'],
        },
      },
    ];
    const memberships = [
      {
        bookId: 'ielts-v1',
        entryId: 'entry-charge-ielts',
        wordId: 'word-charge',
        sourceOrder: 1,
        themeId: 'law',
      },
    ];

    const [trainingWord] = buildTrainingWords({
      words,
      entries,
      memberships,
      bookId: 'ielts-v1',
      themeId: 'law',
    });

    expect(trainingWord.card).toEqual(
      expect.objectContaining({
        definitionEn: 'to accuse someone formally or ask someone to pay money',
        examples: [
          {
            en: 'The police charged him with theft.',
            zh: '警方指控他盗窃。',
          },
        ],
        roots: ['charg'],
      }),
    );
  });
});
