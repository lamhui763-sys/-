import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import {
  analyzeIslandShortages,
  applySurvivalDecay,
  awardSkillXp,
  BABY_MATERIAL_REQUIREMENTS,
  BUILD_COSTS,
  buildHistoryLogEntry,
  buildSlaveLogEntry,
  canBuildShip,
  canCraftWithSkills,
  canMarry,
  canSelectProfession,
  canUpgradeSlaveToSeniorOverseer,
  checkBabyEligibility,
  checkEraAdvancement,
  clampToWalkableIsland,
  classifyAiProviderError,
  computeIslandDefensePower,
  computeNodeRespawnMs,
  computePlayerAttackDamage,
  computePlayerFleetPower,
  computeSlaveEfficiency,
  CRAFT_ITEM_GUIDES,
  createInitialIslandState,
  createSpawnPlayer,
  deductInventoryCost,
  distanceBetween,
  ERA_DEFINITIONS,
  extractJsonObject,
  findOutpostAt,
  getBiomeAt,
  getDayPhase,
  getEnvironmentModifiers,
  getEraIndex,
  getIslandNormalizedDistance,
  getJoinRoleForPopulation,
  getNextSeason,
  getNextSeniorOverseerRequirement,
  getTerrainAt,
  hasInventoryCost,
  ISLAND_CENTER_X,
  ISLAND_CENTER_Y,
  ISLAND_RADIUS_Y,
  isNewPlayerEligibleForOfficer,
  PROFESSION_DEFINITIONS,
  resolveNavalExpedition,
  restoreIslandSnapshot,
  SEASON_CYCLE_SECONDS,
  SEASON_DEFINITIONS,
  SHIP_DEFINITIONS,
  shouldRestoreIslandSnapshot,
  SKILL_DEFINITIONS,
  SLAVE_WORKFLOW_DEFINITIONS,
} from './src/shared/rules';
import type {
  ChatMessage,
  CivilizationTreasury,
  ClientWsMessage,
  CraftAction,
  Gender,
  Inventory,
  IslandState,
  IslandSummary,
  Player,
  ServerWsMessage,
  SkillId,
  SlaveFocusResource,
  SlaveWorkflowId,
} from './src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const INVENTORY_LABELS: Record<keyof Inventory, string> = {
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
  cookedFood: '烹飪料理',
  salve: '草藥膏',
  water: '淡水',
};

const TREASURY_LABELS: Record<keyof CivilizationTreasury, string> = {
  wood: '原木',
  stone: '石塊',
  iron: '鐵礦',
  coal: '煤炭',
  gold: '金礦',
  food: '糧食',
  water: '淡水',
};

const islands = new Map<string, IslandState>();
const clientMeta = new Map<WebSocket, { playerId: string; islandId: string }>();
const playerSockets = new Map<string, WebSocket>();

const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'islands.json');

function loadIslandsFromDisk() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
          if (v && typeof v === 'object') {
            islands.set(k, v as IslandState);
          }
        }
      }
    }
  } catch (err) {
    console.error('Failed to load islands from disk:', err);
  }
}

function saveIslandsToDisk() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const obj = Object.fromEntries(islands.entries());
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(obj), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Failed to save islands from disk:', err);
  }
}

loadIslandsFromDisk();

function getOrCreateIsland(islandId: string): IslandState {
  const cleanId = (islandId || 'main').trim().toLowerCase().slice(0, 32) || 'main';
  let island = islands.get(cleanId);
  if (!island) {
    const label = cleanId === 'main' ? '永恆群島' : `群島 · ${cleanId}`;
    island = createInitialIslandState(cleanId, label);
    islands.set(cleanId, island);
  }
  return island;
}

getOrCreateIsland('main');

function makeIslandSummary(island: IslandState): IslandSummary {
  const onlineCount = Object.values(island.players).filter((p) => playerSockets.has(p.id)).length;
  return {
    id: island.id,
    name: island.name,
    population: onlineCount,
    joinRole: getJoinRoleForPopulation(onlineCount),
    day: island.day,
    season: island.environment.season,
    era: island.civilization.era,
    defensePower: computeIslandDefensePower(island),
    shipsBuilt: island.civilization.shipsBuilt,
    overlordIslandId: island.civilization.overlordIslandId,
    overlordIslandName: island.civilization.overlordIslandName,
    shelterLevel: island.structures.shelterLevel,
    campfireLit: island.structures.campfireLit,
    waitingCradles: island.babyCradles.length,
  };
}

