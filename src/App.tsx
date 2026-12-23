import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CivilizationPanel, type CivTab } from './components/CivilizationPanel';
import { GameHud } from './components/GameHud';
import { SkillPanel } from './components/SkillPanel';
import { SlaveOverseerWidget } from './components/SlaveOverseerWidget';
import { GameOverModal, GuideModal, InviteModal, PauseModal } from './components/StatusModals';
import { TitleScreen, type SavedProgressInfo } from './components/TitleScreen';
import { TribePanel } from './components/TribePanel';
import { IslandRenderer } from './game/renderer';
import {
  buildMultiplayerInviteUrls,
  clampToWalkableIsland,
  distanceBetween,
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
  const [guideOpen, setGuideOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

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
  const manualCloseRef = useRef<boolean>(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const lastPersistAtRef = useRef<number>(0);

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
    }
  }, []);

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
        if (!isAutoReconnect) {
          setConnecting(false);
          setTitleError('連線至孤島伺服器失敗，請重試');
        }
      };

      ws.onclose = () => {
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
            showNotice('info', '🔄 伺服器重啟更新中，正在自動重連並保留進度…');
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
          if (wasReconnecting && screenRef.current === 'paused') {
            showNotice('success', '✅ 已自動重新連線，進度已完整保留！');
          } else {
            setScreen('playing');
            document.body.dataset.state = 'playing';
            if (wasReconnecting) {
              showNotice('success', '✅ 已自動重新連線，進度已完整保留！');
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

          if (incomingMe && !incomingMe.alive && screenRef.current === 'playing') {
            setScreen('gameover');
          }
        } else if (msg.type === 'chat:message') {
          soundEngine.playChat();
          if (msg.message.kind === 'wedding' || msg.message.kind === 'birth' || msg.message.kind === 'history') {
            soundEngine.playWedding();
          } else if (msg.message.kind === 'skill' || msg.message.kind === 'war') {
            soundEngine.playCraft();
          }
        } else if (msg.type === 'proposal:received') {
          soundEngine.playWedding();
          setTribeOpen(true);
          showNotice('info', `${msg.proposal.fromName} 向你提出了求婚！請在部落面板回應。`);
        } else if (msg.type === 'notice') {
          if (msg.level === 'error') soundEngine.playError();
          else if (msg.level === 'success') soundEngine.playCraft();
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
    let bestDist = 165;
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

  const handleCraft = useCallback(
    (action: CraftAction) => {
      sendWs({ type: 'craft', action });
      soundEngine.playCraft();
      const me = playerIdRef.current ? islandRef.current?.players[playerIdRef.current] : null;
      if (me) {
        rendererRef.current.spawnParticles(me.x, me.y, 12, '#F6C445', 'spark', 75);
      }
    },
    [sendWs]
  );

  const handleConsume = useCallback(
    (item: 'food' | 'cooked' | 'salve' | 'water' | 'rest') => {
      sendWs({ type: 'consume', item });
      soundEngine.playConsume();
    },
    [sendWs]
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
        if (inviteOpen) {
          setInviteOpen(false);
          return;
        }
        if (guideOpen) {
          setGuideOpen(false);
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
          keysRef.current.clear();
          return;
        }
        if (screenRef.current === 'paused') {
          setScreen('playing');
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
        handleAttackNearest();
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
  }, [civOpen, guideOpen, handleAttackNearest, handleConsume, handleCraft, handleGatherNearest, inviteOpen, joinIsland, sendWs, skillOpen, tribeOpen]);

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
            const speed =
              me.isSailing && me.shipTier > 0
                ? SHIP_DEFINITIONS[me.shipTier as 1 | 2 | 3].speed + sailSpeedBonus
                : me.role === 'baby'
                  ? 155
                  : 235;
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
            } else if (distanceBetween(me.x, me.y, pendingNode.x, pendingNode.y) <= 135) {
              pendingGatherNodeIdRef.current = null;
              targetPointRef.current = null;
              me.vx = 0;
              me.vy = 0;
              sendWs({ type: 'move', x: me.x, y: me.y, vx: 0, vy: 0, facing: me.facing });
              triggerGatherNode(pendingNode);
            }
          }

          let minNodeDist = 165;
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

      rendererRef.current.updateParticles(dt);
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
        bestEnemy?.id ?? null
      );

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [sendWs, triggerGatherNode]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (screen !== 'playing' || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const worldX = clickX - rect.width / 2 + rendererRef.current.camX;
    const worldY = clickY - rect.height / 2 + rendererRef.current.camY;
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
        if (distanceBetween(currentMe.x, currentMe.y, clickedNode.x, clickedNode.y) <= 165) {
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
    setGuideOpen(false);
    setInviteOpen(false);
    setSavedRecord(loadSavedRecord(islandId));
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
        className="block w-full h-full cursor-crosshair"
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
          onToggleMute={() => {
            soundEngine.muted = !soundEngine.muted;
            setMuted(soundEngine.muted);
          }}
          onTogglePause={() => setScreen((s) => (s === 'paused' ? 'playing' : 'paused'))}
          onOpenGuide={() => setGuideOpen(true)}
          onToggleTribe={() => {
            setSkillOpen(false);
            setCivOpen(false);
            setTribeOpen((o) => !o);
          }}
          onToggleSkills={() => {
            setTribeOpen(false);
            setCivOpen(false);
            setSkillOpen((o) => !o);
          }}
          onToggleCiv={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivTab('eras');
            setCivOpen((o) => !o);
          }}
          onOpenSlaves={() => {
            setTribeOpen(false);
            setSkillOpen(false);
            setCivTab('slaves');
            setCivOpen(true);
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

      {screen === 'playing' && island && me && (
        <SlaveOverseerWidget
          island={island}
          hiddenByDrawer={civOpen || skillOpen || tribeOpen}
          onSetSlaveWorkflow={(workflow) => sendWs({ type: 'set_slave_workflow', workflow })}
          onOpenSlaveCamp={() => {
            setTribeOpen(false);
            setSkillOpen(false);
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
          onResume={() => setScreen('playing')}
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

      {screen === 'gameover' && island && (
        <GameOverModal
          player={me}
          population={Object.keys(island.players).length}
          onRespawn={(nextGender) => {
            sendWs({ type: 'respawn', gender: nextGender });
            setScreen('playing');
          }}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </div>
  );
}
