const PARTICIPANT_PROFILE_KEY = 'snowball-words:participant-profile:v1';

export interface ParticipantProfile {
  participantId: string;
  displayName: string;
  createdAt: string;
  manualRemindedAt?: string;
  firstStudyDate?: string;
}

export interface EnsureParticipantProfileResult {
  profile: ParticipantProfile;
  created: boolean;
}

function createParticipantId(): string {
  return `participant-${crypto.randomUUID()}`;
}

function createDisplayName(participantId: string): string {
  return `测试用户-${participantId.slice(-4).toUpperCase()}`;
}

function readProfile(): ParticipantProfile | undefined {
  const stored = localStorage.getItem(PARTICIPANT_PROFILE_KEY);
  if (!stored) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(stored) as ParticipantProfile;
    return parsed.participantId && parsed.displayName && parsed.createdAt ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function saveProfile(profile: ParticipantProfile): void {
  localStorage.setItem(PARTICIPANT_PROFILE_KEY, JSON.stringify(profile));
}

export function ensureParticipantProfile(
  createdAt = new Date().toISOString(),
): EnsureParticipantProfileResult {
  const existing = readProfile();
  if (existing) {
    return { profile: existing, created: false };
  }

  const participantId = createParticipantId();
  const profile: ParticipantProfile = {
    participantId,
    displayName: createDisplayName(participantId),
    createdAt,
  };
  saveProfile(profile);
  return { profile, created: true };
}

export function getParticipantProfile(): ParticipantProfile | undefined {
  return readProfile();
}

export function updateParticipantDisplayName(displayName: string): ParticipantProfile {
  const { profile } = ensureParticipantProfile();
  const trimmed = displayName.trim();
  const updated = {
    ...profile,
    displayName: trimmed || profile.displayName,
  };
  saveProfile(updated);
  return updated;
}

export function markFirstStudyDate(firstStudyDate: string): ParticipantProfile {
  const { profile } = ensureParticipantProfile();
  if (profile.firstStudyDate) {
    return profile;
  }

  const updated = {
    ...profile,
    firstStudyDate,
  };
  saveProfile(updated);
  return updated;
}
