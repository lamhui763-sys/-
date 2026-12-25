import { fbm2 } from './noise';
import type {
  BiomeId,
  CivilizationState,
  CivilizationTreasury,
  CraftAction,
  Enemy,
  EraId,
  Gender,
  HistoryLogEntry,
  Inventory,
  IslandState,
  IslandStructures,
  OutpostIsland,
  Player,
  PlayerRole,
  PlayerSkills,
  ProfessionId,
  ResourceKind,
  ResourceNode,
  SeasonId,
  ShipTier,
  SkillId,
  SlaveFocusResource,
  SlaveLogEntry,
  SlaveLogGains,
  SlaveLogStatus,
  SlaveWorkflowId,
} from './types';
import { computeTalentBonuses, createInitialTalentMarket } from './talent';
import { createInitialFeudalState, ensureFeudalState } from './feudal';
import {
  clampOutsideMountains,
  computeCustomDeptBonuses,
  computeMilitarySummary,
  getTechBonuses,
} from './systems';

// Perlin-sculpted 12800x9200 Age-of-Empires-scale world: central capital island + 3 frontier continents + 3 maritime outposts
export const WORLD_WIDTH = 12800;
export const WORLD_HEIGHT = 9200;
export const ISLAND_CENTER_X = 3800;
export const ISLAND_CENTER_Y = 2800;
export const ISLAND_RADIUS_X = 2420;
export const ISLAND_RADIUS_Y = 1760;

export interface FrontierRegion {
  id: 'east_plain' | 'south_ridge' | 'southeast_isle';
  name: string;
  biome: BiomeId;
  x: number;
  y: number;
  rx: number;
  ry: number;
  description: string;
}

export const FRONTIER_REGIONS: ReadonlyArray<FrontierRegion> = [
  {
    id: 'east_plain',
    name: '青州肥沃平原',
    biome: 'meadow',
    x: 8400,
    y: 2800,
    rx: 1650,
    ry: 1220,
    description: '一望無際的東方大平原，土地肥沃、水源豐沛，最適合設立農牧大城。',
  },
  {
    id: 'south_ridge',
    name: '南嶺赤岩高地',
    biome: 'rocky',
    x: 3800,
    y: 6750,
    rx: 1850,
    ry: 1250,
    description: '鐵礦、煤層與石脈交織的南方險要高地，易守難攻的軍事要塞選址。',
  },
  {
    id: 'southeast_isle',
    name: '瀛洲黃金大洲',
    biome: 'forest',
    x: 9800,
    y: 6700,
    rx: 1950,
    ry: 1380,
    description: '林木繁茂且臨近深水良港的東南大陸，兼具農耕、造船與商貿潛力。',
  },
];

export const LAND_BRIDGES: ReadonlyArray<{
  id: string;
  name: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}> = [
  { id: 'bridge_east', name: '青州青石長堤', xMin: 5850, xMax: 7050, yMin: 2660, yMax: 2940 },
  { id: 'bridge_south', name: '南嶺關石橋', xMin: 2650, xMax: 2950, yMin: 4150, yMax: 5850 },
  { id: 'bridge_southeast', name: '瀛洲通途大道', xMin: 8750, xMax: 9100, yMin: 3750, yMax: 5650 },
];

export interface CityTemplate {
  id: string;
  name: string;
  regionLabel: string;
  x: number;
  y: number;
  specialty: string;
  costWood: number;
  costStone: number;
  costIron: number;
  costGold: number;
  basePop: number;
  baseFoodOutput: number;
  baseTaxGold: number;
}

export const CITY_TEMPLATES: ReadonlyArray<CityTemplate> = [
  {
    id: 'city_qingzhou',
    name: '青州平原城',
    regionLabel: '東方青州平原',
    x: 8300,
    y: 2780,
    specialty: '肥沃農牧糧倉城 · 每日大量產糧並收稅',
    costWood: 360,
    costStone: 200,
    costIron: 80,
    costGold: 3,
    basePop: 14,
    baseFoodOutput: 46,
    baseTaxGold: 2,
  },
  {
    id: 'city_nanling',
    name: '南嶺鎮遠城',
    regionLabel: '南方赤岩高地',
    x: 3800,
    y: 6620,
    specialty: '重防礦業要衝城 · 高防禦加成與鐵稅收益',
    costWood: 320,
    costStone: 320,
    costIron: 160,
    costGold: 4,
    basePop: 12,
    baseFoodOutput: 22,
    baseTaxGold: 3,
  },
  {
    id: 'city_yingzhou',
    name: '瀛洲貿易港城',
    regionLabel: '東南黃金大洲',
    x: 9780,
    y: 6600,
    specialty: '海陸通商大邑 · 高額商稅與商路人口',
    costWood: 420,
    costStone: 260,
    costIron: 140,
    costGold: 5,
    basePop: 16,
    baseFoodOutput: 30,
    baseTaxGold: 4,
  },
  {
    id: 'city_xijing',
    name: '西境綠洲鎮',
    regionLabel: '王島西方沃野',
    x: 2150,
    y: 2860,
    specialty: '近郊衛星農鎮 · 成本低且快速增加人口上限',
    costWood: 240,
    costStone: 140,
    costIron: 40,
    costGold: 2,
    basePop: 10,
    baseFoodOutput: 32,
    baseTaxGold: 1,
  },
];

export const EAST_LAGOON = {
  x: ISLAND_CENTER_X + 520,
  y: ISLAND_CENTER_Y - 170,
  rx: 175,
  ry: 120,
} as const;

export const WEST_OASIS = {
  x: ISLAND_CENTER_X - 680,
  y: ISLAND_CENTER_Y + 250,
  rx: 150,
  ry: 102,
} as const;

export const OUTPOST_TEMPLATES: ReadonlyArray<OutpostIsland> = [
  {
    id: 'outpost-frost',
    name: '極北冰晶無人島',
    biome: 'snow',
    x: 1080,
    y: 900,
    rx: 640,
    ry: 450,
    guardStrength: 95,
    ownerIslandId: null,
    ownerIslandName: null,
    tributeKind: 'iron',
    tributeAmount: 2,
    claimedAt: 0,
    loyalty: 85,
    taxRate: 1.0,
    isIndependent: false,
  },
  {
    id: 'outpost-coal',
    name: '東北黑岩煤島',
    biome: 'marsh',
    x: 6520,
    y: 920,
    rx: 620,
    ry: 430,
    guardStrength: 110,
    ownerIslandId: null,
    ownerIslandName: null,
    tributeKind: 'coal',
    tributeAmount: 2,
    claimedAt: 0,
    loyalty: 85,
    taxRate: 1.0,
    isIndependent: false,
  },
  {
    id: 'outpost-desert',
    name: '東南黃金沙洲島',
    biome: 'desert',
    x: 6520,
    y: 4680,
    rx: 660,
    ry: 460,
    guardStrength: 120,
    ownerIslandId: null,
    ownerIslandName: null,
    tributeKind: 'gold',
    tributeAmount: 2,
    claimedAt: 0,
    loyalty: 85,
    taxRate: 1.0,
    isIndependent: false,
  },
];

export const MIN_POPULATION_FOR_BABY = 10; // must be strictly > 10
export const MAX_ADULT_POPULATION = 30; // <= 30 allows adults & births; > 30 forces baby join

export const BABY_MATERIAL_REQUIREMENTS = {
  shelterLevel: 1,
  campfireLit: true,
  wood: 20,
  food: 15,
  water: 15,
} as const;

export const BUILD_COSTS: Record<CraftAction, Partial<Inventory>> = {
  axe: { twigs: 2, flint: 2 },
  pickaxe: { twigs: 2, flint: 2 },
  spear: { twigs: 2, grass: 2, flint: 1 },
  golden_gear: { twigs: 3, gold: 3, flint: 2 },
  torch: { grass: 2, twigs: 2 },
  campfire: { wood: 3, grass: 2 },
  fire_pit: { wood: 2, stone: 6 },
  crock_pot: { stone: 5, wood: 3, twigs: 3 },
  cook_meal: { food: 2 },
  feast_meal: { food: 3, flowers: 2 },
  healing_salve: { flowers: 3, stone: 1 },
  science_machine: { wood: 4, stone: 4, gold: 1 },
  lighthouse: { wood: 8, stone: 8, gold: 3 },
  shipyard: { wood: 12, stone: 6, iron: 4 },
  garland: { flowers: 6 },
  shelter: { wood: 10, stone: 4 },
  water_collector: { wood: 6, stone: 3 },
  fish_trap: { twigs: 4, grass: 3 },
  slave_camp: { wood: 8, stone: 6 },
};

// XP thresholds for Level 1->2 (40), 2->3 (90), 3->4 (160), 4->5 (250)
export const SKILL_XP_THRESHOLDS = [0, 40, 90, 160, 250] as const;
export const MAX_SKILL_LEVEL = 5;

export interface SkillMeta {
  id: SkillId;
  name: string;
  subtitle: string;
  perks: string[];
}

export const SKILL_DEFINITIONS: Record<SkillId, SkillMeta> = {
  foraging: {
    id: 'foraging',
    name: '採集與伐木',
    subtitle: '砍樹、採花、割草、捕魚提升',
    perks: [
      'Lv.1：基礎手採與石斧伐木',
      'Lv.2：採集收穫 +1 · 解鎖【海岸漁網】',
      'Lv.3：解鎖【鮮花花環】· 採摘回復額外體力',
      'Lv.4：森野專精 · 伐木與漿果雙倍產量',
      'Lv.5：自然宗師 · 所有採集額外獲得稀有材料',
    ],
  },
  mining: {
    id: 'mining',
    name: '採礦與鍛造',
    subtitle: '鑿礦、鍛造工具與戰鬥提升',
    perks: [
      'Lv.1：鍛造燧石斧與鶴嘴鎬',
      'Lv.2：解鎖【戰鬥長矛】與【石頭火坑】',
      'Lv.3：解鎖【黃金工具戰矛】(50傷害/鑿礦+2)',
      'Lv.4：礦脈感應 · 每次鑿礦必得金礦與燧石',
      'Lv.5：鍛造宗師 · 暴擊傷害提升至 65 點',
    ],
  },
  crafting: {
    id: 'crafting',
    name: '建築與科學',
    subtitle: '建屋、生火與合作施工提升',
    perks: [
      'Lv.1：製作火把、營火與木屋 Lv.1',
      'Lv.2：解鎖【集水器】· 修築效率 +25%',
      'Lv.3：解鎖【科學機器】· 加速升級高級木屋',
      'Lv.4：解鎖【部落燈塔】(全區夜間照明+理智光環)',
      'Lv.5：工匠宗師 · 建造消耗減免與雙倍耐久',
    ],
  },
  cooking: {
    id: 'cooking',
    name: '烹飪與醫療',
    subtitle: '煮食、照料 BB 與分享食物提升',
    perks: [
      'Lv.1：火堆簡易烤食 (+22 飽食)',
      'Lv.2：解鎖【烹飪鍋】· 料理產量翻倍',
      'Lv.3：解鎖【部落盛宴】(100%飽食並回復隊友生命理智)',
      'Lv.4：解鎖【草藥膏】(立即回復 45 生命與 25 理智)',
      'Lv.5：神農主廚 · 每次烹飪額外產出 1 份料理',
    ],
  },
};

export interface SkillRequirement {
  skill: SkillId;
  level: number;
}

export const CRAFT_SKILL_REQUIREMENTS: Partial<Record<CraftAction, SkillRequirement>> = {
  fish_trap: { skill: 'foraging', level: 2 },
  garland: { skill: 'foraging', level: 3 },
  spear: { skill: 'mining', level: 2 },
  fire_pit: { skill: 'mining', level: 2 },
  golden_gear: { skill: 'mining', level: 3 },
  water_collector: { skill: 'crafting', level: 2 },
  science_machine: { skill: 'crafting', level: 3 },
  lighthouse: { skill: 'crafting', level: 4 },
  shipyard: { skill: 'crafting', level: 2 },
  crock_pot: { skill: 'cooking', level: 2 },
  feast_meal: { skill: 'cooking', level: 3 },
  healing_salve: { skill: 'cooking', level: 4 },
};

export type CraftGuideCategory = 'camp' | 'fire' | 'tools' | 'survival';

export interface CraftItemGuide {
  id: CraftAction;
  category: CraftGuideCategory;
  name: string;
  costLabel: string;
  unlockLabel: string;
  summary: string;
}

export const CRAFT_ITEM_GUIDES: Record<CraftAction, CraftItemGuide> = {
  shelter: {
    id: 'shelter',
    category: 'camp',
    name: '木屋 (Lv.1~3)',
    costLabel: '10木 4石',
    unlockLabel: '建築 Lv.1',
    summary: '提供部落遮蔽所，靠近可避開黑夜查理、回復體力與休養回血，且是夫妻開啟「迎新搖籃（生寶寶）」的必備條件。',
  },
  water_collector: {
    id: 'water_collector',
    category: 'camp',
    name: '集水器 (Lv.1~3)',
    costLabel: '6木 3石',
    unlockLabel: '建築 Lv.2',
    summary: '建好後每 20 秒自動為島上所有存活成員補充淡水（每次補 Lv 等級份，豐沛雨季額外 +1），免跑湖邊也能穩定供水。',
  },
  fish_trap: {
    id: 'fish_trap',
    category: 'camp',
    name: '海岸漁網 (Lv.1~3)',
    costLabel: '4枝 3草',
    unlockLabel: '採集 Lv.2',
    summary: '自動捕撈海魚，每 20 秒為島上所有存活成員補充生食材（每次補 Lv 等級份，豐沛雨季額外 +1），穩定累積食物儲備。',
  },
  science_machine: {
    id: 'science_machine',
    category: 'camp',
    name: '科學機器',
    costLabel: '4木 4石 1金',
    unlockLabel: '建築 Lv.3',
    summary: '解鎖營地高階工程科技：建造或升級「木屋」的施工進度直接翻倍（每次 +100% 直接升級），並加速獲得建築經驗。',
  },
  lighthouse: {
    id: 'lighthouse',
    category: 'camp',
    name: '部落燈塔',
    costLabel: '8木 8石 3金',
    unlockLabel: '建築 Lv.4',
    summary: '營火永遠不再熄滅且免補燃料，並將夜間安全照明與理智保護光環擴大至半徑 460 範圍，全面防範查理與暗影。',
  },
  shipyard: {
    id: 'shipyard',
    category: 'camp',
    name: '海岸造船塢 (Lv.1~3)',
    costLabel: '12木 6石 4鐵',
    unlockLabel: '建築 Lv.2',
    summary: '建於海灣的造船工坊，推進封建／工業／現代航海科技！可在此建造木帆船、蒸汽鐵甲艦與驅逐艦，出海登陸無人島或發起海戰攻島。',
  },
  slave_camp: {
    id: 'slave_camp',
    category: 'camp',
    name: '奴隸所 (每島限建 1 座)',
    costLabel: '8木 6石',
    unlockLabel: '初始解鎖',
    summary: '每座島嶼限建 1 座的勞動力調度營區！建成後可買入奴隸、設定自動化採集／修補／儲物工作流，並啟用「奴隸督導官」AI 戰略提示與新玩家官員任命。',
  },
  torch: {
    id: 'torch',
    category: 'fire',
    name: '火把',
    costLabel: '2草 2枝',
    unlockLabel: '初始解鎖',
    summary: '夜間外出探索或戰鬥時的隨身移動光源，可防止離開營火時遭「查理」偷襲（燃料約 110 秒，僅於黃昏與黑夜消耗）。',
  },
  campfire: {
    id: 'campfire',
    category: 'fire',
    name: '臨時營火',
    costLabel: '3木 2草',
    unlockLabel: '初始解鎖',
    summary: '提供夜間營地照明並嚇阻暗影蜘蛛，靠近可持續回復體力與理智，且是使用「烹煮料理」的必備火源（燃料隨時間消耗）。',
  },
  fire_pit: {
    id: 'fire_pit',
    category: 'fire',
    name: '石頭火坑',
    costLabel: '2木 6石',
    unlockLabel: '採礦 Lv.2',
    summary: '永久升級版營火結構：燃料消耗速度減半以上（極度耐燒），提供穩定火源照明與料理烹調。',
  },
  crock_pot: {
    id: 'crock_pot',
    category: 'fire',
    name: '烹飪鍋',
    costLabel: '5石 3木 3枝',
    unlockLabel: '烹飪 Lv.2',
    summary: '設置於營地後，每次進行「烹煮料理」的成品產量直接翻倍（+烹飪宗師額外獎勵）。',
  },
  cook_meal: {
    id: 'cook_meal',
    category: 'fire',
    name: '烹煮料理',
    costLabel: '2生食材',
    unlockLabel: '需營火或烹飪鍋',
    summary: '把生食材煮成高營養熟食料理，按 [8] 食用可大幅回復 48 飽食、15 生命與 12 理智。',
  },
  feast_meal: {
    id: 'feast_meal',
    category: 'fire',
    name: '部落盛宴',
    costLabel: '3生食 2花',
    unlockLabel: '烹飪 Lv.3',
    summary: '立刻補滿自身生命／飽食／理智並額外獲得 2 份料理，同時治療周圍 350 範圍內所有隊友（+25 生命／+25 理智／+30 飽食）。',
  },
  healing_salve: {
    id: 'healing_salve',
    category: 'fire',
    name: '草藥膏 ×2',
    costLabel: '3花 1石',
    unlockLabel: '烹飪 Lv.4',
    summary: '隨身緊急醫療藥膏，戰鬥受傷或被查理攻擊時按 [9] 使用可立即回復 45 生命與 25 理智。',
  },
  axe: {
    id: 'axe',
    category: 'tools',
    name: '燧石斧頭',
    costLabel: '2枝 2燧石',
    unlockLabel: '初始解鎖',
    summary: '提升砍伐常青樹的木材產量 (+1)，並將近戰攻擊傷害從徒手 12 提升至 22。',
  },
  pickaxe: {
    id: 'pickaxe',
    category: 'tools',
    name: '鶴嘴鎬',
    costLabel: '2枝 2燧石',
    unlockLabel: '初始解鎖',
    summary: '開鑿礦岩的必備工具，使用後鑿礦必定額外開出珍貴「金礦」（用於鍛造高階裝備與燈塔／科學機器）。',
  },
  spear: {
    id: 'spear',
    category: 'tools',
    name: '戰鬥長矛',
    costLabel: '2枝 2草 1燧',
    unlockLabel: '採礦 Lv.2',
    summary: '對暗影蜘蛛與海岸巨蟹造成 34 點高傷害，且在海岸捕魚時食材收穫量直接加倍。',
  },
  golden_gear: {
    id: 'golden_gear',
    category: 'tools',
    name: '黃金工具戰矛',
    costLabel: '3枝 3金 2燧',
    unlockLabel: '採礦 Lv.3',
    summary: '頂級全能神兵：砍樹與鑿礦產量再 +2，近戰傷害高達 50 點（採礦 Lv.5 暴擊達 65 點）。',
  },
  garland: {
    id: 'garland',
    category: 'survival',
    name: '鮮花花環',
    costLabel: '6花瓣',
    unlockLabel: '採集 Lv.3',
    summary: '佩戴於頭上的花瓣編織環，持續自動回復理智，有效對抗黃昏與黑夜帶來的理智流失。',
  },
};

