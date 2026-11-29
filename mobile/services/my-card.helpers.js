import { toVCard } from './export.service.js';
import { normalizeEmail, normalizePhone, normalizeWebsite } from '../utils/normalize.js';

export const QR_WARN_LENGTH = 600;
export const QR_BLOCK_LENGTH = 1200;

export const ACCENT_COLOR_OPTIONS = [
    { key: 'primary', label: 'Sunset Orange', hex: '#FA520F' },
    { key: 'primaryDeep', label: 'Deep Ember', hex: '#CC3A05' },
    { key: 'sunshine700', label: 'Amber Gold', hex: '#FFA110' },
    { key: 'ink', label: 'Editorial Ink', hex: '#1F1F1F' },
    { key: 'success', label: 'Forest', hex: '#1B8755' },
    { key: 'info', label: 'Cobalt', hex: '#2563EB' },
];

export const DEFAULT_SHARE_PREFS = {
    designation: true,
    company: true,
    phones: true,
    emails: true,
    websites: true,
    officeAddress: false,
    note: false,
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s().-]{7,30}$/;

function isValidUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false;
    const trimmed = rawUrl.trim();
    if (!trimmed || /\s/.test(trimmed)) return false;
    if (/^javascript:/i.test(trimmed)) return false;
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const parsed = new URL(withScheme);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
        const host = parsed.hostname;
        if (!host || !host.includes('.')) return false;
        const labels = host.split('.');
        const tld = labels[labels.length - 1];
        return Boolean(tld && tld.length >= 2 && labels.every((l) => l.length > 0));
    } catch {
        return false;
    }
}

export function getAccentHex(accentKey) {
    const match = ACCENT_COLOR_OPTIONS.find((opt) => opt.key === accentKey);
    return match ? match.hex : ACCENT_COLOR_OPTIONS[0].hex;
}

export function createEmptyProfileCard(prefill = {}) {
    return {
        name: typeof prefill.name === 'string' ? prefill.name.trim() : '',
        designation: '',
        company: '',
        phones: [],
        emails:
            typeof prefill.email === 'string' && prefill.email.trim()
                ? [{ value: normalizeEmail(prefill.email), label: 'Work' }]
                : [],
        websites: [],
        officeAddress: '',
        note: '',
        accentColor: 'primary',
        sharePrefs: { ...DEFAULT_SHARE_PREFS },
        updatedAt: new Date().toISOString(),
    };
}

export function normalizeProfileCard(rawCard) {
    const safe = rawCard && typeof rawCard === 'object' ? rawCard : {};

    const cleanItems = (items, normalizer, fallbackLabel) => {
        if (!Array.isArray(items)) return [];
        const result = [];
        for (const item of items) {
            const rawVal = typeof item === 'string' ? item : item?.value;
            if (typeof rawVal !== 'string' || !rawVal.trim()) continue;
            const normalizedVal = normalizer(rawVal);
            if (!normalizedVal) continue;
            const label =
                typeof item?.label === 'string' && item.label.trim()
                    ? item.label.trim().slice(0, 30)
                    : fallbackLabel;
            result.push({ value: normalizedVal, label });
            if (result.length >= 5) break;
        }
        return result;
    };

    const incomingPrefs = safe.sharePrefs && typeof safe.sharePrefs === 'object' ? safe.sharePrefs : {};
    const sharePrefs = {};
    for (const key of Object.keys(DEFAULT_SHARE_PREFS)) {
        sharePrefs[key] =
            typeof incomingPrefs[key] === 'boolean' ? incomingPrefs[key] : DEFAULT_SHARE_PREFS[key];
    }

    const validAccent = ACCENT_COLOR_OPTIONS.some((opt) => opt.key === safe.accentColor)
        ? safe.accentColor
        : 'primary';

    return {
        name: typeof safe.name === 'string' ? safe.name.trim().slice(0, 100) : '',
        designation: typeof safe.designation === 'string' ? safe.designation.trim().slice(0, 100) : '',
        company: typeof safe.company === 'string' ? safe.company.trim().slice(0, 100) : '',
        phones: cleanItems(safe.phones, normalizePhone, 'Mobile'),
        emails: cleanItems(safe.emails, normalizeEmail, 'Work'),
        websites: cleanItems(safe.websites, normalizeWebsite, 'Website'),
        officeAddress: typeof safe.officeAddress === 'string' ? safe.officeAddress.trim().slice(0, 200) : '',
        note: typeof safe.note === 'string' ? safe.note.trim().slice(0, 120) : '',
        accentColor: validAccent,
        sharePrefs,
        updatedAt:
            typeof safe.updatedAt === 'string' && safe.updatedAt && !Number.isNaN(new Date(safe.updatedAt).getTime())
                ? new Date(safe.updatedAt).toISOString()
                : new Date().toISOString(),
    };
}

