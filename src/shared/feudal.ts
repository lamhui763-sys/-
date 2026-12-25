import type {
  CivilizationTreasury,
  CourtPolicyId,
  EraId,
  FeudalCity,
  FeudalConsequenceReport,
  FeudalFarmingState,
  FeudalFortress,
  FeudalGovernmentState,
  FeudalHousingState,
  FeudalLedgerEntry,
  FeudalMemorial,
  FeudalOrderState,
  FeudalPopulationGroup,
  FeudalRebellionChoice,
  FeudalRoadState,
  FeudalState,
  IslandState,
  LawLevelId,
  MarketItemKey,
  MarketItemState,
  MemorialKind,
  MemorialOpinion,
  MinistryId,
  TalentCandidate,
  TalentDepartmentId,
  TaxCollectionRecord,
  TalentMarketState,
  TalentRank,
  TaxRateId,
} from './types';
import {
  buildConciseDeptDailySummaries,
  computeCustomDeptBonuses,
  computeMilitarySummary,
  createInitialMilitaryUnits,
  createInitialRegencyState,
  createInitialTechLevels,
  ensureExtendedFeudalSystems,
  getCanalAggregateBonuses,
  getRealPopulationSummary,
  getTechBonuses,
  getTotalMilitaryUnitCount,
  runRegentMemorialStep,
  seedInitialDeptRequests,
} from './systems';
import {
  buildPriceReport,
  ensureGovernanceExtensions,
  ensureMinisterPsychology,
  evolveMinistersAndCheckRebellion,
  getUnifiedMinisterAbility,
  rollHarvestForDay,
  stepTradeCaravansAndBandits,
} from './governance';
import {
  ensureInnerCourtState,
  runInnerCourtDailySettlement,
} from './innerCourt';

export const MARKET_ITEM_ORDER: MarketItemKey[] = ['wood', 'stone', 'iron', 'coal', 'food', 'water'];

export const MARKET_ITEM_META: Record<
  MarketItemKey,
  { label: string; icon: string; basePrice: number; batchSize: number; unitLabel: string }
> = {
  wood: { label: '原木', icon: '🪵', basePrice: 0.08, batchSize: 100, unitLabel: '100木' },
  stone: { label: '石材', icon: '🪨', basePrice: 0.14, batchSize: 50, unitLabel: '50石' },
  iron: { label: '鐵礦', icon: '⛏️', basePrice: 0.06, batchSize: 80, unitLabel: '80鐵' },
  coal: { label: '煤炭', icon: '🔥', basePrice: 0.16, batchSize: 40, unitLabel: '40煤' },
  food: { label: '糧食', icon: '🌾', basePrice: 0.05, batchSize: 200, unitLabel: '200糧' },
  water: { label: '淡水', icon: '💧', basePrice: 0.03, batchSize: 200, unitLabel: '200水' },
};

export const COMMONER_HOUSING_TIERS = [
  { level: 0, name: '無屋露宿', capPerUnit: 0, moodBonus: -20, costWood: 0, costStone: 0, costGold: 0 },
  { level: 1, name: '茅屋', capPerUnit: 12, moodBonus: 0, costWood: 80, costStone: 20, costGold: 0 },
  { level: 2, name: '木屋', capPerUnit: 20, moodBonus: 8, costWood: 180, costStone: 60, costGold: 1 },
  { level: 3, name: '瓦房', capPerUnit: 32, moodBonus: 18, costWood: 320, costStone: 140, costGold: 3 },
  { level: 4, name: '民居大院', capPerUnit: 48, moodBonus: 28, costWood: 520, costStone: 260, costGold: 5 },
] as const;

export const FORTRESS_TIERS = [
  { level: 1, name: '邊防哨堡', defenseBonus: 45, garrisonCap: 8, costWood: 160, costStone: 140, costIron: 60, costGold: 2 },
  { level: 2, name: '石砌要塞', defenseBonus: 95, garrisonCap: 16, costWood: 260, costStone: 260, costIron: 120, costGold: 4 },
  { level: 3, name: '鎮國大關', defenseBonus: 160, garrisonCap: 28, costWood: 400, costStone: 420, costIron: 220, costGold: 7 },
] as const;

export const FARMING_FACILITY_META = {
  farmland: { label: '領地農田', icon: '🌾', baseFoodPerUnit: 18, waterPerUnit: 4, costWood: 90, costStone: 30, costGold: 1, desc: '需農民耕作產糧；農民被抽調從軍會令產糧實質下降' },
  pig_farm: { label: '養豬場', icon: '🐷', baseFoodPerUnit: 15, waterPerUnit: 6, costWood: 120, costStone: 40, costGold: 1, desc: '飼養肉豬供應軍民肉糧（日產約 +15 糧，耗少許水）' },
  chicken_farm: { label: '養雞場', icon: '🐔', baseFoodPerUnit: 11, waterPerUnit: 3, costWood: 70, costStone: 20, costGold: 0, desc: '低門檻家禽蛋糧供給（日產約 +11 糧，微幅提升民心）' },
  cattle_ranch: { label: '耕牛牧場', icon: '🐂', baseFoodPerUnit: 14, waterPerUnit: 8, costWood: 160, costStone: 60, costGold: 2, desc: '提供肉乳補給並使所有農田額外增產 +12%' },
} as const;

export const OFFICIAL_HOUSING_TIERS = [
  { level: 0, name: '暫住營帳', capPerUnit: 0, loyaltyBonus: -8, costWood: 0, costStone: 0, costGold: 0 },
  { level: 1, name: '官舍', capPerUnit: 2, loyaltyBonus: 5, costWood: 120, costStone: 60, costGold: 1 },
  { level: 2, name: '雅宅', capPerUnit: 4, loyaltyBonus: 12, costWood: 260, costStone: 140, costGold: 3 },
  { level: 3, name: '官邸', capPerUnit: 6, loyaltyBonus: 22, costWood: 480, costStone: 260, costGold: 6 },
] as const;

export const ROAD_TIERS = [
  { level: 0, name: '荒地泥徑', speedBonusPct: 0, tradeBonusPct: 0, taxBonusPct: 0, costWood: 0, costStone: 0, costGold: 0 },
  { level: 1, name: '泥路', speedBonusPct: 8, tradeBonusPct: 5, taxBonusPct: 4, costWood: 80, costStone: 40, costGold: 0 },
  { level: 2, name: '石路', speedBonusPct: 16, tradeBonusPct: 12, taxBonusPct: 8, costWood: 140, costStone: 120, costGold: 2 },
  { level: 3, name: '大道', speedBonusPct: 24, tradeBonusPct: 20, taxBonusPct: 12, costWood: 240, costStone: 240, costGold: 5 },
] as const;

export const WATERWORKS_TIERS = [
  { level: 0, name: '未興修水利', upkeepReliefPct: 0, waterGain: 0, costWood: 0, costStone: 0, costGold: 0 },
  { level: 1, name: '引水渠', upkeepReliefPct: 10, waterGain: 25, costWood: 90, costStone: 60, costGold: 1 },
  { level: 2, name: '石砌水壩', upkeepReliefPct: 22, waterGain: 60, costWood: 180, costStone: 140, costGold: 2 },
  { level: 3, name: '都江大堰', upkeepReliefPct: 35, waterGain: 120, costWood: 300, costStone: 240, costGold: 4 },
] as const;

export const COURT_POLICIES: Record<
  CourtPolicyId,
  { id: CourtPolicyId; name: string; ministry: MinistryId; effectSummary: string }
> = {
  farm_water: {
    id: 'farm_water',
    name: '均田重農策',
    ministry: 'revenue',
    effectSummary: '戶部司農司產糧增效 +8%，百姓糧食消耗減免 10%',
  },
  tax_trade: {
    id: 'tax_trade',
    name: '理財通商策',
    ministry: 'revenue',
    effectSummary: '戶部日稅收入 +12%，市場賣出與貿易回報提高',
  },
  rites_edu: {
    id: 'rites_edu',
    name: '興禮育民策',
    ministry: 'rites',
    effectSummary: '禮部每日民心 +4、文化教育分數雙倍增長',
  },
  martial_wall: {
    id: 'martial_wall',
    name: '整軍經武策',
    ministry: 'war',
    effectSummary: '兵部全島防禦額外 +12%，守備軍士氣高昂',
  },
  strict_audit: {
    id: 'strict_audit',
    name: '清吏肅貪策',
    ministry: 'justice',
    effectSummary: '刑部每日犯罪率額外 -4%，吏部忠誠穩定回復',
  },
  great_works: {
    id: 'great_works',
    name: '大興土木策',
    ministry: 'works',
    effectSummary: '工部房屋／道路／水利建材費用額外折減 10%',
  },
};

export const COURT_POLICY_ORDER: CourtPolicyId[] = [
  'farm_water',
  'tax_trade',
  'rites_edu',
  'martial_wall',
  'strict_audit',
  'great_works',
];

export const TAX_RATE_META: Record<
  TaxRateId,
  { label: string; ratePct: number; moodDelta: number; crimeDelta: number; desc: string }
> = {
  low: { label: '低稅率 (6%)', ratePct: 6, moodDelta: 6, crimeDelta: -3, desc: '百姓安樂，但國庫收入偏低，留意薪金是否入不敷支。' },
  medium: { label: '中稅率 (14%)', ratePct: 14, moodDelta: 0, crimeDelta: 0, desc: '收支均衡，適合穩定發展封建領地。' },
  high: { label: '高稅率 (25%)', ratePct: 25, moodDelta: -14, crimeDelta: 10, desc: '稅收倍增，但百姓不滿與犯罪率大幅攀升，可能逃亡或暴動！' },
};

export const LAW_LEVEL_META: Record<
  LawLevelId,
  { label: string; orderDelta: number; crimeDelta: number; moodDelta: number; desc: string }
> = {
  lenient: { label: '寬鬆法度', orderDelta: -4, crimeDelta: 5, moodDelta: 4, desc: '百姓舒心，但犯罪較易滋生。' },
  standard: { label: '標準法典', orderDelta: 2, crimeDelta: -2, moodDelta: 0, desc: '賞罰分明，維持穩定治安。' },
  strict: { label: '嚴刑峻法', orderDelta: 10, crimeDelta: -10, moodDelta: -6, desc: '強烈壓制盜匪與暴動，但民心略降。' },
};

export const TALENT_RANK_ORDER: TalentRank[] = ['intern', 'clerk', 'deputy', 'minister'];

export const TALENT_RANK_META: Record<
  TalentRank,
  { label: string; bonusMult: number; salaryMult: number; promoteCostGold: number; promoteCostFood: number }
> = {
  intern: { label: '見習', bonusMult: 0.85, salaryMult: 0.8, promoteCostGold: 1, promoteCostFood: 60 },
  clerk: { label: '主事', bonusMult: 1.0, salaryMult: 1.0, promoteCostGold: 2, promoteCostFood: 120 },
  deputy: { label: '侍郎', bonusMult: 1.25, salaryMult: 1.35, promoteCostGold: 4, promoteCostFood: 240 },
  minister: { label: '尚書', bonusMult: 1.55, salaryMult: 1.75, promoteCostGold: 0, promoteCostFood: 0 },
};

export function createInitialMarket(): Record<MarketItemKey, MarketItemState> {
  const m = {} as Record<MarketItemKey, MarketItemState>;
  for (const key of MARKET_ITEM_ORDER) {
    const bp = MARKET_ITEM_META[key].basePrice;
    m[key] = {
      key,
      basePrice: bp,
      price: bp,
      prevPrice: bp,
      demandBias: 0,
      lastVolume: 0,
    };
  }
  return m;
}

export function createInitialGovernmentState(day: number): FeudalGovernmentState {
  return {
    provinces: {
      zhongshuDraft: 'farm_water',
      menxiaStatus: 'approved',
      menxiaNote: '門下省覆核通過：當前糧食與民心穩定，可施行均田重農策。',
      shangshuExecPct: 85,
      lastPolicyDay: day,
    },
    cultureScore: 28,
    educationLevel: 1,
    festivalDay: 0,
    ceremonyDay: 0,
    waterworksLevel: 0,
    armyDrillDay: 0,
    armyDrillBonus: 0,
    interrogationsDone: 0,
    corruptionRecoveredGold: 0,
    lastReviewDay: day,
    chancellorReports: [`第 ${day} 天朝廷初建三省六部架構，司農司沈豐轄於戶部照常運行。`],
    ministryLogs: {
      personnel: '吏部已建立在任官員考績檔案與繼承人登錄',
      revenue: '戶部與附屬司農司正統籌每日稅收與糧食生產',
      rites: '禮部已籌備鄉學教化與節慶祭祀儀典',
      war: '兵部守備軍維持領地常態警戒',
      justice: '刑部依標準法典維護治安與監獄秩序',
      works: '工部持續督造平民房屋與領地道路網',
    },
    memorials: [
      {
        id: `mem-expand-army-d${day}`,
        day,
        kind: 'expand_army',
        title: '【兵部急奏】請求撥款增編守備軍 4 名以固邊防',
        proposerName: '兵部參軍',
        proposerDepartment: 'war',
        reason: '領土疆域日廣、多座新聚落待守，現有常備軍兵力偏緊，懇請朝廷撥金並抽調青壯農民充實守備軍。',
        costGold: 3,
        costFood: 160,
        costWood: 0,
        costIron: 80,
        costFarmers: 4,
        expectedEffects: [
          '守備軍 +4 人（全島防禦額外 +40～+55）',
          '從農民抽調 4 人從軍（農民人數 -4、農田日產糧減少）',
          '軍糧每日消耗增加 +12 糧／日',
          '國庫支出：金礦 3、鐵礦 80、糧食 160',
        ],
        status: 'pending',
        opinions: [],
      },
    ],
  };
}

