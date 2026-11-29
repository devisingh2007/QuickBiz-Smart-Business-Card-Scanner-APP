
import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { validateProfileCardPayloadData } from '../services/profile-card.core';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Allows standard phone numbers with optional + prefix, digits, spaces, hyphens, parentheses, dots
const PHONE_REGEX = /^[+]*[(]{0,1}[0-9]{1,4}[)]{0,1}[-\s\./0-9]*$/;

const isValidUrl = (rawUrl: string): boolean => {
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  if (/^javascript:/i.test(trimmed) || (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) && !/^https?:\/\//i.test(trimmed))) {
    return false;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname;
    if (!host || !host.includes('.')) {
      return false;
    }
    const labels = host.split('.');
    const tld = labels[labels.length - 1];
    return Boolean(tld && tld.length >= 2 && labels.every((label) => label.length > 0));
  } catch {
    return false;
  }
};

const VALID_CATEGORIES = ['Client', 'Recruiter', 'Investor', 'Developer', 'Business Partner', 'Customer', 'Friend', 'Other'];

const validatePasswordStrength = (password: unknown, res: Response): boolean => {
  if (!password || typeof password !== 'string') {
    res.status(400).json({ success: false, message: 'Password is required.' });
    return false;
  }
  if (password.length < 8) {
    res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    return false;
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({ success: false, message: 'Password must contain at least one letter and one number.' });
    return false;
  }
  return true;
};

export const validateRegister = (req: Request, res: Response, next: NextFunction): void => {
  const { name, email, password } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.length > 50) {
    res.status(400).json({ success: false, message: 'Name is required and must be between 2 and 50 characters.' });
    return;
  }

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    res.status(400).json({ success: false, message: 'A valid email address is required.' });
    return;
  }

  if (!validatePasswordStrength(password, res)) {
    return;
  }

  next();
};

export const validateForgotPassword = (req: Request, res: Response, next: NextFunction): void => {
  const { email } = req.body;
  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    res.status(400).json({ success: false, message: 'A valid email address is required.' });
    return;
  }
  next();
};

export const validateResetPassword = (req: Request, res: Response, next: NextFunction): void => {
  const { email, code, newPassword } = req.body;

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    res.status(400).json({ success: false, message: 'A valid email address is required.' });
    return;
  }

  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    res.status(400).json({ success: false, message: 'A valid 6-digit reset code is required.' });
    return;
  }

  if (!validatePasswordStrength(newPassword, res)) {
    return;
  }

  next();
};

export const validateLogin = (req: Request, res: Response, next: NextFunction): void => {
  const { email, password } = req.body;

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    res.status(400).json({ success: false, message: 'A valid email address is required.' });
    return;
  }

  if (!password || typeof password !== 'string' || password.length === 0) {
    res.status(400).json({ success: false, message: 'Password is required.' });
    return;
  }

  next();
};