export const CRAFT_ITEM_GUIDE_LIST: CraftItemGuide[] = Object.values(CRAFT_ITEM_GUIDES);


export function createInitialSkills(): PlayerSkills {
  return {
    foraging: { level: 1, xp: 0 },
    mining: { level: 1, xp: 0 },
    crafting: { level: 1, xp: 0 },
    cooking: { level: 1, xp: 0 },
  };
}

export function getXpForNextLevel(level: number): number {
  if (level >= MAX_SKILL_LEVEL) return SKILL_XP_THRESHOLDS[MAX_SKILL_LEVEL - 1];
  return SKILL_XP_THRESHOLDS[level] ?? 250;
}

export function awardSkillXp(
  skills: PlayerSkills,
  skillId: SkillId,
  amount: number
): { skills: PlayerSkills; leveledUp: boolean; newLevel: number } {
  const current = skills[skillId] ?? { level: 1, xp: 0 };
  if (current.level >= MAX_SKILL_LEVEL) {
    return { skills, leveledUp: false, newLevel: current.level };
  }

  const nextXp = current.xp + Math.max(0, amount);
  let nextLevel = current.level;
  while (nextLevel < MAX_SKILL_LEVEL && nextXp >= getXpForNextLevel(nextLevel)) {
    nextLevel += 1;
  }

  return {
    skills: {
      ...skills,
      [skillId]: { level: nextLevel, xp: nextXp },
    },
    leveledUp: nextLevel > current.level,
    newLevel: nextLevel,
  };
}

export function canCraftWithSkills(
  skills: PlayerSkills,
  action: CraftAction
): { ok: boolean; requiredSkill?: SkillId; requiredLevel?: number; reason?: string } {
  const req = CRAFT_SKILL_REQUIREMENTS[action];
  if (!req) return { ok: true };
  const playerLevel = skills?.[req.skill]?.level ?? 1;
  if (playerLevel >= req.level) return { ok: true };
  const skillName = SKILL_DEFINITIONS[req.skill].name;
  return {
    ok: false,
    requiredSkill: req.skill,
    requiredLevel: req.level,
    reason: `需要「${skillName}」Lv.${req.level}（目前 Lv.${playerLevel}）才能解鎖`,
  };
}

export function getDayPhase(dayTime: number): 'day' | 'dusk' | 'night' {
  if (dayTime < 0.56) return 'day';
  if (dayTime < 0.76) return 'dusk';
  return 'night';
}

export const SEASON_CYCLE_SECONDS = 90;
export const SEASON_ORDER: SeasonId[] = ['breeze', 'monsoon', 'sunblaze', 'frost'];

export interface SeasonMeta {
  id: SeasonId;
  name: string;
  shortTag: string;
  description: string;
  respawnMultiplier: number; // >1 means faster resource regrowth, <1 slower
  rockRespawnMultiplier: number;
  foragingBonusYield: number;
  miningBonusChance: number;
  combatDamageMultiplier: number;
  cookingHealMultiplier: number;
  craftProgressBonus: number;
  campfireDrainMultiplier: number;
  skillXpMultipliers: Record<SkillId, number>;
  accentColor: string;
}

export const SEASON_DEFINITIONS: Record<SeasonId, SeasonMeta> = {
  breeze: {
    id: 'breeze',
    name: '和煦微風',
    shortTag: '微風季',
    description: '海風和煦均衡，建築與科學經驗 +20%，木屋施工更加順手',
    respawnMultiplier: 1.0,
    rockRespawnMultiplier: 1.0,
    foragingBonusYield: 0,
    miningBonusChance: 0,
    combatDamageMultiplier: 1.0,
    cookingHealMultiplier: 1.0,
    craftProgressBonus: 15,
    campfireDrainMultiplier: 1.0,
    skillXpMultipliers: {
      foraging: 1.05,
      mining: 1.0,
      crafting: 1.2,
      cooking: 1.05,
    },
    accentColor: '#86EFAC',
  },
  monsoon: {
    id: 'monsoon',
    name: '豐沛雨季',
    shortTag: '雨季',
    description: '草木與魚群再生 1.6x 加速！採集經驗 +35% 且收穫 +1，集水器額外產水',
    respawnMultiplier: 1.6,
    rockRespawnMultiplier: 1.15,
    foragingBonusYield: 1,
    miningBonusChance: 0,
    combatDamageMultiplier: 1.0,
    cookingHealMultiplier: 1.1,
    craftProgressBonus: 0,
    campfireDrainMultiplier: 1.25,
    skillXpMultipliers: {
      foraging: 1.35,
      mining: 0.95,
      crafting: 1.0,
      cooking: 1.15,
    },
    accentColor: '#38BDF8',
  },
  sunblaze: {
    id: 'sunblaze',
    name: '熾熱暖陽',
    shortTag: '暖陽季',
    description: '礦脈再生 1.6x 加速！採礦鍛造經驗 +35%、戰鬥傷害 +20%',
    respawnMultiplier: 1.25,
    rockRespawnMultiplier: 1.6,
    foragingBonusYield: 0,
    miningBonusChance: 0.5,
    combatDamageMultiplier: 1.2,
    cookingHealMultiplier: 1.0,
    craftProgressBonus: 10,
    campfireDrainMultiplier: 0.85,
    skillXpMultipliers: {
      foraging: 1.0,
      mining: 1.35,
      crafting: 1.1,
      cooking: 1.0,
    },
    accentColor: '#F6C445',
  },
  frost: {
    id: 'frost',
    name: '寒霜海風',
    shortTag: '寒霜季',
    description: '資源再生放緩 (0.7x)；烹飪醫療經驗 +40%（回血 +25%）、建築經驗 +30%',
    respawnMultiplier: 0.7,
    rockRespawnMultiplier: 0.8,
    foragingBonusYield: 0,
    miningBonusChance: 0.25,
    combatDamageMultiplier: 1.05,
    cookingHealMultiplier: 1.25,
    craftProgressBonus: 20,
    campfireDrainMultiplier: 1.3,
    skillXpMultipliers: {
      foraging: 0.95,
      mining: 1.1,
      crafting: 1.3,
      cooking: 1.4,
    },
    accentColor: '#A5F3FC',
  },
};

export function getNextSeason(current: SeasonId): SeasonId {
  const idx = SEASON_ORDER.indexOf(current);
  return SEASON_ORDER[(idx + 1) % SEASON_ORDER.length];
}

export function computeNodeRespawnMs(
  baseMs: number,
  season: SeasonId,
  nodeKind: ResourceKind
): number {
  const meta = SEASON_DEFINITIONS[season];
  const isMineral =
    nodeKind === 'rock' ||
    nodeKind === 'gold_vein' ||
    nodeKind === 'iron_vein' ||
    nodeKind === 'coal_vein' ||
    nodeKind === 'flint_deposit' ||
    nodeKind === 'ice_glacier';
  const mult = isMineral ? meta.rockRespawnMultiplier : meta.respawnMultiplier;
  return Math.round(baseMs / Math.max(0.4, mult));
}

export interface CombinedEnvironmentModifiers {
  season: SeasonId;
  seasonMeta: SeasonMeta;
  dayPhase: 'day' | 'dusk' | 'night';
  respawnMultiplier: number;
  rockRespawnMultiplier: number;
  foragingBonusYield: number;
  combatDamageMultiplier: number;
  cookingHealMultiplier: number;
  craftProgressBonus: number;
  campfireDrainMultiplier: number;
  skillXpMultipliers: Record<SkillId, number>;
}

export function getEnvironmentModifiers(
  season: SeasonId,
  dayPhase: 'day' | 'dusk' | 'night'
): CombinedEnvironmentModifiers {
  const meta = SEASON_DEFINITIONS[season];
  const dayBonus: Record<SkillId, number> = {
    foraging: dayPhase === 'day' ? 1.15 : 1.0,
    mining: dayPhase === 'night' ? 1.2 : 1.0,
    crafting: dayPhase === 'night' ? 1.2 : 1.0,
    cooking: dayPhase === 'dusk' ? 1.15 : 1.0,
  };

  return {
    season,
    seasonMeta: meta,
    dayPhase,
    respawnMultiplier: meta.respawnMultiplier,
    rockRespawnMultiplier: meta.rockRespawnMultiplier,
    foragingBonusYield: meta.foragingBonusYield,
    combatDamageMultiplier: meta.combatDamageMultiplier,
    cookingHealMultiplier: meta.cookingHealMultiplier,
    craftProgressBonus: meta.craftProgressBonus,
    campfireDrainMultiplier: meta.campfireDrainMultiplier,
    skillXpMultipliers: {
      foraging: Number((meta.skillXpMultipliers.foraging * dayBonus.foraging).toFixed(2)),
      mining: Number((meta.skillXpMultipliers.mining * dayBonus.mining).toFixed(2)),
      crafting: Number((meta.skillXpMultipliers.crafting * dayBonus.crafting).toFixed(2)),
      cooking: Number((meta.skillXpMultipliers.cooking * dayBonus.cooking).toFixed(2)),
    },
  };
}

export function getJoinRoleForPopulation(population: number): PlayerRole {
  return population > MAX_ADULT_POPULATION ? 'baby' : 'adult';
}

export function canMarry(
  a: Pick<Player, 'id' | 'gender' | 'role' | 'spouseId' | 'alive'>,
  b: Pick<Player, 'id' | 'gender' | 'role' | 'spouseId' | 'alive'>
): { ok: boolean; reason?: string } {
  if (a.id === b.id) {
    return { ok: false, reason: '不能與自己結婚' };
  }
  if (!a.alive || !b.alive) {
    return { ok: false, reason: '雙方都必須存活才能結婚' };
  }
  if (a.role !== 'adult' || b.role !== 'adult') {
    return { ok: false, reason: '只有成年求生者才能結婚' };
  }
  if (a.spouseId || b.spouseId) {
    return { ok: false, reason: '其中一方已經有配偶了' };
  }
  if (a.gender === b.gender) {
    return { ok: false, reason: '需要不同性別的夥伴才能選擇結婚' };
  }
  return { ok: true };
}

export interface BabyEligibility {
  ok: boolean;
  reasons: string[];
  checks: {
    isMarriedOppositeGender: boolean;
    populationInRange: boolean;
    hasShelter: boolean;
    hasCampfire: boolean;
    hasEnoughResources: boolean;
  };
}

export function checkBabyEligibility(
  player: Player,
  spouse: Player | undefined,
  population: number,
  structures: IslandStructures
): BabyEligibility {
  const isMarriedOppositeGender = Boolean(
    spouse &&
      player.role === 'adult' &&
      spouse.role === 'adult' &&
      player.spouseId === spouse.id &&
      spouse.spouseId === player.id &&
      player.gender !== spouse.gender
  );

  const populationInRange =
    population > MIN_POPULATION_FOR_BABY && population <= MAX_ADULT_POPULATION;

  const hasShelter = structures.shelterLevel >= BABY_MATERIAL_REQUIREMENTS.shelterLevel;
  const hasCampfire = structures.campfireLit === BABY_MATERIAL_REQUIREMENTS.campfireLit;

  const combinedWood = player.inventory.wood + (spouse?.inventory.wood ?? 0);
  const combinedFood =
    player.inventory.food +
    player.inventory.cookedFood +
    (spouse ? spouse.inventory.food + spouse.inventory.cookedFood : 0);
  const combinedWater = player.inventory.water + (spouse?.inventory.water ?? 0);

  const hasEnoughResources =
    combinedWood >= BABY_MATERIAL_REQUIREMENTS.wood &&
    combinedFood >= BABY_MATERIAL_REQUIREMENTS.food &&
    combinedWater >= BABY_MATERIAL_REQUIREMENTS.water;

  const reasons: string[] = [];
  if (!isMarriedOppositeGender) {
    reasons.push('需與異性夥伴結婚成為夫妻');
  }
  if (!populationInRange) {
    if (population <= MIN_POPULATION_FOR_BABY) {
      reasons.push(`島上人數需超過 ${MIN_POPULATION_FOR_BABY} 人（目前 ${population} 人）`);
    } else {
      reasons.push(`島上人數已超過 ${MAX_ADULT_POPULATION} 人，新成員將直接以 BB 身分加入`);
    }
  }
  if (!hasShelter) {
    reasons.push('需先建造至少 1 級木屋遮蔽所');
  }
  if (!hasCampfire) {
    reasons.push('需維持營火或火坑點燃以提供溫暖');
  }
  if (!hasEnoughResources) {
    reasons.push(
      `夫妻合計物資需達 原木≥${BABY_MATERIAL_REQUIREMENTS.wood}、食物≥${BABY_MATERIAL_REQUIREMENTS.food}、淡水≥${BABY_MATERIAL_REQUIREMENTS.water}`
    );
  }

  return {
    ok:
      isMarriedOppositeGender &&
      populationInRange &&
      hasShelter &&
      hasCampfire &&
      hasEnoughResources,
    reasons,
    checks: {
      isMarriedOppositeGender,
      populationInRange,
      hasShelter,
      hasCampfire,
      hasEnoughResources,
    },
  };
}

