/**
 * Pure PNG decoder & tile-based Laplacian sharpness/brightness analyzer.
 * Runs identically in React Native (Hermes), Web, and Node test environments.
 */

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export const BLUR_TILE_SIZE = 16;
export const BLUR_SEVERE_THRESHOLD = 140;
export const BLUR_WARN_THRESHOLD = 280;
export const DARK_BRIGHTNESS_THRESHOLD = 35;

export function base64ToUint8Array(base64) {
  if (!base64 || typeof base64 !== 'string') return new Uint8Array(0);
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/[\r\n\s]/g, '');

  if (typeof atob === 'function') {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < alphabet.length; i += 1) {
    lookup[alphabet.charCodeAt(i)] = i;
  }

  const pad = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.floor((cleaned.length * 3) / 4) - pad);
  let outIdx = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c1 = lookup[cleaned.charCodeAt(i)] || 0;
    const c2 = lookup[cleaned.charCodeAt(i + 1)] || 0;
    const c3 = lookup[cleaned.charCodeAt(i + 2)] || 0;
    const c4 = lookup[cleaned.charCodeAt(i + 3)] || 0;
    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < out.length) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < out.length) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < out.length) out[outIdx++] = triple & 0xff;
  }
  return out;
}

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decode an 8-bit non-interlaced PNG buffer into grayscale luminance (0..255 Float32Array).
 * Supports PNG color types 0 (grayscale), 2 (RGB), 4 (grayscale+alpha), and 6 (RGBA).
 */
