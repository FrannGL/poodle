import { useRef, useState } from 'react';

type TouchPoint = { pageX: number; pageY: number };

function pinchDistance(touches: readonly TouchPoint[]) {
  if (touches.length < 2) return 0;
  const [first, second] = touches;
  return Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
}

export function useCameraZoom() {
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const startDistance = useRef(0);
  const startScale = useRef(1);

  const beginPinch = (touches: readonly TouchPoint[]) => {
    if (touches.length < 2) return;
    startDistance.current = pinchDistance(touches);
    startScale.current = scaleRef.current;
  };

  const updatePinch = (touches: readonly TouchPoint[]) => {
    const distance = pinchDistance(touches);
    if (!startDistance.current || !distance) return;
    const nextScale = Math.min(
      4,
      Math.max(1, (startScale.current * distance) / startDistance.current),
    );
    scaleRef.current = nextScale;
    setScale(nextScale);
  };

  const endPinch = (touches: readonly TouchPoint[]) => {
    if (touches.length < 2) startDistance.current = 0;
  };

  const reset = () => {
    scaleRef.current = 1;
    setScale(1);
  };

  return { scale, beginPinch, updatePinch, endPinch, reset };
}