export function validateProfileCardForm(card) {
    const errors = {};
    const safe = card && typeof card === 'object' ? card : {};

    const trimmedName = typeof safe.name === 'string' ? safe.name.trim() : '';
    if (!trimmedName) {
        errors.name = 'Name is required.';
    } else if (trimmedName.length > 100) {
        errors.name = 'Name must be 100 characters or fewer.';
    }

    if (typeof safe.designation === 'string' && safe.designation.trim().length > 100) {
        errors.designation = 'Title must be 100 characters or fewer.';
    }
    if (typeof safe.company === 'string' && safe.company.trim().length > 100) {
        errors.company = 'Company must be 100 characters or fewer.';
    }
    if (typeof safe.officeAddress === 'string' && safe.officeAddress.trim().length > 200) {
        errors.officeAddress = 'Office address must be 200 characters or fewer.';
    }
    if (typeof safe.note === 'string' && safe.note.trim().length > 120) {
        errors.note = 'Tagline/note must be 120 characters or fewer.';
    }

    const phones = Array.isArray(safe.phones) ? safe.phones : [];
    const activePhones = phones.filter((p) => p && typeof p.value === 'string' && p.value.trim());
    if (activePhones.length > 5) {
        errors.phones = 'Maximum 5 phone numbers allowed.';
    } else {
        for (const p of activePhones) {
            const val = p.value.trim();
            if (val.length < 7 || val.length > 30 || !PHONE_REGEX.test(val) || val.replace(/\D/g, '').length < 7) {
                errors.phones = 'One or more phone numbers have an invalid format.';
                break;
            }
        }
    }

    const emails = Array.isArray(safe.emails) ? safe.emails : [];
    const activeEmails = emails.filter((e) => e && typeof e.value === 'string' && e.value.trim());
    if (activeEmails.length > 5) {
        errors.emails = 'Maximum 5 email addresses allowed.';
    } else {
        for (const e of activeEmails) {
            if (!EMAIL_REGEX.test(e.value.trim())) {
                errors.emails = 'One or more email addresses are invalid.';
                break;
            }
        }
    }

    const websites = Array.isArray(safe.websites) ? safe.websites : [];
    const activeWebsites = websites.filter((w) => w && typeof w.value === 'string' && w.value.trim());
    if (activeWebsites.length > 5) {
        errors.websites = 'Maximum 5 websites allowed.';
    } else {
        for (const w of activeWebsites) {
            if (!isValidUrl(w.value)) {
                errors.websites = 'One or more websites are invalid URLs.';
                break;
            }
        }
    }

    return {
        isValid: Object.keys(errors).length === 0,
        errors,
    };
}

/**
 * Filter a profile card by its sharePrefs toggles and format a compact vCard 3.0 QR payload.
 */
