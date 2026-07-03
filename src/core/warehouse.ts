import type { WarehouseItem } from './types';

const WAREHOUSE_STORAGE_KEY = 'snowball-words:warehouse-items:v2';

export function loadWarehouseItems(): WarehouseItem[] {
  const stored = localStorage.getItem(WAREHOUSE_STORAGE_KEY);
  if (!stored) {
    return [];
  }

  try {
    return JSON.parse(stored) as WarehouseItem[];
  } catch {
    return [];
  }
}

export function saveWarehouseItems(items: WarehouseItem[]): void {
  localStorage.setItem(WAREHOUSE_STORAGE_KEY, JSON.stringify(items));
}

export function addWarehouseItem(item: WarehouseItem): void {
  const items = loadWarehouseItems();
  const existing = items.find((candidate) => candidate.wordId === item.wordId);

  if (!existing) {
    saveWarehouseItems([...items, item]);
    return;
  }

  saveWarehouseItems(
    items.map((candidate) =>
      candidate.wordId === item.wordId ? { ...candidate, ...item } : candidate,
    ),
  );
}

export function removeWarehouseItem(wordId: string): void {
  saveWarehouseItems(loadWarehouseItems().filter((item) => item.wordId !== wordId));
}
