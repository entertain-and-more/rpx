import { t } from '../i18n';
class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private decodedCache = new Map<string, AudioBuffer>();
  private currentAmbient: {
    id: string;
    isFile: boolean;
    gain?: GainNode;
    htmlAudio?: HTMLAudioElement;
    stop: () => void;
  } | null = null;
  private ambientVolume = 0.55;
  private sfxVolume = 0.8;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getCurrentAmbientId(): string | null {
    return this.currentAmbient?.id ?? null;
  }

  public setAmbientVolume(vol: number) {
    this.ambientVolume = Math.max(0, Math.min(1, vol));
    if (this.currentAmbient) {
      if (this.currentAmbient.gain && this.ctx) {
        const scale = this.currentAmbient.isFile ? 0.85 : 0.35;
        this.currentAmbient.gain.gain.setTargetAtTime(
          Math.max(0.0001, this.ambientVolume * scale),
          this.ctx.currentTime,
          0.15
        );
      } else if (this.currentAmbient.htmlAudio) {
        this.currentAmbient.htmlAudio.volume = Math.max(0, Math.min(1, this.ambientVolume * 0.85));
      }
    }
  }

  public setSfxVolume(vol: number) {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
  }

  public stopAmbient() {
    const ctx = this.ctx;
    if (!this.currentAmbient) return;
    const prev = this.currentAmbient;
    this.currentAmbient = null;
    if (prev.gain && ctx) {
      prev.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
      window.setTimeout(() => prev.stop(), 1100);
    } else {
      prev.stop();
    }
  }

  private fadeOutPreviousAmbient() {
    if (!this.currentAmbient) return;
    const old = this.currentAmbient;
    this.currentAmbient = null;
    if (old.gain && this.ctx) {
      old.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.45);
      window.setTimeout(() => old.stop(), 1300);
    } else {
      old.stop();
    }
  }

  public async crossfadeAmbient(id: string, preset: string = 'hearth', src?: string) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.currentAmbient?.id === id) {
      this.stopAmbient();
      return;
    }

    this.fadeOutPreviousAmbient();

    // Real uploaded audio file loop with Web Audio crossfade (fallback to HTMLAudioElement)
    if (src) {
      try {
        let audioBuffer = this.decodedCache.get(src);
        if (!audioBuffer) {
          const resp = await fetch(src);
          if (!resp.ok) throw new Error(t('Audio konnte nicht geladen werden.'));
          const arr = await resp.arrayBuffer();
          audioBuffer = await ctx.decodeAudioData(arr);
          this.decodedCache.set(src, audioBuffer);
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.loop = true;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          Math.max(0.01, this.ambientVolume * 0.85),
          ctx.currentTime + 1.0
        );

        source.connect(gain);
        gain.connect(ctx.destination);
        source.start();

        this.currentAmbient = {
          id,
          isFile: true,
          gain,
          stop: () => {
            try {
              source.stop();
              source.disconnect();
            } catch {
              // Already stopped
            }
          },
        };
        return;
      } catch {
        // Fallback to native HTML5 Audio element loop
        try {
          const el = new Audio(src);
          el.loop = true;
          el.volume = Math.max(0, Math.min(1, this.ambientVolume * 0.85));
          await el.play();
          this.currentAmbient = {
            id,
            isFile: true,
            htmlAudio: el,
            stop: () => {
              try {
                el.pause();
                el.currentTime = 0;
              } catch {
                // Ignore
              }
            },
          };
          return;
        } catch {
          // Fall through to procedural ambient fallback
        }
      }
    }

    // Procedural Web Audio noise loop fallback when no uploaded file is attached
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.5;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    if (preset === 'storm') {
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.7;
    } else if (preset === 'waves') {
      filter.type = 'lowpass';
      filter.frequency.value = 260;
    } else if (preset === 'forest') {
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 1.2;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 420;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, this.ambientVolume * 0.35),
      ctx.currentTime + 1.1
    );

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    this.currentAmbient = {
      id,
      isFile: false,
      gain,
      stop: () => {
        try {
          source.stop();
          source.disconnect();
        } catch {
          // Already stopped
        }
      },
    };
  }

  public playSfx(preset: string, src?: string) {
    if (src) {
      try {
        const audio = new Audio(src);
        audio.volume = Math.max(0, Math.min(1, this.sfxVolume));
        audio.play().catch(() => {
          // Ignore browser autoplay block
        });
        return;
      } catch {
        // Fallback to procedural SFX
      }
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    if (preset === 'bell') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(512, now + 1.4);
      gain.gain.setValueAtTime(0.28 * this.sfxVolume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 1.55);
      return;
    }

    if (preset === 'door') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.linearRampToValueAtTime(92, now + 0.45);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      gain.gain.setValueAtTime(0.18 * this.sfxVolume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(filter);
      filter.connect(gain);
      osc.start(now);
      osc.stop(now + 0.6);
      return;
    }

    const duration = preset === 'thunder' ? 1.8 : 0.7;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < ch.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.05 * w) / 1.05;
      ch[i] = last * 3.5;
    }
    const srcNode = ctx.createBufferSource();
    srcNode.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(preset === 'thunder' ? 190 : 480, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + duration);
    gain.gain.setValueAtTime(0.45 * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    srcNode.connect(filter);
    filter.connect(gain);
    srcNode.start(now);
  }

  private speaking = false;
  private speechQueue: Array<{ base64: string; volume: number }> = [];
  private speakingListeners = new Set<(speaking: boolean) => void>();

  private setSpeaking(val: boolean) {
    if (this.speaking === val) return;
    this.speaking = val;
    for (const cb of this.speakingListeners) {
      try {
        cb(val);
      } catch {
        // Ignore listener error
      }
    }
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public onSpeakingChange(cb: (speaking: boolean) => void): () => void {
    this.speakingListeners.add(cb);
    return () => {
      this.speakingListeners.delete(cb);
    };
  }

  private pumpSpeechQueue() {
    if (this.speaking) return;
    const next = this.speechQueue.shift();
    if (!next) return;
    this.setSpeaking(true);
    try {
      const audio = new Audio(`data:audio/wav;base64,${next.base64}`);
      audio.volume = Math.max(0, Math.min(1, next.volume));
      const finish = () => {
        this.setSpeaking(false);
        window.setTimeout(() => this.pumpSpeechQueue(), 120);
      };
      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    } catch {
      this.setSpeaking(false);
    }
  }

  public playBase64Wav(base64: string, volume = 0.85) {
    if (!base64) return;
    this.speechQueue.push({ base64, volume });
    this.pumpSpeechQueue();
  }
}

export const audioEngine = new StudioAudioEngine();
