import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { startServer, startupLines, type ChronikServerInstance } from '../server.ts';
import { createSeedState } from '../src/shared/seed.ts';
import { clearGmSessionCookies, setPinStoreDir } from './auth.ts';
import { getAiStatus, getGeminiModels, isAiConfigured } from './gemini.ts';
import {
  PythonRunnerDisabledError,
  buildSafePythonEnv,
  resolvePythonCandidates,
  runSandboxedPython,
} from './pythonRunner.ts';
import {
  createCampaign,
  deleteCampaign,
  exportCampaignZip,
  importCampaignZip,
  listCampaigns,
  loadPersistedState,
  renameCampaign,
  savePersistedState,
  switchCampaign,
  writeWorkspaceFile,
  readWorkspaceFile,
} from './store.ts';
import { createZipBuffer, extractVerifiedZipBuffer } from './zipBundle.ts';
import { lanBaseUrls } from './lanUrls.ts';

function withIsolatedEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: (tmpDir: string) => Promise<T> | T
): Promise<T> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rpx-v2-test-'));
  const envKeys = [
    'RPX_DATA_DIR',
    'RPX_GM_TOKEN',
    'RPX_GM_REQUIRE_TOKEN_ON_LOOPBACK',
    'RPX_ENABLE_PYTHON_RUNNER',
    'GEMINI_API_KEY',
    'RPX_GEMINI_MODEL',
    'RPX_GEMINI_IMAGE_MODEL',
    'RPX_GEMINI_TTS_MODEL',
    'RPX_GEMINI_TRANSCRIBE_MODEL',
    'PYTHON_BIN',
    ...Object.keys(overrides),
  ];
  const prev = new Map<string, string | undefined>();
  for (const k of envKeys) {
    prev.set(k, process.env[k]);
  }

  process.env.RPX_DATA_DIR = tmpDir;
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
  setPinStoreDir(null);
  clearGmSessionCookies();

  const cleanup = () => {
    setPinStoreDir(null);
    clearGmSessionCookies();
    for (const [k, v] of prev.entries()) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return Promise.resolve()
    .then(() => fn(tmpDir))
    .finally(cleanup);
}

async function withServer(
  overrides: Record<string, string | undefined>,
  fn: (ctx: { inst: ChronikServerInstance; baseUrl: string; tmpDir: string }) => Promise<void>
): Promise<void> {
  await withIsolatedEnv(overrides, async (tmpDir) => {
    const inst = await startServer({ port: 0, host: '127.0.0.1', withVite: false });
    const baseUrl = `http://127.0.0.1:${inst.port}`;
    try {
      await fn({ inst, baseUrl, tmpDir });
    } finally {
      await inst.close();
    }
  });
}

function connectWsAndWaitSync(
  wsUrl: string,
  headers?: Record<string, string>
): Promise<{
  ws: WebSocket;
  initialState: { chat: Array<{ text: string }> };
  nextMessage: () => Promise<Record<string, unknown>>;
}> {
  return new Promise((resolve, reject) => {
    const queue: Array<Record<string, unknown>> = [];
    const waiters: Array<(msg: Record<string, unknown>) => void> = [];
    const ws = new WebSocket(wsUrl, { headers });
    let opened = false;

    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {
        // Ignore timeout termination errors
      }
      reject(new Error('WebSocket connection timed out'));
    }, 5000);

    ws.on('error', (err) => {
      if (!opened) {
        clearTimeout(timer);
        reject(err);
      }
    });

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
      const waiter = waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        queue.push(parsed);
      }
    });

    const nextMessage = () =>
      new Promise<Record<string, unknown>>((res, rej) => {
        if (queue.length > 0) {
          res(queue.shift()!);
          return;
        }
        const t = setTimeout(() => rej(new Error('Timed out waiting for WS message')), 4000);
        waiters.push((msg) => {
          clearTimeout(t);
          res(msg);
        });
      });

    ws.on('open', async () => {
      opened = true;
      clearTimeout(timer);
      try {
        const first = await nextMessage();
        assert.equal(first.type, 'state:sync');
        resolve({
          ws,
          initialState: first.state as { chat: Array<{ text: string }> },
          nextMessage,
        });
      } catch (err) {
        reject(err);
      }
    });
  });
}

// ============================================================================
// A1: Cross-Platform Python Resolution, Minimal Env & Sandbox Security
// ============================================================================

test('A1: resolvePythonCandidates supports Windows, POSIX, and PYTHON_BIN without hardcoded POSIX-only path', () => {
  const win = resolvePythonCandidates(undefined, 'win32');
  assert.deepEqual(
    win.map((c) => `${c.command}${c.prefixArgs.length ? ' ' + c.prefixArgs.join(' ') : ''}`),
    ['python', 'py -3', 'python3']
  );

  const mac = resolvePythonCandidates(undefined, 'darwin');
  assert.equal(mac[0].command, 'python3');

  const custom = resolvePythonCandidates('C:\\CustomPython\\python.exe', 'win32');
  assert.deepEqual(custom, [{ command: 'C:\\CustomPython\\python.exe', prefixArgs: [] }]);

  const safeEnv = buildSafePythonEnv({
    PATH: 'C:\\Python312',
    SystemRoot: 'C:\\Windows',
    GEMINI_API_KEY: 'secret-gemini-key',
    RPX_GM_TOKEN: 'secret-gm-token',
  } as unknown as NodeJS.ProcessEnv);
  assert.equal(safeEnv.PATH, 'C:\\Python312');
  assert.equal(safeEnv.SystemRoot, 'C:\\Windows');
  assert.equal('GEMINI_API_KEY' in safeEnv, false);
  assert.equal('RPX_GM_TOKEN' in safeEnv, false);
});

test('A1: runSandboxedPython denies by default and preserves UTF-8 umlauts when opted in', async () => {
  const state = createSeedState();
  await withIsolatedEnv({ RPX_ENABLE_PYTHON_RUNNER: undefined }, async () => {
    await assert.rejects(
      () => runSandboxedPython('OUTPUT_HTML = "<div>blocked</div>"', state),
      (err: unknown) => err instanceof PythonRunnerDisabledError
    );
  });

  await withIsolatedEnv({ RPX_ENABLE_PYTHON_RUNNER: '1' }, async () => {
    const res = await runSandboxedPython(
      `world = SESSION["world"]["name"]\nOUTPUT_HTML = f"<div data-world='{world}'>Größe prüfen: äöüßÄÖÜ</div>"`,
      state
    );
    assert.equal(res.ok, true);
    assert.equal(res.kind, 'html');
    assert.ok(res.content.includes('Nebelmark'));
    assert.ok(res.content.includes('äöüßÄÖÜ'));
  });
});

test('A1: runSandboxedPython blocks unsafe imports and file I/O when opted in', async () => {
  await withIsolatedEnv({ RPX_ENABLE_PYTHON_RUNNER: '1' }, async () => {
    const state = createSeedState();
    await assert.rejects(() => runSandboxedPython('import subprocess', state), /nicht erlaubt/i);
    await assert.rejects(() => runSandboxedPython('open("x.txt", "w")', state), /nicht erlaubt/i);
  });
});

