export type Gender = 'male' | 'female';
export type PlayerRole = 'adult' | 'baby';
export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type SkillId = 'foraging' | 'mining' | 'crafting' | 'cooking';
export type SeasonId = 'breeze' | 'monsoon' | 'sunblaze' | 'frost';

export type EraId = 'primitive' | 'neolithic' | 'bronze' | 'feudal' | 'industrial' | 'modern';
export type ProfessionId = 'none' | 'farmer' | 'soldier' | 'craftsman' | 'scholar' | 'sailor';
export type ShipTier = 0 | 1 | 2 | 3;

export interface EnvironmentState {
  season: SeasonId;
  seasonProgress: number; // 0..1 progress within current season
  cycleCount: number;
}

export interface SkillProgress {
  level: number; // 1..5
  xp: number;
}

export type PlayerSkills = Record<SkillId, SkillProgress>;

export interface Inventory {
  wood: number;
  twigs: number;
  grass: number;
  stone: number;
  flint: number;
  iron: number;
  coal: number;
  gold: number;
  flowers: number;
  food: number;
  cookedFood: number;
  salve: number;
  water: number;
}

export interface CivilizationTreasury {
  wood: number;
  stone: number;
  iron: number;
  coal: number;
  gold: number;
  food: number;
  water: number;
}

export interface HistoryLogEntry {
  day: number;
  wins: number;
  battles: number;
  winRate: number; // 0..100
  territoryDays: number;
  treasury: number;
  consumption: number;
  slaves: number;
  population?: number;
  totalOutput?: number;
  foodProduction?: number;
  foodConsumption?: number;
  foodReserve?: number;
}

export type SlaveWorkflowId = 'gathering' | 'repair' | 'storage';
export type SlaveFocusResource = 'all' | 'food' | 'wood' | 'stone' | 'water' | 'iron';
export type SlaveLogStatus = 'harvest' | 'repair' | 'dispatch' | 'stall';

export interface SlaveLogGains {
  wood?: number;
  stone?: number;
  food?: number;
  water?: number;
  iron?: number;
  repair?: number;
  campfireFuel?: number;
  eraProgress?: number;
  knowledgePoints?: number;
}

export interface SlaveLogEntry {
  id: string;
  timestamp: number;
  day: number;
  workflow: SlaveWorkflowId;
  focusResource: SlaveFocusResource;
  slavesActive: number;
  status: SlaveLogStatus;
  actionText: string;
  gains: SlaveLogGains;
  stallReason?: string;
}

export interface CivilizationState {
  era: EraId;
  eraProgress: number; // accumulated historical labor/research points toward next era
  treasury: CivilizationTreasury;
  shipsBuilt: number;
  warsWon: number;
  battlesTotal: number;
  territoryDays: number;
  totalConsumption: number;
  overlordIslandId: string | null;
  overlordIslandName: string | null;
  lordId: string | null;
  lordName: string | null;
  historyLogs: HistoryLogEntry[];
  slaves: number;
  activeSlaveTask: SlaveWorkflowId;
  knowledgePoints: number;
  slaveTasksCompleted: number;
  seniorOverseers: number;
  aiFocusResource?: SlaveFocusResource;
  officerId: string | null;
  officerName: string | null;
  aiAdvisorNote: string;
  aiAdvisorRecommendedTask?: SlaveWorkflowId;
  aiAdvisorRecommendedCraft?: CraftAction | null;
  aiAdvisorUpdatedAt?: number;
  slaveLogs?: SlaveLogEntry[];
  slaveLifetimeTotals?: {
    wood: number;
    stone: number;
    food: number;
    water: number;
    iron: number;
    gold: number;
  };
  talentMarket?: TalentMarketState;
  feudal?: FeudalState;
}

export type MinistryId = 'personnel' | 'revenue' | 'rites' | 'war' | 'justice' | 'works';

export type CourtPolicyId =
  | 'farm_water'
  | 'tax_trade'
  | 'rites_edu'
  | 'martial_wall'
  | 'strict_audit'
  | 'great_works';

export type TalentDepartmentId =
  | 'chancellor'
  | MinistryId
  | 'agriculture'
  | 'mining'
  | 'building'
  | 'cooking'
  | 'military'
  | 'trade'
  | 'fishery'
  | 'science'
  | 'naval';

export type TalentRarity = 'common' | 'rare' | 'epic';
export type TalentRank = 'intern' | 'clerk' | 'deputy' | 'minister';

