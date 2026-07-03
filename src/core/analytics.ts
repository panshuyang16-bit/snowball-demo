import type { Strategy } from './types';
import {
  appendFailedEvent,
  appendLocalEvent,
  createLocalAnalyticsEvent,
} from './testAnalytics';

export interface TrainingEvent {
  type: string;
  eventName?: string;
  sessionId?: string;
  groupSessionId?: string;
  deviceId?: string;
  strategy?: Strategy;
  groupId?: string;
  bookId?: string;
  membershipId?: string;
  entryId?: string;
  stage?: string;
  buttonId?: string;
  wordId?: string;
  originalIndex?: number;
  dueAt?: string;
  value?: string | number | boolean;
  metrics?: Record<string, number>;
  payload?: Record<string, unknown>;
  createdAt?: string;
  occurredAt?: string;
}

type EventWriter = (event: TrainingEvent) => Promise<unknown>;
type Clock = () => string;

export function createAnalytics(write: EventWriter, now: Clock = () => new Date().toISOString()) {
  return {
    async trackEvent(event: TrainingEvent): Promise<void> {
      const occurredAt = event.occurredAt ?? event.createdAt ?? now();
      const localEvent = createLocalAnalyticsEvent(event, occurredAt);
      appendLocalEvent(localEvent);

      const enrichedEvent = {
        ...event,
        eventName: event.eventName ?? event.type,
        createdAt: event.createdAt ?? occurredAt,
        occurredAt,
        participantId: localEvent.participantId,
        displayName: localEvent.displayName,
        membershipId: event.membershipId ?? event.wordId,
      };

      try {
        await write(enrichedEvent);
      } catch (error) {
        appendFailedEvent(localEvent, error);
        // Analytics must never interrupt the learning flow.
      }
    },

    async track(event: TrainingEvent): Promise<void> {
      await this.trackEvent(event);
    },
  };
}
