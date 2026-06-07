import type { Strategy } from './types';

export interface TrainingEvent {
  type: string;
  sessionId: string;
  deviceId: string;
  strategy?: Strategy;
  groupId?: string;
  wordId?: string;
  originalIndex?: number;
  value?: string | number | boolean;
  metrics?: Record<string, number>;
  createdAt?: string;
}

type EventWriter = (event: TrainingEvent) => Promise<unknown>;

export function createAnalytics(write: EventWriter) {
  return {
    async track(event: TrainingEvent): Promise<void> {
      try {
        await write({
          ...event,
          createdAt: event.createdAt ?? new Date().toISOString(),
        });
      } catch {
        // Analytics must never interrupt the learning flow.
      }
    },
  };
}