export interface TalentCandidate {
  id: string;
  name: string;
  avatar: string;
  title: string;
  department: TalentDepartmentId;
  rarity: TalentRarity;
  stars: 1 | 2 | 3 | 4 | 5;
  stats: Partial<Record<TalentDepartmentId, number>> & Record<string, number>;
  bonusPct: number;
  autoSkillLabel: string;
  hireCostGold: number;
  hireCostFood: number;
  hireCostWood: number;
  dailySalaryGold: number;
  dailySalaryFood: number;
  hiredAt?: number;
  assignedDepartment?: TalentDepartmentId | null;
  unpaidDays?: number;
  // Feudal governance fields
  age?: number;
  health?: number;
  sick?: boolean;
  loyalty?: number;
  rank?: TalentRank;
  reviewScore?: number;
  lastReviewDay?: number;
  lastTransferDay?: number;
  successorId?: string | null;
  // AI Minister evolution, psychology & hidden alignment fields
  ambition?: number; // 0..100
  personality?: 'upright' | 'cautious' | 'ambitious' | 'greedy' | 'cunning' | 'heroic';
  trueAlignment?: 'loyal' | 'opportunist' | 'corrupt' | 'rebellious';
  trust?: number; // 0..100 monarch's trust in this minister
  privatePower?: number; // 0..100 factions / private troops / influence
  suspicionLevel?: number; // 0..100 accumulated evidence/rumors
  rumorSigns?: string[]; // observable warning signs (結黨/囤糧/養私兵/散播謠言)
  arrested?: boolean;
  dialogueLogs?: MinisterDialogueLog[];
}

export type MinisterDialogueSuggestionKind =
  | 'low_tax_stone_grain'
  | 'cut_tax'
  | 'stock_stone'
  | 'stabilize_grain'
  | 'raise_tax'
  | 'grant_power';

export interface MinisterDialogueSuggestion {
  id: string;
  kind: MinisterDialogueSuggestionKind;
  title: string;
  effectSummary: string;
  timingLabel: string;
  costGold?: number;
}

export interface MinisterDialogueLog {
  id?: string;
  day: number;
  playerPrompt: string;
  reply: string;
  moodDelta: number;
  intent: string;
  suggestion?: MinisterDialogueSuggestion;
  approved?: boolean;
  approvedDay?: number;
  executedBy?: string;
  executionNote?: string;
  effectTiming?: string;
}

export interface TalentMarketState {
  lastRefreshDay: number;
  refreshCount: number;
  candidates: TalentCandidate[];
  hired: TalentCandidate[];
  directors: Partial<Record<TalentDepartmentId, string>>;
  lastPayrollDay: number;
  lastPayrollWarning: string | null;
  lastAutoLog: string | null;
}

export type MarketItemKey = 'wood' | 'stone' | 'iron' | 'coal' | 'food' | 'water';

export interface MarketItemState {
  key: MarketItemKey;
  basePrice: number;
  price: number;
  prevPrice: number;
  demandBias: number; // positive = buyers push price up; negative = sellers push price down
  lastVolume: number;
}

export type TaxRateId = 'low' | 'medium' | 'high';
export type LawLevelId = 'lenient' | 'standard' | 'strict';
export type OutpostDiplomacy = 'neutral' | 'allied' | 'war';

export interface FeudalLedgerEntry {
  id: string;
  day: number;
  type: 'income' | 'expense';
  category:
    | 'tax'
    | 'market'
    | 'salary'
    | 'build'
    | 'talent'
    | 'corruption'
    | 'transfer'
    | 'military'
    | 'treat'
    | 'rites'
    | 'rebellion'
    | 'farming';
  gold: number;
  food: number;
  note: string;
}

export interface FeudalPopulationGroup {
  id: 'farmers' | 'artisans' | 'guards';
  name: string;
  count: number;
  mood: number; // 0..100
  health: number; // 0..100
  foodStatus: 'ample' | 'tight' | 'short';
  waterStatus: 'ample' | 'tight' | 'short';
  housingStatus: 'ample' | 'crowded' | 'homeless';
}

export interface FeudalHousingState {
  commonerLevel: number; // 0..3 (無屋->茅屋->木屋->瓦房)
  commonerCount: number;
  officialLevel: number; // 0..3 (無邸->官舍->雅宅->官邸)
  officialCount: number;
}

export interface FeudalRoadState {
  level: number; // 0=無路, 1=泥路, 2=石路, 3=大道
  segments: number;
}

export interface FeudalOrderState {
  lawLevel: LawLevelId;
  publicOrder: number; // 0..100
  crimeRate: number; // 0..100
  prisonLevel: number; // 0..3
  wallLevel: number; // 0..3
  armyCount: number;
  conscriptedFromFarms?: number;
}

export type MemorialKind =
  | 'expand_army'
  | 'build_fortress'
  | 'open_ranch'
  | 'relief_granary'
  | 'tax_reform';

export type MemorialStatus = 'pending' | 'debated' | 'approved' | 'rejected';
export type MemorialOpinionStance = 'support' | 'caution' | 'oppose';

export interface MemorialOpinion {
  department: TalentDepartmentId;
  departmentName: string;
  officialName: string;
  stance: MemorialOpinionStance;
  summary: string;
  numbersText: string;
}