export function createInitialFarmingState(day: number): FeudalFarmingState {
  return {
    farmlandCount: 2,
    farmlandLevel: 1,
    pigFarmCount: 1,
    chickenFarmCount: 1,
    cattleRanchCount: 0,
    lastFeedDay: day,
  };
}

export function createInitialFeudalState(day: number): FeudalState {
  return {
    market: createInitialMarket(),
    housing: {
      commonerLevel: 1,
      commonerCount: 2,
      officialLevel: 1,
      officialCount: 1,
    },
    roads: {
      level: 0,
      segments: 0,
    },
    taxRate: 'medium',
    population: [
      { id: 'farmers', name: '農民', count: 16, mood: 72, health: 86, foodStatus: 'ample', waterStatus: 'ample', housingStatus: 'ample' },
      { id: 'artisans', name: '工匠', count: 8, mood: 68, health: 82, foodStatus: 'ample', waterStatus: 'ample', housingStatus: 'ample' },
      { id: 'guards', name: '衛兵', count: 4, mood: 75, health: 90, foodStatus: 'ample', waterStatus: 'ample', housingStatus: 'ample' },
    ],
    ledger: [],
    order: {
      lawLevel: 'standard',
      publicOrder: 74,
      crimeRate: 18,
      prisonLevel: 0,
      wallLevel: 0,
      armyCount: 4,
      conscriptedFromFarms: 0,
    },
    government: createInitialGovernmentState(day),
    heirId: null,
    heirName: null,
    lastSettlementDay: day,
    lastWarning: null,
    marketTradedCount: 0,
    riotActive: false,
    embezzledTotalGold: 0,
    highTaxDays: 0,
    activeRebellion: null,
    consequenceHistory: [],
    lastPopulationReport: null,
    cities: [],
    fortresses: [],
    farming: createInitialFarmingState(day),
    militaryUnits: createInitialMilitaryUnits(4),
    unitTrainingLevel: 0,
    techLevels: createInitialTechLevels(),
    canals: [],
    deptRequests: [],
    customDepartments: [],
    regency: createInitialRegencyState(),
    generalCampaigns: [],
    deptDailySummaries: [],
    urbanCharterLevel: 0,
    urbanSettlerUnits: 0,
  };
}

export function ensureFeudalState(island: Pick<IslandState, 'day' | 'civilization'>): FeudalState {
  const existing = island.civilization.feudal;
  if (
    existing &&
    existing.market &&
    existing.housing &&
    existing.roads &&
    Array.isArray(existing.population) &&
    Array.isArray(existing.ledger) &&
    existing.order
  ) {
    for (const key of MARKET_ITEM_ORDER) {
      if (!existing.market[key]) {
        const bp = MARKET_ITEM_META[key].basePrice;
        existing.market[key] = { key, basePrice: bp, price: bp, prevPrice: bp, demandBias: 0, lastVolume: 0 };
      }
    }
    if (!existing.government) {
      existing.government = createInitialGovernmentState(island.day ?? 1);
    } else {
      const defGov = createInitialGovernmentState(island.day ?? 1);
      existing.government.provinces = existing.government.provinces ?? defGov.provinces;
      existing.government.chancellorReports = existing.government.chancellorReports ?? defGov.chancellorReports;
      existing.government.ministryLogs = existing.government.ministryLogs ?? defGov.ministryLogs;
      existing.government.waterworksLevel = existing.government.waterworksLevel ?? 0;
      existing.government.cultureScore = existing.government.cultureScore ?? 28;
      existing.government.educationLevel = existing.government.educationLevel ?? 1;
      existing.government.armyDrillBonus = existing.government.armyDrillBonus ?? 0;
      if (!Array.isArray(existing.government.memorials) || existing.government.memorials.length === 0) {
        existing.government.memorials = defGov.memorials;
      } else {
        existing.government.memorials = dedupeMemorials(existing.government.memorials);
      }
    }
    existing.highTaxDays = existing.highTaxDays ?? 0;
    existing.activeRebellion = existing.activeRebellion ?? null;
    existing.consequenceHistory = existing.consequenceHistory ?? [];
    existing.lastPopulationReport = existing.lastPopulationReport ?? null;
    existing.cities = existing.cities ?? [];
    existing.fortresses = existing.fortresses ?? [];
    existing.farming = existing.farming ?? createInitialFarmingState(island.day ?? 1);
    existing.order.conscriptedFromFarms = existing.order.conscriptedFromFarms ?? 0;
    ensureExtendedFeudalSystems(island, existing);
    ensureGovernanceExtensions(island as IslandState, existing);
    if (isSlaveryAbolishedEra(island.civilization.era)) {
      emancipateSlavesToCitizens(island, existing);
    }
    return existing;
  }
  const fresh = createInitialFeudalState(island.day ?? 1);
  ensureExtendedFeudalSystems(island, fresh);
  ensureGovernanceExtensions(island as IslandState, fresh);
  if (isSlaveryAbolishedEra(island.civilization.era)) {
    emancipateSlavesToCitizens(island, fresh);
  }
  return fresh;
}

export function isSlaveryAbolishedEra(era: EraId | undefined): boolean {
  return era === 'feudal' || era === 'industrial' || era === 'modern';
}

/**
 * Idempotently abolishes slavery for feudal and later eras:
 * converts all existing slaves into free tax-paying citizens (2/3 farmers, 1/3 artisans)
 * with ZERO population loss, clears overseers/slave logs, and records the edict once.
 */
export function emancipateSlavesToCitizens(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState
): { emancipated: number; farmersAdded: number; artisansAdded: number } {
  if (!isSlaveryAbolishedEra(island.civilization.era)) {
    return { emancipated: 0, farmersAdded: 0, artisansAdded: 0 };
  }
  const currentSlaves = Math.max(0, Math.floor(island.civilization.slaves ?? 0));
  if (currentSlaves <= 0 && feudal.slaveryAbolished) {
    island.civilization.slaves = 0;
    island.civilization.seniorOverseers = 0;
    return { emancipated: 0, farmersAdded: 0, artisansAdded: 0 };
  }

  let farmersAdded = 0;
  let artisansAdded = 0;
  if (currentSlaves > 0) {
    farmersAdded = Math.ceil((currentSlaves * 2) / 3);
    artisansAdded = currentSlaves - farmersAdded;
    let farmersGrp = feudal.population.find((g) => g.id === 'farmers');
    if (!farmersGrp) {
      farmersGrp = {
        id: 'farmers',
        name: '農民',
        count: 0,
        mood: 75,
        health: 95,
        foodStatus: 'ample',
        waterStatus: 'ample',
        housingStatus: 'ample',
      };
      feudal.population.push(farmersGrp);
    }
    let artisansGrp = feudal.population.find((g) => g.id === 'artisans');
    if (!artisansGrp) {
      artisansGrp = {
        id: 'artisans',
        name: '工匠',
        count: 0,
        mood: 75,
        health: 95,
        foodStatus: 'ample',
        waterStatus: 'ample',
        housingStatus: 'ample',
      };
      feudal.population.push(artisansGrp);
    }
    farmersGrp.count += farmersAdded;
    artisansGrp.count += artisansAdded;
    farmersGrp.mood = Math.min(100, Math.max(farmersGrp.mood, 70) + 4);
    artisansGrp.mood = Math.min(100, Math.max(artisansGrp.mood, 70) + 4);

    const note = `D${island.day} 廢奴改稅詔書：原 ${currentSlaves} 名奴隸全部解放為自由百姓（農民 +${farmersAdded}、工匠 +${artisansAdded}），總人口無損並納入納稅名冊。`;
    feudal.consequenceHistory = [note, ...(feudal.consequenceHistory ?? [])].slice(0, 12);
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'income',
      category: 'tax',
      gold: 0,
      food: 0,
      note,
    });
  }

  island.civilization.slaves = 0;
  island.civilization.seniorOverseers = 0;
  island.civilization.slaveLogs = [];
  feudal.dailySlaveDigest = undefined;
  feudal.slaveryAbolished = true;
  if (currentSlaves > 0) {
    feudal.emancipatedSlavesCount = (feudal.emancipatedSlavesCount ?? 0) + currentSlaves;
    feudal.emancipatedDay = island.day;
  } else if (feudal.emancipatedDay === undefined) {
    feudal.emancipatedDay = island.day;
  }

  return { emancipated: currentSlaves, farmersAdded, artisansAdded };
}

export function pushLedgerEntry(
  feudal: FeudalState,
  entry: Omit<FeudalLedgerEntry, 'id'>
): FeudalLedgerEntry {
  const full: FeudalLedgerEntry = {
    ...entry,
    id: `led-${entry.day}-${Date.now()}-${Math.floor(Math.random() * 999)}`,
  };
  feudal.ledger = [...feudal.ledger.slice(-79), full];
  return full;
}

export function getHousingCapacity(housing: FeudalHousingState): {
  commonerCap: number;
  officialCap: number;
} {
  const cTier = COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(0, housing.commonerLevel))];
  const oTier = OFFICIAL_HOUSING_TIERS[Math.min(OFFICIAL_HOUSING_TIERS.length - 1, Math.max(0, housing.officialLevel))];
  return {
    commonerCap: housing.commonerCount * cTier.capPerUnit,
    officialCap: housing.officialCount * oTier.capPerUnit,
  };
}

export function getTotalCityPopulation(feudal: FeudalState): number {
  return (feudal.cities ?? []).reduce((sum, c) => sum + Math.max(0, c.population), 0);
}

export function getTotalCommonerPopulation(feudal: FeudalState): number {
  return (
    feudal.population.reduce((sum, g) => sum + Math.max(0, g.count), 0) +
    getTotalCityPopulation(feudal) +
    Math.max(0, feudal.urbanSettlerUnits ?? 0)
  );
}

export function getRoadBonuses(roads?: FeudalRoadState | null): {
  speedMult: number;
  speedBonusPct: number;
  tradeBonusPct: number;
  taxBonusPct: number;
  label: string;
} {
  const lv = Math.min(3, Math.max(0, roads?.level ?? 0));
  const tier = ROAD_TIERS[lv];
  return {
    speedMult: 1 + tier.speedBonusPct / 100,
    speedBonusPct: tier.speedBonusPct,
    tradeBonusPct: tier.tradeBonusPct,
    taxBonusPct: tier.taxBonusPct,
    label: tier.name,
  };
}

export function getWorksBuildCostMultiplier(feudal?: FeudalState | null, worksPct = 0): number {
  const policyDiscount =
    feudal?.government?.provinces.menxiaStatus === 'approved' &&
    feudal?.government?.provinces.zhongshuDraft === 'great_works'
      ? 0.1
      : 0;
  const worksDiscount = Math.min(0.22, worksPct * 0.004);
  const techDiscount = getTechBonuses(feudal?.techLevels).buildDiscountPct / 100;
  const customDiscount = computeCustomDeptBonuses(feudal?.customDepartments ?? []).buildDiscountPct / 100;
  return Math.max(0.55, Number((1 - policyDiscount - worksDiscount - techDiscount - customDiscount).toFixed(2)));
}

export function scaleBuildCost(cost: number, mult: number): number {
  if (cost <= 0) return 0;
  return Math.max(1, Math.round(cost * mult));
}

export function evaluateMenxiaPolicy(
  feudal: FeudalState,
  market?: TalentMarketState | null
): { status: 'approved' | 'advised'; note: string } {
  const policyId = feudal.government?.provinces.zhongshuDraft ?? 'farm_water';
  const policy = COURT_POLICIES[policyId];
  const avgMood =
    feudal.population.length > 0
      ? Math.round(feudal.population.reduce((s, p) => s + p.mood, 0) / feudal.population.length)
      : 60;
  const hasMinister = Boolean(market?.directors?.[policy.ministry]);
  const hasChancellor = Boolean(market?.directors?.chancellor);

  if (feudal.riotActive || avgMood < 35) {
    if (policyId !== 'rites_edu' && policyId !== 'farm_water') {
      return {
        status: 'advised',
        note: `門下省封駁建議：目前民心偏低 (${avgMood}%)，建議改行「興禮育民策」或降低稅率安民。`,
      };
    }
  }
  if (feudal.order.crimeRate >= 35 && policyId !== 'strict_audit') {
    return {
      status: 'advised',
      note: `門下省提醒：犯罪率達 ${feudal.order.crimeRate}%，建議由刑部執行「清吏肅貪策」或升級監獄。`,
    };
  }
  return {
    status: 'approved',
    note: `門下省準奏：「${policy.name}」已交付尚書省推動（${hasChancellor ? '宰相在任統籌' : '待補宰相'}，${hasMinister ? '本部尚書已就任' : '尚缺本部主管'}）。`,
  };
}

export function updateMarketPrices(
  feudal: FeudalState,
  treasury: CivilizationTreasury
): void {
  for (const key of MARKET_ITEM_ORDER) {
    const item = feudal.market[key];
    const meta = MARKET_ITEM_META[key];
    const stock = treasury[key] ?? 0;

    const referenceStock = key === 'food' || key === 'water' ? 8000 : key === 'wood' || key === 'iron' ? 2500 : 400;
    const stockRatio = stock / referenceStock;
    const scarcityMult = stockRatio < 0.25 ? 1.35 : stockRatio < 0.7 ? 1.12 : stockRatio > 2.0 ? 0.78 : stockRatio > 1.3 ? 0.88 : 1.0;

    item.demandBias = Number((item.demandBias * 0.75).toFixed(3));
    const biasMult = Math.max(0.55, Math.min(1.8, 1 + item.demandBias));

    item.prevPrice = item.price;
    const rawPrice = meta.basePrice * scarcityMult * biasMult;
    item.price = Number(Math.max(meta.basePrice * 0.45, Math.min(meta.basePrice * 2.4, rawPrice)).toFixed(4));
  }
}

