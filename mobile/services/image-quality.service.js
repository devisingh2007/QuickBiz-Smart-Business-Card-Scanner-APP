import { Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { inflate } from 'pako';
import {
  base64ToUint8Array,
  decodePngToLuminance,
  evaluateSharpnessFromLuma
} from './image-quality.core';

const ANALYSIS_WIDTH_PX = 240;

const safeReleaseRef = ref => {
  try {
    if (ref && typeof ref.release === 'function') {
      ref.release();
    }
  } catch {
    // Ignore SharedRef release failure
  }
};

export const analyzeImageQuality = async imageUri => {
  if (!imageUri || Platform.OS === 'web') {
    return {
      status: 'unknown',
      severity: 'none',
      sharpnessScore: 0,
      meanBrightness: 128,
      activeTiles: 0,
      message: ''
    };
  }

  let resizedRef = null;
  try {
    resizedRef = await ImageManipulator.manipulate(imageUri)
      .resize({ width: ANALYSIS_WIDTH_PX })
      .renderAsync();

    const pngResult = await resizedRef.saveAsync({
      format: SaveFormat.PNG,
      base64: true
    });

    if (!pngResult?.base64) {
      return { status: 'unknown', severity: 'none', sharpnessScore: 0, meanBrightness: 128, activeTiles: 0, message: '' };
    }

    const bytes = base64ToUint8Array(pngResult.base64);
    const { width, height, luma } = decodePngToLuminance(bytes, data => inflate(data));
    return evaluateSharpnessFromLuma(luma, width, height);
  } catch (err) {
    console.warn('[ImageQuality] Analysis skipped:', err?.message || err);
    return {
      status: 'unknown',
      severity: 'none',
      sharpnessScore: 0,
      meanBrightness: 128,
      activeTiles: 0,
      message: ''
    };
  } finally {
    safeReleaseRef(resizedRef);
  }
};

export const imageQualityService = {
  analyzeImageQuality
};

export default imageQualityService;
