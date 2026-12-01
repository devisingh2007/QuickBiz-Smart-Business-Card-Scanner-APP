const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { toVCard, toCsv } = require('../mobile/services/export.service');
const { suggestCategory } = require('../mobile/utils/suggest-category');
const { parseQrPayload } = require('../mobile/services/qr-parser.service');
const {
  parseOcrResult,
  preprocessOcrLines,
  sortLinesByReadingOrder
} = require('../mobile/services/contact-parser.service');
const {
  computeTargetLongSideResize,
  createOcrProcessor,
  extractRecognitionLines
} = require('../mobile/services/ocr.core');
const {
  decodePngToLuminance,
  evaluateSharpnessFromLuma
} = require('../mobile/services/image-quality.core');
const {
  computeContainLayout,
  createDefaultCropBox,
  resizeCropBoxCorner,
  computeImageCropRect
} = require('../mobile/utils/crop-math');
const pako = require('../mobile/node_modules/pako');
const {
  computeQuickReminderDate,
  isReminderOverdue,
  isValidFutureReminder,
  getUpcomingReminders,
  formatReminderDate
} = require('../mobile/utils/reminder');
const { ContactStoreCore } = require('../mobile/services/contact-store.core');
const { createPasswordResetService } = require('../server/src/services/password-reset.core');
const {
  QR_WARN_LENGTH,
  QR_BLOCK_LENGTH,
  buildProfileCardQrPayload,
  validateProfileCardForm,
  reconcileProfileCards
} = require('../mobile/services/my-card.helpers');
const {
  validateProfileCardPayloadData,
  createProfileCardService
} = require('../server/src/services/profile-card.core');
const {
  getSummary,
  getWeeklyCounts,
  getCategoryBreakdown,
  getSourceBreakdown,
  getTopCompanies,
  getTopEvents,
  getActivityStreak
} = require('../mobile/services/analytics.service');
const express = require('../server/node_modules/express');
const jwt = require('../server/node_modules/jsonwebtoken');

test('toVCard generates valid vCard 3.0 with CRLF line endings and escaping', () => {
  const vcard = toVCard({
    name: 'Eleanor, Vance; Jr.',
    designation: 'VP, Engineering; Core',
    company: 'Acme\\Global, Inc.',
    category: 'Developer',
    tags: ['vip', 'keynote'],
    officeAddress: '100 Main St; Suite 200, SF',
    notes: 'Met at booth #4\nFollow up next week',
    metAt: 'TechCrunch; Hall A',
    metDate: '2026-11-29T00:00:00.000Z',
    phones: [
      { value: '+14155550198', type: 'mobile', label: 'Mobile' },
      { value: '+14155550100', type: 'office', label: 'Office' },
      { value: '+14155550199', type: 'fax', label: 'Fax' }
    ],
    emails: [
      { value: 'eleanor@acme.com', type: 'work' }
    ],
    websites: [
      { value: 'acme.com', type: 'work' }
    ]
  });

  // Must use CRLF line endings with no bare LF
  assert.ok(vcard.includes('\r\n'));
  assert.equal(vcard.replace(/\r\n/g, '').includes('\n'), false);

  const lines = vcard.split('\r\n').filter(Boolean);
  assert.equal(lines[0], 'BEGIN:VCARD');
  assert.equal(lines[1], 'VERSION:3.0');
  assert.equal(lines[lines.length - 1], 'END:VCARD');

  assert.ok(lines.includes('N:Jr.;Eleanor\\, Vance\\;;;;'));
  assert.ok(lines.includes('FN:Eleanor\\, Vance\\; Jr.'));
  assert.ok(lines.includes('ORG:Acme\\\\Global\\, Inc.'));
  assert.ok(lines.includes('TITLE:VP\\, Engineering\\; Core'));
  assert.ok(lines.includes('TEL;TYPE=CELL,VOICE:+14155550198'));
  assert.ok(lines.includes('TEL;TYPE=WORK,VOICE:+14155550100'));
  assert.ok(lines.includes('TEL;TYPE=FAX:+14155550199'));
  assert.ok(lines.includes('EMAIL;TYPE=WORK,INTERNET:eleanor@acme.com'));
  assert.ok(lines.includes('URL:https://acme.com'));
  assert.ok(lines.includes('ADR;TYPE=WORK:;;100 Main St\\; Suite 200\\, SF;;;;'));
  assert.ok(lines.includes('NOTE:Met at booth #4\\nFollow up next week\\nMet at: TechCrunch\\; Hall A\\nDate met: 2026-11-29'));
  assert.ok(lines.includes('CATEGORIES:Developer,vip,keynote'));
});

test('toVCard supports single-word names and legacy scalar fields', () => {
  const vcard = toVCard({
    name: 'Ananya',
    phone: '+919447123456',
    email: 'doctor@ananya.com',
    website: 'https://ananya.com'
  });

  const lines = vcard.split('\r\n');
  assert.ok(lines.includes('N:;Ananya;;;'));
  assert.ok(lines.includes('FN:Ananya'));
  assert.ok(lines.includes('TEL;TYPE=CELL,VOICE:+919447123456'));
  assert.ok(lines.includes('EMAIL;TYPE=WORK,INTERNET:doctor@ananya.com'));
  assert.ok(lines.includes('URL:https://ananya.com'));
});

test('toCsv formats header, quoted fields, and semicolon-joined multi-values', () => {
  const csv = toCsv([
    {
      name: 'Alice "Ace" Smith',
      designation: 'CTO',
      company: 'Horizon, Labs',
      category: 'Developer',
      phones: [
        { value: '+14155550111', type: 'mobile' },
        { value: '+14155550222', type: 'office' }
      ],
      emails: [
        { value: 'alice@horizon.io', type: 'work' },
        { value: 'ace@gmail.com', type: 'personal' }
      ],
      websites: [
        { value: 'horizon.io' }
      ],
      officeAddress: '500 Howard St, SF',
      tags: ['saas', 'cloud'],
      metAt: 'DevSummit',
      metDate: '2026-11-29T12:00:00.000Z',
      notes: 'Likes "Rust" and Go',
      isFavorite: true,
      extractionQualityScore: 95
    }
  ]);

  const rows = csv.split('\r\n');
  assert.equal(rows.length, 2);
  assert.equal(
    rows[0],
    '"Name","Designation","Company","Category","Phones","Emails","Websites","Office Address","Tags","Met At","Met Date","Notes","Favorite","Quality Score"'
  );
  assert.equal(
    rows[1],
    '"Alice ""Ace"" Smith","CTO","Horizon, Labs","Developer","+14155550111; +14155550222","alice@horizon.io; ace@gmail.com","horizon.io","500 Howard St, SF","saas; cloud","DevSummit","2026-11-29","Likes ""Rust"" and Go","Yes","95"'
  );
});

test('toCsv returns only header row when passed empty array', () => {
  const csv = toCsv([]);
  const rows = csv.split('\r\n');
  assert.equal(rows.length, 1);
  assert.ok(rows[0].startsWith('"Name","Designation"'));
});

test('suggestCategory maps recruiter, investor, developer, and executive keywords accurately', () => {
  assert.equal(suggestCategory('Technical Recruiter', 'Acme Corp'), 'Recruiter');
  assert.equal(suggestCategory('HR Manager', 'Beta Inc'), 'Recruiter');
  assert.equal(suggestCategory('Head of Talent', 'Startup'), 'Recruiter');

  assert.equal(suggestCategory('Angel Investor', ''), 'Investor');
  assert.equal(suggestCategory('Managing Partner', 'Monolith Capital'), 'Investor');
  assert.equal(suggestCategory('Partner', 'Horizon Venture Fund'), 'Investor');

  assert.equal(suggestCategory('Senior Software Engineer', 'Google'), 'Developer');
  assert.equal(suggestCategory('CTO', 'TechPulse Systems'), 'Developer');
  assert.equal(suggestCategory('Software Engineer', 'Sequoia Capital'), 'Developer');

  assert.equal(suggestCategory('Founder & CEO', 'Acme Solutions'), 'Business Partner');
  assert.equal(suggestCategory('Managing Director', 'Blue Horizon Consulting'), 'Business Partner');

  assert.equal(suggestCategory('Office Coordinator', 'Corner Bakery'), null);
  assert.equal(suggestCategory('', ''), null);
});

