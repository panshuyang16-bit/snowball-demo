import { describe, expect, it, vi } from 'vitest';
import { createAnalytics } from './analytics';

describe('createAnalytics', () => {
  it('swallows transport errors so training can continue offline', async () => {
    const write = vi.fn().mockRejectedValue(new Error('offline'));
    const analytics = createAnalytics(write);

    await expect(
      analytics.track({
        type: 'session_started',
        sessionId: 'session-1',
        deviceId: 'device-1',
        strategy: 'baseline',
        groupId: 'unit-1-a',
      }),
    ).resolves.toBeUndefined();
  });
});

