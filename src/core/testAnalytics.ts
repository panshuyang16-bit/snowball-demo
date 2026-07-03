import type { TrainingEvent } from './analytics';
import {
  ensureParticipantProfile,
  getParticipantProfile,
  markFirstStudyDate,
  type ParticipantProfile,
} from './participant';

const LOCAL_EVENTS_KEY = 'snowball-words:analytics-events:v1';
const FAILED_EVENTS_KEY = 'snowball-words:analytics-failed-events:v1';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface LocalAnalyticsEvent {
  eventId: string;
  eventName: string;
  occurredAt: string;
  participantId: string;
  displayName: string;
  sessionId?: string;
  groupSessionId?: string;
  bookId?: string;
  membershipId?: string;
  wordId?: string;
  entryId?: string;
  payload: Record<string, unknown>;
}

export interface FailedAnalyticsEvent extends LocalAnalyticsEvent {
  failureReason: string;
}

function readJsonArray<T>(key: string): T[] {
  const stored = localStorage.getItem(key);
  if (!stored) {
    return [];
  }

  try {
    const parsed = JSON.parse(stored) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveJsonArray<T>(key: string, items: T[]): void {
  localStorage.setItem(key, JSON.stringify(items));
}

function toLocalDate(isoOrDate: string): string {
  return isoOrDate.slice(0, 10);
}

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function buildPayload(event: TrainingEvent): Record<string, unknown> {
  const {
    type: _type,
    eventName: _eventName,
    sessionId: _sessionId,
    groupSessionId: _groupSessionId,
    bookId: _bookId,
    membershipId: _membershipId,
    wordId: _wordId,
    entryId: _entryId,
    createdAt: _createdAt,
    occurredAt: _occurredAt,
    payload,
    ...rest
  } = event;

  return {
    ...rest,
    ...(payload ?? {}),
  };
}

export function loadLocalEvents(): LocalAnalyticsEvent[] {
  return readJsonArray<LocalAnalyticsEvent>(LOCAL_EVENTS_KEY);
}

export function saveLocalEvents(events: LocalAnalyticsEvent[]): void {
  saveJsonArray(LOCAL_EVENTS_KEY, events);
}

export function loadFailedEvents(): FailedAnalyticsEvent[] {
  return readJsonArray<FailedAnalyticsEvent>(FAILED_EVENTS_KEY);
}

export function saveFailedEvents(events: FailedAnalyticsEvent[]): void {
  saveJsonArray(FAILED_EVENTS_KEY, events);
}

export function createLocalAnalyticsEvent(
  event: TrainingEvent,
  occurredAt = new Date().toISOString(),
): LocalAnalyticsEvent {
  const { profile } = ensureParticipantProfile(occurredAt);
  const eventName = event.eventName ?? event.type;
  const membershipId = event.membershipId ?? event.wordId;

  if (eventName === 'study_plan_started') {
    markFirstStudyDate(toLocalDate(occurredAt));
  }

  return {
    eventId: `event-${crypto.randomUUID()}`,
    eventName,
    occurredAt,
    participantId: profile.participantId,
    displayName: profile.displayName,
    sessionId: event.sessionId,
    groupSessionId: event.groupSessionId,
    bookId: event.bookId,
    membershipId,
    wordId: event.wordId,
    entryId: event.entryId,
    payload: buildPayload(event),
  };
}

export function appendLocalEvent(event: LocalAnalyticsEvent): void {
  saveLocalEvents([...loadLocalEvents(), event]);
}

export function appendFailedEvent(event: LocalAnalyticsEvent, error: unknown): void {
  saveFailedEvents([
    ...loadFailedEvents(),
    {
      ...event,
      failureReason: getErrorMessage(error),
    },
  ]);
}

function csvEscape(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n');
}

export function exportEventsCsv(events = loadLocalEvents()): string {
  const headers = [
    'eventId',
    'eventName',
    'occurredAt',
    'participantId',
    'displayName',
    'sessionId',
    'groupSessionId',
    'bookId',
    'membershipId',
    'wordId',
    'entryId',
    'payloadJson',
  ];
  return toCsv(
    headers,
    events.map((event) => ({
      ...event,
      payloadJson: JSON.stringify(event.payload),
    })),
  );
}

export function exportParticipantsCsv(profile = getParticipantProfile()): string {
  const headers = [
    'participantId',
    'displayName',
    'createdAt',
    'manualRemindedAt',
    'firstStudyDate',
  ];
  const rows: ParticipantProfile[] = profile ? [profile] : [];
  return toCsv(headers, rows as unknown as Array<Record<string, unknown>>);
}

export function getTestDayLabel(firstStudyDate: string | undefined, today: string): string {
  if (!firstStudyDate) {
    return 'before-D0';
  }

  const diff = Math.round(
    (parseLocalDate(today).getTime() - parseLocalDate(firstStudyDate).getTime()) /
      MS_PER_DAY,
  );
  if (diff < 0) {
    return 'before-D0';
  }
  if (diff <= 12) {
    return `D${diff}`;
  }
  return 'after-D12';
}

export function summarizeEventsByDay(events = loadLocalEvents()) {
  const summaries = new Map<string, Record<string, string | number>>();

  events.forEach((event) => {
    const date = toLocalDate(event.occurredAt);
    const summary = summaries.get(date) ?? { date };
    summary[event.eventName] = Number(summary[event.eventName] ?? 0) + 1;
    summaries.set(date, summary);
  });

  return [...summaries.values()].sort((left, right) =>
    String(left.date).localeCompare(String(right.date)),
  );
}
