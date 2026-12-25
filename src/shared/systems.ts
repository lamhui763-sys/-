import type {
  CustomDepartment,
  CustomDepartmentDuty,
  DepartmentDailySummary,
  DepartmentRequest,
  DepartmentRequestEffect,
  FeudalCanal,
  FeudalMemorial,
  FeudalState,
  GeneralCampaign,
  GeneralPersonalityId,
  GeneralTacticId,
  IslandState,
  MilitaryUnitCounts,
  MilitaryUnitId,
  PopulationScaleSummary,
  RegencyLogEntry,
  RegencyState,
  TalentCandidate,
  TalentMarketState,
  TechId,
  TechLevels,
  TopographyKind,
} from './types';

// ============================================================================
// System J: Population Scale Representation Constants
// ============================================================================

export const POP_RATIO_OFFICIAL = 1; // Named senior officials (1:1)
export const POP_RATIO_COMMONER = 1000; // 1 commoner unit = 1,000 real citizens
export const POP_RATIO_SOLDIER = 500; // 1 soldier unit = 500 real soldiers
export const TARGET_NATION_POPULATION = 1_000_000;

// ============================================================================
// System D: Distinct Military Unit Definitions
// ============================================================================

export interface MilitaryUnitMeta {
  id: MilitaryUnitId;
  name: string;
  icon: string;
  roleLabel: string;
  costGold: number;
  costFood: number;
  costWood: number;
  costIron: number;
  dailyFood: number;
  combatPower: number;
  defensePower: number;
  siegeBonus: number;
  navalBonus: number;
}

export const MILITARY_UNIT_ORDER: ReadonlyArray<MilitaryUnitId> = [
  'infantry',
  'archer',
  'cavalry',
  'naval',
  'siege',
  'guard',
];

export const MILITARY_UNIT_META: Record<MilitaryUnitId, MilitaryUnitMeta> = {
  infantry: {
    id: 'infantry',
    name: '重甲步兵',
    icon: '🛡️',
    roleLabel: '正面抗線與野戰主力',
    costGold: 1,
    costFood: 35,
    costWood: 8,
    costIron: 16,
    dailyFood: 3,
    combatPower: 16,
    defensePower: 14,
    siegeBonus: 2,
    navalBonus: 0,
  },
  archer: {
    id: 'archer',
    name: '連弩弓兵',
    icon: '🏹',
    roleLabel: '遠程齊射與高地丘陵壓制',
    costGold: 1,
    costFood: 30,
    costWood: 22,
    costIron: 6,
    dailyFood: 2,
    combatPower: 17,
    defensePower: 15,
    siegeBonus: 1,
    navalBonus: 4,
  },
  cavalry: {
    id: 'cavalry',
    name: '鐵騎輕騎',
    icon: '🐎',
    roleLabel: '平原突襲、包抄與護糧',
    costGold: 2,
    costFood: 55,
    costWood: 10,
    costIron: 20,
    dailyFood: 5,
    combatPower: 26,
    defensePower: 14,
    siegeBonus: 2,
    navalBonus: 0,
  },
  naval: {
    id: 'naval',
    name: '水師艦卒',
    icon: '⛵',
    roleLabel: '離島登陸、河川與運河制海',
    costGold: 2,
    costFood: 40,
    costWood: 38,
    costIron: 15,
    dailyFood: 3,
    combatPower: 22,
    defensePower: 16,
    siegeBonus: 4,
    navalBonus: 18,
  },
  siege: {
    id: 'siege',
    name: '攻城器械營',
    icon: '🪨',
    roleLabel: '破城拔寨與重型要塞攻堅',
    costGold: 3,
    costFood: 45,
    costWood: 60,
    costIron: 32,
    dailyFood: 5,
    combatPower: 34,
    defensePower: 12,
    siegeBonus: 26,
    navalBonus: 2,
  },
  guard: {
    id: 'guard',
    name: '王城守備軍',
    icon: '⚔️',
    roleLabel: '領地維安、城防與要塞駐守',
    costGold: 1,
    costFood: 28,
    costWood: 6,
    costIron: 12,
    dailyFood: 3,
    combatPower: 12,
    defensePower: 16,
    siegeBonus: 1,
    navalBonus: 0,
  },
};

export function createInitialMilitaryUnits(guardCount = 4): MilitaryUnitCounts {
  return {
    infantry: 0,
    archer: 0,
    cavalry: 0,
    naval: 0,
    siege: 0,
    guard: Math.max(0, Math.floor(guardCount)),
  };
}

export function getTotalMilitaryUnitCount(units?: Partial<MilitaryUnitCounts> | null): number {
  if (!units) return 0;
  return MILITARY_UNIT_ORDER.reduce((sum, k) => sum + Math.max(0, Math.floor(units[k] ?? 0)), 0);
}

export function computeMilitarySummary(
  feudal?: FeudalState | null,
  warDirectorPct = 0
): {
  units: MilitaryUnitCounts;
  totalUnits: number;
  realSoldiers: number;
  dailyGrainDemand: number;
  combatPower: number;
  defensePower: number;
  navalPower: number;
  siegePower: number;
  techBonusPct: number;
  trainingBonusPct: number;
} {
  const units = feudal?.militaryUnits
    ? { ...createInitialMilitaryUnits(0), ...feudal.militaryUnits }
    : createInitialMilitaryUnits(feudal?.order.armyCount ?? 0);
  const totalUnits = getTotalMilitaryUnitCount(units);
  const techBonusPct = getTechBonuses(feudal?.techLevels).militaryPowerPct;
  const trainingBonusPct = Math.min(40, (feudal?.unitTrainingLevel ?? 0) * 8);
  const mult = 1 + (techBonusPct + trainingBonusPct + warDirectorPct * 0.4) / 100;

  let dailyGrainDemand = 0;
  let baseCombat = 0;
  let baseDefense = 0;
  let navalPower = 0;
  let siegePower = 0;

  for (const id of MILITARY_UNIT_ORDER) {
    const cnt = Math.max(0, units[id] ?? 0);
    const meta = MILITARY_UNIT_META[id];
    dailyGrainDemand += cnt * meta.dailyFood;
    baseCombat += cnt * meta.combatPower;
    baseDefense += cnt * meta.defensePower;
    navalPower += cnt * meta.navalBonus;
    siegePower += cnt * meta.siegeBonus;
  }

  return {
    units,
    totalUnits,
    realSoldiers: totalUnits * POP_RATIO_SOLDIER,
    dailyGrainDemand,
    combatPower: Math.round(baseCombat * mult),
    defensePower: Math.round(baseDefense * mult),
    navalPower: Math.round(navalPower * mult),
    siegePower: Math.round(siegePower * mult),
    techBonusPct,
    trainingBonusPct,
  };
}

// ============================================================================
// System E: Productivity-First Tech Tree
// ============================================================================

export interface TechDefinition {
  id: TechId;
  name: string;
  icon: string;
  category: 'productivity' | 'military';
  maxLevel: number;
  summary: string;
  perLevelEffect: string;
  baseCostWood: number;
  baseCostStone: number;
  baseCostIron: number;
  baseCostGold: number;
  baseCostKnowledge: number;
}

export const TECH_ORDER: ReadonlyArray<TechId> = [
  'agri_tech',
  'mining_tech',
  'build_tech',
  'cooking_tech',
  'transport_tech',
  'admin_tech',
  'military_tech',
];

