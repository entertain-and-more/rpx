export type GenreTheme = 'studio' | 'fantasy' | 'scifi' | 'dystopia';

export type ControllerType = 'human' | 'gm-ai' | 'solo-ai-1' | 'solo-ai-2' | 'external';

export type CharacterCategory = 'pc' | 'main-npc' | 'side-npc';

export type DayPhase = 'day' | 'dusk' | 'night';

export type LightEffectType = 'none' | 'storm' | 'torch' | 'crimson' | 'tavern' | 'fog';

export type StageMode = 'scene' | 'map' | 'widget' | 'item';

export type ChatRole = 'gm' | 'world' | 'npc' | 'player' | 'system' | 'whisper';

export type GmStyle = 'narrator' | 'mixed' | 'passive';

export type InterjectionMode = 'off' | 'addressed' | 'role-fit' | 'proactive';

export interface TranscriptEntry {
  id: string;
  text: string;
  speakerHint?: string;
  source: 'mic' | 'manual';
  timestamp: string;
  analyzedByChronist: boolean;
  aiDecision?: 'silent' | 'gm' | 'npc' | 'world';
  aiReason?: string;
}

export interface LocationTrigger {
  soundId?: string;
  soundLabel?: string;
  lightEffect?: LightEffectType;
  durationSec?: number;
  chatText?: string;
}

export interface LocationTriggers {
  firstEnter?: LocationTrigger;
  everyEnter?: LocationTrigger;
  firstLeave?: LocationTrigger;
  everyLeave?: LocationTrigger;
  random?: LocationTrigger;
}

export interface LocationAudioSlots {
  enterSoundId?: string;
  ambientSoundId?: string;
  leaveSoundId?: string;
}

export interface LocationHandout {
  id: string;
  title: string;
  content: string;
  widgetId?: string;
}

/** An additional map, e.g. a dungeon or a town. The world map itself is `world.mapImage`. */
export interface SubMap {
  id: string;
  name: string;
  image: string; // embedded image, data:image/...;base64,...
}

export interface MapLocation {
  id: string;
  name: string;
  kind: 'town' | 'tavern' | 'ruin' | 'forest' | 'harbor' | 'dungeon' | 'landmark';
  x: number; // 0..100 percent on map
  y: number; // 0..100 percent on map
  mapId?: string; // sub map; missing = world map
  summary: string;
  exteriorImage?: string;
  interiorImage?: string;
  actions: string[];
  handouts: LocationHandout[];
  audio: LocationAudioSlots;
  triggers: LocationTriggers;
  visited: boolean;
  leftOnce: boolean;
  nationId?: string;
}

export interface CharacterDossier {
  age: string;
  gender: string;
  species: string;
  profession: string;
  appearance: string;
  temperament: string;
  abilities: string[];
  strengths: string[];
  weaknesses: string[];
  preferences: string;
  motivations: string;
  background: string;
  currentLocation: string;
  statusNote: string;
  groupRole: string;
  discoveredFacts: string[];
}

export interface CharacterNeeds {
  hp: number;
  maxHp: number;
  energy: number;
  hunger: number; // 0 = satt, 100 = verhungert
  thirst: number; // 0 = hydriert, 100 = verdurstet
  mood: string;
}

export interface Character {
  id: string;
  name: string;
  playerName?: string;
  category: CharacterCategory;
  controller: ControllerType;
  active: boolean;
  groupId?: string;
  portrait?: string;
  voiceName?: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  voiceEnabled?: boolean;
  needs: CharacterNeeds;
  dossier: CharacterDossier;
  customStats: Record<string, string | number>;
  mapX?: number;
  mapY?: number;
  mapId?: string; // sub map; missing = world map
  hasPin?: boolean;
}

export interface PartyGroup {
  id: string;
  name: string;
  goal: string;
}

export interface UniqueItem {
  id: string;
  name: string;
  itemClass: string;
  description: string;
  functionText: string;
  specialNotes: string;
  combatBonus: number;
  hpBonus: number;
  ownerType: 'location' | 'character';
  ownerId: string;
  image?: string;
}

export interface TypicalItemEntry {
  id: string;
  superClass: string;
  subClass: string;
  name: string;
  locationId: string;
  quantity: number;
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  scope: 'group' | 'single';
  assigneeId?: string;
  giver?: string;
  deadline?: string;
  status: 'active' | 'completed' | 'failed';
  createdAt: string;
}

export interface PollOption {
  id: string;
  label: string;
}

export interface LivePoll {
  id: string;
  question: string;
  options: PollOption[];
  votes: Record<string, string>; // voterId (characterId or playerName) -> optionId
  anonymous: boolean;
  active: boolean;
  createdAt: string;
}

export interface DiceRollResult {
  id: string;
  actor: string;
  expression: string;
  rolls: number[];
  modifier: number;
  total: number;
  threshold?: number;
  success?: boolean;
  label?: string;
  timestamp: string;
}

export interface StageWidget {
  id: string;
  title: string;
  kind: 'html' | 'svg' | 'image';
  content: string;
  source: 'gm' | 'llm' | 'python' | 'external';
  tags: string[];
  createdAt: string;
}

