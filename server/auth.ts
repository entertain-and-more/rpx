import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { atomicWriteFileSync, getDataRoot, resolveSafePath } from './fsUtils.ts';

interface PinRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

type PinStoreData = Record<string, PinRecord>;

interface ActiveSessionToken {
  characterId: string;
  createdAt: number;
}

interface ActiveGmSession {
  createdAt: number;
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const GM_COOKIE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
export const GM_SESSION_COOKIE = 'rpx_gm_session';

const activeTokens = new Map<string, ActiveSessionToken>();
const activeGmCookies = new Map<string, ActiveGmSession>();

let customPinDir: string | null = null;

export function setPinStoreDir(dir: string | null): void {
  const nextDir = dir ? path.resolve(dir) : null;
  if (dir !== null && nextDir === customPinDir) {
    return;
  }
  customPinDir = nextDir;
  activeTokens.clear();
}

function getPinFilePath(): string {
  const dir = customPinDir ?? getDataRoot();
  return resolveSafePath(dir, 'player_pins.json');
}

function readPinStore(): PinStoreData {
  const pinFile = getPinFilePath();
  try {
    if (!fs.existsSync(pinFile)) return {};
    const raw = fs.readFileSync(pinFile, 'utf-8');
    const parsed = JSON.parse(raw) as PinStoreData;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePinStore(store: PinStoreData): void {
  const pinFile = getPinFilePath();
  atomicWriteFileSync(pinFile, JSON.stringify(store, null, 2));
}

export function hashPin(pin: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

export function verifyPinHash(pin: string, record: PinRecord): boolean {
  try {
    const candidate = crypto.scryptSync(pin, record.salt, 64);
    const stored = Buffer.from(record.hash, 'hex');
    if (candidate.length !== stored.length) return false;
    return crypto.timingSafeEqual(candidate, stored);
  } catch {
    return false;
  }
}

export function setCharacterPin(characterId: string, rawPin: string): { hasPin: boolean } {
  const cleanId = characterId.trim();
  if (!cleanId) {
    throw new Error('Ungültige Charakter-ID.');
  }
  const trimmed = rawPin.trim();
  const store = readPinStore();

  if (!trimmed) {
    delete store[cleanId];
    writePinStore(store);
    revokeTokensForCharacter(cleanId);
    return { hasPin: false };
  }

  if (trimmed.length < 4 || trimmed.length > 16) {
    throw new Error('PIN muss zwischen 4 und 16 Zeichen lang sein.');
  }

  const { salt, hash } = hashPin(trimmed);
  store[cleanId] = { salt, hash, updatedAt: new Date().toISOString() };
  writePinStore(store);
  revokeTokensForCharacter(cleanId);
  return { hasPin: true };
}

export function hasCharacterPin(characterId: string): boolean {
  const store = readPinStore();
  return Boolean(store[characterId]);
}

export function getPinProtectedCharacterIds(): Set<string> {
  const store = readPinStore();
  return new Set(Object.keys(store));
}

export function verifyCharacterPin(characterId: string, pin: string): boolean {
  const store = readPinStore();
  const record = store[characterId];
  if (!record) return true;
  if (typeof pin !== 'string' || !pin.trim()) return false;
  return verifyPinHash(pin.trim(), record);
}

export function issuePlayerToken(characterId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeTokens.set(token, { characterId, createdAt: Date.now() });
  return token;
}

export function resolveAuthenticatedPlayerId(token: string | undefined): string | undefined {
  if (!token) return undefined;
  const entry = activeTokens.get(token);
  if (!entry) return undefined;
  if (Date.now() - entry.createdAt > TOKEN_TTL_MS) {
    activeTokens.delete(token);
    return undefined;
  }
  return entry.characterId;
}

export function verifyPlayerToken(token: string | undefined, characterId: string): boolean {
  return resolveAuthenticatedPlayerId(token) === characterId;
}

export function revokeTokensForCharacter(characterId: string): void {
  for (const [token, entry] of activeTokens.entries()) {
    if (entry.characterId === characterId) {
      activeTokens.delete(token);
    }
  }
}

export function clearAllCharacterPins(): void {
  activeTokens.clear();
  const pinFile = getPinFilePath();
  try {
    if (fs.existsSync(pinFile)) {
      fs.unlinkSync(pinFile);
    }
  } catch {
    // Ignore cleanup errors
  }
}

export function extractBearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader || typeof authHeader !== 'string') return undefined;
  const match = authHeader.match(/^Bearer\s+([A-Fa-f0-9]{32,128})$/);
  return match?.[1];
}

export function extractPlayerToken(headers: IncomingMessage['headers']): string | undefined {
  const explicit = headers['x-rpx-player-token'];
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim();
  }
  return extractBearerToken(headers.authorization);
}

// ============================================================================
// GM / Admin LAN Authentication Gate (RPX v2 A2)
// ============================================================================

export function getOrCreateGmToken(dataRoot: string = getDataRoot()): string {
  const envToken = process.env.RPX_GM_TOKEN?.trim();
  if (envToken) {
    return envToken;
  }
  const tokenFile = resolveSafePath(dataRoot, '.gm_token');
  try {
    if (fs.existsSync(tokenFile)) {
      const existing = fs.readFileSync(tokenFile, 'utf-8').trim();
      if (existing.length >= 16) {
        return existing;
      }
    }
  } catch {
    // Regenerate token cleanly below
  }
  const generated = crypto.randomBytes(24).toString('hex');
  atomicWriteFileSync(tokenFile, `${generated}\n`, { mode: 0o600 });
  return generated;
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf-8').digest();
}

export function verifyGmToken(
  candidate: string | undefined,
  dataRoot: string = getDataRoot()
): boolean {
  if (typeof candidate !== 'string' || !candidate.trim()) {
    return false;
  }
  const expected = getOrCreateGmToken(dataRoot);
  return crypto.timingSafeEqual(sha256Digest(candidate.trim()), sha256Digest(expected));
}

export function issueGmSessionCookie(): string {
  const cookieToken = crypto.randomBytes(24).toString('hex');
  activeGmCookies.set(cookieToken, { createdAt: Date.now() });
  return cookieToken;
}

export function revokeGmSessionCookie(cookieHeader: string | undefined): void {
  const parsed = parseCookieValue(cookieHeader, GM_SESSION_COOKIE);
  if (parsed) {
    activeGmCookies.delete(parsed);
  }
}

export function clearGmSessionCookies(): void {
  activeGmCookies.clear();
}

function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader || typeof cookieHeader !== 'string') return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function verifyGmSessionCookie(cookieHeader: string | undefined): boolean {
  const cookieToken = parseCookieValue(cookieHeader, GM_SESSION_COOKIE);
  if (!cookieToken) return false;
  const entry = activeGmCookies.get(cookieToken);
  if (!entry) return false;
  if (Date.now() - entry.createdAt > GM_COOKIE_TTL_MS) {
    activeGmCookies.delete(cookieToken);
    return false;
  }
  return true;
}