export function decodePngToLuminance(pngBytes, inflateFn) {
  if (!(pngBytes instanceof Uint8Array) || pngBytes.length < 33) {
    throw new Error('Invalid PNG byte stream.');
  }
  if (typeof inflateFn !== 'function') {
    throw new Error('Inflate function is required to decode PNG pixels.');
  }

  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (pngBytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error('Invalid PNG signature.');
    }
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks = [];
  let totalIdatBytes = 0;

  let pos = 8;
  while (pos + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, pos);
    const type = String.fromCharCode(
      pngBytes[pos + 4],
      pngBytes[pos + 5],
      pngBytes[pos + 6],
      pngBytes[pos + 7]
    );
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBytes.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = readUint32BE(pngBytes, dataStart);
      height = readUint32BE(pngBytes, dataStart + 4);
      bitDepth = pngBytes[dataStart + 8];
      colorType = pngBytes[dataStart + 9];
      interlace = pngBytes[dataStart + 12];
    } else if (type === 'IDAT') {
      const slice = pngBytes.subarray(dataStart, dataEnd);
      idatChunks.push(slice);
      totalIdatBytes += slice.length;
    } else if (type === 'IEND') {
      break;
    }

    pos = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG format (${width}x${height}, bitDepth=${bitDepth}, interlace=${interlace}).`);
  }

  const channelsByColorType = { 0: 1, 2: 3, 4: 2, 6: 4 };
  const bpp = channelsByColorType[colorType];
  if (!bpp) {
    throw new Error(`Unsupported PNG colorType=${colorType}.`);
  }

  const compressed = new Uint8Array(totalIdatBytes);
  let writeOffset = 0;
  for (const chunk of idatChunks) {
    compressed.set(chunk, writeOffset);
    writeOffset += chunk.length;
  }

  const raw = inflateFn(compressed);
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) {
    throw new Error('Truncated inflated PNG scanlines.');
  }

  const recon = new Uint8Array(height * stride);
  const luma = new Float32Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const filterType = raw[y * (stride + 1)];
    const rawRowStart = y * (stride + 1) + 1;
    const rowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let x = 0; x < stride; x += 1) {
      const val = raw[rawRowStart + x];
      const left = x >= bpp ? recon[rowStart + x - bpp] : 0;
      const up = y > 0 ? recon[prevRowStart + x] : 0;
      const upLeft = x >= bpp && y > 0 ? recon[prevRowStart + x - bpp] : 0;

      let decodedByte = val;
      if (filterType === 1) {
        decodedByte = (val + left) & 0xff;
      } else if (filterType === 2) {
        decodedByte = (val + up) & 0xff;
      } else if (filterType === 3) {
        decodedByte = (val + ((left + up) >> 1)) & 0xff;
      } else if (filterType === 4) {
        decodedByte = (val + paethPredictor(left, up, upLeft)) & 0xff;
      }
      recon[rowStart + x] = decodedByte;
    }

    for (let px = 0; px < width; px += 1) {
      const pIdx = rowStart + px * bpp;
      if (colorType === 0 || colorType === 4) {
        luma[y * width + px] = recon[pIdx];
      } else {
        const r = recon[pIdx];
        const g = recon[pIdx + 1];
        const b = recon[pIdx + 2];
        luma[y * width + px] = 0.299 * r + 0.587 * g + 0.114 * b;
      }
    }
  }

  return { width, height, luma };
}

/**
 * Evaluate image sharpness & lighting using tile-wise Laplacian variance (avoids false positives on blank card margins).
 */
export function evaluateSharpnessFromLuma(luma, width, height) {
  if (!luma || width < 32 || height < 32 || luma.length < width * height) {
    return {
      status: 'unknown',
      severity: 'none',
      sharpnessScore: 0,
      meanBrightness: 128,
      activeTiles: 0,
      message: ''
    };
  }

  const tileVars = [];
  let sumY = 0;
  let countY = 0;
  const tile = BLUR_TILE_SIZE;

  for (let ty = 1; ty <= height - tile - 1; ty += tile) {
    for (let tx = 1; tx <= width - tile - 1; tx += tile) {
      let sumL = 0;
      let sumL2 = 0;
      let n = 0;
      let maxGrad = 0;

      for (let y = ty; y < ty + tile; y += 1) {
        for (let x = tx; x < tx + tile; x += 1) {
          const i = y * width + x;
          const center = luma[i];
          sumY += center;
          countY += 1;

          const lap = 4 * center - luma[i - 1] - luma[i + 1] - luma[i - width] - luma[i + width];
          sumL += lap;
          sumL2 += lap * lap;

          const grad = Math.max(
            Math.abs(luma[i + 1] - luma[i - 1]),
            Math.abs(luma[i + width] - luma[i - width])
          );
          if (grad > maxGrad) maxGrad = grad;
          n += 1;
        }
      }

      // Only score tiles containing visual content edges (ignore solid blank white/black card margins)
      if (n > 0 && maxGrad >= 12) {
        const meanL = sumL / n;
        tileVars.push(sumL2 / n - meanL * meanL);
      }
    }
  }

  const meanBrightness = countY > 0 ? Math.round(sumY / countY) : 128;
  tileVars.sort((a, b) => a - b);
  const peakTileLapVar = tileVars.length > 0
    ? Math.round(tileVars[Math.floor(tileVars.length * 0.85)] * 10) / 10
    : 0;

  if (meanBrightness < DARK_BRIGHTNESS_THRESHOLD) {
    return {
      status: 'dark',
      severity: 'medium',
      sharpnessScore: peakTileLapVar,
      meanBrightness,
      activeTiles: tileVars.length,
      message: 'Photo looks too dark. Try turning on Flash or moving to better light.'
    };
  }

  if (tileVars.length === 0 || peakTileLapVar < BLUR_SEVERE_THRESHOLD) {
    return {
      status: 'blurry',
      severity: 'high',
      sharpnessScore: peakTileLapVar,
      meanBrightness,
      activeTiles: tileVars.length,
      message: 'Photo appears blurry. Retake steadily or crop closer for cleaner OCR.'
    };
  }

  if (peakTileLapVar < BLUR_WARN_THRESHOLD) {
    return {
      status: 'blurry',
      severity: 'medium',
      sharpnessScore: peakTileLapVar,
      meanBrightness,
      activeTiles: tileVars.length,
      message: 'Text edges look slightly soft. Check extracted fields carefully.'
    };
  }

  return {
    status: 'sharp',
    severity: 'none',
    sharpnessScore: peakTileLapVar,
    meanBrightness,
    activeTiles: tileVars.length,
    message: 'Focus & lighting look sharp'
  };
}