test('A1: POST /api/v1/python/run requires explicit RPX_ENABLE_PYTHON_RUNNER=1 opt-in (403 default -> 200 opt-in)', async () => {
  // 1. Default disabled -> returns HTTP 403 JSON even for authenticated GM
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-py-gate-off-token-0123456789',
      RPX_ENABLE_PYTHON_RUNNER: undefined,
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const statusRes = await fetch(`${baseUrl}/api/v1/gm/status`);
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as { pythonRunnerEnabled?: boolean };
      assert.equal(statusJson.pythonRunnerEnabled, false);

      const deniedRes = await fetch(`${baseUrl}/api/v1/python/run`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${inst.gmToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Disabled Check',
          code: 'OUTPUT_SVG = "<svg><text>ShouldNotRun</text></svg>"',
        }),
      });
      assert.equal(deniedRes.status, 403);
      const deniedJson = (await deniedRes.json()) as {
        ok?: boolean;
        code?: string;
        enabled?: boolean;
        error?: string;
      };
      assert.equal(deniedJson.ok, false);
      assert.equal(deniedJson.code, 'python_runner_disabled');
      assert.equal(deniedJson.enabled, false);
      assert.ok(deniedJson.error?.includes('RPX_ENABLE_PYTHON_RUNNER=1'));
      assert.equal(
        inst.getState().widgets.some((w) => w.title === 'Disabled Check'),
        false
      );
    }
  );

  // 2. Explicit opt-in (=1) -> runs for GM (200), still rejects unauthenticated LAN (401)
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-py-gate-on-token-0123456789',
      RPX_ENABLE_PYTHON_RUNNER: '1',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const statusRes = await fetch(`${baseUrl}/api/v1/gm/status`);
      const statusJson = (await statusRes.json()) as { pythonRunnerEnabled?: boolean };
      assert.equal(statusJson.pythonRunnerEnabled, true);

      const lanDenied = await fetch(`${baseUrl}/api/v1/python/run`, {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.88', 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'NoAuth', code: 'OUTPUT_SVG = "<svg></svg>"' }),
      });
      assert.equal(lanDenied.status, 401);

      const okRes = await fetch(`${baseUrl}/api/v1/python/run`, {
        method: 'POST',
        headers: {
          'x-forwarded-for': '203.0.113.88',
          authorization: `Bearer ${inst.gmToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: 'OptIn SVG',
          code: 'OUTPUT_SVG = f"<svg viewBox=\\"0 0 120 40\\"><text>{SESSION[\'world\'][\'name\']}</text></svg>"',
          pushToStage: true,
        }),
      });
      assert.equal(okRes.status, 200);
      const okJson = (await okRes.json()) as { ok?: boolean; kind?: string; content?: string };
      assert.equal(okJson.ok, true);
      assert.equal(okJson.kind, 'svg');
      assert.ok(okJson.content?.includes('Nebelmark'));
      assert.equal(
        inst.getState().widgets.some((w) => w.title === 'OptIn SVG'),
        true
      );
    }
  );
});

// ============================================================================
// A2: LAN GM/Admin Auth Gate (HTTP + WebSocket + Player PIN Separation)
// ============================================================================

test('A2: LAN HTTP routes reject unauthenticated GM access with 401 and accept Cookie/Bearer login', async () => {
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-test-gm-token-0123456789abcdef',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const lanHeaders = {
        'x-forwarded-for': '203.0.113.55',
      };

      // 1. Status reflects unauthorized on LAN and hides gmToken; authorized on loopback
      const lanStatusRes = await fetch(`${baseUrl}/api/v1/gm/status`, { headers: lanHeaders });
      assert.equal(lanStatusRes.status, 200);
      const lanStatus = (await lanStatusRes.json()) as Record<string, unknown>;
      assert.equal(lanStatus.authorized, false);
      assert.equal(lanStatus.isLoopback, false);
      assert.equal('gmToken' in lanStatus, false);
      assert.equal('lanUrls' in lanStatus, false);

      const localStatusRes = await fetch(`${baseUrl}/api/v1/gm/status`);
      assert.equal(localStatusRes.status, 200);
      const localStatus = (await localStatusRes.json()) as Record<string, unknown>;
      assert.equal(localStatus.authorized, true);
      assert.equal(localStatus.isLoopback, true);
      assert.equal(localStatus.gmToken, inst.gmToken);

      // 2. Public read routes remain readable for /stage and /play
      const stateRes = await fetch(`${baseUrl}/api/v1/state`, { headers: lanHeaders });
      assert.equal(stateRes.status, 200);

      // 3. Unauthenticated mutating/privileged LAN requests must fail with 401
      const protectedCalls: Array<[string, RequestInit]> = [
        [
          '/api/v1/actions',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ type: 'chat.post', speaker: 'X', role: 'gm', text: 'Nope' }),
          },
        ],
        [
          '/api/v1/sfx',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ soundId: 'sfx_dice' }),
          },
        ],
        [
          '/api/v1/python/run',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ title: 'T', code: 'print("<div>x</div>")' }),
          },
        ],
        [
          '/api/v1/stage/widgets',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ title: 'W', kind: 'svg', content: '<svg></svg>' }),
          },
        ],
        ['/api/v1/session/reset', { method: 'POST', headers: lanHeaders }],
        [
          '/api/v1/characters/char_karin/pin',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ pin: '1234' }),
          },
        ],
        ['/api/v1/workspace/files', { method: 'GET', headers: lanHeaders }],
        [
          '/api/v1/workspace/files/hacker.md',
          {
            method: 'PUT',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ content: 'bad' }),
          },
        ],
        [
          '/api/v1/uploads/audio',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ mimeType: 'audio/wav', dataBase64: 'UklGRg==' }),
          },
        ],
        ['/api/v1/worlds/snapshot', { method: 'POST', headers: lanHeaders }],
        [
          '/api/v1/campaigns',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Rogue' }),
          },
        ],
        ['/api/v1/campaigns/export', { method: 'GET', headers: lanHeaders }],
        [
          '/api/v1/campaigns/import',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ zipBase64: 'UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==' }),
          },
        ],
        [
          '/api/v1/ai/turn',
          {
            method: 'POST',
            headers: { ...lanHeaders, 'content-type': 'application/json' },
            body: JSON.stringify({ agent: 'gm', instruction: 'hi' }),
          },
        ],
      ];

      for (const [route, init] of protectedCalls) {
        const res = await fetch(`${baseUrl}${route}`, init);
        assert.equal(res.status, 401, `Expected 401 for unauthenticated LAN ${init.method} ${route}`);
        const body = (await res.json()) as { code?: string };
        assert.equal(body.code, 'gm_auth_required');
      }

      // 4. Cookie login + Bearer token + Logout lifecycle on LAN
      const badLoginRes = await fetch(`${baseUrl}/api/v1/gm/auth`, {
        method: 'POST',
        headers: { ...lanHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'wrong-token' }),
      });
      assert.equal(badLoginRes.status, 401);

      const loginRes = await fetch(`${baseUrl}/api/v1/gm/auth`, {
        method: 'POST',
        headers: { ...lanHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ token: inst.gmToken }),
      });
      assert.equal(loginRes.status, 200);
      const setCookie = loginRes.headers.get('set-cookie') ?? '';
      const cookiePair = setCookie.split(';')[0];
      assert.ok(cookiePair.startsWith('rpx_gm_session='));

      const cookieActionRes = await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: { ...lanHeaders, cookie: cookiePair, 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'GM',
          role: 'gm',
          text: 'ViaCookie',
        }),
      });
      assert.equal(cookieActionRes.status, 200);

      await fetch(`${baseUrl}/api/v1/gm/logout`, {
        method: 'POST',
        headers: { ...lanHeaders, cookie: cookiePair },
      });
      const revokedRes = await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: { ...lanHeaders, cookie: cookiePair, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'chat.post', speaker: 'GM', role: 'gm', text: 'AfterLogout' }),
      });
      assert.equal(revokedRes.status, 401);

      // 5. Bearer token authorizes LAN widget & workspace mutations cleanly
      const widgetRes = await fetch(`${baseUrl}/api/v1/stage/widgets`, {
        method: 'POST',
        headers: {
          ...lanHeaders,
          authorization: `Bearer ${inst.gmToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: 'LAN Widget Check',
          kind: 'svg',
          content: '<svg viewBox="0 0 100 40"><text x="5" y="20">OK</text></svg>',
        }),
      });
      assert.equal(widgetRes.status, 201);
    }
  );
});

test('A2: WebSocket enforces GM auth on action/sfx frames and allows after gm:auth', async () => {
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-ws-test-token-0123456789abcdef',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst }) => {
      const lanHeaders = { 'x-forwarded-for': '203.0.113.55' };
      const wsConn = await connectWsAndWaitSync(`ws://127.0.0.1:${inst.port}/ws`, lanHeaders);
      try {
        wsConn.ws.send(
          JSON.stringify({
            type: 'action',
            action: { type: 'chat.post', speaker: 'Intruder', role: 'gm', text: 'ShouldNotPersist' },
          })
        );
        const errFrame = await wsConn.nextMessage();
        assert.equal(errFrame.type, 'auth:error');
        assert.equal(errFrame.code, 'gm_auth_required');
        assert.equal(
          inst.getState().chat.some((m) => m.text === 'ShouldNotPersist'),
          false
        );

        wsConn.ws.send(JSON.stringify({ type: 'sfx:trigger', soundId: 'sfx_dice' }));
        const sfxErr = await wsConn.nextMessage();
        assert.equal(sfxErr.type, 'auth:error');

        wsConn.ws.send(JSON.stringify({ type: 'gm:auth', token: 'wrong-token' }));
        const badAuth = await wsConn.nextMessage();
        assert.equal(badAuth.type, 'auth:error');
        assert.equal(badAuth.code, 'gm_auth_invalid');

        wsConn.ws.send(JSON.stringify({ type: 'gm:auth', token: inst.gmToken }));
        const okAuth = await wsConn.nextMessage();
        assert.equal(okAuth.type, 'auth:ok');
        const postAuthSync = await wsConn.nextMessage();
        assert.equal(postAuthSync.type, 'state:sync');

        wsConn.ws.send(
          JSON.stringify({
            type: 'action',
            action: { type: 'chat.post', speaker: 'GM', role: 'gm', text: 'AuthorizedViaWs' },
          })
        );
        const synced = await wsConn.nextMessage();
        assert.equal(synced.type, 'state:sync');
        assert.equal(
          inst.getState().chat.some((m) => m.text === 'AuthorizedViaWs'),
          true
        );
      } finally {
        wsConn.ws.terminate();
      }
    }
  );
});