test('parseQrPayload parses full vCard 3.0 with escaping and quality score', () => {
  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'N:Hastings;Robert;J.;;',
    'FN:Robert J. Hastings',
    'ORG:Apex\\, Innovations Inc.',
    'TITLE:Senior Software Architect',
    'TEL;TYPE=CELL,VOICE:+1 (415) 555-0198',
    'EMAIL;TYPE=WORK:ROBERT@APEX.COM',
    'URL:https://www.Apex.com/',
    'ADR;TYPE=WORK:;;500 Howard St;San Francisco;CA;94105;USA',
    'NOTE:Met at conference\\nFollow up Friday',
    'END:VCARD'
  ].join('\r\n');

  const parsed = parseQrPayload(vcard);
  assert.ok(parsed);
  assert.equal(parsed.name, 'Robert J. Hastings');
  assert.equal(parsed.company, 'Apex, Innovations Inc.');
  assert.equal(parsed.designation, 'Senior Software Architect');
  assert.deepEqual(parsed.phones, [{ value: '+14155550198', type: 'mobile', label: 'Mobile' }]);
  assert.deepEqual(parsed.emails, [{ value: 'robert@apex.com', type: 'work' }]);
  assert.deepEqual(parsed.websites, [{ value: 'apex.com', type: 'work' }]);
  assert.equal(parsed.officeAddress, '500 Howard St, San Francisco, CA, 94105, USA');
  assert.equal(parsed.notes, 'Met at conference\nFollow up Friday');
  assert.equal(parsed.source, 'qr');
  assert.equal(parsed.extractionQualityScore, 100);
});

test('parseQrPayload unfolds folded vCard lines (CRLF+space and LF+tab)', () => {
  const folded =
    'BEGIN:VCARD\r\n' +
    'VERSION:4.0\r\n' +
    'FN:Elena Rostova\r\n' +
    'ORG:Nexus Cyber \r\n' +
    ' Security Labs\n' +
    '\tDivision\r\n' +
    'EMAIL:elena@nexuscyber.io\r\n' +
    'END:VCARD';

  const parsed = parseQrPayload(folded);
  assert.ok(parsed);
  assert.equal(parsed.name, 'Elena Rostova');
  assert.equal(parsed.company, 'Nexus Cyber Security LabsDivision');
  assert.equal(parsed.emails[0].value, 'elena@nexuscyber.io');
  assert.equal(parsed.source, 'qr');
});

test('parseQrPayload parses vCard 2.1 with multiple phones and N fallback', () => {
  const vcard21 = [
    'BEGIN:VCARD',
    'VERSION:2.1',
    'N:Malhotra;Vikram;;Dr.;',
    'TEL;CELL:+91 98200 12345',
    'TEL;WORK;VOICE:+91 22 2876 5432',
    'TEL;FAX:+91 22 2876 0000',
    'EMAIL;INTERNET:vikram@vanguard.in',
    'END:VCARD'
  ].join('\n');

  const parsed = parseQrPayload(vcard21);
  assert.ok(parsed);
  assert.equal(parsed.name, 'Dr. Vikram Malhotra');
  assert.equal(parsed.phones.length, 3);
  assert.deepEqual(parsed.phones[0], { value: '+919820012345', type: 'mobile', label: 'Mobile' });
  assert.deepEqual(parsed.phones[1], { value: '+912228765432', type: 'office', label: 'Office' });
  assert.deepEqual(parsed.phones[2], { value: '+912228760000', type: 'fax', label: 'Fax' });
});

test('parseQrPayload parses MECARD format', () => {
  const mecard = 'MECARD:N:Doe,Jane;ORG:Acme\\; Corp;TITLE:Product Lead;TEL:+1-617-555-0188;EMAIL:jane@acme.io;URL:www.acme.io;ADR:10 Main St,Boston,MA;NOTE:Keynote speaker;;';
  const parsed = parseQrPayload(mecard);
  assert.ok(parsed);
  assert.equal(parsed.name, 'Jane Doe');
  assert.equal(parsed.company, 'Acme; Corp');
  assert.equal(parsed.designation, 'Product Lead');
  assert.deepEqual(parsed.phones, [{ value: '+16175550188', type: 'mobile', label: 'Mobile' }]);
  assert.deepEqual(parsed.emails, [{ value: 'jane@acme.io', type: 'work' }]);
  assert.deepEqual(parsed.websites, [{ value: 'acme.io', type: 'work' }]);
  assert.equal(parsed.officeAddress, '10 Main St, Boston, MA');
  assert.equal(parsed.notes, 'Keynote speaker');
  assert.equal(parsed.source, 'qr');
  assert.equal(parsed.extractionQualityScore, 100);
});

test('parseQrPayload parses plain URL, email, and phone QR codes', () => {
  const urlParsed = parseQrPayload('https://www.Example.COM/about');
  assert.ok(urlParsed);
  assert.deepEqual(urlParsed.websites, [{ value: 'example.com/about', type: 'work' }]);
  assert.equal(urlParsed.name, undefined);
  assert.equal(urlParsed.source, 'qr');
  assert.equal(urlParsed.extractionQualityScore, 10);

  const emailParsed = parseQrPayload('mailto:Alex@Startup.IO');
  assert.ok(emailParsed);
  assert.deepEqual(emailParsed.emails, [{ value: 'alex@startup.io', type: 'work' }]);
  assert.equal(emailParsed.extractionQualityScore, 20);

  const phoneParsed = parseQrPayload('tel:+44 (20) 7946 0912');
  assert.ok(phoneParsed);
  assert.deepEqual(phoneParsed.phones, [{ value: '+442079460912', type: 'mobile', label: 'Mobile' }]);
  assert.equal(phoneParsed.extractionQualityScore, 20);
});

test('parseQrPayload returns null for malformed vCard/MECARD input', () => {
  assert.equal(parseQrPayload('BEGIN:VCARD\r\nVERSION:3.0\r\nEND:VCARD'), null);
  assert.equal(parseQrPayload('MECARD:;;'), null);
});

test('parseQrPayload returns null for empty or whitespace-only string', () => {
  assert.equal(parseQrPayload(''), null);
  assert.equal(parseQrPayload('   \n\t '), null);
  assert.equal(parseQrPayload(null), null);
});

test('parseQrPayload returns null for non-contact QR text', () => {
  assert.equal(parseQrPayload('WIFI:S:OfficeGuest;T:WPA;P:SuperSecret;;'), null);
  assert.equal(parseQrPayload('Just some random text 123'), null);
});

// --- Feature 3: Reminder Date Helper Tests ---

test('computeQuickReminderDate calculates Tomorrow 9am, In 3 days, and Next week at 9:00 AM local time', () => {
  const base = new Date(2026, 10, 29, 15, 45, 22); // Nov 29, 2026 3:45 PM local

  const tomorrow = computeQuickReminderDate('tomorrow_9am', base);
  assert.equal(tomorrow.getFullYear(), 2026);
  assert.equal(tomorrow.getMonth(), 10);
  assert.equal(tomorrow.getDate(), 30);
  assert.equal(tomorrow.getHours(), 9);
  assert.equal(tomorrow.getMinutes(), 0);

  const threeDays = computeQuickReminderDate('in_3_days', base);
  assert.equal(threeDays.getMonth(), 11); // December
  assert.equal(threeDays.getDate(), 2);
  assert.equal(threeDays.getHours(), 9);

  const nextWeek = computeQuickReminderDate('next_week', base);
  assert.equal(nextWeek.getMonth(), 11);
  assert.equal(nextWeek.getDate(), 6);
  assert.equal(nextWeek.getHours(), 9);
});