export const TECH_DEFINITIONS: Record<TechId, TechDefinition> = {
  agri_tech: {
    id: 'agri_tech',
    name: '精耕農法',
    icon: '🌾',
    category: 'productivity',
    maxLevel: 3,
    summary: '改良曲轅犁、選種育苗與田間輪作，大幅提高全國農田與牧場產糧。',
    perLevelEffect: '每級 +18% 農牧日產糧',
    baseCostWood: 120,
    baseCostStone: 40,
    baseCostIron: 45,
    baseCostGold: 1,
    baseCostKnowledge: 30,
  },
  mining_tech: {
    id: 'mining_tech',
    name: '深井採掘',
    icon: '⛏️',
    category: 'productivity',
    maxLevel: 3,
    summary: '改良礦井支護與冶鐵鼓風，提升奴隸與礦場原木／石塊／鐵礦產出。',
    perLevelEffect: '每級 +16% 採礦與伐木產率',
    baseCostWood: 110,
    baseCostStone: 90,
    baseCostIron: 50,
    baseCostGold: 1,
    baseCostKnowledge: 32,
  },
  build_tech: {
    id: 'build_tech',
    name: '榫卯營造',
    icon: '🏗️',
    category: 'productivity',
    maxLevel: 3,
    summary: '標準化營造構件與夯土工藝，降低房屋、城市、要塞、水利與運河造價。',
    perLevelEffect: '每級 -10% 公共工程與建城物料耗費',
    baseCostWood: 140,
    baseCostStone: 100,
    baseCostIron: 30,
    baseCostGold: 1,
    baseCostKnowledge: 28,
  },
  cooking_tech: {
    id: 'cooking_tech',
    name: '省柴烹飪',
    icon: '🍲',
    category: 'productivity',
    maxLevel: 3,
    summary: '普及軍民共用大灶與糧食儲存烘乾術，減少每日軍民糧食損耗。',
    perLevelEffect: '每級 -8% 每日軍民糧耗並提升烹飪產值',
    baseCostWood: 90,
    baseCostStone: 50,
    baseCostIron: 20,
    baseCostGold: 1,
    baseCostKnowledge: 24,
  },
  transport_tech: {
    id: 'transport_tech',
    name: '車船漕運',
    icon: '🚜',
    category: 'productivity',
    maxLevel: 3,
    summary: '改良牛馬大車、帆索與河川駁運，提升角色移動速度與市場商貿收益。',
    perLevelEffect: '每級 +10% 移速與 +10% 市場貿易價格加成',
    baseCostWood: 130,
    baseCostStone: 60,
    baseCostIron: 40,
    baseCostGold: 2,
    baseCostKnowledge: 30,
  },
  admin_tech: {
    id: 'admin_tech',
    name: '考成行政',
    icon: '📜',
    category: 'productivity',
    maxLevel: 3,
    summary: '推行黃冊戶籍編審、公文簡化與部門考成，增稅防貪並擴展自創部門上限。',
    perLevelEffect: '每級 +10% 稅收、+1 自創部門上限、+15% 招民容量',
    baseCostWood: 80,
    baseCostStone: 40,
    baseCostIron: 20,
    baseCostGold: 2,
    baseCostKnowledge: 35,
  },
  military_tech: {
    id: 'military_tech',
    name: '兵甲鍛造',
    icon: '⚔️',
    category: 'military',
    maxLevel: 3,
    summary: '百煉鋼刀矛與複合強弩工藝，強化所有兵種實戰戰力與防禦。',
    perLevelEffect: '每級 +14% 各兵種戰鬥與城防戰力',
    baseCostWood: 100,
    baseCostStone: 50,
    baseCostIron: 90,
    baseCostGold: 2,
    baseCostKnowledge: 35,
  },
};

export function createInitialTechLevels(): TechLevels {
  return {
    agri_tech: 0,
    mining_tech: 0,
    build_tech: 0,
    cooking_tech: 0,
    transport_tech: 0,
    admin_tech: 0,
    military_tech: 0,
  };
}

export function getTechResearchCost(techId: TechId, currentLevel: number) {
  const def = TECH_DEFINITIONS[techId];
  const scale = currentLevel + 1;
  return {
    wood: def.baseCostWood * scale,
    stone: def.baseCostStone * scale,
    iron: def.baseCostIron * scale,
    gold: def.baseCostGold * scale,
    knowledge: def.baseCostKnowledge * scale,
  };
}

export function getTechBonuses(techLevels?: Partial<TechLevels> | null): {
  farmingPct: number;
  miningPct: number;
  buildDiscountPct: number;
  grainSavingPct: number;
  speedBonusPct: number;
  tradeBonusPct: number;
  taxBonusPct: number;
  extraCustomDepts: number;
  populationCapMult: number;
  militaryPowerPct: number;
} {
  const t = { ...createInitialTechLevels(), ...(techLevels ?? {}) };
  return {
    farmingPct: t.agri_tech * 18,
    miningPct: t.mining_tech * 16,
    buildDiscountPct: Math.min(30, t.build_tech * 10),
    grainSavingPct: Math.min(28, t.cooking_tech * 8),
    speedBonusPct: t.transport_tech * 10,
    tradeBonusPct: t.transport_tech * 10,
    taxBonusPct: t.admin_tech * 10,
    extraCustomDepts: t.admin_tech,
    populationCapMult: 1 + t.admin_tech * 0.15,
    militaryPowerPct: t.military_tech * 14,
  };
}

// ============================================================================
// System F: Real Terrain (Mountains, Hills, Rivers, Buildable Canals)
// ============================================================================

export interface MountainZone {
  id: string;
  name: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  elevationLabel: string;
}

