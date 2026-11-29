import { CATEGORIES } from '../constants/categories.js';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const SOURCE_LABELS = {
    business_card: 'Card Scan',
    qr: 'QR Scan',
    manual: 'Manual Entry',
    gallery: 'Gallery Import',
};

function parseValidDate(val) {
    if (!val) return null;
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return null;
    return d;
}

function getContactDate(contact) {
    return parseValidDate(contact?.createdAt);
}

function getNow(options) {
    const rawNow = options?.now;
    const parsed = parseValidDate(rawNow);
    return parsed || new Date();
}

function getWeekStartsOn(options) {
    const w = options?.weekStartsOn;
    return typeof w === 'number' && w >= 0 && w <= 6 ? w : 1;
}

function getLocalWeekStartDate(date, weekStartsOn = 1) {
    const day = date.getDay();
    const diff = (day - weekStartsOn + 7) % 7;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - diff, 0, 0, 0, 0);
}

function addLocalDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0);
}

function formatLocalIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatWeekLabel(date) {
    return `${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}`;
}

/**
 * Compute consecutive integer week index independent of DST hour shifts
 * by counting local calendar days since epoch / 7.
 */
function getWeekEpochIndex(weekStartDate) {
    const utcMidnightDays = Math.round(
        Date.UTC(weekStartDate.getFullYear(), weekStartDate.getMonth(), weekStartDate.getDate()) / 86400000
    );
    return Math.floor(utcMidnightDays / 7);
}

function getActiveContacts(contacts) {
    if (!Array.isArray(contacts)) return [];
    return contacts.filter((c) => c && !c.deletedAt);
}

function hasAnyPhone(contact) {
    if (Array.isArray(contact?.phones) && contact.phones.some((p) => p?.value && String(p.value).trim())) {
        return true;
    }
    return Boolean(contact?.phone && String(contact.phone).trim());
}

function hasAnyEmail(contact) {
    if (Array.isArray(contact?.emails) && contact.emails.some((e) => e?.value && String(e.value).trim())) {
        return true;
    }
    return Boolean(contact?.email && String(contact.email).trim());
}

export function getSummary(contacts, options = {}) {
    const active = getActiveContacts(contacts);
    const totalContacts = active.length;
    const now = getNow(options);
    const weekStartsOn = getWeekStartsOn(options);

    const currentWeekStart = getLocalWeekStartDate(now, weekStartsOn);
    const nextWeekStart = addLocalDays(currentWeekStart, 7);
    const lastWeekStart = addLocalDays(currentWeekStart, -7);

    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    let addedThisWeek = 0;
    let addedLastWeek = 0;
    let addedThisMonth = 0;
    let qualitySum = 0;
    let qualityCount = 0;
    let lowQualityCount = 0;
    let withEmailCount = 0;
    let withPhoneCount = 0;

    for (const contact of active) {
        const dt = getContactDate(contact);
        if (dt) {
            if (dt >= currentWeekStart && dt < nextWeekStart) {
                addedThisWeek += 1;
            } else if (dt >= lastWeekStart && dt < currentWeekStart) {
                addedLastWeek += 1;
            }
            if (dt.getFullYear() === currentYear && dt.getMonth() === currentMonth) {
                addedThisMonth += 1;
            }
        }

        if (typeof contact.extractionQualityScore === 'number' && Number.isFinite(contact.extractionQualityScore)) {
            qualitySum += contact.extractionQualityScore;
            qualityCount += 1;
            if (contact.extractionQualityScore < 60) {
                lowQualityCount += 1;
            }
        }

        if (hasAnyEmail(contact)) withEmailCount += 1;
        if (hasAnyPhone(contact)) withPhoneCount += 1;
    }

    return {
        totalContacts,
        addedThisWeek,
        addedLastWeek,
        weekDelta: addedThisWeek - addedLastWeek,
        addedThisMonth,
        averageQualityScore: qualityCount > 0 ? Math.round(qualitySum / qualityCount) : 0,
        percentWithEmail: totalContacts > 0 ? Math.round((withEmailCount / totalContacts) * 100) : 0,
        percentWithPhone: totalContacts > 0 ? Math.round((withPhoneCount / totalContacts) * 100) : 0,
        lowQualityCount,
    };
}

export function getWeeklyCounts(contacts, weeksOrOptions = 8, maybeOptions = {}) {
    const opts = typeof weeksOrOptions === 'object' && weeksOrOptions !== null ? weeksOrOptions : maybeOptions;
    const rawWeeks =
        typeof weeksOrOptions === 'number'
            ? weeksOrOptions
            : typeof opts?.weeks === 'number'
            ? opts.weeks
            : 8;
    const weeks = Math.max(1, Math.floor(rawWeeks));

    const active = getActiveContacts(contacts);
    const now = getNow(opts);
    const weekStartsOn = getWeekStartsOn(opts);
    const currentWeekStart = getLocalWeekStartDate(now, weekStartsOn);

    const countsByWeekKey = new Map();
    for (const contact of active) {
        const dt = getContactDate(contact);
        if (!dt) continue;
        const wkStart = getLocalWeekStartDate(dt, weekStartsOn);
        const key = formatLocalIsoDate(wkStart);
        countsByWeekKey.set(key, (countsByWeekKey.get(key) || 0) + 1);
    }

    const result = [];
    for (let offset = weeks - 1; offset >= 0; offset -= 1) {
        const wkStart = addLocalDays(currentWeekStart, -7 * offset);
        const wkEnd = addLocalDays(wkStart, 6);
        const key = formatLocalIsoDate(wkStart);
        result.push({
            weekStart: key,
            weekEnd: formatLocalIsoDate(wkEnd),
            label: formatWeekLabel(wkStart),
            count: countsByWeekKey.get(key) || 0,
            isCurrentWeek: offset === 0,
        });
    }
    return result;
}

