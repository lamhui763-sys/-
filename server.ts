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
  CITY_TEMPLATES,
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
  ensureFrontierResources,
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
  CourtPolicyId,
  CraftAction,
  CustomDepartment,
  FeudalCity,
  FeudalFortress,
  Gender,
  Inventory,
  IslandState,
  IslandSummary,
  LawLevelId,
  MarketItemKey,
  MemorialKind,
  MilitaryUnitCounts,
  OutpostDiplomacy,
  Player,
  ServerWsMessage,
  SkillId,
  SlaveFocusResource,
  SlaveWorkflowId,
  TalentDepartmentId,
  TaxRateId,
  TechId,
} from './src/shared/types';
import {
  computeTalentBonuses,
  ensureTalentMarket,
  generateTalentCandidates,
  getDirectorEffectiveBonus,
  MINISTRY_ORDER,
  TALENT_DEPARTMENTS,
  TALENT_REFRESH_COST_FOOD,
  TALENT_REFRESH_COST_GOLD,
  tryPayTalentCostFromTreasuryOrBag,
} from './src/shared/talent';
import {
  collectFeudalTaxNow,
  COMMONER_HOUSING_TIERS,
  consultMemorialWithMinistries,
  COURT_POLICIES,
  createInitialFarmingState,
  createMemorialProposal,
  emancipateSlavesToCitizens,
  ensureFeudalState,
  evaluateMenxiaPolicy,
  executeMarketTrade,
  FARMING_FACILITY_META,
  FORTRESS_TIERS,
  getWorksBuildCostMultiplier,
  isSlaveryAbolishedEra,
  LAW_LEVEL_META,
  MARKET_ITEM_META,
  OFFICIAL_HOUSING_TIERS,
  pushLedgerEntry,
  resolveMemorialDecision,
  respondToRebellion,
  ROAD_TIERS,
  runFeudalDailySettlement,
  scaleBuildCost,
  TALENT_RANK_META,
  TALENT_RANK_ORDER,
  TAX_RATE_META,
  WATERWORKS_TIERS,
} from './src/shared/feudal';
import {
  buildCabinetBrief,
  buildPriceReport,
  computeRoyalGuardEscortCount,
  createFormidableMinisterRebellion,
  ensureGovernanceExtensions,
  ensureMinisterPsychology,
  executeMinisterDialogueSuggestion,
  generateMinisterDialogueReply,
  isInsideSafeCityZone,
  runSpyInvestigation,
} from './src/shared/governance';
import {
  applyInnerCourtTransfer,
  ensureInnerCourtState,
  INNER_COURT_UNIT_RATES,
} from './src/shared/innerCourt';
import {
  buildConciseDeptDailySummaries,
  CANAL_TEMPLATES,
  computeCustomDeptBonuses,
  computeMilitarySummary,
  CUSTOM_DEPT_DUTIES,
  ensureExtendedFeudalSystems,
  getCustomDepartmentMaxSlots,
  getRealPopulationSummary,
  getTalentOverallAbility,
  getTechBonuses,
  getTechResearchCost,
  getTotalMilitaryUnitCount,
  isCustomDepartmentUnlocked,
  MILITARY_UNIT_META,
  MILITARY_UNIT_ORDER,
  POP_RATIO_SOLDIER,
  resolveDepartmentRequestEffect,
  runRegentMemorialStep,
  simulateGeneralCampaign,
  TECH_DEFINITIONS,
} from './src/shared/systems';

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
const islandPausedPlayers = new Map<string, Set<string>>();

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
            const loaded = v as IslandState;
            if (loaded.civilization) {
              loaded.civilization.talentMarket = ensureTalentMarket(loaded);
              loaded.civilization.feudal = ensureFeudalState(loaded);
            }
            if (Array.isArray(loaded.resources)) {
              ensureFrontierResources(loaded);
            }
            islands.set(k, loaded);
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
  ensureFrontierResources(island);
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

let openRouterRateLimitUntil = 0;

function parseOpenRouterRetryAfterMs(errText: string, headerVal: string | null): number {
  const DEFAULT_COOLDOWN_MS = 60_000;
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(120_000, Math.max(15_000, Math.round(secs * 1000)));
    }
  }
  try {
    const parsed = JSON.parse(errText) as {
      error?: { metadata?: { retry_after_seconds?: number | string } };
    };
    const metaSecs = Number(parsed?.error?.metadata?.retry_after_seconds);
    if (Number.isFinite(metaSecs) && metaSecs > 0) {
      // For shared upstream 429s, add a small cushion so we don't keep hammering the endpoint
      return Math.min(120_000, Math.max(20_000, Math.round(metaSecs * 1000)));
    }
  } catch {
    // ignore non-JSON error body
  }
  if (errText.includes('free-models-per-min')) {
    return 60_000;
  }
  return DEFAULT_COOLDOWN_MS;
}