export function getMarketBatchQuote(
  feudal: FeudalState,
  key: MarketItemKey,
  side: 'buy' | 'sell',
  amount: number,
  tradeDirectorPct = 0
): { totalGold: number; unitPrice: number; trendPct: number } {
  const item = feudal.market[key];
  const roadBonus = getRoadBonuses(feudal.roads).tradeBonusPct;
  const canalBonus = getCanalAggregateBonuses(feudal.canals ?? []).tradeBonusPct;
  const techBonus = getTechBonuses(feudal.techLevels).tradeBonusPct;
  const customCommerceBonus = computeCustomDeptBonuses(feudal.customDepartments ?? []).commercePct;
  const policyBoost =
    feudal.government?.provinces.menxiaStatus === 'approved' &&
    feudal.government?.provinces.zhongshuDraft === 'tax_trade'
      ? 8
      : 0;
  const sellBoost = 1 + (roadBonus + canalBonus + techBonus + customCommerceBonus + tradeDirectorPct + policyBoost) / 100;
  const buyDiscount = Math.max(0.7, 1 - Math.min(28, Math.round((tradeDirectorPct + techBonus * 0.5) * 0.35)) / 100);

  const unitPrice = side === 'sell' ? item.price * sellBoost : item.price * buyDiscount;
  const totalGold = Math.max(1, side === 'sell' ? Math.floor(amount * unitPrice) : Math.ceil(amount * unitPrice));
  const trendPct = item.prevPrice > 0 ? Math.round(((item.price - item.prevPrice) / item.prevPrice) * 100) : 0;
  return { totalGold, unitPrice: Number(unitPrice.toFixed(4)), trendPct };
}

export function dedupeMemorials(memorials: FeudalMemorial[]): FeudalMemorial[] {
  const byKindDay = new Map<string, FeudalMemorial>();
  const rank = (m: FeudalMemorial) => {
    let score = 0;
    if (m.status === 'approved' || m.status === 'rejected') score += 4;
    else if (m.status === 'debated') score += 2;
    if (m.opinions && m.opinions.length > 0) score += 2;
    if (m.consultedTreasury) score += 1;
    if (m.resolutionNote) score += 1;
    return score;
  };
  for (const m of memorials) {
    if (!m) continue;
    const key = `${m.kind}::${m.day}`;
    const prev = byKindDay.get(key);
    if (!prev || rank(m) > rank(prev)) {
      byKindDay.set(key, m);
    }
  }
  const deduped = Array.from(byKindDay.values()).sort((a, b) => b.day - a.day);
  const seenPendingKind = new Set<string>();
  const finalList: FeudalMemorial[] = [];
  for (const m of deduped) {
    if (m.status === 'pending' || m.status === 'debated') {
      if (seenPendingKind.has(m.kind)) continue;
      seenPendingKind.add(m.kind);
    }
    finalList.push(m);
  }
  return finalList;
}

export function executeMarketTrade(
  feudal: FeudalState,
  treasury: CivilizationTreasury,
  key: MarketItemKey,
  side: 'buy' | 'sell',
  amount: number,
  day: number,
  tradeDirectorPct = 0
): {
  ok: boolean;
  error?: string;
  goldDelta: number;
  itemDelta: number;
  newPrice: number;
  prevPrice: number;
  tradeUnitPrice: number;
  rawUnitPrice: number;
} {
  const qty = Math.max(1, Math.floor(amount));
  const item = feudal.market[key];
  const meta = MARKET_ITEM_META[key];
  const rawUnitPrice = Number(item.price.toFixed(4));
  const quote = getMarketBatchQuote(feudal, key, side, qty, tradeDirectorPct);

  if (side === 'sell') {
    if ((treasury[key] ?? 0) < qty) {
      return {
        ok: false,
        error: `國庫${meta.label}不足（目前 ${treasury[key] ?? 0}，需要 ${qty}）`,
        goldDelta: 0,
        itemDelta: 0,
        newPrice: item.price,
        prevPrice: item.prevPrice,
        tradeUnitPrice: quote.unitPrice,
        rawUnitPrice,
      };
    }
    treasury[key] -= qty;
    treasury.gold += quote.totalGold;
    item.demandBias = Math.max(-0.45, item.demandBias - Math.min(0.16, qty / 600));
    item.prevPrice = item.price;
    item.price = Number(Math.max(meta.basePrice * 0.45, item.price * 0.94).toFixed(4));
    item.lastVolume = -qty;
    feudal.marketTradedCount += 1;
    pushLedgerEntry(feudal, {
      day,
      type: 'income',
      category: 'market',
      gold: quote.totalGold,
      food: 0,
      note: `市場售出 ${qty} ${meta.label}（成交價 ${quote.unitPrice.toFixed(3)}，新市價 ${item.price.toFixed(3)}）`,
    });
    return {
      ok: true,
      goldDelta: quote.totalGold,
      itemDelta: -qty,
      newPrice: item.price,
      prevPrice: item.prevPrice,
      tradeUnitPrice: quote.unitPrice,
      rawUnitPrice,
    };
  }

  if (treasury.gold < quote.totalGold) {
    return {
      ok: false,
      error: `國庫金礦不足（需 ${quote.totalGold} 金，目前 ${treasury.gold} 金）`,
      goldDelta: 0,
      itemDelta: 0,
      newPrice: item.price,
      prevPrice: item.prevPrice,
      tradeUnitPrice: quote.unitPrice,
      rawUnitPrice,
    };
  }
  treasury.gold -= quote.totalGold;
  treasury[key] = (treasury[key] ?? 0) + qty;
  item.demandBias = Math.min(0.75, item.demandBias + Math.min(0.18, qty / 500));
  item.prevPrice = item.price;
  item.price = Number(Math.min(meta.basePrice * 2.4, item.price * 1.07).toFixed(4));
  item.lastVolume = qty;
  feudal.marketTradedCount += 1;
  pushLedgerEntry(feudal, {
    day,
    type: 'expense',
    category: 'market',
    gold: quote.totalGold,
    food: 0,
    note: `市場購入 ${qty} ${meta.label}（成交價 ${quote.unitPrice.toFixed(3)}，實付 ${quote.totalGold} 金，新市價 ${item.price.toFixed(3)}）`,
  });
  return {
    ok: true,
    goldDelta: -quote.totalGold,
    itemDelta: qty,
    newPrice: item.price,
    prevPrice: item.prevPrice,
    tradeUnitPrice: quote.unitPrice,
    rawUnitPrice,
  };
}

export function getTalentEffectiveRankMult(talent: TalentCandidate): { bonusMult: number; salaryMult: number; rank: TalentRank } {
  const rank: TalentRank = talent.rank ?? 'clerk';
  const meta = TALENT_RANK_META[rank];
  return { bonusMult: meta.bonusMult, salaryMult: meta.salaryMult, rank };
}

export function getDailyTaxEstimate(
  feudal: FeudalState,
  revenueMinistryPct = 0
): {
  goldTax: number;
  foodTax: number;
  ratePct: number;
  taxpayersRaw: number;
  taxpayersReal: number;
  households: number;
  perHouseholdGold: number;
  perHouseholdFood: number;
  perUnitGold: number;
  perUnitFood: number;
  moodDelta: number;
} {
  const totalPop = getTotalCommonerPopulation(feudal);
  const cityCap = (feudal.cities ?? []).reduce(
    (s, c) =>
      s +
      c.commonerHouseCount *
        COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(0, c.commonerHouseLevel))].capPerUnit,
    0
  );
  const { commonerCap } = getHousingCapacity(feudal.housing);
  const rateMeta = TAX_RATE_META[feudal.taxRate];
  const roadBonus = getRoadBonuses(feudal.roads).taxBonusPct;
  const housingFactor = commonerCap + cityCap >= totalPop ? 1.15 : 0.85;
  const crimePenalty = Math.max(0.65, 1 - feudal.order.crimeRate / 250);
  const policyTaxMult =
    feudal.government?.provinces.menxiaStatus === 'approved' &&
    feudal.government?.provinces.zhongshuDraft === 'tax_trade'
      ? 1.12
      : 1.0;
  const techTaxMult = 1 + getTechBonuses(feudal.techLevels).taxBonusPct / 100;
  const customTaxMult = 1 + computeCustomDeptBonuses(feudal.customDepartments ?? []).commercePct / 100;
  const revenueMult = 1 + Math.max(0, revenueMinistryPct) * 0.0045;
  const cityBonusGold = (feudal.cities ?? []).reduce((s, c) => s + c.dailyTaxGold * c.level, 0);

  const reliefTaxMult = feudal.harvest?.taxReliefActive ? 0.5 : 1.0;
  const goldTax = Math.max(
    1,
    Math.round(
      (((totalPop * rateMeta.ratePct) / 28) *
        housingFactor *
        (1 + roadBonus / 100) *
        crimePenalty *
        revenueMult *
        policyTaxMult *
        techTaxMult *
        customTaxMult +
        cityBonusGold * 2.5) *
        reliefTaxMult
    )
  );
  const foodTax = Math.round(
    ((totalPop * rateMeta.ratePct) / 14) *
      housingFactor *
      (1 + Math.max(0, revenueMinistryPct) * 0.003) *
      techTaxMult *
      reliefTaxMult
  );
  const taxpayersRaw = Math.max(0, totalPop);
  const taxpayersReal = taxpayersRaw * 1000;
  const households = Math.max(1, Math.round(taxpayersReal / 5));
  return {
    goldTax,
    foodTax,
    ratePct: rateMeta.ratePct,
    taxpayersRaw,
    taxpayersReal,
    households,
    perHouseholdGold: Number((goldTax / households).toFixed(4)),
    perHouseholdFood: Number((foodTax / households).toFixed(4)),
    perUnitGold: Number((goldTax / Math.max(1, taxpayersRaw)).toFixed(2)),
    perUnitFood: Number((foodTax / Math.max(1, taxpayersRaw)).toFixed(2)),
    moodDelta: rateMeta.moodDelta,
  };
}

/**
 * Immediate citizen tax levy (once per in-game day). Credits gold + food directly
 * to national treasury, adjusts citizen mood based on tax rate, records ledger entry
 * and exact breakdown in feudal.lastTaxCollection so UI matches treasury 1-to-1.
 */
export function collectFeudalTaxNow(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState,
  revenueMinistryPct = 0
): { ok: boolean; error?: string; record?: TaxCollectionRecord } {
  if (feudal.lastTaxCollection && feudal.lastTaxCollection.day === island.day) {
    return {
      ok: false,
      error: `第 ${island.day} 天已完成徵稅（+${feudal.lastTaxCollection.goldCollected} 金 / +${feudal.lastTaxCollection.foodCollected} 糧），請推進次日後再徵稅。`,
    };
  }
  const treasury = island.civilization.treasury;
  const taxEst = getDailyTaxEstimate(feudal, revenueMinistryPct);
  const rateMeta = TAX_RATE_META[feudal.taxRate];
  const avgMoodBefore =
    feudal.population.length > 0
      ? Math.round(feudal.population.reduce((s, g) => s + g.mood, 0) / feudal.population.length)
      : 75;

  treasury.gold += taxEst.goldTax;
  treasury.food += taxEst.foodTax;

  for (const grp of feudal.population) {
    grp.mood = Math.max(0, Math.min(100, grp.mood + rateMeta.moodDelta));
  }
  feudal.order.crimeRate = Math.max(0, Math.min(100, feudal.order.crimeRate + rateMeta.crimeDelta));
  if (feudal.taxRate === 'high') {
    feudal.order.publicOrder = Math.max(0, feudal.order.publicOrder - 5);
  } else if (feudal.taxRate === 'low') {
    feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 3);
  }

  const avgMoodAfter =
    feudal.population.length > 0
      ? Math.round(feudal.population.reduce((s, g) => s + g.mood, 0) / feudal.population.length)
      : avgMoodBefore;

  const record: TaxCollectionRecord = {
    day: island.day,
    taxRate: feudal.taxRate,
    rateLabel: rateMeta.label,
    households: taxEst.households,
    taxpayersRaw: taxEst.taxpayersRaw,
    taxpayersReal: taxEst.taxpayersReal,
    perHouseholdGold: taxEst.perHouseholdGold,
    perHouseholdFood: taxEst.perHouseholdFood,
    perUnitGold: taxEst.perUnitGold,
    perUnitFood: taxEst.perUnitFood,
    goldCollected: taxEst.goldTax,
    foodCollected: taxEst.foodTax,
    moodDelta: rateMeta.moodDelta,
    avgMoodBefore,
    avgMoodAfter,
    treasuryGoldAfter: treasury.gold,
    treasuryFoodAfter: treasury.food,
  };
  feudal.lastTaxCollection = record;
  pushLedgerEntry(feudal, {
    day: island.day,
    type: 'income',
    category: 'tax',
    gold: taxEst.goldTax,
    food: taxEst.foodTax,
    note: `戶部徵稅（${rateMeta.label}，${record.households.toLocaleString()}戶／${record.taxpayersReal.toLocaleString()}人，每單位 ${record.perUnitGold}金/${record.perUnitFood}糧，民心 ${avgMoodBefore}%→${avgMoodAfter}%）`,
  });
  return { ok: true, record };
}