export interface MixerMediaItem {
  id: string;
  kind: 'image' | 'ambient' | 'sfx' | 'light';
  name: string;
  tags: string[];
  src?: string;
  synthPreset?: string;
  lightEffect?: LightEffectType;
  inActiveBoard: boolean;
  volume?: number;
}

export interface ChatMessage {
  id: string;
  speaker: string;
  role: ChatRole;
  text: string;
  directSpeechVerb?: string;
  directSpeechQuote?: string;
  senderCharacterId?: string;
  recipientCharacterId?: string;
  targetRecipient?: string;
  isPrivate?: boolean;
  timestamp: string;
}

export interface PlotEvent {
  id: string;
  title: string;
  category: 'encounter' | 'scene' | 'dialogue' | 'milestone';
  summary: string;
  timestamp: string;
}

export interface WeaponDef {
  id: string;
  name: string;
  accuracy: number;
  minDamage: number;
  avgDamage: number;
  maxDamage: number;
  speciesBonus?: string;
}

export interface ArmorDef {
  id: string;
  name: string;
  minProtection: number;
  avgProtection: number;
  maxProtection: number;
  reliability: number;
}

export interface SpellDef {
  id: string;
  name: string;
  range: string;
  target: 'person' | 'item' | 'area';
  plurality: 'single' | 'multiple';
  effectType: 'damage' | 'utility' | 'manipulation';
  description: string;
}

export interface VehicleDef {
  id: string;
  category: string;
  name: string;
  minSpeedKmh: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  driveType: string;
  fuelType: string;
  consumptionPerKm: string;
}

export interface RoadDef {
  id: string;
  name: string;
  material: string;
  widthMeters: number;
  weatheringPerYear: number;
  rollingResistance: number;
}

export interface NationDef {
  id: string;
  name: string;
  peoples: string;
  climate: string;
  allies: string;
  rivals: string;
  subunits: string[];
}

export interface RuleAdapters {
  combatEnabled: boolean;
  survivalEnabled: boolean;
  travelEnabled: boolean;
  nationsEnabled: boolean;
  lifeUnitName: string;
  hungerThirstImpactsHp: boolean;
  mapScaleKmPerCm: number;
  wearSimulation: boolean;
  dayLengthHours: number;
  daylightHours: number;
  realHourToGameHours: number;
  warProbability: number;
  disasterProbability: number;
  weapons: WeaponDef[];
  armors: ArmorDef[];
  spells: SpellDef[];
  vehicles: VehicleDef[];
  roads: RoadDef[];
  nations: NationDef[];
  customFields: Array<{ id: string; key: string; label: string; defaultValue: string }>;
}

export interface ImpulsePrompt {
  id: string;
  label: string;
  agent: 'gm' | 'world' | 'biograph' | 'npc';
  prompt: string;
}

export interface AgentConfig {
  gmMode: 'human' | 'ai' | 'external';
  humanGmName: string;
  gmStyle: GmStyle;
  autoBiograph: boolean;
  autoStageWidgets: boolean;
  ttsEnabled: boolean;
  ttsVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  continuousListeningEnabled: boolean;
  chronistAutoAnalyze: boolean;
  continuousSpeechEnabled: boolean;
  gmVoiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  interjectionMode: InterjectionMode;
  interjectionCooldownSec: number;
  lastInterjectionAt?: string;
  systemPrompts: {
    gm: string;
    interactionModule: string;
    worldDesigner: string;
    biograph: string;
    soloRole1: string;
    soloRole2: string;
  };
  impulses: ImpulsePrompt[];
}

export interface TurnState {
  enabled: boolean;
  round: number;
  order: string[]; // characterIds
  currentIndex: number;
  actionLimitEnabled: boolean;
  actionLimit: number;
  actionsUsed: number;
}

export interface StageState {
  mode: StageMode;
  activeLocationId: string;
  viewLevel: 'exterior' | 'interior';
  dayPhase: DayPhase;
  lightEffect: LightEffectType;
  activeWidgetId?: string;
  activeItemId?: string;
  activeImageSrc?: string;
  activeImageTitle?: string;
  activeAmbientId?: string;
  lastDiceRoll?: DiceRollResult;
  activeSubtitle?: { speaker: string; text: string; timestamp: string };
  activeMapId?: string; // sub map shown in map mode; missing = world map
  transitionNonce: number;
}

export interface WorldSnapshotMeta {
  id: string;
  worldName: string;
  storyTitle: string;
  savedAt: string;
  summary: string;
}

export interface WorldInfo {
  id: string;
  name: string;
  subtitle: string;
  genreTheme: GenreTheme;
  originStory: string;
  peoples: string;
  scenario: string;
  customParameters: Array<{ id: string; label: string; value: string }>;
  genreTags: string[];
  placeTags: string[];
  mapImage: string;
  subMaps?: SubMap[];
  inGameTime: string; // e.g. "Tag 3, 21:15"
}

export interface WorkspaceLayout {
  preset: 'story' | 'combat' | 'worldbuild';
  showStagePreview: boolean;
  showQuickMixer: boolean;
  showTurnBar: boolean;
  showPollBar: boolean;
}