export interface HillZone {
  id: string;
  name: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface RiverPath {
  id: string;
  name: string;
  width: number;
  points: ReadonlyArray<{ x: number; y: number }>;
}

export interface CanalTemplate {
  id: string;
  name: string;
  fromLabel: string;
  toLabel: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  costWood: number;
  costStone: number;
  costGold: number;
  farmBonusPct: number;
  tradeBonusPct: number;
  speedBonusPct: number;
  description: string;
}

export const MOUNTAIN_ZONES: ReadonlyArray<MountainZone> = [
  { id: 'mt_north_crown', name: '北岳雪嶺', x: 3800, y: 1480, rx: 440, ry: 175, elevationLabel: '海拔 2,400m · 險峻高峰禁行' },
  { id: 'mt_south_rock', name: '南嶺赤岩峰', x: 4950, y: 6920, rx: 400, ry: 195, elevationLabel: '海拔 2,150m · 險峻高峰禁行' },
  { id: 'mt_qingzhou_west', name: '青州西屏山', x: 7540, y: 2100, rx: 310, ry: 165, elevationLabel: '海拔 1,920m · 險峻高峰禁行' },
  { id: 'mt_yingzhou_east', name: '瀛洲翠嵐峰', x: 10740, y: 6120, rx: 340, ry: 190, elevationLabel: '海拔 2,080m · 險峻高峰禁行' },
];

export const HILL_ZONES: ReadonlyArray<HillZone> = [
  { id: 'hill_north_foothill', name: '北岳山麓丘陵', x: 3800, y: 1560, rx: 740, ry: 350 },
  { id: 'hill_west_terrace', name: '西麓採礦丘陵', x: 2740, y: 2120, rx: 430, ry: 230 },
  { id: 'hill_east_slope', name: '東隅林坡丘陵', x: 4820, y: 3440, rx: 420, ry: 230 },
  { id: 'hill_south_ridge', name: '南嶺石脈丘陵', x: 4550, y: 6820, rx: 860, ry: 420 },
  { id: 'hill_qingzhou_slope', name: '青州北屏丘陵', x: 7600, y: 2150, rx: 560, ry: 320 },
  { id: 'hill_yingzhou_slope', name: '瀛洲東嶺丘陵', x: 10660, y: 6180, rx: 590, ry: 350 },
];

export const RIVER_PATHS: ReadonlyArray<RiverPath> = [
  {
    id: 'river_jade',
    name: '玉帶長河',
    width: 56,
    points: [
      { x: 3540, y: 1780 },
      { x: 3340, y: 2340 },
      { x: 3400, y: 2960 },
      { x: 3660, y: 3560 },
      { x: 4010, y: 4140 },
    ],
  },
  {
    id: 'river_qingzhou',
    name: '青州潤水',
    width: 52,
    points: [
      { x: 8740, y: 1850 },
      { x: 8820, y: 2680 },
      { x: 8910, y: 3520 },
    ],
  },
  {
    id: 'river_yingzhou',
    name: '瀛洲金沙江',
    width: 56,
    points: [
      { x: 9380, y: 5760 },
      { x: 9480, y: 6520 },
      { x: 9380, y: 7420 },
    ],
  },
];

export const CANAL_TEMPLATES: ReadonlyArray<CanalTemplate> = [
  {
    id: 'canal_jade_west',
    name: '玉帶引水渠',
    fromLabel: '玉帶長河',
    toLabel: '西境綠洲鎮',
    fromX: 3400,
    fromY: 2920,
    toX: 2240,
    toY: 2860,
    costWood: 220,
    costStone: 140,
    costGold: 1,
    farmBonusPct: 20,
    tradeBonusPct: 14,
    speedBonusPct: 25,
    description: '引玉帶河水灌溉西方沃野，大幅增產糧食並加快西行運輸。',
  },
  {
    id: 'canal_capital_east',
    name: '通濟大運河',
    fromLabel: '王城河港',
    toLabel: '青州石堤',
    fromX: 4040,
    fromY: 2800,
    toX: 5920,
    toY: 2800,
    costWood: 260,
    costStone: 200,
    costGold: 2,
    farmBonusPct: 16,
    tradeBonusPct: 22,
    speedBonusPct: 30,
    description: '貫通王城與東方青州平原因道，全面提升商旅交易與跨洲糧運效率。',
  },
  {
    id: 'canal_south_frontier',
    name: '南嶺漕運河',
    fromLabel: '南關渡口',
    toLabel: '南嶺鎮遠城',
    fromX: 2800,
    fromY: 4220,
    toX: 3780,
    toY: 6460,
    costWood: 320,
    costStone: 260,
    costGold: 3,
    farmBonusPct: 14,
    tradeBonusPct: 24,
    speedBonusPct: 30,
    description: '沿南嶺高地麓開鑿水運幹線，降低礦石鐵料北運成本。',
  },
  {
    id: 'canal_yingzhou_grand',
    name: '瀛洲通商運河',
    fromLabel: '青州潤水口',
    toLabel: '瀛洲貿易港',
    fromX: 8880,
    fromY: 3600,
    toX: 9700,
    toY: 6420,
    costWood: 360,
    costStone: 280,
    costGold: 4,
    farmBonusPct: 18,
    tradeBonusPct: 30,
    speedBonusPct: 35,
    description: '連結青州與瀛洲的南北黃金水道，賦予全島最高商稅與漕運增速。',
  },
];

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return (px - projX) ** 2 + (py - projY) ** 2;
}

export function isPointInCanal(x: number, y: number, canals: ReadonlyArray<FeudalCanal>): FeudalCanal | null {
  for (const canal of canals) {
    if (pointToSegmentDistSq(x, y, canal.fromX, canal.fromY, canal.toX, canal.toY) <= 58 * 58) {
      return canal;
    }
  }
  return null;
}

export function isPointInRiver(x: number, y: number): RiverPath | null {
  for (const river of RIVER_PATHS) {
    const halfW = river.width * 0.85;
    const rSq = halfW * halfW;
    for (let i = 0; i < river.points.length - 1; i++) {
      const a = river.points[i];
      const b = river.points[i + 1];
      if (pointToSegmentDistSq(x, y, a.x, a.y, b.x, b.y) <= rSq) {
        return river;
      }
    }
  }
  return null;
}

export function isPointInMountainPeak(x: number, y: number): MountainZone | null {
  for (const mt of MOUNTAIN_ZONES) {
    const nx = (x - mt.x) / mt.rx;
    const ny = (y - mt.y) / mt.ry;
    if (nx * nx + ny * ny <= 1.0) {
      return mt;
    }
  }
  return null;
}

export function isPointInHill(x: number, y: number): HillZone | null {
  for (const h of HILL_ZONES) {
    const nx = (x - h.x) / h.rx;
    const ny = (y - h.y) / h.ry;
    if (nx * nx + ny * ny <= 1.0) {
      return h;
    }
  }
  return null;
}

export interface TopographyInfo {
  kind: TopographyKind;
  name: string;
  label: string;
  moveMult: number;
  blocked: boolean;
  farmBonusPct: number;
  mineBonusPct: number;
  defenseBonusPct: number;
  tradeBonusPct: number;
  buildCostMult: number;
  canBuild: boolean;
  effectText: string;
}

export function getTopographyAt(
  x: number,
  y: number,
  canals: ReadonlyArray<FeudalCanal> = [],
  baseTerrain: 'deep_sea' | 'shallows' | 'sand' | 'grass' | 'lagoon' = 'grass'
): TopographyInfo {
  // Check player-built canals first (priority transit & irrigation corridor)
  const canal = isPointInCanal(x, y, canals);
  if (canal) {
    return {
      kind: 'canal',
      name: canal.name,
      label: `🚢 運河（${canal.name}）`,
      moveMult: 1 + canal.speedBonusPct / 100,
      blocked: false,
      farmBonusPct: canal.farmBonusPct,
      mineBonusPct: 0,
      defenseBonusPct: 5,
      tradeBonusPct: canal.tradeBonusPct,
      buildCostMult: 1.05,
      canBuild: false,
      effectText: `移速 +${canal.speedBonusPct}% · 農耕 +${canal.farmBonusPct}% · 商貿 +${canal.tradeBonusPct}%`,
    };
  }

  if (baseTerrain === 'deep_sea' || baseTerrain === 'shallows') {
    return {
      kind: 'ocean',
      name: baseTerrain === 'shallows' ? '近岸淺海' : '深海',
      label: baseTerrain === 'shallows' ? '🌊 淺海沿岸' : '🌊 外海航道',
      moveMult: 0.9,
      blocked: false,
      farmBonusPct: 0,
      mineBonusPct: 0,
      defenseBonusPct: 0,
      tradeBonusPct: 10,
      buildCostMult: 1.5,
      canBuild: false,
      effectText: '需乘船航行，適宜水師與遠洋貿易',
    };
  }

  const river = isPointInRiver(x, y);
  if (river) {
    return {
      kind: 'river',
      name: river.name,
      label: `💧 河流（${river.name}）`,
      moveMult: 0.85,
      blocked: false,
      farmBonusPct: 22,
      mineBonusPct: 0,
      defenseBonusPct: 10,
      tradeBonusPct: 15,
      buildCostMult: 1.15,
      canBuild: false,
      effectText: '涉水略慢 (-15%) · 沿岸農田灌溉 +22% · 漕運 +15%',
    };
  }

  const mt = isPointInMountainPeak(x, y);
  if (mt) {
    return {
      kind: 'mountain',
      name: mt.name,
      label: `🏔️ 高山（${mt.name}）`,
      moveMult: 0,
      blocked: true,
      farmBonusPct: -30,
      mineBonusPct: 35,
      defenseBonusPct: 40,
      tradeBonusPct: -20,
      buildCostMult: 1.6,
      canBuild: false,
      effectText: '險峻高山阻擋通行，無法直接紮營建造，需繞經山麓或開鑿運河',
    };
  }

  const hill = isPointInHill(x, y);
  if (hill) {
    return {
      kind: 'hill',
      name: hill.name,
      label: `⛰️ 丘陵（${hill.name}）`,
      moveMult: 0.72,
      blocked: false,
      farmBonusPct: -5,
      mineBonusPct: 20,
      defenseBonusPct: 18,
      tradeBonusPct: 0,
      buildCostMult: 1.18,
      canBuild: true,
      effectText: '行軍/移動 -28% · 採礦 +20% · 守城防禦 +18% · 營造成本 +18%',
    };
  }

  if (baseTerrain === 'sand' || baseTerrain === 'lagoon') {
    return {
      kind: 'coast',
      name: baseTerrain === 'lagoon' ? '內陸湖澤' : '濱海沙灘',
      label: baseTerrain === 'lagoon' ? '💧 內陸湖澤' : '🏖️ 濱海沙灘',
      moveMult: 0.94,
      blocked: false,
      farmBonusPct: baseTerrain === 'lagoon' ? 10 : -10,
      mineBonusPct: 0,
      defenseBonusPct: 0,
      tradeBonusPct: 8,
      buildCostMult: 1.05,
      canBuild: true,
      effectText: baseTerrain === 'lagoon' ? '近水灌溉農產 +10%' : '海岸通商便道 +8%',
    };
  }

  return {
    kind: 'plain',
    name: '平疇沃野',
    label: '🌿 平原沃野',
    moveMult: 1.0,
    blocked: false,
    farmBonusPct: 10,
    mineBonusPct: 0,
    defenseBonusPct: 0,
    tradeBonusPct: 5,
    buildCostMult: 1.0,
    canBuild: true,
    effectText: '地勢平坦暢行 · 適合農耕 (+10%) 與築城開坊',
  };
}