export function hasInventoryCost(inv: Inventory, cost: Partial<Inventory>): boolean {
  return (
    inv.wood >= (cost.wood ?? 0) &&
    inv.twigs >= (cost.twigs ?? 0) &&
    inv.grass >= (cost.grass ?? 0) &&
    inv.stone >= (cost.stone ?? 0) &&
    inv.flint >= (cost.flint ?? 0) &&
    inv.iron >= (cost.iron ?? 0) &&
    inv.coal >= (cost.coal ?? 0) &&
    inv.gold >= (cost.gold ?? 0) &&
    inv.flowers >= (cost.flowers ?? 0) &&
    inv.food >= (cost.food ?? 0) &&
    inv.cookedFood >= (cost.cookedFood ?? 0) &&
    inv.salve >= (cost.salve ?? 0) &&
    inv.water >= (cost.water ?? 0)
  );
}

export function deductInventoryCost(inv: Inventory, cost: Partial<Inventory>): Inventory {
  return {
    wood: Math.max(0, inv.wood - (cost.wood ?? 0)),
    twigs: Math.max(0, inv.twigs - (cost.twigs ?? 0)),
    grass: Math.max(0, inv.grass - (cost.grass ?? 0)),
    stone: Math.max(0, inv.stone - (cost.stone ?? 0)),
    flint: Math.max(0, inv.flint - (cost.flint ?? 0)),
    iron: Math.max(0, inv.iron - (cost.iron ?? 0)),
    coal: Math.max(0, inv.coal - (cost.coal ?? 0)),
    gold: Math.max(0, inv.gold - (cost.gold ?? 0)),
    flowers: Math.max(0, inv.flowers - (cost.flowers ?? 0)),
    food: Math.max(0, inv.food - (cost.food ?? 0)),
    cookedFood: Math.max(0, inv.cookedFood - (cost.cookedFood ?? 0)),
    salve: Math.max(0, inv.salve - (cost.salve ?? 0)),
    water: Math.max(0, inv.water - (cost.water ?? 0)),
  };
}

export function getCoastFactor(theta: number): number {
  const nx = Math.cos(theta) * 1.9 + 3.1;
  const ny = Math.sin(theta) * 1.9 + 5.7;
  const perlinWarp = fbm2(nx, ny, 907, 3);
  return (
    1 +
    0.16 * perlinWarp +
    0.05 * Math.sin(theta * 4 + 0.6) +
    0.03 * Math.cos(theta * 7 - 1.2)
  );
}

export function getIslandNormalizedDistance(x: number, y: number): number {
  const dx = x - ISLAND_CENTER_X;
  const dy = y - ISLAND_CENTER_Y;
  const theta = Math.atan2(dy, dx);
  const factor = getCoastFactor(theta);
  const rx = ISLAND_RADIUS_X * factor;
  const ry = ISLAND_RADIUS_Y * factor;
  return Math.hypot(dx / rx, dy / ry);
}

export type TerrainKind = 'deep_sea' | 'shallows' | 'sand' | 'grass' | 'lagoon';

export interface BiomeMeta {
  id: BiomeId;
  name: string;
  color: string;
  accentColor: string;
  description: string;
}

export const BIOME_DEFINITIONS: Record<BiomeId, BiomeMeta> = {
  meadow: {
    id: 'meadow',
    name: '草地營地',
    color: '#4A613E',
    accentColor: '#86EFAC',
    description: '中心綠地，適合建立部落營火與木屋，生長漿果、胡蘿蔔與野花。',
  },
  forest: {
    id: 'forest',
    name: '幽深針葉林',
    color: '#2D442F',
    accentColor: '#4ADE80',
    description: '溫帶針葉林，盛產原木、樹苗與林間蘑菇，暗影蜘蛛與獵犬出沒其中。',
  },
  savanna: {
    id: 'savanna',
    name: '金黃莽原',
    color: '#B59B4C',
    accentColor: '#FDE047',
    description: '乾爽金黃草原，乾草與胡蘿蔔豐富且有皮弗婁牛群棲息。',
  },
  rocky: {
    id: 'rocky',
    name: '礦石岩地',
    color: '#76726B',
    accentColor: '#F59E0B',
    description: '高海拔岩山區，富含石塊、燧石、深層鐵礦與金脈巨岩，高腳鳥在此守護。',
  },
  marsh: {
    id: 'marsh',
    name: '紫暗沼澤',
    color: '#4A3C52',
    accentColor: '#C084FC',
    description: '潮濕陰暗沼地，產出稀有蘆葦、蘑菇與煤炭礦層，小心沼澤觸手！',
  },
  desert: {
    id: 'desert',
    name: '炙熱沙漠',
    color: '#C79B5B',
    accentColor: '#FB923C',
    description: '炎熱乾燥沙丘地帶，生長多汁沙漠仙人掌並埋藏煤炭與鐵礦石脈。',
  },
  snow: {
    id: 'snow',
    name: '凜冬雪地',
    color: '#B8CCD4',
    accentColor: '#7DD3FC',
    description: '高寒凍原與冰川帶，出產極地冰礦（淡水／金礦）與純淨鐵礦脈。',
  },
  beach: {
    id: 'beach',
    name: '熱帶沙灘',
    color: '#CBB88A',
    accentColor: '#FDBA74',
    description: '環島沙灘與海灣造船海岸，盛產椰子、海魚與燧石碎塊。',
  },
  ocean: {
    id: 'ocean',
    name: '深海海域',
    color: '#0F2730',
    accentColor: '#38BDF8',
    description: '遼闊無邊的深海，建造船隻後可自由航行並探索無人島與他國領海！',
  },
};

export function sampleClimateFields(x: number, y: number): {
  temperature: number;
  moisture: number;
  elevation: number;
} {
  // Multi-octave Perlin noise combined with gentle latitude temperature gradient
  const lat = (y - ISLAND_CENTER_Y) / ISLAND_RADIUS_Y; // -1 (north) .. +1 (south)
  const lon = (x - ISLAND_CENTER_X) / ISLAND_RADIUS_X; // -1 (west) .. +1 (east)
  const tempNoise = fbm2(x / 920 + 2.4, y / 920 - 1.8, 101, 3);
  const moistNoise = fbm2(x / 860 + 13.7, y / 860 - 7.3, 202, 3);
  const elevNoise = fbm2(x / 780 - 5.1, y / 780 + 9.4, 303, 3);

  return {
    temperature: lat * 0.42 + tempNoise * 0.78,
    moisture: -lon * 0.25 + moistNoise * 0.85,
    elevation: lon * 0.18 + elevNoise * 0.88,
  };
}

export function findOutpostAt(x: number, y: number, outposts: ReadonlyArray<OutpostIsland> = OUTPOST_TEMPLATES): {
  outpost: OutpostIsland;
  normDist: number;
} | null {
  for (const op of outposts) {
    const warp = 1 + 0.12 * fbm2(x / 240, y / 240, op.x + op.y, 2);
    const d = Math.hypot((x - op.x) / (op.rx * warp), (y - op.y) / (op.ry * warp));
    if (d <= 1.15) {
      return { outpost: op, normDist: d };
    }
  }
  return null;
}

export function findFrontierRegionAt(
  x: number,
  y: number
): { region: FrontierRegion; normDist: number } | null {
  for (const reg of FRONTIER_REGIONS) {
    const warp = 1 + 0.1 * fbm2(x / 360, y / 360, reg.x + reg.y, 2);
    const d = Math.hypot((x - reg.x) / (reg.rx * warp), (y - reg.y) / (reg.ry * warp));
    if (d <= 1.14) {
      return { region: reg, normDist: d };
    }
  }
  return null;
}

export function findLandBridgeAt(x: number, y: number): boolean {
  for (const br of LAND_BRIDGES) {
    if (x >= br.xMin && x <= br.xMax && y >= br.yMin && y <= br.yMax) {
      return true;
    }
  }
  return false;
}

export function getBiomeAt(x: number, y: number): BiomeId {
  const hitOutpost = findOutpostAt(x, y);
  if (hitOutpost) {
    if (hitOutpost.normDist <= 0.78) return hitOutpost.outpost.biome;
    if (hitOutpost.normDist <= 0.99) return 'beach';
    return 'ocean';
  }

  if (findLandBridgeAt(x, y)) {
    return 'meadow';
  }

  const hitFrontier = findFrontierRegionAt(x, y);
  if (hitFrontier) {
    if (hitFrontier.normDist <= 0.28) return hitFrontier.region.biome;
    if (hitFrontier.normDist <= 0.8) {
      const { moisture, elevation, temperature } = sampleClimateFields(x, y);
      if (hitFrontier.region.id === 'south_ridge') {
        if (elevation > 0.05) return 'rocky';
        return temperature > 0.16 ? 'desert' : 'savanna';
      }
      if (hitFrontier.region.id === 'east_plain') {
        return moisture > 0.14 ? 'forest' : 'meadow';
      }
      return moisture > 0.1 ? 'forest' : 'savanna';
    }
    if (hitFrontier.normDist <= 0.98) return 'beach';
    return 'ocean';
  }

  const d = getIslandNormalizedDistance(x, y);
  if (d > 1.16) return 'ocean';
  if (d > 0.78) return 'beach';
  if (d <= 0.23) return 'meadow';

  const { temperature, moisture, elevation } = sampleClimateFields(x, y);
  if (temperature < -0.2) return 'snow';
  if (temperature > 0.18 && moisture < 0.04) return 'desert';
  if (moisture > 0.2) return 'marsh';
  if (elevation > 0.18) return 'rocky';
  if (moisture > -0.02) return 'forest';
  return 'savanna';
}

export function getTerrainAt(x: number, y: number): TerrainKind {
  // East Lagoon
  const eastDx = (x - EAST_LAGOON.x) / EAST_LAGOON.rx;
  const eastDy = (y - EAST_LAGOON.y) / EAST_LAGOON.ry;
  if (eastDx * eastDx + eastDy * eastDy <= 1) {
    return 'lagoon';
  }

  // West Oasis Pond
  const westDx = (x - WEST_OASIS.x) / WEST_OASIS.rx;
  const westDy = (y - WEST_OASIS.y) / WEST_OASIS.ry;
  if (westDx * westDx + westDy * westDy <= 1) {
    return 'lagoon';
  }

  const hitOutpost = findOutpostAt(x, y);
  if (hitOutpost) {
    if (hitOutpost.normDist <= 0.78) return 'grass';
    if (hitOutpost.normDist <= 0.985) return 'sand';
    if (hitOutpost.normDist <= 1.15) return 'shallows';
  }

  if (findLandBridgeAt(x, y)) {
    return 'grass';
  }

  const hitFrontier = findFrontierRegionAt(x, y);
  if (hitFrontier) {
    if (hitFrontier.normDist <= 0.8) return 'grass';
    if (hitFrontier.normDist <= 0.985) return 'sand';
    if (hitFrontier.normDist <= 1.14) return 'shallows';
  }

  const d = getIslandNormalizedDistance(x, y);
  if (d <= 0.78) return 'grass';
  if (d <= 0.985) return 'sand';
  if (d <= 1.16) return 'shallows';
  return 'deep_sea';
}

export function clampToWalkableIsland(x: number, y: number, canSail = false): { x: number; y: number } {
  if (canSail) {
    return {
      x: Math.max(80, Math.min(WORLD_WIDTH - 80, x)),
      y: Math.max(80, Math.min(WORLD_HEIGHT - 80, y)),
    };
  }

  // Overland causeways connecting central island and frontier continents
  if (findLandBridgeAt(x, y)) {
    return clampOutsideMountains(x, y);
  }

  // Allow walking within whichever satellite outpost island the player disembarked onto
  const hitOutpost = findOutpostAt(x, y);
  if (hitOutpost) {
    const op = hitOutpost.outpost;
    const norm = Math.hypot((x - op.x) / (op.rx * 1.02), (y - op.y) / (op.ry * 1.02));
    if (norm <= 1) return clampOutsideMountains(x, y);
    return clampOutsideMountains(
      op.x + (x - op.x) / norm,
      op.y + (y - op.y) / norm
    );
  }

  // Allow walking freely on the 3 expanded frontier continents
  const hitFrontier = findFrontierRegionAt(x, y);
  if (hitFrontier && hitFrontier.normDist <= 1.01) {
    return clampOutsideMountains(x, y);
  }

  const dx = x - ISLAND_CENTER_X;
  const dy = y - ISLAND_CENTER_Y;
  const theta = Math.atan2(dy, dx);
  const factor = getCoastFactor(theta);
  const rx = ISLAND_RADIUS_X * factor * 1.03;
  const ry = ISLAND_RADIUS_Y * factor * 1.03;
  const norm = Math.hypot(dx / rx, dy / ry);

  if (norm <= 1) {
    return clampOutsideMountains(x, y);
  }

  // If outside main island AND closer to a frontier continent or bridge edge, clamp to the closest walkable point
  const candidates: Array<{ x: number; y: number; dist: number }> = [
    {
      x: ISLAND_CENTER_X + dx / norm,
      y: ISLAND_CENTER_Y + dy / norm,
      dist: Math.hypot(x - (ISLAND_CENTER_X + dx / norm), y - (ISLAND_CENTER_Y + dy / norm)),
    },
  ];
  for (const reg of FRONTIER_REGIONS) {
    const rdx = x - reg.x;
    const rdy = y - reg.y;
    const rNorm = Math.hypot(rdx / (reg.rx * 0.99), rdy / (reg.ry * 0.99));
    const cx = rNorm <= 1 ? x : reg.x + rdx / rNorm;
    const cy = rNorm <= 1 ? y : reg.y + rdy / rNorm;
    candidates.push({ x: cx, y: cy, dist: Math.hypot(x - cx, y - cy) });
  }
  for (const br of LAND_BRIDGES) {
    const cx = Math.max(br.xMin, Math.min(br.xMax, x));
    const cy = Math.max(br.yMin, Math.min(br.yMax, y));
    candidates.push({ x: cx, y: cy, dist: Math.hypot(x - cx, y - cy) });
  }
  candidates.sort((a, b) => a.dist - b.dist);
  return clampOutsideMountains(candidates[0].x, candidates[0].y);
}

export function distanceBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

// =========================================================================
// Human Historical Eras, Feudal Division of Labor, Shipbuilding & Conquest
// =========================================================================

export const ERA_ORDER: EraId[] = [
  'primitive',
  'neolithic',
  'bronze',
  'feudal',
  'industrial',
  'modern',
];

export interface EraMeta {
  id: EraId;
  orderIndex: number;
  name: string;
  periodLabel: string;
  description: string;
  unlocks: string[];
  requiredProgress: number;
  requiredShelterLevel: number;
  requiredCampfire: boolean;
  requiredWaterCollector: number;
  requiredFishTrap: number;
  requiredCrockPot: boolean;
  requiredScienceMachine: boolean;
  requiredLighthouse: boolean;
  requiredShipyardLevel: number;
  requiredShipsBuilt: number;
  requiredProfessionsAssigned: boolean;
  requiredTreasury: Partial<CivilizationTreasury>;
  combatBonus: number;
  gatherBonus: number;
}

