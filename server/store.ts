import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SessionState, WorldSnapshotMeta } from '../src/shared/types.ts';
import { createSeedState } from '../src/shared/seed.ts';
import { createId, repairSubMaps } from '../src/shared/engine.ts';
import {
  clearAllCharacterPins,
  getPinProtectedCharacterIds,
  setPinStoreDir,
} from './auth.ts';
import { atomicWriteFileSync, getDataRoot, resolveSafePath } from './fsUtils.ts';
import { createZipBuffer, extractVerifiedZipBuffer, isSafeZipEntryName } from './zipBundle.ts';

export { resolveSafePath };

export interface CampaignMeta {
  id: string;
  name: string;
  worldName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignRegistry {
  activeCampaignId: string;
  campaigns: CampaignMeta[];
}

export interface CampaignBundleManifest {
  schema: 'rpx-chronik-bundle-v2';
  version: 2;
  exportedAt: string;
  campaign: CampaignMeta;
  files: Record<string, string>;
}

const ALLOWED_AUDIO_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a',
  'audio/aac': '.m4a',
};

const EXT_TO_AUDIO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
};

const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

function getBackupsDir(): string {
  return path.join(getDataRoot(), 'backups');
}

function getCampaignsRoot(): string {
  return path.join(getDataRoot(), 'campaigns');
}

function getRegistryPath(): string {
  return path.join(getDataRoot(), 'campaigns.json');
}

function getCampaignDir(campaignId: string): string {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(campaignId)) {
    throw new Error('Ungültige Kampagnen-ID.');
  }
  return resolveSafePath(getCampaignsRoot(), campaignId);
}

function ensureCampaignSubdirs(campaignDir: string): {
  campaignDir: string;
  worldsDir: string;
  workspaceDir: string;
  audioUploadsDir: string;
  sessionFile: string;
  backupSessionFile: string;
} {
  const worldsDir = path.join(campaignDir, 'worlds');
  const workspaceDir = path.join(campaignDir, 'workspace');
  const audioUploadsDir = path.join(campaignDir, 'uploads', 'audio');
  fs.mkdirSync(campaignDir, { recursive: true });
  fs.mkdirSync(worldsDir, { recursive: true });
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(audioUploadsDir, { recursive: true });
  fs.mkdirSync(getBackupsDir(), { recursive: true });
  return {
    campaignDir,
    worldsDir,
    workspaceDir,
    audioUploadsDir,
    sessionFile: path.join(campaignDir, 'session.json'),
    backupSessionFile: path.join(campaignDir, 'session.json.bak'),
  };
}