test('A2: Player Companion (/play) uses per-character PIN Bearer token independently of GM token', async () => {
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-play-pin-gm-token-0123456789',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const lanHeaders = { 'x-forwarded-for': '203.0.113.77' };

      const setPinRes = await fetch(`${baseUrl}/api/v1/characters/char_karin/pin`, {
        method: 'POST',
        headers: {
          ...lanHeaders,
          authorization: `Bearer ${inst.gmToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ pin: '4829' }),
      });
      assert.equal(setPinRes.status, 200);

      const unauthPlayRes = await fetch(`${baseUrl}/api/v1/play/action`, {
        method: 'POST',
        headers: { ...lanHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          characterId: 'char_karin',
          action: { type: 'chat.post', speaker: 'Karin Voss', role: 'whisper', text: 'NoToken' },
        }),
      });
      assert.equal(unauthPlayRes.status, 401);

      const badPinPlay = await fetch(`${baseUrl}/api/v1/play/auth`, {
        method: 'POST',
        headers: { ...lanHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ characterId: 'char_karin', pin: '0000' }),
      });
      assert.equal(badPinPlay.status, 401);

      const goodPinPlay = await fetch(`${baseUrl}/api/v1/play/auth`, {
        method: 'POST',
        headers: { ...lanHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ characterId: 'char_karin', pin: '4829' }),
      });
      assert.equal(goodPinPlay.status, 200);
      const { token: playerToken } = (await goodPinPlay.json()) as { token: string };

      const authedPlayRes = await fetch(`${baseUrl}/api/v1/play/action`, {
        method: 'POST',
        headers: {
          ...lanHeaders,
          authorization: `Bearer ${playerToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          characterId: 'char_karin',
          action: { type: 'chat.post', speaker: 'Karin Voss', role: 'whisper', text: 'PlayerOK' },
        }),
      });
      assert.equal(authedPlayRes.status, 200);
      assert.equal(
        inst.getState().chat.some((m) => m.text === 'PlayerOK'),
        true
      );
    }
  );
});