export function extractGmHeaderToken(
  headers: IncomingMessage['headers']
): string | undefined {
  const authHeader = headers.authorization;
  if (typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(\S+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  const custom = headers['x-rpx-gm-token'];
  if (typeof custom === 'string' && custom.trim()) {
    return custom.trim();
  }
  return undefined;
}

export function isLoopbackAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const normalized = remoteAddress.startsWith('::ffff:')
    ? remoteAddress.slice('::ffff:'.length)
    : remoteAddress;
  return normalized === '127.0.0.1' || normalized === '::1';
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/** The browser-visible host must itself be a loopback name, not just the socket. */
function hasLoopbackHost(headers: IncomingMessage['headers']): boolean {
  if (!headers.host) return false;
  const parsed = parseUrl(`http://${headers.host}`);
  return Boolean(parsed && LOOPBACK_HOSTNAMES.has(parsed.hostname));
}

/**
 * True when a request was triggered by a page of another origin. Browsers do not
 * apply CORS to WebSockets or simple POSTs, so implicit credentials (loopback,
 * session cookie) must not count for them. Clients without these headers
 * (curl, agents, scripts) are unaffected.
 */
export function isCrossOriginRequest(headers: IncomingMessage['headers']): boolean {
  const origin = headers.origin;
  if (origin === undefined) {
    return headers['sec-fetch-site'] === 'cross-site';
  }
  const parsed = parseUrl(origin);
  if (!parsed) return true;
  const appUrl = process.env.APP_URL ? parseUrl(process.env.APP_URL) : undefined;
  if (appUrl && appUrl.origin === parsed.origin) return false;
  const forwardedHost = headers['x-forwarded-host'];
  return parsed.host !== headers.host && parsed.host !== forwardedHost;
}

const MAX_AUTH_FAILURES = 5;
const AUTH_LOCK_MS = 60_000;
const authFailures = new Map<string, { count: number; lastAt: number }>();

/** Seconds until another attempt is allowed, or 0. */
export function getAuthLockSeconds(key: string): number {
  const entry = authFailures.get(key);
  if (!entry) return 0;
  const remaining = entry.lastAt + AUTH_LOCK_MS - Date.now();
  if (remaining <= 0) {
    authFailures.delete(key);
    return 0;
  }
  return entry.count >= MAX_AUTH_FAILURES ? Math.ceil(remaining / 1000) : 0;
}

export function recordAuthFailure(key: string): void {
  const now = Date.now();
  for (const [k, entry] of authFailures) {
    if (now - entry.lastAt > AUTH_LOCK_MS) authFailures.delete(k);
  }
  authFailures.set(key, { count: (authFailures.get(key)?.count ?? 0) + 1, lastAt: now });
}

export function clearAuthFailures(key?: string): void {
  if (key === undefined) {
    authFailures.clear();
  } else {
    authFailures.delete(key);
  }
}

export function isLoopbackRequest(req: Pick<IncomingMessage, 'socket' | 'headers'>): boolean {
  if (process.env.RPX_GM_REQUIRE_TOKEN_ON_LOOPBACK === '1') {
    return false;
  }
  if (
    req.headers['x-forwarded-for'] !== undefined ||
    req.headers['forwarded'] !== undefined ||
    req.headers['x-real-ip'] !== undefined
  ) {
    return false;
  }
  if (!hasLoopbackHost(req.headers) || isCrossOriginRequest(req.headers)) {
    return false;
  }
  return isLoopbackAddress(req.socket?.remoteAddress);
}

export function isGmAuthorizedRequest(
  req: Pick<IncomingMessage, 'socket' | 'headers'>,
  dataRoot: string = getDataRoot()
): boolean {
  const headerToken = extractGmHeaderToken(req.headers);
  if (headerToken && verifyGmToken(headerToken, dataRoot)) {
    return true;
  }
  if (!isCrossOriginRequest(req.headers) && verifyGmSessionCookie(req.headers.cookie)) {
    return true;
  }
  return isLoopbackRequest(req);
}

export function isGmAuthorizedWs(
  req: Pick<IncomingMessage, 'socket' | 'headers' | 'url'>,
  dataRoot: string = getDataRoot()
): boolean {
  if (isGmAuthorizedRequest(req, dataRoot)) {
    return true;
  }
  if (req.url) {
    try {
      const parsedUrl = new URL(req.url, 'http://127.0.0.1');
      const queryToken = parsedUrl.searchParams.get('gmToken') ?? undefined;
      if (queryToken && verifyGmToken(queryToken, dataRoot)) {
        return true;
      }
    } catch {
      // Ignore malformed WS URLs
    }
  }
  return false;
}
