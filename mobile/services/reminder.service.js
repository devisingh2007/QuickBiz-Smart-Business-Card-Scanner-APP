import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
    computeQuickReminderDate,
    formatReminderDate,
    getUpcomingReminders,
    isReminderOverdue,
    isValidFutureReminder,
} from '../utils/reminder.js';

export const FOLLOW_UP_CHANNEL_ID = 'follow-ups';

if (Platform.OS !== 'web') {
    Notifications.setNotificationHandler({
        handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
        }),
    });
}

const ensureAndroidChannel = async () => {
    if (Platform.OS !== 'android') return;
    try {
        await Notifications.setNotificationChannelAsync(FOLLOW_UP_CHANNEL_ID, {
            name: 'Follow-up Reminders',
            importance: Notifications.AndroidImportance.HIGH,
            sound: 'default',
            vibrationPattern: [0, 250, 250, 250],
        });
    } catch (err) {
        console.warn('[ReminderService] Failed to configure notification channel:', err);
    }
};

export const reminderService = {
    computeQuickReminderDate,
    isReminderOverdue,
    isValidFutureReminder,
    getUpcomingReminders,
    formatReminderDate,

    async requestPermission() {
        if (Platform.OS === 'web') {
            return { granted: false, canAskAgain: false, status: 'denied' };
        }

        const current = await Notifications.getPermissionsAsync();
        let finalPerm = current;
        if (current.status !== 'granted') {
            finalPerm = await Notifications.requestPermissionsAsync({
                ios: {
                    allowAlert: true,
                    allowBadge: false,
                    allowSound: true,
                },
            });
        }

        if (finalPerm.status === 'granted') {
            await ensureAndroidChannel();
        }

        return {
            granted: finalPerm.status === 'granted',
            canAskAgain: finalPerm.canAskAgain !== false,
            status: finalPerm.status,
        };
    },

    async requestPermissions() {
        return this.requestPermission();
    },

    async cancelNotification(notificationId) {
        if (!notificationId || Platform.OS === 'web') return;
        try {
            await Notifications.cancelScheduledNotificationAsync(notificationId);
        } catch (err) {
            console.warn('[ReminderService] Could not cancel notification:', err);
        }
    },

    async cancelReminder(contactOrId) {
        const notificationId =
            typeof contactOrId === 'string' ? contactOrId : contactOrId?.notificationId;
        await this.cancelNotification(notificationId);
    },

    async scheduleReminder(contact, dateInput, reminderNote = '') {
        const triggerDate = dateInput instanceof Date ? dateInput : new Date(dateInput);
        if (!isValidFutureReminder(triggerDate)) {
            throw new Error('Please choose a reminder date and time in the future.');
        }

        const perm = await this.requestPermission();
        if (!perm.granted) {
            const err = new Error('Notification permission is required to schedule follow-up reminders.');
            err.code = 'PERMISSION_DENIED';
            err.canAskAgain = perm.canAskAgain;
            throw err;
        }

        if (contact?.notificationId) {
            await this.cancelReminder(contact);
        }

        const trimmedNote = typeof reminderNote === 'string' ? reminderNote.trim().slice(0, 200) : '';
        const title = `Follow up with ${contact?.name || 'Contact'}`;
        const body = [contact?.company, trimmedNote].filter(Boolean).join(' · ') || 'Scheduled business card follow-up';
        const isoDate = triggerDate.toISOString();

        const notificationId = await Notifications.scheduleNotificationAsync({
            content: {
                title,
                body,
                sound: 'default',
                data: {
                    contactId: contact?.id || '',
                    reminderAt: isoDate,
                },
                ...(Platform.OS === 'android' ? { channelId: FOLLOW_UP_CHANNEL_ID } : {}),
            },
            trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: triggerDate,
            },
        });

        return {
            notificationId,
            reminderAt: isoDate,
            reminderNote: trimmedNote,
        };
    },

    async scheduleContactReminder(contact, dateInput, reminderNote = '') {
        return this.scheduleReminder(contact, dateInput, reminderNote);
    },

    /**
     * Ensure every contact with a future reminderAt has a matching local notification.
     * Useful on app start and after cloud login sync. Does not prompt for permissions.
     */
    async rescheduleAll(contacts, onNotificationIdAssigned) {
        if (Platform.OS === 'web') return;
        let targetContacts = contacts;
        let assignCallback = onNotificationIdAssigned;
        if (!Array.isArray(targetContacts)) {
            try {
                const { contactStore } = await import('./contact.store.js');
                await contactStore.initialize();
                targetContacts = contactStore.getContacts();
                assignCallback =
                    assignCallback ||
                    ((contactId, notificationId) => contactStore.updateContact(contactId, { notificationId }));
            } catch {
                return;
            }
        }
        try {
            const perm = await Notifications.getPermissionsAsync();
            if (perm.status !== 'granted') return;

            await ensureAndroidChannel();
            const existing = await Notifications.getAllScheduledNotificationsAsync();
            const scheduledByContactId = new Map();
            const scheduledById = new Map();

            for (const item of existing) {
                if (item?.identifier) {
                    scheduledById.set(item.identifier, item);
                }
                const cid = item?.content?.data?.contactId;
                if (cid) {
                    scheduledByContactId.set(String(cid), item);
                }
            }

            const now = new Date();
            for (const contact of targetContacts) {
                if (!contact?.id || !contact?.reminderAt) continue;
                if (!isValidFutureReminder(contact.reminderAt, now)) continue;

                const triggerDate = new Date(contact.reminderAt);
                const isoTarget = triggerDate.toISOString();
                const currentScheduled =
                    (contact.notificationId && scheduledById.get(contact.notificationId)) ||
                    scheduledByContactId.get(String(contact.id));

                if (
                    currentScheduled &&
                    currentScheduled.content?.data?.reminderAt === isoTarget
                ) {
                    if (
                        contact.notificationId !== currentScheduled.identifier &&
                        typeof assignCallback === 'function'
                    ) {
                        await assignCallback(contact.id, currentScheduled.identifier);
                    }
                    continue;
                }

                if (currentScheduled?.identifier) {
                    await this.cancelNotification(currentScheduled.identifier);
                }

                const trimmedNote = typeof contact.reminderNote === 'string' ? contact.reminderNote.trim().slice(0, 200) : '';
                const notificationId = await Notifications.scheduleNotificationAsync({
                    content: {
                        title: `Follow up with ${contact.name || 'Contact'}`,
                        body:
                            [contact.company, trimmedNote].filter(Boolean).join(' · ') ||
                            'Scheduled business card follow-up',
                        sound: 'default',
                        data: {
                            contactId: contact.id,
                            reminderAt: isoTarget,
                        },
                        ...(Platform.OS === 'android' ? { channelId: FOLLOW_UP_CHANNEL_ID } : {}),
                    },
                    trigger: {
                        type: Notifications.SchedulableTriggerInputTypes.DATE,
                        date: triggerDate,
                    },
                });

                if (typeof assignCallback === 'function') {
                    await assignCallback(contact.id, notificationId);
                }
            }
        } catch (err) {
            console.warn('[ReminderService] Failed to reschedule reminders:', err);
        }
    },
};
