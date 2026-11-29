import React, { useEffect, useState, } from 'react';
import { StyleSheet, View, Text, TextInput, ScrollView, TouchableOpacity, Alert, KeyboardAvoidingView, Platform, Image, } from 'react-native';
import { SafeAreaView, } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, } from 'expo-router';
import * as Contacts from 'expo-contacts';
import { Spacing, Typography, BorderRadius, Palette, } from '@/constants/theme';
import { useTheme, } from '@/hooks/use-theme';
import { InputField, } from '@/components/ui/InputField';
import { PrimaryButton, } from '@/components/ui/PrimaryButton';
import { SecondaryButton, } from '@/components/ui/SecondaryButton';
import { Badge, } from '@/components/ui/Badge';
import { SunsetStripe, } from '@/components/ui/SunsetStripe';
import { contactStore, } from '@/services/contact.store';
import { imageService, } from '@/services/image.service';
import { IconSymbol, } from '@/components/ui/icon-symbol';
import { CATEGORIES, } from '@/constants/categories';
import { suggestCategory, } from '@/utils/suggest-category';
export default function ReviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const {
    colors,
    isDark
  } = useTheme();

  // Initialize fields from router parameters
  const [name, setName] = useState(params.name || '');
  const [company, setCompany] = useState(params.company || '');
  const [designation, setDesignation] = useState(params.designation || '');
  const [officeAddress, setOfficeAddress] = useState(params.officeAddress || '');
  const [metAt, setMetAt] = useState(params.metAt || '');
  const [metDate, setMetDate] = useState(() => {
    if (typeof params.metDate === 'string' && params.metDate) {
      return params.metDate.slice(0, 10);
    }
    return '';
  });
  const [notes, setNotes] = useState(params.notes || '');
  const cardImageUri = typeof params.cardImageUri === 'string' && params.cardImageUri ? params.cardImageUri : params.id ? contactStore.getContacts().find(c => c.id === params.id)?.cardImageUri || '' : '';
  const resolvedCardImageUri = imageService.getUri(cardImageUri);
  const initialDefaultCategory = typeof params.category === 'string' && CATEGORIES.includes(params.category) ? params.category : 'Other';
  const [category, setCategory] = useState(initialDefaultCategory);
  const [hasUserSelectedCategory, setHasUserSelectedCategory] = useState(() => Boolean(params.id));
  const [suggestionDismissed, setSuggestionDismissed] = useState(false);
  const [suggestedCategory, setSuggestedCategory] = useState(null);
  useEffect(() => {
    if (params.id || hasUserSelectedCategory || suggestionDismissed) {
      return;
    }
    const suggestion = suggestCategory(designation, company);
    if (suggestion) {
      setCategory(suggestion);
      setSuggestedCategory(suggestion);
    } else {
      setCategory(initialDefaultCategory);
      setSuggestedCategory(null);
    }
  }, [params.id, hasUserSelectedCategory, suggestionDismissed, designation, company, initialDefaultCategory]);
  const handleSelectCategory = cat => {
    setHasUserSelectedCategory(true);
    setSuggestedCategory(null);
    setCategory(cat);
  };
  const handleDismissSuggestion = () => {
    setSuggestionDismissed(true);
    setSuggestedCategory(null);
    setCategory(initialDefaultCategory);
  };
  const [tags, setTags] = useState(() => {
    if (params.tagsJson) {
      try {
        const parsed = JSON.parse(params.tagsJson);
        if (Array.isArray(parsed)) {
          return parsed.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim().toLowerCase());
        }
      } catch {}
    }
    return [];
  });
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');
  const handleAddTag = () => {
    const cleaned = tagInput.trim().toLowerCase();
    if (!cleaned) {
      setTagInput('');
      setTagError('');
      return;
    }
    if (cleaned.length > 30) {
      setTagError('Each tag must be 30 characters or fewer');
      return;
    }
    if (tags.length >= 10) {
      setTagError('Maximum 10 tags allowed per contact');
      return;
    }
    if (tags.includes(cleaned)) {
      setTagInput('');
      setTagError('');
      return;
    }
    setTags([...tags, cleaned]);
    setTagInput('');
    setTagError('');
  };
  const handleRemoveTag = tagToRemove => {
    setTags(tags.filter(t => t !== tagToRemove));
    setTagError('');
  };

  // Load and format multi-value parameter arrays
  const [phones, setPhones] = useState(() => {
    if (params.phonesJson) {
      try {
        const parsed = JSON.parse(params.phonesJson);
        if (parsed.length > 0) return parsed;
      } catch {}
    }
    if (params.phone) {
      return [{
        value: params.phone,
        type: 'mobile',
        label: 'Mobile'
      }];
    }
    return [{
      value: '',
      type: 'mobile',
      label: 'Mobile'
    }];
  });
  const [emails, setEmails] = useState(() => {
    if (params.emailsJson) {
      try {
        const parsed = JSON.parse(params.emailsJson);
        if (parsed.length > 0) return parsed;
      } catch {}
    }
    if (params.email) {
      return [{
        value: params.email,
        type: 'work'
      }];
    }
    return [{
      value: '',
      type: 'work'
    }];
  });
  const [websites, setWebsites] = useState(() => {
    if (params.websitesJson) {
      try {
        const parsed = JSON.parse(params.websitesJson);
        if (parsed.length > 0) return parsed;
      } catch {}
    }
    if (params.website) {
      return [{
        value: params.website,
        type: 'work'
      }];
    }
    return [{
      value: '',
      type: 'work'
    }];
  });
  const qualityScore = params.extractionQualityScore ? Number(params.extractionQualityScore) : null;
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const categories = CATEGORIES;
  const validate = () => {
    const tempErrors = {};
    if (!name.trim()) tempErrors.name = 'Full name is required';
    emails.forEach((email, idx) => {
      if (email.value && !/\S+@\S+\.\S+/.test(email.value)) {
        tempErrors[`email_${idx}`] = 'Please enter a valid email address';
      }
    });
    if (metAt.length > 200) {
      tempErrors.metAt = 'Event or place must be 200 characters or fewer';
    }
    if (notes.length > 2000) {
      tempErrors.notes = 'Notes must be 2000 characters or fewer';
    }
    const trimmedDate = metDate.trim();
    if (trimmedDate) {
      const d = new Date(trimmedDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || Number.isNaN(d.getTime()) || !d.toISOString().startsWith(trimmedDate)) {
        tempErrors.metDate = 'Enter a valid date as YYYY-MM-DD';
      }
    }
    setErrors(tempErrors);
    return Object.keys(tempErrors).length === 0;
  };

  // Add/Remove multi-value fields helpers
  const addPhoneField = () => setPhones([...phones, {
    value: '',
    type: 'office',
    label: 'Office'
  }]);
  const removePhoneField = index => setPhones(phones.filter((_, idx) => idx !== index));
  const updatePhoneValue = (index, val) => {
    const next = [...phones];
    next[index].value = val;
    setPhones(next);
  };
  const addEmailField = () => setEmails([...emails, {
    value: '',
    type: 'work'
  }]);
  const removeEmailField = index => setEmails(emails.filter((_, idx) => idx !== index));
  const updateEmailValue = (index, val) => {
    const next = [...emails];
    next[index].value = val;
    setEmails(next);
  };
  const addWebsiteField = () => setWebsites([...websites, {
    value: '',
    type: 'work'
  }]);
  const removeWebsiteField = index => setWebsites(websites.filter((_, idx) => idx !== index));
  const updateWebsiteValue = (index, val) => {
    const next = [...websites];
    next[index].value = val;
    setWebsites(next);
  };

  // Create native device contact
  const saveNativeContact = async () => {
    const {
      status
    } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Contacts Permission Denied', 'QuickBiz needs Contacts permissions to save the contact on your phone. You can still backup to cloud.', [{
        text: 'OK'
      }]);
      return null;
    }
    try {
      const contactFields = {
        firstName: name.split(' ')[0] || '',
        lastName: name.split(' ').slice(1).join(' ') || '',
        phoneNumbers: phones.filter(p => p.value).map(p => ({
          label: p.label.toLowerCase(),
          number: p.value
        })),
        emails: emails.filter(e => e.value).map(e => ({
          label: e.type.toLowerCase(),
          email: e.value
        })),
        company: company || '',
        jobTitle: designation || '',
        addresses: officeAddress ? [{
          label: 'work',
          street: officeAddress
        }] : [],
        urlAddresses: websites.filter(w => w.value).map(w => ({
          label: w.type.toLowerCase(),
          url: w.value
        }))
      };
      const contactId = await Contacts.addContactAsync(contactFields);
      return contactId;
    } catch (err) {
      console.warn('Native contact creation failed:', err.message || err);
      return null;
    }
  };
  const updateNativeContact = async nativeId => {
    try {
      const {
        status
      } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        return false;
      }
      const contactFields = {
        id: nativeId,
        firstName: name.split(' ')[0] || '',
        lastName: name.split(' ').slice(1).join(' ') || '',
        phoneNumbers: phones.filter(p => p.value).map(p => ({
          label: p.label.toLowerCase(),
          number: p.value
        })),
        emails: emails.filter(e => e.value).map(e => ({
          label: e.type.toLowerCase(),
          email: e.value
        })),
        company: company || '',
        jobTitle: designation || '',
        addresses: officeAddress ? [{
          label: 'work',
          street: officeAddress
        }] : [],
        urlAddresses: websites.filter(w => w.value).map(w => ({
          label: w.type.toLowerCase(),
          url: w.value
        }))
      };
      await Contacts.updateContactAsync(contactFields);
      return true;
    } catch (err) {
      console.warn('Native contact update failed:', err.message || err);
      return false;
    }
  };
  const buildContactPayload = nativeId => {
    const cleanedPhones = phones.filter(p => p.value.trim());
    const cleanedEmails = emails.filter(e => e.value.trim());
    const cleanedWebsites = websites.filter(w => w.value.trim());
    const trimmedDate = metDate.trim();
    const isEditing = !!params.id;
    return {
      id: params.id || undefined,
      name: name.trim(),
      company: company.trim(),
      designation: designation.trim(),
      officeAddress: officeAddress.trim(),
      notes: isEditing ? notes.trim() : notes.trim() || undefined,
      metAt: isEditing ? metAt.trim() : metAt.trim() || undefined,
      metDate: trimmedDate ? new Date(trimmedDate).toISOString() : isEditing ? null : undefined,
      category,
      tags,
      source: typeof params.source === 'string' && params.source ? params.source : undefined,
      cardImageUri: cardImageUri || undefined,
      nativeContactId: nativeId || undefined,
      phones: cleanedPhones,
      emails: cleanedEmails,
      websites: cleanedWebsites,
      phone: cleanedPhones.length > 0 ? cleanedPhones[0].value : undefined,
      email: cleanedEmails.length > 0 ? cleanedEmails[0].value : undefined,
      website: cleanedWebsites.length > 0 ? cleanedWebsites[0].value : undefined,
      extractionQualityScore: qualityScore || undefined
    };
  };
  const performSave = async (forceSave = false) => {
    setLoading(true);
    try {
      const isEditing = !!params.id;
      let nativeId = params.nativeContactId || null;
      const contactPayload = buildContactPayload(nativeId);
      if (isEditing && params.id) {
        await contactStore.updateContact(params.id, contactPayload);
        if (nativeId) {
          await updateNativeContact(nativeId);
        } else {
          const createdId = await saveNativeContact();
          if (createdId) {
            await contactStore.updateContact(params.id, {
              nativeContactId: createdId
            });
          }
        }
        Alert.alert('Contact Updated', 'Contact information saved successfully.');
        router.replace('/(tabs)/contacts');
        return;
      }
      const result = await contactStore.saveContact(contactPayload, forceSave);
      if (result?.duplicate) {
        const existing = result.existingContact;
        Alert.alert('Duplicate Contact', result.message || 'A contact with this email or phone number already exists.', [{
          text: 'Save anyway',
          onPress: () => performSave(true)
        }, {
          text: 'View existing',
          onPress: () => {
            if (existing) {
              router.push({
                pathname: '/contact-details',
                params: {
                  id: existing.id || existing._id || '',
                  name: existing.name || '',
                  company: existing.company || '',
                  phonesJson: JSON.stringify(existing.phones || []),
                  emailsJson: JSON.stringify(existing.emails || [])
                }
              });
            }
          }
        }, {
          text: 'Cancel',
          style: 'cancel'
        }]);
        return;
      }
      if (!result?.success) {
        Alert.alert('Save Failed', result?.message || 'Unable to save contact details.');
        return;
      }
      const createdId = await saveNativeContact();
      if (createdId && result.id) {
        await contactStore.updateContact(result.id, {
          nativeContactId: createdId
        });
      }
      Alert.alert('Contact Saved', 'New business contact added to your directory and phonebook.');
      router.replace('/(tabs)/contacts');
    } catch (error) {
      Alert.alert('Save Failed', error.message || 'Unable to save contact details.');
    } finally {
      setLoading(false);
    }
  };
  const handleSave = async () => {
    if (!validate()) return;
    await performSave(false);
  };
  return <SafeAreaView style={[styles.container, {
    backgroundColor: colors.background
  }]} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{
      flex: 1
    }}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Top Editorial Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <Text style={[styles.pageTitle, {
              color: colors.textPrimary
            }]}>
                {params.id ? 'Edit Contact' : 'Review Contact'}
              </Text>
              {qualityScore !== null && <Badge label={`Quality ${qualityScore}%`} variant={qualityScore >= 80 ? 'orange' : qualityScore >= 50 ? 'cream' : 'neutral'} />}
            </View>
            <Text style={[styles.pageSubtitle, {
            color: colors.textSecondary
          }]}>
              Verify the parsed business card fields below before committing to your directory.
            </Text>
          </View>

          {/* Mistral Contact Form Panel (Cream surface in light mode, Dark card in dark mode) */}
          <View style={[styles.formPanel, {
          backgroundColor: isDark ? colors.card : colors.surfaceCream,
          borderColor: isDark ? colors.cardBorder : colors.borderBeige
        }]}>
            {resolvedCardImageUri ? <View style={styles.cardThumbPreviewContainer}>
                <Image source={{
              uri: resolvedCardImageUri
            }} style={[styles.cardThumbPreview, {
              borderColor: isDark ? colors.border : colors.borderHairline
            }]} resizeMode="cover" />
                <Text style={[styles.cardThumbCaption, {
              color: colors.textMuted
            }]}>
                  Scanned Card Thumbnail (Stored On-Device Only)
                </Text>
              </View> : null}

            {/* Category Selector */}
            <View style={styles.categorySection}>
              <View style={styles.categoryHeaderRow}>
                <Text style={[styles.fieldGroupLabel, {
                color: colors.textPrimary,
                marginBottom: 0
              }]}>
                  CATEGORY TAG
                </Text>
                {suggestedCategory && <TouchableOpacity onPress={handleDismissSuggestion} activeOpacity={0.7} style={[styles.suggestedHintPill, {
                backgroundColor: isDark ? colors.surface : '#FFFFFF',
                borderColor: Palette.primary
              }]} accessibilityRole="button" accessibilityLabel="Dismiss suggested category">
                    <IconSymbol name="sparkles" size={11} color={Palette.primary} />
                    <Text style={[styles.suggestedHintText, {
                  color: Palette.primary
                }]}>
                      Suggested: {suggestedCategory}
                    </Text>
                    <IconSymbol name="xmark" size={11} color={colors.textMuted} />
                  </TouchableOpacity>}
              </View>
              <View style={styles.categoryChips}>
                {categories.map(cat => {
                const isSelected = category === cat;
                return <TouchableOpacity key={cat} onPress={() => handleSelectCategory(cat)} activeOpacity={0.7} style={[styles.categoryChip, isSelected ? {
                  backgroundColor: Palette.primary,
                  borderColor: Palette.primary
                } : {
                  backgroundColor: isDark ? colors.surface : colors.surface,
                  borderColor: isDark ? colors.border : colors.borderHairline
                }]} accessibilityRole="button" accessibilityLabel={`Select ${cat} category`}>
                      <Text style={[styles.categoryChipText, {
                    color: isSelected ? '#FFFFFF' : colors.textSecondary
                  }, isSelected && {
                    fontWeight: '600'
                  }]}>
                        {cat}
                      </Text>
                    </TouchableOpacity>;
              })}
              </View>
            </View>

            {/* Custom Tags */}
            <View style={styles.categorySection}>
              <View style={styles.multiHeaderRow}>
                <Text style={[styles.fieldGroupLabel, {
                color: colors.textPrimary,
                marginBottom: 0
              }]}>
                  CUSTOM TAGS ({tags.length}/10)
                </Text>
              </View>
              <View style={styles.tagInputRow}>
                <View style={{
                flex: 1
              }}>
                  <InputField placeholder="e.g. vip, saas, keynote" value={tagInput} onChangeText={val => {
                  setTagInput(val);
                  if (tagError) setTagError('');
                }} error={tagError} maxLength={30} autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={handleAddTag} containerStyle={{
                  marginBottom: 0
                }} leftIcon={<IconSymbol name="tag" size={16} color={colors.textMuted} />} />
                </View>
                <TouchableOpacity onPress={handleAddTag} style={[styles.addTagBtn, {
                backgroundColor: colors.surface,
                borderColor: colors.border
              }]} accessibilityRole="button" accessibilityLabel="Add tag">
                  <Text style={[styles.addTagBtnText, {
                  color: Palette.primary
                }]}>Add</Text>
                </TouchableOpacity>
              </View>
              {tags.length > 0 && <View style={styles.customTagsChips}>
                  {tags.map(tag => <View key={tag} style={[styles.customTagChip, {
                  backgroundColor: isDark ? colors.surface : '#FFFFFF',
                  borderColor: isDark ? colors.border : colors.borderBeige
                }]}>
                      <Text style={[styles.customTagText, {
                    color: colors.textPrimary
                  }]}>#{tag}</Text>
                      <TouchableOpacity onPress={() => handleRemoveTag(tag)} hitSlop={{
                    top: 6,
                    bottom: 6,
                    left: 6,
                    right: 6
                  }} accessibilityRole="button" accessibilityLabel={`Remove tag ${tag}`}>
                        <IconSymbol name="xmark" size={12} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>)}
                </View>}
            </View>

            {/* Basic Information */}
            <Text style={[styles.fieldGroupLabel, {
            color: colors.textPrimary
          }]}>
              IDENTITY & ORGANIZATION
            </Text>

            <InputField label="Full Name *" placeholder="e.g. Eleanor Vance" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" leftIcon={<IconSymbol name="person.fill" size={16} color={colors.textMuted} />} />

            <InputField label="Job Designation / Title" placeholder="e.g. Chief Executive Officer" value={designation} onChangeText={setDesignation} autoCapitalize="words" leftIcon={<IconSymbol name="briefcase.fill" size={16} color={colors.textMuted} />} />

            <InputField label="Company Name" placeholder="e.g. Mistral Technologies" value={company} onChangeText={setCompany} autoCapitalize="words" leftIcon={<IconSymbol name="building.2.fill" size={16} color={colors.textMuted} />} />

            {/* Phone Numbers Section */}
            <View style={styles.multiHeaderRow}>
              <Text style={[styles.fieldGroupLabel, {
              color: colors.textPrimary
            }]}>
                PHONE NUMBERS
              </Text>
              <TouchableOpacity onPress={addPhoneField} style={styles.addInlineBtn} accessibilityRole="button" accessibilityLabel="Add another phone number">
                <IconSymbol name="plus" size={13} color={Palette.primary} />
                <Text style={[styles.addInlineBtnText, {
                color: Palette.primary
              }]}>
                  Add Phone
                </Text>
              </TouchableOpacity>
            </View>

            {phones.map((phone, idx) => <View key={idx} style={styles.multiRowWrapper}>
                <View style={{
              flex: 1
            }}>
                  <InputField placeholder="e.g. +1 555 123 4567" value={phone.value} onChangeText={val => updatePhoneValue(idx, val)} keyboardType="phone-pad" leftIcon={<IconSymbol name="phone.fill" size={16} color={colors.textMuted} />} />
                </View>
                {phones.length > 1 && <TouchableOpacity onPress={() => removePhoneField(idx)} style={styles.removeFieldBtn} accessibilityRole="button" accessibilityLabel="Remove this phone field">
                    <IconSymbol name="trash.fill" size={16} color={colors.error} />
                  </TouchableOpacity>}
              </View>)}

            {/* Emails Section */}
            <View style={styles.multiHeaderRow}>
              <Text style={[styles.fieldGroupLabel, {
              color: colors.textPrimary
            }]}>
                EMAIL ADDRESSES
              </Text>
              <TouchableOpacity onPress={addEmailField} style={styles.addInlineBtn} accessibilityRole="button" accessibilityLabel="Add another email">
                <IconSymbol name="plus" size={13} color={Palette.primary} />
                <Text style={[styles.addInlineBtnText, {
                color: Palette.primary
              }]}>
                  Add Email
                </Text>
              </TouchableOpacity>
            </View>

            {emails.map((email, idx) => <View key={idx} style={styles.multiRowWrapper}>
                <View style={{
              flex: 1
            }}>
                  <InputField placeholder="e.g. name@mistral.ai" value={email.value} onChangeText={val => updateEmailValue(idx, val)} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={errors[`email_${idx}`]} leftIcon={<IconSymbol name="envelope.fill" size={16} color={colors.textMuted} />} />
                </View>
                {emails.length > 1 && <TouchableOpacity onPress={() => removeEmailField(idx)} style={styles.removeFieldBtn} accessibilityRole="button" accessibilityLabel="Remove this email field">
                    <IconSymbol name="trash.fill" size={16} color={colors.error} />
                  </TouchableOpacity>}
              </View>)}

            {/* Websites Section */}
            <View style={styles.multiHeaderRow}>
              <Text style={[styles.fieldGroupLabel, {
              color: colors.textPrimary
            }]}>
                WEBSITES
              </Text>
              <TouchableOpacity onPress={addWebsiteField} style={styles.addInlineBtn} accessibilityRole="button" accessibilityLabel="Add another website">
                <IconSymbol name="plus" size={13} color={Palette.primary} />
                <Text style={[styles.addInlineBtnText, {
                color: Palette.primary
              }]}>
                  Add Website
                </Text>
              </TouchableOpacity>
            </View>

            {websites.map((website, idx) => <View key={idx} style={styles.multiRowWrapper}>
                <View style={{
              flex: 1
            }}>
                  <InputField placeholder="e.g. https://mistral.ai" value={website.value} onChangeText={val => updateWebsiteValue(idx, val)} keyboardType="url" autoCapitalize="none" autoCorrect={false} leftIcon={<IconSymbol name="globe" size={16} color={colors.textMuted} />} />
                </View>
                {websites.length > 1 && <TouchableOpacity onPress={() => removeWebsiteField(idx)} style={styles.removeFieldBtn} accessibilityRole="button" accessibilityLabel="Remove this website field">
                    <IconSymbol name="trash.fill" size={16} color={colors.error} />
                  </TouchableOpacity>}
              </View>)}

            {/* Address */}
            <Text style={[styles.fieldGroupLabel, {
            color: colors.textPrimary
          }]}>
              OFFICE LOCATION
            </Text>

            <InputField label="Office Address" placeholder="e.g. 15 Boulevard Poissonnière, 75002 Paris" value={officeAddress} onChangeText={setOfficeAddress} autoCapitalize="sentences" leftIcon={<IconSymbol name="location.fill" size={16} color={colors.textMuted} />} />

            {/* Context & Notes */}
            <Text style={[styles.fieldGroupLabel, {
            color: colors.textPrimary,
            marginTop: Spacing.sm
          }]}>
              CONTEXT & NOTES
            </Text>

            <InputField label="Met At (Event / Place)" placeholder="e.g. SaaStr Annual, San Francisco" value={metAt} onChangeText={setMetAt} maxLength={200} error={errors.metAt} autoCapitalize="sentences" leftIcon={<IconSymbol name="location.fill" size={16} color={colors.textMuted} />} />

            <View style={styles.multiRowWrapper}>
              <View style={{
              flex: 1
            }}>
                <InputField label="Date Met (YYYY-MM-DD)" placeholder="e.g. 2026-11-29" value={metDate} onChangeText={setMetDate} maxLength={10} error={errors.metDate} keyboardType="numbers-and-punctuation" leftIcon={<IconSymbol name="calendar" size={16} color={colors.textMuted} />} />
              </View>
              <TouchableOpacity onPress={() => setMetDate(new Date().toISOString().slice(0, 10))} style={[styles.todayBtn, {
              backgroundColor: colors.surface,
              borderColor: colors.border
            }]} accessibilityRole="button" accessibilityLabel="Fill today's date">
                <Text style={[styles.todayBtnText, {
                color: Palette.primary
              }]}>Today</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.notesContainer}>
              <View style={styles.notesLabelRow}>
                <Text style={[styles.notesLabel, {
                color: colors.textSecondary
              }]}>Notes</Text>
                <Text style={[styles.notesCounter, {
                color: colors.textMuted
              }]}>{notes.length}/2000</Text>
              </View>
              <TextInput multiline numberOfLines={4} maxLength={2000} placeholder="Add follow-up context, conversation topics, or reminders..." placeholderTextColor={colors.inputPlaceholder} value={notes} onChangeText={setNotes} textAlignVertical="top" style={[styles.notesInput, {
              backgroundColor: colors.inputBackground,
              borderColor: errors.notes ? Palette.error : colors.inputBorder,
              color: colors.textPrimary
            }]} />
              {errors.notes && <Text style={[styles.notesError, {
              color: colors.error
            }]}>{errors.notes}</Text>}
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.buttonContainer}>
            <SecondaryButton title="Cancel" onPress={() => router.back()} variant="outline" style={styles.cancelBtn} />
            <PrimaryButton title={params.id ? 'Update Contact' : 'Save Contact'} onPress={handleSave} loading={loading} icon={<IconSymbol name="checkmark.circle.fill" size={16} color="#FFFFFF" />} style={styles.saveBtn} />
          </View>

          {/* Sunset Stripe */}
          <View style={styles.closingStripeContainer}>
            <SunsetStripe height={4} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  header: {
    marginBottom: Spacing.lg
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  pageTitle: {
    ...Typography.heading1,
    fontSize: 26
  },
  pageSubtitle: {
    ...Typography.bodySm,
    lineHeight: 18
  },
  formPanel: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.xl,
    marginBottom: Spacing.xl
  },
  categorySection: {
    marginBottom: Spacing.lg
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8
  },
  suggestedHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    borderWidth: 1
  },
  suggestedHintText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '600'
  },
  cardThumbPreviewContainer: {
    marginBottom: 16
  },
  cardThumbPreview: {
    width: '100%',
    height: 120,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    backgroundColor: '#111111'
  },
  cardThumbCaption: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    marginTop: 6
  },
  fieldGroupLabel: {
    ...Typography.microUppercase,
    marginBottom: 10
  },
  categoryChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  categoryChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1
  },
  categoryChipText: {
    ...Typography.bodySm,
    fontSize: 12
  },
  tagInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 6
  },
  addTagBtn: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  addTagBtnText: {
    ...Typography.bodySmMedium,
    fontSize: 13
  },
  customTagsChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10
  },
  customTagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
    borderWidth: 1
  },
  customTagText: {
    ...Typography.caption,
    fontWeight: '500'
  },
  multiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
    marginBottom: 6
  },
  addInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 4
  },
  addInlineBtnText: {
    ...Typography.bodySmMedium,
    fontSize: 12
  },
  multiRowWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8
  },
  removeFieldBtn: {
    width: 44,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center'
  },
  todayBtn: {
    height: 48,
    marginTop: 23,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  todayBtnText: {
    ...Typography.bodySmMedium,
    fontSize: 12
  },
  notesContainer: {
    marginBottom: 8
  },
  notesLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6
  },
  notesLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '500'
  },
  notesCounter: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11
  },
  notesInput: {
    minHeight: 96,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 12,
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    lineHeight: 20
  },
  notesError: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    marginTop: 4
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.xl
  },
  cancelBtn: {
    flex: 1
  },
  saveBtn: {
    flex: 1.5
  },
  closingStripeContainer: {
    alignItems: 'center'
  }
});