export const ERA_DEFINITIONS: Record<EraId, EraMeta> = {
  primitive: {
    id: 'primitive',
    orderIndex: 0,
    name: '原始石器社會',
    periodLabel: '遠古時代 · 採集漁獵',
    description: '人類赤手空拳降臨荒島，學會取火保存火種、搭建初步木屋與磨製燧石工具。',
    unlocks: ['火把、臨時營火、木屋 Lv.1', '燧石斧頭與鶴嘴鎬'],
    requiredProgress: 120,
    requiredShelterLevel: 1,
    requiredCampfire: true,
    requiredWaterCollector: 0,
    requiredFishTrap: 0,
    requiredCrockPot: false,
    requiredScienceMachine: false,
    requiredLighthouse: false,
    requiredShipyardLevel: 0,
    requiredShipsBuilt: 0,
    requiredProfessionsAssigned: false,
    requiredTreasury: { wood: 14, stone: 8, food: 8, water: 6 },
    combatBonus: 0,
    gatherBonus: 0,
  },
  neolithic: {
    id: 'neolithic',
    orderIndex: 1,
    name: '農耕定居時代',
    periodLabel: '新石器時代 · 村落定居',
    description: '部落掌握穩定的灌溉、捕魚與熟食技藝，從游牧走向聚落繁衍。',
    unlocks: ['集水器、海岸漁網', '烹飪鍋熟食料理、木屋村落 Lv.2'],
    requiredProgress: 260,
    requiredShelterLevel: 2,
    requiredCampfire: true,
    requiredWaterCollector: 1,
    requiredFishTrap: 1,
    requiredCrockPot: true,
    requiredScienceMachine: false,
    requiredLighthouse: false,
    requiredShipyardLevel: 0,
    requiredShipsBuilt: 0,
    requiredProfessionsAssigned: false,
    requiredTreasury: { wood: 22, stone: 14, food: 12, water: 10 },
    combatBonus: 2,
    gatherBonus: 1,
  },
  bronze: {
    id: 'bronze',
    orderIndex: 2,
    name: '青銅城邦時代',
    periodLabel: '古典時期 · 冶金與文字',
    description: '高溫火坑冶煉出鐵與黃金，科學機器建立早期工程、曆法與城邦武裝。',
    unlocks: ['科學機器與石頭火坑', '造船塢基建與金屬兵器'],
    requiredProgress: 440,
    requiredShelterLevel: 2,
    requiredCampfire: true,
    requiredWaterCollector: 1,
    requiredFishTrap: 1,
    requiredCrockPot: true,
    requiredScienceMachine: true,
    requiredLighthouse: false,
    requiredShipyardLevel: 1,
    requiredShipsBuilt: 0,
    requiredProfessionsAssigned: false,
    requiredTreasury: { wood: 28, stone: 18, iron: 10, gold: 4 },
    combatBonus: 5,
    gatherBonus: 1,
  },
  feudal: {
    id: 'feudal',
    orderIndex: 3,
    name: '封建社會',
    periodLabel: '中世紀 · 社會分工與大航海',
    description: '正式開啟「社會分工」（農民、士兵、工匠、學者、水手），建立城堡要塞、燈塔並造船遠征無人島與他國領土！',
    unlocks: ['五大職業社會分工系統', '木帆船建造 · 登陸無人島與跨島攻佔戰'],
    requiredProgress: 680,
    requiredShelterLevel: 3,
    requiredCampfire: true,
    requiredWaterCollector: 1,
    requiredFishTrap: 1,
    requiredCrockPot: true,
    requiredScienceMachine: true,
    requiredLighthouse: true,
    requiredShipyardLevel: 1,
    requiredShipsBuilt: 1,
    requiredProfessionsAssigned: true,
    requiredTreasury: { wood: 34, iron: 18, coal: 12, gold: 8 },
    combatBonus: 9,
    gatherBonus: 2,
  },
  industrial: {
    id: 'industrial',
    orderIndex: 4,
    name: '工業蒸汽時代',
    periodLabel: '近代工業革命 · 煤炭與鋼鐵',
    description: '煤炭與鐵礦驅動蒸汽機與鐵甲戰艦，生產力呈倍數躍升，遠洋艦隊稱霸海疆。',
    unlocks: ['蒸汽鐵甲艦 (Ship Lv.2)', '礦脈與工坊高效率產出'],
    requiredProgress: 980,
    requiredShelterLevel: 3,
    requiredCampfire: true,
    requiredWaterCollector: 2,
    requiredFishTrap: 2,
    requiredCrockPot: true,
    requiredScienceMachine: true,
    requiredLighthouse: true,
    requiredShipyardLevel: 2,
    requiredShipsBuilt: 2,
    requiredProfessionsAssigned: true,
    requiredTreasury: { iron: 26, coal: 22, gold: 12, wood: 36 },
    combatBonus: 14,
    gatherBonus: 2,
  },
  modern: {
    id: 'modern',
    orderIndex: 5,
    name: '現代資訊文明',
    periodLabel: '現代社會 · 遠洋艦隊與文明巔峰',
    description: '完成從原始石器到現代文明的漫長史詩！擁有現代驅逐艦隊、自動化補給與最高戰力。',
    unlocks: ['現代驅逐艦 (Ship Lv.3)', '全島現代化生產、醫療與海權巔峰'],
    requiredProgress: 980,
    requiredShelterLevel: 3,
    requiredCampfire: true,
    requiredWaterCollector: 2,
    requiredFishTrap: 2,
    requiredCrockPot: true,
    requiredScienceMachine: true,
    requiredLighthouse: true,
    requiredShipyardLevel: 3,
    requiredShipsBuilt: 2,
    requiredProfessionsAssigned: true,
    requiredTreasury: {},
    combatBonus: 20,
    gatherBonus: 3,
  },
};

export function getEraIndex(era: EraId): number {
  return ERA_ORDER.indexOf(era);
}

export function getNextEra(era: EraId): EraId | null {
  const idx = getEraIndex(era);
  if (idx < 0 || idx >= ERA_ORDER.length - 1) return null;
  return ERA_ORDER[idx + 1];
}

export interface EraCheckItem {
  key: string;
  label: string;
  met: boolean;
}

export interface EraAdvancementStatus {
  canAdvance: boolean;
  nextEra: EraId | null;
  nextEraName: string | null;
  checks: EraCheckItem[];
}

export function checkEraAdvancement(island: Pick<IslandState, 'civilization' | 'structures' | 'players'>): EraAdvancementStatus {
  const currentEra = island.civilization.era;
  const nextEra = getNextEra(currentEra);
  if (!nextEra) {
    return {
      canAdvance: false,
      nextEra: null,
      nextEraName: null,
      checks: [{ key: 'peak', label: '已抵達現代文明巔峰！', met: true }],
    };
  }

  const req = ERA_DEFINITIONS[currentEra];
  const nextMeta = ERA_DEFINITIONS[nextEra];
  const s = island.structures;
  const c = island.civilization;
  const checks: EraCheckItem[] = [];

  checks.push({
    key: 'progress',
    label: `歷史文明積累 ${Math.floor(c.eraProgress)} / ${req.requiredProgress}`,
    met: c.eraProgress >= req.requiredProgress,
  });

  if (req.requiredShelterLevel > 0) {
    checks.push({
      key: 'shelter',
      label: `木屋 / 要塞 Lv.${s.shelterLevel} / Lv.${req.requiredShelterLevel}`,
      met: s.shelterLevel >= req.requiredShelterLevel,
    });
  }
  if (req.requiredCampfire) {
    checks.push({
      key: 'fire',
      label: `營火或火坑持續點燃`,
      met: s.campfireLit || s.firePitBuilt || s.lighthouseBuilt,
    });
  }
  if (req.requiredWaterCollector > 0) {
    checks.push({
      key: 'water_collector',
      label: `集水器 Lv.${s.waterCollectorLevel} / Lv.${req.requiredWaterCollector}`,
      met: s.waterCollectorLevel >= req.requiredWaterCollector,
    });
  }
  if (req.requiredFishTrap > 0) {
    checks.push({
      key: 'fish_trap',
      label: `海岸漁網 Lv.${s.fishTrapLevel} / Lv.${req.requiredFishTrap}`,
      met: s.fishTrapLevel >= req.requiredFishTrap,
    });
  }
  if (req.requiredCrockPot) {
    checks.push({
      key: 'crock_pot',
      label: `建成烹飪鍋`,
      met: s.crockPotBuilt,
    });
  }
  if (req.requiredScienceMachine) {
    checks.push({
      key: 'science',
      label: `建成科學機器`,
      met: s.scienceBuilt,
    });
  }
  if (req.requiredLighthouse) {
    checks.push({
      key: 'lighthouse',
      label: `建成部落燈塔`,
      met: s.lighthouseBuilt,
    });
  }
  if (req.requiredShipyardLevel > 0) {
    checks.push({
      key: 'shipyard',
      label: `造船塢 Lv.${s.shipyardLevel} / Lv.${req.requiredShipyardLevel}`,
      met: s.shipyardLevel >= req.requiredShipyardLevel,
    });
  }
  if (req.requiredShipsBuilt > 0) {
    checks.push({
      key: 'ships',
      label: `建造船隻數量 ${c.shipsBuilt} / ${req.requiredShipsBuilt}`,
      met: c.shipsBuilt >= req.requiredShipsBuilt,
    });
  }
  if (req.requiredProfessionsAssigned) {
    const adults = Object.values(island.players).filter((p) => p.role === 'adult');
    const assigned = adults.filter((p) => p.profession !== 'none').length;
    const needed = adults.length >= 2 ? 2 : 1;
    checks.push({
      key: 'professions',
      label: `封建社會分工 ${assigned} / ${needed} 位成員已就職`,
      met: assigned >= needed,
    });
  }

  const treasuryLabels: Record<keyof CivilizationTreasury, string> = {
    wood: '原木',
    stone: '石塊',
    iron: '鐵礦',
    coal: '煤炭',
    gold: '金礦',
    food: '糧食',
    water: '淡水',
  };
  for (const [k, need] of Object.entries(req.requiredTreasury) as Array<[keyof CivilizationTreasury, number]>) {
    const have = c.treasury[k] ?? 0;
    checks.push({
      key: `treasury_${k}`,
      label: `國庫奉獻 ${treasuryLabels[k]} ${have} / ${need}`,
      met: have >= need,
    });
  }

  return {
    canAdvance: checks.every((item) => item.met),
    nextEra,
    nextEraName: nextMeta.name,
    checks,
  };
}

export interface ProfessionMeta {
  id: Exclude<ProfessionId, 'none'>;
  name: string;
  badge: string;
  color: string;
  summary: string;
  gatherBonus: number;
  miningBonus: number;
  combatBonus: number;
  maxHpBonus: number;
  craftStepBonus: number;
  sailSpeedBonus: number;
  hungerDrainMultiplier: number;
  scholarEraTickBonus: number;
}

export const PROFESSION_DEFINITIONS: Record<Exclude<ProfessionId, 'none'>, ProfessionMeta> = {
  farmer: {
    id: 'farmer',
    name: '農民',
    badge: '農',
    color: '#52B788',
    summary: '食材與草木採收 +2，飢餓消耗 -25%，每 20 秒產出額外農獲，保障全島糧食安全。',
    gatherBonus: 2,
    miningBonus: 0,
    combatBonus: 0,
    maxHpBonus: 10,
    craftStepBonus: 0,
    sailSpeedBonus: 0,
    hungerDrainMultiplier: 0.75,
    scholarEraTickBonus: 1,
  },
  soldier: {
    id: 'soldier',
    name: '士兵',
    badge: '兵',
    color: '#E05A47',
    summary: '生命上限提升至 135、近戰傷害 +16、島嶼防禦與出海攻島戰力大幅提升！',
    gatherBonus: 0,
    miningBonus: 0,
    combatBonus: 16,
    maxHpBonus: 35,
    craftStepBonus: 0,
    sailSpeedBonus: 15,
    hungerDrainMultiplier: 1.0,
    scholarEraTickBonus: 1,
  },
  craftsman: {
    id: 'craftsman',
    name: '工匠鐵匠',
    badge: '匠',
    color: '#F59E0B',
    summary: '開鑿鐵/煤/金礦產量 +2，木屋／造船施工進度大幅加速，建造技能經驗提升。',
    gatherBonus: 0,
    miningBonus: 2,
    combatBonus: 6,
    maxHpBonus: 15,
    craftStepBonus: 25,
    sailSpeedBonus: 10,
    hungerDrainMultiplier: 1.0,
    scholarEraTickBonus: 2,
  },
  scholar: {
    id: 'scholar',
    name: '學者',
    badge: '學',
    color: '#60A5FA',
    summary: '持續為部落貢獻雙倍歷史科技積累，理智回復強化，推動時代躍進！',
    gatherBonus: 1,
    miningBonus: 0,
    combatBonus: 0,
    maxHpBonus: 0,
    craftStepBonus: 10,
    sailSpeedBonus: 0,
    hungerDrainMultiplier: 0.9,
    scholarEraTickBonus: 4,
  },
  sailor: {
    id: 'sailor',
    name: '水手領航員',
    badge: '航',
    color: '#38BDF8',
    summary: '駕船航速 +85、海上補給消耗減半，率領艦隊攻佔無人島與海戰掠奪額外收益！',
    gatherBonus: 1,
    miningBonus: 1,
    combatBonus: 8,
    maxHpBonus: 15,
    craftStepBonus: 10,
    sailSpeedBonus: 85,
    hungerDrainMultiplier: 0.85,
    scholarEraTickBonus: 2,
  },
};

export function canSelectProfession(era: EraId, role: PlayerRole): { ok: boolean; reason?: string } {
  if (role !== 'adult') {
    return { ok: false, reason: '必須長大成為成年人才能選擇社會分工！' };
  }
  if (getEraIndex(era) < getEraIndex('feudal')) {
    return { ok: false, reason: '人類文明需發展至「封建社會」才開放農民、士兵等社會分工！' };
  }
  return { ok: true };
}

export interface ShipSpec {
  tier: 1 | 2 | 3;
  name: string;
  requiredEra: EraId;
  requiredShipyard: number;
  cost: Partial<Inventory>;
  speed: number;
  fleetPower: number;
  description: string;
}

export const SHIP_DEFINITIONS: Record<1 | 2 | 3, ShipSpec> = {
  1: {
    tier: 1,
    name: '遠洋木帆船',
    requiredEra: 'feudal',
    requiredShipyard: 1,
    cost: { wood: 14, grass: 6, iron: 4 },
    speed: 280,
    fleetPower: 35,
    description: '封建時代木製三桅帆船，可乘風破浪航向無人島或攻佔敵方島嶼。',
  },
  2: {
    tier: 2,
    name: '蒸汽鐵甲艦',
    requiredEra: 'industrial',
    requiredShipyard: 2,
    cost: { wood: 12, iron: 14, coal: 10 },
    speed: 350,
    fleetPower: 80,
    description: '工業時代燃煤鐵甲戰艦，抗風浪且配備艦砲，大幅提升海上遠征戰力。',
  },
  3: {
    tier: 3,
    name: '現代驅逐艦',
    requiredEra: 'modern',
    requiredShipyard: 3,
    cost: { iron: 18, coal: 12, gold: 8 },
    speed: 440,
    fleetPower: 150,
    description: '現代鋼鐵遠洋主力戰艦，航速極快且具壓倒性制海權火力！',
  },
};

export function canBuildShip(
  era: EraId,
  shipyardLevel: number,
  currentShipTier: ShipTier,
  tier: 1 | 2 | 3
): { ok: boolean; reason?: string } {
  const spec = SHIP_DEFINITIONS[tier];
  if (getEraIndex(era) < getEraIndex(spec.requiredEra)) {
    return {
      ok: false,
      reason: `建造「${spec.name}」需先推進文明至「${ERA_DEFINITIONS[spec.requiredEra].name}」`,
    };
  }
  if (shipyardLevel < spec.requiredShipyard) {
    return {
      ok: false,
      reason: `需先建造「海岸造船塢 Lv.${spec.requiredShipyard}」`,
    };
  }
  if (currentShipTier >= tier) {
    return {
      ok: false,
      reason: `你已經擁有「${SHIP_DEFINITIONS[currentShipTier as 1 | 2 | 3].name}」或更高階艦船！`,
    };
  }
  return { ok: true };
}

export function computePlayerAttackDamage(
  player: Pick<Player, 'hasSpear' | 'hasAxe' | 'hasGoldenGear' | 'role' | 'skills' | 'profession'>,
  season: SeasonId = 'breeze',
  era: EraId = 'primitive'
): number {
  const envMult = SEASON_DEFINITIONS[season]?.combatDamageMultiplier ?? 1;
  if (player.role === 'baby') return Math.round(8 * envMult);
  const miningLv = player.skills?.mining?.level ?? 1;
  let base = 12;
  if (miningLv >= 5 && player.hasGoldenGear) base = 65;
  else if (player.hasGoldenGear) base = 50;
  else if (player.hasSpear) base = 34;
  else if (player.hasAxe) base = 22;

  const profBonus =
    player.profession && player.profession !== 'none'
      ? PROFESSION_DEFINITIONS[player.profession].combatBonus
      : 0;
  const eraBonus = ERA_DEFINITIONS[era]?.combatBonus ?? 0;

  return Math.round((base + profBonus + eraBonus) * envMult);
}

export function computePlayerFleetPower(player: Player, era: EraId, navalBonusPct = 0): number {
  const shipSpec = player.shipTier > 0 ? SHIP_DEFINITIONS[player.shipTier as 1 | 2 | 3] : null;
  const shipPower = shipSpec?.fleetPower ?? 0;
  const combatPower = computePlayerAttackDamage(player, 'breeze', era);
  const skillSum =
    (player.skills?.mining?.level ?? 1) * 4 +
    (player.skills?.crafting?.level ?? 1) * 3;
  const sailorBonus = player.profession === 'sailor' ? 22 : player.profession === 'soldier' ? 18 : 0;
  const base = shipPower + combatPower + skillSum + sailorBonus;
  return Math.round(base * (1 + Math.max(0, navalBonusPct) / 100));
}

