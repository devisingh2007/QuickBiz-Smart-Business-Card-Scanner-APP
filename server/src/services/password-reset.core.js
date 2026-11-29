'use strict';

const crypto = require('crypto');

const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_ATTEMPTS = 5;

const createHttpError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const isStrongPassword = (password) => {
  if (typeof password !== 'string' || password.length < 8) return false;
  return /[a-zA-Z]/.test(password) && /[0-9]/.test(password);
};

/**
 * Factory creating password reset handlers with injectable persistence, hasher, and mailer
 * so both Mongo/Mongoose runtime and pure Node unit tests exercise the exact same flow.
 */
function createPasswordResetService({
  findUserByEmail,
  updateUserPasswordAndBumpTokenVersion,
  invalidateExistingCodes,
  createResetRecord,
  findLatestResetRecord,
  saveResetRecord,
  hashValue,
  compareHash,
  sendResetCodeEmail,
  nowFn = () => new Date(),
}) {
  const GENERIC_FORGOT_MESSAGE =
    'If an account exists for that email, a 6-digit password reset code has been sent.';

  async function forgotPassword(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email) {
      throw createHttpError('A valid email address is required.', 400);
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return { message: GENERIC_FORGOT_MESSAGE };
    }

    const now = nowFn();
    const userId = String(user._id || user.id);

    await invalidateExistingCodes(userId, now);

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = await hashValue(code);
    const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS);

    await createResetRecord({
      userId,
      codeHash,
      expiresAt,
      attempts: 0,
      usedAt: null,
    });

    await sendResetCodeEmail(email, code, user.name);

    return { message: GENERIC_FORGOT_MESSAGE };
  }

  async function resetPassword(rawEmail, rawCode, newPassword) {
    const email = String(rawEmail || '').trim().toLowerCase();
    const code = String(rawCode || '').trim();

    if (!email) {
      throw createHttpError('A valid email address is required.', 400);
    }
    if (!/^\d{6}$/.test(code)) {
      throw createHttpError('A valid 6-digit reset code is required.', 400);
    }
    if (!isStrongPassword(newPassword)) {
      throw createHttpError(
        'Password must be at least 8 characters long and contain at least one letter and one number.',
        400
      );
    }

    const GENERIC_RESET_ERROR = 'Invalid or expired reset code.';
    const user = await findUserByEmail(email);
    if (!user) {
      throw createHttpError(GENERIC_RESET_ERROR, 400);
    }

    const userId = String(user._id || user.id);
    const record = await findLatestResetRecord(userId);
    if (!record || record.usedAt) {
      throw createHttpError(GENERIC_RESET_ERROR, 400);
    }

    const now = nowFn();
    if (new Date(record.expiresAt).getTime() <= now.getTime()) {
      throw createHttpError(GENERIC_RESET_ERROR, 400);
    }

    if ((record.attempts || 0) >= MAX_RESET_ATTEMPTS) {
      throw createHttpError(GENERIC_RESET_ERROR, 400);
    }

    const matches = await compareHash(code, record.codeHash);
    if (!matches) {
      record.attempts = (record.attempts || 0) + 1;
      await saveResetRecord(record);
      throw createHttpError(GENERIC_RESET_ERROR, 400);
    }

    record.usedAt = now;
    await saveResetRecord(record);

    const newPasswordHash = await hashValue(newPassword);
    await updateUserPasswordAndBumpTokenVersion(userId, newPasswordHash);

    return {
      message: 'Password reset successful. Please sign in with your new password.',
    };
  }

  return {
    forgotPassword,
    resetPassword,
    RESET_CODE_TTL_MS,
    MAX_RESET_ATTEMPTS,
  };
}

module.exports = {
  createPasswordResetService,
  RESET_CODE_TTL_MS,
  MAX_RESET_ATTEMPTS,
  isStrongPassword,
};