export function getCanalAggregateBonuses(canals: ReadonlyArray<FeudalCanal> = []): {
  farmBonusPct: number;
  tradeBonusPct: number;
  speedBonusPct: number;
  count: number;
} {
  if (!canals || canals.length === 0) {
    return { farmBonusPct: 0, tradeBonusPct: 0, speedBonusPct: 0, count: 0 };
  }
  const farmBonusPct = Math.min(75, canals.reduce((s, c) => s + c.farmBonusPct, 0));
  const tradeBonusPct = Math.min(90, canals.reduce((s, c) => s + c.tradeBonusPct, 0));
  const speedBonusPct = Math.min(45, Math.round(canals.reduce((s, c) => s + c.speedBonusPct * 0.45, 0)));
  return { farmBonusPct, tradeBonusPct, speedBonusPct, count: canals.length };
}

export function clampOutsideMountains(x: number, y: number): { x: number; y: number } {
  let outX = x;
  let outY = y;
  for (const mt of MOUNTAIN_ZONES) {
    const dx = outX - mt.x;
    const dy = outY - mt.y;
    const nx = dx / mt.rx;
    const ny = dy / mt.ry;
    const d2 = nx * nx + ny * ny;
    if (d2 < 1.02) {
      const ang = Math.atan2(ny, nx);
      outX = mt.x + Math.cos(ang) * mt.rx * 1.04;
      outY = mt.y + Math.sin(ang) * mt.ry * 1.04;
    }
  }
  return { x: outX, y: outY };
}

// ============================================================================
// System G: Department Requests & Open Custom Departments
// ============================================================================

export const CUSTOM_DEPT_DUTIES: Record<
  CustomDepartmentDuty,
  { label: string; icon: string; bonusPer10StaffPct: number; effectDesc: string }
> = {
  farming: { label: '農田督墾', icon: '🌾', bonusPer10StaffPct: 4, effectDesc: '每日提升全國農牧產糧' },
  mining: { label: '礦冶採掘', icon: '⛏️', bonusPer10StaffPct: 4, effectDesc: '提升木石鐵煤採掘效率' },
  commerce: { label: '市舶鹽鐵', icon: '💰', bonusPer10StaffPct: 5, effectDesc: '增加每日稅收與商市利潤' },
  engineering: { label: '修路營造', icon: '🏗️', bonusPer10StaffPct: 3, effectDesc: '降低築城、道路與運河工程耗費' },
  defense: { label: '軍器邊防', icon: '🛡️', bonusPer10StaffPct: 5, effectDesc: '強化全島城防與各兵種戰力' },
  settlement: { label: '戶籍招撫', icon: '🏘️', bonusPer10StaffPct: 6, effectDesc: '擴大坊市人口容量並穩定民心' },
};

export function getCustomDepartmentMaxSlots(feudal?: FeudalState | null): number {
  const techBonus = getTechBonuses(feudal?.techLevels).extraCustomDepts;
  return 2 + techBonus;
}

export function isCustomDepartmentUnlocked(island: Pick<IslandState, 'day' | 'civilization'>): {
  unlocked: boolean;
  reason: string;
} {
  const feudal = island.civilization.feudal;
  const minEra = island.civilization.era === 'feudal' || island.civilization.era === 'industrial';
  if (!minEra) {
    return { unlocked: false, reason: '需進入「封建社會」才可設立自創獨立部門。' };
  }
  const hasBase =
    island.day >= 12 ||
    (feudal?.housing.commonerCount ?? 0) >= 2 ||
    (feudal?.cities?.length ?? 0) >= 1;
  if (!hasBase) {
    return { unlocked: false, reason: '需第 12 天以上或領地已有 2 處以上平民聚落始可建署。' };
  }
  return { unlocked: true, reason: '已達發展門檻，可自由設立並命名專屬新部門！' };
}

export function computeCustomDeptBonuses(customDepts: ReadonlyArray<CustomDepartment> = []): {
  farmingPct: number;
  miningPct: number;
  commercePct: number;
  buildDiscountPct: number;
  defensePct: number;
  settlementPct: number;
  totalSalaryGold: number;
  totalSalaryFood: number;
} {
  let farmingPct = 0;
  let miningPct = 0;
  let commercePct = 0;
  let buildDiscountPct = 0;
  let defensePct = 0;
  let settlementPct = 0;
  let totalSalaryGold = 0;
  let totalSalaryFood = 0;

  for (const d of customDepts) {
    totalSalaryGold += d.dailySalaryGold;
    totalSalaryFood += d.dailySalaryFood;
    const eff = d.bonusPct;
    if (d.dutyKind === 'farming') farmingPct += eff;
    else if (d.dutyKind === 'mining') miningPct += eff;
    else if (d.dutyKind === 'commerce') commercePct += eff;
    else if (d.dutyKind === 'engineering') buildDiscountPct += eff;
    else if (d.dutyKind === 'defense') defensePct += eff;
    else if (d.dutyKind === 'settlement') settlementPct += eff;
  }

  return {
    farmingPct,
    miningPct,
    commercePct,
    buildDiscountPct: Math.min(20, buildDiscountPct),
    defensePct,
    settlementPct,
    totalSalaryGold,
    totalSalaryFood,
  };
}

