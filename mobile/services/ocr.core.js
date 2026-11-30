import { parseOcrResult } from './contact-parser.service.js';

export const OCR_TARGET_MIN_LONG_SIDE = 900;
export const OCR_TARGET_IDEAL_MIN_LONG_SIDE = 1000;
export const OCR_TARGET_MAX_LONG_SIDE = 1600;
export const OCR_RETRY_ANGLES = [90, 270, 180];

export function isValidBoundingBox(box) {
  return Boolean(
    box &&
    typeof box.x === 'number' &&
    typeof box.y === 'number' &&
    typeof box.width === 'number' &&
    typeof box.height === 'number' &&
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    box.width > 0 &&
    box.height > 0
  );
}

/**
 * Resolve line boundingBox safely, ignoring empty `{}` placeholders from native modules
 * (e.g., Android's emptyMap<String, Int>()) by falling back to the parent block boundingBox.
 */
export function resolveBoundingBox(primaryBox, fallbackBox = null) {
  if (isValidBoundingBox(primaryBox)) return primaryBox;
  if (isValidBoundingBox(fallbackBox)) return fallbackBox;
  return null;
}

export function extractRecognitionLines(recognition) {
  const lines = [];
  const blocks = Array.isArray(recognition?.blocks) ? recognition.blocks : [];

  for (const block of blocks) {
    const blockBox = resolveBoundingBox(block?.boundingBox, null);
    for (const line of block?.lines ?? []) {
      const text = typeof line?.text === 'string' ? line.text.trim() : '';
      if (!text) continue;
      lines.push({
        text,
        boundingBox: resolveBoundingBox(line?.boundingBox, blockBox)
      });
    }
  }

  return lines;
}

/**
 * Detect when a first OCR pass produced empty text, sparse noise, or vertically fragmented
 * sideways text (tall narrow boxes with 1–3 chars per line) suggesting rotated orientation.
 */
export function needsOrientationRetry(rawText, lines, parsedData) {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (!trimmed || lines.length === 0) {
    return true;
  }

  if (lines.length >= 3) {
    let sidewaysCount = 0;
    let shortLineCount = 0;
    for (const line of lines) {
      if (line.text.length <= 3) shortLineCount += 1;
      const box = line.boundingBox;
      if (box && box.height > box.width * 1.15) {
        sidewaysCount += 1;
      }
    }
    if (sidewaysCount / lines.length >= 0.6 && shortLineCount / lines.length >= 0.6) {
      return true;
    }
  }

  const score = parsedData?.extractionQualityScore ?? 0;
  const hasContactAnchor =
    (parsedData?.phones?.length || 0) > 0 || (parsedData?.emails?.length || 0) > 0;
  if (score <= 10 && !hasContactAnchor && trimmed.length < 30) {
    return true;
  }

  return false;
}

export function scoreOcrCandidate(rawText, parsedData) {
  const trimmedLen = typeof rawText === 'string' ? rawText.trim().length : 0;
  const quality = parsedData?.extractionQualityScore ?? 0;
  const phoneBonus = (parsedData?.phones?.length || 0) * 15;
  const emailBonus = (parsedData?.emails?.length || 0) * 15;
  const webBonus = (parsedData?.websites?.length || 0) * 10;
  return quality * 10 + Math.min(trimmedLen, 300) + phoneBonus + emailBonus + webBonus;
}

export function computeTargetLongSideResize(width, height) {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const longSide = Math.max(width, height);
  if (longSide > OCR_TARGET_MAX_LONG_SIDE) {
    return width >= height
      ? { width: OCR_TARGET_MAX_LONG_SIDE }
      : { height: OCR_TARGET_MAX_LONG_SIDE };
  }
  if (longSide < OCR_TARGET_MIN_LONG_SIDE) {
    return width >= height
      ? { width: OCR_TARGET_IDEAL_MIN_LONG_SIDE }
      : { height: OCR_TARGET_IDEAL_MIN_LONG_SIDE };
  }
  return null;
}