test('A2 Confidentiality: private whispers are server-filtered per role on initial HTTP/WS sync and live WS broadcasts', async () => {
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-whisper-privacy-gm-0123456789',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const lanHeaders = { 'x-forwarded-for': '203.0.113.99' };
      const gmAuthHeaders = {
        ...lanHeaders,
        authorization: `Bearer ${inst.gmToken}`,
        'content-type': 'application/json',
      };

      // Configure two PCs with PINs and verify /play auth tokens
      for (const [charId, pin] of [
        ['char_karin', '4829'],
        ['char_torben', '7391'],
      ] as const) {
        const pinRes = await fetch(`${baseUrl}/api/v1/characters/${charId}/pin`, {
          method: 'POST',
          headers: gmAuthHeaders,
          body: JSON.stringify({ pin }),
        });
        assert.equal(pinRes.status, 200);
      }

      const karinAuth = (await (
        await fetch(`${baseUrl}/api/v1/play/auth`, {
          method: 'POST',
          headers: { ...lanHeaders, 'content-type': 'application/json' },
          body: JSON.stringify({ characterId: 'char_karin', pin: '4829' }),
        })
      ).json()) as { token: string };
      const torbenAuth = (await (
        await fetch(`${baseUrl}/api/v1/play/auth`, {
          method: 'POST',
          headers: { ...lanHeaders, 'content-type': 'application/json' },
          body: JSON.stringify({ characterId: 'char_torben', pin: '7391' }),
        })
      ).json()) as { token: string };

      // 1. Seed initial public message + two separate private whispers BEFORE clients connect
      await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: gmAuthHeaders,
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'Spielleiter',
          role: 'gm',
          text: 'Oeffentliche Hafendurchsage',
        }),
      });
      const karinInitPlay = await fetch(`${baseUrl}/api/v1/play/action`, {
        method: 'POST',
        headers: {
          ...lanHeaders,
          authorization: `Bearer ${karinAuth.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          characterId: 'char_karin',
          action: {
            type: 'chat.post',
            speaker: 'Karin Voss',
            role: 'whisper',
            text: 'INIT_SECRET_KARIN_TO_GM',
            isPrivate: true,
          },
        }),
      });
      assert.equal(karinInitPlay.status, 200);

      await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: gmAuthHeaders,
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'Spielleiter',
          role: 'whisper',
          targetRecipient: 'Torben Falk',
          isPrivate: true,
          text: 'INIT_SECRET_GM_TO_TORBEN',
        }),
      });

      const chatTexts = (body: { chat?: Array<{ text: string }> }) =>
        (body.chat ?? []).map((m) => m.text).join('\n');

      // 2. Initial HTTP GET /api/v1/state confidentiality per role
      const gmHttpState = (await (
        await fetch(`${baseUrl}/api/v1/state`, {
          headers: { ...lanHeaders, authorization: `Bearer ${inst.gmToken}` },
        })
      ).json()) as { chat: Array<{ text: string }> };
      assert.ok(chatTexts(gmHttpState).includes('Oeffentliche Hafendurchsage'));
      assert.ok(chatTexts(gmHttpState).includes('INIT_SECRET_KARIN_TO_GM'));
      assert.ok(chatTexts(gmHttpState).includes('INIT_SECRET_GM_TO_TORBEN'));

      const karinHttpState = (await (
        await fetch(`${baseUrl}/api/v1/state?view=play`, {
          headers: { ...lanHeaders, 'x-rpx-player-token': karinAuth.token },
        })
      ).json()) as { chat: Array<{ text: string }> };
      assert.ok(chatTexts(karinHttpState).includes('Oeffentliche Hafendurchsage'));
      assert.ok(chatTexts(karinHttpState).includes('INIT_SECRET_KARIN_TO_GM'));
      assert.equal(chatTexts(karinHttpState).includes('INIT_SECRET_GM_TO_TORBEN'), false);

      const torbenHttpState = (await (
        await fetch(`${baseUrl}/api/v1/state?playerToken=${encodeURIComponent(torbenAuth.token)}`, {
          headers: lanHeaders,
        })
      ).json()) as { chat: Array<{ text: string }> };
      assert.ok(chatTexts(torbenHttpState).includes('Oeffentliche Hafendurchsage'));
      assert.ok(chatTexts(torbenHttpState).includes('INIT_SECRET_GM_TO_TORBEN'));
      assert.equal(chatTexts(torbenHttpState).includes('INIT_SECRET_KARIN_TO_GM'), false);

      for (const publicUrl of [
        `${baseUrl}/api/v1/state?view=stage`,
        `${baseUrl}/api/v1/state?view=play`,
        `${baseUrl}/api/v1/state?playerToken=invalid-spoofed-token`,
      ]) {
        const publicState = (await (await fetch(publicUrl)).json()) as {
          chat: Array<{ text: string }>;
        };
        assert.ok(chatTexts(publicState).includes('Oeffentliche Hafendurchsage'));
        assert.equal(chatTexts(publicState).includes('INIT_SECRET_KARIN_TO_GM'), false);
        assert.equal(chatTexts(publicState).includes('INIT_SECRET_GM_TO_TORBEN'), false);
      }

      const lanUnauthState = (await (
        await fetch(`${baseUrl}/api/v1/state`, { headers: lanHeaders })
      ).json()) as { chat: Array<{ text: string }> };
      assert.equal(chatTexts(lanUnauthState).includes('INIT_SECRET_KARIN_TO_GM'), false);
      assert.equal(chatTexts(lanUnauthState).includes('INIT_SECRET_GM_TO_TORBEN'), false);

      // 3. Connect 4 WebSocket viewers concurrently and verify INITIAL state:sync confidentiality
      const wsBase = `ws://127.0.0.1:${inst.port}/ws`;
      const wsGm = await connectWsAndWaitSync(
        `${wsBase}?gmToken=${encodeURIComponent(inst.gmToken)}`,
        lanHeaders
      );
      const wsKarin = await connectWsAndWaitSync(
        `${wsBase}?view=play&playerToken=${encodeURIComponent(karinAuth.token)}`,
        lanHeaders
      );
      const wsTorben = await connectWsAndWaitSync(wsBase, {
        ...lanHeaders,
        'x-rpx-player-token': torbenAuth.token,
      });
      const wsStage = await connectWsAndWaitSync(`${wsBase}?view=stage`);

      try {
        const initGm = chatTexts(wsGm.initialState);
        const initKarin = chatTexts(wsKarin.initialState);
        const initTorben = chatTexts(wsTorben.initialState);
        const initStage = chatTexts(wsStage.initialState);

        assert.ok(initGm.includes('INIT_SECRET_KARIN_TO_GM'));
        assert.ok(initGm.includes('INIT_SECRET_GM_TO_TORBEN'));

        assert.ok(initKarin.includes('INIT_SECRET_KARIN_TO_GM'));
        assert.equal(initKarin.includes('INIT_SECRET_GM_TO_TORBEN'), false);

        assert.ok(initTorben.includes('INIT_SECRET_GM_TO_TORBEN'));
        assert.equal(initTorben.includes('INIT_SECRET_KARIN_TO_GM'), false);

        assert.equal(initStage.includes('INIT_SECRET_KARIN_TO_GM'), false);
        assert.equal(initStage.includes('INIT_SECRET_GM_TO_TORBEN'), false);

        // 4. Live WS update A: Karin sends a new whisper -> only GM + Karin receive it
        const livePlayRes = await fetch(`${baseUrl}/api/v1/play/action`, {
          method: 'POST',
          headers: {
            ...lanHeaders,
            authorization: `Bearer ${karinAuth.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            characterId: 'char_karin',
            action: {
              type: 'chat.post',
              speaker: 'Karin Voss',
              role: 'whisper',
              text: 'LIVE_SECRET_KARIN_UPDATE',
              isPrivate: true,
            },
          }),
        });
        assert.equal(livePlayRes.status, 200);
        const livePlayJson = (await livePlayRes.json()) as {
          state: { chat: Array<{ text: string }> };
        };
        assert.ok(chatTexts(livePlayJson.state).includes('LIVE_SECRET_KARIN_UPDATE'));
        assert.equal(chatTexts(livePlayJson.state).includes('INIT_SECRET_GM_TO_TORBEN'), false);

        const [syncGmA, syncKarinA, syncTorbenA, syncStageA] = await Promise.all([
          wsGm.nextMessage(),
          wsKarin.nextMessage(),
          wsTorben.nextMessage(),
          wsStage.nextMessage(),
        ]);
        for (const frame of [syncGmA, syncKarinA, syncTorbenA, syncStageA]) {
          assert.equal(frame.type, 'state:sync');
        }
        assert.ok(chatTexts(syncGmA.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_KARIN_UPDATE'));
        assert.ok(chatTexts(syncKarinA.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_KARIN_UPDATE'));
        assert.equal(
          chatTexts(syncTorbenA.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_KARIN_UPDATE'),
          false
        );
        assert.equal(
          chatTexts(syncStageA.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_KARIN_UPDATE'),
          false
        );

        // 5. Live WS update B: GM whispers to char_torben (omitting isPrivate to verify whisper normalization)
        const gmWhisperRes = await fetch(`${baseUrl}/api/v1/actions`, {
          method: 'POST',
          headers: gmAuthHeaders,
          body: JSON.stringify({
            type: 'chat.post',
            speaker: 'Spielleiter',
            role: 'whisper',
            targetRecipient: 'char_torben',
            text: 'LIVE_SECRET_GM_TO_TORBEN_ID',
          }),
        });
        assert.equal(gmWhisperRes.status, 200);

        const [syncGmB, syncKarinB, syncTorbenB, syncStageB] = await Promise.all([
          wsGm.nextMessage(),
          wsKarin.nextMessage(),
          wsTorben.nextMessage(),
          wsStage.nextMessage(),
        ]);
        assert.ok(
          chatTexts(syncGmB.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_GM_TO_TORBEN_ID')
        );
        assert.ok(
          chatTexts(syncTorbenB.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_GM_TO_TORBEN_ID')
        );
        assert.equal(
          chatTexts(syncKarinB.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_GM_TO_TORBEN_ID'),
          false
        );
        assert.equal(
          chatTexts(syncStageB.state as { chat: Array<{ text: string }> }).includes('LIVE_SECRET_GM_TO_TORBEN_ID'),
          false
        );

        // 6. Verify in-band WS play:auth upgrades an unauthenticated /play socket to Torben's view only
        const wsUpgrade = await connectWsAndWaitSync(`${wsBase}?view=play`, lanHeaders);
        try {
          assert.equal(chatTexts(wsUpgrade.initialState).includes('LIVE_SECRET_GM_TO_TORBEN_ID'), false);
          wsUpgrade.ws.send(JSON.stringify({ type: 'play:auth', token: torbenAuth.token }));
          const authReply = await wsUpgrade.nextMessage();
          assert.equal(authReply.type, 'play:auth:ok');
          assert.equal(authReply.characterId, 'char_torben');
          const syncAfterUpgrade = await wsUpgrade.nextMessage();
          assert.equal(syncAfterUpgrade.type, 'state:sync');
          const upgradedText = chatTexts(syncAfterUpgrade.state as { chat: Array<{ text: string }> });
          assert.ok(upgradedText.includes('LIVE_SECRET_GM_TO_TORBEN_ID'));
          assert.equal(upgradedText.includes('LIVE_SECRET_KARIN_UPDATE'), false);
        } finally {
          wsUpgrade.ws.terminate();
        }
      } finally {
        wsGm.ws.terminate();
        wsKarin.ws.terminate();
        wsTorben.ws.terminate();
        wsStage.ws.terminate();
      }
    }
  );
});

test('A2 Confidentiality: duplicate display names stay isolated by unique ID and WS identity switch always pushes fresh state:sync on equal message count', async () => {
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-ws-switch-id-gm-token-012345',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const lanHeaders = { 'x-forwarded-for': '203.0.113.105' };
      const gmAuthHeaders = {
        ...lanHeaders,
        authorization: `Bearer ${inst.gmToken}`,
        'content-type': 'application/json',
      };

      // Rename two PCs to the IDENTICAL display name "Aldric" while keeping distinct character IDs
      for (const charId of ['char_karin', 'char_torben'] as const) {
        const patchRes = await fetch(`${baseUrl}/api/v1/actions`, {
          method: 'POST',
          headers: gmAuthHeaders,
          body: JSON.stringify({
            type: 'character.patch',
            characterId: charId,
            patch: { name: 'Aldric' },
          }),
        });
        assert.equal(patchRes.status, 200);
      }

      const authA = (await (
        await fetch(`${baseUrl}/api/v1/play/auth`, {
          method: 'POST',
          headers: { ...lanHeaders, 'content-type': 'application/json' },
          body: JSON.stringify({ characterId: 'char_karin', pin: '' }),
        })
      ).json()) as { token: string };
      const authB = (await (
        await fetch(`${baseUrl}/api/v1/play/auth`, {
          method: 'POST',
          headers: { ...lanHeaders, 'content-type': 'application/json' },
          body: JSON.stringify({ characterId: 'char_torben', pin: '' }),
        })
      ).json()) as { token: string };

      // Give BOTH identically named characters ("Aldric") the EXACT SAME count (1) of private whispers
      const resA = await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: gmAuthHeaders,
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'Spielleiter',
          role: 'whisper',
          recipientCharacterId: 'char_karin',
          targetRecipient: 'Aldric',
          isPrivate: true,
          text: 'ALDRIC_ONE_ONLY_SECRET',
        }),
      });
      assert.equal(resA.status, 200);

      const resB = await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: gmAuthHeaders,
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'Spielleiter',
          role: 'whisper',
          recipientCharacterId: 'char_torben',
          targetRecipient: 'Aldric',
          isPrivate: true,
          text: 'ALDRIC_TWO_ONLY_SECRET',
        }),
      });
      assert.equal(resB.status, 200);

      const chatTexts = (body: { chat?: Array<{ text: string }> }) =>
        (body.chat ?? []).map((m) => m.text).join('\n');

      // HTTP check: char_karin ("Aldric") cannot read char_torben ("Aldric") and vice versa
      const httpA = (await (
        await fetch(`${baseUrl}/api/v1/state?view=play`, {
          headers: { ...lanHeaders, 'x-rpx-player-token': authA.token },
        })
      ).json()) as { chat: Array<{ text: string }> };
      const httpB = (await (
        await fetch(`${baseUrl}/api/v1/state?view=play`, {
          headers: { ...lanHeaders, 'x-rpx-player-token': authB.token },
        })
      ).json()) as { chat: Array<{ text: string }> };

      assert.equal(httpA.chat.length, httpB.chat.length);
      assert.ok(chatTexts(httpA).includes('ALDRIC_ONE_ONLY_SECRET'));
      assert.equal(chatTexts(httpA).includes('ALDRIC_TWO_ONLY_SECRET'), false);
      assert.ok(chatTexts(httpB).includes('ALDRIC_TWO_ONLY_SECRET'));
      assert.equal(chatTexts(httpB).includes('ALDRIC_ONE_ONLY_SECRET'), false);

      // WS identity switch: A -> B with IDENTICAL visible chat length MUST still emit state:sync with B's secret
      const wsBase = `ws://127.0.0.1:${inst.port}/ws`;
      const wsSwitch = await connectWsAndWaitSync(
        `${wsBase}?view=play&playerToken=${encodeURIComponent(authA.token)}`,
        lanHeaders
      );
      try {
        assert.ok(chatTexts(wsSwitch.initialState).includes('ALDRIC_ONE_ONLY_SECRET'));
        assert.equal(chatTexts(wsSwitch.initialState).includes('ALDRIC_TWO_ONLY_SECRET'), false);

        wsSwitch.ws.send(JSON.stringify({ type: 'play:auth', token: authB.token }));
        const authOk = await wsSwitch.nextMessage();
        assert.equal(authOk.type, 'play:auth:ok');
        assert.equal(authOk.characterId, 'char_torben');

        const switchedSync = await wsSwitch.nextMessage();
        assert.equal(switchedSync.type, 'state:sync');
        const switchedText = chatTexts(switchedSync.state as { chat: Array<{ text: string }> });
        assert.ok(switchedText.includes('ALDRIC_TWO_ONLY_SECRET'));
        assert.equal(switchedText.includes('ALDRIC_ONE_ONLY_SECRET'), false);

        // Switching to GM (gm:auth) unconditionally sends fresh state:sync with both whispers
        wsSwitch.ws.send(JSON.stringify({ type: 'gm:auth', token: inst.gmToken }));
        const gmOk = await wsSwitch.nextMessage();
        assert.equal(gmOk.type, 'auth:ok');
        const gmSync = await wsSwitch.nextMessage();
        assert.equal(gmSync.type, 'state:sync');
        const gmText = chatTexts(gmSync.state as { chat: Array<{ text: string }> });
        assert.ok(gmText.includes('ALDRIC_ONE_ONLY_SECRET'));
        assert.ok(gmText.includes('ALDRIC_TWO_ONLY_SECRET'));
      } finally {
        wsSwitch.ws.terminate();
      }
    }
  );
});

test('A2 Confidentiality: failed play:auth/gm:auth downgrading an active WS identity immediately emits scrubbed state:sync', async () => {
  await withServer(
    {
      RPX_GM_TOKEN: 'rpx-ws-downgrade-sync-gm-0123456',
      GEMINI_API_KEY: undefined,
    },
    async ({ inst, baseUrl }) => {
      const lanHeaders = { 'x-forwarded-for': '203.0.113.112' };
      const gmAuthHeaders = {
        ...lanHeaders,
        authorization: `Bearer ${inst.gmToken}`,
        'content-type': 'application/json',
      };

      const karinAuth = (await (
        await fetch(`${baseUrl}/api/v1/play/auth`, {
          method: 'POST',
          headers: { ...lanHeaders, 'content-type': 'application/json' },
          body: JSON.stringify({ characterId: 'char_karin', pin: '' }),
        })
      ).json()) as { token: string };

      await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: gmAuthHeaders,
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'Spielleiter',
          role: 'gm',
          text: 'PUBLIC_DOCK_NOTICE',
        }),
      });
      await fetch(`${baseUrl}/api/v1/actions`, {
        method: 'POST',
        headers: gmAuthHeaders,
        body: JSON.stringify({
          type: 'chat.post',
          speaker: 'Spielleiter',
          role: 'whisper',
          recipientCharacterId: 'char_karin',
          targetRecipient: 'Karin Voss',
          isPrivate: true,
          text: 'KARIN_PRIVATE_SECRET',
        }),
      });

      const chatTexts = (body: { chat?: Array<{ text: string }> }) =>
        (body.chat ?? []).map((m) => m.text).join('\n');

      const wsBase = `ws://127.0.0.1:${inst.port}/ws`;
      const wsClient = await connectWsAndWaitSync(
        `${wsBase}?view=play&playerToken=${encodeURIComponent(karinAuth.token)}`,
        lanHeaders
      );
      try {
        assert.ok(chatTexts(wsClient.initialState).includes('KARIN_PRIVATE_SECRET'));
        assert.ok(chatTexts(wsClient.initialState).includes('PUBLIC_DOCK_NOTICE'));

        // Sending invalid play:auth clears player identity -> MUST emit auth:error AND immediate filtered state:sync
        wsClient.ws.send(JSON.stringify({ type: 'play:auth', token: 'invalid-player-token' }));
        const authErr = await wsClient.nextMessage();
        assert.equal(authErr.type, 'auth:error');
        assert.equal(authErr.code, 'player_auth_invalid');

        const scrubbedSync = await wsClient.nextMessage();
        assert.equal(scrubbedSync.type, 'state:sync');
        const scrubbedText = chatTexts(scrubbedSync.state as { chat: Array<{ text: string }> });
        assert.ok(scrubbedText.includes('PUBLIC_DOCK_NOTICE'));
        assert.equal(scrubbedText.includes('KARIN_PRIVATE_SECRET'), false);

        // Upgrade to GM, then fail gm:auth -> MUST also downgrade & immediately emit filtered state:sync
        wsClient.ws.send(JSON.stringify({ type: 'gm:auth', token: inst.gmToken }));
        assert.equal((await wsClient.nextMessage()).type, 'auth:ok');
        const gmSync = await wsClient.nextMessage();
        assert.equal(gmSync.type, 'state:sync');
        assert.ok(
          chatTexts(gmSync.state as { chat: Array<{ text: string }> }).includes('KARIN_PRIVATE_SECRET')
        );

        wsClient.ws.send(JSON.stringify({ type: 'gm:auth', token: 'wrong-gm-token' }));
        const gmErr = await wsClient.nextMessage();
        assert.equal(gmErr.type, 'auth:error');
        assert.equal(gmErr.code, 'gm_auth_invalid');

        const gmDowngradedSync = await wsClient.nextMessage();
        assert.equal(gmDowngradedSync.type, 'state:sync');
        assert.equal(
          chatTexts(gmDowngradedSync.state as { chat: Array<{ text: string }> }).includes(
            'KARIN_PRIVATE_SECRET'
          ),
          false
        );
      } finally {
        wsClient.ws.terminate();
      }
    }
  );
});