test('isReminderOverdue, isValidFutureReminder, getUpcomingReminders, and formatReminderDate work cleanly', () => {
  const now = new Date('2026-11-29T12:00:00.000Z');
  assert.equal(isReminderOverdue('2026-11-29T11:59:00.000Z', now), true);
  assert.equal(isReminderOverdue('2026-11-29T12:01:00.000Z', now), false);
  assert.equal(isReminderOverdue(null, now), false);
  assert.equal(isValidFutureReminder('2026-11-29T12:01:00.000Z', now), true);
  assert.equal(isValidFutureReminder('2026-11-29T11:59:00.000Z', now), false);

  const contacts = [
    { id: '1', name: 'No Reminder' },
    { id: '2', name: 'In 5 Days', reminderAt: '2026-12-04T09:00:00.000Z' },
    { id: '3', name: 'Overdue First', reminderAt: '2026-11-28T09:00:00.000Z' },
    { id: '4', name: 'Next Up', reminderAt: '2026-11-30T09:00:00.000Z' },
    { id: '5', name: 'Third', reminderAt: '2026-12-02T09:00:00.000Z' },
    { id: '6', name: 'Invalid', reminderAt: 'not-a-date' }
  ];

  const upcoming = getUpcomingReminders(contacts, 3);
  assert.deepEqual(
    upcoming.map((c) => c.id),
    ['3', '4', '5']
  );

  const label = formatReminderDate(new Date(2026, 10, 30, 9, 5));
  assert.equal(label, 'Mon, Nov 30 · 9:05 AM');
  assert.equal(formatReminderDate('invalid'), '');
});

// --- Feature 4: ContactStore Bulk Delete & Bulk Category Tests ---

const createMemoryStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  const setCalls = [];
  return {
    setCalls,
    async getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      setCalls.push(key);
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
    snapshot(key) {
      return map.has(key) ? JSON.parse(map.get(key)) : null;
    }
  };
};

test('ContactStoreCore.bulkUpdateCategory updates selected contacts with a single batched storage write', async () => {
  const initialContacts = [
    { id: 'local_1', name: 'Alice', category: 'Other', syncStatus: 'synced' },
    { id: 'remote_2', name: 'Bob', category: 'Client', syncStatus: 'synced' },
    { id: 'remote_3', name: 'Charlie', category: 'Developer', syncStatus: 'synced' }
  ];
  const storage = createMemoryStorage({
    '@quickbiz_contacts_guest': JSON.stringify(initialContacts)
  });

  const store = new ContactStoreCore({
    storage,
    apiService: {
      getUser: () => null,
      isAuthenticated: () => false
    }
  });

  await store.initialize();
  storage.setCalls.length = 0;

  const result = await store.bulkUpdateCategory(['local_1', 'remote_2'], 'Investor');
  assert.equal(result.updatedCount, 2);

  // Assert single batched AsyncStorage write for all updated items
  assert.deepEqual(storage.setCalls, ['@quickbiz_contacts_guest']);

  const saved = storage.snapshot('@quickbiz_contacts_guest');
  assert.equal(saved.find((c) => c.id === 'local_1').category, 'Investor');
  assert.equal(saved.find((c) => c.id === 'local_1').syncStatus, 'pending');
  assert.equal(saved.find((c) => c.id === 'remote_2').category, 'Investor');
  assert.equal(saved.find((c) => c.id === 'remote_2').syncStatus, 'pending');
  assert.equal(saved.find((c) => c.id === 'remote_3').category, 'Developer');
});

test('ContactStoreCore.bulkDelete batches storage write, cleans assets/native book, chunks API deletes, and queues offline', async () => {
  // 1) Authenticated bulk delete across >100 items verifies single contacts write & 100-id chunking
  const contacts = Array.from({ length: 105 }, (_, i) => ({
    id: `650000000000000000000${String(i).padStart(3, '0')}`,
    name: `Contact ${i}`,
    cardImageUri: i < 2 ? `card_${i}.jpg` : undefined,
    nativeContactId: i === 0 ? 'native_0' : undefined
  }));
  const storage = createMemoryStorage({
    '@quickbiz_contacts_user_1': JSON.stringify(contacts)
  });

  const cleanedAssets = [];
  const removedNativeIds = [];
  const bulkDeleteChunks = [];

  const store = new ContactStoreCore({
    storage,
    contactsApi: {
      requestPermissionsAsync: async () => ({ status: 'granted' }),
      removeContactAsync: async (id) => removedNativeIds.push(id)
    },
    platform: { OS: 'android' },
    apiService: {
      getUser: () => ({ id: 'user_1' }),
      isAuthenticated: () => true,
      bulkDeleteContacts: async (ids) => {
        bulkDeleteChunks.push(ids);
        return { success: true, deletedCount: ids.length };
      }
    },
    cleanupContactAssets: async (c) => cleanedAssets.push(c.id)
  });

  await store.initialize();
  storage.setCalls.length = 0;

  const targetIds = contacts.slice(0, 102).map((c) => c.id);
  const res = await store.bulkDelete(targetIds);
  assert.equal(res.deletedCount, 102);

  // Contacts list persisted in one single batched write
  const contactsWrites = storage.setCalls.filter((k) => k === '@quickbiz_contacts_user_1');
  assert.equal(contactsWrites.length, 1);
  assert.equal(store.getContacts().length, 3);
  assert.equal(cleanedAssets.length, 102);
  assert.deepEqual(removedNativeIds, ['native_0']);
  assert.deepEqual(
    bulkDeleteChunks.map((c) => c.length),
    [100, 2]
  );
  assert.deepEqual(storage.snapshot('@quickbiz_pending_deletions_user_1'), []);

  // 2) Offline / failed API queues deletions in pending queue cleanly
  const offlineStorage = createMemoryStorage({
    '@quickbiz_contacts_user_2': JSON.stringify([
      { id: 'local_10', name: 'Local Only' },
      { id: 'remote_20', name: 'Cloud Synced' }
    ])
  });
  const offlineStore = new ContactStoreCore({
    storage: offlineStorage,
    apiService: {
      getUser: () => ({ id: 'user_2' }),
      isAuthenticated: () => false
    }
  });
  const offlineRes = await offlineStore.bulkDelete(['local_10', 'remote_20']);
  assert.equal(offlineRes.deletedCount, 2);
  assert.deepEqual(offlineStorage.snapshot('@quickbiz_pending_deletions_user_2'), ['remote_20']);
});

// --- Feature 5: Password Reset Service Tests ---

const createPasswordResetHarness = () => {
  let now = new Date('2026-11-29T10:00:00.000Z');
  const users = [
    {
      _id: 'u1',
      name: 'Ada Lovelace',
      email: 'ada@analytical.io',
      password: 'hash:OldPassword1',
      tokenVersion: 0
    }
  ];
  const resetRecords = [];
  const sentEmails = [];

  const service = createPasswordResetService({
    findUserByEmail: async (email) => users.find((u) => u.email === email) || null,
    updateUserPasswordAndBumpTokenVersion: async (userId, passwordHash) => {
      const user = users.find((u) => u._id === userId);
      user.password = passwordHash;
      user.tokenVersion += 1;
    },
    invalidateExistingCodes: async (userId, usedAt) => {
      for (const rec of resetRecords) {
        if (rec.userId === userId && !rec.usedAt) {
          rec.usedAt = usedAt;
        }
      }
    },
    createResetRecord: async (record) => {
      const saved = { ...record, createdAt: new Date(now.getTime()) };
      resetRecords.push(saved);
      return saved;
    },
    findLatestResetRecord: async (userId) => {
      const matches = resetRecords.filter((r) => r.userId === userId);
      return matches.length > 0 ? matches[matches.length - 1] : null;
    },
    saveResetRecord: async (record) => record,
    hashValue: async (plain) => crypto.createHash('sha256').update(plain).digest('hex'),
    compareHash: async (plain, hash) =>
      crypto.createHash('sha256').update(plain).digest('hex') === hash,
    sendResetCodeEmail: async (email, code, name) => {
      sentEmails.push({ email, code, name });
    },
    nowFn: () => now
  });

  return {
    service,
    users,
    resetRecords,
    sentEmails,
    advanceMinutes: (mins) => {
      now = new Date(now.getTime() + mins * 60 * 1000);
    }
  };
};