export function computeIslandDefensePower(island: Pick<IslandState, 'structures' | 'civilization' | 'players'>): number {
  const s = island.structures;
  const eraIdx = getEraIndex(island.civilization.era);
  const soldiers = Object.values(island.players).filter((p) => p.alive && p.profession === 'soldier').length;
  const adults = Object.values(island.players).filter((p) => p.alive && p.role === 'adult').length;
  const shipDefense = Object.values(island.players).reduce(
    (sum, p) => sum + (p.shipTier > 0 ? Math.round(SHIP_DEFINITIONS[p.shipTier as 1 | 2 | 3].fleetPower * 0.45) : 0),
    0
  );
  const feudal = island.civilization.feudal;
  const feudalOrder = feudal?.order;
  const talentBonuses = computeTalentBonuses(island.civilization.talentMarket);
  const milSummary = computeMilitarySummary(feudal, talentBonuses.warPct);
  const customDefensePct = computeCustomDeptBonuses(feudal?.customDepartments ?? []).defensePct;
  const techMilPct = getTechBonuses(feudal?.techLevels).militaryPowerPct;
  const wallDefense = (feudalOrder?.wallLevel ?? 0) * 28;
  const armyDefense = Math.max((feudalOrder?.armyCount ?? 0) * 10, milSummary.defensePower);
  const drillDefense = feudal?.government?.armyDrillBonus ?? 0;
  const fortressDefense = (feudal?.fortresses ?? []).reduce(
    (sum, ft) => sum + ft.defenseBonus + ft.garrison * 8,
    0
  );
  const cityDefense = (feudal?.cities ?? []).reduce((sum, ct) => sum + ct.defenseBonus, 0);
  const base =
    25 +
    s.shelterLevel * 18 +
    (s.lighthouseBuilt ? 25 : 0) +
    s.shipyardLevel * 10 +
    eraIdx * 16 +
    soldiers * 24 +
    adults * 8 +
    shipDefense +
    wallDefense +
    armyDefense +
    drillDefense +
    fortressDefense +
    cityDefense;
  const policyMult =
    feudal?.government?.provinces?.menxiaStatus === 'approved' &&
    feudal?.government?.provinces?.zhongshuDraft === 'martial_wall'
      ? 1.12
      : 1.0;
  const rebellionPenalty = feudal?.activeRebellion ? Math.max(0.5, 1 - feudal.activeRebellion.defensePenaltyPct / 100) : 1.0;
  const riotMult = feudal?.riotActive ? 0.75 : 1.0;
  return Math.round(
    base *
      (1 + (talentBonuses.militaryPct + talentBonuses.warPct + customDefensePct + techMilPct) / 100) *
      policyMult *
      riotMult *
      rebellionPenalty
  );
}

export function resolveNavalExpedition(attackPower: number, defensePower: number): {
  victory: boolean;
  ratio: number;
  damageTaken: number;
} {
  const ratio = attackPower / Math.max(1, defensePower);
  const victory = ratio >= 1;
  const damageTaken = victory ? Math.max(5, Math.round(22 / Math.max(1, ratio))) : 28;
  return { victory, ratio: Number(ratio.toFixed(2)), damageTaken };
}

/**
 * Gentle Hunger/Thirst decay designed so the game focuses on Skill Progression & Civilization History
 * rather than punishing starvation micromanagement.
 */
export function applySurvivalDecay(
  player: Player,
  dtSeconds: number,
  phase: 'day' | 'dusk' | 'night',
  nearCampfire: boolean,
  nearShelter: boolean,
  nearSpouse = false,
  season: SeasonId = 'breeze',
  biome: BiomeId = 'meadow'
): Player {
  if (!player.alive) return player;

  const profMeta =
    player.profession && player.profession !== 'none' ? PROFESSION_DEFINITIONS[player.profession] : null;
  const profHungerMult = profMeta?.hungerDrainMultiplier ?? 1.0;

  // Snow increases mild warmth hunger drain unless near campfire/shelter; Desert increases thirst drain
  const biomeHungerMult = biome === 'snow' && !nearCampfire && !nearShelter ? 1.2 : 1.0;
  const biomeThirstMult = biome === 'desert' ? 1.25 : 1.0;

  const hungerMult = (season === 'frost' && !nearCampfire && !nearShelter ? 1.15 : 1.0) * profHungerMult * biomeHungerMult;
  const thirstMult =
    (season === 'sunblaze' ? 1.2 : season === 'monsoon' ? 0.75 : 1.0) *
    biomeThirstMult *
    (player.isSailing && player.profession === 'sailor' ? 0.55 : 1.0);
  const hungerRate = (player.role === 'baby' ? 0.06 : 0.08) * hungerMult;
  const thirstRate = (player.role === 'baby' ? 0.07 : 0.09) * thirstMult;
  const energyDrain = nearCampfire || nearShelter ? -2.2 : -0.35;

  const hunger = Math.max(0, player.hunger - hungerRate * dtSeconds);
  const thirst = Math.max(0, player.thirst - thirstRate * dtSeconds);
  const energy = Math.max(0, Math.min(100, player.energy - energyDrain * dtSeconds));

  let hasTorch = player.hasTorch;
  let torchFuel = player.torchFuel;
  if (hasTorch && (phase === 'night' || phase === 'dusk')) {
    torchFuel = Math.max(0, torchFuel - dtSeconds * 0.7);
    if (torchFuel === 0) hasTorch = false;
  }

  const hasLight = nearCampfire || nearShelter || hasTorch || phase !== 'night';

  let sanityDelta = 0;
  if (phase === 'dusk') sanityDelta -= 0.25 * dtSeconds;
  if (phase === 'night') sanityDelta -= hasLight ? 0.08 : 1.1 * dtSeconds;
  if (nearCampfire) sanityDelta += 0.8 * dtSeconds;
  if (player.hasGarland) sanityDelta += 0.7 * dtSeconds;
  if (nearSpouse) sanityDelta += 0.55 * dtSeconds;
  const sanity = Math.max(0, Math.min(100, player.sanity + sanityDelta));

  let inDarknessSeconds = hasLight ? 0 : player.inDarknessSeconds + dtSeconds;

  let hpDelta = 0;
  if (hunger <= 0) hpDelta -= 0.7 * dtSeconds;
  if (thirst <= 0) hpDelta -= 0.8 * dtSeconds;
  if (!hasLight && inDarknessSeconds >= 6) {
    hpDelta -= 10 * dtSeconds;
    inDarknessSeconds = 2;
  }
  if (hunger > 35 && thirst > 35 && sanity > 25 && hasLight) {
    hpDelta += 0.5 * dtSeconds;
  }

  const hp = Math.max(0, Math.min(player.maxHp, player.hp + hpDelta));
  const alive = hp > 0;

  return {
    ...player,
    hunger,
    thirst,
    energy,
    sanity,
    hasTorch,
    torchFuel,
    inDarknessSeconds,
    hp,
    alive,
  };
}

export function createInitialResources(): ResourceNode[] {
  const nodes: ResourceNode[] = [];
  let idx = 1;

  const pushNode = (kind: ResourceKind, x: number, y: number, amount: number, allowOutpost = false) => {
    let px = Math.round(x);
    let py = Math.round(y);
    if (!allowOutpost && kind !== 'spring' && getTerrainAt(px, py) === 'lagoon') {
      px = Math.round(ISLAND_CENTER_X - 180 + (idx % 5) * 35);
      py = Math.round(ISLAND_CENTER_Y - 240 + (idx % 3) * 40);
    }
    nodes.push({
      id: `node-${idx++}`,
      kind,
      x: px,
      y: py,
      amount,
      maxAmount: amount,
      respawnAt: 0,
    });
  };

  const sampleAt = (theta: number, rScale: number) => {
    const factor = getCoastFactor(theta);
    return {
      x: ISLAND_CENTER_X + Math.cos(theta) * ISLAND_RADIUS_X * factor * rScale,
      y: ISLAND_CENTER_Y + Math.sin(theta) * ISLAND_RADIUS_Y * factor * rScale,
    };
  };

  // 1. Central Starting Meadow Hub (safe starter trees, berries, flowers, carrots, saplings, flint)
  for (let i = 0; i < 24; i++) {
    const theta = (i / 24) * Math.PI * 2 + 0.14;
    const rScale = 0.13 + (i % 3) * 0.045;
    const pos = sampleAt(theta, rScale);
    const kind: ResourceKind =
      i % 6 === 0
        ? 'tree'
        : i % 6 === 1
          ? 'berry'
          : i % 6 === 2
            ? 'carrot'
            : i % 6 === 3
              ? 'flower'
              : i % 6 === 4
                ? 'flint_deposit'
                : 'sapling';
    pushNode(kind, pos.x, pos.y, kind === 'tree' ? 6 : 4);
  }

  // 2. Perlin-Biome-Driven Continental Scatter across Snow, Desert, Marsh, Forest, Rocky, Savanna
  for (let i = 0; i < 210; i++) {
    const theta = ((i * 2.399963) % (Math.PI * 2)); // golden-angle quasi-uniform spiral
    const rScale = 0.25 + Math.sqrt((i + 1) / 210) * 0.51;
    const pos = sampleAt(theta, rScale);
    const biome = getBiomeAt(pos.x, pos.y);
    let kind: ResourceKind = 'tree';
    let amount = 5;

    if (biome === 'snow') {
      kind = i % 4 === 0 ? 'ice_glacier' : i % 4 === 1 ? 'iron_vein' : i % 4 === 2 ? 'tree' : 'flint_deposit';
      amount = kind === 'ice_glacier' || kind === 'iron_vein' ? 6 : 5;
    } else if (biome === 'desert') {
      kind = i % 4 === 0 ? 'cactus' : i % 4 === 1 ? 'coal_vein' : i % 4 === 2 ? 'gold_vein' : 'iron_vein';
      amount = kind === 'cactus' ? 4 : 6;
    } else if (biome === 'marsh') {
      kind = i % 4 === 0 || i % 4 === 1 ? 'reeds' : i % 4 === 2 ? 'coal_vein' : 'mushroom';
      amount = kind === 'coal_vein' ? 6 : 4;
    } else if (biome === 'rocky') {
      kind = i % 4 === 0 ? 'iron_vein' : i % 4 === 1 ? 'gold_vein' : i % 4 === 2 ? 'coal_vein' : 'rock';
      amount = 6;
    } else if (biome === 'forest') {
      kind = i % 5 === 0 || i % 5 === 1 ? 'tree' : i % 5 === 2 ? 'mushroom' : i % 5 === 3 ? 'berry' : 'sapling';
      amount = kind === 'tree' ? 7 : 4;
    } else if (biome === 'savanna') {
      kind = i % 5 === 0 || i % 5 === 1 ? 'grass_tuft' : i % 5 === 2 ? 'carrot' : i % 5 === 3 ? 'flower' : 'rock';
      amount = 5;
    } else {
      kind = i % 3 === 0 ? 'berry' : i % 3 === 1 ? 'tree' : 'flower';
      amount = 5;
    }

    pushNode(kind, pos.x, pos.y, amount);
  }

  // 3. Guaranteed Starter Iron/Coal/Cactus/Ice deposits near outer ring of Meadow so progression is always discoverable
  for (const [theta, r, kind] of [
    [-1.4, 0.36, 'ice_glacier'],
    [-1.1, 0.34, 'iron_vein'],
    [0.2, 0.36, 'iron_vein'],
    [0.5, 0.38, 'coal_vein'],
    [1.6, 0.36, 'coal_vein'],
    [1.9, 0.38, 'reeds'],
    [2.3, 0.36, 'cactus'],
    [0.9, 0.42, 'cactus'],
  ] as const) {
    const pos = sampleAt(theta, r);
    pushNode(kind, pos.x, pos.y, 5);
  }

  // 4. Tropical Coastal Ring (Coconut Palms, Coastal Fish, Surface Flint)
  for (let i = 0; i < 36; i++) {
    const theta = (i / 36) * Math.PI * 2 + 0.09;
    const pos = sampleAt(theta, i % 2 === 0 ? 0.84 : 0.91);
    pushNode(i % 3 === 0 ? 'flint_deposit' : 'coconut', pos.x, pos.y, 5);
  }

  for (let i = 0; i < 20; i++) {
    const theta = (i / 20) * Math.PI * 2 + 0.18;
    const pos = sampleAt(theta, 0.96);
    pushNode('fish', pos.x, pos.y, 5);
  }

  // 5. Twin Freshwater Oasis Springs
  pushNode('spring', EAST_LAGOON.x - 55, EAST_LAGOON.y + 18, 99);
  pushNode('spring', EAST_LAGOON.x + 65, EAST_LAGOON.y - 22, 99);
  pushNode('spring', WEST_OASIS.x - 45, WEST_OASIS.y - 16, 99);
  pushNode('spring', WEST_OASIS.x + 55, WEST_OASIS.y + 20, 99);

  // 6. Rich Uninhabited Satellite Islands Resource Deposits (for Naval Settlers!)
  for (const op of OUTPOST_TEMPLATES) {
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * Math.PI * 2;
      const rx = op.x + Math.cos(a) * (op.rx * 0.48);
      const ry = op.y + Math.sin(a) * (op.ry * 0.48);
      const kind: ResourceKind =
        op.biome === 'snow'
          ? j % 2 === 0
            ? 'ice_glacier'
            : 'iron_vein'
          : op.biome === 'desert'
            ? j % 2 === 0
              ? 'gold_vein'
              : 'cactus'
            : j % 2 === 0
              ? 'coal_vein'
              : 'reeds';
      pushNode(kind, rx, ry, 7, true);
    }
  }

  // 7. Frontier Continents Resource Deposits (for multi-city expansion & farming)
  for (const reg of FRONTIER_REGIONS) {
    for (let j = 0; j < 28; j++) {
      const a = (j / 28) * Math.PI * 2 + 0.17;
      const dist = 0.28 + ((j * 17) % 52) / 100;
      const rx = reg.x + Math.cos(a) * reg.rx * dist;
      const ry = reg.y + Math.sin(a) * reg.ry * dist;
      const kind: ResourceKind =
        reg.id === 'east_plain'
          ? (['tree', 'berry', 'carrot', 'grass_tuft', 'flower', 'rock'] as ResourceKind[])[j % 6]
          : reg.id === 'south_ridge'
            ? (['rock', 'iron_vein', 'coal_vein', 'gold_vein', 'flint_deposit', 'tree'] as ResourceKind[])[j % 6]
            : (['tree', 'coconut', 'gold_vein', 'berry', 'rock', 'iron_vein'] as ResourceKind[])[j % 6];
      pushNode(kind, rx, ry, kind.includes('vein') || kind === 'rock' ? 7 : 5, true);
    }
  }

  return nodes;
}

export function ensureFrontierResources(island: Pick<IslandState, 'resources'>): void {
  const hasFrontier = island.resources.some((r) => r.x > 6900 || r.y > 5400);
  if (hasFrontier) return;
  let nextIdx = island.resources.length + 1;
  for (const reg of FRONTIER_REGIONS) {
    for (let j = 0; j < 24; j++) {
      const a = (j / 24) * Math.PI * 2 + 0.21;
      const dist = 0.28 + ((j * 17) % 52) / 100;
      const rx = Math.round(reg.x + Math.cos(a) * reg.rx * dist);
      const ry = Math.round(reg.y + Math.sin(a) * reg.ry * dist);
      const kind: ResourceKind =
        reg.id === 'east_plain'
          ? (['tree', 'berry', 'carrot', 'grass_tuft', 'flower', 'rock'] as ResourceKind[])[j % 6]
          : reg.id === 'south_ridge'
            ? (['rock', 'iron_vein', 'coal_vein', 'gold_vein', 'flint_deposit', 'tree'] as ResourceKind[])[j % 6]
            : (['tree', 'coconut', 'gold_vein', 'berry', 'rock', 'iron_vein'] as ResourceKind[])[j % 6];
      island.resources.push({
        id: `node-frontier-${nextIdx++}`,
        kind,
        x: rx,
        y: ry,
        amount: kind.includes('vein') || kind === 'rock' ? 7 : 5,
        maxAmount: kind.includes('vein') || kind === 'rock' ? 7 : 5,
        respawnAt: 0,
      });
    }
  }
}

