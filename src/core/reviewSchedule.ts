export const REVIEW_STAGE_DAYS = [1, 3, 7, 14, 30, 60] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function assertStageIndex(stageIndex: number): void {
  if (!Number.isInteger(stageIndex) || stageIndex < 0 || stageIndex >= REVIEW_STAGE_DAYS.length) {
    throw new RangeError(`Invalid review stage index: ${stageIndex}`);
  }
}

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayLocalDate(now = new Date()): string {
  return formatLocalDate(now);
}

export function getStageLabel(stageIndex: number): string {
  assertStageIndex(stageIndex);
  return `D${REVIEW_STAGE_DAYS[stageIndex]}`;
}

export function getNextStageIndex(stageIndex: number): number {
  assertStageIndex(stageIndex);
  return Math.min(stageIndex + 1, REVIEW_STAGE_DAYS.length - 1);
}

export function getNextIntervalDays(stageIndex: number): number {
  assertStageIndex(stageIndex);
  const nextStageIndex = getNextStageIndex(stageIndex);
  if (nextStageIndex === stageIndex) {
    return REVIEW_STAGE_DAYS[stageIndex];
  }

  return REVIEW_STAGE_DAYS[nextStageIndex] - REVIEW_STAGE_DAYS[stageIndex];
}

export function addDaysLocal(date: string, days: number): string {
  const parsed = parseLocalDate(date);
  parsed.setDate(parsed.getDate() + days);
  return formatLocalDate(parsed);
}

export function getTomorrowLocalDate(today = getTodayLocalDate()): string {
  return addDaysLocal(today, 1);
}

export function compareLocalDate(first: string, second: string): -1 | 0 | 1 {
  const firstTime = parseLocalDate(first).getTime();
  const secondTime = parseLocalDate(second).getTime();
  if (firstTime === secondTime) {
    return 0;
  }
  return firstTime < secondTime ? -1 : 1;
}

export function isReviewDue(dueAt: string, today = getTodayLocalDate()): boolean {
  return compareLocalDate(dueAt, today) <= 0;
}

export function getOverdueDays(dueAt: string, today = getTodayLocalDate()): number {
  const diff = parseLocalDate(today).getTime() - parseLocalDate(dueAt).getTime();
  return Math.max(0, Math.round(diff / MS_PER_DAY));
}
