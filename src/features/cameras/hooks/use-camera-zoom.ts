import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const MIN_SCALE = 1;
const MAX_SCALE = 4;

function clampTranslation(value: number, scale: number, imageSize: number, viewportSize: number) {
  'worklet';
  const limit = Math.max(0, (imageSize * scale - viewportSize) / 2);
  return Math.min(limit, Math.max(-limit, value));
}

export function useCameraZoom(videoSize: { width: number; height: number }) {
  const [scale, setScale] = useState(1);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const scaleValue = useSharedValue(1);
  const translationX = useSharedValue(0);
  const translationY = useSharedValue(0);
  const pinchStartScale = useSharedValue(1);
  const pinchStartX = useSharedValue(0);
  const pinchStartY = useSharedValue(0);
  const pinchStartFocalX = useSharedValue(0);
  const pinchStartFocalY = useSharedValue(0);
  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleValue.get() }],
  }));
  const translationStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translationX.get() }, { translateY: translationY.get() }],
  }));

  const commitScale = useCallback((value: number) => {
    setScale(value);
  }, []);

  const pinchGesture = usePinchGesture({
    onActivate: (event) => {
      pinchStartScale.set(scaleValue.get());
      pinchStartX.set(translationX.get());
      pinchStartY.set(translationY.get());
      pinchStartFocalX.set(event.focalX);
      pinchStartFocalY.set(event.focalY);
    },
    onUpdate: (event) => {
      const nextScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, pinchStartScale.get() * event.scale),
      );
      const ratio = nextScale / pinchStartScale.get();
      const focalOffsetX = pinchStartFocalX.get() - viewport.width / 2;
      const focalOffsetY = pinchStartFocalY.get() - viewport.height / 2;
      const videoAspectRatio = videoSize.width / videoSize.height;
      const viewportAspectRatio = viewport.width / viewport.height;
      const imageWidth =
        videoSize.width > 0 && videoSize.height > 0
          ? videoAspectRatio > viewportAspectRatio
            ? viewport.width
            : viewport.height * videoAspectRatio
          : viewport.width;
      const imageHeight =
        videoSize.width > 0 && videoSize.height > 0
          ? videoAspectRatio > viewportAspectRatio
            ? viewport.width / videoAspectRatio
            : viewport.height
          : viewport.height;

      scaleValue.set(nextScale);
      translationX.set(
        clampTranslation(
          pinchStartX.get() + event.focalX - pinchStartFocalX.get() + focalOffsetX * (1 - ratio),
          nextScale,
          imageWidth,
          viewport.width,
        ),
      );
      translationY.set(
        clampTranslation(
          pinchStartY.get() + event.focalY - pinchStartFocalY.get() + focalOffsetY * (1 - ratio),
          nextScale,
          imageHeight,
          viewport.height,
        ),
      );
    },
    onDeactivate: () => {
      scheduleOnRN(commitScale, scaleValue.get());
    },
  });
  const panGesture = usePanGesture({
    maxPointers: 1,
    onUpdate: (event) => {
      const currentScale = scaleValue.get();
      if (currentScale <= MIN_SCALE) return;

      const videoAspectRatio = videoSize.width / videoSize.height;
      const viewportAspectRatio = viewport.width / viewport.height;
      const imageWidth =
        videoSize.width > 0 && videoSize.height > 0
          ? videoAspectRatio > viewportAspectRatio
            ? viewport.width
            : viewport.height * videoAspectRatio
          : viewport.width;
      const imageHeight =
        videoSize.width > 0 && videoSize.height > 0
          ? videoAspectRatio > viewportAspectRatio
            ? viewport.width / videoAspectRatio
            : viewport.height
          : viewport.height;

      translationX.set(
        clampTranslation(
          translationX.get() + event.changeX,
          currentScale,
          imageWidth,
          viewport.width,
        ),
      );
      translationY.set(
        clampTranslation(
          translationY.get() + event.changeY,
          currentScale,
          imageHeight,
          viewport.height,
        ),
      );
    },
  });
  const gesture = useSimultaneousGestures(pinchGesture, panGesture);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewport((current) =>
      current.width === width && current.height === height ? current : { width, height },
    );
  }, []);

  const reset = useCallback(() => {
    scaleValue.set(1);
    translationX.set(0);
    translationY.set(0);
    setScale(1);
  }, [scaleValue, translationX, translationY]);

  return { scale, scaleStyle, translationStyle, gesture, onLayout, reset };
}