export function seedInitialDeptRequests(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState
): DepartmentRequest[] {
  const day = island.day ?? 1;
  const reqs: DepartmentRequest[] = [];

  if (feudal.roads.level < 3) {
    const nextLv = feudal.roads.level + 1;
    reqs.push({
      id: `dreq-road-d${day}`,
      deptId: 'works',
      deptName: '🏛️ 工部 · 營繕司',
      proposerName: '工部營繕郎',
      title: `此區急需修築 Lv.${nextLv} 官道以疏通貨流`,
      description: '王城與農牧工坊之間車馬擁塞，泥濘小徑拖慢物資與商稅入庫，請准修築升級道路。',
      costGold: nextLv >= 2 ? 2 : 1,
      costWood: 120 * nextLv,
      costStone: 90 * nextLv,
      costIron: 0,
      costFood: 0,
      rewardSummary: `道路升級至 Lv.${nextLv}（移速 +${nextLv * 10}%、市場賣價與日稅提升）`,
      effectKind: 'upgrade_road',
      status: 'pending',
      createdDay: day,
    });
  }

  if ((feudal.canals?.length ?? 0) === 0) {
    reqs.push({
      id: `dreq-canal-d${day}`,
      deptId: 'agriculture',
      deptName: '🌾 戶部 · 司農司',
      proposerName: '司農司主事',
      title: '玉帶河西岸缺水，請開鑿「玉帶引水渠」',
      description: '西境農田遇風季易減產，若引玉帶長河修通引水運河，農產與西行運輸可大幅提升。',
      costGold: 1,
      costWood: 220,
      costStone: 140,
      costIron: 0,
      costFood: 0,
      rewardSummary: '建成「玉帶引水渠」（全國農耕 +20%、商貿 +14%、運河航速 +25%）',
      effectKind: 'build_canal',
      status: 'pending',
      createdDay: day,
    });
  }

  reqs.push({
    id: `dreq-archer-d${day}`,
    deptId: 'war',
    deptName: '⚔️ 兵部 · 武庫司',
    proposerName: '兵部參軍',
    title: '邊海不寧，請補充連弩弓兵 2 營（1,000 人）',
    description: '目前軍中僅有守備軍，缺乏遠程弓弩部隊應對丘陵與海防敵襲，請撥材募練。',
    costGold: 2,
    costWood: 44,
    costStone: 0,
    costIron: 12,
    costFood: 60,
    rewardSummary: '連弩弓兵 +2 營（實增 1,000 精銳弓手、全島防禦與野戰戰力提升）',
    effectKind: 'recruit_unit',
    status: 'pending',
    createdDay: day,
  });

  return reqs;
}

// ============================================================================
// System H: Regency & Authority Delegation
// ============================================================================

export function createInitialRegencyState(): RegencyState {
  return {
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
  };
}

export function getTalentOverallAbility(t: TalentCandidate): number {
  const vals = Object.values(t.stats ?? {});
  const maxStat = vals.length > 0 ? Math.max(...vals) : 50;
  const avgStat = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 40;
  return Math.min(99, Math.round(maxStat * 0.65 + avgStat * 0.25 + t.stars * 2));
}

export function runRegentMemorialStep(
  island: IslandState,
  feudal: FeudalState,
  market: TalentMarketState,
  resolveMemorialFn: (
    isl: IslandState,
    feu: FeudalState,
    mkt: TalentMarketState,
    memorialId: string,
    decision: 'approve' | 'reject'
  ) => { ok: boolean; error?: string; summary: string },
  draftMemorialFn: (
    isl: IslandState,
    feu: FeudalState,
    mkt: TalentMarketState,
    kind: FeudalMemorial['kind']
  ) => FeudalMemorial
): RegencyLogEntry[] {
  const regency = feudal.regency;
  if (!regency || regency.authorityHolder !== 'regent' || !regency.regentTalentId) return [];
  const regent = market.hired.find((h) => h.id === regency.regentTalentId);
  const regentName = regent?.name ?? regency.regentName ?? '攝政大臣';
  const loyalty = regent?.loyalty ?? regency.regentLoyalty ?? 70;
  const ability = regent ? getTalentOverallAbility(regent) : (regency.regentAbility ?? 65);
  regency.regentLoyalty = loyalty;
  regency.regentAbility = ability;

  const gov = feudal.government;
  if (!gov) return [];
  if (!Array.isArray(gov.memorials)) gov.memorials = [];

  // Ensure at least 1 pending memorial exists during expedition so regency produces real visible action
  let pending = gov.memorials.filter((m) => m.status === 'pending' || m.status === 'debated');
  if (pending.length === 0) {
    const pool: FeudalMemorial['kind'][] = ['open_ranch', 'relief_granary', 'tax_reform', 'build_fortress', 'expand_army'];
    const lastTitle = regency.logs[0]?.actionTitle ?? '';
    const lastKind: FeudalMemorial['kind'] | null =
      lastTitle.includes('農田') || lastTitle.includes('養豬') ? 'open_ranch'
        : lastTitle.includes('賑') || lastTitle.includes('義倉') ? 'relief_granary'
          : lastTitle.includes('稅') ? 'tax_reform'
            : lastTitle.includes('要塞') || lastTitle.includes('邊防') ? 'build_fortress'
              : lastTitle.includes('守備軍') || lastTitle.includes('兵部') ? 'expand_army'
                : null;
    const candidates = pool.filter(
      (k) => k !== lastKind && !(k === 'tax_reform' && feudal.taxRate === 'low')
    );
    const kind = candidates[island.day % candidates.length] ?? pool[island.day % pool.length];
    const generated = draftMemorialFn(island, feudal, market, kind);
    gov.memorials = [generated, ...gov.memorials].slice(0, 14);
    pending = [generated];
  }

  const treasury = island.civilization.treasury;
  const createdLogs: RegencyLogEntry[] = [];

  for (const mem of pending.slice(0, 2)) {
    let goldDelta = 0;
    let foodDelta = 0;
    let moodDelta = 0;
    let armyDelta = 0;

    // Low loyalty risks embezzlement
    if (loyalty < 55) {
      const siphonGold = Math.min(treasury.gold, Math.max(1, Math.min(4, Math.floor(treasury.gold * 0.2))));
      if (siphonGold > 0) {
        treasury.gold -= siphonGold;
        feudal.embezzledTotalGold = (feudal.embezzledTotalGold ?? 0) + siphonGold;
        goldDelta -= siphonGold;
      }
      mem.status = 'rejected';
      mem.resolutionNote = `第 ${island.day} 天攝政「${regentName}」私自批覆並剋扣國庫！`;
      for (const g of feudal.population) {
        g.mood = Math.max(0, g.mood - 4);
      }
      moodDelta = -4;
      const entry: RegencyLogEntry = {
        id: `rlog-${island.day}-${Math.random().toString(36).slice(2, 6)}`,
        day: island.day,
        regentName,
        actionTitle: mem.title,
        decision: 'embezzled',
        summary: `⚠️ 攝政「${regentName}」(忠誠 ${loyalty}%) 藉批覆「${mem.title}」趁機截留公帑 ${Math.abs(goldDelta)} 金，民心 -4%！`,
        goldDelta,
        foodDelta: 0,
        moodDelta,
        armyDelta: 0,
      };
      regency.logs = [entry, ...regency.logs].slice(0, 20);
      createdLogs.push(entry);
      continue;
    }

    const canAfford =
      treasury.gold >= mem.costGold &&
      treasury.food >= mem.costFood &&
      treasury.wood >= mem.costWood &&
      treasury.iron >= mem.costIron;

    // Low ability risks blunder decisions even with decent loyalty
    if (ability < 52 && !canAfford) {
      // Blunder: forces hasty tax squeeze or grain waste
      const wastedFood = Math.min(treasury.food, 80);
      treasury.food -= wastedFood;
      foodDelta = -wastedFood;
      for (const g of feudal.population) g.mood = Math.max(0, g.mood - 3);
      moodDelta = -3;
      mem.status = 'rejected';
      mem.resolutionNote = `第 ${island.day} 天攝政「${regentName}」處置失當，浪費糧食 ${wastedFood}。`;
      const entry: RegencyLogEntry = {
        id: `rlog-${island.day}-${Math.random().toString(36).slice(2, 6)}`,
        day: island.day,
        regentName,
        actionTitle: mem.title,
        decision: 'blunder',
        summary: `❗ 攝政「${regentName}」(能力 ${ability}) 誤判府庫帳目，折損儲糧 ${wastedFood}、民心 -3%。`,
        goldDelta: 0,
        foodDelta,
        moodDelta,
        armyDelta: 0,
      };
      regency.logs = [entry, ...regency.logs].slice(0, 20);
      createdLogs.push(entry);
      continue;
    }

    // High/normal competence decision
    const avgMood =
      feudal.population.length > 0
        ? feudal.population.reduce((s, p) => s + p.mood, 0) / feudal.population.length
        : 65;

    const shouldApprove =
      canAfford &&
      (mem.kind === 'relief_granary' ||
        mem.kind === 'open_ranch' ||
        mem.kind === 'tax_reform' ||
        (ability >= 68 && treasury.gold >= mem.costGold + 2) ||
        (mem.kind === 'expand_army' && avgMood >= 50 && treasury.food > 400));

    const goldBefore = treasury.gold;
    const foodBefore = treasury.food;
    const armyBefore = feudal.order.armyCount;
    const res = resolveMemorialFn(island, feudal, market, mem.id, shouldApprove ? 'approve' : 'reject');
    if (res.ok) {
      goldDelta = treasury.gold - goldBefore;
      foodDelta = treasury.food - foodBefore;
      armyDelta = feudal.order.armyCount - armyBefore;
      mem.resolutionNote = `第 ${island.day} 天攝政「${regentName}」代批：${shouldApprove ? '準奏施行' : '暫予駁回'}。`;
      const entry: RegencyLogEntry = {
        id: `rlog-${island.day}-${Math.random().toString(36).slice(2, 6)}`,
        day: island.day,
        regentName,
        actionTitle: mem.title,
        decision: shouldApprove ? 'approved' : 'rejected',
        summary: `🏛️ 攝政「${regentName}」代批【${shouldApprove ? '準奏' : '駁回'}】${mem.title}（金 ${goldDelta >= 0 ? '+' : ''}${goldDelta}、糧 ${foodDelta >= 0 ? '+' : ''}${foodDelta}${armyDelta !== 0 ? `、兵力 +${armyDelta}` : ''}）`,
        goldDelta,
        foodDelta,
        moodDelta,
        armyDelta,
      };
      const isDup = regency.logs.some(
        (lg) => lg.day === entry.day && lg.actionTitle === entry.actionTitle && lg.decision === entry.decision
      );
      if (!isDup) {
        regency.logs = [entry, ...regency.logs].slice(0, 20);
        createdLogs.push(entry);
      }
    }
  }

  return createdLogs;
}

