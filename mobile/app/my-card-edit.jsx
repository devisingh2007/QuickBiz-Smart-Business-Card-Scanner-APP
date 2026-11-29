import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { InputField } from '@/components/ui/InputField';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { BorderRadius, Palette, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiService } from '@/services/api.service';
import {
  ACCENT_COLOR_OPTIONS,
  buildProfileCardQrPayload,
  createEmptyProfileCard,
  QR_BLOCK_LENGTH,
  QR_WARN_LENGTH,
  validateProfileCardForm,
} from '@/services/my-card.helpers';
import { myCardStore } from '@/services/my-card.store';

export default function MyCardEditScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const [initializing, setInitializing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [company, setCompany] = useState('');
  const [phones, setPhones] = useState([{ value: '', label: 'Mobile' }]);
  const [emails, setEmails] = useState([{ value: '', label: 'Work' }]);
  const [websites, setWebsites] = useState([{ value: '', label: 'Website' }]);
  const [officeAddress, setOfficeAddress] = useState('');
  const [note, setNote] = useState('');
  const [accentColor, setAccentColor] = useState('primary');
  const [sharePrefs, setSharePrefs] = useState(() => createEmptyProfileCard().sharePrefs);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const existing = await myCardStore.getCard();
        if (!active) return;
        const user = apiService.getUser();
        const base = existing || createEmptyProfileCard({ name: user?.name || '', email: user?.email || '' });
        setName(base.name || '');
        setDesignation(base.designation || '');
        setCompany(base.company || '');
        setPhones(base.phones && base.phones.length > 0 ? base.phones : [{ value: '', label: 'Mobile' }]);
        setEmails(base.emails && base.emails.length > 0 ? base.emails : [{ value: '', label: 'Work' }]);
        setWebsites(base.websites && base.websites.length > 0 ? base.websites : [{ value: '', label: 'Website' }]);
        setOfficeAddress(base.officeAddress || '');
        setNote(base.note || '');
        setAccentColor(base.accentColor || 'primary');
        setSharePrefs(base.sharePrefs || createEmptyProfileCard().sharePrefs);
      } finally {
        if (active) setInitializing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const draftCard = useMemo(
    () => ({
      name,
      designation,
      company,
      phones,
      emails,
      websites,
      officeAddress,
      note,
      accentColor,
      sharePrefs,
    }),
    [name, designation, company, phones, emails, websites, officeAddress, note, accentColor, sharePrefs]
  );

  const qrPreview = useMemo(() => buildProfileCardQrPayload(draftCard), [draftCard]);

  const togglePref = (key) => {
    setSharePrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const updateListItem = (setter, list, index, field, val) => {
    const next = list.map((item, idx) => (idx === index ? { ...item, [field]: val } : item));
    setter(next);
  };

  const addListItem = (setter, list, defaultLabel) => {
    if (list.length >= 5) return;
    setter([...list, { value: '', label: defaultLabel }]);
  };

  const removeListItem = (setter, list, index, defaultLabel) => {
    if (list.length <= 1) {
      setter([{ value: '', label: defaultLabel }]);
      return;
    }
    setter(list.filter((_, idx) => idx !== index));
  };

  const handleSave = async () => {
    const { isValid, errors: formErrors } = validateProfileCardForm(draftCard);
    setErrors(formErrors);
    if (!isValid) {
      Alert.alert('Check Card Details', Object.values(formErrors)[0]);
      return;
    }

    setSaving(true);
    try {
      await myCardStore.saveCard(draftCard);
      router.replace('/my-card');
    } catch (err) {
      Alert.alert('Save Failed', err?.message || 'Could not save your digital card.');
    } finally {
      setSaving(false);
    }
  };

  const renderQrSwitch = (prefKey, label) => (
    <View style={styles.switchRow}>
      <Text style={[styles.switchLabel, { color: colors.textSecondary }]}>Include in QR</Text>
      <Switch
        value={Boolean(sharePrefs[prefKey])}
        onValueChange={() => togglePref(prefKey)}
        trackColor={{ false: isDark ? colors.border : '#D1D5DB', true: Palette.primary }}
        thumbColor="#FFFFFF"
        accessibilityLabel={`Include ${label} in QR code`}
      />
    </View>
  );

  if (initializing) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={Palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.navBar, { borderBottomColor: colors.borderSoft }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.navBtn}>
          <IconSymbol name="chevron.left" size={20} color={colors.textPrimary} />
          <Text style={[styles.backLabel, { color: colors.textPrimary }]}>Cancel</Text>
        </TouchableOpacity>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Edit My Card</Text>
        <View style={{ width: 58 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Live QR Preview Panel (Always White QR Quiet Zone) */}
          <View style={[styles.qrPreviewCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.qrPreviewBox}>
              {qrPreview.status === 'ok' || qrPreview.status === 'warn' ? (
                <QRCode
                  value={qrPreview.vcard}
                  size={120}
                  ecl="M"
                  color="#000000"
                  backgroundColor="#FFFFFF"
                  quietZone={6}
                />
              ) : (
                <View style={styles.qrPlaceholder}>
                  <IconSymbol
                    name={qrPreview.status === 'blocked' ? 'exclamationmark.triangle.fill' : 'qrcode.viewfinder'}
                    size={28}
                    color={qrPreview.status === 'blocked' ? Palette.error : Palette.stone}
                  />
                </View>
              )}
            </View>

            <View style={styles.qrPreviewMeta}>
              <Text style={[styles.qrPreviewHeading, { color: colors.textPrimary }]}>Live QR Preview</Text>
              <Text
                style={[
                  styles.charCounter,
                  {
                    color:
                      qrPreview.status === 'blocked'
                        ? Palette.error
                        : qrPreview.status === 'warn'
                        ? Palette.warning
                        : colors.textSecondary,
                  },
                ]}
              >
                {qrPreview.length} / {QR_BLOCK_LENGTH} characters (warn &gt; {QR_WARN_LENGTH})
              </Text>
              {qrPreview.warningMessage ? (
                <Text
                  style={[
                    styles.qrWarningMsg,
                    { color: qrPreview.status === 'blocked' ? Palette.error : Palette.warning },
                  ]}
                >
                  {qrPreview.warningMessage}
                </Text>
              ) : (
                <Text style={[styles.qrOkMsg, { color: Palette.success }]}>
                  Compact QR payload ready for fast scanning.
                </Text>
              )}
            </View>
          </View>

          {/* Accent Color Picker */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>CARD ACCENT COLOR</Text>
            <View style={styles.swatchRow}>
              {ACCENT_COLOR_OPTIONS.map((opt) => {
                const isSelected = accentColor === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setAccentColor(opt.key)}
                    style={[
                      styles.swatchOuter,
                      isSelected && { borderColor: colors.textPrimary, borderWidth: 2 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Accent color ${opt.label}`}
                  >
                    <View style={[styles.swatchCircle, { backgroundColor: opt.hex }]}>
                      {isSelected ? <IconSymbol name="checkmark" size={14} color="#FFFFFF" /> : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Identity Fields */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <InputField
              label="Full Name *"
              placeholder="e.g. Priya Sharma"
              value={name}
              onChangeText={setName}
              maxLength={100}
              error={errors.name}
            />
            <Text style={[styles.helperHint, { color: colors.textMuted }]}>
              Required for generating your digital card QR code.
            </Text>

            <View style={styles.fieldWithToggle}>
              <InputField
                label="Job Title / Designation"
                placeholder="e.g. Principal Product Engineer"
                value={designation}
                onChangeText={setDesignation}
                maxLength={100}
                error={errors.designation}
                containerStyle={{ marginBottom: 6 }}
              />
              {renderQrSwitch('designation', 'designation')}
            </View>

            <View style={styles.fieldWithToggle}>
              <InputField
                label="Company"
                placeholder="e.g. Horizon Labs"
                value={company}
                onChangeText={setCompany}
                maxLength={100}
                error={errors.company}
                containerStyle={{ marginBottom: 6 }}
              />
              {renderQrSwitch('company', 'company')}
            </View>
          </View>

          {/* Phones */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.groupHeader}>
              <Text style={[styles.groupTitle, { color: colors.textPrimary }]}>Phone Numbers (max 5)</Text>
              {renderQrSwitch('phones', 'phones')}
            </View>
            {errors.phones ? <Text style={[styles.inlineError, { color: Palette.error }]}>{errors.phones}</Text> : null}
            {phones.map((item, idx) => (
              <View key={`phone-${idx}`} style={styles.dynamicRow}>
                <View style={{ width: 92 }}>
                  <InputField
                    placeholder="Label"
                    value={item.label || ''}
                    onChangeText={(v) => updateListItem(setPhones, phones, idx, 'label', v)}
                    maxLength={30}
                    containerStyle={{ marginBottom: 8 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <InputField
                    placeholder="+1 415 555 0198"
                    value={item.value || ''}
                    onChangeText={(v) => updateListItem(setPhones, phones, idx, 'value', v)}
                    keyboardType="phone-pad"
                    maxLength={30}
                    containerStyle={{ marginBottom: 8 }}
                  />
                </View>
                <TouchableOpacity
                  onPress={() => removeListItem(setPhones, phones, idx, 'Mobile')}
                  style={styles.removeBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Remove phone number"
                >
                  <IconSymbol name="minus.circle.fill" size={20} color={Palette.error} />
                </TouchableOpacity>
              </View>
            ))}
            {phones.length < 5 ? (
              <TouchableOpacity
                onPress={() => addListItem(setPhones, phones, 'Work')}
                style={styles.addRowBtn}
              >
                <IconSymbol name="plus" size={14} color={Palette.primary} />
                <Text style={styles.addRowText}>Add Phone</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Emails */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.groupHeader}>
              <Text style={[styles.groupTitle, { color: colors.textPrimary }]}>Email Addresses (max 5)</Text>
              {renderQrSwitch('emails', 'emails')}
            </View>
            {errors.emails ? <Text style={[styles.inlineError, { color: Palette.error }]}>{errors.emails}</Text> : null}
            {emails.map((item, idx) => (
              <View key={`email-${idx}`} style={styles.dynamicRow}>
                <View style={{ width: 92 }}>
                  <InputField
                    placeholder="Label"
                    value={item.label || ''}
                    onChangeText={(v) => updateListItem(setEmails, emails, idx, 'label', v)}
                    maxLength={30}
                    containerStyle={{ marginBottom: 8 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <InputField
                    placeholder="you@company.com"
                    value={item.value || ''}
                    onChangeText={(v) => updateListItem(setEmails, emails, idx, 'value', v)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    maxLength={100}
                    containerStyle={{ marginBottom: 8 }}
                  />
                </View>
                <TouchableOpacity
                  onPress={() => removeListItem(setEmails, emails, idx, 'Work')}
                  style={styles.removeBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Remove email address"
                >
                  <IconSymbol name="minus.circle.fill" size={20} color={Palette.error} />
                </TouchableOpacity>
              </View>
            ))}
            {emails.length < 5 ? (
              <TouchableOpacity
                onPress={() => addListItem(setEmails, emails, 'Personal')}
                style={styles.addRowBtn}
              >
                <IconSymbol name="plus" size={14} color={Palette.primary} />
                <Text style={styles.addRowText}>Add Email</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Websites */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.groupHeader}>
              <Text style={[styles.groupTitle, { color: colors.textPrimary }]}>Websites (max 5)</Text>
              {renderQrSwitch('websites', 'websites')}
            </View>
            {errors.websites ? (
              <Text style={[styles.inlineError, { color: Palette.error }]}>{errors.websites}</Text>
            ) : null}
            {websites.map((item, idx) => (
              <View key={`web-${idx}`} style={styles.dynamicRow}>
                <View style={{ width: 92 }}>
                  <InputField
                    placeholder="Label"
                    value={item.label || ''}
                    onChangeText={(v) => updateListItem(setWebsites, websites, idx, 'label', v)}
                    maxLength={30}
                    containerStyle={{ marginBottom: 8 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <InputField
                    placeholder="https://yoursite.com"
                    value={item.value || ''}
                    onChangeText={(v) => updateListItem(setWebsites, websites, idx, 'value', v)}
                    keyboardType="url"
                    autoCapitalize="none"
                    maxLength={200}
                    containerStyle={{ marginBottom: 8 }}
                  />
                </View>
                <TouchableOpacity
                  onPress={() => removeListItem(setWebsites, websites, idx, 'Website')}
                  style={styles.removeBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Remove website"
                >
                  <IconSymbol name="minus.circle.fill" size={20} color={Palette.error} />
                </TouchableOpacity>
              </View>
            ))}
            {websites.length < 5 ? (
              <TouchableOpacity
                onPress={() => addListItem(setWebsites, websites, 'Portfolio')}
                style={styles.addRowBtn}
              >
                <IconSymbol name="plus" size={14} color={Palette.primary} />
                <Text style={styles.addRowText}>Add Website</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Optional Address & Tagline (default excluded from QR to stay compact) */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.fieldWithToggle}>
              <InputField
                label="Office Address"
                placeholder="e.g. 100 Market St, San Francisco, CA"
                value={officeAddress}
                onChangeText={setOfficeAddress}
                maxLength={200}
                error={errors.officeAddress}
                containerStyle={{ marginBottom: 6 }}
              />
              {renderQrSwitch('officeAddress', 'office address')}
            </View>

            <View style={styles.fieldWithToggle}>
              <InputField
                label="Tagline / Note (max 120 chars)"
                placeholder="e.g. Building AI-native developer tools"
                value={note}
                onChangeText={setNote}
                maxLength={120}
                error={errors.note}
                containerStyle={{ marginBottom: 6 }}
              />
              {renderQrSwitch('note', 'tagline/note')}
            </View>
          </View>

          <PrimaryButton
            title={saving ? 'Saving Card...' : 'Save Digital Card'}
            onPress={handleSave}
            loading={saving}
            style={styles.saveBtn}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  navBtn: { flexDirection: 'row', alignItems: 'center', minWidth: 64 },
  backLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 14, marginLeft: 4, fontWeight: '500' },
  navTitle: { fontFamily: Typography.fontFamily.sans, fontSize: 15, fontWeight: '600' },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 14 },
  qrPreviewCard: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  qrPreviewBox: {
    backgroundColor: '#FFFFFF',
    padding: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EDEDED',
  },
  qrPlaceholder: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAFAFA',
    borderRadius: 6,
  },
  qrPreviewMeta: { flex: 1, gap: 4 },
  qrPreviewHeading: { fontFamily: Typography.fontFamily.sans, fontSize: 15, fontWeight: '700' },
  charCounter: { fontFamily: Typography.fontFamily.sans, fontSize: 12, fontWeight: '600' },
  qrWarningMsg: { fontFamily: Typography.fontFamily.sans, fontSize: 12, lineHeight: 16 },
  qrOkMsg: { fontFamily: Typography.fontFamily.sans, fontSize: 12, lineHeight: 16 },
  sectionCard: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 14,
  },
  sectionLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 10,
  },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  swatchOuter: { padding: 3, borderRadius: 20, borderWidth: 1, borderColor: 'transparent' },
  swatchCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperHint: { fontFamily: Typography.fontFamily.sans, fontSize: 11.5, marginTop: -8, marginBottom: 12 },
  fieldWithToggle: { marginBottom: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  switchLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 12, fontWeight: '500' },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  groupTitle: { fontFamily: Typography.fontFamily.sans, fontSize: 13.5, fontWeight: '700' },
  inlineError: { fontFamily: Typography.fontFamily.sans, fontSize: 12, marginBottom: 8 },
  dynamicRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  removeBtn: { height: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  addRowBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  addRowText: { fontFamily: Typography.fontFamily.sans, fontSize: 13, fontWeight: '600', color: Palette.primary },
  saveBtn: { marginTop: 4 },
});