export function createInitialEnemies(): Enemy[] {
  const enemies: Enemy[] = [];
  let idx = 1;
  const addEnemy = (kind: Enemy['kind'], theta: number, rScale: number, hp: number) => {
    const factor = getCoastFactor(theta);
    const x = Math.round(ISLAND_CENTER_X + Math.cos(theta) * ISLAND_RADIUS_X * factor * rScale);
    const y = Math.round(ISLAND_CENTER_Y + Math.sin(theta) * ISLAND_RADIUS_Y * factor * rScale);
    enemies.push({
      id: `enemy-${kind}-${idx++}`,
      kind,
      x,
      y,
      homeX: x,
      homeY: y,
      hp,
      maxHp: hp,
      lastHitAt: 0,
      respawnAt: 0,
    });
  };

  for (const [theta, r] of [
    [-2.05, 0.56],
    [-1.68, 0.64],
    [-1.32, 0.52],
    [-0.92, 0.62],
    [-0.62, 0.48],
    [-1.85, 0.42],
  ] as const) {
    addEnemy('spider', theta, r, 60);
  }

  for (const [theta, r] of [
    [2.65, 0.52],
    [2.82, 0.58],
    [3.12, 0.48],
    [-2.78, 0.56],
  ] as const) {
    addEnemy('beefalo', theta, r, 160);
  }

  for (const [theta, r] of [
    [-0.08, 0.56],
    [0.42, 0.62],
    [0.88, 0.52],
  ] as const) {
    addEnemy('tallbird', theta, r, 110);
  }

  for (const [theta, r] of [
    [1.38, 0.54],
    [1.76, 0.62],
    [2.12, 0.5],
  ] as const) {
    addEnemy('tentacle', theta, r, 130);
  }

  for (const [theta, r] of [
    [-2.45, 0.68],
    [0.25, 0.42],
    [2.45, 0.66],
    [-0.45, 0.7],
  ] as const) {
    addEnemy('hound', theta, r, 75);
  }

  for (const [theta, r] of [
    [0.5, 0.9],
    [1.55, 0.89],
    [2.9, 0.91],
    [-1.4, 0.9],
    [-0.35, 0.88],
  ] as const) {
    addEnemy('crab', theta, r, 40);
  }

  return enemies;
}

export const SLAVE_WORKFLOW_DEFINITIONS: Record<
  SlaveWorkflowId,
  {
    id: SlaveWorkflowId;
    name: string;
    shortLabel: string;
    description: string;
    accentColor: string;
  }
> = {
  gathering: {
    id: 'gathering',
    name: '自動循環採集',
    shortLabel: '採集優先',
    description: '產出：原木、石塊、少量糧食與鐵礦（不產淡水）；總產出一半入背包、一半入國庫。',
    accentColor: '#86EFAC',
  },
  repair: {
    id: 'repair',
    name: '自動修補建築物',
    shortLabel: '修繕維護',
    description: '產出：修補木屋進度並補充營火燃料（不產木石、糧食或淡水）。',
    accentColor: '#F6C445',
  },
  storage: {
    id: 'storage',
    name: '自動儲存物資',
    shortLabel: '儲備歸庫',
    description: '產出：糧食、淡水與鐵礦（不產原木與石塊）；總產出一半入背包、一半入國庫。',
    accentColor: '#7DD3FC',
  },
};

export interface SlaveEfficiencyReport {
  workflow: SlaveWorkflowId;
  slaves: number;
  seniorOverseers: number;
  seniorCapacity: number;
  managedBaseSlaves: number;
  officerMultiplier: number;
  seniorMultiplier: number;
  seasonMultiplier: number;
  woodPerCycle: number;
  stonePerCycle: number;
  foodPerCycle: number;
  waterPerCycle: number;
  ironPerCycle: number;
  repairPerCycle: number;
  campfireFuelPerCycle: number;
  eraProgressPerCycle: number;
  efficiencyScore: number;
  headline: string;
  talentBonusPct?: number;
  talentBonusNote?: string;
}

export function getNextSeniorOverseerRequirement(seniorOverseers: number): {
  requiredTasks: number;
  requiredKnowledge: number;
} {
  const count = Math.max(0, Math.floor(seniorOverseers));
  return {
    requiredTasks: (count + 1) * 3,
    requiredKnowledge: 10 + count * 10,
  };
}

export function canUpgradeSlaveToSeniorOverseer(
  civ: Pick<CivilizationState, 'slaves' | 'seniorOverseers' | 'slaveTasksCompleted' | 'knowledgePoints'>
): { ok: boolean; reason?: string; requiredTasks: number; requiredKnowledge: number } {
  const { requiredTasks, requiredKnowledge } = getNextSeniorOverseerRequirement(civ.seniorOverseers);
  if (civ.slaves <= 0) {
    return { ok: false, reason: '尚未擁有任何奴隸，無法晉升高級督導', requiredTasks, requiredKnowledge };
  }
  if (civ.slaves <= civ.seniorOverseers) {
    return {
      ok: false,
      reason: '所有現有奴隸皆已是「高級督導」，請先買入更多基礎奴隸',
      requiredTasks,
      requiredKnowledge,
    };
  }
  if (civ.slaveTasksCompleted < requiredTasks) {
    return {
      ok: false,
      reason: `需完成 ${requiredTasks} 次奴隸任務（目前 ${civ.slaveTasksCompleted}/${requiredTasks}）`,
      requiredTasks,
      requiredKnowledge,
    };
  }
  if (civ.knowledgePoints < requiredKnowledge) {
    return {
      ok: false,
      reason: `知識點數不足，需 ${requiredKnowledge} 點（目前 ${civ.knowledgePoints} 點）`,
      requiredTasks,
      requiredKnowledge,
    };
  }
  return { ok: true, requiredTasks, requiredKnowledge };
}

export function computeSlaveEfficiency(
  slaves: number,
  workflow: SlaveWorkflowId,
  season: SeasonId,
  hasOfficer: boolean,
  seniorOverseers = 0,
  focusResource: SlaveFocusResource = 'all',
  talentBonuses?: {
    agriculturePct?: number;
    miningPct?: number;
    buildingPct?: number;
    fisheryPct?: number;
    sciencePct?: number;
  }
): SlaveEfficiencyReport {
  const count = Math.max(0, Math.floor(slaves));
  const seniors = Math.min(count, Math.max(0, Math.floor(seniorOverseers)));
  const baseSlaves = Math.max(0, count - seniors);
  const seniorCapacity = seniors * 4;
  const managedBaseSlaves = Math.min(baseSlaves, seniorCapacity);
  const officerMultiplier = hasOfficer ? 1.25 : 1.0;
  const seniorMultiplier = 1 + seniors * 0.35 + (managedBaseSlaves > 0 ? managedBaseSlaves * 0.05 : 0);
  const seasonMultiplier = SEASON_DEFINITIONS[season]?.respawnMultiplier ?? 1.0;
  const scale = count * officerMultiplier * seniorMultiplier * seasonMultiplier;

  let woodPerCycle = workflow === 'gathering' ? Math.round(scale * 2.5) : Math.round(scale * 0.5);
  let stonePerCycle = workflow === 'gathering' ? Math.round(scale * 1.6) : 0;
  let foodPerCycle = workflow === 'storage' ? Math.round(scale * 2.5) : Math.round(scale * 0.4);
  let waterPerCycle = workflow === 'storage' ? Math.round(scale * 2.0) : 0;
  let ironPerCycle = workflow === 'storage' ? Math.floor(scale * 0.9) : workflow === 'gathering' ? Math.floor(scale * 0.4) : 0;

  if (focusResource === 'food') {
    foodPerCycle = Math.max(foodPerCycle, Math.round(scale * 3.2));
  } else if (focusResource === 'wood') {
    woodPerCycle = Math.max(woodPerCycle, Math.round(scale * 3.4));
  } else if (focusResource === 'stone') {
    stonePerCycle = Math.max(stonePerCycle, Math.round(scale * 2.6));
  } else if (focusResource === 'water') {
    waterPerCycle = Math.max(waterPerCycle, Math.round(scale * 2.8));
  } else if (focusResource === 'iron') {
    ironPerCycle = Math.max(ironPerCycle, Math.max(1, Math.round(scale * 1.4)));
  }

  let repairPerCycle = workflow === 'repair' ? Math.round(scale * 4) : seniors > 0 ? Math.round(seniors * 2) : 0;
  let campfireFuelPerCycle = workflow === 'repair' ? Math.round(scale * 6) : 0;
  let eraProgressPerCycle =
    workflow === 'gathering' ? Math.round(scale * 2.5) : workflow === 'repair' ? Math.round(scale * 2) : Math.round(scale * 1.5);

  // Stack real Talent Department Director bonuses cleanly ON TOP of existing officer & overseer multipliers
  const agriPct = Math.max(0, talentBonuses?.agriculturePct ?? 0);
  const minePct = Math.max(0, talentBonuses?.miningPct ?? 0);
  const buildPct = Math.max(0, talentBonuses?.buildingPct ?? 0);
  const fishPct = Math.max(0, talentBonuses?.fisheryPct ?? 0);
  const sciPct = Math.max(0, talentBonuses?.sciencePct ?? 0);

  if (minePct > 0) {
    const mMult = 1 + minePct / 100;
    woodPerCycle = Math.round(woodPerCycle * mMult);
    stonePerCycle = Math.round(stonePerCycle * mMult);
    ironPerCycle = Math.round(ironPerCycle * mMult);
  }
  if (agriPct > 0 || fishPct > 0) {
    foodPerCycle = Math.round(foodPerCycle * (1 + (agriPct + Math.round(fishPct * 0.5)) / 100));
  }
  if (fishPct > 0) {
    waterPerCycle = Math.round(waterPerCycle * (1 + fishPct / 100));
  }
  if (buildPct > 0) {
    const bMult = 1 + buildPct / 100;
    repairPerCycle = Math.round(repairPerCycle * bMult);
    campfireFuelPerCycle = Math.round(campfireFuelPerCycle * bMult);
  }
  if (sciPct > 0) {
    eraProgressPerCycle = Math.round(eraProgressPerCycle * (1 + sciPct / 100));
  }

  const talentNoteParts = [
    agriPct > 0 ? `農業+${agriPct}%` : '',
    minePct > 0 ? `採礦+${minePct}%` : '',
    buildPct > 0 ? `建造+${buildPct}%` : '',
    fishPct > 0 ? `漁業+${fishPct}%` : '',
    sciPct > 0 ? `科學+${sciPct}%` : '',
  ].filter(Boolean);
  const totalTalentBonusPct = agriPct + minePct + buildPct + fishPct + sciPct;
  const talentBonusNote = talentNoteParts.join(' · ');

  const efficiencyScore = count === 0 ? 0 : Math.round(100 * officerMultiplier * seniorMultiplier * seasonMultiplier);
  const headline =
    count === 0
      ? '尚未配置奴隸勞動力'
      : focusResource === 'food'
        ? `專注採果 +${foodPerCycle} · 原木 +${woodPerCycle} · 文明 +${eraProgressPerCycle} / 週期`
        : workflow === 'gathering'
          ? `原木 +${woodPerCycle} · 石塊 +${stonePerCycle} · 文明 +${eraProgressPerCycle} / 週期`
          : workflow === 'repair'
            ? `建築修補 +${repairPerCycle}% · 營火 +${campfireFuelPerCycle}s / 週期`
            : `糧食 +${foodPerCycle} · 淡水 +${waterPerCycle} · 鐵礦 +${ironPerCycle} / 週期`;

  return {
    workflow,
    slaves: count,
    seniorOverseers: seniors,
    seniorCapacity,
    managedBaseSlaves,
    officerMultiplier,
    seniorMultiplier,
    seasonMultiplier,
    woodPerCycle,
    stonePerCycle,
    foodPerCycle,
    waterPerCycle,
    ironPerCycle,
    repairPerCycle,
    campfireFuelPerCycle,
    eraProgressPerCycle,
    efficiencyScore,
    headline,
    talentBonusPct: totalTalentBonusPct,
    talentBonusNote,
  };
}

export interface IslandShortageItem {
  key: keyof CivilizationTreasury;
  label: string;
  current: number;
  target: number;
  severity: 'critical' | 'warning';
}

export interface IslandShortageAnalysis {
  shortages: IslandShortageItem[];
  missingStructures: Array<{ action: CraftAction; label: string }>;
  recommendedWorkflow: SlaveWorkflowId;
  recommendedCraft: CraftAction | null;
  summaryText: string;
}

export function analyzeIslandShortages(
  island: Pick<IslandState, 'civilization' | 'structures' | 'environment' | 'players'>
): IslandShortageAnalysis {
  const c = island.civilization;
  const s = island.structures;
  const eraReq = ERA_DEFINITIONS[c.era];
  const treasuryLabels: Record<keyof CivilizationTreasury, string> = {
    wood: '原木',
    stone: '石塊',
    iron: '鐵礦',
    coal: '煤炭',
    gold: '金礦',
    food: '糧食',
    water: '淡水',
  };

  const targets: Record<keyof CivilizationTreasury, number> = {
    wood: Math.max(12, eraReq.requiredTreasury.wood ?? 12),
    stone: Math.max(8, eraReq.requiredTreasury.stone ?? 8),
    iron: Math.max(6, eraReq.requiredTreasury.iron ?? 6),
    coal: Math.max(4, eraReq.requiredTreasury.coal ?? 4),
    gold: Math.max(4, eraReq.requiredTreasury.gold ?? 4),
    food: Math.max(10, eraReq.requiredTreasury.food ?? 10),
    water: Math.max(8, eraReq.requiredTreasury.water ?? 8),
  };

  const shortages: IslandShortageItem[] = [];
  for (const key of Object.keys(targets) as Array<keyof CivilizationTreasury>) {
    const current = c.treasury[key] ?? 0;
    const target = targets[key];
    if (current < target) {
      shortages.push({
        key,
        label: treasuryLabels[key],
        current,
        target,
        severity: current <= Math.floor(target * 0.35) ? 'critical' : 'warning',
      });
    }
  }
  shortages.sort((a, b) => a.current / a.target - b.current / b.target);

  const missingStructures: Array<{ action: CraftAction; label: string }> = [];
  if (!s.slaveCampBuilt) {
    missingStructures.push({ action: 'slave_camp', label: '奴隸所 (每島限 1 座)' });
  }
  if (s.shelterLevel < 3) {
    missingStructures.push({ action: 'shelter', label: `部落木屋 Lv.${s.shelterLevel + 1}` });
  }
  if (!s.campfireLit && !s.lighthouseBuilt) {
    missingStructures.push({ action: 'campfire', label: '營火點燃' });
  }
  if (s.waterCollectorLevel < 2) {
    missingStructures.push({ action: 'water_collector', label: `集水器 Lv.${s.waterCollectorLevel + 1}` });
  }
  if (!s.scienceBuilt) {
    missingStructures.push({ action: 'science_machine', label: '科學機器' });
  }
  if (s.shipyardLevel < 2) {
    missingStructures.push({ action: 'shipyard', label: `海岸造船塢 Lv.${s.shipyardLevel + 1}` });
  }

  let recommendedWorkflow: SlaveWorkflowId = 'gathering';
  const topShort = shortages[0];
  if (!s.campfireLit || s.shelterLevel < 2 || (s.shelterProgress > 0 && s.shelterProgress < 100)) {
    recommendedWorkflow = 'repair';
  } else if (
    topShort &&
    (topShort.key === 'food' || topShort.key === 'water' || topShort.key === 'iron')
  ) {
    recommendedWorkflow = 'storage';
  } else {
    recommendedWorkflow = 'gathering';
  }

  const recommendedCraft = missingStructures[0]?.action ?? null;
  const topShortLabel = shortages
    .slice(0, 2)
    .map((item) => `${item.label}(${item.current}/${item.target})`)
    .join('、');
  const buildHint = missingStructures[0] ? `優先建造「${missingStructures[0].label}」` : '基礎設施完善';
  const wfLabel = SLAVE_WORKFLOW_DEFINITIONS[recommendedWorkflow].name;
  const summaryText = topShortLabel
    ? `偵測短缺：${topShortLabel}；建議切換奴隸為【${wfLabel}】並${buildHint}。`
    : `國庫物資充裕，建議維持【${wfLabel}】並${buildHint}。`;

  return {
    shortages: shortages.slice(0, 4),
    missingStructures: missingStructures.slice(0, 3),
    recommendedWorkflow,
    recommendedCraft,
    summaryText,
  };
}

