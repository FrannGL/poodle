import { Buffer } from 'buffer';
import * as Crypto from 'expo-crypto';
import TcpSocket from 'react-native-tcp-socket';
import type { CameraSettings } from '../types/camera';
import { FrameDemuxer } from './dvrip-frame-demuxer';
import type { DvripMediaChunk, DvripRecording } from '../types/dvrip';

const DVRIP_PORT = 34567;
const HEADER_SIZE = 20;
const PAGE_SIZE = 64;
const SUCCESS_CODES = new Set([100, 110, 111]);
const HASH_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

type DvripResponse = {
  Ret?: number;
  SessionID?: string;
  OPFileQuery?: Record<string, unknown>[];
};

type DvripPacket = { messageId: number; payload: Buffer };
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

export class DvripClient {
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

