import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  DoorOpen,
  Download,
  Eye,
  FileText,
  FolderKanban,
  FolderPlus,
  MapPin,
  Move,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { GenreTheme, MapLocation, SessionState, StateAction } from '../../shared/types';
import { createId, subMapImageSrc } from '../../shared/engine';
import {
  arrayBufferToBase64,
  buildGmAuthHeaders,
  fetchJson,
  type CampaignSummary,
  type GmStatusInfo,
} from '../../utils/api';
import { t, msg, locale } from '../../i18n';

/**
 * Maps travel with every state update, so large photos are reduced. The map view crops
 * to 16:9, so other formats get a border instead of losing their edges.
 */
async function prepareMapImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(t('Dieses Bildformat kann der Browser nicht lesen.'));
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1920, Math.max(640, bitmap.width, Math.round((bitmap.height * 16) / 9)));
  canvas.height = Math.round((canvas.width * 9) / 16);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('Das Bild konnte nicht verarbeitet werden.'));
  context.fillStyle = '#090c11';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

interface WorldMapTabProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
  gmStatus?: GmStatusInfo | null;
  onCampaignChanged?: () => Promise<void> | void;
}

const THEMES: Array<{ id: GenreTheme; label: string; desc: string }> = [
  { id: 'studio', label: msg('Studio Neutral'), desc: msg('Klares Regiepult, Graphit & Bernstein') },
  { id: 'fantasy', label: 'Dark Fantasy', desc: msg('Obsidian, Altgold & Serif-Bühne') },
  { id: 'scifi', label: msg('Sci-Fi / Raumschiff'), desc: msg('Nachtblau & Cyan-Telemetrie') },
  { id: 'dystopia', label: msg('Dystopie / Noir'), desc: msg('Beton-Anthrazit & Rost-Karmesin') },
];

