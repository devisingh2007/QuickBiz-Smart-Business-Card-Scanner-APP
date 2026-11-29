import * as Brightness from 'expo-brightness';
import * as Clipboard from 'expo-clipboard';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import ViewShot, { captureRef } from 'react-native-view-shot';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { BorderRadius, Palette, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { exportService } from '@/services/export.service';
import {
  buildProfileCardQrPayload,
  DEFAULT_SHARE_PREFS,
  formatProfileCardAsText,
  getAccentHex,
  QR_BLOCK_LENGTH,
} from '@/services/my-card.helpers';
import { myCardStore } from '@/services/my-card.store';

const QR_KEEP_AWAKE_TAG = 'quickbiz-my-card-qr';

export default function MyCardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const cardShotRef = useRef(null);
  const previousBrightnessRef = useRef(null);

  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isQrFullscreen, setIsQrFullscreen] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);

  const loadCard = useCallback(async () => {
    setLoading(true);
    try {
      const local = await myCardStore.getCard();
      setCard(local);
      const synced = await myCardStore.syncWithCloud();
      if (synced) {
        setCard(synced);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadCard();
    }, [loadCard])
  );

  const qrResult = useMemo(() => buildProfileCardQrPayload(card), [card]);
  const accentHex = useMemo(() => getAccentHex(card?.accentColor), [card?.accentColor]);

  const restoreDisplaySettings = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      await deactivateKeepAwake(QR_KEEP_AWAKE_TAG);
    } catch {
      // Ignore keep-awake release error
    }
    if (previousBrightnessRef.current !== null) {
      const prev = previousBrightnessRef.current;
      previousBrightnessRef.current = null;
      try {
        await Brightness.setBrightnessAsync(prev);
      } catch {
        // Ignore brightness permission error silently
      }
    }
  }, []);

  const openQrFullscreen = async () => {
    if (qrResult.status === 'empty') {
      Alert.alert('Name Required', 'Please add your name before displaying your QR code.');
      return;
    }
    if (qrResult.status === 'blocked') {
      Alert.alert(
        'QR Too Dense',
        qrResult.warningMessage || `Payload exceeds ${QR_BLOCK_LENGTH} characters. Edit your card to trim fields.`
      );
      return;
    }
    setIsQrFullscreen(true);
  };

  const closeQrFullscreen = useCallback(() => {
    setIsQrFullscreen(false);
    restoreDisplaySettings();
  }, [restoreDisplaySettings]);

  useEffect(() => {
    if (!isQrFullscreen || Platform.OS === 'web') {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        await activateKeepAwakeAsync(QR_KEEP_AWAKE_TAG);
      } catch {
        // Ignore keep-awake failure silently
      }
      try {
        const current = await Brightness.getBrightnessAsync();
        if (!cancelled) {
          previousBrightnessRef.current = current;
          await Brightness.setBrightnessAsync(1);
        }
      } catch {
        // Ignore brightness permission failures silently
      }
    })();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        restoreDisplaySettings();
      } else if (nextState === 'active' && isQrFullscreen) {
        activateKeepAwakeAsync(QR_KEEP_AWAKE_TAG).catch(() => {});
        Brightness.getBrightnessAsync()
          .then((curr) => {
            if (previousBrightnessRef.current === null) {
              previousBrightnessRef.current = curr;
            }
            return Brightness.setBrightnessAsync(1);
          })
          .catch(() => {});
      }
    });

    return () => {
      cancelled = true;
      appStateSub.remove();
      restoreDisplaySettings();
    };
  }, [isQrFullscreen, restoreDisplaySettings]);

  const swipeDownResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => gestureState.dy > 16 && Math.abs(gestureState.dx) < 30,
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dy > 45) {
            closeQrFullscreen();
          }
        },
      }),
    [closeQrFullscreen]
  );

  const handleShareImage = async () => {
    if (!card || !cardShotRef.current) return;
    if (Platform.OS === 'web') {
      Alert.alert('Unavailable on Web', 'Card image capture sharing is supported on iOS and Android.');
      return;
    }
    setSharingImage(true);
    try {
      const uri = await captureRef(cardShotRef, {
        format: 'png',
        quality: 1.0,
        result: 'tmpfile',
      });
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert('Sharing Unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle: 'Share Digital Business Card',
      });
    } catch (err) {
      Alert.alert('Share Failed', err?.message || 'Unable to capture card image.');
    } finally {
      setSharingImage(false);
    }
  };

  const handleShareVcf = async () => {
    if (!card) return;
    try {
      const prefs = { ...DEFAULT_SHARE_PREFS, ...(card.sharePrefs || {}) };
      await exportService.shareContactVCard({
        name: card.name,
        designation: prefs.designation ? card.designation : '',
        company: prefs.company ? card.company : '',
        phones: prefs.phones ? card.phones : [],
        emails: prefs.emails ? card.emails : [],
        websites: prefs.websites ? card.websites : [],
        officeAddress: prefs.officeAddress ? card.officeAddress : '',
        notes: prefs.note ? card.note : '',
      });
    } catch (err) {
      Alert.alert('Export Failed', err?.message || 'Unable to share vCard.');
    }
  };

  const handleCopyText = async () => {
    const text = formatProfileCardAsText(card);
    if (!text) return;
    await Clipboard.setStringAsync(text);
    Alert.alert('Copied', 'Your contact details have been copied to the clipboard.');
  };

  const hasCard = Boolean(card && card.name && card.name.trim());

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      {/* Navigation Bar */}
      <View style={[styles.navBar, { borderBottomColor: colors.borderSoft }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.navBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <IconSymbol name="chevron.left" size={20} color={colors.textPrimary} />
          <Text style={[styles.backLabel, { color: colors.textPrimary }]}>Back</Text>
        </TouchableOpacity>

        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>My Digital Card</Text>

        {hasCard ? (
          <TouchableOpacity
            onPress={() => router.push('/my-card-edit')}
            style={styles.editBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Edit digital card"
          >
            <Text style={styles.editLabel}>Edit</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 42 }} />
        )}
      </View>

      {loading && !card ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={Palette.primary} size="small" />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Loading your card...</Text>
        </View>
      ) : !hasCard ? (
        <ScrollView contentContainerStyle={styles.emptyContainer}>
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}
          >
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.surfaceCream, borderColor: colors.borderBeige },
              ]}
            >
              <IconSymbol name="qrcode.viewfinder" size={28} color={Palette.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Create your card</Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
              Build your personal digital business card once and share a scannable QR code with anyone —
              works completely offline and lets you control which fields are shared.
            </Text>
            <PrimaryButton
              title="Create My Card"
              onPress={() => router.push('/my-card-edit')}
              style={styles.createBtn}
            />
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Capturable High-Contrast Editorial Business Card (Always clean white card quiet zone) */}
          <ViewShot ref={cardShotRef} options={{ format: 'png', quality: 1.0 }} style={styles.cardShotWrap}>
            <View style={[styles.digitalCard, { borderColor: Palette.hairline }]}>
              <View style={[styles.cardAccentBar, { backgroundColor: accentHex }]} />

              <View style={styles.cardBody}>
                <View style={styles.cardTopRow}>
                  <View style={styles.cardIdentity}>
                    {card.company ? (
                      <Text style={[styles.cardCompanyEyebrow, { color: accentHex }]} numberOfLines={1}>
                        {card.company.toUpperCase()}
                      </Text>
                    ) : null}
                    <Text style={styles.cardName}>{card.name}</Text>
                    {card.designation ? <Text style={styles.cardRole}>{card.designation}</Text> : null}
                    {card.note ? <Text style={styles.cardNote}>{card.note}</Text> : null}
                  </View>
                </View>

                <View style={styles.cardDivider} />

                <View style={styles.cardBottomRow}>
                  <View style={styles.cardLinesCol}>
                    {(card.phones || []).slice(0, 3).map((p, i) => (
                      <View key={`ph-${i}`} style={styles.cardContactLine}>
                        <IconSymbol name="phone.fill" size={13} color={accentHex} />
                        <Text style={styles.cardContactText} numberOfLines={1}>
                          {p.value}
                        </Text>
                      </View>
                    ))}
                    {(card.emails || []).slice(0, 2).map((e, i) => (
                      <View key={`em-${i}`} style={styles.cardContactLine}>
                        <IconSymbol name="envelope.fill" size={13} color={accentHex} />
                        <Text style={styles.cardContactText} numberOfLines={1}>
                          {e.value}
                        </Text>
                      </View>
                    ))}
                    {(card.websites || []).slice(0, 2).map((w, i) => (
                      <View key={`web-${i}`} style={styles.cardContactLine}>
                        <IconSymbol name="globe" size={13} color={accentHex} />
                        <Text style={styles.cardContactText} numberOfLines={1}>
                          {w.value}
                        </Text>
                      </View>
                    ))}
                    {card.officeAddress ? (
                      <View style={styles.cardContactLine}>
                        <IconSymbol name="location.fill" size={13} color={accentHex} />
                        <Text style={styles.cardContactText} numberOfLines={2}>
                          {card.officeAddress}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* QR box is strictly black-on-white regardless of app theme */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={openQrFullscreen}
                    style={styles.qrFrame}
                    accessibilityRole="button"
                    accessibilityLabel="Show QR code full screen"
                  >
                    {qrResult.status === 'ok' || qrResult.status === 'warn' ? (
                      <QRCode
                        value={qrResult.vcard}
                        size={112}
                        ecl="M"
                        color="#000000"
                        backgroundColor="#FFFFFF"
                        quietZone={6}
                      />
                    ) : (
                      <View style={styles.qrBlockedBox}>
                        <IconSymbol name="exclamationmark.triangle.fill" size={22} color={Palette.error} />
                        <Text style={styles.qrBlockedMiniText}>QR Blocked</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>

                <View style={styles.cardFooterStamp}>
                  <View style={[styles.stampDot, { backgroundColor: accentHex }]} />
                  <Text style={styles.stampLabel}>QuickBiz Digital Card</Text>
                </View>
              </View>
            </View>
          </ViewShot>

          {/* QR Length Guidance */}
          {qrResult.status === 'warn' ? (
            <View style={[styles.bannerBox, { backgroundColor: Palette.warningLight, borderColor: Palette.warning }]}>
              <IconSymbol name="exclamationmark.triangle.fill" size={16} color={Palette.warning} />
              <Text style={[styles.bannerText, { color: '#78350F' }]}>
                {qrResult.warningMessage} ({qrResult.length} chars)
              </Text>
            </View>
          ) : null}

          {qrResult.status === 'blocked' ? (
            <View style={[styles.bannerBox, { backgroundColor: Palette.errorLight, borderColor: Palette.error }]}>
              <IconSymbol name="exclamationmark.triangle.fill" size={16} color={Palette.error} />
              <Text style={[styles.bannerText, { color: '#7F1D1D' }]}>{qrResult.warningMessage}</Text>
            </View>
          ) : null}

          {/* Primary Actions */}
          <View style={styles.primaryActions}>
            <PrimaryButton
              title="Show QR Full Screen"
              onPress={openQrFullscreen}
              disabled={qrResult.status === 'blocked' || qrResult.status === 'empty'}
              icon={<IconSymbol name="qrcode.viewfinder" size={18} color="#FFFFFF" />}
            />
            <SecondaryButton
              title="Edit Card & QR Privacy"
              onPress={() => router.push('/my-card-edit')}
              variant="cream"
              icon={<IconSymbol name="pencil" size={16} color={colors.textPrimary} />}
            />
          </View>

          {/* Share Options */}
          <View style={styles.shareSection}>
            <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>SHARE CARD</Text>
            <View style={styles.shareTilesRow}>
              <TouchableOpacity
                style={[styles.shareTile, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                onPress={handleShareImage}
                disabled={sharingImage}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Share card as image"
              >
                {sharingImage ? (
                  <ActivityIndicator size="small" color={Palette.primary} />
                ) : (
                  <IconSymbol name="photo.fill" size={20} color={Palette.primary} />
                )}
                <Text style={[styles.shareTileLabel, { color: colors.textPrimary }]}>Card Image</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.shareTile, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                onPress={handleShareVcf}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Share as vCard file"
              >
                <IconSymbol name="square.and.arrow.up" size={20} color={Palette.primary} />
                <Text style={[styles.shareTileLabel, { color: colors.textPrimary }]}>vCard (.vcf)</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.shareTile, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                onPress={handleCopyText}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Copy contact details as text"
              >
                <IconSymbol name="doc.on.doc.fill" size={20} color={Palette.primary} />
                <Text style={[styles.shareTileLabel, { color: colors.textPrimary }]}>Copy Text</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      )}

      {/* Full-Screen Bright White QR Modal */}
      <Modal
        visible={isQrFullscreen}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={closeQrFullscreen}
      >
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
        <Pressable style={styles.fullscreenModal} onPress={closeQrFullscreen} {...swipeDownResponder.panHandlers}>
          <View style={styles.fullscreenInner}>
            <View style={styles.fullscreenQrWrap}>
              {qrResult.vcard ? (
                <QRCode
                  value={qrResult.vcard}
                  size={260}
                  ecl="M"
                  color="#000000"
                  backgroundColor="#FFFFFF"
                  quietZone={16}
                />
              ) : null}
            </View>
            <Text style={styles.fullscreenName}>{card?.name}</Text>
            {card?.designation || card?.company ? (
              <Text style={styles.fullscreenSub}>
                {[card?.designation, card?.company].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            <Text style={styles.fullscreenHint}>Tap anywhere or swipe down to close</Text>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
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
  editBtn: { paddingHorizontal: 8, paddingVertical: 4, minWidth: 42, alignItems: 'flex-end' },
  editLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 14, color: Palette.primary, fontWeight: '600' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { fontFamily: Typography.fontFamily.sans, fontSize: 13 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontFamily: Typography.fontFamily.serif, fontSize: 22, fontWeight: '700', marginBottom: 8 },
  emptyDesc: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  createBtn: { width: '100%' },
  scrollContent: { padding: 20, paddingBottom: 40 },
  cardShotWrap: { backgroundColor: '#FFFFFF', borderRadius: 16 },
  digitalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  cardAccentBar: { height: 8, width: '100%' },
  cardBody: { padding: 20 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardIdentity: { flex: 1 },
  cardCompanyEyebrow: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  cardName: {
    fontFamily: Typography.fontFamily.serif,
    fontSize: 24,
    fontWeight: '700',
    color: '#1F1F1F',
  },
  cardRole: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    color: '#4A4A4A',
    marginTop: 3,
    fontWeight: '500',
  },
  cardNote: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    color: '#6A6A6A',
    marginTop: 6,
    fontStyle: 'italic',
  },
  cardDivider: { height: 1, backgroundColor: '#EDEDED', marginVertical: 14 },
  cardBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cardLinesCol: { flex: 1, gap: 6 },
  cardContactLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardContactText: { fontFamily: Typography.fontFamily.sans, fontSize: 12.5, color: '#2C2C2C', flexShrink: 1 },
  qrFrame: {
    padding: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EDEDED',
  },
  qrBlockedBox: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: 6,
    gap: 6,
  },
  qrBlockedMiniText: { fontFamily: Typography.fontFamily.sans, fontSize: 11, fontWeight: '600', color: Palette.error },
  cardFooterStamp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
  },
  stampDot: { width: 6, height: 6, borderRadius: 3 },
  stampLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 10.5, color: '#8A8A8A', fontWeight: '600' },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginTop: 14,
  },
  bannerText: { fontFamily: Typography.fontFamily.sans, fontSize: 12.5, fontWeight: '500', flex: 1 },
  primaryActions: { marginTop: 18, gap: 10 },
  shareSection: { marginTop: 26 },
  sectionHeader: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 10,
  },
  shareTilesRow: { flexDirection: 'row', gap: 10 },
  shareTile: {
    flex: 1,
    height: 76,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  shareTileLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 12, fontWeight: '600' },
  fullscreenModal: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  fullscreenInner: { alignItems: 'center', width: '100%' },
  fullscreenQrWrap: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDEDED',
    marginBottom: 24,
  },
  fullscreenName: {
    fontFamily: Typography.fontFamily.serif,
    fontSize: 26,
    fontWeight: '700',
    color: '#1F1F1F',
    textAlign: 'center',
  },
  fullscreenSub: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    color: '#4A4A4A',
    marginTop: 6,
    textAlign: 'center',
  },
  fullscreenHint: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12.5,
    color: '#8A8A8A',
    marginTop: 28,
  },
});
