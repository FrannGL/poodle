import { useMemo } from 'react';
import { useVlcPlayer, useVlcPlayerStatus } from 'rn-vlc-plyr';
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

  return {
    player,
    status,
    isPlaying: status === 'playing',
    isOpening: status === 'opening' || status === 'buffering',
    hasError: status === 'error',
  };
}
