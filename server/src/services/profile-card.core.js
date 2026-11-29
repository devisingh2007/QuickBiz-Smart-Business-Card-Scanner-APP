'use strict';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s().-]{7,30}$/;

const ALLOWED_ACCENT_COLORS = [
  'primary',
  'primaryDeep',
  'sunshine700',
  'ink',
  'success',
  'info',
];

const ALLOWED_TOP_LEVEL_KEYS = [
  'name',
  'designation',
  'company',
  'phones',
  'emails',
  'websites',
  'officeAddress',
  'note',
  'accentColor',
  'sharePrefs',
  'updatedAt',
];

const ALLOWED_SHARE_PREF_KEYS = [
  'designation',
  'company',
  'phones',
  'emails',
  'websites',
  'officeAddress',
  'note',
];

const ALLOWED_ITEM_KEYS = ['value', 'label', 'type'];

const DEFAULT_SHARE_PREFS = {
  designation: true,
  company: true,
  phones: true,
  emails: true,
  websites: true,
  officeAddress: false,
  note: false,
};

function isValidUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (
    /^javascript:/i.test(trimmed) ||
    (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) && !/^https?:\/\//i.test(trimmed))
  ) {
    return false;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname;
    if (!host || !host.includes('.')) return false;
    const labels = host.split('.');
    const tld = labels[labels.length - 1];
    return Boolean(tld && tld.length >= 2 && labels.every((label) => label.length > 0));
  } catch {
    return false;
  }
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function validateContactItems(items, fieldLabel, validatorFn, maxValueLen) {
  if (items === undefined) return null;
  if (!Array.isArray(items)) {
    return `${fieldLabel} must be an array.`;
  }
  if (items.length > 5) {
    return `Profile card cannot have more than 5 ${fieldLabel.toLowerCase()}.`;
  }
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!isPlainObject(item)) {
      return `${fieldLabel} item at index ${i} must be an object.`;
    }
    for (const key of Object.keys(item)) {
      if (!ALLOWED_ITEM_KEYS.includes(key)) {
        return `Unknown key "${key}" in ${fieldLabel.toLowerCase()} at index ${i}.`;
      }
    }
    if (typeof item.value !== 'string' || !item.value.trim()) {
      return `${fieldLabel} value at index ${i} is required.`;
    }
    if (item.value.length > maxValueLen) {
      return `${fieldLabel} value at index ${i} must be under ${maxValueLen} characters.`;
    }
    if (!validatorFn(item.value)) {
      return `${fieldLabel} at index ${i} is invalid.`;
    }
    if (item.label !== undefined && (typeof item.label !== 'string' || item.label.length > 30)) {
      return `${fieldLabel} label at index ${i} must be under 30 characters.`;
    }
    if (item.type !== undefined && (typeof item.type !== 'string' || item.type.length > 30)) {
      return `${fieldLabel} type at index ${i} must be under 30 characters.`;
    }
  }
  return null;
}

