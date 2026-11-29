let FileSystem = null;
let Sharing = null;
let PlatformOS = 'web';

try {
  FileSystem = require('expo-file-system');
  Sharing = require('expo-sharing');
  const RN = require('react-native');
  PlatformOS = RN?.Platform?.OS || 'web';
} catch {
  // Allow pure formatter functions (toVCard, toCsv) to run in Node unit tests
}

function escapeVCardValue(val) {
  if (val == null) return '';
  return String(val)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function getPhonesList(contact) {
  if (Array.isArray(contact?.phones) && contact.phones.length > 0) {
    return contact.phones.filter(p => p && p.value && String(p.value).trim());
  }
  if (contact?.phone && String(contact.phone).trim()) {
    return [{ value: String(contact.phone).trim(), type: 'mobile', label: 'Mobile' }];
  }
  return [];
}

function getEmailsList(contact) {
  if (Array.isArray(contact?.emails) && contact.emails.length > 0) {
    return contact.emails.filter(e => e && e.value && String(e.value).trim());
  }
  if (contact?.email && String(contact.email).trim()) {
    return [{ value: String(contact.email).trim(), type: 'work' }];
  }
  return [];
}

function getWebsitesList(contact) {
  if (Array.isArray(contact?.websites) && contact.websites.length > 0) {
    return contact.websites.filter(w => w && w.value && String(w.value).trim());
  }
  if (contact?.website && String(contact.website).trim()) {
    return [{ value: String(contact.website).trim(), type: 'work' }];
  }
  return [];
}

function mapPhoneVCardType(phone) {
  const hint = `${phone.type || ''} ${phone.label || ''}`.toLowerCase();
  if (hint.includes('fax')) return 'FAX';
  if (hint.includes('office') || hint.includes('work') || hint.includes('direct')) {
    return 'WORK,VOICE';
  }
  return 'CELL,VOICE';
}

function mapEmailVCardType(email) {
  const hint = (email.type || '').toLowerCase();
  if (hint.includes('home') || hint.includes('personal')) {
    return 'HOME,INTERNET';
  }
  return 'WORK,INTERNET';
}

export function toVCard(contact) {
  const safeContact = contact || {};
  const fullName = String(safeContact.name || 'Unnamed Contact').trim();
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const lastName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : '';
  const firstName = nameParts.length > 1 ? nameParts.slice(0, -1).join(' ') : (nameParts[0] || '');

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVCardValue(lastName)};${escapeVCardValue(firstName)};;;`,
    `FN:${escapeVCardValue(fullName)}`
  ];

  if (safeContact.company && String(safeContact.company).trim()) {
    lines.push(`ORG:${escapeVCardValue(String(safeContact.company).trim())}`);
  }
  if (safeContact.designation && String(safeContact.designation).trim()) {
    lines.push(`TITLE:${escapeVCardValue(String(safeContact.designation).trim())}`);
  }

  for (const phone of getPhonesList(safeContact)) {
    const vType = mapPhoneVCardType(phone);
    lines.push(`TEL;TYPE=${vType}:${String(phone.value).trim()}`);
  }

  for (const email of getEmailsList(safeContact)) {
    const eType = mapEmailVCardType(email);
    lines.push(`EMAIL;TYPE=${eType}:${String(email.value).trim()}`);
  }

  for (const website of getWebsitesList(safeContact)) {
    const rawUrl = String(website.value).trim();
    const fullUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    lines.push(`URL:${fullUrl}`);
  }

  if (safeContact.officeAddress && String(safeContact.officeAddress).trim()) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCardValue(String(safeContact.officeAddress).trim())};;;;`);
  }

  const noteSegments = [];
  if (safeContact.notes && String(safeContact.notes).trim()) {
    noteSegments.push(String(safeContact.notes).trim());
  }
  if (safeContact.metAt && String(safeContact.metAt).trim()) {
    noteSegments.push(`Met at: ${String(safeContact.metAt).trim()}`);
  }
  if (safeContact.metDate && String(safeContact.metDate).trim()) {
    noteSegments.push(`Date met: ${String(safeContact.metDate).trim().slice(0, 10)}`);
  }
  if (noteSegments.length > 0) {
    lines.push(`NOTE:${escapeVCardValue(noteSegments.join('\n'))}`);
  }

  const categoryValues = [];
  if (safeContact.category && String(safeContact.category).trim()) {
    categoryValues.push(String(safeContact.category).trim());
  }
  if (Array.isArray(safeContact.tags)) {
    for (const tag of safeContact.tags) {
      if (typeof tag === 'string' && tag.trim() && !categoryValues.includes(tag.trim())) {
        categoryValues.push(tag.trim());
      }
    }
  }
  if (categoryValues.length > 0) {
    lines.push(`CATEGORIES:${categoryValues.map(escapeVCardValue).join(',')}`);
  }

  lines.push('END:VCARD');
  return `${lines.join('\r\n')}\r\n`;
}

