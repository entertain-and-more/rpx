import 'dotenv/config';
import express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import type { SessionState, StateAction, StageWidget } from './src/shared/types.ts';
import {
  applyStateAction,
  buildDeltaContext,
  countUnanalyzedTranscript,
  createId,
  filterStateForViewer,
  repairSubMaps,
  sanitizeWidgetContent,
  type StateViewer,
} from './src/shared/engine.ts';
import {
  attachPinFlags,
  createCampaign,
  deleteCampaign,
  exportCampaignZip,
  getAudioUploadFile,
  importCampaignZip,
  listCampaigns,
  listWorkspaceFiles,
  loadPersistedState,
  loadWorldSnapshotById,
  readWorkspaceFile,
  renameCampaign,
  resetToSeedState,
  saveAudioUpload,
  savePersistedState,
  saveWorldSnapshot,
  switchCampaign,
  writeWorkspaceFile,
} from './server/store.ts';
import {
  GM_SESSION_COOKIE,
  extractBearerToken,
  extractPlayerToken,
  getOrCreateGmToken,
  hasCharacterPin,
  isGmAuthorizedRequest,
  isGmAuthorizedWs,
  isLoopbackRequest,
  issueGmSessionCookie,
  issuePlayerToken,
  resolveAuthenticatedPlayerId,
  revokeGmSessionCookie,
  setCharacterPin,
  verifyCharacterPin,
  verifyGmToken,
  verifyPlayerToken,
} from './server/auth.ts';
import {
  PythonRunnerDisabledError,
  RPX_ENABLE_PYTHON_RUNNER_ENV,
  isPythonRunnerEnabled,
  runSandboxedPython,
} from './server/pythonRunner.ts';
import { getDataRoot } from './server/fsUtils.ts';
import { lanBaseUrls } from './server/lanUrls.ts';
import { renderLlmsTxt, renderSkillMd } from './server/agentDocs.ts';
import {
  AiOfflineError,
  evaluateTableUtteranceAndRespond,
  generateStageWidgetWithAi,
  generateWorldSnapshotSummary,
  getAiStatus,
  isAiConfigured,
  runAgentTurn,
  runBiographSync,
  synthesizeNpcSpeech,
  transcribeVoiceInput,
} from './server/gemini.ts';

export interface ChronikServerInstance {
  app: express.Express;
  server: http.Server;
  wss: WebSocketServer;
  port: number;
  gmToken: string;
  getState: () => SessionState;
  close: () => Promise<void>;
}

function sendAiRouteError(
  res: express.Response,
  err: unknown,
  fallbackMsg: string,
  deltaPrompt?: string
) {
  if (err instanceof AiOfflineError) {
    return res.status(503).json({
      ok: false,
      available: false,
      offlineMode: true,
      code: err.code,
      error: err.message,
      hint: err.hint,
      ...(deltaPrompt ? { deltaPrompt } : {}),
    });
  }
  const available = isAiConfigured();
  return res.status(502).json({
    ok: false,
    available,
    offlineMode: !available,
    error: err instanceof Error ? err.message : fallbackMsg,
  });
}

function sendCampaignChanged(res: express.Response) {
  return res.status(409).json({
    ok: false,
    code: 'campaign_changed',
    error: 'Die Kampagne wurde inzwischen gewechselt. Das Ergebnis wurde verworfen.',
  });
}

/** Counts only failed logins; successful ones do not use up attempts. */
function limitFailedLogins(keyPrefix: (req: express.Request) => string) {
  return rateLimit({
    windowMs: 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // The socket address counts; X-Forwarded-For could be chosen by the client.
    keyGenerator: (req) => `${keyPrefix(req)}:${ipKeyGenerator(req.socket.remoteAddress ?? '')}`,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: {
      ok: false,
      code: 'auth_locked',
      error: 'Zu viele Fehlversuche. Bitte in einer Minute erneut versuchen.',
    },
  });
}

/** Vite replaces its default list with ours, so the defaults are repeated here. */
function getViteDenyList(): string[] {
  const dataRoot = getDataRoot()
    .split(path.sep)
    .join('/')
    .replace(/[\\()[\]{}!*?+@|]/g, '\\$&');
  return [
    '.env',
    '.env.*',
    '*.{crt,pem,key,p12,pfx,cer,der}',
    '.npmrc',
    '.yarnrc.yml',
    '**/.git/**',
    // Campaign data, player PINs and the GM token
    `${dataRoot}/**`,
  ];
}

