import { PreviewCropOverlay, } from '@/components/PreviewCropOverlay';
import { DarkButton, } from '@/components/ui/DarkButton';
import { IconSymbol, } from '@/components/ui/icon-symbol';
import { PrimaryButton, } from '@/components/ui/PrimaryButton';
import { SunsetStripe, } from '@/components/ui/SunsetStripe';
import { BorderRadius, Spacing, Typography, } from '@/constants/theme';
import { getDefaultCategory, useDefaultCategory, } from '@/hooks/use-default-category';
import { documentScannerService, isSmartScannerAvailable, } from '@/services/document-scanner.service';
import { imageQualityService, } from '@/services/image-quality.service';
import { imageService, } from '@/services/image.service';
import { ocrService, } from '@/services/ocr.service';
import { parseQrPayload, } from '@/services/qr-parser.service';
import { computeContainLayout, computeImageCropRect, createDefaultCropBox, } from '@/utils/crop-math';
import { CameraView, useCameraPermissions, } from 'expo-camera';
import { File, } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { ImageManipulator, SaveFormat, } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter, } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState, } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View, } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, } from 'react-native-safe-area-context';
export default function ScanScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef(null);
  const qrScanLockRef = useRef(false);
  const rotatedTempUrisRef = useRef([]);
  const {
    defaultCategory
  } = useDefaultCategory();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanState, setScanState] = useState('scan');
  const [scanMode, setScanMode] = useState('ocr');
  const [qrPaused, setQrPaused] = useState(false);
  const [photoUri, setPhotoUri] = useState(null);
  const [flashOn, setFlashOn] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [isCropping, setIsCropping] = useState(false);
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);
  const [previewLayoutSize, setPreviewLayoutSize] = useState(null);
  const [previewImageSize, setPreviewImageSize] = useState(null);
  const [cropBox, setCropBox] = useState(null);
  const [imageQuality, setImageQuality] = useState(null);
  const [checkingQuality, setCheckingQuality] = useState(false);
  const smartScannerSupported = isSmartScannerAvailable();
  const isWebPlatform = Platform.OS === 'web';
  useFocusEffect(useCallback(() => {
    qrScanLockRef.current = false;
    setQrPaused(false);
  }, []));
  useEffect(() => {
    if (scanState !== 'preview' || !photoUri) {
      setImageQuality(null);
      setCheckingQuality(false);
      setPreviewImageSize(null);
      setIsCropping(false);
      setCropBox(null);
      return;
    }

    let cancelled = false;
    setCheckingQuality(true);

    if (Platform.OS !== 'web') {
      Image.getSize(
        photoUri,
        (width, height) => {
          if (!cancelled) setPreviewImageSize({ width, height });
        },
        () => {}
      );
    }

    imageQualityService
      .analyzeImageQuality(photoUri)
      .then(result => {
        if (!cancelled) setImageQuality(result);
      })
      .finally(() => {
        if (!cancelled) setCheckingQuality(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scanState, photoUri]);
  const handleEnterManually = async () => {
    const category = (await getDefaultCategory()) || defaultCategory;
    router.push({
      pathname: '/review',
      params: {
        category
      }
    });
  };
  const handlePickFromGallery = async () => {
    try {
      const {
        status
      } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Photo Library Access Required', 'QuickBiz requires permission to access your photo gallery to select business card images for on-device recognition.', [{
          text: 'Cancel',
          style: 'cancel'
        }, {
          text: 'Open Settings',
          onPress: () => Linking.openSettings()
        }]);
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 1
      });
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }
      const selectedUri = result.assets[0].uri;
      if (selectedUri) {
        clearRotatedTempFiles();
        setPhotoUri(selectedUri);
        setScanState('preview');
      }
    } catch (err) {
      console.warn('Gallery picker error:', err);
      Alert.alert('Gallery Error', 'Could not open photo library. Please try again or enter details manually.', [{
        text: 'Enter Manually',
        onPress: handleEnterManually
      }, {
        text: 'OK',
        style: 'default'
      }]);
    }
  };
  const handleCapture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.90,
        exif: true,
        skipProcessing: false
      });
      if (photo?.uri) {
        clearRotatedTempFiles();
        setPhotoUri(photo.uri);
        setScanState('preview');
      }
    } catch {
      Alert.alert('Capture Error', 'Failed to capture business card photo. Please enter details manually.', [{
        text: 'Enter Manually',
        onPress: handleEnterManually
      }, {
        text: 'Cancel',
        style: 'cancel'
      }]);
    }
  };
  const clearRotatedTempFiles = useCallback(() => {
    const uris = rotatedTempUrisRef.current;
    rotatedTempUrisRef.current = [];
    for (const uri of uris) {
      try {
        const f = new File(uri);
        if (f.exists) f.delete();
      } catch {
        // ignore temp cleanup failure
      }
    }
  }, []);
  const handleRotatePhoto = async () => {
    if (!photoUri || isRotating) return;
    setIsRotating(true);
    let ref = null;
    try {
      ref = await ImageManipulator.manipulate(photoUri).rotate(90).renderAsync();
      const saved = await ref.saveAsync({
        compress: 0.92,
        format: SaveFormat.JPEG
      });
      if (saved?.uri) {
        if (saved.uri !== photoUri) {
          rotatedTempUrisRef.current.push(saved.uri);
        }
        setPhotoUri(saved.uri);
      }
    } catch {
      Alert.alert('Rotate Failed', 'Could not rotate this image. You can still extract details directly.');
    } finally {
      try {
        if (ref && typeof ref.release === 'function') ref.release();
      } catch {}
      setIsRotating(false);
    }
  };
  const handleSmartScan = async () => {
    try {
      const result = await documentScannerService.scanCard();
      if (result.status === 'success' && result.uri) {
        clearRotatedTempFiles();
        setPhotoUri(result.uri);
        setScanState('preview');
      }
    } catch (err) {
      const code = err?.message || '';
      const message =
        code === 'SMART_SCAN_NATIVE_UNAVAILABLE'
          ? 'Smart Auto-Crop requires a built QuickBiz APK/development build with Google Play Services.'
          : 'Could not launch the Smart Edge Scanner. You can still use the standard shutter or Gallery crop.';
      Alert.alert('Smart Scanner Unavailable', message);
    }
  };
  const handleStartCrop = async () => {
    if (!photoUri || !previewLayoutSize) return;
    let imgSize = previewImageSize;
    if (!imgSize) {
      let tempRef = null;
      try {
        tempRef = await ImageManipulator.manipulate(photoUri).renderAsync();
        imgSize = { width: tempRef.width, height: tempRef.height };
        setPreviewImageSize(imgSize);
      } catch {
        Alert.alert('Crop Unavailable', 'Could not read photo dimensions for cropping.');
        return;
      } finally {
        try {
          if (tempRef && typeof tempRef.release === 'function') tempRef.release();
        } catch {}
      }
    }
    const layout = computeContainLayout(
      previewLayoutSize.width,
      previewLayoutSize.height,
      imgSize.width,
      imgSize.height
    );
    if (!layout) return;
    setCropBox(createDefaultCropBox(layout));
    setIsCropping(true);
  };
  const handleApplyCrop = async () => {
    if (!photoUri || !cropBox || !previewLayoutSize || !previewImageSize || isApplyingCrop) return;
    const layout = computeContainLayout(
      previewLayoutSize.width,
      previewLayoutSize.height,
      previewImageSize.width,
      previewImageSize.height
    );
    const cropRect = computeImageCropRect(cropBox, layout, previewImageSize.width, previewImageSize.height);
    if (!cropRect) return;

    setIsApplyingCrop(true);
    let croppedRef = null;
    try {
      croppedRef = await ImageManipulator.manipulate(photoUri).crop(cropRect).renderAsync();
      const saved = await croppedRef.saveAsync({
        compress: 0.92,
        format: SaveFormat.JPEG
      });
      if (saved?.uri) {
        if (saved.uri !== photoUri) {
          rotatedTempUrisRef.current.push(saved.uri);
        }
        setPhotoUri(saved.uri);
      }
      setIsCropping(false);
      setCropBox(null);
    } catch {
      Alert.alert('Crop Failed', 'Could not crop this card image cleanly.');
    } finally {
      try {
        if (croppedRef && typeof croppedRef.release === 'function') croppedRef.release();
      } catch {}
      setIsApplyingCrop(false);
    }
  };
  const handleRetake = () => {
    clearRotatedTempFiles();
    setIsCropping(false);
    setCropBox(null);
    setPhotoUri(null);
    setScanState('scan');
  };
  const toggleFlash = () => {
    setFlashOn(prev => !prev);
  };
  const toggleQrMode = () => {
    setScanMode(prev => {
      const next = prev === 'qr' ? 'ocr' : 'qr';
      qrScanLockRef.current = false;
      setQrPaused(false);
      return next;
    });
  };
  const handleBarcodeScanned = async scanningResult => {
    if (qrScanLockRef.current || qrPaused || scanMode !== 'qr') {
      return;
    }
    qrScanLockRef.current = true;
    setQrPaused(true);

    const parsedData = parseQrPayload(scanningResult?.data);
    if (!parsedData) {
      Alert.alert('Unsupported QR Code', 'This QR code does not contain recognized contact details (vCard, MECARD, email, phone, or website).', [{
        text: 'Scan again',
        onPress: () => {
          qrScanLockRef.current = false;
          setQrPaused(false);
        }
      }, {
        text: 'Use camera OCR instead',
        onPress: () => {
          qrScanLockRef.current = false;
          setQrPaused(false);
          setScanMode('ocr');
        }
      }]);
      return;
    }

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    const category = (await getDefaultCategory()) || defaultCategory;
    router.push({
      pathname: '/review',
      params: {
        name: parsedData.name || '',
        company: parsedData.company || '',
        designation: parsedData.designation || '',
        officeAddress: parsedData.officeAddress || '',
        notes: parsedData.notes || '',
        phonesJson: JSON.stringify(parsedData.phones || []),
        emailsJson: JSON.stringify(parsedData.emails || []),
        websitesJson: JSON.stringify(parsedData.websites || []),
        extractionQualityScore: String(parsedData.extractionQualityScore || 0),
        source: 'qr',
        category
      }
    });
  };
  const runOcrExtraction = async () => {
    if (!photoUri) return;
    setScanState('ocr');
    try {
      const {
        parsedData
      } = await ocrService.processImage(photoUri);
      let cardImageUri = '';
      if (await imageService.isSaveImagesEnabled()) {
        const savedImage = await imageService.saveCardImage(photoUri);
        if (savedImage) {
          cardImageUri = savedImage;
        }
      }
      const category = (await getDefaultCategory()) || defaultCategory;
      clearRotatedTempFiles();
      router.push({
        pathname: '/review',
        params: {
          name: parsedData.name || '',
          company: parsedData.company || '',
          designation: parsedData.designation || '',
          officeAddress: parsedData.officeAddress || '',
          phonesJson: JSON.stringify(parsedData.phones || []),
          emailsJson: JSON.stringify(parsedData.emails || []),
          websitesJson: JSON.stringify(parsedData.websites || []),
          extractionQualityScore: String(parsedData.extractionQualityScore || 0),
          source: 'ocr',
          category,
          ...(cardImageUri ? {
            cardImageUri
          } : {})
        }
      });
      setPhotoUri(null);
      setScanState('scan');
    } catch (error) {
      let alertTitle = "Couldn't Read Card";
      let alertMessage = "Couldn't read this business card clearly. Please retake the photo, choose another image from gallery, or enter details manually.";
      if (error.message === 'OCR_NATIVE_UNAVAILABLE') {
        alertTitle = 'Scanning Unavailable';
        alertMessage = 'Business card scanning is unavailable in this build. Please use the QuickBiz development/installed app.';
      } else if (error.message === 'OCR_NO_TEXT') {
        alertTitle = 'No Text Detected';
        alertMessage = 'No text could be found on this card. Please ensure the card is well lit, flat, and in sharp focus.';
      } else if (error.message === 'OCR_NOT_SUPPORTED_ON_WEB') {
        alertTitle = 'Not Supported on Web';
        alertMessage = 'Card scanning is not supported on web. Please enter details manually.';
      } else if (error.message === 'OCR_ENGINE_ERROR') {
        alertTitle = 'Recognition Engine Error';
        alertMessage = 'The on-device text recognition engine encountered an issue. Please retake the photo or select another image.';
      }
      Alert.alert(alertTitle, alertMessage, [{
        text: 'Choose from Gallery',
        onPress: async () => {
          setPhotoUri(null);
          setScanState('scan');
          await handlePickFromGallery();
        }
      }, {
        text: 'Enter Manually',
        onPress: async () => {
          await handleEnterManually();
          setPhotoUri(null);
          setScanState('scan');
        }
      }, {
        text: 'Retry OCR',
        onPress: () => setScanState('preview')
      }, {
        text: 'Retake',
        onPress: handleRetake
      }]);
    }
  };
  const handleUsePhoto = async () => {
    if (!photoUri) return;
    if (imageQuality?.status === 'blurry' && imageQuality?.severity === 'high') {
      Alert.alert(
        'Blurry Card Detected',
        'This photo appears blurred and text extraction may miss details. Retake steadily, crop tighter, or extract anyway?',
        [
          { text: 'Retake', onPress: handleRetake },
          { text: 'Crop Card', onPress: () => handleStartCrop() },
          { text: 'Extract Anyway', onPress: () => runOcrExtraction() }
        ]
      );
      return;
    }
    await runOcrExtraction();
  };
  const renderManualEntryLanding = (title, message) => <SafeAreaView style={[styles.container, {
    backgroundColor: '#11101C',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl
  }]}>
    <StatusBar barStyle="light-content" backgroundColor="#11101C" />
    <View style={[styles.fallbackIconCircle, {
      backgroundColor: '#252431',
      borderColor: 'rgba(255, 255, 255, 0.15)'
    }]}>
      <IconSymbol name="camera.fill" size={32} color="#FA520F" />
    </View>
    <Text style={[styles.fallbackTitle, {
      color: '#FFFFFF'
    }]}>{title}</Text>
    <Text style={[styles.fallbackSub, {
      color: '#D0D0D5'
    }]}>{message}</Text>

    <View style={{
      gap: Spacing.md,
      width: '100%',
      maxWidth: 280,
      alignItems: 'center'
    }}>
      <PrimaryButton title="Choose from Gallery" onPress={handlePickFromGallery} icon={<IconSymbol name="photo.on.rectangle" size={16} color="#FFFFFF" />} style={{
        width: '100%'
      }} />
      <DarkButton title="Enter Details Manually" onPress={handleEnterManually} style={{
        width: '100%'
      }} />
    </View>

    {!isWebPlatform && <TouchableOpacity onPress={requestPermission} style={{
      marginTop: Spacing.lg
    }}>
      <Text style={{
        color: '#FA520F',
        ...Typography.bodySmMedium
      }}>
        Grant Camera Permissions
      </Text>
    </TouchableOpacity>}
  </SafeAreaView>;
  if (isWebPlatform) {
    return renderManualEntryLanding('Manual & Gallery Mode', 'Direct camera scanning is unavailable in web browsers. You can select an existing card photo from gallery or enter details manually.');
  }
  if (!permission) {
    return <SafeAreaView style={[styles.container, {
      backgroundColor: '#11101C',
      justifyContent: 'center',
      alignItems: 'center'
    }]}>
      <StatusBar barStyle="light-content" backgroundColor="#11101C" />
      <ActivityIndicator size="small" color="#FA520F" />
      <Text style={[styles.loadingText, {
        color: '#D0D0D5'
      }]}>
        Initializing camera hardware...
      </Text>
    </SafeAreaView>;
  }
  if (!permission.granted) {
    return renderManualEntryLanding('Camera Permission Required', 'QuickBiz can scan cards using your camera or import photos directly from your device gallery.');
  }
  return <SafeAreaView style={[styles.container, {
    backgroundColor: '#11101C'
  }]} edges={['top', 'left', 'right']}>
    <StatusBar barStyle="light-content" backgroundColor="#11101C" />

    {/* 1. Top Header */}
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.back()} style={styles.headerBackBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Go back">
        <IconSymbol name="arrow.left" size={20} color="#FFFFFF" />
      </TouchableOpacity>

      <Text style={styles.headerTitle}>Scanner</Text>

      <TouchableOpacity onPress={() => router.push('/(tabs)/settings')} style={styles.headerUserBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Account settings">
        <IconSymbol name="person.fill" size={17} color="#D0D0D5" />
      </TouchableOpacity>
    </View>

    {/* 2. Main Viewport / Camera / Preview / OCR */}
    {scanState === 'scan' && <View style={styles.scannerBody}>
      {/* Live Camera View */}
      <View style={styles.cameraWrapper}>
        <CameraView style={StyleSheet.absoluteFill} ref={cameraRef} enableTorch={flashOn} barcodeScannerSettings={scanMode === 'qr' ? {
        barcodeTypes: ['qr']
      } : undefined} onBarcodeScanned={scanMode === 'qr' && !qrPaused ? handleBarcodeScanned : undefined} />

        {/* Dark Camera Overlay with Detection Frame & Top Controls */}
        <View pointerEvents="box-none" style={styles.cameraOverlay}>
          {/* Top Scanner Controls Bar */}
          <View style={styles.topControlsRow}>
            {/* Left: Close / Reset button */}
            <TouchableOpacity onPress={() => router.back()} style={styles.topControlCircle} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel="Close scanner">
              <IconSymbol name="xmark" size={16} color="#FFFFFF" />
            </TouchableOpacity>

            {/* Center: Mode status pill */}
            <View style={styles.autoDetectPill}>
              <IconSymbol name={scanMode === 'qr' ? 'qrcode.viewfinder' : 'sparkles'} size={13} color="#FA520F" />
              <Text style={styles.autoDetectText}>{scanMode === 'qr' ? 'QR SCANNER' : 'ON-DEVICE OCR'}</Text>
            </View>

            {/* Right: QR Mode toggle + Flash toggle */}
            <View style={styles.topRightControls}>
              <TouchableOpacity onPress={toggleQrMode} style={[styles.qrTogglePill, scanMode === 'qr' && styles.topControlActive]} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={scanMode === 'qr' ? 'Switch to Card OCR mode' : 'Switch to QR mode'}>
                <IconSymbol name="qrcode" size={15} color={scanMode === 'qr' ? '#FA520F' : '#FFFFFF'} />
                <Text style={[styles.qrToggleText, scanMode === 'qr' && {
                color: '#FA520F'
              }]}>QR</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={toggleFlash} style={[styles.topControlCircle, flashOn && styles.topControlActive]} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={flashOn ? 'Turn off flash' : 'Turn on flash'}>
                <IconSymbol name={flashOn ? 'bolt.fill' : 'bolt.slash.fill'} size={16} color={flashOn ? '#FA520F' : '#FFFFFF'} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Status Indicator Pill */}
          <View style={styles.statusPillWrapper}>
            <View style={styles.statusPill}>
              <View style={styles.statusDot} />
              <Text style={styles.statusPillText}>{scanMode === 'qr' ? 'Point camera at a vCard, MECARD, or contact QR' : 'Hold steady • Align edges inside frame'}</Text>
            </View>
          </View>

          {/* Detection Frame */}
          <View style={styles.viewFinderContainer} pointerEvents="none">
            <View style={scanMode === 'qr' ? styles.qrScannerFrame : styles.businessCardFrame}>
              {/* QuickBiz Sunset Orange Corner Accents (#FA520F) */}
              <View style={[styles.cornerBracket, styles.cornerTL]} />
              <View style={[styles.cornerBracket, styles.cornerTR]} />
              <View style={[styles.cornerBracket, styles.cornerBL]} />
              <View style={[styles.cornerBracket, styles.cornerBR]} />
            </View>
          </View>

          {/* Instructions & Smart Auto-Crop below frame */}
          <View style={styles.instructionContainer}>
            {scanMode === 'ocr' && smartScannerSupported ? <TouchableOpacity onPress={handleSmartScan} activeOpacity={0.8} style={styles.smartScanBtn} accessibilityRole="button" accessibilityLabel="Open Auto-Crop and Perspective Deskew Scanner">
                <IconSymbol name="doc.text.viewfinder" size={15} color="#FA520F" />
                <Text style={styles.smartScanBtnText}>Auto-Crop &amp; Deskew</Text>
              </TouchableOpacity> : null}
            <Text style={styles.instructionTitle}>
              {scanMode === 'qr' ? 'Align QR code inside the square' : 'Place the business card inside the frame'}
            </Text>
            <View style={styles.instructionSubRow}>
              <IconSymbol name="lock.fill" size={12} color="#D0D0D5" />
              <Text style={styles.instructionSubtitle}>
                {scanMode === 'qr' ? 'Supports vCard, MECARD, URL, Email & Phone QR' : 'Google ML Kit On-Device Recognition • 100% Private'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* 3. Bottom Action Controls Bar */}
      <View style={[styles.bottomControlsBar, {
        paddingBottom: Math.max(insets.bottom, 16)
      }]}>
        {/* Gallery Action */}
        <TouchableOpacity onPress={handlePickFromGallery} activeOpacity={0.75} style={styles.bottomActionButton} accessibilityRole="button" accessibilityLabel="Choose card from Gallery">
          <View style={styles.bottomActionCircle}>
            <IconSymbol name="photo.on.rectangle" size={21} color="#FFFFFF" />
          </View>
          <Text style={styles.bottomActionLabel}>Gallery</Text>
        </TouchableOpacity>

        {/* Center Primary Capture / QR Mode Toggle Button */}
        {scanMode === 'qr' ? <TouchableOpacity onPress={toggleQrMode} activeOpacity={0.75} style={styles.shutterOuterRing} accessibilityRole="button" accessibilityLabel="Switch to camera card scan">
            <View style={[styles.shutterInnerDisc, {
          backgroundColor: '#252431'
        }]}>
              <IconSymbol name="qrcode.viewfinder" size={26} color="#FA520F" />
            </View>
          </TouchableOpacity> : <TouchableOpacity onPress={handleCapture} activeOpacity={0.75} style={styles.shutterOuterRing} accessibilityRole="button" accessibilityLabel="Take business card photo">
            <View style={styles.shutterInnerDisc}>
              <IconSymbol name="camera.fill" size={24} color="#FFFFFF" />
            </View>
          </TouchableOpacity>}

        {/* Manual Action */}
        <TouchableOpacity onPress={handleEnterManually} activeOpacity={0.75} style={styles.bottomActionButton} accessibilityRole="button" accessibilityLabel="Enter contact details manually">
          <View style={styles.bottomActionCircle}>
            <IconSymbol name="pencil" size={19} color="#FFFFFF" />
          </View>
          <Text style={styles.bottomActionLabel}>Manual</Text>
        </TouchableOpacity>
      </View>
    </View>}

    {/* Preview State */}
    {scanState === 'preview' && <View style={[styles.previewContainer, {
      paddingBottom: Math.max(insets.bottom, 16)
    }]}>
      <View
        style={styles.previewImageContainer}
        onLayout={e => {
          const { width, height } = e.nativeEvent.layout;
          setPreviewLayoutSize({ width, height });
        }}
      >
        {photoUri && <Image source={{
          uri: photoUri
        }} style={styles.previewImage} resizeMode="contain" />}
        {isCropping && cropBox ? <PreviewCropOverlay
          containerSize={previewLayoutSize}
          imageSize={previewImageSize}
          cropBox={cropBox}
          onCropBoxChange={setCropBox}
        /> : null}
      </View>

      {/* Quality Check Banner & Tool Bar */}
      {!isCropping ? <>
        {checkingQuality ? <View style={styles.qualityBannerNeutral}>
            <ActivityIndicator size="small" color="#FA520F" />
            <Text style={styles.qualityTextNeutral}>Checking image sharpness...</Text>
          </View> : imageQuality?.status === 'blurry' || imageQuality?.status === 'dark' ? <View style={imageQuality.severity === 'high' ? styles.qualityBannerWarn : styles.qualityBannerSoft}>
            <IconSymbol name="exclamationmark.triangle.fill" size={15} color={imageQuality.severity === 'high' ? '#FF8A65' : '#FFD54F'} />
            <Text style={styles.qualityTextWarn}>{imageQuality.message}</Text>
          </View> : imageQuality?.status === 'sharp' ? <View style={styles.qualityBannerGood}>
            <IconSymbol name="checkmark.circle.fill" size={14} color="#4ADE80" />
            <Text style={styles.qualityTextGood}>Sharpness &amp; lighting look good</Text>
          </View> : null}

        <View style={styles.previewToolRow}>
          <TouchableOpacity onPress={handleRotatePhoto} disabled={isRotating} activeOpacity={0.75} style={styles.previewToolBtn} accessibilityRole="button" accessibilityLabel="Rotate photo 90 degrees">
            {isRotating ? <ActivityIndicator size="small" color="#FFFFFF" /> : <IconSymbol name="arrow.clockwise" size={16} color="#FFFFFF" />}
            <Text style={styles.previewToolBtnText}>Rotate 90°</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleStartCrop} activeOpacity={0.75} style={styles.previewToolBtn} accessibilityRole="button" accessibilityLabel="Crop card manually">
            <IconSymbol name="crop" size={16} color="#FFFFFF" />
            <Text style={styles.previewToolBtnText}>Crop Card</Text>
          </TouchableOpacity>
        </View>
      </> : null}

      <View style={styles.previewInfo}>
        <Text style={styles.previewTitle}>{isCropping ? 'Drag Corners to Frame Card' : 'Review Card Photo'}</Text>
        <Text style={styles.previewSubtitle}>
          {isCropping
            ? 'Trim out background desk clutter so OCR reads only the business card.'
            : 'Ensure contact information, name, and phone are sharp and clear before running on-device recognition.'}
        </Text>
      </View>

      {isCropping ? <View style={styles.previewControls}>
        <DarkButton title="Cancel" onPress={() => {
          setIsCropping(false);
          setCropBox(null);
        }} style={styles.previewBtn} />
        <PrimaryButton title={isApplyingCrop ? 'Cropping...' : 'Apply Crop'} onPress={handleApplyCrop} loading={isApplyingCrop} style={styles.previewPrimaryBtn} icon={<IconSymbol name="crop" size={16} color="#FFFFFF" />} />
      </View> : <View style={styles.previewControls}>
        <DarkButton title="Retake" onPress={handleRetake} style={styles.previewBtn} />
        <PrimaryButton title="Extract Details" onPress={handleUsePhoto} style={styles.previewPrimaryBtn} icon={<IconSymbol name="checkmark.circle.fill" size={16} color="#FFFFFF" />} />
      </View>}
    </View>}

    {/* OCR Processing State */}
    {scanState === 'ocr' && <View style={[styles.ocrContainer, {
      backgroundColor: '#11101C'
    }]}>
      <View style={styles.ocrPanel}>
        <ActivityIndicator size="small" color="#FA520F" style={styles.ocrSpinner} />
        <Text style={styles.ocrTitle}>Reading your card</Text>
        <Text style={styles.ocrSubtitle}>
          Extracting contact details and structuring fields on-device
        </Text>

        <View style={styles.ocrSteps}>
          <View style={styles.ocrStepRow}>
            <IconSymbol name="checkmark.circle.fill" size={15} color="#FA520F" />
            <Text style={styles.ocrStepText}>Normalizing image &amp; layout geometry</Text>
          </View>
          <View style={styles.ocrStepRow}>
            <IconSymbol name="checkmark.circle.fill" size={15} color="#FA520F" />
            <Text style={styles.ocrStepText}>Analyzing typography with ML Kit</Text>
          </View>
          <View style={styles.ocrStepRow}>
            <IconSymbol name="checkmark.circle.fill" size={15} color="#FA520F" />
            <Text style={styles.ocrStepText}>Formatting phone, email, and address</Text>
          </View>
        </View>

        <View style={styles.ocrStripeWrapper}>
          <SunsetStripe height={3} />
        </View>
      </View>
    </View>}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#11101C'
  },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    backgroundColor: '#11101C',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)'
  },
  headerBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#252431'
  },
  headerTitle: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.2
  },
  headerUserBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#252431'
  },
  scannerBody: {
    flex: 1
  },
  cameraWrapper: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#000000'
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(17, 16, 28, 0.35)',
    justifyContent: 'space-between'
  },
  topControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md
  },
  topControlCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#252431',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)'
  },
  topControlActive: {
    borderColor: '#FA520F',
    backgroundColor: 'rgba(250, 82, 15, 0.15)'
  },
  topRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  qrTogglePill: {
    height: 38,
    paddingHorizontal: 10,
    borderRadius: 19,
    backgroundColor: '#252431',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    gap: 4
  },
  qrToggleText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF'
  },
  autoDetectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(37, 36, 49, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    gap: 6
  },
  autoDetectText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.6
  },
  statusPillWrapper: {
    alignItems: 'center',
    marginTop: 4
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(17, 16, 28, 0.85)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    gap: 8
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FA520F'
  },
  statusPillText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '500',
    color: '#D0D0D5'
  },
  viewFinderContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg
  },
  businessCardFrame: {
    width: '92%',
    maxWidth: 360,
    aspectRatio: 1.586,
    // Standard 3.5" x 2" business card ratio
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center'
  },
  qrScannerFrame: {
    width: '72%',
    maxWidth: 260,
    aspectRatio: 1,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center'
  },
  cornerBracket: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#FA520F'
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 6
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 6
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 6
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 6
  },
  instructionContainer: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.md,
    alignItems: 'center',
    gap: 4
  },
  instructionTitle: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center'
  },
  instructionSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  instructionSubtitle: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11,
    color: '#D0D0D5',
    textAlign: 'center'
  },
  smartScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginBottom: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(250, 82, 15, 0.16)',
    borderWidth: 1,
    borderColor: '#FA520F'
  },
  smartScanBtnText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF'
  },
  bottomControlsBar: {
    backgroundColor: '#11101C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: Spacing.lg,
    paddingHorizontal: Spacing.xl,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)'
  },
  bottomActionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 64,
    gap: 6
  },
  bottomActionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#252431',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)'
  },
  bottomActionLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '500',
    color: '#D0D0D5'
  },
  shutterOuterRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    shadowColor: '#FA520F',
    shadowOffset: {
      width: 0,
      height: 4
    },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  shutterInnerDisc: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FA520F',
    alignItems: 'center',
    justifyContent: 'center'
  },
  previewContainer: {
    flex: 1,
    padding: Spacing.xl,
    justifyContent: 'space-between',
    backgroundColor: '#11101C'
  },
  previewImageContainer: {
    flex: 1,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    backgroundColor: '#000000',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)'
  },
  previewImage: {
    width: '100%',
    height: '100%'
  },
  previewInfo: {
    marginBottom: Spacing.lg
  },
  previewTitle: {
    ...Typography.heading3,
    color: '#FFFFFF',
    marginBottom: 4
  },
  previewSubtitle: {
    ...Typography.bodySm,
    color: '#D0D0D5'
  },
  previewControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  previewBtn: {
    flex: 1
  },
  previewPrimaryBtn: {
    flex: 1.3
  },
  previewToolRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md
  },
  previewToolBtn: {
    flex: 1,
    height: 40,
    borderRadius: BorderRadius.md,
    backgroundColor: '#252431',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  previewToolBtnText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF'
  },
  qualityBannerNeutral: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    backgroundColor: '#252431',
    marginBottom: Spacing.sm
  },
  qualityTextNeutral: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    color: '#D0D0D5'
  },
  qualityBannerGood: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(74, 222, 128, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    marginBottom: Spacing.sm
  },
  qualityTextGood: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '500',
    color: '#86EFAC'
  },
  qualityBannerSoft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255, 213, 79, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 213, 79, 0.4)',
    marginBottom: Spacing.sm
  },
  qualityBannerWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255, 138, 101, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 138, 101, 0.5)',
    marginBottom: Spacing.sm
  },
  qualityTextWarn: {
    flex: 1,
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '500',
    color: '#FDE68A'
  },
  ocrContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    backgroundColor: '#11101C'
  },
  ocrPanel: {
    width: '100%',
    maxWidth: 380,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    backgroundColor: '#252431',
    padding: Spacing.xl,
    alignItems: 'center'
  },
  ocrSpinner: {
    marginBottom: Spacing.md
  },
  ocrTitle: {
    ...Typography.heading1,
    fontSize: 22,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 6
  },
  ocrSubtitle: {
    ...Typography.bodySm,
    color: '#D0D0D5',
    textAlign: 'center',
    marginBottom: Spacing.xl
  },
  ocrSteps: {
    width: '100%',
    gap: 12,
    marginBottom: Spacing.xl
  },
  ocrStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  ocrStepText: {
    ...Typography.bodySmMedium,
    color: '#FFFFFF'
  },
  ocrStripeWrapper: {
    width: '100%',
    borderRadius: 2,
    overflow: 'hidden'
  },
  loadingText: {
    ...Typography.caption,
    marginTop: Spacing.sm
  },
  fallbackIconCircle: {
    width: 64,
    height: 64,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg
  },
  fallbackTitle: {
    ...Typography.heading3,
    marginBottom: Spacing.xs,
    textAlign: 'center'
  },
  fallbackSub: {
    ...Typography.bodyMd,
    textAlign: 'center',
    marginBottom: Spacing.xl,
    maxWidth: 300
  }
});