export function createOcrProcessor({
  getPlatformOs,
  isNativeAvailable,
  recognizeText,
  prepareNormalizedImage,
  rotateImage,
  cleanupTempFile
}) {
  const evaluateRecognition = recognition => {
    const rawText = typeof recognition?.text === 'string' ? recognition.text : '';
    const lines = extractRecognitionLines(recognition);
    const blocks = (recognition?.blocks ?? []).map(b => ({
      text: b?.text || '',
      boundingBox: resolveBoundingBox(b?.boundingBox, null)
    }));
    const parsedData = rawText.trim()
      ? parseOcrResult({ rawText, lines, blocks })
      : null;

    return { rawText, lines, parsedData };
  };

  return async function processCardImage(imageUri) {
    if (!imageUri) {
      throw new Error('Image URI is required.');
    }
    if (getPlatformOs() === 'web') {
      throw new Error('OCR_NOT_SUPPORTED_ON_WEB');
    }
    if (!isNativeAvailable()) {
      throw new Error('OCR_NATIVE_UNAVAILABLE');
    }

    const tempFilesToDelete = new Set();
    let workingUri = imageUri;
    let preprocessed = false;

    try {
      if (typeof prepareNormalizedImage === 'function') {
        try {
          const prepResult = await prepareNormalizedImage(imageUri);
          if (prepResult?.uri) {
            workingUri = prepResult.uri;
            preprocessed = Boolean(prepResult.modified || prepResult.uri !== imageUri);
            if (prepResult.isTemp && prepResult.uri !== imageUri) {
              tempFilesToDelete.add(prepResult.uri);
            }
          }
        } catch {
          // Safe fallback to original URI if preprocessing fails
          workingUri = imageUri;
        }
      }

      let primaryRecognition;
      try {
        primaryRecognition = await recognizeText(workingUri);
      } catch {
        throw new Error('OCR_ENGINE_ERROR');
      }

      const primaryEval = evaluateRecognition(primaryRecognition);
      let bestCandidate = primaryEval.parsedData
        ? {
            rawText: primaryEval.rawText,
            parsedData: primaryEval.parsedData,
            orientationDegrees: 0,
            lineCount: primaryEval.lines.length,
            score: scoreOcrCandidate(primaryEval.rawText, primaryEval.parsedData)
          }
        : null;

      if (
        typeof rotateImage === 'function' &&
        needsOrientationRetry(primaryEval.rawText, primaryEval.lines, primaryEval.parsedData)
      ) {
        for (const angle of OCR_RETRY_ANGLES) {
          let rotatedUri = null;
          try {
            const rotResult = await rotateImage(workingUri, angle);
            rotatedUri = rotResult?.uri || null;
            if (rotatedUri && rotResult?.isTemp && rotatedUri !== workingUri) {
              tempFilesToDelete.add(rotatedUri);
            }
            if (!rotatedUri) continue;

            const rotRec = await recognizeText(rotatedUri);
            const rotEval = evaluateRecognition(rotRec);
            if (!rotEval.parsedData) continue;

            const candidateScore = scoreOcrCandidate(rotEval.rawText, rotEval.parsedData);
            if (!bestCandidate || candidateScore > bestCandidate.score) {
              bestCandidate = {
                rawText: rotEval.rawText,
                parsedData: rotEval.parsedData,
                orientationDegrees: angle,
                lineCount: rotEval.lines.length,
                score: candidateScore
              };
            }

            const strongExtraction =
              rotEval.parsedData.extractionQualityScore >= 60 &&
              ((rotEval.parsedData.phones?.length || 0) > 0 ||
                (rotEval.parsedData.emails?.length || 0) > 0);
            if (strongExtraction) {
              break;
            }
          } catch {
            // Ignore individual rotation retry failure; keep best candidate
          }
        }
      }

      if (!bestCandidate || !bestCandidate.rawText.trim()) {
        throw new Error('OCR_NO_TEXT');
      }

      return {
        rawText: bestCandidate.rawText,
        parsedData: bestCandidate.parsedData,
        meta: {
          preprocessed,
          orientationDegrees: bestCandidate.orientationDegrees,
          lineCount: bestCandidate.lineCount
        }
      };
    } finally {
      if (typeof cleanupTempFile === 'function') {
        for (const tempUri of tempFilesToDelete) {
          try {
            await cleanupTempFile(tempUri);
          } catch {
            // Ignore temp cleanup failure
          }
        }
      }
    }
  };
}
