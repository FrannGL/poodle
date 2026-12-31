import { Buffer } from 'buffer';
import * as Crypto from 'expo-crypto';
import TcpSocket from 'react-native-tcp-socket';
import type { CameraSettings } from '../types/camera';

const DVRIP_PORT = 34567;
const HEADER_SIZE = 20;
const SUCCESS_CODES = new Set([100, 110, 111]);
const HASH_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

type DvripResponse = {
  Ret?: number;
  SessionID?: string;
  OPFileQuery?: Record<string, unknown>[];
};

function soFiaPasswordHash(md5: string) {
  const bytes = md5.match(/../g)?.map((byte) => Number.parseInt(byte, 16)) ?? [];
  if (bytes.length !== 16) throw new Error('No se pudo preparar el acceso DVRIP.');
  return Array.from({ length: 8 }, (_, index) =>
    HASH_ALPHABET[(bytes[index * 2] + bytes[index * 2 + 1]) % HASH_ALPHABET.length],
  ).join('');
}

function makePacket(messageId: number, payload: Record<string, unknown>, session = 0, sequence = 0) {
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

function parseResponse(payload: Buffer): DvripResponse {
  const text = payload.toString('utf8').replace(/[\0\n]+$/g, '').trim();
  try {
    return JSON.parse(text) as DvripResponse;
  } catch {
    throw new Error('La cámara respondió con un paquete DVRIP inválido.');
  }
}

function formatCameraTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export async function checkDvripRecordings(camera: CameraSettings) {
  const md5 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, camera.password);
  const passwordHash = soFiaPasswordHash(md5);

  return new Promise<{ count: number; beginTime: string; endTime: string }>((resolve, reject) => {
    const socket = TcpSocket.createConnection(
      { host: camera.ip.trim(), port: DVRIP_PORT, connectTimeout: 5000 },
      () => {},
    );
    let pending: ((response: DvripResponse) => void) | null = null;
    let pendingReject: ((error: Error) => void) | null = null;
    let receiveBuffer = Buffer.alloc(0);
    let session = 0;
    let sequence = 0;
    let settled = false;

    const finish = (error?: Error, result?: { count: number; beginTime: string; endTime: string }) => {
      if (settled) return;
      settled = true;
      pendingReject = null;
      pending = null;
      socket.destroy();
      if (error) reject(error);
      else if (result) resolve(result);
    };

    const receiveCommand = (messageId: number, payload: Record<string, unknown>) =>
      new Promise<DvripResponse>((commandResolve, commandReject) => {
        const timeout = setTimeout(() => {
          pending = null;
          pendingReject = null;
          commandReject(new Error('La cámara tardó demasiado en responder a DVRIP.'));
        }, 7000);
        pending = (response) => {
          clearTimeout(timeout);
          pendingReject = null;
          commandResolve(response);
        };
        pendingReject = (error) => {
          clearTimeout(timeout);
          pending = null;
          commandReject(error);
        };
        socket.write(makePacket(messageId, payload, session, sequence++));
      });

    socket.on('data', (data) => {
      const chunk = typeof data === 'string' ? Buffer.from(data, 'base64') : Buffer.from(data);
      receiveBuffer = Buffer.concat([receiveBuffer, chunk]);
      while (receiveBuffer.length >= HEADER_SIZE) {
        const responseSession = receiveBuffer.readUInt32LE(4);
        const payloadLength = receiveBuffer.readUInt32LE(16);
        if (payloadLength > 1024 * 1024) {
          finish(new Error('La cámara envió un paquete DVRIP demasiado grande.'));
          return;
        }
        if (receiveBuffer.length < HEADER_SIZE + payloadLength) return;
        const responsePayload = Buffer.from(
          receiveBuffer.subarray(HEADER_SIZE, HEADER_SIZE + payloadLength),
        );
        receiveBuffer = Buffer.from(receiveBuffer.subarray(HEADER_SIZE + payloadLength));
        session = responseSession;
        const response = parseResponse(responsePayload);
        pending?.(response);
      }
    });
    socket.on('error', (error) => {
      const message = /timeout/i.test(error.message)
        ? 'No se pudo abrir el puerto DVRIP 34567 de la cámara.'
        : `No se pudo conectar por DVRIP: ${error.message}`;
      pendingReject?.(new Error(message));
      finish(new Error(message));
    });
    socket.on('close', () => {
      if (!settled) {
        const error = new Error('La cámara cerró la conexión DVRIP antes de completar la prueba.');
        pendingReject?.(error);
        finish(error);
      }
    });

    socket.once('connect', () => {
      void (async () => {
        try {
          const login = await receiveCommand(1000, {
            EncryptType: 'MD5',
            LoginType: 'DVRIP-Web',
            PassWord: passwordHash,
            UserName: camera.username.trim(),
          });
          if (!SUCCESS_CODES.has(login.Ret ?? -1) || !login.SessionID) {
            throw new Error('DVRIP rechazó el usuario o la contraseña de la cámara.');
          }
          session = Number.parseInt(login.SessionID, 16);
          if (!Number.isFinite(session)) throw new Error('La cámara devolvió una sesión DVRIP inválida.');

          const end = new Date();
          const begin = new Date(end.getTime() - 48 * 60 * 60 * 1000);
          const result = await receiveCommand(
            1440,
            {
              Name: 'OPFileQuery',
              OPFileQuery: {
                BeginTime: formatCameraTime(begin),
                Channel: 0,
                DriverTypeMask: '0x0000FFFF',
                EndTime: formatCameraTime(end),
                Event: '*',
                StreamType: '0x00000000',
                Type: 'h264',
              },
            },
          );
          if (!SUCCESS_CODES.has(result.Ret ?? -1) && result.Ret !== 109 && result.Ret !== 119) {
            throw new Error(`La cámara rechazó la consulta de grabaciones (DVRIP ${result.Ret ?? 'sin código'}).`);
          }
          finish(undefined, {
            count: result.OPFileQuery?.length ?? 0,
            beginTime: formatCameraTime(begin),
            endTime: formatCameraTime(end),
          });
        } catch (error) {
          finish(error instanceof Error ? error : new Error('Falló la consulta DVRIP.'));
        }
      })();
    });
  });
}
