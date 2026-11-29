export interface ProfileCardItem {
  value: string;
  label?: string;
}

export interface ProfileCardSharePrefs {
  designation: boolean;
  company: boolean;
  phones: boolean;
  emails: boolean;
  websites: boolean;
  officeAddress: boolean;
  note: boolean;
}

export interface ProfileCard {
  name: string;
  designation: string;
  company: string;
  phones: ProfileCardItem[];
  emails: ProfileCardItem[];
  websites: ProfileCardItem[];
  officeAddress: string;
  note: string;
  accentColor: string;
  sharePrefs: ProfileCardSharePrefs;
  updatedAt: Date;
}

export const ALLOWED_ACCENT_COLORS: string[];
export const ALLOWED_TOP_LEVEL_KEYS: string[];
export const ALLOWED_SHARE_PREF_KEYS: string[];
export const DEFAULT_SHARE_PREFS: ProfileCardSharePrefs;

export function validateProfileCardPayloadData(body: unknown): string | null;

export function sanitizeProfileCard(
  body: Record<string, any>,
  normalizers: {
    normalizePhone: (phone: string) => string;
    normalizeEmail: (email: string) => string;
    normalizeWebsite: (website: string) => string;
  }
): ProfileCard;

export function createProfileCardService(deps: {
  findUserProfileCard: (userId: string) => Promise<any>;
  saveUserProfileCard: (userId: string, card: ProfileCard) => Promise<any>;
  normalizePhone: (phone: string) => string;
  normalizeEmail: (email: string) => string;
  normalizeWebsite: (website: string) => string;
}): {
  getProfileCard: (userId: string) => Promise<ProfileCard | null>;
  updateProfileCard: (userId: string, body: unknown) => Promise<ProfileCard>;
};