function moveIfExists(src: string, dest: string): void {
  if (!fs.existsSync(src) || fs.existsSync(dest)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(src, dest);
}

function migrateLegacyRootLayout(defaultCampaignDir: string): void {
  const dataRoot = getDataRoot();
  const legacySession = path.join(dataRoot, 'session.json');
  const targetSession = path.join(defaultCampaignDir, 'session.json');
  if (fs.existsSync(legacySession) && !fs.existsSync(targetSession)) {
    moveIfExists(legacySession, targetSession);
    moveIfExists(path.join(dataRoot, 'session.json.bak'), path.join(defaultCampaignDir, 'session.json.bak'));
    moveIfExists(path.join(dataRoot, 'player_pins.json'), path.join(defaultCampaignDir, 'player_pins.json'));
    for (const rel of ['worlds', 'workspace', path.join('uploads', 'audio')]) {
      const legacyDir = path.join(dataRoot, rel);
      const targetDir = path.join(defaultCampaignDir, rel);
      if (fs.existsSync(legacyDir) && fs.statSync(legacyDir).isDirectory()) {
        for (const entry of fs.readdirSync(legacyDir, { withFileTypes: true })) {
          if (entry.isFile()) {
            moveIfExists(path.join(legacyDir, entry.name), path.join(targetDir, entry.name));
          }
        }
      }
    }
  }
}

function readRegistry(): CampaignRegistry {
  const dataRoot = getDataRoot();
  fs.mkdirSync(dataRoot, { recursive: true });
  fs.mkdirSync(getCampaignsRoot(), { recursive: true });
  fs.mkdirSync(getBackupsDir(), { recursive: true });

  const regPath = getRegistryPath();
  if (fs.existsSync(regPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(regPath, 'utf-8')) as CampaignRegistry;
      if (
        parsed &&
        typeof parsed.activeCampaignId === 'string' &&
        Array.isArray(parsed.campaigns) &&
        parsed.campaigns.length > 0 &&
        parsed.campaigns.some((c) => c.id === parsed.activeCampaignId)
      ) {
        const activeDir = getCampaignDir(parsed.activeCampaignId);
        ensureCampaignSubdirs(activeDir);
        setPinStoreDir(activeDir);
        return parsed;
      }
    } catch {
      // Rebuild registry cleanly below if damaged
    }
  }

  const now = new Date().toISOString();
  const defaultId = 'camp_default';
  const defaultDir = getCampaignDir(defaultId);
  ensureCampaignSubdirs(defaultDir);
  migrateLegacyRootLayout(defaultDir);

  let worldName = 'Nebelmark';
  const defaultSession = path.join(defaultDir, 'session.json');
  if (fs.existsSync(defaultSession)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(defaultSession, 'utf-8')) as Partial<SessionState>;
      if (parsed?.world?.name) worldName = parsed.world.name;
    } catch {
      // Keep default worldName
    }
  }

  const initial: CampaignRegistry = {
    activeCampaignId: defaultId,
    campaigns: [
      {
        id: defaultId,
        name: `${worldName}-Chronik`,
        worldName,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
  atomicWriteFileSync(regPath, JSON.stringify(initial, null, 2));
  setPinStoreDir(defaultDir);
  return initial;
}

function writeRegistry(registry: CampaignRegistry): void {
  atomicWriteFileSync(getRegistryPath(), JSON.stringify(registry, null, 2));
}

function getActivePaths() {
  const registry = readRegistry();
  const campaignDir = getCampaignDir(registry.activeCampaignId);
  const paths = ensureCampaignSubdirs(campaignDir);
  setPinStoreDir(campaignDir);
  return { registry, ...paths };
}

function isValidSessionState(parsed: unknown): parsed is SessionState {
  if (!parsed || typeof parsed !== 'object') return false;
  const candidate = parsed as Partial<SessionState>;
  return Boolean(
    candidate.world &&
      typeof candidate.world.name === 'string' &&
      Array.isArray(candidate.locations) &&
      Array.isArray(candidate.characters)
  );
}

function hydrateSessionState(parsed: SessionState): SessionState {
  const defaults = createSeedState();
  const hydrated: SessionState = {
    ...defaults,
    ...parsed,
    transcript: Array.isArray(parsed.transcript) ? parsed.transcript : [],
    agents: {
      ...defaults.agents,
      ...(parsed.agents ?? {}),
      systemPrompts: {
        ...defaults.agents.systemPrompts,
        ...(parsed.agents?.systemPrompts ?? {}),
      },
    },
  };
  return attachPinFlags(repairSubMaps(hydrated));
}

export function attachPinFlags(state: SessionState): SessionState {
  const pinIds = getPinProtectedCharacterIds();
  return {
    ...state,
    characters: state.characters.map((c) => ({
      ...c,
      hasPin: pinIds.has(c.id),
    })),
  };
}

function quarantineCorruptFile(corruptPath: string, campaignId: string): string | null {
  try {
    if (!fs.existsSync(corruptPath)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = path.join(getBackupsDir(), `corrupt_${campaignId}_${stamp}.json`);
    fs.copyFileSync(corruptPath, dest);
    return dest;
  } catch {
    return null;
  }
}

export function loadPersistedState(): SessionState {
  const { registry, sessionFile, backupSessionFile, workspaceDir } = getActivePaths();
  const activeId = registry.activeCampaignId;

  if (fs.existsSync(sessionFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(sessionFile, 'utf-8'));
      if (isValidSessionState(parsed)) {
        seedWorkspaceFilesInDir(workspaceDir, parsed);
        return hydrateSessionState(parsed);
      }
      throw new Error('Ungültige session.json Struktur.');
    } catch {
      quarantineCorruptFile(sessionFile, activeId);
      if (fs.existsSync(backupSessionFile)) {
        try {
          const backupParsed = JSON.parse(fs.readFileSync(backupSessionFile, 'utf-8'));
          if (isValidSessionState(backupParsed)) {
            const recovered = hydrateSessionState({
              ...backupParsed,
              version: (backupParsed.version ?? 1) + 1,
              chat: [
                ...(Array.isArray(backupParsed.chat) ? backupParsed.chat : []),
                {
                  id: createId('msg'),
                  speaker: 'System',
                  role: 'system',
                  text: 'Hinweis: Beschädigte session.json wurde automatisch aus der letzten .bak-Sicherung wiederhergestellt.',
                  timestamp: new Date().toISOString(),
                },
              ],
            });
            atomicWriteFileSync(sessionFile, JSON.stringify(recovered, null, 2));
            seedWorkspaceFilesInDir(workspaceDir, recovered);
            return recovered;
          }
        } catch {
          // Fall through to fresh seed only if backup is also unreadable
        }
      }
    }
  } else if (fs.existsSync(backupSessionFile)) {
    try {
      const backupParsed = JSON.parse(fs.readFileSync(backupSessionFile, 'utf-8'));
      if (isValidSessionState(backupParsed)) {
        const recovered = hydrateSessionState(backupParsed);
        atomicWriteFileSync(sessionFile, JSON.stringify(recovered, null, 2));
        seedWorkspaceFilesInDir(workspaceDir, recovered);
        return recovered;
      }
    } catch {
      // Fall through to seed
    }
  }

  const seed = attachPinFlags(createSeedState());
  savePersistedState(seed);
  seedWorkspaceFilesInDir(workspaceDir, seed);
  return seed;
}

export function savePersistedState(state: SessionState): void {
  const { registry, sessionFile, backupSessionFile } = getActivePaths();

  if (fs.existsSync(sessionFile)) {
    try {
      const prevRaw = fs.readFileSync(sessionFile, 'utf-8');
      const prevParsed = JSON.parse(prevRaw);
      if (isValidSessionState(prevParsed)) {
        atomicWriteFileSync(backupSessionFile, prevRaw);
      }
    } catch {
      // Do not overwrite good backup with invalid previous session.json
    }
  }

  atomicWriteFileSync(sessionFile, JSON.stringify(state, null, 2));

  const now = new Date().toISOString();
  const idx = registry.campaigns.findIndex((c) => c.id === registry.activeCampaignId);
  if (idx >= 0) {
    registry.campaigns[idx] = {
      ...registry.campaigns[idx],
      worldName: state.world.name,
      updatedAt: now,
    };
    writeRegistry(registry);
  }
}

export function resetToSeedState(): SessionState {
  const { registry, sessionFile, workspaceDir } = getActivePaths();
  if (fs.existsSync(sessionFile)) {
    // session.json.bak is overwritten by the next save, so keep a lasting copy.
    // A failing backup aborts the reset instead of losing the campaign.
    writeSafetyZip('before_reset', registry.activeCampaignId);
  }
  clearAllCharacterPins();
  const seed = createSeedState();
  savePersistedState(seed);
  seedWorkspaceFilesInDir(workspaceDir, seed);
  return seed;
}

// ============================================================================
// Multi-Campaign Management & Portable ZIP Backup (RPX v2 A3)
// ============================================================================

export function listCampaigns(): CampaignRegistry {
  return readRegistry();
}

export function createCampaign(params: {
  name: string;
  mode?: 'seed' | 'clone';
  currentState?: SessionState;
  activate?: boolean;
}): { campaign: CampaignMeta; state: SessionState; registry: CampaignRegistry } {
  const registry = readRegistry();
  const cleanName = params.name.trim().slice(0, 80) || 'Neue Kampagne';
  const mode = params.mode === 'clone' ? 'clone' : 'seed';
  const activate = params.activate !== false;

  const newId = `camp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const newDir = getCampaignDir(newId);
  const newPaths = ensureCampaignSubdirs(newDir);

  let nextState: SessionState;
  if (mode === 'clone') {
    const sourcePaths = getActivePaths();
    const baseState = params.currentState ?? loadPersistedState();
    nextState = {
      ...structuredClone(baseState),
      sessionId: `${slugify(cleanName)}-${crypto.randomBytes(2).toString('hex')}`,
      version: 1,
      lastUpdated: new Date().toISOString(),
    };
    copyDirFiles(sourcePaths.worldsDir, newPaths.worldsDir);
    copyDirFiles(sourcePaths.workspaceDir, newPaths.workspaceDir);
    copyDirFiles(sourcePaths.audioUploadsDir, newPaths.audioUploadsDir);
  } else {
    nextState = createSeedState();
    nextState.sessionId = `${slugify(cleanName)}-${crypto.randomBytes(2).toString('hex')}`;
    seedWorkspaceFilesInDir(newPaths.workspaceDir, nextState);
  }

  atomicWriteFileSync(newPaths.sessionFile, JSON.stringify(nextState, null, 2));
  atomicWriteFileSync(newPaths.backupSessionFile, JSON.stringify(nextState, null, 2));

  const now = new Date().toISOString();
  const meta: CampaignMeta = {
    id: newId,
    name: cleanName,
    worldName: nextState.world.name,
    createdAt: now,
    updatedAt: now,
  };
  registry.campaigns.push(meta);
  if (activate) {
    registry.activeCampaignId = newId;
    setPinStoreDir(newDir);
  }
  writeRegistry(registry);

  return {
    campaign: meta,
    state: attachPinFlags(nextState),
    registry,
  };
}

export function switchCampaign(campaignId: string): {
  campaign: CampaignMeta;
  state: SessionState;
  registry: CampaignRegistry;
} {
  const registry = readRegistry();
  const target = registry.campaigns.find((c) => c.id === campaignId);
  if (!target) {
    throw new Error('Kampagne nicht gefunden.');
  }
  registry.activeCampaignId = target.id;
  writeRegistry(registry);
  const campaignDir = getCampaignDir(target.id);
  ensureCampaignSubdirs(campaignDir);
  setPinStoreDir(campaignDir);
  const state = loadPersistedState();
  return { campaign: target, state, registry };
}

export function renameCampaign(campaignId: string, newName: string): CampaignRegistry {
  const registry = readRegistry();
  const target = registry.campaigns.find((c) => c.id === campaignId);
  if (!target) {
    throw new Error('Kampagne nicht gefunden.');
  }
  const clean = newName.trim().slice(0, 80);
  if (!clean) {
    throw new Error('Kampagnenname darf nicht leer sein.');
  }
  target.name = clean;
  target.updatedAt = new Date().toISOString();
  writeRegistry(registry);
  return registry;
}

export function deleteCampaign(campaignId: string): CampaignRegistry {
  const registry = readRegistry();
  if (registry.campaigns.length <= 1) {
    throw new Error('Die letzte verbleibende Kampagne kann nicht gelöscht werden.');
  }
  if (registry.activeCampaignId === campaignId) {
    throw new Error('Die aktuell aktive Kampagne kann nicht gelöscht werden. Bitte zuerst wechseln.');
  }
  const idx = registry.campaigns.findIndex((c) => c.id === campaignId);
  if (idx < 0) {
    throw new Error('Kampagne nicht gefunden.');
  }

  writeSafetyZip('archived', campaignId);

  const dir = getCampaignDir(campaignId);
  fs.rmSync(dir, { recursive: true, force: true });
  registry.campaigns.splice(idx, 1);
  writeRegistry(registry);
  return registry;
}

function writeSafetyZip(prefix: string, campaignId: string): void {
  const exported = exportCampaignZip(campaignId);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  atomicWriteFileSync(
    path.join(getBackupsDir(), `${prefix}_${campaignId}_${stamp}.zip`),
    exported.buffer
  );
}

function collectFilesForZip(baseDir: string, prefix: string): Array<{ name: string; data: Buffer }> {
  if (!fs.existsSync(baseDir)) return [];
  const results: Array<{ name: string; data: Buffer }> = [];
  for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const rel = `${prefix}/${entry.name}`;
    if (!isSafeZipEntryName(rel)) continue;
    results.push({
      name: rel,
      data: fs.readFileSync(path.join(baseDir, entry.name)),
    });
  }
  return results;
}

function copyDirFiles(srcDir: string, dstDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      fs.copyFileSync(path.join(srcDir, entry.name), path.join(dstDir, entry.name));
    }
  }
}

export function exportCampaignZip(campaignId?: string): {
  fileName: string;
  buffer: Buffer;
  manifest: CampaignBundleManifest;
} {
  const registry = readRegistry();
  const targetId = campaignId?.trim() || registry.activeCampaignId;
  const meta = registry.campaigns.find((c) => c.id === targetId);
  if (!meta) {
    throw new Error('Kampagne für Export nicht gefunden.');
  }
  const paths = ensureCampaignSubdirs(getCampaignDir(meta.id));
  if (!fs.existsSync(paths.sessionFile)) {
    throw new Error('Keine gespeicherte Session-Datei für Export vorhanden.');
  }

  const rawEntries: Array<{ name: string; data: Buffer }> = [
    { name: 'session.json', data: fs.readFileSync(paths.sessionFile) },
    ...collectFilesForZip(paths.worldsDir, 'worlds'),
    ...collectFilesForZip(paths.workspaceDir, 'workspace'),
    ...collectFilesForZip(paths.audioUploadsDir, 'uploads/audio'),
  ];

  const filesMap: Record<string, string> = {};
  for (const item of rawEntries) {
    filesMap[item.name] = crypto.createHash('sha256').update(item.data).digest('hex');
  }

  const manifest: CampaignBundleManifest = {
    schema: 'rpx-chronik-bundle-v2',
    version: 2,
    exportedAt: new Date().toISOString(),
    campaign: meta,
    files: filesMap,
  };
  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8');
  const buffer = createZipBuffer([{ name: 'manifest.json', data: manifestBuf }, ...rawEntries]);

  const dateStamp = manifest.exportedAt.slice(0, 10);
  const fileName = `rpx-v2-${slugify(meta.name)}-${dateStamp}.zip`;
  return { fileName, buffer, manifest };
}

export function importCampaignZip(
  zipBuffer: Buffer,
  options?: { name?: string; activate?: boolean }
): { campaign: CampaignMeta; state: SessionState; registry: CampaignRegistry } {
  const entries = extractVerifiedZipBuffer(zipBuffer);
  const manifestBuf = entries.get('manifest.json');
  if (!manifestBuf) {
    throw new Error('ZIP-Backup enthält keine manifest.json.');
  }

  let manifest: CampaignBundleManifest;
  try {
    manifest = JSON.parse(manifestBuf.toString('utf-8')) as CampaignBundleManifest;
  } catch {
    throw new Error('manifest.json im ZIP-Backup ist ungültig.');
  }
  if (
    manifest.schema !== 'rpx-chronik-bundle-v2' ||
    !manifest.files ||
    typeof manifest.files !== 'object'
  ) {
    throw new Error('Nicht unterstütztes ZIP-Backup-Schema (erwartet rpx-chronik-bundle-v2).');
  }

  // Strict fail-closed verification: all manifest files must exist, hashes must match,
  // and no unexpected extra files may exist outside manifest + manifest.json.
  const declaredNames = new Set(Object.keys(manifest.files));
  if (!declaredNames.has('session.json')) {
    throw new Error('ZIP-Backup enthält keine session.json.');
  }
  for (const name of entries.keys()) {
    if (name === 'manifest.json') continue;
    if (!declaredNames.has(name)) {
      throw new Error(`Unerwartete Datei im ZIP-Backup: ${name}`);
    }
  }
  for (const [relName, expectedSha] of Object.entries(manifest.files)) {
    const fileBuf = entries.get(relName);
    if (!fileBuf) {
      throw new Error(`Fehlende Datei im ZIP-Backup: ${relName}`);
    }
    const actualSha = crypto.createHash('sha256').update(fileBuf).digest('hex');
    if (actualSha !== expectedSha) {
      throw new Error(`Prüfsummenfehler im ZIP-Backup für ${relName}.`);
    }
  }

  const sessionBuf = entries.get('session.json')!;
  let parsedSession: unknown;
  try {
    parsedSession = JSON.parse(sessionBuf.toString('utf-8'));
  } catch {
    throw new Error('session.json im ZIP-Backup ist beschädigt.');
  }
  if (!isValidSessionState(parsedSession)) {
    throw new Error('session.json im ZIP-Backup hat eine ungültige Struktur.');
  }
  const hydrated = hydrateSessionState(parsedSession); // fails before anything is written

  const newId = `camp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const campaignDir = getCampaignDir(newId);
  const paths = ensureCampaignSubdirs(campaignDir);

  for (const [relName, buf] of entries.entries()) {
    if (relName === 'manifest.json') continue;
    if (
      relName === 'session.json' ||
      relName.startsWith('worlds/') ||
      relName.startsWith('workspace/') ||
      relName.startsWith('uploads/audio/')
    ) {
      const target = resolveSafePath(campaignDir, relName);
      atomicWriteFileSync(target, buf);
    }
  }

  atomicWriteFileSync(paths.backupSessionFile, JSON.stringify(hydrated, null, 2));
  seedWorkspaceFilesInDir(paths.workspaceDir, hydrated);

  const registry = readRegistry();
  const now = new Date().toISOString();
  const cleanName =
    options?.name?.trim().slice(0, 80) ||
    `${manifest.campaign?.name || hydrated.world.name} (Import)`;
  const meta: CampaignMeta = {
    id: newId,
    name: cleanName,
    worldName: hydrated.world.name,
    createdAt: now,
    updatedAt: now,
  };
  registry.campaigns.push(meta);

  const activate = options?.activate !== false;
  if (activate) {
    registry.activeCampaignId = newId;
    setPinStoreDir(campaignDir);
  }
  writeRegistry(registry);

  return { campaign: meta, state: activate ? attachPinFlags(hydrated) : hydrated, registry };
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9äöüß]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'welt'
  );
}

