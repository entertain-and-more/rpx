import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionState, StateAction } from '../shared/types';
import { audioEngine } from '../utils/audioEngine';
import { fetchJson, getGmToken } from '../utils/api';

export function useSessionSync(options?: { enableAudioPlayback?: boolean }) {
  const [state, setState] = useState<SessionState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const enableAudio = options?.enableAudioPlayback ?? false;

  const refreshState = useCallback(async () => {
    const res = await fetchJson<SessionState>('/api/v1/state', undefined, {
      retries: 1,
      retryDelayMs: 600,
    });
    if (res.ok && res.data) {
      setState(res.data);
      setError(null);
    }
    return res.data ?? null;
  }, []);

  useEffect(() => {
    let active = true;
    let stateRetryTimer: number | undefined;

    async function loadInitialState() {
      const res = await fetchJson<SessionState>('/api/v1/state', undefined, {
        retries: 2,
        retryDelayMs: 800,
      });
      if (!active) return;
      if (res.ok && res.data) {
        setState(res.data);
        setError(null);
      } else {
        setError(res.error || 'Verbindungsfehler');
        stateRetryTimer = window.setTimeout(loadInitialState, 2500);
      }
    }

    loadInitialState();

    let reconnectTimer: number | undefined;

    function connectWs() {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const gmToken = getGmToken();
      const wsUrl = gmToken
        ? `${protocol}//${window.location.host}/ws?gmToken=${encodeURIComponent(gmToken)}`
        : `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (active) {
          setConnected(true);
          setError(null);
        }
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type?: string;
            state?: SessionState;
            soundId?: string;
            src?: string;
            synthPreset?: string;
            audioBase64?: string;
            volume?: number;
          };
          if (payload.type === 'state:sync' && payload.state && active) {
            setState(payload.state);
            setError(null);
            if (stateRetryTimer) {
              window.clearTimeout(stateRetryTimer);
              stateRetryTimer = undefined;
            }
          } else if (payload.type === 'sfx:trigger' && payload.soundId && enableAudio) {
            const preset =
              payload.synthPreset || payload.soundId.replace(/^sfx_/, '').replace(/_.*$/, '');
            audioEngine.playSfx(preset, payload.src);
          } else if (payload.type === 'tts:play' && payload.audioBase64 && enableAudio) {
            audioEngine.playBase64Wav(payload.audioBase64, payload.volume ?? 0.85);
          }
        } catch {
          // Ignore invalid JSON
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connectWs, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connectWs();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (stateRetryTimer) window.clearTimeout(stateRetryTimer);
      wsRef.current?.close();
    };
  }, [enableAudio]);

  useEffect(() => {
    if (state?.world.genreTheme) {
      document.documentElement.setAttribute('data-theme', state.world.genreTheme);
    }
  }, [state?.world.genreTheme]);

  const dispatch = useCallback(async (action: StateAction): Promise<SessionState | null> => {
    const res = await fetchJson<{ ok?: boolean; state?: SessionState; error?: string }>(
      '/api/v1/actions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      }
    );
    if (!res.ok) {
      setError(res.error || 'Aktion fehlgeschlagen');
      return null;
    }
    if (res.data?.state) {
      setState(res.data.state);
      setError(null);
      return res.data.state;
    }
    return null;
  }, []);

  const triggerSfx = useCallback(async (soundId: string, preset?: string, src?: string) => {
    audioEngine.playSfx(preset || soundId.replace(/^sfx_/, '').replace(/_.*$/, ''), src);
    try {
      await fetchJson('/api/v1/sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ soundId }),
      });
    } catch {
      // Non-blocking broadcast
    }
  }, []);

  return {
    state,
    connected,
    error,
    clearError: () => setError(null),
    refreshState,
    dispatch,
    triggerSfx,
  };
}
