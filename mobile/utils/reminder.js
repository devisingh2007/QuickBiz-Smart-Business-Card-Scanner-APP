const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Compute a local follow-up reminder Date for quick presets.
 * Presets: 'tomorrow_9am' | 'in_3_days' | 'next_week'
 */
export const computeQuickReminderDate = (preset, now = new Date()) => {
    const base = now instanceof Date ? new Date(now.getTime()) : new Date(now);
    const daysOffset = preset === 'in_3_days' ? 3 : preset === 'next_week' ? 7 : 1;
    base.setDate(base.getDate() + daysOffset);
    base.setHours(9, 0, 0, 0);
    return base;
};

/**
 * Determine whether an active reminder timestamp is already in the past.
 */
export const isReminderOverdue = (reminderAt, now = new Date()) => {
    if (!reminderAt) return false;
    const target = reminderAt instanceof Date ? reminderAt : new Date(reminderAt);
    if (Number.isNaN(target.getTime())) return false;
    const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
    return target.getTime() < nowTime;
};

/**
 * Validate whether a reminder date is a valid future timestamp.
 */
export const isValidFutureReminder = (reminderAt, now = new Date()) => {
    if (!reminderAt) return false;
    const target = reminderAt instanceof Date ? reminderAt : new Date(reminderAt);
    if (Number.isNaN(target.getTime())) return false;
    const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
    return target.getTime() > nowTime;
};

/**
 * Return up to `limit` contacts that have a reminderAt set, sorted soonest first.
 */
export const getUpcomingReminders = (contacts, limit = 3) => {
    if (!Array.isArray(contacts) || limit <= 0) return [];
    return contacts
        .filter((contact) => {
            if (!contact || !contact.reminderAt) return false;
            const time = new Date(contact.reminderAt).getTime();
            return !Number.isNaN(time);
        })
        .sort((a, b) => new Date(a.reminderAt).getTime() - new Date(b.reminderAt).getTime())
        .slice(0, limit);
};

/**
 * Format an ISO reminder date/time into a readable local label (e.g. "Mon, Nov 30 · 9:00 AM").
 */
export const formatReminderDate = (reminderAt) => {
    if (!reminderAt) return '';
    const d = reminderAt instanceof Date ? reminderAt : new Date(reminderAt);
    if (Number.isNaN(d.getTime())) return '';
    const dayName = SHORT_DAYS[d.getDay()];
    const monthName = SHORT_MONTHS[d.getMonth()];
    const dateNum = d.getDate();
    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${dayName}, ${monthName} ${dateNum} · ${hours}:${minutes} ${ampm}`;
};
