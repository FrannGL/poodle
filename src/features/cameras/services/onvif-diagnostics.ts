import * as Crypto from 'expo-crypto';
import type { CameraSettings } from '../types/camera';

type OnvifProfile = {
  name: string;
  token: string;
  hasPtz: boolean;
};

const ONVIF_ROOT = '/onvif';
const SOAP_CONTENT_TYPE = 'application/soap+xml; charset=utf-8';
const DIGEST_ALPHABET = '0123456789abcdef';

function quotedHeaderValue(value: string) {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function makeNonce(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => DIGEST_ALPHABET[byte & 0x0f]).join('');
}

function parseDigestChallenge(header: string | null) {
  if (!header?.startsWith('Digest ')) throw new Error('La cámara no ofreció autenticación Digest.');

  const parameters = new Map<string, string>();
  for (const match of header
    .slice('Digest '.length)
    .matchAll(/([a-zA-Z][\w-]*)=(?:"([^"]*)"|([^,\s]+))/g)) {
    parameters.set(match[1].toLowerCase(), match[2] ?? match[3] ?? '');
  }

  const realm = parameters.get('realm');
  const nonce = parameters.get('nonce');
  const qop = parameters
    .get('qop')
    ?.split(',')
    .map((value) => value.trim());
  if (!realm || !nonce || !qop?.includes('auth')) {
    throw new Error('La cámara devolvió un desafío Digest no compatible.');
  }

  return { realm, nonce, opaque: parameters.get('opaque') };
}

async function createDigestAuthorization(
  method: string,
  uri: string,
  username: string,
  password: string,
  challengeHeader: string | null,
) {
  const { realm, nonce, opaque } = parseDigestChallenge(challengeHeader);
  const randomBytes = await Crypto.getRandomBytesAsync(16);
  const cnonce = makeNonce(randomBytes);
  const nonceCount = '00000001';
  const ha1 = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.MD5,
    `${username}:${realm}:${password}`,
  );
  const ha2 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, `${method}:${uri}`);
  const response = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.MD5,
    `${ha1}:${nonce}:${nonceCount}:${cnonce}:auth:${ha2}`,
  );

  const fields = [
    `username="${quotedHeaderValue(username)}"`,
    `realm="${quotedHeaderValue(realm)}"`,
    `nonce="${quotedHeaderValue(nonce)}"`,
    `uri="${quotedHeaderValue(uri)}"`,
    `response="${response}"`,
    'algorithm=MD5',
    'qop=auth',
    `nc=${nonceCount}`,
    `cnonce="${cnonce}"`,
  ];
  if (opaque) fields.push(`opaque="${quotedHeaderValue(opaque)}"`);
  return `Digest ${fields.join(', ')}`;
}

function soapEnvelope(operation: string, namespace: string, operationBody = '') {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:op="${namespace}" ` +
    `xmlns:tt="http://www.onvif.org/ver10/schema">` +
    `<s:Body><op:${operation}>${operationBody}</op:${operation}></s:Body></s:Envelope>`
  );
}

async function requestOnvif(
  camera: CameraSettings,
  service: 'media_service' | 'ptz_service',
  action: string,
  operation: string,
  namespace: string,
  operationBody = '',
) {
  const uri = `${ONVIF_ROOT}/${service}`;
  const url = `http://${camera.ip}:8899${uri}`;
  const body = soapEnvelope(operation, namespace, operationBody);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const headers = {
      'Content-Type': SOAP_CONTENT_TYPE,
      SOAPAction: action,
    };
    const challenge = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    if (challenge.ok) {
      const response = await challenge.text();
      if (/<(?:[\w-]+:)?Fault\b/i.test(response)) {
        throw new Error('La cámara devolvió un error ONVIF.');
      }
      return response;
    }
    if (challenge.status !== 401) {
      throw new Error(`ONVIF respondió HTTP ${challenge.status} al iniciar autenticación.`);
    }

    const authorization = await createDigestAuthorization(
      'POST',
      uri,
      camera.username,
      camera.password,
      challenge.headers.get('www-authenticate'),
    );
    const response = await fetch(url, {
      method: 'POST',
      headers: { ...headers, Authorization: authorization },
      body,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`ONVIF respondió HTTP ${response.status}.`);
    const responseBody = await response.text();
    if (/<(?:[\w-]+:)?Fault\b/i.test(responseBody)) {
      throw new Error('La cámara devolvió un error ONVIF autenticado.');
    }
    return responseBody;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`La cámara tardó demasiado en responder a ${service}.`);
    }
    if (error instanceof Error && /cancel|network|fetch/i.test(error.message)) {
      throw new Error(`No se pudo completar la conexión ONVIF con ${service}: ${error.message}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export type PtzDirection = 'up' | 'down' | 'left' | 'right';

export async function findPtzProfile(camera: CameraSettings) {
  const profilesXml = await requestOnvif(
    camera,
    'media_service',
    'http://www.onvif.org/ver10/media/wsdl/GetProfiles',
    'GetProfiles',
    'http://www.onvif.org/ver10/media/wsdl',
  );
  const profiles = parseProfiles(profilesXml);
  return (
    profiles.find((profile) => profile.name === 'mainStream00' && profile.hasPtz) ??
    profiles.find((profile) => profile.hasPtz) ??
    null
  );
}

export async function pulsePtz(
  camera: CameraSettings,
  profileToken: string,
  direction: PtzDirection,
) {
  const encodedProfileToken = escapeXml(profileToken);
  const profile = `<tt:ProfileToken>${encodedProfileToken}</tt:ProfileToken>`;
  const velocity = {
    up: { x: 0, y: 0.04 },
    down: { x: 0, y: -0.04 },
    left: { x: 0.04, y: 0 },
    right: { x: -0.04, y: 0 },
  }[direction];

  try {
    await requestOnvif(
      camera,
      'ptz_service',
      'http://www.onvif.org/ver20/ptz/wsdl/ContinuousMove',
      'ContinuousMove',
      'http://www.onvif.org/ver20/ptz/wsdl',
      `${profile}<tt:Velocity><tt:PanTilt x="${velocity.x}" y="${velocity.y}"/><tt:Zoom x="0"/></tt:Velocity><tt:Timeout>PT1S</tt:Timeout>`,
    );
    await new Promise((resolve) => setTimeout(resolve, 350));
  } finally {
    await requestOnvif(
      camera,
      'ptz_service',
      'http://www.onvif.org/ver20/ptz/wsdl/Stop',
      'Stop',
      'http://www.onvif.org/ver20/ptz/wsdl',
      `${profile}<tt:PanTilt>true</tt:PanTilt><tt:Zoom>true</tt:Zoom>`,
    );
  }
}

function decodeXmlText(value: string) {
  return value
    .replace(/<[^>]*>/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .trim();
}

function readTag(value: string, tag: string) {
  const match = value.match(
    new RegExp(
      `<(?:(?:[\\w-]+):)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[\\w-]+):)?${tag}\\s*>`,
      'i',
    ),
  );
  return match ? decodeXmlText(match[1]) : '';
}

function parseProfiles(xml: string): OnvifProfile[] {
  const blocks =
    xml.match(/<(?:[\w-]+:)?Profiles\b[^>]*>[\s\S]*?<\/(?:[\w-]+:)?Profiles\s*>/gi) ?? [];
  return blocks.map((block, index) => {
    const token = block.match(/\btoken="([^"]+)"/i)?.[1] ?? `profile-${index + 1}`;
    return {
      name: readTag(block, 'Name') || token,
      token,
      hasPtz: /<(?:[\w-]+:)?PTZConfiguration\b/i.test(block),
    };
  });
}
