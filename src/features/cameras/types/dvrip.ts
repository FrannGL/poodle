import type { Buffer } from 'buffer';

export type DvripRecording = {
  id: string;
  fileName: string;
  beginTime: string;
  endTime: string;
  channel: number;
  fileType: string;
};

export type DvripPlaybackStream = {
  uri: string;
  codec: 'h264' | 'h265';
  fps: number | null;
  stop: () => void;
};

export type DvripVideoChunk = {
  kind: 'video';
  frame: Buffer;
  codec: 'h264' | 'h265';
  fps: number | null;
  width: number;
  height: number;
};

export type DvripAudioChunk = {
  kind: 'audio';
  frame: Buffer;
  codec: 'alaw';
  sampleRate: 8000;
};

export type DvripMediaChunk = DvripVideoChunk | DvripAudioChunk;
