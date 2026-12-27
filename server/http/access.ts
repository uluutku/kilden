/**
 * Who may use the API. Requests from this PC may do everything. When the home network option is on,
 * other devices get in with a private key, and may not change where files go or what gets called.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import { config, saveConfig } from '../config.ts';

const LOOPBACK_ADDRESSES = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];
const COOKIE = 'kilden';
const ONE_YEAR_SECONDS = 31_536_000;

export const createLanKey = (): string => randomBytes(12).toString('hex');

export function ensureLanKey(): void {
  if (config.lan && !config.lanKey) saveConfig({ lanKey: createLanKey() });
}

/** The addresses other devices can open, with the key inside. */
export function lanUrls(): string[] {
  if (!config.lan) return [];
  return Object.values(os.networkInterfaces())
    .flatMap(addresses => addresses ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => `http://${address}:${config.port}/?key=${config.lanKey}`);
}

export const isFromThisPc = (request: IncomingMessage): boolean =>
  LOOPBACK_ADDRESSES.includes(request.socket.remoteAddress ?? '') &&
  LOOPBACK_HOSTS.includes(hostName(request));

/** Also keeps other web pages in the user's browser away from the API. */
export function isAllowed(request: IncomingMessage, url: URL, response: ServerResponse): boolean {
  const { origin, host } = request.headers;
  // A foreign host name on a local address means DNS rebinding.
  if (!LOOPBACK_HOSTS.includes(hostName(request)) && !config.lan) return false;
  if (origin && !isSameHost(origin, host)) return false;
  // Browsers do not let other pages send this header, so it proves the request is ours.
  if (request.method !== 'GET' && !request.headers['x-kilden']) return false;
  if (isFromThisPc(request)) return true;
  if (!config.lan) return false;
  if (isLanKey(url.searchParams.get('key'))) {
    response.setHeader(
      'set-cookie',
      `${COOKIE}=${config.lanKey}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ONE_YEAR_SECONDS}`,
    );
    return true;
  }
  return isLanKey(readCookie(request, COOKIE));
}

const hostName = (request: IncomingMessage) => (request.headers.host ?? '').replace(/:\d+$/, '');

const isSameHost = (origin: string, host?: string) =>
  URL.canParse(origin) && new URL(origin).host === host;

function isLanKey(candidate: string | null | undefined): boolean {
  if (!candidate || !config.lanKey) return false;
  const given = Buffer.from(candidate);
  const expected = Buffer.from(config.lanKey);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function readCookie(request: IncomingMessage, name: string): string | undefined {
  const cookies = (request.headers.cookie ?? '').split(';').map(cookie => cookie.trim());
  return cookies.find(cookie => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}