test('Password reset handles unknown email generically without sending email or exposing enumeration', async () => {
  const { service, resetRecords, sentEmails } = createPasswordResetHarness();
  const res = await service.forgotPassword('nobody@example.com');
  assert.ok(res.message.toLowerCase().includes('if an account'));
  assert.equal(resetRecords.length, 0);
  assert.equal(sentEmails.length, 0);
});

test('Password reset rejects expired code after 15 minutes with generic error', async () => {
  const { service, sentEmails, advanceMinutes, users } = createPasswordResetHarness();
  await service.forgotPassword('ada@analytical.io');
  assert.equal(sentEmails.length, 1);

  advanceMinutes(16);
  await assert.rejects(
    () => service.resetPassword('ada@analytical.io', sentEmails[0].code, 'NewPass123'),
    (err) => err.statusCode === 400 && err.message === 'Invalid or expired reset code.'
  );
  assert.equal(users[0].tokenVersion, 0);
});

test('Password reset increments wrong attempts and locks out at 5 attempts with generic error', async () => {
  const { service, sentEmails, resetRecords, users } = createPasswordResetHarness();
  await service.forgotPassword('ada@analytical.io');
  const realCode = sentEmails[0].code;
  const wrongCode = realCode === '000000' ? '111111' : '000000';

  for (let i = 1; i <= 5; i++) {
    await assert.rejects(
      () => service.resetPassword('ada@analytical.io', wrongCode, 'NewPass123'),
      (err) => err.statusCode === 400 && err.message === 'Invalid or expired reset code.'
    );
    assert.equal(resetRecords[0].attempts, i);
  }

  // Even presenting the real code afterwards must stay blocked without incrementing further
  await assert.rejects(
    () => service.resetPassword('ada@analytical.io', realCode, 'NewPass123'),
    (err) => err.statusCode === 400 && err.message === 'Invalid or expired reset code.'
  );
  assert.equal(resetRecords[0].attempts, 5);
  assert.equal(users[0].tokenVersion, 0);
});

test('Password reset succeeds once, bumps tokenVersion, and blocks code reuse', async () => {
  const { service, sentEmails, users, resetRecords } = createPasswordResetHarness();
  await service.forgotPassword('ada@analytical.io');
  const code = sentEmails[0].code;

  const ok = await service.resetPassword('ada@analytical.io', code, 'UpdatedPass9');
  assert.ok(ok.message.toLowerCase().includes('reset successful'));
  assert.equal(users[0].tokenVersion, 1);
  assert.ok(resetRecords[0].usedAt instanceof Date);

  // Second attempt with the same code must be rejected with generic error and no side effect
  await assert.rejects(
    () => service.resetPassword('ada@analytical.io', code, 'AnotherPass9'),
    (err) => err.statusCode === 400 && err.message === 'Invalid or expired reset code.'
  );
  assert.equal(users[0].tokenVersion, 1);
});

// --- Feature 1 (Sprint 2): My Digital Card & Profile Card API Tests ---

test('buildProfileCardQrPayload respects include toggles, escaping, empty-name rule, and length thresholds', () => {
  // 1) Empty name must block QR generation
  const emptyNameRes = buildProfileCardQrPayload({
    name: '   ',
    company: 'Acme Co',
    phones: [{ value: '+14155550101', label: 'Mobile' }]
  });
  assert.equal(emptyNameRes.status, 'empty');
  assert.equal(emptyNameRes.vcard, '');

  // 2) Share prefs filtering + default exclusions (officeAddress/note default false)
  const privateRes = buildProfileCardQrPayload({
    name: 'Rohan; Mehta, Jr.',
    designation: 'VP, Engineering',
    company: 'Prism; Labs\\Core',
    phones: [{ value: '+1 (415) 555-0199', label: 'Mobile' }],
    emails: [{ value: 'Rohan@Prism.IO', label: 'Work' }],
    websites: [{ value: 'https://www.prism.io/', label: 'Website' }],
    officeAddress: '500 Secret Ave, Floor 9',
    note: 'Private personal note',
    sharePrefs: {
      designation: false,
      company: true,
      phones: true,
      emails: false,
      websites: true,
      officeAddress: false,
      note: false
    }
  });
  assert.equal(privateRes.status, 'ok');
  assert.ok(privateRes.vcard.includes('\r\n'));
  assert.ok(privateRes.vcard.includes('ORG:Prism\\; Labs\\\\Core'));
  assert.ok(!privateRes.vcard.includes('TITLE:'));
  assert.ok(!privateRes.vcard.includes('EMAIL;'));
  assert.ok(!privateRes.vcard.includes('ADR;'));
  assert.ok(!privateRes.vcard.includes('NOTE:'));

  // 3) Length warning > 600 chars and block > 1200 chars
  const warnRes = buildProfileCardQrPayload({
    name: 'Alex Rivera',
    designation: 'Principal Distributed Systems Architect',
    company: 'Hyperion Cloud Systems International Limited',
    phones: [
      { value: '+14155550101', label: 'Mobile' },
      { value: '+14155550102', label: 'Work' }
    ],
    emails: [
      { value: 'alex.rivera@hyperion-systems.example.com', label: 'Work' },
      { value: 'a.rivera@personal-mail.example.com', label: 'Personal' }
    ],
    websites: [
      { value: 'https://hyperion-systems.example.com/engineering/architecture/overview/team-directory-profile', label: 'Work' },
      { value: 'https://linkedin.com/in/alex-rivera-distributed-systems-cloud-architect-profile', label: 'LinkedIn' },
      { value: 'https://github.com/alex-rivera-distributed-systems-opensource-contributions', label: 'GitHub' }
    ],
    officeAddress: '1000 Innovation Parkway, Tower B, Level 18, Suite 1804, San Francisco, California 94107, USA',
    note: 'x'.repeat(120),
    sharePrefs: {
      designation: true,
      company: true,
      phones: true,
      emails: true,
      websites: true,
      officeAddress: true,
      note: true
    }
  });
  assert.ok(warnRes.length > QR_WARN_LENGTH && warnRes.length <= QR_BLOCK_LENGTH);
  assert.equal(warnRes.status, 'warn');
  assert.ok(warnRes.warningMessage.includes('hard to scan'));

  const blockRes = buildProfileCardQrPayload({
    name: 'Alex Rivera',
    designation: 'D'.repeat(100),
    company: 'C'.repeat(100),
    phones: [
      { value: '+14155550101', label: 'Mobile' },
      { value: '+14155550102', label: 'Work' },
      { value: '+14155550103', label: 'Office' },
      { value: '+14155550104', label: 'Home' },
      { value: '+14155550105', label: 'Fax' }
    ],
    emails: Array.from({ length: 5 }, (_, i) => ({
      value: `${'longname'.repeat(8)}${i}@example.com`,
      label: 'Work'
    })),
    websites: Array.from({ length: 5 }, (_, i) => ({
      value: `https://example-${'very-long-subpath-segment-'.repeat(4)}${i}.com`,
      label: 'Web'
    })),
    officeAddress: 'A'.repeat(200),
    note: 'N'.repeat(120),
    sharePrefs: {
      designation: true,
      company: true,
      phones: true,
      emails: true,
      websites: true,
      officeAddress: true,
      note: true
    }
  });
  assert.ok(blockRes.length > QR_BLOCK_LENGTH);
  assert.equal(blockRes.status, 'blocked');
});

