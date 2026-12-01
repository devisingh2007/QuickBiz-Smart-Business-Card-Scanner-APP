import React, { useEffect, useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import {
  computeContainLayout,
  resizeCropBoxCorner
} from '@/utils/crop-math';

const CORNERS = ['tl', 'tr', 'bl', 'br'];

export function PreviewCropOverlay({ containerSize, imageSize, cropBox, onCropBoxChange }) {
  const layout = useMemo(
    () =>
      computeContainLayout(
        containerSize?.width,
        containerSize?.height,
        imageSize?.width,
        imageSize?.height
      ),
    [containerSize?.width, containerSize?.height, imageSize?.width, imageSize?.height]
  );

  const cropBoxRef = useRef(cropBox);
  const layoutRef = useRef(layout);
  const onChangeRef = useRef(onCropBoxChange);
  const dragStartRef = useRef(cropBox);

  useEffect(() => {
    cropBoxRef.current = cropBox;
    layoutRef.current = layout;
    onChangeRef.current = onCropBoxChange;
  }, [cropBox, layout, onCropBoxChange]);

  const moveResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStartRef.current = cropBoxRef.current;
        },
        onPanResponderMove: (_, gestureState) => {
          if (!dragStartRef.current || !layoutRef.current) return;
          const next = resizeCropBoxCorner(
            dragStartRef.current,
            'move',
            gestureState.dx,
            gestureState.dy,
            layoutRef.current
          );
          onChangeRef.current?.(next);
        }
      }),
    []
  );

  const cornerResponders = useMemo(() => {
    const map = {};
    for (const corner of CORNERS) {
      map[corner] = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStartRef.current = cropBoxRef.current;
        },
        onPanResponderMove: (_, gestureState) => {
          if (!dragStartRef.current || !layoutRef.current) return;
          const next = resizeCropBoxCorner(
            dragStartRef.current,
            corner,
            gestureState.dx,
            gestureState.dy,
            layoutRef.current
          );
          onChangeRef.current?.(next);
        }
      });
    }
    return map;
  }, []);

  if (!containerSize?.width || !containerSize?.height || !cropBox) {
    return null;
  }

  const rightWidth = Math.max(0, containerSize.width - (cropBox.x + cropBox.width));
  const bottomHeight = Math.max(0, containerSize.height - (cropBox.y + cropBox.height));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Darkened outer masks */}
      <View
        pointerEvents="none"
        style={[styles.mask, { top: 0, left: 0, right: 0, height: Math.max(0, cropBox.y) }]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.mask,
          { top: cropBox.y + cropBox.height, left: 0, right: 0, height: bottomHeight }
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.mask,
          { top: cropBox.y, left: 0, width: Math.max(0, cropBox.x), height: cropBox.height }
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.mask,
          {
            top: cropBox.y,
            left: cropBox.x + cropBox.width,
            width: rightWidth,
            height: cropBox.height
          }
        ]}
      />

      {/* Active crop frame + drag-to-move body */}
      <View
        {...moveResponder.panHandlers}
        style={[
          styles.cropRect,
          {
            left: cropBox.x,
            top: cropBox.y,
            width: cropBox.width,
            height: cropBox.height
          }
        ]}
      >
        <View style={[styles.gridLineH, { top: '33%' }]} pointerEvents="none" />
        <View style={[styles.gridLineH, { top: '66%' }]} pointerEvents="none" />
        <View style={[styles.gridLineV, { left: '33%' }]} pointerEvents="none" />
        <View style={[styles.gridLineV, { left: '66%' }]} pointerEvents="none" />

        {/* Corner drag handles */}
        <View
          {...cornerResponders.tl.panHandlers}
          style={[styles.handleHit, styles.handleTL]}
          accessibilityLabel="Drag top-left crop corner"
        >
          <View style={[styles.handleVisual, styles.cornerTL]} />
        </View>
        <View
          {...cornerResponders.tr.panHandlers}
          style={[styles.handleHit, styles.handleTR]}
          accessibilityLabel="Drag top-right crop corner"
        >
          <View style={[styles.handleVisual, styles.cornerTR]} />
        </View>
        <View
          {...cornerResponders.bl.panHandlers}
          style={[styles.handleHit, styles.handleBL]}
          accessibilityLabel="Drag bottom-left crop corner"
        >
          <View style={[styles.handleVisual, styles.cornerBL]} />
        </View>
        <View
          {...cornerResponders.br.panHandlers}
          style={[styles.handleHit, styles.handleBR]}
          accessibilityLabel="Drag bottom-right crop corner"
        >
          <View style={[styles.handleVisual, styles.cornerBR]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mask: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.58)'
  },
  cropRect: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#FA520F'
  },
  gridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.3)'
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.3)'
  },
  handleHit: {
    position: 'absolute',
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center'
  },
  handleTL: { top: -18, left: -18 },
  handleTR: { top: -18, right: -18 },
  handleBL: { bottom: -18, left: -18 },
  handleBR: { bottom: -18, right: -18 },
  handleVisual: {
    width: 18,
    height: 18,
    borderColor: '#FFFFFF'
  },
  cornerTL: {
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5
  },
  cornerTR: {
    borderTopWidth: 3.5,
    borderRightWidth: 3.5
  },
  cornerBL: {
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5
  },
  cornerBR: {
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5
  }
});
