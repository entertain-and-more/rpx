import { t } from '../i18n';
/**
 * Safe JSON parsing and fetch utilities that never leak raw
 * `Unexpected token '<', "<!doctype "... is not valid JSON` errors to the UI,
 * while transparently attaching optional GM LAN authentication tokens.
 */

export interface CampaignSummary {
  id: string;
  name: string;
  worldName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GmStatusInfo {
  authorized: boolean;
  isLoopback: boolean;
  aiConfigured: boolean;
  aiProvider?: string;
  offlineMode: boolean;
  pythonRunnerEnabled?: boolean;
  models: {
    text: string;
    image: string;
    tts: string;
    transcribe: string;
  };
  hint?: string;
  activeCampaignId: string;
  campaigns: CampaignSummary[];
  gmToken?: string;
  /** Base URLs for phones and other devices, home network first (GM only). */
  lanUrls?: string[];
}

/** Base URL for links meant for other devices: 127.0.0.1 would point a phone to itself. */
export function deviceBaseUrl(location: { origin: string; hostname: string }, lanUrls: string[], chosen = ''): string {
  const onThisComputer = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!onThisComputer || lanUrls.length === 0) return location.origin;
  return lanUrls.includes(chosen) ? chosen : lanUrls[0];
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export interface SafeJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  code?: string;
  offlineMode?: boolean;
  hint?: string;
}

const GM_TOKEN_STORAGE_KEY = 'rpx_v2_gm_token';
let inMemoryGmToken: string | null = null;
const gmAuthListeners = new Set<() => void>();
const gmTokenListeners = new Set<() => void>();

export function getGmToken(): string | null {
  if (inMemoryGmToken) return inMemoryGmToken;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const stored = sessionStorage.getItem(GM_TOKEN_STORAGE_KEY);
      if (stored) {
        inMemoryGmToken = stored;
        return stored;
      }
    }
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

export function setGmToken(token: string | null): void {
  const clean = token?.trim() || null;
  const changed = clean !== getGmToken();
  inMemoryGmToken = clean;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) {
        sessionStorage.setItem(GM_TOKEN_STORAGE_KEY, clean);
      } else {
        sessionStorage.removeItem(GM_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage unavailability
  }
  if (changed) {
    for (const listener of gmTokenListeners) listener();
  }
}

/** Notifies after login and logout, so open connections can take on the new role. */
export function onGmTokenChange(listener: () => void): () => void {
  gmTokenListeners.add(listener);
  return () => gmTokenListeners.delete(listener);
}

export function clearGmToken(): void {
  setGmToken(null);
}

export function onGmAuthRequired(listener: () => void): () => void {
  gmAuthListeners.add(listener);
  return () => gmAuthListeners.delete(listener);
}

function notifyGmAuthRequired(): void {
  for (const listener of gmAuthListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function parseSafeJsonText<T = Record<string, unknown>>(
  rawText: string,
  status: number,
  contentType = ''
): SafeJsonResult<T> {
  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.toLowerCase().includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<');

  if (looksLikeHtml) {
    return {
      ok: false,
      status,
      data: null,
      error:
        status >= 500
          ? t('Server antwortet vorübergehend nicht (HTTP {status}). Bitte kurz erneut versuchen.', { status })
          : t('API-Antwort enthielt HTML statt JSON (Server startet ggf. neu oder Route nicht erreichbar).'),
    };
  }

  if (!trimmed) {
    return {
      ok: status >= 200 && status < 300,
      status,
      data: null,
      error: status >= 200 && status < 300 ? null : t('Leere Server-Antwort (HTTP {status}).', { status }),
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T & {
      error?: string;
      code?: string;
      offlineMode?: boolean;
      hint?: string;
    };
    const ok = status >= 200 && status < 300;
    const message = parsed?.hint && parsed?.offlineMode
      ? `${parsed.error || t('Offline-Modus aktiv.')} ${parsed.hint}`.trim()
      : parsed?.error;
    return {
      ok,
      status,
      data: parsed,
      error: ok ? null : message || t('Anfrage fehlgeschlagen (HTTP {status}).', { status }),
      code: parsed?.code,
      offlineMode: parsed?.offlineMode,
      hint: parsed?.hint,
    };
  } catch {
    return {
      ok: false,
      status,
      data: null,
      error: t('Ungültige Server-Antwort (HTTP {status}).', { status }),
    };
  }
}

export function buildGmAuthHeaders(inputUrl: string, existing?: HeadersInit): Headers {
  const headers = new Headers(existing);
  const isPlayerRoute = inputUrl.startsWith('/api/v1/play/');
  const isApiRoute = inputUrl.startsWith('/api/v1/');
  if (isApiRoute && !isPlayerRoute && !headers.has('Authorization')) {
    const gmToken = getGmToken();
    if (gmToken) {
      headers.set('Authorization', `Bearer ${gmToken}`);
    }
  }
  return headers;
}

export async function fetchJson<T = Record<string, unknown>>(
  input: string,
  init?: RequestInit,
  options?: { retries?: number; retryDelayMs?: number; skipGmAuth?: boolean }
): Promise<SafeJsonResult<T>> {
  const retries = options?.retries ?? (init?.method && init.method !== 'GET' ? 0 : 2);
  const retryDelayMs = options?.retryDelayMs ?? 900;

  let lastResult: SafeJsonResult<T> = {
    ok: false,
    status: 0,
    data: null,
    error: t('Netzwerkverbindung unterbrochen.'),
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const headers = options?.skipGmAuth
        ? new Headers(init?.headers)
        : buildGmAuthHeaders(input, init?.headers);
      const res = await fetch(input, { ...init, headers });
      const text = await res.text();
      const ct = res.headers.get('content-type') || '';
      const result = parseSafeJsonText<T>(text, res.status, ct);
      if (result.status === 401 && result.code === 'gm_auth_required') {
        notifyGmAuthRequired();
      }
      if (
        result.ok ||
        result.offlineMode ||
        (result.status >= 400 && result.status < 500 && !text.trim().startsWith('<'))
      ) {
        return result;
      }
      lastResult = result;
    } catch (err) {
      lastResult = {
        ok: false,
        status: 0,
        data: null,
        error: err instanceof Error ? err.message : t('Verbindungsfehler zum Server.'),
      };
    }

    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }

  return lastResult;
}