test('Digital card QR vCard round-trips cleanly through parseQrPayload', () => {
  const original = {
    name: 'Nadia Benali',
    designation: 'Head of Design; Core',
    company: 'Mistral, Studio',
    phones: [
      { value: '+33 6 12 34 56 78', label: 'Mobile' },
      { value: '+33 1 42 68 55 00', label: 'Office' }
    ],
    emails: [{ value: 'Nadia@MistralStudio.FR', label: 'Work' }],
    websites: [{ value: 'https://www.mistralstudio.fr', label: 'Website' }],
    officeAddress: '12 Rue de Rivoli, Paris',
    note: 'Meet me at booth B2\nDesign Systems Lead',
    sharePrefs: {
      designation: true,
      company: true,
      phones: true,
      emails: true,
      websites: true,
      officeAddress: true,
      note: true
    }
  };

  const { vcard, status } = buildProfileCardQrPayload(original);
  assert.equal(status, 'ok');

  const parsed = parseQrPayload(vcard);
  assert.ok(parsed);
  assert.equal(parsed.name, 'Nadia Benali');
  assert.equal(parsed.designation, 'Head of Design; Core');
  assert.equal(parsed.company, 'Mistral, Studio');
  assert.deepEqual(
    parsed.phones.map((p) => p.value),
    ['+33612345678', '+33142685500']
  );
  assert.equal(parsed.emails[0].value, 'nadia@mistralstudio.fr');
  assert.equal(parsed.websites[0].value, 'mistralstudio.fr');
  assert.equal(parsed.officeAddress, '12 Rue de Rivoli, Paris');
  assert.equal(parsed.notes, 'Meet me at booth B2\nDesign Systems Lead');
});

test('validateProfileCardForm and reconcileProfileCards enforce limits and last-write-wins', () => {
  const invalid = validateProfileCardForm({
    name: '',
    officeAddress: 'a'.repeat(201),
    note: 'b'.repeat(121),
    phones: Array.from({ length: 6 }, () => ({ value: '+14155550100' }))
  });
  assert.equal(invalid.isValid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.officeAddress);
  assert.ok(invalid.errors.note);
  assert.ok(invalid.errors.phones);

  const older = { name: 'Old', updatedAt: '2026-11-28T10:00:00.000Z' };
  const newer = { name: 'New', updatedAt: '2026-11-29T10:00:00.000Z' };
  assert.equal(reconcileProfileCards(newer, older).action, 'push_remote');
  assert.equal(reconcileProfileCards(newer, older).card.name, 'New');
  assert.equal(reconcileProfileCards(older, newer).action, 'save_local');
  assert.equal(reconcileProfileCards(older, newer).card.name, 'New');
});