export function computeDailyFarmingReport(
  feudal: FeudalState,
  agriPct = 0
): {
  farmersCount: number;
  farmlandGrain: number;
  pigGrain: number;
  chickenGrain: number;
  cattleGrain: number;
  cityGrain: number;
  waterUpkeep: number;
  totalDailyGrain: number;
  livestockMoodBonus: number;
} {
  const farming = feudal.farming ?? createInitialFarmingState(1);
  const farmersCount = feudal.population.find((p) => p.id === 'farmers')?.count ?? 16;
  const policyMult =
    feudal.government?.provinces.menxiaStatus === 'approved' &&
    feudal.government?.provinces.zhongshuDraft === 'farm_water'
      ? 1.08
      : 1.0;
  const techFarmPct = getTechBonuses(feudal.techLevels).farmingPct;
  const canalFarmPct = getCanalAggregateBonuses(feudal.canals ?? []).farmBonusPct;
  const customFarmPct = computeCustomDeptBonuses(feudal.customDepartments ?? []).farmingPct;
  const agriMult = 1 + Math.max(0, agriPct) * 0.006 + (techFarmPct + canalFarmPct + customFarmPct) / 100;
  const cattleFieldBoost = 1 + farming.cattleRanchCount * 0.12;
  const laborRatio = Math.max(0.3, Math.min(1.35, farmersCount / Math.max(8, farming.farmlandCount * 5)));

  const perPlotBase = 14 + farming.farmlandLevel * 5;
  const harvestMult = feudal.harvest?.yieldMult ?? 1.0;
  const plagueMult = feudal.plague?.active ? Math.max(0.55, 1 - feudal.plague.severity * 0.004) : 1.0;
  const envMult = harvestMult * plagueMult;
  const farmlandGrain = Math.round(farming.farmlandCount * perPlotBase * laborRatio * cattleFieldBoost * agriMult * policyMult * envMult);
  const pigGrain = Math.round(farming.pigFarmCount * FARMING_FACILITY_META.pig_farm.baseFoodPerUnit * agriMult * envMult);
  const chickenGrain = Math.round(farming.chickenFarmCount * FARMING_FACILITY_META.chicken_farm.baseFoodPerUnit * agriMult * envMult);
  const cattleGrain = Math.round(farming.cattleRanchCount * FARMING_FACILITY_META.cattle_ranch.baseFoodPerUnit * agriMult * envMult);
  const cityGrain = Math.round((feudal.cities ?? []).reduce((s, c) => s + c.dailyFoodOutput * c.level, 0) * envMult);
  const waterUpkeep =
    farming.farmlandCount * FARMING_FACILITY_META.farmland.waterPerUnit +
    farming.pigFarmCount * FARMING_FACILITY_META.pig_farm.waterPerUnit +
    farming.chickenFarmCount * FARMING_FACILITY_META.chicken_farm.waterPerUnit +
    farming.cattleRanchCount * FARMING_FACILITY_META.cattle_ranch.waterPerUnit;

  const totalDailyGrain = farmlandGrain + pigGrain + chickenGrain + cattleGrain + cityGrain;
  const livestockMoodBonus = farming.chickenFarmCount > 0 || farming.pigFarmCount > 0 ? 1 : 0;
  return {
    farmersCount,
    farmlandGrain,
    pigGrain,
    chickenGrain,
    cattleGrain,
    cityGrain,
    waterUpkeep,
    totalDailyGrain,
    livestockMoodBonus,
  };
}

export function computeDailyGrainDemand(feudal: FeudalState): {
  civilianDemand: number;
  militaryRationDemand: number;
  totalDemand: number;
} {
  const gov = feudal.government;
  const waterTier = WATERWORKS_TIERS[Math.min(3, Math.max(0, gov?.waterworksLevel ?? 0))];
  const cookingSavingPct = getTechBonuses(feudal.techLevels).grainSavingPct;
  const reliefMult = Math.max(
    0.55,
    1 - waterTier.upkeepReliefPct / 100 - cookingSavingPct / 100 - (gov?.provinces.zhongshuDraft === 'farm_water' ? 0.1 : 0)
  );
  const civPop =
    (feudal.population.find((p) => p.id === 'farmers')?.count ?? 0) +
    (feudal.population.find((p) => p.id === 'artisans')?.count ?? 0) +
    getTotalCityPopulation(feudal) +
    Math.max(0, feudal.urbanSettlerUnits ?? 0);
  const milSummary = computeMilitarySummary(feudal);
  const civilianDemand = Math.round(civPop * 2.4 * reliefMult);
  const militaryRationDemand = milSummary.dailyGrainDemand;
  return {
    civilianDemand,
    militaryRationDemand,
    totalDemand: civilianDemand + militaryRationDemand,
  };
}

export function getDailySalaryEstimate(market?: TalentMarketState | null): {
  totalGold: number;
  totalFood: number;
  rows: Array<{ id: string; name: string; rankLabel: string; isDirector: boolean; gold: number; food: number }>;
} {
  if (!market) return { totalGold: 0, totalFood: 0, rows: [] };
  const dirIds = new Set(Object.values(market.directors));
  let totalGold = 0;
  let totalFood = 0;
  const rows = market.hired.map((t) => {
    const isDirector = dirIds.has(t.id);
    const rankInfo = getTalentEffectiveRankMult(t);
    const gold = isDirector ? Math.max(0, Math.round(t.dailySalaryGold * rankInfo.salaryMult)) : 0;
    const food = isDirector
      ? Math.max(4, Math.round(t.dailySalaryFood * rankInfo.salaryMult))
      : Math.max(3, Math.floor(t.dailySalaryFood * 0.5));
    totalGold += gold;
    totalFood += food;
    return {
      id: t.id,
      name: t.name,
      rankLabel: TALENT_RANK_META[rankInfo.rank].label,
      isDirector,
      gold,
      food,
    };
  });
  return { totalGold, totalFood, rows };
}

export function getLedgerSummary(feudal: FeudalState, currentDay: number, daysWindow = 1): {
  incomeGold: number;
  expenseGold: number;
  netGold: number;
  incomeFood: number;
  expenseFood: number;
  byCategory: Record<string, number>;
} {
  const minDay = daysWindow <= 1 ? currentDay : currentDay - daysWindow + 1;
  let incomeGold = 0;
  let expenseGold = 0;
  let incomeFood = 0;
  let expenseFood = 0;
  const byCategory: Record<string, number> = {};

  for (const e of feudal.ledger) {
    if (e.day < minDay) continue;
    if (e.type === 'income') {
      incomeGold += e.gold;
      incomeFood += e.food;
      byCategory[e.category] = (byCategory[e.category] ?? 0) + e.gold;
    } else {
      expenseGold += e.gold;
      expenseFood += e.food;
      byCategory[e.category] = (byCategory[e.category] ?? 0) - e.gold;
    }
  }

  return {
    incomeGold,
    expenseGold,
    netGold: incomeGold - expenseGold,
    incomeFood,
    expenseFood,
    byCategory,
  };
}

function getTalentPctForSettlement(
  tal: TalentCandidate | undefined,
  dept: string
): number {
  if (!tal) return 0;
  const baseEff = tal.department === dept ? tal.bonusPct : Math.max(5, Math.round(tal.bonusPct * 0.7));
  const rankMult = TALENT_RANK_META[tal.rank ?? 'clerk'].bonusMult;
  const loyaltyMult = (tal.loyalty ?? 78) < 45 ? 0.5 : (tal.loyalty ?? 78) < 60 ? 0.8 : 1.0;
  const sickMult = tal.sick ? 0.75 : 1.0;
  return Math.max(3, Math.round(baseEff * rankMult * loyaltyMult * sickMult));
}

export interface SettlementResult {
  taxGold: number;
  taxFood: number;
  salaryGoldPaid: number;
  salaryFoodPaid: number;
  unpaidNames: string[];
  corruptedGold: number;
  resignedNames: string[];
  fledCount: number;
  riotTriggered: boolean;
  agedDiedNames: string[];
  warnings: string[];
}

