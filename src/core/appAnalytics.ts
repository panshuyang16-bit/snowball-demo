import { createAnalytics } from './analytics';
import { writeCloudbaseEvent } from './cloudbase';

export const analytics = createAnalytics(writeCloudbaseEvent);

