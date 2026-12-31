import { Buffer } from 'buffer';
import TcpSocket from 'react-native-tcp-socket';
import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  StreamTarget,
} from 'mediabunny';
import type { CameraSettings } from '../types/camera';
import { DvripClient } from './dvrip-client';
import type { DvripMediaChunk, DvripPlaybackStream, DvripRecording, DvripVideoChunk } from '../types/dvrip';

export async function startDvripRecordingStream(
  camera: CameraSettings,
  recording: DvripRecording,
  onProgress?: (bytesSent: number) => void,
  onError?: (error: Error) => void,
) {
  const client = await DvripClient.connect(camera.ip.trim());
  let server: ReturnType<typeof TcpSocket.createServer> | null = null;
  let activeSocket: ReturnType<typeof TcpSocket.createConnection> | null = null;
  let stopped = false;
  let served = false;
  let connectionTimer: ReturnType<typeof setTimeout> | null = null;
  let iterator: AsyncGenerator<DvripMediaChunk> | null = null;
  let output: Output | null = null;
  let outputStarted = false;
  let outputFinalized = false;
  let writeChain = Promise.resolve();
  let bytesSent = 0;
  const pendingChunks: Buffer[] = [];

  const writeToClient = async (chunk: Buffer) => {
    const socket = activeSocket;
    if (stopped || !socket || socket.destroyed) return;
    if (!socket.write(chunk)) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          socket.off('drain', finish);
          socket.off('close', finish);
          socket.off('error', finish);
          resolve();
        };
        socket.once('drain', finish);
        socket.once('close', finish);
        socket.once('error', finish);
      });
    }
    bytesSent += chunk.length;
    onProgress?.(bytesSent);
  };

  const enqueueOutputChunk = (data: Uint8Array) => {
    const chunk = Buffer.from(data);
    if (stopped) return;
    if (!activeSocket) {
      pendingChunks.push(chunk);
      return;
    }
    writeChain = writeChain.then(() => writeToClient(chunk));
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (connectionTimer) clearTimeout(connectionTimer);
    activeSocket?.destroy();
    server?.close();
    client.close();
    void iterator?.return(undefined);
    if (outputStarted && !outputFinalized) void output?.cancel().catch(() => undefined);
  };

  try {
    await client.login(camera);
    iterator = client.download(recording);
    const initialMedia: DvripMediaChunk[] = [];
    let firstVideo: DvripVideoChunk | null = null;
    while (!firstVideo) {
      const result = await iterator.next();
      if (result.done) break;
      initialMedia.push(result.value);
      if (result.value.kind === 'video') firstVideo = result.value;
    }
    if (!firstVideo || firstVideo.frame.length === 0) {
      throw new Error('La cámara no envió cuadros de video para ese clip.');
    }

    const codec = firstVideo.codec;
    const fps = firstVideo.fps;
    const frameRate = fps ?? 15;
    if (firstVideo.width <= 0 || firstVideo.height <= 0) {
      throw new Error('La cámara no indicó el tamaño de los cuadros del clip.');
    }
    const streamTarget = new StreamTarget(
      new WritableStream({
        write: ({ data }) => enqueueOutputChunk(data),
      }),
    );
    output = new Output({
      format: new MovOutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 0.35 }),
      target: streamTarget,
    });
    const videoSource = new EncodedVideoPacketSource(codec === 'h265' ? 'hevc' : 'avc');
    const audioSource = new EncodedAudioPacketSource('alaw');
    output.addVideoTrack(videoSource, { frameRate });
    output.addAudioTrack(audioSource, {
      decoderConfig: { codec: 'alaw', sampleRate: 8000, numberOfChannels: 1 },
    });
    await output.start();
    outputStarted = true;

    let videoSequence = 0;
    let audioSequence = 0;
    let videoTimestamp = 0;
    let audioTimestamp = 0;
    const addMediaChunk = async (chunk: DvripMediaChunk) => {
      if (chunk.kind === 'audio') {
        const duration = chunk.frame.length / chunk.sampleRate;
        await audioSource.add(
          new EncodedPacket(new Uint8Array(chunk.frame), 'key', audioTimestamp, duration, audioSequence),
        );
        audioTimestamp += duration;
        audioSequence += 1;
        return;
      }
      if (chunk.codec !== codec) throw new Error('El clip cambió de códec durante la reproducción.');
      const duration = 1 / (chunk.fps ?? frameRate);
      await videoSource.add(
        new EncodedPacket(
          new Uint8Array(chunk.frame),
          isKeyframe(chunk.frame, codec) ? 'key' : 'delta',
          videoTimestamp,
          duration,
          videoSequence,
        ),
        videoSequence === 0
          ? {
              decoderConfig: {
                codec: codec === 'h265' ? 'hvc1.1.6.L93' : getAvcCodecString(chunk.frame),
                codedWidth: chunk.width,
                codedHeight: chunk.height,
              },
            }
          : undefined,
      );
      videoTimestamp += duration;
      videoSequence += 1;
    };

    server = TcpSocket.createServer({ noDelay: true }, (socket) => {
      if (served || stopped) {
        socket.destroy();
        return;
      }
      served = true;
      if (connectionTimer) clearTimeout(connectionTimer);
      activeSocket = socket;
      socket.setNoDelay(true);
      socket.on('close', stop);
      socket.on('error', (error) => {
        if (!stopped) onError?.(new Error(`VLC perdió la reproducción: ${error.message}`));
        stop();
      });
      const queued = pendingChunks.splice(0);
      for (const chunk of queued) writeChain = writeChain.then(() => writeToClient(chunk));
    });

    await new Promise<void>((resolve, reject) => {
      server?.once('error', reject);
      server?.listen({ port: 0, host: '127.0.0.1' }, resolve);
    });
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('No pudimos iniciar la reproducción local del clip.');
    }
    connectionTimer = setTimeout(() => {
      if (served || stopped) return;
      onError?.(new Error('VLC no pudo abrir el flujo local del clip.'));
      stop();
    }, 15000);

    void (async () => {
      try {
        for (const chunk of initialMedia) await addMediaChunk(chunk);
        while (!stopped) {
          const result = await iterator!.next();
          if (result.done) break;
          await addMediaChunk(result.value);
        }
        if (!stopped) {
          await output!.finalize();
          outputFinalized = true;
          await writeChain;
          const socket = activeSocket as ReturnType<typeof TcpSocket.createConnection> | null;
          if (socket && !socket.destroyed) socket.end();
          stop();
        }
      } catch (error) {
        if (!stopped) {
          onError?.(error instanceof Error ? error : new Error('Se interrumpió el flujo del clip.'));
        }
        stop();
      }
    })();

    return {
      uri: `tcp://127.0.0.1:${address.port}`,
      codec,
      fps,
      stop,
    } satisfies DvripPlaybackStream;
  } catch (error) {
    stop();
    throw error;
  }
}