export interface SessionState {
  sessionId: string;
  started: boolean;
  version: number;
  lastUpdated: string;
  world: WorldInfo;
  locations: MapLocation[];
  characters: Character[];
  groups: PartyGroup[];
  uniqueItems: UniqueItem[];
  typicalItems: TypicalItemEntry[];
  missions: Mission[];
  polls: LivePoll[];
  widgets: StageWidget[];
  mediaAlbum: MixerMediaItem[];
  chat: ChatMessage[];
  transcript: TranscriptEntry[];
  plotLog: PlotEvent[];
  stage: StageState;
  turns: TurnState;
  rules: RuleAdapters;
  agents: AgentConfig;
  layout: WorkspaceLayout;
  snapshots: WorldSnapshotMeta[];
  lastContextSyncIndex: number;
}

export type StateAction =
  | { type: 'session.start' }
  | { type: 'world.setTheme'; theme: GenreTheme }
  | { type: 'world.update'; patch: Partial<WorldInfo> }
  | { type: 'stage.setMode'; mode: StageMode }
  | { type: 'stage.showMap'; mapId?: string }
  | { type: 'map.save'; map: SubMap }
  | { type: 'map.delete'; mapId: string }
  | { type: 'stage.setDayPhase'; dayPhase: DayPhase }
  | { type: 'stage.setLightEffect'; lightEffect: LightEffectType }
  | { type: 'stage.showImage'; src: string; title: string }
  | { type: 'stage.showWidget'; widgetId: string }
  | { type: 'stage.showItem'; itemId: string }
  | { type: 'stage.setAmbient'; soundId?: string }
  | { type: 'stage.setSubtitle'; speaker: string; text: string }
  | { type: 'location.enter'; locationId: string; targetView: 'exterior' | 'interior' }
  | { type: 'location.leave'; locationId: string }
  | { type: 'location.add'; location: MapLocation }
  | { type: 'location.update'; locationId: string; patch: Partial<MapLocation> }
  | { type: 'character.patch'; characterId: string; patch?: Partial<Character>; needsPatch?: Partial<CharacterNeeds>; dossierPatch?: Partial<CharacterDossier> }
  | { type: 'character.add'; character: Character }
  | { type: 'character.delete'; characterId: string }
  | { type: 'character.moveOnMap'; characterId: string; x: number; y: number; mapId?: string | null }
  | { type: 'item.transferUnique'; itemId: string; ownerType: 'location' | 'character'; ownerId: string }
  | { type: 'item.addUnique'; item: UniqueItem }
  | { type: 'item.spawnTypical'; entry: TypicalItemEntry }
  | { type: 'item.updateTypicalQty'; itemId: string; delta: number }
  | { type: 'item.deleteTypical'; itemId: string }
  | { type: 'mission.add'; mission: Mission }
  | { type: 'mission.setStatus'; missionId: string; status: Mission['status'] }
  | { type: 'mission.delete'; missionId: string }
  | { type: 'group.add'; group: PartyGroup }
  | { type: 'group.assign'; characterId: string; groupId?: string }
  | { type: 'poll.create'; question: string; options: string[]; anonymous?: boolean }
  | { type: 'poll.vote'; pollId: string; voterId: string; optionId: string }
  | { type: 'poll.close'; pollId: string }
  | { type: 'dice.roll'; actor: string; expression: string; threshold?: number; label?: string }
  | {
      type: 'chat.post';
      speaker: string;
      role: ChatRole;
      text: string;
      senderCharacterId?: string;
      recipientCharacterId?: string;
      targetRecipient?: string;
      isPrivate?: boolean;
    }
  | { type: 'plot.add'; title: string; category: PlotEvent['category']; summary: string }
  | { type: 'turn.toggle'; enabled: boolean }
  | { type: 'turn.next' }
  | { type: 'turn.config'; actionLimitEnabled: boolean; actionLimit: number; order?: string[] }
  | { type: 'widget.push'; widget: StageWidget; activate?: boolean }
  | { type: 'widget.delete'; widgetId: string }
  | { type: 'media.toggleActive'; mediaId: string }
  | { type: 'media.add'; item: MixerMediaItem }
  | { type: 'media.delete'; mediaId: string }
  | { type: 'rules.update'; patch: Partial<RuleAdapters> }
  | { type: 'agents.update'; patch: Partial<AgentConfig> }
  | { type: 'layout.update'; patch: Partial<WorkspaceLayout> }
  | { type: 'sim.advanceTime'; minutes: number; rollEvents?: boolean }
  | {
      type: 'sim.resolveCombat';
      attackerId: string;
      defenderId: string;
      weaponId?: string;
      armorId?: string;
      bonusMod?: number;
    }
  | { type: 'transcript.append'; entry: TranscriptEntry }
  | {
      type: 'transcript.updateDecision';
      entryId: string;
      aiDecision: NonNullable<TranscriptEntry['aiDecision']>;
      aiReason: string;
      markInterjected?: boolean;
    }
  | { type: 'transcript.markAnalyzed'; entryIds?: string[] }
  | { type: 'transcript.clear' };