export function saveWorldSnapshot(
  state: SessionState,
  summary: string,
  storyTitle: string
): WorldSnapshotMeta {
  const { worldsDir } = getActivePaths();
  const dateStamp = new Date().toISOString().slice(0, 10);
  const id = createId('snap');
  const fileBase = `${slugify(state.world.name)}_${dateStamp}_${id}`;

  const meta: WorldSnapshotMeta = {
    id,
    worldName: state.world.name,
    storyTitle,
    savedAt: new Date().toISOString(),
    summary,
  };

  const payload = {
    meta,
    world: state.world,
    locations: state.locations,
    characters: state.characters,
    uniqueItems: state.uniqueItems,
    rules: state.rules,
  };

  atomicWriteFileSync(
    path.join(worldsDir, `${fileBase}.json`),
    JSON.stringify(payload, null, 2)
  );

  const md = [
    `# Welt-Archiv: ${state.world.name}`,
    `Gespeichert: ${meta.savedAt}`,
    `Geschichte: ${storyTitle}`,
    '',
    '## Welt-Zusammenfassung (Archivar)',
    summary,
    '',
    '## Orte',
    ...state.locations.map((l) => `- **${l.name}** (${l.kind}): ${l.summary}`),
    '',
    '## Unikat-Items',
    ...state.uniqueItems.map((i) => `- **${i.name}** (${i.itemClass}) — Besitzer: ${i.ownerType}:${i.ownerId}`),
  ].join('\n');

  atomicWriteFileSync(path.join(worldsDir, `${fileBase}.md`), md);
  return meta;
}