// ============================================================================
// A3: Atomic Writes, Corrupt Recovery, Multi-Campaign & Verified ZIP Bundles
// ============================================================================

test('A3: corrupt session.json recovers from .bak into quarantine without silent seed reset', async () => {
  await withIsolatedEnv({}, (tmpDir) => {
    const initial = loadPersistedState();
    const modified = {
      ...initial,
      version: 9,
      world: { ...initial.world, name: 'Freihafen-Chronik' },
    };
    savePersistedState(modified);

    // Second save creates session.json.bak from version 9
    const v10 = { ...modified, version: 10, world: { ...modified.world, subtitle: 'Akt II' } };
    savePersistedState(v10);

    const campDir = path.join(tmpDir, 'campaigns', 'camp_default');
    const sessionPath = path.join(campDir, 'session.json');
    const bakPath = path.join(campDir, 'session.json.bak');
    assert.equal(fs.existsSync(sessionPath), true);
    assert.equal(fs.existsSync(bakPath), true);

    // Ensure no leftover .tmp files exist
    assert.equal(
      fs.readdirSync(campDir).some((n) => n.includes('.tmp.')),
      false
    );

    // Corrupt primary session.json
    fs.writeFileSync(sessionPath, '{ "broken": true, ', 'utf-8');

    const recovered = loadPersistedState();
    assert.equal(recovered.world.name, 'Freihafen-Chronik');
    assert.ok(recovered.chat.some((m) => m.text.includes('.bak-Sicherung')));

    const backupsDir = path.join(tmpDir, 'backups');
    const quarantineFiles = fs.readdirSync(backupsDir);
    assert.ok(quarantineFiles.some((f) => f.startsWith('corrupt_camp_default_')));
  });
});

