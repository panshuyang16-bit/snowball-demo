const DEVICE_ID_KEY = 'snowball-words:device-id';

function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function getDeviceId(): string {
  const saved = localStorage.getItem(DEVICE_ID_KEY);
  if (saved) {
    return saved;
  }

  const id = createId('device');
  localStorage.setItem(DEVICE_ID_KEY, id);
  return id;
}

export function createSessionId(): string {
  return createId('session');
}

