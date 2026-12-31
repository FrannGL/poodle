import { Buffer } from 'buffer';
import type { DvripMediaChunk } from '../types/dvrip';

export class FrameDemuxer {
  private buffer = Buffer.alloc(0);
  codec: 'h264' | 'h265' | null = null;
  fps: number | null = null;
  width = 0;
  height = 0;

  push(data: Buffer) {
    this.buffer = Buffer.concat([this.buffer, data]);
    const frames: DvripMediaChunk[] = [];
    while (true) {
      const frame = this.popFrame();
      if (frame === null) break;
      if (frame) frames.push(frame);
    }
    return frames;
  }

  private popFrame(): DvripMediaChunk | null | false {
    if (this.buffer.length < 8) return null;
    const type = this.buffer.readUInt32BE(0);
    let headerSize: number;
    let frameLength: number;
    if (type === 0x1fc || type === 0x1fe) {
      if (this.buffer.length < 16) return null;
      const media = this.buffer[4];
      this.codec = media === 3 ? 'h265' : 'h264';
      const fps = this.buffer[5];
      this.fps = fps >= 1 && fps <= 60 ? fps : null;
      this.width = this.buffer[6] * 8;
      this.height = this.buffer[7] * 8;
      headerSize = 16;
      frameLength = this.buffer.readUInt32LE(12);
    } else if (type === 0x1fd) {
      headerSize = 8;
      frameLength = this.buffer.readUInt32LE(4);
    } else if (type === 0x1fa) {
      const frameSize = this.buffer.readUInt16LE(6);
      if (this.buffer.length < 8 + frameSize) return null;
      const codecCode = this.buffer[4];
      const audioFrame = Buffer.from(this.buffer.subarray(8, 8 + frameSize));
      this.buffer = Buffer.from(this.buffer.subarray(8 + frameSize));
      if (codecCode !== 0x0e) return false;
      return { kind: 'audio', frame: audioFrame, codec: 'alaw', sampleRate: 8000 };
    } else if (type === 0x1f9) {
      const frameSize = this.buffer.readUInt16LE(6);
      if (this.buffer.length < 8 + frameSize) return null;
      this.buffer = Buffer.from(this.buffer.subarray(8 + frameSize));
      return false;
    } else {
      const sync = this.findSyncWord();
      if (sync < 0) {
        this.buffer = this.buffer.length > 3 ? Buffer.from(this.buffer.subarray(-3)) : this.buffer;
        return null;
      }
      if (sync > 0) this.buffer = Buffer.from(this.buffer.subarray(sync));
      return false;
    }
    if (frameLength > 16 * 1024 * 1024) throw new Error('La cámara envió un cuadro de video demasiado grande.');
    if (this.buffer.length < headerSize + frameLength) return null;
    const frame = Buffer.from(this.buffer.subarray(headerSize, headerSize + frameLength));
    this.buffer = Buffer.from(this.buffer.subarray(headerSize + frameLength));
    const preparedFrame = this.prepareFrame(frame);
    return {
      kind: 'video',
      frame: preparedFrame,
      codec: this.codec!,
      fps: this.fps,
      width: this.width,
      height: this.height,
    };
  }

  private findSyncWord() {
    for (let index = 1; index + 3 < this.buffer.length; index += 1) {
      if (
        this.buffer[index] === 0 &&
        this.buffer[index + 1] === 0 &&
        this.buffer[index + 2] === 1 &&
        [0xfc, 0xfd, 0xfe, 0xfa, 0xf9].includes(this.buffer[index + 3])
      ) {
        return index;
      }
    }
    return -1;
  }

  private prepareFrame(frame: Buffer) {
    if (!frame.length) return frame;
    if (frame[0] === 0 && frame[1] === 0 && (frame[2] === 1 || (frame[2] === 0 && frame[3] === 1))) {
      return frame;
    }
    return Buffer.concat([Buffer.from([0, 0, 0, 1]), frame]);
  }
}