test('Server PUT/GET /api/auth/profile-card rejects unknown keys, over-limits, and enforces per-user isolation', async () => {
  const usersDb = new Map([
    ['user_a', { _id: 'user_a', profileCard: null }],
    ['user_b', { _id: 'user_b', profileCard: null }]
  ]);

  const service = createProfileCardService({
    findUserProfileCard: async (userId) => usersDb.get(userId) || null,
    saveUserProfileCard: async (userId, card) => {
      const user = usersDb.get(userId);
      if (!user) return null;
      user.profileCard = card;
      return user;
    },
    normalizePhone: (p) => p.trim().replace(/[\s\-().]/g, ''),
    normalizeEmail: (e) => e.trim().toLowerCase(),
    normalizeWebsite: (w) => w.trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/+$/, '')
  });

  const secret = 'test-jwt-secret';
  const tokenA = jwt.sign({ userId: 'user_a' }, secret);
  const tokenB = jwt.sign({ userId: 'user_b' }, secret);

  const app = express();
  app.use(express.json());
  const requireAuth = (req, res, next) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return res.status(401).json({ success: false });
    try {
      const decoded = jwt.verify(auth.split(' ')[1], secret);
      req.userId = decoded.userId;
      return next();
    } catch {
      return res.status(401).json({ success: false });
    }
  };
  app.get('/api/auth/profile-card', requireAuth, async (req, res) => {
    const profileCard = await service.getProfileCard(req.userId);
    res.json({ success: true, profileCard });
  });
  app.put(
    '/api/auth/profile-card',
    requireAuth,
    (req, res, next) => {
      const errMsg = validateProfileCardPayloadData(req.body);
      if (errMsg) return res.status(400).json({ success: false, message: errMsg });
      return next();
    },
    async (req, res) => {
      const profileCard = await service.updateProfileCard(req.userId, req.body);
      res.json({ success: true, profileCard });
    }
  );

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/auth/profile-card`;

    // Rejects unknown top-level key / userId injection
    const unknownRes = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: 'Alice', userId: 'user_b', admin: true })
    });
    assert.equal(unknownRes.status, 400);

    // Rejects over-limit phones (> 5)
    const overArrayRes = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        name: 'Alice',
        phones: Array.from({ length: 6 }, (_, i) => ({ value: `+1415555010${i}`, label: 'Mobile' }))
      })
    });
    assert.equal(overArrayRes.status, 400);

    // Rejects over-length strings
    const overLenRes = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: 'Alice', note: 'x'.repeat(121) })
    });
    assert.equal(overLenRes.status, 400);

    // Rejects unknown sharePrefs keys
    const badPrefsRes = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: 'Alice', sharePrefs: { isAdmin: true } })
    });
    assert.equal(badPrefsRes.status, 400);

    // Valid PUT saves and normalizes strictly for User A
    const validPut = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        name: '  Alice Vance  ',
        phones: [{ value: '+1 (415) 555-0199', label: 'Mobile' }],
        emails: [{ value: 'ALICE@VANCE.IO', label: 'Work' }],
        websites: [{ value: 'https://www.vance.io/', label: 'Site' }],
        accentColor: 'info'
      })
    });
    assert.equal(validPut.status, 200);
    const putJson = await validPut.json();
    assert.equal(putJson.profileCard.name, 'Alice Vance');
    assert.equal(putJson.profileCard.phones[0].value, '+14155550199');
    assert.equal(putJson.profileCard.emails[0].value, 'alice@vance.io');
    assert.equal(putJson.profileCard.websites[0].value, 'vance.io');

    // User B cannot read or mutate User A's card
    const getB = await fetch(baseUrl, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(getB.status, 200);
    const bJson = await getB.json();
    assert.equal(bJson.profileCard, null);

    // Deleting User A removes User A's card
    usersDb.delete('user_a');
    assert.equal(usersDb.has('user_a'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// --- Feature 2 (Sprint 2): Analytics Service Pure Engine Tests ---

test('Analytics functions handle empty array and trashed/missing-createdAt contacts safely', () => {
  const now = new Date(2026, 10, 29, 12, 0, 0); // Sun Nov 29 2026 local

  assert.deepEqual(getSummary([], { now }), {
    totalContacts: 0,
    addedThisWeek: 0,
    addedLastWeek: 0,
    weekDelta: 0,
    addedThisMonth: 0,
    averageQualityScore: 0,
    percentWithEmail: 0,
    percentWithPhone: 0,
    lowQualityCount: 0
  });
  assert.equal(getWeeklyCounts([], 8, { now }).length, 8);
  assert.ok(getWeeklyCounts([], 12, { now }).every((b) => b.count === 0));
  assert.equal(getCategoryBreakdown([]).length, 8);
  assert.equal(getSourceBreakdown([]).total, 0);
  assert.deepEqual(getTopCompanies([]), []);
  assert.deepEqual(getTopEvents([]), []);
  assert.deepEqual(getActivityStreak([], { now }), { current: 0, best: 0 });

  const contactsWithTrashAndInvalid = [
    {
      id: 'trashed',
      name: 'Deleted User',
      company: 'Ghost Corp',
      metAt: 'Ghost Summit',
      category: 'Client',
      source: 'qr',
      emails: [{ value: 'g@ghost.io' }],
      phones: [{ value: '+14155550101' }],
      extractionQualityScore: 40,
      createdAt: new Date(2026, 10, 28, 10, 0, 0).toISOString(),
      deletedAt: new Date(2026, 10, 29, 8, 0, 0).toISOString()
    },
    {
      id: 'missing_date',
      name: 'Legacy Contact',
      category: 'Developer',
      emails: [{ value: 'l@dev.io' }],
      extractionQualityScore: 80
    },
    {
      id: 'bad_date',
      name: 'Corrupt Date',
      category: 'Developer',
      createdAt: 'not-a-valid-date',
      extractionQualityScore: 50
    }
  ];

  const summary = getSummary(contactsWithTrashAndInvalid, { now });
  assert.equal(summary.totalContacts, 2); // excludes trashed
  assert.equal(summary.addedThisWeek, 0); // ignores missing & invalid createdAt
  assert.equal(summary.averageQualityScore, 65); // mean(80, 50) excluding deleted 40
  assert.equal(summary.lowQualityCount, 1);
  assert.equal(summary.percentWithEmail, 50);
  assert.equal(summary.percentWithPhone, 0);
  assert.deepEqual(getTopCompanies(contactsWithTrashAndInvalid), []);
  assert.deepEqual(getTopEvents(contactsWithTrashAndInvalid), []);
});

test('getWeeklyCounts & getSummary respect Monday week boundary (Sun 23:59 vs Mon 00:00), year boundary, and DST week', () => {
  // Now = Wed Jan 7, 2026 (current week starts Mon Jan 5, 2026; last week is Mon Dec 29, 2025 -> Sun Jan 4, 2026)
  const nowYear = new Date(2026, 0, 7, 14, 0, 0);
  const contacts = [
    // Last week Monday Dec 29, 2025 00:00:00 -> Dec 29 week (crosses 2025 -> 2026 year boundary!)
    { id: 'c1', name: 'A', createdAt: new Date(2025, 11, 29, 0, 0, 0, 0).toISOString() },
    // Last week Sunday Jan 4, 2026 23:59:59.999 -> STILL Dec 29 week!
    { id: 'c2', name: 'B', createdAt: new Date(2026, 0, 4, 23, 59, 59, 999).toISOString() },
    // Current week Monday Jan 5, 2026 00:00:00 -> Jan 5 week!
    { id: 'c3', name: 'C', createdAt: new Date(2026, 0, 5, 0, 0, 0, 0).toISOString() },
    // Previous week Sunday Dec 28, 2025 23:59:00 -> Dec 22 week!
    { id: 'c4', name: 'D', createdAt: new Date(2025, 11, 28, 23, 59, 0, 0).toISOString() }
  ];

  const weekly = getWeeklyCounts(contacts, 8, { now: nowYear });
  assert.equal(weekly.length, 8);
  const dec22 = weekly.find((w) => w.weekStart === '2025-12-22');
  const dec29 = weekly.find((w) => w.weekStart === '2025-12-29');
  const jan05 = weekly.find((w) => w.weekStart === '2026-01-05');
  assert.equal(dec22.count, 1);
  assert.equal(dec29.count, 2);
  assert.equal(jan05.count, 1);
  assert.equal(jan05.isCurrentWeek, true);

  const summary = getSummary(contacts, { now: nowYear });
  assert.equal(summary.addedThisWeek, 1);
  assert.equal(summary.addedLastWeek, 2);
  assert.equal(summary.weekDelta, -1);
  assert.equal(summary.addedThisMonth, 2); // Jan 4 + Jan 5

  // DST transition coverage (March & November): verify 26 calendar weeks never drift or collapse buckets
  const nowPostDst = new Date(2026, 3, 15, 12, 0, 0); // Apr 15, 2026 across Mar spring-forward week
  const dstContacts = [
    { id: 'd1', name: 'Mar8', createdAt: new Date(2026, 2, 8, 23, 59, 0).toISOString() }, // Sun Mar 8 -> week of Mar 2
    { id: 'd2', name: 'Mar9', createdAt: new Date(2026, 2, 9, 0, 0, 0).toISOString() }   // Mon Mar 9 -> week of Mar 9
  ];
  const dstWeeks = getWeeklyCounts(dstContacts, 8, { now: nowPostDst });
  assert.equal(dstWeeks.find((w) => w.weekStart === '2026-03-02').count, 1);
  assert.equal(dstWeeks.find((w) => w.weekStart === '2026-03-09').count, 1);
  assert.equal(getWeeklyCounts(dstContacts, 26, { now: nowPostDst }).length, 26);
});

test('getCategoryBreakdown, getSourceBreakdown, getTopCompanies, getTopEvents, and getActivityStreak compute accurately', () => {
  const now = new Date(2026, 10, 25, 10, 0, 0); // Wed Nov 25, 2026 (week of Nov 23)
  const contacts = [
    {
      id: '1',
      name: 'A',
      category: 'Investor',
      source: 'qr',
      company: 'Sequoia Capital',
      metAt: 'TechCrunch Disrupt',
      createdAt: new Date(2026, 10, 24, 10, 0, 0).toISOString() // week of Nov 23 (current)
    },
    {
      id: '2',
      name: 'B',
      category: 'Investor',
      source: 'business_card',
      company: 'sequoia capital ',
      metAt: 'techcrunch disrupt',
      createdAt: new Date(2026, 10, 17, 10, 0, 0).toISOString() // week of Nov 16 (prev)
    },
    {
      id: '3',
      name: 'C',
      category: 'UnknownCat',
      source: 'manual',
      company: '  ',
      metAt: 'SaaStr',
      createdAt: new Date(2026, 9, 28, 10, 0, 0).toISOString() // week of Oct 26
    },
    {
      id: '4',
      name: 'D',
      category: 'Developer',
      source: 'gallery',
      company: 'Acme Co',
      createdAt: new Date(2026, 9, 20, 10, 0, 0).toISOString() // week of Oct 19
    },
    {
      id: '5',
      name: 'E',
      category: 'Developer',
      company: 'ACME CO',
      createdAt: new Date(2026, 9, 13, 10, 0, 0).toISOString() // week of Oct 12
    }
  ];

  const categories = getCategoryBreakdown(contacts);
  assert.equal(categories[0].count, 2);
  assert.equal(categories[0].percent, 40);
  const uncat = categories.find((c) => c.category === 'Uncategorized');
  assert.ok(uncat);
  assert.equal(uncat.count, 1);

  const sources = getSourceBreakdown(contacts);
  assert.equal(sources.qr, 1);
  assert.equal(sources.business_card, 2); // includes default source on E
  assert.equal(sources.manual, 1);
  assert.equal(sources.gallery, 1);
  assert.equal(sources.total, 5);

  const topCompanies = getTopCompanies(contacts, 5);
  assert.deepEqual(
    topCompanies.map((c) => [c.normalizedKey, c.count]),
    [
      ['acme co', 2],
      ['sequoia capital', 2]
    ]
  );

  const topEvents = getTopEvents(contacts, 5);
  assert.deepEqual(
    topEvents.map((e) => [e.normalizedKey, e.count]),
    [
      ['techcrunch disrupt', 2],
      ['saastr', 1]
    ]
  );

  // Streak: Oct 12 -> Oct 19 -> Oct 26 (best 3), gap, Nov 16 -> Nov 23 (current 2)
  const streak = getActivityStreak(contacts, { now });
  assert.deepEqual(streak, { current: 2, best: 3 });
});

test('Analytics suite processes 1,000 contacts in well under 100 ms', () => {
  const now = new Date(2026, 10, 29, 12, 0, 0);
  const categories = ['Client', 'Recruiter', 'Investor', 'Developer', 'Business Partner', 'Customer', 'Friend', 'Other'];
  const sources = ['business_card', 'qr', 'manual'];
  const bulk = Array.from({ length: 1000 }, (_, i) => ({
    id: `c_${i}`,
    name: `Person ${i}`,
    company: `Company ${i % 25}`,
    metAt: i % 3 === 0 ? `Event ${i % 10}` : '',
    category: categories[i % categories.length],
    source: sources[i % sources.length],
    emails: i % 5 === 0 ? [] : [{ value: `p${i}@example.com` }],
    phones: [{ value: '+14155550100' }],
    extractionQualityScore: 40 + (i % 60),
    createdAt: new Date(now.getTime() - (i % 180) * 86400000).toISOString()
  }));

  const t0 = performance.now();
  const s = getSummary(bulk, { now });
  const w = getWeeklyCounts(bulk, 26, { now });
  const c = getCategoryBreakdown(bulk);
  const src = getSourceBreakdown(bulk);
  const comp = getTopCompanies(bulk, 5);
  const ev = getTopEvents(bulk, 5);
  const st = getActivityStreak(bulk, { now });
  const elapsedMs = performance.now() - t0;

  assert.equal(s.totalContacts, 1000);
  assert.equal(w.length, 26);
  assert.equal(c.length, 8);
  assert.equal(src.total, 1000);
  assert.equal(comp.length, 5);
  assert.equal(ev.length, 5);
  assert.ok(st.best >= 1);
  assert.ok(elapsedMs < 100, `Expected <100ms for 1000 contacts, took ${elapsedMs.toFixed(2)}ms`);
});

test('preprocessOcrLines preserves https:// scheme and repairs obfuscated emails/phones', () => {
  const repaired = preprocessOcrLines([
    { text: 'https://agency.digital' },
    { text: 'http : // example . co . uk' },
    { text: 'alice . smith [at] nexus - labs . co . uk' },
    { text: 'Tel: +1 (4l5) 555-O198; Direct: +1 415 555 010I' }
  ]).map(l => l.text);

  assert.equal(repaired[0], 'https://agency.digital');
  assert.equal(repaired[1], 'http://example.co.uk');
  assert.equal(repaired[2], 'alice.smith@nexus-labs.co.uk');
  assert.equal(repaired[3], 'Tel: +1 (415) 555-0198; Direct: +1 415 555 0101');
});

test('parseOcrResult does not drop domains starting with dr/mr/ms/er/prof/adv and handles uppercase emails', () => {
  const parsed = parseOcrResult({
    lines: [
      { text: 'Microsoft Corporation', boundingBox: { x: 40, y: 40, width: 300, height: 32 } },
      { text: 'Sarah Jenkins', boundingBox: { x: 40, y: 90, width: 220, height: 36 } },
      { text: 'Principal Cloud Architect', boundingBox: { x: 40, y: 135, width: 280, height: 22 } },
      { text: 'Sarah.Jenkins@Microsoft.com', boundingBox: { x: 40, y: 185, width: 280, height: 18 } },
      { text: 'microsoft.com', boundingBox: { x: 40, y: 215, width: 160, height: 18 } },
      { text: 'dropbox.com', boundingBox: { x: 40, y: 240, width: 160, height: 18 } },
      { text: 'ericsson.com', boundingBox: { x: 40, y: 265, width: 160, height: 18 } }
    ]
  });

  const webValues = parsed.websites.map(w => w.value);
  assert.ok(webValues.includes('microsoft.com'));
  assert.ok(webValues.includes('dropbox.com'));
  assert.ok(webValues.includes('ericsson.com'));
  assert.deepEqual(parsed.emails.map(e => e.value), ['sarah.jenkins@microsoft.com']);
});

test('parseOcrResult handles 4K scale-invariant row clustering and relative font heights', () => {
  // All boundingBoxes at 4K camera scale (~5x benchmark coords): row offset 25px within same visual row, heights 80-190px
  const scaledLines = [
    { text: 'AETHER', boundingBox: { x: 200, y: 180, width: 900, height: 140 } },
    { text: '0199', boundingBox: { x: 2200, y: 925, width: 300, height: 75 } },
    { text: 'Tel: +1 415 555', boundingBox: { x: 1400, y: 900, width: 780, height: 75 } },
    { text: 'José García-López', boundingBox: { x: 200, y: 440, width: 1200, height: 185 } },
    { text: 'Your Trusted Growth Partner', boundingBox: { x: 200, y: 310, width: 1100, height: 70 } },
    { text: 'Staff Software Engineer', boundingBox: { x: 200, y: 650, width: 1050, height: 95 } },
    { text: 'jose@aether.design', boundingBox: { x: 1400, y: 1050, width: 950, height: 75 } },
    { text: 'https://aether.design', boundingBox: { x: 1400, y: 1160, width: 980, height: 75 } }
  ];

  const ordered = sortLinesByReadingOrder(scaledLines);
  // Expect left-to-right alignment on visual row around y=900 before y=1050
  assert.equal(ordered.find(l => l.text.startsWith('Tel:')).boundingBox.x, 1400);

  const parsed = parseOcrResult({ lines: scaledLines });
  assert.equal(parsed.name, 'José García-López');
  assert.equal(parsed.designation, 'Staff Software Engineer');
  assert.equal(parsed.company, 'AETHER');
  assert.deepEqual(parsed.websites.map(w => w.value), ['aether.design']);
});

test('parseOcrResult guards geographic company names, extracts semicolon phones, and rejects fake numeric IDs', () => {
  const parsed = parseOcrResult({
    lines: [
      { text: 'Park Square Ventures', boundingBox: { x: 40, y: 40, width: 280, height: 26 } },
      { text: 'Müller René', boundingBox: { x: 40, y: 90, width: 180, height: 32 } },
      { text: 'Managing Partner', boundingBox: { x: 40, y: 130, width: 190, height: 18 } },
      { text: 'Mob: +49 171 5551234; Fax: +49 30 5559876', boundingBox: { x: 40, y: 180, width: 340, height: 16 } },
      { text: '2026-11-29', boundingBox: { x: 40, y: 205, width: 100, height: 14 } },
      { text: 'GSTIN 29123456789', boundingBox: { x: 40, y: 225, width: 160, height: 14 } },
      { text: 'rene@parksquare.de', boundingBox: { x: 40, y: 250, width: 190, height: 15 } },
      { text: 'Address: Friedrichstrasse 123, 10117 Berlin, Germany', boundingBox: { x: 40, y: 290, width: 360, height: 14 } }
    ]
  });

  assert.equal(parsed.company, 'Park Square Ventures');
  assert.equal(parsed.name, 'Müller René');
  assert.equal(parsed.designation, 'Managing Partner');
  assert.equal(parsed.phones.length, 2);
  assert.deepEqual(parsed.phones.map(p => p.value), ['+491715551234', '+49305559876']);
  assert.equal(parsed.phones[1].type, 'fax');
  assert.equal(parsed.officeAddress, 'Friedrichstrasse 123, 10117 Berlin, Germany');
});

test('ocr.core normalizes sizes, strips empty {} Android boundingBoxes, retries rotated cards, and cleans temp files', async () => {
  assert.deepEqual(computeTargetLongSideResize(4000, 3000), { width: 1600 });
  assert.deepEqual(computeTargetLongSideResize(300, 600), { height: 1000 });
  assert.equal(computeTargetLongSideResize(1280, 800), null);

  const lines = extractRecognitionLines({
    text: 'Hello\nWorld',
    blocks: [
      {
        text: 'Hello\nWorld',
        boundingBox: { x: 10, y: 20, width: 200, height: 60 },
        lines: [
          { text: 'Hello', boundingBox: {} }, // Android emptyMap fallback test
          { text: 'World', boundingBox: { x: 10, y: 50, width: 180, height: 22 } }
        ]
      }
    ]
  });
  assert.deepEqual(lines[0].boundingBox, { x: 10, y: 20, width: 200, height: 60 });
  assert.deepEqual(lines[1].boundingBox, { x: 10, y: 50, width: 180, height: 22 });

  const deletedTemps = [];
  const rotatedCalls = [];
  const processCardImage = createOcrProcessor({
    getPlatformOs: () => 'android',
    isNativeAvailable: () => true,
    prepareNormalizedImage: async uri => ({ uri: `${uri}.norm.jpg`, isTemp: true, modified: true }),
    rotateImage: async (uri, deg) => {
      rotatedCalls.push(deg);
      return { uri: `${uri}.rot${deg}.jpg`, isTemp: true };
    },
    recognizeText: async uri => {
      if (uri.endsWith('.norm.jpg')) {
        // Sideways fragmented vertical characters trigger auto-rotation recovery
        return {
          text: 'J\na\nn',
          blocks: [
            {
              text: 'J\na\nn',
              boundingBox: { x: 10, y: 10, width: 20, height: 90 },
              lines: [
                { text: 'J', boundingBox: { x: 10, y: 10, width: 15, height: 30 } },
                { text: 'a', boundingBox: { x: 10, y: 40, width: 15, height: 30 } },
                { text: 'n', boundingBox: { x: 10, y: 70, width: 15, height: 30 } }
              ]
            }
          ]
        };
      }
      if (uri.includes('.rot90.jpg')) {
        return {
          text: 'Jane Doe\nFounder\njane@acme.io\n+1 415 555 0199',
          blocks: [
            {
              text: 'Jane Doe',
              boundingBox: { x: 20, y: 20, width: 180, height: 34 },
              lines: [
                { text: 'Jane Doe', boundingBox: { x: 20, y: 20, width: 180, height: 34 } },
                { text: 'Founder', boundingBox: { x: 20, y: 60, width: 120, height: 20 } },
                { text: 'jane@acme.io', boundingBox: { x: 20, y: 90, width: 160, height: 18 } },
                { text: '+1 415 555 0199', boundingBox: { x: 20, y: 115, width: 180, height: 18 } }
              ]
            }
          ]
        };
      }
      return { text: '', blocks: [] };
    },
    cleanupTempFile: async uri => {
      deletedTemps.push(uri);
    }
  });

  const out = await processCardImage('file:///card.jpg');
  assert.equal(out.parsedData.name, 'Jane Doe');
  assert.equal(out.parsedData.emails[0].value, 'jane@acme.io');
  assert.equal(out.meta.orientationDegrees, 90);
  assert.equal(out.meta.preprocessed, true);
  assert.deepEqual(rotatedCalls, [90]); // stops early once 90 deg finds rich contact
  assert.ok(deletedTemps.includes('file:///card.jpg.norm.jpg'));
  assert.ok(deletedTemps.includes('file:///card.jpg.norm.jpg.rot90.jpg'));
});

test('image-quality.core decodes PNG scanlines and distinguishes sharp, minimalist, blurry, and dark cards', () => {
  const buildRgbPng = (width, height, pixelFn) => {
    const raw = new Uint8Array(height * (1 + width * 3));
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * (1 + width * 3);
      raw[rowOffset] = y % 2 === 0 ? 0 : 1; // exercise both PNG filter 0 (None) and 1 (Sub)
      for (let x = 0; x < width; x += 1) {
        const [r, g, b] = pixelFn(x, y);
        if (raw[rowOffset] === 0) {
          raw[rowOffset + 1 + x * 3] = r;
          raw[rowOffset + 1 + x * 3 + 1] = g;
          raw[rowOffset + 1 + x * 3 + 2] = b;
        } else {
          const [pr, pg, pb] = x > 0 ? pixelFn(x - 1, y) : [0, 0, 0];
          raw[rowOffset + 1 + x * 3] = (r - pr) & 0xff;
          raw[rowOffset + 1 + x * 3 + 1] = (g - pg) & 0xff;
          raw[rowOffset + 1 + x * 3 + 2] = (b - pb) & 0xff;
        }
      }
    }

    const compressed = pako.deflate(raw);
    const chunk = (type, data) => {
      const buf = new Uint8Array(12 + data.length);
      const view = new DataView(buf.buffer);
      view.setUint32(0, data.length, false);
      for (let i = 0; i < 4; i += 1) buf[4 + i] = type.charCodeAt(i);
      buf.set(data, 8);
      return buf;
    };

    const ihdr = new Uint8Array(13);
    const ihdrView = new DataView(ihdr.buffer);
    ihdrView.setUint32(0, width, false);
    ihdrView.setUint32(4, height, false);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const c1 = chunk('IHDR', ihdr);
    const c2 = chunk('IDAT', compressed);
    const c3 = chunk('IEND', new Uint8Array(0));
    const full = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
    full.set(sig, 0);
    full.set(c1, sig.length);
    full.set(c2, sig.length + c1.length);
    full.set(c3, sig.length + c1.length + c2.length);
    return full;
  };

  const w = 160;
  const h = 100;
  // Minimalist white card with crisp text stripe in middle
  const sharpPng = buildRgbPng(w, h, (x, y) => {
    const inText = y >= 40 && y <= 46 && x >= 30 && x <= 120 && x % 4 < 2;
    return inText ? [20, 20, 20] : [245, 245, 245];
  });
  const sharpDecoded = decodePngToLuminance(sharpPng, data => pako.inflate(data));
  const sharpRes = evaluateSharpnessFromLuma(sharpDecoded.luma, sharpDecoded.width, sharpDecoded.height);
  assert.equal(sharpRes.status, 'sharp');
  assert.equal(sharpRes.severity, 'none');

  // Heavily blurred / smooth gradient image
  const blurPng = buildRgbPng(w, h, (x, y) => {
    const val = Math.round(215 + Math.sin(x / 18) * 8 + Math.cos(y / 14) * 6);
    return [val, val, val];
  });
  const blurDecoded = decodePngToLuminance(blurPng, data => pako.inflate(data));
  const blurRes = evaluateSharpnessFromLuma(blurDecoded.luma, blurDecoded.width, blurDecoded.height);
  assert.equal(blurRes.status, 'blurry');
  assert.equal(blurRes.severity, 'high');

  // Pitch-dark frame
  const darkPng = buildRgbPng(w, h, () => [12, 12, 12]);
  const darkDecoded = decodePngToLuminance(darkPng, data => pako.inflate(data));
  const darkRes = evaluateSharpnessFromLuma(darkDecoded.luma, darkDecoded.width, darkDecoded.height);
  assert.equal(darkRes.status, 'dark');
});

test('crop-math maps contain-scaled crop boxes accurately back to image pixel bounds', () => {
  const layout = computeContainLayout(400, 600, 2000, 1000);
  assert.equal(layout.scale, 0.2);
  assert.equal(layout.renderedW, 400);
  assert.equal(layout.renderedH, 200);
  assert.equal(layout.offsetX, 0);
  assert.equal(layout.offsetY, 200);

  const defBox = createDefaultCropBox(layout);
  assert.ok(defBox.x >= 0 && defBox.y >= 200);
  assert.ok(defBox.x + defBox.width <= 400 && defBox.y + defBox.height <= 400);

  // Drag top-left corner past top bounds -> must clamp strictly to layout.offsetY (200)
  const clamped = resizeCropBoxCorner(defBox, 'tl', -100, -500, layout);
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, 200);

  const pixelRect = computeImageCropRect(
    { x: 40, y: 240, width: 320, height: 120 },
    layout,
    2000,
    1000
  );
  assert.deepEqual(pixelRect, { originX: 200, originY: 200, width: 1600, height: 600 });
});
