import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CivilizationPanel, type CivTab } from './components/CivilizationPanel';
import { GameHud } from './components/GameHud';
import { SkillPanel } from './components/SkillPanel';
import { SlaveOverseerWidget } from './components/SlaveOverseerWidget';
import { FeudalHubPanel, type FeudalTab } from './components/FeudalHubPanel';
import { GameOverModal, GuideModal, InviteModal, PauseModal } from './components/StatusModals';
import { TalentMarketPanel, type TalentCategoryFilter } from './components/TalentMarketPanel';
import { TitleScreen, type SavedProgressInfo } from './components/TitleScreen';
import { TribePanel } from './components/TribePanel';
import { WorldMapModal } from './components/WorldMapModal';
import { StorybookSceneOverlay, type PlayableFeudalScene } from './components/StorybookSceneOverlay';
import { PalaceWorkDrawer, type PalaceDrawerState } from './components/PalaceWorkDrawer';
import { PalaceDefenseDrawer } from './components/PalaceDefenseDrawer';
import { Palace3DViewport } from './components/Palace3DViewport';
import { IslandRenderer } from './game/renderer';
import {
  getPalaceImageLoadStatus,
  renderCityInteriorScene,
  renderPalaceInteriorScene,
  renderPalaceRoomDetailScene,
  renderStorybookWorldScene,
  type PlayableCamera,
} from './game/feudalPlayableRenderer';
import {
  clampPalaceRoomPoint,
  PALACE_ROOM_SPEC_MAP,
  type PalaceRoomId,
} from './game/palaceLayout';
import {
  createInitialPalaceCombatState,
  emperorSwingAttack,
  getClosedGateIds,
  repairPalaceGate,
  setPalaceGuardAssignment,
  startPalaceDrill,
  startRealPalaceRebellion,
  stepPalaceCombat,
  stopPalaceDrill,
  togglePalaceGate,
  type PalaceCombatState,
  type PalacePostId,
} from './game/palaceCombat';
import {
  CITY_INTERIOR_H,
  CITY_INTERIOR_W,
  clampPalacePosition,
  clampStorybookPosition,
  findClickedCityOnWorld,
  findNearbyCityOnWorld,
  getPalaceRoomAt,
  getStorybookCityRoute,
  getStorybookTerrainAt,
  PALACE_GATES,
  PALACE_INTERIOR_H,
  PALACE_INTERIOR_W,
  PALACE_ROOMS,
  PALACE_SPAWN_POS,
  STORYBOOK_CITY_MAP,
  STORYBOOK_EXPORT_START,
  STORYBOOK_PALACE_POINT,
  STORYBOOK_WORLD_H,
  STORYBOOK_WORLD_W,
  type InteriorInteractable,
  type PalaceGateId,
  type PlayableCityId,
  type StorybookTerrainInfo,
} from './game/storybookMap';
import { getRoadBonuses, isSlaveryAbolishedEra } from './shared/feudal';
import { ensureInnerCourtState } from './shared/innerCourt';
import { getCanalAggregateBonuses, getTechBonuses, getTopographyAt } from './shared/systems';
import {
  BUILD_COSTS,
  buildMultiplayerInviteUrls,
  canCraftWithSkills,
  clampToWalkableIsland,
  CRAFT_ITEM_GUIDES,
  distanceBetween,
  getTerrainAt,
  hasInventoryCost,
  PROFESSION_DEFINITIONS,
  SHIP_DEFINITIONS,
} from './shared/rules';
import type {
  ClientWsMessage,
  CraftAction,
  Enemy,
  GameScreenState,
  Gender,
  Inventory,
  IslandState,
  IslandSummary,
  MarriageProposal,
  Player,
  ResourceNode,
  ServerWsMessage,
} from './shared/types';
import { soundEngine } from './utils/audio';

interface SavedIslandRecord {
  playerId: string;
  islandId: string;
  name: string;
  gender: Gender;
  savedAt: number;
  island: IslandState;
}

function normalizeIslandKey(rawIslandId: string): string {
  return (rawIslandId || 'main').trim().toLowerCase().slice(0, 32) || 'main';
}

function getSaveStorageKey(rawIslandId: string): string {
  return `castaway_save_v1_${normalizeIslandKey(rawIslandId)}`;
}

function getAutoResumeKey(rawIslandId: string): string {
  return `castaway_auto_resume_${normalizeIslandKey(rawIslandId)}`;
}