export interface FeudalMemorial {
  id: string;
  day: number;
  kind: MemorialKind;
  title: string;
  proposerName: string;
  proposerDepartment: TalentDepartmentId;
  reason: string;
  costGold: number;
  costFood: number;
  costWood: number;
  costIron: number;
  costFarmers: number;
  expectedEffects: string[];
  status: MemorialStatus;
  consultedTreasury?: {
    consultedDay?: number;
    availableGold: number;
    dailyTaxGold: number;
    dailySalaryGold: number;
    dailyNetGold: number;
    affordable: boolean;
    note: string;
  };
  opinions: MemorialOpinion[];
  resolutionNote?: string;
}

export type FeudalRebellionChoice = 'lower_tax' | 'granary_relief' | 'military_suppress';

export interface FeudalRebellionEvent {
  id: string;
  triggeredDay: number;
  reason: string;
  lostFood: number;
  defensePenaltyPct: number;
  rebelStrength: number;
}

export interface FeudalConsequenceReport {
  day: number;
  dailyGrainProduced: number;
  dailyGrainDemand: number;
  militaryRationDemand: number;
  starvedCount: number;
  sickCount: number;
  fledCount: number;
  avgMood: number;
  taxMoodDelta: number;
  foodMoodDelta: number;
  housingMoodDelta: number;
  ritesMoodDelta: number;
  highTaxDays: number;
  summary: string;
}

export interface FeudalCity {
  id: string;
  templateId: string;
  name: string;
  regionLabel: string;
  x: number;
  y: number;
  level: number; // 1..3
  population: number;
  commonerHouseLevel: number; // 1..4
  commonerHouseCount: number;
  fortressLevel: number; // 0..3
  defenseBonus: number;
  dailyTaxGold: number;
  dailyFoodOutput: number;
  mood: number;
  foundedDay: number;
  governorTalentId?: string | null;
  militaryGeneralTalentId?: string | null;
  governorLastAction?: string | null;
}

export interface FeudalFortress {
  id: string;
  name: string;
  cityId: string | null;
  x: number;
  y: number;
  level: number; // 1..3
  garrison: number;
  garrisonCap: number;
  defenseBonus: number;
  builtDay: number;
}

export interface FeudalFarmingState {
  farmlandCount: number;
  farmlandLevel: number; // 1..3
  pigFarmCount: number;
  chickenFarmCount: number;
  cattleRanchCount: number;
  lastFeedDay: number;
}

export interface ThreeProvincesState {
  zhongshuDraft: CourtPolicyId;
  menxiaStatus: 'approved' | 'advised';
  menxiaNote: string;
  shangshuExecPct: number;
  lastPolicyDay: number;
}

export interface FeudalGovernmentState {
  provinces: ThreeProvincesState;
  cultureScore: number;
  educationLevel: number;
  festivalDay: number;
  ceremonyDay: number;
  waterworksLevel: number; // 0..3 工部農田水利
  armyDrillDay: number;
  armyDrillBonus: number;
  interrogationsDone: number;
  corruptionRecoveredGold: number;
  lastReviewDay: number;
  chancellorReports: string[];
  ministryLogs: Partial<Record<MinistryId, string>>;
  memorials?: FeudalMemorial[];
}

// D. Distinct Military Units (1 soldier unit = 500 soldiers)
export type MilitaryUnitId = 'infantry' | 'archer' | 'cavalry' | 'naval' | 'siege' | 'guard';
export type MilitaryUnitCounts = Record<MilitaryUnitId, number>;

// E. Productivity-Focused Tech Tree
export type TechId =
  | 'agri_tech'
  | 'mining_tech'
  | 'build_tech'
  | 'cooking_tech'
  | 'transport_tech'
  | 'admin_tech'
  | 'military_tech';
export type TechLevels = Record<TechId, number>;

// F. Terrain Topography & Buildable Canals
export type TopographyKind = 'ocean' | 'coast' | 'plain' | 'hill' | 'mountain' | 'river' | 'canal';

export interface FeudalCanal {
  id: string;
  name: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  builtDay: number;
  farmBonusPct: number;
  tradeBonusPct: number;
  speedBonusPct: number;
}

// G. Department Requests & Open Custom Departments
export type DepartmentRequestEffect =
  | 'upgrade_road'
  | 'build_housing'
  | 'build_canal'
  | 'expand_farmland'
  | 'recruit_unit'
  | 'build_fortress'
  | 'relief_granary'
  | 'expand_charter';

export interface DepartmentRequest {
  id: string;
  deptId: string;
  deptName: string;
  proposerName: string;
  title: string;
  description: string;
  costGold: number;
  costWood: number;
  costStone: number;
  costIron: number;
  costFood: number;
  rewardSummary: string;
  effectKind: DepartmentRequestEffect;
  status: 'pending' | 'fulfilled' | 'deferred';
  createdDay: number;
  resolvedNote?: string;
}

export type CustomDepartmentDuty =
  | 'farming'
  | 'mining'
  | 'commerce'
  | 'engineering'
  | 'defense'
  | 'settlement';