test('A3: Multi-campaign creation/switching/deletion and portable ZIP export/import + Zip-Slip rejection', async () => {
  await withIsolatedEnv({}, (tmpDir) => {
    const baseState = loadPersistedState();
    writeWorkspaceFile('quest_notes.md', '# Geheimer Keller\nSchlüssel im Brunnen.');

    // Create cloned campaign and fresh seed campaign
    const cloned = createCampaign({
      name: 'Samstags-Klon',
      mode: 'clone',
      currentState: {
        ...baseState,
        world: { ...baseState.world, name: 'Nebelmark Spezial' },
      },
      activate: true,
    });
    assert.equal(cloned.state.world.name, 'Nebelmark Spezial');
    assert.ok(readWorkspaceFile('quest_notes.md').includes('Brunnen'));

    const fresh = createCampaign({ name: 'Sonntags-Runde', mode: 'seed', activate: true });
    assert.equal(fresh.state.world.name, 'Nebelmark');

    // Cannot delete active campaign; switch first, then delete creates backup ZIP
    assert.throws(() => deleteCampaign(fresh.campaign.id), /aktiv/i);
    switchCampaign(cloned.campaign.id);
    renameCampaign(fresh.campaign.id, 'Archivierte Runde');
    const afterDel = deleteCampaign(fresh.campaign.id);
    assert.equal(afterDel.campaigns.some((c) => c.id === fresh.campaign.id), false);

    // Export active campaign to ZIP and re-import into new isolated campaign
    const exported = exportCampaignZip(cloned.campaign.id);
    assert.ok(exported.fileName.endsWith('.zip'));
    assert.equal(exported.manifest.schema, 'rpx-chronik-bundle-v2');

    const imported = importCampaignZip(exported.buffer, {
      name: 'Importierte Kopie',
      activate: true,
    });
    assert.equal(imported.campaign.name, 'Importierte Kopie');
    assert.equal(imported.state.world.name, 'Nebelmark Spezial');
    assert.ok(readWorkspaceFile('quest_notes.md').includes('Brunnen'));
    assert.equal(listCampaigns().campaigns.length, 3);

    // Negative test 1: Zip-Slip traversal entry must be rejected fail-closed
    const traversalZip = createZipBufferForUnsafeTest('../evil.txt', Buffer.from('pwned'));
    assert.throws(() => extractVerifiedZipBuffer(traversalZip), /Unsicherer ZIP-Pfad/i);
    assert.throws(() => importCampaignZip(traversalZip), /Unsicherer ZIP-Pfad/i);

    // Negative test 2: Tampered SHA-256 checksum inside manifest must be rejected
    const parsedOrig = extractVerifiedZipBuffer(exported.buffer);
    const badManifest = JSON.parse(parsedOrig.get('manifest.json')!.toString('utf-8')) as {
      files: Record<string, string>;
    };
    badManifest.files['session.json'] = '0'.repeat(64);
    const tamperedEntries = [...parsedOrig.entries()].map(([name, data]) =>
      name === 'manifest.json'
        ? { name, data: Buffer.from(JSON.stringify(badManifest), 'utf-8') }
        : { name, data }
    );
    const tamperedZip = createZipBuffer(tamperedEntries);
    assert.throws(() => importCampaignZip(tamperedZip), /Prüfsummenfehler/i);

    // Negative test 3: a damaged state is refused before a campaign folder is written
    const broken = Buffer.from(
      JSON.stringify({ ...JSON.parse(parsedOrig.get('session.json')!.toString('utf-8')), locations: [null] })
    );
    badManifest.files['session.json'] = crypto.createHash('sha256').update(broken).digest('hex');
    const brokenZip = createZipBuffer(
      [...parsedOrig.entries()].map(([name, data]) => ({
        name,
        data:
          name === 'manifest.json'
            ? Buffer.from(JSON.stringify(badManifest), 'utf-8')
            : name === 'session.json'
              ? broken
              : data,
      }))
    );
    const campaignsDir = path.join(tmpDir, 'campaigns');
    const before = fs.readdirSync(campaignsDir);
    assert.throws(() => importCampaignZip(brokenZip));
    assert.deepEqual(fs.readdirSync(campaignsDir), before);
  });
});

function createZipBufferForUnsafeTest(entryName: string, data: Buffer): Buffer {
  // Replace an equal-length placeholder filename in both ZIP headers to test traversal rejection.
  const nameBuf = Buffer.from(entryName, 'utf-8');
  const sameLen = 'x'.repeat(nameBuf.length);
  const validBase = createZipBuffer([{ name: sameLen, data }]);
  const out = Buffer.from(validBase);
  const placeholderBuf = Buffer.from(sameLen, 'utf-8');
  let idx = out.indexOf(placeholderBuf);
  while (idx !== -1) {
    nameBuf.copy(out, idx);
    idx = out.indexOf(placeholderBuf, idx + nameBuf.length);
  }
  return out;
}

// ============================================================================
// A4: Configurable Gemini Models & ASCII-Pure Windows Launcher
// ============================================================================

test('A4: Gemini model names respect defaults + env overrides and START_RPX.bat is pure ASCII', async () => {
  await withIsolatedEnv(
    {
      RPX_GEMINI_MODEL: undefined,
      RPX_GEMINI_IMAGE_MODEL: undefined,
      RPX_GEMINI_TTS_MODEL: undefined,
      RPX_GEMINI_TRANSCRIBE_MODEL: undefined,
    },
    () => {
      const defaults = getGeminiModels();
      assert.equal(defaults.text, 'gemini-4-hydrogen');
      assert.equal(defaults.image, 'gemini-4-hydrogen-image');
      assert.equal(defaults.tts, 'gemini-3.8-flash-lite-tts');
      assert.equal(defaults.transcribe, 'gemini-3.5-transcribe');
    }
  );

  await withIsolatedEnv(
    {
      RPX_GEMINI_MODEL: 'gemini-custom-text',
      RPX_GEMINI_IMAGE_MODEL: 'gemini-custom-image',
      RPX_GEMINI_TTS_MODEL: 'gemini-custom-tts',
      RPX_GEMINI_TRANSCRIBE_MODEL: 'gemini-custom-stt',
    },
    () => {
      const custom = getGeminiModels();
      assert.deepEqual(custom, {
        text: 'gemini-custom-text',
        image: 'gemini-custom-image',
        tts: 'gemini-custom-tts',
        transcribe: 'gemini-custom-stt',
      });
    }
  );

  const batPath = path.resolve(process.cwd(), 'START_RPX.bat');
  const startBatPath = path.resolve(process.cwd(), 'START.bat');
  assert.equal(fs.existsSync(batPath), true);
  assert.equal(fs.existsSync(startBatPath), true);
  for (const p of [batPath, startBatPath]) {
    const raw = fs.readFileSync(p, 'utf-8');
    for (let i = 0; i < raw.length; i++) {
      assert.ok(raw.charCodeAt(i) <= 0x7f, `Non-ASCII byte in ${path.basename(p)} at index ${i}`);
    }
  }
});

// ============================================================================
// A5: Clean Offline Fallback Without GEMINI_API_KEY
// ============================================================================

test('A5: Offline mode without GEMINI_API_KEY returns structured 503 JSON + saves local transcripts cleanly', async () => {
  await withServer(
    {
      GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
      RPX_GM_TOKEN: 'rpx-offline-test-token-123456',
    },
    async ({ baseUrl }) => {
      assert.equal(isAiConfigured(), false);
      assert.equal(getAiStatus().offlineMode, true);

      const statusRes = await fetch(`${baseUrl}/api/v1/ai/status`);
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as {
        available: boolean;
        offlineMode: boolean;
        provider: string;
        hint: string;
      };
      assert.equal(statusJson.available, false);
      assert.equal(statusJson.offlineMode, true);
      assert.equal(statusJson.provider, 'offline');
      assert.ok(statusJson.hint.length > 10);

      // AI endpoints return clean HTTP 503 (never 502) with offlineMode & hint
      const aiCalls: Array<[string, Record<string, unknown>]> = [
        ['/api/v1/ai/turn', { agent: 'gm', instruction: 'Szene fortsetzen' }],
        ['/api/v1/ai/biograph', {}],
        ['/api/v1/ai/widget', { prompt: 'Alchemie-Tafel' }],
        ['/api/v1/ai/tts', { text: 'Hallo Tafelrunde' }],
        ['/api/v1/ai/transcribe', { audioBase64: 'AAAA', mimeType: 'audio/webm' }],
      ];
      for (const [route, payload] of aiCalls) {
        const res = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 503, `Expected 503 offline JSON for ${route}, got ${res.status}`);
        const json = (await res.json()) as {
          ok?: boolean;
          available?: boolean;
          offlineMode?: boolean;
          code?: string;
          hint?: string;
        };
        assert.equal(json.ok, false);
        assert.equal(json.available, false);
        assert.equal(json.offlineMode, true);
        assert.equal(json.code, 'ai_offline_no_key');
        assert.ok(json.hint && json.hint.length > 10);
      }

      // Text /api/v1/ai/listen works offline (200) and persists transcript entry
      const listenRes = await fetch(`${baseUrl}/api/v1/ai/listen`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: 'Wir durchsuchen die alte Schreibstube am Hafen.',
          source: 'manual',
        }),
      });
      assert.equal(listenRes.status, 200);
      const listenJson = (await listenRes.json()) as {
        ok: boolean;
        offlineMode: boolean;
        decision: string;
        entry?: { text: string };
      };
      assert.equal(listenJson.ok, true);
      assert.equal(listenJson.offlineMode, true);
      assert.equal(listenJson.decision, 'silent');
      assert.equal(listenJson.entry?.text, 'Wir durchsuchen die alte Schreibstube am Hafen.');

      const stateAfter = (await (await fetch(`${baseUrl}/api/v1/state`)).json()) as {
        transcript: Array<{ text: string }>;
      };
      assert.ok(
        stateAfter.transcript.some((t) => t.text.includes('Schreibstube am Hafen'))
      );
    }
  );
});

