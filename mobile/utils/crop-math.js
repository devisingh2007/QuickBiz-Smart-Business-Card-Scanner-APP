/**
 * Pure geometry helpers mapping between `resizeMode="contain"` screen rects
 * and native pixel crop coordinates for expo-image-manipulator.
 */

export const MIN_CROP_DISPLAY_PX = 60;

export function computeContainLayout(containerW, containerH, imageW, imageH) {
  if (!containerW || !containerH || !imageW || !imageH) {
    return null;
  }
  const scale = Math.min(containerW / imageW, containerH / imageH);
  const renderedW = imageW * scale;
  const renderedH = imageH * scale;
  return {
    scale,
    offsetX: (containerW - renderedW) / 2,
    offsetY: (containerH - renderedH) / 2,
    renderedW,
    renderedH
  };
}

export function createDefaultCropBox(layout) {
  if (!layout) {
    return { x: 20, y: 20, width: 200, height: 140 };
  }
  const marginX = layout.renderedW * 0.08;
  const marginY = layout.renderedH * 0.1;
  return clampCropBox(
    {
      x: layout.offsetX + marginX,
      y: layout.offsetY + marginY,
      width: layout.renderedW - marginX * 2,
      height: layout.renderedH - marginY * 2
    },
    layout
  );
}

export function clampCropBox(box, layout, minSize = MIN_CROP_DISPLAY_PX) {
  if (!layout) return box;
  const minX = layout.offsetX;
  const minY = layout.offsetY;
  const maxRight = layout.offsetX + layout.renderedW;
  const maxBottom = layout.offsetY + layout.renderedH;
  const effMinW = Math.min(minSize, layout.renderedW);
  const effMinH = Math.min(minSize, layout.renderedH);

  let x = Math.max(minX, Math.min(box.x, maxRight - effMinW));
  let y = Math.max(minY, Math.min(box.y, maxBottom - effMinH));
  let width = Math.max(effMinW, Math.min(box.width, maxRight - x));
  let height = Math.max(effMinH, Math.min(box.height, maxBottom - y));

  return { x, y, width, height };
}

export function resizeCropBoxCorner(startBox, corner, dx, dy, layout, minSize = MIN_CROP_DISPLAY_PX) {
  if (!layout || !startBox) return startBox;
  const minX = layout.offsetX;
  const minY = layout.offsetY;
  const maxRight = layout.offsetX + layout.renderedW;
  const maxBottom = layout.offsetY + layout.renderedH;
  const effMinW = Math.min(minSize, layout.renderedW);
  const effMinH = Math.min(minSize, layout.renderedH);

  let left = startBox.x;
  let top = startBox.y;
  let right = startBox.x + startBox.width;
  let bottom = startBox.y + startBox.height;

  if (corner === 'move') {
    const newLeft = Math.max(minX, Math.min(left + dx, maxRight - startBox.width));
    const newTop = Math.max(minY, Math.min(top + dy, maxBottom - startBox.height));
    return {
      x: newLeft,
      y: newTop,
      width: startBox.width,
      height: startBox.height
    };
  }

  if (corner === 'tl' || corner === 'bl') {
    left = Math.max(minX, Math.min(startBox.x + dx, right - effMinW));
  }
  if (corner === 'tr' || corner === 'br') {
    right = Math.min(maxRight, Math.max(startBox.x + startBox.width + dx, left + effMinW));
  }
  if (corner === 'tl' || corner === 'tr') {
    top = Math.max(minY, Math.min(startBox.y + dy, bottom - effMinH));
  }
  if (corner === 'bl' || corner === 'br') {
    bottom = Math.min(maxBottom, Math.max(startBox.y + startBox.height + dy, top + effMinH));
  }

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top
  };
}

export function computeImageCropRect(cropBox, layout, imageW, imageH) {
  if (!cropBox || !layout || !imageW || !imageH || layout.scale <= 0) {
    return null;
  }

  const rawOriginX = Math.round((cropBox.x - layout.offsetX) / layout.scale);
  const rawOriginY = Math.round((cropBox.y - layout.offsetY) / layout.scale);
  const rawWidth = Math.round(cropBox.width / layout.scale);
  const rawHeight = Math.round(cropBox.height / layout.scale);

  const originX = Math.max(0, Math.min(rawOriginX, imageW - 2));
  const originY = Math.max(0, Math.min(rawOriginY, imageH - 2));
  const width = Math.max(2, Math.min(rawWidth, imageW - originX));
  const height = Math.max(2, Math.min(rawHeight, imageH - originY));

  return { originX, originY, width, height };
}