export interface CustomDepartment {
  id: string;
  name: string;
  directorTalentId: string | null;
  directorName: string | null;
  staffCount: number;
  dailySalaryGold: number;
  dailySalaryFood: number;
  dutyKind: CustomDepartmentDuty;
  bonusPct: number;
  createdDay: number;
  lastSummary?: string;
}

// H. Regency & Authority Delegation
export type RegencyAuthorityHolder = 'monarch' | 'regent';

export interface RegencyLogEntry {
  id: string;
  day: number;
  regentName: string;
  actionTitle: string;
  decision: 'approved' | 'rejected' | 'embezzled' | 'blunder';
  summary: string;
  goldDelta: number;
  foodDelta: number;
  moodDelta: number;
  armyDelta: number;
}

export interface RegencyState {
  authorityHolder: RegencyAuthorityHolder;
  regentTalentId: string | null;
  regentName: string | null;
  regentLoyalty: number;
  regentAbility: number;
  delegatedDay: number | null;
  returnedDay: number | null;
  inPersonalExpedition: boolean;
  expeditionTargetId: string | null;
  expeditionTargetName: string | null;
  logs: RegencyLogEntry[];
}

// I. Autonomous Generals & Conversational Orders
export type GeneralTacticId =
  | 'hold_fortress'
  | 'assault_target'
  | 'retreat_if_outnumbered'
  | 'protect_supply'
  | 'full_autonomy';

export type GeneralPersonalityId = 'steadfast' | 'bold' | 'cautious' | 'ambitious';

export interface GeneralCampaign {
  id: string;
  day: number;
  generalTalentId: string;
  generalName: string;
  loyalty: number;
  abilityScore: number;
  personality: GeneralPersonalityId;
  targetId: string;
  targetName: string;
  commandText: string;
  parsedTactic: GeneralTacticId;
  unitsCommitted: Partial<MilitaryUnitCounts>;
  totalCommittedPower: number;
  enemyStrength: number;
  decisions: string[];
  outcome: 'decisive_victory' | 'victory' | 'tactical_retreat' | 'defeat';
  outcomeSummary: string;
  lootGold: number;
  lootIron: number;
  lootCoal: number;
  lootWood: number;
  casualtiesUnits: number;
}

// J. Scaled Population (1 official = 1, 1 commoner = 1,000, 1 soldier = 500) & Concise Dept Summaries
export interface DepartmentDailySummary {
  deptId: string;
  deptName: string;
  directorName: string;
  summary: string;
  exceptionCount: number;
  day: number;
}

export interface PopulationScaleSummary {
  officialCount: number; // 1:1
  commonerUnits: number; // 1:1,000
  realCommoners: number;
  soldierUnits: number; // 1:500
  realSoldiers: number;
  realTotalPopulation: number;
  realHousingCapacity: number;
  targetPopulation: number; // 1,000,000 milestone
}

export interface FeudalState {
  market: Record<MarketItemKey, MarketItemState>;
  housing: FeudalHousingState;
  roads: FeudalRoadState;
  taxRate: TaxRateId;
  population: FeudalPopulationGroup[];
  ledger: FeudalLedgerEntry[];
  order: FeudalOrderState;
  government?: FeudalGovernmentState;
  heirId: string | null;
  heirName: string | null;
  lastSettlementDay: number;
  lastWarning: string | null;
  marketTradedCount: number;
  riotActive: boolean;
  embezzledTotalGold: number;
  highTaxDays?: number;
  activeRebellion?: FeudalRebellionEvent | null;
  consequenceHistory?: string[];
  lastPopulationReport?: FeudalConsequenceReport | null;
  cities?: FeudalCity[];
  fortresses?: FeudalFortress[];
  farming?: FeudalFarmingState;
  // Systems D-J extensions (all preserved in main save)
  militaryUnits?: MilitaryUnitCounts;
  unitTrainingLevel?: number;
  techLevels?: TechLevels;
  canals?: FeudalCanal[];
  deptRequests?: DepartmentRequest[];
  customDepartments?: CustomDepartment[];
  regency?: RegencyState;
  generalCampaigns?: GeneralCampaign[];
  deptDailySummaries?: DepartmentDailySummary[];
  urbanCharterLevel?: number;
  urbanSettlerUnits?: number;
  // Deep Governance & Rebalance Extensions
  harvest?: HarvestEventState;
  plague?: PlagueEventState;
  bandits?: BanditState;
  caravans?: TradeCaravan[];
  priceOffice?: PriceOfficeState;
  cabinet?: CabinetState;
  spyAgency?: SpyAgencyState;
  accusations?: MinisterAccusation[];
  ministerRebellions?: MinisterRebellionEvent[];
  embezzledFoodTotal?: number;
  slaveryAbolished?: boolean;
  emancipatedSlavesCount?: number;
  emancipatedDay?: number;
  lastTaxCollection?: TaxCollectionRecord;
  innerCourt?: InnerCourtState;
  dailySlaveDigest?: {
    day: number;
    cycles: number;
    wood: number;
    stone: number;
    food: number;
    water: number;
    iron: number;
    gold: number;
  };
}