// ============================================================================
// Hardening: foreign origins, malformed input, lost updates, public views
// ============================================================================
function rawRequest(
  port: number,
  method: string,
  route: string,
  headers: Record<string, string> = {},
  body?: string
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: route, headers }, (res) => {
      let text = '';
      res.on('data', (chunk) => (text += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

const JSON_HEADERS = { 'content-type': 'application/json' };

test('Hardening: loopback comfort access does not extend to foreign origins or host names', async () => {
  await withServer({ RPX_GM_TOKEN: 'rpx-hardening-token-123456' }, async ({ inst, baseUrl }) => {
    const own = await rawRequest(inst.port, 'GET', '/api/v1/gm/status');
    assert.equal(JSON.parse(own.text).authorized, true);
    const sameOrigin = await rawRequest(inst.port, 'GET', '/api/v1/gm/status', { origin: baseUrl });
    assert.equal(JSON.parse(sameOrigin.text).authorized, true);

    for (const headers of [
      { host: 'foreign.example' },
      { origin: 'https://foreign.example' },
      { origin: 'null' },
      { 'sec-fetch-site': 'cross-site' },
    ] as Array<Record<string, string>>) {
      const status = await rawRequest(inst.port, 'GET', '/api/v1/gm/status', headers);
      assert.equal(JSON.parse(status.text).authorized, false, JSON.stringify(headers));
      assert.ok(!status.text.includes('rpx-hardening-token'), JSON.stringify(headers));
      const reset = await rawRequest(inst.port, 'POST', '/api/v1/session/reset', headers);
      assert.equal(reset.status, 401, JSON.stringify(headers));
    }

    // The session cookie does not count for foreign origins either; the token does.
    const login = await fetch(`${baseUrl}/api/v1/gm/auth`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ token: 'rpx-hardening-token-123456' }),
    });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const origin = 'https://foreign.example';
    const viaCookie = await rawRequest(inst.port, 'GET', '/api/v1/gm/status', { cookie, origin });
    assert.equal(JSON.parse(viaCookie.text).authorized, false);
    const viaToken = await rawRequest(inst.port, 'GET', '/api/v1/gm/status', {
      origin,
      authorization: 'Bearer rpx-hardening-token-123456',
    });
    assert.equal(JSON.parse(viaToken.text).authorized, true);

    const before = await rawRequest(inst.port, 'GET', '/api/v1/state');
    const { ws, nextMessage } = await connectWsAndWaitSync(`ws://127.0.0.1:${inst.port}/ws`, {
      origin,
    });
    ws.send(
      JSON.stringify({ type: 'action', action: { type: 'world.update', patch: { name: 'Fremd' } } })
    );
    assert.notEqual((await nextMessage()).type, 'state:sync');
    ws.terminate();
    const after = await rawRequest(inst.port, 'GET', '/api/v1/state');
    assert.equal(JSON.parse(after.text).world.name, JSON.parse(before.text).world.name);
  });
});

test('Hardening: malformed cookies and WebSocket frames do not stop the server', async () => {
  await withServer({ RPX_GM_REQUIRE_TOKEN_ON_LOOPBACK: '1' }, async ({ inst }) => {
    const cookie = 'rpx_gm_session=%';
    assert.equal((await rawRequest(inst.port, 'GET', '/api/v1/state', { cookie })).status, 200);
    const { ws } = await connectWsAndWaitSync(`ws://127.0.0.1:${inst.port}/ws`, { cookie });
    ws.terminate();

    const socket = net.connect(inst.port, '127.0.0.1');
    socket.on('error', () => {});
    const closed = new Promise<void>((resolve) => socket.on('close', () => resolve()));
    socket.write(
      [
        'GET /ws HTTP/1.1',
        `Host: 127.0.0.1:${inst.port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${Buffer.alloc(16).toString('base64')}`,
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ].join('\r\n')
    );
    await new Promise<void>((resolve) => socket.once('data', () => resolve()));
    socket.write(Buffer.from([0xff, 0x80, 0, 0, 0, 0]));
    await closed;
    assert.equal((await rawRequest(inst.port, 'GET', '/api/v1/state')).status, 200);
  });
});

test('Hardening: repeated wrong player PINs and GM tokens are locked for a while', async () => {
  await withServer({ RPX_GM_TOKEN: 'rpx-hardening-token-123456' }, async ({ inst }) => {
    const post = (route: string, body: unknown) =>
      rawRequest(inst.port, 'POST', route, JSON_HEADERS, JSON.stringify(body));
    const state = JSON.parse((await rawRequest(inst.port, 'GET', '/api/v1/state')).text);
    const characterId = state.characters[0].id;
    await post(`/api/v1/characters/${characterId}/pin`, { pin: '4711' });

    // A correct login does not use up an attempt
    for (let i = 0; i < 4; i++) {
      assert.equal((await post('/api/v1/play/auth', { characterId, pin: '0000' })).status, 401);
    }
    assert.equal((await post('/api/v1/play/auth', { characterId, pin: '4711' })).status, 200);
    assert.equal((await post('/api/v1/play/auth', { characterId, pin: '0000' })).status, 401);
    assert.equal((await post('/api/v1/play/auth', { characterId, pin: '4711' })).status, 429);
    const padded = await post('/api/v1/play/auth', { characterId: ` ${characterId} `, pin: '4711' });
    assert.equal(padded.status, 429);

    for (let i = 0; i < 5; i++) {
      assert.equal((await post('/api/v1/gm/auth', { token: 'wrong' })).status, 401);
    }
    assert.equal((await post('/api/v1/gm/auth', { token: 'wrong' })).status, 429);
  });
});

test('Hardening: resetting a campaign keeps a restorable ZIP of the previous state', async () => {
  await withServer({}, async ({ inst, tmpDir }) => {
    await rawRequest(
      inst.port,
      'POST',
      '/api/v1/actions',
      JSON_HEADERS,
      JSON.stringify({ type: 'world.update', patch: { name: 'Vor dem Zurücksetzen' } })
    );
    assert.equal((await rawRequest(inst.port, 'POST', '/api/v1/session/reset')).status, 200);
    const backups = path.join(tmpDir, 'backups');
    const zips = fs.readdirSync(backups).filter((name) => name.startsWith('before_reset_'));
    assert.equal(zips.length, 1);
    const restored = importCampaignZip(fs.readFileSync(path.join(backups, zips[0])), {
      activate: false,
    });
    assert.equal(restored.state.world.name, 'Vor dem Zurücksetzen');
  });
});

