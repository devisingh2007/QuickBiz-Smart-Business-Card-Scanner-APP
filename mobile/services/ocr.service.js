import { Platform } from 'react-native';
import {
  computeTargetLongSideResize,
  createOcrProcessor
} from './ocr.core';

let mlKitModule = null;
try {
  mlKitModule = require('expo-mlkit-ocr');
} catch {
  mlKitModule = null;
}

let imageManipulatorModule = null;
try {
  imageManipulatorModule = require('expo-image-manipulator');
} catch {
  imageManipulatorModule = null;
}

let fileSystemModule = null;
try {
  fileSystemModule = require('expo-file-system');
} catch {
  fileSystemModule = null;
}

const OCR_JPEG_QUALITY = 0.92;

const safeReleaseRef = ref => {
  try {
    if (ref && typeof ref.release === 'function') {
      ref.release();
    }
  } catch {
    // Ignore SharedRef release failures
  }
};

const cleanupTempFile = async uri => {
  if (!uri || !fileSystemModule?.File) return;
  try {
    const file = new fileSystemModule.File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore cache file deletion errors
  }
};

/**
 * Physically bakes EXIF orientation into pixels and rescales extreme resolutions
 * (downscaling >1600px camera shots and lightly upscaling <900px tiny crops) into ML Kit's sweet spot.
 */
const prepareNormalizedImage = async imageUri => {
  const ImageManipulator = imageManipulatorModule?.ImageManipulator;
  const SaveFormat = imageManipulatorModule?.SaveFormat;
  if (!ImageManipulator || !SaveFormat) {
    return { uri: imageUri, isTemp: false, modified: false };
  }

  let initialRef = null;
  let finalRef = null;
  try {
    initialRef = await ImageManipulator.manipulate(imageUri).renderAsync();
    const resizeTarget = computeTargetLongSideResize(initialRef.width, initialRef.height);

    finalRef = resizeTarget
      ? await ImageManipulator.manipulate(imageUri).resize(resizeTarget).renderAsync()
      : initialRef;

    const rendered = await finalRef.saveAsync({
      compress: OCR_JPEG_QUALITY,
      format: SaveFormat.JPEG
    });

    if (!rendered?.uri) {
      return { uri: imageUri, isTemp: false, modified: false };
    }

    return {
      uri: rendered.uri,
      isTemp: rendered.uri !== imageUri,
      modified: Boolean(resizeTarget) || rendered.uri !== imageUri
    };
  } finally {
    if (finalRef && finalRef !== initialRef) {
      safeReleaseRef(finalRef);
    }
    safeReleaseRef(initialRef);
  }
};

const rotateImage = async (imageUri, degrees) => {
  const ImageManipulator = imageManipulatorModule?.ImageManipulator;
  const SaveFormat = imageManipulatorModule?.SaveFormat;
  if (!ImageManipulator || !SaveFormat) {
    return null;
  }

  let rotatedRef = null;
  try {
    rotatedRef = await ImageManipulator.manipulate(imageUri).rotate(degrees).renderAsync();
    const rendered = await rotatedRef.saveAsync({
      compress: OCR_JPEG_QUALITY,
      format: SaveFormat.JPEG
    });
    if (!rendered?.uri) return null;
    return {
      uri: rendered.uri,
      isTemp: rendered.uri !== imageUri
    };
  } finally {
    safeReleaseRef(rotatedRef);
  }
};

export const isOcrAvailable = () => {
  if (Platform.OS === 'web' || mlKitModule == null || typeof mlKitModule.recognizeText !== 'function') {
    return false;
  }
  if (typeof mlKitModule.isSupported === 'function') {
    try {
      return Boolean(mlKitModule.isSupported());
    } catch {
      return false;
    }
  }
  return true;
};

export const processCardImage = createOcrProcessor({
  getPlatformOs: () => Platform.OS,
  isNativeAvailable: isOcrAvailable,
  recognizeText: uri => mlKitModule.recognizeText(uri),
  prepareNormalizedImage,
  rotateImage,
  cleanupTempFile
});

export const ocrService = {
  isAvailable: isOcrAvailable,
  processImage: processCardImage
};

export default ocrService;