export interface TaxCollectionRecord {
  day: number;
  taxRate: TaxRateId;
  rateLabel: string;
  households: number;
  taxpayersRaw: number;
  taxpayersReal: number;
  perHouseholdGold: number;
  perHouseholdFood: number;
  perUnitGold: number;
  perUnitFood: number;
  goldCollected: number;
  foodCollected: number;
  moodDelta: number;
  avgMoodBefore: number;
  avgMoodAfter: number;
  treasuryGoldAfter: number;
  treasuryFoodAfter: number;
}

export interface InnerCourtIncomeLine {
  id: 'imperial_estates' | 'tributes' | 'workshops' | 'monopolies';
  label: string;
  dailyGold: number;
  dailyFood: number;
  note: string;
}

export interface InnerCourtExpenseLine {
  id: 'maids' | 'eunuchs' | 'artisans' | 'royal_guards' | 'palace_upkeep';
  label: string;
  headcount: number;
  unitDailyGold: number;
  unitDailyFood: number;
  dailyGold: number;
  dailyFood: number;
}

export interface InnerCourtLedgerEntry {
  id: string;
  day: number;
  type: 'income' | 'expense';
  category: 'opening' | 'revenue' | 'palace_payroll' | 'arrears' | 'transfer' | 'staff';
  gold: number;
  food: number;
  note: string;
}

export interface InnerCourtState {
  gold: number;
  food: number;
  staff: {
    maids: number;
    eunuchs: number;
    artisans: number;
    royalGuards: number;
  };
  morale: number;
  loyalty: number;
  serviceQuality: number;
  arrearsDays: number;
  lastSettlementDay: number;
  lastComplaint: string | null;
  totalTransferredFromTreasury: number;
  totalDonatedToTreasury: number;
  lastDailySummary: {
    day: number;
    incomeGold: number;
    incomeFood: number;
    expenseGoldPaid: number;
    expenseFoodPaid: number;
    shortGold: number;
    shortFood: number;
    netGold: number;
    netFood: number;
    staffLeft: number;
  } | null;
  ledger: InnerCourtLedgerEntry[];
}

export type HarvestKind = 'bumper' | 'normal' | 'drought' | 'locust' | 'flood';
export interface HarvestEventState {
  kind: HarvestKind;
  label: string;
  yieldMult: number; // e.g. 1.28, 1.0, 0.58, 0.45, 0.52
  taxReliefRecommended: boolean;
  taxReliefActive: boolean;
  description: string;
  day: number;
}

export interface PlagueEventState {
  active: boolean;
  label: string;
  daysLeft: number;
  severity: number; // 1..3
  popLossTotal: number;
}

export interface BanditState {
  threatLevel: number; // 0..100
  banditCount: number; // roaming bandit squads outside walls
  raidedGoldTotal: number;
  raidedGoodsTotal: number;
  lastClearedDay: number;
  routeStatus: Record<string, 'safe' | 'risky' | 'blocked'>;
}

export interface TradeCaravan {
  id: string;
  fromName: string;
  toCityId: string;
  toName: string;
  goodsKey: MarketItemKey;
  amount: number;
  valueGold: number;
  progress: number; // 0..100
  status: 'traveling' | 'arrived' | 'raided';
  lastLog: string;
}

export interface PriceReportEntry {
  key: MarketItemKey;
  label: string;
  price: number;
  changePct: number;
  reason: string;
}

export interface PriceOfficeState {
  established: boolean;
  reserveFood: number;
  reserveStone: number;
  lastReportDay: number;
  lastReport: PriceReportEntry[];
  interventionNote: string;
  crackdownCount: number;
}

export type ChancellorDuty = 'civil' | 'military' | 'domestic' | 'diplomacy';

export interface CabinetBrief {
  day: number;
  authorName: string;
  quality: 'sharp' | 'balanced' | 'sloppy' | 'biased';
  summary: string;
  recommendedAction: string;
  totalGoldCost: number;
  totalFoodCost: number;
  memorialIds: string[];
  resolved: boolean;
}

export interface CabinetState {
  leftChancellorId: string | null;
  leftDuty: ChancellorDuty;
  rightChancellorId: string | null;
  rightDuty: ChancellorDuty;
  currentBrief: CabinetBrief | null;
  briefHistory: string[];
}

export interface SpyReport {
  id: string;
  day: number;
  targetTalentId: string;
  targetName: string;
  reportedFinding: 'loyal' | 'suspicious' | 'treason';
  actualTruth: 'loyal' | 'opportunist' | 'corrupt' | 'rebellious';
  wasAccurate: boolean;
  detail: string;
}