export function getCategoryBreakdown(contacts) {
    const active = getActiveContacts(contacts);
    const total = active.length;
    const counts = new Map();
    for (const cat of CATEGORIES) {
        counts.set(cat, 0);
    }

    let uncategorized = 0;
    for (const contact of active) {
        const cat = typeof contact.category === 'string' ? contact.category.trim() : '';
        if (cat && counts.has(cat)) {
            counts.set(cat, counts.get(cat) + 1);
        } else {
            uncategorized += 1;
        }
    }

    const breakdown = CATEGORIES.map((cat) => {
        const count = counts.get(cat) || 0;
        return {
            category: cat,
            count,
            percent: total > 0 ? Math.round((count / total) * 100) : 0,
        };
    });

    if (uncategorized > 0) {
        breakdown.push({
            category: 'Uncategorized',
            count: uncategorized,
            percent: total > 0 ? Math.round((uncategorized / total) * 100) : 0,
        });
    }

    breakdown.sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.category.localeCompare(b.category);
    });

    return breakdown;
}

export function getSourceBreakdown(contacts) {
    const active = getActiveContacts(contacts);
    const counts = {
        business_card: 0,
        qr: 0,
        manual: 0,
        gallery: 0,
    };

    for (const contact of active) {
        const rawSource = typeof contact.source === 'string' ? contact.source.trim().toLowerCase() : '';
        if (rawSource === 'qr') {
            counts.qr += 1;
        } else if (rawSource === 'manual') {
            counts.manual += 1;
        } else if (rawSource === 'gallery' || rawSource === 'gallery_import') {
            counts.gallery += 1;
        } else {
            counts.business_card += 1;
        }
    }

    const total = active.length;
    const items = Object.entries(counts)
        .map(([source, count]) => ({
            source,
            label: SOURCE_LABELS[source] || source,
            count,
            percent: total > 0 ? Math.round((count / total) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

    return {
        ...counts,
        total,
        items,
    };
}

function getTopFieldCounts(contacts, fieldName, outputKey, limit = 5) {
    const active = getActiveContacts(contacts);
    const groups = new Map();

    for (const contact of active) {
        const raw = contact?.[fieldName];
        if (typeof raw !== 'string') continue;
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const norm = trimmed.toLowerCase();
        const existing = groups.get(norm);
        if (existing) {
            existing.count += 1;
        } else {
            groups.set(norm, { [outputKey]: trimmed, normalizedKey: norm, count: 1 });
        }
    }

    return Array.from(groups.values())
        .sort((a, b) => {
            if (b.count !== a.count) return b.count - a.count;
            return a[outputKey].localeCompare(b[outputKey]);
        })
        .slice(0, Math.max(0, limit));
}

export function getTopCompanies(contacts, limit = 5) {
    return getTopFieldCounts(contacts, 'company', 'company', limit);
}

export function getTopEvents(contacts, limit = 5) {
    return getTopFieldCounts(contacts, 'metAt', 'event', limit);
}

export function getActivityStreak(contacts, options = {}) {
    const active = getActiveContacts(contacts);
    const now = getNow(options);
    const weekStartsOn = getWeekStartsOn(options);

    const activeWeekIndices = new Set();
    for (const contact of active) {
        const dt = getContactDate(contact);
        if (!dt) continue;
        const wkStart = getLocalWeekStartDate(dt, weekStartsOn);
        activeWeekIndices.add(getWeekEpochIndex(wkStart));
    }

    if (activeWeekIndices.size === 0) {
        return { current: 0, best: 0 };
    }

    const currentWeekIdx = getWeekEpochIndex(getLocalWeekStartDate(now, weekStartsOn));

    // Current streak counts consecutive weeks backwards ending at current week (or previous week if this week has none yet)
    let cursor = activeWeekIndices.has(currentWeekIdx)
        ? currentWeekIdx
        : activeWeekIndices.has(currentWeekIdx - 1)
        ? currentWeekIdx - 1
        : -1;

    let current = 0;
    while (cursor !== -1 && activeWeekIndices.has(cursor)) {
        current += 1;
        cursor -= 1;
    }

    const sorted = Array.from(activeWeekIndices).sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    let prev = null;
    for (const idx of sorted) {
        if (prev !== null && idx === prev + 1) {
            run += 1;
        } else {
            run = 1;
        }
        if (run > best) best = run;
        prev = idx;
    }

    return { current, best };
}