export function buildProfileCardQrPayload(rawCard) {
    if (!rawCard || typeof rawCard !== 'object') {
        return {
            vcard: '',
            length: 0,
            status: 'empty',
            warningMessage: 'Name is required to generate a QR code.',
        };
    }

    const name = typeof rawCard.name === 'string' ? rawCard.name.trim() : '';
    if (!name) {
        return {
            vcard: '',
            length: 0,
            status: 'empty',
            warningMessage: 'Name is required to generate a QR code.',
        };
    }

    const prefs = {
        ...DEFAULT_SHARE_PREFS,
        ...(rawCard.sharePrefs && typeof rawCard.sharePrefs === 'object' ? rawCard.sharePrefs : {}),
    };

    const filterList = (list, normalizer, fallbackLabel) => {
        if (!Array.isArray(list)) return [];
        const out = [];
        for (const item of list) {
            const val = typeof item === 'string' ? item : item?.value;
            if (typeof val !== 'string' || !val.trim()) continue;
            const normalized = normalizer(val);
            if (!normalized) continue;
            const label = typeof item?.label === 'string' ? item.label.trim() : fallbackLabel;
            out.push({ value: normalized, label, type: label.toLowerCase() });
            if (out.length >= 5) break;
        }
        return out;
    };

    const filteredForVCard = {
        name,
        designation: prefs.designation && typeof rawCard.designation === 'string' ? rawCard.designation.trim() : '',
        company: prefs.company && typeof rawCard.company === 'string' ? rawCard.company.trim() : '',
        phones: prefs.phones ? filterList(rawCard.phones, normalizePhone, 'Mobile') : [],
        emails: prefs.emails ? filterList(rawCard.emails, normalizeEmail, 'Work') : [],
        websites: prefs.websites ? filterList(rawCard.websites, normalizeWebsite, 'Website') : [],
        officeAddress:
            prefs.officeAddress && typeof rawCard.officeAddress === 'string' ? rawCard.officeAddress.trim() : '',
        notes: prefs.note && typeof rawCard.note === 'string' ? rawCard.note.trim() : '',
    };

    const vcard = toVCard(filteredForVCard);
    const length = vcard.length;

    if (length > QR_BLOCK_LENGTH) {
        return {
            vcard,
            length,
            status: 'blocked',
            warningMessage: `QR payload is ${length} characters (limit ${QR_BLOCK_LENGTH}). Disable or shorten optional fields to generate a scannable QR.`,
        };
    }

    if (length > QR_WARN_LENGTH) {
        return {
            vcard,
            length,
            status: 'warn',
            warningMessage: 'QR may be hard to scan - remove a field',
        };
    }

    return {
        vcard,
        length,
        status: 'ok',
        warningMessage: null,
    };
}

export function formatProfileCardAsText(rawCard) {
    if (!rawCard || !rawCard.name) return '';
    const lines = [rawCard.name.trim()];
    const roleLine = [rawCard.designation?.trim(), rawCard.company?.trim()].filter(Boolean).join(' · ');
    if (roleLine) lines.push(roleLine);
    if (Array.isArray(rawCard.phones)) {
        for (const p of rawCard.phones) {
            if (p?.value?.trim()) lines.push(`${p.label || 'Phone'}: ${p.value.trim()}`);
        }
    }
    if (Array.isArray(rawCard.emails)) {
        for (const e of rawCard.emails) {
            if (e?.value?.trim()) lines.push(`${e.label || 'Email'}: ${e.value.trim()}`);
        }
    }
    if (Array.isArray(rawCard.websites)) {
        for (const w of rawCard.websites) {
            if (w?.value?.trim()) lines.push(`Web: ${w.value.trim()}`);
        }
    }
    if (rawCard.officeAddress?.trim()) {
        lines.push(`Address: ${rawCard.officeAddress.trim()}`);
    }
    if (rawCard.note?.trim()) {
        lines.push(rawCard.note.trim());
    }
    return lines.join('\n');
}

/**
 * Last-write-wins reconciliation on updatedAt timestamp between local cached card and remote card.
 */
export function reconcileProfileCards(localCard, remoteCard) {
    if (!localCard && !remoteCard) {
        return { card: null, action: 'none' };
    }
    if (!localCard && remoteCard) {
        return { card: normalizeProfileCard(remoteCard), action: 'save_local' };
    }
    if (localCard && !remoteCard) {
        return { card: normalizeProfileCard(localCard), action: 'push_remote' };
    }

    const localTime = localCard.updatedAt ? new Date(localCard.updatedAt).getTime() : 0;
    const remoteTime = remoteCard.updatedAt ? new Date(remoteCard.updatedAt).getTime() : 0;

    if (localTime > remoteTime) {
        return { card: normalizeProfileCard(localCard), action: 'push_remote' };
    }
    return { card: normalizeProfileCard(remoteCard), action: 'save_local' };
}
