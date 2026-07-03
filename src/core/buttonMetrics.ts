export type ButtonClickStage = 'introduce' | 'recall' | 'quiz' | 'completion' | 'retest';

export type ButtonClickCounts = Record<string, number>;

export function buttonClickKey(stage: ButtonClickStage, buttonId: string): string {
  return `${stage}.${buttonId}`;
}

export function buttonMetricKey(stage: ButtonClickStage, buttonId: string): string {
  return `button.${buttonClickKey(stage, buttonId)}`;
}

export function recordButtonClick(
  counts: ButtonClickCounts,
  stage: ButtonClickStage,
  buttonId: string,
): ButtonClickCounts {
  const key = buttonClickKey(stage, buttonId);
  return {
    ...counts,
    [key]: (counts[key] ?? 0) + 1,
  };
}

export function flattenButtonClickCounts(
  counts: ButtonClickCounts,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(counts).map(([key, count]) => [`button.${key}`, count]),
  );
}
