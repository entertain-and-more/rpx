import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchJson } from '../utils/api';
import { audioEngine } from '../utils/audioEngine';
import { t } from '../i18n';

interface ListenApiResponse {
  ok?: boolean;
  skipped?: boolean;
  interjected?: boolean;
  decision?: 'silent' | 'gm' | 'npc' | 'world';
  reason?: string;
  speaker?: string;
  replyText?: string;
  ttsAudioBase64?: string;
  chronistTriggered?: boolean;
  warning?: string;
  error?: string;
}

export function useContinuousListener(options: { ttsVolume: number }) {
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(audioEngine.isSpeaking());
  const [micLevel, setMicLevel] = useState(0);
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const volumeRef = useRef(options.ttsVolume);
  volumeRef.current = options.ttsVolume;

  const activeRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechDetectedRef = useRef(false);
  const silenceStartRef = useRef<number>(0);
  const segmentStartRef = useRef<number>(0);
  const sendingRef = useRef(false);

  useEffect(() => {
    return audioEngine.onSpeakingChange((speaking) => {
      setAiSpeaking(speaking);
    });
  }, []);

  const handleListenResponse = useCallback((data: ListenApiResponse | null, errMsg: string | null) => {
    if (errMsg || !data?.ok) {
      setError(errMsg || data?.error || t('Fehler bei der Auswertung.'));
      return;
    }
    setError(null);
    if (data.skipped) return;

    if (data.interjected && data.speaker) {
      setLastStatus(t('{speaker} mischte sich ein ({reason}).', { speaker: data.speaker, reason: data.reason || t('Rolle passt') }));
    } else if (data.reason) {
      setLastStatus(t('Still zugehört: {reason}', { reason: data.reason }));
    }

    if (data.ttsAudioBase64) {
      audioEngine.playBase64Wav(data.ttsAudioBase64, volumeRef.current);
    }
  }, []);

  const uploadAudioBlob = useCallback(
    async (blob: Blob) => {
      if (blob.size < 1800) return;
      sendingRef.current = true;
      setProcessing(true);
      try {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.readAsDataURL(blob);
        });
        if (!base64) return;
        const res = await fetchJson<ListenApiResponse>('/api/v1/ai/listen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            source: 'mic',
          }),
        });
        handleListenResponse(res.data, res.error);
      } finally {
        sendingRef.current = false;
        setProcessing(false);
      }
    },
    [handleListenResponse]
  );

  const stopListening = useCallback(() => {
    activeRef.current = false;
    setListening(false);
    setMicLevel(0);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Already stopped
      }
    }
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  const startSegmentRecorder = useCallback(
    (stream: MediaStream) => {
      if (!activeRef.current) return;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      speechDetectedRef.current = false;
      silenceStartRef.current = 0;
      segmentStartRef.current = performance.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const hadSpeech = speechDetectedRef.current;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (hadSpeech && !sendingRef.current && !audioEngine.isSpeaking()) {
          void uploadAudioBlob(blob);
        }
        if (activeRef.current && streamRef.current) {
          startSegmentRecorder(streamRef.current);
        }
      };

      recorderRef.current = recorder;
      recorder.start(500);
    },
    [uploadAudioBlob]
  );

  const startListening = useCallback(async () => {
    if (activeRef.current) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      activeRef.current = true;
      setListening(true);
      setLastStatus(t('Dauerzuhörmodus aktiv — Mikrofon wartet auf Sprache am Tisch.'));

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const timeDomain = new Float32Array(analyser.fftSize);
      startSegmentRecorder(stream);

      const monitor = () => {
        if (!activeRef.current) return;
        analyser.getFloatTimeDomainData(timeDomain);
        let sumSq = 0;
        for (let i = 0; i < timeDomain.length; i++) {
          sumSq += timeDomain[i] * timeDomain[i];
        }
        const rms = Math.sqrt(sumSq / timeDomain.length);
        const level = Math.min(100, Math.round(rms * 420));
        setMicLevel(audioEngine.isSpeaking() ? 0 : level);

        const now = performance.now();
        const isSpeakingNow = !audioEngine.isSpeaking() && rms > 0.022;

        if (isSpeakingNow) {
          speechDetectedRef.current = true;
          silenceStartRef.current = 0;
        } else if (speechDetectedRef.current) {
          if (silenceStartRef.current === 0) {
            silenceStartRef.current = now;
          } else if (now - silenceStartRef.current > 1700) {
            // Natural pause after speech -> finalize segment and transcribe
            if (recorderRef.current && recorderRef.current.state === 'recording') {
              recorderRef.current.stop();
            }
          }
        }

        // Prevent overly long continuous monologue segments (~11s)
        if (
          speechDetectedRef.current &&
          now - segmentStartRef.current > 11000 &&
          recorderRef.current &&
          recorderRef.current.state === 'recording'
        ) {
          recorderRef.current.stop();
        }

        // Discard long pure-silence buffers periodically to keep memory flat
        if (
          !speechDetectedRef.current &&
          now - segmentStartRef.current > 8000 &&
          recorderRef.current &&
          recorderRef.current.state === 'recording'
        ) {
          recorderRef.current.stop();
        }

        rafRef.current = requestAnimationFrame(monitor);
      };

      rafRef.current = requestAnimationFrame(monitor);
    } catch {
      stopListening();
      setError(t('Mikrofonzugriff nicht verfügbar. Du kannst Aussagen auch direkt im Live-Transkript eingeben.'));
    }
  }, [startSegmentRecorder, stopListening]);

  const submitManualUtterance = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setProcessing(true);
      setError(null);
      try {
        const res = await fetchJson<ListenApiResponse>('/api/v1/ai/listen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: trimmed,
            source: 'manual',
          }),
        });
        handleListenResponse(res.data, res.error);
      } finally {
        setProcessing(false);
      }
    },
    [handleListenResponse]
  );

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    listening,
    processing,
    aiSpeaking,
    micLevel,
    lastStatus,
    error,
    clearError: () => setError(null),
    startListening,
    stopListening,
    submitManualUtterance,
  };
}