export function isNewPlayerEligibleForOfficer(
  player: Pick<Player, 'id' | 'role' | 'daysSurvived' | 'alive'>,
  civilization: Pick<CivilizationState, 'lordId'>
): { ok: boolean; reason?: string } {
  if (!player.alive) {
    return { ok: false, reason: '玩家目前已陣亡，需復活後才可任官' };
  }
  if (civilization.lordId && player.id === civilization.lordId) {
    return { ok: false, reason: '島主本人無需兼任官員，請提拔新玩家協助管理' };
  }
  if (player.daysSurvived > 2) {
    return { ok: false, reason: '僅限新玩家（登島 ≤ 2 天）可任命為官員協助管理' };
  }
  return { ok: true };
}

export interface IslandEconomyTrendPoint {
  dayLabel: string;
  day: number;
  isForecast: boolean;
  population: number;
  totalOutput: number;
  totalDemand: number;
  foodProduction: number;
  foodConsumption: number;
  foodReserve: number;
}

export interface IslandEconomyReport {
  population: number;
  adultCount: number;
  babyCount: number;
  slaveCount: number;
  dailyTotalOutput: number;
  dailyTotalDemand: number;
  dailyFoodOutput: number;
  dailyFoodDemand: number;
  netFoodBalance: number;
  totalFoodReserve: number;
  daysUntilFamine: number | null;
  crisisLevel: 'safe' | 'warning' | 'critical';
  verdictTitle: string;
  verdictDetail: string;
  trendSeries: IslandEconomyTrendPoint[];
}

export function computeIslandEconomyReport(
  island: Pick<IslandState, 'day' | 'civilization'> &
    Partial<Pick<IslandState, 'players' | 'structures' | 'environment' | 'outposts'>>
): IslandEconomyReport {
  const c = island.civilization;
  const players = Object.values(island.players ?? {}).filter((p) => p.alive);
  const adultCount = players.filter((p) => p.role === 'adult').length;
  const babyCount = players.filter((p) => p.role === 'baby').length;
  const population = players.length;
  const slaveCount = Math.max(0, c.slaves ?? 0);
  const season = island.environment?.season ?? 'breeze';
  const seasonMeta = SEASON_DEFINITIONS[season] ?? SEASON_DEFINITIONS.breeze;
  const hasOfficer = Boolean(c.officerId);

  const talentBonuses = computeTalentBonuses(c.talentMarket);
  const slaveEff = computeSlaveEfficiency(
    slaveCount,
    c.activeSlaveTask,
    season,
    hasOfficer,
    c.seniorOverseers ?? 0,
    c.aiFocusResource ?? 'all',
    talentBonuses
  );

  // Scale 20s cycle into daily (240s = 12 cycles, normalized for readable island balance)
  const slaveFoodPerDay = Math.round(slaveEff.foodPerCycle * 3);
  const slaveOtherPerDay = Math.round(
    (slaveEff.woodPerCycle + slaveEff.stonePerCycle + slaveEff.waterPerCycle + slaveEff.ironPerCycle) * 3
  );

  const farmerCount = players.filter((p) => p.profession === 'farmer').length;
  const fishTrapLv = island.structures?.fishTrapLevel ?? 0;
  const waterCollectorLv = island.structures?.waterCollectorLevel ?? 0;
  const crockPotBonus = island.structures?.crockPotBuilt ? 2 : 0;
  const monsoonFishBonus = season === 'monsoon' ? 1 : 0;
  const eraGatherBonus = ERA_DEFINITIONS[c.era]?.gatherBonus ?? 0;

  const trapFoodPerDay = Math.round(
    fishTrapLv * (2 + monsoonFishBonus) * Math.max(1, population) * (1 + talentBonuses.fisheryPct / 100)
  );
  const collectorWaterPerDay = Math.round(
    waterCollectorLv * (2 + monsoonFishBonus) * Math.max(1, population) * (1 + talentBonuses.fisheryPct / 100)
  );
  const farmerFoodPerDay = Math.round(farmerCount * 4 * (1 + talentBonuses.agriculturePct / 100));
  const forageFoodPerDay = Math.round(
    adultCount * (2.5 + eraGatherBonus * 0.5) * seasonMeta.respawnMultiplier * (1 + talentBonuses.agriculturePct / 100)
  );
  const forageMaterialPerDay = Math.round(adultCount * (3.5 + eraGatherBonus * 0.5) * (1 + talentBonuses.miningPct / 100));

  const outpostTributePerDay = (island.outposts ?? [])
    .filter((op) => op.ownerIslandId && !op.isIndependent)
    .reduce(
      (sum, op) =>
        sum +
        Math.round(op.tributeAmount * (op.taxRate > 1.2 ? 1.4 : 1.0) * (1 + talentBonuses.tradePct / 100)),
      0
    );

  const dailyFoodOutput = Math.max(
    0,
    slaveFoodPerDay + trapFoodPerDay + farmerFoodPerDay + forageFoodPerDay + (population > 0 ? crockPotBonus : 0)
  );
  const dailyTotalOutput = Math.max(
    dailyFoodOutput,
    dailyFoodOutput + slaveOtherPerDay + collectorWaterPerDay + forageMaterialPerDay + outpostTributePerDay
  );

  // Demand per day: adults consume ~3 food/day (higher in frost/sunblaze), babies ~1.5 food/day, slaves ~1.2 food/day
  const hungerMult = season === 'frost' ? 1.25 : season === 'sunblaze' ? 1.1 : 1.0;
  const thirstMult = season === 'sunblaze' ? 1.3 : season === 'monsoon' ? 0.85 : 1.0;
  const dailyFoodDemand = Math.max(
    0,
    Math.round((adultCount * 3 + babyCount * 1.5 + slaveCount * 1.2) * hungerMult)
  );
  const campfireCostPerDay =
    island.structures?.campfireLit && !island.structures?.lighthouseBuilt
      ? Math.round(3 * (seasonMeta.campfireDrainMultiplier ?? 1))
      : 0;
  const dailyTotalDemand = Math.max(
    dailyFoodDemand,
    dailyFoodDemand + Math.round((adultCount * 2.5 + babyCount * 1.2) * thirstMult) + campfireCostPerDay
  );

  const bagFood = players.reduce(
    (sum, p) => sum + (p.inventory?.food ?? 0) + (p.inventory?.cookedFood ?? 0) * 2,
    0
  );
  const totalFoodReserve = (c.treasury?.food ?? 0) + bagFood;
  const netFoodBalance = dailyFoodOutput - dailyFoodDemand;
  const daysUntilFamine =
    netFoodBalance >= 0
      ? null
      : Math.max(0, Math.round((totalFoodReserve / Math.max(1, Math.abs(netFoodBalance))) * 10) / 10);

  let crisisLevel: 'safe' | 'warning' | 'critical' = 'safe';
  let verdictTitle = '糧食產出穩健 · 供應充足';
  let verdictDetail = `目前每日糧食淨盈餘 +${netFoodBalance} 份，資源生產足以支撐 ${population} 名島民與 ${slaveCount} 名奴隸的日常消耗。`;

  if (netFoodBalance < 0 && (daysUntilFamine !== null && daysUntilFamine <= 3)) {
    crisisLevel = 'critical';
    verdictTitle = `🚨 糧食危機警報（約 ${daysUntilFamine} 天後耗盡）`;
    verdictDetail = `人口與奴隸每日消耗 ${dailyFoodDemand} 份糧食，但目前僅日產 ${dailyFoodOutput} 份（每日缺口 ${Math.abs(netFoodBalance)} 份）！建議立即建造海岸漁網、烹飪鍋或指派奴隸專注採果與儲存物資。`;
  } else if (netFoodBalance < 0 || totalFoodReserve < Math.max(6, dailyFoodDemand * 2)) {
    crisisLevel = 'warning';
    verdictTitle =
      daysUntilFamine !== null
        ? `⚠️ 糧食警戒（預估可撐 ${daysUntilFamine} 天）`
        : '⚠️ 糧食安全庫存偏低';
    verdictDetail =
      netFoodBalance < 0
        ? `每日糧食缺口 ${Math.abs(netFoodBalance)} 份，隨人口或冬季氣候加劇可能爆發饑荒，建議提早增加漁網或農耕產出。`
        : `目前糧食收支打平，但總儲備僅 ${totalFoodReserve} 份，遇到乾旱或嚴冬季節易出現短缺，建議預先囤糧。`;
  }

  const rawLogs = Array.isArray(c.historyLogs) && c.historyLogs.length > 0 ? c.historyLogs : [];
  const historicalPoints: IslandEconomyTrendPoint[] = rawLogs.slice(-12).map((entry, idx) => {
    const fallbackPop = entry.population ?? Math.max(1, population);
    const fallbackOut = entry.totalOutput ?? Math.max(dailyTotalOutput, entry.treasury > 0 ? Math.round(entry.treasury * 0.4) : dailyTotalOutput);
    const fallbackFoodProd = entry.foodProduction ?? dailyFoodOutput;
    const fallbackFoodCons = entry.foodConsumption ?? dailyFoodDemand;
    const fallbackDemand = Math.max(fallbackFoodCons, Math.round(fallbackFoodCons * 1.8));
    const fallbackReserve = entry.foodReserve ?? totalFoodReserve;
    return {
      dayLabel: idx === rawLogs.slice(-12).length - 1 ? `第${entry.day}天(今)` : `第${entry.day}天`,
      day: entry.day,
      isForecast: false,
      population: fallbackPop,
      totalOutput: fallbackOut,
      totalDemand: fallbackDemand,
      foodProduction: fallbackFoodProd,
      foodConsumption: fallbackFoodCons,
      foodReserve: fallbackReserve,
    };
  });

  if (historicalPoints.length === 0) {
    historicalPoints.push({
      dayLabel: `第${island.day}天(今)`,
      day: island.day,
      isForecast: false,
      population,
      totalOutput: dailyTotalOutput,
      totalDemand: dailyTotalDemand,
      foodProduction: dailyFoodOutput,
      foodConsumption: dailyFoodDemand,
      foodReserve: totalFoodReserve,
    });
  } else {
    const last = historicalPoints[historicalPoints.length - 1];
    last.population = population;
    last.totalOutput = dailyTotalOutput;
    last.totalDemand = dailyTotalDemand;
    last.foodProduction = dailyFoodOutput;
    last.foodConsumption = dailyFoodDemand;
    last.foodReserve = totalFoodReserve;
  }

  // Project next 5 days assuming gradual population/consumption pressure (+5%/day demand growth)
  const forecastPoints: IslandEconomyTrendPoint[] = [];
  let projectedReserve = totalFoodReserve;
  for (let step = 1; step <= 5; step += 1) {
    const demandGrowth = 1 + step * 0.08;
    const projFoodCons = Math.round(dailyFoodDemand * demandGrowth);
    const projTotalDemand = Math.round(dailyTotalDemand * demandGrowth);
    const projFoodProd = dailyFoodOutput;
    const projOutput = dailyTotalOutput;
    projectedReserve = Math.max(0, projectedReserve + projFoodProd - projFoodCons);
    forecastPoints.push({
      dayLabel: `預估+${step}天`,
      day: island.day + step,
      isForecast: true,
      population: population + (step >= 3 ? 1 : 0),
      totalOutput: projOutput,
      totalDemand: projTotalDemand,
      foodProduction: projFoodProd,
      foodConsumption: projFoodCons,
      foodReserve: projectedReserve,
    });
  }

  return {
    population,
    adultCount,
    babyCount,
    slaveCount,
    dailyTotalOutput,
    dailyTotalDemand,
    dailyFoodOutput,
    dailyFoodDemand,
    netFoodBalance,
    totalFoodReserve,
    daysUntilFamine,
    crisisLevel,
    verdictTitle,
    verdictDetail,
    trendSeries: [...historicalPoints, ...forecastPoints],
  };
}

export function buildHistoryLogEntry(
  island: Pick<IslandState, 'day' | 'civilization'> &
    Partial<Pick<IslandState, 'players' | 'structures' | 'environment' | 'outposts'>>
): HistoryLogEntry {
  const c = island.civilization;
  const t = c.treasury;
  const treasurySum = t.wood + t.stone + t.iron + t.coal + t.gold + t.food + t.water;
  const battles = Math.max(c.battlesTotal, c.warsWon);
  const winRate = battles > 0 ? Math.round((c.warsWon / battles) * 100) : 0;
  const econ = computeIslandEconomyReport(island);
  return {
    day: island.day,
    wins: c.warsWon,
    battles,
    winRate,
    territoryDays: c.territoryDays,
    treasury: treasurySum,
    consumption: c.totalConsumption,
    slaves: c.slaves,
    population: econ.population,
    totalOutput: econ.dailyTotalOutput,
    foodProduction: econ.dailyFoodOutput,
    foodConsumption: econ.dailyFoodDemand,
    foodReserve: econ.totalFoodReserve,
  };
}

export function createInitialCivilization(): CivilizationState {
  return {
    era: 'primitive',
    eraProgress: 0,
    treasury: {
      wood: 0,
      stone: 0,
      iron: 0,
      coal: 0,
      gold: 0,
      food: 0,
      water: 0,
    },
    shipsBuilt: 0,
    warsWon: 0,
    battlesTotal: 0,
    territoryDays: 0,
    totalConsumption: 0,
    overlordIslandId: null,
    overlordIslandName: null,
    lordId: null,
    lordName: null,
    historyLogs: [
      {
        day: 1,
        wins: 0,
        battles: 0,
        winRate: 0,
        territoryDays: 0,
        treasury: 0,
        consumption: 0,
        slaves: 0,
        population: 1,
        totalOutput: 6,
        foodProduction: 3,
        foodConsumption: 3,
        foodReserve: 3,
      },
    ],
    slaves: 0,
    activeSlaveTask: 'gathering',
    knowledgePoints: 5,
    slaveTasksCompleted: 0,
    seniorOverseers: 0,
    aiFocusResource: 'all',
    officerId: null,
    officerName: null,
    aiAdvisorNote: 'AI 奴隸督導官隨時候命：購買奴隸後將即時分析島嶼物資短缺並建議工作流與建築優先序。',
    aiAdvisorRecommendedTask: 'gathering',
    aiAdvisorRecommendedCraft: 'shelter',
    aiAdvisorUpdatedAt: 0,
    slaveLogs: [],
    talentMarket: createInitialTalentMarket(1, 'primitive'),
    feudal: createInitialFeudalState(1),
  };
}

export function createInitialIslandState(id: string, name: string): IslandState {
  return {
    id,
    name,
    day: 1,
    dayTime: 0.12,
    environment: {
      season: 'breeze',
      seasonProgress: 0,
      cycleCount: 1,
    },
    civilization: createInitialCivilization(),
    outposts: OUTPOST_TEMPLATES.map((op) => ({ ...op })),
    players: {},
    resources: createInitialResources(),
    enemies: createInitialEnemies(),
    structures: {
      campfireLit: false,
      campfireFuel: 0,
      campfireX: ISLAND_CENTER_X - 40,
      campfireY: ISLAND_CENTER_Y + 40,
      firePitBuilt: false,
      shelterLevel: 0,
      shelterProgress: 0,
      shelterX: ISLAND_CENTER_X - 180,
      shelterY: ISLAND_CENTER_Y - 50,
      crockPotBuilt: false,
      scienceBuilt: false,
      lighthouseBuilt: false,
      shipyardLevel: 0,
      waterCollectorLevel: 0,
      fishTrapLevel: 0,
      slaveCampBuilt: false,
      slaveCampX: ISLAND_CENTER_X - 115,
      slaveCampY: ISLAND_CENTER_Y + 62,
    },
    proposals: [],
    babyCradles: [],
    messages: [
      {
        id: 'sys-welcome',
        senderId: 'system',
        senderName: '歷史編年史',
        senderGender: 'male',
        senderRole: 'adult',
        text: '歡迎來到廣闊的 Perlin 群島（原始石器時代）！帶領部落從「原始 → 農耕 → 青銅 → 封建分工 → 工業 → 現代」一步步開創歷史，建船並攻佔無人島與他國領海！',
        kind: 'history',
        timestamp: Date.now(),
      },
    ],
  };
}

