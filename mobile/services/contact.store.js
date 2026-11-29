import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Contacts from 'expo-contacts';
import { Platform, } from 'react-native';
import { apiService, } from './api.service.js';
import { ContactStoreCore, } from './contact-store.core.js';

const cleanupDeletedContactAssets = async contact => {
  if (!contact) return;
  if (contact.cardImageUri) {
    try {
      const {
        imageService
      } = await import('./image.service.js');
      await imageService.deleteCardImage(contact.cardImageUri);
    } catch {
      // Ignore cleanup failures in non-device environments
    }
  }
  if (contact.notificationId) {
    try {
      const {
        reminderService
      } = await import('./reminder.service.js');
      await reminderService.cancelNotification(contact.notificationId);
    } catch {
      // Ignore cleanup failures in non-device environments
    }
  }
};

const rescheduleReminders = async (contacts, onNotificationIdAssigned) => {
  try {
    const {
      reminderService
    } = await import('./reminder.service.js');
    await reminderService.rescheduleAll(contacts, onNotificationIdAssigned);
  } catch {
    // Ignore in non-device/test environments
  }
};

export const contactStore = new ContactStoreCore({
  storage: AsyncStorage,
  contactsApi: Contacts,
  platform: Platform,
  apiService,
  cleanupContactAssets: cleanupDeletedContactAssets,
  onRescheduleReminders: rescheduleReminders
});

export default contactStore;