function loadSavedRecord(rawIslandId: string): SavedIslandRecord | null {
  try {
    const raw = localStorage.getItem(getSaveStorageKey(rawIslandId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedIslandRecord>;
    if (
      !parsed ||
      typeof parsed.playerId !== 'string' ||
      !parsed.island ||
      typeof parsed.island !== 'object' ||
      !parsed.island.civilization ||
      !parsed.island.players
    ) {
      return null;
    }
    return {
      playerId: parsed.playerId,
      islandId: normalizeIslandKey(parsed.islandId || rawIslandId),
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : '威爾遜',
      gender: parsed.gender === 'female' ? 'female' : 'male',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      island: parsed.island,
    };
  } catch {
    return null;
  }
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const initialIsland = params.get('island') || 'main';
  const autostart = params.get('autostart') === '1';
  const initialSaved = loadSavedRecord(initialIsland);

  const [screen, setScreen] = useState<GameScreenState>('title');
  const [name, setName] = useState<string>(() => {
    if (initialSaved?.name) return initialSaved.name;
    const legacyIsland = localStorage.getItem('castaway_island_id');
    const legacyName = localStorage.getItem('castaway_name');
    if (legacyIsland && normalizeIslandKey(legacyIsland) === normalizeIslandKey(initialIsland) && legacyName) {
      return legacyName;
    }
    return '威爾遜';
  });
  const [gender, setGender] = useState<Gender>(() => {
    if (initialSaved?.gender) return initialSaved.gender;
    const legacyGender = localStorage.getItem('castaway_gender');
    return legacyGender === 'female' ? 'female' : 'male';
  });
  const [islandId, setIslandId] = useState<string>(initialIsland);
  const [savedRecord, setSavedRecord] = useState<SavedIslandRecord | null>(initialSaved);
  const [summary, setSummary] = useState<IslandSummary | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);

  const [island, setIsland] = useState<IslandState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [nearestNode, setNearestNode] = useState<ResourceNode | null>(null);
  const [nearestPlayer, setNearestPlayer] = useState<Player | null>(null);
  const [nearestEnemy, setNearestEnemy] = useState<Enemy | null>(null);
  const [notice, setNotice] = useState<{ level: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [muted, setMuted] = useState(false);
  const [tribeOpen, setTribeOpen] = useState(false);
  const [skillOpen, setSkillOpen] = useState(false);
  const [civOpen, setCivOpen] = useState(false);
  const [civTab, setCivTab] = useState<CivTab>('eras');
  const [talentOpen, setTalentOpen] = useState(false);
  const [talentInitialFilter, setTalentInitialFilter] = useState<TalentCategoryFilter>('all');
  const [feudalOpen, setFeudalOpen] = useState(false);
  const [feudalInitialTab, setFeudalInitialTab] = useState<FeudalTab>('court');
  const [worldMapOpen, setWorldMapOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [placingBuild, setPlacingBuild] = useState<CraftAction | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [respawning, setRespawning] = useState(false);
  const [respawnError, setRespawnError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<IslandRenderer>(new IslandRenderer());
  const wsRef = useRef<WebSocket | null>(null);
  const islandRef = useRef<IslandState | null>(null);
  const playerIdRef = useRef<string | null>(null);
  const screenRef = useRef<GameScreenState>('title');
  const keysRef = useRef<Set<string>>(new Set());
  const chatFocusedRef = useRef<boolean>(false);
  const targetPointRef = useRef<{ x: number; y: number } | null>(null);
  const pendingGatherNodeIdRef = useRef<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastMoveSentRef = useRef<number>(0);
  const lastLocalMoveAtRef = useRef<number>(0);
  const lastOfflineNoticeRef = useRef<number>(0);
  const manualCloseRef = useRef<boolean>(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const lastPersistAtRef = useRef<number>(0);
  const placingBuildRef = useRef<CraftAction | null>(null);
  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const respawnPendingRef = useRef<boolean>(false);
  const respawnTimeoutRef = useRef<number | null>(null);

  // Playable Feudal Storybook World / Walkable City / Walkable Palace Scene State
  const [feudalScene, setFeudalScene] = useState<PlayableFeudalScene>('world');
  const [activeCityId, setActiveCityId] = useState<PlayableCityId>('capital');
  const [storybookTerrain, setStorybookTerrain] = useState<StorybookTerrainInfo>(() =>
    getStorybookTerrainAt(STORYBOOK_EXPORT_START.x, STORYBOOK_EXPORT_START.y)
  );
  const [nearbyWorldCityId, setNearbyWorldCityId] = useState<PlayableCityId | null>('capital');
  const [activeInteractable, setActiveInteractable] = useState<InteriorInteractable | null>(null);
  const [palaceRoomName, setPalaceRoomName] = useState<string | null>('中央玉階庭院');
  const [palaceRoomId, setPalaceRoomId] = useState<PalaceRoomId>('courtyard');
  const [palaceViewMode, setPalaceViewMode] = useState<'map' | 'detail' | '3d'>('map');
  const [palaceRoomPosPct, setPalaceRoomPosPct] = useState<{ x: number; y: number } | null>(null);
  const [palaceZoomMode, setPalaceZoomMode] = useState<'walk' | 'overview'>('walk');
  const [palaceDrawer, setPalaceDrawer] = useState<PalaceDrawerState | null>(null);
  const [palaceDefenseOpen, setPalaceDefenseOpen] = useState<boolean>(false);
  const [palaceBlockedHint, setPalaceBlockedHint] = useState<string | null>(null);
  const [palaceImageStatus, setPalaceImageStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [palaceCombatRevision, setPalaceCombatRevision] = useState<number>(0);
  const [palaceCombatHud, setPalaceCombatHud] = useState<{
    active: boolean;
    defenders: number;
    attackers: number;
    emperorHp: number;
    emperorMaxHp: number;
    lastLog: string | null;
  }>({ active: false, defenders: 0, attackers: 0, emperorHp: 180, emperorMaxHp: 180, lastLog: null });
  const [overlayPos, setOverlayPos] = useState<{ x: number; y: number }>(STORYBOOK_EXPORT_START);

  const feudalSceneRef = useRef<PlayableFeudalScene>('world');
  const activeCityIdRef = useRef<PlayableCityId>('capital');
  const palaceZoomModeRef = useRef<'walk' | 'overview'>('walk');
  const palaceViewModeRef = useRef<'map' | 'detail' | '3d'>('map');
  const palaceRoomIdRef = useRef<PalaceRoomId>('courtyard');
  const palaceRoomPosRef = useRef<{ x: number; y: number; facing: number; moving: boolean }>({
    x: 50,
    y: 56,
    facing: 1,
    moving: false,
  });
  const palaceRoomTargetRef = useRef<{ x: number; y: number } | null>(null);
  const palaceDoorCooldownRef = useRef<number>(0);
  const palaceCombatRef = useRef<PalaceCombatState>(createInitialPalaceCombatState());
  const palaceBlockedRef = useRef<{ text: string; until: number } | null>(null);
  const scenePosRef = useRef<{ x: number; y: number; facing: number; moving: boolean }>({
    x: STORYBOOK_EXPORT_START.x,
    y: STORYBOOK_EXPORT_START.y,
    facing: 1,
    moving: false,
  });
  const sceneTargetRef = useRef<{ x: number; y: number } | null>(null);
  const palaceWaypointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const sceneCamRef = useRef<PlayableCamera>({
    x: STORYBOOK_EXPORT_START.x,
    y: STORYBOOK_EXPORT_START.y,
    zoom: 0.72,
  });
  const sceneInteractRef = useRef<InteriorInteractable | null>(null);
  const lastSceneUiRef = useRef<number>(0);

  useEffect(() => {
    feudalSceneRef.current = feudalScene;
  }, [feudalScene]);
  useEffect(() => {
    activeCityIdRef.current = activeCityId;
  }, [activeCityId]);
  useEffect(() => {
    palaceZoomModeRef.current = palaceZoomMode;
  }, [palaceZoomMode]);
  useEffect(() => {
    palaceViewModeRef.current = palaceViewMode;
  }, [palaceViewMode]);
  useEffect(() => {
    palaceRoomIdRef.current = palaceRoomId;
  }, [palaceRoomId]);

  const handleTouchMoveInput = useCallback((dir: 'up' | 'down' | 'left' | 'right', pressed: boolean) => {
    const keyMap = { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright' } as const;
    const key = keyMap[dir];
    if (pressed) {
      keysRef.current.add(key);
      sceneTargetRef.current = null;
      palaceRoomTargetRef.current = null;
      palaceWaypointsRef.current = [];
      targetPointRef.current = null;
    } else {
      keysRef.current.delete(key);
    }
  }, []);

  const handlePalaceAttack = useCallback(() => {
    const c = palaceCombatRef.current;
    emperorSwingAttack(c, scenePosRef.current.x, scenePosRef.current.y, scenePosRef.current.facing);
    setPalaceCombatRevision((r) => r + 1);
  }, []);

  useEffect(() => {
    placingBuildRef.current = placingBuild;
  }, [placingBuild]);

  useEffect(() => {
    document.body.dataset.state = screen;
    screenRef.current = screen;
  }, [screen]);

  const persistIslandToStorage = useCallback(() => {
    const curIsland = islandRef.current;
    const curPlayerId = playerIdRef.current;
    if (!curIsland || !curPlayerId) return;
    const me = curIsland.players[curPlayerId];
    const cleanKey = normalizeIslandKey(curIsland.id);
    const record: SavedIslandRecord = {
      playerId: curPlayerId,
      islandId: cleanKey,
      name: me?.name || name.trim() || '威爾遜',
      gender: me?.gender || gender,
      savedAt: Date.now(),
      island: curIsland,
    };
    try {
      localStorage.setItem(getSaveStorageKey(cleanKey), JSON.stringify(record));
      localStorage.setItem(getAutoResumeKey(cleanKey), '1');
      localStorage.setItem('castaway_player_id', curPlayerId);
      localStorage.setItem('castaway_island_id', cleanKey);
      localStorage.setItem('castaway_name', record.name);
      localStorage.setItem('castaway_gender', record.gender);
    } catch {
      // ignore storage quota errors
    }
  }, [gender, name]);

  useEffect(() => {
    if (screen !== 'title') return;
    const record = loadSavedRecord(islandId);
    setSavedRecord(record);
    if (record) {
      setName(record.name);
      setGender(record.gender);
    }
  }, [islandId, screen]);

  useEffect(() => {
    if (screen !== 'playing' && screen !== 'paused') return;
    persistIslandToStorage();
    const saveTimer = window.setInterval(() => {
      persistIslandToStorage();
    }, 5000);
    const flushSave = () => {
      persistIslandToStorage();
    };
    window.addEventListener('beforeunload', flushSave);
    window.addEventListener('pagehide', flushSave);
    return () => {
      window.clearInterval(saveTimer);
      window.removeEventListener('beforeunload', flushSave);
      window.removeEventListener('pagehide', flushSave);
    };
  }, [persistIslandToStorage, screen]);

  const showNotice = useCallback((level: 'info' | 'success' | 'error', text: string) => {
    setNotice({ level, text });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3500);
  }, []);

  useEffect(() => {
    if (screen !== 'title') return;
    let active = true;
    const fetchSummary = async () => {
      try {
        const cleanId = (islandId || 'main').trim() || 'main';
        const res = await fetch(`/api/island/${encodeURIComponent(cleanId)}`);
        if (res.ok && active) {
          const data = (await res.json()) as IslandSummary;
          setSummary(data);
        }
      } catch {
        // ignore transient poll error
      }
    };
    fetchSummary();
    const timer = window.setInterval(fetchSummary, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [screen, islandId]);

  const sendWs = useCallback((msg: ClientWsMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    } else if (msg.type !== 'move' && screenRef.current === 'playing') {
      const now = Date.now();
      if (now - lastOfflineNoticeRef.current > 1200) {
        lastOfflineNoticeRef.current = now;
        showNotice('error', '⏳ 伺服器重連中，請稍候再操作…');
      }
    }
  }, [showNotice]);

  const joinIsland = useCallback(
    (overrideName?: string, overrideGender?: Gender, isAutoReconnect = false) => {
      const chosenName = (overrideName ?? name).trim();
      if (!chosenName) {
        setTitleError('請輸入求生者名稱再登島');
        return;
      }
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      manualCloseRef.current = false;
      setTitleError(null);
      if (!isAutoReconnect) {
        setConnecting(true);
      }

      if (wsRef.current) {
        const oldWs = wsRef.current;
        wsRef.current = null;
        oldWs.onclose = null;
        oldWs.onerror = null;
        oldWs.close();
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      const cleanIsland = normalizeIslandKey(islandId);
      const savedRecordForIsland = loadSavedRecord(cleanIsland);
      const legacySavedIsland = localStorage.getItem('castaway_island_id');
      const legacySavedPlayerId = localStorage.getItem('castaway_player_id');
      const reconnectPlayerId =
        playerIdRef.current ||
        savedRecordForIsland?.playerId ||
        (legacySavedIsland && normalizeIslandKey(legacySavedIsland) === cleanIsland && legacySavedPlayerId
          ? legacySavedPlayerId
          : undefined);
      const snapshotToSend =
        (isAutoReconnect && islandRef.current ? islandRef.current : null) ?? savedRecordForIsland?.island;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'join',
            islandId: cleanIsland,
            name: chosenName,
            gender: overrideGender ?? gender,
            playerId: reconnectPlayerId,
            savedIsland: snapshotToSend,
          } satisfies ClientWsMessage)
        );
      };

      ws.onerror = () => {
        setWsConnected(false);
        if (!isAutoReconnect) {
          setConnecting(false);
          setTitleError('連線至孤島伺服器失敗，請重試');
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        setConnecting(false);
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (
          !manualCloseRef.current &&
          (screenRef.current === 'playing' || screenRef.current === 'paused')
        ) {
          persistIslandToStorage();
          const attempt = reconnectAttemptRef.current;
          reconnectAttemptRef.current = Math.min(attempt + 1, 8);
          const delayMs = Math.min(1000 + attempt * 800, 4000);
          if (attempt === 0) {
            showNotice('info', '重連中…');
          }
          reconnectTimerRef.current = window.setTimeout(() => {
            if (!manualCloseRef.current && (screenRef.current === 'playing' || screenRef.current === 'paused')) {
              const latestSaved = loadSavedRecord(cleanIsland);
              joinIsland(latestSaved?.name || chosenName, latestSaved?.gender || overrideGender || gender, true);
            }
          }, delayMs);
        }
      };

      ws.onmessage = (ev) => {
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(ev.data) as ServerWsMessage;
        } catch {
          return;
        }

        if (msg.type === 'init') {
          setWsConnected(true);
          const wasReconnecting = isAutoReconnect || reconnectAttemptRef.current > 0;
          reconnectAttemptRef.current = 0;
          playerIdRef.current = msg.playerId;
          islandRef.current = msg.island;
          lastPersistAtRef.current = Date.now();
          persistIslandToStorage();
          const initMe = msg.island.players[msg.playerId];
          if (initMe && !wasReconnecting) {
            rendererRef.current.camX = initMe.x;
            rendererRef.current.camY = initMe.y;
          }
          targetPointRef.current = null;
          lastLocalMoveAtRef.current = 0;
          setPlayerId(msg.playerId);
          setIsland(msg.island);
          setConnecting(false);
          if (initMe?.alive) {
            respawnPendingRef.current = false;
            if (respawnTimeoutRef.current !== null) {
              window.clearTimeout(respawnTimeoutRef.current);
              respawnTimeoutRef.current = null;
            }
            setRespawning(false);
            setRespawnError(null);
          }
          if (wasReconnecting && screenRef.current === 'paused') {
            setNotice(null);
          } else if (wasReconnecting && screenRef.current === 'gameover' && initMe && !initMe.alive) {
            showNotice('info', '已重新連線，請點「重新登島」復活。');
          } else {
            screenRef.current = 'playing';
            setScreen('playing');
            document.body.dataset.state = 'playing';
            if (wasReconnecting) {
              setNotice(null);
            } else {
              soundEngine.playSplash();
            }
          }
          if (!wasReconnecting && document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          keysRef.current.clear();
        } else if (msg.type === 'player:joined') {
          if (islandRef.current) {
            const next: IslandState = {
              ...islandRef.current,
              players: { ...islandRef.current.players, [msg.player.id]: msg.player },
              messages: msg.message
                ? [...islandRef.current.messages, msg.message].slice(-60)
                : islandRef.current.messages,
            };
            islandRef.current = next;
            setIsland(next);
            rendererRef.current.spawnParticles(msg.player.x, msg.player.y, 12, '#A7CED6', 'circle', 60);
          }
        } else if (msg.type === 'player:left') {
          if (islandRef.current) {
            const playersCopy = { ...islandRef.current.players };
            delete playersCopy[msg.playerId];
            const next: IslandState = {
              ...islandRef.current,
              players: playersCopy,
              messages: msg.message
                ? [...islandRef.current.messages, msg.message].slice(-60)
                : islandRef.current.messages,
            };
            islandRef.current = next;
            setIsland(next);
          }
        } else if (msg.type === 'player:moved') {
          if (islandRef.current && islandRef.current.players[msg.playerId]) {
            islandRef.current.players[msg.playerId] = {
              ...islandRef.current.players[msg.playerId],
              x: msg.x,
              y: msg.y,
              vx: msg.vx,
              vy: msg.vy,
              facing: msg.facing,
            };
          }
        } else if (msg.type === 'state:sync') {
          const myId = playerIdRef.current;
          const prevMe = myId ? islandRef.current?.players[myId] : undefined;
          const incomingMe = myId ? msg.island.players[myId] : undefined;
          const hasRecentLocalMove =
            keysRef.current.size > 0 ||
            targetPointRef.current !== null ||
            performance.now() - lastLocalMoveAtRef.current < 1800;
          if (
            prevMe &&
            incomingMe &&
            hasRecentLocalMove &&
            prevMe.alive &&
            incomingMe.alive &&
            prevMe.isSailing === incomingMe.isSailing
          ) {
            msg.island.players[myId!] = {
              ...incomingMe,
              x: prevMe.x,
              y: prevMe.y,
              vx: prevMe.vx,
              vy: prevMe.vy,
              facing: prevMe.facing,
            };
          } else if (prevMe && incomingMe && (prevMe.isSailing !== incomingMe.isSailing || !incomingMe.alive)) {
            targetPointRef.current = null;
          }
          islandRef.current = msg.island;
          setIsland(msg.island);
          if (Date.now() - lastPersistAtRef.current >= 1500) {
            lastPersistAtRef.current = Date.now();
            persistIslandToStorage();
          }

          if (incomingMe?.alive) {
            if (respawnPendingRef.current) {
              respawnPendingRef.current = false;
              setRespawning(false);
              setRespawnError(null);
              if (respawnTimeoutRef.current !== null) {
                window.clearTimeout(respawnTimeoutRef.current);
                respawnTimeoutRef.current = null;
              }
            }
            if (screenRef.current === 'gameover') {
              screenRef.current = 'playing';
              document.body.dataset.state = 'playing';
              setScreen('playing');
            }
          } else if (
            incomingMe &&
            !incomingMe.alive &&
            screenRef.current === 'playing' &&
            !respawnPendingRef.current
          ) {
            screenRef.current = 'gameover';
            document.body.dataset.state = 'gameover';
            setRespawnError(null);
            setRespawning(false);
            setScreen('gameover');
          }
        } else if (msg.type === 'chat:message') {
          soundEngine.playChat();
          const kind = msg.message.kind;
          if (kind === 'wedding' || kind === 'birth' || kind === 'history') {
            soundEngine.playWedding();
            showNotice('success', msg.message.text);
          } else if (kind === 'skill' || kind === 'war') {
            soundEngine.playCraft();
            showNotice(kind === 'war' ? 'error' : 'success', msg.message.text);
          } else if (kind === 'environment' || kind === 'coop') {
            showNotice('info', msg.message.text);
          }
        } else if (msg.type === 'proposal:received') {
          soundEngine.playWedding();
          setTribeOpen(true);
          showNotice('info', `${msg.proposal.fromName} 向你提出了求婚！請在部落面板回應。`);
        } else if (msg.type === 'notice') {
          if (msg.level === 'error') {
            soundEngine.playError();
            if (respawnPendingRef.current) {
              respawnPendingRef.current = false;
              if (respawnTimeoutRef.current !== null) {
                window.clearTimeout(respawnTimeoutRef.current);
                respawnTimeoutRef.current = null;
              }
              setRespawning(false);
              setRespawnError(msg.text);
            }
          } else if (msg.level === 'success') {
            soundEngine.playCraft();
          }
          showNotice(msg.level, msg.text);
        }
      };
    },
    [gender, islandId, name, persistIslandToStorage, showNotice]
  );

  useEffect(() => {
    const shouldAutoResume =
      Boolean(initialSaved) && localStorage.getItem(getAutoResumeKey(initialIsland)) === '1';
    if (autostart || shouldAutoResume) {
      const existing = loadSavedRecord(islandId);
      joinIsland(existing?.name || '威爾遜', existing?.gender || 'male');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const triggerGatherNode = useCallback(
    (node: ResourceNode) => {
      sendWs({ type: 'gather', nodeId: node.id });
      const color =
        node.kind === 'spring' || node.kind === 'fish'
          ? '#7DD3FC'
          : node.kind === 'berry' || node.kind === 'flower'
            ? '#FB7185'
            : '#D4A373';
      rendererRef.current.spawnParticles(node.x, node.y, 8, color, 'circle', 65);
      if (node.kind === 'spring' || node.kind === 'fish') soundEngine.playSplash();
      else soundEngine.playGather();
    },
    [sendWs]
  );

  const handleGatherNearest = useCallback(() => {
    const curIsland = islandRef.current;
    const myId = playerIdRef.current;
    if (!curIsland || !myId) return;
    const me = curIsland.players[myId];
    if (!me || !me.alive) return;

    let best: ResourceNode | null = null;
    let bestDist = 200;
    for (const node of curIsland.resources) {
      if (node.amount <= 0) continue;
      const d = distanceBetween(me.x, me.y, node.x, node.y);
      if (d < bestDist) {
        bestDist = d;
        best = node;
      }
    }
    if (best) {
      triggerGatherNode(best);
    } else {
      showNotice('info', '附近沒有可採摘的資源，請走近目標或直接點擊畫面上的樹、漿果、花朵與礦岩！');
    }
  }, [showNotice, triggerGatherNode]);

  const handleAttackNearest = useCallback(() => {
    const curIsland = islandRef.current;
    const myId = playerIdRef.current;
    if (!curIsland || !myId) return;
    const me = curIsland.players[myId];
    if (!me || !me.alive) return;

    let best: Enemy | null = null;
    let bestDist = 140;
    for (const enemy of curIsland.enemies) {
      if (enemy.hp <= 0) continue;
      const d = distanceBetween(me.x, me.y, enemy.x, enemy.y);
      if (d < bestDist) {
        bestDist = d;
        best = enemy;
      }
    }
    sendWs({ type: 'attack', enemyId: best?.id });
    if (best) {
      rendererRef.current.spawnParticles(best.x, best.y, 10, '#EF4444', 'spark', 80);
      soundEngine.playGather();
    } else {
      rendererRef.current.spawnParticles(me.x + Math.cos(me.facing) * 20, me.y + Math.sin(me.facing) * 20, 4, '#EFE3C8', 'circle', 40);
    }
  }, [sendWs]);

  const executeCraft = useCallback(
    (action: CraftAction, coords?: { x: number; y: number }) => {
      if (coords) {
        sendWs({ type: 'craft', action, x: coords.x, y: coords.y });
      } else {
        sendWs({ type: 'craft', action });
      }
      soundEngine.playCraft();
      const me = playerIdRef.current ? islandRef.current?.players[playerIdRef.current] : null;
      const fx = coords?.x ?? me?.x;
      const fy = coords?.y ?? me?.y;
      if (typeof fx === 'number' && typeof fy === 'number') {
        rendererRef.current.spawnParticles(fx, fy, 12, '#F6C445', 'spark', 75);
      }
    },
    [sendWs]
  );

  const handleCraft = useCallback(
    (action: CraftAction) => {
      const placeable = new Set<CraftAction>([
        'shelter',
        'campfire',
        'fire_pit',
        'slave_camp',
        'water_collector',
        'crock_pot',
        'science_machine',
        'lighthouse',
        'shipyard',
        'fish_trap',
      ]);
      const curIsland = islandRef.current;
      const me = playerIdRef.current ? curIsland?.players[playerIdRef.current] : null;
      if (placeable.has(action) && curIsland && me?.alive) {
        const skillCheck = canCraftWithSkills(me.skills, action);
        if (!skillCheck.ok) {
          soundEngine.playError();
          showNotice('error', skillCheck.reason || '技能等級不足，請先累積經驗升級技能');
          return;
        }
        if (action === 'shelter' && curIsland.structures.shelterLevel >= 3) {
          showNotice('info', '部落木屋已達到最高 Lv.3！');
          return;
        }
        if (action === 'science_machine' && curIsland.structures.scienceBuilt) {
          showNotice('info', '科學機器已建造完成！');
          return;
        }
        if (action === 'crock_pot' && curIsland.structures.crockPotBuilt) {
          showNotice('info', '營地已經有烹飪鍋了！');
          return;
        }
        if (action === 'lighthouse' && curIsland.structures.lighthouseBuilt) {
          showNotice('info', '部落燈塔已矗立並點亮整片營地！');
          return;
        }
        if (action === 'shipyard' && curIsland.structures.shipyardLevel >= 3) {
          showNotice('info', '海岸造船塢已達到最高 Lv.3！');
          return;
        }
        if (action === 'slave_camp' && curIsland.structures.slaveCampBuilt) {
          showNotice('info', '每座島嶼限建 1 座「奴隸所」，本島奴隸所已建成！');
          return;
        }
        const cost = BUILD_COSTS[action];
        if (!hasInventoryCost(me.inventory, cost)) {
          const itemLabels: Partial<Record<keyof Inventory, string>> = {
            wood: '原木',
            twigs: '樹枝',
            grass: '乾草',
            stone: '石塊',
            flint: '燧石',
            iron: '鐵礦',
            coal: '煤炭',
            gold: '金礦',
            flowers: '花瓣',
            food: '生食材',
            cookedFood: '料理',
            water: '淡水',
          };
          const missing = (Object.entries(cost) as Array<[keyof Inventory, number]>)
            .map(([k, req]) => {
              const have = me.inventory[k] ?? 0;
              return have < req ? `${itemLabels[k] ?? k} ${req - have}` : null;
            })
            .filter(Boolean);
          soundEngine.playError();
          showNotice('error', `材料不足：還缺 ${missing.join('、')}`);
          return;
        }
        setCivOpen(false);
        setTalentOpen(false);
        setFeudalOpen(false);
        setTribeOpen(false);
        setSkillOpen(false);
        setGuideOpen(false);
        setInviteOpen(false);
        placingBuildRef.current = action;
        setPlacingBuild(action);
        if (!pointerWorldRef.current) {
          pointerWorldRef.current = { x: me.x + 56, y: me.y + 12 };
        }
        return;
      }
      executeCraft(action);
    },
    [executeCraft, showNotice]
  );

  const handleConsume = useCallback(
    (item: 'food' | 'cooked' | 'salve' | 'water' | 'rest') => {
      const curIsland = islandRef.current;
      const me = playerIdRef.current ? curIsland?.players[playerIdRef.current] : null;
      if (me) {
        if (item === 'food' && me.hunger >= 99.5) {
          showNotice('info', '飽食度已滿（100），不用再吃生食了。');
          return;
        }
        if (item === 'water' && me.thirst >= 99.5) {
          showNotice('info', '飲水度已滿（100），不用再喝水了。');
          return;
        }
        if (item === 'cooked' && me.hunger >= 99.5 && me.hp >= me.maxHp - 0.5 && me.sanity >= 99.5) {
          showNotice('info', '飽食、生命與理智皆已滿，不用享用料理。');
          return;
        }
        if (item === 'salve' && me.hp >= me.maxHp - 0.5 && me.sanity >= 99.5) {
          showNotice('info', '生命與理智已滿，不用使用草藥膏。');
          return;
        }
      }
      sendWs({ type: 'consume', item });
      soundEngine.playConsume();
    },
    [sendWs, showNotice]
  );

  const enterStorybookCity = useCallback((cityId: PlayableCityId) => {
    setActiveCityId(cityId);
    activeCityIdRef.current = cityId;
    setFeudalScene('city');
    feudalSceneRef.current = 'city';
    scenePosRef.current = { x: 800, y: 920, facing: 1, moving: false };
    sceneTargetRef.current = null;
    setActiveInteractable(null);
    showNotice('info', `已步入「${STORYBOOK_CITY_MAP[cityId].name}」城內街道（可沿街拜訪市集、農田、兵營與官署）`);
  }, [showNotice]);

  const enterStorybookPalace = useCallback(() => {
    setActiveCityId('capital');
    activeCityIdRef.current = 'capital';
    setFeudalScene('palace');
    feudalSceneRef.current = 'palace';
    setPalaceViewMode('map');
    palaceViewModeRef.current = 'map';
    scenePosRef.current = { x: PALACE_SPAWN_POS.x, y: PALACE_SPAWN_POS.y, facing: 1, moving: false };
    sceneTargetRef.current = null;
    palaceWaypointsRef.current = [];
    setPalaceRoomId('courtyard');
    palaceRoomIdRef.current = 'courtyard';
    setPalaceRoomName('中央玉階庭院');
    setActiveInteractable(null);
    setPalaceDrawer(null);
    showNotice('info', '已步入「皇宮內廷」：共 15 處分區，可步行穿梭或點「進入殿內近景」');
  }, [showNotice]);

  const enterPalaceRoomDetail = useCallback(
    (roomId: PalaceRoomId, spawnOverride?: { x: number; y: number }) => {
      const spec = PALACE_ROOM_SPEC_MAP[roomId];
      const mapRoom = PALACE_ROOMS.find((r) => r.id === roomId);
      setActiveCityId('capital');
      activeCityIdRef.current = 'capital';
      setFeudalScene('palace');
      feudalSceneRef.current = 'palace';
      setPalaceRoomId(roomId);
      palaceRoomIdRef.current = roomId;
      setPalaceRoomName(spec.name);
      setPalaceViewMode('detail');
      palaceViewModeRef.current = 'detail';
      const sx = spawnOverride?.x ?? spec.spawnX;
      const sy = spawnOverride?.y ?? spec.spawnY;
      palaceRoomPosRef.current = { x: sx, y: sy, facing: 1, moving: false };
      palaceRoomTargetRef.current = null;
      palaceDoorCooldownRef.current = performance.now() + 700;
      setPalaceRoomPosPct({ x: sx, y: sy });
      if (mapRoom) {
        scenePosRef.current = {
          x: mapRoom.walkTargetX,
          y: mapRoom.walkTargetY,
          facing: 1,
          moving: false,
        };
      }
      setPalaceDrawer(null);
      setActiveInteractable(null);
    },
    []
  );

  const enterPalaceRoom3D = useCallback(
    (roomId: 'throne' | 'bedchamber') => {
      const spec = PALACE_ROOM_SPEC_MAP[roomId];
      setActiveCityId('capital');
      activeCityIdRef.current = 'capital';
      setFeudalScene('palace');
      feudalSceneRef.current = 'palace';
      setPalaceRoomId(roomId);
      palaceRoomIdRef.current = roomId;
      setPalaceRoomName(spec.name);
      setPalaceViewMode('3d');
      palaceViewModeRef.current = '3d';
      setPalaceRoomPosPct({ x: spec.spawnX, y: spec.spawnY });
      setPalaceDrawer(null);
      setPalaceDefenseOpen(false);
    },
    []
  );

  const handlePalaceRoomAction = useCallback(
    (roomId: PalaceRoomId) => {
      const spec = PALACE_ROOM_SPEC_MAP[roomId];
      switch (spec.primaryAction) {
        case 'throne':
          setPalaceDrawer({ mode: 'throne' });
          break;
        case 'study':
          setPalaceDrawer({ mode: 'study' });
          break;
        case 'bedchamber':
          setPalaceDrawer({ mode: 'bedchamber' });
          break;
        case 'garden':
          setPalaceDrawer({ mode: 'garden' });
          break;
        case 'inner_court':
          setPalaceDrawer({ mode: 'inner_court' });
          break;
        case 'defense':
          setPalaceDefenseOpen(true);
          break;
        case 'kitchen_rest':
          handleConsume('rest');
          showNotice('success', '御膳房已開爐備膳，聖躬用膳小憩後體力精神回復。');
          break;
        case 'exit_city':
          setPalaceViewMode('map');
          palaceViewModeRef.current = 'map';
          setFeudalScene('city');
          feudalSceneRef.current = 'city';
          scenePosRef.current = { x: 800, y: 390, facing: 1, moving: false };
          sceneTargetRef.current = null;
          palaceWaypointsRef.current = [];
          setPalaceDrawer(null);
          setPalaceDefenseOpen(false);
          break;
      }
    },
    [handleConsume, showNotice]
  );

  const walkToPalaceRoom = useCallback(
    (roomId: PalaceRoomId) => {
      const target = PALACE_ROOMS.find((r) => r.id === roomId);
      const spec = PALACE_ROOM_SPEC_MAP[roomId];
      if (!target) {
        enterPalaceRoomDetail(roomId);
        return;
      }
      if (palaceViewModeRef.current === 'detail') {
        enterPalaceRoomDetail(roomId);
        showNotice('info', `已步入「${spec.name}」殿內近景（人物比例 ×${spec.detailSpriteScale.toFixed(2)}）`);
        return;
      }
      const curX = scenePosRef.current.x;
      const curY = scenePosRef.current.y;
      const inGardenNow = curY >= Math.round(PALACE_INTERIOR_H * 0.605);
      const wantsGarden = roomId === 'garden' || roomId === 'south_corridor' || roomId === 'palace_gate';
      const queue: Array<{ x: number; y: number }> = [];

      // Route smoothly through central courtyard / SW or SE archways instead of colliding with divider wall
      if (inGardenNow !== wantsGarden) {
        const useWest = curX < Math.round(PALACE_INTERIOR_W * 0.5);
        const archX = Math.round(PALACE_INTERIOR_W * (useWest ? 0.365 : 0.645));
        const archY = Math.round(PALACE_INTERIOR_H * 0.585);
        queue.push({ x: archX, y: Math.round(PALACE_INTERIOR_H * (wantsGarden ? 0.51 : 0.635)) });
        queue.push({ x: archX, y: archY });
        queue.push({ x: archX, y: Math.round(PALACE_INTERIOR_H * (wantsGarden ? 0.64 : 0.49)) });
      }
      if (!wantsGarden && (roomId === 'study' || roomId === 'bedchamber' || roomId === 'west_side_hall' || roomId === 'east_side_hall')) {
        queue.push({ x: target.walkTargetX, y: Math.round(PALACE_INTERIOR_H * 0.465) });
      }
      queue.push({ x: target.walkTargetX, y: target.walkTargetY });

      const first = queue.shift() ?? null;
      sceneTargetRef.current = first;
      palaceWaypointsRef.current = queue;
      showNotice('info', `正沿迴廊步行前往「${spec.name}」`);
    },
    [enterPalaceRoomDetail, showNotice]
  );

  const exitToStorybookWorld = useCallback((fromCityId?: PlayableCityId) => {
    const cid = fromCityId ?? activeCityIdRef.current;
    const def = STORYBOOK_CITY_MAP[cid];
    setFeudalScene('world');
    feudalSceneRef.current = 'world';
    setPalaceViewMode('map');
    palaceViewModeRef.current = 'map';
    scenePosRef.current = {
      x: def?.exitX ?? STORYBOOK_EXPORT_START.x,
      y: def?.exitY ?? STORYBOOK_EXPORT_START.y,
      facing: 1,
      moving: false,
    };
    sceneTargetRef.current = null;
    palaceWaypointsRef.current = [];
    setPalaceDrawer(null);
    setActiveInteractable(null);
  }, []);

  const handleTriggerInteriorInteract = useCallback(
    (item: InteriorInteractable) => {
      if (item.action === 'enter_palace') {
        enterStorybookPalace();
      } else if (item.action === 'exit_to_world') {
        exitToStorybookWorld(activeCityIdRef.current);
      } else if (item.action === 'exit_to_city') {
        setFeudalScene('city');
        feudalSceneRef.current = 'city';
        scenePosRef.current = { x: 800, y: 390, facing: 1, moving: false };
        sceneTargetRef.current = null;
        palaceWaypointsRef.current = [];
        setPalaceDrawer(null);
      } else if (item.action === 'open_market') {
        setFeudalInitialTab('market');
        setFeudalOpen(true);
      } else if (item.action === 'open_farm') {
        setFeudalInitialTab('empire');
        setFeudalOpen(true);
      } else if (item.action === 'open_barracks') {
        setFeudalInitialTab('military');
        setFeudalOpen(true);
      } else if (item.action === 'open_housing') {
        setFeudalInitialTab('housing');
        setFeudalOpen(true);
      } else if (item.action === 'open_memorials') {
        if (feudalSceneRef.current === 'palace') {
          setPalaceDrawer({ mode: 'throne' });
        } else {
          setFeudalInitialTab('memorials');
          setFeudalOpen(true);
        }
      } else if (item.action === 'open_cabinet') {
        if (feudalSceneRef.current === 'palace') {
          setPalaceDrawer({ mode: 'study' });
        } else {
          setFeudalInitialTab('cabinet');
          setFeudalOpen(true);
        }
      } else if (item.action === 'talk_minister') {
        if (feudalSceneRef.current === 'palace') {
          setPalaceDrawer({ mode: 'minister', talentId: item.talentId });
        } else {
          setFeudalInitialTab('spy');
          setFeudalOpen(true);
        }
      } else if (item.action === 'rest_palace') {
        handleConsume('rest');
        if (feudalSceneRef.current === 'palace') {
          setPalaceDrawer({ mode: item.id === 'palace_pavilion' ? 'garden' : 'bedchamber' });
        }
        showNotice(
          'success',
          item.id === 'palace_pavilion'
            ? '於御花園飲茶亭品茗歇息，神清氣爽。'
            : '聖躬於乾清寢宮休養，宮內重兵護衛平安無虞。'
        );
      }
    },
    [enterStorybookPalace, exitToStorybookWorld, handleConsume, showNotice]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current === 'title') {
        if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
          if (document.activeElement?.tagName !== 'INPUT') {
            e.preventDefault();
            joinIsland();
          }
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const activeEl = document.activeElement as HTMLElement | null;
      const isTypingTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable || activeEl?.isContentEditable);

      if (!isTypingTarget && chatFocusedRef.current) {
        chatFocusedRef.current = false;
      }

      if (chatFocusedRef.current || isTypingTarget) {
        if (e.key === 'Escape' || e.code === 'Escape') {
          target?.blur();
          activeEl?.blur();
          chatFocusedRef.current = false;
        }
        return;
      }

      const k = e.key.toLowerCase();
      const code = e.code;

      if (k === 'p' || code === 'KeyP' || k === 'escape' || code === 'Escape') {
        if (placingBuildRef.current) {
          e.preventDefault();
          e.stopPropagation();
          placingBuildRef.current = null;
          setPlacingBuild(null);
          showNotice('info', '已取消放置建築');
          return;
        }
        if (inviteOpen) {
          setInviteOpen(false);
          return;
        }
        if (guideOpen) {
          setGuideOpen(false);
          return;
        }
        if (worldMapOpen) {
          setWorldMapOpen(false);
          return;
        }
        if (feudalOpen) {
          setFeudalOpen(false);
          return;
        }
        if (talentOpen) {
          setTalentOpen(false);
          return;
        }
        if (civOpen) {
          setCivOpen(false);
          return;
        }
        if (skillOpen) {
          setSkillOpen(false);
          return;
        }
        if (tribeOpen) {
          setTribeOpen(false);
          return;
        }
        if (screenRef.current === 'playing') {
          setScreen('paused');
          sendWs({ type: 'set_paused', paused: true });
          keysRef.current.clear();
          return;
        }
        if (screenRef.current === 'paused') {
          setScreen('playing');
          sendWs({ type: 'set_paused', paused: false });
          return;
        }
      }

      if (screenRef.current !== 'playing') return;

      const moveCodeMap: Record<string, string> = {
        KeyW: 'w',
        KeyA: 'a',
        KeyS: 's',
        KeyD: 'd',
        ArrowUp: 'arrowup',
        ArrowDown: 'arrowdown',
        ArrowLeft: 'arrowleft',
        ArrowRight: 'arrowright',
      };
      const mappedMove = moveCodeMap[code] ?? (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) ? k : null);

      if (mappedMove) {
        keysRef.current.add(mappedMove);
        targetPointRef.current = null;
        pendingGatherNodeIdRef.current = null;
      } else if (k === 'e' || code === 'KeyE') {
        e.preventDefault();
        handleGatherNearest();
      } else if (k === ' ' || k === 'f' || code === 'Space' || code === 'KeyF') {
        e.preventDefault();
        if (feudalSceneRef.current === 'palace') {
          handlePalaceAttack();
        } else {
          handleAttackNearest();
        }
      } else if (k === 'tab' || code === 'Tab') {
        e.preventDefault();
        setSkillOpen(false);
        setCivOpen(false);
        setTribeOpen((prev) => !prev);
      } else if (k === 'k' || code === 'KeyK') {
        e.preventDefault();
        setTribeOpen(false);
        setCivOpen(false);
        setSkillOpen((prev) => !prev);
      } else if (k === 'c' || code === 'KeyC') {
        e.preventDefault();
        setTribeOpen(false);
        setSkillOpen(false);
        setCivOpen((prev) => !prev);
      } else if (k === 'b' || code === 'KeyB') {
        e.preventDefault();
        sendWs({ type: 'toggle_sailing' });
      } else if (k === 'm' || code === 'KeyM') {
        soundEngine.muted = !soundEngine.muted;
        setMuted(soundEngine.muted);
      } else if (k === 'h' || code === 'KeyH') {
        setGuideOpen((prev) => !prev);
      } else if (k === '1' || code === 'Digit1') handleCraft('campfire');
      else if (k === '2' || code === 'Digit2') handleCraft('shelter');
      else if (k === '3' || code === 'Digit3') handleCraft('water_collector');
      else if (k === '4' || code === 'Digit4') handleCraft('torch');
      else if (k === '5' || code === 'Digit5') handleConsume('food');
      else if (k === '6' || code === 'Digit6') handleConsume('water');
      else if (k === '7' || code === 'Digit7') handleConsume('rest');
      else if (k === '8' || code === 'Digit8') handleConsume('cooked');
      else if (k === '9' || code === 'Digit9') handleConsume('salve');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
      const moveCodeMap: Record<string, string> = {
        KeyW: 'w',
        KeyA: 'a',
        KeyS: 's',
        KeyD: 'd',
        ArrowUp: 'arrowup',
        ArrowDown: 'arrowdown',
        ArrowLeft: 'arrowleft',
        ArrowRight: 'arrowright',
      };
      if (moveCodeMap[e.code]) {
        keysRef.current.delete(moveCodeMap[e.code]);
      }
    };

    const clearHeld = () => {
      keysRef.current.clear();
      chatFocusedRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', clearHeld);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', clearHeld);
    };
  }, [civOpen, feudalOpen, guideOpen, handleAttackNearest, handleConsume, handleCraft, handleGatherNearest, handlePalaceAttack, inviteOpen, joinIsland, sendWs, showNotice, skillOpen, talentOpen, tribeOpen, worldMapOpen]);

  // 60Hz Canvas Simulation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(document.body);

    let rafId = 0;
    let prevTime = performance.now();
    let lastProximityCheck = 0;

    const frame = (now: number) => {
      const rawDt = (now - prevTime) / 1000;
      prevTime = now;
      const dt = Math.min(rawDt, 0.05);
      const timeSec = now / 1000;

      const curIsland = islandRef.current;
      const myId = playerIdRef.current;
      const isPlaying = screenRef.current === 'playing';

      let bestNode: ResourceNode | null = null;
      let bestPlayer: Player | null = null;
      let bestEnemy: Enemy | null = null;

      if (isPlaying && curIsland && myId && curIsland.players[myId]) {
        const me = curIsland.players[myId];
        if (me.alive) {
          let dx = 0;
          let dy = 0;
          const keys = keysRef.current;
          if (keys.has('w') || keys.has('arrowup')) dy -= 1;
          if (keys.has('s') || keys.has('arrowdown')) dy += 1;
          if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
          if (keys.has('d') || keys.has('arrowright')) dx += 1;

          const usingKeyboard = dx !== 0 || dy !== 0;
          if (usingKeyboard) {
            targetPointRef.current = null;
          }

          let clickArriveDist: number | null = null;
          if (!usingKeyboard && targetPointRef.current) {
            const tx = targetPointRef.current.x - me.x;
            const ty = targetPointRef.current.y - me.y;
            const dist = Math.hypot(tx, ty);
            if (dist > 4) {
              dx = tx / dist;
              dy = ty / dist;
              clickArriveDist = dist;
            } else {
              targetPointRef.current = null;
            }
          }

          if (dx !== 0 || dy !== 0) {
            const len = Math.hypot(dx, dy) || 1;
            const sailSpeedBonus =
              me.profession !== 'none' ? PROFESSION_DEFINITIONS[me.profession].sailSpeedBonus : 0;
            const feudalState = curIsland.civilization.feudal;
            const roadSpeedMult = getRoadBonuses(feudalState?.roads).speedMult;
            const techSpeedMult = 1 + getTechBonuses(feudalState?.techLevels).speedBonusPct / 100;
            const canalBonuses = getCanalAggregateBonuses(feudalState?.canals ?? []);
            const topo = getTopographyAt(
              me.x,
              me.y,
              feudalState?.canals ?? [],
              getTerrainAt(me.x, me.y)
            );
            const terrainSpeedMult = topo.blocked ? 0.65 : topo.moveMult;
            const canalGlobalMult = 1 + canalBonuses.speedBonusPct / 100;
            const speed =
              me.isSailing && me.shipTier > 0
                ? (SHIP_DEFINITIONS[me.shipTier as 1 | 2 | 3].speed + sailSpeedBonus) *
                  techSpeedMult *
                  (topo.kind === 'canal' ? 1.15 : 1.0)
                : (me.role === 'baby' ? 155 : 235) *
                  roadSpeedMult *
                  techSpeedMult *
                  terrainSpeedMult *
                  canalGlobalMult;
            const vx = (dx / len) * speed;
            const vy = (dy / len) * speed;

            if (clickArriveDist !== null && speed * dt >= clickArriveDist && targetPointRef.current) {
              const arrived = clampToWalkableIsland(
                targetPointRef.current.x,
                targetPointRef.current.y,
                me.isSailing
              );
              me.x = arrived.x;
              me.y = arrived.y;
              me.vx = 0;
              me.vy = 0;
              me.facing = Math.atan2(vy, vx);
              targetPointRef.current = null;
              lastLocalMoveAtRef.current = now;
              lastMoveSentRef.current = now;
              sendWs({ type: 'move', x: me.x, y: me.y, vx: 0, vy: 0, facing: me.facing });
            } else {
              const clamped = clampToWalkableIsland(me.x + vx * dt, me.y + vy * dt, me.isSailing);
              me.x = clamped.x;
              me.y = clamped.y;
              me.vx = vx;
              me.vy = vy;
              me.facing = Math.atan2(vy, vx);
              lastLocalMoveAtRef.current = now;

              if (now - lastMoveSentRef.current > 50) {
                lastMoveSentRef.current = now;
                sendWs({
                  type: 'move',
                  x: me.x,
                  y: me.y,
                  vx: me.vx,
                  vy: me.vy,
                  facing: me.facing,
                });
              }
            }
          } else if (me.vx !== 0 || me.vy !== 0) {
            me.vx = 0;
            me.vy = 0;
            lastLocalMoveAtRef.current = now;
            lastMoveSentRef.current = now;
            sendWs({ type: 'move', x: me.x, y: me.y, vx: 0, vy: 0, facing: me.facing });
          }

          if (pendingGatherNodeIdRef.current) {
            const pendingNode = curIsland.resources.find(
              (n) => n.id === pendingGatherNodeIdRef.current && n.amount > 0
            );
            if (!pendingNode) {
              pendingGatherNodeIdRef.current = null;
            } else if (distanceBetween(me.x, me.y, pendingNode.x, pendingNode.y) <= 170) {
              pendingGatherNodeIdRef.current = null;
              targetPointRef.current = null;
              me.vx = 0;
              me.vy = 0;
              sendWs({ type: 'move', x: me.x, y: me.y, vx: 0, vy: 0, facing: me.facing });
              triggerGatherNode(pendingNode);
            }
          }

          let minNodeDist = 200;
          for (const node of curIsland.resources) {
            if (node.amount <= 0) continue;
            const d = distanceBetween(me.x, me.y, node.x, node.y);
            if (d < minNodeDist) {
              minNodeDist = d;
              bestNode = node;
            }
          }

          let minPlayerDist = 135;
          for (const other of Object.values(curIsland.players)) {
            if (other.id === me.id) continue;
            const d = distanceBetween(me.x, me.y, other.x, other.y);
            if (d < minPlayerDist) {
              minPlayerDist = d;
              bestPlayer = other;
            }
          }

          let minEnemyDist = 140;
          for (const enemy of curIsland.enemies) {
            if (enemy.hp <= 0) continue;
            const d = distanceBetween(me.x, me.y, enemy.x, enemy.y);
            if (d < minEnemyDist) {
              minEnemyDist = d;
              bestEnemy = enemy;
            }
          }

          if (now - lastProximityCheck > 180) {
            lastProximityCheck = now;
            const bestNodeId = bestNode?.id ?? null;
            const bestNodeAmt = bestNode?.amount ?? 0;
            const bestPlayerId = bestPlayer?.id ?? null;
            const bestEnemyId = bestEnemy?.id ?? null;
            setNearestNode((prev) =>
              prev?.id === bestNodeId && prev?.amount === bestNodeAmt ? prev : bestNode
            );
            setNearestPlayer((prev) => (prev?.id === bestPlayerId ? prev : bestPlayer));
            setNearestEnemy((prev) => (prev?.id === bestEnemyId ? prev : bestEnemy));
          }
        }
      }

      const activeFeudalScene =
        isPlaying && curIsland?.civilization.era === 'feudal' ? feudalSceneRef.current : 'classic';

      try {
        if (activeFeudalScene !== 'classic' && curIsland && myId && curIsland.players[myId]?.alive) {
          const meObj = curIsland.players[myId];
          let sdx = 0;
          let sdy = 0;
          const ks = keysRef.current;
          if (ks.has('w') || ks.has('arrowup')) sdy -= 1;
          if (ks.has('s') || ks.has('arrowdown')) sdy += 1;
          if (ks.has('a') || ks.has('arrowleft')) sdx -= 1;
          if (ks.has('d') || ks.has('arrowright')) sdx += 1;

          // Skip 2D canvas update while Three.js 3D viewport owns the screen
          if (activeFeudalScene === 'palace' && palaceViewModeRef.current === '3d') {
            rafId = requestAnimationFrame(frame);
            return;
          }

          // Dedicated zoomed-in 2.5D room detail mode (enlarged sprites + inner doors + collision)
          if (activeFeudalScene === 'palace' && palaceViewModeRef.current === 'detail') {
            const curRoomId = palaceRoomIdRef.current;
            const rPos = palaceRoomPosRef.current;
            let rdx = sdx;
            let rdy = sdy;
            const keyActive = rdx !== 0 || rdy !== 0;
            if (keyActive) {
              palaceRoomTargetRef.current = null;
            }
            let rDist: number | null = null;
            if (!keyActive && palaceRoomTargetRef.current) {
              const tx = palaceRoomTargetRef.current.x - rPos.x;
              const ty = palaceRoomTargetRef.current.y - rPos.y;
              const dist = Math.hypot(tx, ty);
              if (dist > 1.8) {
                rdx = tx / dist;
                rdy = ty / dist;
                rDist = dist;
              } else {
                palaceRoomTargetRef.current = null;
              }
            }
            const rMoving = rdx !== 0 || rdy !== 0;
            rPos.moving = rMoving;
            if (rMoving) {
              const mag = Math.hypot(rdx, rdy) || 1;
              const rSpeed = 30; // normalized % per second
              const step = rDist !== null ? Math.min(rDist, rSpeed * dt) : rSpeed * dt;
              const nx = rPos.x + (rdx / mag) * step;
              const ny = rPos.y + (rdy / mag) * step;
              if (rdx < -0.1) rPos.facing = -1;
              else if (rdx > 0.1) rPos.facing = 1;
              const cl = clampPalaceRoomPoint(curRoomId, nx, ny, rPos.x, rPos.y);
              rPos.x = cl.x;
              rPos.y = cl.y;
              if (cl.blockedBy) {
                palaceBlockedRef.current = { text: cl.blockedBy, until: now + 900 };
              }
            }

            const detailRes = renderPalaceRoomDetailScene(
              ctx,
              window.innerWidth,
              window.innerHeight,
              curIsland,
              meObj,
              curRoomId,
              rPos,
              palaceRoomTargetRef.current,
              timeSec
            );

            // Auto-transition through room doorway when walking right into it
            if (
              rMoving &&
              detailRes.nearDoorTarget &&
              now > palaceDoorCooldownRef.current
            ) {
              const nextSpec = PALACE_ROOM_SPEC_MAP[detailRes.nearDoorTarget];
              const nextMapRoom = PALACE_ROOMS.find((r) => r.id === detailRes.nearDoorTarget);
              palaceRoomIdRef.current = detailRes.nearDoorTarget;
              setPalaceRoomId(detailRes.nearDoorTarget);
              setPalaceRoomName(nextSpec.name);
              palaceRoomPosRef.current = { x: nextSpec.spawnX, y: nextSpec.spawnY, facing: 1, moving: false };
              palaceRoomTargetRef.current = null;
              palaceDoorCooldownRef.current = now + 950;
              setPalaceRoomPosPct({ x: nextSpec.spawnX, y: nextSpec.spawnY });
              if (nextMapRoom) {
                scenePosRef.current = {
                  x: nextMapRoom.walkTargetX,
                  y: nextMapRoom.walkTargetY,
                  facing: 1,
                  moving: false,
                };
              }
            } else if (now - lastSceneUiRef.current > 180) {
              lastSceneUiRef.current = now;
              setPalaceRoomPosPct({ x: rPos.x, y: rPos.y });
              const blk =
                palaceBlockedRef.current && palaceBlockedRef.current.until > now
                  ? palaceBlockedRef.current.text
                  : null;
              setPalaceBlockedHint((prev) => (prev === blk ? prev : blk));
            }
            rafId = requestAnimationFrame(frame);
            return;
          }

          const keyMove = sdx !== 0 || sdy !== 0;
          if (keyMove) {
            sceneTargetRef.current = null;
            palaceWaypointsRef.current = [];
          }

          let clickDist: number | null = null;
          if (!keyMove && sceneTargetRef.current) {
            const tx = sceneTargetRef.current.x - scenePosRef.current.x;
            const ty = sceneTargetRef.current.y - scenePosRef.current.y;
            const dist = Math.hypot(tx, ty);
            if (dist > 10) {
              sdx = tx / dist;
              sdy = ty / dist;
              clickDist = dist;
            } else {
              const nextWp = palaceWaypointsRef.current.shift() ?? null;
              sceneTargetRef.current = nextWp;
            }
          }

          const closedGates = activeFeudalScene === 'palace' ? getClosedGateIds(palaceCombatRef.current) : undefined;
          const moving = sdx !== 0 || sdy !== 0;
          scenePosRef.current.moving = moving;
          if (moving) {
            const mag = Math.hypot(sdx, sdy) || 1;
            const curTopo =
              activeFeudalScene === 'world'
                ? getStorybookTerrainAt(scenePosRef.current.x, scenePosRef.current.y)
                : null;
            const speed = (activeFeudalScene === 'world' ? 310 : activeFeudalScene === 'palace' ? 330 : 285) * (curTopo?.speedMult ?? 1);
            const step = clickDist !== null ? Math.min(clickDist, speed * dt) : speed * dt;
            const nx = scenePosRef.current.x + (sdx / mag) * step;
            const ny = scenePosRef.current.y + (sdy / mag) * step;
            if (sdx < -0.1) scenePosRef.current.facing = -1;
            else if (sdx > 0.1) scenePosRef.current.facing = 1;

            if (activeFeudalScene === 'world') {
              const clamped = clampStorybookPosition(nx, ny, scenePosRef.current.x, scenePosRef.current.y);
              scenePosRef.current.x = clamped.x;
              scenePosRef.current.y = clamped.y;
            } else if (activeFeudalScene === 'city') {
              scenePosRef.current.x = Math.max(105, Math.min(CITY_INTERIOR_W - 105, nx));
              scenePosRef.current.y = Math.max(125, Math.min(CITY_INTERIOR_H - 45, ny));
              if (scenePosRef.current.y > 1030 && Math.abs(scenePosRef.current.x - 800) < 95) {
                exitToStorybookWorld(activeCityIdRef.current);
              }
            } else if (activeFeudalScene === 'palace') {
              const clamped = clampPalacePosition(nx, ny, scenePosRef.current.x, scenePosRef.current.y, closedGates, 8);
              scenePosRef.current.x = clamped.x;
              scenePosRef.current.y = clamped.y;
              if (clamped.blockedBy) {
                palaceBlockedRef.current = { text: clamped.blockedBy, until: now + 900 };
              }
              if (
                scenePosRef.current.y > Math.round(PALACE_INTERIOR_H * 0.945) &&
                Math.abs(scenePosRef.current.x - Math.round(PALACE_INTERIOR_W * 0.605)) < 130 &&
                !closedGates?.has('wumen')
              ) {
                setFeudalScene('city');
                feudalSceneRef.current = 'city';
                scenePosRef.current = { x: 800, y: 390, facing: 1, moving: false };
                sceneTargetRef.current = null;
                palaceWaypointsRef.current = [];
                setPalaceDrawer(null);
                setPalaceDefenseOpen(false);
              }
            }
          }

          if (activeFeudalScene === 'palace') {
            const pc = palaceCombatRef.current;
            stepPalaceCombat(pc, dt, scenePosRef.current.x, scenePosRef.current.y);
            if (pc.pendingSyncResult) {
              const syncRes = pc.pendingSyncResult;
              pc.pendingSyncResult = null;
              if (syncRes.rebellionId && (syncRes.outcome === 'victory' || syncRes.outcome === 'defeat')) {
                sendWs({
                  type: 'resolve_minister_rebellion',
                  rebellionId: syncRes.rebellionId,
                  outcome: syncRes.outcome,
                  defendersLost: syncRes.defendersLost,
                  attackersDefeated: syncRes.attackersDefeated,
                  gatesBreached: syncRes.gatesBreached,
                  durationSec: syncRes.durationSec,
                  summary: syncRes.summary,
                });
              }
              setPalaceCombatRevision((r) => r + 1);
            }
          }

          let liveInteract: InteriorInteractable | null = null;
          if (activeFeudalScene === 'world') {
            renderStorybookWorldScene(
              ctx,
              window.innerWidth,
              window.innerHeight,
              curIsland,
              meObj,
              scenePosRef.current,
              sceneTargetRef.current,
              sceneCamRef.current,
              timeSec
            );
          } else if (activeFeudalScene === 'city') {
            liveInteract = renderCityInteriorScene(
              ctx,
              window.innerWidth,
              window.innerHeight,
              curIsland,
              meObj,
              STORYBOOK_CITY_MAP[activeCityIdRef.current],
              scenePosRef.current,
              sceneTargetRef.current,
              sceneCamRef.current,
              timeSec
            );
          } else {
            liveInteract = renderPalaceInteriorScene(
              ctx,
              window.innerWidth,
              window.innerHeight,
              curIsland,
              meObj,
              scenePosRef.current,
              sceneTargetRef.current,
              sceneCamRef.current,
              timeSec,
              palaceZoomModeRef.current,
              palaceCombatRef.current
            );
          }
          sceneInteractRef.current = liveInteract;

          if (now - lastSceneUiRef.current > 180) {
            lastSceneUiRef.current = now;
            const tInfo = getStorybookTerrainAt(scenePosRef.current.x, scenePosRef.current.y);
            setStorybookTerrain((prev) => (prev.label === tInfo.label ? prev : tInfo));
            const nCity = findNearbyCityOnWorld(scenePosRef.current.x, scenePosRef.current.y);
            setNearbyWorldCityId(nCity?.id ?? null);
            setActiveInteractable((prev) => (prev?.id === liveInteract?.id ? prev : liveInteract));
            setOverlayPos({ x: scenePosRef.current.x, y: scenePosRef.current.y });
            if (activeFeudalScene === 'palace') {
              const rm = getPalaceRoomAt(scenePosRef.current.x, scenePosRef.current.y);
              const nextRoomId: PalaceRoomId = rm?.id ?? 'courtyard';
              setPalaceRoomId((prev) => (prev === nextRoomId ? prev : nextRoomId));
              palaceRoomIdRef.current = nextRoomId;
              setPalaceRoomName(rm?.name ?? '宮廷走廊');
              const imgSt = getPalaceImageLoadStatus();
              setPalaceImageStatus((prev) => (prev === imgSt ? prev : imgSt));
              const blk = palaceBlockedRef.current && palaceBlockedRef.current.until > now ? palaceBlockedRef.current.text : null;
              setPalaceBlockedHint((prev) => (prev === blk ? prev : blk));
              const pc = palaceCombatRef.current;
              const defAlive = pc.units.filter((u) => u.side === 'defender' && u.alive).length;
              const atkAlive = pc.units.filter((u) => u.side === 'attacker' && u.alive).length;
              setPalaceCombatHud((prev) =>
                prev.active === pc.active &&
                prev.defenders === defAlive &&
                prev.attackers === atkAlive &&
                prev.emperorHp === pc.emperorHp &&
                prev.lastLog === (pc.log[0] ?? null)
                  ? prev
                  : {
                      active: pc.active,
                      defenders: defAlive,
                      attackers: atkAlive,
                      emperorHp: pc.emperorHp,
                      emperorMaxHp: pc.emperorMaxHp,
                      lastLog: pc.log[0] ?? null,
                    }
              );
              if (typeof window !== 'undefined') {
                (window as unknown as Record<string, unknown>).__PALACE_DEBUG__ = {
                  x: Math.round(scenePosRef.current.x),
                  y: Math.round(scenePosRef.current.y),
                  room: rm?.name ?? '宮廷走廊',
                  roomId: nextRoomId,
                  viewMode: palaceViewModeRef.current,
                  imageStatus: imgSt,
                  blockedBy: blk,
                  combatActive: pc.active,
                  defendersAlive: defAlive,
                  attackersAlive: atkAlive,
                  emperorHp: pc.emperorHp,
                  gatesClosed: Array.from(getClosedGateIds(pc)),
                  lastLog: pc.log[0] ?? null,
                };
              }
            }
          }
        } else {
          rendererRef.current.updateParticles(dt);
          const preview =
            isPlaying && placingBuildRef.current && pointerWorldRef.current
              ? { action: placingBuildRef.current, x: pointerWorldRef.current.x, y: pointerWorldRef.current.y }
              : null;
          rendererRef.current.render(
            ctx,
            window.innerWidth,
            window.innerHeight,
            timeSec,
            curIsland,
            myId,
            screenRef.current === 'title',
            bestNode?.id ?? null,
            bestPlayer?.id ?? null,
            bestEnemy?.id ?? null,
            preview
          );
        }
      } catch (err) {
        console.error('[RenderLoopError]', err);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [sendWs, triggerGatherNode]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const wx = e.clientX - rect.left - rect.width / 2 + rendererRef.current.camX;
    const wy = e.clientY - rect.top - rect.height / 2 + rendererRef.current.camY;
    pointerWorldRef.current = { x: wx, y: wy };
  };

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (placingBuildRef.current) {
      e.preventDefault();
      placingBuildRef.current = null;
      setPlacingBuild(null);
      showNotice('info', '已取消放置建築');
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (screen !== 'playing' || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    // Handle direct click-to-walk & click-to-enter cities/palace on the playable Feudal Storybook Canvas!
    const curEra = islandRef.current?.civilization.era;
    if (curEra === 'feudal' && feudalSceneRef.current !== 'classic') {
      const cam = sceneCamRef.current;
      const sx = (clickX - rect.width / 2) / cam.zoom + cam.x;
      const sy = (clickY - rect.height / 2) / cam.zoom + cam.y;

      if (feudalSceneRef.current === 'world') {
        // Clicking the golden palace directly enters the Palace Interior if nearby or walks straight to it!
        if (Math.hypot(sx - STORYBOOK_PALACE_POINT.x, sy - STORYBOOK_PALACE_POINT.y) <= STORYBOOK_PALACE_POINT.r) {
          if (Math.hypot(scenePosRef.current.x - STORYBOOK_PALACE_POINT.x, scenePosRef.current.y - STORYBOOK_PALACE_POINT.y) <= 230) {
            enterStorybookPalace();
            return;
          }
        }
        const clickedCity = findClickedCityOnWorld(sx, sy);
        if (clickedCity) {
          const dist = Math.hypot(scenePosRef.current.x - clickedCity.x, scenePosRef.current.y - clickedCity.y);
          if (dist <= clickedCity.enterRadius * 1.45) {
            enterStorybookCity(clickedCity.id);
            return;
          }
          // Route smoothly across painted roads, canals & stone bridges!
          const route = getStorybookCityRoute(scenePosRef.current.x, scenePosRef.current.y, clickedCity.id);
          const first = route.shift() ?? { x: clickedCity.x, y: clickedCity.y };
          palaceWaypointsRef.current = route;
          sceneTargetRef.current = first;
          showNotice('info', `啟程沿官道與石橋步行前往「${clickedCity.name}」`);
          return;
        }
        const clamped = clampStorybookPosition(sx, sy, scenePosRef.current.x, scenePosRef.current.y);
        sceneTargetRef.current = { x: Math.max(90, Math.min(STORYBOOK_WORLD_W - 90, clamped.x)), y: Math.max(90, Math.min(STORYBOOK_WORLD_H - 90, clamped.y)) };
        if (clamped.blockedBy) {
          showNotice('info', `${clamped.blockedBy.label}：${clamped.blockedBy.effectText}`);
        }
        return;
      }

      if (feudalSceneRef.current === 'palace') {
        if (palaceViewModeRef.current === '3d') return;
        if (palaceViewModeRef.current === 'detail') {
          const curRoomId = palaceRoomIdRef.current;
          const spec = PALACE_ROOM_SPEC_MAP[curRoomId];
          const rw = spec.detailWidth;
          const rh = spec.detailHeight;
          const fitScale = Math.min((rect.width * 0.96) / rw, (rect.height * 0.78) / rh);
          const scale = Math.max(0.45, Math.min(1.45, fitScale));
          const ox = (rect.width - rw * scale) / 2;
          const oy = (rect.height - rh * scale) / 2 + 12;
          const pctX = ((clickX - ox) / scale / rw) * 100;
          const pctY = ((clickY - oy) / scale / rh) * 100;
          // Direct click on a door switches cleanly to the connected room!
          const clickedDoor = spec.doors.find(
            (d) =>
              Math.abs(pctX - d.x) <= Math.max(8, d.w * 0.75) &&
              Math.abs(pctY - d.y) <= Math.max(8, d.h * 0.75)
          );
          if (clickedDoor) {
            enterPalaceRoomDetail(clickedDoor.targetRoomId);
            showNotice('info', `已推門步入「${PALACE_ROOM_SPEC_MAP[clickedDoor.targetRoomId].name}」`);
            return;
          }
          const cl = clampPalaceRoomPoint(curRoomId, pctX, pctY, palaceRoomPosRef.current.x, palaceRoomPosRef.current.y);
          if (cl.blockedBy) {
            palaceBlockedRef.current = { text: cl.blockedBy, until: performance.now() + 900 };
          }
          palaceRoomTargetRef.current = { x: cl.x, y: cl.y };
          return;
        }
        const pc = palaceCombatRef.current;
        const closedGates = getClosedGateIds(pc);
        if (pc.active) {
          const hitEnemy = pc.units.find(
            (u) => u.side === 'attacker' && u.alive && Math.hypot(sx - u.x, sy - u.y) <= 95
          );
          if (hitEnemy) {
            if (Math.hypot(scenePosRef.current.x - hitEnemy.x, scenePosRef.current.y - hitEnemy.y) <= 135) {
              handlePalaceAttack();
              return;
            }
            palaceWaypointsRef.current = [];
            sceneTargetRef.current = { x: hitEnemy.x, y: hitEnemy.y };
            return;
          }
        } else if (
          sceneInteractRef.current &&
          Math.hypot(sx - sceneInteractRef.current.x, sy - sceneInteractRef.current.y) <= sceneInteractRef.current.radius
        ) {
          handleTriggerInteriorInteract(sceneInteractRef.current);
          return;
        }
        const clamped = clampPalacePosition(sx, sy, scenePosRef.current.x, scenePosRef.current.y, closedGates, 8);
        if (clamped.blockedBy) {
          palaceBlockedRef.current = { text: clamped.blockedBy, until: performance.now() + 900 };
        }
        palaceWaypointsRef.current = [];
        sceneTargetRef.current = { x: clamped.x, y: clamped.y };
        return;
      }

      if (sceneInteractRef.current && Math.hypot(sx - sceneInteractRef.current.x, sy - sceneInteractRef.current.y) <= sceneInteractRef.current.radius) {
        handleTriggerInteriorInteract(sceneInteractRef.current);
        return;
      }
      sceneTargetRef.current = {
        x: Math.max(100, Math.min(CITY_INTERIOR_W - 100, sx)),
        y: Math.max(115, Math.min(CITY_INTERIOR_H - 45, sy)),
      };
      return;
    }

    const worldX = clickX - rect.width / 2 + rendererRef.current.camX;
    const worldY = clickY - rect.height / 2 + rendererRef.current.camY;

    if (placingBuildRef.current) {
      const actionToPlace = placingBuildRef.current;
      const spot = clampToWalkableIsland(worldX, worldY, false);
      const spotTopo = getTopographyAt(
        spot.x,
        spot.y,
        islandRef.current?.civilization.feudal?.canals ?? [],
        getTerrainAt(spot.x, spot.y)
      );
      if (!spotTopo.canBuild && actionToPlace !== 'shipyard' && actionToPlace !== 'fish_trap') {
        soundEngine.playError();
        showNotice('error', `地形限制：目前點選位置為「${spotTopo.label}」，請於平原、沙灘或丘陵營建！`);
        return;
      }
      placingBuildRef.current = null;
      setPlacingBuild(null);
      executeCraft(actionToPlace, spot);
      return;
    }

    const curIsland = islandRef.current;
    const currentMe = playerIdRef.current ? curIsland?.players[playerIdRef.current] : null;

    if (curIsland && currentMe?.alive) {
      let clickedNode: ResourceNode | null = null;
      let clickedNodeDist = 54;
      for (const node of curIsland.resources) {
        if (node.amount <= 0) continue;
        const d = distanceBetween(worldX, worldY, node.x, node.y);
        if (d < clickedNodeDist) {
          clickedNodeDist = d;
          clickedNode = node;
        }
      }
      if (clickedNode) {
        if (distanceBetween(currentMe.x, currentMe.y, clickedNode.x, clickedNode.y) <= 200) {
          pendingGatherNodeIdRef.current = null;
          targetPointRef.current = null;
          triggerGatherNode(clickedNode);
          return;
        }
        pendingGatherNodeIdRef.current = clickedNode.id;
        const target = clampToWalkableIsland(clickedNode.x, clickedNode.y, Boolean(currentMe.isSailing));
        targetPointRef.current = target;
        lastLocalMoveAtRef.current = performance.now();
        rendererRef.current.spawnParticles(clickedNode.x, clickedNode.y, 7, '#86EFAC', 'circle', 45);
        return;
      }
    }

    pendingGatherNodeIdRef.current = null;
    const target = clampToWalkableIsland(worldX, worldY, Boolean(currentMe?.isSailing));
    targetPointRef.current = target;
    lastLocalMoveAtRef.current = performance.now();
    rendererRef.current.spawnParticles(target.x, target.y, 7, '#F6C445', 'spark', 45);
  };

  const getInviteUrls = () => buildMultiplayerInviteUrls(window.location.href, islandId);

  const handleCopyInvite = () => {
    const { sharedUrl } = getInviteUrls();
    navigator.clipboard?.writeText(sharedUrl).catch(() => {});
    setInviteOpen(true);
  };

  const handleReturnTitle = () => {
    manualCloseRef.current = true;
    reconnectAttemptRef.current = 0;
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    persistIslandToStorage();
    try {
      localStorage.removeItem(getAutoResumeKey(islandId));
    } catch {
      // ignore
    }
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      oldWs.onclose = null;
      oldWs.close();
    }
    islandRef.current = null;
    playerIdRef.current = null;
    setIsland(null);
    setPlayerId(null);
    setTribeOpen(false);
    setSkillOpen(false);
    setCivOpen(false);
    setTalentOpen(false);
    setFeudalOpen(false);
    setGuideOpen(false);
    setInviteOpen(false);
    respawnPendingRef.current = false;
    if (respawnTimeoutRef.current !== null) {
      window.clearTimeout(respawnTimeoutRef.current);
      respawnTimeoutRef.current = null;
    }
    setRespawning(false);
    setRespawnError(null);
    setSavedRecord(loadSavedRecord(islandId));
    screenRef.current = 'title';
    setScreen('title');
  };

  const handleClearSave = () => {
    const cleanKey = normalizeIslandKey(islandId);
    try {
      localStorage.removeItem(getSaveStorageKey(cleanKey));
      localStorage.removeItem(getAutoResumeKey(cleanKey));
      if (localStorage.getItem('castaway_island_id') === cleanKey) {
        localStorage.removeItem('castaway_player_id');
        localStorage.removeItem('castaway_island_id');
      }
    } catch {
      // ignore
    }
    setSavedRecord(null);
  };

  const titleSavedInfo: SavedProgressInfo | null = savedRecord
    ? {
        playerName: savedRecord.name,
        day: savedRecord.island.day,
        era: savedRecord.island.civilization.era,
        savedAt: savedRecord.savedAt,
      }
    : null;

  const me = island && playerId ? island.players[playerId] : null;
  const proposalsForMe: MarriageProposal[] =
    island && playerId ? island.proposals.filter((p) => p.toId === playerId) : [];

  return (
    <div className="relative w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        data-testid="island-canvas"
        onClick={handleCanvasClick}
        onMouseMove={handleCanvasMouseMove}
        onContextMenu={handleCanvasContextMenu}
        className={`block w-full h-full ${placingBuild ? 'cursor-cell' : 'cursor-crosshair'}`}
      />

      {screen === 'title' && (
        <TitleScreen
          name={name}
          onNameChange={setName}
          gender={gender}
          onGenderChange={setGender}
          islandId={islandId}
          onIslandIdChange={setIslandId}
          summary={summary}
          savedInfo={titleSavedInfo}
          onClearSave={handleClearSave}
          connecting={connecting}
          errorMsg={titleError}
          onStart={() => joinIsland()}
        />
      )}

      {screen === 'playing' && island && me && island.civilization.era === 'feudal' && (
        <StorybookSceneOverlay
          scene={feudalScene}
          activeCity={STORYBOOK_CITY_MAP[activeCityId]}
          terrain={storybookTerrain}
          playerPos={overlayPos}
          nearbyCity={nearbyWorldCityId ? STORYBOOK_CITY_MAP[nearbyWorldCityId] : null}
          activeInteractable={activeInteractable}
          palaceRoomName={palaceRoomName}
          palaceRoomId={palaceRoomId}
          palaceViewMode={palaceViewMode}
          palaceZoomMode={palaceZoomMode}
          onTogglePalaceZoom={() => setPalaceZoomMode((m) => (m === 'overview' ? 'walk' : 'overview'))}
          onEnterRoomDetail={(rid) => enterPalaceRoomDetail(rid)}
          onEnterRoom3D={(rid) => enterPalaceRoom3D(rid)}
          onExitRoomDetail={() => {
            setPalaceViewMode('map');
            palaceViewModeRef.current = 'map';
          }}
          palacePendingCount={
            (island.civilization.feudal?.government?.memorials ?? []).filter(
              (m) => m.status === 'pending' || m.status === 'debated'
            ).length
          }
          palaceTreasuryGold={island.civilization.treasury.gold}
          palaceTreasuryFood={island.civilization.treasury.food}
          palaceInnerGold={ensureInnerCourtState(island, island.civilization.feudal).gold}
          palaceInnerFood={ensureInnerCourtState(island, island.civilization.feudal).food}
          palaceImageStatus={palaceImageStatus}
          palaceBlockedHint={palaceBlockedHint}
          palaceCombatActive={palaceCombatHud.active}
          palaceCombatDefenders={palaceCombatHud.defenders}
          palaceCombatAttackers={palaceCombatHud.attackers}
          palaceEmperorHp={palaceCombatHud.emperorHp}
          palaceEmperorMaxHp={palaceCombatHud.emperorMaxHp}
          palaceCombatLastLog={palaceCombatHud.lastLog}
          activeRebellionLabel={(() => {
            const reb = (island.civilization.feudal?.ministerRebellions ?? []).find((r) => r.active);
            return reb ? `${reb.leaderName}（戰力 ${reb.rebelPower}）` : null;
          })()}
          onEnterRealRebellion={() => {
            const reb = (island.civilization.feudal?.ministerRebellions ?? []).find((r) => r.active);
            if (!reb) return;
            enterStorybookPalace();
            startRealPalaceRebellion(
              palaceCombatRef.current,
              reb,
              island,
              PALACE_SPAWN_POS.x,
              PALACE_SPAWN_POS.y,
              0
            );
            setPalaceCombatRevision((r) => r + 1);
            showNotice('error', `🔥 真實叛變圍城！「${reb.leaderName}」正率叛軍強攻午門，請迎戰！`);
          }}
          onOpenPalaceDefense={() => setPalaceDefenseOpen(true)}
          onOpenInnerCourt={() => setPalaceDrawer({ mode: 'inner_court' })}
          onPalaceRoomAction={handlePalaceRoomAction}
          onPalaceAttack={handlePalaceAttack}
          onWalkToPalaceRoom={walkToPalaceRoom}
          onEnterCity={enterStorybookCity}
          onEnterPalace={enterStorybookPalace}
          onExitToWorld={() => exitToStorybookWorld()}
          onExitToCity={() => {
            setFeudalScene('city');
            feudalSceneRef.current = 'city';
            setPalaceViewMode('map');
            palaceViewModeRef.current = 'map';
            scenePosRef.current = { x: 800, y: 390, facing: 1, moving: false };
            sceneTargetRef.current = null;
            palaceWaypointsRef.current = [];
            setPalaceDrawer(null);
            setPalaceDefenseOpen(false);
          }}
          onSwitchClassic={() => {
            setFeudalScene('classic');
            feudalSceneRef.current = 'classic';
            setPalaceViewMode('map');
            palaceViewModeRef.current = 'map';
            setPalaceDrawer(null);
            setPalaceDefenseOpen(false);
            showNotice('info', '已切換至荒野採集場（可隨時點左上「返回故事書大地圖」）');
          }}
          onTriggerInteract={handleTriggerInteriorInteract}
        />
      )}

      {screen === 'playing' &&
        island &&
        me &&
        island.civilization.era === 'feudal' &&
        feudalScene === 'palace' &&
        palaceViewMode === '3d' &&
        (palaceRoomId === 'throne' || palaceRoomId === 'bedchamber') && (
          <Palace3DViewport
            roomId={palaceRoomId}
            onExitTo2D={() => {
              setPalaceViewMode('detail');
              palaceViewModeRef.current = 'detail';
            }}
            onExitToPalaceMap={() => {
              setPalaceViewMode('map');
              palaceViewModeRef.current = 'map';
            }}
            onRoomAction={() => handlePalaceRoomAction(palaceRoomId)}
            onPositionChange={(px, py) => setPalaceRoomPosPct({ x: px, y: py })}
          />
        )}

      {screen === 'playing' && island && me && feudalScene === 'palace' && palaceDefenseOpen && (
        <PalaceDefenseDrawer
          island={island}
          combat={palaceCombatRef.current}
          combatRevision={palaceCombatRevision}
          onClose={() => setPalaceDefenseOpen(false)}
          onToggleGate={(gateId: PalaceGateId) => {
            const closed = togglePalaceGate(palaceCombatRef.current, gateId);
            setPalaceCombatRevision((r) => r + 1);
            showNotice('info', `已${closed ? '關閉' : '開啟'}該宮門。`);
          }}
          onRepairGate={(gateId: PalaceGateId) => {
            repairPalaceGate(palaceCombatRef.current, gateId);
            setPalaceCombatRevision((r) => r + 1);
            showNotice('success', '已修復宮門耐久。');
          }}
          onAdjustGuard={(post: PalacePostId, delta: number) => {
            setPalaceGuardAssignment(palaceCombatRef.current, post, delta);
            setPalaceCombatRevision((r) => r + 1);
          }}
          onStartDrill={(scenario) => {
            startPalaceDrill(
              palaceCombatRef.current,
              scenario,
              island,
              scenePosRef.current.x,
              scenePosRef.current.y
            );
            setPalaceCombatRevision((r) => r + 1);
            showNotice(
              'info',
              scenario === 'drill_assassins'
                ? '試演開始：刺客潛入太和朝堂、迴廊與花園，請走位並按「揮劍」迎戰！'
                : '試演開始：猛將率叛軍強攻午門！可先閉門守御或率護衛迎擊。'
            );
          }}
          onStartRealRebellion={(rebellion, extraTroops) => {
            startRealPalaceRebellion(
              palaceCombatRef.current,
              rebellion,
              island,
              scenePosRef.current.x,
              scenePosRef.current.y,
              extraTroops ?? 0
            );
            setPalaceCombatRevision((r) => r + 1);
            showNotice('error', `🔥 真實平叛開戰：「${rebellion.leaderName}」率叛軍攻打午門，勝負將永久寫入主存檔！`);
          }}
          onMobilizeSuppression={(rebellion, extraTroops) => {
            const loyalIds = (island.civilization.talentMarket?.hired ?? [])
              .filter((t) => !t.arrested && t.id !== rebellion.leaderId && !(rebellion.defectorIds ?? []).includes(t.id))
              .slice(0, 2)
              .map((t) => t.id);
            sendWs({
              type: 'mobilize_rebellion_suppression',
              rebellionId: rebellion.id,
              extraTroops,
              generalIds: loyalIds,
            });
            if (palaceCombatRef.current.active && !palaceCombatRef.current.isDrill) {
              startRealPalaceRebellion(
                palaceCombatRef.current,
                rebellion,
                island,
                scenePosRef.current.x,
                scenePosRef.current.y,
                extraTroops
              );
              setPalaceCombatRevision((r) => r + 1);
            }
          }}
          onStopDrill={() => {
            stopPalaceDrill(palaceCombatRef.current);
            setPalaceCombatRevision((r) => r + 1);
            showNotice('info', '已結束宮內戰鬥／試演，宮門與護衛已復原。');
          }}
          onCloseAllGates={() => {
            for (const g of PALACE_GATES) {
              palaceCombatRef.current.gates[g.id].closed = true;
              if (palaceCombatRef.current.gates[g.id].breached) {
                palaceCombatRef.current.gates[g.id].breached = false;
                palaceCombatRef.current.gates[g.id].hp = g.maxHp;
              }
            }
            setPalaceCombatRevision((r) => r + 1);
            showNotice('info', '已下令關閉皇宮全部宮門！');
          }}
          onOpenAllGates={() => {
            for (const g of PALACE_GATES) {
              palaceCombatRef.current.gates[g.id].closed = false;
            }
            setPalaceCombatRevision((r) => r + 1);
            showNotice('info', '已開啟皇宮全部宮門。');
          }}
        />
      )}

      {screen === 'playing' && island && me && feudalScene === 'palace' && palaceDrawer && (
        <PalaceWorkDrawer
          drawer={palaceDrawer}
          island={island}
          onClose={() => setPalaceDrawer(null)}
          onSwitchMode={(mode, talentId) => setPalaceDrawer({ mode, talentId })}
          onOpenFullFeudal={(tab) => {
            setFeudalInitialTab(tab as FeudalTab);
            setFeudalOpen(true);
          }}
          onResolveMemorial={(memorialId, decision) =>
            sendWs({ type: 'resolve_memorial', memorialId, decision })
          }
          onConsultMemorial={(memorialId) => sendWs({ type: 'consult_memorial', memorialId })}
          onDraftMemorial={(kind) => sendWs({ type: 'draft_memorial', kind })}
          onCabinetAction={(action) => sendWs({ type: 'cabinet_action', action })}
          onReturnFromExpedition={() => sendWs({ type: 'return_from_expedition' })}
          onPriceOfficeAction={(action) => sendWs({ type: 'price_office_action', action })}
          onRest={() => {
            handleConsume('rest');
            showNotice('success', '聖躬於內廷休養，體力與心神漸復。');
          }}
          onTalkToMinister={(targetTalentId, intent, promptText) =>
            sendWs({ type: 'talk_to_minister', targetTalentId, intent, promptText })
          }
          onApproveMinisterSuggestion={(targetTalentId, logIndex, logId) =>
            sendWs({ type: 'approve_minister_suggestion', targetTalentId, logIndex, logId })
          }
          onInvestigateMinister={(targetTalentId) =>
            sendWs({ type: 'investigate_minister', targetTalentId })
          }
          onMinisterAction={(targetTalentId, action) =>
            sendWs({ type: 'minister_action', targetTalentId, action })
          }
          onInnerCourtTransfer={(direction, gold, food) =>
            sendWs({ type: 'inner_court_transfer', direction, gold, food })
          }
          onInnerCourtStaff={(role, delta) =>
            sendWs({ type: 'inner_court_staff', role, delta })
          }
        />
      )}

      {screen !== 'title' && island && me && (
        <GameHud
          island={island}
          me={me}
          nearestNode={nearestNode}
          nearestPlayer={nearestPlayer}
          nearestEnemy={nearestEnemy}
          proposalsForMe={proposalsForMe}
          notice={notice}
          muted={muted}
          tribeOpen={tribeOpen}
          skillOpen={skillOpen}
          civOpen={civOpen}
          talentOpen={talentOpen}
          feudalOpen={feudalOpen}
          placingBuild={placingBuild}
          wsReconnecting={!wsConnected && (screen === 'playing' || screen === 'paused')}
          feudalScene={island.civilization.era === 'feudal' ? feudalScene : 'classic'}
          palacePos={overlayPos}
          palaceRoomId={palaceRoomId}
          palaceRoomPosPct={palaceViewMode === 'detail' || palaceViewMode === '3d' ? palaceRoomPosPct : null}
          palaceUnits={
            feudalScene === 'palace' && palaceCombatRef.current.active
              ? palaceCombatRef.current.units
                  .filter((u) => u.alive)
                  .map((u) => ({ x: u.x, y: u.y, side: u.side }))
              : undefined
          }
          palaceClosedGates={
            feudalScene === 'palace' ? Array.from(getClosedGateIds(palaceCombatRef.current)) : undefined
          }
          onConfirmPlaceDefault={() => {
            if (!placingBuildRef.current) return;
            const actionToPlace = placingBuildRef.current;
            placingBuildRef.current = null;
            setPlacingBuild(null);
            executeCraft(actionToPlace);
          }}
          onCancelPlace={() => {
            placingBuildRef.current = null;
            setPlacingBuild(null);
            showNotice('info', '已取消放置建築');
          }}
          onToggleMute={() => {
            soundEngine.muted = !soundEngine.muted;
            setMuted(soundEngine.muted);
          }}
          onTogglePause={() =>
            setScreen((s) => {
              const next = s === 'paused' ? 'playing' : 'paused';
              sendWs({ type: 'set_paused', paused: next === 'paused' });
              if (next === 'paused') keysRef.current.clear();
              return next;
            })
          }
          onOpenGuide={() => setGuideOpen(true)}
          onToggleTribe={() => {
            setSkillOpen(false);
            setCivOpen(false);
            setTalentOpen(false);
            setFeudalOpen(false);
            setWorldMapOpen(false);
            setTribeOpen((o) => !o);
          }}
          onToggleSkills={() => {
            setTribeOpen(false);
            setCivOpen(false);
            setTalentOpen(false);
            setFeudalOpen(false);
            setWorldMapOpen(false);
            setSkillOpen((o) => !o);
          }}
          onToggleCiv={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setTalentOpen(false);
            setFeudalOpen(false);
            setWorldMapOpen(false);
            setCivTab('eras');
            setCivOpen((o) => !o);
          }}
          onOpenSlaves={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setTalentOpen(false);
            setFeudalOpen(false);
            setWorldMapOpen(false);
            setCivTab('slaves');
            setCivOpen(true);
          }}
          onOpenTalentMarket={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivOpen(false);
            setFeudalOpen(false);
            setWorldMapOpen(false);
            setTalentInitialFilter('all');
            setTalentOpen((o) => !o);
          }}
          onOpenCourtOverview={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivOpen(false);
            setTalentOpen(false);
            setWorldMapOpen(false);
            setFeudalInitialTab('court');
            setFeudalOpen(true);
          }}
          onOpenFeudalHub={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivOpen(false);
            setTalentOpen(false);
            setWorldMapOpen(false);
            setFeudalInitialTab('court');
            setFeudalOpen((o) => !o);
          }}
          onOpenWorldMap={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivOpen(false);
            setTalentOpen(false);
            setFeudalOpen(false);
            setWorldMapOpen((o) => !o);
          }}
          onOpenMemorials={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivOpen(false);
            setTalentOpen(false);
            setWorldMapOpen(false);
            setFeudalInitialTab('memorials');
            setFeudalOpen(true);
          }}
          onToggleSailing={() => sendWs({ type: 'toggle_sailing' })}
          onClaimOutpost={(outpostId) => sendWs({ type: 'claim_outpost', outpostId })}
          onCopyInvite={handleCopyInvite}
          onGatherNearest={handleGatherNearest}
          onAttackNearest={handleAttackNearest}
          onCraft={handleCraft}
          onConsume={handleConsume}
          onSendChat={(text) => {
            sendWs({ type: 'chat', text });
            if (/@ai/i.test(text)) {
              const targetIslandId = islandRef.current?.id || islandId || 'main';
              const targetPlayerId = playerIdRef.current || '';
              showNotice('info', '🤖 已下達指令予事務執行官 AI，正在調度執行…');
              void (async () => {
                try {
                  const res = await fetch('/api/ai/command', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      islandId: targetIslandId,
                      playerId: targetPlayerId,
                      command: text,
                    }),
                  });
                  const data = (await res.json()) as { error?: string; reply?: string };
                  if (!res.ok) {
                    showNotice('error', data.error || '事務執行官 AI 無法執行指令');
                  } else if (data.reply) {
                    showNotice('success', '🤖 事務執行官 AI 已執行指令並於對話框回報！');
                  }
                } catch {
                  showNotice('error', '無法連線至事務執行官 AI 服務');
                }
              })();
            }
          }}
          onChatFocusChange={(focused) => {
            chatFocusedRef.current = focused;
          }}
        />
      )}

      {screen === 'playing' && island && me && !isSlaveryAbolishedEra(island.civilization.era) && (
        <SlaveOverseerWidget
          island={island}
          hiddenByDrawer={civOpen || skillOpen || tribeOpen || talentOpen || feudalOpen || worldMapOpen}
          onSetSlaveWorkflow={(workflow) => sendWs({ type: 'set_slave_workflow', workflow })}
          onOpenSlaveCamp={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setWorldMapOpen(false);
            setCivTab('slaves');
            setCivOpen(true);
          }}
        />
      )}

      {screen === 'playing' && skillOpen && island && me && (
        <SkillPanel island={island} me={me} onClose={() => setSkillOpen(false)} />
      )}

      {screen === 'playing' && civOpen && island && me && (
        <CivilizationPanel
          island={island}
          me={me}
          initialTab={civTab}
          onClose={() => setCivOpen(false)}
          onContributeEra={(item, amount) => sendWs({ type: 'contribute_era', item, amount })}
          onAdvanceEra={() => sendWs({ type: 'advance_era' })}
          onSelectProfession={(profession) => sendWs({ type: 'select_profession', profession })}
          onCraft={handleCraft}
          onBuildShip={(tier) => sendWs({ type: 'build_ship', tier })}
          onToggleSailing={() => sendWs({ type: 'toggle_sailing' })}
          onClaimOutpost={(outpostId) => sendWs({ type: 'claim_outpost', outpostId })}
          onSetOutpostTax={(outpostId, taxRate) => sendWs({ type: 'set_outpost_tax', outpostId, taxRate })}
          onDeclareIndependence={(outpostId) => sendWs({ type: 'declare_independence', outpostId })}
          onSuppressColony={(outpostId) => sendWs({ type: 'suppress_colony', outpostId })}
          onColonyCounterAttack={(outpostId) => sendWs({ type: 'colony_counter_attack', outpostId })}
          onExpeditionIsland={(targetIslandId) => sendWs({ type: 'expedition_island', targetIslandId })}
          onBuySlave={() => sendWs({ type: 'buy_slave' })}
          onUpgradeSlave={() => sendWs({ type: 'upgrade_slave' })}
          onSetSlaveWorkflow={(workflow) => sendWs({ type: 'set_slave_workflow', workflow })}
          onAppointOfficer={(targetPlayerId) => sendWs({ type: 'appoint_officer', playerId: targetPlayerId })}
          onRequestAiAdvice={() => sendWs({ type: 'request_ai_advice' })}
        />
      )}

      {screen === 'playing' && talentOpen && island && me && (
        <TalentMarketPanel
          key={talentInitialFilter}
          island={island}
          me={me}
          initialFilter={talentInitialFilter}
          onClose={() => setTalentOpen(false)}
          onRefreshMarket={() => sendWs({ type: 'refresh_talent_market' })}
          onHireTalent={(talentId) => sendWs({ type: 'hire_talent', talentId })}
          onAppointDirector={(talentId, department) =>
            sendWs({ type: 'appoint_director', talentId, department })
          }
          onUnassignDirector={(department) => sendWs({ type: 'unassign_director', department })}
          onFireTalent={(talentId) => sendWs({ type: 'fire_talent', talentId })}
          onPromoteTalent={(talentId) => sendWs({ type: 'promote_talent', talentId })}
          onDemoteTalent={(talentId) => sendWs({ type: 'demote_talent', talentId })}
          onTreatTalent={(talentId) => sendWs({ type: 'treat_talent', talentId })}
          onSetHeir={(talentId) => sendWs({ type: 'set_heir', talentId })}
          onTransferTalent={(talentId, department) => sendWs({ type: 'transfer_talent', talentId, department })}
        />
      )}

      {screen === 'playing' && feudalOpen && island && me && (
        <FeudalHubPanel
          island={island}
          initialTab={feudalInitialTab}
          onClose={() => setFeudalOpen(false)}
          onOpenTalentMarket={(filter) => {
            setFeudalOpen(false);
            setTalentInitialFilter(filter ?? 'all');
            setTalentOpen(true);
          }}
          onOpenWorldMap={() => {
            setFeudalOpen(false);
            setWorldMapOpen(true);
          }}
          onMarketTrade={(item, side, amount) => sendWs({ type: 'market_trade', item, side, amount })}
          onBuildHousing={(kind, action) => sendWs({ type: 'build_housing', kind, action })}
          onUpgradeRoad={() => sendWs({ type: 'upgrade_road' })}
          onSetTaxRate={(taxRate) => sendWs({ type: 'set_tax_rate', taxRate })}
          onCollectTax={() => sendWs({ type: 'collect_tax' })}
          onRunDailySettlement={() => sendWs({ type: 'run_daily_settlement' })}
          onSetLawLevel={(lawLevel) => sendWs({ type: 'set_law_level', lawLevel })}
          onUpgradePrison={() => sendWs({ type: 'upgrade_prison' })}
          onUpgradeWall={() => sendWs({ type: 'upgrade_wall' })}
          onRecruitArmy={(amount) => sendWs({ type: 'recruit_army', amount })}
          onSetOutpostDiplomacy={(outpostId, diplomacy) =>
            sendWs({ type: 'set_outpost_diplomacy', outpostId, diplomacy })
          }
          onSetCourtPolicy={(policyId) => sendWs({ type: 'set_court_policy', policyId })}
          onMenxiaReview={(approve) => sendWs({ type: 'menxia_review', approve })}
          onConductPersonnelReview={() => sendWs({ type: 'conduct_personnel_review' })}
          onHoldRitesAction={(action) => sendWs({ type: 'hold_rites_action', action })}
          onDrillArmy={() => sendWs({ type: 'drill_army' })}
          onConductInterrogation={() => sendWs({ type: 'conduct_interrogation' })}
          onUpgradeWaterworks={() => sendWs({ type: 'upgrade_waterworks' })}
          onRefreshChancellorReport={() => sendWs({ type: 'refresh_chancellor_report' })}
          onPromoteTalent={(talentId) => sendWs({ type: 'promote_talent', talentId })}
          onDemoteTalent={(talentId) => sendWs({ type: 'demote_talent', talentId })}
          onTreatTalent={(talentId) => sendWs({ type: 'treat_talent', talentId })}
          onSetHeir={(talentId) => sendWs({ type: 'set_heir', talentId })}
          onConsultMemorial={(memorialId) => sendWs({ type: 'consult_memorial', memorialId })}
          onResolveMemorial={(memorialId, decision) =>
            sendWs({ type: 'resolve_memorial', memorialId, decision })
          }
          onDraftMemorial={(kind) => sendWs({ type: 'draft_memorial', kind })}
          onRespondRebellion={(choice) => sendWs({ type: 'respond_rebellion', choice })}
          onFoundCity={(templateId) => sendWs({ type: 'found_city', templateId })}
          onUpgradeCity={(cityId, action) => sendWs({ type: 'upgrade_city', cityId, action })}
          onBuildFortress={(cityId) => sendWs({ type: 'build_fortress', cityId })}
          onUpgradeFortress={(fortressId, action) =>
            sendWs({ type: 'upgrade_fortress', fortressId, action })
          }
          onManageFarming={(kind, action) => sendWs({ type: 'manage_farming', kind, action })}
          onTravelToSite={(x, y, label) => sendWs({ type: 'travel_to_site', x, y, label })}
          onRecruitUnit={(unitType, count) => sendWs({ type: 'recruit_unit', unitType, count })}
          onTrainUnits={() => sendWs({ type: 'train_units' })}
          onResearchTech={(techId) => sendWs({ type: 'research_tech', techId })}
          onBuildCanal={(templateId) => sendWs({ type: 'build_canal', templateId })}
          onResolveDeptRequest={(requestId, action) =>
            sendWs({ type: 'resolve_dept_request', requestId, action })
          }
          onCreateCustomDept={(name, directorTalentId, staffCount, dutyKind) =>
            sendWs({ type: 'create_custom_dept', name, directorTalentId, staffCount, dutyKind })
          }
          onManageCustomDept={(deptId, action, delta, directorTalentId) =>
            sendWs({ type: 'manage_custom_dept', deptId, action, delta, directorTalentId })
          }
          onDelegateRegency={(talentId) => sendWs({ type: 'delegate_regency', talentId })}
          onStartPersonalExpedition={(targetId) =>
            sendWs({ type: 'start_personal_expedition', targetId })
          }
          onReturnFromExpedition={() => sendWs({ type: 'return_from_expedition' })}
          onDispatchGeneralCampaign={(generalTalentId, targetId, commandText, units) =>
            sendWs({ type: 'dispatch_general_campaign', generalTalentId, targetId, commandText, units })
          }
          onExpandUrbanCharter={(action) => sendWs({ type: 'expand_urban_charter', action })}
          onSuppressBandits={(unitsCommitted) => sendWs({ type: 'suppress_bandits', unitsCommitted })}
          onPriceOfficeAction={(action) => sendWs({ type: 'price_office_action', action })}
          onCabinetAssign={(side, talentId, duty) =>
            sendWs({ type: 'cabinet_assign', side, talentId, duty })
          }
          onCabinetAction={(action) => sendWs({ type: 'cabinet_action', action })}
          onSpyAgencyAction={(action, name, directorTalentId, delta) =>
            sendWs({ type: 'spy_agency_action', action, name, directorTalentId, delta })
          }
          onInvestigateMinister={(targetTalentId) =>
            sendWs({ type: 'investigate_minister', targetTalentId })
          }
          onTalkToMinister={(targetTalentId, intent, promptText) =>
            sendWs({ type: 'talk_to_minister', targetTalentId, intent, promptText })
          }
          onApproveMinisterSuggestion={(targetTalentId, logIndex, logId) =>
            sendWs({ type: 'approve_minister_suggestion', targetTalentId, logIndex, logId })
          }
          onMinisterAction={(targetTalentId, action) =>
            sendWs({ type: 'minister_action', targetTalentId, action })
          }
          onResolveAccusation={(accusationId, decision) =>
            sendWs({ type: 'resolve_accusation', accusationId, decision })
          }
          onInnerCourtTransfer={(direction, gold, food) =>
            sendWs({ type: 'inner_court_transfer', direction, gold, food })
          }
          onInnerCourtStaff={(role, delta) =>
            sendWs({ type: 'inner_court_staff', role, delta })
          }
        />
      )}

      {screen === 'playing' && worldMapOpen && island && me && (
        <WorldMapModal
          island={island}
          me={me}
          onClose={() => setWorldMapOpen(false)}
          onTravelToSite={(x, y, label) => {
            sendWs({ type: 'travel_to_site', x, y, label });
            setWorldMapOpen(false);
          }}
          onOpenEmpireTab={() => {
            setWorldMapOpen(false);
            setFeudalInitialTab('empire');
            setFeudalOpen(true);
          }}
          onBuildCanal={(templateId) => sendWs({ type: 'build_canal', templateId })}
          onAssignCityLeader={(cityId, role, talentId) =>
            sendWs({ type: 'assign_city_leader', cityId, role, talentId })
          }
          onCabinetAction={(action) => sendWs({ type: 'cabinet_action', action })}
          onSuppressBandits={(unitsCommitted) => sendWs({ type: 'suppress_bandits', unitsCommitted })}
          onEnterPlayableCity={(cityId) => {
            setWorldMapOpen(false);
            enterStorybookCity(cityId);
          }}
          onEnterPlayablePalace={() => {
            setWorldMapOpen(false);
            enterStorybookPalace();
          }}
          onEnterPlayablePalaceRoom={(roomId) => {
            setWorldMapOpen(false);
            enterPalaceRoomDetail(roomId);
            const spec = PALACE_ROOM_SPEC_MAP[roomId];
            showNotice(
              'info',
              `已進入「${spec.name}」近景（人物比例 ×${spec.detailSpriteScale.toFixed(2)}${spec.supports3D ? ' · 可切換 3D 實景' : ''}）`
            );
          }}
        />
      )}

      {screen === 'playing' && tribeOpen && island && me && (
        <TribePanel
          island={island}
          me={me}
          proposalsForMe={proposalsForMe}
          onClose={() => setTribeOpen(false)}
          onShare={(targetId, item: keyof Inventory, amount) =>
            sendWs({ type: 'cooperate_share', targetId, item, amount })
          }
          onCoopBuild={(targetId) => sendWs({ type: 'cooperate_build', targetId })}
          onCareBaby={(babyId) => sendWs({ type: 'care_baby', babyId })}
          onProposeMarriage={(targetId) => sendWs({ type: 'propose_marriage', targetId })}
          onRespondMarriage={(proposalId, accept) =>
            sendWs({ type: 'respond_marriage', proposalId, accept })
          }
          onPrepareBaby={() => sendWs({ type: 'prepare_baby' })}
        />
      )}

      {screen === 'paused' && (
        <PauseModal
          onResume={() => {
            sendWs({ type: 'set_paused', paused: false });
            setScreen('playing');
          }}
          onCopyInvite={handleCopyInvite}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {guideOpen && <GuideModal onClose={() => setGuideOpen(false)} />}

      {inviteOpen && (() => {
        const urls = getInviteUrls();
        return (
          <InviteModal
            islandId={(islandId || 'main').trim() || 'main'}
            inviteUrl={urls.sharedUrl}
            localUrl={urls.localUrl}
            isDevPreviewHost={urls.isDevPreviewHost}
            onClose={() => setInviteOpen(false)}
          />
        );
      })()}

      {screen === 'gameover' && island && (!me || !me.alive) && (
        <GameOverModal
          player={me}
          population={Object.keys(island.players).length}
          heirName={island.civilization.feudal?.heirName ?? null}
          officerName={island.civilization.officerName ?? null}
          respawning={respawning}
          respawnError={respawnError}
          onRespawn={(nextGender) => {
            if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
              const errMsg = '伺服器目前斷線或正在重連，無法重生，請稍候再按「重新登島」。';
              setRespawnError(errMsg);
              soundEngine.playError();
              showNotice('error', errMsg);
              return;
            }
            setRespawnError(null);
            setRespawning(true);
            respawnPendingRef.current = true;
            if (respawnTimeoutRef.current !== null) {
              window.clearTimeout(respawnTimeoutRef.current);
            }
            respawnTimeoutRef.current = window.setTimeout(() => {
              respawnTimeoutRef.current = null;
              if (respawnPendingRef.current) {
                respawnPendingRef.current = false;
                setRespawning(false);
                const timeoutMsg = '重生請求逾時（伺服器尚未回應），請再試一次或檢查連線。';
                setRespawnError(timeoutMsg);
                soundEngine.playError();
                showNotice('error', timeoutMsg);
              }
            }, 6000);
            try {
              wsRef.current.send(JSON.stringify({ type: 'respawn', gender: nextGender }));
            } catch {
              respawnPendingRef.current = false;
              if (respawnTimeoutRef.current !== null) {
                window.clearTimeout(respawnTimeoutRef.current);
                respawnTimeoutRef.current = null;
              }
              setRespawning(false);
              const failMsg = '送出重生請求失敗，請稍候再試。';
              setRespawnError(failMsg);
              soundEngine.playError();
              showNotice('error', failMsg);
            }
          }}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </div>
  );
}