// ============================================================================
// System I: Autonomous Generals & Conversational Commands
// ============================================================================

export function getGeneralPersonality(t: TalentCandidate): GeneralPersonalityId {
  const sum = t.name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  if ((t.loyalty ?? 75) < 55) return 'ambitious';
  const mod = sum % 3;
  if (mod === 0) return 'steadfast';
  if (mod === 1) return 'bold';
  return 'cautious';
}

export function parseGeneralDirective(commandText: string): GeneralTacticId {
  const txt = (commandText || '').trim().toLowerCase();
  if (!txt) return 'full_autonomy';
  if (txt.includes('撤退') || txt.includes('寡不敵眾') || txt.includes('retreat') || txt.includes('保全')) {
    return 'retreat_if_outnumbered';
  }
  if (txt.includes('補給') || txt.includes('糧道') || txt.includes('護送') || txt.includes('supply')) {
    return 'protect_supply';
  }
  if (txt.includes('守') || txt.includes('防禦') || txt.includes('固守') || txt.includes('要塞') || txt.includes('hold')) {
    return 'hold_fortress';
  }
  if (txt.includes('攻') || txt.includes('打') || txt.includes('突襲') || txt.includes('進軍') || txt.includes('attack')) {
    return 'assault_target';
  }
  return 'full_autonomy';
}