export async function createChronikApp(options?: {
  withVite?: boolean;
}): Promise<{
  app: express.Express;
  server: http.Server;
  wss: WebSocketServer;
  gmToken: string;
  getState: () => SessionState;
  close: () => Promise<void>;
}> {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });

  app.use(express.json({ limit: '35mb' }));

  const gmToken = getOrCreateGmToken();
  let state: SessionState = loadPersistedState();
  // Changes whenever the whole campaign is replaced, so late async results can be dropped.
  let campaignEpoch = 0;

  function viewerCacheKey(viewer: StateViewer): string {
    return viewer.role === 'player' ? `player:${viewer.characterId}` : viewer.role;
  }

  function resolveHttpStateViewer(req: express.Request): StateViewer {
    let viewParam: string | null = null;
    let queryPlayerToken: string | undefined;
    try {
      const parsed = new URL(req.originalUrl || req.url || '/', 'http://127.0.0.1');
      viewParam = parsed.searchParams.get('view');
      const rawQueryToken = parsed.searchParams.get('playerToken')?.trim();
      if (rawQueryToken) {
        queryPlayerToken = rawQueryToken;
      }
    } catch {
      // Ignore malformed URLs
    }

    if (viewParam === 'stage') {
      return { role: 'stage' };
    }

    const explicitHeaderToken =
      typeof req.headers['x-rpx-player-token'] === 'string' &&
      req.headers['x-rpx-player-token'].trim()
        ? req.headers['x-rpx-player-token'].trim()
        : undefined;
    const explicitPlayerToken = explicitHeaderToken ?? queryPlayerToken;
    if (explicitPlayerToken) {
      const charId = resolveAuthenticatedPlayerId(explicitPlayerToken);
      return charId ? { role: 'player', characterId: charId } : { role: 'stage' };
    }

    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const playerCharId = resolveAuthenticatedPlayerId(bearer);
      if (playerCharId) {
        return { role: 'player', characterId: playerCharId };
      }
    }

    if (viewParam === 'play') {
      return { role: 'stage' };
    }

    if (isGmAuthorizedRequest(req)) {
      return { role: 'gm' };
    }

    return { role: 'stage' };
  }

  interface WsClientSession {
    gmAuthorized: boolean;
    forcedStage: boolean;
    playerToken?: string;
    playerAuthLost?: boolean;
  }

  const wsClientState = new WeakMap<WebSocket, WsClientSession>();

  function resolveInitialWsSession(req: http.IncomingMessage): WsClientSession {
    let viewParam: string | null = null;
    let queryPlayerToken: string | undefined;
    try {
      const parsed = new URL(req.url || '/ws', 'http://127.0.0.1');
      viewParam = parsed.searchParams.get('view');
      const rawQueryToken = parsed.searchParams.get('playerToken')?.trim();
      if (rawQueryToken) {
        queryPlayerToken = rawQueryToken;
      }
    } catch {
      // Ignore malformed WS URLs
    }

    if (viewParam === 'stage') {
      return { gmAuthorized: false, forcedStage: true };
    }

    const explicitHeaderToken =
      typeof req.headers['x-rpx-player-token'] === 'string' &&
      req.headers['x-rpx-player-token'].trim()
        ? req.headers['x-rpx-player-token'].trim()
        : undefined;
    const explicitPlayerToken = explicitHeaderToken ?? queryPlayerToken;
    if (explicitPlayerToken) {
      const validPlayer = resolveAuthenticatedPlayerId(explicitPlayerToken);
      return {
        gmAuthorized: false,
        forcedStage: false,
        playerToken: validPlayer ? explicitPlayerToken : undefined,
        playerAuthLost: !validPlayer,
      };
    }

    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer && resolveAuthenticatedPlayerId(bearer)) {
      return { gmAuthorized: false, forcedStage: false, playerToken: bearer };
    }

    if (viewParam === 'play') {
      return { gmAuthorized: false, forcedStage: false };
    }

    return { gmAuthorized: isGmAuthorizedWs(req), forcedStage: false };
  }

  function getWsViewer(session?: WsClientSession): StateViewer {
    if (!session || session.forcedStage) {
      return { role: 'stage' };
    }
    if (session.gmAuthorized) {
      return { role: 'gm' };
    }
    if (session.playerToken) {
      const charId = resolveAuthenticatedPlayerId(session.playerToken);
      if (charId) {
        return { role: 'player', characterId: charId };
      }
      session.playerToken = undefined;
      session.playerAuthLost = true;
    }
    return { role: 'stage' };
  }

  /** Tells a companion once that its token expired, so it can ask for the PIN again. */
  function reportLostPlayerAuth(ws: WebSocket) {
    const session = wsClientState.get(ws);
    if (!session?.playerAuthLost) return;
    session.playerAuthLost = false;
    ws.send(
      JSON.stringify({
        type: 'auth:error',
        code: 'player_auth_invalid',
        error: 'Die Anmeldung ist abgelaufen. Bitte den Spieler-PIN erneut eingeben.',
      })
    );
  }

  function sendStateSync(ws: WebSocket) {
    if (ws.readyState !== WebSocket.OPEN) return;
    const viewer = getWsViewer(wsClientState.get(ws));
    ws.send(JSON.stringify({ type: 'state:sync', state: filterStateForViewer(state, viewer) }));
    reportLostPlayerAuth(ws);
  }

  function broadcastStateSync() {
    const cache = new Map<string, string>();
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const viewer = getWsViewer(wsClientState.get(client));
      const key = viewerCacheKey(viewer);
      let serialized = cache.get(key);
      if (!serialized) {
        serialized = JSON.stringify({
          type: 'state:sync',
          state: filterStateForViewer(state, viewer),
        });
        cache.set(key, serialized);
      }
      client.send(serialized);
      reportLostPlayerAuth(client);
    }
  }

  function broadcast(payload: Record<string, unknown>) {
    const serialized = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  function commitState(next: SessionState, extraEvent?: Record<string, unknown>) {
    state = next;
    savePersistedState(state);
    broadcastStateSync();
    if (extraEvent) {
      broadcast(extraEvent);
    }
  }

  function requireGmAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    if (isGmAuthorizedRequest(req)) {
      return next();
    }
    return res.status(401).json({
      ok: false,
      code: 'gm_auth_required',
      error:
        'GM-Authentifizierung erforderlich. Bitte im LAN mit dem GM-Zugangs-Token anmelden (Authorization: Bearer <token>).',
    });
  }

  wss.on('connection', (ws, req) => {
    // Without a listener, a malformed frame would end the whole process.
    ws.on('error', () => ws.terminate());

    const session = resolveInitialWsSession(req);
    wsClientState.set(ws, session);
    sendStateSync(ws);

    function rejectWsAuth(code: string, error: string) {
      const hadIdentity = session.gmAuthorized || Boolean(session.playerToken);
      if (!session.forcedStage) {
        session.gmAuthorized = false;
        session.playerToken = undefined;
      }
      ws.send(JSON.stringify({ type: 'auth:error', code, error }));
      if (hadIdentity && !session.forcedStage) {
        sendStateSync(ws);
      }
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          action?: StateAction;
          soundId?: string;
        };
        if (msg.type === 'gm:auth') {
          if (!session.forcedStage && verifyGmToken(msg.token)) {
            session.gmAuthorized = true;
            session.playerToken = undefined;
            ws.send(JSON.stringify({ type: 'auth:ok', authorized: true }));
            sendStateSync(ws);
          } else {
            rejectWsAuth(
              session.forcedStage ? 'stage_view_locked' : 'gm_auth_invalid',
              session.forcedStage
                ? 'Die Bühne (/stage) bleibt strikt schreibgeschützt und ohne GM-Rechte.'
                : 'Ungültiges GM-Token für WebSocket.'
            );
          }
          return;
        }

        if (msg.type === 'play:auth') {
          const candidate = typeof msg.token === 'string' ? msg.token.trim() : '';
          const charId = !session.forcedStage ? resolveAuthenticatedPlayerId(candidate) : undefined;
          if (charId) {
            session.gmAuthorized = false;
            session.playerToken = candidate;
            ws.send(JSON.stringify({ type: 'play:auth:ok', authorized: true, characterId: charId }));
            sendStateSync(ws);
          } else {
            rejectWsAuth('player_auth_invalid', 'Ungültiges Spieler-Token für WebSocket.');
          }
          return;
        }

        if (msg.type === 'action' && msg.action) {
          if (!session.gmAuthorized || session.forcedStage) {
            ws.send(
              JSON.stringify({
                type: 'auth:error',
                code: 'gm_auth_required',
                error: 'GM-Authentifizierung für WebSocket-Aktionen erforderlich.',
              })
            );
            return;
          }
          const next = applyStateAction(state, msg.action);
          commitState(next);
        } else if (msg.type === 'sfx:trigger' && msg.soundId) {
          if (!session.gmAuthorized || session.forcedStage) {
            ws.send(
              JSON.stringify({
                type: 'auth:error',
                code: 'gm_auth_required',
                error: 'GM-Authentifizierung für Audio-Trigger erforderlich.',
              })
            );
            return;
          }
          const media = state.mediaAlbum.find((m) => m.id === msg.soundId);
          broadcast({
            type: 'sfx:trigger',
            soundId: msg.soundId,
            src: media?.src,
            synthPreset: media?.synthPreset,
            timestamp: Date.now(),
          });
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });
  });

  function getBaseUrl(req: express.Request): string {
    if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
      return process.env.APP_URL.replace(/\/+$/, '');
    }
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
    return `${proto}://${host}`;
  }

  /** Addresses for other devices; empty if the server only listens on this computer. */
  function getDeviceBaseUrls(): string[] {
    const appUrl = process.env.APP_URL?.replace(/\/+$/, '');
    // A loopback APP_URL (as in .env.example) would point other devices to themselves.
    if (appUrl && appUrl !== 'MY_APP_URL' && !/^https?:\/\/(localhost|127\.|\[::1\])/i.test(appUrl)) {
      return [appUrl];
    }
    const addr = server.address();
    if (!addr || typeof addr !== 'object') return [];
    return addr.address === '0.0.0.0' || addr.address === '::' ? lanBaseUrls(addr.port) : [];
  }

  // Open LLM Discovery & Playbook endpoints
  app.get('/llms.txt', (req, res) => {
    res.type('text/plain; charset=utf-8').send(
      renderLlmsTxt(getBaseUrl(req), filterStateForViewer(state, resolveHttpStateViewer(req)))
    );
  });

  app.get('/SKILL.md', (req, res) => {
    res.type('text/markdown; charset=utf-8').send(
      renderSkillMd(getBaseUrl(req), filterStateForViewer(state, resolveHttpStateViewer(req)))
    );
  });

  // GM Auth & Runtime Status Endpoints (A2 + A4 + A5)
  app.get('/api/v1/gm/status', (req, res) => {
    const authorized = isGmAuthorizedRequest(req);
    const isLoopback = isLoopbackRequest(req);
    const aiStatus = getAiStatus();
    const campaigns = listCampaigns();
    return res.json({
      authorized,
      isLoopback,
      aiConfigured: aiStatus.available,
      aiProvider: aiStatus.provider,
      offlineMode: aiStatus.offlineMode,
      pythonRunnerEnabled: isPythonRunnerEnabled(),
      models: aiStatus.models,
      hint: aiStatus.hint,
      activeCampaignId: campaigns.activeCampaignId,
      campaigns: campaigns.campaigns,
      ...(authorized ? { lanUrls: getDeviceBaseUrls() } : {}),
      ...(isLoopback && authorized ? { gmToken: getOrCreateGmToken() } : {}),
    });
  });

  app.post('/api/v1/gm/auth', limitFailedLogins(() => 'gm'), (req, res) => {
    const candidate = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!verifyGmToken(candidate)) {
      return res.status(401).json({
        ok: false,
        code: 'gm_auth_invalid',
        error: 'Ungültiger GM-Zugangs-Token.',
      });
    }
    const cookieId = issueGmSessionCookie();
    res.setHeader(
      'Set-Cookie',
      `${GM_SESSION_COOKIE}=${encodeURIComponent(cookieId)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=86400`
    );
    return res.json({ ok: true, authorized: true });
  });

  app.post('/api/v1/gm/logout', (req, res) => {
    revokeGmSessionCookie(req.headers.cookie);
    res.setHeader(
      'Set-Cookie',
      `${GM_SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
    );
    return res.json({ ok: true });
  });

  app.get('/api/v1/ai/status', (_req, res) => {
    res.json(getAiStatus());
  });

  // Core State & Delta Context API (confidentiality-filtered for /stage & /play)
  app.get('/api/v1/state', (req, res) => {
    const viewer = resolveHttpStateViewer(req);
    res.json(filterStateForViewer(state, viewer));
  });

  app.get('/api/v1/context', (req, res) => {
    const sinceParam = req.query.since ? Number(req.query.since) : undefined;
    const visible = filterStateForViewer(state, resolveHttpStateViewer(req));
    const delta = buildDeltaContext(visible, {
      sinceIndex: Number.isFinite(sinceParam) ? sinceParam : undefined,
    });
    res.json(delta);
  });

  app.post('/api/v1/actions', requireGmAuth, (req, res) => {
    try {
      const action = req.body as StateAction;
      if (!action || typeof action.type !== 'string') {
        return res.status(400).json({ error: 'Ungültige Aktion: Feld "type" erforderlich.' });
      }
      const next = applyStateAction(state, action);
      const enterSoundId =
        action.type === 'location.enter'
          ? state.locations.find((l) => l.id === action.locationId)?.audio.enterSoundId ??
            'sfx_door_creak'
          : undefined;
      const enterMedia = enterSoundId
        ? next.mediaAlbum.find((m) => m.id === enterSoundId)
        : undefined;
      const extraEvent = enterSoundId
        ? {
            type: 'sfx:trigger',
            soundId: enterSoundId,
            src: enterMedia?.src,
            synthPreset: enterMedia?.synthPreset,
          }
        : undefined;
      commitState(next, extraEvent);
      return res.json({ ok: true, version: state.version, state });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Aktionsfehler' });
    }
  });

  app.post('/api/v1/sfx', requireGmAuth, (req, res) => {
    const soundId = typeof req.body?.soundId === 'string' ? req.body.soundId : '';
    if (!soundId) {
      return res.status(400).json({ error: 'soundId erforderlich.' });
    }
    const media = state.mediaAlbum.find((m) => m.id === soundId);
    broadcast({
      type: 'sfx:trigger',
      soundId,
      src: media?.src,
      synthPreset: media?.synthPreset,
      timestamp: Date.now(),
    });
    return res.json({ ok: true, soundId, src: media?.src });
  });

  // Real Audio File Uploads (MP3/WAV/OGG/WebM/M4A) for Ambient Loops & One-Shot SFX
  app.post('/api/v1/uploads/audio', requireGmAuth, (req, res) => {
    try {
      const { mimeType, dataBase64, kind, name, tags } = req.body ?? {};
      if (typeof mimeType !== 'string' || typeof dataBase64 !== 'string' || !dataBase64.trim()) {
        return res.status(400).json({ error: 'Erforderlich: mimeType und dataBase64.' });
      }
      const saved = saveAudioUpload({ mimeType, dataBase64 });
      const mediaKind = kind === 'sfx' ? 'sfx' : 'ambient';
      const cleanName =
        typeof name === 'string' && name.trim()
          ? name.trim().slice(0, 80)
          : mediaKind === 'sfx'
            ? 'Eigener Sound-Effekt'
            : 'Eigenes Ambient-Audio';
      const cleanTags = Array.isArray(tags)
        ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
        : ['Upload', mediaKind === 'sfx' ? 'SFX' : 'Ambient'];

      const mediaItem = {
        id: createId(mediaKind === 'sfx' ? 'sfx' : 'amb'),
        kind: mediaKind as 'ambient' | 'sfx',
        name: cleanName,
        tags: cleanTags,
        src: saved.url,
        inActiveBoard: true,
        volume: mediaKind === 'sfx' ? 0.85 : 0.65,
      };
      const next = applyStateAction(state, { type: 'media.add', item: mediaItem });
      commitState(next);
      return res.status(201).json({ ok: true, mediaItem, upload: saved });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Audio-Upload fehlgeschlagen.',
      });
    }
  });

  app.get('/api/v1/uploads/audio/:filename', (req, res) => {
    const file = getAudioUploadFile(req.params.filename);
    if (!file) {
      return res.status(404).json({ error: 'Audiodatei nicht gefunden.' });
    }
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.sendFile(file.fullPath);
  });

  // Per-Character Player PIN Authentication (/play)
  app.post('/api/v1/characters/:id/pin', requireGmAuth, (req, res) => {
    try {
      const charId = req.params.id;
      const char = state.characters.find((c) => c.id === charId);
      if (!char) {
        return res.status(404).json({ error: 'Charakter nicht gefunden.' });
      }
      const rawPin = typeof req.body?.pin === 'string' ? req.body.pin : '';
      const result = setCharacterPin(charId, rawPin);
      const next = applyStateAction(state, {
        type: 'character.patch',
        characterId: charId,
        patch: { hasPin: result.hasPin },
      });
      commitState(next);
      return res.json({ ok: true, characterId: charId, hasPin: result.hasPin });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'PIN konnte nicht gespeichert werden.',
      });
    }
  });

  const limitPinLogins = limitFailedLogins((req) => `pin:${String(req.body?.characterId).trim()}`);
  app.post('/api/v1/play/auth', limitPinLogins, (req, res) => {
    const characterId = typeof req.body?.characterId === 'string' ? req.body.characterId.trim() : '';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const char = state.characters.find((c) => c.id === characterId);
    if (!char) {
      return res.status(404).json({ error: 'Charakter nicht gefunden.' });
    }
    if (hasCharacterPin(characterId)) {
      if (!verifyCharacterPin(characterId, pin)) {
        return res.status(401).json({ error: 'Falscher Spieler-PIN. Bitte erneut versuchen.' });
      }
    }
    const token = issuePlayerToken(characterId);
    return res.json({ ok: true, characterId, token });
  });

  app.post('/api/v1/play/action', (req, res) => {
    try {
      const characterId = typeof req.body?.characterId === 'string' ? req.body.characterId.trim() : '';
      const action = req.body?.action as StateAction | undefined;
      const char = state.characters.find((c) => c.id === characterId);
      if (!char || !action || typeof action.type !== 'string') {
        return res.status(400).json({ error: 'Ungültige Spieler-Aktion.' });
      }

      const suppliedPlayerToken = extractPlayerToken(req.headers);
      if (hasCharacterPin(characterId)) {
        if (!verifyPlayerToken(suppliedPlayerToken, characterId)) {
          return res.status(401).json({
            error: 'Dieser Charakter ist per PIN geschützt. Bitte zuerst entsperren.',
          });
        }
      }

      let sanitizedAction: StateAction;
      if (action.type === 'poll.vote') {
        sanitizedAction = {
          type: 'poll.vote',
          pollId: action.pollId,
          voterId: char.id,
          optionId: action.optionId,
        };
      } else if (action.type === 'chat.post') {
        sanitizedAction = {
          type: 'chat.post',
          speaker: char.name,
          role: action.isPrivate ? 'whisper' : 'player',
          text: String(action.text ?? '').slice(0, 600),
          senderCharacterId: char.id,
          targetRecipient: action.isPrivate ? 'Spielleiter' : undefined,
          isPrivate: Boolean(action.isPrivate),
        };
      } else if (action.type === 'stage.showItem') {
        const ownsItem = state.uniqueItems.some(
          (item) => item.id === action.itemId && item.ownerType === 'character' && item.ownerId === char.id
        );
        if (!ownsItem) {
          return res.status(403).json({ error: 'Dieses Unikat gehört nicht zu deinem Charakter.' });
        }
        sanitizedAction = { type: 'stage.showItem', itemId: action.itemId };
      } else if (action.type === 'dice.roll') {
        sanitizedAction = {
          type: 'dice.roll',
          actor: char.name,
          expression: String(action.expression ?? '1W20').slice(0, 24),
          threshold: typeof action.threshold === 'number' ? action.threshold : undefined,
          label: typeof action.label === 'string' ? action.label.slice(0, 60) : undefined,
        };
      } else {
        return res.status(403).json({ error: 'Diese Aktion ist im Spieler-Companion nicht erlaubt.' });
      }

      const next = applyStateAction(state, sanitizedAction);
      commitState(next);
      const authedCharId = resolveAuthenticatedPlayerId(suppliedPlayerToken);
      const viewer: StateViewer =
        authedCharId === char.id
          ? { role: 'player', characterId: char.id }
          : { role: 'stage' };
      return res.json({
        ok: true,
        version: state.version,
        state: filterStateForViewer(state, viewer),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Aktionsfehler' });
    }
  });

  // Python Visualization Runner (GM-only + explicit opt-in via RPX_ENABLE_PYTHON_RUNNER=1)
  app.post('/api/v1/python/run', requireGmAuth, async (req, res) => {
    if (!isPythonRunnerEnabled()) {
      return res.status(403).json({
        ok: false,
        code: 'python_runner_disabled',
        enabled: false,
        envVar: RPX_ENABLE_PYTHON_RUNNER_ENV,
        error:
          'Serverseitige Python-Ausführung ist standardmäßig deaktiviert. Setze RPX_ENABLE_PYTHON_RUNNER=1 ausschließlich in vertrauenswürdigen Spielleiter-Umgebungen (Skripte laufen ohne OS-Sandbox unter dem Serverkonto).',
      });
    }
    try {
      const { code, title, tags, pushToStage, activate } = req.body ?? {};
      if (typeof code !== 'string' || !code.trim()) {
        return res.status(400).json({ error: 'Python-Code erforderlich.' });
      }
      const epoch = campaignEpoch;
      const pyRes = await runSandboxedPython(code, state);
      if (campaignEpoch !== epoch) {
        return sendCampaignChanged(res);
      }

      let widget: StageWidget | undefined;
      if (pushToStage !== false) {
        widget = {
          id: createId('widget'),
          title:
            typeof title === 'string' && title.trim()
              ? title.trim().slice(0, 120)
              : 'Python-Visualisierung',
          kind: pyRes.kind,
          content: pyRes.content,
          source: 'python',
          tags: Array.isArray(tags)
            ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
            : ['Python', 'Sandbox'],
          createdAt: new Date().toISOString(),
        };
        const next = applyStateAction(state, {
          type: 'widget.push',
          widget,
          activate: activate !== false,
        });
        commitState(next);
      }

      return res.json({
        ok: true,
        kind: pyRes.kind,
        content: pyRes.content,
        stdout: pyRes.stdout,
        durationMs: pyRes.durationMs,
        widget,
      });
    } catch (err) {
      if (err instanceof PythonRunnerDisabledError) {
        return res.status(403).json({
          ok: false,
          code: err.code,
          enabled: false,
          envVar: RPX_ENABLE_PYTHON_RUNNER_ENV,
          error: err.message,
        });
      }
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Python-Skript konnte nicht ausgeführt werden.',
      });
    }
  });

  // Direct Widget Push endpoint for External LLMs & Python scripts (GM-only)
  app.post('/api/v1/stage/widgets', requireGmAuth, (req, res) => {
    try {
      const { title, kind, content, source, tags, activate } = req.body ?? {};
      if (!title || !content || !['html', 'svg', 'image'].includes(kind)) {
        return res.status(400).json({
          error: 'Erforderlich: title, kind ("html"|"svg"|"image"), content.',
        });
      }
      const widget: StageWidget = {
        id: createId('widget'),
        title: String(title).slice(0, 120),
        kind,
        content: sanitizeWidgetContent(kind, String(content)),
        source: ['gm', 'llm', 'python', 'external'].includes(source) ? source : 'external',
        tags: Array.isArray(tags) ? tags.map(String).slice(0, 6) : ['Extern'],
        createdAt: new Date().toISOString(),
      };
      const next = applyStateAction(state, {
        type: 'widget.push',
        widget,
        activate: activate !== false,
      });
      commitState(next);
      return res.status(201).json({ ok: true, widget });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Widget-Fehler' });
    }
  });

  // Multi-Campaign Manager & Portable ZIP Export/Import (A3, GM-only for mutations/exports)
  app.get('/api/v1/campaigns', (_req, res) => {
    res.json(listCampaigns());
  });

  app.post('/api/v1/campaigns', requireGmAuth, (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const mode = req.body?.mode === 'clone' ? 'clone' : 'seed';
      const activate = req.body?.activate !== false;
      const result = createCampaign({
        name,
        mode,
        currentState: state,
        activate,
      });
      if (activate) {
        campaignEpoch++;
        state = result.state;
        broadcastStateSync();
      }
      return res.status(201).json({
        ok: true,
        campaign: result.campaign,
        activeCampaignId: result.registry.activeCampaignId,
        campaigns: result.registry.campaigns,
        state: activate ? result.state : undefined,
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Kampagnenfehler' });
    }
  });

  app.post('/api/v1/campaigns/:id/activate', requireGmAuth, (req, res) => {
    try {
      const result = switchCampaign(req.params.id);
      campaignEpoch++;
      state = result.state;
      broadcastStateSync();
      return res.json({
        ok: true,
        campaign: result.campaign,
        activeCampaignId: result.registry.activeCampaignId,
        campaigns: result.registry.campaigns,
        state,
      });
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'Kampagne nicht gefunden.' });
    }
  });

  app.patch('/api/v1/campaigns/:id', requireGmAuth, (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const registry = renameCampaign(req.params.id, name);
      return res.json({ ok: true, ...registry });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Umbenennung fehlgeschlagen.' });
    }
  });

  app.delete('/api/v1/campaigns/:id', requireGmAuth, (req, res) => {
    try {
      const registry = deleteCampaign(req.params.id);
      return res.json({ ok: true, ...registry });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Löschen fehlgeschlagen.' });
    }
  });

  app.get('/api/v1/campaigns/export', requireGmAuth, (req, res) => {
    try {
      const campaignId = typeof req.query.id === 'string' ? req.query.id : undefined;
      const exported = exportCampaignZip(campaignId);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(exported.buffer);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Export fehlgeschlagen.' });
    }
  });

  app.post('/api/v1/campaigns/import', requireGmAuth, (req, res) => {
    try {
      const rawBase64 = typeof req.body?.zipBase64 === 'string' ? req.body.zipBase64.trim() : '';
      if (!rawBase64) {
        return res.status(400).json({ error: 'Feld "zipBase64" erforderlich.' });
      }
      const cleanB64 = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
      const zipBuffer = Buffer.from(cleanB64, 'base64');
      const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
      const activate = req.body?.activate !== false;
      const imported = importCampaignZip(zipBuffer, { name, activate });
      if (activate) {
        campaignEpoch++;
        state = imported.state;
        broadcastStateSync();
      }
      return res.status(201).json({
        ok: true,
        campaign: imported.campaign,
        activeCampaignId: imported.registry.activeCampaignId,
        campaigns: imported.registry.campaigns,
        state: activate ? imported.state : undefined,
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'ZIP-Import fehlgeschlagen.' });
    }
  });

  // Versioned World Snapshots (GM-only)
  app.post('/api/v1/worlds/snapshot', requireGmAuth, async (_req, res) => {
    try {
      const epoch = campaignEpoch;
      const { summary, storyTitle } = await generateWorldSnapshotSummary(state);
      if (campaignEpoch !== epoch) {
        return sendCampaignChanged(res);
      }
      const meta = saveWorldSnapshot(state, summary, storyTitle);
      const next: SessionState = {
        ...state,
        version: state.version + 1,
        snapshots: [meta, ...state.snapshots],
        chat: [
          ...state.chat,
          {
            id: createId('msg'),
            speaker: 'System',
            role: 'system',
            text: `Welt-Archiv gespeichert: „${meta.worldName}“ (${meta.storyTitle}).`,
            timestamp: new Date().toISOString(),
          },
        ],
      };
      commitState(next);
      return res.json({ ok: true, snapshot: meta });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Speicherfehler' });
    }
  });

  app.post('/api/v1/worlds/snapshot/:id/load', requireGmAuth, (req, res) => {
    const loaded = loadWorldSnapshotById(req.params.id);
    if (!loaded) {
      return res.status(404).json({ error: 'Welt-Snapshot nicht gefunden.' });
    }
    const next: SessionState = {
      ...state,
      version: state.version + 1,
      world: loaded.world,
      locations: loaded.locations,
      characters: loaded.characters,
      uniqueItems: loaded.uniqueItems,
      rules: loaded.rules,
      chat: [
        ...state.chat,
        {
          id: createId('msg'),
          speaker: 'System',
          role: 'system',
          text: `Welt-Archiv „${loaded.meta.worldName}“ (${loaded.meta.storyTitle}) wiederhergestellt.`,
          timestamp: new Date().toISOString(),
        },
      ],
    };
    campaignEpoch++;
    commitState(attachPinFlags(repairSubMaps(next)));
    return res.json({ ok: true, state });
  });

  app.post('/api/v1/session/reset', requireGmAuth, (_req, res) => {
    try {
      const fresh = resetToSeedState();
      campaignEpoch++;
      commitState(fresh);
      return res.json({ ok: true, state: fresh });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Zurücksetzen fehlgeschlagen.',
      });
    }
  });

  // Workspace Files API (GM-only)
  app.get('/api/v1/workspace/files', requireGmAuth, (_req, res) => {
    res.json({ files: listWorkspaceFiles() });
  });

  app.get('/api/v1/workspace/files/:name', requireGmAuth, (req, res) => {
    try {
      const content = readWorkspaceFile(req.params.name);
      res.json({ name: req.params.name, content });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Nicht gefunden' });
    }
  });

  app.put('/api/v1/workspace/files/:name', requireGmAuth, (req, res) => {
    try {
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      writeWorkspaceFile(req.params.name, content);
      res.json({ ok: true, name: req.params.name });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Schreibfehler' });
    }
  });

  // Built-in Gemini Multi-Agent Endpoints (GM-only + clean A5 Offline Fallback)
  app.post('/api/v1/ai/turn', requireGmAuth, async (req, res) => {
    try {
      const { agent, instruction, characterId } = req.body ?? {};
      const validAgent = agent === 'world' || agent === 'npc' ? agent : 'gm';
      const promptText =
        typeof instruction === 'string' && instruction.trim()
          ? instruction.trim()
          : 'Reagiere passend auf das aktuelle Spielgeschehen.';
      const epoch = campaignEpoch;
      const result = await runAgentTurn(state, validAgent, promptText, characterId);
      if (campaignEpoch !== epoch) {
        return sendCampaignChanged(res);
      }
      commitState(result.apply(state));

      let ttsAudioBase64: string | undefined;
      const shouldSpeak =
        result.replyText &&
        (state.agents.continuousSpeechEnabled ||
          (validAgent === 'npc' && state.agents.ttsEnabled));
      if (shouldSpeak) {
        try {
          const npc =
            validAgent === 'npc'
              ? state.characters.find((c) => c.id === characterId) ??
                state.characters.find((c) => c.controller === 'solo-ai-1')
              : undefined;
          const voiceName = npc?.voiceName ?? state.agents.gmVoiceName ?? 'Kore';
          const style =
            validAgent === 'npc'
              ? `Lebendige deutsche Rollenspiel-Stimme für ${result.speaker}`
              : 'Ruhige, atmosphärische deutsche Spielleiter-Erzählstimme';
          ttsAudioBase64 = await synthesizeNpcSpeech(
            result.replyText,
            voiceName,
            style,
            validAgent === 'npc'
          );
          broadcast({
            type: 'tts:play',
            audioBase64: ttsAudioBase64,
            volume: state.agents.ttsVolume,
            speaker: result.speaker,
          });
        } catch {
          // Keep text reply even if TTS is unavailable
        }
      }

      return res.json({
        ok: true,
        available: true,
        offlineMode: false,
        speaker: result.speaker,
        replyText: result.replyText,
        appliedTools: result.appliedTools,
        ttsAudioBase64,
      });
    } catch (err) {
      const deltaPrompt = buildDeltaContext(state).briefingText;
      return sendAiRouteError(res, err, 'KI-Agent konnte nicht antworten.', deltaPrompt);
    }
  });

  // Continuous Tabletop Listening -> Transcript -> Role-Gated Interjection -> Chronist
  let chronistRunning = false;
  app.post('/api/v1/ai/listen', requireGmAuth, async (req, res) => {
    try {
      const { audioBase64, mimeType, text: rawText, source, speakerHint } = req.body ?? {};
      const epoch = campaignEpoch;
      let transcriptText = typeof rawText === 'string' ? rawText.trim() : '';

      if (!transcriptText && typeof audioBase64 === 'string' && audioBase64.length > 0) {
        transcriptText = await transcribeVoiceInput(audioBase64, mimeType || 'audio/webm');
      }

      if (!transcriptText) {
        return res.json({ ok: true, skipped: true, reason: 'Keine Sprache erkannt.' });
      }
      if (campaignEpoch !== epoch) {
        return sendCampaignChanged(res);
      }

      const entryId = createId('tr');
      const entry = {
        id: entryId,
        text: transcriptText,
        speakerHint: typeof speakerHint === 'string' ? speakerHint.trim() || undefined : undefined,
        source: (source === 'manual' ? 'manual' : 'mic') as 'mic' | 'manual',
        timestamp: new Date().toISOString(),
        analyzedByChronist: false,
      };

      commitState(applyStateAction(state, { type: 'transcript.append', entry }));

      if (!isAiConfigured()) {
        commitState(
          applyStateAction(state, {
            type: 'transcript.updateDecision',
            entryId,
            aiDecision: 'silent',
            aiReason: 'Offline-Modus: Transkript gespeichert.',
          })
        );
        return res.json({
          ok: true,
          available: false,
          offlineMode: true,
          entry,
          interjected: false,
          decision: 'silent',
          reason: 'Offline-Modus aktiv: Transkript lokal gesichert (ohne API-Key).',
          hint: getAiStatus().hint,
          appliedTools: [],
          chronistTriggered: false,
        });
      }

      let evaluation: Awaited<ReturnType<typeof evaluateTableUtteranceAndRespond>> | null = null;
      let evaluationWarning: string | undefined;
      try {
        evaluation = await evaluateTableUtteranceAndRespond(state, entryId, transcriptText);
        if (campaignEpoch !== epoch) {
          return sendCampaignChanged(res);
        }
        commitState(evaluation.apply(state));
        if (evaluation.ttsAudioBase64) {
          broadcast({
            type: 'tts:play',
            audioBase64: evaluation.ttsAudioBase64,
            volume: state.agents.ttsVolume,
            speaker: evaluation.speaker,
          });
        }
      } catch (evalErr) {
        if (campaignEpoch !== epoch) {
          return sendCampaignChanged(res);
        }
        evaluationWarning =
          evalErr instanceof Error ? evalErr.message : 'Rollen-Prüfung nicht verfügbar.';
        commitState(
          applyStateAction(state, {
            type: 'transcript.updateDecision',
            entryId,
            aiDecision: 'silent',
            aiReason: 'Transkribiert (KI-Prüfung pausiert).',
          })
        );
      }

      let chronistTriggered = false;
      if (
        state.agents.chronistAutoAnalyze &&
        !chronistRunning &&
        countUnanalyzedTranscript(state.transcript) >= 3
      ) {
        chronistRunning = true;
        chronistTriggered = true;
        runBiographSync(state)
          .then((bioRes) => {
            if (campaignEpoch === epoch) {
              commitState(bioRes.apply(state));
            }
          })
          .catch(() => {
            // Non-blocking background sync
          })
          .finally(() => {
            chronistRunning = false;
          });
      }

      return res.json({
        ok: true,
        available: true,
        offlineMode: false,
        entry,
        interjected: evaluation?.interjected ?? false,
        decision: evaluation?.decision ?? 'silent',
        reason: evaluation?.reason ?? evaluationWarning ?? 'Im Transkript festgehalten.',
        speaker: evaluation?.speaker,
        replyText: evaluation?.replyText,
        appliedTools: evaluation?.appliedTools ?? [],
        ttsAudioBase64: evaluation?.ttsAudioBase64,
        chronistTriggered,
        warning: evaluationWarning,
      });
    } catch (err) {
      return sendAiRouteError(res, err, 'Dauerzuhörmodus-Verarbeitung fehlgeschlagen.');
    }
  });

  app.post('/api/v1/ai/biograph', requireGmAuth, async (_req, res) => {
    if (chronistRunning) {
      return res.status(409).json({
        ok: false,
        code: 'chronist_busy',
        error: 'Der Chronist wertet die Mitschrift gerade schon aus.',
      });
    }
    chronistRunning = true;
    try {
      const epoch = campaignEpoch;
      const result = await runBiographSync(state);
      if (campaignEpoch !== epoch) {
        return sendCampaignChanged(res);
      }
      commitState(result.apply(state));
      return res.json({
        ok: true,
        available: true,
        offlineMode: false,
        summary: result.summary,
        discoveredCount: result.discoveredCount,
      });
    } catch (err) {
      const deltaPrompt = buildDeltaContext(state, { maxMessages: 16 }).briefingText;
      return sendAiRouteError(res, err, 'Biograph-Analyse fehlgeschlagen.', deltaPrompt);
    } finally {
      chronistRunning = false;
    }
  });

  app.post('/api/v1/ai/widget', requireGmAuth, async (req, res) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt) {
        return res.status(400).json({ error: 'Bitte beschreibe die gewünschte Visualisierung.' });
      }
      const epoch = campaignEpoch;
      const widget = await generateStageWidgetWithAi(state, prompt);
      if (campaignEpoch !== epoch) {
        return sendCampaignChanged(res);
      }
      const next = applyStateAction(state, {
        type: 'widget.push',
        widget,
        activate: state.agents.autoStageWidgets,
      });
      commitState(next);
      return res.json({ ok: true, available: true, offlineMode: false, widget });
    } catch (err) {
      return sendAiRouteError(res, err, 'Widget-Generierung fehlgeschlagen.');
    }
  });

  app.post('/api/v1/ai/tts', requireGmAuth, async (req, res) => {
    try {
      const { text, voiceName, style, onlyQuotes } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'Text für Sprachausgabe erforderlich.' });
      }
      const audioBase64 = await synthesizeNpcSpeech(
        text,
        voiceName,
        style,
        onlyQuotes !== false
      );
      return res.json({ ok: true, available: true, offlineMode: false, mimeType: 'audio/wav', audioBase64 });
    } catch (err) {
      return sendAiRouteError(res, err, 'Sprachausgabe fehlgeschlagen.');
    }
  });

  app.post('/api/v1/ai/transcribe', requireGmAuth, async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || !audioBase64) {
        return res.status(400).json({ error: 'Audiodaten erforderlich.' });
      }
      const text = await transcribeVoiceInput(audioBase64, mimeType || 'audio/webm');
      return res.json({ ok: true, available: true, offlineMode: false, text });
    } catch (err) {
      return sendAiRouteError(res, err, 'Spracherkennung fehlgeschlagen.');
    }
  });

  // Guarantee /api/* NEVER falls through to HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API-Endpunkt nicht gefunden.' });
  });

  // JSON error handler for body-parser / Express errors on /api/*
  app.use(
    (
      err: Error & { status?: number; type?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api/')) {
        const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
        const message =
          err.type === 'entity.too.large'
            ? 'Anfrage zu groß (Audiodatei überschreitet das Limit).'
            : err.message || 'Interner Serverfehler.';
        return res.status(status).json({ error: message });
      }
      return next(err);
    }
  );

  // Vite middleware in development, static dist in production (skip when headless test passes withVite: false)
  const useVite = options?.withVite ?? process.env.NODE_ENV !== 'production';
  if (useVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        fs: { deny: getViteDenyList() },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return {
    app,
    server,
    wss,
    gmToken,
    getState: () => state,
    close: () =>
      new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const safetyTimer = setTimeout(() => {
          server.closeAllConnections?.();
          finish();
        }, 800);
        safetyTimer.unref?.();

        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // Ignore close errors
          }
        }
        wss.close(() => {
          server.closeAllConnections?.();
          server.close(() => {
            clearTimeout(safetyTimer);
            finish();
          });
        });
      }),
  };
}

export async function startServer(options?: {
  port?: number;
  host?: string;
  withVite?: boolean;
}): Promise<ChronikServerInstance> {
  const created = await createChronikApp(options);
  const port = options?.port ?? (Number(process.env.PORT) || 3000);
  const host = options?.host ?? '0.0.0.0';

  await new Promise<void>((resolve) => {
    created.server.listen(port, host, () => resolve());
  });
  const addr = created.server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return {
    ...created,
    port: actualPort,
  };
}

/** What the start window shows, also used by scripts/run-server.mjs. */
export function startupLines(inst: { port: number; gmToken: string }, lanUrls = lanBaseUrls(inst.port)): string[] {
  return [
    `RPX v2 (Chronik Studio) listening on http://127.0.0.1:${inst.port}`,
    `Other devices in the network: ${lanUrls.join(', ') || 'no network address found'}`,
    `GM LAN Access Token (keep private for GM/Agents): ${inst.gmToken}`,
  ];
}

function isDirectEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const resolvedEntry = path.resolve(entry);
  const selfFile = fileURLToPath(import.meta.url);
  return (
    resolvedEntry === selfFile ||
    resolvedEntry.endsWith(`${path.sep}dist-server${path.sep}server.mjs`)
  );
}

if (isDirectEntry()) {
  startServer()
    .then((inst) => {
      for (const line of startupLines(inst)) console.log(line);
    })
    .catch((err) => {
      console.error('Failed to start Chronik Studio server:', err);
      process.exit(1);
    });
}