export function runFeudalDailySettlement(
  island: IslandState,
  feudal: FeudalState,
  market: TalentMarketState
): SettlementResult {
  const day = island.day;
  const treasury = island.civilization.treasury;
  const warnings: string[] = [];
  ensureExtendedFeudalSystems(island, feudal);
  ensureGovernanceExtensions(island, feudal);
  ensureInnerCourtState(island, feudal);
  if (!feudal.government) {
    feudal.government = createInitialGovernmentState(day);
  }
  const gov = feudal.government;

  // Roll daily weather / harvest condition (drought, flood, locust, bumper, normal)
  const prevRelief = feudal.harvest?.taxReliefActive && feudal.harvest.day === day - 1;
  feudal.harvest = rollHarvestForDay(day, island.id);
  if (prevRelief && feudal.harvest.taxReliefRecommended) {
    feudal.harvest.taxReliefActive = true;
  }
  if (feudal.harvest.kind === 'drought' || feudal.harvest.kind === 'flood' || feudal.harvest.kind === 'locust') {
    warnings.push(`🌧️ 天災農情：今日「${feudal.harvest.label}」（產糧倍率 ${Math.round(feudal.harvest.yieldMult * 100)}%），${feudal.harvest.description}`);
  }
  // Plague progression or outbreak on floods
  if (feudal.plague?.active) {
    feudal.plague.daysLeft = Math.max(0, feudal.plague.daysLeft - 1);
    if (feudal.plague.daysLeft === 0) {
      feudal.plague.active = false;
      feudal.plague.label = '安康無疫';
      feudal.plague.severity = 0;
      warnings.push('🌿 疫病逐漸平息，各地恢復正常耕作與商旅。');
    } else {
      warnings.push(`😷 疫病未退：「${feudal.plague.label}」（剩餘 ${feudal.plague.daysLeft} 日），影響農產與民心。`);
    }
  } else if (feudal.harvest.kind === 'flood' && (day % 3 === 0)) {
    feudal.plague = {
      active: true,
      label: '水患時疫',
      daysLeft: 3,
      severity: 35,
      popLossTotal: feudal.plague?.popLossTotal ?? 0,
    };
    warnings.push('😷 洪澇引發「水患時疫」，持續 3 日，農產與人口健康受損！');
  }

  // Resolve Court & Six Ministries leadership bonuses
  const byId = new Map<string, TalentCandidate>(market.hired.map((t) => [t.id, t]));
  const chanTal = market.directors.chancellor ? byId.get(market.directors.chancellor) : undefined;
  let chanMult = 0.85;
  if (!chanTal) {
    warnings.push('朝廷警示：宰相空缺！尚書省協調減弱，六部實質效率下降 15%（可至人才市場延攬宰相）。');
  } else if ((chanTal.loyalty ?? 78) < 45) {
    warnings.push(`朝廷警示：宰相「${chanTal.name}」忠誠過低 (${chanTal.loyalty}%)，六部統籌效率下降 15%！`);
  } else {
    const chanPct = getTalentPctForSettlement(chanTal, 'chancellor');
    chanMult = Number((1 + Math.min(0.35, chanPct / 100)).toFixed(2));
  }

  const getMinPct = (m: MinistryId): number => {
    const id = market.directors[m];
    const tal = id ? byId.get(id) : undefined;
    if (!tal) return 0;
    return Math.max(2, Math.round(getTalentPctForSettlement(tal, m) * chanMult));
  };

  const personnelPct = getMinPct('personnel');
  const revenuePct = getMinPct('revenue');
  const ritesPct = getMinPct('rites');
  const warPct = getMinPct('war');
  const justicePct = getMinPct('justice');
  const worksPct = getMinPct('works');

  // 1) Collect taxes (boosted by 戶部 + roads + housing + policy) — record full taxpayer breakdown
  const taxMoodBefore =
    feudal.population.length > 0
      ? Math.round(feudal.population.reduce((s, g) => s + g.mood, 0) / feudal.population.length)
      : 75;
  const taxEst = getDailyTaxEstimate(feudal, revenuePct);
  const taxAlreadyCollectedToday = feudal.lastTaxCollection?.day === day;
  if (!taxAlreadyCollectedToday) {
    treasury.gold += taxEst.goldTax;
    treasury.food += taxEst.foodTax;
    pushLedgerEntry(feudal, {
      day,
      type: 'income',
      category: 'tax',
      gold: taxEst.goldTax,
      food: taxEst.foodTax,
      note: `每日稅收（${TAX_RATE_META[feudal.taxRate].label}${revenuePct > 0 ? `，戶部+${revenuePct}%` : ''}，${taxEst.households.toLocaleString()}戶／${taxEst.taxpayersReal.toLocaleString()}人）`,
    });
    feudal.lastTaxCollection = {
      day,
      taxRate: feudal.taxRate,
      rateLabel: TAX_RATE_META[feudal.taxRate].label,
      households: taxEst.households,
      taxpayersRaw: taxEst.taxpayersRaw,
      taxpayersReal: taxEst.taxpayersReal,
      perHouseholdGold: taxEst.perHouseholdGold,
      perHouseholdFood: taxEst.perHouseholdFood,
      perUnitGold: taxEst.perUnitGold,
      perUnitFood: taxEst.perUnitFood,
      goldCollected: taxEst.goldTax,
      foodCollected: taxEst.foodTax,
      moodDelta: taxEst.moodDelta,
      avgMoodBefore: taxMoodBefore,
      avgMoodAfter: Math.max(0, Math.min(100, taxMoodBefore + taxEst.moodDelta)),
      treasuryGoldAfter: treasury.gold,
      treasuryFoodAfter: treasury.food,
    };
  }

  // 2) Official payroll + real loyalty/corruption/resignation consequences
  const dirIds = new Set(Object.values(market.directors));
  const oTier = OFFICIAL_HOUSING_TIERS[Math.min(3, Math.max(0, feudal.housing.officialLevel))];
  const { officialCap } = getHousingCapacity(feudal.housing);
  const officialHousingBonus = market.hired.length <= officialCap ? oTier.loyaltyBonus : -8;
  const personnelLoyaltyBoost = personnelPct > 0 ? Math.min(5, Math.max(1, Math.round(personnelPct / 20))) : 0;

  let salaryGoldPaid = 0;
  let salaryFoodPaid = 0;
  let corruptedGold = 0;
  const unpaidNames: string[] = [];
  const resignedNames: string[] = [];
  const agedDiedNames: string[] = [];
  const survivors: TalentCandidate[] = [];

  for (const tal of market.hired) {
    const isDirector = dirIds.has(tal.id);
    const rankInfo = getTalentEffectiveRankMult(tal);
    const goldNeed = isDirector ? Math.max(0, Math.round(tal.dailySalaryGold * rankInfo.salaryMult)) : 0;
    const foodNeed = isDirector
      ? Math.max(4, Math.round(tal.dailySalaryFood * rankInfo.salaryMult))
      : Math.max(3, Math.floor(tal.dailySalaryFood * 0.5));

    ensureMinisterPsychology(tal);
    if (tal.arrested) {
      survivors.push(tal);
      continue;
    }

    tal.loyalty = tal.loyalty ?? 78;
    // Fixed aging rate: +1 year every 6 days instead of every single day!
    if (day % 6 === 0) {
      tal.age = (tal.age ?? 28) + 1;
    }
    tal.health = tal.health ?? 90;

    if ((tal.age ?? 28) >= 60 && day % 2 === 0) {
      tal.health = Math.max(0, tal.health - ((tal.age ?? 28) >= 75 ? 2 : 1));
    }
    if (!tal.sick && (tal.health < 45 || ((tal.age ?? 28) >= 68 && ((day + tal.name.length) % 13 === 0)))) {
      tal.sick = true;
      warnings.push(`官員「${tal.name}」抱恙生病（請至人才管理或吏部醫治）`);
    }
    if (tal.sick) {
      tal.health = Math.max(0, tal.health - 2);
    }

    let paid = false;
    if (goldNeed > 0 && treasury.gold >= goldNeed) {
      treasury.gold -= goldNeed;
      salaryGoldPaid += goldNeed;
      paid = true;
      pushLedgerEntry(feudal, {
        day,
        type: 'expense',
        category: 'salary',
        gold: goldNeed,
        food: 0,
        note: `官員薪金：${tal.name}（${TALENT_RANK_META[rankInfo.rank].label}）`,
      });
    } else if (treasury.food >= foodNeed) {
      treasury.food -= foodNeed;
      salaryFoodPaid += foodNeed;
      paid = true;
      pushLedgerEntry(feudal, {
        day,
        type: 'expense',
        category: 'salary',
        gold: 0,
        food: foodNeed,
        note: `官員糧薪：${tal.name}（${TALENT_RANK_META[rankInfo.rank].label}）`,
      });
    }

    if (paid) {
      tal.unpaidDays = 0;
      tal.loyalty = Math.min(100, tal.loyalty + 3 + personnelLoyaltyBoost + (officialHousingBonus > 0 ? 2 : -1));
    } else {
      tal.unpaidDays = (tal.unpaidDays ?? 0) + 1;
      tal.loyalty = Math.max(0, tal.loyalty - 18);
      unpaidNames.push(tal.name);
      // 刑部抑制欠薪貪污比例
      const justiceAntiCorruption = Math.max(0.3, 1 - justicePct / 100);
      if (tal.loyalty < 55 && taxEst.goldTax > 0) {
        const steal = Math.max(1, Math.min(treasury.gold, Math.round(taxEst.goldTax * 0.25 * justiceAntiCorruption)));
        if (steal > 0) {
          treasury.gold -= steal;
          corruptedGold += steal;
          feudal.embezzledTotalGold += steal;
          pushLedgerEntry(feudal, {
            day,
            type: 'expense',
            category: 'corruption',
            gold: steal,
            food: 0,
            note: `⚠️ 欠薪貪污：「${tal.name}」私扣稅款 ${steal} 金`,
          });
        }
      }
    }

    const healthPenalty = tal.sick ? -15 : 0;
    const unpaidPenalty = (tal.unpaidDays ?? 0) * -12;
    const statVal = tal.stats[tal.department] ?? 60;
    tal.reviewScore = Math.max(
      10,
      Math.min(100, Math.round(statVal * 0.55 + (tal.loyalty ?? 70) * 0.45 + healthPenalty + unpaidPenalty))
    );
    tal.lastReviewDay = day;

    if ((tal.unpaidDays ?? 0) >= 3 && tal.loyalty <= 10) {
      resignedNames.push(tal.name);
      for (const d of Object.keys(market.directors) as Array<keyof typeof market.directors>) {
        if (market.directors[d] === tal.id) delete market.directors[d];
      }
      warnings.push(`官員「${tal.name}」因長期欠薪與忠誠崩潰而掛冠離職！`);
      continue;
    }

    if (tal.health <= 0 || (tal.age ?? 35) >= 88) {
      agedDiedNames.push(tal.name);
      for (const d of Object.keys(market.directors) as Array<keyof typeof market.directors>) {
        if (market.directors[d] === tal.id) delete market.directors[d];
      }
      warnings.push(`官員「${tal.name}」年老／病逝，請重新任命該部門主管或指定繼承人！`);
      continue;
    }

    survivors.push(tal);
  }
  market.hired = survivors;
  market.lastPayrollDay = day;
  if (unpaidNames.length > 0) {
    const msg = `第 ${day} 天欠薪：${unpaidNames.join('、')}（忠誠下降，可能怠工或貪污，不會一次解僱全部人）`;
    market.lastPayrollWarning = msg;
    warnings.push(msg);
  } else {
    market.lastPayrollWarning = null;
  }

  // 3) Agricultural & Livestock output + Military Rations + Real Consequence Engine
  const agriDirId = market.directors.agriculture;
  const agriDirTal = agriDirId ? byId.get(agriDirId) : undefined;
  const agriEffectivePct = getTalentPctForSettlement(agriDirTal, 'agriculture');
  const farmingReport = computeDailyFarmingReport(feudal, agriEffectivePct);
  const demandReport = computeDailyGrainDemand(feudal);

  // Apply daily farming + ranch production into treasury (with corruption skimming!)
  const corruptMinisters = market.hired.filter(
    (t) => !t.arrested && (t.trueAlignment === 'corrupt' || t.trueAlignment === 'rebellious' || (t.loyalty ?? 75) < 50)
  );
  const justiceAntiCorrupt = Math.max(0.35, 1 - justicePct / 110);
  const skimRatio = Math.min(0.28, (corruptMinisters.length * 0.04 + (feudal.order.crimeRate / 400)) * justiceAntiCorrupt);
  const skimmedFood = Math.round(farmingReport.totalDailyGrain * skimRatio);
  const skimmedGold = Math.min(treasury.gold, Math.round(taxEst.goldTax * skimRatio * 0.7));
  if (skimmedFood > 0) {
    feudal.embezzledFoodTotal = (feudal.embezzledFoodTotal ?? 0) + skimmedFood;
    pushLedgerEntry(feudal, {
      day,
      type: 'expense',
      category: 'corruption',
      gold: 0,
      food: skimmedFood,
      note: `貪腐耗損：官吏與倉吏暗中截留糧食 ${skimmedFood}`,
    });
  }
  if (skimmedGold > 0) {
    treasury.gold -= skimmedGold;
    corruptedGold += skimmedGold;
    feudal.embezzledTotalGold += skimmedGold;
    pushLedgerEntry(feudal, {
      day,
      type: 'expense',
      category: 'corruption',
      gold: skimmedGold,
      food: 0,
      note: `貪腐耗損：地方稅官私扣稅款 ${skimmedGold} 金`,
    });
  }
  const netDailyGrain = Math.max(0, farmingReport.totalDailyGrain - skimmedFood);
  treasury.food += netDailyGrain;
  treasury.water = Math.max(0, treasury.water - Math.min(treasury.water, farmingReport.waterUpkeep));

  const totalPop = getTotalCommonerPopulation(feudal);
  const { commonerCap } = getHousingCapacity(feudal.housing);
  const cityHousingCap = (feudal.cities ?? []).reduce(
    (s, c) =>
      s +
      c.commonerHouseCount *
        COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(0, c.commonerHouseLevel))].capPerUnit,
    0
  );
  const charterHousingUnits = (feudal.urbanCharterLevel ?? 0) * 160;
  const totalHousingCap = commonerCap + cityHousingCap + charterHousingUnits;
  const cTier = COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(0, feudal.housing.commonerLevel))];
  const taxMeta = TAX_RATE_META[feudal.taxRate];
  const lawMeta = LAW_LEVEL_META[feudal.order.lawLevel];
  const waterTier = WATERWORKS_TIERS[Math.min(3, Math.max(0, gov.waterworksLevel))];

  const reliefMult = Math.max(0.55, 1 - waterTier.upkeepReliefPct / 100 - (gov.provinces.zhongshuDraft === 'farm_water' ? 0.1 : 0));
  const foodNeedTotal = demandReport.totalDemand;
  const waterNeedTotal = Math.round(totalPop * 1.2 * reliefMult);

  const foodDeficit = Math.max(0, foodNeedTotal - treasury.food);
  treasury.food = Math.max(0, treasury.food - Math.min(treasury.food, foodNeedTotal));
  treasury.water = Math.max(0, treasury.water - Math.min(treasury.water, waterNeedTotal) + waterTier.waterGain);

  const foodStatus: FeudalPopulationGroup['foodStatus'] =
    foodDeficit > 0 ? 'short' : treasury.food >= foodNeedTotal * 3 ? 'ample' : 'tight';
  const waterStatus: FeudalPopulationGroup['waterStatus'] =
    treasury.water >= waterNeedTotal * 3 ? 'ample' : treasury.water >= waterNeedTotal ? 'tight' : 'short';
  const housingStatus: FeudalPopulationGroup['housingStatus'] =
    totalHousingCap >= totalPop ? 'ample' : totalHousingCap >= totalPop * 0.7 ? 'crowded' : 'homeless';

  // High-tax tracking (consequence: accelerates mood collapse)
  if (feudal.taxRate === 'high') {
    feudal.highTaxDays = (feudal.highTaxDays ?? 0) + 1;
  } else {
    feudal.highTaxDays = 0;
  }
  const taxMoodPenaltyExtra = feudal.taxRate === 'high' ? -Math.min(8, Math.max(0, (feudal.highTaxDays - 1) * 3)) : 0;

  const ritesMoodBonus =
    (ritesPct > 0 ? Math.max(2, Math.round(ritesPct / 12)) : 0) +
    (gov.provinces.zhongshuDraft === 'rites_edu' && gov.provinces.menxiaStatus === 'approved' ? 4 : 0) +
    (feudal.harvest?.taxReliefActive ? 8 : 0) +
    farmingReport.livestockMoodBonus;

  let fledCount = 0;
  let starvedCount = 0;
  let sickCount = 0;
  let avgMood = 0;
  const taxMoodDelta = taxMeta.moodDelta + taxMoodPenaltyExtra;
  const foodMoodDelta = foodStatus === 'short' ? -18 : foodStatus === 'tight' ? -4 : 0;
  const housingMoodDelta =
    (housingStatus === 'homeless' ? -14 : housingStatus === 'crowded' ? -6 : 0) + Math.round(cTier.moodBonus / 4);

  for (const g of feudal.population) {
    g.foodStatus = foodStatus;
    g.waterStatus = waterStatus;
    g.housingStatus = housingStatus;

    let moodDelta = taxMoodDelta + lawMeta.moodDelta + housingMoodDelta + ritesMoodBonus + foodMoodDelta;
    let healthDelta = 1;
    if (foodStatus === 'short') {
      healthDelta -= 18;
    } else if (foodStatus === 'tight') {
      healthDelta -= 2;
    }
    if (waterStatus === 'short') {
      moodDelta -= 12;
      healthDelta -= 10;
    } else if (waterStatus === 'tight') {
      moodDelta -= 4;
      healthDelta -= 2;
    }
    if (housingStatus === 'homeless') healthDelta -= 6;
    else if (housingStatus === 'crowded') healthDelta -= 2;

    g.mood = Math.max(0, Math.min(100, g.mood + moodDelta));
    g.health = Math.max(10, Math.min(100, g.health + healthDelta));
    avgMood += g.mood;

    // Real starvation casualty when food actually runs out
    if (foodDeficit > 0 && g.count > 1) {
      const ratio = Math.min(0.25, Math.max(0.08, foodDeficit / Math.max(1, foodNeedTotal * 2)));
      const loss = Math.max(1, Math.min(g.count - 1, Math.ceil(g.count * ratio)));
      g.count -= loss;
      starvedCount += loss;
      if (g.id === 'guards') {
        feudal.order.armyCount = Math.max(1, Math.min(feudal.order.armyCount, g.count));
      }
      sickCount += Math.max(1, Math.floor(g.count * 0.15));
    } else if (g.health < 45 && g.count > 1) {
      sickCount += Math.max(1, Math.floor(g.count * 0.1));
    }

    if (g.mood < 30 && g.count > 1) {
      const flee = Math.max(1, Math.min(g.count - 1, Math.floor(g.count * 0.12)));
      g.count -= flee;
      fledCount += flee;
      if (g.id === 'guards') {
        feudal.order.armyCount = Math.max(1, Math.min(feudal.order.armyCount, g.count));
      }
    }
  }

  // City mood & starvation effects
  for (const city of feudal.cities ?? []) {
    city.mood = Math.max(0, Math.min(100, city.mood + taxMoodDelta + ritesMoodBonus + foodMoodDelta));
    if (foodDeficit > 0 && city.population > 2) {
      const cLoss = Math.max(1, Math.floor(city.population * 0.1));
      city.population = Math.max(2, city.population - cLoss);
      starvedCount += cLoss;
    } else if (city.mood < 30 && city.population > 2) {
      const cFlee = 1;
      city.population -= cFlee;
      fledCount += cFlee;
    }
  }

  avgMood = feudal.population.length > 0 ? Math.round(avgMood / feudal.population.length) : 60;

  // Culture & Education progression (禮部)
  const cultureGain =
    (ritesPct > 0 ? Math.max(3, Math.round(ritesPct / 10)) : 1) *
    (gov.provinces.zhongshuDraft === 'rites_edu' ? 2 : 1);
  gov.cultureScore += cultureGain;
  gov.educationLevel = Math.min(10, 1 + Math.floor(gov.cultureScore / 45));

  // War drill bonus decay
  if (gov.armyDrillBonus > 0 && day > gov.armyDrillDay) {
    gov.armyDrillBonus = Math.max(0, gov.armyDrillBonus - 4);
  }

  if (starvedCount > 0) {
    warnings.push(`💀 糧荒餓死與離散！因存糧不足，實損人口 ${starvedCount} 人（另有 ${sickCount} 人虛弱生病）！`);
  }
  if (fledCount > 0) {
    warnings.push(`百姓不滿過高，已有 ${fledCount} 名百姓逃離領地！請調低稅率、增建平民房屋或由禮部安撫民心。`);
  }

  // 4) Update public order & crime rate (boosted by 刑部 & 兵部) + Real Rebellion Event
  const guardCount = (feudal.population.find((p) => p.id === 'guards')?.count ?? 0) + feudal.order.armyCount;
  const justiceOrderBoost = justicePct > 0 ? Math.max(2, Math.round(justicePct / 10)) : 0;
  const justiceCrimeDrop =
    (justicePct > 0 ? Math.max(2, Math.round(justicePct / 9)) : 0) +
    (gov.provinces.zhongshuDraft === 'strict_audit' && gov.provinces.menxiaStatus === 'approved' ? 4 : 0);

  const orderDelta =
    lawMeta.orderDelta +
    feudal.order.prisonLevel * 4 +
    justiceOrderBoost +
    Math.min(10, Math.floor(guardCount / 2)) -
    (avgMood < 45 ? 10 : 0) -
    (feudal.highTaxDays >= 2 ? 6 : 0);
  const crimeDelta =
    lawMeta.crimeDelta +
    taxMeta.crimeDelta -
    feudal.order.prisonLevel * 5 -
    justiceCrimeDrop -
    Math.min(8, Math.floor(guardCount / 3));

  feudal.order.publicOrder = Math.max(0, Math.min(100, feudal.order.publicOrder + orderDelta));
  feudal.order.crimeRate = Math.max(0, Math.min(100, feudal.order.crimeRate + crimeDelta));

  let riotTriggered = false;
  if (avgMood < 32 || feudal.order.publicOrder < 25 || (feudal.highTaxDays ?? 0) >= 3) {
    riotTriggered = true;
    feudal.riotActive = true;
    const lostFood = Math.min(treasury.food, Math.max(60, Math.round(treasury.food * 0.12)));
    treasury.food -= lostFood;
    const rebellionReason =
      (feudal.highTaxDays ?? 0) >= 3
        ? `連續 ${feudal.highTaxDays} 天重稅逼迫，民怨沸騰起兵抗稅！`
        : avgMood < 32
          ? `民心跌破 ${avgMood}%，各地災民聚眾揭竿！`
          : `領地治安崩壞 (${feudal.order.publicOrder}%)，盜匪與流民作亂！`;
    feudal.activeRebellion = {
      id: `reb-d${day}`,
      triggeredDay: day,
      reason: rebellionReason,
      lostFood,
      defensePenaltyPct: 25,
      rebelStrength: Math.max(4, Math.round(totalPop * 0.25)),
    };
    pushLedgerEntry(feudal, {
      day,
      type: 'expense',
      category: 'rebellion',
      gold: 0,
      food: lostFood,
      note: `🔥 民變造反：${rebellionReason}（損失糧食 ${lostFood}，防禦 -25%）`,
    });
    warnings.push(`🔥 爆發真實民變造反！損失糧食 ${lostFood}、全島防禦 -25%，請於朝廷／治安面板選擇應對措施！`);
  } else if (!feudal.activeRebellion) {
    feudal.riotActive = false;
  }

  const consequenceSummary = `D${day} 民生結算：${feudal.harvest.label}・實收糧 +${netDailyGrain}${skimmedFood > 0 ? `(貪損-${skimmedFood})` : ''} vs 耗糧 -${foodNeedTotal}（含軍糧 ${demandReport.militaryRationDemand}）· 民心 ${avgMood}%（稅務${taxMoodDelta >= 0 ? '+' : ''}${taxMoodDelta}）${starvedCount > 0 ? ` · 💀餓死${starvedCount}` : ''}${fledCount > 0 ? ` · 🏃逃亡${fledCount}` : ''}`;
  const reportObj: FeudalConsequenceReport = {
    day,
    dailyGrainProduced: netDailyGrain,
    dailyGrainDemand: foodNeedTotal,
    militaryRationDemand: demandReport.militaryRationDemand,
    starvedCount,
    sickCount,
    fledCount,
    avgMood,
    taxMoodDelta,
    foodMoodDelta,
    housingMoodDelta,
    ritesMoodDelta: ritesMoodBonus,
    highTaxDays: feudal.highTaxDays ?? 0,
    summary: consequenceSummary,
  };
  feudal.lastPopulationReport = reportObj;
  feudal.consequenceHistory = [consequenceSummary, ...(feudal.consequenceHistory ?? [])].slice(0, 12);

  // 5) Low-tax deficit warning
  const estSalary = getDailySalaryEstimate(market);
  if (feudal.taxRate === 'low' && estSalary.totalGold > taxEst.goldTax && market.hired.length > 0) {
    warnings.push(`低稅率提示：預估日稅 ${taxEst.goldTax} 金低於日薪支出 ${estSalary.totalGold} 金，國庫恐入不敷支！`);
  }

  // 6) Three Provinces status & Chancellor daily report
  const menxiaEval = evaluateMenxiaPolicy(feudal, market);
  gov.provinces.menxiaStatus = menxiaEval.status;
  gov.provinces.menxiaNote = menxiaEval.note;
  gov.provinces.shangshuExecPct = Math.max(
    40,
    Math.min(135, Math.round(chanMult * (85 + [personnelPct, revenuePct, ritesPct, warPct, justicePct, worksPct].filter((v) => v > 0).length * 4)))
  );
  gov.lastReviewDay = day;

  const filledCount = [personnelPct, revenuePct, ritesPct, warPct, justicePct, worksPct].filter((v) => v > 0).length;
  const shenFeng = market.hired.find((h) => h.name === '沈豐' || market.directors.agriculture === h.id);
  const chanLabel = chanTal ? `宰相${chanTal.name}` : '宰相空缺(-15%效)';
  const report = `D${day} 朝政匯報：${chanLabel} · 六部在任 ${filledCount}/6 · 收稅+${taxEst.goldTax}金/${taxEst.foodTax}糧 · 農牧產糧+${farmingReport.totalDailyGrain} · 治安${feudal.order.publicOrder}% 犯罪${feudal.order.crimeRate}%${shenFeng ? ` · 戶部司農司(${shenFeng.name})+${getTalentPctForSettlement(shenFeng, 'agriculture')}%` : ''}`;
  gov.chancellorReports = [report, ...(gov.chancellorReports ?? [])].slice(0, 8);
  gov.ministryLogs = {
    personnel: personnelPct > 0 ? `吏部忠誠回復 +${personnelLoyaltyBoost}/日，已核定 ${market.hired.length} 名官員考績` : '吏部暫缺主管（基本人事運作中）',
    revenue: `戶部日稅 +${taxEst.goldTax}金/+${taxEst.foodTax}糧；司農農牧產糧 +${farmingReport.totalDailyGrain}/日`,
    rites: `禮部文化 ${gov.cultureScore}（學堂 Lv.${gov.educationLevel}），民心加成 +${ritesMoodBonus}/日`,
    war: `兵部統率守備軍 ${feudal.order.armyCount} 人，要塞 ${(feudal.fortresses ?? []).length} 座，城牆 Lv.${feudal.order.wallLevel}`,
    justice: `刑部壓制犯罪（目前 ${feudal.order.crimeRate}%），治安 ${feudal.order.publicOrder}%`,
    works: `工部道路 Lv.${feudal.roads.level}、城市 ${(feudal.cities ?? []).length} 座、水利 ${waterTier.name}`,
  };

  // 7) Deduplicate and refresh organic memorial inbox with rotating kinds
  gov.memorials = dedupeMemorials(gov.memorials ?? []);
  const activeMems = gov.memorials.filter((m) => m.status === 'pending' || m.status === 'debated');
  if (activeMems.length === 0) {
    const lastKind = gov.memorials[0]?.kind;
    let nextKind: MemorialKind;
    if (foodDeficit > 0 || treasury.food < foodNeedTotal * 3) {
      nextKind = lastKind === 'open_ranch' ? 'relief_granary' : 'open_ranch';
    } else if (feudal.order.armyCount < 10) {
      nextKind = 'expand_army';
    } else {
      const rotationPool: MemorialKind[] = [
        'open_ranch',
        'relief_granary',
        'tax_reform',
        'expand_army',
        'build_fortress',
      ];
      const filteredPool = rotationPool.filter(
        (k) => k !== lastKind && !(k === 'tax_reform' && feudal.taxRate === 'low')
      );
      nextKind = filteredPool[day % filteredPool.length] ?? 'open_ranch';
    }
    const created = createMemorialProposal(island, feudal, market, nextKind);
    gov.memorials = dedupeMemorials([created, ...gov.memorials]).slice(0, 12);
  }

  // 8) Update floating market prices, trade caravans/bandits, price report, and AI ministers
  updateMarketPrices(feudal, treasury);
  const caravanLogs = stepTradeCaravansAndBandits(island, feudal);
  for (const log of caravanLogs) {
    warnings.push(log);
    feudal.consequenceHistory = [log, ...(feudal.consequenceHistory ?? [])].slice(0, 12);
  }
  if (feudal.priceOffice) {
    feudal.priceOffice.lastReportDay = day;
    feudal.priceOffice.lastReport = buildPriceReport(feudal);
  }
  const evoResult = evolveMinistersAndCheckRebellion(island, feudal);
  for (const log of evoResult.logs) {
    warnings.push(log);
    feudal.consequenceHistory = [log, ...(feudal.consequenceHistory ?? [])].slice(0, 12);
  }
  if (shenFeng) {
    const sfAb = getUnifiedMinisterAbility(shenFeng).overall;
    gov.chancellorReports[0] = `${gov.chancellorReports[0]} · 沈豐綜合能力 ${sfAb}`;
  }

  // 9) Custom departments daily payroll + concise department summaries + regency auto-handling
  const customBonuses = computeCustomDeptBonuses(feudal.customDepartments ?? []);
  if ((feudal.customDepartments ?? []).length > 0) {
    const payGold = Math.min(treasury.gold, customBonuses.totalSalaryGold);
    const payFood = Math.min(treasury.food, customBonuses.totalSalaryFood);
    treasury.gold -= payGold;
    treasury.food -= payFood;
    salaryGoldPaid += payGold;
    salaryFoodPaid += payFood;
    pushLedgerEntry(feudal, {
      day,
      type: 'expense',
      category: 'salary',
      gold: payGold,
      food: payFood,
      note: `自創部門職員薪俸（${feudal.customDepartments!.length} 個獨立署司）`,
    });
  }

  if (feudal.regency?.authorityHolder === 'regent') {
    const regentLogs = runRegentMemorialStep(
      island,
      feudal,
      market,
      resolveMemorialDecision,
      createMemorialProposal
    );
    if (regentLogs.length > 0) {
      warnings.push(regentLogs[0].summary);
    }
  }

  if ((feudal.deptRequests ?? []).filter((r) => r.status === 'pending').length === 0) {
    const freshReqs = seedInitialDeptRequests(island, feudal);
    if (freshReqs.length > 0) {
      feudal.deptRequests = [...freshReqs.slice(0, 2), ...(feudal.deptRequests ?? [])].slice(0, 12);
    }
  }
  const realPopSummary = getRealPopulationSummary(island, feudal);
  feudal.deptDailySummaries = buildConciseDeptDailySummaries(island, feudal, market);
  if (gov.chancellorReports.length > 0) {
    gov.chancellorReports[0] = `${gov.chancellorReports[0]} · 真實總人口 ${realPopSummary.realTotalPopulation.toLocaleString()} 人`;
  }

  // 10) Emperor's Inner Court (內帑) strictly separated daily settlement
  const innerRes = runInnerCourtDailySettlement(island, feudal);
  if (innerRes.warning) {
    warnings.push(innerRes.warning);
  }
  if (!isSlaveryAbolishedEra(island.civilization.era)) {
    const slaveDig = feudal.dailySlaveDigest;
    const slaveDigestNote =
      slaveDig && slaveDig.cycles > 0
        ? `奴隸日產彙整(${slaveDig.cycles}輪)：木+${slaveDig.wood} 石+${slaveDig.stone} 鐵+${slaveDig.iron} 糧+${slaveDig.food} 水+${slaveDig.water}${slaveDig.gold > 0 ? ` 金+${slaveDig.gold}` : ''}`
        : '';
    if (slaveDigestNote && gov.chancellorReports.length > 0) {
      gov.chancellorReports[0] = `${gov.chancellorReports[0]} · ${slaveDigestNote}`;
    }
    feudal.dailySlaveDigest = { day, cycles: 0, wood: 0, stone: 0, food: 0, water: 0, iron: 0, gold: 0 };
  } else {
    feudal.dailySlaveDigest = undefined;
  }

  feudal.lastSettlementDay = day;
  feudal.lastWarning = warnings.length > 0 ? warnings[0] : null;

  return {
    taxGold: taxEst.goldTax,
    taxFood: taxEst.foodTax,
    salaryGoldPaid,
    salaryFoodPaid,
    unpaidNames,
    corruptedGold,
    resignedNames,
    fledCount: fledCount + starvedCount,
    riotTriggered,
    agedDiedNames,
    warnings,
  };
}