test('Hardening: AI results are applied to the current state and dropped after a campaign switch', async () => {
  await withServer({ GEMINI_API_KEY: 'test-key-not-real' }, async ({ inst }) => {
    const realFetch = globalThis.fetch;
    let release = () => {};
    let called = () => {};
    globalThis.fetch = (async () => {
      const gate = new Promise<void>((resolve) => (release = resolve));
      called();
      await gate;
      const text = JSON.stringify({ plotTitle: 'KI-Notiz', plotSummary: 'Zusammenfassung' });
      return new Response(
        JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] }),
        { status: 200, headers: JSON_HEADERS }
      );
    }) as unknown as typeof fetch;
    const readState = async () =>
      JSON.parse((await rawRequest(inst.port, 'GET', '/api/v1/state')).text) as {
        world: { name: string };
        plotLog: Array<{ title: string }>;
      };
    try {
      const reached = new Promise<void>((resolve) => (called = resolve));
      const first = rawRequest(inst.port, 'POST', '/api/v1/ai/biograph', JSON_HEADERS, '{}');
      await reached;
      await rawRequest(
        inst.port,
        'POST',
        '/api/v1/actions',
        JSON_HEADERS,
        JSON.stringify({ type: 'world.update', patch: { name: 'Währenddessen geändert' } })
      );
      release();
      assert.equal((await first).status, 200);
      const merged = await readState();
      assert.equal(merged.world.name, 'Währenddessen geändert');
      assert.ok(merged.plotLog.some((p) => p.title === 'KI-Notiz'));

      const reachedAgain = new Promise<void>((resolve) => (called = resolve));
      const second = rawRequest(inst.port, 'POST', '/api/v1/ai/biograph', JSON_HEADERS, '{}');
      await reachedAgain;
      await rawRequest(inst.port, 'POST', '/api/v1/session/reset');
      release();
      assert.equal((await second).status, 409);
      assert.ok(!(await readState()).plotLog.some((p) => p.title === 'KI-Notiz'));
    } finally {
      release();
      globalThis.fetch = realFetch;
    }
  });
});

test('Hardening: public views and the public context carry no GM-only material', async () => {
  await withServer({}, async ({ inst }) => {
    const act = (action: unknown) =>
      rawRequest(inst.port, 'POST', '/api/v1/actions', JSON_HEADERS, JSON.stringify(action));
    await rawRequest(
      inst.port,
      'POST',
      '/api/v1/ai/listen',
      JSON_HEADERS,
      JSON.stringify({ text: 'NUR_SPIELLEITUNG am Tisch gesprochen' })
    );
    await act({ type: 'plot.add', title: 'NUR_SPIELLEITUNG', category: 'scene', summary: 'x' });
    await rawRequest(
      inst.port,
      'POST',
      '/api/v1/characters/char_karin/pin',
      JSON_HEADERS,
      JSON.stringify({ pin: '4711' })
    );

    const gm = await rawRequest(inst.port, 'GET', '/api/v1/state');
    assert.ok(JSON.parse(gm.text).transcript.length > 0);
    assert.ok(JSON.parse(gm.text).agents.systemPrompts.gm.length > 0);

    const lan = { 'x-forwarded-for': '203.0.113.7' };
    for (const route of ['/api/v1/state?view=stage', '/api/v1/state?view=play']) {
      const res = await rawRequest(inst.port, 'GET', route, lan);
      const view = JSON.parse(res.text);
      assert.ok(!res.text.includes('NUR_SPIELLEITUNG'), route);
      assert.equal(view.agents.systemPrompts.gm, '');
      assert.ok(
        view.uniqueItems.every(
          (i: { ownerType: string; ownerId: string }) =>
            i.ownerType === 'character' && i.ownerId !== 'char_karin'
        )
      );
      assert.ok(view.locations.every((l: { triggers: object }) => !Object.keys(l.triggers).length));
      assert.deepEqual(view.widgets, view.stage.mode === 'widget' ? view.widgets : []);
      assert.ok(
        view.characters.every((c: { dossier: { background: string } }) => !c.dossier.background)
      );
    }
    for (const route of ['/api/v1/context', '/llms.txt', '/SKILL.md']) {
      const res = await rawRequest(inst.port, 'GET', route, lan);
      assert.equal(res.status, 200);
      assert.ok(!res.text.includes('NUR_SPIELLEITUNG'), route);
    }
    const own = await rawRequest(inst.port, 'GET', '/api/v1/context');
    assert.ok(own.text.includes('NUR_SPIELLEITUNG'));
  });
});

test('Hardening: companions keep the inventory without a PIN and need the PIN once it is set', async () => {
  await withServer({}, async ({ inst }) => {
    const post = (route: string, body: unknown) =>
      rawRequest(inst.port, 'POST', route, JSON_HEADERS, JSON.stringify(body));
    const itemsOf = async (id: string, headers = {}) => {
      const res = await rawRequest(inst.port, 'GET', '/api/v1/state?view=play', headers);
      return JSON.parse(res.text).uniqueItems.filter((i: { ownerId: string }) => i.ownerId === id);
    };
    const karin = 'char_karin';
    assert.ok((await itemsOf(karin)).length > 0, 'no PIN: anyone at the table may pick her');

    await post(`/api/v1/characters/${karin}/pin`, { pin: '4711' });
    assert.deepEqual(await itemsOf(karin), []);
    const { token } = JSON.parse(
      (await post('/api/v1/play/auth', { characterId: karin, pin: '4711' })).text
    );
    assert.ok((await itemsOf(karin, { 'X-RPX-Player-Token': token })).length > 0);

    const ws = new WebSocket(`ws://127.0.0.1:${inst.port}/ws?view=play&playerToken=${token}`);
    try {
      const lost = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('no auth:error received')), 5000);
        ws.addEventListener('message', (event) => {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'auth:error') {
            clearTimeout(timer);
            resolve(msg.code);
          }
        });
      });
      await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
      await post(`/api/v1/characters/${karin}/pin`, { pin: '0815' });
      assert.equal(await lost, 'player_auth_invalid');
    } finally {
      ws.close();
    }
  });
});

test('Hardening: an imported campaign does not inherit PIN flags of the active one', async () => {
  await withServer({}, async ({ inst }) => {
    const post = (route: string, body: unknown) =>
      rawRequest(inst.port, 'POST', route, JSON_HEADERS, JSON.stringify(body));
    const exported = await fetch(`http://127.0.0.1:${inst.port}/api/v1/campaigns/export`);
    assert.equal(exported.status, 200);
    const zip = Buffer.from(await exported.arrayBuffer());
    const { characters } = JSON.parse((await rawRequest(inst.port, 'GET', '/api/v1/state')).text);
    await post(`/api/v1/characters/${characters[0].id}/pin`, { pin: '4711' });
    const flagged = JSON.parse((await rawRequest(inst.port, 'GET', '/api/v1/state')).text);
    assert.equal(flagged.characters[0].hasPin, true);

    const imported = importCampaignZip(zip, { activate: true });
    assert.ok(imported.state.characters.every((c) => !c.hasPin));
  });
});

test('lanBaseUrls lists reachable IPv4 addresses, home network first', () => {
  const entry = (address: string, internal = false, family: 'IPv4' | 'IPv6' = 'IPv4') =>
    ({ address, internal, family, netmask: '', mac: '', cidr: null, scopeid: 0 }) as os.NetworkInterfaceInfo;
  assert.deepEqual(
    lanBaseUrls(3000, {
      vpn: [entry('203.0.113.5')],
      lo: [entry('127.0.0.1', true)],
      wifi: [entry('fe80::1', false, 'IPv6'), entry('169.254.1.2'), entry('192.168.0.0')],
      office: [entry('10.0.0.0'), entry('172.16.0.0')],
    }),
    ['http://192.168.0.0:3000', 'http://10.0.0.0:3000', 'http://172.16.0.0:3000', 'http://203.0.113.5:3000']
  );
  assert.deepEqual(lanBaseUrls(3000, {}), []);
  assert.match(startupLines({ port: 3000, gmToken: 't' }, ['http://192.168.0.0:3000']).join('\n'), /network: http:\/\/192\.168\.0\.0:3000/);
  assert.match(startupLines({ port: 3000, gmToken: 't' }, []).join('\n'), /no network address found/);
});

test('gm/status offers device addresses to the game master only', async () => {
  await withServer({ RPX_GM_TOKEN: 'rpx-lan-urls-token-0123456789', APP_URL: 'https://rpx.example/' }, async ({ baseUrl }) => {
    const own = (await (await fetch(`${baseUrl}/api/v1/gm/status`)).json()) as { lanUrls?: string[] };
    assert.deepEqual(own.lanUrls, ['https://rpx.example']);
    const other = (await (
      await fetch(`${baseUrl}/api/v1/gm/status`, { headers: { 'x-forwarded-for': '203.0.113.55' } })
    ).json()) as Record<string, unknown>;
    assert.equal('lanUrls' in other, false);
  });
  // Only listens on this computer: a loopback APP_URL must not be offered to other devices.
  await withServer({ RPX_GM_TOKEN: 'rpx-lan-urls-token-0123456789', APP_URL: 'http://localhost:3000' }, async ({ baseUrl }) => {
    const own = (await (await fetch(`${baseUrl}/api/v1/gm/status`)).json()) as { lanUrls?: string[] };
    assert.deepEqual(own.lanUrls, []);
  });
});
