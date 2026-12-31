import { Buffer } from 'buffer';
import * as Crypto from 'expo-crypto';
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

const DVRIP_PORT = 34567;
const HEADER_SIZE = 20;
const PAGE_SIZE = 64;
const SUCCESS_CODES = new Set([100, 110, 111]);
const HASH_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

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

type DvripResponse = {
  Ret?: number;
  SessionID?: string;
  OPFileQuery?: Record<string, unknown>[];
};

type DvripPacket = { messageId: number; payload: Buffer };
type DvripVideoChunk = {
  kind: 'video';
  frame: Buffer;
  codec: 'h264' | 'h265';
  fps: number | null;
  width: number;
  height: number;
};
type DvripAudioChunk = { kind: 'audio'; frame: Buffer; codec: 'alaw'; sampleRate: 8000 };
type DvripMediaChunk = DvripVideoChunk | DvripAudioChunk;
type PacketWaiter = {
  resolve: (packet: DvripPacket) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

function sofiaPasswordHash(md5: string) {
  const bytes = md5.match(/../g)?.map((byte) => Number.parseInt(byte, 16)) ?? [];
  if (bytes.length !== 16) throw new Error('No se pudo preparar el acceso a las grabaciones.');
  return Array.from({ length: 8 }, (_, index) =>
    HASH_ALPHABET[(bytes[index * 2] + bytes[index * 2 + 1]) % HASH_ALPHABET.length],
  ).join('');
}

function makePacket(
  messageId: number,
  payload: Record<string, unknown>,
  session: number,
  sequence: number,
) {
  const body = Buffer.from(`${JSON.stringify(payload)}\n\0`, 'utf8');
  const packet = Buffer.alloc(HEADER_SIZE + body.length);
  packet[0] = 0xff;
  packet[1] = 0;
  packet.writeUInt32LE(session, 4);
  packet.writeUInt32LE(sequence, 8);
  packet.writeUInt16LE(messageId, 14);
  packet.writeUInt32LE(body.length, 16);
  body.copy(packet, HEADER_SIZE);
  return packet;
}

function parseJson(payload: Buffer) {
  const text = payload.toString('utf8').replace(/[\0\n]+$/g, '').trim();
  try {
    return JSON.parse(text) as DvripResponse;
  } catch {
    return null;
  }
}

function formatCameraTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function stepCameraTime(value: string, seconds: number) {
  const [day, clock] = value.split(' ');
  const [year, month, date] = (day ?? '').split('-').map(Number);
  const [hour, minute, second] = (clock ?? '').split(':').map(Number);
  const values = [year, month, date, hour, minute, second];
  if (values.some((part) => !Number.isFinite(part))) return null;
  return formatCameraTime(new Date(year, month - 1, date, hour, minute, second + seconds));
}

function getText(item: Record<string, unknown>, key: string) {
  return typeof item[key] === 'string' ? (item[key] as string) : '';
}

function normalizeRecording(item: Record<string, unknown>, index: number): DvripRecording | null {
  const fileName = getText(item, 'FileName');
  const beginTime = getText(item, 'BeginTime');
  const endTime = getText(item, 'EndTime');
  if (!fileName || !beginTime || !endTime) return null;
  const channel = Number(item.Channel ?? 0);
  return {
    id: `${fileName}|${beginTime}|${endTime}|${index}`,
    fileName,
    beginTime,
    endTime,
    channel: Number.isFinite(channel) ? channel : 0,
    fileType: getText(item, 'Type'),
  };
}

class DvripClient {
  private session = 0;
  private sequence = 0;
  private receiveBuffer = Buffer.alloc(0);
  private packets: DvripPacket[] = [];
  private waiters: PacketWaiter[] = [];
  private closedError: Error | null = null;

  private constructor(private readonly socket: ReturnType<typeof TcpSocket.createConnection>) {
    socket.on('data', (data) => {
      const chunk = typeof data === 'string' ? Buffer.from(data, 'base64') : Buffer.from(data);
      this.receiveBuffer = Buffer.concat([this.receiveBuffer, chunk]);
      this.parsePackets();
    });
    socket.on('error', (error) => this.fail(this.connectionError(error)));
    socket.on('close', () => this.fail(new Error('La cámara cerró la conexión DVRIP.')));
  }

  static async connect(ip: string) {
    return new Promise<DvripClient>((resolve, reject) => {
      let client: DvripClient | null = null;
      const socket = TcpSocket.createConnection(
        { host: ip, port: DVRIP_PORT, connectTimeout: 5000 },
        () => {
          client = new DvripClient(socket);
          resolve(client);
        },
      );
      socket.once('error', (error) => {
        reject(new Error(`No se pudo abrir DVRIP (${DVRIP_PORT}): ${error.message}`));
      });
      socket.once('close', () => {
        if (!client) reject(new Error(`La cámara no abrió DVRIP en el puerto ${DVRIP_PORT}.`));
      });
    });
  }

  private connectionError(error: Error) {
    return new Error(`Se perdió la conexión DVRIP: ${error.message}`);
  }

  private parsePackets() {
    while (this.receiveBuffer.length >= HEADER_SIZE) {
      const payloadLength = this.receiveBuffer.readUInt32LE(16);
      if (payloadLength > 16 * 1024 * 1024) {
        this.fail(new Error('La cámara envió un paquete DVRIP demasiado grande.'));
        return;
      }
      if (this.receiveBuffer.length < HEADER_SIZE + payloadLength) return;
      const messageId = this.receiveBuffer.readUInt16LE(14);
      const responseSession = this.receiveBuffer.readUInt32LE(4);
      const payload = Buffer.from(
        this.receiveBuffer.subarray(HEADER_SIZE, HEADER_SIZE + payloadLength),
      );
      this.receiveBuffer = Buffer.from(this.receiveBuffer.subarray(HEADER_SIZE + payloadLength));
      if (responseSession) this.session = responseSession;
      const waiter = this.waiters.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.resolve({ messageId, payload });
      } else {
        this.packets.push({ messageId, payload });
      }
    }
  }

  private fail(error: Error) {
    if (this.closedError) return;
    this.closedError = error;
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }

  private receive(timeoutMs = 8000) {
    const packet = this.packets.shift();
    if (packet) return Promise.resolve(packet);
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise<DvripPacket>((resolve, reject) => {
      const waiter: PacketWaiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((current) => current !== waiter);
          reject(new Error('La cámara tardó demasiado en responder a DVRIP.'));
        }, timeoutMs),
      };
      this.waiters.push(waiter);
    });
  }

  private send(messageId: number, payload: Record<string, unknown>) {
    if (this.closedError) throw this.closedError;
    const withSession = this.session
      ? { ...payload, SessionID: `0x${this.session.toString(16).padStart(8, '0').toUpperCase()}` }
      : payload;
    this.socket.write(makePacket(messageId, withSession, this.session, this.sequence++));
  }

  async command(messageId: number, payload: Record<string, unknown>, timeoutMs = 8000) {
    this.send(messageId, payload);
    const packet = await this.receive(timeoutMs);
    const response = parseJson(packet.payload);
    if (!response) throw new Error('La cámara respondió con un paquete DVRIP inválido.');
    return response;
  }

  async login(camera: CameraSettings) {
    const md5 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, camera.password);
    const response = await this.command(1000, {
      EncryptType: 'MD5',
      LoginType: 'DVRIP-Web',
      PassWord: sofiaPasswordHash(md5),
      UserName: camera.username.trim(),
    });
    if (!SUCCESS_CODES.has(response.Ret ?? -1) || !response.SessionID) {
      throw new Error('DVRIP rechazó el usuario o la contraseña de la cámara.');
    }
    const session = Number.parseInt(response.SessionID, 16);
    if (!Number.isFinite(session)) throw new Error('La cámara devolvió una sesión DVRIP inválida.');
    this.session = session;
  }

  async listRecordings(begin: Date, end: Date) {
    const originStart = formatCameraTime(begin);
    let cursor = originStart;
    let windowEnd = formatCameraTime(end);
    const records = new Map<string, DvripRecording>();

    for (let pageNumber = 0; pageNumber < 48; pageNumber += 1) {
      const response = await this.command(1440, {
        Name: 'OPFileQuery',
        OPFileQuery: {
          BeginTime: cursor,
          Channel: 0,
          DriverTypeMask: '0x0000FFFF',
          EndTime: windowEnd,
          Event: '*',
          StreamType: '0x00000000',
          Type: 'h264',
        },
      });
      if (response.Ret === 109 || response.Ret === 119) break;
      if (!SUCCESS_CODES.has(response.Ret ?? -1)) {
        throw new Error(`La cámara rechazó la consulta de grabaciones (DVRIP ${response.Ret ?? 'sin código'}).`);
      }
      const page = response.OPFileQuery ?? [];
      let added = 0;
      page.forEach((item, index) => {
        const recording = normalizeRecording(item, pageNumber * PAGE_SIZE + index);
        if (!recording) return;
        const key = `${recording.fileName}|${recording.beginTime}|${recording.endTime}|${recording.channel}`;
        if (records.has(key)) return;
        records.set(key, recording);
        added += 1;
      });
      if (page.length < PAGE_SIZE || added === 0) break;

      const firstTime = getText(page[0] ?? {}, 'BeginTime');
      const lastTime = getText(page[page.length - 1] ?? {}, 'BeginTime');
      if (lastTime > firstTime) {
        const next = stepCameraTime(lastTime, 1);
        if (!next || next <= cursor || next >= windowEnd) break;
        cursor = next;
      } else {
        if (lastTime <= originStart) break;
        windowEnd = lastTime;
        cursor = originStart;
      }
    }

    return Array.from(records.values()).sort((left, right) =>
      right.beginTime.localeCompare(left.beginTime),
    );
  }

  async *download(recording: DvripRecording): AsyncGenerator<DvripMediaChunk> {
    const playback = (action: string) => ({
      Name: 'OPPlayBack',
      OPPlayBack: {
        Action: action,
        Parameter: {
          PlayMode: 'ByName',
          FileName: recording.fileName,
          StreamType: 0,
          Value: 0,
          TransMode: 'TCP',
          Channel: recording.channel,
        },
        StartTime: recording.beginTime,
        EndTime: recording.endTime,
      },
    });
    const claim = await this.command(1424, playback('Claim'));
    if (!SUCCESS_CODES.has(claim.Ret ?? -1)) throw new Error('La cámara rechazó la reproducción del clip.');
    this.send(1420, playback('DownloadStart'));
    let firstJsonSeen = false;
    const demuxer = new FrameDemuxer();
    try {
      while (true) {
        const packet = await this.receive(25000);
        if (packet.messageId === 1423 || packet.payload.length === 0) break;
        const text = packet.payload.toString('utf8').replace(/[\0\n]+$/g, '').trim();
        if (!firstJsonSeen && (text.startsWith('{') || text.startsWith('['))) {
          firstJsonSeen = true;
          const status = parseJson(packet.payload);
          if (status?.Ret !== undefined && !SUCCESS_CODES.has(status.Ret)) {
            throw new Error(`La cámara no pudo iniciar el clip (DVRIP ${status.Ret}).`);
          }
          continue;
        }
        for (const frame of demuxer.push(packet.payload)) {
          if (frame.kind === 'audio') {
            yield frame;
            continue;
          }
          if (!demuxer.codec) throw new Error('La cámara no indicó el codec del video.');
          yield {
            kind: 'video',
            frame: frame.frame,
            codec: demuxer.codec,
            fps: demuxer.fps,
            width: demuxer.width,
            height: demuxer.height,
          };
        }
      }
    } finally {
      try {
        this.send(1420, playback('DownloadStop'));
      } catch {
        // Closing the DVRIP socket also stops a camera download.
      }
    }
  }

  close() {
    this.fail(new Error('La conexión DVRIP se cerró.'));
    this.socket.destroy();
  }
}

class FrameDemuxer {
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
  let codec: 'h264' | 'h265' | null = null;
  let fps = 15;
  let sequenceNumber = 0;
  let bytesDownloaded = 0;
  let finalized = false;

  try {
    for await (const chunk of downloadDvripRecording(camera, recording)) {
      if (chunk.kind !== 'video') continue;
      if (!output) {
        codec = chunk.codec;
        fps = chunk.fps ?? 15;
        videoSource = new EncodedVideoPacketSource(codec === 'h265' ? 'hevc' : 'avc');
        output = new Output({ format: new Mp4OutputFormat(), target });
        output.addVideoTrack(videoSource, { frameRate: fps });
        await output.start();
      }
      if (chunk.codec !== codec) throw new Error('El clip cambió de códec durante la descarga.');
      const packetDuration = 1 / fps;
      const packet = new EncodedPacket(
        new Uint8Array(chunk.frame),
        isKeyframe(chunk.frame, codec) ? 'key' : 'delta',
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