export function loadWorldSnapshotById(snapshotId: string): {
  meta: WorldSnapshotMeta;
  world: SessionState['world'];
  locations: SessionState['locations'];
  characters: SessionState['characters'];
  uniqueItems: SessionState['uniqueItems'];
  rules: SessionState['rules'];
} | null {
  const { worldsDir } = getActivePaths();
  const files = fs.readdirSync(worldsDir).filter((f) => f.endsWith('.json'));
  for (const file of files) {
    if (file.includes(snapshotId)) {
      const fullPath = resolveSafePath(worldsDir, file);
      return JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
    }
  }
  return null;
}

function seedWorkspaceFilesInDir(workspaceDir: string, state: SessionState): void {
  const readmePath = resolveSafePath(workspaceDir, 'README.md');
  if (!fs.existsSync(readmePath)) {
    atomicWriteFileSync(
      readmePath,
      `# Chronik Studio Workspace\n\nDieses Verzeichnis dient externen Agenten und Skripten als gemeinsamer Ablageort für Handouts, Weltnotizen und Python-Visualisierungen.\n\nAktive Welt: ${state.world.name}\n`
    );
  }
  const lorePath = resolveSafePath(workspaceDir, 'welt_notizen.md');
  if (!fs.existsSync(lorePath)) {
    atomicWriteFileSync(
      lorePath,
      `# ${state.world.name} — ${state.world.subtitle}\n\n${state.world.originStory}\n\n## Aktuelles Szenario\n${state.world.scenario}\n`
    );
  }
}

