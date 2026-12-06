import type { SessionState } from './types.ts';

export const ASSET_URLS = {
  worldMap: '/src/assets/images/world_map_nebelmark_1796340403427.jpg',
  tavernExterior: '/src/assets/images/scene_tavern_exterior_1796340404128.jpg',
  tavernInterior: '/src/assets/images/scene_tavern_interior_1796340404130.jpg',
  watchtowerRuins: '/src/assets/images/scene_watchtower_ruins_1796340405764.jpg',
  portraitKarin: '/src/assets/images/portrait_karin_ranger_1796340405159.jpg',
  portraitTorben: '/src/assets/images/portrait_torben_alchemist_1796340405063.jpg',
};

const TAVERN_MENU_WIDGET_HTML = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #16130f; color: #f3ede2; padding: 28px; }
  .sheet { max-width: 760px; margin: 0 auto; border: 1px solid rgba(212,163,89,0.28); border-radius: 12px; padding: 28px 32px; background: #1d1813; }
  h1 { margin: 0 0 6px; font-family: Georgia, serif; font-size: 26px; color: #e4b872; letter-spacing: 0.02em; }
  .sub { color: #a79a86; font-size: 13px; margin-bottom: 22px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; color: #d4a359; border-bottom: 1px solid rgba(212,163,89,0.2); padding-bottom: 6px; margin: 0 0 12px; }
  .row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed rgba(255,255,255,0.07); font-size: 14px; }
  .price { font-family: ui-monospace, monospace; color: #e5a93b; font-weight: 600; }
  .note { margin-top: 20px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.08); font-size: 13px; color: #b7ab98; }
</style>
</head>
<body>
  <div class="sheet">
    <h1>Taverne „Zum Eisernen Anker“ — Aushang & Preisliste</h1>
    <div class="sub">Hafenbezirk Nebelmark · Ausschank bis zur dritten Nachtglocke · Wirtin Brenna</div>
    <div class="grid">
      <div>
        <h2>Speisen & Getränke</h2>
        <div class="row"><span>Geräucherter Hafenhering & Schwarzbrot</span><span class="price">4 Kupfer</span></div>
        <div class="row"><span>Heißer Wurzeleintopf mit Lamm</span><span class="price">7 Kupfer</span></div>
        <div class="row"><span>Dunkles Klippenbier (Krug)</span><span class="price">3 Kupfer</span></div>
        <div class="row"><span>Gewürzter Bernsteinschnaps</span><span class="price">1 Silber</span></div>
      </div>
      <div>
        <h2>Unterkunft & Dienste</h2>
        <div class="row"><span>Schlafplatz im Gemeinschaftssaal</span><span class="price">6 Kupfer</span></div>
        <div class="row"><span>Abschließbare Kammer (2 Betten)</span><span class="price">2 Silber</span></div>
        <div class="row"><span>Pferdestall inkl. Hafer & Heu</span><span class="price">5 Kupfer</span></div>
        <div class="row"><span>Versiegelte Botennachricht (Hafen)</span><span class="price">3 Silber</span></div>
      </div>
    </div>
    <div class="note"><strong>Hinweis am Brett:</strong> Die Fähre zur Alten Wachturm-Klippe legt wegen Nebelfront erst bei Windwechsel ab. Suche nach erfahrenen Kundschaftern — Bezahlung bei Hauptmann Marek.</div>
  </div>
</body>
</html>`;

const TACTICAL_RADAR_SVG = `<svg viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;background:#0e141c;font-family:system-ui,sans-serif">
  <defs>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="640" height="360" fill="url(#grid)" />
  <path d="M0 245 Q140 220 260 250 T520 230 L640 240 L640 360 L0 360 Z" fill="rgba(56,189,248,0.12)" stroke="rgba(56,189,248,0.35)" stroke-width="1.5"/>
  <rect x="96" y="138" width="128" height="72" rx="4" fill="#1e2733" stroke="#e5a93b" stroke-width="1.5"/>
  <text x="160" y="178" fill="#f1f5f9" font-size="13" text-anchor="middle" font-weight="600">Eiserner Anker</text>
  <rect x="330" y="110" width="110" height="62" rx="4" fill="#1e2733" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="385" y="145" fill="#cbd5e1" font-size="12" text-anchor="middle">Lagerhaus IV</text>
  <line x1="224" y1="174" x2="330" y2="145" stroke="#e5a93b" stroke-dasharray="5 4" stroke-width="1.5"/>
  <circle cx="130" cy="222" r="9" fill="#38bdf8"/>
  <text x="130" y="246" fill="#bae6fd" font-size="11" text-anchor="middle">Karin</text>
  <circle cx="176" cy="224" r="9" fill="#22c55e"/>
  <text x="176" y="248" fill="#bbf7d0" font-size="11" text-anchor="middle">Torben</text>
  <circle cx="386" cy="196" r="9" fill="#ef4444"/>
  <text x="386" y="218" fill="#fecaca" font-size="11" text-anchor="middle">Schmuggler (3)</text>
  <text x="20" y="30" fill="#e5a93b" font-size="14" font-weight="600">TAKTISCHE SKIZZE · HAFENKAI SÜD (1 RASTER = 5 METER)</text>
  <text x="20" y="340" fill="#94a3b8" font-size="11">Hafenbecken — Sichtweite durch Nebel auf 15m reduziert</text>
</svg>`;

export function createSeedState(): SessionState {
  const now = new Date().toISOString();
  return {
    sessionId: 'nebelmark-01',
    started: false,
    version: 1,
    lastUpdated: now,
    world: {
      id: 'world_nebelmark',
      name: 'Nebelmark',
      subtitle: 'Küstenprovinz der Grauensund-Klippen',
      genreTheme: 'studio',
      originStory:
        'Vor drei Jahrhunderten errichteten Seefahrer und Alchemisten die Leuchttürme der Nebelmark, um Handelsschiffe sicher durch die stürmische Nordbucht zu lenken. Seit das große Signalfeuer am Kliff erlosch, mehren sich unheimliche Sichtungen im Hafen.',
      peoples:
        'Nordmark-Menschen (zähe Seefahrer), Klippen-Zwerge (Steinmetze und Alchemisten), Nebel-Wanderer (schweigsame Kundschafter).',
      scenario:
        'Ein Frachtschiff mit einem versiegelten Messing-Astrolabium ist vor der Wachturm-Klippe verschwunden. Die Gruppe trifft sich bei Einbruch der Dämmerung in der Hafen-Taverne „Zum Eisernen Anker“.',
      customParameters: [
        { id: 'param_1', label: 'Magiedichte', value: 'Niedrig — Alchemie & seltene Relikte' },
        { id: 'param_2', label: 'Währung', value: 'Kupfer, Silber (10K), Goldkrone (10S)' },
      ],
      genreTags: ['Dark Fantasy', 'Mittelalter', 'Mystery', 'Küsten-Noir'],
      placeTags: ['Hafen-Taverne', 'Wachturm-Ruine', 'Nebelwald', 'Alchemisten-Kai'],
      mapImage: ASSET_URLS.worldMap,
      inGameTime: 'Tag 1, 19:40',
    },
    locations: [
      {
        id: 'loc_tavern',
        name: 'Taverne „Zum Eisernen Anker“',
        kind: 'tavern',
        x: 31,
        y: 58,
        summary:
          'Windschiefe Fachwerktaverne direkt am Hafenbecken. Hinter bleiverglasten Fenstern flackert Kaminlicht gegen den salzigen Seenebel.',
        exteriorImage: ASSET_URLS.tavernExterior,
        interiorImage: ASSET_URLS.tavernInterior,
        actions: [
          'Mit Wirtin Brenna über das verschwundene Schiff sprechen',
          'Aushang & Preisliste am Kamin prüfen',
          'Die dunkle Ecke der Schmuggler beobachten',
        ],
        handouts: [
          {
            id: 'handout_menu',
            title: 'Preisliste & Aushang',
            content: 'Speisen, Zimmerpreise und Suchmeldung von Hauptmann Marek.',
            widgetId: 'widget_tavern_menu',
          },
        ],
        audio: {
          enterSoundId: 'sfx_door_creak',
          ambientSoundId: 'amb_tavern_hearth',
          leaveSoundId: 'sfx_wind_gust',
        },
        triggers: {
          firstEnter: {
            soundId: 'sfx_door_creak',
            soundLabel: 'Schwere Eichentür knarrt',
            lightEffect: 'tavern',
            chatText:
              'Beim Öffnen der Eichentür schlägt euch warmer Rauch und Gewürzgeruch entgegen. Zwei Gäste am Tresen verstummen abrupt.',
          },
          everyEnter: {
            soundId: 'sfx_bell',
            soundLabel: 'Türglocke',
            chatText: 'Die kupferne Türglocke läutet leise über der Schwelle.',
          },
          everyLeave: {
            soundId: 'sfx_wind_gust',
            soundLabel: 'Kalter Hafenwind',
            chatText: 'Salziger Nachtwind weht von den Docks herüber.',
          },
        },
        visited: true,
        leftOnce: false,
        nationId: 'nation_nordmark',
      },
      {
        id: 'loc_watchtower',
        name: 'Alte Wachturm-Ruine am Kliff',
        kind: 'ruin',
        x: 32,
        y: 28,
        summary:
          'Verwitterte Festungsruine hoch über der tosenden Brandung. Der alte Signalspiegel fehlt, und zwischen den Steinen glimmt bläulicher Nebel.',
        exteriorImage: ASSET_URLS.watchtowerRuins,
        actions: [
          'Den geborstenen Torbogen untersuchen',
          'Nach Spuren des verschwundenen Signalfeuers suchen',
          'Über die Klippe auf das Wrackfeld blicken',
        ],
        handouts: [],
        audio: {
          enterSoundId: 'sfx_thunder',
          ambientSoundId: 'amb_storm_coast',
        },
        triggers: {
          firstEnter: {
            soundId: 'sfx_thunder',
            soundLabel: 'Donnerschlag',
            lightEffect: 'storm',
            chatText:
              'Ein greller Blitz erhellt das zerborstene Gemäuer — für einen Herzschlag steht eine dunkle Silhouette auf der Zinne.',
          },
        },
        visited: false,
        leftOnce: false,
        nationId: 'nation_nordmark',
      },
      {
        id: 'loc_harbor_pier',
        name: 'Alchemisten-Kai & Lagerhaus IV',
        kind: 'harbor',
        x: 22,
        y: 66,
        summary:
          'Nasse Holzstege, Kranbalken und verriegelte Zolllager. Hier werden Destillate und seltene Erze aus dem Gebirge verschifft.',
        exteriorImage: ASSET_URLS.tavernExterior,
        actions: [
          'Zollbuch im Wachhäuschen einsehen',
          'Schloss am Lagerhaus IV prüfen',
        ],
        handouts: [
          {
            id: 'handout_tactical',
            title: 'Taktische Skizze Hafenkai',
            content: 'Positionen der Gruppe und Schmuggler-Wachen im Nebel.',
            widgetId: 'widget_tactical_harbor',
          },
        ],
        audio: {
          ambientSoundId: 'amb_harbor_waves',
        },
        triggers: {},
        visited: false,
        leftOnce: false,
        nationId: 'nation_nordmark',
      },
      {
        id: 'loc_forest_cross',
        name: 'Nebelwald-Kreuzung',
        kind: 'forest',
        x: 56,
        y: 44,
        summary:
          'Dichte Schwarzkiefern flankieren die alte Handelsstraße ins Bergland. Ein moosbewachsener Wegstein markiert die Grenze zur Grafschaft.',
        exteriorImage: ASSET_URLS.watchtowerRuins,
        actions: [
          'Wagenspuren im schlammigen Pfad lesen',
          'Lager für die Nacht aufschlagen',
        ],
        handouts: [],
        audio: {
          ambientSoundId: 'amb_night_forest',
        },
        triggers: {},
        visited: false,
        leftOnce: false,
        nationId: 'nation_nordmark',
      },
    ],
    groups: [
      {
        id: 'grp_main',
        name: 'Die Nebel-Expedition',
        goal: 'Das verschwundene Messing-Astrolabium bergen und das Signalfeuer wieder entzünden.',
      },
    ],
    characters: [
      {
        id: 'char_karin',
        name: 'Karin Voss',
        playerName: 'Lena',
        category: 'pc',
        controller: 'human',
        active: true,
        groupId: 'grp_main',
        portrait: ASSET_URLS.portraitKarin,
        needs: {
          hp: 26,
          maxHp: 30,
          energy: 82,
          hunger: 25,
          thirst: 20,
          mood: 'Wachsam',
        },
        dossier: {
          age: '29',
          gender: 'Weiblich',
          species: 'Mensch',
          profession: 'Kundschafterin',
          appearance: 'Dunkler Wollumhang, geflochtener Zopf, lederne Riemen mit Messingschnalle.',
          temperament: 'Pragmatisch, misstrauisch gegenüber Obrigkeiten',
          abilities: ['Spurenlesen im Nebel', 'Lautloses Klettern', 'Kurzbogen-Meisterschaft'],
          strengths: ['Nachtsicht-Gewöhnung', 'Schnelle Reflexe'],
          weaknesses: ['Vermeidet tiefes Wasser'],
          preferences: 'Heißer Kräutertee, klare Absprachen',
          motivations: 'Sucht ihren vermissten Bruder, der auf dem Frachtschiff angeheuert hatte.',
          background: 'Wuchs an der Küstenstraße auf und kartierte Schleichwege für die Hafenwache.',
          currentLocation: 'Taverne „Zum Eisernen Anker“',
          statusNote: 'Einsatzbereit am Kamin',
          groupRole: 'Späherin',
          discoveredFacts: ['Kennt die geheimen Klippenstufen hinter dem Hafen'],
        },
        customStats: { Geschick: 15, Wahrnehmung: 16, Mut: 13 },
        mapX: 30,
        mapY: 57,
      },
      {
        id: 'char_torben',
        name: 'Torben Falk',
        playerName: 'Jonas',
        category: 'pc',
        controller: 'human',
        active: true,
        groupId: 'grp_main',
        portrait: ASSET_URLS.portraitTorben,
        needs: {
          hp: 24,
          maxHp: 24,
          energy: 76,
          hunger: 35,
          thirst: 30,
          mood: 'Neugierig',
        },
        dossier: {
          age: '48',
          gender: 'Männlich',
          species: 'Mensch',
          profession: 'Alchemist & Gelehrter',
          appearance: 'Grau melierter Bart, schmale Messingbrille, fleckige Lederschürze über schwerem Mantel.',
          temperament: 'Bedächtig, detailversessen, trockener Humor',
          abilities: ['Leuchtphiole brauen', 'Gifte analysieren', 'Alte Runenschrift lesen'],
          strengths: ['Enzyklopädisches Wissen', 'Ruhige Hand'],
          weaknesses: ['Kurzatmig bei langen Märschen'],
          preferences: 'Seltene Mineralien, Bernsteinschnaps',
          motivations: 'Will beweisen, dass das Astrolabium nicht verloren, sondern gestohlen wurde.',
          background: 'Ehemaliger Prüfer der Gilde der Lichtmacher in der Hauptstadt.',
          currentLocation: 'Taverne „Zum Eisernen Anker“',
          statusNote: 'Untersucht eine seltsame Salzprobe',
          groupRole: 'Heiler & Analyst',
          discoveredFacts: ['Trägt zwei Notfall-Heiltinkturen im Mantel'],
        },
        customStats: { Klugheit: 17, Alchemie: 16, Ausdauer: 10 },
        mapX: 33,
        mapY: 59,
      },
      {
        id: 'char_marek',
        name: 'Hauptmann Marek',
        category: 'main-npc',
        controller: 'solo-ai-1',
        active: true,
        voiceName: 'Charon',
        voiceEnabled: true,
        needs: {
          hp: 34,
          maxHp: 38,
          energy: 65,
          hunger: 40,
          thirst: 35,
          mood: 'Angespannt',
        },
        dossier: {
          age: '44',
          gender: 'Männlich',
          species: 'Mensch',
          profession: 'Hafenkommandant',
          appearance: 'Vernarbte Wange, dunkelblauer Offiziersmantel mit angelaufenen Silberknöpfen.',
          temperament: 'Wortkarg, pflichtbewusst, unter Zeitdruck',
          abilities: ['Hafenbefehl', 'Schwertkampf'],
          strengths: ['Befehlsgewalt im Hafen'],
          weaknesses: ['Wird vom Rat politisch unter Druck gesetzt'],
          preferences: 'Diskretion',
          motivations: 'Will den Vorfall lösen, bevor die Handelsflotte abdreht.',
          background: 'Dient seit zwanzig Jahren in der Nebelmark.',
          currentLocation: 'Taverne „Zum Eisernen Anker“',
          statusNote: 'Wartet am hinteren Ecktisch',
          groupRole: 'Auftraggeber',
          discoveredFacts: ['Besitzt den zweiten Schlüssel zum Wachturm-Gewölbe'],
        },
        customStats: { Autorität: 15, Schwert: 14 },
        mapX: 28,
        mapY: 56,
      },
      {
        id: 'char_brenna',
        name: 'Wirtin Brenna',
        category: 'side-npc',
        controller: 'gm-ai',
        active: true,
        voiceName: 'Kore',
        voiceEnabled: false,
        needs: {
          hp: 20,
          maxHp: 20,
          energy: 70,
          hunger: 15,
          thirst: 15,
          mood: 'Aufmerksam',
        },
        dossier: {
          age: '38',
          gender: 'Weiblich',
          species: 'Mensch',
          profession: 'Schankwirtin',
          appearance: 'Hochgestecktes rotes Haar, geschürzte Ärmel, wachsamer Blick.',
          temperament: 'Herzlich, aber lässt sich nichts vormachen',
          abilities: ['Gerüchtenetzwerk im Hafen'],
          strengths: ['Kennt jeden Stammgast beim Namen'],
          weaknesses: ['Schützt ihre Taverne über alles'],
          preferences: 'Pünktliche Zahler',
          motivations: 'Ruhe im Gastraum bewahren.',
          background: 'Übernahm den Eisernen Anker von ihrem Vater.',
          currentLocation: 'Taverne „Zum Eisernen Anker“',
          statusNote: 'Hinter dem Tresen',
          groupRole: 'Informantin',
          discoveredFacts: [],
        },
        customStats: { Menschenkenntnis: 15 },
      },
    ],
    uniqueItems: [
      {
        id: 'item_astrolabe_key',
        name: 'Versiegelter Messingschlüssel',
        itemClass: 'Schlüssel / Relikt',
        description: 'Schwerer achtkantiger Schlüssel mit dem Wappen der Lichtmacher.',
        functionText: 'Öffnet das untere Gewölbe der Alten Wachturm-Ruine.',
        specialNotes: 'Existiert genau einmal in der Welt.',
        combatBonus: 0,
        hpBonus: 0,
        ownerType: 'character',
        ownerId: 'char_marek',
      },
      {
        id: 'item_amber_phial',
        name: 'Nebelbrecher-Phiole',
        itemClass: 'Alchemie-Unikat',
        description: 'Handgeblasenes Glasfläschchen mit schimmernder goldener Suspension.',
        functionText: 'Vertreibt dichten Nebel im Radius von 20 Metern für 10 Minuten.',
        specialNotes: 'Noch 2 Anwendungen enthalten.',
        combatBonus: 1,
        hpBonus: 0,
        ownerType: 'character',
        ownerId: 'char_torben',
      },
      {
        id: 'item_silver_compass',
        name: 'Kompass der Nordströmung',
        itemClass: 'Navigation',
        description: 'Alte Silberkapsel, deren Nadel stets auf das Signalfeuer-Relikt zeigt.',
        functionText: 'Erleichtert Orientierungsproben im Sturm (+3).',
        specialNotes: 'Leicht verbogen am Scharnier.',
        combatBonus: 0,
        hpBonus: 0,
        ownerType: 'character',
        ownerId: 'char_karin',
      },
      {
        id: 'item_logbook',
        name: 'Durchnässtes Logbuch der „Sturmvogel“',
        itemClass: 'Dokument',
        description: 'In Wachstuch eingeschlagenes Kapitänsbuch mit herausgerissener letzter Seite.',
        functionText: 'Enthält Koordinaten einer geheimen Bucht unterhalb des Kliffs.',
        specialNotes: 'Liegt versteckt unter dem losen Dielenbrett im Gastraum.',
        combatBonus: 0,
        hpBonus: 0,
        ownerType: 'location',
        ownerId: 'loc_tavern',
      },
    ],
    typicalItems: [
      {
        id: 'typ_1',
        superClass: 'Taverne',
        subClass: 'Geschirr',
        name: 'Zinnkrug',
        locationId: 'loc_tavern',
        quantity: 12,
      },
      {
        id: 'typ_2',
        superClass: 'Reisebedarf',
        subClass: 'Licht',
        name: 'Öllaterne',
        locationId: 'loc_tavern',
        quantity: 4,
      },
    ],
    missions: [
      {
        id: 'mis_1',
        title: 'Das erloschene Signalfeuer',
        description:
          'Findet heraus, warum das Leuchtfeuer auf der Alten Wachturm-Klippe erlosch, und sichert das verschwundene Messing-Astrolabium.',
        scope: 'group',
        giver: 'Hauptmann Marek',
        deadline: 'Vor dem Hochwasser morgen Nacht',
        status: 'active',
        createdAt: now,
      },
      {
        id: 'mis_2',
        title: 'Spur des Bruders',
        description:
          'Hinweise auf den Verbleib von Lukas Voss unter der Mannschaft der „Sturmvogel“ finden.',
        scope: 'single',
        assigneeId: 'char_karin',
        giver: 'Persönliches Ziel',
        status: 'active',
        createdAt: now,
      },
      {
        id: 'mis_3',
        title: 'Treffen im Eisernen Anker',
        description: 'Unbemerkt vor Sonnenuntergang die Hafen-Taverne erreichen.',
        scope: 'group',
        giver: 'Hauptmann Marek',
        status: 'completed',
        createdAt: now,
      },
    ],
    polls: [
      {
        id: 'poll_starter',
        question: 'Welchen Weg wählt die Gruppe nach dem Gespräch in der Taverne?',
        options: [
          { id: 'opt_1', label: 'Direkt über die Klippenstufen zum Wachturm' },
          { id: 'opt_2', label: 'Zuerst Lagerhaus IV am Alchemisten-Kai auskundschaften' },
          { id: 'opt_3', label: 'Ein Ruderboot mieten und von See her anlanden' },
        ],
        votes: {},
        anonymous: false,
        active: true,
        createdAt: now,
      },
    ],
    widgets: [
      {
        id: 'widget_tavern_menu',
        title: 'Taverne „Zum Eisernen Anker“ — Preisliste',
        kind: 'html',
        content: TAVERN_MENU_WIDGET_HTML,
        source: 'gm',
        tags: ['Taverne', 'Handout', 'Preise'],
        createdAt: now,
      },
      {
        id: 'widget_tactical_harbor',
        title: 'Taktische Skizze · Hafenkai Süd',
        kind: 'svg',
        content: TACTICAL_RADAR_SVG,
        source: 'llm',
        tags: ['Taktik', 'Karte', 'Hafen'],
        createdAt: now,
      },
    ],
    mediaAlbum: [
      {
        id: 'img_tavern_ext',
        kind: 'image',
        name: 'Taverne Außenansicht (Nebel)',
        tags: ['Taverne', 'Hafen', 'Außen'],
        src: ASSET_URLS.tavernExterior,
        inActiveBoard: true,
      },
      {
        id: 'img_tavern_int',
        kind: 'image',
        name: 'Taverne Gastraum (Kamin)',
        tags: ['Taverne', 'Innen'],
        src: ASSET_URLS.tavernInterior,
        inActiveBoard: true,
      },
      {
        id: 'img_watchtower',
        kind: 'image',
        name: 'Wachturm-Ruine am Kliff',
        tags: ['Ruine', 'Sturm', 'Klippe'],
        src: ASSET_URLS.watchtowerRuins,
        inActiveBoard: true,
      },
      {
        id: 'amb_tavern_hearth',
        kind: 'ambient',
        name: 'Kaminfeuer & Gastraum',
        tags: ['Taverne', 'Warm'],
        synthPreset: 'hearth',
        inActiveBoard: true,
        volume: 0.65,
      },
      {
        id: 'amb_storm_coast',
        kind: 'ambient',
        name: 'Küstensturm & Regen',
        tags: ['Gewitter', 'Außen'],
        synthPreset: 'storm',
        inActiveBoard: true,
        volume: 0.7,
      },
      {
        id: 'amb_harbor_waves',
        kind: 'ambient',
        name: 'Hafenbecken & Planken',
        tags: ['Hafen', 'Wasser'],
        synthPreset: 'waves',
        inActiveBoard: true,
        volume: 0.55,
      },
      {
        id: 'amb_night_forest',
        kind: 'ambient',
        name: 'Nachtwind im Kiefernwald',
        tags: ['Wald', 'Nacht'],
        synthPreset: 'forest',
        inActiveBoard: false,
        volume: 0.5,
      },
      {
        id: 'sfx_thunder',
        kind: 'sfx',
        name: 'Donnerschlag',
        tags: ['Gewitter', 'Schock'],
        synthPreset: 'thunder',
        inActiveBoard: true,
        volume: 0.9,
      },
      {
        id: 'sfx_door_creak',
        kind: 'sfx',
        name: 'Schwere Eichentür',
        tags: ['Tür', 'Betreten'],
        synthPreset: 'door',
        inActiveBoard: true,
        volume: 0.8,
      },
      {
        id: 'sfx_bell',
        kind: 'sfx',
        name: 'Hafenglocke',
        tags: ['Signal', 'Hafen'],
        synthPreset: 'bell',
        inActiveBoard: true,
        volume: 0.75,
      },
      {
        id: 'sfx_wind_gust',
        kind: 'sfx',
        name: 'Windböe',
        tags: ['Wind', 'Verlassen'],
        synthPreset: 'gust',
        inActiveBoard: false,
        volume: 0.7,
      },
      {
        id: 'light_storm',
        kind: 'light',
        name: 'Gewitterblitze',
        tags: ['Sturm', 'Blitz'],
        lightEffect: 'storm',
        inActiveBoard: true,
      },
      {
        id: 'light_torch',
        kind: 'light',
        name: 'Fackel-Flackern',
        tags: ['Kamin', 'Dungeon'],
        lightEffect: 'torch',
        inActiveBoard: true,
      },
      {
        id: 'light_crimson',
        kind: 'light',
        name: 'Gefahren-Rotlicht',
        tags: ['Alarm', 'Kampf'],
        lightEffect: 'crimson',
        inActiveBoard: true,
      },
    ],
    chat: [
      {
        id: 'msg_init_1',
        speaker: 'Weltdesigner',
        role: 'world',
        text: 'Dichter Seenebel kriecht über das nasse Kopfsteinpflaster des Hafens. Über dem Eingang zum „Eisernen Anker“ schaukelt eine eiserne Laterne im Wind.',
        timestamp: now,
      },
      {
        id: 'msg_init_2',
        speaker: 'Spielleiter',
        role: 'gm',
        text: 'Ihr sitzt an einem abgewetzten Eichentisch nahe dem Kamin. Hauptmann Marek blickt kurz zur Tür, bevor er ein versiegeltes Lederetui auf den Tisch schiebt.',
        timestamp: now,
      },
      {
        id: 'msg_init_3',
        speaker: 'Hauptmann Marek',
        role: 'npc',
        directSpeechVerb: 'murmelt',
        directSpeechQuote: 'Wenn das Feuer am Kliff bis morgen Nacht nicht wieder brennt, läuft der gesamte Konvoi auf die Felsen.',
        text: 'murmelt: „Wenn das Feuer am Kliff bis morgen Nacht nicht wieder brennt, läuft der gesamte Konvoi auf die Felsen.“',
        timestamp: now,
      },
    ],
    transcript: [],
    plotLog: [
      {
        id: 'plot_1',
        title: 'Treffen im Eisernen Anker',
        category: 'scene',
        summary: 'Karin Voss und Torben Falk treffen Hauptmann Marek in der Hafen-Taverne.',
        timestamp: now,
      },
      {
        id: 'plot_2',
        title: 'Auftrag angenommen: Erloschenes Signalfeuer',
        category: 'milestone',
        summary: 'Marek berichtet vom verschwundenen Messing-Astrolabium auf der Sturmvogel.',
        timestamp: now,
      },
    ],
    stage: {
      mode: 'scene',
      activeLocationId: 'loc_tavern',
      viewLevel: 'exterior',
      dayPhase: 'dusk',
      lightEffect: 'none',
      activeImageSrc: ASSET_URLS.tavernExterior,
      activeImageTitle: 'Taverne „Zum Eisernen Anker“',
      activeAmbientId: 'amb_tavern_hearth',
      transitionNonce: 1,
    },
    turns: {
      enabled: false,
      round: 1,
      order: ['char_karin', 'char_torben'],
      currentIndex: 0,
      actionLimitEnabled: false,
      actionLimit: 2,
      actionsUsed: 0,
    },
    rules: {
      combatEnabled: true,
      survivalEnabled: false,
      travelEnabled: false,
      nationsEnabled: true,
      lifeUnitName: 'Lebenskraft',
      hungerThirstImpactsHp: false,
      mapScaleKmPerCm: 4,
      wearSimulation: false,
      dayLengthHours: 24,
      daylightHours: 13,
      realHourToGameHours: 2,
      warProbability: 15,
      disasterProbability: 20,
      weapons: [
        {
          id: 'w_1',
          name: 'Hafen-Kurzbogen',
          accuracy: 85,
          minDamage: 4,
          avgDamage: 7,
          maxDamage: 12,
          speciesBonus: 'Nebel-Wanderer +2',
        },
        {
          id: 'w_2',
          name: 'Entermesser',
          accuracy: 80,
          minDamage: 3,
          avgDamage: 6,
          maxDamage: 10,
          speciesBonus: 'Nordmark-Menschen +1',
        },
      ],
      armors: [
        {
          id: 'a_1',
          name: 'Gewachster Kundschaftermantel',
          minProtection: 1,
          avgProtection: 3,
          maxProtection: 4,
          reliability: 90,
        },
      ],
      spells: [
        {
          id: 's_1',
          name: 'Alchemistische Leuchtflamme',
          range: '15 Meter',
          target: 'area',
          plurality: 'multiple',
          effectType: 'utility',
          description: 'Durchdringt normalen und magischen Nebel für 5 Minuten.',
        },
      ],
      vehicles: [
        {
          id: 'v_1',
          name: 'Küsten-Kutter',
          category: 'Wasserfahrzeug',
          minSpeedKmh: 6,
          avgSpeedKmh: 14,
          maxSpeedKmh: 22,
          driveType: 'Segel & Ruder',
          fuelType: 'Proviant & Wind',
          consumptionPerKm: '0,1 Tagesrationen / 10 km',
        },
      ],
      roads: [
        {
          id: 'r_1',
          name: 'Klippen-Pflasterstraße',
          material: 'Basaltpflaster',
          widthMeters: 4,
          weatheringPerYear: 2,
          rollingResistance: 1.2,
        },
      ],
      nations: [
        {
          id: 'nation_nordmark',
          name: 'Markgrafschaft Nebelmark',
          peoples: 'Nordmark-Menschen, Klippen-Zwerge',
          climate: 'Kühl-maritim, hohe Luftfeuchtigkeit (84%)',
          allies: 'Freie Handelsstädte im Süden',
          rivals: 'Korsarenbund der Eiseninseln',
          subunits: ['Grafschaft Grauensund', 'Hafenstadt Nebelmark', 'Fischerdorf Kliffgrund'],
        },
      ],
      customFields: [
        { id: 'cf_1', key: 'Ruf', label: 'Hafenruf', defaultValue: 'Neutral' },
      ],
    },
    agents: {
      gmMode: 'ai',
      humanGmName: 'Spielleiter',
      gmStyle: 'mixed',
      autoBiograph: false,
      autoStageWidgets: true,
      ttsEnabled: false,
      ttsVolume: 0.85,
      ambientVolume: 0.6,
      sfxVolume: 0.8,
      continuousListeningEnabled: false,
      chronistAutoAnalyze: true,
      continuousSpeechEnabled: false,
      gmVoiceName: 'Kore',
      interjectionMode: 'role-fit',
      interjectionCooldownSec: 12,
      systemPrompts: {
        gm: 'Du bist der Spielleiter in Chronik Studio. Du führst die Spieler atmosphärisch, kurzweilig und reaktionsschnell durch die Welt. Nutze deterministische Werkzeuge (Würfelproben, Missionsupdates, Licht/Szenen-Impulse) statt langer Monologe. Halte Antworten prägnant (2–4 Sätze) und stelle am Ende eine klare Handlungsoption in den Raum.',
        interactionModule:
          'Ein menschlicher Spielleiter leitet das Spiel. Du agierst ausschließlich als Interaktions-Modul und spielst lebendig Nebenrollen/NPCs, ohne dem Spielleiter die Regie oder Story-Entscheidungen vorwegzunehmen.',
        worldDesigner:
          'Du bist der Weltdesigner und Archivar. Beschreibe sinnliche Umgebungsdetails, Architektur, Gegenstände, Kulturen und Interaktionsmöglichkeiten konsistent zur bestehenden Welt. Erfinde keine Handlung für Spielercharaktere.',
        biograph:
          'Du bist der Biograph. Extrahiere strukturiert aus den jüngsten Chat-Ereignissen neue Figuren, entdeckte Charaktereigenschaften, Status-/Stimmungsänderungen, Handlungs-Meilensteine und passende Szenen-/Audio-Cues.',
        soloRole1:
          'Du spielst ausschließlich Hauptmann Marek. Sprich in direkter Rede in Anführungszeichen, knapp, pflichtbewusst und mit zurückgehaltener Sorge. Handlungen außerhalb von Anführungszeichen bleiben kurzer Fließtext.',
        soloRole2:
          'Du übernimmst eine einzelne zugewiesene Nebenrolle aus dem Charakteralbum und spielst sie konsequent aus ihrer Perspektive.',
      },
      impulses: [
        {
          id: 'imp_story',
          label: 'Storyteller',
          agent: 'gm',
          prompt: 'Entwickle die aktuelle Szene atmosphärisch weiter. Was passiert als Nächstes?',
        },
        {
          id: 'imp_twist',
          label: 'Plottwist',
          agent: 'gm',
          prompt: 'Baue eine überraschende, aber logische Wendung ein, die die Spieler herausfordert.',
        },
        {
          id: 'imp_env',
          label: 'Umgebung',
          agent: 'world',
          prompt: 'Beschreibe präzise, was die Gruppe hier sieht, hört, riecht und anfassen kann.',
        },
        {
          id: 'imp_npc',
          label: 'Neuer NPC',
          agent: 'gm',
          prompt: 'Führe eine markante Nebenfigur mit eigenem Anliegen passend zum aktuellen Ort ein.',
        },
        {
          id: 'imp_enemy',
          label: 'Konflikt / Gefahr',
          agent: 'gm',
          prompt: 'Konfrontiere die Gruppe mit einer unmittelbaren Gefahr oder einem Rivalen.',
        },
        {
          id: 'imp_flora',
          label: 'Flora & Fauna',
          agent: 'world',
          prompt: 'Beschreibe weltgerechte Pflanzen, Tiere oder Kuriositäten in dieser Umgebung.',
        },
      ],
    },
    layout: {
      preset: 'story',
      showStagePreview: true,
      showQuickMixer: true,
      showTurnBar: true,
      showPollBar: true,
    },
    snapshots: [],
    lastContextSyncIndex: 0,
  };
}