export function createMemorialProposal(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState,
  market: TalentMarketState,
  kind: MemorialKind
): FeudalMemorial {
  const day = island.day ?? 1;
  const dirName = (dept: TalentDepartmentId, fallback: string) => {
    const id = market.directors[dept];
    const t = id ? market.hired.find((h) => h.id === id) : undefined;
    return t ? t.name : fallback;
  };
  const uid = `mem-${kind}-d${day}-${Math.floor(Math.random() * 999)}`;

  if (kind === 'expand_army') {
    return {
      id: uid,
      day,
      kind,
      title: '【兵部急奏】請求撥款增編守備軍 4 名以固邊防',
      proposerName: dirName('war', '兵部參軍'),
      proposerDepartment: 'war',
      reason: '領地擴張與外敵隱憂俱增，懇請戶部撥金並由鄉里抽調 4 名壯丁農夫編入守備軍。',
      costGold: 3,
      costFood: 160,
      costWood: 0,
      costIron: 80,
      costFarmers: 4,
      expectedEffects: [
        '守備軍 +4 人（全島防禦大幅提升）',
        '抽調 4 名農夫從軍（農民減少令農田產糧實際下降）',
        '軍糧每日消耗增加 +12 糧／日',
        '國庫撥付：金礦 3、鐵礦 80、糧食 160',
      ],
      status: 'pending',
      opinions: [],
    };
  }
  if (kind === 'open_ranch') {
    return {
      id: uid,
      day,
      kind,
      title: '【司農司奏】撥款擴建農田與養豬場以裕軍民糧儲',
      proposerName: dirName('agriculture', '司農司主事'),
      proposerDepartment: 'agriculture',
      reason: '軍民人口增加，建議增闢 1 處領地農田與 1 座養豬場，確保常年糧肉充盈。',
      costGold: 2,
      costFood: 0,
      costWood: 180,
      costIron: 0,
      costFarmers: 0,
      expectedEffects: [
        '領地農田 +1 處、養豬場 +1 座（日產糧食約 +55～+90）',
        '農牧每日飲水消耗 +10 水／日',
        '國庫撥付：金礦 2、原木 180',
      ],
      status: 'pending',
      opinions: [],
    };
  }
  if (kind === 'build_fortress') {
    return {
      id: uid,
      day,
      kind,
      title: '【工部與兵部會奏】修築邊防軍事要塞護衛要衝',
      proposerName: dirName('works', '工部將作監'),
      proposerDepartment: 'works',
      reason: '隨著王島與新大陸往來頻繁，建議修築一座石砌哨堡屯駐軍隊並威懾宵小。',
      costGold: 2,
      costFood: 0,
      costWood: 160,
      costIron: 60,
      costFarmers: 0,
      expectedEffects: [
        '新增 1 座「邊防哨堡」（全島防禦 +45、駐軍容量 +8）',
        '治安穩定度 +5%',
        '國庫撥付：金礦 2、原木 160、鐵礦 60',
      ],
      status: 'pending',
      opinions: [],
    };
  }
  if (kind === 'relief_granary') {
    return {
      id: uid,
      day,
      kind,
      title: '【禮部請奏】開倉施粥賑濟百姓以穩固民心',
      proposerName: dirName('rites', '禮部祠祭郎'),
      proposerDepartment: 'rites',
      reason: '為防重稅或戰備擾民，請准由國庫開倉撥糧撫慰平民與工匠。',
      costGold: 1,
      costFood: 180,
      costWood: 0,
      costIron: 0,
      costFarmers: 0,
      expectedEffects: [
        '全體百姓心情 +14%、健康 +6%',
        '平息部分民怨並提升禮部文化 +8',
        '國庫撥付：金礦 1、糧食 180',
      ],
      status: 'pending',
      opinions: [],
    };
  }
  return {
    id: uid,
    day,
    kind: 'tax_reform',
    title: '【戶部議奏】整頓市舶商稅並充實府庫',
    proposerName: dirName('revenue', '戶部度支郎'),
    proposerDepartment: 'revenue',
    reason: '清查領地商路與市集帳目，調整徵收流程以充實金庫。',
    costGold: 0,
    costFood: 100,
    costWood: 80,
    costIron: 0,
    costFarmers: 0,
    expectedEffects: [
      '即時徵收整理商稅 +3 金礦入庫',
      '市場交易活躍度提升',
      '國庫撥付：原木 80、糧食 100（搭建稅關）',
    ],
    status: 'pending',
    opinions: [],
  };
}