function escapeCsvField(val) {
  const str = val == null ? '' : String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

export function toCsv(contacts) {
  const headers = [
    'Name',
    'Designation',
    'Company',
    'Category',
    'Phones',
    'Emails',
    'Websites',
    'Office Address',
    'Tags',
    'Met At',
    'Met Date',
    'Notes',
    'Favorite',
    'Quality Score'
  ];

  const rows = [headers.map(escapeCsvField).join(',')];
  const list = Array.isArray(contacts) ? contacts : [];

  for (const contact of list) {
    const phonesStr = getPhonesList(contact).map(p => String(p.value).trim()).join('; ');
    const emailsStr = getEmailsList(contact).map(e => String(e.value).trim()).join('; ');
    const websitesStr = getWebsitesList(contact).map(w => String(w.value).trim()).join('; ');
    const tagsStr = Array.isArray(contact?.tags) ? contact.tags.filter(Boolean).join('; ') : '';
    const metDateStr = contact?.metDate ? String(contact.metDate).slice(0, 10) : '';

    const row = [
      contact?.name || '',
      contact?.designation || '',
      contact?.company || '',
      contact?.category || '',
      phonesStr,
      emailsStr,
      websitesStr,
      contact?.officeAddress || '',
      tagsStr,
      contact?.metAt || '',
      metDateStr,
      contact?.notes || '',
      contact?.isFavorite ? 'Yes' : 'No',
      contact?.extractionQualityScore ?? ''
    ];

    rows.push(row.map(escapeCsvField).join(','));
  }

  return rows.join('\r\n');
}

async function writeAndShareFile({ filename, content, mimeType, uti, dialogTitle }) {
  if (PlatformOS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  if (!FileSystem || !Sharing || !FileSystem.File || !FileSystem.Paths) {
    throw new Error('File export is unavailable in this environment.');
  }

  const file = new FileSystem.File(FileSystem.Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(content);

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType,
    UTI: uti,
    dialogTitle
  });
}

function sanitizeFilename(name) {
  return String(name || 'contact')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'contact';
}

export async function shareContactVCard(contact) {
  const vcard = toVCard(contact);
  const safeName = sanitizeFilename(contact?.name);
  await writeAndShareFile({
    filename: `${safeName}.vcf`,
    content: vcard,
    mimeType: 'text/vcard',
    uti: 'public.vcard',
    dialogTitle: `Share ${contact?.name || 'Contact'} vCard`
  });
}

export async function shareAllContactsVCard(contacts) {
  const list = Array.isArray(contacts) ? contacts : [];
  const vcard = list.map(toVCard).join('');
  await writeAndShareFile({
    filename: `quickbiz_contacts_${new Date().toISOString().slice(0, 10)}.vcf`,
    content: vcard,
    mimeType: 'text/vcard',
    uti: 'public.vcard',
    dialogTitle: 'Export All Contacts (vCard)'
  });
}

export async function shareAllContactsCsv(contacts) {
  const csv = toCsv(contacts);
  await writeAndShareFile({
    filename: `quickbiz_contacts_${new Date().toISOString().slice(0, 10)}.csv`,
    content: csv,
    mimeType: 'text/csv',
    uti: 'public.comma-separated-values-text',
    dialogTitle: 'Export All Contacts (CSV)'
  });
}

export const exportService = {
  toVCard,
  toCsv,
  shareContactVCard,
  shareAllContactsVCard,
  shareAllContactsCsv
};

export default exportService;
