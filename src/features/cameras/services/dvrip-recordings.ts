import { DvripClient } from './dvrip-client';
import type { CameraSettings } from '../types/camera';

export type { DvripPlaybackStream, DvripRecording } from '../types/dvrip';
export {
  createDvripRecordingMp4,
  downloadDvripRecording,
  startDvripRecordingStream,
} from './dvrip-recording-playback';

function recordingRange() {
  const end = new Date();
  return { begin: new Date(end.getTime() - 48 * 60 * 60 * 1000), end };
}

export async function listDvripRecordings(camera: CameraSettings) {
  const client = await DvripClient.connect(camera.ip.trim());

  try {
    await client.login(camera);
    const range = recordingRange();
    const recordings = await client.listRecordings(range.begin, range.end);
    return { recordings, ...range };
  } finally {
    client.close();
  }
}
