import { Platform, TurboModuleRegistry } from 'react-native';

export function isSmartScannerAvailable() {
  if (Platform.OS === 'web') return false;
  try {
    return TurboModuleRegistry?.get?.('DocumentScanner') != null;
  } catch {
    return false;
  }
}

export async function scanDocumentWithAutoCrop() {
  if (Platform.OS === 'web') {
    throw new Error('SMART_SCAN_UNSUPPORTED_ON_WEB');
  }
  if (!isSmartScannerAvailable()) {
    throw new Error('SMART_SCAN_NATIVE_UNAVAILABLE');
  }

  let scannerPlugin = null;
  try {
    const mod = require('react-native-document-scanner-plugin');
    scannerPlugin = mod?.default || mod;
  } catch {
    throw new Error('SMART_SCAN_NATIVE_UNAVAILABLE');
  }

  if (!scannerPlugin || typeof scannerPlugin.scanDocument !== 'function') {
    throw new Error('SMART_SCAN_NATIVE_UNAVAILABLE');
  }

  const result = await scannerPlugin.scanDocument({
    maxNumDocuments: 1,
    responseType: 'imageFilePath',
    croppedImageQuality: 95
  });

  if (result?.status === 'cancel') {
    return { status: 'cancel', uri: null };
  }

  const uri = Array.isArray(result?.scannedImages) ? result.scannedImages[0] : null;
  if (result?.status === 'success' && uri) {
    return { status: 'success', uri };
  }

  throw new Error('SMART_SCAN_NO_IMAGE');
}

export const documentScannerService = {
  isAvailable: isSmartScannerAvailable,
  scanCard: scanDocumentWithAutoCrop
};

export default documentScannerService;