function summarizeOpenRouterError(errText: string, status: number): string {
  try {
    const parsed = JSON.parse(errText) as {
      error?: { message?: string; metadata?: { raw?: string } };
    };
    const detail = parsed?.error?.metadata?.raw || parsed?.error?.message;
    if (detail) return `HTTP ${status}: ${detail.slice(0, 140)}`;
  } catch {
    // fall through
  }
  return `HTTP ${status}: ${errText.slice(0, 140)}`;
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
    if (res.status === 429) {
      const cooldownMs = parseOpenRouterRetryAfterMs(errText, res.headers.get('retry-after'));
      openRouterRateLimitUntil = Math.max(openRouterRateLimitUntil, Date.now() + cooldownMs);
    }
    throw new Error(
      `OpenRouter API error (${res.status}) [${candidate.model}]: ${summarizeOpenRouterError(errText, res.status)}`
    );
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

  const now = Date.now();
  if (now < openRouterRateLimitUntil) {
    const remainSec = Math.ceil((openRouterRateLimitUntil - now) / 1000);
    throw new Error(`OpenRouter API error (429): rate-limit cooldown (${remainSec}s remaining)`);
  }

  const configuredModel = process.env.OPENROUTER_MODEL?.trim();
  const referer = process.env.APP_URL?.trim() || 'http://localhost:3000';

  // Use sequential single requests instead of parallel Promise.any bursts to avoid exhausting free-models-per-min
  const candidates: OpenRouterCandidate[] = [
    ...(configuredModel && configuredModel !== 'openrouter/free'
      ? [{ model: configuredModel }]
      : []),
    { model: 'openrouter/free' },
    { model: 'nvidia/nemotron-3.5-lightning:free', extra: { reasoning: { enabled: false } } },
  ];

  const errors: string[] = [];
  for (const candidate of candidates) {
    try {
      const result = await fetchOpenRouterCandidate(
        candidate,
        apiKey,
        referer,
        systemInstruction,
        prompt,
        AbortSignal.timeout(12000)
      );
      openRouterRateLimitUntil = 0;
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(msg);
      // Immediately stop retrying OpenRouter on auth/billing/rate-limit errors so fallback takes over cleanly
      if (msg.includes('(401)') || msg.includes('(402)') || msg.includes('(429)')) {
        break;
      }
    }
  }

  throw new Error(errors.join(' | ') || 'OpenRouter API 失敗');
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
      if (geminiKey || mistralKey) {
        console.warn('OpenRouter unavailable, switching to fallback provider:', openRouterErrMsg.slice(0, 180));
      } else {
        console.warn('OpenRouter unavailable (deterministic advisor fallback ready):', openRouterErrMsg.slice(0, 180));
      }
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

  app.post('/api/island/:id/reload', (_req, res) => {
    loadIslandsFromDisk();
    res.json({ ok: true });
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
      return res.json({
        advice: analysis.summaryText,
        fallback: true,
        provider: 'local',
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
      island.civilization.aiAdvisorNote = analysis.summaryText;
      island.civilization.aiAdvisorRecommendedTask = analysis.recommendedWorkflow;
      island.civilization.aiAdvisorRecommendedCraft = analysis.recommendedCraft;
      island.civilization.aiAdvisorUpdatedAt = Date.now();
      return res.json({
        advice: analysis.summaryText,
        fallback: true,
        provider: 'local',
        notice: classified.message,
        shortages: analysis.shortages,
        missingStructures: analysis.missingStructures,
        efficiency,
        recommendedWorkflow: analysis.recommendedWorkflow,
        recommendedCraft: analysis.recommendedCraft,
        updatedAt: island.civilization.aiAdvisorUpdatedAt,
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
          ensureFrontierResources(restoredSnapshot);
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
          if (distanceBetween(player.x, player.y, node.x, node.y) > 220) {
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
            } else if (target.kind === 'bandit') {
              player.inventory.gold += 3;
              player.inventory.food += 2;
              island.civilization.treasury.gold += 2;
              sendToSocket(ws, { type: 'notice', level: 'success', text: '⚔️ 擊退山賊！繳獲金礦 ×3（國庫另入 +2 金）與乾糧 ×2！' });
              grantSkill(ws, island, player, 'mining', 26);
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
            if (typeof msg.x === 'number' && Number.isFinite(msg.x) && typeof msg.y === 'number' && Number.isFinite(msg.y)) {
              const spot = clampToWalkableIsland(msg.x, msg.y, false);
              island.structures.campfireX = Math.round(spot.x);
              island.structures.campfireY = Math.round(spot.y);
            }
            island.structures.campfireLit = true;
            island.structures.campfireFuel = Math.min(480, island.structures.campfireFuel + 200);
            grantSkill(ws, island, player, 'crafting', 16);
            island.civilization.eraProgress += 12;
            logText = `🔥 ${player.name} 生起了營火，劃破了荒島暮色！`;
          } else if (msg.action === 'fire_pit') {
            if (typeof msg.x === 'number' && Number.isFinite(msg.x) && typeof msg.y === 'number' && Number.isFinite(msg.y)) {
              const spot = clampToWalkableIsland(msg.x, msg.y, false);
              island.structures.campfireX = Math.round(spot.x);
              island.structures.campfireY = Math.round(spot.y);
            }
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
            if (typeof msg.x === 'number' && Number.isFinite(msg.x) && typeof msg.y === 'number' && Number.isFinite(msg.y)) {
              const spot = clampToWalkableIsland(msg.x, msg.y, false);
              island.structures.slaveCampX = Math.round(spot.x);
              island.structures.slaveCampY = Math.round(spot.y);
            } else if (!player.isSailing) {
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
            if (
              island.structures.shelterLevel === 0 &&
              typeof msg.x === 'number' &&
              Number.isFinite(msg.x) &&
              typeof msg.y === 'number' &&
              Number.isFinite(msg.y)
            ) {
              const spot = clampToWalkableIsland(msg.x, msg.y, false);
              island.structures.shelterX = Math.round(spot.x);
              island.structures.shelterY = Math.round(spot.y);
            }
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
            if (player.hp >= player.maxHp - 0.5 && player.sanity >= 99.5) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: '生命與理智已滿，不用使用草藥膏。' });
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
            if (player.hunger >= 99.5 && player.hp >= player.maxHp - 0.5 && player.sanity >= 99.5) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: '飽食、生命與理智皆已滿，不用享用料理。' });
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
            if (player.hunger >= 99.5) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: '飽食度已滿（100），不用再吃生食了。' });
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
            if (player.thirst >= 99.5) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: '飲水度已滿（100），不用再喝水了。' });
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
            const warmed = nearCamp || nearShelter;
            const energyGain = warmed ? 42 : 25;
            const hpGain = warmed ? 10 : 3;
            const sanityGain = warmed ? 10 : 0;
            player.energy = Math.min(100, player.energy + energyGain);
            player.hp = Math.min(player.maxHp, player.hp + hpGain);
            if (sanityGain > 0) {
              player.sanity = Math.min(100, player.sanity + sanityGain);
            }
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: warmed
                ? `😌 營火／木屋旁小憩：體力 +${energyGain}、生命 +${hpGain}、理智 +${sanityGain}`
                : `😌 原地小憩：體力 +${energyGain}、生命 +${hpGain}（靠近營火／木屋回復更多）`,
            });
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
          let emancipationTail = '';
          if (isSlaveryAbolishedEra(status.nextEra)) {
            const em = emancipateSlavesToCitizens(island, ensureFeudalState(island));
            if (em.emancipated > 0) {
              emancipationTail = ` 並頒布廢奴改稅詔書：原 ${em.emancipated} 名奴隸已轉為自由百姓（農民 +${em.farmersAdded}、工匠 +${em.artisansAdded}）納入納稅名冊。`;
            }
          }
          const histMsg = pushMessage(island, {
            senderId: 'system',
            senderName: '歷史進程',
            senderGender: player.gender,
            senderRole: player.role,
            kind: 'history',
            text: `🏛️ 歷史里程碑！${player.name} 引領部落正式邁入「${nextMeta.name}」（${nextMeta.periodLabel}）！${emancipationTail}`,
          });
          broadcastToIsland(island.id, { type: 'chat:message', message: histMsg });
          broadcastToIsland(island.id, {
            type: 'notice',
            level: 'success',
            text: `🏛️ 全島邁入「${nextMeta.name}」！${nextMeta.unlocks.join(' · ')}${emancipationTail}`,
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
          const fleetPower =
            computePlayerFleetPower(
              player,
              island.civilization.era,
              computeTalentBonuses(island.civilization.talentMarket).navalPct
            ) + nearBonus;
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

          const fleetPower = computePlayerFleetPower(
            player,
            island.civilization.era,
            computeTalentBonuses(island.civilization.talentMarket).navalPct
          );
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

          const attackPower =
            outpost.guardStrength * 1.8 +
            computePlayerFleetPower(
              player,
              island.civilization.era,
              computeTalentBonuses(island.civilization.talentMarket).navalPct
            );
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
          const expFeudal = ensureFeudalState(island);
          if (expFeudal.regency?.authorityHolder !== 'regent') {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '⚠️ 君主親自領兵出征前，必須先於「朝廷政務 → 攝政授權」指定一位攝政大臣代批奏摺！',
            });
            return;
          }
          expFeudal.regency.inPersonalExpedition = true;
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

          const attackPower = computePlayerFleetPower(
            player,
            island.civilization.era,
            computeTalentBonuses(island.civilization.talentMarket).navalPct
          );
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

        case 'set_paused': {
          let pausedSet = islandPausedPlayers.get(island.id);
          if (!pausedSet) {
            pausedSet = new Set<string>();
            islandPausedPlayers.set(island.id, pausedSet);
          }
          if (msg.paused) {
            pausedSet.add(player.id);
            player.vx = 0;
            player.vy = 0;
            saveIslandsToDisk();
          } else {
            pausedSet.delete(player.id);
          }
          break;
        }

        case 'respawn': {
          try {
            const currentPop = Object.keys(island.players).length;
            const role = getJoinRoleForPopulation(currentPop);
            const fresh = createSpawnPlayer({
              id: player.id,
              name: player.name,
              gender: msg.gender === 'female' ? 'female' : 'male',
              role,
              spawnIndex: currentPop,
            });
            // Preserve hard-earned skills, profession, ship & 70% of backpack items across respawn
            fresh.skills = player.skills;
            fresh.profession = player.role === 'adult' ? player.profession : 'none';
            fresh.shipTier = player.shipTier;
            fresh.hasAxe = player.hasAxe;
            fresh.hasPickaxe = player.hasPickaxe;
            fresh.hasSpear = player.hasSpear;
            fresh.hasGoldenGear = player.hasGoldenGear;
            fresh.hasGarland = player.hasGarland;
            const retainedInv = { ...fresh.inventory };
            (Object.keys(retainedInv) as Array<keyof Inventory>).forEach((key) => {
              const kept = Math.floor((player.inventory[key] ?? 0) * 0.7);
              retainedInv[key] = Math.max(fresh.inventory[key], kept);
            });
            fresh.inventory = retainedInv;
            if (fresh.profession !== 'none') {
              fresh.maxHp = 100 + PROFESSION_DEFINITIONS[fresh.profession].maxHpBonus;
              fresh.hp = fresh.maxHp;
            }
            island.players[player.id] = fresh;
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'state:sync', island });
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: '已於營地重生！保留 70% 背包物資、工具、技能、建築與國庫。',
            });
            broadcastToIsland(island.id, { type: 'state:sync', island });
          } catch (err) {
            console.error('Respawn error:', err);
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '重生處理失敗，請稍候再試一次。',
            });
          }
          break;
        }

        case 'buy_slave': {
          if (!player.alive) return;
          if (isSlaveryAbolishedEra(island.civilization.era)) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: '封建及之後時代已廢除奴隸制度，請於「封建政務 · 戶部」向自由百姓徵稅！',
            });
            return;
          }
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
          if (isSlaveryAbolishedEra(island.civilization.era)) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: '封建及之後時代已廢除奴隸制度，無奴隸督導晉升！',
            });
            return;
          }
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
          if (isSlaveryAbolishedEra(island.civilization.era)) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: '封建及之後時代已廢除奴隸制度，無奴隸工作流！',
            });
            return;
          }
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
          island.civilization.slaveLogs = [
            ...(island.civilization.slaveLogs ?? []).slice(-29),
            {
              id: `sl-${Date.now()}-${Math.floor(Math.random() * 999)}`,
              timestamp: Date.now(),
              day: island.day,
              workflow: wf,
              focusResource: 'all',
              slavesActive: island.civilization.slaves,
              status: 'dispatch',
              actionText: `${player.name} 將自動化工作流切換為【${wfName}】（自下輪 10 秒結算起生效）`,
              gains: { wood: 0, stone: 0, food: 0, water: 0, iron: 0 },
            },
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

        case 'refresh_talent_market': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const paid = tryPayTalentCostFromTreasuryOrBag(island.civilization.treasury, player.inventory, {
            gold: TALENT_REFRESH_COST_GOLD,
            food: TALENT_REFRESH_COST_FOOD,
          });
          if (!paid.ok) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `刷新市場需 ${TALENT_REFRESH_COST_GOLD} 金礦或 ${TALENT_REFRESH_COST_FOOD} 糧食（國庫／背包不足）`,
            });
            return;
          }
          market.refreshCount += 1;
          market.lastRefreshDay = island.day;
          market.candidates = generateTalentCandidates(island.day, market.refreshCount, island.civilization.era, 8);
          const feudalRef = ensureFeudalState(island);
          island.civilization.feudal = feudalRef;
          pushLedgerEntry(feudalRef, {
            day: island.day,
            type: 'expense',
            category: 'talent',
            gold: paid.summary.includes('金') ? TALENT_REFRESH_COST_GOLD : 0,
            food: paid.summary.includes('糧') ? TALENT_REFRESH_COST_FOOD : 0,
            note: `刷新人才市場（${paid.summary}）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🔄 消耗 ${paid.summary} 刷新人才市場，已引薦 ${market.candidates.length} 位新人才！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'hire_talent': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const idx = market.candidates.findIndex((c) => c.id === msg.talentId);
          if (idx === -1) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到該位人才，請重新刷新市場' });
            return;
          }
          const cand = market.candidates[idx];
          if (market.hired.some((h) => h.name.trim() === cand.name.trim())) {
            market.candidates.splice(idx, 1);
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: `「${cand.name}」已在朝中任職，已從人才市場移除重複人選。`,
            });
            saveIslandsToDisk();
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }
          const paid = tryPayTalentCostFromTreasuryOrBag(island.civilization.treasury, player.inventory, {
            gold: cand.hireCostGold,
            food: cand.hireCostFood,
            wood: cand.hireCostWood,
          });
          if (!paid.ok) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `招募「${cand.name}」需 ${cand.hireCostGold} 金礦，或改付糧食 ${cand.hireCostFood}＋原木 ${cand.hireCostWood}`,
            });
            return;
          }
          market.candidates.splice(idx, 1);
          const hiredTalent = {
            ...cand,
            hiredAt: Date.now(),
            unpaidDays: 0,
            assignedDepartment: null as TalentDepartmentId | null,
          };
          // Auto-appoint to specialty department if that slot is currently vacant!
          let autoAssignedNote = '（待命中，可於「人才管理」任命主管）';
          if (!market.directors[cand.department]) {
            market.directors[cand.department] = hiredTalent.id;
            hiredTalent.assignedDepartment = cand.department;
            const deptMeta = TALENT_DEPARTMENTS[cand.department];
            autoAssignedNote = `（已自動上任「${deptMeta.name}」主管，效果 +${cand.bonusPct}%）`;
          }
          market.hired.push(hiredTalent);
          const feudalHire = ensureFeudalState(island);
          island.civilization.feudal = feudalHire;
          pushLedgerEntry(feudalHire, {
            day: island.day,
            type: 'expense',
            category: 'talent',
            gold: paid.summary.includes('金') ? cand.hireCostGold : 0,
            food: paid.summary.includes('糧') ? cand.hireCostFood : 0,
            note: `招募官員：${cand.name}（${paid.summary}）`,
          });
          saveIslandsToDisk();
          pushMessage(island, {
            senderId: 'system',
            senderName: '人才市場',
            senderGender: player.gender,
            senderRole: 'adult',
            kind: 'history',
            text: `🧑‍💼 ${player.name} 消耗 ${paid.summary} 招募了「${cand.name} · ${cand.title}」（${'★'.repeat(cand.stars)}）${autoAssignedNote}`,
          });
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `✅ 成功招募「${cand.name}」（消耗 ${paid.summary}）${autoAssignedNote}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'appoint_director': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const dept = msg.department;
          if (!TALENT_DEPARTMENTS[dept]) return;
          const target = market.hired.find((h) => h.id === msg.talentId);
          if (!target) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到該位已招募人才' });
            return;
          }
          // If target was leading another department, vacate that old slot first
          for (const d of Object.keys(market.directors) as TalentDepartmentId[]) {
            if (market.directors[d] === target.id && d !== dept) {
              delete market.directors[d];
            }
          }
          // If another talent currently leads `dept`, move the old director back to standby
          const prevId = market.directors[dept];
          let prevNote = '';
          if (prevId && prevId !== target.id) {
            const prevTal = market.hired.find((h) => h.id === prevId);
            if (prevTal) {
              prevTal.assignedDepartment = null;
              prevNote = `（原主管「${prevTal.name}」已轉為待命）`;
            }
          }
          market.directors[dept] = target.id;
          target.assignedDepartment = dept;
          const effPct = getDirectorEffectiveBonus(target, dept);
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `✅ 「${target.name}」已就任「${TALENT_DEPARTMENTS[dept].name}」主管（加成 +${effPct}%）${prevNote}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'unassign_director': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const dept = msg.department;
          const prevId = market.directors[dept];
          if (!prevId) return;
          delete market.directors[dept];
          const prevTal = market.hired.find((h) => h.id === prevId);
          if (prevTal) prevTal.assignedDepartment = null;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'info',
            text: `已解除「${TALENT_DEPARTMENTS[dept].name}」主管職務${prevTal ? `，「${prevTal.name}」轉為待命` : ''}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'fire_talent': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const idx = market.hired.findIndex((h) => h.id === msg.talentId);
          if (idx === -1) return;
          const [removed] = market.hired.splice(idx, 1);
          for (const d of Object.keys(market.directors) as TalentDepartmentId[]) {
            if (market.directors[d] === removed.id) {
              delete market.directors[d];
            }
          }
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'info',
            text: `已解僱「${removed.name}」（每日薪金負擔已移除）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'promote_talent': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const tal = market.hired.find((h) => h.id === msg.talentId);
          if (!tal) return;
          const curRank = tal.rank ?? 'clerk';
          const curIdx = TALENT_RANK_ORDER.indexOf(curRank);
          if (curIdx >= TALENT_RANK_ORDER.length - 1) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${tal.name}」已是最高職級「尚書」` });
            return;
          }
          const rankMeta = TALENT_RANK_META[curRank];
          const persPct = computeTalentBonuses(market).personnelPct;
          const promoGold = Math.max(1, rankMeta.promoteCostGold - (persPct >= 25 ? 1 : 0));
          const promoFood = Math.max(20, Math.round(rankMeta.promoteCostFood * (persPct > 0 ? 0.8 : 1.0)));
          const paid = tryPayTalentCostFromTreasuryOrBag(island.civilization.treasury, player.inventory, {
            gold: promoGold,
            food: promoFood,
          });
          if (!paid.ok) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `升職「${tal.name}」需 ${promoGold} 金或 ${promoFood} 糧`,
            });
            return;
          }
          const nextRank = TALENT_RANK_ORDER[curIdx + 1];
          tal.rank = nextRank;
          tal.loyalty = Math.min(100, (tal.loyalty ?? 75) + 12 + (persPct > 0 ? 4 : 0));
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'talent',
            gold: paid.summary.includes('金') ? promoGold : 0,
            food: paid.summary.includes('糧') ? promoFood : 0,
            note: `升職賞賜：${tal.name} → ${TALENT_RANK_META[nextRank].label}`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⬆️ 「${tal.name}」升職為「${TALENT_RANK_META[nextRank].label}」（忠誠 +12，部門效果提升）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'demote_talent': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const tal = market.hired.find((h) => h.id === msg.talentId);
          if (!tal) return;
          const curRank = tal.rank ?? 'clerk';
          const curIdx = TALENT_RANK_ORDER.indexOf(curRank);
          if (curIdx <= 0) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${tal.name}」已是最低職級「見習」` });
            return;
          }
          const nextRank = TALENT_RANK_ORDER[curIdx - 1];
          tal.rank = nextRank;
          tal.loyalty = Math.max(0, (tal.loyalty ?? 75) - 10);
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'info',
            text: `⬇️ 「${tal.name}」降職為「${TALENT_RANK_META[nextRank].label}」（薪金降低，忠誠 -10）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'treat_talent': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          island.civilization.talentMarket = market;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const tal = market.hired.find((h) => h.id === msg.talentId);
          if (!tal) return;
          if (!tal.sick && (tal.health ?? 90) >= 95) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${tal.name}」身體硬朗，無需醫治` });
            return;
          }
          const paid = tryPayTalentCostFromTreasuryOrBag(island.civilization.treasury, player.inventory, {
            gold: 1,
            food: 30,
          });
          if (!paid.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '醫治官員需 1 金或 30 糧（國庫／背包不足）' });
            return;
          }
          tal.sick = false;
          tal.health = Math.min(100, (tal.health ?? 70) + 35);
          tal.loyalty = Math.min(100, (tal.loyalty ?? 75) + 6);
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'treat',
            gold: paid.summary.includes('金') ? 1 : 0,
            food: paid.summary.includes('糧') ? 30 : 0,
            note: `醫治官員：${tal.name}（${paid.summary}）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `💊 已醫治「${tal.name}」，病症痊癒且健康恢復！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_heir': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          if (!msg.talentId) {
            feudal.heirId = null;
            feudal.heirName = null;
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'info', text: '已取消指定繼承人' });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }
          const tal = market.hired.find((h) => h.id === msg.talentId);
          if (!tal) return;
          feudal.heirId = tal.id;
          feudal.heirName = tal.name;
          tal.loyalty = Math.min(100, (tal.loyalty ?? 75) + 8);
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `👑 已指定「${tal.name}」為領地繼承人！（若島主倒下將由其主持繼承）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'market_trade': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const itemKey = msg.item as MarketItemKey;
          if (!(itemKey in MARKET_ITEM_META)) return;
          const side = msg.side === 'buy' ? 'buy' : 'sell';
          const qty = Math.max(1, Math.min(2000, Math.floor(msg.amount || 1)));
          const tradeBonusPct = computeTalentBonuses(island.civilization.talentMarket).tradePct;
          const res = executeMarketTrade(
            feudal,
            island.civilization.treasury,
            itemKey,
            side,
            qty,
            island.day,
            tradeBonusPct
          );
          if (!res.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: res.error || '市場交易失敗' });
            return;
          }
          saveIslandsToDisk();
          const meta = MARKET_ITEM_META[itemKey];
          const discountNote =
            side === 'buy' && res.tradeUnitPrice < res.rawUnitPrice - 0.0005
              ? `，原價 ${res.rawUnitPrice.toFixed(3)} 享貿易折扣`
              : '';
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text:
              side === 'sell'
                ? `🏪 售出 ${qty} ${meta.label}｜成交價 ${res.tradeUnitPrice.toFixed(3)}，實收 +${res.goldDelta} 金（成交後新市價 ${res.newPrice.toFixed(3)}）`
                : `🏪 購入 ${qty} ${meta.label}｜成交價 ${res.tradeUnitPrice.toFixed(3)}${discountNote}，實付 ${Math.abs(res.goldDelta)} 金（成交後新市價 ${res.newPrice.toFixed(3)}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'build_housing': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
          const isCommoner = msg.kind === 'commoner';
          const isUpgrade = msg.action === 'upgrade';

          if (isCommoner) {
            const curLv = feudal.housing.commonerLevel;
            if (isUpgrade) {
              if (curLv >= COMMONER_HOUSING_TIERS.length - 1) {
                sendToSocket(ws, { type: 'notice', level: 'info', text: '平民房屋已達最高等級「民居大院」' });
                return;
              }
              const nextTier = COMMONER_HOUSING_TIERS[curLv + 1];
              const cWood = scaleBuildCost(nextTier.costWood, costMult);
              const cStone = scaleBuildCost(nextTier.costStone, costMult);
              const cGold = scaleBuildCost(nextTier.costGold, costMult);
              if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
                sendToSocket(ws, {
                  type: 'notice',
                  level: 'error',
                  text: `升級平民「${nextTier.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
                });
                return;
              }
              treasury.wood -= cWood;
              treasury.stone -= cStone;
              treasury.gold -= cGold;
              feudal.housing.commonerLevel = curLv + 1;
              if (feudal.government?.ministryLogs) {
                feudal.government.ministryLogs.works = `工部監造：平民房屋升級為「${nextTier.name}」`;
              }
              pushLedgerEntry(feudal, {
                day: island.day,
                type: 'expense',
                category: 'build',
                gold: cGold,
                food: 0,
                note: `升級平民房屋至「${nextTier.name}」`,
              });
              saveIslandsToDisk();
              sendToSocket(ws, { type: 'notice', level: 'success', text: `🏠 平民房屋已升級為「${nextTier.name}」！` });
            } else {
              const tier = COMMONER_HOUSING_TIERS[Math.max(1, curLv)];
              const cWood = scaleBuildCost(tier.costWood, costMult);
              const cStone = scaleBuildCost(tier.costStone, costMult);
              const cGold = scaleBuildCost(tier.costGold, costMult);
              if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
                sendToSocket(ws, {
                  type: 'notice',
                  level: 'error',
                  text: `興建平民「${tier.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
                });
                return;
              }
              treasury.wood -= cWood;
              treasury.stone -= cStone;
              treasury.gold -= cGold;
              feudal.housing.commonerCount += 1;
              if (feudal.government?.ministryLogs) {
                feudal.government.ministryLogs.works = `工部增建 1 棟平民「${tier.name}」（共 ${feudal.housing.commonerCount} 棟）`;
              }
              pushLedgerEntry(feudal, {
                day: island.day,
                type: 'expense',
                category: 'build',
                gold: cGold,
                food: 0,
                note: `興建 1 棟平民「${tier.name}」（共 ${feudal.housing.commonerCount} 棟）`,
              });
              saveIslandsToDisk();
              sendToSocket(ws, {
                type: 'notice',
                level: 'success',
                text: `🏠 新增 1 棟平民「${tier.name}」，可住人口 +${tier.capPerUnit}！`,
              });
            }
          } else {
            const curLv = feudal.housing.officialLevel;
            if (isUpgrade) {
              if (curLv >= 3) {
                sendToSocket(ws, { type: 'notice', level: 'info', text: '官員房屋已達最高等級「官邸」' });
                return;
              }
              const nextTier = OFFICIAL_HOUSING_TIERS[curLv + 1];
              const cWood = scaleBuildCost(nextTier.costWood, costMult);
              const cStone = scaleBuildCost(nextTier.costStone, costMult);
              const cGold = scaleBuildCost(nextTier.costGold, costMult);
              if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
                sendToSocket(ws, {
                  type: 'notice',
                  level: 'error',
                  text: `升級官員「${nextTier.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
                });
                return;
              }
              treasury.wood -= cWood;
              treasury.stone -= cStone;
              treasury.gold -= cGold;
              feudal.housing.officialLevel = curLv + 1;
              pushLedgerEntry(feudal, {
                day: island.day,
                type: 'expense',
                category: 'build',
                gold: cGold,
                food: 0,
                note: `升級官員房屋至「${nextTier.name}」`,
              });
              saveIslandsToDisk();
              sendToSocket(ws, { type: 'notice', level: 'success', text: `🏯 官員房屋已升級為「${nextTier.name}」！` });
            } else {
              const tier = OFFICIAL_HOUSING_TIERS[Math.max(1, curLv)];
              const cWood = scaleBuildCost(tier.costWood, costMult);
              const cStone = scaleBuildCost(tier.costStone, costMult);
              const cGold = scaleBuildCost(tier.costGold, costMult);
              if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
                sendToSocket(ws, {
                  type: 'notice',
                  level: 'error',
                  text: `興建官員「${tier.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
                });
                return;
              }
              treasury.wood -= cWood;
              treasury.stone -= cStone;
              treasury.gold -= cGold;
              feudal.housing.officialCount += 1;
              pushLedgerEntry(feudal, {
                day: island.day,
                type: 'expense',
                category: 'build',
                gold: cGold,
                food: 0,
                note: `興建 1 棟官員「${tier.name}」（共 ${feudal.housing.officialCount} 棟）`,
              });
              saveIslandsToDisk();
              sendToSocket(ws, {
                type: 'notice',
                level: 'success',
                text: `🏯 新增 1 棟官員「${tier.name}」，可容納官員 +${tier.capPerUnit}！`,
              });
            }
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_road': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
          if (feudal.roads.level >= 3) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '領地道路已達最高等級「大道」' });
            return;
          }
          const nextTier = ROAD_TIERS[feudal.roads.level + 1];
          const cWood = scaleBuildCost(nextTier.costWood, costMult);
          const cStone = scaleBuildCost(nextTier.costStone, costMult);
          const cGold = scaleBuildCost(nextTier.costGold, costMult);
          if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `修築「${nextTier.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
            });
            return;
          }
          treasury.wood -= cWood;
          treasury.stone -= cStone;
          treasury.gold -= cGold;
          feudal.roads.level += 1;
          feudal.roads.segments += 1;
          if (feudal.government?.ministryLogs) {
            feudal.government.ministryLogs.works = `工部修築道路升級至「${nextTier.name}」`;
          }
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'build',
            gold: cGold,
            food: 0,
            note: `修築道路升級至「${nextTier.name}」`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🛤️ 已修築「${nextTier.name}」！移動 +${nextTier.speedBonusPct}% · 貿易 +${nextTier.tradeBonusPct}% · 稅收 +${nextTier.taxBonusPct}%`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_tax_rate': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const rate = msg.taxRate as TaxRateId;
          if (!(rate in TAX_RATE_META)) return;
          feudal.taxRate = rate;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: rate === 'high' ? 'info' : 'success',
            text: `⚖️ 稅率已調整為「${TAX_RATE_META[rate].label}」：${TAX_RATE_META[rate].desc}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'collect_tax': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          const revPct = computeTalentBonuses(market).revenuePct;
          const res = collectFeudalTaxNow(island, feudal, revPct);
          if (!res.ok || !res.record) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: res.error || '今日已完成徵稅',
            });
            return;
          }
          saveIslandsToDisk();
          const r = res.record;
          const moodSign = r.moodDelta > 0 ? `+${r.moodDelta}` : `${r.moodDelta}`;
          const msgText = `💰 第 ${r.day} 天徵稅入庫（${r.rateLabel}）：${r.households.toLocaleString()}戶／${r.taxpayersReal.toLocaleString()}人 · 實收 +${r.goldCollected}金 / +${r.foodCollected}糧 · 民心 ${r.avgMoodBefore}%→${r.avgMoodAfter}%（${moodSign}%） · 國庫現為 ${r.treasuryGoldAfter.toLocaleString()}金 / ${r.treasuryFoodAfter.toLocaleString()}糧`;
          sendToSocket(ws, {
            type: 'notice',
            level: r.moodDelta < 0 ? 'info' : 'success',
            text: msgText,
          });
          pushMessage(island, {
            senderId: 'system',
            senderName: '中央戶部',
            senderGender: player.gender,
            senderRole: 'adult',
            kind: 'history',
            text: msgText,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'run_daily_settlement': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          island.day += 1;
          const res = runFeudalDailySettlement(island, feudal, market);
          saveIslandsToDisk();
          const summaryMsg = `📜 第 ${island.day} 天結算完成：收稅 +${res.taxGold}金/+${res.taxFood}糧 · 發薪 -${res.salaryGoldPaid}金/-${res.salaryFoodPaid}糧${res.corruptedGold > 0 ? ` · ⚠️ 貪污 -${res.corruptedGold}金` : ''}${res.fledCount > 0 ? ` · 逃亡 ${res.fledCount}人` : ''}${res.riotTriggered ? ' · 🔥 暴動發生！' : ''}`;
          sendToSocket(ws, {
            type: 'notice',
            level: res.warnings.length > 0 ? 'error' : 'success',
            text: summaryMsg,
          });
          pushMessage(island, {
            senderId: 'system',
            senderName: '中央戶部',
            senderGender: player.gender,
            senderRole: 'adult',
            kind: 'history',
            text: summaryMsg,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_law_level': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const level = msg.lawLevel as LawLevelId;
          if (!(level in LAW_LEVEL_META)) return;
          feudal.order.lawLevel = level;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚖️ 法度已設為「${LAW_LEVEL_META[level].label}」`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_prison': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          if (feudal.order.prisonLevel >= 3) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '監獄已達最高 Lv.3' });
            return;
          }
          const nextLv = feudal.order.prisonLevel + 1;
          const costStone = 80 * nextLv;
          const costWood = 60 * nextLv;
          const costGold = nextLv;
          if (treasury.stone < costStone || treasury.wood < costWood || treasury.gold < costGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `升級監獄 Lv.${nextLv} 需 國庫木${costWood} 石${costStone} 金${costGold}`,
            });
            return;
          }
          treasury.wood -= costWood;
          treasury.stone -= costStone;
          treasury.gold -= costGold;
          feudal.order.prisonLevel = nextLv;
          feudal.order.crimeRate = Math.max(0, feudal.order.crimeRate - 8);
          feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 6);
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'military',
            gold: costGold,
            food: 0,
            note: `修繕升級監獄至 Lv.${nextLv}`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `🏛️ 監獄升至 Lv.${nextLv}，犯罪率大幅下降！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_wall': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          if (feudal.order.wallLevel >= 3) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '城牆已達最高 Lv.3' });
            return;
          }
          const nextLv = feudal.order.wallLevel + 1;
          const costStone = 100 * nextLv;
          const costIron = 60 * nextLv;
          const costGold = nextLv * 2;
          if (treasury.stone < costStone || treasury.iron < costIron || treasury.gold < costGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `修築城牆 Lv.${nextLv} 需 國庫石${costStone} 鐵${costIron} 金${costGold}`,
            });
            return;
          }
          treasury.stone -= costStone;
          treasury.iron -= costIron;
          treasury.gold -= costGold;
          feudal.order.wallLevel = nextLv;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'military',
            gold: costGold,
            food: 0,
            note: `修築領地城牆至 Lv.${nextLv}（防禦 +28）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `🏰 城牆升至 Lv.${nextLv}！全島防禦 +28 並已於地圖顯示。` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'recruit_army': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const count = Math.max(1, Math.min(5, Math.floor(msg.amount || 1)));
          const costFood = 60 * count;
          const costIron = 30 * count;
          const costGold = count;
          if (treasury.food < costFood || treasury.iron < costIron || treasury.gold < costGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `招募 ${count} 名守備軍需 國庫糧${costFood} 鐵${costIron} 金${costGold}`,
            });
            return;
          }
          treasury.food -= costFood;
          treasury.iron -= costIron;
          treasury.gold -= costGold;
          ensureExtendedFeudalSystems(island, feudal);
          feudal.militaryUnits!.guard += count;
          feudal.order.armyCount = getTotalMilitaryUnitCount(feudal.militaryUnits);
          const guardGroup = feudal.population.find((g) => g.id === 'guards');
          if (guardGroup) guardGroup.count += count;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'military',
            gold: costGold,
            food: costFood,
            note: `招募守備軍 ${count} 名（現役 ${feudal.order.armyCount} 人）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚔️ 成功招募 ${count} 名守備軍（現役 ${feudal.order.armyCount} 人，防禦 +${count * 10}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_outpost_diplomacy': {
          if (!player.alive) return;
          const op = island.outposts.find((o) => o.id === msg.outpostId);
          if (!op) return;
          const diplo = msg.diplomacy as OutpostDiplomacy;
          if (diplo !== 'neutral' && diplo !== 'allied' && diplo !== 'war') return;
          op.diplomacy = diplo;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const label = diplo === 'allied' ? '結盟' : diplo === 'war' ? '宣戰' : '中立/停戰';
          if (diplo === 'allied') {
            op.loyalty = Math.min(100, op.loyalty + 10);
          } else if (diplo === 'war') {
            op.loyalty = Math.max(0, op.loyalty - 20);
          }
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: diplo === 'war' ? 'error' : 'success',
            text: `🕊️ 已對「${op.name}」宣佈外交狀態：${label}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'set_court_policy': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          const policyId = msg.policyId as CourtPolicyId;
          if (!(policyId in COURT_POLICIES)) return;
          const gov = feudal.government!;
          gov.provinces.zhongshuDraft = policyId;
          gov.provinces.lastPolicyDay = island.day;
          const review = evaluateMenxiaPolicy(feudal, market);
          gov.provinces.menxiaStatus = review.status;
          gov.provinces.menxiaNote = review.note;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: review.status === 'approved' ? 'success' : 'info',
            text: `🏛️ 中書省擬策「${COURT_POLICIES[policyId].name}」→ ${review.note}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'menxia_review': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const gov = feudal.government!;
          const bonuses = computeTalentBonuses(market);
          const policy = COURT_POLICIES[gov.provinces.zhongshuDraft];
          if (msg.approve) {
            gov.provinces.menxiaStatus = 'approved';
            gov.provinces.menxiaNote = `門下省准予頒行：「${policy.name}」已正式交尚書省執行。`;
          } else {
            const evalRes = evaluateMenxiaPolicy(feudal, market);
            gov.provinces.menxiaStatus = evalRes.status;
            gov.provinces.menxiaNote = evalRes.note;
          }
          gov.provinces.shangshuExecPct = Math.round(
            bonuses.chancellorCoordMult * (85 + bonuses.ministryActiveCount * 4)
          );
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `📜 ${gov.provinces.menxiaNote}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'conduct_personnel_review': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          const bonuses = computeTalentBonuses(market);
          const gov = feudal.government!;
          const loyaltyLift = bonuses.personnelPct > 0 ? 6 : 3;
          let reviewed = 0;
          for (const tal of market.hired) {
            const statVal = tal.stats[tal.department] ?? 65;
            tal.loyalty = Math.min(100, (tal.loyalty ?? 78) + loyaltyLift);
            tal.reviewScore = Math.max(
              15,
              Math.min(100, Math.round(statVal * 0.55 + tal.loyalty * 0.45 + (bonuses.personnelPct > 0 ? 5 : 0)))
            );
            tal.lastReviewDay = island.day;
            reviewed += 1;
          }
          gov.lastReviewDay = island.day;
          gov.ministryLogs.personnel = `吏部於第 ${island.day} 天核定 ${reviewed} 名官員考績（忠誠 +${loyaltyLift}%）`;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `📜 吏部考績完成：已覆核 ${reviewed} 位官員考評並穩定忠誠 (+${loyaltyLift}%)`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'hold_rites_action': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const bonuses = computeTalentBonuses(market);
          const gov = feudal.government!;
          const discount = bonuses.ritesPct > 0 ? 0.75 : 1.0;

          if (msg.action === 'ceremony') {
            const costFood = Math.round(60 * discount);
            if (treasury.food < costFood) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `舉行祭祀典禮需 國庫糧食 ${costFood}` });
              return;
            }
            treasury.food -= costFood;
            gov.cultureScore += 12 + Math.round(bonuses.ritesPct * 0.2);
            gov.ceremonyDay = island.day;
            for (const g of feudal.population) g.mood = Math.min(100, g.mood + 6);
            player.sanity = Math.min(100, player.sanity + 15);
            gov.ministryLogs.rites = `禮部舉辦宗廟祭祀典禮，民心 +6%、文化 +12`;
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'rites', gold: 0, food: costFood, note: '禮部祭祀典禮' });
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🏮 禮部祭祀典禮圓滿完成！百姓心情 +6%、理智 +15` });
          } else if (msg.action === 'education') {
            const costWood = Math.round(40 * discount);
            const costFood = Math.round(40 * discount);
            if (treasury.wood < costWood || treasury.food < costFood) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `興辦學堂需 國庫木${costWood} 糧${costFood}` });
              return;
            }
            treasury.wood -= costWood;
            treasury.food -= costFood;
            gov.cultureScore += 18 + Math.round(bonuses.ritesPct * 0.25);
            gov.educationLevel = Math.min(10, 1 + Math.floor(gov.cultureScore / 45));
            island.civilization.knowledgePoints += 5;
            island.civilization.eraProgress += 15;
            gov.ministryLogs.rites = `禮部興辦教化書院（學堂 Lv.${gov.educationLevel}），知識 +5、時代 +15`;
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'rites', gold: 0, food: costFood, note: '禮部興辦學堂教化' });
            sendToSocket(ws, { type: 'notice', level: 'success', text: `📖 禮部教化興學！學堂 Lv.${gov.educationLevel}，知識 +5、文明進度 +15` });
          } else {
            const costFood = Math.round(100 * discount);
            const costGold = 1;
            if (treasury.food < costFood || treasury.gold < costGold) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `舉辦島嶼節慶需 國庫糧${costFood} 金${costGold}` });
              return;
            }
            treasury.food -= costFood;
            treasury.gold -= costGold;
            gov.cultureScore += 15;
            gov.festivalDay = island.day;
            for (const g of feudal.population) g.mood = Math.min(100, g.mood + 10);
            for (const p of Object.values(island.players)) {
              if (p.alive) {
                p.sanity = Math.min(100, p.sanity + 15);
                p.hunger = Math.min(100, p.hunger + 12);
              }
            }
            gov.ministryLogs.rites = `禮部舉辦第 ${island.day} 天島嶼慶典，全島民心 +10%`;
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'rites', gold: costGold, food: costFood, note: '禮部舉辦島嶼節慶' });
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🎆 島嶼節慶大典展開！全島百姓心情 +10%、在線成員飽食/理智回復！` });
          }
          saveIslandsToDisk();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'drill_army': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const bonuses = computeTalentBonuses(market);
          const gov = feudal.government!;
          if (treasury.food < 40 || treasury.iron < 10) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '兵部操練軍隊需 國庫糧40 鐵10' });
            return;
          }
          treasury.food -= 40;
          treasury.iron -= 10;
          const addBonus = 15 + Math.round(bonuses.warPct * 0.3);
          gov.armyDrillDay = island.day;
          gov.armyDrillBonus = Math.min(60, gov.armyDrillBonus + addBonus);
          gov.ministryLogs.war = `兵部大閱兵：守備軍戰備防禦 +${gov.armyDrillBonus}`;
          pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'military', gold: 0, food: 40, note: '兵部軍隊操練' });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚔️ 兵部操練完成！全島總防禦升至 ${computeIslandDefensePower(island)}（含操練加成 +${gov.armyDrillBonus}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'conduct_interrogation': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const bonuses = computeTalentBonuses(market);
          const gov = feudal.government!;
          const crimeDrop = 6 + Math.round(bonuses.justicePct * 0.15);
          const orderGain = 5 + Math.round(bonuses.justicePct * 0.12);
          feudal.order.crimeRate = Math.max(0, feudal.order.crimeRate - crimeDrop);
          feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + orderGain);
          gov.interrogationsDone += 1;
          let recovered = 0;
          if (feudal.embezzledTotalGold > 0) {
            recovered = Math.min(feudal.embezzledTotalGold, bonuses.justicePct > 0 ? 3 : 1);
            feudal.embezzledTotalGold -= recovered;
            gov.corruptionRecoveredGold += recovered;
            island.civilization.treasury.gold += recovered;
            pushLedgerEntry(feudal, { day: island.day, type: 'income', category: 'tax', gold: recovered, food: 0, note: '刑部審訊追回贓款' });
          }
          gov.ministryLogs.justice = `刑部審訊稽查：犯罪率 -${crimeDrop}%、治安 +${orderGain}%${recovered > 0 ? `，追回贓金 ${recovered}` : ''}`;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚖️ 刑部升堂審訊完成！犯罪率降至 ${feudal.order.crimeRate}%，治安升至 ${feudal.order.publicOrder}%${recovered > 0 ? `（追回 ${recovered} 金）` : ''}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_waterworks': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const gov = feudal.government!;
          const treasury = island.civilization.treasury;
          if (gov.waterworksLevel >= 3) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '工部農田水利已達最高級「都江大堰」' });
            return;
          }
          const bonuses = computeTalentBonuses(market);
          const costMult = getWorksBuildCostMultiplier(feudal, bonuses.worksPct);
          const next = WATERWORKS_TIERS[gov.waterworksLevel + 1];
          const cWood = scaleBuildCost(next.costWood, costMult);
          const cStone = scaleBuildCost(next.costStone, costMult);
          const cGold = scaleBuildCost(next.costGold, costMult);
          if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `修築水利「${next.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
            });
            return;
          }
          treasury.wood -= cWood;
          treasury.stone -= cStone;
          treasury.gold -= cGold;
          gov.waterworksLevel += 1;
          gov.ministryLogs.works = `工部建成「${next.name}」（每日減耗 ${next.upkeepReliefPct}%、產水 +${next.waterGain}）`;
          pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'build', gold: cGold, food: 0, note: `工部興修水利「${next.name}」` });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🌊 工部興修「${next.name}」竣工！每日百姓消耗減免 ${next.upkeepReliefPct}%、國庫淡水 +${next.waterGain}/日`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'refresh_chancellor_report': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const bonuses = computeTalentBonuses(market);
          const gov = feudal.government!;
          const chan = bonuses.directorsByDept.chancellor;
          const filled = MINISTRY_ORDER.filter((m) => Boolean(bonuses.directorsByDept[m])).length;
          const vacantNames = MINISTRY_ORDER.filter((m) => !bonuses.directorsByDept[m]).map((m) => TALENT_DEPARTMENTS[m].shortName);
          const shen = market.hired.find((h) => h.name === '沈豐' || market.directors.agriculture === h.id);
          const msgText = `D${island.day} ${chan ? `宰相「${chan.name}」` : '尚書省代理'}匯報：六部在任 ${filled}/6${vacantNames.length > 0 ? `（空缺：${vacantNames.join('、')}）` : '（六部齊全）'} · 統籌倍率 ${Math.round(bonuses.chancellorCoordMult * 100)}%${shen ? ` · 戶部司農(${shen.name})+${getDirectorEffectiveBonus(shen, 'agriculture')}%` : ''}`;
          gov.chancellorReports = [msgText, ...(gov.chancellorReports ?? [])].slice(0, 8);
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: chan ? 'success' : 'info', text: `📜 ${msgText}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'transfer_talent': {
          if (!player.alive) return;
          const market = ensureTalentMarket(island);
          const feudal = ensureFeudalState(island);
          island.civilization.talentMarket = market;
          island.civilization.feudal = feudal;
          const dept = msg.department;
          if (!TALENT_DEPARTMENTS[dept]) return;
          const target = market.hired.find((h) => h.id === msg.talentId);
          if (!target) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到該位已招募官員' });
            return;
          }
          const currentDept = (Object.entries(market.directors).find(([, id]) => id === target.id)?.[0] ?? null) as TalentDepartmentId | null;
          if (currentDept === dept) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${target.name}」目前已在「${TALENT_DEPARTMENTS[dept].name}」任職` });
            return;
          }
          if ((target.lastTransferDay ?? -99) >= island.day) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `「${target.name}」今日已調任過，需冷卻 1 天後才能再次調職` });
            return;
          }
          const paid = tryPayTalentCostFromTreasuryOrBag(island.civilization.treasury, player.inventory, { food: 20 });
          if (!paid.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '官員調任手續需 20 糧食（國庫／背包不足）' });
            return;
          }
          let oldDeptLabel = '待命';
          if (currentDept) {
            oldDeptLabel = TALENT_DEPARTMENTS[currentDept].name;
            delete market.directors[currentDept];
          }
          const displacedId = market.directors[dept];
          let displacedNote = '';
          if (displacedId && displacedId !== target.id) {
            const displaced = market.hired.find((h) => h.id === displacedId);
            if (displaced) {
              displaced.assignedDepartment = null;
              displacedNote = `（原主管「${displaced.name}」轉為待命）`;
            }
          }
          market.directors[dept] = target.id;
          target.assignedDepartment = dept;
          target.lastTransferDay = island.day;
          if (dept !== target.department) {
            target.loyalty = Math.max(0, (target.loyalty ?? 78) - 2);
          }
          const effPct = getDirectorEffectiveBonus(target, dept);
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'talent',
            gold: 0,
            food: 20,
            note: `調任官員：${target.name}（${oldDeptLabel} → ${TALENT_DEPARTMENTS[dept].name}）`,
          });
          if (feudal.government?.ministryLogs) {
            feudal.government.ministryLogs.personnel = `吏部調任「${target.name}」：${oldDeptLabel} → ${TALENT_DEPARTMENTS[dept].name}（+${effPct}%）`;
          }
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🔄 「${target.name}」已從「${oldDeptLabel}」調任「${TALENT_DEPARTMENTS[dept].name}」（效能 +${effPct}%）${displacedNote}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'consult_memorial': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          const mem = consultMemorialWithMinistries(island, feudal, market, msg.memorialId);
          if (!mem) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到該份奏摺' });
            return;
          }
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `📜 戶部與跨部官員已就「${mem.title}」提交實數意見，請批覆批准或駁回！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'resolve_memorial': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          if (feudal.regency?.authorityHolder === 'regent') {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `🏛️ 目前奏摺批覆權已授予攝政「${feudal.regency.regentName}」，請先「回朝收回批覆權」才可親自御批！`,
            });
            return;
          }
          const res = resolveMemorialDecision(island, feudal, market, msg.memorialId, msg.decision);
          if (!res.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: res.error || '批覆奏摺失敗' });
            return;
          }
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: msg.decision === 'approve' ? 'success' : 'info', text: res.summary });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'draft_memorial': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          island.civilization.talentMarket = market;
          const kind: MemorialKind = msg.kind ?? 'expand_army';
          const mem = createMemorialProposal(island, feudal, market, kind);
          feudal.government!.memorials = [mem, ...(feudal.government!.memorials ?? [])].slice(0, 14);
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'info', text: `📩 已收到新奏摺：${mem.title}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'respond_rebellion': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const res = respondToRebellion(island, feudal, msg.choice);
          if (!res.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: res.error || '應對造反失敗' });
            return;
          }
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: res.summary });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'found_city': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const tpl = CITY_TEMPLATES.find((t) => t.id === msg.templateId);
          if (!tpl) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到指定城池選址' });
            return;
          }
          if ((feudal.cities ?? []).some((c) => c.id === tpl.id)) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${tpl.name}」已經建成` });
            return;
          }
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
          const cWood = scaleBuildCost(tpl.costWood, costMult);
          const cStone = scaleBuildCost(tpl.costStone, costMult);
          const cIron = scaleBuildCost(tpl.costIron, costMult);
          const cGold = scaleBuildCost(tpl.costGold, costMult);
          if (treasury.wood < cWood || treasury.stone < cStone || treasury.iron < cIron || treasury.gold < cGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `建立「${tpl.name}」需 國庫木${cWood} 石${cStone} 鐵${cIron} 金${cGold}`,
            });
            return;
          }
          treasury.wood -= cWood;
          treasury.stone -= cStone;
          treasury.iron -= cIron;
          treasury.gold -= cGold;
          const newCity: FeudalCity = {
            id: tpl.id,
            templateId: tpl.id,
            name: tpl.name,
            regionLabel: tpl.regionLabel,
            x: tpl.x,
            y: tpl.y,
            level: 1,
            population: tpl.basePop,
            commonerHouseLevel: 1,
            commonerHouseCount: 2,
            fortressLevel: 0,
            defenseBonus: 35,
            dailyTaxGold: tpl.baseTaxGold,
            dailyFoodOutput: tpl.baseFoodOutput,
            mood: 76,
            foundedDay: island.day,
          };
          feudal.cities = [...(feudal.cities ?? []), newCity];
          if (feudal.government?.ministryLogs) {
            feudal.government.ministryLogs.works = `工部於「${tpl.regionLabel}」築成新城「${tpl.name}」`;
          }
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'build',
            gold: cGold,
            food: 0,
            note: `開拓建立新城「${tpl.name}」（人口 +${tpl.basePop}、日產糧 +${tpl.baseFoodOutput}）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🏙️ 新城「${tpl.name}」落成！可前往視察或持續擴建城防與民宅`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_city': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const city = (feudal.cities ?? []).find((c) => c.id === msg.cityId);
          if (!city) return;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);

          if (msg.action === 'upgrade_city') {
            if (city.level >= 3) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: `「${city.name}」已達最高都城規模 Lv.3` });
              return;
            }
            const nextLv = city.level + 1;
            const cWood = scaleBuildCost(220 * nextLv, costMult);
            const cStone = scaleBuildCost(160 * nextLv, costMult);
            const cIron = scaleBuildCost(60 * nextLv, costMult);
            const cGold = scaleBuildCost(2 * nextLv, costMult);
            if (treasury.wood < cWood || treasury.stone < cStone || treasury.iron < cIron || treasury.gold < cGold) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `擴建「${city.name}」Lv.${nextLv} 需 國庫木${cWood} 石${cStone} 鐵${cIron} 金${cGold}`,
              });
              return;
            }
            treasury.wood -= cWood;
            treasury.stone -= cStone;
            treasury.iron -= cIron;
            treasury.gold -= cGold;
            city.level = nextLv;
            city.population += 6;
            city.defenseBonus += 25;
            city.dailyTaxGold += 1;
            city.dailyFoodOutput += 16;
            pushLedgerEntry(feudal, {
              day: island.day,
              type: 'expense',
              category: 'build',
              gold: cGold,
              food: 0,
              note: `擴建城池「${city.name}」至 Lv.${nextLv}`,
            });
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🏙️ 「${city.name}」升級至 Lv.${nextLv}！防禦 +25、人口 +6` });
          } else if (msg.action === 'build_house') {
            const tier = COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(1, city.commonerHouseLevel))];
            const cWood = scaleBuildCost(tier.costWood, costMult);
            const cStone = scaleBuildCost(tier.costStone, costMult);
            const cGold = scaleBuildCost(tier.costGold, costMult);
            if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `在「${city.name}」增建民宅需 國庫木${cWood} 石${cStone} 金${cGold}` });
              return;
            }
            treasury.wood -= cWood;
            treasury.stone -= cStone;
            treasury.gold -= cGold;
            city.commonerHouseCount += 1;
            city.population += 4;
            city.mood = Math.min(100, city.mood + 4);
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'build', gold: cGold, food: 0, note: `${city.name} 增建「${tier.name}」` });
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🏠 「${city.name}」增建 1 棟「${tier.name}」，人口 +4` });
          } else {
            if (city.commonerHouseLevel >= COMMONER_HOUSING_TIERS.length - 1) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: `「${city.name}」民宅已達最高級「民居大院」` });
              return;
            }
            const nextTier = COMMONER_HOUSING_TIERS[city.commonerHouseLevel + 1];
            const cWood = scaleBuildCost(nextTier.costWood, costMult);
            const cStone = scaleBuildCost(nextTier.costStone, costMult);
            const cGold = scaleBuildCost(nextTier.costGold, costMult);
            if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `升級「${city.name}」民宅需 國庫木${cWood} 石${cStone} 金${cGold}` });
              return;
            }
            treasury.wood -= cWood;
            treasury.stone -= cStone;
            treasury.gold -= cGold;
            city.commonerHouseLevel += 1;
            city.mood = Math.min(100, city.mood + 8);
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'build', gold: cGold, food: 0, note: `${city.name} 民宅升至「${nextTier.name}」` });
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🏘️ 「${city.name}」民宅已升級為「${nextTier.name}」！` });
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'build_fortress': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
          const tier = FORTRESS_TIERS[0];
          const cWood = scaleBuildCost(tier.costWood, costMult);
          const cStone = scaleBuildCost(tier.costStone, costMult);
          const cIron = scaleBuildCost(tier.costIron, costMult);
          const cGold = scaleBuildCost(tier.costGold, costMult);
          if (treasury.wood < cWood || treasury.stone < cStone || treasury.iron < cIron || treasury.gold < cGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `修築「${tier.name}」需 國庫木${cWood} 石${cStone} 鐵${cIron} 金${cGold}`,
            });
            return;
          }
          treasury.wood -= cWood;
          treasury.stone -= cStone;
          treasury.iron -= cIron;
          treasury.gold -= cGold;
          const idx = (feudal.fortresses ?? []).length + 1;
          const targetCity = msg.cityId ? (feudal.cities ?? []).find((c) => c.id === msg.cityId) : undefined;
          const rawX = typeof msg.x === 'number' ? msg.x : targetCity ? targetCity.x + 120 : 4080 + (idx % 3) * 160;
          const rawY = typeof msg.y === 'number' ? msg.y : targetCity ? targetCity.y - 90 : 2580 + Math.floor(idx / 3) * 140;
          const pos = clampToWalkableIsland(rawX, rawY, false);
          const fort: FeudalFortress = {
            id: `fort-d${island.day}-${idx}`,
            name: targetCity ? `${targetCity.name}外衛哨堡` : `鎮邊軍事要塞 ${idx} 號`,
            cityId: targetCity?.id ?? null,
            x: Math.round(pos.x),
            y: Math.round(pos.y),
            level: 1,
            garrison: Math.min(4, Math.max(1, Math.floor(feudal.order.armyCount / 2))),
            garrisonCap: tier.garrisonCap,
            defenseBonus: tier.defenseBonus,
            builtDay: island.day,
          };
          feudal.fortresses = [...(feudal.fortresses ?? []), fort];
          if (feudal.government?.ministryLogs) {
            feudal.government.ministryLogs.war = `兵部建成軍事要塞「${fort.name}」（防禦 +${fort.defenseBonus}）`;
          }
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'military',
            gold: cGold,
            food: 0,
            note: `修築軍事要塞「${fort.name}」（防禦 +${fort.defenseBonus}）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🏯 軍事要塞「${fort.name}」落成！全島防禦 +${fort.defenseBonus}、駐軍容量 +${fort.garrisonCap}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'upgrade_fortress': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const fort = (feudal.fortresses ?? []).find((f) => f.id === msg.fortressId);
          if (!fort) return;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);

          if (msg.action === 'upgrade') {
            if (fort.level >= FORTRESS_TIERS.length) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: `「${fort.name}」已達最高級「鎮國大關」` });
              return;
            }
            const nextTier = FORTRESS_TIERS[fort.level];
            const cWood = scaleBuildCost(nextTier.costWood, costMult);
            const cStone = scaleBuildCost(nextTier.costStone, costMult);
            const cIron = scaleBuildCost(nextTier.costIron, costMult);
            const cGold = scaleBuildCost(nextTier.costGold, costMult);
            if (treasury.wood < cWood || treasury.stone < cStone || treasury.iron < cIron || treasury.gold < cGold) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `升級「${nextTier.name}」需 國庫木${cWood} 石${cStone} 鐵${cIron} 金${cGold}`,
              });
              return;
            }
            treasury.wood -= cWood;
            treasury.stone -= cStone;
            treasury.iron -= cIron;
            treasury.gold -= cGold;
            fort.level = nextTier.level;
            fort.defenseBonus = nextTier.defenseBonus;
            fort.garrisonCap = nextTier.garrisonCap;
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'military', gold: cGold, food: 0, note: `升級要塞「${fort.name}」為「${nextTier.name}」` });
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🏯 要塞「${fort.name}」升級為「${nextTier.name}」！防禦 ${fort.defenseBonus}` });
          } else {
            if (fort.garrison >= fort.garrisonCap) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: `「${fort.name}」駐軍已滿編` });
              return;
            }
            const totalAssignedGarrison = (feudal.fortresses ?? []).reduce((s, f) => s + f.garrison, 0);
            if (feudal.order.armyCount <= totalAssignedGarrison) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '可用守備軍已全數駐防，請先擴編守備軍！' });
              return;
            }
            const add = Math.min(2, fort.garrisonCap - fort.garrison, feudal.order.armyCount - totalAssignedGarrison);
            fort.garrison += add;
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🛡️ 已增派 ${add} 名守備軍進駐「${fort.name}」` });
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'manage_farming': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const farming = feudal.farming ?? createInitialFarmingState(island.day);
          feudal.farming = farming;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
          const meta = FARMING_FACILITY_META[msg.kind];

          if (msg.action === 'tend') {
            if (treasury.water < 15) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '澆灌飼養牲畜需 15 國庫淡水' });
              return;
            }
            treasury.water -= 15;
            treasury.food += 18;
            farming.lastFeedDay = island.day;
            const farmers = feudal.population.find((g) => g.id === 'farmers');
            if (farmers) farmers.mood = Math.min(100, farmers.mood + 2);
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🌾 已照料${meta.label}（-15水），即時收成 +18 糧且農民士氣提升！` });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }

          if (msg.action === 'upgrade') {
            if (msg.kind !== 'farmland') return;
            if (farming.farmlandLevel >= 3) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: '領地農田已達最高等級 Lv.3' });
              return;
            }
            const nextLv = farming.farmlandLevel + 1;
            const cWood = scaleBuildCost(140 * nextLv, costMult);
            const cStone = scaleBuildCost(60 * nextLv, costMult);
            const cGold = scaleBuildCost(nextLv, costMult);
            if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `升級農田 Lv.${nextLv} 需 國庫木${cWood} 石${cStone} 金${cGold}` });
              return;
            }
            treasury.wood -= cWood;
            treasury.stone -= cStone;
            treasury.gold -= cGold;
            farming.farmlandLevel = nextLv;
            pushLedgerEntry(feudal, { day: island.day, type: 'expense', category: 'farming', gold: cGold, food: 0, note: `升級領地農田至 Lv.${nextLv}` });
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🌾 領地農田升級至 Lv.${nextLv}，每塊田日產糧大幅提升！` });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }

          // build new facility unit
          const cWood = scaleBuildCost(meta.costWood, costMult);
          const cStone = scaleBuildCost(meta.costStone, costMult);
          const cGold = scaleBuildCost(meta.costGold, costMult);
          if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `增建「${meta.label}」需 國庫木${cWood} 石${cStone} 金${cGold}` });
            return;
          }
          treasury.wood -= cWood;
          treasury.stone -= cStone;
          treasury.gold -= cGold;
          if (msg.kind === 'farmland') farming.farmlandCount += 1;
          else if (msg.kind === 'pig_farm') farming.pigFarmCount += 1;
          else if (msg.kind === 'chicken_farm') farming.chickenFarmCount += 1;
          else if (msg.kind === 'cattle_ranch') farming.cattleRanchCount += 1;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'farming',
            gold: cGold,
            food: 0,
            note: `增建「${meta.label}」（${meta.icon} 產糧 +${meta.baseFoodPerUnit}/日）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `${meta.icon} 已新建 1 座「${meta.label}」，每日穩定入糧入庫！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'travel_to_site': {
          if (!player.alive) return;
          const dest = clampToWalkableIsland(msg.x, msg.y, false);
          player.isSailing = false;
          player.x = Math.round(dest.x);
          player.y = Math.round(dest.y);
          player.vx = 0;
          player.vy = 0;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🧭 已抵達「${msg.label || '指定據點'}」(${player.x}, ${player.y})`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System D: Distinct Military Units recruitment & training
        case 'recruit_unit': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const meta = MILITARY_UNIT_META[msg.unitType];
          if (!meta) return;
          const count = Math.max(1, Math.min(10, Math.floor(msg.count || 1)));
          const treasury = island.civilization.treasury;
          const cGold = meta.costGold * count;
          const cFood = meta.costFood * count;
          const cWood = meta.costWood * count;
          const cIron = meta.costIron * count;
          if (treasury.gold < cGold || treasury.food < cFood || treasury.wood < cWood || treasury.iron < cIron) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `招募 ${count} 營「${meta.name}」需 金${cGold} 糧${cFood} 木${cWood} 鐵${cIron}`,
            });
            return;
          }
          treasury.gold -= cGold;
          treasury.food -= cFood;
          treasury.wood -= cWood;
          treasury.iron -= cIron;
          feudal.militaryUnits![msg.unitType] += count;
          feudal.order.armyCount = getTotalMilitaryUnitCount(feudal.militaryUnits);
          const guardGroup = feudal.population.find((g) => g.id === 'guards');
          if (guardGroup) guardGroup.count = feudal.order.armyCount;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'military',
            gold: cGold,
            food: cFood,
            note: `招募「${meta.name}」${count} 營（實增 ${count * POP_RATIO_SOLDIER} 兵）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `${meta.icon} 已招募 ${count} 營「${meta.name}」（實兵 +${(count * POP_RATIO_SOLDIER).toLocaleString()} 人，日耗糧 +${meta.dailyFood * count}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'train_units': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const curLv = feudal.unitTrainingLevel ?? 0;
          if (curLv >= 5) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '全軍諸兵種合練已達最高等級 Lv.5 (+40% 戰力)' });
            return;
          }
          const nextLv = curLv + 1;
          const cGold = 2 * nextLv;
          const cFood = 80 * nextLv;
          const treasury = island.civilization.treasury;
          if (treasury.gold < cGold || treasury.food < cFood) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `諸兵種合練 Lv.${nextLv} 需 金${cGold} 糧${cFood}` });
            return;
          }
          treasury.gold -= cGold;
          treasury.food -= cFood;
          feudal.unitTrainingLevel = nextLv;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'military',
            gold: cGold,
            food: cFood,
            note: `全軍諸兵種合練升至 Lv.${nextLv}（全兵種戰力 +${nextLv * 8}%）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `⚔️ 全軍諸兵種合練升至 Lv.${nextLv}，諸軍戰力 +${nextLv * 8}%！` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System E: Productivity-First Tech Tree
        case 'research_tech': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const techId: TechId = msg.techId;
          const def = TECH_DEFINITIONS[techId];
          if (!def) return;
          const curLv = feudal.techLevels?.[techId] ?? 0;
          if (curLv >= def.maxLevel) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${def.name}」已達滿級 Lv.${def.maxLevel}` });
            return;
          }
          const cost = getTechResearchCost(techId, curLv);
          const treasury = island.civilization.treasury;
          if (
            treasury.wood < cost.wood ||
            treasury.stone < cost.stone ||
            treasury.iron < cost.iron ||
            treasury.gold < cost.gold ||
            island.civilization.knowledgePoints < cost.knowledge
          ) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `研發「${def.name}」Lv.${curLv + 1} 需 知識${cost.knowledge} 木${cost.wood} 石${cost.stone} 鐵${cost.iron} 金${cost.gold}`,
            });
            return;
          }
          treasury.wood -= cost.wood;
          treasury.stone -= cost.stone;
          treasury.iron -= cost.iron;
          treasury.gold -= cost.gold;
          island.civilization.knowledgePoints -= cost.knowledge;
          feudal.techLevels![techId] = curLv + 1;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'build',
            gold: cost.gold,
            food: 0,
            note: `格物研發「${def.name}」Lv.${curLv + 1}（${def.perLevelEffect}）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `${def.icon} 科技突破！「${def.name}」升至 Lv.${curLv + 1}（${def.perLevelEffect}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System F: Build Canals
        case 'build_canal': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const tpl = CANAL_TEMPLATES.find((c) => c.id === msg.templateId);
          if (!tpl) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到該條運河規劃路線' });
            return;
          }
          if ((feudal.canals ?? []).some((c) => c.id === tpl.id)) {
            sendToSocket(ws, { type: 'notice', level: 'info', text: `「${tpl.name}」已經竣工通航` });
            return;
          }
          const worksPct = computeTalentBonuses(island.civilization.talentMarket).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
          const cWood = scaleBuildCost(tpl.costWood, costMult);
          const cStone = scaleBuildCost(tpl.costStone, costMult);
          const cGold = scaleBuildCost(tpl.costGold, costMult);
          const treasury = island.civilization.treasury;
          if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `開鑿「${tpl.name}」需 國庫木${cWood} 石${cStone} 金${cGold}`,
            });
            return;
          }
          treasury.wood -= cWood;
          treasury.stone -= cStone;
          treasury.gold -= cGold;
          feudal.canals = [
            ...(feudal.canals ?? []),
            {
              id: tpl.id,
              name: tpl.name,
              fromX: tpl.fromX,
              fromY: tpl.fromY,
              toX: tpl.toX,
              toY: tpl.toY,
              builtDay: island.day,
              farmBonusPct: tpl.farmBonusPct,
              tradeBonusPct: tpl.tradeBonusPct,
              speedBonusPct: tpl.speedBonusPct,
            },
          ];
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'build',
            gold: cGold,
            food: 0,
            note: `開鑿運河「${tpl.name}」（農耕+${tpl.farmBonusPct}% 商貿+${tpl.tradeBonusPct}%）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🚢 運河「${tpl.name}」全線通水！農耕 +${tpl.farmBonusPct}% · 貿易 +${tpl.tradeBonusPct}% · 航速 +${tpl.speedBonusPct}%`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System G: Department Requests & Custom Departments
        case 'resolve_dept_request': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const req = (feudal.deptRequests ?? []).find((r) => r.id === msg.requestId);
          if (!req || req.status !== 'pending') return;

          if (msg.action === 'defer') {
            req.status = 'deferred';
            req.resolvedNote = `第 ${island.day} 天暫緩執行`;
            feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, market);
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'info', text: `已暫緩處理「${req.title}」` });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }

          const treasury = island.civilization.treasury;
          if (
            treasury.gold < req.costGold ||
            treasury.wood < req.costWood ||
            treasury.stone < req.costStone ||
            treasury.iron < req.costIron ||
            treasury.food < req.costFood
          ) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `國庫不足以核准此需求（需 金${req.costGold} 木${req.costWood} 石${req.costStone} 鐵${req.costIron} 糧${req.costFood}）`,
            });
            return;
          }
          treasury.gold -= req.costGold;
          treasury.wood -= req.costWood;
          treasury.stone -= req.costStone;
          treasury.iron -= req.costIron;
          treasury.food -= req.costFood;
          const effectNote = resolveDepartmentRequestEffect(island, feudal, req.effectKind);
          req.status = 'fulfilled';
          req.resolvedNote = `第 ${island.day} 天核准落實：${effectNote}`;
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'build',
            gold: req.costGold,
            food: req.costFood,
            note: `核准${req.deptName}需求：${req.title} → ${effectNote}`,
          });
          feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, market);
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `✅ 已核准部門需求：${effectNote}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'create_custom_dept': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const unlock = isCustomDepartmentUnlocked(island);
          if (!unlock.unlocked) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: unlock.reason });
            return;
          }
          const maxSlots = getCustomDepartmentMaxSlots(feudal);
          if ((feudal.customDepartments ?? []).length >= maxSlots) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `自創部門已達上限 ${maxSlots} 個（可研發「考成行政」科技擴增上限）`,
            });
            return;
          }
          const cleanName = (msg.name || '').trim().slice(0, 20);
          if (cleanName.length < 2) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '請輸入至少 2 字的自訂部門名稱' });
            return;
          }
          const staffCount = Math.max(5, Math.min(80, Math.floor(msg.staffCount || 10)));
          const dutyMeta = CUSTOM_DEPT_DUTIES[msg.dutyKind];
          if (!dutyMeta) return;
          const dir = msg.directorTalentId ? market.hired.find((h) => h.id === msg.directorTalentId) : undefined;
          const treasury = island.civilization.treasury;
          const setupCostGold = 2;
          const setupCostWood = 100;
          if (treasury.gold < setupCostGold || treasury.wood < setupCostWood) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `新設部門衙署需 金${setupCostGold} 木${setupCostWood}` });
            return;
          }
          treasury.gold -= setupCostGold;
          treasury.wood -= setupCostWood;

          const dirMult = dir ? 1 + Math.round(getTalentOverallAbility(dir) / 80) * 0.3 : 1.0;
          const bonusPct = Math.max(3, Math.round((staffCount / 10) * dutyMeta.bonusPer10StaffPct * dirMult));
          const dailySalaryGold = Math.max(1, Math.floor(staffCount / 15));
          const dailySalaryFood = staffCount * 2;
          const newDept: CustomDepartment = {
            id: `cdept-d${island.day}-${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            directorTalentId: dir?.id ?? null,
            directorName: dir?.name ?? null,
            staffCount,
            dailySalaryGold,
            dailySalaryFood,
            dutyKind: msg.dutyKind,
            bonusPct,
            createdDay: island.day,
            lastSummary: `第 ${island.day} 天奉敕開署，配置職員 ${staffCount} 名專司「${dutyMeta.label}」。`,
          };
          feudal.customDepartments = [...(feudal.customDepartments ?? []), newDept];
          feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, market);
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'talent',
            gold: setupCostGold,
            food: 0,
            note: `新設自創部門「${cleanName}」（職員 ${staffCount} · ${dutyMeta.label} +${bonusPct}%）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🏛️ 新部門「${cleanName}」正式掛牌開署！${dutyMeta.label} +${bonusPct}%`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'manage_custom_dept': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const idx = (feudal.customDepartments ?? []).findIndex((d) => d.id === msg.deptId);
          if (idx < 0) return;
          const dept = feudal.customDepartments![idx];

          if (msg.action === 'dissolve') {
            feudal.customDepartments = feudal.customDepartments!.filter((d) => d.id !== msg.deptId);
            feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, market);
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'info', text: `已裁撤自創部門「${dept.name}」` });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            return;
          }
          if (msg.action === 'adjust_staff') {
            dept.staffCount = Math.max(5, Math.min(80, dept.staffCount + Math.round(msg.delta ?? 5)));
          } else if (msg.action === 'assign_director') {
            const dir = msg.directorTalentId ? market.hired.find((h) => h.id === msg.directorTalentId) : undefined;
            dept.directorTalentId = dir?.id ?? null;
            dept.directorName = dir?.name ?? null;
          }
          const dutyMeta = CUSTOM_DEPT_DUTIES[dept.dutyKind];
          const dir = dept.directorTalentId ? market.hired.find((h) => h.id === dept.directorTalentId) : undefined;
          const dirMult = dir ? 1 + Math.round(getTalentOverallAbility(dir) / 80) * 0.3 : 1.0;
          dept.bonusPct = Math.max(3, Math.round((dept.staffCount / 10) * dutyMeta.bonusPer10StaffPct * dirMult));
          dept.dailySalaryGold = Math.max(1, Math.floor(dept.staffCount / 15));
          dept.dailySalaryFood = dept.staffCount * 2;
          feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, market);
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `已調整「${dept.name}」編制（職員 ${dept.staffCount} 名 · 效用 +${dept.bonusPct}%）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System H: Regency Authority Delegation, Personal Expedition & Reclaim Authority
        case 'delegate_regency': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const tal = market.hired.find((h) => h.id === msg.talentId);
          if (!tal) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到指定大臣，請先至人才市場招募！' });
            return;
          }
          const ability = getTalentOverallAbility(tal);
          const loyalty = tal.loyalty ?? 75;
          feudal.regency = {
            ...(feudal.regency ?? {
              authorityHolder: 'monarch',
              regentTalentId: null,
              regentName: null,
              regentLoyalty: 0,
              regentAbility: 0,
              delegatedDay: null,
              returnedDay: null,
              inPersonalExpedition: false,
              expeditionTargetId: null,
              expeditionTargetName: null,
              logs: [],
            }),
            authorityHolder: 'regent',
            regentTalentId: tal.id,
            regentName: tal.name,
            regentLoyalty: loyalty,
            regentAbility: ability,
            delegatedDay: island.day,
          };
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: loyalty < 55 ? 'error' : 'success',
            text: `🏛️ 已正式授予「${tal.name}」(忠誠 ${loyalty}% · 能力 ${ability}) 攝政代批奏摺權力！君主現可親征，待回朝後方能收回批覆權。`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'start_personal_expedition': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          if (feudal.regency?.authorityHolder !== 'regent' || !feudal.regency.regentTalentId) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: '⚠️ 君主親自領兵出征前，必須先授權一位大臣擔任攝政並移交批覆權！',
            });
            return;
          }
          const targetOutpost = island.outposts.find((o) => o.id === msg.targetId);
          const targetName = targetOutpost?.name ?? '外海群島前線';
          const enemyStr = targetOutpost?.guardStrength ?? 100;
          const mil = computeMilitarySummary(feudal, computeTalentBonuses(market).warPct);
          const playerPower = computePlayerFleetPower(
            player,
            island.civilization.era,
            computeTalentBonuses(market).navalPct
          );
          const combinedPower = Math.max(playerPower, playerPower + Math.round(mil.combatPower * 0.6));

          feudal.regency.inPersonalExpedition = true;
          feudal.regency.expeditionTargetId = msg.targetId;
          feudal.regency.expeditionTargetName = targetName;

          // Move player directly if outpost target, simulating monarch direct control at the front
          if (targetOutpost) {
            player.x = Math.round(targetOutpost.x);
            player.y = Math.round(targetOutpost.y);
          }

          // While monarch leaves for the expedition, Regent governs court and resolves pending memorials!
          const regentLogs = runRegentMemorialStep(
            island,
            feudal,
            market,
            resolveMemorialDecision,
            createMemorialProposal
          );

          const battle = resolveNavalExpedition(combinedPower, enemyStr);
          island.civilization.battlesTotal += 1;
          let outcomeText = '';
          if (battle.victory) {
            island.civilization.warsWon += 1;
            island.civilization.treasury.gold += 3;
            island.civilization.treasury.iron += 60;
            if (targetOutpost) {
              targetOutpost.ownerIslandId = island.id;
              targetOutpost.ownerIslandName = island.name;
              targetOutpost.isIndependent = false;
              targetOutpost.loyalty = 88;
            }
            outcomeText = `⚔️ 君主親征大捷！「${targetName}」捷報傳回（我軍 ${combinedPower} vs 敵軍 ${enemyStr}），繳獲金+3 鐵+60！`;
          } else {
            outcomeText = `🛡️ 君主親征激戰「${targetName}」（我軍 ${combinedPower} vs 敵軍 ${enemyStr}），暫且收兵重整！`;
          }

          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: battle.victory ? 'success' : 'info',
            text: `${outcomeText}${regentLogs.length > 0 ? ` ｜ ${regentLogs[0].summary}` : ''}`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'return_from_expedition': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          island.civilization.feudal = feudal;
          const reg = feudal.regency;
          if (!reg || reg.authorityHolder !== 'regent') {
            sendToSocket(ws, { type: 'notice', level: 'info', text: '目前批覆權已由君主親自持有' });
            return;
          }
          const prevRegent = reg.regentName ?? '攝政大臣';
          reg.authorityHolder = 'monarch';
          reg.inPersonalExpedition = false;
          reg.returnedDay = island.day;
          reg.expeditionTargetId = null;
          reg.expeditionTargetName = null;
          // Return player to capital safely
          player.x = island.structures.campfireX;
          player.y = island.structures.campfireY + 50;
          player.isSailing = false;
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `👑 君主凱旋回朝！已正式收回「${prevRegent}」之攝政代批權，朝政恢復由君主親自批覆。`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System I: Autonomous General Dispatch with Conversational Commands
        case 'dispatch_general_campaign': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const general = market.hired.find((h) => h.id === msg.generalTalentId);
          if (!general) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到指定的領軍將領' });
            return;
          }
          const unitsCommitted: Partial<MilitaryUnitCounts> = {};
          let committedTotal = 0;
          for (const unitId of MILITARY_UNIT_ORDER) {
            const avail = feudal.militaryUnits?.[unitId] ?? 0;
            const req = Math.max(0, Math.min(avail, Math.floor(msg.units?.[unitId] ?? 0)));
            if (req > 0) {
              unitsCommitted[unitId] = req;
              committedTotal += req;
            }
          }
          if (committedTotal <= 0) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '請至少指派 1 營部隊交由將領統率出戰' });
            return;
          }

          const targetOutpost = island.outposts.find((o) => o.id === msg.targetId);
          const targetName = targetOutpost?.name ?? '東境邊海盜寨';
          const enemyStrength = targetOutpost?.guardStrength ?? 95;
          const campaign = simulateGeneralCampaign({
            island,
            feudal,
            general,
            targetId: msg.targetId,
            targetName,
            enemyStrength,
            isIslandAssault: Boolean(targetOutpost),
            commandText: msg.commandText ?? '',
            unitsCommitted,
          });

          // Apply casualties proportionally across committed units
          let remainingLosses = campaign.casualtiesUnits;
          for (const unitId of MILITARY_UNIT_ORDER) {
            if (remainingLosses <= 0) break;
            const comm = unitsCommitted[unitId] ?? 0;
            if (comm <= 0) continue;
            const lossHere = Math.min(feudal.militaryUnits![unitId], Math.min(comm, remainingLosses));
            feudal.militaryUnits![unitId] -= lossHere;
            remainingLosses -= lossHere;
          }
          feudal.order.armyCount = getTotalMilitaryUnitCount(feudal.militaryUnits);
          const guardGroup = feudal.population.find((g) => g.id === 'guards');
          if (guardGroup) guardGroup.count = Math.max(0, feudal.order.armyCount);

          island.civilization.battlesTotal += 1;
          if (campaign.outcome === 'decisive_victory' || campaign.outcome === 'victory') {
            island.civilization.warsWon += 1;
            island.civilization.treasury.gold += campaign.lootGold;
            island.civilization.treasury.iron += campaign.lootIron;
            island.civilization.treasury.coal += campaign.lootCoal;
            island.civilization.treasury.wood += campaign.lootWood;
            if (targetOutpost && !targetOutpost.ownerIslandId) {
              targetOutpost.ownerIslandId = island.id;
              targetOutpost.ownerIslandName = island.name;
            }
          }

          feudal.generalCampaigns = [campaign, ...(feudal.generalCampaigns ?? [])].slice(0, 12);
          pushLedgerEntry(feudal, {
            day: island.day,
            type: campaign.lootGold > 0 ? 'income' : 'expense',
            category: 'military',
            gold: campaign.lootGold,
            food: 0,
            note: `將領「${general.name}」自主遠征「${targetName}」：${campaign.outcomeSummary}`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: campaign.outcome === 'defeat' ? 'error' : 'success',
            text: campaign.outcomeSummary,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        // System J: Scale Nation Toward >= 1,000,000 Population via Urban Charter & Migration
        case 'expand_urban_charter': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const market = ensureTalentMarket(island);
          island.civilization.feudal = feudal;
          const treasury = island.civilization.treasury;
          const worksPct = computeTalentBonuses(market).worksPct;
          const costMult = getWorksBuildCostMultiplier(feudal, worksPct);

          if (msg.action === 'upgrade_charter') {
            const nextLv = (feudal.urbanCharterLevel ?? 0) + 1;
            if (nextLv > 8) {
              sendToSocket(ws, { type: 'notice', level: 'info', text: '都護府坊市建制已達最高規模 Lv.8' });
              return;
            }
            const cWood = scaleBuildCost(180 * nextLv, costMult);
            const cStone = scaleBuildCost(120 * nextLv, costMult);
            const cGold = scaleBuildCost(1 + Math.floor(nextLv / 2), costMult);
            if (treasury.wood < cWood || treasury.stone < cStone || treasury.gold < cGold) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `擴建都城坊市 Lv.${nextLv} 需 木${cWood} 石${cStone} 金${cGold}`,
              });
              return;
            }
            treasury.wood -= cWood;
            treasury.stone -= cStone;
            treasury.gold -= cGold;
            feudal.urbanCharterLevel = nextLv;
            feudal.urbanSettlerUnits = (feudal.urbanSettlerUnits ?? 0) + 120;
            const popSum = getRealPopulationSummary(island, feudal);
            pushLedgerEntry(feudal, {
              day: island.day,
              type: 'expense',
              category: 'build',
              gold: cGold,
              food: 0,
              note: `開府擴建坊市 Lv.${nextLv}（遷入 120,000 人 · 總人口 ${popSum.realTotalPopulation.toLocaleString()}）`,
            });
            saveIslandsToDisk();
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `🏙️ 坊市開府升至 Lv.${nextLv}！新設街坊容納 +160,000 人、實增 120,000 百姓，全國總人口 ${popSum.realTotalPopulation.toLocaleString()} 人！`,
            });
          } else {
            const popBefore = getRealPopulationSummary(island, feudal);
            const addUnits = 80; // +80,000 people
            if ((popBefore.realCommoners + addUnits * 1000) > popBefore.realHousingCapacity) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `住房容量不足（目前真實上限 ${popBefore.realHousingCapacity.toLocaleString()} 人），請先「擴建都城坊市」或增建民宅！`,
              });
              return;
            }
            const cFood = 240;
            const cGold = 1;
            if (treasury.food < cFood || treasury.gold < cGold) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: `招撫遷民（+80,000人）需 糧${cFood} 金${cGold}` });
              return;
            }
            treasury.food -= cFood;
            treasury.gold -= cGold;
            feudal.urbanSettlerUnits = (feudal.urbanSettlerUnits ?? 0) + addUnits;
            const popAfter = getRealPopulationSummary(island, feudal);
            pushLedgerEntry(feudal, {
              day: island.day,
              type: 'expense',
              category: 'build',
              gold: cGold,
              food: cFood,
              note: `招撫海外僑民入籍 +80,000 人（總人口 ${popAfter.realTotalPopulation.toLocaleString()}）`,
            });
            saveIslandsToDisk();
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `🏘️ 招撫 80,000 百姓落籍安居！全國真實總人口已達 ${popAfter.realTotalPopulation.toLocaleString()} 人！`,
            });
          }
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'suppress_bandits': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const units = Math.max(1, Math.min(feudal.order.armyCount, msg.unitsCommitted ?? 3));
          const costFood = units * 12;
          const costGold = Math.max(1, Math.floor(units / 2));
          const treasury = island.civilization.treasury;
          if (treasury.food < costFood || treasury.gold < costGold) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: `出兵剿匪需糧 ${costFood}、金 ${costGold}` });
            return;
          }
          treasury.food -= costFood;
          treasury.gold -= costGold;
          const bandits = feudal.bandits!;
          const threatDrop = Math.min(bandits.threatLevel, 20 + units * 10);
          bandits.threatLevel = Math.max(5, bandits.threatLevel - threatDrop);
          bandits.banditCount = Math.max(0, Math.round(bandits.threatLevel / 10));
          bandits.lastClearedDay = island.day;
          const lootGold = Math.max(2, Math.round(threatDrop * 0.14));
          treasury.gold += lootGold;
          feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 6);
          // Clear spawned bandit enemies on map
          for (const e of island.enemies) {
            if (e.kind === 'bandit' && e.hp > 0) {
              e.hp = 0;
              e.respawnAt = Date.now() + 90000;
            }
          }
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'income',
            category: 'military',
            gold: lootGold - costGold,
            food: -costFood,
            note: `派兵 ${units} 隊清剿山賊（威脅 -${threatDrop}%，繳獲 +${lootGold} 金）`,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚔️ 剿匪大捷！山賊威脅降至 ${bandits.threatLevel}%，繳獲賊贓 +${lootGold} 金，商路轉安！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'price_office_action': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const po = feudal.priceOffice!;
          const t = island.civilization.treasury;
          if (msg.action === 'establish') {
            po.established = true;
            po.interventionNote = '市舶司・平準署已掛牌運作。';
            sendToSocket(ws, { type: 'notice', level: 'success', text: '⚖️ 市舶司・平準署正式設立！' });
          } else if (msg.action === 'release_grain') {
            const amt = Math.min(po.reserveFood, 600);
            if (amt <= 0) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '平準倉儲糧已空，請先撥糧收儲' });
              return;
            }
            po.reserveFood -= amt;
            t.food += amt;
            const foodMkt = feudal.market.food;
            foodMkt.prevPrice = foodMkt.price;
            foodMkt.price = Number(Math.max(foodMkt.basePrice * 0.45, foodMkt.price * 0.88).toFixed(4));
            for (const g of feudal.population) g.mood = Math.min(100, g.mood + 6);
            po.interventionNote = `第 ${island.day} 天開平準倉放糧 ${amt}，平抑糧價並安撫民心 +6%。`;
            sendToSocket(ws, { type: 'notice', level: 'success', text: `🌾 平準放糧 ${amt} 入市，糧價回穩、民心 +6%！` });
          } else if (msg.action === 'buy_reserve') {
            if (t.gold < 4) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '收儲平準糧石需國庫 4 金' });
              return;
            }
            t.gold -= 4;
            po.reserveFood += 400;
            po.reserveStone += 120;
            t.stone += 120;
            po.interventionNote = `第 ${island.day} 天斥資 4 金收儲平準糧 400、補購石材 120 入庫！`;
            sendToSocket(ws, { type: 'notice', level: 'success', text: '💰 平準署撥 4 金收儲：常平倉糧 +400、國庫石材 +120！' });
          } else if (msg.action === 'crackdown_hoarders') {
            po.crackdownCount += 1;
            const finedGold = 5;
            t.gold += finedGold;
            feudal.order.crimeRate = Math.max(0, feudal.order.crimeRate - 4);
            feudal.market.food.price = Number(Math.max(feudal.market.food.basePrice * 0.45, feudal.market.food.price * 0.92).toFixed(4));
            po.interventionNote = `第 ${island.day} 天嚴打囤積居奇奸商，沒收罰金 +${finedGold} 金，犯罪率 -4%。`;
            sendToSocket(ws, { type: 'notice', level: 'success', text: `⚖️ 嚴打囤積奸商！充公 +${finedGold} 金，物價回落！` });
          } else if (msg.action === 'toggle_tax_relief') {
            feudal.harvest!.taxReliefActive = !feudal.harvest!.taxReliefActive;
            const on = feudal.harvest!.taxReliefActive;
            po.interventionNote = on
              ? `第 ${island.day} 天啟用災年減賦（稅收減半，民心回暖）。`
              : `第 ${island.day} 天恢復常額徵稅。`;
            sendToSocket(ws, {
              type: 'notice',
              level: 'info',
              text: on ? '📜 已頒布災年減免田賦令（稅收 50%、民心 +8/日）' : '📜 已撤銷減賦令，恢復常規徵稅',
            });
          }
          po.lastReportDay = island.day;
          po.lastReport = buildPriceReport(feudal);
          saveIslandsToDisk();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'cabinet_assign': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const cab = feudal.cabinet!;
          if (msg.side === 'left') {
            cab.leftChancellorId = msg.talentId;
            cab.leftDuty = msg.duty;
          } else {
            cab.rightChancellorId = msg.talentId;
            cab.rightDuty = msg.duty;
          }
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `🏛️ 已更新${msg.side === 'left' ? '左相' : '右相'}任命與職責分工！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'cabinet_action': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const cab = feudal.cabinet!;
          if (msg.action === 'generate_brief') {
            cab.currentBrief = buildCabinetBrief(island, feudal);
            sendToSocket(ws, { type: 'notice', level: 'success', text: `📜 內閣已彙呈今日總簡報（由${cab.currentBrief.authorName}擬稿）` });
          } else if (msg.action === 'approve_brief' && cab.currentBrief) {
            const govMems = feudal.government?.memorials ?? [];
            const activeIds = cab.currentBrief.memorialIds.filter((mid) => {
              const mm = govMems.find((m) => m.id === mid);
              return mm && (mm.status === 'pending' || mm.status === 'debated');
            });
            if (activeIds.length === 0) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'info',
                text: '目前沒有尚待御批的奏摺（簡報已保留，請待新奏摺呈入或點選「退回重擬」）。',
              });
              return;
            }
            const goldBefore = island.civilization.treasury.gold;
            const foodBefore = island.civilization.treasury.food;
            let doneCount = 0;
            const failedReasons: string[] = [];
            for (const mid of activeIds) {
              const res = resolveMemorialDecision(island, feudal, market, mid, 'approve');
              if (res.ok) doneCount += 1;
              else if (res.error) failedReasons.push(res.error);
            }
            if (doneCount === 0) {
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `未能核准任何奏摺：${failedReasons[0] ?? '條件不足'}（簡報已保留）`,
              });
              return;
            }
            const dGold = island.civilization.treasury.gold - goldBefore;
            const dFood = island.civilization.treasury.food - foodBefore;
            cab.currentBrief.resolved = true;
            cab.briefHistory = [
              `第${cab.currentBrief.day}天（${cab.currentBrief.authorName}）：御批準行（核准 ${doneCount}/${activeIds.length} 份急奏，金 ${dGold >= 0 ? '+' : ''}${dGold}、糧 ${dFood >= 0 ? '+' : ''}${dFood}）`,
              ...cab.briefHistory,
            ].slice(0, 6);
            cab.currentBrief = null;
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `✅ 已核准 ${doneCount}/${activeIds.length} 份奏摺（金 ${dGold >= 0 ? '+' : ''}${dGold}、糧 ${dFood >= 0 ? '+' : ''}${dFood}）！`,
            });
          } else if (msg.action === 'reject_brief' && cab.currentBrief) {
            cab.currentBrief.resolved = true;
            cab.briefHistory = [`第${cab.currentBrief.day}天（${cab.currentBrief.authorName}）：御筆駁回重擬`, ...cab.briefHistory].slice(0, 6);
            cab.currentBrief = null;
            sendToSocket(ws, { type: 'notice', level: 'info', text: '已駁回內閣簡報，退回重議。' });
          }
          saveIslandsToDisk();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'spy_agency_action': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const spy = feudal.spyAgency!;
          if (msg.action === 'establish') {
            if (island.civilization.treasury.gold < 4) {
              sendToSocket(ws, { type: 'notice', level: 'error', text: '設立密探衙門需 4 金礦' });
              return;
            }
            island.civilization.treasury.gold -= 4;
            spy.established = true;
            if (msg.name && msg.name.trim()) spy.name = msg.name.trim().slice(0, 14);
            spy.directorTalentId = msg.directorTalentId ?? spy.directorTalentId;
            sendToSocket(ws, { type: 'notice', level: 'success', text: `👁️ 已設立「${spy.name}」！可密查百官，但須提防濫權與假情報。` });
          } else if (msg.action === 'set_director') {
            spy.directorTalentId = msg.directorTalentId ?? null;
            sendToSocket(ws, { type: 'notice', level: 'info', text: `👁️ 已調整${spy.name}提督人選。` });
          } else if (msg.action === 'adjust_agents') {
            spy.agentCount = Math.max(1, Math.min(16, spy.agentCount + (msg.delta ?? 1)));
            spy.dailyFundingGold = Math.max(1, Math.ceil(spy.agentCount / 2));
            spy.abuseLevel = Math.max(0, spy.abuseLevel - ((msg.delta ?? 0) < 0 ? 12 : 0));
            sendToSocket(ws, { type: 'notice', level: 'info', text: `👁️ ${spy.name}番子編制調為 ${spy.agentCount} 人（濫權度 ${spy.abuseLevel}%）` });
          } else if (msg.action === 'dissolve') {
            spy.established = false;
            spy.abuseLevel = 0;
            feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 6);
            sendToSocket(ws, { type: 'notice', level: 'success', text: `📜 已裁撤「${spy.name}」，朝野鬆一口氣（治安 +6%）！` });
          }
          saveIslandsToDisk();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'investigate_minister': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const spy = feudal.spyAgency!;
          if (!spy.established) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '請先設立東廠緝事衙門，方可派出密探查案' });
            return;
          }
          if (island.civilization.treasury.gold < 2) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '密探查案需經費 2 金' });
            return;
          }
          const target = market.hired.find((t) => t.id === msg.targetTalentId);
          if (!target) return;
          island.civilization.treasury.gold -= 2;
          const director = spy.directorTalentId ? market.hired.find((t) => t.id === spy.directorTalentId) : undefined;
          const rep = runSpyInvestigation(island.day, spy, director, target);
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'info', text: `🕵️ ${rep.detail}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'talk_to_minister': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const tal = market.hired.find((t) => t.id === msg.targetTalentId);
          if (!tal) return;
          const res = generateMinisterDialogueReply(island.day, tal, msg.intent, msg.promptText, {
            feudal,
            treasury: island.civilization.treasury,
          });
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'info',
            text: `🗣️ ${tal.name}：「${res.reply}」（忠誠 ${res.loyaltyDelta >= 0 ? '+' : ''}${res.loyaltyDelta}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'approve_minister_suggestion': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const tal = market.hired.find((t) => t.id === msg.targetTalentId);
          if (!tal) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到該名朝臣。' });
            return;
          }
          const logIndex = Number.isFinite(msg.logIndex) ? Math.floor(msg.logIndex) : 0;
          const res = executeMinisterDialogueSuggestion(island, feudal, market, tal, logIndex, msg.logId);
          if (!res.ok) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: res.error || '未能準奏施行此建言。' });
            return;
          }
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `✅ ${res.summary}（執行：${res.executedBy} · ${res.timing}）`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'minister_action': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const idx = market.hired.findIndex((t) => t.id === msg.targetTalentId);
          if (idx === -1) return;
          const tal = market.hired[idx];
          ensureMinisterPsychology(tal);
          if (msg.action === 'arrest') {
            if (
              !tal.arrested &&
              (tal.trueAlignment === 'rebellious' || (tal.loyalty ?? 70) < 35) &&
              (tal.privatePower ?? 0) >= 50 &&
              !(feudal.ministerRebellions ?? []).some((r) => r.active && r.leaderId === tal.id)
            ) {
              const mutiny = createFormidableMinisterRebellion(
                island,
                feudal,
                market,
                tal,
                `朝廷下旨拿問時，「${tal.name}」抗旨拔劍，率私兵殺向午門！`
              );
              feudal.ministerRebellions!.unshift(mutiny);
              feudal.ministerRebellions = feudal.ministerRebellions!.slice(0, 8);
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `🔥 抗旨謀反！「${tal.name}」不甘受縛，率部眾攻打皇宮午門（戰力 ${mutiny.rebelPower}${(mutiny.defectorNames?.length ?? 0) > 0 ? `，倒戈：${mutiny.defectorNames!.join('、')}` : ''}）！請即入宮親征平叛！`,
              });
            } else {
              tal.arrested = true;
              tal.loyalty = Math.max(0, (tal.loyalty ?? 60) - 25);
              for (const d of Object.keys(market.directors) as Array<keyof typeof market.directors>) {
                if (market.directors[d] === tal.id) delete market.directors[d];
              }
              sendToSocket(ws, { type: 'notice', level: 'info', text: `⛓️ 已下令逮捕「${tal.name}」羈押候審。` });
            }
          } else if (msg.action === 'pardon') {
            tal.arrested = false;
            tal.suspicionLevel = 0;
            tal.loyalty = Math.min(100, (tal.loyalty ?? 60) + 12);
            sendToSocket(ws, { type: 'notice', level: 'success', text: `📜 已釋放並安撫「${tal.name}」（忠誠 +12）。` });
          } else if (msg.action === 'strip_power') {
            const oldPower = tal.privatePower ?? 20;
            tal.privatePower = Math.max(5, oldPower - 35);
            for (const c of feudal.cities ?? []) {
              if (c.governorTalentId === tal.id) c.governorTalentId = null;
              if (c.militaryGeneralTalentId === tal.id) c.militaryGeneralTalentId = null;
            }
            tal.loyalty = Math.max(0, (tal.loyalty ?? 60) - 12);
            if (
              (tal.trueAlignment === 'rebellious' || (tal.loyalty ?? 70) < 35) &&
              oldPower >= 50 &&
              !(feudal.ministerRebellions ?? []).some((r) => r.active && r.leaderId === tal.id)
            ) {
              tal.privatePower = oldPower;
              const mutiny = createFormidableMinisterRebellion(
                island,
                feudal,
                market,
                tal,
                `朝廷強削兵權激起兵變，「${tal.name}」率舊部直撲午門！`
              );
              feudal.ministerRebellions!.unshift(mutiny);
              feudal.ministerRebellions = feudal.ministerRebellions!.slice(0, 8);
              sendToSocket(ws, {
                type: 'notice',
                level: 'error',
                text: `🔥 削權激變！「${tal.name}」拒繳兵符，舉兵圍攻皇宮（戰力 ${mutiny.rebelPower}${(mutiny.defectorNames?.length ?? 0) > 0 ? `，倒戈：${mutiny.defectorNames!.join('、')}` : ''}）！請即入宮親征平叛！`,
              });
            } else {
              sendToSocket(ws, { type: 'notice', level: 'info', text: `⚖️ 已削奪「${tal.name}」地方兵權與職位！` });
            }
          } else if (msg.action === 'execute') {
            const wasInnocent = tal.trueAlignment === 'loyal';
            market.hired.splice(idx, 1);
            for (const d of Object.keys(market.directors) as Array<keyof typeof market.directors>) {
              if (market.directors[d] === tal.id) delete market.directors[d];
            }
            for (const c of feudal.cities ?? []) {
              if (c.governorTalentId === tal.id) c.governorTalentId = null;
              if (c.militaryGeneralTalentId === tal.id) c.militaryGeneralTalentId = null;
            }
            if (wasInnocent) {
              for (const other of market.hired) other.loyalty = Math.max(0, (other.loyalty ?? 70) - 14);
              feudal.order.publicOrder = Math.max(0, feudal.order.publicOrder - 12);
              sendToSocket(ws, { type: 'notice', level: 'error', text: `⚠️ 錯殺忠臣「${tal.name}」！百官寒心（忠誠 -14）、治安 -12%！` });
            } else {
              feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 6);
              sendToSocket(ws, { type: 'notice', level: 'success', text: `⚔️ 已正法「${tal.name}」，朝堂威嚴大振！` });
            }
          }
          saveIslandsToDisk();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'mobilize_rebellion_suppression': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const reb = (feudal.ministerRebellions ?? []).find((r) => r.id === msg.rebellionId && r.active);
          if (!reb) {
            sendToSocket(ws, { type: 'notice', level: 'error', text: '找不到進行中的真實叛變事件。' });
            return;
          }
          const extra = Math.max(1, Math.min(8, Math.round(msg.extraTroops || 2)));
          const goldCost = extra * 12;
          const foodCost = extra * 45;
          if (island.civilization.treasury.gold < goldCost || island.civilization.treasury.food < foodCost) {
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `國庫軍餉不足！調動 ${extra} 隊勤王精兵需 ${goldCost} 金、${foodCost} 糧。`,
            });
            return;
          }
          island.civilization.treasury.gold -= goldCost;
          island.civilization.treasury.food -= foodCost;
          reb.siegeStatus = 'fighting';
          const loyalGens = market.hired
            .filter((t) => msg.generalIds.includes(t.id) && !t.arrested && t.id !== reb.leaderId)
            .map((t) => t.name);
          pushLedgerEntry(feudal, {
            day: island.day,
            type: 'expense',
            category: 'rebellion',
            gold: goldCost,
            food: foodCost,
            note: `調動勤王援軍 +${extra} 隊平定「${reb.leaderName}」叛變${loyalGens.length ? `（將領：${loyalGens.join('、')}）` : ''}`,
          });
          feudal.consequenceHistory = [
            `D${island.day} 緊急勤王：耗費 ${goldCost} 金 / ${foodCost} 糧，增調 ${extra} 隊精兵馳援皇宮平叛！`,
            ...(feudal.consequenceHistory ?? []),
          ].slice(0, 12);
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'success',
            text: `⚔️ 已耗費 ${goldCost} 金、${foodCost} 糧增調 ${extra} 隊勤王精兵入宮迎戰！`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'resolve_minister_rebellion': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const reb = (feudal.ministerRebellions ?? []).find((r) => r.id === msg.rebellionId && r.active);
          if (!reb) return;

          const lost = Math.max(0, Math.round(msg.defendersLost || 0));
          if (msg.outcome === 'victory') {
            reb.active = false;
            reb.siegeStatus = 'crushed';
            reb.outcome = '平叛大捷';
            reb.resolutionNote = msg.summary;
            const arrestIds = new Set<string>([reb.leaderId, ...(reb.defectorIds ?? [])]);
            for (const tal of market.hired) {
              if (arrestIds.has(tal.id)) {
                tal.arrested = true;
                tal.loyalty = 0;
                tal.privatePower = 5;
                tal.rumorSigns = [];
                for (const d of Object.keys(market.directors) as Array<keyof typeof market.directors>) {
                  if (market.directors[d] === tal.id) delete market.directors[d];
                }
                for (const c of feudal.cities ?? []) {
                  if (c.governorTalentId === tal.id) c.governorTalentId = null;
                  if (c.militaryGeneralTalentId === tal.id) c.militaryGeneralTalentId = null;
                }
              }
            }
            const armyLoss = Math.min(Math.max(0, feudal.order.armyCount - 1), Math.max(1, Math.round(lost * 0.5)));
            feudal.order.armyCount = Math.max(1, feudal.order.armyCount - armyLoss);
            feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 6);
            pushLedgerEntry(feudal, {
              day: island.day,
              type: 'income',
              category: 'rebellion',
              gold: 40,
              food: 0,
              note: `平定「${reb.leaderName}」叛變：抄沒逆產 +40 金，折損軍隊 ${armyLoss}`,
            });
            island.civilization.treasury.gold += 40;
            feudal.consequenceHistory = [
              `D${island.day} 真實平叛大捷：${reb.leaderName} 與叛黨收押，抄沒 +40 金、軍隊損耗 ${armyLoss}。`,
              ...(feudal.consequenceHistory ?? []),
            ].slice(0, 12);
            sendToSocket(ws, {
              type: 'notice',
              level: 'success',
              text: `🎉 真實平叛大捷！「${reb.leaderName}」及叛黨已盡數收押（抄沒 +40 金、折損軍隊 ${armyLoss}），結果已寫入主存檔！`,
            });
          } else {
            reb.siegeStatus = 'palace_fallen';
            reb.resolutionNote = msg.summary;
            const lostGold = Math.min(island.civilization.treasury.gold, Math.max(25, Math.round(island.civilization.treasury.gold * 0.18)));
            const lostFood = Math.min(island.civilization.treasury.food, Math.max(200, Math.round(island.civilization.treasury.food * 0.08)));
            island.civilization.treasury.gold -= lostGold;
            island.civilization.treasury.food -= lostFood;
            const armyLoss = Math.min(Math.max(0, feudal.order.armyCount - 1), Math.max(2, lost));
            feudal.order.armyCount = Math.max(1, feudal.order.armyCount - armyLoss);
            feudal.order.publicOrder = Math.max(0, feudal.order.publicOrder - 14);
            player.hp = Math.max(20, Math.min(player.hp, 25));
            pushLedgerEntry(feudal, {
              day: island.day,
              type: 'expense',
              category: 'rebellion',
              gold: lostGold,
              food: lostFood,
              note: `皇宮失守遭「${reb.leaderName}」劫掠：損金 ${lostGold}、糧 ${lostFood}、兵 ${armyLoss}`,
            });
            feudal.consequenceHistory = [
              `D${island.day} 真實宮變失守：${reb.leaderName} 劫掠金 ${lostGold} / 糧 ${lostFood}，治安 -14%，仍盤踞宮外待再戰！`,
              ...(feudal.consequenceHistory ?? []),
            ].slice(0, 12);
            sendToSocket(ws, {
              type: 'notice',
              level: 'error',
              text: `🔥 真實宮變失守！叛軍劫走金 ${lostGold}、糧 ${lostFood}，軍隊折損 ${armyLoss}！請即整軍增援再戰！`,
            });
          }
          saveIslandsToDisk();
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'inner_court_transfer': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          ensureInnerCourtState(island, feudal);
          const dir = msg.direction === 'inner_to_treasury' ? 'inner_to_treasury' : 'treasury_to_inner';
          const res = applyInnerCourtTransfer(island, feudal, dir, msg.gold, msg.food);
          if (res.ok) {
            saveIslandsToDisk();
          }
          sendToSocket(ws, { type: 'notice', level: res.level, text: res.notice });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'inner_court_staff': {
          if (!player.alive) return;
          const feudal = ensureFeudalState(island);
          const ic = ensureInnerCourtState(island, feudal);
          const role = msg.role;
          if (role !== 'maids' && role !== 'eunuchs' && role !== 'artisans') return;
          const delta = Math.max(-5, Math.min(5, Math.round(msg.delta || 0)));
          if (delta === 0) return;
          const minCount = 4;
          const maxCount = 60;
          const next = Math.max(minCount, Math.min(maxCount, ic.staff[role] + delta));
          const actualDelta = next - ic.staff[role];
          if (actualDelta === 0) return;
          ic.staff[role] = next;
          const label =
            role === 'maids'
              ? INNER_COURT_UNIT_RATES.maid.label
              : role === 'eunuchs'
                ? INNER_COURT_UNIT_RATES.eunuch.label
                : INNER_COURT_UNIT_RATES.artisan.label;
          if (actualDelta < 0) {
            ic.morale = Math.max(15, ic.morale - 2);
          }
          ic.ledger = [
            {
              id: `icl-staff-${island.day}-${Date.now()}`,
              day: island.day,
              type: (actualDelta > 0 ? 'expense' : 'income') as 'expense' | 'income',
              category: 'staff' as const,
              gold: 0,
              food: 0,
              note: `${actualDelta > 0 ? '增補' : '裁減'}${label} ${Math.abs(actualDelta)} 人（現有 ${next} 人）`,
            },
            ...(ic.ledger ?? []),
          ].slice(0, 40);
          saveIslandsToDisk();
          sendToSocket(ws, {
            type: 'notice',
            level: 'info',
            text: `🏯 內務府已${actualDelta > 0 ? '增補' : '裁減'}${label} ${Math.abs(actualDelta)} 人（現有 ${next} 人，將直接影響每日內帑開支）。`,
          });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'resolve_accusation': {
          const feudal = ensureFeudalState(island);
          ensureGovernanceExtensions(island, feudal);
          const market = ensureTalentMarket(island);
          const acc = feudal.accusations?.find((a) => a.id === msg.accusationId);
          if (!acc || acc.resolved) return;
          const target = market.hired.find((t) => t.id === acc.targetId);
          const accuser = market.hired.find((t) => t.id === acc.accuserId);
          if (msg.decision === 'arrest_target' && target) {
            target.arrested = true;
            if (!acc.isTrue) {
              feudal.order.publicOrder = Math.max(0, feudal.order.publicOrder - 8);
              for (const m of market.hired) m.loyalty = Math.max(0, (m.loyalty ?? 70) - 6);
            }
            acc.resultText = acc.isTrue ? `核實貪逆，已逮捕${target.name}` : `誤聽讒言錯捕忠良${target.name}（朝野動盪）`;
          } else if (msg.decision === 'punish_accuser' && accuser) {
            accuser.loyalty = Math.max(0, (accuser.loyalty ?? 70) - 16);
            if (target) target.loyalty = Math.min(100, (target.loyalty ?? 70) + 8);
            acc.resultText = acc.isTrue ? `誤責檢舉人${accuser.name}` : `查明誣告，懲處${accuser.name}！`;
          } else if (msg.decision === 'investigate' && target && feudal.spyAgency?.established) {
            const dir = feudal.spyAgency.directorTalentId ? market.hired.find((t) => t.id === feudal.spyAgency!.directorTalentId) : undefined;
            const rep = runSpyInvestigation(island.day, feudal.spyAgency, dir, target);
            acc.resultText = `交由密探複查：${rep.reportedFinding}`;
            acc.resolved = true;
            saveIslandsToDisk();
            sendToSocket(ws, { type: 'notice', level: 'info', text: `🕵️ ${rep.detail}` });
            broadcastToIsland(island.id, { type: 'state:sync', island });
            break;
          } else {
            acc.resultText = '留中不發，暫予擱置。';
          }
          acc.resolved = true;
          saveIslandsToDisk();
          sendToSocket(ws, { type: 'notice', level: 'success', text: `⚖️ 彈劾處置：${acc.resultText}` });
          broadcastToIsland(island.id, { type: 'state:sync', island });
          break;
        }

        case 'assign_city_leader': {
          const feudal = ensureFeudalState(island);
          const city = (feudal.cities ?? []).find((c) => c.id === msg.cityId);
          if (!city) return;
          if (msg.role === 'governor') city.governorTalentId = msg.talentId;
          else city.militaryGeneralTalentId = msg.talentId;
          city.governorLastAction = `第 ${island.day} 天重新任命${msg.role === 'governor' ? '知府' : '守將'}`;
          saveIslandsToDisk();
          const warnDual = city.governorTalentId && city.governorTalentId === city.militaryGeneralTalentId
            ? '（⚠️ 一人兼握軍政大權，私兵勢力將加速膨脹！）'
            : '';
          sendToSocket(ws, {
            type: 'notice',
            level: warnDual ? 'info' : 'success',
            text: `🏙️ 已指派「${city.name}」${msg.role === 'governor' ? '地方知府' : '駐軍統帥'}${warnDual}`,
          });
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
      islandPausedPlayers.get(meta.islandId)?.delete(meta.playerId);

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
      const pausedSet = islandPausedPlayers.get(island.id);
      if (pausedSet && connectedPlayers.every((p) => pausedSet.has(p.id))) continue;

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

        // Daily Talent Market refresh + unified Feudal Settlement (tax + payroll + population + order + market prices)
        const market = ensureTalentMarket(island);
        island.civilization.talentMarket = market;
        if (market.lastRefreshDay < island.day) {
          market.lastRefreshDay = island.day;
          const hiredNames = new Set(market.hired.map((h) => h.name.trim()));
          market.candidates = generateTalentCandidates(island.day, market.refreshCount, island.civilization.era, 8).filter(
            (c) => !hiredNames.has(c.name.trim())
          );
        }
        const feudal = ensureFeudalState(island);
        island.civilization.feudal = feudal;
        if (feudal.lastSettlementDay < island.day) {
          const settlement = runFeudalDailySettlement(island, feudal, market);
          const msgLevel = settlement.warnings.length > 0 ? 'error' : 'info';
          const warnTail = settlement.warnings.length > 0 ? ` ｜ ${settlement.warnings[0]}` : '';
          broadcastToIsland(island.id, {
            type: 'notice',
            level: msgLevel,
            text: `📜 第 ${island.day} 天稅薪結算：收稅 +${settlement.taxGold}金/+${settlement.taxFood}糧 · 發薪 -${settlement.salaryGoldPaid}金/-${settlement.salaryFoodPaid}糧${warnTail}`,
          });
        }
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

      const talentBonuses = computeTalentBonuses(island.civilization.talentMarket);
      const feudalTickState = island.civilization.feudal;
      const tickTechBonuses = getTechBonuses(feudalTickState?.techLevels);
      const tickCustomBonuses = computeCustomDeptBonuses(feudalTickState?.customDepartments ?? []);
      const stackedBonuses = {
        ...talentBonuses,
        agriculturePct: talentBonuses.agriculturePct + tickTechBonuses.farmingPct + tickCustomBonuses.farmingPct,
        miningPct: talentBonuses.miningPct + tickTechBonuses.miningPct + tickCustomBonuses.miningPct,
        buildingPct: talentBonuses.buildingPct + tickTechBonuses.buildDiscountPct + tickCustomBonuses.buildDiscountPct,
      };

      // Slave automation harvest & log cycle ONLY runs before feudal era (abolished in feudal/industrial/modern!)
      if (tickCounter % 10 === 0 && island.civilization.slaves > 0 && !isSlaveryAbolishedEra(island.civilization.era)) {
        const rawEff = computeSlaveEfficiency(
          island.civilization.slaves,
          island.civilization.activeSlaveTask,
          island.environment.season,
          Boolean(island.civilization.officerId),
          island.civilization.seniorOverseers,
          island.civilization.aiFocusResource ?? 'all',
          stackedBonuses
        );
        // In feudal era, align the 10s slave loop with real daily agriculture/harvest disasters,
        // stop the runaway +355 food/+66 iron firehose, and ensure active stone quarrying + modest gold tolls!
        const isFeudalEra = island.civilization.era === 'feudal';
        const harvestMult = isFeudalEra ? (island.civilization.feudal?.harvest?.yieldMult ?? 1.0) : 1.0;
        const eff = isFeudalEra
          ? {
              ...rawEff,
              foodPerCycle: rawEff.foodPerCycle > 0 ? Math.max(0, Math.round(Math.min(2, rawEff.foodPerCycle * 0.008) * harvestMult)) : 0,
              woodPerCycle: Math.max(1, Math.round(rawEff.woodPerCycle * 0.3)),
              stonePerCycle: Math.max(10, Math.round(Math.max(rawEff.stonePerCycle, island.civilization.slaves * 0.22) * 0.9)),
              ironPerCycle: rawEff.ironPerCycle > 0 ? Math.max(1, Math.round(Math.min(6, rawEff.ironPerCycle * 0.08))) : 0,
              waterPerCycle: rawEff.waterPerCycle > 0 ? Math.max(2, Math.round(rawEff.waterPerCycle * 0.15)) : 0,
            }
          : rawEff;
        const logEntry = buildSlaveLogEntry(island, eff, { timestamp: now });
        island.civilization.slaveLogs = [...(island.civilization.slaveLogs ?? []).slice(-29), logEntry];

        if (logEntry.status !== 'stall') {
          island.civilization.treasury.wood += eff.woodPerCycle;
          island.civilization.treasury.stone += eff.stonePerCycle;
          island.civilization.treasury.food += eff.foodPerCycle;
          island.civilization.treasury.water += eff.waterPerCycle;
          island.civilization.treasury.iron += eff.ironPerCycle;
          // Modest feudal quarry/market toll gold trickle (1 gold per 30s when >= 10 slaves, +8 gold/day)
          const cycleGold = isFeudalEra && tickCounter % 30 === 0 && island.civilization.slaves >= 10 ? 1 : 0;
          if (cycleGold > 0) island.civilization.treasury.gold += cycleGold;
          if (!island.civilization.slaveLifetimeTotals) {
            const seedTotals = (island.civilization.slaveLogs ?? []).slice(0, -1).reduce(
              (acc, entry) => ({
                wood: acc.wood + (entry.gains?.wood ?? 0),
                stone: acc.stone + (entry.gains?.stone ?? 0),
                food: acc.food + (entry.gains?.food ?? 0),
                water: acc.water + (entry.gains?.water ?? 0),
                iron: acc.iron + (entry.gains?.iron ?? 0),
                gold: acc.gold,
              }),
              { wood: 0, stone: 0, food: 0, water: 0, iron: 0, gold: 0 }
            );
            island.civilization.slaveLifetimeTotals = seedTotals;
          }
          island.civilization.slaveLifetimeTotals.wood += eff.woodPerCycle;
          island.civilization.slaveLifetimeTotals.stone += eff.stonePerCycle;
          island.civilization.slaveLifetimeTotals.food += eff.foodPerCycle;
          island.civilization.slaveLifetimeTotals.water += eff.waterPerCycle;
          island.civilization.slaveLifetimeTotals.iron += eff.ironPerCycle;
          island.civilization.slaveLifetimeTotals.gold += cycleGold;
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

          // Silently fold slave harvest totals into dailySlaveDigest (no noisy per-10s popups!)
          // Only notify the Emperor in the daily settlement summary or on genuine anomalies.
          const feudalForDigest = isFeudalEra ? ensureFeudalState(island) : null;
          if (feudalForDigest) {
            if (!feudalForDigest.dailySlaveDigest || feudalForDigest.dailySlaveDigest.day !== island.day) {
              feudalForDigest.dailySlaveDigest = {
                day: island.day,
                cycles: 0,
                wood: 0,
                stone: 0,
                food: 0,
                water: 0,
                iron: 0,
                gold: 0,
              };
            }
            const dig = feudalForDigest.dailySlaveDigest;
            dig.cycles += 1;
            dig.wood += eff.woodPerCycle;
            dig.stone += eff.stonePerCycle;
            dig.food += eff.foodPerCycle;
            dig.water += eff.waterPerCycle;
            dig.iron += eff.ironPerCycle;
            dig.gold += cycleGold;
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

      // Real Talent Department Director Auto-Effects (stack cleanly alongside slaves/officer/overseers)
      if (tickCounter % 10 === 0 && talentBonuses.activeCount > 0) {
        const market = ensureTalentMarket(island);
        island.civilization.talentMarket = market;
        const autoParts: string[] = [];

        const isFeudalDir = island.civilization.era === 'feudal';
        const dirHarvestMult = isFeudalDir ? (island.civilization.feudal?.harvest?.yieldMult ?? 1.0) : 1.0;
        if (talentBonuses.agriculturePct > 0) {
          const autoFood = isFeudalDir
            ? Math.max(0, Math.round(Math.min(2, talentBonuses.agriculturePct * 0.025) * dirHarvestMult))
            : Math.max(2, Math.round(talentBonuses.agriculturePct * 0.16));
          if (autoFood > 0) {
            island.civilization.treasury.food += autoFood;
            autoParts.push(`農業自動收成 糧+${autoFood}`);
          }
        }
        if (talentBonuses.miningPct > 0) {
          const autoStone = Math.max(4, Math.round(talentBonuses.miningPct * 0.28));
          const autoIron = Math.max(1, Math.round(talentBonuses.miningPct * 0.03));
          island.civilization.treasury.stone += autoStone;
          island.civilization.treasury.iron += autoIron;
          const autoGold = talentBonuses.miningPct >= 25 ? 1 : 0;
          if (autoGold > 0) island.civilization.treasury.gold += autoGold;
          autoParts.push(`採礦入庫 石+${autoStone} 鐵+${autoIron}${autoGold > 0 ? ` 金+${autoGold}` : ''}`);
        }
        if (talentBonuses.buildingPct > 0) {
          const repairAmt = Math.max(2, Math.round(talentBonuses.buildingPct * 0.15));
          const fuelAmt = Math.max(4, Math.round(talentBonuses.buildingPct * 0.3));
          if (island.structures.shelterLevel < 3) {
            island.structures.shelterProgress += repairAmt;
            if (island.structures.shelterProgress >= 100) {
              island.structures.shelterLevel += 1;
              island.structures.shelterProgress = 0;
            }
          }
          island.structures.campfireFuel = Math.min(200, island.structures.campfireFuel + fuelAmt);
          if (island.structures.campfireFuel > 0) island.structures.campfireLit = true;
          autoParts.push(`建造自動修繕+${repairAmt}%/火+${fuelAmt}s`);
        }
        if (talentBonuses.fisheryPct > 0) {
          const fishFood = Math.max(2, Math.round(talentBonuses.fisheryPct * 0.12));
          const fishWater = Math.max(2, Math.round(talentBonuses.fisheryPct * 0.14));
          island.civilization.treasury.food += fishFood;
          island.civilization.treasury.water += fishWater;
          autoParts.push(`漁業自動漁獲 食+${fishFood} 水+${fishWater}`);
        }
        if (talentBonuses.sciencePct > 0) {
          const eraBoost = Math.max(2, Math.round(talentBonuses.sciencePct * 0.15));
          const kpBoost = Math.max(1, Math.round(talentBonuses.sciencePct / 20));
          island.civilization.eraProgress += eraBoost;
          island.civilization.knowledgePoints += kpBoost;
          autoParts.push(`科學研究+${eraBoost}/知識+${kpBoost}`);
        }

        // 30-second slower auto-cycles: cooking & trade
        if (tickCounter % 30 === 0) {
          if (talentBonuses.cookingPct > 0 && island.civilization.treasury.food >= 2) {
            const meals = Math.min(
              talentBonuses.cookingPct >= 40 ? 2 : 1,
              Math.floor(island.civilization.treasury.food / 2)
            );
            island.civilization.treasury.food -= meals * 2;
            const aliveTargets = connectedPlayers.filter((p) => p.alive);
            for (const p of aliveTargets) {
              p.inventory.cookedFood += meals;
            }
            if (aliveTargets.length > 0 && meals > 0) {
              autoParts.push(`烹飪自動出餐 料理+${meals}`);
            }
          }
          if (talentBonuses.tradePct > 0) {
            const t = island.civilization.treasury;
            if (t.iron >= 200) {
              const goldGain = Math.max(2, Math.round(talentBonuses.tradePct / 20));
              t.iron -= 80;
              t.gold += goldGain;
              autoParts.push(`貿易售鐵換金 金+${goldGain}`);
            } else if (t.wood >= 180) {
              const goldGain = Math.max(2, Math.round(talentBonuses.tradePct / 25));
              t.wood -= 80;
              t.gold += goldGain;
              autoParts.push(`貿易售木換金 金+${goldGain}`);
            } else if (t.food >= 200) {
              t.food -= 60;
              t.gold += 1;
              autoParts.push('貿易餘糧換金+1');
            }
          }
        }

        if (autoParts.length > 0) {
          market.lastAutoLog = `第 ${island.day} 天：${autoParts.join(' · ')}`;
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

      // Spawn roaming Mountain Bandits outside city walls during feudal nights
      if (island.civilization.era === 'feudal' && phase === 'night') {
        const liveBandits = island.enemies.filter((e) => e.kind === 'bandit' && e.hp > 0).length;
        if (liveBandits < 2 && tickCounter % 15 === 0) {
          const ang = (tickCounter * 1.7) % (Math.PI * 2);
          const bx = Math.round(island.structures.campfireX + Math.cos(ang) * 620);
          const by = Math.round(island.structures.campfireY + Math.sin(ang) * 480);
          island.enemies.push({
            id: `bandit-${Date.now()}-${liveBandits}`,
            kind: 'bandit',
            x: bx,
            y: by,
            homeX: bx,
            homeY: by,
            hp: 45,
            maxHp: 45,
            respawnAt: 0,
            lastHitAt: 0,
          });
        }
      }

      // Emperor Royal Guard Active Escort Combat: intercepts & attacks nearby enemies!
      if (island.civilization.era === 'feudal') {
        const guardCount = computeRoyalGuardEscortCount(island);
        const trainingLv = island.civilization.feudal?.unitTrainingLevel ?? 0;
        const guardDmg = guardCount * (6 + trainingLv * 2);
        for (const p of connectedPlayers) {
          if (!p.alive || p.role === 'baby') continue;
          const threat = island.enemies.find((e) => e.hp > 0 && distanceBetween(p.x, p.y, e.x, e.y) <= 165);
          if (threat && tickCounter % 2 === 0) {
            threat.hp = Math.max(0, threat.hp - guardDmg);
            threat.lastHitAt = now;
            if (threat.hp === 0) {
              threat.respawnAt = now + 60000;
              island.civilization.treasury.gold += 2;
              sendToSocket(playerSockets.get(p.id), {
                type: 'notice',
                level: 'success',
                text: `🛡️ 禁軍護衛（${guardCount}名）主動截殺「${threat.kind === 'bandit' ? '山賊' : '敵軍'}」！國庫 +2 金`,
              });
            }
          }
        }
      }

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
          // City Night Safety: enemies do NOT ambush players safely inside city walls (unless public order < 35)!
          if (island.civilization.era === 'feudal' && isInsideSafeCityZone(island, p.x, p.y)) {
            continue;
          }
          const d = distanceBetween(enemy.x, enemy.y, p.x, p.y);
          if (d < bestDist) {
            bestDist = d;
            target = p;
          }
        }

        const aggroRadius =
          enemy.kind === 'bandit'
            ? phase === 'night'
              ? 340
              : 140
            : enemy.kind === 'spider'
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
            const baseDmg =
              enemy.kind === 'bandit'
                ? 12
                : enemy.kind === 'tentacle'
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
            // Royal guards absorb 40% incoming damage in feudal era!
            const dmg = island.civilization.era === 'feudal' ? Math.max(2, Math.round(baseDmg * 0.6)) : baseDmg;
            target.hp = Math.max(0, target.hp - dmg);
            target.sanity = Math.max(
              0,
              target.sanity - (enemy.kind === 'tentacle' || enemy.kind === 'spider' ? 3 : 1)
            );
            if (target.hp === 0) target.alive = false;
            const hitText =
              enemy.kind === 'bandit'
                ? `🗡️ 山賊夜襲郊外！(-${dmg} 生命，禁軍護衛已擋下部分傷害！)`
                : enemy.kind === 'spider'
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

        const safeInFeudalCity = island.civilization.era === 'feudal' && isInsideSafeCityZone(island, p.x, p.y);
        const prevDark = p.inDarknessSeconds;
        const prevHp = p.hp;
        const updated = applySurvivalDecay(
          p,
          1,
          phase,
          nearCamp || safeInFeudalCity,
          nearShelter || safeInFeudalCity,
          nearSpouse,
          island.environment.season,
          getBiomeAt(p.x, p.y)
        );
        if (safeInFeudalCity) {
          updated.inDarknessSeconds = 0;
          // Inside a safe feudal capital with stocked granary & wells, the Emperor is supplied and won't starve idle
          if (island.civilization.treasury.food > 0 && updated.hunger < 25) updated.hunger = 25;
          if (island.civilization.treasury.water > 0 && updated.thirst < 25) updated.thirst = 25;
        }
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
      server: { middlewareMode: true, allowedHosts: true, hmr: false },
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
