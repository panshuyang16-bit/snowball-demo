import { beforeEach, describe, expect, it } from 'vitest';
import {
  addWarehouseItem,
  loadWarehouseItems,
  removeWarehouseItem,
} from './warehouse';

describe('snowball warehouse storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('deduplicates stored words and keeps the latest source group', () => {
    addWarehouseItem({
      wordId: 'apple',
      english: 'apple',
      chinese: '苹果',
      sourceGroupId: 'unit-1',
    });
    addWarehouseItem({
      wordId: 'apple',
      english: 'apple',
      chinese: '苹果',
      sourceGroupId: 'unit-2',
    });

    expect(loadWarehouseItems()).toEqual([
      {
        wordId: 'apple',
        english: 'apple',
        chinese: '苹果',
        sourceGroupId: 'unit-2',
      },
    ]);
  });

  it('removes a word from the warehouse by word id', () => {
    addWarehouseItem({
      wordId: 'apple',
      english: 'apple',
      chinese: '苹果',
      sourceGroupId: 'unit-1',
    });

    removeWarehouseItem('apple');

    expect(loadWarehouseItems()).toEqual([]);
  });

  it('keeps same global words from different books isolated by membership id', () => {
    addWarehouseItem({
      wordId: 'cet4-v1:word-cancel',
      english: 'cancel',
      chinese: '取消',
      sourceGroupId: 'cet4-v1:0:5',
    });
    addWarehouseItem({
      wordId: 'cet6-v1:word-cancel',
      english: 'cancel',
      chinese: '取消，删去',
      sourceGroupId: 'cet6-v1:0:5',
    });

    expect(loadWarehouseItems().map((item) => item.wordId)).toEqual([
      'cet4-v1:word-cancel',
      'cet6-v1:word-cancel',
    ]);
  });

  it('does not blindly migrate legacy warehouse entries without membership ids', () => {
    localStorage.setItem(
      'snowball-words:warehouse-items',
      JSON.stringify([
        {
          wordId: 'word-cancel',
          english: 'cancel',
          chinese: '取消',
          sourceGroupId: 'legacy',
        },
      ]),
    );

    expect(loadWarehouseItems()).toEqual([]);
  });
});