export function createSpawnPlayer(params: {
  id: string;
  name: string;
  gender: Gender;
  role: PlayerRole;
  spawnIndex: number;
  parents?: [string, string] | null;
}): Player {
  const angle = (params.spawnIndex * 1.1) % (Math.PI * 2);
  const offsetR = params.role === 'baby' ? 50 : 240;
  const rawX =
    params.role === 'baby'
      ? ISLAND_CENTER_X - 110 + Math.cos(angle) * offsetR
      : ISLAND_CENTER_X + Math.cos(angle) * offsetR;
  const rawY =
    params.role === 'baby'
      ? ISLAND_CENTER_Y + 10 + Math.sin(angle) * offsetR
      : ISLAND_CENTER_Y + 210 + Math.sin(angle) * 80;
  const pos = clampToWalkableIsland(rawX, rawY, false);

  return {
    id: params.id,
    name: params.name,
    gender: params.gender,
    role: params.role,
    profession: 'none',
    shipTier: 0,
    isSailing: false,
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    vx: 0,
    vy: 0,
    facing: 0,
    hp: 100,
    maxHp: 100,
    hunger: 95,
    sanity: 95,
    thirst: 95,
    energy: 95,
    inventory: {
      wood: params.role === 'baby' ? 0 : 4,
      twigs: params.role === 'baby' ? 0 : 3,
      grass: params.role === 'baby' ? 0 : 3,
      stone: params.role === 'baby' ? 0 : 2,
      flint: params.role === 'baby' ? 0 : 2,
      iron: 0,
      coal: 0,
      gold: 0,
      flowers: 0,
      food: params.role === 'baby' ? 1 : 3,
      cookedFood: 0,
      salve: 0,
      water: params.role === 'baby' ? 1 : 3,
    },
    skills: createInitialSkills(),
    spouseId: null,
    spouseName: null,
    parents: params.parents ?? null,
    growth: params.role === 'baby' ? 0 : 100,
    hasAxe: false,
    hasPickaxe: false,
    hasSpear: false,
    hasGoldenGear: false,
    hasTorch: false,
    torchFuel: 0,
    hasGarland: false,
    inDarknessSeconds: 0,
    lastAttackAt: 0,
    alive: true,
    daysSurvived: 1,
    lastActiveAt: Date.now(),
  };
}

export interface MultiplayerInviteUrls {
  sharedUrl: string;
  localUrl: string;
  isDevPreviewHost: boolean;
}

export function buildMultiplayerInviteUrls(currentHref: string, islandId: string): MultiplayerInviteUrls {
  const cleanIsland = (islandId || 'main').trim() || 'main';
  const local = new URL(currentHref);
  local.pathname = '/';
  local.searchParams.set('island', cleanIsland);
  local.searchParams.delete('autostart');
  const localUrl = local.toString();

  const isDevPreviewHost = local.hostname.startsWith('ais-dev-');
  if (!isDevPreviewHost) {
    return { sharedUrl: localUrl, localUrl, isDevPreviewHost: false };
  }

  const shared = new URL(localUrl);
  shared.hostname = shared.hostname.replace(/^ais-dev-/, 'ais-pre-');
  return {
    sharedUrl: shared.toString(),
    localUrl,
    isDevPreviewHost: true,
  };
}

export function isFreshDefaultIsland(island: IslandState): boolean {
  if (Object.keys(island.players ?? {}).length > 0) return false;
  if (island.day > 1) return false;
  const s = island.structures;
  if (
    s.campfireLit ||
    s.firePitBuilt ||
    s.shelterLevel > 0 ||
    s.crockPotBuilt ||
    s.scienceBuilt ||
    s.lighthouseBuilt ||
    s.shipyardLevel > 0 ||
    s.waterCollectorLevel > 0 ||
    s.fishTrapLevel > 0 ||
    s.slaveCampBuilt
  ) {
    return false;
  }
  const c = island.civilization;
  if (c.era !== 'primitive' || c.eraProgress > 0 || c.slaves > 0 || c.shipsBuilt > 0 || c.battlesTotal > 0) {
    return false;
  }
  const treasurySum = Object.values(c.treasury ?? {}).reduce((sum, v) => sum + (Number(v) || 0), 0);
  if (treasurySum > 0) return false;
  return true;
}

export function restoreIslandSnapshot(targetIslandId: string, candidate: unknown): IslandState | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const raw = candidate as Partial<IslandState>;
  if (
    typeof raw.day !== 'number' ||
    !Number.isFinite(raw.day) ||
    raw.day < 1 ||
    !raw.players ||
    typeof raw.players !== 'object' ||
    !raw.structures ||
    typeof raw.structures !== 'object' ||
    !raw.civilization ||
    typeof raw.civilization !== 'object' ||
    !Array.isArray(raw.resources) ||
    !Array.isArray(raw.enemies)
  ) {
    return null;
  }

  const cleanId = (targetIslandId || 'main').trim().toLowerCase().slice(0, 32) || 'main';
  const base = createInitialIslandState(
    cleanId,
    typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 32) : cleanId === 'main' ? '永恆群島' : `群島 · ${cleanId}`
  );

  const sanitizedPlayers: Record<string, Player> = {};
  for (const [pid, pVal] of Object.entries(raw.players)) {
    if (!pVal || typeof pVal !== 'object') continue;
    const p = pVal as Player;
    if (typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    sanitizedPlayers[pid] = {
      ...p,
      vx: 0,
      vy: 0,
      lastActiveAt: Date.now(),
    };
  }

  const restored: IslandState = {
    ...base,
    id: cleanId,
    name: base.name,
    day: Math.max(1, Math.floor(raw.day)),
    dayTime: typeof raw.dayTime === 'number' && Number.isFinite(raw.dayTime) ? Math.min(0.999, Math.max(0, raw.dayTime)) : base.dayTime,
    environment: {
      ...base.environment,
      ...(raw.environment ?? {}),
    },
    civilization: {
      ...base.civilization,
      ...raw.civilization,
      treasury: {
        ...base.civilization.treasury,
        ...(raw.civilization.treasury ?? {}),
      },
      historyLogs: Array.isArray(raw.civilization.historyLogs) && raw.civilization.historyLogs.length > 0
        ? raw.civilization.historyLogs.slice(-30)
        : base.civilization.historyLogs,
      slaveLogs: Array.isArray(raw.civilization.slaveLogs)
        ? raw.civilization.slaveLogs.slice(-30)
        : [],
      talentMarket:
        raw.civilization.talentMarket &&
        Array.isArray(raw.civilization.talentMarket.candidates) &&
        Array.isArray(raw.civilization.talentMarket.hired)
          ? raw.civilization.talentMarket
          : createInitialTalentMarket(
              Math.max(1, Math.floor(raw.day)),
              raw.civilization.era ?? 'primitive'
            ),
      feudal:
        raw.civilization.feudal &&
        raw.civilization.feudal.market &&
        raw.civilization.feudal.housing &&
        raw.civilization.feudal.order
          ? raw.civilization.feudal
          : createInitialFeudalState(Math.max(1, Math.floor(raw.day))),
    },
    outposts: Array.isArray(raw.outposts) && raw.outposts.length > 0 ? raw.outposts : base.outposts,
    players: sanitizedPlayers,
    resources: raw.resources.length > 0 ? raw.resources : base.resources,
    enemies: raw.enemies.length > 0 ? raw.enemies : base.enemies,
    structures: {
      ...base.structures,
      ...raw.structures,
    },
    proposals: Array.isArray(raw.proposals) ? raw.proposals : [],
    babyCradles: Array.isArray(raw.babyCradles) ? raw.babyCradles : [],
    messages: Array.isArray(raw.messages) ? raw.messages.slice(-60) : base.messages,
  };
  restored.civilization.feudal = ensureFeudalState(restored);
  return restored;
}

function computeIslandProgressScore(island: IslandState): number {
  const s = island.structures;
  const c = island.civilization;
  return (
    island.day * 10000 +
    Math.min(0.999, Math.max(0, island.dayTime || 0)) * 50 +
    c.eraProgress +
    c.slaves * 25 +
    c.seniorOverseers * 40 +
    c.shipsBuilt * 50 +
    s.shelterLevel * 30 +
    (s.campfireLit ? 5 : 0) +
    (s.firePitBuilt ? 15 : 0) +
    (s.slaveCampBuilt ? 40 : 0) +
    (s.lighthouseBuilt ? 60 : 0) +
    (s.scienceBuilt ? 30 : 0) +
    (s.crockPotBuilt ? 20 : 0) +
    s.shipyardLevel * 25 +
    s.waterCollectorLevel * 10 +
    s.fishTrapLevel * 10
  );
}

export function shouldRestoreIslandSnapshot(
  serverIsland: IslandState,
  candidate: IslandState,
  serverOnlineCount = 0
): boolean {
  if (isFreshDefaultIsland(serverIsland)) return true;
  if (serverOnlineCount > 0) return false;
  if (Object.keys(serverIsland.players).length === 0) {
    if (
      candidate.day > serverIsland.day ||
      candidate.civilization.eraProgress > serverIsland.civilization.eraProgress ||
      candidate.civilization.slaves > serverIsland.civilization.slaves ||
      candidate.structures.shelterLevel > serverIsland.structures.shelterLevel ||
      (candidate.structures.slaveCampBuilt && !serverIsland.structures.slaveCampBuilt)
    ) {
      return true;
    }
  }
  return computeIslandProgressScore(candidate) > computeIslandProgressScore(serverIsland);
}

export function buildSlaveLogEntry(
  island: IslandState,
  eff: SlaveEfficiencyReport,
  options?: {
    timestamp?: number;
    actionTextOverride?: string;
    extraGains?: Partial<SlaveLogGains>;
  }
): SlaveLogEntry {
  const ts = options?.timestamp ?? Date.now();
  const focus = island.civilization.aiFocusResource ?? 'all';
  const focusLabelMap: Record<SlaveFocusResource, string> = {
    all: '綜合調度',
    food: '專注採果覓食',
    wood: '專注伐木',
    stone: '專注採石',
    water: '專注取水',
    iron: '專注採鐵',
  };

  let stallReason: string | undefined;
  let status: SlaveLogStatus = eff.workflow === 'repair' ? 'repair' : 'harvest';

  if (!island.structures.slaveCampBuilt) {
    status = 'stall';
    stallReason = '尚未建造「奴隸所」，奴隸無法編組出勤';
  } else if (eff.slaves <= 0) {
    status = 'stall';
    stallReason = '目前尚未購買任何奴隸，無勞動力可執行自動化任務';
  } else if (
    eff.workflow === 'repair' &&
    island.structures.shelterLevel >= 3 &&
    (island.structures.lighthouseBuilt || island.structures.campfireFuel >= 180)
  ) {
    status = 'stall';
    stallReason = '木屋已滿級 (Lv.3) 且營火燃料充足／已建燈塔，修補工作流空轉中；建議改為「採集物資」或「儲存物資」';
  }

  const gains: SlaveLogGains = {};
  if (status !== 'stall') {
    if (eff.woodPerCycle > 0) gains.wood = eff.woodPerCycle;
    if (eff.stonePerCycle > 0) gains.stone = eff.stonePerCycle;
    if (eff.foodPerCycle > 0) gains.food = eff.foodPerCycle;
    if (eff.waterPerCycle > 0) gains.water = eff.waterPerCycle;
    if (eff.ironPerCycle > 0) gains.iron = eff.ironPerCycle;
    if (eff.repairPerCycle > 0) gains.repair = eff.repairPerCycle;
    if (eff.campfireFuelPerCycle > 0) gains.campfireFuel = eff.campfireFuelPerCycle;
    if (eff.eraProgressPerCycle > 0) gains.eraProgress = eff.eraProgressPerCycle;
    gains.knowledgePoints = 2 + eff.seniorOverseers;
  }
  if (options?.extraGains) {
    for (const [k, v] of Object.entries(options.extraGains)) {
      if (typeof v === 'number' && v > 0) {
        const key = k as keyof SlaveLogGains;
        gains[key] = (gains[key] ?? 0) + v;
      }
    }
  }

  const wfName = SLAVE_WORKFLOW_DEFINITIONS[eff.workflow]?.name ?? eff.workflow;
  const defaultAction =
    status === 'stall'
      ? `【異常停滯】${wfName} 暫無有效產出`
      : eff.workflow === 'repair'
        ? `派出 ${eff.slaves} 名奴隸巡檢木屋與添柴營火（${focusLabelMap[focus]}）`
        : `派出 ${eff.slaves} 名奴隸自動出勤採集並入庫（${wfName}·${focusLabelMap[focus]}）`;

  return {
    id: `slog-${ts}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: ts,
    day: island.day,
    workflow: eff.workflow,
    focusResource: focus,
    slavesActive: eff.slaves,
    status: options?.actionTextOverride && status !== 'stall' ? 'dispatch' : status,
    actionText: options?.actionTextOverride ?? defaultAction,
    gains,
    ...(stallReason ? { stallReason } : {}),
  };
}

export function extractJsonObject(raw: string): string {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return candidate.slice(start, end + 1);
  }
  return candidate || '{}';
}

export function classifyAiProviderError(
  mistralErrMsg: string | null,
  geminiErrMsg: string | null,
  openRouterErrMsg: string | null = null
): { status: number; message: string } {
  const orErr = openRouterErrMsg ?? '';
  const m = mistralErrMsg ?? '';
  const g = geminiErrMsg ?? '';

  const orUnauthorized = orErr.includes('401') || orErr.includes('Unauthorized') || orErr.includes('User not found');
  const orNoCredit = orErr.includes('402') || orErr.includes('credits') || orErr.includes('Insufficient');
  const orRateLimit = orErr.includes('429');
  const orTimeout = /timeout|aborted/i.test(orErr);
  const orUnavailable = orErr.includes('502') || orErr.includes('503') || orErr.includes('Provider returned error');

  const mNoSub = m.includes('402') || m.includes('billing_no_api_budget_configured');
  const mUnauthorized = m.includes('401') || m.includes('Unauthorized');
  const mRateLimit = m.includes('429');
  const gRateLimit = g.includes('429') || g.includes('RESOURCE_EXHAUSTED');
  const gUnavailable = g.includes('503') || g.includes('UNAVAILABLE');
  const gForbidden = g.includes('403') || g.includes('PERMISSION_DENIED');

  const parts: string[] = [];
  if (openRouterErrMsg) {
    if (orUnauthorized) {
      parts.push('OpenRouter API 金鑰無效或已撤銷（401）');
    } else if (orNoCredit) {
      parts.push('OpenRouter API 額度不足或未開通（402）');
    } else if (orTimeout) {
      parts.push('OpenRouter 免費節點回應逾時，請稍候重試');
    } else if (orRateLimit) {
      parts.push('OpenRouter 免費模型目前達速率上限（429），請稍候再試');
    } else if (orUnavailable) {
      parts.push('OpenRouter 免費節點暫時忙碌（502/503），請稍候再試');
    } else {
      parts.push(`OpenRouter API 失敗（${orErr.slice(0, 90)}）`);
    }
  }

  if (mistralErrMsg) {
    if (mNoSub) {
      parts.push('Mistral API 金鑰有效但帳號尚未開通方案（402：請至 console.mistral.ai 的 Billing 啟用方案）');
    } else if (mUnauthorized) {
      parts.push('Mistral API 金鑰無效或已撤銷（401）');
    } else if (mRateLimit) {
      parts.push('Mistral API 目前達請求速率上限（429）');
    } else {
      parts.push(`Mistral API 失敗（${m.slice(0, 90)}）`);
    }
  }

  if (geminiErrMsg) {
    if (gRateLimit) {
      parts.push('Gemini AI 目前達配額上限（429）');
    } else if (gUnavailable) {
      parts.push('Gemini AI 目前處於請求尖峰（503）');
    } else if (gForbidden) {
      parts.push('Gemini API 金鑰無效或權限不足（403）');
    } else {
      parts.push('Gemini AI 暫時無法回應');
    }
  }

  if (parts.length === 0) {
    return {
      status: 503,
      message: '尚未設定可用的 AI API 金鑰（OPENROUTER_API_KEY、GEMINI_API_KEY 或 MISTRAL_API_KEY）。',
    };
  }

  const status =
    orNoCredit || mNoSub
      ? 402
      : orRateLimit || gRateLimit || mRateLimit
        ? 429
        : orTimeout
          ? 504
          : orUnavailable || gUnavailable
            ? 503
            : orUnauthorized || gForbidden || mUnauthorized
              ? 403
              : 502;
  return {
    status,
    message: parts.join('；') + '。',
  };
}