export interface SpyAgencyState {
  established: boolean;
  name: string;
  directorTalentId: string | null;
  agentCount: number;
  dailyFundingGold: number;
  abuseLevel: number; // 0..100 unchecked power risk
  reports: SpyReport[];
}

export interface MinisterAccusation {
  id: string;
  day: number;
  accuserId: string;
  accuserName: string;
  targetId: string;
  targetName: string;
  charge: string;
  isTrue: boolean; // hidden truth evaluated when investigated/resolved
  resolved: boolean;
  resultText?: string;
}

export interface MinisterRebellionEvent {
  id: string;
  day: number;
  leaderId: string;
  leaderName: string;
  cityName: string;
  rebelPower: number;
  loyalPower: number;
  reason: string;
  active: boolean;
  outcome?: string;
  // Real palace siege extensions (all optional for backward save compatibility)
  rebelArmyUnits?: number;
  generalAbility?: number;
  defectorIds?: string[];
  defectorNames?: string[];
  recommendedGenerals?: number;
  recommendedTroops?: number;
  recommendedGold?: number;
  recommendedFood?: number;
  signs?: string[];
  siegeStatus?: 'pending' | 'fighting' | 'crushed' | 'palace_fallen';
  resolutionNote?: string;
}

export interface OutpostIsland {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  y: number;
  rx: number;
  ry: number;
  guardStrength: number;
  diplomacy?: OutpostDiplomacy;
  ownerIslandId: string | null;
  ownerIslandName: string | null;
  tributeKind: 'iron' | 'coal' | 'gold' | 'wood';
  tributeAmount: number;
  claimedAt: number;
  loyalty: number; // 0..100
  taxRate: number; // 1.0 normal, 1.5 heavy tax
  isIndependent: boolean;
}

export interface Player {
  id: string;
  name: string;
  gender: Gender;
  role: PlayerRole;
  profession: ProfessionId;
  shipTier: ShipTier;
  isSailing: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  maxHp: number;
  hunger: number; // 0-100
  sanity: number; // 0-100
  thirst: number; // 0-100
  energy: number; // 0-100
  inventory: Inventory;
  skills: PlayerSkills;
  spouseId: string | null;
  spouseName: string | null;
  parents: [string, string] | null;
  growth: number; // 0-100 for baby -> adult
  hasAxe: boolean;
  hasPickaxe: boolean;
  hasSpear: boolean;
  hasGoldenGear: boolean;
  hasTorch: boolean;
  torchFuel: number; // seconds remaining
  hasGarland: boolean;
  inDarknessSeconds: number;
  lastAttackAt: number;
  alive: boolean;
  daysSurvived: number;
  lastActiveAt: number;
  chatBubble?: string;
  chatBubbleUntil?: number;
}

export type BiomeId =
  | 'meadow'
  | 'savanna'
  | 'forest'
  | 'rocky'
  | 'marsh'
  | 'desert'
  | 'snow'
  | 'beach'
  | 'ocean';

export type ResourceKind =
  | 'tree'
  | 'coconut'
  | 'sapling'
  | 'grass_tuft'
  | 'berry'
  | 'flower'
  | 'carrot'
  | 'cactus'
  | 'flint_deposit'
  | 'mushroom'
  | 'reeds'
  | 'spring'
  | 'rock'
  | 'iron_vein'
  | 'coal_vein'
  | 'ice_glacier'
  | 'gold_vein'
  | 'fish';

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  x: number;
  y: number;
  amount: number;
  maxAmount: number;
  respawnAt: number;
}

export type EnemyKind = 'spider' | 'crab' | 'hound' | 'tallbird' | 'beefalo' | 'tentacle' | 'shadow' | 'bandit';

export interface Enemy {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  lastHitAt: number;
  respawnAt: number;
}

export interface IslandStructures {
  campfireLit: boolean;
  campfireFuel: number; // seconds remaining
  campfireX: number;
  campfireY: number;
  firePitBuilt: boolean;
  shelterLevel: number; // 0-3
  shelterProgress: number; // 0-100 toward next level
  shelterX: number;
  shelterY: number;
  crockPotBuilt: boolean;
  scienceBuilt: boolean;
  lighthouseBuilt: boolean;
  shipyardLevel: number; // 0-3
  waterCollectorLevel: number;
  fishTrapLevel: number;
  slaveCampBuilt: boolean;
  slaveCampX: number;
  slaveCampY: number;
}

export interface BabyCradle {
  id: string;
  parentAId: string;
  parentAName: string;
  parentBId: string;
  parentBName: string;
  createdAt: number;
}

export interface MarriageProposal {
  id: string;
  fromId: string;
  fromName: string;
  fromGender: Gender;
  toId: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderGender: Gender;
  senderRole: PlayerRole;
  text: string;
  kind: 'chat' | 'system' | 'wedding' | 'birth' | 'coop' | 'danger' | 'skill' | 'environment' | 'history' | 'war' | 'ai';
  timestamp: number;
}