export function consultMemorialWithMinistries(
  island: Pick<IslandState, 'day' | 'civilization'>,
  feudal: FeudalState,
  market: TalentMarketState,
  memorialId: string
): FeudalMemorial | null {
  const gov = feudal.government;
  if (!gov || !Array.isArray(gov.memorials)) return null;
  const mem = gov.memorials.find((m) => m.id === memorialId);
  if (!mem) return null;

  const treasury = island.civilization.treasury;
  const byId = new Map<string, TalentCandidate>(market.hired.map((t) => [t.id, t]));
  const dirLabel = (dept: TalentDepartmentId, fallback: string) => {
    const id = market.directors[dept];
    const t = id ? byId.get(id) : undefined;
    return t ? t.name : fallback;
  };

  const revTal = market.directors.revenue ? byId.get(market.directors.revenue) : undefined;
  const revPct = getTalentPctForSettlement(revTal, 'revenue');
  const taxEst = getDailyTaxEstimate(feudal, revPct);
  const salaryEst = getDailySalaryEstimate(market);
  const dailyNetGold = taxEst.goldTax - salaryEst.totalGold;
  const availableGold = Math.max(0, treasury.gold - Math.max(0, salaryEst.totalGold));
  const affordable =
    treasury.gold >= mem.costGold &&
    treasury.food >= mem.costFood &&
    treasury.wood >= mem.costWood &&
    treasury.iron >= mem.costIron;

  mem.consultedTreasury = {
    consultedDay: island.day,
    availableGold,
    dailyTaxGold: taxEst.goldTax,
    dailySalaryGold: salaryEst.totalGold,
    dailyNetGold,
    affordable,
    note: `(D${island.day}核算) 戶部核算：國庫現存 ${treasury.gold} 金、預留日薪 ${salaryEst.totalGold} 金後可動用 ${availableGold} 金；日稅 +${taxEst.goldTax} 金 vs 日薪 -${salaryEst.totalGold} 金（日淨結餘 ${dailyNetGold >= 0 ? '+' : ''}${dailyNetGold} 金）。`,
  };

  const agriTal = market.directors.agriculture ? byId.get(market.directors.agriculture) : undefined;
  const agriPct = getTalentPctForSettlement(agriTal, 'agriculture');
  const farmingReport = computeDailyFarmingReport(feudal, agriPct);
  const demandReport = computeDailyGrainDemand(feudal);
  const totalPop = getRealPopulationSummary(island, feudal).realTotalPopulation;
  const farmersCount = farmingReport.farmersCount;

  const opinions: MemorialOpinion[] = [];

  if (mem.kind === 'expand_army') {
    const curArmy = feudal.order.armyCount;
    const afterArmy = curArmy + 4;
    const estDefGain = 48;
    opinions.push({
      department: 'war',
      departmentName: '⚔️ 兵部',
      officialName: dirLabel('war', '兵部守備使'),
      stance: 'support',
      summary: `贊成擴軍！疆域日廣、外患猶存，擴編 4 名精兵可補強要塞與聚落城防。`,
      numbersText: `現役守備軍 ${curArmy} → ${afterArmy} 人 · 預估全島防禦 +${estDefGain} 點`,
    });

    const farmerLossRatio = mem.costFarmers / Math.max(1, farmersCount);
    const projectedFarmDrop = Math.max(14, Math.round(farmingReport.farmlandGrain * Math.min(0.45, farmerLossRatio)));
    const newMilitaryRation = demandReport.militaryRationDemand + 12;
    const newTotalDemand = demandReport.totalDemand + 12;
    const newDailyGrain = Math.max(0, farmingReport.totalDailyGrain - projectedFarmDrop);
    const dailyBalance = newDailyGrain - newTotalDemand;
    const foodRunwayDays = dailyBalance < 0 ? Math.floor(treasury.food / Math.abs(dailyBalance)) : 999;
    const agriOpposes = farmersCount <= 12 || dailyBalance < -20 || treasury.food < newTotalDemand * 4;

    opinions.push({
      department: 'agriculture',
      departmentName: '🌾 戶部·司農司（農業）',
      officialName: dirLabel('agriculture', '司農司主事'),
      stance: agriOpposes ? 'oppose' : 'caution',
      summary: agriOpposes
        ? `反對急遽擴軍！現有農夫僅 ${farmersCount} 名，抽走 ${mem.costFarmers} 人將重創農產且軍糧大增。`
        : `謹慎提醒：抽調 ${mem.costFarmers} 名農夫會拉低田產，所幸目前糧倉尚足支應軍民食用。`,
      numbersText: `農夫 ${farmersCount} → ${Math.max(1, farmersCount - mem.costFarmers)} 人 · 日產糧 -${projectedFarmDrop}（餘 ${newDailyGrain}/日）· 軍糧增至 ${newMilitaryRation}/日（總耗 ${newTotalDemand}，儲糧可供 ${foodRunwayDays >= 999 ? '充裕' : `${foodRunwayDays} 天`}）`,
    });

    const goldAfter = treasury.gold - mem.costGold;
    const revSupport = treasury.gold >= mem.costGold && availableGold >= mem.costGold;
    opinions.push({
      department: 'revenue',
      departmentName: '💰 戶部（國庫財政）',
      officialName: dirLabel('revenue', '戶部尚書'),
      stance: revSupport ? 'support' : treasury.gold >= mem.costGold ? 'caution' : 'oppose',
      summary: revSupport
        ? `國庫足堪負擔！撥付 ${mem.costGold} 金與 ${mem.costFood} 糧後，仍足夠發放官員日常薪金。`
        : treasury.gold >= mem.costGold
          ? `勉強可支應，但撥款後可動用金將跌破日薪準備金，需防欠薪。`
          : `反對撥款！國庫金礦不足 ${mem.costGold} 金，強行擴軍將立即引發官員欠薪。`,
      numbersText: `國庫 ${treasury.gold} 金 → 撥付後 ${goldAfter} 金 · 日收支 ${taxEst.goldTax} 入 / ${salaryEst.totalGold} 出（淨 ${dailyNetGold >= 0 ? '+' : ''}${dailyNetGold} 金/日）`,
    });

    const ironSharePct = Math.round((mem.costIron / Math.max(1, treasury.iron)) * 100);
    const worksEnough = treasury.iron >= mem.costIron * 2;
    opinions.push({
      department: 'works',
      departmentName: '🏛️ 工部（軍械裝備）',
      officialName: dirLabel('works', '工部將作監'),
      stance: worksEnough ? 'support' : treasury.iron >= mem.costIron ? 'caution' : 'oppose',
      summary: worksEnough
        ? `裝備供應跟得上！工坊鐵礦庫存充沛，可立即趕製 4 套鐵甲長矛。`
        : treasury.iron >= mem.costIron
          ? `鐵礦勉強足夠打造本次軍備，但後續維修與造城將受擠壓。`
          : `反對出兵裝備案！鐵礦存量不足 ${mem.costIron}，無法鑄造兵甲。`,
      numbersText: `需鐵礦 ${mem.costIron} / 庫存 ${treasury.iron}（佔比 ${ironSharePct}%）· 現有領地道路 Lv.${feudal.roads.level}`,
    });
  } else {
    // Multi-department debate for any other memorial kind
    opinions.push({
      department: mem.proposerDepartment,
      departmentName: '📜 主請部門',
      officialName: mem.proposerName,
      stance: 'support',
      summary: mem.reason,
      numbersText: `需金 ${mem.costGold} · 木 ${mem.costWood} · 鐵 ${mem.costIron} · 糧 ${mem.costFood}`,
    });
    opinions.push({
      department: 'revenue',
      departmentName: '💰 戶部',
      officialName: dirLabel('revenue', '戶部度支官'),
      stance: affordable && availableGold >= mem.costGold ? 'support' : affordable ? 'caution' : 'oppose',
      summary: affordable ? `國庫財力可承擔本次支出（現存 ${treasury.gold} 金、${treasury.food} 糧）。` : `國庫某項資源不足，無法執行本次撥款。`,
      numbersText: `可動用金 ${availableGold} 金 · 日淨收支 ${dailyNetGold >= 0 ? '+' : ''}${dailyNetGold} 金`,
    });
    opinions.push({
      department: 'agriculture',
      departmentName: '🌾 戶部·司農司',
      officialName: dirLabel('agriculture', '司農司主事'),
      stance: treasury.food >= demandReport.totalDemand * 2 ? 'support' : 'caution',
      summary: `目前總人口 ${totalPop.toLocaleString()} 人，每日總需糧 ${demandReport.totalDemand}（含軍糧 ${demandReport.militaryRationDemand}），日產糧 ${farmingReport.totalDailyGrain}。`,
      numbersText: `農田產糧 ${farmingReport.farmlandGrain} · 畜牧產糧 ${farmingReport.pigGrain + farmingReport.chickenGrain + farmingReport.cattleGrain}`,
    });
  }

  mem.opinions = opinions;
  if (mem.status === 'pending') mem.status = 'debated';
  return mem;
}