function sendToSocket(ws: WebSocket | undefined, payload: ServerWsMessage) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToIsland(islandId: string, payload: ServerWsMessage, excludePlayerId?: string) {
  const serialized = JSON.stringify(payload);
  for (const [ws, meta] of clientMeta.entries()) {
    if (meta.islandId === islandId && meta.playerId !== excludePlayerId && ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function pushMessage(island: IslandState, msg: Omit<ChatMessage, 'id' | 'timestamp'>): ChatMessage {
  const full: ChatMessage = {
    ...msg,
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };
  island.messages.push(full);
  if (island.messages.length > 60) {
    island.messages.splice(0, island.messages.length - 60);
  }
  return full;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function grantSkill(
  ws: WebSocket | undefined,
  island: IslandState,
  player: Player,
  skillId: SkillId,
  baseXp: number
) {
  const wellFedMult = player.hunger >= 50 ? 1.25 : 1;
  const spouseBonus =
    player.spouseId &&
    island.players[player.spouseId] &&
    distanceBetween(player.x, player.y, island.players[player.spouseId].x, island.players[player.spouseId].y) < 260
      ? 1.25
      : 1;
  const envMods = getEnvironmentModifiers(island.environment.season, getDayPhase(island.dayTime));
  const envMult = envMods.skillXpMultipliers[skillId] ?? 1;
  const totalXp = Math.round(baseXp * wellFedMult * spouseBonus * envMult);
  const res = awardSkillXp(player.skills, skillId, totalXp);
  player.skills = res.skills;

  if (res.leveledUp) {
    island.civilization.knowledgePoints += 2;
    const meta = SKILL_DEFINITIONS[skillId];
    const perk = meta.perks[res.newLevel - 1] || '';
    sendToSocket(ws, {
      type: 'notice',
      level: 'success',
      text: `🌟 「${meta.name}」提升至 Lv.${res.newLevel}！（+2 知識點數）${perk}`,
    });
    pushMessage(island, {
      senderId: 'system',
      senderName: '技能進階',
      senderGender: player.gender,
      senderRole: player.role,
      kind: 'skill',
      text: `✨ ${player.name} 將「${meta.name}」精進到了 Lv.${res.newLevel}（部落 +2 知識點數）！`,
    });
  }
}

interface OpenRouterCandidate {
  model: string;
  extra?: Record<string, unknown>;
}

async function fetchOpenRouterCandidate(
  candidate: OpenRouterCandidate,
  apiKey: string,
  referer: string,
  systemInstruction: string,
  prompt: string,
  signal: AbortSignal
): Promise<string> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': referer,
      'X-Title': 'Castaway Isle',
    },
    body: JSON.stringify({
      model: candidate.model,
      temperature: 0.2,
      ...(candidate.extra ?? {}),
      messages: [
        { role: 'system', content: `${systemInstruction}\n請務必使用繁體中文回答，並只輸出純 JSON 物件格式，不要附加其他說明文字。` },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter API error (${res.status}) [${candidate.model}]: ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;
  if (!rawContent || !rawContent.trim()) {
    throw new Error(`OpenRouter model ${candidate.model} returned empty content`);
  }
  const extracted = extractJsonObject(rawContent);
  JSON.parse(extracted);
  return extracted;
}

async function callOpenRouterJson(systemInstruction: string, prompt: string): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY?.replace(/\s+/g, '').trim();
  if (!apiKey) throw new Error('OPENROUTER_API_KEY not configured');

  const configuredModel = process.env.OPENROUTER_MODEL?.trim();
  const referer = process.env.APP_URL?.trim() || 'http://localhost:3000';

  const primaryBatch: OpenRouterCandidate[] = [
    ...(configuredModel && configuredModel !== 'openrouter/free'
      ? [{ model: configuredModel }]
      : []),
    { model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free' },
    { model: 'nvidia/nemotron-3.5-lightning:free', extra: { reasoning: { enabled: false } } },
    { model: 'z-ai/glm-5.3:free', extra: { reasoning: { effort: 'low' } } },
  ];

  const fallbackBatch: OpenRouterCandidate[] = [
    { model: 'openrouter/free' },
    { model: 'liquid/lfm-3-1.7b:free' },
    { model: 'nvidia/nemotron-3.5-super-vl:free' },
    { model: 'google/gemma-4-26b-a4b-it:free' },
  ];

  const batches = [primaryBatch, fallbackBatch];
  let lastErrors: string[] = [];

  for (const batch of batches) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const winner = await Promise.any(
        batch.map((candidate) =>
          fetchOpenRouterCandidate(candidate, apiKey, referer, systemInstruction, prompt, controller.signal)
        )
      );
      controller.abort();
      return winner;
    } catch (aggErr) {
      controller.abort();
      const errs =
        aggErr instanceof AggregateError
          ? aggErr.errors.map((e) => (e instanceof Error ? e.message : String(e)))
          : [aggErr instanceof Error ? aggErr.message : String(aggErr)];
      lastErrors = errs;
      const authErr = errs.find((msg) => msg.includes('(401)') || msg.includes('(402)'));
      if (authErr) {
        throw new Error(authErr);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastErrors.join(' | ') || 'OpenRouter API 失敗');
}

async function callMistralJson(systemInstruction: string, prompt: string): Promise<string> {
  const apiKey = process.env.MISTRAL_API_KEY?.replace(/\s+/g, '').trim();
  if (!apiKey) throw new Error('MISTRAL_API_KEY not configured');

  const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'mistral-small-latest',
      messages: [
        { role: 'system', content: `${systemInstruction}\n請務必輸出純 JSON 格式。` },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Mistral API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return extractJsonObject(data.choices?.[0]?.message?.content ?? '{}');
}

async function callAiWithFallback(
  systemInstruction: string,
  prompt: string
): Promise<{ text: string; provider: 'openrouter' | 'mistral' | 'gemini' }> {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.replace(/\s+/g, '').trim();
  const mistralKey = process.env.MISTRAL_API_KEY?.replace(/\s+/g, '').trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  let openRouterErrMsg: string | null = null;
  let mistralErrMsg: string | null = null;
  let geminiErrMsg: string | null = null;

  if (openRouterKey) {
    try {
      const text = await callOpenRouterJson(systemInstruction, prompt);
      return { text, provider: 'openrouter' };
    } catch (orErr) {
      openRouterErrMsg = orErr instanceof Error ? orErr.message : String(orErr);
      console.error('OpenRouter primary call failed, trying fallback:', openRouterErrMsg);
    }
  }

  if (geminiKey) {
    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    try {
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: { systemInstruction, responseMimeType: 'application/json' },
      });
      return { text: extractJsonObject(resp.text ?? '{}'), provider: 'gemini' };
    } catch (gErr: unknown) {
      const msg = gErr instanceof Error ? gErr.message : String(gErr);
      geminiErrMsg = msg;
      if (msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE') || msg.includes('RESOURCE_EXHAUSTED')) {
        try {
          const resp2 = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: prompt,
            config: { systemInstruction, responseMimeType: 'application/json' },
          });
          return { text: extractJsonObject(resp2.text ?? '{}'), provider: 'gemini' };
        } catch (gErr2: unknown) {
          geminiErrMsg = gErr2 instanceof Error ? gErr2.message : String(gErr2);
        }
      }
    }
  }

  if (mistralKey) {
    try {
      const text = await callMistralJson(systemInstruction, prompt);
      return { text, provider: 'mistral' };
    } catch (mistralErr) {
      mistralErrMsg = mistralErr instanceof Error ? mistralErr.message : String(mistralErr);
    }
  }

  if (!openRouterKey && !mistralKey && !geminiKey) {
    throw new Error('尚未設定任何 AI API 金鑰（OPENROUTER_API_KEY、GEMINI_API_KEY 或 MISTRAL_API_KEY）。');
  }

  const combinedErr = new Error(
    [
      openRouterErrMsg ? `OpenRouter: ${openRouterErrMsg}` : '',
      geminiErrMsg ? `Gemini: ${geminiErrMsg}` : '',
      mistralErrMsg ? `Mistral: ${mistralErrMsg}` : '',
    ]
      .filter(Boolean)
      .join(' | ') || 'AI 服務請求失敗'
  ) as Error & { openRouterErr?: string | null; mistralErr?: string | null; geminiErr?: string | null };
  combinedErr.openRouterErr = openRouterErrMsg;
  combinedErr.mistralErr = mistralErrMsg;
  combinedErr.geminiErr = geminiErrMsg;
  throw combinedErr;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/islands', (_req, res) => {
    const list = Array.from(islands.values()).map(makeIslandSummary);
    res.json({ islands: list });
  });

  app.get('/api/island/:id', (req, res) => {
    const island = getOrCreateIsland(req.params.id);
    res.json(makeIslandSummary(island));
  });

  app.post('/api/ai/advisor', async (req, res) => {
    const rawId = typeof req.body?.islandId === 'string' ? req.body.islandId : 'main';
    const island = islands.get(rawId.trim().toLowerCase() || 'main') ?? getOrCreateIsland(rawId);
    const analysis = analyzeIslandShortages(island);
    const efficiency = computeSlaveEfficiency(
      island.civilization.slaves,
      island.civilization.activeSlaveTask,
      island.environment.season,
      Boolean(island.civilization.officerId),
      island.civilization.seniorOverseers,
      island.civilization.aiFocusResource ?? 'all'
    );

    const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.replace(/\s+/g, '').trim());
    const hasMistral = Boolean(process.env.MISTRAL_API_KEY?.replace(/\s+/g, '').trim());
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    if (!hasOpenRouter && !hasMistral && !hasGemini) {
      return res.status(503).json({
        error: '尚未設定任何 AI API 金鑰（OPENROUTER_API_KEY、GEMINI_API_KEY 或 MISTRAL_API_KEY）。',
        shortages: analysis.shortages,
        missingStructures: analysis.missingStructures,
        efficiency,
        recommendedWorkflow: analysis.recommendedWorkflow,
        recommendedCraft: analysis.recommendedCraft,
      });
    }

    try {
      const prompt = [
        `島嶼名稱：${island.name}，目前天數：第 ${island.day} 天，季節：${SEASON_DEFINITIONS[island.environment.season].name}`,
        `文明時代：${ERA_DEFINITIONS[island.civilization.era].name}（進度 ${Math.floor(island.civilization.eraProgress)}/${ERA_DEFINITIONS[island.civilization.era].requiredProgress}）`,
        `奴隸數：${island.civilization.slaves} 人，官員：${island.civilization.officerName ?? '未任命'}，當前工作流：${SLAVE_WORKFLOW_DEFINITIONS[island.civilization.activeSlaveTask].name}（產出：${efficiency.headline}）`,
        `國庫庫存：木=${island.civilization.treasury.wood}, 石=${island.civilization.treasury.stone}, 鐵=${island.civilization.treasury.iron}, 煤=${island.civilization.treasury.coal}, 金=${island.civilization.treasury.gold}, 糧=${island.civilization.treasury.food}, 水=${island.civilization.treasury.water}`,
        `設施狀況：木屋Lv.${island.structures.shelterLevel}/3, 營火點燃=${island.structures.campfireLit}, 集水器Lv.${island.structures.waterCollectorLevel}, 科學機器=${island.structures.scienceBuilt}, 造船塢Lv.${island.structures.shipyardLevel}/3, 奴隸所=${island.structures.slaveCampBuilt ? '已建成' : '未建造'}`,
        `偵測到短缺：${analysis.shortages.map((s) => `${s.label}(${s.current}/${s.target})`).join('、') || '無明顯短缺'}`,
        `待建建築：${analysis.missingStructures.map((m) => m.label).join('、') || '齊全'}`,
      ].join('\n');

      const systemInstruction =
        '你是《孤島餘生》的「奴隸督導官」AI 戰略顧問。請用繁體中文、精簡扼要（60至90字內）指出目前最嚴重的島嶼物資短缺，並明確建議島主讓奴隸切換哪種自動化工作流（gathering/repair/storage）及優先建造什麼建築物。請輸出包含 advice, recommendedWorkflow (只能是 gathering/repair/storage), recommendedCraft (只能填入英文代號：slave_camp|shelter|campfire|fire_pit|water_collector|fish_trap|crock_pot|science_machine|lighthouse|shipyard) 的 JSON。';

      const { text: responseText, provider } = await callAiWithFallback(systemInstruction, prompt);
      const parsed = JSON.parse(extractJsonObject(responseText)) as {
        advice?: string;
        recommendedWorkflow?: SlaveWorkflowId;
        recommendedCraft?: CraftAction | CraftAction[];
      };
      const advice = parsed.advice?.trim() || analysis.summaryText;
      const wf: SlaveWorkflowId =
        parsed.recommendedWorkflow === 'repair' || parsed.recommendedWorkflow === 'storage'
          ? parsed.recommendedWorkflow
          : parsed.recommendedWorkflow === 'gathering'
            ? 'gathering'
            : analysis.recommendedWorkflow;
      const rawCraft = Array.isArray(parsed.recommendedCraft)
        ? parsed.recommendedCraft.find((c) => typeof c === 'string' && c in BUILD_COSTS)
        : parsed.recommendedCraft;
      const validCraft =
        typeof rawCraft === 'string' && rawCraft in BUILD_COSTS
          ? (rawCraft as CraftAction)
          : analysis.recommendedCraft;

      island.civilization.aiAdvisorNote = advice;
      island.civilization.aiAdvisorRecommendedTask = wf;
      island.civilization.aiAdvisorRecommendedCraft = validCraft;
      island.civilization.aiAdvisorUpdatedAt = Date.now();
      saveIslandsToDisk();
      broadcastToIsland(island.id, { type: 'state:sync', island });

      return res.json({
        advice,
        provider,
        recommendedWorkflow: wf,
        recommendedCraft: island.civilization.aiAdvisorRecommendedCraft,
        shortages: analysis.shortages,
        missingStructures: analysis.missingStructures,
        efficiency,
        updatedAt: island.civilization.aiAdvisorUpdatedAt,
      });
    } catch (err: unknown) {
      const typedErr = err as Error & { openRouterErr?: string | null; mistralErr?: string | null; geminiErr?: string | null };
      const classified = classifyAiProviderError(
        typedErr?.mistralErr ?? null,
        typedErr?.geminiErr ?? (!typedErr?.openRouterErr && !typedErr?.mistralErr && typedErr instanceof Error ? typedErr.message : null),
        typedErr?.openRouterErr ?? null
      );
      return res.status(classified.status).json({
        error: classified.message,
        shortages: analysis.shortages,
        missingStructures: analysis.missingStructures,
        efficiency,
        recommendedWorkflow: analysis.recommendedWorkflow,
        recommendedCraft: analysis.recommendedCraft,
      });
    }
  });

  app.post('/api/ai/command', async (req, res) => {
    const rawId = typeof req.body?.islandId === 'string' ? req.body.islandId : 'main';
    const playerId = typeof req.body?.playerId === 'string' ? req.body.playerId : '';
    const command = typeof req.body?.command === 'string' ? req.body.command.trim().slice(0, 220) : '';
    if (!command) {
      return res.status(400).json({ error: '請輸入給事務執行官 AI 的指令內容。' });
    }

    const island = islands.get(rawId.trim().toLowerCase() || 'main') ?? getOrCreateIsland(rawId);
    const actingPlayer = (playerId && island.players[playerId]) || Object.values(island.players)[0] || null;
    const isAuthorized =
      !island.civilization.lordId ||
      (actingPlayer &&
        (actingPlayer.id === island.civilization.lordId || actingPlayer.id === island.civilization.officerId));

    if (!isAuthorized) {
      const denyText = '僅限「島主」或受封「官員」可向事務執行官 AI 下達全島執行指令。';
      const denyMsg = pushMessage(island, {
        senderId: 'ai-officer',
        senderName: '事務執行官 AI',
        senderGender: 'male',
        senderRole: 'adult',
        kind: 'ai',
        text: `🤖 事務執行官 AI：${denyText}`,
      });
      broadcastToIsland(island.id, { type: 'chat:message', message: denyMsg });
      return res.status(403).json({ error: denyText });
    }

    const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.replace(/\s+/g, '').trim());
    const hasMistral = Boolean(process.env.MISTRAL_API_KEY?.replace(/\s+/g, '').trim());
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    if (!hasOpenRouter && !hasMistral && !hasGemini) {
      return res.status(503).json({
        error: '尚未設定任何 AI API 金鑰（OPENROUTER_API_KEY、GEMINI_API_KEY 或 MISTRAL_API_KEY），無法啟動事務執行官 AI。',
      });
    }

    const eff = computeSlaveEfficiency(
      island.civilization.slaves,
      island.civilization.activeSlaveTask,
      island.environment.season,
      Boolean(island.civilization.officerId),
      island.civilization.seniorOverseers,
      island.civilization.aiFocusResource ?? 'all'
    );
    const seniorReq = getNextSeniorOverseerRequirement(island.civilization.seniorOverseers);

    try {
      const contextLines = [
        `島主指令：「${command}」`,
        `島嶼：${island.name}（第 ${island.day} 天，${SEASON_DEFINITIONS[island.environment.season].name}）`,
        `文明時代：${ERA_DEFINITIONS[island.civilization.era].name}`,
        `奴隸數：${island.civilization.slaves}（其中高級督導 ${island.civilization.seniorOverseers} 名），已完成奴隸任務 ${island.civilization.slaveTasksCompleted}/${seniorReq.requiredTasks}，知識點數 ${island.civilization.knowledgePoints}/${seniorReq.requiredKnowledge}`,
        `目前奴隸工作流：${SLAVE_WORKFLOW_DEFINITIONS[island.civilization.activeSlaveTask].name}，專注資源：${island.civilization.aiFocusResource ?? 'all'}，產出：${eff.headline}`,
        `國庫：木=${island.civilization.treasury.wood}, 石=${island.civilization.treasury.stone}, 鐵=${island.civilization.treasury.iron}, 煤=${island.civilization.treasury.coal}, 金=${island.civilization.treasury.gold}, 糧=${island.civilization.treasury.food}, 水=${island.civilization.treasury.water}`,
        actingPlayer
          ? `下令者(${actingPlayer.name})背包：木=${actingPlayer.inventory.wood}, 枝=${actingPlayer.inventory.twigs}, 草=${actingPlayer.inventory.grass}, 石=${actingPlayer.inventory.stone}, 燧=${actingPlayer.inventory.flint}, 鐵=${actingPlayer.inventory.iron}, 金=${actingPlayer.inventory.gold}, 食=${actingPlayer.inventory.food}, 水=${actingPlayer.inventory.water}`
          : '',
        `建築狀態：木屋Lv.${island.structures.shelterLevel}/3, 營火=${island.structures.campfireLit}, 烹飪鍋=${island.structures.crockPotBuilt}, 科學機器=${island.structures.scienceBuilt}, 燈塔=${island.structures.lighthouseBuilt}, 造船塢Lv.${island.structures.shipyardLevel}/3, 集水器Lv.${island.structures.waterCollectorLevel}/3, 漁網Lv.${island.structures.fishTrapLevel}/3, 奴隸所=${island.structures.slaveCampBuilt}`,
      ]
        .filter(Boolean)
        .join('\n');

      const systemInstruction = [
        '你是《孤島餘生》中忠誠能幹的「事務執行官 AI」，直接聽命於島主與受封官員，負責以自然語言對話並立刻執行實際島務。',
        '請判斷島主意圖並回傳結構化 JSON：',
        '- 若島主命令奴隸採果/採漿果/覓食/打獵：action="set_workflow", workflow="gathering", focusResource="food"。',
        '- 若島主命令奴隸伐木/採木：action="set_workflow", workflow="gathering", focusResource="wood"。',
        '- 若島主命令奴隸採石/挖石：action="set_workflow", workflow="gathering", focusResource="stone"。',
        '- 若島主命令奴隸採鐵/採礦：action="set_workflow", workflow="storage", focusResource="iron"。',
        '- 若島主命令奴隸取水/集水：action="set_workflow", workflow="storage", focusResource="water"。',
        '- 若島主命令奴隸修補建築/照看營火：action="set_workflow", workflow="repair", focusResource="all"。',
        '- 若島主命令奴隸儲存物資/屯糧：action="set_workflow", workflow="storage", focusResource="all"。',
        '- 若島主命令建造設施（木屋 shelter、營火 campfire、石火坑 fire_pit、奴隸所 slave_camp、集水器 water_collector、漁網 fish_trap、烹飪鍋 crock_pot、科學機器 science_machine、燈塔 lighthouse、造船塢 shipyard）：action="craft", 並填入對應 craftAction。',
        '- 若島主命令買奴隸/招募奴隸：action="buy_slave"。',
        '- 若島主命令晉升高級督導/升級奴隸：action="upgrade_slave"。',
        '- 若只是詢問匯報或一般對話：action="report_only"。',
        'reply 請使用繁體中文，語氣像精明敬業的島主事務執行官（35-85字）。',
        '請輸出包含 reply, action, workflow, focusResource, craftAction 的純 JSON。',
      ].join('\n');

      const { text: responseText, provider } = await callAiWithFallback(systemInstruction, contextLines);
      const parsed = JSON.parse(responseText.trim()) as {
        reply?: string;
        action?: 'set_workflow' | 'craft' | 'buy_slave' | 'upgrade_slave' | 'report_only';
        workflow?: SlaveWorkflowId;
        focusResource?: SlaveFocusResource;
        craftAction?: CraftAction;
      };

      const action = parsed.action ?? 'report_only';
      let outcomeNote = '';

      if (action === 'set_workflow') {
        const wf: SlaveWorkflowId =
          parsed.workflow === 'repair' || parsed.workflow === 'storage' ? parsed.workflow : 'gathering';
        const focus: SlaveFocusResource =
          parsed.focusResource && ['all', 'food', 'wood', 'stone', 'water', 'iron'].includes(parsed.focusResource)
            ? parsed.focusResource
            : 'all';
        island.civilization.activeSlaveTask = wf;
        island.civilization.aiFocusResource = focus;

        const focusLabels: Record<SlaveFocusResource, string> = {
          all: '全項資源',
          food: '採果覓食',
          wood: '伐木採材',
          stone: '採石鑿礦',
          water: '淡水收集',
          iron: '鐵礦開採',
        };

        if (island.civilization.slaves > 0) {
          const nextEff = computeSlaveEfficiency(
            island.civilization.slaves,
            wf,
            island.environment.season,
            Boolean(island.civilization.officerId),
            island.civilization.seniorOverseers,
            focus
          );
          const bonusFood = focus === 'food' ? Math.max(1, Math.round(nextEff.foodPerCycle / 2)) : 0;
          const bonusWood = focus === 'wood' ? Math.max(1, Math.round(nextEff.woodPerCycle / 2)) : 0;
          const bonusStone = focus === 'stone' ? Math.max(1, Math.round(nextEff.stonePerCycle / 2)) : 0;
          const bonusWater = focus === 'water' ? Math.max(1, Math.round(nextEff.waterPerCycle / 2)) : 0;
          const bonusIron = focus === 'iron' ? Math.max(1, Math.round(nextEff.ironPerCycle / 2)) : 0;
          island.civilization.treasury.food += bonusFood;
          island.civilization.treasury.wood += bonusWood;
          island.civilization.treasury.stone += bonusStone;
          island.civilization.treasury.water += bonusWater;
          island.civilization.treasury.iron += bonusIron;
          island.civilization.slaveTasksCompleted += 1;
          island.civilization.knowledgePoints += 1;
          outcomeNote = `（已切換為【${SLAVE_WORKFLOW_DEFINITIONS[wf].name}·${focusLabels[focus]}】，${island.civilization.slaves} 名奴隸已立即出發，完成任務數 +1、知識點數 +1）`;
        } else {
          outcomeNote = `（已預先設定【${SLAVE_WORKFLOW_DEFINITIONS[wf].name}·${focusLabels[focus]}】，待建成奴隸所並買入奴隸後即刻生效）`;
        }
      } else if (action === 'craft' && parsed.craftAction && BUILD_COSTS[parsed.craftAction]) {
        const targetCraft = parsed.craftAction;
        const guideName = CRAFT_ITEM_GUIDES[targetCraft]?.name ?? targetCraft;
        const alreadyDone =
          (targetCraft === 'slave_camp' && island.structures.slaveCampBuilt) ||
          (targetCraft === 'science_machine' && island.structures.scienceBuilt) ||
          (targetCraft === 'crock_pot' && island.structures.crockPotBuilt) ||
          (targetCraft === 'lighthouse' && island.structures.lighthouseBuilt) ||
          (targetCraft === 'shelter' && island.structures.shelterLevel >= 3) ||
          (targetCraft === 'shipyard' && island.structures.shipyardLevel >= 3) ||
          (targetCraft === 'water_collector' && island.structures.waterCollectorLevel >= 3) ||
          (targetCraft === 'fish_trap' && island.structures.fishTrapLevel >= 3);

        if (alreadyDone) {
          outcomeNote = `（${guideName} 已達建造上限，無需重複建造）`;
        } else {
          const cost = BUILD_COSTS[targetCraft];
          const canPayCombined = (Object.keys(cost) as Array<keyof Inventory>).every((key) => {
            const need = cost[key] ?? 0;
            const inTreasury =
              key in island.civilization.treasury
                ? island.civilization.treasury[key as keyof CivilizationTreasury]
                : 0;
            const inBag = actingPlayer ? actingPlayer.inventory[key] ?? 0 : 0;
            return inTreasury + inBag >= need;
          });

          if (!canPayCombined) {
            if (island.civilization.slaves > 0) {
              island.civilization.activeSlaveTask = 'gathering';
              island.civilization.aiFocusResource = (cost.stone ?? 0) > (cost.wood ?? 0) ? 'stone' : 'wood';
            }
            outcomeNote = `（國庫與背包合計材料仍不足建造「${guideName}」，已先調度奴隸優先採集所需建材）`;
          } else {
            for (const key of Object.keys(cost) as Array<keyof Inventory>) {
              let rem = cost[key] ?? 0;
              if (rem <= 0) continue;
              if (key in island.civilization.treasury) {
                const tKey = key as keyof CivilizationTreasury;
                const take = Math.min(island.civilization.treasury[tKey], rem);
                island.civilization.treasury[tKey] -= take;
                rem -= take;
              }
              if (rem > 0 && actingPlayer) {
                actingPlayer.inventory[key] = Math.max(0, (actingPlayer.inventory[key] ?? 0) - rem);
              }
            }
            if (targetCraft === 'campfire') {
              island.structures.campfireLit = true;
              island.structures.campfireFuel = Math.min(480, island.structures.campfireFuel + 200);
            } else if (targetCraft === 'fire_pit') {
              island.structures.firePitBuilt = true;
              island.structures.campfireLit = true;
              island.structures.campfireFuel = Math.min(720, island.structures.campfireFuel + 360);
            } else if (targetCraft === 'shelter') {
              island.structures.shelterLevel = Math.min(3, island.structures.shelterLevel + 1);
              island.structures.shelterProgress = 0;
            } else if (targetCraft === 'water_collector') {
              island.structures.waterCollectorLevel = Math.min(3, island.structures.waterCollectorLevel + 1);
            } else if (targetCraft === 'fish_trap') {
              island.structures.fishTrapLevel = Math.min(3, island.structures.fishTrapLevel + 1);
            } else if (targetCraft === 'crock_pot') {
              island.structures.crockPotBuilt = true;
            } else if (targetCraft === 'science_machine') {
              island.structures.scienceBuilt = true;
            } else if (targetCraft === 'lighthouse') {
              island.structures.lighthouseBuilt = true;
              island.structures.campfireLit = true;
            } else if (targetCraft === 'shipyard') {
              island.structures.shipyardLevel = Math.min(3, island.structures.shipyardLevel + 1);
            } else if (targetCraft === 'slave_camp') {
              island.structures.slaveCampBuilt = true;
              if (actingPlayer && !actingPlayer.isSailing) {
                const spot = clampToWalkableIsland(actingPlayer.x + 52, actingPlayer.y + 18, false);
                island.structures.slaveCampX = Math.round(spot.x);
                island.structures.slaveCampY = Math.round(spot.y);
              }
            }
            island.civilization.eraProgress += 20;
            island.civilization.knowledgePoints += 2;
            if (island.civilization.slaves > 0) {
              island.civilization.slaveTasksCompleted += 1;
            }
            outcomeNote = `（已由執行官調撥國庫與奴隸竣工「${guideName}」！）`;
          }
        }
      } else if (action === 'buy_slave') {
        if (!island.structures.slaveCampBuilt) {
          outcomeNote = '（本島尚未建造「奴隸所」，請先建造後再買入奴隸）';
        } else if (island.civilization.treasury.gold >= 5) {
          island.civilization.treasury.gold -= 5;
          island.civilization.slaves += 1;
          outcomeNote = `（已從國庫撥款 5 金礦買入 1 名奴隸，目前共 ${island.civilization.slaves} 名）`;
        } else if (island.civilization.treasury.food >= 8) {
          island.civilization.treasury.food -= 8;
          island.civilization.slaves += 1;
          outcomeNote = `（已從國庫撥出 8 糧食買入 1 名奴隸，目前共 ${island.civilization.slaves} 名）`;
        } else {
          outcomeNote = '（國庫金礦與糧食不足，需 5 金礦或 8 糧食方可買入奴隸）';
        }
      } else if (action === 'upgrade_slave') {
        const upgCheck = canUpgradeSlaveToSeniorOverseer(island.civilization);
        if (!upgCheck.ok) {
          outcomeNote = `（暫無法晉升：${upgCheck.reason}）`;
        } else {
          island.civilization.knowledgePoints -= upgCheck.requiredKnowledge;
          island.civilization.seniorOverseers += 1;
          island.civilization.eraProgress += 25;
          outcomeNote = `（已消耗 ${upgCheck.requiredKnowledge} 知識點數晉升 1 名「高級督導」，現共 ${island.civilization.seniorOverseers} 名！）`;
        }
      }

      const finalReply = `${(parsed.reply ?? '遵命，島主！事務執行官已受理您的指令。').trim()}${outcomeNote}`;
      const aiMsg = pushMessage(island, {
        senderId: 'ai-officer',
        senderName: '事務執行官 AI',
        senderGender: 'male',
        senderRole: 'adult',
        kind: 'ai',
        text: finalReply,
      });

      saveIslandsToDisk();
      broadcastToIsland(island.id, { type: 'chat:message', message: aiMsg });
      broadcastToIsland(island.id, { type: 'state:sync', island });

      return res.json({
        ok: true,
        provider,
        reply: finalReply,
        action,
        message: aiMsg,
      });
    } catch (err: unknown) {
      const typedErr = err as Error & { openRouterErr?: string | null; mistralErr?: string | null; geminiErr?: string | null };
      const classified = classifyAiProviderError(
        typedErr?.mistralErr ?? null,
        typedErr?.geminiErr ?? (!typedErr?.openRouterErr && !typedErr?.mistralErr && typedErr instanceof Error ? typedErr.message : '事務執行官 AI 暫時無法回應'),
        typedErr?.openRouterErr ?? null
      );
      const errMsg = pushMessage(island, {
        senderId: 'ai-officer',
        senderName: '事務執行官 AI',
        senderGender: 'male',
        senderRole: 'adult',
        kind: 'ai',
        text: `⚠️ ${classified.message}`,
      });
      broadcastToIsland(island.id, { type: 'chat:message', message: errMsg });
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientWsMessage;
      } catch {
        return;
      }

      if (msg.type === 'join') {
        const existing = clientMeta.get(ws);
        if (existing) return;

        let island = getOrCreateIsland(msg.islandId);
        const restoredSnapshot = msg.savedIsland ? restoreIslandSnapshot(island.id, msg.savedIsland) : null;
        const serverOnlineCount = Object.values(island.players).filter((p) => playerSockets.has(p.id)).length;
        if (restoredSnapshot && shouldRestoreIslandSnapshot(island, restoredSnapshot, serverOnlineCount)) {
          islands.set(island.id, restoredSnapshot);
          island = restoredSnapshot;
        } else if (
          restoredSnapshot &&
          msg.playerId &&
          !island.players[msg.playerId] &&
          restoredSnapshot.players[msg.playerId]
        ) {
          // Restore individual survivor progress when joining a live room where server lost this player record
          island.players[msg.playerId] = restoredSnapshot.players[msg.playerId];
        }

        const requestedPlayerId = msg.playerId;
        const cleanInputName = (msg.name || '').trim().slice(0, 16);
        const offlineNameMatch =
          !requestedPlayerId || !island.players[requestedPlayerId]
            ? Object.values(island.players).find(
                (p) =>
                  cleanInputName &&
                  p.name.trim().toLowerCase() === cleanInputName.toLowerCase() &&
                  !playerSockets.has(p.id)
              )
            : undefined;

        let player: Player;
        let playerId: string;
        let isReconnect = false;

        if (requestedPlayerId && island.players[requestedPlayerId]) {
          playerId = requestedPlayerId;
          player = island.players[playerId];
          player.name = cleanInputName || player.name;
          player.gender = msg.gender === 'female' ? 'female' : 'male';
          player.vx = 0;
          player.vy = 0;
          player.lastActiveAt = Date.now();
          player.alive = player.hp > 0;
          isReconnect = true;
        } else if (offlineNameMatch) {
          playerId = offlineNameMatch.id;
          player = offlineNameMatch;
          player.gender = msg.gender === 'female' ? 'female' : 'male';
          player.vx = 0;
          player.vy = 0;
          player.lastActiveAt = Date.now();
          player.alive = player.hp > 0;
          isReconnect = true;
        } else {
          const onlinePop = Object.values(island.players).filter((p) => playerSockets.has(p.id)).length;
          const totalPop = Object.keys(island.players).length;
          const popRole = getJoinRoleForPopulation(onlinePop);
          const pendingCradle = island.babyCradles.shift();
          const assignedRole = pendingCradle || popRole === 'baby' ? 'baby' : 'adult';

          playerId = makeId('p');
          const safeName = cleanInputName || `漂流者${totalPop + 1}`;
          const safeGender: Gender = msg.gender === 'female' ? 'female' : 'male';
          const parents: [string, string] | null = pendingCradle
            ? [pendingCradle.parentAId, pendingCradle.parentBId]
            : null;

          player = createSpawnPlayer({
            id: playerId,
            name: safeName,
            gender: safeGender,
            role: assignedRole,
            spawnIndex: totalPop,
            parents,
          });

          island.players[playerId] = player;
          if (!island.civilization.lordId) {
            island.civilization.lordId = player.id;
            island.civilization.lordName = player.name;
          }
        }

        const staleWs = playerSockets.get(playerId);
        if (staleWs && staleWs !== ws) {
          clientMeta.delete(staleWs);
          try {
            staleWs.close();
          } catch {
            // ignore
          }
        }

        clientMeta.set(ws, { playerId, islandId: island.id });
        playerSockets.set(playerId, ws);

        let joinNotice: ChatMessage | undefined;
        if (!isReconnect) {
          const onlinePop = Object.values(island.players).filter((p) => playerSockets.has(p.id)).length;
          joinNotice = pushMessage(island, {
            senderId: 'system',
            senderName: '漂流者登島',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'system',
            text: `🏝️ ${player.name}（${player.gender === 'male' ? '男' : '女'}・${player.role === 'baby' ? 'BB' : '成人'}）踏上了永恆群島！（在線 ${onlinePop} 人）`,
          });
        }

        saveIslandsToDisk();
        sendToSocket(ws, { type: 'init', playerId, island });
        if (!isReconnect && joinNotice) {
          broadcastToIsland(island.id, { type: 'player:joined', player, message: joinNotice }, playerId);
        } else if (isReconnect) {
          broadcastToIsland(island.id, { type: 'state:sync', island }, playerId);
        }
        return;
      }

      const meta = clientMeta.get(ws);
      if (!meta) return;
      const island = islands.get(meta.islandId);
      if (!island) return;
      const player = island.players[meta.playerId];
      if (!player) return;

      player.lastActiveAt = Date.now();

      switch (msg.type) {
        case 'move': {
          if (!player.alive) return;
          const clamped = clampToWalkableIsland(msg.x, msg.y, player.isSailing);
          player.x = Math.round(clamped.x);
          player.y = Math.round(clamped.y);
          player.vx = Number(msg.vx) || 0;
          player.vy = Number(msg.vy) || 0;
          player.facing = Number(msg.facing) || 0;
          broadcastToIsland(
            island.id,
            {
              type: 'player:moved',
              playerId: player.id,
              x: player.x,
              y: player.y,
              vx: player.vx,
              vy: player.vy,
              facing: player.facing,
            },
            player.id
          );
          break;
        }

        case 'gather': {
          if (!player.alive) return;
          const node = island.resources.find((r) => r.id === msg.nodeId);
          if (!node || node.amount <= 0) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '該資源已採集完畢，等待自然再生' });
            return;
          }
          if (distanceBetween(player.x, player.y, node.x, node.y) > 185) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '距離太遠，請靠近一點再採集（或直接點擊目標資源自動走近採摘）' });
            return;
          }

          const isBaby = player.role === 'baby';
          if (
            isBaby &&
            (node.kind === 'tree' ||
              node.kind === 'rock' ||
              node.kind === 'gold_vein' ||
              node.kind === 'iron_vein' ||
              node.kind === 'coal_vein' ||
              node.kind === 'ice_glacier')
          ) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: 'BB 力量還不夠砍樹或鑿礦，可先採漿果、胡蘿蔔、花朵與碎燧石！' });
            return;
          }

          const envMods = getEnvironmentModifiers(island.environment.season, getDayPhase(island.dayTime));
          const profMeta =
            player.profession && player.profession !== 'none'
              ? PROFESSION_DEFINITIONS[player.profession]
              : null;
          const eraMeta = ERA_DEFINITIONS[island.civilization.era];

          node.amount = Math.max(0, node.amount - 1);
          if (node.amount === 0) {
            node.respawnAt = Date.now() + computeNodeRespawnMs(20000, island.environment.season, node.kind);
          }

          const foragingLv = player.skills.foraging.level;
          const miningLv = player.skills.mining.level;
          const gearBonus = player.hasGoldenGear ? 2 : 0;
          const bonusAxe = (player.hasAxe ? 1 : 0) + gearBonus;
          const bonusPick = (player.hasPickaxe ? 1 : 0) + gearBonus;
          const bonusSpear = (player.hasSpear ? 1 : 0) + gearBonus;
          const profGather = profMeta?.gatherBonus ?? 0;
          const profMining = profMeta?.miningBonus ?? 0;
          const foragingYield =
            (foragingLv >= 2 ? 1 : 0) +
            (foragingLv >= 4 ? 1 : 0) +
            envMods.foragingBonusYield +
            profGather +
            eraMeta.gatherBonus;

          if (foragingLv >= 3) {
            player.energy = Math.min(100, player.energy + 3);
          }

          const isMineralNode =
            node.kind === 'rock' ||
            node.kind === 'gold_vein' ||
            node.kind === 'flint_deposit' ||
            node.kind === 'iron_vein' ||
            node.kind === 'coal_vein' ||
            node.kind === 'ice_glacier';

          if (isMineralNode) {
            if (node.kind === 'gold_vein') {
              player.inventory.stone += 2 + bonusPick;
              player.inventory.gold += 2 + profMining + (player.hasPickaxe || player.hasGoldenGear ? 1 : 0);
              player.inventory.flint += 1 + (island.environment.season === 'sunblaze' ? 1 : 0);
              grantSkill(ws, island, player, 'mining', 18);
              island.civilization.eraProgress += 8;
            } else if (node.kind === 'iron_vein') {
              player.inventory.iron += 2 + bonusPick + profMining;
              player.inventory.stone += 1 + (player.hasPickaxe ? 1 : 0);
              player.inventory.flint += 1;
              grantSkill(ws, island, player, 'mining', 18);
              island.civilization.eraProgress += 8;
            } else if (node.kind === 'coal_vein') {
              player.inventory.coal += 2 + bonusPick + profMining;
              player.inventory.stone += 1;
              grantSkill(ws, island, player, 'mining', 16);
              island.civilization.eraProgress += 8;
            } else if (node.kind === 'ice_glacier') {
              player.inventory.water += 3 + (player.hasPickaxe ? 1 : 0);
              player.inventory.stone += 1;
              if (miningLv >= 2 || profMining > 0 || node.amount % 2 === 0) {
                player.inventory.iron += 1 + profMining;
              }
              grantSkill(ws, island, player, 'mining', 16);
              island.civilization.eraProgress += 7;
            } else if (node.kind === 'flint_deposit') {
              player.inventory.flint += (isBaby ? 1 : 2) + (island.environment.season === 'sunblaze' ? 1 : 0);
              player.inventory.stone += 1;
              grantSkill(ws, island, player, 'mining', 10);
              island.civilization.eraProgress += 5;
            } else {
              player.inventory.stone += 2 + bonusPick;
              player.inventory.flint += 1 + bonusPick + (island.environment.season === 'sunblaze' ? 1 : 0);
              if (player.hasPickaxe || miningLv >= 3 || profMining > 0) {
                player.inventory.iron += 1 + (profMining > 0 ? 1 : 0);
              }
              if (
                player.hasPickaxe ||
                player.hasGoldenGear ||
                miningLv >= 4 ||
                island.environment.season === 'sunblaze' ||
                node.amount % 2 === 0
              ) {
                player.inventory.gold += 1;
              }
              grantSkill(ws, island, player, 'mining', 14);
              island.civilization.eraProgress += 6;
            }
          } else {
            if (node.kind === 'tree') {
              player.inventory.wood += 2 + bonusAxe + foragingYield;
            } else if (node.kind === 'coconut') {
              player.inventory.wood += 1 + foragingYield;
              player.inventory.food += 1 + (profGather > 0 ? 1 : 0);
              player.inventory.water += 1;
            } else if (node.kind === 'sapling') {
              player.inventory.twigs += (isBaby ? 1 : 2) + foragingYield;
            } else if (node.kind === 'grass_tuft') {
              player.inventory.grass += (isBaby ? 1 : 2) + foragingYield;
            } else if (node.kind === 'reeds') {
              player.inventory.grass += (isBaby ? 1 : 2) + foragingYield;
              player.inventory.twigs += 1;
              player.inventory.flowers += 1;
            } else if (node.kind === 'flower') {
              player.inventory.flowers += 1 + (foragingLv >= 3 ? 1 : 0);
              player.sanity = Math.min(100, player.sanity + 6);
            } else if (node.kind === 'mushroom') {
              player.inventory.food += (isBaby ? 1 : 2) + foragingYield;
              player.inventory.flowers += 1;
              player.sanity = Math.min(100, player.sanity + 8);
            } else if (node.kind === 'carrot') {
              player.inventory.food += (isBaby ? 1 : 2) + foragingYield;
              player.sanity = Math.min(100, player.sanity + 3);
            } else if (node.kind === 'cactus') {
              player.inventory.food += (isBaby ? 1 : 2) + foragingYield;
              player.inventory.water += 2;
              player.inventory.flowers += 1;
            } else if (node.kind === 'berry') {
              player.inventory.food += (isBaby ? 1 : 2) + foragingYield;
            } else if (node.kind === 'spring') {
              player.inventory.water +=
                (isBaby ? 2 : 3) + (foragingLv >= 2 ? 1 : 0) + (island.environment.season === 'monsoon' ? 1 : 0);
            } else if (node.kind === 'fish') {
              player.inventory.food += 2 + bonusSpear + foragingYield;
            }

            if (foragingLv >= 5) {
              player.inventory.flowers += 1;
              player.inventory.gold += node.kind === 'tree' ? 1 : 0;
            }
            grantSkill(ws, island, player, 'foraging', node.kind === 'spring' ? 6 : 12);
            island.civilization.eraProgress += 5;
          }

          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'attack': {
          if (!player.alive) return;
          const now = Date.now();
          if (now - player.lastAttackAt < 420) return;

          const target = msg.enemyId
            ? island.enemies.find((e) => e.id === msg.enemyId && e.hp > 0)
            : island.enemies
                .filter((e) => e.hp > 0)
                .sort(
                  (a, b) =>
                    distanceBetween(player.x, player.y, a.x, a.y) -
                    distanceBetween(player.x, player.y, b.x, b.y)
                )[0];

          if (!target || distanceBetween(player.x, player.y, target.x, target.y) > 145) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '附近沒有可攻擊的野獸' });
            return;
          }

          const dmg = computePlayerAttackDamage(player, island.environment.season, island.civilization.era);
          target.hp = Math.max(0, target.hp - dmg);
          target.lastHitAt = now;
          player.lastAttackAt = now;

          if (target.hp === 0) {
            target.respawnAt = now + 45000;
            island.civilization.eraProgress += 8;
            if (target.kind === 'spider') {
              player.inventory.food += 2;
              player.inventory.grass += 2;
              player.inventory.gold += 1;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '擊倒暗影蜘蛛！獲得食材 ×2、乾草 ×2、金礦 ×1' });
              grantSkill(ws, island, player, 'mining', 22);
            } else if (target.kind === 'hound') {
              player.inventory.food += 3;
              player.inventory.flint += 1;
              player.inventory.gold += 1;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '擊倒荒野獵犬！獲得肉塊 ×3、燧石 ×1、金礦 ×1' });
              grantSkill(ws, island, player, 'mining', 25);
            } else if (target.kind === 'tallbird') {
              player.inventory.food += 4;
              player.inventory.gold += 2;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '擊倒高腳鳥！獲得大肉塊 ×4、金礦 ×2' });
              grantSkill(ws, island, player, 'mining', 28);
            } else if (target.kind === 'beefalo') {
              player.inventory.food += 4;
              player.inventory.grass += 4;
              player.inventory.gold += 1;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '獵獲皮弗婁牛！獲得鮮肉 ×4、厚毛草料 ×4、金礦 ×1' });
              grantSkill(ws, island, player, 'mining', 30);
            } else if (target.kind === 'tentacle') {
              player.inventory.twigs += 3;
              player.inventory.grass += 2;
              player.inventory.gold += 2;
              player.inventory.coal += 1;
              player.inventory.food += 2;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '斬斷沼澤觸手！獲得樹枝 ×3、煤炭 ×1、金礦 ×2、食材 ×2' });
              grantSkill(ws, island, player, 'mining', 32);
            } else {
              player.inventory.food += 2;
              player.inventory.stone += 2;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '擊倒沙灘巨蟹！獲得鮮肉 ×2、石塊 ×2' });
              grantSkill(ws, island, player, 'mining', 18);
            }
          } else {
            island.civilization.eraProgress += 3;
            grantSkill(ws, island, player, 'mining', 10);
          }

          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'craft': {
          if (!player.alive) return;
          if (player.role === 'baby') {
            sendToSocket(ws, { type: 'notice', level: 'error', text: 'BB 還太小，無法進行合成與建造，長大後就能幫忙了！' });
            return;
          }

          const skillCheck = canCraftWithSkills(player.skills, msg.action);
          if (!skillCheck.ok) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: skillCheck.reason || '技能等級不足，請先累積經驗升級技能',
            });
            return;
          }

          if (msg.action === 'shelter' && island.structures.shelterLevel >= 3) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '部落木屋已達到最高 Lv.3！' });
            return;
          }
          if (
            (msg.action === 'cook_meal' || msg.action === 'feast_meal') &&
            !island.structures.crockPotBuilt &&
            !island.structures.campfireLit
          ) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '烹飪料理需先建造烹飪鍋或點燃營火！' });
            return;
          }
          if (msg.action === 'science_machine' && island.structures.scienceBuilt) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '科學機器已建造完成！' });
            return;
          }
          if (msg.action === 'crock_pot' && island.structures.crockPotBuilt) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '營地已經有烹飪鍋了！' });
            return;
          }
          if (msg.action === 'lighthouse' && island.structures.lighthouseBuilt) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '部落燈塔已矗立並點亮整片營地！' });
            return;
          }
          if (msg.action === 'shipyard' && island.structures.shipyardLevel >= 3) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '海岸造船塢已達到最高 Lv.3！' });
            return;
          }
          if (msg.action === 'slave_camp' && island.structures.slaveCampBuilt) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: '每座島嶼限建 1 座「奴隸所」，本島奴隸所已建成！',
            });
            return;
          }

          const cost = BUILD_COSTS[msg.action];
          if (!hasInventoryCost(player.inventory, cost)) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '背包材料不足，請先採集對應資源' });
            return;
          }
          player.inventory = deductInventoryCost(player.inventory, cost);
          island.civilization.totalConsumption += Object.values(cost).reduce(
            (sum, v) => sum + (v ?? 0),
            0
          );

          const profMeta =
            player.profession && player.profession !== 'none'
              ? PROFESSION_DEFINITIONS[player.profession]
              : null;

          let logText = '';
          if (msg.action === 'axe') {
            player.hasAxe = true;
            grantSkill(ws, island, player, 'mining', 16);
            island.civilization.eraProgress += 10;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '鍛造出燧石斧頭！(+16 採礦鍛造 XP)' });
          } else if (msg.action === 'pickaxe') {
            player.hasPickaxe = true;
            grantSkill(ws, island, player, 'mining', 16);
            island.civilization.eraProgress += 10;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '鍛造出鶴嘴鎬！(+16 採礦鍛造 XP)' });
          } else if (msg.action === 'spear') {
            player.hasSpear = true;
            grantSkill(ws, island, player, 'mining', 22);
            island.civilization.eraProgress += 12;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '製作出戰鬥長矛 (34 傷)！(+22 採礦鍛造 XP)' });
          } else if (msg.action === 'golden_gear') {
            player.hasGoldenGear = true;
            player.hasAxe = true;
            player.hasPickaxe = true;
            player.hasSpear = true;
            grantSkill(ws, island, player, 'mining', 28);
            island.civilization.eraProgress += 20;
            logText = `⚔️ ${player.name} 鍛造了大師級「黃金工具戰矛」，攻擊力與採集效率大幅飆升！`;
          } else if (msg.action === 'torch') {
            player.hasTorch = true;
            player.torchFuel = 120;
            grantSkill(ws, island, player, 'crafting', 14);
            island.civilization.eraProgress += 8;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '點燃了隨身火把！(+14 建築科學 XP)' });
          } else if (msg.action === 'garland') {
            player.hasGarland = true;
            player.sanity = Math.min(100, player.sanity + 15);
            grantSkill(ws, island, player, 'foraging', 22);
            island.civilization.eraProgress += 10;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '編織了鮮花花環！持續恢復理智 (+22 採集 XP)' });
          } else if (msg.action === 'campfire') {
            island.structures.campfireLit = true;
            island.structures.campfireFuel = Math.min(480, island.structures.campfireFuel + 200);
            grantSkill(ws, island, player, 'crafting', 16);
            island.civilization.eraProgress += 12;
            logText = `🔥 ${player.name} 生起了營火，劃破了荒島暮色！`;
          } else if (msg.action === 'fire_pit') {
            island.structures.firePitBuilt = true;
            island.structures.campfireLit = true;
            island.structures.campfireFuel = Math.min(720, island.structures.campfireFuel + 360);
            grantSkill(ws, island, player, 'mining', 24);
            island.civilization.eraProgress += 20;
            logText = `🪨🔥 ${player.name} 憑採礦鍛造技藝砌成了石頭火坑！`;
          } else if (msg.action === 'science_machine') {
            island.structures.scienceBuilt = true;
            player.sanity = Math.min(100, player.sanity + 15);
            grantSkill(ws, island, player, 'crafting', 28);
            island.civilization.eraProgress += 30;
            logText = `⚙️ ${player.name} 建成了「科學機器」，部落科技與建造效率全面躍升！`;
          } else if (msg.action === 'lighthouse') {
            island.structures.lighthouseBuilt = true;
            island.structures.campfireLit = true;
            island.structures.campfireFuel = Math.max(island.structures.campfireFuel, 600);
            grantSkill(ws, island, player, 'crafting', 35);
            island.civilization.eraProgress += 35;
            logText = `🗼✨ 建築大師 ${player.name} 建成了「部落燈塔」！全區營地夜間永明且持續守護理智！`;
          } else if (msg.action === 'shipyard') {
            island.structures.shipyardLevel = Math.min(3, island.structures.shipyardLevel + 1);
            grantSkill(ws, island, player, 'crafting', 26);
            island.civilization.eraProgress += 30;
            logText = `⚓ ${player.name} 在海灣築起了「海岸造船塢 Lv.${island.structures.shipyardLevel}」！已可籌建遠洋船艦！`;
          } else if (msg.action === 'slave_camp') {
            island.structures.slaveCampBuilt = true;
            if (!player.isSailing) {
              const spot = clampToWalkableIsland(player.x + 52, player.y + 18, false);
              island.structures.slaveCampX = Math.round(spot.x);
              island.structures.slaveCampY = Math.round(spot.y);
            }
            grantSkill(ws, island, player, 'crafting', 20);
            island.civilization.eraProgress += 18;
            logText = `⛓️ ${player.name} 在島上建成了部落唯一的「奴隸所」（每島限建 1 座）！現在可招募奴隸並啟動自動化監督！`;
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: '奴隸所已建成（每島限 1 座）！現在可於奴隸所買入奴隸。',
            });
          } else if (msg.action === 'crock_pot') {
            island.structures.crockPotBuilt = true;
            grantSkill(ws, island, player, 'cooking', 24);
            island.civilization.eraProgress += 20;
            logText = `🍲 ${player.name} 架起了烹飪鍋！料理產量翻倍！`;
          } else if (msg.action === 'cook_meal') {
            const masterBonus = player.skills.cooking.level >= 5 ? 1 : 0;
            const yieldCount = (island.structures.crockPotBuilt ? 2 : 1) + masterBonus;
            player.inventory.cookedFood += yieldCount;
            grantSkill(ws, island, player, 'cooking', 18);
            island.civilization.eraProgress += 10;
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `🍲 烹調完成！獲得料理 ×${yieldCount} (+18 烹飪醫療 XP)`,
            });
          } else if (msg.action === 'feast_meal') {
            player.hunger = 100;
            player.hp = player.maxHp;
            player.sanity = 100;
            player.inventory.cookedFood += 2;
            for (const ally of Object.values(island.players)) {
              if (ally.id !== player.id && ally.alive && distanceBetween(player.x, player.y, ally.x, ally.y) < 350) {
                ally.hp = Math.min(ally.maxHp, ally.hp + 25);
                ally.sanity = Math.min(100, ally.sanity + 25);
                ally.hunger = Math.min(100, ally.hunger + 30);
              }
            }
            grantSkill(ws, island, player, 'cooking', 30);
            island.civilization.eraProgress += 18;
            logText = `🍖 ${player.name} 烹製了大師「部落盛宴」，周圍夥伴齊享飽足、生命與理智回復！`;
          } else if (msg.action === 'healing_salve') {
            player.inventory.salve += 2;
            grantSkill(ws, island, player, 'cooking', 24);
            island.civilization.eraProgress += 12;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '🌿 煉製了草藥膏 ×2！可隨時回復 45 生命' });
          } else if (msg.action === 'shelter') {
            const craftingLv = player.skills.crafting.level;
            const envBonus = SEASON_DEFINITIONS[island.environment.season].craftProgressBonus;
            const step =
              (island.structures.scienceBuilt || craftingLv >= 2 ? 100 : 50) +
              envBonus +
              (profMeta?.craftStepBonus ?? 0);
            island.structures.shelterProgress += step;
            grantSkill(ws, island, player, 'crafting', 22);
            island.civilization.eraProgress += 22;
            if (island.structures.shelterProgress >= 100) {
              island.structures.shelterLevel += 1;
              island.structures.shelterProgress = 0;
              logText = `🏡 ${player.name} 完成了木屋升級（目前 Lv.${island.structures.shelterLevel}）！`;
            } else {
              logText = `🪵 ${player.name} 正在修築木屋（進度 ${island.structures.shelterProgress}%）`;
            }
          } else if (msg.action === 'water_collector') {
            island.structures.waterCollectorLevel = Math.min(3, island.structures.waterCollectorLevel + 1);
            grantSkill(ws, island, player, 'crafting', 18);
            island.civilization.eraProgress += 16;
            logText = `💧 ${player.name} 建造了集水器（Lv.${island.structures.waterCollectorLevel}）`;
          } else if (msg.action === 'fish_trap') {
            island.structures.fishTrapLevel = Math.min(3, island.structures.fishTrapLevel + 1);
            grantSkill(ws, island, player, 'foraging', 18);
            island.civilization.eraProgress += 16;
            logText = `🐟 ${player.name} 編織了海岸漁網（Lv.${island.structures.fishTrapLevel}）`;
          }

          const kpReward = msg.action === 'science_machine' || msg.action === 'lighthouse' ? 5 : 2;
          island.civilization.knowledgePoints += kpReward;

          if (logText) {
            pushMessage(island, {
              senderId: 'system',
              senderName: '部落科技',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'coop',
              text: logText,
            });
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'consume': {
          if (!player.alive) return;
          const healMult = SEASON_DEFINITIONS[island.environment.season].cookingHealMultiplier;
          if (msg.item === 'salve') {
            if (player.inventory.salve <= 0) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '沒有草藥膏（需烹飪醫療 Lv.4 解鎖煉製）' });
              return;
            }
            player.inventory.salve -= 1;
            player.hp = Math.min(player.maxHp, player.hp + Math.round(45 * healMult));
            player.sanity = Math.min(100, player.sanity + Math.round(25 * healMult));
            player.inDarknessSeconds = 0;
          } else if (msg.item === 'cooked') {
            if (player.inventory.cookedFood <= 0) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '沒有烹飪料理，可在營火或烹飪鍋製作' });
              return;
            }
            player.inventory.cookedFood -= 1;
            player.hunger = Math.min(100, player.hunger + 48);
            player.hp = Math.min(player.maxHp, player.hp + Math.round(15 * healMult));
            player.sanity = Math.min(100, player.sanity + Math.round(12 * healMult));
          } else if (msg.item === 'food') {
            if (player.inventory.food <= 0) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '沒有生食材了，快去採集漿果、椰子或捕魚' });
              return;
            }
            player.inventory.food -= 1;
            player.hunger = Math.min(100, player.hunger + 24);
            player.hp = Math.min(player.maxHp, player.hp + 4);
          } else if (msg.item === 'water') {
            if (player.inventory.water <= 0) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '沒有淡水了，請前往東西淡泉或採集椰子' });
              return;
            }
            player.inventory.water -= 1;
            player.thirst = Math.min(100, player.thirst + 36);
            player.hp = Math.min(player.maxHp, player.hp + 4);
          } else if (msg.item === 'rest') {
            const nearCamp =
              island.structures.campfireLit &&
              distanceBetween(player.x, player.y, island.structures.campfireX, island.structures.campfireY) < 200;
            const nearShelter =
              island.structures.shelterLevel > 0 &&
              distanceBetween(player.x, player.y, island.structures.shelterX, island.structures.shelterY) < 200;
            player.energy = Math.min(100, player.energy + (nearCamp || nearShelter ? 42 : 25));
            player.hp = Math.min(player.maxHp, player.hp + (nearCamp || nearShelter ? 10 : 3));
            if (nearCamp || nearShelter) {
              player.sanity = Math.min(100, player.sanity + 10);
            }
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'chat': {
          const text = (msg.text || '').trim().slice(0, 160);
          if (!text) return;
          player.chatBubble = text;
          player.chatBubbleUntil = Date.now() + 5000;
          const chatMsg = pushMessage(island, {
            senderId: player.id,
            senderName: player.name,
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'chat',
            text,
          });
          broadcastToIsland(island.id, { type: 'chat:message', message: chatMsg });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'cooperate_share': {
          if (!player.alive) return;
          const target = island.players[msg.targetId];
          if (!target || target.id === player.id) return;
          const item = msg.item as keyof Inventory;
          const amount = Math.max(1, Math.min(5, Math.floor(msg.amount || 1)));
          if (!(item in INVENTORY_LABELS)) return;
          if (player.inventory[item] < amount) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '你的物資不足以分享' });
            return;
          }
          player.inventory[item] -= amount;
          target.inventory[item] += amount;

          const itemLabel = INVENTORY_LABELS[item];
          let extra = '';
          if (target.role === 'baby' && (item === 'food' || item === 'cookedFood' || item === 'water')) {
            target.hunger = Math.min(100, target.hunger + 18);
            target.thirst = Math.min(100, target.thirst + 18);
            target.sanity = Math.min(100, target.sanity + 10);
            target.growth = Math.min(100, target.growth + 20);
            if (target.growth >= 100) {
              target.role = 'adult';
              extra = `，${target.name} 在大家的呵護下長大成人了！`;
            }
          }

          if (item === 'food' || item === 'cookedFood' || item === 'water' || item === 'salve') {
            grantSkill(ws, island, player, 'cooking', 10);
          } else {
            grantSkill(ws, island, player, 'crafting', 10);
          }

          pushMessage(island, {
            senderId: 'system',
            senderName: '合作互助',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'coop',
            text: `🤝 ${player.name} 與 ${target.name} 分享了 ${amount} 份${itemLabel}${extra}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'cooperate_build': {
          if (!player.alive || player.role === 'baby') return;
          if (player.inventory.wood < 3) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '合作建造需要至少 3 份原木' });
            return;
          }
          const partner = msg.targetId ? island.players[msg.targetId] : undefined;
          player.inventory.wood -= 3;
          island.structures.shelterProgress += partner ? 50 : 30;
          grantSkill(ws, island, player, 'crafting', 18);

          let text = `🛠️ ${player.name}${partner ? ` 與 ${partner.name} 攜手` : ''}協力加固木屋`;
          if (island.structures.shelterProgress >= 100 && island.structures.shelterLevel < 3) {
            island.structures.shelterLevel += 1;
            island.structures.shelterProgress = 0;
            text = `🏡 ${player.name}${partner ? ` 與 ${partner.name}` : ''} 合作把木屋升到了 Lv.${island.structures.shelterLevel}！`;
          } else if (island.structures.shelterLevel >= 3) {
            island.structures.shelterProgress = 0;
            island.structures.campfireFuel = Math.min(720, island.structures.campfireFuel + 80);
            island.structures.campfireLit = true;
            text = `🔥 ${player.name} 協助維護營地並添上木柴！`;
          }
          pushMessage(island, {
            senderId: 'system',
            senderName: '部落合作',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'coop',
            text,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'care_baby': {
          if (!player.alive || player.role !== 'adult') return;
          const baby = island.players[msg.babyId];
          if (!baby || baby.role !== 'baby') return;
          const hasAnyFood = player.inventory.food > 0 || player.inventory.cookedFood > 0;
          if (!hasAnyFood || player.inventory.water < 1) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '照顧 BB 需要 1 份食物（生食材或料理）與 1 份淡水' });
            return;
          }
          if (player.inventory.cookedFood > 0) player.inventory.cookedFood -= 1;
          else player.inventory.food -= 1;
          player.inventory.water -= 1;

          baby.hunger = Math.min(100, baby.hunger + 25);
          baby.thirst = Math.min(100, baby.thirst + 25);
          baby.sanity = Math.min(100, baby.sanity + 15);
          baby.hp = Math.min(baby.maxHp, baby.hp + 15);
          baby.growth = Math.min(100, baby.growth + 25);
          grantSkill(ws, island, player, 'cooking', 18);

          let text = `🍼 ${player.name} 細心餵養照顧了 BB「${baby.name}」（成長度 ${baby.growth}%）`;
          if (baby.growth >= 100) {
            baby.role = 'adult';
            text = `🎂 喜訊！在部落的悉心照料下，BB「${baby.name}」正式成長為獨當一面的成年求生者了！`;
          }
          pushMessage(island, {
            senderId: 'system',
            senderName: '部落撫育',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'birth',
            text,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'propose_marriage': {
          const target = island.players[msg.targetId];
          if (!target) return;
          const check = canMarry(player, target);
          if (!check.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: check.reason || '無法提出求婚' });
            return;
          }
          const alreadyPending = island.proposals.some(
            (p) => (p.fromId === player.id && p.toId === target.id) || (p.fromId === target.id && p.toId === player.id)
          );
          if (alreadyPending) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '已有待處理的求婚請求，請等待對方回應' });
            return;
          }
          const proposal = {
            id: makeId('prop'),
            fromId: player.id,
            fromName: player.name,
            fromGender: player.gender,
            toId: target.id,
            createdAt: Date.now(),
          };
          island.proposals.push(proposal);
          sendToSocket(playerSockets.get(target.id), { type: 'proposal:received', proposal });
          sendToSocket(ws, { type: 'notice', level: 'success', text: `已向 ${target.name} 送出求婚請求！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'respond_marriage': {
          const idx = island.proposals.findIndex((p) => p.id === msg.proposalId && p.toId === player.id);
          if (idx === -1) return;
          const proposal = island.proposals[idx];
          island.proposals.splice(idx, 1);
          const proposer = island.players[proposal.fromId];
          if (!proposer) {
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }

          if (!msg.accept) {
            sendToSocket(playerSockets.get(proposer.id), {
              type: 'notice',
              level: 'info',
              text: `${player.name} 婉拒了你的求婚。`,
            });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }

          const check = canMarry(proposer, player);
          if (!check.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: check.reason || '無法完成結婚' });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }

          proposer.spouseId = player.id;
          proposer.spouseName = player.name;
          player.spouseId = proposer.id;
          player.spouseName = proposer.name;
          proposer.sanity = Math.min(100, proposer.sanity + 20);
          player.sanity = Math.min(100, player.sanity + 20);

          island.proposals = island.proposals.filter(
            (p) => p.fromId !== player.id && p.toId !== player.id && p.fromId !== proposer.id && p.toId !== proposer.id
          );

          pushMessage(island, {
            senderId: 'system',
            senderName: '島嶼婚禮',
            senderGender: player.gender,
            senderRole: 'adult',
            kind: 'wedding',
            text: `💍 恭喜 ${proposer.name} 與 ${player.name} 在海風與營火旁結為夫妻！（同行享 +25% 技能經驗加成）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'prepare_baby': {
          const population = Object.keys(island.players).length;
          const spouse = player.spouseId ? island.players[player.spouseId] : undefined;
          const eligibility = checkBabyEligibility(player, spouse, population, island.structures);
          if (!eligibility.ok || !spouse) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: eligibility.reasons[0] || '尚未達成生小朋友的條件',
            });
            return;
          }

          const remWood = BABY_MATERIAL_REQUIREMENTS.wood;
          const takeWood = Math.min(player.inventory.wood, remWood);
          player.inventory.wood -= takeWood;
          spouse.inventory.wood -= remWood - takeWood;

          let remFood = BABY_MATERIAL_REQUIREMENTS.food;
          const takeRawP = Math.min(player.inventory.food, remFood);
          player.inventory.food -= takeRawP;
          remFood -= takeRawP;
          const takeCookP = Math.min(player.inventory.cookedFood, remFood);
          player.inventory.cookedFood -= takeCookP;
          remFood -= takeCookP;
          const takeRawS = Math.min(spouse.inventory.food, remFood);
          spouse.inventory.food -= takeRawS;
          remFood -= takeRawS;
          spouse.inventory.cookedFood = Math.max(0, spouse.inventory.cookedFood - remFood);

          const remWater = BABY_MATERIAL_REQUIREMENTS.water;
          const takeWater = Math.min(player.inventory.water, remWater);
          player.inventory.water -= takeWater;
          spouse.inventory.water -= remWater - takeWater;

          island.babyCradles.push({
            id: makeId('cradle'),
            parentAId: player.id,
            parentAName: player.name,
            parentBId: spouse.id,
            parentBName: spouse.name,
            createdAt: Date.now(),
          });

          pushMessage(island, {
            senderId: 'system',
            senderName: '迎新搖籃',
            senderGender: player.gender,
            senderRole: 'adult',
            kind: 'birth',
            text: `👶 ${player.name} 與 ${spouse.name} 已備妥物資與搖籃！下一位加入島嶼的新成員將以 BB 身分成為他們的孩子！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'contribute_era': {
          if (!player.alive) return;
          const item = msg.item;
          if (!(item in TREASURY_LABELS)) return;
          const reqAmount = Math.max(1, Math.min(20, Math.floor(msg.amount || 1)));
          const available = player.inventory[item] ?? 0;
          if (available <= 0) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `背包沒有足夠的「${TREASURY_LABELS[item]}」可奉獻！` });
            return;
          }
          const amount = Math.min(available, reqAmount);
          player.inventory[item] -= amount;
          island.civilization.treasury[item] += amount;
          island.civilization.eraProgress += amount * 4;
          grantSkill(ws, island, player, item === 'food' || item === 'water' ? 'cooking' : 'crafting', amount * 3);
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🏛️ 向部落國庫奉獻了 ${amount} 份${TREASURY_LABELS[item]}（+${amount * 4} 文明積累）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'advance_era': {
          if (!player.alive || player.role === 'baby') {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '只有成年成員可以主持文明時代躍遷！' });
            return;
          }
          const status = checkEraAdvancement(island);
          if (!status.nextEra) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '部落已到達現代資訊文明巔峰！' });
            return;
          }
          if (!status.canAdvance) {
            const firstUnmet = status.checks.find((c) => !c.met);
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `尚未達成晉級「${status.nextEraName}」條件：${firstUnmet?.label ?? '請檢查國庫與基礎建設'}`,
            });
            return;
          }

          island.civilization.era = status.nextEra;
          const nextMeta = ERA_DEFINITIONS[status.nextEra];
          const histMsg = pushMessage(island, {
            senderId: 'system',
            senderName: '歷史進程',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'history',
            text: `🏛️ 歷史里程碑！${player.name} 引領部落正式邁入「${nextMeta.name}」（${nextMeta.periodLabel}）！`,
          });
          broadcastToIsland(island.id, { type: 'chat:message', message: histMsg });
          broadcastToIsland(island.id, {
            type: 'notice',
            level: 'success',
            text: `🏛️ 全島邁入「${nextMeta.name}」！${nextMeta.unlocks.join(' · ')}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'select_profession': {
          if (!player.alive) return;
          const check = canSelectProfession(island.civilization.era, player.role);
          if (!check.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: check.reason || '尚未解鎖社會分工' });
            return;
          }
          const profMeta = PROFESSION_DEFINITIONS[msg.profession];
          if (!profMeta) return;

          const prevMaxHp = player.maxHp;
          player.profession = profMeta.id;
          player.maxHp = 100 + profMeta.maxHpBonus;
          if (player.maxHp > prevMaxHp) {
            player.hp = Math.min(player.maxHp, player.hp + (player.maxHp - prevMaxHp));
          } else {
            player.hp = Math.min(player.maxHp, player.hp);
          }
          island.civilization.eraProgress += 8;

          pushMessage(island, {
            senderId: 'system',
            senderName: '社會分工',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'history',
            text: `📜 ${player.name} 就職成為「${profMeta.name}」：${profMeta.summary}`,
          });
          sendToSocket(ws, { type: 'notice', level: 'success', text: `📜 已就任「${profMeta.name}」！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'build_ship': {
          if (!player.alive || player.role === 'baby') {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '必須是成年求生者才能造船出海' });
            return;
          }
          const check = canBuildShip(
            island.civilization.era,
            island.structures.shipyardLevel,
            player.shipTier,
            msg.tier
          );
          if (!check.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: check.reason || '無法建造該船艦' });
            return;
          }
          const spec = SHIP_DEFINITIONS[msg.tier];
          if (!hasInventoryCost(player.inventory, spec.cost)) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `建造「${spec.name}」材料不足！` });
            return;
          }
          player.inventory = deductInventoryCost(player.inventory, spec.cost);
          player.shipTier = msg.tier;
          island.civilization.shipsBuilt += 1;
          island.civilization.eraProgress += 30;
          grantSkill(ws, island, player, 'crafting', 28);

          pushMessage(island, {
            senderId: 'system',
            senderName: '海軍造船',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'history',
            text: `⛵ ${player.name} 在海灣下水了一艘「${spec.name}」（艦隊戰力 +${spec.fleetPower}）！`,
          });
          sendToSocket(ws, { type: 'notice', level: 'success', text: `⛵ 「${spec.name}」建造完成！按 [B] 或前往海灘登船出海！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'toggle_sailing': {
          if (!player.alive) return;
          if (player.shipTier < 1) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '你尚未擁有船隻，請先升級至封建社會並在「文明航海 [C]」造船！' });
            return;
          }
          if (!player.isSailing) {
            const terrain = getTerrainAt(player.x, player.y);
            const normDist = getIslandNormalizedDistance(player.x, player.y);
            const nearOutpost = findOutpostAt(player.x, player.y, island.outposts);
            const harborX = ISLAND_CENTER_X;
            const harborY = ISLAND_CENTER_Y + ISLAND_RADIUS_Y * 0.85;
            const nearHarbor = distanceBetween(player.x, player.y, harborX, harborY) < 280;

            if (terrain === 'grass' && normDist < 0.66 && !nearOutpost && !nearHarbor) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: '目前位處內陸深處，請先前往熱帶沙灘或南岸造船塢旁再按 [B] 登船出海！',
              });
              return;
            }
            player.isSailing = true;
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `⛵ 已揚帆出海（${SHIP_DEFINITIONS[player.shipTier as 1 | 2 | 3].name}）！可航向四角無人島！`,
            });
          } else {
            const mainNorm = getIslandNormalizedDistance(player.x, player.y);
            const nearOutpost = findOutpostAt(player.x, player.y, island.outposts);
            if (mainNorm > 1.25 && !nearOutpost) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: '目前在深海中央，請航行靠近主島或任一無人島海岸後再按 [B] 靠岸登陸！',
              });
              return;
            }
            player.isSailing = false;
            const landed = clampToWalkableIsland(player.x, player.y, false);
            player.x = Math.round(landed.x);
            player.y = Math.round(landed.y);
            sendToSocket(ws, { type: 'notice', level: 'info', text: '⚓ 已安全靠岸下船！' });
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'claim_outpost': {
          if (!player.alive) return;
          if (player.shipTier < 1 || getEraIndex(island.civilization.era) < getEraIndex('feudal')) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '需先進入「封建社會」並建造船隻才能跨海佔領無人島！' });
            return;
          }
          const outpost = island.outposts.find((op) => op.id === msg.outpostId);
          if (!outpost) return;
          if (outpost.ownerIslandId === island.id) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${outpost.name}」早已插上我方旗幟，定期上貢資源中！` });
            return;
          }

          const nearBonus =
            Math.hypot((player.x - outpost.x) / outpost.rx, (player.y - outpost.y) / outpost.ry) <= 1.5 ? 18 : 0;
          const fleetPower = computePlayerFleetPower(player, island.civilization.era) + nearBonus;
          const battle = resolveNavalExpedition(fleetPower, outpost.guardStrength);
          island.civilization.battlesTotal += 1;
          player.hp = Math.max(0, player.hp - battle.damageTaken);
          if (player.hp === 0) player.alive = false;

          if (battle.victory && player.alive) {
            outpost.ownerIslandId = island.id;
            outpost.ownerIslandName = island.name;
            outpost.claimedAt = Date.now();
            island.civilization.warsWon += 1;
            island.civilization.eraProgress += 35;
            player.inventory[outpost.tributeKind] += 4;
            grantSkill(ws, island, player, 'mining', 26);

            const warMsg = pushMessage(island, {
              senderId: 'system',
              senderName: '跨海拓殖',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'war',
              text: `🚩 大捷！${player.name} 率艦隊登陸攻克「${outpost.name}」(戰力 ${fleetPower} vs ${outpost.guardStrength})，獲得 4 份${INVENTORY_LABELS[outpost.tributeKind]}並開啟定期進貢！`,
            });
            broadcastToIsland(island.id, { type: 'chat:message', message: warMsg });
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `🚩 成功佔領「${outpost.name}」！(-${battle.damageTaken} HP)`,
            });
          } else {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `⚔️ 進攻「${outpost.name}」失利（我方戰力 ${fleetPower} 不敵守軍 ${outpost.guardStrength}，-${battle.damageTaken} HP）！請升級戰艦或轉職士兵/水手！`,
            });
          }
          island.civilization.historyLogs = [...island.civilization.historyLogs.slice(-29), buildHistoryLogEntry(island)];
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_outpost_tax': {
          if (!player.alive) return;
          const outpost = island.outposts.find((op) => op.id === msg.outpostId);
          if (!outpost || outpost.ownerIslandId !== island.id) return;
          outpost.taxRate = msg.taxRate === 1.5 ? 1.5 : 1.0;
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚖️ 已將「${outpost.name}」稅率調整為 ${outpost.taxRate === 1.5 ? '重稅 (1.5x)' : '正常稅率 (1.0x)'}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'declare_independence': {
          if (!player.alive) return;
          const outpost = island.outposts.find((op) => op.id === msg.outpostId);
          if (!outpost || outpost.ownerIslandId !== island.id) return;
          outpost.isIndependent = true;
          outpost.ownerIslandId = null;
          outpost.ownerIslandName = null;
          outpost.loyalty = 100;

          const indMsg = pushMessage(island, {
            senderId: 'system',
            senderName: '獨立建國',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'war',
            text: `🔥 「${outpost.name}」在當地居民與領袖 ${player.name}帶領下，正式向宗主國「${island.name}」宣佈獨立建國！`,
          });
          broadcastToIsland(island.id, { type: 'chat:message', message: indMsg });
          sendToSocket(ws, { type: 'notice', level: 'success', text: `🚩 「${outpost.name}」已成功獨立！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'suppress_colony': {
          if (!player.alive) return;
          if (player.shipTier < 1) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '需建造艦船才能出海鎮壓叛亂！' });
            return;
          }
          const outpost = island.outposts.find((op) => op.id === msg.outpostId);
          if (!outpost || !outpost.isIndependent) return;

          const fleetPower = computePlayerFleetPower(player, island.civilization.era);
          const battle = resolveNavalExpedition(fleetPower, outpost.guardStrength + 25);
          island.civilization.battlesTotal += 1;
          player.hp = Math.max(0, player.hp - battle.damageTaken);
          if (player.hp === 0) player.alive = false;

          if (battle.victory && player.alive) {
            outpost.ownerIslandId = island.id;
            outpost.ownerIslandName = island.name;
            outpost.isIndependent = false;
            outpost.loyalty = 50;
            island.civilization.warsWon += 1;

            const supMsg = pushMessage(island, {
              senderId: 'system',
              senderName: '鎮壓叛亂',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'war',
              text: `⚔️ 鎮壓成功！${player.name} 率艦隊平定了「${outpost.name}」的叛亂，殖民地重新回歸宗主國管轄！`,
            });
            broadcastToIsland(island.id, { type: 'chat:message', message: supMsg });
            sendToSocket(ws, { type: 'notice', level: 'success', text: `⚔️ 成功鎮壓「${outpost.name}」！` });
          } else {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `⚔️ 鎮壓「${outpost.name}」失利（艦隊戰力不足，-${battle.damageTaken} HP）！`,
            });
          }
          island.civilization.historyLogs = [...island.civilization.historyLogs.slice(-29), buildHistoryLogEntry(island)];
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'colony_counter_attack': {
          if (!player.alive) return;
          const outpost = island.outposts.find((op) => op.id === msg.outpostId);
          if (!outpost || !outpost.isIndependent) return;

          const attackPower = outpost.guardStrength * 1.8 + computePlayerFleetPower(player, island.civilization.era);
          const defensePower = computeIslandDefensePower(island);
          const battle = resolveNavalExpedition(attackPower, defensePower);
          island.civilization.battlesTotal += 1;

          if (battle.victory) {
            island.civilization.overlordIslandId = outpost.id;
            island.civilization.overlordIslandName = outpost.name;
            island.civilization.warsWon += 1;

            const revMsg = pushMessage(island, {
              senderId: 'system',
              senderName: '殖民地革命',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'war',
              text: `👑 獨立殖民地革命成功！「${outpost.name}」反攻攻陷了主島防線，建立全新統一政權！`,
            });
            broadcastToIsland(island.id, { type: 'chat:message', message: revMsg });
            sendToSocket(ws, { type: 'notice', level: 'success', text: `👑 革命大捷！「${outpost.name}」成功反攻主島，建立新統一政權！` });
          } else {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `⚔️ 反攻主島失利（主島防禦 ${defensePower} 過強，攻擊戰力 ${attackPower}）！`,
            });
          }
          island.civilization.historyLogs = [...island.civilization.historyLogs.slice(-29), buildHistoryLogEntry(island)];
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'expedition_island': {
          if (!player.alive) return;
          if (player.shipTier < 1 || getEraIndex(island.civilization.era) < getEraIndex('feudal')) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '需發展至「封建社會」並建造船隻才可遠征其他玩家島嶼！' });
            return;
          }
          const targetId = (msg.targetIslandId || '').trim().toLowerCase();
          if (!targetId || targetId === island.id) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '不能向自己所在的島嶼發動進攻' });
            return;
          }
          const targetIsland = islands.get(targetId);
          if (!targetIsland) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '海域中找不到該敵對島嶼頻道' });
            return;
          }

          const attackPower = computePlayerFleetPower(player, island.civilization.era);
          const defensePower = computeIslandDefensePower(targetIsland);
          const battle = resolveNavalExpedition(attackPower, defensePower);
          island.civilization.battlesTotal += 1;
          player.hp = Math.max(0, player.hp - battle.damageTaken);
          if (player.hp === 0) player.alive = false;

          if (battle.victory && player.alive) {
            if (island.civilization.overlordIslandId === targetIsland.id) {
              island.civilization.overlordIslandId = null;
              island.civilization.overlordIslandName = null;
            }
            targetIsland.civilization.overlordIslandId = island.id;
            targetIsland.civilization.overlordIslandName = island.name;
            island.civilization.warsWon += 1;
            island.civilization.eraProgress += 45;
            player.inventory.gold += 3;
            player.inventory.iron += 3;
            player.inventory.coal += 2;
            player.inventory.wood += 6;
            grantSkill(ws, island, player, 'mining', 32);

            const atkMsg = pushMessage(island, {
              senderId: 'system',
              senderName: '跨海海戰',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'war',
              text: `⚔️ 海戰大勝！${player.name} 率領艦隊攻佔了「${targetIsland.name}」（戰力 ${attackPower} vs 防禦 ${defensePower}），對方成為我方藩屬並繳獲金、鐵、煤與原木！`,
            });
            const defMsg = pushMessage(targetIsland, {
              senderId: 'system',
              senderName: '海防警報',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'war',
              text: `🚨 來自「${island.name}」的 ${player.name} 艦隊攻陷了本島防線（${attackPower} vs ${defensePower}）！目前由「${island.name}」暫時統治！`,
            });
            broadcastToIsland(island.id, { type: 'chat:message', message: atkMsg });
            broadcastToIsland(targetIsland.id, { type: 'chat:message', message: defMsg });
            broadcastToIsland(targetIsland.id, { type: 'state:sync', island: targetIsland });
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `🏴‍☠️ 攻佔「${targetIsland.name}」成功！獲得大量戰利品 (-${battle.damageTaken} HP)`,
            });
          } else {
            pushMessage(targetIsland, {
              senderId: 'system',
              senderName: '海防勝利',
              senderGender: player.gender,
              senderRole: player.role,
              kind: 'war',
              text: `🛡️ 本島守軍成功擊退了「${island.name}」${player.name} 的海軍突襲！`,
            });
            broadcastToIsland(targetIsland.id, { type: 'state:sync', island: targetIsland });
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `💥 攻佔「${targetIsland.name}」受挫（我方 ${attackPower} vs 敵防 ${defensePower}，-${battle.damageTaken} HP）！`,
            });
          }
          island.civilization.historyLogs = [...island.civilization.historyLogs.slice(-29), buildHistoryLogEntry(island)];
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'respawn': {
          const currentPop = Object.keys(island.players).length;
          const role = getJoinRoleForPopulation(currentPop);
          const fresh = createSpawnPlayer({
            id: player.id,
            name: player.name,
            gender: msg.gender === 'female' ? 'female' : 'male',
            role,
            spawnIndex: currentPop,
          });
          // Preserve hard-earned skills, profession & ship across respawn!
          fresh.skills = player.skills;
          fresh.profession = player.role === 'adult' ? player.profession : 'none';
          fresh.shipTier = player.shipTier;
          if (fresh.profession !== 'none') {
            fresh.maxHp = 100 + PROFESSION_DEFINITIONS[fresh.profession].maxHpBonus;
            fresh.hp = fresh.maxHp;
          }
          island.players[player.id] = fresh;
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'buy_slave': {
          if (!player.alive) return;
          if (!island.structures.slaveCampBuilt) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '請先在「科學 / 營地」或奴隸所介面建造「奴隸所」（每島限建 1 座），方可買入奴隸！',
            });
            return;
          }
          const isLordOrOfficer =
            !island.civilization.lordId ||
            player.id === island.civilization.lordId ||
            player.id === island.civilization.officerId;
          if (!isLordOrOfficer) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '僅限「島主」或受封「官員」可於奴隸所調度購買奴隸！',
            });
            return;
          }

          let paidLabel = '';
          if (island.civilization.treasury.gold >= 5) {
            island.civilization.treasury.gold -= 5;
            island.civilization.totalConsumption += 5;
            paidLabel = '國庫 5 金礦';
          } else if (island.civilization.treasury.food >= 8) {
            island.civilization.treasury.food -= 8;
            island.civilization.totalConsumption += 8;
            paidLabel = '國庫 8 糧食';
          } else if (player.inventory.gold >= 5) {
            player.inventory.gold -= 5;
            island.civilization.totalConsumption += 5;
            paidLabel = '個人 5 金礦';
          } else if (player.inventory.food >= 8) {
            player.inventory.food -= 8;
            island.civilization.totalConsumption += 8;
            paidLabel = '個人 8 糧食';
          } else if (player.inventory.wood >= 6 && player.inventory.food >= 2) {
            player.inventory.wood -= 6;
            player.inventory.food -= 2;
            island.civilization.totalConsumption += 8;
            paidLabel = '個人 6 原木 + 2 食物';
          } else {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '購買奴隸需國庫/背包具備：5 金礦，或 8 糧食，或 6 原木+2 食物！',
            });
            return;
          }

          island.civilization.slaves += 1;
          island.civilization.eraProgress += 15;
          const analysis = analyzeIslandShortages(island);
          island.civilization.aiAdvisorRecommendedTask = analysis.recommendedWorkflow;
          island.civilization.aiAdvisorRecommendedCraft = analysis.recommendedCraft;
          island.civilization.historyLogs = [...island.civilization.historyLogs.slice(-29), buildHistoryLogEntry(island)];
          const buyEff = computeSlaveEfficiency(
            island.civilization.slaves,
            island.civilization.activeSlaveTask,
            island.environment.season,
            Boolean(island.civilization.officerId),
            island.civilization.seniorOverseers,
            island.civilization.aiFocusResource ?? 'all'
          );
          island.civilization.slaveLogs = [
            ...(island.civilization.slaveLogs ?? []).slice(-29),
            buildSlaveLogEntry(island, buyEff, {
              actionTextOverride: `${player.name} 招募 1 名奴隸加入勞作隊伍（目前共 ${island.civilization.slaves} 人）`,
              extraGains: { eraProgress: 15 },
            }),
          ];

          pushMessage(island, {
            senderId: 'system',
            senderName: '奴隸所',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'coop',
            text: `⛓️ ${player.name} 消耗${paidLabel}為奴隸所買入 1 名奴隸（總計 ${island.civilization.slaves} 人）！「奴隸督導官」已啟動自動化監督。`,
          });
          sendToSocket(ws, { type: 'notice', level: 'success', text: '成功買入奴隸！奴隸已自動外出幹活。' });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_slave': {
          if (!player.alive) return;
          const canManage =
            !island.civilization.lordId ||
            player.id === island.civilization.lordId ||
            player.id === island.civilization.officerId;
          if (!canManage) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '僅限「島主」或受封「官員」可將奴隸晉升為高級督導！',
            });
            return;
          }
          const check = canUpgradeSlaveToSeniorOverseer(island.civilization);
          if (!check.ok) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: check.reason || '尚未符合晉升「高級督導」條件',
            });
            return;
          }
          island.civilization.knowledgePoints -= check.requiredKnowledge;
          island.civilization.seniorOverseers += 1;
          island.civilization.eraProgress += 25;
          const nextCapacity = island.civilization.seniorOverseers * 4;
          pushMessage(island, {
            senderId: 'system',
            senderName: '奴隸所晉升',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'coop',
            text: `👑 ${player.name} 消耗 ${check.requiredKnowledge} 知識點數將 1 名奴隸晉升為「高級督導」（現有 ${island.civilization.seniorOverseers} 名，可自動統領 ${nextCapacity} 名基礎奴隸）！`,
          });
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `成功晉升「高級督導」！可自動統領更多基礎奴隸並提升自動化產出`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_slave_workflow': {
          if (!player.alive) return;
          const canManage =
            !island.civilization.lordId ||
            player.id === island.civilization.lordId ||
            player.id === island.civilization.officerId;
          if (!canManage) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '僅限島主或受封「官員」可切換奴隸自動化任務管理器工作流！',
            });
            return;
          }
          const wf: SlaveWorkflowId =
            msg.workflow === 'repair' || msg.workflow === 'storage' ? msg.workflow : 'gathering';
          island.civilization.activeSlaveTask = wf;
          island.civilization.aiFocusResource = 'all';
          const wfName = SLAVE_WORKFLOW_DEFINITIONS[wf].name;
          const wfEffNow = computeSlaveEfficiency(
            island.civilization.slaves,
            wf,
            island.environment.season,
            Boolean(island.civilization.officerId),
            island.civilization.seniorOverseers,
            'all'
          );
          island.civilization.slaveLogs = [
            ...(island.civilization.slaveLogs ?? []).slice(-29),
            buildSlaveLogEntry(island, wfEffNow, {
              actionTextOverride: `${player.name} 將自動化工作流切換為【${wfName}】`,
            }),
          ];
          pushMessage(island, {
            senderId: 'system',
            senderName: '自動化任務管理器',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'coop',
            text: `⚙️ ${player.name} 將奴隸自動化工作流切換為：【${wfName}】！`,
          });
          sendToSocket(ws, { type: 'notice', level: 'success', text: `已設定奴隸工作流為：${wfName}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'appoint_officer': {
          if (!player.alive) return;
          if (island.civilization.lordId && player.id !== island.civilization.lordId) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '僅限「島主」有權任命新玩家擔任管理官員！',
            });
            return;
          }
          const target = island.players[msg.playerId];
          if (!target) return;
          const check = isNewPlayerEligibleForOfficer(target, island.civilization);
          if (!check.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: check.reason || '該玩家不符合官員任命資格' });
            return;
          }
          island.civilization.officerId = target.id;
          island.civilization.officerName = target.name;
          pushMessage(island, {
            senderId: 'system',
            senderName: '官員任命',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'coop',
            text: `🎖️ 島主 ${player.name} 任命了新玩家「${target.name}」為帝國官員，協助管理奴隸所與自動化任務（勞動力產出 +25%）！`,
          });
          sendToSocket(ws, { type: 'notice', level: 'success', text: `已成功任命新玩家 ${target.name} 為官員！奴隸效率 +25%` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'request_ai_advice': {
          if (!player.alive) return;
          const analysis = analyzeIslandShortages(island);
          island.civilization.aiAdvisorRecommendedTask = analysis.recommendedWorkflow;
          island.civilization.aiAdvisorRecommendedCraft = analysis.recommendedCraft;
          island.civilization.aiAdvisorNote = analysis.summaryText;
          island.civilization.aiAdvisorUpdatedAt = Date.now();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }
      }
    });

    ws.on('close', () => {
      const meta = clientMeta.get(ws);
      if (!meta) return;
      clientMeta.delete(ws);
      if (playerSockets.get(meta.playerId) === ws) {
        playerSockets.delete(meta.playerId);
      }

      const island = islands.get(meta.islandId);
      if (!island) return;
      const leaving = island.players[meta.playerId];
      if (leaving) {
        leaving.vx = 0;
        leaving.vy = 0;
        leaving.lastActiveAt = Date.now();
      }

      saveIslandsToDisk();

      const onlineRemaining = Object.values(island.players).filter((p) => playerSockets.has(p.id)).length;
      if (onlineRemaining > 0 && leaving) {
        const leaveMsg = pushMessage(island, {
          senderId: 'system',
          senderName: '島嶼動態',
          senderGender: leaving.gender,
          senderRole: leaving.role,
          kind: 'system',
          text: `🌊 ${leaving.name} 暫時離線（進度已保存，目前在線 ${onlineRemaining} 人）`,
        });
        broadcastToIsland(island.id, { type: 'chat:message', message: leaveMsg });
        broadcastToIsland(island.id, { type: 'state:sync', island });
      }
    });
  });

  // Authoritative 1Hz world tick
  let tickCounter = 0;
  setInterval(() => {
    tickCounter += 1;
    const now = Date.now();
    if (tickCounter % 3 === 0) {
      saveIslandsToDisk();
    }

    for (const island of islands.values()) {
      const playerList = Object.values(island.players);
      const connectedPlayers = playerList.filter((p) => playerSockets.has(p.id));
      if (connectedPlayers.length === 0) continue;

      island.dayTime += 1 / 240;
      if (island.dayTime >= 1) {
        island.dayTime -= 1;
        island.day += 1;
        const ownedOutpostsCount = island.outposts.filter(
          (op) => op.ownerIslandId === island.id && !op.isIndependent
        ).length;
        island.civilization.territoryDays += ownedOutpostsCount;
        for (const p of connectedPlayers) {
          if (p.alive) p.daysSurvived += 1;
        }
        island.civilization.historyLogs = [
          ...island.civilization.historyLogs.slice(-29),
          buildHistoryLogEntry(island),
        ];
      }

      // Periodic Island Environment / Season Progression
      island.environment.seasonProgress += 1 / SEASON_CYCLE_SECONDS;
      if (island.environment.seasonProgress >= 1) {
        island.environment.seasonProgress -= 1;
        const prevSeason = island.environment.season;
        const nextSeason = getNextSeason(prevSeason);
        island.environment.season = nextSeason;
        if (nextSeason === 'breeze') {
          island.environment.cycleCount += 1;
        }

        // Rescale pending resource respawn timers proportionally to the new environment rate
        for (const node of island.resources) {
          if (node.amount === 0 && node.respawnAt > now) {
            const isMineral =
              node.kind === 'rock' ||
              node.kind === 'gold_vein' ||
              node.kind === 'iron_vein' ||
              node.kind === 'coal_vein' ||
              node.kind === 'flint_deposit' ||
              node.kind === 'ice_glacier';
            const prevMult = isMineral
              ? SEASON_DEFINITIONS[prevSeason].rockRespawnMultiplier
              : SEASON_DEFINITIONS[prevSeason].respawnMultiplier;
            const nextMult = isMineral
              ? SEASON_DEFINITIONS[nextSeason].rockRespawnMultiplier
              : SEASON_DEFINITIONS[nextSeason].respawnMultiplier;
            node.respawnAt = now + Math.max(1000, Math.round((node.respawnAt - now) * (prevMult / nextMult)));
          }
        }

        const meta = SEASON_DEFINITIONS[nextSeason];
        const envMsg = pushMessage(island, {
          senderId: 'system',
          senderName: '氣候更迭',
          senderGender: 'male',
          senderRole: 'adult',
          kind: 'environment',
          text: `🌦️ 島嶼進入「${meta.name}」：${meta.description}`,
        });
        broadcastToIsland(island.id, { type: 'chat:message', message: envMsg });
        broadcastToIsland(island.id, {
          type: 'notice',
          level: 'info',
          text: `🌦️ 季節更迭為「${meta.name}」！${meta.description}`,
        });
      }

      const seasonMeta = SEASON_DEFINITIONS[island.environment.season];

      if (island.structures.campfireLit) {
        const baseDrain = island.structures.lighthouseBuilt ? 0 : island.structures.firePitBuilt ? 0.4 : 0.85;
        const drain = baseDrain * seasonMeta.campfireDrainMultiplier;
        island.structures.campfireFuel = Math.max(0, island.structures.campfireFuel - drain);
        if (island.structures.campfireFuel === 0) {
          island.structures.campfireLit = false;
        }
      }

      for (const node of island.resources) {
        if (node.amount === 0 && node.respawnAt > 0 && now >= node.respawnAt) {
          node.amount = node.maxAmount;
          node.respawnAt = 0;
        }
      }

      // Slave automation harvest & log cycle runs every 10 seconds so players see live resource gains and logs
      if (tickCounter % 10 === 0 && island.civilization.slaves > 0) {
        const eff = computeSlaveEfficiency(
          island.civilization.slaves,
          island.civilization.activeSlaveTask,
          island.environment.season,
          Boolean(island.civilization.officerId),
          island.civilization.seniorOverseers,
          island.civilization.aiFocusResource ?? 'all'
        );
        const logEntry = buildSlaveLogEntry(island, eff, { timestamp: now });
        island.civilization.slaveLogs = [...(island.civilization.slaveLogs ?? []).slice(-29), logEntry];

        if (logEntry.status !== 'stall') {
          island.civilization.treasury.wood += eff.woodPerCycle;
          island.civilization.treasury.stone += eff.stonePerCycle;
          island.civilization.treasury.food += eff.foodPerCycle;
          island.civilization.treasury.water += eff.waterPerCycle;
          island.civilization.treasury.iron += eff.ironPerCycle;
          island.civilization.eraProgress += eff.eraProgressPerCycle;
          island.civilization.slaveTasksCompleted += 1;
          island.civilization.knowledgePoints += 2 + island.civilization.seniorOverseers;

          // Also distribute direct tangible harvest shares to online alive survivors' bags so HUD items visibly climb!
          const bagShareWood = eff.woodPerCycle > 0 ? Math.max(1, Math.floor(eff.woodPerCycle / 2)) : 0;
          const bagShareStone = eff.stonePerCycle > 0 ? Math.max(1, Math.floor(eff.stonePerCycle / 2)) : 0;
          const bagShareFood = eff.foodPerCycle > 0 ? Math.max(1, Math.floor(eff.foodPerCycle / 2)) : 0;
          const bagShareWater = eff.waterPerCycle > 0 ? Math.max(1, Math.floor(eff.waterPerCycle / 2)) : 0;
          const bagShareIron = eff.ironPerCycle > 0 ? Math.max(1, Math.floor(eff.ironPerCycle / 2)) : 0;
          for (const p of connectedPlayers) {
            if (!p.alive) continue;
            p.inventory.wood += bagShareWood;
            p.inventory.stone += bagShareStone;
            p.inventory.food += bagShareFood;
            p.inventory.water += bagShareWater;
            p.inventory.iron += bagShareIron;
          }

          if (eff.repairPerCycle > 0) {
            if (island.structures.shelterLevel < 3) {
              island.structures.shelterProgress += eff.repairPerCycle;
              if (island.structures.shelterProgress >= 100) {
                island.structures.shelterLevel += 1;
                island.structures.shelterProgress = 0;
              }
            }
            if (eff.campfireFuelPerCycle > 0) {
              island.structures.campfireFuel = Math.min(200, island.structures.campfireFuel + eff.campfireFuelPerCycle);
              if (island.structures.campfireFuel > 0) {
                island.structures.campfireLit = true;
              }
            }
          }
        }
      }

      if (tickCounter % 20 === 0) {
        // Claimed uninhabited outposts send regular resource tribute & loyalty tracking
        for (const op of island.outposts) {
          if (op.ownerIslandId === island.id) {
            if (op.taxRate > 1.2) {
              op.loyalty = Math.max(0, op.loyalty - 4);
              if (op.loyalty === 0) {
                op.isIndependent = true;
                op.ownerIslandId = null;
                op.ownerIslandName = null;
                pushMessage(island, {
                  senderId: 'system',
                  senderName: '殖民地獨立',
                  senderGender: 'male',
                  senderRole: 'adult',
                  kind: 'war',
                  text: `🔥 由於長年徵收重稅（${op.taxRate}x），「${op.name}」民怨沸騰、忠誠歸零，已正式宣佈獨立建國！`,
                });
              }
            } else {
              op.loyalty = Math.min(100, op.loyalty + 1);
            }
            if (!op.isIndependent) {
              const tribute = Math.round(op.tributeAmount * (op.taxRate > 1.2 ? 1.4 : 1.0));
              island.civilization.treasury[op.tributeKind] += tribute;
            }
          }
        }

        for (const p of connectedPlayers) {
          if (!p.alive) continue;
          if (p.role === 'adult') {
            const profTick =
              p.profession && p.profession !== 'none'
                ? PROFESSION_DEFINITIONS[p.profession].scholarEraTickBonus
                : 1;
            island.civilization.eraProgress += profTick;
          }
          if (p.profession === 'farmer') {
            p.inventory.food += 1;
          }
          if (island.structures.waterCollectorLevel > 0) {
            p.inventory.water +=
              island.structures.waterCollectorLevel + (island.environment.season === 'monsoon' ? 1 : 0);
          }
          if (island.structures.fishTrapLevel > 0) {
            p.inventory.food +=
              island.structures.fishTrapLevel + (island.environment.season === 'monsoon' ? 1 : 0);
          }
        }
      }

      const phase = getDayPhase(island.dayTime);

      for (const enemy of island.enemies) {
        if (enemy.hp <= 0) {
          if (enemy.respawnAt > 0 && now >= enemy.respawnAt) {
            enemy.hp = enemy.maxHp;
            enemy.x = enemy.homeX;
            enemy.y = enemy.homeY;
            enemy.respawnAt = 0;
          }
          continue;
        }

        let target: Player | null = null;
        let bestDist = Infinity;
        for (const p of connectedPlayers) {
          if (!p.alive) continue;
          const d = distanceBetween(enemy.x, enemy.y, p.x, p.y);
          if (d < bestDist) {
            bestDist = d;
            target = p;
          }
        }

        const aggroRadius =
          enemy.kind === 'spider'
            ? phase === 'day'
              ? 125
              : 220
            : enemy.kind === 'hound'
              ? phase === 'day'
                ? 145
                : 250
              : enemy.kind === 'tallbird'
                ? 140
                : enemy.kind === 'tentacle'
                  ? 105
                  : enemy.kind === 'beefalo'
                    ? now - enemy.lastHitAt < 10000
                      ? 200
                      : 0
                    : now - enemy.lastHitAt < 4000
                      ? 130
                      : 0;

        if (target && bestDist <= aggroRadius) {
          const distFromCamp = island.structures.campfireLit
            ? distanceBetween(target.x, target.y, island.structures.campfireX, island.structures.campfireY)
            : 999;

          if ((enemy.kind === 'spider' || enemy.kind === 'hound') && distFromCamp < 120) {
            const awayX = enemy.x - island.structures.campfireX;
            const awayY = enemy.y - island.structures.campfireY;
            const len = Math.hypot(awayX, awayY) || 1;
            enemy.x = Math.round(enemy.x + (awayX / len) * 28);
            enemy.y = Math.round(enemy.y + (awayY / len) * 28);
          } else if (bestDist <= (enemy.kind === 'tentacle' ? 68 : 44)) {
            const dmg =
              enemy.kind === 'tentacle'
                ? 14
                : enemy.kind === 'tallbird'
                  ? 13
                  : enemy.kind === 'beefalo'
                    ? 11
                    : enemy.kind === 'hound'
                      ? 10
                      : enemy.kind === 'spider'
                        ? 8
                        : 5;
            target.hp = Math.max(0, target.hp - dmg);
            target.sanity = Math.max(
              0,
              target.sanity - (enemy.kind === 'tentacle' || enemy.kind === 'spider' ? 3 : 1)
            );
            if (target.hp === 0) target.alive = false;
            const hitText =
              enemy.kind === 'spider'
                ? `🕷️ 暗影蜘蛛咬傷了你！(-${dmg} 生命) 按 [Space] 反擊！`
                : enemy.kind === 'hound'
                  ? `🐺 荒野獵犬撲咬了你！(-${dmg} 生命) 按 [Space] 反擊！`
                  : enemy.kind === 'tallbird'
                    ? `🦅 高腳鳥猛啄了你！(-${dmg} 生命) 按 [Space] 反擊！`
                    : enemy.kind === 'beefalo'
                      ? `🦬 憤怒的皮弗婁牛撞擊了你！(-${dmg} 生命)`
                      : enemy.kind === 'tentacle'
                        ? `🦑 沼澤觸手鞭擊了你！(-${dmg} 生命) 快離開或反擊！`
                        : `🦀 巨蟹鉗傷了你！(-${dmg} 生命)`;
            sendToSocket(playerSockets.get(target.id), {
              type: 'notice',
              level: 'error',
              text: hitText,
            });
          } else if (enemy.kind !== 'tentacle') {
            const dx = target.x - enemy.x;
            const dy = target.y - enemy.y;
            const step =
              enemy.kind === 'hound'
                ? 42
                : enemy.kind === 'spider'
                  ? 34
                  : enemy.kind === 'tallbird'
                    ? 32
                    : enemy.kind === 'beefalo'
                      ? 28
                      : 24;
            const moved = clampToWalkableIsland(enemy.x + (dx / bestDist) * step, enemy.y + (dy / bestDist) * step);
            enemy.x = Math.round(moved.x);
            enemy.y = Math.round(moved.y);
          }
        } else if (enemy.kind !== 'tentacle') {
          const homeDist = distanceBetween(enemy.x, enemy.y, enemy.homeX, enemy.homeY);
          if (homeDist > 20) {
            enemy.x = Math.round(enemy.x + ((enemy.homeX - enemy.x) / homeDist) * 18);
            enemy.y = Math.round(enemy.y + ((enemy.homeY - enemy.y) / homeDist) * 18);
          }
        }
      }

      for (const p of connectedPlayers) {
        if (p.chatBubble && p.chatBubbleUntil && now > p.chatBubbleUntil) {
          p.chatBubble = undefined;
          p.chatBubbleUntil = undefined;
        }
        const campRadius = island.structures.lighthouseBuilt ? 460 : 200;
        const nearCamp =
          (island.structures.campfireLit || island.structures.lighthouseBuilt) &&
          distanceBetween(p.x, p.y, island.structures.campfireX, island.structures.campfireY) < campRadius;
        const nearShelter =
          island.structures.shelterLevel > 0 &&
          distanceBetween(p.x, p.y, island.structures.shelterX, island.structures.shelterY) < 190;
        const nearSpouse = Boolean(
          p.spouseId &&
            island.players[p.spouseId]?.alive &&
            distanceBetween(p.x, p.y, island.players[p.spouseId].x, island.players[p.spouseId].y) < 220
        );

        const prevDark = p.inDarknessSeconds;
        const prevHp = p.hp;
        const updated = applySurvivalDecay(
          p,
          1,
          phase,
          nearCamp,
          nearShelter,
          nearSpouse,
          island.environment.season,
          getBiomeAt(p.x, p.y)
        );
        island.players[p.id] = updated;

        if (prevDark === 2 && updated.inDarknessSeconds >= 3) {
          sendToSocket(playerSockets.get(p.id), {
            type: 'notice',
            level: 'error',
            text: '👁️ 黑暗降臨了…查理就在身邊！快做火把 [4] 或回到營火／燈塔旁！',
          });
        } else if (prevDark >= 4 && updated.inDarknessSeconds === 2 && updated.hp < prevHp) {
          sendToSocket(playerSockets.get(p.id), {
            type: 'notice',
            level: 'error',
            text: '💀 你被黑暗中的「查理」抓傷了！(-10 生命)',
          });
        }
      }

      broadcastToIsland(island.id, { type: 'state:sync', island });
    }
  }, 1000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/api/*', (_req, res) => {
      res.status(404).json({ error: 'API route not found' });
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Castaway Isle server listening on http://0.0.0.0:${PORT}`);
  });

  const handleShutdown = () => {
    saveIslandsToDisk();
    process.exit(0);
  };
  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);
  process.on('beforeExit', () => saveIslandsToDisk());
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