export function listWorkspaceFiles(): Array<{ name: string; size: number; updatedAt: string }> {
  const { workspaceDir } = getActivePaths();
  const entries = fs.readdirSync(workspaceDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => {
      const stat = fs.statSync(path.join(workspaceDir, e.name));
      return {
        name: e.name,
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      };
    });
}

export function readWorkspaceFile(name: string): string {
  const { workspaceDir } = getActivePaths();
  const target = resolveSafePath(workspaceDir, name);
  if (!fs.existsSync(target)) {
    throw new Error('Datei nicht gefunden.');
  }
  return fs.readFileSync(target, 'utf-8');
}

export function writeWorkspaceFile(name: string, content: string): void {
  const { workspaceDir } = getActivePaths();
  const safeName = path.basename(name);
  if (!safeName || safeName.startsWith('.')) {
    throw new Error('Ungültiger Dateiname.');
  }
  const target = resolveSafePath(workspaceDir, safeName);
  atomicWriteFileSync(target, content);
}

export function saveAudioUpload(params: {
  mimeType: string;
  dataBase64: string;
}): { fileName: string; url: string; mimeType: string; bytes: number } {
  const { audioUploadsDir } = getActivePaths();
  const cleanMime = params.mimeType.split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_AUDIO_MIME[cleanMime];
  if (!ext) {
    throw new Error('Nicht unterstütztes Audioformat. Erlaubt sind MP3, WAV, OGG, WebM und M4A.');
  }

  const rawBase64 = params.dataBase64.includes(',')
    ? params.dataBase64.slice(params.dataBase64.indexOf(',') + 1)
    : params.dataBase64;
  const buffer = Buffer.from(rawBase64.trim(), 'base64');
  if (!buffer.length) {
    throw new Error('Audiodatei ist leer oder ungültig kodiert.');
  }
  if (buffer.length > MAX_AUDIO_BYTES) {
    throw new Error('Audiodatei überschreitet das Limit von 12 MB.');
  }

  const fileName = `aud_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = resolveSafePath(audioUploadsDir, fileName);
  atomicWriteFileSync(fullPath, buffer);

  return {
    fileName,
    url: `/api/v1/uploads/audio/${fileName}`,
    mimeType: EXT_TO_AUDIO_MIME[ext] ?? cleanMime,
    bytes: buffer.length,
  };
}

export function getAudioUploadFile(
  fileName: string
): { fullPath: string; contentType: string } | null {
  const { audioUploadsDir } = getActivePaths();
  if (!/^aud_[a-z0-9_]+\.(mp3|wav|ogg|webm|m4a)$/i.test(fileName)) {
    return null;
  }
  const fullPath = resolveSafePath(audioUploadsDir, fileName);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  const ext = path.extname(fileName).toLowerCase();
  return {
    fullPath,
    contentType: EXT_TO_AUDIO_MIME[ext] ?? 'application/octet-stream',
  };
}
