import { useEffect, useState } from 'react';
import { Volume2, VolumeX, ArrowLeft } from 'lucide-react';
import { useSessionSync } from '../hooks/useSessionSync';
import { StageRenderer } from '../components/StageRenderer';
import { audioEngine } from '../utils/audioEngine';
import { t } from '../i18n';

interface StagePageProps {
  onNavigate: (path: string) => void;
}

export function StagePage({ onNavigate }: StagePageProps) {
  const [audioEnabled, setAudioEnabled] = useState(true);
  const { state, dispatch, error } = useSessionSync({
    enableAudioPlayback: audioEnabled,
    view: 'stage',
  });

  useEffect(() => {
    if (!state) return;
    audioEngine.setAmbientVolume(state.agents.ambientVolume);
    audioEngine.setSfxVolume(state.agents.sfxVolume);
    if (!audioEnabled) {
      audioEngine.stopAmbient();
      return;
    }
    const targetId = state.stage.activeAmbientId;
    if (!targetId) {
      audioEngine.stopAmbient();
      return;
    }
    if (audioEngine.getCurrentAmbientId() !== targetId) {
      const amb = state.mediaAlbum.find((m) => m.id === targetId);
      if (amb) {
        audioEngine.crossfadeAmbient(amb.id, amb.synthPreset, amb.src);
      }
    }
  }, [
    audioEnabled,
    state?.stage.activeAmbientId,
    state?.agents.ambientVolume,
    state?.agents.sfxVolume,
    state?.mediaAlbum,
  ]);

  if (!state) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#080a0e] text-sm text-[var(--fg-muted)]">
        {error ? t('Verbindungsfehler: {error}', { error: t(error) }) : t('Synchronisiere Spieler-Bühne...')}
      </div>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080a0e]">
      <StageRenderer
        state={state}
        onSelectLocation={(locId, view) =>
          dispatch({ type: 'location.enter', locationId: locId, targetView: view })
        }
        onLeaveLocation={(locId) => dispatch({ type: 'location.leave', locationId: locId })}
      />

      {/* Unobtrusive bottom-right operator controls (subtle until hovered) */}
      <div className="fixed bottom-4 right-4 z-30 flex items-center gap-2 opacity-30 transition-opacity hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          aria-label={audioEnabled ? t('Bühnen-Audio stumm schalten') : t('Bühnen-Audio aktivieren')}
          onClick={() => {
            const next = !audioEnabled;
            setAudioEnabled(next);
            if (!next) {
              audioEngine.stopAmbient();
            } else if (state.stage.activeAmbientId) {
              const amb = state.mediaAlbum.find((m) => m.id === state.stage.activeAmbientId);
              if (amb) audioEngine.crossfadeAmbient(amb.id, amb.synthPreset, amb.src);
            }
          }}
          className="flex h-9 w-9 items-center justify-center rounded-md border border-white/20 bg-black/75 text-white backdrop-blur-sm hover:border-[var(--accent)]"
        >
          {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex h-9 items-center gap-1.5 rounded-md border border-white/20 bg-black/75 px-3 text-xs font-medium text-white backdrop-blur-sm hover:border-[var(--accent)] whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('Regiepult')}
        </button>
      </div>
    </main>
  );
}