export const validateContactPayload = (req: Request, res: Response, next: NextFunction): void => {
  const isUpdate = req.method === 'PATCH' || req.method === 'PUT';
  const { name, phones, emails, company, designation, officeAddress, websites, category, notes, metAt, metDate, isFavorite, tags, source, reminderAt, reminderNote } = req.body;

  // Name check
  if (!isUpdate || name !== undefined) {
    if (!name || typeof name !== 'string' || name.trim().length === 0 || name.length > 100) {
      res.status(400).json({ success: false, message: 'Name is required and must be under 100 characters.' });
      return;
    }
  }

  // Phones array validation
  if (phones !== undefined) {
    if (!Array.isArray(phones)) {
      res.status(400).json({ success: false, message: 'Phones must be an array.' });
      return;
    }
    if (phones.length > 20) {
      res.status(400).json({ success: false, message: 'A contact cannot have more than 20 phone numbers.' });
      return;
    }
    for (let i = 0; i < phones.length; i++) {
      const p = phones[i];
      if (!p || typeof p !== 'object' || !p.value || typeof p.value !== 'string') {
        res.status(400).json({ success: false, message: `Phone at index ${i} must have a valid value.` });
        return;
      }
      if (p.value.trim().length < 7 || p.value.length > 30 || !PHONE_REGEX.test(p.value)) {
        res.status(400).json({ success: false, message: `Phone at index ${i} has an invalid number format.` });
        return;
      }
    }
  }

  // Emails array validation
  if (emails !== undefined) {
    if (!Array.isArray(emails)) {
      res.status(400).json({ success: false, message: 'Emails must be an array.' });
      return;
    }
    if (emails.length > 20) {
      res.status(400).json({ success: false, message: 'A contact cannot have more than 20 emails.' });
      return;
    }
    for (let i = 0; i < emails.length; i++) {
      const e = emails[i];
      if (!e || typeof e !== 'object' || !e.value || typeof e.value !== 'string' || !EMAIL_REGEX.test(e.value)) {
        res.status(400).json({ success: false, message: `Email at index ${i} must be a valid email address.` });
        return;
      }
    }
  }

  // Websites array validation
  if (websites !== undefined) {
    if (!Array.isArray(websites)) {
      res.status(400).json({ success: false, message: 'Websites must be an array.' });
      return;
    }
    if (websites.length > 20) {
      res.status(400).json({ success: false, message: 'A contact cannot have more than 20 websites.' });
      return;
    }
    for (let i = 0; i < websites.length; i++) {
      const w = websites[i];
      if (!w || typeof w !== 'object' || !w.value || typeof w.value !== 'string' || !isValidUrl(w.value)) {
        res.status(400).json({ success: false, message: `Website at index ${i} must be a valid URL.` });
        return;
      }
    }
  }

  // Company, designation, officeAddress, metAt, notes, metDate checks
  const checkStringOpt = (val: any, label: string, maxLen = 200): boolean => {
    if (val !== undefined && val !== null) {
      if (typeof val !== 'string' || val.length > maxLen) {
        res.status(400).json({ success: false, message: `${label} must be a string under ${maxLen} characters.` });
        return false;
      }
    }
    return true;
  };

  if (!checkStringOpt(company, 'Company')) return;
  if (!checkStringOpt(designation, 'Designation')) return;
  if (!checkStringOpt(officeAddress, 'Office Address')) return;
  if (!checkStringOpt(metAt, 'Met At')) return;
  if (!checkStringOpt(notes, 'Notes', 2000)) return;
  if (!checkStringOpt(reminderNote, 'Reminder note', 200)) return;

  const checkIsoDateOpt = (val: any, label: string): boolean => {
    if (val === undefined || val === null || val === '') return true;
    if (typeof val !== 'string') {
      res.status(400).json({ success: false, message: `${label} must be a valid ISO date string.` });
      return false;
    }
    const trimmedDate = val.trim();
    const parsedDate = new Date(trimmedDate);
    const isIsoLike = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(trimmedDate);
    if (!isIsoLike || Number.isNaN(parsedDate.getTime()) || (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) && !parsedDate.toISOString().startsWith(trimmedDate))) {
      res.status(400).json({ success: false, message: `${label} must be a valid ISO date.` });
      return false;
    }
    return true;
  };

  if (!checkIsoDateOpt(metDate, 'Met date')) return;
  if (!checkIsoDateOpt(reminderAt, 'Reminder date')) return;

  // Category check
  if (category !== undefined) {
    if (typeof category !== 'string' || !VALID_CATEGORIES.includes(category)) {
      res.status(400).json({ success: false, message: `Category must be one of: ${VALID_CATEGORIES.join(', ')}` });
      return;
    }
  }

  // extractionQualityScore check
  const { extractionQualityScore } = req.body;
  if (extractionQualityScore !== undefined && extractionQualityScore !== null) {
    if (typeof extractionQualityScore !== 'number' || extractionQualityScore < 0 || extractionQualityScore > 100) {
      res.status(400).json({ success: false, message: 'Extraction quality score must be a number between 0 and 100.' });
      return;
    }
  }

  if (isFavorite !== undefined && typeof isFavorite !== 'boolean') {
    res.status(400).json({ success: false, message: 'isFavorite must be a boolean.' });
    return;
  }

  if (tags !== undefined) {
    if (!Array.isArray(tags)) {
      res.status(400).json({ success: false, message: 'Tags must be an array.' });
      return;
    }
    if (tags.length > 10) {
      res.status(400).json({ success: false, message: 'A contact cannot have more than 10 tags.' });
      return;
    }
    for (let i = 0; i < tags.length; i++) {
      const t = tags[i];
      if (typeof t !== 'string' || t.trim().length === 0 || t.trim().length > 30) {
        res.status(400).json({ success: false, message: `Tag at index ${i} must be between 1 and 30 characters.` });
        return;
      }
    }
  }

  if (source !== undefined && source !== null) {
    if (typeof source !== 'string' || !['business_card', 'qr', 'manual'].includes(source)) {
      res.status(400).json({ success: false, message: 'Invalid contact source.' });
      return;
    }
  }

  next();
};

export const validateSearchParams = (req: Request, res: Response, next: NextFunction): void => {
  const { q, category } = req.query;

  if (q !== undefined) {
    if (typeof q !== 'string' || q.length > 100) {
      res.status(400).json({ success: false, message: 'Search query must be a string under 100 characters.' });
      return;
    }
  }

  if (category !== undefined && category !== '') {
    if (typeof category !== 'string' || !VALID_CATEGORIES.includes(category)) {
      res.status(400).json({ success: false, message: 'Category parameter is invalid.' });
      return;
    }
  }

  next();
};

export const validateObjectId = (req: Request, res: Response, next: NextFunction): void => {
  const { id } = req.params;
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) {
    res.status(400).json({ success: false, message: 'Invalid contact ID format.' });
    return;
  }

  next();
};

export const validateBulkDeletePayload = (req: Request, res: Response, next: NextFunction): void => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ success: false, message: 'ids must be a non-empty array.' });
    return;
  }
  if (ids.length > 100) {
    res.status(400).json({ success: false, message: 'Cannot delete more than 100 contacts per request.' });
    return;
  }
  for (let i = 0; i < ids.length; i++) {
    if (typeof ids[i] !== 'string' || !mongoose.isValidObjectId(ids[i])) {
      res.status(400).json({ success: false, message: `Invalid contact ID at index ${i}.` });
      return;
    }
  }

  next();
};

export const validateProfileCard = (req: Request, res: Response, next: NextFunction): void => {
  const errMsg = validateProfileCardPayloadData(req.body);
  if (errMsg) {
    res.status(400).json({ success: false, message: errMsg });
    return;
  }
  next();
};