export function resolveMemorialDecision(
  island: IslandState,
  feudal: FeudalState,
  market: TalentMarketState,
  memorialId: string,
  decision: 'approve' | 'reject'
): { ok: boolean; error?: string; summary: string } {
  const gov = feudal.government;
  if (!gov || !Array.isArray(gov.memorials)) {
    return { ok: false, error: '尚無朝廷奏摺', summary: '' };
  }
  const mem = gov.memorials.find((m) => m.id === memorialId);
  if (!mem) return { ok: false, error: '找不到該份奏摺', summary: '' };
  if (mem.status === 'approved' || mem.status === 'rejected') {
    return { ok: false, error: '此奏摺已完成御批', summary: '' };
  }

  if (decision === 'reject') {
    mem.status = 'rejected';
    mem.resolutionNote = `第 ${island.day} 天御批：駁回「${mem.title}」，維持現行編制與庫藏。`;
    const propId = market.directors[mem.proposerDepartment];
    const propTal = propId ? market.hired.find((h) => h.id === propId) : undefined;
    if (propTal) propTal.loyalty = Math.max(0, (propTal.loyalty ?? 78) - 4);
    const agriId = market.directors.agriculture;
    const agriTal = agriId ? market.hired.find((h) => h.id === agriId) : undefined;
    if (agriTal && mem.kind === 'expand_army') agriTal.loyalty = Math.min(100, (agriTal.loyalty ?? 78) + 2);
    gov.chancellorReports = [`D${island.day} 奏摺批覆：駁回「${mem.title}」`, ...(gov.chancellorReports ?? [])].slice(0, 8);
    return { ok: true, summary: `已駁回奏摺「${mem.title}」（國庫與編制未變）` };
  }

  // Approve: validate treasury costs
  const treasury = island.civilization.treasury;
  if (
    treasury.gold < mem.costGold ||
    treasury.food < mem.costFood ||
    treasury.wood < mem.costWood ||
    treasury.iron < mem.costIron
  ) {
    return {
      ok: false,
      error: `國庫物資不足以批准此奏（需 金${mem.costGold} 木${mem.costWood} 鐵${mem.costIron} 糧${mem.costFood}）`,
      summary: '',
    };
  }

  const farmersGroup = feudal.population.find((g) => g.id === 'farmers');
  if (mem.costFarmers > 0 && (!farmersGroup || farmersGroup.count - mem.costFarmers < 2)) {
    return { ok: false, error: `農民不足（需至少保留 2 名農夫，無法再抽調 ${mem.costFarmers} 人）`, summary: '' };
  }

  treasury.gold -= mem.costGold;
  treasury.food -= mem.costFood;
  treasury.wood -= mem.costWood;
  treasury.iron -= mem.costIron;

  if (mem.kind === 'expand_army') {
    if (farmersGroup) farmersGroup.count -= mem.costFarmers;
    const guardsGroup = feudal.population.find((g) => g.id === 'guards');
    if (guardsGroup) guardsGroup.count += mem.costFarmers;
    ensureExtendedFeudalSystems(island, feudal);
    feudal.militaryUnits!.guard += mem.costFarmers;
    feudal.order.armyCount = getTotalMilitaryUnitCount(feudal.militaryUnits);
    feudal.order.conscriptedFromFarms = (feudal.order.conscriptedFromFarms ?? 0) + mem.costFarmers;
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'expense',
      category: 'military',
      gold: mem.costGold,
      food: mem.costFood,
      note: `御批擴軍奏摺：抽調 ${mem.costFarmers} 農夫入伍，現役 ${feudal.order.armyCount} 人`,
    });
    const warId = market.directors.war;
    const warTal = warId ? market.hired.find((h) => h.id === warId) : undefined;
    if (warTal) warTal.loyalty = Math.min(100, (warTal.loyalty ?? 78) + 5);
  } else if (mem.kind === 'open_ranch') {
    const farming = feudal.farming ?? createInitialFarmingState(island.day);
    farming.farmlandCount += 1;
    farming.pigFarmCount += 1;
    feudal.farming = farming;
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'expense',
      category: 'farming',
      gold: mem.costGold,
      food: mem.costFood,
      note: '御批農牧奏摺：增建農田 1 處、養豬場 1 座',
    });
  } else if (mem.kind === 'build_fortress') {
    const tier = FORTRESS_TIERS[0];
    const idx = (feudal.fortresses ?? []).length + 1;
    const fort: FeudalFortress = {
      id: `fort-d${island.day}-${idx}`,
      name: `鎮邊哨堡 ${idx} 號`,
      cityId: null,
      x: 4120 + (idx % 3) * 180,
      y: 2620 + Math.floor(idx / 3) * 160,
      level: 1,
      garrison: Math.min(4, Math.max(1, Math.floor(feudal.order.armyCount / 2))),
      garrisonCap: tier.garrisonCap,
      defenseBonus: tier.defenseBonus,
      builtDay: island.day,
    };
    feudal.fortresses = [...(feudal.fortresses ?? []), fort];
    feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 5);
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'expense',
      category: 'military',
      gold: mem.costGold,
      food: mem.costFood,
      note: `御批興建要塞「${fort.name}」（防禦 +${fort.defenseBonus}）`,
    });
  } else if (mem.kind === 'relief_granary') {
    for (const g of feudal.population) {
      g.mood = Math.min(100, g.mood + 14);
      g.health = Math.min(100, g.health + 6);
    }
    gov.cultureScore += 8;
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'expense',
      category: 'rites',
      gold: mem.costGold,
      food: mem.costFood,
      note: '御批開倉賑濟百姓，全島民心 +14%',
    });
  } else if (mem.kind === 'tax_reform') {
    treasury.gold += 3;
    feudal.marketTradedCount += 1;
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'income',
      category: 'tax',
      gold: 3,
      food: 0,
      note: '御批整頓商稅奏摺，補徵商稅 +3 金',
    });
  }

  mem.status = 'approved';
  mem.resolutionNote = `第 ${island.day} 天御批：準奏施行！相關軍政農牧變動已即時生效。`;
  gov.chancellorReports = [`D${island.day} 奏摺批覆：準奏「${mem.title}」`, ...(gov.chancellorReports ?? [])].slice(0, 8);
  return { ok: true, summary: `✅ 已準奏執行「${mem.title}」！相關數值與戶部帳目已即時更新。` };
}

export function respondToRebellion(
  island: IslandState,
  feudal: FeudalState,
  choice: FeudalRebellionChoice
): { ok: boolean; error?: string; summary: string } {
  const reb = feudal.activeRebellion;
  if (!reb) {
    return { ok: false, error: '目前並無進行中的民變造反事件', summary: '' };
  }
  const treasury = island.civilization.treasury;

  if (choice === 'lower_tax') {
    feudal.taxRate = 'low';
    feudal.highTaxDays = 0;
    for (const g of feudal.population) {
      g.mood = Math.min(100, g.mood + 16);
    }
    for (const c of feudal.cities ?? []) {
      c.mood = Math.min(100, c.mood + 16);
    }
    feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 12);
    feudal.activeRebellion = null;
    feudal.riotActive = false;
    feudal.lastWarning = null;
    feudal.consequenceHistory = [`D${island.day} 應對造反：下詔降為低稅率 (5%) 安民，民心 +16%、治安 +12%`, ...(feudal.consequenceHistory ?? [])].slice(0, 12);
    return { ok: true, summary: '📜 已下詔降稅安撫百姓！稅率降至 5%，民心回升並平息造反。' };
  }

  if (choice === 'granary_relief') {
    if (treasury.food < 200 || treasury.gold < 2) {
      return { ok: false, error: '開倉賑濟需要國庫 200 糧食與 2 金礦', summary: '' };
    }
    treasury.food -= 200;
    treasury.gold -= 2;
    feudal.highTaxDays = 0;
    for (const g of feudal.population) {
      g.mood = Math.min(100, g.mood + 22);
      g.health = Math.min(100, g.health + 8);
    }
    for (const c of feudal.cities ?? []) {
      c.mood = Math.min(100, c.mood + 20);
    }
    feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 16);
    feudal.activeRebellion = null;
    feudal.riotActive = false;
    feudal.lastWarning = null;
    pushLedgerEntry(feudal, {
      day: island.day,
      type: 'expense',
      category: 'rebellion',
      gold: 2,
      food: 200,
      note: '開倉放糧賑災平亂（-200糧 -2金，民心 +22%）',
    });
    feudal.consequenceHistory = [`D${island.day} 應對造反：開倉放糧 200 賑濟，民心 +22%、治安 +16%`, ...(feudal.consequenceHistory ?? [])].slice(0, 12);
    return { ok: true, summary: '🌾 開倉賑濟成功！消耗 200 糧與 2 金，民心大幅回暖並平定動亂。' };
  }

  // military_suppress
  if (feudal.order.armyCount < 3) {
    return { ok: false, error: '兵力不足！派軍鎮壓至少需 3 名守備軍', summary: '' };
  }
  const armyLoss = feudal.order.armyCount >= 6 ? 2 : 1;
  feudal.order.armyCount = Math.max(1, feudal.order.armyCount - armyLoss);
  const guards = feudal.population.find((g) => g.id === 'guards');
  if (guards) guards.count = Math.max(1, guards.count - armyLoss);
  for (const g of feudal.population) {
    g.mood = Math.max(0, g.mood - 10);
  }
  feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 24);
  feudal.order.crimeRate = Math.max(0, feudal.order.crimeRate - 10);
  feudal.activeRebellion = null;
  feudal.riotActive = false;
  feudal.lastWarning = null;
  pushLedgerEntry(feudal, {
    day: island.day,
    type: 'expense',
    category: 'rebellion',
    gold: 0,
    food: 0,
    note: `派軍武力鎮壓叛亂（陣亡軍士 ${armyLoss} 名，治安 +24%，民心 -10%）`,
  });
  feudal.consequenceHistory = [`D${island.day} 應對造反：派軍鎮壓（折損守軍 ${armyLoss} 人、民心 -10%、治安 +24%）`, ...(feudal.consequenceHistory ?? [])].slice(0, 12);
  return { ok: true, summary: `⚔️ 已派軍強行鎮壓造反！治安回升 +24%，但陣亡 ${armyLoss} 名守備軍且民心下降 10%。` };
}

export function getFeudalGuideSteps(island: IslandState): Array<{
  id: string;
  title: string;
  detail: string;
  done: boolean;
}> {
  const f = ensureFeudalState(island);
  const market = island.civilization.talentMarket;
  const hasMarketTrade = f.marketTradedCount > 0;
  const hasUpgradedHousing = f.housing.commonerLevel >= 2 || f.housing.commonerCount >= 3 || f.housing.officialCount >= 2;
  const hasRoad = f.roads.level >= 1;
  const hasDirector = Object.keys(market?.directors ?? {}).length >= 1;
  const hasTaxRecord = f.ledger.some((l) => l.category === 'tax');
  const hasOrderOrHeir = Boolean(f.heirId) || f.order.wallLevel >= 1 || f.order.prisonLevel >= 1;

  return [
    { id: 'market', title: '市場買賣浮動貿易', detail: '到「封建政務 → 市場」賣出盈餘木石換金礦', done: hasMarketTrade },
    { id: 'housing', title: '興建或升級房屋', detail: '到「房屋 / 路」或工部擴建平民房屋與官舍提升滿意', done: hasUpgradedHousing },
    { id: 'road', title: '修築領地道路', detail: '將荒地泥徑升為泥路／石路／大道（加快移動、貿易與收稅）', done: hasRoad },
    { id: 'talent', title: '招募朝廷與部門主管', detail: '在「人才市場」延攬宰相與六部主管並查看忠誠考績', done: hasDirector },
    { id: 'treasury', title: '戶部收稅與發薪', detail: '在「戶部」調整稅率並執行每日稅薪結算', done: hasTaxRecord },
    { id: 'order', title: '秩序防衛與指定繼承人', detail: '升級城牆／監獄，或在吏部／人才管理指定繼承人', done: hasOrderOrHeir },
  ];
}
