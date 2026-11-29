import { normalizeEmail, normalizePhone, normalizeWebsite } from '../utils/normalize.js';

const EMAIL_ONLY_REGEX = /^(?:mailto:)?([^\s@?]+@[^\s@?]+\.[^\s@?]+)(?:\?.*)?$/i;
const PHONE_ONLY_REGEX = /^(?:tel:)?(\+?[\d\s().-]{7,25})$/i;
const EXPLICIT_URL_REGEX = /^(?:https?:\/\/|www\.)[^\s/$.?#].[^\s]*$/i;

function unescapeVCardText(value, isAddress = false) {
  if (value == null) return '';
  const str = String(value).replace(/\\([\\,;nN])/g, (_, ch) => {
    if (ch === 'n' || ch === 'N') return isAddress ? ', ' : '\n';
    return ch;
  });
  return str.trim();
}

function unescapeMecardText(value) {
  if (value == null) return '';
  return String(value).replace(/\\([\\;,:])/g, '$1').trim();
}

function splitUnescaped(value, delimiter) {
  const result = [];
  let current = '';
  let escaped = false;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (escaped) {
      current += `\\${ch}`;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === delimiter) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (escaped) current += '\\';
  result.push(current);
  return result;
}

function splitFirstUnescapedColon(line) {
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ':' && !inQuotes) {
      return [line.slice(0, i), line.slice(i + 1)];
    }
  }
  return null;
}

function computeQualityScore({ name, phones, emails, company, designation, officeAddress, websites }) {
  let qualityPoints = 0;
  if (name) qualityPoints += 10;
  if (phones.length > 0) qualityPoints += 10;
  if (emails.length > 0) qualityPoints += 10;
  if (company) qualityPoints += 5;
  if (designation) qualityPoints += 5;
  if (officeAddress) qualityPoints += 5;
  if (websites.length > 0) qualityPoints += 5;
  return Math.round((qualityPoints / 50) * 100);
}

function finalizeContact({ name, phones, emails, company, designation, officeAddress, websites, notes }) {
  const hasAnyField = Boolean(
    name ||
    company ||
    designation ||
    officeAddress ||
    notes ||
    phones.length > 0 ||
    emails.length > 0 ||
    websites.length > 0
  );
  if (!hasAnyField) return null;

  return {
    name: name || undefined,
    phones,
    emails,
    company: company || undefined,
    designation: designation || undefined,
    officeAddress: officeAddress || undefined,
    websites,
    notes: notes || undefined,
    source: 'qr',
    extractionQualityScore: computeQualityScore({
      name,
      phones,
      emails,
      company,
      designation,
      officeAddress,
      websites
    })
  };
}

function mapPhoneMeta(paramText) {
  const lower = (paramText || '').toLowerCase();
  if (lower.includes('fax')) {
    return { type: 'fax', label: 'Fax' };
  }
  if (lower.includes('work') || lower.includes('office') || lower.includes('direct')) {
    return { type: 'office', label: 'Office' };
  }
  if (lower.includes('home')) {
    return { type: 'home', label: 'Home' };
  }
  if (lower.includes('whatsapp')) {
    return { type: 'mobile', label: 'WhatsApp' };
  }
  return { type: 'mobile', label: 'Mobile' };
}

function decodeQuotedPrintable(input) {
  const joined = input.replace(/=\r?\n/g, '');
  return joined.replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function parseVCard(raw) {
  // Handle quoted-printable soft breaks and RFC 2425/6350 folded lines
  const normalizedLineEndings = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unfolded = normalizedLineEndings.replace(/\n[ \t]/g, '');
  const rawLines = unfolded.split('\n');

  let name = '';
  let structuredName = '';
  let company = '';
  let designation = '';
  let officeAddress = '';
  let notes = '';
  const phones = [];
  const emails = [];
  const websites = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    let line = rawLines[i].trim();
    if (!line) continue;

    // Support vCard 2.1 quoted-printable soft line continuation if encountered
    if (/QUOTED-PRINTABLE/i.test(line)) {
      while (line.endsWith('=') && i + 1 < rawLines.length) {
        i += 1;
        line = `${line.slice(0, -1)}${rawLines[i].trim()}`;
      }
    }

    const parts = splitFirstUnescapedColon(line);
    if (!parts) continue;

    const [rawKey, rawVal] = parts;
    const keySegments = rawKey.split(';');
    const propName = keySegments[0].replace(/^[^.]+\./, '').toUpperCase();
    const params = keySegments.slice(1).join(';');
    let value = rawVal.trim();

    if (/QUOTED-PRINTABLE/i.test(params)) {
      value = decodeQuotedPrintable(value);
    }

    if (propName === 'BEGIN' || propName === 'END' || propName === 'VERSION') {
      continue;
    }

    if (propName === 'FN' && !name) {
      name = unescapeVCardText(value);
    } else if (propName === 'N' && !structuredName) {
      const nParts = splitUnescaped(value, ';').map(p => unescapeVCardText(p));
      const [family = '', given = '', middle = '', prefix = '', suffix = ''] = nParts;
      structuredName = [prefix, given, middle, family, suffix].filter(Boolean).join(' ').trim();
    } else if (propName === 'ORG' && !company) {
      const orgParts = splitUnescaped(value, ';').map(p => unescapeVCardText(p)).filter(Boolean);
      company = orgParts[0] || '';
    } else if ((propName === 'TITLE' || propName === 'ROLE') && !designation) {
      designation = unescapeVCardText(value);
    } else if (propName === 'TEL') {
      const cleanedVal = value.replace(/^tel:/i, '').trim();
      const normalized = normalizePhone(cleanedVal);
      if (normalized && normalized.replace(/\D/g, '').length >= 7) {
        const meta = mapPhoneMeta(params);
        if (!phones.some(p => p.value === normalized)) {
          phones.push({ value: normalized, type: meta.type, label: meta.label });
        }
      }
    } else if (propName === 'EMAIL') {
      const cleanedVal = value.replace(/^mailto:/i, '').trim();
      const normalized = normalizeEmail(cleanedVal);
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) && !emails.some(e => e.value === normalized)) {
        const type = /home|personal/i.test(params) ? 'personal' : 'work';
        emails.push({ value: normalized, type });
      }
    } else if (propName === 'URL') {
      const normalized = normalizeWebsite(value);
      if (normalized && normalized.includes('.') && !websites.some(w => w.value === normalized)) {
        websites.push({ value: normalized, type: 'work' });
      }
    } else if (propName === 'ADR' && !officeAddress) {
      const adrParts = splitUnescaped(value, ';').map(p => unescapeVCardText(p, true)).filter(Boolean);
      officeAddress = adrParts.join(', ');
    } else if (propName === 'NOTE' && !notes) {
      notes = unescapeVCardText(value);
    }
  }

  return finalizeContact({
    name: name || structuredName,
    phones,
    emails,
    company,
    designation,
    officeAddress,
    websites,
    notes
  });
}

