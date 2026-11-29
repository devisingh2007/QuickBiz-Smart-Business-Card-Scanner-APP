import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/user.model';
import { Contact } from '../models/contact.model';
import { PasswordReset } from '../models/password-reset.model';
import { MailService } from './mail.service';
import { createPasswordResetService } from './password-reset.core';
import { createProfileCardService } from './profile-card.core';
import { normalizeEmail, normalizePhone, normalizeWebsite } from '../utils/normalize';

const JWT_SECRET = process.env.JWT_SECRET as string;

const profileCardService = createProfileCardService({
  findUserProfileCard: (userId: string) => User.findById(userId).select('profileCard').lean(),
  saveUserProfileCard: (userId: string, card) =>
    User.findByIdAndUpdate(
      userId,
      { $set: { profileCard: card } },
      { new: true, runValidators: true }
    )
      .select('profileCard')
      .lean(),
  normalizePhone,
  normalizeEmail,
  normalizeWebsite,
});

const passwordResetService = createPasswordResetService({
  findUserByEmail: (email: string) => User.findOne({ email }),
  updateUserPasswordAndBumpTokenVersion: async (userId: string, passwordHash: string) => {
    await User.findByIdAndUpdate(userId, {
      $set: { password: passwordHash },
      $inc: { tokenVersion: 1 },
    });
  },
  invalidateExistingCodes: async (userId: string, usedAt: Date) => {
    await PasswordReset.updateMany({ userId, usedAt: null }, { $set: { usedAt } });
  },
  createResetRecord: (record) => PasswordReset.create(record),
  findLatestResetRecord: (userId: string) => PasswordReset.findOne({ userId }).sort({ createdAt: -1 }),
  saveResetRecord: (record: any) => record.save(),
  hashValue: async (plain: string) => {
    const salt = await bcrypt.genSalt(10);
    return bcrypt.hash(plain, salt);
  },
  compareHash: (plain: string, hash: string) => bcrypt.compare(plain, hash),
  sendResetCodeEmail: (email: string, code: string, name?: string) =>
    MailService.sendPasswordResetCode(email, code, name),
});

export class AuthService {
  public static async register(name: string, email: string, password: string) {
    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
    });

    // Generate JWT
    const token = this.generateToken(user._id.toString(), user.tokenVersion ?? 0);

    return {
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    };
  }

  public static async login(email: string, password: string) {
    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      throw new Error('Invalid email or password');
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new Error('Invalid email or password');
    }

    // Generate JWT
    const token = this.generateToken(user._id.toString(), user.tokenVersion ?? 0);

    return {
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    };
  }

  public static generateToken(userId: string, tokenVersion = 0): string {
    return jwt.sign({ userId, tokenVersion }, JWT_SECRET, { expiresIn: '30d' });
  }

  public static async forgotPassword(email: string) {
    return passwordResetService.forgotPassword(email);
  }

  public static async resetPassword(email: string, code: string, newPassword: string) {
    return passwordResetService.resetPassword(email, code, newPassword);
  }

  public static async getProfileCard(userId: string) {
    return profileCardService.getProfileCard(userId);
  }

  public static async updateProfileCard(userId: string, body: unknown) {
    return profileCardService.updateProfileCard(userId, body);
  }

  public static async deleteAccount(userId: string): Promise<void> {
    // 1. Delete all contacts and reset tokens belonging to the user
    await Contact.deleteMany({ userId });
    await PasswordReset.deleteMany({ userId });

    // 2. Delete the user
    const result = await User.findByIdAndDelete(userId);
    if (!result) {
      throw new Error('User not found');
    }
  }
}