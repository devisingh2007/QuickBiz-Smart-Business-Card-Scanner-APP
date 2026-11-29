import React, { useEffect, useMemo, useState, } from 'react';
import { StyleSheet, View, Text, ScrollView, TouchableOpacity, Alert, Image, Modal, Pressable, Dimensions, Platform, TextInput, } from 'react-native';
import { SafeAreaView, } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter, useLocalSearchParams, } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { Palette, Typography, BorderRadius, } from '@/constants/theme';
import { useTheme, } from '@/hooks/use-theme';
import { IconSymbol, } from '@/components/ui/icon-symbol';
import { Badge, } from '@/components/ui/Badge';
import { Avatar, } from '@/components/ui/Avatar';
import { DangerButton, } from '@/components/ui/DangerButton';
import { PrimaryButton, } from '@/components/ui/PrimaryButton';
import { SecondaryButton, } from '@/components/ui/SecondaryButton';
import { contactStore, } from '@/services/contact.store';
import { exportService, } from '@/services/export.service';
import { imageService, } from '@/services/image.service';
import { reminderService, } from '@/services/reminder.service';
export default function ContactDetailsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const {
    colors,
    isDark
  } = useTheme();

  // If navigated with only ID, look up contact in local store
  const storedContact = useMemo(() => {
    if (params.id) {
      return contactStore.getContacts().find(c => c.id === params.id) || null;
    }
    return null;
  }, [params.id]);
  const id = params.id || storedContact?.id || '';
  const name = params.name || storedContact?.name || 'Unnamed Contact';
  const company = params.company || storedContact?.company || '';
  const designation = params.designation || storedContact?.designation || '';
  const officeAddress = params.officeAddress || storedContact?.officeAddress || '';
  const notes = params.notes !== undefined ? params.notes : storedContact?.notes || '';
  const metAt = params.metAt !== undefined ? params.metAt : storedContact?.metAt || '';
  const metDate = params.metDate !== undefined ? params.metDate : storedContact?.metDate || '';
  const category = params.category || storedContact?.category || '';
  const nativeContactId = params.nativeContactId || storedContact?.nativeContactId || '';

  // Safely parse array structures
  const phones = useMemo(() => {
    if (params.phonesJson) {
      try {
        const parsed = JSON.parse(params.phonesJson);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    if (storedContact?.phones && storedContact.phones.length > 0) {
      return storedContact.phones;
    }
    if (params.phone) {
      return [{
        value: params.phone,
        type: 'mobile',
        label: 'Mobile'
      }];
    }
    if (storedContact?.phone) {
      return [{
        value: storedContact.phone,
        type: 'mobile',
        label: 'Mobile'
      }];
    }
    return [];
  }, [params.phonesJson, params.phone, storedContact]);
  const emails = useMemo(() => {
    if (params.emailsJson) {
      try {
        const parsed = JSON.parse(params.emailsJson);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    if (storedContact?.emails && storedContact.emails.length > 0) {
      return storedContact.emails;
    }
    if (params.email) {
      return [{
        value: params.email,
        type: 'work'
      }];
    }
    if (storedContact?.email) {
      return [{
        value: storedContact.email,
        type: 'work'
      }];
    }
    return [];
  }, [params.emailsJson, params.email, storedContact]);
  const websites = useMemo(() => {
    if (params.websitesJson) {
      try {
        const parsed = JSON.parse(params.websitesJson);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    if (storedContact?.websites && storedContact.websites.length > 0) {
      return storedContact.websites;
    }
    if (params.website) {
      return [{
        value: params.website,
        type: 'work'
      }];
    }
    if (storedContact?.website) {
      return [{
        value: storedContact.website,
        type: 'work'
      }];
    }
    return [];
  }, [params.websitesJson, params.website, storedContact]);
  const tags = useMemo(() => {
    if (params.tagsJson) {
      try {
        const parsed = JSON.parse(params.tagsJson);
        if (Array.isArray(parsed)) return parsed;
      } catch {}
    }
    return Array.isArray(storedContact?.tags) ? storedContact.tags : [];
  }, [params.tagsJson, storedContact]);
  const qualityScore = params.extractionQualityScore ? Number(params.extractionQualityScore) : storedContact?.extractionQualityScore || null;
  const [isFavorite, setIsFavorite] = useState(() => Boolean(storedContact?.isFavorite || params.isFavorite === 'true'));
  const [cardImageUri, setCardImageUri] = useState(() => (typeof params.cardImageUri === 'string' && params.cardImageUri ? params.cardImageUri : storedContact?.cardImageUri || ''));
  const [isImageModalVisible, setIsImageModalVisible] = useState(false);
  const [reminderAt, setReminderAt] = useState(() => storedContact?.reminderAt || (typeof params.reminderAt === 'string' ? params.reminderAt : '') || '');
  const [reminderNote, setReminderNote] = useState(() => storedContact?.reminderNote || (typeof params.reminderNote === 'string' ? params.reminderNote : '') || '');
  const [notificationId, setNotificationId] = useState(() => storedContact?.notificationId || '');
  const [isReminderModalVisible, setIsReminderModalVisible] = useState(false);
  const [draftReminderNote, setDraftReminderNote] = useState('');
  const [customDate, setCustomDate] = useState(() => reminderService.computeQuickReminderDate('tomorrow_9am'));
  const [customDateSelected, setCustomDateSelected] = useState(false);
  const [androidPickerStep, setAndroidPickerStep] = useState(null);
  const [reminderSaving, setReminderSaving] = useState(false);
  const resolvedCardImageUri = useMemo(() => imageService.getUri(cardImageUri), [cardImageUri]);
  const isOverdue = useMemo(() => reminderService.isReminderOverdue(reminderAt), [reminderAt]);
  useEffect(() => {
    if (storedContact) {
      setIsFavorite(Boolean(storedContact.isFavorite));
      if (storedContact.cardImageUri !== undefined) {
        setCardImageUri(storedContact.cardImageUri || '');
      }
      if (storedContact.reminderAt !== undefined) {
        setReminderAt(storedContact.reminderAt || '');
      }
      if (storedContact.reminderNote !== undefined) {
        setReminderNote(storedContact.reminderNote || '');
      }
      if (storedContact.notificationId !== undefined) {
        setNotificationId(storedContact.notificationId || '');
      }
    }
  }, [storedContact]);
  const handleToggleFavorite = async () => {
    if (!id) return;
    const nextValue = !isFavorite;
    setIsFavorite(nextValue);
    try {
      await contactStore.updateContact(id, {
        isFavorite: nextValue
      });
    } catch (err) {
      setIsFavorite(!nextValue);
      Alert.alert('Update Failed', err.message || 'Could not update favorite status.');
    }
  };
  const handleCall = number => {
    Linking.openURL(`tel:${number.replace(/[^\d+]/g, '')}`);
  };
  const handleEmail = emailAddress => {
    Linking.openURL(`mailto:${emailAddress}`);
  };
  const handleWebsite = url => {
    const formattedUrl = url.startsWith('http') ? url : `https://${url}`;
    Linking.openURL(formattedUrl);
  };
  const whatsappNumber = useMemo(() => {
    const waMatch = phones.find(p => `${p.label || ''} ${p.type || ''}`.toLowerCase().includes('whatsapp'));
    if (waMatch?.value) return waMatch.value;
    const mobileMatch = phones.find(p => (p.type || '').toLowerCase() === 'mobile' || (p.label || '').toLowerCase().includes('mobile'));
    return mobileMatch?.value || null;
  }, [phones]);
  const whatsappDigits = whatsappNumber ? whatsappNumber.replace(/\D/g, '') : '';
  const rawContactName = (params.name || storedContact?.name || '').trim();
  const linkedInQuery = [rawContactName, company.trim()].filter(Boolean).join(' ');
  const handleWhatsApp = async () => {
    if (!whatsappDigits) return;
    const url = `https://wa.me/${whatsappDigits}`;
    try {
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert('WhatsApp Unavailable', err?.message || 'Could not open WhatsApp.');
    }
  };
  const handleLinkedIn = async () => {
    if (!linkedInQuery) return;
    const url = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(linkedInQuery)}`;
    try {
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert('LinkedIn Unavailable', err?.message || 'Could not open LinkedIn search.');
    }
  };
  const handleCopy = async (text, label) => {
    await Clipboard.setStringAsync(text);
    Alert.alert('Copied', `${label} copied to clipboard.`);
  };
  const handleShareVCard = async () => {
    try {
      await exportService.shareContactVCard({
        id,
        name,
        company,
        designation,
        officeAddress,
        category,
        tags,
        notes,
        metAt,
        metDate,
        phones,
        emails,
        websites
      });
    } catch (err) {
      Alert.alert('Export Failed', err.message || 'Could not export contact as vCard.');
    }
  };
  const handleEdit = () => {
    router.push({
      pathname: '/review',
      params: {
        id,
        name,
        company,
        designation,
        officeAddress,
        notes,
        metAt,
        metDate,
        category,
        nativeContactId,
        cardImageUri: cardImageUri || undefined,
        phonesJson: JSON.stringify(phones),
        emailsJson: JSON.stringify(emails),
        websitesJson: JSON.stringify(websites),
        tagsJson: JSON.stringify(tags),
        extractionQualityScore: qualityScore ? String(qualityScore) : undefined
      }
    });
  };
  const applyNewCardImage = async pickedUri => {
    if (!pickedUri || !id) return;
    const newFilename = await imageService.saveCardImage(pickedUri);
    if (!newFilename) {
      Alert.alert('Image Error', 'Could not process the selected card image.');
      return;
    }
    const previousFilename = cardImageUri;
    await contactStore.updateContact(id, {
      cardImageUri: newFilename
    });
    setCardImageUri(newFilename);
    if (previousFilename && previousFilename !== newFilename) {
      await imageService.deleteCardImage(previousFilename);
    }
  };
  const handleReplaceImage = () => {
    if (!id) return;
    Alert.alert('Replace Card Image', 'Choose a source for the updated business card photo.', [{
      text: 'Cancel',
      style: 'cancel'
    }, {
      text: 'Choose from Gallery',
      onPress: async () => {
        try {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('Permission Required', 'Please grant photo library access to select a card image.');
            return;
          }
          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            quality: 0.9
          });
          if (!result.canceled && result.assets && result.assets.length > 0) {
            await applyNewCardImage(result.assets[0].uri);
          }
        } catch (err) {
          Alert.alert('Error', err?.message || 'Unable to pick image.');
        }
      }
    }, {
      text: 'Take Photo',
      onPress: async () => {
        try {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('Permission Required', 'Please grant camera access to capture a card photo.');
            return;
          }
          const result = await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            quality: 0.9
          });
          if (!result.canceled && result.assets && result.assets.length > 0) {
            await applyNewCardImage(result.assets[0].uri);
          }
        } catch (err) {
          Alert.alert('Error', err?.message || 'Unable to capture photo.');
        }
      }
    }]);
  };
  const handleRemoveImage = () => {
    if (!id || !cardImageUri) return;
    Alert.alert('Remove Card Image', 'Delete the saved card image from this device? Contact fields will not be affected.', [{
      text: 'Cancel',
      style: 'cancel'
    }, {
      text: 'Remove Image',
      style: 'destructive',
      onPress: async () => {
        const oldFilename = cardImageUri;
        await contactStore.updateContact(id, {
          cardImageUri: ''
        });
        setCardImageUri('');
        await imageService.deleteCardImage(oldFilename);
      }
    }]);
  };
  const openReminderModal = () => {
    const initialDate = reminderAt && !reminderService.isReminderOverdue(reminderAt)
      ? new Date(reminderAt)
      : reminderService.computeQuickReminderDate('tomorrow_9am');
    setDraftReminderNote(reminderNote || '');
    setCustomDate(initialDate);
    setCustomDateSelected(Platform.OS === 'ios');
    setAndroidPickerStep(null);
    setIsReminderModalVisible(true);
  };
  const scheduleWithDate = async targetDate => {
    if (!id) return;
    setReminderSaving(true);
    try {
      const result = await reminderService.scheduleContactReminder({
        id,
        name,
        company,
        notificationId
      }, targetDate, draftReminderNote);
      await contactStore.updateContact(id, {
        reminderAt: result.reminderAt,
        reminderNote: result.reminderNote,
        notificationId: result.notificationId
      });
      setReminderAt(result.reminderAt);
      setReminderNote(result.reminderNote);
      setNotificationId(result.notificationId);
      setIsReminderModalVisible(false);
      Alert.alert('Follow-up Scheduled', `You will be reminded on ${reminderService.formatReminderDate(result.reminderAt)}.`);
    } catch (err) {
      if (err?.code === 'PERMISSION_DENIED') {
        Alert.alert('Notifications Disabled', 'Please enable notification permissions in device settings to receive follow-up reminders.', [{
          text: 'Cancel',
          style: 'cancel'
        }, {
          text: 'Open Settings',
          onPress: () => Linking.openSettings()
        }]);
      } else {
        Alert.alert('Reminder Error', err?.message || 'Unable to schedule follow-up reminder.');
      }
    } finally {
      setReminderSaving(false);
    }
  };
  const handleClearReminder = () => {
    if (!id || !reminderAt) return;
    Alert.alert('Clear Reminder', 'Remove the scheduled follow-up reminder for this contact?', [{
      text: 'Cancel',
      style: 'cancel'
    }, {
      text: 'Clear Reminder',
      style: 'destructive',
      onPress: async () => {
        await reminderService.cancelNotification(notificationId);
        await contactStore.updateContact(id, {
          reminderAt: null,
          reminderNote: '',
          notificationId: ''
        });
        setReminderAt('');
        setReminderNote('');
        setNotificationId('');
      }
    }]);
  };
  const handleCustomPickerChange = (event, selectedDate) => {
    if (Platform.OS === 'android') {
      if (event.type === 'dismissed' || !selectedDate) {
        setAndroidPickerStep(null);
        return;
      }
      if (androidPickerStep === 'date') {
        const merged = new Date(selectedDate);
        merged.setHours(customDate.getHours(), customDate.getMinutes(), 0, 0);
        setCustomDate(merged);
        setAndroidPickerStep('time');
      } else if (androidPickerStep === 'time') {
        const merged = new Date(customDate);
        merged.setHours(selectedDate.getHours(), selectedDate.getMinutes(), 0, 0);
        setCustomDate(merged);
        setCustomDateSelected(true);
        setAndroidPickerStep(null);
      }
    } else if (selectedDate) {
      setCustomDate(selectedDate);
      setCustomDateSelected(true);
    }
  };
  const handleDelete = () => {
    Alert.alert('Delete Contact', `Are you sure you want to delete ${name}? This will remove the record from QuickBiz and your local address book.`, [{
      text: 'Cancel',
      style: 'cancel'
    }, {
      text: 'Delete Everywhere',
      style: 'destructive',
      onPress: async () => {
        try {
          if (id) {
            await contactStore.deleteContact(id);
          }
          Alert.alert('Deleted', 'Contact deleted successfully.');
          router.replace('/(tabs)/contacts');
        } catch (err) {
          Alert.alert('Error', err.message || 'Failed to delete contact.');
        }
      }
    }]);
  };
  const primaryPhone = phones.length > 0 ? phones[0].value : null;
  const primaryEmail = emails.length > 0 ? emails[0].value : null;
  const primaryWebsite = websites.length > 0 ? websites[0].value : null;
  return <SafeAreaView style={[styles.safeArea, {
    backgroundColor: colors.background
  }]} edges={['top', 'left', 'right']}>
      {/* Top Editorial Navigation */}
      <View style={[styles.navBar, {
      borderBottomColor: colors.borderSoft
    }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.navBtn} hitSlop={{
        top: 10,
        bottom: 10,
        left: 10,
        right: 10
      }}>
          <IconSymbol name="chevron.left" size={20} color={colors.textPrimary} />
          <Text style={[styles.backLabel, {
          color: colors.textPrimary
        }]}>Back</Text>
        </TouchableOpacity>

        <View style={styles.navActions}>
          {id ? <TouchableOpacity onPress={handleToggleFavorite} style={styles.favoriteBtn} hitSlop={{
          top: 10,
          bottom: 10,
          left: 10,
          right: 10
        }} accessibilityRole="button" accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Add to favorites'}>
              <IconSymbol name={isFavorite ? 'star.fill' : 'star'} size={20} color={isFavorite ? Palette.primary : colors.textMuted} />
            </TouchableOpacity> : null}

          <TouchableOpacity onPress={handleEdit} style={styles.editBtn} hitSlop={{
          top: 10,
          bottom: 10,
          left: 10,
          right: 10
        }}>
            <Text style={styles.editLabel}>Edit</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Profile Card Header */}
        <View style={[styles.profileSection, {
        borderBottomColor: colors.borderSoft
      }]}>
          <Avatar name={name} size="lg" variant="cream" style={styles.avatar} />

          <Text style={[styles.nameText, {
          color: colors.textPrimary
        }]}>{name}</Text>

          {(designation || company) && <Text style={[styles.roleText, {
          color: colors.textSecondary
        }]}>
              {[designation, company].filter(Boolean).join(' · ')}
            </Text>}

          <View style={styles.badgesRow}>
            {category && <Badge label={category} variant="cream" size="md" />}
            {qualityScore !== null && <Badge label={`OCR Quality ${qualityScore}%`} variant={qualityScore >= 80 ? 'orange' : qualityScore >= 50 ? 'cream' : 'neutral'} size="md" />}
          </View>
          {tags.length > 0 && <View style={styles.tagsRow}>
              {tags.map(tag => <Badge key={tag} label={`#${tag}`} variant="neutral" size="sm" />)}
            </View>}

          {resolvedCardImageUri ? <View style={[styles.cardImageWrapper, {
          borderColor: isDark ? colors.border : colors.borderSoft,
          backgroundColor: colors.card
        }]}>
              <TouchableOpacity activeOpacity={0.85} onPress={() => setIsImageModalVisible(true)} accessibilityRole="button" accessibilityLabel="View scanned business card full screen">
                <Image source={{
              uri: resolvedCardImageUri
            }} style={styles.cardThumbnail} resizeMode="cover" />
              </TouchableOpacity>
              {id ? <View style={styles.cardImageActions}>
                  <TouchableOpacity style={[styles.cardImageActionBtn, {
              borderColor: isDark ? colors.border : colors.borderSoft
            }]} onPress={handleReplaceImage} accessibilityRole="button" accessibilityLabel="Replace card image">
                    <IconSymbol name="photo.on.rectangle" size={13} color={colors.textPrimary} />
                    <Text style={[styles.cardImageActionText, {
                color: colors.textPrimary
              }]}>Replace image</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.cardImageActionBtn, {
              borderColor: isDark ? colors.border : colors.borderSoft
            }]} onPress={handleRemoveImage} accessibilityRole="button" accessibilityLabel="Remove card image">
                    <IconSymbol name="trash.fill" size={13} color={Palette.error} />
                    <Text style={[styles.cardImageActionText, {
                color: Palette.error
              }]}>Remove image</Text>
                  </TouchableOpacity>
                </View> : null}
            </View> : null}
        </View>

        {/* Quick Action Shortcuts (Mistral Cream/Dark Tiles with 8px radius) */}
        <View style={[styles.shortcutsRow, {
        borderBottomColor: colors.borderSoft
      }]}>
          <TouchableOpacity onPress={() => primaryPhone && handleCall(primaryPhone)} disabled={!primaryPhone} style={[styles.shortcutTile, isDark ? {
          backgroundColor: colors.card,
          borderColor: colors.border
        } : {
          backgroundColor: Palette.cream,
          borderColor: Palette.beigeDeep
        }, !primaryPhone && {
          backgroundColor: colors.surface,
          borderColor: colors.borderSoft
        }]}>
            <IconSymbol name="phone.fill" size={18} color={primaryPhone ? Palette.primary : colors.textMuted} />
            <Text style={[styles.shortcutLabel, {
            color: primaryPhone ? colors.textPrimary : colors.textMuted
          }]}>
              Call
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => primaryEmail && handleEmail(primaryEmail)} disabled={!primaryEmail} style={[styles.shortcutTile, isDark ? {
          backgroundColor: colors.card,
          borderColor: colors.border
        } : {
          backgroundColor: Palette.cream,
          borderColor: Palette.beigeDeep
        }, !primaryEmail && {
          backgroundColor: colors.surface,
          borderColor: colors.borderSoft
        }]}>
            <IconSymbol name="envelope.fill" size={18} color={primaryEmail ? Palette.primary : colors.textMuted} />
            <Text style={[styles.shortcutLabel, {
            color: primaryEmail ? colors.textPrimary : colors.textMuted
          }]}>
              Email
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => primaryWebsite && handleWebsite(primaryWebsite)} disabled={!primaryWebsite} style={[styles.shortcutTile, isDark ? {
          backgroundColor: colors.card,
          borderColor: colors.border
        } : {
          backgroundColor: Palette.cream,
          borderColor: Palette.beigeDeep
        }, !primaryWebsite && {
          backgroundColor: colors.surface,
          borderColor: colors.borderSoft
        }]}>
            <IconSymbol name="globe" size={18} color={primaryWebsite ? Palette.primary : colors.textMuted} />
            <Text style={[styles.shortcutLabel, {
            color: primaryWebsite ? colors.textPrimary : colors.textMuted
          }]}>
              Website
            </Text>
          </TouchableOpacity>

          {whatsappDigits ? <TouchableOpacity onPress={handleWhatsApp} style={[styles.shortcutTile, isDark ? {
          backgroundColor: colors.card,
          borderColor: colors.border
        } : {
          backgroundColor: Palette.cream,
          borderColor: Palette.beigeDeep
        }]} accessibilityRole="button" accessibilityLabel="Message on WhatsApp">
              <IconSymbol name="message.fill" size={18} color={Palette.primary} />
              <Text style={[styles.shortcutLabel, {
            color: colors.textPrimary
          }]}>
                WhatsApp
              </Text>
            </TouchableOpacity> : null}

          {linkedInQuery ? <TouchableOpacity onPress={handleLinkedIn} style={[styles.shortcutTile, isDark ? {
          backgroundColor: colors.card,
          borderColor: colors.border
        } : {
          backgroundColor: Palette.cream,
          borderColor: Palette.beigeDeep
        }]} accessibilityRole="button" accessibilityLabel="Search on LinkedIn">
              <IconSymbol name="person.crop.circle" size={18} color={Palette.primary} />
              <Text style={[styles.shortcutLabel, {
            color: colors.textPrimary
          }]}>
                LinkedIn
              </Text>
            </TouchableOpacity> : null}
        </View>

        {/* Detailed Sections with Hairline Dividers */}
        {/* CONTACT SECTION */}
        {(phones.length > 0 || emails.length > 0) && <View style={styles.section}>
            <Text style={[styles.sectionHeader, {
          color: colors.textMuted
        }]}>CONTACT</Text>

            {phones.map((p, idx) => <TouchableOpacity key={`phone-${idx}`} style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]} onPress={() => handleCall(p.value)} onLongPress={() => handleCopy(p.value, 'Phone number')}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>
                    {p.label || p.type || 'Phone'}
                  </Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{p.value}</Text>
                </View>
                <IconSymbol name="phone.fill" size={15} color={Palette.primary} />
              </TouchableOpacity>)}

            {emails.map((e, idx) => <TouchableOpacity key={`email-${idx}`} style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]} onPress={() => handleEmail(e.value)} onLongPress={() => handleCopy(e.value, 'Email address')}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>
                    Email ({e.type || 'Work'})
                  </Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{e.value}</Text>
                </View>
                <IconSymbol name="envelope.fill" size={15} color={Palette.primary} />
              </TouchableOpacity>)}
          </View>}

        {/* BUSINESS SECTION */}
        {(company || designation) && <View style={styles.section}>
            <Text style={[styles.sectionHeader, {
          color: colors.textMuted
        }]}>BUSINESS</Text>

            {company ? <View style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Company</Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{company}</Text>
                </View>
              </View> : null}

            {designation ? <View style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Role / Designation</Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{designation}</Text>
                </View>
              </View> : null}
          </View>}

        {/* LOCATION SECTION */}
        {officeAddress ? <View style={styles.section}>
            <Text style={[styles.sectionHeader, {
          color: colors.textMuted
        }]}>LOCATION</Text>
            <TouchableOpacity style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]} onLongPress={() => handleCopy(officeAddress, 'Address')}>
              <View style={styles.fieldInfo}>
                <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Office Address</Text>
                <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{officeAddress}</Text>
              </View>
            </TouchableOpacity>
          </View> : null}

        {/* ONLINE SECTION */}
        {websites.length > 0 && <View style={styles.section}>
            <Text style={[styles.sectionHeader, {
          color: colors.textMuted
        }]}>ONLINE</Text>
            {websites.map((w, idx) => <TouchableOpacity key={`web-${idx}`} style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]} onPress={() => handleWebsite(w.value)} onLongPress={() => handleCopy(w.value, 'Website')}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Website</Text>
                  <Text style={[styles.fieldValue, {
              color: Palette.primary
            }]}>
                    {w.value}
                  </Text>
                </View>
                <IconSymbol name="globe" size={15} color={Palette.primary} />
              </TouchableOpacity>)}
          </View>}

        {/* NOTES & CONTEXT SECTION */}
        {(metAt || metDate || notes) && <View style={styles.section}>
            <Text style={[styles.sectionHeader, {
          color: colors.textMuted
        }]}>NOTES & CONTEXT</Text>

            {metAt ? <View style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Met At</Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{metAt}</Text>
                </View>
                <IconSymbol name="location.fill" size={15} color={Palette.primary} />
              </View> : null}

            {metDate ? <View style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Date Met</Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>{typeof metDate === 'string' ? metDate.slice(0, 10) : String(metDate)}</Text>
                </View>
                <IconSymbol name="calendar" size={15} color={Palette.primary} />
              </View> : null}

            {notes ? <TouchableOpacity style={[styles.fieldRow, {
          borderBottomColor: colors.borderSoft
        }]} onLongPress={() => handleCopy(notes, 'Notes')}>
                <View style={styles.fieldInfo}>
                  <Text style={[styles.fieldLabel, {
              color: colors.textMuted
            }]}>Notes (hold to copy)</Text>
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary,
              lineHeight: 21
            }]}>{notes}</Text>
                </View>
                <IconSymbol name="note.text" size={15} color={Palette.primary} />
              </TouchableOpacity> : null}
          </View>}

        {/* FOLLOW-UP REMINDER SECTION */}
        {id ? <View style={styles.section}>
            <Text style={[styles.sectionHeader, {
          color: colors.textMuted
        }]}>FOLLOW-UP REMINDER</Text>

            {reminderAt ? <View style={[styles.reminderCard, {
          backgroundColor: colors.card,
          borderColor: isOverdue ? Palette.primary : colors.cardBorder
        }]}>
                <View style={styles.reminderCardTop}>
                  <View style={styles.reminderInfoRow}>
                    <IconSymbol name={isOverdue ? 'bell.badge.fill' : 'bell.fill'} size={17} color={Palette.primary} />
                    <View style={{
                flex: 1
              }}>
                      <View style={styles.reminderTitleRow}>
                        <Text style={[styles.fieldValue, {
                    color: colors.textPrimary
                  }]}>
                          {reminderService.formatReminderDate(reminderAt)}
                        </Text>
                        {isOverdue ? <Badge label="Overdue" variant="orange" size="sm" /> : null}
                      </View>
                      {reminderNote ? <Text style={[styles.reminderNoteText, {
                  color: colors.textSecondary
                }]}>{reminderNote}</Text> : null}
                    </View>
                  </View>
                </View>

                <View style={styles.reminderActionRow}>
                  <TouchableOpacity style={[styles.cardImageActionBtn, {
              borderColor: isDark ? colors.border : colors.borderSoft
            }]} onPress={openReminderModal} accessibilityRole="button" accessibilityLabel="Edit follow-up reminder">
                    <IconSymbol name="pencil" size={13} color={colors.textPrimary} />
                    <Text style={[styles.cardImageActionText, {
                color: colors.textPrimary
              }]}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.cardImageActionBtn, {
              borderColor: isDark ? colors.border : colors.borderSoft
            }]} onPress={handleClearReminder} accessibilityRole="button" accessibilityLabel="Clear follow-up reminder">
                    <IconSymbol name="bell.slash.fill" size={13} color={Palette.error} />
                    <Text style={[styles.cardImageActionText, {
                color: Palette.error
              }]}>Clear</Text>
                  </TouchableOpacity>
                </View>
              </View> : <TouchableOpacity style={[styles.setReminderRow, {
          backgroundColor: colors.card,
          borderColor: colors.cardBorder
        }]} onPress={openReminderModal} accessibilityRole="button" accessibilityLabel="Set follow-up reminder">
                <View style={styles.reminderInfoRow}>
                  <IconSymbol name="bell.fill" size={17} color={Palette.primary} />
                  <Text style={[styles.fieldValue, {
              color: colors.textPrimary
            }]}>Set follow-up reminder</Text>
                </View>
                <IconSymbol name="chevron.right" size={14} color={colors.textMuted} />
              </TouchableOpacity>}
          </View> : null}

        {/* Share & Delete Actions */}
        <View style={styles.actionsSection}>
          <SecondaryButton title="Share as vCard" onPress={handleShareVCard} variant="cream" icon={<IconSymbol name="square.and.arrow.up" size={16} color={colors.textPrimary} />} />
          <DangerButton title="Delete Contact" onPress={handleDelete} variant="subtle" icon={<IconSymbol name="trash.fill" size={15} color={Palette.error} />} />
        </View>
      </ScrollView>

      <Modal visible={isImageModalVisible} transparent animationType="fade" onRequestClose={() => setIsImageModalVisible(false)}>
        <View style={styles.imageModalBackdrop}>
          <Pressable style={styles.imageModalCloseBtn} onPress={() => setIsImageModalVisible(false)} accessibilityRole="button" accessibilityLabel="Close card preview">
            <IconSymbol name="xmark" size={20} color="#FFFFFF" />
          </Pressable>
          <ScrollView contentContainerStyle={styles.imageModalZoomContent} maximumZoomScale={4} minimumZoomScale={1} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} centerContent>
            {resolvedCardImageUri ? <Image source={{
            uri: resolvedCardImageUri
          }} style={styles.imageModalFull} resizeMode="contain" /> : null}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={isReminderModalVisible} transparent animationType="slide" onRequestClose={() => setIsReminderModalVisible(false)}>
        <View style={styles.reminderModalBackdrop}>
          <View style={[styles.reminderModalCard, {
          backgroundColor: colors.card,
          borderColor: colors.cardBorder
        }]}>
            <View style={styles.reminderModalHeader}>
              <Text style={[styles.reminderModalTitle, {
              color: colors.textPrimary
            }]}>Follow-up Reminder</Text>
              <TouchableOpacity onPress={() => setIsReminderModalVisible(false)} accessibilityRole="button" accessibilityLabel="Close reminder modal">
                <IconSymbol name="xmark" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.reminderInputLabel, {
            color: colors.textSecondary
          }]}>Optional Note (max 200 chars)</Text>
            <TextInput style={[styles.reminderNoteInput, {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            color: colors.textPrimary
          }]} placeholder="e.g. Send pitch deck & schedule intro call" placeholderTextColor={colors.textMuted} value={draftReminderNote} onChangeText={val => setDraftReminderNote(val.slice(0, 200))} maxLength={200} />

            <Text style={[styles.reminderInputLabel, {
            color: colors.textSecondary,
            marginTop: 14
          }]}>Quick Schedule</Text>
            <View style={styles.quickPresetsRow}>
              <TouchableOpacity style={[styles.quickPresetBtn, {
              backgroundColor: colors.surface,
              borderColor: colors.border
            }]} disabled={reminderSaving} onPress={() => scheduleWithDate(reminderService.computeQuickReminderDate('tomorrow_9am'))}>
                <Text style={[styles.quickPresetText, {
                color: colors.textPrimary
              }]}>Tomorrow 9am</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.quickPresetBtn, {
              backgroundColor: colors.surface,
              borderColor: colors.border
            }]} disabled={reminderSaving} onPress={() => scheduleWithDate(reminderService.computeQuickReminderDate('in_3_days'))}>
                <Text style={[styles.quickPresetText, {
                color: colors.textPrimary
              }]}>In 3 days</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.quickPresetBtn, {
              backgroundColor: colors.surface,
              borderColor: colors.border
            }]} disabled={reminderSaving} onPress={() => scheduleWithDate(reminderService.computeQuickReminderDate('next_week'))}>
                <Text style={[styles.quickPresetText, {
                color: colors.textPrimary
              }]}>Next week</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.reminderInputLabel, {
            color: colors.textSecondary,
            marginTop: 16
          }]}>Custom Date & Time</Text>

            {Platform.OS === 'ios' ? <View style={styles.iosPickerWrap}>
                <DateTimePicker value={customDate} mode="datetime" display="spinner" minimumDate={new Date()} onChange={handleCustomPickerChange} themeVariant={isDark ? 'dark' : 'light'} />
              </View> : <TouchableOpacity style={[styles.customDateBtn, {
            backgroundColor: colors.surface,
            borderColor: colors.border
          }]} onPress={() => setAndroidPickerStep('date')}>
                <IconSymbol name="calendar" size={16} color={Palette.primary} />
                <Text style={[styles.quickPresetText, {
              color: colors.textPrimary
            }]}>
                  {customDateSelected ? reminderService.formatReminderDate(customDate) : 'Pick custom date & time'}
                </Text>
              </TouchableOpacity>}

            {Platform.OS === 'android' && androidPickerStep ? <DateTimePicker value={customDate} mode={androidPickerStep} is24Hour={false} minimumDate={androidPickerStep === 'date' ? new Date() : undefined} onChange={handleCustomPickerChange} /> : null}

            {(Platform.OS === 'ios' || customDateSelected) ? <View style={{
            marginTop: 14
          }}>
                <PrimaryButton title={reminderSaving ? 'Scheduling...' : 'Save Custom Reminder'} disabled={reminderSaving} onPress={() => scheduleWithDate(customDate)} />
              </View> : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>;
}
const styles = StyleSheet.create({
  safeArea: {
    flex: 1
  },
  navBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  favoriteBtn: {
    padding: 4
  },
  backLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    marginLeft: 4,
    fontWeight: '500'
  },
  editBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  editLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    color: Palette.primary,
    fontWeight: '600'
  },
  scrollContent: {
    paddingBottom: 48
  },
  profileSection: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
    borderBottomWidth: 1
  },
  avatar: {
    marginBottom: 16
  },
  nameText: {
    fontFamily: Typography.fontFamily.serif,
    fontSize: 26,
    fontWeight: '400',
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 6
  },
  roleText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 12
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 8
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10
  },
  shortcutsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 10,
    borderBottomWidth: 1
  },
  shortcutTile: {
    flexGrow: 1,
    minWidth: 88,
    height: 52,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  shortcutLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4
  },
  section: {
    paddingHorizontal: 20,
    paddingTop: 24
  },
  sectionHeader: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 12
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  fieldInfo: {
    flex: 1
  },
  fieldLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    marginBottom: 2
  },
  fieldValue: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 15,
    fontWeight: '500'
  },
  actionsSection: {
    paddingHorizontal: 20,
    marginTop: 32,
    gap: 12
  },
  cardImageWrapper: {
    width: '100%',
    marginTop: 16,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 10
  },
  cardThumbnail: {
    width: '100%',
    height: 150,
    borderRadius: BorderRadius.sm,
    backgroundColor: '#111111'
  },
  cardImageActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  cardImageActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: BorderRadius.sm,
    borderWidth: 1
  },
  cardImageActionText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  },
  imageModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  imageModalCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  imageModalZoomContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16
  },
  imageModalFull: {
    width: Dimensions.get('window').width - 24,
    height: Dimensions.get('window').height * 0.78
  },
  reminderCard: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 14
  },
  reminderCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between'
  },
  reminderInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1
  },
  reminderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap'
  },
  reminderNoteText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13,
    marginTop: 4
  },
  reminderActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12
  },
  setReminderRow: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  reminderModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end'
  },
  reminderModalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    padding: 20,
    paddingBottom: 32
  },
  reminderModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14
  },
  reminderModalTitle: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 18,
    fontWeight: '700'
  },
  reminderInputLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8
  },
  reminderNoteInput: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14
  },
  quickPresetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  quickPresetBtn: {
    flexGrow: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center'
  },
  quickPresetText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  customDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1
  },
  iosPickerWrap: {
    alignItems: 'center'
  }
});