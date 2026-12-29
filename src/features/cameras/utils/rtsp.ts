import type { CameraSettings } from '../types/camera';

export function makeRtspUrl(camera: CameraSettings) {
  return `rtsp://${camera.ip.trim()}:554/user=${encodeURIComponent(camera.username)}&password=${encodeURIComponent(camera.password)}&channel=1&stream=${camera.stream}.sdp`;
}
