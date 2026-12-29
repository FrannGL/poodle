import { useCallback, useMemo, useState } from 'react';
import { useVlcPlayer, useVlcPlayerEvent, useVlcPlayerStatus } from 'rn-vlc-plyr';
import { makeRtspUrl } from '../utils/rtsp';
import type { CameraSettings, StreamQuality } from '../types/camera';

export function useCameraPlayer(
  camera: CameraSettings | null,
  enabled = true,
  streamOverride?: StreamQuality,
) {
  const source = useMemo(() => {
    if (!camera || !enabled) return null;
    return makeRtspUrl(
      streamOverride === undefined ? camera : { ...camera, stream: streamOverride },
    );
  }, [camera, enabled, streamOverride]);

  const player = useVlcPlayer(source, (instance) => {
    instance.muted = true;
    instance.autoPlay = true;
    instance.libvlcOptions = ['--network-caching=300'];
  });
  const status = useVlcPlayerStatus(player);
  const [videoSizeState, setVideoSizeState] = useState({
    source,
    size: { width: 0, height: 0 },
  });

  const updateVideoSize = useCallback(({ width, height }: { width: number; height: number }) => {
    setVideoSizeState((current) => {
      if (
        current.source === source &&
        current.size.width === width &&
        current.size.height === height
      ) {
        return current;
      }
      return { source, size: { width, height } };
    });
  }, [source]);

  useVlcPlayerEvent(player, 'videoSizeChange', updateVideoSize);
  const videoSize =
    videoSizeState.source === source ? videoSizeState.size : { width: 0, height: 0 };

  return {
    player,
    status,
    videoSize,
    isPlaying: status === 'playing',
    isOpening: status === 'opening' || status === 'buffering',
    hasError: status === 'error',
  };
}