export function simulateGeneralCampaign(params: {
  island: IslandState;
  feudal: FeudalState;
  general: TalentCandidate;
  targetId: string;
  targetName: string;
  enemyStrength: number;
  isIslandAssault: boolean;
  commandText: string;
  unitsCommitted: Partial<MilitaryUnitCounts>;
}): GeneralCampaign {
  const { island, feudal, general, targetId, targetName, enemyStrength, isIslandAssault, commandText, unitsCommitted } =
    params;
  const loyalty = general.loyalty ?? 75;
  const abilityScore = Math.min(
    99,
    Math.round(
      Math.max(general.stats.war ?? 40, general.stats.military ?? 40, general.stats.naval ?? 40) * 0.72 +
        general.stars * 4
    )
  );
  const personality = getGeneralPersonality(general);
  const parsedTactic = parseGeneralDirective(commandText);
  const techMilitaryPct = getTechBonuses(feudal.techLevels).militaryPowerPct;
  const trainingPct = (feudal.unitTrainingLevel ?? 0) * 8;

  // Compute committed power with combined arms synergy
  let rawPower = 0;
  let totalUnitCount = 0;
  for (const id of MILITARY_UNIT_ORDER) {
    const cnt = Math.max(0, Math.floor(unitsCommitted[id] ?? 0));
    if (cnt <= 0) continue;
    totalUnitCount += cnt;
    const meta = MILITARY_UNIT_META[id];
    let unitBonus = meta.combatPower;
    if (isIslandAssault && id === 'naval') unitBonus += meta.navalBonus;
    if (parsedTactic === 'hold_fortress') unitBonus = Math.max(unitBonus, meta.defensePower + 3);
    if (id === 'siege') unitBonus += Math.round(meta.siegeBonus * 0.5);
    rawPower += cnt * unitBonus;
  }

  // Ability & Loyalty modifiers
  const abilityMult = abilityScore >= 75 ? 1.24 : abilityScore >= 55 ? 1.06 : 0.84;
  const loyaltyMult = loyalty >= 75 ? 1.08 : loyalty < 50 ? 0.85 : 1.0;

  // Autonomous decision trace
  const decisions: string[] = [];
  if (parsedTactic === 'full_autonomy') {
    if (abilityScore >= 70 && loyalty >= 70) {
      decisions.push(
        `將領「${general.name}」（能力 ${abilityScore}·忠誠 ${loyalty}%）全權統籌：採「弓弩先制＋騎步夾擊」陣形。`
      );
    } else if (loyalty < 55) {
      decisions.push(`將領「${general.name}」心懷私念（忠誠 ${loyalty}%），刻意保留親衛實力、不願死戰。`);
    } else {
      decisions.push(`將領「${general.name}」（能力 ${abilityScore}）依常規兵法結陣推進行軍。`);
    }
  } else {
    const tacticNames: Record<GeneralTacticId, string> = {
      hold_fortress: '固守要塞陣地',
      assault_target: '強攻敵陣奪島',
      retreat_if_outnumbered: '見機撤退保兵',
      protect_supply: '掩護糧道補給',
      full_autonomy: '自主臨機決斷',
    };
    decisions.push(`接獲主君手諭「${commandText || tacticNames[parsedTactic]}」，判定戰術為【${tacticNames[parsedTactic]}】。`);
  }

  let stanceMult = 1.0;
  if (parsedTactic === 'assault_target') {
    stanceMult = 1.15;
    decisions.push('前鋒全軍壓上猛攻敵壘（攻擊 +15%，但戰損風險較高）。');
  } else if (parsedTactic === 'hold_fortress') {
    stanceMult = 1.12;
    decisions.push('就地築起鹿砦拒馬堅守反擊（減傷 45%）。');
  } else if (parsedTactic === 'protect_supply') {
    stanceMult = 1.04;
    decisions.push('分兵護衛輜重與水上補給線，避免斷糧潰散。');
  }

  const effectivePower = Math.round(
    rawPower * (1 + (techMilitaryPct + trainingPct) / 100) * abilityMult * loyaltyMult * stanceMult
  );
  const powerRatio = effectivePower / Math.max(1, enemyStrength);

  // Check tactical retreat rule (either ordered or smart high-ability autonomy)
  const shouldRetreat =
    (parsedTactic === 'retreat_if_outnumbered' && powerRatio < 0.95) ||
    (parsedTactic === 'full_autonomy' && abilityScore >= 72 && personality !== 'bold' && powerRatio < 0.78) ||
    (loyalty < 50 && powerRatio < 1.1);

  let outcome: GeneralCampaign['outcome'];
  let casualtiesUnits = 0;
  let lootGold = 0;
  let lootIron = 0;
  let lootCoal = 0;
  let lootWood = 0;
  let outcomeSummary = '';

  if (shouldRetreat) {
    outcome = 'tactical_retreat';
    casualtiesUnits = Math.max(0, Math.min(totalUnitCount - 1, Math.floor(totalUnitCount * 0.1)));
    decisions.push(
      abilityScore >= 65
        ? `敵我戰力懸殊（我 ${effectivePower} vs 敵 ${enemyStrength}），果斷執行有序撤退，保全 ${totalUnitCount - casualtiesUnits} 營主力！`
        : `因兵力受阻與補給吃緊，全軍撤回本島休整。`
    );
    outcomeSummary = `將領「${general.name}」於「${targetName}」審時度勢有序撤退，保全大部兵力（損耗 ${casualtiesUnits} 營）。`;
  } else if (powerRatio >= 1.35) {
    outcome = 'decisive_victory';
    casualtiesUnits = parsedTactic === 'hold_fortress' ? 0 : Math.min(totalUnitCount - 1, Math.floor(totalUnitCount * 0.08));
    lootGold = loyalty < 55 ? 2 : 5;
    lootIron = 90;
    lootCoal = 35;
    lootWood = 140;
    decisions.push(`大獲全勝！我軍戰力 ${effectivePower} 壓倒敵軍 ${enemyStrength}，直破目標並繳獲大量輜重。`);
    outcomeSummary = `🏆 大勝！「${general.name}」攻克「${targetName}」，斬獲金+${lootGold} 鐵+${lootIron} 煤+${lootCoal} 木+${lootWood}！`;
  } else if (powerRatio >= 1.0) {
    outcome = 'victory';
    casualtiesUnits = Math.min(totalUnitCount - 1, Math.max(1, Math.floor(totalUnitCount * (parsedTactic === 'hold_fortress' ? 0.1 : 0.2))));
    lootGold = loyalty < 55 ? 1 : 3;
    lootIron = 55;
    lootCoal = 20;
    lootWood = 80;
    decisions.push(`苦戰克敵！我方 ${effectivePower} 擊破敵防 ${enemyStrength}，達成戰略目標。`);
    outcomeSummary = `⚔️ 勝利！「${general.name}」擊潰「${targetName}」守軍（折損 ${casualtiesUnits} 營），帶回戰利品！`;
  } else {
    outcome = 'defeat';
    casualtiesUnits = Math.max(1, Math.min(totalUnitCount, Math.ceil(totalUnitCount * (parsedTactic === 'hold_fortress' ? 0.25 : 0.45))));
    decisions.push(`強攻受挫（我 ${effectivePower} vs 敵 ${enemyStrength}），部隊遭敵夾擊敗退。`);
    outcomeSummary = `💥 敗退：「${general.name}」進攻「${targetName}」失利，折損 ${casualtiesUnits} 營（${casualtiesUnits * POP_RATIO_SOLDIER} 人）。`;
  }

  if (loyalty < 55 && lootGold > 0) {
    decisions.push(`⚠️ 傳聞「${general.name}」因忠誠偏低，私下扣留部分戰利金銀。`);
  }

  return {
    id: `camp-d${island.day}-${Math.random().toString(36).slice(2, 6)}`,
    day: island.day,
    generalTalentId: general.id,
    generalName: general.name,
    loyalty,
    abilityScore,
    personality,
    targetId,
    targetName,
    commandText: commandText.trim() || '（無特諭 · 由將領全權自主指揮）',
    parsedTactic,
    unitsCommitted,
    totalCommittedPower: effectivePower,
    enemyStrength,
    decisions,
    outcome,
    outcomeSummary,
    lootGold,
    lootIron,
    lootCoal,
    lootWood,
    casualtiesUnits,
  };
}

// ============================================================================
// System J: Scaled Population (1:1 Official, 1:1000 Commoner, 1:500 Soldier)
// ============================================================================

export function getRealPopulationSummary(
  island: Pick<IslandState, 'civilization'>,
  feudal: FeudalState
): PopulationScaleSummary {
  const officialCount = island.civilization.talentMarket?.hired?.length ?? 0;
  const baseCommoners = feudal.population
    .filter((g) => g.id !== 'guards')
    .reduce((s, g) => s + Math.max(0, g.count), 0);
  const cityUnits = (feudal.cities ?? []).reduce((s, c) => s + Math.max(0, c.population), 0);
  const settlerUnits = Math.max(0, feudal.urbanSettlerUnits ?? 0);
  const commonerUnits = baseCommoners + cityUnits + settlerUnits;

  const soldierUnits = feudal.militaryUnits
    ? getTotalMilitaryUnitCount(feudal.militaryUnits)
    : Math.max(0, feudal.order.armyCount);

  const realCommoners = commonerUnits * POP_RATIO_COMMONER;
  const realSoldiers = soldierUnits * POP_RATIO_SOLDIER;
  const realTotalPopulation = officialCount * POP_RATIO_OFFICIAL + realCommoners + realSoldiers;

  // Housing capacity calculation (scaled by 1,000 per commoner unit + city houses + urban charter)
  const tierCaps = [6, 14, 24, 38, 60];
  const cTierCap = tierCaps[Math.min(tierCaps.length - 1, Math.max(0, feudal.housing.commonerLevel))];
  const baseCommonerCap = feudal.housing.commonerCount * cTierCap;
  const cityCap = (feudal.cities ?? []).reduce((s, c) => s + c.commonerHouseCount * (tierCaps[Math.min(4, c.commonerHouseLevel)] ?? 14) + c.level * 40, 0);
  const charterBonusUnits = (feudal.urbanCharterLevel ?? 0) * 160;
  const techMult = getTechBonuses(feudal.techLevels).populationCapMult;
  const customSettlementPct = computeCustomDeptBonuses(feudal.customDepartments ?? []).settlementPct;
  const realHousingCapacity = Math.round(
    (baseCommonerCap + cityCap + charterBonusUnits) * POP_RATIO_COMMONER * techMult * (1 + customSettlementPct / 100)
  );

  return {
    officialCount,
    commonerUnits,
    realCommoners,
    soldierUnits,
    realSoldiers,
    realTotalPopulation,
    realHousingCapacity,
    targetPopulation: TARGET_NATION_POPULATION,
  };
}