function parseMecard(raw) {
  let body = raw.trim().slice('MECARD:'.length);
  body = body.replace(/;;\s*$/, '');
  const tokens = splitUnescaped(body, ';');

  let name = '';
  let company = '';
  let designation = '';
  let officeAddress = '';
  let notes = '';
  const phones = [];
  const emails = [];
  const websites = [];

  for (const token of tokens) {
    if (!token || !token.includes(':')) continue;
    const colonIdx = token.indexOf(':');
    const key = token.slice(0, colonIdx).trim().toUpperCase();
    const rawValue = token.slice(colonIdx + 1).trim();
    if (!rawValue) continue;

    if (key === 'N' && !name) {
      const nParts = splitUnescaped(rawValue, ',').map(unescapeMecardText).filter(Boolean);
      name = nParts.length >= 2 ? `${nParts.slice(1).join(' ')} ${nParts[0]}`.trim() : (nParts[0] || '');
    } else if (key === 'ORG' && !company) {
      company = unescapeMecardText(rawValue);
    } else if (key === 'TITLE' && !designation) {
      designation = unescapeMecardText(rawValue);
    } else if (key === 'TEL' || key === 'TEL-AV') {
      const normalized = normalizePhone(unescapeMecardText(rawValue));
      if (normalized && normalized.replace(/\D/g, '').length >= 7 && !phones.some(p => p.value === normalized)) {
        phones.push({ value: normalized, type: 'mobile', label: 'Mobile' });
      }
    } else if (key === 'EMAIL') {
      const normalized = normalizeEmail(unescapeMecardText(rawValue));
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) && !emails.some(e => e.value === normalized)) {
        emails.push({ value: normalized, type: 'work' });
      }
    } else if (key === 'URL') {
      const normalized = normalizeWebsite(unescapeMecardText(rawValue));
      if (normalized && normalized.includes('.') && !websites.some(w => w.value === normalized)) {
        websites.push({ value: normalized, type: 'work' });
      }
    } else if (key === 'ADR' && !officeAddress) {
      const adrParts = splitUnescaped(rawValue, ',').map(unescapeMecardText).filter(Boolean);
      officeAddress = adrParts.join(', ');
    } else if (key === 'NOTE' && !notes) {
      notes = unescapeMecardText(rawValue);
    }
  }

  return finalizeContact({
    name,
    phones,
    emails,
    company,
    designation,
    officeAddress,
    websites,
    notes
  });
}

/**
 * Parses a QR code payload into a structured QuickBiz contact object,
 * or returns null if the payload is empty or unsupported.
 */
export function parseQrPayload(rawData) {
  if (typeof rawData !== 'string') return null;
  const trimmed = rawData.trim();
  if (!trimmed) return null;

  if (/^BEGIN:VCARD\b/i.test(trimmed)) {
    return parseVCard(trimmed);
  }

  if (/^MECARD:/i.test(trimmed)) {
    return parseMecard(trimmed);
  }

  // Plain email or mailto:
  const emailMatch = trimmed.match(EMAIL_ONLY_REGEX);
  if (emailMatch) {
    const normalizedEmail = normalizeEmail(emailMatch[1]);
    return finalizeContact({
      name: '',
      phones: [],
      emails: [{ value: normalizedEmail, type: 'work' }],
      company: '',
      designation: '',
      officeAddress: '',
      websites: [],
      notes: ''
    });
  }

  // Plain URL
  if (EXPLICIT_URL_REGEX.test(trimmed)) {
    try {
      const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(withScheme);
      if (parsed.hostname && parsed.hostname.includes('.')) {
        const normalizedUrl = normalizeWebsite(trimmed);
        return finalizeContact({
          name: '',
          phones: [],
          emails: [],
          company: '',
          designation: '',
          officeAddress: '',
          websites: [{ value: normalizedUrl, type: 'work' }],
          notes: ''
        });
      }
    } catch {
      return null;
    }
  }

  // Plain phone or tel:
  const phoneMatch = trimmed.match(PHONE_ONLY_REGEX);
  if (phoneMatch) {
    const digits = phoneMatch[1].replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15) {
      const normalizedPhone = normalizePhone(phoneMatch[1]);
      return finalizeContact({
        name: '',
        phones: [{ value: normalizedPhone, type: 'mobile', label: 'Mobile' }],
        emails: [],
        company: '',
        designation: '',
        officeAddress: '',
        websites: [],
        notes: ''
      });
    }
  }

  return null;
}

export const qrParserService = {
  parseQrPayload
};

export default qrParserService;
