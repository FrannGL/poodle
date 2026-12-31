import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVlcPlayer, useVlcPlayerEvent, useVlcPlayerStatus, type VlcSourceInput } from 'rn-vlc-plyr';
import { makeRtspUrl } from '../utils/rtsp';
import type { CameraSettings, StreamQuality } from '../types/camera';

export function useCameraPlayer(
  camera: CameraSettings | null,
  enabled = true,
  streamOverride?: StreamQuality,
  sourceOverride?: VlcSourceInput,
  muted = true,
) {
  const source = useMemo(() => {
    if (!camera || !enabled) return null;
    if (sourceOverride !== undefined) return sourceOverride;
    return makeRtspUrl(
      streamOverride === undefined ? camera : { ...camera, stream: streamOverride },
    );
  }, [camera, enabled, sourceOverride, streamOverride]);

  const player = useVlcPlayer(source, (instance) => {
    instance.muted = muted;
    instance.autoPlay = true;
    instance.libvlcOptions = ['--network-caching=300'];
  });
  useEffect(() => {
    // VLC is an imperative native player; mute is a runtime control on that instance.
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [muted, player]);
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