export interface IslandSummary {
  id: string;
  name: string;
  population: number;
  joinRole: PlayerRole;
  day: number;
  season: SeasonId;
  era: EraId;
  defensePower: number;
  shipsBuilt: number;
  overlordIslandId: string | null;
  overlordIslandName: string | null;
  shelterLevel: number;
  campfireLit: boolean;
  waitingCradles: number;
}

export interface IslandState {
  id: string;
  name: string;
  day: number;
  dayTime: number; // 0..1 (0..0.56 = Day, 0.56..0.76 = Dusk, 0.76..1.0 = Night)
  environment: EnvironmentState;
  civilization: CivilizationState;
  outposts: OutpostIsland[];
  players: Record<string, Player>;
  resources: ResourceNode[];
  enemies: Enemy[];
  structures: IslandStructures;
  proposals: MarriageProposal[];
  babyCradles: BabyCradle[];
  messages: ChatMessage[];
}

export type CraftAction =
  | 'axe'
  | 'pickaxe'
  | 'spear'
  | 'golden_gear'
  | 'torch'
  | 'campfire'
  | 'fire_pit'
  | 'crock_pot'
  | 'cook_meal'
  | 'feast_meal'
  | 'healing_salve'
  | 'science_machine'
  | 'lighthouse'
  | 'shipyard'
  | 'garland'
  | 'shelter'
  | 'water_collector'
  | 'fish_trap'
  | 'slave_camp';