export function WorldMapTab({
  state,
  dispatch,
  gmStatus,
  onCampaignChanged,
}: WorldMapTabProps) {
  const [selectedLocId, setSelectedLocId] = useState<string>(
    state.stage.activeLocationId || state.locations[0]?.id || ''
  );
  const [placingPin, setPlacingPin] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocSummary, setNewLocSummary] = useState('');
  const [newParamLabel, setNewParamLabel] = useState('');
  const [newParamValue, setNewParamValue] = useState('');
  const [newGenreTag, setNewGenreTag] = useState('');
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);

  // Multi-Campaign & Portable ZIP State
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>(gmStatus?.campaigns ?? []);
  const [activeCampaignId, setActiveCampaignId] = useState<string>(
    gmStatus?.activeCampaignId ?? ''
  );
  const [newCampaignName, setNewCampaignName] = useState('');
  const [newCampaignMode, setNewCampaignMode] = useState<'seed' | 'clone'>('seed');
  const [campaignBusy, setCampaignBusy] = useState(false);
  const [campaignNotice, setCampaignNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [showTokens, setShowTokens] = useState(true);
  const [draggingToken, setDraggingToken] = useState<{
    charId: string;
    x: number;
    y: number;
  } | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  // Sub maps
  const [viewedMapId, setViewedMapId] = useState<string | undefined>(state.stage.activeMapId);
  const [newMapName, setNewMapName] = useState('');
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const [confirmMapDelete, setConfirmMapDelete] = useState(false);
  const subMaps = state.world.subMaps ?? [];
  const viewedMap = subMaps.find((m) => m.id === viewedMapId);
  /** Anything assigned to an unknown map shows up on the world map instead of vanishing. */
  const isOnViewedMap = (entry: { mapId?: string }) =>
    subMaps.find((m) => m.id === entry.mapId)?.id === viewedMap?.id;

  useEffect(() => {
    if (gmStatus?.campaigns) {
      setCampaigns(gmStatus.campaigns);
      setActiveCampaignId(gmStatus.activeCampaignId);
    } else {
      fetchJson<{ activeCampaignId?: string; campaigns?: CampaignSummary[] }>('/api/v1/campaigns')
        .then((res) => {
          if (res.ok && res.data?.campaigns) {
            setCampaigns(res.data.campaigns);
            setActiveCampaignId(res.data.activeCampaignId ?? '');
          }
        })
        .catch(() => {});
    }
  }, [gmStatus]);

  async function refreshCampaignsList() {
    const res = await fetchJson<{ activeCampaignId?: string; campaigns?: CampaignSummary[] }>(
      '/api/v1/campaigns'
    );
    if (res.ok && res.data?.campaigns) {
      setCampaigns(res.data.campaigns);
      setActiveCampaignId(res.data.activeCampaignId ?? '');
    }
    await onCampaignChanged?.();
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    const name = newCampaignName.trim();
    if (!name) return;
    setCampaignBusy(true);
    setCampaignNotice(null);
    try {
      const res = await fetchJson<{ ok?: boolean; error?: string }>('/api/v1/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mode: newCampaignMode, activate: true }),
      });
      if (!res.ok) throw new Error(res.error || t('Kampagne konnte nicht erstellt werden.'));
      setNewCampaignName('');
      await refreshCampaignsList();
      setCampaignNotice(t('Kampagne „{name}“ erstellt und aktiviert.', { name }));
    } catch (err) {
      setCampaignNotice(err instanceof Error ? err.message : t('Fehler beim Anlegen.'));
    } finally {
      setCampaignBusy(false);
    }
  }

  async function handleSwitchCampaign(id: string) {
    setCampaignBusy(true);
    setCampaignNotice(null);
    try {
      const res = await fetchJson<{ ok?: boolean; error?: string }>(
        `/api/v1/campaigns/${encodeURIComponent(id)}/activate`,
        { method: 'POST' }
      );
      if (!res.ok) throw new Error(res.error || t('Wechsel fehlgeschlagen.'));
      await refreshCampaignsList();
      setCampaignNotice(t('Kampagne erfolgreich gewechselt.'));
    } catch (err) {
      setCampaignNotice(err instanceof Error ? err.message : t('Wechsel fehlgeschlagen.'));
    } finally {
      setCampaignBusy(false);
    }
  }

  async function handleDeleteCampaign(id: string, name: string) {
    setCampaignBusy(true);
    setCampaignNotice(null);
    try {
      const res = await fetchJson<{ ok?: boolean; error?: string }>(
        `/api/v1/campaigns/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error(res.error || t('Löschen fehlgeschlagen.'));
      await refreshCampaignsList();
      setCampaignNotice(t('Kampagne „{name}“ entfernt (ZIP-Sicherung im backups-Ordner abgelegt).', { name }));
    } catch (err) {
      setCampaignNotice(err instanceof Error ? err.message : t('Löschen fehlgeschlagen.'));
    } finally {
      setCampaignBusy(false);
    }
  }

  async function handleExportZip(campaignId?: string) {
    setCampaignBusy(true);
    setCampaignNotice(null);
    try {
      const url = campaignId
        ? `/api/v1/campaigns/export?id=${encodeURIComponent(campaignId)}`
        : '/api/v1/campaigns/export';
      const res = await fetch(url, {
        headers: buildGmAuthHeaders('/api/v1/campaigns/export'),
      });
      if (!res.ok) {
        throw new Error(t('ZIP-Export fehlgeschlagen (HTTP {status}).', { status: res.status }));
      }
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const match = /filename="([^"]+)"/i.exec(cd);
      const fileName = match?.[1] || 'rpx-kampagne.zip';
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objUrl);
      setCampaignNotice(t('Portables Kampagnen-Backup „{file}“ heruntergeladen.', { file: fileName }));
    } catch (err) {
      setCampaignNotice(err instanceof Error ? err.message : t('ZIP-Export fehlgeschlagen.'));
    } finally {
      setCampaignBusy(false);
    }
  }

  async function handleImportZip(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCampaignBusy(true);
    setCampaignNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const zipBase64 = arrayBufferToBase64(buf);
      const res = await fetchJson<{
        ok?: boolean;
        campaign?: { name: string };
        error?: string;
      }>('/api/v1/campaigns/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipBase64, activate: true }),
      });
      if (!res.ok || !res.data?.campaign) {
        throw new Error(res.error || t('ZIP-Import abgelehnt.'));
      }
      await refreshCampaignsList();
      setCampaignNotice(t('Kampagne „{name}“ verifiziert importiert & aktiviert.', { name: res.data.campaign.name }));
    } catch (err) {
      setCampaignNotice(err instanceof Error ? err.message : t('ZIP-Import fehlgeschlagen.'));
    } finally {
      setCampaignBusy(false);
    }
  }

  async function handleResetCampaign() {
    setCampaignBusy(true);
    setCampaignNotice(null);
    try {
      const res = await fetchJson('/api/v1/session/reset', { method: 'POST' });
      if (!res.ok) throw new Error(res.error || t('Zurücksetzen fehlgeschlagen.'));
      setConfirmReset(false);
      await refreshCampaignsList();
      setCampaignNotice(t('Aktuelle Kampagne auf Ausgangszustand (Seed) zurückgesetzt.'));
    } catch (err) {
      setCampaignNotice(err instanceof Error ? err.message : t('Fehler beim Zurücksetzen.'));
    } finally {
      setCampaignBusy(false);
    }
  }

  const selectedLoc = state.locations.find((l) => l.id === selectedLocId) ?? state.locations[0];
  const activeCharacters = state.characters.filter((c) => c.active);

  async function handleAddMap(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMapNotice(null);
    try {
      const map = {
        id: createId('map'),
        name: newMapName.trim() || file.name.replace(/\.[^.]+$/, ''),
        image: await prepareMapImage(file),
      };
      if (!(await dispatch({ type: 'map.save', map }))) {
        throw new Error(t('Die Karte konnte nicht gespeichert werden.'));
      }
      setViewedMapId(map.id);
      setNewMapName('');
    } catch (err) {
      setMapNotice(err instanceof Error ? err.message : t('Die Karte konnte nicht geladen werden.'));
    }
  }

  function computePercentFromClient(clientX: number, clientY: number): { x: number; y: number } | null {
    const el = mapContainerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.max(2, Math.min(98, Math.round(((clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(2, Math.min(98, Math.round(((clientY - rect.top) / rect.height) * 100)));
    return { x, y };
  }

  function handleMapClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!placingPin) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    const loc: MapLocation = {
      id: createId('loc'),
      name: newLocName.trim() || `Neuer Ort (${x}/${y})`,
      kind: 'landmark',
      x: Math.max(4, Math.min(96, x)),
      y: Math.max(4, Math.min(96, y)),
      mapId: viewedMap?.id,
      summary: newLocSummary.trim() || `Neu entdeckter Ort auf der ${viewedMap ? `Karte „${viewedMap.name}“` : 'Weltkarte'}.`,
      exteriorImage: state.locations[0]?.exteriorImage,
      actions: ['Umgebung untersuchen'],
      handouts: [],
      audio: {},
      triggers: {},
      visited: false,
      leftOnce: false,
    };
    dispatch({ type: 'location.add', location: loc });
    setSelectedLocId(loc.id);
    setPlacingPin(false);
    setNewLocName('');
    setNewLocSummary('');
  }

  async function handleSaveSnapshot() {
    setSnapshotBusy(true);
    setSnapshotNotice(null);
    try {
      const res = await fetchJson<{ snapshot?: { worldName: string; storyTitle: string } }>(
        '/api/v1/worlds/snapshot',
        { method: 'POST' }
      );
      if (!res.ok || !res.data?.snapshot) throw new Error(res.error || t('Fehler beim Archivieren'));
      setSnapshotNotice(t('Welt-Archiv „{world} · {story}“ gespeichert.', { world: res.data.snapshot.worldName, story: res.data.snapshot.storyTitle }));
    } catch (err) {
      setSnapshotNotice(err instanceof Error ? err.message : t('Speicherfehler'));
    } finally {
      setSnapshotBusy(false);
    }
  }

  async function handleLoadSnapshot(snapshotId: string) {
    setSnapshotBusy(true);
    try {
      const res = await fetchJson(`/api/v1/worlds/snapshot/${snapshotId}/load`, { method: 'POST' });
      if (!res.ok) throw new Error(res.error || t('Ladefehler'));
      setSnapshotNotice(t('Welt-Archiv erfolgreich wiederhergestellt.'));
    } catch (err) {
      setSnapshotNotice(err instanceof Error ? err.message : t('Ladefehler'));
    } finally {
      setSnapshotBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Interactive Map + Location Inspector */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Interaktive Weltkarte · {name}', { name: state.world.name })}
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {t('Orts-Pin: Klick Außen / Doppelklick Betreten · Figuren-Tokens direkt per Drag-and-Drop ziehen')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTokens((v) => !v)}
                className={`flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  showTokens
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--fg-muted)]'
                }`}
              >
                <Move className="h-3.5 w-3.5" />
                Tokens (
                {
                  activeCharacters.filter(
                    (c) => typeof c.mapX === 'number' && isOnViewedMap(c)
                  ).length
                }
                )
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'stage.showMap', mapId: viewedMap?.id })}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] whitespace-nowrap shrink-0"
              >
                {t('Karte auf Bühne')}
              </button>
              <button
                type="button"
                onClick={() => setPlacingPin((v) => !v)}
                className={`flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  placingPin
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                {placingPin ? t('Auf Karte klicken...') : t('Neuer Ort')}
              </button>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
            {[{ id: undefined, name: msg('Weltkarte') }, ...subMaps].map((m) => (
              <button
                key={m.id ?? 'world'}
                type="button"
                aria-pressed={m.id === viewedMap?.id}
                onClick={() => {
                  setViewedMapId(m.id);
                  setConfirmMapDelete(false);
                }}
                className={`max-w-[180px] truncate rounded border px-2.5 py-1.5 font-medium ${
                  m.id === viewedMap?.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {m.id ? m.name : t(m.name)}
              </button>
            ))}
            <input
              type="text"
              aria-label={t('Name der neuen Unterkarte')}
              value={newMapName}
              onChange={(e) => setNewMapName(e.target.value)}
              placeholder={t('Neue Unterkarte...')}
              className="w-36 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-[var(--fg)]"
            />
            <label className="cursor-pointer rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-medium text-[var(--fg)] focus-within:border-[var(--accent)] hover:border-[var(--accent)]">
              {t('Kartenbild wählen')}
              <input
                type="file"
                accept="image/*"
                aria-label={t('Bild der neuen Unterkarte')}
                className="sr-only"
                onChange={(e) => void handleAddMap(e)}
              />
            </label>
            {viewedMap && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmMapDelete) {
                    setConfirmMapDelete(true);
                    return;
                  }
                  setConfirmMapDelete(false);
                  setViewedMapId(undefined);
                  dispatch({ type: 'map.delete', mapId: viewedMap.id });
                }}
                className="rounded border border-red-500/40 px-2.5 py-1.5 font-medium text-red-400"
              >
                {confirmMapDelete
                  ? t('Wirklich löschen? Orte wandern auf die Weltkarte')
                  : t('Unterkarte löschen')}
              </button>
            )}
            {mapNotice && (
              <span role="status" className="text-red-400">
                {t(mapNotice)}
              </span>
            )}
          </div>

          {placingPin && (
            <div className="mb-3 grid grid-cols-1 gap-2 rounded border border-[var(--accent)] bg-[var(--accent-soft)] p-2.5 sm:grid-cols-2">
              <input
                type="text"
                aria-label={t('Name des neuen Ortes')}
                value={newLocName}
                onChange={(e) => setNewLocName(e.target.value)}
                placeholder={t('Ortsname (z.B. Schmuggler-Bucht)')}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Kurzbeschreibung des neuen Ortes')}
                value={newLocSummary}
                onChange={(e) => setNewLocSummary(e.target.value)}
                placeholder={t('Kurzbeschreibung...')}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
            </div>
          )}

          <div
            ref={mapContainerRef}
            onClick={handleMapClick}
            onPointerMove={(e) => {
              if (!draggingToken) return;
              const pos = computePercentFromClient(e.clientX, e.clientY);
              if (pos) {
                setDraggingToken({ charId: draggingToken.charId, x: pos.x, y: pos.y });
              }
            }}
            onPointerUp={(e) => {
              if (!draggingToken) return;
              const pos = computePercentFromClient(e.clientX, e.clientY) ?? {
                x: draggingToken.x,
                y: draggingToken.y,
              };
              const targetId = draggingToken.charId;
              setDraggingToken(null);
              dispatch({
                type: 'character.moveOnMap',
                characterId: targetId,
                x: pos.x,
                y: pos.y,
              });
            }}
            onPointerLeave={() => {
              if (!draggingToken) return;
              const { charId, x, y } = draggingToken;
              setDraggingToken(null);
              dispatch({ type: 'character.moveOnMap', characterId: charId, x, y });
            }}
            onContextMenu={(e) => {
              if (selectedLoc) {
                e.preventDefault();
                dispatch({ type: 'location.leave', locationId: selectedLoc.id });
              }
            }}
            className={`relative aspect-video w-full overflow-hidden rounded-md border border-[var(--border)] bg-[#090c11] touch-none select-none ${
              placingPin ? 'cursor-crosshair' : draggingToken ? 'cursor-grabbing' : 'cursor-default'
            }`}
          >
            <img
              src={viewedMap ? subMapImageSrc(viewedMap) : state.world.mapImage}
              alt={viewedMap ? t('Karte {name}', { name: viewedMap.name }) : t('Karte von {name}', { name: state.world.name })}
              referrerPolicy="no-referrer"
              draggable={false}
              className="h-full w-full object-cover pointer-events-none"
            />
            {state.locations.filter(isOnViewedMap).map((loc) => {
              const isSelected = loc.id === selectedLoc?.id;
              const isLive = loc.id === state.stage.activeLocationId && state.stage.mode === 'scene';
              return (
                <button
                  key={loc.id}
                  type="button"
                  style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedLocId(loc.id);
                    dispatch({ type: 'location.enter', locationId: loc.id, targetView: 'exterior' });
                  }}
                  onDoubleClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedLocId(loc.id);
                    dispatch({ type: 'location.enter', locationId: loc.id, targetView: 'interior' });
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded border px-2 py-1 text-xs font-medium transition-transform hover:scale-105 ${
                    isLive
                      ? 'border-[var(--accent)] bg-black/90 text-[var(--accent)]'
                      : isSelected
                        ? 'border-white bg-black/85 text-white'
                        : 'border-white/30 bg-black/70 text-white/90'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[140px] truncate whitespace-nowrap">{loc.name}</span>
                </button>
              );
            })}

            {/* Draggable Character Tokens */}
            {showTokens &&
              activeCharacters
                .filter(
                  (c) =>
                    isOnViewedMap(c) &&
                    typeof c.mapX === 'number' &&
                    typeof c.mapY === 'number'
                )
                .map((char) => {
                  const isDragging = draggingToken?.charId === char.id;
                  const x = isDragging ? draggingToken.x : (char.mapX as number);
                  const y = isDragging ? draggingToken.y : (char.mapY as number);
                  return (
                    <div
                      key={char.id}
                      role="button"
                      tabIndex={0}
                      data-testid={`map-token-${char.id}`}
                      aria-label={t('Token {name} verschieben (Position {x}%, {y}%)', { name: char.name, x, y })}
                      title={t('{name} ziehen ({x}%, {y}%)', { name: char.name, x, y })}
                      style={{ left: `${x}%`, top: `${y}%` }}
                      onClick={(ev) => ev.stopPropagation()}
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        ev.preventDefault();
                        (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
                        setDraggingToken({ charId: char.id, x, y });
                      }}
                      onKeyDown={(ev) => {
                        const step = 3;
                        if (ev.key === 'ArrowRight') {
                          ev.preventDefault();
                          dispatch({ type: 'character.moveOnMap', characterId: char.id, x: x + step, y });
                        } else if (ev.key === 'ArrowLeft') {
                          ev.preventDefault();
                          dispatch({ type: 'character.moveOnMap', characterId: char.id, x: x - step, y });
                        } else if (ev.key === 'ArrowUp') {
                          ev.preventDefault();
                          dispatch({ type: 'character.moveOnMap', characterId: char.id, x, y: y - step });
                        } else if (ev.key === 'ArrowDown') {
                          ev.preventDefault();
                          dispatch({ type: 'character.moveOnMap', characterId: char.id, x, y: y + step });
                        }
                      }}
                      className={`group absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center ${
                        isDragging ? 'cursor-grabbing scale-110' : 'cursor-grab hover:scale-105'
                      } transition-transform`}
                    >
                      <div
                        className={`flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 shadow-lg ${
                          char.category === 'pc'
                            ? 'border-[var(--accent)] bg-[var(--surface)]'
                            : 'border-sky-400 bg-[var(--surface)]'
                        }`}
                      >
                        {char.portrait ? (
                          <img
                            src={char.portrait}
                            alt={char.name}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            className="h-full w-full object-cover pointer-events-none"
                          />
                        ) : (
                          <span className="text-[11px] font-bold text-white">
                            {char.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <span className="mt-0.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
                        {char.name.split(' ')[0]}
                        {isDragging ? ` (${x}/${y})` : ''}
                      </span>
                    </div>
                  );
                })}
          </div>

          {/* Token Position Strip (quick place for characters without map coords) */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--fg-muted)]">
            <span>{t('Figuren auf Karte:')}</span>
            {activeCharacters.map((c) => {
              const hasPos =
                isOnViewedMap(c) &&
                typeof c.mapX === 'number' &&
                typeof c.mapY === 'number';
              const anchor = selectedLoc && isOnViewedMap(selectedLoc) ? selectedLoc : undefined;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() =>
                    dispatch({
                      type: 'character.moveOnMap',
                      characterId: c.id,
                      x: anchor?.x ?? 50,
                      y: Math.min(94, (anchor?.y ?? 50) + 4),
                      mapId: viewedMap?.id ?? null,
                    })
                  }
                  className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] text-[var(--fg)] hover:border-[var(--accent)]"
                  title={t('Token zum ausgewählten Ort setzen')}
                >
                  {c.name.split(' ')[0]}:{' '}
                  <span className="font-mono-tabular text-[var(--accent)]">
                    {hasPos ? `${c.mapX}%/${c.mapY}%` : t('Platzieren')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Location Details, Handouts & Trigger Config */}
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-5">
          {selectedLoc ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div>
                  <div className="text-xs text-[var(--fg-muted)]">
                    {t('Ausgewählter Ort · {status}', { status: selectedLoc.visited ? t('Bereits besucht') : t('Unentdeckt') })}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[var(--fg)]">
                    {selectedLoc.name}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({ type: 'location.enter', locationId: selectedLoc.id, targetView: 'exterior' })
                    }
                    className="flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] whitespace-nowrap"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {t('Außen')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({ type: 'location.enter', locationId: selectedLoc.id, targetView: 'interior' })
                    }
                    className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
                  >
                    <DoorOpen className="h-3.5 w-3.5" />
                    {t('Betreten')}
                  </button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[var(--fg-muted)]">{selectedLoc.summary}</p>

              {/* Location Handouts */}
              {selectedLoc.handouts.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-[var(--fg)]">
                    {t('Orts-Handouts & Dateien')}
                  </div>
                  <div className="space-y-1.5">
                    {selectedLoc.handouts.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          <span className="truncate font-medium text-[var(--fg)]">{h.title}</span>
                        </div>
                        {h.widgetId && (
                          <button
                            type="button"
                            onClick={() => dispatch({ type: 'stage.showWidget', widgetId: h.widgetId! })}
                            className="text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
                          >
                            {t('Auf Bühne zeigen')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions at this location */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[var(--fg)]">
                  {t('Mögliche Aktionen')}
                </div>
                <ul className="space-y-1 text-xs text-[var(--fg-muted)]">
                  {selectedLoc.actions.map((act, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2">
                      <span>· {act}</span>
                      <button
                        type="button"
                        onClick={() =>
                          dispatch({
                            type: 'chat.post',
                            speaker: 'Spielleiter',
                            role: 'gm',
                            text: `Orts-Option (${selectedLoc.name}): ${act}`,
                          })
                        }
                        className="text-[11px] text-[var(--accent)] hover:underline whitespace-nowrap"
                      >
                        {t('In Chat')}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* 5 Location Trigger Slots */}
              <div className="border-t border-[var(--border)] pt-3">
                <div className="mb-2 text-xs font-semibold text-[var(--fg)]">
                  {t('Triggereffekte (Sound · Licht · Chat)')}
                </div>
                <div className="space-y-1.5 text-xs">
                  {(
                    [
                      ['firstEnter', msg('Erstes Betreten')],
                      ['everyEnter', msg('Jedes Betreten')],
                      ['firstLeave', msg('Erstes Verlassen')],
                      ['everyLeave', msg('Jedes Verlassen')],
                      ['random', msg('Zufällig')],
                    ] as const
                  ).map(([key, label]) => {
                    const trig = selectedLoc.triggers[key];
                    return (
                      <div
                        key={key}
                        className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-1.5 last:border-b-0"
                      >
                        <span className="w-28 shrink-0 text-[var(--fg-muted)]">{t(label)}</span>
                        <input
                          type="text"
                          aria-label={t('Trigger-Text {label}', { label: t(label) })}
                          value={trig?.chatText ?? ''}
                          placeholder={t('Chat-Ereignis eintragen...')}
                          onChange={(e) =>
                            dispatch({
                              type: 'location.update',
                              locationId: selectedLoc.id,
                              patch: {
                                triggers: {
                                  ...selectedLoc.triggers,
                                  [key]: { ...trig, chatText: e.target.value },
                                },
                              },
                            })
                          }
                          className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--fg-muted)]">{t('Wähle einen Ort auf der Karte.')}</p>
          )}
        </section>
      </div>

      {/* World Settings, Genre-Adaptive Theme & Versioned Archives */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <h3 className="font-display text-base font-semibold text-[var(--fg)]">
              {t('Welt-Parameter & Genre-Theme')}
            </h3>
            <span className="font-mono-tabular text-xs text-[var(--fg-muted)]">
              {t('Spielzeit: {time}', { time: state.world.inGameTime })}
            </span>
          </div>

          {/* Genre-Adaptive Theme Selector */}
          <div>
            <div className="mb-2 text-xs font-medium text-[var(--fg-muted)]">
              {t('Visuelles Theme für Regiepult & Spielerbühne')}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => dispatch({ type: 'world.setTheme', theme: theme.id })}
                  className={`rounded-md border p-2.5 text-left transition-colors ${
                    state.world.genreTheme === theme.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--fg)]">{t(theme.label)}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--fg-muted)]">{t(theme.desc)}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[var(--fg-muted)]">{t('Name der Welt')}</label>
              <input
                type="text"
                value={state.world.name}
                onChange={(e) => dispatch({ type: 'world.update', patch: { name: e.target.value } })}
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--fg-muted)]">{t('Zeit im Spiel')}</label>
              <input
                type="text"
                value={state.world.inGameTime}
                onChange={(e) => dispatch({ type: 'world.update', patch: { inGameTime: e.target.value } })}
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono-tabular text-sm text-[var(--fg)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[var(--fg-muted)]">{t('Entstehungsgeschichte')}</label>
            <textarea
              rows={2}
              value={state.world.originStory}
              onChange={(e) => dispatch({ type: 'world.update', patch: { originStory: e.target.value } })}
              className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs leading-relaxed text-[var(--fg)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[var(--fg-muted)]">{t('Szenario / Handlungsskizze')}</label>
            <textarea
              rows={2}
              value={state.world.scenario}
              onChange={(e) => dispatch({ type: 'world.update', patch: { scenario: e.target.value } })}
              className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs leading-relaxed text-[var(--fg)]"
            />
          </div>

          {/* Custom extensible world parameters */}
          <div className="border-t border-[var(--border)] pt-3">
            <div className="mb-2 text-xs font-semibold text-[var(--fg)]">
              {t('Eigene Welt-Parameter & Genre-Tags')}
            </div>
            <div className="space-y-1.5">
              {state.world.customParameters.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--fg-muted)]">
                    <strong className="text-[var(--fg)]">{p.label}:</strong> {p.value}
                  </span>
                  <button
                    type="button"
                    aria-label={t('Parameter {label} entfernen', { label: p.label })}
                    onClick={() =>
                      dispatch({
                        type: 'world.update',
                        patch: {
                          customParameters: state.world.customParameters.filter((x) => x.id !== p.id),
                        },
                      })
                    }
                    className="text-[var(--fg-subtle)] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={newParamLabel}
                onChange={(e) => setNewParamLabel(e.target.value)}
                placeholder={t('Neues Feld (z.B. Gesetz)')}
                className="w-1/3 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                value={newParamValue}
                onChange={(e) => setNewParamValue(e.target.value)}
                placeholder={t('Wert...')}
                className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--fg)]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newParamLabel.trim()) return;
                  dispatch({
                    type: 'world.update',
                    patch: {
                      customParameters: [
                        ...state.world.customParameters,
                        { id: createId('param'), label: newParamLabel.trim(), value: newParamValue.trim() },
                      ],
                    },
                  });
                  setNewParamLabel('');
                  setNewParamValue('');
                }}
                className="rounded border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
              >
                {t('Hinzufügen')}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--fg-subtle)]">{t('Genre-Impulse:')}</span>
              {state.world.genreTags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                  <span>{tag}</span>
                  <button
                    type="button"
                    aria-label={t('Tag {tag} löschen', { tag })}
                    onClick={() =>
                      dispatch({
                        type: 'world.update',
                        patch: { genreTags: state.world.genreTags.filter((t) => t !== tag) },
                      })
                    }
                    className="text-[var(--fg-subtle)] hover:text-red-400"
                  >
                    ×
                  </button>
                  <span className="text-[var(--fg-subtle)]">·</span>
                </span>
              ))}
              <input
                type="text"
                value={newGenreTag}
                onChange={(e) => setNewGenreTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newGenreTag.trim()) {
                    e.preventDefault();
                    dispatch({
                      type: 'world.update',
                      patch: { genreTags: [...state.world.genreTags, newGenreTag.trim()] },
                    });
                    setNewGenreTag('');
                  }
                }}
                placeholder="+ Genre"
                className="w-24 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-xs text-[var(--fg)]"
              />
            </div>
          </div>
        </section>

        {/* Versioned World Snapshots (Weltdesigner Archivar) */}
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-[var(--accent)]" />
              <h3 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Versionierte Welt-Archive')}
              </h3>
            </div>
            <button
              type="button"
              disabled={snapshotBusy}
              onClick={handleSaveSnapshot}
              className="flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              {snapshotBusy ? t('Archiviere...') : t('Welt-Archiv speichern')}
            </button>
          </div>
          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            {t('Sichert alle Orte, Völker, Regeln und Unikat-Items sauber getrennt vom aktuellen Story-Verlauf — so kannst du jederzeit frühere Weltstände laden oder neue Kampagnen in derselben Welt starten.')}
          </p>
          {snapshotNotice && (
            <div className="rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--fg)]">
              {t(snapshotNotice)}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {state.snapshots.length === 0 ? (
              <div className="rounded border border-dashed border-[var(--border-strong)] p-4 text-center text-xs text-[var(--fg-muted)]">
                {t('Noch kein Welt-Snapshot archiviert. Klicke oben auf „Welt-Archiv speichern“.')}
              </div>
            ) : (
              state.snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--fg)]">
                      {snap.worldName} — {snap.storyTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLoadSnapshot(snap.id)}
                      className="flex items-center gap-1 text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t('Laden')}
                    </button>
                  </div>
                  <div className="mt-1 font-mono-tabular text-[11px] text-[var(--fg-subtle)]">
                    {new Date(snap.savedAt).toLocaleString(locale())}
                  </div>
                  <p className="mt-1.5 line-clamp-3 text-[var(--fg-muted)]">{snap.summary}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Multi-Campaign Management & Portable ZIP Export/Import (A3) */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[var(--fg)]">
              <FolderKanban className="h-4 w-4 text-[var(--accent)]" />
              {t('Kampagnen-Verwaltung & Portables ZIP-Backup')}
            </h3>
            <p className="text-xs text-[var(--fg-muted)]">
              {t('Verwalte mehrere getrennte Kampagnen inkl. eigener Spieler-PINs, Workspace-Dateien und Welt-Archiven. Exports sind SHA-256-verifiziert.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={campaignBusy}
              onClick={() => handleExportZip()}
              className="flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
              {t('ZIP exportieren')}
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]">
              <Upload className="h-3.5 w-3.5" />
              {t('ZIP importieren')}
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={campaignBusy}
                onChange={handleImportZip}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {campaignNotice && (
          <div className="rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--fg)]">
            {t(campaignNotice)}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Existing Campaigns */}
          <div className="space-y-2 lg:col-span-7">
            {campaigns.map((camp) => {
              const isCurrent = camp.id === activeCampaignId;
              return (
                <div
                  key={camp.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2.5 text-xs ${
                    isCurrent
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--fg)] truncate">{camp.name}</span>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                          <Check className="h-2.5 w-2.5" />
                          {t('Aktiv')}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-[11px] text-[var(--fg-muted)]">
                      {t('{world} · aktualisiert {date}', { world: camp.worldName || t('Eigene Welt'), date: new Date(camp.updatedAt).toLocaleString(locale()) })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        disabled={campaignBusy}
                        onClick={() => handleSwitchCampaign(camp.id)}
                        className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                      >
                        {t('Laden')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={campaignBusy}
                      onClick={() => handleExportZip(camp.id)}
                      className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    >
                      ZIP
                    </button>
                    {!isCurrent && campaigns.length > 1 && (
                      <button
                        type="button"
                        disabled={campaignBusy}
                        aria-label={t('Kampagne {name} löschen', { name: camp.name })}
                        onClick={() => handleDeleteCampaign(camp.id, camp.name)}
                        className="rounded p-1 text-[var(--fg-subtle)] hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* New Campaign & Reset Controls */}
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleCreateCampaign}
              className="space-y-2.5 rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <FolderPlus className="h-3.5 w-3.5 text-[var(--accent)]" />
                {t('Neue Kampagne anlegen')}
              </div>
              <input
                type="text"
                value={newCampaignName}
                onChange={(e) => setNewCampaignName(e.target.value)}
                placeholder={t('Name (z.B. Freitag-Gruppe · Kapitel 2)')}
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <div className="flex items-center gap-2">
                <select
                  aria-label={t('Kampagnen-Vorlage')}
                  value={newCampaignMode}
                  onChange={(e) => setNewCampaignMode(e.target.value as 'seed' | 'clone')}
                  className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--fg)]"
                >
                  <option value="seed">{t('Frische Seed-Welt (Nebelmark)')}</option>
                  <option value="clone">{t('Aktuelle Kampagne klonen')}</option>
                </select>
                <button
                  type="submit"
                  disabled={campaignBusy || !newCampaignName.trim()}
                  className="rounded bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {t('Anlegen')}
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
              <span className="text-[var(--fg-muted)]">{t('Aktive Kampagne zurücksetzen?')}</span>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="rounded border border-[var(--border-strong)] px-2.5 py-1 text-xs text-[var(--fg-muted)] hover:border-red-400 hover:text-red-300"
                >
                  {t('Auf Seed zurücksetzen')}
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={campaignBusy}
                    onClick={handleResetCampaign}
                    className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    {t('Wirklich zurücksetzen')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--fg-muted)]"
                  >
                    {t('Abbrechen')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