export function buildConciseDeptDailySummaries(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState,
  market: TalentMarketState
): DepartmentDailySummary[] {
  const day = island.day;
  const byId = new Map(market.hired.map((t) => [t.id, t]));
  const dirName = (dept: keyof TalentMarketState['directors'], fallback: string) => {
    const id = market.directors[dept];
    return (id ? byId.get(id)?.name : null) ?? fallback;
  };
  const pendingReqs = (feudal.deptRequests ?? []).filter((r) => r.status === 'pending');
  const pendingMem = (feudal.government?.memorials ?? []).filter((m) => m.status === 'pending' || m.status === 'debated');
  const mil = computeMilitarySummary(feudal);
  const pop = getRealPopulationSummary(island, feudal);

  const list: DepartmentDailySummary[] = [
    {
      deptId: 'revenue',
      deptName: '💰 戶部 · 司農與財政',
      directorName: dirName('revenue', '戶部代辦'),
      summary: `管轄全國 ${pop.realCommoners.toLocaleString()} 名庶民戶籍稅賦，日常微調均已自動入庫結算。`,
      exceptionCount: pendingReqs.filter((r) => r.deptId === 'revenue' || r.deptId === 'agriculture').length,
      day,
    },
    {
      deptId: 'works',
      deptName: '🏛️ 工部 · 營繕水利',
      directorName: dirName('works', '工部代辦'),
      summary: `維護 Lv.${feudal.roads.level} 道路與 ${(feudal.canals ?? []).length} 條運河，僅將重大工程提案送交御覽。`,
      exceptionCount: pendingReqs.filter((r) => r.deptId === 'works').length,
      day,
    },
    {
      deptId: 'war',
      deptName: '⚔️ 兵部 · 軍鎮邊防',
      directorName: dirName('war', '兵部代辦'),
      summary: `統轄 ${mil.totalUnits} 營（實兵 ${mil.realSoldiers.toLocaleString()} 人），日常操練與換防自行處理。`,
      exceptionCount: pendingReqs.filter((r) => r.deptId === 'war').length + pendingMem.filter((m) => m.proposerDepartment === 'war').length,
      day,
    },
  ];

  for (const cd of feudal.customDepartments ?? []) {
    list.push({
      deptId: cd.id,
      deptName: `${CUSTOM_DEPT_DUTIES[cd.dutyKind].icon} ${cd.name}`,
      directorName: cd.directorName ?? '署內代理主事',
      summary: cd.lastSummary ?? `率 ${cd.staffCount} 名書吏執行「${CUSTOM_DEPT_DUTIES[cd.dutyKind].label}」（加成 +${cd.bonusPct}%）。`,
      exceptionCount: 0,
      day,
    });
  }

  return list;
}

export function ensureExtendedFeudalSystems(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState
): void {
  if (!feudal.militaryUnits) {
    feudal.militaryUnits = createInitialMilitaryUnits(feudal.order?.armyCount ?? 4);
  } else {
    for (const id of MILITARY_UNIT_ORDER) {
      if (typeof feudal.militaryUnits[id] !== 'number') {
        feudal.militaryUnits[id] = 0;
      }
    }
  }
  // Keep legacy order.armyCount synchronized with total military unit count
  const totalUnits = getTotalMilitaryUnitCount(feudal.militaryUnits);
  if (totalUnits > 0 || feudal.order.armyCount === 0) {
    feudal.order.armyCount = totalUnits;
  } else if (feudal.order.armyCount > 0 && totalUnits === 0) {
    feudal.militaryUnits.guard = feudal.order.armyCount;
  }

  feudal.unitTrainingLevel = feudal.unitTrainingLevel ?? 0;

  if (!feudal.techLevels) {
    feudal.techLevels = createInitialTechLevels();
  } else {
    const def = createInitialTechLevels();
    for (const key of TECH_ORDER) {
      feudal.techLevels[key] = feudal.techLevels[key] ?? def[key];
    }
  }

  if (!Array.isArray(feudal.canals)) {
    feudal.canals = [];
  }

  if (!Array.isArray(feudal.deptRequests)) {
    feudal.deptRequests = seedInitialDeptRequests(island, feudal);
  }

  if (!Array.isArray(feudal.customDepartments)) {
    feudal.customDepartments = [];
  }

  if (!feudal.regency) {
    feudal.regency = createInitialRegencyState();
  } else {
    feudal.regency.logs = feudal.regency.logs ?? [];
    feudal.regency.authorityHolder = feudal.regency.authorityHolder ?? 'monarch';
  }

  if (!Array.isArray(feudal.generalCampaigns)) {
    feudal.generalCampaigns = [];
  }

  feudal.urbanCharterLevel = feudal.urbanCharterLevel ?? 0;
  feudal.urbanSettlerUnits = feudal.urbanSettlerUnits ?? 0;

  if (!Array.isArray(feudal.deptDailySummaries) || feudal.deptDailySummaries.length === 0) {
    const mkt = island.civilization?.talentMarket;
    if (mkt) {
      feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, mkt);
    } else {
      feudal.deptDailySummaries = [];
    }
  }
}

export function resolveDepartmentRequestEffect(
  island: IslandState,
  feudal: FeudalState,
  effectKind: DepartmentRequestEffect
): string {
  if (effectKind === 'upgrade_road') {
    if (feudal.roads.level < 3) {
      feudal.roads.level += 1;
      feudal.roads.segments += 1;
      return `道路升級至 Lv.${feudal.roads.level}！`;
    }
    feudal.roads.segments += 1;
    return '道路網再擴建 1 段！';
  }
  if (effectKind === 'build_housing') {
    feudal.housing.commonerCount += 1;
    return `平民聚落增建 1 處（共 ${feudal.housing.commonerCount} 處）！`;
  }
  if (effectKind === 'build_canal') {
    const builtIds = new Set((feudal.canals ?? []).map((c) => c.id));
    const tpl = CANAL_TEMPLATES.find((t) => !builtIds.has(t.id));
    if (tpl) {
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
      return `開鑿建成「${tpl.name}」！`;
    }
    return '已疏浚現有運河航道！';
  }
  if (effectKind === 'expand_farmland') {
    if (feudal.farming) feudal.farming.farmlandCount += 1;
    return '新增領地良田 1 處！';
  }
  if (effectKind === 'recruit_unit') {
    ensureExtendedFeudalSystems(island, feudal);
    feudal.militaryUnits!.archer += 2;
    feudal.order.armyCount = getTotalMilitaryUnitCount(feudal.militaryUnits);
    return `連弩弓兵 +2 營（現總兵力 ${feudal.order.armyCount} 營）！`;
  }
  if (effectKind === 'relief_granary') {
    for (const g of feudal.population) g.mood = Math.min(100, g.mood + 10);
    return '全境施糧安民，民心 +10%！';
  }
  if (effectKind === 'expand_charter') {
    feudal.urbanCharterLevel = (feudal.urbanCharterLevel ?? 0) + 1;
    feudal.urbanSettlerUnits = (feudal.urbanSettlerUnits ?? 0) + 60;
    return '新設坊市並遷入 60,000 名百姓！';
  }
  feudal.order.wallLevel = Math.min(3, feudal.order.wallLevel + 1);
  return '加固城防工事！';
}