export type ClientWsMessage =
  | { type: 'join'; islandId: string; name: string; gender: Gender; playerId?: string; savedIsland?: IslandState }
  | { type: 'move'; x: number; y: number; vx: number; vy: number; facing: number }
  | { type: 'gather'; nodeId: string }
  | { type: 'attack'; enemyId?: string }
  | { type: 'craft'; action: CraftAction; x?: number; y?: number }
  | { type: 'consume'; item: 'food' | 'cooked' | 'salve' | 'water' | 'rest' }
  | { type: 'chat'; text: string }
  | { type: 'cooperate_share'; targetId: string; item: keyof Inventory; amount: number }
  | { type: 'cooperate_build'; targetId?: string }
  | { type: 'care_baby'; babyId: string }
  | { type: 'propose_marriage'; targetId: string }
  | { type: 'respond_marriage'; proposalId: string; accept: boolean }
  | { type: 'prepare_baby' }
  | { type: 'contribute_era'; item: keyof CivilizationTreasury; amount: number }
  | { type: 'advance_era' }
  | { type: 'select_profession'; profession: Exclude<ProfessionId, 'none'> }
  | { type: 'build_ship'; tier: 1 | 2 | 3 }
  | { type: 'toggle_sailing' }
  | { type: 'claim_outpost'; outpostId: string }
  | { type: 'set_outpost_tax'; outpostId: string; taxRate: number }
  | { type: 'declare_independence'; outpostId: string }
  | { type: 'suppress_colony'; outpostId: string }
  | { type: 'colony_counter_attack'; outpostId: string }
  | { type: 'expedition_island'; targetIslandId: string }
  | { type: 'buy_slave' }
  | { type: 'upgrade_slave' }
  | { type: 'set_slave_workflow'; workflow: SlaveWorkflowId }
  | { type: 'appoint_officer'; playerId: string }
  | { type: 'request_ai_advice' }
  | { type: 'refresh_talent_market' }
  | { type: 'hire_talent'; talentId: string }
  | { type: 'appoint_director'; talentId: string; department: TalentDepartmentId }
  | { type: 'unassign_director'; department: TalentDepartmentId }
  | { type: 'fire_talent'; talentId: string }
  | { type: 'promote_talent'; talentId: string }
  | { type: 'demote_talent'; talentId: string }
  | { type: 'treat_talent'; talentId: string }
  | { type: 'set_heir'; talentId: string | null }
  | { type: 'market_trade'; item: MarketItemKey; side: 'buy' | 'sell'; amount: number }
  | { type: 'build_housing'; kind: 'commoner' | 'official'; action: 'build' | 'upgrade' }
  | { type: 'upgrade_road' }
  | { type: 'set_tax_rate'; taxRate: TaxRateId }
  | { type: 'collect_tax' }
  | { type: 'run_daily_settlement' }
  | { type: 'set_law_level'; lawLevel: LawLevelId }
  | { type: 'upgrade_prison' }
  | { type: 'upgrade_wall' }
  | { type: 'recruit_army'; amount: number }
  | { type: 'set_outpost_diplomacy'; outpostId: string; diplomacy: OutpostDiplomacy }
  | { type: 'set_court_policy'; policyId: CourtPolicyId }
  | { type: 'menxia_review'; approve: boolean }
  | { type: 'conduct_personnel_review' }
  | { type: 'hold_rites_action'; action: 'ceremony' | 'education' | 'festival' }
  | { type: 'drill_army' }
  | { type: 'conduct_interrogation' }
  | { type: 'upgrade_waterworks' }
  | { type: 'refresh_chancellor_report' }
  | { type: 'transfer_talent'; talentId: string; department: TalentDepartmentId }
  | { type: 'consult_memorial'; memorialId: string }
  | { type: 'resolve_memorial'; memorialId: string; decision: 'approve' | 'reject' }
  | { type: 'draft_memorial'; kind?: MemorialKind }
  | { type: 'respond_rebellion'; choice: FeudalRebellionChoice }
  | { type: 'found_city'; templateId: string }
  | { type: 'upgrade_city'; cityId: string; action: 'upgrade_city' | 'build_house' | 'upgrade_house' }
  | { type: 'build_fortress'; cityId?: string; x?: number; y?: number }
  | { type: 'upgrade_fortress'; fortressId: string; action: 'upgrade' | 'reinforce' }
  | { type: 'manage_farming'; kind: 'farmland' | 'pig_farm' | 'chicken_farm' | 'cattle_ranch'; action: 'build' | 'upgrade' | 'tend' }
  | { type: 'travel_to_site'; x: number; y: number; label?: string }
  | { type: 'recruit_unit'; unitType: MilitaryUnitId; count: number }
  | { type: 'train_units' }
  | { type: 'research_tech'; techId: TechId }
  | { type: 'build_canal'; templateId: string }
  | { type: 'resolve_dept_request'; requestId: string; action: 'fulfill' | 'defer' }
  | { type: 'create_custom_dept'; name: string; directorTalentId: string | null; staffCount: number; dutyKind: CustomDepartmentDuty }
  | { type: 'manage_custom_dept'; deptId: string; action: 'adjust_staff' | 'assign_director' | 'dissolve'; delta?: number; directorTalentId?: string | null }
  | { type: 'delegate_regency'; talentId: string }
  | { type: 'start_personal_expedition'; targetId: string }
  | { type: 'return_from_expedition' }
  | { type: 'dispatch_general_campaign'; generalTalentId: string; targetId: string; commandText: string; units: Partial<MilitaryUnitCounts> }
  | { type: 'expand_urban_charter'; action: 'upgrade_charter' | 'invite_settlers' }
  | { type: 'suppress_bandits'; unitsCommitted?: number }
  | { type: 'price_office_action'; action: 'establish' | 'release_grain' | 'buy_reserve' | 'crackdown_hoarders' | 'toggle_tax_relief' }
  | { type: 'cabinet_assign'; side: 'left' | 'right'; talentId: string | null; duty: ChancellorDuty }
  | { type: 'cabinet_action'; action: 'generate_brief' | 'approve_brief' | 'reject_brief' }
  | { type: 'spy_agency_action'; action: 'establish' | 'set_director' | 'adjust_agents' | 'dissolve'; name?: string; directorTalentId?: string | null; delta?: number }
  | { type: 'investigate_minister'; targetTalentId: string }
  | { type: 'talk_to_minister'; targetTalentId: string; intent: 'ask_advice' | 'assign_duty' | 'appease' | 'warn' | 'probe'; promptText?: string }
  | { type: 'approve_minister_suggestion'; targetTalentId: string; logIndex: number; logId?: string }
  | { type: 'minister_action'; targetTalentId: string; action: 'arrest' | 'pardon' | 'strip_power' | 'execute' }
  | { type: 'resolve_accusation'; accusationId: string; decision: 'arrest_target' | 'investigate' | 'punish_accuser' | 'dismiss' }
  | { type: 'assign_city_leader'; cityId: string; role: 'governor' | 'general'; talentId: string | null }
  | {
      type: 'resolve_minister_rebellion';
      rebellionId: string;
      outcome: 'victory' | 'defeat';
      defendersLost: number;
      attackersDefeated: number;
      gatesBreached: number;
      durationSec: number;
      summary: string;
    }
  | {
      type: 'mobilize_rebellion_suppression';
      rebellionId: string;
      extraTroops: number;
      generalIds: string[];
    }
  | {
      type: 'inner_court_transfer';
      direction: 'treasury_to_inner' | 'inner_to_treasury';
      gold: number;
      food: number;
    }
  | {
      type: 'inner_court_staff';
      role: 'maids' | 'eunuchs' | 'artisans';
      delta: number;
    }
  | { type: 'set_paused'; paused: boolean }
  | { type: 'respawn'; gender: Gender };

export type ServerWsMessage =
  | { type: 'init'; playerId: string; island: IslandState }
  | { type: 'player:joined'; player: Player; message?: ChatMessage }
  | { type: 'player:left'; playerId: string; message?: ChatMessage }
  | { type: 'player:moved'; playerId: string; x: number; y: number; vx: number; vy: number; facing: number }
  | { type: 'state:sync'; island: IslandState }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'proposal:received'; proposal: MarriageProposal }
  | { type: 'notice'; level: 'info' | 'success' | 'error'; text: string };