function validateProfileCardPayloadData(body) {
  if (!isPlainObject(body)) {
    return 'Profile card payload must be a JSON object.';
  }

  for (const key of Object.keys(body)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.includes(key)) {
      return `Unknown field "${key}" is not allowed.`;
    }
  }

  const {
    name,
    designation,
    company,
    phones,
    emails,
    websites,
    officeAddress,
    note,
    accentColor,
    sharePrefs,
    updatedAt,
  } = body;

  if (typeof name !== 'string' || name.trim().length === 0 || name.length > 100) {
    return 'Name is required and must be 100 characters or fewer.';
  }

  const optionalStrings = [
    [designation, 'Designation', 100],
    [company, 'Company', 100],
    [officeAddress, 'Office address', 200],
    [note, 'Tagline/note', 120],
  ];
  for (const [val, label, maxLen] of optionalStrings) {
    if (val !== undefined && val !== null) {
      if (typeof val !== 'string' || val.length > maxLen) {
        return `${label} must be ${maxLen} characters or fewer.`;
      }
    }
  }

  const phonesError = validateContactItems(
    phones,
    'Phones',
    (v) => v.trim().length >= 7 && v.length <= 30 && PHONE_REGEX.test(v) && v.replace(/\D/g, '').length >= 7,
    30
  );
  if (phonesError) return phonesError;

  const emailsError = validateContactItems(
    emails,
    'Emails',
    (v) => EMAIL_REGEX.test(v.trim()),
    100
  );
  if (emailsError) return emailsError;

  const websitesError = validateContactItems(
    websites,
    'Websites',
    (v) => isValidUrl(v),
    200
  );
  if (websitesError) return websitesError;

  if (accentColor !== undefined) {
    if (typeof accentColor !== 'string' || !ALLOWED_ACCENT_COLORS.includes(accentColor)) {
      return `accentColor must be one of: ${ALLOWED_ACCENT_COLORS.join(', ')}.`;
    }
  }

  if (sharePrefs !== undefined) {
    if (!isPlainObject(sharePrefs)) {
      return 'sharePrefs must be an object.';
    }
    for (const key of Object.keys(sharePrefs)) {
      if (!ALLOWED_SHARE_PREF_KEYS.includes(key)) {
        return `Unknown sharing preference "${key}".`;
      }
      if (typeof sharePrefs[key] !== 'boolean') {
        return `Sharing preference "${key}" must be a boolean.`;
      }
    }
  }

  if (updatedAt !== undefined && updatedAt !== null && updatedAt !== '') {
    if (typeof updatedAt !== 'string' || Number.isNaN(new Date(updatedAt).getTime())) {
      return 'updatedAt must be a valid ISO date string.';
    }
  }

  return null;
}

function sanitizeProfileCard(body, normalizers) {
  const { normalizePhone, normalizeEmail, normalizeWebsite } = normalizers;

  const sanitizeList = (list, valueNormalizer, defaultLabel) => {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 5).map((item) => ({
      value: valueNormalizer(item.value),
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 30) : defaultLabel,
    }));
  };

  const incomingPrefs = isPlainObject(body.sharePrefs) ? body.sharePrefs : {};
  const sharePrefs = {};
  for (const key of ALLOWED_SHARE_PREF_KEYS) {
    sharePrefs[key] = typeof incomingPrefs[key] === 'boolean' ? incomingPrefs[key] : DEFAULT_SHARE_PREFS[key];
  }

  return {
    name: body.name.trim(),
    designation: typeof body.designation === 'string' ? body.designation.trim() : '',
    company: typeof body.company === 'string' ? body.company.trim() : '',
    phones: sanitizeList(body.phones, normalizePhone, 'Mobile'),
    emails: sanitizeList(body.emails, normalizeEmail, 'Work'),
    websites: sanitizeList(body.websites, normalizeWebsite, 'Website'),
    officeAddress: typeof body.officeAddress === 'string' ? body.officeAddress.trim() : '',
    note: typeof body.note === 'string' ? body.note.trim() : '',
    accentColor: ALLOWED_ACCENT_COLORS.includes(body.accentColor) ? body.accentColor : 'primary',
    sharePrefs,
    updatedAt:
      typeof body.updatedAt === 'string' && body.updatedAt && !Number.isNaN(new Date(body.updatedAt).getTime())
        ? new Date(body.updatedAt)
        : new Date(),
  };
}

function createProfileCardService({
  findUserProfileCard,
  saveUserProfileCard,
  normalizePhone,
  normalizeEmail,
  normalizeWebsite,
}) {
  async function getProfileCard(userId) {
    const user = await findUserProfileCard(userId);
    if (!user) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }
    return user.profileCard || null;
  }

  async function updateProfileCard(userId, body) {
    const validationError = validateProfileCardPayloadData(body);
    if (validationError) {
      const err = new Error(validationError);
      err.statusCode = 400;
      throw err;
    }

    const sanitized = sanitizeProfileCard(body, {
      normalizePhone,
      normalizeEmail,
      normalizeWebsite,
    });

    const updated = await saveUserProfileCard(userId, sanitized);
    if (!updated) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }
    return updated.profileCard || sanitized;
  }

  return {
    getProfileCard,
    updateProfileCard,
  };
}

module.exports = {
  ALLOWED_ACCENT_COLORS,
  ALLOWED_TOP_LEVEL_KEYS,
  ALLOWED_SHARE_PREF_KEYS,
  DEFAULT_SHARE_PREFS,
  validateProfileCardPayloadData,
  sanitizeProfileCard,
  createProfileCardService,
};
