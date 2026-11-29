export interface ResetRecordLike {
  userId: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  usedAt: Date | null;
}

export interface PasswordResetDeps {
  findUserByEmail: (email: string) => Promise<any>;
  updateUserPasswordAndBumpTokenVersion: (userId: string, passwordHash: string) => Promise<void>;
  invalidateExistingCodes: (userId: string, usedAt: Date) => Promise<void>;
  createResetRecord: (record: ResetRecordLike) => Promise<any>;
  findLatestResetRecord: (userId: string) => Promise<any>;
  saveResetRecord: (record: any) => Promise<any>;
  hashValue: (plain: string) => Promise<string>;
  compareHash: (plain: string, hash: string) => Promise<boolean>;
  sendResetCodeEmail: (email: string, code: string, name?: string) => Promise<void>;
  nowFn?: () => Date;
}

export function createPasswordResetService(deps: PasswordResetDeps): {
  forgotPassword: (rawEmail: string) => Promise<{ message: string }>;
  resetPassword: (rawEmail: string, rawCode: string, newPassword: string) => Promise<{ message: string }>;
  RESET_CODE_TTL_MS: number;
  MAX_RESET_ATTEMPTS: number;
};

export const RESET_CODE_TTL_MS: number;
export const MAX_RESET_ATTEMPTS: number;
export function isStrongPassword(password: unknown): boolean;