export async function *downloadDvripRecording(
  camera: CameraSettings,
  recording: DvripRecording,
): AsyncGenerator<DvripMediaChunk> {
  const client = await DvripClient.connect(camera.ip.trim());
  try {
    await client.login(camera);
    yield* client.download(recording);
  } finally {
    client.close();
  }
}


function getAvcCodecString(frame: Uint8Array) {
  for (let index = 0; index + 7 < frame.length; index += 1) {
    let nalIndex = -1;
    if (frame[index] === 0 && frame[index + 1] === 0 && frame[index + 2] === 0 && frame[index + 3] === 1) {
      nalIndex = index + 4;
    } else if (frame[index] === 0 && frame[index + 1] === 0 && frame[index + 2] === 1) {
      nalIndex = index + 3;
    }
    if (nalIndex >= 0 && (frame[nalIndex]! & 0x1f) === 7) {
      return `avc1.${Array.from(frame.subarray(nalIndex + 1, nalIndex + 4), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    }
  }
  return 'avc1.42E01E';
}

function isKeyframe(frame: Uint8Array, codec: 'h264' | 'h265') {
  for (let index = 0; index + 4 < frame.length; index += 1) {
    let nalIndex = -1;
    if (frame[index] === 0 && frame[index + 1] === 0 && frame[index + 2] === 0 && frame[index + 3] === 1) {
      nalIndex = index + 4;
    } else if (frame[index] === 0 && frame[index + 1] === 0 && frame[index + 2] === 1) {
      nalIndex = index + 3;
    }
    if (nalIndex < 0 || nalIndex >= frame.length) continue;
    const nalType = codec === 'h264' ? frame[nalIndex]! & 0x1f : (frame[nalIndex]! >> 1) & 0x3f;
    if (codec === 'h264' ? nalType === 5 : nalType >= 16 && nalType <= 21) return true;
  }
  return false;
}

export async function createDvripRecordingMp4(
  camera: CameraSettings,
  recording: DvripRecording,
  videoSize: { width: number; height: number },
  onProgress?: (bytesDownloaded: number) => void,
  onStageChange?: (stage: 'muxing') => void,
) {
  if (!Number.isInteger(videoSize.width) || !Number.isInteger(videoSize.height) || videoSize.width <= 0 || videoSize.height <= 0) {
    throw new Error('Esperá a que cargue el video antes de compartir el clip.');
  }
  const target = new BufferTarget();
  let output: Output | null = null;
  let videoSource: EncodedVideoPacketSource | null = null;
  let audioSource: EncodedAudioPacketSource | null = null;
  let codec: 'h264' | 'h265' | null = null;
  let fps = 15;
  let sequenceNumber = 0;
  let audioSequenceNumber = 0;
  let audioTimestamp = 0;
  let bytesDownloaded = 0;
  let finalized = false;
  const pendingAudio: Extract<DvripMediaChunk, { kind: 'audio' }>[] = [];

  const addAudioChunk = async (chunk: Extract<DvripMediaChunk, { kind: 'audio' }>) => {
    if (!audioSource) {
      pendingAudio.push(chunk);
      return;
    }
    const pcm = decodeAlawToPcm16(chunk.frame);
    const duration = chunk.frame.length / chunk.sampleRate;
    await audioSource.add(
      new EncodedPacket(pcm, 'key', audioTimestamp, duration, audioSequenceNumber),
    );
    audioTimestamp += duration;
    audioSequenceNumber += 1;
    bytesDownloaded += chunk.frame.length;
    onProgress?.(bytesDownloaded);
  };

  try {
    for await (const chunk of downloadDvripRecording(camera, recording)) {
      if (chunk.kind === 'audio') {
        await addAudioChunk(chunk);
        continue;
      }
      if (!output) {
        codec = chunk.codec;
        fps = chunk.fps ?? 15;
        videoSource = new EncodedVideoPacketSource(codec === 'h265' ? 'hevc' : 'avc');
        audioSource = new EncodedAudioPacketSource('pcm-s16');
        output = new Output({ format: new Mp4OutputFormat(), target });
        output.addVideoTrack(videoSource, { frameRate: fps });
        output.addAudioTrack(audioSource, {
          decoderConfig: { codec: 'pcm-s16', sampleRate: 8000, numberOfChannels: 1 },
        });
        await output.start();
        for (const audioChunk of pendingAudio.splice(0)) await addAudioChunk(audioChunk);
      }
      if (chunk.codec !== codec) throw new Error('El clip cambió de códec durante la descarga.');
      const packetDuration = 1 / fps;
      const packet = new EncodedPacket(
        new Uint8Array(chunk.frame),
        isKeyframe(chunk.frame, chunk.codec) ? 'key' : 'delta',
        sequenceNumber * packetDuration,
        packetDuration,
        sequenceNumber,
      );
      await videoSource!.add(
        packet,
        sequenceNumber === 0
          ? {
              decoderConfig: {
                codec: codec === 'h265' ? 'hvc1.1.6.L93' : getAvcCodecString(chunk.frame),
                codedWidth: videoSize.width,
                codedHeight: videoSize.height,
              },
            }
          : undefined,
      );
      sequenceNumber += 1;
      bytesDownloaded += chunk.frame.length;
      onProgress?.(bytesDownloaded);
    }

    if (!output || !codec || sequenceNumber === 0) {
      throw new Error('La cámara no envió cuadros de video para ese clip.');
    }
    onStageChange?.('muxing');
    await output.finalize();
    finalized = true;
    if (!target.buffer || target.buffer.byteLength === 0) {
      throw new Error('No pudimos generar el archivo MP4 del clip.');
    }
    return { bytes: target.buffer, codec };
  } catch (error) {
    if (output && !finalized) {
      try {
        await output.cancel();
      } catch {
        // Keep the original muxing error.
      }
    }
    throw error;
  }
}

function decodeAlawToPcm16(frame: Uint8Array) {
  const pcm = new Uint8Array(frame.length * 2);
  const view = new DataView(pcm.buffer);
  for (let index = 0; index < frame.length; index += 1) {
    let value = frame[index]! ^ 0x55;
    let sample = (value & 0x0f) << 4;
    const segment = (value & 0x70) >> 4;
    if (segment === 0) {
      sample += 8;
    } else if (segment === 1) {
      sample += 0x108;
    } else {
      sample = (sample + 0x108) << (segment - 1);
    }
    view.setInt16(index * 2, value & 0x80 ? sample : -sample, true);
  }
  return pcm;
}
